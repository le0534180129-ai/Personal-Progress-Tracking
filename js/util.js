// Small shared helpers: dates (local, Sunday-based weeks), formatting, escaping.

export const pad = (n) => String(n).padStart(2, '0');

export function iso(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseIso(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseIso(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function daysBetween(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / 86400000);
}
/** Sunday that starts the week containing date s. */
export function weekStart(s) {
  const d = parseIso(s);
  d.setDate(d.getDate() - d.getDay());
  return iso(d);
}
export const today = () => iso(new Date());
/** Last n dates ending at `end` (inclusive), oldest first. */
export function lastDays(n, end = today()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(end, -i));
  return out;
}

export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const DAY_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
export const DAY_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** "יום שלישי, 15 בדצמבר" */
export function fmtLong(s) {
  const d = parseIso(s);
  return `יום ${DAY_NAMES[d.getDay()]}, ${d.getDate()} ב${MONTHS[d.getMonth()]}`;
}
/** "15 בדצמבר" */
export function fmtDayMonth(s) {
  const d = parseIso(s);
  return `${d.getDate()} ב${MONTHS[d.getMonth()]}`;
}
/** "15.12" */
export function fmtShort(s) {
  const d = parseIso(s);
  return `${d.getDate()}.${d.getMonth() + 1}`;
}
export const dayLetter = (s) => DAY_SHORT[parseIso(s).getDay()];

/** minutes -> "7:10" */
export function fmtHM(min) {
  if (min == null || isNaN(min)) return '–';
  const m = Math.round(min);
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}
/** minutes -> "5 שעות ו-20 דקות" */
export function fmtDuration(min) {
  const m = Math.round(min || 0);
  const h = Math.floor(m / 60), r = m % 60;
  const hs = h === 0 ? '' : h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  const rs = r === 0 ? '' : r === 1 ? 'דקה' : `${r} דקות`;
  if (hs && rs) return `${hs} ו-${rs}`;
  return hs || rs || '0 דקות';
}
export function fmtNum(v, decimals = 0) {
  if (v == null || v === '' || isNaN(v)) return '–';
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
export function relTime(t) {
  if (!t) return 'אף פעם';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'לפני רגע';
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? 'לפני דקה' : `לפני ${m} דקות`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

export function uid(prefix = 'x') {
  return prefix + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6);
}
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
