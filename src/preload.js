const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  video: (id) => ipcRenderer.invoke('video', id),
  title: (id) => ipcRenderer.invoke('title', id),
  playlist: (list) => ipcRenderer.invoke('playlist', list),
  download: (request) => ipcRenderer.invoke('download', request),
  cancel: () => ipcRenderer.invoke('cancel'),
  forget: (key) => ipcRenderer.invoke('forget', key),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  onProgress: (callback) => ipcRenderer.on('progress', (_e, data) => callback(data)),
});
