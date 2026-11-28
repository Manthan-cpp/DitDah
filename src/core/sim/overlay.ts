import { BASELINE_UNIT_MS, encodeTiming } from '../codec/timing';
import { simulate } from './simulator';
import type { SimOptions } from './types';

export interface OverlayPoint {
  readonly t: number;
  /** 1 while pressed, 0 while released (a step series). */
  readonly value: number;
}

export interface OverlaySeries {
  readonly clean: OverlayPoint[];
  readonly perturbed: OverlayPoint[];
}

const steps = (presses: readonly { start: number; end: number }[]): OverlayPoint[] =>
  presses.flatMap((p) => [
    { t: p.start, value: 1 },
    { t: p.end, value: 0 },
  ]);

/**
 * Clean vs perturbed press timelines on a shared time axis, ready for a chart. Pure data only;
 * rendering belongs to the debug panel.
 */
export function overlaySeries(phrase: string, options: SimOptions): OverlaySeries {
  const unitMs = options.unitMs ?? BASELINE_UNIT_MS;
  const start = options.startMs ?? 0;
  let t = start;
  const clean = encodeTiming(phrase, unitMs).map((e) => {
    const p = { start: t, end: t + e.duration };
    t += e.duration + e.gap;
    return p;
  });
  const perturbed = simulate(phrase, options).events.map((e) => ({
    start: e.timestamp,
    end: e.timestamp + e.duration,
  }));
  return { clean: steps(clean), perturbed: steps(perturbed) };
}
