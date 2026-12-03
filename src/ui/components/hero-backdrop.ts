import { motionReduced, watchReducedMotion } from '../motion/reduced';
import type { GhostFibersOptions } from './ghost-fibers';

/**
 * The Home hero's moving backdrop. The static backdrop (obsidian, a violet and lavender glow, and
 * faint `+` markers) is plain markup and CSS and always present. The WebGL2 GhostFibers layer is
 * an enhancement on top: its module is fetched with a dynamic import only here, and only when
 * both of these hold:
 *   - the browser has WebGL2 (`WebGL2RenderingContext`),
 *   - motion is allowed (neither the system nor the app's "Always reduce motion" setting asks
 *     for reduced motion; see `motionReduced`).
 * Other screens, and tests without WebGL2, never load it. If WebGL2 fails at any point, the static
 * backdrop simply stays.
 *
 * `data-backdrop` on the hero says which one is showing: `static`, `loading`, or `live`.
 */

export interface HeroMotionEnv {
  readonly hasWebGL2: boolean;
  readonly reduced: boolean;
}

export function heroMotionAllowed(env: HeroMotionEnv): boolean {
  return env.hasWebGL2 && !env.reduced;
}

export function hasWebGL2(win: Window): boolean {
  return (
    typeof (win as Window & { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext ===
    'function'
  );
}

/**
 * The hero's GhostFibers props. `glowColor` is the brand fill, read from the design tokens; if
 * the token is empty it is left out and the component's own default applies.
 */
export function heroFiberOptions(doc: Document): GhostFibersOptions {
  const glowColor = doc.defaultView
    ?.getComputedStyle(doc.documentElement)
    .getPropertyValue('--color-accent-primary')
    .trim();
  return {
    layers: 3,
    twist: 1.2,
    threads: 72,
    fiberStyle: 'dots',
    depthOfField: 0.85,
    hoverEffect: 'focus',
    intro: true,
    mouseInteraction: true,
    ...(glowColor ? { glowColor } : {}),
  };
}

type FibersModule = { mountGhostFibers: (el: HTMLElement, o: GhostFibersOptions) => () => void };

export interface HeroBackdropOptions {
  /** Loads the WebGL2 module. Tests replace it; the default is the code-split dynamic import. */
  load?: () => Promise<FibersModule>;
}

export function mountHeroBackdrop(
  hero: HTMLElement,
  stage: HTMLElement,
  options: HeroBackdropOptions = {},
): () => void {
  const doc = hero.ownerDocument;
  const win = doc.defaultView as Window;
  const load = options.load ?? (() => import('./ghost-fibers'));
  const env = (): HeroMotionEnv => ({ hasWebGL2: hasWebGL2(win), reduced: motionReduced(doc) });

  let disposed = false;
  let failed = false;
  let starting = false;
  let stop: (() => void) | null = null;
  const show = (mode: 'static' | 'loading' | 'live'): void => {
    hero.dataset.backdrop = mode;
  };
  show('static');

  const halt = (): void => {
    stop?.();
    stop = null;
    if (!disposed) show('static');
  };

  const evaluate = (): void => {
    if (disposed) return;
    if (!heroMotionAllowed(env())) {
      halt();
      return;
    }
    if (stop || starting || failed) return;
    starting = true;
    show('loading');
    load()
      .then(({ mountGhostFibers }) => {
        starting = false;
        // The page may have changed while the module downloaded.
        if (disposed || !heroMotionAllowed(env())) {
          if (!disposed) show('static');
          return;
        }
        let errored = false;
        const cleanup = mountGhostFibers(stage, {
          ...heroFiberOptions(doc),
          onError: () => {
            errored = true;
            failed = true;
            halt();
          },
        });
        // `onError` can fire during the mount call itself (no WebGL2 context, failed link).
        if (errored) {
          cleanup();
          if (!disposed) show('static');
          return;
        }
        stop = cleanup;
        show('live');
      })
      .catch(() => {
        // Offline before the module was ever cached, or a blocked request: keep the static look.
        starting = false;
        failed = true;
        if (!disposed) show('static');
      });
  };

  const unwatch = watchReducedMotion(doc, evaluate);
  evaluate();

  return () => {
    disposed = true;
    unwatch();
    stop?.();
    stop = null;
  };
}
