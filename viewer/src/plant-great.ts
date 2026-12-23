// Herbs whose every leaf is a great one: bananas, gingers, heliconias, taros, hogweeds. A leaf is a picture out of the library
// (library/make/brush.py) bent along its own arc and folded at its rib; a plan says how a kind holds them. Lengths are shares of its height.
import { Vector3 } from 'three/webgpu';
import { mulberry } from './noise';
import { onSheet as onCell } from './plant-sheet';
import { GOLDEN, Plant, UP, mixed, scale, type C3 } from './plant-body';

export interface Great {
  stems: number; /** how far apart they stand */ spread: number; /** how thick one is */ stem: number; /** how much they lean out */ lean?: number;
  /** where on its stem the first and the last leaf spring; how many; in two ranks, or all round */
  bare: number; top: number; leaves: number; ranked?: boolean;
  /** a leaf: its blade's length, half its breadth as a share of that, its stalk as a share of it too */
  len: number; half: number; stalk: number;
  /** how steeply it rises at first, radians; how far it bends over; how level a blade is held on its stalk */
  up: number; droop: number; flat?: number;
}

/** One plant, H metres tall. `cells`: a leaf, a leaf more worn, and its flowers if there is a picture of them; `bloom`: how long those are, metres, and on how many stems. */
export function great(seed: number, leaf: C3, petal: C3 | null, cells: readonly number[], o: Great, H: number, bloom?: { len: number; share: number; spike?: boolean }): Plant {
  const r = mulberry(seed), g = new Plant(), V = Vector3, green = scale(leaf, Math.min(1, 0.14 / leaf[1])), a0 = r() * 6.283;
  for (let s = 0; s < o.stems; s++) {
    const a = a0 + (s / o.stems) * 6.283 + r() * 0.7, off = s || o.stems > 3 ? o.spread * (0.5 + r() * 0.6) : 0, k = s ? 0.72 + r() * 0.3 : 1, lean = (o.lean ?? 0.08) * (0.4 + r());
    const foot = new V(Math.cos(a) * off, 0, Math.sin(a) * off), tall = Math.max(o.top, 0.02) * k;
    const stem = (t: number) => new V(foot.x + Math.cos(a) * lean * tall * t * t, tall * t - 0.02 * (1 - t), foot.z + Math.sin(a) * lean * tall * t * t);
    if (o.top > 0.08) {
      g.group(0.02 * s, foot);
      g.tube([0, 0.35, 0.7, 1].map(stem), o.stem * k, o.stem * k * 0.45, o.stem > 0.02 ? 7 : 4, mixed(scale(green, 0.95), [.13, .12, .05], 0.35), -0.6);
    }
    const rank = r() * 3.14;
    for (let i = 0; i < o.leaves; i++) {
      const q = o.leaves > 1 ? i / (o.leaves - 1) : 0.5, t = o.bare / Math.max(o.top, 1e-3) * (1 - q) + q, b = o.ranked ? rank + (i % 2) * 3.1416 + (r() - 0.5) * 0.35 : i * GOLDEN + a0 + s + (r() - 0.5) * 0.4;
      // the newest stand nearly upright, the oldest hang; the lowest and the last of a cane are its shortest
      const size = k * o.len * (0.82 + r() * 0.3) * (o.ranked && o.leaves > 6 ? 0.62 + 0.38 * Math.sin(3.14 * (0.12 + 0.76 * q)) : 1), up = o.up + (q - 0.5) * (o.ranked && o.leaves > 6 ? 0.25 : 0.6) + (r() - 0.5) * 0.16, droop = o.droop * (1.25 - 0.5 * q) * (0.8 + r() * 0.5);
      const d = new V(Math.cos(b), 0, Math.sin(b)), side = new V(-d.z, 0, d.x), at = stem(Math.min(1, t)), stalk = size * o.stalk, worn = r() < 0.5 - 0.35 * q, tone = 0.80 + r() * 0.34, old = q < 0.3 && r() < 0.22;
      let way = up;
      const step = (len: number) => { at.addScaledVector(d, Math.cos(way) * len).addScaledVector(UP, Math.sin(way) * len); return at.clone(); };
      g.group(0.03 + 0.25 * r(), at.clone());
      if (o.stalk > 0.05) {
        const path = [at.clone()];
        for (let n = 0; n < 3; n++) { way -= droop * 0.12; path.push(step(stalk / 3)); }
        g.tube(path, o.stem * k * (o.top > 0.3 ? 0.35 : 0.5), size * 0.011, 4, scale(green, 1.1), -0.7);
      }
      way = way * (1 - (o.flat ?? 0)) - (o.flat ?? 0) * 0.15;
      const rows = size * H > 0.5 ? 7 : o.leaves * o.stems > 60 ? 3 : 5, half = size * o.half, roll = (r() - 0.5) * 0.5, sway = (r() - 0.5) * 0.5, before: number[][] = [];
      for (let n = 0; n <= rows; n++) {
        const f = n / rows, across = side.clone().addScaledVector(d, sway * f * 0.3).normalize(), face = new V(-Math.sin(way) * d.x, Math.cos(way), -Math.sin(way) * d.z), lift = o.flat ? 0.10 : 0.34 - 0.30 * f;
        const c = scale(old ? mixed(green, [.24, .19, .055], 0.75) : green, tone * (0.86 + 0.24 * f), (r() - 0.5) * 0.05), open = 0.42 + 0.5 * Math.min(1, at.y) + 0.08 * f;
        const row = [-1, 0, 1].map((e) => {
          const p = at.clone().addScaledVector(across, e * half).addScaledVector(face, e ? half * (lift + e * roll * f) : 0);
          return g.vert(p.x, p.y, p.z, face.clone().addScaledVector(across, -e * (lift + 0.25)).normalize(), ...onCell(cells[worn ? 1 : 0], e, f), c, Math.min(1, open));
        });
        before.push(row);
        if (n) for (const e of [0, 1]) { const w = before[n - 1]; g.tri(w[e], w[e + 1], row[e + 1], w[e], row[e + 1], row[e]); }
        way -= (droop / rows) * (0.4 + 1.2 * f);
        if (n < rows) step(size / rows);
      }
    }
    if (petal && bloom && cells[2] !== undefined && r() < bloom.share) {
      const top = stem(1), l = bloom.len / H, dir = new V(Math.cos(a) * 0.15, 1, Math.sin(a) * 0.15).normalize(), c = scale(petal, 0.55 + r() * 0.25), high = o.top < 0.5 ? 0.75 * k : top.y + 0.05, on = new V(top.x, high, top.z);
      g.group(0.05, on);
      g.tube([top, on.clone().addScaledVector(dir, l * 0.1)], 0.006, 0.005, 4, scale(green, 0.9), -0.8);
      for (let q = 0; q < 2; q++) { const w = q * 1.571 + a; g.card(on, dir.clone().multiplyScalar(l), new V(Math.cos(w), 0, Math.sin(w)).multiplyScalar(l * 0.5), cells[2], UP, c, 0.95, c, 1); }
      if (!bloom.spike) g.card(on.clone().add(new V(-l / 2, l * 0.62, 0)), new V(l, 0, 0), new V(0, 0, l / 2), cells[2], UP, c, 1, c, 1);
    }
  }
  return g;
}
