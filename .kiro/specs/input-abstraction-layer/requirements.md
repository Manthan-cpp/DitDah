# Requirements Document

## Introduction

This spec covers DitDah's **input abstraction layer** and the **two-key Morse input UI** on the
Talk screen.

The input abstraction layer is one input-method-agnostic event model. Every input mode (the
two-key Dot/Dash UI built here, a later one-key timing mode, the synthetic impairment simulator,
and any future switch or blink input) produces the same event, `{ timestamp, duration, inputId }`,
on the same publish/subscribe bus. Downstream stages (normalizer, decoder) subscribe to the bus and
never learn where a press physically came from, except through `inputId`, which carries channel
identity (Law 4).

The layer is split along the project's dependency rule:

- **Core** (`src/core/input/`): pure TypeScript (Law 2). Event type and constructor, channel
  identity, the event bus, the silence-flush gap tracker, and the two-key symbol draft buffer.
  Core reads no clock; every time value is supplied by the caller.
- **Adapters** (`src/adapters/`): the monotonic clock (Law 3), the pointer/keyboard press-key
  adapter with its stuck-press policy, and the haptic tick.
- **UI** (`src/ui/`): a view mount lifecycle, the Dot and Dash keys, the symbol readout with a
  gap-progress indicator, and a debug panel shown only with `?debug`.

The event stream has no "silence" event, so without a next press the final letter or word would
never commit. The gap tracker is the explicit time-advance contract that solves this: an adapter
timer calls `advance(now)` and receives letter and word boundary commits plus progress values that
drive the gap-progress indicator.

Out of scope: Morse lookup tables, the trie, letter decoding, adaptive timing, calibration, speech,
and the one-key mode. This spec produces correct raw input and raw symbol groups only.

## Glossary

- **Input_Event**: The canonical event `{ readonly timestamp: number; readonly duration: number;
  readonly inputId: InputId }`. `timestamp` is monotonic milliseconds at press start, supplied by
  an adapter. `duration` is release time minus press time in milliseconds, at least 1.
- **InputId**: The physical channel identifier, one of `key-dot`, `key-dash`, `key-single`,
  `sim-impairment`.
- **Event_Factory**: The pure function `createInputEvent(pressAt, releaseAt, inputId)` that builds
  an Input_Event or returns `null`.
- **InputId_Guard**: The pure type guard `isInputId(x)`.
- **Channel_Mapper**: The pure function `symbolForInputId(id)` returning `'.'`, `'-'`, or `null`.
  This is channel identity, not a Morse lookup table.
- **Unit (u)**: The Morse timing unit in milliseconds. `POPULATION_DEFAULT_UNIT_MS` is the exported
  population default, 150 ms.
- **Event_Bus**: The synchronous publish/subscribe bus created by `createEventBus<T>(options?)`.
- **Listener**: A function subscribed to the Event_Bus.
- **Subscription**: One registration of a Listener, ended by calling the unsubscribe function that
  `subscribe` returned.
- **Gap_Tracker**: The pure silence-flush state machine created by
  `createGapTracker({ unitMs, letterCommitUnits, wordCommitUnits })`.
- **Last_Release**: The time, in caller-supplied monotonic milliseconds, at which the most recent
  completed press ended (`timestamp + duration`).
- **Silence**: The interval after Last_Release during which no press is active.
- **Silence_Commit**: A record `{ kind: 'letter' | 'word'; at: number }` emitted by the
  Gap_Tracker when a silence reaches a commit deadline. `at` is the deadline time.
- **Letter_Deadline**: `Last_Release + letterCommitUnits × u` (default 3u).
- **Word_Deadline**: `Last_Release + wordCommitUnits × u` (default 7u).
- **Gap_Snapshot**: The value returned by `advance(now)`: `{ phase, silenceMs, letterProgress,
  wordProgress, commits }`, where `phase` is one of `idle`, `pressing`, `open`, `letter`.
- **Symbol_Draft**: The pure bounded buffer created by `createSymbolDraft({ maxGroups })` that holds
  the in-progress symbol group and recent committed raw symbol groups.
- **Group**: A committed raw symbol string such as `.-`, or the word marker `/`.
- **Clock_Adapter**: `monotonicNow()` in `src/adapters/clock.ts`, returning `performance.now()`.
- **Press_Key_Adapter**: `attachPressKey(element, options)` in
  `src/adapters/input/pointer-key.ts`, which turns pointer and keyboard presses on one element into
  Input_Events.
- **Active_Press**: The single in-progress press tracked by a Press_Key_Adapter instance (pointer
  identified by `pointerId`, or keyboard).
- **Press_Outcome**: The value passed to `onPressEnd`: `{ kind: 'released', event }` or
  `{ kind: 'discarded', reason }`, where `reason` is one of `pointercancel`,
  `lostpointercapture`, `blur`, `hidden`, `timeout`.
- **Discard_Policy**: The documented stuck-press policy: an interrupted press publishes no event.
- **Haptic_Tick**: `hapticTick(nav, ms)` in `src/adapters/haptics/tick.ts`.
- **Shell**: The app shell in `src/ui/shell/shell.ts` that swaps views on route changes.
- **View_Definition**: `{ render(): string; mount?(root, ctx): () => void }`, one per route.
- **Mount_Context**: `{ inputBus }`, passed by the Shell to `mount`. `inputBus` is the single
  app-level Event_Bus of Input_Events created in `src/main.ts`.
- **Morse_Keys**: The Dot and Dash key component in `src/ui/components/morse-keys.ts`.
- **Input_Readout**: The symbol buffer and gap-progress component in
  `src/ui/components/input-readout.ts`.
- **Debug_Panel**: The raw event stream panel in `src/ui/components/debug-panel.ts`.
- **Debug_Mode**: The state in which the page URL's `location.search` contains the `debug`
  parameter (for example `/?debug#/talk`).

## Requirements

### Requirement 1: Canonical input event contract

**User Story:** As a developer of downstream decoding stages, I want one event shape for every
input mode, so that the normalizer and decoder work unchanged across physical inputs.

#### Acceptance Criteria

1. THE Input_Event SHALL consist of exactly the readonly fields `timestamp`, `duration`, and
   `inputId`.
2. THE InputId SHALL be one of the values `key-dot`, `key-dash`, `key-single`, or
   `sim-impairment`.
3. WHEN the Event_Factory receives finite `pressAt` and `releaseAt` values and a valid InputId, THE
   Event_Factory SHALL return an Input_Event whose `timestamp` equals `pressAt` and whose `inputId`
   equals the supplied InputId.
4. WHEN the Event_Factory receives finite `pressAt` and `releaseAt` values, THE Event_Factory SHALL
   set `duration` to the greater of `releaseAt − pressAt` and 1.
5. IF the Event_Factory receives a non-finite `pressAt` or `releaseAt` value, THEN THE Event_Factory
   SHALL return `null`.
6. WHEN the InputId_Guard receives a value, THE InputId_Guard SHALL return true for exactly the four
   InputId strings and false for every other value.

### Requirement 2: Channel identity

**User Story:** As a developer, I want `inputId` to decide dot versus dash on the two-key channels,
so that motor tremor on a dedicated key cannot invert a symbol (Law 4).

#### Acceptance Criteria

1. WHEN the Channel_Mapper receives `key-dot`, THE Channel_Mapper SHALL return `'.'`.
2. WHEN the Channel_Mapper receives `key-dash`, THE Channel_Mapper SHALL return `'-'`.
3. WHEN the Channel_Mapper receives `key-single` or `sim-impairment`, THE Channel_Mapper SHALL return
   `null`, leaving symbol classification of those channels to press duration in a later stage.
4. THE Input_Event SHALL carry channel identity only through `inputId`, without a separate
   button-type field.

### Requirement 3: Population default unit

**User Story:** As a developer, I want one shared default unit constant, so that the readout, the
codec, and the normalizer agree on the same starting value.

#### Acceptance Criteria

1. THE core input module SHALL export the named constant `POPULATION_DEFAULT_UNIT_MS` with the value
   150.

### Requirement 4: Event bus delivery

**User Story:** As a developer, I want a small synchronous bus, so that any adapter can publish and
any stage can subscribe without coupling to each other.

#### Acceptance Criteria

1. WHEN an event is published on the Event_Bus, THE Event_Bus SHALL call every current Listener
   synchronously, once per Subscription, in subscription order, before `publish` returns.
2. WHEN a Listener subscribes or unsubscribes during a `publish` call, THE Event_Bus SHALL apply the
   change starting with the next `publish` call.
3. THE Event_Bus SHALL expose a readonly `size` equal to the number of active Subscriptions.
4. THE Event_Bus SHALL depend on no decoder, adapter, or UI module.

### Requirement 5: Listener error isolation

**User Story:** As a developer, I want one failing subscriber (for example a debug logger) to leave
decoding unaffected, so that a bug in a side channel cannot drop user input.

#### Acceptance Criteria

1. IF a Listener throws while handling an event, THEN THE Event_Bus SHALL call every remaining
   Listener for that event.
2. IF a Listener throws while handling an event AND an `onListenerError` callback was supplied, THEN
   THE Event_Bus SHALL pass the thrown error and the event to `onListenerError`.
3. IF a Listener throws, THEN THE Event_Bus SHALL return from `publish` without rethrowing the
   error.

### Requirement 6: Subscription management

**User Story:** As a UI developer, I want predictable unsubscribe behavior, so that views can clean
up on unmount without side effects.

#### Acceptance Criteria

1. WHEN `subscribe` is called, THE Event_Bus SHALL return an unsubscribe function that ends that
   Subscription.
2. WHEN an unsubscribe function is called more than once, THE Event_Bus SHALL treat each call after
   the first as a no-op.
3. WHEN the same function is subscribed twice, THE Event_Bus SHALL create two independent
   Subscriptions, each delivering the event once and each ended by its own unsubscribe function.

### Requirement 7: Silence-flush commits

**User Story:** As a user tapping Morse, I want my last letter and word to commit when I stop
tapping, so that the message does not wait forever for a next press.

#### Acceptance Criteria

1. WHEN `advance(now)` is called AND `now` is at or after the Letter_Deadline of the current Silence
   AND the letter boundary has not committed in that Silence, THE Gap_Tracker SHALL include a
   Silence_Commit of kind `letter` with `at` equal to the Letter_Deadline.
2. WHEN `advance(now)` is called AND `now` is at or after the Word_Deadline of the current Silence
   AND the word boundary has not committed in that Silence, THE Gap_Tracker SHALL include a
   Silence_Commit of kind `word` with `at` equal to the Word_Deadline.
3. THE Gap_Tracker SHALL emit each of the letter and word Silence_Commits at most once per Silence.
4. WHEN a single call returns both Silence_Commits, THE Gap_Tracker SHALL order the letter commit
   before the word commit.
5. THE Gap_Tracker SHALL use `letterCommitUnits` = 3 and `wordCommitUnits` = 7 when the options omit
   those values.
6. WHEN no press has completed since creation, THE Gap_Tracker SHALL report phase `idle` with no
   commits.
7. WHEN the word boundary has committed, THE Gap_Tracker SHALL report phase `idle` until the next
   press starts or the next Input_Event is observed.
8. THE Gap_Tracker SHALL produce the same set of Silence_Commits for a Silence regardless of how
   many intermediate `advance` calls sample that Silence.

### Requirement 8: Gap snapshot and progress

**User Story:** As a user, I want to see how close I am to ending a letter or word, so that I can
pace my taps without guessing.

#### Acceptance Criteria

1. WHEN `advance(now)` is called during a Silence, THE Gap_Tracker SHALL report `silenceMs` equal to
   the greater of `now − Last_Release` and 0.
2. WHEN `advance(now)` is called, THE Gap_Tracker SHALL report `letterProgress` equal to
   `silenceMs ÷ (letterCommitUnits × u)` clamped to the range 0 to 1.
3. WHEN `advance(now)` is called, THE Gap_Tracker SHALL report `wordProgress` equal to
   `silenceMs ÷ (wordCommitUnits × u)` clamped to the range 0 to 1.
4. WHILE a Silence is in progress and the letter boundary has not committed, THE Gap_Tracker SHALL
   report phase `open`.
5. WHILE a Silence is in progress and only the letter boundary has committed, THE Gap_Tracker SHALL
   report phase `letter`.
6. IF `advance(now)` is called with `now` earlier than Last_Release, THEN THE Gap_Tracker SHALL
   report `silenceMs` of 0 and no commits.

### Requirement 9: Press suspension and observed events

**User Story:** As a developer, I want silence timing to pause during a press and to work for pure
simulated streams, so that boundaries never commit in the middle of a press.

#### Acceptance Criteria

1. WHEN `pressStarted(now)` is called, THE Gap_Tracker SHALL return the Silence_Commits due up to
   `now` and then suspend silence timing.
2. WHILE at least one press is active, THE Gap_Tracker SHALL report phase `pressing` and emit no
   Silence_Commits.
3. WHEN `pressCancelled(now)` is called, THE Gap_Tracker SHALL decrement the active-press count and,
   when the count reaches 0, resume silence timing from the previous Last_Release.
4. WHEN `observe(event)` is called, THE Gap_Tracker SHALL return the Silence_Commits due up to
   `event.timestamp` before applying the event.
5. WHEN `observe(event)` is called, THE Gap_Tracker SHALL decrement the active-press count without
   going below 0, set Last_Release to `event.timestamp + event.duration`, and reset the commit state
   of the new Silence.
6. THE Gap_Tracker SHALL act as a lower-bound silence deadline only, leaving classification of
   measured gaps between consecutive Input_Events to downstream stages.

### Requirement 10: Unit updates

**User Story:** As a developer of the adaptive normalizer, I want to change the unit at run time,
so that commit deadlines follow the user's learned rhythm.

#### Acceptance Criteria

1. WHEN `setUnitMs(u)` is called with a finite value greater than 0, THE Gap_Tracker SHALL use the
   new unit for every deadline and progress value computed afterwards.
2. IF `setUnitMs(u)` is called with a non-finite value or a value less than or equal to 0, THEN THE
   Gap_Tracker SHALL reject the value and keep the previous unit.
3. IF `createGapTracker` receives a non-finite or non-positive `unitMs`, THEN THE Gap_Tracker SHALL
   reject the options.

### Requirement 11: Two-key symbol draft

**User Story:** As a sighted tester, I want a bounded record of raw symbols and groups, so that I
can verify the input stream before letter decoding exists.

#### Acceptance Criteria

1. WHEN `add(symbol)` is called with `'.'` or `'-'`, THE Symbol_Draft SHALL append the symbol to the
   current group.
2. WHEN `commitLetter()` is called with a non-empty current group, THE Symbol_Draft SHALL append the
   current group's symbols as one Group string and clear the current group.
3. WHEN `commitLetter()` is called with an empty current group, THE Symbol_Draft SHALL leave its
   state unchanged.
4. WHEN `commitWord()` is called, THE Symbol_Draft SHALL commit any non-empty current group and then
   append the word marker `/`, unless the last Group is already `/` or no Group exists.
5. THE Symbol_Draft SHALL retain at most `maxGroups` Groups (default 12), dropping the oldest Groups
   first.
6. WHEN `snapshot()` is called, THE Symbol_Draft SHALL return copies of the current symbols and the
   retained Groups.
7. THE Symbol_Draft SHALL store raw symbols only, without decoding Groups into letters.

### Requirement 12: Core purity

**User Story:** As a developer, I want the input core to be pure, so that the simulator and the
evaluation harness can run it in Node deterministically (Law 2).

#### Acceptance Criteria

1. THE core input module SHALL use no DOM API, browser global, `performance`, `Date`, timer,
   `console`, or network API.
2. THE core input module SHALL import nothing from `src/adapters/` or `src/ui/`.
3. WHEN a core input function receives identical inputs and identical prior state, THE core input
   module SHALL return identical outputs.

### Requirement 13: Monotonic clock

**User Story:** As a developer, I want all press times from a monotonic clock, so that durations
survive wall-clock jumps (Law 3).

#### Acceptance Criteria

1. THE Clock_Adapter SHALL return `performance.now()`.
2. THE Press_Key_Adapter SHALL read time from its injected `now` function, defaulting to the
   Clock_Adapter.

### Requirement 14: Press capture

**User Story:** As a user, I want each press-and-release on a key to become one event, so that every
tap I make registers exactly once.

#### Acceptance Criteria

1. WHEN a `pointerdown` with the primary button occurs on the key element AND no Active_Press
   exists, THE Press_Key_Adapter SHALL record the `pointerId` and the start time from `now()`.
2. WHEN the Press_Key_Adapter starts an Active_Press from a pointer, THE Press_Key_Adapter SHALL
   request pointer capture for that pointer, skipping the request when pointer capture is
   unsupported or the request throws.
3. WHEN the Press_Key_Adapter starts an Active_Press, THE Press_Key_Adapter SHALL prevent the
   event's default action and call `onPressStart` synchronously with the start time.
4. IF a `pointerdown` arrives with a mouse button other than button 0, THEN THE Press_Key_Adapter
   SHALL ignore the event.
5. WHEN a `pointerup` from the Active_Press `pointerId` occurs, THE Press_Key_Adapter SHALL publish
   the Input_Event built by the Event_Factory from the start time, `now()`, and the configured
   InputId.
6. WHEN the Press_Key_Adapter publishes an Input_Event, THE Press_Key_Adapter SHALL call
   `onPressEnd` with Press_Outcome `{ kind: 'released', event }`.
7. THE Press_Key_Adapter SHALL produce Input_Events from `pointerdown`/`pointerup` and
   `keydown`/`keyup` only, ignoring `click`.
8. WHEN a `contextmenu` event occurs on the key element, THE Press_Key_Adapter SHALL prevent the
   event's default action.

### Requirement 15: Multi-touch guard

**User Story:** As a user with tremor, I want accidental extra touches on a key ignored, so that a
second finger cannot create negative durations or double presses.

#### Acceptance Criteria

1. WHILE an Active_Press exists on a key, THE Press_Key_Adapter SHALL ignore every new
   `pointerdown`, `keydown` press start, and the later `pointerup` or `pointercancel` of any
   ignored pointer.
2. THE Press_Key_Adapter SHALL apply the guard per key element, so presses on the Dot key and the
   Dash key are tracked independently.
3. WHEN N complete press-and-release pairs occur on one key without overlap, THE Press_Key_Adapter
   SHALL publish exactly N Input_Events in press order.

### Requirement 16: Stuck-press discard policy

**User Story:** As a developer, I want interrupted presses discarded, so that an input-handling
fault is never mistaken for a simulated spasm.

#### Acceptance Criteria

1. IF a `pointercancel` for the Active_Press pointer occurs, THEN THE Press_Key_Adapter SHALL
   discard the Active_Press with reason `pointercancel`.
2. IF a `lostpointercapture` for the Active_Press pointer occurs before its `pointerup`, THEN THE
   Press_Key_Adapter SHALL discard the Active_Press with reason `lostpointercapture`.
3. IF the window fires `blur` during an Active_Press, THEN THE Press_Key_Adapter SHALL discard the
   Active_Press with reason `blur`.
4. IF the document visibility changes to hidden during an Active_Press, THEN THE Press_Key_Adapter
   SHALL discard the Active_Press with reason `hidden`.
5. IF an Active_Press lasts longer than `maxPressMs` (default 10000), THEN THE Press_Key_Adapter
   SHALL discard the Active_Press with reason `timeout`.
6. WHEN the Press_Key_Adapter discards an Active_Press, THE Press_Key_Adapter SHALL publish no
   Input_Event, clear the Active_Press and its watchdog, and call `onPressEnd` with Press_Outcome
   `{ kind: 'discarded', reason }`.

### Requirement 17: Keyboard and switch access

**User Story:** As a switch or keyboard user, I want Space and Enter to work as presses with real
durations, so that I can tap Morse without a pointer.

#### Acceptance Criteria

1. WHEN a `keydown` of Space or Enter occurs on the key element AND the event is not a repeat AND no
   Active_Press exists, THE Press_Key_Adapter SHALL start a keyboard Active_Press at `now()`.
2. WHEN a `keyup` of the key that started a keyboard Active_Press occurs, THE Press_Key_Adapter
   SHALL publish the Input_Event and call `onPressEnd` as for a pointer release.
3. WHEN a `keydown` or `keyup` of Space or Enter occurs on the key element, THE Press_Key_Adapter
   SHALL prevent the event's default action so the button's click and page scroll do not fire.
4. IF a `keydown` with `repeat` set occurs, THEN THE Press_Key_Adapter SHALL ignore the event.
5. THE Press_Key_Adapter SHALL apply the multi-touch guard and the Discard_Policy to keyboard
   presses as for pointer presses.

### Requirement 18: Detach

**User Story:** As a UI developer, I want to detach a key cleanly, so that a view leaves no
listeners or stuck presses behind.

#### Acceptance Criteria

1. WHEN the detach function returned by `attachPressKey` is called, THE Press_Key_Adapter SHALL
   remove every listener the Press_Key_Adapter added to the element, the window, and the document.
2. WHEN the detach function is called during an Active_Press, THE Press_Key_Adapter SHALL discard
   the Active_Press without publishing an Input_Event.

### Requirement 19: Haptic tick

**User Story:** As a deafblind user, I want a short vibration on each press where the device
supports one, so that I can feel that the press registered.

#### Acceptance Criteria

1. WHEN the Haptic_Tick is called AND the navigator provides `vibrate`, THE Haptic_Tick SHALL call
   `vibrate` with the duration `ms` (default 15) and return true.
2. IF the navigator lacks `vibrate` or the `vibrate` call throws, THEN THE Haptic_Tick SHALL return
   false without throwing.

### Requirement 20: View mount lifecycle and app-level bus

**User Story:** As a UI developer, I want views to attach behavior on mount and release it on
retire, so that later stages subscribe to one shared input stream.

#### Acceptance Criteria

1. THE Shell SHALL accept, for each route, a View_Definition with a `render` function and an
   optional `mount` function.
2. WHEN the Shell inserts a view whose View_Definition has `mount`, THE Shell SHALL call `mount`
   with the view's root element and the Mount_Context, and keep the returned cleanup function.
3. WHEN the Shell retires a view, THE Shell SHALL call that view's cleanup function once.
4. THE application entry point SHALL create one app-level Event_Bus of Input_Events and pass the
   Event_Bus to the Shell as `inputBus` in the Mount_Context.

### Requirement 21: Dot and Dash keys

**User Story:** As a user, I want two large, clearly labelled keys in thumb reach, so that I can tap
Morse accurately with one hand.

#### Acceptance Criteria

1. WHEN the Talk view mounts, THE Morse_Keys SHALL render two `<button type="button">` elements in
   place of the key placeholders: a Dot key showing `·` and the text "DOT", and a Dash key showing
   `−` and the text "DASH".
2. THE Morse_Keys SHALL attach the Dot key with InputId `key-dot` and the Dash key with InputId
   `key-dash`, publishing to the Mount_Context `inputBus` through the Press_Key_Adapter.
3. THE Morse_Keys SHALL size each key to a minimum height of the larger of `--target-morse-min-height`
   (88 px) and 18% of the dynamic viewport height.
4. THE Morse_Keys SHALL separate the keys by a gap of at least `--target-morse-gap` (12 px).
5. THE Morse_Keys SHALL dock the keys in the lower thumb zone of the base mobile layout with
   `env(safe-area-inset-bottom)` padding.
6. THE Morse_Keys SHALL set `touch-action: none` on the keys and disable text selection and the
   touch callout on the keys.
7. THE Morse_Keys SHALL convey Dot versus Dash by glyph and text label in addition to color.
8. THE Morse_Keys SHALL show a visible focus indicator on keyboard focus.
9. WHEN the Talk view unmounts, THE Morse_Keys SHALL detach both keys.

### Requirement 22: Press acknowledgment

**User Story:** As a user, I want immediate feedback on every press, so that I know my action
registered before any decoding happens.

#### Acceptance Criteria

1. WHEN a press starts on a key, THE Morse_Keys SHALL set the `data-pressed` attribute on that key
   synchronously within the press-start handler.
2. WHILE a key has the `data-pressed` attribute, THE Morse_Keys SHALL show the key's press
   background color and `scale(var(--motion-scale-press))`, transitioning in over
   `--duration-instant`.
3. WHEN a press ends on a key, released or discarded, THE Morse_Keys SHALL remove the `data-pressed`
   attribute, transitioning back over `--duration-fast`.
4. WHEN a press starts on a key, THE Morse_Keys SHALL call the Haptic_Tick.
5. THE Morse_Keys SHALL provide complete press acknowledgment visually when the Haptic_Tick returns
   false.

### Requirement 23: Symbol readout

**User Story:** As a sighted tester or partner, I want to see the symbols entered so far, so that I
can check the raw input before letter decoding exists.

#### Acceptance Criteria

1. WHEN an Input_Event from `key-dot` or `key-dash` is published on the `inputBus`, THE
   Input_Readout SHALL add the Channel_Mapper symbol to the Symbol_Draft and observe the event in
   the Gap_Tracker.
2. THE Input_Readout SHALL display the current group as `·` and `−` glyphs separated by spaces, or
   the text "none yet" when the current group is empty.
3. THE Input_Readout SHALL display the retained committed Groups.
4. WHEN the Gap_Tracker emits a letter Silence_Commit, THE Input_Readout SHALL call
   `commitLetter()` on the Symbol_Draft.
5. WHEN the Gap_Tracker emits a word Silence_Commit, THE Input_Readout SHALL call `commitWord()` on
   the Symbol_Draft.
6. THE Input_Readout SHALL create the Gap_Tracker with `POPULATION_DEFAULT_UNIT_MS` as the unit.

### Requirement 24: Gap-progress indicator

**User Story:** As a user, I want a visual indicator of silence progress toward letter and word
boundaries, so that I understand when commits will happen.

#### Acceptance Criteria

1. WHILE the Gap_Tracker phase is not `idle`, THE Input_Readout SHALL call `advance(now)` once per
   animation frame with the monotonic time.
2. WHEN the Gap_Tracker phase becomes `idle`, THE Input_Readout SHALL stop requesting animation
   frames until the next press starts or the next Input_Event arrives.
3. THE Input_Readout SHALL fill the progress bar on a 0 to `wordCommitUnits × u` scale using a
   `transform: scaleX(...)` value equal to `wordProgress`.
4. THE Input_Readout SHALL show visible markers with the labels "letter" at `letterCommitUnits` and
   "word" at `wordCommitUnits` on the progress bar.
5. THE Input_Readout SHALL show a visible text status: "Pressing" for phase `pressing`, "Letter
   open" for phase `open`, "Letter ended, word ends soon" for phase `letter`, and "Ready" for phase
   `idle`.
6. THE Input_Readout SHALL mark the progress bar `aria-hidden="true"`.
7. WHEN the Talk view unmounts, THE Input_Readout SHALL cancel any pending animation frame and end
   the Input_Readout's bus Subscription.

### Requirement 25: Commit announcements

**User Story:** As a screen-reader user, I want letter and word boundaries announced without a
message per tap, so that I follow progress without noise.

#### Acceptance Criteria

1. WHEN a letter Silence_Commit commits a non-empty group, THE Input_Readout SHALL write "Letter
   ended: " followed by the group's symbols as the words "dot" and "dash" separated by spaces and
   ending with a period (for example "Letter ended: dot dash.") to a visually hidden
   `aria-live="polite"` region.
2. WHEN a word Silence_Commit occurs, THE Input_Readout SHALL write "Word ended." to the same live
   region.
3. WHEN an individual press starts or ends, THE Input_Readout SHALL leave the live region
   unchanged.

### Requirement 26: Debug panel

**User Story:** As a developer, I want a raw event stream view behind a flag, so that I can
diagnose input and later simulator behavior without exposing it to end users.

#### Acceptance Criteria

1. WHILE Debug_Mode is off, THE Talk view SHALL omit the Debug_Panel from the DOM.
2. WHILE Debug_Mode is on, THE Debug_Panel SHALL render as a native `<details>` element on the Talk
   view.
3. WHEN an Input_Event is published on the `inputBus` in Debug_Mode, THE Debug_Panel SHALL list the
   event's index, timestamp in ms, duration in ms, InputId, and gap since the previous release.
4. WHEN a press is discarded in Debug_Mode, THE Debug_Panel SHALL list the discard and its reason.
5. THE Debug_Panel SHALL retain at most the last 50 rows.
6. WHEN an Input_Event is published on the `inputBus` in Debug_Mode, THE Debug_Panel SHALL log the
   event with `console.debug`.
7. WHEN the Talk view unmounts, THE Debug_Panel SHALL end the Debug_Panel's bus Subscription and
   remove the Debug_Panel from the DOM.

### Requirement 27: Scope boundary

**User Story:** As a developer, I want this layer to produce raw input only, so that decoding logic
stays in the codec and decoder modules built later.

#### Acceptance Criteria

1. THE input abstraction layer and the two-key Morse input UI SHALL contain no Morse character
   table, trie, or letter decoding.
2. THE Calibrate view SHALL keep the Calibrate view's key placeholders unchanged.
