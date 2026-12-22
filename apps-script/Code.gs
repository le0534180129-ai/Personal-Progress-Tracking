/**
 * מעקב אישי — קוד הגיליון (Google Apps Script)
 *
 * מה הקוד עושה:
 *  1. מקבל מהאפליקציה את כל הנתונים ושומר אותם בגיליון (סנכרון בין האייפון למחשב).
 *  2. בונה גיליונות קריאים: "יומי" (עמודה לכל מעקב), "שבועי", "יומן פעולות", ו"גרפים".
 *  3. מקבל צעדים ושינה מקיצור הדרך באייפון.
 *  4. שולח סיכום שבועי במייל במוצאי שבת, לפי זמני השבת של העיר שבחרת.
 *
 * ההתקנה מוסברת בקובץ "הוראות התקנה.md". אחרי שמדביקים את הקוד:
 * בוחרים בפונקציה setup ולוחצים "הפעלה" (Run).
 */

const TZ = 'Asia/Jerusalem';
const SH = {
  records: 'records',
  config: 'config',
  daily: 'יומי',
  weekly: 'שבועי',
  log: 'יומן פעולות',
  charts: 'גרפים',
};
const DOMAIN_LABEL = { fit: 'כושר', health: 'בריאות', learn: 'לימוד', habits: 'הרגלים', soul: 'נפש' };
const SUMMABLE = ['activity', 'minutes', 'counter'];

// =====================================================================
// הגדרה ראשונה
// =====================================================================

/** מפעילים פעם אחת מהעורך: יוצר גיליונות, מפתח סודי וטריגר למייל השבועי. */
function setup() {
  const ss = ss_();
  ensureSheets_(ss);
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '').slice(0, 24);
    props.setProperty('SECRET', secret);
  }
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'weeklyTick'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('weeklyTick').timeBased().everyMinutes(15).create();

  const msg = 'ההגדרה הושלמה.\n\nהמפתח הסודי שלך:\n' + secret +
    '\n\nעכשיו צריך לפרסם את הקוד כ-Web App (פריסה ← פריסה חדשה), ולהעתיק לאפליקציה את הכתובת ואת המפתח.';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert('מעקב אישי', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* הורץ מהעורך */ }
}

/** מציג שוב את המפתח הסודי. */
function showSecret() {
  const s = PropertiesService.getScriptProperties().getProperty('SECRET') || 'עוד לא הוגדר. הפעל את setup.';
  Logger.log(s);
  try { SpreadsheetApp.getUi().alert('המפתח הסודי', s, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* עורך */ }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('מעקב אישי')
    .addItem('הגדרה ראשונה', 'setup')
    .addItem('הצגת המפתח הסודי', 'showSecret')
    .addItem('בנייה מחדש של הגיליונות והגרפים', 'rebuildAll')
    .addItem('שליחת מייל שבועי לבדיקה', 'sendTestEmail')
    .addToUi();
}

/**
 * The spreadsheet this code belongs to, opened by its id. Opening by id avoids
 * the editor's "Sheet 0 not found" error after the first sheet was removed.
 */
function ss_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SS_ID');
  if (!id) {
    id = SpreadsheetApp.getActiveSpreadsheet().getId();
    props.setProperty('SS_ID', id);
  }
  return SpreadsheetApp.openById(id);
}

function ensureSheets_(ss) {
  let rec = ss.getSheetByName(SH.records);
  if (!rec) {
    rec = ss.insertSheet(SH.records);
    rec.getRange(1, 1, 1, 4).setValues([['key', 'value', 'time', 'seq']]);
    rec.getRange('A:B').setNumberFormat('@');
    rec.setFrozenRows(1);
    rec.hideSheet();
  }
  let cfg = ss.getSheetByName(SH.config);
  if (!cfg) {
    cfg = ss.insertSheet(SH.config);
    cfg.getRange('A:A').setNumberFormat('@');
    cfg.hideSheet();
  }
  // The empty first sheet becomes "יומי" instead of being deleted.
  const first = ss.getSheetByName('Sheet1') || ss.getSheetByName('גיליון1') || ss.getSheetByName('גיליון 1');
  if (first && !ss.getSheetByName(SH.daily)) first.setName(SH.daily);
  [SH.daily, SH.weekly, SH.log, SH.charts].forEach(function (n) {
    if (!ss.getSheetByName(n)) ss.insertSheet(n);
  });
  ss.getSheets().forEach(function (s) { s.setRightToLeft(true); });
}

// =====================================================================
// Web App: האפליקציה וקיצור הדרך מדברים איתו
// =====================================================================

function doGet() {
  return ContentService.createTextOutput('מעקב אישי: השרת פועל. האפליקציה מתחברת אליו דרך POST.');
}

function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret || body.secret !== secret) return json_({ ok: false, error: 'unauthorized' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ ok: false, error: 'הגיליון עסוק, נסה שוב' });
  try {
    const ss = ss_();
    ensureSheets_(ss);
    if (body.op === 'ping') return json_({ ok: true, name: ss.getName() });
    if (body.op === 'sync') return json_(sync_(ss, body));
    if (body.op === 'health') return json_(health_(ss, body));
    return json_({ ok: false, error: 'unknown op' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------- records store

/** Reads every record: { key: {row, v, t, s} } */
function readRecords_(ss) {
  const sh = ss.getSheetByName(SH.records);
  const n = sh.getLastRow() - 1;
  const map = {};
  if (n <= 0) return map;
  const vals = sh.getRange(2, 1, n, 4).getValues();
  for (let i = 0; i < vals.length; i++) {
    const r = vals[i];
    if (!r[0]) continue;
    let v = null;
    try { v = JSON.parse(String(r[1])); } catch (e) { v = r[1]; }
    map[r[0]] = { row: i + 2, v: v, t: Number(r[2]) || 0, s: Number(r[3]) || 0 };
  }
  return map;
}

/** Writes records with last-write-wins. Returns the keys actually written. */
function writeRecords_(ss, map, list) {
  const sh = ss.getSheetByName(SH.records);
  const props = PropertiesService.getScriptProperties();
  let seq = Number(props.getProperty('SEQ') || 0);
  const updates = [];
  const appends = [];
  const written = {};
  list.forEach(function (r) {
    if (!r || !r.k) return;
    const cur = map[r.k];
    const t = Number(r.t) || Date.now();
    if (cur && cur.t >= t) return;
    seq++;
    const row = [String(r.k), JSON.stringify(r.v === undefined ? null : r.v), t, seq];
    if (cur && cur.row) { updates.push({ row: cur.row, vals: row }); map[r.k] = { row: cur.row, v: r.v, t: t, s: seq }; }
    else { appends.push(row); map[r.k] = { row: 0, v: r.v, t: t, s: seq }; }
    written[r.k] = t;
  });
  updates.forEach(function (u) { sh.getRange(u.row, 1, 1, 4).setValues([u.vals]); });
  if (appends.length) {
    const start = sh.getLastRow() + 1;
    sh.getRange(start, 1, appends.length, 4).setValues(appends);
    appends.forEach(function (a, i) { map[a[0]].row = start + i; });
  }
  props.setProperty('SEQ', String(seq));
  return written;
}

function readConfig_(ss) {
  const sh = ss.getSheetByName(SH.config);
  const n = sh.getLastRow();
  if (!n) return null;
  const txt = sh.getRange(1, 1, n, 1).getValues().map(function (r) { return r[0]; }).join('');
  try { return JSON.parse(txt); } catch (e) { return null; }
}

function writeConfig_(ss, config) {
  const sh = ss.getSheetByName(SH.config);
  const txt = JSON.stringify(config);
  const parts = [];
  for (let i = 0; i < txt.length; i += 40000) parts.push([txt.slice(i, i + 40000)]);
  sh.clearContents();
  sh.getRange(1, 1, parts.length, 1).setNumberFormat('@').setValues(parts);
}

// ---------------------------------------------------------------- ops

function sync_(ss, body) {
  const map = readRecords_(ss);
  const written = writeRecords_(ss, map, body.records || []);
  let config = readConfig_(ss);
  let configChanged = false;
  if (body.config && (!config || Number(body.config.t) > Number(config.t || 0))) {
    config = body.config;
    writeConfig_(ss, config);
    configChanged = true;
  }
  const cursor = Number(body.cursor) || 0;
  const out = [];
  const sent = {};
  Object.keys(map).forEach(function (k) {
    const r = map[k];
    if (r.s > cursor && written[k] !== r.t) { out.push({ k: k, v: r.v, t: r.t }); sent[k] = true; }
  });
  // A device sent an older value than the sheet has: send it the newer one back.
  (body.records || []).forEach(function (r) {
    const cur = r && map[r.k];
    if (cur && !sent[r.k] && cur.t > (Number(r.t) || 0)) { out.push({ k: r.k, v: cur.v, t: cur.t }); sent[r.k] = true; }
  });
  const res = {
    ok: true,
    records: out,
    cursor: Number(PropertiesService.getScriptProperties().getProperty('SEQ') || 0),
  };
  if (config && Number(config.t || 0) > Number(body.configT || 0)) res.config = config;
  if (config && (Object.keys(written).length || configChanged)) {
    try { rebuildReadable_(ss, map, config); } catch (e) { Logger.log('rebuild failed: ' + e); }
  }
  return res;
}

/** קיצור הדרך באייפון שולח: { op:'health', date, steps, sleepMinutes } */
function health_(ss, body) {
  const config = readConfig_(ss);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : isoDate_(new Date());
  const trackers = (config && config.trackers) || [];
  const idFor = function (key, fallback) {
    const t = trackers.filter(function (x) { return !x.deleted && x.source === 'health' && x.healthKey === key; })[0];
    return t ? t.id : fallback;
  };
  const list = [];
  const now = Date.now();
  const steps = Number(body.steps);
  // שינה: אפשר לשלוח בדקות, בשעות או בשניות
  let sleep = NaN;
  if (body.sleepMinutes != null) sleep = Number(body.sleepMinutes);
  else if (body.sleepHours != null) sleep = Number(body.sleepHours) * 60;
  else if (body.sleepSeconds != null) sleep = Number(body.sleepSeconds) / 60;
  else if (body.sleep != null) sleep = Number(body.sleep);
  if (body.steps != null && !isNaN(steps)) list.push({ k: 'd|' + date + '|' + idFor('steps', 'steps'), v: Math.round(steps), t: now });
  if (!isNaN(sleep) && sleep > 0) {
    list.push({ k: 'd|' + date + '|' + idFor('sleep', 'sleep'), v: Math.round(sleep), t: now });
  }
  const map = readRecords_(ss);
  const written = writeRecords_(ss, map, list);
  if (config && Object.keys(written).length) {
    try { rebuildReadable_(ss, map, config); } catch (e) { Logger.log('rebuild failed: ' + e); }
  }
  return { ok: true, saved: Object.keys(written).length, date: date };
}

// =====================================================================
// גיליונות קריאים וגרפים
// =====================================================================

function rebuildAll() {
  const ss = ss_();
  ensureSheets_(ss);
  const config = readConfig_(ss);
  if (!config) { SpreadsheetApp.getUi().alert('עוד אין נתונים מהאפליקציה. חבר את האפליקציה וסנכרן קודם.'); return; }
  PropertiesService.getScriptProperties().deleteProperty('CHART_SIG');
  rebuildReadable_(ss, readRecords_(ss), config);
}

function dailyColumns_(config, map) {
  const has = {};
  Object.keys(map).forEach(function (k) {
    if (k.indexOf('d|') === 0) has[k.split('|')[2]] = true;
  });
  return (config.trackers || []).filter(function (t) {
    return t.type !== 'text' && (!t.deleted || has[t.id]);
  });
}

// ---- חיי מעקב: באילו ימים הוא היה קיים, ואיזה יעד היה בתוקף בכל יום.
// כך מחיקה, כיבוי, הוספה או שינוי יעד משפיעים רק מאותו יום והלאה.
const MIN_DAY = '0000-01-01';

/** היום הראשון והאחרון עם ערך אמיתי, לכל מעקב. */
function daySpans_(map) {
  const out = {};
  Object.keys(map).forEach(function (k) {
    if (k.indexOf('d|') !== 0) return;
    const v = map[k].v;
    if (v === null || v === undefined || v === '' || v === false) return;
    const date = k.slice(2, 12), tid = k.slice(13);
    const s = out[tid];
    if (!s) out[tid] = [date, date];
    else { if (date < s[0]) s[0] = date; if (date > s[1]) s[1] = date; }
  });
  return out;
}

function lifeOf_(t, spans) {
  if (Array.isArray(t.life)) return t.life;
  if (!t.deleted && t.active) return [[MIN_DAY, null]];
  const s = spans[t.id];
  return s ? [[MIN_DAY, addDays_(s[1], 1)]] : [];
}

function existsOn_(t, d, spans) {
  const life = lifeOf_(t, spans);
  if (!life.length) return false;
  const s = spans[t.id];
  if (s && d >= s[0] && d < life[0][0]) return true;
  return life.some(function (p) { return d >= p[0] && (p[1] == null || d < p[1]); });
}

function goalOn_(t, d) {
  const h = t.goalHist;
  if (!Array.isArray(h) || !h.length) return t.goal;
  let g = h[0][1];
  h.forEach(function (p) { if (p[0] <= d) g = p[1]; });
  return g;
}

/** תדירות של פריט וי/איקס באותו יום: day, alt (פעם ביומיים) או week (t.times פעמים בשבוע). */
function freqOn_(t, d) {
  if (t.type !== 'check') return 'day';
  const h = t.freqHist;
  if (!Array.isArray(h) || !h.length) return t.freq || 'day';
  let f = h[0][1];
  h.forEach(function (p) { if (p[0] <= d) f = p[1]; });
  return f;
}
function isTask_(t) { return t.type === 'check' && (t.freq || 'day') !== 'day'; }
function sundayOf_(s) {
  const p = s.split('-').map(Number);
  return addDays_(s, -new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay());
}

function cellValue_(t, v) {
  if (v === null || v === undefined || v === '' || v === false) return '';
  if (v === true) return '✓';
  if (t.type === 'hours') return Math.round(Number(v) / 60 * 100) / 100;
  if (typeof v === 'object') return '';
  const n = Number(v);
  return isNaN(n) ? String(v) : n;
}

function rebuildReadable_(ss, map, config) {
  const cols = dailyColumns_(config, map);
  const spans = daySpans_(map);
  const allHabits = (config.trackers || []).filter(function (t) { return t.domain === 'habits' && t.type === 'check'; });

  // ---- יומי
  const dates = {};
  Object.keys(map).forEach(function (k) {
    const p = k.split('|');
    if ((p[0] === 'd' || p[0] === 'c') && /^\d{4}-\d{2}-\d{2}$/.test(p[1])) dates[p[1]] = true;
  });
  const dayList = Object.keys(dates).sort();
  const header = ['תאריך', 'יום', 'סיכום ערב', 'הרגלים %'].concat(cols.map(function (t) {
    const unit = t.type === 'hours' ? 'שעות' : (t.unit || '');
    return t.name + (unit && t.type !== 'check' && t.type !== 'daily' ? ' (' + unit + ')' : '') + (t.deleted ? ' · נמחק' : '');
  }));
  const rows = dayList.map(function (d) {
    const get = function (id) { const r = map['d|' + d + '|' + id]; return r ? r.v : null; };
    const habits = allHabits.filter(function (h) { return freqOn_(h, d) === 'day' && existsOn_(h, d, spans); });
    const doneHabits = habits.filter(function (h) { return get(h.id) === true; }).length;
    const c = map['c|' + d];
    return [dateObj_(d), dayName_(d), c && c.v === true ? '✓' : '', habits.length ? Math.round(doneHabits / habits.length * 100) : '']
      .concat(cols.map(function (t) { return cellValue_(t, get(t.id)); }));
  });
  writeTable_(ss.getSheetByName(SH.daily), header, rows, function (sh, n) {
    if (n) sh.getRange(2, 1, n, 1).setNumberFormat('dd.MM.yyyy');
    sh.setFrozenColumns(2);
  });

  // ---- שבועי
  const areas = config.areas || [];
  const trackerName = {};
  (config.trackers || []).forEach(function (t) { trackerName[t.id] = t.name; });
  const weeks = {};
  Object.keys(map).forEach(function (k) {
    const p = k.split('|');
    if (p[0] === 'w' || p[0] === 'wm' || p[0] === 'wf') weeks[p[1]] = true;
  });
  // כמה פעמים בשבוע נעשתה כל מטלה שאינה יומית
  const tasks = (config.trackers || []).filter(function (t) { return isTask_(t) && (!t.deleted || spans[t.id]); });
  const taskCount = {};
  Object.keys(map).forEach(function (k) {
    const p = k.split('|');
    if (p[0] !== 'd' || map[k].v !== true || !tasks.some(function (t) { return t.id === p[2]; })) return;
    const w = sundayOf_(p[1]);
    weeks[w] = true;
    taskCount[w + '|' + p[2]] = (taskCount[w + '|' + p[2]] || 0) + 1;
  });
  const wHeader = ['שבוע (מיום ראשון)', 'מידת השבוע', 'מיקוד'].concat(areas.map(function (a) { return a.name + (a.deleted ? ' · נמחק' : ''); }))
    .concat(tasks.map(function (t) { return t.name + ' (פעמים)' + (t.deleted ? ' · נמחק' : ''); }));
  const wRows = Object.keys(weeks).sort().map(function (w) {
    const wm = map['wm|' + w], wf = map['wf|' + w];
    return [dateObj_(w), wm ? (trackerName[wm.v] || '') : '', wf ? String(wf.v || '') : '']
      .concat(areas.map(function (a) { const r = map['w|' + w + '|' + a.id]; return r && r.v != null ? Number(r.v) : ''; }))
      .concat(tasks.map(function (t) { return taskCount[w + '|' + t.id] || ''; }));
  });
  writeTable_(ss.getSheetByName(SH.weekly), wHeader, wRows, function (sh, n) {
    if (n) sh.getRange(2, 1, n, 1).setNumberFormat('dd.MM.yyyy');
  });

  // ---- יומן פעולות
  const sport = { run: 'ריצה', walk: 'הליכה', bike: 'אופניים' };
  const feel = { hard: 'קשה', good: 'טוב', great: 'מצוין' };
  const lRows = Object.keys(map).filter(function (k) { return k.indexOf('l|') === 0; })
    .map(function (k) { return map[k].v; })
    .filter(function (l) { return l && !l.deleted && l.date; })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; })
    .map(function (l) {
      if (l.kind === 'workout') {
        return [dateObj_(l.date), 'אימון', sport[l.sport] || '', l.km || '', l.minutes || '', feel[l.feel] || '', ''];
      }
      return [dateObj_(l.date), 'לימוד', trackerName[l.track] || '', l.pos != null ? l.pos : '', l.minutes || '', '', l.note || ''];
    });
  writeTable_(ss.getSheetByName(SH.log), ['תאריך', 'סוג', 'מה', 'ק״מ / הגעתי עד', 'דקות', 'הרגשה', 'הערה'], lRows, function (sh, n) {
    if (n) sh.getRange(2, 1, n, 1).setNumberFormat('dd.MM.yyyy');
  });

  // ---- גרפים (נבנים מחדש רק כשהעמודות משתנות)
  const sig = header.join('|');
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('CHART_SIG') !== sig) {
    buildCharts_(ss, cols, header);
    props.setProperty('CHART_SIG', sig);
  }
}

function writeTable_(sh, header, rows, after) {
  sh.clearContents();
  sh.clearFormats();
  sh.getRange(1, 1, 1, header.length).setValues([header])
    .setFontWeight('bold').setBackground('#FACC15').setWrap(true).setVerticalAlignment('middle');
  if (rows.length) sh.getRange(2, 1, rows.length, header.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.setRightToLeft(true);
  if (after) after(sh, rows.length);
}

function buildCharts_(ss, cols, header) {
  const sh = ss.getSheetByName(SH.charts);
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  sh.clearContents();
  sh.getRange('A1').setValue('הגרפים מתעדכנים לבד מהגיליון "יומי".').setFontWeight('bold');
  const daily = ss.getSheetByName(SH.daily);
  const MAX = 3000;
  const dateRange = daily.getRange(1, 1, MAX, 1);
  const wanted = [];
  wanted.push({ col: 4, title: 'עמידה בהרגלים (%)', kind: 'column' });
  cols.forEach(function (t, i) {
    if (t.deleted || !t.active) return;
    if (['weight', 'sleep', 'steps', 'study', 'water', 'activity'].indexOf(t.id) >= 0 || t.homeChart) {
      wanted.push({ col: 5 + i, title: header[4 + i], kind: ['number', 'hours'].indexOf(t.type) >= 0 ? 'line' : 'column' });
    }
  });
  wanted.forEach(function (w, i) {
    const b = sh.newChart()
      .setChartType(w.kind === 'line' ? Charts.ChartType.LINE : Charts.ChartType.COLUMN)
      .addRange(dateRange)
      .addRange(daily.getRange(1, w.col, MAX, 1))
      .setNumHeaders(1)
      .setOption('title', w.title)
      .setOption('legend', { position: 'none' })
      .setOption('colors', [i % 2 ? '#22D3EE' : '#111111'])
      .setOption('interpolateNulls', true)
      .setOption('width', 620)
      .setOption('height', 300)
      .setPosition(3 + Math.floor(i / 2) * 16, 1 + (i % 2) * 7, 0, 0);
    sh.insertChart(b.build());
  });
}

// =====================================================================
// מייל שבועי במוצאי שבת
// =====================================================================

/** רץ כל 15 דקות (טריגר). שולח פעם אחת בכל מוצאי שבת. */
function weeklyTick() {
  const ss = ss_();
  const config = readConfig_(ss);
  if (!config || !config.settings || !config.settings.email || !config.settings.email.enabled) return;
  const now = new Date();
  const today = isoDate_(now);
  const dow = Number(Utilities.formatDate(now, TZ, 'u')) % 7; // 0 = ראשון ... 6 = שבת
  const back = dow === 6 ? 0 : dow === 0 ? 1 : dow === 1 ? 2 : -1;
  if (back < 0) return;
  const saturday = addDays_(today, -back);
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('LAST_EMAIL') === saturday) return;

  const geo = (config.settings.city && config.settings.city.id) || 281184;
  const havdalah = findHavdalah_(geo, saturday);
  if (!havdalah) return;
  const offset = Number(config.settings.email.offset) || 90;
  const sendAt = new Date(havdalah.getTime() + offset * 60000);
  if (now < sendAt || now.getTime() - sendAt.getTime() > 24 * 3600000) return;

  sendWeekly_(ss, config, saturday);
  props.setProperty('LAST_EMAIL', saturday);
}

/** צאת השבת, או צאת החג אם חג מתחיל במוצאי שבת. */
function findHavdalah_(geo, saturday) {
  const key = 'hebcal_' + geo + '_' + saturday;
  const cache = CacheService.getScriptCache();
  let items = null;
  const hit = cache.get(key);
  if (hit) items = JSON.parse(hit);
  else {
    const url = 'https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&c=on&M=on&i=on&geonameid=' + geo +
      '&start=' + saturday + '&end=' + addDays_(saturday, 3);
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    items = (JSON.parse(res.getContentText()).items || [])
      .filter(function (it) { return it.category === 'havdalah'; })
      .map(function (it) { return it.date; });
    cache.put(key, JSON.stringify(items), 6 * 3600);
  }
  const last = addDays_(saturday, 2);
  for (let i = 0; i < items.length; i++) {
    const d = String(items[i]).slice(0, 10);
    if (d >= saturday && d <= last) return new Date(items[i]);
  }
  return null;
}

/** שולח עכשיו את הסיכום של השבוע האחרון (לבדיקה). */
function sendTestEmail() {
  const ss = ss_();
  const config = readConfig_(ss);
  if (!config) { Logger.log('אין עדיין נתונים'); return; }
  const today = isoDate_(new Date());
  const dow = Number(Utilities.formatDate(new Date(), TZ, 'u')) % 7;
  const saturday = addDays_(today, dow === 6 ? 0 : -(dow + 1));
  sendWeekly_(ss, config, saturday);
  try { SpreadsheetApp.getUi().alert('נשלח מייל בדיקה ל-' + Session.getEffectiveUser().getEmail()); } catch (e) { /* עורך */ }
}

function sendWeekly_(ss, config, saturday) {
  const map = readRecords_(ss);
  const sunday = addDays_(saturday, -6);
  const days = [];
  for (let i = 0; i < 7; i++) days.push(addDays_(sunday, i));
  const val = function (d, id) { const r = map['d|' + d + '|' + id]; return r ? r.v : null; };
  const active = (config.trackers || []).filter(function (t) { return !t.deleted && t.active; });
  const byDomain = function (dom, types) {
    return active.filter(function (t) { return t.domain === dom && (!types || types.indexOf(t.type) >= 0); });
  };
  // מה שהיה קיים לפחות יום אחד השבוע, כולל מה שנמחק או כובה מאז.
  // כל פריט נמדד רק מול הימים שבהם היה קיים, ומול היעד שהיה בתוקף באותו יום.
  const spans = daySpans_(map);
  const daysOf = function (t) { return days.filter(function (d) { return freqOn_(t, d) === 'day' && existsOn_(t, d, spans); }); };
  const weekOf = function (dom, types) {
    return (config.trackers || []).filter(function (t) {
      return t.domain === dom && types.indexOf(t.type) >= 0 && daysOf(t).length;
    });
  };
  const isDone = function (t, d) {
    const v = val(d, t.id);
    const goal = goalOn_(t, d);
    if (t.type === 'check' || t.type === 'daily') return v === true;
    if (t.type === 'scale5') return v > 0;
    if (t.type === 'counter') return goal ? (v || 0) >= goal : (v || 0) > 0;
    if (t.type === 'hours') return goal ? (v || 0) >= goal * 60 : (v || 0) > 0;
    if (t.type === 'number' || t.type === 'minutes') return goal ? (v || 0) >= goal : v != null && v !== '';
    return v != null && v !== '';
  };
  const doneRow = function (t) {
    const ds = daysOf(t);
    const n = ds.filter(function (d) { return isDone(t, d); }).length;
    return barRow_(t.name, n / ds.length, n + '/' + ds.length);
  };
  const nums = function (id) {
    return days.map(function (d) { return Number(val(d, id)); }).filter(function (n) { return !isNaN(n) && n > 0; });
  };
  const avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
  const sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
  const hm = function (min) { min = Math.round(min || 0); return Math.floor(min / 60) + ':' + ('0' + (min % 60)).slice(-2); };
  const fmt = function (n, d) { return n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d || 0 }); };

  const sections = [];

  // הרגלים
  const habits = weekOf('habits', ['check']);
  if (habits.length) {
    const rows = habits.map(doneRow);
    const total = sum(habits.map(function (h) { return daysOf(h).filter(function (d) { return isDone(h, d); }).length; }));
    const possible = sum(habits.map(function (h) { return daysOf(h).length; }));
    sections.push(section_('הרגלים', Math.round(total / possible * 100) + '% עמידה', rows.join('')));
  }

  // מטלות שבועיות ודו-יומיות: פעם ביומיים = 3 פעמים בשבוע, בלי שבת
  const tasks = active.filter(isTask_);
  if (tasks.length) {
    sections.push(section_('מטלות השבוע', '', tasks.map(function (t) {
      const n = days.filter(function (d) { return isDone(t, d); }).length;
      const want = t.freq === 'alt' ? 3 : Math.max(1, Number(t.times) || 1);
      return barRow_(t.name, n / want, n + '/' + want);
    }).join('')));
  }

  // כושר ובריאות
  const health = [];
  active.filter(function (t) { return (t.domain === 'fit' || t.domain === 'health'); }).forEach(function (t) {
    const a = nums(t.id);
    if (!a.length) return;
    if (t.type === 'activity') health.push(statRow_(t.name, fmt(sum(a), 1) + ' ' + (t.unit || 'ק״מ'), t.goal ? 'יעד ' + t.goal : ''));
    else if (t.type === 'hours') health.push(statRow_(t.name, hm(avg(a)) + ' בממוצע', t.goal ? 'יעד ' + t.goal + ' שעות' : ''));
    else if (t.type === 'number' && !t.goal) {
      health.push(statRow_(t.name, fmt(a[a.length - 1], t.decimals || 0) + ' ' + (t.unit || ''),
        a.length > 1 ? changeText_(a[a.length - 1] - a[0], t.unit) : ''));
    } else health.push(statRow_(t.name, fmt(avg(a), t.type === 'counter' ? 1 : 0) + ' בממוצע', t.goal ? 'יעד ' + fmt(t.goal) : ''));
  });
  const workouts = Object.keys(map).filter(function (k) { return k.indexOf('l|') === 0; }).map(function (k) { return map[k].v; })
    .filter(function (l) { return l && !l.deleted && l.kind === 'workout' && l.date >= sunday && l.date <= saturday; });
  if (workouts.length) health.push(statRow_('אימונים', workouts.length + ' אימונים', ''));
  if (health.length) sections.push(section_('כושר ובריאות', '', health.join('')));

  // לימוד
  const learn = [];
  weekOf('learn', ['daily']).forEach(function (t) { learn.push(doneRow(t)); });
  const study = active.filter(function (t) { return t.type === 'minutes' && t.domain === 'learn'; });
  study.forEach(function (t) { const a = nums(t.id); if (a.length) learn.push(statRow_(t.name, hm(sum(a)) + ' שעות', '')); });
  active.filter(function (t) { return t.type === 'track'; }).forEach(function (t) {
    const cur = map['cur|' + t.id];
    const pos = cur && cur.v ? Number(cur.v.pos) || 0 : 0;
    learn.push(barRow_(t.name, t.total ? pos / t.total : 0, pos + '/' + (t.total || 0) + ' ' + (t.unit || '')));
  });
  if (learn.length) sections.push(section_('לימוד', '', learn.join('')));

  // יעדים
  const goals = active.filter(function (t) { return t.type === 'goal'; });
  if (goals.length) {
    sections.push(section_('יעדים עם תאריך', '', goals.map(function (g) {
      const p = goalProgress_(g, config, map);
      return barRow_(g.name, p, Math.round(p * 100) + '%' + (g.deadline ? ' · עד ' + shortDate_(g.deadline) : ''));
    }).join('')));
  }

  // חשבון נפש
  const soul = [];
  const soulItems = weekOf('soul', ['check', 'counter']);
  (config.groups || []).concat([{ id: '', title: 'עוד' }]).forEach(function (g) {
    const items = soulItems.filter(function (t) { return (t.group || '') === g.id; });
    if (!items.length) return;
    soul.push('<div style="font-weight:700;margin:10px 0 4px">' + esc_(g.title) + '</div>');
    items.forEach(function (t) { soul.push(doneRow(t)); });
  });
  const middot = byDomain('soul', ['scale5']);
  if (middot.length) {
    const wm = map['wm|' + sunday];
    soul.push('<div style="font-weight:700;margin:10px 0 4px">מידות (ממוצע 1–5)</div>');
    middot.forEach(function (m) {
      const a = avg(nums(m.id));
      soul.push(barRow_(m.name + (wm && wm.v === m.id ? ' ★' : ''), a ? a / 5 : 0, a ? fmt(a, 1) : '–'));
    });
  }
  const texts = byDomain('soul', ['text']);
  texts.forEach(function (t) {
    const lines = days.map(function (d) { const v = val(d, t.id); return v && String(v).trim() ? '<li><b>' + dayName_(d) + ':</b> ' + esc_(String(v)) + '</li>' : ''; }).join('');
    if (lines) soul.push('<div style="font-weight:700;margin:10px 0 4px">' + esc_(t.name) + '</div><ul style="margin:0;padding-right:18px">' + lines + '</ul>');
  });
  if (soul.length) sections.push(section_('חשבון נפש', '', soul.join('')));

  // דירוג שבועי
  const areas = (config.areas || []).filter(function (a) { return !a.deleted; });
  const rated = areas.map(function (a) { const r = map['w|' + sunday + '|' + a.id]; return r && r.v ? barRow_(a.name, r.v / 10, r.v + '/10') : ''; }).join('');
  if (rated) sections.push(section_('דירוג השבוע', '', rated));

  const checkins = days.filter(function (d) { return map['c|' + d] && map['c|' + d].v === true; }).length;
  const link = ss_().getUrl();
  const html =
    '<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;background:#F5F2EB;padding:20px;color:#111">' +
    '<div style="max-width:560px;margin:0 auto">' +
    '<div style="font-size:13px;color:#4a463d">' + shortDate_(sunday) + ' – ' + shortDate_(saturday) + '</div>' +
    '<h1 style="margin:4px 0 6px;font-size:28px">סיכום השבוע שלך</h1>' +
    '<div style="display:inline-block;background:#FACC15;border:2px solid #111;border-radius:10px;padding:4px 10px;font-weight:700">' +
    'מילאת סיכום ערב ' + checkins + ' מתוך 7 ימים</div>' +
    sections.join('') +
    '<p style="font-size:13px;margin-top:18px"><a href="' + link + '" style="color:#111">פתיחת הגיליון והגרפים</a> · שבוע טוב!</p>' +
    '</div></div>';
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: 'סיכום שבועי · ' + shortDate_(sunday) + '–' + shortDate_(saturday),
    htmlBody: html,
    name: 'מעקב אישי',
  });
}

function changeText_(diff, unit) {
  const d = Math.round(diff * 10) / 10;
  if (!d) return 'ללא שינוי השבוע';
  return (d < 0 ? 'ירידה של ' : 'עלייה של ') + Math.abs(d) + (unit ? ' ' + unit : '') + ' השבוע';
}

function goalProgress_(g, config, map) {
  const target = Number(g.target);
  const link = (config.trackers || []).filter(function (t) { return t.id === g.link; })[0];
  const series = function (id) {
    return Object.keys(map).filter(function (k) { return k.indexOf('d|') === 0 && k.split('|')[2] === id; })
      .map(function (k) { return [k.split('|')[1], Number(map[k].v)]; })
      .filter(function (p) { return !isNaN(p[1]) && (!g.since || p[0] >= g.since); })
      .sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
  };
  const clamp = function (x) { return Math.max(0, Math.min(1, x || 0)); };
  if (link && SUMMABLE.indexOf(link.type) >= 0) {
    return target ? clamp(series(link.id).reduce(function (a, p) { return a + p[1]; }, 0) / target) : 0;
  }
  if (link) {
    const s = series(link.id);
    if (!s.length) return 0;
    const start = g.start != null && g.start !== '' ? Number(g.start) : s[0][1];
    const cur = s[s.length - 1][1];
    return start === target ? 1 : clamp((start - cur) / (start - target));
  }
  const own = series(g.id);
  return own.length && target ? clamp(own[own.length - 1][1] / target) : 0;
}

// ---------------------------------------------------------------- email html helpers

function section_(title, badge, body) {
  return '<div style="background:#fff;border:2.5px solid #111;border-radius:18px;box-shadow:4px 4px 0 #111;padding:14px 16px;margin-top:16px">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
    '<span style="font-size:18px;font-weight:700">' + esc_(title) + '</span>' +
    (badge ? '<span style="border:2px solid #111;border-radius:9px;padding:1px 8px;font-size:12px;font-weight:700;margin-right:8px">' + esc_(badge) + '</span>' : '') +
    '</div>' + body + '</div>';
}

function barRow_(label, pct, value) {
  const w = Math.round(Math.max(0, Math.min(1, pct || 0)) * 100);
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:5px 0"><tr>' +
    '<td style="width:38%;font-size:14px;padding-left:8px">' + esc_(label) + '</td>' +
    '<td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:2px solid #111;border-radius:7px;height:12px;background:#fff"><tr>' +
    (w ? '<td style="width:' + w + '%;background:#22D3EE;height:10px;border-radius:5px"></td>' : '') + '<td></td></tr></table></td>' +
    '<td style="width:22%;text-align:left;font-size:13px;font-weight:700;padding-right:8px">' + esc_(value) + '</td></tr></table>';
}

function statRow_(label, value, sub) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0"><tr>' +
    '<td style="font-size:14px">' + esc_(label) + (sub ? '<div style="font-size:12px;color:#4a463d">' + esc_(sub) + '</div>' : '') + '</td>' +
    '<td style="text-align:left;font-size:17px;font-weight:700">' + esc_(value) + '</td></tr></table>';
}

// ---------------------------------------------------------------- dates

function isoDate_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function addDays_(s, n) {
  const p = s.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.toISOString().slice(0, 10);
}
function dateObj_(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
function dayName_(s) {
  const p = s.split('-').map(Number);
  return ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'][new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
}
function shortDate_(s) { const p = s.split('-'); return Number(p[2]) + '.' + Number(p[1]); }
function esc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
