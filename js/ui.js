// Markup helpers in the Liquid Ink language. Every helper returns an HTML string;
// clicks are handled by delegation on [data-act] (see app.js).

import { esc } from './util.js';

const svg = (d, w = 22, sw = 2.2) =>
  `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const icons = {
  home: svg('<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>'),
  plus: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  book: svg('<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  target: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
  gear: svg('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 22, 2.6),
  pencil: svg('<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>', 18, 2.4),
};

/** Data attributes for delegated actions: act('toggle', {id: 'x'}) */
export function act(name, data = {}) {
  let s = `data-act="${esc(name)}"`;
  for (const [k, v] of Object.entries(data)) s += ` data-${k}="${esc(v)}"`;
  return s;
}

export function header({ sub = '', subAct = '', title, sticker = '', gear = true, close = false }) {
  const subHtml = subAct
    ? `<button class="hdr-sub" ${subAct}>${esc(sub)}</button>`
    : `<div class="hdr-sub">${esc(sub)}</div>`;
  return `<div class="hdr"><div>${subHtml}<h1 class="title">${esc(title)}</h1></div>
    <div class="hdr-end">${sticker ? `<span class="sticker">${esc(sticker)}</span>` : ''}
    ${gear ? `<button class="icon-btn" aria-label="הגדרות" ${act('openSettings')}>${icons.gear}</button>` : ''}
    ${close ? `<button class="icon-btn" aria-label="סגירה" ${act('closeSettings')}>${icons.close}</button>` : ''}</div></div>`;
}

export const badge = (text, cls = '') => `<span class="badge ${cls}">${esc(text)}</span>`;

export function cardHead(title, right = '', extra = '') {
  return `<div class="card-h"><div class="grp"><div class="card-t">${esc(title)}</div>${extra}</div>${right}</div>`;
}

export function bar(pct) {
  const p = Math.max(0, Math.min(100, Math.round((pct || 0) * 100)));
  return `<div class="bar" role="img" aria-label="${p}%"><i style="width:${p}%"></i></div>`;
}

/** `soft`: nothing left to do today, though it was done on another day. */
export function checkRow({ on, soft = false, name, meta = '', actAttr, label }) {
  return `<button class="chk" aria-pressed="${on}" ${actAttr} ${label ? `aria-label="${esc(label)}"` : ''}>
    <span aria-hidden="true" class="box ${on ? 'on' : soft ? 'soft' : ''}">${on || soft ? '✓' : ''}</span>
    <span class="name">${esc(name)}</span>${meta ? `<span class="meta">${esc(meta)}</span>` : ''}</button>`;
}

export function switchBtn(on, label, actAttr) {
  return `<button class="switch" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${actAttr}><span><i></i></span></button>`;
}

export function seg(options, current, actName, extra = {}) {
  return `<div class="seg" style="grid-template-columns:repeat(${options.length},minmax(0,1fr))">${options
    .map(([id, label]) => `<button aria-pressed="${id === current}" ${act(actName, { ...extra, v: id })}>${esc(label)}</button>`)
    .join('')}</div>`;
}

export function chips(options, current, actName, extra = {}) {
  return `<div class="chips">${options
    .map(([id, label]) => `<button class="chip" aria-pressed="${id === current}" ${act(actName, { ...extra, v: id })}>${esc(label)}</button>`)
    .join('')}</div>`;
}

export function field(label, inputHtml, id) {
  return `<div class="field"><label for="${id}">${esc(label)}</label>${inputHtml}</div>`;
}

// ---------- toast & sheets
let toastTimer;
export function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

/** Open a bottom sheet. `render()` returns its inner HTML and is re-run by refreshSheet(). */
let sheetState = null;
export function openSheet(title, render, { onClose } = {}) {
  closeSheet();
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="sheet ink" role="dialog" aria-modal="true" aria-label="${esc(title)}"></div>`;
  ov.addEventListener('click', (e) => { if (e.target === ov) closeSheet(); });
  document.body.appendChild(ov);
  sheetState = { ov, title, render, onClose };
  refreshSheet();
  const first = ov.querySelector('input,select,textarea,button:not([aria-label="סגירה"])');
  if (first && first.tagName !== 'BUTTON') setTimeout(() => first.focus({ preventScroll: true }), 50);
}
export function refreshSheet() {
  if (!sheetState) return;
  const el = sheetState.ov.querySelector('.sheet');
  const scroll = el.scrollTop;
  el.innerHTML = `<div class="card-h"><div class="card-t">${esc(sheetState.title)}</div>
    <button class="icon-btn sm" aria-label="סגירה" ${act('closeSheet')}>${icons.close}</button></div>${sheetState.render()}`;
  el.scrollTop = scroll;
}
export function closeSheet() {
  if (!sheetState) return;
  const { ov, onClose } = sheetState;
  sheetState = null;
  ov.remove();
  if (onClose) onClose();
}
export const sheetOpen = () => !!sheetState;
