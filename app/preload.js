'use strict';
// renderer に渡す窓口。ipcRenderer そのものは渡さず、決まった操作だけを公開する。
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('avatar', {
  onView(cb) {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('avatar:view', (_event, view) => cb(view));
  },
  setIgnoreMouse(v) {
    ipcRenderer.send('avatar:set-ignore-mouse', v === true);
  },
  dragStart(x, y) {
    ipcRenderer.send('avatar:drag-start', x, y);
  },
  dragMove(x, y) {
    ipcRenderer.send('avatar:drag-move', x, y);
  },
  dragEnd() {
    ipcRenderer.send('avatar:drag-end');
  },
  showMenu() {
    ipcRenderer.send('avatar:show-menu');
  },
});
