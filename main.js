'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, screen, Notification, shell, globalShortcut, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const S = require('./src/shared');
const win32 = require('./win32');
const ddl = require('./ddl');
const { createStorage } = require('./storage');
const { boundsKey, fitBounds, restoreBounds } = require('./window-bounds');

const AUMID = 'com.deskcalendar.widget';
const HOTKEY = 'Alt+Shift+C';

let win = null;
let tray = null;
let quitting = false;
let settings = S.sanitizeSettings({});
let events = {};
let todos = [];
let deadlines = null; // conference deadline store (ddl.js), created in init()

// ---------- persistence ----------

let storage;
let moving = false;
const failedWrites = new Map();
const dataDir = () => storage.dir;
const dataFile = (name) => storage.file(name);

function readJSON(name, fallback) {
  let error;
  for (const f of [dataFile(name), dataFile(name + '.bak')]) {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') error = new Error(`无法读取 ${f}\n${err.message}`);
    }
  }
  if (error) throw error;
  return fallback;
}

function writeJSON(name, data) {
  try {
    const target = dataFile(name);
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), 'utf8');
    if (fs.existsSync(target)) {
      // A backup used to recover from invalid JSON may be the only readable copy.
      try {
        JSON.parse(fs.readFileSync(target, 'utf8'));
        fs.copyFileSync(target, target + '.bak');
      } catch (err) {
        if (!(err instanceof SyntaxError)) throw err;
      }
    }
    fs.renameSync(tmp, target);
    failedWrites.delete(name);
  } catch (err) {
    console.error(`[data] cannot write ${name}:`, err);
    const firstFailure = !failedWrites.size;
    failedWrites.set(name, data);
    if (firstFailure && !quitting) {
      dialog.showErrorBox('日历更改尚未保存', `请检查磁盘连接、可用空间和写入权限。应用会自动重试，请先不要退出。\n\n${dataDir()}`);
    }
  }
}

function debounce(fn, ms) {
  let t = null;
  const run = () => { clearTimeout(t); t = null; fn(); };
  const d = () => { clearTimeout(t); t = setTimeout(run, ms); };
  d.flush = () => { if (t) run(); };
  return d;
}

const saveSettings = debounce(() => writeJSON('settings.json', settings), 400);
const saveEvents = debounce(() => writeJSON('events.json', events), 250);
const saveTodos = debounce(() => writeJSON('todos.json', todos), 250);

function retryWrites() {
  for (const [name, data] of failedWrites) writeJSON(name, data);
}

function flushData() {
  rememberBounds();
  retryWrites();
  saveSettings.flush();
  saveEvents.flush();
  saveTodos.flush();
}

function publicSettings() {
  const { bounds, compactBounds, ...rest } = settings;
  return { ...rest, dataDir: dataDir(), defaultDataDir: storage.defaultDir, autostart: getAutostart(), hotkey: HOTKEY };
}

// The three preferences used to live in Chromium localStorage, which changes
// with sessionData. Keep them with the calendar across subsequent moves.
function saveWidgetPrefs(prefs) {
  if (!prefs || typeof prefs !== 'object') return;
  const filter = prefs.ddlFilter || {};
  settings.widgetPrefs = {
    lastColor: Object.hasOwn(S.COLORS, prefs.lastColor) ? prefs.lastColor : 'blue',
    todoCollapsed: !!prefs.todoCollapsed,
    ddlFilter: {
      field: ['AI', 'IR'].includes(filter.field) ? filter.field : 'all',
      rank: ['A', 'B'].includes(filter.rank) ? filter.rank : 'all',
      showClosed: !!filter.showClosed,
    },
  };
  saveSettings();
}

async function changeDataDir(useDefault, prefs) {
  if (moving || quitting) return { status: 'error', message: '请稍后再试。' };
  moving = true;
  try {
    let folder = storage.defaultDir;
    if (!useDefault) {
      const pick = await dialog.showOpenDialog(win, {
        title: '选择一个空文件夹存放日历数据', buttonLabel: '选择文件夹',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (pick.canceled || !pick.filePaths.length || quitting) return { status: 'cancelled' };
      folder = pick.filePaths[0];
    }
    const target = storage.destination(folder);
    if (target === dataDir()) return { status: 'unchanged' };
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: '迁移日历数据', buttons: ['确认迁移', '取消'], defaultId: 1, cancelId: 1,
      message: target === storage.defaultDir ? '将数据迁回默认位置？' : '将日历数据迁移到新位置？',
      detail: `当前位置\n${dataDir()}\n\n新位置\n${target}\n\n日程、待办、设置和备份会在校验通过后从原位置移除。运行缓存从下次启动起写入新位置，旧缓存保留。`,
    });
    if (response !== 0 || quitting) return { status: 'cancelled' };

    if (!settings.widgetPrefs) saveWidgetPrefs(prefs);
    flushData();
    if (failedWrites.size) throw new Error('当前更改还未保存，请检查磁盘连接和可用空间后重试。');
    storage.move(target, { 'settings.json': settings, 'events.json': events, 'todos.json': todos });
    send('settings:changed', publicSettings());
    return { status: 'ok', path: dataDir(), message: storage.retainedOriginals
      ? '位置已切换，原目录仍有数据副本。请先检查新位置的磁盘连接和文件完整性。' : undefined };
  } catch (err) {
    console.error('[migration]', err);
    const message = err.code ? '无法迁移，请检查磁盘连接、文件夹权限和可用空间。' : err.message;
    return { status: 'error', message };
  } finally {
    moving = false;
  }
}

function updateSettings(patch) {
  patch = { ...patch };
  // Only the main process owns the native window rectangles.
  delete patch.bounds;
  delete patch.compactBounds;
  delete patch.dataDir;
  delete patch.defaultDataDir;
  if ('autostart' in patch) {
    setAutostart(!!patch.autostart);
    delete patch.autostart;
  }
  if ('collapsed' in patch && !!patch.collapsed !== settings.collapsed) rememberBounds();
  const prev = settings;
  settings = S.sanitizeSettings({ ...settings, ...patch });
  saveSettings();
  if (prev.collapsed !== settings.collapsed) applyBounds();
  if (prev.layer !== settings.layer) applyLayer();
  if (prev.locked !== settings.locked && win) win.setMovable(!settings.locked);
  if (settings.notify && !prev.notify) ensureStartMenuShortcut();
  if (settings.showDdl && !prev.showDdl) deadlines?.refreshIfStale();
  buildTrayMenu();
  if (tray) tray.setToolTip(trayTooltip());
  const pub = publicSettings();
  send('settings:changed', pub);
  return pub;
}

// ---------- autostart ----------

function loginItemOptions() {
  return app.isPackaged ? {} : { path: process.execPath, args: [path.resolve(app.getAppPath())] };
}
function getAutostart() {
  try {
    return app.getLoginItemSettings(loginItemOptions()).openAtLogin;
  } catch {
    return false;
  }
}
function setAutostart(on) {
  app.setLoginItemSettings({ openAtLogin: on, ...loginItemOptions() });
}

// Windows only delivers toasts for apps with a Start Menu shortcut carrying their AppUserModelID.
function ensureStartMenuShortcut() {
  if (process.env.DESKCAL_USER_DATA || !app.isPackaged || process.platform !== 'win32') return;
  const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', '桌面日历.lnk');
  try {
    shell.writeShortcutLink(lnk, 'create', { target: process.execPath, appUserModelId: AUMID, description: '桌面日历' });
  } catch (err) {
    console.warn('[shortcut]', err.message);
  }
}

// If the app folder was moved, repoint the autostart entry and our Start Menu shortcuts at this exe.
function repairAfterMove() {
  if (process.env.DESKCAL_USER_DATA || !app.isPackaged || process.platform !== 'win32') return;
  const here = process.execPath.toLowerCase();
  const runKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  execFile('reg', ['query', runKey, '/v', AUMID], { windowsHide: true }, (err, stdout) => {
    if (err) return; // autostart is off
    const m = /REG_SZ\s+"?(.+?)"?\s*$/m.exec(stdout);
    if (m && m[1].toLowerCase() !== here) setAutostart(true);
  });
  const programs = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  for (const name of ['桌面日历.lnk', 'DeskCalendar.lnk']) {
    try {
      const lnk = path.join(programs, name);
      const { target } = shell.readShortcutLink(lnk);
      if (/deskcalendar\.exe$/i.test(target) && target.toLowerCase() !== here) {
        shell.writeShortcutLink(lnk, 'update', { target: process.execPath, cwd: path.dirname(process.execPath) });
      }
    } catch {} // shortcut missing or unreadable
  }
}

// ---------- window ----------

function storeBounds(b) {
  const key = boundsKey(settings.collapsed);
  const prev = settings[key];
  if (prev && prev.x === b.x && prev.y === b.y && prev.width === b.width && prev.height === b.height) return;
  settings[key] = b;
  saveSettings();
}

// At fractional Windows scaling, getBounds() rounds outwards by 1–2 DIP.
// This frameless window is sized only by our grip. Keep the requested size
// and read back only the position, or every restore grows the window.
function currentBounds() {
  const { x, y } = win.getBounds();
  return { ...settings[boundsKey(settings.collapsed)], x, y };
}

function rememberBounds() {
  if (win && !win.isDestroyed() && !win.isMinimized()) storeBounds(currentBounds());
}

function setWidgetBounds(target) {
  storeBounds(target);
  win.setBounds(target);
  rememberBounds();
}

function applyBounds() {
  if (!win || win.isDestroyed()) return;
  setWidgetBounds(restoreBounds(settings, screen));
}

function applyLayer() {
  if (!win || win.isDestroyed()) return;
  win.setAlwaysOnTop(settings.layer === 'top');
  if (settings.layer === 'desktop') win32.attachToDesktop(win);
  else win32.detachFromDesktop(win);
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

function createWindow() {
  const initial = restoreBounds(settings, screen);
  win = new BrowserWindow({
    ...initial,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    movable: !settings.locked,
    skipTaskbar: true,
    type: 'toolbar',
    show: false,
    title: '桌面日历',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  // Windows can add frame insets during BrowserWindow construction.
  setWidgetBounds(initial);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    applyLayer();
    buildTrayMenu();
  });
  win.on('move', rememberBounds);
  win.on('moved', rememberBounds);
  win.on('query-session-end', flushData);
  win.on('blur', () => {
    if (settings.layer === 'desktop') win32.sendToBottom(win);
  });
  win.on('show', buildTrayMenu);
  win.on('hide', () => {
    flushData();
    buildTrayMenu();
  });
  // Alt+F4 hides the widget; quitting goes through the tray.
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  // If the window dies for any other reason (e.g. Explorer restart took its owner with it), bring it back.
  win.on('closed', () => {
    win = null;
    if (!quitting) setTimeout(createWindow, 1000);
  });
  win.webContents.on('render-process-gone', () => {
    if (!quitting && win) win.reload();
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const taskbarMsg = win32.taskbarCreatedMessage();
  if (taskbarMsg) win.hookWindowMessage(taskbarMsg, () => setTimeout(applyLayer, 1500));
}

function revealWidget() {
  if (!win) return createWindow();
  win.show();
  win.focus();
}

function revealCalendar() {
  if (settings.collapsed) updateSettings({ collapsed: false });
  revealWidget();
}

function toggleWidget() {
  if (!win) return createWindow();
  if (win.isVisible()) win.hide();
  else revealWidget();
}

function resetPosition() {
  if (!win) return;
  setWidgetBounds(restoreBounds({ collapsed: settings.collapsed }, screen));
  revealWidget();
}

// ---------- tray ----------

function trayIconPath() {
  const p = path.join(__dirname, 'assets', 'tray', `${new Date().getDate()}.ico`);
  return fs.existsSync(p) ? p : path.join(__dirname, 'assets', 'icon.ico');
}

function trayTooltip() {
  const now = new Date();
  const list = events[S.dateKey(now)] || [];
  const left = list.filter((e) => !e.done).length;
  const wd = '日一二三四五六'[now.getDay()];
  const open = settings.showTodos ? todos.filter((t) => !t.done).length : 0;
  return `桌面日历 · ${now.getMonth() + 1}月${now.getDate()}日 周${wd}\n今天${list.length ? ` ${list.length} 项日程，${left} 项未完成` : '暂无日程'}${open ? `\n待办 ${open} 项未完成` : ''}`;
}

function refreshTray() {
  if (!tray) return;
  tray.setImage(trayIconPath());
  tray.setToolTip(trayTooltip());
}

function buildTrayMenu() {
  if (!tray) return;
  const layer = (label, value) => ({ label, type: 'radio', checked: settings.layer === value, click: () => updateSettings({ layer: value }) });
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: win && win.isVisible() ? '隐藏日历' : '显示日历', click: toggleWidget },
      { label: settings.collapsed ? '展开日历' : '折叠日历', click: () => {
        updateSettings({ collapsed: !settings.collapsed });
        revealWidget();
      } },
      { label: '回到今天', click: () => { revealCalendar(); send('goto-today'); } },
      { label: `快速添加日程\t${HOTKEY}`, click: quickAdd },
      { type: 'separator' },
      { label: '窗口层级', submenu: [layer('嵌入桌面（推荐）', 'desktop'), layer('普通窗口', 'normal'), layer('始终置顶', 'top')] },
      { label: '锁定位置和大小', type: 'checkbox', checked: settings.locked, click: (item) => updateSettings({ locked: item.checked }) },
      { label: '开机自动启动', type: 'checkbox', checked: getAutostart(), click: (item) => updateSettings({ autostart: item.checked }) },
      { label: '重置位置', click: resetPosition },
      { type: 'separator' },
      { label: '设置…', click: () => { revealCalendar(); send('open-settings'); } },
      { label: '打开数据文件夹', click: () => shell.openPath(dataDir()) },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ])
  );
}

function createTray() {
  tray = new Tray(trayIconPath());
  tray.on('click', revealWidget);
  refreshTray();
  buildTrayMenu();
}

function quickAdd() {
  revealCalendar();
  send('quick-add');
}

// Refresh the date-numbered tray icon right after midnight.
function scheduleMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  setTimeout(() => {
    refreshTray();
    scheduleMidnight();
  }, next - now);
}

// ---------- reminders ----------

const notified = new Set();

function checkReminders() {
  if (!settings.notify || !Notification.isSupported()) return;
  const now = Date.now();
  const segs = S.sortedSegments(settings.segments);
  for (const { ev, key, id, startAt } of S.dueReminders(events, settings.notifyLead, now)) {
    if (notified.has(id)) continue;
    notified.add(id);
    const lead = Math.ceil((startAt - now) / 60000);
    const when = lead > 0 ? `${lead} 分钟后开始` : '现在开始';
    const range = ev.end ? `${ev.start}–${ev.end}` : ev.start;
    const seg = segs[S.segmentIndexFor(ev, segs)];
    const n = new Notification({
      title: ev.title,
      body: [when, range, seg && seg.name, ev.note].filter(Boolean).join(' · '),
      icon: path.join(__dirname, 'assets', 'icon.png'),
    });
    n.on('click', () => {
      revealCalendar();
      send('goto-date', key);
    });
    n.show();
  }
}

// ---------- IPC ----------

function registerIpc() {
  ipcMain.handle('settings:get', () => publicSettings());
  ipcMain.handle('settings:set', (_e, patch) => updateSettings(patch || {}));
  ipcMain.on('settings:widget-prefs', (_e, prefs) => saveWidgetPrefs(prefs));
  ipcMain.handle('events:get', () => events);
  ipcMain.handle('events:set', (_e, next) => {
    events = S.sanitizeEvents(next);
    saveEvents();
    if (tray) tray.setToolTip(trayTooltip());
  });
  ipcMain.handle('todos:get', () => todos);
  ipcMain.handle('todos:set', (_e, next) => {
    todos = S.sanitizeTodos(next);
    saveTodos();
    if (tray) tray.setToolTip(trayTooltip());
  });
  ipcMain.handle('ddl:get', () => deadlines.get());
  ipcMain.handle('ddl:refresh', async () => ({ ok: await deadlines.refresh(), data: deadlines.get() }));
  ipcMain.on('app:open-url', (_e, url) => {
    if (/^https?:\/\//i.test(String(url))) shell.openExternal(String(url));
  });
  ipcMain.handle('win:bounds', () => (win ? currentBounds() : null));
  ipcMain.on('win:resize', (_e, width, height) => {
    if (!win || settings.locked || !Number.isFinite(width) || !Number.isFinite(height)) return;
    const b = currentBounds();
    const area = screen.getDisplayMatching(b).workArea;
    setWidgetBounds(fitBounds({ ...b, width, height }, area, settings.collapsed));
  });
  ipcMain.on('win:resize-end', rememberBounds);
  ipcMain.on('app:open-data-dir', () => shell.openPath(dataDir()));
  ipcMain.handle('app:change-data-dir', (_e, useDefault, prefs) => changeDataDir(useDefault === true, prefs));
  ipcMain.on('app:quit', () => app.quit());
}

// ---------- lifecycle ----------

function init() {
  settings = S.sanitizeSettings(readJSON('settings.json', {}));
  events = S.sanitizeEvents(readJSON('events.json', {}));
  todos = S.sanitizeTodos(readJSON('todos.json', []));
  deadlines = ddl.create({
    cacheFile: () => dataFile('ddl.json'),
    snapshotFile: path.join(__dirname, 'assets', 'ddl-snapshot.json'),
    fetch: (url, options) => net.fetch(url, options),
    onChange: (data) => send('ddl:changed', data),
  });
  registerIpc();
  createTray();
  createWindow();
  scheduleMidnight();
  repairAfterMove();
  if (settings.notify) ensureStartMenuShortcut();
  setInterval(checkReminders, 20 * 1000);
  setInterval(retryWrites, 10 * 1000);
  setTimeout(checkReminders, 3000);
  // conference deadlines: refresh from ccfddl shortly after start, then whenever the data is >12h old
  const refreshDeadlines = () => settings.showDdl && deadlines.refreshIfStale();
  setTimeout(refreshDeadlines, 15 * 1000);
  setInterval(refreshDeadlines, 60 * 60 * 1000);
  globalShortcut.register(HOTKEY, quickAdd);
  screen.on('display-removed', applyBounds);
  screen.on('display-metrics-changed', applyBounds);
}

// Development/testing: keep data (and the single-instance lock) in a separate folder.
if (process.env.DESKCAL_USER_DATA) app.setPath('userData', process.env.DESKCAL_USER_DATA);

function start() {
  const profile = app.getPath('userData');
  fs.mkdirSync(profile, { recursive: true });
  storage = createStorage(profile, fs);
  if (storage.sessionDir !== profile || process.env.DESKCAL_USER_DATA) {
    fs.mkdirSync(storage.sessionDir, { recursive: true });
    app.setPath('sessionData', storage.sessionDir);
  }
  app.setAppUserModelId(app.isPackaged ? AUMID : process.execPath);
  app.on('second-instance', revealWidget);
  app.on('window-all-closed', () => {}); // keep running in the tray
  app.on('before-quit', (event) => {
    quitting = true;
    flushData();
    if (failedWrites.size && dialog.showMessageBoxSync({
      type: 'warning', title: '桌面日历', message: '部分更改还未保存，退出会丢失这些更改。',
      detail: '请检查磁盘连接、可用空间和写入权限。\n' + dataDir(),
      buttons: ['留在日历', '仍然退出'], defaultId: 0, cancelId: 0,
    }) !== 1) {
      quitting = false;
      event.preventDefault();
    }
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.whenReady().then(() => {
    try { init(); } catch (err) { startupError(err); }
  });
}

function startupError(err) {
  dialog.showErrorBox('无法打开日历数据',
    `请检查磁盘连接和数据文件，恢复后重新启动桌面日历。\n\n${err.message}\n\n默认配置目录\n${app.getPath('userData')}`);
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  try { start(); } catch (err) { startupError(err); }
}
