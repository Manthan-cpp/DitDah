/**
 * The single source of truth for Morse symbols: ITU-R M.1677-1 letters, digits, and
 * punctuation, plus one documented conversational extension (`!`).
 *
 * Excluded on purpose: the ITU multiplication sign (its code is identical to X) and all
 * prosigns.
 */
export const MORSE_TABLE: Readonly<Record<string, string>> = Object.freeze({
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  '.': '.-.-.-',
  ',': '--..--',
  ':': '---...',
  '?': '..--..',
  "'": '.----.',
  '-': '-....-',
  '/': '-..-.',
  '(': '-.--.',
  ')': '-.--.-',
  '"': '.-..-.',
  '=': '-...-',
  '+': '.-.-.',
  '@': '.--.-.',
  // Conversational extension, not part of ITU-R M.1677-1.
  '!': '-.-.--',
});

/** Characters supported by the codec (keys of MORSE_TABLE). */
export const SUPPORTED_CHARS: readonly string[] = Object.freeze(Object.keys(MORSE_TABLE));

/** Non-ITU characters included in the table. */
export const NON_ITU_EXTENSIONS: readonly string[] = Object.freeze(['!']);

/** Longest code in the table (6 symbols). */
export const MAX_CODE_LENGTH = Math.max(...Object.values(MORSE_TABLE).map((c) => c.length));
