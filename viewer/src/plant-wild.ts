// Plants that are no shrub: big grasses and spinifex, bracken, sword-leaved rosettes, cacti, palms, canes. In metres, then
// brought to their own height. Each has a far shape of the same number of pieces as a bush has (Plant.shell, or `columns` here).
import type * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { GOLDEN, Plant, UP, V, dirOn, gauss, mixed, scale, type C3, type R } from './plant-body';
import { limbs, wooden, type Grown } from './plant-bush';
import { BARK, BLOT, BRACKEN, BRACTS, CANE, CORYMB, FAN, JOINT, PAD, PETALS, PINNA, PLUME, RIB, ROUND, SHEAF, SOLID, SPIKELET, SPIKES, SPINES, SWORD, TUFT, onSheet } from './plant-sheet';

type P3 = THREE.Vector3;
const flat = (a: number) => new V(Math.cos(a), 0, Math.sin(a));
const done = (g: Plant, tops: { p: P3; len: number }[], leaf: C3, r: R, H: number, top?: C3): Grown => {
  g.shell(tops, leaf, r, top, H);
  return { plant: g.sized(H), radius: Math.max(...tops.map((t) => Math.hypot(t.p.x, t.p.z) + t.len * 0.2)) / H, tall: H };
};

/** A tall grass in a clump: tufts arching from one foot, single blades before them, seed heads over all. */
export function tussock(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), foot = 0.15 * H + 0.03, tops: { p: P3; len: number }[] = [], straw = bloom ?? mixed(leaf, [.34, .27, .15], 0.6);
  const arch = (d: P3, s: number, len: number, lean: number): P3[] => [0, 0.36, 0.7, 1].map((t) => new V(d.x * (s + len * lean * (0.35 * t + 0.75 * t * t)), -0.03 + len * (1.02 * t - (0.18 + lean * 0.42) * t * t), d.z * (s + len * lean * (0.35 * t + 0.75 * t * t))));
  for (let i = 0; i < 74; i++) {
    const a = i * GOLDEN + r() * 0.5, q = Math.sqrt((i + 0.5) / 74), d = flat(a), len = H * (0.92 - q * 0.10) * (0.85 + r() * 0.3), path = arch(d, foot * q, len, q * (0.72 + r() * 0.55)), old = q > 0.75 && r() < 0.6, k = 0.78 + r() * 0.44, c = old ? scale([.26, .205, .115], k) : scale(leaf, k, (r() - 0.5) * 0.1), wide = flat(a + 1.57 + (r() - 0.5) * 0.7);
    tops.push({ p: path[3].clone(), len: 0.1 * H }, { p: path[2].clone(), len: 0.1 * H }, { p: path[1].clone(), len: 0.1 * H });
    g.group(((i * 0.7549) % 1) * 0.42, path[0]);
    g.strap(path, (t) => len * (0.12 + 0.36 * t - 0.06 * t * t), wide, (t) => scale(c, 0.56 + 0.44 * t), (t) => 0.30 + 0.70 * Math.min(1, t * 1.4), TUFT);
  }
  for (let i = 0; i < 90; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()), len = H * (0.75 + r() * 0.35), path = arch(flat(a), foot * q, len, q * (0.75 + r() * 0.8)), k = 0.8 + r() * 0.6, c = r() < 0.25 ? straw : leaf, w = flat(r() * 6.283);
    g.group(0.25 + r() * 0.75, path[0]);
    g.strap(path, (t) => 0.0044 * (1 - t ** 3) + 0.0010, w, (t) => scale(c, k * (0.6 + 0.6 * t)), (t) => 0.3 + 0.7 * t);
  }
  for (let i = 0; i < 28; i++) {
    const a = i * GOLDEN + r(), q = Math.sqrt((i + 0.5) / 28), len = H * (1.0 + r() * 0.26), path = arch(flat(a), foot * q * 0.7, len, q * 0.42), c = scale(straw, 0.8 + r() * 0.4), wide = flat(a + 1.57 + (r() - 0.5));
    g.group(0.10 + r() * 0.6, path[0]);
    g.strap(path.slice(0, 4), () => 0.0022, wide, () => scale(c, 0.8), () => -0.8);
    const e = path[3], b = path[2], ax = e.clone().sub(b).normalize().multiplyScalar(H * 0.30);
    g.group(0.05 + r() * 0.5, b);
    g.card(e.clone().addScaledVector(ax, -0.72), ax, wide.clone().multiplyScalar(H * 0.055), PLUME, UP, c, 0.95, undefined, 0.8);
  }
  for (let i = 0; i < 26; i++) { // last year's leaves hang round its foot, gone grey
    const a = i * GOLDEN + r() * 0.6, len = H * (0.42 + r() * 0.34), d = flat(a), q = foot * (0.8 + r() * 0.5), path = [0, 0.4, 0.75, 1].map((t) => new V(d.x * (q + len * (0.75 * t)), Math.max(0.012, len * (0.62 * t - 0.72 * t * t)), d.z * (q + len * 0.75 * t))), k = 0.7 + r() * 0.5;
    g.group(0.10 + r() * 0.8, path[0]);
    g.strap(path, (t) => len * (0.14 + 0.30 * t - 0.10 * t * t), flat(a + 1.57 + (r() - 0.5) * 0.5), (t) => scale([.235, .205, .155], k * (0.55 + 0.45 * t)), (t) => 0.22 + 0.55 * t, TUFT);
  }
  return done(g, tops, scale(leaf, 0.85), r, H * 1.02);
}

/** Spinifex: a dome of needles, each a millimetre or two thick and most of them long dead. `ring`: an old one, whose middle has died and left a broken ring. */
export function hummock(seed: number, leaf: C3, bloom: C3 | null, H: number, R: number, ring = false): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], rad = H * R, bumps = Array.from({ length: 5 }, () => ({ d: dirOn(r).setY(0.4 * r()).normalize(), k: 0.10 + r() * 0.14 })), N = Math.round(Math.min(700, 280 + 460 * rad));
  const straw: C3 = [.43, .345, .185], ash: C3 = [.34, .305, .24], own = mixed(mixed(straw, ash, 0.20 + r() * 0.2), leaf, 0.12 + r() * 0.2), gap = r() * 6.283;
  g.trim = g.faced = true; // (needles grown to twice their size are straps, and a picture of so many that each is thinner than a dot comes out black)
  for (let i = 0; i < N; i++) {
    const v = 1 - (i + 0.5) / N * 1.02, s = Math.sqrt(1 - v * v), a = i * GOLDEN, d = new V(s * Math.cos(a), Math.max(0, v), s * Math.sin(a)), swell = 0.86 + bumps.reduce((t, b) => t + b.k * Math.max(0, d.dot(b.d)) ** 3, 0), len = (0.16 + r() * 0.15) * Math.min(1.2, 0.5 + H);
    const p = new V(d.x * rad * swell, d.y * H * swell * 0.94, d.z * rad * swell);
    if (ring) { // so many small tussocks round what is gone
      const b = ((i * 0.618034) % 1) * 6.283, part = 0.5 + 0.5 * Math.sin(b * 3 + gap) * Math.sin(b * 2 + gap * 2);
      if (part < 0.16) continue;
      const w = rad * (0.24 + 0.12 * part), tall = H * (0.55 + 0.45 * part);
      p.set(Math.cos(b) * (rad - w) + d.x * w, d.y * tall * 0.94, Math.sin(b) * (rad - w) + d.z * w);
    }
    const way = d.clone().addScaledVector(UP, 0.10 + r() * 0.45).add(dirOn(r).multiplyScalar(0.42)).normalize(), b = r() * 6.283, wide = flat(b).cross(way).normalize().multiplyScalar(len * (0.30 + r() * 0.16)), k = 0.92 + r() * 0.16, lot = r();
    const c = mixed(own, lot < 0.62 ? straw : lot < 0.86 ? ash : leaf, 0.16 + r() * 0.12); // (one needle is green and the next is gray: a whole spray of one color is a feather)
    tops.push({ p: p.clone(), len: 0.05 });
    const f = p.clone().addScaledVector(way, -len * 0.82);
    if (f.y < 0) f.y = 0;
    g.group(((i * 0.7549) % 1), f);
    g.card(f, way.multiplyScalar(len), wide, SPIKES, d.clone().add(dirOn(r).multiplyScalar(0.07)).normalize(), scale(c, k * 0.70), 0.60 + 0.40 * Math.min(1, 0.25 + v), scale(c, k), 0.70);
  }
  g.heart(tops, SPIKES, 80, Math.min(0.22, 0.4 * H), 0.42, scale(own, 0.92), r, 0.30, 0.64); // (last year's needles, bleached as well: dark ones showed as black clumps wherever the outer ones were few)
  if (bloom && !ring) for (let i = 0; i < 26; i++) { // seed heads on thin straws
    const a = i * GOLDEN, q = Math.sqrt((i + 0.5) / 26) * 0.75, f = new V(Math.cos(a) * q * rad, H * 0.8 * Math.sqrt(1 - q * q), Math.sin(a) * q * rad), way = new V(f.x * 0.4, H, f.z * 0.4).normalize().add(dirOn(r).multiplyScalar(0.12)), len = 0.28 + r() * 0.22;
    g.group(0.2 + r() * 0.7, f);
    g.card(f, way.multiplyScalar(len), flat(a).multiplyScalar(len * 0.2), SPIKELET, UP, scale(bloom, 0.8 + r() * 0.4), 0.95, undefined, 0.85);
  }
  // from afar a few whole sheaves of needles, leaning out all round: a closed skin is a boulder, whatever is drawn on it
  g.solid = true;
  const round = Math.max(...tops.map((t) => Math.hypot(t.p.x, t.p.z)));
  for (const under of [false, true]) for (let i = 0; i < 14; i++) {
    const rim = i < 9, a = (rim ? i / 9 : i / 5 + 0.13) * 6.283 + r() * 0.5 + (under ? 0.35 : 0), d = flat(a), side = flat(a + 1.57), q = round * (ring ? (rim ? 0.62 : 0.40) : rim ? 0.42 : 0.14) * (under ? 0.7 : 1), lean = rim ? 0.62 + r() * 0.3 : 0.22 + r() * 0.2, L = H * (rim ? 0.86 : 1.02) * (0.86 + r() * 0.28) * (under ? 0.8 : 1), foot = new V(d.x * q, -0.02, d.z * q), c = scale(own, (under ? 0.8 : 0.94) + r() * 0.24);
    g.group(under ? -1 : -1.2, foot);
    g.card(foot, new V(d.x * round * lean * 0.8, L, d.z * round * lean * 0.8), side.multiplyScalar(round * (rim ? 0.50 : 0.62)), SHEAF, d.clone().multiplyScalar(rim ? 0.7 : 0.2).add(UP).normalize(), scale(c, 0.8), under ? 0.6 : 0.95, c, 0.6);
  }
  g.group(-2, new V(0, 0.1 * H, 0));
  const w = round * 0.95, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * w, 0, z * w, UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  return { plant: g.sized(H), radius: Math.max(...tops.map((t) => Math.hypot(t.p.x, t.p.z) + 0.03)) / H, tall: H };
}

/** Bracken: a few fronds from one creeping root, each alone on a tall stalk, its blade bent over level and three times cut. */
export function bracken(seed: number, leaf: C3, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], fronds: { neck: P3; a: number; L: number }[] = [], n = 7, stalk: C3 = leaf[0] > leaf[1] ? [.14, .075, .035] : [.115, .115, .045];
  for (let i = 0; i < n; i++) {
    const a0 = i * GOLDEN + r() * 0.8, q = i ? 0.14 + r() * 0.42 : 0, foot = new V(Math.cos(a0) * q, -0.03, Math.sin(a0) * q), a = r() * 6.283, d = flat(a), side = flat(a + 1.57), h = H * (0.62 + r() * 0.36), L = h * (0.68 + r() * 0.2), k = 0.78 + r() * 0.44, c = scale([leaf[0] * 1.42, leaf[1] * 1.40, leaf[2] * 1.65], k, (r() - 0.35) * 0.2); // (measured on a real graphics card, which draws it yellower and darker than the cloud's stand-in does)
    const up = 0.62 + r() * 0.5, neck = new V(foot.x + d.x * 0.08 * h, h * 0.46, foot.z + d.z * 0.08 * h), rib = (t: number) => new V(neck.x + d.x * L * (0.55 * t + 0.27 * t * t), neck.y + h * up * (0.95 * t - 0.42 * t * t), neck.z + d.z * L * (0.55 * t + 0.27 * t * t)); // it stands on its stalk, leans out, and nods at the tip
    g.group(0.04 + i * 0.05, foot);
    g.limb([foot, foot.clone().lerp(neck, 0.5).addScaledVector(d, -0.015), neck], [0.0055, 0.0048, 0.0036], 3, stalk, -0.6, SOLID);
    g.group(0.30 + i * 0.02, neck); // and what bears the leaf goes when its feathers go
    g.limb([neck, rib(0.35), rib(0.75)], [0.0036, 0.0026, 0.0014], 3, stalk, -0.6, SOLID);
    for (const t of [0, 0.4, 0.9]) tops.push({ p: rib(t), len: 0.16 });
    fronds.push({ neck, a, L });
    const pairs = 8;
    for (let j = 0; j < pairs; j++) for (const s of [-1, 1]) {
      const t = 0.02 + (j / pairs) ** 0.88 * 0.90, at = rib(t), l = L * 0.62 * (1 - t) ** 0.8 * (0.92 + r() * 0.16) + 0.02, fwd = 0.30 + t * 0.35, way = side.clone().multiplyScalar(s).addScaledVector(d, fwd).normalize(), droop = 0.10 + r() * 0.14, path = [0, 0.5, 1].map((u) => at.clone().addScaledVector(way, l * u).add(new V(0, l * (0.16 * u - (0.18 + droop) * u * u), 0))), wide = way.clone().cross(UP).addScaledVector(UP, (r() - 0.5) * 0.3).normalize();
      g.group((j / pairs) * 0.45 + i * 0.03, at);
      const lit = 0.76 + 0.46 * r(), sky = Math.min(1, 0.24 + 0.92 * (at.y / H) ** 1.6) * (0.72 + 0.28 * r()); // the top of the stand takes the light, and what is under it is in the dark
      g.strap(path, () => l * 0.27, wide, (u) => scale(c, lit * (0.74 + 0.36 * u)), (u) => sky * (0.6 + 0.4 * u), PINNA);
    }
    const e = rib(0.86), way = rib(1).sub(e).normalize();
    g.group(0.03 + i * 0.03, e);
    g.card(e, way.clone().multiplyScalar(L * 0.24), side.clone().multiplyScalar(L * 0.07), PINNA, UP, c, 0.95);
  }
  // from afar each frond is one drawing, bent over at its neck; under them the same again, smaller and in the shade
  g.solid = true;
  const far: C3 = [leaf[0] * 1.10, leaf[1] * 1.12, leaf[2] * 1.5]; // (as gray as the near ones, which have the sky on every leaflet, or the stand changes its colour along a line)
  for (const under of [false, true]) for (let i = 0; i < 14; i++) {
    const f = fronds[i % n], more = i >= n, a = more ? i * GOLDEN + r() : f.a, d = flat(a), side = flat(a + 1.57), low = under ? 0.55 : more ? 0.82 : 1, L = f.L * 1.12 * (under ? 0.9 : 1), foot = more || under ? f.neck.clone().add(new V(gauss(r) * 0.12, 0, gauss(r) * 0.12)).setY(f.neck.y * low) : f.neck, rise = (more ? 0.28 : 0.42) + r() * 0.2;
    g.group(under ? -1 : -1.2, foot);
    g.card(foot, d.clone().multiplyScalar(L * 0.95).setY(L * rise), side.clone().multiplyScalar(L * 0.52).setY((r() - 0.5) * 0.3 * L), BRACKEN, d.clone().multiplyScalar(0.2).add(UP).normalize(), scale(far, (under ? 1.0 : 1.18) + r() * 0.34), under ? 0.6 : 0.95, undefined, 0.85);
  }
  g.group(-2, new V(0, 0.1 * H, 0));
  const w = 0.55 * H, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * w, 0, z * w, UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
  return { plant: g.sized(H), radius: Math.max(...tops.map((t) => Math.hypot(t.p.x, t.p.z) + 0.03)) / H, tall: H };
}

/** A sword leaf, stiff and guttered. */
function sword(g: Plant, foot: P3, d: P3, rise: number, len: number, half: number, c: C3, rank: number, occ: number, droop = 0, segs = 4, cell = SWORD, k = 1): void {
  const side = new V(-d.z, 0, d.x), way = (t: number) => { const a = rise + (droop > 0 ? -droop : 0.25) * t; return new V(d.x * Math.cos(a), Math.sin(a), d.z * Math.cos(a)); }, path = [foot];
  for (let i = 1; i <= segs; i++) path.push(path[i - 1].clone().addScaledVector(way(i / segs), len / segs));
  g.group(rank, foot);
  g.strap(path, (t) => half * (t < 0.35 ? 0.72 + 0.8 * t : Math.max(0.03, ((1 - t) / 0.65) ** 0.75)), side, (t) => scale(c, k * (0.40 + 0.66 * t)), (t) => occ * (0.35 + 0.65 * Math.min(1, t * 1.5)), cell, 0.42);
}

/** Agave, aloe, and (`thin`) a yucca without its trunk: swords in a spiral, upright in the middle, level at the edge. An agave flowers on a mast with arms, the rest on a spike. */
export function rosette(seed: number, leaf: C3, bloom: C3 | null, H: number, thin: boolean): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], n = thin ? 84 : 40, L = H * 1.02;
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.5) / n), d = flat(i * GOLDEN + r() * 0.12), rise = 1.48 - q * (1.36 + r() * 0.14), len = L * (0.78 + 0.26 * Math.sin(q * 2.6)) * (0.93 + r() * 0.14), foot = new V(d.x * 0.10 * L * q, L * (0.05 + 0.10 * (1 - q)), d.z * 0.10 * L * q), old = q > 0.93 && r() < 0.6;
    tops.push({ p: foot.clone().addScaledVector(d, len * Math.cos(rise)).add(new V(0, len * Math.sin(rise) * 0.95, 0)), len: 0.05 }, { p: foot.clone().addScaledVector(d, len * 0.5 * Math.cos(rise)).add(new V(0, len * 0.5 * Math.sin(rise), 0)), len: 0.05 });
    sword(g, foot, d, rise, len, len * (thin ? 0.024 : 0.098), old ? [.21, .165, .11] : scale(leaf, ((thin ? 0.62 : 0.80) + r() * 0.24) * (1 - 0.42 * q * q), (r() - 0.5) * 0.06), ((i * 0.7549) % 1) * 0.8, 0.30 + 0.62 * (1 - q * 0.6), // (the low ones lie in the shade of the rest)
      0, thin ? 2 : 4);
  }
  if (bloom) { // it flowers once, on a mast
    const mast = !thin && H > 0.8, T = H * (mast ? 2.6 : 1.0), base = new V(0, H * 0.3, 0), top = new V(gauss(r) * 0.12 * T, H * 0.5 + T, gauss(r) * 0.12 * T), pole = [base, base.clone().lerp(top, 0.33), base.clone().lerp(top, 0.7), top];
    g.mast = 0.5 + T / H;
    g.group(0.03, base);
    g.limb(pole, [0.030 * H, 0.026 * H, 0.018 * H, 0.008 * H], 6, scale([.16, .15, .075], 0.9), -0.9, SOLID);
    for (let i = 0; i < (mast ? 15 : 26); i++) {
      const t = mast ? 0.5 + (i / 15) * 0.5 : 0.25 + (i / 26) * 0.75, at = base.clone().lerp(top, t), d = flat(i * GOLDEN), l = H * (mast ? 0.42 * (1.15 - t) : 0.13), e = at.clone().addScaledVector(d, l).add(new V(0, l * 0.35, 0));
      g.group(0.04 + r() * 0.2, at);
      if (mast) g.strap([at, at.clone().lerp(e, 0.5).add(new V(0, -l * 0.08, 0)), e], () => 0.006 * H, new V(-d.z, 0, d.x), () => [.15, .14, .07], () => -0.9);
      for (let q = 0; q < 2; q++) g.card(e.clone().add(new V(0, -l * 0.1, 0)), UP.clone().addScaledVector(d, 0.3).multiplyScalar(l * 0.55), flat(r() * 3.1).multiplyScalar(l * 0.36), mast ? CORYMB : PETALS, UP, scale(bloom, 0.6 + r() * 0.4), 0.95, undefined, 0.8);
    }
  }
  return done(g, tops, scale(leaf, 0.9), r, H);
}

/** A trunk or a forked few of them, each ending in a ball of swords over a skirt of dead ones: Joshua tree, tree yucca, dragon tree, frailejon. */
export function yucca(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], L = Math.min(0.42, 0.20 + 0.06 * H), many = H < 1.8 ? 1 : H < 2.6 ? 3 : Math.round(3 + H * 1.9), ends: P3[] = [], spread = H * 0.36;
  for (let i = 0; i < many; i++) { const a = i * GOLDEN + r(), q = Math.sqrt(i / many); ends.push(new V(Math.cos(a) * q * spread + gauss(r) * 0.1, (H - L * 0.9) * (many === 1 ? 1 : 0.62 + 0.38 * (1 - q * q) * (0.8 + r() * 0.4) - r() * 0.10), Math.sin(a) * q * spread + gauss(r) * 0.1)); }
  const k = limbs(r, [{ p: new V(0, -0.05, 0), way: UP.clone() }], [new V(gauss(r) * 0.1, H * 0.34, gauss(r) * 0.1), ...ends], { crook: 0.32, step: 0.26, hug: 0.30 });
  wooden(g, k, r, { tip: 0.055, swell: 0.36, most: 0.17, bark: () => scale([.145, .125, .10], 0.85 + r() * 0.3), dark: () => 0.72, keep: 0.4, round: true });
  for (const e of ends) {
    const from = k.reduce((b, n) => (n.p.distanceToSquared(e) < b.p.distanceToSquared(e) ? n : b), k[0]), up = from.way.clone().lerp(UP, 0.35).normalize(), x = new V(1, 0, 0).cross(up).normalize(), z = up.clone().cross(x), l = L * (0.9 + r() * 0.2), rk = r() * 0.02;
    for (const s of [0.9, 0.35, -0.6]) for (let q = 0; q < 6; q++) tops.push({ p: e.clone().addScaledVector(up, s * l).addScaledVector(x, Math.cos(q * 1.05) * l * 0.75).addScaledVector(z, Math.sin(q * 1.05) * l * 0.75), len: 0.06 });
    const n = 74, lay = (i: number, m: number, lo: number, hi: number, c: C3, half: number, rank: number, len: number) => {
      const t = (i + 0.5) / m, a = i * GOLDEN, lat = lo + (hi - lo) * t, d = x.clone().multiplyScalar(Math.cos(a) * Math.cos(lat)).addScaledVector(z, Math.sin(a) * Math.cos(lat)).addScaledVector(up, Math.sin(lat)).normalize(), side = d.clone().cross(up).normalize(), foot = e.clone().addScaledVector(up, l * (hi > 0 ? 0.30 * t - 0.1 : -0.1 - 0.9 * t)), path = [foot, foot.clone().addScaledVector(d, len * 0.5), foot.clone().addScaledVector(d, len).add(new V(0, -len * 0.05, 0))];
      g.group(rank, foot);
      g.strap(path, (f) => half * (f < 0.6 ? 1 : 0.05), side, (f) => scale(c, 0.55 + 0.55 * f), (f) => 0.35 + 0.65 * f, SWORD);
    };
    for (let i = 0; i < n; i++) lay(i, n, -0.35, 1.45, scale(leaf, 0.8 + r() * 0.4, (r() - 0.5) * 0.06), 0.011 + 0.006 * L, rk + ((i * 0.7549) % 1) * 0.8, l * (0.9 + r() * 0.2));
    for (let i = 0; i < 40; i++) lay(i, 40, -0.85, -1.35, scale([.26, .215, .15], 0.7 + r() * 0.5), 0.011, 0.06 + ((i * 0.7549) % 1) * 0.8, l * (0.75 + r() * 0.3));
    if (bloom && r() < 0.7) for (let q = 0; q < 9; q++) { const f = e.clone().addScaledVector(up, l * (0.55 + q * 0.13)), d = flat(q * GOLDEN).addScaledVector(up, 0.8).normalize(); g.group(0.03 + q * 0.03, f); g.card(f, d.multiplyScalar(l * (0.62 - q * 0.035)), flat(q * GOLDEN + 1.5).multiplyScalar(l * 0.26), PETALS, UP, scale(bloom, 0.75 + r() * 0.25), 0.95, undefined, 0.8); }
  }
  return done(g, tops, scale(leaf, 0.8), r, H);
}

/** Prickly pear: pads on the rims of pads, facing every way, reaching up from a sprawl. */
export function pricklypear(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], size = Math.min(0.085 + 0.05 * Math.min(1.6, H), 0.03 + 0.15 * H), pads: { foot: P3; up: P3; side: P3; a: number; b: number; gen: number }[] = [];
  const add = (foot: P3, up: P3, face: number, k: number, gen: number) => { const side = flat(face).addScaledVector(up, -flat(face).dot(up)).normalize(); pads.push({ foot, up: up.clone().normalize(), side, a: size * k * (0.92 + r() * 0.2), b: size * k * (0.74 + r() * 0.16), gen }); };
  const first = Math.round(6 + H * 5), lie = H < 0.6 ? 1.5 : 0.55; // (the low kinds of the plains and the desert lean on the ground, two or three pads high)
  for (let i = 0; i < first; i++) { const a = i * GOLDEN + r(), q = Math.sqrt(i / first) * H * 0.55; add(new V(Math.cos(a) * q, -0.03, Math.sin(a) * q), new V(Math.cos(a) * lie * (0.3 + r()), 1, Math.sin(a) * lie * (0.3 + r())), r() * 3.14, 1.1, 0); }
  for (let i = 0; i < pads.length && pads.length < 66; i++) {
    const p = pads[i], high = p.foot.y + p.up.y * p.a * 2;
    if (high > H * (0.80 + r() * 0.2) || p.gen > 6) continue;
    const n = r() < 0.18 && p.gen ? 1 : r() < 0.7 ? 2 : 3;
    for (let q = 0; q < n; q++) { const w = ((q + 0.5) / n - 0.5) * 2.1 + gauss(r) * 0.3, foot = p.foot.clone().addScaledVector(p.up, p.a * (1 + Math.cos(w) * 0.95)).addScaledVector(p.side, p.b * Math.sin(w) * 0.95), out = p.up.clone().multiplyScalar(Math.cos(w)).addScaledVector(p.side, Math.sin(w)).addScaledVector(UP, 0.65).add(dirOn(r).multiplyScalar(0.3)); if (foot.y > 0.02) add(foot, out, r() * 3.14, 0.96, p.gen + 1); }
  }
  for (const p of pads) {
    const mid = p.foot.clone().addScaledVector(p.up, p.a), n = p.up.clone().cross(p.side).normalize(), young = p.gen > 1 && r() < 0.3, wood = p.gen === 0, c = wood ? scale(mixed(leaf, [.16, .14, .09], 0.45), 1.1) : scale(mixed(leaf, [.17, .145, .095], lie > 1 ? 0.30 : 0.15), (young ? 1.55 : 1.25) * (0.88 + r() * 0.24), (r() - 0.45) * 0.12), occ = 0.42 + 0.58 * Math.min(1, mid.y / H + 0.25), M = 16, thick = 0.004 + 0.022 * p.a, rank = p.gen < 2 ? 0.012 : 0.02 + r() * 0.12;
    tops.push({ p: mid, len: p.a });
    g.group(rank, p.foot);
    const bulge = (q: number) => thick * Math.sqrt(1.06 - q * q); // plump, and round at its rim
    for (const s of [-1, 1]) {
      const v = (w: number, q: number) => { const x = Math.sin(w) * q, y = Math.cos(w) * q; return g.vert(mid.x + p.up.x * y * p.a + p.side.x * x * p.b + n.x * s * bulge(q), mid.y + p.up.y * y * p.a + p.side.y * x * p.b + n.y * s * bulge(q), mid.z + p.up.z * y * p.a + p.side.z * x * p.b + n.z * s * bulge(q), n.clone().multiplyScalar(s).addScaledVector(p.up, y * q ** 6 * 0.9).addScaledVector(p.side, x * q ** 6 * 0.9).addScaledVector(UP, 0.10).normalize(), ...onSheet(PAD, x * 0.93, 0.5 + y * 0.475), c, -occ); };
      const [ring, brow] = [1, 0.86].map((q) => Array.from({ length: M }, (_, i) => v((i / M) * 6.283, q))), hub = v(0, 0);
      for (let i = 0; i < M; i++) { const e = (i + 1) % M; g.tri(ring[i], ring[e], brow[e], ring[i], brow[e], brow[i]); }
      for (let i = 0; i < M; i += 2) g.tri(hub, brow[i], brow[i + 1], hub, brow[i + 1], brow[(i + 2) % M]);
    }
    if (!wood) for (let q = 0, m = 50; q < m; q++) { // from each eye on both its faces a few spines stand off, straw on dark, no thicker than a needle
      const s = q & 1 ? 1 : -1, u = Math.sqrt((q + 0.5) / m) * 0.92, w = q * GOLDEN, x = Math.sin(w) * u, y = Math.cos(w) * u, eye = mid.clone().addScaledVector(p.up, y * p.a).addScaledVector(p.side, x * p.b).addScaledVector(n, s * bulge(u)), pale = scale([.46, .39, .27], 0.65 + r() * 0.6);
      g.group(0.10 + r() * 0.85, eye);
      for (let e = 0; e < 3; e++) {
        const way = n.clone().multiplyScalar(s * (0.55 + r() * 0.5)).addScaledVector(p.up, y * 0.5 - 0.35 * r()).addScaledVector(p.side, x * 0.6).add(dirOn(r).multiplyScalar(0.55)).normalize(), l = (0.014 + r() * 0.020) * (0.6 + p.a * 6), wide = way.clone().cross(dirOn(r)).normalize().multiplyScalar(0.00055), v = (k: number, t: number) => g.vert(eye.x + wide.x * k + way.x * l * t, eye.y + wide.y * k + way.y * l * t, eye.z + wide.z * k + way.z * l * t, n.clone().multiplyScalar(s).addScaledVector(UP, 0.5).normalize(), ...onSheet(SOLID, 0, 0.5), pale, occ);
        g.tri(v(-1, 0), v(1, 0), v(0, 1));
      }
    }
    if (p.gen > 1 && r() < (lie > 1 ? 0.14 : 0.30)) for (let q = 0; q < 3; q++) { // flowers, and the red fruit that follows them, along the top of the rim
      const w = (q - 1) * 0.42 + gauss(r) * 0.2, out = p.up.clone().multiplyScalar(Math.cos(w)).addScaledVector(p.side, Math.sin(w)), f = mid.clone().addScaledVector(p.up, p.a * Math.cos(w) * 0.97).addScaledVector(p.side, p.b * Math.sin(w) * 0.97), big = lie > 1 && !bloom ? 0.55 : 1, l = (0.034 + r() * 0.012) * big;
      g.group(0.12 + r() * 0.4, f);
      g.limb([f, f.clone().addScaledVector(out, l * 0.3), f.clone().addScaledVector(out, l * 0.85), f.clone().addScaledVector(out, l)], [0.006 * big, 0.0125 * big, 0.0125 * big, 0.007 * big], 6, bloom ? scale(leaf, 0.9) : scale(lie > 1 ? [.25, .165, .095] : [.24, .035, .045], 0.7 + r() * 0.6), -0.8, SOLID);
      if (bloom) { const e = f.clone().addScaledVector(out, l * 0.9); for (let i = 0; i < 8; i++) { const a = i * 0.785, d = p.side.clone().multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a)), t = e.clone().addScaledVector(out, 0.026).addScaledVector(d, 0.030), s2 = d.clone().cross(out).multiplyScalar(0.012), v = (x: P3, m: number) => g.vert(x.x, x.y, x.z, out, ...onSheet(SOLID, 0, 0.5), scale(bloom, m), 0.95); g.tri(v(e, 0.6), v(t.clone().add(s2), 0.8), v(t.clone().sub(s2), 0.8)); } }
    }
  }
  return done(g, tops, scale(leaf, 0.95), r, H);
}

/** Cholla: chains of jointed cylinders off a dark stem, the young ones wrapped in pale spines that catch the light. */
export function cholla(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], straw: C3 = [.42, .375, .235], stem = [new V(0, -0.05, 0), new V(gauss(r) * 0.03, H * 0.2, gauss(r) * 0.03), new V(gauss(r) * 0.06, H * 0.42, gauss(r) * 0.06), new V(gauss(r) * 0.08, H * 0.62, gauss(r) * 0.08)];
  g.group(0.02, stem[0]);
  g.limb(stem, [0.048, 0.042, 0.034, 0.026], 7, [.075, .058, .044], -0.7, BARK);
  const next: [P3, P3, number][] = [];
  const joint = (from: P3, way: P3, gen: number) => {
    const len = (0.085 + r() * 0.075) * (gen < 2 ? 1.2 : 1) * Math.min(1.25, 0.6 + H * 0.4), rad = 0.019 + r() * 0.005, e = from.clone().addScaledVector(way, len), old = gen === 0, c = scale(mixed(leaf, straw, old ? 0.2 : 0.35), old ? 0.6 : 0.9);
    tops.push({ p: e, len: 0.05 });
    g.group(0.04 + r() * 0.035, from);
    g.limb([from, from.clone().addScaledVector(way, len * 0.2), from.clone().addScaledVector(way, len * 0.85), e], [rad * 0.6, rad, rad, rad * 0.45], 5, c, -(old ? 0.6 : 0.85), SOLID);
    const b = r() * 3.14;
    for (let q = 0; q < (gen < 1 ? 1 : 2); q++) { const w = flat(b + q * 1.57).cross(way).normalize(), k = 0.85 + r() * 0.3, f = from.clone().addScaledVector(way, -len * 0.06); g.group(q ? 0.3 + r() * 0.5 : 0.05 + r() * 0.2, f); g.card(f, way.clone().multiplyScalar(len * 1.12), w.multiplyScalar(0.105), JOINT, way.clone().multiplyScalar(0.3).addScaledVector(UP, 0.7).add(dirOn(r).multiplyScalar(0.5)).normalize(), scale(straw, k * (old ? 0.5 : 0.8)), 0.6 + 0.4 * Math.min(1, e.y / H), scale(straw, k), 0.8); }
    if (e.y > H * (0.86 + r() * 0.16) || gen > 7) { if (bloom && r() < 0.5) { g.group(0.1 + r() * 0.3, e); g.card(e.clone().addScaledVector(way, -0.02), way.clone().multiplyScalar(0.07), flat(b).multiplyScalar(0.035), PETALS, UP, scale(bloom, 0.8), 0.95); } return; }
    for (let q = 0; q < (r() < 0.5 ? 2 : 1) + (gen === 0 ? 1 : 0); q++) next.push([from.clone().addScaledVector(way, len * (0.8 + r() * 0.2)), way.clone().multiplyScalar(0.75).add(dirOn(r).multiplyScalar(0.62)).addScaledVector(UP, 0.36).normalize(), gen + 1]);
  };
  for (let i = 0; i < 9; i++) { const t = 0.42 + (i / 9) * 0.58, a = i * GOLDEN + r() * 0.5, at = stem[Math.floor(t * 3 - 0.001)].clone().lerp(stem[Math.min(3, Math.floor(t * 3 - 0.001) + 1)], (t * 3 - 0.001) % 1); next.push([at, new V(Math.cos(a), 0.25 + t * 0.6, Math.sin(a)).normalize(), 0]); }
  for (let i = 0; i < next.length && i < 150; i++) joint(...next[i]);
  // the joints that dropped lie round its foot and may root there
  for (let i = 0; i < 7; i++) { const a = r() * 6.283, q = 0.15 + r() * 0.5 * H, f = new V(Math.cos(a) * q, 0.02, Math.sin(a) * q), w = flat(r() * 6.283).multiplyScalar(0.10); g.group(0.3 + r() * 0.5, f); g.card(f, w, new V(-w.z, 0.3 * w.length(), w.x).multiplyScalar(0.6), JOINT, UP, scale(straw, 0.6), 0.8, undefined, 1); }
  return done(g, tops, scale(mixed(leaf, straw, 0.6), 0.9), r, H);
}

/** A column with ribs, its top closed. `at(t)`: where its middle runs, and how thick it is there. */
function ribbed(g: Plant, path: P3[], thick: number[], ribs: number, c: C3, rank: number, crown: C3): void {
  const t = new V(), a = new V(1, 0, 0), b = new V(), n = new V(), m = path.length - 1;
  let last: number[] | null = null;
  g.group(rank, path[0]);
  path.forEach((q, i) => {
    t.subVectors(path[Math.min(i + 1, m)], path[Math.max(i - 1, 0)]).normalize();
    a.addScaledVector(t, -a.dot(t)).normalize();
    b.crossVectors(t, a);
    const shut = i > 0 && thick[i] < thick[i - 1] ? 1 - thick[i] / Math.max(...thick) : 0, row = Array.from({ length: ribs * 2 }, (_, s) => {
      const w = (s / (ribs * 2)) * 6.2832, crest = s % 2 === 0, rad = thick[i] * (crest ? 1 : 0.80);
      n.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w));
      const k = i === 0 ? 0.75 : 1, col = i === m ? crown : i < m * 0.12 ? mixed(c, [.16, .13, .09], 0.45) : c;
      return g.vert(q.x + n.x * rad, q.y + n.y * rad, q.z + n.z * rad, n.clone().multiplyScalar(1 - shut).addScaledVector(t, shut * 1.4).normalize(), ...onSheet(RIB, crest ? 0 : 1, i & 1 ? 0.98 : 0.02), [col[0] * k, col[1] * k, col[2] * k], -(crest ? 0.95 : 0.55));
    });
    if (last) for (let s = 0; s < ribs * 2; s++) { const e = (s + 1) % (ribs * 2); g.tri(last[s], last[e], row[s], last[e], row[e], row[s]); }
    last = row;
  });
}

/** What is left of columns from afar: plain posts, in as many pieces as every far shape has. */
function columns(g: Plant, posts: { path: P3[]; r: number }[], c: C3, H: number): void {
  g.solid = true;
  let left = 14;
  g.group(-1.2, new V(0, 0.1 * H, 0));
  const quad = (p: P3[], n: P3[], occ: number) => { const o = p.map((q, i) => g.vert(q.x, q.y, q.z, n[i], ...onSheet(SOLID, 0, 0.5), scale(c, 0.8), occ)); g.tri(o[0], o[1], o[2], o[0], o[2], o[3]); left--; };
  for (const { path, r } of posts) for (let i = 0; i < path.length - 1 && left; i++) for (let s = 0; s < (left > 5 || posts.length === 1 ? 3 : 2) && left; s++) {
    const a = s * 2.094, b = a + 2.094, x = flat(a), z = flat(b), p = path[i], q = path[i + 1];
    quad([p.clone().addScaledVector(x, r), p.clone().addScaledVector(z, r), q.clone().addScaledVector(z, r), q.clone().addScaledVector(x, r)], [x, z, z, x], -0.8);
  }
  while (left) quad([UP, UP, UP, UP], [UP, UP, UP, UP], -1);
  g.group(-1, new V(0, 0.1 * H, 0));
  for (left = 14; left;) quad([UP, UP, UP, UP], [UP, UP, UP, UP], -1);
  g.group(-2, new V(0, 0.1 * H, 0));
  const w = posts[0].r * 2.4, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => g.vert(x * w, 0, z * w, UP, ...onSheet(BLOT, x, 0.5 + z * 0.5), [1, 1, 1], -1));
  g.tri(o[0], o[1], o[2], o[0], o[2], o[3]);
}

/** Saguaro and its kin: one great column, arms that go out and turn up when it is old enough to have them; organ pipes when `crowd`. */
export function saguaro(seed: number, leaf: C3, bloom: C3 | null, H: number, arms: number, crowd = false): Grown {
  const r = mulberry(seed), g = new Plant(), R = crowd ? 0.075 : 0.13 + 0.013 * H, posts: { path: P3[]; r: number }[] = [], tops: P3[] = [];
  g.stiff = true;
  const post = (path: P3[], rad: number, ribs: number, waist = 0) => { // rings a hand apart along it, round over at the top
    const L = path.reduce((s, p, i) => (i ? s + p.distanceTo(path[i - 1]) : 0), 0), at = (d: number) => { for (let i = 1; i < path.length; i++) { const l = path[i].distanceTo(path[i - 1]); if (d <= l || i === path.length - 1) return path[i - 1].clone().lerp(path[i], Math.min(1, d / l)); d -= l; } return path[0].clone(); }, n = Math.max(4, Math.round(L / 0.30));
    const p: P3[] = [], w: number[] = [];
    for (let i = 0; i <= n; i++) { p.push(at(((L - rad) * i) / n)); w.push(rad * (0.80 + 0.20 * Math.sin(Math.PI * Math.min(1, 0.15 + (i / n) * 0.75))) * (i === 0 ? 1 - waist : 1)); }
    const e = p[n], up = path[path.length - 1].clone().sub(path[path.length - 2]).normalize();
    p.push(e.clone().addScaledVector(up, rad * 0.55), e.clone().addScaledVector(up, rad * 0.90), e.clone().addScaledVector(up, rad)); w.push(rad * 0.80, rad * 0.40, 0.004);
    ribbed(g, p, w, ribs, scale(leaf, 0.92 + r() * 0.16), 0.055 + r() * 0.02, scale([.30, .26, .16], 0.9));
    tops.push(p[n + 2]);
    posts.push({ path: path.length > 2 ? [path[0], path[path.length >> 1], path[path.length - 1]] : path, r: rad * 0.9 });
  };
  if (crowd) for (let i = 0; i < 13; i++) { const a = i * GOLDEN + r() * 0.4, q = Math.sqrt((i + 0.4) / 13), h = H * (1 - q * 0.42) * (0.8 + r() * 0.24), s = 0.10 + q * 0.28; post([new V(Math.cos(a) * s * 0.4, -0.05, Math.sin(a) * s * 0.4), new V(Math.cos(a) * s, 0.35, Math.sin(a) * s), new V(Math.cos(a) * (s + q * h * 0.14), h, Math.sin(a) * (s + q * h * 0.14))], R * (0.85 + r() * 0.3), 9); }
  else {
    post([new V(0, -0.1, 0), new V(gauss(r) * 0.03, H * 0.5, gauss(r) * 0.03), new V(gauss(r) * 0.05, H, gauss(r) * 0.05)], R, 14, 0.12);
    for (let i = 0; i < arms; i++) {
      const a = i * GOLDEN + r() * 0.8, y = H * (0.34 + r() * 0.22), d = flat(a), out = R * 2.0 + 0.10 + r() * 0.28, top = Math.min(H * 0.97, y + H * (0.16 + r() * 0.30)), rad = R * (0.62 + r() * 0.16), sag = 0.05 + r() * 0.15;
      post([d.clone().multiplyScalar(R * 0.5).setY(y), d.clone().multiplyScalar(out * 0.75).setY(y - sag * 0.4), d.clone().multiplyScalar(out).setY(y + rad * 0.9), d.clone().multiplyScalar(out * 1.02).setY(y + rad * 2.6), d.clone().multiplyScalar(out * (1.0 + r() * 0.1)).setY(top)], rad, 10, 0.3);
    }
  }
  if (bloom) for (const t of tops) for (let q = 0; q < 7; q++) { const a = q * GOLDEN, f = t.clone().add(new V(Math.cos(a) * R * 0.45, -R * 0.18, Math.sin(a) * R * 0.45)); g.group(0.06, f); g.card(f, new V(Math.cos(a) * 0.05, 0.08, Math.sin(a) * 0.05), flat(a + 1.57).multiplyScalar(0.05), PETALS, UP, scale(bloom, 0.8), 0.95); }
  columns(g, posts, scale(leaf, 0.8), H);
  return { plant: g.sized(H), radius: Math.max(...posts.map((p) => Math.hypot(p.path[p.path.length - 1].x, p.path[p.path.length - 1].z) + p.r)) / H, tall: H };
}

/** Barrel cactus: a ribbed drum, round over, hooked spines red or gold, its flowers in a ring on its crown. */
export function barrel(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), rad = H < 0.55 ? H * 0.52 : 0.16 + H * 0.17, N = Math.max(7, Math.round(H / 0.09)), ribs = 18, lean = gauss(r) * 0.12, path: P3[] = [], th: number[] = [], spine: C3 = r() < 0.5 ? [.36, .17, .085] : [.42, .32, .13];
  g.stiff = true;
  for (let i = 0; i <= N; i++) { const t = i / N; path.push(new V(lean * t * t * H, H * t, 0)); th.push(Math.max(0.01, rad * Math.min(1, (t < 0.5 ? 0.72 + 0.56 * t : 1) * Math.sqrt(Math.max(0, 1 - (Math.max(0, t - (1 - rad / H)) / (rad / H)) ** 2)) || 0.01))); }
  ribbed(g, path, th, ribs, leaf, 0.06, scale([.30, .24, .13], 0.9));
  for (let i = 0; i < ribs; i++) for (let k = 0.5 + r() * 0.5; k < N - 0.3; k += 0.72) { // spines stand off the crest of every rib
    const lo = Math.floor(k), hi = Math.min(N, lo + 1), y = path[lo].clone().lerp(path[hi], k - lo), d = flat((i / ribs) * 6.2832), at = th[lo] + (th[hi] - th[lo]) * (k - lo), up = path[hi].clone().sub(path[lo]).addScaledVector(d, th[hi] - th[lo]).normalize(), n = d.clone().addScaledVector(up, -d.dot(up)).normalize(), l = 0.062 + r() * 0.02;
    g.group(0.08 + r() * 0.8, y);
    g.card(y.addScaledVector(d, at).addScaledVector(up, -l * 0.5), up.multiplyScalar(l), n.clone().add(dirOn(r).multiplyScalar(0.5)).normalize().multiplyScalar(l * 0.5), SPINES, n, scale(spine, 0.8 + r() * 0.5), 0.9, undefined, 1);
  }
  if (bloom) for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, f = new V(lean * H + Math.cos(a) * rad * 0.36, H * 0.97 - rad * 0.06, Math.sin(a) * rad * 0.36), l = 0.05; g.group(0.05 + r() * 0.05, f); for (let q = 0; q < 2; q++) g.card(f, new V(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize().multiplyScalar(l), flat(a + q * 1.57).multiplyScalar(l * 0.5), PETALS, UP, scale(bloom, 0.75 + r() * 0.3), 0.95, undefined, 0.7); }
  columns(g, [{ path: [path[0], path[N >> 1], path[N - 1]], r: rad * 0.88 }], scale(leaf, 0.85), H);
  return { plant: g.sized(H), radius: rad / H, tall: H };
}

/** Claret cup and its kin: a low mound of many small stems, each two or three fingers thick, crowded shoulder to shoulder, the outer ones leaning out; cups of flowers on their shoulders. */
export function hedgehog(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), rad = Math.min(0.027, H * 0.15), R = H * (1.0 + r() * 0.5), n = Math.max(7, Math.min(40, Math.round((R / (rad * 1.95)) ** 2))), spine: C3 = r() < 0.5 ? [.34, .31, .25] : [.30, .22, .15], tops: P3[] = [];
  g.stiff = true;
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.3) / n), a = i * GOLDEN + gauss(r) * 0.12, d = flat(a), h = H * (1 - 0.42 * q * q) * (0.82 + r() * 0.24), w = rad * (0.85 + r() * 0.3), foot = d.clone().multiplyScalar(R * q * 0.80).setY(-0.01), out = h * 0.34 * q;
    const path = [0, 0.45, 0.82, 0.96, 1].map((t) => foot.clone().addScaledVector(d, out * t).setY(h * t - 0.01)), rank = ((i * 0.618) % 1) * 0.03;
    ribbed(g, path, [w * 0.8, w, w * 0.92, w * 0.55, 0.004], 6, mixed(scale(leaf, 0.85 + r() * 0.3), spine, 0.18), rank, scale(spine, 0.8));
    for (let k = 0; k < 11; k++) { // spines cover much of each stem, and gray it
      const t = 0.22 + 0.70 * ((k + r()) / 11), e = flat(k * 2.4 + r()), at = foot.clone().addScaledVector(d, out * t).setY(h * t - 0.01).addScaledVector(e, w * 0.98), l = 0.026 + r() * 0.014;
      g.group(0.04 + r() * 0.35, at);
      g.card(at.setY(at.y - l * 0.5), new V(0, l, 0), new V(-e.z, 0, e.x).multiplyScalar(l * 0.6), SPINES, e, scale(spine, 0.42 + r() * 0.3), 0.8, undefined, 1);
    }
    if (bloom && r() < 0.4) tops.push(foot.clone().addScaledVector(d, out * 0.9 + w * 0.5).setY(h * 0.93));
  }
  if (bloom) for (const f of tops) { const a = r() * 6.283, l = 0.034 + r() * 0.012; g.group(0.03 + r() * 0.05, f); for (let q = 0; q < 2; q++) g.card(f, new V(Math.cos(a) * l * 0.3, l, Math.sin(a) * l * 0.3), flat(a + q * 1.57).multiplyScalar(l * 0.6), PETALS, UP, scale(bloom, 0.8 + r() * 0.4), 0.9); }
  columns(g, [{ path: [new V(0, 0, 0), new V(0, H * 0.45, 0), new V(0, H * 0.78, 0)], r: R * 0.72 }], mixed(scale(leaf, 0.85), spine, 0.35), H);
  return { plant: g.sized(H), radius: R / H, tall: H };
}

/** Dwarf fan palm, saw palmetto: a few short woolly stems in a clump, fans on long stalks every way out of each, dead ones hanging under. */
export function fanpalm(seed: number, leaf: C3, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], heads = Math.round(2 + H * 2.2);
  for (let i = 0; i < heads; i++) {
    const a = i * GOLDEN + r(), q = i ? Math.sqrt(i / heads) * H * 0.42 : 0, y = Math.max(0.05, H * (i ? 0.12 + r() * 0.22 : 0.36)), foot = new V(Math.cos(a) * q, -0.04, Math.sin(a) * q), top = foot.clone().add(new V(Math.cos(a) * q * 0.25, y, Math.sin(a) * q * 0.25));
    g.group(0.02 + i * 0.01, foot);
    g.limb([foot, foot.clone().lerp(top, 0.5), top], [0.065, 0.072, 0.05], 7, [.15, .11, .075], -0.6, BARK);
    const n = 15 + Math.round(r() * 5);
    for (let k = 0; k < n; k++) {
      const t = k / n, dead = k >= n - 4, b = k * GOLDEN + r() * 0.4, d = flat(b), rise = dead ? -0.5 - r() * 0.5 : 1.35 - t * 1.25 + gauss(r) * 0.12, L = H * (0.30 + r() * 0.10) * (0.85 + t * 0.35), e = top.clone().addScaledVector(d, Math.cos(rise) * L).add(new V(0, Math.sin(rise) * L, 0)), c = dead ? scale([.25, .20, .13], 0.7 + r() * 0.5) : scale(leaf, 0.8 + r() * 0.4, (r() - 0.5) * 0.1), B = Math.min(0.30, 0.10 + H * 0.17) * (0.85 + r() * 0.3);
      if (e.y < 0.05) e.y = 0.05;
      tops.push({ p: e.clone(), len: B * 0.8 });
      g.group(0.05 + ((k * 0.7549) % 1) * 0.5, top);
      g.strap([top, top.clone().lerp(e, 0.5).add(new V(0, 0.03 * L, 0)), e], () => 0.0055, new V(-d.z, 0, d.x), () => scale(c, 0.9), () => -0.6);
      // the fan: folded a little along its middle, its tips hanging
      const out = d.clone().multiplyScalar(Math.cos(rise * 0.55)).add(new V(0, Math.sin(rise * 0.55), 0)).normalize(), side = new V(-d.z, gauss(r) * 0.25, d.x).normalize(), n0 = side.clone().cross(out).normalize();
      if (n0.y < 0) n0.negate();
      g.group(0.03 + ((k * 0.7549) % 1) * 0.5, e);
      const S = [-1, 0, 1], T = [0.18, 0.62, 1], v = T.map((h, j) => S.map((s) => { const p = e.clone().addScaledVector(out, (h - 0.47) * 2.05 * B).addScaledVector(side, s * B).addScaledVector(n0, -Math.abs(s) * B * 0.28).add(new V(0, -(j === 2 ? 0.12 : 0) * B, 0)); return g.vert(p.x, p.y, p.z, n0.clone().addScaledVector(side, -s * 0.45).normalize(), ...onSheet(FAN, s, h), scale(c, 0.85 + 0.2 * h), dead ? 0.4 : 0.5 + 0.5 * (1 - t * 0.6)); }));
      for (let j = 0; j < 2; j++) for (let s = 0; s < 2; s++) g.tri(v[j][s], v[j][s + 1], v[j + 1][s], v[j][s + 1], v[j + 1][s + 1], v[j + 1][s]);
    }
  }
  return done(g, tops, scale(leaf, 0.85), r, H);
}

/** Bamboo and cane grass: a grove of jointed canes that bow over with the weight of their leaves. */
export function bamboo(seed: number, leaf: C3, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), tops: { p: P3; len: number }[] = [], n = 24, S = 0.10 + 0.075 * H, cane: C3 = mixed(leaf, [.24, .22, .07], 0.55);
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.5, q = Math.sqrt((i + 0.5) / n), d = flat(a + gauss(r) * 0.4), foot = new V(Math.cos(a) * q * S, -0.05, Math.sin(a) * q * S), h = H * (0.72 + r() * 0.3), bow = h * (0.10 + q * 0.34 * (0.6 + r() * 0.6)), at = (t: number) => new V(foot.x + d.x * bow * t ** 2.3, h * (t - 0.10 * q * t ** 3), foot.z + d.z * bow * t ** 2.3), m = 9, rad = 0.0035 + 0.0024 * H, c = scale(cane, 0.75 + r() * 0.5);
    g.group((i / n) * 0.4 + 0.02, foot);
    g.limb(Array.from({ length: m + 1 }, (_, k) => at(k / m)), Array.from({ length: m + 1 }, (_, k) => rad * (1.02 - (k / m) ** 2 * 0.9)), 4, c, -0.7, SOLID, (k) => (k & 1 ? 1.12 : 0.62));
    for (let k = 0; k < 15; k++) {
      const t = 0.26 + (k / 15) * 0.76, p = at(Math.min(1, t)), b = k * GOLDEN + r(), len = (0.20 + 0.055 * H) * (0.8 + r() * 0.5), way = flat(b).addScaledVector(UP, 0.55 - t * 0.35).addScaledVector(d, t * 0.5).normalize(), w = flat(b + 1.57).addScaledVector(UP, gauss(r) * 0.5).normalize();
      if (k % 3 === 0) tops.push({ p: p.clone().addScaledVector(way, len * 0.4), len: len * 0.5 });
      g.group(0.05 + r() * 0.92, p);
      const path = [0, 0.5, 1].map((u) => p.clone().addScaledVector(way, len * u).add(new V(0, -len * 0.42 * u * u, 0)));
      g.strap(path, () => len * 0.46, w, (u) => scale(leaf, (0.72 + r() * 0.12 + 0.3 * u) * (0.7 + 0.35 * t), (r() - 0.5) * 0.12), () => 0.45 + 0.5 * t, CANE);
    }
  }
  return done(g, tops, scale(leaf, 0.85), r, H);
}

/** Ocotillo: a dozen or two whips from one foot, thorny, leafy to the top after rain, each with a flame at its end when it flowers. */
export function ocotillo(seed: number, leaf: C3, bloom: C3 | null, H: number): Grown {
  const r = mulberry(seed), g = new Plant(), n = 17, tops: P3[] = [];
  g.stiff = false;
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.5, q = Math.sqrt((i + 0.3) / n), d = flat(a), s = flat(a + 1.57), L = H * (0.80 + r() * 0.26), lean = 0.06 + q * (0.42 + r() * 0.2), w = r() * 6.283, at = (t: number) => new V(d.x * (0.04 + L * lean * (1.25 * t - 0.35 * t * t)), -0.04 + L * (t - lean * 0.22 * t), d.z * (0.04 + L * lean * (1.25 * t - 0.35 * t * t))).addScaledVector(s, Math.sin(t * 5 + w) * 0.035 * L * t), m = 9;
    tops.push(at(1));
    g.group(0.03 + (i / n) * 0.05, at(0));
    g.limb(Array.from({ length: m + 1 }, (_, k) => at(k / m)), Array.from({ length: m + 1 }, (_, k) => 0.018 - 0.011 * (k / m)), 5, scale([.135, .125, .10], 0.8 + r() * 0.4), -0.85, BARK);
    for (let k = 0; k < m; k++) for (let x = 0; x < 2; x++) { // leaves sit straight on the cane
      const p = at((k + 0.02) / m), e = at((k + 1.1) / m), ax = e.clone().sub(p), wd = flat(k * 1.3 + x * 1.57 + i).cross(ax).normalize().multiplyScalar(0.052);
      g.group(0.10 + r() * 0.8, p);
      g.card(p, ax, wd, ROUND, d.clone().multiplyScalar(0.4).addScaledVector(UP, 0.7).normalize(), scale(leaf, 0.7 + r() * 0.5), 0.75, scale(leaf, 0.9 + r() * 0.5), 0.9);
    }
    if (bloom) { const e = at(0.985), ax = at(1).sub(at(0.93)).normalize(); for (let x = 0; x < 2; x++) { g.group(0.02 + r() * 0.05, e); g.card(e, ax.clone().add(dirOn(r).multiplyScalar(0.25)).normalize().multiplyScalar(0.20 + r() * 0.08), flat(x * 1.57 + i).multiplyScalar(0.085), BRACTS, UP, scale(bloom, 0.8), 0.95, undefined, 0.9); } }
  }
  g.shell(tops.flatMap((t) => [0.25, 0.6, 0.98].map((k) => ({ p: t.clone().multiplyScalar(k), len: 0.05 }))), scale(leaf, 0.7), r, leaf, H);
  return { plant: g.sized(H), radius: Math.max(...tops.map((t) => Math.hypot(t.x, t.z))) / H, tall: H };
}
