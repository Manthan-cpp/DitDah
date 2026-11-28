/** The fields of a SpeechSynthesisVoice that matter for choosing one. */
export interface VoiceInfo {
  readonly name: string;
  readonly lang: string;
  readonly localService: boolean;
  readonly default: boolean;
}

const norm = (lang: string): string => lang.replace('_', '-').toLowerCase();

/**
 * Choose the most dependable voice. Local voices come first: they work offline (Law 6) and have
 * no network delay. Then an exact match to the user's language, then the same language, then the
 * system default. Returns null when there are no voices, so the browser's default is used.
 */
export function pickVoice<T extends VoiceInfo>(voices: readonly T[], locale: string): T | null {
  const want = norm(locale);
  const wantBase = want.split('-')[0] ?? want;
  let best: T | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const v of voices) {
    const lang = norm(v.lang);
    const score =
      (v.localService ? 100 : 0) +
      (lang === want ? 40 : lang.split('-')[0] === wantBase ? 25 : 0) +
      (v.default ? 10 : 0);
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}
