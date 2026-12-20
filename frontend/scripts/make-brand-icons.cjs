/*
  Draws the Knektpay symbol (paper cowrie on a forest tile) into
  public/favicon.svg, public/favicon.ico, public/icons/icon-*.png and the
  Expo icons in ../mobile/assets.
  No dependencies: a small anti-aliased rasteriser and a PNG writer.

  Run from the frontend folder:  node scripts/make-brand-icons.cjs
  The cowrie geometry matches src/components/Logo.jsx. Change both together.
*/
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FOREST = [0x0b, 0x4f, 0x3a];
const PAPER = [0xf7, 0xfa, 0xf8];
const SHELL = { cx: 50, cy: 50, rx: 27, ry: 35, rotate: -14 };
const SLIT = [[50, 14], [40, 38], [60, 62], [50, 86]];
const HALF = 7.5;
const TEETH_N = 8;

const bez = (t) => {
  const [a, b, c, d] = SLIT; const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]);
};
const tan = (t) => {
  const [a, b, c, d] = SLIT; const u = 1 - t;
  const v = [0, 1].map((i) => 3 * u * u * (b[i] - a[i]) + 6 * u * t * (c[i] - b[i]) + 3 * t * t * (d[i] - c[i]));
  const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l];
};
const SLIT_POLY = Array.from({ length: 121 }, (_, i) => bez(i / 120));
const TEETH = Array.from({ length: TEETH_N }, (_, i) => {
  const t = 0.12 + (i * 0.76) / (TEETH_N - 1); const [x, y] = bez(t); const [tx, ty] = tan(t); const nx = -ty, ny = tx;
  const o = HALF + 1.5, n = HALF - 4;
  return [[x + nx * o, y + ny * o, x + nx * n, y + ny * n], [x - nx * o, y - ny * o, x - nx * n, y - ny * n]];
}).flat();

const distSeg = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1; const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};
const rad = (SHELL.rotate * Math.PI) / 180, cos = Math.cos(-rad), sin = Math.sin(-rad);
const inShell = (x, y) => {
  const dx = x - SHELL.cx, dy = y - SHELL.cy;
  const u = dx * cos - dy * sin, v = dx * sin + dy * cos;
  return (u * u) / (SHELL.rx * SHELL.rx) + (v * v) / (SHELL.ry * SHELL.ry) <= 1;
};
const inSlit = (x, y) => { for (let i = 0; i < SLIT_POLY.length - 1; i++) { const a = SLIT_POLY[i], b = SLIT_POLY[i + 1]; if (distSeg(x, y, a[0], a[1], b[0], b[1]) <= HALF) return true; } return false; };
const inTooth = (x, y) => TEETH.some(([x1, y1, x2, y2]) => distSeg(x, y, x1, y1, x2, y2) <= 2.3);
const inTile = (x, y, r) => {
  if (!r) return x >= 0 && x <= 100 && y >= 0 && y <= 100;
  const cx = Math.min(Math.max(x, r), 100 - r), cy = Math.min(Math.max(y, r), 100 - r);
  return x >= 0 && x <= 100 && y >= 0 && y <= 100 && Math.hypot(x - cx, y - cy) <= r;
};

// Colour of one point of the 100 x 100 symbol, or null when it is transparent.
// opts.tile: draw the forest tile (default). opts.scale: shrink the cowrie inside the canvas.
// opts.mono: draw only the cowrie shape in one colour (Android themed icon).
const sample = (x, y, radius, opts = {}) => {
  const tile = opts.tile !== false;
  if (tile && !inTile(x, y, radius)) return null;
  if (opts.scale) { x = 50 + (x - 50) / opts.scale; y = 50 + (y - 50) / opts.scale; }
  if (inShell(x, y)) {
    if (opts.mono) return inTooth(x, y) || !inSlit(x, y) ? [0, 0, 0] : null;
    return inTooth(x, y) || !inSlit(x, y) ? PAPER : (tile ? FOREST : null);
  }
  return tile ? FOREST : null;
};

function render(size, radius, opts) {
  const ss = 4, px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sj = 0; sj < ss; sj++) for (let si = 0; si < ss; si++) {
      const c = sample(((i + (si + 0.5) / ss) / size) * 100, ((j + (sj + 0.5) / ss) / size) * 100, radius, opts);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
    }
    const o = (j * size + i) * 4, n = ss * ss;
    px[o] = a ? Math.round(r / a) : 0; px[o + 1] = a ? Math.round(g / a) : 0; px[o + 2] = a ? Math.round(b / a) : 0; px[o + 3] = Math.round((a / n) * 255);
  }
  return px;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const pub = path.join(__dirname, '..', 'public');
// PNG app icons are full-bleed squares: iOS and Android round them, and transparent corners turn black on iOS.
for (const s of [72, 96, 128, 144, 152, 192, 384, 512]) fs.writeFileSync(path.join(pub, 'icons', `icon-${s}x${s}.png`), png(s, render(s, 0)));

// Mobile app assets (Expo)
const mobile = path.join(__dirname, '..', '..', 'mobile', 'assets');
if (fs.existsSync(mobile)) {
  const solid = (size) => { const b = Buffer.alloc(size * size * 4); for (let i = 0; i < size * size; i++) { b[i * 4] = FOREST[0]; b[i * 4 + 1] = FOREST[1]; b[i * 4 + 2] = FOREST[2]; b[i * 4 + 3] = 255; } return b; };
  fs.writeFileSync(path.join(mobile, 'icon.png'), png(1024, render(1024, 0)));
  fs.writeFileSync(path.join(mobile, 'splash-icon.png'), png(1024, render(1024, 22)));
  fs.writeFileSync(path.join(mobile, 'favicon.png'), png(48, render(48, 22)));
  fs.writeFileSync(path.join(mobile, 'android-icon-background.png'), png(512, solid(512)));
  fs.writeFileSync(path.join(mobile, 'android-icon-foreground.png'), png(512, render(512, 0, { tile: false, scale: 0.62 })));
  fs.writeFileSync(path.join(mobile, 'android-icon-monochrome.png'), png(432, render(432, 0, { tile: false, scale: 0.62, mono: true })));
}

// favicon.ico: one 32 x 32 PNG image with the rounded tile
const ico32 = png(32, render(32, 22));
const head = Buffer.alloc(22); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head[6] = 32; head[7] = 32; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(ico32.length, 14); head.writeUInt32LE(22, 18);
fs.writeFileSync(path.join(pub, 'favicon.ico'), Buffer.concat([head, ico32]));

// favicon.svg
const f = (n) => +n.toFixed(2);
const teeth = TEETH.map(([x1, y1, x2, y2]) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`).join('');
const rot = `rotate(${SHELL.rotate} ${SHELL.cx} ${SHELL.cy})`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><clipPath id="s"><ellipse cx="${SHELL.cx}" cy="${SHELL.cy}" rx="${SHELL.rx}" ry="${SHELL.ry}" transform="${rot}"/></clipPath></defs><rect width="100" height="100" rx="22" fill="#0b4f3a"/><ellipse cx="${SHELL.cx}" cy="${SHELL.cy}" rx="${SHELL.rx}" ry="${SHELL.ry}" transform="${rot}" fill="#f7faf8"/><g clip-path="url(#s)"><path d="M${SLIT[0].join(' ')} C${SLIT[1].join(' ')} ${SLIT[2].join(' ')} ${SLIT[3].join(' ')}" fill="none" stroke="#0b4f3a" stroke-width="${HALF * 2}"/><g stroke="#f7faf8" stroke-width="4.6" stroke-linecap="round">${teeth}</g></g></svg>\n`;
fs.writeFileSync(path.join(pub, 'favicon.svg'), svg);
console.log('wrote favicon.svg, favicon.ico and 8 PNG icons');
