import { describe, expect, it } from 'vitest';
import { documentTitle, NAV_ORDER, ROUTE_ORDER, ROUTES, resolveHash, routeHash } from './routes';

describe('resolveHash', () => {
  it.each([
    ['#/', 'landing'],
    ['#/transmit', 'transmit'],
    ['#/receive', 'receive'],
    ['#/history', 'history'],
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
    ['#/transmit/', 'transmit'],
    ['#/TRANSMIT', 'transmit'],
    ['#//receive//', 'receive'],
    ['#/History/', 'history'],
  ] as const)('%s normalizes to %s', (hash, id) => {
    const r = resolveHash(hash);
    expect(r).toEqual({ kind: 'route', id, canonical: routeHash(id), normalized: true });
  });

  it('preserves query strings on canonical routes', () => {
    expect(resolveHash('#/transmit?debug=1')).toEqual({
      kind: 'route',
      id: 'transmit',
      canonical: '#/transmit?debug=1',
      normalized: false,
    });
    expect(resolveHash('#/?ref=devpost')).toEqual({
      kind: 'route',
      id: 'landing',
      canonical: '#/?ref=devpost',
      normalized: false,
    });
  });

  it.each(['#/nope', '#/transmit/extra', '#/settings', '#/calibrate', '#/talk', '#/about'])(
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

  it.each(['#main', '#transmit', '#cards-h'])('%s is an in-page anchor, not a route', (hash) => {
    expect(resolveHash(hash)).toEqual({ kind: 'anchor' });
  });

  it.each([
    ['#/transmit', 'transmit', 'Transmit (Morse → English)', 'Transmit'],
    ['#/receive', 'receive', 'Receive (English → Morse)', 'Receive'],
    ['#/history', 'history', 'History', 'History'],
  ] as const)(
    '%s is its own route with the agreed title and nav label',
    (hash, id, title, label) => {
      expect(resolveHash(hash)).toEqual({ kind: 'route', id, canonical: hash, normalized: false });
      expect(ROUTES[id].title).toBe(title);
      expect(ROUTES[id].navLabel).toBe(label);
      expect(documentTitle(id)).toBe(`${title} · DitDah`);
    },
  );

  it('every route round-trips through routeHash', () => {
    for (const id of ROUTE_ORDER) {
      const r = resolveHash(routeHash(id));
      expect(r.kind === 'route' && r.id).toBe(id);
    }
  });
});

describe('route table', () => {
  it('has exactly the four app routes, each with a unique path', () => {
    expect(ROUTE_ORDER).toEqual(['landing', 'transmit', 'receive', 'history']);
    expect(new Set(ROUTE_ORDER.map((id) => ROUTES[id].path)).size).toBe(4);
  });

  it('shows Home, Transmit, Receive, and History in the header nav, all real routes', () => {
    expect(NAV_ORDER).toEqual(['landing', 'transmit', 'receive', 'history']);
    for (const id of NAV_ORDER) expect(ROUTE_ORDER).toContain(id);
  });

  it('gives every route a distinct document title naming the app', () => {
    const titles = ROUTE_ORDER.map(documentTitle);
    expect(new Set(titles).size).toBe(4);
    for (const t of titles) expect(t).toContain('DitDah');
  });
});
