// A grapevine in winter: the old stem, the head where every year's cuts have healed, and the one or two canes that were left on it.
import { mulberry } from './noise';
import { GOLDEN, Plant, V, dirOn, gauss, scale } from './plant-body';
import { BARK } from './plant-sheet';

export function stock(seed: number, H: number): Plant {
  const r = mulberry(seed), g = new Plant(), lean = dirOn(r).setY(0).multiplyScalar(0.08 * H), tall = 0.46 * H, w = 0.034 * (0.8 + r() * 0.4), wood = scale([.115, .092, .072], 0.85 + r() * 0.3);
  const path = Array.from({ length: 7 }, (_, i) => { const t = i / 6, way = Math.sin(t * Math.PI); return new V(lean.x * way + gauss(r) * 0.012 * way, -0.04 + (tall + 0.04) * t, lean.z * way + gauss(r) * 0.012 * way); });
  g.group(0, path[0]);
  g.limb(path, path.map((_, i) => w * [1.25, 0.95, 0.88, 0.80, 0.90, 1.20, 0.85][i]), 7, wood, -0.5, BARK, (_, q) => 0.80 + 0.36 * ((q * 0.618) % 1));
  // the canes lie along the wire, to both sides, and bend down a little under their own weight; short spurs stand between them
  for (const side of [1, -1]) {
    const l = H * (0.36 + r() * 0.10), rise = 0.05 + r() * 0.05, a = (r() - 0.5) * 0.35;
    const cane = [0, 0.15, 0.4, 0.7, 1].map((t) => new V(side * l * t * Math.cos(a), tall - 0.01 + rise * Math.sin(Math.min(1, t * 1.8) * 1.571) - 0.05 * t * t, l * t * Math.sin(a) + gauss(r) * 0.004));
    g.group(0.01, cane[0]);
    g.limb(cane, [0.013, 0.0085, 0.0070, 0.0060, 0.0045], 5, scale([.205, .128, .072], 0.85 + r() * 0.3), -0.6);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * GOLDEN + r(), long = i < 3, l = long ? H * (0.22 + r() * 0.26) : 0.03 + r() * 0.05, foot = new V(Math.cos(a) * w * 0.7, tall - 0.02 - r() * 0.05, Math.sin(a) * w * 0.7), out = long ? 0.35 : 0.8;
    g.group(long ? 0.03 + i * 0.05 : 0.25 + r() * 0.5, foot);
    g.limb([0, 0.35, 0.7, 1].map((t) => new V(foot.x + Math.cos(a) * l * out * t + gauss(r) * 0.006 * t, foot.y + l * t, foot.z + Math.sin(a) * l * out * t + gauss(r) * 0.006 * t)), long ? [0.0055, 0.0045, 0.0038, 0.0025] : [0.009, 0.0075, 0.0068, 0.0060], long ? 4 : 5, long ? scale([.215, .130, .072], 0.8 + r() * 0.4) : wood, -0.6);
  }
  return g;
}
