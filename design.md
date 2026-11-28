# DitDah — Design Specification

**Visual & motion language for the whole web app. Referenced by plan.md Phases 1, 2, 10, 17.**

---

## 0. Design intent

This is a serious assistive-communication tool wearing a Halloween hackathon's clothes, not the other way around. The visual identity should feel like **a telegraph office reimagined for 2026** — dark, warm, deliberate — rather than generic horror-kitsch. The "Resurrection" theme is expressed through the telegraph/Morse heritage itself (vintage instrument aesthetics, a sense of something old brought back with care), not through cobwebs or jump-scares. A judge opening this should immediately feel "this is a real product," never "this is a prototype."

**Non-negotiable constraint that shapes every decision below:** a meaningful fraction of the people this tool is for cannot see well, cannot hear, or cannot move precisely. Every visual flourish must degrade gracefully for them — this is not a tension with good design, it _is_ good design here.

---

## 1. Design tokens

Implement all of the following as CSS custom properties on `:root`, with a `prefers-color-scheme: dark` already assumed as primary (this app defaults to dark; a light variant is a later nice-to-have, not required in Phase 1).

### 1.1 Color

| Token                      | Role                                          | Value guidance                                                                                                                                                                                                                                                           |
| -------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--color-bg-base`          | Page background                               | Near-black, warm undertone (not pure `#000`) — e.g. a deep charcoal-brown, evoking old telegraph-office wood and brass rather than cold sci-fi black                                                                                                                     |
| `--color-bg-surface`       | Cards, panels                                 | One step lighter than base, enough to read as a distinct layer without a hard edge                                                                                                                                                                                       |
| `--color-bg-elevated`      | Modals, the calibration overlay               | Another step lighter, used sparingly                                                                                                                                                                                                                                     |
| `--color-accent-primary`   | Primary action, the Dot button, active states | A warm amber/brass tone — literally the color of an old telegraph key's brass fittings lit by lamplight. This is the signature color of the whole app.                                                                                                                   |
| `--color-accent-secondary` | The Dash button, secondary emphasis           | A muted teal or deep green, chosen for **maximum perceptual distinction from the amber primary** under common color-vision deficiencies — this pairing must be checked, not assumed, since Dot vs. Dash is the single most safety-critical visual distinction in the app |
| `--color-text-primary`     | Body text                                     | Warm off-white, high contrast against `--color-bg-base`                                                                                                                                                                                                                  |
| `--color-text-muted`       | Secondary text, captions                      | Mid-gray, still meeting the contrast floor in §1.4                                                                                                                                                                                                                       |
| `--color-success`          | Correct decode, confirmed calibration step    | Desaturated green, never the _only_ signal of success (always paired with an icon/shape, per §1.4)                                                                                                                                                                       |
| `--color-warning`          | Low-confidence decode, ambiguous timing       | Muted amber-orange, distinct from `--color-accent-primary`                                                                                                                                                                                                               |
| `--color-danger`           | Errors, failed connection                     | Muted red, desaturated enough to not read as alarming/horror-themed by accident                                                                                                                                                                                          |

### 1.2 Typography

- **Display/heading typeface:** something with a slightly mechanical, typewriter-adjacent character (e.g. a monospace-influenced display face) for headings and the landing page — reinforces the telegraph/typewriter heritage without resorting to a literal "wanted poster" horror font.
- **Body typeface:** a highly legible, generously-spaced humanist sans-serif. Legibility beats personality everywhere text carries real information (the decoded conversation, settings, onboarding instructions).
- **Type scale:** a modular scale (e.g. 1.25 ratio) from a `--font-size-sm` floor around 16px (never smaller — low-vision users are a primary audience) up through at least 3 heading steps.
- **Line height:** generous (1.5+ for body text) — again a low-vision accommodation, not just a taste choice.

### 1.3 Spacing, radius, elevation

- An 8px-based spacing scale (`--space-1` through `--space-8` or similar), used everywhere — no ad hoc margins.
- Radius: soft but not fully rounded — a small, consistent radius (e.g. 8–12px) on cards and buttons evokes worn brass/wood edges rather than a sharp modern-SaaS look or a cartoonish fully-pill shape. Avoid pill-shaped buttons and glowing neon borders — both read as generic "AI product" visual cliché and work against the deliberate, grounded feel this project needs.
- Elevation expressed through subtle layered background tones (§1.1) and soft shadow, not harsh drop shadows.

### 1.4 Accessibility floors (apply everywhere, verified in plan.md Phase 17)

- Minimum contrast ratio 4.5:1 for all body text, 3:1 for large text/icons, checked against the actual token values above, not assumed.
- Every state that uses color (success/warning/danger, Dot/Dash) also carries a distinct shape, icon, or text label — never color alone.
- Minimum interactive touch target: 48×48px, with the Dot/Dash buttons in Phase 4 sized significantly larger than this floor, since they are the core, repeated, high-stakes interaction.

---

## 2. Motion language

This is the part the hover-teleportation example was about — read this section carefully before building anything in Phase 1.

### 2.1 Core principle

**Nothing appears, disappears, or changes state instantly.** Every visible change — a hover, a focus ring, a page transition, a new message appearing, a button press acknowledgment — moves through a defined transition, even if that transition is very short. A hover effect that _snaps_ to its end state the instant the cursor arrives (the "teleportation" problem) is treated as a bug, not a style choice, anywhere in this app.

### 2.2 Timing & easing tokens

| Token                | Duration | Use                                                                               |
| -------------------- | -------- | --------------------------------------------------------------------------------- |
| `--duration-instant` | ~80ms    | Micro-feedback only (a button's press-down compression) — still not literally 0ms |
| `--duration-fast`    | ~150ms   | Hover states, focus rings, small UI acknowledgments                               |
| `--duration-base`    | ~250ms   | Most transitions: panel open/close, content fade-in, state changes                |
| `--duration-slow`    | ~400ms   | Page/route transitions, the calibration flow's step changes                       |

| Token               | Curve                                                                              | Use                                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--ease-standard`   | A gentle ease-in-out (e.g. cubic-bezier approximating Material's "standard" curve) | Default for most transitions — nothing linear, nothing bouncy by default                                                                                    |
| `--ease-emphasized` | A slightly more pronounced ease-out, faster start, gentle settle                   | Used for things the user should notice arriving — a new decoded message, a successful calibration step                                                      |
| `--ease-exit`       | A quicker ease-in                                                                  | Things leaving the screen should feel slightly faster than things arriving, consistent with the intent-signaling convention a lot of refined interfaces use |

### 2.3 Hover and focus states — the specific fix for the stated problem

- Every hoverable element transitions its hover-state properties (background, border, scale, color) over `--duration-fast` with `--ease-standard`. No property changes without a transition declared on it.
- Hover scale changes, where used, should be subtle (e.g. 1.02–1.03×, never a jarring jump) and always paired with the timing above — never an instant transform.
- Focus rings (critical here, since some users will navigate by keyboard/switch, not touch) fade/scale in over `--duration-fast`, never snap, and never are suppressed — a visible focus indicator is mandatory on every interactive element at all times when keyboard-focused.
- Active/pressed states (the Dot/Dash buttons especially) get their own slightly faster, slightly more pronounced transition — the user should feel the press register distinctly from a mere hover, reinforcing Phase 4's haptic feedback visually.

### 2.4 Page and panel transitions

- Route changes (Phase 2) cross-fade and slightly translate (e.g. a small vertical or horizontal shift, 8–16px) over `--duration-slow` with `--ease-standard` — never a hard cut, never a full-screen flash.
- Panels/modals (the calibration overlay, settings) scale up slightly from ~96% to 100% while fading in, over `--duration-base` with `--ease-emphasized` — this reads as the panel "arriving" rather than blinking into existence.
- Closing is the reverse, using `--ease-exit`, slightly faster than the opening — see §2.2's intent note.

### 2.5 Content-specific motion (ties directly to plan.md phases)

- **New decoded message appearing (Phase 11/14):** fades and gently rises into place (small upward translate, ~8px) over `--duration-base`, `--ease-emphasized` — this is a moment of payoff for the user's effort and should feel acknowledged, not just plopped onto the screen.
- **Vibration-preview pulse (Phase 12):** the visual indicator's pulse animation timing must exactly match the actual vibration timing being sent to the device — this is not just aesthetic, it's the sighted tester/judge's only way to verify the haptic output is correct, so sync precision here matters more than visual flourish.
- **Calibration step progression (Phase 10):** each step transitions with `--duration-slow`, giving the flow a measured, unhurried pace appropriate to a first-run experience for a user who may need more time to process each step.
- **LLM phrase-suggestion appearance (Phase 13):** suggestions fade/slide in from below as a distinct, clearly-tappable group — never auto-replacing the user's partial input without an explicit accept action, and never appearing/disappearing abruptly as predictions update.

### 2.6 Respecting reduced motion (hard requirement, verified in plan.md Phase 17)

Every transition and animation in this entire specification has a `prefers-reduced-motion: reduce` fallback that either removes the motion entirely (instant state change) or reduces it to a simple opacity cross-fade with no translation/scale. This is implemented once, centrally, alongside the token definitions in §2.2 — not patched in per-component later.

---

## 3. Responsive layout

### 3.1 Breakpoint philosophy

Mobile-first, genuinely — not "desktop design with a squeeze." Given the realistic primary use case (a phone, potentially mounted or hand-held, potentially the only input device the user has), the base (no media query) styles target a small phone viewport directly as the default, and larger breakpoints are additive enhancements, not the default the small screen has to fight against.

| Breakpoint      | Approx. width | Layout behavior                                                                                                                                                                                                                                             |
| --------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base (no query) | ~360–480px    | Single column everywhere. The Dot/Dash buttons (Phase 4) take significant screen real estate — this is the primary interaction and deserves the most space, not a cramped corner.                                                                           |
| `sm`            | ≥600px        | Slightly more breathing room, larger type scale step for headings, but still fundamentally single-column for the main conversation screen.                                                                                                                  |
| `md`            | ≥900px        | The two-device demo mode (Phase 15) can show a true split-screen layout side-by-side here, simulating "Device A / Device B" on one physical screen for demo convenience, where below this breakpoint it would instead be a single-device, single-role view. |
| `lg`            | ≥1200px       | Settings and the accuracy-table/debug views (useful for the demo and for judges inspecting the repo's live deployment) can use multi-column layouts here.                                                                                                   |

### 3.2 Safe areas and touch ergonomics

- Respect device safe-area insets (notches, home indicators) on all fixed-position elements (the Dot/Dash buttons if pinned to a bottom bar, any sticky header).
- The Dot/Dash buttons in particular should be positioned within comfortable one-handed thumb reach on the base mobile breakpoint — this is not purely aesthetic, it's a direct accessibility requirement given the target users' potential motor limitations.

### 3.3 Component-level responsive notes

- **Landing page:** single compelling statement + one clear call-to-action above the fold on mobile; secondary explanatory content below, not competing for the first viewport.
- **Main conversation screen:** the message history and the Dot/Dash input must both be visible without scrolling on the base breakpoint where feasible — if a trade-off is required, the input controls win priority over seeing extensive history, since the live interaction matters more than scrollback during active use.
- **Calibration flow:** one step, one clear instruction, per screen — never multiple instructions competing for attention, especially given the audience.
- **Settings:** a simple list/form layout at the base breakpoint, expanding to a two-column layout only at `lg` and above.

---

## 4. Component-specific direction (for Phase 1–2's test components and later screens)

- **Buttons:** flat-ish, warm-toned, soft radius (§1.3), clear pressed state with the motion from §2.3. The Dot and Dash buttons specifically are the largest, most visually prominent interactive elements in the entire app — everything else is secondary to them.
- **Cards/panels:** subtle elevation via background-tone layering (§1.1), not heavy shadows or borders — the telegraph-era warmth comes from color and type choices, not skeuomorphic texture.
- **Icons:** simple, geometric, never relying on color alone to convey meaning (§1.4) — pair every status icon with a shape distinction (filled vs. outline, check vs. cross) as well as color.
- **Empty/loading/error states:** each gets its own considered design, not a generic spinner or blank screen — per plan.md Phase 1's acceptance criteria, these are explicitly in scope from the start, not an afterthought.
- **The debug/accuracy-table view (Phase 9's output, surfaced for demo/judge purposes):** can be more information-dense and less precious than the main user-facing screens — this is a technical appendix, not the product's primary face, and should read visually as "evidence," using the `lg` breakpoint's multi-column layout from §3.1.

---

## 5. Implemented values (source of truth: `src/ui/styles/`)

This section records the concrete choices made when the tokens were built. If a value here and a
stylesheet ever disagree, the stylesheet wins and this table is stale. Fix the table.

### 5.1 Colour

| Token | Value | Contrast on base / surface / elevated |
|---|---|---|
| `--color-bg-base` | `#1a1512` | — |
| `--color-bg-surface` | `#241d18` | — |
| `--color-bg-elevated` | `#30271f` | — |
| `--color-text-primary` | `#f3ebe0` | 15.3 / 14.1 / 12.4 |
| `--color-text-muted` | `#b5a998` | 7.8 / 7.2 / 6.3 |
| `--color-accent-primary` (Dot) | `#e3a64a` | 8.5 / 7.8 / 6.8 |
| `--color-accent-secondary` (Dash) | `#4aa8a0` | 6.4 / 5.9 / 5.2 |
| `--color-success` | `#86b47c` | 7.6 / 7.0 / 6.2 |
| `--color-warning` | `#e2834a` | 6.5 / 6.0 / 5.3 |
| `--color-danger` | `#e0736a` | 5.9 / 5.4 / 4.8 |
| `--color-focus-ring` | `#f6d79a` | 13.0 / 12.0 / 10.5 |

- Every text and accent colour clears 4.5:1 on all three surfaces, so any of them can be used as
  body text, not only as large text or icons.
- Button labels use `--color-on-accent` (`#1a1512`): 8.5:1 on the Dot amber, 6.4:1 on the Dash
  teal, and at least 4.7:1 on every hover and pressed variant.
- **Dot vs. Dash distinguishability** (CIE76 ΔE after Machado et al. 2009 simulation at full
  severity; above 20 reads as clearly different colours): typical vision 73.8, protanopia 55.1,
  deuteranopia 63.8, tritanopia 77.9. The pair separates mainly on the yellow–blue axis, which
  survives red–green deficiencies. Dot and Dash also always carry a glyph (`·` / `−`) and a word.
- Warning orange vs. Dot amber: ΔE 22.0 with typical vision. They converge under red–green CVD, so
  warning states always carry an icon (as §1.4 already requires).
- These numbers are asserted by `src/ui/styles/tokens.test.ts`, so a token change that breaks them
  fails `npm test`.

### 5.2 Typography

- **Deviation from §1.2: no web fonts.** Display uses a system monospace stack
  (`ui-monospace, "Cascadia Mono", "SF Mono", …, monospace`) and body uses a system humanist stack
  (`"Segoe UI", system-ui, -apple-system, "Noto Sans", Roboto, …, sans-serif`). Nothing is
  downloaded, so there is no flash of unstyled or invisible text, nothing extra to cache for
  offline use, and no third-party font request. If a web font is ever added, it must be
  self-hosted with `font-display: swap` and a size-adjusted local fallback.
- Scale (ratio 1.25, floor 16px): `--font-size-sm` 1rem, `md` 1.25rem, `lg` 1.5625rem,
  `xl` 1.953rem, `2xl` 2.441rem, `3xl` 3.052rem. Body text uses `--font-size-sm` (16px).
- Line height: body 1.6, headings 1.25.

### 5.3 Spacing, radius, elevation, targets

- Spacing `--space-1`…`--space-8`: 8, 16, 24, 32, 40, 48, 64, 80 px.
- Radius: 8 / 10 / 12 px (`--radius-sm` / `md` / `lg`). No pills.
- Shadows `--shadow-1`, `--shadow-2` are warm-tinted and are never animated, because box-shadow
  transitions repaint and are not compositor-only.
- Targets: `--target-min` 48px; Dot/Dash `--target-morse-min-height` 88px with a 12px gap.

### 5.4 Motion

- Durations: 80 / 150 / 250 / 400 ms.
- `--ease-standard` `cubic-bezier(0.2, 0, 0, 1)`, `--ease-emphasized`
  `cubic-bezier(0.05, 0.7, 0.1, 1)`, `--ease-exit` `cubic-bezier(0.3, 0, 1, 1)`. These follow the
  Material 3 standard, emphasized-decelerate, and standard-accelerate curves.
- Distances and scales are tokens too: `--motion-shift-sm` 8px, `--motion-shift-md` 16px,
  `--motion-lift` −2px, hover scale 1.02, press scale 0.96, panel enter scale 0.96.
- `--transition-interactive` is the one shared transition list for hover, focus, and press. It
  covers background-color, border-color, color, outline-color, transform, and opacity only.
- Primitives `.m-fade-rise`, `.m-panel`, and `.m-route` toggle on a `data-shown` attribute.
  Entering uses `--ease-emphasized` (or `--ease-standard` for routes); leaving uses
  `--ease-exit` at a shorter duration. `visibility` flips with step timing, so hidden content
  leaves the accessibility tree only after it has faded out.
- **Focus ring (refines §2.3):** the ring is a 3px outline that is always present but transparent,
  and its `outline-color` fades in over `--duration-fast` on `:focus-visible`. It fades rather
  than scales, because an outline cannot scale without a pseudo-element, and a pseudo-element ring
  would not work on inputs. In forced-colours mode the outline becomes visible automatically.
- **Reduced motion (refines §2.6):** one override in `motion.css` sets every shift to 0px and
  every scale to 1, and maps `--duration-slow` to `--duration-base`. Opacity and colour
  cross-fades stay, so nothing snaps. The same override applies when `<html data-motion="reduce">`
  is set. That lets the preview test it now, and a user setting can force it later.

### 5.5 Verification

- `npm test` checks the token values, the contrast and CVD thresholds, and every stylesheet under
  `src/ui/`. The stylesheet checks fail on: durations or easing curves outside `motion.css`,
  `transition: all` or transitions on layout properties or box-shadow, raw hex outside
  `tokens.css`, pill radii, and 0ms transitions.
- The throwaway preview (`npm run preview:design`, which opens `/src/ui/preview/index.html`) has
  buttons, Dot/Dash swatches, status cards, a message that fades in, and a panel. Its "Force
  reduced motion" toggle flips `data-motion` so you can compare both modes without dev tools.

### 5.6 Talk screen additions

- **Uncertain word:** dashed underline + a boxed "?" + hidden text "(uncertain)". Never colour alone.
- **Messages:** your side has a thick left bar in the Dot amber and the label "You"; the partner's
  has a thin teal bar and the label "Partner replied". The bar weight and the label carry the
  difference, not the colour. New messages and words use the fade-and-rise primitive.
- **Vibration pulse (refines section 2.5):** the pulse has **no CSS transition**. A transition
  would lag the vibration and break the exact match this preview exists to show. On = filled with
  a symbol and word (· DOT / − DASH); off = outline only. It is hidden from screen readers; the
  panel's text carries the status. This is the one deliberate exception to "nothing changes
  instantly", and the stylesheet audit allows it because it declares no transition at all.
- **Spoken Output Banner:** large, bordered in the primary text colour, always showing the latest
  words whether or not the voice works.
- **Length guidance:** the reply box says the count in words and adds a "!" for long replies.

---

_End of design.md. Implemented starting in plan.md Phase 1, enforced throughout via Phase 17's accessibility audit._
