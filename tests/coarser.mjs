// Do the coarser steps of a tile of cliff (viewer/src/coarser-sums.ts) keep its shape and its rim? No graphics card is asked.
//   node tests/coarser.mjs          (after npm ci in viewer/)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url)), { build } = createRequire(`${viewer}package.json`)('esbuild');
const code = (await build({ stdin: { contents: "export { coarser } from './src/coarser-sums'; export { OUT } from './src/cliff-sums';", resolveDir: viewer, loader: 'ts' }, bundle: true, write: false, format: 'esm', target: 'esnext' })).outputFiles[0].text;
const { coarser, OUT } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

// a wall of 60 by 60 metres, a corner to every metre: ledges of a few metres, and roughness of a hand's breadth on them
const N = 61, xyz = new Float32Array(N * N * 3), nk = new Int8Array(N * N * 4), rgba = new Uint8Array(N * N * 4).fill(150), idx = new Uint32Array((N - 1) ** 2 * 6);
const deep = (x, y) => 2.5 * Math.sin(y / 5) + 0.12 * Math.sin(x * 2.1) * Math.sin(y * 1.7);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = j * N + i; xyz.set([i, j, deep(i, j)], v * 3); nk.set([0, Math.round(-63 * Math.cos(j / 5)), 110, 0], v * 4); }
for (let j = 0, q = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++, q += 6) { const v = j * N + i; idx.set([v, v + 1, v + N + 1, v, v + N + 1, v + N], q); }
const [{ idx: all, from }] = await coarser({ tiles: [{ xyz, nk, rgba, idx }] });
let bad = 0, last = idx.length;
const say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'yes' : 'NO '} ${what}`); };
const rim = (list) => { const seen = new Map(); for (let k = 0; k < list.length; k += 3) for (let e = 0; e < 3; e++) { const a = list[k + e], b = list[k + ((e + 1) % 3)], key = a < b ? `${a}/${b}` : `${b}/${a}`; seen.set(key, (seen.get(key) ?? 0) + 1); } return [...seen].filter(([, n]) => n === 1).map(([k]) => k).sort().join(' '); };
OUT.forEach((out, s) => {
  const step = all.subarray(from[s], from[s + 1]);
  if (!step.length) return console.log(`    ${out} m saves nothing more`);
  // how far each corner that is gone lies from the step's own surface, along the way the wall looks
  let most = 0;
  for (let k = 0; k < step.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((e) => [...xyz.subarray(step[k + e] * 3, step[k + e] * 3 + 3)]), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    for (let y = Math.min(a[1], b[1], c[1]); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.min(a[0], b[0], c[0]); x <= Math.max(a[0], b[0], c[0]); x++) {
      const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
      if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) most = Math.max(most, Math.abs(a[2] + v * (b[2] - a[2]) + w * (c[2] - a[2]) - deep(x, y)));
    }
  }
  say(step.length < last * 0.8, `${out} m: ${step.length / 3} triangles of ${idx.length / 3}`);
  say(most < out * 1.5, `    at most ${most.toFixed(2)} m out`);
  say(rim(step) === rim(idx), '    its rim is whole, so no crack shows beside its neighbour');
  last = step.length;
});
process.exit(bad ? 1 : 0);
