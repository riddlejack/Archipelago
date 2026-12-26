// A grapevine in winter: the old stem, gnarled and no higher than a knee, the swollen head where every year's cuts have healed, and the one or two canes of last year that were left on it, bent over and tied down to a wire (photocopy/fences.py strings that).
import { mulberry } from './noise';
import { GOLDEN, Plant, V, dirOn, gauss, scale, type C3 } from './plant-body';
import { along, trail } from './plant-shoot';
import { BARK } from './plant-sheet';

/** metres over the ground at which the wire runs that the canes are tied to: the same number as `WIRE` in photocopy/vines.py */
export const WIRE = 0.62;

export function stock(seed: number, H: number): Plant {
  const r = mulberry(seed), g = new Plant(), tall = 0.40 + r() * 0.15, w = 0.019 + r() * 0.015, wood = scale([.100, .080, .064], 0.80 + r() * 0.35), cane = (): C3 => scale([.190, .112, .064], 0.80 + r() * 0.4);
  // it leans, turns back, and leans again: each bend is a year in which it was tied anew
  const lean = dirOn(r).setY(0).multiplyScalar(0.03 + 0.15 * r()), kink = dirOn(r).setY(0).multiplyScalar(0.015 + 0.05 * r()), bends = 3.5 + 6 * r(), turn = r() * 6.283, n = 9;
  const path = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, way = Math.sin(t * Math.PI); return new V(lean.x * way + kink.x * (Math.sin(t * bends + turn) - Math.sin(turn)) * Math.min(1, t * 3) + gauss(r) * 0.010 * way, -0.05 + (tall + 0.05) * t, lean.z * way * 0.5 + kink.z * (Math.sin(t * bends + turn) - Math.sin(turn)) * Math.min(1, t * 3) + gauss(r) * 0.010 * way); });
  const knots = path.map((_, i) => [1.45, 1.12, 0.92, 1.04, 0.86, 0.98, 0.90, 1.14, 1.55, 1.05][i] * (0.92 + r() * 0.16));
  g.group(0, path[0]);
  g.limb([...path, path[n].clone().add(new V(0, w * 0.5, 0))] /* (closed above) */, [...knots.map((k) => w * k), w * 0.05], 7, wood, -0.5, BARK, (i, q) => 0.62 + 0.62 * ((i * 0.371 + q * 0.618) % 1));
  const head = path[n - 1];
  // knobs on the head, and the short spurs that were cut back to two eyes
  for (let i = 0; i < 6; i++) {
    const a = i * GOLDEN + r(), out = new V(Math.cos(a), 0.5 + r() * 0.7, Math.sin(a) * 0.7).normalize(), l = i < 3 ? 0.045 + r() * 0.03 : 0.07 + r() * 0.06, at = head.clone().add(new V(0, (r() - 0.4) * 0.05, 0));
    g.group(0.05 + r() * 0.3, at);
    g.limb([at, at.clone().addScaledVector(out, l * 0.6), at.clone().addScaledVector(out, l)], i < 3 ? [w * 0.95, w * 0.80, w * 0.35] : [0.0085, 0.0062, 0.0056], 5, i < 3 ? wood : cane(), -0.55, i < 3 ? BARK : undefined);
  }
  // a cane goes up out of the head, over in an arch, and along the wire to where the next vine begins; most have one, some two
  const sides = r() < 0.45 ? [1, -1] : [r() < 0.5 ? 1 : -1];
  for (const side of sides) {
    const l = 0.62 + r() * 0.22, up = WIRE - tall + 0.05 + r() * 0.05, c = cane(), k = 0.0044 + r() * 0.0012, z = head.z, joints = 11;
    const at = (t: number) => { const s = Math.min(1, t / 0.34), high = tall - 0.02 + (up + 0.02) * Math.sin(Math.min(1, s * 1.15) * 1.571); return new V(head.x + side * l * t ** 1.25, t < 0.34 ? high : tall + up + (WIRE + 0.007 - tall - up) * Math.min(1, (t - 0.34) / 0.22) - (t > 0.9 ? (t - 0.9) * 0.25 : 0), z * (1 - Math.min(1, t * 2.2)) + (t > 0.45 ? 0.006 : 0)); };
    const line = Array.from({ length: joints + 1 }, (_, i) => at(i / joints).add(new V(0, (i & 1 ? 1 : -1) * 0.0022, 0)));
    g.group(0.01, line[0]);
    g.limb(line, line.map((_, i) => k * (1.25 - 0.55 * (i / joints)) * (i & 1 ? 1.12 : 0.94)), 5, c, -0.65);
    // buds, and a tie of willow or string
    for (let i = 2; i < joints; i++) { const p = line[i], o = new V(side * 0.35, i & 1 ? 0.9 : -0.2, i & 1 ? 0.3 : 0.9).normalize(); g.group(0.5 + r() * 0.45, p); g.limb([p, p.clone().addScaledVector(o, 0.012)], [0.0042, 0.0012], 3, scale(c, 0.8), -0.7); }
    for (const t of [0.62, 0.88]) { const p = at(t); g.group(0.3 + r() * 0.3, p); g.limb([p.clone().add(new V(-0.006, 0, 0)), p.clone().add(new V(0.006, 0, 0))], [0.0085, 0.0085], 5, [.30, .24, .13], -0.8); }
  }
  // the spur beside it has kept a cane that nobody has cut yet, now and then
  if (r() < 0.35) {
    const a = r() * 6.283, up = trail(r, head.clone(), new V(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.15).normalize(), 0.35 + r() * 0.35, 7, { sag: 0.06, crook: 0.06, zig: 0.008 }), c = cane();
    g.group(0.04, up[0]);
    g.limb(up, up.map((_, i) => 0.0046 - 0.0028 * (i / 7)), 4, c, -0.65);
    const q = along(up, 0.6);
    g.group(0.3, q.at);
    g.limb(trail(r, q.at, q.way.add(dirOn(r).multiplyScalar(0.5)).normalize(), 0.12, 3, { sag: 0.2 }), [0.0022, 0.0018, 0.0014, 0.0009], 3, c, -0.65);
  }
  // its bark comes off in strings
  for (let i = 0; i < 9; i++) {
    const q = along(path, 0.12 + r() * 0.75), a = r() * 6.283, out = new V(Math.cos(a), 0, Math.sin(a)), l = 0.06 + r() * 0.09, foot = q.at.clone().addScaledVector(out, w * 0.95);
    g.group(0.4 + r() * 0.5, foot);
    g.strap([foot, foot.clone().add(new V(out.x * 0.006, -l * 0.5, out.z * 0.006)), foot.clone().add(new V(out.x * 0.016, -l, out.z * 0.016))], (t) => 0.0035 * (1 - 0.6 * t), new V(-out.z, 0, out.x), () => scale([.150, .120, .092], 0.7 + r() * 0.5), () => -0.8);
  }
  return g.sized(H);
}
