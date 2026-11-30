---
inclusion: fileMatch
fileMatchPattern: ["src/core/**", "src/adapters/llm/**"]
---

# DSP & Codec Conventions

**This file is a load-bearing constraint, not a style guide.** Violating it is an architecture
bug, not a taste disagreement. If a task seems to require breaking a rule here, stop and ask.

## 1. Timing is algorithmic. It never goes to an LLM.

Timing classification (dot/dash, gap type) and sequence decoding are statistical/algorithmic:
adaptive thresholds, soft confidence bands, and beam search over a character language model.
They are never delegated to an LLM, because LLMs reason over tokens and language structure,
not raw millisecond timing signals.

In `src/adapters/llm/**` this means (Law 1): no `timestamp`, `duration`, gap, unit estimate û,
press count timings, or any array of numbers derived from them may appear in a prompt, request
body, header, or log sent to the provider. Only decoded text and conversation turns. The
guard is `assertPredictionInput` in `src/core/predict/contract.ts`, backed by a structural
import test and tests that capture real requests (see `structure.md`).

## 2. ITU-R M.1677-1 timing-unit model

| Element | Length |
|---|---|
| Dot | 1 unit (u) |
| Dash | 3 u |
| Gap between symbols inside a letter (intra) | 1 u |
| Gap between letters | 3 u |
| Gap between words | 7 u |

Fixed-timing baseline thresholds (Phase 5, midpoints): press `< 2.0u` → dot, otherwise dash;
gap `< 2.0u` → intra, `< 5.0u` → letter, otherwise word. The baseline unit length is a named,
exported constant, never a magic number in code or tests.

## 3. Event and channel rules

- Input event: `{ timestamp: number, duration: number, inputId: string }`. `timestamp` is
  monotonic ms at press start (supplied by an adapter, Law 3); `duration` is ms, ≥ 1.
- Gap between consecutive events = `next.timestamp − (prev.timestamp + prev.duration)`.
- Law 4: `key-dot` / `key-dash` → symbol from `inputId` (p = 1.0); gaps adaptive.
  `key-single` / `sim-impairment` → symbol and gaps both classified from timing.
- Core reads no clock. "Silence" (end of letter/word with no next press) is signalled by an
  explicit time-advance input from an adapter: `createGapTracker(...).advance(now)` in
  `src/core/input/gap-tracker.ts` commits a letter at 3u and a word at 7u after release.

## 4. Character set (locked for the baseline codec)

- Letters `A–Z`, digits `0–9`.
- ITU-R M.1677-1 punctuation: `.` `,` `:` `?` `'` `-` `/` `(` `)` `"` `=` `+` `@`.
  The ITU multiplication sign is excluded (its code is identical to `X`).
- One documented conversational extension: `!` = `-.-.--` (not part of ITU-R M.1677-1).
- **No prosigns** in the baseline codec.
- The mapping lives in one immutable data table. No regex or switch chains for lookup.

## 5. Text and Morse string conventions

- Before encoding and before any round-trip comparison, text is normalized: uppercase, and runs
  of whitespace collapsed to a single space, trimmed at both ends.
- Morse string format: `.` and `-` for symbols, **one space between letters**, **` / `
  (space-slash-space) between words**. Example: `HI MOM` → `.... .. / -- --- --`.
- Decoding an unknown sequence returns a typed result such as
  `{ char: null, valid: false, rawSequence }`. Never throw on malformed live input and never
  silently drop it.

## 6. Purity and determinism

- No mutable module-level state. Same inputs → same outputs, every time. A cache built inside a
  factory closure is allowed only if it cannot change any output (the character LM memoizes its
  context lookup, and `warmUpDecoder` exists to fill it; a test compares it with the unmemoized
  lookup).
- Every stochastic function takes an explicit seeded PRNG (e.g. Mulberry32). No `Math.random()`.
- No `Date`, `performance`, timers, DOM, storage, or network inside `src/core/`.
- Simulated events use the exact Phase 3 event shape, so downstream code cannot tell simulated
  input from real input.

## 7. Adaptive normalizer guardrails (Phase 7)

- EWMA unit estimate û (α = 0.15) updates **only** on high-confidence or user-confirmed decodes, never on
  raw presses or detected spasm outliers. Clamp û to [50 ms, 600 ms]. Population default 150 ms.
- Ambiguous durations and gaps are passed on as ranked candidates with probabilities; they are
  never hard-collapsed before the beam decoder sees them.
- Output haptic unit (Phase 12) is separate from and slower than the input unit û. Never reuse û
  for vibration output.
- Spasm cutoff: a press longer than `SPASM_OUTLIER_UNITS = 6` units is still decoded as a dash but
  never trains û. The first plan was 4.5u. Genuine dashes in the `severe` preset reach about
  5.25u, so 4.5u would have thrown real dashes away; a test checks that none crosses 6u.
- The silence tracker (`createGapTracker`) takes the unit once, when Talk mounts. Nothing calls its
  `setUnitMs` while Talk is open, so a unit learned during a session reaches the silence deadlines
  the next time Talk opens (the decoder itself adapts live).
