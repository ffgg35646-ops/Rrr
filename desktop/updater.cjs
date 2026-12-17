const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { app, dialog } = require("electron");

const REPOSITORY = "ffgg35646-ops/Rrr";
const API_RELEASE = "https://api.github.com/repos/" + REPOSITORY + "/releases/latest";
const USER_AGENT = "RRR-Portable-Updater";

function requestBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("Too many download redirects."));
    const target = new URL(url);
    const request = https.get({
      protocol: target.protocol,
      hostname: target.hostname,
      path: target.pathname + target.search,
      headers: { "User-Agent": USER_AGENT, "Accept": "application/vnd.github+json" },
      timeout: 30000
    }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const location = response.headers.location;
        response.resume();
        if (!location) return reject(new Error("Update server returned an invalid redirect."));
        return resolve(requestBuffer(new URL(location, url).toString(), redirects + 1));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error("Update server returned HTTP " + response.statusCode + "."));
      }
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > 700 * 1024 * 1024) {
          request.destroy(new Error("Update package exceeds the allowed size."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new Error("Update request timed out.")));
    request.on("error", reject);
  });
}

function requestJson(url) {
  return requestBuffer(url).then((buffer) => JSON.parse(buffer.toString("utf8")));
}

function readBuildInfo() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "build-info.json"), "utf8"));
  } catch {
    return { releaseTag: "" };
  }
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function parseChecksum(value) {
  const match = String(value || "").trim().match(/^([a-f0-9]{64})\s+/i);
  if (!match) throw new Error("The update checksum file is invalid.");
  return match[1].toLowerCase();
}

function quotePowerShell(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function schedulePortableReplacement(stagedExe, targetExe, releaseTag) {
  const targetDir = path.dirname(targetExe);
  const replacement = targetExe + ".rrr-new";
  const backup = targetExe + ".rrr-backup";
  const scriptPath = path.join(path.dirname(stagedExe), "install-update-" + Date.now() + ".ps1");
  fs.copyFileSync(stagedExe, replacement);
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$processId = " + process.pid,
    "$target = " + quotePowerShell(targetExe),
    "$replacement = " + quotePowerShell(replacement),
    "$backup = " + quotePowerShell(backup),
    "$releaseTag = " + quotePowerShell(releaseTag),
    "$parentId = 0",
    "try { $parentId = (Get-WmiObject Win32_Process -Filter ('ProcessId=' + $processId)).ParentProcessId } catch { $parentId = 0 }",
    "$deadline = (Get-Date).AddMinutes(3)",
    "while (((Get-Process -Id $processId -ErrorAction SilentlyContinue) -or ($parentId -and (Get-Process -Id $parentId -ErrorAction SilentlyContinue))) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }",
    "Start-Sleep -Seconds 2",
    "if (-not (Test-Path -LiteralPath $replacement)) { exit 21 }",
    "if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
    "if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $backup -Force }",
    "try {",
    "  Move-Item -LiteralPath $replacement -Destination $target -Force",
    "  $newProcess = Start-Process -FilePath $target -PassThru",
    "  Start-Sleep -Seconds 15",
    "  $newProcess.Refresh()",
    "  if ($newProcess.HasExited) { throw 'Updated application exited during startup.' }",
    "  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
    "} catch {",
    "  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force }",
    "  if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $target -Force }",
    "  exit 22",
    "}"
  ].join("\r\n");
  fs.writeFileSync(scriptPath, script, "utf8");
  const child = spawn("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath
  ], { detached: true, windowsHide: true, stdio: "ignore", cwd: targetDir });
  child.unref();
  return { replacement, scriptPath };
}

async function checkForPortableUpdate(options) {
  const executable = process.env.PORTABLE_EXECUTABLE_FILE;
  const executableDirectory = process.env.PORTABLE_EXECUTABLE_DIR;
  if (process.platform !== "win32" || !executableDirectory || !executable ||
      !fs.existsSync(executable) || !app.isPackaged) {
    return { supported: false, reason: "not-portable" };
  }

  const current = readBuildInfo();
  const release = await requestJson(API_RELEASE);
  if (!release || release.draft || release.prerelease || !release.tag_name || release.tag_name === current.releaseTag) {
    return { supported: true, updateAvailable: false };
  }

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const portableAsset = assets.find((asset) => /^RRR-Windows-Portable-.*\.exe$/i.test(asset.name));
  if (!portableAsset || !portableAsset.browser_download_url) {
    return { supported: true, updateAvailable: false, reason: "no-portable-asset" };
  }
  const checksumAsset = assets.find((asset) => asset.name === portableAsset.name + ".sha256");
  if (!checksumAsset || !checksumAsset.browser_download_url) {
    throw new Error("The published portable update is missing its SHA-256 checksum.");
  }

  const accepted = await dialog.showMessageBox(options.window || null, {
    type: "info",
    buttons: ["تنزيل التحديث", "لاحقاً"],
    defaultId: 0,
    cancelId: 1,
    title: "تحديث جديد للسيستم",
    message: "يتوفر تحديث جديد للبرنامج.",
    detail: "الإصدار الحالي: " + (current.releaseTag || app.getVersion()) +
      "\nالإصدار الجديد: " + release.tag_name +
      "\nسيتم الاحتفاظ بقاعدة البيانات والترخيص والملفات المحلية داخل RRR-Data."
  });
  if (accepted.response !== 0) return { supported: true, updateAvailable: true, deferred: true };

  const dataRoot = path.join(executableDirectory, "RRR-Data", "Updates");
  fs.mkdirSync(dataRoot, { recursive: true });
  const staged = path.join(dataRoot, "portable-update-" + release.tag_name.replace(/[^a-zA-Z0-9_-]/g, "_") + ".exe");
  const [binary, checksumText] = await Promise.all([
    requestBuffer(portableAsset.browser_download_url),
    requestBuffer(checksumAsset.browser_download_url)
  ]);
  const expected = parseChecksum(checksumText.toString("utf8"));
  const actual = sha256(binary);
  if (actual !== expected) throw new Error("تم رفض التحديث: فشل التحقق من سلامة الملف (SHA-256).");
  fs.writeFileSync(staged, binary);

  const scheduled = schedulePortableReplacement(staged, executable, release.tag_name);
  const ready = await dialog.showMessageBox(options.window || null, {
    type: "info",
    buttons: ["إعادة التشغيل والتحديث الآن", "لاحقاً"],
    defaultId: 0,
    cancelId: 1,
    title: "التحديث جاهز",
    message: "تم تنزيل التحديث والتحقق من سلامته.",
    detail: "سيتم استبدال ملف البرنامج فقط. لن يتم حذف أو تعديل RRR-Data."
  });
  if (ready.response === 0) {
    app.quit();
    return { supported: true, updateAvailable: true, downloaded: true, restarting: true };
  }
  return { supported: true, updateAvailable: true, downloaded: true, deferred: true, scheduled };
}

module.exports = { checkForPortableUpdate };
