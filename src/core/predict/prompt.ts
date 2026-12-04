import { assertPredictionInput, type PredictionInput } from './contract';

/**
 * The language-model request. One builder serves the relay and the bring-your-own-key path, and
 * it validates its input first, so no other path can put anything but decoded text into a prompt.
 */

/** Model names change often; the relay reads GEMINI_MODEL, and this is only the fallback. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview';
export const FALLBACK_GEMINI_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
] as const;
export const MAX_SUGGESTIONS = 3;

export const SYSTEM_PROMPT = [
  'You reconstruct clear, complete, grammatically natural English sentences from Morse-code letter output in an assistive voice communication app (used for everyday conversation, requests, feelings, and physical needs).',
  'Because the user taps one letter at a time and watches a letter timer, pauses between letters often split words oddly ("I LE G PA N") or join words together ("ILEGPAN"), and fast tapping may drop a vowel or letter or skip helper words (pronouns, articles, linking verbs).',
  'Compare both the raw spaced text and the continuous joined letters, split or merge into real English words, preserve every recognizable content word present (fixing adjacent misspelled/truncated words to match it in context rather than replacing recognizable words with unrelated ones), restore omitted letters, and ALWAYS supply the missing connecting verb/preposition/article so the first suggestion is a grammatically complete natural English sentence.',
  'Never echo back unspaced gibberish or fragmented nonsense words, and never invent unrelated words/topics from thin air.',
  'Prioritize the actual decoded letters of the current message; use recent conversation history only to clarify genuine ambiguity or short replies (never force unrelated earlier turns into a standalone phrase).',
  'Reply with one to three concise, natural English sentences or phrases (at most 24 words each). Use only letters, digits, spaces, and basic punctuation. Do not explain.',
].join(' ');

export interface GeminiRequest {
  readonly systemInstruction: { readonly parts: readonly { readonly text: string }[] };
  readonly contents: readonly {
    readonly role: 'user';
    readonly parts: readonly { readonly text: string }[];
  }[];
  readonly generationConfig: {
    readonly responseMimeType: 'application/json';
    readonly responseJsonSchema: unknown;
    readonly maxOutputTokens: number;
    readonly temperature: number;
    readonly thinkingConfig: { readonly thinkingLevel: 'minimal' };
  };
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: MAX_SUGGESTIONS,
    },
  },
  required: ['suggestions'],
  additionalProperties: false,
} as const;

function userMessage(input: PredictionInput): string {
  const lines: string[] = [];
  if (input.turns.length) {
    lines.push('Recent conversation (secondary context only):');
    for (const t of input.turns)
      lines.push(`${t.role === 'sender' ? 'User' : 'Partner'}: ${t.text}`);
    lines.push('');
  }
  lines.push(`Decoded text: "${input.utterance}"`);
  const joined = input.utterance.replace(/\s+/g, '');
  if (joined && joined !== input.utterance) {
    lines.push(`Joined letters (ignoring pauses): "${joined}"`);
  }
  return lines.join('\n');
}

export function buildGeminiRequest(input: unknown): GeminiRequest {
  const safe = assertPredictionInput(input); // Law 1: the single choke point
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: userMessage(safe) }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: RESPONSE_SCHEMA,
      // Headroom for minimal reasoning + up to three complete sentences.
      maxOutputTokens: 1000,
      temperature: 0.2,
      thinkingConfig: { thinkingLevel: 'minimal' },
    },
  };
}
