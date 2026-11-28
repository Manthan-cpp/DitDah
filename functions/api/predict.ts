import { handlePredict, limitFromEnv, type RelayEnv } from '../lib/predict-handler';
import { createRateLimiter, type RateLimiter } from '../lib/rate-limit';

// One limiter per isolate, created on first use so it can read the configured limit.
let limiter: RateLimiter | null = null;
const limiterFor = (env: RelayEnv): RateLimiter => {
  limiter ??= createRateLimiter(limitFromEnv(env));
  return limiter;
};

/** POST /api/predict: decoded text in, one to three suggested phrases out. */
export const onRequestPost: PagesFunction<RelayEnv> = ({ request, env }) =>
  handlePredict(request, env, {
    fetchFn: (url, init) => fetch(url, init),
    limiter: limiterFor(env),
    now: () => Date.now(),
  });

/** Any other method gets a 405. */
export const onRequest: PagesFunction<RelayEnv> = () =>
  new Response(JSON.stringify({ error: 'method' }), {
    status: 405,
    headers: { 'content-type': 'application/json', allow: 'POST' },
  });
