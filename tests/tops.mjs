// Roofs read off a photo's skyline (site/src/reveal/tops.ts): three houses are drawn as they are, told wrongly, and have to come out right; a fourth, behind them, says nothing.
//   node tests/tops.mjs      (after npm ci in site)
import { createRequire } from 'node:module';
const { build } = createRequire(new URL('../site/package.json', import.meta.url))('esbuild');
const load = async (f) => { const { outputFiles } = await build({ entryPoints: [new URL(f, import.meta.url).pathname], bundle: true, format: 'esm', write: false }); return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`); };
const { roofs, under } = await load('../site/src/reveal/tops.ts'), { seen, axes } = await load('../site/src/reveal/view.ts');
const box = (x0, z0, x1, z1) => [x0, z0, x1, z0, x1, z1, x0, z1], rings = [box(-30, -60, -8, -40), box(-6, -60, 9, -42), box(12, -70, 34, -45), box(-20, -140, 20, -110)], real = [14, 21, 9.5, 12], told = [10, 21, 14, 15];
const w = 900, h = 600, c = { x: 0, y: 1.6, z: 0, yaw: 2, pitch: 9, roll: 1.5, vfov: 48 }, A = axes(c), rect = { x: 0, y: 0, w, h }, line = new Float32Array(w).fill(h * 0.7);
// (the edge of every roof, point by point)
rings.forEach((r, i) => { for (let k = 0; k < 4; k++) for (let s = 0; s <= 1; s += 0.0005) { const j = (k + 1) % 4, [x, y] = seen(c, rect, [r[2 * k] + s * (r[2 * j] - r[2 * k]), real[i], r[2 * k + 1] + s * (r[2 * j + 1] - r[2 * k + 1])], A); if (x >= 0 && x < w) line[Math.floor(x)] = Math.min(line[Math.floor(x)], y); } });
const b = { ring: Float32Array.from(rings.flat()), start: Uint32Array.from([0, 4, 8, 12, 16]), foot: new Float32Array(4), roof: Float32Array.from(told) }, got = roofs(line, w, h, c, b);
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'good' : 'BAD ', what, ok ? '' : JSON.stringify([...got])); };
check(Math.abs((got.get(0) ?? 10) - 14) < 0.2, 'a house told too low');
check(!got.has(1), 'one told right stays');
check(Math.abs((got.get(2) ?? 14) - 9.5) < 0.3, 'one told too high');
check(!got.has(3) || got.get(3) <= 15, 'one behind them is not raised');
check(roofs(line, w, h, c, b, () => true).size === 0, 'nothing is read off trees');
const feet = under(b, [{ x: 0, y: 16, z: -50 }]), street = under(b, [{ x: 0, y: 1.6, z: -36 }]);
check(Math.abs((feet.get(1) ?? 0) - 14.3) < 0.01 && !feet.has(3) && !street.size, 'a house ends under the feet of whoever stands on its balcony');
process.exit(bad ? 1 : 0);
