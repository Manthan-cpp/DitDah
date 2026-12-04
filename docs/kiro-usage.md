# How we used Kiro

This is the account of what Kiro's specs, steering files, and hooks did in this project, with the
evidence for each claim. Where I cannot show that something happened, it says so. Git history shows
when files changed, not how often a hook ran, so hook claims are limited to what the committed
outputs and a live demonstration show.

The project was built from `plan.md`, `system-design.md`, and `design.md`, one phase at a time,
evolving through feature specs for the core codec, input abstraction, landing visuals, Gemini phrase
prediction, and multi-view conversation workspaces. `.kiro/` holds those 10 specifications,
5 steering files governing architecture and accessibility, and 4 automated hooks.

## What is in `.kiro/`

| Kind | Name | What it holds | Loaded |
|---|---|---|---|
| Spec | `morse-codec-foundation` | 15 requirements, 9 correctness properties, 38 tasks (done): the ITU codec and impairment simulator | requirements-first workflow |
| Spec | `input-abstraction-layer` | 27 requirements, 12 correctness properties, 49 tasks (done): the event bus, silence tracker, press-key adapter, and core UI controls | requirements-first workflow |
| Spec | `unified-site-chrome` | 6 requirements, design, and completed tasks: transparent floating header and staggered menu across all routes | fast-task workflow |
| Spec | `ghost-fibers-hero` | 5 requirements, design, and completed tasks: lazy-loaded WebGL2 hero backdrop (`ghost-fibers.ts`) with reduced-motion fallback | fast-task workflow |
| Spec | `color-bends-background` | 4 requirements, design, and completed tasks: fixed WebGL shader layer (`color-bends.ts`) fading behind Home below the hero | fast-task workflow |
| Spec | `morse-history-reveal` | 4 requirements, design, and completed tasks: scroll-revealed Samuel Morse telegraph history sections (`scroll-reveal.ts`) | requirements-first workflow |
| Spec | `scroll-image-sequence` | 5 requirements, design, and completed tasks: 300-frame ScrollExpand sequence scrubbed across 6.5 screen heights | fast-task workflow |
| Spec | `sequence-captions` | 4 requirements, design, and completed tasks: frame-timed captions synchronized to ScrollExpand (`sequence-captions.ts`) | fast-task workflow |
| Spec | `gemini-auto-sentences` | 4 EARS requirements, architecture design, and completed tasks: Law 1 payload contract, opt-in `Auto sentences`, multi-model Gemini fallback (`api/predict.mjs`), and `Configure` bindings | requirements-first workflow |
| Spec | `conversation-views` | 5 EARS requirements, architecture design, and completed tasks: `#/`, `#/transmit`, `#/receive`, `#/history` workspaces, shared session sync, `A–Z`/`0–9` vocabulary grid, and haptics | requirements-first workflow |
| Steering | `product.md` | What DitDah is, honest-framing rules, verified prior art, ethics | always |
| Steering | `tech.md` | Locked stack, commands, Vercel/Cloudflare relay setup, and the seven Laws | always |
| Steering | `structure.md` | Directory boundaries, dependency direction, module map, routing, design notes | always |
| Steering | `dsp-conventions.md` | Timing model, event and channel rules, character set, purity, normalizer guardrails | when editing `src/core/**` or `src/adapters/llm/**` |
| Steering | `accessibility-rules.md` | Touch targets, contrast, never colour alone, screen readers, keyboard, motion | when editing `src/ui/**`, `src/adapters/**`, `index.html`, or CSS |
| Hook | `lint-on-save.json` | Biome check with safe fixes after a TypeScript, JavaScript, JSON, CSS, or HTML file is saved, and after the agent's write tool | file save, tool use |
| Hook | `accuracy-auditor.json` | Runs `npm run eval:accuracy` after any `.ts` file under `src/core/` is saved | file save |
| Hook | `a11y-contrast-guard.json` | Runs `npx vitest run src/ui/styles/tokens.test.ts src/ui/a11y-styles.test.ts` after saving CSS under `src/ui/styles/` | file save |
| Hook | `law1-privacy-guard.json` | Runs `npx vitest run src/core/predict/law1-structure.test.ts functions/relay.test.ts` after saving under `src/core/predict/`, `functions/`, or `api/` | file save |

There is no `settings/mcp.json`. No MCP servers were used.

## Specs

**`morse-codec-foundation`** came first. Its requirements fixed the character set (letters,
digits, 13 ITU punctuation marks, one documented `!` extension, no prosigns) and made every
property testable: round trip, determinism, clamping bounds, schema parity with the real input
event, and "two-key slip = 0 preserves symbol identity". The tasks were then worked through in
order. The tasks list a fast-check property test for each property, with the seed reported. The design also carried a
risk list written before any code existed. One entry, on the spasm cutoff, turned out to be right
(see catch 3 below).

**`input-abstraction-layer`** defined one event shape, `{ timestamp, duration, inputId }`, and one
bus that every later stage (the normalizer, decoder, session, and debug panel) subscribes to. Its
design made two decisions that the later code relied on: silence is an explicit input (a gap
tracker advanced by an adapter's clock), and an interrupted press is discarded rather than
completed. The streaming decoder, calibration, and Talk screen were later built on that bus
without changing it, which is the property the spec was written to give.

The specs were reconciled with the finished code in subsequent passes (see
[Drift found and fixed](#drift-found-and-fixed)). In addition to the codec and input foundations:

- **Home experience & visual specs (`unified-site-chrome`, `ghost-fibers-hero`,
  `color-bends-background`, `morse-history-reveal`, `scroll-image-sequence`,
  `sequence-captions`)** governed the progressive WebGL/GSAP experience on `#/` while keeping the
  heavy shaders out of the precache list (`src/sw/precache.ts`) and honouring `prefers-reduced-motion`.
- **`gemini-auto-sentences`** formalizes Law 1 isolation (`src/core/predict/contract.ts`), the
  opt-in `Auto sentences` toggle (`src/ui/views/transmit.ts`), dual spaced/joined character prompts,
  and the Vercel multi-model Gemini fallback chain (`api/predict.mjs` compiled from
  `functions/lib/predict-handler.ts`).
- **`conversation-views`** formalizes the shipped `#/`, `#/transmit`, `#/receive`, and `#/history`
  routes built around `createConversationKit`, `Vocabulary (A–Z, 0–9)`, desktop key binding
  (`Configure`), 3 s auto-speak, synchronized vibration/pulse/tone replay, and calibration-preserving
  `Clear history`.

## Steering files that shaped real decisions

- **`dsp-conventions.md` and the algorithmic-versus-LLM boundary.** Its first rule is that timing
  is algorithmic and never goes to an LLM. That rule became three layers of enforcement: a runtime
  guard (`assertPredictionInput` accepts exactly `{ utterance, turns: [{ role, text }] }`), a
  structural test that forbids `src/core/predict`, `src/adapters/llm`, and `functions` from
  importing input, normalizer, simulator, decoder, eval, session, or timing code, and tests that
  capture real requests and look for timing-like data. See `src/core/predict/contract.ts` and
  `src/core/predict/law1-structure.test.ts`.
- **`tech.md` and a conflict between two planning documents.** `plan.md` said the one-key mode
  classifies by "duration alone". `system-design.md` Law 4 says `inputId` carries channel
  identity. The conflict was raised before any code was written and resolved in favour of Law 4,
  and `tech.md` records the ruling. Result: in two-key mode the key decides dot or dash with
  probability 1, and the normalizer only classifies gaps (`src/core/normalizer/normalizer.ts`,
  test group "Law 4 channel identity"). The simulator has a matching property.
- **`accessibility-rules.md` and contrast.** The rule says to check measured, rendered token pairs,
  and to give non-text UI 3:1. See catch 5.
- **`structure.md` and where hooks can fire.** `plan.md` asked for the accuracy table to be
  regenerated on any commit touching decoder code. Kiro hooks fire on file save and tool use, not on
  git commits, and `structure.md` records that. The hook runs on save of any `.ts` under
  `src/core/` instead.
## Hooks

**`lint-on-save.json`** runs `npx biome check --write --no-errors-on-unmatched .` after a save of a
TypeScript, JavaScript, JSON, CSS, or HTML file, and again after the agent's write tool. A non-zero
exit sends the remaining diagnostics back to the agent. The Biome config carries the project's
rules, including the Law 2 restrictions on `src/core/**`, so the same check that formats the code
also rejects a browser global in the core.

**`accuracy-auditor.json`** runs `npm run eval:accuracy` after a save of any `.ts` file under
`src/core/`. The script (`scripts/eval-accuracy.ts`) regenerates `docs/accuracy-table.md` and exits
non-zero if beam search takes 10 ms or more per word, so a latency regression is reported back to
the agent instead of sitting in a stale file. It takes roughly 3 to 5 seconds.

**`a11y-contrast-guard.json`** runs `npx vitest run src/ui/styles/tokens.test.ts src/ui/a11y-styles.test.ts`
after saving any `.css` file under `src/ui/styles/`. This turns WCAG contrast ratios, touch-target
sizes, focus outlines, and non-colour status indicators from static rules in `accessibility-rules.md`
into an automated pass/fail check on every stylesheet change.

**`law1-privacy-guard.json`** runs `npx vitest run src/core/predict/law1-structure.test.ts functions/relay.test.ts`
after saving any `.ts` or `.mjs` file under `src/core/predict/`, `functions/`, or `api/`. It ensures
neither the client predictor nor the serverless relay imports timing modules or forwards timing fields.

What the hooks produced that can be seen in the repository:

- `docs/accuracy-table.md` carries the date, git hash, corpus version, preset version, and seeds
  of its last run. It is always the output of the same command the hook runs.
- The commit `a98ba44` (28 November) holds a table whose latency section reads "worst phrase
  15.142 ms per word ... OVER BUDGET". That red line is what started the performance work in
  catch 4.

What I cannot show: a count of how many times either hook fired, or a specific formatting
problem that `lint-on-save` fixed. Hook runs are not recorded in git.

## Specific catches and decisions

**1. Law 2, enforced in two independent places.** `tsconfig.core.json` compiles `src/core` with
`"lib": ["ES2022"]` and `"types": []`, so browser globals do not type-check. Biome's
`noRestrictedImports` and `noRestrictedGlobals` overrides forbid `adapters` and `ui` imports and
the globals `window`, `document`, `navigator`, `fetch`, `performance`, `Date`, timers, and
`console` inside `src/core/**`. This was not an incident from history. During this documentation
pass I put a probe file in `src/core` that imported `../ui/shell/shell` and called `Date.now()`
and `performance.now()`, then removed it. Biome reported the import ("Law 2: src/core must stay
pure") and both globals with their law references, and `tsc -p tsconfig.core.json` failed on the
adapter code the import pulled in (`Cannot find name 'performance'`, `'Navigator'`).

**2. Law 4, `inputId` decides the symbol.** The two-key Dot and Dash keys publish
`key-dot` and `key-dash`, and the normalizer takes the symbol from that id with probability 1. A
`buttonType` field was never added to the event. The simulator's two-key mode can model a wrong-key
slip, and the codec spec's Property 9 states that with slip set to 0 every event's `inputId`
matches the symbol it came from. This is the ruling from the `plan.md` conflict above.

**3. A spec risk that came true.** The codec spec's risk list said the planned spasm cutoff of
4.5 units would throw away real dashes under the `severe` preset, where a genuine dash can reach
about 5.25 units (fatigue +25%, jitter sigma 0.38). The normalizer uses
`SPASM_OUTLIER_UNITS = 6`. A spasm-length press is still decoded as a dash but never trains the
rhythm estimate, and a test checks that no genuine severe-preset dash crosses 6 units.

**4. The 15.142 ms latency line.** The accuracy script reported the worst beam-search time as
15.142 ms (budget 10 ms), with a mean of 0.132 ms. I treated the mean as the cost and the worst
case as a question. Five repeat runs of the same code gave worst cases of 0.64, 2.56, 0.97, 3.09,
and 0.86 ms, so the high number was a pause in the machine (the worst of 3,200 samples follows the
largest scheduler or garbage-collection hiccup), not slow decoding. Three changes followed: the
language model's context lookup is memoized (`src/core/decoder/char-lm.ts`), a pure
`warmUpDecoder` (`src/core/decoder/warmup.ts`) runs when the browser is idle, and the evaluation
times each decode three times and keeps the fastest. After that the worst phrase is 0.1 to 0.3 ms.
Two caveats stand. The new figure is a different measurement from the old one, so it is not a
like-for-like improvement. And the cold-start time (the first decode, before warm-up) is now
printed in `docs/accuracy-table.md` rather than hidden. The accuracy rows did not change; a test
compares the memoized lookup with the original on every history tail and character. The full
account is in `docs/performance.md`.

**5. Border contrast.** The accessibility rule says non-text UI needs 3:1. The audit measured the
decorative border token `--color-border-subtle` at 1.27 to 1.57:1 against the three surfaces, and
it was used for text inputs, ghost buttons, and progress steps. I added `--color-border-control`
(`#857868` then; `#8274a3` since the violet palette, 3:1 or more on all three surfaces), switched the four selectors that use it (`.field`, `.reply__input`, `.btn--ghost`, `.progress__step`) to it, and added
tests in `src/ui/styles/tokens.test.ts` and `src/ui/a11y-styles.test.ts` so it cannot slide back.
The same pass found inline links that failed the audit, a settings toggle that did not name the
panel it controls, a transcript that re-read its whole history to screen readers, and no way to
reduce motion except the system setting. Each was fixed in source. A related decision: the
blindfold mode dims the tone control by disabling it and adding a note, not by lowering opacity,
because opacity would break the contrast rule.

**6. A leak guard for the language model's training text.** The character model is trained from
`src/core/decoder/lm-corpus.txt`. If an evaluation phrase were in it, the accuracy table would
flatter the decoder. `src/core/decoder/decoder.test.ts` fails when any evaluation or tuning phrase
appears as a line of the training file. I did not record it firing during the build. In this pass
I appended an evaluation phrase to the training file, ran the test, and it failed with
`expected true to be false`; I then restored the file. Limit: it matches whole lines only, so a
phrase embedded in a longer line or reworded would pass.

## Drift found and fixed

This pass compared `.kiro/` with the finished code. Findings, all now corrected:

- The codec spec said "14 ITU punctuation marks" in its design and tasks. Its own Requirement 1.2
  lists 13, and the code has 13. The design's file layout used camelCase names that the code does
  not use.
- The codec spec's risk list still described the spasm cutoff, the missing silence input, and the
  accuracy figures as open. Each now says what happened. One is still open: **the overlay data
  function (`src/core/sim/overlay.ts`) has no screen that draws it.**
- The input spec pointed to `src/adapters/haptics.ts`, which is now `src/adapters/haptics/tick.ts`
  with a slightly different return value, showed a `MountContext` with one field instead of
  three, and described the silence tracker's state as two flags where the code has one field.
- `structure.md` said the normalizer "will call" the silence tracker's `setUnitMs`. Nothing does.
  The silence deadlines use the unit read when Talk opens, and a rhythm learned during a session
  reaches them the next time Talk opens. This is a real limitation and is now written down in
  `structure.md`, `dsp-conventions.md`, and the input spec.
- `product.md` and the About screen claimed raw Morse "is roughly 6 to 15 words per minute" and set
  a "2 to 3 times" target. Neither had a source or a measurement. Both were removed, and the About
  copy now says typing speed has not been measured. The "retired in 1999" wording was narrowed to
  what the sources say: no longer a required international maritime distress mode from
  1 February 1999.
- Steering, specs, and docs text that still referenced pre-consolidation routes (`#/talk`, `#/calibrate`,
  `#/settings`, `#/about`), `"or a blink"`, or Cloudflare-only deployment (`wrangler` only,
  `gemini-3.5-flash-lite` primary) was reconciled with the shipped 4-route app (`#/`, `#/transmit`,
  `#/receive`, `#/history`), Vercel serverless build (`api/predict.mjs`), and `gemini-3-flash-preview`
  primary model chain.
## Social Blitz draft

Post as is, or trim. Replace `[DEMO LINK]` and `[VIDEO LINK]` once they exist; neither exists yet.

**X (short):**

```text
#KiroweenHackathon26 DitDah: Morse code, resurrected for people who can only press one thing. It learns your rhythm, speaks your words, and sends replies back as vibration. Simulated-data results, honest limits. [VIDEO LINK]
```

**LinkedIn or longer post:**

```text
#KiroweenHackathon26 #Kiro #Accessibility

Morse code carried its first telegraph message in 1844 and stopped being a required maritime distress mode in 1999. For someone who can control only one input, it is still a complete alphabet.

DitDah is my Kiroween entry (Resurrection track). You tap Dot and Dash. It learns your rhythm, decodes with beam search over a language model, speaks the words to your conversation partner, and turns their typed reply into vibration you can feel. An optional LLM step suggests full phrases, and nothing is spoken until you accept one.

What I will say plainly: it is an AI-assisted texting rate, not real-time. All the impaired-tapping data is simulated because no public dataset exists. I have not tested it with real users yet.

Kiro held the rules (a steering file that keeps timing data away from the LLM), two specs, and a hook that rebuilds the accuracy table whenever the decoder changes.

Demo: [DEMO LINK]
Video: [VIDEO LINK]
Code: https://github.com/Manthan-cpp/DitDah
```

## Blog post draft

**Title:** Resurrecting Morse code for one-tap conversation: what I built for the Kiroween Hackathon 2026

**Outline**

1. The problem: one reliable movement, no keyboard, no screen reader loop.
2. Why Morse: 1844, one bit of signal, and what earlier projects (MIO, Samsung Good Vibes,
   Project-Morse, Arato et al.) did and did not do.
3. Three layers: adaptive timing, beam search over a character model, and opt-in LLM phrases with
   explicit accept.
4. Honesty about data: the simulator, what the table shows, and where beam search does not help.
5. The latency story: a 15 ms number that was not slow code.
6. How Kiro shaped it: specs, steering, hooks, and what drifted.
7. What is next: real users, a one-key mode, real devices.

**Draft**

I built DitDah for the Kiroween Hackathon 2026, in the Resurrection track. The idea is small to
state. Morse code needs one signal, on or off. A person who can make one reliable movement, such as
a finger tap or a switch press, can use it. Morse was first sent in 1844 and stopped being a
required maritime distress mode on 1 February 1999. The open question is how to make it faster and
more forgiving for the people who may need it most.

I am not the first to try. A Durham University team built MIO, an Android vibrotactile Morse
interface tested with two deafblind participants. Samsung shipped a two-way Morse app in 2019. A
2019 hackathon project, Project-Morse, listed machine-learning phrase suggestions under "What's
Next". Google's SpeakFaster showed in *Nature Communications* in 2024 that a language model can
cut the keystrokes eye-gaze typists with ALS need. DitDah puts those ideas together for a tap.

The decoder has three layers. First, an adaptive normalizer learns the person's own rhythm
instead of assuming 150 ms per dot, and it passes ambiguous timings on as probabilities, not
guesses. Second, a beam search over a character trigram model recovers from some mis-timed
symbols. Third, an optional LLM turns a few decoded letters and the recent conversation into
suggested phrases, and the user has to accept one before anything is spoken. One rule is never
broken: raw timing never goes to the LLM. A language model reasons over words, not milliseconds.

The honest part matters more than the demo. No public dataset of impaired Morse timing exists, so
I wrote a seeded simulator of jitter, fatigue, tremor, spasms, and missed or doubled taps, and
measured everything on that. With calibration and two keys, beam search ties a fixed-threshold
baseline. It helps when calibration is skipped, and when one key must judge both press length and
gaps. For moderate and severe profiles most whole phrases still come out wrong, which is why the
app shows decoded words, marks uncertain ones, and asks before speaking suggestions. It is an
AI-assisted texting rate, not real-time. I have not measured speed with real people.

Kiro did three jobs. Two specs (the Morse codec and simulator, and the input layer) turned vague
requirements into properties that became tests. Five steering files kept every change inside the
rules, including one that scopes accessibility checks to UI files. Two hooks ran Biome on save and
rebuilt the accuracy table when decoder code changed. One of those rebuilds recorded a worst-case
decode time of 15 ms against a 10 ms budget. Repeating the run on unchanged code gave 0.6 to
3.1 ms, so the number was the machine pausing, not the decoder. I fixed what was real (a lookup
that could be cached), added a warm-up, changed the measurement to the fastest of three runs, and
printed the cold-start time next to it so the change is visible.

At the end I compared `.kiro/` with the finished code and found drift: a spec that said 14
punctuation marks where there are 13, a file path that had moved, a note that promised something
the code never did, and a speed claim in my own steering file with no source. I fixed all of them
and wrote down what is still missing.

What is next is the part that needs other people: testing with real users, building the one-key
hold-to-dash mode, and trying the app on real phones and screen readers.

Code: https://github.com/Manthan-cpp/DitDah