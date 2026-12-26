import { defineConfig } from 'vite';

// The built page lives inside the Python package, so opening a world needs no Node.
export default defineConfig({
  base: './',
  build: { target: 'es2022', outDir: process.env.PHOTOCOPY_OUT ?? '../photocopy/web', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  worker: { format: 'es' }, // (they share pieces with the page)
  // set while working on the viewer, to read worlds from anywhere: /?world=/@fs/path/to/world/
  // the page then stays as it is while files change, so a script can take pictures of it
  server: { fs: { strict: !process.env.PHOTOCOPY_FS }, hmr: !process.env.PHOTOCOPY_FS },
});
