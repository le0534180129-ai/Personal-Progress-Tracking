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
import { uid } from './util.js';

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
    Object.assign(t, patch);
    this.touchConfig(opts);
  },
  addTracker(obj) {
    const t = {
      unit: '', goal: null, period: 'day', step: 1, decimals: 0, source: 'manual', healthKey: '',
      onHome: false, homeChart: false, checkin: false, active: true, deleted: false,
      ...obj, id: obj.id || uid('t'),
    };
    this.config.trackers.push(t);
    this.touchConfig();
    return t;
  },
  /** Deleting keeps the history: the tracker is hidden, its records stay. */
  removeTracker(id) { this.updateTracker(id, { deleted: true, active: false }); },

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
