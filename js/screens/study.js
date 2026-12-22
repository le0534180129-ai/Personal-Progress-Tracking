// לימוד — daily order (Sefaria), learning tracks, study time.

import { store } from '../store.js';
import { esc, today, weekStart, fmtDuration } from '../util.js';
import { header, badge, bar, checkRow, act } from '../ui.js';
import { dailyLearning, tracks, isDone, trackPos, trackPct, trackForecast, weekDates, studyMinutes } from '../stats.js';
import { openStudy, recentLogs } from './common.js';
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

export function render() {
  const d = today();
  const dl = dailyLearning();
  const done = dl.filter((t) => isDone(t, d)).length;
  const week = studyMinutes(weekDates(weekStart(d)));
  const tr = tracks();
  const [main, ...rest] = tr;

  const mainCard = main ? `<button class="ink card" style="text-align:right;font:inherit;color:inherit;width:100%" ${act('studyLog', { id: main.id })} aria-label="רישום התקדמות: ${esc(main.name)}">
      <div class="card-h"><div class="card-t">${esc(main.name)}</div>${badge('בקצב אישי')}</div>
      <div style="display:flex;align-items:baseline;gap:6px"><span class="big">${Math.round(trackPct(main) * 100)}%</span>
        <span class="sub">${trackPos(main)} מתוך ${main.total || 0} ${esc(main.unit || '')}</span></div>
      ${bar(trackPct(main))}<span class="sub">${esc(trackForecast(main))}</span></button>` : '';

  const restCard = rest.length ? `<div class="ink card">${rest.map((t) => `
      <button class="row" style="border:0;background:none;padding:0;width:100%;font:inherit;color:inherit;justify-content:space-between;min-height:32px" ${act('studyLog', { id: t.id })} aria-label="רישום התקדמות: ${esc(t.name)}">
        <span class="lbl">${esc(t.name)}</span><span class="sub">${trackPos(t)} / ${t.total || 0} ${esc(t.unit || '')}</span></button>
      ${bar(trackPct(t))}`).join('')}</div>` : '';

  return `<main class="screen">
    ${header({ sub: `השבוע: ${fmtDuration(week)}`, title: 'לימוד', sticker: dl.length ? `${done}/${dl.length} היום` : '' })}
    <div class="col">
      ${dailyCard(d)}
      ${mainCard}
    </div>
    <div class="col">
      ${restCard}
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
};
