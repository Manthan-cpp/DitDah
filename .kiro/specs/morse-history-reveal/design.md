# Design Document

## Overview

Home gains a new full-screen section, the **History_Section**, placed between the hero and the
existing "Build to scale" ScrollExpand section. It holds two things side by side (stacked on
narrow screens): a short passage on the history of Morse code that reveals word by word as the
page scrolls, and a portrait of Samuel Morse. The passage sets up the Resurrection theme — Morse
is retired technology, brought back by DitDah.

The reveal is a plain-DOM port of the React Bits `<ScrollReveal />` component (TypeScript + CSS
variant, GSAP + ScrollTrigger), in the same style as the earlier ScrollExpand, StaggeredMenu, and
AeroShards ports. The upstream source is saved verbatim at
`.kiro/specs/morse-history-reveal/upstream-scroll-reveal.txt` for reference; it is not compiled or
linted.

This design covers four pieces of work:

1. **`scroll-reveal.ts` + `scroll-reveal.css`** — the ported component, with
   `mountScrollReveal(container, options) => cleanup`, mirroring upstream props and defaults,
   driven by the shared `gsap`/`ScrollTrigger` and the shared reduced-motion check so that both
   the system setting and the app's `<html data-motion="reduce">` are honoured live.
2. **The Home History_Section** — new markup in `landing.ts`, layout CSS, and the `mountLanding`
   wiring that mounts and cleans up Scroll_Reveal.
3. **The Portrait and the service worker** — a lazy `<img>`, excluded from the precache and cached
   at runtime; the file itself is supplied by the user and may be absent at design time.
4. **Licences, docs, and tests** — a THIRD_PARTY_NOTICES entry for the port and the image, a
   `design.md` §5 subsection, steering updates, and the test suite.

### Research summary

- **Shared reduced-motion check** (`src/ui/motion/reduced.ts`): `motionReduced(doc)` reads both
  `<html data-motion="reduce">` and the `prefers-reduced-motion` media query; `watchReducedMotion(doc, onChange)`
  subscribes to both (media-query `change` and a `MutationObserver` on `data-motion`) and returns a
  cleanup. The port uses these two instead of upstream's `gsap.matchMedia`, so the app's own
  "Always reduce motion" setting counts, matching `hero-backdrop.ts` and `scroll-expand.ts`.
- **Shared GSAP** (`src/ui/motion/gsap.ts`): one `gsap` instance with `ScrollTrigger` already
  registered. The port imports from here and must not call `registerPlugin` again.
- **Lenis is site-wide** and already synced to `ScrollTrigger` (`src/ui/motion/smooth-scroll.ts`),
  so a window scroller follows the Lenis-smoothed page position; no per-component smoothing is
  needed. This is why `smoothing: 0` is passed on Home.
- **Heading order** (`src/ui/a11y.test.ts`): the audit walks `h1,h2,h3,h4` in document order and
  fails if a level jumps by more than one. Home's hero has one `h1`; the ScrollExpand title
  "Build to scale" is a `div.scroll-expand__title`, **not** a heading, so it does not appear in the
  walk. Scroll_Reveal renders an `<h2>`. One `h1` then one `h2` is a legal order. The History_Section
  is placed before the ScrollExpand section, so the `h2` follows the hero `h1` directly.
- **View heading style** (`shell.css` `.view h1, .view h2`): the a11y style test
  (`a11y-styles.test.ts`) requires `.view h1`/`.view h2` to use `--font-body`, semibold, `-0.03em`,
  and to set **no** `font-size` (base scale wins). The Home view uses `.view--landing`, and the
  History_Section `h2` carries the `scroll-reveal` class, so it is styled by `scroll-reveal.css`
  and its own section CSS, not by `.view h2`. The passage must still meet the 16 px floor and the
  stylesheet text-size audit (`font-size` either a `--font-size-*` token or a `clamp()` whose floor
  is ≥ 1rem).
- **Precache** (`src/sw/precache.ts`): the Vite plugin precaches every built file except those
  matching `SKIP`, `isOnDemand` (aero-shards), or `RUNTIME_ONLY` (`sequence/`). Files under
  `public/` are copied into `dist/` and would otherwise be precached. The service worker
  (`sw.template.js`) already caches any same-origin, non-`/api/`, GET response cache-first at
  runtime (`fileRequest`). So excluding the portrait from the precache list is enough to satisfy
  Requirement 6.4; the worker caches it the first time it loads.
- **Upstream cleanup subtlety**: upstream relies on `mm.revert()` to also undo the `gsap.set`/
  `gsap.fromTo` rotation it applied to the heading. The port drives reduced motion itself, so its
  cleanup must explicitly clear the heading's `rotate`/`transform` in addition to reverting the
  Pieces and wrappers.

## Architecture

```mermaid
flowchart TD
  LV["landing.ts\nlandingView() markup + mountLanding()"]
  SR["scroll-reveal.ts\nmountScrollReveal(container, options)"]
  SRC["scroll-reveal.css\n+ landing section CSS"]
  GS["motion/gsap.ts\ngsap + ScrollTrigger"]
  RM["motion/reduced.ts\nmotionReduced / watchReducedMotion"]
  SE["scroll-expand.ts (existing)"]
  IMG["public/media/samuel-morse.jpg\n(portrait, user-supplied)"]
  SW["sw/precache.ts\n+ sw.template.js"]

  LV --> SR
  LV --> SE
  LV --> IMG
  SR --> GS
  SR --> RM
  SR --> SRC
  IMG -. excluded from precache, cached at runtime .-> SW
```

Dependency direction is preserved: `ui` composes the shared `motion` modules (which wrap the
`gsap` runtime dependency) and the browser DOM. Nothing in `core` or `adapters` is touched. No
timing data, decoding, or network is involved, so Laws 1–7 are not in scope for this feature.

### Mount / unmount lifecycle

```mermaid
sequenceDiagram
  participant L as mountLanding
  participant R as mountScrollReveal
  participant W as watchReducedMotion
  participant GT as GSAP/ScrollTrigger

  L->>R: mountScrollReveal(section, options)
  R->>R: build <h2>/<span> + Pieces, set aria
  R->>W: subscribe to motion changes
  alt reduced motion now
    R->>R: paint all Pieces revealed, no triggers
  else motion allowed
    R->>GT: create scrub trigger(s) + rotation
    R->>R: initial render()
  end
  Note over W: media-query change OR data-motion change
  W-->>R: onChange() → tear down, then rebuild for current state
  L->>R: cleanup()
  R->>GT: kill triggers/tweens
  R->>R: revert inline styles, disconnect RO, remove listeners, remove <h2>
```

## Components and Interfaces

### `src/ui/components/scroll-reveal.ts`

```ts
export type RevealSplit = 'words' | 'chars' | 'lines';
export type RevealEffect = 'fade' | 'rise' | 'flip' | 'scale';
export type RevealMode = 'scrub' | 'enter';

export interface ScrollRevealOptions {
  /** The full passage. Set with textContent, never as HTML. Replaces upstream `children`. */
  text: string;
  /** ScrollTrigger scroller. Default: the window (follows the Lenis-smoothed page). */
  scroller?: HTMLElement;
  enableBlur?: boolean;        // default true
  baseOpacity?: number;        // default 0.1
  baseRotation?: number;       // default 3
  blurStrength?: number;       // default 4
  baseOffset?: number;         // default 0
  stagger?: number;            // default 0.05
  smoothing?: number;          // default 0
  splitBy?: RevealSplit;       // default 'words'
  effect?: RevealEffect;       // default 'fade'
  mode?: RevealMode;           // default 'scrub'
  duration?: number;           // default 0.8
  highlightColor?: string;     // default '' (none)
  containerClassName?: string; // default ''
  textClassName?: string;      // default ''
  rotationEnd?: string;        // default 'bottom bottom'
  wordAnimationEnd?: string;   // default 'bottom bottom'
}

/**
 * Mounts a ScrollReveal into `container` and returns an idempotent cleanup.
 * Renders <h2 class="scroll-reveal {containerClassName}" aria-label={text}>
 *          <span class="scroll-reveal-text {textClassName}" aria-hidden="true"> …pieces… </span>
 *        </h2>
 */
export function mountScrollReveal(
  container: HTMLElement,
  options: ScrollRevealOptions,
): () => void;
```

**Construction.** The module creates the `<h2>` and inner `<span>`, sets `aria-label` to the full
`text` on the `<h2>` and `aria-hidden="true"` on the inner `<span>`, and appends them to
`container`. It splits `text` with `text.split(/(\s+)/)`:

- Whitespace chunks (`chunk.trim() === ''`) are appended as **text nodes** (so the rendered text,
  with whitespace, equals the input — the round-trip property).
- Non-whitespace chunks become `<span class="scroll-reveal-word">`. For `splitBy: 'chars'`, each
  `Array.from(word)` character is wrapped in its own `<span class="scroll-reveal-piece">`;
  otherwise the whole word is one `scroll-reveal-piece`. `splitBy: 'lines'` groups by measured
  `offsetTop` at run time, as upstream does, and re-measures on `ResizeObserver`.

Every Piece gets `aria-hidden="true"` (they are inside the already-hidden inner span; the audit
checks the attribute explicitly, so it is set on each Piece too).

**Math kept identical to upstream.** `clampToScroll`, `clamp01`, `smooth`, `easeOut`, `easeBack`,
`glowAt`, and `paintPiece` are copied verbatim (TypeScript, no React). `SCRUB_SPAN = 0.5` and
`RISE_MASK = 'inset(-1em -1em -0.15em -1em)'` are kept. The `render()`/`measure()`/`total()` logic,
the scrub trigger `start: () => 'top bottom-=' + 0.2 * Math.min(el.offsetHeight, viewportHeight())`,
the `end: clampToScroll(wordAnimationEnd)`, the rotation `fromTo` between `'top bottom'` and
`clampToScroll(rotationEnd)`, and the `enter`-mode `startAt`/`play` are all preserved.

**Reduced motion (the one structural change from upstream).** Instead of `gsap.matchMedia`, the
module:

- reads `motionReduced(container.ownerDocument)` to decide the current state, and
- subscribes with `watchReducedMotion(doc, onChange)`.

It keeps an internal `teardownActive` that undoes whatever the active branch created. `apply()`:

- **Reduced motion true**: no ScrollTrigger and no tween are created. Every Piece is painted fully
  revealed — `paintPiece(piece, 1, look)`, which clears opacity, transform, and filter (and the
  highlight colour) — and the container has no rotation (`gsap.set(el, { clearProps: 'transform' })`).
- **Reduced motion false**: build the Pieces' `willChange`/`transformOrigin`, the rise mask if any,
  the scrub (or enter) trigger(s), the rotation tween when `baseRotation !== 0`, and the
  `ResizeObserver` for `lines`; run the initial `render()`.

`onChange` runs `teardownActive()` then `apply()`, so a change from allowed→reduced kills triggers
and shows static text, and reduced→allowed restores the reveal for the current scroll position
(Requirement 3.3, 3.4).

**Cleanup** (the returned function, idempotent via a `disposed` flag):

1. `teardownActive()` — kills every ScrollTrigger and tween it created, disconnects the
   `ResizeObserver`, reverts each Piece's inline `opacity`/`transform`/`transformOrigin`/`filter`/
   `color`/`willChange`, clears each wrapper's `clipPath`, and clears the heading's
   `transform`/`rotate` (`gsap.set(el, { clearProps: 'transform,rotate' })`).
2. The `watchReducedMotion` cleanup — removes the media-query and `data-motion` listeners.
3. Removes the rendered `<h2>` from `container`.

A second call returns immediately (no further changes, no error).

### `src/ui/views/landing.ts`

`landingView()` gains a `<section class="history">` between the hero `<div>` and
`<div class="landing__scroll">`:

```html
<section class="history" aria-labelledby="history-title">
  <p class="history__eyebrow">Resurrected</p>
  <div class="history__text" data-slot="scroll-reveal"></div>
  <figure class="history__portrait">
    <img
      class="history__img"
      src="/media/samuel-morse.jpg"
      alt="Portrait of Samuel Morse beside his telegraph key"
      width="539" height="800"
      loading="lazy" decoding="async" />
  </figure>
</section>
```

- The `aria-labelledby` points at the Scroll_Reveal `<h2>`, which carries `id="history-title"` via
  `containerClassName` is not an id mechanism, so the id is set by `landing.ts` after mount on the
  rendered `<h2>` (or passed as a small `id` option). The eyebrow is `--font-display`, matching the
  design language (§5.8/§5.7 eyebrow style); it is decorative and `aria-hidden` is not needed since
  it is short plain text, but it must not be a heading (so keyboard/heading order is unchanged).

`mountLanding()` mounts Scroll_Reveal into `[data-slot="scroll-reveal"]` **before** wiring the
scroll section, and pushes its cleanup onto `cleanups`:

```ts
const history = root.querySelector<HTMLElement>('[data-slot="scroll-reveal"]');
if (history) {
  const cleanup = mountScrollReveal(history, {
    text:
      "In 1838 Samuel Morse and Alfred Vail turned language into short and long pulses. " +
      "In 1844 'What hath God wrought' crossed the wire from Washington to Baltimore. " +
      "Since 1999 no ship has had to listen for it; satellites took over. " +
      "DitDah brings it back as a voice for people who can only tap.",
    mode: 'scrub',
    splitBy: 'words',
    effect: 'fade',
    stagger: 0.05,
    duration: 0.8,
    smoothing: 0,
    baseOpacity: 0.1,
    baseRotation: 3,
    baseOffset: 0,
    enableBlur: true,
    blurStrength: 4,
    textClassName: 'history__reveal',
  });
  const h2 = history.querySelector('h2');
  if (h2) h2.id = 'history-title';
  cleanups.push(cleanup);
}
```

**Scroll timing decision.** The user props are kept at upstream defaults for `rotationEnd` and
`wordAnimationEnd` (`'bottom bottom'`). On a one-screen section, `'bottom bottom'` means the reveal
completes when the section's bottom reaches the viewport bottom — i.e. when the section is fully in
view. That is the natural "finished as you finish scrolling through it" point and needs no custom
value, so defaults are kept (Requirement 1.4's described behaviour). `smoothing: 0` lets the reveal
track the Lenis-smoothed window scroll directly.

### Styling — `src/ui/components/scroll-reveal.css`

Ported verbatim behaviour, tokenised where the upstream used fixed values:

```css
.scroll-reveal { margin: 0; }
.scroll-reveal-text {
  display: block;
  font-size: clamp(1.6rem, 4vw, 3rem);
  line-height: 1.5;
  font-weight: var(--font-weight-semibold);
}
.scroll-reveal-word,
.scroll-reveal-piece { display: inline-block; }
```

The History_Section overrides the passage size through the `history__reveal` class (a
body-scale, non-display size meeting the 16 px floor; see below), so the upstream `3rem` display
size is not used on Home.

### Styling — Home section CSS (in `src/ui/styles/shell.css`, the Home/landing stylesheet)

```css
.history {
  position: relative;
  width: 100%;
  min-height: 100vh;      /* fallback */
  min-height: 100svh;
  display: grid;
  grid-template-columns: 1fr;   /* stacked below 900px */
  align-content: center;
  gap: var(--space-5);
  padding: var(--space-6) var(--page-edge-right) var(--space-6) var(--page-edge-left);
  overflow: hidden;       /* guard: never let the section exceed one screen */
  background-color: var(--color-bg-base);
}

.history__eyebrow {
  margin: 0;
  color: var(--color-accent-secondary);
  font-family: var(--font-display);
}

.history__reveal {
  /* Body scale, not display: floor at 1rem for the 16 px / text-audit requirement. */
  font-size: clamp(1rem, 0.6rem + 1.1vw, 1.5rem);
  color: var(--color-text-primary);   /* ≥ 4.5:1 on --color-bg-base when fully revealed */
  line-height: 1.6;
}

.history__portrait { margin: 0; }

.history__img {
  display: block;
  width: 100%;
  height: auto;
  max-height: 70svh;      /* keep the whole section within one screen */
  object-fit: cover;
  border-radius: var(--radius-md);
}

@media (min-width: 900px) {
  .history {
    grid-template-columns: 3fr 2fr;   /* text left, portrait right */
    align-items: center;
    gap: var(--space-7);
  }
  .history__portrait { grid-column: 2; }
  .history__img { max-height: 80svh; }
}
```

On viewports ≥ 320 px wide and ≥ 568 px tall but < 900 px, the stacked passage plus the
height-capped portrait fit within one `100svh` (the `max-height` on the image and `align-content:
center` keep the section one screen tall; `overflow: hidden` is the final guard). Colours, spacing,
fonts, and radius are all tokens (Requirement 5.9, 2.4). No motion properties are added here, so the
reduced-motion stylesheet audit is unaffected (all animation lives in `scroll-reveal.ts` via GSAP,
and under reduced motion the module creates none).

### Service worker — `src/sw/precache.ts`

Add a media exclusion so the portrait is not precached but is runtime-cached:

```ts
/** Large static media cached at runtime, not at install (e.g. the Home portrait). */
const RUNTIME_ONLY = /(^|\/)(sequence|media)\//;
```

(or widen the existing `RUNTIME_ONLY` to also cover `media/`). The worker's `fileRequest` already
caches same-origin non-`/api/` GETs cache-first, so the portrait is cached the first time it loads
(Requirement 6.4). `verify:pwa` continues to check `isOnDemand` against the entry script only; the
media exclusion is independent of it, like `sequence/`.

## Data Models

This feature has no persisted or serialized data. The only structured value is
`ScrollRevealOptions` (above), an options object read once at mount. Internal run-time state
(`order[]`, `last[]`, `{ p }`, `count`) is identical to upstream and is not persisted.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a
system — essentially, a formal statement about what the system should do. Properties serve as the
bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The testable surface is the pure text-splitting and the pure `paintPiece` math. Layout, GSAP
scrub wiring, and the service-worker runtime caching are verified by example/integration tests
(see Testing Strategy), not properties.

### Property 1: Split round-trip

For all input strings `text` and for all `splitBy` values in `{'words', 'chars', 'lines'}`, the
Pieces and the preserved whitespace produced by Scroll_Reveal, concatenated in document order,
equal `text` exactly.

**Validates: Requirements 1.2, 1.3**

### Property 2: Fully revealed Pieces are cleared

For all Pieces and all look configurations, `paintPiece(piece, t, look)` with `t >= 1` leaves the
Piece's inline `opacity`, `transform`, and `filter` empty (fully revealed, no residual blur,
transform, or dimming).

**Validates: Requirements 1.8, 1.10, 3.1**

### Property 3: Opacity stays within [baseOpacity, 1]

For all Pieces, all look configurations, and all progress values `t` in `[0, 1]` for the `'fade'`
effect, the opacity `paintPiece` writes is between `baseOpacity` and 1 inclusive, equals
`baseOpacity` at `t = 0`, and equals 1 (cleared) at `t = 1`.

**Validates: Requirements 1.10**

### Property 4: Stagger orders the reveal

For all Piece counts `n >= 1`, all `stagger >= 0`, and all overall progress values `p` in `[0, 1]`,
the per-Piece progress `t_i = clamp01((p·total − i·gap) / span)` is non-increasing in the Piece
index `i` (earlier Pieces are at least as revealed as later ones), so the reveal proceeds in order.

**Validates: Requirements 1.4**

## Error Handling

- **Missing container slot.** If `[data-slot="scroll-reveal"]` is absent, `mountLanding` skips the
  mount (guarded `if`), exactly like the existing hero/scroll guards.
- **Empty or whitespace-only text.** `split(/(\s+)/)` yields only text nodes and no Pieces; the
  module falls back to treating the inner `<span>` as the single Piece (upstream `pieces =
  wrappers.length ? … : [textEl]`), so nothing throws and the `aria-label` is still set.
- **Portrait fails to load or is absent.** The `<img>` carries `alt` text and explicit
  `width`/`height`, reserving its box; a broken image does not change the grid tracks or the
  section height, so the passage stays readable within one screen (Requirement 6.5). Tests must not
  require the file on disk.
- **Reduced motion toggled mid-life.** `watchReducedMotion` drives a full teardown/rebuild, so a
  change never leaves a half-applied state; the teardown is the same code the cleanup runs.
- **Double cleanup.** A `disposed` flag makes the second call a no-op (Requirement 4.4).
- **No `ResizeObserver`.** As upstream, the observer is only created for `splitBy: 'lines'` and only
  when `ResizeObserver` exists; Home uses `'words'`, so it is never created there.

## Testing Strategy

### Property-based tests (fast-check 4, seeded, ≥ 100 runs)

Pure functions only — text splitting and `paintPiece`. For testability, the module exports the
internal `splitPieces(text, splitBy)` (returning the ordered word/whitespace/char structure) and
`paintPiece`, or the test reads back the rendered DOM in happy-dom. Each test is tagged
`Feature: morse-history-reveal, Property N: <text>` and reports its seed (Law 5).

- **Property 1** — generate arbitrary strings (including Unicode, multiple spaces, leading/trailing
  whitespace) and each `splitBy`; assert the concatenation round-trips.
- **Property 2** — generate arbitrary looks and `t >= 1`; assert cleared `opacity`/`transform`/`filter`.
- **Property 3** — generate arbitrary `baseOpacity` in `[0,1)` and `t` in `[0,1]` for `'fade'`;
  assert the opacity bound and the endpoints.
- **Property 4** — generate `n`, `stagger`, `p`; assert the per-Piece progress is non-increasing in
  index.

fast-check is already a dev dependency; no PBT framework is written from scratch.

### Unit / DOM tests (Vitest + happy-dom)

A new `src/ui/components/scroll-reveal.test.ts` (first line `// @vitest-environment happy-dom`):

- splitting into Pieces for `'words'` and `'chars'`, with whitespace preserved as text nodes;
- `aria-label` equals the full text on the `<h2>`, and every Piece has `aria-hidden="true"`;
- reduced-motion static state via **both** the media query (mock `matchMedia` → reduce) and
  `<html data-motion="reduce">`: no triggers/tweens created (spy on `ScrollTrigger.create`/`gsap.to`),
  all Pieces revealed, container transform cleared;
- a motion-change toggle rebuilds/tears down live;
- cleanup reverts inline styles, removes listeners, removes the `<h2>`, and is idempotent (call twice).

`src/ui/views/landing.test.ts` gains:

- the Home view renders, in document order, the hero (`h1.hero__title`), then the
  `section.history` (containing the Scroll_Reveal `<h2>` and the portrait `<img>` with the exact
  `alt`, `loading="lazy"`, `decoding="async"`, and `width`/`height`), then `div.landing__scroll`
  (Requirement 8.2, 5.1);
- an optional portrait **size** check that **skips** when `public/media/samuel-morse.jpg` is absent,
  and asserts ≤ 200 KB when present (Requirement 6.3).

`src/sw/sw.test.ts` gains an example and a seeded fast-check case that `precacheUrls` returns no
`/media/` URL while unaffected paths remain (mirroring the existing `/sequence/` tests).

### Existing audits that must still pass

`src/ui/a11y.test.ts` (heading order h1→h2, landmarks, names, keyboard order),
`src/ui/a11y-styles.test.ts` (text ≥ 16 px via the `clamp()` floor, no non-token transforms, no
keyframes outside the motion layer), and `src/ui/styles/tokens.test.ts` (contrast). The passage uses
`--color-text-primary` on `--color-bg-base`, which is white on obsidian (well above 4.5:1), and the
`history__reveal` size is a `clamp()` with a 1rem floor, satisfying the text-size audit.

### Build and budget

`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run verify:pwa` must
pass; `docs/performance.md` is regenerated and the initial bundle stays under 150 KB gzipped
(Requirement 8.4, 8.5). GSAP/ScrollTrigger are already in the bundle, so the port adds only the
module and a small CSS file.
