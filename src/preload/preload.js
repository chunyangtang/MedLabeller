const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("medLabeller", {
  platform: process.platform,
  selectDataFolder: () => ipcRenderer.invoke("data:select-folder"),
  reloadDataFolder: (folderPath) => ipcRenderer.invoke("data:reload-folder", folderPath),
  saveResults: (folderPath, results) =>
    ipcRenderer.invoke("data:save-results", { folderPath, results }),
  saveSettings: (folderPath, settings) =>
    ipcRenderer.invoke("data:save-settings", { folderPath, settings })
});
