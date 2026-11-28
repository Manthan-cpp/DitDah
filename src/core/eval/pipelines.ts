import { morseToText } from '../codec/text-codec';
import {
  BASELINE_UNIT_MS,
  classificationsToMorse,
  classifyGap,
  classifySymbol,
} from '../codec/timing';
import type { Classification } from '../codec/types';
import { type BeamOptions, beamDecode, stepsFromPresses } from '../decoder/beam';
import { type InputEvent, symbolForInputId } from '../input/types';
import {
  type NormalizedPress,
  type NormalizerOptions,
  normalizeStream,
} from '../normalizer/normalizer';

/** The three decoders compared by the evaluation. */
export type PipelineName = 'baseline-fixed' | 'adaptive-only' | 'adaptive+beam';
export const PIPELINES: readonly PipelineName[] = [
  'baseline-fixed',
  'adaptive-only',
  'adaptive+beam',
];

const gapAfter = (events: readonly InputEvent[], i: number): number | null => {
  const e = events[i];
  const next = events[i + 1];
  return e && next ? next.timestamp - (e.timestamp + e.duration) : null;
};

/** Fixed unit, hard thresholds. Two-key input takes the symbol from the key (Law 4). */
export function decodeBaselineFixed(
  events: readonly InputEvent[],
  unitMs = BASELINE_UNIT_MS,
): string {
  const cls: Classification[] = events.map((e, i) => {
    const g = gapAfter(events, i);
    return {
      symbol: symbolForInputId(e.inputId) ?? classifySymbol(e.duration, unitMs),
      boundary: g === null ? 'word' : classifyGap(g, unitMs),
    };
  });
  return morseToText(classificationsToMorse(cls)).text;
}

/** Most likely symbol and boundary at each step of already-normalized presses. */
export function decodeArgmax(presses: readonly NormalizedPress[]): string {
  const cls: Classification[] = presses.map((p, i) => ({
    symbol: p.symbols[0]?.symbol ?? '.',
    boundary: presses[i + 1]?.gapBefore?.[0]?.boundary ?? 'word',
  }));
  return morseToText(classificationsToMorse(cls)).text;
}

/** Beam search over already-normalized presses. */
export function decodeBeam(presses: readonly NormalizedPress[], beam: BeamOptions): string {
  return beamDecode(stepsFromPresses(presses), beam).text;
}

/** Adaptive normalizer, most likely class at each step. */
export function decodeAdaptiveOnly(
  events: readonly InputEvent[],
  options: NormalizerOptions = {},
): string {
  return decodeArgmax(normalizeStream(events, options).presses);
}

/** Adaptive normalizer feeding beam search over the trie with the character LM. */
export function decodeAdaptiveBeam(
  events: readonly InputEvent[],
  beam: BeamOptions,
  options: NormalizerOptions = {},
): string {
  return decodeBeam(normalizeStream(events, options).presses, beam);
}
