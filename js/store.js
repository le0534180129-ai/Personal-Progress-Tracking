// Local-first store. Everything lives in localStorage on this device and is
// mirrored to the Google Sheet by sync.js. Records are last-write-wins by time.
//
// Record keys:
//   d|YYYY-MM-DD|trackerId   daily value of a tracker
//   c|YYYY-MM-DD             evening check-in done (true)
//   w|YYYY-MM-DD|areaId      weekly 1-10 rating (week = its Sunday)
//   wm|YYYY-MM-DD            middah of the week (tracker id)
//   wf|YYYY-MM-DD            one focus line for the week
//   l|logId                  activity log entry {date, kind, ...}
//   cur|trackerId            current position of a learning track {pos, date}

import { defaultConfig } from './defaults.js';
import { uid, today, addDays } from './util.js';

/** Start of time for trackers made before their dates were recorded. */
export const MIN_DAY = '0000-01-01';

const KEY = 'mt.v1';
const listeners = new Set();

export const store = {
  config: null,
  ver: 0,
  rec: {},
  outbox: new Set(),
  configDirty: false,
  local: {
    sheet: { url: '', secret: '', link: '', lastSync: 0, cursor: 0, status: 'off', error: '' },
    worker: { url: '', secret: '', subscribed: false },
    dataChart: 'weight',
  },

  load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { raw = null; }
    if (raw && raw.config) {
      this.config = raw.config;
      this.rec = raw.rec || {};
      this.outbox = new Set(raw.outbox || []);
      this.configDirty = !!raw.configDirty;
      this.local = deepMerge(this.local, raw.local || {});
    } else {
      this.config = defaultConfig();
      this.config.t = Date.now();
      this.configDirty = true;
      this.persist();
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  },

  persist() {
    this.ver = (this.ver || 0) + 1;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        config: this.config, rec: this.rec, outbox: [...this.outbox], configDirty: this.configDirty, local: this.local,
      }));
    } catch (e) { console.warn('save failed', e); }
  },

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(kind = 'data') { listeners.forEach((fn) => fn(kind)); },

  // ---- records
  get(key) { const r = this.rec[key]; return r ? r[0] : undefined; },
  set(key, v, { silent = false } = {}) {
    this.rec[key] = [v, Date.now()];
    this.outbox.add(key);
    this.persist();
    if (!silent) this.emit('data');
  },
  val(date, tid) { return this.get(`d|${date}|${tid}`); },
  setVal(date, tid, v, opts) { this.set(`d|${date}|${tid}`, v, opts); },

  /** Merge records pulled from the sheet: newer timestamp wins. */
  mergeRecords(list) {
    let changed = false;
    for (const r of list) {
      const cur = this.rec[r.k];
      if (!cur || r.t > cur[1]) { this.rec[r.k] = [r.v, r.t]; changed = true; this.outbox.delete(r.k); }
    }
    return changed;
  },

  // ---- config
  touchConfig({ silent = false } = {}) {
    this.config.t = Date.now();
    this.configDirty = true;
    this.persist();
    if (!silent) this.emit('config');
  },
  trackers(filter = () => true) {
    return this.config.trackers.filter((t) => !t.deleted && filter(t));
  },
  active(filter = () => true) { return this.trackers((t) => t.active && filter(t)); },
  tracker(id) { return this.config.trackers.find((t) => t.id === id); },
  updateTracker(id, patch, opts) {
    const t = this.tracker(id);
    if (!t) return;
    // Switching off or deleting closes the tracker's life today, switching on
    // opens a new one; a new goal applies from today on. Past days keep the
    // tracker list and the goals they had, so their statistics never change.
    const wasLive = !t.deleted && t.active;
    const isLive = !(patch.deleted ?? t.deleted) && (patch.active ?? t.active);
    if (wasLive !== isLive) this.setLive(t, isLive);
    if ('freq' in patch && (patch.freq || 'day') !== (t.freq || 'day')) this.recordFreq(t, patch.freq || 'day');
    if ('goal' in patch && (patch.goal ?? null) !== (t.goal ?? null)) this.recordGoal(t, patch.goal ?? null);
    Object.assign(t, patch);
    this.touchConfig(opts);
  },
  addTracker(obj) {
    const t = {
      unit: '', goal: null, period: 'day', step: 1, decimals: 0, source: 'manual', healthKey: '',
      onHome: false, homeChart: false, checkin: false, active: true, deleted: false,
      ...obj, id: obj.id || uid('t'),
    };
    if (!t.life) t.life = t.active ? [[today(), null]] : [];
    this.config.trackers.push(t);
    this.touchConfig();
    return t;
  },
  /** Deleting keeps the history: the tracker is hidden, its records stay. */
  removeTracker(id) { this.updateTracker(id, { deleted: true, active: false }); },

  // ---- life of a tracker: the days it was there to be tracked
  /** First and last day with a real value, per tracker id (cached per version). */
  daySpans() {
    if (this._spansVer === this.ver && this._spans) return this._spans;
    const out = {};
    for (const k in this.rec) {
      if (k.charCodeAt(0) !== 100 /* d */) continue;
      const v = this.rec[k][0];
      if (v === null || v === undefined || v === '' || v === false) continue;
      const date = k.slice(2, 12), tid = k.slice(13);
      const s = out[tid];
      if (!s) out[tid] = [date, date];
      else { if (date < s[0]) s[0] = date; if (date > s[1]) s[1] = date; }
    }
    this._spans = out;
    this._spansVer = this.ver;
    return out;
  },
  /**
   * Periods [from, to) in which the tracker existed; to = null means it still
   * does. Trackers from before this was recorded: always, if still on; until
   * their last value, if already deleted or switched off.
   */
  lifeOf(t) {
    if (Array.isArray(t.life)) return t.life;
    if (!t.deleted && t.active) return [[MIN_DAY, null]];
    const s = this.daySpans()[t.id];
    return s ? [[MIN_DAY, addDays(s[1], 1)]] : [];
  },
  existsOn(t, date) {
    const life = this.lifeOf(t);
    if (!life.length) return false;
    // A value filled in for a day before the tracker was added counts too.
    const s = this.daySpans()[t.id];
    if (s && date >= s[0] && date < life[0][0]) return true;
    return life.some(([a, b]) => date >= a && (b == null || date < b));
  },
  setLive(t, on) {
    const life = this.lifeOf(t).map((p) => [...p]);
    const d = today();
    const last = life[life.length - 1];
    if (on && !(last && last[1] == null)) {
      if (last && last[1] >= d) last[1] = null;   // switched off earlier today: reopen
      else life.push([d, null]);
    } else if (!on && last && last[1] == null) {
      if (last[0] >= d) life.pop();              // added today: as if it never was
      else last[1] = d;
    }
    t.life = life;
  },
  /** Goal history [[fromDay, goal], ...]; t.goal is always the latest one. */
  recordGoal(t, goal) {
    const d = today();
    const h = Array.isArray(t.goalHist) ? t.goalHist.map((p) => [...p]) : [[MIN_DAY, t.goal ?? null]];
    const last = h[h.length - 1];
    if (last[0] >= d) last[1] = goal; else h.push([d, goal]);
    if (h.length > 1 && h[h.length - 1][1] === h[h.length - 2][1]) h.pop();
    t.goalHist = h;
  },
  /** The goal that was in force on that day. */
  goalOn(t, date) {
    const h = t.goalHist;
    if (!Array.isArray(h) || !h.length) return t.goal;
    let g = h[0][1];
    for (const [from, v] of h) if (from <= date) g = v;
    return g;
  },
  /** Frequency history, like the goal's: a change applies from today on. */
  recordFreq(t, freq) {
    const d = today();
    const born = this.lifeOf(t)[0];
    if (born && born[0] >= d) { t.freqHist = [[MIN_DAY, freq]]; return; }   // added today: never had another one
    const h = Array.isArray(t.freqHist) ? t.freqHist.map((p) => [...p]) : [[MIN_DAY, t.freq || 'day']];
    const last = h[h.length - 1];
    if (last[0] >= d) last[1] = freq; else h.push([d, freq]);
    if (h.length > 1 && h[h.length - 1][1] === h[h.length - 2][1]) h.pop();
    t.freqHist = h;
  },
  /** 'day' | 'alt' (every second day) | 'week' (t.times a week), as it was on that day. */
  freqOn(t, date) {
    if (t.type !== 'check') return 'day';
    const h = t.freqHist;
    if (!Array.isArray(h) || !h.length) return t.freq || 'day';
    let f = h[0][1];
    for (const [from, v] of h) if (from <= date) f = v;
    return f;
  },
  /** Every tracker that existed on that day, deleted or switched off since included. */
  trackersOn(date, filter = () => true) {
    return this.config.trackers.filter((t) => filter(t) && this.existsOn(t, date));
  },

  groups() { return this.config.groups.filter((g) => !g.deleted); },
  areas() { return this.config.areas.filter((a) => !a.deleted); },
  settings() { return this.config.settings; },

  /** Replace everything (restore from backup or first pull). */
  replaceAll(config, recList) {
    if (config) this.config = config;
    this.mergeRecords(recList || []);
    this.persist();
    this.emit('config');
  },
};

function deepMerge(base, over) {
  const out = { ...base };
  for (const k of Object.keys(over)) {
    out[k] = over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object'
      ? deepMerge(base[k], over[k]) : over[k];
  }
  return out;
}
