# Design Document: GhostFibers Hero

## Overview

The Home hero swaps its WebGPU AeroShards layer for a WebGL2 port of React Bits GhostFibers. The
static backdrop, the `data-backdrop` states (`static`, `loading`, `live`), and the code-split
loading in `hero-backdrop.ts` stay. The WebGPU check becomes a WebGL2 check, and the private
reduced-motion wiring is replaced by the shared `motionReduced` / `watchReducedMotion`. Upstream
source: `upstream-ghost-fibers.txt` (TSX, then CSS after the `GhostFibers.css` marker).

## Architecture

```text
landing.ts ──▶ hero-backdrop.ts ──(dynamic import, WebGL2 + motion allowed)──▶ ghost-fibers.ts (+ .css)
                     │                                                         chunk assets/ghost-fibers-*
                     └──▶ ui/motion/reduced.ts (motionReduced, watchReducedMotion)
```

No `manualChunks` or `chunkFileNames` are set in `vite.config.ts`, so Vite names the chunk after
the module: `assets/ghost-fibers-[hash].js` and, because the module imports its stylesheet,
`assets/ghost-fibers-[hash].css`.

## Components and Interfaces

### `src/ui/components/ghost-fibers.ts`

```ts
export type GhostFibersFiberStyle = 'dots' | 'dashes' | 'lines';
export type GhostFibersGradient = 'depth' | 'along' | 'across';
export type GhostFibersHoverEffect = 'focus' | 'part' | 'none';

export interface GhostFibersOptions {
  glowColor?: string; lineColor?: string; secondaryColor?: string; gradient?: GhostFibersGradient;
  speed?: number; scale?: number; rotation?: number; rollSpeed?: number; layers?: number;
  waves?: number; twist?: number; threads?: number; volume?: number; spread?: number;
  density?: number; thickness?: number; flow?: number; fiberStyle?: GhostFibersFiberStyle;
  tips?: number; foldGlow?: number; perspective?: number; depthOfField?: number;
  focusDepth?: number; particles?: number; sparkle?: number; glow?: number; brightness?: number;
  vignette?: number; grain?: number; mouseInteraction?: boolean;
  hoverEffect?: GhostFibersHoverEffect; mouseStrength?: number; pulseOnClick?: boolean;
  intro?: boolean; lightMode?: boolean; paused?: boolean; dpr?: number;
  /** Port additions: */
  className?: string;
  onError?: () => void;
}

/** Pure: upstream defaults and clamping, exported for tests. */
export function resolveGhostFibersSettings(o: GhostFibersOptions): Settings;

export function mountGhostFibers(container: HTMLElement, options?: GhostFibersOptions): () => void;
```

Port rules, listed in the file's header as "Changes from the original":

- React replaced by `mountGhostFibers`; options are read once (no prop updates, so the upstream
  `wakeRef` re-render effect is dropped).
- The function creates its own `.ghost-fibers-container` div (plus `className`) inside
  `container`, with the canvas inside it. Mounting inside the hero stage, instead of adding the
  class to the stage, avoids the earlier bug where the component's `position: relative` collapsed
  the absolute stage.
- `reduce` uses `motionReduced(doc)` (system or app setting) instead of the bare media query.
- Shader strings, constants, `compile`/`link`, `frustum`/`multiply`/`orientation`/`applyMat3`,
  `render`, `frame`, and event handlers are copied unchanged apart from TypeScript strictness.
  Under `noUncheckedIndexedAccess` the upstream index arithmetic needs non-null assertions, so the
  Biome override that disabled `noNonNullAssertion` for `aero-shards.ts` is retargeted to
  `ghost-fibers.ts` (the aero-shards entry is removed).
- No WebGL2 context or a failed program link: remove the added elements, call `onError`, return a
  no-op cleanup.
- Cleanup also removes the added container element.

### `src/ui/components/ghost-fibers.css`

Upstream rules, plus `pointer-events: none` on `.ghost-fibers-canvas`. The hero copy already
sits above `.hero__stage` (`z-index`), and the stage already has `pointer-events: none`. Upstream
listens on `window`, so hover focus and click pulses still work, and it ignores clicks on links and
buttons.

### `src/ui/components/hero-backdrop.ts`

```ts
export interface HeroMotionEnv { readonly hasWebGL2: boolean; readonly reduced: boolean }
export function heroMotionAllowed(env: HeroMotionEnv): boolean; // hasWebGL2 && !reduced
export function hasWebGL2(win: Window): boolean; // typeof win.WebGL2RenderingContext === 'function'
export function heroFiberOptions(doc: Document): GhostFibersOptions; // Hero_Props + token glowColor
type FibersModule = { mountGhostFibers: (el: HTMLElement, o: GhostFibersOptions) => () => void };
export interface HeroBackdropOptions { load?: () => Promise<FibersModule> }
export function mountHeroBackdrop(hero: HTMLElement, stage: HTMLElement, o?: HeroBackdropOptions): () => void;
```

- Default `load` is `() => import('./ghost-fibers')`.
- `heroFiberOptions` reads `--color-accent-primary` with `getComputedStyle`. Electric violet is
  the brand fill, close in hue to the upstream default `#8b5cf6`, and the fibers' line colour is
  lightened from it automatically, so it reads on obsidian. If the token is empty, `glowColor` is
  omitted and the upstream default applies, so no hex appears in source.
- Flow: `show('static')`, then `evaluate()`. Allowed: `loading`, import, re-check, mount, then
  `live`. Not allowed: halt and go back to `static`. Import rejection or `onError`: set
  `failed`, go back to `static`, and do not retry. `watchReducedMotion(doc, evaluate)` replaces the
  hand-written media query and MutationObserver wiring.
- The phone/desktop shard profile, `heroShardColors`, and all AeroShards-only options are removed.

### Service worker and scripts

- `src/sw/precache.ts`: `ON_DEMAND = /(^|\/)assets\/ghost-fibers-[\w-]+\.(js|css)$/`; the comment
  says WebGL2 GhostFibers.
- `scripts/verify-pwa.ts`: require `^ghost-fibers-.+\.js$` in `dist/assets`; the existing checks
  that it is not precached and not in the entry script are kept and renamed.
- `scripts/perf-report.ts`: labels say "on demand: WebGL2 Home hero" and "only on Home with WebGL2
  and motion allowed".

## Data Models

`Settings` is the upstream type unchanged. `resolveGhostFibersSettings` is the upstream settings
object literal moved into a function.

## Error Handling

| Failure | Result |
|---|---|
| No `WebGL2RenderingContext` | Module never imported; static backdrop |
| `getContext('webgl2')` null or a shader fails to link | `onError` → `failed`, static, no retry |
| Import rejected (offline, chunk never cached) | static, no retry |
| Reduced motion turns on while live | cleanup, static; turning it off again re-evaluates |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Settings stay inside the upstream bounds

For any options object with arbitrary finite numbers and any of the enum values, `resolveGhostFibersSettings` returns `layers` an integer in 1–3, `threads` an integer in 6–180, every other clamped field inside its upstream range, and the upstream default for every omitted field.

**Validates: Requirements 1.1**

### Property 2: Only the GhostFibers chunk is on demand

For any hash string of word characters and dashes, `assets/ghost-fibers-<hash>.js` and `.css` are on demand and absent from `precacheUrls`, while `assets/<other>-<hash>.js` for any other prefix is still precached.

**Validates: Requirements 3.2**

## Testing Strategy

- `ghost-fibers.test.ts` (happy-dom): Property 1 with fast-check (seeded, seed reported, 100 runs);
  mount with no WebGL2 removes its elements and calls `onError`; mount with a WebGL2 stub (all GL
  calls `vi.fn`, `getContext` patched on the canvas prototype, ResizeObserver and
  IntersectionObserver stubbed) adds the container and an `aria-hidden` canvas, and cleanup
  removes listeners, disconnects observers, deletes programs, and removes the elements; the shader
  blocks match `upstream-ghost-fibers.txt` read with `?raw`.
- `hero-backdrop.test.ts`: the `heroMotionAllowed` table; WebGL2 present and motion allowed loads
  and mounts with the Hero_Props and the token colour; WebGL2 absent or reduced motion loads
  nothing; reduced motion turning on tears down live; import or `onError` failure goes back to
  static with no retry; the stage stays absolute with `inset: 0` after `ghost-fibers.css` loads.
- `a11y-styles.test.ts` and `landing.test.ts`: rename the AeroShards and WebGPU cases to
  GhostFibers and WebGL2 (canvas `pointer-events: none`, static backdrop without WebGL2).
- `sw.test.ts`: Property 2 (seeded fast-check) plus the existing examples renamed.
- Smoke: lint, typecheck, test, build, verify:pwa, perf:report, initial bundle under 150 KB.
