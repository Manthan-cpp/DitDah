import { BASELINE_UNIT_MS, encodeTiming, intendedClassifications } from '../codec/timing';
import type { InputEvent, InputId } from '../input/types';
import { applyJitter, applySpasm, fatigueFactor, tapFate, tremorOffset } from './models';
import { PRESET_VERSION } from './presets';
import { bernoulli, mulberry32 } from './prng';
import type { GroundTruthEntry, ModelName, SimOptions, SimResult } from './types';

/** Physical floor applied after all models: no press or gap is shorter than this. */
export const MIN_TIMING_MS = 20;

/**
 * Synthesize impaired tapping for a phrase. Deterministic for (phrase, options). Pipeline per
 * symbol, in a fixed draw order: fatigue -> jitter -> tremor -> spasm -> clamp -> missed/double
 * -> (two-key) slip. Output events use the canonical input shape, so downstream code cannot tell
 * simulated from physical input.
 */
export function simulate(phrase: string, options: SimOptions): SimResult {
  const { preset, seed, mode, enabled = {}, startMs = 0 } = options;
  const unitMs = options.unitMs ?? BASELINE_UNIT_MS;
  const on = (m: ModelName): boolean => enabled[m] !== false;
  const rng = mulberry32(seed);
  const tremorPhase = rng() * 2 * Math.PI;

  const clean = encodeTiming(phrase, unitMs);
  const groundTruth: GroundTruthEntry[] = intendedClassifications(phrase).map((c) => ({
    symbol: c.symbol,
    boundaryAfter: c.boundary,
  }));

  const events: InputEvent[] = [];
  const sources: number[] = [];
  let t = startMs;
  const n = clean.length;

  for (let i = 0; i < n; i++) {
    const el = clean[i];
    const truth = groundTruth[i];
    if (!el || !truth) continue;

    const f = on('fatigue') ? fatigueFactor(preset.fatigue, i, n) : 1;
    let d = el.duration * f;
    let g = el.gap * f;
    if (on('jitter')) {
      d = applyJitter(d, preset.jitter, unitMs, rng);
      g = applyJitter(g, preset.jitter, unitMs, rng);
    }
    if (on('tremor')) d += tremorOffset(preset.tremor, t, tremorPhase);
    if (on('spasm')) d = applySpasm(d, preset.spasm, rng);
    d = Math.max(MIN_TIMING_MS, d);
    g = Math.max(MIN_TIMING_MS, g);

    const fate = on('missedDouble')
      ? tapFate(preset.missedDouble.pMissed, preset.missedDouble.pDouble, rng)
      : 'normal';

    let inputId: InputId = 'sim-impairment';
    if (mode === 'two-key') {
      const slipped = on('slip') && bernoulli(rng, preset.slip.p);
      const intendedDot = truth.symbol === '.';
      inputId = intendedDot !== slipped ? 'key-dot' : 'key-dash';
    }

    if (fate === 'missed') {
      // The press never happens, but its time still passes before the next press.
      t += d + g;
      continue;
    }
    events.push({ timestamp: t, duration: d, inputId });
    sources.push(i);
    if (fate === 'double') {
      t += d + Math.max(MIN_TIMING_MS, preset.missedDouble.microGapMs);
      events.push({ timestamp: t, duration: d, inputId });
      sources.push(i);
    }
    t += d + g;
  }

  return { events, groundTruth, sources, seed, presetVersion: PRESET_VERSION, unitMs };
}
