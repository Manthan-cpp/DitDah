import { createSessionStore } from '../../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../../core/input';
import { mountStaggeredMenu } from '../components/staggered-menu';
import { mountSmoothScroll } from '../motion/smooth-scroll';
import { type RouteChange, startHashRouter } from '../router/hash-router';
import { documentTitle, NAV_ORDER, ROUTES, type RouteId, routeHash } from '../router/routes';
import { type MountContext, VIEWS } from '../views';

/**
 * App shell: builds the menu (the site navigation) from the route table and swaps views on
 * route changes.
 *
 * On every change after the first load (system-design.md Phase 2):
 * - `document.title` updates,
 * - keyboard focus moves to the incoming view's `<h1 tabindex="-1">`,
 * - the polite live region announces the new page.
 *
 * Views cross-fade with the `.m-route` primitive. The outgoing view's cleanup runs first (so its
 * keys stop producing input at once), then it is made `inert` and `aria-hidden`, and it is
 * removed after its exit transition.
 *
 * Returns a function that stops routing and cleans up the current view.
 */
export function mountShell(
  doc: Document,
  ctx: MountContext = {
    inputBus: createEventBus<InputEvent>(),
    session: createSessionStore({ storage: null }),
  },
): () => void {
  const win = doc.defaultView;
  if (!win) throw new Error('mountShell needs a document attached to a window');

  const main = required(doc, 'main');
  const announcer = required(doc, 'route-announcer');
  const navList = required(doc, 'site-nav-list');
  const skipLink = required<HTMLAnchorElement>(doc, 'skip-link');

  const app = doc.querySelector<HTMLElement>('.app');
  const navLinks = new Map<RouteId, HTMLAnchorElement>();
  NAV_ORDER.forEach((id, index) => {
    const li = doc.createElement('li');
    li.className = 'sm-item-wrap';
    li.style.setProperty('--i', String(index)); // stagger position for the rise-in
    const a = doc.createElement('a');
    a.className = 'site-nav__link sm-item';
    a.href = routeHash(id);
    const label = doc.createElement('span');
    label.className = 'sm-item-label';
    label.textContent = ROUTES[id].navLabel;
    a.append(label);
    li.append(a);
    navList.append(li);
    navLinks.set(id, a);
  });
  const menuToggle = doc.getElementById('menu-toggle');
  const menuRoot = doc.getElementById('site-menu');
  const menuPanel = doc.getElementById('site-menu-panel');
  const menu =
    app && menuToggle instanceof win.HTMLButtonElement && menuRoot && menuPanel
      ? mountStaggeredMenu({ host: app, toggle: menuToggle, root: menuRoot, panel: menuPanel })
      : null;
  // Lenis smooth scrolling, off on the conversation screens and under reduced motion.
  const smooth = mountSmoothScroll(win);

  let current: { id: RouteId; el: HTMLElement; cleanup: () => void } | null = null;

  // The skip link targets #main, which would otherwise be read as a hash route. Handle it here.
  skipLink.addEventListener('click', (event) => {
    event.preventDefault();
    focusHeading(current?.el) || main.focus();
  });

  const show = ({ id, notFound, initial }: RouteChange): void => {
    if (current?.id === id && !notFound) return;

    const view = VIEWS[id];
    const next = doc.createElement('section');
    next.className = `view view--${id} m-route`;
    next.setAttribute('aria-labelledby', `${id}-title`);
    next.innerHTML = view.render();

    menu?.close();
    smooth.setRoute(id);
    if (current) retire(current, win);
    main.append(next);
    current = { id, el: next, cleanup: once(view.mount?.(next, ctx)) };

    doc.title = documentTitle(id);
    // Route-specific chrome hooks on it, e.g. the transparent floating header on Home.
    if (app) app.dataset.route = id;
    for (const [routeId, link] of navLinks) {
      if (routeId === id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    // Two frames: commit the hidden state first so the entrance actually transitions.
    win.requestAnimationFrame(() =>
      win.requestAnimationFrame(() => {
        next.toggleAttribute('data-shown', true);
        if (initial && !notFound) return;
        smooth.scrollToTop();
        focusHeading(next);
        announcer.textContent = notFound
          ? `Page not found. Showing ${ROUTES[id].title}.`
          : `${ROUTES[id].title} page`;
      }),
    );
  };

  const stopRouter = startHashRouter(win, show);
  return () => {
    stopRouter();
    menu?.destroy();
    smooth.destroy();
    current?.cleanup();
  };
}

function once(fn: (() => void) | undefined): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    fn?.();
  };
}

function required<T extends HTMLElement = HTMLElement>(doc: Document, id: string): T {
  const el = doc.getElementById(id);
  if (!el) throw new Error(`Shell element #${id} is missing from index.html`);
  return el as T;
}

function focusHeading(view: HTMLElement | undefined): boolean {
  const h1 = view?.querySelector<HTMLElement>('h1[tabindex="-1"]');
  if (!h1) return false;
  h1.focus({ preventScroll: true });
  return true;
}

/** Clean up the outgoing view, fade it out, then remove it once its opacity transition ends. */
function retire(view: { el: HTMLElement; cleanup: () => void }, win: Window): void {
  view.cleanup();
  const { el } = view;
  el.inert = true;
  el.setAttribute('aria-hidden', 'true');
  el.removeAttribute('data-shown');

  const remove = (): void => el.remove();
  el.addEventListener('transitionend', (e) => {
    if (e.target === el && e.propertyName === 'opacity') remove();
  });
  // Fallback if no transition runs (e.g. the tab is hidden): twice the exit duration token.
  win.setTimeout(remove, 2 * cssDurationMs(win, '--duration-base'));
}

/** Read a duration token such as `250ms` or `.25s` from :root, in milliseconds. */
function cssDurationMs(win: Window, token: string): number {
  const raw = win.getComputedStyle(win.document.documentElement).getPropertyValue(token).trim();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return 0;
  return raw.endsWith('ms') ? n : n * 1000;
}
