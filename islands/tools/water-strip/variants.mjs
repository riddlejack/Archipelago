import { writeFileSync } from 'node:fs';
import { runStrip } from './strip.mjs';
const x = Number(process.argv[2] || 300);
const t1 = Number(process.argv[3] || 400);
const only = process.argv[4] ? process.argv[4].split(',') : null;
// a plain slope from the edge's depth to the beach's toe, in place of the bar, trough and terrace
const smooth = (bed, cols, ny) => {
  for (let c = 0; c < cols; c++) {
    // the toe: last row going in that is deeper than 1.5 m
    let jt = ny - 1; while (jt > 0 && -0.14 - bed[(jt - 1) * cols + c] > 1.5) jt--;
    const a = bed[(ny - 1) * cols + c], b = bed[jt * cols + c];
    for (let j = jt; j < ny; j++) bed[j * cols + c] = b + ((a - b) * (j - jt)) / (ny - 1 - jt);
  }
};
const V = {
  asis: {},
  upwind0: { params: { upwind: 0 } },
  plain: { params: { gate: null } },
  manning0: { params: { manning: 0 } },
  gateDefault: { params: { gate: [0.25, 0.45] } },
  gateHigh: { params: { gate: [0.35, 0.55] } },
  gateLow: { params: { gate: [0.06, 0.14] } },
  smoothBed: { bed: smooth },
  smoothBedDefaultGate: { bed: smooth, params: { gate: [0.25, 0.45] } },
  noAdvection: { params: { advection: false } },
};
const out = {};
for (const [name, opt] of Object.entries(V)) {
  if (only && !only.includes(name)) continue;
  const t = performance.now();
  const r = runStrip({ x, t1, ...opt });
  out[name] = r.rows.map((q) => ({ d: +q.fromWater.toFixed(2), z: +q.z.toFixed(2), h0: +q.h0.toFixed(3), hs: +q.hs.toFixed(3), ratio: +q.ratio.toFixed(3), brk: +q.brk.toFixed(4), on: +q.brkOn.toFixed(3), setup: +q.setup.toFixed(3) }));
  const pick = [280, 240, 200, 160, 150, 130, 120, 100, 80, 60, 40, 20, 10, 4];
  const line = pick.map((d) => { const q = r.rows.reduce((a, b) => (Math.abs(b.fromWater - d) < Math.abs(a.fromWater - d) ? b : a)); return `${d}:${q.hs.toFixed(2)}/${q.h0.toFixed(1)}`; }).join(' ');
  console.log(name.padEnd(22), line, `(${Math.round(performance.now() - t)} ms)`);
}
writeFileSync(`variants-x${x}-t${t1}.json`, JSON.stringify(out));
