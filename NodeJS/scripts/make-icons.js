// Draws the app icons (a square spiral maze with a red goal) into public/icons as PNGs.
// No dependencies: a tiny PNG encoder on top of node:zlib. Run: node scripts/make-icons.js
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function crc32(buf) {
  let c, crc = ~0;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const BG = [43, 30, 19, 255], WALL = [232, 201, 138, 255], GOAL = [192, 57, 43, 255];
// Spiral wall segments in a 0..1 box, as thick lines: [x1,y1,x2,y2].
const W = 0.06;
const segs = [
  [.2, .2, .8, .2], [.8, .2, .8, .8], [.8, .8, .32, .8], [.32, .8, .32, .38],
  [.32, .38, .62, .38], [.62, .38, .62, .62], [.2, .2, .2, .92 - .12],
];
function dist(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
// scale < 1 shrinks the art toward the centre (maskable icons need a safe zone).
function art(scale, rounded) {
  return (u, v) => {
    if (rounded) {
      const r = 0.18, cx = Math.min(Math.max(u, r), 1 - r), cy = Math.min(Math.max(v, r), 1 - r);
      if (Math.hypot(u - cx, v - cy) > r) return [0, 0, 0, 0];
    }
    const x = (u - 0.5) / scale + 0.5, y = (v - 0.5) / scale + 0.5;
    if (Math.hypot(x - 0.47, y - 0.5) < 0.055) return GOAL;
    for (const s of segs) if (dist(x, y, s) < W / 2) return WALL;
    return BG;
  };
}

const out = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), png(192, art(1, true)));
fs.writeFileSync(path.join(out, 'icon-512.png'), png(512, art(1, true)));
fs.writeFileSync(path.join(out, 'maskable-512.png'), png(512, art(0.7, false)));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), png(180, art(0.9, false)));
console.log('icons written to', out);
