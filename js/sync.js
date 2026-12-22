// Talking to the outside world: the Google Sheet (Apps Script web app),
// the Cloudflare push worker, and Sefaria's daily-learning calendar.

import { store } from './store.js';
import { today, parseIso } from './util.js';

// ---------------------------------------------------------------- Google Sheet
const inflight = new Set();   // downloads in progress, by date or cache key
const sheet = () => store.local.sheet;
export const sheetReady = () => !!(sheet().url && sheet().secret);

async function callSheet(body) {
  const s = sheet();
  // text/plain keeps this a "simple" request: Apps Script cannot answer CORS preflights.
  const res = await fetch(s.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, secret: s.secret }),
  });
  if (!res.ok) throw new Error('השרת החזיר ' + res.status);
  let j;
  try { j = await res.json(); } catch { throw new Error('התשובה מהגיליון לא תקינה. בדוק את כתובת ה-Web App'); }
  if (!j.ok) throw new Error(j.error === 'unauthorized' ? 'המפתח הסודי לא תואם לזה שבגיליון' : (j.error || 'שגיאה בגיליון'));
  return j;
}

let busy = false;
let again = false;

/** Push everything waiting in the outbox, then pull what changed elsewhere. */
export async function syncNow() {
  if (!sheetReady() || !navigator.onLine) return;
  if (busy) { again = true; return; }
  busy = true;
  try {
    const keys = [...store.outbox];
    const records = keys.map((k) => {
      const r = store.rec[k];
      return { k, v: r ? r[0] : null, t: r ? r[1] : Date.now() };
    });
    const body = { op: 'sync', cursor: sheet().cursor || 0, records, configT: store.config.t };
    if (store.configDirty) body.config = store.config;
    const j = await callSheet(body);

    for (const sent of records) {
      const r = store.rec[sent.k];
      if (!r || r[1] === sent.t) store.outbox.delete(sent.k);
    }
    if (body.config && store.config.t === body.config.t) store.configDirty = false;

    let changed = false;
    if (Array.isArray(j.records) && j.records.length) changed = store.mergeRecords(j.records);
    if (j.config && j.config.t > store.config.t) { store.config = j.config; store.configDirty = false; changed = true; }
    Object.assign(sheet(), { cursor: j.cursor || sheet().cursor, lastSync: Date.now(), status: 'ok', error: '' });
    store.persist();
    store.emit(changed ? 'config' : 'sync');
  } catch (e) {
    Object.assign(sheet(), { status: 'error', error: String(e.message || e) });
    store.persist();
    store.emit('sync');
  } finally {
    busy = false;
    if (again) { again = false; setTimeout(syncNow, 300); }
  }
}

let timer;
export function scheduleSync(ms = 1500) {
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

export async function testSheet() {
  const j = await callSheet({ op: 'ping' });
  return j;
}

// ---------------------------------------------------------------- Push worker
const worker = () => store.local.worker;
export const workerReady = () => !!(worker().url && worker().secret);

async function callWorker(path, body) {
  const base = worker().url.replace(/\/+$/, '');
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Secret': worker().secret },
    body: JSON.stringify(body || {}),
  });
  let j = {};
  try { j = await res.json(); } catch { /* empty */ }
  if (!res.ok || j.ok === false) {
    throw new Error(j.error === 'unauthorized' ? 'המפתח הסודי לא תואם לזה שבשרת ההתראות' : (j.error || 'שרת ההתראות החזיר ' + res.status));
  }
  return j;
}

function b64uToBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'אייפון';
  if (/iPad/.test(ua)) return 'אייפד';
  if (/Android/.test(ua)) return 'אנדרואיד';
  if (/Windows/.test(ua)) return 'מחשב Windows';
  if (/Mac/.test(ua)) return 'מק';
  return 'מכשיר';
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export async function enablePush() {
  if (!pushSupported()) {
    throw new Error(/iPhone|iPad/.test(navigator.userAgent) && !isStandalone()
      ? 'באייפון התראות עובדות רק אחרי שמוסיפים את האפליקציה למסך הבית (שיתוף ← הוספה למסך הבית), ופותחים אותה משם.'
      : 'הדפדפן הזה לא תומך בהתראות.');
  }
  if (!workerReady()) throw new Error('קודם צריך למלא כתובת ומפתח של שרת ההתראות');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('לא ניתנה הרשאה להתראות. אפשר לאשר בהגדרות של המכשיר.');
  const { publicKey } = await callWorker('/vapid');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = sub.options && sub.options.applicationServerKey;
    const want = b64uToBytes(publicKey);
    const same = cur && new Uint8Array(cur).every((b, i) => b === want[i]);
    if (!same) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) });
  await callWorker('/subscribe', { subscription: sub.toJSON(), device: deviceName() });
  worker().subscribed = true;
  store.persist();
  await pushWorkerConfig();
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    if (workerReady()) await callWorker('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  worker().subscribed = false;
  store.persist();
}

export async function pushWorkerConfig() {
  if (!workerReady()) return;
  const s = store.settings();
  await callWorker('/config', {
    notifications: s.notifications, noShabbat: s.noShabbat, geonameid: s.city.id, tz: 'Asia/Jerusalem',
  });
}
export function markCheckinDone(date) {
  if (workerReady()) callWorker('/done', { date }).catch(() => {});
}
export const testPush = () => callWorker('/test', {});
export const pingWorker = () => callWorker('/ping', {});

// ---------------------------------------------------------------- end of Shabbat (Hebcal)
const HAV_PREFIX = 'mt.havdalah.';
/** Has this Saturday's Shabbat ended? Without a known time: only from 21:00. */
export function shabbatOver(saturday) {
  const t = today();
  if (t !== saturday) return t > saturday;
  const at = localStorage.getItem(HAV_PREFIX + store.settings().city.id + '.' + saturday);
  if (at) return Date.now() >= new Date(at).getTime();
  return new Date().getHours() >= 21;
}
export async function loadHavdalah(saturday) {
  const geo = store.settings().city.id;
  const key = HAV_PREFIX + geo + '.' + saturday;
  if (localStorage.getItem(key) || inflight.has(key) || !navigator.onLine) return;
  inflight.add(key);
  try {
    const url = `https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&c=on&M=on&i=on&geonameid=${geo}&start=${saturday}&end=${saturday}`;
    const j = await (await fetch(url)).json();
    const it = (j.items || []).find((x) => x.category === 'havdalah');
    if (it) {
      Object.keys(localStorage).filter((k) => k.startsWith(HAV_PREFIX)).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(key, it.date);
      store.emit('havdalah');
    }
  } catch (e) {
    console.warn('hebcal', e);
  } finally {
    inflight.delete(key);
  }
}

// ---------------------------------------------------------------- Sefaria
const SEF_PREFIX = 'mt.sefaria.';

/** Map of Sefaria calendar title (English) -> Hebrew display value, for a date. */
export function sefariaCached(date = today()) {
  try { return JSON.parse(localStorage.getItem(SEF_PREFIX + date) || 'null'); } catch { return null; }
}
export async function loadSefaria(date = today()) {
  if (sefariaCached(date) || inflight.has(date) || !navigator.onLine) return;
  inflight.add(date);
  try {
    const d = parseIso(date);
    const url = `https://www.sefaria.org/api/calendars?timezone=Asia/Jerusalem&diaspora=0&year=${d.getFullYear()}&month=${d.getMonth() + 1}&day=${d.getDate()}`;
    const j = await (await fetch(url)).json();
    const map = {};
    for (const it of j.calendar_items || []) {
      map[it.title.en] = (it.displayValue && (it.displayValue.he || it.displayValue.en)) || '';
    }
    localStorage.setItem(SEF_PREFIX + date, JSON.stringify(map));
    // keep only the last few days
    Object.keys(localStorage).filter((k) => k.startsWith(SEF_PREFIX) && k.slice(SEF_PREFIX.length) < date.slice(0, 8) + '01')
      .forEach((k) => localStorage.removeItem(k));
    store.emit('sefaria');
  } catch (e) {
    console.warn('sefaria', e);
  } finally {
    inflight.delete(date);
  }
}
