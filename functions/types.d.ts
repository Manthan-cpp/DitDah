/** The small part of the Cloudflare Pages Functions API this project uses. */
interface PagesContext<Env> {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
}

type PagesFunction<Env = unknown> = (context: PagesContext<Env>) => Response | Promise<Response>;
