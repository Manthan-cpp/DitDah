import { MORSE_TABLE } from '../codec/char-table';
import type { InputEvent } from '../input/types';
import { symbolForInputId } from '../input/types';
import type { CalibrationSamples } from './calibration';

/** One calibration prompt: a known letter whose taps become timing samples. */
export interface CalibrationStep {
  readonly letter: string;
  readonly code: string;
  /** Plain-language description, e.g. "three dots". */
  readonly described: string;
}

const describe = (code: string): string => {
  const dots = [...code].filter((s) => s === '.').length;
  const dashes = code.length - dots;
  const n = ['', 'one', 'two', 'three'];
  if (!dashes) return `${n[dots]} ${dots === 1 ? 'dot' : 'dots'}`;
  return `${n[dashes]} ${dashes === 1 ? 'dash' : 'dashes'}`;
};

/** Dot-heavy letters first (E, I, S), then dash-heavy (T, M, O). */
export const CALIBRATION_STEPS: readonly CalibrationStep[] = Object.freeze(
  ['E', 'I', 'S', 'T', 'M', 'O'].map((letter) => {
    const code = MORSE_TABLE[letter] as string;
    return { letter, code, described: describe(code) };
  }),
);

export interface AttemptResult {
  /** The symbols actually entered, e.g. ".-". */
  readonly entered: string;
  readonly matches: boolean;
  /** Timing samples from this attempt (meaningful only when it matches). */
  readonly samples: CalibrationSamples;
}

/**
 * Check one attempt at a step. Two-key events take the symbol from the key (Law 4). Samples are
 * press durations per key and the pauses between presses inside the letter.
 */
export function evaluateAttempt(
  step: CalibrationStep,
  events: readonly InputEvent[],
): AttemptResult {
  const entered = events.map((e) => symbolForInputId(e.inputId) ?? '?').join('');
  const dotDurations: number[] = [];
  const dashDurations: number[] = [];
  const intraGaps: number[] = [];
  events.forEach((e, i) => {
    const s = symbolForInputId(e.inputId);
    if (s === '.') dotDurations.push(e.duration);
    else if (s === '-') dashDurations.push(e.duration);
    const prev = events[i - 1];
    if (prev) intraGaps.push(e.timestamp - (prev.timestamp + prev.duration));
  });
  return {
    entered,
    matches: entered === step.code,
    samples: { dotDurations, dashDurations, intraGaps },
  };
}

export function mergeSamples(a: CalibrationSamples, b: CalibrationSamples): CalibrationSamples {
  return {
    dotDurations: [...a.dotDurations, ...b.dotDurations],
    dashDurations: [...a.dashDurations, ...b.dashDurations],
    intraGaps: [...a.intraGaps, ...b.intraGaps],
  };
}

export const EMPTY_SAMPLES: CalibrationSamples = Object.freeze({
  dotDurations: [],
  dashDurations: [],
  intraGaps: [],
});
