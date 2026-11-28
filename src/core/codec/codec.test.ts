import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { POPULATION_DEFAULT_UNIT_MS } from '../input/types';
import {
  BASELINE_UNIT_MS,
  classifyTiming,
  decodeLetter,
  decodeTiming,
  encodeTiming,
  intendedClassifications,
  MORSE_TABLE,
  morseToText,
  normalize,
  SUPPORTED_CHARS,
  textToMorse,
  UNKNOWN_CHAR,
} from '.';

const SEED = 20261128;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIGITS = '0123456789'.split('');
const ITU_PUNCT = ['.', ',', ':', '?', "'", '-', '/', '(', ')', '"', '=', '+', '@'];

/** Supported-character strings, including spaces between words. */
const supportedText = fc
  .array(
    fc
      .array(fc.constantFrom(...SUPPORTED_CHARS), { minLength: 1, maxLength: 8 })
      .map((a) => a.join('')),
    { minLength: 1, maxLength: 6 },
  )
  .map((ws) => ws.join(' '));

describe('character table', () => {
  it('has exactly letters, digits, ITU punctuation, and the ! extension', () => {
    expect(Object.keys(MORSE_TABLE).sort()).toEqual(
      [...LETTERS, ...DIGITS, ...ITU_PUNCT, '!'].sort(),
    );
    expect(MORSE_TABLE['!']).toBe('-.-.--');
  });

  it('omits the multiplication sign and prosigns, and is frozen with unique codes', () => {
    expect(MORSE_TABLE['×']).toBeUndefined();
    expect(Object.keys(MORSE_TABLE).some((k) => k.length > 1)).toBe(false);
    expect(new Set(Object.values(MORSE_TABLE)).size).toBe(SUPPORTED_CHARS.length);
    expect(Object.isFrozen(MORSE_TABLE)).toBe(true);
  });
});

describe('trie lookup', () => {
  it('decodes every table entry', () => {
    for (const [ch, code] of Object.entries(MORSE_TABLE)) {
      expect(decodeLetter(code)).toEqual({ char: ch, valid: true, rawSequence: code });
    }
  });

  // Feature: morse-codec-foundation, Property 3: Unknown sequences yield the sentinel
  it(`Property 3: unknown sequences yield the sentinel (seed ${SEED})`, () => {
    const codes = new Set(Object.values(MORSE_TABLE));
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom('.', '-', 'x', ' '), maxLength: 9 }), (seq) => {
        fc.pre(!codes.has(seq));
        expect(decodeLetter(seq)).toEqual({ char: null, valid: false, rawSequence: seq });
      }),
      { seed: SEED, numRuns: 300 },
    );
  });
});

describe('text codec', () => {
  it('encodes HI MOM per the documented format', () => {
    expect(textToMorse('HI MOM')).toEqual({ morse: '.... .. / -- --- --', skipped: [] });
  });

  it('normalizes case and whitespace', () => {
    expect(normalize('  i   need\twater ')).toBe('I NEED WATER');
    expect(textToMorse('hi  mom').morse).toBe('.... .. / -- --- --');
  });

  it('reports unsupported characters instead of dropping them silently', () => {
    expect(textToMorse('HI #1 é')).toEqual({ morse: '.... .. / .----', skipped: ['#', 'É'] });
  });

  it.each([['EEE'], ['SOS'], ['E'], ['0'], [`${ITU_PUNCT.join('')}!`]])('round-trips %j', (s) => {
    expect(morseToText(textToMorse(s).morse).text).toBe(normalize(s));
  });

  it('renders unknown letters as UNKNOWN_CHAR and lists them', () => {
    expect(morseToText('.... ........ / ..')).toEqual({
      text: `H${UNKNOWN_CHAR} I`,
      invalid: [{ char: null, valid: false, rawSequence: '........' }],
    });
  });

  it('tolerates irregular spacing without throwing', () => {
    expect(morseToText('  ....   ..  /   --  ').text).toBe('HI M');
    expect(morseToText('').text).toBe('');
  });

  // Feature: morse-codec-foundation, Property 1: Encode/decode round-trip
  it(`Property 1: encode/decode round-trip (seed ${SEED})`, () => {
    fc.assert(
      fc.property(supportedText, (s) => {
        expect(morseToText(textToMorse(s).morse).text).toBe(normalize(s));
      }),
      { seed: SEED, numRuns: 300 },
    );
  });
});

describe('timing', () => {
  it('uses the shared population default as the baseline unit', () => {
    expect(BASELINE_UNIT_MS).toBe(POPULATION_DEFAULT_UNIT_MS);
  });

  it('encodes ITU element lengths', () => {
    const u = BASELINE_UNIT_MS;
    expect(encodeTiming('ET A')).toEqual([
      { duration: u, gap: 3 * u },
      { duration: 3 * u, gap: 7 * u },
      { duration: u, gap: u },
      { duration: 3 * u, gap: 7 * u },
    ]);
  });

  it.each([
    [1.99, '.'],
    [2.0, '-'],
  ] as const)('press of %su classifies as %s', (units, symbol) => {
    const u = BASELINE_UNIT_MS;
    expect(
      classifyTiming(
        [
          { duration: units * u, gap: u },
          { duration: u, gap: 0 },
        ],
        u,
      )[0]?.symbol,
    ).toBe(symbol);
  });

  it.each([
    [1.99, 'intra'],
    [2.0, 'letter'],
    [4.99, 'letter'],
    [5.0, 'word'],
  ] as const)('gap of %su classifies as %s', (units, boundary) => {
    const u = BASELINE_UNIT_MS;
    expect(
      classifyTiming(
        [
          { duration: u, gap: units * u },
          { duration: u, gap: 0 },
        ],
        u,
      )[0]?.boundary,
    ).toBe(boundary);
  });

  it('treats end of input as a word boundary so the last letter commits', () => {
    const els = encodeTiming('E').map((e) => ({ ...e, gap: 0 }));
    expect(classifyTiming(els, BASELINE_UNIT_MS)).toEqual([{ symbol: '.', boundary: 'word' }]);
  });

  // Feature: morse-codec-foundation, Property 2: Timing encode then classify recovers intent
  it(`Property 2: timing encode then classify recovers intent (seed ${SEED})`, () => {
    fc.assert(
      fc.property(supportedText, fc.integer({ min: 50, max: 600 }), (s, u) => {
        expect(classifyTiming(encodeTiming(s, u), u)).toEqual(intendedClassifications(s));
        expect(decodeTiming(encodeTiming(s, u), u).text).toBe(normalize(s));
      }),
      { seed: SEED, numRuns: 300 },
    );
  });
});

describe('purity', () => {
  // Feature: morse-codec-foundation, Property 4: Codec determinism
  it(`Property 4: codec functions are deterministic (seed ${SEED})`, () => {
    fc.assert(
      fc.property(supportedText, fc.string(), (s, junk) => {
        expect(textToMorse(s)).toEqual(textToMorse(s));
        expect(morseToText(junk)).toEqual(morseToText(junk));
        expect(encodeTiming(s)).toEqual(encodeTiming(s));
        const els = encodeTiming(s);
        expect(classifyTiming(els, 150)).toEqual(classifyTiming(els, 150));
      }),
      { seed: SEED, numRuns: 200 },
    );
  });
});
