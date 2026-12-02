# Design Document

## Overview

Today the app shell renders two header designs. On Home (`data-route="landing"`) the header is
pulled out of flow and floats transparently over the hero; on every other route it is a solid bar
with a bottom border and a surface background. View page headings use the monospace display stack
everywhere. This feature unifies the chrome so the header floats transparently on **every** route,
inner-route content clears the floating header and lines its column up with the brand, and view
`h1`/`h2` headings adopt Home's sans-serif heading style while Morse and code-like glyphs stay
monospace.

The change is CSS-only plus a steering-doc edit and test revisions. No markup change to
`index.html`, no TypeScript logic change, no new dependencies, no framework. The relevant
`data-route` attribute is already set on `.app` by `src/ui/shell/shell.ts`; the stylesheet keys
off it.

### Scope

- **In:** `src/ui/styles/shell.css` (header float, grid, inner-route column, view top padding,
  view-heading typography), one new token for the header height, revisions to the two
  stylesheet-assertion tests that encode the old solid-header behaviour, and
  `.kiro/steering/structure.md`.
- **Out:** `index.html` markup, `src/ui/styles/base.css` heading rule (see decision D3), a shared
  backdrop on inner routes, button restyling, a footer, new dependencies.

## Architecture

The shell's layout is a single `.app` grid holding the floating `header.site-header`, the
fixed-position `.sm-root` menu overlay, and `main.app-main` (which stacks all views in one grid
cell). The dependency direction is unchanged: this is `ui` CSS only.

```
.app  (position: relative; grid; min-height: 100dvh)
├── header.site-header        position: absolute, floats over main on EVERY route
│   └── .site-header__inner    landing: edge-to-edge (--page-edge); inner routes: .view column
├── .sm-root#site-menu         position: fixed overlay (unchanged)
└── main.app-main              spans the whole grid; views stack in one cell
    └── .view                  inner routes: padding-top clears the header; landing: padding 0
```

### Key design decisions

**D1 — Float the header in the base rule, not per route.** The floating treatment
(`position: absolute`, transparent background, no border, brand/toggle `text-shadow`) moves from
the `.app[data-route="landing"]` block into the base `.site-header` / `.brand` / `.sm-toggle`
rules so it applies to all routes with no `data-route` guard. The existing landing-scoped block is
reduced to a comment (its declarations are now the default) or kept as a harmless no-op that
repeats the same values; we keep it as an explicit, same-valued block so the existing
landing-only test can be revised minimally rather than deleted. (Satisfies R1.1, R1.6, R4.1.)

**D2 — Take the header out of the grid flow without an empty row.** With the header
`position: absolute`, the `.app` grid would auto-place `main.app-main` into the first `auto` track
and leave `1fr` empty, collapsing `main`'s height. Fix: `.app { position: relative; }`, and let
`main.app-main` occupy the full height. Chosen implementation: `grid-template-rows: 1fr` on `.app`
(single track) so `main` fills `100dvh`; `min-height: 100dvh` stays. This keeps the sticky
`.keys-dock` anchored to the viewport bottom on Transmit and Talk. (Satisfies R1.5, R2.4.)

**D3 — Scope the sans-serif heading change to `.view h1, .view h2`, not the base `h1`–`h4`
rule.** `base.css` sets `font-family: var(--font-display)` on `h1`–`h4`. Changing that base rule
would also restyle `h3`/`h4` used for cards and Morse-ish labels (`.card__title`,
`.morse-preview__title`, `.sm-more-title`, calibrate step `h2`/`h3`) and risk regressing the
Monospace elements. Instead we add one rule, `.view h1, .view h2 { … }`, in `shell.css`. Its
specificity (0,1,1) beats the element rule (0,0,1), so view page/section headings become
sans-serif; the Monospace elements are class-selected and none of them are a `.view h1`/`.view h2`,
so they keep `--font-display` by construction. `h3`/`h4` are untouched by this rule. (Satisfies
R5.1, R5.2; see Property 1.)

**D4 — Define a `--header-height` token for the clearance padding.** Per the glossary,
`Header_Height = .site-header__inner min-height + .site-header padding-top`
`= calc(var(--target-min) + var(--space-2)) + max(var(--space-1), env(safe-area-inset-top))`.
We add `--header-height` to the `:root` block in `shell.css` (next to `--page-edge`) and set the
inner-route `.view` top padding to `calc(var(--header-height) + var(--space-3))`. Because the
inner `min-height` and the header `padding-top` are the same on every breakpoint (the `sm`
`.site-header__inner { padding-top: 0 }` only removes the *extra* inner padding, not the header's
own `padding-top`), one token value is correct at 360/600/900/1200px. (Satisfies R2.1.)

**D5 — Header inner column: edge-to-edge on landing, `.view` column on inner routes.** The base
`.site-header__inner` keeps its current edge-to-edge layout (`max-width: none`, `--page-edge`
padding) so Home is unchanged. An inner-route-scoped rule,
`.app:not([data-route="landing"]) .site-header__inner`, sets `max-width: 72rem`, `margin: 0 auto`,
and the same side padding `.view` uses at each breakpoint
(`max(var(--space-2|3), env(safe-area-inset-*))`). This puts the brand at the `.view` column's
left edge and the toggle at its right edge. (Satisfies R3.1, R3.4.)

**D6 — Alignment holds at the `.view` column edge; narrower reading columns are a documented
deviation.** Requirement 3.2/3.3 ask the brand/toggle to line up with the view `h1` and the
content box within 1px. This holds exactly for routes whose `h1` sits directly at the `.view`
column edge: **Talk** (`.talk` is full-width inside `.view`), **Settings**, and **About**. It does
**not** hold on **Transmit**/**Receive** (`.convo`, `max-width: 48rem; margin: 0 auto`) or
**Calibrate** (`.calibrate`, `max-width: 40rem; margin: 0 auto`): those intentionally center a
narrower *reading* column, so at ≥900px their `h1` indents inside the 72rem header column.

We keep the centered reading columns (narrow measure is a deliberate legibility choice for the
primary audience) and align the header to the `.view` column. The brand still sits at the outer
content column's left edge on every inner route; on the three narrow-column routes the section
heading reads as indented within that column rather than flush to the brand. This is the chosen
trade-off: changing `.convo`/`.calibrate` to flush-left would leave a large right-hand gap on wide
screens and fight the existing layout. Rendered-geometry criteria 3.2/3.3 are therefore verified
on the direct-`.view`-child routes (Talk/Settings/About); the deviation on the reading-column
routes is recorded here and in the review notes rather than worked around.

> **Reviewer decision point:** if flush brand-to-`h1` alignment on Transmit/Receive/Calibrate is
> required, the follow-up is to left-align those inner columns (`margin-inline: 0`) or widen them
> to 72rem — both change the reading layout and are out of this feature's CSS-only scope.

**D7 — Legibility over scrolling content comes from tokens already proven.** The brand/toggle keep
`text-shadow: var(--hero-text-shadow)` on every route (moved to base per D1). On inner routes the
background behind the transparent header is the document background `--color-bg-base` (`#141218`);
the brand/toggle text is `--color-text-primary` (`#ffffff`) and the toggle icon uses `currentcolor`
(white). White on `#141218` is already proven ≥4.5:1 (body) and ≥3:1 (non-text) by
`tokens.test.ts`. No new colour is introduced; every value this feature adds is a token. (Satisfies
R4.1–R4.4.)

## Components and Interfaces

This feature has no runtime interfaces. The "components" are CSS rule groups in `shell.css` and
their contract with the markup/attributes that already exist.

### `shell.css` rule groups (changed/added)

| Rule / selector | Change | Requirement |
| --- | --- | --- |
| `:root` | Add `--header-height: calc(var(--target-min) + var(--space-2) + max(var(--space-1), env(safe-area-inset-top)))` | R2.1 |
| `.app` | `position: relative;` `grid-template-rows: 1fr;` (keep `min-height: 100dvh`) | R1.5 |
| `.site-header` | Float by default: `position: absolute; top/right/left: 0; z-index: 50; background: transparent; border-bottom: none;` keep `padding-top: max(var(--space-1), env(safe-area-inset-top))` and `transition: var(--transition-interactive)` | R1.1, R1.2, R1.4, R6.4 |
| `.brand`, `.sm-toggle` text-shadow | Apply `text-shadow: var(--hero-text-shadow)` unscoped (base), not only on landing | R4.1 |
| `.app[data-menu="open"] .site-header` | Keep transparent, no border (already the open-state values; now consistent with the transparent base) | R1.3 |
| `.app[data-route="landing"] .site-header` | Keep as an explicit same-valued block (absolute/transparent/no border) so Home is visibly unchanged and the landing-scoped test can be kept/trimmed | R1.1, R3.4 |
| Comment block above the landing header | Replace "Every other screen keeps the solid header" with a comment stating the header floats transparently on every route | R1.6 |
| `.site-header__inner` (base) | Unchanged: `max-width: none`, `--page-edge` padding (landing edge-to-edge) | R3.4 |
| `.app:not([data-route="landing"]) .site-header__inner` (new) | `max-width: 72rem; margin: 0 auto;` side padding matching `.view` at base and at the `sm` query | R3.1 |
| `.view` (base) | `padding-top: calc(var(--header-height) + var(--space-3))` (other sides unchanged) | R2.1 |
| `.view--landing` | Unchanged: `padding: 0 0 calc(var(--space-6) + env(safe-area-inset-bottom))` (top stays 0) | R2.3 |
| `.view h1, .view h2` (new) | `font-family: var(--font-body); font-weight: var(--font-weight-semibold); letter-spacing: -0.03em;` (no font-size override) | R5.1, R5.4 |
| `.view h1:focus-visible` | Unchanged | R5.3 |
| `.keys-dock` | Unchanged (sticky bottom + safe-area) | R2.4 |
| `@media (min-width: 600px)` | Add the inner-route `.site-header__inner` side-padding bump to match `.view` at `sm` | R3.1 |

### Attribute contract (already provided by `shell.ts`)

- `.app[data-route="{routeId}"]` — `landing` selects the edge-to-edge header column and the
  `.view--landing` padding; any other value selects the 72rem inner-route column. No code change.
- `.app[data-menu="open"]` — menu overlay state; the header stays transparent in both states now.

## Data Models

None. No state, storage, or serialization is involved.

## Error Handling

Not applicable at runtime. The only failure modes are build/test-time:

- **Stale assertions:** `a11y-styles.test.ts` currently asserts the *old* behaviour — that the base
  `.site-header` keeps `background-color: var(--color-bg-surface)` and that floating is Home-only
  (`floats a transparent header over the hero on Home only`). These assertions contradict R1 and
  **must be revised** to assert the new base-floating behaviour (transparent, no solid surface on
  inner routes) while keeping the landing-specific block valid. The `puts the brand and the hero
  copy on the same left edge` test reads the **base** `.site-header__inner` (still `max-width:none`,
  `--page-edge`), so it stays green unchanged.
- **Grid regression:** if D2 is implemented as `position: absolute` without adjusting the grid
  rows, `app-main` collapses. The `.app { grid-template-rows: 1fr }` change prevents the empty row;
  an optional happy-dom computed-height check guards it.
- **Specificity regression:** if the heading rule were put on the base `h1`–`h4` (not scoped per
  D3), Monospace elements could flip to sans. Property 1 guards this.

## Testing Strategy

Tests are stylesheet assertions in the existing Vitest suites (Node env, `*.test.ts` beside code),
reading the raw CSS via `?raw` as `a11y-styles.test.ts` already does. No new dependencies.

**Keep green (revise where they encode old behaviour):** `src/ui/a11y.test.ts`,
`src/ui/a11y-styles.test.ts`, `src/ui/styles/tokens.test.ts`.

**Add (useful stylesheet assertions) in `a11y-styles.test.ts`:**

- Base `.site-header` floats: `position: absolute`, transparent background, no border; brand/toggle
  carry `text-shadow: var(--hero-text-shadow)` (R1.1, R1.2, R4.1).
- Inner-route `.site-header__inner` uses `max-width: 72rem`, `margin: 0 auto`, and the `.view` side
  padding; base `.site-header__inner` stays edge-to-edge (R3.1, R3.4).
- `.view` top padding references `--header-height` and adds `--space-3`; `.view--landing` top stays
  0 (R2.1, R2.3).
- `--header-height` token expands to the inner min-height plus the header padding-top (R2.1).
- `.view h1, .view h2` carry the Page_Heading_Style; no sub-16px font-size (R5.1, R5.4).
- `.keys-dock` still sticky at `bottom: 0` with `env(safe-area-inset-bottom)` padding (R2.4).
- Property 1 below: every Monospace_Element keeps `font-family: var(--font-display)`.

**Rendered-geometry criteria (R2.2, R3.2, R3.3):** owned by the browser layout engine; not
property tests. Verified by the padding/column stylesheet guarantees above and by manual/visual
inspection at the four widths, with the D6 deviation documented for the narrow-column routes.

**Toolchain gates:** `npm test`, `npm run lint`, `npm run typecheck` exit 0 (R6.6, R6.7).

Unit vs property balance: this feature is declarative CSS, so the suite is overwhelmingly
example-based stylesheet assertions (the right tool for static style facts). Exactly one universal
property applies — the Monospace invariant — and it is expressed once over the full element set
rather than split per element.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a
system — a formal statement about what the system should do. Properties bridge human-readable
specifications and machine-verifiable correctness guarantees.*

### Property 1: Monospace elements keep the display typeface after headings turn sans-serif

*For all* elements in the Monospace_Elements set (`.eyebrow`, `.brand`, `.calibrate__glyph`,
`.calibrate__entered-value`, `.empty-state__mark`, `.prior-art__meta`, `.honesty-note__icon`,
`.key-placeholder`, and the decoded-text / Morse-preview / code-like elements already set to
`--font-display`), the element's resolved `font-family` is `var(--font-display)` after the
`.view h1, .view h2` Page_Heading_Style rule is added; and no Monospace_Element is itself a
`.view h1` or `.view h2`, so the heading rule never matches it.

**Validates: Requirements 5.1, 5.2**

### Property 2: Header legibility tokens meet the contrast floors on inner routes

*For any* inner route, the brand/toggle text colour (`--color-text-primary`) measured against the
page background behind the header (`--color-bg-base`) has a contrast ratio of at least 4.5:1, and
the toggle's non-text indicator colour (white `currentcolor`) against the same background has a
contrast ratio of at least 3:1.

**Validates: Requirements 4.2, 4.3**
