---
inclusion: always
---

# Project Structure

## Directory boundaries (locked in Phase 0)

```text
/
├── plan.md, design.md, system-design.md   # authoritative planning docs (stay at root)
├── LICENSE                                 # MIT
├── index.html                              # Vite entry (created in Phase 2, not before)
├── src/
│   ├── core/        # PURE TypeScript. Zero DOM, browser globals, timers, or network (Law 2)
│   ├── adapters/    # Thin shells over browser/OS APIs: pointer input, clock, TTS,
│   │   │            # vibration, storage (SessionStore), BroadcastChannel
│   │   └── llm/     # Phase 13 Gemini client (dsp-conventions.md applies here: Law 1)
│   └── ui/          # Views, components, styles, design tokens
├── functions/       # Cloudflare Pages Functions — Phase 13 stateless Gemini relay only
├── docs/            # Generated artifacts (e.g. docs/accuracy-table.md from Phase 9)
├── scripts/         # Small Node build/check scripts (e.g. typecheck-core.mjs)
└── .kiro/           # steering/, specs/, hooks/ — tracked in git, graded by judges
```

Directories are created by the phase that first needs them, not in advance.

## Dependency direction (one way only)

```text
ui  ──▶  adapters  ──▶  core
ui  ─────────────────▶  core
```

- `core` imports nothing from `adapters` or `ui` (enforced by Biome + `tsconfig.core.json`).
- `adapters` may import `core` types and functions; never `ui`.
- `ui` composes adapters and core. Morse tables and decoding logic never live in `ui`.

## Planned module map (filled in by the phase that builds each)

| Phase | Module | Location |
|---|---|---|
| 1 | Design tokens, motion primitives | `src/ui/styles/` |
| 1 | Throwaway design preview (`npm run preview:design`; removed once real screens exist) | `src/ui/preview/` |
| 2 | Route table + pure `resolveHash` | `src/ui/router/routes.ts` |
| 2 | `hashchange` listener, canonical-hash rewriting | `src/ui/router/hash-router.ts` |
| 2 | Shell: nav, view swap, title, focus, live announcer | `src/ui/shell/shell.ts` |
| 2 | View templates (one `<h1 id="{route}-title" tabindex="-1">` each) | `src/ui/views/` |
| 2 | Buttons/cards; shell and view layout | `src/ui/styles/components.css`, `src/ui/styles/shell.css` |
| 3 | Input event type, pub/sub bus, gap tracker (silence flush), symbol draft | `src/core/input/` |
| 3 | Press-key adapter (pointer + Space/Enter, capture, discard policy) | `src/adapters/input/pointer-key.ts` |
| 3 | Monotonic clock, haptic tick | `src/adapters/clock.ts`, `src/adapters/haptics.ts` |
| 4 | Dot/Dash keys, input readout + gap bar, debug panel (`?debug`) | `src/ui/components/` |
| 5 | ITU table (`char-table.ts`), trie, text codec, fixed-timing classifier (`timing.ts`) | `src/core/codec/` |
| 6 | Mulberry32 + Box-Muller PRNG, five impairment models, versioned presets, `simulate`, overlay data | `src/core/sim/` |
| 7 | Soft confidence bands, EWMA normalizer, calibration median + steps | `src/core/normalizer/` |
| 8 | Beam decoder; char trigram LM (`lm-corpus.txt` -> `lm-model.json`, built by `npm run build:lm`) | `src/core/decoder/` |
| 9 | Eval harness, pipelines, metrics; `aac-corpus.json` (results) and `dev-corpus.json` (tuning only) | `src/core/eval/`; scripts in `scripts/`; output `docs/accuracy-table.md`, `docs/tuning.md` |
| 10 | Calibration flow (`#/calibrate`), timing profile store | `src/ui/views/calibrate.ts`, `src/adapters/storage/profile-store.ts` |
| 11–12 | TTS adapter, vibration adapter + preview scheduler | `src/adapters/` |
| 13 | Gemini client + Law 1 guard | `src/adapters/llm/`; relay in `functions/` |
| 14 | Session state machine (pure) / SessionStore (localStorage) | `src/core/session/`, `src/adapters/storage/` |

## Routing

- Hash-based: `#/`, `#/calibrate`, `#/talk`, `#/settings`, `#/about`. Non-canonical hashes
  (case, trailing slashes, query strings) are rewritten with `history.replaceState`; unknown
  `#/…` paths show Home and announce "Page not found". Plain anchors like `#main` are not routes.
- The skip link is handled in `shell.ts` (it focuses the current view's `<h1>`), because its
  `#main` href would otherwise look like a navigation.
- The `md` (≥ 900px) Talk layout is a two-column grid: sender pane and partner pane. Below that,
  only the sender pane shows. This is the slot for the two-device demo mode.

## Tests

- Unit and property tests sit next to the code as `*.test.ts`. Node is the default test
  environment; DOM tests opt in with `// @vitest-environment happy-dom` on their first line.
- `tsconfig.core.json` excludes `src/core/**/*.test.ts` (tests import Vitest, which carries
  Node types). Tests are still type-checked by `tsconfig.json`.

## Deployment

- **Host: Cloudflare Pages.** Static Vite build output (`dist/`) served from Pages.
- **Pages Functions** (`functions/`) are used only for the Phase 13 stateless Gemini relay:
  API key in a Pages environment variable, no persistence, per-IP rate limiting.
- Nothing deployment-related is built before the phase that needs it.

## Design notes recorded for later phases

- **Silence flush (built):** `createGapTracker` in `src/core/input/gap-tracker.ts` turns silence
  into letter (3u) and word (7u) commits via `advance(now)`; the Talk readout drives it per frame.
  The normalizer will call `setUnitMs`. Contract: `.kiro/specs/input-abstraction-layer/`.
- **App input bus:** `src/main.ts` creates one bus, passed to views as `ctx.inputBus`. Decoding
  stages subscribe to it; they must not create their own.
- **Debug mode:** add `?debug` before the hash (`/?debug#/talk`) to show the raw event panel.
- **Spasm cutoff (resolved):** `SPASM_OUTLIER_UNITS = 6` (not 4.5). A spasm-length press is
  still decoded as a dash but never trains the EWMA. A test checks that no genuine severe-preset
  dash crosses the cutoff.
- **accuracy-auditor (wired):** `PostFileSave` on `src/core/**/*.ts` runs `npm run eval:accuracy`
  (about 4 s). Kiro hooks fire on save and tool use, not git commits, so no pre-commit script.
- **Timing profile:** `ctx.profile` (`ProfileStore`, localStorage key `ditdah.profile`,
  `schemaVersion: 1`) holds `{ unitMs, calibrated }`. The session store should extend this, not
  replace it. Talk reads `unitMs` for its silence deadlines.
- **Live decoding not wired yet:** Talk still shows raw symbols. The streaming beam decoder
  (`createBeamDecoder`) exists for the speech/session stages to subscribe to `ctx.inputBus`.
- **Phase 13 — Gemini privacy notice:** Free-tier Gemini API terms may allow Google to use
  prompts and responses to improve its products. Verify the current terms in Phase 13 and show a
  clear notice before phrase prediction is first enabled (decoded text and recent turns leave
  the device). BYOK paid keys may have different terms; say so accurately.