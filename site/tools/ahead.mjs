// Writes down every shader the places of a built site ask for, so that a visitor's browser can make them while the globe turns (viewer/src/ahead).
// The places are opened on a card that takes everything and draws nothing (tests/mock-gpu.js). Run it after each build, when all else is in its place:
//   node site/tools/ahead.mjs OUT.gzb [--built DIR] [--data DIR] [--dist DIR] [--by 2] [ID | LAT,LON ...]
import { spawn, execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]);
const out = rest.shift(), here = fileURLToPath(new URL('..', import.meta.url)), port = Number(opt.port ?? 8397), mock = readFileSync(join(here, '../tests/mock-gpu.js'), 'utf8');
if (!out) throw new Error('where to?');
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }

const server = spawn(process.execPath, [join(here, 'tools/serve.mjs'), '--port', String(port), ...['built', 'data', 'dist'].flatMap((k) => (opt[k] ? [`--${k}`, opt[k]] : []))], { stdio: 'ignore' });
await new Promise((f) => setTimeout(f, 700));
const index = await fetch(`http://127.0.0.1:${port}/worlds/index.json`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
// (rough copies, for what those have that finished places have not: cities on both sides of the ocean, a suburb, open country, an old town, a hot one, a wet one)
const asked = rest.length ? rest : [...index.map((w) => w.id), '51.5136,-0.1318', '41.752,-88.16', '44.5588,-72.5778', '37.7599,-122.4148', '48.1113,-1.6800', '31.6258,-7.9891', '35.7148,139.7967', '35.0037,135.7788', '19.4326,-99.1332', '38.7107,-9.1410'];
// (A PAGE THAT WAITS FOR ITS PAPERS MAKES THE SKY, THE LENS AND THE WALLS MEANWHILE (viewer/src/app.ts, `dawn`), and three.js then lays out what shaders have in common in another order:
// a few of them differ. Here all cores make the copy and the page never has to wait, so its papers are held back; two copies, marked with !, are opened without that)
// (and two, marked with ~, whose papers come one after another, as far apart as on a fast computer: again another order)
if (!rest.length) asked.push('51.5136,-0.1318!', '41.752,-88.16!', '40.7223,-73.9950~', '48.1115,-1.6790~');
const held = `{ const W = Worker; window.Worker = class extends W { set onmessage(f) { let q = null, open = false; super.onmessage = (e) => { const d = e.data; if (!open && d && (d.lies || d.piece || d.made)) { if (!q) { q = []; setTimeout(() => { open = true; q.forEach(f); }, 9000); } q.push(e); } else f(e); }; } get onmessage() { return super.onmessage; } }; }`;
const spaced = `{ const W = Worker; window.Worker = class extends W { set onmessage(f) { let open = 0;
  const after = (d) => { if (d.lies) return 0; if (d.made) return 1800; const k = Object.keys(d.piece.files ?? {}).join(), o = Object.keys(d.piece.doc ?? {}).join(); return /views/.test(o) ? 1700 : /class0|colour0/.test(k) ? 1600 : /buildings/.test(o) ? 1100 : /trees/.test(o) ? 600 : 400; };
  super.onmessage = (e) => { const d = e.data; if (!d || !(d.lies || d.piece || d.made)) return f(e); open ||= performance.now() + 9000; setTimeout(() => f(e), Math.max(0, open + after(d) - performance.now())); }; } get onmessage() { return super.onmessage; } }; }`;
const got = new Map();

async function open(what) {
  const path = index.find((w) => w.id === what)?.path;
  if (path && !(await fetch(`http://127.0.0.1:${port}/${path}world.json`, { method: 'HEAD' })).ok) return console.log(what, 'is not here');
  // (a browser for each: one that draws several pages at once leaves all but one of them standing still)
  const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined }), world = index.find((w) => w.id === what), [lat, lon] = world?.at ?? what.replace(/[!~]/, '').split(',').map(Number), page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  page.setDefaultTimeout(120000);
  await page.addInitScript(mock);
  if (!world && !what.endsWith('!')) await page.addInitScript(what.endsWith('~') ? spaced : held);
  try {
    await page.goto(`http://127.0.0.1:${port}/?at=${lat},${lon}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.body.dataset.at === 'there' && !!document.querySelector('iframe')?.contentWindow?.photocopy);
    const frame = page.frames().find((f) => /view/.test(f.url()));
    // (what the first picture has asked for by now, and what only comes in after it)
    const early = await frame.evaluate(() => window.__gpu.pipes.length), name = world ? what : 'draft', had = got.get(name) ?? { first: [], later: [] };
    await frame.evaluate(async () => { const a = window.photocopy; await a.all?.(); await new Promise((f) => setTimeout(f, 2500)); });
    const pipes = await frame.evaluate(() => window.__gpu.pipes);
    got.set(name, had);
    had.first.push(...pipes.slice(0, early)); had.later.push(...pipes.slice(early));
    console.log(what, new Set(had.first).size, new Set([...had.first, ...had.later]).size);
  } catch (e) { console.log(what, 'did not open:', String(e).split('\n')[0]); }
  await browser.close();
}
const left = [...asked];
await Promise.all(Array.from({ length: Number(opt.by ?? 2) }, async () => { for (let w = left.shift(); w; w = left.shift()) await open(w); }));
server.kill();

const number = () => { const m = new Map(); return { all: m, of: (k) => m.get(k) ?? (m.set(k, m.size), m.size - 1) }; };
const lines = number(), codes = number(), groups = number(), pipes = number(), places = {}, uses = new Map(), soon = new Set();
for (const [id, { first, later }] of got) {
  const own = new Set();
  for (const [i, text] of [...first, ...later].entries()) {
    if (i === first.length && id === 'draft') for (const k of own) soon.add(k);
    const { label, ...d } = JSON.parse(text);
    void label;
    if (d.layout) d.layout = d.layout.map((g) => groups.of(JSON.stringify(g)));
    for (const k of ['vertex', 'fragment', 'compute']) if (d[k]) d[k] = { ...d[k], module: codes.of(d[k].module) };
    own.add(pipes.of(JSON.stringify(d)));
  }
  places[id] = [...own];
  for (const k of own) uses.set(k, (uses.get(k) ?? 0) + 1);
}
// (most who click anywhere on Earth get a rough copy: whoever does so after ten seconds is to find what its first picture needs)
const order = [...pipes.all.values()].sort((a, b) => soon.has(b) - soon.has(a) || uses.get(b) - uses.get(a) || a - b), all = { codes: [...codes.all.keys()].map((c) => c.split('\n').map(lines.of)), lines: null, groups: [...groups.all.keys()], pipes: [...pipes.all.keys()], order, places };
all.lines = [...lines.all.keys()];
const file = gzipSync(JSON.stringify(all), { level: 9 });
writeFileSync(out, file);
console.log(`${soon.size} for the first picture of a rough copy, ${pipes.all.size} pipelines of ${got.size} places, ${codes.all.size} shaders, ${(file.length / 1e6).toFixed(2)} MB`);
