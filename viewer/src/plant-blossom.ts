// Flowers that are looked at one by one, built petal by petal: full roses and wild ones, hibiscus, and round heads of many
// small flowers. A picture of a rose stood on its twig as a flat red disc from every side but one.
import * as THREE from 'three/webgpu';
import { GOLDEN, Plant, UP, V, dirOn, gauss, mixed, petal, scale, type C3, type R } from './plant-body';
import { FLORETS, HEADS, MOPHEAD, PETAL, ROSE } from './plant-sheet';

export const FADED: C3 = [.72, .67, .55];
export type Blossom = 'rose' | 'briar' | 'hibiscus' | 'head';

/** Where a flower sits: its middle, the way it faces, and two directions across that. */
interface Seat { at: THREE.Vector3; dir: THREE.Vector3; x: THREE.Vector3; z: THREE.Vector3; sky: number }

/** One petal, bent round the flower's middle as if cut from a cup: `rows` from its foot to its rim, each how far out, how high, how wide to either side. */
function leafOf(g: Plant, s: Seat, turn: number, rows: readonly (readonly [number, number, number])[], foot: C3, rim: C3, deep: number): void {
  const m = rows.length - 1, p = new V(), n = new V(), out = new V();
  let last: number[] | null = null;
  rows.forEach(([q, h, w], i) => {
    const t = i / m, [a, b] = [rows[Math.max(0, i - 1)], rows[Math.min(m, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lean = (b[0] - a[0]) / l, wide = Math.min(1.25, w / Math.max(q, 1e-4));
    const row = [-1, 0, 1].map((e) => {
      const v = turn + e * wide;
      out.set(0, 0, 0).addScaledVector(s.x, Math.cos(v)).addScaledVector(s.z, Math.sin(v));
      p.copy(s.at).addScaledVector(out, q).addScaledVector(s.dir, h);
      n.copy(s.dir).multiplyScalar(0.35 + 0.65 * lean).addScaledVector(out, 0.9 * (1 - Math.abs(lean)) + 0.15).normalize();
      return g.petalAt(p, n, e, t, mixed(foot, rim, t), s.sky * (deep + (1 - deep) * t), PETAL);
    });
    if (last) for (const k of [0, 1]) g.tri(last[k], last[k + 1], row[k + 1], last[k], row[k + 1], row[k]);
    last = row;
  });
}

/** Out and up along a petal that leaves the middle at `a` and ends at `b` (0 is straight up, 1.57 lies flat): its rows for `leafOf`. */
const curve = (foot: number, a: number, b: number, len: number, wide: number, steps: 1 | 2): [number, number, number][] => {
  const rows: [number, number, number][] = [[foot, 0, wide * 0.5]];
  if (steps === 2) rows.push([foot + Math.sin(a) * len * 0.55, Math.cos(a) * len * 0.55, wide]);
  const [q, h] = rows[rows.length - 1], l = steps === 2 ? len * 0.45 : len;
  rows.push([Math.max(foot * 0.4, q + Math.sin(b) * l), h + Math.cos(b) * l, wide * 0.92]);
  return rows;
};

/** A full rose: petals in a spiral, the outer ones laid open and curled back at the rim, the inner ones still wrapped round each other. */
function rose(g: Plant, s: Seat, rad: number, c: C3, rank: number, r: R): void {
  const n = 21, open = r() < 0.2 ? 0.25 + r() * 0.2 : 0.62 + r() * 0.34, spin = r() * 6.283;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = 1 - t, a = (0.10 + 0.98 * u ** 1.2) * open, b = (-0.35 + 1.95 * u ** 1.1) * open - (open < 0.5 ? 0.35 * t : 0), len = rad * (0.78 + 0.36 * u) * (0.94 + r() * 0.12);
    // light comes through the rims and is lost between the petals: the middle is the deepest of its colour
    const hue = scale(c, (0.80 + 0.34 * u) * (0.92 + r() * 0.16), (r() - 0.5) * 0.06);
    g.group(rank * (i < 5 ? 0.3 : 0.4 + 0.6 * ((i * 0.618) % 1)), s.at);
    leafOf(g, s, spin + i * GOLDEN, curve(rad * (0.07 + 0.10 * u), a, b, len, rad * (0.34 + 0.28 * u), i < 10 ? 2 : 1), scale(hue, 0.26), scale(hue, 1.04), 0.30 + 0.25 * u);
  }
  // what is seen between them, and all of it from far off
  for (const [see, y] of [[s.dir, s.x], [s.x, s.dir], [s.z, s.dir]]) {
    const k = rad * (see === s.dir ? 0.62 : 0.40) * Math.min(1, open + 0.2);
    g.group(rank * 0.2, s.at);
    g.card(s.at.clone().addScaledVector(s.dir, rad * 0.38).addScaledVector(y, -k), y.clone().multiplyScalar(2 * k), y.clone().cross(see).multiplyScalar(k), ROSE, s.dir.clone().add(UP).normalize(), scale(c, 0.62), 0.3 + 0.5 * s.sky, scale(c, 0.72), 0.7);
  }
}

/** A flower of five petals round what stands in its middle: the wild rose's yellow ring, the hibiscus's long column. */
function five(g: Plant, s: Seat, rad: number, c: C3, rank: number, r: R, column: boolean): void {
  const spin = r() * 6.283, open = 0.8 + r() * 0.3;
  for (let i = 0; i < 5; i++) {
    const hue = scale(c, 0.92 + r() * 0.16, (r() - 0.5) * 0.05);
    g.group(rank * (0.3 + i * 0.1), s.at);
    leafOf(g, s, spin + i * 1.2566 + (r() - 0.5) * 0.12, curve(rad * 0.05, (column ? 0.85 : 1.05) * open, (column ? 1.45 : 1.25) * open, rad, rad * 0.60, 2), column ? [c[0] * 0.35 + 0.02, c[1] * 0.10, c[2] * 0.14] : mixed(scale(c, 0.8), [.5, .48, .30], 0.35), scale(hue, 1.08), 0.6);
  }
  g.group(rank * 0.35, s.at);
  if (column) {
    const way = s.dir.clone().addScaledVector(s.x, 0.18 * Math.cos(spin)).addScaledVector(s.z, 0.18 * Math.sin(spin)).normalize();
    g.tube([s.at.clone(), s.at.clone().addScaledVector(way, rad * 1.05)], rad * 0.035, rad * 0.03, 3, mixed(c, [.45, .30, .10], 0.4), s.sky);
    g.card(s.at.clone().addScaledVector(way, rad * 0.65), way.clone().multiplyScalar(rad * 0.45), s.x.clone().multiplyScalar(rad * 0.12), HEADS, s.dir, [.50, .34, .05], s.sky);
  } else g.card(s.at.clone().addScaledVector(s.dir, rad * 0.16).addScaledVector(s.x, -rad * 0.30), s.x.clone().multiplyScalar(rad * 0.60), s.z.clone().multiplyScalar(rad * 0.30), HEADS, s.dir, [.52, .36, .05], s.sky);
}

/** A round head of small flowers, `rad` metres from its middle to its edge, facing `dir`: a hydrangea's, a geranium's. `c` as petals wear it. */
export function head(g: Plant, at: THREE.Vector3, dir: THREE.Vector3, rad: number, c: C3, sky: number, rank: number, r: R, n = 15, core = rank * 0.2, squat = 1): void { // `squat`: how high it is for its width

  const x = new V(1, 0, 0).cross(dir).normalize(), z = dir.clone().cross(x), spin = r() * 6.283, d = new V();
  // its inside, seen between the clusters, and all of it from far off
  for (const [see, y] of [[x.clone().multiplyScalar(Math.cos(spin)).addScaledVector(z, Math.sin(spin)), dir.clone()], [x.clone().multiplyScalar(-Math.sin(spin)).addScaledVector(z, Math.cos(spin)), dir.clone()], [dir.clone(), x.clone()]]) {
    const k = rad * 0.92, w = y.clone().cross(see).multiplyScalar(k), up = see === dir || y.dot(dir) < 0.5 ? k : k * squat;
    g.group(core, at);
    g.card(at.clone().addScaledVector(y, -up), y.clone().multiplyScalar(2 * up), w, MOPHEAD, d.copy(dir).add(UP).normalize().clone(), scale(c, 0.80), 0.42 + 0.5 * sky, scale(c, 1.02), 0.8);
  }
  for (let i = 0; i < n; i++) {
    const v = 1 - (i + 0.35) * (1.42 / n), s = Math.sqrt(1 - v * v), a = i * GOLDEN + spin;
    d.set(0, 0, 0).addScaledVector(dir, v).addScaledVector(x, s * Math.cos(a)).addScaledVector(z, s * Math.sin(a)).normalize();
    const face = d.clone().add(dirOn(r).multiplyScalar(0.22)).normalize(), mid = at.clone().addScaledVector(d, rad * (0.80 + r() * 0.16)).addScaledVector(dir, (squat - 1) * 0.88 * rad * v), up = dirOn(r).cross(face).normalize(), half = rad * (0.60 + r() * 0.12), side = up.clone().cross(face).multiplyScalar(half);
    // the middle of a head opens last and fades last
    const tone = r() < 0.02 ? mixed(c, [.36, .25, .13], 0.4 + r() * 0.3) : mixed(c, scale(petal(FADED), 1.02), Math.max(0, gauss(r) * 0.03 + 0.03 * s)); // (and here and there one is brown)
    g.group(rank * (0.35 + 0.65 * ((i * 0.618) % 1)), at);
    g.card(mid.addScaledVector(up, -half), up.multiplyScalar(2 * half), side, FLORETS, face, scale(tone, 0.86 + r() * 0.24, (r() - 0.5) * 0.04), (0.42 + 0.58 * sky) * (0.72 + 0.28 * d.y), undefined, 1);
  }
}

/** One flower of a garden bush, `rad` metres from its middle to its rim, facing `dir`. */
export function blossom(g: Plant, kind: Blossom, at: THREE.Vector3, dir: THREE.Vector3, rad: number, c: C3, sky: number, rank: number, r: R): void {
  if (kind === 'head') return head(g, at, dir, rad, c, sky, rank, r, 8);
  const x = new V(1, 0, 0).cross(dir).normalize(), s: Seat = { at, dir, x, z: dir.clone().cross(x), sky: 0.42 + 0.58 * sky };
  if (kind === 'rose') rose(g, s, rad, c, rank, r); else five(g, s, rad, c, rank, r, kind === 'hibiscus');
}
