// Bakes the Australia island's stacks and rubble for each cut (site/src/islands/australia/stacks/bake.ts is the
// manual): the very same TypeScript that lofts them at mount (stacks/generate.ts and what it imports), bundled with
// esbuild and run under node on the cut's heights as the engine reads them, under the def's sun, writes
// site/public/_islands/australia/stacks/<cut>.bake.bin (gzip), then reads the file back and checks it.
//
//   node pipeline/australia_rock/bake_stacks.mjs                  every file (lookout, near, and lookout-shape where
//                                                                  its heights are in the tree)
//   node pipeline/australia_rock/bake_stacks.mjs lookout          one file
//   node pipeline/australia_rock/bake_stacks.mjs lookout-shape    ?wallshape=1's: the lookout cut on
//                                                                  lookout/heights-shape.bin (wallshape.ts), written as
//                                                                  lookout-shape.bake.bin (bake.ts bakeName)
//   node pipeline/australia_rock/bake_stacks.mjs lookout --heights <file.bin> [--name <name>]
//                                                                  the cut on another heights file of its grid (the
//                                                                  cut's heights.json read for its numbers), written as
//                                                                  <name>.bake.bin (default <cut>-<file's stem>)
//
// Run it again after a rebake of the heights (pipeline/island_australia.py), an edit to the survey or photo.json, or
// to any file the key hashes (bake.ts, generate.ts, loft.ts, blocks.ts, crease.ts, camera.ts): until then the island
// sees the key differ and lofts live (slower, never wrong; the console says so once). The files are over 1 MB, so
// they are not committed (.gitignore); this script reproduces them byte for byte (gzip without a name or time).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = join(ROOT, 'site');
const SRC = join(SITE, 'src/islands/australia');
const OUT = join(SITE, 'public/_islands/australia/stacks');
const require = createRequire(join(SITE, 'package.json'));
const esbuild = require('esbuild');

const tmp = mkdtempSync(join(tmpdir(), 'australia-stacks-bake-'));
const bundle = join(tmp, 'bake.mjs');
await esbuild.build({
  stdin: {
    contents: [
      "export { computeBake, encodeBake, decodeBake } from './stacks/bake.ts';",
      "export { makeHeightfield } from '../heightfield.ts';",
      "export { sunPosition, bearingToWorld } from '../sun.ts';",
      "export { water } from './water.ts';",
    ].join('\n'),
    resolveDir: SRC,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundle,
  logLevel: 'warning',
  define: { 'import.meta.env': '{"BASE_URL":"/"}' },
  nodePaths: [join(SITE, 'node_modules')],
  plugins: [{
    name: 'raw',
    setup(b) {
      b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
      b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
    },
  }],
});
const m = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

// the def's minute (def.ts `sun: { utc }`), read from its text so the bake follows it
const utc = /sun:\s*\{\s*utc:\s*'([^']+)'/.exec(readFileSync(join(SRC, 'def.ts'), 'utf8'))?.[1];
if (!utc) throw new Error('def.ts names no sun.utc');

// what to bake: { name (the file's), cut, heights (the bin) }. A variant's bin is on its cut's grid and quantisation, so
// the cut's heights.json holds for it (wallshape.ts; def.ts lays heights-shape.bin with heights.json's meta).
const VARIANTS = { 'lookout-shape': { cut: 'lookout', heights: join(SRC, 'lookout', 'heights-shape.bin') } };
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); if (!v) throw new Error(`${k} wants a value`); return v; };
const heightsArg = opt('--heights'), nameArg = opt('--name');
const plain = (c) => ({ name: c, cut: c, heights: join(SRC, c, 'heights.bin') });
let jobs;
if (heightsArg) {
  if (args.length !== 1 || !['lookout', 'near'].includes(args[0])) throw new Error('--heights wants one cut: lookout or near');
  const file = resolve(heightsArg);
  const stem = file.split('/').pop().replace(/\.bin$/, '').replace(/^heights-?/, '') || 'alt';
  jobs = [{ name: nameArg ?? `${args[0]}-${stem}`, cut: args[0], heights: file }];
} else {
  const names = args.length ? args : ['lookout', 'near', ...Object.keys(VARIANTS).filter((k) => existsSync(VARIANTS[k].heights))];
  jobs = names.map((n) => (n === 'lookout' || n === 'near' ? plain(n) : VARIANTS[n] ? { name: n, ...VARIANTS[n] } : null)).filter(Boolean);
  if (jobs.length !== names.length) throw new Error(`bake what? lookout, near or ${Object.keys(VARIANTS).join(', ')}`);
}
mkdirSync(OUT, { recursive: true });
for (const { name, cut, heights } of jobs) {
  const t0 = performance.now();
  const meta = JSON.parse(readFileSync(join(SRC, cut, 'heights.json'), 'utf8'));
  const raw = readFileSync(heights);
  if (raw.byteLength !== meta.width * meta.height * 2) throw new Error(`${name}: ${heights} is not ${cut}'s grid (${meta.width} x ${meta.height})`);
  const values = new Uint16Array(raw.byteLength / 2);
  new Uint8Array(values.buffer).set(raw);
  // the engine's own reading: no def.datum, so the file's sea level; the slab is the file's size
  const datum = meta.sea_level_m ?? 0;
  const hf = m.makeHeightfield(values, meta, datum);
  const s = m.sunPosition(utc, meta.centre.lat, meta.centre.lon);
  const d = m.bearingToWorld(s.azimuth, s.altitude, meta.up_bearing_deg ?? 0);
  const ctx = {
    heightfield: hf,
    heightAt: hf.heightAt,
    slab: { width: meta.size_m[0], depth: meta.size_m[1] },
    def: { heights: { meta } },
    water: { level: m.water.level },
    sunDirection: { x: d[0], y: d[1], z: d[2] },
    query: new URLSearchParams(cut === 'near' ? 'cut=near' : ''),
  };
  const baked = m.computeBake(ctx);
  const t1 = performance.now();
  const plain = m.encodeBake(baked);
  const gz = gzipSync(plain, { level: 9 });
  // read back: the container, its key, its counts
  const back = gunzipSync(gz);
  const aligned = new Uint8Array(new ArrayBuffer(back.byteLength));
  aligned.set(back);
  const read = m.decodeBake(aligned, baked.key);
  if (!read) throw new Error(`${cut}: the bake does not read back`);
  const again = m.encodeBake(read);
  if (again.byteLength !== plain.byteLength) throw new Error(`${cut}: the bake reads back a different size`);
  let worst = 0;
  for (let i = 0; i < baked.stacks.mesh.pos.length; i++) worst = Math.max(worst, Math.abs(baked.stacks.mesh.pos[i] - read.stacks.mesh.pos[i]));
  const part = join(OUT, `.${name}.bake.bin.${process.pid}`);
  writeFileSync(part, gz);
  renameSync(part, join(OUT, `${name}.bake.bin`));
  const tri = (p) => (p ? p.mesh.index.length / 3 : 0);
  const ver = (p) => (p ? p.mesh.pos.length / 3 : 0);
  console.log(`${name}: ${name}.bake.bin (${cut} on ${heights.split('/').slice(-2).join('/')}) key ${baked.key}; stacks ${ver(baked.stacks)} vertices ${tri(baked.stacks)} triangles, rubble ${ver(baked.rubble)} / ${tri(baked.rubble)}; ${(plain.byteLength / 1e6).toFixed(2)} MB in ${(gz.byteLength / 1e6).toFixed(2)} MB gzip; position error at most ${(worst * 1000).toFixed(1)} mm; computed in ${(t1 - t0).toFixed(0)} ms`);
}
