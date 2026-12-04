# DitDah — "One Bit, Full Voice"

DitDah lets a person who can make one reliable movement (a finger tap, or a switch press) hold a
two-way conversation. They tap Morse code. DitDah learns their rhythm, decodes the taps, speaks
the words to the person they are talking to, and turns that person's typed reply into vibration
they can feel. It runs in an ordinary phone browser, installs as an offline app, and needs no
extra hardware.

It is built for people who are deafblind or have severe motor impairment (for example ALS or
locked-in syndrome) and have a single input they can control.

**Kiroween Hackathon 2026, Resurrection track.** Morse code carried the first public telegraph
message in 1844 and stopped being a required international maritime distress mode on
1 February 1999. DitDah ("Speak in dots and dashes.") resurrects it with three layers that earlier
Morse tools for deafblind people did not have: an adaptive timing normalizer, a beam-search
decoder over a character language model, and SpeakFaster-style LLM phrase expansion that the user
must confirm or opt into.

## How Kiro was used

DitDah is organized around spec-driven development and automated guardrails in [`.kiro/`](.kiro/):

- **[10 feature specs](.kiro/specs/)** — EARS requirements, design architecture, and verified tasks spanning [`morse-codec-foundation`](.kiro/specs/morse-codec-foundation/), [`input-abstraction-layer`](.kiro/specs/input-abstraction-layer/), [`gemini-auto-sentences`](.kiro/specs/gemini-auto-sentences/), [`conversation-views`](.kiro/specs/conversation-views/), and the six landing/chrome specs.
- **[5 scoped steering files](.kiro/steering/)** — always-on architecture laws ([`tech.md`](.kiro/steering/tech.md), [`structure.md`](.kiro/steering/structure.md), [`product.md`](.kiro/steering/product.md)) plus path-scoped rules for DSP/LLM isolation ([`dsp-conventions.md`](.kiro/steering/dsp-conventions.md)) and WCAG AA/AAA accessibility ([`accessibility-rules.md`](.kiro/steering/accessibility-rules.md)).
- **[4 active IDE hooks](.kiro/hooks/)** — live checks on save that run Biome (`lint-on-save.json`), regenerate decoder benchmarks (`accuracy-auditor.json`), enforce WCAG contrast tokens (`a11y-contrast-guard.json`), and prove timing data never leaks to the LLM (`law1-privacy-guard.json`).
- **Full write-up & verified catches:** see [`docs/kiro-usage.md`](docs/kiro-usage.md) for every spec, architectural catch, and drift reconciliation.

## Read this first: what is and is not claimed

- **AI-assisted texting rate, not real-time.** This is careful texting, not a phone call.
  No words-per-minute figure is claimed anywhere. Typing speed has not been measured with real
  users.
- **All impaired-user timing data is synthetic.** No public dataset of impaired-user Morse
  timing exists, so every accuracy number comes from a seeded simulator of jitter, fatigue,
  tremor, spasms, and missed or doubled taps (`src/core/sim/`). The numbers compare decoders under
  the same conditions. They do not predict how real people will do.
- **The LLM stage has no measured accuracy or speed-up.** The evaluation harness measures
  decoding only. SpeakFaster's published results are Google's, not DitDah's.
- **Nothing has been run on real hardware by real users.** Offline install on a phone,
  vibration of short pulses on Android, and screen readers (NVDA, VoiceOver, TalkBack) are not
  verified. Automated checks cover structure, keyboard order, and contrast only.
- **One-key mode is not built.** The two-key mode (a Dot key and a Dash key) is what ships. The
  one-key, hold-to-dash mode is deferred and written up in [`docs/roadmap.md`](docs/roadmap.md).

## What it does

- **Home** (`#/`): interactive GhostFibers & ColorBends landing experience, Morse history scroll reveal, 300-frame scrubbed telegraph story, and entry points into Transmit and Receive.
- **Transmit** (`#/transmit`, Morse to English): sticky Dot (`Dit`) and Dash (`Dah`) keys (pointer, touch, or Space/Enter), custom key/switch bindings (`Configure`), a full **Vocabulary (`A–Z`, `0–9`)** reference grid, pace presets (`Very slow` through `Very fast`), live decoding with low-confidence word flags, **Auto sentences** (opt-in Gemini prediction), and automatic/manual speech synthesis.
- **Receive** (`#/receive`, English to Morse): type a reply, see its exact Morse as you type, and feel it as vibration with a synchronized pulse and optional tone.
- **History** (`#/history`): unified conversation timeline synced across Transmit and Receive, with spoken/replayed turns and calibration-preserving `Clear history`.
- **Phrase suggestions** (optional, off by default via `Auto sentences`): after a few letters, one to three context-aware phrases or sentence completions are offered (Law 1 + Law 7).
- **Saved conversation**: settings, the learned rhythm, and the last 200 turns are kept in
  `localStorage` on the device.
- **Two-tab demo with no network**: see [Two-device demo](#two-device-demo).
- **Offline**: encode, decode, calibration, speech, vibration, and storage work without a
  connection. Only phrase suggestions use the network.

## How decoding works

1. **Adaptive timing normalizer** (`src/core/normalizer/`). Keeps a running estimate of the
   person's base unit (an exponentially weighted average that only learns from clear presses and
   never from spasm-length ones). Ambiguous durations and gaps are passed on as ranked
   candidates with probabilities, never collapsed early.
2. **Sequence decoder** (`src/core/decoder/`). Beam search (width 3) over the ITU-R M.1677-1
   trie, scored by a character trigram language model trained on a small phrase list. It recovers
   from some mis-timed symbols and gaps and flags words it is unsure of.
3. **LLM phrase prediction** (`src/core/predict/`, `src/adapters/llm/`, `functions/`). Sends
   decoded text and recent conversation turns to Google Gemini and gets back suggested phrases.
   **Timing never reaches the LLM** (Law 1). Optional, and the user must accept each suggestion.

In two-key mode the key decides dot or dash with certainty, and the normalizer only classifies
the gaps. In full-timing mode (one key, simulated only so far) it classifies both (Law 4).

## Measured results

Generated by `npm run eval:accuracy` from [`docs/accuracy-table.md`](docs/accuracy-table.md), which
has the full tables. 40 phrases, 10 seeds, 400 runs per cell, synthetic input. "Word" is
1 minus word error rate. "Exact" is the share of phrases decoded with no error at all. "Fixed" is a
150 ms hard-threshold baseline that never adapts. "Beam" is the full pipeline.

**Calibrated start, two-key input (the demo mode):**

| Profile | Fixed word | Fixed exact | Beam word | Beam exact |
|---|---:|---:|---:|---:|
| healthy | 100.0% | 100.0% | 100.0% | 100.0% |
| mild | 76.9% | 54.8% | 77.0% | 54.8% |
| moderate | 52.6% | 28.0% | 52.8% | 28.0% |
| severe | 22.0% | 1.5% | 20.6% | 1.5% |

**Uncalibrated start (calibration skipped), two-key input:**

| Profile | Fixed word | Fixed exact | Beam word | Beam exact |
|---|---:|---:|---:|---:|
| healthy | 41.5% | 41.5% | 80.0% | 80.0% |
| mild | 28.4% | 14.5% | 56.5% | 34.8% |
| moderate | 12.5% | 1.8% | 29.6% | 12.5% |
| severe | 4.6% | 0.8% | 6.5% | 0.8% |

**Calibrated start, full-timing single-channel input (one key, simulated):**

| Profile | Fixed word | Fixed exact | Beam word | Beam exact |
|---|---:|---:|---:|---:|
| healthy | 100.0% | 100.0% | 100.0% | 100.0% |
| mild | 68.9% | 35.3% | 71.3% | 38.5% |
| moderate | 50.6% | 20.3% | 55.2% | 22.0% |
| severe | 22.0% | 3.0% | 25.4% | 4.5% |

What this says, plainly:

- With a calibrated start and two keys, beam search is level with the fixed baseline (within about
  1.5 points of word accuracy either way, and slightly worse at severe). Its gains show up when
  calibration is skipped and when one key must classify both presses and gaps.
- Moderate and severe profiles lose most whole phrases. That is why decoded words are shown to
  the user, low-confidence words are marked, and suggestions need an explicit accept.
- Per-press classification before decoding (single-channel, uncalibrated start, no missed or
  doubled taps) is better with the adaptive normalizer than with fixed thresholds: symbol accuracy
  98.1% against 88.8% (healthy) and 88.1% against 81.2% (severe). The full table is in
  `docs/accuracy-table.md`.

**Speed and size** (from [`docs/performance.md`](docs/performance.md), one development machine,
synthetic input):

- Beam search cost is about 0.03 to 0.05 ms per word on average, and the worst phrase in 3,200
  runs is about 0.1 to 0.3 ms per word, against a budget of 10 ms. The figure is the fastest of
  three timings per decode, after a warm-up; the first decode in a fresh process, before
  warm-up, is reported separately. An earlier committed table showed a 15.142 ms worst case. That
  was a machine pause, not a slow decode, as `docs/performance.md` explains.
- Production bundle, initial load: **101.61 KB gzipped**, with the language model inside the
  JavaScript (about 50 KB of it is GSAP, ScrollTrigger, and Lenis for the motion). The budget is 150 KB. The WebGL2 hero
  (9.55 KB gzipped) is a separate chunk fetched only on Home when it can run, and is not
  precached.
- Not measured: frame rate, touch latency, and battery on real phones.
## Home hero

The Home screen's backdrop is the React Bits GhostFibers component (glowing fibers rendered with
WebGL2), ported to a plain TypeScript module and coloured from the palette. It loads only on Home,
only where the browser has WebGL2, and never with reduced motion (the system setting or the app's
"Always reduce motion"). Everywhere else, including when WebGL2 fails, the hero shows a static
obsidian backdrop with a violet and lavender glow and faint `+` markers. The copy sits at the
bottom left with no scrim over the fibers; a soft dark text shadow keeps it legible.

Below the hero, a one-screen history section reveals a short passage on Morse code word by word
as you scroll (a port of React Bits ScrollReveal), beside a portrait of Samuel Morse. Under
reduced motion the passage is shown in full. The scroll section ("DitDah resurrects Morse to bridge a gap in communication.") follows it.

The hero port, the ScrollReveal port, and the site menu (a port of React Bits StaggeredMenu, animated with a GSAP timeline as in the original) keep their original licence (MIT + Commons Clause), see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Prior art

DitDah is not the first Morse tool for deafblind people. These were checked against their
primary sources.

- **MIO** (Kutner and Hadzidedic, Durham University, IEEE Haptics Symposium 2022;
  [arXiv:2205.04802](https://arxiv.org/abs/2205.04802)). An Android vibrotactile Morse interface
  with a three-button keypad (dot, square, dash) and 200 ms and 600 ms vibrations, evaluated with
  two deafblind participants. Fixed timing, no AI.
- **Samsung Good Vibes** (2019). A two-way vibrotactile Morse app with one interface for the
  deafblind user and one for a sighted user. It is known here only through the MIO paper, which
  found no published usability study of it.
- **Project-Morse** (HackUTD IV, December 2019;
  [Devpost](https://devpost.com/software/project-morse)). Morse, text, voice, and vibration for
  deafblind users. Its "What's Next" section proposed using machine learning to give suggestive
  simplifications for common phrases. DitDah builds a layer of that kind.
- **Arato et al.** (2014; [Springer](https://link.springer.com/chapter/10.1007/978-3-319-08599-9_59)).
  SMS on an Android phone for one Hungarian deafblind person, using Morse and Braille on
  vibration. The MIO paper reports about 15 characters per minute for known text and 10 for
  unknown text.
- **SpeakFaster** (Google, *Nature Communications*, 2024;
  [article](https://www.nature.com/articles/s41467-024-53873-3)). An LLM expands abbreviated
  text for eye-gaze typists with ALS: 57% fewer motor actions than a predictive keyboard in
  offline simulation, and text entry 29 to 60% faster in lab and field tests with two ALS users.
  DitDah applies the expansion idea to Morse tapping. Those numbers are theirs.

## Architecture

The rules every change must follow are in [`system-design.md`](system-design.md) (Laws 1 to 7 and
a section per phase). Visual and motion language is in [`design.md`](design.md). The build plan is
[`plan.md`](plan.md).

```text
ui  ──▶  adapters  ──▶  core
ui  ─────────────────▶  core
```

| Law | Rule | Enforced by |
|---|---|---|
| 1 | Timing never reaches the LLM. | `assertPredictionInput` in the predictor, both transports, the prompt builder, and the relay; a Biome import rule; request-capture tests |
| 2 | `src/core/` is pure: no DOM, clocks, storage, or network. | `tsconfig.core.json` (no DOM types) and Biome `noRestrictedImports` and `noRestrictedGlobals` |
| 3 | Durations come from a monotonic clock. | Timing reads `performance.now()` through `src/adapters/clock.ts`; `Date.now()` is used only for display timestamps and ids; Biome denies `Date` in core |
| 4 | `inputId` carries channel identity. | Event shape `{ timestamp, duration, inputId }`; normalizer tests |
| 5 | Every random component takes a seed. | Mulberry32 PRNG; no `Math.random()` in core |
| 6 | Local-first. | Only phrase prediction touches the network; the service worker never touches `/api/` |
| 7 | Explicit confirmation. | Suggestions need an accept; low-confidence words are marked |

**Hosting.** A static Vite build (`dist/`) served on Vercel (with `api/predict.mjs` compiled by `npm run build:api` from `functions/lib/predict-handler.ts`) or Cloudflare Pages (`functions/api/predict.ts`). The relay holds the Gemini key in an environment secret, stores nothing, does not log text, and keeps a best-effort per-IP rate limit in memory. **Offline.** A service worker caches the app shell and the language model; the app installs from a web manifest. See [`functions/README.md`](functions/README.md) for the relay.

**Other documents:** [`docs/accuracy-table.md`](docs/accuracy-table.md),
[`docs/performance.md`](docs/performance.md), [`docs/tuning.md`](docs/tuning.md),
[`docs/roadmap.md`](docs/roadmap.md), and [`docs/kiro-usage.md`](docs/kiro-usage.md) (how Kiro was
used). The `.kiro/` folder holds the specs, steering files, and hooks.

## Run it locally

Requires Node 24 (see `.nvmrc`) and npm.

```bash
npm ci
npm run dev        # dev server; the service worker is not registered in dev
```

Open the URL Vite prints. Without the relay, phrase suggestions show "Offline — Manual Morse
Active" and everything else works.

Useful URL flags: `?debug` shows the raw event panel (`/?debug#/transmit`), and `?demo` shows demo tools (telemetry overlay, Blindfold Isolation, Quick Demo Reset) (`/?demo#/transmit`).

### Two-device demo

No network is needed. On one machine, open `#/transmit` in one tab and `#/receive` in another. The conversation is mirrored through `BroadcastChannel` (`ditdah.sync`). Speech plays on Transmit, and the reply is felt on Receive. Settings and the timing profile are never mirrored.

## Commands

| Command | What it does |
|---|---|
| `npm run lint` / `npm run lint:fix` | Biome check (lint, format, import order) |
| `npm run typecheck` | Core (no DOM types), relay (Workers types), build tools, then the app |
| `npm test` | Vitest, one run (994 tests) |
| `npm run build` | Typecheck, then production build to `dist/` with the service worker |
| `npm run preview` | Serve `dist/` locally; the service worker registers here |
| `npm run eval:accuracy` | Regenerate `docs/accuracy-table.md` (exits non-zero if beam search is over its 10 ms budget) |
| `npm run eval:tune` | Sweep decoder settings on a separate dev corpus, writes `docs/tuning.md` |
| `npm run build:lm` | Retrain the character language model from `src/core/decoder/lm-corpus.txt` |
| `npm run perf:report` | Regenerate `docs/performance.md` (run `npm run build` first for bundle sizes) |
| `npm run build:icons` | Regenerate `public/icons/` |
| `npm run verify:pwa` | After a build, check the manifest, icons, stamped service worker, and offline model |

### Verify the offline app

```bash
npm run build
npm run verify:pwa   # structure check of dist/
npm run preview      # then open the printed URL
```

In Chrome, open DevTools, then Application, then Service Workers, confirm the worker is active,
tick Offline, and reload. The app should still load and decode. `verify:pwa` checks files, not
behaviour on a phone; installing and going offline on a real device is still to be verified.

## Deploy

The repository ships ready for **Vercel** (`vercel.json` + `api/predict.mjs`) and **Cloudflare Pages** (`functions/` + `wrangler.toml`):

1. Push the repository to GitHub and import it in **Vercel** (recommended) or Cloudflare Pages.
2. Build settings: build command `npm run build` (runs typechecks, `npm run build:api`, and `vite build`), output directory `dist`.
3. Add environment variables:
   - `GEMINI_API_KEY` (encrypted secret): a key from Google AI Studio. **Never commit it.** It must not appear in client code or bundles; the stateless relay is the only place that reads it.
   - `GEMINI_MODEL` (optional): defaults to `gemini-3-flash-preview` with automatic fallback through `gemini-3.1-flash-lite`, `gemini-3.5-flash`, and `gemini-3.5-flash-lite`.
   - `RATE_LIMIT_PER_MIN` (optional): per-IP rate limit, default 20 (capped at 600).
4. Deploy. Open `/#/transmit`, toggle **Auto sentences** on, and tap a few letters to test phrase suggestions.

For Cloudflare Pages CLI deployment:

```bash
npm run build
npx wrangler pages deploy dist --project-name ditdah
npx wrangler pages secret put GEMINI_API_KEY --project-name ditdah
```

## Privacy

Phrase suggestions send the decoded text and recent conversation turns to Google Gemini, through
the relay or with a key the user pastes into Settings (stored only on that device). On Google's
unpaid tier, Google may use submitted content to improve its products and human reviewers may
read it, so sensitive information should not be sent. Different terms apply in the EEA,
Switzerland, and the UK, and for paid keys. The app shows this notice before suggestions can be
turned on. Re-check Google's terms before relying on this text. Everything else stays on the
device.

## Repository map

```text
src/core/        pure logic: codec, simulator, normalizer, decoder, evaluation, session, predict
src/adapters/    browser shells: pointer input, clock, speech, vibration, storage, sync, LLM, PWA
src/ui/          views, components, design tokens, styles
src/sw/          service worker template
api/             Vercel serverless endpoint (predict.mjs compiled from functions/)
functions/       shared Gemini relay handler + Cloudflare Pages adapter
scripts/         API bundler, evaluation, tuning, icons, performance report, PWA check
docs/            generated tables and written reports
.kiro/           specs, steering files, and hooks
```

## License

MIT. See [`LICENSE`](LICENSE).