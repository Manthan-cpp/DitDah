# Requirements — Conversation Workspaces (Transmit, Receive, History)

## Overview

End-to-end two-way communication workspaces (`#/transmit`, `#/receive`, `#/history`) built atop a shared `ConversationKit` (`src/ui/views/conversation.ts`) and synchronized `SessionStore`.

## Requirements

### Requirement 1: Four-Route Hash Navigation & Landing Framing
1. **THE SYSTEM SHALL** expose four primary routes in `src/ui/router/routes.ts`: `#/` (`Home`), `#/transmit`, `#/receive`, and `#/history`.
2. **WHEN** rendering `#/`, **THE SYSTEM SHALL** display `"Speak in dots and dashes."`, honest two-way communication copy, `Transmit` and `Receive` actions, Samuel Morse history/invention/legacy scroll sections, and the 300-frame scroll sequence (`src/ui/views/landing.ts`).
3. **WHEN** navigating to an unknown `#/...` path, **THE SYSTEM SHALL** normalize back to `#/`, focus `#landing-title`, and announce `"Page not found. Showing Home."` via `#route-announcer`.

### Requirement 2: Transmit Workspace (`#/transmit`)
1. **THE SYSTEM SHALL** render sticky bottom `Dit` and `Dah` keys (`mountMorseKeys`), live draft/readout bars (`mountInputReadout`), pace selector (`Very slow` through `Very fast`), `Auto sentences` toggle, and `Configure` button.
2. **THE SYSTEM SHALL** render an accessible `Vocabulary (A–Z, 0–9)` grid (`src/ui/views/transmit.ts`) listing every character in QWERTY rows plus `1`–`0` with spoken `dit`/`dah` `aria-label` descriptions.
3. **WHEN** the user finishes tapping and pauses for `speakDelayMs` (`3000 ms`), **THE SYSTEM SHALL** optionally resolve `Auto sentences` (if enabled), speak the resulting message aloud via Web Speech API, and commit the sender turn to `SessionStore`.

### Requirement 3: Receive Workspace (`#/receive`)
1. **THE SYSTEM SHALL** provide a reply input form (`mountReplyForm`) paired with a live Morse preview (`mountMorsePreview`) that translates typed English into dots and dashes as the user types (`src/ui/views/receive.ts`).
2. **WHEN** a reply is sent, **THE SYSTEM SHALL** play back the compiled vibration schedule (`src/core/haptics/schedule.ts`), drive a synchronized visual pulse box, optionally emit a low Web Audio tone, and offer a one-tap `Replay reply` control (`mountHapticPanel`).

### Requirement 4: Unified History Workspace (`#/history`)
1. **THE SYSTEM SHALL** display all `Transmit` (`sender`) and `Receive` (`partner`) turns in chronological context order via `src/ui/views/history.ts`.
2. **THE SYSTEM SHALL** keep the turn count synchronized live (`N messages in context`) so stored turns serve as secondary context for `Auto sentences`.
3. **WHEN** `Clear history` (`[data-action="clear-history"]`) is activated, **THE SYSTEM SHALL** dispatch `session/reset` with `keepCalibration: true` so the user's learned rhythm profile is preserved.
