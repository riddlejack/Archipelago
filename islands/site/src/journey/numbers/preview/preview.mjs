#!/usr/bin/env node
// Preview harness for the journey numbers (T11). Adds one route,
// /_preview/journey-numbers/, to a static build of this site without touching
// src/pages or the site config, by passing a one-hook integration to Astro's
// JavaScript API.
//
//   node src/journey/numbers/preview/preview.mjs [--out DIR] [--serve] [--port 4332] [--journey FILE]
//
// Run from site/. Writes a full static build (the site's pages plus the preview
// route) to DIR (default: a new folder under the system temp directory) and prints
// the preview page's path; `--serve` then serves DIR on 127.0.0.1. `--journey FILE`
// renders that journey JSON instead of content.json's (for a planted leg:
// `python -m pipeline.journey --legs <file> > FILE`).
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.ASTRO_TELEMETRY_DISABLED = '1';
const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '../../../..');
export const ROUTE = '/_preview/journey-numbers';

export const previewIntegration = {
  name: 't11-journey-numbers-preview',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      injectRoute({ pattern: ROUTE, entrypoint: join(here, 'NumbersPreview.astro'), prerender: true });
    },
  },
};

function args(argv) {
  const o = { port: 4332, serve: false };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--serve') o.serve = true;
    else if (k === '--out') o.out = resolve(argv[++i]);
    else if (k === '--port') o.port = Number(argv[++i]);
    else if (k === '--journey') o.journey = resolve(argv[++i]);
    else throw new Error(`unknown argument ${k}`);
  }
  if (!Number.isInteger(o.port) || o.port <= 0) throw new Error('--port needs a number');
  if (o.journey && !existsSync(o.journey)) throw new Error(`--journey: ${o.journey} not found`);
  return o;
}

/** Build the site plus the preview route into `outDir`; returns outDir. */
export async function buildPreview(outDir = mkdtempSync(join(tmpdir(), 'journey-numbers-preview-')), journeyFile) {
  if (journeyFile) {
    process.env.JOURNEY_PREVIEW_FILE = journeyFile;
    process.env.JOURNEY_PREVIEW_JSON = readFileSync(journeyFile, 'utf8');
  } else {
    delete process.env.JOURNEY_PREVIEW_FILE;
    delete process.env.JOURNEY_PREVIEW_JSON;
  }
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
  server.listen(port, '127.0.0.1', () => console.log(`serving ${dir} at http://127.0.0.1:${port}${ROUTE}/ (Ctrl-C to stop)`));
}

async function main() {
  const o = args(process.argv);
  const out = await buildPreview(o.out, o.journey);
  console.log(`preview built: ${join(out, ROUTE.slice(1), 'index.html')}`);
  if (o.serve) serve(out, o.port);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`${e?.stack ?? e}\n`);
    process.exit(1);
  });
}
