import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalize, SUPPORTED_CHARS } from '../codec';
import { DEFAULT_LM } from '../decoder';
import { PRESETS, simulate } from '../sim';
import {
  charErrorRate,
  decodeAdaptiveBeam,
  decodeBaselineFixed,
  editDistance,
  runEvaluation,
  wordErrorRate,
} from '.';
import aac from './aac-corpus.json';

const SEED = 20261128;
const beam = { lm: DEFAULT_LM };
const text = (alphabet: string[], maxWords: number, maxLen: number) =>
  fc
    .array(
      fc
        .array(fc.constantFrom(...alphabet), { minLength: 1, maxLength: maxLen })
        .map((a) => a.join('')),
      {
        minLength: 1,
        maxLength: maxWords,
      },
    )
    .map((w) => w.join(' '));

describe('metrics', () => {
  it('computes edit distance, CER, and WER', () => {
    expect(editDistance([...'KITTEN'], [...'SITTING'])).toBe(3);
    expect(charErrorRate('ABCD', 'ABXD')).toBe(0.25);
    expect(wordErrorRate('I NEED WATER', 'I NEED WAITER')).toBeCloseTo(1 / 3);
    expect(charErrorRate('', 'X')).toBe(0);
  });
});

describe('corpus', () => {
  it('is versioned with 30-50 unique, codec-supported phrases', () => {
    expect(aac.version).toBe(1);
    expect(aac.phrases.length).toBeGreaterThanOrEqual(30);
    expect(aac.phrases.length).toBeLessThanOrEqual(50);
    expect(new Set(aac.phrases).size).toBe(aac.phrases.length);
    for (const p of aac.phrases)
      expect([...p].every((c) => c === ' ' || SUPPORTED_CHARS.includes(c))).toBe(true);
  });
});

describe('mandatory property tests', () => {
  // Property 1: bounded edit distance under jitter. Configuration: jitter only (sigma up to
  // 0.12u, the mild level), calibrated start, both input modes, phrases up to 3 words of 1-6
  // random letters (no LM help). Bound: edit distance <= 2.
  it(`adaptive+beam stays within edit distance 2 under bounded jitter (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        text('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), 3, 6),
        fc.double({ min: 0, max: 0.12, noNaN: true }),
        fc.integer({ min: 80, max: 300 }),
        fc.integer(),
        fc.constantFrom('single-channel' as const, 'two-key' as const),
        (s, sigma, unit, seed, mode) => {
          const preset = { ...PRESETS.healthy, jitter: { sigmaFracU: sigma } };
          const { events } = simulate(s, { preset, seed, mode, unitMs: unit });
          const out = decodeAdaptiveBeam(events, beam, { unitMs: unit });
          expect(editDistance([...normalize(s)], [...out])).toBeLessThanOrEqual(2);
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });

  // Property 3: lossless clean round trip through the whole pipeline (encode -> simulate with
  // zero impairment -> normalize -> beam decode), for every supported character.
  it(`zero-impairment round trip is lossless for all supported characters (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        text([...SUPPORTED_CHARS], 4, 6),
        fc.integer({ min: 60, max: 400 }),
        fc.constantFrom('single-channel' as const, 'two-key' as const),
        (s, unit, mode) => {
          const { events } = simulate(s, { preset: PRESETS.healthy, seed: 1, mode, unitMs: unit });
          expect(decodeAdaptiveBeam(events, beam, { unitMs: unit })).toBe(normalize(s));
          expect(decodeBaselineFixed(events, unit)).toBe(normalize(s));
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });
});

describe('harness', () => {
  it('is deterministic and reports every mode, preset, and pipeline', () => {
    const cfg = {
      phrases: ['I NEED WATER', 'YES'],
      presets: ['healthy', 'moderate'] as const,
      modes: ['two-key', 'single-channel'] as const,
      seeds: [1, 2],
      beam,
    };
    const a = runEvaluation(cfg);
    expect(a).toEqual(runEvaluation(cfg));
    expect(a.cells).toHaveLength(2 * 2 * 3);
    for (const c of a.cells.filter(
      (x) => x.preset === 'healthy' && x.pipeline === 'adaptive+beam',
    )) {
      expect(c.charAccuracy).toBeGreaterThan(0.6);
    }
  });
});
