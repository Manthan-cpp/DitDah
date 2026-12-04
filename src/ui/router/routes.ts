/**
 * Route table and hash resolution. Pure: no DOM access, so it is unit-tested in Node.
 *
 * Routing mechanism: hash-based (`#/transmit`). It works on any static host and under a service
 * worker with no server rewrites, and a reload always lands on the same view.
 */

export type RouteId = 'landing' | 'transmit' | 'receive' | 'history';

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
  history: {
    id: 'history',
    path: '/history',
    title: 'History',
    navLabel: 'History',
  },
};

/** Every route, in a stable order. */
export const ROUTE_ORDER: readonly RouteId[] = ['landing', 'transmit', 'receive', 'history'];

/** Routes shown in the header menu. */
export const NAV_ORDER: readonly RouteId[] = ['landing', 'transmit', 'receive', 'history'];

export const APP_NAME = 'DitDah';

export function routeHash(id: RouteId): string {
  return `#${ROUTES[id].path}`;
}

export function documentTitle(id: RouteId): string {
  return id === 'landing'
    ? `${APP_NAME} — Speak in dots and dashes`
    : `${ROUTES[id].title} · ${APP_NAME}`;
}

export type Resolution =
  /** A known route. `normalized` is true when the hash was not already canonical. */
  | { kind: 'route'; id: RouteId; canonical: string; normalized: boolean }
  /** A `#/…` path that matches no route. The app shows Home and says so. */
  | { kind: 'not-found'; id: 'landing'; canonical: string; requested: string }
  /** An in-page fragment (`#main`, `#cards-h`) rather than a route. */
  | { kind: 'anchor' };

const PATH_TO_ID: ReadonlyMap<string, RouteId> = new Map(
  ROUTE_ORDER.map((id) => [ROUTES[id].path, id]),
);

/**
 * Turn any `location.hash` value into a route decision. Normalization:
 * - empty or `#` -> `#/`
 * - collapse repeated slashes and strip a trailing slash (except on `/`), case-insensitively
 * - preserve a `?query` suffix (`#/transmit?demo=1`)
 * - fragments without a leading `/` are treated as in-page anchors so skip links still work.
 */
export function resolveHash(rawHash: string): Resolution {
  if (!rawHash || rawHash === '#') {
    return { kind: 'route', id: 'landing', canonical: '#/', normalized: true };
  }
  const body = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  if (!body.startsWith('/')) {
    return { kind: 'anchor' };
  }
  const qIndex = body.indexOf('?');
  const rawPath = qIndex === -1 ? body : body.slice(0, qIndex);
  const query = qIndex === -1 ? '' : body.slice(qIndex);

  const collapsed = rawPath.replace(/\/+/g, '/').toLowerCase();
  const trimmed =
    collapsed.length > 1 && collapsed.endsWith('/') ? collapsed.slice(0, -1) : collapsed;
  const id = PATH_TO_ID.get(trimmed);
  if (!id) {
    return { kind: 'not-found', id: 'landing', canonical: '#/', requested: rawPath };
  }
  const canonical = `#${ROUTES[id].path}${query}`;
  return { kind: 'route', id, canonical, normalized: canonical !== rawHash };
}
