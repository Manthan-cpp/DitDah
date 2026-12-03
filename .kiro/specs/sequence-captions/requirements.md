# Requirements Document

## Introduction

Home's scroll section (ScrollExpand) opens a frame to full bleed and scrubs a 300-frame image sequence. This feature makes the section title smaller and adds three captions over the sequence, one per 100-frame window, each revealed with a vanilla port of React Bits ScrambledText. The sequence must stay clearly visible behind the captions.

## Glossary

- **ScrambledText**: the vanilla port in `src/ui/components/scrambled-text.ts` of React Bits ScrambledText (upstream source in `upstream-scrambled-text.txt`).
- **ScrollExpand**: `src/ui/components/scroll-expand.ts`, Home's scroll section component.
- **Wanted_Frame**: the 1-based frame index ScrollExpand wants to show for the current scroll position (1–300).
- **Expanded**: the ScrollExpand state where expansion progress p ≥ 1.
- **Caption_Controller**: the code that picks and shows the active caption (`src/ui/components/sequence-captions.ts`).
- **Active_Caption**: the caption the Caption_Controller shows; none, 1, 2 or 3.
- **Reduced_Motion**: true when `motionReduced()` from `src/ui/motion/reduced.ts` reports reduced motion (OS setting or the "Always reduce motion" setting).
- **Scrim**: a soft gradient behind a caption made from `--color-bg-base` with `color-mix`, fading to transparent.

## Requirements

### Requirement 1: ScrambledText port

**User Story:** As a developer, I want a faithful vanilla port of ScrambledText, so that captions decode with the upstream effect and no React.

#### Acceptance Criteria

1. THE ScrambledText SHALL export `mountScrambledText(container, options)` returning `{ play(), reset(), destroy() }`.
2. THE ScrambledText SHALL use the upstream defaults, falloff, wave, effect math and SplitText/ScrambleTextPlugin calls unchanged.
3. THE ScrambledText SHALL render a visually hidden copy of the text and mark the split text `aria-hidden="true"`.
4. WHERE `intro` is `'view'`, THE ScrambledText SHALL play the decode intro when the root enters the viewport.
5. WHERE `intro` is `'manual'`, THE ScrambledText SHALL play the decode intro only when `play()` is called.
6. WHILE Reduced_Motion is true, THE ScrambledText SHALL show the text plainly with no intro tweens and no pointer effects.
7. WHEN `destroy()` is called, THE ScrambledText SHALL remove listeners and observers, kill its tweens, and revert the split.
8. THE gsap module `src/ui/motion/gsap.ts` SHALL register SplitText and ScrambleTextPlugin once.

### Requirement 2: Frame hook

**User Story:** As a developer, I want ScrollExpand to report the wanted frame, so that captions can follow the sequence.

#### Acceptance Criteria

1. WHERE `frames.onFrame` is given, WHEN the Wanted_Frame or the Expanded state changes, THE ScrollExpand SHALL call `onFrame(wanted, expanded)` once per change.
2. WHERE `frames.onFrame` is not given, THE ScrollExpand SHALL behave as before, and the existing ScrollExpand tests SHALL pass unchanged.

### Requirement 3: Caption selection and transitions

**User Story:** As a visitor, I want short captions that follow the sequence, so that I understand who DitDah is for.

#### Acceptance Criteria

1. WHILE ScrollExpand is not Expanded, THE Caption_Controller SHALL show no caption.
2. WHILE ScrollExpand is Expanded, THE Caption_Controller SHALL make caption 1 active for Wanted_Frame 1–100, caption 2 for 101–200, and caption 3 for 201–300.
3. THE Caption_Controller SHALL show caption 1 as "For someone with ALS or locked-in syndrome: the taps are decoded and read out to the person beside them."
4. THE Caption_Controller SHALL show caption 2 as two parts, left "For a deafblind user:" and right "the partner types a reply, and it plays back as Morse vibration."
5. THE Caption_Controller SHALL show caption 3 as "For anyone with only one reliable movement: one input is all DitDah needs."
6. WHEN a caption becomes active, THE Caption_Controller SHALL fade it in while rising 12px over about 0.5 s and call `play()` on its ScrambledText instances.
7. WHEN a caption stops being active, THE Caption_Controller SHALL fade it out while drifting up over about 0.4 s and then call `reset()`.
8. WHEN the Active_Caption changes before a transition ends, THE Caption_Controller SHALL kill or overwrite the running tweens so that only the new Active_Caption ends visible, in both scroll directions.
9. WHILE Reduced_Motion is true, THE Caption_Controller SHALL switch captions with a plain opacity change and no scramble.
10. THE Caption_Controller SHALL mount each ScrambledText with effect 'scramble', radius 100, strength 1, trail 0.6, duration 1.2, speed 0.5, scrambleChars '.:', clickBurst true, intro 'manual'.

### Requirement 4: Layout and readability

**User Story:** As a visitor, I want the captions readable without hiding the sequence, so that the section looks clean.

#### Acceptance Criteria

1. THE captions SHALL use `--font-display` at about `clamp(1rem, 0.75rem + 0.9vw, 1.5rem)`, line-height 1.5, max-width about 30ch, `--color-text-primary` and `--hero-text-shadow`.
2. THE Caption_Controller SHALL place a Scrim of about 45–55% `--color-bg-base` only behind the Active_Caption's region.
3. THE captions SHALL sit inside the ScrollExpand stage above the media and below the header, with `pointer-events` only on the text.
4. THE captions SHALL be inset by `--page-edge` and clear the header height: caption 1 top-left, caption 2 left and right halves on one level with the right half right-aligned, caption 3 left-middle.
5. WHILE the viewport is 390x844, THE captions SHALL sit at the top and bottom inside the frame with smaller type.
6. THE Home scroll title SHALL be sized about `clamp(1.25rem, 0.8rem + 1.8vw, 2.5rem)` with max-width about 22ch.
7. WHILE ScrollExpand is Expanded, THE Home scroll title SHALL be hidden so that the title and captions do not overlap.
8. THE caption and title styles SHALL use design tokens only.

### Requirement 5: Bundle and documentation

**User Story:** As a maintainer, I want the bundle budget kept and the docs current, so that the project stays honest.

#### Acceptance Criteria

1. THE production entry bundle SHALL stay under 150 KB gzipped, with the captions module loaded by dynamic import when that is needed to stay under budget.
2. THE repository SHALL document the port in `THIRD_PARTY_NOTICES.md`, the plugins in `tech.md`, the module in `structure.md`, a note in `design.md` §5.9, and the new test count in `README.md`.
