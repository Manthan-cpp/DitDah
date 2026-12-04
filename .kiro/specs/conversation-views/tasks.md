# Tasks — Conversation Workspaces (Transmit, Receive, History)

- [x] 1. Route table and shell navigation (`src/ui/router/routes.ts`, `src/ui/views/index.ts`, `src/ui/shell/shell.ts`)
  - Configured canonical `#/`, `#/transmit`, `#/receive`, and `#/history` routes with accessible skip-link and `aria-current="page"` state.
  - Verified with `src/ui/shell/shell.test.ts` and `src/ui/views/landing.test.ts`.

- [x] 2. Shared conversation kit and effects (`src/ui/views/conversation.ts`, `src/ui/views/talk-effects.ts`)
  - Unified `mountTappingPart`, `mountReplyPart`, `mountVibrationPart`, and `mountConversationTranscript` on one `SessionStore`.

- [x] 3. Transmit view, pace selector, and A–Z / 0–9 vocabulary (`src/ui/views/transmit.ts`, `src/ui/styles/transmit.css`)
  - Built sticky `Dit`/`Dah` keys, `Vocabulary (A–Z, 0–9)` grid including `0`, live progress readout, `Configure` modal, and `Auto sentences` toggle.

- [x] 4. Receive and History views (`src/ui/views/receive.ts`, `src/ui/views/history.ts`)
  - Built live typed Morse preview + synchronized vibration/visual pulse/low-tone replay in `Receive`.
  - Built unified turn log with live context counter and calibration-preserving `Clear history` in `History`.
