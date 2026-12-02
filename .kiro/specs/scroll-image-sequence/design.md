# Design Document: scroll-image-sequence

## Overview

The Home scroll section switches from a static SVG to a 300-frame JPG sequence that scrubs with
scroll position. The component side is already written in `src/ui/components/scroll-expand.ts`
(uncommitted, passes tsc and Biome). This design covers wiring it into Home, keeping the frames
out of the service worker precache, tests, docs, and shipping.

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
};
```

- Expansion progress: `p = clamp(pAll * pinSpan / scrollSpan, 0, 1)`, with
  `pinSpan = scrollDistance + holdDistance`; ScrollTrigger end is `+=stageH * pinSpan`.
- Wanted frame: `1 + round(pAll * (count - 1))`; shown frame is the highest ready frame at or
  below it. No loop.
- Reduced motion: frame 1, no preload; preload starts when motion becomes allowed.
- Cleanup: stop workers, clear `onload`/`onerror`/`src` on held images, empty the sets.

### Landing view (`src/ui/views/landing.ts`)

```typescript
export const SCROLL_FRAME_SRC = '/sequence/ezgif-frame-001.jpg';
const frameUrl = (i: number): string => `/sequence/ezgif-frame-${String(i).padStart(3, '0')}.jpg`;
mountScrollExpand(scroll, { src: SCROLL_FRAME_SRC, alt: '', title: 'Build to scale',
  useWindowScroll: true, frames: { count: 300, url: frameUrl } });
```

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

## Testing Strategy

- `src/sw/sw.test.ts`, "precache list" describe: an example with `sequence/ezgif-frame-001.jpg`
  and a fast-check property (seeded, seed reported, 100 runs) for Property 1.
- `src/ui/components/scroll-expand.test.ts` (happy-dom, `scrollEngine: 'native'`, innerHeight
  800, track 2040 px, pin span 1240 px; `scrollTo(-960)` is still fully open): frame 1 at rest;
  mid-scroll frame mapping with a `load` that resolves immediately; last frame at end with no
  loop; no `load` calls under `data-motion="reduce"`; no new `load` calls after cleanup.
- `src/ui/views/landing.test.ts`: initial `src` is `/sequence/ezgif-frame-001.jpg`.
- Smoke: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`;
  initial bundle under 150 KB gzipped.
