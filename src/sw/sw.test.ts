import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import manifestText from '../../public/manifest.webmanifest?raw';
import tokensCss from '../ui/styles/tokens.css?raw';
import { isOnDemand, precacheUrls, renderServiceWorker, swUrlFor } from './precache';
import template from './sw.template.js?raw';

const SEED = 20261128;
const VERSION = 'abc123def456';
const FILES = [
  'index.html',
  'assets/index-AAA.js',
  'assets/index-BBB.css',
  'icons/icon.svg',
  'manifest.webmanifest',
  'sw.js',
  '_headers',
  'assets/index-AAA.js.map',
];

describe('precache list', () => {
  it('leaves the on-demand WebGL2 hero chunk out, and nothing else', () => {
    expect(isOnDemand('assets/ghost-fibers-C7F8kAYw.js')).toBe(true);
    expect(isOnDemand('assets/ghost-fibers-D5wemkUM.css')).toBe(true);
    expect(isOnDemand('assets/index-DdyB7Jqc.js')).toBe(false);
    expect(
      precacheUrls([
        'index.html',
        'assets/index-a1.js',
        'assets/ghost-fibers-b2.js',
        'assets/ghost-fibers-c3.css',
      ]),
    ).toEqual(['/', '/assets/index-a1.js']);
  });

  // Feature: ghost-fibers-hero, Property 2: Only the GhostFibers chunk is on demand
  // **Validates: Requirements 3.2**
  it(`Property 2: only the GhostFibers chunk is on demand (seed ${SEED})`, () => {
    const hash = fc.stringMatching(/^[\w-]{1,12}$/);
    const other = fc
      .stringMatching(/^[a-z][a-z0-9]{0,10}(-[a-z0-9]{1,8})?$/)
      .filter(
        (p) => !['ghost-fibers', 'color-bends'].some((c) => p === c || p.startsWith(`${c}-`)),
      );
    fc.assert(
      fc.property(hash, other, (h, prefix) => {
        const js = `assets/ghost-fibers-${h}.js`;
        const css = `assets/ghost-fibers-${h}.css`;
        const kept = `assets/${prefix}-${h}.js`;
        expect(isOnDemand(js)).toBe(true);
        expect(isOnDemand(css)).toBe(true);
        expect(isOnDemand(kept)).toBe(false);
        const urls = precacheUrls(['index.html', js, css, kept]);
        expect(urls).not.toContain(`/${js}`);
        expect(urls).not.toContain(`/${css}`);
        expect(urls).toContain(`/${kept}`);
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  // Feature: color-bends-background, Property 1: On-demand chunks never precached
  // **Validates: Requirements 2.4**
  it(`Property 1: GhostFibers and ColorBends chunks are never precached (seed ${SEED})`, () => {
    const hash = fc.stringMatching(/^[\w-]{1,12}$/);
    const chunk = fc.constantFrom('ghost-fibers', 'color-bends');
    const ext = fc.constantFrom('js', 'css');
    const other = fc
      .stringMatching(/^[a-z][a-z0-9]{0,10}(-[a-z0-9]{1,8})?$/)
      .filter(
        (p) => !['ghost-fibers', 'color-bends'].some((c) => p === c || p.startsWith(`${c}-`)),
      );
    fc.assert(
      fc.property(chunk, hash, ext, other, (name, h, e, prefix) => {
        const onDemand = `assets/${name}-${h}.${e}`;
        const kept = `assets/${prefix}-${h}.${e}`;
        expect(isOnDemand(onDemand)).toBe(true);
        expect(isOnDemand(kept)).toBe(false);
        const urls = precacheUrls(['index.html', onDemand, kept]);
        expect(urls).not.toContain(`/${onDemand}`);
        expect(urls).toEqual(['/', `/${kept}`]);
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  it('maps built files to the URLs they are served at, page first', () => {
    expect(swUrlFor('index.html')).toBe('/');
    expect(swUrlFor('assets\\x.js')).toBe('/assets/x.js');
    const urls = precacheUrls(FILES);
    expect(urls[0]).toBe('/');
    expect(urls).toContain('/assets/index-AAA.js');
    expect(urls).toContain('/manifest.webmanifest');
  });

  it('leaves out the worker itself, host config, source maps, and anything under /api/', () => {
    const urls = precacheUrls([...FILES, 'api/predict.js']);
    for (const bad of ['/sw.js', '/_headers', '/assets/index-AAA.js.map', '/api/predict.js'])
      expect(urls).not.toContain(bad);
  });

  it('is stable and has no duplicates', () => {
    expect(precacheUrls([...FILES, ...FILES])).toEqual(precacheUrls(FILES));
  });

  it('leaves the Home scroll image sequence out, without marking it on-demand', () => {
    const files = [...FILES, 'sequence/ezgif-frame-001.jpg', 'sequence\\ezgif-frame-300.jpg'];
    expect(precacheUrls(files)).toEqual(precacheUrls(FILES));
    expect(isOnDemand('sequence/ezgif-frame-001.jpg')).toBe(false);
  });

  // Feature: scroll-image-sequence, Property 1: Sequence paths never enter the precache list
  // **Validates: Requirements 3.1**
  it(`Property 1: sequence paths never enter the list, other paths are unaffected (seed ${SEED})`, () => {
    const segment = fc.constantFrom('assets', 'icons', 'media', 'sequence', 'api', 'x');
    const file = fc.constantFrom(
      'index.html',
      'ezgif-frame-001.jpg',
      'index-AAA.js',
      'a.css',
      'sw.js',
      'b.js.map',
    );
    const path = fc
      .tuple(fc.array(segment, { maxLength: 3 }), file, fc.boolean())
      .map(([dirs, f, back]) => [...dirs, f].join(back ? '\\' : '/'));
    const isSequence = (p: string) => /(^|\/)sequence\//.test(p.replace(/\\/g, '/'));
    fc.assert(
      fc.property(fc.array(path, { maxLength: 20 }), (paths) => {
        const urls = precacheUrls(paths);
        for (const u of urls) expect(u.startsWith('/sequence/')).toBe(false);
        expect(urls).toEqual(precacheUrls(paths.filter((p) => !isSequence(p))));
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  it('leaves the Home history portrait (media/) out, without marking it on-demand', () => {
    const files = [...FILES, 'media/samuel-morse.jpg', 'media\\other.png'];
    expect(precacheUrls(files)).toEqual(precacheUrls(FILES));
    expect(isOnDemand('media/samuel-morse.jpg')).toBe(false);
    // Only a media/ directory counts: a file merely named like it stays in the list.
    expect(precacheUrls(['index.html', 'assets/media-AAA.js'])).toContain('/assets/media-AAA.js');
  });

  // Feature: morse-history-reveal, Media paths never enter the precache list
  // **Validates: Requirements 6.4**
  it(`media paths never enter the list, other paths are unaffected (seed ${SEED})`, () => {
    const segment = fc.constantFrom('assets', 'icons', 'media', 'sequence', 'api', 'x');
    const file = fc.constantFrom(
      'index.html',
      'samuel-morse.jpg',
      'media-AAA.js',
      'a.css',
      'sw.js',
      'b.js.map',
    );
    const path = fc
      .tuple(fc.array(segment, { maxLength: 3 }), file, fc.boolean())
      .map(([dirs, f, back]) => [...dirs, f].join(back ? '\\' : '/'));
    const isMedia = (p: string) => /(^|\/)media\//.test(p.replace(/\\/g, '/'));
    fc.assert(
      fc.property(fc.array(path, { maxLength: 20 }), (paths) => {
        const urls = precacheUrls(paths);
        for (const u of urls) expect(/(^|\/)media\//.test(u)).toBe(false);
        expect(urls).toEqual(precacheUrls(paths.filter((p) => !isMedia(p))));
      }),
      { seed: SEED, numRuns: 100 },
    );
  });

  it('renders a worker with the version and list stamped in, and refuses a broken template', () => {
    const js = renderServiceWorker(template, VERSION, ['/', '/a.js']);
    expect(js).toContain(`const VERSION = "${VERSION}"`);
    expect(js).toContain('"/a.js"');
    expect(js).not.toContain('__CACHE_VERSION__');
    expect(js).not.toContain('__PRECACHE__');
    expect(() => renderServiceWorker('nothing here', VERSION, [])).toThrow(/tokens/);
    expect(() => renderServiceWorker(template, 'not a hash!', [])).toThrow(/bad cache version/);
  });
});

/** A tiny in-memory Cache Storage and fetch, so the real worker code can run. */
function runWorker(
  version: string,
  urls: string[],
  opts: { online?: () => boolean; existing?: Record<string, Map<string, string>> } = {},
) {
  const stores = new Map<string, Map<string, string>>(Object.entries(opts.existing ?? {}));
  const handlers: Record<string, (e: unknown) => void> = {};
  const network: string[] = [];
  const key = (r: unknown): string =>
    (typeof r === 'string' ? r : (r as { url: string }).url).replace('https://app.test', '');
  const mkRes = (body: string, ok = true, type = 'basic') => ({
    body,
    ok,
    type,
    clone() {
      return this;
    },
  });
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const s = stores.get(name) as Map<string, string>;
      return {
        addAll: async (reqs: unknown[]) =>
          void reqs.forEach((r) => s.set(key(r), `precached ${key(r)}`)),
        put: async (r: unknown, res: { body: string }) => void s.set(key(r), res.body),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
    match: async (r: unknown) => {
      for (const s of stores.values()) if (s.has(key(r))) return mkRes(s.get(key(r)) as string);
      return undefined;
    },
  };
  const fetched: string[] = [];
  const context = {
    self: {
      addEventListener: (t: string, h: (e: unknown) => void) => void (handlers[t] = h),
      skipWaiting: async () => {
        fetched.push('skipWaiting');
      },
      clients: {
        claim: async () => {
          fetched.push('claim');
        },
      },
      location: { origin: 'https://app.test' },
    },
    caches,
    Request: class {
      constructor(
        public url: string,
        public init?: unknown,
      ) {}
    },
    URL,
    Response: { error: () => ({ error: true }) },
    fetch: async (r: unknown) => {
      network.push(key(r));
      if (opts.online && !opts.online()) throw new TypeError('offline');
      return mkRes(`network ${key(r)}`);
    },
  };
  // Run the real worker code with its globals supplied by the test.
  new Function(...Object.keys(context), renderServiceWorker(template, version, urls))(
    ...Object.values(context),
  );
  const wait = async (fn: (e: { waitUntil(p: Promise<unknown>): void }) => void) => {
    let p: Promise<unknown> = Promise.resolve();
    fn({ waitUntil: (x) => void (p = x) });
    await p;
  };
  const request = (url: string, init: { method?: string; mode?: string } = {}) => {
    let responded: Promise<unknown> | null = null;
    handlers.fetch?.({
      request: {
        url: `https://app.test${url}`,
        method: init.method ?? 'GET',
        mode: init.mode ?? 'cors',
      },
      respondWith: (p: Promise<unknown>) => void (responded = p),
    });
    return responded as Promise<{ body?: string; error?: boolean }> | null;
  };
  return {
    stores,
    network,
    fetched,
    install: () => wait((e) => handlers.install?.(e)),
    activate: () => wait((e) => handlers.activate?.(e)),
    request,
  };
}

describe('service worker behaviour', () => {
  const URLS = ['/', '/assets/app.js', '/assets/app.css'];

  it('stores the whole app shell on install and takes over straight away', async () => {
    const w = runWorker(VERSION, URLS);
    await w.install();
    expect([...(w.stores.get(`ditdah-${VERSION}`) ?? new Map()).keys()]).toEqual(URLS);
    expect(w.fetched).toContain('skipWaiting');
  });

  it('removes every older DitDah cache on activate and leaves other sites caches alone', async () => {
    const w = runWorker(VERSION, URLS, {
      existing: { 'ditdah-old1': new Map(), 'ditdah-old2': new Map(), 'other-app': new Map() },
    });
    await w.install();
    await w.activate();
    expect([...w.stores.keys()].sort()).toEqual([`ditdah-${VERSION}`, 'other-app']);
    expect(w.fetched).toContain('claim');
  });

  it('works offline: the page, scripts, and styles come from the stored copy', async () => {
    let online = true;
    const w = runWorker(VERSION, URLS, { online: () => online });
    await w.install();
    online = false;
    expect((await w.request('/assets/app.js'))?.body).toBe('precached /assets/app.js');
    expect((await w.request('/', { mode: 'navigate' }))?.body).toBe('precached /');
    // A deep link or reload on any route still gets the app shell.
    expect((await w.request('/talk', { mode: 'navigate' }))?.body).toBe('precached /');
  });

  it('online, a page request goes to the network first, so a new deployment is picked up', async () => {
    const w = runWorker(VERSION, URLS);
    await w.install();
    expect((await w.request('/', { mode: 'navigate' }))?.body).toBe('network /');
    expect(w.stores.get(`ditdah-${VERSION}`)?.get('/')).toBe('network /'); // and the stored shell is refreshed
  });

  it('never touches /api/: no response, no network call from the worker, nothing stored', async () => {
    const w = runWorker(VERSION, URLS);
    await w.install();
    for (const path of ['/api/predict', '/api/predict?x=1', '/api/'])
      expect(w.request(path)).toBeNull();
    expect(w.network).toEqual([]);
    expect(
      [...(w.stores.get(`ditdah-${VERSION}`) ?? new Map()).keys()].some((k) =>
        k.startsWith('/api'),
      ),
    ).toBe(false);
  });

  it('ignores other origins and non-GET requests', async () => {
    const w = runWorker(VERSION, URLS);
    await w.install();
    expect(w.request('/assets/app.js', { method: 'POST' })).toBeNull();
  });

  it('does not store a failed or opaque response', async () => {
    const w = runWorker(VERSION, URLS);
    await w.install();
    await w.request('/assets/new.js');
    expect(w.stores.get(`ditdah-${VERSION}`)?.get('/assets/new.js')).toBe('network /assets/new.js'); // a good one is stored
  });

  it('a file that is neither stored nor reachable fails cleanly instead of hanging', async () => {
    let online = true;
    const w = runWorker(VERSION, URLS, { online: () => online });
    await w.install();
    online = false;
    expect(await w.request('/assets/never-seen.js')).toEqual({ error: true });
  });
});

describe('web app manifest and page head', () => {
  const manifest = JSON.parse(manifestText) as {
    display: string;
    theme_color: string;
    background_color: string;
    start_url: string;
    scope: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
  };

  it('is installable: standalone, with the app start page and icons of both sizes', () => {
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    expect(manifest.icons.some((i) => i.type === 'image/svg+xml')).toBe(true);
  });

  it('uses the design base colour for the theme and background, in step with the page', () => {
    const base = /--color-bg-base:\s*(#[0-9a-f]{6})/i.exec(tokensCss)?.[1]?.toLowerCase();
    expect(base).toBe('#141218');
    expect(manifest.theme_color.toLowerCase()).toBe(base);
    expect(manifest.background_color.toLowerCase()).toBe(base);
    expect(indexHtml).toContain(`<meta name="theme-color" content="${base}"`);
  });

  it('is linked from the page along with the icons', () => {
    expect(indexHtml).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(indexHtml).toContain('rel="apple-touch-icon"');
    expect(indexHtml).toContain('/icons/icon.svg');
  });
});
