const { app, BrowserWindow, ipcMain, protocol, session, shell, dialog } = require("electron");
const fs = require("fs");
const path = require("path");
const printerService = require("./printer.cjs");
const portableUpdater = require("./updater.cjs");
const scaleService = require("./scale-service.cjs");

// A portable build keeps its complete local database and device identity beside the EXE.
const portableExecutableDirectory = process.env.PORTABLE_EXECUTABLE_DIR;
if (portableExecutableDirectory) {
  const portableDataRoot = path.join(portableExecutableDirectory, "RRR-Data");
  const portableUserData = path.join(portableDataRoot, "UserData");
  const portableSessionData = path.join(portableDataRoot, "SessionData");
  try {
    fs.mkdirSync(portableUserData, { recursive: true });
    fs.mkdirSync(portableSessionData, { recursive: true });
    app.setPath("userData", portableUserData);
    app.setPath("sessionData", portableSessionData);
  } catch (error) {
    process.stderr.write("Unable to prepare portable data folder: " + String(error && error.message || error) + "\\n");
  }
}


const SCHEME = "rrr";
const HOST = "app";
const APP_URL = SCHEME + "://" + HOST + "/";
const hasSingleInstanceLock = app.requestSingleInstanceLock();
let mainWindow = null;
let portableUpdateCheckPromise = null;
let applyingUpdateOnExit = false;
let allowQuitAfterUpdate = false;
const desktopLogs = [];
let latestScaleEvent = { type: "disconnected", port: "", raw: "" };
const scaleDiagnosticsEvents = [];
let latestScaleRawData = null;
let latestRecognizedScaleData = null;

function serialiseDetails(value) {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack || "" };
  if (value === undefined || value === null) return null;
  try { return JSON.parse(JSON.stringify(value)); }
  catch { return String(value); }
}

function publishDesktopEvent(channel, entry) {
  if (channel === "rrr:scale" && entry && typeof entry === "object") {
    const scaleEntry = serialiseDetails(entry);
    scaleDiagnosticsEvents.push(scaleEntry);
    if (scaleDiagnosticsEvents.length > 100) scaleDiagnosticsEvents.shift();
    if (["connected", "data", "disconnected"].includes(scaleEntry.type)) latestScaleEvent = scaleEntry;
    if (scaleEntry.type === "raw-data") latestScaleRawData = scaleEntry;
    if (scaleEntry.type === "data") latestRecognizedScaleData = scaleEntry;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send(channel, entry); } catch {}
  }
}


function runPowerShellJson(script) {
  return new Promise((resolve, reject) => {
    const { execFile } = require("child_process");
    execFile("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], {
      windowsHide: true, timeout: 12000, maxBuffer: 1024 * 1024
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error(String(stderr || error.message || error).trim()));
      try { resolve(JSON.parse(String(stdout || "").trim())); }
      catch (parseError) { reject(new Error("تعذر قراءة نتيجة فحص Windows: " + String(parseError.message || parseError))); }
    });
  });
}
async function getScaleDiagnostics() {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$os = Get-WmiObject -Class Win32_OperatingSystem",
    "$ports = @([System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object)",
    "$devices = @()",
    "$drivers = @()",
    "$historicalDevices = @()",
    "try { $historicalDevices = @('USB','USBSTOR','FTDIBUS','FTDI','PROLIFIC','Ports','HID' | ForEach-Object { $root = 'HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\' + $_; if (Test-Path $root) { Get-ChildItem -Path $root -Recurse -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-ItemProperty -Path $_.PSPath -ErrorAction SilentlyContinue; if ($p.FriendlyName -or $p.DeviceDesc -or $p.HardwareID) { @{ registryPath=$_.Name; name=[string]$p.FriendlyName; deviceDescription=[string]$p.DeviceDesc; manufacturer=[string]$p.Mfg; service=[string]$p.Service; classGuid=[string]$p.ClassGUID; driverKey=[string]$p.Driver; configFlags=$p.ConfigFlags; hardwareIds=@($p.HardwareID); compatibleIds=@($p.CompatibleIDs); presence='registry-recorded-not-confirmed' } } } } } | Select-Object -First 500) } catch {}",
    "$serialPorts = @()",
    "try { $devices = @(Get-WmiObject -Class Win32_PnPEntity | Where-Object { $_.Name -match 'COM[0-9]+|scale|weigh|balance|serial|usb' -or $_.PNPDeviceID -match 'USB|VID_|PID_|SERIAL|FTDIBUS|PROLIFIC|CH340|CP210' } | ForEach-Object { @{ name=$_.Name; manufacturer=$_.Manufacturer; pnpDeviceId=$_.PNPDeviceID; deviceId=$_.DeviceID; pnpClass=$_.PNPClass; configManagerErrorCode=$_.ConfigManagerErrorCode; status=$_.Status; service=$_.Service; classGuid=$_.ClassGuid; hardwareIds=@($_.HardwareID); compatibleIds=@($_.CompatibleID); present=$true } }) } catch {}",
    "try { $drivers = @(Get-WmiObject -Class Win32_PnPSignedDriver | Where-Object { $_.DeviceName -match 'COM[0-9]+|scale|weigh|balance|serial|usb|hid' -or $_.DeviceID -match 'USB|VID_|PID_|SERIAL|FTDIBUS|PROLIFIC|CH340|CP210' -or $_.HardwareID -match 'USB|VID_|PID_|SERIAL|FTDIBUS|PROLIFIC|CH340|CP210' } | Select-Object -First 250 | ForEach-Object { @{ deviceName=$_.DeviceName; deviceId=$_.DeviceID; manufacturer=$_.Manufacturer; driverProvider=$_.DriverProviderName; driverVersion=$_.DriverVersion; driverDate=$_.DriverDate; infName=$_.InfName; isSigned=$_.IsSigned; hardwareIds=@($_.HardwareID); compatibleIds=@($_.CompatibleID) } }) } catch {}",
    "try { $serialPorts = @(Get-WmiObject -Class Win32_SerialPort | ForEach-Object { @{ name=$_.Name; deviceId=$_.DeviceID; pnpDeviceId=$_.PNPDeviceID; maxBaudRate=$_.MaxBaudRate; status=$_.Status; availability=$_.Availability; capabilities=@($_.Capabilities) } }) } catch {}",
    "$result = @{ windowsCaption=$os.Caption; windowsVersion=$os.Version; windowsBuild=$os.BuildNumber; windowsArchitecture=$os.OSArchitecture; windowsServicePack=$os.ServicePackMajorVersion; computerSystem=(Get-WmiObject -Class Win32_ComputerSystem | Select-Object -First 1 Manufacturer,Model,SystemType); comPorts=$ports; serialPortApiAvailable=$true; devices=$devices; historicalDevices=$historicalDevices; installedDrivers=$drivers; serialPorts=$serialPorts }",
    "$result | ConvertTo-Json -Depth 7 -Compress"
  ].join("; ");
  let system = null, error = "";
  try { system = await runPowerShellJson(script); } catch (failure) { error = String(failure && failure.message || failure); }
  const recentEvents = scaleDiagnosticsEvents.slice(-80);
  const latestRawData = latestScaleRawData;
  const latestWeightData = latestRecognizedScaleData;
  return {
    checkedAt: new Date().toISOString(), appVersion: app.getVersion(), platform: process.platform,
    runtime: process.versions, system, systemError: error || null,
    scale: serialiseDetails(latestScaleEvent),
    latestRawData: serialiseDetails(latestRawData),
    latestWeightData: serialiseDetails(latestWeightData),
    recentEvents: recentEvents.map((entry) => serialiseDetails(entry)),
    scaleSettings: { baudRate: 9600, parity: "None", dataBits: 8, stopBits: 1, format: "ST,GS,<weight><unit>", encoding: "Latin-1 byte-preserving capture", source: "إعدادات خدمة قراءة الميزان الحالية؛ يمكن أن يرسل الميزان صيغة مختلفة." },
    cableReference: {
      connector: "RS-232 DB9",
      pins: { "2": "RXD", "3": "TXD", "5": "GND" },
      note: "بيانات محول USB/Serial ومعرّفاته تظهر في قائمة أجهزة Windows. نوع الكابل والتوصيل الفعلي لا يمكن اكتشافهما كهربائيًا من Windows؛ يجب تسجيلهما من الملصق أو الفحص المادي."
    }
  };
}
async function exportScaleDiagnostics(details = {}) {
  const report = await getScaleDiagnostics();
  report.customerNotes = {
    scaleModel: String(details && details.model || "").slice(0, 160),
    cableType: String(details && details.cable || "").slice(0, 160),
    usbSerialAdapter: String(details && details.adapter || "").slice(0, 160)
  };
  const choice = await dialog.showSaveDialog(mainWindow, {
    title: "تصدير تقرير تشخيص الميزان",
    defaultPath: "RRR-Scale-Diagnostics-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json",
    filters: [{ name: "JSON", extensions: ["json"] }]
  });
  if (choice.canceled || !choice.filePath) return { canceled: true };
  fs.writeFileSync(choice.filePath, JSON.stringify(report, null, 2), "utf8");
  return { canceled: false, filePath: choice.filePath };
}

let scaleInventoryTimer = null;
let scaleInventoryInFlight = false;
async function publishScaleInventory() {
  if (scaleInventoryInFlight || process.platform !== "win32") return;
  const identity = readDeviceIdentity();
  if (!identity || !identity.deviceSecret) return;
  scaleInventoryInFlight = true;
  try {
    const report = await getScaleDiagnostics();
    const response = await fetch("https://rrr-opal-eight.vercel.app/api/scale-inventory/report", {
      method: "POST",
      headers: { "Authorization": "Bearer " + identity.deviceSecret, "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: identity.deviceId, report }),
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403) desktopLog("تعذر إرسال تقرير تعريفات الميزان.", { status: response.status });
      return;
    }
    desktopLog("تم تحديث جرد أجهزة وتعريفات الميزان في لوحة المالك.");
  } catch (error) {
    desktopLog("تعذر مزامنة جرد الميزان حاليًا؛ سيُعاد المحاولة لاحقًا.", { message: String(error && error.message || error) });
  } finally {
    scaleInventoryInFlight = false;
  }
}
function startScaleInventoryReporting() {
  if (scaleInventoryTimer || process.platform !== "win32") return;
  // Collect after startup and then refresh infrequently; this never opens a COM port.
  const initial = setTimeout(() => { void publishScaleInventory(); }, 45000);
  initial.unref?.();
  scaleInventoryTimer = setInterval(() => { void publishScaleInventory(); }, 10 * 60 * 1000);
  scaleInventoryTimer.unref?.();
}

function desktopLog(message, details = null) {
  const entry = {
    at: new Date().toISOString(),
    level: "info",
    message: String(message || "Desktop event"),
    details: serialiseDetails(details)
  };
  desktopLogs.push(entry);
  if (desktopLogs.length > 200) desktopLogs.splice(0, desktopLogs.length - 200);
  publishDesktopEvent("rrr:log", entry);
  return entry;
}

function desktopError(message, error = null) {
  const entry = {
    at: new Date().toISOString(),
    level: "error",
    message: String(message || "Desktop error"),
    details: serialiseDetails(error)
  };
  desktopLogs.push(entry);
  if (desktopLogs.length > 200) desktopLogs.splice(0, desktopLogs.length - 200);
  publishDesktopEvent("rrr:error", entry);
  publishDesktopEvent("rrr:log", entry);
  return entry;
}

printerService.setLogger({ log: desktopLog, error: desktopError });

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    desktopLog("تم منع تشغيل نسخة ثانية وإعادة النافذة الأساسية.");
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}
let protocolRequests = [];
let protocolFailures = [];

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
  contents.on("render-process-gone", (_event, details) => {
    desktopError("تعطل محرك عرض واجهة السيستم.", details);
  });
  contents.on("console-message", (_event, level, message, line, sourceId) => {
    if (level >= 2) desktopError("خطأ داخل واجهة السيستم.", { level, message, line, sourceId });
  });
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
      desktopError("فشل تحميل ملف من التطبيق المحلي.", { errorCode, description: _description, url: _validatedURL });
      dialog.showErrorBox(
        "تعذر تشغيل السيستم",
        "لم يتم تحميل ملفات النسخة المحلية. أغلق البرنامج وأعد تثبيت حزمة Windows 7 Offline الصحيحة.\n\nرمز الخطأ: " + errorCode
      );
      app.quit();
    }
  });
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadURL(APP_URL).catch((error) => {
    desktopError("تعذر فتح واجهة التطبيق المحلي.", error);
    dialog.showErrorBox("تعذر تشغيل السيستم", String(error && error.message || error));
    app.quit();
  });
}

ipcMain.handle("rrr:get-app-version", () => app.getVersion());
ipcMain.handle("rrr:check-for-update", async () => {
  // If the automatic check is already downloading, wait for its real progress to finish.
  if (portableUpdateCheckPromise) await portableUpdateCheckPromise;
  try {
    return await portableUpdater.checkForWindowsUpdate({
      window: mainWindow,
      force: true,
      onProgress: (entry) => publishDesktopEvent("rrr:update-progress", entry)
    });
  } catch (error) {
    publishDesktopEvent("rrr:update-progress", { phase: "error", message: String(error && error.message || error) });
    throw error;
  }
});
ipcMain.handle("rrr:get-update-status", () => portableUpdater.getPendingWindowsUpdateStatus());
ipcMain.handle("rrr:apply-update-and-restart", async () => {
  const result = await portableUpdater.applyPendingWindowsUpdate();
  if (!result.applied) throw new Error("لا يوجد تحديث جاهز للتطبيق.");
  allowQuitAfterUpdate = true;
  setImmediate(() => app.quit());
  return result;
});
ipcMain.handle("rrr:scale:status", () => latestScaleEvent);
ipcMain.handle("rrr:scale:diagnostics", () => getScaleDiagnostics());
ipcMain.handle("rrr:scale:diagnostics:export", (_event, details) => exportScaleDiagnostics(details));
ipcMain.handle("rrr:logs:list", () => desktopLogs.slice(-100));
ipcMain.handle("rrr:get-device-identity", () => readDeviceIdentity());
ipcMain.handle("rrr:save-device-identity", (_event, identity) => saveDeviceIdentity(identity));

app.on("before-quit", (event) => {
  scaleService.stop();
  printerService.stopQueueProcessor?.();
  if (allowQuitAfterUpdate || !portableUpdater.hasPendingWindowsUpdate() || applyingUpdateOnExit) return;
  event.preventDefault();
  applyingUpdateOnExit = true;
  portableUpdater.applyPendingWindowsUpdate().then((result) => {
    if (result.applied) desktopLog("تم تجهيز التحديث وسيتم تشغيل النسخة الجديدة بعد إغلاق البرنامج.", result);
    allowQuitAfterUpdate = true;
    app.quit();
  }).catch((error) => {
    desktopError("تعذر تجهيز التحديث التلقائي. سيظل الإصدار الحالي متاحًا ويمكن إعادة المحاولة.", error);
    allowQuitAfterUpdate = true;
    app.quit();
  });
});

app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return;
  desktopLog("بدأ تشغيل السيستم.", { version: app.getVersion(), packaged: app.isPackaged, platform: process.platform });
  startScaleInventoryReporting();
  const smokeTestResultArg = process.argv.find((argument) => argument.startsWith("--rrr-smoke-result="));
  if (process.env.RRR_PORTABLE_SMOKE_TEST === "1" || process.argv.includes("--rrr-smoke-test")) {
    const resultPath = process.env.RRR_PORTABLE_SMOKE_RESULT || smokeTestResultArg?.slice("--rrr-smoke-result=".length);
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
            "desktopBridge: Boolean(window.rrrDesktop),",
            "bodyText: (document.body && document.body.innerText || '').trim().slice(0, 1200),",
            "scriptCount: document.querySelectorAll('script[src]').length,",
            "nextScripts: Array.from(document.querySelectorAll('script[src]')).map((script) => script.src).filter((src) => src.includes('/_next/'))",
            "})"
          ].join("\n"));
          const desktopApi = await contents.executeJavaScript([
            "({",
            "hasPrinterDiscovery: Boolean(window.rrrDesktop && typeof window.rrrDesktop.getPrinters === 'function'),",
            "hasPdfPrinting: Boolean(window.rrrDesktop && typeof window.rrrDesktop.printPdf === 'function'),",
            "hasVersion: Boolean(window.rrrDesktop && typeof window.rrrDesktop.getAppVersion === 'function'),",
            "hasLogs: Boolean(window.rrrDesktop && typeof window.rrrDesktop.onLog === 'function' && typeof window.rrrDesktop.onError === 'function')",
            "})"
          ].join("\n"));
          desktopApi.version = desktopApi.hasVersion ? await contents.executeJavaScript("window.rrrDesktop.getAppVersion()") : "";
          const loadedAssets = protocolRequests.filter((url) => url.includes("/_next/"));
          const failedAssets = protocolFailures.filter((item) => item.url && item.url.includes("/_next/"));
          const ok = page.readyState === "complete" &&
            page.url.startsWith(APP_URL) &&
            page.scriptCount > 0 &&
            page.desktopBridge &&
            desktopApi.hasPrinterDiscovery && desktopApi.hasPdfPrinting &&
            desktopApi.hasVersion && desktopApi.hasLogs && Boolean(desktopApi.version) &&
            loadedAssets.length > 0 &&
            failedAssets.length === 0 &&
            (!portableExecutableDirectory || app.getPath("userData").startsWith(path.join(portableExecutableDirectory, "RRR-Data")));
          finish({
            ok, page, desktopApi, bundleRoot: root,
            portableDataMode: Boolean(portableExecutableDirectory),
            portableDataPath: app.getPath("userData"),
            portableSessionDataPath: app.getPath("sessionData"),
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

  printerService.startQueueProcessor?.();
  desktopLog("بدأت مراقبة طابور الطباعة المحفوظ محليًا.");
  if (process.platform === "win32") {
    scaleService.start((entry) => publishDesktopEvent("rrr:scale", entry));
    desktopLog("بدأ البحث التلقائي عن ميزان RS-232 على منافذ COM.");
  }

  try {
    app.setAppUserModelId("com.rrr.shop");
    registerLocalApplication();
    createMainWindow();
    const checkWindowsUpdates = () => {
      if (portableUpdateCheckPromise || !mainWindow || mainWindow.isDestroyed()) return portableUpdateCheckPromise;
      portableUpdateCheckPromise = portableUpdater.checkForWindowsUpdate({
        window: mainWindow,
        onProgress: (entry) => publishDesktopEvent("rrr:update-progress", entry)
      }).then((result) => {
        if (result && result.updateAvailable && result.downloaded) {
          desktopLog("تم تنزيل تحديث Windows والتحقق منه في الخلفية؛ ينتظر إعادة تشغيل البرنامج.", result);
          publishDesktopEvent("rrr:update-progress", { phase: "complete", percent: 100, releaseTag: result.releaseTag });
        }
        return result;
      }).catch((error) => {
        const message = String(error && error.message || error);
        publishDesktopEvent("rrr:update-progress", { phase: "error", message });
        desktopError("تعذر فحص أو تنزيل تحديث Windows في الخلفية. سيستمر البرنامج بالإصدار المحلي.", error);
        return { supported: true, updateAvailable: false, error: message };
      }).finally(() => { portableUpdateCheckPromise = null; });
      return portableUpdateCheckPromise;
    };
    // The update check is optional; it never delays local startup or offline work.
    setTimeout(checkWindowsUpdates, 8000);
    setInterval(checkWindowsUpdates, 60 * 60 * 1000);
    app.on("browser-window-focus", checkWindowsUpdates);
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
