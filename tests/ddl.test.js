'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ddl = require('../ddl');

function fixture(t) {
  const tmp = path.resolve(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, 'deskcalendar-ddl-'));
  t.after(() => {
    assert.equal(path.dirname(dir), tmp);
    assert.ok(path.basename(dir).startsWith('deskcalendar-ddl-'));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const cache = path.join(dir, 'original', 'ddl.json');
  fs.mkdirSync(path.dirname(cache));
  const seed = { year: ddl.YEAR, fetchedAt: 1, items: [{ title: 'Existing', rank: 'A', field: 'AI', deadlines: [] }] };
  fs.writeFileSync(cache, JSON.stringify(seed));
  return { dir, cache, seed };
}

function response() {
  const data = Array.from({ length: 10 }, (_, i) => ({ title: 'Test ' + i, rank: { ccf: 'A' }, sub: 'AI' }));
  return { ok: true, text: async () => JSON.stringify(data) };
}

test('string cache paths continue to load and refresh the same file', async (t) => {
  const { cache, seed } = fixture(t);
  const store = ddl.create({ cacheFile: cache, fetch: async () => response() });
  assert.deepEqual(store.get(), seed);
  assert.equal(await store.refresh(), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(cache, 'utf8')), store.get());
});

test('a refresh started before a move writes only to the active directory', async (t) => {
  const { dir, cache, seed } = fixture(t);
  let active = path.dirname(cache);
  let finish;
  const store = ddl.create({
    cacheFile: () => path.join(active, 'ddl.json'),
    fetch: () => new Promise((resolve) => { finish = resolve; }),
  });
  assert.deepEqual(store.get(), seed);
  for (const name of ['新位置', 'moved-again']) {
    const old = active;
    const pending = store.refresh();
    active = path.join(dir, name);
    fs.renameSync(old, active);
    finish(response());
    assert.equal(await pending, true);
    assert.equal(fs.existsSync(old), false);
    assert.deepEqual(fs.readdirSync(active), ['ddl.json']);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(active, 'ddl.json'), 'utf8')), store.get());
    assert.equal(store.get().items.length, 10);
  }
});
