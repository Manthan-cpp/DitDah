# Requirements Document

## Introduction

Home (`#/`) shows a transparent header that floats over the hero, with a sans-serif page title.
Every other screen (Calibrate, Transmit, Receive, Talk, Settings, About) still shows a solid
header with a bottom border and monospace page headings, so the site reads as two different
designs. This feature makes the header and page headings consistent across all screens:

- The header floats transparently on every route, as it does on Home.
- View content on inner routes starts below the floating header.
- On inner routes the header's inner row lines up with the centred `.view` column, so the DitDah
  brand starts at the content's left edge. Home keeps its edge-to-edge header.
- View `h1` and `h2` headings use Home's sans-serif heading style. Monospace stays for Morse
  glyphs, eyebrows, and code-like values.

Out of scope: a shared backdrop on inner routes, button restyling outside the header, and a
footer. No new dependencies; vanilla CSS and TypeScript only.

Current code this feature touches: header markup in `index.html`
(`header.site-header > .site-header__inner > a.brand + button.sm-toggle#menu-toggle`, then
`.sm-root#site-menu` and `main.app-main#main`); `src/ui/styles/shell.css` (`.app` grid with
`grid-template-rows: auto 1fr`, `.site-header`, `.app[data-menu="open"] .site-header`,
`.site-header__inner`, the Home-only `.app[data-route="landing"] .site-header` block and its
comment "Every other screen keeps the solid header", `.view` padding); `src/ui/styles/base.css`
(`h1`–`h4` use `--font-display`); `.app[data-route]` is set by `src/ui/shell/shell.ts`.

## Glossary

- **Site_Header**: The `header.site-header` element in `index.html`, holding `.site-header__inner`
  with the `a.brand` link and the `button.sm-toggle#menu-toggle` menu toggle.
- **Header_Inner_Row**: The `.site-header__inner` element inside the Site_Header.
- **Header_Height**: The Site_Header's rendered block size: the Header_Inner_Row's
  `min-height: calc(var(--target-min) + var(--space-2))` plus the Site_Header's
  `padding-top: max(var(--space-1), env(safe-area-inset-top))`.
- **Floating_Header_Style**: Site_Header styling with `position: absolute` at the top of `.app`,
  a transparent background, no border, and `text-shadow: var(--hero-text-shadow)` on the brand
  and the menu toggle, as currently used on Home.
- **Shell_Stylesheet**: `src/ui/styles/shell.css`.
- **Base_Stylesheet**: `src/ui/styles/base.css`.
- **Landing_Route**: The Home route `#/`, where `.app` carries `data-route="landing"`.
- **Inner_Route**: Any route other than the Landing_Route: `#/calibrate`, `#/transmit`,
  `#/receive`, `#/talk`, `#/settings`, `#/about`, identified by the `data-route` value that
  `src/ui/shell/shell.ts` sets on `.app`.
- **View_Column**: The `.view` box: `max-width: 72rem`, `margin: 0 auto`, side padding
  `max(var(--space-2), env(safe-area-inset-*))` below 600px and
  `max(var(--space-3), env(safe-area-inset-*))` from 600px.
- **Page_Edge**: The edge-to-edge horizontal padding `--page-edge-left` / `--page-edge-right`
  used by the Header_Inner_Row and the Home hero copy.
- **Page_Heading_Style**: Home's heading typography: `font-family: var(--font-body)`,
  `font-weight: var(--font-weight-semibold)`, `letter-spacing` of -0.03em.
- **Monospace_Elements**: Elements that keep `font-family: var(--font-display)`: `.eyebrow`,
  `.brand`, `.calibrate__glyph`, `.calibrate__entered-value`, `.empty-state__mark`,
  `.prior-art__meta`, `.honesty-note__icon`, `.key-placeholder`, plus decoded text, Morse
  previews, and other Morse or code-like values already styled with `--font-display`.
- **Keys_Dock**: The `.keys-dock` region on Transmit and Talk (`position: sticky; bottom: 0`)
  holding the Dot and Dash keys in the thumb zone.
- **Staggered_Menu**: The `.sm-root#site-menu` slide-in menu opened by the menu toggle.
- **Steering_Structure_Doc**: `.kiro/steering/structure.md`.
- **A11y_Test_Suites**: `src/ui/a11y.test.ts`, `src/ui/a11y-styles.test.ts`, and
  `src/ui/styles/tokens.test.ts`.

## Requirements

### Requirement 1: Floating header on every route

**User Story:** As a user moving between screens, I want the header to look the same on every
page as it does on Home, so that the site feels like one product.

#### Acceptance Criteria

1. THE Shell_Stylesheet SHALL apply the Floating_Header_Style to the Site_Header on the
   Landing_Route and on every Inner_Route.
2. THE Shell_Stylesheet SHALL keep the Site_Header's `padding-top` at
   `max(var(--space-1), env(safe-area-inset-top))` and the Header_Inner_Row's `min-height` at
   `calc(var(--target-min) + var(--space-2))` on every route.
3. WHILE the Staggered_Menu is open, THE Site_Header SHALL remain transparent with no border on
   every route.
4. THE Site_Header SHALL stack above view content and below the open Staggered_Menu panel in the
   same order the Landing_Route uses today.
5. WHEN the Site_Header is taken out of flow on an Inner_Route, THE Shell_Stylesheet SHALL keep
   `.app-main` filling the remaining viewport height so that `.app` keeps `min-height: 100dvh`
   with no empty grid row above the main area.
6. THE Shell_Stylesheet SHALL replace the comment "Every other screen keeps the solid header" with
   a comment stating that the header floats transparently on every route.

### Requirement 2: Content clears the floating header

**User Story:** As a user on an inner page, I want the page heading and content to start below
the header, so that the brand and menu toggle never cover them.

#### Acceptance Criteria

1. WHILE an Inner_Route is shown, THE Shell_Stylesheet SHALL set the View_Column's top padding to
   at least the Header_Height plus `var(--space-3)`.
2. WHILE an Inner_Route is shown at its initial scroll position, THE view's `h1` SHALL render with
   its top edge below the bottom edge of the Site_Header at viewport widths of 360px, 600px,
   900px, and 1200px.
3. WHILE the Landing_Route is shown, THE Shell_Stylesheet SHALL keep the `.view--landing` padding
   unchanged so that the hero still runs to the top edge.
4. WHILE Transmit or Talk is shown, THE Keys_Dock SHALL remain sticky at the bottom of the
   viewport with its existing safe-area bottom padding.

### Requirement 3: Header alignment with the content column

**User Story:** As a user on an inner page, I want the DitDah brand to line up with the page
content's left edge, so that the layout reads as one aligned column.

#### Acceptance Criteria

1. WHILE an Inner_Route is shown, THE Header_Inner_Row SHALL use the View_Column's `max-width`
   of 72rem, `margin: 0 auto`, and the View_Column's side padding at each breakpoint.
2. WHILE an Inner_Route is shown, THE brand's left edge SHALL match the left edge of the view's
   `h1` within 1px at viewport widths of 360px, 600px, 900px, and 1200px.
3. WHILE an Inner_Route is shown, THE menu toggle's right edge SHALL match the right edge of the
   View_Column's content box within 1px.
4. WHILE the Landing_Route is shown, THE Header_Inner_Row SHALL keep its full-width layout with
   Page_Edge padding.

### Requirement 4: Header legibility over scrolling content

**User Story:** As a low-vision user, I want the brand and menu toggle to stay readable when page
content scrolls under the transparent header, so that I can always find the menu.

#### Acceptance Criteria

1. THE Shell_Stylesheet SHALL apply `text-shadow: var(--hero-text-shadow)` to the brand and the
   menu toggle on every route.
2. THE brand text and menu toggle label SHALL meet a contrast ratio of at least 4.5:1 against the
   page background colour behind the Site_Header on Inner_Routes, measured from token values.
3. THE menu toggle's non-text indicators (icon and border) SHALL meet a contrast ratio of at least
   3:1 against the page background colour behind the Site_Header on Inner_Routes.
4. THE Shell_Stylesheet SHALL use design tokens from `src/ui/styles/tokens.css` for every colour
   and shadow value this feature adds.

### Requirement 5: Sans-serif page headings

**User Story:** As a user, I want page headings on every screen to use the same typeface as Home,
so that the site's typography is consistent.

#### Acceptance Criteria

1. THE Base_Stylesheet or Shell_Stylesheet SHALL apply the Page_Heading_Style to `h1` and `h2`
   elements inside every view on every Inner_Route.
2. THE Monospace_Elements SHALL keep `font-family: var(--font-display)` after the
   Page_Heading_Style is applied.
3. WHEN a view `h1` receives keyboard focus after a route change, THE view `h1` SHALL show the
   visible `--color-focus-ring` outline defined by `.view h1:focus-visible`.
4. THE view `h1` and `h2` headings SHALL render at a font size of at least 16px.

### Requirement 6: Accessibility preserved

**User Story:** As a user who relies on keyboard, switch, or screen reader access, I want the
header change to keep every accessibility guarantee, so that nothing I depend on regresses.

#### Acceptance Criteria

1. THE brand link and the menu toggle SHALL keep a rendered size of at least 48×48 px on every
   route.
2. WHEN the brand link or the menu toggle receives keyboard focus, THE focused element SHALL show
   a visible focus ring on every route.
3. WHEN the skip link is activated, THE shell SHALL move focus to the current view's `h1`, and the
   `h1` SHALL be visible below the Site_Header.
4. WHERE reduced motion is in effect (`prefers-reduced-motion: reduce` or
   `<html data-motion="reduce">`), THE Site_Header SHALL use only the existing token-based
   transitions, with no translate or scale motion.
5. THE Site_Header SHALL keep the `header` landmark, and the Staggered_Menu SHALL keep the `nav`
   landmark, with tab order brand, then menu toggle, then main content.
6. WHEN `npm test` runs, THE A11y_Test_Suites SHALL pass.
7. WHEN `npm run lint` and `npm run typecheck` run, THE commands SHALL exit with status 0.

### Requirement 7: Documentation

**User Story:** As a judge or contributor reading `.kiro/`, I want the steering docs to describe
the header as built, so that the docs match the real system.

#### Acceptance Criteria

1. THE Steering_Structure_Doc SHALL state that the Site_Header floats transparently on every
   route, that inner-route content is padded to clear the Header_Height, and that the
   Header_Inner_Row follows the View_Column on Inner_Routes and the Page_Edge on the
   Landing_Route.
2. THE Steering_Structure_Doc SHALL state that view `h1` and `h2` headings use the
   Page_Heading_Style and that `--font-display` is kept for the Monospace_Elements.
