# Implementation Plan: Sequence Captions

## Overview

Port ScrambledText and add the ScrollExpand frame hook in parallel, then build the captions and title styles on both, then update docs and verify with screenshots. No commit.

## Tasks

- [x] 1. Port ScrambledText and tests
  - Create `src/ui/components/scrambled-text.ts` and `scrambled-text.css` from `.kiro/specs/sequence-captions/upstream-scrambled-text.txt`, keeping defaults, math, falloff, waves, effects and plugin usage identical
  - Add `intro: 'view' | 'manual' | false`, `play()`, `reset()`, `destroy()`; sr-only copy plus `aria-hidden` split text; `motionReduced` / `watchReducedMotion`; licence header with the Tom Miller credit
  - Register `SplitText` and `ScrambleTextPlugin` in `src/ui/motion/gsap.ts`
  - Write `scrambled-text.test.ts` (happy-dom): mount/destroy, sr-only text, `aria-hidden`, manual intro calls `gsap.to` with `scrambleText` only after `play()`, reduced motion makes no tweens, destroy reverts the split
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

- [x] 2. ScrollExpand `onFrame` hook and tests
  - Add optional `frames.onFrame(wanted, expanded)` to `src/ui/components/scroll-expand.ts`, called only when the wanted frame or `p >= 1` changes
  - Leave existing tests unchanged; add tests including Property 3 (fast-check, seeded): onFrame reports changes only
  - _Requirements: 2.1, 2.2_

- [x] 3. Captions, title CSS, landing wiring and tests
  - Create `src/ui/components/sequence-captions.ts` and `sequence-captions.css`: `captionFor`, `mountSequenceCaptions`, the three captions with exact copy and the user's ScrambledText props, enter/leave tweens with overwrite, reduced-motion opacity switch, scrim, positions, mobile layout
  - Check whether ScrollExpand already hides the title when expanded; if not, hide it at p ≥ 1. Add the smaller title override in `src/ui/styles/shell.css`
  - Wire into `src/ui/views/landing.ts` via `frames.onFrame`; measure the entry gzip and use a dynamic import if near budget
  - Write `sequence-captions.test.ts` with Property 1 (caption mapping) and Property 2 (only the active caption ends visible, both directions, reduced motion), seeded; extend `landing.test.ts` for title text and exact caption copy; confirm a11y audits pass
  - _Requirements: 3.1–3.10, 4.1–4.8, 5.1_

- [x] 4. Checkpoint
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Docs
  - Update `THIRD_PARTY_NOTICES.md` (ScrambledText), `.kiro/steering/tech.md` (SplitText/ScrambleText plugins), `.kiro/steering/structure.md` (module row, bundle decision), `design.md` §5.9 note, README test count
  - _Requirements: 5.2_

- [x] 6. Verify with screenshots and fixes, no commit
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`, `npm run perf:report`
  - Take shots with `node %TEMP%\cdp-shot.mjs <prefix> 8000 9000 10100 11900 13700 14500` (1440x900) and `%TEMP%\cdp-shot-m.mjs` (390x844, y from the design's geometry section); fix clutter or overlap and re-shoot
  - Do not commit
  - _Requirements: 4.1–4.8, 5.1_

- [x] 7. Replace ScrambledText with plain word-reveal captions and new copy
  - Delete `src/ui/components/scrambled-text.ts`, `.css`, `.test.ts`; remove the SplitText/ScrambleTextPlugin registration and exports from `src/ui/motion/gsap.ts`; remove `scrambled-text.ts` from the Biome `noNonNullAssertion` override
  - Captions use plain DOM words with a fast word-by-word reveal on enter (GSAP stagger; opacity, blur and a small rise, matching the site's ScrollReveal look); fade out on leave; plain opacity under reduced motion
  - Larger caption text; caption 2's left and right halves get equal visual weight
  - New copy with no colons or semicolons (given by the orchestrator); scroll title "DitDah resurrects Morse to bridge a gap in communication."
  - Update tests in `sequence-captions.test.ts`, `landing.test.ts`, and any others that reference ScrambledText
  - Update docs: `THIRD_PARTY_NOTICES.md`, `tech.md`, `structure.md`, `design.md`, README

- [x] 8. Verify and screenshot (no commit)
  - lint, typecheck, test, build, verify:pwa, perf:report; bundle < 150 KB gzipped; README figures refreshed
  - Screenshots at 1440x900 and 390x844 for the title and each caption; fix clutter or overlap

- [x] 9. Caption 1 spans the full width at the top
  - In `sequence-captions.css`, caption 1 runs across the top of the screen from the left page edge to the right page edge (no 22ch cap), clear of the header, balanced over two lines at most on desktop
  - Its scrim becomes a full-width top band that fades downward
  - Update tests if they assert caption 1's layout; screenshot at 1440x900 and 390x844; no commit

- [x] 10. Caption 1 text fills the top band
  - On desktop, caption 1's two lines reach close to the right page edge, using a larger viewport-based font size and no `text-wrap: balance` for caption 1, so it reads as a full-width banner and not a block ending at 70%
  - Keep it within two lines at 1440x900 and 1280x720; on mobile, full width at a readable size
  - Screenshot to confirm; no commit

## Notes

- Property tests use fast-check with a fixed seed reported in the test output (Law 5).
- Geometry for screenshot positions is in `design.md`, "Verification geometry".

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
    { "id": 8, "tasks": ["10"] }
  ]
}
```
