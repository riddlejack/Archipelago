// Bakes the Abisko island's mount-time CPU work for each terrain cut (site/src/islands/abisko/bake.ts is the
// manual): the very same TypeScript, bundled with esbuild and run under node, writes
// site/public/_islands/abisko/<cut bin stem>.bake.bin (gzip) beside the cut's raster, then reads the file back and
// checks every part against what it computed.
//
//   node pipeline/island_abisko_bake.mjs            every cut in site/src/islands/abisko/data/ that names a bin
//   node pipeline/island_abisko_bake.mjs shore      one cut (shore, shore60, fells; grow, grow640, grow800)
//   node pipeline/island_abisko_bake.mjs --set g1d grow   writes <stem>.bake-g1d.bin instead (a builder's bake beside
//                                                   the landed one; the lab reads it with ?bakeset=g1d)
//
// A grown cut (its JSON names an inset: GROW-SPEC.md) bakes the ground round its inset (bake.ts computeGrown) into
// <band bin stem>.bake.bin; its inset is the 66 m cut and keeps that cut's own bake.
//
// Run it again after a re-cut (pipeline/island_abisko.py) or an edit to any file the bake hashes (bake.ts,
// terrain.ts, shore.ts, snow-sastrugi.ts, ground-tex.ts): until then the island sees the old bake's key differ and
// computes the ground live (slower, never wrong; the console says so once). Byte-reproducible: the same inputs give
// the same file (gzip without a timestamp or name).
import { readFileSync, readdirSync, renameSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'site');
const SRC = join(SITE, 'src/islands/abisko');
const OUT = join(SITE, 'public/_islands/abisko');
const require = createRequire(join(SITE, 'package.json'));
const esbuild = require('esbuild');

// the bake's code as the browser runs it: bake.ts and what it imports, `?raw` imports as the files' text
const tmp = mkdtempSync(join(tmpdir(), 'abisko-bake-'));
const bundle = join(tmp, 'bake.mjs');
await esbuild.build({
  entryPoints: [join(SRC, 'bake.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundle,
  logLevel: 'warning',
  nodePaths: [join(SITE, 'node_modules')],
  plugins: [{
    name: 'raw',
    setup(b) {
      b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
      b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
    },
  }],
});
const bake = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

const args = process.argv.slice(2);
const si = args.indexOf('--set');
const set = si >= 0 ? args.splice(si, 2)[1] : '';
if (si >= 0 && !/^[\w-]+$/.test(set ?? '')) throw new Error('--set takes a tag (letters, digits, - and _)');
const wanted = args;
const docs = readdirSync(join(SRC, 'data'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(SRC, 'data', f), 'utf8')))
  .filter((d) => typeof d.bin === 'string' && typeof d.cut === 'string');
const cuts = docs.filter((d) => !d.inset && (wanted.length === 0 || wanted.includes(d.cut)));
const grown = docs.filter((d) => d.inset && d.band && (wanted.length === 0 || wanted.includes(d.cut)));
const write = (name, gz) => {
  const part = join(OUT, `.${name}.${process.pid}`);
  writeFileSync(part, gz);
  renameSync(part, join(OUT, name));
};
if (cuts.length + grown.length === 0) {
  console.error(`no cut named ${wanted.join(', ')}`);
  process.exit(2);
}

const bytesOf = (v) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
for (const doc of cuts) {
  const t0 = performance.now();
  const raw = readFileSync(join(OUT, doc.bin));
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const key = bake.cutKey(buf, doc);
  const baked = bake.computeBake(buf, doc);
  const t1 = performance.now();
  const plain = bake.encodeBake(key, baked);
  const gz = gzipSync(plain, { level: 9 });
  // read back: the file's container, its key, and every part the same bytes as computed
  const back = gunzipSync(gz);
  const aligned = new Uint8Array(new ArrayBuffer(back.byteLength));
  aligned.set(back);
  const read = bake.decodeBake(aligned, key);
  if (!read) throw new Error(`${doc.cut}: the bake does not read back`);
  const again = bake.encodeBake(key, read);
  if (again.byteLength !== plain.byteLength || !again.every((v, i) => v === plain[i])) throw new Error(`${doc.cut}: the bake reads back different`);
  if (!bytesOf(read.heights).every((v, i) => v === bytesOf(baked.heights)[i])) throw new Error(`${doc.cut}: heights differ`);
  const name = bake.bakeName(doc.bin, set);
  write(name, gz);
  console.log(`${doc.cut}: ${name} key ${key}, ${(plain.byteLength / 1e6).toFixed(2)} MB in ${(gz.byteLength / 1e6).toFixed(2)} MB gzip (computed in ${(t1 - t0).toFixed(0)} ms)`);
}

// the grown cuts: the ground round the inset, from the band and the inset's shaped cut
for (const doc of grown) {
  const t0 = performance.now();
  const insetDoc = docs.find((d) => d.cut === doc.inset.cut && !d.inset);
  if (!insetDoc) throw new Error(`${doc.cut}: no inset cut ${doc.inset.cut}`);
  const iraw = readFileSync(join(OUT, insetDoc.bin));
  const ibuf = iraw.buffer.slice(iraw.byteOffset, iraw.byteOffset + iraw.byteLength);
  const shaped = bake.computeBake(ibuf, insetDoc);
  const n = insetDoc.n;
  const inset = { heights: shaped.heights, meta: new Uint8Array(ibuf, n * n * 2, n * n * 4), n, size: insetDoc.size_m };
  const braw = readFileSync(join(OUT, doc.band.bin));
  const bbuf = braw.buffer.slice(braw.byteOffset, braw.byteOffset + braw.byteLength);
  const key = bake.grownKey(bbuf, doc, bake.cutKey(ibuf, insetDoc));
  const g = bake.computeGrown(bbuf, doc, inset);
  const t1 = performance.now();
  const plain = bake.encodeBake(key, g);
  const gz = gzipSync(plain, { level: 9 });
  const back = gunzipSync(gz);
  const aligned = new Uint8Array(new ArrayBuffer(back.byteLength));
  aligned.set(back);
  const read = bake.decodeBake(aligned, key);
  if (!read) throw new Error(`${doc.cut}: the grown bake does not read back`);
  const again = bake.encodeBake(key, read);
  if (again.byteLength !== plain.byteLength || !again.every((v, i) => v === plain[i])) throw new Error(`${doc.cut}: the grown bake reads back different`);
  const name = bake.bakeName(doc.band.bin, set);
  write(name, gz);
  console.log(`${doc.cut}: ${name} key ${key}, ${(plain.byteLength / 1e6).toFixed(2)} MB in ${(gz.byteLength / 1e6).toFixed(2)} MB gzip (computed in ${(t1 - t0).toFixed(0)} ms; form ${g.form.w} x ${g.form.h})`);
}
