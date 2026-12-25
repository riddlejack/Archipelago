// A young tree fern: a stem wrapped in its own roots and the stubs of old leaves, and on it a crown of fronds as long as a
// grown person, that rise, level out and hang at the tips. In metres, then brought to its own height.
import { mulberry } from './noise';
import { GOLDEN, Plant, UP, V, gauss, scale, type C3 } from './plant-body';
import type { Grown } from './plant-bush';
import { BARK, BLOT, BRACKEN, PINNA, SOLID, onSheet } from './plant-sheet';

const flat = (a: number) => new V(Math.cos(a), 0, Math.sin(a));

export function treefern(seed: number, leaf: C3, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), L = Math.min(2.4, 0.62 + 0.52 * H), stem = Math.max(0.12, H - 0.42 * L), thick = 0.038 + 0.012 * H, n = 15, brown: C3 = [.075, .050, .032], dead: C3 = [.20, .125, .065];
  const lean = new V(gauss(r) * 0.07 * stem, 0, gauss(r) * 0.07 * stem), at = (t: number) => new V(lean.x * t * t, stem * t - 0.04, lean.z * t * t), head = at(1);
  g.group(0.001, new V());
  g.limb([0, 0.33, 0.7, 1].map(at), [thick * 1.5, thick * 1.05, thick, thick * 1.1], 9, scale(brown, 1.1), -0.6, BARK, (i, s) => 0.75 + 0.5 * ((i * 5 + s * 3) % 4) / 3);
  for (let i = 0; i < 44; i++) { // the stubs of fronds long gone
    const t = 0.25 + 0.75 * ((i + 0.5) / 44), d = flat(i * GOLDEN), p = at(t).addScaledVector(d, thick * 0.9), e = p.clone().addScaledVector(d, 0.035 + r() * 0.03).add(new V(0, 0.07 + r() * 0.05, 0));
    g.group(0.15 + r() * 0.7, p);
    g.limb([p, e], [0.013, 0.007], 3, scale(brown, 0.7 + r() * 0.8), -0.7, SOLID);
  }
  let far = 0;
  const frond = (a: number, rise: number, len: number, sag: number, c: C3, rank: number, span: number, pairs: number, sky: number, rib0: C3) => {
    const d = flat(a), side = flat(a + 1.57), rib = (t: number) => head.clone().addScaledVector(d, thick * 0.6 + len * Math.cos(rise) * (t - 0.10 * t * t * sag)).add(new V(0, len * (Math.sin(rise) * t * 1.15 - sag * 0.62 * t * t), 0));
    far = Math.max(far, Math.hypot(rib(1).x, rib(1).z));
    g.group(rank, head);
    g.limb([0, 0.3, 0.62, 1].map(rib), [0.011, 0.008, 0.005, 0.002], 3, rib0, -0.6, SOLID);
    for (let j = 0; j < pairs; j++) for (const s of [-1, 1]) {
      const t = 0.10 + 0.88 * ((j + 0.5 + (r() - 0.5) * 0.3) / pairs), p = rib(t), along = rib(Math.min(1, t + 0.05)).sub(rib(t - 0.05)).normalize(), l = len * (sky > 0.42 ? 0.235 : 0.13) * (Math.min(1, 0.42 + 2.1 * (t - 0.08)) * Math.min(1, 1.95 * (1 - t) + 0.12)) * (0.86 + r() * 0.26), way = side.clone().multiplyScalar(s).addScaledVector(d, 0.22 + 0.35 * t + (r() - 0.5) * 0.16).normalize(), hang = 0.10 + r() * 0.22, path = [0, 0.5, 1].map((u) => p.clone().addScaledVector(way, l * u).add(new V(0, l * (0.06 * u - hang * u * u), 0)));
      g.group(rank + 0.10 + (j / pairs) * 0.35 + (s > 0 ? 0.13 : 0), p);
      const lit = 0.82 + 0.34 * r();
      g.strap(path, () => len * span / pairs, along.clone().addScaledVector(way, -along.dot(way)).addScaledVector(UP, (r() - 0.5) * 0.25).normalize(), (u) => scale(c, lit * (0.76 + 0.34 * u)), (u) => sky * (0.62 + 0.38 * u), PINNA);
    }
  };
  const crown: { a: number; rise: number; len: number; sag: number }[] = [];
  for (let i = 0; i < n; i++) { // the youngest stand up in the middle, the oldest hang below the level of the crown's heart
    const q = i / (n - 1), f = { a: i * GOLDEN + r() * 0.25, rise: 1.20 - 0.95 * q + r() * 0.14, len: L * (0.80 + 0.24 * Math.sin(2.4 * (0.25 + 0.7 * q))) * (0.92 + r() * 0.16), sag: 0.80 + 0.45 * q + r() * 0.22 };
    crown.push(f);
    frond(f.a, f.rise, f.len, f.sag, scale(leaf, (0.86 - 0.24 * q) * (0.82 + r() * 0.36), (r() - 0.35) * 0.16), 0.02 + ((i * 0.618) % 1) * 0.34, 0.50, 16, 0.55 + 0.45 * (1 - q), scale(brown, 1.5));
  }
  for (let i = 0; i < 5; i++) frond(i * GOLDEN + 0.9 + r() * 0.4, -0.55 - r() * 0.35, L * (0.55 + r() * 0.25), 0.55, scale(dead, 0.5 + r() * 0.5), 0.30 + i * 0.09, 0.34, 11, 0.4, dead); // and the dead hang down along the stem
  for (let i = 0; i < 3; i++) { // new ones, still rolled up like a bishop's staff
    const d = flat(i * 2.1 + r()), l = L * (0.16 + r() * 0.16), up = head.clone().addScaledVector(d, 0.03), w = 0.030 + r() * 0.012;
    g.group(0.25 + i * 0.1, head);
    g.limb([up, up.clone().add(new V(0, l * 0.6, 0)), ...[0, 1.3, 2.6, 3.9, 5.0].map((u) => up.clone().add(new V(0, l + Math.sin(u) * w * (1 - u * 0.11), 0)).addScaledVector(d, w - Math.cos(u) * w * (1 - u * 0.11)))], [0.010, 0.009, 0.0085, 0.008, 0.0075, 0.007, 0.006], 4, [.12, .085, .035], -0.7, SOLID);
  }
  // from afar each frond is one drawing, and as many hang in the shade beneath
  g.solid = g.faced = true;
  for (const under of [false, true]) for (let i = 0; i < 14; i++) {
    const f = crown[i], up = under ? 0.05 + f.rise * 0.35 : f.rise * 0.72, l = f.len * (under ? 0.88 : 0.98), d = flat(f.a + (under ? 0.4 : 0));
    g.group(under ? -1 : -1.2, head);
    g.card(head, d.clone().multiplyScalar(l * Math.cos(up)).setY(l * (Math.sin(up) - (under ? 0.42 : 0.16))), flat(f.a + 1.57 + (under ? 0.4 : 0)).multiplyScalar(l * 0.27), BRACKEN, d.clone().multiplyScalar(0.25).add(UP).normalize(), scale(leaf, (under ? 0.6 : 0.86) + r() * 0.28), under ? 0.6 : 1, undefined, 0.75);
  }
  g.group(-2, new V(0, 0.1 * H, 0));
  const w = 0.7 * L, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * w, 0, z * w, UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  return { plant: g.sized(H), radius: far / H, tall: H };
}
