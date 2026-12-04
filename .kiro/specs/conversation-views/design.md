# Design — Conversation Workspaces (Transmit, Receive, History)

## Shared Composition Pattern

All three workspace views compose modular parts created by `createConversationKit(root, ctx)` in `src/ui/views/conversation.ts`:

- **`Transmit` (`src/ui/views/transmit.ts`):** `mountTappingPart` (with `paceControl: true`, `keyLabels: { dot: 'Dit', dash: 'Dah' }`), `bindSpeechEffects` (`speakDelayMs: 3000`, `onBeforeSpeak: tapping.requestAutoSentence`), `mountKeyConfig`, and `Auto sentences` toggle.
- **`Receive` (`src/ui/views/receive.ts`):** `mountReplyPart` (`mountReplyForm` + live `mountMorsePreview`) and `mountVibrationPart` (`createReplyPlayback` + `mountHapticPanel`).
- **`History` (`src/ui/views/history.ts`):** `mountConversationTranscript` (`senderLabel: 'Transmit'`, `partnerLabel: 'Receive'`), context message counter, and `Clear history` preserving calibration.

## Synchronized Cross-Tab Session

`SessionStore` (`src/adapters/storage/session-store.ts`) persists settings, rhythm calibration, and up to 200 turns in `localStorage` and mirrors changes over `BroadcastChannel` (`src/adapters/sync/`) so `Transmit`, `Receive`, and `History` always operate on one conversation state.
