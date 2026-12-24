// Writes the lists of shaders that the site has browsers make while a draft is still in the works (viewer/src/forehand.ts), into SITE/shaders/.
//   node --experimental-strip-types site/tools/shaders.mjs SITE [--at LAT,LON ...] [--url URL]
// SITE is a built site with its data beside it (what tools/pack.mjs laid out), or --url says where it is served already. Each place is opened in a browser without a
// window whose graphics card is imitated (tests/mock-gpu.js), so nothing is drawn and any computer will do: about half a minute a place. It needs
// Playwright. The lists hold for this very build: pack.mjs, then this.
// Shaders of two places that differ in numbers only become one that reads them from a list (forehand-sums.ts). At the end it says of each place
// how much of its text the others have too: that is what a place that is not on the list may hope for.
import { createServer } from 'node:http';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { read, shape } from '../../viewer/src/forehand-sums.ts';

const args = process.argv.slice(2), site = resolve(args[0] ?? ''), at = args.flatMap((a, i) => (args[i - 1] === '--at' ? [a] : []));
if (!args[0] || !(await stat(join(site, 'view.html')).catch(() => null))) { console.error('node site/tools/shaders.mjs SITE [--at LAT,LON ...]'); process.exit(1); }
/** cities of different build and climate, a village, a cliff by the sea, a desert */
const PLACES = ['40.7246,-73.9990', '48.8606,2.3376', '41.8895,-87.6262', '51.5136,-0.1310', '35.6595,139.7005', '31.6258,-7.9891', '-33.8688,151.2093', '-38.6657,143.1044', '47.5622,13.6493', '37.7596,-122.4269'];
const VIEWS = [[1440, 810, 1], [1512, 861, 2], [1920, 969, 1], [1728, 992, 2], [1280, 713, 1.5]];
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)('playwright');
const url = args.includes('--url') ? args[args.indexOf('--url') + 1].replace(/\/$/, '') : null;
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => {
  const file = resolve(join(site, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')));
  const body = file.startsWith(site) && !file.includes('/shaders/') ? await readFile(file).catch(() => null) : null;
  r.writeHead(body ? 200 : 404, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' }); r.end(body ?? '');
});
await new Promise((f) => server.listen(0, '127.0.0.1', f));
const card = await readFile(fileURLToPath(new URL('../../tests/mock-gpu.js', import.meta.url)), 'utf8');

let program = '';
let places = [];
const browser = await chromium.launch({ headless: true });
if (process.env.KEPT) ({ program, places } = JSON.parse(await readFile(process.env.KEPT, 'utf8')));
const waiting = process.env.KEPT ? [] : [...(at.length ? at : PLACES)];
// (two at a time: each keeps a core or two busy)
await Promise.all([0, 1].map(async () => { for (let place; (place = waiting.shift());) {
  // (every page of another size, so that no size of a window is taken for a part of a shader)
  const [width, height, deviceScaleFactor] = VIEWS[waiting.length % VIEWS.length], page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor }), t = Date.now();
  await page.addInitScript(card);
  await page.goto(`${url ?? `http://127.0.0.1:${server.address().port}`}/?forehand=sent&at=${place}&name=X`, { waitUntil: 'commit' });
  let l = null;
  while (!l && Date.now() - t < 180000) {
    await new Promise((f) => setTimeout(f, 1000));
    if (await page.evaluate(() => document.body.dataset.at).catch(() => '') !== 'there') continue;
    await new Promise((f) => setTimeout(f, 6000)); // (the way down to the street)
    for (const f of page.frames()) l ??= await f.evaluate((p) => window.photocopy?.constructor.forehand?.list(p) ?? null, place.split(',').map(Number)).catch(() => null);
  }
  await page.close();
  if (!l) { console.error(`${place}: did not open`); process.exitCode = 1; continue; }
  program = l.program;
  const pipes = l.places[0].pipes.map((n) => { const [v, f, g, rest] = l.pipes[n]; return { texts: [l.texts[v], f < 0 ? '' : l.texts[f]], groups: g.map((k) => l.groups[k]), rest }; });
  for (const [i, q] of pipes.entries()) q.first = i < l.places[0].first;
  places.push({ at: place.split(',').map(Number), pipes });
  console.log(`${place}: ${pipes.length} shaders in ${((Date.now() - t) / 1000).toFixed(0)} s`);
} }));
await browser.close(); server.close();
if (process.env.KEEP) await writeFile(process.env.KEEP, JSON.stringify({ program, places }));
if (!places.length) process.exit(1);

// texts that are alike but for numbers, wherever they are used, become one
const kin = new Map(), forms = new Map();
for (const p of places) for (const q of p.pipes) q.texts.forEach((t, half) => { const k = JSON.stringify([half, q.groups.length, read(t).bones]); (kin.get(k) ?? kin.set(k, new Set()).get(k)).add(t); q.kin = [...(q.kin ?? []), k]; });
for (const [k, texts] of kin) { const [half, groups] = JSON.parse(k); forms.set(k, texts.size > 1 ? shape([...texts], groups, half) : [...texts][0]); }
for (const p of places) for (const q of p.pipes) q.as = q.kin.map((k) => forms.get(k));
const dir = join(site, 'shaders');
await rm(dir, { recursive: true, force: true }); await mkdir(dir);
const size = (q) => q.texts[0].length + q.texts[1].length, kb = (n) => `${Math.round(n / 1024)} KB`, key = (q) => JSON.stringify([q.as, q.groups, q.rest]), sum = (l) => l.reduce((a, q) => a + size(q), 0);
// what most places have is a list of its own, begun before anybody knows where one is going; and first of all comes what the first picture has
const often = new Map(), any = new Map(), first = new Map();
for (const p of places) {
  const own = new Map();
  for (const q of p.pipes) { const k = key(q); own.set(k, own.get(k) || q.first); any.set(k, q); }
  for (const [k, f] of own) { often.set(k, (often.get(k) ?? 0) + 1); first.set(k, (first.get(k) ?? 0) + f); }
}
const most = (k) => often.get(k) > places.length / 2, soon = (k) => first.get(k) * 2 >= often.get(k);
const listed = (at, keys) => {
  const list = { program, texts: [], groups: [], pipes: [], places: [{ at, first: keys.filter(soon).length, pipes: [] }] }, seen = new Map();
  const put = (k, v) => { const id = k + v; if (!seen.has(id)) { seen.set(id, list[k].length); list[k].push(v); } return seen.get(id); };
  for (const k of keys.sort((a, b) => soon(b) - soon(a) || often.get(b) - often.get(a) || size(any.get(b)) - size(any.get(a)))) {
    const q = any.get(k), [v, f] = q.as;
    list.places[0].pipes.push(list.pipes.push([put('texts', v), f ? put('texts', f) : -1, q.groups.map((g) => put('groups', g)), q.rest]) - 1);
  }
  return JSON.stringify(list);
};
await writeFile(join(dir, 'common.json'), listed([0, 0], [...any.keys()].filter(most)));
for (const [i, p] of places.entries()) {
  await writeFile(join(dir, `${i}.json`), listed(p.at, [...new Set(p.pipes.map(key))].filter((k) => !most(k))));
  const else_ = new Set(places.flatMap((o) => (o === p ? [] : o.pipes.map(key)))), near = places.filter((o) => o !== p).map((o) => { const h = new Set(o.pipes.map(key)); return [sum(p.pipes.filter((q) => h.has(key(q)))), o.at]; }).sort((a, b) => b[0] - a[0])[0];
  console.log(`${p.at}: ${kb(sum(p.pipes))}, ${kb(sum(p.pipes.filter((q) => q.first)))} for the first picture (${kb(sum(p.pipes.filter((q) => q.first && most(key(q)))))} of it common), some other place has ${kb(sum(p.pipes.filter((q) => else_.has(key(q)))))}${near ? `, ${near[1]} alone ${kb(near[0])}` : ''}`);
}
await writeFile(join(dir, 'index.json'), JSON.stringify({ program, common: 'common.json', places: places.map((p, i) => ({ at: p.at, file: `${i}.json` })) }));
const all = [...any.keys()].filter(most); console.log(`common: ${kb(sum(all.map((k) => any.get(k))))}, ${kb(sum(all.filter(soon).map((k) => any.get(k))))} for the first picture`);
