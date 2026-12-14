'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Seules ces fonctions sont accessibles à la page : aucun accès direct au disque
contextBridge.exposeInMainWorld('lovaStore', {
  load: () => ipcRenderer.invoke('store:load'),
  save: (json) => ipcRenderer.invoke('store:save', json),
  info: () => ipcRenderer.invoke('store:info'),
  openBackups: () => ipcRenderer.invoke('store:openBackups'),
  backupNow: () => ipcRenderer.invoke('store:backupNow')
});
