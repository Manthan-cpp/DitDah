# Implementation Plan: morse-history-reveal

## Overview

Port React Bits `<ScrollReveal />` to a plain-DOM module, add a full-screen Morse-history section
to Home between the hero and the "Build to scale" ScrollExpand section, keep the portrait out of
the precache (runtime-cached), record licences, update docs, and ship. Shell is Windows
PowerShell; Vitest always runs with `--run`. The upstream source is saved at
`.kiro/specs/morse-history-reveal/upstream-scroll-reveal.txt` for reference only.

## Tasks

- [x] 1. Port ScrollReveal to a plain-DOM module with tests
  - Create `src/ui/components/scroll-reveal.ts` exporting `ScrollRevealOptions`,
    `mountScrollReveal(container, options) => () => void`, and (for tests) the pure
    `splitPieces(text, splitBy)` and `paintPiece`. Mirror upstream props/defaults, using `text`
    instead of `children` and `scroller?: HTMLElement` instead of `scrollContainerRef`. Render
    `<h2 class="scroll-reveal {containerClassName}" aria-label={text}>` >
    `<span class="scroll-reveal-text {textClassName}" aria-hidden="true">` with word/piece spans
    split on `/(\s+)/` (whitespace kept as text nodes; chars via `Array.from`), each Piece
    `aria-hidden="true"`
  - Import `gsap`/`ScrollTrigger` from `../motion/gsap` and use
    `motionReduced`/`watchReducedMotion` from `../motion/reduced` instead of `gsap.matchMedia`, so
    `<html data-motion="reduce">` counts. Keep `clampToScroll`, `clamp01`, `smooth`, `easeOut`,
    `easeBack`, `glowAt`, `paintPiece`, `SCRUB_SPAN`, `RISE_MASK`, `render`/`measure`/`total`, the
    scrub start/end, the rotation `fromTo`, and the enter-mode `startAt`/`play` identical to upstream
  - Under reduced motion: create no triggers/tweens, paint all Pieces revealed, clear container
    rotation. On motion change, tear down then rebuild for the current state (3.3, 3.4). Cleanup
    kills triggers/tweens, disconnects the `ResizeObserver`, reverts Piece/wrapper inline styles,
    clears the heading `transform`/`rotate`, removes the watch listeners, removes the `<h2>`, and is
    idempotent via a `disposed` flag
  - Write a file header naming React Bits, the copyright holder, the "MIT + Commons Clause License
    Condition v1.0" licence, and the changes from upstream (matching `scroll-expand.ts`)
  - Create `src/ui/components/scroll-reveal.css` (ported `.scroll-reveal` / `.scroll-reveal-text` /
    `.scroll-reveal-word` / `.scroll-reveal-piece`, `font-weight` from a token)
  - Add `src/ui/components/scroll-reveal.test.ts` (`// @vitest-environment happy-dom`): splitting
    (words/chars, whitespace preserved), `aria-label` and per-Piece `aria-hidden`, reduced-motion
    static state via both the media query and `data-motion` (spy on `ScrollTrigger.create`/`gsap.to`),
    motion-change rebuild/teardown, and idempotent cleanup. Add seeded fast-check tests (seed
    reported, ≥ 100 runs) for Property 1 (split round-trip), Property 2 (t ≥ 1 clears
    opacity/transform/filter), Property 3 (fade opacity within [baseOpacity, 1], endpoints), and
    Property 4 (per-Piece progress non-increasing in index)
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 2.1, 2.2, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 8.1_

- [x] 2. Add the Home history section and wire it in
  - In `src/ui/views/landing.ts`, add `<section class="history" aria-labelledby="history-title">`
    between the hero and `.landing__scroll`: a `--font-display` eyebrow, a
    `[data-slot="scroll-reveal"]` holder, and a `<figure>` with the portrait `<img>`
    (`src="/media/samuel-morse.jpg"`, `alt="Portrait of Samuel Morse beside his telegraph key"`,
    `width="539"`, `height="800"`, `loading="lazy"`, `decoding="async"`)
  - In `mountLanding`, mount `mountScrollReveal` into the holder with the exact passage (Requirement
    5.3) and options `mode: 'scrub'`, `splitBy: 'words'`, `effect: 'fade'`, `stagger: 0.05`,
    `duration: 0.8`, `smoothing: 0`, `baseOpacity: 0.1`, `baseRotation: 3`, `baseOffset: 0`,
    `enableBlur: true`, `blurStrength: 4`, no highlight; set the rendered `<h2>` `id="history-title"`;
    push the cleanup onto `cleanups` (keep defaults for `rotationEnd`/`wordAnimationEnd`)
  - Add the `.history` layout CSS to `src/ui/styles/shell.css`: `100svh` (with `100vh` fallback),
    full width, one column stacked below 900 px and `3fr 2fr` text/portrait from 900 px, centred,
    `overflow: hidden`, `--page-edge` padding, portrait `object-fit: cover` capped with `max-height`
    so the section never exceeds one screen, and a `.history__reveal` size override
    `clamp(1rem, 0.6rem + 1.1vw, 1.5rem)`; tokens only for colour/spacing/fonts/radius; no motion
    properties
  - In `src/ui/views/landing.test.ts`, assert document order hero (`h1.hero__title`) → `section.history`
    (with the Scroll_Reveal `<h2>` and the portrait `<img>` carrying the exact `alt`,
    `loading`/`decoding`, `width`/`height`) → `div.landing__scroll`
  - _Requirements: 2.3, 2.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 6.1, 6.2, 6.5, 8.2, 8.3_

- [x] 3. Keep the portrait out of the precache and record licences
  - In `src/sw/precache.ts`, extend the runtime-only exclusion to cover `media/` so
    `precacheUrls` returns no `/media/` URL (the worker caches it cache-first at runtime); update
    the doc comment
  - In `src/sw/sw.test.ts`, add an example and a seeded fast-check test (seed reported, ≥ 100 runs)
    that no `/media/` URL is precached and other paths are unaffected
  - Add a **ScrollReveal (React Bits)** entry to `THIRD_PARTY_NOTICES.md` covering
    `scroll-reveal.ts` and `scroll-reveal.css`, in the same form as the ScrollExpand entry; add a
    **Portrait** entry for `public/media/samuel-morse.jpg` noting it is believed public domain
    (19th-century engraving) with the source URL and licence to be confirmed by the user before
    release
  - Add an optional size check (example) that asserts the portrait ≤ 200 KB when present and
    **skips** when the file is absent
  - _Requirements: 6.3, 6.4, 7.1, 7.2, 7.3_

- [x] 4. Checkpoint
  - Run `npm run lint`, `npm run typecheck`, and `npm test`; fix any failures. Confirm the existing
    a11y and token audits (`src/ui/a11y.test.ts`, `src/ui/a11y-styles.test.ts`,
    `src/ui/styles/tokens.test.ts`) still pass
  - _Requirements: 8.1, 8.3, 8.5_

- [x] 5. Update docs
  - `design.md`: add a §5 subsection near §5.9 describing the Home history section (word-by-word
    scroll reveal, portrait, one screen, reduced-motion static)
  - `.kiro/steering/structure.md`: add a module map row for `scroll-reveal.ts` / `scroll-reveal.css`
    and the history section in `landing.ts`; note the portrait is runtime-cached, not precached
  - `.kiro/steering/tech.md`: note GSAP now also drives ScrollReveal
  - README test count `(NNN tests)` from the `npm test` output
  - _Requirements: 8.6_

- [x] 7. Slide-up portrait, pinned stage, larger detailed copy
  - Move `public/assets/samuel-morse.jpeg` to `public/media/samuel-morse.jpg` (`public/assets/` would land in Vite's `dist/assets/`); set `<img>` width/height to the file's real pixel size
  - Make `.history` a scroll track (about 300svh, 300vh fallback) with a sticky 100svh stage holding the text (left) and portrait (right)
  - Portrait: scrubbed GSAP tween from fully below the screen to its place, from section `top bottom` to `top top`, then it stays put while pinned
  - Text: add optional `trigger`, `start`, `end` overrides to `mountScrollReveal` (upstream defaults unchanged); Home reveals over the pinned part (section `top top` to `bottom bottom`), with the text vertically centred, so the reveal happens mid-screen
  - Larger text that still fits the stage at 1440x900 and 390x844 (mobile may layer or shrink the portrait)
  - Replace the passage with the detailed copy given by the orchestrator; update `landing.test.ts`
  - Reduced motion: portrait in place, text fully revealed, no tweens
  - Verify with lint, typecheck, tests, and screenshots

- [x] 8. Shorter passage, delayed reveal, "History" eyebrow
  - Replace `HISTORY_TEXT` with the shorter passage given by the orchestrator; update `landing.test.ts`
  - Change the eyebrow text to "History"
  - The portrait keeps sliding up and staying in place; the text reveal starts only after about one to two wheel scrolls (roughly 0.3–0.4 screen heights) past the point where the portrait is in place
  - Shorten the track to suit the shorter text
  - Verify with lint, typecheck, tests, and screenshots

- [x] 9. Text rises in only after the portrait is in place
  - While the portrait slides up (section `top bottom` to `top top`), the left column is empty: the text block is hidden
  - Once the portrait is in place, the text block rises from below into its centred position and fades in, scrubbed by scroll, while the word reveal runs
  - Reduced motion: text visible in place, no tweens
  - Update `landing.test.ts`; verify with lint, typecheck, tests, and screenshots

- [x] 10. Second history chapter, mirrored
  - Rename `public/media/images.jpg` to `public/media/telegraph-1837.jpg`
  - Add a second section after the first history section, before the scroll section. It uses the same pinned-stage behaviour mirrored: the image slides up on the left, and the text rises in and reveals on the right only after the image is in place
  - Use the passage and eyebrow given by the orchestrator, and enlarge the eyebrows on both sections
  - Reduced motion is static; cleanup kills both sets of tweens
  - Update `landing.test.ts`; verify with lint, typecheck, tests, and screenshots

- [x] 11. Third history section, "Legacy"
  - Rename `public/media/images.jpg` to `public/media/telegraph-1844.jpg`
  - Add a third `HISTORY_SECTIONS` entry after Invention: image right, text left (`reverse: false`), same behaviour as the others
  - Add it to the size check and `THIRD_PARTY_NOTICES.md`
  - Update `landing.test.ts`; verify with lint, typecheck, tests, and screenshots

- [x] 12. Vignette, zoom and mouse parallax on the history images
  - A slight vignette over each history image (tokens only)
  - Each image zoomed slightly inside its frame
  - A slight mouse-movement parallax on all three images (fine pointers only, transform only), off under reduced motion, removed on cleanup
  - Update tests; verify with lint, typecheck, tests, and screenshots

- [ ] 6. Verify and ship
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:pwa`, and
    `npm run perf:report`; confirm the initial bundle stays under 150 KB gzipped and regenerate
    `docs/performance.md`
  - **If `public/media/samuel-morse.jpg` is missing, STOP and report it** — do not commit without
    the portrait or its confirmed licence entry
  - Otherwise stage the changed files **by name** (`scroll-reveal.ts`, `scroll-reveal.css`,
    `landing.ts`, `landing.test.ts`, `scroll-reveal.test.ts`, `shell.css`, `precache.ts`,
    `sw.test.ts`, `THIRD_PARTY_NOTICES.md`, `public/media/samuel-morse.jpg`, the docs, README). Never
    `git add public/sequence/` (its 300 locally modified frames await a user decision)
  - Commit with `git commit -F` using a message file containing
    `Morse history section with scroll-revealed text` (no leading space, no phase numbers), then
    push to `main`
  - _Requirements: 8.4, 8.5, 8.6_

## Notes

- No optional tasks; every task is required.
- The portrait file is user-supplied and may be absent; tests must not depend on it on disk
  (except the size check, which skips when absent). Task 6 stops before committing if it is missing.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "3"] },
    { "id": 2, "tasks": ["4"] },
    { "id": 3, "tasks": ["5"] },
    { "id": 4, "tasks": ["7"] },
    { "id": 5, "tasks": ["8"] },
    { "id": 6, "tasks": ["9"] },
    { "id": 7, "tasks": ["10"] },
    { "id": 8, "tasks": ["11"] },
    { "id": 9, "tasks": ["12"] },
    { "id": 10, "tasks": ["6"] }
  ]
}
```
