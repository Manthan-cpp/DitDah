import { describe, expect, it } from 'vitest';
import { documentTitle, NAV_ORDER, ROUTE_ORDER, ROUTES, resolveHash, routeHash } from './routes';

describe('resolveHash', () => {
  it.each([
    ['#/', 'landing'],
    ['#/calibrate', 'calibrate'],
    ['#/talk', 'talk'],
    ['#/settings', 'settings'],
    ['#/about', 'about'],
  ] as const)('%s resolves exactly to %s', (hash, id) => {
    expect(resolveHash(hash)).toEqual({ kind: 'route', id, canonical: hash, normalized: false });
  });

  it.each(['', '#'])('empty hash %j resolves to landing and normalizes to #/', (hash) => {
    expect(resolveHash(hash)).toEqual({
      kind: 'route',
      id: 'landing',
      canonical: '#/',
      normalized: true,
    });
  });

  it.each([
    ['#/talk/', 'talk'],
    ['#/TALK', 'talk'],
    ['#//talk//', 'talk'],
    ['#/talk?debug=1', 'talk'],
    ['#/Settings/?tab=speech', 'settings'],
    ['#/?ref=devpost', 'landing'],
  ] as const)('%s normalizes to %s', (hash, id) => {
    const r = resolveHash(hash);
    expect(r).toEqual({ kind: 'route', id, canonical: routeHash(id), normalized: true });
  });

  it.each(['#/nope', '#/talk/extra', '#/calibrate-now'])(
    '%s is not found and falls back to landing',
    (hash) => {
      expect(resolveHash(hash)).toEqual({
        kind: 'not-found',
        id: 'landing',
        canonical: '#/',
        requested: hash.slice(1),
      });
    },
  );

  it.each(['#main', '#talk', '#cards-h'])('%s is an in-page anchor, not a route', (hash) => {
    expect(resolveHash(hash)).toEqual({ kind: 'anchor' });
  });

  it('every route round-trips through routeHash', () => {
    for (const id of ROUTE_ORDER) {
      const r = resolveHash(routeHash(id));
      expect(r.kind === 'route' && r.id).toBe(id);
    }
  });
});

describe('route table', () => {
  it('has exactly the five app routes, each with a unique path', () => {
    expect(ROUTE_ORDER).toEqual(['landing', 'calibrate', 'talk', 'settings', 'about']);
    expect(new Set(ROUTE_ORDER.map((id) => ROUTES[id].path)).size).toBe(5);
  });

  it('shows only Home, Talk, and Settings in the header nav, all of them real routes', () => {
    expect(NAV_ORDER).toEqual(['landing', 'talk', 'settings']);
    for (const id of NAV_ORDER) expect(ROUTE_ORDER).toContain(id);
  });

  it('gives every route a distinct document title naming the app', () => {
    const titles = ROUTE_ORDER.map(documentTitle);
    expect(new Set(titles).size).toBe(5);
    for (const t of titles) expect(t).toContain('DitDah');
  });
});
