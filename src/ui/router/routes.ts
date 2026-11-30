/**
 * Route table and hash resolution. Pure: no DOM access, so it is unit-tested in Node.
 *
 * Routing mechanism: hash-based (`#/talk`). It works on any static host and under a service
 * worker with no server rewrites, and a reload always lands on the same view.
 */

export type RouteId =
  | 'landing'
  | 'calibrate'
  | 'transmit'
  | 'receive'
  | 'talk'
  | 'settings'
  | 'about';

export interface RouteDef {
  readonly id: RouteId;
  /** Path after the `#`, always starting with `/`. */
  readonly path: string;
  /** Used for `document.title` and the screen-reader route announcement. */
  readonly title: string;
  readonly navLabel: string;
}

export const ROUTES: Readonly<Record<RouteId, RouteDef>> = {
  landing: { id: 'landing', path: '/', title: 'Home', navLabel: 'Home' },
  calibrate: { id: 'calibrate', path: '/calibrate', title: 'Calibration', navLabel: 'Calibrate' },
  transmit: {
    id: 'transmit',
    path: '/transmit',
    title: 'Transmit (Morse → English)',
    navLabel: 'Transmit',
  },
  receive: {
    id: 'receive',
    path: '/receive',
    title: 'Receive (English → Morse)',
    navLabel: 'Receive',
  },
  /** Both directions on one screen, and the two-device demo (`?role=sender` / `?role=partner`). */
  talk: { id: 'talk', path: '/talk', title: 'Talk', navLabel: 'Talk' },
  settings: { id: 'settings', path: '/settings', title: 'Settings', navLabel: 'Settings' },
  about: { id: 'about', path: '/about', title: 'About & accessibility', navLabel: 'About' },
};

/** Every route, in a stable order. All of them resolve, whether or not they appear in the nav. */
export const ROUTE_ORDER: readonly RouteId[] = [
  'landing',
  'calibrate',
  'transmit',
  'receive',
  'talk',
  'settings',
  'about',
];

/**
 * Routes shown in the header nav. Calibration and About are reached from links on Home and
 * Settings, and the combined Talk screen from Home, so the header stays short on a phone.
 */
export const NAV_ORDER: readonly RouteId[] = ['landing', 'transmit', 'receive', 'settings'];

export const APP_NAME = 'DitDah';

export function routeHash(id: RouteId): string {
  return `#${ROUTES[id].path}`;
}

export function documentTitle(id: RouteId): string {
  return id === 'landing'
    ? `${APP_NAME} — One Bit, Full Voice`
    : `${ROUTES[id].title} · ${APP_NAME}`;
}

export type Resolution =
  /** A known route. `normalized` is true when the hash was not already canonical. */
  | { kind: 'route'; id: RouteId; canonical: string; normalized: boolean }
  /** A `#/…` path that matches no route. The app shows Home and says so. */
  | { kind: 'not-found'; id: 'landing'; canonical: string; requested: string }
  /** An in-page anchor such as `#main`; not a route. */
  | { kind: 'anchor' };

const BY_PATH: ReadonlyMap<string, RouteId> = new Map(
  ROUTE_ORDER.map((id) => [ROUTES[id].path, id] as const),
);

/**
 * Resolve `location.hash` to a route. Tolerates case differences, trailing or repeated
 * slashes, and query strings (`#/TALK/?x=1` resolves to `talk`, canonical `#/talk`).
 */
export function resolveHash(hash: string): Resolution {
  if (hash === '' || hash === '#') {
    return { kind: 'route', id: 'landing', canonical: routeHash('landing'), normalized: true };
  }
  if (!hash.startsWith('#/')) return { kind: 'anchor' };

  const requested = hash.slice(1);
  const pathPart = requested.split(/[?#]/)[0] ?? '';
  const path = `/${pathPart.toLowerCase().split('/').filter(Boolean).join('/')}`;
  const id = BY_PATH.get(path);
  if (!id) {
    return { kind: 'not-found', id: 'landing', canonical: routeHash('landing'), requested };
  }
  const canonical = routeHash(id);
  return { kind: 'route', id, canonical, normalized: canonical !== hash };
}
