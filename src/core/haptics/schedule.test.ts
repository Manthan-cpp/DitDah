import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { POPULATION_DEFAULT_UNIT_MS } from '../input/types';
import {
  activeAt,
  CHUNK_PAUSE_MS,
  chunkReply,
  compileSchedule,
  compileSequence,
  DEFAULT_OUTPUT_UNIT_MS,
  MAX_PATTERN_ENTRIES,
  patternBatches,
  REPLY_CHUNK_LIMIT,
  replyLength,
} from './schedule';

const SEED = 20261128;
const U = 250;

describe('vibration schedule', () => {
  it('output unit default is slower than the input default and in the recommended 250-300 ms range', () => {
    expect(DEFAULT_OUTPUT_UNIT_MS).toBeGreaterThanOrEqual(250);
    expect(DEFAULT_OUTPUT_UNIT_MS).toBeLessThanOrEqual(300);
    expect(DEFAULT_OUTPUT_UNIT_MS).toBeGreaterThan(POPULATION_DEFAULT_UNIT_MS);
  });

  it('encodes ITU timing at the output unit via the codec (E, T, A, and a word gap)', () => {
    const s = compileSchedule('ET A', U);
    expect(s.morse).toBe('. - / .-');
    expect(s.segments.map((x) => [x.on, x.durationMs, x.symbol])).toEqual([
      [true, U, '.'],
      [false, 3 * U, null],
      [true, 3 * U, '-'],
      [false, 7 * U, null],
      [true, U, '.'],
      [false, U, null],
      [true, 3 * U, '-'],
    ]);
    expect(s.totalMs).toBe((1 + 3 + 3 + 7 + 1 + 1 + 3) * U);
  });

  it('segments are contiguous and alternate on/off, starting and ending on', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z0-9 ?.]{1,30}$/),
        fc.integer({ min: 150, max: 600 }),
        (text, u) => {
          const s = compileSchedule(text, u);
          let t = 0;
          for (const [i, seg] of s.segments.entries()) {
            expect(seg.startMs).toBe(t);
            expect(seg.on).toBe(i % 2 === 0);
            t += seg.durationMs;
          }
          expect(s.totalMs).toBe(t);
          if (s.segments.length) expect(s.segments[s.segments.length - 1]?.on).toBe(true);
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });

  it('reports characters it cannot encode instead of dropping them silently', () => {
    expect(compileSchedule('HI #', U).skipped).toEqual(['#']);
    expect(compileSchedule('', U).segments).toEqual([]);
  });

  it('activeAt finds the segment at a time, and null outside', () => {
    const s = compileSchedule('E', U);
    expect(activeAt(s, 0)?.symbol).toBe('.');
    expect(activeAt(s, U - 1)?.on).toBe(true);
    expect(activeAt(s, U)).toBeNull();
    expect(activeAt(s, -1)).toBeNull();
  });

  it('sequences parts with a long rest between them', () => {
    const s = compileSequence(['E', 'E'], U);
    expect(s.segments.map((x) => [x.on, x.durationMs])).toEqual([
      [true, U],
      [false, CHUNK_PAUSE_MS],
      [true, U],
    ]);
    expect(s.totalMs).toBe(2 * U + CHUNK_PAUSE_MS);
  });

  it('splits into patterns the browser cannot truncate, and the batches reproduce the timeline', () => {
    const s = compileSchedule('I NEED WATER PLEASE AND SOME FOOD NOW OK', U);
    const batches = patternBatches(s);
    expect(batches.length).toBeGreaterThan(1);
    for (const b of batches) {
      expect(b.pattern.length).toBeLessThanOrEqual(MAX_PATTERN_ENTRIES);
      expect(b.pattern.length % 2).toBe(1); // on, off, on, ... on
    }
    const ons = s.segments.filter((x) => x.on);
    const rebuilt = batches.flatMap((b) => b.pattern.filter((_, i) => i % 2 === 0));
    expect(rebuilt).toEqual(ons.map((x) => x.durationMs));
    expect(batches[0]?.startMs).toBe(0);
  });

  it('can force a new pattern at every long rest', () => {
    const s = compileSequence(['E', 'E', 'E'], U);
    expect(patternBatches(s, MAX_PATTERN_ENTRIES, CHUNK_PAUSE_MS).map((b) => b.startMs)).toEqual([
      0,
      U + CHUNK_PAUSE_MS,
      2 * (U + CHUNK_PAUSE_MS),
    ]);
  });
});

describe('reply length guidance', () => {
  it('classifies short, long, and chunked replies', () => {
    expect(replyLength('I NEED WATER')).toBe('short');
    expect(replyLength('x'.repeat(24))).toBe('short');
    expect(replyLength('x'.repeat(25))).toBe('long');
    expect(replyLength('x'.repeat(41))).toBe('chunked');
  });

  it('chunks at word boundaries, never losing or reordering words', () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[A-Za-z]{1,12}$/), { minLength: 1, maxLength: 30 }),
        (words) => {
          const text = words.join(' ');
          const chunks = chunkReply(text);
          for (const c of chunks) expect(c.length).toBeLessThanOrEqual(REPLY_CHUNK_LIMIT);
          expect(chunks.join(' ')).toBe(text);
        },
      ),
      { seed: SEED, numRuns: 150 },
    );
  });

  it('splits one very long word rather than overflowing', () => {
    const chunks = chunkReply('A'.repeat(95));
    expect(chunks.map((c) => c.length)).toEqual([40, 40, 15]);
    expect(chunkReply('   ')).toEqual([]);
  });
});
