// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import shellCss from '../styles/shell.css?raw';
import type { GhostFibersOptions } from './ghost-fibers';
import fibersCss from './ghost-fibers.css?raw';
import { hasWebGL2, heroFiberOptions, heroMotionAllowed, mountHeroBackdrop } from './hero-backdrop';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

const HERO_PROPS = {
  layers: 3,
  twist: 1.2,
  threads: 72,
  fiberStyle: 'dots',
  depthOfField: 0.85,
  hoverEffect: 'focus',
  intro: true,
  mouseInteraction: true,
} as const;

function setup(opts: { webgl2?: boolean; systemReduced?: boolean } = {}) {
  document.body.innerHTML = `<div class="hero"><div data-slot="hero-stage"></div></div>`;
  const hero = document.querySelector('.hero') as HTMLElement;
  const stage = document.querySelector('[data-slot="hero-stage"]') as HTMLElement;
  if (opts.webgl2) {
    Object.defineProperty(window, 'WebGL2RenderingContext', {
      value: function WebGL2RenderingContext() {},
      configurable: true,
      writable: true,
    });
  }
  const listeners = new Set<() => void>();
  const query = {
    matches: opts.systemReduced ?? false,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.spyOn(window, 'matchMedia').mockReturnValue(query as unknown as MediaQueryList);
  const stop = vi.fn();
  const seen: GhostFibersOptions[] = [];
  const mountGhostFibers = vi.fn((_el: HTMLElement, o: GhostFibersOptions) => {
    seen.push(o);
    return stop;
  });
  const load = vi.fn(async () => ({ mountGhostFibers }));
  const flipSystem = (reduced: boolean): void => {
    query.matches = reduced;
    for (const l of listeners) l();
  };
  return { hero, stage, load, mountGhostFibers, stop, seen, flipSystem };
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'WebGL2RenderingContext');
  delete document.documentElement.dataset.motion;
  document.documentElement.style.removeProperty('--color-accent-primary');
});

describe('when the WebGL2 hero may run', () => {
  it.each([
    [{ hasWebGL2: true, reduced: false }, true],
    [{ hasWebGL2: false, reduced: false }, false],
    [{ hasWebGL2: true, reduced: true }, false],
    [{ hasWebGL2: false, reduced: true }, false],
  ])('%o -> %s', (env, allowed) => {
    expect(heroMotionAllowed(env)).toBe(allowed);
  });

  it('detects WebGL2 from WebGL2RenderingContext', () => {
    Reflect.deleteProperty(window, 'WebGL2RenderingContext');
    expect(hasWebGL2(window)).toBe(false);
    setup({ webgl2: true });
    expect(hasWebGL2(window)).toBe(true);
  });

  it('uses the hero props and takes glowColor from the brand token', () => {
    document.documentElement.style.setProperty('--color-accent-primary', '#5324f8');
    expect(heroFiberOptions(document)).toEqual({ ...HERO_PROPS, glowColor: '#5324f8' });
  });

  it('leaves glowColor out when the token is empty', () => {
    expect(heroFiberOptions(document)).not.toHaveProperty('glowColor');
  });
});

describe('mountHeroBackdrop', () => {
  it('without WebGL2 never loads the module and keeps the static backdrop', async () => {
    const s = setup();
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    expect(s.load).not.toHaveBeenCalled();
    expect(s.hero.dataset.backdrop).toBe('static');
    stop();
  });

  it.each([
    ['the system asks for reduced motion', { systemReduced: true }, false],
    ['the app setting reduces motion', {}, true],
  ])('does not load when %s', async (_why, opts, appReduced) => {
    if (appReduced) document.documentElement.dataset.motion = 'reduce';
    const s = setup({ webgl2: true, ...opts });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    expect(s.load).not.toHaveBeenCalled();
    expect(s.hero.dataset.backdrop).toBe('static');
    stop();
  });

  it('with WebGL2 and motion allowed mounts the fibers with the hero props and token colour', async () => {
    document.documentElement.style.setProperty('--color-accent-primary', '#5324f8');
    const s = setup({ webgl2: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    expect(s.hero.dataset.backdrop).toBe('loading');
    await tick();
    expect(s.load).toHaveBeenCalledTimes(1);
    expect(s.mountGhostFibers).toHaveBeenCalledWith(s.stage, expect.any(Object));
    expect(s.seen[0]).toMatchObject({ ...HERO_PROPS, glowColor: '#5324f8' });
    expect(s.seen[0]?.onError).toBeTypeOf('function');
    expect(s.hero.dataset.backdrop).toBe('live');
    stop();
    expect(s.stop).toHaveBeenCalledTimes(1);
  });

  it('goes back to static on onError and does not retry', async () => {
    const s = setup({ webgl2: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    s.seen[0]?.onError?.();
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(s.load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('goes back to static when onError fires during the mount call', async () => {
    const s = setup({ webgl2: true });
    const cleanup = vi.fn();
    const mountGhostFibers = vi.fn((_el: HTMLElement, o: GhostFibersOptions) => {
      o.onError?.();
      return cleanup;
    });
    const load = vi.fn(async () => ({ mountGhostFibers }));
    const stop = mountHeroBackdrop(s.hero, s.stage, { load });
    await tick();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('goes back to static when the module cannot be fetched, and does not retry', async () => {
    const s = setup({ webgl2: true });
    const load = vi.fn(() => Promise.reject(new Error('offline')));
    const stop = mountHeroBackdrop(s.hero, s.stage, { load });
    await tick();
    expect(s.hero.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('tears down when reduced motion turns on, and re-evaluates when it turns off', async () => {
    const s = setup({ webgl2: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    expect(s.hero.dataset.backdrop).toBe('live');
    s.flipSystem(true);
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(s.load).toHaveBeenCalledTimes(2);
    expect(s.hero.dataset.backdrop).toBe('live');
    stop();
  });

  it('reacts to the app reduce-motion setting on <html>', async () => {
    const s = setup({ webgl2: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    document.documentElement.dataset.motion = 'reduce';
    await tick();
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    stop();
  });

  it('never mounts if the page left before the module arrived', async () => {
    const s = setup({ webgl2: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    stop();
    await tick();
    expect(s.mountGhostFibers).not.toHaveBeenCalled();
  });
});

describe('stage layout once the fibers are mounted', () => {
  it('.hero__stage stays position: absolute with inset 0 after ghost-fibers.css loads', () => {
    // Same order as the app: shell.css first, ghost-fibers.css later (dynamic import).
    document.head.innerHTML = `<style>${shellCss}</style><style>${fibersCss}</style>`;
    document.body.innerHTML =
      '<div class="hero"><div class="hero__stage"><div class="ghost-fibers-container"></div></div></div>';
    const style = getComputedStyle(document.querySelector('.hero__stage') as HTMLElement);
    expect(style.position).toBe('absolute');
    expect(style.getPropertyValue('inset')).toMatch(/^0(px)?$/);
    expect(style.height).toBe('100%');
    document.head.innerHTML = '';
  });
});
