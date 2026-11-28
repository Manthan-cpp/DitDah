import { assertPredictionInput, type PredictionInput } from './contract';

/**
 * The language-model request. One builder serves the relay and the bring-your-own-key path, and
 * it validates its input first, so no other path can put anything but decoded text into a prompt.
 */

/** Model names change often; the relay reads GEMINI_MODEL, and this is only the fallback. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const MAX_SUGGESTIONS = 3;

export const SYSTEM_PROMPT = [
  'You help a person who communicates by tapping Morse code, one letter at a time. Typing is slow and tiring, so they type only the first letters of what they want to say.',
  'You receive the recent conversation and the letters typed so far. The letters may be the first letters of each word, the start of a word, or a full phrase, and they may contain mistakes.',
  'Reply with one to three short, natural phrases the person most plausibly means, most likely first. Each is at most 12 words, in the first person, and fits the conversation.',
  'Use only letters, digits, spaces, and basic punctuation. Do not explain. Do not invent medical, financial, or personal details that the conversation does not support. If the letters are too unclear, return fewer phrases instead of guessing.',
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
    lines.push('Conversation so far:');
    for (const t of input.turns)
      lines.push(`${t.role === 'sender' ? 'User' : 'Partner'}: ${t.text}`);
    lines.push('');
  }
  lines.push(`Letters typed so far: "${input.utterance}"`);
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
      // Room for any hidden reasoning tokens as well as three short phrases.
      maxOutputTokens: 400,
      temperature: 0.4,
    },
  };
}
