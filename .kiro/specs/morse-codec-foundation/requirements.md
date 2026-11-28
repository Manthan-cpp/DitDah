# Requirements Document

## Introduction

This spec covers project **Phase 5 (baseline fixed-timing Morse codec)** and **Phase 6 (synthetic
impairment simulator)** of DitDah, grouped together because the simulator consumes the codec's
ideal-timing output. Both live entirely in the pure algorithmic core (`src/core/codec/` and
`src/core/sim/`) and MUST obey Law 2 (no DOM, browser globals, `Date`, `performance`, timers, or
network) and Law 5 (seeded randomness only — no `Math.random()`).

The codec is the ground-truth, entirely algorithmic reference implementation (no AI, no adaptive
timing). The simulator perturbs the codec's clean ITU timing to synthesize motor-impaired tapping,
producing a reproducible dataset for later phases. This spec creates planning artifacts only; it
does not implement code.

## Glossary

- **Codec**: The pure module providing text↔Morse conversion, timing encoding, and fixed-timing
  classification. Lives in `src/core/codec/`.
- **Simulator**: The pure module that perturbs clean timing to model impaired input. Lives in
  `src/core/sim/`.
- **Text_Encoder**: The `textToMorse(text)` function converting normalized text to a Morse string.
- **Text_Decoder**: The `morseToText(morse)` function converting a Morse string to text via a trie.
- **Timing_Encoder**: The function converting text to an ideal ITU `(duration, gap)` timing
  sequence.
- **Timing_Classifier**: The fixed-timing stage converting `(duration, gap)` pairs plus a fixed
  unit into `{ symbol, boundary }` records, independent of symbol lookup.
- **Trie**: The explicit binary prefix tree used for decoding (dot = left branch, dash = right
  branch).
- **Unit (u)**: The ITU-R M.1677-1 timing unit. `BASELINE_UNIT_MS` is the exported baseline
  constant, population default 150 ms.
- **Normalize**: Uppercasing text, collapsing runs of whitespace to a single space, and trimming
  both ends.
- **Decode_Result**: The typed result of decoding one symbol sequence:
  `{ char: string, valid: true, rawSequence: string }` on success or
  `{ char: null, valid: false, rawSequence: string }` for an unknown sequence.
- **Event**: The canonical Phase 3 input event `{ timestamp: number, duration: number, inputId:
  string }`.
- **PRNG**: A deterministic seeded pseudo-random generator (e.g. Mulberry32) passed explicitly.
- **Preset**: A named, versioned numeric parameter vector for the simulator: `healthy`, `mild`,
  `moderate`, `severe`.
- **Ground_Truth**: The intended symbols and boundaries emitted alongside simulator output so
  evaluation can compare perturbed input to intent.

## Requirements

### Requirement 1: Canonical character set and immutable mapping table

**User Story:** As a developer building later phases, I want a single canonical Morse mapping, so
that every downstream stage references one source of truth for the supported symbol set.

#### Acceptance Criteria

1. THE Codec SHALL support the uppercase Latin letters `A` through `Z` and the digits `0` through
   `9`.
2. THE Codec SHALL support the ITU-R M.1677-1 punctuation marks `.` `,` `:` `?` `'` `-` `/` `(`
   `)` `"` `=` `+` `@`.
3. THE Codec SHALL support exactly one documented non-ITU conversational extension: `!` mapped to
   `-.-.--`.
4. THE Codec SHALL exclude the ITU multiplication sign, because the sign's code is identical to the
   code for `X`.
5. THE Codec SHALL exclude all prosigns from the baseline mapping.
6. THE Codec SHALL store the character-to-Morse mapping in a single immutable data table that
   serves as the source of truth for both encoding and decoding.
7. THE Codec SHALL perform symbol lookup through the immutable table or a structure derived from
   the table, without regex matching or switch-statement chains.

### Requirement 2: Text-to-Morse encoding

**User Story:** As a developer, I want to convert text to a canonical Morse string, so that clean
Morse output is produced consistently.

#### Acceptance Criteria

1. WHEN the Text_Encoder receives input text, THE Text_Encoder SHALL normalize the text by
   uppercasing, collapsing each run of whitespace to a single space, and trimming both ends before
   encoding.
2. WHEN the Text_Encoder encodes normalized text, THE Text_Encoder SHALL separate the symbols of
   adjacent letters with a single space character.
3. WHEN the Text_Encoder encodes normalized text, THE Text_Encoder SHALL separate adjacent words
   with a space-slash-space sequence (` / `).
4. WHEN the Text_Encoder receives the text `HI MOM`, THE Text_Encoder SHALL produce the string
   `.... .. / -- --- --`.
5. IF the normalized input text contains a character absent from the mapping table, THEN THE
   Text_Encoder SHALL skip that character and record the skipped character in a returned report
   rather than throwing or silently discarding without record.

### Requirement 3: Morse-to-text decoding via trie

**User Story:** As a developer, I want to decode a Morse string back to text using a trie, so that
decoding is O(k) in symbol length and extensible.

#### Acceptance Criteria

1. THE Text_Decoder SHALL decode each letter's symbol sequence by traversing an explicit binary
   trie where a dot selects the left branch and a dash selects the right branch.
2. WHEN the Text_Decoder decodes a symbol sequence present in the trie, THE Text_Decoder SHALL
   return a Decode_Result with the matched character and `valid` set to true.
3. IF the Text_Decoder decodes a symbol sequence absent from the trie, THEN THE Text_Decoder SHALL
   return the sentinel Decode_Result `{ char: null, valid: false, rawSequence }`.
4. IF the Text_Decoder receives a malformed Morse string, THEN THE Text_Decoder SHALL return a
   typed `DecodeReport` without throwing an exception and without silently dropping the unrecognized
   portion.
5. WHEN the Text_Decoder decodes a well-formed Morse string, THE Text_Decoder SHALL interpret a
   single space as a letter boundary and a space-slash-space sequence as a word boundary.

### Requirement 4: Round-trip losslessness

**User Story:** As a developer, I want encoding then decoding to be lossless, so that the baseline
codec is provably correct before later phases improve on it.

#### Acceptance Criteria

1. WHERE the input string contains only supported characters, THE Codec SHALL ensure that
   decoding the result of encoding equals the normalized input string
   (`morseToText(textToMorse(s).morse).text` equals `normalize(s)`).
2. THE Codec SHALL preserve round-trip equality for input containing consecutive identical letters.
3. THE Codec SHALL preserve round-trip equality for a single-character input.
4. THE Codec SHALL preserve round-trip equality for input containing every supported punctuation
   mark at least once.

### Requirement 5: Fixed-timing classifier stage

**User Story:** As a developer, I want timing classification isolated from symbol lookup, so that
Phase 7 can replace only the classifier with an adaptive version.

#### Acceptance Criteria

1. THE Timing_Classifier SHALL accept a sequence of press durations and inter-press gaps together
   with a single fixed unit length and produce, for each element, a record of the form
   `{ symbol: '.' | '-', boundary: 'intra' | 'letter' | 'word' }`.
2. WHEN the Timing_Classifier classifies a press duration below `2.0` units, THE Timing_Classifier
   SHALL classify the press as a dot, and otherwise SHALL classify the press as a dash.
3. WHEN the Timing_Classifier classifies a gap below `2.0` units, THE Timing_Classifier SHALL
   classify the gap as an intra-letter boundary.
4. WHEN the Timing_Classifier classifies a gap at or above `2.0` units and below `5.0` units, THE
   Timing_Classifier SHALL classify the gap as a letter boundary.
5. WHEN the Timing_Classifier classifies a gap at or above `5.0` units, THE Timing_Classifier SHALL
   classify the gap as a word boundary.
6. THE Codec SHALL export the baseline unit length as a named constant `BASELINE_UNIT_MS` with a
   population default value of 150 milliseconds.
7. WHEN the Timing_Classifier reaches the end of the input sequence, THE Timing_Classifier SHALL
   treat the end of input as a final letter or word boundary so the trailing letter commits.
8. THE Timing_Classifier SHALL be implemented separately from trie traversal so that the
   classification stage can be substituted without modifying symbol lookup.

### Requirement 6: Ideal timing-sequence encoding

**User Story:** As a developer, I want text converted to an ideal ITU timing sequence, so that the
simulator has a clean baseline to perturb.

#### Acceptance Criteria

1. WHEN the Timing_Encoder encodes text, THE Timing_Encoder SHALL emit a dot as a press of 1 unit
   and a dash as a press of 3 units.
2. WHEN the Timing_Encoder encodes text, THE Timing_Encoder SHALL emit an intra-letter gap of 1
   unit, a letter gap of 3 units, and a word gap of 7 units.
3. THE Timing_Encoder SHALL produce a timing sequence whose classification by the Timing_Classifier
   reproduces the original intended symbols and boundaries.

### Requirement 7: Purity and determinism of the codec

**User Story:** As a developer, I want the codec to be pure and deterministic, so that the
evaluation harness produces reproducible results across many iterations.

#### Acceptance Criteria

1. THE Codec SHALL expose encoding, decoding, timing encoding, and classification as pure functions
   with no module-level mutable state.
2. WHEN any codec function receives identical inputs, THE Codec SHALL return identical outputs on
   every invocation.
3. THE Codec SHALL avoid all DOM access, browser globals, `Date`, `performance`, timers, and
   network access.

### Requirement 8: Seeded, replayable simulator randomness

**User Story:** As a researcher, I want simulator runs to be fully replayable, so that any failing
evaluation case can be reproduced exactly.

#### Acceptance Criteria

1. THE Simulator SHALL accept an explicit seeded PRNG for every stochastic operation.
2. THE Simulator SHALL avoid unseeded random number generation.
3. WHEN the Simulator runs with identical phrase, preset, and seed, THE Simulator SHALL produce an
   identical output event stream.

### Requirement 9: Composable impairment models

**User Story:** As a researcher, I want independently toggleable impairment models, so that each
effect can be tuned and studied in isolation.

#### Acceptance Criteria

1. THE Simulator SHALL provide a Gaussian timing jitter model using a Box-Muller normal draw with
   standard deviation expressed as a fraction of the unit in the range `0.10` to `0.40`, applied to
   both press durations and gaps.
2. THE Simulator SHALL provide a fatigue drift model applying a monotonic multiplier
   `f(i) = 1 + deltaMax * (i / N)` across symbol index `i` of message length `N`, where `deltaMax`
   is at most `0.25`.
3. THE Simulator SHALL provide a tremor model superimposing a sinusoidal oscillation
   `A * sin(2 * pi * f * t + phi)` on press duration with frequency `f` in the range `4` to `8`
   hertz.
4. THE Simulator SHALL provide a spasm model that, per symbol, performs an independent Bernoulli
   trial with probability `p` and, on success, overrides the press duration with a sampled value in
   the range `300` to `800` milliseconds.
5. THE Simulator SHALL provide a missed/double-tap model that, per symbol, performs an independent
   Bernoulli trial to either delete the symbol or duplicate it with an injected micro-gap.
6. THE Simulator SHALL allow each impairment model to be enabled or disabled independently of the
   others.

### Requirement 10: Physical bounds clamping

**User Story:** As a researcher, I want all emitted timings to be physically plausible, so that no
downstream stage receives impossible values.

#### Acceptance Criteria

1. WHEN the Simulator composes all active impairment models, THE Simulator SHALL clamp every
   emitted press duration to at least 20 milliseconds.
2. WHEN the Simulator composes all active impairment models, THE Simulator SHALL clamp every
   emitted gap to at least 20 milliseconds.
3. THE Simulator SHALL apply clamping at the composition stage after all active models have been
   applied.

### Requirement 11: Named versioned presets

**User Story:** As a researcher, I want fixed named presets, so that any run against a preset is
reproducible by anyone reading the spec.

#### Acceptance Criteria

1. THE Simulator SHALL define the presets `healthy`, `mild`, `moderate`, and `severe`, each with an
   exact numeric parameter vector for every impairment model.
2. THE Simulator SHALL define the `healthy` preset so that applying the preset produces no
   perturbation of the clean timing sequence.
3. THE Simulator SHALL attach a version identifier to the preset set so preset changes are
   detectable.

### Requirement 12: Event-shape output and schema parity

**User Story:** As a developer, I want simulator output to match the canonical Phase 3 event shape,
so that downstream stages cannot distinguish simulated input from physical input.

#### Acceptance Criteria

1. WHEN the Simulator emits output, THE Simulator SHALL emit a sequence of events of the form
   `{ timestamp: number, duration: number, inputId: string }`.
2. WHEN the Simulator emits consecutive events, THE Simulator SHALL assign timestamps accumulated
   sequentially so that each event's timestamp equals the previous event's end plus the
   intervening gap.
3. THE Simulator SHALL define the gap between consecutive events as
   `next.timestamp - (prev.timestamp + prev.duration)`.

### Requirement 13: Dual emission modes with wrong-key slip

**User Story:** As an evaluator, I want both single-channel and 2-key emission modes, so that
Phase 9 can measure the 2-key mode used in the demo as well as the full-timing mode.

#### Acceptance Criteria

1. WHERE the single-channel mode is selected, THE Simulator SHALL emit every event with `inputId`
   equal to `sim-impairment` so downstream classification derives both duration and gaps from
   timing.
2. WHERE the 2-key mode is selected, THE Simulator SHALL emit each symbol event with `inputId`
   equal to `key-dot` for an intended dot and `key-dash` for an intended dash.
3. WHERE the 2-key mode is selected, THE Simulator SHALL provide a configurable wrong-key slip
   model performing a per-symbol Bernoulli trial with a configurable probability that emits the
   `inputId` of the opposite key.
4. WHERE the 2-key mode is selected AND the wrong-key slip probability is zero, THE Simulator SHALL
   emit an `inputId` whose intended symbol identity matches the Ground_Truth symbol for every
   event.

### Requirement 14: Ground-truth output

**User Story:** As an evaluator, I want intended symbols and boundaries emitted alongside the
events, so that evaluation can compare perturbed input against intent.

#### Acceptance Criteria

1. WHEN the Simulator emits an event stream, THE Simulator SHALL also emit the Ground_Truth
   intended symbols and boundaries corresponding to the clean source sequence.
2. THE Simulator SHALL align each Ground_Truth entry with the clean source symbol it describes so
   evaluation can map perturbed events back to intent.

### Requirement 15: Overlay-ready debug data

**User Story:** As a developer preparing the Phase 4 debug panel, I want a pure data function
producing overlay-ready series, so that a timeline overlay of clean versus perturbed timing can be
rendered later without placing rendering logic in the core.

#### Acceptance Criteria

1. THE Simulator SHALL provide a pure function that returns overlay-ready data series describing the
   clean timing sequence and the perturbed timing sequence on a shared timeline.
2. THE Simulator SHALL exclude all rendering and DOM logic from the overlay data function, leaving
   rendering as a documented dependency on the Phase 4 debug panel.
