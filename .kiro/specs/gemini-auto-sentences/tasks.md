# Tasks — Gemini Auto-Sentences & Key Configuration

- [x] 1. Strict Law 1 prediction contract and guard (`src/core/predict/contract.ts`)
  - Implemented `buildPredictionInput`, `cleanPredictionText`, `assertPredictionInput`, and `Law1Violation`.
  - Verified with `src/core/predict/law1-structure.test.ts` (18/18 tests passing).

- [x] 2. Multi-model Gemini prompt & structured JSON parser (`src/core/predict/prompt.ts`, `src/core/predict/parse.ts`)
  - Added `DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview'` and `FALLBACK_GEMINI_MODELS`.
  - Included `Joined letters (ignoring pauses)` alongside `Decoded text` in `userMessage()`.
  - Set `thinkingConfig: { thinkingLevel: 'minimal' }` and `maxOutputTokens: 1000`.

- [x] 3. Stateless relay handler, rate limiter, and Vercel bundle (`functions/lib/predict-handler.ts`, `functions/vercel/predict.ts`, `api/predict.mjs`)
  - Implemented `6500 ms` per-model timeout, `18000 ms` outer budget, and `429` / `5xx` failover.
  - Bundled `api/predict.mjs` via `scripts/build-api.mjs` (`npm run build:api`).
  - Verified with `functions/relay.test.ts` (10/10 tests passing).

- [x] 4. Transmit Auto-Sentences toggle and key configuration modal (`src/ui/views/transmit.ts`, `src/ui/components/key-config.ts`)
  - Defaulted `predictionEnabled` to `false` (`Auto sentences: Off`) with `aria-pressed` synchronization.
  - Wired `Configure` modal to bind custom desktop keys and switches without modifying Law 4 `inputId`.
