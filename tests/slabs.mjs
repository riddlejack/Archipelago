// Is a walker stopped by a wall, a rail and a column, let through an arch and up a stair, and carried by a terrace?
//   node --experimental-strip-types --no-warnings tests/slabs.mjs
import { Slabs } from '../viewer/src/slabs.ts';
const at = [], index = [];
const face = (...q) => { const n = at.length / 3; at.push(...q.flat()); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
const box = (x0, x1, y0, y1, z0, z1) => {
  face([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]); // its top
  for (const x of [x0, x1]) face([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]);
  for (const z of [z0, z1]) face([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
};
box(0, 100, 0, 6, 10, 100); // a platform as high as a house
box(-20, -12, 0, 4, 10, 11); box(-10, -2, 0, 4, 10, 11); box(-12, -10, 2.6, 4, 10, 11); // a wall with a gate two metres wide
for (let i = 0; i < 8; i++) box(0, 6, i * 0.17, (i + 1) * 0.17, -10 + i * 0.3, 0); // a stair
box(-30, -29.9, 0, 1.0, -5, 5); // a parapet
const slabs = new Slabs([{ geometry: { attributes: { position: { array: at } }, index: { array: index } } }]);
let bad = 0;
const say = (what, ok) => { if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${what}`); };
say('the wall of a platform stops who comes to it', slabs.low(50, 9.9, 0) && !slabs.low(50, 9.5, 0));
say('and nobody is stopped on top of it', !slabs.low(50, 40, 6) && slabs.top(50, 40, 5.5, 6.5) === 6);
say('a wall stops, its gate does not', slabs.low(-15, 9.9, 0) && slabs.low(-9.9, 10.1, 0) && [9.7, 10, 10.5, 11, 11.3].every((z) => !slabs.low(-11, z, 0)));
say('nor does a stair', Array.from({ length: 40 }, (_, i) => -10.4 + i * 0.1).every((z) => { const y = Math.max(0, Math.min(8, Math.floor((z + 10) / 0.3 + 1.001)) * 0.17); return !slabs.low(3, z, y); }));
{ let y = 0; for (let z = -10.6; z < -7.2; z += 0.07) y = Math.max(0, slabs.top(3, z, 0.06, y + 0.5) ?? 0); say('who goes up a stair is carried by it', Math.abs(y - 1.36) < 0.01); }
say('a rail carries nobody', slabs.top(-29.95, 0, 0.8, 1.2) === null);
say('a parapet stops one', slabs.low(-29.8, 0, 0));
process.exit(bad ? 1 : 0);
