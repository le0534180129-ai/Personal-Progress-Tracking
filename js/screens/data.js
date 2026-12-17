// נתונים — period charts, habit heatmap and the week summary.

import { store } from '../store.js';
import { ui, setUi } from '../state.js';
import { esc, today, addDays, daysBetween, fmtDayMonth, fmtShort, fmtHM, fmtNum, fmtDuration, weekStart, parseIso, MONTHS, DAY_LETTERS, round, lastDays } from '../util.js';
import { header, badge, seg, act, openSheet, closeSheet } from '../ui.js';
import { periodLine, bars } from '../charts.js';
import { series, habitsOn, soulChecksOn, dayRatio, isDone, avgOf, sumRange, studyMinutes } from '../stats.js';

const PERIODS = [['week', 'שבוע', 7], ['month', 'חודש', 30], ['year', 'שנה', 365]];
const CHARTABLE = ['number', 'hours', 'counter', 'minutes', 'scale5', 'activity'];

function chartTracker() {
  const pick = store.tracker(store.local.dataChart);
  if (pick && !pick.deleted && CHARTABLE.includes(pick.type)) return pick;
  return store.trackers((t) => CHARTABLE.includes(t.type))[0];
}

function lineCard(from, days) {
  const t = chartTracker();
  if (!t) return '';
  const conv = (v) => (t.type === 'hours' ? Number(v) / 60 : Number(v));
  const pts = series(t.id).filter(([d]) => d >= from).map(([d, v]) => [daysBetween(from, d), conv(v)]).filter(([, v]) => !isNaN(v));
  let right = '', body;
  if (pts.length >= 2) {
    const diff = round(pts[pts.length - 1][1] - pts[0][1], 1);
    const unit = t.type === 'hours' ? 'שעות' : t.unit || '';
    right = badge(diff === 0 ? 'ללא שינוי' : `${diff < 0 ? 'ירידה' : 'עלייה'} ${Math.abs(diff)} ${unit}`.trim());
    body = periodLine(pts, { from, days, startLabel: fmtShort(from), endLabel: 'היום', label: `${t.name}: מ-${round(pts[0][1], 1)} ל-${round(pts[pts.length - 1][1], 1)}` });
  } else {
    body = '<div class="empty">אין עדיין מספיק נתונים בתקופה הזו.</div>';
  }
  return `<div class="ink card" style="padding-bottom:6px;gap:6px">
    <div class="card-h"><div class="grp"><div class="card-t">${esc(t.name)}</div><button class="btn-sm" ${act('pickChart')}>החלפה</button></div>${right}</div>${body}</div>`;
}

function barsCard(p, from) {
  const t = store.tracker('study');
  if (!t || t.deleted) return '';
  let slots, startLabel, title = 'דקות לימוד', tag;
  if (p === 'year') {
    const now = parseIso(today());
    slots = Array.from({ length: 12 }, (_, i) => {
      const m = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      const a = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`;
      const e = new Date(m.getFullYear(), m.getMonth() + 1, 0);
      const b = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
      return { v: sumRange('study', a, b) };
    });
    startLabel = MONTHS[(now.getMonth() + 1) % 12];
    title = 'דקות לימוד לפי חודש';
    tag = '12 חודשים';
  } else {
    const n = p === 'week' ? 7 : 30;
    const dates = lastDays(n);
    slots = dates.map((d) => ({ v: Number(store.val(d, 'study')) || 0 }));
    startLabel = fmtShort(dates[0]);
    tag = `${n} ימים`;
  }
  const total = slots.reduce((a, s) => a + s.v, 0);
  return `<div class="ink card" style="padding-bottom:6px;gap:6px">
    <div class="card-h"><div class="card-t">${title}</div>${badge(tag)}</div>
    ${total ? bars(slots, { startLabel, endLabel: p === 'year' ? 'החודש' : 'היום', label: `${title}: סה״כ ${fmtDuration(total)}` }) : '<div class="empty">עוד לא נרשם זמן לימוד בתקופה הזו.</div>'}</div>`;
}

function heatmap() {
  const t0 = today();
  const now = parseIso(t0);
  const y = now.getFullYear(), m = now.getMonth();
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0).getDate();
  let cells = DAY_LETTERS.map((l) => `<span class="wd">${l}</span>`).join('');
  cells += '<span></span>'.repeat(first.getDay());
  for (let day = 1; day <= last; day++) {
    const d = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    let cls = '';
    if (d === t0) cls = 'today';
    else if (d > t0) cls = 'future';
    else { const r = dayRatio(d, habitsOn(d)); cls = r === 1 ? 'full' : r > 0 ? 'part' : ''; }
    cells += `<span class="c ${cls}">${day}</span>`;
  }
  return `<div class="ink card">
    <div class="card-h"><div class="card-t">הרגלים · ${MONTHS[m]}</div>
      <div class="legend"><span><i style="background:#22d3ee"></i>הכול</span><span><i style="background:rgba(34,211,238,.45)"></i>חלק</span><span><i></i>מעט</span></div></div>
    <div class="cal" role="img" aria-label="עמידה בהרגלים ב${MONTHS[m]}">${cells}</div></div>`;
}

function weekSummary() {
  const t0 = today();
  const ws = weekStart(t0);
  const dates = [];
  for (let d = ws; d <= t0; d = addDays(d, 1)) dates.push(d);
  const stats = [];
  // Each day counts the habits it had: one added mid-week does not lower the
  // days before it, and one deleted keeps the days it was done.
  const share = (listOn) => {
    let tot = 0, done = 0;
    for (const d of dates) { const l = listOn(d); tot += l.length; done += l.filter((t) => isDone(t, d)).length; }
    return { tot, done };
  };
  const hb = share(habitsOn);
  if (hb.tot) stats.push(['הרגלים', `${Math.round((hb.done / hb.tot) * 100)}%`]);
  if (store.tracker('study') && !store.tracker('study').deleted) stats.push(['לימוד', fmtHM(studyMinutes(dates)), 'שעות']);
  const steps = store.tracker('steps');
  if (steps && steps.active) { const a = avgOf('steps', dates); stats.push(['צעדים', a == null ? '–' : fmtNum(a), 'ממוצע']); }
  const sleep = store.tracker('sleep');
  if (sleep && sleep.active) { const a = avgOf('sleep', dates); stats.push(['שינה', a == null ? '–' : fmtHM(a), 'ממוצע']); }
  const water = store.tracker('water');
  if (water && water.active) { const a = avgOf('water', dates); stats.push(['מים', a == null ? '–' : fmtNum(a, 1), 'כוסות']); }
  const actT = store.tracker('activity');
  if (actT && actT.active) stats.push(['אימונים', fmtNum(sumRange('activity', ws, t0), 1), 'ק״מ']);
  const soul = share(soulChecksOn);
  if (soul.tot) stats.push(['חשבון נפש', `${soul.done}/${soul.tot}`, 'סימונים']);
  return `<div class="ink card">
    <div class="card-h"><div class="card-t">סיכום השבוע</div>${badge(`${fmtShort(ws)}–${fmtShort(t0)}`)}</div>
    <div class="grid2" style="gap:10px">${stats.map(([l, v, s]) => `<div style="border:2px solid #111;border-radius:14px;background:#fff;padding:8px 10px">
      <div class="sub">${esc(l)}</div><div style="display:flex;align-items:baseline;gap:5px"><span class="big" style="font-size:24px">${esc(v)}</span>${s ? `<span class="sub">${esc(s)}</span>` : ''}</div></div>`).join('')}</div>
    <div class="note">סיכום מלא נשלח במייל במוצאי שבת.</div></div>`;
}

export function render() {
  const p = PERIODS.find((x) => x[0] === ui.period) || PERIODS[1];
  const days = p[2];
  const from = addDays(today(), -(days - 1));
  return `<main class="screen">
    ${header({ sub: p[0] === 'year' ? '12 החודשים האחרונים' : `${fmtDayMonth(from)} – ${fmtDayMonth(today())}`, title: 'נתונים', sticker: p[0] === 'year' ? 'שנה' : `${days} יום` })}
    ${seg(PERIODS.map(([id, l]) => [id, l]), p[0], 'period')}
    <div class="col">${lineCard(from, days)}${barsCard(p[0], from)}</div>
    <div class="col">${heatmap()}${weekSummary()}</div>
  </main>`;
}

export const actions = {
  period(ds) { setUi({ period: ds.v }); },
  pickChart() {
    openSheet('איזה גרף להציג?', () => {
      const list = store.trackers((t) => CHARTABLE.includes(t.type));
      const cur = chartTracker();
      return `<div class="chips">${list.map((t) => `<button class="chip" aria-pressed="${cur && cur.id === t.id}" ${act('setChart', { id: t.id })}>${esc(t.name)}</button>`).join('')}</div>`;
    });
  },
  setChart(ds) {
    store.local.dataChart = ds.id;
    store.persist();
    closeSheet();
    store.emit('ui');
  },
};
