import type { IncomingMessage, ServerResponse } from 'node:http';
import { handlePredict } from '../lib/predict-handler';
import { createRateLimiter } from '../lib/rate-limit';

/**
 * Vercel Serverless Function entrypoint for POST /api/predict.
 * Bundled to api/predict.mjs via `npm run build:api` so Node 24 ESM on Vercel
 * has zero relative-import resolution issues while sharing functions/lib/.
 */

const limiter = createRateLimiter(Number(process.env.RATE_LIMIT_PER_MINUTE) || 60);

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const body = chunks.length ? Buffer.concat(chunks) : undefined;

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v);
    else if (Array.isArray(v) && v[0]) headers.set(k, v[0]);
  }
  if (!headers.has('cf-connecting-ip')) {
    const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    const ip = forwarded || req.socket?.remoteAddress || 'unknown';
    headers.set('cf-connecting-ip', ip);
  }

  const request = new Request('https://ditdah.invalid/api/predict', {
    method: req.method ?? 'POST',
    headers,
    body: req.method === 'POST' ? body : undefined,
  });

  const response = await handlePredict(
    request,
    {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_MODEL: process.env.GEMINI_MODEL,
      RATE_LIMIT_PER_MINUTE: process.env.RATE_LIMIT_PER_MINUTE,
    },
    {
      fetchFn: (u, i) => fetch(u, i),
      limiter,
      now: () => Date.now(),
    },
  );

  res.statusCode = response.status;
  response.headers.forEach((v, k) => {
    res.setHeader(k, v);
  });
  res.end(await response.text());
}
