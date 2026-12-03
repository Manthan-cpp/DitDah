import { gsap } from '../motion/gsap';
import { motionReduced, watchReducedMotion } from '../motion/reduced';
import type { ColorBendsOptions } from './color-bends';

/**
 * Home's page backdrop below the hero: a fixed, full-viewport ColorBends layer under a token-based
 * dim overlay. The layer starts at opacity 0 and a scrubbed GSAP tween fades it to 1 while the
 * first history section rises (`top bottom` to `top top`); after that it stays still while the
 * content scrolls over it. The hero keeps its opaque background, so it hides the layer above.
 *
 * The ColorBends module is fetched with a dynamic import only when WebGL is available and motion
 * is allowed (`motionReduced`). Otherwise, or if the import or WebGL fails, the layer stays at
 * opacity 0 and the plain page background shows. Reduced motion turning on tears the effect and
 * the tween down.
 *
 * `data-backdrop` on the layer says which state it is in: `static`, `loading`, or `live`.
 */

type BendsModule = {
  mountColorBends: (el: HTMLElement, o: ColorBendsOptions) => () => void;
};

export interface PageBackdropOptions {
  /** Loads the ColorBends module. Tests replace it; the default is the code-split dynamic import. */
  load?: () => Promise<BendsModule>;
  /** WebGL probe. Tests replace it; the default creates a throwaway canvas. */
  hasWebGL?: (doc: Document) => boolean;
}

export function hasWebGL(doc: Document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Token colours for the effect; empty tokens are left out. */
export function backdropColors(doc: Document): string[] {
  const style = doc.defaultView?.getComputedStyle(doc.documentElement);
  if (!style) return [];
  return ['--color-accent-primary', '--color-accent-secondary', '--color-accent-primary-text']
    .map((name) => style.getPropertyValue(name).trim())
    .filter((value) => value.length > 0);
}

/** The fixed ColorBends props from the design, plus the token colours. */
export function backdropOptions(doc: Document): ColorBendsOptions {
  const colors = backdropColors(doc);
  return {
    rotation: 90,
    speed: 0.2,
    scale: 1,
    frequency: 1,
    warpStrength: 1,
    mouseInfluence: 1,
    noise: 0.15,
    parallax: 0.5,
    iterations: 1,
    intensity: 1.5,
    bandWidth: 6,
    transparent: true,
    ...(colors.length > 0 ? { colors } : {}),
  };
}

function buildLayer(doc: Document): { layer: HTMLElement; stage: HTMLElement } {
  const layer = doc.createElement('div');
  layer.className = 'page-backdrop';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '0',
    pointerEvents: 'none',
    opacity: '0',
  });
  const stage = doc.createElement('div');
  stage.className = 'page-backdrop__stage';
  Object.assign(stage.style, { position: 'absolute', inset: '0' });
  const dim = doc.createElement('div');
  dim.className = 'page-backdrop__dim';
  Object.assign(dim.style, {
    position: 'absolute',
    inset: '0',
    background: 'color-mix(in srgb, var(--color-bg-base) 60%, transparent)',
  });
  layer.append(stage, dim);
  return { layer, stage };
}

export function mountPageBackdrop(
  host: HTMLElement,
  trigger: HTMLElement,
  options: PageBackdropOptions = {},
): () => void {
  const doc = host.ownerDocument;
  const load = options.load ?? (() => import('./color-bends'));
  const probe = options.hasWebGL ?? hasWebGL;
  const { layer, stage } = buildLayer(doc);
  host.append(layer);

  let disposed = false;
  let failed = false;
  let starting = false;
  let stop: (() => void) | null = null;
  let tween: gsap.core.Tween | null = null;
  const show = (mode: 'static' | 'loading' | 'live'): void => {
    layer.dataset.backdrop = mode;
  };
  show('static');

  const allowed = (): boolean => !motionReduced(doc) && probe(doc);

  const halt = (): void => {
    tween?.scrollTrigger?.kill();
    tween?.kill();
    tween = null;
    stop?.();
    stop = null;
    layer.style.opacity = '0';
    if (!disposed) show('static');
  };

  const evaluate = (): void => {
    if (disposed) return;
    if (!allowed()) {
      halt();
      return;
    }
    if (stop || starting || failed) return;
    starting = true;
    show('loading');
    load()
      .then(({ mountColorBends }) => {
        starting = false;
        // The page may have changed while the module downloaded.
        if (disposed || !allowed()) {
          if (!disposed) show('static');
          return;
        }
        let errored = false;
        const cleanup = mountColorBends(stage, {
          ...backdropOptions(doc),
          onError: () => {
            errored = true;
            failed = true;
            halt();
          },
        });
        // `onError` can fire during the mount call itself (no context, failed link).
        if (errored) {
          cleanup();
          if (!disposed) show('static');
          return;
        }
        stop = cleanup;
        tween = gsap.fromTo(
          layer,
          { opacity: 0 },
          {
            opacity: 1,
            ease: 'none',
            scrollTrigger: { trigger, start: 'top bottom', end: 'top top', scrub: true },
          },
        );
        show('live');
      })
      .catch(() => {
        // Offline before the chunk was cached, or a blocked request: keep the plain background.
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
    halt();
    layer.remove();
  };
}
