# DitDah — Implementation Plan

**Kiroween 2026 · Resurrection Track · "One Bit, Full Voice"**

---

## ⛔ EXECUTION RULE — READ BEFORE STARTING ANY PHASE

This is a **phase-gated plan**, paired with `system-design.md`, which must be read alongside this file — **before starting any phase, re-read that phase's corresponding section in `system-design.md`.** `plan.md` tells you _what_ to build in a phase; `system-design.md` tells you the architectural rules, patterns, and constraints that govern _how_ it must be built. Neither file is sufficient alone.

1. Work on **one phase at a time**, in order. Never start Phase N+1 while Phase N is incomplete, even if later work seems obvious or efficient to front-load.
2. Before writing any code for a phase, read that phase's section in `system-design.md` in full.
3. When a phase is finished, **stop**. Give a short summary (3–5 sentences max): what was built, what files changed, what's now testable. Do not write a long report — the detail belongs in commit messages and spec documents, not the chat summary.
4. **Do not proceed to the next phase** until the user explicitly says to continue (e.g. "go", "next phase", "continue").
5. Do not pre-build, scaffold, import, or reference work from a later phase while inside an earlier one, even if it seems efficient — this plan is sequenced deliberately (see the dependency reasoning inside each phase), and jumping ahead breaks the verification value of the phase gates.
6. If a phase reveals a problem with an earlier phase's output, **stop and report it explicitly** — name which earlier phase is affected and why — rather than silently patching across phase boundaries. A silent cross-phase patch defeats the purpose of gating.
7. Every phase below includes a "Why this phase exists" note. If, mid-implementation, something you're about to do doesn't serve that stated reason, stop and ask rather than improvising a different approach that technically "also works."

This rule applies for the entire project, all 23 phases below, with no exceptions carved out for time pressure.

---

## Research findings baked into this plan (Kiroween 2026 — already verified, do not re-research)

- **Hackathon:** Kiroween 2026, by Kiro/AWS, on Devpost. Prize pool $100,000. Submission deadline Dec 4, 2026, 2:00 PM PT. Team size max 3.
- **Track:** Resurrection — reviving a dead/obsolete technology with modern AI.
- **Judging (equal weight, 3 criteria):** Potential Value (does it solve a real problem), Implementation (how deeply Kiro itself was used — the `.kiro/` folder is directly inspected by judges, not just the live demo), Quality & Design (polish, finish, demo).
- **Mandatory submission artifacts:** public GitHub repo with an OSI-approved license, `.kiro/` directory **visible in the repo (never gitignored)**, a working demo URL, a video under 3 minutes, a written Kiro-usage explanation.
- **Prior art we are NOT hiding — disclose honestly, do not imply we are first:**
  - **MIO** (Durham University, 2022) — Android vibrotactile Morse interface, 3-button keypad (dot/submit/dash), 200ms dot vibration / 600ms dash vibration, tested with 2 deafblind participants, SUS usability score improved from a weak baseline to 75 after practice. Fixed timing, fixed dictionary, no AI.
  - **Samsung Good Vibes** (2019) — two-way vibrotactile Morse input/output, shipped as an accessibility feature, no public usability study found.
  - **Project-Morse** (HackUTD, 2019) — the closest prior pitch to ours: deafblind + Morse ↔ text ↔ voice ↔ vibration. A college hackathon project that never progressed past that event. Its own "What's Next" section explicitly proposed using machine learning to give suggestive simplifications for common phrases — **this line is our entire pitch's justification: the idea existed in 2019, the tooling to build it well did not, and nobody returned to finish it.**
  - **Arato et al.** (2014) — one deafblind user, Morse-Braille hybrid, 10–15 characters/minute on known text, dropping to 10 on unknown text.
- **Evidence AI genuinely speeds this up — cite in the writeup:** SpeakFaster (Google, _Nature Communications_, 2024) — LLM-assisted eye-gaze AAC typing for ALS users. Found a 57% reduction in motor actions in offline simulation, and in real lab + field testing with two ALS eye-gaze users, text-entry rates 29–60% above baseline, because the system lets the user type only a few key letters ("initials") of an utterance and lets conversational context plus a fine-tuned LLM expand that into the full intended phrase. We are porting this exact mechanism from eye-gaze typing to Morse tapping.
- **Honest performance target — never claim "real-time" anywhere, including casual chat during development:** Raw Morse input is roughly 6–15 WPM depending on impairment severity (MIO: ~30–35 characters/min ≈ 6 WPM; Arato: ~2–3 WPM on unfamiliar text). This is AI-assisted texting speed, not conversation speed. Every phase's UI copy, every demo line, and the final writeup must frame it this way: "AI-assisted rate," not "real-time."
- **Architecture rule that must never be violated, in any phase, for any reason:** Morse timing → text is a **statistical/algorithmic** problem solved with adaptive thresholds and beam search over a character-level language model — it is explicitly **not** an LLM problem, because LLMs are weak at raw time-series/timing-pattern reasoning. Only the final **text → full phrase expansion** step (Phase 13) uses an LLM. Raw tap timing values must never be serialized into an LLM prompt, at any point in the pipeline, for any feature added later.
- **No public dataset exists for impaired-user Morse tap timing.** This project generates one synthetically (Phase 6). This is standard practice in accessibility and biometrics research when real patient data is unavailable or too sensitive to collect quickly — it is not a shortcut or a weakness, and should be framed in the writeup as a genuine, reusable technical contribution (the simulator itself is a reusable artifact other researchers/teams could build on).

---

## Phase overview (23 phases)

| #   | Phase                           | One-line goal                                           |
| --- | ------------------------------- | ------------------------------------------------------- |
| 0   | Kiro & repo foundation          | Steering docs, license, repo visibility, first spec     |
| 1   | Design system & motion language | Tokens, easing curves, transition rules (see design.md) |
| 2   | App shell & responsive layout   | Routing, breakpoints, page skeletons                    |
| 3   | Input abstraction layer         | Universal (timestamp, duration) event model             |
| 4   | 2-key Morse input component     | The core interaction surface                            |
| 5   | Morse ↔ text codec (baseline)   | Fixed-timing encode/decode, ITU M.1677                  |
| 6   | Synthetic impairment simulator  | Jitter, fatigue, tremor, spasm models                   |
| 7   | Adaptive timing normalizer      | Per-user calibration, online threshold learning         |
| 8   | Sequence decoder (beam search)  | Character-level LM error correction                     |
| 9   | Evaluation harness              | Accuracy table generator, property-based tests          |
| 10  | Calibration & onboarding flow   | Teaches the user, personalizes the model                |
| 11  | Text-to-speech output           | What the other person hears                             |
| 12  | Vibration back-channel          | How the reply comes back to the user                    |
| 13  | LLM phrase-prediction layer     | Few taps → full sentence                                |
| 14  | Conversation/session state      | Local-first state machine                               |
| 15  | Live two-device demo mode       | The actual judged demo flow                             |
| 16  | 1-key timing mode (stretch)     | Hold = dash, tap = dot, ALS-oriented                    |
| 17  | Accessibility hardening pass    | Screen reader, contrast, reduced motion, targets        |
| 18  | Offline / PWA capability        | Service worker, zero-internet operation                 |
| 19  | Performance optimization pass   | Latency, animation cost, bundle size                    |
| 20  | Kiro documentation finalization | `.kiro/` writeup, README, spec review                   |
| 21  | Demo video production           | Script, shoot, edit, under 3 minutes                    |
| 22  | Submission packaging            | Final repo, license, visibility, link checks            |

---

## Phase 0 — Kiro & Repo Foundation

**Objective:** Establish everything that must exist before a single feature line of code is written, so the `.kiro/` folder has real, load-bearing substance from day one, rather than being reconstructed retroactively to look good for judges at the end (which judges can usually tell from commit history anyway).

**Why this phase exists:** "Implementation" is one of three equally-weighted judging criteria, and it is explicitly scored by inspecting `.kiro/` — meaning the specs, steering files, and hooks are not internal scratch notes, they are a graded deliverable in their own right, on par with the working demo. A project that codes first and documents later will always look thinner here than one where the spec came before the code, because the spec's requirements/design phases naturally surface decisions and alternatives considered — evidence of thought, not just output.

**Detailed steps:**

1. **Repository creation.** Create the GitHub repository as **public** from the very first commit — not toggled to public near the deadline. Judges and anyone auditing commit history can see exactly when visibility changed; make that answer boring.
2. **Licensing.** Add an OSI-approved license (MIT recommended for simplicity and because it imposes no obligations on judges who might clone/run the project) in the same first commit as the repo's initialization, not as an afterthought file added later.
3. **`.gitignore` discipline.** Before writing a single line into `.gitignore`, explicitly confirm `.kiro/` is not listed, and add a comment inside `.gitignore` itself (e.g. `# .kiro/ is intentionally tracked — required for Kiroween judging`) so no later contributor or tired version of yourself at 2am accidentally adds it out of habit.
4. **Generate foundational steering.** In Kiro, run **Generate Steering Docs** against the (still essentially empty) repository. This produces baseline `product.md`, `tech.md`, and `structure.md` files under `.kiro/steering/`. Review what Kiro inferred — at this early stage it will be sparse, and that's expected; it will be revisited as the project grows, but establishing the habit of letting Kiro's own understanding of the project be visible and inspectable starts here.
5. **Author `dsp-conventions.md`** at `.kiro/steering/dsp-conventions.md`, covering:
   - The full ITU-R M.1677-1 timing-unit model: dot = 1 unit, dash = 3 units, gap between symbols within a letter = 1 unit, gap between letters = 3 units, gap between words = 7 units.
   - The explicit, permanent rule that timing classification and sequence decoding are algorithmic/statistical, never delegated to an LLM, with a one-sentence justification (LLMs reason over tokens and language structure, not raw millisecond timing signals) so future-you or a teammate understands _why_ the rule exists, not just that it does.
   - A note that this file should be treated as a load-bearing constraint, not a style guide — violating it is an architecture bug, not a taste disagreement.
6. **Author `accessibility-rules.md`** at `.kiro/steering/accessibility-rules.md`, covering: minimum interactive touch target size (48×48px, larger for the Dot/Dash buttons specifically), minimum contrast ratio (4.5:1 body text, 3:1 large text/icons), the rule that no state or meaning is ever conveyed by color alone, the requirement that every interactive element carries a screen-reader label, and the requirement that every animation respects `prefers-reduced-motion`.
7. **Create the first Feature Spec**, not a Plan-mode session — the distinction matters because Plan mode's output lives only in conversation context and does not persist to `.kiro/specs/`, while a Feature Spec is saved there permanently and is exactly what judges inspect. Name it `morse-codec-foundation`, scoped to cover Phases 5 and 6 together (the baseline codec and the impairment simulator, since they're tightly related — the simulator consumes the codec's output format). Walk it through all three stages — requirements, design, tasks — and get each approved before moving on, rather than rushing to the tasks stage.
8. **Set up two starter hooks** under `.kiro/hooks/`:
   - A lint/format-on-save hook, so code style stays consistent from the very first file written, not cleaned up in a last-day pass.
   - A placeholder hook for eval-table regeneration (fully wired with real logic in Phase 9) — creating the file now, even mostly empty, establishes the pattern and the file's existence in git history from early on, which reads better than a hook that appears only in the final commits.

**Edge cases & things to get right now rather than later:**

- If Kiro's auto-generated steering content conflicts with anything in `dsp-conventions.md` or `accessibility-rules.md` (for instance, if `tech.md` suggests a framework or library choice that doesn't fit the zero-infrastructure, on-device-first philosophy of this project), resolve the conflict explicitly in the steering files themselves rather than leaving contradictory guidance for Kiro to arbitrarily pick between later.
- Decide now, in writing (in `tech.md` or a short ADR-style note), whether the frontend is a framework (e.g. a lightweight reactive framework) or closer to vanilla, since this choice ripples through every later phase's implementation — do not leave this ambiguous into Phase 1.

**Stop condition:** Repository exists, is public, has a license, `.kiro/steering/` contains the three generated files plus the two hand-authored ones, `.kiro/hooks/` contains the two starter hooks, and the `morse-codec-foundation` spec's requirements and design stages are both written and approved (implementation/tasks not yet executed — that begins in Phase 5). Report back and wait.

---

## Phase 1 — Design System & Motion Language

**Objective:** Establish the complete visual and motion language, as fully specified in the companion `design.md` and its corresponding section in `system-design.md`, before a single real screen is built. This phase produces tokens and motion primitives only — no feature logic, no real page content.

**Why this phase exists:** Every subsequent UI phase (2, 4, 10, 12, 13, 17) will reference these tokens and transition rules rather than invent their own. If this phase is skipped or rushed, later phases will each make slightly different, uncoordinated styling decisions, and the result will visibly read as a prototype stitched together over several sessions rather than one coherent product — which directly undermines the "Quality & Design" judging criterion.

**Detailed steps:**

1. **Implement the full token set from `design.md` §1** as CSS custom properties on `:root`: color tokens (background layers, accent primary/secondary, text, status colors), typography tokens (type scale, line-height), and spacing/radius tokens. Do this as a single, dedicated stylesheet or token module that every other file imports from — never redefine a color or spacing value locally in a component file.
2. **Implement the motion tokens from `design.md` §2.2**: the four duration constants and three easing-curve constants. These must be referenced by name (`var(--duration-base)`, etc.) everywhere motion is used from this point forward — a hardcoded `transition: all 0.3s ease` anywhere in the codebase from Phase 2 onward should be treated as a defect to fix, not a minor style nit.
3. **Build 2–3 throwaway test components** — a button, a card, and a hover/focus-state demonstration — purely to visually verify the motion language feels right (per `design.md` §2.3's "no teleportation" principle) before it gets baked into real, harder-to-revise screens. Specifically verify: hover transitions smoothly over `--duration-fast`; a focus ring fades/scales in rather than snapping into existence; a simulated "press" state on the button transitions distinctly and slightly faster than hover.
4. **Verify the reduced-motion fallback** (`design.md` §2.6) works on these same throwaway components before moving on — toggle `prefers-reduced-motion` in browser dev tools and confirm every transition either disables its translation/scale or falls back to a simple opacity cross-fade. This is far cheaper to verify now, on 3 small components, than to retrofit across a dozen real screens in Phase 17.
5. **Document any deviations** from `design.md` discovered necessary during implementation (for instance, if a specific easing curve doesn't render as intended in the chosen framework) directly back into `design.md` itself, so the specification and the implementation never drift apart silently.

**Edge cases & things to get right now rather than later:**

- Confirm font loading strategy (local vs. web font) doesn't introduce a flash of unstyled text that would itself violate the "nothing appears instantly/jarringly" motion philosophy — if a web font is used, plan a deliberate, graceful fallback/swap behavior now.
- Test the color tokens, especially the Dot/Dash accent pairing (`design.md` §1.1), against at least the common forms of color-vision deficiency (protanopia/deuteranopia) using a simulation tool — this is called out explicitly in the design spec as safety-critical, not decorative, and verifying it in Phase 1 against two flat color swatches is trivial compared to verifying it in Phase 4 against live interactive buttons.

**Stop condition:** The token stylesheet is complete and used by the 2–3 test components; motion primitives are verified visually in both normal and reduced-motion modes; the Dot/Dash color pairing has been checked for color-vision-deficiency distinguishability. Report back and wait.

---

## Phase 2 — App Shell & Responsive Layout

**Objective:** Build the navigable skeleton of the entire application — routing, responsive breakpoints, and empty page placeholders — using Phase 1's tokens and motion primitives, before any screen has real logic or content.

**Why this phase exists:** Building the shell before any individual feature means every later phase (4 through 18) is dropping a feature into an already-correct, already-responsive, already-animated container, rather than each feature phase having to also solve layout and navigation problems on top of its actual logic. This phase deliberately produces something that looks almost finished but does nothing — that's the point.

**Detailed steps:**

1. **Define and implement the route structure**: Landing → Calibration/Onboarding → Main Conversation (the core, most-used screen) → Settings → About/Accessibility statement. Decide and document the routing mechanism now (client-side router vs. simple view-state switching, depending on the Phase 0 framework decision).
2. **Build the responsive shell mobile-first**, per `design.md` §3.1's breakpoint table — meaning the base (no media query) CSS targets a small phone viewport directly as the default, and `sm`/`md`/`lg` breakpoints are additive layers on top, never the reverse (never build a desktop layout first and squeeze it down).
3. **Wire page-transition animations** between all routes using Phase 1's motion primitives exactly as specified in `design.md` §2.4 — cross-fade with a small translate, over `--duration-slow`, never a hard cut.
4. **Populate each of the five screens with correctly-laid-out placeholder content** (not lorem ipsum — use realistic placeholder text reflecting what will actually appear, e.g. the Settings placeholder should show the actual categories of settings that will exist later, even if non-functional) so that later phases are filling in logic behind content that's already positioned correctly, not also solving layout at the same time as logic.
5. **Implement the safe-area and touch-ergonomics handling** from `design.md` §3.2 now, at the shell level, so every screen built on top of this shell inherits correct behavior around device notches/home-indicators automatically.

**Edge cases & things to get right now rather than later:**

- Test the responsive breakpoints on at least three real or simulated viewport sizes (a small phone, a tablet, a desktop window) rather than only the browser dev tools' default presets, since the `md` breakpoint's split-screen demo-mode behavior (`design.md` §3.1) is a specific, judged-demo-relevant layout that deserves direct verification, not an assumption that "it'll probably work."
- Confirm the routing mechanism doesn't interfere with screen-reader navigation announcements (a common pitfall with client-side routing — the screen reader must announce the new page's content when a route changes, not stay silent as if nothing happened).

**Stop condition:** All five screens are reachable via the routing mechanism, render correctly and responsively at mobile/tablet/desktop widths, transition smoothly between each other with realistic placeholder content, and correctly handle device safe areas. Report back and wait.

---

## Phase 3 — Input Abstraction Layer

**Objective:** Design and implement a single, input-method-agnostic event model so that every later input mode — the 2-key UI (Phase 4), the future 1-key timing mode (Phase 16), and any future input mode not yet designed (camera-based blink detection, external switch hardware) — all feed the exact same downstream pipeline without the decoder ever needing to know or care where a tap physically came from.

**Why this phase exists:** Without this abstraction, the temptation in Phase 4 would be to wire the 2-key UI's button presses directly into the decoding logic, which works fine until Phase 16 needs a second, structurally different input mode and either duplicates the decoding wiring or requires an invasive refactor under time pressure. Building the abstraction first, even though it has no visible UI of its own, is the single highest-leverage architectural decision in this entire project — see `system-design.md` Phase 3 for the formal pattern this implements.

**Detailed steps:**

1. **Define the core event shape** precisely: `{ timestamp: number, duration: number, inputId: string }`. Resist the temptation to add anything input-mode-specific to this shape (no `buttonType: 'dot' | 'dash'` field, for instance) — the downstream timing classifier (Phase 7) determines dot-vs-dash from `duration` alone, which is exactly what makes this abstraction work across fundamentally different physical inputs (a 2-key UI where dot/dash are separate buttons vs. a 1-key UI where duration alone determines dot/dash).
2. **Implement a minimal publish/subscribe event bus.** No external state-management library is needed for this scope — a small, dependency-free observable implementation is sufficient and keeps the bundle lean (relevant again in Phase 19). Any input adapter calls `publish(event)`; any downstream consumer calls `subscribe(handler)`.
3. **Write the first concrete input adapter**: a browser pointer/touch event adapter. It listens for `pointerdown`/`pointerup` pairs, computes `duration` as the difference between them, stamps `timestamp` at press-down, and publishes the resulting event onto the bus. This is the adapter Phase 4's UI buttons will use internally — Phase 4 should not re-implement pointer-event handling, it should consume this adapter.
4. **Write a second, throwaway test subscriber** (not part of the final app) that simply logs every event published to the console, in order, to verify the bus and adapter work correctly end-to-end before Phase 4 builds real UI on top of it.
5. **Document the abstraction formally** in a new Feature Spec, `input-abstraction-layer`, walked through requirements → design → tasks, so `.kiro/specs/` captures the architectural reasoning (why this exists, what problem it solves, what the contract is) in a form judges can read directly, not just infer from code.

**Edge cases & things to get right now rather than later:**

- Handle the case where `pointerup` never fires (e.g. the pointer leaves the element while still pressed, or the browser tab loses focus mid-press) — decide now whether this emits a synthetic "release" event after a timeout or is simply discarded, and document the choice, since an unhandled stuck-press here will look exactly like Phase 6's simulated "spasm" impairment and could cause confusing debugging later if the real cause (an input-handling bug) is mistaken for expected simulated behavior.
- Confirm `inputId` is populated meaningfully even in Phase 3's single-adapter state (e.g. `"pointer-primary"`), since Phase 16 will need to distinguish which physical input a given event came from once a second adapter exists.

**Stop condition:** The event bus and pointer adapter exist as isolated, UI-less modules; the throwaway console-logging subscriber confirms correctly-shaped, correctly-timed events are published on real pointer interaction; the `input-abstraction-layer` spec is written and approved. Report back and wait.

---

## Phase 4 — 2-Key Morse Input Component

**Objective:** Build the actual, real interaction surface the user taps on — two large, accessible buttons — wired to Phase 3's abstraction layer. This is the primary input mode used in the live demo, chosen because the feasibility research identifies it as the highest-accuracy mode (~98%+), since it removes timing ambiguity about which symbol was intended (no dot-vs-dash classification needed on this mode — the button itself tells you).

**Why this phase exists:** This is the first real, user-facing piece of the core product, and the first place accessibility requirements (Phase 0's steering file) and the motion/visual language (Phases 1–2) all have to come together on a genuinely safety-critical, high-stakes control — if this component is wrong, nothing built on top of it in later phases matters.

**Detailed steps:**

1. **Build the two buttons** ("Dot" and "Dash") using Phase 1's design tokens — largest, most visually prominent interactive elements in the entire app, sized well above the 48×48px accessibility floor, positioned within comfortable one-handed thumb reach on the base mobile breakpoint per `design.md` §3.2.
2. **Wire both buttons to Phase 3's pointer adapter**, such that every press-and-release on either button publishes a correctly-timestamped, correctly-tagged event onto the shared bus — do not write new pointer-handling code here; this phase consumes Phase 3's adapter, it doesn't duplicate it.
3. **Implement immediate visual and haptic acknowledgment** on every press, using the Vibration API for haptic feedback and Phase 1's motion tokens for the visual press-state transition. This acknowledgment must fire regardless of whether downstream decoding later succeeds or fails — the user needs to know their physical action registered, independent of and faster than any decoding result.
4. **Build a live "current symbol buffer" display**: a simple visual readout of the dots/dashes entered so far for the letter currently in progress. This exists purely for sighted developer/tester debugging during this phase and the next several phases — it lets you verify the raw input stream is correct before Phase 5's decoding logic is even built, isolating input-layer bugs from decoding-layer bugs.
5. **Add a debug panel** (not part of the polished end-user product, can be removed or hidden behind a flag by Phase 20) showing the raw event stream from Phase 3's bus in real time — this will be invaluable for diagnosing Phase 6/7's synthetic impairment behavior later, so building it now, while the input layer is fresh, costs little.

**Edge cases & things to get right now rather than later:**

- Confirm the Vibration API's actual availability varies by platform (notably, it is unsupported in several browser/OS combinations, particularly on iOS Safari) — design the visual acknowledgment to be fully sufficient on its own, with haptic feedback as a progressive enhancement, never a required signal.
- Verify rapid, repeated presses (a user tapping quickly) don't cause event loss or double-counting in the Phase 3 bus under real-world timing, not just slow, deliberate test presses — this is worth specifically stress-testing now, since Phase 6/7's whole premise depends on the input layer being trustworthy under a wide range of tapping speeds.

**Stop condition:** Tapping Dot/Dash visibly and (where supported) haptically acknowledges every press; the raw event stream is visible and correct in the debug panel across both slow deliberate and fast repeated tapping; no decoding logic exists yet — this phase produces correct raw input only. Report back and wait.

---

## Phase 5 — Morse ↔ Text Codec (Baseline, Fixed Timing)

**Objective:** Implement a correct, pure, entirely algorithmic Morse codec with **no AI and no adaptive timing whatsoever** at this stage — this is the ground-truth reference implementation that every later, smarter layer (Phases 7, 8) will be measured against for improvement.

**Why this phase exists:** Building and fully testing the "dumb," fixed-timing version first means Phases 7 and 8 have a known-correct baseline to compare their accuracy improvements against — without this, later claims like "the adaptive normalizer improves accuracy" have nothing concrete to improve _over_, and the evaluation harness (Phase 9) would have no control condition.

**Detailed steps:**

1. **Implement `textToMorse(text: string): string`** using the complete ITU-R M.1677-1 table covering the Latin alphabet, digits, and standard punctuation. Store this table as clean, directly-inspectable data (not scattered conditional logic), since Phase 6's simulator and Phase 9's test corpus will both need to reference the same canonical symbol set.
2. **Implement `morseToText(morse: string): string`** as the inverse operation, using a **prefix-tree (trie) lookup** rather than a linear table scan. This is a deliberate system-design choice (detailed further in `system-design.md` Phase 5): a trie gives O(k) lookup where k is the symbol length being decoded, independent of alphabet size, and scales cleanly if the symbol set is later extended (e.g. adding prosigns like SOS's run-together dot-dot-dot-dash-dash-dash-dot-dot-dot, which are not simply concatenations of individually-decoded letters).
3. **Implement the timing-classification stage as a separate, independently-testable function** from the symbol-lookup stage above — given a raw sequence of `(duration, gap)` pairs and a single, fixed unit length, classify each `duration` as dot or dash and each `gap` as intra-letter, letter-boundary, or word-boundary, strictly per the ITU unit ratios from the Phase 0 steering file. Keeping this separate from symbol lookup means Phase 7 can later replace _only_ this stage with an adaptive version without touching the trie-based lookup at all.
4. **Write exhaustive unit tests**: round-trip `text → morse → text` must be lossless across the entire supported alphabet, including edge cases like consecutive identical letters, the shortest possible message (a single character), and messages containing every supported punctuation mark at least once.
5. **Expose both directions as pure functions** with no internal state and no side effects — this matters because Phase 9's evaluation harness will call these functions many thousands of times across its test corpus and impairment presets, and any hidden state would make results non-reproducible.

**Edge cases & things to get right now rather than later:**

- Decide and document the behavior for an invalid or ambiguous Morse sequence (one that doesn't match any entry in the trie) now — silently dropping it, returning a placeholder character, or raising a typed error are all defensible choices, but the choice must be deliberate and documented, since Phase 8's beam search will specifically need to know how the baseline codec signals "no valid decode" in order to correctly fall back or score such cases.
- Confirm the fixed unit length chosen for this baseline phase is documented as a named constant referenced in tests and later comparisons (Phase 7's "before" measurement), not a magic number buried in test code.

**Stop condition:** The fixed-timing round-trip codec passes all unit tests across the full alphabet and documented edge cases; both directions are implemented as pure, stateless functions; the timing-classification stage is isolated from symbol lookup as its own replaceable unit. Report back and wait.

---

## Phase 6 — Synthetic Impairment Simulator

**Objective:** Build a generator that takes Phase 5's clean, ground-truth Morse timing sequences and perturbs them to approximate how a real motor-impaired user's taps would actually look — since no public dataset of impaired-user Morse tap timing exists anywhere, this project creates one.

**Why this phase exists:** This is explicitly the project's strongest differentiating technical asset, named as such in the original research. Without it, Phases 7, 8, and 9 would have nothing but a handful of hand-typed test cases to validate against, which would make every accuracy claim in the eventual writeup anecdotal rather than measured. Framing matters here too: this is a deliberate, documented research methodology (synthetic data generation to fill a real gap), not an improvised workaround, and the writeup should say so explicitly.

**Detailed steps:**

1. **Implement each impairment model as an independently-toggleable function** operating on a clean `(dot/dash, gap)` sequence from Phase 5:
   - **Gaussian timing jitter:** perturb each symbol's duration by a random draw from a normal distribution with standard deviation equal to 10–40% of the base unit length (the exact σ is a parameter, not hardcoded, so it can be tuned per severity preset).
   - **Fatigue drift:** apply a monotonically increasing slowdown factor across the length of a message, reaching up to 25% slower by the message's end than at its start — model this as a simple linear or mildly superlinear function of position within the message, documented clearly so it's reproducible.
   - **Tremor:** superimpose a periodic oscillation in the 4–8 Hz range onto press duration, modeling the physical effect of hand tremor on how long a press is held.
   - **Spasms:** with a low, configurable probability per symbol, inject a "stuck press" lasting 300–800ms regardless of what the clean sequence intended.
   - **Missed/double taps:** with a low, configurable probability, either drop a symbol entirely from the sequence or duplicate it.
2. **Compose these into three named, fixed, documented presets** — `mild`, `moderate`, `severe` — each specifying exact parameter values for every model above (not vague verbal descriptions), so that any run against a given preset is exactly reproducible by anyone reading the spec later, including judges.
3. **Ensure the simulator's output format exactly matches** the raw `(timestamp, duration)` event shape from Phase 3's abstraction layer, not some separate internal format — this means the simulator can be fed directly into the same pipeline real input goes through, with no adapter-layer discrepancy between "real" and "simulated" input.
4. **Build a debug visualization** (can reuse Phase 4's debug panel) that overlays a clean sequence and its perturbed version on a timeline, so it's visually obvious the simulator is doing something sensible before relying on it for the next several phases' validation.
5. **Document all of this in the `morse-codec-foundation` spec's tasks section** (the spec created in Phase 0 that covers both the codec and the simulator), so the reasoning behind each parameter choice is captured there, not only in code comments.

**Edge cases & things to get right now rather than later:**

- Confirm the impairment models can be combined (e.g. `moderate` tremor plus a spasm) without producing physically nonsensical results (e.g. a negative duration) — add explicit clamping/bounds-checking at the composition stage, not just within each individual model.
- Keep the random-number generation seedable for a given test run, so that a specific failing case surfaced by Phase 9's harness can be exactly reproduced for debugging, rather than being a one-off unreproducible flake.

**Stop condition:** All five impairment models are implemented and independently toggleable; the three named presets produce documented, reproducible (seedable) output; generated sequences conform exactly to the Phase 3 event shape; the debug visualization confirms perturbations look physically plausible against the clean baseline. Report back and wait.

---

## Phase 7 — Adaptive Timing Normalizer

**Objective:** Replace Phase 5's fixed-unit-length assumption with a per-user, continuously-updating estimate of that user's personal timing, and classify incoming presses against a confidence band around that estimate rather than a single hard cutoff.

**Why this phase exists, and why it must come before Phase 8:** This is the first genuinely adaptive/AI-flavored layer in the pipeline, directly targeting the two documented, measured, real-world error sources from the feasibility research — dot-vs-dash boundary confusion when a user's personal timing drifts from a fixed assumption, and gap-length confusion (200ms vs. 600ms vs. 1400ms) that users without perfect motor control genuinely struggle with. It must precede Phase 8's beam search because beam search needs a reasonably-informed set of candidate classifications per symbol to search over — feeding beam search raw, unnormalized fixed-threshold guesses would waste its benefit.

**Detailed steps:**

1. **Implement an online, continuously-updating estimator** for the user's personal base unit length — an exponentially-weighted moving average (EWMA) over observed short-press durations, updated after every _confirmed_ decode (not after every raw press, to avoid the estimator being corrupted by an unconfirmed misclassification feeding back into itself). Critically, this estimate persists across the session and is **never reset**, so a user's calibration from Phase 10's onboarding carries forward into every subsequent interaction, and the estimate continues refining itself the longer the user uses the app.
2. **Replace the hard-cutoff classifier from Phase 5** with a confidence-band classifier: a press duration near the dot/dash boundary (relative to the _current_ estimated unit, not a fixed one) is not forced into one bucket — it is marked low-confidence and carries forward multiple candidate interpretations (e.g. "70% dot, 30% dash") rather than a single committed answer, specifically so Phase 8's beam search has real information to work with rather than a coin-flip already made for it.
3. **Apply the identical adaptive, confidence-banded logic to inter-symbol gaps** (intra-letter vs. letter-boundary vs. word-boundary), since the feasibility research specifically flags gap confusion as a major, documented real-world error source distinct from dot/dash confusion, deserving its own explicit handling rather than being treated as a lesser version of the same problem.
4. **Validate quantitatively, not just qualitatively**: run Phase 6's `mild` and `moderate` presets through both the Phase 5 fixed classifier and this new adaptive classifier, and measure the raw classification accuracy of each, before any beam search correction is applied. This number — the improvement from adaptive normalization alone, prior to beam search — is a specific, citable figure for the eventual accuracy table (Phase 9) and the writeup.

**Edge cases & things to get right now rather than later:**

- Decide the EWMA's smoothing factor deliberately, not arbitrarily — too fast an adaptation rate risks the estimator chasing noise (a single unusually long press shouldn't drastically shift the whole estimate); too slow risks the estimator lagging behind genuine drift (e.g. a user's fatigue-driven slowdown over a long session, per Phase 6's fatigue model). Document the chosen value and the reasoning, and treat it as a tunable parameter the evaluation harness (Phase 9) can sweep over.
- Handle session start (the cold-start problem) explicitly: before any confirmed decodes exist to inform the EWMA, what unit length does the system assume? This should be whatever Phase 10's calibration flow produced, with a sensible population-average fallback if calibration was skipped.

**Stop condition:** The adaptive normalizer is implemented, persists its estimate across a session without resetting, and is measured — with concrete before/after accuracy numbers reported — to outperform Phase 5's fixed-threshold classifier on both the `mild` and `moderate` synthetic presets. Report back and wait.

---

## Phase 8 — Sequence Decoder (Beam Search + Character LM)

**Objective:** Consume Phase 7's per-symbol, multi-candidate, confidence-scored output and resolve it into a single best-guess word, directly targeting the classic Morse failure mode where one ambiguous or misclassified letter corrupts an entire otherwise-correct word.

**Why this phase exists:** A naive decoder that commits to the single most-likely interpretation of each symbol independently, letter by letter, has no mechanism to recover when an early, locally-plausible-looking misclassification turns out to make the rest of the word nonsensical. Carrying multiple candidates forward and scoring whole paths — rather than individual symbols — is what allows the system to effectively "notice" that one interpretation of a word is a real English word and a competing interpretation isn't, even when the raw timing confidence alone couldn't distinguish them.

**Detailed steps:**

1. **Model decoding as a search over a small trellis**: at each letter position in the word being decoded, retain the top-_k_ candidate letters (beam width `k`, start with `k=3` as a reasonable balance between search quality and computational cost) from Phase 7's confidence-scored classifications, rather than collapsing to a single letter immediately at each position.
2. **Score each candidate path** using a combination of (a) the timing-confidence scores carried forward from Phase 7 for each symbol in the path, and (b) a lightweight character-level n-gram language model — trained offline, ahead of time, on a corpus of common English text, not trained live or requiring network access — that scores how linguistically plausible the resulting letter sequence is so far. A path that is only slightly less timing-confident but spells a real, common sequence of letters should often beat a path that is marginally more timing-confident but produces an implausible letter sequence.
3. **Prune the beam at each word boundary** (a detected word-gap from Phase 7), keeping only the single top-scoring path forward into the next word, rather than letting the number of tracked candidate paths grow unbounded across a long message — this keeps the computational cost bounded and the decoding responsive, which matters directly for the live demo's perceived responsiveness.
4. **Expose the decoder's confidence in its final output**, not just the output itself — this feeds directly into Phase 11's incremental text-to-speech (so a very low-confidence word might be flagged visually/audibly differently than a high-confidence one) and is itself a metric the evaluation harness (Phase 9) should capture per test case.
5. **This is the component Phase 9's property-based tests target directly** — build with that in mind, meaning the decoder's inputs and outputs should be easy to feed arbitrary synthetic sequences into and inspect programmatically, not tightly coupled to UI state.

**Edge cases & things to get right now rather than later:**

- Decide the character-level language model's training corpus deliberately — it should reflect realistic short, casual, conversational text (the kind an AAC/assistive-communication user would actually produce — closer to SMS or casual dialogue than to formal prose), since a model trained on, say, formal literature will systematically favor different letter sequences than what this tool's real usage will look like.
- Handle the case where even the top beam path's final confidence is very low across an entire word (e.g. under severe impairment conditions) — decide and document whether the system still commits to its best guess, flags the word as uncertain to the user, or asks for a retry, since silently presenting a low-confidence guess as if it were certain could actively mislead the conversation partner.

**Stop condition:** The beam search decoder is implemented with a documented beam width and a trained character-level language model; it is measured, with concrete numbers, to outperform Phase 7's raw per-symbol decoding on the `moderate` and `severe` synthetic presets; decoding remains responsive (no perceptible lag) on representative hardware. Report back and wait.

---

## Phase 9 — Evaluation Harness

**Objective:** Turn every feasibility and accuracy claim made so far in this plan into a reproducible, automatically-regenerated accuracy table, and implement the property-based tests that give judges and any technical reviewer concrete, re-runnable evidence rather than asserted numbers.

**Why this phase exists:** This is a deliberate, specific play for the "honest ML evaluation" signal that technically-minded judges look for, and it is also simply good engineering practice for a project making quantitative claims — a number in a README that cannot be regenerated by a reviewer is much weaker evidence than a number produced by a script that reviewer can run themselves.

**Detailed steps:**

1. **Assemble a fixed, documented test-phrase corpus** — a set of representative short phrases an AAC user might realistically want to communicate (not randomly generated gibberish, which would not meaningfully exercise the character-level language model from Phase 8), stored as a versioned file so the exact test set used for any reported number is always inspectable.
2. **Build a harness script** that, for each phrase in the corpus, runs it through: Phase 5's clean encoder → Phase 6's simulator at each of the four profiles (`healthy` as an implicit no-impairment baseline, plus `mild`, `moderate`, `severe`) → Phase 7's adaptive normalizer → Phase 8's beam decoder, and computes both character-level accuracy (edit distance normalized by length) and whole-word accuracy for every phrase/profile combination.
3. **Generate the results as a markdown table**, written to `docs/accuracy-table.md`, structured clearly by profile (rows) and metric (columns), matching the structure already sketched in the original research notes, so the README (finalized in Phase 20) can embed or link this file directly rather than restating numbers by hand.
4. **Fully wire the Phase 0 placeholder hook**: configure it so that any commit touching the decoder, normalizer, or simulator source files automatically re-runs the harness and regenerates `docs/accuracy-table.md` — this is the `accuracy-auditor` hook named in the original research, and its entire value is that the accuracy table can never silently go stale relative to the actual code.
5. **Implement the specific property-based tests** named in the original research, as automated, CI-runnable tests, not manual spot-checks:
   - For any valid Morse sequence combined with any jitter level from Phase 6, the beam decoder's output has an edit distance of at most 2 from the ground-truth text.
   - When the simulated unit duration changes (simulating a user whose natural tapping speed differs from the default), Phase 7's adaptive threshold converges to track it within a bounded number of confirmed decodes.
   - The full round trip `text → Morse → text`, with zero impairment applied, is always exactly lossless (this re-confirms Phase 5's baseline guarantee still holds after all the later layers were added on top).

**Edge cases & things to get right now rather than later:**

- Make sure the harness itself has no hidden dependency on development-machine-specific state (file paths, environment variables) that would prevent a judge or any other reviewer from cloning the repo and running it themselves — this directly serves the "reproducible, not just asserted" goal the whole phase exists for.
- If any property-based test fails during this phase's development, do not weaken the test to make it pass — fix the underlying decoder/normalizer behavior, or, if the property itself was wrongly specified, revise it explicitly and document why, rather than silently loosening a bound to get a passing test suite that no longer means what it claims to mean.

**Stop condition:** `docs/accuracy-table.md` exists, is accurate as of the current code, and demonstrably regenerates automatically on relevant commits; all three named property-based tests are implemented and passing; the test-phrase corpus is versioned and inspectable. Report back and wait.

---

## Phase 10 — Calibration & Onboarding Flow

**Objective:** Build the first-run experience that simultaneously teaches a new user how the interaction works and seeds Phase 7's per-user adaptive model with real, personal calibration data, rather than letting every user start from generic population-average defaults.

**Why this phase exists:** Phase 7's adaptive normalizer is only as good as the estimate it starts from — a user who begins on a poor default and must "earn" a good personal estimate purely through ordinary use will have a worse early experience than one whose first few guided taps immediately establish a reasonable personal baseline. This phase also carries real product-feel weight: a first-run experience that feels rushed or perfunctory sets the tone for how "finished" the whole product feels, which matters for the "Quality & Design" judging criterion.

**Detailed steps:**

1. **Design a short, guided calibration sequence**: ask the user to tap out a small number of known reference letters (chosen to include both a short, dot-heavy letter and a longer, dash-heavy letter, so both ends of the timing range get at least one real sample), and use the resulting raw timings to initialize Phase 7's personal unit-length estimate directly, rather than starting that estimate at a generic default and only refining it later.
2. **Use Phase 1/2's full motion language** for every step transition in this flow specifically — this is literally a user's first impression of the product, and per the design intent (`design.md` §0), it should read as "a real product," not a bolted-on tutorial screen.
3. **Explicitly support skipping calibration**, falling back to population-average default thresholds, specifically to accommodate the live-demo scenario where a judge trying the product for the first time, under time pressure, should not be forced through a multi-step onboarding flow before seeing the core feature — document this trade-off (skip-calibration accuracy vs. calibrated accuracy) so it can be mentioned honestly if relevant in the demo narration.
4. **Surface a simple, honest confirmation** at the end of calibration (e.g. a brief visual or spoken acknowledgment that personal timing has been learned), so the user — or a judge trying it — has a clear sense the flow accomplished something concrete, not just "some steps happened."

**Edge cases & things to get right now rather than later:**

- Handle a user who taps incorrectly or inconsistently during calibration itself (e.g. produces a dot when asked to produce a dash) — decide whether the flow gently retries that specific step or tolerantly proceeds anyway and lets Phase 7's ongoing adaptation correct course during real use; document the choice.
- Make sure the "skip calibration" path is itself discoverable and usable by someone who cannot see well (per the target audience), not only a visually-obvious button that assumes sight.

**Stop condition:** A fresh user can complete the full calibration flow, and their resulting Phase 7 personal unit-length estimate is measurably different from the generic default afterward; the skip path works correctly and falls back to sensible defaults. Report back and wait.

---

## Phase 11 — Text-to-Speech Output

**Objective:** Give the sighted/hearing conversation partner a spoken rendering of the decoded text as it's produced, using the browser's built-in speech synthesis — zero additional cost, zero network dependency, zero added latency from a remote API call.

**Why this phase exists:** The conversation partner side of this tool has received comparatively less attention in prior art (most prior Morse accessibility work focuses heavily on the deafblind user's input/output, less on making the experience smooth for whoever they're communicating with) — making this side genuinely pleasant to use, specifically via incremental rather than batch output, is part of what separates a demo-able two-way conversation from a one-sided input gadget.

**Detailed steps:**

1. **Integrate the Web Speech API's `SpeechSynthesis` interface** for on-device text-to-speech, selecting a clear, natural-sounding available voice and a speaking rate that favors intelligibility over speed.
2. **Speak each word incrementally**, as soon as Phase 8's decoder commits it with reasonable confidence — not only once an entire message or sentence is finished — so the conversation partner experiences a sense of live, ongoing progress rather than a long silence followed abruptly by a complete block of speech, which would feel unnatural and would also make it harder for them to follow along with a long or slow message.
3. **Handle the no-TTS-available fallback gracefully**: on a platform or browser where `SpeechSynthesis` is unavailable or fails, fall back to prominently displaying the decoded text visually instead, rather than silently failing with no output at all.
4. **Tie the low-confidence-word signal from Phase 8** into this phase's output: consider a distinct (but not jarring or alarmist) audible or visual cue when a spoken word was decoded with low confidence, so the conversation partner has a chance to ask for clarification rather than unknowingly accepting a possibly-wrong word at face value.

**Edge cases & things to get right now rather than later:**

- Test voice availability across at least two different browsers/platforms, since available system voices vary significantly, and a voice selection that works well in development may not exist at all in the environment used for the actual demo.
- Confirm incremental word-by-word speech doesn't produce awkward, unnatural prosody (each word spoken in isolation sounding robotic/disconnected) — if this is a problem, consider a short buffering window (e.g. speak at natural phrase boundaries rather than strictly per-word) and document the trade-off against pure incrementality.

**Stop condition:** Decoded words are spoken aloud incrementally during a live tapping session, with a working fallback when TTS is unavailable, and the low-confidence signal is surfaced in some form to the listener. Report back and wait.

---

## Phase 12 — Vibration Back-Channel

**Objective:** Implement the return path of the conversation — a reply typed by the sighted/hearing partner, converted back into a timed vibration sequence the deafblind user can feel and interpret — since this is the mechanism behind the demo's planned "blindfold test" moment and is, per the feasibility research, the harder and more error-prone direction of this whole interaction.

**Why this phase exists, and why its design goal differs from the input side:** The research explicitly flags that MIO's real deafblind participants found distinguishing a 200ms vibration from a 600ms vibration genuinely difficult — meaning this channel, unlike the tapping-input side, should **not** be optimized primarily for speed. It should be optimized for reliable distinguishability, even at the cost of being noticeably slower than the input side of the conversation.

**Detailed steps:**

1. **Implement text → Morse** by reusing Phase 5's existing encoder (do not write a second, parallel encoder) → a timed vibration pulse sequence via the Vibration API, using the same ITU unit-length conventions established in Phase 0's steering file, but with a **generously longer unit length specifically for output**, distinct from whatever unit length Phase 7 has adaptively learned for the user's _input_ timing — input speed and output distinguishability are different problems with different optimal timings, and conflating them would likely under-serve the output side.
2. **Keep reply messages deliberately short by default** (and consider enforcing or strongly encouraging this in the conversation-partner-facing UI, e.g. with a gentle length indicator) — per the honest risk note from the original research, this channel should not attempt to be fast; favor correctness and distinguishability outright over typing an equally long reply as the input side produced.
3. **Build a visual vibration-preview**: a pulsing on-screen indicator, visible to sighted testers and judges, whose timing exactly matches the real vibration being sent to the device. This exists specifically because a sighted judge watching the demo has no other way to verify the haptic output is behaving correctly — the visual preview is their window into something they cannot otherwise perceive, so its timing accuracy against the real vibration matters more than its visual polish.
4. **Confirm actual device behavior**, not just code correctness — the Vibration API's real-world timing precision and its support (or lack of it) on the specific device used for the actual demo recording should be verified directly on that hardware, not assumed from spec documentation alone.

**Edge cases & things to get right now rather than later:**

- Handle platforms where the Vibration API is unsupported (again, notably Safari/iOS) by falling back to a strong, unmistakable, uniquely-patterned screen-flash or audio-only mode for the output side as well, documented clearly as a fallback rather than left as a silent no-op.
- Decide and document a clear, sensible maximum reply length (or a graceful chunking strategy for longer replies), rather than allowing an arbitrarily long typed reply to produce an arbitrarily long, likely-unusable vibration sequence.

**Stop condition:** A reply typed by the conversation partner is felt as a correctly and generously timed vibration sequence on the input user's device; the visual vibration-preview's timing is verified to match the real vibration exactly; behavior is verified directly on the actual demo hardware, not only in a desktop browser simulation. Report back and wait.

---

## Phase 13 — LLM Phrase-Prediction Layer

**Objective:** Implement the project's headline AI feature — expanding a handful of tapped letters into a full, contextually appropriate sentence — modeled directly and explicitly on SpeakFaster's validated mechanism for eye-gaze AAC typing, ported to this project's Morse-tapping context.

**Why this phase exists, and why it comes this late in the plan rather than earlier:** This is deliberately built only after Phases 5–9 have established a trustworthy, independently-evaluated text-decoding pipeline, because this phase's entire value proposition depends on the letters it receives as input already being correctly decoded — building the "exciting" AI layer before the "boring" foundational decoding layer was solid would risk masking decoding bugs behind seemingly-plausible LLM guesses, which would be a serious methodological mistake for a project whose pitch rests partly on honest, measured evaluation.

**Detailed steps:**

1. **Integrate an LLM** — Gemini's free tier, consistent with the project's zero-cost constraint — with a carefully designed prompt that supplies: (a) the letters Phase 8 has committed so far for the utterance currently in progress, and (b) recent conversation history from Phase 14's session state, used as context exactly as SpeakFaster's research demonstrated meaningfully improves prediction quality over considering the current utterance in isolation. The prompt returns the model's best guess at the full intended phrase.
2. **Enforce, without exception, the hard architectural boundary** restated throughout this plan: the LLM receives only already-decoded text and conversation context, **never** raw timing data, at this layer or at any point added to the system later. This is worth re-verifying explicitly in this phase's own tests, not just trusting the earlier steering-file rule was followed.
3. **Surface the model's output as 1–3 tappable, clearly-presented suggestions**, not as text that is silently auto-sent on the user's behalf — the user must take an explicit, deliberate confirming action to accept a suggestion. This is a deliberate design and ethical choice: an assistive tool that silently puts words in a vulnerable user's mouth without their explicit confirmation is not acceptable, regardless of how good the underlying prediction accuracy is.
4. **Measure and log, per accepted suggestion, how many total taps were saved** compared to what manually spelling out the full accepted phrase would have required — this produces a concrete, live, demoable number during actual use, directly echoing (and allowing direct comparison against) SpeakFaster's published "motor actions saved" metric, strengthening the project's evidentiary grounding rather than resting only on qualitative claims.
5. **Handle the no-network/offline case explicitly** here, since this is the one feature in the entire pipeline that inherently requires network access (per Phase 18's offline-capability goal) — the UI should clearly and gracefully indicate phrase-prediction is temporarily unavailable, falling back to pure manual Phase 8 decoding, rather than erroring or hanging.

**Edge cases & things to get right now rather than later:**

- Decide a sensible timeout and retry/fallback behavior for the LLM call itself, since network latency or API slowness should never be allowed to block or meaningfully delay the core tapping-and-decoding experience, which must remain fully usable even if phrase prediction is slow or temporarily failing.
- Test prediction quality specifically against realistic, casual, short conversational phrases (consistent with the corpus philosophy from Phase 8), not formal or unusually long sentences, since that is the realistic usage pattern this tool is built for.

**Stop condition:** Tapping a small number of letters produces a sensible, correctly-contextualized full-phrase suggestion that can be accepted with a single explicit action; the taps-saved metric is logged and visible; offline/slow-network behavior degrades gracefully without blocking core functionality. Report back and wait.

---

## Phase 14 — Conversation/Session State

**Objective:** Build the local-first state layer that makes the product feel like one continuous, coherent conversation across multiple back-and-forth turns, rather than a sequence of disconnected, independently-decoded single messages.

**Why this phase exists:** Several already-built pieces depend on conversation-level state that doesn't exist yet — Phase 13's LLM phrase prediction needs real conversation history as context (not just the current utterance in isolation) to deliver the quality improvement the SpeakFaster research demonstrated, and the demo flow (Phase 15) needs a coherent multi-turn exchange to actually demonstrate, not a single isolated decode.

**Detailed steps:**

1. **Design a local-first conversation state machine**: message history (with sender, text, timestamp, and the decode-confidence metadata from Phase 8), the current-utterance-in-progress buffer (the partial symbol/letter state before a message is committed), and the user's calibration profile from Phase 7/10 — all persisted to local device storage, with **no backend server required** for the core experience. This is a deliberate architectural choice that keeps the project's "zero infrastructure" story genuinely true for judges, not just a marketing line.
2. **Feed the full relevant conversation history** (not just the isolated current utterance) as context into Phase 13's LLM calls, exactly matching the mechanism that gave SpeakFaster its measured improvement — implement this as an explicit, inspectable step in the LLM-calling code, not an incidental side effect.
3. **Explicitly design and document the two-device demo topology** now, since it affects both this phase's state design and Phase 15's build: will Device A (the tapping user) and Device B (the conversation partner) be simulated as a single-device split-screen experience (simpler, no networking required, works offline, easier to guarantee reliability during a live judged demo) or connected via a lightweight real-time peer link between two physical devices (more impressive-looking, but introduces a networking failure mode during the demo that a split-screen approach avoids entirely)? Make this decision deliberately, weighing demo reliability heavily, and document the reasoning.

**Edge cases & things to get right now rather than later:**

- Decide a sensible local-storage retention/size policy (conversation history should not grow unbounded in storage indefinitely) and document it, even if the practical limit is generous for a hackathon-scale demo.
- If the peer-link topology is chosen over split-screen, explicitly design a graceful degradation path for connection loss mid-conversation (reconnect attempt, clear user-facing status, no silent data loss) — if split-screen is chosen instead, document explicitly why that reliability trade-off was made, since "no shame in the simpler, more reliable choice for a live demo" is a legitimate and worth-stating engineering decision.

**Stop condition:** A multi-turn, back-and-forth conversation persists correctly across the session (surviving a page reload, if local storage is used as the persistence layer); Phase 13's LLM calls demonstrably receive real conversation history as context, not just the current utterance; the two-device demo topology decision is made and documented. Report back and wait.

---

## Phase 15 — Live Two-Device Demo Mode

**Objective:** Assemble and rigorously rehearse the exact end-to-end flow that will be filmed for the submission video and shown live to judges. This phase deliberately adds no new underlying capability — it exists purely to harden, instrument, and verify the demo experience built from everything in Phases 1–14.

**Why this phase exists as its own distinct phase, rather than being folded into whichever feature phase happens to touch the demo:** A demo that merely "technically works" the first time you try it end-to-end is not the same as a demo that reliably works every time, including under the added pressure and unpredictability of being performed live in front of judges — this phase's entire purpose is finding and fixing the gap between those two states before it matters.

**Detailed steps:**

1. **Script and walk through the full intended demo flow explicitly, step by step**: a judge (or a stand-in tester) taps out "I need water" on Device A using the Phase 4 2-key interface → the decoded text and incremental speech appear on Device B within the accuracy range already measured and documented in Phase 9's table → the Device B user types a short reply → the Device A user, blindfolded (to genuinely simulate the target user's lack of sight), correctly feels and verbally reads back the vibration reply from Phase 12.
2. **Add on-screen instrumentation visible only during the recorded/demoed session** (not a permanent feature of the end-user product) showing live latency and decode-confidence indicators, so the video and live demo can visibly and concretely back up the accuracy-table claims from Phase 9 in the moment, rather than asking the audience to simply trust a number mentioned verbally.
3. **Run this full flow repeatedly**, not once — specifically to surface rough edges that only appear through the complete, real, end-to-end experience rather than through any individual phase's isolated testing (timing quirks between TTS finishing and the next interaction, visual transitions that look fine in isolation but awkward in sequence, etc.).
4. **Fix every rough edge found this way at its actual source** (the relevant earlier phase's code), rather than papering over it with a demo-specific special case that would make the "real" product behave differently from what's shown in the video — the demo must be an honest representation of the actual product, not a separately-polished facade.

**Edge cases & things to get right now rather than later:**

- Rehearse the flow under realistic, slightly imperfect conditions (not a perfectly quiet room, not a perfectly charged device, not a perfectly rehearsed tapper) to get an honest sense of the flow's real robustness, since the actual demo-day conditions are unlikely to be the ideal ones used during isolated feature testing.
- Have a clear, simple recovery path documented for what to do if something does go wrong mid-live-demo (e.g. a quick reset button, a known-good fallback phrase), since judges are generally understanding of minor live-demo hiccups handled gracefully, but a visible scramble with no recovery plan reflects poorly regardless of how good the underlying product is.

**Stop condition:** The full demo flow — input, incremental decode, incremental speech, reply typing, vibration playback, blindfolded read-back — runs start-to-finish, repeatably, without manual intervention or hidden resets, and has been rehearsed enough times to surface and fix its rough edges. Report back and wait.

---

## Phase 16 — 1-Key Timing Mode (Stretch)

**Objective:** Implement a second input mode — a single input where a short press means dot and a long press (hold) means dash — targeting users for whom even two distinct physical buttons are not accessible, such as some ALS patients using a single switch. This phase is explicitly scoped as secondary and should only be attempted once Phases 1–15 are solid and the core demo is reliable.

**Why this phase exists, and why it's explicitly lower priority:** The 2-key mode (Phase 4) is the highest-accuracy, most demo-reliable mode, and per the original feasibility research is the correct choice for the primary judged demo. The 1-key mode genuinely matters for the broader accessibility mission this project claims to serve (not everyone can press two distinct physical targets), but it is harder, has a known real hardware limitation, and risks destabilizing a working demo if pursued under time pressure at the expense of hardening what already works.

**Detailed steps:**

1. **Implement hold-duration-based classification** as a second, independent input adapter plugged into the exact same Phase 3 abstraction layer: a short press publishes a dot-leaning event, a held press publishes a dash-leaning event, based purely on `duration`, with no changes required to anything downstream (the decoder, normalizer, and beam search should all work unmodified against this new adapter, since they only ever consume the abstracted event shape) — if downstream changes _are_ found to be necessary, that is itself a signal Phase 3's abstraction wasn't as clean as intended, worth noting explicitly.
2. **Document the known hardware constraint plainly**, both in code comments and in whatever user-facing or submission materials discuss this mode: a typical phone touchscreen registers even a deliberate short tap as roughly 80–120ms, which constrains how aggressively this mode's dot/dash duration threshold can be tuned, and that genuinely reliable 1-key use in the real world likely requires actual single-switch hardware (an adaptive switch device), not a touchscreen — the touchscreen version here is a reasonable software proof-of-concept, not a claim that it's equally viable to genuine switch hardware.
3. **If time does not allow bringing this mode to full polish**, explicitly and deliberately stop work on it and document it as a clearly-labeled roadmap item in the project's materials, rather than shipping it in a half-working state that could be stumbled into during the live demo and reflect poorly, when the 2-key mode (Phase 4) alone is sufficient and reliable for the judged demonstration.

**Edge cases & things to get right now rather than later:**

- If pursuing this mode, specifically test it under Phase 6's `moderate`/`severe` tremor and jitter presets, since hold-duration-based input is likely more sensitive to exactly the kind of timing noise those models simulate than the 2-key mode is (where the ambiguity is removed by having two separate physical targets).
- Make absolutely certain this mode's adapter, even if incomplete, cannot be accidentally triggered or left active during the Phase 15 demo flow in a way that could interfere with the primary 2-key demo.

**Stop condition:** Either the 1-key mode works for basic input and has been validated against at least the `mild` synthetic preset, or the decision to defer it to the roadmap is made consciously and documented, with Phase 15's demo flow confirmed unaffected either way. Report back and wait.

---

## Phase 17 — Accessibility Hardening Pass

**Objective:** Conduct a dedicated, systematic audit of the entire application — not just the core Morse interaction already built with accessibility in mind from the start, but every screen and flow — against the Phase 0 accessibility steering file, catching anything that slipped through during feature-focused development.

**Why this phase exists as a dedicated pass rather than being assumed complete from earlier phases:** Accessibility requirements are easy to satisfy deliberately when a single component is the explicit focus (as with Phase 4's input buttons) and easy to let slip when attention is on a feature's core logic rather than its full accessibility surface (as might happen across Phases 10–14's various flows) — a dedicated audit phase exists precisely to catch that realistic gap rather than assuming good intentions throughout automatically produced full compliance everywhere.

**Detailed steps:**

1. **Conduct a full keyboard/switch navigability audit** of every single screen in the application, not only the main Morse-input screen — confirming every interactive element can be reached and activated without a pointer device, in a sensible, logical order.
2. **Conduct a full screen-reader audit**: every interactive element has a correct, meaningful label; every significant state change (a new decoded message arriving, a calibration step completing, an error occurring) is correctly announced, not silently reflected only in a visual change a screen-reader user would never perceive.
3. **Conduct a color-contrast audit** of every token combination actually used anywhere in the final application against the floor ratios specified in the Phase 0 steering file and `design.md` §1.4, using an actual measurement tool against the real rendered colors, not an assumption based on how the tokens were originally chosen.
4. **Verify `prefers-reduced-motion` support holds across every animation introduced in every phase since Phase 1's initial verification** — Phase 1 verified this on 2–3 throwaway test components; this phase re-verifies it across the real, final set of screens and transitions actually built, since new motion was very likely introduced in later phases (the calibration flow's transitions, the vibration-preview's pulse, the LLM-suggestion appearance) that were not covered by Phase 1's original spot-check.

**Edge cases & things to get right now rather than later:**

- Treat every issue found in this audit as something to actually fix within this phase, not merely log for a hypothetical future pass — given this phase exists specifically because earlier phases may have let things slip, deferring fixes found here again would defeat its purpose.
- Pay particular attention to the Settings and About/Accessibility screens (Phase 2) specifically, since these are easy to treat as low-priority "just text" screens during development, but are exactly the screens a screen-reader-dependent or low-vision user would rely on most to understand what the product does and how to configure it for their needs.

**Stop condition:** A documented audit checklist covering keyboard/switch navigation, screen-reader labeling and announcements, color contrast, and reduced-motion support across every screen has been completed, with every identified issue actually fixed, not merely logged. Report back and wait.

---

## Phase 18 — Offline / PWA Capability

**Objective:** Make the "this works with zero infrastructure, anywhere" claim made throughout this plan literally, verifiably true, rather than true only in the common case of a reliable internet connection.

**Why this phase exists:** Several claims already made in this plan (the local-first conversation state in Phase 14, the "zero infrastructure" framing used repeatedly) are only fully honest if the application genuinely functions without network access for its core use case — this phase is where that claim is made real and verified, not assumed.

**Detailed steps:**

1. **Implement a service worker** that caches the full application shell and every on-device asset needed for core functionality: the codec, the simulator (used in a debug/demo context but still worth caching), the normalizer, the beam-search decoder and its offline-trained character-level language model, and the TTS integration (which itself relies on the browser's built-in, already-offline-capable speech synthesis, not a network call).
2. **Explicitly exclude only Phase 13's LLM phrase-prediction call** from offline capability, since that feature inherently requires network access to reach the LLM provider — this is the one and only component allowed to depend on connectivity, and that exception should be clearly, deliberately documented rather than discovered as an accidental gap.
3. **Verify, with the network literally disabled** (not merely throttled), that the full core flow — tapping input, decoding, incremental speech output, vibration reply — works correctly end to end, with only the LLM phrase-suggestion feature gracefully unavailable per Phase 13's already-built fallback behavior.
4. **Add a PWA manifest** enabling the application to be "installed" to a device home screen like a native app, reinforcing the "real product, not a prototype" feel from `design.md`'s stated design intent.

**Edge cases & things to get right now rather than later:**

- Test the offline behavior on an actual mobile device with network disabled at the OS level, not only via a browser dev tools network-throttling simulation, since service worker caching behavior can genuinely differ between a simulated and a real offline state.
- Confirm the service worker's caching strategy correctly handles app updates (a user with a previously-cached, older version of the app should not be permanently stuck on stale code after a new deployment) — document the chosen update strategy explicitly.

**Stop condition:** The application's core functionality (everything except Phase 13's LLM layer) is verified working with network access genuinely disabled on a real device; a PWA manifest is present and the app is installable. Report back and wait.

---

## Phase 19 — Performance Optimization Pass

**Objective:** Conduct a dedicated optimization pass now that the system is feature-complete, specifically targeting the handful of genuinely latency-sensitive paths rather than performing undirected, speculative optimization everywhere.

**Why this phase exists as a distinct, late-stage pass:** Optimizing before the system is feature-complete risks optimizing code that later changes anyway, wasting effort; this phase deliberately waits until Phases 1–18 are done so the measurement and optimization effort targets the actual, final shape of the system.

**Detailed steps:**

1. **Profile and minimize input-to-haptic-acknowledgment latency** (the immediate feedback built in Phase 4) specifically — this single interaction must feel instantaneous to the user regardless of what else the system is doing (LLM calls in flight, beam search running, TTS speaking), since it is the most frequent, most safety-critical interaction in the entire product, and any perceptible lag here would undermine user trust in the device fundamentally.
2. **Profile the beam search decoder (Phase 8) and the LLM phrase-prediction call (Phase 13) as two separate, distinct latency budgets**, since they have different acceptable tolerances: the beam decoder should remain fast enough to feel responsive at the level of individual letters being committed, while the LLM call, being an optional assistive suggestion layered on top rather than a blocking step in the core pipeline, can tolerate noticeably more latency without harming the core experience.
3. **Audit animation performance specifically on a mid-range mobile device profile**, not only on the development desktop machine — frame-drop issues in the Phase 1/2 transition system are far more likely to surface on realistic target hardware than on a powerful development machine, and this product's target users plausibly include people using whatever device they already own, not necessarily a high-end one.
4. **Conduct a bundle-size audit**, confirming no unnecessarily heavy dependency was introduced anywhere across the project (particularly worth checking around the TTS integration, the LLM client, and any charting/visualization code used for the debug/accuracy-table views), since a bloated bundle directly works against both load-time user experience and the "lean, zero-infrastructure" project narrative.

**Edge cases & things to get right now rather than later:**

- Record concrete before-and-after numbers for every optimization made in this phase, not just a qualitative sense that things feel faster — these numbers are directly useful both for the submission writeup's technical credibility and for catching an optimization that accidentally regresses something else.
- Be wary of any optimization in this phase that would require touching the core architectural boundaries established earlier (the Phase 3 input abstraction, the Phase 5 pure-function codec, the hard LLM/timing-data separation rule) — if an optimization seems to require violating one of those boundaries, treat that as a signal to find a different optimization approach, not a reason to quietly bend an earlier architectural rule under late-stage performance pressure.

**Stop condition:** Documented before/after numbers exist for input-acknowledgment latency, beam-search latency, LLM-call latency, mobile animation frame performance, and bundle size, with meaningful improvements made where numbers indicated a real problem. Report back and wait.

---

## Phase 20 — Kiro Documentation Finalization

**Objective:** Treat the `.kiro/` folder itself as a final, polished, judged deliverable — reviewing and finalizing every spec, every steering file, and the project's own account of how Kiro was used — directly serving the "Implementation" judging criterion in its own right, separate from the working demo.

**Why this phase exists:** Specs and steering files written early in the project (Phase 0 onward) will, by this point, inevitably have some drift relative to what was actually, finally built, since real development always surfaces decisions and changes not foreseen at the start — this phase is where that drift is deliberately reconciled, so what a judge reads in `.kiro/` accurately reflects the real, finished project rather than an early plan that was since partially abandoned or changed.

**Detailed steps:**

1. **Review every entry under `.kiro/specs/`** (the `morse-codec-foundation` and `input-abstraction-layer` specs created in Phases 0 and 3, plus any others created along the way) for completeness and accuracy — confirming requirements, design, and tasks sections all still genuinely reflect what was built, updating anything that has drifted, rather than leaving a stale early-stage plan sitting alongside a different final implementation.
2. **Review every steering file** under `.kiro/steering/` for the same kind of accuracy check against the final implementation — if, for instance, a constraint in `dsp-conventions.md` was refined or a specific value changed during development, the steering file should reflect the final, real rule, not the originally-guessed one.
3. **Write the submission's required Kiro-usage explanation** as a specific, concrete account — naming the actual specs that existed, describing what the hooks genuinely caught or automated during real development (not a hypothetical description of what a hook _could_ catch), and explaining specific moments where steering files shaped an actual decision — rather than a generic, could-apply-to-any-project description of Kiro's features in the abstract.
4. **Finalize the main `README.md`**, assembling: a clear problem statement, the honest prior-art section (naming MIO, Samsung Good Vibes, Project-Morse, and Arato et al. specifically, as established in this plan's research section, not vaguely alluding to "existing work"), an architecture overview (can reference `system-design.md` directly rather than duplicating its content), the live accuracy table pulled from Phase 9's generated file, and clear setup/run instructions for anyone who wants to clone and try the project themselves.

**Edge cases & things to get right now rather than later:**

- Resist the temptation to retroactively inflate the specs/steering files to look more impressive than the project's actual real development process — judges reviewing `.kiro/` alongside the git commit history can often tell the difference between documentation that evolved alongside real work and documentation backfilled all at once near the deadline; an honest, accurately-dated history serves the project's credibility better than an artificially polished one.
- Make sure the README's claims (accuracy numbers, feature list, prior-art comparisons) are all double-checked against the actual current state of the code at the moment of finalizing this phase, not against an earlier mental model of what the project was going to include.

**Stop condition:** Every `.kiro/specs/` entry and every `.kiro/steering/` file accurately reflects the final implementation; the Kiro-usage writeup is specific and concrete rather than generic; `README.md` is complete, accurate, and includes the live accuracy table. Report back and wait.

---

## Phase 21 — Demo Video Production

**Objective:** Produce the actual video submission — under the mandatory 3-minute limit — that most judges will realistically watch before, or instead of, trying the live demo URL themselves.

**Why this phase exists as a distinct, late phase:** The video should capture the Phase 15 demo flow only once that flow has already been hardened and rehearsed to reliability — producing the video before Phase 15's hardening work would risk either an unconvincing recording of a still-rough flow, or needing to re-shoot entirely once the flow improves, wasting effort either way.

**Detailed steps:**

1. **Write a tight script** built around the already-hardened Phase 15 demo flow, explicitly incorporating the honest framing lines established throughout this plan: stating plainly that this is "AI-assisted rate, not real-time," and explicitly, specifically naming the prior work (Project-Morse's unfulfilled 2019 proposal for exactly this AI layer, in particular) this project builds on and completes, rather than implying the idea originated here.
2. **Shoot the actual live two-device interaction** exactly as hardened and rehearsed in Phase 15, including the blindfolded vibration read-back moment, rather than a staged or simplified re-enactment that differs from what the live demo URL would actually show a judge who tries it themselves.
3. **Edit ruthlessly to stay meaningfully under the 3-minute limit**, prioritizing showing the actual live demo over narrated explanation — a judge watching should spend most of the video's runtime seeing the product work, not listening to a pitch about it.

**Edge cases & things to get right now rather than later:**

- Confirm final audio levels and clarity carefully, given the content itself involves spoken output (Phase 11's TTS) and verbal explanation — a video where the core demonstrated feature's own audio output is hard to hear would undermine the demo it's meant to showcase.
- Keep a clearly-timestamped recording of a full, successful run as a backup in case any live or semi-live portion of the recording process needs a specific moment re-shot, rather than needing to redo the entire sequence from scratch.

**Stop condition:** A final video file exists, is confirmed under 3 minutes, and faithfully shows the real, hardened Phase 15 demo flow along with the plan's established honest framing. Report back and wait.

---

## Phase 22 — Submission Packaging

**Objective:** Perform a final, explicit check against every single mandatory Kiroween 2026 requirement before submitting, since a technically excellent project that fails a basic submission-mechanics requirement (an accidentally-private repo, a missing license, a gitignored `.kiro/` folder) would be a self-inflicted, entirely avoidable loss.

**Why this phase exists as its own final checklist, rather than trusting earlier phases got everything right:** Several of these checks (repo visibility, `.gitignore` contents) were established correctly back in Phase 0, but could have been inadvertently changed at any point across the many commits between then and now — a final, explicit re-verification immediately before submission is cheap insurance against an easily-avoidable, entirely preventable failure.

**Detailed steps:**

1. **Re-confirm the repository is public**, has its OSI-approved license file present and correctly recognized by GitHub's own license detection, and that `.kiro/` is genuinely present and visible in the repository as currently viewed on GitHub's web interface directly (not merely assumed correct from local file state), since this is exactly the view a judge will actually see.
2. **Re-confirm the deployed demo URL is live, reachable without authentication, and behaves exactly as shown in the Phase 21 video** — a demo URL that has drifted even slightly from what the video shows (a bug fixed after recording that changed behavior, a deployment that went stale) should be caught and reconciled here.
3. **Confirm the written Kiro-usage explanation from Phase 20 is actually attached to or linked from the Devpost submission itself**, not left sitting only in the repository's README where a judge following the standard Devpost submission review process might not find it.
4. **Submit with meaningful time margin before the stated deadline**, consistent with the original research's specific warning that Devpost's submission system tends to slow down significantly in the final hour before a major hackathon deadline — do not treat the deadline instant as the actual target submission time.

**Edge cases & things to get right now rather than later:**

- Have a second person (if working as a team, per the project's team-size allowance) or, failing that, a fresh re-read after stepping away, independently verify this checklist rather than relying solely on the same person who has been immersed in the project for days to catch their own oversights.
- Keep a local, timestamped record of exactly what was submitted (a tagged git commit, a saved copy of the final submission form contents) in case any post-submission question or dispute arises about what was actually presented to judges.

**Stop condition:** Every item on the final checklist is independently re-verified as correct, and the submission is confirmed complete on Devpost with meaningful time margin before the deadline. Report back.

---

_End of plan.md. See `design.md` for the full visual/motion specification and `system-design.md` for the architectural rules and patterns governing each phase above — both must be consulted before implementation begins on any phase._
