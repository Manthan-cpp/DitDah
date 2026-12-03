/**
 * Build-time helpers for the service worker. Pure, so they can be tested without a build.
 * The Vite plugin (scripts/vite-pwa-plugin.ts) does the file reading and hashing.
 */

const SKIP = /(^|\/)(sw\.js|_headers|_redirects)$|\.map$/;

/**
 * Built files fetched only when needed, never at install: the Home hero's WebGL2 GhostFibers
 * and the Home page's ColorBends backdrop. Devices without WebGL or with reduced motion never
 * load them, so they should not pay for the download. The worker still caches them the first
 * time they load (cache-first for built files), and without them Home keeps its static
 * backgrounds, so offline use is unaffected. verify:pwa and perf:report read this list too.
 */
export const ON_DEMAND_CHUNKS = ['ghost-fibers', 'color-bends'] as const;

const ON_DEMAND = new RegExp(`(^|/)assets/(${ON_DEMAND_CHUNKS.join('|')})-[\\w-]+\\.(js|css)$`);

export function isOnDemand(relativePath: string): boolean {
  return ON_DEMAND.test(relativePath.replace(/\\/g, '/'));
}

/**
 * Static files left out of the install download: the Home scroll section's 300-frame image
 * sequence (`sequence/`, about 12.5 MB) and large media such as the Home history portrait
 * (`media/`). The worker caches each file cache-first at runtime the first time it loads; without
 * the frames the scroll section shows frame 1 or the nearest loaded frame, and without the
 * portrait the history section keeps its text and layout.
 * Kept apart from `isOnDemand`, which verify:pwa also checks against the entry script.
 */
const RUNTIME_ONLY = /(^|\/)(sequence|media)\//;

function isRuntimeOnly(relativePath: string): boolean {
  return RUNTIME_ONLY.test(relativePath.replace(/\\/g, '/'));
}

/** The URL a built file is served at. The page itself is served at "/". */
export function swUrlFor(relativePath: string): string {
  const p = relativePath.replace(/\\/g, '/').replace(/^\.?\//, '');
  return p === 'index.html' ? '/' : `/${p}`;
}

/**
 * Files worth keeping offline: everything built, except the worker, host config, on-demand
 * chunks, and the runtime-cached image sequence and media.
 */
export function precacheUrls(relativePaths: readonly string[]): string[] {
  const urls = relativePaths
    .filter((p) => !SKIP.test(p) && !isOnDemand(p) && !isRuntimeOnly(p))
    .map(swUrlFor);
  // Never keep API paths, and keep the page first so it is stored before anything else.
  return [...new Set(urls)]
    .filter((u) => !u.startsWith('/api/'))
    .sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));
}

const VERSION_TOKEN = '__CACHE_VERSION__';
const PRECACHE_TOKEN = '__PRECACHE__';

/** Fill the worker template. Fails loudly if a token is missing rather than shipping a broken worker. */
export function renderServiceWorker(
  template: string,
  version: string,
  urls: readonly string[],
): string {
  if (!/^[a-f0-9]{8,64}$/.test(version)) throw new Error(`bad cache version: ${version}`);
  if (!template.includes(`'${VERSION_TOKEN}'`) || !template.includes(PRECACHE_TOKEN)) {
    throw new Error('service worker template is missing its tokens');
  }
  return template
    .replace(`'${VERSION_TOKEN}'`, JSON.stringify(version))
    .replace(PRECACHE_TOKEN, JSON.stringify(urls, null, 2));
}
