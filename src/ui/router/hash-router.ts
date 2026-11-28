import { type RouteId, resolveHash, routeHash } from './routes';

export interface RouteChange {
  id: RouteId;
  /** The requested `#/…` path matched nothing; Home is shown instead. */
  notFound: boolean;
  /** First resolution on page load (no focus move or announcement). */
  initial: boolean;
}

/**
 * Listen to `hashchange` and report resolved routes. Non-canonical hashes are rewritten with
 * `history.replaceState` (no extra history entry, no second `hashchange`). In-page anchors
 * such as `#main` are not routes; the current route's hash is restored instead.
 */
export function startHashRouter(win: Window, onChange: (change: RouteChange) => void): () => void {
  let current = routeHash('landing');
  const replace = (hash: string): void => win.history.replaceState(win.history.state, '', hash);

  const handle = (initial: boolean): void => {
    const r = resolveHash(win.location.hash);
    if (r.kind === 'anchor') {
      replace(current);
      if (initial) onChange({ id: 'landing', notFound: false, initial });
      return;
    }
    // Record the route before rewriting the URL, so a hashchange caused by the rewrite (or a
    // duplicate event) for the same hash is recognized and ignored.
    current = r.canonical;
    if (r.canonical !== win.location.hash) replace(r.canonical);
    onChange({ id: r.id, notFound: r.kind === 'not-found', initial });
  };

  const onHashChange = (): void => {
    if (win.location.hash !== current) handle(false);
  };
  win.addEventListener('hashchange', onHashChange);
  handle(true);
  return () => win.removeEventListener('hashchange', onHashChange);
}
