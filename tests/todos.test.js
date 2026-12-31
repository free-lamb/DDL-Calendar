'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/shared');

const created = new Date(2026, 10, 25, 14, 30).getTime();
const title = '1230提交活动方案';
const endOf = (date) => ({ date, time: '24:00' });

test('legacy to-do uses the date in the original title, not the recording date', () => {
  const [t] = S.sanitizeTodos([{ id: '1', title, created, due: null }]);
  assert.equal(t.title, title);
  assert.equal(t.created, created);
  assert.equal(t.dueAuto, true);
  assert.deepEqual(t.due, endOf('2026-12-30'));
  assert.deepEqual(S.todoDueStatus(t.due, new Date(2026, 11, 30, 23, 59)), {
    daysLeft: 0, overdue: false, overdueDays: 0,
  });
  assert.deepEqual(S.todoDueStatus(t.due, new Date(2026, 11, 31)), {
    daysLeft: -1, overdue: true, overdueDays: 1,
  });
});

test('manual deadlines and manual clearing survive title changes and reload', () => {
  const due = { date: '2027-01-08', time: '13:30' };
  const [manual, cleared, automatic] = S.sanitizeTodos([
    { id: 'a', created, title, due },
    { id: 'b', created, title, due: null, dueAuto: false },
    { id: 'c', created, title },
  ]);
  const edited = [manual, cleared, automatic].map((t) => ({ ...t, title: '明天交稿' }));
  edited[2].due = S.inferTodoDue(edited[2].title, new Date(2026, 11, 31));
  const saved = S.sanitizeTodos(JSON.parse(JSON.stringify(edited)));
  assert.deepEqual(saved.map((t) => t.due), [due, null, endOf('2027-01-01')]);
  assert.deepEqual(saved.map((t) => t.dueAuto), [false, false, true]);
  assert.deepEqual(S.sanitizeTodos(saved), saved);
});

test('only valid leading dates imply a deadline', () => {
  for (const s of ['12.30', '12月30日', '12/30', '2026年12月30日', '2026-12-30']) {
    assert.deepEqual(S.inferTodoDue(s + '交稿', created), endOf('2026-12-30'), s);
  }
  for (const s of ['整理资料', '订单1230', '123000号', '1230元', '0230交稿', '13.1', '2026-02-29', '12月300号']) {
    assert.equal(S.inferTodoDue(s, created), null, s);
  }
  const [undated] = S.sanitizeTodos([{ id: '1', created, title: '整理资料' }]);
  assert.equal(undated.due, null);
  assert.equal(S.todoDueStatus(undated.due, new Date(2026, 11, 31)), null);
  assert.equal(S.parseQuick('1230交稿', S.DEFAULT_SEGMENTS, '2026-11-25').date, null);
});

test('yearless and relative deadlines stay anchored to the creation day across New Year', () => {
  const dec31 = new Date(2026, 11, 31, 23, 50);
  assert.deepEqual(S.inferTodoDue('0103交稿', dec31), endOf('2027-01-03'));
  assert.deepEqual(S.inferTodoDue('明天交稿', dec31), endOf('2027-01-01'));
  assert.deepEqual(S.inferTodoDue('1230交稿', new Date(2027, 0, 1)), endOf('2026-12-30'));
  assert.deepEqual(S.inferTodoDue('2028年2月29日交稿', created), endOf('2028-02-29'));
});

test('clock deadlines turn overdue at the given minute, with day counts changing at midnight', () => {
  const due = { date: '2026-12-30', time: '15:30' };
  assert.deepEqual(S.inferTodoDue('12.30 15:30 交稿', created), due);
  assert.deepEqual(S.inferTodoDue('1230下午3点半交稿', created), due);
  assert.deepEqual(S.todoDueStatus(due, new Date(2026, 11, 29, 22)), {
    daysLeft: 1, overdue: false, overdueDays: 0,
  });
  assert.equal(S.todoDueStatus(due, new Date(2026, 11, 30, 15, 29)).overdue, false);
  assert.deepEqual(S.todoDueStatus(due, new Date(2026, 11, 30, 15, 30)), {
    daysLeft: 0, overdue: true, overdueDays: 0,
  });
  assert.equal(S.todoDueStatus(due, new Date(2027, 0, 1)).overdueDays, 2);
});
