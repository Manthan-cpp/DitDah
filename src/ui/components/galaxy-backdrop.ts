import { motionReduced, watchReducedMotion } from '../motion/reduced';
import type { GalaxyOptions } from './galaxy';
import { hasWebGL } from './page-backdrop';

type GalaxyModule = {
  mountGalaxy: (el: HTMLElement, options?: GalaxyOptions) => () => void;
};

function galaxyStarColors(doc: Document): string[] {
  const style = doc.defaultView?.getComputedStyle(doc.documentElement);
  if (!style) return [];
  return ['--color-accent-secondary', '--color-accent-secondary-hover', '--color-text-primary']
    .map((name) => style.getPropertyValue(name).trim())
    .filter((value) => value.length > 0);
}

function isPhoneViewport(doc: Document): boolean {
  const win = doc.defaultView;
  if (!win) return false;
  const coarse = win.matchMedia?.('(pointer: coarse)').matches ?? false;
  const narrow = win.innerWidth > 0 && win.innerWidth <= 900;
  return coarse && narrow;
}

/**
 * Fixed, non-interactive Galaxy starfield background for Transmit, Receive, and History.
 * Skipped on phones (coarse pointer + narrow viewport) to keep tapping responsive; loaded lazily
 * on desktop when WebGL2 is available and motion is allowed.
 */
export function mountGalaxyBackdrop(
  host: HTMLElement,
  load: () => Promise<GalaxyModule> = () => import('./galaxy'),
): () => void {
  const doc = host.ownerDocument;
  if (isPhoneViewport(doc)) return () => {};
  const layer = doc.createElement('div');
  layer.className = 'tab-galaxy';
  layer.setAttribute('aria-hidden', 'true');
  host.prepend(layer);

  let disposed = false;
  let unmountEffect: (() => void) | null = null;
  let loading = false;

  const stop = (): void => {
    unmountEffect?.();
    unmountEffect = null;
  };

  const sync = (): void => {
    if (disposed) return;
    if (motionReduced(doc) || !hasWebGL(doc)) {
      stop();
      return;
    }
    if (unmountEffect || loading) return;
    loading = true;
    void load()
      .then(({ mountGalaxy }) => {
        loading = false;
        if (disposed || motionReduced(doc)) return;
        const starColors = galaxyStarColors(doc);
        unmountEffect = mountGalaxy(layer, {
          density: 1,
          glowIntensity: 0.3,
          flareIntensity: 1,
          starSpeed: 0.5,
          layers: 3,
          dpr: 1,
          mouseInteraction: false,
          mouseRepulsion: false,
          clickWarp: false,
          intro: false,
          transparent: true,
          opacity: 0.72,
          ...(starColors.length ? { starColors } : {}),
        });
      })
      .catch(() => {
        loading = false;
      });
  };

  sync();
  const offWatch = watchReducedMotion(doc, sync);

  return () => {
    disposed = true;
    offWatch();
    stop();
    layer.remove();
  };
}
