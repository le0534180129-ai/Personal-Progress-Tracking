// השלמה — filling in Shabbat (and the Friday before it), or any past day, in one place.

import { store } from '../store.js';
import { ui, setUi } from '../state.js';
import { esc, today, addDays, parseIso, fmtLong, DAY_NAMES } from '../util.js';
import { header, act, seg, openSheet, closeSheet, toast } from '../ui.js';
import { checkinDone } from '../stats.js';
import { tasksCard } from './common.js';
import { steppersCard, habitsCard } from './update.js';
import { dailyCard } from './study.js';
import { soulCards } from './goals.js';
import { markCheckinDone, syncNow, shabbatOver, loadHavdalah } from '../sync.js';

const dow = (d) => parseIso(d).getDay();
/** The latest Saturday that is already over. */
function lastShabbat() {
  const t = today();
  const sat = addDays(t, -((dow(t) + 1) % 7));
  if (sat !== t) return sat;
  loadHavdalah(sat);
  return shabbatOver(sat) ? sat : addDays(sat, -7);
}

/** Reminder card, shown after Shabbat until it is filled in or dismissed. */
export function shabbatBanner() {
  const sat = lastShabbat();
  if (checkinDone(sat) || store.local.shabbatSkip === sat) return '';
  return `<div class="ink card" style="background:var(--yellow);gap:10px">
    <div class="card-h"><div class="card-t">שבת עוד לא מולאה</div>
      <button class="x-btn" aria-label="לא להזכיר על השבת הזאת" ${act('skipShabbat', { d: sat })}>×</button></div>
    <button class="btn" ${act('openFill', { d: sat })}>השלמת שבת</button></div>`;
}

export function render() {
  if (!ui.fillDate || ui.fillDate > today()) ui.fillDate = lastShabbat();
  const d = ui.fillDate;
  ui.date = d;                       // the steppers and the study sheet write to ui.date
  const sat = dow(d) === 5 ? addDays(d, 1) : dow(d) === 6 ? d : '';
  const pair = sat && sat <= today() ? [[addDays(sat, -1), 'יום שישי'], [sat, 'שבת']] : null;
  const saved = checkinDone(d);
  const name = dow(d) === 6 ? 'שבת' : `יום ${DAY_NAMES[dow(d)]}`;
  return `<main class="screen">
    ${header({ sub: fmtLong(d) + ' · שינוי', subAct: act('pickFillDay'), title: `השלמת ${name}`, sticker: saved ? 'נשמר ✓' : '' })}
    ${pair ? seg(pair, d, 'fillDay') : ''}
    <div class="col">
      ${dailyCard(d)}
      ${habitsCard(d, 'הרגלים')}
      ${tasksCard(d)}
      ${steppersCard(d)}
      <button class="btn-dashed" ${act('studyLog')}>+ רישום זמן לימוד</button>
    </div>
    <div class="col">
      ${soulCards(d)}
      <button class="btn-primary" ${act('saveFill')}>שמירת ${name}</button>
    </div>
  </main>`;
}

export const actions = {
  openFill(ds) {
    ui.fillDate = ds.d || lastShabbat();
    location.hash = '#/fill';
  },
  fillDay(ds) { setUi({ fillDate: ds.v }); window.scrollTo(0, 0); },
  skipShabbat(ds) {
    store.local.shabbatSkip = ds.d;
    store.persist();
    store.emit('ui');
  },
  pickFillDay() {
    const max = addDays(today(), -1);
    openSheet('איזה יום להשלים?', () => `<div class="field"><label for="fill-date">תאריך</label>
      <input id="fill-date" class="inp" type="date" max="${max}" value="${esc(ui.fillDate)}" data-in="fillDate"></div>
      <div class="note">אפשר להשלים כל יום שעבר, למשל חג.</div>`);
  },
  saveFill() {
    document.activeElement?.blur?.();
    const d = ui.fillDate;
    store.set(`c|${d}`, true);
    markCheckinDone(d);
    syncNow();
    const other = dow(d) === 6 ? addDays(d, -1) : dow(d) === 5 ? addDays(d, 1) : '';
    if (other && other <= today() && !checkinDone(other)) {
      setUi({ fillDate: other });
      window.scrollTo(0, 0);
      toast(dow(other) === 5 ? 'שבת נשמרה. נשאר יום שישי' : 'יום שישי נשמר. נשארה שבת');
      return;
    }
    toast('נשמר');
    location.hash = '#/home';
  },
};

export const inputs = {
  fillDate(value, ds, el, ev) {
    if (ev !== 'change' || !value) return;
    ui.fillDate = value > today() ? today() : value;
    closeSheet();
    store.emit('ui');
  },
};
