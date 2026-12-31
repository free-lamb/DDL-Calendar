'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const PRIMARY = ['settings.json', 'events.json', 'todos.json'];
const FILES = [...PRIMARY, 'ddl.json'].flatMap((name) => [name, name + '.bak']);
const MARKER = '.deskcalendar-id';
const CACHE = 'DeskCalendarCache';

// Keep the locator and single-instance lock in the original profile. Only this
// list of files belongs to the calendar; never copy or remove a directory tree.
function createStorage(defaultDir, disk = fs) {
  const locator = path.join(defaultDir, 'data-location.json');
  let dir = defaultDir;
  let id = null;
  let retained = false;
  const same = (a, b) => path.relative(a, b) === '';
  const readId = (folder) => disk.readFileSync(path.join(folder, MARKER), 'utf8');

  function checkMounted() {
    if (id && readId(dir) !== id) throw new Error('磁盘或日历数据目录已更换。');
  }

  let record;
  try {
    record = disk.readFileSync(locator, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (record !== undefined) {
    const location = JSON.parse(record);
    if (!location?.id || typeof location.dir !== 'string' || !path.isAbsolute(location.dir) || same(location.dir, defaultDir)) {
      throw new Error('数据位置记录无效。');
    }
    dir = location.dir;
    id = location.id;
    checkMounted();
    // Never silently initialize an empty calendar on a missing or replaced drive.
    for (const name of PRIMARY) {
      if (![name, name + '.bak'].some((f) => disk.existsSync(path.join(dir, f)))) {
        throw new Error(dir + ' 中缺少 ' + name + ' 及其备份。');
      }
    }
  }

  function file(name) {
    checkMounted();
    return path.join(dir, name);
  }

  function destination(folder) {
    if (!path.isAbsolute(folder)) throw new Error('请选择完整的文件夹路径。');
    const real = disk.realpathSync(folder);
    if (same(real, disk.realpathSync(dir))) return dir;
    const restoring = same(real, disk.realpathSync(defaultDir));
    const target = restoring ? defaultDir : path.normalize(folder);
    const entries = disk.readdirSync(target);
    if (restoring) {
      if (FILES.some((name) => disk.existsSync(path.join(target, name)))) {
        throw new Error('默认位置已有同名数据。请先备份并移走这些文件。');
      }
    } else if (entries.length) {
      // A previous location can still hold this app's Chromium cache.
      if (!entries.includes(MARKER) || entries.some((name) => name !== MARKER && name !== CACHE)
          || !disk.lstatSync(path.join(target, MARKER)).isFile()
          || (entries.includes(CACHE) && !disk.lstatSync(path.join(target, CACHE)).isDirectory())
          || !/^[a-f0-9-]{36}$/.test(readId(target))) {
        throw new Error('请选择空文件夹，以免覆盖已有文件。');
      }
    }
    return target;
  }

  function move(folder, snapshot) {
    checkMounted();
    const target = destination(folder);
    if (same(target, dir)) return false;
    const restoring = same(target, defaultDir);
    const created = [];
    const originals = [];
    const copies = [];
    const stage = (filename, content) => {
      // Reserve first so a failed write can be undone without touching a collision.
      const fd = disk.openSync(filename, 'wx');
      created.push(filename);
      try {
        disk.writeFileSync(fd, content);
        disk.fsyncSync(fd);
      } finally {
        disk.closeSync(fd);
      }
    };
    let nextId = null;
    function verifyCopies() {
      if (!restoring && readId(target) !== nextId) throw new Error('请检查目标磁盘是否已更换。');
      for (const { filename, bytes } of copies) {
        if (!disk.readFileSync(filename).equals(bytes)) throw new Error('迁移文件校验失败。');
      }
    }
    try {
      for (const name of FILES) {
        const from = path.join(dir, name);
        let bytes;
        try {
          const stat = disk.lstatSync(from);
          if (!stat.isFile()) throw new Error('无法迁移非常规文件 ' + name);
          bytes = disk.readFileSync(from);
          originals.push({ from, bytes });
        } catch (err) {
          if (err.code !== 'ENOENT') throw err;
          if (!PRIMARY.includes(name)) continue;
          bytes = Buffer.from(JSON.stringify(snapshot[name], null, 1));
        }
        const filename = path.join(target, name);
        stage(filename, bytes);
        copies.push({ filename, bytes });
      }

      // Publishing the locator is the commit point. Before this succeeds,
      // nothing in the source profile has been removed.
      if (restoring) {
        verifyCopies();
        disk.unlinkSync(locator);
      } else {
        const marker = path.join(target, MARKER);
        if (disk.existsSync(marker)) nextId = readId(target);
        else {
          nextId = randomUUID();
          stage(marker, Buffer.from(nextId));
        }
        const temp = locator + '.' + randomUUID() + '.tmp';
        const pointer = Buffer.from(JSON.stringify({ dir: target, id: nextId }));
        stage(temp, pointer);
        if (!disk.readFileSync(temp).equals(pointer)) throw new Error('存储位置校验失败。');
        verifyCopies();
        disk.renameSync(temp, locator);
      }
    } catch (err) {
      for (const filename of created.reverse()) {
        try { disk.unlinkSync(filename); } catch (e) { console.warn('[migration] cleanup', e.message); }
      }
      throw err;
    }

    dir = target;
    id = nextId;
    retained = false;
    try {
      // A removable disk can disappear while the locator on the system drive
      // is being published. Do not remove any originals until we recheck it.
      verifyCopies();
      for (const { from, bytes } of originals) {
        if (disk.readFileSync(from).equals(bytes)) disk.unlinkSync(from);
        else retained = true;
      }
    } catch (err) {
      // A leftover copy must not roll back a committed, verified destination.
      retained = true;
      console.warn('[migration] original retained', err.message);
    }
    return true;
  }

  return {
    get dir() { return dir; },
    get retainedOriginals() { return retained; },
    get sessionDir() { return id ? path.join(dir, CACHE) : defaultDir; },
    defaultDir, file, destination, move,
  };
}

module.exports = { createStorage };
