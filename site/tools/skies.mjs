// Which of the satellite's pictures are the clearest, asked ahead for every square of the archive where people live, in the month of its kit (viewer/src/draft/sat.ts, `known`).
// A copy of a new place then has the colours of its ground a second or more sooner. Once a year is enough. It goes on where it has got to.
// Leave it at a few questions at once: with forty of them a line may be closed to the archive for an hour.
//   node site/tools/skies.mjs --data DATA [--by 6] [--only 30,31] [--least 1]
// DATA holds kits/ and places/; it writes DATA/skies/ZONE.json. `--least`: a square needs so many named places in it.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2), of = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const data = of('data'), by = Number(of('by', 6)), least = Number(of('least', 1)), only = of('only')?.split(',').map(Number), viewer = fileURLToPath(new URL('../../viewer/', import.meta.url));
const { build } = createRequire(join(viewer, 'package.json'))('esbuild'), out = join(mkdtempSync(join(tmpdir(), 'skies-')), 'sat.mjs');
await build({ entryPoints: [join(viewer, 'src/draft/sat.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
// A store that is asked too much says so (429, 503): waited for here, and all the others wait as well. A square of which a question stayed without an answer is left for the next time,
// or the table would hold the second best for good.
const plain = globalThis.fetch, whose = new AsyncLocalStorage(), rest = (ms) => new Promise((f) => setTimeout(f, ms));
let calm = 0, slowed = 0;
globalThis.fetch = async (url, o = {}) => {
  for (let go = 0; ; go++) {
    await rest(Math.max(0, calm - Date.now()));
    // (a clock of its own: Node lets go of AbortSignal.timeout while a body is still being read, and then nobody ever ended a dead line)
    const end = new AbortController();
    let clock;
    const r = await Promise.race([
      plain(url, { ...o, signal: end.signal }).then(async (r) => (r.ok || r.status === 404 || r.status === 403 ? new Response(await r.arrayBuffer(), r) : r)).catch(() => null),
      new Promise((f) => { clock = setTimeout(() => { f(null); end.abort(); }, 15000); }),
    ]);
    clearTimeout(clock);
    if (r && (r.ok || r.status === 404 || r.status === 403)) return r;
    if (r) { slowed++; calm = Math.max(calm, Date.now() + Math.max(1000 * 2 ** Math.min(go, 5), 1000 * (Number(r.headers.get('retry-after')) || 0) + 2000)); await r.body?.cancel(); }
    if (go > 6) { const q = whose.getStore(); if (q) q.failed = true; throw new Error(`no answer: ${url}`); }
  }
};
const { clear, squares } = await import(pathToFileURL(out).href);

// where people live, and the month of the kit there (make.ts, `find`)
const { cells: c, kits } = JSON.parse(readFileSync(join(data, 'kits/index.json'), 'utf8')), DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const monthOf = (lat, lon) => {
  const line = c.rows[Math.min(Math.floor((c.north - lat) / c.step), c.rows.length - 1)];
  let j = Math.floor(((((lon - c.west) % 360) + 360) % 360) / c.step);
  for (let i = 0; i < line.length; i += 2) { j -= line[i + 1]; if (j < 0) return kits[line[i]].month; }
  return kits[line[line.length - 2]].month;
};
const num = (g, at) => { let v = 0; for (let i = at; i < at + 5; i++) v = v * 64 + DIGITS.indexOf(g[i]); return v; }, asked = new Map(), seen = new Set();
for (const d of readdirSync(join(data, 'places/s'))) for (const f of readdirSync(join(data, 'places/s', d))) {
  const { g } = JSON.parse(readFileSync(join(data, 'places/s', d, f), 'utf8'));
  for (let o = 0; o + 16 <= g.length; o += 16) {
    const key = g.slice(o, o + 10);
    if (seen.has(key)) continue;
    seen.add(key);
    const lat = num(g, o) / 1e5 - 90, lon = num(g, o + 5) / 1e5 - 180, month = monthOf(lat, lon);
    for (const s of squares(lat, lon)) { const k = `${s.id}/${month}`, q = asked.get(k); if (q) q.n++; else asked.set(k, { ...s, month, south: lat < 0, n: 1 }); }
  }
}
const todo = [...asked.values()].filter((q) => q.n >= least && (!only || only.includes(q.zone))).sort((a, b) => b.n - a.n);
console.log(`${seen.size} places in ${asked.size} squares and months, ${todo.length} of them to ask for`);
if (args.includes('--count')) process.exit(0);

mkdirSync(join(data, 'skies'), { recursive: true });
const zones = new Map(), file = (z) => join(data, 'skies', `${z}.json`), had = (z) => { if (!zones.has(z)) zones.set(z, existsSync(file(z)) ? JSON.parse(readFileSync(file(z), 'utf8')) : {}); return zones.get(z); };
const keep = () => { for (const [z, l] of zones) writeFileSync(file(z), JSON.stringify(Object.fromEntries(Object.entries(l).sort(([a], [b]) => (a < b ? -1 : 1))))); };
let did = 0, none = 0, missed = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: by }, async () => {
  for (let q = todo.shift(); q; q = todo.shift()) {
    const all = had(q.zone), key = `${q.id.slice(q.id.indexOf('/') + 1)}/${q.month}`;
    if (key in all) continue;
    const got = await whose.run(q, () => clear(q.id, q.zone, q.south, q.month)).catch(() => null);
    if (!got || q.failed) { missed++; continue; } // (the next time)
    // (three: `seen` takes no more of a square)
    const three = got.slice(0, 3).flatMap((s) => { const m = /S2(\w)_\w+_20(\d{6})_(\d+)_L2A\/$/.exec(s.base); return m && s.bad < 90 ? [`${m[1]}${m[2]}.${m[3]} ${+s.bad.toFixed(1)}`] : []; });
// (the archive has no such square, as beside the edge of a zone: said as well, or a visitor would ask)
    const empty = !got.length && /<KeyCount>0</.test(await fetch(`https://sentinel-cogs.s3.us-west-2.amazonaws.com/?list-type=2&delimiter=/&max-keys=1&prefix=sentinel-s2-l2a-cogs/${q.id}/`).then((r) => r.text(), () => ''));
    if (three.length || empty) all[key] = three.join('|');
    if (!three.length) none++;
    if (++did % 200 === 0) { keep(); console.log(did, 'of', did + todo.length, `${Math.round((Date.now() - t0) / 1000)} s`, none, 'without any,', missed, 'missed,', slowed, 'times told to wait'); }
  }
}));
keep();
console.log(`${did} squares asked for, ${none} without any, ${missed} left for the next time`);
process.exit(0);
