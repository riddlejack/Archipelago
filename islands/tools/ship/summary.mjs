// The deploy's numbers from fetched.mjs's records and a build folder: per island the bytes before it is up, raw and
// as a host would send them (text compressed with brotli, as Cloudflare and Netlify do; pictures and binary data
// as they are), the time that takes at a few line speeds (derived: bytes over speed, no latency), and the room;
// then the build's size by folder, fetched against never fetched, and the largest never-fetched files.
//
//   node tools/ship/summary.mjs <fetchedDir> <distDir>
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const [dir, dist] = process.argv.slice(2);
const TEXT = /\.(js|mjs|css|html|json|svg|txt|xml|glsl|wgsl)$|\/$/i;
const wireCache = new Map();
/** bytes a host sends for a path: brotli for text, the file for the rest */
const wire = (path, raw) => {
  const clean = decodeURIComponent(path.split('?')[0]);
  if (!TEXT.test(clean)) return raw;
  if (wireCache.has(clean)) return wireCache.get(clean);
  let file = join(dist, clean);
  try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); } catch { return raw; }
  let n = raw;
  try { n = brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length; } catch {}
  wireCache.set(clean, n);
  return n;
};
const mb = (n) => (n / 1e6).toFixed(1);
const SPEEDS = [['home 100 Mb/s', 100], ['4G 20 Mb/s', 20], ['slow 4G 8 Mb/s', 8]];
const fetched = new Set();
console.log('island | up (his Mac, local) | to up: raw / wire MB | ' + SPEEDS.map((s) => s[0]).join(' | ') + ' | room first screen / whole room, wire MB | errors');
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const r = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  let raw = 0, w = 0, room = 0, roomAll = 0;
  for (const q of r.requests) {
    if (q.failed || (q.status ?? 0) >= 400) continue;
    const p = decodeURIComponent(q.url.split('?')[0]);
    fetched.add(p.endsWith('/') ? p + 'index.html' : p);
    const wb = wire(q.url, q.bytes || 0);
    if (q.phase === 'load') { raw += q.bytes || 0; w += wb; }
    if (q.phase === 'enter' || q.phase === 'room') room += wb;
    if (q.phase.startsWith('room') || q.phase === 'enter') roomAll += wb;
  }
  const secs = SPEEDS.map(([, s]) => `${((w * 8) / (s * 1e6)).toFixed(1)} s`);
  console.log(`${r.id} | ${r.upAt} ms | ${mb(raw)} / ${mb(w)} | ${secs.join(' | ')} | ${mb(room)} / ${mb(roomAll)} | ${r.errors.length}`);
}
// the build by folder: fetched against never fetched
const walk = (d, out = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p, out); else if (e.isFile()) out.push(p); } return out; };
const files = walk(dist).map((p) => ({ path: '/' + relative(dist, p), size: statSync(p).size }));
const groups = new Map();
const top = (p) => { const s = p.split('/'); return s[1] === '_islands' ? `/_islands/${s[2]}` : s[1] === 'lab' ? '/lab' : `/${s[1]}`; };
for (const f of files) {
  const g = groups.get(top(f.path)) ?? { all: 0, got: 0, n: 0 };
  g.all += f.size; g.n++;
  if (fetched.has(f.path)) g.got += f.size;
  groups.set(top(f.path), g);
}
console.log(`\nthe build: ${files.length} files, ${mb(files.reduce((a, f) => a + f.size, 0))} MB; by folder (MB all / fetched by the six islands and their rooms):`);
for (const [k, g] of [...groups].sort((a, b) => b[1].all - a[1].all).slice(0, 16)) console.log(`  ${k}: ${mb(g.all)} / ${mb(g.got)} (${g.n} files)`);
const never = files.filter((f) => f.path.startsWith('/_islands/') && !fetched.has(f.path)).sort((a, b) => b.size - a.size);
console.log(`\n_islands never fetched: ${never.length} files, ${mb(never.reduce((a, f) => a + f.size, 0))} MB; largest:`);
for (const f of never.slice(0, 12)) console.log(`  ${mb(f.size)} ${f.path}`);
