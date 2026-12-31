// Shared between the main process (require) and the renderer (<script>).
(function (root) {
  'use strict';

  // Each segment has its own end, so there can be gaps between them (17:30–18:30 here).
  const DEFAULT_SEGMENTS = [
    { id: 'morning', name: '早晨', start: '06:00', end: '09:00' },
    { id: 'forenoon', name: '上午', start: '09:00', end: '11:30' },
    { id: 'noon', name: '中午', start: '11:30', end: '13:40' },
    { id: 'afternoon', name: '下午', start: '13:40', end: '17:30' },
    { id: 'evening', name: '晚上', start: '18:30', end: '24:00' },
  ];
  // Pre-1.1 defaults (start only); settings still holding exactly these get the new defaults.
  const LEGACY_DEFAULT_STARTS = '早晨06:00|上午09:00|中午12:00|下午14:00|晚上18:00';

  const DEFAULTS = {
    bounds: null,
    compactBounds: null,
    collapsed: false,
    compactEventLimit: 3,
    compactDays: 0, // 0 = no date limit
    compactShowTodos: true,
    compactTodoRows: -1, // -1 fills empty slots, 0 shows counts only, 1–5 adds dedicated rows
    compactShowDdl: true,
    layer: 'desktop', // desktop | normal | top
    locked: false,
    theme: 'dark', // dark: 白字（适合深色壁纸） | light: 黑字（适合浅色壁纸）
    opacity: 0.22,
    showLunar: true,
    showTodos: true,
    showDdl: true,
    weekStart: 1,
    notify: true,
    notifyLead: 5,
    todoRemindAt: '10:00', // to-dos due at end of day (no clock time) are announced at this time that day
    segments: DEFAULT_SEGMENTS,
  };

  // [light, dark] — macOS system colors
  const COLORS = {
    red: ['#FF3B30', '#FF453A'],
    orange: ['#FF9500', '#FF9F0A'],
    yellow: ['#FFCC00', '#FFD60A'],
    green: ['#34C759', '#30D158'],
    blue: ['#007AFF', '#0A84FF'],
    purple: ['#AF52DE', '#BF5AF2'],
    brown: ['#A2845E', '#AC8E68'],
  };
  const COLOR_NAMES = { red: '红色', orange: '橙色', yellow: '黄色', green: '绿色', blue: '蓝色', purple: '紫色', brown: '棕色' };

  const pad = (n) => String(n).padStart(2, '0');

  function dateKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(key, n) {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  function toMin(t) {
    if (!t) return null;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  }
  function fromMin(x) {
    x = Math.max(0, Math.min(23 * 60 + 59, Math.round(x)));
    return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
  }

  // Minutes → "HH:MM", with 1440 shown as "24:00" (only meaningful as a segment end).
  function formatMin(x) {
    return x >= 1440 ? '24:00' : fromMin(x);
  }

  // Accepts "9", "930", "0930", "9:30", "9：30", "9点", "9点半", "9点15分"; returns "HH:MM", "" for empty, null if invalid.
  // With allow24, "24" / "24:00" is accepted (end of day).
  function normalizeTime(str, allow24) {
    const s = String(str || '').trim();
    if (!s) return '';
    let h, m, r;
    if ((r = /^(\d{1,2})[:：.](\d{1,2})$/.exec(s))) [h, m] = [+r[1], +r[2]];
    else if ((r = /^(\d{1,2})$/.exec(s))) [h, m] = [+r[1], 0];
    else if ((r = /^(\d{1,2})(\d{2})$/.exec(s))) [h, m] = [+r[1], +r[2]];
    else if ((r = /^(\d{1,2})\s*[点时](?:\s*(半)|\s*(\d{1,2})\s*分?)?$/.exec(s))) [h, m] = [+r[1], r[2] ? 30 : r[3] ? +r[3] : 0];
    else return null;
    if (allow24 && h === 24 && m === 0) return '24:00';
    if (h > 23 || m > 59) return null;
    return `${pad(h)}:${pad(m)}`;
  }

  function sortedSegments(segs) {
    return [...segs].sort((a, b) => toMin(a.start) - toMin(b.start));
  }
  function segmentRange(segs, i) {
    const s = segs[i];
    const fallback = i + 1 < segs.length ? toMin(segs[i + 1].start) : 24 * 60;
    return { start: toMin(s.start), end: s.end ? toMin(s.end) : fallback };
  }
  // The segment containing the time; a time in a gap between segments (or before the first)
  // belongs to the next segment, a time after the last one to the last.
  function segmentIndexForTime(min, segs) {
    for (let i = 0; i < segs.length; i++) {
      const r = segmentRange(segs, i);
      if (min >= r.start && min < r.end) return i;
    }
    for (let i = 0; i < segs.length; i++) if (segmentRange(segs, i).start > min) return i;
    return segs.length - 1;
  }
  function segmentIndexFor(ev, segs) {
    if (ev.start) return segmentIndexForTime(toMin(ev.start), segs);
    const i = segs.findIndex((s) => s.id === ev.seg);
    return i >= 0 ? i : 0;
  }
  function compareEvents(a, b) {
    if (a.start && b.start) return toMin(a.start) - toMin(b.start) || (a.created || 0) - (b.created || 0);
    if (a.start) return -1;
    if (b.start) return 1;
    return (a.created || 0) - (b.created || 0);
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ---- quick-add parsing: "明天 下午3点半-5点 开会" ----
  const DAY_WORDS = { 前天: -2, 昨天: -1, 今天: 0, 明天: 1, 后天: 2, 大后天: 3 };
  const PERIOD_TIMES = { 凌晨: 180, 早上: 420, 早晨: 420, 上午: 600, 中午: 750, 下午: 900, 傍晚: 1080, 晚上: 1200, 今晚: 1200 };
  const PERIOD_RE = /^(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|今晚)\s*/;

  function takeTime(str, period) {
    const m = /^(\d{1,2})(?:[:：](\d{1,2})|\s*[点时](?:\s*(半|一刻|三刻)|\s*(\d{1,2})\s*分?)?)/.exec(str);
    if (!m) return null;
    let h = +m[1];
    const min = m[2] != null ? +m[2] : m[3] === '半' ? 30 : m[3] === '一刻' ? 15 : m[3] === '三刻' ? 45 : m[4] != null ? +m[4] : 0;
    if (period && /下午|傍晚|晚上|今晚/.test(period) && h < 12) h += 12;
    if (period === '中午' && h <= 3) h += 12;
    if (h > 23 || min > 59) return null;
    return { time: fromMin(h * 60 + min), rest: str.slice(m[0].length).replace(/^\s+/, '') };
  }

  function validDate(y, m, d) {
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
  }

  // Leading date: 明天 / 2026-11-20 / 11月5日 / 11/5 / 5号 / 周五 / 下周三 → { key, rest }
  function takeDate(str, todayKey, allowCompact = false) {
    const today = parseKey(todayKey);
    const ty = today.getFullYear();
    const tm = today.getMonth() + 1;
    let m, dt = null;
    if ((m = /^(大后天|前天|昨天|今天|明天|后天)/.exec(str))) {
      dt = parseKey(addDays(todayKey, DAY_WORDS[m[1]]));
    } else if ((m = /^(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})(?!\d)\s*[日号]?/.exec(str))) {
      dt = validDate(+m[1], +m[2], +m[3]);
    } else if ((m = /^(\d{1,2})\s*月\s*(\d{1,2})(?!\d)\s*[日号]?/.exec(str))
      || (m = /^(\d{1,2})[-/.](\d{1,2})(?![\d:：点时.\-/])/.exec(str))
      || (allowCompact && (m = /^(\d{2})(\d{2})(?![\d:：点时.\-/年元%％])/.exec(str)))) {
      // no year given: take whichever of last/this/next year is closest to today
      const cands = [ty - 1, ty, ty + 1].map((y) => validDate(y, +m[1], +m[2])).filter(Boolean);
      dt = cands.sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0] || null;
    } else if ((m = /^(\d{1,2})\s*[日号]/.exec(str))) {
      // day of month only: the next time that day comes round (today included)
      for (let i = 0; i < 3 && !dt; i++) {
        const c = validDate(ty + Math.floor((tm - 1 + i) / 12), ((tm - 1 + i) % 12) + 1, +m[1]);
        if (c && c >= today) dt = c;
      }
    } else if ((m = /^(这个?|本|下下个?|下个?)?\s*(?:周|星期|礼拜)([一二三四五六日天1-7])/.exec(str))) {
      const idx = ({ 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6, 7: 6 })[m[2]] ?? +m[2] - 1; // Monday = 0
      const todayIdx = (today.getDay() + 6) % 7;
      const prefix = (m[1] || '').replace('个', '');
      const offset = prefix === '这' || prefix === '本' ? idx - todayIdx
        : prefix === '下' ? 7 + idx - todayIdx
        : prefix === '下下' ? 14 + idx - todayIdx
        : (idx - todayIdx + 7) % 7; // bare 周五: the coming one, today included
      dt = parseKey(addDays(todayKey, offset));
    }
    if (!dt) return null;
    return { key: dateKey(dt), rest: str.slice(m[0].length).replace(/^\s+/, '') };
  }

  // ---- recurrence ----
  // A repeating event is stored as one ordinary event per occurrence, all sharing a `series` id
  // and a copy of the rule: { freq, days?, interval?, day?, until }.
  const REPEAT_FREQS = ['daily', 'weekdays', 'weekly', 'monthly'];
  const WD_CN = '日一二三四五六';
  const CN_WD = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
  const CN_DIGITS = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

  function cnNum(s) {
    if (/^\d+$/.test(s)) return +s;
    const m = /^([一二两三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(s);
    if (!m || !s || (!m[2] && m[3])) return NaN;
    if (!m[2]) return CN_DIGITS[m[1]];
    return (m[1] ? CN_DIGITS[m[1]] : 1) * 10 + (m[3] ? CN_DIGITS[m[3]] : 0);
  }

  function addMonthsKey(key, n) {
    const d = parseKey(key);
    const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d.getDate(), last));
    return dateKey(target);
  }

  // Fills in defaults relative to the first date; returns null for "no repeat".
  function normalizeRepeat(rep, startKey) {
    if (!rep || !REPEAT_FREQS.includes(rep.freq)) return null;
    const start = parseKey(startKey);
    const out = { freq: rep.freq };
    if (rep.freq === 'weekly') {
      const days = [...new Set((rep.days || []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
      out.days = days.length ? days : [start.getDay()];
      out.interval = rep.interval === 2 ? 2 : 1;
    }
    if (rep.freq === 'monthly') {
      const day = Math.round(Number(rep.day));
      out.day = day >= 1 && day <= 31 ? day : start.getDate();
    }
    const maxKey = addMonthsKey(startKey, 24);
    if (rep.count > 0) out.count = Math.min(500, Math.round(rep.count));
    else out.until = /^\d{4}-\d{2}-\d{2}$/.test(rep.until || '') ? (rep.until > maxKey ? maxKey : rep.until) : addMonthsKey(startKey, 3);
    return out;
  }

  // All occurrence dates from startKey (inclusive) to rep.until, capped at 2 years / 500 occurrences.
  function expandRepeat(startKey, rep) {
    if (!rep) return [startKey];
    const out = [];
    const start = parseKey(startKey);
    const limit = parseKey(addMonthsKey(startKey, 24));
    const until = rep.until ? parseKey(rep.until) : limit;
    const end = until < limit ? until : limit;
    const max = rep.count || 500;
    const monday0 = new Date(start.getFullYear(), start.getMonth(), start.getDate() - ((start.getDay() + 6) % 7));
    for (const d = new Date(start); d <= end && out.length < max; d.setDate(d.getDate() + 1)) {
      const wd = d.getDay();
      let hit = false;
      if (rep.freq === 'daily') hit = true;
      else if (rep.freq === 'weekdays') hit = wd >= 1 && wd <= 5;
      else if (rep.freq === 'weekly') {
        const week = (Math.round((d - monday0) / 864e5) - ((wd + 6) % 7)) / 7;
        hit = rep.days.includes(wd) && week % (rep.interval || 1) === 0;
      } else if (rep.freq === 'monthly') hit = d.getDate() === rep.day;
      if (hit) out.push(dateKey(d));
    }
    return out;
  }

  function describeRepeat(rep) {
    if (!rep) return '';
    if (rep.freq === 'daily') return '每天';
    if (rep.freq === 'weekdays') return '每个工作日';
    if (rep.freq === 'monthly') return `每月${rep.day}号`;
    if (rep.freq === 'weekly') {
      const days = [...rep.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      const prefix = rep.interval === 2 ? '隔周' : '每周';
      if (days.join() === '1,2,3,4,5') return `${prefix}一至周五`;
      return prefix + days.map((d) => WD_CN[d]).join('、');
    }
    return '';
  }

  // Leading recurrence: 每天 / 工作日 / 每周一三五 / 每周二和周四 / 每周一到周五 / 隔周三 / 每月5号
  function takeRepeat(str) {
    let m;
    const done = (rep) => ({ rep, rest: str.slice(m[0].length).replace(/^[\s，,]+/, '') });
    if ((m = /^(?:每天|天天|每日)/.exec(str))) return done({ freq: 'daily' });
    if ((m = /^(?:每个?)?工作日/.exec(str))) return done({ freq: 'weekdays' });
    if ((m = /^每个?月\s*的?\s*(\d{1,2})\s*[号日]/.exec(str))) return done({ freq: 'monthly', day: +m[1] });
    if ((m = /^每个?月/.exec(str))) return done({ freq: 'monthly' });
    const unit = '(?:周|星期|礼拜)';
    const lead = `^(每个?|隔|每隔一|每两)\\s*${unit}\\s*的?\\s*`;
    if ((m = new RegExp(`${lead}${unit}?([一二三四五六日天])\\s*[到至~\\-－—]\\s*${unit}?([一二三四五六日天])`).exec(str))) {
      const a = (CN_WD[m[2]] + 6) % 7;
      const b = (CN_WD[m[3]] + 6) % 7;
      const days = [];
      for (let i = a; i <= (b >= a ? b : b + 7); i++) days.push((i + 1) % 7);
      return done({ freq: 'weekly', days, interval: /隔|两/.test(m[1]) ? 2 : 1 });
    }
    // "每周一次" means once a week, not "every Monday"
    if ((m = new RegExp(`${lead}((?:\\s*${unit}?[一二三四五六日天](?![次个])\\s*[、,，和及与跟]?)*)`).exec(str))) {
      const days = [...m[2].matchAll(/[一二三四五六日天]/g)].map((x) => CN_WD[x[0]]);
      const res = done({ freq: 'weekly', days, interval: /隔|两/.test(m[1]) ? 2 : 1 });
      res.rest = res.rest.replace(/^[一1]次\s*/, '');
      return res;
    }
    return null;
  }

  function untilKey(token, startKey) {
    const start = parseKey(startKey);
    const y = start.getFullYear();
    let m;
    if (/^(?:今年)?年[底末]$/.test(token)) return `${y}-12-31`;
    if (/^(?:本月|这个月)?月[底末]$/.test(token)) return dateKey(new Date(y, start.getMonth() + 1, 0));
    if ((m = /^(?:(\d{4})年)?(\d{1,2})月(?:底|末|份)$/.exec(token))) {
      const mo = +m[2];
      if (mo < 1 || mo > 12) return null;
      const yy = m[1] ? +m[1] : mo < start.getMonth() + 1 ? y + 1 : y;
      return dateKey(new Date(yy, mo, 0));
    }
    const d = takeDate(token, startKey);
    if (!d || d.rest) return null;
    // "到10月1日" in November means next October, not one that has already passed
    if (d.key < startKey && !/\d{4}/.test(token)) {
      const k = parseKey(d.key);
      return dateKey(new Date(k.getFullYear() + 1, k.getMonth(), k.getDate()));
    }
    return d.key;
  }

  // Trailing end of a recurrence: 到12月底 / 直到2027-01-31 / 至年底 / 持续3个月 / 未来两周 / 30天 / 共10次
  function takeUntil(str, startKey) {
    const hits = [...str.matchAll(/直到|截止到?|截至|到|至/g)].reverse();
    for (const h of hits) {
      const token = str.slice(h.index + h[0].length).replace(/\s*(?:为止|结束|截止)$/, '').trim();
      if (!token || /\s/.test(token)) continue;
      const until = untilKey(token, startKey);
      if (until) return { until, rest: str.slice(0, h.index).replace(/(?:一直|[\s，,])+$/, '') };
    }
    let m = /(?:共|一共|总共|重复)\s*(\d+|[一二两三四五六七八九十]+)\s*次$/.exec(str);
    if (m && cnNum(m[1]) > 0) return { count: cnNum(m[1]), rest: str.slice(0, m.index).replace(/[\s，,]+$/, '') };
    m = /(?:持续|连续|共|未来|为期)?\s*(\d+|[一二两三四五六七八九十]+)\s*(个?月|周|个?星期|个?礼拜|天)内?$/.exec(str);
    const n = m ? cnNum(m[1]) : NaN;
    if (n > 0) {
      const until = /月/.test(m[2]) ? addDays(addMonthsKey(startKey, n), -1)
        : m[2] === '天' ? addDays(startKey, n - 1)
        : addDays(startKey, n * 7 - 1);
      return { until, rest: str.slice(0, m.index).replace(/[\s，,]+$/, '') };
    }
    return null;
  }

  // Returns { date, repeat, start, end, segId, title }; date is null when the text names no day,
  // repeat is null or a raw rule (pass it through normalizeRepeat with the first date).
  function parseQuick(text, segments, todayKey = dateKey(new Date())) {
    const segs = sortedSegments(segments);
    let s = text.trim();
    let date = null, repeat = null, period = null, start = '', end = '', segId = null, m;

    const d = takeDate(s.replace(/^从\s*/, ''), todayKey);
    if (d) {
      date = d.key;
      s = d.rest.replace(/^(?:起|开始)[\s，,]*/, '');
    }
    const r = takeRepeat(s);
    if (r) {
      repeat = r.rep;
      s = r.rest;
      const u = takeUntil(s, date || todayKey);
      if (u) {
        if (u.count) repeat.count = u.count;
        else repeat.until = u.until;
        s = u.rest;
      }
    }
    if ((m = PERIOD_RE.exec(s))) {
      period = m[1];
      s = s.slice(m[0].length);
      if (period === '今晚' && date === null) date = todayKey;
    } else {
      for (const seg of segs) {
        if (seg.name && s.startsWith(seg.name) && /^(\s|\d|$)/.test(s.slice(seg.name.length))) {
          segId = seg.id;
          s = s.slice(seg.name.length).trimStart();
          break;
        }
      }
    }

    const t1 = takeTime(s, period);
    if (t1) {
      start = t1.time;
      s = t1.rest;
      if ((m = /^[-~～–—至到]\s*/.exec(s))) {
        let rest = s.slice(m[0].length);
        let p2 = period;
        const pm = PERIOD_RE.exec(rest);
        if (pm) { p2 = pm[1]; rest = rest.slice(pm[0].length); }
        const t2 = takeTime(rest, p2);
        if (t2) {
          s = t2.rest;
          if (toMin(t2.time) > toMin(start)) end = t2.time;
        }
      }
      segId = null;
    } else if (period) {
      const alias = { 早上: '早晨', 今晚: '晚上', 傍晚: '晚上' };
      const exact = segs.find((g) => g.name === period || g.name === alias[period]);
      segId = exact ? exact.id : segs[segmentIndexForTime(PERIOD_TIMES[period], segs)].id;
    }
    return { date, repeat, start, end, segId, title: s.trim() };
  }

  // ---- conference deadlines and schedule reminders ----

  function deadlineEventId(conf, year, deadline) {
    return `${conf.title}|${year}|${deadline.kind || 'paper'}|${deadline.at}|${deadline.comment || ''}`;
  }

  function hasDeadlineEvent(events, conf, year, deadline) {
    const id = deadlineEventId(conf, year, deadline);
    return Object.values(events).some((list) => list.some((ev) => ev.deadlineId === id));
  }

  function makeDeadlineEvent(conf, year, deadline, segs) {
    const at = new Date(deadline.at);
    const start = fromMin(at.getHours() * 60 + at.getMinutes());
    const label = deadline.kind === 'abstract' ? '摘要截止' : '截稿';
    return {
      key: dateKey(at),
      event: {
        id: uid(), title: `${conf.title} ${year} ${label}`,
        seg: segs[segmentIndexForTime(toMin(start), segs)].id,
        start, end: '', color: 'red',
        note: [`CCF-${conf.rank}`, deadline.comment, conf.link].filter(Boolean).join(' · ').slice(0, 500),
        deadlineId: deadlineEventId(conf, year, deadline),
        done: false, created: Date.now(),
      },
    };
  }

  function dueReminders(events, lead, now = Date.now()) {
    const due = [];
    const today = dateKey(new Date(now));
    const tomorrow = addDays(today, 1);
    for (const key of [today, tomorrow]) for (const ev of events[key] || []) {
      if (!ev.start || ev.done) continue;
      const startAt = new Date(`${key}T${ev.start}:00`).getTime();
      const notifyAt = startAt - lead * 60000;
      if (now >= notifyAt && now < notifyAt + 3 * 60000) {
        due.push({ key, ev, startAt, id: `${key}|${ev.id}|${ev.start}|${lead}` });
      }
    }
    return due;
  }

  // ---- persistence sanitizing (main process) ----
  function sanitizeSegments(list) {
    const defaults = () => DEFAULT_SEGMENTS.map((x) => ({ ...x }));
    list = Array.isArray(list) ? list : [];
    if (list.map((s) => (s && !s.end ? `${s.name}${s.start}` : '')).join('|') === LEGACY_DEFAULT_STARTS) return defaults();
    const out = [];
    const seen = new Set();
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const start = normalizeTime(raw.start);
      const name = String(raw.name || '').trim().slice(0, 12);
      if (!start || !name || seen.has(start)) continue;
      seen.add(start);
      out.push({ id: String(raw.id || uid()), name, start, end: normalizeTime(raw.end, true) || '' });
    }
    if (!out.length) return defaults();
    const sorted = sortedSegments(out);
    // Missing end (older settings) → runs until the next segment; ends never overlap the next start.
    sorted.forEach((s, i) => {
      const next = i + 1 < sorted.length ? sorted[i + 1].start : '24:00';
      if (!s.end || toMin(s.end) <= toMin(s.start) || toMin(s.end) > toMin(next)) s.end = next;
    });
    return sorted;
  }

  function sanitizeBounds(b) {
    if (!b || !['x', 'y', 'width', 'height'].every((k) => Number.isSafeInteger(b[k])) || b.width <= 0 || b.height <= 0) return null;
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }

  function sanitizeSettings(raw) {
    const s = Object.assign({}, DEFAULTS, raw && typeof raw === 'object' ? raw : {});
    if (!['desktop', 'normal', 'top'].includes(s.layer)) s.layer = DEFAULTS.layer;
    if (!['dark', 'light'].includes(s.theme)) s.theme = DEFAULTS.theme;
    const op = Number(s.opacity);
    s.opacity = Number.isFinite(op) ? Math.min(1, Math.max(0, op)) : DEFAULTS.opacity;
    s.weekStart = s.weekStart === 0 ? 0 : 1;
    s.notifyLead = [0, 5, 10, 15].includes(s.notifyLead) ? s.notifyLead : DEFAULTS.notifyLead;
    s.todoRemindAt = normalizeTime(s.todoRemindAt) || DEFAULTS.todoRemindAt;
    delete s.showMonth; // Legacy month/week switch. The expanded calendar always shows the month.
    for (const k of ['locked', 'collapsed', 'showLunar', 'showTodos', 'showDdl', 'notify']) s[k] = !!s[k];
    for (const k of ['compactShowTodos', 'compactShowDdl']) {
      if (typeof s[k] !== 'boolean') s[k] = DEFAULTS[k];
    }
    for (const [k, min, max] of [['compactEventLimit', 1, 10], ['compactDays', 0, 365], ['compactTodoRows', -1, 5]]) {
      if (!Number.isInteger(s[k]) || s[k] < min || s[k] > max) s[k] = DEFAULTS[k];
    }
    s.segments = sanitizeSegments(s.segments);
    s.bounds = sanitizeBounds(s.bounds);
    s.compactBounds = sanitizeBounds(s.compactBounds);
    return s;
  }

  // { date: 'YYYY-MM-DD', time: 'HH:MM' } — '24:00' means "by the end of that day"; anything else → null.
  function sanitizeDue(d) {
    const m = d && typeof d === 'object' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.date);
    if (!m || !validDate(+m[1], +m[2], +m[3])) return null;
    return { date: d.date, time: normalizeTime(d.time, true) || '24:00' };
  }

  // Anchor relative dates and MMDD to when the title was recorded, even when loading old files.
  function inferTodoDue(title, recordedAt = Date.now()) {
    const day = takeDate(title.trim(), dateKey(new Date(recordedAt)), true);
    if (!day) return null;
    const period = PERIOD_RE.exec(day.rest);
    const clock = takeTime(period ? day.rest.slice(period[0].length) : day.rest, period && period[1]);
    return { date: day.key, time: clock ? clock.time : '24:00' };
  }

  function todoDueStatus(due, now = new Date()) {
    due = sanitizeDue(due);
    if (!due) return null;
    // Compare calendar dates, independent of the local clock and daylight-saving transitions.
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const daysLeft = (Date.parse(due.date) - today) / 864e5;
    const overdue = daysLeft < 0 || (daysLeft === 0 && now.getHours() * 60 + now.getMinutes() >= toMin(due.time));
    return { daysLeft, overdue, overdueDays: Math.max(0, -daysLeft) };
  }

  // To-dos are not tied to a day: unfinished ones stay until ticked off; an optional due time
  // decides when they count as overdue. Finished ones are kept for 90 days (only those finished today are shown).
  function sanitizeTodos(raw) {
    const cutoff = Date.now() - 90 * 864e5;
    return (Array.isArray(raw) ? raw : [])
      .filter((t) => t && typeof t === 'object' && t.id && typeof t.title === 'string' && t.title.trim())
      .map((t) => {
        const title = t.title.trim().slice(0, 200);
        const created = Number(t.created) || Date.now();
        const due = sanitizeDue(t.due);
        // Only infer on migration. Keep both manual choices and dates resolved on a later edit.
        const legacy = typeof t.dueAuto !== 'boolean';
        return {
          id: String(t.id), title, done: !!t.done, created,
          dueAuto: legacy ? !due : t.dueAuto,
          due: legacy && !due ? inferTodoDue(title, created) : due,
          doneAt: t.done ? Number(t.doneAt) || Date.now() : 0,
        };
      })
      .filter((t) => !t.done || t.doneAt >= cutoff);
  }

  function sanitizeEvents(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [key, list] of Object.entries(raw)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Array.isArray(list)) continue;
      const clean = list
        .filter((e) => e && typeof e === 'object' && e.id && typeof e.title === 'string')
        .map((e) => {
          const ev = {
            id: String(e.id),
            title: e.title.slice(0, 200),
            seg: e.seg ? String(e.seg) : '',
            start: normalizeTime(e.start) || '',
            end: normalizeTime(e.end) || '',
            color: COLORS[e.color] ? e.color : 'blue',
            note: typeof e.note === 'string' ? e.note.slice(0, 500) : '',
            done: !!e.done,
            created: Number(e.created) || 0,
          };
          const rep = e.series ? normalizeRepeat({ ...e.repeat, count: 0 }, key) : null;
          if (rep) Object.assign(ev, { series: String(e.series), repeat: rep });
          if (typeof e.deadlineId === 'string') ev.deadlineId = e.deadlineId.slice(0, 500);
          return ev;
        });
      if (clean.length) out[key] = clean;
    }
    return out;
  }

  const api = {
    DEFAULTS, DEFAULT_SEGMENTS, COLORS, COLOR_NAMES,
    pad, dateKey, parseKey, addDays, toMin, fromMin, formatMin, normalizeTime,
    sortedSegments, segmentIndexForTime, segmentIndexFor, segmentRange, compareEvents, uid,
    parseQuick, inferTodoDue, todoDueStatus, sanitizeSettings, sanitizeSegments, sanitizeEvents, sanitizeTodos,
    addMonthsKey, normalizeRepeat, expandRepeat, describeRepeat, untilKey,
    deadlineEventId, hasDeadlineEvent, makeDeadlineEvent, dueReminders,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeskShared = api;
})(typeof self !== 'undefined' ? self : this);
