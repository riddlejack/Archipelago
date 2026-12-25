// New Zealand's flax, harakeke and wharariki: no rosette but a crowd of fans. In each the leaves stand in two ranks, the
// youngest upright between the others, and the older they are the farther over they bend, many of them broken at the knee.
// In metres, then brought to its own height.
import { mulberry } from './noise';
import { GOLDEN, Plant, UP, V, gauss, scale, type C3 } from './plant-body';
import type { Grown } from './plant-bush';
import { BLOT, FLAX, FLAXFAN, SOLID, onSheet } from './plant-sheet';

const flat = (a: number) => new V(Math.cos(a), 0, Math.sin(a));
const smooth = (t: number) => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };

/** `stalks`: it carries this many flower stalks, and one of last year's with its black pods. `lax`: the mountain kind, whose leaves hang and whose pods do too. */
export function flax(seed: number, leaf: C3, bloom: C3 | null, H: number, stalks: number, lax: boolean): Grown {
  const r = mulberry(seed), g = new Plant(), foot = 0.20 * H, fans = 13, ranks = 8, long = H * (lax ? 1.26 : 1.12);
  let far = 0;
  for (let f = 0, k = 0; f < fans; f++) {
    const q = Math.sqrt((f + 0.4) / fans), a = f * GOLDEN + r() * 0.4, out = flat(a), at = out.clone().multiplyScalar(foot * q).setY(-0.02), way = flat(a + 1.57 * (r() < 0.5 ? 1 : 0.35) + gauss(r) * 0.7), size = (1 - 0.22 * q) * (0.86 + r() * 0.24), hue = (r() - 0.5) * 0.10;
    for (let j = 0; j < ranks; j++, k++) {
      const age = j / (ranks - 1), s = j & 1 ? 1 : -1, len = long * size * (0.74 + 0.30 * Math.sin(2.6 * (0.18 + 0.72 * age))) * (0.94 + r() * 0.12), d = way.clone().multiplyScalar(s * (0.35 + age)).addScaledVector(out, q * 0.8).add(new V(gauss(r) * 0.22, 0, gauss(r) * 0.22)).normalize();
      const lean = 0.04 + 0.44 * age + 0.22 * q + r() * 0.06, broken = r() < 0.12 + 0.42 * age, turn = broken ? 1.9 + r() * 0.7 : (lax ? 1.25 : 0.55) * (0.5 + age) + r() * 0.45, knee = broken ? 0.52 + r() * 0.26 : 0;
      const N = 7, path = [at.clone().addScaledVector(d, 0.02 * H * (0.4 + age))];
      for (let i = 1; i <= N; i++) { const t = (i - 0.5) / N, w = Math.PI / 2 - lean - turn * (broken ? 0.22 * t * t + 0.78 * smooth((t - knee + 0.10) / 0.20) : t ** 1.9); path.push(path[i - 1].clone().addScaledVector(d, (Math.cos(w) * len) / N).add(new V(0, (Math.sin(w) * len) / N, 0))); }
      for (const p of path) { p.y = Math.max(p.y, 0.015 + 0.012 * j); far = Math.max(far, Math.hypot(p.x, p.z)); }
      const old = age > 0.8 && r() < 0.16, c: C3 = old ? scale([.25, .185, .10], 0.8 + r() * 0.4) : scale(leaf, (0.70 + r() * 0.50) * (1 - 0.16 * age), hue + (r() - 0.5) * 0.06), half = len * (lax ? 0.020 : 0.0225) * (0.88 + r() * 0.24), side = new V(-d.z, gauss(r) * 0.30, d.x).normalize();
      g.group(((k * 0.7549) % 1) * 0.8, path[0]);
      g.strap(path, (t) => half * (t < 0.3 ? 0.62 + 1.27 * t : t < 0.62 ? 1 : Math.max(0.05, (1 - ((t - 0.62) / 0.38) ** 1.7))), side, (t) => scale(c, 0.50 + 0.56 * Math.min(1, t * 1.7)), (t) => (0.26 + 0.74 * Math.min(1, t * 1.9)) * (1 - 0.25 * age), FLAX, 0.55);
    }
  }
  for (let i = 0; i < 12; i++) { // the dead ones lie round its foot
    const d = flat(i * GOLDEN + r()), len = long * (0.4 + r() * 0.35), b = foot * 0.9;
    g.group(0.1 + r() * 0.8, d.clone().multiplyScalar(b));
    g.strap([0, 0.35, 0.7, 1].map((t) => new V(d.x * (b + len * t * 0.8), 0.012 + len * (0.55 * t - 0.56 * t * t), d.z * (b + len * t * 0.8))), (t) => len * 0.026 * (1 - 0.8 * t ** 3), flat(i * GOLDEN + 1.57 + r()), () => scale([.27, .215, .135], 0.6 + r() * 0.5), (t) => 0.25 + 0.5 * t, FLAX, 0.3);
  }
  let high = H;
  const dark: C3 = [.050, .034, .028];
  for (let i = 0; i < stalks; i++) { // slim and nearly black, a hand's breadth from side to side as it climbs, and its flowers stand up on it like so many small birds
    const stale = i === stalks - 1, T = H * (lax ? 1.30 : 1.62) * (0.86 + r() * 0.2), a = i * 2.3 + r(), base = flat(a).multiplyScalar(foot * 0.5), top = base.clone().add(new V(gauss(r) * 0.16 * T, T, gauss(r) * 0.16 * T)), thick = 0.0052 * T, M = 7, way = flat(r() * 6.28), many = stale ? 6 : 8;
    const pole = Array.from({ length: M + 1 }, (_, m) => base.clone().lerp(top, m / M).addScaledVector(way, (m & 1 ? 1 : -1) * 0.006 * T * (m / M)).add(new V(0, 0, 0.03 * T * Math.sin((m / M) * 2.4)))), on = (t: number) => { const x = t * M, m = Math.min(M - 1, Math.floor(x)); return pole[m].clone().lerp(pole[m + 1], x - m); };
    high = Math.max(high, top.y);
    g.group(0.02, base);
    g.limb(pole, pole.map((_, m) => thick * (1 - 0.72 * (m / M))), 5, dark, -0.9, SOLID);
    for (let b = 0; b < many; b++) {
      const t = 0.56 + (b / many) * 0.43, l = T * 0.085 * (1.35 - t), d = way.clone().multiplyScalar(b & 1 ? 1 : -1).add(flat(r() * 6.28).multiplyScalar(0.35)).normalize(), from = on(t), end = from.clone().addScaledVector(d, l).add(new V(0, l * 0.55, 0)), mid = from.clone().lerp(end, 0.55).add(new V(0, -l * 0.08, 0));
      g.group(0.04 + r() * 0.12, from);
      g.limb([from, mid, end], [thick * 0.42, thick * 0.34, thick * 0.2], 4, dark, -0.9, SOLID);
      for (let q = 0; q < (stale ? 4 : 7); q++) {
        const p = mid.clone().lerp(end, q / (stale ? 3 : 6)), lean = flat(r() * 6.28).multiplyScalar(0.55).addScaledVector(d, 0.35).add(new V(0, lax && stale ? -1.3 : 1, 0)).normalize(), size = (stale ? 0.066 : 0.050) * (0.8 + r() * 0.4) * Math.min(1.2, 0.5 + 0.4 * H), e = p.clone().addScaledVector(lean, size), bow = p.clone().lerp(e, 0.55).addScaledVector(d, size * 0.12), w = size * (stale ? 0.13 : 0.125);
        g.group(0.06 + r() * 0.7, p);
        if (stale || !bloom) g.limb([p, bow, e], [w * 0.5, w, w * 0.3], 3, scale(dark, 0.9 + r() * 0.9), -0.8, SOLID);
        else { g.limb([p, bow, e], [w * 0.5, w, w * 0.8], 3, scale(bloom, 0.30 + r() * 0.26), 0.9, SOLID, (m) => [0.7, 1, 1.25][m]); }
      }
    }
  }
  // from afar a fan is one drawing. Under those that show stand as many in the shade
  g.solid = g.faced = true;
  for (const under of [false, true]) for (let i = 0; i < 14; i++) {
    const q = Math.sqrt((i + 0.5) / 14), d = flat(i * GOLDEN + (under ? 0.8 : 0)), at = d.clone().multiplyScalar(foot * q * 0.9), tall = H * (1.06 - 0.22 * q) * (under ? 0.84 : 0.94 + r() * 0.14), up = d.clone().multiplyScalar(tall * 0.42 * q).setY(tall);
    g.group(under ? -1 : -1.2, at);
    g.card(at, up, flat(i * GOLDEN + 1.57 + gauss(r) * 0.5).multiplyScalar(H * 0.56), FLAXFAN, d.clone().multiplyScalar(0.5).add(UP).normalize(), scale(leaf, (under ? 0.62 : 0.86) + r() * 0.26, (r() - 0.5) * 0.08), under ? 0.6 : 1, undefined, 0.5);
  }
  g.group(-2, new V(0, 0.1 * H, 0));
  const w = 0.55 * H, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * w, 0, z * w, UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  g.mast = high / H;
  return { plant: g.sized(H), radius: far / H, tall: H };
}
