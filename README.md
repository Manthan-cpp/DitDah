<div align="center">

# DitDah — *"One Bit, Full Voice."*

**Speak in dots and dashes.** Two-way adaptive Morse code communication for people who can reliably control a single tap, key, or switch.

[![Kiroween Hackathon 2026](https://img.shields.io/badge/Kiroween%20Hackathon%202026-Resurrection%20Track-7c5cff?style=for-the-badge)](https://devpost.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-success.svg?style=for-the-badge)](LICENSE)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7.0-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](tsconfig.json)
[![Offline PWA](https://img.shields.io/badge/PWA-Offline%20Ready-5a0fc8?style=for-the-badge)](src/sw/precache.ts)
[![Zero Secrets Client](https://img.shields.io/badge/Law%201-Timing%20Isolated-111827?style=for-the-badge)](src/core/predict/contract.ts)

<br />

![DitDah — One Tap. Full Voice.](docs/images/top.jpg)

</div>

---

## The Problem

Imagine waking up with full awareness, thoughts, and urgency — while illness, injury, or dual sensory loss leaves you able to move only one finger, eyelid, or assistive switch. No fluent speech. No smartphone QWERTY keyboard. No visual screen-reader menus when both sight and fine motor control are gone.

Most AAC tools either force users through agonizing slow on-screen scanning grids or assume machine-steady millisecond timing that falls apart under real human fatigue, tremor, and involuntary spasms. Yet long before touchscreens, human communication crossed continents over **one single wire** of on and off pulses: Morse code (first public message on 24 May 1844; retired as a mandatory maritime distress mode on 1 February 1999). Earlier accessibility apps resurrected Morse, but stopped at rigid fixed timers without adaptive decoding, offline error recovery, or context-aware AI completion.

> **Read this first — honest scope & claims:**
> - **AI-assisted texting rate, not real-time voice.** No words-per-minute claim is made anywhere; typing speed has not yet been measured with real users.
> - **All impaired-user timing data is synthetic.** Because no public dataset of impaired Morse timing exists, every accuracy metric comes from a seeded impairment simulator (`src/core/sim/` modeling jitter, fatigue, tremor, spasms, and missed/doubled taps).
> - **Offline & hardware boundaries.** Decoding, TTS, vibration schedules, and history persistence work offline, while live Android short-pulse haptics and physical screen-reader hardware tests (NVDA, VoiceOver, TalkBack) remain to be tested on real devices.
> - **Two-key ships today; one-key hold-to-dash is on the roadmap** ([`docs/roadmap.md`](docs/roadmap.md)).

---

## Our Solution

DitDah resurrects Morse code inside a zero-hardware, installable browser PWA and pairs it with three distinct layers built under strict architectural invariants (**Laws 1–7**):

1. **Adaptive Timing Normalizer ([`src/core/normalizer/`](src/core/normalizer/)):** Continuously learns the user's own rhythm via an online EWMA of press and gap durations rather than forcing a rigid `150 ms` textbook dot. Spasm-length outliers (`> 6` units) are decoded as dashes without corrupting the learned tempo, and uncertain boundaries pass downstream as ranked probabilities.
2. **Beam-Search Sequence Decoder ([`src/core/decoder/`](src/core/decoder/)):** Runs a width-3 beam search over the ITU-R M.1677-1 Morse trie scored by an embedded character trigram language model (~0.03–0.05 ms/word typical decode), recovering from timing slips and flagging low-confidence words instead of silently guessing.
3. **Privacy-Isolated Gemini Phrase Expansion ([`src/core/predict/`](src/core/predict/), [`api/predict.mjs`](api/predict.mjs)):** When **Auto sentences** is toggled on (`#/transmit`), decoded letters and recent conversation history (`Transmit` + `Receive`) are expanded via a stateless serverless Gemini relay (`gemini-3-flash-preview` with automatic model fallback). Under **Law 1**, raw press/gap timing milliseconds never leave the browser.
4. **Two-Way Shared Workspaces ([`src/ui/views/`](src/ui/views/)):**
   - **Transmit (`#/transmit`):** Large `Dit` / `Dah` tap pads, desktop/switch key remapping (**Configure**), interactive **Vocabulary (`A–Z`, `0–9`)** grid, five rhythm pace presets (`Very slow` to `Very fast`), live gap-flush readout, and automatic/manual Web Speech API output.
   - **Receive (`#/receive`):** Type an English reply, preview exact dots and dashes live, and transmit it back as Web Vibration pulses synchronized with a visual flash pad and optional low Web Audio tone.
   - **History (`#/history`):** Unified conversation timeline shared across Transmit and Receive via `BroadcastChannel` (`ditdah.sync`) and persisted in `localStorage` without overwriting timing calibration when cleared.

### Visual Tour

| Home Hero (`#/`) | Scroll-Scrubbed Telegraph Story (`#/`) |
| :---: | :---: |
| ![DitDah Home Hero with GhostFibers WebGL2 backdrop](docs/images/screenshots/home-hero.png) | ![DitDah 300-frame scrubbed telegraph sequence](docs/images/screenshots/scroll-telegraph.png) |
| **WebGL2 GhostFibers hero & reduced-motion fallback** — *"Speak in dots and dashes."* with direct `Transmit` and `Receive` CTAs. | **Scroll-scrubbed visual narrative** — 300-frame sequence revealing frame-timed captions across Morse's history. |

| Transmit Workspace (`#/transmit`) | Receive Workspace (`#/receive`) |
| :---: | :---: |
| ![Transmit screen with Dit/Dah keys, pace selector, and Auto sentences](docs/images/screenshots/transmit.png) | ![Receive screen with reply box, Morse preview, and vibration pulse monitor](docs/images/screenshots/receive.png) |
| **Morse → English** — sticky `Dit` & `Dah` keys, pace presets, `Auto sentences`, `Configure` custom switch bindings, and live gap indicator. | **English → Morse** — live Morse translation, Web Vibration playback, visual light pulse, and optional low-frequency audio preview. |

<div align="center">

| Unified Conversation History (`#/history`) |
| :---: |
| ![History view combining Transmit and Receive turns](docs/images/screenshots/history.png) |
| **Shared Context (`Transmit` + `Receive`)** — persists across tabs via `BroadcastChannel` and powers context-aware sentence completion with calibration-safe `Clear history`. |

</div>

---

## Target Users

- **People with Deafblindness:** Cannot rely on visual UI or audio cues alone; benefit from tactile two-pad tapping outbound and rhythmic Web Vibration pulses inbound.
- **People with Severe Motor Impairments (ALS, Locked-in Syndrome, Brainstem Stroke, High Spinal Cord Injury):** Retain 1–2 reliable muscle/switch inputs (`Space`, `Enter`, external assistive switches, or `Configure`-mapped keys) and need fatigue-tolerant adaptive decoding plus AI phrase expansion.
- **Caregivers, Family Members, & Clinicians:** Converse naturally on the **Receive** screen or in a second synced browser tab without learning Morse code first — seeing exact dots/dashes and reading spoken output immediately.

---

## How Kiro Was Used

DitDah was engineered around [`.kiro/`](.kiro/) as an executable source of truth rather than an afterthought. Every claim below maps directly to committed files in [`.kiro/`](.kiro/) and [`docs/kiro-usage.md`](docs/kiro-usage.md).

### Kiro Surfaces Used (IDE vs. CLI / Web / Crew)
- **Built in Kiro IDE:** DitDah was developed using **Kiro IDE**'s spec-driven workflows (`requirements-first` and `fast-task`), workspace steering rules, and automated `PostFileSave` hooks. **Kiro CLI, Kiro Web, and Kiro Crew were not used** — single-session IDE execution kept tight feedback loops between [`tsconfig.core.json`](tsconfig.core.json), Vitest, and browser rendering.

### Custom Agents
- **No custom `.kiro/agents/` personas were created.** Instead of splitting into ad-hoc custom agents, strict architectural boundaries were enforced directly in tooling and context scoping: `src/core/` compiles under a DOM-free TypeScript target (`tsconfig.core.json`), Biome denies forbidden cross-layer imports (`dsp-conventions.md`), and Kiro automatically loads domain rules based on which directory is being edited.

### Spec-Driven Development ([`.kiro/specs/`](.kiro/specs/))
Unlike "vibe coding" (where interfaces drift silently as features grow), DitDah formalized requirements in **EARS notation** (`WHEN … THE SYSTEM SHALL …`), locked contracts in `design.md`, and tracked every implementation step across **10 feature specs**:

| Spec | Workflow | Scope & Key Contracts Locked |
|---|---|---|
| [`morse-codec-foundation`](.kiro/specs/morse-codec-foundation/) | `requirements-first` | 15 EARS requirements, 9 correctness properties, 38 tasks: ITU trie, 13 punctuation marks, deterministic impairment simulator |
| [`input-abstraction-layer`](.kiro/specs/input-abstraction-layer/) | `requirements-first` | 27 EARS requirements, 12 properties, 49 tasks: unified `{ timestamp, duration, inputId }` event bus and `createGapTracker` silence flush |
| [`gemini-auto-sentences`](.kiro/specs/gemini-auto-sentences/) | `requirements-first` | 4 EARS requirements: **Law 1** payload whitelist (`assertPredictionInput`), opt-in `Auto sentences`, multi-model Gemini fallback in [`api/predict.mjs`](api/predict.mjs), desktop `Configure` keys |
| [`conversation-views`](.kiro/specs/conversation-views/) | `requirements-first` | 5 EARS requirements: 4 routes (`#/`, `#/transmit`, `#/receive`, `#/history`), shared `createConversationKit`, `Vocabulary (A–Z, 0–9)`, synchronized haptics |
| 6 Home & Chrome specs | `fast-task` | [`unified-site-chrome`](.kiro/specs/unified-site-chrome/), [`ghost-fibers-hero`](.kiro/specs/ghost-fibers-hero/), [`color-bends-background`](.kiro/specs/color-bends-background/), [`morse-history-reveal`](.kiro/specs/morse-history-reveal/), [`scroll-image-sequence`](.kiro/specs/scroll-image-sequence/), [`sequence-captions`](.kiro/specs/sequence-captions/) |

**Why SDD beat vibe coding here:** Locking `{ timestamp, duration, inputId }` early in [`input-abstraction-layer`](.kiro/specs/input-abstraction-layer/) meant the adaptive normalizer, streaming beam decoder, desktop `Configure` key mapper, and `?debug` panel all subscribed to one immutable bus with zero adapter rewrites.

### Steering Docs ([`.kiro/steering/`](.kiro/steering/))
Our biggest productivity lever was splitting `.kiro/steering/` into **always-loaded global laws** and **`fileMatch`-scoped domain guardrails** so Kiro received exact rules without context bloat:

- **Always loaded:** [`product.md`](.kiro/steering/product.md) (honest-framing guardrails & verified prior art), [`tech.md`](.kiro/steering/tech.md) (stack & Laws 1–7), [`structure.md`](.kiro/steering/structure.md) (one-way `ui → adapters → core` dependency graph, deployment, routing).
- **Path-scoped (`fileMatch`):** [`dsp-conventions.md`](.kiro/steering/dsp-conventions.md) activates on `src/core/**` and `src/adapters/llm/**` (preventing timing leaks and non-deterministic `Math.random()`); [`accessibility-rules.md`](.kiro/steering/accessibility-rules.md) activates on `src/ui/**`, CSS, and HTML (enforcing WCAG 3:1 non-text contrast, keyboard semantics, and `prefers-reduced-motion`).
- **Real decision caught via steering:** When [`plan.md`](plan.md) described classifying presses by `"duration alone"` while [`system-design.md`](system-design.md) Law 4 mandated preserving channel identity via `inputId`, [`tech.md`](.kiro/steering/tech.md) documented the ruling before implementation — ensuring two-key taps always preserve `key-dot` / `key-dash` identity with probability 1.

### Agent Hooks ([`.kiro/hooks/`](.kiro/hooks/))
Four `v1` `PostFileSave` hooks turn architectural rules into immediate executable checks:

| Hook | Trigger Scope | Command & Impact |
|---|---|---|
| [`lint-on-save.json`](.kiro/hooks/lint-on-save.json) | `*.ts, *.js, *.mjs, *.json, *.css, *.html` (save + write tool) | Runs Biome formatting and import-restriction rules — immediately rejects browser globals (`window`, `Date`, `performance`) inside `src/core/` (Law 2). |
| [`accuracy-auditor.json`](.kiro/hooks/accuracy-auditor.json) | `src/core/**/*.ts` | Runs `npm run eval:accuracy`, regenerating [`docs/accuracy-table.md`](docs/accuracy-table.md) and failing if decode latency exceeds 10 ms/word (this hook surfaced an early `15.142 ms` GC spike, leading to trigram lookup memoization and `warmUpDecoder`). |
| [`a11y-contrast-guard.json`](.kiro/hooks/a11y-contrast-guard.json) | `src/ui/styles/**/*.css` | Runs 371 Vitest assertions (`tokens.test.ts` + `a11y-styles.test.ts`) verifying contrast tokens (`--color-border-control` ≥ 3:1) and non-color-only state cues stay passing. |
| [`law1-privacy-guard.json`](.kiro/hooks/law1-privacy-guard.json) | `src/core/predict/`, `functions/`, `api/` | Runs 28 structural and HTTP-relay tests proving timing fields and prohibited imports can never enter Gemini prompts. |

### Property-Based Testing (PBT)
Using seeded `fast-check` generators (**Law 5**), PBT caught boundary bugs that static hand-written unit cases would easily overlook:
- **Spasm Cutoff Catch (`SPASM_OUTLIER_UNITS = 6` vs. planned `4.5`):** Property testing against the `severe` impairment preset (fatigue `+25%`, Gaussian jitter `σ = 0.38`) revealed real dashes frequently stretched to ~5.25 units, which would have been misclassified/discarded under a `4.5` ceiling. Raising the outlier guard to `6` fixed it, verified across randomized seeds.
- **Codec & Channel Invariants:** Round-trip encode/decode across ITU punctuation, probability clamping bounds `[0, 1]`, and `two-key slip = 0 preserves inputId` run under fixed, logged seeds.

### MCP & Kiro Powers
- **Honest status:** Neither external **MCP servers** (there is no `settings/mcp.json`) nor external **Kiro Powers** were used in this project. All external integrations (Google Gemini REST API via stateless relay, Web Speech, Web Vibration, Service Worker precache stamping) were built cleanly with zero-bloat native TypeScript, Vitest, Biome, and project build scripts — documented transparently in [`docs/kiro-usage.md`](docs/kiro-usage.md).

---

## Measured Accuracy, Latency & Prior Art

Generated by `npm run eval:accuracy` from [`docs/accuracy-table.md`](docs/accuracy-table.md) (40 phrases × 10 seeds = 400 synthetic runs per cell):

| Scenario (`Fixed 150 ms` vs. `Beam + Normalizer`) | Healthy Word | Mild Word | Moderate Word | Severe Word |
|---|---:|---:|---:|---:|
| **Calibrated start, two-key** | 100.0% / 100.0% | 76.9% / 77.0% | 52.6% / 52.8% | 22.0% / 20.6% |
| **Uncalibrated start, two-key** | 41.5% / **80.0%** | 28.4% / **56.5%** | 12.5% / **29.6%** | 4.6% / **6.5%** |
| **Calibrated start, full-timing one-key (sim)** | 100.0% / 100.0% | 68.9% / **71.3%** | 50.6% / **55.2%** | 22.0% / **25.4%** |

- **Decode latency:** ~0.03–0.05 ms/word mean, 0.1–0.3 ms/word worst warmed phrase across 3,200 runs (vs. 10 ms budget; see [`docs/performance.md`](docs/performance.md)).
- **Prior art respected:** Informed by **MIO** ([arXiv:2205.04802](https://arxiv.org/abs/2205.04802)), **Samsung Good Vibes** (2019), **Project-Morse** ([Devpost](https://devpost.com/software/project-morse)), **Arato et al.** (2014), and Google's **SpeakFaster** (*Nature Communications*, 2024).

---

## Future Aspects

1. **Camera-Based Eyelid Open/Close (Blink) Detection:**
   Add an in-browser, privacy-first MediaPipe / WebGPU Eye-Aspect-Ratio (EAR) adapter that turns deliberate eye closures into a single-bit stream (`blink-press` with real press/release durations). Because DitDah isolates input behind the **Law 4** `{ timestamp, duration, inputId }` bus, eyelid detection plugs directly into the adaptive EWMA normalizer and beam decoder without rewriting core decoding logic.
2. **Covert / "Spy" Tactile Communication Mode:**
   A paired, screen-dimmed / pocket-first **Silent Ops** preset where two users communicate discreetly with audio TTS muted (`Blindfold Isolation` extended to dual covert links): subtle pocket taps or single-switch presses encode outgoing messages while the partner receives encrypted-room haptic vibration patterns with zero glowing UI or spoken audio.
3. **Full One-Key Hold-to-Dash Adapter & Physical Hardware Validation:**
   Wire the already-benchmarked single-channel timing pipeline ([`docs/roadmap.md`](docs/roadmap.md)) to a single giant full-screen button, plus real-device validation with deafblind participants, Android vibration lengths, and iOS/Android screen readers.

---

## Startup & Setup Instructions

### Prerequisites
- **Node.js `>= 24`** (see `.nvmrc`) and `npm`

### 1. Local Development

```bash
git clone https://github.com/Manthan-cpp/DitDah.git
cd DitDah
npm ci
npm run dev
```

Open the printed local URL (`http://localhost:5173`). Without an API key or relay, DitDah runs completely offline for tapping, decoding, speech, vibration, vocabulary reference, and history (`Auto sentences` offers suggestions once connected).

### 2. Optional Environment Variables (Gemini Auto Sentences)

Copy [`.env.example`](.env.example) to `.env` or `.dev.vars` (or configure secrets in Vercel / Cloudflare):

```dotenv
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=
RATE_LIMIT_PER_MINUTE=20
```

> Leave `GEMINI_MODEL=` blank to use the built-in default chain (`gemini-3-flash-preview` → `gemini-3.1-flash-lite` → `gemini-3.5-flash` → `gemini-3.5-flash-lite`), or specify a single model ID explicitly. **Never commit `.env` or API keys.**

### 3. Useful Routes & Demo Flags
- `#/` — Home visual showcase & telegraph story
- `#/transmit` — Morse → English tapping, `Configure` keys, `Vocabulary (A–Z, 0–9)`, `Auto sentences`, speech
- `#/receive` — English → Morse reply, live Morse preview, vibration + visual pulse + low tone
- `#/history` — Combined conversation history & `Clear history`
- **Two-tab live demo (no server needed):** Open `#/transmit` in Tab 1 and `#/receive` in Tab 2; turns sync instantaneously offline via `BroadcastChannel`.
- **Debug / Demo panels:** Append `?debug#/transmit` (raw press telemetry) or `?demo#/transmit` (latency telemetry, Blindfold Isolation, Quick Demo Reset).

### 4. Commands

| Command | Purpose |
|---|---|
| `npm run lint` / `npm run lint:fix` | Biome lint, format, and Law 1 / Law 2 import checks |
| `npm run typecheck` | Multi-target check (`core`, `functions`, `tools`, `app`) |
| `npm test` | Run full Vitest suite once |
| `npm run build` | Typecheck, bundle Vercel endpoint (`api/predict.mjs`), and build `dist/` + `dist/sw.js` |
| `npm run eval:accuracy` | Regenerate [`docs/accuracy-table.md`](docs/accuracy-table.md) from synthetic benchmarks |

### 5. Production Deployment (Vercel or Cloudflare Pages)
- **Vercel (`vercel.json`):** Import repository, build command `npm run build`, output directory `dist`, set `GEMINI_API_KEY` secret in project Environment Variables (`/api/predict` compiles to [`api/predict.mjs`](api/predict.mjs)).
- **Cloudflare Pages (`wrangler.toml`):** `npm run build` + `npx wrangler pages deploy dist --project-name ditdah` + `npx wrangler pages secret put GEMINI_API_KEY --project-name ditdah`.

---

## Repository Map

```text
api/             Vercel serverless endpoint (predict.mjs compiled from functions/)
functions/       Shared Law 1 Gemini relay handler + Cloudflare Pages adapter
src/core/        Pure TypeScript: codec, simulator, normalizer, decoder, eval, session, predict
src/adapters/    Browser shells: pointer input, monotonic clock, TTS, vibration, storage, sync, LLM, PWA
src/ui/          Views (#/, #/transmit, #/receive, #/history), components, design tokens, styles
src/sw/          Service worker template and precache manifest
scripts/         API bundler, benchmark evaluator, tuner, icon generator, PWA verifier
docs/            Specs write-ups, accuracy & performance tables, README images & screenshots
.kiro/           10 specs, 5 steering documents, 4 automated IDE hooks
```

---

## Contributing, Acknowledgments & License

- **Contributing:** Contributions are welcome! Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) first to make sure PRs preserve Laws 1–7 and pass all automated hooks/checks.
- **Acknowledgments:**
  - Grounded in accessibility research from **MIO** (Kutner & Hadzidedic, 2022), **Project-Morse** (2019), **Arato et al.** (2014), and **Google SpeakFaster** (*Nature Communications*, 2024).
  - Visual components ported with attribution from **React Bits** (`GhostFibers`, `ColorBends`, `ScrollReveal`, `ScrollExpand`, `StaggeredMenu` under MIT + Commons Clause — see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)), animated with **GSAP** and **Lenis**.
  - Built and audited with **Kiro IDE**, **TypeScript**, **Vite**, **Vitest**, **fast-check**, and **Biome**.
- **License:** DitDah's source code is released under the **MIT License** — see [`LICENSE`](LICENSE). Third-party UI component notices remain governed by their respective terms in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
