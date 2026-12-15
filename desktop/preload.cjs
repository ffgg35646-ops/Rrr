const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rrrDesktop", {
  getDeviceIdentity: () => ipcRenderer.invoke("rrr:get-device-identity"),
  saveDeviceIdentity: (identity) => ipcRenderer.invoke("rrr:save-device-identity", identity),
  getPrinters: () => ipcRenderer.invoke("rrr:printers:list"),
  printCurrentPage: (options) => ipcRenderer.invoke("rrr:print:page", options || {}),
  saveCurrentPagePdf: () => ipcRenderer.invoke("rrr:print:pdf"),
  printRaw: (payload) => ipcRenderer.invoke("rrr:print:raw", payload || {}),
  offlineOnly: true
});
