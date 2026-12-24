// שקילה — a daily weigh-in: type the number, save, see the change and the goal.

import { store } from '../store.js';
import { ui } from '../state.js';
import { esc, today, addDays, lastDays, dayLetter, fmtLong, fmtShort, fmtNum, round } from '../util.js';
import { act, badge, openSheet, closeSheet, refreshSheet, toast } from '../ui.js';
import { weekLine } from '../charts.js';
import { lastValue, goals, goalProgress } from '../stats.js';
import { scheduleSync } from '../sync.js';

const MIN = 20, MAX = 300;   // ק״ג

/** Weight trackers get a weigh-in instead of the +/- stepper. */
export const isWeigh = (t) => !!t && t.type === 'number' && t.source !== 'health' && (t.id === 'weight' || t.unit === 'ק״ג');

const show = (t, v) => fmtNum(v, t.decimals || 1);
const valOn = (t, d) => {
  const v = store.val(d, t.id);
  return v === null || v === undefined || v === '' ? null : Number(v);
};
/** Change on day d against the weigh-in before it. */
function changeText(t, d) {
  const v = valOn(t, d), prev = lastValue(t.id, addDays(d, -1));
  if (v == null || !prev) return '';
  const diff = round(v - prev.v, t.decimals || 1);
  const since = prev.date === addDays(d, -1) ? 'מאתמול' : `מ-${fmtShort(prev.date)}`;
  if (d !== today() && prev.date === addDays(d, -1)) return diff === 0 ? 'ללא שינוי מהיום הקודם' : `${diff < 0 ? 'ירידה' : 'עלייה'} ${show(t, Math.abs(diff))} מהיום הקודם`;
  return diff === 0 ? `ללא שינוי ${since}` : `${diff < 0 ? 'ירידה' : 'עלייה'} ${show(t, Math.abs(diff))} ${since}`;
}
function goalText(t) {
  const g = goals().find((x) => x.link === t.id && Number(x.target));
  if (!g) return '';
  const p = goalProgress(g);
  if (p.cur == null) return '';
  if (p.pct >= 1) return `הגעת ליעד ${Number(g.target)}`;
  return `נשארו ${show(t, Math.abs(p.cur - Number(g.target)))} ${t.unit} ליעד ${Number(g.target)}`;
}
function statusText(t, d) {
  if (valOn(t, d) != null) return changeText(t, d) || 'השקילה הראשונה שלך';
  const lv = lastValue(t.id, d);
  return lv ? `שקילה אחרונה: ${show(t, lv.v)} ב-${fmtShort(lv.date)}` : 'עוד לא נשקלת';
}

/** Row inside the evening summary and the Shabbat screen. */
export function weighRow(t, d) {
  const v = valOn(t, d);
  return `<div class="step-row"><div style="min-width:0"><div class="lbl">${esc(t.name)}</div><span class="sub">${esc(statusText(t, d))}</span></div>
    ${v == null
      ? `<button class="btn-sm y tall" ${act('openWeigh', { id: t.id, d })}>+ שקילה</button>`
      : `<button class="btn-sm tall" aria-label="${esc(t.name)}: ${esc(show(t, v))} ${esc(t.unit)}, שינוי" ${act('openWeigh', { id: t.id, d })}><b>${esc(show(t, v))}</b> ${esc(t.unit)}</button>`}</div>`;
}

/** Home card: today's weigh-in, the goal and the week line. */
export function weighCard(t) {
  const d = today();
  const v = valOn(t, d);
  const slots = lastDays(7, d).map((x) => ({ label: dayLetter(x), v: valOn(t, x) }));
  const vals = slots.filter((s) => s.v != null);
  const goal = goalText(t);
  return `<div class="ink card" style="gap:8px${vals.length >= 2 ? ';padding-bottom:4px' : ''}">
    <div class="card-h"><div class="card-t">שקילה יומית</div>${badge(v == null ? 'עוד לא היום' : 'נשקלת היום ✓')}</div>
    <div class="step-row"><div style="min-width:0">
      ${v == null ? '' : `<div style="display:flex;align-items:baseline;gap:5px"><span class="big">${esc(show(t, v))}</span><span class="sub">${esc(t.unit)}</span></div>`}
      <div class="sub">${esc(statusText(t, d))}</div>
      ${goal ? `<div class="sub">${esc(goal)}</div>` : ''}</div>
      <button class="btn-sm tall ${v == null ? 'y' : ''}" ${act('openWeigh', { id: t.id, d })}>${v == null ? '+ שקילה' : 'שינוי'}</button></div>
    ${vals.length >= 2 ? weekLine(slots, `${t.name} בשבוע האחרון: מ-${vals[0].v} ל-${vals[vals.length - 1].v}`) : ''}</div>`;
}

function renderSheet() {
  const f = ui.draft;
  const t = store.tracker(f.id);
  const prev = lastValue(t.id, addDays(f.date, -1));
  return `<div class="field"><label for="wg-val">כמה שקלת? (${esc(t.unit)})</label>
      <input id="wg-val" class="inp" style="height:64px;font-size:32px;font-weight:700;text-align:center" inputmode="decimal" dir="ltr" autocomplete="off"
        placeholder="${prev ? esc(show(t, prev.v)) : ''}" value="${esc(f.v)}" data-in="draft" data-k="v" data-enter="saveWeigh"></div>
    <div class="field"><label for="wg-date">תאריך</label><input id="wg-date" class="inp" type="date" max="${today()}" value="${esc(f.date)}" data-in="weighDate"></div>
    <div class="note">${prev ? `השקילה הקודמת: ${esc(show(t, prev.v))} ${esc(t.unit)}, ${esc(fmtLong(prev.date))}` : 'כדאי להישקל בכל יום באותה שעה, למשל בבוקר.'}</div>
    <button class="btn-primary" ${act('saveWeigh')}>שמירה</button>
    ${valOn(t, f.date) == null ? '' : `<button class="btn-dashed" ${act('deleteWeigh')}>מחיקת השקילה הזאת</button>`}`;
}
const loadDay = (id, date) => {
  const v = valOn(store.tracker(id), date);
  return { id, date, v: v == null ? '' : String(v) };
};

export const actions = {
  openWeigh(ds) {
    ui.draft = loadDay(ds.id, ds.d || today());
    openSheet('שקילה', renderSheet);
  },
  saveWeigh() {
    const f = ui.draft;
    const t = store.tracker(f.id);
    const n = Number(String(f.v).trim().replace(',', '.'));
    if (!(n >= MIN && n <= MAX)) { toast(`צריך מספר בין ${MIN} ל-${MAX}`); return; }
    const v = round(n, t.decimals || 1);
    const prev = lastValue(t.id, addDays(f.date, -1));
    if (prev && Math.abs(v - prev.v) > 10 && !confirm(`הפרש של ${show(t, Math.abs(v - prev.v))} ${t.unit} מהשקילה הקודמת. לשמור ${show(t, v)}?`)) return;
    closeSheet();
    store.setVal(f.date, t.id, v);
    toast(`נשמר: ${show(t, v)} ${t.unit}`);
    scheduleSync();
  },
  deleteWeigh() {
    const f = ui.draft;
    closeSheet();
    store.setVal(f.date, f.id, null);
    toast('השקילה נמחקה');
    scheduleSync();
  },
};
export const inputs = {
  weighDate(value, ds, el, ev) {
    if (ev !== 'change' || !value) return;
    const date = value > today() ? today() : value;
    const typed = ui.draft.v, old = valOn(store.tracker(ui.draft.id), ui.draft.date);
    ui.draft = loadDay(ui.draft.id, date);
    // A number typed before picking the date is kept.
    if (typed !== '' && typed !== String(old)) ui.draft.v = typed;
    refreshSheet();
  },
};
