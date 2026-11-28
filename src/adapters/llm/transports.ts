import {
  assertPredictionInput,
  buildGeminiRequest,
  DEFAULT_GEMINI_MODEL,
  type PredictionInput,
  parseGeminiResponse,
  sanitizeSuggestions,
} from '../../core/predict';
import type { ByokStore } from './byok';
import { PredictionError } from './errors';

/**
 * How a request reaches the model. Both routes run the Law 1 guard on the input right before it
 * leaves, and both send decoded text and recent turns only.
 */

export const RELAY_PATH = '/api/predict';
export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export type Transport = (input: PredictionInput, signal: AbortSignal) => Promise<string[]>;
type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

function fail(status: number): never {
  if (status === 429) throw new PredictionError('rate-limited');
  if (status === 404 || status === 503) throw new PredictionError('not-configured');
  if (status === 400 || status === 413) throw new PredictionError('invalid');
  throw new PredictionError('upstream');
}

async function send(fetchFn: FetchFn, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetchFn(url, init);
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new PredictionError('aborted');
    throw new PredictionError('offline');
  }
}

/** The project's stateless relay (Cloudflare Pages Function). The API key never reaches the page. */
export function createRelayTransport(
  fetchFn: FetchFn = (u, i) => fetch(u, i),
  url = RELAY_PATH,
): Transport {
  return async (input, signal) => {
    const body = JSON.stringify(assertPredictionInput(input));
    const res = await send(fetchFn, url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal,
    });
    if (!res.ok) fail(res.status);
    try {
      const json: unknown = await res.json();
      const list = (json as { suggestions?: unknown } | null)?.suggestions;
      return sanitizeSuggestions(list);
    } catch {
      throw new PredictionError('upstream');
    }
  };
}

/** Direct call to Google with the user's own key (sent in a header, never in the URL). */
export function createByokTransport(
  byok: ByokStore,
  fetchFn: FetchFn = (u, i) => fetch(u, i),
  model = DEFAULT_GEMINI_MODEL,
): Transport {
  return async (input, signal) => {
    const key = byok.get();
    if (!key) throw new PredictionError('not-configured');
    const body = JSON.stringify(buildGeminiRequest(input));
    const res = await send(
      fetchFn,
      `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body,
        signal,
      },
    );
    // Google answers 400/401/403 for a key it does not accept.
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new PredictionError('not-configured');
    }
    if (!res.ok) fail(res.status);
    try {
      return parseGeminiResponse(await res.json());
    } catch {
      throw new PredictionError('upstream');
    }
  };
}

/** The user's own key when one is saved, otherwise the relay. */
export function createTransport(byok: ByokStore, fetchFn?: FetchFn): Transport {
  const own = createByokTransport(byok, fetchFn);
  const relay = createRelayTransport(fetchFn);
  return (input, signal) => (byok.get() ? own(input, signal) : relay(input, signal));
}
