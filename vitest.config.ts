import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Process stylesheets so `?raw` CSS imports return real contents. The design-token tests
    // audit the actual CSS (contrast, motion tokens, no hardcoded timings).
    css: true,
  },
});
