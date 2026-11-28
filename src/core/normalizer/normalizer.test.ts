import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createInputEvent, type InputEvent, type InputId } from '../input/types';
import { PRESETS, simulate } from '../sim';
import {
  boundaryCandidates,
  createNormalizer,
  dotProbability,
  estimateUnit,
  median,
  normalizeStream,
  SPASM_OUTLIER_UNITS,
  UNIT_MAX_MS,
  UNIT_MIN_MS,
} from '.';

const SEED = 20261128;
const ev = (t: number, d: number, id: InputId = 'sim-impairment'): InputEvent =>
  createInputEvent(t, t + d, id) as InputEvent;

describe('soft confidence bands', () => {
  it('dot probability falls smoothly from 1u to 3u, even at sqrt(3)u', () => {
    expect(dotProbability(150, 150, 0.3)).toBeGreaterThan(0.99);
    expect(dotProbability(450, 150, 0.3)).toBeLessThan(0.01);
    expect(dotProbability(150 * Math.sqrt(3), 150, 0.3)).toBeCloseTo(0.5, 6);
  });

  it('keeps both candidates inside the ambiguity band instead of hard-collapsing', () => {
    const n = createNormalizer({ unitMs: 150 });
    const p = n.push(ev(0, 260));
    expect(p.symbols.map((s) => s.symbol).sort()).toEqual(['-', '.']);
    expect(p.symbols.reduce((a, s) => a + s.p, 0)).toBeCloseTo(1, 9);
  });

  it('classifies gaps against 1u, 3u, and 7u', () => {
    expect(boundaryCandidates(150, 150, 0.4, 0.02)[0]?.boundary).toBe('intra');
    expect(boundaryCandidates(450, 150, 0.4, 0.02)[0]?.boundary).toBe('letter');
    expect(boundaryCandidates(1050, 150, 0.4, 0.02)[0]?.boundary).toBe('word');
    expect(boundaryCandidates(9000, 150, 0.4, 0.02)[0]?.boundary).toBe('word');
  });
});

describe('Law 4 channel identity', () => {
  it.each([
    ['key-dot', '.'],
    ['key-dash', '-'],
  ] as const)('%s decides the symbol with p = 1 whatever the duration', (id, symbol) => {
    const n = createNormalizer();
    for (const d of [20, 150, 450, 2000]) {
      expect(n.push(ev(d * 10, d, id)).symbols).toEqual([{ symbol, p: 1 }]);
    }
  });

  it('two-key gaps are still classified softly', () => {
    const n = createNormalizer({ unitMs: 150 });
    n.push(ev(0, 50, 'key-dot'));
    expect(n.push(ev(50 + 450, 50, 'key-dash')).gapBefore?.[0]?.boundary).toBe('letter');
  });
});

describe('EWMA learning', () => {
  it('clamps the unit to [50, 600] ms', () => {
    expect(createNormalizer({ unitMs: 5 }).unitMs).toBe(UNIT_MIN_MS);
    expect(createNormalizer({ unitMs: 5000 }).unitMs).toBe(UNIT_MAX_MS);
    const n = createNormalizer();
    expect(n.setUnitMs(Number.NaN)).toBe(false);
    expect(n.setUnitMs(10_000)).toBe(true);
    expect(n.unitMs).toBe(UNIT_MAX_MS);
  });

  it('never learns from a spasm-length press', () => {
    const n = createNormalizer({ unitMs: 150 });
    const p = n.push(ev(0, 150 * (SPASM_OUTLIER_UNITS + 1)));
    expect(p.spasm).toBe(true);
    expect(p.symbols).toEqual([{ symbol: '-', p: 1 }]);
    expect(n.updates).toBe(0);
    expect(n.unitMs).toBe(150);
  });

  it('does not learn from ambiguous presses', () => {
    const n = createNormalizer({ unitMs: 150 });
    n.push(ev(0, 150 * Math.sqrt(3)));
    expect(n.updates).toBe(0);
  });

  it('is never reset between messages: the estimate carries over', () => {
    const { events } = simulate('PLEASE CALL MY DAUGHTER', {
      preset: PRESETS.healthy,
      seed: 1,
      mode: 'single-channel',
      unitMs: 220,
    });
    const n = createNormalizer({ unitMs: 150 });
    for (const e of events) n.push(e);
    const after = n.unitMs;
    expect(after).toBeGreaterThan(180);
    n.push(ev(1e6, 220));
    expect(n.unitMs).toBeGreaterThanOrEqual(after - 1);
  });

  it('spasm cutoff never flags a genuine severe dash (fatigue + jitter + tremor)', () => {
    let worst = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = simulate('PLEASE TURN ME OVER NOW I AM SORE', {
        preset: PRESETS.severe,
        seed,
        mode: 'single-channel',
        unitMs: 150,
        enabled: { spasm: false, missedDouble: false },
      });
      const { presses } = normalizeStream(r.events, { unitMs: 150 });
      presses.forEach((p, i) => {
        if (r.groundTruth[r.sources[i] ?? -1]?.symbol === '-') {
          worst = Math.max(worst, p.event.duration / p.unitMs);
          expect(p.spasm).toBe(false);
        }
      });
    }
    expect(worst).toBeLessThan(SPASM_OUTLIER_UNITS);
  });

  // Mandatory property 2: adaptive speed convergence after a step change in the user's speed.
  // Feature: evaluation, Property: Adaptive speed convergence
  it(`converges within ±15% of a new speed within 60 updates (seed ${SEED})`, () => {
    const M = 60;
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 250 }),
        fc.double({ min: 0.6, max: 1.85, noNaN: true }),
        (u1, r) => {
          const u2 = Math.round(u1 * r);
          const n = createNormalizer({ unitMs: u1 });
          const feed = (unit: number, start: number): number => {
            const { events } = simulate('PLEASE CALL MY DAUGHTER SOON', {
              preset: PRESETS.healthy,
              seed: 1,
              mode: 'single-channel',
              unitMs: unit,
              startMs: start,
            });
            for (const e of events) n.push(e);
            const last = events[events.length - 1] as InputEvent;
            return last.timestamp + last.duration + 7 * unit;
          };
          let t = feed(u1, 0);
          const before = n.updates;
          while (n.updates - before < M) t = feed(u2, t);
          expect(Math.abs(n.unitMs - u2) / u2).toBeLessThanOrEqual(0.15);
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});

describe('calibration estimate', () => {
  it('median handles odd, even, and empty input', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });

  it('uses the median so one spasm does not skew the unit', () => {
    const est = estimateUnit({
      dotDurations: [210, 190, 200, 780],
      dashDurations: [600, 630, 590],
      intraGaps: [205, 195],
    });
    expect(est.calibrated).toBe(true);
    expect(est.unitMs).toBeGreaterThanOrEqual(195);
    expect(est.unitMs).toBeLessThanOrEqual(205);
  });

  it('ignores dashes tapped as quickly as dots (two-key habit)', () => {
    const est = estimateUnit({
      dotDurations: [120, 130, 125],
      dashDurations: [125, 130, 120],
      intraGaps: [240, 250, 260],
    });
    expect(est.unitMs).toBeGreaterThan(120);
    expect(est.unitMs).toBeLessThan(260);
  });

  it('falls back to the default with too few samples', () => {
    expect(estimateUnit({ dotDurations: [200], dashDurations: [], intraGaps: [] })).toEqual({
      unitMs: 150,
      sampleCount: 1,
      calibrated: false,
    });
  });
});
