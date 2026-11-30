# DitDah roadmap

Items here are deliberately **not built**. Nothing in the app can reach them.

## One-key mode (hold duration decides dot or dash)

**Status: deferred.** The demo and everything the app ships use the two-key input (DOT and DASH
keys), where the key decides dot or dash and timing only decides the gaps.

**Why it matters.** Some people, for example some ALS patients on a single adaptive switch, cannot
operate two separate targets.

**What exists already.**
- The decoder side is ready. The normalizer classifies both press duration and gaps for
  `key-single` events, and the evaluation harness measures that path on synthetic input
  ("single-channel" rows in `docs/accuracy-table.md`). These numbers are from the simulator, not
  from real users or real switches.
- The event shape and `key-single` input id are defined (`src/core/input/types.ts`), and session
  state has an `inputMode` field. Neither is connected to any screen.

**What is missing.**
1. A `key-single` press adapter next to `src/adapters/input/pointer-key.ts`. It must publish
   `{ timestamp, duration, inputId: 'key-single' }` and nothing else (Law 4: no `buttonType`).
2. A Talk-screen control and Settings choice for the mode, off by default.
3. Calibration of the short/long press boundary for this mode.
4. Testing against the `moderate` and `severe` simulator presets, and then with real people.

**Known hardware limit.** A phone touchscreen registers even a deliberate short tap at roughly
80 to 120 ms. That puts a floor under how short a "dot" can be, so the dot/dash threshold cannot
be tuned as tightly as with a physical switch. Reliable one-key use most likely needs real
single-switch hardware. A touchscreen version would be a proof of concept, not an equivalent.

**Why it was deferred.** The two-key mode is the most reliable path for the judged demo, and
shipping a half-working second mode risks it being triggered by accident. This was a deliberate
decision, not an oversight.

## Other items not built

- Camera-based blink input and external switch hardware, which would plug into the same event
  shape as another adapter.
- Real-user timing data. All impaired-input timing in this repository is synthetic.
- Verification on real phones: offline install, vibration of short pulses on Android, and
  screen readers (VoiceOver, TalkBack, NVDA). Automated checks cover structure and contrast
  only.
## Known limitations in what is built

- **Silence deadlines do not follow the learned rhythm during a session.** The tracker that
  commits a letter after 3 units of silence and a word after 7 takes its unit when Talk opens.
  The decoder adapts live, but the silence deadlines pick up the new unit only the next time Talk
  is opened. The tracker has a `setUnitMs` method that nothing calls yet.
- **The simulator's timeline overlay has no screen.** `src/core/sim/overlay.ts` produces the data
  for a clean-versus-perturbed timeline, and nothing draws it.
- **Phrase suggestions have no measured effect.** The only live figure is the demo overlay's count
  of taps saved by accepted suggestions.
