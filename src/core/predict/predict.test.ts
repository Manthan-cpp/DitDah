import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_CHARS } from '../codec/char-table';
import {
  assertPredictionInput,
  buildGeminiRequest,
  buildPredictionInput,
  cleanPredictionText,
  Law1Violation,
  MAX_PREDICTION_TURNS,
  MAX_SUGGESTION_CHARS,
  morseTapCount,
  parseGeminiResponse,
  sanitizeSuggestion,
  sanitizeSuggestions,
  tapsSaved,
} from '.';

const SEED = 20261128;
const valid = { utterance: 'I N W', turns: [{ role: 'partner', text: 'DO YOU NEED ANYTHING' }] };

describe('Law 1 runtime guard', () => {
  it('accepts exactly decoded text and recent turns', () => {
    expect(assertPredictionInput(valid)).toEqual(valid);
    expect(assertPredictionInput({ utterance: '', turns: [] })).toBeTruthy();
  });

  it.each([
    ['a timestamp field', { ...valid, timestamp: 1234.5 }],
    ['a duration field', { ...valid, duration: 120 }],
    ['a gap field', { ...valid, gapMs: 400 }],
    ['the learned unit', { ...valid, unitMs: 150 }],
    ['raw events', { ...valid, events: [{ timestamp: 1, duration: 2, inputId: 'key-dot' }] }],
    ['an array of numbers', { ...valid, durations: [120, 340, 90] }],
    ['a numeric utterance', { utterance: 120, turns: [] }],
    ['numbers as turns', { utterance: 'HI', turns: [120, 340] }],
    [
      'a turn with a timestamp',
      { utterance: 'HI', turns: [{ role: 'sender', text: 'X', timestamp: 5 }] },
    ],
    [
      'a turn with confidence',
      { utterance: 'HI', turns: [{ role: 'sender', text: 'X', confidence: 0.4 }] },
    ],
    [
      'a turn with tapsSaved',
      { utterance: 'HI', turns: [{ role: 'sender', text: 'X', tapsSaved: 3 }] },
    ],
    ['a bad role', { utterance: 'HI', turns: [{ role: 'system', text: 'X' }] }],
    [
      'too many turns',
      {
        utterance: 'HI',
        turns: Array.from({ length: MAX_PREDICTION_TURNS + 1 }, () => ({
          role: 'sender',
          text: 'X',
        })),
      },
    ],
    ['an over-long utterance', { utterance: 'X'.repeat(161), turns: [] }],
    ['a missing turns list', { utterance: 'HI' }],
    ['null', null],
    ['an array', []],
    [
      'a class instance',
      new (class Input {
        utterance = 'HI';
        turns = [];
      })(),
    ],
  ])('rejects %s', (_name, input) => {
    expect(() => assertPredictionInput(input)).toThrow(Law1Violation);
  });

  it('names where the problem is, never the value', () => {
    try {
      assertPredictionInput({
        utterance: 'HI',
        turns: [{ role: 'sender', text: 'X', timestamp: 987654321 }],
      });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toContain('turns[0]');
      expect((e as Error).message).not.toContain('987654321');
    }
  });

  it(`rejects any extra field on a valid request, whatever it holds (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 12 })
          .filter((k) => k !== 'utterance' && k !== 'turns' && k !== '__proto__'),
        fc.anything(),
        (key, value) => {
          expect(() => assertPredictionInput({ ...valid, [key]: value })).toThrow(Law1Violation);
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  it(`never accepts input that is not exactly the allowed shape (seed ${SEED})`, () => {
    fc.assert(
      fc.property(fc.anything(), (x) => {
        try {
          const ok = assertPredictionInput(x) as { utterance: unknown; turns: unknown[] };
          expect(Object.keys(ok).sort()).toEqual(['turns', 'utterance']);
          expect(typeof ok.utterance).toBe('string');
        } catch (e) {
          expect(e).toBeInstanceOf(Law1Violation);
        }
      }),
      { seed: SEED, numRuns: 300 },
    );
  });
});

describe('building a request from a session', () => {
  const sessionTurns = [
    {
      id: 'a',
      role: 'partner',
      text: 'DO YOU WANT SOMETHING',
      timestamp: 1700000000000,
      confidence: 0.2,
      tapsSaved: 5,
    },
    { id: 'b', role: 'sender', text: 'YES', timestamp: 1700000009000 },
  ];

  it('keeps only role and text from each turn, so timing-like fields cannot travel', () => {
    const input = buildPredictionInput('I N W', sessionTurns);
    expect(input).toEqual({
      utterance: 'I N W',
      turns: [
        { role: 'partner', text: 'DO YOU WANT SOMETHING' },
        { role: 'sender', text: 'YES' },
      ],
    });
    expect(() => assertPredictionInput(input)).not.toThrow();
    expect(JSON.stringify(input)).not.toMatch(/timestamp|confidence|tapsSaved|duration|unit/i);
  });

  it('sends at most the last six turns, oldest first', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ role: 'sender', text: `T${i}` }));
    expect(buildPredictionInput('X', many).turns.map((t) => t.text)).toEqual([
      'T4',
      'T5',
      'T6',
      'T7',
      'T8',
      'T9',
    ]);
  });

  it('drops unknown roles, control characters, and the decoder unknown-letter mark', () => {
    const input = buildPredictionInput('H\uFFFDI\u0007 \n THERE', [
      { role: 'system', text: 'x' },
      { role: 'sender', text: '  OK  ' },
    ]);
    expect(input).toEqual({ utterance: 'HI THERE', turns: [{ role: 'sender', text: 'OK' }] });
    expect(cleanPredictionText(42, 10)).toBe('');
  });

  it('puts only text into the model request', () => {
    const body = JSON.stringify(buildGeminiRequest(buildPredictionInput('I N W', sessionTurns)));
    expect(body).toContain('I N W');
    expect(body).toContain('DO YOU WANT SOMETHING');
    expect(body).not.toMatch(/1700000000000|timestamp|tapsSaved|"confidence"|duration|unitMs/);
  });

  it('refuses to build a request from anything that is not guarded input', () => {
    expect(() => buildGeminiRequest({ utterance: 'HI', turns: [], duration: 5 })).toThrow(
      Law1Violation,
    );
  });

  it('asks for JSON with a schema and never an unbounded reply', () => {
    const req = buildGeminiRequest(valid);
    expect(req.generationConfig.responseMimeType).toBe('application/json');
    expect(req.generationConfig.maxOutputTokens).toBeLessThanOrEqual(1000);
    expect(JSON.stringify(req.generationConfig.responseJsonSchema)).toContain('"maxItems":3');
  });
});

describe('model answers', () => {
  it('keeps only characters the codec can send, uppercase, bounded', () => {
    expect(sanitizeSuggestion('I\u2019d like water \u{1F4A7}')).toBe("I'D LIKE WATER");
    expect(sanitizeSuggestion('x')).toBeNull();
    expect(sanitizeSuggestion(5)).toBeNull();
    expect(sanitizeSuggestion('A'.repeat(300))?.length).toBe(MAX_SUGGESTION_CHARS);
    expect(sanitizeSuggestion('<script>alert(1)</script>')).toBe('SCRIPTALERT(1)/SCRIPT');
  });

  it('returns at most three distinct suggestions', () => {
    expect(sanitizeSuggestions(['one', 'ONE', 'two', 'three', 'four', 7])).toEqual([
      'ONE',
      'TWO',
      'THREE',
    ]);
    expect(sanitizeSuggestions('nope')).toEqual([]);
  });

  it(`every suggestion can be encoded in Morse (seed ${SEED})`, () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 120 }), { maxLength: 8 }), (list) => {
        const out = sanitizeSuggestions(list);
        expect(out.length).toBeLessThanOrEqual(3);
        for (const s of out)
          for (const ch of s) expect(ch === ' ' || SUPPORTED_CHARS.includes(ch)).toBe(true);
      }),
      { seed: SEED, numRuns: 200 },
    );
  });

  it('parses a Gemini response and survives malformed ones', () => {
    const ok = {
      candidates: [
        {
          content: { parts: [{ text: '{"suggestions":["I need water","I need water please"]}' }] },
        },
      ],
    };
    expect(parseGeminiResponse(ok)).toEqual(['I NEED WATER', 'I NEED WATER PLEASE']);
    for (const bad of [
      null,
      {},
      { candidates: [] },
      { candidates: [{ content: { parts: [{ text: 'not json' }] } }] },
      { candidates: [{ content: { parts: [{ text: '{"suggestions":"x"}' }] } }] },
      5,
    ]) {
      expect(parseGeminiResponse(bad)).toEqual([]);
    }
  });
});

describe('taps saved', () => {
  it('counts dots and dashes, not pauses', () => {
    expect(morseTapCount('E')).toBe(1);
    expect(morseTapCount('A')).toBe(2);
    expect(morseTapCount('I NEED WATER')).toBe(2 + 2 + 1 + 1 + 3 + 3 + 2 + 1 + 1 + 3);
    expect(morseTapCount('')).toBe(0);
  });

  it('is what the phrase needs minus what was tapped, negative when over', () => {
    expect(tapsSaved('I NEED WATER', 5)).toBe(morseTapCount('I NEED WATER') - 5);
    expect(tapsSaved('E', 4)).toBe(-3);
    expect(tapsSaved('E', -2)).toBe(1);
  });
});
