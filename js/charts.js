// Ink-style SVG charts. Time runs right-to-left (oldest on the right), as in the design.

import { esc, round } from './util.js';

const C = (r) => 2 * Math.PI * r;

/** Three nested progress rings: [{pct, color}] outer to inner. */
export function rings(list, label) {
  const radii = [48, 34, 20];
  const parts = list.slice(0, 3).map((r, i) => {
    const rad = radii[i];
    const circ = C(rad);
    const len = Math.max(0.001, Math.min(1, r.pct || 0)) * circ;
    const dash = `${len.toFixed(1)} ${circ.toFixed(1)}`;
    const show = (r.pct || 0) > 0.005;
    return `<circle cx="56" cy="56" r="${rad}" fill="none" stroke="#111" stroke-opacity=".1" stroke-width="10"/>
      ${show ? `<circle cx="56" cy="56" r="${rad}" fill="none" stroke="#111" stroke-width="13" stroke-linecap="round" stroke-dasharray="${dash}" transform="rotate(-90 56 56)"/>
      <circle cx="56" cy="56" r="${rad}" fill="none" stroke="${r.color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${dash}" transform="rotate(-90 56 56)"/>` : ''}`;
  });
  return `<svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="${esc(label)}" style="flex:none">${parts.join('')}</svg>`;
}

function scaleY(values, top, bottom) {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08;
  hi += pad; lo -= pad;
  return (v) => top + ((hi - v) / (hi - lo)) * (bottom - top);
}

/**
 * Smooth weekly line with a label under every slot (home screen).
 * slots: [{label, v|null}] oldest first.
 */
export function weekLine(slots, label) {
  const n = slots.length;
  const xOf = (i) => 296 - (i * 276) / (n - 1);
  const pts = slots.map((s, i) => (s.v == null ? null : { x: xOf(i), v: s.v, i })).filter(Boolean);
  const y = scaleY(pts.map((p) => p.v), 6, 100);
  pts.forEach((p) => { p.y = y(p.v); });
  let d = '';
  pts.forEach((p, k) => {
    if (k === 0) { d = `M${p.x.toFixed(1)} ${p.y.toFixed(1)}`; return; }
    const q = pts[k - 1];
    const mx = ((q.x + p.x) / 2).toFixed(1);
    d += ` C${mx} ${q.y.toFixed(1)} ${mx} ${p.y.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  });
  const first = pts[0], last = pts[pts.length - 1];
  const area = `${d} L${last.x.toFixed(1)} 106 L${first.x.toFixed(1)} 106Z`;
  const dots = pts.map((p, k) => k === pts.length - 1
    ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7" fill="#facc15" stroke="#111" stroke-width="2.5"/>`
    : `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5.5" fill="#fff" stroke="#111" stroke-width="2.5"/>`).join('');
  const labels = slots.map((s, i) => `<text x="${xOf(i).toFixed(1)}" y="122" text-anchor="middle" font-size="11" font-weight="600" fill="#4a463d">${esc(s.label)}</text>`).join('');
  return `<svg width="100%" viewBox="0 0 320 126" role="img" aria-label="${esc(label)}">
    <defs><linearGradient id="wf" x1="1" x2="0"><stop offset="0" stop-color="#22d3ee" stop-opacity=".12"/><stop offset="1" stop-color="#22d3ee" stop-opacity=".32"/></linearGradient></defs>
    <line x1="10" y1="40" x2="310" y2="40" stroke="#111" stroke-opacity=".18" stroke-dasharray="4 5"/>
    <line x1="10" y1="75" x2="310" y2="75" stroke="#111" stroke-opacity=".18" stroke-dasharray="4 5"/>
    <path d="${area}" fill="url(#wf)"/><path d="${d}" fill="none" stroke="#111" stroke-width="3.5" stroke-linecap="round"/>${dots}${labels}</svg>`;
}

/** Straight line over a period (data screen). points: [[date, v]] oldest first; xs from date index. */
export function periodLine(points, { from, days, startLabel, endLabel, label }) {
  const xOf = (idx) => 308 - (idx * 296) / Math.max(1, days - 1);
  const pts = points.map(([idx, v]) => ({ x: xOf(idx), v }));
  const y = scaleY(pts.map((p) => p.v), 14, 94);
  pts.forEach((p) => { p.y = y(p.v); });
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const first = pts[0], last = pts[pts.length - 1];
  const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v));
  return `<svg width="100%" viewBox="0 0 320 112" role="img" aria-label="${esc(label)}">
    <line x1="8" y1="30" x2="312" y2="30" stroke="#111" stroke-opacity=".15" stroke-dasharray="4 5"/>
    <line x1="8" y1="64" x2="312" y2="64" stroke="#111" stroke-opacity=".15" stroke-dasharray="4 5"/>
    <path d="${d} L${last.x.toFixed(1)} 96 L${first.x.toFixed(1)} 96Z" fill="#22d3ee" fill-opacity=".22"/>
    <path d="${d}" fill="none" stroke="#111" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${first.x.toFixed(1)}" cy="${first.y.toFixed(1)}" r="5.5" fill="#fff" stroke="#111" stroke-width="2.5"/>
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="7" fill="#facc15" stroke="#111" stroke-width="2.5"/>
    <text x="312" y="10" text-anchor="end" font-size="10" font-weight="600" fill="#4a463d">${esc(String(round(hi, 1)))}</text>
    <text x="312" y="92" text-anchor="end" font-size="10" font-weight="600" fill="#4a463d">${esc(String(round(lo, 1)))}</text>
    <text x="308" y="110" text-anchor="end" font-size="11" font-weight="600" fill="#4a463d">${esc(startLabel)}</text>
    <text x="12" y="110" font-size="11" font-weight="600" fill="#4a463d">${esc(endLabel)}</text></svg>`;
}

/** Bars, oldest on the right; the last bar is today (yellow). slots: [{v|null}] */
export function bars(slots, { startLabel, endLabel, label, avgLabel = 'ממוצע' }) {
  const n = slots.length;
  const vals = slots.map((s) => s.v || 0);
  const max = Math.max(1, ...vals);
  const withData = slots.filter((s) => s.v);
  const avg = withData.length ? withData.reduce((a, s) => a + s.v, 0) / withData.length : 0;
  const slot = 300 / n;
  const w = Math.min(16, Math.max(4, slot * 0.62));
  const yOf = (v) => 77 - (v / max) * 72;
  const rects = slots.map((s, i) => {
    const cx = 310 - slot * i - slot / 2;
    const x = (cx - w / 2).toFixed(1);
    const isLast = i === n - 1;
    if (!s.v) return `<rect x="${x}" y="67" width="${w.toFixed(1)}" height="10" rx="3" fill="none" stroke="#111" stroke-opacity=".4" stroke-width="2" stroke-dasharray="3 3"/>`;
    const y = yOf(s.v);
    return `<rect x="${x}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${(77 - y).toFixed(1)}" rx="${Math.min(4, w / 3).toFixed(1)}" fill="${isLast ? '#facc15' : '#22d3ee'}" stroke="#111" stroke-width="2"/>`;
  }).join('');
  const ay = yOf(avg);
  return `<svg width="100%" viewBox="0 0 320 92" role="img" aria-label="${esc(label)}">
    ${avg ? `<line x1="4" y1="${ay.toFixed(1)}" x2="316" y2="${ay.toFixed(1)}" stroke="#111" stroke-opacity=".35" stroke-width="2" stroke-dasharray="5 5"/>
    <text x="4" y="${Math.max(10, ay - 5).toFixed(1)}" font-size="11" font-weight="700" fill="#111" paint-order="stroke" stroke="#fff" stroke-width="4" stroke-linejoin="round">${esc(String(Math.round(avg)))} ${esc(avgLabel)}</text>` : ''}
    ${rects}<line x1="4" y1="77" x2="316" y2="77" stroke="#111" stroke-width="2.5"/>
    <text x="310" y="90" text-anchor="end" font-size="11" font-weight="600" fill="#4a463d">${esc(startLabel)}</text>
    <text x="10" y="90" font-size="11" font-weight="600" fill="#4a463d">${esc(endLabel)}</text></svg>`;
}
