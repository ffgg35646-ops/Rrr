const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rrrDesktop", {
  getDeviceIdentity: () => ipcRenderer.invoke("rrr:get-device-identity"),
  saveDeviceIdentity: (identity) => ipcRenderer.invoke("rrr:save-device-identity", identity),
  offlineOnly: true
});
