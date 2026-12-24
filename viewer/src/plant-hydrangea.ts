// A bush that is known by its heads: hydrangea, ixora. Stout shoots from one foot make one dome of its own, each with pairs of broad
// leaves set crosswise, and on top and to the light most of them end in a ball of small four-petalled flowers. All its heads are of one
// colour, but for a few that have faded; no leaf is as wide as a head, and none stands in one.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { FADED, head } from './plant-blossom';
import { GOLDEN, Plant, UP, V, dirOn, mixed, petal, scale, type C3 } from './plant-body';
import { Airy, limbs, wooden, type Grown, type Tuft } from './plant-bush';
import { OVATE } from './plant-sheet';

const YOUNG: C3 = [.46, .54, .26];

export function hydrangea(seed: number, leaf: C3, flower: C3 | null, H: number, R: number): Grown {
  const r = mulberry(seed), g = new Plant(), rad = R * H, shoots: Tuft[] = [], n = Math.round(Math.min(150, Math.max(30, (6.3 * rad * rad + 3 * rad * H) / 0.022))), ph = r() * 6.283;
  // a dome, a little lopsided: widest a third of the way up, drawn in at its foot
  const sag = (a: number) => 0.93 + 0.07 * Math.sin(a * 2 + ph) + 0.05 * Math.sin(a * 5 + ph * 2), dome = (a: number, v: number, k: number) => {
    const s = v < 0.28 ? 0.80 + 0.20 * Math.sin((v / 0.28) * 1.571) : Math.sqrt(Math.max(0, 1 - ((v - 0.28) / 0.74) ** 2)); // `v`: how high on it, 0 to 1
    return new V(Math.cos(a) * s * rad * sag(a) * k, H * v * (0.97 + 0.03 * k), Math.sin(a) * s * rad * sag(a) * k);
  };
  const outward = (p: THREE.Vector3) => new V(p.x / (rad * rad), (p.y - 0.28 * H) / (0.55 * H * H), p.z / (rad * rad)).normalize();
  for (let i = 0; i < n; i++) {
    const v = 0.10 + 0.86 * (1 - ((i + 0.5) / n) ** 1.25), p = dome(i * GOLDEN + ph, v, 0.90 + r() * 0.10);
    p.y = Math.max(0.07, p.y);
    shoots.push({ p, way: outward(p).addScaledVector(UP, 0.55).add(dirOn(r).multiplyScalar(0.2)).normalize(), len: 0.13 });
  }
  const air = new Airy(0.13, 0.42);
  for (const t of shoots) air.add(t.p);
  // the heads first, each with room of its own: they sit on top and wherever the light comes from, and shoulder one another there
  const heads: { at: THREE.Vector3; dir: THREE.Vector3; big: number; t: Tuft }[] = [], crown = shoots.map((t) => ({ t, by: t.p.y / H + 0.22 * r() })).sort((a, b) => b.by - a.by);
  if (flower) for (const { t, by } of crown) {
    if (by < 0.48 || r() > 0.62 + 0.9 * (by - 0.48)) continue;
    const big = 0.070 + r() * 0.032, dir = outward(t.p).addScaledVector(UP, 0.35).normalize(), at = t.p.clone().addScaledVector(dir, big * 0.62); // (a head is as large on a low bush as on a tall one)
    if (heads.every((q) => q.at.distanceTo(at) > (q.big + big) * 0.84)) heads.push({ at, dir, big, t });
  }
  const free = (p: THREE.Vector3) => heads.every((q) => q.at.distanceToSquared(p) > (q.big * 0.86) ** 2);
  const tone = 0.94 + r() * 0.12;
  g.shell(shoots, scale(leaf, 0.92), mulberry(seed + 1), flower ? mixed(leaf, petal(flower), 0.55) : leaf, H);
  g.heart(shoots, OVATE, Math.round(Math.min(150, 50 + 110 * rad)), 0.12, 0.31, leaf, mulberry(seed + 2));
  /** one leaf, unless it would stand in a head */
  const blade = (foot: THREE.Vector3, way: THREE.Vector3, up: THREE.Vector3, len: number, c: C3, sky: number, rank: number, curl: number) => {
    const tip = foot.clone().addScaledVector(way, len);
    if (tip.y < 0.02 || !free(tip) || !free(foot.clone().addScaledVector(way, len * 0.5))) return;
    g.group(rank, foot);
    g.leaf(foot, way, up, len, 0.30 + r() * 0.05, OVATE, c, sky, 0.30 + r() * 0.45, curl);
  };
  shoots.forEach((t, i) => {
    const sky = Math.min(1, air.open(t.p) * 1.2), own = heads.some((q) => q.t === t), x = new V(1, 0, 0).cross(t.way).normalize(), z = t.way.clone().cross(x), turn = r() * 6.283;
    for (let q = own ? 1 : 0; q < 3; q++) for (const e of [0, 1]) {
      const a = turn + q * 1.571 + e * 3.1416 + (r() - 0.5) * 0.5, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), foot = t.p.clone().addScaledVector(t.way, 0.03 - q * 0.05 - (own ? 0.02 : 0));
      if (foot.y < 0.03) continue;
      const young = q === 0, len = [0.070, 0.105, 0.115][q] * (0.85 + r() * 0.3), way = d.addScaledVector(t.way, [0.8, 0.35, 0.05][q] - (own ? 0.2 : 0)).addScaledVector(UP, -0.12 * q).normalize(), old = r() < 0.03 && q === 2;
      blade(foot, way, t.way.clone().addScaledVector(UP, 0.5).addScaledVector(dirOn(r), 0.35), len, old ? [.24, .20, .05] : scale(young ? mixed(leaf, [leaf[0] * 1.5, leaf[1] * 1.22, leaf[2]], 0.6) : leaf, tone * (0.80 + r() * 0.42), (r() - 0.5) * 0.12), 0.10 + 0.90 * sky * [1, 0.88, 0.70][q], 0.10 + ((i * 0.618 + (q * 2 + e) / 6) % 1) * 0.88, young ? 0.1 : 0.14 + r() * 0.24);
    }
  });
  for (const { at, dir, big, t } of heads) {
    const age = r(), hue = age < 0.05 ? mixed(flower!, YOUNG, 0.5) : age > 0.93 ? mixed(flower!, FADED, 0.45 + r() * 0.3) : scale(mixed(flower!, FADED, r() * 0.10), 0.88 + r() * 0.2);
    head(g, at, dir, big, petal(hue), Math.min(1, 0.25 + air.open(t.p)), 0.05 + r() * 0.80, r, 17);
  }
  // under them a coat of leaves that thins last, laid like shingles from the crown to a hand above the soil, all within the dome: from across a street the others are too few to hide the dark inside
  const coat = Math.round(Math.min(420, 150 + 420 * rad * H));
  for (let i = 0; i < coat; i++) {
    const v = 0.07 + 0.80 * ((i + 0.5) / coat) ** 1.2, a = i * GOLDEN + ph * 2, foot = dome(a, v, 0.80 + r() * 0.13), out = outward(foot), side = new V(-Math.sin(a), 0, Math.cos(a));
    const way = out.clone().multiplyScalar(0.55 + r() * 0.3).addScaledVector(UP, -0.35 + v * 0.45 + r() * 0.3).addScaledVector(side, (r() - 0.5) * 1.2).normalize();
    blade(foot, way, out.clone().addScaledVector(UP, 0.7).addScaledVector(dirOn(r), 0.3), 0.095 + r() * 0.035, scale(leaf, tone * (0.66 + r() * 0.46), (r() - 0.5) * 0.12), 0.40 + 0.46 * v, 0.016 + 0.06 * ((i * 0.618) % 1), i % 3 ? 0.08 : 0.25);
  }
  const feet = Array.from({ length: 9 }, (_, i) => { const a = i * 0.698 + ph, q = 0.05 + r() * 0.08; return { p: new V(Math.cos(a) * q, -0.04, Math.sin(a) * q), way: new V(Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7) }; });
  wooden(g, limbs(r, feet, shoots.filter((_, i) => i % 2 === 0).map((t) => t.p.clone().addScaledVector(t.way, -0.03)), { crook: 0.12, step: 0.09, hug: 0.6 }), r, { tip: 0.0034, swell: 0.32, most: 0.012, bark: () => scale([.17, .14, .09], 0.8 + r() * 0.4), dark: (p) => Math.min(0.9, 0.1 + air.open(p) * 0.9), round: true });
  return { plant: g.sized(H), radius: R, tall: H };
}
