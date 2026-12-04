import { MORSE_TABLE } from '../codec/char-table';
import { normalize } from '../codec/text-codec';
import { MAX_SUGGESTIONS } from './prompt';

/**
 * Turn the model's answer into suggestions the app can use. The output is untrusted text: keep
 * only characters the Morse codec can send, so every suggestion can be tapped, counted, and
 * vibrated; bound the length; and never return more than three.
 */

export const MAX_SUGGESTION_CHARS = 80;
export const MIN_SUGGESTION_CHARS = 2;

const SUBSTITUTIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[\u2018\u2019\u02bc]/g, "'"],
  [/[\u201c\u201d]/g, '"'],
  [/[\u2013\u2014\u2212]/g, '-'],
  [/\u2026/g, '.'],
];

export function sanitizeSuggestion(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  let s = u;
  for (const [re, to] of SUBSTITUTIONS) s = s.replace(re, to);
  let out = '';
  for (const ch of normalize(s)) if (ch === ' ' || MORSE_TABLE[ch]) out += ch;
  out = out.replace(/\s+/g, ' ').trim().slice(0, MAX_SUGGESTION_CHARS).trim();
  return out.length >= MIN_SUGGESTION_CHARS ? out : null;
}

export function sanitizeSuggestions(u: unknown): string[] {
  if (!Array.isArray(u)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of u) {
    const s = sanitizeSuggestion(item);
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      if (out.length === MAX_SUGGESTIONS) break;
    }
  }
  return out;
}

const isRecord = (u: unknown): u is Record<string, unknown> =>
  typeof u === 'object' && u !== null && !Array.isArray(u);

/** Read `{ suggestions: string[] }` out of a Gemini generateContent response. [] if unusable. */
export function parseGeminiResponse(json: unknown): string[] {
  if (!isRecord(json) || !Array.isArray(json.candidates)) return [];
  const content = isRecord(json.candidates[0]) ? json.candidates[0].content : null;
  const parts = isRecord(content) ? content.parts : null;
  if (!Array.isArray(parts)) return [];
  let text = '';
  for (const part of parts) if (isRecord(part) && typeof part.text === 'string') text += part.text;
  try {
    const raw = text.trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    const jsonText = start >= 0 && end > start ? raw.slice(start, end + 1) : raw;
    const parsed: unknown = JSON.parse(jsonText);
    return isRecord(parsed) ? sanitizeSuggestions(parsed.suggestions) : [];
  } catch {
    return [];
  }
}
