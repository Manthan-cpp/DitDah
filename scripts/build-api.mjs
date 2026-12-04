import { build } from 'esbuild';

await build({
  entryPoints: ['functions/vercel/predict.ts'],
  outfile: 'api/predict.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  minify: false,
  sourcemap: false,
});
