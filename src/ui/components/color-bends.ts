/*
 * ColorBends: soft, warped bands of colour drawn by one fragment shader on a fullscreen quad,
 * ported from the React Bits component of the same name (TypeScript + CSS variant) to a plain
 * DOM module.
 *
 * Third-party code. Copyright (c) 2026 David Haz. Used under the React Bits licence, "MIT +
 * Commons Clause License Condition v1.0" (https://github.com/DavidHDev/react-bits): it may be
 * used, modified, and distributed as part of an application, but the component itself may not
 * be sold, sublicensed, or redistributed on its own. That licence, not this repository's MIT
 * licence, covers this file. See THIRD_PARTY_NOTICES.md.
 *
 * Changes from the original:
 * - React replaced by `mountColorBends(container, options) => cleanup`. Options are read once,
 *   so the upstream prop-update effect runs once at mount.
 * - `three` replaced by raw WebGL: `getContext('webgl2')`, falling back to `'webgl'`, with
 *   `alpha`, `premultipliedAlpha`, no antialias, and `powerPreference: 'high-performance'`.
 *   One buffer holds a fullscreen quad drawn as a triangle strip.
 * - Shaders are GLSL ES 1.00. The fragment shader gains `precision highp float;`. The vertex
 *   shader declares `attribute vec2 position;` and sets `vUv = position * 0.5 + 0.5` (three
 *   supplied `uv` and a vec3 `position`). The fragment `main()` body is unchanged.
 * - `performance.now()` deltas replace `THREE.Clock`; the first frame has a zero delta, as
 *   `Clock.getDelta()` does. Pixel ratio `min(devicePixelRatio, 2)`, clear colour transparent
 *   when `transparent` is on.
 * - The function adds its own `.color-bends-container` div inside `container`, with the
 *   `aria-hidden` canvas inside it; cleanup removes it.
 * - Pointer movement is read from `window` (the host layer has `pointer-events: none`) and
 *   mapped to NDC against the container rect.
 * - Colours are CSS colour strings: hex (`#rgb`, `#rrggbb`, `#rrggbbaa`) or `rgb()`/`rgba()`,
 *   parsed to vec3. Up to 8; unused slots are zeroed; unparsable entries are dropped.
 * - No WebGL context, or a shader that fails to compile or link: the added elements are
 *   removed, `onError` is called with an `Error`, and a no-op cleanup is returned.
 * - Cleanup also deletes the buffer, shaders, and program and calls
 *   `WEBGL_lose_context.loseContext()` when present (three's `forceContextLoss`).
 */
import './color-bends.css';

export interface ColorBendsOptions {
  rotation?: number;
  speed?: number;
  colors?: readonly string[];
  transparent?: boolean;
  autoRotate?: number;
  scale?: number;
  frequency?: number;
  warpStrength?: number;
  mouseInfluence?: number;
  parallax?: number;
  noise?: number;
  iterations?: number;
  intensity?: number;
  bandWidth?: number;
  /** Port addition: called when WebGL is missing or the shader program fails. */
  onError?: (error: Error) => void;
}

const MAX_COLORS = 8 as const;
const POINTER_SMOOTH = 8;

/** Fragment shader, exported so tests can compare its `main()` with the upstream file. */
export const FRAGMENT_SHADER = `
#define MAX_COLORS ${MAX_COLORS}
precision highp float;
uniform vec2 uCanvas;
uniform float uTime;
uniform float uSpeed;
uniform vec2 uRot;
uniform int uColorCount;
uniform vec3 uColors[MAX_COLORS];
uniform int uTransparent;
uniform float uScale;
uniform float uFrequency;
uniform float uWarpStrength;
uniform vec2 uPointer; // in NDC [-1,1]
uniform float uMouseInfluence;
uniform float uParallax;
uniform float uNoise;
uniform int uIterations;
uniform float uIntensity;
uniform float uBandWidth;
varying vec2 vUv;

void main() {
  float t = uTime * uSpeed;
  vec2 p = vUv * 2.0 - 1.0;
  p += uPointer * uParallax * 0.1;
  vec2 rp = vec2(p.x * uRot.x - p.y * uRot.y, p.x * uRot.y + p.y * uRot.x);
  vec2 q = vec2(rp.x * (uCanvas.x / uCanvas.y), rp.y);
  q /= max(uScale, 0.0001);
  q /= 0.5 + 0.2 * dot(q, q);
  q += 0.2 * cos(t) - 7.56;
  vec2 shift = vec2(0.2 * cos(t) - 7.56);
  vec2 toward = (uPointer - rp);
  q += toward * uMouseInfluence * 0.2;

    for (int j = 0; j < 5; j++) {
      if (j >= uIterations - 1) break;
      vec2 rr = sin(1.5 * (q.yx * uFrequency) + 2.0 * cos(q * uFrequency));
      q += (rr - q) * 0.15;
      shift *= 0.85;
    }

    vec3 col = vec3(0.0);
    float a = 1.0;

    if (uColorCount > 0) {
      vec2 s = q;
      vec3 sumCol = vec3(0.0);
      float cover = 0.0;
      for (int i = 0; i < MAX_COLORS; ++i) {
            if (i >= uColorCount) break;
            s -= 0.01;
            vec2 r = sin(1.5 * (s.yx * uFrequency) + 2.0 * cos(s * uFrequency));
            float m0 = length(r + sin(5.0 * r.y * uFrequency - 3.0 * t + float(i)) / 4.0);
            float kBelow = clamp(uWarpStrength, 0.0, 1.0);
            float kMix = pow(kBelow, 0.3); // strong response across 0..1
            float gain = 1.0 + max(uWarpStrength - 1.0, 0.0); // allow >1 to amplify displacement
            vec2 disp = (r - s) * kBelow;
            vec2 warped = s + disp * gain;
            float spare = 1.0 - kBelow * gain;
            if (spare != 0.0) warped -= shift * spare;
            float m1 = length(warped + sin(5.0 * warped.y * uFrequency - 3.0 * t + float(i)) / 4.0);
            float m = mix(m0, m1, kMix);
            float w = 1.0 - exp(-uBandWidth / exp(uBandWidth * m));
            sumCol += uColors[i] * w;
            cover = max(cover, w);
      }
      col = clamp(sumCol, 0.0, 1.0);
      a = uTransparent > 0 ? cover : 1.0;
    } else {
        vec2 s = q;
        for (int k = 0; k < 3; ++k) {
            s -= 0.01;
            vec2 r = sin(1.5 * (s.yx * uFrequency) + 2.0 * cos(s * uFrequency));
            float m0 = length(r + sin(5.0 * r.y * uFrequency - 3.0 * t + float(k)) / 4.0);
            float kBelow = clamp(uWarpStrength, 0.0, 1.0);
            float kMix = pow(kBelow, 0.3);
            float gain = 1.0 + max(uWarpStrength - 1.0, 0.0);
            vec2 disp = (r - s) * kBelow;
            vec2 warped = s + disp * gain;
            float spare = 1.0 - kBelow * gain;
            if (spare != 0.0) warped -= shift * spare;
            float m1 = length(warped + sin(5.0 * warped.y * uFrequency - 3.0 * t + float(k)) / 4.0);
            float m = mix(m0, m1, kMix);
            col[k] = 1.0 - exp(-uBandWidth / exp(uBandWidth * m));
        }
        a = uTransparent > 0 ? max(max(col.r, col.g), col.b) : 1.0;
    }

    col *= uIntensity;
    if (uNoise > 0.0001) {
      float n = fract(sin(dot(gl_FragCoord.xy + vec2(uTime), vec2(12.9898, 78.233))) * 43758.5453123);
      col += (n - 0.5) * uNoise;
      col = clamp(col, 0.0, 1.0);
    }

    vec3 rgb = (uTransparent > 0) ? col * a : col;
    gl_FragColor = vec4(rgb, a);
}
`;

/** Vertex shader: a fullscreen quad in clip space, `vUv` in [0, 1]. */
export const VERTEX_SHADER = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const UNIFORMS = [
  'uCanvas',
  'uTime',
  'uSpeed',
  'uRot',
  'uColorCount',
  'uColors',
  'uTransparent',
  'uScale',
  'uFrequency',
  'uWarpStrength',
  'uPointer',
  'uMouseInfluence',
  'uParallax',
  'uNoise',
  'uIterations',
  'uIntensity',
  'uBandWidth',
] as const;
type UniformName = (typeof UNIFORMS)[number];

type GL = WebGL2RenderingContext | WebGLRenderingContext;

/** Parses `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or `rgba()` to [0, 1] RGB; null if not. */
export function parseColor(value: string): [number, number, number] | null {
  const text = value.trim();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text)?.[1];
  if (hex) {
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex.slice(0, 6);
    return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (rgb) {
    const channels = [rgb[1], rgb[2], rgb[3]].map((c) => Math.min(1, Number(c) / 255));
    if (channels.every((c) => Number.isFinite(c))) return channels as [number, number, number];
  }
  return null;
}

const compile = (gl: GL, type: number, source: string): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
};

/**
 * Adds a `.color-bends-container` with an `aria-hidden` canvas inside `parent` and starts the
 * effect. Returns a cleanup that stops it, releases GL objects, and removes the added elements.
 */
export function mountColorBends(parent: HTMLElement, options: ColorBendsOptions = {}): () => void {
  const {
    rotation = 90,
    speed = 0.2,
    colors = [],
    transparent = true,
    autoRotate = 0,
    scale = 1,
    frequency = 1,
    warpStrength = 1,
    mouseInfluence = 1,
    parallax = 0.5,
    noise = 0.15,
    iterations = 1,
    intensity = 1.5,
    bandWidth = 6,
    onError,
  } = options;
  const doc = parent.ownerDocument;
  const win = doc.defaultView ?? window;
  const container = doc.createElement('div');
  container.className = 'color-bends-container';
  const canvas = doc.createElement('canvas');
  canvas.className = 'color-bends-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);
  parent.append(container);

  const fail = (message: string): (() => void) => {
    container.remove();
    onError?.(new Error(message));
    return () => {};
  };

  const attributes: WebGLContextAttributes = {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  };
  const gl: GL | null =
    canvas.getContext('webgl2', attributes) ?? canvas.getContext('webgl', attributes);
  if (!gl) return fail('ColorBends: WebGL is not available');

  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  const releaseProgram = () => {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    if (program) gl.deleteProgram(program);
  };
  if (!vertex || !fragment || !program) {
    releaseProgram();
    return fail('ColorBends: shader failed to compile');
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    releaseProgram();
    return fail('ColorBends: shader program failed to link');
  }
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const u = {} as Record<UniformName, WebGLUniformLocation | null>;
  for (const name of UNIFORMS) u[name] = gl.getUniformLocation(program, name);

  // Initial uniforms, then the upstream prop effect (run once: options are read once).
  gl.uniform2f(u.uCanvas, 1, 1);
  gl.uniform1f(u.uTime, 0);
  gl.uniform1f(u.uSpeed, speed);
  gl.uniform2f(u.uRot, 1, 0);
  gl.uniform1i(u.uTransparent, transparent ? 1 : 0);
  gl.uniform1f(u.uScale, scale);
  gl.uniform1f(u.uFrequency, frequency);
  gl.uniform1f(u.uWarpStrength, warpStrength);
  gl.uniform2f(u.uPointer, 0, 0);
  gl.uniform1f(u.uMouseInfluence, mouseInfluence);
  gl.uniform1f(u.uParallax, parallax);
  gl.uniform1f(u.uNoise, noise);
  gl.uniform1i(u.uIterations, iterations);
  gl.uniform1f(u.uIntensity, intensity);
  gl.uniform1f(u.uBandWidth, bandWidth);
  const parsed = colors
    .filter(Boolean)
    .map(parseColor)
    .filter((c): c is [number, number, number] => c !== null)
    .slice(0, MAX_COLORS);
  const colorData = new Float32Array(MAX_COLORS * 3);
  for (const [i, c] of parsed.entries()) colorData.set(c, i * 3);
  gl.uniform3fv(u.uColors, colorData);
  gl.uniform1i(u.uColorCount, parsed.length);
  gl.clearColor(0, 0, 0, transparent ? 0 : 1);

  const render = () => {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const handleResize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const dpr = Math.min(win.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.uCanvas, w, h);
    render();
  };
  handleResize();

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
  } else {
    win.addEventListener('resize', handleResize);
  }

  const pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };
  const handlePointerMove = (e: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    pointerTarget.x = ((e.clientX - rect.left) / (rect.width || 1)) * 2 - 1;
    pointerTarget.y = -(((e.clientY - rect.top) / (rect.height || 1)) * 2 - 1);
  };
  win.addEventListener('pointermove', handlePointerMove);

  let raf: number | null = null;
  let lastTime: number | null = null;
  let elapsed = 0;
  let visible = true;
  let resumed = false;
  const loop = () => {
    raf = null;
    if (!visible || doc.hidden) return;
    const now = performance.now();
    const delta = lastTime === null ? 0 : (now - lastTime) / 1000;
    lastTime = now;
    const dt = resumed ? 0 : delta;
    resumed = false;
    elapsed += dt;
    gl.uniform1f(u.uTime, elapsed);
    const deg = (rotation % 360) + autoRotate * elapsed;
    const rad = (deg * Math.PI) / 180;
    gl.uniform2f(u.uRot, Math.cos(rad), Math.sin(rad));
    const amt = Math.min(1, dt * POINTER_SMOOTH);
    pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * amt;
    pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * amt;
    gl.uniform2f(u.uPointer, pointerCurrent.x, pointerCurrent.y);
    render();
    raf = win.requestAnimationFrame(loop);
  };
  const wake = () => {
    if (raf !== null || !visible || doc.hidden) return;
    resumed = true;
    raf = win.requestAnimationFrame(loop);
  };
  const handleVisibility = () => {
    if (doc.hidden) return;
    resumed = true;
    wake();
  };
  const visibility = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    wake();
  });
  visibility.observe(container);
  doc.addEventListener('visibilitychange', handleVisibility);
  raf = win.requestAnimationFrame(loop);

  return () => {
    if (raf !== null) win.cancelAnimationFrame(raf);
    raf = null;
    visibility.disconnect();
    doc.removeEventListener('visibilitychange', handleVisibility);
    if (resizeObserver) resizeObserver.disconnect();
    else win.removeEventListener('resize', handleResize);
    win.removeEventListener('pointermove', handlePointerMove);
    gl.deleteBuffer(buffer);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    container.remove();
  };
}
