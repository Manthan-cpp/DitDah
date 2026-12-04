/*
 * Galaxy: an interactive WebGL2 starfield, ported from the React Bits component of the same name
 * (TypeScript + CSS variant) to a plain DOM module.
 *
 * Third-party code. Copyright (c) 2026 David Haz. Used under the React Bits licence, "MIT +
 * Commons Clause License Condition v1.0" (https://github.com/DavidHDev/react-bits): it may be
 * used, modified, and distributed as part of an application, but the component itself may not
 * be sold, sublicensed, or redistributed on its own. That licence, not this repository's MIT
 * licence, covers this file. See THIRD_PARTY_NOTICES.md.
 *
 * Changes from the original:
 * - React replaced by `mountGalaxy(container, options) => cleanup`.
 * - Reduced motion checks both `(prefers-reduced-motion: reduce)` and `<html data-motion="reduce">`
 *   via `motionReduced(doc)`.
 */
import { motionReduced } from '../motion/reduced';
import './galaxy.css';

export type GalaxyDirection = 'forward' | 'backward';

export interface GalaxyOptions {
  focal?: [number, number];
  rotation?: [number, number];
  starSpeed?: number;
  density?: number;
  hueShift?: number;
  disableAnimation?: boolean;
  speed?: number;
  mouseInteraction?: boolean;
  glowIntensity?: number;
  saturation?: number;
  mouseRepulsion?: boolean;
  repulsionStrength?: number;
  twinkleIntensity?: number;
  rotationSpeed?: number;
  autoCenterRepulsion?: number;
  transparent?: boolean;
  lightMode?: boolean;
  starColors?: string[];
  starSize?: number;
  flareIntensity?: number;
  layers?: number;
  direction?: GalaxyDirection;
  clickWarp?: boolean;
  intro?: boolean;
  backgroundColor?: string;
  opacity?: number;
  dpr?: number;
}

type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> };
type Variant = { program: WebGLProgram | null; linked: Program | null; done: boolean };

const MAX_LAYERS = 8;
const MAX_COLORS = 4;
const INTRO_SECONDS = 2.2;

const VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uFocal;
uniform vec2 uRotation;
uniform float uGloss;
uniform float uDepth;
uniform float uDensity;
uniform float uHueShift;
uniform float uSpeed;
uniform vec2 uMouse;
uniform float uStarGlow;
uniform float uFlareGain;
uniform float uSquash;
uniform float uSaturation;
uniform float uMouseRepulsion;
uniform float uTwinkleIntensity;
uniform float uRotationAngle;
uniform float uRepulsionStrength;
uniform float uMouseActiveFactor;
uniform float uAutoCenterRepulsion;
uniform int uLayers;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uColorCount;
uniform float uWarp;
uniform float uReveal;
uniform float uMode;
uniform vec3 uBackground;
uniform float uOpacity;
out vec4 outColor;

#define STAR_COLOR_CUTOFF 0.2
#define MAT45 mat2(0.7071, -0.7071, 0.7071, 0.7071)
#define PERIOD 3.0

float Hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float tri(float x) {
  return abs(fract(x) * 2.0 - 1.0);
}

float tris(float x) {
  float t = fract(x);
  return 1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0));
}

float trisn(float x) {
  float t = fract(x);
  return 2.0 * (1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0))) - 1.0;
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float Star(vec2 uv, float flare, vec2 radial, float invReach) {
#ifdef WARP
  float along = dot(uv, radial);
  float d = sqrt(max(dot(uv, uv) - uSquash * along * along, 0.0));
#else
  float d = length(uv);
#endif
  float m = uStarGlow / d;
  float rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
  m += rays * flare * uFlareGain;
  uv *= MAT45;
  rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
  m += rays * 0.3 * flare * uFlareGain;
  m *= smoothstep(1.0, 0.2, d * invReach);
#ifdef WARP
  m *= mix(1.0, smoothstep(1.0, 0.55, length(uv) * invReach), min(uWarp * 4.0, 1.0));
#endif
  return m;
}

vec3 StarLayer(vec2 uv, vec2 radial, vec2 repelAt, float pushCells, float spread) {
  vec3 col = vec3(0.0);
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 si = id + offset;
      float seed = Hash21(si);
      float size = fract(seed * 345.32);
      float glossLocal = tri(uGloss / (PERIOD * seed + 1.0));
      float flareSize = smoothstep(0.9, 1.0, size) * glossLocal;

#ifdef PALETTE
      float pick = Hash21(si + 7.0) * float(uColorCount);
      vec3 base = uColors[int(min(floor(pick), float(uColorCount - 1)))];
#else
      float red = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 1.0)) + STAR_COLOR_CUTOFF;
      float blu = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 3.0)) + STAR_COLOR_CUTOFF;
      float grn = min(red, blu) * seed;
      vec3 base = vec3(red, grn, blu);
      float hue = atan(base.g - base.r, base.b - base.r) / (2.0 * 3.14159) + 0.5;
      hue = fract(hue + uHueShift / 360.0);
      float sat = length(base - vec3(dot(base, vec3(0.299, 0.587, 0.114)))) * uSaturation;
      float val = max(max(base.r, base.g), base.b);
      base = hsv2rgb(vec3(hue, sat, val));
#endif

      vec2 pad = vec2(tris(seed * 34.0 + uTime * uSpeed / 10.0), tris(seed * 38.0 + uTime * uSpeed / 30.0)) - 0.5;
      vec2 shift = vec2(0.0);
      float invReach = 1.0;
#ifdef REPEL
      vec2 away = si + 0.5 + pad - repelAt;
      float dist = length(away);
      float q = dist * spread;
      float cells = pushCells * exp(-q * q);
      float moved = cells * inversesqrt(1.0 + cells * cells * 2.78);
      shift = away * (moved / max(dist, 0.0001));
      invReach = 1.0 / (1.0 - moved);
#endif
      float star = Star(gv - offset - pad - shift, flareSize, radial, invReach);
      float twinkle = trisn(uTime * uSpeed + seed * 6.2831) * 0.5 + 1.0;
      twinkle = mix(1.0, twinkle, uTwinkleIntensity);
      col += star * twinkle * size * base;
    }
  }
  return col;
}

void main() {
  vec2 focalPx = uFocal * uResolution;
  vec2 uv = (gl_FragCoord.xy - focalPx) / uResolution.y;
  vec2 mouseNorm = uMouse - vec2(0.5);

  vec2 repelAt = vec2(0.0);
  float strength = 0.0;
  float push = 0.0;
  if (uAutoCenterRepulsion > 0.0) {
    strength = uAutoCenterRepulsion;
    push = strength * 0.05;
  } else if (uMouseRepulsion > 0.5) {
    repelAt = (uMouse * uResolution - focalPx) / uResolution.y;
    strength = max(uRepulsionStrength, 0.0);
    push = strength * 0.05 * uMouseActiveFactor;
  } else {
    uv += mouseNorm * 0.1 * uMouseActiveFactor;
  }
  float radius = 0.16 + 0.04 * strength;

  vec2 radial = length(uv) > 0.0001 ? normalize(uv) : vec2(1.0, 0.0);
  float angle = uRotationAngle;
  uv = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * uv;
  uv = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * uv;
  radial = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * radial;
  radial = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * radial;
  repelAt = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * repelAt;
  repelAt = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * repelAt;

  vec3 col = vec3(0.0);
  float layers = float(uLayers);
  for (int k = 0; k < ${MAX_LAYERS}; k++) {
    if (k >= uLayers) break;
    float i = float(k) / layers;
    float depth = fract(i + uDepth);
    float scale = mix(20.0 * uDensity, 0.5 * uDensity, depth);
    float fade = depth * smoothstep(1.0, 0.9, depth);
    vec2 offset = vec2(i * 453.32);
    col += StarLayer(uv * scale + offset, radial, repelAt * scale + offset, push * scale, 1.0 / (scale * radius)) * fade;
  }
  col *= uReveal;

  if (uMode > 1.5) {
    vec3 lit = col * smoothstep(0.0, 0.3, length(col));
    float energy = max(max(lit.r, lit.g), lit.b);
    vec3 tint = lit / max(energy, 0.0001);
    vec3 ink = tint * (0.16 / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 0.16));
    float coverage = pow(min(energy * 1.3, 1.0), 1.3) * 0.92 * uOpacity;
    outColor = uMode > 2.5 ? vec4(ink * coverage, coverage) : vec4(mix(uBackground, ink, coverage), 1.0);
  } else if (uMode > 0.5) {
    float alpha = min(smoothstep(0.0, 0.3, length(col)), 1.0) * uOpacity;
    outColor = vec4(col * alpha, alpha);
  } else {
    outColor = vec4(mix(uBackground, col, uOpacity), 1.0);
  }
}`;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const keyOf = (palette: boolean, repel: boolean, warp: boolean): number =>
  (palette ? 4 : 0) + (repel ? 2 : 0) + (warp ? 1 : 0);

const start = (
  gl: WebGL2RenderingContext,
  palette: boolean,
  repel: boolean,
  warp: boolean,
): WebGLProgram | null => {
  const defines = `${palette ? '#define PALETTE\n' : ''}${repel ? '#define REPEL\n' : ''}${warp ? '#define WARP\n' : ''}`;
  const program = gl.createProgram();
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  if (!program || !vertex || !fragment) return null;
  gl.shaderSource(vertex, VERTEX);
  gl.shaderSource(fragment, FRAGMENT.replace('\n', `\n${defines}`));
  gl.compileShader(vertex);
  gl.compileShader(fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, 0, 'aPosition');
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return program;
};

const finish = (gl: WebGL2RenderingContext, program: WebGLProgram): Program | null => {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
};

export function mountGalaxy(container: HTMLElement, options: GalaxyOptions = {}): () => void {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  if (!win) return () => {};

  const palette = Array.isArray(options.starColors)
    ? options.starColors.filter(Boolean).slice(0, MAX_COLORS)
    : [];
  const s = {
    focal: Array.isArray(options.focal) ? options.focal : [0.5, 0.5],
    rotation: Array.isArray(options.rotation) ? options.rotation : [1, 0],
    starSpeed: options.starSpeed ?? 0.5,
    density: Math.max(0.01, options.density ?? 1),
    hueShift: options.hueShift ?? 140,
    disableAnimation: options.disableAnimation ?? false,
    speed: options.speed ?? 1.0,
    mouseInteraction: options.mouseInteraction ?? true,
    glowIntensity: Math.max(0, options.glowIntensity ?? 0.3),
    saturation: Math.max(0, options.saturation ?? 0.0),
    mouseRepulsion: options.mouseRepulsion ?? true,
    repulsionStrength: options.repulsionStrength ?? 2,
    twinkleIntensity: clamp(options.twinkleIntensity ?? 0.3, 0, 1),
    rotationSpeed: options.rotationSpeed ?? 0.1,
    autoCenterRepulsion: Math.max(0, options.autoCenterRepulsion ?? 0),
    transparent: options.transparent ?? true,
    lightMode: options.lightMode ?? false,
    palette,
    starSize: Math.max(0, options.starSize ?? 1),
    flareIntensity: Math.max(0, options.flareIntensity ?? 1),
    layers: clamp(Math.round(options.layers ?? 4), 2, MAX_LAYERS),
    reverse: options.direction === 'backward',
    clickWarp: options.clickWarp ?? true,
    intro: options.intro ?? true,
    backgroundColor: options.backgroundColor,
    opacity: clamp(options.opacity ?? 1, 0, 1),
    dpr: options.dpr,
  };

  const wrapper = doc.createElement('div');
  wrapper.className = 'galaxy-container';
  const canvas = doc.createElement('canvas');
  canvas.className = 'galaxy-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  wrapper.append(canvas);
  container.append(wrapper);

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
  } catch {
    gl = null;
  }
  if (!gl) {
    wrapper.remove();
    return () => {};
  }

  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = new Map<number, Variant>();
  const entry = (hasPalette: boolean, repel: boolean, warp: boolean): Variant => {
    const key = keyOf(hasPalette, repel, warp);
    let found = programs.get(key);
    if (!found) {
      found = { program: start(gl, hasPalette, repel, warp), linked: null, done: false };
      programs.set(key, found);
    }
    return found;
  };
  const variant = (
    hasPalette: boolean,
    repel: boolean,
    warp: boolean,
    wait: boolean,
  ): Program | null => {
    const found = entry(hasPalette, repel, warp);
    if (!found.done && found.program) {
      if (
        !wait &&
        parallel &&
        !gl.getProgramParameter(found.program, parallel.COMPLETION_STATUS_KHR)
      )
        return null;
      found.linked = finish(gl, found.program);
      found.done = true;
    }
    return found.linked;
  };

  if (!variant(s.palette.length > 0, false, false, true)) {
    for (const found of programs.values()) if (found.program) gl.deleteProgram(found.program);
    wrapper.remove();
    return () => {};
  }

  const buffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const probe = doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, number[]>();
  const parse = (value: string | undefined, fallback: number[]): number[] => {
    if (!value) return fallback;
    const key = String(value);
    const cached = cache.get(key);
    if (cached) return cached;
    let rgb = fallback;
    if (probe) {
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = '#000000';
      probe.fillStyle = key;
      probe.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
      rgb = [r / 255, g / 255, b / 255];
    }
    cache.set(key, rgb);
    return rgb;
  };
  const colors = new Float32Array(MAX_COLORS * 3);
  s.palette.forEach((value, index) => {
    colors.set(parse(value, [1, 1, 1]), index * 3);
  });
  const mode = s.lightMode ? (s.transparent ? 3 : 2) : s.transparent ? 1 : 0;
  const background = parse(s.backgroundColor, s.lightMode ? [1, 1, 1] : [0, 0, 0]);

  const pointer = { x: 0.5, y: 0.5, inside: false };
  const state = {
    time: 0,
    gloss: 0,
    depth: 0,
    angle: 0,
    mx: 0.5,
    my: 0.5,
    active: 0,
    boost: 0,
    reveal: s.intro && !motionReduced(doc) ? 0 : 1,
  };
  let raf = 0;
  let last = 0;
  let visible = true;

  const render = (): void => {
    const reveal = state.reveal;
    const hasPalette = s.palette.length > 0;
    const repel =
      s.autoCenterRepulsion > 0 ||
      (s.mouseRepulsion && s.repulsionStrength > 0 && state.active > 0);
    const warp = state.boost > 0;
    const base = variant(hasPalette, false, false, true);
    if (!base) return;
    const program = (repel || warp ? variant(hasPalette, repel, warp, false) : null) ?? base;
    const loc = (name: string): WebGLUniformLocation | null => program.uniforms[name] ?? null;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program.program);
    gl.bindVertexArray(vao);
    gl.uniform1f(loc('uTime'), state.time);
    gl.uniform2f(loc('uResolution'), canvas.width, canvas.height);
    gl.uniform2f(loc('uFocal'), s.focal[0] ?? 0.5, s.focal[1] ?? 0.5);
    gl.uniform2f(loc('uRotation'), s.rotation[0] ?? 1, s.rotation[1] ?? 0);
    gl.uniform1f(loc('uGloss'), state.gloss);
    gl.uniform1f(loc('uDepth'), state.depth);
    gl.uniform1f(loc('uDensity'), s.density);
    gl.uniform1f(loc('uHueShift'), s.hueShift);
    gl.uniform1f(loc('uSpeed'), s.speed);
    gl.uniform2f(loc('uMouse'), state.mx, state.my);
    const stretch = 1 + state.boost * 5;
    gl.uniform1f(loc('uStarGlow'), (0.05 * s.glowIntensity * s.starSize) / stretch ** 0.6);
    gl.uniform1f(loc('uFlareGain'), s.glowIntensity * s.flareIntensity);
    gl.uniform1f(loc('uSquash'), 1 - 1 / (stretch * stretch));
    gl.uniform1f(loc('uSaturation'), s.saturation);
    gl.uniform1f(loc('uMouseRepulsion'), s.mouseRepulsion ? 1 : 0);
    gl.uniform1f(loc('uTwinkleIntensity'), s.twinkleIntensity);
    gl.uniform1f(loc('uRotationAngle'), state.angle);
    gl.uniform1f(loc('uRepulsionStrength'), s.repulsionStrength);
    gl.uniform1f(loc('uMouseActiveFactor'), state.active);
    gl.uniform1f(loc('uAutoCenterRepulsion'), s.autoCenterRepulsion);
    gl.uniform1i(loc('uLayers'), s.layers);
    gl.uniform3fv(loc('uColors'), colors);
    gl.uniform1i(loc('uColorCount'), s.palette.length);
    gl.uniform1f(loc('uWarp'), state.boost);
    const fade = Math.min(1, reveal / 0.35);
    gl.uniform1f(loc('uReveal'), fade * fade * (3 - 2 * fade));
    gl.uniform1f(loc('uMode'), mode);
    gl.uniform3fv(loc('uBackground'), background);
    gl.uniform1f(loc('uOpacity'), s.opacity);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (!visible || doc.hidden) return;
    const reduce = motionReduced(doc);
    const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
    last = now;
    const motion = s.disableAnimation || reduce ? 0 : 1;
    if (s.intro && !reduce && state.reveal < 1) {
      state.reveal = Math.min(1, state.reveal + dt / INTRO_SECONDS);
      state.boost = Math.max(state.boost, (1 - state.reveal) ** 2 * 1.4);
    } else if (!s.intro || reduce) {
      state.reveal = 1;
    }
    const flight = (s.starSpeed / 10) * (s.reverse ? -1 : 1);
    state.time += dt * motion;
    state.gloss += dt * flight * motion;
    state.depth += dt * flight * s.speed * motion * (1 + state.boost * 14);
    state.angle += dt * s.rotationSpeed * motion;
    state.boost *= Math.exp(-dt * 1.3);
    if (state.boost < 0.001) state.boost = 0;

    const follow = 1 - Math.exp(-dt / 0.325);
    const engaged = s.mouseInteraction && pointer.inside && !reduce;
    if (engaged) {
      state.mx += (pointer.x - state.mx) * follow;
      state.my += (pointer.y - state.my) * follow;
    }
    const target = engaged ? 1 : 0;
    state.active += (target - state.active) * follow;
    if (Math.abs(target - state.active) < 0.001) state.active = target;

    render();
    const busy = motion > 0 || state.boost > 0 || state.active !== target || state.reveal < 1;
    if (busy) raf = win.requestAnimationFrame(frame);
    else last = 0;
  };

  const wake = (): void => {
    if (!raf && visible && !doc.hidden) raf = win.requestAnimationFrame(frame);
  };

  const resize = (): void => {
    const width = Math.max(1, wrapper.clientWidth);
    const height = Math.max(1, wrapper.clientHeight);
    const ratio = Math.min(s.dpr || win.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    render();
    wake();
  };

  const locate = (event: PointerEvent): void => {
    const rect = wrapper.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
    pointer.x = x / Math.max(1, rect.width);
    pointer.y = 1 - y / Math.max(1, rect.height);
  };

  const onPointerMove = (event: PointerEvent): void => {
    locate(event);
    wake();
  };

  const onPointerDown = (event: PointerEvent): void => {
    locate(event);
    if (!pointer.inside || !s.clickWarp || motionReduced(doc)) return;
    state.boost = Math.min(1.6, state.boost + 1);
    wake();
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') pointer.inside = false;
  };

  const onPointerLeave = (): void => {
    pointer.inside = false;
  };

  const onVisibility = (): void => {
    last = 0;
    wake();
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(wrapper);
  const intersection = new IntersectionObserver((entries) => {
    visible = entries.some((item) => item.isIntersecting);
    if (visible) {
      last = 0;
      wake();
    }
  });
  intersection.observe(wrapper);
  const trackPointer = s.mouseInteraction || s.clickWarp;
  if (trackPointer) {
    win.addEventListener('pointermove', onPointerMove, { passive: true });
    win.addEventListener('pointerdown', onPointerDown, { passive: true });
    win.addEventListener('pointerup', onPointerUp, { passive: true });
    win.addEventListener('pointercancel', onPointerUp, { passive: true });
    doc.documentElement.addEventListener('pointerleave', onPointerLeave);
  }
  doc.addEventListener('visibilitychange', onVisibility);
  resize();

  const repelling = s.autoCenterRepulsion > 0 || (s.mouseInteraction && s.mouseRepulsion);
  const tinted = s.palette.length > 0;
  if (s.clickWarp || s.intro) entry(tinted, false, true);
  if (repelling) entry(tinted, true, false);
  if (repelling && s.clickWarp) entry(tinted, true, true);

  return () => {
    win.cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    if (trackPointer) {
      win.removeEventListener('pointermove', onPointerMove);
      win.removeEventListener('pointerdown', onPointerDown);
      win.removeEventListener('pointerup', onPointerUp);
      win.removeEventListener('pointercancel', onPointerUp);
      doc.documentElement.removeEventListener('pointerleave', onPointerLeave);
    }
    doc.removeEventListener('visibilitychange', onVisibility);
    for (const found of programs.values()) if (found.program) gl.deleteProgram(found.program);
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext();
    wrapper.remove();
  };
}
