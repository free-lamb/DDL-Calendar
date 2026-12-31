'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeSettings } = require('../src/shared');

const defaults = {
  compactEventLimit: 3, compactDays: 0, compactShowTodos: true, compactTodoRows: -1, compactShowDdl: true,
};

test('old settings receive compact defaults without changing existing preferences or window bounds', () => {
  const old = {
    bounds: { x: -1000, y: 80, width: 360, height: 660 },
    compactBounds: { x: 20, y: 110, width: 320, height: 178 },
    collapsed: true, showTodos: false, showDdl: false, locked: true, theme: 'light',
  };
  const settings = sanitizeSettings(old);
  for (const [k, value] of Object.entries({ ...old, ...defaults })) assert.deepEqual(settings[k], value, k);
});

test('compact options round-trip independently of global visibility', () => {
  const options = {
    compactEventLimit: 8, compactDays: 7, compactShowTodos: false, compactTodoRows: 0, compactShowDdl: false,
    showTodos: true, showDdl: true,
  };
  const saved = sanitizeSettings(JSON.parse(JSON.stringify(sanitizeSettings(options))));
  for (const [k, value] of Object.entries(options)) assert.equal(saved[k], value, k);
});

test('compact numeric limits accept inclusive boundaries and reject out-of-range and malformed values', () => {
  for (const [key, min, max] of [['compactEventLimit', 1, 10], ['compactDays', 0, 365], ['compactTodoRows', -1, 5]]) {
    for (const v of [min, min + 1, max]) assert.equal(sanitizeSettings({ [key]: v })[key], v, key);
    for (const v of [min - 1, max + 1, '2', 1.5, null, true, undefined, NaN, Infinity, []]) {
      assert.equal(sanitizeSettings({ [key]: v })[key], defaults[key], key);
    }
  }
});

test('compact flags fall back to defaults on malformed values', () => {
  for (const key of ['compactShowTodos', 'compactShowDdl']) {
    for (const value of [0, 1, '', 'false', null, undefined]) {
      assert.equal(sanitizeSettings({ [key]: value })[key], defaults[key], key);
    }
  }
});
