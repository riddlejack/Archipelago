// Growing the trees as numbers: the hero pine from its trace (tree-trace.ts), the dead twigs and the fallen
// branch of the scrub, and the parts every tree is grown with (the scrub's pines are tree-scots.ts, its birch
// tree-birch.ts). Tubes are polylines with a radius, tufts are needle shoots with a place and a direction.
// Pure: no three, no DOM, so the trace can be checked against the photograph without a renderer.
import { CROWN, CROWN_PLAN, LAMP, OPEN, LIMBS, NEAR, RIGHT, SKY, project, unproject, type V3 } from './tree-trace';
import { bakedOr, fieldKey } from './ground-tex';

export interface Tube {
  /** x, y, z, radius per ring */
  p: number[];
  /** 0 plated trunk bark, 1 thinner live limb, 2 dead silver wood, 3 live twig, 4 birch */
  kind: number;
  /** the wind's stir at its first and last ring, 0 to 1 */
  sway: [number, number];
  /** sides round */
  radial: number;
  /** lay snow along its back */
  snow?: boolean;
}

export interface Tuft {
  p: V3;
  /** the shoot's axis, unit */
  dir: V3;
  /** the normal it is lit by: out of its plate and up */
  n: V3;
  len: number;
  sway: number;
  /** how openly the headlamp reaches it, 0 to 1 */
  lamp: number;
  /** how open it is to the sky, 0 to 1 */
  sky: number;
  /** snow lying in it, 0 to 1 */
  snow?: number;
}

export interface Grown {
  tubes: Tube[];
  tufts: Tuft[];
}

// ---- small maths ----
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export type Rng = () => number;
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UPV: V3 = [0, 1, 0];
export const at = (p: number[], i: number): V3 => [p[i * 4], p[i * 4 + 1], p[i * 4 + 2]];
/** any unit vector square to d */
export function side(d: V3, r: Rng): V3 {
  const a = r() * Math.PI * 2;
  const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? UPV : [1, 0, 0]));
  const v = cross(d, u);
  return [u[0] * Math.cos(a) + v[0] * Math.sin(a), u[1] * Math.cos(a) + v[1] * Math.sin(a), u[2] * Math.cos(a) + v[2] * Math.sin(a)];
}
/** d turned by `ang` toward a random side */
export function splay(d: V3, ang: number, r: Rng): V3 {
  const s = side(d, r);
  return norm(add(mul(d, Math.cos(ang)), mul(s, Math.sin(ang))));
}

/** A centripetal Catmull-Rom through knots [x, y, z, r], a ring every `step(r)` metres. */
export function sweep(knots: number[][], step: (r: number) => number): number[] {
  const out: number[] = [];
  const n = knots.length;
  const P = (i: number): number[] => {
    if (i < 0) return knots[0].map((v, k) => 2 * v - knots[1][k]);
    if (i >= n) return knots[n - 1].map((v, k) => 2 * v - knots[n - 2][k]);
    return knots[i];
  };
  const dist = (a: number[], b: number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const t0 = 0, t1 = t0 + dist(p0, p1), t2 = t1 + dist(p1, p2), t3 = t2 + dist(p2, p3);
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    const m = Math.max(1, Math.ceil(L / step((p1[3] + p2[3]) / 2)));
    for (let j = 0; j < m + (i === n - 2 ? 1 : 0); j++) {
      const t = t1 + ((t2 - t1) * j) / m;
      for (let k = 0; k < 4; k++) {
        const a1 = ((t1 - t) / (t1 - t0)) * p0[k] + ((t - t0) / (t1 - t0)) * p1[k];
        const a2 = ((t2 - t) / (t2 - t1)) * p1[k] + ((t - t1) / (t2 - t1)) * p2[k];
        const a3 = ((t3 - t) / (t3 - t2)) * p2[k] + ((t - t2) / (t3 - t2)) * p3[k];
        const b1 = ((t2 - t) / (t2 - t0)) * a1 + ((t - t0) / (t2 - t0)) * a2;
        const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3;
        let v = ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2;
        if (k === 3) v = Math.max(v, Math.min(p1[3], p2[3]) * 0.85);
        out.push(v);
      }
    }
  }
  return out;
}

const sides = (r: number) => (r > 0.11 ? 24 : r > 0.07 ? 16 : r > 0.04 ? 10 : r > 0.02 ? 7 : r > 0.009 ? 5 : r > 0.0045 ? 4 : 3);

/** a bent twig from a to b: three knots, the middle pushed by `bow` */
export function twig(a: V3, b: V3, bow: V3, r0: number, r1: number): number[] {
  const m = add(mix(a, b, 0.55), bow);
  return [a[0], a[1], a[2], r0, m[0], m[1], m[2], (r0 + r1) / 2, b[0], b[1], b[2], r1];
}

// ---- the crown's outline as a test ----
const E = CROWN.map((a, i) => [a, CROWN[(i + 1) % CROWN.length]] as const);
/** signed distance in pixels to the crown's outline, inside positive */
function inCrown(px: number, py: number): number {
  let inside = false;
  let d = Infinity;
  for (const [a, b] of E) {
    if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((px - a[0]) * ex + (py - a[1]) * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(px - a[0] - ex * t, py - a[1] - ey * t));
  }
  return inside ? d : -d;
}
/** the share of pads kept where the photograph's crown is open */
const keep = (px: number, py: number) => { let k = 1; for (const [x, y, rx, ry, v] of OPEN) if (((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < 1) k = Math.min(k, v); return k; };
const inSky = (px: number, py: number) => SKY.some(([x, y, rx, ry]) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < 1);

/** Dead wood is crooked: each ring pushed off its line by a wander along the limb (its first ring stays put). */
function crook(p: number[], r: Rng, amp: number) {
  const f = [r() * 6.28, r() * 6.28, r() * 6.28];
  let s = 0;
  for (let i = 1; i < p.length / 4; i++) {
    s += Math.hypot(p[i * 4] - p[i * 4 - 4], p[i * 4 + 1] - p[i * 4 - 3], p[i * 4 + 2] - p[i * 4 - 2]);
    const k = amp * Math.min(1, s * 2.5);
    p[i * 4] += k * (Math.sin(s * 9.1 + f[0]) + 0.5 * Math.sin(s * 23 + f[1]));
    p[i * 4 + 1] += k * (Math.sin(s * 11.3 + f[1]) + 0.5 * Math.sin(s * 27 + f[2]));
    p[i * 4 + 2] += k * (Math.sin(s * 7.7 + f[2]) + 0.5 * Math.sin(s * 19 + f[0]));
  }
}

/** The needle shoots at the end of a twig: one leading, a whorl splayed behind it. */
export function shoots(out: Tuft[], tip: V3, lead: V3, n: V3, size: number, sway: number, r: Rng, whorl = 3) {
  out.push({ p: sub(tip, mul(lead, 0.02)), dir: lead, n, len: size * (0.95 + r() * 0.3), sway, lamp: 1, sky: 1 });
  const k = whorl - 1 + (r() < 0.5 ? 1 : 0);
  for (let i = 0; i < k; i++) {
    const d = splay(lead, 0.6 + r() * 0.55, r);
    if (d[1] < -0.25) d[1] *= -0.4;
    out.push({ p: sub(tip, mul(lead, 0.03 + r() * 0.04)), dir: norm(d), n, len: size * (0.72 + r() * 0.3), sway, lamp: 1, sky: 1 });
  }
}

/** A dead, bare spray: a drooping main twig with side twigs, pale. */
export function deadSpray(tubes: Tube[], from: V3, dir: V3, L: number, sway: number, r: Rng, r0 = 0.008) {
  const k: number[][] = [];
  let p = from;
  let d = dir;
  const n = 6;
  const sidesAt: { p: V3; d: V3; s: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    k.push([p[0], p[1], p[2], r0 * (1 - s * 0.72)]);
    if (i > 0 && i < n) sidesAt.push({ p, d, s });
    d = norm(add(d, [(r() - 0.5) * 0.5, -0.16 + (r() - 0.5) * 0.3, (r() - 0.5) * 0.5]));
    p = add(p, mul(d, L / n));
  }
  tubes.push({ p: k.flat(), kind: 2, sway: [sway * 0.6, sway], radial: r0 > 0.0075 ? 4 : 3 });
  for (const q of sidesAt) {
    for (let j = 0; j < 2; j++) {
      if (r() < 0.25) continue;
      const sd = splay(q.d, 0.7 + r() * 0.5, r);
      const l = L * (0.16 + r() * 0.3) * (1.1 - q.s * 0.5);
      const e = add(q.p, mul(sd, l));
      tubes.push({ p: l > 0.16 ? twig(q.p, e, [(r() - 0.5) * 0.3 * l, -0.2 * l * r(), (r() - 0.5) * 0.3 * l], r0 * 0.5, r0 * 0.2) : [q.p[0], q.p[1], q.p[2], r0 * 0.5, e[0], e[1], e[2], r0 * 0.2], kind: 2, sway: [sway, sway], radial: 3 });
    }
  }
}

/** The hero pine, grown from the trace. `thin` 1 is everything; 0.5 about half the tufts (and each a little larger). */
export function growHero(thin = 1): Grown {
  // (made in a worker while the cut loads, bake.ts startFields, and handed in by its argument; else made here)
  return bakedOr(fieldKey('growHero', [thin]), () => growHeroLive(thin));
}
function growHeroLive(thin: number): Grown {
  const r = mulberry(20250324);
  const tubes: Tube[] = [];
  const tufts: Tuft[] = [];
  const spine: Record<string, number[]> = {};

  for (const l of LIMBS) {
    const knots = l.knots.map(([px, py, d, rad]) => [...unproject(px, py, d), rad]);
    const rmax = Math.max(...l.knots.map((k) => k[3]));
    const p = sweep(knots, (rad) => (l.kind === 0 ? Math.max(0.035, rad * 0.5) : Math.max(0.03, rad * (l.kind === 2 ? 0.8 : 1.2))));
    if (l.kind === 2) crook(p, r, l.id === 'D' ? 0.011 : 0.017);
    spine[l.id] = p;
    tubes.push({ p, kind: l.kind, sway: [0, l.sway ?? 0], radial: sides(rmax), snow: l.id === 'D' || l.id === 'D2' || l.id === 'L' || l.id === 'R3' || l.id === 'R2' });
  }

  // broken stubs along the dead limb and its lower arm
  for (const id of ['D', 'D2']) {
    const S = spine[id];
    const sn = S.length / 4;
    for (let i = 0; i < (id === 'D' ? 13 : 5); i++) {
      const j = 1 + Math.floor(r() * (sn - 2));
      const A = at(S, j);
      const ax = norm(sub(at(S, j + 1), A));
      const d = norm(add(side(ax, r), mul(ax, (r() - 0.5) * 0.9)));
      const l = 0.05 + r() * r() * 0.3;
      const rr = Math.min(S[j * 4 + 3] * 0.3, 0.013);
      tubes.push({ p: twig(add(A, mul(d, S[j * 4 + 3] * 0.6)), add(A, mul(d, S[j * 4 + 3] + l)), [(r() - 0.5) * 0.04, (r() - 0.5) * 0.04, (r() - 0.5) * 0.04], rr, rr * 0.35), kind: 2, sway: [0.1, 0.2], radial: 4 });
    }
  }

  // the dead limb's spray: long bare branchlets fanning right and down from its upturned end, where the
  // photograph ends each of them
  const ends: [number, number, number][] = [
    [2829, 1469, 1.0], [2771, 1448, 0.55], [2850, 1523, 1.3], [2800, 1500, 0.9], [2760, 1535, 1.5], [2720, 1570, 1.1],
    [2671, 1626, 1.4], [2640, 1580, 0.7], [2700, 1455, 0.35], [2643, 1401, 0.9], [2580, 1385, 0.5], [2600, 1530, 1.7],
    [2540, 1470, 1.2], [2740, 1490, 0.25], [2560, 1560, 0.45], [2690, 1520, 1.9],
  ];
  const D = spine.D;
  const dn = D.length / 4;
  ends.forEach((e, i) => {
    const s = Math.floor(dn * (0.66 + 0.3 * ((i * 7) % ends.length) / ends.length));
    const a = at(D, s);
    const b = unproject(e[0], e[1], e[2]);
    const L = len(sub(b, a));
    const k: number[][] = [];
    const lift = 0.1 + r() * 0.1;
    const wob: V3 = [(r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12];
    const m = 9;
    const pts: V3[] = [];
    for (let j = 0; j <= m; j++) {
      const t = j / m;
      // up and out of the limb first, then a long straight run down to the end
      // twisted: every joint is off the line, most in the middle of its run
      const kink = mul([r() - 0.5, r() - 0.5, r() - 0.5], 0.075 * L * Math.sin(Math.PI * t));
      const q = add(add(add(mix(a, b, t), mul(UPV, lift * L * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t))), mul(wob, Math.sin(t * Math.PI * 2) * L)), kink);
      pts.push(q);
      k.push([q[0], q[1], q[2], 0.014 * (1 - t) ** 0.8 + 0.0026]);
    }
    tubes.push({ p: sweep(k, () => 0.09), kind: 2, sway: [0.2, 0.75], radial: 5 });
    for (let j = 2; j < m; j++) {
      const nside = 2 + (r() < 0.5 ? 1 : 0);
      for (let q = 0; q < nside; q++) {
        const d = norm(sub(pts[j + 1], pts[j]));
        const sd = splay(d, 0.55 + r() * 0.6, r);
        const l = L * (0.06 + r() * 0.13);
        const e = add(pts[j], mul(sd, l));
        tubes.push({ p: twig(pts[j], e, [0, -0.15 * l * r(), 0], 0.0048, 0.0016), kind: 2, sway: [0.5, 0.8], radial: 3 });
        // and a finer one off it
        if (r() < 0.6) { const e2 = add(mix(pts[j], e, 0.6), mul(splay(sd, 0.8, r), l * 0.5)); const b0 = mix(pts[j], e, 0.6); tubes.push({ p: [b0[0], b0[1], b0[2], 0.003, e2[0], e2[1], e2[2], 0.0012], kind: 2, sway: [0.6, 0.8], radial: 3 }); }
      }
    }
  });

  // the crown: level layers of needle pads inside an oval plan, every twig tip kept inside the photograph's
  // outline; each pad on a bough from the nearest limb, each tip on a twig from the pad's boughs
  const ex = RIGHT, ez = NEAR;
  const G = CROWN_PLAN;
  const feeders = ['L', 'LU', 'R', 'R1', 'R2', 'R3', 'R4', 'RF', 'RH', 'LC', 'LB'];
  const hash = (i: number, j: number, k: number, s: number) => {
    const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + s * 19.19) * 43758.5453;
    return x - Math.floor(x);
  };
  interface PadCell { tips: V3[]; k: number; y: number }
  const cells = new Map<string, PadCell>();
  const gap = 0.138 / Math.sqrt(thin);
  const bucket = new Map<number, V3[]>();
  const bkey = (p: V3) => (Math.floor(p[0] / gap) + 512) * 1048576 + (Math.floor(p[1] / gap) + 512) * 1024 + (Math.floor(p[2] / gap) + 512);
  const crowded = (p: V3) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const q = bucket.get(bkey([p[0] + a * gap, p[1] + b * gap, p[2] + c * gap]));
      if (q) for (const t of q) if (len(sub(t, p)) < gap) return true;
    }
    return false;
  };
  const tries = Math.round(150000 * thin);
  for (let n = 0; n < tries; n++) {
    const k = Math.floor(r() * G.layers);
    const u = k / (G.layers - 1);
    const X = G.centre[0] + (r() * 2 - 1) * G.half[0];
    const hd = G.half[1] * (1 - 0.4 * u * u) * Math.sqrt(Math.max(0, 1 - ((X - G.centre[0]) / G.half[0]) ** 2));
    const Dp = G.centre[1] + (r() * 2 - 1) * G.half[1];
    if (Math.abs(Dp - G.centre[1]) > hd) continue;
    // which pad of this layer: the nearest and the second nearest of a jittered grid
    const gx = X / G.cell + k * 0.37, gz = Dp / G.cell + k * 0.61;
    let f1 = 9, f2 = 9, ci = 0, cj = 0;
    for (let i = Math.floor(gx) - 1; i <= Math.floor(gx) + 1; i++) for (let j = Math.floor(gz) - 1; j <= Math.floor(gz) + 1; j++) {
      const d = Math.hypot(i + 0.5 + (hash(i, j, k, 1) - 0.5) * 0.7 - gx, j + 0.5 + (hash(i, j, k, 2) - 0.5) * 0.7 - gz) * G.cell;
      if (d < f1) { f2 = f1; f1 = d; ci = i; cj = j; } else if (d < f2) f2 = d;
    }
    if (hash(ci, cj, k, 3) < 0.16 || f2 - f1 < G.gap || f1 > 0.82) continue;
    const padY = G.y0 + k * G.step + (hash(ci, cj, k, 4) - 0.5) * 0.24 + G.slope * X;
    const dome = 0.3 * (1 - (f1 / 0.82) ** 2);
    const y = padY + (r() < 0.78 ? dome - r() * r() * 0.16 : dome * r() - 0.1);
    const p: V3 = [ex[0] * X + ez[0] * Dp, y, ex[2] * X + ez[2] * Dp];
    const [px, py] = project(p);
    if (inCrown(px, py) < 4 || inSky(px, py) || hash(ci, cj, k, 5) > keep(px, py)) continue;
    if (crowded(p)) continue;
    const bk = bkey(p);
    if (!bucket.has(bk)) bucket.set(bk, []);
    bucket.get(bk)!.push(p);
    const id = `${ci},${cj},${k}`;
    if (!cells.has(id)) cells.set(id, { tips: [], k, y: padY });
    cells.get(id)!.tips.push(p);
  }

  const shootLen = 0.162 / Math.pow(thin, 0.4);
  for (const cell of cells.values()) {
    const tips = cell.tips;
    if (tips.length < 3) continue;
    const c = mul(tips.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / tips.length);
    const hub: V3 = [c[0], Math.min(c[1], cell.y) - 0.1, c[2]];
    // the bough that carries the pad: from the nearest live limb, out and up to under its middle
    let A: V3 = hub, ar = 0.02, sd = Infinity;
    for (const id of feeders) {
      const S = spine[id];
      const sn = S.length / 4;
      for (let i = Math.floor(sn * (id === 'L' || id === 'R' ? 0.42 : 0.1)); i < sn; i++) {
        const q = at(S, i);
        const d = len(sub(q, hub)) + Math.max(0, q[1] - hub[1]) * 0.8;
        if (d < sd) { sd = d; A = q; ar = S[i * 4 + 3]; }
      }
    }
    const L = len(sub(hub, A));
    const boughs: number[][] = [];
    if (L > 0.12) {
      const ctl = add(add(mix(A, hub, 0.5), [0, -0.1 * L, 0]), mul(side(norm(sub(hub, A)), r), 0.1 * L));
      const r0 = Math.min(ar * 0.7, 0.011 + 0.009 * L);
      const kk: number[][] = [];
      const m = Math.max(4, Math.round(L / 0.16));
      for (let j = 0; j <= m; j++) {
        const t = j / m;
        const q = add(add(add(mul(A, (1 - t) ** 2), mul(ctl, 2 * t * (1 - t))), mul(hub, t * t)), mul([r() - 0.5, r() - 0.5, r() - 0.5], 0.09 * Math.sin(Math.PI * t)));
        kk.push([q[0], q[1], q[2], r0 + (0.009 - r0) * t]);
      }
      const p = kk.flat();
      boughs.push(p);
      tubes.push({ p, kind: 3, sway: [0.1, 0.5], radial: r0 > 0.025 ? 6 : 5 });
    }
    // sub-boughs to the pad's far reaches
    const nb = Math.max(2, Math.min(6, Math.round(tips.length / 5)));
    const targets: V3[] = [];
    for (let i = 0; i < nb; i++) {
      let best = tips[0], bd = -1;
      for (const t of tips) { const d = Math.min(len(sub(t, hub)), ...targets.map((q) => len(sub(q, t)))); if (d > bd) { bd = d; best = t; } }
      targets.push(best);
    }
    for (const T of targets) {
      const l = len(sub(T, hub));
      const ctl = add(mix(hub, T, 0.5), [(r() - 0.5) * 0.2 * l, -0.16 * l, (r() - 0.5) * 0.2 * l]);
      const kk: number[][] = [];
      for (let j = 0; j <= 4; j++) {
        const t = (j / 4) * 0.86;
        const q = add(add(add(mul(hub, (1 - t) ** 2), mul(ctl, 2 * t * (1 - t))), mul(T, t * t)), mul([r() - 0.5, r() - 0.5, r() - 0.5], 0.06 * Math.sin(Math.PI * t)));
        kk.push([q[0], q[1], q[2], 0.0085 - 0.004 * t]);
      }
      const p = kk.flat();
      boughs.push(p);
      tubes.push({ p, kind: 3, sway: [0.5, 0.8], radial: 3 });
    }
    const low: V3 = [hub[0], hub[1] - 0.7, hub[2]];
    for (const T of tips) {
      let B: V3 = hub, bd = Infinity;
      for (const b of boughs) for (let i = 1; i < b.length / 4; i++) { const q = at(b, i); const d = len(sub(q, T)); if (d < bd) { bd = d; B = q; } }
      const out = norm(sub(T, low));
      const bow: V3 = [(r() - 0.5) * 0.1 * bd, -0.14 * bd, (r() - 0.5) * 0.1 * bd];
      const tw = twig(B, T, bow, 0.0055, 0.0034);
      if (bd > 0.18 || r() < 0.3) tubes.push({ p: bd > 0.3 ? tw : [tw[0], tw[1], tw[2], tw[3], tw[8], tw[9], tw[10], tw[11]], kind: 3, sway: [0.7, 1], radial: 3 });
      const mid: V3 = [tw[4], tw[5], tw[6]];
      const lead = norm(add(add(mul(norm(sub(T, mid)), 0.8), mul(out, 0.55)), [0, 0.4, 0]));
      const n = norm(add(out, [0, 0.5, 0]));
      shoots(tufts, T, lead, n, shootLen, 1, r, 3);
      // older needles a little way back along the twig
      if (bd > 0.2 && r() < 0.5) tufts.push({ p: add(mix(B, T, 0.6 + r() * 0.15), mul(bow, 0.9)), dir: splay(lead, 0.8 + r() * 0.5, r), n, len: shootLen * 0.8, sway: 0.9, lamp: 1, sky: 1 });
    }
    // the dead grey branchlets that hang under the lower pads, most of all under the left wing
    const X = dot(hub, ex);
    const fans = cell.k <= 2 ? (X < -0.4 ? 0.9 : 0.3) * Math.sqrt(thin) * (tips.length / 14) : 0;
    for (let i = 0; i < Math.floor(fans + r()); i++) {
      const b = boughs[Math.floor(r() * boughs.length)];
      const A2 = at(b, Math.floor((0.2 + r() * 0.7) * (b.length / 4)));
      const o = norm([A2[0] - hub[0] + (r() - 0.5) * 0.4, 0, A2[2] - hub[2] + (r() - 0.5) * 0.4]);
      const d = norm(add(add(mul(o, 0.4 + r() * 0.6), [0, -0.6 - r() * 0.4, 0]), mul(side(UPV, r), 0.3)));
      deadSpray(tubes, A2, d, 0.4 + r() * 0.6, 0.8, r);
    }
  }

  // dead stubs and sprays on the bare inner limbs
  for (const id of ['R3', 'R5', 'L', 'R2', 'R1']) {
    const S = spine[id];
    const sn = S.length / 4;
    const count = id === 'L' ? 5 : 2;
    for (let i = 0; i < count; i++) {
      const j = Math.floor(sn * (id === 'L' ? 0.62 + 0.36 * r() : 0.25 + 0.7 * r()));
      const A = at(S, j);
      const d = norm(add(mul(side(norm(sub(at(S, Math.min(sn - 1, j + 1)), A)), r), 1), [0, -0.5, 0]));
      deadSpray(tubes, A, d, 0.4 + r() * 0.5, 0.7, r, 0.007);
    }
  }

  occlude(tufts);
  // a little snow lies in the shoots that stand up open to the sky
  for (const t of tufts) if (t.sky > 0.7 && t.dir[1] > 0.5 && r() < 0.34) t.snow = 0.5 + 0.5 * r();
  return { tubes, tufts };
}

/** How openly the lamp and the sky reach each tuft: a march through the others, counted in a coarse grid. */
export function occlude(tufts: Tuft[], lamp: V3 | null = LAMP) {
  const cell = 0.22;
  const grid = new Map<number, number>();
  const key = (p: V3) => (Math.floor(p[0] / cell) + 512) * 1048576 + (Math.floor(p[1] / cell) + 512) * 1024 + (Math.floor(p[2] / cell) + 512);
  for (const t of tufts) grid.set(key(t.p), (grid.get(key(t.p)) ?? 0) + 1);
  const march = (p: V3, d: V3, steps: number) => {
    let sum = 0;
    for (let i = 1; i <= steps; i++) sum += grid.get(key(add(p, mul(d, i * cell)))) ?? 0;
    return sum;
  };
  for (const t of tufts) {
    if (lamp) t.lamp = Math.exp(-0.085 * march(t.p, norm(sub(lamp, t.p)), 16));
    t.sky = Math.exp(-0.09 * march(t.p, norm([-0.2, 1, -0.2]), 10));
  }
}

// ---- the scrub's plants ----

/** Dead twigs standing out of the snow, a hand or two high. */
export function growSprig(seed: number, H: number): Grown {
  const r = mulberry(seed);
  const tubes: Tube[] = [];
  const n = 1 + Math.floor(r() * 3);
  for (let s = 0; s < n; s++) {
    const d = norm([(r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9]);
    const A: V3 = [(r() - 0.5) * 0.1, -0.12, (r() - 0.5) * 0.1];
    const h = H * (0.5 + r() * 0.5) + 0.12;
    const k: number[][] = [];
    const pts: V3[] = [];
    let p = A;
    let dd = d;
    for (let i = 0; i <= 4; i++) {
      pts.push(p);
      k.push([p[0], p[1], p[2], 0.006 * (1 - i * 0.17)]);
      dd = norm(add(dd, mul(side(dd, r), 0.3)));
      p = add(p, mul(dd, h / 4));
    }
    tubes.push({ p: k.flat(), kind: 4, sway: [0, 0.6], radial: 3 });
    for (let i = 2; i <= 4; i++) {
      if (r() < 0.3) continue;
      const sd = splay(norm(sub(pts[i], pts[i - 1])), 0.6 + r() * 0.5, r);
      const e = add(pts[i], mul(sd, h * (0.2 + r() * 0.3)));
      tubes.push({ p: twig(pts[i], e, [0, 0.02, 0], 0.0035, 0.0015), kind: 4, sway: [0.4, 0.8], radial: 3 });
    }
  }
  return { tubes, tufts: [] };
}

/** A fallen dead branch lying in the snow, half buried, its side branches standing up out of it. */
export function growFallen(seed: number, L: number): Grown {
  const r = mulberry(seed);
  const tubes: Tube[] = [];
  const k: number[][] = [];
  const pts: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const q: V3 = [(t - 0.5) * L, -0.03 + 0.16 * Math.sin(t * 2.6) * t + (r() - 0.5) * 0.03, Math.sin(t * 3.3) * 0.16 * L * 0.3];
    pts.push(q);
    k.push([q[0], q[1], q[2], 0.04 * (1 - t * 0.7) + 0.006]);
  }
  tubes.push({ p: sweep(k, () => 0.08), kind: 2, sway: [0, 0], radial: 7, snow: true });
  for (let i = 1; i < 8; i++) {
    const n = 1 + Math.floor(r() * 2.4);
    for (let j = 0; j < n; j++) {
      const d = norm([(r() - 0.35) * 1.1, 0.5 + r() * 0.9, (r() - 0.5) * 1.3]);
      const l = L * (0.14 + r() * 0.26) * (1.1 - i / 12);
      const kk: number[][] = [];
      const pp: V3[] = [];
      let p = pts[i];
      let dd = d;
      for (let s = 0; s <= 4; s++) {
        pp.push(p);
        kk.push([p[0], p[1], p[2], 0.013 * (1 - s * 0.2)]);
        dd = norm(add(dd, mul(side(dd, r), 0.28)));
        p = add(p, mul(dd, l / 4));
      }
      tubes.push({ p: kk.flat(), kind: 2, sway: [0, 0.3], radial: 4 });
      for (let s = 1; s <= 4; s++) {
        if (r() < 0.35) continue;
        const sd = splay(norm(sub(pp[s], pp[s - 1])), 0.6 + r() * 0.5, r);
        const e = add(pp[s], mul(sd, l * (0.25 + r() * 0.3)));
        tubes.push({ p: twig(pp[s], e, [0, 0.01, 0], 0.005, 0.002), kind: 2, sway: [0.2, 0.5], radial: 3 });
      }
    }
  }
  return { tubes, tufts: [] };
}

/** Triangles a set of tubes will make (tree-geo.ts builds them the same way). */
export function tubeTriangles(tubes: Tube[]): number {
  let n = 0;
  for (const t of tubes) n += (t.p.length / 4 - 1) * t.radial * 2 + (t.p[t.p.length - 1] > 0.006 ? t.radial : 0);
  return n;
}
