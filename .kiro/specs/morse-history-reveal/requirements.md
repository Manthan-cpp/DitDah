# Requirements Document

## Introduction

Home gets a new section directly below the hero and above the existing ScrollExpand
("Build to scale") section. The section fills one screen and has two columns: on the left, a
short passage on the history of Morse code that reveals word by word as the user scrolls; on the
right, a portrait of Samuel Morse. It sets up the Resurrection theme: Morse is retired technology,
and DitDah brings it back.

The reveal is a port of the React Bits `<ScrollReveal />` component (TypeScript + CSS variant,
GSAP + ScrollTrigger) to a plain DOM module, in the same style as the earlier ScrollExpand,
StaggeredMenu, and AeroShards ports: `mountScrollReveal(container, options) => cleanup`, with the
upstream behaviour kept and the changes listed in the file header.

Open item: the portrait (`public/media/samuel-morse.jpg`) is being saved by the user and is not in
the repository yet. It appears to be a public-domain 19th-century engraving, but its source and
licence have not been confirmed. They must be confirmed and recorded before release
(Requirement 7).

## Glossary

- **Scroll_Reveal**: the ported component in `src/ui/components/scroll-reveal.ts` and
  `src/ui/components/scroll-reveal.css`.
- **Reveal_Options**: the options object passed to Scroll_Reveal: `mode` ('scrub' | 'enter'),
  `splitBy` ('words' | 'chars' | 'lines'), `effect` ('fade' | 'rise' | 'flip' | 'scale'),
  `stagger`, `duration`, `smoothing`, `enableBlur`, `blurStrength`, `baseOpacity`,
  `baseRotation`, `baseOffset`, `highlightColor`, `rotationEnd`, `wordAnimationEnd`,
  `scrollContainer` (default: the window), `containerClassName`, and `textClassName`. Option
  defaults match upstream.
- **Piece**: one split unit of the text (a word, character, or line, per `splitBy`), wrapped in
  its own element.
- **Piece_Paint**: the per-Piece styles Scroll_Reveal sets from progress: opacity, transform,
  blur filter, and highlight colour mixed with `color-mix()`.
- **Heading_Element**: the element that holds the split text and carries the accessible name.
- **Reduced_Motion**: true when `prefers-reduced-motion: reduce` matches or
  `<html data-motion="reduce">` is set, as reported by the shared check in
  `src/ui/motion/reduced.ts`.
- **History_Section**: the new Home section that holds Scroll_Reveal and the Portrait.
- **Portrait**: the image `public/media/samuel-morse.jpg`.
- **Landing_View**: the Home view in `src/ui/views/landing.ts`.
- **Viewport_Height**: the small-viewport height (`100svh`, with `100vh` as the fallback where
  `svh` is unsupported).
- **Initial_Bundle**: the gzipped production JavaScript and CSS loaded on first page load,
  excluding the language model weights, icons, and on-demand chunks.

## Requirements

### Requirement 1: Port ScrollReveal with its upstream behaviour

**User Story:** As a maintainer, I want ScrollReveal ported to plain TypeScript with the upstream
behaviour unchanged, so that the effect matches React Bits without adding a UI framework.

#### Acceptance Criteria

1. THE Scroll_Reveal SHALL accept every option listed in Reveal_Options and SHALL use the upstream
   default for each option the caller omits.
2. WHEN Scroll_Reveal mounts, THE Scroll_Reveal SHALL split the text into Pieces by words,
   characters, or lines according to `splitBy`, and SHALL set each Piece's text with
   `textContent`.
3. FOR ALL input texts and `splitBy` values, THE Scroll_Reveal SHALL produce Pieces whose
   concatenated text, with the separating whitespace restored, equals the input text
   (round-trip property).
4. WHILE `mode` is 'scrub' and Reduced_Motion is false, THE Scroll_Reveal SHALL drive Piece_Paint
   from a ScrollTrigger that starts at `top bottom-=${0.2 × min(element.offsetHeight,
   viewportHeight)}` and ends at the clamped `wordAnimationEnd` (default 'bottom bottom'), with
   each Piece's progress spread over a span of 0.5 of the trigger progress (SCRUB_SPAN = 0.5) and
   offset by `stagger`.
5. WHILE `mode` is 'enter' and Reduced_Motion is false, THE Scroll_Reveal SHALL play the reveal
   once over `duration` seconds with `stagger` seconds between Pieces when the Heading_Element
   enters the viewport.
6. WHILE Reduced_Motion is false and `baseRotation` is not 0, THE Scroll_Reveal SHALL rotate the
   container from `baseRotation` degrees to 0 degrees between 'top bottom' and the clamped
   `rotationEnd`.
7. WHERE `effect` is 'rise', THE Scroll_Reveal SHALL clip each Piece with
   `inset(-1em -1em -0.15em -1em)` (RISE_MASK).
8. WHERE `enableBlur` is true, THE Scroll_Reveal SHALL blur each unrevealed Piece by up to
   `blurStrength` pixels and SHALL remove the blur on a fully revealed Piece.
9. WHERE `highlightColor` is set, THE Scroll_Reveal SHALL mix the highlight into each Piece's colour
   with `color-mix()` in proportion to that Piece's progress.
10. FOR ALL Piece progress values in [0, 1], THE Scroll_Reveal SHALL paint opacity between
    `baseOpacity` and 1, with progress 0 giving `baseOpacity` and progress 1 giving 1.
11. WHERE `smoothing` is greater than 0, THE Scroll_Reveal SHALL pass `smoothing` as the
    ScrollTrigger scrub lag in seconds; WHERE `smoothing` is 0, THE Scroll_Reveal SHALL follow the
    scroll position directly.
12. WHERE `scrollContainer` is given, THE Scroll_Reveal SHALL use that element as the ScrollTrigger
    scroller; otherwise THE Scroll_Reveal SHALL use the window, so the reveal follows the
    Lenis-smoothed page position.

### Requirement 2: Accessibility of the revealed text

**User Story:** As a screen reader user, I want the passage read as one sentence, so that split
words are not announced one at a time.

#### Acceptance Criteria

1. THE Scroll_Reveal SHALL set `aria-label` on the Heading_Element to the full, unsplit text.
2. THE Scroll_Reveal SHALL set `aria-hidden="true"` on every Piece.
3. THE History_Section SHALL contain no focusable element other than those the existing a11y audits
   already permit, so keyboard order on Home is unchanged apart from the new section's position.
4. THE History_Section text SHALL be at least 16 px, have a line-height of at least 1.5, and use
   design-token colours whose fully revealed contrast is at least 4.5:1 against the section
   background.

### Requirement 3: Reduced motion

**User Story:** As a user who asked for reduced motion, I want the passage shown fully and still,
so that nothing moves as I scroll.

#### Acceptance Criteria

1. WHILE Reduced_Motion is true, THE Scroll_Reveal SHALL show every Piece at opacity 1 with no
   transform, no blur, no highlight mix, and no container rotation.
2. WHILE Reduced_Motion is true, THE Scroll_Reveal SHALL create no ScrollTrigger and no tween.
3. WHEN Reduced_Motion changes from false to true while mounted, THE Scroll_Reveal SHALL kill its
   ScrollTriggers and tweens and show the text fully revealed and static.
4. WHEN Reduced_Motion changes from true to false while mounted, THE Scroll_Reveal SHALL restore
   the reveal for the current scroll position.

### Requirement 4: Cleanup

**User Story:** As a maintainer, I want unmounting to leave no trace, so that route changes do not
leak triggers or styles.

#### Acceptance Criteria

1. WHEN the cleanup function runs, THE Scroll_Reveal SHALL kill every ScrollTrigger and tween it
   created.
2. WHEN the cleanup function runs, THE Scroll_Reveal SHALL revert every inline style it set on the
   container, the Heading_Element, and the Pieces.
3. WHEN the cleanup function runs, THE Scroll_Reveal SHALL remove its media-query and
   `data-motion` listeners.
4. WHEN the cleanup function runs twice, THE Scroll_Reveal SHALL complete the second call without
   error and without further changes (idempotence).

### Requirement 5: History section on Home

**User Story:** As a visitor, I want a short history of Morse beside a portrait of its inventor,
so that I see what DitDah resurrects before the "Build to scale" section.

#### Acceptance Criteria

1. THE Landing_View SHALL render, in document order, the hero, then the History_Section, then the
   ScrollExpand section.
2. THE Landing_View SHALL mount Scroll_Reveal in the History_Section with `mode: 'scrub'`,
   `splitBy: 'words'`, `effect: 'fade'`, `stagger: 0.05`, `duration: 0.8`, `smoothing: 0`,
   `baseOpacity: 0.1`, `baseRotation: 3`, `baseOffset: 0`, `enableBlur: true`,
   `blurStrength: 4`, and no `highlightColor`.
3. THE History_Section SHALL show this passage, word for word:
   "In 1838 Samuel Morse and Alfred Vail turned language into short and long pulses. In 1844
   'What hath God wrought' crossed the wire from Washington to Baltimore. Since 1999 no ship has
   had to listen for it; satellites took over. DitDah brings it back as a voice for people who
   can only tap."
4. THE History_Section SHALL contain no claim that DitDah is real-time or conversation-speed and no
   words-per-minute or accuracy figure.
5. THE History_Section SHALL be the full viewport width and exactly one Viewport_Height tall, with
   its content fitting inside that height and no scrolling inside the section.
6. WHILE the viewport is at least 900 px wide, THE History_Section SHALL lay out the passage in the
   left column and the Portrait in the right column.
7. WHILE the viewport is narrower than 900 px, THE History_Section SHALL stack the passage above the
   Portrait and SHALL scale the Portrait so that both fit within one Viewport_Height on viewports
   at least 320 px wide and 568 px tall.
8. THE History_Section passage SHALL use a body-scale font size from the design tokens (no display
   size) of at least 16 px.
9. THE History_Section SHALL use only design-token colours, spacing, and fonts.
10. WHEN the Landing_View unmounts, THE Landing_View SHALL run the Scroll_Reveal cleanup with its
    other cleanups.

### Requirement 6: Portrait image

**User Story:** As a visitor, I want the portrait to load without slowing Home, so that the hero
stays responsive.

#### Acceptance Criteria

1. THE Portrait SHALL have the alt text "Portrait of Samuel Morse beside his telegraph key".
2. THE Portrait SHALL have `loading="lazy"`, `decoding="async"`, and explicit `width` and `height`
   attributes matching the file's intrinsic size.
3. THE Portrait file SHALL be at most 200 KB.
4. THE service worker SHALL leave the Portrait out of the precache list and SHALL cache the
   Portrait at runtime the first time it loads.
5. IF the Portrait fails to load, THEN THE History_Section SHALL keep the passage readable and the
   layout within one Viewport_Height.

### Requirement 7: Licences and attribution

**User Story:** As the project owner, I want third-party code and the image credited, so that the
repository meets its licence terms.

#### Acceptance Criteria

1. THE Scroll_Reveal source file header SHALL name React Bits, the copyright holder, and the
   "MIT + Commons Clause License Condition v1.0" licence, and SHALL list the changes from upstream.
2. THE THIRD_PARTY_NOTICES.md file SHALL contain a ScrollReveal entry covering
   `scroll-reveal.ts` and `scroll-reveal.css`, in the same form as the existing React Bits entries.
3. THE THIRD_PARTY_NOTICES.md file SHALL contain a Portrait entry with the image's source URL and
   licence, confirmed by the user before release.

### Requirement 8: Tests and budgets

**User Story:** As a maintainer, I want the behaviour checked by tests, so that later changes do
not break the reveal, the layout order, or the accessibility rules.

#### Acceptance Criteria

1. THE test suite SHALL cover Scroll_Reveal splitting, Piece_Paint at progress 0 and 1, the
   aria attributes, the reduced-motion static state (both the media query and
   `<html data-motion="reduce">`), and cleanup, in happy-dom.
2. THE test suite SHALL check that the Landing_View renders the hero, the History_Section, and
   the ScrollExpand section in that order.
3. WHEN the feature is built, THE existing a11y tests (`src/ui/a11y.test.ts`,
   `src/ui/a11y-styles.test.ts`, `src/ui/styles/tokens.test.ts`) SHALL pass.
4. WHEN the feature is built, THE Initial_Bundle SHALL stay under 150 KB gzipped, and
   `docs/performance.md` SHALL be regenerated with the new measured size.
5. WHEN the feature is built, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and
   `npm run verify:pwa` SHALL pass.
6. THE commit messages for this feature SHALL describe the change and SHALL contain no phase
   numbers.
