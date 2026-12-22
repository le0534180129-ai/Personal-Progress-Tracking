// מטרות — two views behind one tab: goals & habits, and חשבון נפש.

import { store } from '../store.js';
import { ui, setUi } from '../state.js';
import { esc, today, fmtLong, fmtShort, fmtNum, weekStart, lastDays, dayLetter, uid } from '../util.js';
import { header, badge, bar, checkRow, act, seg, chips, openSheet, closeSheet, refreshSheet, toast } from '../ui.js';
import { habitList, taskList, goals, isDone, isMet, isPeriodic, streak, checkinStreak, goalProgress } from '../stats.js';
import { openRating, streakText, freqText, taskMeta, NUMERIC } from './common.js';
import { FREQS } from '../defaults.js';
import { scheduleSync, syncNow } from '../sync.js';

const VIEWS = [['goals', 'מטרות'], ['nefesh', 'חשבון נפש']];
const editBtn = (on, key, extra = {}) =>
  `<button class="btn-sm ${on ? 'y' : ''}" ${act('toggleEdit', { k: key, ...extra })}>${on ? 'סיום עריכה' : 'עריכה'}</button>`;
const inlineAdd = (draftKey, placeholder, actName, extra = {}) =>
  `<div class="inline-add"><input class="inp" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" value="${esc(ui.draft[draftKey] || '')}" data-in="draftText" data-k="${esc(draftKey)}" data-enter="${esc(actName)}" ${Object.entries(extra).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>
   <button class="btn" ${act(actName, extra)}>הוספה</button></div>`;
const xBtn = (id, name) => `<button class="x-btn" aria-label="הסרת ${esc(name)}" ${act('removeTracker', { id })}>×</button>`;

// ================================================================ goals view
function habitsCard() {
  const ed = ui.editHabits;
  const days = lastDays(7);
  const row = (t) => (ed
    ? `<div class="row"><span class="grow lbl">${esc(t.name)}</span>${xBtn(t.id, t.name)}</div>`
    : `<div class="row" style="justify-content:space-between;min-height:32px"><span><span class="lbl">${esc(t.name)}</span>${isPeriodic(t) ? `<span class="sub" style="display:block">${esc(freqText(t))}</span>` : ''}</span>
        <span style="display:flex;align-items:center;gap:8px"><span class="sq" aria-hidden="true">${days.map((d) => `<span class="${isDone(t, d) ? 'on' : ''}"></span>`).join('')}</span>
        <b style="font-size:15px;min-width:24px;text-align:left" aria-label="רצף ${streak(t)}">${streak(t)}</b></span></div>`);
  const tasks = taskList();
  const rows = habitList().map(row).join('') + (tasks.length ? '<hr class="divider">' + tasks.map(row).join('') : '');
  return `<div class="ink card">
    <div class="card-h"><div class="card-t">הרגלים · 7 ימים</div>${editBtn(ed, 'editHabits')}</div>
    ${rows || '<div class="empty">אין עדיין הרגלים.</div>'}
    ${ed ? inlineAdd('newHabit', 'הרגל חדש…', 'addHabit') : ''}</div>`;
}

function goalsCard() {
  const list = goals();
  const ed = ui.editGoals;
  const rows = list.map((g) => {
    const p = goalProgress(g);
    return `<div style="display:flex;flex-direction:column;gap:6px">
      <div class="row" style="justify-content:space-between;min-height:${ed ? 44 : 28}px">
        <button style="border:0;background:none;padding:0;font:inherit;color:inherit;text-align:right;flex:1" class="lbl" ${act('goalSheet', { id: g.id })}>${esc(g.name)}</button>
        <span class="sub">${g.deadline ? 'עד ' + fmtShort(g.deadline) : ''} · ${Math.round(p.pct * 100)}%</span>${ed ? xBtn(g.id, g.name) : ''}</div>
      ${bar(p.pct)}</div>`;
  }).join('');
  return `<div class="ink card">
    <div class="card-h"><div class="card-t">יעדים עם תאריך</div>${editBtn(ed, 'editGoals')}</div>
    ${rows || '<div class="empty">אין עדיין יעדים.</div>'}
    ${ed ? `<button class="btn-dashed" ${act('goalSheet')}>+ יעד חדש</button>` : ''}</div>`;
}

function ratingCard() {
  const areas = store.areas();
  const week = weekStart(today());
  const rows = areas.map((a) => {
    const v = store.get(`w|${week}|${a.id}`);
    return `<button class="rate-row" ${act('rateArea', { id: a.id })} aria-label="דירוג ${esc(a.name)}: ${v || 'עוד לא דורג'}">
      <span>${esc(a.name)}</span>${bar(v ? v / 10 : 0)}<b>${v || '–'}</b></button>`;
  }).join('');
  return `<div class="ink card">
    <div class="card-h"><div class="card-t">דירוג השבוע</div>${badge('1–10')}</div>
    ${rows || '<div class="empty">אין תחומים לדירוג. מוסיפים בהגדרות.</div>'}
    <div class="note">לחיצה על תחום פותחת דירוג. את התחומים קובעים בהגדרות.</div></div>`;
}

function goalsView() {
  return `${header({ sub: 'הכול ניתן להוספה, עריכה ומחיקה', title: 'מטרות', sticker: streakText(checkinStreak()) })}
    ${seg(VIEWS, ui.goalsView, 'goalsView')}
    <div class="col">${habitsCard()}${goalsCard()}</div>
    <div class="col">${ratingCard()}<button class="btn-primary" ${act('newThing')}>+ מטרה או הרגל חדש</button></div>`;
}

// ================================================================ nefesh view
const middot = () => store.active((t) => t.domain === 'soul' && t.type === 'scale5');
const texts = () => store.active((t) => t.domain === 'soul' && t.type === 'text');
const groupItems = (gid) => store.active((t) => t.domain === 'soul' && (t.group || '') === gid && ['check', 'counter'].includes(t.type));

function weeklyMiddah() {
  const list = middot();
  if (!list.length) return '';
  const week = weekStart(today());
  const wmId = store.get(`wm|${week}`);
  const wm = list.find((m) => m.id === wmId) || list[0];
  const days = lastDays(7);
  const chipsHtml = days.map((d, i) => {
    const v = store.val(d, wm.id);
    const last = i === days.length - 1;
    return `<span class="scorechip"><b class="${last ? 'today' : v ? 'on' : ''}">${v || '–'}</b><small>${last ? 'היום' : dayLetter(d)}</small></span>`;
  }).join('');
  return `<div class="ink card" style="gap:10px">
    <div class="card-h"><div class="lbl">המידה של השבוע</div><button class="btn-sm" ${act('pickMiddah')}>${ui.pickMiddah ? 'סגירה' : 'החלפה'}</button></div>
    <div style="font-size:28px;font-weight:700;line-height:1.1">${esc(wm.name)}</div>
    ${ui.pickMiddah ? `<div class="chips">${list.map((m) => `<button class="chip" aria-pressed="${m.id === wm.id}" ${act('setMiddah', { id: m.id })}>${esc(m.name)}</button>`).join('')}</div>` : ''}
    <div class="days" role="img" aria-label="ציוני ${esc(wm.name)} בשבוע האחרון">${chipsHtml}</div></div>`;
}

function itemRow(t, ed, d) {
  if (ed) return `<div class="row"><span class="grow lbl">${esc(t.name)}</span>${xBtn(t.id, t.name)}</div>`;
  if (t.type === 'counter') {
    const v = Number(store.val(d, t.id)) || 0;
    return `<div class="row"><span class="grow lbl">${esc(t.name)}</span>
      <button class="step-btn" aria-label="הוספה: ${esc(t.name)}" ${act('soulCount', { id: t.id, dir: 1, d })}>+</button>
      <b style="min-width:28px;text-align:center;font-size:20px">${v}</b>
      <button class="step-btn" aria-label="הפחתה: ${esc(t.name)}" ${act('soulCount', { id: t.id, dir: -1, d })}>−</button></div>`;
  }
  const s = streak(t, d);
  const per = isPeriodic(t);
  return checkRow({
    on: isDone(t, d), soft: per && isMet(t, d), name: t.name, meta: per ? taskMeta(t, d) : s ? `רצף ${s}` : '', actAttr: act('soulToggle', { id: t.id, d }),
  });
}

function groupCard(g, d = today(), canEdit = true) {
  const items = groupItems(g.id);
  const ed = canEdit && !!ui.editGroups[g.id];
  const done = items.filter((t) => t.type === 'check' && isMet(t, d)).length;
  const checks = items.filter((t) => t.type === 'check').length;
  const title = ed
    ? `<input class="inp" style="height:40px;font-size:17px;font-weight:700" aria-label="שם הקבוצה" value="${esc(g.title)}" data-in="groupTitle" data-id="${esc(g.id)}">`
    : `<div class="card-t">${esc(g.title)}</div>${checks ? badge(`${done} מתוך ${checks}`) : ''}`;
  return `<div class="ink card tight">
    <div class="card-h" style="margin-bottom:4px"><div class="grp" style="flex:${ed ? 1 : 'none'}">${title}</div>${canEdit ? editBtn(ed, 'group', { id: g.id }) : ''}</div>
    ${items.map((t) => itemRow(t, ed, d)).join('') || '<div class="empty">הקבוצה ריקה.</div>'}
    ${ed ? `${inlineAdd('newItem_' + g.id, 'פריט חדש…', 'addItem', { group: g.id })}
      <button class="link-btn" style="margin-top:4px" ${act('deleteGroup', { id: g.id })}>מחיקת כל הקבוצה</button>` : ''}</div>`;
}

function middotCard(d = today(), canEdit = true) {
  const list = middot();
  const ed = canEdit && ui.editMiddot;
  const week = weekStart(d);
  const wmId = store.get(`wm|${week}`) || (list[0] && list[0].id);
  const rows = list.map((m) => {
    if (ed) return `<div class="row"><span class="grow lbl b">${esc(m.name)}</span>${xBtn(m.id, m.name)}</div>`;
    const v = store.val(d, m.id);
    return `<div style="display:flex;flex-direction:column;gap:6px">
      <div style="display:flex;align-items:center;gap:8px"><span class="lbl b">${esc(m.name)}</span>${m.id === wmId ? '<span class="badge y" style="font-size:11px;padding:0 6px;border-radius:7px">של השבוע</span>' : ''}</div>
      <div class="scale" role="group" aria-label="${esc(m.name)}">${[1, 2, 3, 4, 5].map((n) => `<button aria-pressed="${v === n}" ${act('score', { id: m.id, v: n, d })}>${n}</button>`).join('')}</div></div>`;
  }).join('');
  return `<div class="ink card" style="gap:10px">
    <div class="card-h"><div class="grp"><div class="card-t">מידות</div>${badge('1–5')}</div>${canEdit ? editBtn(ed, 'editMiddot') : ''}</div>
    ${ed ? '' : `<div class="sub">${d === today() ? 'כמה הצלחתי היום' : 'כמה הצלחתי ביום הזה'}? 1 = קשה, 5 = מצוין</div>`}
    ${rows || '<div class="empty">אין מידות.</div>'}
    ${ed ? inlineAdd('newMiddah', 'מידה חדשה…', 'addMiddah') : ''}</div>`;
}

function textCard(d = today()) {
  const list = texts();
  if (!list.length) return '';
  return `<div class="ink card">
    <div class="card-t">שתי שורות לסיום</div>
    ${list.map((t) => `<div class="field"><label for="tx-${esc(t.id)}">${esc(t.name)}</label>
      <textarea id="tx-${esc(t.id)}" rows="2" placeholder="משפט או שניים" data-in="soulText" data-id="${esc(t.id)}" data-d="${d}">${esc(store.val(d, t.id) || '')}</textarea></div>`).join('')}</div>`;
}

/** All of חשבון נפש for a past day, without the editing buttons. */
export function soulCards(d) {
  const groups = store.groups().filter((g) => groupItems(g.id).length);
  if (groupItems('').length) groups.push({ id: '', title: 'עוד' });
  return groups.map((g) => groupCard(g, d, false)).join('') + (middot().length ? middotCard(d, false) : '') + textCard(d);
}

function nefeshView() {
  const groups = store.groups();
  const firstItem = groups.length ? groupItems(groups[0].id).find((t) => t.type === 'check') : null;
  const s = firstItem ? streak(firstItem) : 0;
  const sticker = s ? `${firstItem.name} · רצף ${s}` : streakText(checkinStreak());
  const loose = groupItems('');
  return `${header({ sub: fmtLong(today()), title: 'חשבון נפש', sticker })}
    ${seg(VIEWS, ui.goalsView, 'goalsView')}
    <div class="col">${weeklyMiddah()}${groups.map((g) => groupCard(g)).join('')}
      ${loose.length ? groupCard({ id: '', title: 'עוד' }) : ''}</div>
    <div class="col">${middotCard()}${textCard()}
      ${ui.addingGroup ? `<div class="ink card">${inlineAdd('newGroup', 'שם הקבוצה, למשל: קבלות טובות', 'addGroup')}</div>`
        : `<button class="btn-dashed" ${act('addingGroup')}>+ קבוצה חדשה</button>`}
      <button class="btn-primary" ${act('saveNefesh')}>שמירה</button></div>`;
}

export function render() {
  return `<main class="screen">${ui.goalsView === 'nefesh' ? nefeshView() : goalsView()}</main>`;
}

// ================================================================ goal sheet
function openGoalSheet(id) {
  const g = id ? store.tracker(id) : null;
  ui.draft = g
    ? { id: g.id, kind: 'goal', name: g.name, target: g.target ?? '', unit: g.unit || '', deadline: g.deadline || '', link: g.link || '', since: g.since || '', start: g.start ?? '', manual: '' }
    : { id: '', kind: 'goal', name: '', target: '', unit: '', deadline: '', link: '', since: today(), start: '', manual: '', freq: 'day', times: '1' };
  openSheet(g ? 'עריכת יעד' : 'מטרה או מטלה חדשה', renderGoalSheet);
}
function renderGoalSheet() {
  const d = ui.draft;
  const linkable = store.trackers((t) => NUMERIC.includes(t.type) && t.type !== 'scale5');
  const link = d.link ? store.tracker(d.link) : null;
  const summable = link && ['activity', 'minutes', 'counter'].includes(link.type);
  const f = (label, key, attrs = '') => `<div class="field"><label for="g-${key}">${label}</label><input id="g-${key}" class="inp" value="${esc(d[key])}" data-in="draft" data-k="${key}" ${attrs}></div>`;
  const isNew = !d.id;
  return `${isNew ? seg([['habit', 'הרגל או מטלה'], ['goal', 'יעד עם תאריך']], d.kind, 'draft', { k: 'kind' }) : ''}
    ${f('שם', 'name', 'placeholder="למשל: 100 ק״מ ריצה"')}
    ${d.kind === 'habit' ? `<div class="field"><div class="flabel">באיזו תדירות</div>${chips(FREQS, d.freq, 'draft', { k: 'freq' })}</div>
      ${d.freq === 'week' ? `<div class="field"><div class="flabel">כמה פעמים בשבוע</div>${chips([1, 2, 3, 4, 5, 6].map((n) => [String(n), String(n)]), String(d.times), 'draft', { k: 'times' })}</div>` : ''}
      <div class="note">${d.freq === 'day' ? 'הרגל יומי מסומן בוי כל יום, ומופיע בסיכום הערב ובהרגלים.' : 'המטלה מופיעה במסך היום ובסיכום הערב, ולא מורידה את האחוז היומי.'}</div>` : `
    <div class="field"><label for="g-link">מחובר למעקב</label><select id="g-link" data-in="draft" data-k="link" data-rerender="1">
      <option value="">בלי, אעדכן ידנית</option>${linkable.map((t) => `<option value="${esc(t.id)}" ${t.id === d.link ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
    <div class="grid2">${f('יעד (מספר)', 'target', 'inputmode="decimal" dir="ltr"')}${link ? `<div class="field"><div class="flabel">יחידה</div><div class="inp" style="display:flex;align-items:center">${esc(link.type === 'hours' ? 'דקות' : link.unit || '')}</div></div>` : f('יחידה', 'unit')}</div>
    <div class="grid2">${f('עד תאריך', 'deadline', 'type="date"')}${link ? f(summable ? 'סופרים מתאריך' : 'מתחילים מתאריך', 'since', 'type="date"') : f('איפה אני עכשיו', 'manual', `inputmode="decimal" dir="ltr" placeholder="${esc(String(goalProgress({ id: d.id || '_', target: d.target }).cur ?? 0))}"`)}</div>
    ${link && !summable ? f('ערך התחלה (לא חובה)', 'start', 'inputmode="decimal" dir="ltr" placeholder="הערך הראשון מהתאריך הזה"') : ''}
    ${link ? `<div class="note">${summable ? 'ההתקדמות היא סכום כל הרישומים מהתאריך.' : 'ההתקדמות מחושבת מערך ההתחלה אל היעד.'}</div>` : ''}`}
    <div style="display:flex;gap:10px">${d.id ? `<button class="btn" style="flex:1" ${act('deleteGoal')}>מחיקה</button>` : ''}
      <button class="btn y" style="flex:2" ${act('saveGoal')}>שמירה</button></div>`;
}

// ================================================================ actions
export const actions = {
  goalsView(ds) { setUi({ goalsView: ds.v }); },
  toggleEdit(ds) {
    if (ds.k === 'group') { ui.editGroups[ds.id] = !ui.editGroups[ds.id]; store.emit('ui'); return; }
    setUi({ [ds.k]: !ui[ds.k] });
  },
  removeTracker(ds) {
    const t = store.tracker(ds.id);
    if (!t || !confirm(`להסיר את "${t.name}"? ההיסטוריה נשארת בגיליון.`)) return;
    store.removeTracker(ds.id);
    scheduleSync();
  },
  addHabit() { addFromDraft('newHabit', (name) => ({ domain: 'habits', type: 'check', name })); },
  addItem(ds) { addFromDraft('newItem_' + ds.group, (name) => ({ domain: 'soul', type: 'check', group: ds.group, name })); },
  addMiddah() { addFromDraft('newMiddah', (name) => ({ domain: 'soul', type: 'scale5', name })); },
  addGroup() {
    const name = (ui.draft.newGroup || '').trim();
    if (!name) return;
    store.config.groups.push({ id: uid('g'), title: name, deleted: false });
    ui.draft.newGroup = '';
    ui.addingGroup = false;
    store.touchConfig();
    scheduleSync();
  },
  addingGroup() { setUi({ addingGroup: true }); setTimeout(() => document.querySelector('[data-k="newGroup"]')?.focus(), 30); },
  deleteGroup(ds) {
    const g = store.config.groups.find((x) => x.id === ds.id);
    if (!g || !confirm(`למחוק את כל הקבוצה "${g.title}" ואת הפריטים שבה? ההיסטוריה נשארת בגיליון.`)) return;
    g.deleted = true;
    delete ui.editGroups[g.id];
    groupItems(g.id).forEach((t) => store.updateTracker(t.id, { deleted: true, active: false }, { silent: true }));
    store.touchConfig();
    scheduleSync();
  },
  soulToggle(ds) {
    const t = store.tracker(ds.id), d = ds.d || today();
    store.setVal(d, ds.id, !isDone(t, d));
    scheduleSync();
  },
  soulCount(ds) {
    const d = ds.d || today();
    store.setVal(d, ds.id, Math.max(0, (Number(store.val(d, ds.id)) || 0) + Number(ds.dir)));
    scheduleSync();
  },
  score(ds) {
    const d = ds.d || today();
    const cur = store.val(d, ds.id);
    const n = Number(ds.v);
    store.setVal(d, ds.id, cur === n ? null : n);
    scheduleSync();
  },
  pickMiddah() { setUi({ pickMiddah: !ui.pickMiddah }); },
  setMiddah(ds) {
    store.set(`wm|${weekStart(today())}`, ds.id);
    setUi({ pickMiddah: false });
    scheduleSync();
  },
  saveNefesh() {
    document.activeElement?.blur?.();
    toast('חשבון הנפש נשמר');
    syncNow();
  },
  rateArea(ds) { openRating(ds.id); },
  goalSheet(ds) { openGoalSheet(ds.id || ''); },
  newThing() {
    openGoalSheet('');
    ui.draft.kind = 'habit';
    refreshSheet();
  },
  saveGoal() {
    const d = ui.draft;
    const name = (d.name || '').trim();
    if (!name) { toast('צריך לתת שם'); return; }
    if (d.kind === 'habit') {
      store.addTracker({ domain: 'habits', type: 'check', name, freq: d.freq, times: Number(d.times) || 1 });
    } else {
      const target = Number(String(d.target).replace(',', '.'));
      if (!(target || target === 0) || isNaN(target)) { toast('צריך למלא יעד במספרים'); return; }
      const patch = {
        name, target, unit: d.unit, deadline: d.deadline, link: d.link || '', since: d.since || '',
        start: d.start === '' ? null : Number(d.start),
      };
      let id = d.id;
      if (id) store.updateTracker(id, patch);
      else id = store.addTracker({ domain: 'habits', type: 'goal', ...patch }).id;
      if (!d.link && d.manual !== '' && !isNaN(Number(d.manual))) store.setVal(today(), id, Number(d.manual));
    }
    closeSheet();
    toast('נשמר');
    scheduleSync();
  },
  deleteGoal() {
    const d = ui.draft;
    if (!d.id || !confirm('למחוק את היעד? ההיסטוריה נשארת בגיליון.')) return;
    store.removeTracker(d.id);
    closeSheet();
    scheduleSync();
  },
};

function addFromDraft(key, make) {
  const name = (ui.draft[key] || '').trim();
  if (!name) return;
  ui.draft[key] = '';
  store.addTracker(make(name));
  scheduleSync();
  setTimeout(() => document.querySelector(`[data-k="${key}"]`)?.focus(), 30);
}

export const inputs = {
  draftText(value, ds) { ui.draft[ds.k] = value; },
  groupTitle(value, ds, el, ev) {
    const g = store.config.groups.find((x) => x.id === ds.id);
    if (!g) return;
    g.title = value;
    store.touchConfig({ silent: ev !== 'change' });
    if (ev === 'change') scheduleSync();
  },
  soulText(value, ds, el, ev) {
    store.setVal(ds.d || today(), ds.id, value, { silent: true });
    scheduleSync(ev === 'change' ? 500 : 4000);
  },
};
