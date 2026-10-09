// The crack network over the grown slab (the 700 m cut "grow": M/GROW-SPEC.md), grown for real over the whole lake
// with nothing tiled, so nothing in it can repeat. No three here: the bake (pipeline/island_abisko_net.mjs) runs it
// in node, a worker runs it as the fallback (fields-worker.ts), and ice.ts reads what it makes.
//
//   the inset    the 66 m cut's own network (ground-tex.ts crackNet's growth, the same draws), moved to where the
//                inset lies on the slab: every segment inside it as today's
//   on past it   each of the inset's runs that stopped only because it left the 66 m slab grows on outward, from
//                where it stood and with its bend, on draws of its own; its line is today's line with the new part
//                laid on at that end (simplified apart, so the inset's vertices are today's)
//   the rest     the long cracks, the cracks between them, the lesser ones, the stars and the hairlines, at the
//                inset's density over the lake outside it, seeded only on the lake; every run stops at the shore
//   the index    a sparse one (CSR) over 0.5 m cells: for each cell the planes that pass within 0.25 m of it, as
//                crackNet's (the crushed centres first, the deepest twelve where more pass), in one float array
//   coverage     the far look: over 1408 x 1408 texels, the metres of crack trace a square metre (R) and the
//                sheets' milk beside them (G), with a mip chain, so a crack's whiteness reaches down to the pixel
import {
  ICE_M, SEG, centresOf, depthOf, famPlanes, grower, keepRuns, laySheets, layNet, lineDepth, planeCells, rng,
  runPoints, simplify, NET_MAXL, NET_TOL, type FamPlane, type NetRun, type NetSeg,
} from './ground-tex';

/** The grown slab and where the 66 m cut lies on it (grow.json: size_m, inset). */
export interface GrowSpec {
  size: number;
  inset: { x: number; z: number; size: number };
  seed: number;
}
export const growSpecOf = (doc: { size_m: number; inset?: { x: number; z: number; size: number } }): GrowSpec | null =>
  doc.inset ? { size: doc.size_m, inset: { x: doc.inset.x, z: doc.inset.z, size: doc.inset.size }, seed: 311 } : null;
/** the contract's (GROW-SPEC.md): the grown slab, its inset at (217, -317), side 66 */
export const GROW: GrowSpec = { size: 700, inset: { x: 217, z: -317, size: 66 }, seed: 311 };

/** where the lake is: the signed distance to the shore at a slab point, metres, land positive */
export type ShoreFn = (x: number, z: number) => number;

/**
 * The lake's mask from grow-lake.bin (GROW-SPEC: N x N at 1 m from -size/2, samples on the borders; first block
 * int16le shore distance in decimetres, land positive), bilinear. The one place the network learns where the shore is.
 */
export function shoreFromLake(bytes: Uint8Array, N = 701, size = 700): ShoreFn {
  const sd = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + N * N * 2));
  const cell = size / (N - 1);
  return (x, z) => {
    const fx = Math.min(N - 1.001, Math.max(0, (x + size / 2) / cell));
    const fz = Math.min(N - 1.001, Math.max(0, (z + size / 2) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const o = j * N + i;
    return ((sd[o] * (1 - tx) + sd[o + 1] * tx) * (1 - tz) + (sd[o + N] * (1 - tx) + sd[o + N + 1] * tx) * tz) / 10;
  };
}
/** with no lake raster at all: lake everywhere (the lab's ?net=grow on the 66 m cut, where only the inset shows) */
export const allLake: ShoreFn = () => -100;

export interface GrownNet {
  spec: GrowSpec;
  /** SEG floats a segment, as CrackNet's (slab metres); a view of tex */
  seg: Float32Array;
  count: number;
  /** 4 floats each (x, z, radius, size); in the index as ids count + j, in tex at those ids' slots */
  centres: Float32Array;
  nCentres: number;
  /** the segments, the centres and the index in one RGBA32F texture's data, TEX_W texels a row (ice.ts reads it
   *  with textureLoad, one binding): rows 0 .. segRows - 1 the segments and centres, SEG floats each (seg and
   *  centres are views of it); then the index, a true CSR over G x G cells of `cell` metres from -size / 2,
   *  row-major along x: G * G + 1 offsets (cell c's ids are [o[c], o[c + 1]) of the floats that follow them,
   *  counted from the index's first float, csrBase), then the ids, up to K a cell. Every value an exact integer. */
  tex: Float32Array;
  segRows: number;
  csrBase: number;
  csrFloats: number;
  G: number;
  cell: number;
  K: number;
  margin: number;
  overflow: number;
  /** coverage, n x n RG8 from -size / 2 (texel centres at (i + 0.5) * size / n): R the metres of trace a square
   *  metre over COV_R, G the sheets' milk (the mean of ice.ts's far lift); the mips are made where it is used */
  cov: Uint8Array;
  covN: number;
  /** the coverage's mips below it (coverageMips, made in the worker) */
  covMips: { data: Uint8Array; width: number; height: number }[];
  /** what the growth made, for the checks */
  stats: Record<string, number>;
}
export const COV_N = 1408;
/** texels a row of the network's texture (RGBA32F): 1024 segments a row */
export const TEX_W = 2048;
/** R's full scale: metres of crack trace a square metre */
export const COV_R = 8;
/** the far lift's integral across a crack, per unit weight (ice.ts: w * 0.42 * exp(-d / 0.16), both sides) */
const LIFT_ACROSS = 0.42 * 2 * 0.16;

/**
 * Grow the network over the slab. shore: the lake's mask (shoreFromLake; allLake when there is none).
 * Pure and seeded: the same spec and mask give the same bytes (the bake and the worker agree).
 */
export function grownNetLive(spec: GrowSpec, shore: ShoreFn): GrownNet {
  const t0 = performance.now();
  const { size, seed } = spec;
  const IS = spec.inset.size;
  const ix = spec.inset.x;
  const iz = spec.inset.z;
  const half = size / 2;
  // ---- the inset: the 66 m cut's own growth, the same draws (ground-tex.ts crackNetLive) ----
  const gi = grower(rng(seed), IS / 2 + 1.5);
  layNet(gi, IS);
  const keptI = keepRuns(gi.runs, rng(seed + 101));
  const famsI = famPlanes(gi.runs, gi.segs, rng(seed + 202));
  const cenI = centresOf(gi.junctions, keptI, gi.runs, rng(seed + 404), IS / 2 - 0.3);
  const nRunsI = gi.runs.length;
  const nJunI = gi.junctions.length;

  // ---- the slab's grower: the inset's laid first, as it is, then everything else ends on it ----
  const inInset = (x: number, z: number, pad: number): boolean => Math.abs(x - ix) <= IS / 2 + pad && Math.abs(z - iz) <= IS / 2 + pad;
  const onLand = (x: number, z: number): boolean => shore(x, z) > 0.3;
  const g = grower(rng(seed + 5000), half + 1.5, onLand);
  g.adopt(gi, ix, iz);
  const t1 = performance.now();

  // ---- on past the inset's edge: each kept run that stopped there, from where it stood, on its own draws ----
  const contOf = new Map<number, number>(); // inset run -> its continuation
  for (let c = 0; c < nRunsI; c++) {
    const r = g.runs[c];
    if (!r.tip || !keptI[c] || r.end <= r.first) continue;
    if (onLand(r.tip.x, r.tip.z)) continue;
    g.rand = rng((seed * 7919 + c * 104729 + 17) >>> 0);
    const tip = r.tip;
    const at = g.runs.length;
    g.grow(tip.x, tip.z, tip.ang, tip.maxLen, tip.w, tip.wander, g.segs.length, r.cls, c, r.fam, r.dir, tip);
    if (g.runs[at].end > g.runs[at].first) contOf.set(c, at);
  }
  const nCont = g.runs.length;
  const outerFrom = gi.segs.length;
  const t2 = performance.now();

  // ---- the rest of the lake: crackNet's layout at its density, seeded only on the lake outside the inset ----
  g.rand = rng(seed + 9001);
  const rand = g.rand;
  const free = (x: number, z: number): boolean => !inInset(x, z, 1.5) && shore(x, z) < -0.5;
  // (the share of the slab those seeds may fall on, so each kind keeps its density a square metre)
  let share = 0;
  for (let j = 0; j < 350; j++) for (let i = 0; i < 350; i++) if (free(-half + (i + 0.5) * 2, -half + (j + 0.5) * 2)) share++;
  share /= 350 * 350;
  const many = (k: number): number => Math.round(((k * size * size) / 3600) * share);
  const tries = (k: number): number => Math.round((k * size * size) / 3600);
  const { segs, runs, junctions } = g;
  let seeds = 0;
  for (let k = 0; k < tries(17); k++) {
    const x = (rand() - 0.5) * size;
    const z = (rand() - 0.5) * size;
    const ang = rand() * Math.PI;
    const w = 0.72 + rand() * 0.28;
    if (!free(x, z)) continue;
    seeds++;
    const own = segs.length;
    const fam = runs.length;
    g.grow(x, z, ang, 200, w, 0.085, own, 0, -1);
    g.grow(x, z, ang + Math.PI, 200, w, 0.085, own, 0, -1, fam, -1);
  }
  const branch = (count: number, w0: number, w1: number, l0: number, l1: number, wander: number, cls: number) => {
    for (let k = 0; k < count; k++) {
      // (a parent among the cracks outside the inset: the inset has its own)
      const s = segs[outerFrom + Math.floor(rand() * (segs.length - outerFrom))];
      const f = rand();
      const x = s.ax + (s.bx - s.ax) * f;
      const z = s.az + (s.bz - s.az) * f;
      const side = rand() < 0.5 ? 1 : -1;
      const ang = Math.atan2(s.bz - s.az, s.bx - s.ax) + side * (Math.PI / 2 + (rand() - 0.5) * 1.0);
      const l = l0 + rand() * (l1 - l0);
      const w = w0 + rand() * (w1 - w0);
      if (inInset(x, z, 0)) continue;
      const own = segs.length;
      g.grow(x + Math.cos(ang) * 0.02, z + Math.sin(ang) * 0.02, ang, l, w, wander, own, cls, s.c);
      junctions.push([x, z, runs.length - 1, s.c]);
    }
  };
  branch(many(60), 0.42, 0.7, 4, 22, 0.11, 1);
  branch(many(110), 0.16, 0.4, 1.2, 9, 0.15, 2);
  for (let k = 0; k < tries(7); k++) {
    const x = (rand() - 0.5) * size;
    const z = (rand() - 0.5) * size;
    const rays = 5 + Math.floor(rand() * 4);
    const a0 = rand() * Math.PI * 2;
    if (!free(x, z)) continue;
    const own = segs.length;
    junctions.push([x, z, -1, -1]);
    for (let r = 0; r < rays; r++) {
      g.grow(x, z, a0 + ((r + (rand() - 0.5) * 0.6) / rays) * Math.PI * 2, 0.9 + rand() * 3.2, 0.55 + rand() * 0.4, 0.09, own, 3, -1);
    }
  }
  branch(many(120), 0.06, 0.2, 0.6, 4, 0.14, 4);
  const rawSegs = segs.length;
  // (how far the cracks from outside run into the 66 m square before they meet one of its own)
  let intrudeM = 0;
  for (let k = outerFrom; k < rawSegs; k++) {
    const s = segs[k];
    if (inInset(s.ax, s.az, 0) || inInset(s.bx, s.bz, 0)) intrudeM += Math.hypot(s.bx - s.ax, s.bz - s.az);
  }
  const t3 = performance.now();

  // ---- kept: the inset's as today's, every continuation (its line is kept), the rest on draws of their own ----
  const kept = keptI.slice();
  for (let c = nRunsI; c < nCont; c++) kept[c] = true;
  keepRuns(runs, rng(seed + 9101), kept);
  const fams = famPlanes(runs, segs, rng(seed + 9202), new Map<number, FamPlane>(famsI), nCont);

  // ---- the lines: the inset's as today's with its continuations laid on at their ends; then the rest ----
  const out: number[] = [];
  const lines = new Map<number, number[]>();
  for (let c = 0; c < runs.length; c++) {
    const r = runs[c];
    if (!kept[c] || r.end <= r.first || (c >= nRunsI && c < nCont)) continue;
    const l = lines.get(r.fam) ?? [];
    if (r.dir < 0) l.unshift(c);
    else l.push(c);
    lines.set(r.fam, l);
  }
  const len = (xs: number[], zs: number[]): number => {
    let s = 0;
    for (let i = 1; i < xs.length; i++) s += Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    return s;
  };
  for (const [famId, parts] of lines) {
    const fam = fams.get(famId)!;
    const wob = () => rng(seed + 303 + famId);
    const P = runPoints(runs, segs, parts);
    const keep = Array.from(simplify(P.xs, P.zs, NET_TOL, NET_MAXL));
    const depth = lineDepth(P.xs, P.zs, P.ws, fam, wob());
    let { xs, zs, ws } = P;
    // (a continuation at either end: its own simplification and depth, the arc length running on from the line's)
    const first = parts[0];
    const last = parts[parts.length - 1];
    const pre = runs[first].dir < 0 ? contOf.get(first) : undefined;
    const post = runs[last].dir > 0 ? contOf.get(last) : undefined;
    if (pre !== undefined) {
      const C = runPoints(runs, segs, [pre]); // reversed (dir < 0): it ends at the line's first point
      const k = simplify(C.xs, C.zs, NET_TOL, NET_MAXL);
      const d = lineDepth(C.xs, C.zs, C.ws, fam, wob(), -len(C.xs, C.zs));
      const n = C.xs.length - 1;
      xs = C.xs.slice(0, n).concat(xs);
      zs = C.zs.slice(0, n).concat(zs);
      ws = C.ws.slice(0, n).concat(ws);
      keep.unshift(...Array.from(k.subarray(0, n)));
      depth.unshift(...d.slice(0, n));
    }
    if (post !== undefined) {
      const C = runPoints(runs, segs, [post]);
      const k = simplify(C.xs, C.zs, NET_TOL, NET_MAXL);
      const d = lineDepth(C.xs, C.zs, C.ws, fam, wob(), len(P.xs, P.zs));
      xs = xs.concat(C.xs.slice(1));
      zs = zs.concat(C.zs.slice(1));
      ws = ws.concat(C.ws.slice(1));
      keep.push(...Array.from(k.subarray(1)));
      depth.push(...d.slice(1));
    }
    laySheets(xs, zs, keep, depth, ws, fam.k, out);
  }
  const segAll = Float32Array.from(out);
  const count = segAll.length / SEG;
  const t4 = performance.now();

  // ---- the crushed centres: the inset's as today's, then the rest's on draws of their own (none inside the inset,
  // none on land) ----
  const cen: number[] = [];
  for (let j = 0; j < cenI.length; j += 4) cen.push(cenI[j] + ix, cenI[j + 1] + iz, cenI[j + 2], cenI[j + 3]);
  cen.push(...centresOf(junctions.slice(nJunI), kept, runs, rng(seed + 9404), half - 0.3, (x, z) => inInset(x, z, 0) || onLand(x, z)));
  const cenAll = Float32Array.from(cen);
  const nCentres = cenAll.length / 4;
  const seg = segAll;
  const centres = cenAll;

  // ---- the index, sparse: crackNet's lists (centres first, last laid first; more than K planes: the deepest) ----
  const cell = 0.5;
  const G = Math.ceil(size / cell);
  const K = 12;
  const margin = 0.25;
  const nC = G * G;
  // (one pass over the planes gathers (cell, id) pairs; a counting sort by cell keeps each cell's ids in order)
  let pc = new Uint32Array(1 << 22);
  let pi = new Uint32Array(1 << 22);
  let np = 0;
  const pair = (c: number, id: number): void => {
    if (np === pc.length) {
      const c2 = new Uint32Array(pc.length * 2);
      c2.set(pc);
      pc = c2;
      const i2 = new Uint32Array(pi.length * 2);
      i2.set(pi);
      pi = i2;
    }
    pc[np] = c;
    pi[np++] = id;
  };
  for (let i = 0; i < count; i++) planeCells(seg, i, half, cell, G, margin, (c) => pair(c, i));
  const nSegPairs = np;
  for (let j = 0; j < nCentres; j++) {
    const x = centres[j * 4];
    const z = centres[j * 4 + 1];
    const reach = centres[j * 4 + 2] * 2.6 + margin;
    for (let jj = Math.max(0, Math.floor((z - reach + half) / cell)); jj <= Math.min(G - 1, Math.floor((z + reach + half) / cell)); jj++) {
      for (let ii = Math.max(0, Math.floor((x - reach + half) / cell)); ii <= Math.min(G - 1, Math.floor((x + reach + half) / cell)); ii++) pair(jj * G + ii, count + j);
    }
  }
  const segN = new Uint32Array(nC + 1);
  const cenN = new Uint32Array(nC + 1);
  for (let q = 0; q < np; q++) (q < nSegPairs ? segN : cenN)[pc[q] + 1]++;
  for (let c = 0; c < nC; c++) {
    segN[c + 1] += segN[c];
    cenN[c + 1] += cenN[c];
  }
  const segL = new Uint32Array(segN[nC]);
  const cenL = new Uint32Array(cenN[nC]);
  const sf = segN.slice(0, nC);
  const cf = cenN.slice(0, nC);
  for (let q = 0; q < np; q++) {
    if (q < nSegPairs) segL[sf[pc[q]]++] = pi[q];
    else cenL[cf[pc[q]]++] = pi[q];
  }
  // (the offsets, then each cell's ids: its centres first, the last laid first; more than K planes: the deepest)
  let total = 0;
  for (let c = 0; c < nC; c++) total += Math.min(K, segN[c + 1] - segN[c] + cenN[c + 1] - cenN[c]);
  const segRows = Math.ceil(((count + nCentres) * SEG) / (TEX_W * 4));
  const csrBase = segRows * TEX_W * 4;
  const csrFloats = nC + 1 + total;
  const tex = new Float32Array(Math.ceil((csrBase + csrFloats) / (TEX_W * 4)) * TEX_W * 4);
  tex.set(seg);
  // (each centre in the slot of its id, count + j: (x, z, radius, size), then nothing)
  for (let j = 0; j < nCentres; j++) tex.set(centres.subarray(j * 4, j * 4 + 4), (count + j) * SEG);
  const csr = tex.subarray(csrBase, csrBase + csrFloats);
  let at = nC + 1;
  let overflow = 0;
  const deepest = (i: number): number => Math.max(depthOf(seg[i * SEG + 5]), depthOf(seg[i * SEG + 6]));
  for (let c = 0; c < nC; c++) {
    const s0 = segN[c], s1 = segN[c + 1], c0 = cenN[c], c1 = cenN[c + 1];
    csr[c] = at;
    let room = K;
    for (let q = c1 - 1; q >= c0 && room > 0; q--, room--) csr[at++] = cenL[q];
    if (s1 - s0 > K) {
      overflow++;
      const l = Array.from(segL.subarray(s0, s1)).sort((p, q) => deepest(q) - deepest(p));
      for (let q = 0; q < l.length && room > 0; q++, room--) csr[at++] = l[q];
    } else {
      for (let q = s0; q < s1 && room > 0; q++, room--) csr[at++] = segL[q];
    }
  }
  csr[nC] = at;
  const t5 = performance.now();

  // ---- coverage: the trace's metres and the sheets' milk, a texel each, from points every 5 cm along each trace ----
  const n = COV_N;
  const texel = size / n;
  const Rm = new Float32Array(n * n);
  const Gm = new Float32Array(n * n);
  for (let i = 0; i < count; i++) {
    const o = i * SEG;
    const ax = seg[o], az = seg[o + 1], bx = seg[o + 2], bz = seg[o + 3];
    const wa = (seg[o + 7] % 1024) / 1023;
    const wb = Math.floor(seg[o + 7] / 1024) / 1023;
    const L = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(L / 0.05));
    const dl = L / steps;
    for (let q = 0; q < steps; q++) {
      const t = (q + 0.5) / steps;
      const x = Math.floor((ax + (bx - ax) * t + half) / texel);
      const z = Math.floor((az + (bz - az) * t + half) / texel);
      if (x < 0 || z < 0 || x >= n || z >= n) continue;
      Rm[z * n + x] += dl;
      Gm[z * n + x] += dl * (wa + (wb - wa) * t);
    }
  }
  const cov = new Uint8Array(n * n * 2);
  const area = texel * texel;
  for (let o = 0; o < n * n; o++) {
    cov[o * 2] = Math.round(Math.min(1, Rm[o] / area / COV_R) * 255);
    cov[o * 2 + 1] = Math.round(Math.min(1, (Gm[o] * LIFT_ACROSS) / area) * 255);
  }
  const t6 = performance.now();
  let crackLen = 0;
  for (let i = 0; i < count; i++) crackLen += Math.hypot(seg[i * SEG + 2] - seg[i * SEG], seg[i * SEG + 3] - seg[i * SEG + 1]);
  const covMips = coverageMips(cov, n).slice(1);
  const t7 = performance.now();
  return {
    spec, seg: tex.subarray(0, count * SEG), count, centres, nCentres,
    tex, segRows, csrBase, csrFloats, G, cell, K, margin, overflow, cov, covN: n, covMips,
    stats: {
      rawSegs, intrudeM, insetSegs: outerFrom, insetRuns: nRunsI, continued: contOf.size, continuedRuns: nCont - nRunsI, longSeeds: seeds, share,
      segments: count, centres: nCentres, crackKm: crackLen / 1000, csrFloats, texMB: tex.byteLength / 1e6, overflow,
      msInset: t1 - t0, msOnPast: t2 - t1, msGrowth: t3 - t2, msLines: t4 - t3, msIndex: t5 - t4, msCoverage: t6 - t5, msMips: t7 - t6, msAll: t7 - t0,
    },
  };
}

/** The coverage's mip chain (each level the box mean of the one above; odd edges fold in), level 0 first. */
export function coverageMips(cov: Uint8Array, n: number): { data: Uint8Array; width: number; height: number }[] {
  const levels = [{ data: cov, width: n, height: n }];
  let src = cov;
  let m = n;
  while (m > 1) {
    const h = Math.max(1, m >> 1);
    const dst = new Uint8Array(h * h * 2);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < h; i++) {
        for (let ch = 0; ch < 2; ch++) {
          let s = 0;
          let k = 0;
          for (let dj = 0; dj < (j === h - 1 ? m - 2 * j : 2); dj++) {
            for (let di = 0; di < (i === h - 1 ? m - 2 * i : 2); di++) {
              s += src[((2 * j + dj) * m + 2 * i + di) * 2 + ch];
              k++;
            }
          }
          dst[(j * h + i) * 2 + ch] = Math.round(s / k);
        }
      }
    }
    levels.push({ data: dst, width: h, height: h });
    src = dst;
    m = h;
  }
  return levels;
}

// ---- the mount: grown in a worker from the seed and the lake's raster (no baked network: it grows in a quarter of a
// second, the same bytes every time; pipeline/island_abisko_net.mjs checks node and worker agree) ----

/** the network's key among the fields handed to useBaked (ground-tex.ts), which ice.ts grownFields asks for */
export const grownKey = (spec: GrowSpec): string => `grownNet(${JSON.stringify(spec)})`;
/** ?net=grow: the grown network over a cut that is not the grown one (the lab: the 66 m cut as its inset) */
const NET_FLAG = typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('net') ?? '');
/** the grown network's spec for a cut: its own (grow.json's inset), or the contract's with ?net=grow; else none */
export const grownSpecFor = (doc: { size_m: number; inset?: { x: number; z: number; size: number } }): GrowSpec | null =>
  growSpecOf(doc) ?? (NET_FLAG === 'grow' ? GROW : null);
/** the lake raster a spec's network grows on (grow.json's lake.bin; the 700 m cut's when the doc has none) */
const lakeOf = (doc: { inset?: unknown; lake?: { bin?: string } }): string => (doc.inset ? doc.lake?.bin : undefined) ?? 'grow-lake.bin';

/**
 * For the mount (terrain.ts begin(): beside startFields, its result added to useBaked's list): the grown network,
 * grown in a worker that starts at once, fetches the lake's raster itself (in parallel with the cut's other files)
 * and grows the network from the seed as soon as the raster arrives; [] when the cut has no grown network, without
 * workers, or if the worker fails (ice.ts then grows it on the main thread, over terrain.shoreAt).
 */
export function loadGrownNet(doc: { size_m: number; inset?: { x: number; z: number; size: number }; lake?: { bin?: string } },
  base = '/_islands/abisko/'): Promise<[string, unknown][]> {
  const spec = grownSpecFor(doc);
  if (!spec || typeof Worker === 'undefined') return Promise.resolve([]);
  performance.mark('abisko:net:start');
  const url = new URL(`${base}${lakeOf(doc)}`, location.href).href;
  return new Promise((done) => {
    let w: Worker;
    try {
      w = new Worker(new URL('./fields-worker.ts', import.meta.url), { type: 'module' });
    } catch {
      done([]);
      return;
    }
    w.onmessage = (e: MessageEvent<[string, unknown[], unknown][]>) => {
      performance.mark('abisko:net');
      w.terminate();
      const net = e.data[0][2] as GrownNet | null;
      if (net && typeof location !== 'undefined' && /[?&]netcheck/.test(location.search)) void netDigest({ ...net, tex: net.tex.slice(), cov: net.cov.slice() }).then((d) => { (globalThis as unknown as { __abiskoNet?: string }).__abiskoNet = d; console.info(`abisko: grown net ${d}`); });
      done(net ? [[grownKey(spec), net]] : []);
    };
    w.onerror = () => {
      w.terminate();
      done([]);
    };
    w.postMessage([['grownNetAt', [spec, url]]]);
  });
}

/** the worker's maker: the spec and the lake raster's bytes (fields-worker.ts; the node check) */
export const grownNetFromLake = (spec: GrowSpec, lake: Uint8Array): GrownNet => grownNetLive(spec, shoreFromLake(lake, Math.round(spec.size) + 1, spec.size));
/** the worker's maker at the mount: the raster fetched in the worker, then grown (null if it cannot be fetched) */
export const grownNetAt = async (spec: GrowSpec, url: string): Promise<GrownNet | null> => {
  const r = await fetch(url);
  if (!r.ok) return null;
  return grownNetFromLake(spec, new Uint8Array(await r.arrayBuffer()));
};

/** sha-256 of what the shader reads (the texture's data and the coverage), for node's check against the page's */
export async function netDigest(net: GrownNet): Promise<string> {
  const h = async (v: ArrayBufferView) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', v as unknown as ArrayBuffer)))
    .map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  return `segments ${net.count} tex ${await h(net.tex)} cov ${await h(net.cov)}`;
}

export type { NetRun, NetSeg };
export { ICE_M };
