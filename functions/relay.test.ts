import { describe, expect, it, vi } from 'vitest';
import { handlePredict, limitFromEnv, type RelayDeps } from './lib/predict-handler';
import { createRateLimiter } from './lib/rate-limit';

const KEY = 'test-key-not-real-0123456789';
const body = { utterance: 'I N W', turns: [{ role: 'partner', text: 'NEED SOMETHING' }] };
const geminiOk = () =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"suggestions":["I need water"]}' }] } }],
    }),
    { status: 200 },
  );

function setup(
  over: Partial<RelayDeps> = {},
  env: Record<string, string> = { GEMINI_API_KEY: KEY },
) {
  const fetchFn = vi.fn(async () => geminiOk());
  const deps: RelayDeps = { fetchFn, limiter: createRateLimiter(3), now: () => 1_000_000, ...over };
  const call = (b: unknown, init: RequestInit = {}) =>
    handlePredict(
      new Request('https://x.test/api/predict', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '1.2.3.4' },
        body: typeof b === 'string' ? b : JSON.stringify(b),
        ...init,
      }),
      env,
      deps,
    );
  return { fetchFn, call, deps };
}

describe('relay', () => {
  it('turns decoded text into suggestions, with the key in a header and only text in the body', async () => {
    const { call, fetchFn } = setup();
    const res = await call(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: ['I NEED WATER'] });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    expect(init.body as string).toContain('I N W');
    expect(init.body as string).not.toMatch(/timestamp|duration|unitMs|gap/i);
  });

  it('refuses anything that is not decoded text, and never calls Google', async () => {
    const { call, fetchFn } = setup({ limiter: createRateLimiter(100) });
    for (const bad of [
      { ...body, timestamp: 1 },
      { ...body, durations: [120, 340] },
      { utterance: 5, turns: [] },
      'not json',
      '[]',
      { utterance: 'HI', turns: [{ role: 'sender', text: 'X', duration: 4 }] },
    ]) {
      expect((await call(bad)).status).toBe(400);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('is 503 without a key, 405 for other methods, 413 for oversized bodies', async () => {
    expect((await setup({}, {}).call(body)).status).toBe(503);
    const s = setup();
    const get = await handlePredict(
      new Request('https://x.test/api/predict', { method: 'GET' }),
      { GEMINI_API_KEY: KEY },
      s.deps,
    );
    expect(get.status).toBe(405);
    expect((await s.call('x'.repeat(5000))).status).toBe(413);
  });

  it('limits each client per minute and says when to retry', async () => {
    const { call } = setup();
    for (let i = 0; i < 3; i++) expect((await call(body)).status).toBe(200);
    const limited = await call(body);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('maps upstream failures without leaking details', async () => {
    expect(
      (
        await setup({ fetchFn: async () => new Response('secret detail', { status: 500 }) }).call(
          body,
        )
      ).status,
    ).toBe(502);
    expect(
      (await setup({ fetchFn: async () => new Response('', { status: 429 }) }).call(body)).status,
    ).toBe(429);
    const net = await setup({
      fetchFn: async () => {
        throw new Error('boom');
      },
    }).call(body);
    expect(net.status).toBe(502);
    expect(await net.text()).not.toContain('boom');
  });

  it('uses the configured model and stores or logs nothing', async () => {
    const log = vi.spyOn(console, 'log');
    const info = vi.spyOn(console, 'info');
    const err = vi.spyOn(console, 'error');
    const { call, fetchFn } = setup({}, { GEMINI_API_KEY: KEY, GEMINI_MODEL: 'my-model' });
    await call(body);
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toContain(
      '/my-model:generateContent',
    );
    expect(log).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('reads the rate limit from the environment, bounded', () => {
    expect(limitFromEnv({})).toBe(20);
    expect(limitFromEnv({ RATE_LIMIT_PER_MINUTE: '5' })).toBe(5);
    expect(limitFromEnv({ RATE_LIMIT_PER_MINUTE: '99999' })).toBe(600);
    expect(limitFromEnv({ RATE_LIMIT_PER_MINUTE: 'x' })).toBe(20);
  });

  it('falls back to secondary models when the primary returns 503', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: '{"suggestions":["I HAVE LEG PAIN."]}' }] } },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    const res = await setup({ fetchFn }).call({ utterance: 'ILEGPAN', turns: [] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: ['I HAVE LEG PAIN.'] });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('rate limiter', () => {
  it('slides the window and keeps clients separate', () => {
    const l = createRateLimiter(2, 1000);
    expect(l.check('a', 0).allowed).toBe(true);
    expect(l.check('a', 100).allowed).toBe(true);
    const blocked = l.check('a', 200);
    expect(blocked).toEqual({ allowed: false, retryAfterSec: 1 });
    expect(l.check('b', 200).allowed).toBe(true);
    expect(l.check('a', 1001).allowed).toBe(true);
  });

  it('stays bounded under many distinct clients', () => {
    const l = createRateLimiter(1, 60_000);
    for (let i = 0; i < 5000; i++) l.check(`ip${i}`, i);
    expect(l.check('fresh', 5000).allowed).toBe(true);
  });
});
