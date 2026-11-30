# Implementation Plan: Input Abstraction Layer and Two-Key Morse Input UI

## Overview

Build the pure input core first (event type, bus, gap tracker, symbol draft), then the browser
adapters (clock, haptics, press-key adapter), then the Talk screen UI (view lifecycle, Dot/Dash
keys, readout with gap-progress bar, debug panel) and wire it all through one app-level bus.
TypeScript throughout; core tests run in Node, adapter and UI tests in happy-dom with an injected
clock. Every test task is required. Property tests use fast-check with at least 100 runs and a
fixed, reported seed, and carry the tag comment
`// Feature: input-abstraction-layer, Property N: <title>`.

No task adds a Morse character table, trie, or letter decoding.

## Tasks

### Input abstraction layer

- [x] 1. Core event type and channel identity
  - [x] 1.1 Implement `src/core/input/types.ts`
    - `InputId`, `MorseSymbol`, readonly `InputEvent` (no button-type field)
    - `POPULATION_DEFAULT_UNIT_MS = 150`
    - `isInputId(x)`, `createInputEvent(pressAt, releaseAt, inputId)` returning a frozen event or
      `null` for non-finite inputs, duration `max(1, releaseAt − pressAt)`
    - `symbolForInputId(id)` from a frozen `Record<InputId, MorseSymbol | null>`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 3.1, 12.1, 12.2_

  - [x] 1.2 Write property test for the event factory in `src/core/input/types.test.ts`
    - **Property 1: Event factory is total and exact**
    - **Validates: Requirements 1.1, 1.3, 1.4, 1.5, 2.4**

  - [x] 1.3 Write property test for the InputId guard in `src/core/input/types.test.ts`
    - **Property 2: InputId guard matches the closed set**
    - **Validates: Requirements 1.2, 1.6**

  - [x] 1.4 Write unit tests for channel identity and constants in `src/core/input/types.test.ts`
    - `symbolForInputId` for all four ids; `POPULATION_DEFAULT_UNIT_MS === 150`; events are frozen
    - _Requirements: 2.1, 2.2, 2.3, 3.1_

- [x] 2. Core event bus
  - [x] 2.1 Implement `src/core/input/bus.ts`
    - `createEventBus<T>({ onListenerError? })` with `publish`, `subscribe` (idempotent
      unsubscribe, one record per call), readonly `size`
    - Snapshot the subscription list per publish; wrap each call in `try/catch`; swallow errors
      thrown by `onListenerError`; closure state only
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 6.1, 6.2, 6.3, 12.1, 12.3_

  - [x] 2.2 Write property test for delivery with throwing listeners in `src/core/input/bus.test.ts`
    - **Property 3: Every event reaches every subscriber in order, exactly once, despite throwing listeners**
    - **Validates: Requirements 4.1, 5.1, 5.2, 5.3**

  - [x] 2.3 Write model-based property test for subscriptions in `src/core/input/bus.test.ts`
    - **Property 4: Subscription changes match a snapshot model**
    - Include subscribe/unsubscribe performed inside listeners, duplicate functions, repeated
      unsubscribe
    - **Validates: Requirements 4.2, 4.3, 6.1, 6.2, 6.3**

- [x] 3. Core gap tracker (silence flush)
  - [x] 3.1 Implement `src/core/input/gap-tracker.ts`
    - `createGapTracker({ unitMs, letterCommitUnits = 3, wordCommitUnits = 7 })` with
      `pressStarted`, `pressCancelled`, `observe`, `advance`, `setUnitMs` (returns boolean),
      readonly `unitMs`
    - Shared `flush(now)` emitting `{ kind, at }` with `at` = exact deadline, letter before word,
      each once per silence; active-press count never below 0
    - `RangeError` for invalid construction options; doc comment explaining that 3u/7u are
      lower-bound silence deadlines and measured gaps are classified downstream (2u/5u)
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 10.1, 10.2, 10.3, 12.1, 12.3_

  - [x] 3.2 Write property test for exact, ordered, once-only commits in `src/core/input/gap-tracker.test.ts`
    - **Property 5: Silence commits are exact, ordered, and once-only**
    - Use integer milliseconds and units so `at` compares with `===`
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.7, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6**

  - [x] 3.3 Write property test for sampling independence in `src/core/input/gap-tracker.test.ts`
    - **Property 6: Commits do not depend on sampling granularity**
    - **Validates: Requirements 7.8, 9.1**

  - [x] 3.4 Write property test for press suspension and cancel in `src/core/input/gap-tracker.test.ts`
    - **Property 7: No commits while a press is active; cancel resumes the original deadlines**
    - **Validates: Requirements 9.1, 9.2, 9.3**

  - [x] 3.5 Write property test for observe-only simulated streams in `src/core/input/gap-tracker.test.ts`
    - **Property 8: Simulated streams commit from `observe` alone**
    - **Validates: Requirements 9.4, 9.5**

  - [x] 3.6 Write property test for unit validation in `src/core/input/gap-tracker.test.ts`
    - **Property 9: Invalid units are rejected without changing state**
    - **Validates: Requirements 10.1, 10.2**

  - [x] 3.7 Write unit tests for gap tracker examples in `src/core/input/gap-tracker.test.ts`
    - Defaults 3/7; fresh tracker idle with no commits; one large jump returns `[letter, word]`;
      a 6u gap followed by a press yields only a letter commit; `setUnitMs` mid-silence moves the
      pending deadline; constructor `RangeError` cases
    - _Requirements: 7.5, 7.6, 9.6, 10.1, 10.3_

- [x] 4. Core symbol draft
  - [x] 4.1 Implement `src/core/input/symbol-draft.ts`
    - `createSymbolDraft({ maxGroups = 12 })` with `add`, `commitLetter` (returns group or
      `null`), `commitWord` (no leading or duplicate `/`), `snapshot` (fresh copies)
    - Trim oldest groups beyond `maxGroups`; `RangeError` for non-integer or < 1 `maxGroups`
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 12.1, 12.3_

  - [x] 4.2 Write model-based property test in `src/core/input/symbol-draft.test.ts`
    - **Property 10: Symbol draft matches a reference model**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.7**

  - [x] 4.3 Write unit tests for snapshot copies and option validation in `src/core/input/symbol-draft.test.ts`
    - _Requirements: 11.6_

- [x] 5. Core barrel and purity enforcement
  - Create `src/core/input/index.ts` re-exporting the public API of `types`, `bus`, `gap-tracker`,
    and `symbol-draft`
  - Add `console` to the `deniedGlobals` list in the `src/core/**` override of `biome.json` with a
    Law 2 message, so `npm run lint` rejects console use in core
  - Confirm `npm run typecheck` and `npm run lint` pass for `src/core/input/`
  - _Requirements: 4.4, 12.1, 12.2_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Browser adapters
  - [x] 7.1 Implement `src/adapters/clock.ts` with a unit test `src/adapters/clock.test.ts`
    - `Clock` type and `monotonicNow = () => performance.now()`; test spies on `performance.now`
    - _Requirements: 13.1_

  - [x] 7.2 Implement `src/adapters/haptics/tick.ts` with unit tests `src/adapters/haptics/tick.test.ts`
    - `hapticTick(nav = globalThis.navigator, ms = 15)`; tests for present (called with 15, true), absent
      (false), and throwing (false) `vibrate`
    - _Requirements: 19.1, 19.2_

  - [x] 7.3 Implement `src/adapters/input/pointer-key.ts`
    - `attachPressKey(element, { inputId, publish, now = monotonicNow, onPressStart, onPressEnd,
      maxPressMs = 10000 })` returning an idempotent detach
    - Pointer handling per the design's event table: primary button only, guarded
      `setPointerCapture`, `preventDefault`, synchronous `onPressStart`, per-key multi-touch guard,
      clear state before publishing on release
    - Keyboard: Space/Enter keydown/keyup with `preventDefault`, `repeat` ignored; `click` never
      used; `contextmenu` prevented
    - DISCARD policy for `pointercancel`, `lostpointercapture` before up, window `blur`, document
      hidden, and the watchdog; doc comment stating the policy and its rationale
    - Window and document taken from `element.ownerDocument.defaultView`
    - _Requirements: 13.2, 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 15.1, 15.2, 15.3, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 17.1, 17.2, 17.3, 17.4, 17.5, 18.1, 18.2_

  - [x] 7.4 Write property test for pointer interleavings in `src/adapters/input/pointer-key.test.ts`
    - `// @vitest-environment happy-dom`; injected strictly increasing clock; reference model of
      the accepted pointer
    - **Property 11: Pointer interleavings yield one active press and matched events**
    - **Validates: Requirements 14.1, 14.5, 15.1, 16.1, 16.6**

  - [x] 7.5 Write property test for rapid tapping in `src/adapters/input/pointer-key.test.ts`
    - Zero-gap taps, alternating pointer ids, and alternating pointer and keyboard presses
    - **Property 12: Rapid tapping loses and duplicates nothing**
    - **Validates: Requirements 15.3, 17.2**

  - [x] 7.6 Write unit tests for press-key adapter examples in `src/adapters/input/pointer-key.test.ts`
    - Pointer capture supported, missing, and throwing; non-primary mouse button ignored;
      `preventDefault` and synchronous `onPressStart`; `click` produces no event; `contextmenu`
      prevented
    - Each discard reason publishes nothing and reports its reason (`timeout` via Vitest fake
      timers); `lostpointercapture` after `pointerup` ignored
    - Space and Enter produce one event with the measured duration; `repeat` ignored;
      `preventDefault` on Space/Enter; pointer press during a key press ignored; Dot and Dash keys
      overlap independently; detach removes listeners and silently discards an active press
    - _Requirements: 14.2, 14.3, 14.4, 14.6, 14.7, 14.8, 15.2, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 17.1, 17.3, 17.4, 17.5, 18.1, 18.2_

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

### Two-key Morse input UI

- [x] 9. View mount lifecycle and app-level bus
  - [x] 9.1 Add the view definition type and convert the view table
    - Create `src/ui/views/types.ts` with `MountContext { inputBus }` (later extended with `session` and `services`) and
      `ViewDefinition { render; mount? }`
    - Change `VIEWS` in `src/ui/views/index.ts` to `Record<RouteId, ViewDefinition>` wrapping the
      existing template functions as `render`
    - Update `src/ui/views/views.test.ts` to call `VIEWS[id].render()`
    - _Requirements: 20.1_

  - [x] 9.2 Call mount and cleanup from the shell and create the app bus
    - `mountShell(doc, ctx?)` in `src/ui/shell/shell.ts`, defaulting ctx to a fresh bus; call
      `mount(next, ctx)` after inserting a view, store the cleanup, call it once in `retire` before
      the exit fade and in the shell's unmount
    - `src/main.ts` creates one `createEventBus<InputEvent>` with `onListenerError` routed to
      `console.error`, and passes it as `inputBus`
    - _Requirements: 20.2, 20.3, 20.4_

  - [x] 9.3 Write unit tests for the shell lifecycle in `src/ui/shell/shell.test.ts`
    - `mount` receives the view root and ctx; cleanup runs once on retire and on shell unmount;
      `mountShell(document)` without ctx still works
    - _Requirements: 20.2, 20.3_

- [x] 10. Dot and Dash keys
  - [x] 10.1 Implement `src/ui/components/morse-keys.ts` and `src/ui/components/morse-keys.css`
    - `mountMorseKeys(container, { publish, onPressStart, onPressEnd, now, haptic })` rendering two
      `<button type="button">` keys (`·` + "DOT", `−` + "DASH") and attaching `attachPressKey`
      with `key-dot` / `key-dash`
    - Press start: set `data-pressed` synchronously, call `haptic()` (default `hapticTick`), then
      forward; press end (released or discarded): remove `data-pressed`, then forward
    - CSS from tokens only: min height `max(var(--target-morse-min-height), 18dvh)`, gap ≥
      `--target-morse-gap`, safe-area bottom padding, `touch-action: none`, no selection or
      callout, pressed colour and `scale(var(--motion-scale-press))` over `--duration-instant`,
      release over `--duration-fast`, visible `:focus-visible` ring
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7, 21.8, 21.9, 22.1, 22.2, 22.3, 22.4, 22.5_

  - [x] 10.2 Write unit tests in `src/ui/components/morse-keys.test.ts`
    - `// @vitest-environment happy-dom`; two buttons with glyph and label text; `data-pressed`
      set inside the press-start callback and cleared on release and on discard; haptic stub called
      on press start; with haptic returning `false`, `data-pressed` still set; events carry
      `key-dot` / `key-dash`; detach stops events
    - _Requirements: 21.1, 21.2, 21.7, 21.9, 22.1, 22.3, 22.4, 22.5_

  - [x] 10.3 Add press-colour contrast assertions to `src/ui/styles/tokens.test.ts`
    - `--color-on-accent` against `--color-accent-primary-press` and
      `--color-accent-secondary-press` meets 4.5:1, using the existing `color-audit.ts` helpers
    - _Requirements: 22.2_

- [x] 11. Input readout and gap-progress indicator
  - [x] 11.1 Implement `src/ui/components/input-readout.ts` and `src/ui/components/input-readout.css`
    - `mountInputReadout(container, { bus, now, raf, cancelRaf, unitMs = POPULATION_DEFAULT_UNIT_MS })`
      returning `{ pressStarted, pressCancelled, unmount }`
    - Bus listener: `observe` then apply commits, then `draft.add(symbolForInputId(...))` when
      non-null
    - Frame loop calling `advance(now())` while not idle; fill via `transform: scaleX(wordProgress)`;
      markers at `letterCommitUnits / wordCommitUnits` and 1 labelled "letter" and "word"; bar
      `aria-hidden="true"`; status text per phase
    - Visually hidden polite live region announcing only commits ("Letter ended: dot dash.",
      "Word ended.", combined when both arrive together)
    - Glyph rendering `·`/`−` separated by spaces, "none yet" when empty; recent groups shown
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5, 23.6, 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 25.1, 25.2, 25.3_

  - [x] 11.2 Write unit tests in `src/ui/components/input-readout.test.ts`
    - `// @vitest-environment happy-dom`; manual frame queue and fake clock
    - Current group, "none yet", recent groups; letter and word commits with announcement text; no
      live-region change on press start or release; status text for all four phases; fill transform
      equals `scaleX(wordProgress)`; marker labels; `aria-hidden` bar; frames stop when idle and
      restart on the next press; `sim-impairment` events add no symbol; unmount cancels the frame
      and unsubscribes
    - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5, 23.6, 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 25.1, 25.2, 25.3_

- [x] 12. Debug panel
  - [x] 12.1 Implement `src/ui/components/debug-panel.ts`
    - `isDebugMode(search)` via `URLSearchParams.has('debug')`
    - `mountDebugPanel(container, { bus, log = console.debug })` rendering a native `<details>`;
      rows (via `textContent`) with index, timestamp, duration, inputId, and gap since previous
      release; `discarded(inputId, reason, now)` rows; keep the last 50 rows; log each event
    - `unmount()` unsubscribes and removes the `<details>`
    - _Requirements: 26.2, 26.3, 26.4, 26.5, 26.6, 26.7_

  - [x] 12.2 Write unit tests in `src/ui/components/debug-panel.test.ts`
    - `// @vitest-environment happy-dom`; `isDebugMode` true for `?debug`, false for `''` and
      `?debugx=1`; row fields including gap; discard rows with reason; 60 events leave 50 rows;
      injected `log` called per event; unmount unsubscribes and removes the panel
    - _Requirements: 26.2, 26.3, 26.4, 26.5, 26.6, 26.7_

- [x] 13. Talk screen wiring
  - [x] 13.1 Compose the components in the Talk view
    - In `src/ui/views/talk.ts`, replace the placeholder keys and static draft paragraph with
      `input-readout`, `morse-keys`, and `debug-panel` slots; export `mountTalk(root, ctx)` that
      mounts the readout, the keys (press start → `readout.pressStarted`; discard →
      `readout.pressCancelled` and `debug?.discarded`), and the debug panel only in Debug_Mode;
      return a cleanup that detaches all three; throw an `Error` naming any missing slot
    - Register `mount: mountTalk` for the talk route in `src/ui/views/index.ts`
    - Leave `src/ui/views/calibrate.ts` placeholders unchanged and add a `views.test.ts` assertion
      that Calibrate still renders them
    - _Requirements: 21.1, 21.2, 21.9, 23.1, 26.1, 27.1, 27.2_

  - [x] 13.2 Write the integration test `src/ui/talk.integration.test.ts`
    - `// @vitest-environment happy-dom`; mount the shell on `#/talk` with a test bus and a
      recording subscriber; press DOT then DASH; assert two bus events with `key-dot` then
      `key-dash`, readout current group `· −`, and no debug panel without `?debug`
    - Second case with `?debug`: the panel exists and lists both events
    - _Requirements: 20.2, 20.4, 21.2, 23.1, 23.2, 26.1, 26.2, 26.3_

- [x] 14. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Every test sub-task is required; none are optional.
- Property tests run at least 100 iterations with a fixed seed shown in the test title (Law 5).
- Core files never import from `src/adapters/` or `src/ui/` and never touch DOM, browser globals,
  `performance`, `Date`, timers, `console`, or network (Law 2).
- Commit messages describe the change (for example "Input event bus and silence tracker"), never a
  plan phase number.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "4.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "3.1", "4.2"] },
    { "id": 2, "tasks": ["1.3", "2.3", "3.2", "4.3"] },
    { "id": 3, "tasks": ["1.4", "3.3"] },
    { "id": 4, "tasks": ["3.4"] },
    { "id": 5, "tasks": ["3.5"] },
    { "id": 6, "tasks": ["3.6"] },
    { "id": 7, "tasks": ["3.7"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6"] },
    { "id": 10, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 11, "tasks": ["7.4"] },
    { "id": 12, "tasks": ["7.5"] },
    { "id": 13, "tasks": ["7.6"] },
    { "id": 14, "tasks": ["8"] },
    { "id": 15, "tasks": ["9.1", "10.1", "11.1", "12.1", "10.3"] },
    { "id": 16, "tasks": ["9.2", "10.2", "11.2", "12.2"] },
    { "id": 17, "tasks": ["9.3", "13.1"] },
    { "id": 18, "tasks": ["13.2"] },
    { "id": 19, "tasks": ["14"] }
  ]
}
```
