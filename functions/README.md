# Phrase-prediction relay

`api/predict.ts` is a stateless Cloudflare Pages Function. The browser posts decoded text and the
last few conversation turns; the function calls Gemini with a key kept in the host environment and
returns one to three suggested phrases.

- **Law 1:** the body must be exactly `{ utterance, turns: [{ role, text }] }`. Anything else
  (timestamps, durations, gaps, the learned unit, extra fields) is rejected with 400 before Gemini
  is called. See `src/core/predict/contract.ts`.
- **No storage, no logging of text.** The only state is a per-isolate, in-memory rate limit
  (20 requests per minute per IP by default). That limit is best effort; add a Cloudflare
  rate-limiting rule for /api/predict for a hard cap.
- **Key:** set `GEMINI_API_KEY` as a Pages secret. Never commit it. `.env.example` lists the
  variables; for local runs copy it to `.dev.vars` (gitignored).

Run locally: `npm run build`, then `npx wrangler pages dev dist` with `.dev.vars` in place.
Without the function (plain `npm run dev`), the app shows "Offline — Manual Morse Active" and
everything else keeps working.