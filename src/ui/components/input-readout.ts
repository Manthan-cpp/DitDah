import { type Clock, monotonicNow } from '../../adapters/clock';
import {
  createGapTracker,
  createSymbolDraft,
  type EventBus,
  type GapPhase,
  type GapSnapshot,
  type InputEvent,
  POPULATION_DEFAULT_UNIT_MS,
  type SilenceCommit,
  symbolForInputId,
} from '../../core/input';

export interface InputReadoutOptions {
  bus: EventBus<InputEvent>;
  now?: Clock;
  raf?: (cb: () => void) => number;
  cancelRaf?: (id: number) => void;
  unitMs?: number;
  /** Called for every letter or word silence deadline, so the live decoder can flush on silence. */
  onSilenceCommit?: (commit: SilenceCommit) => void;
  /** Optional idle prompt override (e.g. "Ready. Tap Dit or Dah."). */
  idleStatus?: string;
}

export interface InputReadout {
  pressStarted(now: number): void;
  pressCancelled(now: number): void;
  setUnitMs(unitMs: number): void;
  unmount(): void;
}

const STATUS: Readonly<Record<GapPhase, string>> = {
  idle: 'Ready. Tap DOT or DASH.',
  pressing: 'Pressing…',
  open: 'Letter open. Pause to end it.',
  letter: 'Letter ended. Pause longer to end the word.',
};

const glyphs = (symbols: string): string =>
  [...symbols].map((s) => (s === '.' ? '·' : s === '-' ? '−' : s)).join(' ');
const spoken = (group: string): string =>
  [...group].map((s) => (s === '.' ? 'dot' : 'dash')).join(' ');

/**
 * Live readout of raw two-key input: the symbols of the letter in progress, recent committed
 * groups, and a gap-progress bar toward the letter (3u) and word (7u) silence deadlines. It
 * never decodes letters. Screen readers hear only commits, not every tap.
 */
export function mountInputReadout(
  container: HTMLElement,
  options: InputReadoutOptions,
): InputReadout {
  const win = container.ownerDocument.defaultView;
  if (!win) throw new Error('mountInputReadout needs a window');
  const {
    bus,
    now = monotonicNow,
    raf = (cb) => win.requestAnimationFrame(cb),
    cancelRaf = (id) => win.cancelAnimationFrame(id),
    unitMs = POPULATION_DEFAULT_UNIT_MS,
  } = options;

  const tracker = createGapTracker({ unitMs });
  const draft = createSymbolDraft();
  const letterAt = tracker.letterCommitUnits / tracker.wordCommitUnits;

  container.innerHTML = `
    <div class="input-readout">
      <p class="input-readout__row">
        <span class="input-readout__label">Current letter:</span>
        <span class="input-readout__symbols" data-part="current"></span>
      </p>
      <p class="input-readout__row">
        <span class="input-readout__label">Recent (not decoded yet):</span>
        <span class="input-readout__groups" data-part="groups"></span>
      </p>
      <div class="gap-bar" aria-hidden="true">
        <div class="gap-bar__fill" data-part="fill"></div>
        <span class="gap-bar__marker" style="--at: ${letterAt * 100}%"></span>
        <span class="gap-bar__marker" style="--at: 100%"></span>
        <span class="gap-bar__label gap-bar__label--letter" style="--at: ${letterAt * 100}%">letter</span>
        <span class="gap-bar__label gap-bar__label--word" style="--at: 100%">word</span>
      </div>
      <p class="input-readout__status" data-part="status"></p>
      <p class="visually-hidden" aria-live="polite" data-part="live"></p>
    </div>`;
  const part = (name: string): HTMLElement => {
    const el = container.querySelector<HTMLElement>(`[data-part="${name}"]`);
    if (!el) throw new Error(`readout part ${name} missing`);
    return el;
  };
  const currentEl = part('current');
  const groupsEl = part('groups');
  const fillEl = part('fill');
  const statusEl = part('status');
  const liveEl = part('live');

  const applyCommits = (commits: readonly SilenceCommit[]): void => {
    const said: string[] = [];
    for (const c of commits) {
      options.onSilenceCommit?.(c);
      if (c.kind === 'letter') {
        const group = draft.commitLetter();
        if (group) said.push(`Letter ended: ${spoken(group)}.`);
      } else {
        draft.commitWord();
        said.push('Word ended.');
      }
    }
    if (said.length) liveEl.textContent = said.join(' ');
  };

  const render = (snap: GapSnapshot): void => {
    const { current, groups } = draft.snapshot();
    currentEl.textContent = current.length ? glyphs(current.join('')) : 'none yet';
    groupsEl.textContent = groups.length ? groups.map(glyphs).join('   ') : 'none yet';
    fillEl.style.transform = `scaleX(${snap.wordProgress})`;
    statusEl.textContent =
      snap.phase === 'idle' && options.idleStatus ? options.idleStatus : STATUS[snap.phase];
    container.dataset.phase = snap.phase;
  };

  let frameId: number | null = null;
  const frame = (): void => {
    frameId = null;
    const snap = tracker.advance(now());
    applyCommits(snap.commits);
    render(snap);
    if (snap.phase !== 'idle') frameId = raf(frame);
  };
  const ensureLoop = (): void => {
    if (frameId === null) frameId = raf(frame);
  };
  const refresh = (t: number): void => {
    const snap = tracker.advance(t);
    applyCommits(snap.commits);
    render(snap);
    ensureLoop();
  };

  const unsubscribe = bus.subscribe((event) => {
    applyCommits(tracker.observe(event));
    const symbol = symbolForInputId(event.inputId);
    if (symbol) draft.add(symbol);
    refresh(event.timestamp + event.duration);
  });

  render(tracker.advance(now()));

  return {
    pressStarted(t) {
      applyCommits(tracker.pressStarted(t));
      refresh(t);
    },
    pressCancelled(t) {
      applyCommits(tracker.pressCancelled(t));
      refresh(t);
    },
    setUnitMs(nextUnitMs) {
      if (tracker.setUnitMs(nextUnitMs)) render(tracker.advance(now()));
    },
    unmount() {
      unsubscribe();
      if (frameId !== null) cancelRaf(frameId);
      frameId = null;
      container.innerHTML = '';
    },
  };
}
