import { MORSE_TABLE } from './char-table';
import { decodeLetter } from './trie';
import type { DecodeReport, DecodeResult, EncodeReport } from './types';

/** Visible placeholder for an unknown letter. Not in the table, so never confused with `?`. */
export const UNKNOWN_CHAR = '\uFFFD';

/** Uppercase, collapse whitespace runs to one space, trim. */
export function normalize(text: string): string {
  return text.toUpperCase().replace(/\s+/g, ' ').trim();
}

/**
 * Text to Morse: `.`/`-`, one space between letters, ` / ` between words. Unsupported characters
 * are skipped and reported in `skipped` (never thrown, never dropped silently).
 */
export function textToMorse(text: string): EncodeReport {
  const skipped: string[] = [];
  const words: string[] = [];
  for (const word of normalize(text).split(' ')) {
    const letters: string[] = [];
    for (const ch of word) {
      const code = MORSE_TABLE[ch];
      if (code) letters.push(code);
      else skipped.push(ch);
    }
    if (letters.length) words.push(letters.join(' '));
  }
  return { morse: words.join(' / '), skipped };
}

/**
 * Morse to text via the trie. Tolerates irregular whitespace. Each unknown letter becomes
 * UNKNOWN_CHAR in `text` and its sentinel is listed in `invalid`.
 */
export function morseToText(morse: string): DecodeReport {
  const invalid: DecodeResult[] = [];
  const words: string[] = [];
  for (const word of morse.trim().split(/\s*\/\s*/)) {
    const letters = word.split(/\s+/).filter(Boolean);
    if (!letters.length) continue;
    let out = '';
    for (const seq of letters) {
      const r = decodeLetter(seq);
      if (r.valid && r.char !== null) out += r.char;
      else {
        out += UNKNOWN_CHAR;
        invalid.push(r);
      }
    }
    words.push(out);
  }
  return { text: words.join(' '), invalid };
}
