// The strip experiment: reference.ts on a narrow channel cut from the lookout bed at one x, walls on its sides,
// the open edge driven as the GPU drives it (Australia's spectral swell, index.ts swellOf, at this x).
import { readFileSync, writeFileSync } from 'node:fs';
import * as W from '../../site/src/islands/water/reference.ts';
const base = decodeURIComponent(new URL('../../site/src/islands/australia/lookout/', import.meta.url).pathname);
const meta = JSON.parse(readFileSync(base + 'heights.json', 'utf8'));
const buf = readFileSync(base + 'heights.bin');
const NX = 1088, NY = 512, DX = 850 / NX, WIDTH = 850, DEPTH = 400;
const fullBed = W.resampleBed(new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2), meta, NX, NY);
const LEVEL = -0.14;
const G = 9.81;

// ---- index.ts swellOf (spectral) for Australia: height 1.78, period 8.65, from 217, up bearing 40
function jonswap(w, wp, alpha, gamma) { if (w <= 0) return 0; const s = w <= wp ? 0.07 : 0.09; const r = Math.exp(-((w - wp) ** 2) / (2 * s * s * wp * wp)); return alpha * G * G * w ** -5 * Math.exp(-1.25 * (wp / w) ** 4) * gamma ** r; }
function spreadOf(s) { let sum = 0; const n = 720; for (let k = 0; k < n; k++) sum += Math.cos(((k + 0.5) / n - 0.5) * Math.PI) ** (2 * s); const c = 1 / ((sum / n) * 2 * Math.PI); return (t) => c * Math.abs(Math.cos(t / 2)) ** (2 * s); }
function seeded(seed) { let a = seed | 0; const rnd = () => { a = (a + 0x6d2b79f5) | 0; let r = Math.imul(a ^ (a >>> 15), 1 | a); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; return { rnd }; }
export function swellOf(height = 1.78, period = 8.65, from = 217, up = 40) {
  let dir = (up - (from + 180)) % 360; if (dir > 180) dir -= 360; if (dir <= -180) dir += 360;
  const m0 = (height / 4) ** 2; const o = { components: 32, gamma: 3.3, spread: 20, seed: 0x5e11 }; const n = o.components;
  const { rnd } = seeded(o.seed); const wp = (2 * Math.PI) / period;
  const quantiles = (f, x0, x1) => { const m = 4000; const xs = new Float64Array(m + 1); const cdf = new Float64Array(m + 1); for (let k = 0; k <= m; k++) { xs[k] = x0 + ((x1 - x0) * k) / m; if (k > 0) cdf[k] = cdf[k - 1] + 0.5 * (f(xs[k - 1]) + f(xs[k])) * (xs[k] - xs[k - 1]); } return (u) => { const want = u * cdf[m]; let k = 1; while (k < m && cdf[k] < want) k++; const t = (want - cdf[k - 1]) / Math.max(cdf[k] - cdf[k - 1], 1e-300); return xs[k - 1] + t * (xs[k] - xs[k - 1]); }; };
  const omegaAt = quantiles((w) => jonswap(w, wp, 1, o.gamma), 0.6 * wp, 2.5 * wp);
  const lim = (70 * Math.PI) / 180; const thetaAt = quantiles(spreadOf(o.spread), -lim, lim);
  const order = Array.from({ length: n }, (_, k) => k);
  for (let k = n - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
  const amp = Math.sqrt((2 * m0) / n); const out = [];
  for (let k = 0; k < n; k++) { const w = omegaAt((k + rnd()) / n); const theta = thetaAt((order[k] + rnd()) / n); out.push({ amp, period: (2 * Math.PI) / w, dirDeg: dir + (theta * 180) / Math.PI, phase: 2 * Math.PI * rnd() }); }
  return out;
}

/** Runs one variant; returns per-row stats from the edge in to the beach. */
export function runStrip(opt = {}) {
  const x = opt.x ?? 300;
  const cols = opt.cols ?? 4;
  const i0 = Math.floor(x / DX + NX / 2) - Math.floor(cols / 2);
  const ny = NY;
  const bed = new Float32Array(cols * ny);
  for (let j = 0; j < ny; j++) for (let c = 0; c < cols; c++) bed[j * cols + c] = fullBed[j * NX + i0 + c];
  if (opt.bed) opt.bed(bed, cols, ny);
  const params = {
    dt: 1 / 120, level: LEVEL, seaEdge: 'open', manning: 0.025, gate: [0.12, 0.28], upwind: 1, envSeconds: 20, rampSeconds: 20,
    swell: opt.swell ?? swellOf(), ...opt.params,
  };
  const sim = W.createSim(bed, cols, ny, DX, params);
  // drive as the GPU: the full slab's mean edge depth for the wavenumbers, and this strip's real x
  let s = 0, n = 0; for (let i = 0; i < NX; i++) { const d = Math.fround(LEVEL) - fullBed[(NY - 1) * NX + i]; if (d > 0) { s += d; n++; } }
  sim.edgeDepth = s / n;
  sim.uniforms.x0 = Math.fround((i0 + 0.5) * DX - WIDTH / 2);
  if (opt.mutate) opt.mutate(sim);
  const T0 = opt.t0 ?? 40, T1 = opt.t1 ?? 100, every = opt.every ?? 0.1;
  const c = Math.floor(cols / 2);
  const s1 = new Float64Array(ny), s2 = new Float64Array(ny), cnt = new Float64Array(ny), b1 = new Float64Array(ny), bOn = new Float64Array(ny), r1 = new Float64Array(ny), crestMax = new Float64Array(ny), u2 = new Float64Array(ny);
  const per = Math.round(every / params.dt);
  // the foam's surf sources at the centre column, every step, as foam.ts takes them (no transport: a cell's own
  // foam), and the gate's state (open: smoothstep(e0, e1, env / h0), the memory's mark)
  const gate = params.gate ?? [0.25, 0.45];
  const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const life = opt.life ?? 9, foamK = Math.exp(-params.dt / life), BREAKING = opt.breaking ?? 3, DISSIPATION = opt.dissipation ?? 3;
  const foam = new Float64Array(ny), f1 = new Float64Array(ny), fOn = new Float64Array(ny), open1 = new Float64Array(ny);
  const foamStep = () => {
    for (let j = 0; j < ny; j++) {
      const k = j * cols + c;
      const hC = sim.H[4 * k] - sim.bed[k];
      if (hC <= 2e-3) { foam[j] *= foamK; continue; }
      const h0 = LEVEL - sim.bed[k];
      const ratio = sim.H[4 * k + 1] / Math.max(h0, 0.05);
      const mem = sim.H[4 * k + 3];
      const th = h0 < 0.05 ? 1 : Math.max(ss(gate[0], gate[1], ratio), mem);
      const q = Math.max(Math.min(ratio / gate[1], 1), mem);
      let bore = 0;
      for (let d = -1; d <= 1; d++) { const jj = j + d; if (jj < 0 || jj >= ny) continue; bore = Math.max(bore, ss(0.12, 0.4, sim.H[4 * (jj * cols + c) + 2]) * (d ? 0.75 : 1)); }
      const rise = sim.H[4 * k + 2] * Math.sqrt(9.81 * Math.max(hC, 0.05)) / DX;
      const born = (bore * BREAKING + th * q * q * rise * DISSIPATION) * ss(0.03, 0.1, hC);
      foam[j] = Math.min(1.3, foam[j] * foamK + born * params.dt);
    }
  };
  const stepsTo = (t) => Math.round(t / params.dt);
  while (sim.steps < stepsTo(T0)) { W.step(sim); if (opt.foam && sim.steps > stepsTo(T0) - stepsTo(30)) foamStep(); }
  let samples = 0;
  const series = opt.series ? [] : null;
  while (sim.steps < stepsTo(T1)) {
    for (let k = 0; k < per; k++) { W.step(sim); if (opt.foam) foamStep(); }
    samples++;
    const row = series ? new Float32Array(ny) : null;
    for (let j = 0; j < ny; j++) {
      const k = j * cols + c;
      const e = sim.H[4 * k];
      if (row) row[j] = e - sim.bed[k] > 1e-4 ? e : NaN;
      if (e - sim.bed[k] <= 1e-4) continue;
      cnt[j]++; s1[j] += e; s2[j] += e * e; b1[j] += sim.H[4 * k + 2]; if (sim.H[4 * k + 2] > 0.12) bOn[j]++;
      const h0 = Math.max(LEVEL - sim.bed[k], 0.05);
      r1[j] += sim.H[4 * k + 1] / h0;
      crestMax[j] = Math.max(crestMax[j], e - LEVEL);
      u2[j] += sim.V[4 * k + 1] ** 2;
      f1[j] += foam[j]; if (foam[j] > 0.3) fOn[j]++;
      { const h0 = LEVEL - sim.bed[k]; open1[j] += h0 < 0.05 ? 1 : Math.max(ss(gate[0], gate[1], sim.H[4 * k + 1] / h0), sim.H[4 * k + 3]); }
    }
    if (series) series.push(row);
  }
  // the waterline: first row (from the edge going in) whose still depth is under 0
  const rows = [];
  let jw = ny - 1; while (jw > 0 && LEVEL - sim.bed[jw * cols + c] > 0) jw--;
  for (let j = ny - 1; j >= 0; j--) {
    const k = j * cols + c;
    const h0 = LEVEL - sim.bed[k];
    if (h0 < -1.5) break;
    const m = cnt[j] ? s1[j] / cnt[j] : 0;
    rows.push({ j, z: (j + 0.5) * DX - DEPTH / 2, fromWater: (j - jw) * DX, h0, hs: cnt[j] ? 4 * Math.sqrt(Math.max(0, s2[j] / cnt[j] - m * m)) : 0, setup: m - LEVEL, ratio: cnt[j] ? r1[j] / cnt[j] : 0, brk: cnt[j] ? b1[j] / cnt[j] : 0, brkOn: cnt[j] ? bOn[j] / cnt[j] : 0, wetShare: cnt[j] / samples, crestMax: crestMax[j], open: cnt[j] ? open1[j] / cnt[j] : 0, foam: cnt[j] ? f1[j] / cnt[j] : 0, white: cnt[j] ? fOn[j] / cnt[j] : 0 });
  }
  return { rows, jw, zWater: (jw + 0.5) * DX - DEPTH / 2, counters: { ...W.counters }, series, cols, bed: sim.bed };
}

if (process.argv[1] && process.argv[1].endsWith('strip.mjs')) {
  const variant = process.argv[2] || 'asis';
  const x = Number(process.argv[3] || 300);
  const t0 = performance.now();
  const r = runStrip({ x });
  console.log(variant, 'x', x, 'waterline z', r.zWater.toFixed(1), 'ms', Math.round(performance.now() - t0));
  for (const row of r.rows.filter((_, k) => k % 6 === 0)) console.log(`${row.z.toFixed(0).padStart(5)} ${row.fromWater.toFixed(0).padStart(5)} h0 ${row.h0.toFixed(2)} Hs ${row.hs.toFixed(2)} ratio ${row.ratio.toFixed(3)} brk ${row.brk.toFixed(3)} on ${row.brkOn.toFixed(2)} crest ${row.crestMax.toFixed(2)}`);
}
