# Implementation Plan: scroll-image-sequence

## Overview

Tasks 1–6 wired the ScrollExpand `frames` support into Home, kept the sequence out of the
precache, added tests, updated docs, and shipped (ee09540). Tasks 7–10 make the sequence wait
until the media fills the screen, scrubbing only during a longer hold on Home (shipped in
fac1466). Tasks 11–14 add a `frames.delay` pause on frame 1 after full expansion and slow the
scrub on Home (Requirement 6). Shell is Windows PowerShell 5.1; Vitest always runs with `--run`.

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

- [x] 6. Verify and ship
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`
    (optionally `npm run perf:report`); confirm the initial bundle is under 150 KB gzipped
  - `git add` the changed source, tests, docs, the deleted SVG, and `public/sequence/` by name
  - Commit with a message like "Scroll-scrubbed image sequence in the Home scroll section" (no
    phase numbers) and push to `main`
  - _Requirements: 3.2, 4.1, 4.2, 4.4_

- [x] 7. Start the sequence only after full expansion
  - In `src/ui/components/scroll-expand.ts`, compute hold progress
    `q = holdSpan > 0 ? clamp((pAll*pinSpan - scrollSpan) / holdSpan, 0, 1) : (p >= 1 ? 1 : 0)`
    with `holdSpan = max(0, holdDistance)`, and set the wanted frame to `1 + round(q*(count-1))`
    (replacing `1 + round(clamp(pAll,0,1)*(count-1))`)
  - Keep frame 1 at rest, during expansion, and under reduced motion; keep preloading at mount
    when motion is allowed; leave title/overlay behaviour and component defaults unchanged
  - Update the file's header comment to describe hold-phase scrubbing
  - In `src/ui/views/landing.ts`, pass `holdDistance: 2.5` to `mountScrollExpand`
  - _Requirements: 1.3, 1.4, 5.1, 5.2, 5.3, 5.5, 5.6, 5.7, 5.8_

- [x] 8. Update the sequence tests for hold-phase mapping
  - In `src/ui/components/scroll-expand.test.ts` (innerHeight 800, `smoothing: 0`,
    `scrollEngine: 'native'`, default hold 0.35: track 2040 px, pin span 1240 px, expansion ends
    at 960 px), replace the whole-pin mapping expectations with: frame 1 at scroll 0, 480, and
    959; first change only after 960; mid-hold frame `1 + round(((s - 960) / 280) * 299)`;
    frame 300 at 1240 and beyond
  - Add a seeded fast-check test (seed reported, 100 runs) for Property 2 (p < 1 implies frame 1)
    and Property 3 (monotonic frames, frame 300 at pin end)
  - Keep the reduced-motion, missing-frame, and cleanup tests passing, moving their scroll
    positions into the hold phase where needed
  - Update `src/ui/views/landing.test.ts` if it asserts track height or options
    (`holdDistance: 2.5`)
  - _Requirements: 1.3, 1.4, 2.1, 2.3, 5.1, 5.2, 5.3, 5.4, 5.5_

- [x] 9. Update docs for the hold-phase scrub
  - `design.md` §5.9: the scrub starts after the section fills the screen, with about 2.5 screen
    heights of scrubbing
  - `.kiro/steering/structure.md`: update the Home scroll section row if it describes the mapping
  - README test count `(NNN tests)` from the `npm test` output
  - _Requirements: 4.3_

- [x] 10. Verify and ship the hold-phase change
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`,
    and `npm run perf:report`; confirm the initial bundle is under 150 KB gzipped
  - Stage the changed files by name
  - Commit "Start the scroll sequence after the section fills the screen" (no phase numbers) and
    push to `main`
  - _Requirements: 3.2, 4.1, 4.2_

- [x] 11. Add a pause before the scrub and slow Home's pace
  - In `src/ui/components/scroll-expand.ts`, add `delay?: number` (screen heights, default 0) to
    the `frames` option type with a doc comment
  - Clamp it: `delay = clamp(finite(frames.delay) ? frames.delay : 0, 0, holdSpan)`; compute
    `scrubSpan = holdSpan - delay` and
    `q = scrubSpan > 0 ? clamp((pAll*pinSpan - scrollSpan - delay) / scrubSpan, 0, 1) : (pAll*pinSpan >= scrollSpan + delay ? 1 : 0)`;
    keep `wanted = 1 + round(q*(count-1))`
  - Leave track height, ScrollTrigger end, expansion, title/overlay, preloading at mount, reduced
    motion, no-loop behaviour, and component defaults unchanged
  - Update the file's header comment to describe the pause then scrub
  - In `src/ui/views/landing.ts`, pass `holdDistance: 6.5` and `frames: { count: 300, url, delay: 0.5 }`
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_

- [x] 12. Test the delayed mapping
  - In `src/ui/components/scroll-expand.test.ts`, keep every existing test (default hold 0.35, no
    delay) passing unchanged
  - Add examples with innerHeight 800, `smoothing: 0`, `scrollEngine: 'native'`,
    `holdDistance: 1.35`, `frames.delay: 0.35` (track 2840 px, pin span 2040 px, expansion ends at
    960 px, delay ends at 1240 px, scrub 800 px): frame 1 at 960 and 1240; frame 2 just after
    1240; mid-scrub frame `1 + round(((s - 1240) / 800) * 299)`; frame 300 at 2040 and beyond
  - Add a clamp example: `delay` above the hold (e.g. 5 with `holdDistance: 1.35`) gives frame 1
    below 2040 px and frame 300 at 2040 px
  - Extend the seeded fast-check test (seed reported, 100 runs) to draw random `holdDistance` and
    `delay` values (including negative and above-hold delays) and check Property 2 (frame 1 below
    expansion end + clamped delay), Property 3 (monotonic, delayed formula, frame 300 at pin end),
    and Property 4 (`delay: 0` equals no delay)
  - Update `src/ui/views/landing.test.ts` if it asserts track height or options
    (`holdDistance: 6.5`, `frames.delay: 0.5`)
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_

- [x] 13. Update docs for the pause and pace
  - Root `design.md` §5.9: half a screen height of pause on frame 1 after the section fills the
    screen, then about 6 screen heights of scrubbing
  - `.kiro/steering/structure.md`: update the Home scroll section row (`holdDistance: 6.5`,
    `frames.delay: 0.5`, pause then scrub)
  - README test count `(NNN tests)` from the `npm test` output
  - _Requirements: 4.3_

- [x] 14. Verify and ship the pause and pace change
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`,
    and `npm run perf:report`; confirm the initial bundle is under 150 KB gzipped
  - Stage the changed files by name. Do NOT stage `public/sequence/`: its 300 locally modified
    frames are waiting on a user decision
  - Commit "Pause before the scroll sequence and slow its pace" (no phase numbers, no leading
    space) using a commit message file (`git commit -F`) or PowerShell-safe quoting, then push to
    `main`
  - _Requirements: 4.1, 4.2_

- [x] 15. New title for the Home scroll section
  - In `src/ui/views/landing.ts`, change the `mountScrollExpand` title from "Build to scale" to "DitDah resurrects that dead tech to bridge a gap in communication."
  - Update `landing.test.ts` and any other test or doc text that asserts "Build to scale" (`design.md`, `.kiro/steering/structure.md`, README)
  - Check the longer title still fits at 1440x900 and 390x844 (the title size is `--se-title-size`, clamp(20px, 7.5vw, 84px)); if it overflows, let it wrap within the frame
  - Run lint, typecheck, and tests; do not commit

## Notes

- No optional tasks; every task is required.
- Tasks 1–6 shipped in commit ee09540. Tasks 7–10 change the frame mapping so the sequence waits
  for full expansion (Requirement 5) and shipped in fac1466. Tasks 11–14 add the pause and slower
  pace (Requirement 6).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3"] },
    { "id": 2, "tasks": ["4"] },
    { "id": 3, "tasks": ["5"] },
    { "id": 4, "tasks": ["6"] },
    { "id": 5, "tasks": ["7"] },
    { "id": 6, "tasks": ["8"] },
    { "id": 7, "tasks": ["9"] },
    { "id": 8, "tasks": ["10"] },
    { "id": 9, "tasks": ["11"] },
    { "id": 10, "tasks": ["12"] },
    { "id": 11, "tasks": ["13"] },
    { "id": 12, "tasks": ["14"] },
    { "id": 13, "tasks": ["15"] }
  ]
}
```
