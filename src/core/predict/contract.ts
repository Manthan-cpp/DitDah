/**
 * What may be sent to the language model, and the guard that enforces it (Law 1).
 *
 * The model receives the decoded text of the message in progress and the last few turns of
 * conversation, as plain strings. Raw timing (timestamps, durations, gaps, the learned unit,
 * confidence scores, tap counts) never goes into a request: the types here cannot carry it,
 * and assertPredictionInput rejects any request that does.
 *
 * This module imports nothing from input, normalizer, simulator, or decoder code, and a lint
 * rule and a test keep it that way.
 */

export const MAX_PREDICTION_TURNS = 6;
export const MAX_UTTERANCE_CHARS = 160;
export const MAX_TURN_CHARS = 200;
export const MIN_PREDICTION_CHARS = 2;

export type TurnRole = 'sender' | 'partner';

export interface ConversationTurn {
  readonly role: TurnRole;
  readonly text: string;
}

export interface PredictionInput {
  /** Decoded text of the message in progress (may contain mistakes or be only initials). */
  readonly utterance: string;
  /** Up to the last six finished turns, oldest first. */
  readonly turns: readonly ConversationTurn[];
}

/** A request that could carry something other than decoded text. */
export class Law1Violation extends Error {
  constructor(where: string) {
    super(`Law 1: prediction input must be decoded text only (${where})`);
    this.name = 'Law1Violation';
  }
}

/** Collapse whitespace, drop control characters and the decoder's unknown-letter mark. */
export function cleanPredictionText(u: unknown, max: number): string {
  if (typeof u !== 'string') return '';
  let out = '';
  for (const ch of u) {
    const c = ch.codePointAt(0) ?? 0;
    if (c === 0xfffd) continue;
    out += c < 32 || c === 127 ? ' ' : ch;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Build a request from decoded text and conversation turns. Only `role` and `text` are read from
 * each turn, so a full session turn (with timestamp, confidence, tapsSaved) is reduced to the two
 * fields the model may see.
 */
export function buildPredictionInput(
  utterance: string,
  turns: readonly { readonly role: string; readonly text: string }[],
): PredictionInput {
  const kept: ConversationTurn[] = [];
  for (const t of turns.slice(-MAX_PREDICTION_TURNS)) {
    const text = cleanPredictionText(t.text, MAX_TURN_CHARS);
    if (text && (t.role === 'sender' || t.role === 'partner')) kept.push({ role: t.role, text });
  }
  return { utterance: cleanPredictionText(utterance, MAX_UTTERANCE_CHARS), turns: kept };
}

const isPlainObject = (u: unknown): u is Record<string, unknown> =>
  typeof u === 'object' &&
  u !== null &&
  !Array.isArray(u) &&
  Object.getPrototypeOf(u) === Object.prototype;

const hasExactKeys = (o: Record<string, unknown>, keys: readonly string[]): boolean => {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => own.includes(k));
};

/**
 * Runtime guard. Throws Law1Violation unless `u` is exactly
 * `{ utterance: string, turns: { role, text }[] }` within the length limits. Extra fields of any
 * kind (timestamp, duration, gap, unit, numbers, nested data) are rejected, not ignored.
 * Error messages name the location, never the value.
 */
export function assertPredictionInput(u: unknown): PredictionInput {
  if (!isPlainObject(u) || !hasExactKeys(u, ['utterance', 'turns']))
    throw new Law1Violation('shape');
  const { utterance, turns } = u;
  if (typeof utterance !== 'string' || utterance.length > MAX_UTTERANCE_CHARS) {
    throw new Law1Violation('utterance');
  }
  if (!Array.isArray(turns) || turns.length > MAX_PREDICTION_TURNS)
    throw new Law1Violation('turns');
  for (const [i, t] of turns.entries()) {
    if (
      !isPlainObject(t) ||
      !hasExactKeys(t, ['role', 'text']) ||
      (t.role !== 'sender' && t.role !== 'partner') ||
      typeof t.text !== 'string' ||
      t.text.length > MAX_TURN_CHARS
    ) {
      throw new Law1Violation(`turns[${i}]`);
    }
  }
  return u as unknown as PredictionInput;
}
