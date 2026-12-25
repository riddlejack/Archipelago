// What is physically wrong with places: opens worlds on a graphics card that draws nothing (mock-gpu.js) and reads, from where everything in
// them ended up, what floats, stands in the water, breaks off or lies crooked (viewer/tools/faults). No pictures, about half a minute a place.
//
//   node tests/faults.mjs [WORLD ...] [--draft LAT,LON,NAME ...] [--places FILE.json] [--data SITE_DATA] [--out REPORT.json] [--at-once 2] [--only trees,roads]
//
// WORLD is a folder made by `photocopy make`. A --draft is made here first, as the site makes it in the visitor's browser, from SITE_DATA (the
// kits and the library, as `photocopy publish` lays them out); FILE holds a list of {name, lat, lon}. Needs Playwright's Chromium, and the
// viewer built (or PHOTOCOPY_WEB). With --allow 0 it fails when a place has more grave faults near its first views than that.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { appendFileSync, createReadStream, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { grave } from './grave.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), args = process.argv[1] === fileURLToPath(import.meta.url) ? process.argv.slice(2) : [], opt = {}, places = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--draft') { const [lat, lon, ...name] = args[++i].split(','); places.push({ lat: +lat, lon: +lon, name: name.join(',') || `${lat},${lon}` }); } else if (args[i] === '--keep') opt.keep = true; else if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else places.push({ world: resolve(args[i]), name: args[i].replace(/\/+$/, '').split('/').pop() });
}
if (opt.places) places.push(...JSON.parse(readFileSync(opt.places, 'utf8')));
const web = process.env.PHOTOCOPY_WEB ?? join(root, 'photocopy/web'), data = opt.data && resolve(opt.data), tmp = mkdtempSync(join(tmpdir(), 'faults-'));
let pw = null;
for (const at of [process.env.PLAYWRIGHT, import.meta.url, `${execSync('npm root -g').toString().trim()}/`].filter(Boolean)) for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }
if (!pw) throw new Error('needs Playwright: npm install -g playwright-core, then playwright-core install chromium');
const { chromium } = pw;
const fromViewer = createRequire(join(root, 'viewer/'));
const checks = (await fromViewer('esbuild').build({ entryPoints: [join(root, 'viewer/tools/faults/index.ts')], bundle: true, format: 'iife', target: 'es2022', write: false })).outputFiles[0].text;
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const file = (f, res) => { if (!existsSync(f) || !statSync(f).isFile()) { res.statusCode = 404; return res.end(); } res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream'); createReadStream(f).pipe(res); };
const serve = (at) => new Promise((ok) => { const s = createServer((q, r) => file(at(decodeURIComponent(q.url.split('?')[0])), r)).listen(0, () => ok(s)); });

let vite = null;
if (places.some((p) => !p.world)) {
  if (!data) throw new Error('--draft needs --data');
  vite = await (await import(fromViewer.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js'))).createServer({ root: join(root, 'viewer'), configFile: join(root, 'viewer/vite.config.ts'), server: { port: 0, hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
  vite.middlewares.stack.unshift({ route: '', handle: (q, r, next) => {
    const u = decodeURIComponent(q.url.split('?')[0]), put = /^\/put\/(\d+)\/([\w.-]+)$/.exec(u);
    if (put && q.method === 'POST') { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => { const d = Buffer.concat(b); writeFileSync(join(tmp, put[1], put[2]), put[2].endsWith('.gzb') ? gzipSync(d, { level: 1 }) : d); r.end('ok'); }); return; }
    if (u === '/blank.html') { r.setHeader('content-type', 'text/html'); return r.end('<!doctype html><title>x</title>'); }
    const f = data + u; if (!/^\/(kits|lib|tall)\//.test(u) || !existsSync(f)) return next(); createReadStream(f).pipe(r);
  } });
  await vite.listen();
}

/** Makes a rough draft as a visitor's browser would, and lays its files in a folder. */
async function drafted(b, p, i) {
  const page = await b.newPage(), to = join(tmp, String(i)); mkdirSync(to, { recursive: true });
  try {
    await page.goto(`http://localhost:${vite.config.server.port ?? vite.httpServer.address().port}/blank.html`.replace(/:\d+/, `:${vite.httpServer.address().port}`));
    const lib = await Promise.race([page.evaluate(async ([lat, lon, name, i]) => {
      const { draft } = await import('/src/draft/index.ts'), F = await draft(lat, lon, { data: '/', name }), lib = [];
      for (const [n, u] of Object.entries(F)) { if (!u.startsWith('blob:')) lib.push(n); else await fetch(`/put/${i}/${n}`, { method: 'POST', body: await (await fetch(u)).arrayBuffer() }); }
      return lib;
    }, [p.lat, p.lon, p.name, i]), new Promise((_, no) => setTimeout(() => no(new Error('no draft after four minutes')), 240000))]);
    for (const n of lib) if (existsSync(join(data, 'lib', n))) try { linkSync(join(data, 'lib', n), join(to, n)); } catch { writeFileSync(join(to, n), readFileSync(join(data, 'lib', n))); }
    return to;
  } finally { await page.close(); }
}

/** A world, open in a page of its own, with the check beside it. */
async function open(b, world) {
  const s = await serve((u) => (u.startsWith('/w/') ? world + u.slice(2) : web + (u === '/' ? '/index.html' : u))), page = await b.newPage({ viewport: { width: 1200, height: 750 } }), said = [];
  const close = async () => { await page.close(); s.close(); };
  try {
    page.setDefaultTimeout(200000); page.on('pageerror', (e) => said.push(e.message.slice(0, 300)));
    await page.addInitScript(readFileSync(join(root, 'tests/mock-gpu.js'), 'utf8'));
    await page.goto(`http://localhost:${s.address().port}/?world=w/&hold&show`, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.photocopy?.ready || document.getElementById('status')?.textContent);
    if (!(await page.evaluate(() => !!window.photocopy?.ready))) throw new Error(`doesn't open: ${await page.evaluate(() => document.getElementById('status')?.textContent)}`);
    await page.addScriptTag({ content: checks });
    return { page, said, close };
  } catch (e) { await close().catch(() => 0); throw e; }
}
/** The same for another test. */
export async function opened(world) {
  const b = await chromium.launch(), { page, close } = await open(b, resolve(world));
  return { page, close: async () => { await close(); await b.close(); } };
}

async function looked(b, world, name) {
  const { page, said, close } = await open(b, world);
  try {
    const r = await page.evaluate(async (only) => { const r = await photocopyFaults(photocopy, only); globalThis.lastFaults = r.faults; return { ...r, faults: r.faults.map(({ of, ...f }) => f) }; }, opt.only?.split(',') ?? []);
    if (opt.sketch) {
      const kinds = opt.kinds?.split(','), most = +(opt.each ?? 2), count = {}, which = [], good = new Set(grave(r).map((f) => JSON.stringify(f)));
      r.faults.forEach((f, i) => { if ((kinds ? kinds.includes(f.kind) : true) && good.has(JSON.stringify(f)) && (count[f.kind] = (count[f.kind] ?? 0) + 1) <= most) which.push(i); });
      mkdirSync(opt.sketch, { recursive: true });
      const pics = await page.evaluate((which) => photocopySketches(photocopy, lastFaults, which), which), n = {};
      pics.forEach((p, i) => { const k = r.faults[which[i]].kind; n[k] = (n[k] ?? 0) + 1; writeFileSync(join(opt.sketch, `${name}--${k}-${n[k]}.jpg`.replace(/ /g, '-')), Buffer.from(p.split(',')[1], 'base64')); });
    }
    return { ...r, said };
  } finally { await close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

async function main() {
const done = [], lines = opt.out && opt.out.replace(/\.json$/, '') + '.jsonl';
let next = 0;
async function worker() {
  let b = null;
  while (next < places.length) {
    const i = next++, p = places[i], t = Date.now(); let r;
    b ??= await chromium.launch({ args: ['--js-flags=--max-old-space-size=6000'] });
    try {
      const w = p.world ?? await drafted(b, p, i), t1 = Date.now();
      r = { ...p, making: t1 - t, ...(await looked(b, w, p.name)), taking: Date.now() - t1 };
    } catch (e) { r = { ...p, failed: String(e.message ?? e).slice(0, 400) }; await b.close().catch(() => 0); b = null; }
    if (!opt.keep) rmSync(join(tmp, String(i)), { recursive: true, force: true });
    done.push(r); if (lines) appendFileSync(lines, JSON.stringify(r) + '\n');
    const bad = r.failed ? [] : grave(r), by = {}; for (const f of bad) by[f.kind] = (by[f.kind] ?? 0) + 1;
    console.log(`${done.length}/${places.length} ${p.name}: ${r.failed ? `FAILED ${r.failed}` : `${bad.length} grave of ${r.faults.length} (${Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ') || 'none'})`} ${Math.round((Date.now() - t) / 1000)} s${r.trouble?.length ? ' TROUBLE ' + r.trouble.join(' | ') : ''}${r.said?.length ? ' SAID ' + r.said[0] : ''}`);
    if (opt.tell) for (const f of bad.slice(0, +opt.tell)) console.log(`   ${f.kind} at ${f.at.join(', ')} (${f.from} m off): ${f.what}`);
  }
  await b?.close();
}
await Promise.all(Array.from({ length: Math.min(places.length, +(opt['at-once'] ?? 1)) }, worker));
if (opt.out) writeFileSync(opt.out, JSON.stringify(done));
await vite?.close();
if (opt.keep) console.log(`the drafts are in ${tmp}`); else rmSync(tmp, { recursive: true, force: true });
const fine = done.filter((r) => !r.failed && !grave(r).length).length;
console.log(`${fine} of ${done.length} places without a grave fault`);
process.exit(opt.allow !== undefined && done.some((r) => r.failed || r.trouble.length || grave(r).length > +opt.allow) ? 1 : 0);
}
