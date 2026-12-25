// Is a draft's ground whole?   node --experimental-strip-types --no-warnings tests/pits.mjs
// Holes and spikes of the survey go; walls, brooks, streets and a country of needles stay as they were measured.
import assert from 'node:assert/strict';
import { spiky, whole } from '../viewer/src/draft/raster.ts';

const n = 96, land = (of = () => 0) => Float32Array.from({ length: n * n }, (_, o) => 0.4 * (o % n) + of(o % n, Math.floor(o / n))), worst = (a, b) => a.reduce((m, v, o) => Math.max(m, Math.abs(v - b[o])), 0);
const slope = land();

// a hole a metre or two wide, a mast, a well five steps wide on the level
const holed = land((i, j) => (i === 40 && j === 40 ? -17 : (i === 60 || i === 61) && j === 20 ? -9 : i === 20 && j === 70 ? 6 : 0));
assert.equal(whole(holed, n, 1, false), 4);
assert.ok(worst(holed, slope) < 1.3, `${worst(holed, slope)} m are left of a hole`);
const level = new Float32Array(n * n), well = level.map((_, o) => (Math.hypot((o % n) - 50, Math.floor(o / n) - 50) < 2.6 ? -6 : 0));
whole(well, n, 1, false);
assert.equal(worst(well, level), 0);

// what goes on for some way is no slip: a wall, a sunken lane, a quay; and water is left alone whichever way it runs
for (const [what, of] of [['wall', (i) => (i === 50 || i === 51 ? 5 : 0)], ['lane', (i, j) => (Math.abs(j - 50) < 2 ? -4 : 0)], ['quay', (i, j) => (i + j > 90 ? -5 : 0)]]) {
  const a = land(of), was = a.slice();
  assert.equal(whole(a, n, 1, false), 0, what);
  assert.deepEqual(a, was);
}
const brook = new Uint8Array(n * n);
for (let i = 0; i < n; i++) brook[Math.floor(20 + i * 0.4) * n + i] = 1;
const cut = land((i, j) => (brook[j * n + i] ? -4 : 0)), was = cut.slice();
whole(cut, n, 1, false, brook);
assert.deepEqual(cut, was);

// one spike is a mast, twenty are Bryce Canyon
const needles = land((i, j) => (i % 16 === 8 && j % 16 === 8 ? 3 : 0)), stood = needles.slice();
assert.ok(spiky(needles, n, 1) && !spiky(land((i, j) => (i === 9 && j === 9 ? 3 : 0)), n, 1));
assert.equal(whole(needles, n, 1, true), 0);
assert.deepEqual(needles, stood);
console.log('whole: holes, masts and wells go; walls, lanes, quays, brooks and needles stay');
