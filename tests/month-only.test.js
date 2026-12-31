'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/shared');

test('old month and week preferences converge without changing the week start or folded view', () => {
  for (const weekStart of [0, 1]) {
    const base = { weekStart, collapsed: true, compactDays: 7 };
    const expected = S.sanitizeSettings(base);
    assert.equal(expected.weekStart, weekStart);
    assert.equal(expected.collapsed, true);
    assert.equal(expected.compactDays, 7);
    assert.equal('showMonth' in expected, false);
    for (const showMonth of [true, false]) {
      assert.deepEqual(S.sanitizeSettings({ ...base, showMonth }), expected);
    }
  }
});

test('weekday quick entry and weekly repeats still span New Year', () => {
  const start = '2026-12-31';
  const { segments } = S.sanitizeSettings({ showMonth: false, weekStart: 0 });
  assert.equal(S.parseQuick('下周一 9:30 开会', segments, start).date, '2027-01-04');
  const parsed = S.parseQuick('每周五 9:30 开会 共3次', segments, start);
  const repeat = S.normalizeRepeat(parsed.repeat, start);
  assert.deepEqual(S.expandRepeat(start, repeat), ['2027-01-01', '2027-01-08', '2027-01-15']);
});
