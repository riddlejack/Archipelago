// The florist's chrysanthemum as it is set out in autumn: pinched back all summer until it is a close round dome, and then so
// full of flowers of one colour that hardly a leaf shows. Each flower is a disc of narrow petals with a smaller one over it,
// so that it has a middle and shades itself; between them it is dark.
import { mulberry } from './noise';
import { Plant, UP, V, dirOn, gauss, mixed, petal, scale, GOLDEN, type C3 } from './plant-body';
import type { Grown, Tuft } from './plant-bush';
import { PLUMELET, POMPON, SMALL, SOLID, TUFT, onSheet } from './plant-sheet';

/** `R`: how far it spreads, in its own heights. `flower` null: still in leaf. */
export function mum(seed: number, leaf: C3, flower: C3 | null, H: number, R: number): Grown {
  const r = mulberry(seed), g = new Plant(), rad = R * H, skinned = 4.3 * rad * (0.45 * rad + 0.62 * H), size = Math.max(0.0095, Math.sqrt(skinned / (Math.PI * 0.52 * 980))), ph = r() * 6.283, tone = 0.95 + r() * 0.1;
  // so many that they touch: the skin of the dome over what one of them covers
  const n = Math.round(Math.max(60, skinned / (Math.PI * size * size * 0.52)));
  g.trim = true; // (a leaf grown to stand for its neighbors hid the flowers: from ten meters a bed in full bloom was green)
  const lumps = Array.from({ length: 9 }, () => ({ d: dirOn(r).setY(r() * 0.8).normalize(), k: (r() - 0.45) * 0.30 }));
  /** where the dome's skin lies that way from its middle, a little lumpy, steep at the sides */
  const skin = (v: number, a: number, out = 1): THREE3 => {
    const s = Math.sqrt(Math.max(0, 1 - v * v)) ** 0.72, d = new V(Math.cos(a) * s, v, Math.sin(a) * s), k = out * (1 + lumps.reduce((t, b) => t + b.k * Math.max(0, d.dot(b.d)) ** 5, 0));
    return new V(d.x * rad * k, H * (0.13 + 0.87 * Math.max(0, v) ** 0.86) * k, d.z * rad * k);
  };
  const tufts: Tuft[] = [];
  for (let i = 0; i < 60; i++) { const v = 1 - (i + 0.5) / 60, p = skin(v, i * GOLDEN + ph, 0.93); tufts.push({ p, way: new V(p.x / rad, v + 0.2, p.z / rad).normalize(), len: 0.03 }); }
  const hue: C3 = flower ? petal(flower) : leaf;
  g.shell(tufts, scale(mixed(leaf, hue, flower ? 0.72 : 0), 0.62), mulberry(seed + 1), scale(mixed(leaf, hue, flower ? 0.9 : 0), 0.86), H);
  // under the flowers it is all leaves, close as thatch and in the shade: no ground is seen through it
  const under = scale(mixed(leaf, hue, flower ? 0.25 : 0), 0.55), rings = [0, 0.3, 0.62, 0.88].map((v) => Array.from({ length: 10 }, (_, i) => skin(v, (i / 10) * 6.283 + v * 2, 0.92))), top = skin(1, 0, 0.92);
  g.group(0, new V(0, 0.3 * H, 0));
  const rows = rings.map((ring, k) => ring.map((p) => { const c = scale(under, 0.75 + r() * 0.5); return g.vert(p.x, k ? p.y : 0, p.z, new V(p.x / rad, 0.4 + k * 0.4, p.z / rad).normalize(), ...onSheet(SOLID, 0, 0.5), c, 0.30 + 0.16 * k); })), cap = g.vert(top.x, top.y, top.z, UP, ...onSheet(SOLID, 0, 0.5), under, 0.8);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 10; i++) { const e = (i + 1) % 10; g.tri(rows[k][i], rows[k][e], rows[k + 1][e], rows[k][i], rows[k + 1][e], rows[k + 1][i]); }
  for (let i = 0; i < 10; i++) g.tri(rows[3][i], rows[3][(i + 1) % 10], cap);
  g.heart(tufts, SMALL, flower ? 70 : 120, 0.075, 0.46, flower ? mixed(leaf, hue, 0.55) : leaf, mulberry(seed + 2), 0.45, 0.8);
  if (flower) for (let i = 0; i < n; i++) {
    const v = 1 - ((i + 0.4) / n) ** 1.28 * 1.02, a = i * GOLDEN + ph + gauss(r) * 0.045, at = skin(v, a, 0.985 + r() * 0.05), face = new V((at.x / rad) * 1.05, 0.30 + 0.9 * Math.max(0, v), (at.z / rad) * 1.05).add(dirOn(r).multiplyScalar(0.24)).normalize();
    const x = new V(1, 0, 0.02).cross(face).normalize().applyAxisAngle(face, r() * 6.283), z = face.clone().cross(x), l = size * (0.80 + r() * 0.42), age = r();
    // a few are past their best, a few not yet open; and those low down stand in the shade of the rest
    const own = scale(age < 0.10 ? mixed(hue, [.10, .065, .035], 0.35 + r() * 0.25) : hue, tone * (0.86 + r() * 0.26), gauss(r) * 0.05), sky = 0.34 + 0.66 * Math.min(1, Math.max(0, v) * 1.5 + 0.12), lot = (i * 0.7549) % 1, rank = lot < 0.56 ? 0 : 0.05 + (lot - 0.56) * 1.4; // most are the body of it: they stay, and never grow into flowers as large as a hand: a dome with half its flowers gone is a cabbage
    g.group(rank, at);
    disc(g, at, x, z, l, face, scale(own, 0.86), sky);
    const y = x.clone().applyAxisAngle(face, 0.5 + r());
    if (i % 5 > 1) continue;
    g.group(lot * 0.5 + 0.12, at);
    disc(g, at.addScaledVector(face, l * 0.24), y, face.clone().cross(y), l * 0.62, face, own, Math.min(1, sky * 1.08));
  }
  // the leaves: small, notched, a skirt of them round its foot, and here and there one between two flowers
  const low = flower ? 74 : 230;
  for (let i = 0; i < low; i++) {
    const v = flower ? (i < 52 ? 0.02 + r() * 0.22 : 0.2 + r() * 0.75) : 1 - (i + 0.5) / low, p = skin(v, i * GOLDEN * 1.7 + ph, flower ? 0.93 : 0.95), out = new V(p.x / rad, 0.28 + v, p.z / rad).add(dirOn(r).multiplyScalar(0.4)).normalize(), wide = out.clone().cross(UP).normalize().addScaledVector(UP, (r() - 0.5) * 0.8).normalize(), l = 0.045 + r() * 0.022;
    p.y = Math.max(0.012, p.y - (flower && i < 52 ? 0.05 * H : 0));
    g.group(0.08 + ((i * 0.618) % 1) * 0.85, p);
    g.card(p, out.multiplyScalar(l), wide.multiplyScalar(l * 0.46), SMALL, out.clone().normalize().addScaledVector(UP, 0.6).normalize(), scale(leaf, 0.72 + r() * 0.5, (r() - 0.5) * 0.10), 0.35 + 0.5 * v);
  }
  return { plant: g.sized(H), radius: R, tall: H };
}

/** Fountain grass: a hundred thin blades out of one foot, bowing over on every side, and over them soft tails on stalks that nod. `tail`: their colour. */
export function fountain(seed: number, leaf: C3, tail: C3, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tufts: Tuft[] = [], flat = (a: number) => new V(Math.cos(a), 0, Math.sin(a));
  /** a bow that rises `up` and falls away outward */
  const bow = (a: number, s: number, up: number, out: number, drop: number, n = 6): THREE3[] => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), q = s + out * (0.55 * t + 0.45 * t * t); return new V(Math.cos(a) * q, -0.02 + up * (1.9 * t - (0.9 + drop) * t * t), Math.sin(a) * q); });
  for (let i = 0; i < 40; i++) { // the body of the tuft, blade beside blade
    const a = i * GOLDEN + r(), q = Math.sqrt((i + 0.5) / 40), path = bow(a, 0.05 * q, H * (0.78 - 0.26 * q), H * (0.14 + 0.62 * q), 0.10 + 0.42 * q, 5), k = 0.7 + r() * 0.5;
    tufts.push({ p: path[4].clone(), way: flat(a).addScaledVector(UP, 0.6).normalize(), len: 0.09 * H }, { p: path[2].clone(), way: flat(a).addScaledVector(UP, 0.9).normalize(), len: 0.09 * H });
    g.group(((i * 0.7549) % 1) * 0.5, path[0]);
    g.strap(path, (t) => H * (0.035 + 0.10 * t), flat(a + 1.57 + (r() - 0.5) * 0.7), (t) => scale(leaf, k * (0.45 + 0.6 * t)), (t) => 0.25 + 0.75 * t, TUFT);
  }
  for (let i = 0; i < 170; i++) { // and those that part from it, each by itself
    const a = r() * 6.283, q = Math.sqrt(r()), path = bow(a, 0.05 * q, H * (0.88 - 0.30 * q) * (0.8 + r() * 0.3), H * (0.16 + 0.80 * q) * (0.8 + r() * 0.4), 0.30 + 0.45 * r()), k = 0.75 + r() * 0.7, dry = r() < 0.12;
    g.group(0.12 + r() * 0.8, path[0]);
    g.strap(path, (t) => 0.0030 * (1 - t ** 3) + 0.0007, flat(a + 1.57 + (r() - 0.5) * 0.9), (t) => scale(dry ? [.23, .17, .10] : leaf, k * (0.55 + 0.6 * t)), (t) => 0.3 + 0.7 * t);
  }
  for (let i = 0; i < 26; i++) {
    const a = i * GOLDEN + r() * 0.8, q = Math.sqrt((i + 0.5) / 26), path = bow(a, 0.04 * q, H * (1.04 - 0.24 * q) * (0.93 + r() * 0.12), H * (0.12 + 0.62 * q), 0.12 + 0.26 * q, 8), c = scale(tail, 0.8 + r() * 0.4, (r() - 0.5) * 0.1), side = flat(a + 1.57);
    const rank = 0.03 + r() * 0.35;
    g.group(rank, path[0]);
    g.strap(path.slice(0, 7), () => 0.0021, side, () => scale(c, 0.6), () => 0.7);
    const e = path[7], b = path[6], ax = e.clone().sub(b).normalize().multiplyScalar(0.11 + r() * 0.05), up = side.clone().cross(ax).normalize();
    ax.y -= 0.02 + q * 0.03;
    for (const w of [side, up]) { g.group(rank, b); g.card(b, ax, w.clone().multiplyScalar(0.019), PLUMELET, UP, scale(c, 0.85), 0.95, c, 0.85); }
  }
  g.shell(tufts, scale(leaf, 0.7), r, scale(mixed(leaf, tail, 0.3), 0.9), H);
  return { plant: g.sized(H), radius: 0.72, tall: H };
}

/** One layer of a flower, laid on the dome: it stays where it was put and never turns to whoever looks, as a spray may (`card`). */
function disc(g: Plant, at: THREE3, x: THREE3, z: THREE3, rad: number, n: THREE3, c: C3, sky: number): void {
  const o = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => { const u = (t * 2 - 1) * rad, v = s * rad, dip = -0.22 * rad, round = n.clone().addScaledVector(x, (t * 2 - 1) * 0.55).addScaledVector(z, s * 0.55).normalize(); return g.vert(at.x + x.x * u + z.x * v + n.x * dip, at.y + x.y * u + z.y * v + n.y * dip, at.z + x.z * u + z.z * v + n.z * dip, round, ...onSheet(POMPON, s, t), c, sky); });
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
}

type THREE3 = InstanceType<typeof V>;
