# Design Document: scroll-image-sequence

## Overview

The Home scroll section switches from a static SVG to a 300-frame JPG sequence that scrubs with
scroll position. The component side is in `src/ui/components/scroll-expand.ts`.
This design covers wiring it into Home, keeping the frames out of the service worker precache,
tests, docs, and shipping (shipped in ee09540). A follow-up change makes the sequence wait until
the media fills the screen: frames scrub only during the hold phase, and Home uses a longer hold
(see "Progress mapping (hold-phase scrub)"), shipped in fac1466. A second follow-up adds a short
pause on frame 1 after full expansion and slows the scrub on Home (see "Pause and pace").

## Architecture

```text
landing.ts ──frames{count,url}──▶ scroll-expand.ts ──new Image()+decode()──▶ /sequence/*.jpg
                                       │                                         ▲
                                       └── img.src = nearest ready frame         │
dist/sw.js (precache list excludes sequence/) ── runtime cache-first on first fetch
```

All of this is UI code (`src/ui/`) plus the pure build helper `src/sw/precache.ts`. Nothing
touches `src/core/`, timing, or the LLM, so Laws 1–5 are unaffected. Law 6 holds: frames are
static files, cached at runtime by the worker after first load.

## Components and Interfaces

### ScrollExpand `frames` option (done)

```typescript
frames?: {
  count: number;
  url: (index: number) => string;       // 1-based
  concurrency?: number;                  // default 6
  load?: (url: string) => Promise<void>; // test seam; default Image + decode()
  delay?: number;                        // screen heights of frame 1 after full expansion; default 0
};
```

- Expansion progress: `p = clamp(pAll * pinSpan / scrollSpan, 0, 1)`, with
  `pinSpan = scrollDistance + holdDistance`; ScrollTrigger end is `+=stageH * pinSpan`.
- Wanted frame (superseded, shipped in ee09540): `1 + round(pAll * (count - 1))`. This advanced
  frames during expansion; see "Progress mapping (hold-phase scrub)" below.
- Shown frame is the highest ready frame at or below the wanted frame. No loop.
- Reduced motion: frame 1, no preload; preload starts when motion becomes allowed.
- Cleanup: stop workers, clear `onload`/`onerror`/`src` on held images, empty the sets.

### Progress mapping (hold-phase scrub)

The pin has two phases. During expansion (`pAll * pinSpan < scrollSpan`) the media grows to full
screen; during the hold (`holdSpan` screen heights) it stays full screen. The sequence scrubs
only in the hold:

```typescript
const scrollSpan = Math.max(0.01, scrollDistance);   // default 1.2
const holdSpan = Math.max(0, holdDistance);          // default 0.35
const pinSpan = scrollSpan + holdSpan;
const p = clamp((pAll * pinSpan) / scrollSpan, 0, 1);            // expansion
const q = holdSpan > 0
  ? clamp((pAll * pinSpan - scrollSpan) / holdSpan, 0, 1)        // hold
  : p >= 1 ? 1 : 0;
const wanted = 1 + Math.round(q * (count - 1));
```

- While `p < 1`, `q` is 0 and frame 1 stays on screen. The first frame change happens after the
  media fills the screen; frame `count` shows at the end of the pin and stays there.
- The expanding image is the single `<img>`, which starts as `frames.url(1)`; there is no
  separate background image, so the image at rest, during expansion, and under reduced motion is
  frame 1.
- Preloading still starts at mount (motion allowed), so frames load while the user scrolls
  through expansion.
- Title and overlay animation during the hold are unchanged.
- Track height stays `stageH * (1 + scrollDistance + holdDistance)`; component defaults are
  unchanged for callers without `frames`.

Worked numbers (test geometry, innerHeight 800, defaults): track 2040 px, pin span 1240 px,
expansion ends at 960 px scroll, hold is 280 px; frame at scroll `s` in [960, 1240] is
`1 + round(((s - 960) / 280) * 299)`.

### Pause and pace (`frames.delay`)

The hold splits into a pause and a scrub. `frames.delay` (screen heights, default 0) keeps frame 1
on screen after full expansion; the sequence runs over the rest of the hold:

```typescript
const delay = clamp(frames.delay ?? 0, 0, holdSpan);
const scrubSpan = holdSpan - delay;
const s = pAll * pinSpan;                                         // screen heights into the pin
const q = scrubSpan > 0
  ? clamp((s - scrollSpan - delay) / scrubSpan, 0, 1)
  : s >= scrollSpan + delay ? 1 : 0;
const wanted = 1 + Math.round(q * (count - 1));
```

- With `delay` 0 this is the hold-phase mapping above, term for term, so callers without `delay`
  (and the existing tests) see no change.
- A `delay` above `holdSpan` is clamped to `holdSpan`; `scrubSpan` is then 0 and the frame jumps
  to `count` at the pin end. A negative or non-finite `delay` is treated as 0 (`clamp` with a
  `Number.isFinite` guard).
- `delay` changes only the frame mapping. Track height, ScrollTrigger end, expansion, title and
  overlay are unchanged; they depend only on `scrollDistance` and `holdDistance`.
- Frame 1 at rest, during expansion, during the delay, and under reduced motion; preloading still
  starts at mount; no loop.

Worked numbers (test geometry, innerHeight 800, `holdDistance: 1.35`, `delay: 0.35`): track
`800 * (1 + 1.2 + 1.35) = 2840` px, pin span 2040 px, expansion ends at 960 px, delay ends at
1240 px, scrub 800 px. Frame 1 at 960 and 1240; frame 2 from about `1240 + 800 * 0.5 / 299`
(≈1241.3 px); frame at `s` in [1240, 2040] is `1 + round(((s - 1240) / 800) * 299)`; frame 300 at
2040 and beyond.

Home numbers (800 px screen, `holdDistance: 6.5`, `delay: 0.5`): track `8.7 * stageH` (6960 px),
pin span 6160 px, expansion ends at 960 px, delay ends at 1360 px, scrub 4800 px, 16 px per frame
(about 6 frames per 100 px wheel notch, about 2.4 times slower than the 2.5-screen scrub).

### Landing view (`src/ui/views/landing.ts`)

```typescript
export const SCROLL_FRAME_SRC = '/sequence/ezgif-frame-001.jpg';
const frameUrl = (i: number): string => `/sequence/ezgif-frame-${String(i).padStart(3, '0')}.jpg`;
mountScrollExpand(scroll, { src: SCROLL_FRAME_SRC, alt: '', title: 'Build to scale',
  useWindowScroll: true, holdDistance: 6.5, frames: { count: 300, url: frameUrl, delay: 0.5 } });
```

`holdDistance: 6.5` with `delay: 0.5` gives half a screen height of pause on frame 1, then 6
screen heights of scrubbing. Home's track becomes `stageH * (1 + 1.2 + 6.5) = 8.7 * stageH`.
(Before this change Home passed `holdDistance: 2.5` and no delay, a 4.7 × stageH track.)

`public/media/scroll-expand-frame.svg` is deleted once no file references it (the old test
fixture in `scroll-expand.test.ts` switches to a sequence path or a neutral string).

### Precache (`src/sw/precache.ts`)

Add `sequence/` to the exclusion, next to `SKIP`:

```typescript
const RUNTIME_ONLY = /(^|\/)sequence\//;
// precacheUrls: filter out SKIP, isOnDemand, and RUNTIME_ONLY paths
```

`isOnDemand` stays limited to the aero-shards chunk, because `verify:pwa` asserts that chunk is
absent from the entry script; the sequence check is separate. The worker's existing cache-first
handling for same-origin static files caches frames after their first fetch.

## Data Models

No new persisted data. Frames are addressed only by index 1–300.

## Error Handling

- A frame that fails to load stays out of the ready set; the nearest lower ready frame stays on
  screen (frame 1 at worst), so the image never goes blank.
- Cleanup during in-flight loads: handlers are cleared and workers stop taking new indices.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Sequence paths never enter the precache list

For any list of built file paths, `precacheUrls` returns no URL beginning with `/sequence/`, and
returns the same URLs as before for every path outside `sequence/`.

**Validates: Requirements 3.1**

### Property 2: Frame 1 until full expansion plus delay

For any `holdDistance`, any `delay` (including values below 0 and above `holdDistance`), and any
scroll position below the expansion end plus the clamped delay, the shown frame is frame 1,
whatever frames are ready. With `delay` 0 this is "frame 1 while `p` is below 1".

**Validates: Requirements 5.1, 5.2, 6.2, 6.3, 6.4**

### Property 3: Frames are monotonic and end on the last frame

For any `holdDistance`, any `delay`, and any non-decreasing sequence of scroll positions with all
frames ready, the shown frame index never decreases, follows `1 + round(q * (count - 1))` with
`q` from the delayed mapping, and equals `count` at the pin end and beyond.

**Validates: Requirements 1.3, 1.4, 5.3, 5.4, 6.5, 6.8**

### Property 4: Zero delay keeps the hold-phase mapping

For any `holdDistance` and any scroll position, the frame shown with `delay: 0` equals the frame
shown with `delay` omitted, and both equal the Requirement 5 mapping.

**Validates: Requirements 6.1, 6.6**

## Testing Strategy

- `src/sw/sw.test.ts`, "precache list" describe: an example with `sequence/ezgif-frame-001.jpg`
  and a fast-check property (seeded, seed reported, 100 runs) for Property 1.
- `src/ui/components/scroll-expand.test.ts` (happy-dom, `scrollEngine: 'native'`, innerHeight
  800, track 2040 px, pin span 1240 px; `scrollTo(-960)` is still fully open): frame 1 at rest;
  mid-scroll frame mapping with a `load` that resolves immediately; last frame at end with no
  loop; no `load` calls under `data-motion="reduce"`; no new `load` calls after cleanup.
- Hold-phase mapping (Requirement 5), same geometry with `smoothing: 0`: frame 1 at scroll 0,
  480, and 959; first change only after 960; mid-hold frame `1 + round(((s - 960) / 280) * 299)`;
  frame 300 at 1240 and beyond. A seeded fast-check test (seed reported, 100 runs) covers
  Properties 2 and 3. Existing reduced-motion, missing-frame, and cleanup tests keep passing,
  with expectations moved to hold-phase scroll positions where needed.
- Pause and pace (Requirement 6), same file: existing tests (default hold 0.35, no delay) pass
  unchanged. New examples with `holdDistance: 1.35`, `delay: 0.35` (track 2840 px, pin span
  2040 px): frame 1 at 960 and 1240; frame 2 just after 1240; mid-scrub frame
  `1 + round(((s - 1240) / 800) * 299)`; frame 300 at 2040 and beyond. A delay above the hold
  (for example `delay: 5` with `holdDistance: 1.35`) is clamped: frame 1 below 2040, frame 300
  at 2040. The seeded fast-check test (seed reported, 100 runs) draws random `holdDistance` and
  `delay` values and checks Properties 2, 3, and 4.
- `src/ui/views/landing.test.ts`: initial `src` is `/sequence/ezgif-frame-001.jpg`; if it asserts
  track height or options, it expects `holdDistance: 6.5` and `frames.delay: 0.5`.
- Smoke: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`;
  initial bundle under 150 KB gzipped.
