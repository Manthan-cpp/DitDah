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

/**
 * Fixed, non-interactive Galaxy starfield background for Transmit, Receive, and History.
 * Loaded lazily only when WebGL2 is available and motion is allowed; tears down cleanly if
 * reduced motion is enabled or the tab is left.
 */
export function mountGalaxyBackdrop(
  host: HTMLElement,
  load: () => Promise<GalaxyModule> = () => import('./galaxy'),
): () => void {
  const doc = host.ownerDocument;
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
          mouseRepulsion: true,
          clickWarp: true,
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
