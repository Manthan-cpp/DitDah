# Implementation Plan: GhostFibers Hero

## Overview

Port GhostFibers from `upstream-ghost-fibers.txt`, swap it into the hero loader, remove
AeroShards and vgpu, update the docs, then verify. Nothing is committed.

## Tasks

- [x] 1. Port GhostFibers to plain DOM
  - [x] 1.1 Create `src/ui/components/ghost-fibers.ts` and `ghost-fibers.css`
    - Copy the shaders, constants, math, render loop, and handlers from `upstream-ghost-fibers.txt` unchanged; React Bits MIT + Commons Clause header in the `scroll-expand.ts` style with a "Changes from the original" list
    - Export the option types, `resolveGhostFibersSettings`, and `mountGhostFibers(container, options) => cleanup`; it builds its own `.ghost-fibers-container` with an `aria-hidden` canvas, uses `motionReduced(doc)`, and on no WebGL2 or a failed link removes its elements, calls `onError`, and returns a no-op
    - CSS: the upstream rules plus `pointer-events: none` on `.ghost-fibers-canvas`
    - Biome: retarget the `noNonNullAssertion` override from `aero-shards.ts` to `ghost-fibers.ts`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.6_
  - [x] 1.2 Write `src/ui/components/ghost-fibers.test.ts` (happy-dom)
    - Property 1 (Settings stay inside the upstream bounds) with seeded fast-check, 100 runs; tag `Feature: ghost-fibers-hero, Property 1`
    - No-WebGL2 early return; WebGL2 stub mount and cleanup (listeners, observers, GL deletes, elements removed); shader blocks match the upstream file
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 2. Swap the hero loader and remove AeroShards
  - [x] 2.1 Rewrite `src/ui/components/hero-backdrop.ts` for WebGL2 and GhostFibers
    - `hasWebGL2`, `heroMotionAllowed({ hasWebGL2, reduced })`, `heroFiberOptions(doc)` (layers 3, twist 1.2, threads 72, fiberStyle 'dots', depthOfField 0.85, hoverEffect 'focus', intro true, mouseInteraction true, glowColor from `--color-accent-primary`)
    - Default loader `import('./ghost-fibers')`; `watchReducedMotion` for live teardown; `onError` and import failure go back to static with no retry; delete the WebGPU path, shard profile, and `heroShardColors`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [x] 2.2 Remove AeroShards and vgpu
    - Delete `src/ui/components/aero-shards.ts`, `aero-shards.css`, and their tests; run `npm uninstall vgpu @vgpu/wgsl` (lockfile updated, not committed); remove any leftover aero-shards Biome entry
    - _Requirements: 3.1_
  - [x] 2.3 Point the service worker and scripts at the new chunk
    - `ON_DEMAND` in `src/sw/precache.ts` becomes `assets/ghost-fibers-*`; update `scripts/verify-pwa.ts` and `scripts/perf-report.ts` names and labels (check `vite.config.ts` still sets no chunk naming)
    - _Requirements: 3.2, 3.3, 3.4_
  - [x] 2.4 Update `src/ui/components/hero-backdrop.test.ts`
    - WebGL2 present and motion allowed loads and mounts with the hero props and token colour; WebGL2 absent or reduced loads nothing; reduced motion turning on tears down; failure goes static with no retry; stage stays absolute with `ghost-fibers.css` loaded
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - [x] 2.5 Update `src/sw/sw.test.ts`, `src/ui/a11y-styles.test.ts`, and `src/ui/views/landing.test.ts`
    - Property 2 (Only the GhostFibers chunk is on demand) with seeded fast-check, 100 runs; tag `Feature: ghost-fibers-hero, Property 2`; rename the existing precache examples
    - a11y-styles: `.ghost-fibers-canvas` has `pointer-events: none`; landing: no WebGL2 keeps the static backdrop with no canvas
    - _Requirements: 2.2, 2.6, 3.2_

- [x] 3. Checkpoint - Ensure all tests pass
  - Run `npm run lint`, `npm run typecheck`, and `npm test`. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Update the documentation
  - `THIRD_PARTY_NOTICES.md`: GhostFibers replaces AeroShards (later entries refer to GhostFibers); drop the vgpu entry
  - `.kiro/steering/tech.md`: runtime deps without vgpu, the npm audit note, and the aero-shards Biome note (note the ghost-fibers override instead)
  - `.kiro/steering/structure.md`: hero module row and the on-demand chunk deployment note
  - `design.md` hero section and `README.md` hero, bundle, and test-count mentions
  - _Requirements: 4.1, 4.2_

- [x] 5. Verify and report (no commit)
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`, `npm run perf:report`; confirm the initial bundle is under 150 KB gzipped and the README test count matches
  - Stop and report results and the uncommitted file list; do not commit
  - _Requirements: 3.3, 3.4, 3.5, 4.2_

## Notes

- `upstream-ghost-fibers.txt` is the reference for every copied block; it is `.txt` so tsc and Biome skip it.
- Property tests follow Law 5: seeded and the seed reported.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.3"] },
    { "id": 2, "tasks": ["2.2", "2.4"] },
    { "id": 3, "tasks": ["2.5"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5"] }
  ]
}
```
