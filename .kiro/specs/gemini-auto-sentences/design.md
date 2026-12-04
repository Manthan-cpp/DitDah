# Design — Gemini Auto-Sentences & Key Configuration

## Architecture & Data Flow

```text
Transmit UI (transmit.ts)
  └─ Auto sentences toggle (prefs.predictionEnabled, default false)
       └─ buildPredictionInput(utterance, turns)          [src/core/predict/contract.ts]
            └─ assertPredictionInput (Law 1 guard)        [rejects any timing/unit fields]
                 └─ buildGeminiRequest()                  [src/core/predict/prompt.ts]
                      └─ POST /api/predict                [api/predict.mjs / functions/api/predict.ts]
                           └─ handlePredict()             [functions/lib/predict-handler.ts]
                                ├─ RateLimiter (per-IP)   [functions/lib/rate-limit.ts]
                                ├─ Model cascade:
                                │   1. gemini-3-flash-preview
                                │   2. gemini-3.1-flash-lite
                                │   3. gemini-3.5-flash
                                │   4. gemini-3.5-flash-lite
                                └─ parseGeminiResponse()  [src/core/predict/parse.ts]
```

## Key Design Decisions

1. **Zero Timing Leakage (Law 1):** `src/core/predict/` compiles under `tsconfig.core.json` (`ES2022`, zero DOM) and is audited by `src/core/predict/law1-structure.test.ts` so timing modules (`normalizer`, `input`, `decoder`, `sim`) cannot be imported.
2. **Spaced + Joined Dual View:** Manual tapping often inserts accidental inter-letter pauses or merges words. Sending both `Decoded text` and `Joined letters (ignoring pauses)` in `userMessage()` lets Gemini reconstruct truncated fragments like `I L E A E G P A O` cleanly into `"I have a leg pain."`.
3. **Relay Bundle Generation:** Vercel serves Node/ESM functions directly from `api/`, so `scripts/build-api.mjs` (`npm run build:api`) bundles `functions/vercel/predict.ts` + shared `src/core/predict/` into standalone `api/predict.mjs`.
4. **Resilient Latency Budget:** `PER_MODEL_TIMEOUT_MS = 6500` prevents a stalled primary preview endpoint from exhausting `UPSTREAM_TIMEOUT_MS = 18000` before trying fallback models.
