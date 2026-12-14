const { app, BrowserWindow, ipcMain, shell, session, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");
const fs = require("fs");
const path = require("path");

const PARTITION = "persist:rrr-main";
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const UPDATE_CHECK_MIN_INTERVAL_MS = 5 * 60 * 1000;

let mainWindow;
let setupWindow;
let appUrl = "";
let lastUpdateCheckAt = 0;
let updatePromptOpen = false;

function deviceIdentityPath() { return path.join(app.getPath("userData"), "device-identity.json"); }
function readDeviceIdentity() {
  try {
    const value = JSON.parse(fs.readFileSync(deviceIdentityPath(), "utf8"));
    if (typeof value.deviceId === "string" && /^dev_[a-f0-9]{32}$/.test(value.deviceId) &&
        typeof value.deviceSecret === "string" && value.deviceSecret.length >= 32) return value;
  } catch {}
  return null;
}
function saveDeviceIdentity(value) {
  const deviceId = String(value && value.deviceId || "");
  const deviceSecret = String(value && value.deviceSecret || "");
  if (!/^dev_[a-zA-Z0-9_-]{12,120}$/.test(deviceId) || deviceSecret.length < 32 || deviceSecret.length > 180) {
    return { ok: false };
  }
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  fs.writeFileSync(deviceIdentityPath(), JSON.stringify({ deviceId, deviceSecret }, null, 2), "utf8");
  return { ok: true, deviceId, deviceSecret };
}

function configPath() { return path.join(app.getPath("userData"), "config.json"); }
function readConfig() {
  try {
    const value = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    return typeof value.appUrl === "string" ? value.appUrl : "";
  } catch { return ""; }
}
function validAppUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname));
  } catch { return false; }
}

function clearUpdateProgress() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(-1);
}

async function checkForDesktopUpdates(force = false) {
  if (!app.isPackaged || process.platform !== "win32") return;
  if (!force && Date.now() - lastUpdateCheckAt < UPDATE_CHECK_MIN_INTERVAL_MS) return;

  lastUpdateCheckAt = Date.now();
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    // Network errors are expected when the computer is offline. Retry on a later
    // window focus or scheduled check without interrupting the local application.
    console.warn("[السيستم updater] Update check failed:", error && error.message ? error.message : error);
    clearUpdateProgress();
  }
}

function configureAutoUpdates() {
  if (!app.isPackaged || process.platform !== "win32") return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on("checking-for-update", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(0, { mode: "indeterminate" });
  });

  autoUpdater.on("update-available", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(0, { mode: "normal" });
  });

  autoUpdater.on("update-not-available", clearUpdateProgress);

  autoUpdater.on("download-progress", (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const fraction = Math.max(0, Math.min(1, Number(progress.percent || 0) / 100));
      mainWindow.setProgressBar(fraction);
    }
  });

  autoUpdater.on("update-downloaded", async (info) => {
    clearUpdateProgress();
    if (updatePromptOpen) return;
    updatePromptOpen = true;

    try {
      const version = info && info.version ? info.version : "الجديد";
      const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const result = await dialog.showMessageBox(owner, {
        type: "info",
        title: "تحديث السيستم جاهز",
        message: `تم تنزيل تحديث البرنامج إصدار ${version}.`,
        detail: "يمكنك إعادة تشغيل البرنامج الآن لتثبيت التحديث، أو اختيار لاحقًا. عند إغلاق البرنامج سيتم تثبيت التحديث تلقائيًا.",
        buttons: ["إعادة التشغيل الآن", "لاحقًا"],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      });

      if (result.response === 0) {
        app.isQuittingForUpdate = true;
        autoUpdater.quitAndInstall(false, true);
      }
    } catch (error) {
      console.warn("[السيستم updater] Could not show update prompt:", error && error.message ? error.message : error);
    } finally {
      updatePromptOpen = false;
    }
  });

  autoUpdater.on("error", (error) => {
    clearUpdateProgress();
    // Do not show an error dialog for offline PCs or temporary GitHub outages.
    console.warn("[السيستم updater] Update error:", error && error.message ? error.message : error);
  });

  // First check shortly after startup, then retry hourly. Focusing the app also
  // checks again, so a machine that reconnects to the internet is not left stale.
  setTimeout(() => checkForDesktopUpdates(false), 12000);
  setInterval(() => checkForDesktopUpdates(true), UPDATE_CHECK_INTERVAL_MS);
}

function createSetupWindow() {
  setupWindow = new BrowserWindow({
    width: 560, height: 440, resizable: false, maximizable: false,
    autoHideMenuBar: true, title: "إعداد السيستم",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  setupWindow.loadFile(path.join(__dirname, "setup.html"));
  setupWindow.on("closed", () => { setupWindow = null; });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360, height: 860, minWidth: 980, minHeight: 640,
    show: false, autoHideMenuBar: true, backgroundColor: "#f5f7fb",
    title: "السيستم - إدارة الأعمال",
    webPreferences: {
      partition: PARTITION, preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false
    }
  });

  const contents = mainWindow.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, targetUrl) => {
    let sameOrigin = false;
    try { sameOrigin = new URL(targetUrl).origin === new URL(appUrl).origin; } catch {}
    if (!sameOrigin) {
      event.preventDefault();
      if (targetUrl.startsWith("https://") || targetUrl.startsWith("http://")) shell.openExternal(targetUrl);
    }
  });
  contents.on("did-fail-load", (_event, errorCode, _description, _validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadFile(path.join(__dirname, "offline.html"));
    }
  });
  contents.on("did-finish-load", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  contents.session.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === "notifications");
  });
  mainWindow.on("focus", () => checkForDesktopUpdates(false));
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.loadURL(appUrl);
}

ipcMain.handle("rrr:save-url", async (_event, value) => {
  const clean = String(value || "").trim().replace(/\/$/, "");
  if (!validAppUrl(clean)) return { ok: false, message: "أدخل رابط النظام الصحيح ويبدأ بـ https://" };
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify({ appUrl: clean }, null, 2), "utf8");
  appUrl = clean;
  if (setupWindow && !setupWindow.isDestroyed()) setupWindow.close();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  createMainWindow();
  return { ok: true };
});

ipcMain.handle("rrr:open-website", async (_event, value) => {
  const clean = String(value || "").trim().replace(/\/$/, "");
  if (!validAppUrl(clean)) return { ok: false };
  await shell.openExternal(clean + "/");
  return { ok: true };
});

ipcMain.handle("rrr:open-signup", async (_event, value) => {
  const clean = String(value || "").trim().replace(/\/$/, "");
  if (!validAppUrl(clean)) return { ok: false };
  await shell.openExternal(clean + "/signup");
  return { ok: true };
});

ipcMain.handle("rrr:get-device-identity", () => readDeviceIdentity());

ipcMain.handle("rrr:save-device-identity", (_event, identity) => saveDeviceIdentity(identity));

ipcMain.handle("rrr:reload", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(appUrl);
});

ipcMain.handle("rrr:change-url", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  createSetupWindow();
});

app.whenReady().then(() => {
  app.setAppUserModelId("com.rrr.shop");
  session.fromPartition(PARTITION);
  configureAutoUpdates();

  appUrl = readConfig();
  if (appUrl && validAppUrl(appUrl)) createMainWindow();
  else createSetupWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      if (appUrl && validAppUrl(appUrl)) createMainWindow();
      else createSetupWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
