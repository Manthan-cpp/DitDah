// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gsap } from '../motion/gsap';
import type { ColorBendsOptions } from './color-bends';
import { backdropColors, backdropOptions, hasWebGL, mountPageBackdrop } from './page-backdrop';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

const FIXED_PROPS = {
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
} as const;

function setup(opts: { webgl?: boolean; systemReduced?: boolean } = {}) {
  document.body.innerHTML = '<main id="host"><section class="history"></section></main>';
  const host = document.getElementById('host') as HTMLElement;
  const trigger = document.querySelector('.history') as HTMLElement;
  const listeners = new Set<() => void>();
  const query = {
    matches: opts.systemReduced ?? false,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.spyOn(window, 'matchMedia').mockReturnValue(query as unknown as MediaQueryList);
  const tween = { kill: vi.fn(), scrollTrigger: { kill: vi.fn() } };
  const fromTo = vi
    .spyOn(gsap, 'fromTo')
    .mockReturnValue(tween as unknown as ReturnType<typeof gsap.fromTo>);
  const stop = vi.fn();
  const seen: ColorBendsOptions[] = [];
  const mountColorBends = vi.fn((_el: HTMLElement, o: ColorBendsOptions) => {
    seen.push(o);
    return stop;
  });
  const load = vi.fn(async () => ({ mountColorBends }));
  const webgl = vi.fn(() => opts.webgl ?? true);
  const flipSystem = (reduced: boolean): void => {
    query.matches = reduced;
    for (const l of listeners) l();
  };
  const layer = (): HTMLElement | null => host.querySelector('.page-backdrop');
  return {
    host,
    trigger,
    load,
    mountColorBends,
    stop,
    seen,
    webgl,
    fromTo,
    tween,
    flipSystem,
    layer,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.motion;
  for (const name of [
    '--color-accent-primary',
    '--color-accent-secondary',
    '--color-accent-primary-text',
  ]) {
    document.documentElement.style.removeProperty(name);
  }
});

describe('helpers', () => {
  it('hasWebGL is true when a context exists, false when none or the probe throws', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    getContext.mockReturnValue({} as unknown as RenderingContext);
    expect(hasWebGL(document)).toBe(true);
    getContext.mockReturnValue(null);
    expect(hasWebGL(document)).toBe(false);
    getContext.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hasWebGL(document)).toBe(false);
  });

  it('reads the three token colours and drops empty ones', () => {
    document.documentElement.style.setProperty('--color-accent-primary', '#5324f8');
    document.documentElement.style.setProperty('--color-accent-primary-text', '#a58bff');
    expect(backdropColors(document)).toEqual(['#5324f8', '#a58bff']);
  });

  it('uses the fixed props, with colours only when tokens are set', () => {
    expect(backdropOptions(document)).toEqual(FIXED_PROPS);
    document.documentElement.style.setProperty('--color-accent-primary', '#5324f8');
    expect(backdropOptions(document)).toEqual({ ...FIXED_PROPS, colors: ['#5324f8'] });
  });
});

describe('mountPageBackdrop', () => {
  it('adds a hidden, fixed, non-interactive layer at opacity 0 with a dim overlay', () => {
    const s = setup({ webgl: false });
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    const layer = s.layer();
    expect(layer?.getAttribute('aria-hidden')).toBe('true');
    expect(layer?.style.position).toBe('fixed');
    expect(layer?.style.pointerEvents).toBe('none');
    expect(layer?.style.opacity).toBe('0');
    expect(layer?.querySelector('.page-backdrop__stage')).not.toBeNull();
    expect(layer?.querySelector('.page-backdrop__dim')).not.toBeNull();
    stop();
  });

  it('without WebGL never loads the module and stays static', async () => {
    const s = setup({ webgl: false });
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    await tick();
    expect(s.load).not.toHaveBeenCalled();
    expect(s.fromTo).not.toHaveBeenCalled();
    expect(s.layer()?.dataset.backdrop).toBe('static');
    stop();
  });

  it.each([
    ['the system asks for reduced motion', { systemReduced: true }, false],
    ['the app setting reduces motion', {}, true],
  ])('does not load when %s', async (_why, opts, appReduced) => {
    if (appReduced) document.documentElement.dataset.motion = 'reduce';
    const s = setup(opts);
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    await tick();
    expect(s.load).not.toHaveBeenCalled();
    expect(s.fromTo).not.toHaveBeenCalled();
    expect(s.layer()?.dataset.backdrop).toBe('static');
    stop();
  });

  it('with WebGL and motion allowed mounts ColorBends and adds the scrubbed opacity fade', async () => {
    document.documentElement.style.setProperty('--color-accent-primary', '#5324f8');
    const s = setup();
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    expect(s.layer()?.dataset.backdrop).toBe('loading');
    await tick();
    expect(s.load).toHaveBeenCalledTimes(1);
    const stage = s.layer()?.querySelector('.page-backdrop__stage');
    expect(s.mountColorBends).toHaveBeenCalledWith(stage, expect.any(Object));
    expect(s.seen[0]).toMatchObject({ ...FIXED_PROPS, colors: ['#5324f8'] });
    expect(s.seen[0]?.onError).toBeTypeOf('function');
    expect(s.fromTo).toHaveBeenCalledTimes(1);
    expect(s.fromTo).toHaveBeenCalledWith(
      s.layer(),
      { opacity: 0 },
      {
        opacity: 1,
        ease: 'none',
        scrollTrigger: { trigger: s.trigger, start: 'top bottom', end: 'top top', scrub: true },
      },
    );
    expect(s.layer()?.dataset.backdrop).toBe('live');
    stop();
  });

  it('cleanup stops the effect, kills the tween, and removes the layer', async () => {
    const s = setup();
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    await tick();
    stop();
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.tween.kill).toHaveBeenCalledTimes(1);
    expect(s.tween.scrollTrigger.kill).toHaveBeenCalledTimes(1);
    expect(s.layer()).toBeNull();
  });

  it('goes back to static on onError and does not retry', async () => {
    const s = setup();
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    await tick();
    s.seen[0]?.onError?.(new Error('context lost'));
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.tween.kill).toHaveBeenCalledTimes(1);
    expect(s.layer()?.style.opacity).toBe('0');
    expect(s.layer()?.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(s.load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('goes back to static when onError fires during the mount call, with no tween', async () => {
    const s = setup();
    const cleanup = vi.fn();
    const mountColorBends = vi.fn((_el: HTMLElement, o: ColorBendsOptions) => {
      o.onError?.(new Error('no context'));
      return cleanup;
    });
    const load = vi.fn(async () => ({ mountColorBends }));
    const stop = mountPageBackdrop(s.host, s.trigger, { load, hasWebGL: s.webgl });
    await tick();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(s.fromTo).not.toHaveBeenCalled();
    expect(s.layer()?.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stays static when the module cannot be fetched, and does not retry', async () => {
    const s = setup();
    const load = vi.fn(() => Promise.reject(new Error('offline')));
    const stop = mountPageBackdrop(s.host, s.trigger, { load, hasWebGL: s.webgl });
    await tick();
    expect(s.fromTo).not.toHaveBeenCalled();
    expect(s.layer()?.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });

  it('tears down when reduced motion turns on, and starts again when it turns off', async () => {
    const s = setup();
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    await tick();
    expect(s.layer()?.dataset.backdrop).toBe('live');
    s.flipSystem(true);
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.tween.kill).toHaveBeenCalledTimes(1);
    expect(s.layer()?.style.opacity).toBe('0');
    expect(s.layer()?.dataset.backdrop).toBe('static');
    s.flipSystem(false);
    await tick();
    expect(s.load).toHaveBeenCalledTimes(2);
    expect(s.fromTo).toHaveBeenCalledTimes(2);
    expect(s.layer()?.dataset.backdrop).toBe('live');
    stop();
  });

  it('reacts to the app reduce-motion setting on <html>', async () => {
    const s = setup();
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    await tick();
    document.documentElement.dataset.motion = 'reduce';
    await tick();
    expect(s.stop).toHaveBeenCalledTimes(1);
    expect(s.layer()?.dataset.backdrop).toBe('static');
    stop();
  });

  it('never mounts if the page left before the module arrived', async () => {
    const s = setup();
    const stop = mountPageBackdrop(s.host, s.trigger, { load: s.load, hasWebGL: s.webgl });
    stop();
    await tick();
    expect(s.mountColorBends).not.toHaveBeenCalled();
    expect(s.fromTo).not.toHaveBeenCalled();
  });
});
