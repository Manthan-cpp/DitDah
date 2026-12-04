---
inclusion: always
---

# Project Structure

## Directory boundaries (locked in Phase 0)

```text
/
├── plan.md, design.md, system-design.md   # authoritative planning docs (stay at root)
├── README.md, LICENSE                      # overview and setup; MIT
├── index.html, vite.config.ts              # Vite entry and config (service worker plugin)
├── package.json, biome.json, tsconfig*.json, vitest.config.ts, vercel.json, wrangler.toml, .env.example
├── public/          # copied into dist/: manifest.webmanifest, icons/, _headers
├── api/             # Vercel serverless endpoint (predict.mjs compiled from functions/lib/predict-handler.ts)
├── src/
│   ├── core/        # PURE TypeScript. Zero DOM, browser globals, timers, or network (Law 2)
│   ├── adapters/    # Thin shells over browser/OS APIs: pointer input, clock, TTS, vibration,
│   │   │            # storage (SessionStore), BroadcastChannel, connectivity, service worker
│   │   │            # registration
│   │   └── llm/     # Gemini client (dsp-conventions.md applies here: Law 1)
│   ├── sw/          # service worker template and precache list (stamped at build)
│   └── ui/          # Views, components, styles, design tokens
├── functions/       # Shared Gemini relay core (predict-handler.ts) and Cloudflare Pages adapter
├── docs/            # accuracy-table.md, performance.md, tuning.md (generated); roadmap.md,
│                    # kiro-usage.md (written)
├── scripts/         # Node scripts: eval, tune, build:lm, perf report, icons, PWA verify, Vite plugin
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

## Module map (as built; the first column is the plan's phase that built it)

| Phase | Module | Location |
|---|---|---|
| 1 | Design tokens, motion primitives | `src/ui/styles/` |
| 1 | Design-token preview page (`npm run preview:design`). Kept as a dev-only page; it is not in the production build | `src/ui/preview/` |
| 2 | Route table + pure `resolveHash` | `src/ui/router/routes.ts` |
| 2 | `hashchange` listener, canonical-hash rewriting | `src/ui/router/hash-router.ts` |
| 2 | Shell: nav, view swap, title, focus, live announcer | `src/ui/shell/shell.ts` |
| 2 | View templates (one `<h1 id="{route}-title" tabindex="-1">` each) | `src/ui/views/` |
| 2 | Buttons/cards; shell and view layout | `src/ui/styles/components.css`, `src/ui/styles/shell.css` |
| 3 | Input event type, pub/sub bus, gap tracker (silence flush), symbol draft | `src/core/input/` |
| 3 | Press-key adapter (pointer + Space/Enter, capture, discard policy) | `src/adapters/input/pointer-key.ts` |
| 3 | Monotonic clock, haptic tick | `src/adapters/clock.ts`, `src/adapters/haptics/tick.ts` |
| 4 | Dot/Dash keys, input readout + gap bar, debug panel (`?debug`) | `src/ui/components/` |
| 5 | ITU table (`char-table.ts`), trie, text codec, fixed-timing classifier (`timing.ts`) | `src/core/codec/` |
| 6 | Mulberry32 + Box-Muller PRNG, five impairment models, versioned presets, `simulate`, overlay data | `src/core/sim/` |
| 7 | Soft confidence bands, EWMA normalizer, calibration median + steps | `src/core/normalizer/` |
| 8 | Beam decoder; char trigram LM (`lm-corpus.txt` -> `lm-model.json`, built by `npm run build:lm`) | `src/core/decoder/` |
| 9 | Eval harness, pipelines, metrics; `aac-corpus.json` (results) and `dev-corpus.json` (tuning only) | `src/core/eval/`; scripts in `scripts/`; output `docs/accuracy-table.md`, `docs/tuning.md` |
| 10 | Session initialization & adaptive rhythm profile (calibration-ready core + persisted session) | `src/core/session/`, `src/core/normalizer/` |
| 11 | Streaming decoder: normalizer + beam search, one press at a time, `peek()` for suggestions | `src/core/decoder/stream.ts` |
| 11 | Speech queue (ordered, merges backlog, cold-start voices, lock/unlock), voice choice | `src/adapters/tts/` |
| 11 | Spoken Output Banner, decoded-word marks (dashed underline + ? icon), draft view | `src/ui/components/` |
| 12 | Vibration schedule (compiled once from the codec's `textToMorse`), reply chunking | `src/core/haptics/schedule.ts` |
| 12 | Vibration player (one timeline for vibration, pulse, tone), optional low tone, haptic tick | `src/adapters/haptics/` |
| 12 | Reply form (length guidance), haptic panel (pulse preview, fallback notice) | `src/ui/components/` |
| 13 | Prediction contract + Law 1 guard, prompt (`gemini-3-flash-preview` + fallbacks), response parser, taps saved | `src/core/predict/` |
| 13 | Debounced predictor (abort, 2.5 s timeout), relay and own-key transports (`ditdah.byok`), desktop key-binding dialog (`Configure`) | `src/adapters/llm/`, `src/ui/components/key-config.ts` |
| 13 | Stateless Gemini relay (shared handler, per-IP rate limiter, Vercel `api/predict.mjs`, Cloudflare `functions/`) | `functions/`, `api/predict.mjs` |
| 13 | Suggestion strip (tap to accept; opt-in `Auto sentences` toggle; "Offline — Manual Morse Active") | `src/ui/components/suggestion-strip.ts` |
| 14 | Session state: profile, prefs, draft, turns (ring buffer of 200), connectivity; pure reducer | `src/core/session/` |
| 14 | Session store (validated localStorage, debounced), BroadcastChannel sync | `src/adapters/storage/`, `src/adapters/sync/`, `src/adapters/connectivity.ts` |
| 14 | Browser services (speech, player, predictor, clock) and shared conversation wiring | `src/ui/services.ts`, `src/ui/views/talk-effects.ts` |
| 15 | Demo tools (`?demo`): live telemetry overlay, blindfold toggle, reset confirm; ephemeral `session.demo` slice | `src/ui/telemetry.ts`, `src/ui/components/demo-panel.ts`, `src/core/session/` |
| 17 | Accessibility audits (DOM and stylesheet), "Always reduce motion" setting | `src/ui/a11y.test.ts`, `src/ui/a11y-styles.test.ts`, `src/ui/motion-pref.ts` |
| 18 | Web manifest, icons, `_headers`, Vercel config | `public/manifest.webmanifest`, `public/icons/`, `public/_headers`, `vercel.json` |
| 18 | Service worker template (stamped at build with a content-hash cache version and the precache list), registration (production only) | `src/sw/`, `scripts/vite-pwa-plugin.ts`, `src/adapters/pwa/register.ts` |
| 18 | Build helpers: Vercel API bundler, icon generator, PWA verifier, `tsconfig.tools.json`, `vite.config.ts` | `scripts/build-api.mjs`, `scripts/make-icons.ts`, `scripts/verify-pwa.ts` |
| — | Shipped conversation workspace views: Transmit (`#/transmit`: keys, vocabulary A–Z/0–9, pace presets, decoding, suggestions, Configure, speech), Receive (`#/receive`: reply, live Morse preview, vibration/pulse/tone), History (`#/history`: shared log + Clear history) built from shared parts | `src/ui/views/conversation.ts`, `src/ui/views/transmit.ts`, `src/ui/views/receive.ts`, `src/ui/views/history.ts`, `src/ui/components/morse-preview.ts` |
| — | Home hero: static backdrop (glow, `+` markers) plus WebGL2 GhostFibers loaded on demand only with WebGL2 and without reduced motion (reduced motion turning on tears it down; any failure stays static); bottom-left copy on its own scrim | `src/ui/components/hero-backdrop.ts`, `src/ui/components/ghost-fibers.ts`, `src/ui/components/ghost-fibers.css` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/views/landing.ts` |
| — | Home history section (Home order: hero, history, scroll section): one screen tall, Morse history passage revealed word by word with scroll (React Bits ScrollReveal port: scrub, fade, blur 4 px, base opacity 0.1, 3° tilt levelling out; static and fully revealed under reduced motion) beside a lazy portrait of Samuel Morse (two columns from 900px, stacked below); the passage is one `<h2 id="history-title">` | `src/ui/components/scroll-reveal.ts`, `src/ui/components/scroll-reveal.css` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/views/landing.ts`, `src/ui/styles/shell.css`, `public/media/samuel-morse.jpg` |
| — | Home scroll section: React Bits ScrollExpand port that opens a frame to full bleed, then stays pinned for about 6.5 screen heights (`holdDistance: 6.5`): frame 1 holds for the first half screen height (`frames.delay: 0.5`), then it scrubs a 300-frame JPG sequence with scroll over the remaining 6 (frame 1 at rest, during the expansion, during the pause, and under reduced motion; ends on frame 300, no loop); title "DitDah resurrects Morse to bridge a gap in communication." (reduced size, override in `src/ui/styles/shell.css`) | `src/ui/components/scroll-expand.ts` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/components/scroll-expand.css`, `public/sequence/`, `src/ui/views/landing.ts` |
| — | Home scroll section captions: three frame-timed captions (frames 1–100, 101–200, 201–300), shown only while the section is fully expanded, driven by ScrollExpand's `frames.onFrame`; plain word spans (`aria-hidden`, full text as the `<p>`'s `aria-label`) in the body sans, revealed fast word by word on enter with a GSAP stagger (fade from opacity 0.1, blur 4 px, 8 px rise), fading out and drifting up on leave; caption 2's two halves are mirrored left and right with equal weight; no colons or semicolons in the copy; under reduced motion captions switch with plain opacity. Imported statically, inside the 150 KB budget | `src/ui/components/sequence-captions.ts`, `src/ui/components/sequence-captions.css`, `src/ui/motion/gsap.ts`, `src/ui/views/landing.ts` |
| — | Home page backdrop: a fixed, full-viewport ColorBends layer (React Bits port to raw WebGL, no `three`) under a 60% `--color-bg-base` dim overlay, behind everything below the hero; colours `--color-accent-primary`, `--color-accent-secondary`, `--color-accent-primary-text`; fades in with a GSAP scrub from the first history section's `top bottom` to `top top`, then stays still; loaded on demand only with WebGL and without reduced motion (reduced motion turning on tears it down; any failure leaves the plain background) | `src/ui/components/page-backdrop.ts`, `src/ui/components/color-bends.ts`, `src/ui/components/color-bends.css` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/views/landing.ts`, `src/ui/styles/shell.css` |
| — | Site navigation: staggered slide-in menu (React Bits StaggeredMenu port, GSAP timeline as in the original); a "Menu" toggle in the header, the panel inert while closed | `src/ui/components/staggered-menu.ts`, `src/ui/components/staggered-menu.css`, `index.html` |
| — | Motion: Lenis smooth scrolling synced to GSAP ScrollTrigger (native scroll on Transmit, Receive, History, and under reduced motion); shared reduced-motion check; GSAP registration | `src/ui/motion/smooth-scroll.ts`, `src/ui/motion/reduced.ts`, `src/ui/motion/gsap.ts` |
| 19 | Decoder warm-up (pure; app runs it when idle), LM lookup memo, performance report | `src/core/decoder/warmup.ts`, `src/core/decoder/char-lm.ts`, `scripts/perf-report.ts`, `docs/performance.md` |
| — | Deferred one-key mode and unbuilt items | `docs/roadmap.md` |

## Routing

- Hash-based: `#/`, `#/transmit`, `#/receive`, `#/history`.
  The menu (`NAV_ORDER`, opened from the header's "Menu" toggle) lists Home, Transmit, Receive, and
  History. Non-canonical hashes (case, trailing slashes, query strings) are rewritten with
  `history.replaceState`; unknown `#/…` paths show Home and announce "Page not found". Plain
  anchors like `#main` are not routes.
- The skip link is handled in `shell.ts` (it focuses the current view's `<h1>`), because its
  `#main` href would otherwise look like a navigation.
- **Site header:** the header floats transparently over the page on every route (absolutely
  positioned, no background or border; the brand and "Menu" toggle carry `--hero-text-shadow`).
  Inner-route `.view` top padding is `--header-height` plus `--space-3`, so content starts below
  it. On inner routes `.site-header__inner` follows the 72rem `.view` column and its side padding;
  on Home it runs edge to edge on `--page-edge`, in line with the hero copy. Styles are in
  `src/ui/styles/shell.css`.
- **View headings:** `.view h1` and `.view h2` use Home's sans-serif heading style
  (`--font-body`, semibold, -0.03em letter spacing). `--font-display` (monospace) stays on
  eyebrows, the brand, Morse glyphs, decoded text, and code-like values.
- **Narrow reading columns:** Transmit, Receive, and History (`.convo`, 48rem) centre a narrower
  column inside `.view`. The header aligns to the `.view` column, so at wide widths their `h1`
  sits indented from the brand.
- **Transmit, Receive, and History** share one session. Speech runs on Transmit (including 3 s
  auto-speak delay for typed/decoded turns) and reply vibration/pulse/tone runs on Receive, while
  History shows the shared transcript across both views and lets the user clear history without
  resetting calibration. Opening `#/transmit` and `#/receive` in two tabs on one machine keeps the
  conversation synchronized through `BroadcastChannel` (`ditdah.sync`). Settings and the timing
  profile are never mirrored across tabs.

## Tests

- Unit and property tests sit next to the code as `*.test.ts`. Node is the default test
  environment; DOM tests opt in with `// @vitest-environment happy-dom` on their first line.
- `tsconfig.core.json` excludes `src/core/**/*.test.ts` (tests import Vitest, which carries
  Node types). Tests are still type-checked by `tsconfig.json`.

## Deployment

- **Host: Vercel (primary) / Cloudflare Pages.** Static Vite build output (`dist/`) served with
  `vercel.json` headers (`no-cache` on `/sw.js`), plus one serverless function at `/api/predict`.
- **Serverless Gemini relay:** `functions/lib/predict-handler.ts` holds the shared Law 1-guarded
  relay handler, compiled by `scripts/build-api.mjs` (`npm run build:api`) into Vercel's
  `api/predict.mjs` (`maxDuration: 25` in `vercel.json`) and also wrapped by Cloudflare Pages
  Functions (`functions/api/predict.ts`). Holds `GEMINI_API_KEY` in an environment secret, stores
  nothing, does not log text, and keeps a best-effort per-IP rate limit in memory (`RATE_LIMIT_PER_MIN`,
  default 20, max 600).
- **Gemini model chain:** `src/core/predict/prompt.ts` defaults to `gemini-3-flash-preview` and
  steps through `['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']` if a
  model is unavailable or rate-limited (overridable via `GEMINI_MODEL`). Uses `thinkingLevel: 'minimal'`
  and `maxOutputTokens: 1000`.
- **On-demand chunk:** `assets/ghost-fibers-*` (9.55 KB gzipped) is not precached
  (`isOnDemand` in `src/sw/precache.ts`). The worker caches it the first time it loads; until then,
  and on devices without WebGL2, the hero keeps its static backdrop. `verify:pwa` checks it stays
  out of the precache list and out of the entry script.
- **On-demand chunk:** `assets/color-bends-*` (Home's page backdrop; 3.16 KB JS plus 0.12 KB CSS gzipped, per `docs/performance.md`) is also not precached
  (`ON_DEMAND_CHUNKS` in `src/sw/precache.ts`). The worker caches it the first time it loads; until then,
  without WebGL, or under reduced motion, Home below the hero shows the plain page background.
  `verify:pwa` checks it stays out of the precache list and out of the entry script.
- **Image sequence:** the Home scroll section's 300 frames in `public/sequence/` (about 12.5 MB)
  are left out of the precache list (`RUNTIME_ONLY` in `src/sw/precache.ts`, separate from
  `isOnDemand`). The worker caches each frame cache-first the first time it loads; offline before
  that, the section shows frame 1 or the nearest loaded frame.
- **Media:** the Home history portrait (`public/media/samuel-morse.jpg`, kept at or under 200 KB)
  is also left out of the precache list: `RUNTIME_ONLY` covers `media/` as well as `sequence/`.
  The worker caches it cache-first the first time it loads; without it the history section keeps
  its text and layout.
- **PWA files:** `public/manifest.webmanifest`, `public/icons/`, and `public/_headers` are copied
  into `dist/`; `scripts/vite-pwa-plugin.ts` writes `dist/sw.js`. `npm run verify:pwa` checks the
  result after a build. At the time of writing no live deployment exists; deploying is a separate
  step (see `README.md`).

## Design notes recorded for later phases

- **Silence flush (built):** `createGapTracker` in `src/core/input/gap-tracker.ts` turns silence
  into letter (3u) and word (7u) commits via `advance(now)`; Transmit's readout drives it per frame.
  Silence deadlines use the profile unit active when the kit mounts or pace presets change, and
  adaptive timing learned during tapping saves back to the profile. Contract: `.kiro/specs/input-abstraction-layer/`.
- **App input bus:** `src/main.ts` creates one bus, passed to views as `ctx.inputBus`. Decoding
  stages subscribe to it; they must not create their own.
- **Debug mode:** add `?debug` before the hash (`/?debug#/transmit`) to show the raw event panel.
- **Spasm cutoff (resolved):** `SPASM_OUTLIER_UNITS = 6` (not 4.5). A spasm-length press is
  still decoded as a dash but never trains the EWMA. A test checks that no genuine severe-preset
  dash crosses the cutoff.
- **accuracy-auditor (wired):** `PostFileSave` on `src/core/**/*.ts` runs `npm run eval:accuracy`
  (about 4 s). Kiro hooks fire on save and tool use, not git commits, so no pre-commit script.
- **Session store (replaces the profile-only store):** `ctx.session` (`SessionStore`, localStorage key
  `ditdah.session`, `schemaVersion: 1`) holds profile `{ unitMs, outputUnitMs, calibrated, inputMode }`,
  prefs, the draft (decoded words + tap count), turns, and connectivity (not saved). Stored data is
  rebuilt through core validators on load; an older `ditdah.profile` record is migrated once. The
  letter in progress is not saved: the decoder's timing state is not persisted, so it could not
  resume. Every view reads and writes the session; effects (speech, vibration) react to its
  actions, so they behave the same for changes from this page or the other tab.
- **Output unit vs input unit:** `profile.outputUnitMs` (default 275 ms, settable 150–600) drives
  vibration only. The input unit is never used for output (a test checks it).
- **Own API key:** `ditdah.byok` in localStorage, separate from the session, never synced, never logged.
- **Law 1 enforcement, three layers:** (1) `assertPredictionInput` accepts exactly
  `{ utterance, turns: [{ role, text }] }` and runs in the predictor, both transports, the prompt
  builder, and the relay; (2) a Biome rule forbids `src/core/predict`, `src/adapters/llm`, and
  `functions` from importing input, normalizer, simulator, decoder, eval, session, or timing code,
  and a test re-checks the imports; (3) tests capture real requests and assert no timing-like data.
- **Vibration limits (verify on the demo phone):** Chrome on Android needs a prior tap on the page,
  and reports vary on very short vibrations (a Chromium issue from 2025 says durations of 1000 ms
  or less may be ignored on some Android versions). Dots here are 275 ms. If they do not buzz on
  the target phone, the pulse and optional tone still show the rhythm and the panel says so.
- **Gemini privacy notice:** per Google's Gemini API Additional Terms (checked Nov 2026), on the
  unpaid tier Google uses submitted content and responses to improve its products, human reviewers
  may read it, and sensitive information should not be submitted. In the EEA, Switzerland, and the
  UK the paid-service terms apply to unpaid use too. Paid keys: Google does not use prompts to
  improve products. `Auto sentences` is off by default (Law 7), and BYOK keys stay in
  `ditdah.byok` via `src/adapters/llm/byok.ts`.
- **Demo flag:** add `?demo` before the hash (`/?demo#/transmit`) for the telemetry overlay, Blindfold Isolation (mutes sender-side speech and tone only, not persisted), and Quick Demo Reset.
- **PWA:** the service worker is stamped at build time (`vite-pwa-plugin`), registered only in production, caches the shell and the language model, and never touches `/api/`. Offline install on a real phone has not been verified yet.
- **Decoder warm-up:** `main.ts` runs `warmUpDecoder` when the browser is idle. Latency budget and measurements are in `docs/performance.md`.
