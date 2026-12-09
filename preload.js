const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hub', {
  call: (cmd, args = {}) => ipcRenderer.invoke('helper', { cmd, ...args }),
  selfProcess: () => ipcRenderer.invoke('self-process'),
});
