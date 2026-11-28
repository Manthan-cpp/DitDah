import { textToMorse } from '../codec/text-codec';

/** Key presses needed to tap `text` in full: every dot and dash (pauses are not taps). */
export function morseTapCount(text: string): number {
  let n = 0;
  for (const ch of textToMorse(text).morse) if (ch === '.' || ch === '-') n += 1;
  return n;
}

/**
 * Taps an accepted phrase saved: what tapping it in full would take, minus what was actually
 * tapped. Negative when the user tapped more than the phrase needed; it is recorded as it is.
 */
export function tapsSaved(acceptedPhrase: string, tapsSpent: number): number {
  return morseTapCount(acceptedPhrase) - Math.max(0, Math.trunc(tapsSpent));
}
