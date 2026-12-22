#!/usr/bin/env node
// Preview harness for the analytics (T16). Adds one route, /_preview/analytics/, to a
// static build of this site without touching src/pages or the site config, by passing
// a one-hook integration to Astro's JavaScript API.
//
//   node src/analytics/preview/preview.mjs [--out DIR] [--serve] [--port 4333] [--content FILE]
//
// Run from site/. Writes a full static build (the site's pages plus the preview route)
// to DIR (default: a new folder under the system temp directory) and prints the
// preview page's path; `--serve` then serves DIR on 127.0.0.1. `--content FILE` renders
// that content.json's photos and analytics instead of the committed ones, which is how
// a planted clock is looked at:
//   python -m pipeline.stats --content planted.json   (prints the analytics to add to it)
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.ASTRO_TELEMETRY_DISABLED = '1';
const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '../../..');
export const ROUTE = '/_preview/analytics';

export const previewIntegration = {
  name: 't16-analytics-preview',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      injectRoute({ pattern: ROUTE, entrypoint: join(here, 'AnalyticsPreview.astro'), prerender: true });
    },
  },
};

function args(argv) {
  const o = { port: 4333, serve: false };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--serve') o.serve = true;
    else if (k === '--out') o.out = resolve(argv[++i]);
    else if (k === '--port') o.port = Number(argv[++i]);
    else if (k === '--content') o.content = resolve(argv[++i]);
    else throw new Error(`unknown argument ${k}`);
  }
  if (!Number.isInteger(o.port) || o.port <= 0) throw new Error('--port needs a number');
  if (o.content && !existsSync(o.content)) throw new Error(`--content: ${o.content} not found`);
  return o;
}

/** Build the site plus the preview route into `outDir`; returns outDir. */
export async function buildPreview(outDir = mkdtempSync(join(tmpdir(), 'analytics-preview-')), contentFile) {
  if (contentFile) {
    process.env.ANALYTICS_PREVIEW_FILE = contentFile;
    process.env.ANALYTICS_PREVIEW_JSON = readFileSync(contentFile, 'utf8');
  } else {
    delete process.env.ANALYTICS_PREVIEW_FILE;
    delete process.env.ANALYTICS_PREVIEW_JSON;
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
  '.png': 'image/png',
};

function serve(dir, port) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    let file = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  server.listen(port, '127.0.0.1', () => console.log(`serving ${root} at http://127.0.0.1:${port}${ROUTE}/ (Ctrl-C to stop)`));
}

async function main() {
  const o = args(process.argv);
  const out = await buildPreview(o.out, o.content);
  console.log(`preview built: ${join(out, ROUTE.slice(1), 'index.html')}`);
  if (o.serve) serve(out, o.port);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`${e?.stack ?? e}\n`);
    process.exit(1);
  });
}
