// Is the viewer's quicker Math.hypot (viewer/src/hypot.ts) the browser's own to the last bit?   node --experimental-strip-types --no-warnings tests/hypot.mjs
const own = Math.hypot;
await import('../viewer/src/hypot.ts');
let bad = 0, n = 0, seed = 7;
const next = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
const odd = [0, -0, 1, -1, 1e-320, 1e-200, 1e200, 1.7e308, Infinity, -Infinity, NaN, undefined, 3, 4];
const same = (...a) => { n++; if (!Object.is(own(...a), Math.hypot(...a)) && bad++ < 10) console.log('OTHER', a, own(...a), Math.hypot(...a)); };
for (const a of odd) { same(a); for (const b of odd) { same(a, b); for (const c of odd) same(a, b, c); } }
same();
for (let i = 0; i < 2e6; i++) { const k = 10 ** (next() * 12 - 6), r = () => (next() - 0.5) * k; same(r(), r()); same(r(), r(), r()); if (i % 50 === 0) same(r(), r(), r(), r()); }
for (let i = 0; i < 3e5; i++) same(Math.fround(next() * 900 - 450), Math.fround(next() * 900 - 450));
const ours = Math.hypot, time = () => { let s = 0; const t0 = performance.now(); for (let i = 0; i < 5e6; i++) s += Math.hypot(i % 1000, (i * 7) % 911); return performance.now() - t0 + s * 0; };
const quick = (time(), time());
Math.hypot = own;
const slow = (time(), time());
Math.hypot = ours;
console.log(bad ? `${bad} of ${n} differ` : `${n} the same`, `; five million take ${quick.toFixed(0)} ms, the browser's own ${slow.toFixed(0)} ms`);
process.exit(bad ? 1 : 0);
