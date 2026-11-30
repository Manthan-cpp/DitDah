---
inclusion: fileMatch
fileMatchPattern: ["src/ui/**", "src/adapters/**", "index.html", "**/*.css"]
---

# Accessibility Rules

The people this tool is for may not see well, may not hear, and may not move precisely.
These rules are requirements, not polish. Every screen was audited against them and they are now
checked by tests: `src/ui/a11y.test.ts` (landmarks, names, keyboard order, announcements, reduced
motion), `src/ui/a11y-styles.test.ts` (touch targets, focus rings, reduced-motion coverage, text
size), and `src/ui/styles/tokens.test.ts` (contrast, colour-vision simulation). A failure is fixed in
source, not logged as a known issue. **Not verified:** no real screen reader (NVDA, VoiceOver,
TalkBack) or switch device has been run against the app.

## Touch targets

- Every interactive element: at least **48×48 px**.
- Dot and Dash buttons: much larger (target ≥ 88 px tall), split horizontally with a dead-zone
  gap of at least 12 px, placed in the lower thumb zone on the base mobile layout.
- Fixed/bottom-docked controls include `env(safe-area-inset-*)` padding.

## Contrast

- Body text: at least **4.5:1** against its actual background.
- Large text and icons / non-text UI: at least **3:1**.
- Check measured, rendered token pairs, not assumptions.
- Borders of inputs, ghost buttons, and progress steps use `--color-border-control` (3:1 or more on
  every surface). `--color-border-subtle` is under 3:1 on purpose, so it is for decoration only.
- Dot (electric violet `#5324f8`) vs. Dash (soft lavender `#b69cd0`) keys must be verified
  distinguishable (CIE76 ΔE ≥ 30) under protanopia, deuteranopia, and tritanopia simulation, at
  rest, hover, and press.
- Electric violet is a fill only: it is 2.6:1 on obsidian, so text, icons, and borders on dark
  surfaces use `--color-accent-primary-text`. A stylesheet test enforces this.

## Never color alone

- No state or meaning is conveyed by color alone. Pair color with a shape, icon, or text label.
- Dot shows `·` and the word "DOT"; Dash shows `−` and the word "DASH".
- Success/warning/danger and low-confidence words carry an icon or a non-color cue (e.g. a dashed
  underline plus an uncertainty icon).

## Screen readers

- Every interactive element has an accessible name (visible label or `aria-label`).
- Landmarks: `header`, `nav`, `main`.
- Route changes update `document.title`, move focus to the new view's heading, and announce via an
  `aria-live="polite"` region.
- New decoded messages and calibration prompts announce via `aria-live="polite"`. The transcript
  list itself is not live; a separate visually hidden polite region announces only new turns, and
  only one side of the split screen announces. Use
  `aria-live="assertive"` only for critical errors.
- The "Skip calibration" action must be reachable and announced, not only visually obvious.

## Keyboard and switch access

- Every control is reachable and operable with Tab / Shift+Tab / Enter / Space, in a logical order.
- No keyboard traps (including modals and the calibration overlay). Escape closes the privacy
  panel and the reset question without acting.
- Focus indicator always visible on keyboard focus; never `outline: none` without a replacement.
  Focus rings transition in over `--duration-fast`; they never snap or get suppressed.

## Motion

- Every animation and transition respects `prefers-reduced-motion: reduce` and the app's own
  "Always reduce motion" setting (`prefs.reduceMotion`, `<html data-motion="reduce">`, set by
  `src/ui/motion-pref.ts`), handled once centrally in the token/base layer (remove
  translate/scale; at most an opacity cross-fade). The vibration pulse has no transition on
  purpose: it must follow the vibration exactly.
- Animate only `transform`, `opacity`, and non-layout colour properties.

## Feedback channels

- Haptics (`navigator.vibrate`) are a progressive enhancement. Missing support (iOS Safari) is not
  an error; visual acknowledgment alone must be sufficient.
- Speech output always has a visual equivalent (decoded text on screen), and an "Enable voice"
  unlock when autoplay policy blocks audio.
- Text size floor 16 px; body line-height ≥ 1.5.