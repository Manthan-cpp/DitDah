import { POPULATION_DEFAULT_UNIT_MS } from '../input/types';
import { MORSE_TABLE } from './char-table';
import { morseToText, normalize } from './text-codec';
import type { Boundary, Classification, DecodeReport, MorseSymbol, TimingElement } from './types';

/** Fixed baseline unit (one dot). Same constant as the input layer's population default. */
export const BASELINE_UNIT_MS = POPULATION_DEFAULT_UNIT_MS;

/** ITU-R M.1677-1 element lengths, in units. */
export const ITU_UNITS = Object.freeze({ dot: 1, dash: 3, intra: 1, letter: 3, word: 7 });

/** Fixed-baseline midpoints, in units: press < 2u is a dot; gap < 2u intra, < 5u letter, else word. */
export const SYMBOL_THRESHOLD_U = 2.0;
export const LETTER_GAP_THRESHOLD_U = 2.0;
export const WORD_GAP_THRESHOLD_U = 5.0;

/** The intended symbols and boundaries of a text (ground truth). The last boundary is a word end. */
export function intendedClassifications(text: string): Classification[] {
  const out: Classification[] = [];
  const words = normalize(text)
    .split(' ')
    .map((w) => [...w].map((ch) => MORSE_TABLE[ch]).filter((code): code is string => !!code))
    .filter((w) => w.length > 0);
  for (const letters of words) {
    for (const [li, code] of letters.entries()) {
      for (let si = 0; si < code.length; si++) {
        const boundary: Boundary =
          si < code.length - 1 ? 'intra' : li < letters.length - 1 ? 'letter' : 'word';
        out.push({ symbol: code[si] as MorseSymbol, boundary });
      }
    }
  }
  return out;
}

const GAP_UNITS: Readonly<Record<Boundary, number>> = { intra: 1, letter: 3, word: 7 };

/** Ideal ITU timing for a text, scaled by `unitMs`. The final gap is a word gap. */
export function encodeTiming(text: string, unitMs: number = BASELINE_UNIT_MS): TimingElement[] {
  return intendedClassifications(text).map((c) => ({
    duration: (c.symbol === '.' ? ITU_UNITS.dot : ITU_UNITS.dash) * unitMs,
    gap: GAP_UNITS[c.boundary] * unitMs,
  }));
}

export function classifySymbol(durationMs: number, unitMs: number): MorseSymbol {
  return durationMs < SYMBOL_THRESHOLD_U * unitMs ? '.' : '-';
}

export function classifyGap(gapMs: number, unitMs: number): Boundary {
  if (gapMs < LETTER_GAP_THRESHOLD_U * unitMs) return 'intra';
  if (gapMs < WORD_GAP_THRESHOLD_U * unitMs) return 'letter';
  return 'word';
}

/**
 * Fixed-unit classifier: each press becomes a symbol and its following gap a boundary. The
 * end of input is a terminal word boundary, so the last letter always commits. Kept separate
 * from trie lookup so the adaptive normalizer can replace only this stage.
 */
export function classifyTiming(
  elements: readonly TimingElement[],
  unitMs: number,
): Classification[] {
  return elements.map((e, i) => ({
    symbol: classifySymbol(e.duration, unitMs),
    boundary: i === elements.length - 1 ? 'word' : classifyGap(e.gap, unitMs),
  }));
}

/** Timing elements from an event stream: gap = next.timestamp - (timestamp + duration). */
export function elementsFromEvents(
  events: readonly { timestamp: number; duration: number }[],
): TimingElement[] {
  return events.map((e, i) => {
    const next = events[i + 1];
    return {
      duration: e.duration,
      gap: next ? next.timestamp - (e.timestamp + e.duration) : Number.POSITIVE_INFINITY,
    };
  });
}

/** Join classifications into a Morse string (` ` between letters, ` / ` between words). */
export function classificationsToMorse(classifications: readonly Classification[]): string {
  let out = '';
  for (const c of classifications) {
    out += c.symbol;
    if (c.boundary === 'letter') out += ' ';
    else if (c.boundary === 'word') out += ' / ';
  }
  return out.replace(/[\s/]+$/, '');
}

/** Fixed-baseline decode of timing elements. */
export function decodeTiming(elements: readonly TimingElement[], unitMs: number): DecodeReport {
  return morseToText(classificationsToMorse(classifyTiming(elements, unitMs)));
}
