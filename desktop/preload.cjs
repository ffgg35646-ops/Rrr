const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("rrrDesktop", {
  saveUrl: (url) => ipcRenderer.invoke("rrr:save-url", url),
  reloadApp: () => ipcRenderer.invoke("rrr:reload"),
  changeUrl: () => ipcRenderer.invoke("rrr:change-url")
});
