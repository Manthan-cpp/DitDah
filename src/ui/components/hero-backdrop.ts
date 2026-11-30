import type { AeroShardsOptions } from './aero-shards';

/**
 * The Home hero's moving backdrop. The static backdrop (obsidian, a violet and lavender glow, and
 * faint `+` markers) is plain markup and CSS and always present. The WebGPU shards are an
 * enhancement on top: their module (with vgpu) is fetched with a dynamic import only here, and
 * only when all of these hold:
 *   - the browser has WebGPU (`'gpu' in navigator`),
 *   - the system does not ask for reduced motion,
 *   - the app's own "Always reduce motion" setting is off (`<html data-motion="reduce">`).
 * Other screens, and tests (happy-dom has no WebGPU), never load it. If WebGPU fails at any
 * point, the static backdrop simply stays.
 *
 * `data-backdrop` on the hero says which one is showing: `static`, `loading`, or `live`.
 */

export interface HeroMotionEnv {
  readonly hasGpu: boolean;
  readonly systemReduced: boolean;
  readonly appReduced: boolean;
}

export function heroMotionAllowed(env: HeroMotionEnv): boolean {
  return env.hasGpu && !env.systemReduced && !env.appReduced;
}

/** Phones get fewer shards and a lower pixel ratio: the GPU budget there is much smaller. */
export const MOBILE_MAX_WIDTH = 767;
export function heroShardProfile(viewportWidth: number): { count: number; dpr: number } {
  return viewportWidth <= MOBILE_MAX_WIDTH ? { count: 650, dpr: 1.5 } : { count: 1300, dpr: 2 };
}

/** The palette's two accents, read from the design tokens so the shards follow them. */
export function heroShardColors(doc: Document): { shardColor: string; accentColor: string } {
  const css = doc.defaultView?.getComputedStyle(doc.documentElement);
  const token = (name: string, fallback: string): string =>
    css?.getPropertyValue(name).trim() || fallback;
  return {
    shardColor: token('--color-accent-secondary', '#b69cd0'),
    accentColor: token('--color-accent-primary', '#5324f8'),
  };
}

type ShardsModule = { mountAeroShards: (el: HTMLElement, o: AeroShardsOptions) => () => void };

export interface HeroBackdropOptions {
  /** Loads the WebGPU module. Tests replace it; the default is the code-split dynamic import. */
  load?: () => Promise<ShardsModule>;
}

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

export function mountHeroBackdrop(
  hero: HTMLElement,
  stage: HTMLElement,
  options: HeroBackdropOptions = {},
): () => void {
  const doc = hero.ownerDocument;
  const win = doc.defaultView as Window;
  const load = options.load ?? (() => import('./aero-shards'));
  const reducedQuery = win.matchMedia?.(REDUCED_QUERY) ?? null;
  const env = (): HeroMotionEnv => ({
    hasGpu: 'gpu' in win.navigator,
    systemReduced: reducedQuery?.matches ?? false,
    appReduced: doc.documentElement.dataset.motion === 'reduce',
  });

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
    const allowed = heroMotionAllowed(env());
    if (!allowed) {
      halt();
      return;
    }
    if (stop || starting || failed) return;
    starting = true;
    show('loading');
    load()
      .then(({ mountAeroShards }) => {
        starting = false;
        // The page may have changed while the module downloaded.
        if (disposed || !heroMotionAllowed(env())) {
          if (!disposed) show('static');
          return;
        }
        stop = mountAeroShards(stage, {
          ...heroShardColors(doc),
          ...heroShardProfile(win.innerWidth),
          backgroundColor: 'transparent',
          placement: 'full',
          material: 'glass',
          markers: 'plus',
          depthOfField: 0.75,
          vignette: 0.3,
          mouseInteraction: true,
          pulseOnClick: true,
          holdToGather: true,
          reducedMotion: () => !heroMotionAllowed(env()),
          onReady: () => {
            if (!disposed && stop) show('live');
          },
          onError: () => {
            failed = true;
            halt();
          },
        });
      })
      .catch(() => {
        // Offline before the module was ever cached, or a blocked request: keep the static look.
        starting = false;
        failed = true;
        if (!disposed) show('static');
      });
  };

  const onPreferenceChange = (): void => evaluate();
  reducedQuery?.addEventListener?.('change', onPreferenceChange);
  const motionObserver = new MutationObserver(onPreferenceChange);
  motionObserver.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-motion'],
  });
  evaluate();

  return () => {
    disposed = true;
    reducedQuery?.removeEventListener?.('change', onPreferenceChange);
    motionObserver.disconnect();
    stop?.();
    stop = null;
  };
}
