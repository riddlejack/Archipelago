// The pieces of the paper model come in any order. Does the search for a photo's camera (site/src/reveal/auto.ts) wait until the houses close by are among them?
//   node tests/pieces.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const site = fileURLToPath(new URL('../site/', import.meta.url)), { build } = createRequire(`${site}package.json`)('vite');
const out = await build({ configFile: false, root: site, logLevel: 'error', build: { write: false, ssr: `${site}src/reveal/auto.ts`, target: 'es2022' } });
const dir = mkdtempSync(join(tmpdir(), 'pieces-'));
for (const o of out.output) if (o.type === 'chunk' && !o.fileName.includes('/')) writeFileSync(join(dir, o.isEntry ? 'auto.mjs' : o.fileName), o.code);
globalThis.location = new URL('http://localhost/');
const { Known } = await import(pathToFileURL(join(dir, 'auto.mjs')).href);

const blocks = (n, away) => ({ ring: Float32Array.from({ length: n * 8 }, (_, i) => away + (i % 8)), start: Uint32Array.from({ length: n + 1 }, (_, i) => i * 4), foot: new Float32Array(n), roof: new Float32Array(n).fill(9) });
const land = (half) => ({ half, cell: half, n: 2, h: new Float32Array(4) }), pieces = { near: { ground: { lands: [land(512), land(4096)], up: 0 } }, wide: { ground: { lands: [land(32768), land(131072)], up: 0 } }, houses: { houses: blocks(12, 20) }, far: { far: blocks(30, 3000) } };
let bad = 0;
for (const order of [['near', 'houses', 'wide', 'far'], ['near', 'wide', 'far', 'houses'], ['near', 'far', 'wide', 'houses'], ['near', 'far', 'houses', 'wide'], ['houses', 'far', 'near', 'wide']]) {
  const known = new Known(), when = order.map((k) => (known.add(pieces[k]), known.ready)), good = when.every((r, i) => r === (i === 3));
  if (!good) bad++;
  console.log(good ? 'good' : 'BAD ', order.join(', '), when.join(' '));
}
process.exit(bad ? 1 : 0);
