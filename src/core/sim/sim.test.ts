import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BASELINE_UNIT_MS, encodeTiming } from '../codec/timing';
import { isInputId } from '../input/types';
import {
  applyJitter,
  applySpasm,
  fatigueFactor,
  gaussian,
  MIN_TIMING_MS,
  mulberry32,
  overlaySeries,
  PRESET_NAMES,
  PRESET_VERSION,
  PRESETS,
  type Preset,
  simulate,
  tapFate,
  tremorOffset,
} from '.';

const SEED = 20261128;
const word = fc
  .array(fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789?!'.split('')), {
    minLength: 1,
    maxLength: 7,
  })
  .map((a) => a.join(''));
const phrase = fc.array(word, { minLength: 1, maxLength: 4 }).map((w) => w.join(' '));
const presetArb = fc.constantFrom(...PRESET_NAMES).map((n) => PRESETS[n]);
const modeArb = fc.constantFrom('single-channel' as const, 'two-key' as const);

const gaps = (events: { timestamp: number; duration: number }[]): number[] =>
  events
    .slice(1)
    .map((e, i) => e.timestamp - ((events[i]?.timestamp ?? 0) + (events[i]?.duration ?? 0)));

describe('prng', () => {
  it('is reproducible for a seed and differs across seeds', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, mulberry32(43))).not.toEqual(seqA);
    for (const x of seqA) expect(x >= 0 && x < 1).toBe(true);
  });

  it('gaussian is reproducible and roughly standard normal', () => {
    const r1 = mulberry32(7);
    const r2 = mulberry32(7);
    const xs = Array.from({ length: 4000 }, () => gaussian(r1));
    expect(Array.from({ length: 4000 }, () => gaussian(r2))).toEqual(xs);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(Math.abs(sd - 1)).toBeLessThan(0.05);
  });
});

describe('impairment models', () => {
  const rng = () => mulberry32(1);
  it('are no-ops with zero parameters', () => {
    expect(applyJitter(150, { sigmaFracU: 0 }, 150, rng())).toBe(150);
    expect(fatigueFactor({ deltaMax: 0 }, 5, 10)).toBe(1);
    expect(tremorOffset({ amplitudeMs: 0, freqHz: 6 }, 1234, 1)).toBe(0);
    expect(applySpasm(150, { p: 0, minMs: 300, maxMs: 800 }, rng())).toBe(150);
    expect(tapFate(0, 0, rng())).toBe('normal');
  });

  it('change output in the expected direction when enabled', () => {
    const r = mulberry32(3);
    const jittered = Array.from({ length: 200 }, () =>
      applyJitter(150, { sigmaFracU: 0.3 }, 150, r),
    );
    expect(new Set(jittered).size).toBeGreaterThan(150);
    expect(fatigueFactor({ deltaMax: 0.25 }, 9, 10)).toBeCloseTo(1.225);
    expect(fatigueFactor({ deltaMax: 0.25 }, 2, 10)).toBeLessThan(
      fatigueFactor({ deltaMax: 0.25 }, 8, 10),
    );
    const tremor = Array.from({ length: 50 }, (_, i) =>
      tremorOffset({ amplitudeMs: 30, freqHz: 6 }, i * 37, 0),
    );
    expect(Math.max(...tremor)).toBeLessThanOrEqual(30);
    expect(Math.min(...tremor)).toBeLessThan(0);
    const spasm = applySpasm(150, { p: 1, minMs: 300, maxMs: 800 }, rng());
    expect(spasm).toBeGreaterThanOrEqual(300);
    expect(spasm).toBeLessThanOrEqual(800);
    expect(tapFate(1, 0, rng())).toBe('missed');
    expect(tapFate(0, 1, rng())).toBe('double');
  });

  it('each model can be switched off independently in simulate', () => {
    const severeOnly = (m: string) =>
      simulate('HELLO THERE', {
        preset: PRESETS.severe,
        seed: 5,
        mode: 'single-channel',
        enabled: {
          jitter: false,
          fatigue: false,
          tremor: false,
          spasm: false,
          missedDouble: false,
          slip: false,
          [m]: true,
        },
      });
    const healthy = simulate('HELLO THERE', {
      preset: PRESETS.healthy,
      seed: 5,
      mode: 'single-channel',
    });
    for (const m of ['jitter', 'fatigue', 'tremor']) {
      expect(severeOnly(m).events).not.toEqual(healthy.events);
    }
  });
});

describe('presets', () => {
  it('define four versioned presets with in-range values', () => {
    expect(PRESET_VERSION).toBe(1);
    expect(Object.keys(PRESETS).sort()).toEqual(['healthy', 'mild', 'moderate', 'severe']);
    for (const p of Object.values(PRESETS) as Preset[]) {
      if (p.name !== 'healthy') {
        expect(p.jitter.sigmaFracU).toBeGreaterThanOrEqual(0.1);
        expect(p.jitter.sigmaFracU).toBeLessThanOrEqual(0.4);
      }
      expect(p.fatigue.deltaMax).toBeLessThanOrEqual(0.25);
      expect(p.tremor.freqHz).toBeGreaterThanOrEqual(4);
      expect(p.tremor.freqHz).toBeLessThanOrEqual(8);
      expect([p.spasm.minMs, p.spasm.maxMs]).toEqual([300, 800]);
    }
  });

  it('get monotonically more severe', () => {
    const order = PRESET_NAMES.map((n) => PRESETS[n]);
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1] as Preset;
      const b = order[i] as Preset;
      expect(b.jitter.sigmaFracU).toBeGreaterThan(a.jitter.sigmaFracU);
      expect(b.spasm.p).toBeGreaterThan(a.spasm.p);
    }
  });
});

describe('simulate', () => {
  // Feature: morse-codec-foundation, Property 5: Simulator determinism given a seed
  it(`Property 5: deterministic for (phrase, preset, seed) (seed ${SEED})`, () => {
    fc.assert(
      fc.property(phrase, presetArb, fc.integer(), modeArb, (s, preset, seed, mode) => {
        expect(simulate(s, { preset, seed, mode })).toEqual(simulate(s, { preset, seed, mode }));
      }),
      { seed: SEED, numRuns: 150 },
    );
  });

  // Feature: morse-codec-foundation, Property 6: Clamping bounds always hold
  it(`Property 6: every duration and gap is at least 20 ms (seed ${SEED})`, () => {
    fc.assert(
      fc.property(
        phrase,
        presetArb,
        fc.integer(),
        modeArb,
        fc.integer({ min: 40, max: 400 }),
        (s, preset, seed, mode, u) => {
          const { events } = simulate(s, { preset, seed, mode, unitMs: u });
          for (const e of events) expect(e.duration).toBeGreaterThanOrEqual(MIN_TIMING_MS);
          for (const g of gaps(events)) expect(g).toBeGreaterThanOrEqual(MIN_TIMING_MS - 1e-9);
        },
      ),
      { seed: SEED, numRuns: 200 },
    );
  });

  // Feature: morse-codec-foundation, Property 7: Emitted events satisfy the schema and timestamp accumulation
  it(`Property 7: canonical schema and accumulated timestamps (seed ${SEED})`, () => {
    fc.assert(
      fc.property(phrase, presetArb, fc.integer(), modeArb, (s, preset, seed, mode) => {
        const r = simulate(s, { preset, seed, mode });
        expect(r.sources).toHaveLength(r.events.length);
        let prevEnd = Number.NEGATIVE_INFINITY;
        for (const e of r.events) {
          expect(Object.keys(e).sort()).toEqual(['duration', 'inputId', 'timestamp']);
          expect(isInputId(e.inputId)).toBe(true);
          expect(e.timestamp).toBeGreaterThanOrEqual(prevEnd);
          prevEnd = e.timestamp + e.duration;
        }
      }),
      { seed: SEED, numRuns: 150 },
    );
  });

  // Feature: morse-codec-foundation, Property 8: Healthy preset equals clean timing exactly
  it(`Property 8: healthy equals clean ITU timing (seed ${SEED})`, () => {
    fc.assert(
      fc.property(phrase, fc.integer(), fc.integer({ min: 40, max: 400 }), (s, seed, u) => {
        const { events } = simulate(s, {
          preset: PRESETS.healthy,
          seed,
          mode: 'single-channel',
          unitMs: u,
        });
        const clean = encodeTiming(s, u);
        expect(events.map((e) => e.duration)).toEqual(clean.map((c) => c.duration));
        expect(gaps(events)).toEqual(clean.slice(0, -1).map((c) => c.gap));
      }),
      { seed: SEED, numRuns: 150 },
    );
  });

  // Feature: morse-codec-foundation, Property 9: Two-key slip=0 preserves symbol identity
  it(`Property 9: two-key with slip 0 keys match ground truth (seed ${SEED})`, () => {
    fc.assert(
      fc.property(phrase, presetArb, fc.integer(), (s, preset, seed) => {
        const r = simulate(s, { preset, seed, mode: 'two-key', enabled: { slip: false } });
        r.events.forEach((e, i) => {
          const truth = r.groundTruth[r.sources[i] ?? -1];
          expect(e.inputId).toBe(truth?.symbol === '.' ? 'key-dot' : 'key-dash');
        });
      }),
      { seed: SEED, numRuns: 150 },
    );
  });

  it('single-channel emits sim-impairment; two-key slip can press the other key', () => {
    expect(
      new Set(
        simulate('HELLO', { preset: PRESETS.severe, seed: 1, mode: 'single-channel' }).events.map(
          (e) => e.inputId,
        ),
      ),
    ).toEqual(new Set(['sim-impairment']));
    const slipAll = { ...PRESETS.healthy, slip: { p: 1 } };
    const r = simulate('E', { preset: slipAll, seed: 1, mode: 'two-key' });
    expect(r.events[0]?.inputId).toBe('key-dash');
  });

  it('records missed and doubled taps in sources against unchanged ground truth', () => {
    const drop = { ...PRESETS.healthy, missedDouble: { pMissed: 1, pDouble: 0, microGapMs: 30 } };
    expect(simulate('SOS', { preset: drop, seed: 1, mode: 'single-channel' }).events).toHaveLength(
      0,
    );
    const dup = { ...PRESETS.healthy, missedDouble: { pMissed: 0, pDouble: 1, microGapMs: 30 } };
    const r = simulate('E', { preset: dup, seed: 1, mode: 'single-channel' });
    expect(r.sources).toEqual([0, 0]);
    expect(r.groundTruth).toHaveLength(1);
    expect(gaps(r.events)).toEqual([30]);
  });

  it('defaults to the baseline unit and records the preset version', () => {
    const r = simulate('E', { preset: PRESETS.healthy, seed: 1, mode: 'single-channel' });
    expect(r.unitMs).toBe(BASELINE_UNIT_MS);
    expect(r.presetVersion).toBe(PRESET_VERSION);
  });
});

describe('overlaySeries', () => {
  it('returns aligned clean and perturbed step series on one timeline', () => {
    const o = overlaySeries('SOS', {
      preset: PRESETS.mild,
      seed: 9,
      mode: 'single-channel',
      enabled: { missedDouble: false },
    });
    expect(o.clean).toHaveLength(18);
    expect(o.perturbed).toHaveLength(18);
    expect(o.clean[0]).toEqual({ t: 0, value: 1 });
    expect(o.perturbed.every((p) => p.value === 0 || p.value === 1)).toBe(true);
  });
});
