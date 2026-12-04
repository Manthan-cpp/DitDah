# Contributing to DitDah

Thank you for helping improve DitDah. Every contribution—whether bug fix, accessibility improvement, decoder refinement, or new input adapter—must preserve the project's architectural laws and automated quality checks.

## Core Architecture Laws

1. **Law 1 — Timing never reaches the LLM.** Only decoded text and recent conversation turns (`{ utterance, turns: [{ role, text }] }`) may cross into `src/core/predict/`, `src/adapters/llm/`, `functions/`, or `api/`.
2. **Law 2 — Pure `src/core/`.** No DOM APIs, browser globals (`window`, `document`, `navigator`, `fetch`, `performance`, `Date`), timers, or network calls inside `src/core/`.
3. **Law 3 — Monotonic clock.** Press and gap durations come from `src/adapters/clock.ts` (`performance.now()`).
4. **Law 4 — Explicit channel identity.** Input events carry `{ timestamp, duration, inputId }`; never infer button identity from raw duration when distinct channels exist.
5. **Law 5 — Deterministic randomness.** Every random generator in simulation or property tests takes an explicit seed (`fast-check` / Mulberry32).
6. **Law 6 — Local-first offline operation.** Only opt-in phrase suggestions require network access.
7. **Law 7 — Explicit user confirmation.** AI suggestions never auto-speak without explicit opt-in or user selection.

## Spec & Hook Workflow (`.kiro/`)

- Review [`.kiro/steering/`](.kiro/steering/) (`tech.md`, `structure.md`, `product.md`, plus path-scoped `dsp-conventions.md` and `accessibility-rules.md`) before changing core, LLM, or UI code.
- Update or add EARS specs under [`.kiro/specs/`](.kiro/specs/) for significant behavioral changes.
- Verify the automated checks configured in [`.kiro/hooks/`](.kiro/hooks/) pass locally:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

If you modify decoder code under `src/core/`, regenerate and verify the benchmark table:

```bash
npm run eval:accuracy
```

## Pull Request Checklist

- All tests, Biome checks (`npm run lint`), and multi-target TypeScript checks (`npm run typecheck`) pass.
- No secrets or `.env` files are committed.
- UI changes preserve WCAG contrast ratios and keyboard/screen-reader semantics (`src/ui/a11y-styles.test.ts` and `src/ui/styles/tokens.test.ts`).
- Changes adhere to the repository's [MIT License](LICENSE) and respect third-party notices in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
