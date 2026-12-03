# Design Document: ColorBends Background

## Overview

A fixed, full-viewport ColorBends layer sits behind Home content below the hero. It fades in with scroll as the First_History_Section rises (same span as the portrait slide) and then stays still while the history sections and the scroll section scroll over it. The hero keeps its opaque background and GhostFibers, so it hides the layer at the top of the page.

## Architecture

```text
landing.ts ──mount──▶ page-backdrop.ts ──dynamic import──▶ color-bends.ts (chunk assets/color-bends-*)
     │                     │  ├─ motionReduced / watchReducedMotion (../motion/reduced)
     │                     │  └─ gsap + ScrollTrigger (../motion/gsap): opacity 0 → 1
     └──cleanup────────────┘
```

- `src/ui/components/color-bends.ts` + `color-bends.css`: third-party port (React Bits, MIT + Commons Clause). Pure UI component, no `three`.
- `src/ui/components/page-backdrop.ts`: builds the Fixed_Layer, checks WebGL and Reduced_Motion, imports the port on demand, sets up the Fade_Tween, returns one cleanup. Modelled on `hero-backdrop.ts`.
- `landing.ts` calls `mountPageBackdrop(document.body or view root, firstHistory)` on mount and calls the cleanup on unmount.

## Components and Interfaces

```typescript
// color-bends.ts
export interface ColorBendsOptions {
  rotation?: number; speed?: number; colors?: readonly string[]; transparent?: boolean;
  autoRotate?: number; scale?: number; frequency?: number; warpStrength?: number;
  mouseInfluence?: number; parallax?: number; noise?: number; iterations?: number;
  intensity?: number; bandWidth?: number;
  onError?: (error: Error) => void;
}
export const FRAGMENT_SHADER: string; // exported for the shader-equality test
export function mountColorBends(container: HTMLElement, options?: ColorBendsOptions): () => void;

// page-backdrop.ts
export function mountPageBackdrop(host: HTMLElement, trigger: HTMLElement): () => void;
```

### Port changes from upstream (recorded in the file header and THIRD_PARTY_NOTICES.md)

- `three` replaced by raw WebGL: `getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' })`, falling back to `'webgl'`.
- Shaders are GLSL ES 1.00. The fragment shader gains `precision highp float;`; the vertex shader declares `attribute vec2 position;` and sets `vUv = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0);`. The fragment `main()` body is unchanged.
- Clock: `performance.now()` deltas replace `THREE.Clock`. Pixel ratio `min(devicePixelRatio, 2)`, clear colour transparent.
- Pointer listener on `window` (the layer has `pointer-events: none`), mapped to NDC against the container rect.
- Colours: CSS colour strings (hex from tokens) parsed to vec3; up to 8, unused slots zeroed.
- Cleanup deletes buffer, shaders, and program, calls `WEBGL_lose_context.loseContext()` when present, and removes the canvas.

### Page backdrop

- Fixed_Layer: `<div class="page-backdrop" aria-hidden="true">` with `position: fixed; inset: 0; z-index: 0; pointer-events: none; opacity: 0`, containing the canvas host and `.page-backdrop__dim` (`background: color-mix(in srgb, var(--color-bg-base) 60%, transparent)`). Home content is raised to `position: relative; z-index: 1`.
- Loader: if `motionReduced()` or no WebGL (probe canvas), keep the plain page background and do nothing else. Otherwise `import('./color-bends')`, mount with the fixed props and token colours, and register the Fade_Tween: `gsap.fromTo(layer, { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger, start: 'top bottom', end: 'top top', scrub: true } })`.
- `watchReducedMotion` turning on kills the tween and runs the port cleanup. A failed import or `onError` leaves the static background.
- CSS: `.history` and the scroll-section wrapper drop their opaque `background-color`; the hero keeps its own.

### Precache and scripts

`ON_DEMAND` becomes `/(^|\/)assets\/(ghost-fibers|color-bends)-[\w-]+\.(js|css)$/`. `scripts/verify-pwa.ts` and `scripts/perf-report.ts` use the same name list when they check on-demand chunks (absent from precache and from the entry script; excluded from the initial bundle size).

## Data Models

Fixed props: rotation 90, speed 0.2, scale 1, frequency 1, warpStrength 1, mouseInfluence 1, noise 0.15, parallax 0.5, iterations 1, intensity 1.5, bandWidth 6, transparent true. Colours from `getComputedStyle(document.documentElement)`: `--color-accent-primary`, `--color-accent-secondary`, `--color-accent-primary-text`.

## Error Handling

- No WebGL context, shader compile or link failure: `onError` fires, no canvas stays, static background remains.
- Dynamic import rejects: caught, static background remains.
- Unmount during a pending import: a `disposed` flag stops the mount after the import resolves.

## Correctness Properties

### Property 1: On-demand chunks never precached

For any generated hash suffix and extension in `{js, css}`, the paths `assets/ghost-fibers-<hash>.<ext>` and `assets/color-bends-<hash>.<ext>` satisfy `isOnDemand`, and `precacheUrls` over a list containing them and other assets returns none of them while keeping the other assets. Seeded fast-check, seed in the test name.

**Validates: Requirements 2.4**

## Testing Strategy

- `color-bends.test.ts` (happy-dom, WebGL stub): mount appends one canvas and starts rAF; cleanup cancels rAF, disconnects observers, removes listeners and canvas; no WebGL calls `onError`; `FRAGMENT_SHADER` main body equals the upstream file's after whitespace normalisation.
- `page-backdrop.test.ts`: WebGL present and motion allowed loads the chunk; no WebGL or reduced motion stays static; reduced motion turning on tears down.
- `landing.test.ts`: Fixed_Layer exists on Home, is removed on unmount, Fade_Tween uses trigger = first `.history`, `start 'top bottom'`, `end 'top top'`, `scrub: true`, opacity only.
- `precache.test.ts`: Property 1.
- Screenshots at 1440x900 for visual checks only; no measured contrast claim for the animated background.
