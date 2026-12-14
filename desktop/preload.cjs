const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("rrrDesktop", {
  saveUrl: (url) => ipcRenderer.invoke("rrr:save-url", url),
  openSignup: (url) => ipcRenderer.invoke("rrr:open-signup", url),
  openWebsite: (url) => ipcRenderer.invoke("rrr:open-website", url),
  reloadApp: () => ipcRenderer.invoke("rrr:reload"),
  changeUrl: () => ipcRenderer.invoke("rrr:change-url"),
  getDeviceIdentity: () => ipcRenderer.invoke("rrr:get-device-identity"),
  saveDeviceIdentity: (identity) => ipcRenderer.invoke("rrr:save-device-identity", identity)
});
