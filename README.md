<div align="center">

# DitDah — *"One Bit, Full Voice."*

### **Speak in dots and dashes.** Two-way adaptive Morse communication for people who can reliably control a single tap, key, or switch.

[![Kiroween Hackathon 2026](https://img.shields.io/badge/Kiroween%20Hackathon%202026-Resurrection%20Track-7c5cff?style=for-the-badge)](https://devpost.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-success.svg?style=for-the-badge)](LICENSE)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7.0-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](tsconfig.json)
[![Offline PWA](https://img.shields.io/badge/PWA-Offline%20Ready-5a0fc8?style=for-the-badge)](src/sw/precache.ts)
[![Law 1 Privacy](https://img.shields.io/badge/Law%201-Timing%20Isolated-111827?style=for-the-badge)](src/core/predict/contract.ts)

<br />

<img src="docs/images/top.jpg" alt="DitDah — One Tap. Full Voice." width="100%" />

<br />

**[1. Problem](#1-the-problem)** &nbsp;•&nbsp;
**[2. Solution & Screenshots](#2-our-solution)** &nbsp;•&nbsp;
**[3. Target Users](#3-target-users)** &nbsp;•&nbsp;
**[4. How Kiro Was Used](#4-how-kiro-was-used)** &nbsp;•&nbsp;
**[5. Benchmarks](#5-measured-accuracy-latency--prior-art)** &nbsp;•&nbsp;
**[6. Future Aspects](#6-future-aspects)** &nbsp;•&nbsp;
**[7. Setup](#7-startup--setup-instructions)** &nbsp;•&nbsp;
**[8. Repo Map](#8-repository-map)** &nbsp;•&nbsp;
**[9. License](#9-contributing-acknowledgments--license)**

</div>

---

## 1. The Problem

Imagine being fully alert inside your own mind while illness, neuromuscular decline, or dual sensory loss leaves you able to control **only one movement** — a single finger tap, an assistive switch, or an eyelid blink. Speech is gone. Standard smartphones and QWERTY keyboards are unreachable. Even visual screen-reader scanning breaks down when fine motor control and sight are both impaired.

Meanwhile, **Morse code** — first sent publicly across telegraph wires on **24 May 1844** and retired as a required international maritime distress mode on **1 February 1999** — already solved how to express any human thought across **one binary wire** of dots and dashes. Existing assistive Morse tools revived the idea, yet stopped at rigid millisecond cutoffs where human **fatigue, tremor, timing drift, and involuntary spasms** collapse into garbled output.

> [!IMPORTANT]
> **Honest Scope & Evidence Notice (No Bluffing)**
> - **AI-assisted texting rate, not real-time voice:** No words-per-minute figure is claimed anywhere; typing speed has not yet been measured with human participants.
> - **Synthetic impaired-user timing:** Because no public impaired-user Morse timing dataset exists, accuracy numbers come from a deterministic impairment simulator ([`src/core/sim/`](src/core/sim/)) modeling jitter, fatigue, tremor, spasms, and missed or doubled taps.
> - **Hardware & clinical validation pending:** Core decoding, TTS, vibration schedules, and storage run offline in the browser; physical Android short-pulse haptics and hardware screen readers (NVDA, VoiceOver, TalkBack) remain unverified on real patient hardware.
> - **Two-key ships today:** Large `Dit` / `Dah` tap pads and custom switch bindings are live; single-key hold-to-dash is benchmarked in [`docs/roadmap.md`](docs/roadmap.md).

---

## 2. Our Solution

DitDah resurrects Morse inside a zero-hardware, offline-installable Progressive Web App backed by a strict one-way architecture (`ui ──▶ adapters ──▶ core`) and seven enforced invariants (**Laws 1–7**).

### 2.1 Three-Layer Decoding & Conversation Pipeline

| No. | Layer | Module | What It Actually Does |
|:---:|---|---|---|
| **1** | **Adaptive Timing Normalizer** | [`src/core/normalizer/`](src/core/normalizer/) | Learns the user's real-time base dot unit via an online EWMA instead of assuming a rigid `150 ms`. Decodes spasm-length outliers (`> 6` units) as dashes without skewing the rhythm model, passing ambiguous durations forward as probabilities. |
| **2** | **Beam-Search Sequence Decoder** | [`src/core/decoder/`](src/core/decoder/) | Runs width-3 beam search over the ITU-R M.1677-1 trie scored with an embedded character trigram language model (~0.03–0.05 ms/word average), recovering timing slips and flagging low-confidence words visibly. |
| **3** | **Law 1–Isolated Gemini Expansion** | [`src/core/predict/`](src/core/predict/), [`api/predict.mjs`](api/predict.mjs) | When **Auto sentences** is opted in on `#/transmit`, decoded letters and recent `Transmit` + `Receive` turns are sent to a stateless Gemini relay (`gemini-3-flash-preview` with automatic multi-model fallback). **Raw press/gap timing never leaves the device.** |
| **4** | **Two-Way Shared Workspaces** | [`src/ui/views/`](src/ui/views/) | **Transmit (`#/transmit`)** speaks decoded turns aloud (with 3 s auto-speak, `Configure` key bindings, `Vocabulary (A–Z, 0–9)`, and 5 pace presets). **Receive (`#/receive`)** turns typed replies into live Morse previews, Web Vibration bursts, visual pulses, and optional low audio tones. **History (`#/history`)** unifies both views across browser tabs via `BroadcastChannel` (`ditdah.sync`). |

### 2.2 Visual Tour

<div align="center">
<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <p><strong>Figure 1 — Home Hero (<code>#/</code>)</strong></p>
      <img src="docs/images/screenshots/home-hero.png" alt="DitDah Home Hero with WebGL2 GhostFibers backdrop" width="100%" />
      <br /><sub>GhostFibers WebGL2 backdrop (with reduced-motion static fallback), primary headline <em>"Speak in dots and dashes."</em>, and direct links to Transmit and Receive.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <p><strong>Figure 2 — Scroll-Scrubbed Telegraph Story (<code>#/</code>)</strong></p>
      <img src="docs/images/screenshots/scroll-telegraph.png" alt="DitDah 300-frame scrubbed telegraph sequence" width="100%" />
      <br /><sub>300-frame scroll-scrubbed sequence with frame-timed captions telling the story from Samuel Morse (1844) to DitDah.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <p><strong>Figure 3 — Transmit Workspace (<code>#/transmit</code>)</strong></p>
      <img src="docs/images/screenshots/transmit.png" alt="Transmit view with Dit/Dah pads, pace selector, Configure, and Auto sentences" width="100%" />
      <br /><sub>Sticky <code>Dit</code> / <code>Dah</code> keys, live gap indicator, pace presets (<code>Very slow</code> to <code>Very fast</code>), <code>Auto sentences</code> toggle, and <code>Configure</code> key mapper.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <p><strong>Figure 4 — Receive Workspace (<code>#/receive</code>)</strong></p>
      <img src="docs/images/screenshots/receive.png" alt="Receive view with live Morse preview and vibration monitor" width="100%" />
      <br /><sub>English-to-Morse reply box with live dot/dash preview, Web Vibration output, synchronized pulse monitor, and optional low audio tone.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center" valign="top">
      <p><strong>Figure 5 — Unified Conversation History (<code>#/history</code>)</strong></p>
      <img src="docs/images/screenshots/history.png" alt="History view combining Transmit and Receive conversation context" width="72%" />
      <br /><sub>Shared timeline combining spoken turns from Transmit and vibration replies from Receive to power contextual sentence prediction, with calibration-safe <code>Clear history</code>.</sub>
    </td>
  </tr>
</table>
</div>

---

## 3. Target Users

| No. | User Group | Communication Challenge | How DitDah Helps |
|:---:|---|---|---|
| **1** | **People with Deafblindness** | Cannot rely solely on visual keyboards or spoken audio UI. | Tactile `Dit` / `Dah` tapping outbound + synchronized Web Vibration pulses inbound (`275 ms` output unit, adjustable timing). |
| **2** | **People with ALS, Locked-in Syndrome, or Severe Motor Impairment** | Retain 1–2 reliable muscle/switch inputs alongside fatigue, tremor, and occasional spasms. | Online EWMA rhythm tracking, spasm outlier filtering (`> 6u`), `Space`/`Enter` or `Configure` switch mapping, and opt-in Gemini sentence completion. |
| **3** | **Caregivers, Family Members & Clinicians** | Need immediate two-way dialogue without memorizing Morse first. | Clear Web Speech voice output from **Transmit**, plain-English reply composer in **Receive**, and live cross-tab sync via `BroadcastChannel`. |

---

## 4. How Kiro Was Used

Every folder inside [`.kiro/`](.kiro/) and every catch recorded in [`docs/kiro-usage.md`](docs/kiro-usage.md) reflects verifiable files, passing tests, and real trade-offs. Nothing here is fabricated.

### 4.1 Kiro Surfaces (IDE vs. CLI / Web / Crew)
- **Built in Kiro IDE:** DitDah was engineered end-to-end inside **Kiro IDE** using spec-driven workflows (`requirements-first` & `fast-task`), workspace steering docs, and `PostFileSave` hooks. **Kiro CLI, Kiro Web, and Kiro Crew were not used** — keeping changes inside single-session IDE loops ensured tight feedback against [`tsconfig.core.json`](tsconfig.core.json) and Vitest.

### 4.2 Custom Agents
- **No custom `.kiro/agents/` personas were created.** Rather than splitting work across custom agent JSON definitions, strict isolation was enforced through path-scoped steering rules (`dsp-conventions.md`, `accessibility-rules.md`), separate TypeScript compilation targets (`tsconfig.core.json` vs. `tsconfig.json`), and Biome `noRestrictedImports` / `noRestrictedGlobals` bans.

### 4.3 Spec-Driven Development ([`.kiro/specs/`](.kiro/specs/))
Unlike "vibe coding" (where interfaces drift silently across prompts), DitDah formalized requirements in **EARS notation** (`WHEN … THE SYSTEM SHALL …`), locked system invariants in `design.md`, and tracked **10 modular specs**:

| No. | Spec Folder | Workflow | Requirements, Design Contracts & Verified Output |
|:---:|---|---|---|
| **1** | [`morse-codec-foundation`](.kiro/specs/morse-codec-foundation/) | `requirements-first` | 15 EARS requirements, 9 properties, 38 tasks — ITU-R trie, 13 punctuation marks + `!`, seeded impairment simulator |
| **2** | [`input-abstraction-layer`](.kiro/specs/input-abstraction-layer/) | `requirements-first` | 27 EARS requirements, 12 properties, 49 tasks — `{ timestamp, duration, inputId }` event bus & `createGapTracker` silence flush |
| **3** | [`gemini-auto-sentences`](.kiro/specs/gemini-auto-sentences/) | `requirements-first` | 4 EARS requirements — **Law 1** payload whitelist (`assertPredictionInput`), opt-in `Auto sentences`, [`api/predict.mjs`](api/predict.mjs) fallback chain, desktop `Configure` keys |
| **4** | [`conversation-views`](.kiro/specs/conversation-views/) | `requirements-first` | 5 EARS requirements — 4 routes (`#/`, `#/transmit`, `#/receive`, `#/history`), shared `createConversationKit`, `Vocabulary (A–Z, 0–9)`, synchronized haptics |
| **5** | [`unified-site-chrome`](.kiro/specs/unified-site-chrome/) | `fast-task` | 6 requirements — transparent floating header, `NAV_ORDER` staggered menu drawer, accessible focus management |
| **6** | [`ghost-fibers-hero`](.kiro/specs/ghost-fibers-hero/) | `fast-task` | 5 requirements — code-split WebGL2 hero shader (`ghost-fibers.ts`) excluded from offline precache, reduced-motion fallback |
| **7** | [`color-bends-background`](.kiro/specs/color-bends-background/) | `fast-task` | 4 requirements — on-demand raw WebGL shader backdrop (`color-bends.ts`) without Three.js overhead |
| **8** | [`morse-history-reveal`](.kiro/specs/morse-history-reveal/) | `requirements-first` | 4 requirements — scroll-triggered word-by-word historical narrative alongside lazy-loaded Samuel Morse portrait |
| **9** | [`scroll-image-sequence`](.kiro/specs/scroll-image-sequence/) | `fast-task` | 5 requirements — 300-frame ScrollExpand sequence scrubbed smoothly across 6.5 viewport heights |
| **10** | [`sequence-captions`](.kiro/specs/sequence-captions/) | `fast-task` | 4 requirements — frame-timed captions (`frames 1–100, 101–200, 201–300`) synchronized to scroll progression |

**Impact vs. vibe coding:** Locking `{ timestamp, duration, inputId }` in [`input-abstraction-layer`](.kiro/specs/input-abstraction-layer/) allowed the EWMA normalizer, streaming beam decoder, desktop `Configure` mapper, and `?debug` panel to plug into one stable contract without rewrites.

### 4.4 Steering Docs ([`.kiro/steering/`](.kiro/steering/))
Splitting steering into **always-loaded global laws** and **`fileMatch`-scoped domain guardrails** had the single largest impact on code consistency:

| No. | Steering File | Inclusion Mode | Architectural Role & Concrete Impact |
|:---:|---|---|---|
| **1** | [`product.md`](.kiro/steering/product.md) | `always` | Product scope, honest-framing guardrails, verified prior art |
| **2** | [`tech.md`](.kiro/steering/tech.md) | `always` | Locked TypeScript 7 / Vite 8 / Vitest 5 stack and **Laws 1–7**; resolved `plan.md` ("duration alone") vs. **Law 4** (`inputId` channel identity) |
| **3** | [`structure.md`](.kiro/steering/structure.md) | `always` | Enforces `ui → adapters → core` dependency order, routes, Vercel & Cloudflare deployment |
| **4** | [`dsp-conventions.md`](.kiro/steering/dsp-conventions.md) | `fileMatch` (`src/core/**`, `src/adapters/llm/**`) | Keeps core pure (zero DOM/clocks/network) and timing data strictly out of LLM payloads (**Law 1 & Law 2**) |
| **5** | [`accessibility-rules.md`](.kiro/steering/accessibility-rules.md) | `fileMatch` (`src/ui/**`, `src/adapters/**`, CSS, HTML) | Enforces 3:1 non-text border contrast (`--color-border-control`), keyboard focus order, and `prefers-reduced-motion` |

### 4.5 Agent Hooks ([`.kiro/hooks/`](.kiro/hooks/))
Four `v1` `PostFileSave` hooks convert written rules into automatic pass/fail gates:

| No. | Hook File | Watched Path | Automated Check & Verified Catch |
|:---:|---|---|---|
| **1** | [`lint-on-save.json`](.kiro/hooks/lint-on-save.json) | `src/**`, `.ts`, `.js`, `.mjs`, `.json`, `.css`, `.html` | Runs Biome formatting and import-restriction checks — instantly blocks browser globals (`window`, `Date`, `performance`) inside `src/core/` (**Law 2**). |
| **2** | [`accuracy-auditor.json`](.kiro/hooks/accuracy-auditor.json) | `src/core/**/*.ts` | Runs `npm run eval:accuracy`, refreshing [`docs/accuracy-table.md`](docs/accuracy-table.md) and failing above `10 ms/word`. Flagged an early `15.142 ms` GC stall, driving trigram memoization & `warmUpDecoder`. |
| **3** | [`a11y-contrast-guard.json`](.kiro/hooks/a11y-contrast-guard.json) | `src/ui/styles/**/*.css` | Runs **371 Vitest assertions** (`tokens.test.ts` + `a11y-styles.test.ts`) to guarantee contrast ratios (`≥ 3:1` borders) and non-color-only cues never regress. |
| **4** | [`law1-privacy-guard.json`](.kiro/hooks/law1-privacy-guard.json) | `src/core/predict/`, `functions/`, `api/` | Runs **28 structural & HTTP-relay assertions** (`law1-structure.test.ts` + `relay.test.ts`) proving timing variables never touch Gemini requests. |

### 4.6 Property-Based Testing (PBT)
Using seeded `fast-check` generators (**Law 5**), PBT surfaced boundary bugs that fixed unit examples missed:
1. **Spasm Cutoff Catch (`SPASM_OUTLIER_UNITS = 6` vs. `4.5`):** Simulating the `severe` profile (fatigue `+25%`, jitter `σ = 0.38`) showed legitimate human dashes stretching to `~5.25` units, which a `4.5` threshold would have discarded. Adjusting the cutoff to `6` solved it cleanly across randomized seeds.
2. **Channel & Determinism Guarantees:** Verified ITU round-trip encoding/decoding, `[0, 1]` probability bounds, and `two-key slip = 0` channel identity preservation (`inputId` invariant under **Law 4**).

### 4.7 MCP & Kiro Powers
- **Honest status:** Neither external **MCP servers** (no `settings/mcp.json`) nor external **Kiro Powers** were used during development. All capabilities were delivered natively with TypeScript 7, Vitest 5, `fast-check`, Biome 2, Vite build-time PWA precaching, and the stateless Gemini serverless handler — as documented openly in [`docs/kiro-usage.md`](docs/kiro-usage.md).

---

## 5. Measured Accuracy, Latency & Prior Art

Generated by `npm run eval:accuracy` from [`docs/accuracy-table.md`](docs/accuracy-table.md) (`40 phrases × 10 seeds = 400 synthetic runs per cell`):

| No. | Test Condition | Healthy `(Fixed / Beam)` | Mild `(Fixed / Beam)` | Moderate `(Fixed / Beam)` | Severe `(Fixed / Beam)` |
|:---:|---|---:|---:|---:|---:|
| **1** | **Calibrated start, two-key** | 100.0% / 100.0% | 76.9% / 77.0% | 52.6% / 52.8% | 22.0% / 20.6% |
| **2** | **Uncalibrated start, two-key** | 41.5% / **80.0%** | 28.4% / **56.5%** | 12.5% / **29.6%** | 4.6% / **6.5%** |
| **3** | **Calibrated start, full-timing one-key (sim)** | 100.0% / 100.0% | 68.9% / **71.3%** | 50.6% / **55.2%** | 22.0% / **25.4%** |

- **Speed:** `0.03–0.05 ms/word` mean, `0.1–0.3 ms/word` worst warmed phrase across `3,200` runs (`10 ms` budget; [`docs/performance.md`](docs/performance.md)).
- **Prior Art Acknowledged:** **MIO** ([arXiv:2205.04802](https://arxiv.org/abs/2205.04802)), **Samsung Good Vibes** (2019), **Project-Morse** ([Devpost](https://devpost.com/software/project-morse)), **Arato et al.** (2014), and **Google SpeakFaster** (*Nature Communications*, 2024).

---

## 6. Future Aspects

### 6.1 Camera-Based Eyelid Open/Close (Blink) Detection
Add a client-side webcam / WebGPU Eye-Aspect-Ratio (EAR) tracker that converts intentional blink holds and release gaps into standard `{ timestamp, duration, inputId: 'blink' }` events. Because the **Law 4** input bus decouples sensors from DSP, eyelid tracking feeds directly into the existing EWMA normalizer, beam decoder, and Gemini prediction layer with zero changes to core decoding.

### 6.2 Covert / *"Spy"* Tactile Communication Mode
Build a discreet, screen-dimmed **Silent Ops** preset where paired users exchange messages completely silently without glowing UI or audible speech: outgoing single-switch/pocket taps encode pulses privately while incoming replies arrive strictly as vibration patterns on a hidden phone or wearable.

### 6.3 Single-Key Hold-to-Dash Adapter & Clinical Trials
Connect the already-benchmarked single-channel classifier ([`docs/roadmap.md`](docs/roadmap.md)) to a full-screen single tap target, and conduct real-world usability sessions testing Android short-pulse vibration and screen readers with deafblind and ALS participants.

---

## 7. Startup & Setup Instructions

### 7.1 Prerequisites
- **Node.js `>= 24`** (`.nvmrc`) and **npm**

### 7.2 Quick Local Start

```bash
git clone https://github.com/Manthan-cpp/DitDah.git
cd DitDah
npm ci
npm run dev
```

Open the local URL printed by Vite (`http://localhost:5173`). All offline features — `Dit`/`Dah` decoding, speech synthesis, live Morse preview, vibration patterns, vocabulary grid, and local history — work immediately without any API key.

### 7.3 Optional Environment Configuration (Gemini Relay)

Copy [`.env.example`](.env.example) to `.env` or `.dev.vars` (or configure secrets in Vercel / Cloudflare):

```dotenv
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=
RATE_LIMIT_PER_MINUTE=20
```

> [!TIP]
> Keep `GEMINI_MODEL=` blank to use the built-in primary model and automatic fallback chain (`gemini-3-flash-preview` → `gemini-3.1-flash-lite` → `gemini-3.5-flash` → `gemini-3.5-flash-lite`), or specify a model ID override. Never commit real keys.

### 7.4 Routes, Sync & Verification Flags
- **`#/`** — Home visual showcase & Samuel Morse narrative
- **`#/transmit`** — Morse → English tapping, `Configure` keys, `Vocabulary (A–Z, 0–9)`, `Auto sentences`, speech output
- **`#/receive`** — English → Morse reply composer, live dot/dash preview, vibration + visual flash + low tone
- **`#/history`** — Unified cross-view transcript & calibration-safe `Clear history`
- **Two-tab offline sync:** Open `#/transmit` in Tab 1 and `#/receive` in Tab 2 — both share state in real time over `BroadcastChannel` (`ditdah.sync`).
- **Diagnostic URL flags:** Append `?debug#/transmit` (raw event telemetry) or `?demo#/transmit` (latency overlay, Blindfold Isolation, Quick Demo Reset).

### 7.5 Project Commands

| No. | Command | Action |
|:---:|---|---|
| **1** | `npm run lint` / `npm run lint:fix` | Biome lint, format, and Law 1 / Law 2 import rules |
| **2** | `npm run typecheck` | Typecheck `core` (DOM-free), `functions`, `tools`, and `app` |
| **3** | `npm test` | Run complete Vitest + `fast-check` suite (`vitest --run`) |
| **4** | `npm run build` | Typecheck, bundle Vercel endpoint (`api/predict.mjs`), and build `dist/` + `dist/sw.js` |
| **5** | `npm run eval:accuracy` | Regenerate [`docs/accuracy-table.md`](docs/accuracy-table.md) benchmark report |

### 7.6 Production Deployment
- **Vercel (`vercel.json`):** Build command `npm run build`, output directory `dist`, set `GEMINI_API_KEY` secret (`/api/predict` compiles to [`api/predict.mjs`](api/predict.mjs)).
- **Cloudflare Pages (`wrangler.toml`):** `npm run build` → `npx wrangler pages deploy dist --project-name ditdah` → `npx wrangler pages secret put GEMINI_API_KEY --project-name ditdah`.

---

## 8. Repository Map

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

## 9. Contributing, Acknowledgments & License

- **Contributing:** PRs are welcome! Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) first so contributions preserve **Laws 1–7** and pass every automated check.
- **Acknowledgments:**
  - Grounded in published AAC and Morse research from **MIO** (Kutner & Hadzidedic, 2022), **Project-Morse** (2019), **Arato et al.** (2014), and **Google SpeakFaster** (*Nature Communications*, 2024).
  - UI motion & shaders ported with attribution from **React Bits** (`GhostFibers`, `ColorBends`, `ScrollReveal`, `ScrollExpand`, `StaggeredMenu` under MIT + Commons Clause — see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)), animated with **GSAP** and **Lenis**.
  - Built and audited using **Kiro IDE**, **TypeScript**, **Vite**, **Vitest**, **fast-check**, and **Biome**.
- **License:** DitDah's source code is open-sourced under the **MIT License** — see [`LICENSE`](LICENSE). Third-party UI components remain governed by their respective terms in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
