// A bush that is known by its heads: hydrangea, ixora. Stout shoots from one foot, each with pairs of broad leaves set crosswise,
// and on some of them a dome of small four-petalled flowers. The dome is built of clusters that lie on it like tiles, so that its
// edge is bumpy, it turns from light to shade, and no two parts of it are of quite one colour.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { GOLDEN, Plant, UP, V, dirOn, mixed, petal, scale, type C3, type R } from './plant-body';
import { Airy, gauss, limbs, wooden, type Grown, type Tuft } from './plant-bush';
import { FLORETS, MOPHEAD, OVATE } from './plant-sheet';

const FADED: C3 = [.72, .67, .55], YOUNG: C3 = [.46, .54, .26];

/** One head, `rad` metres from its middle to its edge, facing `dir`. */
function head(g: Plant, at: THREE.Vector3, dir: THREE.Vector3, rad: number, hue: C3, sky: number, rank: number, r: R): void {
  const c = petal(hue), x = new V(1, 0, 0).cross(dir).normalize(), z = dir.clone().cross(x), spin = r() * 6.283, d = new V();
  // its inside, seen between the clusters, and all of it from far off
  for (const [see, y] of [[x.clone().multiplyScalar(Math.cos(spin)).addScaledVector(z, Math.sin(spin)), dir.clone()], [x.clone().multiplyScalar(-Math.sin(spin)).addScaledVector(z, Math.cos(spin)), dir.clone()], [dir.clone(), x.clone()]]) {
    const k = rad * 0.92, w = y.clone().cross(see).multiplyScalar(k);
    g.group(rank * 0.2, at);
    g.card(at.clone().addScaledVector(y, -k), y.clone().multiplyScalar(2 * k), w, MOPHEAD, d.copy(dir).add(UP).normalize().clone(), scale(c, 0.66), 0.35 + 0.5 * sky, scale(c, 0.92), 0.7);
  }
  const n = 15;
  for (let i = 0; i < n; i++) {
    const v = 1 - (i + 0.35) * (1.42 / n), s = Math.sqrt(1 - v * v), a = i * GOLDEN + spin;
    d.set(0, 0, 0).addScaledVector(dir, v).addScaledVector(x, s * Math.cos(a)).addScaledVector(z, s * Math.sin(a)).normalize();
    const face = d.clone().add(dirOn(r).multiplyScalar(0.22)).normalize(), mid = at.clone().addScaledVector(d, rad * (0.80 + r() * 0.16)), up = dirOn(r).cross(face).normalize(), half = rad * (0.60 + r() * 0.12), side = up.clone().cross(face).multiplyScalar(half);
    // the middle of a head opens last and fades last
    const tone = mixed(c, scale(petal(FADED), 1.02), Math.max(0, gauss(r) * 0.22 + 0.10 * s));
    g.group(rank * (0.35 + 0.65 * ((i * 0.618) % 1)), at);
    g.card(mid.addScaledVector(up, -half), up.multiplyScalar(2 * half), side, FLORETS, face, scale(tone, 0.86 + r() * 0.24, (r() - 0.5) * 0.08), (0.42 + 0.58 * sky) * (0.72 + 0.28 * d.y), undefined, 1);
  }
}

/** One leaf, from `foot` along `way`, arching over. */
function blade(g: Plant, foot: THREE.Vector3, way: THREE.Vector3, len: number, c: C3, sky: number, rank: number, r: R): void {
  const wide = way.clone().cross(UP).normalize().addScaledVector(UP, (r() - 0.5) * 0.7).normalize(), mid = foot.clone().addScaledVector(way, len * 0.5), tip = mid.clone().addScaledVector(way.clone().addScaledVector(UP, -0.45 - r() * 0.5).normalize(), len * 0.5), k = len * (0.27 + r() * 0.05);
  g.group(rank, foot);
  g.strap([foot, mid, tip], () => k, wide, (t) => scale(c, 0.78 + 0.26 * t), () => sky, OVATE);
}

export function hydrangea(seed: number, leaf: C3, flower: C3 | null, H: number, R: number): Grown {
  const r = mulberry(seed), g = new Plant(), rad = R * H, shoots: Tuft[] = [], n = Math.round(Math.min(110, Math.max(22, (6.3 * rad * rad + 3 * rad * H) / 0.040))), ph = r() * 6.283, sag = (a: number) => 0.86 + 0.10 * Math.sin(a * 2 + ph) + 0.07 * Math.sin(a * 5 + ph * 2);
  for (let i = 0; i < n; i++) {
    const v = 1 - (i + 0.5) / n, a = i * GOLDEN + ph, s = Math.sqrt(1 - v * v) ** 0.9, k = sag(a) * (0.90 + r() * 0.16), p = new V(Math.cos(a) * s * rad * k, H * (0.20 + 0.70 * v) * k + gauss(r) * 0.03, Math.sin(a) * s * rad * k);
    p.y = Math.max(0.10, Math.min(H * 0.98, p.y));
    shoots.push({ p, way: new V(p.x / rad * 0.85, 0.65 + v * 0.5, p.z / rad * 0.85).add(dirOn(r).multiplyScalar(0.22)).normalize(), len: 0.13 });
  }
  const air = new Airy(0.13, 0.42);
  for (const t of shoots) air.add(t.p);
  const live = shoots, top = flower ? mixed(leaf, petal(flower), 0.40) : leaf, tone = 0.94 + r() * 0.12;
  g.shell(live, scale(leaf, 0.92), mulberry(seed + 1), top, H);
  g.core(live, scale(mixed(leaf, [.10, .08, .05], 0.3), 0.55), mulberry(seed + 2));
  shoots.forEach((t, i) => {
    const sky = Math.min(1, air.open(t.p) * 1.2), blooms = flower && t.p.y > 0.30 * H && r() < 0.62, x = new V(1, 0, 0).cross(t.way).normalize(), z = t.way.clone().cross(x), turn = r() * 6.283;
    const big = 0.062 + r() * 0.036; // (a head is as large on a low bush as on a tall one)
    for (let q = 0; q < 3; q++) for (const e of [0, 1]) {
      if (blooms && q === 0 && r() < 0.4) continue;
      const a = turn + q * 1.571 + e * 3.1416 + (r() - 0.5) * 0.5, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), foot = t.p.clone().addScaledVector(t.way, 0.02 - q * 0.055);
      if (foot.y < 0.03) continue;
      const rise = [0.75, 0.35, 0.10][q] - (blooms ? 0.45 : 0), way = d.addScaledVector(t.way, rise).normalize(), len = (blooms ? 0.125 : [0.10, 0.14, 0.15][q]) * (0.85 + r() * 0.35), young = q === 0 && !blooms;
      blade(g, foot.addScaledVector(way, blooms ? 0.02 : 0), way, len, scale(young ? mixed(leaf, [leaf[0] * 1.5, leaf[1] * 1.22, leaf[2]], 0.6) : leaf, tone * (0.86 + r() * 0.3), (r() - 0.5) * 0.10), 0.10 + 0.90 * sky * [1, 0.86, 0.68][q], 0.10 + ((i * 0.618 + (q * 2 + e) / 6) % 1) * 0.88, r);
    }
    if (!blooms) return;
    const age = r(), hue = age < 0.10 ? mixed(flower, YOUNG, 0.55) : mixed(flower, FADED, age < 0.78 ? r() * 0.22 : 0.35 + r() * 0.35);
    head(g, t.p.clone().addScaledVector(t.way, big * 0.95), t.way.clone().addScaledVector(UP, 0.35).normalize(), big, hue, sky, 0.05 + r() * 0.80, r);
  });
  // its lowest leaves hang to the ground all round: from below on a slope they are what is seen
  const low = Math.round(26 + rad * 34);
  for (let i = 0; i < low; i++) {
    const a = i * GOLDEN + ph, k = sag(a) * (0.66 + 0.26 * r()), d = new V(Math.cos(a), 0, Math.sin(a)), foot = d.clone().multiplyScalar(rad * k).setY(H * (0.07 + 0.25 * r()) + 0.03);
    blade(g, foot, d.addScaledVector(dirOn(r), 0.5).addScaledVector(UP, 0.12).normalize(), 0.12 + r() * 0.06, scale(leaf, tone * (0.80 + r() * 0.3), (r() - 0.5) * 0.10), 0.42 + r() * 0.3, 0.05 + ((i * 0.618) % 1) * 0.7, r);
  }
  const feet = Array.from({ length: 9 }, (_, i) => { const a = i * 0.698 + ph, q = 0.05 + r() * 0.08; return { p: new V(Math.cos(a) * q, -0.04, Math.sin(a) * q), way: new V(Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7) }; });
  wooden(g, limbs(r, feet, shoots.filter((_, i) => i % 2 === 0).map((t) => t.p.clone().addScaledVector(t.way, -0.03)), { crook: 0.12, step: 0.09, hug: 0.6 }), r, { tip: 0.0034, swell: 0.32, most: 0.012, bark: () => scale([.17, .14, .09], 0.8 + r() * 0.4), dark: (p) => Math.min(0.9, 0.1 + air.open(p) * 0.9), round: true });
  return { plant: g.sized(H), radius: R, tall: H };
}
