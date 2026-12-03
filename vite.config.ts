import { defineConfig, loadEnv, type Plugin } from 'vite';
import { handlePredict } from './functions/lib/predict-handler';
import { createRateLimiter } from './functions/lib/rate-limit';
import { pwaPlugin } from './scripts/vite-pwa-plugin';

/** Local dev middleware for /api/predict so .env's GEMINI_API_KEY works on localhost. */
function localPredictRelay(env: Record<string, string>): Plugin {
  const limiter = createRateLimiter(Number(env.RATE_LIMIT_PER_MINUTE) || 60);
  const attach = (middlewares: {
    use: (
      path: string,
      fn: (
        req: import('node:http').IncomingMessage,
        res: import('node:http').ServerResponse,
        next: () => void,
      ) => void,
    ) => void;
  }): void => {
    middlewares.use('/api/predict', async (req, res, next) => {
      if (req.url && req.url !== '/' && req.url !== '') return next();
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const request = new Request('http://localhost/api/predict', {
        method: req.method ?? 'POST',
        headers,
        body: req.method === 'POST' ? body : undefined,
      });
      const response = await handlePredict(
        request,
        {
          GEMINI_API_KEY: env.GEMINI_API_KEY,
          GEMINI_MODEL: env.GEMINI_MODEL,
          RATE_LIMIT_PER_MINUTE: env.RATE_LIMIT_PER_MINUTE,
        },
        { fetchFn: (u, i) => fetch(u, i), limiter, now: () => Date.now() },
      );
      res.statusCode = response.status;
      response.headers.forEach((v, k) => {
        res.setHeader(k, v);
      });
      res.end(await response.text());
    });
  };
  return {
    name: 'ditdah-local-predict-relay',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [pwaPlugin(), localPredictRelay(env)],
  };
});
