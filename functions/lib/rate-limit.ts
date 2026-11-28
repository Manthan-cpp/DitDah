/**
 * Sliding-window rate limit per client, in memory. Nothing is stored anywhere else.
 *
 * Best effort: a Cloudflare isolate keeps this only while it lives, and separate isolates do not
 * share it. For a hard limit, also add a Cloudflare rate-limiting rule for /api/predict.
 */
export interface RateLimiter {
  check(key: string, nowMs: number): { allowed: boolean; retryAfterSec: number };
}

const MAX_KEYS = 2000;

export function createRateLimiter(limit: number, windowMs = 60_000): RateLimiter {
  const hits = new Map<string, number[]>();

  const prune = (nowMs: number): void => {
    for (const [k, times] of hits) {
      const fresh = times.filter((t) => nowMs - t < windowMs);
      if (fresh.length) hits.set(k, fresh);
      else hits.delete(k);
    }
    // Still too many distinct clients: forget the oldest ones.
    for (const k of hits.keys()) {
      if (hits.size <= MAX_KEYS) break;
      hits.delete(k);
    }
  };

  return {
    check(key, nowMs) {
      if (hits.size > MAX_KEYS) prune(nowMs);
      const times = (hits.get(key) ?? []).filter((t) => nowMs - t < windowMs);
      if (times.length >= limit) {
        const oldest = times[0] ?? nowMs;
        hits.set(key, times);
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)),
        };
      }
      times.push(nowMs);
      hits.set(key, times);
      return { allowed: true, retryAfterSec: 0 };
    },
  };
}
