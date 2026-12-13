const { app, BrowserWindow, ipcMain, shell, session } = require("electron");
const fs = require("fs");
const path = require("path");
const PARTITION = "persist:rrr-main";
let mainWindow;
let setupWindow;
let appUrl = "";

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
function createSetupWindow() {
  setupWindow = new BrowserWindow({
    width: 560, height: 440, resizable: false, maximizable: false,
    autoHideMenuBar: true, title: "إعداد RRR",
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
    title: "RRR - إدارة المحل",
    webPreferences: {
      partition: PARTITION, preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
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
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
