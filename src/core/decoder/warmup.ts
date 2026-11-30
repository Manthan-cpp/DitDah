import { textToMorse } from '../codec/text-codec';
import type { Boundary } from '../codec/types';
import type { BoundaryCandidate, SymbolCandidate } from '../normalizer/bands';
import { type BeamOptions, beamDecode, type DecodeStep } from './beam';

/**
 * Phrases used only to exercise the decoder. They are not evaluation data and no result depends
 * on them.
 */
const WARM_UP_PHRASES: readonly string[] = [
  'I NEED WATER',
  'PLEASE CALL MY NURSE',
  'THANK YOU VERY MUCH',
  'I AM IN PAIN',
];

/** Slightly uncertain candidates, so the beam keeps several paths alive like it does live. */
const symbolCandidates = (symbol: '.' | '-'): SymbolCandidate[] => [
  { symbol, p: 0.85 },
  { symbol: symbol === '.' ? '-' : '.', p: 0.15 },
];
const boundaryCandidates = (main: Boundary): BoundaryCandidate[] => {
  const rest = (['intra', 'letter', 'word'] as const).filter((b) => b !== main);
  return [{ boundary: main, p: 0.8 }, ...rest.map((boundary) => ({ boundary, p: 0.1 }))];
};

function stepsFor(morse: string): DecodeStep[] {
  const steps: DecodeStep[] = [];
  const words = morse.split(' / ');
  words.forEach((word, wi) => {
    const letters = word.split(' ');
    letters.forEach((letter, li) => {
      [...letter].forEach((s, si) => {
        const last =
          wi === words.length - 1 && li === letters.length - 1 && si === letter.length - 1;
        const boundary: Boundary =
          si < letter.length - 1 ? 'intra' : li < letters.length - 1 ? 'letter' : 'word';
        steps.push({
          symbols: symbolCandidates(s as '.' | '-'),
          boundaryAfter: last ? null : boundaryCandidates(boundary),
        });
      });
    });
  });
  return steps;
}

/**
 * Decodes a few fixed phrases so the engine's code paths and the language model's lookup tables
 * are compiled and filled before the first real word. Pure and deterministic: the same options
 * always give the same returned text, and no decoder state is shared with later decodes.
 * Returns the decoded text of the last round so a caller (and a test) can see that it ran.
 */
export function warmUpDecoder(options: BeamOptions, rounds = 8): string {
  const all = WARM_UP_PHRASES.map((p) => stepsFor(textToMorse(p).morse));
  let text = '';
  for (let r = 0; r < rounds; r++) {
    for (const steps of all) text = beamDecode(steps, options).text;
  }
  return text;
}
