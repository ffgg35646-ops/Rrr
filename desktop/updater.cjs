const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { app, dialog } = require("electron");

const REPOSITORY = "ffgg35646-ops/Rrr";
const RELEASES_API = "https://api.github.com/repos/" + REPOSITORY + "/releases/latest";
const USER_AGENT = "RRR-Windows-Updater";
const MAX_DOWNLOAD_BYTES = 700 * 1024 * 1024;

function requestBuffer(address, redirects = 0) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(address); } catch { reject(new Error("رابط التحديث غير صالح.")); return; }
    if (target.protocol !== "https:") { reject(new Error("تم رفض اتصال تحديث غير آمن.")); return; }
    if (redirects > 5) { reject(new Error("تجاوز رابط التحديث عدد التحويلات المسموح.")); return; }
    const request = https.get(target, {
      headers: { "User-Agent": USER_AGENT, "Accept": "application/vnd.github+json" },
      timeout: 30000
    }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const location = response.headers.location;
        response.resume();
        if (!location) return reject(new Error("خادم التحديث أعاد رابط تحويل غير صالح."));
        return resolve(requestBuffer(new URL(location, target).toString(), redirects + 1));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error("خادم التحديث أعاد الحالة " + response.statusCode + "."));
      }
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_DOWNLOAD_BYTES) {
          request.destroy(new Error("حجم ملف التحديث أكبر من الحد المسموح."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new Error("انتهت مهلة الاتصال بخادم التحديث.")));
    request.on("error", reject);
  });
}

function parseChecksum(value) {
  const match = String(value || "").trim().match(/^([a-f0-9]{64})\s+/i);
  if (!match) throw new Error("ملف التحقق من التحديث غير صالح.");
  return match[1].toLowerCase();
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function quotePowerShell(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function schedulePortableReplacement(stagedExe, targetExe, processIds = {}, options = {}) {
  const replacement = targetExe + ".rrr-new";
  const backup = targetExe + ".rrr-backup";
  const scriptPath = path.join(path.dirname(stagedExe), "apply-portable-update.ps1");
  fs.copyFileSync(stagedExe, replacement);
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$rrrProcessId = " + (Number.isInteger(processIds.processId) ? processIds.processId : process.pid),
    "$rrrParentProcessId = " + (Number.isInteger(processIds.parentProcessId) ? processIds.parentProcessId : process.ppid),
    "$target = " + quotePowerShell(targetExe),
    "$replacement = " + quotePowerShell(replacement),
    "$backup = " + quotePowerShell(backup),
    "$deadline = (Get-Date).AddMinutes(3)",
    "while ((Get-Process -Id $rrrProcessId -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }",
    "$parent = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $rrrParentProcessId) -ErrorAction SilentlyContinue",
    "if ($parent -and $parent.ExecutablePath -and ([IO.Path]::GetFullPath($parent.ExecutablePath) -ieq [IO.Path]::GetFullPath($target))) { Wait-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue }",
    "if (-not (Test-Path -LiteralPath $replacement)) { exit 21 }",
    "if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
    "$movedOld = $false",
    "$logPath = " + quotePowerShell(scriptPath + ".log"),
    "try { Start-Transcript -LiteralPath $logPath -Append -Force | Out-Null } catch {}",
    "$lastMoveError = ''",
    "while (-not $movedOld -and (Get-Date) -lt $deadline) {",
    "  try { Move-Item -LiteralPath $target -Destination $backup -Force; $movedOld = $true }",
    "  catch { $lastMoveError = $_.Exception.Message; Start-Sleep -Seconds 1 }",
    "}",
    "if (-not $movedOld) { throw ('Unable to move the old portable executable: ' + $lastMoveError) }",
    "try {",
    "  Move-Item -LiteralPath $replacement -Destination $target -Force",
    "  $newProcess = Start-Process -FilePath $target -WorkingDirectory (Split-Path -Parent $target) -PassThru",
    "  Start-Sleep -Seconds 15",
    "  $newProcess.Refresh()",
    "  if ($newProcess.HasExited) { throw ('Updated application exited during startup with code ' + $newProcess.ExitCode) }",
    "  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
    "} catch {",
    "  $failure = $_",
    "  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue }",
    "  if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $target -Force -ErrorAction SilentlyContinue }",
    "  Write-Error ('Portable update replacement failed: ' + $failure.Exception.Message)",
    "  exit 22",
    "}",
    "try { Stop-Transcript | Out-Null } catch {}"
  ].join("\r\n");
  fs.writeFileSync(scriptPath, script, "utf8");
  const waitForHelper = options.waitForHelper === true;
  const child = spawn("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath
  ], { detached: !waitForHelper, windowsHide: true, stdio: waitForHelper ? "inherit" : "ignore", cwd: path.dirname(targetExe) });
  child.on("error", (error) => {
    if (!waitForHelper) {
      try { fs.unlinkSync(replacement); } catch {}
      try { fs.unlinkSync(scriptPath); } catch {}
    }
    console.error("Unable to start portable update helper:", error);
  });
  if (!waitForHelper) child.unref();
  return { replacement, scriptPath, logPath: scriptPath + ".log", child: waitForHelper ? child : undefined };
}

function scheduleInstalledSetupUpdate(installerPath, executablePath) {
  const scriptPath = path.join(path.dirname(installerPath), "apply-installed-update.ps1");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$rrrProcessId = " + process.pid,
    "$rrrParentProcessId = " + process.ppid,
    "$installer = " + quotePowerShell(installerPath),
    "$target = " + quotePowerShell(executablePath),
    "$installDir = " + quotePowerShell(path.dirname(executablePath)),
    "$deadline = (Get-Date).AddMinutes(3)",
    "while ((Get-Process -Id $rrrProcessId -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }",
    "$parent = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $rrrParentProcessId) -ErrorAction SilentlyContinue",
    "if ($parent -and $parent.ExecutablePath -and ([IO.Path]::GetFullPath($parent.ExecutablePath) -ieq [IO.Path]::GetFullPath($target))) { Wait-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue }",
    "$process = Start-Process -FilePath $installer -ArgumentList @('/S', ('/D=\"' + $installDir + '\"')) -Wait -PassThru",
    "if ($process.ExitCode -ne 0) { exit $process.ExitCode }",
    "if (-not (Test-Path -LiteralPath $target)) { exit 24 }",
    "Start-Process -FilePath $target"
  ].join("\r\n");
  fs.writeFileSync(scriptPath, script, "utf8");
  const child = spawn("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath
  ], { detached: true, windowsHide: true, stdio: "ignore", cwd: path.dirname(executablePath) });
  child.on("error", (error) => console.error("Unable to start installed update helper:", error));
  child.unref();
}

let deferredReleaseTag = "";

async function checkForWindowsUpdate(options = {}) {
  if (options.force === true) deferredReleaseTag = "";
  const portableDirectory = process.env.PORTABLE_EXECUTABLE_DIR;
  const portableExecutable = process.env.PORTABLE_EXECUTABLE_FILE;
  const isPortable = Boolean(portableDirectory && portableExecutable && fs.existsSync(portableExecutable));
  const executable = isPortable ? portableExecutable : process.execPath;
  if (process.platform !== "win32" || !app.isPackaged || !fs.existsSync(executable)) {
    return { supported: false, reason: "not-packaged-windows" };
  }

  const current = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(__dirname, "build-info.json"), "utf8")); }
    catch { return { releaseTag: "" }; }
  })();
  const release = await requestBuffer(RELEASES_API).then((buffer) => JSON.parse(buffer.toString("utf8")));
  if (!release || release.draft || release.prerelease || !release.tag_name ||
      release.tag_name === current.releaseTag) {
    deferredReleaseTag = "";
    return { supported: true, updateAvailable: false };
  }
  if (deferredReleaseTag === release.tag_name) {
    return { supported: true, updateAvailable: true, downloaded: true, deferred: true };
  }

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const architecture = process.arch === "ia32" ? "ia32" : "x64";
  const updateAsset = isPortable
    ? assets.find((asset) => asset.name === "RRR-Windows-Portable.exe")
    : assets.find((asset) => asset.name.startsWith("RRR-Windows-7-Offline-" + architecture + "-") && asset.name.endsWith("-Setup.exe"));
  const checksumAsset = updateAsset && assets.find((asset) => asset.name === updateAsset.name + ".sha256");
  if (!updateAsset || !updateAsset.browser_download_url || !checksumAsset || !checksumAsset.browser_download_url) {
    throw new Error("الإصدار المنشور لا يحتوي على حزمة تحديث Windows المناسبة أو بصمة التحقق.");
  }

  // Stage updates under the user's writable data directory, never beside an installed EXE.
  const dataRoot = path.join(app.getPath("userData"), "Updates");
  fs.mkdirSync(dataRoot, { recursive: true });
  const safeTag = release.tag_name.replace(/[^a-zA-Z0-9_-]/g, "_");
  const staged = path.join(dataRoot, (isPortable ? "portable-update-" : "setup-update-") + safeTag + ".exe");
  const metadataPath = staged + ".json";
  let ready = false;

  try {
    const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
    if (metadata.releaseTag === release.tag_name &&
        metadata.assetName === updateAsset.name &&
        fs.existsSync(staged) &&
        sha256(fs.readFileSync(staged)) === metadata.sha256) {
      ready = true;
    }
  } catch {}

  if (!ready) {
    const [binary, checksumText] = await Promise.all([
      requestBuffer(updateAsset.browser_download_url),
      requestBuffer(checksumAsset.browser_download_url)
    ]);
    const expected = parseChecksum(checksumText.toString("utf8"));
    if (sha256(binary) !== expected) throw new Error("تم رفض التحديث: فشل التحقق من سلامة الملف (SHA-256).");
    const temporary = staged + ".download";
    fs.writeFileSync(temporary, binary);
    try { fs.rmSync(staged, { force: true }); } catch {}
    fs.renameSync(temporary, staged);
    fs.writeFileSync(metadataPath, JSON.stringify({
      releaseTag: release.tag_name,
      assetName: updateAsset.name,
      sha256: expected,
      downloadedAt: new Date().toISOString()
    }, null, 2), "utf8");
  }

  // The update is downloaded and verified automatically; only the restart is deferred
  // so the user can finish current work without losing unsaved changes.
  const accepted = await dialog.showMessageBox(options.window || null, {
    type: "info",
    buttons: ["إعادة التشغيل وتثبيت التحديث", "لاحقاً"],
    defaultId: 0,
    cancelId: 1,
    title: "تحديث جديد للسيستم",
    message: "تم تنزيل تحديث جديد والتحقق من سلامته تلقائياً.",
    detail: "الإصدار الحالي: " + (current.releaseTag || app.getVersion()) +
      "\nالإصدار الجديد: " + release.tag_name +
      "\nسيتم الاحتفاظ ببياناتك المحلية والترخيص والهوية كما هي."
  });
  if (accepted.response !== 0) {
    deferredReleaseTag = release.tag_name;
    return { supported: true, updateAvailable: true, downloaded: true, deferred: true };
  }

  if (isPortable) schedulePortableReplacement(staged, executable);
  else scheduleInstalledSetupUpdate(staged, executable);
  app.quit();
  return { supported: true, updateAvailable: true, downloaded: true, restarting: true, isPortable };
}

module.exports = { checkForWindowsUpdate, parseChecksum, sha256, schedulePortableReplacement };
