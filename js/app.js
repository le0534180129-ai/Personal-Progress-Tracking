// App shell: routing, bottom bar, delegated events, sync scheduling, service worker.

import { store } from './store.js';
import { ui } from './state.js';
import { today } from './util.js';
import { icons, closeSheet, sheetOpen } from './ui.js';
import { syncNow, scheduleSync, loadSefaria } from './sync.js';
import * as common from './screens/common.js';
import * as home from './screens/home.js';
import * as update from './screens/update.js';
import * as study from './screens/study.js';
import * as data from './screens/data.js';
import * as goals from './screens/goals.js';
import * as settings from './screens/settings.js';
import * as backfill from './screens/backfill.js';
import * as weigh from './screens/weigh.js';

const SCREENS = { home, update, study, data, goals, fill: backfill };
const TABS = [
  ['home', 'היום', icons.home],
  ['update', 'עדכון', icons.plus],
  ['study', 'לימוד', icons.book],
  ['data', 'נתונים', icons.chart],
  ['goals', 'מטרות', icons.target],
];

const ACTIONS = Object.assign({}, common.actions, update.actions, study.actions, data.actions, goals.actions, settings.actions, backfill.actions, weigh.actions, {
  go(ds) { location.hash = '#/' + ds.tab; },
});
const INPUTS = Object.assign({}, common.inputs, update.inputs, study.inputs, goals.inputs, settings.inputs, backfill.inputs, weigh.inputs);

const view = document.getElementById('view');
const settingsEl = document.getElementById('settings');
const nav = document.getElementById('tabbar');

nav.innerHTML = TABS.map(([id, label, icon]) => `<a href="#/${id}" data-tab="${id}">${icon}${label}</a>`).join('');

// ---------------------------------------------------------------- routing
function readHash() {
  const was = ui.tab;
  const h = (location.hash || '').replace(/^#\/?/, '');
  if (h === 'nefesh') { ui.tab = 'goals'; ui.goalsView = 'nefesh'; }
  else if (h === 'settings') { ui.settingsOpen = true; }
  else if (SCREENS[h]) { ui.tab = h; }
  else ui.tab = 'home';
  if (was === 'fill' && ui.tab !== 'fill') ui.date = today();   // the past day was only for that screen
}

let lastTab = null;
let pending = false;
function render() {
  const active = document.activeElement;
  const typing = active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) && (view.contains(active) || settingsEl.contains(active));
  if (typing && active.type !== 'file') { pending = true; return; }
  draw();
}
// Runs the action of a click or Enter, then draws even if a text field has focus.
function runAction(fn, ds, el, e) {
  fn(ds, el, e);
  if (pending) draw();
}
function draw() {
  pending = false;
  if (ui.date > today()) ui.date = today();
  view.innerHTML = SCREENS[ui.tab].render();
  nav.querySelectorAll('a').forEach((a) => {
    if (a.dataset.tab === (ui.tab === 'fill' ? 'update' : ui.tab)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (ui.settingsOpen) {
    const sc = settingsEl.firstElementChild ? settingsEl.firstElementChild.scrollTop : 0;
    settingsEl.innerHTML = settings.render();
    settingsEl.firstElementChild.scrollTop = sc;
    document.body.style.overflow = 'hidden';
  } else {
    settingsEl.innerHTML = '';
    document.body.style.overflow = '';
  }
  if (lastTab !== ui.tab) { window.scrollTo(0, 0); lastTab = ui.tab; }
}
document.addEventListener('focusout', () => { if (pending) setTimeout(() => { if (pending) render(); }, 0); });

window.addEventListener('hashchange', () => { readHash(); render(); });

// ---------------------------------------------------------------- events
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) { console.warn('no action', el.dataset.act); return; }
  e.preventDefault();
  runAction(fn, { ...el.dataset }, el, e);
});
function onInput(e, kind) {
  const el = e.target.closest && e.target.closest('[data-in]');
  if (!el) return;
  const fn = INPUTS[el.dataset.in];
  if (fn) fn(el.value, { ...el.dataset }, el, kind);
}
document.addEventListener('input', (e) => onInput(e, 'input'));
document.addEventListener('change', (e) => onInput(e, 'change'));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.enter) {
    e.preventDefault();
    const el = e.target;
    onInput({ target: el }, 'input');
    const fn = ACTIONS[el.dataset.enter];
    if (fn) runAction(fn, { ...el.dataset }, el, e);
  } else if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('step-val')) {
    e.target.blur();
  } else if (e.key === 'Escape') {
    if (sheetOpen()) closeSheet();
    else if (ui.settingsOpen) ACTIONS.closeSettings();
  }
});

// ---------------------------------------------------------------- lifecycle
store.load();
readHash();
store.on((kind) => {
  if (kind === 'data' || kind === 'config') scheduleSync(2500);
  render();
});
render();
loadSefaria(today());
syncNow();

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); syncNow(); return; }
  if (hiddenAt && Date.now() - hiddenAt > 10 * 60 * 1000) ui.date = today();
  loadSefaria(today());
  syncNow();
  render();
});
window.addEventListener('online', () => syncNow());
setInterval(() => { if (!document.hidden) syncNow(); }, 5 * 60 * 1000);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('sw', e));
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'navigate' && e.data.hash) location.hash = e.data.hash;
  });
}
