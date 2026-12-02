# Requirements Document

## Introduction

The Home page's scroll section (ScrollExpand) scrubs a 300-frame JPG sequence
(`public/sequence/ezgif-frame-001.jpg` to `ezgif-frame-300.jpg`, 1920x1080, 36–88 KB each,
12.5 MB total) as the user scrolls through the pinned section. The component support
(`frames` option in `src/ui/components/scroll-expand.ts`) is written but not yet wired into Home,
tested, excluded from the service worker precache, documented, or committed.

## Glossary

- **ScrollExpand**: the component in `src/ui/components/scroll-expand.ts` that pins the Home
  scroll section and expands its media as the user scrolls.
- **Landing_View**: the Home view in `src/ui/views/landing.ts`.
- **Frame_Sequence**: the 300 JPG files under `public/sequence/`, numbered 001 to 300.
- **Pinned_Progress**: progress `pAll` in [0, 1] through the whole pinned section (expansion
  plus hold, `pinSpan = scrollDistance + holdDistance`).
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
3. WHILE Pinned_Progress is `p`, THE ScrollExpand SHALL show the highest Ready_Frame at or below
   frame `1 + round(p × 299)`.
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
