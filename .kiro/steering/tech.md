---
inclusion: always
---

# Tech Stack & Non-Negotiable Laws

## Locked stack (decided in Phase 0 — do not change without an explicit decision)

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript 7 (strict) | `noUncheckedIndexedAccess`, `verbatimModuleSyntax` on |
| Build / dev server | Vite 8 | Vanilla SPA. **No UI framework** (no React/Vue/Svelte) |
| Routing | Hash-based view switching (`#/`, `#/transmit`, `#/receive`, `#/history`) | Works on static hosting and under a service worker with no rewrites |
| Tests | Vitest 5, always `vitest --run` (never watch mode) | `npm test` |
| DOM tests | happy-dom (dev only), opted into per file | Shell focus/title/announcement tests |
| Node scripts | tsx (dev only) | Runs `scripts/*.ts` against the TypeScript core (eval, tuning, LM build) |
| Property-based tests | fast-check 4 | Every generator seeded and the seed reported (Law 5) |
| Lint + format | Biome 2 | `npm run lint` / `npm run lint:fix`. Markdown is excluded from Biome |
| Package manager | npm | Commit `package-lock.json` |
| Runtime | Node 24 LTS (`.nvmrc`) | Evaluation harness runs core code directly in Node |
| Hosting | Vercel (`dist/` + `api/predict.mjs` built by `npm run build:api`) or Cloudflare Pages (`functions/`) | See `structure.md`, `vercel.json`, and `functions/README.md` |
| Speech | Web Speech API (`speechSynthesis`) | No paid cloud TTS |
| Haptics | Web Vibration API, sent as patterns of at most 89 entries | Progressive enhancement; unsupported on iOS Safari; optional Web Audio tone as a preview |
| LLM | Google Gemini (free tier), phrase suggestions only | Through the relay or the user's own key, never a bundled key |

Add a runtime dependency only when a phase genuinely needs it; prefer small, dependency-free
modules. Runtime dependencies: `lenis` (MIT, smooth wheel scrolling) and `gsap` with ScrollTrigger
(GSAP "Standard no charge" licence: the menu timeline, the Home hero entrance, the Home
history section's word-by-word scroll reveal, and the Home scroll section and its word-reveal
captions; ScrollTrigger is registered in `src/ui/motion/gsap.ts`), both in the main bundle and switched off under reduced motion. The Home hero's WebGL2 GhostFibers
backdrop needs no dependency; it loads through a dynamic import as its own chunk, so it is never
in the initial bundle. The same holds for Home's ColorBends page backdrop below the hero: it is
ported to raw WebGL without `three` and loads as its own on-demand chunk.
The ported `src/ui/components/ghost-fibers.ts` is third-party code under the React Bits licence
(MIT + Commons Clause, see `THIRD_PARTY_NOTICES.md`), as are the other React Bits ports
(`color-bends.ts` with `color-bends.css`, `scroll-expand.ts`, `staggered-menu.ts`, and `scroll-reveal.ts` with `scroll-reveal.css`); Biome's `noNonNullAssertion` is off for that
one file, because it keeps the upstream index arithmetic under `noUncheckedIndexedAccess`.
Target production bundle < 150 KB gzipped excluding LM weights and icons; the measured size is in
`docs/performance.md`.

## Commands

- `npm run lint` — Biome check (lint + format + import order)
- `npm run lint:fix` — apply safe fixes and formatting
- `npm run typecheck` — core (no DOM types), then `functions/tsconfig.json` (Workers types), then `tsconfig.tools.json` (build scripts and service worker code), then the app
- `npm test` — Vitest single run
- `npm run build` — runs `npm run typecheck`, `npm run build:api` (emits `api/predict.mjs`), then Vite production build to `dist/` (a Vite plugin also writes
  `dist/sw.js` with a content-hash cache version)
- `npm run eval:accuracy` — regenerate `docs/accuracy-table.md` (also run by the accuracy-auditor hook)
- `npm run eval:tune` — sweep decoder/normalizer settings on the dev corpus, writes `docs/tuning.md` (~30 s)
- `npm run build:icons` — regenerate `public/icons/*` (PNG encoder in `scripts/make-icons.ts`)
- `npm run verify:pwa` — after `npm run build`, check `dist/` has the manifest, icons, a stamped `sw.js`, and the language model; `/api/` must not be precached
- `npm run perf:report` — regenerate `docs/performance.md` (decoder latency cold/warm, per-press time, gzipped bundle; run `npm run build` first)
- `npm run build:lm` — retrain `src/core/decoder/lm-model.json` from `lm-corpus.txt`
- `npm run dev` — dev server (run manually in a terminal; it does not exit)
- `npm run preview:design` — dev server opened on the throwaway design-token preview page

`typecheck:core` runs `scripts/typecheck-core.mjs`, which skips with a message until `src/core/`
contains a `.ts` file (plain `tsc` would fail with TS18003, "No inputs were found").

## The Laws (from `system-design.md` §1.2 — violating one is an architecture bug)

**Law 1 — Timing never reaches the LLM.** `timestamp`, `duration`, gaps, the EWMA unit û, and any
other raw timing value MUST NEVER be serialized into an LLM prompt or request, in any phase, for
any feature. The LLM receives decoded UTF-8 text and conversation turns only. `assertPredictionInput`
(`src/core/predict/contract.ts`) enforces this at runtime, a structural test forbids the imports,
and request-capture tests check what is actually sent. Reason: Morse timing → text is a statistical signal
problem; LLMs reason over tokens, not millisecond time series.

**Law 2 — `src/core/` is pure.** Codec, simulator, normalizer, decoder, and evaluation logic are
deterministic and side-effect-free, with zero DOM, browser-global (`window`, `navigator`,
`localStorage`, `performance`, timers), or network usage. Clocks, storage, audio, vibration,
and network live in `src/adapters/`. Enforced by:
- `tsconfig.core.json` (`"lib": ["ES2022"]`, `"types": []`) — browser globals don't type-check.
- Biome override on `src/core/**` — `noRestrictedImports` blocks `adapters`/`ui` imports and
  `noRestrictedGlobals` blocks browser globals, `Date`, and timers.

**Law 3 — Monotonic clock.** Durations and gaps come from `performance.now()` (in adapters), never
`Date.now()`.

**Law 4 — `inputId` preserves channel identity.** Every event is
`{ timestamp, duration, inputId }`.
- 2-key mode (`key-dot`, `key-dash`): **`inputId` decides dot vs. dash** with probability 1.0.
  The adaptive normalizer governs only inter-symbol, letter, and word **gaps**.
- 1-key mode (`key-single`) and full-timing simulation (`sim-impairment`): the normalizer
  classifies **both** press `duration` (dot vs. dash) and gaps.
- Never add a `buttonType` field to the event; `inputId` carries channel identity.

**Law 5 — Seeded randomness.** Every stochastic component takes an explicit PRNG seed. No
unseeded `Math.random()` in core simulation or evaluation.

**Law 6 — Local-first.** Encode, decode, calibration, TTS, vibration, and persistence run fully
offline. Only phrase prediction (`/api/predict` or the user's own key) uses the network; the service
worker never touches `/api/`.

**Law 7 — Explicit confirmation.** No AI prediction is spoken or sent without user visibility and
the confirmation appropriate to its layer. LLM suggestions require an explicit accept.

## Secrets (system-design.md §2.2)

- A Gemini API key MUST NEVER be committed or appear in client source or bundles.
- Public demo: a stateless serverless relay (`api/predict.mjs` on Vercel, backed by `functions/lib/predict-handler.ts`) holds the key in an environment
  variable, persists nothing, and rate-limits per IP.
- Local/judge use: optional bring-your-own-key field stored only on the device.
- `.env*` and `.dev.vars` are gitignored; only `.env.example` (no real values) may be committed.

## Working rules

- One phase at a time, in order (`plan.md`). Re-read `system-design.md` §1–2 and the phase's
  section before starting it. Stop after the phase and wait for an explicit "go".
- If `plan.md` and `system-design.md` conflict, stop and surface it. `system-design.md` Law 4
  overrides `plan.md` Phase 3 step 1's "duration alone" wording.
- Problems found in an earlier phase's output are reported by phase, not silently patched.
- Commit messages, tags, and branches MUST NEVER mention phase numbers. Describe the change
  itself (e.g. "Design tokens and motion primitives"), not where it sits in the plan.
