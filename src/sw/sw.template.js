/*
 * DitDah service worker. Stamped at build time by scripts/vite-pwa-plugin.ts, which replaces the
 * two tokens below with a content-hash version and the list of built files to keep offline.
 *
 * Strategy
 * - Install: store every built file (the app shell, scripts, styles, icons, manifest). The
 *   character language model is bundled into the script, so it is stored with it.
 * - Activate: delete every older "ditdah-" cache, then take over open pages.
 * - Pages (navigations): network first, so a new deployment is seen as soon as there is a
 *   connection; the stored shell is used offline.
 * - Built files: stored copy first (their names change whenever their content does).
 * - /api/: never touched. Phrase suggestions are network only, and nothing from them is cached.
 * - Anything on another origin (for example Google's API with the user's own key) is ignored.
 */
const VERSION = '__CACHE_VERSION__';
const PRECACHE = __PRECACHE__;
const CACHE_PREFIX = 'ditdah-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;
const SHELL = '/';

const isApi = (url) => url.pathname === '/api' || url.pathname.startsWith('/api/');
const cacheable = (res) => res?.ok && res.type === 'basic';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // "reload" skips the browser's HTTP cache, so a new version stores genuinely new files.
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function pageRequest(request) {
  try {
    const res = await fetch(request);
    if (cacheable(res)) {
      const cache = await caches.open(CACHE);
      await cache.put(SHELL, res.clone());
    }
    return res;
  } catch {
    const stored = await caches.match(SHELL);
    return stored || Response.error();
  }
}

async function fileRequest(request) {
  const stored = await caches.match(request);
  if (stored) return stored;
  try {
    const res = await fetch(request);
    if (cacheable(res)) {
      const cache = await caches.open(CACHE);
      await cache.put(request, res.clone());
    }
    return res;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isApi(url)) return;
  event.respondWith(request.mode === 'navigate' ? pageRequest(request) : fileRequest(request));
});
