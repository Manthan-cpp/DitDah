import { textToMorse } from '../codec/text-codec';

/**
 * Vibration schedule for the return channel. Pure: the same timeline drives navigator.vibrate,
 * the on-screen pulse, and the optional tone, so they cannot drift apart.
 *
 * The Morse comes from the codec's textToMorse (no second encoder). The unit here is the OUTPUT
 * haptic unit, deliberately longer than the user's input unit: MIO's participants found 200 ms
 * and 600 ms hard to tell apart by touch. Never pass the input unit to these functions.
 */

/** Default output unit: dot 275 ms, dash 825 ms. */
export const DEFAULT_OUTPUT_UNIT_MS = 275;
export const OUTPUT_UNIT_MIN_MS = 150;
export const OUTPUT_UNIT_MAX_MS = 600;
/** Pause between parts of a long reply (a deliberate rest, much longer than a word gap). */
export const CHUNK_PAUSE_MS = 3000;
/** Replies up to this length read comfortably by touch. */
export const REPLY_SOFT_LIMIT = 24;
/** Replies longer than this are split into parts at word boundaries. */
export const REPLY_CHUNK_LIMIT = 40;
/**
 * Entries per vibrate() call. The Vibration API lets browsers truncate long patterns, so a
 * reply is sent as several short patterns instead of one that might be cut off silently.
 */
export const MAX_PATTERN_ENTRIES = 89;

export interface HapticSegment {
  readonly on: boolean;
  readonly startMs: number;
  readonly durationMs: number;
  /** For "on" segments: the Morse symbol being felt. */
  readonly symbol: '.' | '-' | null;
}

export interface HapticSchedule {
  readonly segments: readonly HapticSegment[];
  readonly totalMs: number;
  readonly morse: string;
  /** Characters the codec cannot encode (skipped, never silent). */
  readonly skipped: readonly string[];
  readonly unitMs: number;
}

export function clampOutputUnit(unitMs: number): number {
  return Math.min(OUTPUT_UNIT_MAX_MS, Math.max(OUTPUT_UNIT_MIN_MS, unitMs));
}

/** ITU timing at the output unit: dot 1u, dash 3u; gaps 1u within a letter, 3u between letters, 7u between words. */
export function compileSchedule(text: string, unitMs: number, startMs = 0): HapticSchedule {
  const { morse, skipped } = textToMorse(text);
  const segments: HapticSegment[] = [];
  let t = startMs;
  const push = (on: boolean, units: number, symbol: '.' | '-' | null): void => {
    const durationMs = units * unitMs;
    segments.push({ on, startMs: t, durationMs, symbol });
    t += durationMs;
  };
  const words = morse ? morse.split(' / ') : [];
  for (const [wi, word] of words.entries()) {
    const letters = word.split(' ');
    for (const [li, letter] of letters.entries()) {
      for (const [si, s] of [...letter].entries()) {
        push(true, s === '.' ? 1 : 3, s === '.' ? '.' : '-');
        if (si < letter.length - 1) push(false, 1, null);
        else if (li < letters.length - 1) push(false, 3, null);
        else if (wi < words.length - 1) push(false, 7, null);
      }
    }
  }
  return { segments, totalMs: t - startMs, morse, skipped, unitMs };
}

/** Compile several parts into one timeline, separated by a rest. */
export function compileSequence(
  parts: readonly string[],
  unitMs: number,
  pauseMs = CHUNK_PAUSE_MS,
): HapticSchedule {
  const segments: HapticSegment[] = [];
  const skipped: string[] = [];
  const morse: string[] = [];
  let t = 0;
  for (const part of parts) {
    const s = compileSchedule(part, unitMs, t);
    if (!s.segments.length) continue;
    if (segments.length) {
      segments.push({ on: false, startMs: t, durationMs: pauseMs, symbol: null });
      t += pauseMs;
      for (const seg of s.segments) segments.push({ ...seg, startMs: seg.startMs + pauseMs });
      t += s.totalMs;
    } else {
      segments.push(...s.segments);
      t += s.totalMs;
    }
    skipped.push(...s.skipped);
    morse.push(s.morse);
  }
  return { segments, totalMs: t, morse: morse.join(' // '), skipped, unitMs };
}

export interface PatternBatch {
  /** When the first vibration of this batch starts, from the schedule's start. */
  readonly startMs: number;
  /** [on, off, on, ..., on] for navigator.vibrate. */
  readonly pattern: readonly number[];
}

/**
 * Split a schedule into vibrate() calls of at most `maxEntries`. A new call starts at a rest of
 * at least `breakGapMs` (default: never forced), otherwise only when the pattern is full.
 */
export function patternBatches(
  schedule: HapticSchedule,
  maxEntries = MAX_PATTERN_ENTRIES,
  breakGapMs = Number.POSITIVE_INFINITY,
): PatternBatch[] {
  const ons = schedule.segments.filter((s) => s.on);
  const out: { startMs: number; pattern: number[] }[] = [];
  let cur: { startMs: number; pattern: number[] } | null = null;
  let prev: HapticSegment | undefined;
  for (const on of ons) {
    const gap = prev ? on.startMs - (prev.startMs + prev.durationMs) : 0;
    if (!cur || cur.pattern.length + 2 > maxEntries || gap >= breakGapMs) {
      cur = { startMs: on.startMs, pattern: [on.durationMs] };
      out.push(cur);
    } else {
      cur.pattern.push(gap, on.durationMs);
    }
    prev = on;
  }
  return out;
}

/** The segment active at `tMs` (binary search), or null before the start, after the end, or in no segment. */
export function activeAt(schedule: HapticSchedule, tMs: number): HapticSegment | null {
  const segs = schedule.segments;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid] as HapticSegment;
    if (tMs < s.startMs) hi = mid - 1;
    else if (tMs >= s.startMs + s.durationMs) lo = mid + 1;
    else return s;
  }
  return null;
}

export type ReplyLength = 'short' | 'long' | 'chunked';

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Length guidance for the partner's reply box. */
export function replyLength(text: string): ReplyLength {
  const n = squash(text).length;
  return n <= REPLY_SOFT_LIMIT ? 'short' : n <= REPLY_CHUNK_LIMIT ? 'long' : 'chunked';
}

/** Split a reply into parts of at most `limit` characters, at word boundaries where possible. */
export function chunkReply(text: string, limit = REPLY_CHUNK_LIMIT): string[] {
  const chunks: string[] = [];
  let cur = '';
  for (const word of squash(text).split(' ').filter(Boolean)) {
    let w = word;
    while (w.length > limit) {
      if (cur) {
        chunks.push(cur);
        cur = '';
      }
      chunks.push(w.slice(0, limit));
      w = w.slice(limit);
    }
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= limit) cur += ` ${w}`;
    else {
      chunks.push(cur);
      cur = w;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}
