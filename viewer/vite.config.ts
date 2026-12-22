import { defineConfig } from 'vite';

// The built page lives inside the Python package, so opening a world needs no Node.
export default defineConfig({
  base: './',
  build: { target: 'es2022', outDir: process.env.PHOTOCOPY_OUT ?? '../photocopy/web', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  // set while working on the viewer, to read worlds from anywhere: /?world=/@fs/path/to/world/
  server: { fs: { strict: !process.env.PHOTOCOPY_FS } },
});
