# Design Document: Input Abstraction Layer and Two-Key Morse Input UI

## Overview

This design gives DitDah one input-method-agnostic event model and the first real input surface
built on it. Every physical or simulated input produces the same `InputEvent`
`{ timestamp, duration, inputId }` and publishes it on one synchronous bus. Downstream stages
(normalizer, decoder, session) subscribe to that bus and only learn the physical channel through
`inputId` (Law 4).

The work splits along the project's one-way dependency rule (`ui → adapters → core`):

| Layer | Location | Contents |
|---|---|---|
| Core (pure, Law 2) | `src/core/input/` | Event type and factory, channel identity, `POPULATION_DEFAULT_UNIT_MS`, event bus, gap tracker, symbol draft |
| Adapters | `src/adapters/` | Monotonic clock (Law 3), pointer/keyboard press-key adapter with stuck-press policy, haptic tick |
| UI | `src/ui/` | View mount lifecycle, Dot/Dash keys, input readout with gap-progress bar, debug panel behind `?debug` |

Two decisions carry the most weight:

1. **Silence is an explicit input.** The event stream has no "silence" event, so the final letter
   or word of a message would never commit without a next press. Core exposes a gap tracker that
   takes a caller-supplied monotonic `now`. An adapter-side `requestAnimationFrame` loop calls
   `advance(now)`; the tracker returns letter/word commits and progress values. Core still reads no
   clock.
2. **Interrupted presses are discarded.** `pointercancel`, lost capture, window blur, page hidden,
   and a 10 s watchdog all discard the press with no event. A synthetic release would inject a
   symbol the user did not intend, and a long synthetic press looks exactly like the simulator's
   spasm model, which would make an input-handling bug look like expected impairment.

Nothing in this spec decodes Morse. There is no character table, no trie, and no letter output.
The readout shows raw symbol groups (`.-`) so a tester can verify raw input before the codec exists.

### Research notes

- **Pointer capture.** `setPointerCapture` retargets later events of that pointer to the capturing
  element until `pointerup`/`pointercancel`, after which `lostpointercapture` fires
  ([MDN: setPointerCapture](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture),
  [W3C Pointer Events](https://www.w3.org/TR/pointerevents3/)). Because `lostpointercapture` also
  fires after a normal `pointerup`, the adapter clears its active press on `pointerup` first, so the
  later `lostpointercapture` finds no active press and is ignored. Only a `lostpointercapture`
  without a prior `pointerup` is a discard.
- **`touch-action: none`** stops the browser from claiming the touch for scrolling or zooming,
  which would otherwise produce `pointercancel` mid-press on mobile.
- **Vibration API.** `navigator.vibrate` is absent on iOS Safari. Chrome requires sticky user
  activation before `vibrate` has effect, so the very first touch of a session may not vibrate
  ([MDN: Navigator.vibrate](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate)).
  Visual acknowledgment is therefore the primary channel and haptics a progressive enhancement.
- **Keyboard on `<button>`.** A native button fires `click` on Enter keydown and on Space keyup.
  The adapter calls `preventDefault` on Space/Enter keydown and keyup, and never derives events from
  `click` (system-design Phase 3: `click` has no press-down timestamp or duration).
- **`requestAnimationFrame`** pauses in background tabs. That is harmless here: the next `advance`
  after the tab returns catches up, and commits carry their exact deadline time (`at`), not the late
  sampling time.

## Architecture

```mermaid
flowchart LR
  subgraph UI["src/ui"]
    MAIN["main.ts<br/>creates inputBus"]
    SHELL["shell.ts<br/>mount / cleanup"]
    TALK["views/talk.ts<br/>mountTalk"]
    KEYS["components/morse-keys.ts"]
    READ["components/input-readout.ts"]
    DBG["components/debug-panel.ts<br/>(?debug only)"]
  end
  subgraph AD["src/adapters"]
    CLK["clock.ts<br/>monotonicNow"]
    PK["input/pointer-key.ts<br/>attachPressKey"]
    HAP["haptics/tick.ts<br/>hapticTick"]
  end
  subgraph CORE["src/core/input (pure)"]
    TYP["types.ts"]
    BUS["bus.ts"]
    GAP["gap-tracker.ts"]
    DRAFT["symbol-draft.ts"]
  end
  MAIN --> SHELL --> TALK
  TALK --> KEYS & READ & DBG
  KEYS --> PK & HAP
  PK --> CLK & TYP
  READ --> GAP & DRAFT & TYP & CLK
  MAIN --> BUS
  PK -- publish --> BUS
  BUS -- subscribe --> READ & DBG
```

### Press-to-commit sequence

```mermaid
sequenceDiagram
  participant U as User
  participant K as attachPressKey (Dot)
  participant M as morse-keys
  participant B as inputBus
  participant R as input-readout
  participant G as GapTracker
  U->>K: pointerdown
  K->>M: onPressStart(now)
  M->>M: set data-pressed, hapticTick()
  M->>R: pressStarted(now)
  R->>G: pressStarted(now) → commits due (none)
  U->>K: pointerup
  K->>B: publish(createInputEvent(start, now, 'key-dot'))
  B->>R: listener(event)
  R->>G: observe(event)
  R->>R: draft.add('.')
  K->>M: onPressEnd({kind:'released'})
  M->>M: remove data-pressed
  loop each animation frame while phase ≠ idle
    R->>G: advance(now)
    G-->>R: snapshot (progress, commits)
  end
  Note over G,R: at lastRelease + 3u → {kind:'letter'} → draft.commitLetter(), announce
  Note over G,R: at lastRelease + 7u → {kind:'word'} → draft.commitWord(), announce, phase idle
```

### Gap tracker state machine

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> pressing : pressStarted
  open --> pressing : pressStarted
  letter --> pressing : pressStarted
  pressing --> open : observe(event) [active = 0]
  pressing --> idle : pressCancelled [active = 0, no prior release or word committed]
  pressing --> open : pressCancelled [active = 0, letter not committed]
  pressing --> letter : pressCancelled [active = 0, letter committed]
  open --> letter : advance ≥ lastRelease + 3u
  letter --> idle : advance ≥ lastRelease + 7u
  open --> idle : advance ≥ lastRelease + 7u (letter then word)
  idle --> open : observe(event) (simulated stream, no pressStarted)
  open --> open : observe(event)
  letter --> open : observe(event)
```

### Design decisions and rationale

- **Commit deadlines are lower bounds, not the classifier.** Defaults 3u/7u come from
  system-design Phase 4 ("progress toward the 3u letter-commit and 7u word-commit boundaries").
  They apply only when no next press arrives. When a next press does arrive, the measured gap
  `next.timestamp − (prev.timestamp + prev.duration)` is classified downstream with its own
  thresholds (fixed baseline midpoints 2u/5u in the codec). So a 5–7u gap followed by a press can
  still be classified as a word boundary later, even though the silence deadline did not fire.
- **Commit `at` is the exact deadline.** Downstream stages can treat a commit as happening at
  `lastRelease + k·u` regardless of frame jitter or a paused tab. This also makes commits
  independent of how finely time is sampled (Property 5).
- **`observe` flushes up to `event.timestamp` first.** A pure simulated stream (no
  `pressStarted` calls) still gets correct commits for long gaps, so the simulator and evaluation
  harness can drive the same tracker in Node.
- **Active-press count, not a boolean.** Dot and Dash keys can overlap (one per key; the guard is
  per `inputId`). Silence timing resumes only when every active press has ended.
- **Listener list snapshotted per publish.** Subscribing or unsubscribing inside a listener cannot
  skip or double-deliver to other listeners during the current publish.
- **Bus errors are reported, not rethrown.** Losing a user's press because a debug logger threw is
  worse than a reported error. `main.ts` routes `onListenerError` to `console.error` (UI layer;
  core never touches `console`).

## Components and Interfaces

### Core: `src/core/input/types.ts`

```ts
export type InputId = 'key-dot' | 'key-dash' | 'key-single' | 'sim-impairment';
export type MorseSymbol = '.' | '-';

export interface InputEvent {
  readonly timestamp: number; // monotonic ms at press start, from an adapter
  readonly duration: number;  // release − press, ms, ≥ 1
  readonly inputId: InputId;
}

export const POPULATION_DEFAULT_UNIT_MS = 150;

export function isInputId(x: unknown): x is InputId;

/** null if pressAt or releaseAt is non-finite; duration = max(1, releaseAt − pressAt). */
export function createInputEvent(
  pressAt: number,
  releaseAt: number,
  inputId: InputId,
): InputEvent | null;

/** Law 4 channel identity: key-dot → '.', key-dash → '-', key-single / sim-impairment → null. */
export function symbolForInputId(id: InputId): MorseSymbol | null;
```

`symbolForInputId` uses a frozen `Readonly<Record<InputId, MorseSymbol | null>>`. It is channel
identity, not a Morse character table. Returned events are frozen with `Object.freeze`.

### Core: `src/core/input/bus.ts`

```ts
export type Listener<T> = (event: T) => void;

export interface EventBusOptions<T> {
  readonly onListenerError?: (error: unknown, event: T) => void;
}

export interface EventBus<T> {
  publish(event: T): void;
  subscribe(listener: Listener<T>): () => void; // returns idempotent unsubscribe
  readonly size: number;
}

export function createEventBus<T>(options?: EventBusOptions<T>): EventBus<T>;
```

Implementation: an array of subscription records `{ listener }` (a fresh record per `subscribe`,
so the same function subscribed twice is two records). `publish` copies the array, then calls each
record still subscribed at snapshot time inside `try/catch`. A thrown error goes to
`onListenerError`; if `onListenerError` itself throws, that error is swallowed so remaining
listeners still run. Unsubscribe removes its own record by identity and sets a `done` flag so
repeat calls are no-ops. State lives in the closure, never at module level.

Records unsubscribed during a publish still receive the in-progress event (snapshot semantics);
the change takes effect on the next publish.

### Core: `src/core/input/gap-tracker.ts`

```ts
export type GapPhase = 'idle' | 'pressing' | 'open' | 'letter';

export interface SilenceCommit {
  readonly kind: 'letter' | 'word';
  readonly at: number; // exact deadline: lastRelease + threshold·u
}

export interface GapSnapshot {
  readonly phase: GapPhase;
  readonly silenceMs: number;      // max(0, now − lastRelease) during a silence, else 0
  readonly letterProgress: number; // clamp(silenceMs / (letterCommitUnits·u), 0, 1)
  readonly wordProgress: number;   // clamp(silenceMs / (wordCommitUnits·u), 0, 1)
  readonly commits: readonly SilenceCommit[];
}

export interface GapTrackerOptions {
  readonly unitMs: number;
  readonly letterCommitUnits?: number; // default 3
  readonly wordCommitUnits?: number;   // default 7
}

export interface GapTracker {
  pressStarted(now: number): readonly SilenceCommit[];
  pressCancelled(now: number): void;
  observe(event: InputEvent): readonly SilenceCommit[];
  advance(now: number): GapSnapshot;
  setUnitMs(unitMs: number): boolean; // false (unchanged) if non-finite or ≤ 0
  readonly unitMs: number;
}

export function createGapTracker(options: GapTrackerOptions): GapTracker;
```

`createGapTracker` throws `RangeError` when `unitMs` is non-finite or ≤ 0, or when
`letterCommitUnits` / `wordCommitUnits` are non-finite, ≤ 0, or `wordCommitUnits ≤
letterCommitUnits`. This is a programming error at construction time, not live input.
`setUnitMs` returns `false` instead of throwing, because the normalizer calls it with
computed values during live input.

Internal state (closure): `unitMs`, `lastRelease: number | null`, `active: number`,
`letterDone: boolean`, `wordDone: boolean` (as built these are one field,
`committed: 'none' | 'letter' | 'word'`, which holds the same information).

Shared helper `flush(now)` (used by `pressStarted`, `observe`, `advance`), which only runs when
`active === 0 && lastRelease !== null`:

1. `letterAt = lastRelease + letterCommitUnits·u`; if `!letterDone && now ≥ letterAt`, push
   `{ kind: 'letter', at: letterAt }` and set `letterDone`.
2. `wordAt = lastRelease + wordCommitUnits·u`; if `!wordDone && now ≥ wordAt`, push
   `{ kind: 'word', at: wordAt }` and set `wordDone` (also forces `letterDone`, already set by
   step 1 since `wordAt > letterAt`).

Method behavior:

- `pressStarted(now)`: `commits = flush(now)`; `active += 1`; return `commits`.
- `pressCancelled(now)`: `active = max(0, active − 1)`. `lastRelease` and the commit flags are
  untouched, so the silence resumes from the previous release. `now` is accepted for symmetry and
  future use; commits due during the cancelled press are returned by the next `advance`, with their
  original deadline `at` values.
- `observe(event)`: `commits = flush(event.timestamp)`; `active = max(0, active − 1)`;
  `lastRelease = event.timestamp + event.duration`; `letterDone = wordDone = false`; return
  `commits`.
- `advance(now)`: if `active > 0` → `{ phase: 'pressing', silenceMs: 0, progress 0, commits: [] }`.
  If `lastRelease === null` → `idle`, zeros, no commits. Otherwise `commits = flush(now)`,
  `silenceMs = max(0, now − lastRelease)`, phase `idle` if `wordDone`, `letter` if `letterDone`,
  else `open`. When phase is `idle` after a word commit, progress values report `wordProgress = 1`
  only in the snapshot that carried the commit; later idle snapshots report `silenceMs = 0` and zero
  progress so the bar resets.
- `setUnitMs(u)`: validate; on success replace `unitMs`. Deadlines are computed from the current
  unit at flush time, so the change affects every future deadline of the current silence too.

Unit changes mid-silence are a documented edge: a commit already emitted stays emitted; a pending
deadline is recomputed with the new unit.

### Core: `src/core/input/symbol-draft.ts`

```ts
export interface SymbolDraftSnapshot {
  readonly current: readonly MorseSymbol[];
  readonly groups: readonly string[]; // e.g. ['.-', '-...', '/']
}

export interface SymbolDraft {
  add(symbol: MorseSymbol): void;
  commitLetter(): string | null; // committed group, or null if current was empty
  commitWord(): void;
  snapshot(): SymbolDraftSnapshot; // fresh copies
}

export function createSymbolDraft(options?: { readonly maxGroups?: number }): SymbolDraft;
```

- `commitLetter` returns the committed group so the readout can announce it.
- `commitWord` commits any non-empty current group, then appends `/` unless `groups` is empty or
  the last group is already `/`.
- After each append, `groups` is trimmed from the front to `maxGroups` (default 12; must be an
  integer ≥ 1, else `RangeError`).
- No decoding to letters.

### Core: `src/core/input/index.ts`

Barrel re-exporting the public API of the four modules.

### Adapter: `src/adapters/clock.ts`

```ts
export type Clock = () => number;
export const monotonicNow: Clock = () => performance.now();
```

### Adapter: `src/adapters/input/pointer-key.ts`

```ts
export type DiscardReason = 'pointercancel' | 'lostpointercapture' | 'blur' | 'hidden' | 'timeout';

export type PressOutcome =
  | { readonly kind: 'released'; readonly event: InputEvent }
  | { readonly kind: 'discarded'; readonly reason: DiscardReason };

export interface PressKeyOptions {
  readonly inputId: InputId;
  readonly publish: (event: InputEvent) => void;
  readonly now?: Clock;                         // default monotonicNow
  readonly onPressStart?: (now: number) => void;
  readonly onPressEnd?: (outcome: PressOutcome) => void;
  readonly maxPressMs?: number;                 // default 10000
}

export function attachPressKey(element: HTMLElement, options: PressKeyOptions): () => void;
```

Internal state per call: `active: { source: 'pointer'; pointerId: number; start: number } |
{ source: 'key'; key: 'Space' | 'Enter'; start: number } | null`, plus `watchdog` timer handle.
The window and document come from `element.ownerDocument.defaultView`, so happy-dom tests and
multiple documents work.

| DOM event (target) | Condition | Action |
|---|---|---|
| `pointerdown` (element) | `active === null`, and `pointerType !== 'mouse' \|\| button === 0` | `start(pointer)` |
| `pointerdown` (element) | `active !== null` | ignore (guard) |
| `pointerup` (element) | `active.pointerId === e.pointerId` | `release()` |
| `pointercancel` (element) | matches active pointer | `discard('pointercancel')` |
| `lostpointercapture` (element) | matches active pointer | `discard('lostpointercapture')` |
| `keydown` (element) | `Space`/`Enter`; `preventDefault` always; start only if `!repeat && active === null` | `start(key)` |
| `keyup` (element) | `Space`/`Enter`; `preventDefault` always; release only if it matches the active key | `release()` |
| `contextmenu` (element) | always | `preventDefault` |
| `blur` (window) | `active !== null` | `discard('blur')` |
| `visibilitychange` (document) | `document.visibilityState === 'hidden'` and active | `discard('hidden')` |
| watchdog (`win.setTimeout(maxPressMs)`) | still active | `discard('timeout')` |

- `start`: record `start = now()`; for pointers call `element.setPointerCapture?.(pointerId)` in
  `try/catch`; `preventDefault`; arm the watchdog; call `onPressStart(start)`.
- `release`: `releaseAt = now()`; clear active and watchdog **before** publishing (so a re-entrant
  or later `lostpointercapture` is ignored); `event = createInputEvent(start, releaseAt, inputId)`;
  if non-null, `publish(event)` then `onPressEnd({ kind: 'released', event })`. If
  `createInputEvent` returns `null` (the injected clock returned a non-finite value, which
  `performance.now()` never does), the adapter publishes nothing and reports
  `{ kind: 'discarded', reason: 'timeout' }` so the key's pressed state still clears.
- `discard(reason)`: clear active and watchdog; release pointer capture if still held (guarded);
  publish nothing; call `onPressEnd({ kind: 'discarded', reason })`.
- `click` is never listened to for event production.
- Detach: remove all element, window, and document listeners; if active, discard silently (clear
  state and watchdog, no `onPressEnd` call, no publish). Detach is idempotent.

**Stuck-press policy: DISCARD.** Rationale: an interrupted press (OS gesture, incoming call, tab
switch, browser scroll takeover) does not reflect user intent. Emitting a synthetic release would
inject a symbol with an arbitrary duration that looks like the simulator's spasm impairment, so an
input-handling bug would be mistaken for expected behavior when evaluating the normalizer. The
discard is visible in the debug panel with its reason. The gap tracker resumes silence timing via
`pressCancelled`.

### Adapter: `src/adapters/haptics/tick.ts`

```ts
export function hapticTick(
  nav: Pick<Navigator, 'vibrate'> | undefined = globalThis.navigator,
  ms = 15,
): boolean;
```

Returns `false` when `typeof nav?.vibrate !== 'function'` or when the call throws; otherwise calls
`nav.vibrate(ms)` and returns `vibrate(ms) !== false`. A `true` result means the browser accepted the
call, not that the device vibrated (Chrome ignores `vibrate` before sticky user activation).

### UI: view lifecycle (`src/ui/views/index.ts`, `src/ui/shell/shell.ts`)

```ts
export interface MountContext {
  readonly inputBus: EventBus<InputEvent>;
  readonly session: SessionStore; // added later: saved conversation and settings
  readonly services?: Partial<AppServices>; // added later: test seams
}

export interface ViewDefinition {
  render(): string;
  mount?(root: HTMLElement, ctx: MountContext): () => void;
}

export const VIEWS: Readonly<Record<RouteId, ViewDefinition>>;
```

- `MountContext` and `ViewDefinition` live in `src/ui/views/types.ts`.
- `mountShell(doc, ctx?)`: the second parameter is optional and defaults to
  `{ inputBus: createEventBus<InputEvent>(), session: createSessionStore({ storage: null }) }`, so
  existing shell tests keep calling `mountShell(document)`.
- In `show`, after `main.append(next)`, the shell calls `VIEWS[id].mount?.(next, ctx)` and stores
  the cleanup on `current` (`{ id, el, cleanup }`). In `retire`, the shell calls the cleanup first
  (synchronously, before the exit fade), so keys stop producing events the moment the view is
  inert. The shell's own unmount function also calls the current view's cleanup.
- `views.test.ts` changes from `VIEWS[id]()` to `VIEWS[id].render()`.
- `src/main.ts` creates `const inputBus = createEventBus<InputEvent>({ onListenerError: (error,
  event) => console.error('Input listener failed', error, event) })` and calls
  `mountShell(document, { inputBus, session })`.

### UI: Talk view (`src/ui/views/talk.ts`)

`render()` keeps the existing markup but replaces the placeholder dock with mount slots:

- `<div class="talk__readout" data-slot="input-readout"></div>` in place of the static
  "Current letter: none yet" paragraph.
- `<div class="keys-dock" data-slot="morse-keys"></div>` in place of the placeholder group.
- `<div data-slot="debug-panel"></div>` after the keys dock.

`mount(root, ctx)` (named `mountTalk`) composes the components:

```ts
const debug = isDebugMode(root.ownerDocument.defaultView?.location.search ?? '')
  ? mountDebugPanel(slot('debug-panel'), { bus: ctx.inputBus })
  : null;
const readout = mountInputReadout(slot('input-readout'), { bus: ctx.inputBus });
const keys = mountMorseKeys(slot('morse-keys'), {
  publish: (e) => ctx.inputBus.publish(e),
  onPressStart: (_id, now) => readout.pressStarted(now),
  onPressEnd: (id, outcome, now) => {
    if (outcome.kind === 'discarded') {
      readout.pressCancelled(now);
      debug?.discarded(id, outcome.reason, now);
    }
  },
});
return () => { keys(); readout.unmount(); debug?.unmount(); };
```

`isDebugMode(search)` is a pure helper in `debug-panel.ts`:
`new URLSearchParams(search).has('debug')`. The hash router reads and rewrites only
`location.hash`, so `/?debug#/talk` keeps the flag across navigation.

The Calibrate view's placeholder keys stay unchanged.

### UI: `src/ui/components/morse-keys.ts` + `morse-keys.css`

```ts
export interface MorseKeysOptions {
  readonly publish: (event: InputEvent) => void;
  readonly onPressStart?: (inputId: InputId, now: number) => void;
  readonly onPressEnd?: (inputId: InputId, outcome: PressOutcome, now: number) => void;
  readonly now?: Clock;
  readonly haptic?: () => boolean; // default () => hapticTick()
}

/** Renders both keys into `container` and returns a detach function. */
export function mountMorseKeys(container: HTMLElement, options: MorseKeysOptions): () => void;
```

Markup:

```html
<div class="morse-keys" role="group" aria-label="Morse keys">
  <button type="button" class="morse-key morse-key--dot" data-input-id="key-dot">
    <span class="morse-key__glyph" aria-hidden="true">·</span>
    <span class="morse-key__label">DOT</span>
  </button>
  <button type="button" class="morse-key morse-key--dash" data-input-id="key-dash">
    <span class="morse-key__glyph" aria-hidden="true">−</span>
    <span class="morse-key__label">DASH</span>
  </button>
</div>
```

The accessible names are the visible labels "DOT" and "DASH". For each key, `attachPressKey` is
called with `onPressStart(now)` → `key.toggleAttribute('data-pressed', true)`, `haptic()`, then
`options.onPressStart(inputId, now)`; and `onPressEnd(outcome)` → remove `data-pressed`, then
`options.onPressEnd(inputId, outcome, now())`.

CSS (`morse-keys.css`, imported by `morse-keys.ts`), tokens only:

```css
.morse-keys {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: max(var(--target-morse-gap), var(--space-2));
  padding-bottom: calc(var(--space-2) + env(safe-area-inset-bottom));
}
.morse-key {
  min-height: max(var(--target-morse-min-height), 18dvh);
  min-width: var(--target-min);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  transition: var(--transition-interactive); /* release: --duration-fast */
}
.morse-key--dot  { background-color: var(--color-accent-primary);   color: var(--color-on-accent); }
.morse-key--dash { background-color: var(--color-accent-secondary); color: var(--color-on-accent); }
.morse-key[data-pressed] {
  transform: scale(var(--motion-scale-press));
  transition-duration: var(--duration-instant);
}
.morse-key--dot[data-pressed]  { background-color: var(--color-accent-primary-press); }
.morse-key--dash[data-pressed] { background-color: var(--color-accent-secondary-press); }
.morse-key:focus-visible { /* outline ring from base.css focus token; never removed */ }
```

The existing `.keys-dock` rule in `shell.css` already provides the sticky bottom dock. Reduced
motion is handled centrally: `--motion-scale-press` is `1` under `prefers-reduced-motion`, leaving
only the colour change. Text contrast of `--color-on-accent` on both accents was audited in the
design-token work (`color-audit.ts`); the press colours are checked by a new assertion in
`tokens.test.ts`.

### UI: `src/ui/components/input-readout.ts`

```ts
export interface InputReadoutOptions {
  readonly bus: EventBus<InputEvent>;
  readonly now?: Clock;                                   // default monotonicNow
  readonly raf?: (cb: FrameRequestCallback) => number;    // default win.requestAnimationFrame
  readonly cancelRaf?: (handle: number) => void;
  readonly unitMs?: number;                               // default POPULATION_DEFAULT_UNIT_MS
}

export interface InputReadout {
  pressStarted(now: number): void;
  pressCancelled(now: number): void;
  unmount(): void;
}

export function mountInputReadout(container: HTMLElement, options: InputReadoutOptions): InputReadout;
```

Markup (rendered into the container):

```html
<div class="input-readout">
  <p class="input-readout__current">
    <span class="input-readout__label">Current letter:</span>
    <span class="input-readout__symbols" data-role="current">none yet</span>
  </p>
  <p class="input-readout__groups">
    <span class="input-readout__label">Recent:</span>
    <span data-role="groups"></span>
  </p>
  <div class="gap-progress" aria-hidden="true">
    <div class="gap-progress__track">
      <div class="gap-progress__fill" data-role="fill"></div>
      <span class="gap-progress__mark" style="--mark: calc(3 / 7)">letter</span>
      <span class="gap-progress__mark" style="--mark: 1">word</span>
    </div>
  </div>
  <p class="input-readout__status" data-role="status">Ready</p>
  <p class="visually-hidden" aria-live="polite" data-role="live"></p>
</div>
```

The marker positions are computed from `letterCommitUnits / wordCommitUnits` when rendering, not
hard-coded. Markers are positioned with `transform: translateX(...)` relative to the track; the
fill uses `transform-origin: left; transform: scaleX(wordProgress)`. Both are compositor-only.
Styles go in `input-readout.css`, imported by the component.

Behavior:

- Owns one `GapTracker` (`unitMs` default `POPULATION_DEFAULT_UNIT_MS`) and one `SymbolDraft`.
- Bus subscription: for each event, `commits = tracker.observe(event)`; apply commits; then if
  `symbolForInputId(event.inputId)` is non-null, `draft.add(symbol)`. Events from `key-single` and
  `sim-impairment` update the tracker but add no symbol (their symbol is classified later). Then
  render and ensure the frame loop is running.
- `pressStarted(now)`: apply `tracker.pressStarted(now)` commits, render status "Pressing", ensure
  the loop runs.
- `pressCancelled(now)`: `tracker.pressCancelled(now)`, ensure the loop runs.
- Frame loop: `snapshot = tracker.advance(now())`; apply `snapshot.commits` in order; update fill
  transform and status; request another frame unless `snapshot.phase === 'idle'`.
- Applying a letter commit: `group = draft.commitLetter()`; if non-null, live text = `Letter ended:
  ${spoken(group)}.` where `spoken` maps `.` → "dot", `-` → "dash", joined with spaces.
- Applying a word commit: `draft.commitWord()`; live text = `Word ended.`. If both commits arrive
  together, the live region receives the letter text and then the word text appended in one string
  (`"Letter ended: dot dash. Word ended."`) so the polite region does not drop the first message.
- Glyph rendering: `.` → `·`, `-` → `−`, joined with spaces. Empty current group → "none yet".
- Status text by phase: `pressing` → "Pressing", `open` → "Letter open", `letter` → "Letter ended,
  word ends soon", `idle` → "Ready".
- `unmount()`: cancel the pending frame, unsubscribe from the bus, clear the container.

### UI: `src/ui/components/debug-panel.ts`

```ts
export function isDebugMode(search: string): boolean;

export interface DebugPanel {
  discarded(inputId: InputId, reason: DiscardReason, now: number): void;
  unmount(): void;
}

export function mountDebugPanel(
  container: HTMLElement,
  options: { readonly bus: EventBus<InputEvent>; readonly log?: (...args: unknown[]) => void },
): DebugPanel;
```

- Renders `<details class="debug-panel"><summary>Debug: raw input events</summary><ol
  data-role="rows"></ol></details>`.
- Bus listener: increments an index, computes `gap = lastRelease === null ? '—' :
  event.timestamp − lastRelease`, sets `lastRelease = timestamp + duration`, appends a row with
  index, `timestamp` (ms, 1 decimal), `duration` (ms, 1 decimal), `inputId`, and gap; calls
  `log('[input]', event)` (default `console.debug`). This listener is the console subscriber that
  verifies the bus end to end.
- `discarded(...)` appends a row "discarded (reason) on inputId at t ms".
- Rows are trimmed to the last 50 by removing the oldest `<li>`.
- Rows are built with `textContent`, never `innerHTML`, although no user text is involved.
- `unmount()`: unsubscribe and remove the `<details>` element.

## Data Models

| Model | Fields | Invariants |
|---|---|---|
| `InputEvent` | `timestamp: number`, `duration: number`, `inputId: InputId` (all readonly) | `timestamp` finite; `duration` finite and ≥ 1; no other fields; frozen |
| `InputId` | `'key-dot' \| 'key-dash' \| 'key-single' \| 'sim-impairment'` | closed union |
| `SilenceCommit` | `kind: 'letter' \| 'word'`, `at: number` | `at = lastRelease + k·u` with `k` the configured units |
| `GapSnapshot` | `phase`, `silenceMs`, `letterProgress`, `wordProgress`, `commits` | `silenceMs ≥ 0`; progress values in [0, 1]; `wordProgress ≤ letterProgress`; commits ordered letter before word |
| Gap tracker state (internal) | `unitMs`, `lastRelease \| null`, `active ≥ 0`, `letterDone`, `wordDone` | `wordDone ⇒ letterDone`; `active` never negative |
| `SymbolDraftSnapshot` | `current: MorseSymbol[]`, `groups: string[]` | each group is a non-empty string over `{.,-}` or exactly `/`; `groups.length ≤ maxGroups`; no two adjacent `/`; first group is never `/` unless older groups were trimmed |
| `PressOutcome` | `released` with `event`, or `discarded` with `reason` | exactly one outcome per accepted press start (except on detach) |
| Press-key active state (internal) | pointer `{ pointerId, start }` or key `{ key, start }`, or `null` | at most one active press per attached element |
| Debug row | index, timestamp, duration, inputId, gap; or discard reason | at most 50 rows retained |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Properties were derived from the prework analysis and then consolidated so each one checks
something the others do not. Criteria that concern CSS, wiring, or single browser behaviors are
covered by example and integration tests in the Testing Strategy instead.

### Property 1: Event factory is total and exact

*For any* `pressAt` and `releaseAt` drawn from doubles (including `NaN`, `±Infinity`, negative
values, and `releaseAt < pressAt`) and any `InputId`, `createInputEvent(pressAt, releaseAt, id)`
returns `null` if and only if `pressAt` or `releaseAt` is non-finite; otherwise it returns an
object whose own keys are exactly `timestamp`, `duration`, `inputId`, with `timestamp === pressAt`,
`inputId === id`, `duration === Math.max(1, releaseAt − pressAt)`, and `duration ≥ 1`.

**Validates: Requirements 1.1, 1.3, 1.4, 1.5, 2.4**

### Property 2: InputId guard matches the closed set

*For any* value `x` (from `fc.anything()` mixed with near-miss strings such as `'Key-Dot'`,
`'key-dot '`, `'key'`), `isInputId(x)` is true if and only if `x` is one of `'key-dot'`,
`'key-dash'`, `'key-single'`, `'sim-impairment'`.

**Validates: Requirements 1.2, 1.6**

### Property 3: Every event reaches every subscriber in order, exactly once, despite throwing listeners

*For any* list of listeners where each listener is randomly marked as throwing or not, and any
sequence of events, publishing the events in order results in each listener's received log
equalling the full event sequence in order; `publish` never throws; and `onListenerError` is called
exactly once per (throwing listener, event) pair with that error and event, in delivery order.

**Validates: Requirements 4.1, 5.1, 5.2, 5.3**

### Property 4: Subscription changes match a snapshot model

*For any* sequence of operations drawn from subscribe (possibly re-subscribing a function already
subscribed), unsubscribe (possibly calling the same unsubscribe more than once), publish, and
"publish with listener-side actions" (a listener that subscribes or unsubscribes others while
handling the event), the set of deliveries and the value of `size` after each step equal those of
a reference model in which each publish delivers to the subscription list as it was when publish
began, each subscribe adds one independent subscription, and each unsubscribe removes its own
subscription once.

**Validates: Requirements 4.2, 4.3, 6.1, 6.2, 6.3**

### Property 5: Silence commits are exact, ordered, and once-only

*For any* unit `u` in [20, 2000] ms, commit units `(L, W)` with `0 < L < W` (including the
defaults 3 and 7), a completed event observed by the tracker, and any non-decreasing sequence of
`advance` times (some earlier than the release), the concatenated commits contain at most one
`letter` and at most one `word`; any `letter` precedes any `word`; a `letter` commit exists exactly
when the last time is ≥ `lastRelease + L·u` and has `at === lastRelease + L·u`; a `word` commit
exists exactly when the last time is ≥ `lastRelease + W·u` and has `at === lastRelease + W·u`; and
each snapshot satisfies `silenceMs === max(0, now − lastRelease)` (0 once the word has committed in
an earlier call), `letterProgress === clamp(silenceMs / (L·u), 0, 1)`,
`wordProgress === clamp(silenceMs / (W·u), 0, 1)`, and phase `open` before the letter commit,
`letter` after only the letter commit, `idle` after the word commit.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.7, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6**

### Property 6: Commits do not depend on sampling granularity

*For any* unit, observed event, and final time `T`, and *for any* non-decreasing sequence of
intermediate times in `[lastRelease − u, T]`, the concatenation of commits from advancing through
the intermediate times and then `T` equals the commits from a single `advance(T)` on a fresh
tracker given the same event.

**Validates: Requirements 7.8, 9.1**

### Property 7: No commits while a press is active; cancel resumes the original deadlines

*For any* observed event, any time `p ≥ lastRelease` at which `pressStarted(p)` is called, any
non-decreasing advance times after `p` while the press is active, a `pressCancelled(c)` at some
`c ≥ p`, and any later advance times, every snapshot during the active press has phase `pressing`
and no commits; and the commits returned by `pressStarted(p)` plus those after the cancel equal
exactly the commits a tracker that never saw the press would return for the same final time, with
the same `at` values.

**Validates: Requirements 9.1, 9.2, 9.3**

### Property 8: Simulated streams commit from `observe` alone

*For any* unit and any sequence of well-formed events with strictly increasing timestamps and
non-negative gaps (no `pressStarted` calls), the commits returned by `observe(event_k)` are
exactly the letter/word deadlines of the previous release that fall at or before
`event_k.timestamp`, in letter-then-word order; and after each `observe`, a following
`advance(event_k.timestamp + event_k.duration)` reports phase `open` with no commits.

**Validates: Requirements 9.4, 9.5**

### Property 9: Invalid units are rejected without changing state

*For any* value drawn from `NaN`, `±Infinity`, 0, negative numbers, and *for any* valid prior unit,
`setUnitMs(value)` returns `false` and `unitMs` keeps its prior value; *for any* finite positive
value, `setUnitMs` returns `true` and later commit `at` values use the new unit.

**Validates: Requirements 10.1, 10.2**

### Property 10: Symbol draft matches a reference model

*For any* `maxGroups` in [1, 20] and any sequence of `add('.' | '-')`, `commitLetter()`, and
`commitWord()` operations, `snapshot()` equals a straightforward reference model (unbounded arrays
then trimmed to the last `maxGroups`), and the snapshot always satisfies: `groups.length ≤
maxGroups`; every group is a non-empty string over `.` and `-`, or exactly `/`; no two adjacent
groups are both `/`; and `commitLetter()` returns the committed group or `null` when `current` was
empty.

**Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.7**

### Property 11: Pointer interleavings yield one active press and matched events

*For any* sequence of `pointerdown`, `pointerup`, and `pointercancel` events across pointer ids
1 to 4 on one attached key, dispatched with a strictly increasing injected clock, the adapter's
behavior equals a reference model in which the first `pointerdown` while idle is accepted, every
other pointer's events are ignored while a press is active, the accepted pointer's `pointerup`
publishes one event and returns to idle, and its `pointercancel` publishes nothing and returns to
idle. In particular: at most one press is active at any time; the number of published events
equals the number of accepted down/up pairs; every published `duration ≥ 1`; every published
`timestamp` equals the clock value at the accepted `pointerdown`; and `onPressStart`/`onPressEnd`
calls alternate, one `onPressEnd` per accepted start.

**Validates: Requirements 14.1, 14.5, 15.1, 16.1, 16.6**

### Property 12: Rapid tapping loses and duplicates nothing

*For any* `N` in [1, 200] and any per-tap press durations and gaps in [0, 40] ms (including zero
gaps between one tap's `pointerup` and the next `pointerdown`, and alternating pointer ids or
alternating pointer and keyboard presses), driving `N` non-overlapping press/release pairs through
one attached key publishes exactly `N` events, in press order, with non-decreasing timestamps and
every `duration ≥ 1`.

**Validates: Requirements 15.3, 17.2**

## Error Handling

Live input never throws. Construction-time programming errors throw `RangeError`.

| Situation | Where | Handling |
|---|---|---|
| Non-finite `pressAt` / `releaseAt` | `createInputEvent` | returns `null`; adapter publishes nothing and reports a `timeout` discard |
| Release earlier than press, or equal | `createInputEvent` | duration clamped to 1 |
| Listener throws | `EventBus.publish` | caught; `onListenerError(error, event)`; remaining listeners run; `publish` returns normally |
| `onListenerError` itself throws | `EventBus.publish` | swallowed; remaining listeners run |
| Unsubscribe called twice | `EventBus` | no-op |
| Invalid `unitMs` / commit units at construction | `createGapTracker` | `RangeError` |
| Invalid unit at run time | `setUnitMs` | returns `false`; unit unchanged |
| `now` earlier than last release | `advance` | `silenceMs` 0, no commits |
| `observe` with no active press | `advance` | active count stays at 0 (simulated streams) |
| `pressCancelled` with no active press | gap tracker | active count stays at 0 |
| Invalid `maxGroups` | `createSymbolDraft` | `RangeError` |
| `setPointerCapture` missing or throws | press-key adapter | skipped; press continues (window `blur`, `pointercancel`, and the watchdog still bound the press) |
| `pointercancel`, lost capture, blur, hidden, > `maxPressMs` | press-key adapter | DISCARD: no event, state and watchdog cleared, `onPressEnd({ kind: 'discarded', reason })` |
| Secondary touch or key while a press is active | press-key adapter | ignored, including its later up/cancel |
| `navigator.vibrate` missing (iOS Safari) or throws | `hapticTick` | returns `false`; visual acknowledgment is complete on its own |
| Missing view slot element | Talk `mount` | throws `Error` naming the slot (template bug, caught by tests) |
| `requestAnimationFrame` paused in a background tab | input readout | next frame catches up; commits carry exact deadline `at` values |

## Testing Strategy

### Tooling

- Vitest 5, always `vitest --run` (`npm test`).
- fast-check 4 for property tests. Each property test runs at least 100 iterations
  (`numRuns: 100` or more) with a fixed seed passed in `fc.assert(..., { seed, numRuns })`. The seed
  is a named constant in the test file and is printed in the test title (for example
  `property 5 (seed 0x5eed0005)`) so a failure is reproducible (Law 5). fast-check's failure report
  also includes the seed and path.
- Core tests (`src/core/input/*.test.ts`) run in Node, the default environment.
- Adapter and UI tests start with `// @vitest-environment happy-dom`, inject a fake clock
  (`now: () => t`), and use Vitest fake timers for the watchdog. Pointer events are dispatched as
  `PointerEvent` with explicit `pointerId`, `pointerType`, and `button`.
- Each property test carries a tag comment:
  `// Feature: input-abstraction-layer, Property N: <property title>`.
- Each correctness property is implemented by one property-based test.

### Property tests

| Property | File |
|---|---|
| 1 Event factory is total and exact | `src/core/input/types.test.ts` |
| 2 InputId guard matches the closed set | `src/core/input/types.test.ts` |
| 3 Delivery despite throwing listeners | `src/core/input/bus.test.ts` |
| 4 Subscription changes match a snapshot model | `src/core/input/bus.test.ts` |
| 5 Silence commits are exact, ordered, once-only | `src/core/input/gap-tracker.test.ts` |
| 6 Commits do not depend on sampling granularity | `src/core/input/gap-tracker.test.ts` |
| 7 No commits while pressing; cancel resumes deadlines | `src/core/input/gap-tracker.test.ts` |
| 8 Simulated streams commit from `observe` alone | `src/core/input/gap-tracker.test.ts` |
| 9 Invalid units are rejected | `src/core/input/gap-tracker.test.ts` |
| 10 Symbol draft matches a reference model | `src/core/input/symbol-draft.test.ts` |
| 11 Pointer interleavings | `src/adapters/input/pointer-key.test.ts` |
| 12 Rapid tapping | `src/adapters/input/pointer-key.test.ts` |

Generators for gap-tracker properties use integer-valued milliseconds and units, so
`lastRelease + k·u` is exact in floating point and `at` can be compared with `===`.

### Example and edge-case unit tests

- **types:** `symbolForInputId` for all four ids; `POPULATION_DEFAULT_UNIT_MS === 150`; returned
  events are frozen.
- **gap tracker:** defaults 3/7; fresh tracker is `idle` with no commits; one large jump returns
  `[letter, word]`; a 6u gap followed by a press yields only a letter commit (lower-bound behavior);
  `setUnitMs` mid-silence moves the pending deadline; constructor `RangeError` cases.
- **symbol draft:** snapshot returns copies (mutating them leaves the draft unchanged);
  `maxGroups` `RangeError`.
- **clock:** `monotonicNow()` returns `performance.now()` (spy).
- **press-key adapter:** pointer capture called, missing, and throwing; non-primary mouse button
  ignored; `preventDefault` on `pointerdown`; `onPressStart` called synchronously with start time;
  `click` produces no event; `contextmenu` prevented; each discard reason (`pointercancel`,
  `lostpointercapture` before up, `blur`, `hidden`, `timeout` via fake timers) publishes nothing
  and reports its reason; `lostpointercapture` after `pointerup` is ignored; Space and Enter
  keydown/keyup produce one event with the measured duration; `repeat` keydown ignored;
  `preventDefault` on Space/Enter; a pointer press during a key press is ignored; Dot and Dash keys
  overlap independently; detach removes listeners (later events do nothing) and silently discards an
  active press.
- **haptics:** `vibrate` present (called with 15, returns true), absent (false), throwing (false).
- **shell:** `mount` called with the view root and ctx; cleanup called once when the view is
  retired and on shell unmount; `mountShell(document)` without ctx still works.
- **views:** `views.test.ts` uses `VIEWS[id].render()`; Talk markup has the three slots; Calibrate
  still renders the placeholder keys.
- **morse keys:** two `<button type="button">` with `·`/"DOT" and `−`/"DASH"; `data-pressed` set
  inside the press-start callback and cleared on release and on discard; `haptic` stub called on
  press start; with `haptic` returning `false`, `data-pressed` is still set; detach stops events.
- **input readout:** manual frame queue and fake clock. `key-dot` event shows `·`; "none yet" when
  empty; letter commit moves the group to "Recent" and announces "Letter ended: dot dash."; word
  commit announces "Word ended."; no live-region change on press start or release; status text for
  all four phases; fill `transform` equals `scaleX(wordProgress)`; markers labelled "letter" and
  "word"; progress bar `aria-hidden="true"`; frames stop when idle and restart on the next press;
  `sim-impairment` events update the tracker but add no symbol; unmount cancels the frame and
  unsubscribes (`bus.size` drops).
- **debug panel:** `isDebugMode('?debug')` true, `''` and `'?debugx=1'` false; rows show index,
  timestamp, duration, inputId, and gap; discard rows show the reason; 60 events leave 50 rows;
  injected `log` called per event; unmount unsubscribes and removes the `<details>`.
- **tokens:** `--color-on-accent` against `--color-accent-primary-press` and
  `--color-accent-secondary-press` meets 4.5:1 (added to `tokens.test.ts` using the existing
  contrast helper).

### Integration test

`src/ui/talk.integration.test.ts` (`happy-dom`): set `location` to `/#/talk` (no `?debug`), mount
the shell with a test bus, subscribe a recorder, press DOT then DASH (pointer down/up with an
injected clock or real timing), and assert:

- exactly two bus events with `inputId` `key-dot` then `key-dash`;
- the readout's current group shows `· −`;
- no `.debug-panel` element exists.

A second case with `?debug` asserts the panel exists and lists both events.

### Static checks

- `npm run lint`: Biome's `src/core/**` override blocks adapter/UI imports and browser globals.
  `console` is added to its `deniedGlobals` list so the "no console in core" rule is enforced, not
  just stated.
- `npm run typecheck`: `tsconfig.core.json` has no DOM types, so any DOM use in
  `src/core/input/` fails to compile.

### Why PBT applies here and not everywhere

The core modules are pure state machines and functions with large input spaces (arbitrary times,
units, operation orders), so properties find ordering and boundary bugs that examples miss. The
pointer adapter's guard logic is also a state machine and is tested with properties against a
model, using a fake clock in happy-dom. CSS, layout, focus rings, and single-shot browser
behaviors (capture, blur, vibration) are covered by example tests and later accessibility audits
instead.

## Downstream notes

- **Adaptive normalizer:** calls `tracker.setUnitMs(û)` as its unit estimate changes, so silence
  deadlines and the gap-progress bar follow the user's learned rhythm. The readout currently owns
  the tracker; the normalizer work will lift the tracker (or a unit source) into the Talk mount
  composition so both share it.
- **Decoding stages** (codec, normalizer, beam decoder, session) subscribe to `ctx.inputBus`. They
  read the measured gap from consecutive events and classify it with their own thresholds; the gap
  tracker's commits are lower-bound silence signals for the final letter and word only.
- **One-key mode** is a new `attachPressKey` call with `inputId: 'key-single'` on one large key. No
  change to `InputEvent`, the bus, the gap tracker, or the press-key adapter is needed;
  `symbolForInputId('key-single')` already returns `null`, so the readout leaves symbol
  classification to the normalizer.
- **Simulator** output uses the same `InputEvent` shape with `inputId: 'sim-impairment'` (or
  `key-dot`/`key-dash` in 2-key mode) and can drive `GapTracker.observe` directly in Node.
- **Calibration screen** keys remain placeholders until calibration is built; it will reuse
  `mountMorseKeys`.
- **Debug panel** stays behind `?debug`; it can later also render the simulator's clean-versus-
  perturbed overlay data.

## Changes after this spec was built

This spec covers the input layer and the two-key Talk screen as first built. Later work changed a
few things it describes. The code is authoritative; these are the differences that matter.

- **Haptic tick moved.** It lives in `src/adapters/haptics/tick.ts` (the folder also holds the reply
  vibration player and the optional tone). The signature is
  `hapticTick(nav = globalThis.navigator, ms = 15): boolean`, and it returns `vibrate(ms) !== false`,
  so a browser that refuses the call also gives `false`.
- **`MountContext` has more in it.** It is `{ inputBus, session, services? }`, where `session` is the
  saved conversation and settings store and `services` is a test seam for speech, the vibration
  player, the predictor, and the clock. `src/main.ts` calls `mountShell(document, { inputBus, session })`.
  `mountShell(document)` without a context still works, and builds an in-memory session.
- **The bus now has a decoder on it.** Talk subscribes a streaming normalizer and beam decoder
  (`src/core/decoder/stream.ts`) to the same bus. This spec's statement that it does not decode
  Morse is true of this spec's scope, not of the app.
- **The silence tracker's unit is set once.** `createGapTracker` gets the profile unit when Talk
  mounts. Nothing calls `setUnitMs` on it while Talk is open, so a unit learned during a session
  affects silence deadlines only after Talk is opened again. The decoder itself adapts live.
- **Talk is much bigger.** It also holds the spoken-output banner, draft view, suggestion strip,
  transcript, reply form, haptic panel, and (with `?demo`) the demo panel. None of that changes the
  key, readout, or debug-panel contracts described here.
