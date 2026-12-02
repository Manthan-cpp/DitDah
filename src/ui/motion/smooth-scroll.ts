import 'lenis/dist/lenis.css';
import Lenis from 'lenis';
import type { RouteId } from '../router/routes';
import { gsap, ScrollTrigger } from './gsap';
import { motionReduced, watchReducedMotion } from './reduced';

/**
 * Smooth (inertial) page scrolling with Lenis, synced to GSAP: Lenis is stepped by the GSAP
 * ticker and tells ScrollTrigger on every scroll, so scroll-linked animations follow the smoothed
 * position.
 *
 * It is off, and the page scrolls natively, when:
 * - reduced motion is on (system or app setting), checked live;
 * - the route is one where a person taps or types in a conversation (Transmit, Receive, Talk):
 *   the Morse keys and the reply box must never lag behind a finger or a switch.
 * Lenis smooths wheel scrolling only; touch, keyboard, and focus scrolling stay native.
 */
export const NATIVE_SCROLL_ROUTES: ReadonlySet<RouteId> = new Set<RouteId>([
  'transmit',
  'receive',
  'talk',
]);

export interface SmoothScroll {
  /** The route changed: turn smoothing on or off for it. */
  setRoute(id: RouteId): void;
  /** Jump to the top at once (route changes), smoothed or not. */
  scrollToTop(): void;
  readonly active: boolean;
  destroy(): void;
}

export function mountSmoothScroll(win: Window): SmoothScroll {
  const doc = win.document;
  let route: RouteId | null = null;
  let lenis: Lenis | null = null;
  const step = (time: number): void => lenis?.raf(time * 1000);

  const start = (): void => {
    if (lenis) return;
    lenis = new Lenis({ autoRaf: false, lerp: 0.1, smoothWheel: true, syncTouch: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(step);
    gsap.ticker.lagSmoothing(0);
  };
  const stop = (): void => {
    if (!lenis) return;
    gsap.ticker.remove(step);
    lenis.destroy();
    lenis = null;
  };
  const sync = (): void => {
    const wanted = route !== null && !NATIVE_SCROLL_ROUTES.has(route) && !motionReduced(doc);
    if (wanted) start();
    else stop();
  };
  const unwatch = watchReducedMotion(doc, sync);

  return {
    setRoute(id) {
      route = id;
      sync();
    },
    scrollToTop() {
      if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
      else win.scrollTo({ top: 0 });
    },
    get active() {
      return lenis !== null;
    },
    destroy() {
      unwatch();
      stop();
    },
  };
}
