'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_SEGMENTS, DEFAULTS } = require('../src/shared');
const { upcomingEvents, compactAgenda } = require('../src/agenda');

const today = '2026-12-31';
const at = (hour, minute) => new Date(2026, 11, 31, hour, minute, 59);

test('shows ongoing and future events, skipping ended, completed and previous days', () => {
  const live = { start: '13:30', end: '15:30' };
  const next = { start: '16:00' };
  const events = {
    '2026-12-30': [{ start: '20:00' }],
    [today]: [next, { start: '14:30', done: true }, { start: '13:00', end: '14:00' }, live],
  };
  assert.deepEqual(upcomingEvents(events, DEFAULT_SEGMENTS, at(14, 0)), [
    { key: today, ev: live, live: true, when: '13:30' },
    { key: today, ev: next, live: false, when: '16:00' },
  ]);
  assert.equal(events[today][0], next);
});

test('an event with only a start time disappears after its start minute', () => {
  const events = { [today]: [{ start: '14:05' }] };
  assert.equal(upcomingEvents(events, DEFAULT_SEGMENTS, at(14, 5))[0].live, true);
  assert.deepEqual(upcomingEvents(events, DEFAULT_SEGMENTS, at(14, 6)), []);
});

test('time-specific events precede flexible items in the same slot, even in the last minute', () => {
  const afternoon = { seg: 'afternoon' };
  const evening = { seg: 'evening' };
  const timed = { start: '17:29' };
  const events = { [today]: [evening, afternoon, timed, { seg: 'morning' }] };
  const segs = [...DEFAULT_SEGMENTS].reverse();
  const rows = upcomingEvents(events, segs, at(15, 2));
  assert.deepEqual(rows.map((row) => row.ev), [timed, afternoon, evening]);
  assert.deepEqual(rows[1], { key: today, ev: afternoon, live: false, when: '下午' });
  assert.deepEqual(upcomingEvents(events, segs, at(17, 30)).map((r) => r.ev), [evening]);
  assert.equal(upcomingEvents(events, segs, at(23, 59))[0].when, '晚上');
});

test('uses chronological order across years and preserves ties, with a default cap of three', () => {
  const events = {
    '2027-01-03': [{ id: 'later', start: '06:00' }],
    '2027-01-01': [{ id: 'b', start: '12:00' }, { id: 'c', start: '12:00' }],
    [today]: [{ id: 'a', start: '23:59' }],
  };
  const ids = (n) => upcomingEvents(events, DEFAULT_SEGMENTS, at(23, 58), n).map(({ ev }) => ev.id);
  assert.deepEqual(ids(), ['a', 'b', 'c']);
  assert.deepEqual(ids(4), ['a', 'b', 'c', 'later']);
  assert.deepEqual(ids(1), ['a']);
  assert.deepEqual(ids(0), []);
  assert.deepEqual(upcomingEvents({}, DEFAULT_SEGMENTS, at(0, 0)), []);
});

test('counts local calendar days including today across New Year, independently of the row limit', () => {
  const events = {
    '2027-01-03': [{ start: '00:00' }],
    '2027-01-02': [{ start: '23:59' }],
    '2027-01-01': [{ start: '00:00' }],
    [today]: [{ start: '23:59' }, { start: '23:57' }],
  };
  const keys = (days, limit = 5) =>
    upcomingEvents(events, DEFAULT_SEGMENTS, at(23, 58), limit, days).map(({ key }) => key);
  assert.deepEqual(keys(1), [today]);
  assert.deepEqual(keys(3), [today, '2027-01-01', '2027-01-02']);
  assert.deepEqual(keys(3, 2), [today, '2027-01-01']);
  assert.deepEqual(keys(0), [today, '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(keys(), keys(0));
});

const schedule = {
  [today]: [{ start: '16:00' }, { start: '14:30' }],
  '2027-01-01': [{ start: '08:00' }],
};
const todos = [
  { created: 1, due: null },
  { created: 3, due: { date: today, time: '24:00' } },
  { created: 2, due: { date: today, time: '24:00' } },
  { created: 4, due: { date: today, time: '11:00' } },
  { created: 5, due: { date: '2026-12-30', time: '24:00' } },
  { created: 6, due: { date: '2026-12-29', time: '24:00' }, done: true },
];
const agenda = (patch) => compactAgenda(schedule, todos, { ...DEFAULTS, ...patch }, at(14, 0));

test('automatic rows fill only unused event slots, with counts for all open items', () => {
  const full = agenda({ compactTodoRows: -1, compactEventLimit: 2 });
  assert.deepEqual(full.events.map((row) => row.when), ['14:30', '16:00']);
  assert.deepEqual(full.todos, []);
  const partial = agenda({ compactTodoRows: -1, compactEventLimit: 3, compactDays: 1 });
  assert.deepEqual(partial.todos, [todos[4]]);
  assert.equal(partial.openCount, 5);
  assert.equal(partial.overdueCount, 2);
});

test('dedicated rows sort by due date, time, then creation, keeping undated items last', () => {
  const original = structuredClone({ schedule, todos });
  const rows = agenda({ compactTodoRows: 5, compactEventLimit: 1 });
  assert.equal(rows.events.length, 1);
  assert.deepEqual(rows.todos.map((t) => t.created), [5, 4, 2, 3, 1]);
  assert.deepEqual(agenda({ compactTodoRows: 2 }).todos, [todos[4], todos[3]]);
  assert.deepEqual({ schedule, todos }, original);
});

test('the day filter does not restrict todo deadlines', () => {
  const future = { created: 7, due: { date: '2027-02-01', time: '12:00' } };
  const settings = { ...DEFAULTS, compactDays: 1, compactTodoRows: 1 };
  const result = compactAgenda(schedule, [future], settings, at(14, 0));
  assert.equal(result.events.length, 2);
  assert.deepEqual(result.todos, [future]);
  assert.equal(result.overdueCount, 0);
});

test('count-only and hidden modes preserve events but differ in todo visibility and counts', () => {
  const counts = agenda({ compactTodoRows: 0 });
  assert.deepEqual(counts.todos, []);
  assert.equal(counts.showTodos, true);
  assert.equal(counts.openCount, 5);
  assert.equal(counts.overdueCount, 2);
  for (const patch of [{ showTodos: false }, { compactShowTodos: false }]) {
    assert.deepEqual(agenda({ ...patch, compactTodoRows: 2 }), {
      events: counts.events, todos: [], showTodos: false, openCount: 0, overdueCount: 0,
    });
  }
});
