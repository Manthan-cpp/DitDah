// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import upstream from '../../../.kiro/specs/color-bends-background/upstream-color-bends.txt?raw';
import { FRAGMENT_SHADER, mountColorBends, parseColor, VERTEX_SHADER } from './color-bends';

/** WebGL stub: every method is a `vi.fn`; constants read as numbers. */
function makeGl(linkOk = true) {
  const fns = new Map<string, ReturnType<typeof vi.fn>>();
  const result = (name: string): unknown => {
    if (name === 'getShaderParameter') return true;
    if (name === 'getProgramParameter') return linkOk;
    if (name === 'getExtension') return null;
    if (name === 'getAttribLocation') return 0;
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

function stubEnvironment(gl: unknown, kinds: readonly string[] = ['webgl2']) {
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
  const raf = vi.fn(() => 7);
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(((kind: string) => (kinds.includes(kind) ? gl : null)) as never);
  return { observers, raf, cancel, getContext };
}

function host() {
  const el = document.createElement('div');
  document.body.append(el);
  return el;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('mountColorBends', () => {
  it('removes its elements and calls onError when WebGL is missing', () => {
    const { getContext } = stubEnvironment(null);
    const parent = host();
    const onError = vi.fn();
    const cleanup = mountColorBends(parent, { onError });
    expect(getContext.mock.calls.map(([kind]) => kind)).toEqual(['webgl2', 'webgl']);
    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    expect(parent.children).toHaveLength(0);
    expect(() => cleanup()).not.toThrow();
  });

  it('falls back to a webgl context when webgl2 is missing', () => {
    const { gl } = makeGl();
    stubEnvironment(gl, ['webgl']);
    const parent = host();
    const onError = vi.fn();
    const cleanup = mountColorBends(parent, { onError });
    expect(onError).not.toHaveBeenCalled();
    expect(parent.querySelector('canvas')).not.toBeNull();
    cleanup();
  });

  it('removes its elements and calls onError when the program fails to link', () => {
    const { gl, fn } = makeGl(false);
    stubEnvironment(gl);
    const parent = host();
    const onError = vi.fn();
    mountColorBends(parent, { onError });
    expect(onError).toHaveBeenCalledOnce();
    expect(parent.children).toHaveLength(0);
    expect(fn('deleteProgram')).toHaveBeenCalled();
  });

  it('mounts one aria-hidden canvas and starts the loop; cleanup releases everything', () => {
    const { gl, fn } = makeGl();
    const { observers, raf, cancel } = stubEnvironment(gl);
    const winRemove = vi.spyOn(window, 'removeEventListener');
    const docRemove = vi.spyOn(document, 'removeEventListener');
    const parent = host();
    const onError = vi.fn();

    const cleanup = mountColorBends(parent, { colors: ['#ff0000', 'nope', '#00f'], onError });
    expect(onError).not.toHaveBeenCalled();
    const container = parent.querySelector('.color-bends-container');
    const canvases = parent.querySelectorAll('canvas.color-bends-canvas');
    expect(canvases).toHaveLength(1);
    expect(canvases[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(raf).toHaveBeenCalledOnce();
    expect(observers).toHaveLength(2);
    for (const o of observers) expect(o.observe).toHaveBeenCalledWith(container);
    // Unparsable colour dropped: two colours reach the shader.
    expect(fn('uniform1i')?.mock.calls).toContainEqual([{ name: 'getUniformLocation' }, 2]);

    cleanup();
    expect(cancel).toHaveBeenCalledWith(7);
    for (const o of observers) expect(o.disconnect).toHaveBeenCalledOnce();
    expect(winRemove.mock.calls.map(([type]) => type)).toContain('pointermove');
    expect(docRemove.mock.calls.map(([type]) => type)).toContain('visibilitychange');
    expect(fn('deleteBuffer')).toHaveBeenCalledOnce();
    expect(fn('deleteProgram')).toHaveBeenCalledOnce();
    expect(fn('deleteShader')).toHaveBeenCalledTimes(2);
    expect(parent.children).toHaveLength(0);
  });
});

describe('parseColor', () => {
  it('parses hex and rgb() strings and rejects others', () => {
    expect(parseColor('#ff0000')).toEqual([1, 0, 0]);
    expect(parseColor('#0f08')).toBeNull();
    expect(parseColor('#00f')).toEqual([0, 0, 1]);
    expect(parseColor('#ffffff80')).toEqual([1, 1, 1]);
    expect(parseColor('rgb(0, 255, 0)')).toEqual([0, 1, 0]);
    expect(parseColor('violet')).toBeNull();
  });
});

describe('shader sources', () => {
  /** The `main()` body of a GLSL source, whitespace collapsed. */
  const mainBody = (source: string) => {
    const start = source.indexOf('void main() {');
    const end = source.lastIndexOf('}');
    return source
      .slice(start, end + 1)
      .replace(/\s+/g, ' ')
      .trim();
  };
  const block = (name: string) =>
    new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`).exec(upstream.replace(/\r\n/g, '\n'))?.[1];

  it('keeps the upstream fragment main() body unchanged', () => {
    const frag = block('frag');
    expect(frag).toBeTruthy();
    expect(mainBody(FRAGMENT_SHADER)).toBe(mainBody(frag ?? ''));
    expect(FRAGMENT_SHADER).toContain('precision highp float;');
  });

  it('uses a GLSL ES 1.00 fullscreen-quad vertex shader', () => {
    expect(block('vert')).toContain('vUv = uv;');
    expect(VERTEX_SHADER).toContain('attribute vec2 position;');
    expect(VERTEX_SHADER).toContain('vUv = position * 0.5 + 0.5;');
  });
});
