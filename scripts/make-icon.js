// Draws assets/icon.png: an original pixel-art bronze orb (no game art used).
// The orb is shaded on a 32x32 grid with a small bronze palette, outlined, then
// scaled up 8x with hard pixel edges to 256x256. Run: node scripts/make-icon.js
const fs = require("node:fs");
const zlib = require("node:zlib");
const path = require("node:path");

const G = 32; // pixel grid
const SCALE = 8; // 32 * 8 = 256
const C = 16, R = 13.3; // orb centre and radius in grid pixels
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v) => Math.max(0, Math.min(1, v));

// Bronze palette, dark -> light. Every orb pixel is one of these.
const PAL = [
  [38, 18, 8], [72, 36, 14], [112, 60, 24], [150, 88, 36],
  [190, 122, 56], [224, 162, 88], [248, 206, 136], [255, 240, 205],
];
const OUTLINE = [22, 10, 4];
const SHADOW = [0, 0, 0, 90];

const LIGHT = norm([-0.6, -0.7, 0.5]);
const BAND = norm([0.35, 1, -0.25]); // tilted band around the orb
// 4x4 ordered dither so the shading steps look hand-placed
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

const grid = Array.from({ length: G }, () => Array(G).fill(null));
const inside = (x, y) => Math.hypot(x + 0.5 - C, y + 0.5 - C) <= R;

for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
  if (!inside(x, y)) continue;
  const dx = (x + 0.5 - C) / R, dy = (y + 0.5 - C) / R;
  const n = [dx, dy, Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy))];
  let l = 0.1 + 0.85 * Math.pow(clamp(dot(n, LIGHT)), 1.4); // 0..1 brightness
  l *= 0.55 + 0.45 * n[2]; // darker towards the edge
  const b = dot(n, BAND);
  if (Math.abs(b) < 0.12) l *= 0.3; // groove
  else if (b < -0.12 && b > -0.22) l = Math.min(1, l + 0.22); // lit lip under the groove
  const step = l * (PAL.length - 1) + (BAYER[y % 4][x % 4] / 16 - 0.5) * 0.55;
  grid[y][x] = PAL[Math.max(0, Math.min(PAL.length - 2, Math.round(step)))];
}

// Rivets: every few pixels along the groove, on the front of the orb.
for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
  if (!grid[y][x]) continue;
  const dx = (x + 0.5 - C) / R, dy = (y + 0.5 - C) / R;
  const n = [dx, dy, Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy))];
  if (Math.abs(dot(n, BAND)) < 0.06 && n[2] > 0.25 && x % 4 === 1) grid[y][x] = PAL[6];
}

// Specular highlight: a small hand-shaped glint.
const gx = 10, gy = 10;
for (const [ox, oy, i] of [[0, 0, 7], [1, 0, 7], [0, 1, 7], [1, 1, 6], [2, 0, 6], [0, 2, 6], [-1, 1, 6], [3, 3, 6]])
  grid[gy + oy][gx + ox] = PAL[i];

// 1px dark outline, and a pixel drop shadow below-right.
const out = grid.map((row) => row.slice());
for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
  if (grid[y][x]) continue;
  const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oy]) => grid[y + oy]?.[x + ox]);
  if (near) out[y][x] = OUTLINE;
  else if (Math.hypot(x + 0.5 - C - 1, y + 0.5 - C - 2) <= R + 1) out[y][x] = SHADOW;
}

// Scale up with hard edges and write the PNG.
const S = G * SCALE;
const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const c = out[Math.floor(y / SCALE)][Math.floor(x / SCALE)];
  const o = y * (S * 4 + 1) + 1 + x * 4;
  if (c) { raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = c[3] ?? 255; }
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(path.join(__dirname, "..", "assets", "icon.png"), Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
]));
console.log("wrote assets/icon.png");
