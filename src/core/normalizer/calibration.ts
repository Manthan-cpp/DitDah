import { POPULATION_DEFAULT_UNIT_MS } from '../input/types';
import { clampUnit } from './normalizer';

/** Raw timings collected during calibration, in ms. */
export interface CalibrationSamples {
  readonly dotDurations: readonly number[];
  readonly dashDurations: readonly number[];
  /** Pauses between symbols inside one letter (e.g. inside S or O). */
  readonly intraGaps: readonly number[];
}

export interface CalibrationEstimate {
  readonly unitMs: number;
  readonly sampleCount: number;
  /** True when enough samples were usable; otherwise the default is returned. */
  readonly calibrated: boolean;
}

/** Fewer usable samples than this and calibration falls back to the default. */
export const MIN_CALIBRATION_SAMPLES = 4;

export function median(values: readonly number[]): number {
  const s = [...values].filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return Number.NaN;
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

/**
 * Initial unit from calibration, using medians so one spasm or slip cannot skew it.
 *
 * Unit-normalized samples: dot durations, intra-letter gaps, and dash durations / 3. Dash
 * samples are included only when dashes are visibly held longer than dots (median dash >= 1.5x
 * median dot). On two separate keys many people tap Dash as quickly as Dot, and dividing those
 * quick taps by 3 would drag the estimate far too low. Samples further than 3x from the first-pass
 * median are dropped as outliers before the final median.
 */
export function estimateUnit(samples: CalibrationSamples): CalibrationEstimate {
  const dotMed = median(samples.dotDurations);
  const dashMed = median(samples.dashDurations);
  const dashHeld = Number.isFinite(dotMed) && Number.isFinite(dashMed) && dashMed >= 1.5 * dotMed;
  const pool = [
    ...samples.dotDurations,
    ...samples.intraGaps,
    ...(dashHeld ? samples.dashDurations.map((d) => d / 3) : []),
  ].filter((x) => Number.isFinite(x) && x > 0);

  const first = median(pool);
  const kept = pool.filter((x) => x <= 3 * first && x >= first / 3);
  if (kept.length < MIN_CALIBRATION_SAMPLES) {
    return { unitMs: POPULATION_DEFAULT_UNIT_MS, sampleCount: kept.length, calibrated: false };
  }
  return {
    unitMs: Math.round(clampUnit(median(kept))),
    sampleCount: kept.length,
    calibrated: true,
  };
}
