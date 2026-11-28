import {
  assertPredictionInput,
  MIN_PREDICTION_CHARS,
  type PredictionInput,
} from '../../core/predict';
import { PredictionError, type PredictionErrorKind } from './errors';
import type { Transport } from './transports';

/**
 * Suggestion requests that can never hold up the tapping:
 * - debounced (default 400 ms after the last trigger) and skipped for fewer than 2 characters;
 * - a newer request aborts the one in flight, and a stale answer is ignored;
 * - a hard timeout (default 2500 ms) aborts a slow request;
 * - offline, or no relay or key, becomes a plain state the UI can show, never an error.
 */

export type PredictorState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly suggestions: readonly string[] }
  | { readonly kind: 'none' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'unavailable'; readonly reason: PredictionErrorKind };

export interface Predictor {
  /** Ask for suggestions for this input, or pass null to cancel and clear. */
  request(input: PredictionInput | null): void;
  readonly state: PredictorState;
  subscribe(listener: (state: PredictorState) => void): () => void;
  dispose(): void;
}

export interface PredictorOptions {
  transport: Transport;
  isOnline: () => boolean;
  debounceMs?: number;
  timeoutMs?: number;
  minChars?: number;
  setTimer?: (cb: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

export function createPredictor(options: PredictorOptions): Predictor {
  const { transport, isOnline } = options;
  const debounceMs = options.debounceMs ?? 400;
  const timeoutMs = options.timeoutMs ?? 2500;
  const minChars = options.minChars ?? MIN_PREDICTION_CHARS;
  const setTimer =
    options.setTimer ?? ((cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number);
  const clearTimer = options.clearTimer ?? ((id) => globalThis.clearTimeout(id));

  let state: PredictorState = { kind: 'idle' };
  let seq = 0;
  let debounce: number | null = null;
  let timeout: number | null = null;
  let controller: AbortController | null = null;
  const listeners = new Set<(s: PredictorState) => void>();

  const set = (s: PredictorState): void => {
    state = s;
    for (const l of [...listeners]) l(s);
  };
  const stopWork = (): void => {
    if (debounce !== null) clearTimer(debounce);
    if (timeout !== null) clearTimer(timeout);
    debounce = timeout = null;
    controller?.abort();
    controller = null;
  };

  const run = (input: PredictionInput, mine: number): void => {
    debounce = null;
    const ctl = new AbortController();
    controller = ctl;
    let timedOut = false;
    timeout = setTimer(() => {
      timedOut = true;
      ctl.abort();
    }, timeoutMs);
    set({ kind: 'loading' });
    transport(input, ctl.signal)
      .then((list) => {
        if (mine !== seq) return;
        stopWork();
        set(list.length ? { kind: 'ready', suggestions: list } : { kind: 'none' });
      })
      .catch((e: unknown) => {
        if (mine !== seq) return; // a newer request replaced this one
        stopWork();
        const kind: PredictionErrorKind = timedOut
          ? 'timeout'
          : e instanceof PredictionError
            ? e.kind
            : 'upstream';
        set(kind === 'offline' ? { kind: 'offline' } : { kind: 'unavailable', reason: kind });
      });
  };

  return {
    request(input) {
      stopWork();
      seq += 1;
      const mine = seq;
      if (!input) return set({ kind: 'idle' });
      const safe = assertPredictionInput(input); // Law 1: refuse anything but decoded text
      if (safe.utterance.replace(/\s/g, '').length < minChars) return set({ kind: 'idle' });
      if (!isOnline()) return set({ kind: 'offline' });
      debounce = setTimer(() => run(safe, mine), debounceMs);
    },
    get state() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      seq += 1;
      stopWork();
      listeners.clear();
    },
  };
}
