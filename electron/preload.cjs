const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    getState: () => ipcRenderer.invoke('window:get-state'),
    onStateChange: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('window:state-changed', listener);
      return () => ipcRenderer.removeListener('window:state-changed', listener);
    },
  },
  storage: {
    read: (key) => ipcRenderer.invoke('storage:read', key),
    write: (key, value) => ipcRenderer.invoke('storage:write', key, value),
    getDir: () => ipcRenderer.invoke('storage:get-dir'),
    openDir: () => ipcRenderer.invoke('storage:open-dir'),
  },
  dialog: {
    saveFile: (options) => ipcRenderer.invoke('dialog:save-file', options),
    openFile: (options) => ipcRenderer.invoke('dialog:open-file', options),
  },
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  notify: (payload) => ipcRenderer.invoke('desktop:notify', payload),
});
