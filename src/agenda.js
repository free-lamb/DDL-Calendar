(function (root) {
  'use strict';

  const commonJS = typeof module !== 'undefined' && module.exports;
  const S = commonJS ? require('./shared') : root.DeskShared;

  function upcomingEvents(events, segments, now = new Date(), limit = 3, days = 0) {
    const today = S.dateKey(now);
    const lastDay = days > 0 ? S.addDays(today, days - 1) : null;
    const minute = now.getHours() * 60 + now.getMinutes();
    const segs = S.sortedSegments(segments);
    const result = [];
    for (const key of Object.keys(events).sort()) {
      if (result.length >= limit || (lastDay && key > lastDay)) break;
      if (key < today) continue;
      const day = [];
      for (const ev of events[key]) {
        if (ev.done) continue;
        if (ev.start) {
          const start = S.toMin(ev.start);
          const end = ev.end ? S.toMin(ev.end) : start + 1;
          if (key === today && minute >= end) continue;
          day.push({ ev, order: start, when: ev.start, live: key === today && minute >= start });
        } else {
          // Keep flexible entries through the slot, after its time-specific appointments.
          const i = S.segmentIndexFor(ev, segs);
          const { end } = S.segmentRange(segs, i);
          if (key === today && minute >= end) continue;
          day.push({ ev, order: end - 1, when: segs[i].name, live: false });
        }
      }
      day.sort((a, b) => a.order - b.order || S.compareEvents(a.ev, b.ev));
      for (const { ev, when, live } of day.slice(0, limit - result.length)) {
        result.push({ key, ev, live, when });
      }
    }
    return result;
  }

  function compareTodos(a, b) {
    if (!!a.due !== !!b.due) return a.due ? -1 : 1;
    const byDue = a.due && (a.due.date.localeCompare(b.due.date) || a.due.time.localeCompare(b.due.time));
    return byDue || a.created - b.created;
  }

  function compactAgenda(events, todos, settings, now = new Date()) {
    const { segments, compactEventLimit, compactDays, compactTodoRows } = settings;
    const next = upcomingEvents(events, segments, now, compactEventLimit, compactDays);
    const showTodos = settings.showTodos && settings.compactShowTodos;
    const open = showTodos ? todos.filter((t) => !t.done) : [];
    const rows = compactTodoRows === -1 ? compactEventLimit - next.length : compactTodoRows;
    return {
      events: next,
      todos: rows > 0 ? open.sort(compareTodos).slice(0, rows) : [],
      showTodos,
      openCount: open.length,
      overdueCount: open.filter((t) => S.todoDueStatus(t.due, now)?.overdue).length,
    };
  }

  const api = { upcomingEvents, compactAgenda };
  if (commonJS) module.exports = api;
  else root.DeskAgenda = api;
})(typeof self !== 'undefined' ? self : this);
