import type { Preset, PresetName } from './types';

/**
 * Versioned impairment presets. Change any value and bump PRESET_VERSION, so every reported
 * number stays traceable to the parameters that produced it.
 *
 * Rationale (design.md of the morse-codec-foundation spec):
 * - jitter sigma stays inside the 0.10-0.40 unit band; severe sits near the top.
 * - fatigue caps at a 25% slowdown by the end of a message.
 * - tremor is a small fraction of a 150 ms unit at a mid-band 6 Hz.
 * - spasm, missed/double, and slip probabilities stay low: rare events, not constant noise.
 * - healthy is an exact zero-perturbation control.
 */
export const PRESET_VERSION = 1;

const base = { spasm: { minMs: 300, maxMs: 800 }, microGapMs: 30, freqHz: 6 } as const;

const make = (
  name: PresetName,
  sigma: number,
  deltaMax: number,
  tremorMs: number,
  spasmP: number,
  missDoubleP: number,
  slipP: number,
): Preset =>
  Object.freeze({
    name,
    jitter: { sigmaFracU: sigma },
    fatigue: { deltaMax },
    tremor: { amplitudeMs: tremorMs, freqHz: base.freqHz },
    spasm: { p: spasmP, minMs: base.spasm.minMs, maxMs: base.spasm.maxMs },
    missedDouble: { pMissed: missDoubleP, pDouble: missDoubleP, microGapMs: base.microGapMs },
    slip: { p: slipP },
  });

export const PRESETS: Readonly<Record<PresetName, Preset>> = Object.freeze({
  healthy: make('healthy', 0, 0, 0, 0, 0, 0),
  mild: make('mild', 0.12, 0.08, 8, 0.01, 0.01, 0.01),
  moderate: make('moderate', 0.22, 0.16, 18, 0.03, 0.02, 0.03),
  severe: make('severe', 0.38, 0.25, 30, 0.06, 0.04, 0.05),
});

export const PRESET_NAMES: readonly PresetName[] = ['healthy', 'mild', 'moderate', 'severe'];
