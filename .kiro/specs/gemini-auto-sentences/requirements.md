# Requirements — Gemini Auto-Sentences & Key Configuration

## Overview

Optional AI phrase reconstruction for `Transmit` (`Auto sentences`) paired with custom desktop/switch binding (`Configure keys`), governed strictly by **Law 1** (raw timing never reaches the LLM) and **Law 7** (explicit user opt-in and visibility).

## Requirements

### Requirement 1: Law 1 Prediction Payload Isolation
1. **THE SYSTEM SHALL** represent prediction requests solely through `PredictionInput` (`{ utterance: string, turns: ConversationTurn[] }`) in `src/core/predict/contract.ts`.
2. **WHEN** preparing a prediction payload (`buildPredictionInput`), **THE SYSTEM SHALL** copy only `role` (`'sender' | 'partner'`) and sanitized `text` from at most `MAX_PREDICTION_TURNS` (6) recent turns, stripping control characters and `0xfffd` markers, capped at `MAX_UTTERANCE_CHARS` (160) and `MAX_TURN_CHARS` (200).
3. **IF** an incoming or outgoing payload contains extra fields (`timestamp`, `duration`, `gap`, `unit`, confidence scores, or unverified keys), **THE SYSTEM SHALL** throw `Law1Violation` from `assertPredictionInput` rather than stripping or ignoring unknown fields.
4. **THE SYSTEM SHALL NOT** allow `src/core/predict/`, `src/adapters/llm/`, or `functions/` to import from `input`, `normalizer`, `simulator`, `decoder`, `session`, or timing code (enforced structurally by `src/core/predict/law1-structure.test.ts`).

### Requirement 2: Prompt Construction for Spaced & Joined Morse Letters
1. **WHEN** building a Gemini request in `buildGeminiRequest` (`src/core/predict/prompt.ts`), **THE SYSTEM SHALL** invoke `assertPredictionInput` as the single choke point before serializing any prompt.
2. **WHEN** `input.utterance` contains spaces between pauses (e.g. `"I LE G PA N"`), **THE SYSTEM SHALL** include both `Decoded text` and `Joined letters (ignoring pauses)` in the user message so split or run-on letter taps reconstruct into complete English sentences.
3. **THE SYSTEM SHALL** request JSON-schema-constrained output (`suggestions: string[]`, 1 to `MAX_SUGGESTIONS = 3`) with `thinkingLevel: 'minimal'`.

### Requirement 3: Opt-In Auto Sentences & Explicit Toggle
1. **THE SYSTEM SHALL** default `prefs.predictionEnabled` to `false` (`Auto sentences: Off`) so no utterance is sent externally without explicit user activation.
2. **WHEN** the user toggles `[data-action="toggle-auto-sentences"]` in `src/ui/views/transmit.ts`, **THE SYSTEM SHALL** dispatch `prefs/set` and reflect `aria-pressed` and label state (`Auto sentences: On` / `Auto sentences: Off`) consistently across tabs.

### Requirement 4: Stateless Multi-Model Relay & Failover
1. **THE SYSTEM SHALL** expose stateless relays at `api/predict.mjs` (Vercel, built from `functions/vercel/predict.ts` via `npm run build:api`) and `functions/api/predict.ts` (Cloudflare Pages) without persisting request text or exposing `GEMINI_API_KEY` to the browser.
2. **WHEN** `GEMINI_MODEL` is unset, **THE SYSTEM SHALL** try `DEFAULT_GEMINI_MODEL` (`gemini-3-flash-preview`) followed sequentially by `FALLBACK_GEMINI_MODELS` (`gemini-3.1-flash-lite`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`), bounding each model attempt to `6500 ms` and the total relay call to `18000 ms`.
3. **WHEN** an upstream call returns HTTP `429` or non-OK status, **THE SYSTEM SHALL** continue down the fallback list while budget remains and return `429` (with `retry-after: 30`) or `502` only after candidates are exhausted.

### Requirement 5: Custom Key & Single-Switch Configuration
1. **WHEN** the user activates `Configure` (`[data-action="configure-keys"]`), **THE SYSTEM SHALL** open the accessible key-configuration modal (`src/ui/components/key-config.ts`) to rebind `Dit` and `Dah` keys or single-switch bindings.
