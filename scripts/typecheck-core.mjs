// Type-checks src/core against tsconfig.core.json (ES2022 lib, no DOM types: Law 2).
// tsc fails with TS18003 when a project has no input files, so skip cleanly until the first
// core module exists instead of reporting a false error.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

const hasTs = (dir) =>
  existsSync(dir) &&
  readdirSync(dir, { withFileTypes: true }).some((e) =>
    e.isDirectory() ? hasTs(`${dir}/${e.name}`) : e.name.endsWith('.ts'),
  );

if (!hasTs('src/core')) {
  console.log('typecheck:core skipped: no TypeScript files in src/core yet.');
  process.exit(0);
}

const r = spawnSync('npx', ['tsc', '-p', 'tsconfig.core.json'], { stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);
