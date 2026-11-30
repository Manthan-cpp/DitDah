// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import shellCss from '../styles/shell.css?raw';
import type { AeroShardsOptions } from './aero-shards';
import aeroCss from './aero-shards.css?raw';
import {
  heroMotionAllowed,
  heroShardColors,
  heroShardProfile,
  mountHeroBackdrop,
} from './hero-backdrop';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function setup(opts: { gpu?: boolean; width?: number; systemReduced?: boolean } = {}) {
  document.body.innerHTML = `<div class="hero"><div data-slot="hero-stage"></div></div>`;
  const hero = document.querySelector('.hero') as HTMLElement;
  const stage = document.querySelector('[data-slot="hero-stage"]') as HTMLElement;
  if (opts.gpu) Object.defineProperty(window.navigator, 'gpu', { value: {}, configurable: true });
  Object.defineProperty(window, 'innerWidth', { value: opts.width ?? 1280, configurable: true });
  const listeners = new Set<() => void>();
  const query = {
    matches: opts.systemReduced ?? false,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.spyOn(window, 'matchMedia').mockReturnValue(query as unknown as MediaQueryList);
  const stop = vi.fn();
  const seen: AeroShardsOptions[] = [];
  const mountAeroShards = vi.fn((_el: HTMLElement, o: AeroShardsOptions) => {
    seen.push(o);
    return stop;
  });
  const load = vi.fn(async () => ({ mountAeroShards }));
  const flipSystem = (reduced: boolean): void => {
    query.matches = reduced;
    for (const l of listeners) l();
  };
  return { hero, stage, load, mountAeroShards, stop, seen, flipSystem };
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window.navigator, 'gpu');
  delete document.documentElement.dataset.motion;
});

describe('when the WebGPU hero may run', () => {
  it.each([
    [{ hasGpu: true, systemReduced: false, appReduced: false }, true],
    [{ hasGpu: false, systemReduced: false, appReduced: false }, false],
    [{ hasGpu: true, systemReduced: true, appReduced: false }, false],
    [{ hasGpu: true, systemReduced: false, appReduced: true }, false],
  ])('%o -> %s', (env, allowed) => {
    expect(heroMotionAllowed(env)).toBe(allowed);
  });

  it('uses a pixel ratio of 1 everywhere and fewer shards on phones', () => {
    expect(heroShardProfile(360)).toEqual({ count: 260, dpr: 1 });
    expect(heroShardProfile(767)).toEqual({ count: 260, dpr: 1 });
    expect(heroShardProfile(768)).toEqual({ count: 520, dpr: 1 });
    expect(heroShardProfile(1440)).toEqual({ count: 520, dpr: 1 });
  });

  it('takes its colours from the palette tokens, falling back to the same values', () => {
    expect(heroShardColors(document)).toEqual({ shardColor: '#b69cd0', accentColor: '#5324f8' });
    document.documentElement.style.setProperty('--color-accent-primary', '#5324f8');
    expect(heroShardColors(document).accentColor).toBe('#5324f8');
    document.documentElement.style.removeProperty('--color-accent-primary');
  });
});

describe('mountHeroBackdrop', () => {
  it('without WebGPU never loads the module and keeps the static backdrop', async () => {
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
    const s = setup({ gpu: true, ...opts });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    expect(s.load).not.toHaveBeenCalled();
    expect(s.hero.dataset.backdrop).toBe('static');
    stop();
  });

  it('with WebGPU loads the shards with the palette and the phone profile', async () => {
    const s = setup({ gpu: true, width: 390 });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    expect(s.hero.dataset.backdrop).toBe('loading');
    await tick();
    expect(s.load).toHaveBeenCalledTimes(1);
    expect(s.mountAeroShards).toHaveBeenCalledWith(s.stage, expect.any(Object));
    expect(s.seen[0]).toMatchObject({
      shardColor: '#b69cd0',
      accentColor: '#5324f8',
      backgroundColor: 'transparent',
      placement: 'full',
      material: 'glass',
      markers: 'plus',
      depthOfField: 0,
      glow: 0,
      vignette: 0.3,
      mouseInteraction: true,
      pulseOnClick: true,
      holdToGather: true,
      count: 260,
      dpr: 1,
    });
    s.seen[0]?.onReady?.();
    expect(s.hero.dataset.backdrop).toBe('live');
    stop();
    expect(s.stop).toHaveBeenCalledTimes(1);
  });

  it('uses the desktop profile on wide screens', async () => {
    const s = setup({ gpu: true, width: 1440 });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    expect(s.seen[0]).toMatchObject({ count: 520, dpr: 1 });
    stop();
  });

  it('falls back to the static backdrop on a WebGPU error and does not retry', async () => {
    const s = setup({ gpu: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    s.seen[0]?.onError?.(new Error('device lost'));
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(s.load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('falls back when the module cannot be fetched (offline before first use)', async () => {
    const s = setup({ gpu: true });
    const load = vi.fn(() => Promise.reject(new Error('offline')));
    const stop = mountHeroBackdrop(s.hero, s.stage, { load });
    await tick();
    expect(s.hero.dataset.backdrop).toBe('static');
    stop();
  });

  it('stops the shards when reduced motion is switched on, and resumes when it is off', async () => {
    const s = setup({ gpu: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    s.seen[0]?.onReady?.();
    s.flipSystem(true);
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    expect(s.seen[0]?.reducedMotion?.()).toBe(true);
    s.flipSystem(false);
    await tick();
    expect(s.load).toHaveBeenCalledTimes(2);
    stop();
  });

  it('reacts to the app reduce-motion setting on <html>', async () => {
    const s = setup({ gpu: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    await tick();
    document.documentElement.dataset.motion = 'reduce';
    await tick();
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.hero.dataset.backdrop).toBe('static');
    stop();
  });

  it('never mounts if the page left before the module arrived', async () => {
    const s = setup({ gpu: true });
    const stop = mountHeroBackdrop(s.hero, s.stage, { load: s.load });
    stop();
    await tick();
    expect(s.mountAeroShards).not.toHaveBeenCalled();
  });
});

describe('stage layout once the shards are mounted', () => {
  it('.hero__stage.aero-shards stays position: absolute with inset 0, whatever loads last', () => {
    // Same order as the app: shell.css first, aero-shards.css later (dynamic import).
    document.head.innerHTML = `<style>${shellCss}</style><style>${aeroCss}</style>`;
    document.body.innerHTML = '<div class="hero"><div class="hero__stage aero-shards"></div></div>';
    const style = getComputedStyle(document.querySelector('.hero__stage') as HTMLElement);
    expect(style.position).toBe('absolute');
    expect(style.getPropertyValue('inset')).toMatch(/^0(px)?$/);
    expect(style.height).toBe('100%');
    document.head.innerHTML = '';
  });
});
