import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createGapTracker, type SilenceCommit } from './gap-tracker';
import { createInputEvent, type InputEvent } from './types';

const SEED = 20261128;
const ev = (timestamp: number, duration: number): InputEvent =>
  createInputEvent(timestamp, timestamp + duration, 'key-dot') as InputEvent;

/** Press at `t`, release after `d`, using the live-input path. */
const tap = (g: ReturnType<typeof createGapTracker>, t: number, d: number): SilenceCommit[] => [
  ...g.pressStarted(t),
  ...g.observe(ev(t, d)),
];

describe('gap tracker', () => {
  // Feature: input-abstraction-layer, Property 5: Silence commits are exact, ordered, and once-only
  it(`Property 5: exact, ordered, once-only commits (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 400 }),
        fc.integer({ min: 0, max: 10_000 }),
        fc.array(fc.integer({ min: 0, max: 400 }), { minLength: 1, maxLength: 40 }),
        (u, t0, steps) => {
          const g = createGapTracker({ unitMs: u });
          tap(g, t0, 50);
          const release = t0 + 50;
          let now = release;
          const commits: SilenceCommit[] = [];
          for (const s of steps) {
            now += s;
            commits.push(...g.advance(now).commits);
          }
          const expected: SilenceCommit[] = [];
          if (now >= release + 3 * u) expected.push({ kind: 'letter', at: release + 3 * u });
          if (now >= release + 7 * u) expected.push({ kind: 'word', at: release + 7 * u });
          expect(commits).toEqual(expected);
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  // Feature: input-abstraction-layer, Property 6: Commits do not depend on sampling granularity
  it(`Property 6: one big advance equals many small ones (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 400 }),
        fc.array(fc.integer({ min: 1, max: 300 }), { minLength: 1, maxLength: 50 }),
        (u, steps) => {
          const fine = createGapTracker({ unitMs: u });
          const coarse = createGapTracker({ unitMs: u });
          tap(fine, 0, 40);
          tap(coarse, 0, 40);
          let now = 40;
          const fineCommits: SilenceCommit[] = [];
          for (const s of steps) {
            now += s;
            fineCommits.push(...fine.advance(now).commits);
          }
          expect(coarse.advance(now).commits).toEqual(fineCommits);
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  // Feature: input-abstraction-layer, Property 7: No commits while a press is active; cancel resumes the original deadlines
  it(`Property 7: press suspends commits; cancel resumes deadlines (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 300 }),
        fc.integer({ min: 0, max: 2000 }),
        fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 20 }),
        (u, pressDelay, holdSteps) => {
          const g = createGapTracker({ unitMs: u });
          tap(g, 0, 50);
          const pressAt = 50 + pressDelay;
          const flushed = g.pressStarted(pressAt);
          let now = pressAt;
          for (const s of holdSteps) {
            now += s;
            const snap = g.advance(now);
            expect(snap.phase).toBe('pressing');
            expect(snap.commits).toEqual([]);
          }
          const resumed = [...flushed, ...g.pressCancelled(now)];
          const expected: SilenceCommit[] = [];
          if (now >= 50 + 3 * u) expected.push({ kind: 'letter', at: 50 + 3 * u });
          if (now >= 50 + 7 * u) expected.push({ kind: 'word', at: 50 + 7 * u });
          expect(resumed).toEqual(expected);
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  // Feature: input-abstraction-layer, Property 8: Simulated streams commit from observe alone
  it(`Property 8: observe-only streams commit from event gaps (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 300 }),
        fc.array(
          fc.record({
            gap: fc.integer({ min: 1, max: 3000 }),
            dur: fc.integer({ min: 1, max: 900 }),
          }),
          { minLength: 2, maxLength: 20 },
        ),
        (u, presses) => {
          const g = createGapTracker({ unitMs: u });
          let release: number | null = null;
          let t = 0;
          for (const { gap, dur } of presses) {
            const start: number = release === null ? 0 : release + gap;
            const got = g.observe(ev(start, dur));
            const expected: SilenceCommit[] = [];
            if (release !== null) {
              if (start >= release + 3 * u) expected.push({ kind: 'letter', at: release + 3 * u });
              if (start >= release + 7 * u) expected.push({ kind: 'word', at: release + 7 * u });
            }
            expect(got).toEqual(expected);
            release = start + dur;
            t = release;
          }
          expect(g.advance(t).phase).toBe('open');
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  // Feature: input-abstraction-layer, Property 9: Invalid units are rejected without changing state
  it(`Property 9: invalid units are rejected (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.double({ max: 0, noNaN: true }),
        ),
        (bad) => {
          const g = createGapTracker({ unitMs: 150 });
          tap(g, 0, 50);
          expect(g.setUnitMs(bad)).toBe(false);
          expect(g.unitMs).toBe(150);
          expect(g.advance(50 + 450).commits).toEqual([{ kind: 'letter', at: 500 }]);
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });

  it('defaults to 3u letter and 7u word deadlines', () => {
    const g = createGapTracker({ unitMs: 100 });
    expect([g.letterCommitUnits, g.wordCommitUnits]).toEqual([3, 7]);
  });

  it('is idle with no commits before any input', () => {
    const g = createGapTracker({ unitMs: 100 });
    expect(g.advance(1e6)).toEqual({
      phase: 'idle',
      silenceMs: 0,
      letterProgress: 0,
      wordProgress: 0,
      commits: [],
    });
  });

  it('commits the last letter and word on a single large jump, then goes idle', () => {
    const g = createGapTracker({ unitMs: 100 });
    tap(g, 0, 100);
    const snap = g.advance(5000);
    expect(snap.commits).toEqual([
      { kind: 'letter', at: 400 },
      { kind: 'word', at: 800 },
    ]);
    expect(snap.phase).toBe('idle');
    expect(snap.wordProgress).toBe(1);
    expect(g.advance(6000)).toMatchObject({ phase: 'idle', wordProgress: 0, commits: [] });
  });

  it('reports phases and progress while silence grows', () => {
    const g = createGapTracker({ unitMs: 100 });
    tap(g, 0, 100);
    expect(g.advance(250)).toMatchObject({ phase: 'open', silenceMs: 150, letterProgress: 0.5 });
    expect(g.advance(450)).toMatchObject({
      phase: 'letter',
      commits: [{ kind: 'letter', at: 400 }],
    });
    expect(g.advance(50).silenceMs).toBe(0); // now before the last release
  });

  it('a 6u gap followed by a press yields only a letter commit', () => {
    const g = createGapTracker({ unitMs: 100 });
    tap(g, 0, 100);
    expect(g.pressStarted(700)).toEqual([{ kind: 'letter', at: 400 }]);
    g.observe(ev(700, 100));
    expect(g.advance(800 + 250).commits).toEqual([]);
  });

  it('setUnitMs mid-silence moves the pending deadline', () => {
    const g = createGapTracker({ unitMs: 100 });
    tap(g, 0, 100);
    expect(g.setUnitMs(200)).toBe(true);
    expect(g.advance(500).commits).toEqual([]);
    expect(g.advance(700).commits).toEqual([{ kind: 'letter', at: 700 }]);
  });

  it.each([
    [{ unitMs: 0 }],
    [{ unitMs: Number.NaN }],
    [{ unitMs: 100, letterCommitUnits: 0 }],
    [{ unitMs: 100, letterCommitUnits: 7, wordCommitUnits: 7 }],
  ])('rejects invalid options %j', (opts) => {
    expect(() => createGapTracker(opts)).toThrow(RangeError);
  });
});
