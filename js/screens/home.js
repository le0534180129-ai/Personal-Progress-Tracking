// היום — rings, week chips, tiles and the weekly chart.

import { store } from '../store.js';
import { esc, today, fmtLong, fmtNum, fmtHM, weekStart, addDays, lastDays, dayLetter, DAY_LETTERS, round } from '../util.js';
import { header, badge, bar, act } from '../ui.js';
import { rings, weekLine } from '../charts.js';
import { habitList, habitsOn, dailyLearning, isDone, checkinStreak, dayRatio, sumRange, lastValue, trackPos, trackPct, goalProgress } from '../stats.js';
import { fmtVal, streakText, tasksCard } from './common.js';
import { isWeigh, weighCard } from './weigh.js';
import { shabbatBanner } from './backfill.js';

function movementPct(d) {
  const parts = [];
  const steps = store.tracker('steps');
  for (const t of store.active((x) => x.domain === 'fit')) {
    const goal = store.goalOn(t, d);
    if (t.type === 'activity' && goal) {
      const ws = weekStart(d);
      parts.push(Math.min(1, sumRange(t.id, ws, d) / (t.period === 'week' ? goal : goal * 7)));
    } else if (goal && ['number', 'counter', 'minutes'].includes(t.type)) {
      parts.push(Math.min(1, (Number(store.val(d, t.id)) || 0) / goal));
    }
  }
  if (!parts.length && steps) return 0;
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
}

function tile(t, d) {
  const v = store.val(d, t.id);
  let big = '–', sub = '', pct = null;
  switch (t.type) {
    case 'number':
      if (t.goal) { big = fmtVal(t, v); sub = `מתוך ${fmtNum(t.goal)}`; pct = (Number(v) || 0) / t.goal; }
      else { const lv = lastValue(t.id, d); big = lv ? fmtNum(lv.v, t.decimals || 0) : '–'; sub = t.unit; }
      break;
    case 'counter':
      big = `${Number(v) || 0}${t.goal ? '/' + t.goal : ''}`; sub = t.unit; pct = t.goal ? (Number(v) || 0) / t.goal : null; break;
    case 'hours':
      big = fmtHM(v); sub = 'שעות'; pct = t.goal ? (Number(v) || 0) / (t.goal * 60) : null; break;
    case 'minutes':
      big = fmtNum(v || 0); sub = 'דקות'; pct = t.goal ? (Number(v) || 0) / t.goal : null; break;
    case 'activity': {
      const s = sumRange(t.id, weekStart(d), d);
      big = fmtNum(s, 1); sub = t.goal ? `מתוך ${t.goal} ק״מ` : 'ק״מ השבוע'; pct = t.goal ? s / t.goal : null; break;
    }
    case 'track':
      big = `${Math.round(trackPct(t) * 100)}%`; sub = `${trackPos(t)}/${t.total || 0} ${t.unit || ''}`; pct = trackPct(t); break;
    case 'goal': { const g = goalProgress(t); big = `${Math.round(g.pct * 100)}%`; sub = 'מהיעד'; pct = g.pct; break; }
    case 'check': case 'daily': big = isDone(t, d) ? '✓' : '–'; sub = 'היום'; break;
    case 'scale5': big = v ? String(v) : '–'; sub = 'מתוך 5'; pct = v ? v / 5 : null; break;
    default: big = v ? String(v) : '–';
  }
  return `<button class="ink tile" ${act('go', { tab: t.domain === 'learn' ? 'study' : 'update' })} aria-label="${esc(t.name)}: ${esc(big)} ${esc(sub)}">
    <div class="lbl">${esc(t.name)}</div>
    <div class="v"><span class="big">${esc(big)}</span><span class="sub">${esc(sub)}</span></div>
    ${pct != null ? bar(pct) : ''}</button>`;
}

function chartCard(d) {
  const t = store.active((x) => x.homeChart && ['number', 'hours', 'counter', 'minutes'].includes(x.type))[0];
  if (!t) return '';
  if (isWeigh(t)) return weighCard(t);
  const days = lastDays(7, d);
  const slots = days.map((x) => {
    const v = store.val(x, t.id);
    const n = v === null || v === undefined || v === '' ? null : Number(v);
    return { label: dayLetter(x), v: n == null ? null : (t.type === 'hours' ? n / 60 : n) };
  });
  const vals = slots.filter((s) => s.v != null);
  let right = '';
  let body;
  if (vals.length >= 2) {
    const diff = round(vals[vals.length - 1].v - vals[0].v, t.decimals || 1);
    right = badge(diff === 0 ? 'ללא שינוי' : diff < 0 ? `ירידה ${Math.abs(diff)}` : `עלייה ${diff}`);
    body = weekLine(slots, `${t.name} בשבוע האחרון: מ-${vals[0].v} ל-${vals[vals.length - 1].v}`);
  } else {
    body = `<div class="empty">צריך לפחות שתי מדידות השבוע כדי להציג גרף. מוסיפים ב"עדכון".</div>`;
  }
  return `<div class="ink card" style="padding-bottom:4px;gap:4px"><div class="card-h"><div class="card-t">${esc(t.name)} השבוע</div>${right}</div>${body}</div>`;
}

export function render() {
  const d = today();
  const hb = habitList();
  const hbDone = hb.filter((t) => isDone(t, d)).length;
  const dl = dailyLearning();
  const dlDone = dl.filter((t) => isDone(t, d)).length;
  const move = movementPct(d);
  const ringList = [
    { pct: move, color: '#facc15', name: 'תנועה', text: `${Math.round(move * 100)}%` },
    { pct: hb.length ? hbDone / hb.length : 0, color: '#22d3ee', name: 'הרגלים', text: `${hbDone}/${hb.length}` },
    { pct: dl.length ? dlDone / dl.length : 0, color: '#ffffff', name: 'לימוד', text: `${dlDone}/${dl.length}` },
  ];
  const legend = ringList.map((r) => `<div class="row" style="min-height:0;gap:8px;font-size:15px;font-weight:500">
      <span aria-hidden="true" style="width:12px;height:12px;border-radius:4px;background:${r.color};border:2px solid #111;flex:none"></span>
      <span class="grow">${r.name}</span><b>${r.text}</b></div>`).join('');

  const ws = weekStart(d);
  const chipsHtml = Array.from({ length: 7 }, (_, i) => {
    const x = addDays(ws, i);
    let cls = '';
    if (x === d) cls = 'today';
    else if (x < d) { const r = dayRatio(x, habitsOn(x)); cls = r === 1 ? 'full' : r > 0 ? 'part' : ''; }
    return `<span class="daychip ${cls}" title="${esc(fmtLong(x))}">${DAY_LETTERS[i]}</span>`;
  }).join('');

  const tiles = store.active((t) => t.onHome).map((t) => tile(t, d)).join('');

  return `<main class="screen">
    ${header({ sub: fmtLong(d), title: 'היום שלך', sticker: streakText(checkinStreak(d)) })}
    <div class="col">
      ${shabbatBanner()}
      <div class="ink card" style="gap:10px">
        <div class="card-h"><div class="card-t">הרגלים היום</div>${badge(`${hbDone} מתוך ${hb.length}`)}</div>
        <div style="display:flex;align-items:center;gap:14px">${rings(ringList, ringList.map((r) => `${r.name} ${r.text}`).join(', '))}
          <div style="flex:1;display:flex;flex-direction:column;gap:8px">${legend}</div></div>
        <div class="days" role="img" aria-label="השבוע: ימים כחולים הם ימים שעמדת בהם בהרגלים">${chipsHtml}</div>
      </div>
      ${tiles ? `<div class="grid2">${tiles}</div>` : `<div class="ink card"><div class="empty">אין משבצות במסך היום. אפשר להוסיף בהגדרות ← עריכת מעקב ← "משבצת במסך היום".</div></div>`}
    </div>
    <div class="col">
      ${tasksCard(d)}
      ${chartCard(d)}
    </div>
  </main>`;
}
