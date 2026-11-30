/**
 * Live numbers for the demo overlay. The Talk screen reports what the real pipeline is doing;
 * this only holds and announces them. Nothing here feeds back into decoding.
 */
export interface TelemetrySnapshot {
  /** The decoder's current estimate of the tapping unit (û), in ms. */
  readonly unitMs: number | null;
  readonly lastWord: string | null;
  /** 0..1 confidence of the latest decoded word. */
  readonly lastConfidence: number | null;
  /** Time the last decode step took, and the slowest step so far, in ms. */
  readonly lastDecodeMs: number | null;
  readonly worstDecodeMs: number | null;
}

export interface Telemetry {
  get(): TelemetrySnapshot;
  update(patch: Partial<TelemetrySnapshot>): void;
  recordDecode(ms: number): void;
  reset(): void;
  subscribe(listener: (snapshot: TelemetrySnapshot) => void): () => void;
}

const EMPTY: TelemetrySnapshot = Object.freeze({
  unitMs: null,
  lastWord: null,
  lastConfidence: null,
  lastDecodeMs: null,
  worstDecodeMs: null,
});

export function createTelemetry(): Telemetry {
  let snap: TelemetrySnapshot = EMPTY;
  const listeners = new Set<(s: TelemetrySnapshot) => void>();
  const set = (next: TelemetrySnapshot): void => {
    snap = next;
    for (const l of [...listeners]) l(snap);
  };
  return {
    get: () => snap,
    update: (patch) => set({ ...snap, ...patch }),
    recordDecode(ms) {
      const clean = Number.isFinite(ms) && ms >= 0 ? ms : 0;
      set({
        ...snap,
        lastDecodeMs: clean,
        worstDecodeMs: Math.max(snap.worstDecodeMs ?? 0, clean),
      });
    },
    reset: () => set(EMPTY),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
