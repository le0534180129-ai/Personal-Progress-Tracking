// הגדרות — opened from the gear. Trackers by domain, weekly areas, notifications,
// connections (sheet, shortcut, email, city) and backup.

import { store } from '../store.js';
import { ui, setUi } from '../state.js';
import { DOMAINS, FREQS, TYPES, TYPES_BY_DOMAIN, SEFARIA_SOURCES, CITIES, HEALTH_KEYS } from '../defaults.js';
import { esc, today, uid, relTime, DAY_LETTERS, iso } from '../util.js';
import { header, act, seg, chips, switchBtn, icons, badge, openSheet, closeSheet, refreshSheet, toast } from '../ui.js';
import { trackerSub, NUMERIC } from './common.js';
import { trackPos } from '../stats.js';
import {
  scheduleSync, syncNow, sheetReady, testSheet, workerReady, enablePush, disablePush, pushWorkerConfig,
  testPush, pingWorker, pushSupported, isStandalone,
} from '../sync.js';

const ROW_TYPES_WITH_GOAL = ['number', 'counter', 'hours', 'minutes', 'activity'];

// ---------------------------------------------------------------- tracker rows
function trackerRow(t) {
  const editing = ui.editTracker === t.id;
  const row = `<div class="row" style="min-height:52px;gap:8px">
    <div class="grow" style="${t.active ? '' : 'opacity:.55'}"><div class="lbl b">${esc(t.name)}</div><div class="sub">${esc(trackerSub(t))}</div></div>
    <button class="icon-btn sm" aria-label="עריכה: ${esc(t.name)}" aria-expanded="${editing}" ${act('editTracker', { id: t.id })}>${icons.pencil}</button>
    ${switchBtn(t.active, `${t.name} פעיל`, act('toggleActive', { id: t.id }))}</div>`;
  return editing ? row + editPanel(t) : row;
}

function f(t, label, k, attrs = '', value) {
  const v = value !== undefined ? value : t[k] ?? '';
  return `<div class="field"><label for="tf-${k}">${label}</label><input id="tf-${k}" class="inp" value="${esc(v)}" data-in="tf" data-id="${esc(t.id)}" data-k="${k}" ${attrs}></div>`;
}
function sw(t, label, k) {
  return `<div class="row"><span class="grow lbl">${label}</span>${switchBtn(!!t[k], label, act('tfToggle', { id: t.id, k }))}</div>`;
}
function select(t, label, k, options) {
  return `<div class="field"><label for="tf-${k}">${label}</label><select id="tf-${k}" data-in="tf" data-id="${esc(t.id)}" data-k="${k}">
    ${options.map(([v, l]) => `<option value="${esc(v)}" ${String(t[k] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
}

function editPanel(t) {
  const types = TYPES_BY_DOMAIN[t.domain] || Object.keys(TYPES);
  const typeOpts = (types.includes(t.type) ? types : [t.type, ...types]).map((id) => [id, TYPES[id]]);
  const parts = [];
  parts.push(f(t, 'שם', 'name'));
  parts.push(`<div class="field"><div class="flabel">איך מודדים</div>${chips(typeOpts, t.type, 'tfSet', { id: t.id, k: 'type' })}</div>`);
  if (t.type === 'check' && ['habits', 'soul'].includes(t.domain)) {
    parts.push(`<div class="field"><div class="flabel">באיזו תדירות</div>${chips(FREQS, t.freq || 'day', 'tfSet', { id: t.id, k: 'freq' })}</div>`);
    if (t.freq === 'week') parts.push(select(t, 'כמה פעמים בשבוע', 'times', [1, 2, 3, 4, 5, 6].map((n) => [n, n === 1 ? 'פעם אחת' : n === 2 ? 'פעמיים' : `${n} פעמים`])));
  }
  if (t.domain === 'soul' && ['check', 'counter'].includes(t.type)) {
    parts.push(select(t, 'קבוצה במסך חשבון נפש', 'group', [['', 'בלי קבוצה ("עוד")'], ...store.groups().map((g) => [g.id, g.title])]));
  }
  if (ROW_TYPES_WITH_GOAL.includes(t.type)) {
    const goalLabel = t.type === 'activity' ? 'יעד (ק״מ)' : t.type === 'hours' ? 'יעד (שעות)' : 'יעד';
    parts.push(`<div class="grid2">${f(t, goalLabel, 'goal', 'inputmode="decimal" dir="ltr" placeholder="בלי יעד"')}${t.type === 'hours' || t.type === 'activity' ? select(t, 'לכל', 'period', [['day', 'יום'], ['week', 'שבוע']]) : f(t, 'יחידה', 'unit')}</div>`);
    if (t.type === 'number' || t.type === 'counter') parts.push(`<div class="grid2">${select(t, 'יעד לכל', 'period', [['day', 'יום'], ['week', 'שבוע']])}${f(t, 'קפיצה בכל לחיצה', 'step', 'inputmode="decimal" dir="ltr"')}</div>`);
  }
  if (t.type === 'track') {
    parts.push(`<div class="grid2">${f(t, 'סה״כ', 'total', 'inputmode="decimal" dir="ltr" placeholder="כמה יש בספר?"')}${f(t, 'יחידה', 'unit', 'placeholder="דפים / עמ׳ / שיעורים"')}</div>`);
    parts.push(`<div class="field"><label for="tf-pos">איפה אני עכשיו</label><input id="tf-pos" class="inp" inputmode="decimal" dir="ltr" value="${esc(trackPos(t))}" data-in="trackPos" data-id="${esc(t.id)}"></div>`);
  }
  if (t.type === 'daily') parts.push(select(t, 'מה מופיע ליד השם (מ-Sefaria)', 'auto', [['', 'כלום'], ...SEFARIA_SOURCES]));
  if (t.type === 'goal') {
    const linkable = store.trackers((x) => NUMERIC.includes(x.type) && x.type !== 'scale5' && x.id !== t.id);
    parts.push(`<div class="grid2">${f(t, 'יעד (מספר)', 'target', 'inputmode="decimal" dir="ltr"')}${f(t, 'עד תאריך', 'deadline', 'type="date"')}</div>`);
    parts.push(select(t, 'מחובר למעקב', 'link', [['', 'בלי, אעדכן ידנית'], ...linkable.map((x) => [x.id, x.name])]));
    parts.push(f(t, 'מתאריך', 'since', 'type="date"'));
  }
  if (['number', 'hours'].includes(t.type)) {
    parts.push(`<div class="field"><div class="flabel">מאיפה מגיע הנתון</div>${seg([['manual', 'ידני'], ['health', 'אפל בריאות']], t.source || 'manual', 'tfSet', { id: t.id, k: 'source' }).replace('class="seg"', 'class="seg flat"')}</div>`);
    if (t.source === 'health') parts.push(select(t, 'איזה נתון מהקיצור', 'healthKey', [['', 'בחר'], ...HEALTH_KEYS]));
  }
  if ([...NUMERIC, 'track', 'goal', 'check', 'daily'].includes(t.type) && t.type !== 'scale5') parts.push(sw(t, 'משבצת במסך היום', 'onHome'));
  if (['number', 'counter', 'hours', 'minutes'].includes(t.type) && t.domain !== 'soul') parts.push(sw(t, 'בסיכום הערב', 'checkin'));
  if (['number', 'hours', 'counter', 'minutes'].includes(t.type)) parts.push(sw(t, 'גרף שבועי במסך היום', 'homeChart'));
  parts.push(`<div style="display:flex;gap:10px"><button class="btn" style="flex:1" ${act('deleteTracker', { id: t.id })}>מחיקה</button>
    <button class="btn y" style="flex:2" ${act('editTracker', { id: t.id })}>סיום</button></div>
    <div class="note">מחיקה מורידה את המעקב מהאפליקציה. ההיסטוריה שלו נשארת בגיליון.</div>`);
  return `<div class="panel"><div class="card-h"><div class="lbl b">עריכה: ${esc(t.name)}</div>${badge('פתוח', 'y')}</div>${parts.join('')}</div>`;
}

// ---------------------------------------------------------------- cards
function trackersCard() {
  const dom = DOMAINS.find((d) => d.id === ui.settingsDomain) || DOMAINS[1];
  const list = store.trackers((t) => t.domain === dom.id);
  const activeN = list.filter((t) => t.active).length;
  return `<div class="ink card" style="gap:6px">
    <div class="card-h"><div class="card-t">${esc(dom.label)}</div>${badge(`${activeN} פעילים`)}</div>
    ${list.map(trackerRow).join('<hr class="divider">') || '<div class="empty">אין מעקבים בתחום הזה.</div>'}
    <button class="btn-dashed" style="margin-top:4px" ${act('newTracker', { domain: dom.id })}>+ מעקב חדש ב${esc(dom.label)}</button></div>`;
}

function areasCard() {
  return `<div class="ink card" style="gap:10px">
    <div class="card-h"><div class="card-t">דירוג שבועי</div>${badge('1–10')}</div>
    <div class="sub">התחומים שאתה מדרג כל שבוע</div>
    <div class="chips" style="gap:8px">${store.areas().map((a) => `<span class="tag">${esc(a.name)}<button aria-label="הסרת ${esc(a.name)}" ${act('removeArea', { id: a.id })}>×</button></span>`).join('')}
      ${ui.addingArea ? '' : `<button class="tag-add" ${act('addingArea')}>+ תחום</button>`}</div>
    ${ui.addingArea ? `<div class="inline-add"><input class="inp" placeholder="שם התחום" aria-label="שם התחום" data-in="draftText" data-k="newArea" data-enter="addArea" value="${esc(ui.draft.newArea || '')}"><button class="btn" ${act('addArea')}>הוספה</button></div>` : ''}</div>`;
}

const daysText = (days) => (days && days.length === 7 ? 'כל יום' : days && days.length ? days.map((d) => DAY_LETTERS[d] + "'").join(' ') : 'אף יום');

function notificationsCard() {
  const s = store.settings();
  const here = store.local.worker.subscribed && 'Notification' in window && Notification.permission === 'granted';
  const rows = s.notifications.map((n) => `<div class="row" style="min-height:52px;gap:8px">
      <div class="grow"><div class="lbl b">${esc(n.title)}</div><div class="sub">${esc(daysText(n.days))} ב-${esc(n.time)}${n.kind === 'checkin' && n.onlyIfEmpty ? ' · רק אם עוד לא מילאת' : ''}</div></div>
      <button class="icon-btn sm" aria-label="עריכה: ${esc(n.title)}" ${act('notifSheet', { id: n.id })}>${icons.pencil}</button>
      ${switchBtn(n.active, `${n.title} פעילה`, act('notifToggle', { id: n.id }))}</div>`).join('<hr class="divider">');
  return `<div class="ink card" style="gap:6px">
    <div class="card-h"><div class="card-t">התראות</div>${badge(here ? 'פעיל במכשיר הזה' : 'כבוי במכשיר הזה', here ? '' : '')}</div>
    ${rows}
    <hr class="divider">
    <div class="row" style="min-height:52px;gap:8px"><div class="grow"><div class="lbl b">בלי התראות בשבת ובחג</div><div class="sub">לפי זמני השבת של ${esc(s.city.name)}</div></div>
      ${switchBtn(s.noShabbat, 'בלי התראות בשבת ובחג', act('noShabbat'))}</div>
    <hr class="divider">
    <div class="row" style="min-height:52px;gap:10px"><span class="status-dot ${workerReady() ? (here ? 'ok' : '') : ''}" aria-hidden="true"></span>
      <div class="grow"><div class="lbl b">המכשיר הזה</div><div class="sub">${workerReady() ? (here ? 'מקבל התראות' : 'עוד לא הופעל') : 'צריך לחבר את שרת ההתראות'}</div></div>
      <button class="btn-sm tall" ${act('workerSheet')}>${workerReady() ? (here ? 'ניהול' : 'הפעלה') : 'חיבור'}</button></div>
    <button class="btn-dashed" style="margin-top:4px" ${act('notifSheet')}>+ התראה חדשה</button></div>`;
}

function connRow(state, title, sub, btn, actAttr) {
  return `<div class="row" style="min-height:52px;gap:10px"><span class="status-dot ${state}" aria-hidden="true"></span>
    <div class="grow"><div class="lbl b">${esc(title)}</div><div class="sub">${esc(sub)}</div></div>
    <button class="btn-sm tall" ${actAttr}>${esc(btn)}</button></div>`;
}

function connectionsCard() {
  const sh = store.local.sheet;
  const s = store.settings();
  let sheetSub = 'לא מחובר';
  let st = '';
  if (sheetReady()) {
    if (sh.status === 'error') { sheetSub = 'שגיאה: ' + sh.error; st = 'err'; }
    else if (sh.lastSync) { sheetSub = `מחובר · סונכרן ${relTime(sh.lastSync)}`; st = 'ok'; }
    else sheetSub = 'מחובר · עוד לא סונכרן';
  }
  const pending = store.outbox.size;
  if (sheetReady() && pending) sheetSub += ` · ${pending} ממתינים`;
  return `<div class="ink card" style="gap:6px">
    <div class="card-t">חיבורים</div>
    ${connRow(st, 'Google Sheets', sheetSub, sheetReady() ? 'ניהול' : 'חיבור', act('sheetSheet'))}
    <hr class="divider">
    ${connRow(sheetReady() ? 'ok' : '', 'קיצור דרך באייפון', 'צעדים ושינה מאפל בריאות', 'הוראות', act('shortcutSheet'))}
    <hr class="divider">
    ${connRow(s.email.enabled ? 'ok' : '', 'מייל שבועי', s.email.enabled ? `מוצאי שבת, ${offsetText(s.email.offset)} אחרי צאת השבת` : 'כבוי', 'שינוי', act('emailSheet'))}
    <hr class="divider">
    ${connRow('', 'עיר לזמני שבת', s.city.name, 'שינוי', act('citySheet'))}</div>`;
}
const offsetText = (m) => (m === 60 ? 'שעה' : m === 90 ? 'שעה וחצי' : m === 120 ? 'שעתיים' : `${m} דקות`);

function backupCard() {
  return `<div class="ink card" style="gap:10px">
    <div class="card-h"><div class="card-t">גיבוי</div><span class="sub">הנתונים שמורים במכשיר${sheetReady() ? ' ובגיליון' : ''}</span></div>
    <div class="grid2" style="gap:10px"><button class="btn" ${act('exportData')}>ייצוא לקובץ</button>
      <label class="btn" style="display:flex;align-items:center;justify-content:center;cursor:pointer">שחזור מקובץ<input type="file" accept="application/json,.json" class="sr" data-in="importFile"></label></div></div>`;
}

export function render() {
  return `<div class="full-screen" role="dialog" aria-modal="true" aria-label="הגדרות"><main class="screen">
    ${header({ sub: 'כל שינוי נשמר מיד ונשלח לגיליון', title: 'הגדרות', gear: false, close: true })}
    <div class="sec-title">מעקבים לפי תחום</div>
    ${seg(DOMAINS.map((d) => [d.id, d.label]), ui.settingsDomain, 'settingsDomain').replace(/font-size:15px/g, '')}
    ${trackersCard()}${areasCard()}${notificationsCard()}${connectionsCard()}${backupCard()}
    <div class="note" style="text-align:center">מעקב אישי · גרסה 1.0</div>
  </main></div>`;
}

// ---------------------------------------------------------------- sheets
function sheetConnectRender() {
  const d = ui.draft;
  return `<div class="sub">את הכתובת והמפתח מקבלים בסוף ההתקנה של קוד הגיליון (Apps Script). ההוראות בקובץ "הוראות התקנה".</div>
    <div class="field"><label for="c-url">כתובת ה-Web App</label><input id="c-url" class="inp" dir="ltr" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(d.url)}" data-in="draft" data-k="url"></div>
    <div class="field"><label for="c-secret">מפתח סודי</label><input id="c-secret" class="inp" dir="ltr" autocomplete="off" value="${esc(d.secret)}" data-in="draft" data-k="secret"></div>
    <div class="field"><label for="c-link">קישור לגיליון (בשביל כפתור "פתח", לא חובה)</label><input id="c-link" class="inp" dir="ltr" placeholder="https://docs.google.com/spreadsheets/…" value="${esc(d.link)}" data-in="draft" data-k="link"></div>
    ${d.msg ? `<div class="panel" style="padding:10px"><div class="lbl">${esc(d.msg)}</div></div>` : ''}
    <div style="display:flex;gap:10px">${store.local.sheet.link ? `<a class="btn" style="flex:1;display:flex;align-items:center;justify-content:center;text-decoration:none;color:#111" href="${esc(store.local.sheet.link)}" target="_blank" rel="noopener">פתח גיליון</a>` : ''}
      <button class="btn y" style="flex:2" ${act('saveSheetConn')}>שמירה ובדיקה</button></div>
    ${sheetReady() ? `<button class="btn" ${act('syncNowBtn')}>סנכרון עכשיו</button>
      <button class="link-btn" ${act('disconnectSheet')}>ניתוק מהגיליון במכשיר הזה</button>` : ''}`;
}

function workerRender() {
  const d = ui.draft;
  const here = store.local.worker.subscribed && 'Notification' in window && Notification.permission === 'granted';
  const iosNeedsInstall = /iPhone|iPad/.test(navigator.userAgent) && !isStandalone();
  return `<div class="sub">שרת ההתראות רץ אצלך בחשבון Cloudflare (חינם). את הכתובת והמפתח מקבלים בסוף ההתקנה שלו.</div>
    <div class="field"><label for="wk-url">כתובת השרת</label><input id="wk-url" class="inp" dir="ltr" placeholder="https://tracker-push.….workers.dev" value="${esc(d.url)}" data-in="draft" data-k="url"></div>
    <div class="field"><label for="wk-secret">מפתח סודי</label><input id="wk-secret" class="inp" dir="ltr" autocomplete="off" value="${esc(d.secret)}" data-in="draft" data-k="secret"></div>
    ${iosNeedsInstall ? '<div class="panel" style="padding:10px"><div class="lbl">באייפון התראות עובדות רק מהאפליקציה שעל מסך הבית: בספארי לוחצים שיתוף ← "הוספה למסך הבית", ופותחים משם.</div></div>' : ''}
    ${d.msg ? `<div class="panel" style="padding:10px"><div class="lbl">${esc(d.msg)}</div></div>` : ''}
    <button class="btn y" ${act('saveWorker')}>${here ? 'שמירה' : 'שמירה והפעלת התראות במכשיר הזה'}</button>
    ${here ? `<button class="btn" ${act('testPushBtn')}>שליחת התראת בדיקה</button><button class="link-btn" ${act('disablePushBtn')}>כיבוי התראות במכשיר הזה</button>` : ''}`;
}

function notifRender() {
  const d = ui.draft;
  const dayBtns = DAY_LETTERS.map((l, i) => `<button class="chip" style="width:40px;padding:0" aria-pressed="${d.days.includes(i)}" aria-label="יום ${l}" ${act('notifDay', { v: i })}>${l}</button>`).join('');
  return `<div class="field"><label for="n-title">כותרת</label><input id="n-title" class="inp" value="${esc(d.title)}" data-in="draft" data-k="title"></div>
    <div class="field"><label for="n-body">טקסט</label><input id="n-body" class="inp" value="${esc(d.body)}" data-in="draft" data-k="body"></div>
    <div class="grid2"><div class="field"><label for="n-time">שעה</label><input id="n-time" class="inp" type="time" value="${esc(d.time)}" data-in="draft" data-k="time"></div>
      <div class="field"><label for="n-open">לחיצה פותחת</label><select id="n-open" data-in="draft" data-k="open">
        ${[['update', 'עדכון'], ['home', 'היום'], ['study', 'לימוד'], ['goals', 'מטרות'], ['nefesh', 'חשבון נפש']].map(([v, l]) => `<option value="${v}" ${d.open === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="field"><div class="flabel">באילו ימים</div><div class="chips">${dayBtns}</div></div>
    ${d.kind === 'checkin' ? `<div class="row"><span class="grow lbl">רק אם עוד לא מילאתי סיכום ערב</span>${switchBtn(d.onlyIfEmpty, 'רק אם עוד לא מילאתי', act('notifOnlyEmpty'))}</div>` : ''}
    <div style="display:flex;gap:10px">${d.isNew ? '' : `<button class="btn" style="flex:1" ${act('notifDelete')}>מחיקה</button>`}
      <button class="btn y" style="flex:2" ${act('notifSave')}>שמירה</button></div>`;
}

function shortcutRender() {
  const sh = store.local.sheet;
  const body = `{"secret":"…","op":"health","steps":6240,"sleepHours":7.2}`;
  return `<div class="sub">קיצור הדרך קורא את הצעדים ואת השינה מאפליקציית הבריאות ושולח אותם ישר לגיליון. משם הם מגיעים לאפליקציה בסנכרון הבא.</div>
    <ol style="margin:0;padding-inline-start:20px;display:flex;flex-direction:column;gap:6px;font-size:15px">
      <li>בקיצורים: "קיצור חדש" ← "מצא דגימות בריאות" (צעדים, היום) ← "חשב סטטיסטיקה: סכום".</li>
      <li>אותו דבר לשינה של הלילה, בדקות.</li>
      <li>"קבל את תוכן כתובת ה-URL": שיטה POST, גוף JSON, עם השדות שלמטה.</li>
      <li>באוטומציה: כל יום ב-21:00 הפעל את הקיצור.</li></ol>
    <div class="field"><div class="flabel">כתובת</div><div class="code">${esc(sh.url || 'קודם צריך לחבר את הגיליון')}</div></div>
    <div class="field"><div class="flabel">גוף הבקשה (JSON)</div><div class="code">${esc(body)}</div></div>
    <div class="note">ההוראות המלאות, צעד אחרי צעד, בקובץ "הוראות התקנה" בחלק של קיצור הדרך. המפתח הסודי הוא אותו מפתח של הגיליון.</div>
    ${sh.url ? `<button class="btn" ${act('copyText', { text: sh.url })}>העתקת הכתובת</button>` : ''}`;
}

function emailRender() {
  const e = store.settings().email;
  return `<div class="row"><span class="grow lbl b">שליחת סיכום שבועי במייל</span>${switchBtn(e.enabled, 'מייל שבועי', act('emailToggle'))}</div>
    <div class="field"><div class="flabel">כמה זמן אחרי צאת השבת</div>${chips([[60, 'שעה'], [90, 'שעה וחצי'], [120, 'שעתיים'], [180, '3 שעות']], e.offset, 'emailOffset')}</div>
    <div class="note">המייל נשלח מהחשבון שלך בגוגל, לעצמך, לפי זמני השבת של ${esc(store.settings().city.name)}. כשמוצאי שבת הוא גם חג, הוא נשלח אחרי צאת החג. ההגדרה מגיעה לגיליון בסנכרון הבא.</div>`;
}

function cityRender() {
  const c = store.settings().city;
  return `<div class="chips">${CITIES.map(([id, n]) => `<button class="chip" aria-pressed="${c.id === id}" ${act('setCity', { id, n })}>${esc(n)}</button>`).join('')}</div>
    <div class="note">הזמנים מגיעים מ-Hebcal: צאת השבת לפי צאת הכוכבים.</div>`;
}

// ---------------------------------------------------------------- actions
const sync = () => scheduleSync(1200);
async function workerConfigChanged() {
  if (workerReady()) pushWorkerConfig().catch((e) => toast(e.message));
}

export const actions = {
  openSettings() { setUi({ settingsOpen: true }); },
  closeSettings() { setUi({ settingsOpen: false, editTracker: null }); },
  settingsDomain(ds) { setUi({ settingsDomain: ds.v, editTracker: null }); },
  editTracker(ds) { setUi({ editTracker: ui.editTracker === ds.id ? null : ds.id }); },
  toggleActive(ds) { const t = store.tracker(ds.id); store.updateTracker(ds.id, { active: !t.active }); sync(); },
  newTracker(ds) {
    const type = TYPES_BY_DOMAIN[ds.domain][0];
    const t = store.addTracker({ domain: ds.domain, type, name: 'מעקב חדש', checkin: ds.domain !== 'soul' && ['number', 'counter'].includes(type) });
    setUi({ editTracker: t.id });
    setTimeout(() => { const el = document.getElementById('tf-name'); if (el) { el.focus(); el.select(); } }, 40);
    sync();
  },
  deleteTracker(ds) {
    const t = store.tracker(ds.id);
    if (!confirm(`למחוק את "${t.name}"? ההיסטוריה שלו נשארת בגיליון.`)) return;
    store.removeTracker(ds.id);
    setUi({ editTracker: null });
    sync();
  },
  tfSet(ds) {
    const patch = { [ds.k]: ds.v };
    if (ds.k === 'type') {
      const t = store.tracker(ds.id);
      if (ds.v === 'hours') Object.assign(patch, { unit: 'שעות', step: 10 });
      if (ds.v === 'activity') Object.assign(patch, { unit: 'ק״מ', period: 'week' });
      // A book: pages by default, and the real total is asked for instead of a made-up 100.
      if (ds.v === 'track' && !t.unit) Object.assign(patch, { unit: 'עמ׳' });
      if (ds.v === 'goal' && t.target == null) Object.assign(patch, { target: 10, since: today() });
      if (ds.v === 'counter' && !t.goal) Object.assign(patch, { goal: null });
    }
    store.updateTracker(ds.id, patch);
    sync();
  },
  tfToggle(ds) { const t = store.tracker(ds.id); store.updateTracker(ds.id, { [ds.k]: !t[ds.k] }); sync(); },

  removeArea(ds) {
    const a = store.config.areas.find((x) => x.id === ds.id);
    if (!a || !confirm(`להסיר את "${a.name}" מהדירוג השבועי? הדירוגים הקודמים נשארים בגיליון.`)) return;
    a.deleted = true;
    store.touchConfig();
    sync();
  },
  addingArea() { setUi({ addingArea: true }); setTimeout(() => document.querySelector('[data-k="newArea"]')?.focus(), 30); },
  addArea() {
    const name = (ui.draft.newArea || '').trim();
    if (!name) return;
    store.config.areas.push({ id: uid('a'), name, deleted: false });
    ui.draft.newArea = '';
    ui.addingArea = false;
    store.touchConfig();
    sync();
  },

  noShabbat() { const s = store.settings(); s.noShabbat = !s.noShabbat; store.touchConfig(); sync(); workerConfigChanged(); },
  notifToggle(ds) {
    const n = store.settings().notifications.find((x) => x.id === ds.id);
    n.active = !n.active;
    store.touchConfig(); sync(); workerConfigChanged();
  },
  notifSheet(ds) {
    const n = ds.id ? store.settings().notifications.find((x) => x.id === ds.id) : null;
    ui.draft = n ? { ...n, days: [...n.days], open: n.open || (n.kind === 'checkin' ? 'update' : 'home') }
      : { id: uid('n'), kind: 'custom', title: 'תזכורת', body: '', time: '08:00', days: [0, 1, 2, 3, 4, 5, 6], onlyIfEmpty: false, active: true, open: 'home', isNew: true };
    openSheet(n ? 'עריכת התראה' : 'התראה חדשה', notifRender);
  },
  notifDay(ds) {
    const i = Number(ds.v);
    const days = ui.draft.days;
    ui.draft.days = days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort();
    refreshSheet();
  },
  notifOnlyEmpty() { ui.draft.onlyIfEmpty = !ui.draft.onlyIfEmpty; refreshSheet(); },
  notifSave() {
    const d = { ...ui.draft };
    if (!/^\d{2}:\d{2}$/.test(d.time || '')) { toast('צריך לבחור שעה'); return; }
    delete d.isNew; delete d.msg;
    const list = store.settings().notifications;
    const i = list.findIndex((x) => x.id === d.id);
    if (i >= 0) list[i] = d; else list.push(d);
    store.touchConfig();
    closeSheet();
    sync(); workerConfigChanged();
  },
  notifDelete() {
    if (!confirm('למחוק את ההתראה?')) return;
    const s = store.settings();
    s.notifications = s.notifications.filter((x) => x.id !== ui.draft.id);
    store.touchConfig();
    closeSheet();
    sync(); workerConfigChanged();
  },

  sheetSheet() {
    const sh = store.local.sheet;
    ui.draft = { url: sh.url, secret: sh.secret, link: sh.link, msg: '' };
    openSheet('חיבור ל-Google Sheets', sheetConnectRender);
  },
  async saveSheetConn() {
    const d = ui.draft;
    Object.assign(store.local.sheet, { url: d.url.trim(), secret: d.secret.trim(), link: d.link.trim() });
    store.persist();
    d.msg = 'בודק…'; refreshSheet();
    try {
      await testSheet();
      d.msg = 'מחובר! מסנכרן…'; refreshSheet();
      store.configDirty = true;
      await syncNow();
      d.msg = store.local.sheet.status === 'error' ? 'שגיאה: ' + store.local.sheet.error : 'מחובר ומסונכרן ✓';
    } catch (e) { d.msg = 'לא הצליח: ' + e.message; }
    refreshSheet();
    store.emit('sync');
  },
  async syncNowBtn() { ui.draft.msg = 'מסנכרן…'; refreshSheet(); await syncNow(); ui.draft.msg = store.local.sheet.status === 'error' ? 'שגיאה: ' + store.local.sheet.error : 'סונכרן ✓'; refreshSheet(); },
  disconnectSheet() {
    if (!confirm('לנתק את המכשיר הזה מהגיליון? הנתונים במכשיר נשארים.')) return;
    Object.assign(store.local.sheet, { url: '', secret: '', status: 'off', error: '', cursor: 0, lastSync: 0 });
    store.persist(); closeSheet(); store.emit('sync');
  },

  workerSheet() {
    const w = store.local.worker;
    ui.draft = { url: w.url, secret: w.secret, msg: '' };
    openSheet('שרת ההתראות', workerRender);
  },
  async saveWorker() {
    const d = ui.draft;
    Object.assign(store.local.worker, { url: d.url.trim(), secret: d.secret.trim() });
    store.persist();
    d.msg = 'מתחבר…'; refreshSheet();
    try {
      await pingWorker();
      await enablePush();
      d.msg = 'ההתראות פעילות במכשיר הזה ✓';
    } catch (e) { d.msg = e.message; }
    refreshSheet();
    store.emit('sync');
  },
  async testPushBtn() {
    try { await testPush(); ui.draft.msg = 'נשלחה התראת בדיקה. היא אמורה להגיע תוך כמה שניות.'; } catch (e) { ui.draft.msg = e.message; }
    refreshSheet();
  },
  async disablePushBtn() {
    try { await disablePush(); ui.draft.msg = 'ההתראות כבויות במכשיר הזה'; } catch (e) { ui.draft.msg = e.message; }
    refreshSheet(); store.emit('sync');
  },

  shortcutSheet() { openSheet('קיצור דרך באייפון', shortcutRender); },
  async copyText(ds) {
    try { await navigator.clipboard.writeText(ds.text); toast('הועתק'); } catch { toast('לא הצלחתי להעתיק'); }
  },
  emailSheet() { openSheet('מייל שבועי', emailRender); },
  emailToggle() { const e = store.settings().email; e.enabled = !e.enabled; store.touchConfig(); refreshSheet(); sync(); },
  emailOffset(ds) { store.settings().email.offset = Number(ds.v); store.touchConfig(); refreshSheet(); sync(); },
  citySheet() { openSheet('עיר לזמני שבת', cityRender); },
  setCity(ds) {
    store.settings().city = { id: Number(ds.id), name: ds.n };
    store.touchConfig(); closeSheet(); sync(); workerConfigChanged();
  },

  exportData() {
    const data = JSON.stringify({ app: 'mt', v: 1, exported: new Date().toISOString(), config: store.config, rec: store.rec }, null, 1);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = `גיבוי-מעקב-${iso()}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
};

export const inputs = {
  tf(value, ds, el, ev) {
    const t = store.tracker(ds.id);
    if (!t) return;
    const numeric = ['goal', 'total', 'step', 'target', 'times'];
    let v = value;
    if (numeric.includes(ds.k)) {
      v = String(value).trim() === '' ? null : Number(String(value).replace(',', '.'));
      if (v !== null && isNaN(v)) return;
    }
    if (ev === 'input' && ds.k === 'name') { t.name = v; store.touchConfig({ silent: true }); return; }
    if (ev !== 'change') return;
    store.updateTracker(ds.id, { [ds.k]: v });
    sync();
  },
  trackPos(value, ds, el, ev) {
    if (ev !== 'change') return;
    const pos = Number(String(value).replace(',', '.'));
    if (isNaN(pos)) return;
    store.set(`cur|${ds.id}`, { pos, date: today() }, { silent: true });
    store.setVal(today(), ds.id, pos);
    sync();
  },
  importFile(value, ds, el, ev) {
    if (ev !== 'change' || !el.files || !el.files[0]) return;
    const file = el.files[0];
    file.text().then((txt) => {
      const j = JSON.parse(txt);
      if (!j || j.app !== 'mt' || !j.config) throw new Error('bad');
      if (!confirm('לשחזר מהקובץ? ההגדרות יוחלפו בהגדרות שבקובץ, והנתונים ימוזגו עם הקיימים.')) return;
      const list = Object.entries(j.rec || {}).map(([k, [v, t]]) => ({ k, v, t }));
      j.config.t = Date.now();
      store.replaceAll(j.config, list);
      list.forEach((r) => store.outbox.add(r.k));
      store.configDirty = true;
      store.persist();
      toast('השחזור הושלם');
      sync();
    }).catch(() => toast('הקובץ לא נראה כמו גיבוי של האפליקציה'));
    el.value = '';
  },
};
