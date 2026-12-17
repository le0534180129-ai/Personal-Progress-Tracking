// Derived numbers: streaks, completion, sums, series and goal progress.

import { store } from './store.js';
import { today, addDays, lastDays, weekStart, daysBetween, parseIso, MONTHS, clamp } from './util.js';

// ---- series cache (rebuilt when the store version changes)
let cacheVer = -1;
let seriesCache = new Map();
let logsCache = null;
function ensureCache() {
  if (cacheVer === store.ver) return;
  cacheVer = store.ver;
  seriesCache = new Map();
  logsCache = null;
}

/** Sorted [[date, value], ...] of a tracker's daily values. */
export function series(tid) {
  ensureCache();
  if (seriesCache.has(tid)) return seriesCache.get(tid);
  const out = [];
  const suffix = '|' + tid;
  for (const k in store.rec) {
    if (k.charCodeAt(0) === 100 /* d */ && k.endsWith(suffix)) {
      const date = k.slice(2, 12);
      const v = store.rec[k][0];
      if (v !== null && v !== '' && v !== undefined && k === `d|${date}|${tid}`) out.push([date, v]);
    }
  }
  out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  seriesCache.set(tid, out);
  return out;
}

export function logs() {
  ensureCache();
  if (logsCache) return logsCache;
  const out = [];
  for (const k in store.rec) {
    if (k.startsWith('l|')) {
      const v = store.rec[k][0];
      if (v && !v.deleted) out.push({ id: k.slice(2), ...v });
    }
  }
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.t || 0) - (a.t || 0)));
  logsCache = out;
  return out;
}

export function num(date, tid) {
  const v = store.val(date, tid);
  if (v === null || v === undefined || v === '' || v === false) return null;
  if (v === true) return 1;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

/** Done on that day, measured against the goal that was in force that day. */
export function isDone(t, date) {
  const v = store.val(date, t.id);
  const goal = store.goalOn(t, date);
  switch (t.type) {
    case 'check': case 'daily': return v === true;
    case 'scale5': return v > 0;
    case 'text': return !!(v && String(v).trim());
    case 'counter': return goal ? (v || 0) >= goal : (v || 0) > 0;
    case 'hours': return goal ? (v || 0) >= goal * 60 : (v || 0) > 0;
    case 'number': case 'minutes': return goal ? (v || 0) >= goal : v != null && v !== '';
    default: return v != null && v !== '';
  }
}

/** Consecutive done days ending today (or yesterday, if today is still open). */
export function streak(t, date = today()) {
  let d = date;
  if (!isDone(t, d)) d = addDays(d, -1);
  let n = 0;
  while (n < 3650 && isDone(t, d)) { n++; d = addDays(d, -1); }
  return n;
}
export function checkinDone(date = today()) { return store.get(`c|${date}`) === true; }
export function checkinStreak(date = today()) {
  let d = date;
  if (!checkinDone(d)) d = addDays(d, -1);
  let n = 0;
  while (n < 3650 && checkinDone(d)) { n++; d = addDays(d, -1); }
  return n;
}

export const habitList = () => store.active((t) => t.domain === 'habits' && t.type === 'check');
/** Habits as they were on that day: added later ones left out, deleted ones kept. */
export const habitsOn = (date) => store.trackersOn(date, (t) => t.domain === 'habits' && t.type === 'check');
/** חשבון נפש check items as they were on that day. */
export const soulChecksOn = (date) => store.trackersOn(date, (t) => t.domain === 'soul' && t.type === 'check');
export const dailyLearning = () => store.active((t) => t.type === 'daily');
export const tracks = () => store.active((t) => t.type === 'track');
export const goals = () => store.active((t) => t.type === 'goal');

export function dayRatio(date, list) {
  if (!list.length) return null;
  return list.filter((t) => isDone(t, date)).length / list.length;
}

export function sumRange(tid, from, to) {
  return series(tid).filter(([d]) => d >= from && d <= to).reduce((a, [, v]) => a + (Number(v) || 0), 0);
}
export function avgOf(tid, dates) {
  const set = new Set(dates);
  const vs = series(tid).filter(([d]) => set.has(d)).map(([, v]) => Number(v)).filter((v) => !isNaN(v));
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
}
export function lastValue(tid, upTo = today()) {
  const s = series(tid);
  for (let i = s.length - 1; i >= 0; i--) if (s[i][0] <= upTo) return { date: s[i][0], v: Number(s[i][1]) };
  return null;
}

// ---- learning tracks
export function trackPos(t) {
  const c = store.get(`cur|${t.id}`);
  return c && typeof c.pos === 'number' ? c.pos : 0;
}
export function trackPct(t) {
  return t.total ? clamp(trackPos(t) / t.total, 0, 1) : 0;
}
/** "בקצב הזה תסיים במרץ" from the last 30 days of progress. */
export function trackForecast(t) {
  const pos = trackPos(t);
  if (!t.total) return '';
  if (pos >= t.total) return 'סיימת את כל המסלול';
  const s = series(t.id);
  const from = addDays(today(), -30);
  const before = [...s].reverse().find(([d]) => d <= from);
  const first = before || s[0];
  if (!first) return 'עוד אין קצב: רשום התקדמות כדי לראות תחזית';
  const days = Math.max(1, daysBetween(first[0], today()));
  const rate = (pos - Number(first[1])) / days;
  if (rate <= 0) return 'עוד אין קצב: רשום התקדמות כדי לראות תחזית';
  const left = Math.ceil((t.total - pos) / rate);
  const end = parseIso(addDays(today(), left));
  const sameYear = end.getFullYear() === new Date().getFullYear();
  return `בקצב הזה תסיים ב${MONTHS[end.getMonth()]}${sameYear ? '' : ' ' + end.getFullYear()}`;
}

// ---- goals with a date
export function goalProgress(g) {
  const target = Number(g.target);
  const link = g.link ? store.tracker(g.link) : null;
  const summable = link && ['activity', 'minutes', 'counter'].includes(link.type);
  if (link && summable) {
    const since = g.since || '0000';
    const cur = series(link.id).filter(([d]) => d >= since).reduce((a, [, v]) => a + (Number(v) || 0), 0);
    return { cur, pct: target ? clamp(cur / target, 0, 1) : 0, unit: link.unit };
  }
  if (link) {
    const s = series(link.id).filter(([d]) => !g.since || d >= g.since);
    if (!s.length) return { cur: null, pct: 0, unit: link.unit };
    const start = g.start != null && g.start !== '' ? Number(g.start) : Number(s[0][1]);
    const cur = Number(s[s.length - 1][1]);
    const pct = start === target ? 1 : clamp((start - cur) / (start - target), 0, 1);
    return { cur, start, pct, unit: link.unit };
  }
  const lv = lastValue(g.id);
  const cur = lv ? lv.v : 0;
  return { cur, pct: target ? clamp(cur / target, 0, 1) : 0, unit: g.unit || '' };
}

// ---- week helpers
export function weekDates(start = weekStart(today())) {
  return lastDays(7, addDays(start, 6));
}
export function studyMinutes(dates) {
  const set = new Set(dates);
  return series('study').filter(([d]) => set.has(d)).reduce((a, [, v]) => a + (Number(v) || 0), 0);
}

/** Recompute derived daily sums from the log (activity km, study minutes). */
export function recomputeDay(date) {
  const day = logs().filter((l) => l.date === date);
  const km = day.filter((l) => l.kind === 'workout').reduce((a, l) => a + (Number(l.km) || 0), 0);
  const study = day.filter((l) => l.kind === 'study').reduce((a, l) => a + (Number(l.minutes) || 0), 0);
  const act = store.tracker('activity');
  if (act) store.setVal(date, 'activity', km ? Math.round(km * 100) / 100 : null, { silent: true });
  if (store.tracker('study')) store.setVal(date, 'study', study || null, { silent: true });
}
