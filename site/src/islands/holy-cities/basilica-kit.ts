// St Peter's below the dome: the tools basilica.ts and basilica-front.ts are cut with. The basilica's own frame
// (its axis is not quite the square's), a wall standing on any line on plan with square openings left out and
// their reveals built (ribbon), how a run of wall is divided into bays, and the repeated pieces: the giant order's
// pilaster and column with their bases and capitals as turned profiles, a small column, a baluster, the small
// lantern cupola. Sources and what is estimated: basilica.ts; the figures are in figures.ts.

import { AXIS_BEARING, DOME_AXIS, FLOOR_Y } from './frame';
import { Mesh, Path2, awayFrom, ball, box, lathe, lerp, matBasis, matMul, matRotY, matScale, matTranslate, prism, sweepPlan, type Mat4, type P2, type V3 } from './geom';

const RAD = Math.PI / 180;

/** The basilica's own axis against the square's (frame.ts AXIS_BEARING), degrees clockwise seen from above.
 *  ESTIMATED from the map: OpenStreetMap's footprint (way 244159210) is most nearly its own mirror image about a
 *  line through the dome's axis turned between 1.2 and 1.5 degrees (the façade's line is square to 1.1, the nave's
 *  north wall runs at 1.6, the apse's tip lies at 1.7; the lab's dome data file has the long edges' mean at
 *  89.5 - 88.34 = 1.16). About that line the outline's two sides still differ by 1.7 m in the mean: the map's own. */
export const BAS_TURN = 1.3;

/** The basilica's frame into the island's: x = u, metres east of the dome's axis along the basilica's axis; y,
 *  metres above the basilica's floor; z = v, metres south of that axis. */
export const SETB: Mat4 = matMul(matTranslate(DOME_AXIS[0], FLOOR_Y, DOME_AXIS[1]), matRotY((90 - (AXIS_BEARING + BAS_TURN)) * RAD));

export const mirror = (line: P2[]): P2[] => line.slice().reverse().map(([u, v]) => [u, -v] as P2);
export function arcPts(cu: number, cv: number, R: number, a0: number, a1: number, step = 3): P2[] {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / step));
  const out: P2[] = [];
  for (let k = 0; k <= n; k++) { const a = lerp(a0, a1, k / n) * RAD; out.push([cu + R * Math.cos(a), cv + R * Math.sin(a)]); }
  return out;
}
/** Runs joined into one line, a point shared by two runs kept once. */
export function joined(runs: P2[][]): P2[] {
  const out: P2[] = [];
  for (const r of runs) for (const p of r) {
    const e = out[out.length - 1];
    if (!e || Math.hypot(e[0] - p[0], e[1] - p[1]) > 1e-6) out.push(p);
  }
  return out;
}

/** One smooth run of wall on plan (x, z): a straight line or an arc. The outside is on the left of the direction
 *  of travel seen from above with z down the page, as geom.ts's sweepPlan has it. */
export class Run {
  S: number[] = [0];
  L: number;
  vn: P2[];
  constructor(public line: P2[]) {
    const sn: P2[] = [];
    for (let k = 1; k < line.length; k++) {
      const dx = line[k][0] - line[k - 1][0], dz = line[k][1] - line[k - 1][1], l = Math.hypot(dx, dz) || 1;
      this.S.push(this.S[k - 1] + l);
      sn.push([dz / l, -dx / l]);
    }
    this.L = this.S[this.S.length - 1];
    this.vn = line.map((_, k) => {
      const a = sn[Math.max(0, k - 1)], b = sn[Math.min(sn.length - 1, k)];
      const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z) || 1;
      return [x / l, z / l] as P2;
    });
  }
  /** The point at `s` metres along, and the outward direction there. */
  at(s: number): { p: P2; n: P2 } {
    const { S, line, vn } = this;
    let k = 0;
    while (k < S.length - 2 && S[k + 1] < s) k++;
    const t = Math.min(1, Math.max(0, (s - S[k]) / (S[k + 1] - S[k] || 1)));
    const nx = lerp(vn[k][0], vn[k + 1][0], t), nz = lerp(vn[k][1], vn[k + 1][1], t), l = Math.hypot(nx, nz) || 1;
    return { p: [lerp(line[k][0], line[k + 1][0], t), lerp(line[k][1], line[k + 1][1], t)], n: [nx / l, nz / l] };
  }
  /** The matrix that stands something built with its outward direction along +x and its width along +z at `s`. */
  stand(s: number, y = 0, back = 0): Mat4 {
    const { p, n } = this.at(s);
    return matBasis([n[0], 0, n[1]], [0, 1, 0], [-n[1], 0, n[0]], [p[0] - n[0] * back, y, p[1] - n[1] * back]);
  }
}

export interface Hole { s0: number; s1: number; y0: number; y1: number; depth?: number; niche?: boolean }

const cuts = (v: number[]): number[] => {
  const s = v.slice().sort((a, b) => a - b), out: number[] = [];
  for (const q of s) if (!out.length || q - out[out.length - 1] > 1e-6) out.push(q);
  return out;
};
/** Values with more put evenly between any two that are further apart than `most`. */
const finer = (v: number[], most: number): number[] => {
  const out: number[] = [];
  for (let k = 0; k < v.length; k++) {
    if (k) { const n = Math.ceil((v[k] - v[k - 1]) / most - 1e-6); for (let q = 1; q < n; q++) out.push(v[k - 1] + ((v[k] - v[k - 1]) * q) / n); }
    out.push(v[k]);
  }
  return out;
};
function quadN(a: V3, b: V3, c: V3, d: V3, n: V3, u = 1, v = 1): Mesh {
  const m = new Mesh();
  m.quad(m.vert(a, n, 0, 0), m.vert(b, n, u, 0), m.vert(c, n, u, v), m.vert(d, n, 0, v));
  return m.finish();
}

/** A wall standing on a run from y0 to y1 with square openings left out, each a real recess: its sill, head and
 *  jambs go into `stone` and its back, `depth` behind the face, into `dark` (or into `stone` for a niche). */
export function ribbon(run: Run, y0: number, y1: number, holes: Hole[], stone: Mesh, dark: Mesh, depth = 0.8, cell: [number, number] = [2.4, 1.7]): void {
  const hs = holes.filter((h) => h.s1 > h.s0 && h.s0 > 1e-3 && h.s1 < run.L - 1e-3 && h.y0 >= y0 - 1e-6 && h.y1 <= y1 + 1e-6);
  // (cut to cells of at most 2.4 by 1.7 m, so that what is reckoned per vertex, the stone's shelter, has somewhere to lie;
  // the façade's front finer, `cell`, so its shelter under each ledge and beside each column is drawn as it falls)
  const ss = finer(cuts([...run.S, ...hs.flatMap((h) => [h.s0, h.s1])]), cell[0]);
  const ys = finer(cuts([y0, y1, ...hs.flatMap((h) => [h.y0, h.y1])]), cell[1]);
  const st = ss.map((s) => run.at(s));
  const m = new Mesh();
  const id = new Map<number, number>();
  const v = (i: number, j: number) => {
    const key = i * ys.length + j;
    let q = id.get(key);
    if (q === undefined) { q = m.vert([st[i].p[0], ys[j], st[i].p[1]], [st[i].n[0], 0, st[i].n[1]], ss[i], ys[j]); id.set(key, q); }
    return q;
  };
  for (let i = 0; i + 1 < ss.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const sm = (ss[i] + ss[i + 1]) / 2, ym = (ys[j] + ys[j + 1]) / 2;
    if (hs.some((h) => sm > h.s0 && sm < h.s1 && ym > h.y0 && ym < h.y1)) continue;
    m.quad(v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1));
  }
  stone.add(m.finish());
  for (const h of hs) {
    const d = h.depth ?? depth, back = h.niche ? stone : dark, hh = h.y1 - h.y0;
    const inner = ss.filter((s) => s >= h.s0 - 1e-6 && s <= h.s1 + 1e-6).map((s) => ({ s, ...run.at(s) }));
    const P = (q: { p: P2; n: P2 }, y: number, k: number): V3 => [q.p[0] - q.n[0] * d * k, y, q.p[1] - q.n[1] * d * k];
    for (let k = 0; k + 1 < inner.length; k++) {
      const a = inner[k], b = inner[k + 1], w = b.s - a.s;
      stone.add(quadN(P(a, h.y0, 0), P(b, h.y0, 0), P(b, h.y0, 1), P(a, h.y0, 1), [0, 1, 0], w, d));
      stone.add(quadN(P(a, h.y1, 0), P(b, h.y1, 0), P(b, h.y1, 1), P(a, h.y1, 1), [0, -1, 0], w, d));
      back.add(quadN(P(a, h.y0, 1), P(b, h.y0, 1), P(b, h.y1, 1), P(a, h.y1, 1), [(a.n[0] + b.n[0]) / 2, 0, (a.n[1] + b.n[1]) / 2], w, hh));
    }
    const a = inner[0], b = inner[inner.length - 1];
    stone.add(quadN(P(a, h.y0, 0), P(a, h.y0, 1), P(a, h.y1, 1), P(a, h.y1, 0), [-a.n[1], 0, a.n[0]], d, hh));
    stone.add(quadN(P(b, h.y0, 0), P(b, h.y0, 1), P(b, h.y1, 1), P(b, h.y1, 0), [b.n[1], 0, -b.n[0]], d, hh));
  }
}

/** A flat sheet through points given in order round it (convex), facing the side `toward` points to. */
export function sheet(pts: V3[], toward: V3): Mesh {
  let n: V3 = [0, 0, 0];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length];
    n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])];
  }
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) n = [-n[0], -n[1], -n[2]];
  const e1: V3 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]) || 1;
  const e2: V3 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
  const m = new Mesh();
  for (const p of pts) {
    const d: V3 = [p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]];
    m.vert(p, n, (d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2]) / l1, (d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]) / l1);
  }
  for (let k = 1; k + 1 < pts.length; k++) m.tri(0, k, k + 1);
  return m.finish();
}

/** The giant Corinthian order's mouldings, as a mason's template: how far each stands out from the shaft's own
 *  surface (metres) at each height, for an order `H` high (the mouldings keep the proportion they have on the
 *  27.48 m order). The base is the Attic one on its plinth (two rounds with a hollow between); the capital is the
 *  bell with its two rows of leaves and the scrolls' flare under the abacus, as turned rings: no leaf is carved. */
/** (`plinth`: the height of the block under the base's rounds, where the order stands on plinths of its own; else the base's own low one.) */
function orderTemplate(H: number, plinth?: number): { base: P2[]; y0: number; y1: number; bell: P2[]; abacus: [number, number]; k: number; pl: number } {
  const k = plinth === undefined ? H / 27.48 : (H - plinth) / 27.48, pl = plinth ?? 0.62 * k, up = pl - 0.62 * k;
  const base = new Path2(0.27 * k, 0.62 * k).round(0.14 * k, 0.32 * k, 5).round(-0.07 * k, 0.2 * k, 3).to(0.22 * k, 1.14 * k).round(0.1 * k, 0.22 * k, 4).to(0.09 * k, 1.36 * k).by(0, 0.07 * k).quarter(-0.09 * k, 0.14 * k, 'h', 3);
  const y0 = 1.57 * k + up, y1 = H - 3.25 * k;
  // (out from the shaft's surface at its head, up from the astragal's foot)
  const bell: P2[] = [[0, 0], [0.09, 0.07], [0.09, 0.15], [0.02, 0.2], [0.05, 0.45], [0.16, 0.8], [0.26, 1.0], [0.3, 1.1], [0.25, 1.2], [0.2, 1.3], [0.27, 1.65], [0.4, 1.93], [0.47, 2.07], [0.41, 2.18], [0.42, 2.4], [0.64, 2.72]];
  return { base: base.pts.map(([o, y]) => [o, y + up] as P2), y0, y1, bell: bell.map(([o, y]) => [o * k, y1 + y * k] as P2), abacus: [y1 + 2.74 * k, H], k, pl };
}

/** The giant pilaster: a plinth and its Attic base, the shaft standing `proj` off the wall, the capital's bell and
 *  the abacus over it. Built with the wall behind x = 0 and its width along z. */
export function pilaster(w: number, H: number, proj: number, carved = false, plinth?: number): Mesh {
  const t = orderTemplate(H, plinth), k = t.k, hw = w / 2;
  const bell = carved ? carvedBell(t.y1, k) : t.bell;
  const prof: P2[] = [[0.42 * k, 0], [0.42 * k, t.pl], ...t.base, [0, t.y1], ...bell.slice(1)];
  const m = awayFrom(sweepPlan(prof, [[0, -hw], [proj, -hw], [proj, hw], [0, hw]]), [-1, H / 2, 0]);
  const a = 0.74 * k;
  m.add(box(0, t.abacus[0], -hw - a, proj + a, H, hw + a, ['x-', 'y+']));
  if (carved) m.add(carving(flatBell(proj, t.y1, k), k, false, hw, proj + a));
  return m;
}

/** The carved capital's bell as a profile (out from the shaft's head, up): the astragal's bead, then the kalathos. */
function carvedBell(y1: number, k: number): P2[] {
  const out: P2[] = [[0, y1], [0.09 * k, y1 + 0.07 * k], [0.09 * k, y1 + 0.15 * k], [0.03 * k, y1 + 0.2 * k]];
  for (let q = 0; q <= 8; q++) { const h = 0.22 * k + ((2.72 - 0.22) * k * q) / 8; out.push([kalathos(h, k), y1 + h]); }
  return out;
}

/** A carved capital's vertex, how far out from its bell (NaN off the capital): for capitalSoot. */
export function capitalDepth(kind: 'column' | 'pilaster', size: number, H: number, proj = 0, plinth?: number): (x: number, y: number, z: number) => number {
  const t = orderTemplate(H, plinth), k = t.k;
  return (x, y, z) => {
    const h = y - t.y1;
    if (h < 0.2 * k || y > t.abacus[0] - 0.02 * k) return NaN;
    if (kind === 'column') return Math.hypot(x, z) - ((size / 2) * 0.86 + kalathos(h, k));
    return Math.abs(z) > size / 2 + 0.9 * k ? NaN : x - (proj + kalathos(h, k));
  };
}

/** A column of the giant order: the square plinth and the Attic base, the shaft with its entasis (straight for a
 *  third, then drawn in to 0.86 of the foot's diameter), the astragal, the capital's bell and its abacus, whose
 *  four sides bow in between its horns. `d` across at the foot, `H` high over all. */
export function column(d: number, H: number, segments = 20, carved = false, plinth?: number): Mesh {
  const r = d / 2, t = orderTemplate(H, plinth), k = t.k, rTop = r * 0.86;
  const prof: P2[] = t.base.map(([o, y]) => [r + o, y] as P2);
  for (let q = 0; q <= 8; q++) { const u = q / 8; prof.push([r - (r - rTop) * Math.pow(Math.max(0, (u - 0.33) / 0.67), 1.8), lerp(t.y0, t.y1, u)]); }
  for (const [o, y] of (carved ? carvedBell(t.y1, k) : t.bell).slice(1)) prof.push([rTop + o, y]);
  const m = lathe(prof, { segments, crease: 40 });
  const pl = r + 0.42 * k;
  m.add(box(-pl, 0, -pl, pl, t.pl, pl, ['y-']));
  // the abacus: a square of half-side a whose sides bow in by b, its horns cut short
  const a = rTop + 0.52 * k, b = 0.14 * k, horn = rTop + 0.86 * k, poly: P2[] = [];
  for (let q = 0; q < 40; q++) {
    const f = (q / 40) * 2 * Math.PI, local = ((f + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4;
    const R = Math.min(horn, a / Math.cos(local) - b * Math.cos(2 * local));
    poly.push([R * Math.cos(f), R * Math.sin(f)]);
  }
  m.add(prism(poly, [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], t.abacus[0], H, { back: true, crease: 50 }));
  if (carved) m.add(carving(roundBell(rTop, t.y1, k), k, true, 0, a - b));
  return m;
}

/** A small column of the order the doors and windows have (the entrances' own columns, a window's frame): a block,
 *  a round base, a shaft drawn in a little, a cushion and a square abacus. `d` across, `H` high. */
export function smallColumn(d: number, H: number): Mesh {
  const r = d / 2;
  const m = lathe([[r * 1.3, 0.3 * d], [r * 1.3, 0.42 * d], [r * 1.12, 0.55 * d], [r, 0.7 * d], [r, H * 0.4], [r * 0.87, H - 0.95 * d], [r * 0.95, H - 0.9 * d], [r * 0.87, H - 0.82 * d], [r * 1.05, H - 0.5 * d], [r * 1.3, H - 0.28 * d]], { segments: 10, crease: 40 });
  m.add(box(-r * 1.35, 0, -r * 1.35, r * 1.35, 0.3 * d, r * 1.35, ['y-']));
  m.add(box(-r * 1.4, H - 0.28 * d, -r * 1.4, r * 1.4, H, r * 1.4));
  return m;
}

/** A turned baluster one metre high, its foot at y = 0. */
export function baluster(): Mesh {
  return lathe([[0.085, 0], [0.085, 0.09], [0.06, 0.13], [0.118, 0.36], [0.05, 0.8], [0.085, 0.91], [0.085, 1]], { segments: 5, crease: 50 });
}

/** The small lantern cupola that stands on the terrace over each bay of the aisles: its drum, and its lead cap. */
export function lanternCupola(r: number): { stone: Mesh; lead: Mesh } {
  const stone = lathe([[r + 0.25, 0], [r + 0.25, 0.4], [r, 0.5], [r, 2.9], [r + 0.3, 3.05], [r + 0.3, 3.35], [r - 0.1, 3.4]], { segments: 16, crease: 40 });
  const cap: P2[] = [];
  for (let q = 0; q <= 8; q++) { const a = (q / 8) * 80 * RAD; cap.push([(r - 0.05) * Math.cos(a), 3.38 + r * 0.95 * Math.sin(a)]); }
  cap.push([0.35, 3.4 + r * 0.95], [0.3, 3.9 + r * 0.95], [0.02, 4.5 + r * 0.95]);
  return { stone, lead: lathe(cap, { segments: 16, crease: 40 }) };
}

/** Instances from matrices, each set into the island's frame by `set`. */
export function instances(set: Mat4, ms: Mat4[]): Float32Array {
  const out = new Float32Array(ms.length * 16);
  ms.forEach((m, k) => out.set(matMul(set, m), k * 16));
  return out;
}

// --- the carved Corinthian capital (round three, b5) ---------------------------------------------------------------------
// DSC_6834 at the descent's last frame shows the façade's capitals about 100 px tall at 2000 wide: two rows of acanthus
// standing out from the bell and curling at their tips, the caulicoli between the upper leaves, the corner volutes
// rolled under the abacus's horns and the small helices meeting under the flower on each face, all of it dark with
// soot in the hollows. Built here as geometry, shared by every column and pilaster of the façade (one instanced
// draw each, as before), the leaves on a smooth bell (the kalathos) in place of the old turned rings. The rhythm is
// a Roman Corinthian capital's (eight leaves to a row, the upper row between the lower), not a survey of these.

/** How far the bell stands out from the shaft's head at h metres over the astragal's foot, for the giant order
 *  (k = 1): nearly upright, flaring to the lip under the abacus. */
const kalathos = (h: number, k: number): number => {
  const t = Math.min(1, Math.max(0, h / (2.74 * k)));
  return k * (0.07 + 0.09 * t + 0.24 * Math.pow(t, 5));
};

/** Where the carving is set out: a point (q along the bell's face or round it, metres; h over the astragal's foot;
 *  d out from the bell) in the column's or the pilaster's own frame, and the bell's outward direction there. */
interface Bell { at(q: number, h: number, d: number, c: number): V3; out(q: number, c: number): V3 }
function roundBell(rTop: number, y1: number, k: number): Bell {
  return {
    at(q, h, d, c) { const R = rTop + kalathos(h, k), a = c + q / R; return [(R + d) * Math.cos(a), y1 + h, (R + d) * Math.sin(a)]; },
    out(q, c) { const a = c + q / (rTop + 0.2 * k); return [Math.cos(a), 0, Math.sin(a)]; },
  };
}
function flatBell(proj: number, y1: number, k: number): Bell {
  return { at: (q, h, d, c) => [proj + kalathos(h, k) + d, y1 + h, c + q], out: () => [1, 0, 0] };
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A surface from a grid of points (rows up, columns across), its normals from the grid, facing `side` (+1: the way
 *  the bell faces). */
function gridSurface(m: Mesh, P: V3[][], side: number, outward: V3): void {
  const nr = P.length, nc = P[0].length, id: number[][] = [];
  for (let j = 0; j < nr; j++) {
    id.push([]);
    for (let i = 0; i < nc; i++) {
      const du = sub3(P[j][Math.min(nc - 1, i + 1)], P[j][Math.max(0, i - 1)]);
      const dv = sub3(P[Math.min(nr - 1, j + 1)][i], P[Math.max(0, j - 1)][i]);
      let n = norm3(cross3(du, dv));
      if (n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < -0.05 === side > 0) n = [-n[0], -n[1], -n[2]];
      id[j].push(m.vert(P[j][i], n, i / (nc - 1), j / (nr - 1)));
    }
  }
  for (let j = 0; j + 1 < nr; j++) for (let i = 0; i + 1 < nc; i++) m.quad(id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i]);
}

/** One acanthus leaf on the bell, centred at c, from h0 to h0 + L, half w across at its widest, leaning out by
 *  `lean` and its tip curling forward and down: lobed and serrated along its edges, a raised rib down its middle,
 *  its edges drawn back to the bell. A front and a back (the back seen from below where the tip curls away). */
function leaf(m: Mesh, B: Bell, c: number, h0: number, L: number, w: number, lean: number, k: number): void {
  const nu = 24, nv = 10, front: V3[][] = [], back: V3[][] = [];
  for (let j = 0; j <= nv; j++) {
    const t = j / nv;
    // the outline: widest a little above the middle, deeply lobed (four lobes a side), the tip still half as wide
    // where it rolls over
    // (round 2, November 24: his leaves stand up close to the bell, tall and packed, each cut into five deep fingers
    // whose grooves run up it, the tips rolling out in pale tufts; round 1's were smooth wide petals that read as a cup)
    const env = Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * t)), 0.5);
    const lobe = 0.48 + 0.52 * Math.pow(Math.abs(Math.sin(t * Math.PI * 4.5)), 0.6);
    const half = Math.max(0.02 * k, w * env * lobe);
    // the tip hooks forward and down, as his leaves do
    const tip = Math.max(0, (t - 0.6) / 0.4);
    const h = h0 + L * t - 0.3 * L * tip * tip;
    const d = 0.03 * k + lean * Math.pow(t, 1.3) + 1.1 * lean * tip * tip;
    const fr: V3[] = [], bk: V3[] = [];
    for (let i = 0; i <= nu; i++) {
      const s = (i / nu) * 2 - 1;
      // the edges drawn back toward the bell, the fingers of each lobe pressed into channels, the rib proud
      const groove = 0.11 * k * (0.5 + 0.5 * Math.cos(s * Math.PI * 5)) * Math.min(1, t * 4) * (1 - 0.5 * tip);
      const dd = d - 0.13 * k * s * s * (1 - 0.7 * tip) - groove + 0.05 * k * Math.exp(-(s * s) / 0.02) * (1 - t);
      fr.push(B.at(s * half, h - 0.08 * k * s * s * t, Math.max(0.005 * k, dd), c));
      if (i % 3 === 0) bk.push(B.at(s * half * 0.92, h - 0.08 * k * s * s * t - 0.04 * k, Math.max(0.0, d - 0.13 * k * s * s - 0.06 * k), c));
    }
    front.push(fr);
    back.push(bk);
  }
  const o = B.out(0, c);
  gridSurface(m, front, 1, o);
  gridSurface(m, back, -1, o);
}

/** A band of rectangular section along a curve (a stalk and its volute), `a` the axis it is wide along. */
function band(m: Mesh, C: V3[], a: V3, wA: number, wT: number): void {
  const rings: number[][] = [];
  const sides: [number, number][] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (let k = 0; k < C.length; k++) {
    const T = norm3(sub3(C[Math.min(C.length - 1, k + 1)], C[Math.max(0, k - 1)]));
    const N = norm3(cross3(a, T));
    const ring: number[] = [];
    // each side its own pair of vertices, so the band's edges stay sharp
    for (let f = 0; f < 4; f++) {
      const [s0, t0] = sides[f], [s1, t1] = sides[(f + 1) % 4];
      const nrm: V3 = f % 2 === 0 ? [N[0] * s0, N[1] * s0, N[2] * s0] : [a[0] * t0 * -1, a[1] * t0 * -1, a[2] * t0 * -1];
      for (const [s, t] of [[s0, t0], [s1, t1]]) {
        const p: V3 = [C[k][0] + N[0] * s * wT / 2 + a[0] * t * wA / 2, C[k][1] + N[1] * s * wT / 2 + a[1] * t * wA / 2, C[k][2] + N[2] * s * wT / 2 + a[2] * t * wA / 2];
        ring.push(m.vert(p, nrm, k / (C.length - 1), f / 4));
      }
    }
    rings.push(ring);
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let f = 0; f < 4; f++) m.quad(rings[k][2 * f], rings[k][2 * f + 1], rings[k + 1][2 * f + 1], rings[k + 1][2 * f]);
  // the volute's eye closed with a cap
  const e = rings[rings.length - 1];
  m.quad(e[0], e[2], e[4], e[6]);
}

/** The stalk from a caulicolus at (q0, h0) up and out to a spiral about (qc, hc) of radius r0 rolled `turns` times,
 *  toward +q when `dir` is 1: points in the face's plane (q, h) with how far out from the bell each stands. */
function voluteCurve(q0: number, h0: number, qc: number, hc: number, r0: number, turns: number, dir: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const top: [number, number] = [qc, hc + r0];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6, e = 1 - (1 - t) * (1 - t);
    out.push([q0 + (top[0] - q0) * t, h0 + (top[1] - h0) * e, t]);
  }
  const n = Math.round(14 * turns);
  for (let k = 1; k <= n; k++) {
    const f = k / n, a = Math.PI / 2 - dir * f * turns * 2 * Math.PI, r = r0 * Math.pow(0.3, f);
    out.push([qc + Math.cos(a) * r, hc + Math.sin(a) * r, 1]);
  }
  return out;
}

/** The carving of one capital: two rows of leaves, the caulicoli, the volutes and helices, the flowers on the abacus.
 *  `faces`: for a column the four faces about its axis (angles of their middles), for a pilaster its one face. */
function carving(B: Bell, k: number, round: boolean, faceHalf: number, abacusOut: number): Mesh {
  const m = new Mesh();
  // the leaves: the lower row at the faces' middles and the corners, the upper between them
  const lowAt: number[] = [], highAt: number[] = [];
  if (round) {
    for (let q = 0; q < 8; q++) { lowAt.push((q * Math.PI) / 4); highAt.push(((q + 0.5) * Math.PI) / 4); }
  }
  const W = round ? 0 : faceHalf;
  // (round 2: the lower row's foot lifted off the astragal, 0.1 to 0.28: the leaves' feet sat in the bead and the bake
  // drew a hard black ring there)
  if (round) {
    for (const a of lowAt) leaf(m, B, a, 0.28 * k, 1.25 * k, 0.5 * k, 0.24 * k, k);
    for (const a of highAt) leaf(m, B, a, 0.72 * k, 1.7 * k, 0.48 * k, 0.3 * k, k);
  } else {
    for (const z of [-W + 0.3 * k, 0, W - 0.3 * k]) leaf(m, B, z, 0.28 * k, 1.25 * k, z === 0 ? 0.5 * k : 0.38 * k, 0.24 * k, k);
    for (const z of [-W / 2, W / 2]) leaf(m, B, z, 0.72 * k, 1.7 * k, 0.48 * k, 0.3 * k, k);
  }
  // each face: its frame (outward n, along t), the two corner volutes and the two helices from the caulicoli
  const faces: { n: V3; t: V3; base: number }[] = round
    ? [0, 1, 2, 3].map((q) => { const a = (q * Math.PI) / 2; return { n: [Math.cos(a), 0, Math.sin(a)] as V3, t: [-Math.sin(a), 0, Math.cos(a)] as V3, base: 0 }; })
    : [{ n: [1, 0, 0], t: [0, 0, 1], base: 0 }];
  const y1 = B.at(0, 0, 0, 0)[1];
  for (const F of faces) {
    // (q along the face, h over the astragal's foot, out: metres from the column's axis or the pilaster's foot face)
    const P = (q: number, h: number, out: number): V3 => [F.n[0] * out + F.t[0] * q, y1 + h, F.n[2] * out + F.t[2] * q];
    const bellOut = (q: number, h: number) => (round ? Math.sqrt(Math.max(0, (B.at(0, h, 0, 0)[0] ** 2 + B.at(0, h, 0, 0)[2] ** 2) - q * q)) : B.at(0, h, 0, 0)[0]);
    // (a column's corner volute rolls out at the diagonal, under the abacus's horn: q and out alike)
    const cornerQ = round ? 0.98 * abacusOut - 0.18 * k : faceHalf + 0.05 * k;
    for (const s of [-1, 1]) {
      // the corner volute: from the caulicolus at the corner's leaf up under the abacus and rolled out under its horn
      const q0 = round ? s * 0.62 * k : s * (faceHalf - 0.3 * k);
      const cv = voluteCurve(q0, 1.75 * k, s * cornerQ, 2.28 * k, 0.42 * k, 1.5, s);
      const outAt = (q: number, h: number, f: number) => (round ? Math.max(bellOut(q, Math.min(h, 2.7 * k)) + 0.12 * k, f * cornerQ) : bellOut(q, Math.min(h, 2.7 * k)) + 0.12 * k + f * 0.22 * k);
      band(m, cv.map(([q, h, f]) => P(q, h, outAt(q, h, f))), F.n, 0.3 * k, 0.15 * k);
      // the helix: from the caulicolus toward the face's middle, rolled the other way under the flower
      const hv = voluteCurve(s * 0.42 * k, 1.85 * k, s * 0.3 * k, 2.4 * k, 0.24 * k, 1.3, -s);
      band(m, hv.map(([q, h]) => P(q, h, bellOut(q, Math.min(h, 2.7 * k)) + 0.1 * k)), F.n, 0.2 * k, 0.11 * k);
      // the caulicolus: a fluted stalk with its cup, between the upper leaves
      const qc = s * 0.5 * k, c0 = P(qc, 1.3 * k, bellOut(qc, 1.3 * k) + 0.06 * k), c1 = P(qc, 1.85 * k, bellOut(qc, 1.85 * k) + 0.14 * k);
      band(m, [c0, [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, (c0[2] + c1[2]) / 2], c1], F.n, 0.13 * k, 0.13 * k);
    }
    // the flower on the abacus's face
    const fl = ball(0.17 * k, 0, 7, 4);
    m.add(fl, matMul(matTranslate(...P(0, 3.0 * k, abacusOut + 0.03 * k)), matBasis(F.n, [0, 1, 0], F.t, [0, 0, 0]), matScale(0.55, 1, 1)));
  }
  return m;
}

/** How shut in each vertex of a carved capital is (occlusion.ts's sense: the travertine's soot and shade): the bell
 *  between the leaves deep, the leaves lighter as they stand out from it and toward their tips. `depth` gives a
 *  vertex's distance out from the bell, or NaN outside the capital. */
export function capitalSoot(positions: Float32Array, depth: (x: number, y: number, z: number) => number): Float32Array {
  const s = new Float32Array(positions.length / 3);
  for (let v = 0; v < s.length; v++) {
    const d = depth(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]);
    s[v] = Number.isNaN(d) ? 0 : Math.min(1, Math.max(0.05, 1.05 - d * 4.5));
  }
  return s;
}
