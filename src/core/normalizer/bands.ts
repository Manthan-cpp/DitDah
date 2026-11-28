import type { Boundary, MorseSymbol } from '../codec/types';

export interface SymbolCandidate {
  readonly symbol: MorseSymbol;
  readonly p: number;
}

export interface BoundaryCandidate {
  readonly boundary: Boundary;
  readonly p: number;
}

/**
 * Soft confidence bands. Timing noise is roughly proportional to the element length, so the
 * likelihoods are Gaussian in log time around the ITU targets (dot 1u, dash 3u; gaps 1u, 3u, 7u).
 * Nothing is hard-collapsed: candidates below `floor` are dropped and the rest renormalized, so
 * the beam decoder still sees a genuine runner-up inside the ambiguity band.
 */

const z2 = (logValue: number, logTarget: number, sd: number): number =>
  ((logValue - logTarget) / sd) ** 2;

/** P(dot | duration, unit). Equal priors. At d = sqrt(3)u the two are equally likely. */
export function dotProbability(durationMs: number, unitMs: number, logSd: number): number {
  const ld = Math.log(Math.max(durationMs, 1e-6));
  const lu = Math.log(unitMs);
  const logOdds = (z2(ld, lu + Math.log(3), logSd) - z2(ld, lu, logSd)) / 2;
  return 1 / (1 + Math.exp(-logOdds));
}

export function symbolCandidates(
  durationMs: number,
  unitMs: number,
  logSd: number,
  floor: number,
): SymbolCandidate[] {
  const pDot = dotProbability(durationMs, unitMs, logSd);
  return prune(
    [
      { symbol: '.' as const, p: pDot },
      { symbol: '-' as const, p: 1 - pDot },
    ],
    floor,
  );
}

const GAP_TARGETS: readonly [Boundary, number][] = [
  ['intra', 1],
  ['letter', 3],
  ['word', 7],
];

/** P(boundary | gap, unit) over intra / letter / word. */
export function boundaryCandidates(
  gapMs: number,
  unitMs: number,
  logSd: number,
  floor: number,
): BoundaryCandidate[] {
  const lg = Math.log(Math.max(gapMs, 1e-6));
  const lu = Math.log(unitMs);
  const logL = GAP_TARGETS.map(([, k]) => -z2(lg, lu + Math.log(k), logSd) / 2);
  const max = Math.max(...logL);
  const w = logL.map((l) => Math.exp(l - max));
  const sum = w.reduce((a, b) => a + b, 0);
  return prune(
    GAP_TARGETS.map(([boundary], i) => ({ boundary, p: (w[i] ?? 0) / sum })),
    floor,
  );
}

/** Drop candidates below `floor`, renormalize, sort by probability (highest first). */
function prune<T extends { p: number }>(cands: T[], floor: number): T[] {
  const kept = cands.filter((c) => c.p >= floor);
  const list = kept.length ? kept : cands;
  const sum = list.reduce((a, c) => a + c.p, 0);
  return list.map((c) => ({ ...c, p: c.p / sum })).sort((a, b) => b.p - a.p);
}
