import { assertPredictionInput, type PredictionInput } from './contract';

/**
 * The language-model request. One builder serves the relay and the bring-your-own-key path, and
 * it validates its input first, so no other path can put anything but decoded text into a prompt.
 */

/** Model names change often; the relay reads GEMINI_MODEL, and this is only the fallback. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const MAX_SUGGESTIONS = 3;

export const SYSTEM_PROMPT = [
  'You reconstruct clear, natural English sentences from Morse-code letter output.',
  'Because the user focuses on tapping individual letters, the input often arrives either as continuous run-on letters with missing spaces (e.g., "INEEDWATERTODAY" or "CANUHELPME"), as space-separated single letters (e.g., "H E L L O"), or with typos, dropped letters, or jumbled word order.',
  'Insert spaces at the right word boundaries in run-on letter sequences, merge space-separated letters into whole words, and correct minor Morse typos or scrambled characters to form natural English sentences.',
  'Stick strictly to the actual letters and words provided plus the recent conversation history—never invent unrelated canned phrases or assume a medical or emergency topic unless the letters clearly point to it.',
  'Preserve every distinct request, phrase, or sentiment present in the input (for example, if two phrases appear, combine all of them into one natural response rather than dropping earlier words).',
  'Reply with one to three concise, natural English reconstructions, with the most faithful reconstruction first (at most 24 words each).',
  'Use only letters, digits, spaces, and basic punctuation. Do not explain; if the input is truly empty or unintelligible even with context, return fewer options.',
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
      temperature: 0.25,
    },
  };
}
