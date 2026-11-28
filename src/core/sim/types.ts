import type { Classification } from '../codec/types';
import type { InputEvent } from '../input/types';

export type EmissionMode = 'single-channel' | 'two-key';
export type ModelName = 'jitter' | 'fatigue' | 'tremor' | 'spasm' | 'missedDouble' | 'slip';
export type PresetName = 'healthy' | 'mild' | 'moderate' | 'severe';

/** Additive Gaussian noise on durations and gaps; sd = sigmaFracU * unit. */
export interface JitterParams {
  readonly sigmaFracU: number;
}
/** Linear slowdown across the message: f(i) = 1 + deltaMax * (i / N). */
export interface FatigueParams {
  readonly deltaMax: number;
}
/** Sinusoid added to press duration: amplitudeMs * sin(2 pi f t + phi), phase drawn per run. */
export interface TremorParams {
  readonly amplitudeMs: number;
  readonly freqHz: number;
}
/** Per-symbol stuck press: duration overridden by a uniform draw in [minMs, maxMs]. */
export interface SpasmParams {
  readonly p: number;
  readonly minMs: number;
  readonly maxMs: number;
}
/** Per-symbol drop or duplicate; a duplicate follows after microGapMs. */
export interface MissedDoubleParams {
  readonly pMissed: number;
  readonly pDouble: number;
  readonly microGapMs: number;
}
/** Two-key only: per-symbol chance of pressing the other key. */
export interface SlipParams {
  readonly p: number;
}

export interface Preset {
  readonly name: PresetName;
  readonly jitter: JitterParams;
  readonly fatigue: FatigueParams;
  readonly tremor: TremorParams;
  readonly spasm: SpasmParams;
  readonly missedDouble: MissedDoubleParams;
  readonly slip: SlipParams;
}

export interface SimOptions {
  readonly preset: Preset;
  readonly seed: number;
  /** The simulated user's true unit. Defaults to BASELINE_UNIT_MS. */
  readonly unitMs?: number;
  readonly mode: EmissionMode;
  /** Models default to enabled; set false to switch one off. */
  readonly enabled?: Partial<Record<ModelName, boolean>>;
  /** Timestamp of the first press. Defaults to 0. */
  readonly startMs?: number;
}

/** Intended symbol and the boundary after it, from the clean source sequence. */
export interface GroundTruthEntry {
  readonly symbol: Classification['symbol'];
  readonly boundaryAfter: Classification['boundary'];
}

export interface SimResult {
  /** Canonical input events, indistinguishable in shape from physical input. */
  readonly events: InputEvent[];
  readonly groundTruth: GroundTruthEntry[];
  /** For each event, the index of the ground-truth symbol it came from (duplicates repeat it). */
  readonly sources: number[];
  readonly seed: number;
  readonly presetVersion: number;
  readonly unitMs: number;
}
