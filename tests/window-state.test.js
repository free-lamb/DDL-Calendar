'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createRequire } = require('node:module');
const { readFileSync } = require('node:fs');
const { Script } = require('node:vm');

const entry = require.resolve('../main');
const main = new Script(readFileSync(entry, 'utf8'), { filename: entry });
const appRequire = createRequire(entry);
const noop = () => {};

// Run a fresh main process on each launch. Only the in-memory files survive.
function launch(files) {
  let win;
  class BrowserWindow extends EventEmitter {
    constructor({ x, y, width, height }) {
      super();
      win = this;
      // Windows adds insets on construction, then rounds getBounds() outwards at 125%.
      this.native = { x, y, width: width + 4, height: height + 4 };
      this.webContents = { on: noop, send: noop, setWindowOpenHandler: noop };
    }
    setBounds(b) { this.native = { ...b }; this.emit('move'); }
    getBounds() { return { ...this.native, width: this.native.width + 1, height: this.native.height + 2 }; }
    isMinimized() { return false; }
    isDestroyed() { return false; }
    isVisible() { return true; }
    loadFile() {}
  }
  const fs = {
    existsSync: (p) => files.has(p), mkdirSync: noop,
    readFileSync(p) {
      if (!files.has(p)) throw Object.assign(new Error('Missing file'), { code: 'ENOENT' });
      return files.get(p);
    },
    writeFileSync: (p, data) => files.set(p, data),
    copyFileSync: (src, dst) => files.set(dst, files.get(src)),
    renameSync(src, dst) { files.set(dst, files.get(src)); files.delete(src); },
  };
  const app = Object.assign(new EventEmitter(), {
    getPath: () => '.', setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true,
    whenReady: () => ({ then: (init) => init() }), getLoginItemSettings: () => ({}), isPackaged: true,
  });
  const display = { scaleFactor: 1.25, workArea: { x: 0, y: 0, width: 1536, height: 824 } };
  const screen = { on: noop, getAllDisplays: () => [display], getPrimaryDisplay: () => display, getDisplayMatching: () => display };
  const ipcMain = new EventEmitter();
  const handlers = {};
  ipcMain.handle = (name, fn) => { handlers[name] = fn; };
  class Tray extends EventEmitter { setContextMenu() {} setImage() {} setToolTip() {} }
  const electron = { app, BrowserWindow, screen, ipcMain, Tray, Menu: { buildFromTemplate: noop }, globalShortcut: { register: noop } };
  const mocks = { fs, electron, './win32': { taskbarCreatedMessage: noop }, './ddl': { create: noop } };
  main.runInNewContext({
    require: (id) => mocks[id] || appRequire(id), __dirname, process: { env: { DESKCAL_USER_DATA: '.' } },
    setTimeout: () => 1, clearTimeout: noop, setInterval: noop, console,
  });
  return {
    place({ x, y, width, height }) {
      ipcMain.emit('win:resize', {}, width, height);
      ipcMain.emit('win:resize-end');
      Object.assign(win.native, { x, y });
      win.emit('move');
    },
    collapse: (collapsed) => handlers['settings:set']({}, { collapsed }),
    quit: () => app.emit('before-quit'),
    check(expected) {
      assert.deepEqual(win.native, expected, 'actual window rectangle');
      assert.deepEqual({ ...handlers['win:bounds']() }, expected, 'starting rectangle for the next drag');
    },
  };
}

test('125% scaling does not accumulate insets or rounding across mode changes and restarts', () => {
  const files = new Map();
  const full = { x: 121, y: 57, width: 427, height: 681 };
  const compact = { x: 1003, y: 399, width: 299, height: 157 };
  let app = launch(files);
  app.place(full);
  app.collapse(true);
  app.place(compact);
  for (let i = 0; i < 6; i++) {
    const collapsed = i % 2 === 0;
    app.check(collapsed ? compact : full);
    app.quit();
    const saved = JSON.parse(files.get('settings.json'));
    assert.deepEqual(saved.bounds, full);
    assert.deepEqual(saved.compactBounds, compact);
    assert.equal(saved.collapsed, collapsed);
    app = launch(files);
    app.check(collapsed ? compact : full);
    app.collapse(!collapsed);
  }
});
