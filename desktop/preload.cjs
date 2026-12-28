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
  getPrintQueue: () => ipcRenderer.invoke("rrr:print:queue:list"),
  retryPrintJob: (jobId) => ipcRenderer.invoke("rrr:print:queue:retry", { jobId }),
  removePrintJob: (jobId) => ipcRenderer.invoke("rrr:print:queue:remove", { jobId }),
  printPdf: (payload) => ipcRenderer.invoke("rrr:print:pdf-file", payload || {}),
  saveCurrentPagePdf: (options) => ipcRenderer.invoke("rrr:print:pdf", options || {}),
  printRaw: (payload) => ipcRenderer.invoke("rrr:print:raw", payload || {}),
  openCashDrawer: (payload) => ipcRenderer.invoke("rrr:drawer:kick", payload || {}),
  getAppVersion: () => ipcRenderer.invoke("rrr:get-app-version"),
  checkForUpdate: () => ipcRenderer.invoke("rrr:check-for-update"),
  getUpdateStatus: () => ipcRenderer.invoke("rrr:get-update-status"),
  applyUpdateAndRestart: () => ipcRenderer.invoke("rrr:apply-update-and-restart"),
  onUpdateProgress: (callback) => subscribe("rrr:update-progress", callback),
  getScaleStatus: () => ipcRenderer.invoke("rrr:scale:status"),
  getScaleDiagnostics: () => ipcRenderer.invoke("rrr:scale:diagnostics"),
  exportScaleDiagnostics: (details) => ipcRenderer.invoke("rrr:scale:diagnostics:export", details || {}),
  getLogs: () => ipcRenderer.invoke("rrr:logs:list"),
  onLog: (callback) => subscribe("rrr:log", callback),
  onError: (callback) => subscribe("rrr:error", callback),
  onScale: (callback) => subscribe("rrr:scale", callback),
  offlineOnly: false
});
