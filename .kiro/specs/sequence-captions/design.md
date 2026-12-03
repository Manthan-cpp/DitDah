# Design Document: Sequence Captions

## Overview

Three captions appear over Home's image sequence once ScrollExpand reaches full bleed. ScrollExpand gains an `onFrame` hook. A small Caption_Controller maps `(wanted, expanded)` to an active caption and animates the switch with GSAP. Each caption is revealed by a vanilla ScrambledText port in manual-intro mode. The scroll title gets smaller and fades out once expanded.

## Architecture

```mermaid
flowchart LR
  SE[ScrollExpand frame scrub] -- onFrame(wanted, expanded) --> CC[sequence-captions.ts]
  CC -- pick + tween --> C1[caption 1] & C2[caption 2 left/right] & C3[caption 3]
  C1 & C2 & C3 -- mountScrambledText --> ST[scrambled-text.ts]
  ST --> G[motion/gsap.ts: SplitText, ScrambleTextPlugin]
```

All files are in `src/ui/` (no core logic). The pure piece, `captionFor(wanted, expanded)`, lives in `sequence-captions.ts` and is exported for tests.

## Components and Interfaces

### `src/ui/components/scrambled-text.ts` + `scrambled-text.css`

```ts
export type ScrambleEffect = 'scramble' | 'lift' | 'blur' | 'magnify';
export interface ScrambledTextOptions {
  text: string;
  radius?: number; duration?: number; speed?: number; scrambleChars?: string;
  scrambleColor?: string; effect?: ScrambleEffect; strength?: number; trail?: number;
  clickBurst?: boolean; intro?: 'view' | 'manual' | false; className?: string;
}
export interface ScrambledTextHandle { play(): void; reset(): void; destroy(): void }
export function mountScrambledText(container: HTMLElement, options: ScrambledTextOptions): ScrambledTextHandle;
```

- Builds `<div class="scrambled-text"><span class="scrambled-text-sr">text</span><p aria-hidden="true">text</p></div>`.
- Body is a line-by-line translation of the upstream `useLayoutEffect` (split, sizer/glyph spans, `scramble()`, intro timeline, `measure`, `tick`, waves, pointer handlers, ResizeObserver, `document.fonts.ready`). Upstream waits for fonts before splitting; the port does the same with a `live` flag.
- `intro: 'view'` keeps the IntersectionObserver. `'manual'` builds the paused timeline at `time(0.001)` and `play()` calls `timeline.restart()`. `false` builds none.
- `reset()` runs the upstream reset (energy/clear), kills glyph tweens, restores the original glyph text, and rewinds the intro timeline to `0.001` so the next `play()` decodes again.
- Reduced motion uses `motionReduced()` instead of the upstream `matchMedia` line, and `watchReducedMotion` to tear down and remount plainly if it turns on. Under reduced motion: no timeline, no pointer listeners, `play()` is a no-op.
- `destroy()` = upstream cleanup plus removing the root element.
- Header comment: React Bits, MIT + Commons Clause; inspired by Tom Miller (GSAP community, codepen creativeocean/NPWLwJM). Biome `noNonNullAssertion` off for this file if needed, as for the other ports.

### `src/ui/motion/gsap.ts`

Imports `SplitText` from `gsap/SplitText` and `ScrambleTextPlugin` from `gsap/ScrambleTextPlugin` and adds them to the existing single `registerPlugin` call.

### ScrollExpand `frames.onFrame`

```ts
frames?: { count: number; url: (i: number) => string; delay?: number;
           onFrame?: (wanted: number, expanded: boolean) => void };
```

In the existing update path, after computing the wanted index and progress `p`, compare with the last reported `(wanted, p >= 1)` and call `onFrame` only on change. No other code path changes.

### `src/ui/components/sequence-captions.ts` + CSS

```ts
export type CaptionId = 0 | 1 | 2 | 3; // 0 = none
export function captionFor(wanted: number, expanded: boolean): CaptionId;
export function mountSequenceCaptions(stage: HTMLElement): {
  update(wanted: number, expanded: boolean): void; destroy(): void };
```

- `captionFor`: `!expanded → 0`; `wanted ≤ 100 → 1`; `≤ 200 → 2`; else `3`.
- DOM: `<div class="seq-captions" aria-live="off">` with three `.seq-caption` groups (`--1`, `--2` holding `.seq-caption__left` and `.seq-caption__right`, `--3`). Each text part is a ScrambledText with the user's props and `intro: 'manual'`. Hidden groups have `visibility: hidden` via `autoAlpha: 0` so the sr-only copy of inactive captions is not read.
- `update` ignores calls that do not change the active id. On change: `gsap.to(old, { autoAlpha: 0, y: -12, duration: 0.4, overwrite: true, onComplete: reset })`, `gsap.fromTo(new, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.5, overwrite: true })` and `play()` on its handles. `overwrite: true` plus `killTweensOf` on the incoming group handle fast scrolling either way.
- Reduced motion: `gsap.set` opacity only, no `play()`.
- Landing wires `frames.onFrame: (w, e) => captions.update(w, e)`. The stage element is the ScrollExpand media container; captions are appended above the media layer (`z-index` within the stage, below the header).

### Layout (`sequence-captions.css`, `shell.css`)

- Text: `font-family: var(--font-display)`; `font-size: clamp(1rem, 0.75rem + 0.9vw, 1.5rem)`; `line-height: 1.5`; `max-width: 30ch`; `color: var(--color-text-primary)`; `text-shadow: var(--hero-text-shadow)`; `pointer-events: auto` on text, `none` on the overlay.
- Scrim: each group's `::before`, `radial-gradient(closest-side, color-mix(in oklab, var(--color-bg-base) 50%, transparent), transparent)` sized to the group plus padding, so only that region darkens.
- Positions: caption 1 `top: calc(var(--header-height) + var(--space-5)); left: var(--page-edge)`. Caption 2 both halves at `bottom: 22%`, left at `--page-edge`, right at `right: var(--page-edge); text-align: right`. Caption 3 `top: 50%; translate: 0 -50%; left: var(--page-edge)`.
- Below 600px: smaller type (`clamp(0.9rem, 0.8rem + 0.6vw, 1.05rem)`); caption 1 at top, captions 2 and 3 at the bottom, caption 2 halves stacked (left on top, right below, both left-aligned).
- Title: `.landing-scroll .se-title { font-size: clamp(1.25rem, 0.8rem + 1.8vw, 2.5rem); max-width: 22ch }` overriding `--se-title-size`. First check whether ScrollExpand already fades the title at p ≥ 1; if not, `scroll-expand.css`/landing adds a `.is-expanded` class driven by `onFrame` that sets the title to opacity 0 with a short transition.

### Bundle decision

Measure the entry gzip after adding the plugins. If it stays under about 140 KB, import statically. Otherwise `landing.ts` dynamic-imports `sequence-captions.ts` (and through it the plugins) when the scroll section is within one viewport, via an IntersectionObserver. The chunk is precached like other normal chunks (it is small), so `ON_DEMAND_CHUNKS` is not changed. Record the choice and size in `docs/performance.md` and `structure.md`.

## Data Models

`CaptionId` (0–3) and the last reported `(wanted, expanded)` pair in ScrollExpand. No persisted state.

## Error Handling

- Plugin or split failure: catch in `mountScrambledText`, fall back to plain text so captions still read.
- Captions chunk import failure: the section works without captions (same pattern as the backdrops).
- `destroy()` on route change kills tweens, reverts splits and removes nodes.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Caption mapping

For any wanted frame in 1–300 and any expanded flag, `captionFor` returns 0 when not expanded, and otherwise 1, 2 or 3 exactly for the windows 1–100, 101–200, 201–300.

**Validates: Requirements 3.1, 3.2**

### Property 2: Only the active caption ends visible

For any sequence of `(wanted, expanded)` updates in any order (forward, backward, jumps), after all tweens complete exactly the group for `captionFor(last)` has opacity 1 and every other group has opacity 0, with and without reduced motion.

**Validates: Requirements 3.6, 3.7, 3.8, 3.9**

### Property 3: onFrame reports changes only

For any sequence of scroll progress values, `onFrame` is called exactly when `(wanted, p ≥ 1)` differs from the previous call, and the values match ScrollExpand's own wanted frame.

**Validates: Requirements 2.1**

## Testing Strategy

Vitest with happy-dom; fast-check with a fixed, reported seed for Properties 1–3 (100 runs each).

- `scrambled-text.test.ts`: mount/destroy; sr-only text and `aria-hidden`; `intro: 'manual'` makes no tween until `play()`, then `gsap.to` is called with `scrambleText`; reduced motion makes no tweens; `destroy()` reverts the split (original text restored, no char spans).
- `scroll-expand.test.ts`: existing tests untouched; new tests for `onFrame` (Property 3).
- `sequence-captions.test.ts`: Properties 1–2, exact copy, reduced motion path.
- `landing.test.ts`: title text and caption copy present.
- `a11y.test.ts`, `a11y-styles.test.ts` still pass.

## Verification geometry (1440x900)

Section top ≈ 7666 px. Expansion 1.2 × 900 = 1080 → expanded at ≈ 8746. Delay 0.5 × 900 = 450 → scrub starts ≈ 9196. Scrub 6 × 900 = 5400 → frame n at ≈ 9196 + 5400 × (n − 1) / 299. Frame 100 ≈ 10984, frame 200 ≈ 12790, frame 300 ≈ 14596.

Shots: title `8000`; caption 1 `9000 10100`; caption 2 `11900`; caption 3 `13700 14500`. For 390x844, read the section top from the page and apply the same ratios with 844 px screens.
