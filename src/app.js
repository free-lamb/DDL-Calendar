'use strict';
(() => {
  const S = window.DeskShared;
  const desk = window.desk || createMockBridge();

  const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const WD_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
  const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
  const DRAG_TYPE = 'application/x-desk-event';

  const ICONS = {
    plus: '<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
    left: '<svg viewBox="0 0 16 16"><path d="M10 3 5 8l5 5"/></svg>',
    right: '<svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5"/></svg>',
    fold: '<svg viewBox="0 0 16 16"><path d="M3 3h10M3.5 12 8 7.5l4.5 4.5"/></svg>',
    appearance: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5"/><path d="M10 2.5a7.5 7.5 0 0 0 0 15z" fill="currentColor"/></svg>',
    compact: '<svg viewBox="0 0 20 20"><rect x="2" y="3.5" width="16" height="13" rx="3"/><path d="M5.5 8h9m-9 4h5"/></svg>',
    segments: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3.5 2"/></svg>',
    reminders: '<svg viewBox="0 0 20 20"><path d="M4.5 8a5.5 5.5 0 0 1 11 0c0 2.9.8 3.8 1.6 5a1 1 0 0 1-.8 1.5H3.7a1 1 0 0 1-.8-1.5c.8-1.2 1.6-2.1 1.6-5ZM8 17a2.8 2.8 0 0 0 4 0"/></svg>',
    window: '<svg viewBox="0 0 20 20"><rect x="2" y="3.5" width="16" height="13" rx="2.5"/><path d="M2 7.5h16M7 8v8"/></svg>',
    data: '<svg viewBox="0 0 20 20"><path d="M2 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 9h16"/></svg>',
    calendar: '<svg viewBox="0 0 16 16"><rect x="2" y="3.5" width="12" height="10.5" rx="2"/><path d="M5 2v3m6-3v3M2 7h12"/></svg>',
    check: '<svg viewBox="0 0 16 16"><path d="m3.5 8.5 3 3 6-7"/></svg>',
    close: '<svg viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
    external: '<svg viewBox="0 0 16 16"><path d="M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v4H2.5V4h4"/></svg>',
    refresh: '<svg viewBox="0 0 16 16"><path d="M13.5 8A5.5 5.5 0 1 1 11.9 4.1M12.5 1.5v3h-3"/></svg>',
    repeat: '<svg viewBox="0 0 16 16"><path d="M2.5 7.5V7a4 4 0 0 1 4-4h7m-2.5-2.5L13.5 3 11 5.5M13.5 8.5V9a4 4 0 0 1-4 4h-7M5 15.5 2.5 13 5 10.5"/></svg>',
  };

  const $ = (sel) => document.querySelector(sel);
  const panel = $('#panel');
  const compactView = $('#compact-view');
  const headerEl = $('#header');
  const segRoot = $('#segments');
  const quickInput = $('#quick');
  const sheetLayer = $('#sheet-layer');
  const toastEl = $('#toast');

  const today0 = S.dateKey(new Date());
  const state = {
    settings: null,
    events: {},
    today: today0,
    selected: today0,
    view: monthOf(today0),
    lastMinute: -1,
    flashId: null,
    dragging: false,
    sheet: null,
    settingsPage: 'home',
    lastColor: readLocal('desk.lastColor', 'blue'),
    todos: [],
    todoCollapsed: readLocal('desk.todoCollapsed', false),
    addingTodo: false,
    editingTodo: null, // id of the to-do whose title is being edited
    ddl: { year: 2027, items: [], fetchedAt: 0, source: '' },
    ddlFilter: { field: 'all', rank: 'all', showClosed: false, ...readLocal('desk.ddlFilter', {}) },
  };

  // ---------- helpers ----------

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'vars') for (const [n, val] of Object.entries(v)) el.style.setProperty(n, val);
      else if (k === 'html') el.innerHTML = v; // only used with the static ICONS above
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false || c === '') continue;
      el.append(c instanceof Node ? c : String(c));
    }
    return el;
  }
  const icon = (name, cls) => h('span', { class: cls, html: ICONS[name] });

  function readLocal(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  }
  function writeLocal(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function monthOf(key) {
    const d = S.parseKey(key);
    return { y: d.getFullYear(), m: d.getMonth() };
  }
  function nowMinutes() {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  }
  function segments() {
    return S.sortedSegments(state.settings.segments);
  }
  function dayEvents(key) {
    return state.events[key] || [];
  }
  function colorHex(name) {
    const pair = S.COLORS[name] || S.COLORS.blue;
    return pair[state.settings.theme === 'light' ? 0 : 1];
  }
  function relLabel(key) {
    const diff = Math.round((S.parseKey(key) - S.parseKey(state.today)) / 86400000);
    if (diff === 0) return '今天';
    const named = { '-2': '前天', '-1': '昨天', 1: '明天', 2: '后天' }[diff];
    if (named) return named;
    return diff > 0 ? `${diff} 天后` : `${-diff} 天前`;
  }

  // ---------- lunar calendar & festivals ----------

  let lunarFmt = null;
  try {
    lunarFmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {}
  const LUNAR_TENS = ['初', '十', '廿', '三'];
  const LUNAR_DIGITS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  function lunarDayName(n) {
    if (n === 10) return '初十';
    if (n === 20) return '二十';
    if (n === 30) return '三十';
    return LUNAR_TENS[Math.floor(n / 10)] + LUNAR_DIGITS[(n - 1) % 10];
  }
  function lunarOf(d) {
    if (!lunarFmt) return null;
    try {
      const parts = Object.fromEntries(lunarFmt.formatToParts(d).map((p) => [p.type, p.value]));
      const day = parseInt(parts.day, 10);
      if (!parts.month || !day) return null;
      return { month: parts.month, day, dayName: lunarDayName(day), year: parts.yearName || '' };
    } catch {
      return null;
    }
  }
  const SOLAR_FESTIVALS = { '1-1': '元旦', '2-14': '情人节', '3-8': '妇女节', '3-12': '植树节', '4-1': '愚人节', '5-1': '劳动节', '5-4': '青年节', '6-1': '儿童节', '7-1': '建党节', '8-1': '建军节', '9-10': '教师节', '10-1': '国庆节', '12-24': '平安夜', '12-25': '圣诞节' };
  const LUNAR_FESTIVALS = { '正月-1': '春节', '正月-15': '元宵节', '二月-2': '龙抬头', '五月-5': '端午节', '七月-7': '七夕', '七月-15': '中元节', '八月-15': '中秋节', '九月-9': '重阳节', '腊月-8': '腊八节', '腊月-23': '小年' };
  function festivalOf(d, lunar) {
    const solar = SOLAR_FESTIVALS[`${d.getMonth() + 1}-${d.getDate()}`];
    if (!lunar) return solar || '';
    let fest = LUNAR_FESTIVALS[`${lunar.month}-${lunar.day}`];
    if (!fest && lunar.month === '腊月' && lunar.day >= 29) {
      const next = lunarOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
      if (next && next.month === '正月' && next.day === 1) fest = '除夕';
    }
    return fest || solar || '';
  }

  // ---------- persistence ----------

  function widgetPrefs() {
    const { lastColor, todoCollapsed, ddlFilter } = state;
    return { lastColor, todoCollapsed, ddlFilter };
  }

  function persistWidgetPrefs() {
    const prefs = widgetPrefs();
    if (desk.saveWidgetPrefs) desk.saveWidgetPrefs(prefs);
    else for (const [key, value] of Object.entries(prefs)) writeLocal('desk.' + key, value);
  }

  function persist() {
    for (const key of Object.keys(state.events)) if (!state.events[key].length) delete state.events[key];
    desk.setEvents(state.events);
  }

  function persistTodos() {
    // The main process debounces disk writes and flushes them on quit.
    desk.setTodos(state.todos);
  }

  function findEvent(key, id) {
    return dayEvents(key).find((e) => e.id === id) || null;
  }
  function removeEvent(key, id) {
    const list = dayEvents(key);
    const i = list.findIndex((e) => e.id === id);
    if (i < 0) return null;
    const [ev] = list.splice(i, 1);
    return ev;
  }
  function putEvent(key, ev) {
    (state.events[key] ||= []).push(ev);
  }

  // ---------- repeating events ----------

  function seriesOccurrences(sid) {
    const out = [];
    for (const [key, list] of Object.entries(state.events)) for (const ev of list) if (ev.series === sid) out.push({ key, ev });
    return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  // Creates one event per occurrence; `fields` holds title/seg/start/end/color/note.
  function addSeries(startKey, rep, fields, { series, doneByKey } = {}) {
    const dates = S.expandRepeat(startKey, rep);
    const rule = { ...rep };
    if (rule.count) {
      rule.until = dates[dates.length - 1] || startKey;
      delete rule.count;
    }
    const sid = series || S.uid();
    const ids = [];
    for (const key of dates) {
      const id = S.uid() + ids.length;
      ids.push(id);
      putEvent(key, { ...fields, id, series: sid, repeat: rule, done: !!(doneByKey && doneByKey[key]), created: Date.now() });
    }
    return { dates, ids, rule };
  }

  // Occurrences before `fromKey` keep their rule but now end the day before.
  function truncateSeries(occ, fromKey) {
    for (const o of occ) if (o.key < fromKey) o.ev.repeat = { ...o.ev.repeat, until: S.addDays(fromKey, -1) };
  }

  function shortDate(key) {
    const d = S.parseKey(key);
    const y = d.getFullYear() !== S.parseKey(state.today).getFullYear() ? `${d.getFullYear()}年` : '';
    return `${y}${d.getMonth() + 1}月${d.getDate()}日`;
  }

  // ---------- rendering ----------

  function render() {
    if (state.settings.collapsed) return renderCompact();
    renderHeader();
    renderSegments();
  }

  function foldButton(collapsed = false) {
    const label = collapsed ? '展开' : '折叠';
    return h('button', {
      class: 'fold-btn', title: label + '日历', 'aria-label': label + '日历',
      'aria-expanded': String(!collapsed), onclick: () => updateSettings({ collapsed: !collapsed }),
    }, icon('fold'), label);
  }

  async function expandTo(action) {
    await updateSettings({ collapsed: false });
    if (!state.sheet) action();
  }

  function compactDate(key) {
    if (key === state.today) return '';
    if (key === S.addDays(state.today, 1)) return '明天';
    const d = S.parseKey(key);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function renderCompact() {
    const now = new Date();
    const scroll = compactView.querySelector('.agenda-list')?.scrollTop || 0;
    compactView.replaceChildren(
      h('div', { class: 'agenda-head drag' },
        h('strong', {}, `${now.getMonth() + 1}月${now.getDate()}日`),
        h('span', {}, WEEKDAYS[now.getDay()]), foldButton(true)),
      ...agendaContent(state.settings, now));
    compactView.querySelector('.agenda-list').scrollTop = scroll;
  }

  function agendaContent(settings, now, preview = false) {
    const agenda = window.DeskAgenda.compactAgenda(state.events, state.todos, settings, now);
    const rows = agenda.events.map(({ key, ev, live, when }) => {
      const time = [compactDate(key), when].filter(Boolean).join(' ');
      return h('button', {
        class: 'agenda-item', vars: { '--c': colorHex(ev.color) }, disabled: preview,
        title: [shortDate(key), when, ev.title, ev.note].filter(Boolean).join(' · '),
        onclick: () => expandTo(() => {
          selectDate(key);
          openEditor(ev, null, key);
        }),
      }, h('i'), h('span', { class: 'agenda-time' }, time),
      h('span', { class: 'agenda-title' }, ev.title), live && h('span', { class: 'agenda-live' }, '进行中'));
    });

    for (const t of agenda.todos) {
      const status = S.todoDueStatus(t.due, now);
      rows.push(h('button', {
        class: `agenda-item task${status?.overdue ? ' overdue' : ''}`, title: t.title, disabled: preview,
        onclick: () => expandTo(revealTodos),
      }, h('i'), h('span', { class: 'agenda-time' }, status ? dueLabel(t.due, status) : '待办'),
      h('span', { class: 'agenda-title' }, t.title)));
    }
    const nearest = settings.showDdl && settings.compactShowDdl && upcomingDeadlines()[0];
    const footer = h('div', { class: 'agenda-foot' },
      agenda.showTodos && h('button', { title: '查看待办', disabled: preview, onclick: () => expandTo(revealTodos) },
        `待办 ${agenda.openCount}`, agenda.overdueCount > 0 && h('span', { class: 'overdue' }, ` · 逾期 ${agenda.overdueCount}`)),
      nearest && h('button', {
        class: 'agenda-ddl', disabled: preview, title: `${nearest.c.title} 截稿 · ${fmtInstant(nearest.d.at)}（北京时间）`,
        onclick: () => expandTo(openDdlSheet),
      }, `${nearest.c.title} 截稿 · ${countdown(nearest.d.at).short}`));
    const empty = settings.compactDays ? '所选日期内暂无日程' : '暂无即将开始的日程';
    const list = h('div', { class: 'agenda-list' }, rows.length ? rows : h('span', { class: 'agenda-empty' }, empty));
    return footer.childElementCount ? [list, footer] : [list];
  }

  function renderHeader() {
    const s = state.settings;
    const key = state.selected;
    const d = S.parseKey(key);
    const isToday = key === state.today;
    const list = dayEvents(key);
    const lunar = s.showLunar ? lunarOf(d) : null;
    const fest = s.showLunar ? festivalOf(d, lunar) : '';

    const done = list.filter((e) => e.done).length;
    let summary = list.length ? `${list.length} 项日程${done ? ` · 已完成 ${done}` : ''}` : '暂无日程';
    if (list.length && done === list.length) summary = `${list.length} 项日程 · 全部完成`;
    let next = null;
    if (isToday) {
      const now = nowMinutes();
      next = list.filter((e) => e.start && !e.done && S.toMin(e.start) >= now).sort(S.compareEvents)[0];
    }

    const openTodos = s.showTodos ? state.todos.filter((t) => !t.done).length : 0;

    const dateBlock = h('div', { class: 'date-block drag' },
      h('div', { class: 'weekday' }, WEEKDAYS[d.getDay()], !isToday && h('span', { class: 'rel' }, relLabel(key))),
      h('div', { class: 'day-num' }, d.getDate()),
      h('div', { class: 'date-sub' },
        `${d.getFullYear()}年${d.getMonth() + 1}月`,
        lunar && ` · ${lunar.month}${lunar.dayName}`,
        fest && h('span', { class: 'fest' }, ` · ${fest}`)),
      s.showDdl && renderDdlPeek(),
      h('div', { class: 'summary' },
        summary,
        next && h('span', { class: 'next' }, `接下来 ${next.start} ${next.title}`),
        openTodos > 0 && h('button', { class: 'todo-badge', title: '查看待办', onclick: revealTodos }, h('i', { class: 'dot' }), `${openTodos} 项待办未完成`)),
      !isToday && h('button', { class: 'pill', onclick: gotoToday }, '回到今天'));

    headerEl.replaceChildren(dateBlock, renderMonth());
  }

  function navButton(dir, onclick, title) {
    return h('button', { class: 'nav-btn', title, onclick }, icon(dir === -1 ? 'left' : 'right'));
  }

  function dayCell(d, outside) {
    const key = S.dateKey(d);
    const list = dayEvents(key);
    const cls = ['d'];
    if (outside) cls.push('other');
    if (d.getDay() === 0 || d.getDay() === 6) cls.push('weekend');
    if (key === state.today) cls.push('today');
    else if (key === state.selected) cls.push('sel');
    if (list.length) cls.push('has');
    let title = `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}`;
    if (state.settings.showLunar) {
      const lunar = lunarOf(d);
      const fest = festivalOf(d, lunar);
      if (lunar) title += `\n农历${lunar.month}${lunar.dayName}`;
      if (fest) title += ` · ${fest}`;
    }
    if (list.length) title += `\n${list.length} 项日程`;
    const cell = h('button', { class: cls.join(' '), title, onclick: () => selectDate(key) }, d.getDate());
    makeDropTarget(cell, (data) => moveEventToDate(data, key));
    return cell;
  }

  function renderMonth() {
    const { y, m } = state.view;
    const ws = state.settings.weekStart;
    const offset = (new Date(y, m, 1).getDay() - ws + 7) % 7;
    const cells = [];
    for (let i = 0; i < 7; i++) cells.push(h('span', { class: 'wd' }, WD_SHORT[(i + ws) % 7]));
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, m, 1 - offset + i);
      cells.push(dayCell(d, d.getMonth() !== m));
    }
    const title = y === S.parseKey(state.today).getFullYear() ? MONTHS[m] : `${y}年${m + 1}月`;
    const shift = (n) => {
      const d = new Date(y, m + n, 1);
      state.view = { y: d.getFullYear(), m: d.getMonth() };
      renderHeader();
    };
    let wheelLock = 0;
    return h('div', { class: 'month no-drag' },
      h('div', { class: 'month-head' },
        h('span', { class: 'month-name', title: '回到本月', onclick: () => { state.view = monthOf(state.selected); renderHeader(); } }, title),
        h('span', { class: 'month-nav' }, navButton(-1, () => shift(-1), '上个月'), navButton(1, () => shift(1), '下个月')),
        foldButton()),
      h('div', {
        class: 'grid',
        onwheel: (e) => {
          const t = Date.now();
          if (t - wheelLock < 180 || !e.deltaY) return;
          wheelLock = t;
          shift(e.deltaY > 0 ? 1 : -1);
        },
      }, cells));
  }

  function renderSegments() {
    const segs = segments();
    const key = state.selected;
    const isToday = key === state.today;
    const isPastDay = key < state.today;
    const now = nowMinutes();
    const currentIdx = isToday ? S.segmentIndexForTime(now, segs) : -1;
    const groups = segs.map(() => []);
    for (const ev of dayEvents(key)) groups[S.segmentIndexFor(ev, segs)].push(ev);

    const nodes = segs.map((seg, i) => {
      const range = S.segmentRange(segs, i);
      const list = groups[i].sort(S.compareEvents);
      const past = isPastDay || (isToday && range.end <= now);
      const body = [];
      let nowPlaced = i !== currentIdx;
      for (const ev of list) {
        if (!nowPlaced && (!ev.start || S.toMin(ev.start) > now)) {
          body.push(nowLine(now));
          nowPlaced = true;
        }
        body.push(eventChip(ev, isToday, now));
      }
      if (!nowPlaced) body.push(nowLine(now));
      if (!list.length) body.push(h('div', { class: 'empty' }, past ? '无' : '空闲'));

      const section = h('section', { class: `seg${i === currentIdx ? ' current' : ''}${past ? ' past' : ''}` },
        h('div', { class: 'seg-head' },
          h('span', { class: 'seg-name' }, seg.name),
          h('span', { class: 'seg-range' }, `${seg.start} – ${S.formatMin(range.end)}`),
          h('button', { class: 'seg-add', title: `添加到${seg.name}`, onclick: () => openEditor(null, { seg: seg.id }) }, icon('plus'))),
        h('div', { class: 'seg-body' }, body));
      makeDropTarget(section, (data) => moveEventToSegment(data, seg, segs));
      return section;
    });
    const todoSection = renderTodoSection();
    segRoot.replaceChildren(...(todoSection ? [todoSection, ...nodes] : nodes));
  }

  // ---------- to-dos ----------
  // Not tied to a date: unfinished ones stay on top until ticked off; ones finished today stay visible (struck through).

  function renderTodoSection() {
    if (!state.settings.showTodos) return null;
    const open = state.todos.filter((t) => !t.done).sort((a, b) => a.created - b.created);
    const doneToday = state.todos
      .filter((t) => t.done && S.dateKey(new Date(t.doneAt)) === state.today)
      .sort((a, b) => a.doneAt - b.doneAt);
    const collapsed = state.todoCollapsed && !state.addingTodo;
    const label = open.length ? `还剩 ${open.length} 项` : doneToday.length ? '全部完成' : '无';
    const body = !collapsed && h('div', { class: 'todo-body' },
      open.map(todoRow),
      doneToday.map(todoRow),
      state.addingTodo && newTodoRow(),
      !open.length && !doneToday.length && !state.addingTodo && h('div', { class: 'empty' }, '没有待办，点右边的 + 添加'));
    return h('section', { class: `seg todo-sec${collapsed ? ' collapsed' : ''}` },
      h('div', { class: 'seg-head' },
        h('button', { class: 'todo-toggle', title: collapsed ? '展开' : '收起', onclick: toggleTodoSection }, icon('right', 'chev')),
        h('span', { class: 'seg-name', onclick: toggleTodoSection }, '待办'),
        h('span', { class: 'seg-range' }, label),
        h('button', { class: 'seg-add', title: '添加待办', onclick: startAddTodo }, icon('plus'))),
      body);
  }

  function dueLabel(due, status) {
    if (status.overdueDays) return `逾期 ${status.overdueDays} 天`;
    if (status.overdue) return '已逾期';
    const day = compactDate(due.date) || '今天';
    return due.time === '24:00' ? `${day}截止` : `${day} ${due.time}`;
  }

  function openTodoDue(t) {
    let automatic = t.dueAuto;
    const date = h('input', {
      class: 'field', type: 'date', min: '0100-01-01', max: '9999-12-31',
      'aria-label': '截止日期', value: t.due?.date || '',
    });
    const time = timeField(t.due?.time, '当天结束', () => {}, () => 1440, true);
    time.setAttribute('aria-label', '截止时间');
    const hint = h('div', { class: 'due-hint' });
    function paintHint() {
      hint.textContent = automatic
        ? (date.value ? '已从标题识别，改动日期或时间可手动指定。' : '标题开头可写“1230”或“明天 15:00”。')
        : (date.value ? '不填时间时，截止到当天结束。' : '不设截止日的待办不会逾期。');
    }
    function setDraft(due, auto) {
      automatic = auto;
      date.value = due?.date || '';
      time.value = due?.time || '';
      time.classList.remove('invalid');
      paintHint();
    }
    function manual() {
      automatic = false;
      paintHint();
    }
    date.addEventListener('input', manual);
    time.addEventListener('input', manual);
    time.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') manual();
    });
    const save = () => {
      time.commit();
      if (!date.checkValidity() || (!date.value && time.value)) {
        hint.textContent = '请填写有效的截止日期。';
        return date.focus();
      }
      if (time.classList.contains('invalid')) {
        hint.textContent = '请输入有效时间，例如 15:30。';
        return time.focus();
      }
      t.due = date.value ? { date: date.value, time: time.value || '24:00' } : null;
      t.dueAuto = automatic;
      persistTodos();
      closeSheet();
      render();
    };
    const preset = (label, onclick) => h('button', { class: 'preset', onclick }, label);
    paintHint();
    openSheet('todo-due', h('div', {
      class: 'sheet due-editor', onkeydown: (e) => {
        if (e.key === 'Enter' && !e.isComposing && e.target === time) save();
      },
    },
    h('div', { class: 'st-head' }, h('h2', {}, '待办截止时间'),
      h('button', { class: 'btn plain', onclick: closeSheet }, '取消')),
    h('div', { class: 'due-title', title: t.title }, t.title),
    h('div', { class: 'due-fields' }, date, time),
    h('div', { class: 'due-presets' },
      preset('今天', () => setDraft({ date: state.today, time: time.value }, false)),
      preset('明天', () => setDraft({ date: S.addDays(state.today, 1), time: time.value }, false)),
      preset('从标题识别', () => setDraft(S.inferTodoDue(t.title, t.created), true))),
    hint,
    h('div', { class: 'ed-actions' },
      h('button', { class: 'btn plain', onclick: () => setDraft(null, false) }, '无截止日'),
      h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: save }, '保存'))));
  }

  function todoRow(t) {
    const status = !t.done && S.todoDueStatus(t.due);
    const editing = state.editingTodo === t.id;
    const title = editing
      ? todoInput(t.title, (value) => {
          state.editingTodo = null;
          if (!value) return deleteTodo(t);
          if (t.dueAuto && value !== t.title) {
            // Renaming “明天开会” to “明天开组会” should not move its original deadline.
            const now = Date.now();
            const prev = S.inferTodoDue(t.title, now);
            const next = S.inferTodoDue(value, now);
            if (prev?.date !== next?.date) t.due = next;
            else if (t.due && next) t.due.time = next.time;
          }
          t.title = value;
          persistTodos();
          render();
        }, () => {
          state.editingTodo = null;
          renderSegments();
        })
      : h('span', { class: 'todo-title', title: '点击修改', onclick: () => { state.editingTodo = t.id; renderSegments(); focusTodoInput(); } }, t.title);
    return h('div', { class: `todo${t.done ? ' done' : ''}${status?.overdue ? ' overdue' : ''}${editing ? ' editing' : ''}` },
      h('button', { class: 'todo-check', title: t.done ? '标记为未完成' : '完成', onclick: () => toggleTodo(t) }, icon('check')),
      title,
      !editing && !t.done && h('button', {
        class: `todo-due${status ? '' : ' undated'}`, onclick: () => openTodoDue(t),
        title: status ? `${t.due.date} ${t.due.time} 截止 · 点击修改` : '设置截止日期',
        'aria-label': `${t.title} · ${status ? dueLabel(t.due, status) : '设置截止日期'}`,
      }, status ? dueLabel(t.due, status) : [icon('calendar'), '设截止日']),
      !editing && h('button', { class: 'todo-del', title: '删除', onclick: () => deleteTodo(t) }, icon('close')));
  }

  function newTodoRow() {
    return h('div', { class: 'todo editing' },
      h('span', { class: 'todo-check' }),
      todoInput('', (value, viaEnter) => {
        if (value) addTodo(value);
        state.addingTodo = !!(value && viaEnter); // Enter keeps the next row open, Reminders-style
        render();
        if (state.addingTodo) focusTodoInput();
      }, () => {
        state.addingTodo = false;
        renderSegments();
      }));
  }

  // Enter / blur commits, Esc cancels; IME composition is left alone.
  function todoInput(value, onCommit, onCancel) {
    const input = h('input', { class: 'todo-input', value, placeholder: '新待办', maxlength: '200', spellcheck: 'false' });
    let finished = false;
    const finish = (commit, viaEnter) => {
      if (finished) return;
      finished = true;
      if (commit) onCommit(input.value.trim(), viaEnter);
      else onCancel();
    };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true, true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true, false));
    return input;
  }

  function focusTodoInput() {
    requestAnimationFrame(() => {
      const input = segRoot.querySelector('.todo-input');
      if (!input) return;
      input.focus();
      input.select();
      input.scrollIntoView({ block: 'nearest' });
    });
  }

  function addTodo(title) {
    const created = Date.now();
    state.todos.push({ id: S.uid(), title, done: false, created, doneAt: 0, dueAuto: true, due: S.inferTodoDue(title, created) });
    persistTodos();
  }

  function toggleTodo(t) {
    t.done = !t.done;
    t.doneAt = t.done ? Date.now() : 0;
    persistTodos();
    render();
  }

  function deleteTodo(t) {
    const before = state.todos.slice();
    state.todos = state.todos.filter((x) => x !== t);
    persistTodos();
    render();
    toast(`已删除待办“${t.title}”`, '撤销', () => {
      state.todos = before;
      persistTodos();
      render();
    });
  }

  function setTodoCollapsed(collapsed) {
    state.todoCollapsed = collapsed;
    persistWidgetPrefs();
  }
  function toggleTodoSection() {
    setTodoCollapsed(!state.todoCollapsed);
    renderSegments();
  }
  function startAddTodo() {
    setTodoCollapsed(false);
    state.addingTodo = true;
    renderSegments();
    focusTodoInput();
  }
  function revealTodos() {
    closeSheet();
    setTodoCollapsed(false);
    renderSegments();
    segRoot.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function nowLine(now) {
    return h('div', { class: 'now-line' }, h('span', { class: 't' }, S.fromMin(now)), h('span', { class: 'dot' }), h('span', { class: 'rule' }));
  }

  function eventChip(ev, isToday, now) {
    const time = ev.start ? (ev.end ? `${ev.start} – ${ev.end}` : ev.start) : '';
    const repeatText = ev.series ? `${S.describeRepeat(ev.repeat)}，至 ${shortDate(ev.repeat.until)}` : '';
    const meta = [time, ev.note && ev.note.split('\n')[0]].filter(Boolean).join(' · ') || (ev.series ? S.describeRepeat(ev.repeat) : '');
    const live = isToday && ev.start && !ev.done && S.toMin(ev.start) <= now && now < (ev.end ? S.toMin(ev.end) : S.toMin(ev.start) + 30);
    const cls = ['ev'];
    if (ev.done) cls.push('done');
    if (live) cls.push('live');
    if (state.flashId === ev.id) cls.push('flash');
    const chip = h('div', {
      class: cls.join(' '),
      vars: { '--c': colorHex(ev.color) },
      draggable: 'true',
      title: [ev.title, time, repeatText, ev.note].filter(Boolean).join('\n'),
      onclick: () => openEditor(ev),
      ondragstart: (e) => {
        state.dragging = true;
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ key: state.selected, id: ev.id }));
        e.dataTransfer.effectAllowed = 'move';
        requestAnimationFrame(() => chip.classList.add('dragging'));
      },
      ondragend: () => {
        state.dragging = false;
        chip.classList.remove('dragging');
      },
    },
      h('div', { class: 'bar' }),
      h('div', { class: 'body' },
        h('div', { class: 'title' }, ev.title),
        meta && h('div', { class: 'meta' }, ev.series && icon('repeat', 'rep-icon'), meta)),
      h('button', {
        class: 'check',
        title: ev.done ? '标记为未完成' : '标记为完成',
        onclick: (e) => {
          e.stopPropagation();
          ev.done = !ev.done;
          persist();
          render();
        },
      }, icon('check')));
    return chip;
  }

  // ---------- drag & drop ----------

  function makeDropTarget(el, onDrop) {
    let depth = 0;
    el.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      depth++;
      el.classList.add('drop-target');
    });
    el.addEventListener('dragleave', () => {
      if (depth > 0 && --depth === 0) el.classList.remove('drop-target');
    });
    el.addEventListener('dragover', (e) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    el.addEventListener('drop', (e) => {
      depth = 0;
      el.classList.remove('drop-target');
      const raw = e.dataTransfer.getData(DRAG_TYPE);
      if (!raw) return;
      e.preventDefault();
      e.stopPropagation();
      state.dragging = false;
      try {
        onDrop(JSON.parse(raw));
      } catch {}
    });
  }

  function moveEventToSegment({ key, id }, seg, segs) {
    const ev = findEvent(key, id);
    if (!ev) return;
    const target = segs.indexOf(seg);
    if (S.segmentIndexFor(ev, segs) === target) return;
    ev.seg = seg.id;
    if (ev.start) {
      const dur = ev.end ? S.toMin(ev.end) - S.toMin(ev.start) : 0;
      ev.start = seg.start;
      ev.end = dur > 0 ? S.fromMin(S.toMin(seg.start) + dur) : '';
      if (ev.end && S.toMin(ev.end) <= S.toMin(ev.start)) ev.end = '';
    }
    state.flashId = ev.id;
    persist();
    render();
  }

  function moveEventToDate({ key, id }, toKey) {
    if (key === toKey) return;
    const ev = removeEvent(key, id);
    if (!ev) return;
    putEvent(toKey, ev);
    state.flashId = ev.id;
    persist();
    toast(`已移到 ${S.parseKey(toKey).getMonth() + 1}月${S.parseKey(toKey).getDate()}日`, '查看', () => selectDate(toKey));
    render();
  }

  // ---------- navigation ----------

  function selectDate(key) {
    state.selected = key;
    state.view = monthOf(key);
    render();
    segRoot.scrollTop = 0;
    if (key === state.today) requestAnimationFrame(scrollToCurrent);
  }
  function gotoToday() {
    selectDate(state.today);
  }
  function scrollToCurrent() {
    const cur = segRoot.querySelector('.seg.current');
    if (cur && cur.offsetTop + cur.offsetHeight > segRoot.clientHeight) segRoot.scrollTop = cur.offsetTop - 8;
  }

  // ---------- conference deadlines (ccfddl) ----------

  const FIELD_NAMES = { AI: '人工智能', IR: '信息检索' };

  function countdown(at) {
    const diff = at - Date.now();
    if (diff <= 0) return { text: '已截止', short: '已截止', urgent: false };
    const hours = diff / 3.6e6;
    if (hours < 1) return { text: '不到 1 小时', short: '<1 时', urgent: true };
    if (hours < 48) return { text: `还剩 ${Math.floor(hours)} 小时`, short: `${Math.floor(hours)} 时`, urgent: true };
    const days = Math.floor(hours / 24);
    return { text: `还剩 ${days} 天`, short: `${days} 天`, urgent: days < 7 };
  }

  // Display Beijing time explicitly, regardless of the computer's timezone.
  function fmtInstant(ms, withTime = true) {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric',
      weekday: 'short', ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
    }).format(new Date(ms));
  }

  function upcomingDeadlines() {
    const now = Date.now();
    const out = [];
    for (const c of state.ddl.items) for (const d of c.deadlines) if (d.at > now) out.push({ c, d });
    return out.sort((a, b) => a.d.at - b.d.at);
  }

  function rankBadge(rank) {
    return h('i', { class: `rank r${rank}`, title: `CCF-${rank}` }, rank);
  }

  // The two nearest deadlines, shown under the date.
  function renderDdlPeek() {
    const year = state.ddl.year;
    const seen = new Set();
    const next = upcomingDeadlines().filter(({ c }) => !seen.has(c.title) && seen.add(c.title)).slice(0, 2);
    const rows = next.map(({ c, d }) => {
      const left = countdown(d.at);
      return h('span', { class: `ddl-row${left.urgent ? ' urgent' : ''}` },
        rankBadge(c.rank),
        h('span', { class: 'name' }, `${c.title} ${year}`),
        h('span', { class: 'left' }, left.short));
    });
    const tip = next.map(({ c, d }) => `${c.title} ${year} · CCF-${c.rank} · ${FIELD_NAMES[c.field]}\n截稿 ${fmtInstant(d.at)}（北京时间）${d.comment ? `\n${d.comment}` : ''}`).join('\n\n');
    return h('button', { class: 'ddl-peek', title: `${tip}\n\n点击查看 ${year} 年全部会议截稿`, onclick: openDdlSheet },
      rows.length ? rows : h('span', { class: 'ddl-row' }, h('span', { class: 'name' }, `${year} 会议截稿`), h('span', { class: 'left' }, '查看')));
  }

  function setDdlFilter(patch) {
    state.ddlFilter = { ...state.ddlFilter, ...patch };
    persistWidgetPrefs();
    if (state.sheet === 'ddl') {
      const scroll = sheetLayer.firstChild?.scrollTop || 0;
      sheetLayer.replaceChildren(buildDdlSheet());
      sheetLayer.firstChild.scrollTop = scroll;
    }
  }

  function openDdlSheet() {
    openSheet('ddl', buildDdlSheet());
  }

  function deadlineInCalendar(c, d) {
    return S.hasDeadlineEvent(state.events, c, state.ddl.year, d);
  }
  function addDeadlineEvent(c, d) {
    if (deadlineInCalendar(c, d)) return;
    const { key, event } = S.makeDeadlineEvent(c, state.ddl.year, d, segments());
    putEvent(key, event);
    persist();
    render();
    toast(`已加入 ${shortDate(key)} ${event.start} 的日程`);
  }

  function buildDdlSheet() {
    const f = state.ddlFilter;
    const year = state.ddl.year;
    const now = Date.now();
    const items = state.ddl.items.filter((c) => (f.field === 'all' || c.field === f.field) && (f.rank === 'all' || c.rank === f.rank));
    const upcoming = [];
    const pending = [];
    const closed = [];
    for (const c of items) {
      const future = c.deadlines.filter((d) => d.at > now);
      if (future.length) upcoming.push({ c, key: future[0].at });
      else if (!c.deadlines.length) pending.push({ c, key: c.prev ? new Date(c.prev.at).getMonth() * 40 + new Date(c.prev.at).getDate() : 999 });
      else closed.push({ c, key: -c.deadlines[c.deadlines.length - 1].at });
    }
    const sorted = (list) => list.sort((a, b) => a.key - b.key).map((x) => x.c);

    const line = (c, d) => {
      const left = countdown(d.at);
      const isClosed = d.at <= now;
      const added = !isClosed && deadlineInCalendar(c, d);
      const addBtn = !isClosed && h('button', {
        class: `ddl-add${added ? ' on' : ''}`,
        title: added ? '已在日程中' : '加入日程，按设置中的提前时间通知',
        'aria-label': `${c.title} ${d.kind === 'abstract' ? '摘要' : '全文'}${added ? '已在日程中' : '加入日程'}`,
        disabled: added,
        onclick: () => {
          addDeadlineEvent(c, d);
          addBtn.classList.add('on');
          addBtn.disabled = true;
          addBtn.title = '已在日程中';
          addBtn.replaceChildren(icon('check'));
        },
      }, icon(added ? 'check' : 'plus'));
      return h('div', { class: `ddl-line${isClosed ? ' closed' : ''}${left.urgent ? ' urgent' : ''}` },
        h('span', { class: 'when' }, h('b', {}, d.kind === 'abstract' ? '摘要' : '全文'), fmtInstant(d.at)),
        d.comment && h('span', { class: 'cmt', title: d.comment }, d.comment),
        h('span', { class: 'left' }, left.text),
        addBtn);
    };

    const card = (c) => h('div', { class: 'ddl-card' },
      h('div', { class: 'ddl-top' },
        rankBadge(c.rank),
        h('span', { class: 'ddl-name' }, `${c.title} ${year}`),
        h('span', { class: 'ddl-field' }, FIELD_NAMES[c.field]),
        c.link && h('button', { class: 'ddl-link', title: `打开会议主页\n${c.link}`, 'aria-label': `打开 ${c.title} 会议主页`, onclick: () => desk.openUrl(c.link) }, icon('external'))),
      c.full && h('div', { class: 'ddl-full', title: c.full }, c.full),
      c.deadlines.length
        ? c.deadlines.map((d) => [
            d.abstractAt && d.abstractAt < d.at && line(c, { at: d.abstractAt, kind: 'abstract', comment: d.comment }),
            line(c, d),
          ])
        : h('div', { class: 'ddl-line pending' },
            h('span', { class: 'when' }, '2027 截稿时间待公布'),
            c.prev && h('span', { class: 'cmt' }, `往届参考：${fmtInstant(c.prev.at, false)}（${c.prev.year} 届）`)),
      (c.date || c.place) && h('div', { class: 'ddl-meta' }, [c.date, c.place].filter(Boolean).join(' · ')));

    const group = (title, list) => list.length > 0 && [h('div', { class: 'st-group-title' }, `${title} · ${list.length}`), list.map(card)];

    const status = h('span', {}, state.ddl.fetchedAt ? `更新于 ${fmtInstant(state.ddl.fetchedAt)}` : '');
    const refreshBtn = h('button', {
      class: 'btn plain ddl-refresh',
      type: 'button',
      onclick: async () => {
        refreshBtn.disabled = true;
        status.textContent = '正在从 ccfddl 更新…';
        try {
          const r = await desk.refreshDdl();
          state.ddl = r.data;
          renderHeader();
          if (r.ok) setDdlFilter({});
          else throw new Error('offline');
        } catch {
          status.textContent = '更新失败，继续使用本地数据';
          refreshBtn.disabled = false;
        }
      },
    }, icon('refresh'), '更新');

    const closedUpcoming = sorted(closed);
    return h('div', { class: 'sheet ddl-sheet' },
      h('div', { class: 'st-head' },
        h('h2', {}, `${year} 会议截稿`),
        h('button', { class: 'btn primary', type: 'button', onclick: closeSheet }, '完成')),
      h('div', { class: 'ddl-sub' }, 'CCF-A/B · 人工智能 · 信息检索 · ', h('span', { style: 'white-space:nowrap' }, '北京时间')),
      h('div', { class: 'ddl-filters' },
        segmented([['all', '全部'], ['AI', '人工智能'], ['IR', '信息检索']], f.field, (v) => setDdlFilter({ field: v })),
        segmented([['all', 'A + B'], ['A', '仅 A'], ['B', '仅 B']], f.rank, (v) => setDdlFilter({ rank: v }))),
      h('p', { class: 'ddl-help' }, '2027 指会议届次，投稿可能在 2026 年截止。往届日期仅供参考；投稿前请核对会议官网。'),
      !items.length && h('p', { class: 'st-foot' }, '暂无数据，点下方“更新”从 ccfddl 获取。'),
      group('即将截稿', sorted(upcoming)),
      group('待公布', sorted(pending)),
      closedUpcoming.length > 0 && (f.showClosed
        ? [group('已截止', closedUpcoming), h('button', { class: 'btn plain ddl-more', type: 'button', onclick: () => setDdlFilter({ showClosed: false }) }, '收起已截止')]
        : h('button', { class: 'btn plain ddl-more', type: 'button', onclick: () => setDdlFilter({ showClosed: true }) }, `显示已截止的 ${closedUpcoming.length} 个会议`)),
      h('div', { class: 'ddl-foot' },
        h('span', {}, '数据来自 ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); desk.openUrl('https://ccfddl.com/'); } }, 'ccfddl'), ' · ', status),
        refreshBtn));
  }

  // ---------- quick add ----------

  function quickAdd(text) {
    const todo = /^(?:待办[\s:：]*|todo[\s:：]+)(.+)$/i.exec(text.trim());
    if (todo && state.settings.showTodos) {
      addTodo(todo[1].trim());
      setTodoCollapsed(false);
      render();
      segRoot.scrollTo({ top: 0, behavior: 'smooth' });
      toast(`已加入待办：${todo[1].trim()}`);
      return;
    }
    const segs = segments();
    const r = S.parseQuick(text, segs, state.today);
    // a repeating event starts today unless a start date was given
    const key = r.date || (r.repeat ? state.today : state.selected);
    let seg = r.segId;
    if (!r.start && !seg) {
      seg = key === state.today ? segs[S.segmentIndexForTime(nowMinutes(), segs)].id : segs[0].id;
    }
    const fields = {
      title: r.title || '新日程',
      seg: r.start ? segs[S.segmentIndexForTime(S.toMin(r.start), segs)].id : seg,
      start: r.start,
      end: r.end,
      color: state.lastColor,
      note: '',
    };

    if (r.repeat) {
      const { dates, ids, rule } = addSeries(key, S.normalizeRepeat(r.repeat, key), fields);
      if (!dates.length) {
        toast('截止日期之前没有符合规则的日子，未添加');
        return;
      }
      state.flashId = ids[0];
      persist();
      selectDate(dates[0]);
      toast(`已添加 ${dates.length} 次：${S.describeRepeat(rule)}，至 ${shortDate(dates[dates.length - 1])}`, '编辑', () => openEditor(findEvent(dates[0], ids[0]), null, dates[0]));
      return;
    }

    const ev = { ...fields, id: S.uid(), done: false, created: Date.now() };
    putEvent(key, ev);
    state.flashId = ev.id;
    persist();
    if (key !== state.selected) selectDate(key);
    else render();
    const segName = segs.find((g) => g.id === ev.seg)?.name || '';
    const d = S.parseKey(key);
    const rel = relLabel(key);
    const dayLabel = rel.length <= 2 ? rel : `${d.getMonth() + 1}月${d.getDate()}日`;
    toast(`已添加到 ${dayLabel} ${ev.start || segName}`, '编辑', () => openEditor(findEvent(key, ev.id), null, key));
    requestAnimationFrame(() => segRoot.querySelector('.ev.flash')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }

  quickInput.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      const text = quickInput.value.trim();
      if (!text) return;
      quickInput.value = '';
      quickAdd(text);
    } else if (e.key === 'Escape') {
      quickInput.value = '';
      quickInput.blur();
    }
  });

  // ---------- toast ----------

  let toastTimer = null;
  function toast(message, actionLabel, action) {
    clearTimeout(toastTimer);
    toastEl.replaceChildren(h('span', {}, message), actionLabel ? h('button', {
      onclick: () => {
        toastEl.hidden = true;
        action();
      },
    }, actionLabel) : '');
    toastEl.hidden = false;
    toastEl.style.animation = 'none';
    void toastEl.offsetWidth;
    toastEl.style.animation = '';
    toastTimer = setTimeout(() => (toastEl.hidden = true), 4500);
  }

  // ---------- sheets ----------

  let closeTimer = null;
  let dismissSheet = closeSheet;
  function openSheet(kind, content, dismiss = closeSheet) {
    clearTimeout(closeTimer);
    dismissSheet = dismiss;
    toastEl.hidden = true;
    state.sheet = kind;
    sheetLayer.replaceChildren(content);
    sheetLayer.hidden = false;
    requestAnimationFrame(() => sheetLayer.classList.add('open'));
  }
  function closeSheet() {
    if (!state.sheet) return;
    dismissSheet = closeSheet;
    state.sheet = null;
    sheetLayer.classList.remove('open');
    closeTimer = setTimeout(() => {
      sheetLayer.hidden = true;
      sheetLayer.replaceChildren();
    }, 200);
  }
  sheetLayer.addEventListener('mousedown', (e) => {
    if (e.target === sheetLayer) dismissSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.sheet && !e.isComposing) dismissSheet();
  });

  function segmented(options, value, onchange, extraClass) {
    const root = h('div', { class: `segmented ${extraClass || ''}` });
    const paint = (v) => [...root.children].forEach((b, i) => b.classList.toggle('on', options[i][0] === v));
    for (const [v, label] of options) {
      root.append(h('button', {
        type: 'button',
        onclick: () => {
          paint(v);
          onchange(v);
        },
      }, label));
    }
    paint(value);
    root.set = paint;
    return root;
  }

  function toggle(on, onchange) {
    const el = h('button', { class: `switch${on ? ' on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(on) });
    el.addEventListener('click', () => {
      const next = !el.classList.contains('on');
      el.classList.toggle('on', next);
      el.setAttribute('aria-checked', String(next));
      onchange(next);
    });
    return el;
  }

  // Free-form 24h time field: "930" → 09:30, arrow keys step 15 min. allow24 accepts "24:00" (segment ends).
  function timeField(value, placeholder, onchange, fallbackMin, allow24) {
    const input = h('input', { class: 'field', value: value || '', placeholder, maxlength: '6', spellcheck: 'false', autocomplete: 'off' });
    const commit = () => {
      const v = S.normalizeTime(input.value, allow24);
      input.classList.toggle('invalid', v === null);
      if (v !== null) {
        input.value = v;
        onchange(v);
      }
    };
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const cur = S.normalizeTime(input.value, allow24);
      const base = cur ? S.toMin(cur) : fallbackMin();
      const step = e.key === 'ArrowUp' ? 15 : -15;
      const next = cur ? Math.round((base + step) / 15) * 15 : base;
      input.value = S.formatMin(Math.max(0, Math.min(allow24 ? 1440 : 1439, next)));
      commit();
    });
    input.commit = commit;
    return input;
  }

  // ---------- editor ----------

  function openEditor(ev, preset, keyOverride) {
    const segs = segments();
    const origKey = keyOverride || state.selected;
    const isNew = !ev;
    const inSeries = !!(ev && ev.series);
    const draft = ev
      ? { ...ev }
      : { id: S.uid(), title: '', seg: preset.seg, start: '', end: '', color: state.lastColor, note: '', done: false, created: Date.now() };
    if (!draft.seg || !segs.some((g) => g.id === draft.seg)) draft.seg = segs[S.segmentIndexFor(draft, segs)].id;
    let key = origKey;

    const segIdx = () => segs.findIndex((g) => g.id === draft.seg);

    // repeat rule as edited in the form
    const origRule = inSeries ? ev.repeat : null;
    const rep = {
      freq: origRule ? origRule.freq : 'none',
      days: origRule && origRule.days ? [...origRule.days] : [S.parseKey(key).getDay()],
      interval: origRule && origRule.interval === 2 ? 2 : 1,
      until: origRule ? origRule.until : S.addMonthsKey(key, 3),
    };
    let daysTouched = !!(origRule && origRule.days);
    const ruleFromForm = () => (rep.freq === 'none' ? null : S.normalizeRepeat({ ...rep, day: S.parseKey(key).getDate() }, key));
    const sameRule = (a, b) =>
      (!a && !b) ||
      (!!a && !!b && a.freq === b.freq && a.until === b.until && String(a.days) === String(b.days) &&
        (a.interval || 1) === (b.interval || 1) && (a.freq !== 'monthly' || a.day === b.day));
    const seriesStart = () => (inSeries ? seriesOccurrences(draft.series)[0]?.key || key : key);

    const title = h('input', { class: 'field ed-title', value: draft.title, placeholder: '新日程', maxlength: '200', spellcheck: 'false' });
    const dateLabel = h('span');
    const dateRowLabel = h('span', { class: 'ed-label' }, '日期');
    const paintDate = () => {
      const d = S.parseKey(key);
      const rel = relLabel(key);
      dateLabel.replaceChildren(`${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}`, rel.length <= 2 ? h('span', { class: 'rel' }, rel) : '');
    };
    const shiftDate = (n) => {
      key = S.addDays(key, n);
      if (!daysTouched) rep.days = [S.parseKey(key).getDay()];
      paintDate();
      paintRepeat();
    };

    const segControl = segmented(segs.map((g) => [g.id, g.name]), draft.seg, (id) => {
      draft.seg = id;
      if (draft.start && S.segmentIndexForTime(S.toMin(draft.start), segs) !== segIdx()) {
        draft.start = draft.end = '';
        startField.value = endField.value = '';
      }
    }, 'ed-segs');

    const startField = timeField(draft.start, '开始', (v) => {
      draft.start = v;
      if (v) {
        draft.seg = segs[S.segmentIndexForTime(S.toMin(v), segs)].id;
        segControl.set(draft.seg);
      }
    }, () => {
      const r = S.segmentRange(segs, segIdx());
      return key === state.today ? Math.max(r.start, Math.ceil(nowMinutes() / 15) * 15) : r.start;
    });
    const endField = timeField(draft.end, '结束', (v) => (draft.end = v), () => (draft.start ? S.toMin(draft.start) + 60 : S.segmentRange(segs, segIdx()).start + 60));

    // ----- repeat controls -----
    const repeatControl = segmented([['none', '不重复'], ['daily', '每天'], ['weekdays', '工作日'], ['weekly', '每周'], ['monthly', '每月']], rep.freq, (v) => {
      rep.freq = v;
      paintRepeat();
    }, 'ed-repeat');
    const wdButtons = [1, 2, 3, 4, 5, 6, 0].map((d) => h('button', {
      class: 'wd-btn',
      type: 'button',
      'data-d': String(d),
      onclick: () => {
        rep.days = rep.days.includes(d) ? rep.days.filter((x) => x !== d) : [...rep.days, d];
        daysTouched = true;
        paintRepeat();
      },
    }, WD_SHORT[d]));
    const biweekly = h('button', { class: 'chip-btn', type: 'button', title: '每两周一次', onclick: () => { rep.interval = rep.interval === 2 ? 1 : 2; paintRepeat(); } }, '隔周');
    const weekRow = h('div', { class: 'ed-row' }, h('span', { class: 'ed-label' }), h('div', { class: 'wd-toggles' }, wdButtons, biweekly));

    const untilField = h('input', { class: 'field ed-until', value: rep.until, spellcheck: 'false', title: '也可以输入“12月31日”“年底”“1月底”' });
    untilField.addEventListener('change', () => {
      const k = S.untilKey(untilField.value.trim(), key);
      untilField.classList.toggle('invalid', !k);
      if (k) rep.until = k;
      paintRepeat();
    });
    const presets = [['1个月', 1], ['3个月', 3], ['半年', 6], ['1年', 12]].map(([label, n]) =>
      h('button', { class: 'preset', type: 'button', onclick: () => { rep.until = S.addMonthsKey(key, n); untilField.classList.remove('invalid'); paintRepeat(); } }, label));
    const untilRow = h('div', { class: 'ed-row' }, h('span', { class: 'ed-label' }, '截止'), h('div', { class: 'ed-until-wrap' }, untilField, presets));
    const summary = h('div', { class: 'ed-summary' });

    function paintRepeat() {
      const on = rep.freq !== 'none';
      repeatControl.set(rep.freq);
      weekRow.hidden = rep.freq !== 'weekly';
      untilRow.hidden = summary.hidden = !on;
      wdButtons.forEach((b) => b.classList.toggle('on', rep.days.includes(+b.dataset.d)));
      biweekly.classList.toggle('on', rep.interval === 2);
      if (document.activeElement !== untilField && !untilField.classList.contains('invalid')) untilField.value = rep.until;
      dateRowLabel.textContent = on && !inSeries ? '开始' : '日期';
      if (!on) return;
      const rule = ruleFromForm();
      const dates = S.expandRepeat(inSeries ? seriesStart() : key, rule);
      summary.classList.toggle('warn', !dates.length);
      summary.textContent = dates.length
        ? `${S.describeRepeat(rule)} · 共 ${dates.length} 次 · ${shortDate(dates[0])} 至 ${shortDate(dates[dates.length - 1])}`
        : '截止日期之前没有符合规则的日子';
    }

    const swatches = h('div', { class: 'swatches' });
    const paintSwatches = () => [...swatches.children].forEach((b) => b.classList.toggle('on', b.dataset.color === draft.color));
    for (const name of Object.keys(S.COLORS)) {
      swatches.append(h('button', {
        class: 'swatch',
        type: 'button',
        title: S.COLOR_NAMES[name],
        'data-color': name,
        vars: { '--c': colorHex(name) },
        onclick: () => {
          draft.color = name;
          paintSwatches();
        },
      }));
    }
    paintSwatches();

    const note = h('textarea', { class: 'field', rows: '2', placeholder: '地点或备注', maxlength: '500', spellcheck: 'false' });
    note.value = draft.note;

    // ----- save / delete -----
    const actions = h('div', { class: 'ed-actions' });
    const showActions = () => actions.replaceChildren(
      !isNew && h('button', { class: 'btn danger', type: 'button', onclick: () => remove() }, '删除'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn', type: 'button', onclick: closeSheet }, '取消'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => save() }, isNew ? '添加' : '完成'));
    const askScope = (scopes, run, verb) => {
      const labels = { one: '仅此次', future: '此次及以后', all: '全部' };
      actions.replaceChildren(h('div', { class: 'ed-scope' },
        h('div', { class: 'ed-scope-title' }, `这是重复日程，要${verb}哪些？`),
        h('div', { class: 'ed-scope-btns' },
          scopes.map((sc) => h('button', {
            class: `btn${verb === '删除' ? ' danger-solid' : sc === 'all' ? ' primary' : ''}`,
            type: 'button',
            onclick: () => run(sc),
          }, labels[sc])),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn plain', type: 'button', onclick: showActions }, '返回'))));
      actions.scrollIntoView({ block: 'nearest' });
    };
    const noDates = () => {
      summary.hidden = false;
      summary.classList.add('warn');
      summary.textContent = '截止日期之前没有符合规则的日子';
      showActions();
    };

    const save = (scope) => {
      startField.commit();
      endField.commit();
      if (startField.classList.contains('invalid') || endField.classList.contains('invalid')) return;
      if (rep.freq !== 'none' && untilField.classList.contains('invalid')) return;
      draft.title = title.value.trim() || '新日程';
      draft.note = note.value.trim();
      if (!draft.start) draft.end = '';
      if (draft.end && S.toMin(draft.end) <= S.toMin(draft.start)) draft.end = '';
      if (draft.start) draft.seg = segs[S.segmentIndexForTime(S.toMin(draft.start), segs)].id;
      const fields = { title: draft.title, seg: draft.seg, start: draft.start, end: draft.end, color: draft.color, note: draft.note };
      const rule = ruleFromForm();
      let target = key;
      let message = null;

      if (inSeries) {
        const ruleChanged = !sameRule(rule, origRule);
        if (!scope) {
          if (key !== origKey && !ruleChanged) scope = 'one';
          else return askScope(ruleChanged ? ['future', 'all'] : ['one', 'future', 'all'], save, '修改');
        }
        const occ = seriesOccurrences(draft.series);
        if (scope === 'one') {
          removeEvent(origKey, draft.id);
          putEvent(key, { ...draft, ...fields });
        } else {
          const fromKey = scope === 'all' ? occ[0].key : origKey;
          const startKey = scope === 'all' && key === origKey ? fromKey : key;
          if (rule && !S.expandRepeat(startKey, rule).length) return noDates();
          const affected = occ.filter((o) => o.key >= fromKey);
          const doneByKey = Object.fromEntries(affected.map((o) => [o.key, o.ev.done]));
          affected.forEach((o) => removeEvent(o.key, o.ev.id));
          if (scope === 'future') truncateSeries(occ, fromKey);
          if (!rule) {
            putEvent(key, { ...fields, id: draft.id, done: draft.done, created: draft.created });
          } else {
            const res = addSeries(startKey, rule, fields, { series: scope === 'all' ? draft.series : null, doneByKey });
            target = res.dates.includes(key) ? key : res.dates[0];
            message = `已更新 ${res.dates.length} 次：${S.describeRepeat(res.rule)}，至 ${shortDate(res.dates[res.dates.length - 1])}`;
          }
        }
      } else if (rule) {
        if (!S.expandRepeat(key, rule).length) return noDates();
        if (!isNew) removeEvent(origKey, draft.id);
        const res = addSeries(key, rule, fields, { doneByKey: isNew ? null : { [key]: draft.done } });
        state.flashId = res.ids[0];
        target = res.dates[0];
        message = `已添加 ${res.dates.length} 次：${S.describeRepeat(res.rule)}，至 ${shortDate(res.dates[res.dates.length - 1])}`;
      } else {
        if (!isNew) removeEvent(origKey, draft.id);
        putEvent(key, draft);
        state.flashId = isNew ? draft.id : null;
      }

      state.lastColor = draft.color;
      persistWidgetPrefs();
      persist();
      closeSheet();
      if (target !== state.selected) selectDate(target);
      else render();
      if (message) toast(message);
    };

    const remove = (scope) => {
      if (inSeries && !scope) return askScope(['one', 'future', 'all'], remove, '删除');
      const snapshot = JSON.stringify(state.events);
      let count = 1;
      if (inSeries && scope !== 'one') {
        const occ = seriesOccurrences(draft.series);
        const fromKey = scope === 'all' ? occ[0].key : origKey;
        const doomed = occ.filter((o) => o.key >= fromKey);
        doomed.forEach((o) => removeEvent(o.key, o.ev.id));
        if (scope === 'future') truncateSeries(occ, fromKey);
        count = doomed.length;
      } else {
        removeEvent(origKey, draft.id);
      }
      persist();
      closeSheet();
      render();
      toast(count > 1 ? `已删除 ${count} 次“${ev.title}”` : `已删除“${ev.title}”`, '撤销', () => {
        state.events = JSON.parse(snapshot);
        persist();
        render();
      });
    };

    const onEnter = (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && (e.target !== note || e.ctrlKey) && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        if (e.target === untilField) untilField.dispatchEvent(new Event('change'));
        save();
      }
    };

    paintDate();
    paintRepeat();
    showActions();

    const sheet = h('div', { class: 'sheet editor', onkeydown: onEnter },
      title,
      h('div', { class: 'ed-stack' },
        h('div', { class: 'ed-row' },
          dateRowLabel,
          h('div', { class: 'ed-date' },
            navButton(-1, () => shiftDate(-1), '前一天'),
            dateLabel,
            navButton(1, () => shiftDate(1), '后一天'))),
        h('div', { class: 'ed-row' }, h('span', { class: 'ed-label' }, '时段'), segControl),
        h('div', { class: 'ed-row' },
          h('span', { class: 'ed-label' }, '时间'),
          h('div', { class: 'ed-time' }, startField, h('span', { class: 'dash' }, '–'), endField)),
        h('div', { class: 'ed-row' }, h('span', { class: 'ed-label' }, '重复'), repeatControl),
        weekRow,
        untilRow,
        summary,
        h('div', { class: 'ed-row' }, h('span', { class: 'ed-label' }, '颜色'), swatches),
        note),
      actions);

    openSheet('editor', sheet);
    setTimeout(() => {
      title.focus();
      title.select();
    }, 60);
  }

  // ---------- settings ----------

  function updateSettings(patch) {
    return desk.setSettings(patch);
  }

  const SETTINGS_PAGES = {
    appearance: { title: '外观', build: appearanceOptions },
    compact: { title: '折叠视图', build: compactOptions },
    segments: { title: '时间段', build: segmentOptions },
    reminders: { title: '日程提醒', build: reminderOptions },
    window: { title: '窗口与启动', build: windowOptions },
    data: { title: '数据与应用', build: dataOptions },
  };

  function openSettings() {
    const previous = state.sheet === 'settings' ? state.settingsPage : null;
    state.settingsPage = 'home';
    openSheet('settings', settingsHome());
    const target = sheetLayer.querySelector(`[data-page="${previous}"]`) || sheetLayer.querySelector('h2');
    target.focus();
  }

  function openSettingsPage(page, source) {
    state.settingsPage = page;
    openSheet('settings', settingsPage(page, source), openSettings);
    sheetLayer.querySelector('h2').focus({ preventScroll: true });
  }

  function settingsDone() {
    return h('button', { class: 'btn primary', onclick: closeSheet }, '完成');
  }

  function settingsHome() {
    const s = state.settings;
    const summary = {
      appearance: `${s.theme === 'dark' ? '深色' : '浅色'} · 不透明度 ${Math.round(s.opacity * 100)}%`,
      compact: `${rangeLabel(s.compactDays)} · 最多 ${s.compactEventLimit} 项`,
      segments: `${s.segments.length} 个时段`,
      reminders: !s.notify ? '已关闭' : s.notifyLead ? `提前 ${s.notifyLead} 分钟` : '准时提醒',
      window: { desktop: '嵌入桌面', normal: '普通窗口', top: '始终置顶' }[s.layer],
      data: storageSummary(s),
    };
    const entry = (id) => h('button', {
      class: 'settings-entry', 'data-page': id, onclick: () => openSettingsPage(id),
    }, icon(id, 'settings-icon'),
    h('span', { class: 'entry-title' }, SETTINGS_PAGES[id].title),
    h('span', { class: 'entry-value' }, summary[id]), icon('right', 'entry-arrow'));
    const group = (...ids) => h('div', { class: 'st-group entry-group' }, ids.map(entry));
    return h('div', { class: 'sheet settings settings-home' },
      h('div', { class: 'st-head' }, h('h2', { tabindex: -1 }, '设置'), settingsDone()),
      h('div', { class: 'settings-body' },
        group('appearance', 'compact', 'segments'),
        group('reminders', 'window', 'data'),
        h('div', { class: 'shortcut-tip' }, '快速添加日程',
          h('span', {}, (s.hotkey || 'Alt+Shift+C').split('+').map((key) => h('kbd', {}, key))))));
  }

  function settingsPage(page, source) {
    const { title, build } = SETTINGS_PAGES[page];
    const { body, action } = build(source);
    return h('div', { class: `sheet settings settings-page${page === 'compact' ? ' compact-options' : ''}` },
      h('div', { class: 'st-head' },
        h('button', { class: 'settings-back', 'aria-label': '返回设置', onclick: openSettings }, icon('left'), '设置'),
        h('h2', { tabindex: -1 }, title), action || settingsDone()),
      h('div', { class: 'settings-body' }, body));
  }

  function settingRow(label, control, hint) {
    if (control.matches('.switch, .segmented, select')) control.setAttribute('aria-label', label);
    return h('div', { class: 'st-row' }, h('span', { class: 'st-label' }, label, hint && h('span', { class: 'st-hint' }, hint)), control);
  }

  function rangeLabel(days) {
    return days === 0 ? '不限天数' : days === 1 ? '仅今天' : `未来 ${days} 天`;
  }

  function compactOptions(source = state.settings) {
    const s = state.settings;
    const keys = ['compactEventLimit', 'compactDays', 'compactShowTodos', 'compactTodoRows', 'compactShowDdl'];
    const draft = Object.fromEntries(keys.map((k) => [k, source[k]]));
    const preview = h('div', { class: 'compact-preview' });
    const rangeHint = h('span');
    const choose = (key, label, options) => h('select', {
      class: 'field', name: key, 'aria-label': label,
      onchange: (e) => { draft[key] = Number(e.target.value); paint(); },
    }, options.map(([value, text]) => h('option', { value, selected: draft[key] === value }, text)));
    const visibility = (key, label, enabled) => {
      const control = toggle(enabled && draft[key], (v) => { draft[key] = v; paint(); });
      control.disabled = !enabled;
      return settingRow(label, control, enabled ? '' : '已在外观设置中关闭');
    };
    const limit = choose('compactEventLimit', '日程上限',
      Array.from({ length: 10 }, (_, i) => [i + 1, `${i + 1} 项`]));
    const days = h('input', {
      class: 'field', type: 'number', min: 1, max: 365, step: 1, value: draft.compactDays || '',
      placeholder: '不限', 'aria-label': '日程天数', title: '1–365 天，留空不限',
      oninput: () => {
        if (days.validity.valid) draft.compactDays = days.valueAsNumber || 0;
        paint();
      },
    });
    const presets = segmented([[1, '今天'], [3, '3 天'], [7, '7 天'], [30, '30 天'], [0, '不限']], draft.compactDays, (value) => {
      draft.compactDays = value;
      days.value = value || '';
      paint();
    }, 'range-presets');
    const todoRows = settingRow('待办明细', choose('compactTodoRows', '待办明细', [
      [-1, '填补日程空位'], [0, '只显示数量'],
      ...Array.from({ length: 5 }, (_, i) => [i + 1, `另列 ${i + 1} 项`]),
    ]));
    const save = h('button', {
      class: 'btn primary', onclick: async () => {
        if (!days.reportValidity()) return;
        save.disabled = true;
        await updateSettings(draft);
        if (save.isConnected) openSettings();
      },
    }, '保存');
    function paint() {
      const valid = days.validity.valid;
      save.disabled = !valid;
      days.classList.toggle('invalid', !valid);
      rangeHint.textContent = valid ? rangeLabel(draft.compactDays) + (draft.compactDays > 1 ? '（含今天）' : '') : '请填 1–365 的整数，或留空';
      presets.set(valid ? draft.compactDays : null);
      todoRows.hidden = !s.showTodos || !draft.compactShowTodos;
      preview.replaceChildren(...agendaContent({ ...s, ...draft }, new Date(), true));
    }
    paint();
    return { action: save, body: [
      h('div', { class: 'st-group' },
        settingRow('日程上限', limit, '按时间顺序显示'),
        settingRow('日程范围', h('label', { class: 'range-days' }, days, '天'), rangeHint),
        presets),
      h('div', { class: 'st-group' },
        visibility('compactShowTodos', '显示待办', s.showTodos), todoRows,
        visibility('compactShowDdl', '显示最近的会议截稿', s.showDdl)),
      h('div', { class: 'st-group-title preview-title' }, '预览',
        h('button', { class: 'btn plain', onclick: () => openSettingsPage('compact', S.DEFAULTS) }, '恢复默认')),
      preview,
    ] };
  }

  function appearanceOptions() {
    const s = state.settings;

    const opacityVal = h('span', { class: 'val' }, `${Math.round(s.opacity * 100)}%`);
    const slider = h('input', { class: 'slider', type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(s.opacity * 100)), 'aria-label': '背景不透明度' });
    const paintSlider = () => {
      slider.style.setProperty('--val', `${slider.value}%`);
      opacityVal.textContent = `${slider.value}%`;
    };
    paintSlider();
    slider.addEventListener('input', () => {
      paintSlider();
      // live preview without waiting for the round-trip
      document.documentElement.style.setProperty('--panel-a', String(slider.value / 100));
      updateSettings({ opacity: slider.value / 100 });
    });

    const themePicker = h('div', { class: 'theme-picker', role: 'group', 'aria-label': '主题颜色' });
    for (const [value, name] of [['dark', '深色'], ['light', '浅色']]) {
      const sample = h('span', { class: 'theme-sample', 'aria-hidden': true });
      themePicker.append(h('button', {
        class: `theme-option ${value}`, 'aria-pressed': String(value === s.theme),
        onclick: (e) => {
          for (const button of themePicker.children) button.setAttribute('aria-pressed', String(button === e.currentTarget));
          updateSettings({ theme: value });
        },
      }, sample, h('span', { class: 'theme-label' }, name, icon('check'))));
    }
    function paintWeek(start) {
      const currentDay = S.parseKey(state.today).getDay();
      const first = S.addDays(state.today, -((currentDay - start + 7) % 7));
      for (const sample of themePicker.querySelectorAll('.theme-sample')) {
        sample.replaceChildren();
        for (let i = 0; i < 7; i++) sample.append(h('span', {}, WD_SHORT[(i + start) % 7]));
        for (let i = 0; i < 7; i++) {
          const key = S.addDays(first, i);
          sample.append(h('b', { class: key === state.today ? 'current' : '' }, S.parseKey(key).getDate()));
        }
      }
    }
    paintWeek(s.weekStart);

    const visibility = (label, key) => settingRow(label, toggle(s[key], (v) => updateSettings({ [key]: v })));
    return { body: [
      h('div', { class: 'st-group-title' }, '主题颜色'),
      themePicker,
      h('div', { class: 'st-group' },
        h('div', { class: 'opacity-row' }, h('div', {}, '背景不透明度', opacityVal), slider)),
      h('div', { class: 'st-group-title' }, '日历'),
      h('div', { class: 'st-group' },
        settingRow('每周开始于', segmented([[1, '周一'], [0, '周日']], s.weekStart, (v) => {
          paintWeek(v);
          updateSettings({ weekStart: v });
        })),
        visibility('显示农历和节日', 'showLunar')),
      h('div', { class: 'st-group-title' }, '内容'),
      h('div', { class: 'st-group' },
        visibility('显示待办清单', 'showTodos'),
        visibility('显示会议截稿', 'showDdl')),
    ] };
  }

  function windowOptions() {
    const s = state.settings;
    return { body: [
      h('div', { class: 'st-group-title' }, '窗口层级'),
      segmented([['desktop', '嵌入桌面'], ['normal', '普通窗口'], ['top', '始终置顶']], s.layer, (v) => updateSettings({ layer: v })),
      h('p', { class: 'st-foot' }, '嵌入桌面后，日历会留在其他窗口下方。按 Win + D 显示桌面时仍然可见。'),
      h('div', { class: 'st-group' },
        settingRow('锁定位置和大小', toggle(s.locked, (v) => updateSettings({ locked: v }))),
        settingRow('开机自动启动', toggle(s.autostart, (v) => updateSettings({ autostart: v })))),
      h('p', { class: 'st-foot' }, '拖动顶部日期可移动日历，拖动右下角可调整大小。展开和折叠时的位置与大小会分别保存。'),
    ] };
  }

  function reminderOptions() {
    const s = state.settings;
    const lead = segmented([[0, '准时'], [5, '5 分钟'], [10, '10 分钟'], [15, '15 分钟']], s.notifyLead, (v) => updateSettings({ notifyLead: v }));
    const enable = (on) => {
      for (const button of lead.children) button.disabled = !on;
      lead.classList.toggle('disabled', !on);
    };
    enable(s.notify);
    return { body: [
      h('div', { class: 'st-group' },
        settingRow('开启日程提醒', toggle(s.notify, (v) => {
          enable(v);
          updateSettings({ notify: v });
        }))),
      h('div', { class: 'st-group-title' }, '提前提醒'),
      lead,
      h('p', { class: 'st-foot' }, '只有设置了开始时间的日程才会发送 Windows 通知。已完成的日程不再提醒。'),
    ] };
  }

  function storageSummary({ dataDir, defaultDataDir }) {
    if (!dataDir) return '浏览器本地存储';
    const label = dataDir === defaultDataDir ? '默认位置' : '自定义位置';
    return /^[a-z]:/i.test(dataDir) ? `${label} · ${dataDir[0].toUpperCase()} 盘` : label;
  }

  function dataOptions() {
    const { dataDir, defaultDataDir } = state.settings;
    const path = h('div', { id: 'data-dir-path', tabindex: 0, dir: 'ltr', 'aria-label': '当前数据存储位置' });
    const status = h('p', { class: 'st-foot', id: 'data-dir-status', role: 'status' });
    const open = h('button', { class: 'btn plain', id: 'open-data-dir', disabled: !dataDir, onclick: () => desk.openDataDir() }, '打开文件夹');
    const change = h('button', { class: 'btn primary', id: 'change-data-dir', disabled: !dataDir, onclick: () => move(false) }, '更改位置');
    const reset = h('button', { class: 'btn plain', id: 'reset-data-dir', title: defaultDataDir, onclick: () => move(true) }, '恢复默认');
    const quit = h('button', { class: 'btn danger', onclick: () => desk.quit() }, '退出应用');
    const controls = [open, change, reset, quit];

    function showPath(value) {
      path.textContent = value || '浏览器本地存储';
      reset.hidden = !defaultDataDir || value === defaultDataDir;
    }
    async function move(useDefault) {
      if (change.disabled) return;
      controls.forEach((button) => { button.disabled = true; });
      status.classList.remove('error');
      status.textContent = '正在更改存储位置…';
      try {
        const result = await desk.changeDataDir(useDefault, widgetPrefs());
        if (result.status === 'ok') showPath(result.path || state.settings.dataDir);
        status.classList.toggle('error', result.status === 'error');
        status.textContent = result.message || ({
          ok: '迁移完成，新数据将保存到上方文件夹。',
          cancelled: '已取消，存储位置未变。',
          unchanged: '当前已使用这个文件夹。',
          error: '无法更改存储位置，请检查文件夹权限和剩余空间。',
        })[result.status];
      } catch {
        status.classList.add('error');
        status.textContent = '无法确认迁移结果，请重新打开设置核对存储位置。';
      } finally {
        controls.forEach((button) => { button.disabled = false; });
      }
    }
    showPath(dataDir);
    return { body: [
      h('div', { class: 'st-group-title data-dir-heading' }, '数据存储位置', reset),
      h('div', { class: 'st-group' },
        path, h('div', { class: 'st-row data-dir-actions' }, open, change)),
      status,
      h('p', { class: 'st-foot' }, dataDir
        ? '选择一个空文件夹，确认后将迁移日程、待办、设置和备份。应用缓存会从下次启动起写入新位置。'
        : '请在桌面应用中更改数据存储位置。'),
      h('div', { class: 'st-group' }, settingRow('桌面日历', quit)),
      h('p', { class: 'st-foot' }, '退出后将停止提醒。只想暂时隐藏日历，可在托盘菜单里选择“隐藏日历”。'),
    ] };
  }

  function segmentOptions() {
    const segList = h('div');
    const segHint = h('p', { class: 'st-foot' }, '时间段之间可以留空，空档里的日程归入下一个时间段。改动边界时，相邻时间段会跟着调整。');
    // Apply a start/end change; a neighbour that would overlap gives way. Returns null if the result is invalid.
    const withBoundary = (segs, seg, patch) => {
      const sorted = S.sortedSegments(segs.map((g) => ({ ...g, ...(g === seg ? patch : {}) })));
      const i = sorted.findIndex((g) => g.id === seg.id);
      const prev = sorted[i - 1];
      const next = sorted[i + 1];
      if (prev && S.toMin(prev.end) > S.toMin(sorted[i].start)) prev.end = sorted[i].start;
      if (next && S.toMin(next.start) < S.toMin(sorted[i].end)) next.start = sorted[i].end;
      const ok = sorted.every((g, k) => S.toMin(g.end) > S.toMin(g.start) && (k === 0 || S.toMin(sorted[k - 1].end) <= S.toMin(g.start)));
      return ok ? sorted : null;
    };
    const renderSegRows = () => {
      const segs = segments();
      segList.replaceChildren(...segs.map((seg) => {
        const name = h('input', { class: 'field name', value: seg.name, maxlength: '12', spellcheck: 'false' });
        name.addEventListener('change', () => commitSegments(segs.map((g) => (g === seg ? { ...g, name: name.value.trim() || g.name } : g))));
        const edge = (field, prop) => (v) => {
          if (!v || v === seg[prop]) return;
          const list = withBoundary(segs, seg, { [prop]: v });
          field().classList.toggle('invalid', !list);
          field().title = list ? '' : '结束要晚于开始，且不能把相邻时间段挤没';
          if (list) commitSegments(list);
        };
        const start = timeField(seg.start, '开始', edge(() => start, 'start'), () => S.toMin(seg.start));
        const end = timeField(seg.end, '结束', edge(() => end, 'end'), () => S.toMin(seg.end), true);
        start.classList.add('start');
        end.classList.add('start');
        return h('div', { class: 'st-row st-seg-row' },
          name,
          start,
          h('span', { class: 'dash' }, '–'),
          end,
          h('button', {
            class: 'remove-btn',
            title: '删除这个时间段',
            disabled: segs.length <= 1,
            onclick: () => segs.length > 1 && commitSegments(segs.filter((g) => g !== seg)),
          }, icon('close')));
      }));
    };
    const commitSegments = (list) => {
      updateSettings({ segments: list }).then(() => renderSegRows());
    };
    renderSegRows();

    // New segments go into the first free gap of the day (preferring daytime).
    const addSegment = () => {
      const segs = segments();
      const gaps = [];
      let prevEnd = 0;
      for (const g of segs) {
        if (S.toMin(g.start) - prevEnd >= 15) gaps.push([prevEnd, S.toMin(g.start)]);
        prevEnd = S.toMin(g.end);
      }
      if (1440 - prevEnd >= 15) gaps.push([prevEnd, 1440]);
      const gap = gaps.find(([a]) => a >= 360) || gaps[0];
      if (!gap) {
        segHint.textContent = '一天已经排满，先缩短某个时间段再添加。';
        return;
      }
      commitSegments([...segs, { id: S.uid(), name: '新时段', start: S.fromMin(gap[0]), end: S.formatMin(gap[1]) }]);
    };

    return { body: [
      h('div', { class: 'st-group' }, segList),
      h('div', { class: 'st-actions' },
        h('button', { class: 'btn plain', onclick: addSegment }, '+ 添加时间段'),
        h('button', { class: 'btn plain', onclick: () => commitSegments(S.DEFAULT_SEGMENTS) }, '恢复默认')),
      segHint,
    ] };
  }

  // ---------- appearance ----------

  function applyAppearance() {
    const s = state.settings;
    panel.classList.toggle('folded', s.collapsed);
    document.body.classList.toggle('light', s.theme === 'light');
    document.body.classList.toggle('dark', s.theme !== 'light');
    document.body.classList.toggle('locked', s.locked);
    const root = document.documentElement.style;
    root.setProperty('--panel-a', String(s.opacity));
    root.setProperty('--edge-a', String(s.opacity > 0 ? Math.min(0.2, 0.06 + s.opacity * 0.2) : 0));
    root.setProperty('--edge-hover-a', String(Math.max(0.18, Math.min(0.26, 0.1 + s.opacity * 0.2))));
  }

  // ---------- resize grip ----------

  const grip = $('#grip');
  grip.addEventListener('pointerdown', async (e) => {
    if (state.settings.locked || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const mode = state.settings.collapsed;
    const b = await desk.getBounds();
    if (!b || !grip.hasPointerCapture(e.pointerId)) return;
    let raf = 0;
    const resize = (ev) => {
      if (mode === state.settings.collapsed) desk.resize(b.width + ev.screenX - e.screenX, b.height + ev.screenY - e.screenY);
    };
    const move = (ev) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => resize(ev));
    };
    const up = (ev) => {
      cancelAnimationFrame(raf);
      if (ev.type === 'pointerup') resize(ev);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('lostpointercapture', up);
      desk.resizeEnd();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('lostpointercapture', up);
  });

  // ---------- clock ----------

  function tick() {
    // don't rebuild the list under someone typing a to-do; catch up on the next tick
    if (segRoot.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const key = S.dateKey(new Date());
    if (key !== state.today) {
      const followToday = state.selected === state.today;
      state.today = key;
      if (followToday) {
        state.selected = key;
        state.view = monthOf(key);
      }
      render();
      if (state.sheet === 'ddl') setDdlFilter({});
      return;
    }
    const minute = nowMinutes();
    if (minute !== state.lastMinute && !state.dragging) {
      state.lastMinute = minute;
      state.flashId = null;
      render();
      if (state.sheet === 'ddl') setDdlFilter({});
    }
  }

  // ---------- boot ----------

  async function init() {
    const [settings, events, todos, ddl] = await Promise.all([desk.getSettings(), desk.getEvents(), desk.getTodos(), desk.getDdl()]);
    state.settings = settings;
    if (settings.widgetPrefs) {
      const prefs = settings.widgetPrefs;
      state.lastColor = S.COLORS[prefs.lastColor] ? prefs.lastColor : 'blue';
      state.todoCollapsed = !!prefs.todoCollapsed;
      state.ddlFilter = { ...state.ddlFilter, ...prefs.ddlFilter };
    }
    state.events = events || {};
    state.todos = S.sanitizeTodos(todos);
    state.ddl = ddl || state.ddl;
    state.lastMinute = nowMinutes();
    applyAppearance();
    render();
    requestAnimationFrame(scrollToCurrent);

    $('#btn-settings').addEventListener('click', () => (state.sheet === 'settings' ? closeSheet() : openSettings()));

    desk.on('settings:changed', (next) => {
      const prev = state.settings;
      if (next.collapsed && !prev.collapsed) {
        if (segRoot.contains(document.activeElement)) document.activeElement.blur();
        if (state.sheet === 'settings') closeSheet();
        toastEl.hidden = true;
      }
      state.settings = next;
      applyAppearance();
      render();
      // Tray changes shouldn't navigate away from a subpage or reset a draft.
      const syncWindow = state.settingsPage === 'window' &&
        ['layer', 'locked', 'autostart'].some((k) => next[k] !== prev[k]);
      if (state.sheet === 'settings' && (state.settingsPage === 'home' || syncWindow)) {
        const scroll = sheetLayer.querySelector('.settings-body').scrollTop;
        const page = state.settingsPage;
        sheetLayer.replaceChildren(page === 'home' ? settingsHome() : settingsPage(page));
        sheetLayer.querySelector('.settings-body').scrollTop = scroll;
      }
    });
    desk.on('open-settings', openSettings);
    desk.on('ddl:changed', (data) => {
      state.ddl = data;
      if (state.settings.collapsed) renderCompact();
      else renderHeader();
      if (state.sheet === 'ddl') setDdlFilter({});
    });
    desk.on('goto-today', gotoToday);
    desk.on('goto-date', selectDate);
    desk.on('quick-add', () => {
      closeSheet();
      setTimeout(() => quickInput.focus(), 50);
    });

    setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
  }

  // Lets the UI run in a normal browser for design work (no Electron APIs).
  function createMockBridge() {
    document.documentElement.classList.add('preview');
    const listeners = {};
    const emit = (ch, ...a) => (listeners[ch] || []).forEach((fn) => fn(...a));
    let settings = S.sanitizeSettings(readLocal('desk.settings', {}));
    const demo = () => {
      const k = S.dateKey(new Date());
      const t = Date.now();
      return {
        [k]: [
          { id: 'a', title: '晨跑 5 公里', seg: 'morning', start: '06:30', end: '07:10', color: 'green', note: '滨江步道', done: true, created: t },
          { id: 'b', title: '产品周会', seg: 'forenoon', start: '09:30', end: '10:30', color: 'blue', note: '3 楼会议室', done: false, created: t },
          { id: 'c', title: '回复客户邮件', seg: 'forenoon', start: '', end: '', color: 'orange', note: '', done: false, created: t + 1 },
          { id: 'd', title: '和小林吃午饭', seg: 'noon', start: '12:10', end: '', color: 'yellow', note: '', done: false, created: t },
          { id: 'e', title: '设计评审', seg: 'afternoon', start: '15:00', end: '16:30', color: 'purple', note: '带上新版原型', done: false, created: t },
          { id: 'f', title: '健身房', seg: 'evening', start: '19:30', end: '', color: 'red', note: '', done: false, created: t },
        ],
        [S.addDays(k, 2)]: [{ id: 'g', title: '牙医复诊', seg: 'forenoon', start: '10:00', end: '', color: 'brown', note: '', done: false, created: t }],
      };
    };
    return {
      getSettings: async () => ({ ...settings, autostart: false, hotkey: 'Alt+Shift+C' }),
      setSettings: async (patch) => {
        const { autostart, ...rest } = patch;
        settings = S.sanitizeSettings({ ...settings, ...rest });
        writeLocal('desk.settings', settings);
        const pub = { ...settings, autostart: false, hotkey: 'Alt+Shift+C' };
        emit('settings:changed', pub);
        return pub;
      },
      getEvents: async () => readLocal('desk.events', null) || demo(),
      setEvents: async (ev) => writeLocal('desk.events', ev),
      getTodos: async () =>
        readLocal('desk.todos', null) || [
          { id: 't1', title: '交报销单', done: false, created: Date.now() - 3 * 864e5, doneAt: 0 },
          { id: 't2', title: '回复王总的邮件', done: false, created: Date.now(), doneAt: 0 },
          { id: 't3', title: '订周五的机票', done: true, created: Date.now() - 864e5, doneAt: Date.now() },
        ],
      setTodos: async (list) => writeLocal('desk.todos', list),
      getDdl: async () => {
        try {
          const res = await fetch('../assets/ddl-snapshot.json');
          return await res.json();
        } catch {
          return { year: 2027, items: [], fetchedAt: 0, source: '' };
        }
      },
      refreshDdl: async () => ({ ok: false, data: state.ddl }),
      openUrl: (url) => window.open(url, '_blank', 'noopener'),
      getBounds: async () => ({ width: panel.offsetWidth, height: panel.offsetHeight }),
      resize: () => {},
      resizeEnd: () => {},
      openDataDir: () => {},
      changeDataDir: async () => ({ status: 'error', message: '请在桌面应用中更改数据存储位置。' }),
      quit: () => {},
      on: (ch, fn) => (listeners[ch] ||= []).push(fn),
    };
  }

  init();
})();
