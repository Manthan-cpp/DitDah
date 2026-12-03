import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The Home history images are supplied separately; each check skips until its file exists.
const images = ['samuel-morse.jpg', 'telegraph-1837.jpg', 'telegraph-1844.jpg'];
describe('Home history image files', () => {
  for (const name of images) {
    const file = new URL(`../public/media/${name}`, import.meta.url);
    it.skipIf(!existsSync(file))(`${name} is at most 200 KB`, () => {
      expect(statSync(file).size).toBeLessThanOrEqual(200 * 1024);
    });
  }
});
