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
├── package.json, biome.json, tsconfig*.json, vitest.config.ts, wrangler.toml, .env.example
├── public/          # copied into dist/: manifest.webmanifest, icons/, _headers
├── src/
│   ├── core/        # PURE TypeScript. Zero DOM, browser globals, timers, or network (Law 2)
│   ├── adapters/    # Thin shells over browser/OS APIs: pointer input, clock, TTS, vibration,
│   │   │            # storage (SessionStore), BroadcastChannel, connectivity, service worker
│   │   │            # registration
│   │   └── llm/     # Gemini client (dsp-conventions.md applies here: Law 1)
│   ├── sw/          # service worker template and precache list (stamped at build)
│   └── ui/          # Views, components, styles, design tokens
├── functions/       # Cloudflare Pages Functions: the stateless Gemini relay only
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
| 10 | Calibration flow (`#/calibrate`); writes the timing profile through the session store | `src/ui/views/calibrate.ts` |
| 11 | Streaming decoder: normalizer + beam search, one press at a time, `peek()` for suggestions | `src/core/decoder/stream.ts` |
| 11 | Speech queue (ordered, merges backlog, cold-start voices, lock/unlock), voice choice | `src/adapters/tts/` |
| 11 | Spoken Output Banner, decoded-word marks (dashed underline + ? icon), draft view | `src/ui/components/` |
| 12 | Vibration schedule (compiled once from the codec's `textToMorse`), reply chunking | `src/core/haptics/schedule.ts` |
| 12 | Vibration player (one timeline for vibration, pulse, tone), optional low tone, haptic tick | `src/adapters/haptics/` |
| 12 | Reply form (length guidance), haptic panel (pulse preview, fallback notice) | `src/ui/components/` |
| 13 | Prediction contract + Law 1 guard, prompt, response parser, taps saved | `src/core/predict/` |
| 13 | Debounced predictor (abort, 2.5 s timeout), relay and own-key transports, own-key store | `src/adapters/llm/` |
| 13 | Stateless Gemini relay (Pages Function), rate limiter, `.env.example`, `wrangler.toml` | `functions/` |
| 13 | Suggestion strip (tap to accept; "Offline — Manual Morse Active") | `src/ui/components/suggestion-strip.ts` |
| 14 | Session state: profile, prefs, draft, turns (ring buffer of 200), connectivity; pure reducer | `src/core/session/` |
| 14 | Session store (validated localStorage, debounced), BroadcastChannel sync, `?role=` | `src/adapters/storage/`, `src/adapters/sync/`, `src/adapters/connectivity.ts` |
| 14 | Browser services (speech, player, predictor, clock), Talk wiring and effects | `src/ui/services.ts`, `src/ui/views/talk*.ts` |
| 15 | Demo tools (`?demo`): live telemetry overlay, blindfold toggle, reset confirm; ephemeral `session.demo` slice | `src/ui/telemetry.ts`, `src/ui/components/demo-panel.ts`, `src/core/session/` |
| 17 | Accessibility audits (DOM and stylesheet), "Always reduce motion" setting | `src/ui/a11y.test.ts`, `src/ui/a11y-styles.test.ts`, `src/ui/motion-pref.ts` |
| 18 | Web manifest, icons, `_headers` | `public/manifest.webmanifest`, `public/icons/`, `public/_headers` |
| 18 | Service worker template (stamped at build with a content-hash cache version and the precache list), registration (production only) | `src/sw/`, `scripts/vite-pwa-plugin.ts`, `src/adapters/pwa/register.ts` |
| 18 | Build helpers: icon generator, PWA verifier, `tsconfig.tools.json`, `vite.config.ts` | `scripts/make-icons.ts`, `scripts/verify-pwa.ts` |
| — | Transmit (Morse → English: keys, decoding, suggestions, speech) and Receive (English → Morse: reply, live Morse preview, vibration) built from shared conversation parts; Talk uses the same parts | `src/ui/views/conversation.ts`, `src/ui/views/transmit.ts`, `src/ui/views/receive.ts`, `src/ui/components/morse-preview.ts` |
| — | Home hero: static backdrop (glow, `+` markers) plus WebGL2 GhostFibers loaded on demand only with WebGL2 and without reduced motion (reduced motion turning on tears it down; any failure stays static); bottom-left copy on its own scrim | `src/ui/components/hero-backdrop.ts`, `src/ui/components/ghost-fibers.ts`, `src/ui/components/ghost-fibers.css` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/views/landing.ts` |
| — | Home history section (Home order: hero, history, scroll section): one screen tall, Morse history passage revealed word by word with scroll (React Bits ScrollReveal port: scrub, fade, blur 4 px, base opacity 0.1, 3° tilt levelling out; static and fully revealed under reduced motion) beside a lazy portrait of Samuel Morse (two columns from 900px, stacked below); the passage is one `<h2 id="history-title">` | `src/ui/components/scroll-reveal.ts`, `src/ui/components/scroll-reveal.css` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/views/landing.ts`, `src/ui/styles/shell.css`, `public/media/samuel-morse.jpg` |
| — | Home scroll section: React Bits ScrollExpand port that opens a frame to full bleed, then stays pinned for about 6.5 screen heights (`holdDistance: 6.5`): frame 1 holds for the first half screen height (`frames.delay: 0.5`), then it scrubs a 300-frame JPG sequence with scroll over the remaining 6 (frame 1 at rest, during the expansion, during the pause, and under reduced motion; ends on frame 300, no loop); title "DitDah resurrects Morse to bridge a gap in communication." (reduced size, override in `src/ui/styles/shell.css`) | `src/ui/components/scroll-expand.ts` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/components/scroll-expand.css`, `public/sequence/`, `src/ui/views/landing.ts` |
| — | Home scroll section captions: three frame-timed captions (frames 1–100, 101–200, 201–300), shown only while the section is fully expanded, driven by ScrollExpand's `frames.onFrame`; plain word spans (`aria-hidden`, full text as the `<p>`'s `aria-label`) in the body sans, revealed fast word by word on enter with a GSAP stagger (fade from opacity 0.1, blur 4 px, 8 px rise), fading out and drifting up on leave; caption 2's two halves are mirrored left and right with equal weight; no colons or semicolons in the copy; under reduced motion captions switch with plain opacity. Imported statically, inside the 150 KB budget | `src/ui/components/sequence-captions.ts`, `src/ui/components/sequence-captions.css`, `src/ui/motion/gsap.ts`, `src/ui/views/landing.ts` |
| — | Home page backdrop: a fixed, full-viewport ColorBends layer (React Bits port to raw WebGL, no `three`) under a 60% `--color-bg-base` dim overlay, behind everything below the hero; colours `--color-accent-primary`, `--color-accent-secondary`, `--color-accent-primary-text`; fades in with a GSAP scrub from the first history section's `top bottom` to `top top`, then stays still; loaded on demand only with WebGL and without reduced motion (reduced motion turning on tears it down; any failure leaves the plain background) | `src/ui/components/page-backdrop.ts`, `src/ui/components/color-bends.ts`, `src/ui/components/color-bends.css` (third-party, see `THIRD_PARTY_NOTICES.md`), `src/ui/views/landing.ts`, `src/ui/styles/shell.css` |
| — | Site navigation: staggered slide-in menu (React Bits StaggeredMenu port, GSAP timeline as in the original); a "Menu" toggle in the header, the panel inert while closed | `src/ui/components/staggered-menu.ts`, `src/ui/components/staggered-menu.css`, `index.html` |
| — | Motion: Lenis smooth scrolling synced to GSAP ScrollTrigger (native scroll on Transmit, Receive, Talk, and under reduced motion); shared reduced-motion check; GSAP registration | `src/ui/motion/smooth-scroll.ts`, `src/ui/motion/reduced.ts`, `src/ui/motion/gsap.ts` |
| 19 | Decoder warm-up (pure; app runs it when idle), LM lookup memo, performance report | `src/core/decoder/warmup.ts`, `src/core/decoder/char-lm.ts`, `scripts/perf-report.ts`, `docs/performance.md` |
| — | Deferred one-key mode and unbuilt items | `docs/roadmap.md` |

## Routing

- Hash-based: `#/`, `#/calibrate`, `#/transmit`, `#/receive`, `#/talk`, `#/settings`, `#/about`.
  The menu (`NAV_ORDER`, opened from the header's "Menu" toggle) lists Home, Transmit, Receive, and Settings; Calibration, About, and
  Talk are linked from Home (and Settings). Non-canonical hashes
  (case, trailing slashes, query strings) are rewritten with `history.replaceState`; unknown
  `#/…` paths show Home and announce "Page not found". Plain anchors like `#main` are not routes.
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
- **Narrow reading columns:** Transmit and Receive (`.convo`, 48rem) and Calibrate
  (`.calibrate`, 40rem) centre a narrower column inside `.view`. The header aligns to the `.view`
  column, so at wide widths their `h1` sits indented from the brand. On Talk, Settings, and
  About the `h1` lines up with the brand.
- Talk has one page heading plus two panes: "Your messages" (history, decoded words, suggestions,
  reply vibration, keys) and "Partner view" (spoken banner, history, reply box). From 900px both
  show side by side (single-device split screen). Below that only your side shows.
- **Transmit and Receive** share one session. Speech runs on Transmit and reply vibration on
  Receive, so on one phone the person tapping hands it over for the reply. Two tabs, one on each,
  stay in step through `BroadcastChannel` like the Talk roles do.
- **Two-device demo, no network:** open `/?role=sender#/talk` in one tab and `/?role=partner#/talk`
  in another. Each tab builds and shows only its side, and the conversation is mirrored through
  `BroadcastChannel` (same machine, works offline). Speech plays on the partner tab; the reply is
  felt on the sender tab. Without `?role` a page builds both sides, so two such tabs would both
  speak and vibrate. Settings and the timing profile are never mirrored.

## Tests

- Unit and property tests sit next to the code as `*.test.ts`. Node is the default test
  environment; DOM tests opt in with `// @vitest-environment happy-dom` on their first line.
- `tsconfig.core.json` excludes `src/core/**/*.test.ts` (tests import Vitest, which carries
  Node types). Tests are still type-checked by `tsconfig.json`.

## Deployment

- **Host: Cloudflare Pages.** Static Vite build output (`dist/`) served from Pages.
- **Pages Functions** (`functions/`) are used only for the stateless Gemini relay (`/api/predict`):
  API key in a Pages secret (`GEMINI_API_KEY`), no storage, no logging of text, best-effort
  per-IP rate limit in memory (add a Cloudflare rate-limiting rule for a hard cap). See
  `functions/README.md`. `wrangler.toml` holds only non-secret project settings.
- Gemini model names change often. The relay reads `GEMINI_MODEL`; the default in
  `src/core/predict/prompt.ts` must be re-checked against Google's current model list before deploy. Checked 30 Nov 2026:
  `gemini-3.5-flash-lite` is listed as Stable on aistudio.google.com/docs/models. Whether the free
  tier covers it was not checked.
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
  into letter (3u) and word (7u) commits via `advance(now)`; the Talk readout drives it per frame.
  **Known limitation:** nothing calls the tracker's `setUnitMs` while Talk is open. Silence
  deadlines use the profile unit read when Talk mounts; the unit learned during a session is saved
  to the profile and reaches the tracker the next time Talk opens. Contract: `.kiro/specs/input-abstraction-layer/`.
- **App input bus:** `src/main.ts` creates one bus, passed to views as `ctx.inputBus`. Decoding
  stages subscribe to it; they must not create their own.
- **Debug mode:** add `?debug` before the hash (`/?debug#/talk`) to show the raw event panel.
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
- **Gemini privacy notice (shown before suggestions can be turned on):** per Google's Gemini API
  Additional Terms (checked Nov 2026), on the unpaid tier Google uses submitted content and
  responses to improve its products, human reviewers may read it, and sensitive information should
  not be submitted. In the EEA, Switzerland, and the UK the paid-service terms apply to unpaid use
  too. Paid keys: Google does not use prompts to improve products. Re-check these terms before the
  final submission; the notice text is in `src/ui/views/settings.ts`.
- **Demo flag:** add `?demo` before the hash (`/?demo#/talk`) for the telemetry overlay, Blindfold Isolation (mutes sender-side speech and tone only, not persisted), and Quick Demo Reset.
- **PWA:** the service worker is stamped at build time (`vite-pwa-plugin`), registered only in production, caches the shell and the language model, and never touches `/api/`. Offline install on a real phone has not been verified yet.
- **Decoder warm-up:** `main.ts` runs `warmUpDecoder` when the browser is idle. Latency budget and measurements are in `docs/performance.md`.
