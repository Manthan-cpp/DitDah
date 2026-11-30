import { normalize } from '../codec/text-codec';
import { classifyGap, classifySymbol, intendedClassifications } from '../codec/timing';
import type { BeamOptions } from '../decoder/beam';
import { POPULATION_DEFAULT_UNIT_MS } from '../input/types';
import { type NormalizerOptions, normalizeStream } from '../normalizer/normalizer';
import { PRESETS } from '../sim/presets';
import { simulate } from '../sim/simulator';
import type { EmissionMode, PresetName } from '../sim/types';
import { charErrorRate, wordErrorRate } from './metrics';
import {
  decodeArgmax,
  decodeBaselineFixed,
  decodeBeam,
  PIPELINES,
  type PipelineName,
} from './pipelines';

/**
 * Simulated users tap at different speeds. Seed s gets USER_UNITS_MS[s mod 5] as its true unit,
 * so every phrase and profile sees the same spread. 150 ms is the population default; ALS and
 * tremor users are often slower.
 */
export const USER_UNITS_MS: readonly number[] = [100, 150, 200, 250, 300];

/**
 * Where the decoders start. "uncalibrated": the 150 ms population default (the user skipped
 * calibration). "calibrated": the true unit with a deterministic calibration error cycling
 * through -10%..+10%, standing in for the onboarding estimate.
 */
export type StartCondition = 'uncalibrated' | 'calibrated';
export const START_CONDITIONS: readonly StartCondition[] = ['calibrated', 'uncalibrated'];
const CALIBRATION_ERROR: readonly number[] = [0.9, 1.05, 1.0, 0.95, 1.1];

const mod = (n: number, m: number): number => ((n % m) + m) % m;

export const defaultUnitForSeed = (seed: number): number =>
  USER_UNITS_MS[mod(seed, USER_UNITS_MS.length)] as number;

export function startUnitFor(condition: StartCondition, trueUnitMs: number, seed: number): number {
  if (condition === 'uncalibrated') return POPULATION_DEFAULT_UNIT_MS;
  return Math.round(
    trueUnitMs * (CALIBRATION_ERROR[mod(seed, CALIBRATION_ERROR.length)] as number),
  );
}

export interface EvalConfig {
  phrases: readonly string[];
  presets: readonly PresetName[];
  modes: readonly EmissionMode[];
  seeds: readonly number[];
  /** Defaults to uncalibrated. */
  start?: StartCondition;
  /** True user unit for a seed; defaults to cycling USER_UNITS_MS. */
  unitForSeed?: (seed: number) => number;
  beam: BeamOptions;
  normalizer?: NormalizerOptions;
  /** Optional clock, injected by the caller, to time beam decodes. Core never reads a clock. */
  clock?: () => number;
  /**
   * With a clock, each beam decode is timed this many times and the fastest run counts. Decoding
   * is deterministic, so repeats give the same text; the minimum removes scheduler and garbage
   * collection pauses that belong to the machine, not to the algorithm. Default 3.
   */
  timingRepeats?: number;
}

export interface EvalCell {
  mode: EmissionMode;
  preset: PresetName;
  pipeline: PipelineName;
  runs: number;
  charAccuracy: number;
  wordAccuracy: number;
  exactPhrase: number;
}

export interface EvalResult {
  cells: EvalCell[];
  /** Mean and worst beam-decoder time per word, when a clock was supplied. */
  beamMsPerWord: { mean: number; max: number } | null;
}

export function runEvaluation(config: EvalConfig): EvalResult {
  const unitFor = config.unitForSeed ?? defaultUnitForSeed;
  const start = config.start ?? 'uncalibrated';
  const acc = new Map<string, { runs: number; cer: number; wer: number; exact: number }>();
  let beamTime = 0;
  let beamWords = 0;
  let beamMax = 0;

  for (const mode of config.modes) {
    for (const preset of config.presets) {
      for (const phrase of config.phrases) {
        const truth = normalize(phrase);
        const words = Math.max(1, truth.split(' ').length);
        for (const seed of config.seeds) {
          const trueUnit = unitFor(seed);
          const sim = { preset: PRESETS[preset], seed, mode, unitMs: trueUnit };
          const { events } = simulate(phrase, sim);
          const unitMs = startUnitFor(start, trueUnit, seed);
          // One normalizer pass, shared by both adaptive decoders so they see identical input.
          const { presses } = normalizeStream(events, { ...config.normalizer, unitMs });
          for (const pipeline of PIPELINES) {
            let out: string;
            if (pipeline === 'baseline-fixed') {
              // Same starting unit as the others, but it never adapts.
              out = decodeBaselineFixed(events, unitMs);
            } else if (pipeline === 'adaptive-only') {
              out = decodeArgmax(presses);
            } else {
              const clock = config.clock;
              out = decodeBeam(presses, config.beam);
              if (clock) {
                let fastest = Number.POSITIVE_INFINITY;
                for (let r = 0; r < (config.timingRepeats ?? 3); r++) {
                  const t0 = clock();
                  decodeBeam(presses, config.beam);
                  fastest = Math.min(fastest, clock() - t0);
                }
                beamTime += fastest;
                beamWords += words;
                beamMax = Math.max(beamMax, fastest / words);
              }
            }
            const key = `${mode}|${preset}|${pipeline}`;
            const a = acc.get(key) ?? { runs: 0, cer: 0, wer: 0, exact: 0 };
            a.runs += 1;
            a.cer += Math.min(1, charErrorRate(truth, out));
            a.wer += Math.min(1, wordErrorRate(truth, out));
            a.exact += out === truth ? 1 : 0;
            acc.set(key, a);
          }
        }
      }
    }
  }

  const cells: EvalCell[] = [];
  for (const [key, a] of acc) {
    const [mode, preset, pipeline] = key.split('|') as [EmissionMode, PresetName, PipelineName];
    cells.push({
      mode,
      preset,
      pipeline,
      runs: a.runs,
      charAccuracy: 1 - a.cer / a.runs,
      wordAccuracy: 1 - a.wer / a.runs,
      exactPhrase: a.exact / a.runs,
    });
  }
  const beamMsPerWord =
    config.clock && beamWords ? { mean: beamTime / beamWords, max: beamMax } : null;
  return { cells, beamMsPerWord };
}

export interface ClassificationCell {
  preset: PresetName;
  classifier: 'fixed' | 'adaptive';
  symbolAccuracy: number;
  boundaryAccuracy: number;
  presses: number;
}

/**
 * Per-press classification accuracy before any decoding, on full-timing input, starting from the
 * population default (no calibration): the fixed 150 ms thresholds versus the adaptive
 * normalizer. Missed and doubled taps are switched off so each press lines up with its intended
 * symbol.
 */
export function classificationAccuracy(
  config: Pick<EvalConfig, 'phrases' | 'presets' | 'seeds' | 'unitForSeed' | 'normalizer'>,
): ClassificationCell[] {
  const unitFor = config.unitForSeed ?? defaultUnitForSeed;
  const out: ClassificationCell[] = [];
  for (const preset of config.presets) {
    const hits = { fixed: [0, 0], adaptive: [0, 0] };
    let n = 0;
    for (const phrase of config.phrases) {
      const truth = intendedClassifications(phrase);
      for (const seed of config.seeds) {
        const { events } = simulate(phrase, {
          preset: PRESETS[preset],
          seed,
          mode: 'single-channel',
          unitMs: unitFor(seed),
          enabled: { missedDouble: false },
        });
        const { presses } = normalizeStream(events, config.normalizer);
        events.forEach((e, i) => {
          const want = truth[i];
          if (!want) return;
          n += 1;
          const next = events[i + 1];
          const gap = next ? next.timestamp - (e.timestamp + e.duration) : null;
          const fixedSym = classifySymbol(e.duration, POPULATION_DEFAULT_UNIT_MS);
          const fixedB = gap === null ? 'word' : classifyGap(gap, POPULATION_DEFAULT_UNIT_MS);
          const adaptSym = presses[i]?.symbols[0]?.symbol;
          const adaptB = presses[i + 1]?.gapBefore?.[0]?.boundary ?? 'word';
          hits.fixed[0] = (hits.fixed[0] ?? 0) + (fixedSym === want.symbol ? 1 : 0);
          hits.fixed[1] = (hits.fixed[1] ?? 0) + (fixedB === want.boundary ? 1 : 0);
          hits.adaptive[0] = (hits.adaptive[0] ?? 0) + (adaptSym === want.symbol ? 1 : 0);
          hits.adaptive[1] = (hits.adaptive[1] ?? 0) + (adaptB === want.boundary ? 1 : 0);
        });
      }
    }
    for (const classifier of ['fixed', 'adaptive'] as const) {
      out.push({
        preset,
        classifier,
        symbolAccuracy: (hits[classifier][0] ?? 0) / n,
        boundaryAccuracy: (hits[classifier][1] ?? 0) / n,
        presses: n,
      });
    }
  }
  return out;
}
