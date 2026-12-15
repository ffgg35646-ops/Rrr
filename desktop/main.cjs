const { app, BrowserWindow, ipcMain, protocol, shell, dialog } = require("electron");
const fs = require("fs");
const path = require("path");

const SCHEME = "rrr";
const HOST = "app";
const APP_URL = SCHEME + "://" + HOST + "/";
let mainWindow = null;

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

function packagedAppRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "app-bundle")
    : path.join(__dirname, "app-bundle");
}

function registerLocalApplication() {
  const root = path.resolve(packagedAppRoot());
  const entry = path.join(root, "index.html");
  if (!fs.existsSync(entry)) {
    throw new Error("ملفات التطبيق المحلي غير موجودة. أعد بناء نسخة Windows من أمر desktop:build.");
  }

  protocol.registerFileProtocol(SCHEME, (request, callback) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== HOST) return callback({ error: -10 });
      let pathname = decodeURIComponent(parsed.pathname || "/");
      if (pathname === "/") pathname = "/index.html";
      let target = path.resolve(root, "." + pathname);
      if (target !== root && !target.startsWith(root + path.sep)) {
        return callback({ error: -10 });
      }
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
        target = path.join(target, "index.html");
      }
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        return callback({ error: -6 });
      }
      callback({ path: target });
    } catch {
      callback({ error: -6 });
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

ipcMain.handle("rrr:get-device-identity", () => readDeviceIdentity());
ipcMain.handle("rrr:save-device-identity", (_event, identity) => saveDeviceIdentity(identity));

app.whenReady().then(() => {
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
