#!/usr/bin/env node
// Preview harness for stories (T6). Adds one route, /_preview/story/<id>/, to a
// build or dev server of this site without touching src/pages or the site config,
// by passing a one-hook integration to Astro's JavaScript API.
//
//   node src/components/ledger/preview/preview.mjs build [--out DIR] [--serve] [--port 4331]
//   node src/components/ledger/preview/preview.mjs dev [--port 4331]
//
// Run from site/. `build` writes a full static build (the site's pages plus the
// preview route) to DIR (default: a new folder under the system temp directory)
// and prints the preview page's path; `--serve` then serves DIR on 127.0.0.1.
// `dev` starts Astro's dev server with the route. PUBLISH=1 renders as a publish
// build would (draft text left out).
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.ASTRO_TELEMETRY_DISABLED = '1';
const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '../../../..');
export const ROUTE = '/_preview/story';

export const previewIntegration = {
  name: 't6-story-preview',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      injectRoute({ pattern: `${ROUTE}/[id]`, entrypoint: join(here, 'StoryPreview.astro'), prerender: true });
    },
  },
};

function args(argv) {
  const o = { cmd: argv[2], port: 4331, serve: false };
  for (let i = 3; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--serve') o.serve = true;
    else if (k === '--out') o.out = resolve(argv[++i]);
    else if (k === '--port') o.port = Number(argv[++i]);
    else throw new Error(`unknown argument ${k}`);
  }
  if (o.cmd !== 'build' && o.cmd !== 'dev') throw new Error('usage: preview.mjs build [--out DIR] [--serve] [--port N] | dev [--port N]');
  if (!Number.isInteger(o.port) || o.port <= 0) throw new Error('--port needs a number');
  return o;
}

/** Build the site plus the preview route into `outDir`; returns outDir. */
export async function buildPreview(outDir = mkdtempSync(join(tmpdir(), 'story-preview-'))) {
  const { build } = await import('astro');
  await build({ root: siteRoot, outDir, integrations: [previewIntegration], logLevel: 'warn' });
  return outDir;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function serve(dir, port) {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    let file = join(dir, path);
    if (!file.startsWith(dir)) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  server.listen(port, '127.0.0.1', () => console.log(`serving ${dir} at http://127.0.0.1:${port}${ROUTE}/hallstatt-night/ (Ctrl-C to stop)`));
}

async function main() {
  const o = args(process.argv);
  if (o.cmd === 'dev') {
    const { dev } = await import('astro');
    const server = await dev({ root: siteRoot, integrations: [previewIntegration], server: { host: '127.0.0.1', port: o.port } });
    console.log(`preview: http://127.0.0.1:${server.address.port}${ROUTE}/hallstatt-night/`);
    return;
  }
  const out = await buildPreview(o.out);
  console.log(`preview built: ${join(out, ROUTE.slice(1), 'hallstatt-night', 'index.html')}`);
  if (o.serve) serve(out, o.port);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`${e?.stack ?? e}\n`);
    process.exit(1);
  });
}
