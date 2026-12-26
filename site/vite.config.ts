import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// Two pages: the globe with its search (index.html), light enough to be there at once, and the viewer in which places open (view.html).
// Both are static. Where the kits, their files and the place search lie is said by VITE_DATA, or by default ./data/ beside the page.
// Where the site itself lies is said by VITE_HOME (https://…, no slash at the end): chats and feeds show the picture of a link (card.jpg, made by
// tools/card.py) only from a whole address, so without it the page names none.
const home = process.env.VITE_HOME ?? '';
const card: Plugin = {
  name: 'card', apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'card.jpg', source: readFileSync(new URL('card.jpg', import.meta.url)) }); for (const f of ['map', 'sheet', 'air', 'chrome', 'name', 'stand', 'fine', 'look']) this.emitFile({ type: 'asset', fileName: `spot/${f}.mjs`, source: readFileSync(new URL(`../tools/spot/${f}.mjs`, import.meta.url)) }); },
  transformIndexHtml: { order: 'pre', handler: (html, at) => (home && at.path.endsWith('/index.html') ? ([['og:url', `${home}/`], ['og:image', `${home}/card.jpg`], ['og:image:width', '1200'], ['og:image:height', '630']] as const).map(([property, content]) => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' as const })) : []) },
};
// (spot/: the maps an AI holds a photo against, src/reveal/guesses.ts)
export default defineConfig({
  base: './',
  plugins: [card],
  publicDir: '../viewer/public',
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000, rollupOptions: { input: ['index.html', 'view.html'] } },
  worker: { format: 'es' },
  server: { fs: { strict: false }, hmr: false },
});
