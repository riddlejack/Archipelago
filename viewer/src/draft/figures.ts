// FIGURES: men of marble and bronze over life size, as they stand before doors and sit in niches of the old squares. Of limbs that swell and narrow, for
// whoever looks at one from twenty metres knows a stack of boxes for what it is.
import type { Mesh } from './houses-mesh';

type V = readonly [number, number, number];
/** A limb: spots (along the wall, up, out) and how thick it is there, across and through. */
type Limb = readonly (readonly [number, number, number, number, number])[];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Bends a limb smoothly through its spots. */
function bent(p: Limb, each: number): Limb {
  const out: [number, number, number, number, number][] = [];
  for (let i = 0; i + 1 < p.length; i++) for (let s = 0; s < each; s++) {
    const t = s / each, a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    out.push([0, 1, 2, 3, 4].map((k) => { const v = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); return k > 2 ? Math.max(0.002, v) : v; }) as [number, number, number, number, number]);
  }
  return [...out, p[p.length - 1]];
}

/** Draws limbs; `at`: from their own measure into the world, which keeps angles and turns nothing inside out. */
function limbs(M: Mesh, all: readonly Limb[], at: (p: V) => V, kind: number, sides = 10, each = 3): void {
  const o = at([0, 0, 0]), way = (n: V): V => unit(sub(at(n), o));
  for (const raw of all) {
    const p = bent(raw, each), rows: number[][] = [];
    p.forEach((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = unit(cross(t, Math.abs(t[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])), fore = cross(side, t), row: number[] = [], thins = -(b[3] + b[4] - a[3] - a[4]) / 2 / (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1); // (it looks along the limb as far as that narrows)
      for (let k = 0; k < sides; k++) {
        const w = (k * 2 * Math.PI) / sides, c = Math.cos(w), s = Math.sin(w), r = unit([side[0] * c * q[4] + fore[0] * s * q[3], side[1] * c * q[4] + fore[1] * s * q[3], side[2] * c * q[4] + fore[2] * s * q[3]]), n = way(unit([r[0] + t[0] * thins, r[1] + t[1] * thins, r[2] + t[2] * thins]));
        const v = at([q[0] + side[0] * c * q[3] + fore[0] * s * q[4], q[1] + side[1] * c * q[3] + fore[1] * s * q[4], q[2] + side[2] * c * q[3] + fore[2] * s * q[4]]);
        row.push(M.corner(v[0], v[1], v[2], n[0], n[1], n[2], k * 0.1, v[1], kind, 0));
      }
      rows.push(row);
    });
    const P = (i: number): V => { const a = M.P.a, j = i * 3; return [a[j], a[j + 1], a[j + 2]]; }, N = (i: number): V => { const a = M.N.a, j = i * 3; return [a[j], a[j + 1], a[j + 2]]; };
    const tri = (a: number, b: number, c: number): void => { const n = cross(sub(P(b), P(a)), sub(P(c), P(a))), m = N(a), k = N(b), l = N(c); if (Math.hypot(...n) < 1e-7) return; const out = dot(n, [m[0] + k[0] + l[0], m[1] + k[1] + l[1], m[2] + k[2] + l[2]]) >= 0 ? 1 : -1; if (out * dot(n, m) < 26 * Math.hypot(...n)) return; /* (the crease of an elbow, which nobody sees) */ if (out > 0) M.tri(a, b, c); else M.tri(a, c, b); };
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < sides; k++) { const j = (k + 1) % sides, a = rows[i], b = rows[i + 1]; tri(a[k], a[j], b[j]); tri(a[k], b[j], b[k]); }
  }
}

const HERO: readonly Limb[] = [
  // the leg he stands on, and the one at rest
  [[0.055, 0.5, 0, 0.052, 0.062], [0.066, 0.4, 0.006, 0.05, 0.058], [0.064, 0.29, 0.008, 0.034, 0.038], [0.068, 0.21, -0.006, 0.036, 0.042], [0.066, 0.1, -0.004, 0.022, 0.026], [0.066, 0.035, -0.002, 0.024, 0.03], [0.068, 0.004, 0.004, 0.028, 0.034]],
  [[0.068, 0.018, -0.02, 0.022, 0.016], [0.07, 0.018, 0.03, 0.026, 0.017], [0.073, 0.012, 0.082, 0.028, 0.011], [0.074, 0.008, 0.1, 0.012, 0.006]],
  [[-0.055, 0.49, 0, 0.052, 0.06], [-0.08, 0.39, 0.026, 0.049, 0.055], [-0.1, 0.285, 0.045, 0.033, 0.037], [-0.112, 0.2, 0.02, 0.035, 0.041], [-0.12, 0.095, -0.004, 0.022, 0.025], [-0.122, 0.035, -0.008, 0.023, 0.028], [-0.122, 0.004, -0.004, 0.027, 0.032]],
  [[-0.12, 0.018, -0.024, 0.022, 0.016], [-0.13, 0.018, 0.024, 0.026, 0.017], [-0.143, 0.012, 0.072, 0.028, 0.011], [-0.148, 0.008, 0.09, 0.012, 0.006]],
  // hips, waist, chest, shoulders
  [[0.004, 0.455, 0, 0.05, 0.045], [0.004, 0.5, -0.004, 0.094, 0.066], [0.006, 0.55, 0, 0.083, 0.057], [0.004, 0.61, 0.004, 0.073, 0.05], [-0.002, 0.69, 0.006, 0.097, 0.064], [-0.006, 0.755, 0.002, 0.112, 0.064], [-0.006, 0.805, -0.006, 0.098, 0.05], [-0.004, 0.835, -0.008, 0.045, 0.036], [-0.002, 0.85, -0.006, 0.026, 0.028]],
  [[-0.002, 0.83, -0.006, 0.032, 0.032], [0, 0.865, 0.002, 0.027, 0.03], [0.004, 0.882, 0.006, 0.03, 0.034]],
  // the head, turned a little, and his hair
  [[0.008, 0.862, 0.022, 0.012, 0.014], [0.008, 0.88, 0.018, 0.028, 0.032], [0.009, 0.91, 0.01, 0.037, 0.045], [0.009, 0.945, 0.004, 0.043, 0.05], [0.008, 0.975, -0.002, 0.04, 0.046], [0.007, 0.996, -0.004, 0.018, 0.022]],
  [[0.007, 0.9, -0.028, 0.034, 0.026], [0.006, 0.945, -0.022, 0.05, 0.042], [0.006, 0.98, -0.008, 0.045, 0.046], [0.006, 1.004, -0.004, 0.02, 0.022]],
  // an arm that hangs, and one that holds what lies over his shoulder
  [[0.055, 0.81, -0.006, 0.02, 0.034], [0.1, 0.795, -0.004, 0.04, 0.042], [0.127, 0.75, -0.004, 0.034, 0.037], [0.137, 0.66, -0.012, 0.027, 0.03], [0.143, 0.61, -0.012, 0.024, 0.026], [0.146, 0.54, 0.004, 0.024, 0.025], [0.144, 0.46, 0.016, 0.015, 0.018], [0.14, 0.43, 0.02, 0.018, 0.024], [0.136, 0.385, 0.022, 0.008, 0.014]],
  [[-0.06, 0.81, -0.006, 0.02, 0.034], [-0.108, 0.795, -0.004, 0.04, 0.042], [-0.137, 0.745, 0, 0.034, 0.037], [-0.158, 0.665, 0.022, 0.027, 0.03], [-0.162, 0.635, 0.034, 0.024, 0.026], [-0.147, 0.69, 0.066, 0.024, 0.024], [-0.112, 0.77, 0.072, 0.016, 0.017], [-0.094, 0.8, 0.066, 0.02, 0.015], [-0.082, 0.82, 0.05, 0.01, 0.01]],
  // the stump he leans at
  [[0.115, 0, -0.05, 0.05, 0.042], [0.105, 0.12, -0.05, 0.038, 0.034], [0.1, 0.27, -0.045, 0.03, 0.028], [0.1, 0.3, -0.045, 0.006, 0.006]],
];
/** A pope on his chair, blessing with a hand held high. */
const POPE: readonly Limb[] = [
  [[0, 0, 0.12, 0.3, 0.22], [0, 0.12, 0.13, 0.27, 0.2], [0, 0.3, 0.12, 0.22, 0.17], [0, 0.42, 0.08, 0.2, 0.17], [0, 0.47, 0.02, 0.17, 0.12]],
  [[-0.11, 0.02, 0.24, 0.09, 0.09], [-0.11, 0.22, 0.23, 0.075, 0.075], [-0.1, 0.38, 0.2, 0.08, 0.08], [-0.08, 0.45, 0.06, 0.09, 0.08]], [[0.11, 0.02, 0.24, 0.09, 0.09], [0.11, 0.22, 0.23, 0.075, 0.075], [0.1, 0.38, 0.2, 0.08, 0.08], [0.08, 0.45, 0.06, 0.09, 0.08]],
  [[0, 0.36, -0.02, 0.2, 0.14], [0, 0.48, -0.02, 0.17, 0.13], [0, 0.6, -0.01, 0.185, 0.13], [0, 0.69, -0.02, 0.16, 0.11], [0, 0.735, -0.02, 0.07, 0.07], [0, 0.75, -0.01, 0.045, 0.045]],
  [[0, 0.735, 0.03, 0.02, 0.02], [0, 0.755, 0.02, 0.045, 0.05], [0, 0.8, 0.01, 0.052, 0.06], [0, 0.835, 0, 0.055, 0.06], [0, 0.88, -0.005, 0.062, 0.062], [0, 0.93, -0.005, 0.05, 0.05], [0, 0.98, -0.005, 0.022, 0.022], [0, 1, -0.005, 0.006, 0.006]],
  [[-0.08, 0.68, -0.015, 0.05, 0.07], [-0.15, 0.665, -0.01, 0.07, 0.075], [-0.24, 0.6, 0.05, 0.065, 0.07], [-0.29, 0.6, 0.12, 0.055, 0.06], [-0.3, 0.7, 0.18, 0.045, 0.05], [-0.295, 0.77, 0.2, 0.022, 0.022], [-0.29, 0.83, 0.21, 0.024, 0.014], [-0.288, 0.875, 0.215, 0.008, 0.006]],
  [[0.08, 0.68, -0.015, 0.05, 0.07], [0.15, 0.665, -0.01, 0.07, 0.075], [0.22, 0.56, 0.02, 0.062, 0.07], [0.23, 0.5, 0.08, 0.055, 0.06], [0.2, 0.48, 0.19, 0.04, 0.04], [0.19, 0.48, 0.24, 0.02, 0.02]],
];

/** One of them on its spot, `high` metres; along the wall it stands before is (dx, dz), and it looks away from it. `turn` -1: the other way round. */
export function figure(M: Mesh, who: 'hero' | 'pope', x: number, z: number, y: number, dx: number, dz: number, high: number, kind: number, turn = 1, fine = true): void {
  limbs(M, who === 'hero' ? HERO : POPE, ([u, v, o]) => [x + (dx * u * turn - dz * o) * high, y + v * high, z + (dz * u * turn + dx * o) * high], kind, fine ? 12 : 7, fine ? 3 : 2);
}
