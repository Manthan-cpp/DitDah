import { assertPredictionInput, Law1Violation } from '../../src/core/predict/contract';
import { parseGeminiResponse } from '../../src/core/predict/parse';
import {
  buildGeminiRequest,
  DEFAULT_GEMINI_MODEL,
  FALLBACK_GEMINI_MODELS,
} from '../../src/core/predict/prompt';
import type { RateLimiter } from './rate-limit';

/**
 * Stateless relay to Gemini. The API key lives in the host's environment and is never sent to
 * the browser. Nothing is stored, and request text is never logged.
 *
 * The body must be exactly decoded text and recent turns (Law 1); anything else is refused
 * before any call to Google is made.
 */

export interface RelayEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  RATE_LIMIT_PER_MINUTE?: string;
}

export interface RelayDeps {
  fetchFn: (url: string, init: RequestInit) => Promise<Response>;
  limiter: RateLimiter;
  now: () => number;
}

const MAX_BODY_CHARS = 4000;
const UPSTREAM_TIMEOUT_MS = 18000; // outer budget across primary + fallback models
const PER_MODEL_TIMEOUT_MS = 6500; // cap each attempt so slow/stalled models fail over quickly
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

const json = (status: number, body: unknown, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra },
  });

export async function handlePredict(
  request: Request,
  env: RelayEnv,
  deps: RelayDeps,
): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method' }, { allow: 'POST' });

  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return json(503, { error: 'not-configured' });

  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const gate = deps.limiter.check(ip, deps.now());
  if (!gate.allowed)
    return json(429, { error: 'rate-limited' }, { 'retry-after': String(gate.retryAfterSec) });

  let text: string;
  try {
    text = await request.text();
  } catch {
    return json(400, { error: 'invalid' });
  }
  if (text.length > MAX_BODY_CHARS) return json(413, { error: 'too-large' });

  let upstreamBody: string;
  try {
    const input = assertPredictionInput(JSON.parse(text));
    upstreamBody = JSON.stringify(buildGeminiRequest(input));
  } catch (e) {
    return json(400, { error: e instanceof Law1Violation ? 'invalid' : 'invalid' });
  }

  const configured = env.GEMINI_MODEL?.trim();
  const models = configured ? [configured] : [DEFAULT_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS];
  const outer = new AbortController();
  const outerTimer = setTimeout(() => outer.abort(), UPSTREAM_TIMEOUT_MS);
  let sawRateLimit = false;
  try {
    for (const model of models) {
      if (outer.signal.aborted) break;
      const attempt = new AbortController();
      const attemptTimer = setTimeout(() => attempt.abort(), PER_MODEL_TIMEOUT_MS);
      const onOuterAbort = (): void => attempt.abort();
      outer.signal.addEventListener('abort', onOuterAbort, { once: true });
      try {
        const res = await deps.fetchFn(
          `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
            body: upstreamBody,
            signal: attempt.signal,
          },
        );
        if (res.status === 429) {
          sawRateLimit = true;
          continue;
        }
        if (!res.ok) continue;
        const suggestions = parseGeminiResponse(await res.json());
        if (suggestions.length || model === models[models.length - 1]) {
          return json(200, { suggestions });
        }
      } catch {
        // Try the next fallback model if budget remains.
      } finally {
        clearTimeout(attemptTimer);
        outer.signal.removeEventListener('abort', onOuterAbort);
      }
    }
    return sawRateLimit
      ? json(429, { error: 'rate-limited' }, { 'retry-after': '30' })
      : json(502, { error: 'upstream' });
  } finally {
    clearTimeout(outerTimer);
  }
}

export function limitFromEnv(env: RelayEnv): number {
  const n = Number.parseInt(env.RATE_LIMIT_PER_MINUTE ?? '', 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 600) : 20;
}
