import { describe, expect, it } from 'vitest';
import envExample from '../../../.env.example?raw';
import gitignore from '../../../.gitignore?raw';

/**
 * Structural half of Law 1. Prediction code cannot reach timing data because it cannot import
 * it: no input events, normalizer, simulator, decoder, evaluation, session, or timing module.
 * (Biome enforces the same rule on save; this test keeps it true if the lint config changes.)
 */
const glob = (modules: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(modules).filter(([p]) => !/\.test\.ts$|\.d\.ts$/.test(p)));

const guarded = {
  ...glob(
    import.meta.glob('./**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<
      string,
      string
    >,
  ),
  ...glob(
    import.meta.glob('../../adapters/llm/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>,
  ),
  ...glob(
    import.meta.glob('../../../functions/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>,
  ),
};
const FORBIDDEN = /\/(input|normalizer|sim|decoder|eval|session)(\/|$)|codec\/timing/;

describe('Law 1: prediction code cannot import timing code', () => {
  it('covers the prediction contract, the LLM adapters, and the relay', () => {
    expect(Object.keys(guarded).length).toBeGreaterThanOrEqual(10);
  });

  it.each(Object.entries(guarded))('%s imports nothing that carries timing', (file, source) => {
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
    for (const spec of imports) expect(spec, `${file} imports ${spec}`).not.toMatch(FORBIDDEN);
  });
});

describe('no API key in the repository', () => {
  const everything = {
    ...(import.meta.glob('../../**/*.{ts,css,html}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>),
    ...(import.meta.glob('../../../functions/**/*.{ts,md}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>),
    ...(import.meta.glob('../../../scripts/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>),
    ...(import.meta.glob('../../../*.{json,toml,html}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>),
    ...(import.meta.glob('../../../.kiro/**/*.{md,json}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>),
  };
  // Looks like a real Google API key, or an assignment of a long value to the key variable.
  const KEY_PATTERNS = [/AIza[0-9A-Za-z_-]{30,}/, /GEMINI_API_KEY\s*=\s*[A-Za-z0-9_-]{16,}/];

  it('scans a meaningful set of files', () => {
    expect(Object.keys(everything).length).toBeGreaterThan(80);
  });

  it('contains no Gemini-style key or key assignment', () => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(everything)) {
      if (/\.test\.ts$/.test(file)) continue; // tests use obviously fake values
      for (const re of KEY_PATTERNS) if (re.test(text)) hits.push(`${file}: ${re}`);
    }
    expect(hits).toEqual([]);
  });

  it('ships .env.example with an empty key and gitignores real env files', () => {
    expect(envExample).toMatch(/^GEMINI_API_KEY=\s*$/m);
    expect(gitignore).toMatch(/^\.env\.\*$/m);
    expect(gitignore).toMatch(/^\.dev\.vars$/m);
  });
});
