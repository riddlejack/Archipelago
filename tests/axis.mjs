// Does somebody walk beside the pool where the map has no way?   node --experimental-strip-types --no-warnings tests/axis.mjs
import { strips } from '../viewer/src/axis.ts';
let bad = 0;
const say = (what, ok) => { if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${what}`); };
// a pool 5 m wide and 100 m long with 3 m of paving on both sides, and a way across at each end
const pool = (x) => Math.abs(x) < 2.5, paved = (x, z) => Math.abs(x) >= 2.5 && Math.abs(x) <= 5.5 && z > 5 && z < 105;
const ends = (x, z, r) => { const w = [0, 110].map((e) => [x, e]).filter((e) => Math.abs(e[1] - z) < r).sort((a, b) => Math.abs(a[1] - z) - Math.abs(b[1] - z)); return w[0] ?? null; };
const two = strips([0, 0, 0, 110], 17, { dry: (x) => !pool(x), paved, way: ends });
say('one way on each side of it', two.length === 2 && two[0][2] * two[1][2] < 0);
say('in the middle of the paving, never in the water', two.every((l) => l.every((v, i) => i % 2 || (Math.abs(v) > 3 && Math.abs(v) < 5))));
say('from the way at one end to the way at the other', two.every((l) => l[1] === 0 && l.at(-1) === 110));
say('none where the map has them', strips([0, 0, 0, 110], 17, { dry: (x) => !pool(x), paved, way: (x, z, r) => (Math.abs(Math.abs(x) - 4) < r ? [Math.sign(x) * 4, z] : null) }).length === 0);
say('one over a square, not a dozen', strips([0, 0, 0, 110], 17, { dry: () => true, paved: () => true, way: () => null }).length === 1);
process.exit(bad ? 1 : 0);
