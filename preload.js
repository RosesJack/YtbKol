const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kol', {
  call: (name, data) => ipcRenderer.invoke('action', name, data),
  onState: callback => { ipcRenderer.on('state', (_, state) => callback(state)); }
});
