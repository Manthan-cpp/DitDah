import { defineConfig } from 'vite';
import { pwaPlugin } from './scripts/vite-pwa-plugin';

export default defineConfig({
  plugins: [pwaPlugin()],
});
