'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['settings:changed', 'open-settings', 'goto-date', 'goto-today', 'quick-add', 'ddl:changed'];

contextBridge.exposeInMainWorld('desk', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  saveWidgetPrefs: (prefs) => ipcRenderer.send('settings:widget-prefs', prefs),
  getEvents: () => ipcRenderer.invoke('events:get'),
  setEvents: (events) => ipcRenderer.invoke('events:set', events),
  getTodos: () => ipcRenderer.invoke('todos:get'),
  setTodos: (todos) => ipcRenderer.invoke('todos:set', todos),
  getDdl: () => ipcRenderer.invoke('ddl:get'),
  refreshDdl: () => ipcRenderer.invoke('ddl:refresh'),
  openUrl: (url) => ipcRenderer.send('app:open-url', url),
  getBounds: () => ipcRenderer.invoke('win:bounds'),
  resize: (width, height) => ipcRenderer.send('win:resize', width, height),
  resizeEnd: () => ipcRenderer.send('win:resize-end'),
  openDataDir: () => ipcRenderer.send('app:open-data-dir'),
  changeDataDir: (useDefault, prefs) => ipcRenderer.invoke('app:change-data-dir', useDefault === true, prefs),
  quit: () => ipcRenderer.send('app:quit'),
  on: (channel, fn) => {
    if (CHANNELS.includes(channel)) ipcRenderer.on(channel, (_e, ...args) => fn(...args));
  },
});
