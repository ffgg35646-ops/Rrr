const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rrrDesktop", {
  getDeviceIdentity: () => ipcRenderer.invoke("rrr:get-device-identity"),
  saveDeviceIdentity: (identity) => ipcRenderer.invoke("rrr:save-device-identity", identity),
  getPrinters: () => ipcRenderer.invoke("rrr:printers:list"),
  printCurrentPage: (options) => ipcRenderer.invoke("rrr:print:current-page", options || {}),
  saveCurrentPagePdf: () => ipcRenderer.invoke("rrr:print:save-pdf"),
  printRaw: (printerName, data) => ipcRenderer.invoke("rrr:print:raw", { printerName, data }),
  offlineOnly: true,
  getPrinters: () => ipcRenderer.invoke("rrr:printers:list"),
  printCurrentPage: (options) => ipcRenderer.invoke("rrr:print:page", options || {}),
  saveCurrentPagePdf: () => ipcRenderer.invoke("rrr:print:pdf"),
  printRaw: (payload) => ipcRenderer.invoke("rrr:print:raw", payload || {})
});
