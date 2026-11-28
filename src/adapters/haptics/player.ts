import {
  activeAt,
  CHUNK_PAUSE_MS,
  compileSequence,
  type HapticSchedule,
  type HapticSegment,
  patternBatches,
} from '../../core/haptics/schedule';
import { type Clock, monotonicNow } from '../clock';

/**
 * Plays a reply as vibration and as an on-screen pulse from ONE timeline.
 *
 * The schedule (core/haptics) is the single source of timing. A requestAnimationFrame loop reads
 * performance.now() against it to drive the pulse and the optional tone, and the vibration is
 * sent as short patterns whose start times come from the same schedule. A pattern is never
 * longer than the browser may accept, and new patterns start at rests of 3 s or more, where a
 * few milliseconds of timer jitter cannot be felt.
 *
 * Where vibration is missing (Safari on iPhone) or refused, the pulse still plays and the player
 * reports "visual-only" and why, so the UI can say so.
 */

export type VibrationMode = 'vibration' | 'visual-only';
export type VisualOnlyReason = 'unsupported' | 'blocked';

export interface PlayerFrame {
  readonly segment: HapticSegment | null;
  readonly elapsedMs: number;
  readonly totalMs: number;
}

export type PlayerEvent =
  | { type: 'start'; schedule: HapticSchedule }
  | { type: 'frame'; frame: PlayerFrame }
  | { type: 'end'; completed: boolean }
  | { type: 'mode'; mode: VibrationMode; reason: VisualOnlyReason | null };

export interface VibrationPlayer {
  /** Play parts one after another with a rest between. Replaces anything playing. */
  play(parts: readonly string[], unitMs: number): HapticSchedule;
  stop(): void;
  readonly playing: boolean;
  readonly mode: VibrationMode;
  readonly reason: VisualOnlyReason | null;
  subscribe(listener: (event: PlayerEvent) => void): () => void;
  dispose(): void;
}

export interface PlayerOptions {
  nav?: { vibrate?: (pattern: number | number[]) => boolean } | undefined;
  now?: Clock;
  raf?: (cb: () => void) => number;
  cancelRaf?: (id: number) => void;
  setTimer?: (cb: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
  /** Follows the timeline when enabled (see tone.ts). */
  tone?: { setOn(on: boolean): void };
}

export function createVibrationPlayer(options: PlayerOptions = {}): VibrationPlayer {
  const nav = options.nav;
  const now = options.now ?? monotonicNow;
  const raf = options.raf ?? ((cb) => globalThis.requestAnimationFrame(cb));
  const cancelRaf = options.cancelRaf ?? ((id) => globalThis.cancelAnimationFrame(id));
  const setTimer =
    options.setTimer ?? ((cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number);
  const clearTimer = options.clearTimer ?? ((id) => globalThis.clearTimeout(id));
  const tone = options.tone;

  const supported = typeof nav?.vibrate === 'function';
  let mode: VibrationMode = supported ? 'vibration' : 'visual-only';
  let reason: VisualOnlyReason | null = supported ? null : 'unsupported';
  let playing = false;
  let schedule: HapticSchedule | null = null;
  let t0 = 0;
  let frameId: number | null = null;
  let timers: number[] = [];
  const listeners = new Set<(e: PlayerEvent) => void>();

  const emit = (e: PlayerEvent): void => {
    for (const l of [...listeners]) l(e);
  };

  const setMode = (m: VibrationMode, r: VisualOnlyReason | null): void => {
    if (m === mode && r === reason) return;
    mode = m;
    reason = r;
    emit({ type: 'mode', mode, reason });
  };

  const send = (pattern: readonly number[]): void => {
    if (!supported) return;
    let ok = true;
    try {
      ok = nav?.vibrate?.([...pattern]) !== false;
    } catch {
      ok = false;
    }
    // Chrome refuses vibration until the user has tapped the page.
    if (!ok) setMode('visual-only', 'blocked');
  };

  const clearAll = (): void => {
    for (const id of timers) clearTimer(id);
    timers = [];
    if (frameId !== null) cancelRaf(frameId);
    frameId = null;
  };

  const finish = (completed: boolean): void => {
    if (!playing) return;
    playing = false;
    clearAll();
    tone?.setOn(false);
    emit({ type: 'end', completed });
  };

  const frame = (): void => {
    frameId = null;
    if (!playing || !schedule) return;
    const elapsed = now() - t0;
    const done = elapsed >= schedule.totalMs;
    const segment = done ? null : activeAt(schedule, elapsed);
    tone?.setOn(segment?.on === true);
    emit({ type: 'frame', frame: { segment, elapsedMs: elapsed, totalMs: schedule.totalMs } });
    if (done) finish(true);
    else frameId = raf(frame);
  };

  return {
    play(parts, unitMs) {
      this.stop();
      const sched = compileSequence(parts, unitMs, CHUNK_PAUSE_MS);
      schedule = sched;
      if (!sched.segments.length) {
        emit({ type: 'start', schedule: sched });
        emit({ type: 'end', completed: true });
        return sched;
      }
      playing = true;
      t0 = now();
      emit({ type: 'start', schedule: sched });
      for (const batch of patternBatches(sched, undefined, CHUNK_PAUSE_MS)) {
        if (batch.startMs <= 0) send(batch.pattern);
        else {
          const wait = Math.max(0, t0 + batch.startMs - now());
          timers.push(setTimer(() => send(batch.pattern), wait));
        }
      }
      frameId = raf(frame);
      return sched;
    },
    stop() {
      if (!playing) return;
      try {
        if (supported) nav?.vibrate?.(0);
      } catch {
        // Nothing to cancel.
      }
      finish(false);
    },
    get playing() {
      return playing;
    },
    get mode() {
      return mode;
    },
    get reason() {
      return reason;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      this.stop();
      listeners.clear();
    },
  };
}
