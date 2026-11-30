import {
  DEFAULT_OUTPUT_UNIT_MS,
  OUTPUT_UNIT_MAX_MS,
  OUTPUT_UNIT_MIN_MS,
} from '../haptics/schedule';
import { POPULATION_DEFAULT_UNIT_MS } from '../input/types';

/**
 * Conversation and settings state. Four slices, as designed: profile (timing), draft (the message
 * being tapped), turns (a bounded ring buffer), connectivity and demo switches (not persisted). Pure data and
 * validators; persistence, sync, and clocks live in adapters.
 *
 * What the draft keeps across a reload: decoded words and the tap count. The letter in progress
 * is not kept, because the decoder's timing state is not persisted and could not resume it.
 */

export const SESSION_SCHEMA_VERSION = 1 as const;
export const MAX_TURNS = 200;
export const MAX_DRAFT_WORDS = 100;
export const MAX_TEXT_CHARS = 500;
export const MAX_WORD_CHARS = 40;
export const SPEECH_RATE_MIN = 0.7;
export const SPEECH_RATE_MAX = 1.3;
export const SPEECH_RATE_DEFAULT = 1;
export const INPUT_UNIT_MIN_MS = 50;
export const INPUT_UNIT_MAX_MS = 600;

export type Role = 'sender' | 'partner';
export type InputMode = '2-key' | '1-key';

export interface Profile {
  /** The user's own input unit (one dot), learned by calibration and refined while tapping. */
  readonly unitMs: number;
  /** Return-channel vibration unit. Separate from, and slower than, the input unit. */
  readonly outputUnitMs: number;
  readonly calibrated: boolean;
  readonly inputMode: InputMode;
}

export interface Prefs {
  readonly speakIncrementally: boolean;
  readonly speechRate: number;
  /** Phrase suggestions on. Only set after the privacy notice is confirmed. */
  readonly predictionEnabled: boolean;
  /** Reduce motion regardless of the system setting. */
  readonly reduceMotion: boolean;
}

export interface DraftWord {
  readonly text: string;
  readonly confidence: number;
  readonly lowConfidence: boolean;
}

export interface Draft {
  readonly words: readonly DraftWord[];
  /** Key presses spent on this message so far. */
  readonly taps: number;
}

export interface Turn {
  readonly id: string;
  readonly role: Role;
  readonly text: string;
  /** Lowest word confidence in a decoded message. */
  readonly confidence?: number;
  /** Taps saved by an accepted suggestion (negative if the phrase needed fewer taps). */
  readonly tapsSaved?: number;
  /** Wall-clock ms for display only. Never used for timing (Law 3). */
  readonly timestamp: number;
}

/** Demo-only switches. Never saved: a reload always returns to normal. */
export interface Demo {
  /** Blindfold test: silence audio on the tapping device so only vibration and the pulse remain. */
  readonly blindfold: boolean;
}

export interface Connectivity {
  readonly online: boolean;
  readonly llmAvailable: boolean;
}

export interface SessionState {
  readonly schemaVersion: typeof SESSION_SCHEMA_VERSION;
  readonly profile: Profile;
  readonly prefs: Prefs;
  readonly draft: Draft;
  readonly turns: readonly Turn[];
  readonly connectivity: Connectivity;
  readonly demo: Demo;
}

export const DEFAULT_PROFILE: Profile = Object.freeze({
  unitMs: POPULATION_DEFAULT_UNIT_MS,
  outputUnitMs: DEFAULT_OUTPUT_UNIT_MS,
  calibrated: false,
  inputMode: '2-key',
});

export const DEFAULT_PREFS: Prefs = Object.freeze({
  speakIncrementally: true,
  speechRate: SPEECH_RATE_DEFAULT,
  predictionEnabled: false,
  reduceMotion: false,
});

export const EMPTY_DRAFT: Draft = Object.freeze({ words: [], taps: 0 });

export function initialSession(): SessionState {
  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    profile: DEFAULT_PROFILE,
    prefs: DEFAULT_PREFS,
    draft: EMPTY_DRAFT,
    turns: [],
    connectivity: { online: true, llmAvailable: true },
    demo: { blindfold: false },
  };
}

// ---------------------------------------------------------------------------------------------
// Validators. Anything read from storage or another tab is untrusted.

export const isRecord = (u: unknown): u is Record<string, unknown> =>
  typeof u === 'object' && u !== null && !Array.isArray(u);

const finite = (u: unknown): u is number => typeof u === 'number' && Number.isFinite(u);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Strip control characters and cap the length. */
export function cleanText(u: unknown, max = MAX_TEXT_CHARS): string {
  if (typeof u !== 'string') return '';
  let out = '';
  for (const ch of u) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 32 && c !== 127) out += ch;
  }
  return out.trim().slice(0, max);
}

export function applyProfilePatch(base: Profile, patch: unknown): Profile {
  if (!isRecord(patch)) return base;
  const unitMs = finite(patch.unitMs)
    ? clamp(Math.round(patch.unitMs), INPUT_UNIT_MIN_MS, INPUT_UNIT_MAX_MS)
    : base.unitMs;
  const outputUnitMs = finite(patch.outputUnitMs)
    ? clamp(Math.round(patch.outputUnitMs), OUTPUT_UNIT_MIN_MS, OUTPUT_UNIT_MAX_MS)
    : base.outputUnitMs;
  const calibrated = typeof patch.calibrated === 'boolean' ? patch.calibrated : base.calibrated;
  const inputMode =
    patch.inputMode === '2-key' || patch.inputMode === '1-key' ? patch.inputMode : base.inputMode;
  return unitMs === base.unitMs &&
    outputUnitMs === base.outputUnitMs &&
    calibrated === base.calibrated &&
    inputMode === base.inputMode
    ? base
    : { unitMs, outputUnitMs, calibrated, inputMode };
}

export function applyPrefsPatch(base: Prefs, patch: unknown): Prefs {
  if (!isRecord(patch)) return base;
  const speakIncrementally =
    typeof patch.speakIncrementally === 'boolean'
      ? patch.speakIncrementally
      : base.speakIncrementally;
  const speechRate = finite(patch.speechRate)
    ? clamp(Math.round(patch.speechRate * 100) / 100, SPEECH_RATE_MIN, SPEECH_RATE_MAX)
    : base.speechRate;
  const predictionEnabled =
    typeof patch.predictionEnabled === 'boolean' ? patch.predictionEnabled : base.predictionEnabled;
  const reduceMotion =
    typeof patch.reduceMotion === 'boolean' ? patch.reduceMotion : base.reduceMotion;
  return speakIncrementally === base.speakIncrementally &&
    reduceMotion === base.reduceMotion &&
    speechRate === base.speechRate &&
    predictionEnabled === base.predictionEnabled
    ? base
    : { speakIncrementally, speechRate, predictionEnabled, reduceMotion };
}

export function sanitizeDraftWord(u: unknown): DraftWord | null {
  if (!isRecord(u)) return null;
  const text = cleanText(u.text, MAX_WORD_CHARS);
  if (!text) return null;
  const confidence = finite(u.confidence) ? clamp(u.confidence, 0, 1) : 1;
  return { text, confidence, lowConfidence: u.lowConfidence === true };
}

export function sanitizeWords(u: unknown): DraftWord[] {
  if (!Array.isArray(u)) return [];
  const out: DraftWord[] = [];
  for (const w of u.slice(0, MAX_DRAFT_WORDS)) {
    const word = sanitizeDraftWord(w);
    if (word) out.push(word);
  }
  return out;
}

export function sanitizeTurn(u: unknown): Turn | null {
  if (!isRecord(u)) return null;
  const id = cleanText(u.id, 64);
  const text = cleanText(u.text);
  if (!id || !text || (u.role !== 'sender' && u.role !== 'partner')) return null;
  const turn: { -readonly [K in keyof Turn]: Turn[K] } = {
    id,
    role: u.role,
    text,
    timestamp: finite(u.timestamp) ? u.timestamp : 0,
  };
  if (finite(u.confidence)) turn.confidence = clamp(u.confidence, 0, 1);
  if (finite(u.tapsSaved)) turn.tapsSaved = Math.trunc(u.tapsSaved);
  return turn;
}

export function sanitizeCount(u: unknown): number {
  return finite(u) ? clamp(Math.trunc(u), 0, 1_000_000) : 0;
}

/** Rebuild a state from untrusted data (storage). Returns null when it is not a session at all. */
export function parseSession(u: unknown): SessionState | null {
  if (!isRecord(u) || u.schemaVersion !== SESSION_SCHEMA_VERSION) return null;
  const turns: Turn[] = [];
  const seen = new Set<string>();
  if (Array.isArray(u.turns)) {
    for (const t of u.turns) {
      const turn = sanitizeTurn(t);
      if (turn && !seen.has(turn.id)) {
        seen.add(turn.id);
        turns.push(turn);
      }
    }
  }
  const draft = isRecord(u.draft)
    ? { words: sanitizeWords(u.draft.words), taps: sanitizeCount(u.draft.taps) }
    : EMPTY_DRAFT;
  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    profile: applyProfilePatch(DEFAULT_PROFILE, u.profile),
    prefs: applyPrefsPatch(DEFAULT_PREFS, u.prefs),
    draft,
    turns: turns.slice(-MAX_TURNS),
    connectivity: { online: true, llmAvailable: true },
    demo: { blindfold: false },
  };
}

/** The persisted form: everything except connectivity and the demo switches. */
export function serializeSession(s: SessionState): string {
  const { connectivity: _connectivity, demo: _demo, ...persisted } = s;
  return JSON.stringify(persisted);
}
