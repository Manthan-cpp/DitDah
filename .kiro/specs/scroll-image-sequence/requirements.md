# Requirements Document

## Introduction

The Home page's scroll section (ScrollExpand) scrubs a 300-frame JPG sequence
(`public/sequence/ezgif-frame-001.jpg` to `ezgif-frame-300.jpg`, 1920x1080, 36–88 KB each,
12.5 MB total) as the user scrolls through the pinned section. The component support
(`frames` option in `src/ui/components/scroll-expand.ts`) is written but not yet wired into Home,
tested, excluded from the service worker precache, documented, or committed.

Update (after commit ee09540): the first version advanced frames across the whole pin, so the
sequence played while the media was still expanding. Requirement 5 changes this: frame 1 stays
on screen until the media fills the screen, and the sequence scrubs only during the hold phase
that follows.

Update (after commit fac1466): on Home the scrub starts the moment the media fills the screen and
runs 300 frames over about 2.5 screen heights (about 6.7 px per frame on an 800 px screen), which
is too fast for an average scrolling pace. Requirement 6 adds a short pause on frame 1 after full
expansion and spreads the scrub over 6 screen heights on Home.

## Glossary

- **ScrollExpand**: the component in `src/ui/components/scroll-expand.ts` that pins the Home
  scroll section and expands its media as the user scrolls.
- **Landing_View**: the Home view in `src/ui/views/landing.ts`.
- **Frame_Sequence**: the 300 JPG files under `public/sequence/`, numbered 001 to 300.
- **Pinned_Progress**: progress `pAll` in [0, 1] through the whole pinned section (expansion
  plus hold, `pinSpan = scrollDistance + holdDistance`).
- **Expansion_Progress**: progress `p = clamp(pAll × pinSpan / scrollSpan, 0, 1)` of the media
  growing to full screen; `p = 1` means the media fills the screen.
- **Hold_Progress**: progress `q` in [0, 1] through the hold phase that follows full expansion,
  `q = clamp((pAll × pinSpan − scrollSpan) / holdSpan, 0, 1)` with `holdSpan = max(0, holdDistance)`;
  when `holdSpan` is 0, `q` is 1 once `p` reaches 1 and 0 before that. Requirement 6 refines this
  with Scrub_Delay: `q = scrubSpan > 0 ? clamp((pAll × pinSpan − scrollSpan − delay) / scrubSpan, 0, 1)
  : (pAll × pinSpan ≥ scrollSpan + delay ? 1 : 0)`, with `scrubSpan = holdSpan − delay`. With a
  Scrub_Delay of 0 this equals the earlier definition.
- **Scrub_Delay**: the optional `frames.delay` value, in screen heights (default 0), clamped to
  [0, holdSpan]. After full expansion, frame 1 stays on screen for this distance before the
  sequence starts to scrub.
- **Scrub_Span**: `holdSpan − delay`, the scroll distance in screen heights over which the
  sequence runs from frame 1 to frame 300.
- **Ready_Frame**: a frame whose image has loaded and decoded; frame 1 is ready from the start.
- **Reduced_Motion**: `prefers-reduced-motion: reduce` or `<html data-motion="reduce">`.
- **Precache_List**: the URL list produced by `precacheUrls` in `src/sw/precache.ts` and stamped
  into `dist/sw.js`.

## Requirements

### Requirement 1: Home shows the sequence

**User Story:** As a visitor, I want the Home scroll section to play the image sequence as I
scroll, so that the section shows motion tied to my scrolling.

#### Acceptance Criteria

1. THE Landing_View SHALL pass `frames: { count: 300, url }` to ScrollExpand, where `url(i)`
   returns `/sequence/ezgif-frame-NNN.jpg` with `i` zero-padded to three digits.
2. THE Landing_View SHALL set the media's initial `src` to `/sequence/ezgif-frame-001.jpg`.
3. WHILE Hold_Progress is `q`, THE ScrollExpand SHALL show the highest Ready_Frame at or below
   frame `1 + round(q × 299)`. (Updated: this criterion first mapped frames across the whole pin
   with `1 + round(pAll × 299)`, which advanced frames during expansion. Requirement 5 supersedes
   that mapping.)
4. WHEN Pinned_Progress reaches 1, THE ScrollExpand SHALL show frame 300 and stay on frame 300
   for further scrolling.
5. WHERE the `frames` option is absent, THE ScrollExpand SHALL show the image given by `src`.

### Requirement 2: Reduced motion and cleanup

**User Story:** As a visitor who reduces motion, I want a still image and no background
downloads, so that the page neither animates nor spends my data.

#### Acceptance Criteria

1. WHILE Reduced_Motion is on, THE ScrollExpand SHALL show frame 1 and start no frame preloads.
2. WHEN Reduced_Motion turns off, THE ScrollExpand SHALL start preloading the Frame_Sequence.
3. WHEN ScrollExpand is cleaned up, THE ScrollExpand SHALL stop starting new frame loads and
   release the images it holds.

### Requirement 3: Offline cache size

**User Story:** As a visitor installing the app, I want the 12.5 MB sequence left out of the
install download, so that installing stays light.

#### Acceptance Criteria

1. THE Precache_List SHALL exclude every path under `sequence/`.
2. WHEN `npm run verify:pwa` runs after `npm run build`, THE build check SHALL pass.

### Requirement 4: Shipping

**User Story:** As a maintainer, I want the change tested, documented, and committed, so that the
repository reflects the real system.

#### Acceptance Criteria

1. THE repository SHALL pass `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
2. THE production initial bundle SHALL stay below 150 KB gzipped.
3. THE docs (`scroll-expand.ts` header, `design.md` §5.9, README test count, `structure.md`
   module map) SHALL describe the image sequence.
4. WHEN the change is committed, THE commit SHALL include `public/sequence/` and describe the
   change without phase numbers.

### Requirement 5: Sequence waits for full expansion

**User Story:** As a visitor, I want the section to fill the screen before the sequence starts
playing, so that the expanding image is a still first frame and the motion begins only once it
takes over the screen.

#### Acceptance Criteria

1. WHILE Expansion_Progress is below 1, THE ScrollExpand SHALL show frame 1.
2. WHEN Expansion_Progress reaches 1 and the user keeps scrolling, THE ScrollExpand SHALL advance
   the shown frame according to Hold_Progress, so that the first frame change happens only after
   Expansion_Progress reaches 1.
3. WHEN the user scrolls to the end of the pinned section, THE ScrollExpand SHALL show frame 300.
4. THE ScrollExpand SHALL show a frame index that does not decrease as the scroll position
   increases.
5. THE Landing_View SHALL pass `holdDistance: 2.5` to ScrollExpand, giving about 2.5 screen
   heights of scrubbing after full expansion.
6. WHERE the `frames` option is absent, THE ScrollExpand SHALL keep its default `holdDistance`
   of 0.35 screen heights.
7. WHILE the hold phase runs, THE ScrollExpand SHALL keep the title and overlay behaviour it had
   before this change.
8. WHEN ScrollExpand mounts and Reduced_Motion is off, THE ScrollExpand SHALL start preloading the
   Frame_Sequence in the background during expansion.

### Requirement 6: Pause and pace

**User Story:** As a visitor scrolling at an average pace, I want a short pause after the section
fills the screen and a slower sequence, so that I see the full-screen still before the motion
starts and the frames do not rush past.

#### Acceptance Criteria

1. THE ScrollExpand SHALL accept an optional `frames.delay` value in screen heights, with a
   default of 0.
2. THE ScrollExpand SHALL clamp Scrub_Delay to the range [0, holdSpan].
3. WHILE the scroll position within the pin is below the expansion end plus Scrub_Delay, THE
   ScrollExpand SHALL show frame 1.
4. WHEN the scroll position within the pin passes the expansion end plus Scrub_Delay, THE
   ScrollExpand SHALL advance the shown frame according to Hold_Progress over Scrub_Span, so that
   the first frame change happens only after the expansion end plus Scrub_Delay.
5. WHERE Scrub_Span is 0, THE ScrollExpand SHALL show frame 300 once the scroll position within the
   pin reaches the expansion end plus Scrub_Delay, and frame 1 before that.
6. WHERE Scrub_Delay is 0, THE ScrollExpand SHALL show the same frame for every scroll position as
   the Requirement 5 mapping.
7. THE Landing_View SHALL pass `holdDistance: 6.5` and `frames.delay: 0.5` to ScrollExpand, giving
   half a screen height of pause on frame 1 and 6 screen heights of scrubbing (4800 px, 16 px per
   frame, on an 800 px screen).
8. THE ScrollExpand SHALL keep frame 1 at rest, during expansion, during Scrub_Delay, and under
   Reduced_Motion; start preloading at mount when Reduced_Motion is off; stay on frame 300 after
   the pin end; and keep the title and overlay behaviour and the component defaults for callers
   without `frames`.
