'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStorage } = require('../storage');

const snapshot = {
  'settings.json': { theme: 'dark', weekStart: 1 },
  'events.json': { '2027-01-08': [{ id: 'event', title: '提交报告' }] },
  'todos.json': [{ id: 'todo', title: '寄快递' }],
};

function fixture(t) {
  const tmp = path.resolve(os.tmpdir());
  const base = fs.mkdtempSync(path.join(tmp, 'deskcalendar-storage-'));
  t.after(() => {
    assert.equal(path.dirname(base), tmp);
    assert.ok(path.basename(base).startsWith('deskcalendar-storage-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'default');
  const target = path.join(base, '我的 日历');
  fs.mkdirSync(root);
  fs.mkdirSync(target);
  return { base, root, target };
}

function seed(dir) {
  // Original bytes and previous generations differ from the in-memory defaults.
  const originals = {
    'settings.json': { theme: 'light', collapsed: true },
    'events.json': { '2027-02-03': [{ id: 'old-event', title: '开会' }] },
    'todos.json': [{ id: 'old-todo', title: '交材料' }],
    'ddl.json': { year: 2027, items: [], fetchedAt: 12345 },
  };
  const bytes = {};
  for (const [name, data] of Object.entries(originals)) {
    bytes[name] = Buffer.from(JSON.stringify(data, null, 2) + '\r\n');
    bytes[name + '.bak'] = Buffer.from(JSON.stringify(snapshot[name] || { year: 2026 }) + '\n');
  }
  for (const [name, buf] of Object.entries(bytes)) fs.writeFileSync(path.join(dir, name), buf);
  return bytes;
}

function checkFiles(dir, bytes) {
  for (const [name, buf] of Object.entries(bytes)) {
    assert.deepEqual(fs.readFileSync(path.join(dir, name)), buf, name);
  }
}

test('move and return preserve every generation, leave unrelated files alone and persist across restarts', (t) => {
  const { root, target } = fixture(t);
  const originals = seed(root);
  const unrelated = path.join(root, 'notes.txt');
  fs.writeFileSync(unrelated, 'untouched');
  const store = createStorage(root);
  assert.equal(store.dir, root);
  assert.equal(store.move(root, snapshot), false);
  assert.equal(store.move(target, snapshot), true);
  assert.equal(store.dir, target);
  checkFiles(target, originals);
  for (const name of Object.keys(originals)) assert.equal(fs.existsSync(path.join(root, name)), false, name);
  assert.equal(fs.existsSync(path.join(target, 'notes.txt')), false);
  assert.equal(fs.readFileSync(unrelated, 'utf8'), 'untouched');

  const restarted = createStorage(root);
  assert.equal(restarted.dir, target);
  assert.equal(restarted.move(target, snapshot), false);
  assert.equal(restarted.move(root, snapshot), true);
  assert.equal(createStorage(root).dir, root);
  checkFiles(root, originals);
  assert.equal(fs.readFileSync(unrelated, 'utf8'), 'untouched');
  for (const name of Object.keys(originals)) assert.equal(fs.existsSync(path.join(target, name)), false, name);
});

test('missing JSON files are populated from the current snapshot', (t) => {
  const { root, target } = fixture(t);
  const store = createStorage(root);
  assert.equal(store.move(target, snapshot), true);
  for (const [name, data] of Object.entries(snapshot)) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target, name), 'utf8')), data);
  }
  assert.equal(createStorage(root).dir, target);
});

test('non-empty destinations and invalid paths cannot overwrite existing files', (t) => {
  const { root, target } = fixture(t);
  const bytes = seed(root);
  const store = createStorage(root);
  const occupied = path.join(target, 'other.txt');
  fs.writeFileSync(occupied, 'existing');
  for (const destination of [target, occupied, path.join(occupied, 'nested'), '']) {
    assert.throws(() => store.move(destination, snapshot));
    assert.equal(store.dir, root);
    assert.equal(createStorage(root).dir, root);
    assert.equal(fs.readFileSync(occupied, 'utf8'), 'existing');
    assert.deepEqual(fs.readdirSync(target), ['other.txt']);
    checkFiles(root, bytes);
  }
});

test('failed location commit rolls back the destination and keeps the previous custom path', (t) => {
  const { base, root, target } = fixture(t);
  const bytes = seed(root);
  createStorage(root).move(target, snapshot);
  const next = path.join(base, 'next');
  fs.mkdirSync(next);
  let attempted = false;
  const failing = createStorage(root, {
    ...fs,
    renameSync() { attempted = true; throw new Error('disk full'); },
  });
  assert.throws(() => failing.move(next, snapshot));
  assert.equal(attempted, true);
  assert.equal(failing.dir, target);
  assert.equal(createStorage(root).dir, target);
  checkFiles(target, bytes);
  assert.deepEqual(fs.readdirSync(next), []);
});

test('an unavailable custom directory cannot silently become a fresh calendar', (t) => {
  const { base, root, target } = fixture(t);
  const bytes = seed(root);
  createStorage(root).move(target, snapshot);
  const offline = path.join(base, 'offline');
  fs.renameSync(target, offline);
  assert.throws(() => createStorage(root));
  assert.equal(fs.existsSync(target), false);
  for (const name of Object.keys(snapshot)) assert.equal(fs.existsSync(path.join(root, name)), false);
  checkFiles(offline, bytes);
  fs.renameSync(offline, target);
  assert.equal(createStorage(root).dir, target);
});

test('an unreadable locator never falls back to the default profile', (t) => {
  const { root, target } = fixture(t);
  createStorage(root).move(target, snapshot);
  const denied = {
    ...fs,
    existsSync: () => false,
    readFileSync() { throw Object.assign(new Error('Access denied'), { code: 'EACCES' }); },
  };
  assert.throws(() => createStorage(root, denied), { code: 'EACCES' });
  assert.equal(createStorage(root).dir, target);
});

test('an unplugged drive at the commit point leaves all originals intact', (t) => {
  const { base, root, target } = fixture(t);
  const originals = seed(root);
  const offline = path.join(base, 'offline');
  const store = createStorage(root, {
    ...fs,
    renameSync(src, dest) {
      fs.renameSync(src, dest);
      fs.renameSync(target, offline);
    },
  });
  assert.equal(store.move(target, snapshot), true);
  assert.equal(store.retainedOriginals, true);
  checkFiles(root, originals);
  checkFiles(offline, originals);
  assert.throws(() => createStorage(root));
  fs.renameSync(offline, target);
  assert.equal(createStorage(root).dir, target);
});

test('a bad copy cannot replace the active directory', (t) => {
  const { root, target } = fixture(t);
  const originals = seed(root);
  const store = createStorage(root, {
    ...fs,
    readFileSync(file, opts) {
      if (file === path.join(target, 'events.json')) return Buffer.from('truncated');
      return fs.readFileSync(file, opts);
    },
  });
  assert.throws(() => store.move(target, snapshot), /校验失败/);
  assert.equal(createStorage(root).dir, root);
  checkFiles(root, originals);
  assert.deepEqual(fs.readdirSync(target), []);
});
