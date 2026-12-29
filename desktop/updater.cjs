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
const TLS_MIN_VERSION = "TLSv1.2";
const UPDATE_UNAVAILABLE_MESSAGE = "لا يوجد تحديث متاح حاليًا، سنحاول مرة أخرى لاحقًا.";

function requestBuffer(address, redirects = 0) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(address); } catch { reject(new Error("رابط التحديث غير صالح.")); return; }
    if (target.protocol !== "https:") { reject(new Error("تم رفض اتصال تحديث غير آمن.")); return; }
    if (redirects > 5) { reject(new Error("تجاوز رابط التحديث عدد التحويلات المسموح.")); return; }
    const request = https.get(target, {
      headers: { "User-Agent": USER_AGENT, "Accept": "application/vnd.github+json" },
      timeout: 30000, minVersion: TLS_MIN_VERSION, rejectUnauthorized: true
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

function requestFile(address, destination, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(address); } catch { reject(new Error("رابط التحديث غير صالح.")); return; }
    if (target.protocol !== "https:") { reject(new Error("تم رفض اتصال تحديث غير آمن.")); return; }
    if (redirects > 5) { reject(new Error("تجاوز رابط التحديث عدد التحويلات المسموح.")); return; }
    const request = https.get(target, {
      headers: { "User-Agent": USER_AGENT, "Accept": "application/octet-stream" },
      timeout: 30000, minVersion: TLS_MIN_VERSION, rejectUnauthorized: true
    }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const location = response.headers.location;
        response.resume();
        if (!location) return reject(new Error("خادم التحديث أعاد رابط تحويل غير صالح."));
        return resolve(requestFile(new URL(location, target).toString(), destination, onProgress, redirects + 1));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error("خادم التحديث أعاد الحالة " + response.statusCode + "."));
      }
      const totalBytes = Number(response.headers["content-length"]) || 0;
      let downloadedBytes = 0;
      const output = fs.createWriteStream(destination);
      const fail = (error) => {
        output.destroy();
        try { fs.rmSync(destination, { force: true }); } catch {}
        reject(error);
      };
      response.on("data", (chunk) => {
        downloadedBytes += chunk.length;
        if (downloadedBytes > MAX_DOWNLOAD_BYTES) {
          const error = new Error("حجم ملف التحديث أكبر من الحد المسموح.");
          response.unpipe(output);
          response.destroy(error);
          output.destroy();
          try { fs.rmSync(destination, { force: true }); } catch {}
          return;
        }
        if (typeof onProgress === "function") {
          try {
            onProgress({
              phase: "downloading",
              downloadedBytes,
              totalBytes,
              percent: totalBytes > 0 ? Math.min(99, Math.floor(downloadedBytes / totalBytes * 100)) : null
            });
          } catch {}
        }
      });
      response.on("error", fail);
      output.on("error", fail);
      output.on("finish", () => output.close(() => resolve({ downloadedBytes, totalBytes })));
      response.pipe(output);
    });
    request.on("timeout", () => request.destroy(new Error("انتهت مهلة الاتصال بخادم التحديث.")));
    request.on("error", (error) => {
      try { fs.rmSync(destination, { force: true }); } catch {}
      reject(error);
    });
  });
}

function parseAssetDigest(value) {
  const match = String(value || "").trim().match(/^sha256:([a-f0-9]{64})$/i);
  return match ? match[1].toLowerCase() : null;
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
    "$logPath = " + quotePowerShell(scriptPath + ".log"),
    "try { Start-Transcript -LiteralPath $logPath -Append -Force | Out-Null } catch {}",
    "$deadline = (Get-Date).AddMinutes(3)",
    "$movedOld = $false",
    "try {",
    "  if (-not (Test-Path -LiteralPath $replacement)) { throw 'The staged update executable is missing.' }",
    "  while ((Get-Process -Id $rrrProcessId -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }",
    "  if (Get-Process -Id $rrrProcessId -ErrorAction SilentlyContinue) { throw 'Timed out waiting for the old application process to exit.' }",
    "  $parent = $null",
    "  try { $parent = Get-WmiObject Win32_Process -Filter ('ProcessId=' + $rrrParentProcessId) -ErrorAction SilentlyContinue } catch {}",
    "  if ($parent -and $parent.ExecutablePath -and ([IO.Path]::GetFullPath($parent.ExecutablePath) -ieq [IO.Path]::GetFullPath($target))) {",
    "    while ((Get-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }",
    "    if (Get-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue) { throw 'Timed out waiting for the old launcher process to exit.' }",
    "  }",
    "  if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $target)) { Move-Item -LiteralPath $backup -Destination $target -Force }",
    "  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
    "  $lastMoveError = ''",
    "  while (-not $movedOld -and (Get-Date) -lt $deadline) {",
    "    try { Move-Item -LiteralPath $target -Destination $backup -Force; $movedOld = $true }",
    "    catch { $lastMoveError = $_.Exception.Message; Start-Sleep -Seconds 1 }",
    "  }",
    "  if (-not $movedOld) { throw ('Unable to move the old executable to its backup: ' + $lastMoveError) }",
    "  Move-Item -LiteralPath $replacement -Destination $target -Force",
    "  if (-not (Test-Path -LiteralPath $target)) { throw 'The application executable is missing after replacement.' }",
    "  $newProcess = Start-Process -FilePath $target -WorkingDirectory (Split-Path -Parent $target) -PassThru",
    "  $startupDeadline = (Get-Date).AddSeconds(20)",
    "  $started = $false",
    "  while ((Get-Date) -lt $startupDeadline) {",
    "    $newProcess.Refresh()",
    "    if (-not $newProcess.HasExited) { $started = $true; break }",
    "    $runningTarget = Get-WmiObject Win32_Process -Filter \"ExecutablePath='$($target.Replace('\\', '\\\\'))'\" -ErrorAction SilentlyContinue",
    "    if ($runningTarget) { $started = $true; break }",
    "    Start-Sleep -Milliseconds 500",
    "  }",
    "  if (-not $started) { $newProcess.Refresh(); throw ('The updated application did not remain running after replacement. ExitCode=' + $newProcess.ExitCode) }",
    "  Start-Sleep -Seconds 5",
    "  $newProcess.Refresh()",
    "  if ($newProcess.HasExited) {",
    "    $runningTarget = Get-WmiObject Win32_Process -Filter \"ExecutablePath='$($target.Replace('\\', '\\\\'))'\" -ErrorAction SilentlyContinue",
    "    if (-not $runningTarget) { throw ('The updated application exited during startup. ExitCode=' + $newProcess.ExitCode) }",
    "  }",
    "  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
    "  Write-Output 'Portable update applied and the new application process was verified.'",
    "} catch {",
    "  $failure = $_",
    "  if ($movedOld -and (Test-Path -LiteralPath $backup)) {",
    "    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue }",
    "    Move-Item -LiteralPath $backup -Destination $target -Force -ErrorAction SilentlyContinue",
    "  }",
    "  Write-Error ('Portable update replacement failed: ' + $failure.Exception.Message)",
    "  exit 22",
    "} finally {",
    "  try { Stop-Transcript | Out-Null } catch {}",
    "}"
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
  return { replacement, scriptPath, logPath: scriptPath + ".log", child };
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
    "$parent = $null",
    "try { $parent = Get-WmiObject Win32_Process -Filter ('ProcessId=' + $rrrParentProcessId) -ErrorAction SilentlyContinue } catch {}",
    "if ($parent -and $parent.ExecutablePath -and ([IO.Path]::GetFullPath($parent.ExecutablePath) -ieq [IO.Path]::GetFullPath($target))) {",
    "  while ((Get-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }",
    "  if (Get-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue) { throw 'Timed out waiting for the old application launcher to exit.' }",
    "}",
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

let pendingWindowsUpdate = null;

async function checkForWindowsUpdate(options = {}) {
  const portableDirectory = process.env.PORTABLE_EXECUTABLE_DIR;
  const portableExecutable = process.env.PORTABLE_EXECUTABLE_FILE;
  const isPortable = Boolean(portableDirectory && portableExecutable && fs.existsSync(portableExecutable));
  const executable = isPortable ? portableExecutable : process.execPath;
  if (process.platform !== "win32" || !app.isPackaged || !fs.existsSync(executable)) {
    return { supported: false, reason: "not-packaged-windows" };
  }

  const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
  if (onProgress) onProgress({ phase: "checking", percent: 0 });
  const current = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(__dirname, "build-info.json"), "utf8")); }
    catch { return { releaseTag: "" }; }
  })();
  let release;
  try {
    release = await requestBuffer(RELEASES_API).then((buffer) => JSON.parse(buffer.toString("utf8")));
  } catch (error) {
    if (onProgress) onProgress({ phase: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
    throw error;
  }
  if (!release || release.draft || release.prerelease || !release.tag_name ||
      release.tag_name === current.releaseTag) {
    if (onProgress) onProgress({ phase: "up-to-date" });
    return { supported: true, updateAvailable: false };
  }

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const architecture = process.arch === "ia32" ? "ia32" : "x64";
  const updateAsset = isPortable
    ? assets.find((asset) => asset.name === "RRR-Windows-Portable.exe")
    : assets.find((asset) => asset.name.startsWith("RRR-Windows-7-Offline-" + architecture + "-") && asset.name.endsWith("-Setup.exe"));
  const checksumAsset = updateAsset && assets.find((asset) => asset.name === updateAsset.name + ".sha256");
  const releaseDigest = parseAssetDigest(updateAsset && updateAsset.digest);
  if (!updateAsset || !updateAsset.browser_download_url ||
      (!releaseDigest && (!checksumAsset || !checksumAsset.browser_download_url))) {
    throw new Error("الإصدار المنشور لا يحتوي على حزمة تحديث Windows المناسبة أو بصمة التحقق.");
  }
  const advertisedSize = Number(updateAsset.size);
  if (Number.isFinite(advertisedSize) && advertisedSize > MAX_DOWNLOAD_BYTES) {
    throw new Error("حجم ملف التحديث المنشور أكبر من الحد المسموح.");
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
    const temporary = staged + ".download";
    try { fs.rmSync(temporary, { force: true }); } catch {}
    try {
      const [downloadResult, checksumText] = await Promise.all([
        requestFile(updateAsset.browser_download_url, temporary, onProgress),
        releaseDigest ? Promise.resolve(null) : requestBuffer(checksumAsset.browser_download_url)
      ]);
      const expected = releaseDigest || parseChecksum(checksumText.toString("utf8"));
      if (Number.isFinite(advertisedSize) && advertisedSize > 0 && downloadResult.downloadedBytes !== advertisedSize) {
        throw new Error("تم رفض التحديث: حجم الملف الذي تم تنزيله لا يطابق الحجم المنشور.");
      }
      if (sha256(fs.readFileSync(temporary)) !== expected) {
        throw new Error("تم رفض التحديث: فشل التحقق من سلامة الملف (SHA-256).");
      }
      try { fs.rmSync(staged, { force: true }); } catch {}
      fs.renameSync(temporary, staged);
      fs.writeFileSync(metadataPath, JSON.stringify({
        releaseTag: release.tag_name,
        assetName: updateAsset.name,
        sha256: expected,
        downloadedAt: new Date().toISOString()
      }, null, 2), "utf8");
    } catch (error) {
      try { fs.rmSync(temporary, { force: true }); } catch {}
      if (onProgress) onProgress({ phase: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      throw error;
    }
  }

  // Keep the verified package staged silently. The normal close/quit path applies it,
  // so downloading never interrupts the user's work with a modal dialog.
  pendingWindowsUpdate = { staged, executable, isPortable, releaseTag: release.tag_name };
  if (onProgress) onProgress({ phase: "complete", downloadedBytes: fs.statSync(staged).size, totalBytes: fs.statSync(staged).size, percent: 100 });
  return {
    supported: true,
    updateAvailable: true,
    downloaded: true,
    pendingRestart: true,
    releaseTag: release.tag_name,
    isPortable
  };
}

async function applyPendingWindowsUpdate() {
  if (!pendingWindowsUpdate) return { applied: false };
  const update = pendingWindowsUpdate;
  if (update.isPortable) {
    const scheduled = schedulePortableReplacement(update.staged, update.executable);
    await new Promise((resolve, reject) => {
      scheduled.child.once("spawn", resolve);
      scheduled.child.once("error", reject);
    });
  } else {
    scheduleInstalledSetupUpdate(update.staged, update.executable);
  }
  pendingWindowsUpdate = null;
  return { applied: true, restarting: true, releaseTag: update.releaseTag, isPortable: update.isPortable };
}

function hasPendingWindowsUpdate() {
  return Boolean(pendingWindowsUpdate);
}

function getPendingWindowsUpdateStatus() {
  if (!pendingWindowsUpdate) return { pendingRestart: false };
  return { pendingRestart: true, releaseTag: pendingWindowsUpdate.releaseTag, isPortable: pendingWindowsUpdate.isPortable };
}

module.exports = {
  checkForWindowsUpdate, applyPendingWindowsUpdate, hasPendingWindowsUpdate, getPendingWindowsUpdateStatus,
  parseChecksum, parseAssetDigest, sha256, schedulePortableReplacement, requestFile
};
