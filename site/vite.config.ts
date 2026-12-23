import { defineConfig } from 'vite';

// Two pages: the globe with its search (index.html), light enough to be there at once, and the viewer in which places open (view.html).
// Both are static. Where the kits, their files and the place search lie is said by VITE_DATA, or by default ./data/ beside the page.
export default defineConfig({
  base: './',
  publicDir: '../viewer/public',
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000, rollupOptions: { input: ['index.html', 'view.html'] } },
  worker: { format: 'es' },
  server: { fs: { strict: false }, hmr: false },
});
