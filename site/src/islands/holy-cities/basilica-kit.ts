// St Peter's below the dome: the tools basilica.ts and basilica-front.ts are cut with. The basilica's own frame
// (its axis is not quite the square's), a wall standing on any line on plan with square openings left out and
// their reveals built (ribbon), how a run of wall is divided into bays, and the repeated pieces: the giant order's
// pilaster and column with their bases and capitals as turned profiles, a small column, a baluster, the small
// lantern cupola. Sources and what is estimated: basilica.ts; the figures are in figures.ts.

import { AXIS_BEARING, DOME_AXIS, FLOOR_Y } from './frame';
import { Mesh, Path2, awayFrom, box, lathe, lerp, matBasis, matMul, matRotY, matTranslate, prism, sweepPlan, type Mat4, type P2, type V3 } from './geom';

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
export function ribbon(run: Run, y0: number, y1: number, holes: Hole[], stone: Mesh, dark: Mesh, depth = 0.8): void {
  const hs = holes.filter((h) => h.s1 > h.s0 && h.s0 > 1e-3 && h.s1 < run.L - 1e-3 && h.y0 >= y0 - 1e-6 && h.y1 <= y1 + 1e-6);
  // (cut to cells of at most 2.4 by 1.7 m, so that what is reckoned per vertex, the stone's shelter, has somewhere to lie)
  const ss = finer(cuts([...run.S, ...hs.flatMap((h) => [h.s0, h.s1])]), 2.4);
  const ys = finer(cuts([y0, y1, ...hs.flatMap((h) => [h.y0, h.y1])]), 1.7);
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
function orderTemplate(H: number): { base: P2[]; y0: number; y1: number; bell: P2[]; abacus: [number, number]; k: number } {
  const k = H / 27.48;
  const base = new Path2(0.27 * k, 0.62 * k).round(0.14 * k, 0.32 * k, 5).round(-0.07 * k, 0.2 * k, 3).to(0.22 * k, 1.14 * k).round(0.1 * k, 0.22 * k, 4).to(0.09 * k, 1.36 * k).by(0, 0.07 * k).quarter(-0.09 * k, 0.14 * k, 'h', 3);
  const y0 = 1.57 * k, y1 = H - 3.25 * k;
  // (out from the shaft's surface at its head, up from the astragal's foot)
  const bell: P2[] = [[0, 0], [0.09, 0.07], [0.09, 0.15], [0.02, 0.2], [0.05, 0.45], [0.16, 0.8], [0.26, 1.0], [0.3, 1.1], [0.25, 1.2], [0.2, 1.3], [0.27, 1.65], [0.4, 1.93], [0.47, 2.07], [0.41, 2.18], [0.42, 2.4], [0.64, 2.72]];
  return { base: base.pts, y0, y1, bell: bell.map(([o, y]) => [o * k, y1 + y * k] as P2), abacus: [y1 + 2.74 * k, H], k };
}

/** The giant pilaster: a plinth and its Attic base, the shaft standing `proj` off the wall, the capital's bell and
 *  the abacus over it. Built with the wall behind x = 0 and its width along z. */
export function pilaster(w: number, H: number, proj: number): Mesh {
  const t = orderTemplate(H), k = t.k, hw = w / 2;
  const prof: P2[] = [[0.42 * k, 0], [0.42 * k, 0.62 * k], ...t.base, [0, t.y1], ...t.bell.slice(1)];
  const m = awayFrom(sweepPlan(prof, [[0, -hw], [proj, -hw], [proj, hw], [0, hw]]), [-1, H / 2, 0]);
  const a = 0.74 * k;
  m.add(box(0, t.abacus[0], -hw - a, proj + a, H, hw + a, ['x-', 'y+']));
  return m;
}

/** A column of the giant order: the square plinth and the Attic base, the shaft with its entasis (straight for a
 *  third, then drawn in to 0.86 of the foot's diameter), the astragal, the capital's bell and its abacus, whose
 *  four sides bow in between its horns. `d` across at the foot, `H` high over all. */
export function column(d: number, H: number, segments = 20): Mesh {
  const r = d / 2, t = orderTemplate(H), k = t.k, rTop = r * 0.86;
  const prof: P2[] = t.base.map(([o, y]) => [r + o, y] as P2);
  for (let q = 0; q <= 8; q++) { const u = q / 8; prof.push([r - (r - rTop) * Math.pow(Math.max(0, (u - 0.33) / 0.67), 1.8), lerp(t.y0, t.y1, u)]); }
  for (const [o, y] of t.bell.slice(1)) prof.push([rTop + o, y]);
  const m = lathe(prof, { segments, crease: 40 });
  const pl = r + 0.42 * k;
  m.add(box(-pl, 0, -pl, pl, 0.62 * k, pl, ['y-']));
  // the abacus: a square of half-side a whose sides bow in by b, its horns cut short
  const a = rTop + 0.52 * k, b = 0.14 * k, horn = rTop + 0.86 * k, poly: P2[] = [];
  for (let q = 0; q < 40; q++) {
    const f = (q / 40) * 2 * Math.PI, local = ((f + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4;
    const R = Math.min(horn, a / Math.cos(local) - b * Math.cos(2 * local));
    poly.push([R * Math.cos(f), R * Math.sin(f)]);
  }
  m.add(prism(poly, [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], t.abacus[0], H, { back: true, crease: 50 }));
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
