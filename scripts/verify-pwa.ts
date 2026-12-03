/**
 * Checks a finished build (`npm run build` first): the manifest, icons, and service worker are
 * in dist/ and consistent with each other. Exits non-zero with a list of problems otherwise.
 * Run with `npm run verify:pwa`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isOnDemand, ON_DEMAND_CHUNKS } from '../src/sw/precache';

const dist = 'dist';
const problems: string[] = [];
const need = (cond: boolean, msg: string): void => {
  if (!cond) problems.push(msg);
};
const read = (p: string): string => readFileSync(join(dist, p), 'utf8');

need(existsSync(dist), 'dist/ does not exist: run `npm run build` first');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const html = read('index.html');
need(html.includes('rel="manifest"'), 'index.html does not link the manifest');
need(html.includes('apple-touch-icon'), 'index.html does not link the Apple touch icon');

// Manifest.
need(existsSync(join(dist, 'manifest.webmanifest')), 'manifest.webmanifest missing from dist');
const manifest = JSON.parse(read('manifest.webmanifest')) as {
  display: string;
  theme_color: string;
  background_color: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
};
need(manifest.display === 'standalone', 'manifest display is not standalone');
need(
  manifest.theme_color === '#141218' && manifest.background_color === '#141218',
  'manifest colours are not the base colour',
);

// Icons: present, real PNGs, and the right size.
for (const icon of manifest.icons) {
  const file = join(dist, icon.src);
  need(existsSync(file), `icon missing: ${icon.src}`);
  if (!existsSync(file) || icon.type !== 'image/png') continue;
  const b = readFileSync(file);
  const isPng = b.subarray(1, 4).toString() === 'PNG';
  const [w, h] = icon.sizes.split('x').map(Number);
  need(isPng, `${icon.src} is not a PNG`);
  need(
    isPng && b.readUInt32BE(16) === w && b.readUInt32BE(20) === h,
    `${icon.src} is not ${icon.sizes}`,
  );
}
for (const must of ['192x192', '512x512'])
  need(
    manifest.icons.some((i) => i.sizes === must && i.type === 'image/png'),
    `no ${must} PNG icon`,
  );

// Service worker.
need(existsSync(join(dist, 'sw.js')), 'sw.js missing from dist');
if (existsSync(join(dist, 'sw.js'))) {
  const sw = read('sw.js');
  const version = /const VERSION = "([a-f0-9]+)"/.exec(sw)?.[1];
  need(!!version, 'sw.js has no cache version stamped in');
  const list = /const PRECACHE = (\[[\s\S]*?\]);/.exec(sw)?.[1];
  need(!!list, 'sw.js has no precache list');
  const urls: string[] = list ? JSON.parse(list) : [];
  need(urls[0] === '/', 'the page is not first in the precache list');
  const built = readdirSync(join(dist, 'assets'));
  for (const f of built.filter((n) => /\.(js|css)$/.test(n))) {
    if (isOnDemand(`assets/${f}`))
      need(!urls.includes(`/assets/${f}`), `/assets/${f} is on demand but precached`);
    else need(urls.includes(`/assets/${f}`), `/assets/${f} is not precached`);
  }
  for (const u of ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'])
    need(urls.includes(u), `${u} is not precached`);
  need(!urls.some((u) => u.startsWith('/api')), 'an /api path is in the precache list');
  need(!urls.includes('/sw.js'), 'the worker precaches itself');
  for (const u of urls)
    need(u === '/' || existsSync(join(dist, u)), `precached file does not exist: ${u}`);
  need(sw.includes("url.pathname.startsWith('/api/')"), 'sw.js does not leave /api/ alone');
  need(
    !sw.includes('__CACHE_VERSION__') && !sw.includes('__PRECACHE__'),
    'sw.js still has template tokens',
  );
  console.log(`sw.js: cache ditdah-${version}, ${urls.length} files`);
}

// The language model ships inside the entry script, so it is stored with it and works offline.
const entry = /<script type="module"[^>]*src="\/(assets\/[^"]+\.js)"/.exec(html)?.[1];
need(!!entry, 'index.html has no module entry script');
const entryJs = entry ? read(entry) : '';
need(
  /counts:(JSON\.parse\(`)?\{"":\{/.test(entryJs),
  'the language model is not in the entry script',
);
// The WebGL Home backdrops are code-split: each chunk exists, and the entry script carries none
// of it. The on-demand rule itself is checked against the precache list above.
const assets = readdirSync(join(dist, 'assets'));
const hasChunk = (name: string): boolean =>
  assets.some((n) => n.startsWith(`${name}-`) && n.endsWith('.js'));
need(hasChunk('ghost-fibers'), 'the on-demand WebGL2 hero chunk is missing');
need(!/ghost-fibers-canvas/.test(entryJs), 'GhostFibers code leaked into the entry script');
// ColorBends is required once the entry script imports it (Home wires it in on demand).
const colorBendsWired = /color-bends-[\w-]+\.js/.test(entryJs);
need(!colorBendsWired || hasChunk('color-bends'), 'the on-demand ColorBends chunk is missing');
need(!/uWarpStrength/.test(entryJs), 'ColorBends code leaked into the entry script');
for (const name of ON_DEMAND_CHUNKS)
  need(
    assets
      .filter((n) => n.startsWith(`${name}-`) && /\.(js|css)$/.test(n))
      .every((n) => isOnDemand(`assets/${n}`)),
    `a ${name} file is not treated as on demand`,
  );
need(existsSync(join(dist, '_headers')), '_headers missing from dist');

if (problems.length) {
  console.error(`PWA check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  'PWA check passed: manifest, icons, service worker, and offline model are all in dist/.',
);
