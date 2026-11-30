import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { precacheUrls, renderServiceWorker } from '../src/sw/precache';

/**
 * After a build, writes dist/sw.js from src/sw/sw.template.js. The cache version is a hash of
 * every built file's name and contents, so any change to the app makes a new cache, and an
 * unchanged rebuild makes the same one. Old caches are removed when the new worker activates.
 */
export function pwaPlugin(): Plugin {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'ditdah-pwa',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (!existsSync(join(outDir, 'index.html'))) return;
      const files: string[] = [];
      const walk = (dir: string): void => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name);
          if (statSync(p).isDirectory()) walk(p);
          else files.push(relative(outDir, p).replace(/\\/g, '/'));
        }
      };
      walk(outDir);

      const urls = precacheUrls(files);
      const hash = createHash('sha256');
      for (const f of [...files].sort()) {
        if (f === 'sw.js') continue;
        hash
          .update(f)
          .update('\0')
          .update(readFileSync(join(outDir, f)))
          .update('\0');
      }
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync(resolve(root, 'src/sw/sw.template.js'), 'utf8');
      writeFileSync(join(outDir, 'sw.js'), renderServiceWorker(template, version, urls));
      console.log(`sw.js written: cache ditdah-${version}, ${urls.length} files precached`);
    },
  };
}
