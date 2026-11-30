/**
 * Draws the app icons: a dot and a dash in the ITU 1:3 proportion, in the Dot amber and Dash teal
 * on the warm base colour, with colours read from the design tokens. Writes PNGs (192, 512, a
 * full-bleed maskable 512, and the 180 px Apple touch icon) and an SVG into public/icons/.
 * Run with `npm run build:icons`. Deterministic, and no image library is needed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const tokens = readFileSync('src/ui/styles/tokens.css', 'utf8');
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokens);
  if (!m?.[1]) throw new Error(`token --${name} not found`);
  return m[1].toLowerCase();
};
const rgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];
const BG = token('color-bg-base');
const DOT = token('color-accent-primary');
const DASH = token('color-accent-secondary');

// Geometry in a unit square. Dot = 1 unit, dash = 3 units, gap = 0.5 unit (all in `d`).
const d = 0.17;
const gap = d / 2;
const total = d + gap + 3 * d;
const left = (1 - total) / 2;
const dot = { cx: left + d / 2, cy: 0.5, r: d / 2 };
const dash = {
  x0: left + d + gap,
  x1: left + d + gap + 3 * d,
  y0: 0.5 - d / 2,
  y1: 0.5 + d / 2,
  r: d / 2,
};

const inRoundedRect = (
  x: number,
  y: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): boolean => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

/** Colour at a point, or null where the icon is transparent. `rounded` clips to a rounded square. */
function sample(x: number, y: number, rounded: boolean): [number, number, number] | null {
  if (rounded && !inRoundedRect(x, y, 0, 0, 1, 1, 0.2)) return null;
  if ((x - dot.cx) ** 2 + (y - dot.cy) ** 2 <= dot.r ** 2) return rgb(DOT);
  if (inRoundedRect(x, y, dash.x0, dash.y0, dash.x1, dash.y1, dash.r)) return rgb(DASH);
  return rgb(BG);
}

function render(size: number, rounded: boolean): Buffer {
  const SS = 4;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0; // filter: none
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, rounded);
          if (c) {
            r += c[0];
            g += c[1];
            b += c[2];
            a += 1;
          }
        }
      }
      const o = py * (size * 4 + 1) + 1 + px * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((255 * a) / (SS * SS));
    }
  }
  return raw;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

function png(size: number, rounded: boolean): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(render(size, rounded), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const f = (n: number): string => (n * 512).toFixed(1).replace(/\.0$/, '');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="DitDah: a dot and a dash">
  <rect width="512" height="512" rx="${f(0.2)}" fill="${BG}"/>
  <circle cx="${f(dot.cx)}" cy="${f(dot.cy)}" r="${f(dot.r)}" fill="${DOT}"/>
  <rect x="${f(dash.x0)}" y="${f(dash.y0)}" width="${f(dash.x1 - dash.x0)}" height="${f(dash.y1 - dash.y0)}" rx="${f(dash.r)}" fill="${DASH}"/>
</svg>
`;

mkdirSync('public/icons', { recursive: true });
const out: Array<[string, Buffer | string]> = [
  ['icon-192.png', png(192, true)],
  ['icon-512.png', png(512, true)],
  ['icon-maskable-512.png', png(512, false)], // full bleed: the platform applies its own mask
  ['apple-touch-icon.png', png(180, false)], // iOS rounds the corners itself
  ['icon.svg', svg],
];
for (const [name, data] of out) {
  writeFileSync(`public/icons/${name}`, data);
  console.log(`public/icons/${name} (${data.length} bytes)`);
}
