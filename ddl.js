'use strict';
// Conference submission deadlines (CCF-A/B, AI + information retrieval) from the ccfddl project.
// A snapshot ships with the app; when online it refreshes from ccfddl and caches the result.

const fs = require('fs');
const yaml = require('js-yaml');

const YEAR = 2027;
const SOURCES = ['https://ccfddl.com/conference/allconf.yml', 'https://ccfddl.github.io/conference/allconf.yml'];
// CCF has no separate IR category: these come from "数据库/数据挖掘/内容检索" and "交叉/综合" (WWW).
const IR_TITLES = ['SIGIR', 'WWW', 'CIKM', 'WSDM', 'RecSys'];
const REFRESH_EVERY = 12 * 3600 * 1000;

function fieldOf(conf) {
  if (conf.sub === 'AI') return 'AI';
  if (IR_TITLES.includes(conf.title)) return 'IR';
  return null;
}

const NAMED_ZONES = { PT: 'America/Los_Angeles', ET: 'America/New_York' };
const FIXED_ZONES = { PST: -480, PDT: -420, EST: -300, EDT: -240, CET: 60, CEST: 120, JST: 540 };

// Minutes east of UTC for a ccfddl timezone label at a given UTC instant ("AoE" = UTC-12).
function offsetMinutes(tz, utcGuess) {
  const label = String(tz || 'AoE').trim();
  if (/^AoE$/i.test(label)) return -720;
  const m = /^(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(label);
  if (m) return +m[2] <= 14 && (+m[3] || 0) < 60 ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + (+m[3] || 0)) : null;
  if (/^(?:UTC|GMT)$/i.test(label)) return 0;
  if (Object.hasOwn(FIXED_ZONES, label.toUpperCase())) return FIXED_ZONES[label.toUpperCase()];
  const zone = NAMED_ZONES[label.toUpperCase()] || label;
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date(utcGuess)).find((p) => p.type === 'timeZoneName').value; // e.g. "GMT-7"
    const o = /GMT([+-]\d{1,2})(?::(\d{2}))?/.exec(name);
    if (o) return Math.sign(+o[1]) * (Math.abs(+o[1]) * 60 + (+o[2] || 0)) || 0;
    if (name === 'GMT') return 0;
  } catch {}
  return null; // An unknown timezone must not turn into a plausible but incorrect deadline.
}

// "2026-11-16 23:59:59" in the conference's timezone → epoch ms; TBD / unparsable → null.
function toEpoch(value, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = m[4] == null ? 23 : +m[4];
  const min = m[5] == null ? 59 : +m[5];
  const sec = m[6] == null ? (m[4] == null ? 59 : 0) : +m[6];
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], h, min, sec);
  const check = new Date(wall);
  if (check.getUTCFullYear() !== +m[1] || check.getUTCMonth() !== +m[2] - 1 || check.getUTCDate() !== +m[3] || h > 23 || min > 59 || sec > 59) return null;
  const first = offsetMinutes(tz, wall);
  if (first == null) return null;
  const at = wall - first * 60000;
  const actual = offsetMinutes(tz, at);
  if (actual == null) return null;
  const result = wall - actual * 60000;
  return offsetMinutes(tz, result) === actual ? result : null;
}

function deadlinesOf(edition) {
  if (!edition) return [];
  return (Array.isArray(edition.timeline) ? edition.timeline : []).filter((t) => t && typeof t === 'object')
    .map((t) => ({
      at: toEpoch(t.deadline, edition.timezone),
      abstractAt: toEpoch(t.abstract_deadline, edition.timezone),
      comment: t.comment ? String(t.comment).trim() : '',
    }))
    .filter((d) => d.at)
    .sort((a, b) => a.at - b.at);
}

// ccfddl's allconf list → the conferences we show, one entry per conference for YEAR.
function normalize(all, year = YEAR) {
  const out = [];
  for (const c of Array.isArray(all) ? all : []) {
    const rank = c && c.rank && c.rank.ccf;
    const field = c && fieldOf(c);
    if (!field || (rank !== 'A' && rank !== 'B')) continue;
    const editions = Array.isArray(c.confs) ? c.confs : [];
    const cur = editions.find((e) => e && Number(e.year) === year);
    const prev = editions.filter((e) => e && Number(e.year) < year).sort((a, b) => b.year - a.year)[0];
    const prevDeadlines = deadlinesOf(prev);
    out.push({
      title: String(c.title),
      full: String(c.description || ''),
      rank,
      field,
      announced: !!cur,
      link: String((cur && cur.link) || (prev && prev.link) || ''),
      date: String((cur && cur.date) || ''),
      place: String((cur && cur.place) || ''),
      deadlines: deadlinesOf(cur),
      prev: prevDeadlines.length ? { year: prev.year, at: prevDeadlines[0].at } : null,
    });
  }
  return out;
}

function readJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function create({ cacheFile, snapshotFile, fetch, onChange = () => {}, timeoutMs = 20000 }) {
  const cachePath = typeof cacheFile === 'function' ? cacheFile : () => cacheFile;
  const valid = (d) => d && d.year === YEAR && Number.isFinite(d.fetchedAt) && Array.isArray(d.items) && d.items.length && d.items.every((c) =>
    c && typeof c.title === 'string' && ['A', 'B'].includes(c.rank) && ['AI', 'IR'].includes(c.field) &&
    Array.isArray(c.deadlines) && c.deadlines.every((v) => v && Number.isFinite(v.at) && (v.abstractAt == null || Number.isFinite(v.abstractAt))));
  let current = [readJSON(cachePath()), readJSON(snapshotFile)].filter(valid).sort((a, b) => b.fetchedAt - a.fetchedAt)[0] || { year: YEAR, items: [], fetchedAt: 0, source: '' };
  let running = null;

  async function download() {
    for (const url of SOURCES) {
      const controller = new AbortController();
      let timer;
      try {
        const items = await Promise.race([
          (async () => {
            const res = await fetch(url, { signal: controller.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return normalize(yaml.load(await res.text(), { schema: yaml.JSON_SCHEMA }));
          })(),
          new Promise((_, reject) => {
            timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, timeoutMs);
          }),
        ]);
        if (items.length >= 10) return { year: YEAR, items, fetchedAt: Date.now(), source: url };
      } catch (err) {
        console.warn('[ddl]', url, err.message);
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  function refresh() {
    running ||= download().then((data) => {
      if (!data) return false;
      current = data;
      try {
        // The user may have moved the data folder while the download was in flight.
        const file = cachePath();
        fs.mkdirSync(require('path').dirname(file), { recursive: true });
        fs.writeFileSync(file + '.tmp', JSON.stringify(data));
        fs.renameSync(file + '.tmp', file);
      } catch (err) {
        console.warn('[ddl] cannot cache:', err.message);
      }
      onChange(current);
      return true;
    }).finally(() => { running = null; });
    return running;
  }

  function refreshIfStale() {
    if (Date.now() - current.fetchedAt > REFRESH_EVERY) return refresh();
    return Promise.resolve(false);
  }

  return { get: () => current, refresh, refreshIfStale };
}

module.exports = { YEAR, IR_TITLES, normalize, create, toEpoch };
