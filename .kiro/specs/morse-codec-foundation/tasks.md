# Implementation Plan: Morse Codec Foundation

## Overview

Implementation of the baseline fixed-timing Morse codec (Phase 5) and the synthetic impairment
simulator (Phase 6). All code is pure TypeScript under `src/core/codec/` and `src/core/sim/`
(Law 2: no DOM, browser globals, `Date`, `performance`, timers, network; Law 5: seeded randomness
only). Tests are colocated `*.test.ts` using Vitest (`vitest --run`) and fast-check for property
tests. Each property test runs a minimum of 100 iterations, reports its seed, and is tagged
`Feature: morse-codec-foundation, Property {n}: {property text}`.

Tasks are grouped into two top-level sections matching the project phases. All test tasks are
required: plan.md's Phase 5 and Phase 6 stop conditions depend on them passing.

Execution gate: no task here starts before Phase 5 (codec, tasks 1–5) or Phase 6 (simulator,
tasks 6 onward) of plan.md.

## Tasks

### Phase 5 — Baseline codec

- [x] 1. Codec types and immutable ITU mapping table
  - [x] 1.1 Create codec types and the character table
    - Create `src/core/codec/types.ts` with `MorseSymbol` (re-used from `src/core/input`), `Boundary`, `DecodeResult`, `Classification`,
      `TimingElement`, `EncodeReport`.
    - Create `src/core/codec/char-table.ts` as a single frozen table: `A`–`Z`, `0`–`9`, the 13 ITU
      punctuation marks, and the one extension `!` → `-.-.--`; exclude the multiplication sign and
      all prosigns.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x] 1.2 Write unit test for the character table
    - Assert the table contains exactly the required characters and omits the multiplication sign
      and prosigns.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 2. Decoding trie
  - [x] 2.1 Build the decoding trie from the table
    - Create `src/core/codec/trie.ts` building a binary trie from `MORSE_TABLE` (dot = left, dash =
      right) at module load as a pure derivation; expose `decodeLetter(sequence)` returning a
      `DecodeResult`, with the sentinel `{ char: null, valid: false, rawSequence }` for unknown
      sequences and no throwing.
    - _Requirements: 1.7, 3.1, 3.2, 3.3, 3.4_

  - [x] 2.2 Write property test for unknown-sequence sentinel
    - **Property 3: Unknown sequences yield the sentinel**
    - **Validates: Requirements 3.3, 3.4**

- [x] 3. Text normalization and text↔Morse conversion
  - [x] 3.1 Implement normalize, textToMorse, and morseToText
    - Create `src/core/codec/text-codec.ts` with `normalize` (uppercase, collapse whitespace runs to
      one space, trim), `textToMorse` returning an `EncodeReport` (`.`/`-`, one space between
      letters, ` / ` between words; unsupported chars collected into `skipped`), and
      `morseToText` returning a `DecodeReport` (unknown letters rendered as `UNKNOWN_CHAR` in
      `text` and listed in `invalid`), built from `decodeLetter` (single space = letter boundary, ` / ` = word boundary).
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.4, 3.5_

  - [x] 3.2 Write property test for encode/decode round-trip
    - **Property 1: Encode/decode round-trip**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4**

  - [x] 3.3 Write unit tests for encoding examples and edge cases
    - `HI MOM` → `.... .. / -- --- --`; consecutive identical letters; single character; every
      punctuation mark at least once; unsupported character recorded in `skipped`.
    - _Requirements: 2.4, 2.5, 4.2, 4.3, 4.4_

- [x] 4. Timing encoder and fixed-timing classifier
  - [x] 4.1 Implement encodeTiming and classifyTiming
    - Create `src/core/codec/timing.ts` exporting `BASELINE_UNIT_MS = 150` and threshold constants;
      `encodeTiming` producing ideal ITU timing (dot 1u, dash 3u, intra 1u, letter 3u, word 7u);
      and `classifyTiming` applying the fixed thresholds (press <2.0u dot else dash; gap <2.0u
      intra, <5.0u letter, else word) with end-of-input treated as a terminal boundary. Keep the
      classifier separate from trie traversal.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 6.1, 6.2, 6.3_

  - [x] 4.2 Write property test for timing encode-then-classify
    - **Property 2: Timing encode then classify recovers intent**
    - **Validates: Requirements 5.1, 5.7, 6.1, 6.2, 6.3**

  - [x] 4.3 Write unit tests for classifier thresholds
    - Boundary cases at exactly 2.0u and 5.0u; assert `BASELINE_UNIT_MS` is referenced rather than
      a literal 150.
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6_

- [x] 5. Codec purity and determinism
  - [x] 5.1 Write property test for codec determinism
    - **Property 4: Codec determinism**
    - **Validates: Requirements 7.1, 7.2**

  - [x] 5.2 Verify codec purity and run the suite
    - Confirm no module-level mutable state and no DOM/browser/`Date`/`performance`/timer/network
      usage in `src/core/codec/`. Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 7.1, 7.2, 7.3_

### Phase 6 — Synthetic impairment simulator

- [x] 6. Seeded PRNG and simulator types
  - [x] 6.1 Implement PRNG and simulator types
    - Create `src/core/sim/types.ts` (`EmissionMode`, `InputId`, `Event`, `GroundTruthEntry`,
      `SimResult`, model param interfaces, `Preset`, `SimOptions`).
    - Create `src/core/sim/prng.ts` with `mulberry32(seed)` and `gaussian(rng)` (Box-Muller); all
      randomness flows through an explicitly passed PRNG.
    - _Requirements: 8.1, 8.2, 12.1_

  - [x] 6.2 Write unit test for PRNG determinism
    - Same seed yields the same sequence; `gaussian` is reproducible.
    - _Requirements: 8.1, 8.2_

- [x] 7. Impairment models
  - [x] 7.1 Implement the five impairment models
    - Create `src/core/sim/models.ts` with independently toggleable pure functions: Gaussian jitter
      (Box-Muller, σ fraction of u in [0.10, 0.40], on durations and gaps); fatigue drift
      `f(i)=1+deltaMax*(i/N)`, `deltaMax ≤ 0.25`; tremor `A*sin(2π f t + φ)`, `f` in [4,8] Hz on
      press duration; spasm Bernoulli `p` overriding duration to [300,800] ms; missed/double taps
      (Bernoulli delete or duplicate with micro-gap).
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x] 7.2 Write unit tests for each impairment model
    - Each model enabled changes output in the expected direction; each model disabled is a no-op.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

- [x] 8. Versioned presets
  - [x] 8.1 Define the preset parameter vectors
    - Create `src/core/sim/presets.ts` with `healthy`, `mild`, `moderate`, `severe` parameter
      vectors from the design table and `PRESET_VERSION = 1`; `healthy` produces zero perturbation.
    - _Requirements: 11.1, 11.2, 11.3_

  - [x] 8.2 Write unit test for presets
    - Assert all four presets exist with in-range values and carry `PRESET_VERSION`.
    - _Requirements: 11.1, 11.3_

- [x] 9. Simulator composition and event emission
  - [x] 9.1 Implement simulate(phrase, options)
    - Create `src/core/sim/simulator.ts`: encode clean timing via the codec's `encodeTiming`, apply
      enabled models through the seeded PRNG, clamp all durations and gaps to ≥ 20 ms at the
      composition stage, accumulate timestamps sequentially
      (`next.timestamp = prev.timestamp + prev.duration + gap`), emit events in both modes
      (single-channel `sim-impairment`; two-key `key-dot`/`key-dash` with configurable wrong-key
      slip), and emit aligned ground truth.
    - _Requirements: 8.3, 10.1, 10.2, 10.3, 12.1, 12.2, 12.3, 13.1, 13.2, 13.3, 13.4, 14.1, 14.2_

  - [x] 9.2 Write property test for simulator determinism
    - **Property 5: Simulator determinism given a seed**
    - **Validates: Requirements 8.1, 8.3**

  - [x] 9.3 Write property test for clamping bounds
    - **Property 6: Clamping bounds always hold**
    - **Validates: Requirements 10.1, 10.2, 10.3**

  - [x] 9.4 Write property test for event schema and timestamp accumulation
    - **Property 7: Emitted events satisfy the schema and timestamp accumulation**
    - **Validates: Requirements 12.1, 12.2, 12.3**

  - [x] 9.5 Write property test for the healthy preset
    - **Property 8: Healthy preset equals clean timing exactly**
    - **Validates: Requirements 11.2**

  - [x] 9.6 Write property test for two-key slip=0 identity
    - **Property 9: Two-key slip=0 preserves symbol identity**
    - **Validates: Requirements 13.2, 13.4, 14.1, 14.2**

  - [x] 9.7 Write unit tests for emission-mode details
    - Single-channel emits `sim-impairment`; two-key slip>0 can emit the opposite key.
    - _Requirements: 13.1, 13.3_

- [x] 10. Overlay-ready debug data function
  - [x] 10.1 Implement overlaySeries(phrase, options)
    - Create `src/core/sim/overlay.ts` with a pure `overlaySeries` returning aligned clean and
      perturbed series on a shared timeline, with no rendering or DOM logic (rendering is a
      documented dependency on the Phase 4 debug panel).
    - _Requirements: 15.1, 15.2_

  - [x] 10.2 Write unit test for overlay data
    - Assert both series are returned and aligned and that the function contains no DOM usage.
    - _Requirements: 15.1, 15.2_

- [x] 11. Final checkpoint — simulator purity and full suite
  - Confirm `src/core/sim/` is pure and seeded (no unseeded randomness, no browser globals).
    Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 7.3, 8.2_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP.
- Each task references specific requirements for traceability.
- Checkpoints ensure incremental validation.
- Property tests validate the universal correctness properties from the design document.
- Unit tests validate specific examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3", "4.1"] },
    { "id": 4, "tasks": ["4.2", "4.3", "5.1"] },
    { "id": 5, "tasks": ["5.2"] },
    { "id": 6, "tasks": ["6.1"] },
    { "id": 7, "tasks": ["6.2", "7.1", "8.1"] },
    { "id": 8, "tasks": ["7.2", "8.2", "9.1"] },
    { "id": 9, "tasks": ["9.2", "9.3", "9.4", "9.5", "9.6", "9.7", "10.1"] },
    { "id": 10, "tasks": ["10.2"] },
    { "id": 11, "tasks": ["11"] }
  ]
}
```
