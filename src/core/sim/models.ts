import { bernoulli, gaussian, type Rng, uniform } from './prng';
import type { FatigueParams, JitterParams, SpasmParams, TremorParams } from './types';

/**
 * Impairment models. Each is a small pure function of its inputs and an explicit Rng, and each
 * is a no-op when its parameters are zero. Composition and clamping happen in simulator.ts.
 */

/** Additive Gaussian jitter: value + N(0, (sigma * unit)^2). */
export function applyJitter(valueMs: number, p: JitterParams, unitMs: number, rng: Rng): number {
  return p.sigmaFracU > 0 ? valueMs + gaussian(rng) * p.sigmaFracU * unitMs : valueMs;
}

/** Fatigue multiplier f(i) = 1 + deltaMax * (i / N). Monotonic in i; 1 at the start. */
export function fatigueFactor(p: FatigueParams, index: number, total: number): number {
  return total > 0 ? 1 + p.deltaMax * (index / total) : 1;
}

/** Tremor added to a press that starts at `tMs`: A * sin(2 pi f t + phi). */
export function tremorOffset(p: TremorParams, tMs: number, phase: number): number {
  return p.amplitudeMs > 0
    ? p.amplitudeMs * Math.sin(2 * Math.PI * p.freqHz * (tMs / 1000) + phase)
    : 0;
}

/** Stuck press: with probability p, the duration becomes a uniform draw in [minMs, maxMs]. */
export function applySpasm(durationMs: number, p: SpasmParams, rng: Rng): number {
  return bernoulli(rng, p.p) ? uniform(rng, p.minMs, p.maxMs) : durationMs;
}

export type TapFate = 'normal' | 'missed' | 'double';

/** Missed or doubled tap. One uniform draw decides, so the two outcomes are exclusive. */
export function tapFate(pMissed: number, pDouble: number, rng: Rng): TapFate {
  if (pMissed <= 0 && pDouble <= 0) return 'normal';
  const r = rng();
  if (r < pMissed) return 'missed';
  if (r < pMissed + pDouble) return 'double';
  return 'normal';
}
