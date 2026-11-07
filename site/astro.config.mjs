// @ts-check
import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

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

// The tools made for Jack and the checks (src/lib/devtools.ts): off only in a
// production build, PUBLISH=1 without PUBLIC_REVIEW (tools/ship/review-build.sh
// MODE=publish). Client code sees no variable but PUBLIC_*, so the build hands
// it this one boolean as __DEV_TOOLS__.
const devTools = !(process.env.PUBLISH === '1' && process.env.PUBLIC_REVIEW !== '1');
// Jack's review switchboard (src/review/board.ts) only where he reviews: the dev server and his review build, never a
// PUBLISH=1 build (production, or the https preview other people open).
const reviewBoard = process.env.PUBLISH !== '1';
// and there the panel's chunk is an empty stand-in (src/review/off.ts), so no file of the build carries the panel or
// its registry, not even one that no page loads
const reviewOff = reviewBoard ? [] : [{ find: /^\.\.\/review\/board$/, replacement: fileURLToPath(new URL('./src/review/off.ts', import.meta.url)) }];

// A file over Pages' 25 MiB in lib/media.ts's MEDIA_DIRS with no media host given (October 30, the Wyoming room's
// full-pixel films): served from the site itself in a build that is not published (the dev server, Jack's review
// build), so they can be seen before the bucket exists; passed over in a PUBLISH=1 build, as before.
const mediaLocal = process.env.PUBLISH !== '1';

// Static output. Photographs are served from public/photos, written there by
// the pipeline (pipeline/run.sh); content comes from ../content/photography.
// `site` is the registered domain: share tags, the canonical link and the
// sitemap (tools/ship/cut.mjs) are absolute against it.
export default defineConfig({
  site: 'https://jackriddle.com',
  output: 'static',
  server: { host: '127.0.0.1', port: 4321 },
  vite: {
    ...(cacheDir ? { cacheDir } : {}),
    server: { fs: { allow: ['..'] } },
    resolve: { alias: reviewOff },
    define: { __DEV_TOOLS__: JSON.stringify(devTools), __REVIEW_BOARD__: JSON.stringify(reviewBoard), __MEDIA_LOCAL__: JSON.stringify(mediaLocal) },
  },
});
