// The check of the Abisko island's grown crack network (site/src/islands/abisko/net-grow.ts is the manual). Nothing
// is baked: the page grows the network in a worker at mount from the seed and the lake's raster (loadGrownNet). This
// runs the very same TypeScript under node (bundled with esbuild) over the same raster and prints what it made and
// the digest of the bytes the shader reads; the page prints its own with ?netcheck (the console: "abisko: grown
// net ..."). The two lines must be equal.
//
//   node pipeline/island_abisko_net.mjs                 the lake's raster from site/public/_islands/abisko/grow-lake.bin
//   node pipeline/island_abisko_net.mjs <lake.bin>      another raster in grow-lake.bin's format (a stub)
//   DOC=.../grow640.json node pipeline/island_abisko_net.mjs site/public/_islands/abisko/grow640-lake.bin
//                                                       another grown cut (its slab and inset from its JSON)
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'site');
const SRC = join(SITE, 'src/islands/abisko');
const OUT = join(SITE, 'public/_islands/abisko');
const require = createRequire(join(SITE, 'package.json'));
const esbuild = require('esbuild');

const tmp = mkdtempSync(join(tmpdir(), 'abisko-net-'));
const bundle = join(tmp, 'net.mjs');
await esbuild.build({ entryPoints: [join(SRC, 'net-grow.ts')], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'warning', nodePaths: [join(SITE, 'node_modules')] });
const net = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

const docPath = process.env.DOC ?? join(SRC, 'data/grow.json');
const doc = JSON.parse(existsSync(docPath) ? readFileSync(docPath, 'utf8') : 'null');
const spec = (doc && net.growSpecOf(doc)) ?? net.GROW;
const lakePath = process.argv[2] ?? join(OUT, 'grow-lake.bin');
if (!existsSync(lakePath)) {
  console.error(`no lake raster at ${lakePath} (pipeline/island_abisko.py writes grow-lake.bin; pass a stub's path)`);
  process.exit(2);
}
const lake = new Uint8Array(readFileSync(lakePath));
const t0 = performance.now();
const grown = net.grownNetFromLake(spec, lake);
const t1 = performance.now();
const s = grown.stats;
console.log(`grown in ${(t1 - t0).toFixed(0)} ms (growth ${s.msGrowth.toFixed(0)}, lines ${s.msLines.toFixed(0)}, index ${s.msIndex.toFixed(0)}, coverage ${s.msCoverage.toFixed(0)}, mips ${s.msMips.toFixed(0)}): ${grown.count} segments, ${grown.nCentres} centres, ${s.crackKm.toFixed(1)} km; index ${grown.csrFloats} floats; texture ${s.texMB.toFixed(1)} MB (${grown.tex.length / 8192} rows), coverage ${(grown.cov.byteLength / 1e6).toFixed(1)} MB + mips`);
console.log(`abisko: grown net ${await net.netDigest(grown)}`);
