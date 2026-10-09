// A river on the solver (round three; the manual, WATER, the river): `water.surface0`, `water.inflow`,
// `water.outflow` as the solver's RIVER texture (solver.ts, the head: the river), and the check that reads its
// discharges back.
//
//   surface0   a heights raster (pipeline/island_heights.py: uint16 over min_m..max_m, its json beside the bin)
//              with its samples on the border of `rect` (default the domain), column i along x, row j along z,
//              read at each cell's centre between its four samples. A cell whose surface stands WET_MIN or more
//              over its bed is wet at that surface; any other is dry (its still surface is its bed), so a bank's
//              few millimetres of difference between the raster's bed and the slab's do not lay films.
//   inflow     the discharge Q shared among the wet cells of its side inside `span` or `threads` by conveyance,
//              q_k = Q h_k^(5/3) / sum(h^(5/3) dx), h the still depth under surface0: the deep thread takes the
//              most, as a river's does.
//   outflow    the rating c over its side's wet cells inside `span`: calibrated, c = Q / sum(h^(5/3) dx), so that
//              surface0's own depths pass Q (the inflow's unless `discharge`; the stage held where the survey
//              saw it), or normal depth, c = sqrt(slope) / n.
// What a river measures from (the gate, the envelope, the foam's surf, the picture's still depth) is the still
// surface, not `level`.
import type { WaterSpec } from '../types';
import type { RiverSide, Solver } from './solver';

/** Metres: the least depth over the bed at which surface0 makes a cell wet. */
export const WET_MIN = 0.02;

export interface RiverInfo {
  /** The cells of the inflow's side that take its discharge, and the discharge, m3/s. */
  inflowCells: number[];
  inflow: number;
  /** The cells of the outflow's side that let water out, and its rating c (q = c h^(5/3), m2/s). */
  outflowCells: number[];
  rating: number;
  /** The cells wet at the first state. */
  wet: number;
}

export interface RiverStats {
  /** Seconds of the river's time. */
  time: number;
  /** m3/s in through the inflow side and out through the outflow side, from the faces as they stand. */
  inflow: number;
  outflow: number;
  /** m3 of water in the domain. */
  volume: number;
  /** Cell speeds where the water is 10 cm deep or more (m/s): median, 90th percentile, most; and the median and
   *  90th percentile in the thread (still depth 1 m or more). */
  speed: { p50: number; p90: number; max: number; threadP50: number; threadP90: number };
  /** Water now over ground surface0 has dry: cells 2 cm deep or more (m2) and the deepest of them (m). */
  spill: { area: number; deepest: number };
  /** Where surface0 is wet: the mean of eta less the still surface, its 90th percentile of |eta - still|, and the
   *  cells gone dry (m2). */
  stage: { mean: number; p90: number; dried: number };
  nonFinite: number;
  /** With the foam field (foam.ts: foam, wet, ox, oz): where the water moves 0.3 m/s or more, the share of cells whose
   *  offset (where the water came from) points upstream, against the flow (cos under -0.5), the median offset (m),
   *  and the share of wet cells under foam of 0.3 or more. */
  carried?: { upstream: number; offset: number; foamed: number };
  /** With `map`: a value a cell, row-major, in cm: eta less the still surface where surface0 is wet (2000 where it
   *  has gone dry), 1000 + the depth where water lies on ground surface0 has dry, -9999 dry and dry. */
  map?: number[];
}

const sideCells = (side: RiverSide, nx: number, ny: number): { k: number[]; along: (n: number) => number } => {
  const k: number[] = [];
  if (side === '+x' || side === '-x') {
    const i = side === '+x' ? nx - 1 : 0;
    for (let j = 0; j < ny; j++) k.push(j * nx + i);
    return { k, along: (n) => Math.floor(n / nx) };
  }
  const j = side === '+z' ? ny - 1 : 0;
  for (let i = 0; i < nx; i++) k.push(j * nx + i);
  return { k, along: (n) => n % nx };
};

/** Fetch `water.surface0`, lay the river's data in the solver (setRiver; the caller resets it). */
export async function loadRiver(spec: WaterSpec, solver: Solver, bed: Float32Array, origin: [number, number], dx: number): Promise<RiverInfo> {
  const s0 = spec.surface0;
  if (!s0) throw new Error('water: a river needs surface0');
  const { nx, ny } = solver;
  const metaUrl = new URL(s0.url, location.href);
  const meta = (await (await fetch(metaUrl)).json()) as { width: number; height: number; min_m: number; max_m: number; bin: string };
  const res = await fetch(new URL(meta.bin, metaUrl));
  if (!res.ok) throw new Error(`water: surface0 ${res.status}`);
  const raw = new Uint16Array(await res.arrayBuffer());
  const W = meta.width;
  const Hh = meta.height;
  if (raw.length !== W * Hh) throw new Error(`water: surface0 has ${raw.length} samples for ${W} x ${Hh}`);
  const rect = s0.rect ?? spec.domain;
  if (!rect) throw new Error('water: surface0 wants a rect (or water.domain)');
  const span = meta.max_m - meta.min_m;
  const at = (i: number, j: number): number => meta.min_m + (raw[j * W + i] / 65535) * span;
  const rest = new Float32Array(nx * ny);
  let wet = 0;
  for (let j = 0; j < ny; j++) {
    const z = origin[1] + (j + 0.5) * dx;
    const v = Math.min(Hh - 1, Math.max(0, ((z - rect[1]) / (rect[3] - rect[1])) * (Hh - 1)));
    const j0 = Math.min(Hh - 2, Math.floor(v));
    const fv = v - j0;
    for (let i = 0; i < nx; i++) {
      const x = origin[0] + (i + 0.5) * dx;
      const u = Math.min(W - 1, Math.max(0, ((x - rect[0]) / (rect[2] - rect[0])) * (W - 1)));
      const i0 = Math.min(W - 2, Math.floor(u));
      const fu = u - i0;
      const s = (at(i0, j0) * (1 - fu) + at(i0 + 1, j0) * fu) * (1 - fv) + (at(i0, j0 + 1) * (1 - fu) + at(i0 + 1, j0 + 1) * fu) * fv;
      const k = j * nx + i;
      if (s - bed[k] >= WET_MIN) {
        rest[k] = s;
        wet++;
      } else rest[k] = bed[k];
    }
  }
  /** The wet cells of a side inside its spans, with their still depths' conveyance h^(5/3). */
  const gather = (side: RiverSide, spans: [number, number][] | null): { k: number[]; w: number[]; sum: number } => {
    const { k: all, along } = sideCells(side, nx, ny);
    const o = side === '+x' || side === '-x' ? origin[1] : origin[0];
    const k: number[] = [];
    const w: number[] = [];
    let sum = 0;
    for (const n of all) {
      const c = o + (along(n) + 0.5) * dx;
      if (spans && !spans.some(([a, b]) => c >= Math.min(a, b) && c <= Math.max(a, b))) continue;
      const h = rest[n] - bed[n];
      if (!(h >= WET_MIN)) continue;
      const cw = h ** (5 / 3);
      k.push(n);
      w.push(cw);
      sum += cw * dx;
    }
    return { k, w, sum };
  };
  const inflow = new Float32Array(nx * ny);
  const rating = new Float32Array(nx * ny);
  let inCells: number[] = [];
  const Q = spec.inflow?.discharge ?? 0;
  if (spec.inflow) {
    const g = gather(spec.inflow.edge, spec.inflow.threads ?? (spec.inflow.span ? [spec.inflow.span] : null));
    if (!(g.sum > 0)) throw new Error(`water: the inflow's side ${spec.inflow.edge} has no wet cell under surface0`);
    g.k.forEach((n, m) => (inflow[n] = (Q * g.w[m]) / g.sum));
    inCells = g.k;
  }
  let outCells: number[] = [];
  let c = 0;
  if (spec.outflow) {
    const g = gather(spec.outflow.edge, spec.outflow.span ? [spec.outflow.span] : null);
    const Qout = spec.outflow.discharge ?? (spec.inflow ? Q : undefined);
    if (Qout !== undefined) {
      if (!(g.sum > 0)) throw new Error(`water: the outflow's side ${spec.outflow.edge} has no wet cell under surface0`);
      c = Qout / g.sum;
    } else {
      if (!(spec.outflow.slope && spec.outflow.slope > 0)) throw new Error('water: an outflow with no discharge wants a slope');
      c = Math.sqrt(spec.outflow.slope) / (spec.manning ?? 0.025);
    }
    // (every wet cell of the span lets water out, and any that wets later inside it does too)
    const { k: all, along } = sideCells(spec.outflow.edge, nx, ny);
    const o = spec.outflow.edge === '+x' || spec.outflow.edge === '-x' ? origin[1] : origin[0];
    const sp = spec.outflow.span;
    for (const n of all) {
      const at = o + (along(n) + 0.5) * dx;
      if (!sp || (at >= Math.min(sp[0], sp[1]) && at <= Math.max(sp[0], sp[1]))) {
        rating[n] = c;
        outCells.push(n);
      }
    }
  }
  solver.setRiver(rest, inflow, rating, firstFlow(rest, bed, nx, ny, dx, spec.manning ?? 0.025));
  return { inflowCells: inCells, inflow: Q, outflowCells: outCells, rating: c, wet };
}

/** Metres: the first flow's surface is smoothed over wet cells this far round each (the survey's surface is
 *  quantised to a quarter of a millimetre, a sixth of a metre's fall). */
const FLOW_SMOOTH = 4;

/**
 * The river's first flow, so that it runs from its first frame rather than starting from rest: at each wet cell
 * Manning's velocity down the still surface's slope (smoothed), |u| = h^(2/3) |S|^(1/2) / n along -grad eta; each
 * face takes the mean of its two cells' (both wet) and its discharge over the donor's depth, as the scheme's bore
 * does. Not the scheme's own steady state (that comes over the first minute: the stage settles by centimetres),
 * but the current is there at once.
 */
function firstFlow(rest: Float32Array, bed: Float32Array, nx: number, ny: number, dx: number, n: number): Float32Array {
  const N = nx * ny;
  const wet = new Uint8Array(N);
  for (let k = 0; k < N; k++) wet[k] = rest[k] - bed[k] >= WET_MIN ? 1 : 0;
  // a box mean over wet cells (two passes: along x, then z)
  const r = Math.max(1, Math.round(FLOW_SMOOTH / dx));
  const tmp = new Float64Array(N);
  const tw = new Float64Array(N);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      let s = 0;
      let w = 0;
      for (let a = Math.max(0, i - r); a <= Math.min(nx - 1, i + r); a++) {
        const k = j * nx + a;
        if (wet[k]) {
          s += rest[k];
          w++;
        }
      }
      tmp[j * nx + i] = s;
      tw[j * nx + i] = w;
    }
  }
  const sm = new Float64Array(N);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      let s = 0;
      let w = 0;
      for (let b = Math.max(0, j - r); b <= Math.min(ny - 1, j + r); b++) {
        s += tmp[b * nx + i];
        w += tw[b * nx + i];
      }
      sm[j * nx + i] = w > 0 ? s / w : rest[j * nx + i];
    }
  }
  // each wet cell's Manning velocity down the smoothed slope
  const cu = new Float64Array(N);
  const cv = new Float64Array(N);
  const at = (i: number, j: number): number => j * nx + i;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = at(i, j);
      if (!wet[k]) continue;
      const iw = i > 0 && wet[at(i - 1, j)] ? i - 1 : i;
      const ie = i < nx - 1 && wet[at(i + 1, j)] ? i + 1 : i;
      const jn = j > 0 && wet[at(i, j - 1)] ? j - 1 : j;
      const js = j < ny - 1 && wet[at(i, j + 1)] ? j + 1 : j;
      const sx = ie > iw ? (sm[at(ie, j)] - sm[at(iw, j)]) / ((ie - iw) * dx) : 0;
      const sz = js > jn ? (sm[at(i, js)] - sm[at(i, jn)]) / ((js - jn) * dx) : 0;
      const g = Math.hypot(sx, sz);
      if (!(g > 1e-7)) continue;
      const h = rest[k] - bed[k];
      const speed = Math.min(3, (h ** (2 / 3) * Math.sqrt(g)) / n);
      cu[k] = (-sx / g) * speed;
      cv[k] = (-sz / g) * speed;
    }
  }
  const out = new Float32Array(4 * N);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = at(i, j);
      if (!wet[k]) continue;
      if (i < nx - 1 && wet[at(i + 1, j)]) {
        const u = 0.5 * (cu[k] + cu[at(i + 1, j)]);
        out[4 * k] = u;
        out[4 * k + 2] = u * (u > 0 ? rest[k] - bed[k] : rest[at(i + 1, j)] - bed[at(i + 1, j)]);
      }
      if (j < ny - 1 && wet[at(i, j + 1)]) {
        const v = 0.5 * (cv[k] + cv[at(i, j + 1)]);
        out[4 * k + 1] = v;
        out[4 * k + 3] = v * (v > 0 ? rest[k] - bed[k] : rest[at(i, j + 1)] - bed[at(i, j + 1)]);
      }
    }
  }
  return out;
}

/** The river as it stands (checks.river): its discharges from the faces, its volume, speeds, spill and stage. */
export function riverStats(solver: Solver, info: RiverInfo, r: { H: Float32Array; V: Float32Array }, withMap = false, foam: Float32Array | null = null): RiverStats {
  const { nx, ny, dx, dt, bed } = solver;
  const rest = solver.rest!;
  const ucap = (0.2 * dx) / dt;
  const sideOf = solver.river!;
  const outQ = (h: number): number => (h > 1e-4 ? Math.min(info.rating * Math.max(h, 0) ** (5 / 3), h * ucap) : 0);
  const depth = (n: number): number => r.H[4 * n] - bed[n];
  let inflow = 0;
  for (const n of info.inflowCells) {
    if (sideOf.inflow === '+x') inflow -= r.V[4 * n + 2] * dx;
    else if (sideOf.inflow === '+z') inflow -= r.V[4 * n + 3] * dx;
  }
  // (an unstored side's inflow is its fixed discharge exactly)
  if (sideOf.inflow === '-x' || sideOf.inflow === '-z') inflow = info.inflow;
  let outflow = 0;
  for (const n of info.outflowCells) {
    if (sideOf.outflow === '+x') outflow += r.V[4 * n + 2] * dx;
    else if (sideOf.outflow === '+z') outflow += r.V[4 * n + 3] * dx;
    else outflow += outQ(depth(n)) * dx;
  }
  let volume = 0;
  let nonFinite = 0;
  const speeds: number[] = [];
  const thread: number[] = [];
  let spillA = 0;
  let deepest = 0;
  let offSum = 0;
  let offN = 0;
  let dried = 0;
  const offs: number[] = [];
  let moving = 0;
  let upstream = 0;
  let foamed = 0;
  let wetCells = 0;
  const lengths: number[] = [];
  const map = withMap ? new Array<number>(nx * ny).fill(-9999) : null;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      const eta = r.H[4 * n];
      if (!Number.isFinite(eta) || !Number.isFinite(r.V[4 * n]) || !Number.isFinite(r.V[4 * n + 1])) {
        nonFinite++;
        continue;
      }
      const h = eta - bed[n];
      volume += Math.max(h, 0) * dx * dx;
      const still = rest[n] - bed[n];
      if (h >= 0.1) {
        const uw = i > 0 ? r.V[4 * (n - 1)] : 0;
        const vn = j > 0 ? r.V[4 * (n - nx) + 1] : 0;
        const s = Math.hypot(0.5 * (uw + r.V[4 * n]), 0.5 * (vn + r.V[4 * n + 1]));
        speeds.push(s);
        if (still >= 1) thread.push(s);
        if (foam) {
          wetCells++;
          if (foam[4 * n] >= 0.3) foamed++;
          if (s >= 0.3) {
            const cu = 0.5 * (uw + r.V[4 * n]);
            const cv = 0.5 * (vn + r.V[4 * n + 1]);
            const ox = foam[4 * n + 2];
            const oz = foam[4 * n + 3];
            const len = Math.hypot(ox, oz);
            moving++;
            lengths.push(len);
            if (len > 1e-6 && (ox * cu + oz * cv) / (len * s) < -0.5) upstream++;
          }
        }
      }
      if (still < 0.02) {
        if (h >= 0.02) {
          spillA += dx * dx;
          deepest = Math.max(deepest, h);
          if (map) map[n] = 1000 + Math.round(h * 100);
        }
      } else {
        const off = eta - rest[n];
        offSum += off;
        offN++;
        offs.push(Math.abs(off));
        if (h < 0.005) dried += dx * dx;
        if (map) map[n] = h < 0.005 ? 2000 : Math.round(off * 100);
      }
    }
  }
  const pct = (a: number[], p: number): number => {
    if (!a.length) return NaN;
    a.sort((x, y) => x - y);
    return a[Math.min(a.length - 1, Math.floor(p * a.length))];
  };
  const r3 = (x: number): number => Math.round(x * 1000) / 1000;
  return {
    time: r3(solver.time),
    inflow: r3(inflow),
    outflow: r3(outflow),
    volume: Math.round(volume),
    speed: { p50: r3(pct(speeds, 0.5)), p90: r3(pct(speeds, 0.9)), max: r3(pct(speeds, 1)), threadP50: r3(pct(thread, 0.5)), threadP90: r3(pct(thread, 0.9)) },
    spill: { area: Math.round(spillA), deepest: r3(deepest) },
    stage: { mean: r3(offN ? offSum / offN : NaN), p90: r3(pct(offs, 0.9)), dried: Math.round(dried) },
    nonFinite,
    ...(foam ? { carried: { upstream: r3(moving ? upstream / moving : NaN), offset: r3(pct(lengths, 0.5)), foamed: r3(wetCells ? foamed / wetCells : NaN) } } : {}),
    ...(map ? { map } : {}),
  };
}
