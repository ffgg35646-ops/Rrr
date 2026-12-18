const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { Transform } = require("stream");
const { pipeline } = require("stream");

const RELEASES_API = "https://api.github.com/repos/ffgg35646-ops/Rrr/releases/latest";
const MAX_DOWNLOAD_BYTES = 500 * 1024 * 1024;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function compareVersions(left, right) {
  const parse = (value) => String(value || "").replace(/^v/i, "").split("-")[0].split("+")[0]
    .split(".").map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

function requestHttps(address, headers = {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(address); } catch { reject(new Error("رابط التحديث غير صالح.")); return; }
    if (parsed.protocol !== "https:") {
      reject(new Error("تم رفض رابط تحديث غير مشفر."));
      return;
    }
    if (redirects > 5) {
      reject(new Error("تجاوز رابط التحديث عدد التحويلات المسموح."));
      return;
    }
    const request = https.get(parsed, {
      headers: {
        "User-Agent": "RRR-Windows-Portable-Updater",
        "Accept": "application/vnd.github+json",
        ...headers
      },
      timeout: 30000
    }, (response) => {
      const status = Number(response.statusCode || 0);
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        const next = new URL(response.headers.location, parsed).toString();
        response.resume();
        requestHttps(next, headers, redirects + 1).then(resolve, reject);
        return;
      }
      resolve(response);
    });
    request.on("timeout", () => request.destroy(new Error("انتهت مهلة الاتصال بخادم التحديث.")));
    request.on("error", reject);
  });
}

async function readJson(address, maxBytes = 1024 * 1024) {
  const response = await requestHttps(address, { Accept: "application/vnd.github+json" });
  if (response.statusCode !== 200) {
    response.resume();
    throw new Error("خادم التحديث أعاد الحالة " + response.statusCode + ".");
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response) {
    total += chunk.length;
    if (total > maxBytes) throw new Error("ملف بيانات التحديث أكبر من الحجم المسموح.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== "object") throw new Error("ملف معلومات التحديث غير صالح.");
  if (!/^\d+\.\d+\.\d+$/.test(String(manifest.version || ""))) throw new Error("رقم إصدار التحديث غير صالح.");
  if (typeof manifest.assetName !== "string" ||
      !/^RRR-Windows-Portable-[0-9.]+\.exe$/i.test(manifest.assetName)) {
    throw new Error("اسم ملف التحديث غير صالح.");
  }
  if (manifest.assetName !== "RRR-Windows-Portable-" + manifest.version + ".exe") throw new Error("اسم ملف التحديث لا يطابق رقم الإصدار.");
  if (!/^[a-f0-9]{64}$/i.test(String(manifest.sha256 || ""))) throw new Error("بصمة ملف التحديث غير صالحة.");
  if (!Number.isSafeInteger(manifest.size) || manifest.size < 1024 * 1024 || manifest.size > MAX_DOWNLOAD_BYTES) {
    throw new Error("حجم ملف التحديث غير مقبول.");
  }
  return manifest;
}

async function downloadVerified(address, destination, manifest) {
  const response = await requestHttps(address, { Accept: "application/octet-stream" });
  if (response.statusCode !== 200) {
    response.resume();
    throw new Error("تعذر تنزيل التحديث. حالة الخادم: " + response.statusCode + ".");
  }

  const declaredLength = Number(response.headers["content-length"] || 0);
  if (declaredLength && declaredLength !== manifest.size) {
    response.resume();
    throw new Error("حجم ملف التحديث لا يطابق ملف التحقق.");
  }

  const hash = crypto.createHash("sha256");
  let received = 0;
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      if (received > MAX_DOWNLOAD_BYTES || received > manifest.size) {
        callback(new Error("حجم التنزيل تجاوز الحجم المعلن."));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    }
  });
  const output = fs.createWriteStream(destination, { flags: "w" });

  await new Promise((resolve, reject) => {
    pipeline(response, meter, output, (error) => error ? reject(error) : resolve());
  });

  const actualHash = hash.digest("hex");
  if (received !== manifest.size || actualHash.toLowerCase() !== manifest.sha256.toLowerCase()) {
    try { fs.unlinkSync(destination); } catch {}
    throw new Error("فشل التحقق من سلامة ملف التحديث (SHA-256).");
  }
}

function quotePowerShell(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function createPortableUpdater({ app, dialog, log, error, publish }) {
  let checking = false;
  let downloadedPath = "";
  let downloadedVersion = "";
  let stagingPath = "";
  let started = false;

  function portableExecutablePath() {
    const value = process.env.PORTABLE_EXECUTABLE_FILE;
    if (!value) return "";
    return path.resolve(value);
  }

  async function check(options = {}) {
    if (checking) return { ok: false, busy: true };
    if (!portableExecutablePath()) return { ok: false, reason: "not-portable" };
    checking = true;
    try {
      const release = await readJson(RELEASES_API);
      if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) {
        throw new Error("لا يوجد إصدار مستقر صالح للتحديث.");
      }
      const manifestAsset = release.assets.find((asset) => asset.name === "rrr-update.json");
      if (!manifestAsset || !manifestAsset.browser_download_url) {
        throw new Error("الإصدار المنشور لا يحتوي على ملف معلومات التحديث.");
      }
      const manifest = validateManifest(await readJson(manifestAsset.browser_download_url));
      if (compareVersions(manifest.version, app.getVersion()) <= 0) {
        if (options.force) log("البرنامج يعمل بآخر إصدار متاح.", { version: app.getVersion() });
        return { ok: true, updateAvailable: false, version: app.getVersion() };
      }
      const executableAsset = release.assets.find((asset) =>
        asset.name === manifest.assetName && asset.browser_download_url);
      if (!executableAsset) throw new Error("ملف البرنامج الخاص بالإصدار الجديد غير موجود.");

      publish("rrr:update-available", { version: manifest.version, currentVersion: app.getVersion() });
      log("تم العثور على تحديث جديد للبرنامج.", { currentVersion: app.getVersion(), version: manifest.version });
      const target = portableExecutablePath();
      stagingPath = path.join(path.dirname(target), ".rrr-update-" + manifest.version + ".exe");
      await downloadVerified(executableAsset.browser_download_url, stagingPath, manifest);
      downloadedPath = stagingPath;
      downloadedVersion = manifest.version;
      publish("rrr:update-downloaded", { version: manifest.version });
      log("اكتمل تنزيل التحديث والتحقق من سلامته.", { version: manifest.version });

      const choice = await dialog.showMessageBox({
        type: "info",
        title: "تحديث السيستم",
        message: "تم تنزيل إصدار جديد من السيستم.",
        detail: "الإصدار الحالي: " + app.getVersion() + "\nالإصدار الجديد: " + manifest.version +
          "\nسيتم الاحتفاظ بقاعدة البيانات والترخيص المحليين.",
        buttons: ["إعادة التشغيل والتحديث الآن", "لاحقاً"],
        defaultId: 1,
        cancelId: 1,
        noLink: true
      });
      if (choice.response === 0) install();
      return { ok: true, updateAvailable: true, downloaded: true, version: manifest.version };
    } catch (failure) {
      if (stagingPath) { try { fs.unlinkSync(stagingPath); } catch {} }
      downloadedPath = "";
      const message = String(failure && failure.message || failure);
      error("تعذر فحص أو تنزيل تحديث البرنامج.", failure);
      publish("rrr:update-error", { message });
      return { ok: false, error: message };
    } finally {
      checking = false;
    }
  }

  function install() {
    const target = portableExecutablePath();
    if (!target || !downloadedPath || !fs.existsSync(downloadedPath)) {
      return { ok: false, error: "لا يوجد تحديث محمّل وجاهز للتثبيت." };
    }
    if (!fs.existsSync(target)) return { ok: false, error: "تعذر العثور على ملف البرنامج الأصلي." };

    const targetDirectory = path.dirname(target);
    const scriptPath = path.join(targetDirectory, ".rrr-apply-update.ps1");
    const backupPath = target + ".previous";
    const script = [
      "$ErrorActionPreference = 'Stop'",
      "$target = " + quotePowerShell(target),
      "$staged = " + quotePowerShell(downloadedPath),
      "$backup = " + quotePowerShell(backupPath),
      "$rrrProcessId = " + String(process.pid),
      "$rrrParentProcessId = " + String(process.ppid),
      "try {",
      "  Wait-Process -Id $rrrProcessId -ErrorAction SilentlyContinue",
      "  $parent = Get-WmiObject Win32_Process -Filter ('ProcessId=' + $rrrParentProcessId) -ErrorAction SilentlyContinue",
      "  if ($parent -and $parent.ExecutablePath -and ([IO.Path]::GetFullPath($parent.ExecutablePath) -ieq [IO.Path]::GetFullPath($target))) { Wait-Process -Id $rrrParentProcessId -ErrorAction SilentlyContinue }",
      "  Start-Sleep -Seconds 1",
      "  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }",
      "  Move-Item -LiteralPath $target -Destination $backup -Force",
      "  try { Move-Item -LiteralPath $staged -Destination $target -Force }",
      "  catch { Move-Item -LiteralPath $backup -Destination $target -Force; throw }",
      "  Start-Process -FilePath $target",
      "} catch {",
      "  if ((-not (Test-Path -LiteralPath $target)) -and (Test-Path -LiteralPath $backup)) { Move-Item -LiteralPath $backup -Destination $target -Force }",
      "  exit 1",
      "}"
    ].join("\r\n");

    try {
      fs.writeFileSync(scriptPath, script, "utf8");
      const child = spawn("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
        "-WindowStyle", "Hidden", "-File", scriptPath
      ], { detached: true, stdio: "ignore", windowsHide: true });
      child.unref();
      log("سيتم إغلاق البرنامج وتطبيق التحديث مع الاحتفاظ بالبيانات المحلية.", { version: downloadedVersion });
      app.quit();
      return { ok: true, installing: true, version: downloadedVersion };
    } catch (failure) {
      error("تعذر بدء مثبت التحديث؛ لم يتم تغيير ملف البرنامج.", failure);
      return { ok: false, error: String(failure && failure.message || failure) };
    }
  }

  function start() {
    if (started || !portableExecutablePath()) return;
    started = true;
    // Let the local app finish opening before making a network request.
    const initialCheck = setTimeout(() => { void check(); }, 30000);
    const periodicCheck = setInterval(() => { void check(); }, CHECK_INTERVAL_MS);
    if (typeof initialCheck.unref === "function") initialCheck.unref();
    if (typeof periodicCheck.unref === "function") periodicCheck.unref();
    log("تم تشغيل فحص تحديثات نسخة Portable تلقائياً.");
  }

  return { start, check, install };
}

module.exports = { createPortableUpdater, compareVersions, validateManifest };
