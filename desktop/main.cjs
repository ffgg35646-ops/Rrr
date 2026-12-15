const { app, BrowserWindow, ipcMain, protocol, session, shell, dialog } = require("electron");
const fs = require("fs");
const path = require("path");
require("./printer.cjs");
const os = require("os");
const { execFile } = require("child_process");
const { promisify } = require("util");
const execFileAsync = promisify(execFile);

const SCHEME = "rrr";
const HOST = "app";
const APP_URL = SCHEME + "://" + HOST + "/";
const hasSingleInstanceLock = app.requestSingleInstanceLock();
let mainWindow = null;

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}
let protocolRequests = [];
let protocolFailures = [];

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
else app.on("second-instance", () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
    stream: true,
    codeCache: true,
    allowServiceWorkers: true
  }
}]);

function identityPath() {
  return path.join(app.getPath("userData"), "device-identity.json");
}

function readDeviceIdentity() {
  try {
    const value = JSON.parse(fs.readFileSync(identityPath(), "utf8"));
    if (/^dev_[a-f0-9]{32}$/i.test(String(value.deviceId || "")) &&
        typeof value.deviceSecret === "string" && value.deviceSecret.length >= 32) {
      return value;
    }
  } catch {}
  return null;
}

function saveDeviceIdentity(identity) {
  const deviceId = String(identity && identity.deviceId || "");
  const deviceSecret = String(identity && identity.deviceSecret || "");
  if (!/^dev_[a-zA-Z0-9_-]{12,120}$/.test(deviceId) ||
      deviceSecret.length < 32 || deviceSecret.length > 180) return { ok: false };
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  fs.writeFileSync(identityPath(), JSON.stringify({ deviceId, deviceSecret }, null, 2), "utf8");
  return { ok: true, deviceId, deviceSecret };
}

function appBundleCandidates() {
  const appPath = app.getAppPath();
  const executableDir = path.dirname(process.execPath);
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, "app-bundle") : null,
    path.join(executableDir, "resources", "app-bundle"),
    appPath ? path.join(path.dirname(appPath), "app-bundle") : null,
    path.join(__dirname, "app-bundle")
  ].filter(Boolean);
  return [...new Set(candidates.map((candidate) => path.resolve(candidate)))];
}

function packagedAppRoot() {
  const candidates = appBundleCandidates();
  return candidates.find((candidate) => fs.existsSync(path.join(candidate, "index.html"))) || candidates[0];
}

function registerLocalApplication() {
  protocolRequests = [];
  protocolFailures = [];
  const candidates = appBundleCandidates();
  const root = path.resolve(packagedAppRoot());
  const entry = path.join(root, "index.html");
  if (!fs.existsSync(entry)) {
    const diagnostics = [
      "app.isPackaged=" + String(app.isPackaged),
      "process.resourcesPath=" + String(process.resourcesPath),
      "app.getAppPath()=" + String(app.getAppPath()),
      "process.execPath=" + String(process.execPath),
      "checked=" + candidates.map((candidate) =>
        candidate + " [index.html: " + String(fs.existsSync(path.join(candidate, "index.html"))) + "]"
      ).join(" | ")
    ].join("\\n");
    throw new Error("ملفات التطبيق المحلي غير موجودة. لم يتم العثور على index.html داخل موارد النسخة.\\n" + diagnostics);
  }

  const appSession = session.fromPartition("persist:rrr-main");
  appSession.protocol.registerFileProtocol(SCHEME, (request, callback) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== HOST) {
        protocolFailures.push({ url: request.url, reason: "invalid host" });
        return callback({ error: -10 });
      }
      let pathname = decodeURIComponent(parsed.pathname || "/");
      if (pathname === "/") pathname = "/index.html";
      let target = path.resolve(root, "." + pathname);
      if (target !== root && !target.startsWith(root + path.sep)) {
        protocolFailures.push({ url: request.url, reason: "path outside app bundle" });
        return callback({ error: -10 });
      }
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        target = path.join(target, "index.html");
      }
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        protocolFailures.push({ url: request.url, target, reason: "file not found" });
        return callback({ error: -6 });
      }
      protocolRequests.push(request.url);
      callback({ path: target });
    } catch (error) {
      protocolFailures.push({ url: request.url, reason: String(error && error.message || error) });
      return callback({ error: -6 });
    }
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#f5f7fb",
    title: "السيستم - إدارة الأعمال",
    webPreferences: {
      partition: "persist:rrr-main",
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  const contents = mainWindow.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url) || /^mailto:/i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, targetUrl) => {
    let sameApp = false;
    try {
      const parsed = new URL(targetUrl);
      sameApp = parsed.protocol === SCHEME + ":" && parsed.hostname === HOST;
    } catch {}
    if (!sameApp) {
      event.preventDefault();
      if (/^https:\/\//i.test(targetUrl) || /^mailto:/i.test(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });
  contents.on("did-finish-load", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  contents.on("did-fail-load", (_event, errorCode, _description, _validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox(
        "تعذر تشغيل السيستم",
        "لم يتم تحميل ملفات النسخة المحلية. أغلق البرنامج وأعد تثبيت ملف Portable الصحيح.\n\nرمز الخطأ: " + errorCode
      );
      app.quit();
    }
  });
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadURL(APP_URL).catch((error) => {
    dialog.showErrorBox("تعذر تشغيل السيستم", String(error && error.message || error));
    app.quit();
  });
}

function isTrustedAppSender(event) {
  try {
    const parsed = new URL(event.sender.getURL());
    return parsed.protocol === SCHEME + ":" && parsed.hostname === HOST;
  } catch {
    return false;
  }
}

function assertTrustedAppSender(event) {
  if (!isTrustedAppSender(event)) throw new Error("طلب الطباعة غير صادر من واجهة السيستم المحلية.");
}

async function listPrinters(event) {
  assertTrustedAppSender(event);
  const printers = await event.sender.getPrintersAsync();
  return printers.map((printer) => ({
    deviceName: String(printer.name || ""),
    displayName: String(printer.displayName || printer.name || ""),
    isDefault: Boolean(printer.isDefault),
    status: Number(printer.status || 0)
  })).filter((printer) => printer.deviceName);
}

async function printCurrentPage(event, options = {}) {
  assertTrustedAppSender(event);
  const silent = options.silent === true;
  const requestedName = String(options.deviceName || "").trim();
  try {
    const printers = await event.sender.getPrintersAsync();
    let deviceName = requestedName;
    if (silent) {
      if (!deviceName) deviceName = String(printers.find((printer) => printer.isDefault)?.name || "");
      if (!deviceName || !printers.some((printer) => printer.name === deviceName)) {
        return { ok: false, error: "اختر طابعة مثبتة قبل الطباعة الصامتة." };
      }
    } else if (deviceName && !printers.some((printer) => printer.name === deviceName)) {
      return { ok: false, error: "الطابعة المحددة غير موجودة في هذا الكمبيوتر." };
    }

    return await new Promise((resolve) => {
      event.sender.print({
        silent,
        printBackground: true,
        ...(deviceName ? { deviceName } : {})
      }, (success, failureReason) => {
        resolve(success
          ? { ok: true }
          : { ok: false, error: String(failureReason || "تعذرت الطباعة.") });
      });
    });
  } catch (error) {
    return { ok: false, error: String(error && error.message || error) };
  }
}

async function saveCurrentPagePdf(event) {
  assertTrustedAppSender(event);
  const parent = BrowserWindow.fromWebContents(event.sender);
  const defaultName = "RRR-" + new Date().toISOString().slice(0, 10) + ".pdf";
  const dialogOptions = {
    title: "حفظ المستند بصيغة PDF",
    defaultPath: path.join(app.getPath("documents"), defaultName),
    filters: [{ name: "PDF", extensions: ["pdf"] }]
  };
  const choice = parent
    ? await dialog.showSaveDialog(parent, dialogOptions)
    : await dialog.showSaveDialog(dialogOptions);
  if (choice.canceled || !choice.filePath) return { ok: false, canceled: true };

  const pdf = await event.sender.printToPDF({
    printBackground: true,
    pageSize: "A4",
    marginsType: 0,
    landscape: false,
    preferCSSPageSize: true
  });
  fs.writeFileSync(choice.filePath, pdf);
  return { ok: true, filePath: choice.filePath };
}

async function printRaw(event, payload) {
  assertTrustedAppSender(event);
  if (process.platform !== "win32") throw new Error("الطباعة الخام مدعومة في نسخة Windows فقط.");
  const printerName = String(payload && payload.printerName || "").trim();
  if (!printerName || printerName.length > 256) throw new Error("اسم الطابعة غير صالح.");

  const printers = await event.sender.getPrintersAsync();
  if (!printers.some((printer) => printer.name === printerName)) {
    throw new Error("الطابعة المحددة غير مثبتة أو غير متاحة.");
  }

  const raw = payload && payload.data;
  let bytes;
  if (typeof raw === "string") {
    if (raw.length > 6 * 1024 * 1024 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw)) {
      throw new Error("بيانات RAW غير صالحة أو كبيرة جدًا.");
    }
    bytes = Buffer.from(raw, "base64");
  } else if (raw instanceof Uint8Array) {
    bytes = Buffer.from(raw);
  } else if (raw instanceof ArrayBuffer) {
    bytes = Buffer.from(new Uint8Array(raw));
  } else {
    throw new Error("أرسل بيانات الطباعة كـ Uint8Array أو Base64.");
  }
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw new Error("حجم مهمة RAW يجب أن يكون بين 1 بايت و4 ميجابايت.");

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rrr-raw-print-"));
  const dataPath = path.join(tempDir, "job.prn");
  const scriptPath = app.isPackaged
    ? path.join(process.resourcesPath, "print-raw.ps1")
    : path.join(__dirname, "print-raw.ps1");
  try {
    if (!fs.existsSync(scriptPath)) throw new Error("ملف دعم الطباعة الخام غير موجود داخل الحزمة.");
    fs.writeFileSync(dataPath, bytes);
    await execFileAsync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", scriptPath, "-PrinterName", printerName, "-FilePath", dataPath
    ], { windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024 });
    return { ok: true, bytesWritten: bytes.length, printerName };
  } catch (error) {
    const detail = error && error.stderr ? String(error.stderr) : String(error && error.message || error);
    throw new Error("فشلت الطباعة الخام: " + detail.slice(0, 1200));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

ipcMain.handle("rrr:get-device-identity", () => readDeviceIdentity());
ipcMain.handle("rrr:save-device-identity", (_event, identity) => saveDeviceIdentity(identity));
ipcMain.handle("rrr:printers:list", (event) => listPrinters(event));
ipcMain.handle("rrr:print:current-page", (event, options) => printCurrentPage(event, options || {}));
ipcMain.handle("rrr:print:save-pdf", (event) => saveCurrentPagePdf(event));
ipcMain.handle("rrr:print:raw", (event, payload) => printRaw(event, payload || {}));

app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return;
  if (process.env.RRR_PORTABLE_SMOKE_TEST === "1") {
    const resultPath = process.env.RRR_PORTABLE_SMOKE_RESULT;
    let smokeWindow = null;
    let completed = false;
    const finishSmokeTest = (result, exitCode) => {
      if (completed) return;
      completed = true;
      try {
        if (resultPath) fs.writeFileSync(resultPath, JSON.stringify(result, null, 2), "utf8");
      } catch (writeError) {
        process.stderr.write("Unable to write smoke-test result: " + String(writeError) + "\n");
        exitCode = 1;
      }
      try {
        if (smokeWindow && !smokeWindow.isDestroyed()) smokeWindow.destroy();
      } catch {}
      app.exit(exitCode);
    };
    const smokeTimeout = setTimeout(() => {
      finishSmokeTest({ ok: false, error: "Timed out while loading " + APP_URL, protocolRequests, protocolFailures }, 1);
    }, 30000);
    const finish = (result, exitCode) => {
      clearTimeout(smokeTimeout);
      finishSmokeTest(result, exitCode);
    };

    try {
      app.setAppUserModelId("com.rrr.shop");
      registerLocalApplication();
      const root = packagedAppRoot();
      smokeWindow = new BrowserWindow({
        width: 1100,
        height: 760,
        show: false,
        webPreferences: {
          partition: "persist:rrr-main",
          preload: path.join(__dirname, "preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false
        }
      });
      const contents = smokeWindow.webContents;
      const consoleErrors = [];
      contents.on("console-message", (_event, level, message, line, sourceId) => {
        if (level >= 2) consoleErrors.push({ message, line, sourceId });
      });
      contents.on("did-fail-load", (_event, errorCode, description, validatedURL, isMainFrame) => {
        if (isMainFrame && errorCode !== -3) {
          finish({
            ok: false, error: "did-fail-load " + errorCode + ": " + description,
            url: validatedURL, bundleRoot: root, protocolRequests, protocolFailures, consoleErrors
          }, 1);
        } else if (!isMainFrame && errorCode !== -3) {
          protocolFailures.push({ url: validatedURL, reason: "resource load failed " + errorCode + ": " + description });
        }
      });
      contents.on("render-process-gone", (_event, details) => {
        finish({
          ok: false, error: "renderer process exited: " + JSON.stringify(details),
          bundleRoot: root, protocolRequests, protocolFailures, consoleErrors
        }, 1);
      });
      contents.once("did-finish-load", async () => {
        try {
          const page = await contents.executeJavaScript([
            "({",
            "readyState: document.readyState,",
            "url: location.href,",
            "title: document.title,",
            "bodyText: (document.body && document.body.innerText || '').trim().slice(0, 1200),",
            "scriptCount: document.querySelectorAll('script[src]').length,",
            "nextScripts: Array.from(document.querySelectorAll('script[src]')).map((script) => script.src).filter((src) => src.includes('/_next/'))",
            "})"
          ].join("\n"));
          const loadedAssets = protocolRequests.filter((url) => url.includes("/_next/"));
          const failedAssets = protocolFailures.filter((item) => item.url && item.url.includes("/_next/"));
          const ok = page.readyState === "complete" &&
            page.url.startsWith(APP_URL) &&
            page.scriptCount > 0 &&
            loadedAssets.length > 0 &&
            failedAssets.length === 0;
          finish({
            ok, page, bundleRoot: root,
            indexHtmlExists: fs.existsSync(path.join(root, "index.html")),
            protocolRequestCount: protocolRequests.length,
            loadedAssetCount: loadedAssets.length,
            failedAssets, protocolFailures, consoleErrors
          }, ok ? 0 : 1);
        } catch (error) {
          finish({
            ok: false, error: String(error && error.stack || error),
            bundleRoot: root, protocolRequests, protocolFailures, consoleErrors
          }, 1);
        }
      });
      smokeWindow.loadURL(APP_URL).catch((error) => {
        finish({
          ok: false, error: String(error && error.stack || error),
          bundleRoot: root, protocolRequests, protocolFailures, consoleErrors
        }, 1);
      });
    } catch (error) {
      clearTimeout(smokeTimeout);
      finishSmokeTest({
        ok: false, error: String(error && error.stack || error),
        appIsPackaged: app.isPackaged, resourcesPath: process.resourcesPath,
        appPath: app.getAppPath(), executablePath: process.execPath,
        checkedPaths: appBundleCandidates(), protocolRequests, protocolFailures
      }, 1);
    }
    return;
  }

  try {
    app.setAppUserModelId("com.rrr.shop");
    registerLocalApplication();
    createMainWindow();
  } catch (error) {
    dialog.showErrorBox("تعذر تشغيل النسخة المحلية", String(error && error.message || error));
    app.quit();
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
