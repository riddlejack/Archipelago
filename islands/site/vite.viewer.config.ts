import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(import.meta.dirname),
  publicDir: resolve(import.meta.dirname, 'public'),
  server: {
    host: '127.0.0.1',
    port: 4321,
    open: '/viewer.html',
  },
  define: {
    __DEV_TOOLS__: 'false',
    __REVIEW_BOARD__: 'false',
    __MEDIA_LOCAL__: 'true',
  },
  build: {
    outDir: resolve(import.meta.dirname, 'dist-viewer'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'viewer.html'),
    },
  },
});
