// Draws the app icons (ink card with progress rings) as PNG files, no dependencies.
// Run: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(OUT, { recursive: true });

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PAPER = hex('#F5F2EB'), INK = hex('#111111'), WHITE = [1, 1, 1], YELLOW = hex('#FACC15'), CYAN = hex('#22D3EE');

function roundRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= x0 && x <= x1 && y >= y0 && y <= y1;
}
function inArc(x, y, R, w, frac) {
  const dx = x - 256, dy = y - 256;
  const d = Math.hypot(dx, dy);
  // angle from top, clockwise, 0..1
  let a = Math.atan2(dx, -dy) / (2 * Math.PI);
  if (a < 0) a += 1;
  if (Math.abs(d - R) <= w / 2 && a <= frac) return true;
  // round caps
  const caps = [0, frac].map((f) => [256 + R * Math.sin(f * 2 * Math.PI), 256 - R * Math.cos(f * 2 * Math.PI)]);
  return caps.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= (w / 2) ** 2);
}
const inRing = (x, y, R, w) => Math.abs(Math.hypot(x - 256, y - 256) - R) <= w / 2;

/** Color of a point in the 512 design space. */
function shade(x, y) {
  let c = PAPER;
  const mix = (col, a = 1) => { c = c.map((v, i) => v * (1 - a) + col[i] * a); };
  const [x0, y0, x1, y1, r] = [70, 70, 430, 430, 84];
  if (roundRect(x, y, x0 + 18, y0 + 18, x1 + 18, y1 + 18, r)) mix(INK); // hard shadow
  if (roundRect(x, y, x0, y0, x1, y1, r)) mix(INK);                     // border
  if (roundRect(x, y, x0 + 13, y0 + 13, x1 - 13, y1 - 13, r - 13)) mix(WHITE);
  const rings = [[124, 0.78, YELLOW], [86, 0.62, CYAN], [48, 0.7, WHITE]];
  for (const [R, f, col] of rings) {
    if (inRing(x, y, R, 26)) mix(INK, 0.1);
    if (inArc(x, y, R, 36, f)) mix(INK);
    if (inArc(x, y, R, 22, f)) mix(col);
  }
  return c;
}

function png(size, scale) {
  const S = 3; // supersampling
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const k = 512 / size;
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        let x = (px + (sx + 0.5) / S) * k, y = (py + (sy + 0.5) / S) * k;
        x = 256 + (x - 256) / scale; y = 256 + (y - 256) / scale;
        const c = shade(x, y);
        acc = acc.map((v, i) => v + c[i]);
      }
      const o = py * (size * 4 + 1) + 1 + px * 4;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round((acc[i] / (S * S)) * 255);
      raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return c ^ -1;
}

const files = [['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['apple-touch-icon.png', 180, 1], ['maskable-512.png', 512, 0.78]];
for (const [name, size, scale] of files) {
  writeFileSync(join(OUT, name), png(size, scale));
  console.log('wrote', name);
}

writeFileSync(join(OUT, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect x="7" y="7" width="52" height="52" rx="12" fill="#111"/><rect x="4" y="4" width="52" height="52" rx="12" fill="#111"/>
<rect x="7" y="7" width="46" height="46" rx="9" fill="#fff"/>
<circle cx="30" cy="30" r="15" fill="none" stroke="#111" stroke-width="7" stroke-linecap="round" stroke-dasharray="73 95" transform="rotate(-90 30 30)"/>
<circle cx="30" cy="30" r="15" fill="none" stroke="#FACC15" stroke-width="4" stroke-linecap="round" stroke-dasharray="73 95" transform="rotate(-90 30 30)"/>
<circle cx="30" cy="30" r="7" fill="none" stroke="#111" stroke-width="6" stroke-linecap="round" stroke-dasharray="28 44" transform="rotate(-90 30 30)"/>
<circle cx="30" cy="30" r="7" fill="none" stroke="#22D3EE" stroke-width="3.4" stroke-linecap="round" stroke-dasharray="28 44" transform="rotate(-90 30 30)"/>
</svg>`);
console.log('wrote favicon.svg');
