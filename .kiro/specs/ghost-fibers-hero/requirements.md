# Requirements Document

## Introduction

Replace the Home hero's WebGPU AeroShards backdrop with a plain-DOM port of the React Bits
GhostFibers component (WebGL2). The static backdrop stays. The GhostFibers module is a separate
chunk, loaded on demand only on Home when WebGL2 is available and motion is not reduced. AeroShards,
`vgpu`, and `@vgpu/wgsl` are removed. The upstream source is kept verbatim in
`upstream-ghost-fibers.txt` next to this file.

## Glossary

- **GhostFibers_Module**: `src/ui/components/ghost-fibers.ts` plus `ghost-fibers.css`, exporting `mountGhostFibers(container, options) => () => void`.
- **Hero_Backdrop**: `src/ui/components/hero-backdrop.ts`, which owns the static backdrop and decides whether to load the GhostFibers_Module.
- **Static_Backdrop**: the obsidian glow and `+` marker layer rendered by markup and CSS.
- **Motion_Reduced**: `motionReduced(doc)` from `src/ui/motion/reduced.ts` returns true (system setting or `<html data-motion="reduce">`).
- **On_Demand_Chunk**: built files matching `assets/ghost-fibers-*.js` or `assets/ghost-fibers-*.css`.
- **Precache_Filter**: `isOnDemand` / `precacheUrls` in `src/sw/precache.ts`.
- **Hero_Props**: layers 3, twist 1.2, threads 72, fiberStyle `'dots'`, depthOfField 0.85, hoverEffect `'focus'`, intro true, mouseInteraction true, glowColor from the `--color-accent-primary` token.

## Requirements

### Requirement 1: Faithful port

**User Story:** As a maintainer, I want GhostFibers ported without React and without behaviour changes, so that the hero matches the upstream component.

#### Acceptance Criteria

1. THE GhostFibers_Module SHALL expose every upstream prop as an option with the upstream default value and clamping.
2. THE GhostFibers_Module SHALL use the upstream shader sources, matrix math, bloom chain, and render loop unchanged.
3. WHEN `mountGhostFibers` is called, THE GhostFibers_Module SHALL append a `.ghost-fibers-container` element holding a `.ghost-fibers-canvas` canvas with `aria-hidden="true"` to the given container.
4. IF a WebGL2 context or any shader program is unavailable, THEN THE GhostFibers_Module SHALL remove the elements it added, call the optional `onError` callback, and return a cleanup that does nothing further.
5. WHEN the returned cleanup is called, THE GhostFibers_Module SHALL cancel the animation frame, disconnect both observers, remove all four event listeners, delete all GL resources, and remove the elements it added.
6. THE GhostFibers_Module SHALL carry the React Bits MIT + Commons Clause licence header with a list of changes from the original.

### Requirement 2: Hero loading

**User Story:** As a Home visitor, I want the moving fibers only where they can run and when motion is allowed, so that the page stays usable everywhere.

#### Acceptance Criteria

1. WHILE WebGL2 is available AND Motion_Reduced is false, THE Hero_Backdrop SHALL load the GhostFibers_Module through a dynamic import and mount it on the hero stage with the Hero_Props.
2. IF WebGL2 is unavailable OR Motion_Reduced is true, THEN THE Hero_Backdrop SHALL keep only the Static_Backdrop and leave the GhostFibers_Module unloaded.
3. WHEN Motion_Reduced becomes true while the fibers are live, THE Hero_Backdrop SHALL call the fibers' cleanup and set `data-backdrop="static"`.
4. IF the dynamic import fails or the GhostFibers_Module reports an error, THEN THE Hero_Backdrop SHALL set `data-backdrop="static"` and make no further load attempt for that mount.
5. THE Hero_Backdrop SHALL read the glowColor from the `--color-accent-primary` custom property via `getComputedStyle` at mount time.
6. WHILE the fibers are live, THE Hero_Backdrop SHALL keep the hero copy and buttons above the canvas and receiving pointer events, with `pointer-events: none` on the canvas.

### Requirement 3: Removal and build wiring

**User Story:** As a maintainer, I want the WebGPU path and its dependencies gone, so that the codebase and audit report carry no dead code.

#### Acceptance Criteria

1. THE repository SHALL contain no `aero-shards` source, stylesheet, or test, and no `vgpu` or `@vgpu/wgsl` entry in `package.json` or `package-lock.json`.
2. THE Precache_Filter SHALL classify On_Demand_Chunk paths as on demand and exclude them from the precache list.
3. WHEN `npm run verify:pwa` runs after a build, THE verifier SHALL require an `assets/ghost-fibers-*.js` file and fail if the On_Demand_Chunk is precached or referenced by the entry script.
4. WHEN `npm run perf:report` runs, THE report SHALL list the On_Demand_Chunk separately from the initial load.
5. THE initial production bundle SHALL be under 150 KB gzipped.

### Requirement 4: Documentation

**User Story:** As a judge reading the repo, I want docs that match the shipped hero, so that nothing describes removed code.

#### Acceptance Criteria

1. THE documentation (`THIRD_PARTY_NOTICES.md`, `.kiro/steering/tech.md`, `.kiro/steering/structure.md`, `design.md`, `README.md`) SHALL describe GhostFibers (WebGL2) as the hero and contain no AeroShards, WebGPU-hero, or vgpu references.
2. THE README SHALL state the test count reported by the final `npm test` run.
