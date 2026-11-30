# Design Document

## Overview

This design covers the baseline Morse codec (Phase 5) and the synthetic impairment simulator
(Phase 6). Both are pure TypeScript modules under `src/core/` and obey Law 2 (no DOM, browser
globals, `Date`, `performance`, timers, network) and Law 5 (seeded randomness only).

The codec is the ground-truth, fully algorithmic reference: it converts text to Morse and back,
produces ideal ITU timing, and classifies raw `(duration, gap)` sequences against a single fixed
unit. The simulator consumes the codec's clean timing sequence and perturbs it with five
independently toggleable impairment models to synthesize motor-impaired tapping, emitting events in
the canonical Phase 3 shape plus aligned ground truth.

The design deliberately separates three concerns so Phase 7 can later swap in an adaptive
classifier without touching the rest:

1. **Symbol semantics** — the immutable ITU table and the decoding trie.
2. **Timing** — the ideal timing encoder and the fixed-timing classifier.
3. **Perturbation** — the seeded simulator pipeline.

### Scope note

This spec was written before the code. **Status: implemented and shipped.** The interfaces below
are the original plan; where they differ from the code, the "Implementation notes (as built)" section
and the code are authoritative.

## Architecture

```mermaid
flowchart TD
    subgraph codec["src/core/codec/"]
        TABLE["ITU mapping table (immutable)"]
        TRIE["Binary trie (built from TABLE)"]
        ENC["textToMorse"]
        DEC["morseToText"]
        TENC["encodeTiming (ideal ITU)"]
        CLS["classifyTiming (fixed unit)"]
        TABLE --> TRIE
        TABLE --> ENC
        TRIE --> DEC
        TABLE --> TENC
    end

    subgraph sim["src/core/sim/"]
        PRNG["Mulberry32 PRNG (seeded)"]
        MODELS["Impairment models: jitter, fatigue, tremor, spasm, missed/double"]
        COMPOSE["compose + clamp (>= 20ms)"]
        EMIT["emit events + ground truth"]
        OVERLAY["overlay data (pure)"]
        PRNG --> MODELS --> COMPOSE --> EMIT
        COMPOSE --> OVERLAY
    end

    TENC -->|clean timing sequence| MODELS
    EMIT -->|events {timestamp,duration,inputId}| DOWN["downstream (Phase 7+)"]
    CLS -->|baseline reference| DOWN
```

Dependency direction stays one-way: `sim` imports `codec` types and the timing encoder; `codec`
imports nothing from `sim`, `adapters`, or `ui`.

### Module and file layout

```text
src/core/codec/
├── char-table.ts       # MORSE_TABLE: immutable ITU-R M.1677-1 table + the one `!` extension
├── trie.ts             # binary trie built from the table; dot=left, dash=right; decodeLetter, walk, childOf
├── text-codec.ts       # textToMorse, morseToText, normalize, UNKNOWN_CHAR
├── timing.ts           # BASELINE_UNIT_MS, the threshold constants, encodeTiming, classifyTiming
├── types.ts            # DecodeResult, DecodeReport, Classification, TimingElement, EncodeReport, Boundary
├── index.ts
└── codec.test.ts       # unit and property tests for the whole codec
src/core/sim/
├── prng.ts             # Mulberry32 + gaussian (Box-Muller) helpers
├── models.ts           # jitter, fatigue, tremor, spasm, missedDouble (each pure, toggleable)
├── presets.ts          # healthy/mild/moderate/severe + PRESET_VERSION
├── simulator.ts        # compose + clamp (MIN_TIMING_MS = 20) + emit events + ground truth; dual emission modes
├── overlay.ts          # pure overlay-ready series (no screen renders it; see Risks)
├── types.ts            # Preset, SimOptions, SimResult, GroundTruth, OverlaySeries
├── index.ts
└── sim.test.ts         # unit and property tests for the simulator
```

## Components and Interfaces

### Codec

```typescript
// types.ts
export type MorseSymbol = '.' | '-';
export type Boundary = 'intra' | 'letter' | 'word';

export interface DecodeResult {
  char: string | null;
  valid: boolean;
  rawSequence: string;
}

export interface Classification {
  symbol: MorseSymbol;
  boundary: Boundary;
}

// A clean timing element: a press of `duration` units followed by a gap of
// `gap` units (gap after the final press encodes the terminal boundary).
export interface TimingElement {
  duration: number; // in units for the ideal encoder; in ms once scaled
  gap: number;
}

export interface EncodeReport {
  morse: string;
  skipped: string[]; // characters not present in the table, in order encountered
}

export interface DecodeReport {
  text: string; // unknown letters rendered as UNKNOWN_CHAR (U+FFFD), never omitted
  invalid: DecodeResult[]; // sentinel results for every unknown letter, in order encountered
}
```

```typescript
// text-codec.ts
export function normalize(text: string): string;
export function textToMorse(text: string): EncodeReport;
export const UNKNOWN_CHAR = '\uFFFD'; // visible placeholder; not in the character table
export function morseToText(morse: string): DecodeReport;
export function decodeLetter(sequence: string): DecodeResult; // single-letter trie lookup

// timing.ts
export const BASELINE_UNIT_MS = 150;
export const SYMBOL_THRESHOLD_U = 2.0;
export const LETTER_GAP_THRESHOLD_U = 2.0;
export const WORD_GAP_THRESHOLD_U = 5.0;
export function encodeTiming(text: string, unitMs?: number): TimingElement[];
export function classifyTiming(elements: TimingElement[], unitMs: number): Classification[];
```

**Encoding behavior for unsupported characters (locked decision 3).** `textToMorse` returns an
`EncodeReport` rather than a bare string: `morse` holds the encoded output and `skipped` lists any
input characters absent from the table. Rationale: a return value keeps the function pure and
total (never throws, never silently discards), and callers that only want the string read
`.morse`. This is preferred over a thrown error (would break batch evaluation over a corpus) and
over silent skipping (would hide corpus problems during Phase 9). `morseToText` mirrors this:
it returns a `DecodeReport` built from `decodeLetter` results. Each unknown letter is rendered in
`text` as the visible placeholder `UNKNOWN_CHAR` (U+FFFD, which is not in the table, so it cannot be
confused with a real character such as `?`), and its sentinel `DecodeResult` is appended to
`invalid`. Nothing is omitted from the output, and Phase 8 can locate invalid paths from `invalid`.

### Simulator

```typescript
// types.ts
export type EmissionMode = 'single-channel' | 'two-key';
export type InputId = 'sim-impairment' | 'key-dot' | 'key-dash';

export interface Event {
  timestamp: number;
  duration: number;
  inputId: InputId;
}

export interface GroundTruthEntry {
  symbol: MorseSymbol;
  boundaryAfter: Boundary;
}

export interface SimResult {
  events: Event[];
  groundTruth: GroundTruthEntry[];
  seed: number;
  presetVersion: number;
}

export interface JitterParams { sigmaFracU: number; }           // 0.10..0.40, 0 disables
export interface FatigueParams { deltaMax: number; }            // <= 0.25, 0 disables
export interface TremorParams { amplitudeMs: number; freqHz: number; } // freq 4..8
export interface SpasmParams { p: number; minMs: number; maxMs: number; } // 300..800
export interface MissedDoubleParams { pMissed: number; pDouble: number; microGapMs: number; }
export interface SlipParams { p: number; }                      // two-key wrong-key probability

export interface Preset {
  name: 'healthy' | 'mild' | 'moderate' | 'severe';
  jitter: JitterParams;
  fatigue: FatigueParams;
  tremor: TremorParams;
  spasm: SpasmParams;
  missedDouble: MissedDoubleParams;
  slip: SlipParams;
}

export interface SimOptions {
  preset: Preset;
  seed: number;
  unitMs?: number;         // defaults to BASELINE_UNIT_MS
  mode: EmissionMode;
  enabled?: Partial<Record<'jitter'|'fatigue'|'tremor'|'spasm'|'missedDouble'|'slip', boolean>>;
}
```

```typescript
// prng.ts
export function mulberry32(seed: number): () => number;         // returns [0,1)
export function gaussian(rng: () => number): number;            // Box-Muller, mean 0 sd 1

// simulator.ts
export const PRESET_VERSION = 1;
export function simulate(phrase: string, options: SimOptions): SimResult;

// overlay.ts
export interface OverlaySeries {
  clean: { t: number; value: number }[];
  perturbed: { t: number; value: number }[];
}
export function overlaySeries(phrase: string, options: SimOptions): OverlaySeries;
```

## Data Models

### ITU mapping table

A single frozen record maps each supported character to its Morse code string. The table is the
only source of truth; the trie is built from it at module load (a pure, deterministic derivation,
not mutable state). Entries: `A`–`Z`, `0`–`9`, the 13 ITU punctuation marks listed in Requirement
1.2, and the single extension `!` → `-.-.--`. The ITU multiplication sign and all prosigns are
omitted.

### Trie

Each node has optional `dot` (left) and `dash` (right) children and an optional `char`. Decoding a
letter walks the trie one symbol at a time, giving O(k) lookup in sequence length k, independent of
alphabet size. A sequence that ends on a node without a `char`, or that steps off the trie, yields
the sentinel `{ char: null, valid: false, rawSequence }`.

### Preset parameter vectors (version 1)

All sigma values are fractions of the unit; durations in ms. Values chosen to be monotonically more
severe and to keep `healthy` a true zero-perturbation control.

| Param | healthy | mild | moderate | severe | Rationale |
|---|---|---|---|---|---|
| jitter.sigmaFracU | 0.00 | 0.12 | 0.22 | 0.38 | Within the locked 0.10–0.40 band; severe near the top |
| fatigue.deltaMax | 0.00 | 0.08 | 0.16 | 0.25 | Caps at the locked 0.25 maximum slowdown |
| tremor.amplitudeMs | 0 | 8 | 18 | 30 | Small fraction of a 150 ms unit, growing with severity |
| tremor.freqHz | 6 | 6 | 6 | 6 | Mid-band of the locked 4–8 Hz range |
| spasm.p | 0.00 | 0.01 | 0.03 | 0.06 | Low per-symbol probability; rare even at severe |
| spasm.minMs / maxMs | 300/800 | 300/800 | 300/800 | 300/800 | Locked stuck-press range |
| missedDouble.pMissed | 0.00 | 0.01 | 0.02 | 0.04 | Low drop rate; higher degrades legibility fast |
| missedDouble.pDouble | 0.00 | 0.01 | 0.02 | 0.04 | Matched duplicate rate |
| missedDouble.microGapMs | 30 | 30 | 30 | 30 | Short injected gap for a duplicated tap |
| slip.p (two-key only) | 0.00 | 0.01 | 0.03 | 0.05 | Wrong-key probability; measured, not assumed |

`PRESET_VERSION = 1`. Changing any value bumps the version so runs stay traceable.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a
system — essentially, a formal statement about what the system should do. Properties serve as the
bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Encode/decode round-trip

*For any* string composed only of supported characters, decoding the Morse produced by encoding the
string equals the normalized string: `morseToText(textToMorse(s).morse).text === normalize(s)`.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4**

### Property 2: Timing encode then classify recovers intent

*For any* string of supported characters, classifying the ideal timing sequence produced by the
timing encoder reproduces the intended symbols and boundaries of that string.

**Validates: Requirements 5.1, 5.7, 6.1, 6.2, 6.3**

### Property 3: Unknown sequences yield the sentinel

*For any* symbol sequence not present in the trie, `decodeLetter` returns
`{ char: null, valid: false, rawSequence }` and never throws.

**Validates: Requirements 3.3, 3.4**

### Property 4: Codec determinism

*For any* input and any codec function, two invocations with identical inputs return identical
outputs.

**Validates: Requirements 7.1, 7.2**

### Property 5: Simulator determinism given a seed

*For any* phrase, preset, and seed, two `simulate` runs produce identical event streams and ground
truth.

**Validates: Requirements 8.1, 8.3**

### Property 6: Clamping bounds always hold

*For any* phrase, preset, seed, and mode, every emitted event has `duration >= 20` and every gap
between consecutive events is `>= 20`.

**Validates: Requirements 10.1, 10.2, 10.3**

### Property 7: Emitted events satisfy the schema and timestamp accumulation

*For any* simulate result, every event matches `{ timestamp, duration, inputId }` with a valid
`inputId`, and timestamps are non-decreasing with each event's timestamp equal to the prior event's
end plus the intervening gap.

**Validates: Requirements 12.1, 12.2, 12.3**

### Property 8: Healthy preset equals clean timing exactly

*For any* phrase, simulating with the `healthy` preset (in single-channel mode) produces event
durations and gaps equal to the ideal timing sequence scaled by the unit.

**Validates: Requirements 11.2**

### Property 9: Two-key slip=0 preserves symbol identity

*For any* phrase simulated in two-key mode with slip probability 0, every event's `inputId`
(`key-dot`/`key-dash`) matches the ground-truth symbol it was generated from.

**Validates: Requirements 13.2, 13.4, 14.1, 14.2**

## Error Handling

- **Unsupported input characters** (encoding): collected into `EncodeReport.skipped`; never throws.
- **Unknown Morse sequences** (decoding): return the typed sentinel; `morseToText` renders each unknown
  letter as `UNKNOWN_CHAR` in `DecodeReport.text` and records its sentinel in
  `DecodeReport.invalid`. It never throws and never omits an unrecognized letter.
- **Malformed Morse strings** (extra/irregular spacing): `morseToText` tolerates arbitrary
  whitespace by normalizing separators before trie traversal; it returns a string result rather
  than throwing.
- **Simulator parameter bounds**: parameters outside documented ranges are clamped or rejected at
  the preset boundary; the built-in presets are always in range. Negative or zero timings cannot be
  emitted because of the composition-stage clamp (Requirement 10).
- **End of input**: the classifier treats end-of-sequence as a terminal letter/word boundary so the
  final letter commits (Requirement 5.7).

## Risks / downstream notes

Each risk is followed by what happened.

- **Phase 7 spasm cutoff vs. severe drift.** Under `severe` (fatigue +25%, jitter σ = 0.38) a
  genuine dash can reach approximately `3 × 1.25 × 1.4 ≈ 5.25u`, which exceeds the planned Phase 7
  spasm-outlier cutoff of `4.5û`. Preset parameters here are documented with this in mind, and
  Phase 7 MUST tune its spasm cutoff (or make it relative to the dash estimate) and verify it
  against these presets so real dashes are not discarded as spasms.
  **Resolved:** `SPASM_OUTLIER_UNITS = 6` in `src/core/normalizer/normalizer.ts`. A press over 6u is
  still decoded as a dash but never trains the EWMA, and a test checks that no genuine
  severe-preset dash crosses the cutoff.
- **No silence/flush event.** The Phase 3 event stream has no explicit "silence" event, so without
  a following press the final letter/word would never commit. The classifier therefore treats
  end-of-input as a final boundary. For live use, Phase 3 will add an explicit time-advance input;
  this spec's classifier only needs the end-of-input rule.
  **Resolved:** `createGapTracker` (`src/core/input/gap-tracker.ts`) takes `advance(now)` from the
  Talk screen and commits letters at 3u and words at 7u. The evaluation harness still relies on the
  end-of-input rule.
- **Overlay rendering out of scope.** `overlay.ts` returns pure data only. Rendering the timeline
  overlay is a dependency on the Phase 4 debug panel and is not implemented in this spec.
  **Not done:** no screen draws the overlay. The `?debug` panel shows raw events and discard
  reasons, not the clean-versus-perturbed timeline. `overlay.ts` and its tests remain as a data
  function only.
- **Accuracy figures.** No accuracy percentage (e.g. a "~98%" claim) is asserted anywhere; two-key
  accuracy and mode comparisons are measured in Phase 9.
  **Resolved:** `npm run eval:accuracy` writes `docs/accuracy-table.md`. For impaired profiles the
  numbers are far below 98%, and all of it is synthetic input.

## Implementation notes (as built)

Differences from the interfaces above, decided while implementing. The code is authoritative.

- **Symbol type:** the code uses `MorseSymbol` (shared with `src/core/input`). A type named
  `Symbol` would shadow the global and is rejected by the linter.
- **One event type:** the simulator emits the input layer's `InputEvent` and `InputId` rather than
  its own copies, so simulated and physical events are the same type, not just the same shape.
- **`SimResult` additions:** `sources` (ground-truth index for each event, repeated for doubled
  taps, absent for missed ones) and `unitMs` (the simulated user's true unit).
- **File names** are kebab-case (`char-table.ts`, `text-codec.ts`), matching the rest of the
  repo. Tests are grouped as `codec.test.ts` and `sim.test.ts`.
- **Extra codec helpers** for later stages: `intendedClassifications` (ground truth),
  `elementsFromEvents`, `classificationsToMorse`, `decodeTiming`, and the trie's `walk` and
  `childOf` (used by the beam decoder for valid-prefix pruning).
- **`BASELINE_UNIT_MS`** is the input layer's `POPULATION_DEFAULT_UNIT_MS` (150 ms), so there is one
  source of truth.
- **Missed taps** still let their time pass, so the gap before the next press grows by the missed
  press and its gap.
- **Draw order** per symbol is fixed (fatigue, jitter on duration then gap, tremor, spasm, clamp,
  missed/double, slip), so a seed always reproduces the same stream.

## Testing Strategy

Property-based testing applies here: the codec and simulator are pure functions over a large input
space (arbitrary supported-character strings, seeds, and presets) with clear universal properties
(round-trip, determinism, bounds, schema parity). fast-check 4 is the library; Vitest 5 runs with
`vitest --run` (never watch mode).

**Property tests** (minimum 100 iterations each, seed reported per Law 5) implement Properties 1–9.
Each test is tagged `Feature: morse-codec-foundation, Property {n}: {property text}`. Generators
draw from the supported character set, integer seeds, and the four presets.

**Unit tests** cover concrete examples and edge cases that complement the properties:

- `HI MOM` → `.... .. / -- --- --` (Requirement 2.4).
- Every punctuation mark encodes and decodes (Requirement 4.4).
- Consecutive identical letters and single-character input (Requirements 4.2, 4.3).
- Classifier threshold boundaries at exactly 2.0u and 5.0u (Requirements 5.2–5.5).
- `BASELINE_UNIT_MS` referenced by tests rather than a literal 150 (Requirement 5.6).
- Unsupported character produces a `skipped` entry (Requirement 2.5).
- Unknown Morse sequence returns the sentinel (Requirement 3.3).
- Each impairment model toggled on alone changes output in the expected direction; toggled off is
  a no-op (Requirement 9.6).
- `healthy` preset no-op and two-key slip=0 identity (unit-level sanity alongside Properties 8, 9).

Tests are colocated as `*.test.ts`. `tsconfig.core.json` excludes test files; `tsconfig.json`
type-checks them.
