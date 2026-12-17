const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  if (typeof callback !== "function") return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("rrrDesktop", {
  getDeviceIdentity: () => ipcRenderer.invoke("rrr:get-device-identity"),
  saveDeviceIdentity: (identity) => ipcRenderer.invoke("rrr:save-device-identity", identity),
  getPrinters: () => ipcRenderer.invoke("rrr:printers:list"),
  printCurrentPage: (options) => ipcRenderer.invoke("rrr:print:page", options || {}),
  printPdf: (payload) => ipcRenderer.invoke("rrr:print:pdf-file", payload || {}),
  saveCurrentPagePdf: () => ipcRenderer.invoke("rrr:print:pdf"),
  printRaw: (payload) => ipcRenderer.invoke("rrr:print:raw", payload || {}),
  getAppVersion: () => ipcRenderer.invoke("rrr:get-app-version"),
  getLogs: () => ipcRenderer.invoke("rrr:logs:list"),
  checkForUpdates: () => ipcRenderer.invoke("rrr:updates:check"),
  installDownloadedUpdate: () => ipcRenderer.invoke("rrr:updates:install"),
  onUpdateAvailable: (callback) => subscribe("rrr:update-available", callback),
  onUpdateDownloaded: (callback) => subscribe("rrr:update-downloaded", callback),
  onUpdateError: (callback) => subscribe("rrr:update-error", callback),
  onLog: (callback) => subscribe("rrr:log", callback),
  onError: (callback) => subscribe("rrr:error", callback),
  offlineOnly: true
});
