# Implementation Plan: Unified Site Chrome

## Overview

CSS-only change in `src/ui/styles/shell.css` (TypeScript 7 / Vitest 5 stylesheet assertions for
tests), plus a steering-doc update. The header floats transparently on every route, inner-route
views clear it with a `--header-height` token, the inner-route header row follows the 72rem
`.view` column, and `.view h1, .view h2` adopt Home's sans-serif heading style while the
Monospace_Elements keep `--font-display`. No `index.html`, `base.css`, or TypeScript logic
changes. Tests read raw CSS through the existing `css()` / `ruleBody()` helpers in
`src/ui/a11y-styles.test.ts`.

## Tasks

- [x] 1. Float the header on every route and fix the grid
  - [x] 1.1 Move the floating header treatment into the base rules in `shell.css`
    - Add `--header-height: calc(var(--target-min) + var(--space-2) + max(var(--space-1), env(safe-area-inset-top)))` to the `:root` block next to `--page-edge` (D4)
    - `.app`: add `position: relative`, change `grid-template-rows` from `auto 1fr` to `1fr`, keep `min-height: 100dvh` (D2)
    - Base `.site-header`: `position: absolute; top: 0; right: 0; left: 0; z-index: 50; background: transparent; border-bottom: none;` keep `padding-top: max(var(--space-1), env(safe-area-inset-top))` and `transition: var(--transition-interactive)` (D1); confirm the z-index stays below the open `.sm-root` panel, matching the order Home uses today
    - Make sure `main.app-main` still sits in the single grid track and fills the height (no empty row)
    - Apply `text-shadow: var(--hero-text-shadow)` to `.brand` and `.sm-toggle` without a `data-route` guard (D7)
    - `.app[data-menu="open"] .site-header`: keep transparent with no border
    - Keep `.app[data-route="landing"] .site-header` as an explicit block with the same values (absolute, transparent, no border)
    - Replace the comment "Every other screen keeps the solid header" with a comment saying the header floats transparently on every route
    - Use only tokens from `tokens.css` for any colour or shadow added
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 4.1, 4.4, 6.4_

  - [x] 1.2 Revise the stale solid-header test in `src/ui/a11y-styles.test.ts`
    - Rewrite `floats a transparent header over the hero on Home only`: drop the assertion that base `.site-header` has `background-color: var(--color-bg-surface)`, keep the landing-block checks (absolute, transparent, `border-bottom: none`), and rename it to describe the new behaviour (for example "floats a transparent header on Home, matching every other route")
    - Leave `puts the brand and the hero copy on the same left edge, with the header edge to edge` unchanged; it reads the base `.site-header__inner`, which stays edge to edge
    - _Requirements: 1.1, 3.4, 6.6_

  - [x] 1.3 Add stylesheet assertions for the floating header on all routes in `a11y-styles.test.ts`
    - New `describe('site chrome on every route', …)` block
    - Base `.site-header` has `position: absolute`, `background: transparent`, `border-bottom: none`, and no `--color-bg-surface` background
    - Base `.site-header` keeps `padding-top: max(var(--space-1), env(safe-area-inset-top))`; `.site-header__inner` keeps `min-height: calc(var(--target-min) + var(--space-2))`
    - `.app[data-menu="open"] .site-header` stays transparent with no border
    - `.app` has `position: relative` and `grid-template-rows: 1fr` and keeps `min-height: 100dvh`
    - `.brand` and `.sm-toggle` carry `text-shadow: var(--hero-text-shadow)` in an unscoped rule (look in `shell.css` and `staggered-menu.css` as needed)
    - `shell.css` no longer contains "keeps the solid header"
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 4.1_

- [x] 2. Clear the header and align the inner-route header column
  - [x] 2.1 Update `.view` padding and add the inner-route header column in `shell.css`
    - Base `.view`: `padding-top: calc(var(--header-height) + var(--space-3))`, other sides unchanged
    - Leave `.view--landing` padding unchanged (top 0) and confirm its selector still outranks the new `.view` top padding
    - New `.app:not([data-route="landing"]) .site-header__inner`: `max-width: 72rem; margin: 0 auto;` side padding `max(var(--space-2), env(safe-area-inset-left|right))`, matching `.view`
    - In `@media (min-width: 600px)`, bump that rule's side padding to `max(var(--space-3), env(safe-area-inset-*))`, matching `.view` at `sm`
    - Leave the base `.site-header__inner` edge to edge with `--page-edge` padding
    - Leave `.keys-dock` unchanged
    - _Requirements: 2.1, 2.3, 2.4, 3.1, 3.4_

  - [x] 2.2 Add stylesheet assertions for header clearance and the inner-route header column
    - `--header-height` expands to `var(--target-min) + var(--space-2)` plus `max(var(--space-1), env(safe-area-inset-top))`
    - `.view` top padding references `var(--header-height)` and adds `var(--space-3)`; `.view--landing` top padding stays 0
    - `.app:not([data-route="landing"]) .site-header__inner` has `max-width: 72rem`, `margin: 0 auto`, and the same side padding as `.view` at the base and the 600px breakpoint
    - Base `.site-header__inner` still has `max-width: none`
    - `.keys-dock` stays `position: sticky; bottom: 0` with `env(safe-area-inset-bottom)` padding
    - _Requirements: 2.1, 2.3, 2.4, 3.1, 3.4_

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Sans-serif view headings
  - [x] 4.1 Add the Page_Heading_Style rule in `shell.css`
    - New `.view h1, .view h2 { font-family: var(--font-body); font-weight: var(--font-weight-semibold); letter-spacing: -0.03em; }`, with no font-size override (D3)
    - Do not change the `h1`–`h4` rule in `base.css`
    - Keep `.view h1:focus-visible` unchanged
    - _Requirements: 5.1, 5.3, 5.4_

  - [x] 4.2 Add stylesheet assertions for view heading typography
    - `.view h1, .view h2` rule has `font-family: var(--font-body)`, `font-weight: var(--font-weight-semibold)`, and `letter-spacing: -0.03em`, with no `font-size`
    - `.view h1:focus-visible` still sets `outline-color: var(--color-focus-ring)` (the existing focus test keeps passing)
    - _Requirements: 5.1, 5.3, 5.4_

  - [ ]* 4.3 Write property test for the monospace exceptions
    - **Property 1: Monospace elements keep the display typeface after headings turn sans-serif**
    - Over the full Monospace_Elements set (`.eyebrow`, `.brand`, `.calibrate__glyph`, `.calibrate__entered-value`, `.empty-state__mark`, `.prior-art__meta`, `.honesty-note__icon`, `.key-placeholder`, and the decoded-text and Morse-preview selectors already using `--font-display`), assert each rule still sets `font-family: var(--font-display)` and that no selector in the set is a `.view h1` or `.view h2`
    - Express it once over the whole set (`it.each`); if fast-check is used, seed it and report the seed (Law 5)
    - **Validates: Requirements 5.1, 5.2**

  - [ ]* 4.4 Write property test for header legibility contrast
    - **Property 2: Header legibility tokens meet the contrast floors on inner routes**
    - Read `--color-text-primary` and `--color-bg-base` from `tokens.css` and assert at least 4.5:1 for brand and toggle text and at least 3:1 for the white `currentcolor` toggle icon and border; reuse the contrast helper in `src/ui/styles/tokens.test.ts` if one exists
    - **Validates: Requirements 4.2, 4.3**

- [x] 5. Update documentation in code and steering
  - [x] 5.1 Update `.kiro/steering/structure.md`
    - In the Routing or Design notes section, state that the header floats transparently on every route, that inner-route `.view` top padding clears `--header-height`, and that `.site-header__inner` follows the 72rem `.view` column on inner routes and `--page-edge` on Home
    - State that view `h1` and `h2` use the Home sans-serif heading style (`--font-body`, semibold, -0.03em) and that `--font-display` stays for eyebrows, the brand, Morse glyphs, decoded text, and code-like values
    - Note the narrow reading columns on Transmit, Receive, and Calibrate (D6): the header aligns to the `.view` column, so their `h1` sits indented inside it at wide widths
    - _Requirements: 7.1, 7.2_

  - [x] 5.2 Review the comments in `shell.css`
    - Make sure the comments above the header, `.view`, inner-route header column, and heading rules describe the built behaviour (header floats on every route, `--header-height` clearance, column alignment, monospace exceptions) and that nothing still says the header is solid on inner routes
    - _Requirements: 1.6_

- [x] 6. Final checkpoint - Run the full toolchain
  - Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run verify:pwa`; every command must exit 0
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 6.6, 6.7_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Rendered-geometry criteria (2.2, 3.2, 3.3, 6.1, 6.2, 6.3, 6.5) depend on browser layout and are not automated here. The padding and column assertions in 2.2 back them, and they are checked by hand at 360, 600, 900, and 1200px. Flush brand-to-`h1` alignment holds on Talk, Settings, and About; Transmit, Receive, and Calibrate keep their centred narrow reading columns (design D6, reviewer decision point).
- `ruleBody()` in `a11y-styles.test.ts` returns the first rule whose selector list contains the exact selector. Give new rules distinct selectors, or add a helper that reads a rule inside the 600px media query, so assertions do not pick up the wrong block.
- Tasks 1.1, 2.1, 4.1, and 5.2 all edit `shell.css`, and tasks 1.2, 1.3, 2.2, 4.2, 4.3, and 4.4 all edit `a11y-styles.test.ts`, so the dependency graph puts them in separate waves.
- Commit messages must not mention phase numbers (for example "Float the site header on every route").

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.2"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4.1"] },
    { "id": 6, "tasks": ["4.2", "5.1"] },
    { "id": 7, "tasks": ["4.3", "5.2"] },
    { "id": 8, "tasks": ["4.4"] },
    { "id": 9, "tasks": ["6"] }
  ]
}
```
