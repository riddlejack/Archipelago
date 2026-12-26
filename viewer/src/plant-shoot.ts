// What grows, grows from shoots: a stem that wanders toward the light or bows under its own weight, thinner the farther it goes, that
// parts into others of its kind, and bears its leaves one by one to either side. Young trees, bamboo and the canes of a vine are all that.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { GOLDEN, Plant, UP, V, dirOn, gauss, mixed, scale, type C3, type R } from './plant-body';
import type { Grown } from './plant-bush';
import { BARK, CANE, LANCE, LOBED, OVATE, SOLID } from './plant-sheet';

type P3 = THREE.Vector3;

/** Where a shoot goes that leaves `from` that `way`: `sag` is how far its tip has come down, as a share of its length (below 0 it turns up), `crook` how far it strays, `zig` the kink at each of its joints. */
export function trail(r: R, from: P3, way: P3, len: number, n: number, { sag = 0, crook = 0, zig = 0 } = {}): P3[] {
  const side = new V().crossVectors(way, UP), a = r() * 6.283, stray = dirOn(r);
  if (side.lengthSq() < 0.01) side.set(Math.cos(a), 0, Math.sin(a));
  side.normalize();
  stray.addScaledVector(way, -stray.dot(way));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return from.clone().addScaledVector(way, len * t).addScaledVector(UP, -sag * len * t * t).addScaledVector(stray, crook * len * Math.sin(t * 2.6)).addScaledVector(side, i && i < n ? zig * len * (i & 1 ? 1 : -1) : 0);
  });
}

/** The place at `t` of a path, 0 to 1, and which way it goes there. */
export function along(path: P3[], t: number): { at: P3; way: P3 } {
  const k = Math.min(0.9999, Math.max(0, t)) * (path.length - 1), i = Math.floor(k);
  return { at: path[i].clone().lerp(path[i + 1], k - i), way: path[i + 1].clone().sub(path[i]).normalize() };
}

/** What a shoot bears: `n` leaves from `t0` of its length to its end, by turns to one side and the other, each `long` metres and `half` that share of it to a side. */
interface Leaves { n: number; t0: number; long: number; half: number; cell: number; hue: (k: number) => C3; sky: number; /** how far they stand off the shoot, 0 along it to 1 square to it */ off?: number; /** how far they hang */ hang?: number; stalk?: number; ranks?: readonly [number, number]; fold?: number; curl?: number; /** so small that one flat piece will do */ plain?: boolean }
export function bear(g: Plant, r: R, path: P3[], o: Leaves): void {
  const [lo, hi] = o.ranks ?? [0.05, 0.999], off = o.off ?? 0.8, hang = o.hang ?? 0.3;
  for (let k = 0; k < o.n; k++) {
    const last = k === o.n - 1, { at, way } = along(path, o.t0 + (1 - o.t0) * (last ? 1 : (k + 0.2 + r() * 0.5) / o.n)), side = new V().crossVectors(way, UP);
    if (side.lengthSq() < 0.02) side.copy(dirOn(r).setY(0));
    side.normalize().multiplyScalar(k & 1 ? 1 : -1);
    const out = way.clone().multiplyScalar(last ? 1 : 1.15 - off).addScaledVector(side, last ? 0 : off).addScaledVector(UP, -hang * (0.5 + r())).add(dirOn(r).multiplyScalar(0.22)).normalize(), l = o.long * (0.68 + r() * 0.5) * (last ? 0.85 : 1);
    g.group(lo + (hi - lo) * ((k * 0.618 + r() * 0.3) % 1), at);
    if (o.plain) { g.card(at, out.clone().multiplyScalar(l), new V().crossVectors(out, UP).normalize().add(dirOn(r).multiplyScalar(0.3)).multiplyScalar(l * o.half), o.cell, UP.clone().add(dirOn(r).multiplyScalar(0.5)).normalize(), o.hue(k), o.sky, undefined, 0.8); continue; }
    g.leaf(at.addScaledVector(out, o.stalk ?? 0), out, UP.clone().add(dirOn(r).multiplyScalar(0.5)).normalize(), l, o.half, o.cell, o.hue(k), o.sky, o.fold ?? 0.2 + r() * 0.35, (o.curl ?? 0.10) * (0.4 + r()));
  }
}

const BARE: C3 = [.078, .064, .048];

/** A young tree in the shade of old ones: a thin stem that leans and wanders, parts in two above the middle, and holds its few branches out and up to the light, each of them forked. `lobed`: its parents' leaves have points. */
export function sapling(seed: number, leaf: C3, H: number, lobed: boolean): Grown {
  const r = mulberry(seed), g = new Plant(), base = 0.0032 + 0.0040 * H, wood = scale(BARE, 0.85 + r() * 0.4), long = lobed ? 0.088 : 0.082, cell = lobed ? LOBED : OVATE, half = lobed ? 0.5 : 0.31;
  const lean = dirOn(r).setY(0).multiplyScalar(0.16).add(UP).normalize(), stem = trail(r, new V(0, -0.04, 0), lean, H * 0.96, 9, { crook: 0.05, zig: 0.006 });
  const tips: { p: P3; len: number }[] = [], size = Math.min(1, 0.6 + 0.4 * H);
  const hue = (t: number): C3 => { const q = r(); return scale(q < 0.06 ? mixed(leaf, [.20, .15, .035], 0.5) : leaf, (0.70 + r() * 0.5) * (0.72 + 0.4 * t), (r() - 0.5) * 0.12); };
  /** wood of a shoot, thick at its foot, and its leaves; `deep` counts how often it has forked */
  const grow = (path: P3[], thick: number, rank: number, deep: number, high: number): void => {
    const m = path.length - 1, len = path.reduce((s, p, i) => (i ? s + p.distanceTo(path[i - 1]) : 0), 0);
    g.group(rank, path[0]);
    g.limb(path, path.map((_, i) => thick * (1 - 0.72 * (i / m))), deep > 1 ? 3 : 4, scale(wood, 0.8 + r() * 0.4), -0.65, SOLID);
    const n = Math.max(3, Math.round(len / (0.040 * size)));
    bear(g, r, path, { n, t0: deep > 1 ? 0.12 : 0.36, long: long * size, half, cell, hue: () => hue(high), sky: 0.55 + 0.45 * high, off: 0.78, hang: 0.28, stalk: 0.014, ranks: [0.10, 0.999], curl: 0.12 });
    tips.push({ p: path[m].clone(), len: 0.07 });
    if (deep >= 2 || len < 0.16) return;
    const forks = 1 + Math.round(len / 0.22 + r() * 0.6);
    for (let k = 0; k < forks; k++) {
      const { at, way } = along(path, 0.28 + (0.55 * (k + r() * 0.6)) / forks), out = new V().crossVectors(way, UP).normalize().multiplyScalar(k & 1 ? 1 : -1);
      grow(trail(r, at, way.clone().addScaledVector(out, 0.75 + r() * 0.3).addScaledVector(UP, gauss(r) * 0.18).normalize(), len * (0.34 + r() * 0.24), 3, { sag: 0.10, zig: 0.02 }), thick * 0.55, Math.min(0.6, rank + 0.12 + r() * 0.2), deep + 1, high);
    }
  };
  g.group(0, stem[0]);
  g.limb(stem, stem.map((_, i) => base * (1.12 - 0.86 * (i / 9)) * (i ? 1 : 1.25)), 6, wood, -0.6, BARK, (i, s) => 0.86 + 0.3 * ((i * 0.37 + s * 0.618) % 1));
  // the leader has a rival: that is how a stem in the shade forks
  const twin = along(stem, 0.52 + r() * 0.16), a0 = r() * 6.283;
  grow(trail(r, twin.at, twin.way.clone().add(new V(Math.cos(a0) * 0.5, 0.1, Math.sin(a0) * 0.5)).normalize(), H * (0.30 + r() * 0.12), 5, { sag: -0.10, crook: 0.05, zig: 0.012 }), base * 0.52, 0.02, 1, 0.9);
  grow(stem.slice(6), base * 0.42, 0.02, 1, 1);
  const n = Math.round(6 + 2.2 * H + r() * 2);
  for (let i = 0; i < n; i++) {
    const t = 0.26 + 0.60 * ((i + r() * 0.7) / n), { at } = along(stem, t), a = a0 + 2.2 + i * GOLDEN + gauss(r) * 0.4, out = new V(Math.cos(a), 0.34 + 0.55 * t + gauss(r) * 0.2, Math.sin(a)).normalize(), len = H * (0.15 + 0.26 * (1 - t) + 0.06 * r()) * (r() < 0.2 ? 0.5 : 1);
    grow(trail(r, at, out, len, 5, { sag: gauss(r) * 0.10 - 0.02, crook: 0.05, zig: 0.014 }), base * (0.50 - 0.22 * t), 0.04 + r() * 0.2, 1, t);
  }
  const wide = Math.max(...tips.map((t) => Math.hypot(t.p.x, t.p.z)));
  g.leafed = H;
  return { plant: g.sized(H), radius: wide / H, tall: H };
}

const flat = (a: number): P3 => new V(Math.cos(a), 0, Math.sin(a));

/** Bamboo and cane grass: a grove of jointed canes that stand up out of one foot and nod at the tip under what they carry. From each joint of the upper part a few hair-thin twigs hang out, and along these the leaves, single and drooping: short straps on a short stalk, never spread like a hand. */
export function bamboo(seed: number, leaf: C3, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], n = 22, S = 0.10 + 0.075 * H, cane: C3 = mixed(leaf, [.24, .22, .07], 0.55), long = Math.min(0.17, 0.075 + 0.028 * H);
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.5, q = Math.sqrt((i + 0.5) / n), d = flat(a + gauss(r) * 0.4), foot = new V(Math.cos(a) * q * S, -0.05, Math.sin(a) * q * S), h = H * (0.66 + r() * 0.38), nod = 0.10 + 0.20 * q + 0.14 * r(), bow = h * (0.10 + q * 0.30 * (0.6 + r() * 0.7)), m = 10, rad = 0.0034 + 0.0024 * H, c = scale(cane, 0.75 + r() * 0.5, (r() - 0.5) * 0.12);
    // straight for two thirds, then over in an arch, and the last of it hangs
    const path = Array.from({ length: m + 1 }, (_, k) => { const t = k / m; return new V(foot.x + d.x * bow * (t ** 2.2 + 0.55 * t ** 6), h * (t - nod * t ** 5), foot.z + d.z * bow * (t ** 2.2 + 0.55 * t ** 6)); });
    g.group((i / n) * 0.4 + 0.02, foot);
    g.limb(path, path.map((_, k) => rad * (1.02 - (k / m) ** 2 * 0.92)), 4, c, -0.7, SOLID, (k) => (k & 1 ? 1.08 : 0.80));
    const joints = 15;
    for (let k = 0; k < joints; k++) {
      const t = 0.20 + 0.80 * ((k + 0.4) / joints), { at, way } = along(path, t), b = k * 2.6 + a + gauss(r) * 0.5, sky = 0.42 + 0.55 * t, len = (0.22 + 0.055 * H) * (0.75 + r() * 0.5) * (1.1 - 0.35 * t), out = flat(b).addScaledVector(UP, 0.42 - 0.3 * t).addScaledVector(way, 0.5).normalize(), tone = (u: number): C3 => scale(leaf, (0.70 + r() * 0.16 + 0.28 * u) * (0.72 + 0.34 * t), (r() - 0.5) * 0.12);
      if (k % 3 === 0) tops.push({ p: at.clone().addScaledVector(out, len * 0.4), len: len * 0.5 });
      // two twigs with all their leaves, bent over, and beside them a few leaves that each hang their own way
      for (let q = 0; q < 2; q++) {
        const turn = b + (q ? 1.9 + r() : 0), l = len * (q ? 0.8 : 1), drawn = trail(r, at, q ? flat(turn).addScaledVector(UP, 0.25).addScaledVector(way, 0.4).normalize() : out, l, 2, { sag: 0.42 + 0.2 * r(), crook: 0.05 });
        g.group(q ? 0.35 + r() * 0.6 : 0.04 + r() * 0.45, at);
        g.strap(drawn, () => l * 0.42, flat(turn + 1.57).addScaledVector(UP, gauss(r) * 0.6).normalize(), tone, () => sky, CANE);
      }
      for (let j = 0; j < 3; j++) {
        const turn = b + j * 2.1 + r(), side = flat(turn), w = side.clone().addScaledVector(UP, 0.1 - r() * 0.9).addScaledVector(way, 0.3).normalize(), l = long * (0.7 + r() * 0.55), wd = new V().crossVectors(w, UP).normalize().add(dirOn(r).multiplyScalar(0.5));
        wd.addScaledVector(w, -wd.dot(w)).normalize().multiplyScalar(l * 0.075);
        const p = at.clone().addScaledVector(side, 0.02 + r() * 0.10);
        g.group(0.25 + r() * 0.74, p);
        g.card(p, w.multiplyScalar(l), wd, LANCE, UP.clone().addScaledVector(side, 0.5).add(dirOn(r).multiplyScalar(0.4)).normalize(), tone(0.4), sky, tone(1), 0.85);
      }
    }
  }
  g.shell(tops, scale(leaf, 0.85), r, leaf, H);
  const wide = Math.max(...tops.map((t) => Math.hypot(t.p.x, t.p.z) + t.len));
  return { plant: g.sized(H), radius: wide / H, tall: H };
}

/** A meadow's herbs before they flower: a handful of leaves on stalks of their own out of one crown, the young ones upright in the middle, the old ones laid out over the grass. `kind` 0 has long plain leaves like a sorrel or a dock, 1 lobed ones like a cranesbill, 2 many small ones along a stalk like a yarrow or a vetch. */
export function herb(seed: number, leaf: C3, H: number, kind: number): Grown {
  const r = mulberry(seed), g = new Plant(), n = [8, 9, 7][kind], a0 = r() * 6.283;
  g.trim = true; // (a leaf that stood for its whole rosette lay in the grass by itself, as large as a hand)
  let wide = 0;
  for (let i = 0; i < n; i++) {
    const old = i / n, a = a0 + i * GOLDEN + gauss(r) * 0.3, out = new V(Math.cos(a), 0, Math.sin(a)), way = out.clone().multiplyScalar(0.35 + 1.5 * old).addScaledVector(UP, 1.1 - 0.75 * old).normalize(), up = H * (1.05 - 0.45 * old) * (0.8 + r() * 0.3), sick = r() < 0.08, hue = (): C3 => scale(sick ? mixed(leaf, [.20, .13, .035], 0.6) : leaf, (0.74 + r() * 0.42) * (0.9 + 0.2 * old), (r() - 0.5) * 0.12), sky = 0.55 + 0.4 * r();
    const stalk = trail(r, new V(out.x * 0.01, -0.01, out.z * 0.01), way, up * (kind === 0 ? 0.42 : kind === 1 ? 0.85 : 1.1), kind === 2 ? 4 : 2, { sag: 0.10 + 0.25 * old, crook: 0.04 }), rank = 0.05 + 0.8 * ((i * 0.618) % 1);
    g.group(rank, stalk[0]);
    g.strap(stalk, () => 0.0016, new V(-out.z, 0, out.x), () => scale(leaf, 0.8), (t) => 0.3 + 0.5 * t);
    const tip = along(stalk, 1);
    if (kind === 2) bear(g, r, stalk, { n: 9, t0: 0.18, long: 0.040, half: 0.30, plain: true, cell: OVATE, hue, sky, off: 0.85, hang: 0.05, ranks: [rank, Math.min(0.99, rank + 0.15)], curl: 0.05 });
    else {
      const l = kind ? 0.060 + r() * 0.03 : 0.085 + r() * 0.05, d = kind ? out.clone().multiplyScalar(0.8).addScaledVector(UP, 0.35 - 0.5 * old).normalize() : tip.way.clone().addScaledVector(UP, -0.25 * old).normalize();
      g.group(rank, tip.at);
      g.leaf(tip.at, d, UP.clone().addScaledVector(out, -0.3).add(dirOn(r).multiplyScalar(0.3)).normalize(), l, kind ? 0.55 : 0.21, kind ? LOBED : OVATE, hue(), sky, 0.25 + r() * 0.3, 0.12 + 0.25 * r());
    }
    wide = Math.max(wide, Math.hypot(tip.at.x, tip.at.z) + 0.05);
  }
  return { plant: g.sized(H), radius: wide / H, tall: H };
}
