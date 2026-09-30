// @ts-check
import { defineConfig } from 'astro/config';

// Static output. Photographs are served from public/photos, written there by
// the pipeline (pipeline/run.sh); content comes from ../content/photography.
export default defineConfig({
  output: 'static',
  server: { host: '127.0.0.1', port: 4321 },
  vite: {
    server: { fs: { allow: ['..'] } },
  },
});
