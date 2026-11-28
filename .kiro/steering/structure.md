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
| 2 | App shell, hash router, route announcer | `src/ui/` |
| 3 | Input event type + pub/sub bus | `src/core/input/` |
| 3 | Pointer adapter (`performance.now()`, pointer capture, stuck-press guard) | `src/adapters/input/` |
| 4 | Dot/Dash buttons, symbol buffer, debug panel | `src/ui/components/` |
| 5 | ITU table, trie, fixed-timing classifier, codec | `src/core/codec/` |
| 6 | Seeded PRNG, impairment models, presets | `src/core/sim/` |
| 7 | Adaptive normalizer | `src/core/normalizer/` |
| 8 | Beam decoder + char n-gram LM asset | `src/core/decoder/` |
| 9 | Eval harness, AAC corpus fixture | `src/core/eval/`, output `docs/accuracy-table.md` |
| 11–12 | TTS adapter, vibration adapter + preview scheduler | `src/adapters/` |
| 13 | Gemini client + Law 1 guard | `src/adapters/llm/`; relay in `functions/` |
| 14 | Session state machine (pure) / SessionStore (localStorage) | `src/core/session/`, `src/adapters/storage/` |

## Tests

- Unit and property tests sit next to the code as `*.test.ts`.
- `tsconfig.core.json` excludes `src/core/**/*.test.ts` (tests import Vitest, which carries
  Node types). Tests are still type-checked by `tsconfig.json`.

## Deployment

- **Host: Cloudflare Pages.** Static Vite build output (`dist/`) served from Pages.
- **Pages Functions** (`functions/`) are used only for the Phase 13 stateless Gemini relay:
  API key in a Pages environment variable, no persistence, per-IP rate limiting.
- Nothing deployment-related is built before the phase that needs it.

## Design notes recorded for later phases

- **Phase 3/4 — silence flush:** The event contract has no "silence" event, so without a next
  press the final letter/word would never commit. Core must expose an explicit time-advance
  input (e.g. `advance(now)`), driven by an adapter timer, that lets gap classification commit
  letter (≈3u) and word (≈7u) boundaries. The same signal drives Phase 4's gap-progress
  indicator. Design it into the Phase 3 contract.
- **Phase 7 — spasm cutoff vs. severe drift:** A genuine dash under `severe` settings
  (+25% fatigue, σ = 0.4) can reach ≈ 3 × 1.25 × 1.4 ≈ 5.25û, above the 4.5û spasm-outlier
  cutoff. Tune the cutoff (or make it relative to the dash estimate) and verify against the
  Phase 6 presets so real dashes are not discarded as spasms.
- **Phase 9 — accuracy-auditor trigger:** Kiro hooks fire on file save / tool use, not on git
  commits. The hook runs on `PostFileSave` for `src/core/**`. Optionally add a git pre-commit
  script that runs the same harness command; document whichever is used.
- **Phase 13 — Gemini privacy notice:** Free-tier Gemini API terms may allow Google to use
  prompts and responses to improve its products. Verify the current terms in Phase 13 and show a
  clear notice before phrase prediction is first enabled (decoded text and recent turns leave
  the device). BYOK paid keys may have different terms; say so accurately.