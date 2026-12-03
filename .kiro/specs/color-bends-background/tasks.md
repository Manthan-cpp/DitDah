# Implementation Plan: ColorBends Background

## Overview

Port ColorBends to plain WebGL, wire it into Home as a fixed, scroll-faded backdrop loaded on demand, update docs, then verify. No commit.

## Tasks

- [x] 1. Port ColorBends to plain WebGL
  - [x] 1.1 Create `src/ui/components/color-bends.ts` and `color-bends.css`
    - React Bits MIT + Commons Clause header listing the changes from upstream
    - WebGL2 with `webgl` fallback, GLSL ES 1.00, `precision highp float;`, fullscreen quad, `vUv = position * 0.5 + 0.5`
    - Upstream uniforms, loop, IntersectionObserver/visibility pause, pointer lerp 8 on `window`; export `FRAGMENT_SHADER`, `mountColorBends`, `onError`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_
  - [x] 1.2 Write `src/ui/components/color-bends.test.ts` (happy-dom)
    - Mount/cleanup with a WebGL stub, no-WebGL `onError`, fragment `main()` body equals `upstream-color-bends.txt`
    - _Requirements: 1.2, 1.5, 1.6_

- [x] 2. Loader, Home wiring, CSS, precache and scripts
  - [x] 2.1 Create `src/ui/components/page-backdrop.ts`
    - Fixed_Layer with Dim_Overlay, WebGL and Reduced_Motion checks, dynamic import, token colours, fixed props, Fade_Tween, `watchReducedMotion` teardown, single cleanup
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.3, 4.1, 4.2, 4.3_
  - [x] 2.2 Wire into `src/ui/views/landing.ts` and update `src/ui/styles/shell.css`
    - Mount on Home with trigger = first `.history`, clean up on unmount; content above the layer; `.history` and scroll-section backgrounds transparent, hero unchanged
    - _Requirements: 3.1, 3.2, 3.4_
  - [x] 2.3 Extend `ON_DEMAND` in `src/sw/precache.ts`; update `scripts/verify-pwa.ts` and `scripts/perf-report.ts`
    - _Requirements: 2.4, 2.5_
  - [x] 2.4 Write `src/ui/components/page-backdrop.test.ts`
    - Loads chunk with WebGL; static without WebGL or under reduced motion; reduced on tears down
    - _Requirements: 2.1, 2.2, 2.3_
  - [x] 2.5 Extend `src/ui/views/landing.test.ts`
    - Fixed layer exists on Home, removed on unmount, Fade_Tween trigger/start/end/scrub, opacity only
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 2.6 Write property test in `src/sw/precache.test.ts`
    - **Property 1: On-demand chunks never precached** (seeded fast-check, seed in the test name)
    - **Validates: Requirements 2.4**

- [x] 3. Checkpoint
  - Run `npm run lint`, `npm run typecheck`, `npm test`. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Docs
  - `THIRD_PARTY_NOTICES.md` entry for ColorBends; `.kiro/steering/tech.md` (ported without `three`, on-demand chunk); `.kiro/steering/structure.md` module row and on-demand chunk note; root `design.md` Home section; README test count
  - _Requirements: 1.7, 2.4_

- [x] 5. Verify and screenshot (no commit)
  - `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`, `npm run perf:report`; initial bundle < 150 KB gzipped
  - 1440x900 screenshots at the hero, mid-fade (about 450 px), and inside the history sections; check text legibility visually, no measured contrast claim
  - Do not commit
  - _Requirements: 2.5, 3.3, 3.4, 4.3_

## Notes

- `upstream-color-bends.txt` holds the verbatim upstream TSX and CSS for the shader-equality test.
- No commit: the user has pending decisions on other uncommitted work.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.3"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.6"] },
    { "id": 2, "tasks": ["2.2", "2.4"] },
    { "id": 3, "tasks": ["2.5"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5"] }
  ]
}
```
