/**
 * Canonical input event contract (system-design.md Phase 3, Law 4).
 *
 * Every physical or simulated input produces the same shape. There is deliberately no
 * button-type field: `inputId` carries channel identity, and for single-channel inputs the
 * symbol is classified from `duration` downstream.
 */

export type InputId = 'key-dot' | 'key-dash' | 'key-single' | 'sim-impairment';
export type MorseSymbol = '.' | '-';

export interface InputEvent {
  /** Monotonic ms at press start, supplied by an adapter (core never reads a clock). */
  readonly timestamp: number;
  /** Release minus press, in ms, clamped to at least 1. */
  readonly duration: number;
  readonly inputId: InputId;
}

/** Population-default base unit (one dot) in ms, used until calibration or adaptation. */
export const POPULATION_DEFAULT_UNIT_MS = 150;

const INPUT_IDS: ReadonlySet<string> = new Set<InputId>([
  'key-dot',
  'key-dash',
  'key-single',
  'sim-impairment',
]);

export function isInputId(x: unknown): x is InputId {
  return typeof x === 'string' && INPUT_IDS.has(x);
}

/**
 * Build an event from press and release times. Returns null for non-finite times so a broken
 * clock can never put NaN or Infinity on the bus.
 */
export function createInputEvent(
  pressAt: number,
  releaseAt: number,
  inputId: InputId,
): InputEvent | null {
  if (!Number.isFinite(pressAt) || !Number.isFinite(releaseAt)) return null;
  return Object.freeze({ timestamp: pressAt, duration: Math.max(1, releaseAt - pressAt), inputId });
}

/**
 * Law 4: in two-key mode the key decides the symbol. Single-channel inputs return null; their
 * symbol is classified from duration by the normalizer. This is channel identity, not a Morse
 * character table.
 */
const SYMBOL_BY_INPUT: Readonly<Record<InputId, MorseSymbol | null>> = Object.freeze({
  'key-dot': '.',
  'key-dash': '-',
  'key-single': null,
  'sim-impairment': null,
});

export function symbolForInputId(id: InputId): MorseSymbol | null {
  return SYMBOL_BY_INPUT[id];
}
