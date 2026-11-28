import type { InputEvent } from './types';

/**
 * Silence flush. The event stream has no "silence" event: an event arrives only when a press
 * ends, so without a next press the last letter or word would never commit. The tracker turns
 * elapsed silence into explicit commits. Core reads no clock; callers pass monotonic `now`.
 *
 * The 3u / 7u defaults are silence DEADLINES (ITU letter and word gaps), used only when no next
 * press arrives. When a next press does arrive, its actual gap is measured from the events and
 * classified downstream with its own thresholds (2u / 5u fixed baseline midpoints), so a 5-7u
 * gap can still be a word boundary. Commits here are lower bounds, not the classifier.
 */

export type BoundaryKind = 'letter' | 'word';

export interface SilenceCommit {
  readonly kind: BoundaryKind;
  /** Exact deadline time (last release + threshold * unit), not the time it was noticed. */
  readonly at: number;
}

export type GapPhase = 'idle' | 'pressing' | 'open' | 'letter';

export interface GapSnapshot {
  readonly phase: GapPhase;
  readonly silenceMs: number;
  /** 0..1 progress toward the letter deadline. */
  readonly letterProgress: number;
  /** 0..1 progress toward the word deadline. */
  readonly wordProgress: number;
  readonly commits: readonly SilenceCommit[];
}

export interface GapTrackerOptions {
  unitMs: number;
  letterCommitUnits?: number;
  wordCommitUnits?: number;
}

export interface GapTracker {
  pressStarted(now: number): readonly SilenceCommit[];
  pressCancelled(now: number): readonly SilenceCommit[];
  observe(event: InputEvent): readonly SilenceCommit[];
  advance(now: number): GapSnapshot;
  /** Returns false (unit unchanged) for non-finite or non-positive values. */
  setUnitMs(unitMs: number): boolean;
  readonly unitMs: number;
  readonly letterCommitUnits: number;
  readonly wordCommitUnits: number;
}

const validUnit = (u: number): boolean => Number.isFinite(u) && u > 0;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export function createGapTracker(options: GapTrackerOptions): GapTracker {
  const { unitMs: initialUnit, letterCommitUnits = 3, wordCommitUnits = 7 } = options;
  if (!validUnit(initialUnit)) throw new RangeError(`unitMs must be > 0, got ${initialUnit}`);
  if (!validUnit(letterCommitUnits) || !validUnit(wordCommitUnits)) {
    throw new RangeError('commit units must be finite and > 0');
  }
  if (wordCommitUnits <= letterCommitUnits) {
    throw new RangeError('wordCommitUnits must be greater than letterCommitUnits');
  }

  let unitMs = initialUnit;
  let lastRelease: number | null = null;
  let active = 0;
  let committed: 'none' | BoundaryKind = 'none';

  const letterAt = (release: number): number => release + letterCommitUnits * unitMs;
  const wordAt = (release: number): number => release + wordCommitUnits * unitMs;

  /** Emit every commit whose deadline is at or before `now`, in order, each once. */
  const flush = (now: number): SilenceCommit[] => {
    if (lastRelease === null || active > 0 || committed === 'word') return [];
    const out: SilenceCommit[] = [];
    if (committed === 'none' && now >= letterAt(lastRelease)) {
      out.push({ kind: 'letter', at: letterAt(lastRelease) });
      committed = 'letter';
    }
    if (committed === 'letter' && now >= wordAt(lastRelease)) {
      out.push({ kind: 'word', at: wordAt(lastRelease) });
      committed = 'word';
    }
    return out;
  };

  return {
    pressStarted(now) {
      const commits = flush(now);
      active += 1;
      return commits;
    },
    pressCancelled(now) {
      active = Math.max(0, active - 1);
      return flush(now);
    },
    observe(event) {
      // Without a prior pressStarted (simulated streams), silence up to the press is flushed here.
      const commits = active > 0 ? [] : flush(event.timestamp);
      active = Math.max(0, active - 1);
      lastRelease = event.timestamp + event.duration;
      committed = 'none';
      return commits;
    },
    advance(now) {
      if (active > 0) {
        return { phase: 'pressing', silenceMs: 0, letterProgress: 0, wordProgress: 0, commits: [] };
      }
      if (lastRelease === null || committed === 'word') {
        return { phase: 'idle', silenceMs: 0, letterProgress: 0, wordProgress: 0, commits: [] };
      }
      const release = lastRelease;
      const commits = flush(now);
      const silenceMs = Math.max(0, now - release);
      // flush() updates `committed`; re-read it with its full type.
      const state = committed as 'none' | BoundaryKind;
      const wordDone = state === 'word';
      return {
        phase: wordDone ? 'idle' : state === 'letter' ? 'letter' : 'open',
        silenceMs,
        letterProgress: clamp01(silenceMs / (letterCommitUnits * unitMs)),
        wordProgress: wordDone ? 1 : clamp01(silenceMs / (wordCommitUnits * unitMs)),
        commits,
      };
    },
    setUnitMs(u) {
      if (!validUnit(u)) return false;
      unitMs = u;
      return true;
    },
    get unitMs() {
      return unitMs;
    },
    letterCommitUnits,
    wordCommitUnits,
  };
}
