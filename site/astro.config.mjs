// @ts-check
import { defineConfig } from 'astro/config';

// Several threads run dev servers on this one tree, each on its own port. With
// a shared Vite cache, one server re-optimising a dependency (three, for the
// islands) invalidates the others ("504 Outdated Optimize Dep"). So a dev
// server started with --port gets its own cache folder; a build, or a server
// with no --port, keeps Vite's default.
const argv = process.argv;
const portFlag = argv.findIndex((a) => a === '--port' || a.startsWith('--port='));
const port =
  portFlag === -1 ? null : argv[portFlag].includes('=') ? argv[portFlag].split('=')[1] : argv[portFlag + 1];
const cacheDir = port && /^\d+$/.test(port) ? `node_modules/.vite-${port}` : undefined;

// Static output. Photographs are served from public/photos, written there by
// the pipeline (pipeline/run.sh); content comes from ../content/photography.
export default defineConfig({
  output: 'static',
  server: { host: '127.0.0.1', port: 4321 },
  vite: {
    ...(cacheDir ? { cacheDir } : {}),
    server: { fs: { allow: ['..'] } },
  },
});
