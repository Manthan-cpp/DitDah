# Implementation Plan: scroll-image-sequence

## Overview

The ScrollExpand `frames` support is already written. These tasks wire it into Home, keep the
sequence out of the precache, add tests, update docs, and ship. Shell is Windows PowerShell 5.1;
Vitest always runs with `--run`.

## Tasks

- [x] 1. Wire the sequence into the Home view
  - In `src/ui/views/landing.ts`, set `SCROLL_FRAME_SRC` to `'/sequence/ezgif-frame-001.jpg'` and
    update its doc comment (scrubbing is no longer "later")
  - Pass `frames: { count: 300, url: (i) => \`/sequence/ezgif-frame-${String(i).padStart(3, '0')}.jpg\` }`
    to `mountScrollExpand` (keep `src`, `alt: ''`, `title: 'Build to scale'`, `useWindowScroll: true`)
  - Update `src/ui/views/landing.test.ts` to expect `/sequence/ezgif-frame-001.jpg`
  - Search for `scroll-expand-frame`; repoint any remaining references (including the
    `scroll-expand.test.ts` fixture) and delete `public/media/scroll-expand-frame.svg` when
    nothing references it; update the mention in `design.md` §5.9
  - _Requirements: 1.1, 1.2, 1.5_

- [x] 2. Keep the sequence out of the precache list
  - In `src/sw/precache.ts`, exclude paths under `sequence/` in `precacheUrls`, separate from
    `isOnDemand` (which stays aero-shards only); update the doc comment to say the worker caches
    frames cache-first at runtime
  - In `src/sw/sw.test.ts` ("precache list" describe), add an example test and a seeded
    fast-check test (seed reported, 100 runs) for Property 1: no `/sequence/` URL is returned and
    other paths are unaffected
  - Check `scripts/verify-pwa.ts` and `scripts/perf-report.ts` still behave with the change
  - _Requirements: 3.1, 3.2_

- [x] 3. Test the image sequence in ScrollExpand
  - In `src/ui/components/scroll-expand.test.ts`, using `scrollEngine: 'native'`, `scrollTo(top)`,
    mocked `track.getBoundingClientRect`, innerHeight 800, track 2040 px (pin span 1240, so
    `scrollTo(-960)` is still fully open), add tests for:
    - frame 1 at rest
    - mid-scroll frame mapping (`1 + round(pAll × 299)`) with a fake `load` resolving immediately
    - last frame at the end, staying there with further scrolling (no loop)
    - no `load` calls under `data-motion="reduce"`, and preloading starting once it is removed
    - no new `load` calls after cleanup
  - _Requirements: 1.3, 1.4, 2.1, 2.2, 2.3_

- [x] 4. Checkpoint
  - Run `npm run lint`, `npm run typecheck`, and `npm test`. Ensure all tests pass, ask the user
    if questions arise.

- [x] 5. Update docs
  - Header comment of `src/ui/components/scroll-expand.ts` (confirm it matches the final behaviour)
  - `design.md` §5.9: the section scrubs a 300-frame sequence, frame 1 static under reduced
    motion, frames not precached
  - README test count `(NNN tests)` from the `npm test` output
  - `.kiro/steering/structure.md`: add or update the module map row for the Home scroll section
    (`scroll-expand.ts`, `public/sequence/`) and note the sequence is runtime-cached, not precached
  - _Requirements: 4.3_

- [-] 6. Verify and ship
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`
    (optionally `npm run perf:report`); confirm the initial bundle is under 150 KB gzipped
  - `git add` the changed source, tests, docs, the deleted SVG, and `public/sequence/` by name
  - Commit with a message like "Scroll-scrubbed image sequence in the Home scroll section" (no
    phase numbers) and push to `main`
  - _Requirements: 3.2, 4.1, 4.2, 4.4_

## Notes

- No optional tasks; every task is required.
- The component code in `scroll-expand.ts` is already written; task 3 may surface fixes there.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3"] },
    { "id": 2, "tasks": ["4"] },
    { "id": 3, "tasks": ["5"] },
    { "id": 4, "tasks": ["6"] }
  ]
}
```
