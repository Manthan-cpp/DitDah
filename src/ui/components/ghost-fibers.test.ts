// @vitest-environment happy-dom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import upstream from '../../../.kiro/specs/ghost-fibers-hero/upstream-ghost-fibers.txt?raw';
import {
  GHOST_FIBERS_SHADERS,
  type GhostFibersOptions,
  mountGhostFibers,
  resolveGhostFibersSettings,
} from './ghost-fibers';
import portSource from './ghost-fibers.ts?raw';

const SEED = 20261201;
const DEG = Math.PI / 180;

/** Clamped fields and their upstream ranges. */
const RANGES = {
  scale: [0.3, 3],
  volume: [0, 2],
  spread: [0.2, 3],
  density: [0.2, 3],
  thickness: [0.2, 4],
  tips: [0, 1],
  foldGlow: [0, 3],
  perspective: [0, 1],
  depthOfField: [0, 2],
  focusDepth: [-1, 1],
  particles: [0, 2],
  sparkle: [0, 2],
  vignette: [0, 1],
} as const;
const NON_NEGATIVE = ['speed', 'waves', 'twist', 'glow', 'brightness', 'grain', 'mouseStrength'];

/** Upstream defaults, keyed by option name, as they appear in the resolved settings. */
const DEFAULTS: Record<string, [settingsKey: string, value: unknown]> = {
  glowColor: ['glowColor', '#8b5cf6'],
  gradient: ['gradient', 0],
  speed: ['speed', 0.5],
  scale: ['scale', 1],
  rotation: ['rotation', 18 * DEG],
  rollSpeed: ['rollSpeed', 0.15],
  layers: ['layers', 3],
  waves: ['waves', 1],
  twist: ['twist', 1.2],
  threads: ['threads', 72],
  volume: ['volume', 0.7],
  spread: ['spread', 1],
  density: ['density', 1],
  thickness: ['thickness', 1],
  flow: ['flow', 0.4],
  fiberStyle: ['dotLength', 0],
  tips: ['tips', 0],
  foldGlow: ['foldGlow', 1],
  perspective: ['perspective', 0.65],
  depthOfField: ['depthOfField', 0.85],
  focusDepth: ['focusDepth', 0],
  particles: ['particles', 0.5],
  sparkle: ['sparkle', 0.5],
  glow: ['glow', 0.8],
  brightness: ['brightness', 1],
  vignette: ['vignette', 0.3],
  grain: ['grain', 0.06],
  hoverEffect: ['hover', 0],
  mouseStrength: ['mouseStrength', 1],
  mouseInteraction: ['mouseInteraction', true],
  pulseOnClick: ['pulseOnClick', true],
  intro: ['intro', true],
  lightMode: ['lightMode', false],
  paused: ['paused', false],
};

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });
const numericKeys = Object.keys(DEFAULTS).filter(
  (k) =>
    typeof DEFAULTS[k]?.[1] === 'number' && !['gradient', 'fiberStyle', 'hoverEffect'].includes(k),
);
const optionsArb = fc.record(
  {
    ...Object.fromEntries(numericKeys.map((k) => [k, finite])),
    gradient: fc.constantFrom('depth', 'along', 'across'),
    fiberStyle: fc.constantFrom('dots', 'dashes', 'lines'),
    hoverEffect: fc.constantFrom('focus', 'part', 'none'),
    mouseInteraction: fc.boolean(),
    pulseOnClick: fc.boolean(),
    intro: fc.boolean(),
    lightMode: fc.boolean(),
    paused: fc.boolean(),
  },
  { requiredKeys: [] },
) as fc.Arbitrary<GhostFibersOptions>;

describe('resolveGhostFibersSettings', () => {
  // Feature: ghost-fibers-hero, Property 1: Settings stay inside the upstream bounds
  // **Validates: Requirements 1.1**
  it(`keeps every field inside the upstream bounds and defaults omitted ones (seed ${SEED})`, () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        const s = resolveGhostFibersSettings(options) as unknown as Record<string, unknown>;
        expect(Number.isInteger(s.layers)).toBe(true);
        expect(s.layers).toBeGreaterThanOrEqual(1);
        expect(s.layers).toBeLessThanOrEqual(3);
        expect(Number.isInteger(s.threads)).toBe(true);
        expect(s.threads).toBeGreaterThanOrEqual(6);
        expect(s.threads).toBeLessThanOrEqual(180);
        for (const [key, [min, max]] of Object.entries(RANGES)) {
          expect(s[key]).toBeGreaterThanOrEqual(min);
          expect(s[key]).toBeLessThanOrEqual(max);
        }
        for (const key of NON_NEGATIVE) expect(s[key]).toBeGreaterThanOrEqual(0);
        expect([0, 1, 2]).toContain(s.gradient);
        expect([0, 0.45, 1]).toContain(s.dotLength);
        expect([0, 1, 2]).toContain(s.hover);
        for (const [option, [settingsKey, value]] of Object.entries(DEFAULTS)) {
          if (!(option in options)) expect(s[settingsKey]).toBe(value);
        }
      }),
      { seed: SEED, numRuns: 100 },
    );
  });
});

/** WebGL2 stub: every method is a `vi.fn`; constants read as numbers. */
function makeGl(linkOk = true) {
  const fns = new Map<string, ReturnType<typeof vi.fn>>();
  const result = (name: string): unknown => {
    if (name === 'getShaderParameter') return true;
    if (name === 'getProgramParameter') return linkOk;
    if (name === 'getExtension') return null;
    if (name.startsWith('create') || name === 'getUniformLocation') return { name };
    return undefined;
  };
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(prop)) return 1;
      let fn = fns.get(prop);
      if (!fn) {
        fn = vi.fn(() => result(prop));
        fns.set(prop, fn);
      }
      return fn;
    },
  });
  return { gl, fn: (name: string) => fns.get(name) };
}

function stubEnvironment(gl: unknown) {
  const observers: { observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] =
    [];
  class FakeObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    constructor() {
      observers.push(this);
    }
  }
  vi.stubGlobal('ResizeObserver', FakeObserver);
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
    kind === 'webgl2' ? gl : null) as never);
  return observers;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('mountGhostFibers', () => {
  it('removes its elements and calls onError when WebGL2 is missing', () => {
    stubEnvironment(null);
    const host = document.createElement('div');
    document.body.append(host);
    const onError = vi.fn();
    const cleanup = mountGhostFibers(host, { onError });
    expect(onError).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
    expect(() => cleanup()).not.toThrow();
  });

  it('removes its elements and calls onError when a program fails to link', () => {
    const { gl, fn } = makeGl(false);
    stubEnvironment(gl);
    const host = document.createElement('div');
    document.body.append(host);
    const onError = vi.fn();
    mountGhostFibers(host, { onError });
    expect(onError).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
    expect(fn('deleteProgram')).toHaveBeenCalled();
  });

  it('mounts a container with an aria-hidden canvas, and cleanup releases everything', () => {
    const { gl, fn } = makeGl();
    const observers = stubEnvironment(gl);
    const winRemove = vi.spyOn(window, 'removeEventListener');
    const docRemove = vi.spyOn(document, 'removeEventListener');
    const rootRemove = vi.spyOn(document.documentElement, 'removeEventListener');
    const host = document.createElement('div');
    document.body.append(host);
    const onError = vi.fn();

    const cleanup = mountGhostFibers(host, { className: 'hero__fibers', onError });
    const container = host.querySelector('.ghost-fibers-container');
    expect(onError).not.toHaveBeenCalled();
    expect(container?.classList.contains('hero__fibers')).toBe(true);
    const canvas = container?.querySelector('canvas.ghost-fibers-canvas');
    expect(canvas?.getAttribute('aria-hidden')).toBe('true');
    expect(observers).toHaveLength(2);
    for (const o of observers) expect(o.observe).toHaveBeenCalledWith(container);

    cleanup();
    for (const o of observers) expect(o.disconnect).toHaveBeenCalledOnce();
    expect(winRemove.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(['pointermove', 'pointerdown']),
    );
    expect(docRemove.mock.calls.map(([type]) => type)).toContain('visibilitychange');
    expect(rootRemove.mock.calls.map(([type]) => type)).toContain('pointerleave');
    expect(fn('deleteProgram')).toHaveBeenCalledTimes(6);
    expect(fn('deleteVertexArray')).toHaveBeenCalledOnce();
    expect(fn('deleteFramebuffer')).toHaveBeenCalledTimes(6);
    expect(host.children).toHaveLength(0);
  });
});

describe('shader sources', () => {
  /** The raw template literal of `const NAME = \`...\`;` in a source file. */
  const block = (source: string, name: string) =>
    new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`).exec(source.replace(/\r\n/g, '\n'))?.[1];

  it('exports every shader, and each matches the upstream file character for character', () => {
    const names = Object.keys(GHOST_FIBERS_SHADERS);
    expect(names).toEqual([
      'HEADER',
      'SHAPE',
      'DOT_VERTEX',
      'DUST_VERTEX',
      'DOT_FRAGMENT',
      'FULLSCREEN',
      'BRIGHT_FRAGMENT',
      'DOWN_FRAGMENT',
      'UP_FRAGMENT',
      'COMPOSITE_FRAGMENT',
    ]);
    for (const name of names) {
      const expected = block(upstream, name);
      expect(expected, name).toBeTruthy();
      expect(block(portSource, name), name).toBe(expected);
    }
    expect(GHOST_FIBERS_SHADERS.HEADER).toBe('#version 300 es\nprecision highp float;\n');
  });
});
