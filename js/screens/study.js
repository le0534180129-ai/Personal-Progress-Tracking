// לימוד — daily order (Sefaria), learning tracks, study time.

import { store } from '../store.js';
import { esc, today, weekStart, fmtDuration, fmtNum } from '../util.js';
import { header, badge, bar, checkRow, act } from '../ui.js';
import { dailyLearning, tracks, isDone, trackPos, trackPct, trackForecast, weekDates, studyMinutes } from '../stats.js';
import { openStudy, recentLogs, fmtVal, parseVal } from './common.js';
import { sefariaCached, loadSefaria, scheduleSync } from '../sync.js';

export function dailyCard(d) {
  const dl = dailyLearning();
  const done = dl.filter((t) => isDone(t, d)).length;
  const sef = sefariaCached(d);
  if (!sef && dl.some((t) => t.auto)) loadSefaria(d);
  return `<div class="ink card tight">
        <div class="card-h"><div class="card-t">הסדר היומי</div>${badge(`${done} מתוך ${dl.length}`)}</div>
        ${dl.length ? dl.map((t) => checkRow({
          on: isDone(t, d), name: t.name, meta: t.auto ? (sef ? sef[t.auto] || '' : '…') : '', actAttr: act('toggleLearn', { id: t.id, d }),
        })).join('') : '<div class="empty">אין לימוד יומי. מוסיפים בהגדרות ← לימוד.</div>'}
      </div>`;
}

/** One full card per book or course: every track looks the same. */
function trackCard(t) {
  const sub = t.total
    ? `${trackPos(t)} מתוך ${t.total} ${esc(t.unit || '')}`
    : `${trackPos(t)} ${esc(t.unit || '')} · חסר כמה יש בסך הכול (בהגדרות)`;
  return `<button class="ink card" style="text-align:right;font:inherit;color:inherit;width:100%" ${act('studyLog', { id: t.id })} aria-label="רישום התקדמות: ${esc(t.name)}">
      <div class="card-h"><div class="card-t">${esc(t.name)}</div>${badge('בקצב אישי')}</div>
      <div style="display:flex;align-items:baseline;gap:6px"><span class="big">${Math.round(trackPct(t) * 100)}%</span>
        <span class="sub">${sub}</span></div>
      ${bar(trackPct(t))}${t.total ? `<span class="sub">${esc(trackForecast(t))}</span>` : ''}</button>`;
}

/** Learning practised by time or by a tick (guitar, English…), not the general study time. */
export const PRACTICE_TYPES = ['minutes', 'hours', 'number', 'counter', 'check'];
export const practiceList = () => store.active((t) => t.domain === 'learn' && t.id !== 'study' && PRACTICE_TYPES.includes(t.type));
/** Minutes jump by 5 at least, so a practice session is two or three taps. */
const practiceStep = (t) => (t.type === 'minutes' ? Math.max(5, t.step || 1) : t.type === 'hours' ? (t.step || 10) : (t.step || 1));

function practiceRow(t, d) {
  if (t.type === 'check') return checkRow({ on: isDone(t, d), name: t.name, actAttr: act('toggleLearn', { id: t.id, d }) });
  const v = store.val(d, t.id);
  const shown = v === null || v === undefined || v === '' ? '' : fmtVal(t, v);
  const unit = t.type === 'minutes' ? 'דקות' : t.type === 'hours' ? 'שעות' : t.unit || '';
  const goal = store.goalOn(t, d);
  const goalMin = t.type === 'hours' ? goal * 60 : goal;
  const sub = goal ? `${unit} · יעד ${t.type === 'hours' ? goal : fmtNum(goal)}${isDone(t, d) ? ' ✓' : ''}` : unit;
  return `<div class="step-row"><div style="min-width:0"><div class="lbl">${esc(t.name)}</div><span class="sub">${esc(sub)}</span></div>
    <div class="step-ctl">
      <button class="step-btn" aria-label="הוספה: ${esc(t.name)}" ${act('practiceStep', { id: t.id, dir: 1 })}>+</button>
      <input class="step-val" inputmode="decimal" aria-label="${esc(t.name)}" value="${esc(shown)}" placeholder="0" data-in="practiceVal" data-id="${esc(t.id)}">
      <button class="step-btn" aria-label="הפחתה: ${esc(t.name)}" ${act('practiceStep', { id: t.id, dir: -1 })}>−</button>
    </div></div>${goal ? bar(Math.min(1, (Number(v) || 0) / goalMin)) : ''}`;
}

function practiceCard(d) {
  const list = practiceList();
  if (!list.length) return '';
  const steps = list.filter((t) => t.type !== 'check').map((t) => `+${practiceStep(t)}`);
  return `<div class="ink card" style="gap:6px">
    <div class="card-h"><div class="card-t">תרגול היום</div>${steps.length && steps.every((s) => s === steps[0]) ? badge(`${steps[0]} בכל לחיצה`) : ''}</div>
    ${list.map((t) => practiceRow(t, d)).join('<hr class="divider">')}</div>`;
}

export function render() {
  const d = today();
  const dl = dailyLearning();
  const done = dl.filter((t) => isDone(t, d)).length;
  const week = studyMinutes(weekDates(weekStart(d)));
  const tr = tracks();

  return `<main class="screen">
    ${header({ sub: `השבוע: ${fmtDuration(week)}`, title: 'לימוד', sticker: dl.length ? `${done}/${dl.length} היום` : '' })}
    <div class="col">
      ${dailyCard(d)}
      ${practiceCard(d)}
    </div>
    <div class="col">
      ${tr.map(trackCard).join('')}
      <button class="btn-primary" ${act('studyLog')}>רישום זמן לימוד</button>
      ${recentLogs('study', 4)}
    </div>
  </main>`;
}

export const actions = {
  toggleLearn(ds) {
    const t = store.tracker(ds.id), d = ds.d || today();
    store.setVal(d, ds.id, !isDone(t, d));
    scheduleSync();
  },
  studyLog(ds) { openStudy(ds.id || ''); },
  practiceStep(ds) {
    const t = store.tracker(ds.id);
    if (!t) return;
    const d = today();
    const nv = Math.max(0, (Number(store.val(d, t.id)) || 0) + Number(ds.dir) * practiceStep(t));
    store.setVal(d, t.id, nv || null);
    scheduleSync();
  },
};

export const inputs = {
  practiceVal(value, ds, el, ev) {
    if (ev !== 'change') return;
    const t = store.tracker(ds.id);
    if (!t) return;
    store.setVal(today(), t.id, parseVal(t, value));
    scheduleSync();
  },
};
