# DitDah — System Design & Computer Architecture Specification

**Companion Architectural Rulebook for `plan.md` (Phases 0–22) and `design.md`**  
**Kiroween 2026 · Resurrection Track · "One Bit, Full Voice"**

---

## How AI Agents Must Use This Document

Before writing, editing, or refactoring any file during **Phase N** of `plan.md`:

1. Read **Section 1 (Global System Architecture & Invariants)** and **Section 2 (Compute, Timing & Memory Model)**.
2. Read the exact **Phase N** subsection in **Section 3** in full.
3. Verify that your planned design satisfies every **Contract**, **Algorithmic Rule**, **Latency/Complexity Budget**, and **Forbidden Pattern** listed for Phase N.
4. If a rule in `plan.md` conflicts with a rule in this document, **stop and surface the conflict explicitly** rather than silently choosing one.

---

## 1. Global System Architecture & Invariants

### 1.1 End-to-End Pipeline Topology

DitDah is structured as a **strictly layered, unidirectional, local-first signal-processing and AAC pipeline** with a separate **return-channel haptic scheduler**:

```text
[FORWARD CHANNEL: Deafblind / Motor-Impaired User -> Conversation Partner]

  Physical Input (2-Key Buttons / 1-Key Switch / Synthetic Simulator)
        │  emits monotonic (timestamp, duration, inputId)
        ▼
  Input Abstraction Event Bus (Pub/Sub, decoupled from DOM)
        │  raw press & inter-press gap stream
        ▼
  Adaptive Timing Normalizer (Online EWMA + Confidence-Band Classifier)
        │  emits probabilistic symbol candidates & gap classifications
        ▼
  Sequence Decoder (ITU-R M.1677-1 Trie + Beam Search k=3 + Char N-Gram LM)
        │  commits words with confidence scores [0..1]
        ├──────────────────────────────────────────────────────┐
        ▼                                                      ▼
  Incremental TTS Output                          Session State Machine (Local-First)
  (Web Speech API + Visual Fallback)                    │  text + history ONLY (never timing)
                                                        ▼
                                                  LLM Phrase Prediction (Optional Network)
                                                  (1–3 explicit-accept suggestions)

[RETURN CHANNEL: Conversation Partner -> Deafblind User]

  Partner Reply Text (Length-bounded)
        │
        ▼
  Morse Encoder (Pure ITU-R M.1677-1 Table)
        │
        ▼
  Output Haptic Scheduler (Generous Fixed Output Unit, Drift-Compensated Clock)
        ├──────────────────────────────────────────────────────┐
        ▼                                                      ▼
  Vibration API Sequence                        Synchronized Visual Preview Pulse
```

### 1.2 Seven Non-Negotiable Global Invariants

1. **Law 1 — Strict Signal/Semantic Separation:** Raw timing data (`timestamp`, `duration`, `gap`, EWMA unit length $u$) MUST NEVER cross into the LLM layer (Phase 13). LLMs receive decoded UTF-8 text and conversation turns only.
2. **Law 2 — Pure Algorithmic Core Isolation:** The core DSP/codec/simulator/normalizer/decoder modules MUST remain 100% pure, deterministic, and side-effect-free with zero imports from DOM APIs, browser globals (`window`, `navigator`, `localStorage`), or network clients. Only thin adapter shells at the edges touch browser APIs.
3. **Law 3 — Monotonic Clock Discipline:** All duration and gap measurements MUST use a monotonic high-resolution clock (`performance.now()`), NEVER wall-clock epoch time (`Date.now()`), which is vulnerable to NTP jumps, sleep/wake skew, and coarse resolution.
4. **Law 4 — Channel Identity Preservation (Resolving 2-Key vs. 1-Key):** Every input event carries an `inputId` identifying its physical source. In 2-key mode (`key-dot`, `key-dash`), symbol identity (dot vs. dash) is deterministic from `inputId`, while the adaptive normalizer governs **inter-symbol, letter, and word gaps**. In 1-key mode (`key-single`) and full-timing simulation, the adaptive normalizer governs **both** press durations and gaps. This prevents motor tremor on a dedicated Dot/Dash key from inverting symbols while preserving full adaptive learning.
5. **Law 5 — Deterministic Reproducibility:** Every stochastic component (Gaussian jitter, spasms, missed/double taps, corpus evaluation) MUST accept an explicit PRNG seed. Unseeded `Math.random()` inside core simulation or evaluation paths is prohibited.
6. **Law 6 — Local-First Zero-Infrastructure Core:** The full encode, decode, adaptive calibration, TTS, vibration, and session-persistence loop MUST run 100% offline on-device. Network connectivity is strictly optional and scoped exclusively to Phase 13 phrase expansion.
7. **Law 7 — Explicit Confirmation Over Silent Autonomy:** No AI prediction (beam-search auto-correction or LLM phrase expansion) may silently transmit or speak an unconfirmed full-sentence expansion without user visibility/confirmation semantics appropriate to its layer.

---

## 2. Computer Architecture, Timing & Resource Model

### 2.1 Execution & Threading Model

| Layer                         | Execution Context                            | Latency Budget                     | Memory / Allocation Rule                         |
| :---------------------------- | :------------------------------------------- | :--------------------------------- | :----------------------------------------------- |
| Pointer / Switch Capture      | Main Thread (Passive/Pointer Events)         | **< 4 ms** press-to-event          | Zero heap allocation of large arrays per press   |
| Visual & Haptic Press Ack     | Main Thread (CSS GPU-composited + `vibrate`) | **< 16 ms** (1 frame at 60Hz)      | Animate `transform` and `opacity` only           |
| Adaptive EWMA Update          | Synchronous Pure Compute                     | **< 0.5 ms** per confirmed unit    | O(1) state (scalar EWMA + variance)              |
| Beam Search + Char LM         | Synchronous Pure Compute (bounded beam)      | **< 10 ms** per letter/word commit | Fixed beam width $k=3$; prune at word boundary   |
| Evaluation Harness (CLI/Test) | Node / Headless Runtime                      | Batch (deterministic)              | Streaming or bounded corpus pass                 |
| LLM Phrase Prediction         | Async Network I/O (Non-blocking)             | **Soft timeout 2500 ms**           | AbortController cancels stale in-flight requests |

### 2.2 Storage & Secret Architecture

- **Persistence Engine:** Browser local storage / IndexedDB behind an explicit repository interface (`SessionStore`) with a strict cap (e.g., max 200 conversation turns retained in ring-buffer fashion) so storage never grows unbounded.
- **API Key Security Rule (Critical for Public Hackathon Repo):** A Gemini API key MUST NEVER be committed into the GitHub repository or hardcoded into client-side bundles. Phase 13 MUST use either:
  1. A tiny stateless serverless/edge relay (zero persistence, holds API key in host environment variables, rate-limited per IP) for the public live demo URL, **plus**
  2. An optional user-supplied key field stored only in local session/device storage (BYOK fallback) so any judge cloning the repo locally can test with their own free-tier key.

---

## 3. Phase-by-Phase System Design Rules (Phases 0–22)

---

### Phase 0 — Kiro & Repo Foundation

- **Architectural Role:** Governance, repository hygiene, and specification-driven constraint enforcement.
- **System Design Rules:**
  - Lock the exact frontend build stack in `.kiro/steering/tech.md` before Phase 1 (recommended: lightweight TypeScript + Vite SPA with zero heavy UI frameworks so bundle size, offline caching, and pure-TS core separation stay clean).
  - Configure `.kiro/steering/` with **3–5 focused files maximum** to prevent context window dilution: `product.md`, `tech.md`, `structure.md` (inclusion: `always`), plus `dsp-conventions.md` (inclusion: `fileMatch` for core DSP/codec directories) and `accessibility-rules.md` (inclusion: `fileMatch` for UI component directories).
  - Enforce clean directory boundaries in `structure.md`: separate `core/` (pure TS, zero DOM), `adapters/` (browser pointer, TTS, vibration, storage, LLM client), and `ui/` (components and styles).
  - Establish `.kiro/specs/morse-codec-foundation/` (requirements in EARS syntax, design, tasks) and `.kiro/hooks/` using schema `v1` (`PostFileSave` / `PostToolUse` triggers).
  - Explicitly document the **5 Kiroween judging pillars (20% each)** — Value/Impact, Tech Implementation & Kiro Use, Design & Polish, Innovation & Idea, Presentation/Pitch — and confirm `.kiro/` is never ignored in `.gitignore`.
- **Forbidden Patterns:** Do not use ephemeral Plan Mode for core specs; do not leave stack choice ambiguous; do not start writing application source files in Phase 0.

---

### Phase 1 — Design System & Motion Language

- **Architectural Role:** Single source of truth for visual tokens, perceptual color safety, and GPU-composited motion primitives.
- **System Design Rules:**
  - **Token Architecture:** All colors, typography scales, 8px spacing steps, radii, durations, and cubic-bezier curves live in one root token stylesheet. Components MUST consume semantic CSS variables (`--color-accent-primary`), never raw hex values or magic millisecond numbers.
  - **Color-Vision Deficiency Invariant:** The Dot (`--color-accent-primary`, warm brass/amber) vs. Dash (`--color-accent-secondary`, muted teal) pair MUST be quantitatively verified for both luminance contrast ($\ge 4.5:1$ text, $\ge 3:1$ large targets) and deuteranopia/protanopia distinguishability, AND always paired with distinct shape/label/icon cues.
  - **Compositor-Only Motion Rule:** Every transition MUST animate only GPU-friendly properties (`transform`, `opacity`, `background-color`, `border-color` where non-layout-shifting). Animating `width`, `height`, `top`, `left`, or `margin` is forbidden to guarantee 60fps on mid-range phones.
  - **Anti-Teleportation Rule:** Every interactive state change (hover, focus-visible, active press) requires an explicit transition referencing `--duration-*` and `--ease-*` tokens. Duration `0ms` is forbidden outside `@media (prefers-reduced-motion: reduce)`.
  - **Central Reduced-Motion Override:** Implement `@media (prefers-reduced-motion: reduce)` once at the root token/base layer (collapsing translation/scale transforms and shortening durations to minimal opacity cross-fades), never ad-hoc per component.
- **Forbidden Patterns:** Hardcoded transition timings; pure `#000000` backgrounds; pill-shaped neon clichés; layout-thrashing animations; skipping CVD verification.

---

### Phase 2 — App Shell & Responsive Layout

- **Architectural Role:** Navigation container, viewport-adaptive layout engine, and accessible route announcer.
- **System Design Rules:**
  - **Mobile-First CSS Cascade:** Base rules (no media query) target 360–480px portrait phones. Breakpoints (`sm >= 600px`, `md >= 900px`, `lg >= 1200px`) are strictly additive overrides.
  - **Route State & Screen-Reader Live Announcer:** Client-side route transitions MUST update `document.title`, move keyboard focus to the incoming view's primary heading (or skip-target), and trigger an `aria-live="polite"` announcement so screen-reader users perceive navigation identically to full page loads.
  - **Safe-Area Box Model:** Fixed/bottom-docked controls MUST incorporate `env(safe-area-inset-bottom)` / `env(safe-area-inset-top)` padding so OS home indicators and notches never occlude touch targets.
  - **Demo Split-Screen Readiness:** At `md >= 900px`, the shell layout grid MUST reserve clean dual-pane capability for Phase 15's Device A / Device B split-screen mode without refactoring route logic later.
- **Forbidden Patterns:** Desktop-first `max-width` media queries; unannounced DOM view swaps; lorem ipsum placeholders; full-screen flash transitions.

---

### Phase 3 — Input Abstraction Layer

- **Architectural Role:** Hardware-agnostic event boundary decoupling physical interaction mechanics from signal processing.
- **System Design Rules:**
  - **Canonical Event Contract:** `{ timestamp: number, duration: number, inputId: string }`, where `timestamp` is `performance.now()` at press start (ms), `duration` is `releaseTime - pressTime` (ms, clamped $\ge 1$), and `inputId` identifies the physical channel (`"key-dot"`, `"key-dash"`, `"key-single"`, `"sim-impairment"`).
  - **Typed Pub/Sub Event Bus:** Implement a lightweight, synchronous, zero-dependency observable bus supporting `subscribe(listener): unsubscribe` and `publish(event)`. Listener exceptions MUST be isolated so one failing subscriber (e.g., debug logger) cannot break downstream decoding.
  - **Pointer State Machine & Stuck-Press Guard:** Each pointer adapter tracks active `pointerId` -> `startTimestamp`. Must handle `pointercancel`, `pointerleave` (or pointer capture via `setPointerCapture`), and `window.blur`:
    - Use `setPointerCapture` on `pointerdown` so slight finger slip off the button edge still cleanly captures `pointerup`.
    - On `blur` or `pointercancel`, emit a deterministic bounded release or discard cleanly according to a documented policy, and clear active state so no phantom "infinite spasm" occurs.
  - **Debounce / Multi-Touch Guard:** Reject overlapping simultaneous presses on the same `inputId` (ignore secondary touches while a `pointerId` is active on that key) to prevent negative durations or double-firing.
- **Forbidden Patterns:** Importing any decoder or UI state inside the event bus; using `Date.now()`; letting `click` events substitute for `pointerdown`/`pointerup` (since `click` lacks press-down timestamp and duration).

---

### Phase 4 — 2-Key Morse Input Component

- **Architectural Role:** Primary high-accuracy ($\ge 98\%$) human input surface for live conversation and judged demo.
- **System Design Rules:**
  - **Thumb-Zone Ergonomics:** Dot and Dash buttons occupy the primary lower viewport zone on mobile, sized well above the 48×48px minimum (target $\ge 88\text{px}$ height, generous horizontal split with a clear dead-zone gap of $\ge 12\text{px}$ to minimize accidental dual hits).
  - **Zero-Lag Local Feedback Loop:** On `pointerdown`, trigger visual press compression (`--duration-instant`) and optional short haptic confirmation tick (`navigator.vibrate(15)` guarded by capability check) immediately, independent of `pointerup` or decoding completion.
  - **Channel-Tagged Event Emission:** Dot button binds Phase 3's pointer adapter with `inputId = "key-dot"`; Dash button binds with `inputId = "key-dash"`. Zero duplicate pointer logic inside the component.
  - **Inter-Press Gap Timer & Live Buffer Readout:** Display the uncommitted symbol buffer (`· − ·`) plus a subtle, smooth **gap-progress indicator** (showing progress toward the 3u letter-commit and 7u word-commit boundaries) so users and sighted judges understand boundary commits without guessing.
  - **Debug Telemetry Isolation:** The raw event stream panel MUST be toggled behind a developer/demo flag so it can be cleanly hidden in standard user view without deleting diagnostic capability.
- **Forbidden Patterns:** Treating `navigator.vibrate` absence (e.g., iOS Safari) as an error or throwing uncaught exceptions; embedding Morse lookup tables inside button components; using color alone without distinct icon/label (`·` DOT / `−` DASH).

---

### Phase 5 — Morse ↔ Text Codec (Baseline, Fixed Timing)

- **Architectural Role:** Ground-truth ITU-R M.1677-1 reference codec establishing the algorithmic baseline.
- **System Design Rules:**
  - **Data-Driven ITU-R M.1677-1 Table:** Store canonical mappings (A–Z, 0–9, standard punctuation, plus essential prosigns if configured) in a single immutable mapping structure.
  - **Prefix-Tree (Trie) Decoder Architecture:** Build an explicit binary trie (left branch = dot, right branch = dash, max depth 6–7 for standard ITU + prosigns).
    - Lookup complexity: $O(k)$ where $k$ is symbol sequence length, strictly independent of alphabet size $N$.
    - Unknown sequence behavior: MUST return an explicit typed sentinel/result `{ char: null, valid: false, rawSequence }` rather than silently dropping input or throwing, enabling Phase 8 beam search to detect and recover invalid paths.
  - **Stage Separation (Classifier vs. Symbol Lookup):** Separate fixed-timing classification (converting `(duration, gap)` pairs into `{ symbol: '.' | '-', boundary: 'intra' | 'letter' | 'word' }` using ITU ratios: dot $= 1u$, dash $= 3u$, intra-gap $= 1u$, letter-gap $= 3u$, word-gap $= 7u$) from trie traversal. Midpoints for fixed baseline: symbol threshold $= 2.0u$, letter-gap threshold $= 2.0u$, word-gap threshold $= 5.0u$.
  - **Pure Functional Contract:** Zero mutable module-level state; deterministic output for identical inputs across 10,000+ evaluation iterations.
- **Forbidden Patterns:** Regex/switch-chain lookup tables; mutable global buffers; throwing exceptions on malformed Morse sequences during live input.

---

### Phase 6 — Synthetic Impairment Simulator

- **Architectural Role:** Reproducible synthetic dataset generator modeling motor-impaired Morse tapping in absence of public impaired-user corpora.
- **System Design Rules:**
  - **Seeded PRNG Core:** Use a deterministic, fast, seedable PRNG (e.g., Mulberry32 or Xoshiro128**) passed explicitly into every perturbation pass so every failing evaluation case is 100% replayable via `(phrase, profile, seed)`.
  - **Composable Perturbation Pipeline (Operating on Clean Phase 5 Timing Sequences):**
    1. **Gaussian Timing Jitter:** Box-Muller normal draw $\mathcal{N}(0, (\sigma \cdot u)^2)$ added to symbol and gap durations ($\sigma \in [0.10, 0.40]$).
    2. **Fatigue Drift:** Monotonic multiplier $f(i) = 1 + \delta_{\max} \cdot (i / N)$ where $i$ is symbol index, $N$ is message length, and $\delta_{\max} \le 0.25$.
    3. **Tremor Oscillation:** Periodic sinusoidal modulation $A \cdot \sin(2\pi f_{\text{tremor}} t + \phi)$ with $f_{\text{tremor}} \in [4, 8]\text{ Hz}$ superimposed on press duration.
    4. **Spasms (Stuck Press):** Independent Bernoulli trial per symbol ($p_{\text{spasm}}$) overriding duration to a bounded sample in $[300, 800]\text{ ms}$.
    5. **Missed / Double Taps:** Independent Bernoulli deletion or duplication with micro-gap injection.
  - **Physical Bounds Clamping:** After composing active perturbations, clamp all durations $\ge 20\text{ ms}$ and all gaps $\ge 20\text{ ms}$ so physically impossible negative/zero durations never occur.
  - **Three Named Versioned Presets:** Define exact numeric parameter vectors for `mild`, `moderate`, and `severe` (plus `healthy` zero-perturbation control).
  - **Schema Parity:** Final output MUST emit the exact Phase 3 `{ timestamp, duration, inputId }` stream (with realistic synthetic timestamps accumulated sequentially) so downstream stages cannot distinguish simulated vs. physical events.
- **Forbidden Patterns:** Unseeded `Math.random()`; custom simulator-only event formats; negative/zero durations; unversioned "magic" preset tweaks.

---

### Phase 7 — Adaptive Timing Normalizer

- **Architectural Role:** Online per-user timing adaptation and soft probabilistic symbol/gap classification.
- **System Design Rules:**
  - **Confirmed-Only EWMA Estimator:** Maintain personal base unit estimate $\hat{u}$ (ms) initialized from Phase 10 calibration (or population default, e.g., $u_0 = 150\text{ ms}$). Update via:
    $$\hat{u}_{t} = (1 - \alpha)\hat{u}_{t-1} + \alpha \cdot d_{\text{observed}}$$
    - **Anti-Poisoning Rule:** Update $\hat{u}$ **ONLY** on high-confidence or user-confirmed decodes (never on raw unconfirmed presses or detected spasm outliers $> 4.5\hat{u}$), preventing feedback collapse if a user has a sudden spasm.
    - **Session Persistence:** Persist $\hat{u}$ across turns/reloads via Phase 14's profile store; never reset mid-session unless user explicitly requests recalibration.
    - **Safety Clamp:** Bound $\hat{u} \in [50\text{ ms}, 600\text{ ms}]$ so extreme outliers cannot push thresholds into unusable regimes.
  - **Soft Confidence-Band Classifier (Not Hard Cutoffs):**
    - For **1-key / duration-classified inputs**, compute log-odds / normalized probabilities $P(\text{dot} \mid d, \hat{u})$ and $P(\text{dash} \mid d, \hat{u})$ using smooth sigmoid or Gaussian likelihood around $1\hat{u}$ vs. $3\hat{u}$. When a duration falls inside the ambiguity band (e.g. $1.6\hat{u} \le d \le 2.4\hat{u}$), emit **both** `{'.': p, '-': 1-p}` as ranked candidates rather than discarding the runner-up.
    - For **2-key inputs (`key-dot`, `key-dash`)**, symbol probability is $1.0$ for the pressed key's symbol (preserving $\sim 98\%+$ accuracy), while `duration` may optionally refine $\hat{u}$ when pressing `key-dot`.
    - For **ALL input modes**, apply soft confidence bands to **inter-press gaps** $g$ against $\{1\hat{u}, 3\hat{u}, 7\hat{u}\}$ (producing candidate distributions over `intra`, `letter`, `word` boundaries), directly mitigating documented deafblind/motor gap confusion.
- **Forbidden Patterns:** Resetting $\hat{u}$ per message; updating $\hat{u}$ from spasm spikes; hard-collapsing ambiguous gaps/durations before Phase 8 sees them; calling an LLM here.

---

### Phase 8 — Sequence Decoder (Beam Search + Character LM)

- **Architectural Role:** Whole-word and multi-symbol error recovery combining timing likelihoods with character-level linguistic priors.
- **System Design Rules:**
  - **Offline Character N-Gram Language Model:** Precompute a compact log-probability table (trigram/4-gram with Laplace or Kneser-Ney-style smoothing) trained offline on a conversational AAC/SMS-style English corpus, serialized as a tiny static JSON/typed asset ($\le 150\text{ KB}$) bundled locally for 100% offline execution.
  - **Trellis / Beam Search Architecture:**
    - Beam width $k = 3$ (configurable parameter for ablation in Phase 9, default $3$).
    - Each beam hypothesis tracks `{ textSoFar, currentMorseBuffer, logTimingScore, logLmScore, totalScore }`.
    - Combined score:
      $$S = \lambda_{\text{timing}} \cdot \log P_{\text{timing}} + \lambda_{\text{lm}} \cdot \log P_{\text{LM}}$$
      where $\lambda$ weights are documented constants tuned via Phase 9 (never guessed arbitrarily).
    - **Valid-Prefix Pruning:** At each symbol/boundary step, consult Phase 5's Trie to prune dead branches that cannot form any valid ITU character (or penalize invalid sequences heavily while allowing single-symbol recovery via top-2 timing candidates).
    - **Word-Boundary Collapse:** At every committed `word` boundary, collapse the beam to the top-1 surviving path (keeping $O(1)$ active beams per word and preventing exponential state growth across long messages).
  - **Normalized Confidence Output:** Compute word confidence $c \in [0, 1]$ from the softmax margin between the top-1 beam score and runner-up / expected baseline log-likelihood, exposing `lowConfidence: boolean` when $c < \tau_{\text{conf}}$.
- **Forbidden Patterns:** Unbounded beam growth across sentences; network calls for language scoring; throwing away runner-up candidates before word-level LM scoring; tight coupling to UI components.

---

### Phase 9 — Evaluation Harness

- **Architectural Role:** Automated, reproducible scientific verification and continuous accuracy auditing.
- **System Design Rules:**
  - **Versioned AAC Test Corpus:** Store 30–50 realistic short AAC phrases (requests, greetings, medical/comfort needs, confirmations) in a fixed, versioned JSON/text fixture—never randomly generated gibberish.
  - **Four-Profile Benchmark Matrix:** Evaluate `baseline-fixed` (Phase 5) vs. `adaptive-only` (Phase 7) vs. `adaptive+beam` (Phase 8) across `healthy`, `mild`, `moderate`, and `severe` presets using fixed seeds ($N \ge 10$ seeds per phrase/profile) and report:
    - Character Error Rate (CER) / Character Accuracy (%) via Levenshtein edit distance
    - Word Error Rate (WER) / Whole-Word Accuracy (%)
    - Mean decode latency (ms)
  - **Artifact Generation (`docs/accuracy-table.md`):** Output clean Markdown tables with run timestamp, git commit hash (or deterministic marker), corpus version, and preset seeds so every number in `README.md` is traceable.
  - **Automated `.kiro/hooks/` Integration (`accuracy-auditor`):** Trigger harness regeneration automatically when core DSP/codec/normalizer/decoder/simulator files change (keeping execution fast enough, e.g. $< 5\text{ s}$, so hooks never stall developer flow).
  - **Three Mandatory Property-Based Tests:**
    1. _Bounded Edit Distance Under Jitter:_ For valid Morse inputs under bounded jitter presets, decoded edit distance stays within documented bound ($\le 2$ chars for the specified test configuration, with explicit seed reporting).
    2. _Adaptive Speed Convergence:_ Given a step-change in user base unit speed (e.g. $120\text{ ms} \to 220\text{ ms}$), $\hat{u}$ converges within $\pm 15\%$ of the new true unit within $M$ confirmed decodes.
    3. _Lossless Clean Round-Trip:_ `decode(encode(s)) === s` for all supported characters in the ITU table under zero impairment.
- **Forbidden Patterns:** Machine-specific absolute paths; unseeded evaluations; weakening property-test assertions to mask decoder regressions; fabricating or hand-editing numbers in `docs/accuracy-table.md`.

---

### Phase 10 — Calibration & Onboarding Flow

- **Architectural Role:** Cold-start personalization engine and tactile user onboarding.
- **System Design Rules:**
  - **Dual-Sample Calibration Protocol:** Prompt the user through a short, measured sequence covering both dot-dominant (e.g. `E` / `I` / `S`) and dash-dominant (e.g. `T` / `M` / `O`) patterns plus natural inter-letter pauses.
  - **Robust Initialization Math:** Compute initial $\hat{u}_0$ using the **median** (not mean, for outlier/spasm resistance) of observed unit-normalized dot durations and dash/3 durations, then write $\hat{u}_0$ directly into Phase 7's persistent normalizer profile.
  - **Zero-Friction Skip Path:** Provide an immediately reachable, screen-reader-accessible "Skip Calibration (Use Default Timing)" action that initializes $\hat{u}_0$ to the documented population default (`150 ms`) and flags `calibrated: false` in session metadata (allowing honest disclosure during live demos).
  - **Step-Level Error Tolerance:** If the user taps the wrong key or an extreme outlier during calibration, gently allow retry of that single step or gracefully fall back without trapping the user in an infinite loop.
- **Forbidden Patterns:** Blocking the app behind mandatory calibration for judges; resetting calibration on route changes; multi-instruction clutter on one mobile screen.

---

### Phase 11 — Text-to-Speech Output

- **Architectural Role:** Low-latency, offline-capable auditory voice channel for the conversation partner.
- **System Design Rules:**
  - **Web Speech Synthesis Queue Manager:** Wrap `window.speechSynthesis` in a dedicated adapter with an ordered utterance queue (`speakWord`, `flush`, `cancel`).
  - **Incremental Word Commit Speech:** Trigger speech upon Phase 8 word commit (not waiting for end-of-sentence), with an optional short cadence guard so consecutive rapid words don't clip each other via premature `cancel()`.
  - **Browser Quirks & Cold-Start Mitigation:** Handle empty initial `getVoices()` lists via `voiceschanged` event listener, select a clear high-intelligibility default voice with fallback to system default, and expose a user-configurable rate control (default `0.95–1.0`).
  - **Low-Confidence Uncertainty Cue:** When Phase 8 flags `lowConfidence: true`, visually mark the word (dashed underline + uncertainty icon, never color-only) and optionally add a subtle non-alarming tonal/spoken cue so the partner knows to verify.
  - **Graceful No-TTS Degradation:** If `speechSynthesis` is unsupported or muted/blocked by autoplay policy, elevate a high-contrast visual "Spoken Output Banner" and surface a one-tap "Enable Voice" audio unlock button.
- **Forbidden Patterns:** Calling external paid cloud TTS APIs; blocking input capture while audio plays; ignoring browser autoplay restrictions without an unlock path.

---

### Phase 12 — Vibration Back-Channel

- **Architectural Role:** Asymmetric, high-distinguishability tactile return channel for deafblind comprehension.
- **System Design Rules:**
  - **Asymmetric Output Timing Law:** NEVER reuse Phase 7's fast input $\hat{u}$ for haptic output. Use a dedicated, generously slower **Output Haptic Unit** $u_{\text{out}}$ (configurable, recommended default **$250\text{–}300\text{ ms}$** so dot $= 250\text{–}300\text{ ms}$ and dash $= 750\text{–}900\text{ ms}$), directly addressing MIO's finding that $200\text{ ms}$ vs. $600\text{ ms}$ can blur under real tactile perception.
  - **Encoder Reuse:** Reuse Phase 5's pure `textToMorse` function to produce the canonical dot/dash/gap schedule, then compile into a Web Vibration API pattern array `[on1, off1, on2, off2, ...]`.
  - **Reply Length & Chunking Policy:** Enforce a gentle conversational length budget in the partner UI (e.g., recommended $\le 24\text{ chars}$ / soft counter warning, hard chunking at $\sim 40\text{ chars}$) because long vibration strings cause tactile fatigue and attention loss.
  - **Exact-Sync Visual Preview Scheduler:** Drive the on-screen visual pulse indicator from the **same timeline schedule array** as `navigator.vibrate(pattern)` using `requestAnimationFrame` + `performance.now()` timestamps, guaranteeing sighted judges see the exact haptic rhythm in real time.
  - **Browser Activation & Platform Fallback:** Note that Android Chrome requires user gesture activation for `navigator.vibrate()`, and iOS Safari does not support it. On unsupported platforms or blocked calls, fall back automatically to a high-contrast visual pulse + optional Web Audio tactile-tone preview (distinct low-frequency thump) while clearly indicating fallback mode.
- **Forbidden Patterns:** Writing a second Morse encoder; tying output haptic speed to input speed; letting visual animation drift out of sync via unlinked CSS keyframes; silent failure on iOS.

---

### Phase 13 — LLM Phrase-Prediction Layer

- **Architectural Role:** Context-aware utterance expansion (SpeakFaster mechanism ported from eye-gaze AAC to Morse initials/prefixes).
- **System Design Rules:**
  - **Strict Input/Output Boundary:**
    - _Allowed Inputs:_ Partial/committed decoded text of current utterance + last $N$ turns (e.g., 4–6 turns) of conversation history + concise system prompt defining AAC completion constraints.
    - _Forbidden Inputs:_ Any raw timing arrays, millisecond durations, EWMA parameters, or keystroke timestamps. Enforce via unit test / runtime type guard.
  - **Non-Blocking Async Pipeline:** Trigger prediction debounced (e.g., 350–500 ms after a letter/word commit, minimum 2 characters) with `AbortController` cancelling superseded requests and a hard network timeout ($\le 2500\text{ ms}$). Core Morse decoding MUST NEVER wait on the LLM.
  - **Structured Suggestion Contract:** Request structured JSON output returning **1–3 concise, context-relevant candidate phrases** (`{ suggestions: string[] }`), sanitized and length-bounded.
  - **Explicit Acceptance Ethics Rule:** Suggestions appear in a dedicated tappable suggestion strip (`design.md` §2.5). They MUST NEVER auto-speak or auto-send; an explicit user tap/switch confirmation is required.
  - **Taps-Saved Telemetry:** On suggestion acceptance, compute and log:
    $$\text{tapsSaved} = \text{morseTaps}(\text{acceptedPhrase}) - \text{tapsActuallySpent}$$
    using Phase 5's encoder to count canonical taps saved—giving live, honest, verifiable metrics matching SpeakFaster's methodology.
  - **Offline & Quota Graceful Fallback:** If `navigator.onLine === false`, API fails, or rate limit triggers, cleanly hide/mark suggestion strip as `"Offline — Manual Morse Active"` with zero disruption to core typing.
- **Forbidden Patterns:** Hardcoding API keys in frontend source; sending raw timing data to Gemini; auto-sending unconfirmed AI completions; hanging UI when offline.

---

### Phase 14 — Conversation / Session State

- **Architectural Role:** Local-first state machine orchestrating turns, persistence, and multi-device demo topology.
- **System Design Rules:**
  - **Explicit State Machine:** Model session state cleanly across orthogonal slices:
    - `profile`: `{ unitMs, outputUnitMs, calibrated, inputMode: '2-key' | '1-key' }`
    - `draft`: `{ currentMorseSymbols, decodedWordsWithConfidence, totalTapsInUtterance }`
    - `turns`: bounded ring buffer of `{ id, role: 'sender' | 'partner', text, confidence?, tapsSaved?, timestamp }`
    - `connectivity`: `{ online, llmAvailable }`
  - **Local-First Persistence Adapter:** Serialize `profile` and bounded `turns` to `localStorage` (with schema version tag `schemaVersion: 1` for safe migration/reset if stale data exists).
  - **Two-Device Demo Topology Decision:**
    - **Primary Guaranteed Mode (Zero-Failure):** Single-device split-screen (`md >= 900px` side-by-side Device A / Device B) OR two browser tabs on one machine synchronized via `BroadcastChannel` API (zero network, zero server, works offline).
    - **Optional Cross-Device Mode (Only if Needed):** Lightweight stateless WebRTC (manual/QR SDP or simple ephemeral peer signaling) with immediate fallback to single-device split-screen. Never let flaky conference/home Wi-Fi break the live demo!
- **Forbidden Patterns:** Mandatory backend database; unbounded localStorage growth; coupling conversation history directly to DOM elements.

---

### Phase 15 — Live Two-Device Demo Mode

- **Architectural Role:** Instrumented, repeatable end-to-end demonstration harness aligned with Kiroween's 3-minute video and live judge walkthrough.
- **System Design Rules:**
  - **End-to-End Demo Invariant:** Demo mode MUST run the exact production pipeline (Phases 3–14) with zero mocked decodes or hardcoded canned responses—the only demo-specific additions allowed are:
    1. A toggleable **Live Telemetry Overlay** (showing current $\hat{u}$, letter/word confidence, decoder latency in ms, and cumulative taps saved).
    2. A clean **Quick Demo Reset** button (clears current draft/turns while preserving or resetting calibration cleanly between takes).
  - **Reproducible Blindfold Choreography:** Ensure Device B's reply button locks/dims audio cues on Device A if blindfold isolation is toggled, so only haptic vibration + visual preview pulse fire during the blindfold test.
- **Forbidden Patterns:** Fake "magic key" canned completions; separate demo-only decoder codepaths; unguarded resets that lose calibration mid-take without confirmation.

---

### Phase 16 — 1-Key Timing Mode (Stretch — Conditional Gate)

- **Architectural Role:** Single-switch / ALS-oriented input adapter proving Phase 3 abstraction extensibility.
- **System Design Rules:**
  - **Strict Scope Gate:** DO NOT start Phase 16 until Phases 0–15 are complete, tested, and demo-ready. If deadline pressure threatens Polish/Video/Submission (Phases 17–22), defer Phase 16 cleanly to the documented roadmap rather than shipping a fragile mode.
  - **Adapter-Only Implementation Rule:** Implement 1-key mode strictly as a new Phase 3 adapter emitting `inputId = "key-single"`. Zero changes to Phase 7/8 downstream interfaces should be required; if any are needed, treat it as a Phase 3 contract fix.
  - **Touchscreen Floor Constraint:** Account for the physical touchscreen minimum-tap floor ($\sim 80\text{–}120\text{ ms}$) in default threshold initialization and clearly label touchscreen 1-key as a proof-of-concept for physical adaptive switch hardware.
  - **Demo Isolation:** Ensure 1-key mode is selectable only via an explicit toggle in Settings so it cannot accidentally hijack the primary 2-key demo flow.
- **Forbidden Patterns:** Breaking 2-key mode; letting half-finished 1-key mode default on startup; delaying Phases 17–22 to polish stretch features.

---

### Phase 17 — Accessibility Hardening Pass

- **Architectural Role:** Full-surface compliance verification against `accessibility-rules.md` and `design.md` §1.4 & §2.6.
- **System Design Rules:**
  - **4-Pillar Verification Gate (Must Pass With Zero Unfixed Criticals):**
    1. _Keyboard & Switch Navigability:_ Full `Tab` / `Enter` / `Space` reachability across all 5 routes, visible focus rings on every interactive element, zero keyboard traps.
    2. _Screen Reader Semantics:_ Valid landmark regions (`main`, `nav`, `header`), descriptive `aria-label`s on icon/symbol controls, `aria-live="polite"` for decoded messages and calibration prompts, `aria-live="assertive"` only for critical errors.
    3. _Measured Contrast:_ Verify actual rendered foreground/background pairs ($\ge 4.5:1$ normal text, $\ge 3:1$ large text/icons) and CVD distinguishability.
    4. _Reduced Motion Sweep:_ Confirm `prefers-reduced-motion: reduce` suppresses all translation/scale motion introduced in Phases 4, 10, 11, 12, 13, 15.
- **Forbidden Patterns:** Logging accessibility failures as "known issues" instead of fixing them; skipping Settings or About screens during audit.

---

### Phase 18 — Offline / PWA Capability

- **Architectural Role:** True offline resilience guaranteeing the "zero-infrastructure" claim under genuine airplane mode.
- **System Design Rules:**
  - **Service Worker Caching Strategy:** Cache-first (or Stale-While-Revalidate with versioned cache key) for the static app shell, design tokens, pure codec/decoder bundles, and offline char n-gram LM weights. Network-only (never cached) for Phase 13 LLM requests.
  - **Cache Busting & Update Lifecycle:** Include an explicit cache version identifier and clean old-cache pruning on `activate` so judges visiting an updated deployment never remain pinned to a stale bundle.
  - **Installability Manifest:** Provide valid `manifest.webmanifest` (`display: standalone`, warm dark `theme_color` and `background_color` matching `--color-bg-base`, 192px & 512px icons).
  - **Real-Device Offline Verification:** Verify end-to-end flow (2-key input → adaptive decode → TTS → vibration → session persistence) with OS-level network disabled.
- **Forbidden Patterns:** Caching failed LLM API responses; broken relative asset paths breaking offline loads; assuming DevTools throttling equals real OS offline state.

---

### Phase 19 — Performance Optimization Pass

- **Architectural Role:** Measurement-driven latency and bundle tightening without violating architectural boundaries.
- **System Design Rules:**
  - **Quantitative Before/After Table Required:** Measure and record:
    1. Input `pointerdown` → visual/haptic acknowledgment latency (target $< 16\text{ ms}$).
    2. Word-commit beam search execution time (target $< 10\text{ ms}$).
    3. LLM phrase suggestion round-trip (non-blocking, timeout $\le 2500\text{ ms}$).
    4. Mid-range mobile animation frame drops during panel/suggestion transitions.
    5. Production gzipped bundle size (target lean SPA $< 150\text{ KB}$ excluding optional icons/LM weights, total core assets minimal).
  - **Boundary Preservation Rule:** Optimizations MUST NOT bypass Phase 3's bus, merge pure core logic into UI components, or break deterministic seeding. If beam search exceeds budget on low-end devices, optimize n-gram lookup structures (flat typed arrays / Map pre-indexing) rather than altering the algorithm's semantics.
- **Forbidden Patterns:** Premature micro-optimizations that break readability; unmeasured "feels faster" claims; violating global invariants for trivial speedups.

---

### Phase 20 — Kiro Documentation Finalization

- **Architectural Role:** Reconciling `.kiro/` artifacts with the true final system for Kiroween's "Implementation & Use of Kiro" judging pillar.
- **System Design Rules:**
  - **Drift Reconciliation Audit:** Diff `.kiro/specs/*`, `.kiro/steering/*`, and `.kiro/hooks/*` against the actual codebase (`core/`, `adapters/`, `ui/`, `docs/accuracy-table.md`). Update every stale path, constant, or abandoned design note so `.kiro/` tells the exact truth of the shipped system.
  - **Concrete "How We Used Kiro" Narrative:** Document specific evidence—naming exact specs, steering constraints (e.g., how `dsp-conventions.md` enforced the algorithmic-vs-LLM boundary), and real outputs generated by hooks (`accuracy-auditor` regenerating `docs/accuracy-table.md`).
  - **Honest Citations & Verified Stats Gate:** Verify every external citation in `README.md` (MIO 2022, Samsung Good Vibes 2019, Project-Morse 2019, Arato et al. 2014, SpeakFaster 2024). **Do NOT include any unverified statistic (such as the unverified "0.21% WFDB" figure) unless directly verified from the primary source report.** Frame performance honestly as **"AI-assisted rate, not real-time."**
- **Forbidden Patterns:** Generic marketing fluff about Kiro; inflating specs retroactively with fake features; unverified medical/demographic percentages.

---

### Phase 21 — Demo Video Production

- **Architectural Role:** High-signal, under-3-minute visual proof optimized for Devpost judge evaluation.
- **System Design Rules:**
  - **Time Budget & Structure (Hard Ceiling: < 3:00, Target: 2:30–2:45):**
    1. _0:00–0:25 — Hook & Honest Prior Art:_ Dead tech (1844 Morse) + Project-Morse's unfulfilled 2019 AI-layer gap + why SpeakFaster proves few-tap expansion works.
    2. _0:25–1:40 — Live End-to-End Demo:_ Real 2-key tap ("I need water" / few-tap LLM expansion) → incremental spoken TTS → partner reply → blindfolded haptic read-back with visual sync preview.
    3. _1:40–2:15 — Engineering Evidence & Kiro Deep Dive:_ Quick glimpse of synthetic impairment simulator, `docs/accuracy-table.md`, and `.kiro/` (specs, steering, `accuracy-auditor` hook).
    4. _2:15–2:40 — Honest Limits & Closing:_ Explicit "AI-assisted texting rate, not real-time" framing + zero-infrastructure offline PWA proof.
  - **Audio & Legibility Check:** Verify Web Speech TTS output, narration voice, and mobile UI text remain crisp and intelligible on laptop speakers at 1080p.
- **Forbidden Patterns:** Exceeding 3:00; hiding prior art; cutting away during decoding to fake responsiveness; unreadable tiny phone capture.

---

### Phase 22 — Submission Packaging

- **Architectural Role:** Zero-defect Devpost release verification before the December 4, 2026 (2:00 PM PST) deadline.
- **System Design Rules:**
  - **Mandatory Verification Checklist:**
    1. Public GitHub repository accessible in an incognito/logged-out browser.
    2. OSI-approved `LICENSE` file detected cleanly by GitHub.
    3. `.kiro/` directory (`specs/`, `steering/`, `hooks/`, and optional `settings/mcp.json`) visibly browsable on GitHub's web UI.
    4. Live deployed demo URL loads cleanly in incognito, works end-to-end without hidden login walls, and matches the Phase 21 video behavior.
    5. Public demo video (< 3 min) plays without region/private blocks on YouTube/Vimeo.
    6. Devpost form explicitly includes the **Resurrection** category selection, the **"How We Used Kiro"** write-up, and (if pursuing) verified bonus/blog post links.
    7. Submitted with $\ge 2\text{ hours}$ buffer before **Dec 4, 2026, 2:00 PM PST (Dec 5, 3:30 AM IST)**.
  - **Immutable Release Tag:** Create a git tag (e.g., `v1.0.0-kiroween`) at submission time so post-deadline commits never alter the judged snapshot.

---

_End of `system-design.md`. Governed alongside `plan.md` and `design.md`._
