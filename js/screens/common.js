// Shared formatting and the sheets used from more than one screen.

import { store } from '../store.js';
import { ui, setUi } from '../state.js';
import { TYPES } from '../defaults.js';
import { esc, fmtHM, fmtNum, today, addDays, weekStart, fmtShort, fmtLong, daysBetween, parseIso, DAY_NAMES, uid, round } from '../util.js';
import { act, seg, chips, badge, checkRow, openSheet, closeSheet, refreshSheet, toast } from '../ui.js';
import { tracks, trackPos, logs, recomputeDay, lastValue, taskList, isDone, isMet, isPeriodic, timesOf, weekDone, lastDone } from '../stats.js';
import { scheduleSync } from '../sync.js';

export const NUMERIC = ['number', 'counter', 'hours', 'minutes', 'activity', 'scale5'];

/** Value as shown in big numbers. */
export function fmtVal(t, v) {
  if (v === null || v === undefined || v === '') return '–';
  switch (t.type) {
    case 'hours': return fmtHM(v);
    case 'number': return fmtNum(v, t.decimals || 0);
    case 'minutes': case 'counter': return fmtNum(v, 0);
    case 'activity': return fmtNum(v, 1);
    case 'check': case 'daily': return v ? '✓' : '–';
    default: return String(v);
  }
}

/** Parse what the user typed into a stepper/field. */
export function parseVal(t, s) {
  s = String(s ?? '').trim().replace(/,/g, '');
  if (s === '' || s === '–') return null;
  if (t.type === 'hours') {
    const m = s.match(/^(\d{1,2})[:.](\d{1,2})$/);
    if (m && s.includes(':')) return Number(m[1]) * 60 + Number(m[2]);
    const h = Number(s);
    return isNaN(h) ? null : Math.round(h * 60);
  }
  const n = Number(s);
  return isNaN(n) ? null : n;
}

export function trackerSub(t) {
  const parts = [TYPES[t.type] || t.type];
  if (t.type === 'track') parts.push(`${t.total || 0} ${t.unit || ''}`.trim());
  else if (t.type === 'daily') parts.push('מתעדכן מ-Sefaria');
  else if (t.type === 'goal') parts.push(`יעד ${fmtNum(t.target)}${t.deadline ? ' · עד ' + fmtShort(t.deadline) : ''}`);
  else {
    if (t.unit) parts.push(t.unit);
    if (t.goal) parts.push(`יעד ${t.type === 'hours' ? t.goal : fmtNum(t.goal)}${t.period === 'week' ? ' בשבוע' : ''}`);
  }
  if (t.type === 'check' && isPeriodic(t)) parts.push(freqText(t));
  if (t.source === 'health') parts.push('מאפל בריאות');
  return parts.join(' · ');
}

export const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
export const streakText = (n) => (n === 0 ? 'מתחילים היום' : n === 1 ? 'רצף יום אחד' : `רצף ${n} ימים`);

// ---------------------------------------------------------------- weekly / every-second-day tasks
export function freqText(t) {
  if (t.freq === 'alt') return 'פעם ביומיים';
  if (t.freq !== 'week') return 'כל יום';
  const n = timesOf(t);
  return n === 1 ? 'פעם בשבוע' : n === 2 ? 'פעמיים בשבוע' : `${n} פעמים בשבוע`;
}
const dayAgo = (last, d) => {
  const n = daysBetween(last, d);
  return n === 0 ? 'נעשה' : n === 1 ? 'נעשה אתמול' : n === 2 ? 'נעשה שלשום' : `לפני ${n} ימים`;
};
/** Where the task stands on day d. */
export function taskMeta(t, d) {
  if (t.freq === 'week') {
    const done = weekDone(t, d), n = timesOf(t);
    if (n > 1) return `${done.length} מתוך ${n} השבוע`;
    if (!done.length) return 'עוד לא השבוע';
    const last = done[done.length - 1];
    return last === d ? 'נעשה השבוע' : `נעשה ביום ${DAY_NAMES[parseIso(last).getDay()]}`;
  }
  const last = lastDone(t, d);
  return last ? dayAgo(last, d) : 'פעם ביומיים';
}
export const taskRow = (t, d, actName = 'toggle') => checkRow({
  on: isDone(t, d), soft: isMet(t, d), name: t.name, meta: taskMeta(t, d), actAttr: act(actName, { id: t.id, d }),
});
export function tasksCard(d) {
  const list = taskList();
  if (!list.length) return '';
  const met = list.filter((t) => isMet(t, d)).length;
  return `<div class="ink card tight">
    <div class="card-h"><div class="card-t">מטלות השבוע</div>${badge(`${met} מתוך ${list.length}`)}</div>
    ${list.map((t) => taskRow(t, d)).join('')}</div>`;
}

// ---------------------------------------------------------------- workout sheet
const SPORTS = [['run', 'ריצה'], ['walk', 'הליכה'], ['bike', 'אופניים']];
const FEELS = [['hard', 'קשה'], ['good', 'טוב'], ['great', 'מצוין']];

export function openWorkout() {
  ui.draft = { sport: 'run', km: '', minutes: '', feel: 'good', date: ui.date || today() };
  openSheet('רישום אימון', renderWorkout);
}
function paceText(d) {
  const km = Number(String(d.km).replace(',', '.')), min = Number(d.minutes);
  if (!(km > 0 && min > 0)) return '';
  if (d.sport === 'bike') return `${round(km / (min / 60), 1)} קמ״ש`;
  const sec = Math.round((min / km) * 60);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} דק׳ לק״מ`;
}
const paceRow = (pace) => (pace ? `<span class="grow sub">קצב</span><b>${esc(pace)}</b>` : '');
function renderWorkout() {
  const d = ui.draft;
  return `${seg(SPORTS, d.sport, 'draft', { k: 'sport' })}
    <div class="grid2">
      <div class="field"><label for="w-km">מרחק (ק״מ)</label><input id="w-km" class="inp" inputmode="decimal" dir="ltr" value="${esc(d.km)}" data-in="draft" data-k="km"></div>
      <div class="field"><label for="w-min">זמן (דקות)</label><input id="w-min" class="inp" inputmode="numeric" dir="ltr" value="${esc(d.minutes)}" data-in="draft" data-k="minutes"></div>
    </div>
    <div class="row" id="w-pace" aria-live="polite">${paceRow(paceText(d))}</div>
    <div class="field"><div class="flabel">איך הרגשת?</div>${chips(FEELS, d.feel, 'draft', { k: 'feel' })}</div>
    <div class="field"><label for="w-date">תאריך</label><input id="w-date" class="inp" type="date" value="${esc(d.date)}" max="${today()}" data-in="draft" data-k="date"></div>
    <button class="btn-primary" ${act('saveWorkout')}>שמירה</button>`;
}

// ---------------------------------------------------------------- study sheet
/** Learning measured in time on its own tracker (guitar, English…), not the general study time. */
const timedLearning = () => store.active((t) => t.domain === 'learn' && t.id !== 'study' && ['minutes', 'hours'].includes(t.type));
const isTimed = (t) => !!t && t.domain === 'learn' && t.id !== 'study' && ['minutes', 'hours'].includes(t.type);

export function openStudy(trackId = '') {
  const t = trackId ? store.tracker(trackId) : tracks()[0];
  ui.draft = { track: t ? t.id : '', minutes: '', pos: '', note: '', date: ui.date || today() };
  openSheet('רישום זמן לימוד', renderStudy);
}
function renderStudy() {
  const d = ui.draft;
  const sel = d.track ? store.tracker(d.track) : null;
  const t = sel && sel.type === 'track' ? sel : null;
  const opts = [['', 'לימוד כללי (בלי מסלול)'], ...tracks().map((x) => [x.id, x.name]), ...timedLearning().map((x) => [x.id, x.name])];
  return `<div class="field"><label for="s-track">מה למדת?</label><select id="s-track" data-in="draft" data-k="track" data-rerender="1">
      ${opts.map(([id, n]) => `<option value="${esc(id)}" ${id === d.track ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    <div class="grid2">
      <div class="field"><label for="s-min">זמן (דקות)</label><input id="s-min" class="inp" inputmode="numeric" dir="ltr" value="${esc(d.minutes)}" data-in="draft" data-k="minutes"></div>
      ${t ? `<div class="field"><label for="s-pos">הגעתי עד (${esc(t.unit || '')})</label><input id="s-pos" class="inp" inputmode="decimal" dir="ltr" placeholder="${esc(String(trackPos(t)))}" value="${esc(d.pos)}" data-in="draft" data-k="pos"></div>` : '<div></div>'}
    </div>
    ${t ? `<div class="note">עכשיו: ${esc(String(trackPos(t)))} מתוך ${esc(String(t.total || 0))} ${esc(t.unit || '')}</div>` : ''}
    ${isTimed(sel) ? `<div class="note">הדקות יתווספו ל"${esc(sel.name)}" ביום שבחרת.</div>` : `<div class="field"><label for="s-note">הערה</label><input id="s-note" class="inp" placeholder="לא חובה" value="${esc(d.note)}" data-in="draft" data-k="note"></div>`}
    <div class="field"><label for="s-date">תאריך</label><input id="s-date" class="inp" type="date" value="${esc(d.date)}" max="${today()}" data-in="draft" data-k="date"></div>
    <button class="btn-primary" ${act('saveStudy')}>שמירה</button>`;
}

// ---------------------------------------------------------------- date picker
export function openDatePicker() {
  openSheet('לאיזה יום?', () => {
    const t = today();
    const opts = [[t, 'היום'], [addDays(t, -1), 'אתמול'], [addDays(t, -2), 'שלשום']];
    return `${chips(opts, ui.date, 'pickDate')}
      <div class="field"><label for="pick-date">תאריך אחר</label><input id="pick-date" class="inp" type="date" max="${t}" value="${esc(ui.date)}" data-in="pickDate"></div>
      <div class="note">הנתונים יישמרו ל${esc(fmtLong(ui.date))}</div>`;
  });
}

// ---------------------------------------------------------------- weekly rating
export function openRating(areaId) {
  const a = store.config.areas.find((x) => x.id === areaId);
  if (!a) return;
  const week = weekStart(today());
  openSheet(`דירוג השבוע: ${a.name}`, () => {
    const cur = store.get(`w|${week}|${areaId}`);
    const btns = Array.from({ length: 10 }, (_, i) => i + 1)
      .map((n) => `<button aria-pressed="${cur === n}" ${act('rate', { area: areaId, v: n })}>${n}</button>`).join('');
    return `<div class="sub">1 = רע מאוד, 10 = מצוין · השבוע שהתחיל ב-${fmtShort(week)}</div><div class="scale ten">${btns}</div>`;
  });
}

// ---------------------------------------------------------------- shared actions
export const actions = {
  draft(ds) { ui.draft[ds.k] = ds.v; refreshSheet(); },
  pickDate(ds) { setUi({ date: ds.v }); closeSheet(); },
  rate(ds) {
    store.set(`w|${weekStart(today())}|${ds.area}`, Number(ds.v));
    closeSheet();
    toast('הדירוג נשמר');
    scheduleSync();
  },
  saveWorkout() {
    const d = ui.draft;
    const km = Number(String(d.km).replace(',', '.'));
    const minutes = Number(d.minutes) || 0;
    if (!(km > 0) && !(minutes > 0)) { toast('צריך למלא מרחק או זמן'); return; }
    const id = uid('l');
    store.set(`l|${id}`, { date: d.date, kind: 'workout', sport: d.sport, km: km || 0, minutes, feel: d.feel, t: Date.now() }, { silent: true });
    recomputeDay(d.date);
    store.persist();
    closeSheet();
    store.emit('data');
    toast('האימון נשמר');
    scheduleSync();
  },
  saveStudy() {
    const d = ui.draft;
    const minutes = Number(d.minutes) || 0;
    const sel = d.track ? store.tracker(d.track) : null;
    if (isTimed(sel)) {
      if (!(minutes > 0)) { toast('צריך למלא כמה דקות'); return; }
      store.setVal(d.date, sel.id, (Number(store.val(d.date, sel.id)) || 0) + minutes, { silent: true });
      closeSheet();
      store.emit('data');
      toast(`נוספו ${minutes} דקות ל${sel.name}`);
      scheduleSync();
      return;
    }
    const pos = d.pos === '' ? null : Number(String(d.pos).replace(',', '.'));
    if (!minutes && pos == null) { toast('צריך למלא זמן או עד איפה הגעת'); return; }
    const id = uid('l');
    store.set(`l|${id}`, { date: d.date, kind: 'study', track: d.track, minutes, pos, note: d.note, t: Date.now() }, { silent: true });
    if (d.track && pos != null && !isNaN(pos)) {
      const cur = store.get(`cur|${d.track}`);
      if (!cur || !cur.date || d.date >= cur.date) store.set(`cur|${d.track}`, { pos, date: d.date }, { silent: true });
      store.setVal(d.date, d.track, pos, { silent: true });
    }
    recomputeDay(d.date);
    store.persist();
    closeSheet();
    store.emit('data');
    toast('הלימוד נשמר');
    scheduleSync();
  },
  deleteLog(ds) {
    const k = `l|${ds.id}`;
    const v = store.get(k);
    if (!v || !confirm('למחוק את הרישום הזה?')) return;
    store.set(k, { ...v, deleted: true }, { silent: true });
    recomputeDay(v.date);
    store.persist();
    store.emit('data');
    scheduleSync();
  },
  closeSheet() { closeSheet(); },
};

export const inputs = {
  draft(value, ds, el, ev) {
    ui.draft[ds.k] = value;
    if (ds.k === 'km' || ds.k === 'minutes') {
      const el2 = document.getElementById('w-pace');
      if (el2) el2.innerHTML = paceRow(paceText(ui.draft));
    }
    if (ev === 'change' && ds.rerender) refreshSheet();
  },
  pickDate(value, ds, el, ev) {
    if (ev === 'change' && value) { setUi({ date: value > today() ? today() : value }); closeSheet(); }
  },
};

/** Recent log list (workouts or study), with delete buttons. */
export function recentLogs(kind, n = 5) {
  const list = logs().filter((l) => l.kind === kind).slice(0, n);
  if (!list.length) return '';
  const rows = list.map((l) => {
    let text;
    if (kind === 'workout') {
      const sport = { run: 'ריצה', walk: 'הליכה', bike: 'אופניים' }[l.sport] || 'אימון';
      text = `${sport}${l.km ? ` · ${fmtNum(l.km, 1)} ק״מ` : ''}${l.minutes ? ` · ${l.minutes} דק׳` : ''}`;
    } else {
      const t = l.track ? store.tracker(l.track) : null;
      text = `${t ? t.name : 'לימוד'}${l.minutes ? ` · ${l.minutes} דק׳` : ''}${l.pos != null ? ` · עד ${l.pos}` : ''}`;
    }
    return `<div class="row"><div class="grow"><div class="lbl">${esc(text)}</div><div class="sub">${esc(fmtLong(l.date))}</div></div>
      <button class="x-btn" aria-label="מחיקת הרישום" ${act('deleteLog', { id: l.id })}>×</button></div>`;
  }).join('<hr class="divider">');
  return `<div class="ink card tight"><div class="card-h"><div class="card-t">רישומים אחרונים</div></div>${rows}</div>`;
}

export { lastValue };
