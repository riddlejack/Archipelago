import { swellOf } from './strip.mjs';
const comps = swellOf();
const c = Math.sqrt(9.81 * 4.9);
for (const x of [300, 0, -200]) for (const [t0, t1] of [[40, 100], [40, 300], [40, 1000]]) {
  let s1 = 0, s2 = 0, n = 0, top = 0;
  for (let t = t0; t < t1; t += 0.1) { let z = 0; for (const w of comps) { const om = 2 * Math.PI / w.period; const d = w.dirDeg * Math.PI / 180; z += 0.5 * (1 + Math.cos(d)) * w.amp * Math.cos((-om / c) * Math.sin(d) * x + w.phase - om * t); } s1 += z; s2 += z * z; n++; top = Math.max(top, z); }
  console.log(x, t0, t1, 'Hs', (4 * Math.sqrt(s2 / n - (s1 / n) ** 2)).toFixed(2), 'max crest', top.toFixed(2));
}
