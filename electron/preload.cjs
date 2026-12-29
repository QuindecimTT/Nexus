const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('nexus', {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke('nexus', name, args);
    if (r.error) throw new Error(r.error);
    return r.value;
  },
  on: (name, fn) => {
    const h = (_e, n, payload) => n === name && fn(payload);
    ipcRenderer.on('nexus:event', h);
    return () => ipcRenderer.off('nexus:event', h);
  },
  pathOf: (file) => webUtils.getPathForFile(file),
});
