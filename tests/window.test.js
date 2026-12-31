'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeSettings } = require('../src/shared');
const { boundsKey, fitBounds, restoreBounds } = require('../window-bounds');

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const left = { x: -1280, y: 40, width: 1280, height: 720 };
const screen = (...others) => ({
  getPrimaryDisplay: () => ({ workArea: primary }),
  getAllDisplays: () => [primary, ...others].map((workArea) => ({ workArea })),
});

test('legacy bounds survive a first collapse on a secondary display', () => {
  const bounds = { x: -490, y: 60, width: 450, height: 680 };
  const settings = sanitizeSettings({ bounds });
  assert.deepEqual(restoreBounds(settings, screen(left)), bounds);
  settings.collapsed = true;
  assert.deepEqual(restoreBounds(settings, screen(left)), { x: -360, y: 60, width: 320, height: 178 });
  settings.collapsed = false;
  assert.deepEqual(restoreBounds(settings, screen(left)), bounds);
});

test('each mode retains its own position, size and monitor across restarts', () => {
  const bounds = { x: 760, y: 152, width: 420, height: 708 };
  const compact = { x: -1076, y: 340, width: 282, height: 140 };
  const settings = { bounds, collapsed: true, locked: true };
  settings[boundsKey(settings.collapsed)] = compact;
  const restored = sanitizeSettings(JSON.parse(JSON.stringify(settings)));
  assert.equal(restored.collapsed, true);
  assert.deepEqual(restoreBounds(restored, screen(left)), compact);
  restored.collapsed = false;
  assert.deepEqual(restoreBounds(restored, screen(left)), bounds);
});

test('a missing monitor keeps the custom size on the primary display', () => {
  const bounds = { x: -1000, y: 200, width: 510, height: 460 };
  assert.deepEqual(restoreBounds({ bounds }, screen()), { x: 1374, y: 36, width: 510, height: 460 });
});

test('resize and screen changes keep the header and grip accessible within each work area', () => {
  const bounds = { x: -50, y: -80, width: 850, height: 1270 };
  assert.deepEqual(restoreBounds({ bounds }, screen(left)), { x: 0, y: 0, width: 850, height: 1040 });
  const small = { x: -90, y: 640, width: 10, height: 20 };
  assert.deepEqual(fitBounds(small, left, true), { x: -260, y: 636, width: 260, height: 124 });
  assert.deepEqual(fitBounds(small, left, false), { x: -300, y: 440, width: 300, height: 320 });
});
