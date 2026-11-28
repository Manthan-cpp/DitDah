import type { InputEvent } from '../input/types';
import { POPULATION_DEFAULT_UNIT_MS, symbolForInputId } from '../input/types';
import {
  type BoundaryCandidate,
  boundaryCandidates,
  type SymbolCandidate,
  symbolCandidates,
} from './bands';

/**
 * Adaptive timing normalizer: an online, per-user estimate of the base unit (one dot) plus soft
 * classification of presses and gaps against it.
 *
 * Law 4: `key-dot` / `key-dash` decide the symbol with p = 1; only gaps are classified from
 * timing. `key-single` / `sim-impairment` classify both press duration and gaps.
 *
 * Learning (EWMA): the unit moves only on observations whose class is clear, and never on a press
 * long enough to be a spasm. Observations are dots (d) and dashes (d / 3) on single-channel input
 * once their probability reaches `confidentP`, and gaps (g) whose most likely class is intra, in
 * every input mode, weighted by that probability. In two-key mode, press length says little about rhythm (people tap
 * the Dash key quickly), so gaps are the learning signal there.
 */

export const UNIT_MIN_MS = 50;
export const UNIT_MAX_MS = 600;

export interface NormalizerOptions {
  /** Starting unit: from calibration, else the population default. */
  unitMs?: number;
  /** EWMA smoothing factor. */
  alpha?: number;
  /** Log-space spread of press durations around 1u / 3u. */
  durationLogSd?: number;
  /** Log-space spread of gaps around 1u / 3u / 7u. */
  gapLogSd?: number;
  /** Minimum top-candidate probability for an observation to update the unit. */
  confidentP?: number;
  /**
   * A press longer than this many units is treated as a spasm: still classified (as a dash), but
   * never used for learning. See SPASM_OUTLIER_UNITS for why it is 6, not 4.5.
   */
  spasmUnits?: number;
  /** Candidates below this probability are dropped before the decoder sees them. */
  candidateFloor?: number;
  /**
   * Robust update: each learning sample is clipped to [u / clip, u * clip] first, so one
   * misread element can move the estimate only a bounded step. 0 or Infinity disables.
   */
  sampleClip?: number;
}

/**
 * Spasm-outlier cutoff, in units of the current estimate. A genuine dash under the severe preset
 * can reach about 3u x 1.25 (fatigue) + 3 sd of jitter (3 x 0.38u) + tremor (0.2u) ~= 5.1u of the
 * starting unit. A 4.5u cutoff would discard real late-message dashes as spasms, so 6u is used.
 * The test suite checks that no genuine severe dash crosses it.
 */
export const SPASM_OUTLIER_UNITS = 6;

/** Defaults; alpha and gapLogSd chosen on the dev corpus (docs/tuning.md). */
export const NORMALIZER_DEFAULTS = Object.freeze({
  alpha: 0.15,
  durationLogSd: 0.3,
  gapLogSd: 0.4,
  confidentP: 0.9,
  spasmUnits: SPASM_OUTLIER_UNITS,
  candidateFloor: 0.02,
  sampleClip: 1.5,
});

export interface NormalizedPress {
  readonly event: InputEvent;
  readonly symbols: readonly SymbolCandidate[];
  /** Classification of the silence before this press; null for the first press. */
  readonly gapBefore: readonly BoundaryCandidate[] | null;
  readonly gapBeforeMs: number | null;
  readonly spasm: boolean;
  /** Unit estimate used to classify this press (before any update it caused). */
  readonly unitMs: number;
}

export interface Normalizer {
  push(event: InputEvent): NormalizedPress;
  classifyGap(gapMs: number): readonly BoundaryCandidate[];
  readonly unitMs: number;
  /** Number of EWMA updates applied so far. */
  readonly updates: number;
  /** Replace the estimate (recalibration). Returns false for invalid values. */
  setUnitMs(unitMs: number): boolean;
}

export const clampUnit = (u: number): number => Math.min(UNIT_MAX_MS, Math.max(UNIT_MIN_MS, u));

export function createNormalizer(options: NormalizerOptions = {}): Normalizer {
  const cfg = { ...NORMALIZER_DEFAULTS, ...options };
  let unit = clampUnit(options.unitMs ?? POPULATION_DEFAULT_UNIT_MS);
  let updates = 0;
  let lastRelease: number | null = null;

  /** EWMA step; `weight` in (0, 1] shrinks the step for less certain observations. */
  const learn = (sample: number, weight = 1): void => {
    if (!Number.isFinite(sample) || sample <= 0) return;
    const a = cfg.alpha * weight;
    if (cfg.sampleClip > 1 && Number.isFinite(cfg.sampleClip)) {
      sample = Math.min(unit * cfg.sampleClip, Math.max(unit / cfg.sampleClip, sample));
    }
    unit = clampUnit((1 - a) * unit + a * sample);
    updates += 1;
  };

  const classifyGap = (g: number): BoundaryCandidate[] =>
    boundaryCandidates(g, unit, cfg.gapLogSd, cfg.candidateFloor);

  return {
    push(event) {
      const u = unit;
      const gapMs = lastRelease === null ? null : event.timestamp - lastRelease;
      const gapBefore = gapMs === null ? null : classifyGap(gapMs);
      const spasm = event.duration > cfg.spasmUnits * u;

      const keySymbol = symbolForInputId(event.inputId);
      const symbols: SymbolCandidate[] = keySymbol
        ? [{ symbol: keySymbol, p: 1 }]
        : spasm
          ? [{ symbol: '-', p: 1 }]
          : symbolCandidates(event.duration, u, cfg.durationLogSd, cfg.candidateFloor);

      // Learn only after classifying, from confident observations.
      const topGap = gapBefore?.[0];
      // Intra-letter gaps are the most common 1u element in every input mode. Learn from a gap
      // whenever intra is its most likely class, weighted by that probability. This limits
      // itself: a letter gap is only taken for intra when it is shorter than about 1.7u.
      if (gapMs !== null && topGap?.boundary === 'intra') learn(gapMs, topGap.p);
      const topSym = symbols[0];
      if (!keySymbol && !spasm && topSym && topSym.p >= cfg.confidentP) {
        learn(topSym.symbol === '.' ? event.duration : event.duration / 3);
      }

      lastRelease = event.timestamp + event.duration;
      return { event, symbols, gapBefore, gapBeforeMs: gapMs, spasm, unitMs: u };
    },
    classifyGap,
    get unitMs() {
      return unit;
    },
    get updates() {
      return updates;
    },
    setUnitMs(u) {
      if (!Number.isFinite(u) || u <= 0) return false;
      unit = clampUnit(u);
      return true;
    },
  };
}

/** Normalize a whole stream with a fresh normalizer. */
export function normalizeStream(
  events: readonly InputEvent[],
  options: NormalizerOptions = {},
): { presses: NormalizedPress[]; finalUnitMs: number; updates: number } {
  const n = createNormalizer(options);
  const presses = events.map((e) => n.push(e));
  return { presses, finalUnitMs: n.unitMs, updates: n.updates };
}
