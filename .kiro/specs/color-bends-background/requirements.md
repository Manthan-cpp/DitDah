# Requirements Document

## Introduction

Below the Home hero, a React Bits ColorBends background fades in as the first history section (the Samuel Morse portrait) slides up, then stays fixed behind the rest of Home: the three history sections and the scroll section. The hero (GhostFibers) is unchanged. ColorBends is ported to plain WebGL without the `three` dependency, loads on demand, and is skipped under reduced motion or without WebGL. The upstream source is kept verbatim in `upstream-color-bends.txt`.

## Glossary

- **ColorBends_Port**: `src/ui/components/color-bends.ts` and `color-bends.css`, the plain-WebGL port exporting `mountColorBends(container, options) => cleanup`.
- **Page_Backdrop**: the loader and fixed layer on Home (in `landing.ts` or `src/ui/components/page-backdrop.ts`) that holds the ColorBends canvas and the dim overlay.
- **Fixed_Layer**: the `position: fixed; inset: 0`, `pointer-events: none`, `aria-hidden="true"` element behind Home content.
- **Dim_Overlay**: a token-based `color-mix` of `--color-bg-base` (55–65%) over the canvas inside the Fixed_Layer.
- **First_History_Section**: the first `.history` section in `src/ui/views/landing.ts` (Samuel Morse portrait).
- **Fade_Tween**: the GSAP ScrollTrigger tween on Fixed_Layer opacity, trigger First_History_Section, `start: 'top bottom'`, `end: 'top top'`, `scrub: true`.
- **Reduced_Motion**: `motionReduced()` / `watchReducedMotion` from `src/ui/motion/reduced.ts`.
- **Precache_Rules**: `isOnDemand` and `precacheUrls` in `src/sw/precache.ts`.
- **Upstream_Shader**: the fragment shader `main()` body in `upstream-color-bends.txt`.

## Requirements

### Requirement 1: Plain-WebGL port

**User Story:** As a maintainer, I want ColorBends without `three`, so that the bundle stays small and dependency-free.

#### Acceptance Criteria

1. THE ColorBends_Port SHALL render with `canvas.getContext('webgl2')`, falling back to `'webgl'`, using GLSL ES 1.00 with `precision highp float;` and a fullscreen quad whose vertex shader sets `vUv = position * 0.5 + 0.5`.
2. THE ColorBends_Port SHALL use a fragment shader `main()` body identical to the Upstream_Shader after whitespace normalisation.
3. THE ColorBends_Port SHALL keep the upstream uniforms, render loop, IntersectionObserver and `visibilitychange` pause, and pointer smoothing with lerp factor 8.
4. THE ColorBends_Port SHALL read pointer movement from `window`.
5. WHEN `mountColorBends` returns a cleanup and the cleanup runs, THE ColorBends_Port SHALL cancel the animation frame, disconnect observers, remove listeners, delete GL resources, and remove the canvas.
6. IF neither WebGL context is available, THEN THE ColorBends_Port SHALL call `onError` and append no canvas.
7. THE ColorBends_Port SHALL carry a React Bits MIT + Commons Clause header like `ghost-fibers.ts`.

### Requirement 2: On-demand loading

**User Story:** As a user on a slow or limited device, I want the effect downloaded only when it can run, so that the install and initial load stay small.

#### Acceptance Criteria

1. WHILE WebGL is available and Reduced_Motion is off, THE Page_Backdrop SHALL load the ColorBends_Port by dynamic import as chunk `assets/color-bends-*`.
2. WHILE WebGL is unavailable or Reduced_Motion is on, THE Page_Backdrop SHALL keep the token page background and load no chunk.
3. WHEN Reduced_Motion turns on while the effect runs, THE Page_Backdrop SHALL tear the effect down.
4. THE Precache_Rules SHALL classify `assets/ghost-fibers-*` and `assets/color-bends-*` `.js`/`.css` files as on demand and leave them out of the precache list.
5. THE `verify:pwa` and `perf:report` scripts SHALL treat `color-bends` chunks as on demand alongside `ghost-fibers`.

### Requirement 3: Placement and fade

**User Story:** As a visitor scrolling Home, I want the background to take over gradually below the hero, so that the change feels smooth.

#### Acceptance Criteria

1. WHILE Home is mounted, THE Page_Backdrop SHALL keep one Fixed_Layer below the content layer.
2. WHEN Home unmounts, THE Page_Backdrop SHALL remove the Fixed_Layer and run the ColorBends_Port cleanup.
3. THE Page_Backdrop SHALL scrub Fixed_Layer opacity from 0 to 1 with the Fade_Tween, animating opacity only.
4. THE `.history` sections and the scroll-section area SHALL have a transparent background, and the hero SHALL keep its opaque background.

### Requirement 4: Settings and readability

**User Story:** As a reader of the history text, I want the background on-brand and dim enough, so that the text stays legible.

#### Acceptance Criteria

1. THE Page_Backdrop SHALL pass rotation 90, speed 0.2, scale 1, frequency 1, warpStrength 1, mouseInfluence 1, noise 0.15, parallax 0.5, iterations 1, intensity 1.5, bandWidth 6, and transparent true.
2. WHEN the Page_Backdrop mounts, THE Page_Backdrop SHALL read the colours `--color-accent-primary`, `--color-accent-secondary`, and `--color-accent-primary-text` with `getComputedStyle`, with no raw hex in source.
3. THE Fixed_Layer SHALL contain the Dim_Overlay above the canvas.
