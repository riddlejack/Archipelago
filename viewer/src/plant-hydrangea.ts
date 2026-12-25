// A bush that is known by its heads: hydrangea, ixora. Stout shoots from one foot, each with pairs of broad leaves set crosswise,
// and on some of them a dome of small four-petalled flowers. The dome is built of clusters that lie on it like tiles, so that its
// edge is bumpy, it turns from light to shade, and no two parts of it are of quite one colour.
import * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { FADED, head } from './plant-blossom';
import { GOLDEN, Plant, UP, V, dirOn, gauss, mixed, petal, scale, type C3, type R } from './plant-body';
import { Airy, limbs, wooden, type Grown, type Tuft } from './plant-bush';
import { OVATE } from './plant-sheet';

const YOUNG: C3 = [.46, .54, .26];

/** One leaf, from `foot` along `way`, arching over. */
function blade(g: Plant, foot: THREE.Vector3, way: THREE.Vector3, len: number, c: C3, sky: number, rank: number, r: R, near = false): void {
  const wide = way.clone().cross(UP).normalize().addScaledVector(UP, (r() - 0.5) * 0.7).normalize(), mid = foot.clone().addScaledVector(way, len * 0.5), tip = mid.clone().addScaledVector(way.clone().addScaledVector(UP, -0.45 - r() * 0.5).normalize(), len * 0.5), k = len * (0.27 + r() * 0.05);
  if (near) { // (folded along its rib, each half with its own light, and its tip bent over: a flat one was a paddle)
    g.group(rank, foot);
    g.leaf(foot, way, UP.clone().addScaledVector(way, 0.02).add(dirOn(r).multiplyScalar(0.45)).normalize(), len, k / len, OVATE, c, sky, 0.30 + r() * 0.35, 0.22 + r() * 0.22);
    return;
  }
  g.group(rank, foot);
  g.strap([foot, mid, tip], () => k, wide, (t) => scale(c, 0.78 + 0.26 * t), () => sky, OVATE);
}

export function hydrangea(seed: number, leaf: C3, flower: C3 | null, H: number, R: number, share = 0.62): Grown {
  const r = mulberry(seed), g = new Plant(), rad = R * H, shoots: Tuft[] = [], n = Math.round(Math.min(110, Math.max(22, (6.3 * rad * rad + 3 * rad * H) / 0.040))), ph = r() * 6.283, sag = (a: number) => 0.86 + 0.10 * Math.sin(a * 2 + ph) + 0.07 * Math.sin(a * 5 + ph * 2);
  for (let i = 0; i < n; i++) {
    const v = 1 - (i + 0.5) / n, a = i * GOLDEN + ph, s = Math.sqrt(1 - v * v) ** 0.9, k = sag(a) * (0.90 + r() * 0.16), p = new V(Math.cos(a) * s * rad * k, H * (0.20 + 0.70 * v) * k + gauss(r) * 0.03, Math.sin(a) * s * rad * k);
    p.y = Math.max(0.10, Math.min(H * 0.98, p.y));
    shoots.push({ p, way: new V(p.x / rad * 0.85, 0.65 + v * 0.5, p.z / rad * 0.85).add(dirOn(r).multiplyScalar(0.22)).normalize(), len: 0.13 });
  }
  const air = new Airy(0.13, 0.42);
  for (const t of shoots) air.add(t.p);
  g.trim = true; // (a leaf that grew to stand for its neighbors would be larger than a head of flowers)
  const live = shoots, top = flower ? mixed(leaf, petal(flower), 0.14) : leaf, tone = 0.94 + r() * 0.12;
  g.shell(live, scale(leaf, 0.92), mulberry(seed + 1), top, H);
  g.heart(live, OVATE, Math.round(Math.min(150, 50 + 110 * rad)), 0.15, 0.31, leaf, mulberry(seed + 2));
  // which shoots flower, and where their heads will be: no leaf grows through one, nor cuts into it with its side
  const heads = shoots.map((t) => (flower && t.p.y > 0.30 * H && r() < share ? { big: 0.046 + 0.052 * r() ** 0.8, at: new V() } : null)); // (a head is as large on a low bush as on a tall one)
  // (what does not flower this year stays a hand's breadth under what does: its leaves lay over the heads)
  if (share > 0.5) heads.forEach((h, i) => { if (!h) shoots[i].p.multiplyScalar(0.86 + r() * 0.06); });
  heads.forEach((h, i) => h?.at.copy(shoots[i].p).addScaledVector(shoots[i].way, h.big * 0.72));
  const inHead = (foot: THREE.Vector3, way: THREE.Vector3, len: number) => heads.some((h) => h && [0.35, 0.65, 0.95].some((u) => Math.hypot(foot.x + way.x * len * u - h.at.x, foot.y + way.y * len * u - h.at.y, foot.z + way.z * len * u - h.at.z) < h.big + len * 0.16));
  /** One leaf in twelve has turned, or been eaten at. */
  const aged = (c: C3): C3 => { const q = r(); return q < 0.05 ? mixed(c, [.40, .36, .085], 0.45 + r() * 0.4) : q < 0.085 ? mixed(c, [.17, .115, .055], 0.4 + r() * 0.4) : c; };
  shoots.forEach((t, i) => {
    const own = heads[i], sky = Math.min(1, air.open(t.p) * 1.2), blooms = !!own, x = new V(1, 0, 0).cross(t.way).normalize(), z = t.way.clone().cross(x), turn = r() * 6.283;
    for (let q = 0; q < 3; q++) for (const e of [0, 1]) {
      if (blooms && q === 0 && r() < 0.4) continue;
      const a = turn + q * 1.571 + e * 3.1416 + (r() - 0.5) * 0.5, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), foot = t.p.clone().addScaledVector(t.way, 0.02 - q * 0.055);
      if (foot.y < 0.03) continue;
      const rise = [0.55, 0.22, -0.02][q] - (blooms ? 0.50 : 0) - r() * 0.2, way = d.addScaledVector(t.way, rise).normalize(), len = (blooms ? 0.125 : [0.10, 0.14, 0.15][q]) * (0.85 + r() * 0.35), young = q === 0 && !blooms;
      if (inHead(foot, way, len)) continue;
      blade(g, foot.addScaledVector(way, blooms ? 0.02 : 0), way, len, aged(scale(young ? mixed(leaf, [leaf[0] * 1.4, leaf[1] * 1.2, leaf[2]], 0.45) : leaf, tone * (0.74 + r() * 0.34), (r() - 0.5) * 0.10)), 0.10 + 0.90 * sky * [1, 0.86, 0.68][q], 0.10 + ((i * 0.618 + (q * 2 + e) / 6) % 1) * 0.88, r, true);
    }
    if (!own || !flower) return;
    const age = r(), hue = age < 0.10 ? mixed(flower, YOUNG, 0.55) : mixed(flower, FADED, age < 0.78 ? r() * 0.22 : 0.35 + r() * 0.35);
    head(g, own.at.clone(), t.way.clone().addScaledVector(UP, 0.35).normalize(), own.big, petal(hue), sky, 0.04 + r() * 0.62, r, 15, 0.003 + r() * 0.02, 0.60 + r() * 0.16);
  });
  // its lowest leaves hang to the ground all round: from below on a slope they are what is seen
  const low = Math.round(26 + rad * 34);
  for (let i = 0; i < low; i++) {
    const a = i * GOLDEN + ph, k = sag(a) * (0.66 + 0.26 * r()), d = new V(Math.cos(a), 0, Math.sin(a)), foot = d.clone().multiplyScalar(rad * k).setY(H * (0.07 + 0.25 * r()) + 0.03);
    blade(g, foot, d.addScaledVector(dirOn(r), 0.5).addScaledVector(UP, 0.12).normalize(), 0.12 + r() * 0.06, aged(scale(leaf, tone * (0.80 + r() * 0.3), (r() - 0.5) * 0.10)), 0.42 + r() * 0.3, 0.05 + ((i * 0.618) % 1) * 0.7, r);
  }
  // and under all of them a coat of leaves that never goes, laid like shingles from the crown down to the soil: from across a street the others are too few to hide the dark inside
  const coat = Math.round(Math.min(260, 90 + 190 * rad));
  for (let i = 0; i < coat; i++) {
    const v = ((i + 0.5) / coat) ** 1.35, a = i * GOLDEN + ph * 2, k = sag(a) * (0.78 + r() * 0.20), s = v < 0.3 ? 0.94 + v * 0.2 : Math.sqrt(1 - ((v - 0.3) / 0.75) ** 2), out = new V(Math.cos(a), 0, Math.sin(a)), side = new V(-out.z, 0, out.x);
    const foot = out.clone().multiplyScalar(rad * k * s).setY(H * (0.06 + 0.78 * v) * (0.9 + r() * 0.2) + 0.03), len = 0.12 + r() * 0.05, way = out.clone().multiplyScalar(0.28 + v * 0.3 + r() * 0.4).addScaledVector(UP, -0.75 + v * 0.8 + r() * 0.3).addScaledVector(side, (r() - 0.5) * 1.1).normalize();
    if (inHead(foot, way, len)) continue;
    g.group(0.02 + 0.07 * ((i * 0.618) % 1), foot);
    g.card(foot, way.clone().multiplyScalar(len), new V().crossVectors(way, out.clone().addScaledVector(UP, 0.6)).normalize().multiplyScalar(len * (0.28 + r() * 0.05)), OVATE, out.clone().addScaledVector(UP, 0.5 + v).addScaledVector(dirOn(r), 0.35).normalize(), scale(leaf, tone * (0.70 + r() * 0.42), (r() - 0.5) * 0.12), 0.46 + 0.42 * v, undefined, 0.75);
  }
  const feet = Array.from({ length: 9 }, (_, i) => { const a = i * 0.698 + ph, q = 0.05 + r() * 0.08; return { p: new V(Math.cos(a) * q, -0.04, Math.sin(a) * q), way: new V(Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7) }; });
  wooden(g, limbs(r, feet, shoots.filter((_, i) => i % 2 === 0).map((t) => t.p.clone().addScaledVector(t.way, -0.03)), { crook: 0.12, step: 0.09, hug: 0.6 }), r, { tip: 0.0034, swell: 0.32, most: 0.012, bark: () => scale([.17, .14, .09], 0.8 + r() * 0.4), dark: (p) => Math.min(0.9, 0.1 + air.open(p) * 0.9), round: true });
  return { plant: g.sized(H), radius: R, tall: H };
}
