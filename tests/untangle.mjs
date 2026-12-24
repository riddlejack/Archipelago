// Is anybody left standing inside anybody else?   node --experimental-strip-types --no-warnings tests/untangle.mjs
import { CLOSE, untangle } from '../viewer/src/untangle.ts';
let seed = 11, bad = 0;
const next = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
const least = (l) => { let d = 9; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (!(l[i].held && l[j].held)) d = Math.min(d, Math.hypot(l[i].o.x - l[j].o.x, l[i].o.z - l[j].o.z)); return d; };
const some = (n, side, held = 0) => Array.from({ length: n }, (_, i) => ({ o: { x: next() * side, y: 0, z: next() * side, yaw: next() * 6.28, speed: next() < 0.6 ? 1.2 : 0, seed: i }, free: next() < 0.6, held: next() < held, up: false, x: 0, z: 0, mx: 0, mz: 0 }));
const move = (p, most) => { const m = Math.hypot(p.mx, p.mz), k = Math.min(1, most / m); if (p.held) bad++; p.o.x += p.mx * k; p.o.z += p.mz * k; };
const check = (what, l, least_) => { untangle(l, move); const d = least(l), ok = d >= least_ && !bad; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${what}: the closest two are ${d.toFixed(2)} m apart (at least ${least_.toFixed(2)})`); };
const same = some(2, 1); same[1].o.x = same[0].o.x; same[1].o.z = same[0].o.z;
check('two on one spot', same, CLOSE - 0.03);
for (let i = 0; i < 20; i++) check('forty on a square of twelve metres, some at a stall', some(40, 12, 0.2), CLOSE - 0.03);
process.exit(bad ? 1 : 0);
