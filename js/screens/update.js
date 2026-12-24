// עדכון — the evening summary: steppers, today's habits, workouts, save.

import { store } from '../store.js';
import { ui } from '../state.js';
import { esc, today, fmtLong, fmtNum, round } from '../util.js';
import { header, badge, checkRow, act, toast } from '../ui.js';
import { habitList, isDone, checkinDone, lastValue } from '../stats.js';
import { fmtVal, parseVal, openWorkout, openDatePicker, recentLogs, tasksCard } from './common.js';
import { isWeigh, weighRow } from './weigh.js';
import { shabbatBanner } from './backfill.js';
import { markCheckinDone, scheduleSync, syncNow } from '../sync.js';

const STEP_TYPES = ['number', 'counter', 'hours', 'minutes'];
// Measurements like weight carry over: the last value is the starting point.
const carries = (t) => t.type === 'number' && !t.goal;

function subFor(t) {
  if (t.source === 'health') return t.type === 'hours' ? 'שעות · מהטלפון' : 'מהטלפון';
  if (t.type === 'hours') return 'שעות';
  return t.unit || '';
}

function stepper(t, d) {
  const v = store.val(d, t.id);
  const shown = v === null || v === undefined || v === '' ? '' : fmtVal(t, v);
  const lv = shown ? null : carries(t) ? lastValue(t.id, d) : null;
  const ph = lv ? fmtNum(lv.v, t.decimals || 0) : '–';
  return `<div class="step-row"><div style="min-width:0"><div class="lbl">${esc(t.name)}</div><span class="sub">${esc(subFor(t))}</span></div>
    <div class="step-ctl">
      <button class="step-btn" aria-label="הוספה: ${esc(t.name)}" ${act('step', { id: t.id, dir: 1 })}>+</button>
      <input class="step-val" inputmode="decimal" aria-label="${esc(t.name)}" value="${esc(shown)}" placeholder="${esc(ph)}" data-in="stepVal" data-id="${esc(t.id)}">
      <button class="step-btn" aria-label="הפחתה: ${esc(t.name)}" ${act('step', { id: t.id, dir: -1 })}>−</button>
    </div></div>`;
}

export function steppersCard(d) {
  const steps = store.active((t) => t.checkin && STEP_TYPES.includes(t.type));
  return steps.length ? `<div class="ink card" style="gap:6px">${steps.map((t) => (isWeigh(t) ? weighRow(t, d) : stepper(t, d))).join('<hr class="divider">')}</div>` : '';
}
export function habitsCard(d, title) {
  const hb = habitList();
  const done = hb.filter((t) => isDone(t, d)).length;
  return `<div class="ink card tight">
        <div class="card-h"><div class="card-t">${title}</div>${badge(`${done} מתוך ${hb.length}`)}</div>
        ${hb.length ? hb.map((t) => checkRow({ on: isDone(t, d), name: t.name, actAttr: act('toggle', { id: t.id, d }) })).join('')
          : '<div class="empty">אין הרגלים. מוסיפים ב"מטרות" או בהגדרות.</div>'}
      </div>`;
}

export function render() {
  const d = ui.date > today() ? today() : ui.date;
  const saved = checkinDone(d);
  const isToday = d === today();
  return `<main class="screen">
    ${header({ sub: fmtLong(d) + (isToday ? '' : ' · לא היום'), subAct: act('pickDay'), title: 'סיכום ערב', sticker: saved ? 'נשמר ✓' : 'דקה אחת' })}
    <div class="col">
      ${shabbatBanner()}
      ${steppersCard(d)}
    </div>
    <div class="col">
      ${habitsCard(d, isToday ? 'הרגלים היום' : 'הרגלים ביום הזה')}
      ${tasksCard(d)}
      ${store.active((t) => t.type === 'activity').length ? `<button class="btn-dashed" ${act('workout')}>+ רישום אימון</button>` : ''}
      <button class="btn-primary" ${act('saveCheckin')}>${saved ? 'עדכון הסיכום' : 'שמירה'}</button>
      <button class="btn-dashed" ${act('openFill')}>השלמת שבת או יום שעבר</button>
      ${recentLogs('workout', 3)}
    </div>
  </main>`;
}

export const actions = {
  pickDay() { openDatePicker(); },
  workout() { openWorkout(); },
  toggle(ds) {
    const d = ds.d || ui.date;
    const t = store.tracker(ds.id);
    store.setVal(d, ds.id, !isDone(t, d));
    scheduleSync();
  },
  step(ds) {
    const t = store.tracker(ds.id);
    const d = ui.date;
    let v = store.val(d, t.id);
    if (v === null || v === undefined || v === '') {
      const lv = carries(t) ? lastValue(t.id, d) : null;
      v = lv ? lv.v : t.type === 'hours' ? (t.goal || 7) * 60 : 0;
      if (lv) { store.setVal(d, t.id, round(v + Number(ds.dir) * (t.step || 1), t.decimals || 0)); scheduleSync(); return; }
      if (t.type === 'hours') { store.setVal(d, t.id, v); scheduleSync(); return; }
    }
    const step = t.type === 'hours' ? (t.step || 10) : (t.step || 1);
    let nv = round(Number(v) + Number(ds.dir) * step, t.decimals || 0);
    if (nv < 0) nv = 0;
    store.setVal(d, t.id, nv);
    scheduleSync();
  },
  saveCheckin() {
    const d = ui.date;
    store.set(`c|${d}`, true);
    markCheckinDone(d);
    toast(d === today() ? 'סיכום הערב נשמר. לילה טוב!' : 'הסיכום נשמר');
    syncNow();
  },
};

export const inputs = {
  stepVal(value, ds, el, ev) {
    if (ev !== 'change') return;
    const t = store.tracker(ds.id);
    store.setVal(ui.date, t.id, parseVal(t, value));
    scheduleSync();
  },
};
