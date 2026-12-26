// Brush, ferns, flowers and reeds, each grown from a seed in units of its own height. Every spray knows how early it may be
// dropped, so one plant's first few pieces, however few, are the whole plant drawn more simply.
import type * as THREE from 'three/webgpu';
import { mulberry } from './noise';
import { mixed, GOLDEN, Plant, UP, V, bend, dirOn, petal, scale, type C3 } from './plant-body';
import { FLOWERS, wildflower } from './plant-bloom';
import { great, type Great } from './plant-great';
import { hydrangea } from './plant-hydrangea';
import { fountain, mum } from './plant-mum';
import { LOOKS, bladed, dressed, hedge, shrubby, type BrushDoc, type Face, type Grown } from './plant-bush';
import { BROAD, CHIPS, FROND, DUFF, LITTER, PADDLE, SMALL, SOLID, STALK, TWIG, onSheet } from './plant-sheet';
import { stone } from './plant-sward';
import { bamboo, herb, sapling } from './plant-shoot';
import { LONG, trellised } from './plant-trellis';
import { stock } from './plant-stock';
import { flax } from './plant-flax';
import { treefern } from './plant-treefern';
import { barrel, bracken, cholla, fanpalm, hedgehog, hummock, ocotillo, pricklypear, rosette, saguaro, tussock, yucca } from './plant-wild';

/** A knee-high clump of thin stems from one root, leaning apart: young willow; or, with no leaf, dwarf birch in winter. */
function wands(seed: number, leaf: C3, bare: boolean): Plant {
  const r = mulberry(seed), g = new Plant(), n = bare ? 9 : 13, L: { p: THREE.Vector3; len: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.6, q = Math.sqrt((i + 0.5) / n), foot = new V(Math.cos(a) * q * 0.14, -0.04, Math.sin(a) * q * 0.14), h = (1 - q * q * 0.4) * (0.75 + r() * 0.3), out = q * (0.22 + r() * 0.26) * (bare ? 1.9 : 1), top = new V(foot.x + Math.cos(a) * out, h, foot.z + Math.sin(a) * out), path = bend(r, foot, top, 4, 0.03), rank = (i / n) * 0.5;
    for (const t of [0.2, 0.55, 0.95]) L.push({ p: new V(foot.x + (top.x - foot.x) * t, h * t, foot.z + (top.z - foot.z) * t), len: 0.16 });
    g.group(rank, foot);
    g.tube(path, bare ? 0.0065 : 0.008, bare ? 0.0025 : 0.003, 3, bare ? scale(leaf, 0.8 + r() * 0.5) : scale([.115, .075, .045], 0.8 + r() * 0.5), -0.75);
    for (let k = 0; k < (bare ? 2 : 11); k++) {
      const t = bare ? 0.3 + k * 0.4 : 0.2 + (k / 11) * 0.8, m = Math.min(3, Math.floor(t * 4)), s = path[m].clone().lerp(path[m + 1], t * 4 - m), b = r() * 6.283, len = bare ? 0.46 + r() * 0.3 : 0.17 + r() * 0.12;
      const ax = path[m + 1].clone().sub(path[m]).normalize().addScaledVector(new V(Math.cos(b), 0.2, Math.sin(b)), bare ? 0.45 : 0.75).normalize(), wd = new V(Math.cos(b + 1.3), 0, Math.sin(b + 1.3)).cross(ax).normalize().multiplyScalar(len * (bare ? 0.5 : 0.36));
      g.group(rank + r() * (1 - rank), s);
      g.card(s, ax.clone().multiplyScalar(len), wd, bare ? TWIG : r() < 0.3 ? BROAD : SMALL, new V(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5).normalize(), scale(leaf, bare ? 0.7 + r() * 0.6 : (0.72 + r() * 0.5) * (0.7 + t * 0.4), (r() - 0.45) * 0.12), bare ? -0.95 : 0.45 + t * 0.55);
    }
  }
  if (!bare) g.shell(L, scale(leaf, 0.9), r);
  return g;
}

/** What has fallen, a square pace of it: dead leaves in patches, twigs lying across each other, now and then a longer branch. */
function litter(seed: number, dry = false): Plant {
  const r = mulberry(seed), g = new Plant(), lie = (d: number) => { const a = r() * 6.283, q = Math.sqrt(r()) * d; return new V(Math.cos(a) * q, 0, Math.sin(a) * q); };
  for (let i = 0; i < (dry ? 12 : 10); i++) { // (under brush of dry country it is finer, and bleached)
    const at = lie(0.55), a = r() * 6.283, l = (0.30 + r() * 0.22) * (dry ? 0.75 : 1), ax = new V(Math.cos(a) * l, 0, Math.sin(a) * l), w = new V(-Math.sin(a) * l * 0.5, 0.01, Math.cos(a) * l * 0.5);
    at.y = 0.012 + i * 0.002;
    g.group(0.2 + r() * 0.8, at);
    g.card(at, ax, w, dry ? DUFF : LITTER, UP, scale(dry ? [.125, .108, .086] : [.098, .074, .046], 0.6 + r() * 0.8, (r() - 0.5) * 0.2), 1);
  }
  for (let i = 0; i < (dry ? 6 : 16); i++) {
    const at = lie(0.6), a = r() * 6.283, l = i < 2 ? 0.5 + r() * 0.5 : 0.12 + r() * 0.3, th = i < 2 ? 0.009 : 0.003 + r() * 0.003, e = at.clone().add(new V(Math.cos(a) * l, 0, Math.sin(a) * l)), c = scale(dry ? [.150, .134, .112] : [.105, .082, .060], 0.6 + r() * 0.9);
    at.y = th * 0.6; e.y = th * 0.6 + r() * 0.05;
    const p = bend(r, at, e, dry ? 2 : 4, 0.05);
    g.group(i < 2 ? 0.02 : r() * 0.6, at);
    g.tube(p, th, th * 0.5, dry ? 3 : 4, c, -0.9);
    if (l > 0.25 && !dry) for (let k = 0; k < 2; k++) { const s = p[1 + k], b = a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5); g.tube([s, s.clone().add(new V(Math.cos(b) * l * 0.35, 0.015, Math.sin(b) * l * 0.35))], th * 0.6, th * 0.25, 3, c, -0.9); }
  }
  return g;
}

/** The chipped wood that gardeners spread between their shrubs, an arm's length of it: a mat, and loose splinters over that. Fresh ones are tan, the rest have weathered. */
function chipped(seed: number): Plant {
  const r = mulberry(seed), g = new Plant(), hue = (): C3 => scale(mixed([.140, .096, .058], [.088, .070, .055], r() ** 0.7), 0.65 + r() * 0.6, (r() - 0.5) * 0.12);
  for (let i = 0; i < 7; i++) {
    const a = r() * 6.283, b = i * GOLDEN, q = i ? 0.10 + 0.24 * Math.sqrt(i / 7) : 0, l = 0.46 + r() * 0.1, ax = new V(Math.cos(a) * l, 0, Math.sin(a) * l), w = new V(-Math.sin(a) * l * 0.5, 0, Math.cos(a) * l * 0.5), at = new V(Math.cos(b) * q, 0.006 + i * 0.003, Math.sin(b) * q);
    g.group(0.02 + i * 0.1, at);
    g.card(at.addScaledVector(ax, -0.5), ax, w, CHIPS, UP, hue(), 1);
  }
  g.fixed(28);
  g.clings = true;
  for (let i = 0; i < 60; i++) {
    const a = r() * 6.283, b = r() * 6.283, q = Math.sqrt(r()) * 0.42, l = 0.004 + r() ** 3 * 0.044, half = Math.min(l * (0.25 + r() * 0.45), 0.002 + r() * 0.009), at = new V(Math.cos(b) * q, 0.028 + r() * 0.010, Math.sin(b) * q), ax = new V(Math.cos(a) * l, (r() - 0.4) * l * 0.5, Math.sin(a) * l), w = new V(-Math.sin(a), (r() - 0.5) * 0.7, Math.cos(a)).multiplyScalar(half), n = new V().crossVectors(w, ax).normalize(), c = hue();
    if (n.y < 0) n.negate();
    g.group(0.5 + r() * 0.5, at);
    const k = [[-1, -1], [1, -0.8], [1, 0.7], [-1, 1]].map(([s, t]) => g.vert(at.x + ax.x * s + w.x * t, at.y + ax.y * s + w.y * t, at.z + ax.z * s + w.z * t, n, ...onSheet(SOLID, 0, 0.5), scale(c, 0.9 + r() * 0.2), -0.95));
    g.tri(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  return g;
}

/** A log a flood left: barkless and grey, broken limbs, its root end flared. Its length is one. */
function driftwood(seed: number): Plant {
  const r = mulberry(seed), g = new Plant(), c = scale([.30, .275, .240], 0.85 + r() * 0.3), th = 0.030 + r() * 0.022, a = new V(-0.5, th * 0.75, 0), b = new V(0.5, th * 0.6 + r() * 0.05, (r() - 0.5) * 0.16), path = bend(r, a, b, 14, 0.030);
  path.forEach((q, i) => { if (i && i < 14) q.y = Math.max(th * 0.45, q.y - 0.01); });
  g.group(0, new V());
  g.tube(path, th, th * 0.45, 13, c, -0.95, r);
  g.tube([b, b.clone().add(new V(0.006, 0, 0))], th * 0.45, 0.001, 13, scale(c, 0.6), -0.8);
  for (let i = 0; i < 7; i++) { // roots
    const w = (i / 7) * 6.283 + r(), l = 0.06 + r() * 0.09, e = a.clone().add(new V(-0.03 - r() * 0.05, Math.max(0.0, Math.sin(w) * l + a.y), Math.cos(w) * l));
    g.group(0.05 + r() * 0.3, a);
    g.tube(bend(r, a.clone().add(new V(0.02, 0, 0)), e, 3, 0.02), th * 0.55, th * 0.12, 4, scale(c, 0.7 + r() * 0.4), -0.8);
  }
  for (let i = 0; i < 6; i++) {
    const s = path[4 + Math.floor(r() * 10)], w = r() * 3.1416, l = 0.05 + r() * 0.16, e = s.clone().add(new V(l * 0.7, Math.sin(w) * l * 0.8, Math.cos(w) * l));
    g.group(0.1 + r() * 0.5, s);
    g.tube(bend(r, s, e, 3, 0.02), th * 0.32, th * 0.12, 4, scale(c, 0.8 + r() * 0.4), -0.9);
  }
  return g;
}

/** Where a river drops what a flood carried: logs crossed over one another, long ones below and lying with the current, a stump with its roots in
 *  the air at the upstream end, and brushwood caught between them. A height of one is about four and a half long. */
function jam(seed: number): Plant {
  const r = mulberry(seed), g = new Plant(), grey: C3 = [.29, .265, .235], long = 2.1;
  g.stiff = true;
  const deep = (x: number, z: number) => Math.max(0, 1 - (x / long) ** 2) * Math.max(0, 1 - (z / 1.0) ** 2);
  const log = (a: THREE.Vector3, b: THREE.Vector3, th: number, rank: number, limbs: number) => {
    const c = scale(r() < 0.2 ? [.20, .155, .115] : grey, 0.7 + r() * 0.6), path = bend(r, a, b, 7, 0.025), len = a.distanceTo(b);
    g.group(rank, a);
    g.tube(path, th, th * 0.55, 7, c, -0.75, r);
    for (const [end, back, w] of [[a, path[1], th], [b, path[6], th * 0.55]] as const) g.tube([end, end.clone().addScaledVector(end.clone().sub(back).normalize(), 0.006)], w, 0.001, 7, scale(c, 0.75), -0.7);
    for (let k = 0; k < limbs; k++) {
      const q = path[1 + Math.floor(r() * 5)], e = q.clone().addScaledVector(dirOn(r), len * (0.07 + r() * 0.12));
      e.y = Math.max(0.03, e.y);
      g.group(Math.min(1, rank + 0.2 + r() * 0.5), q);
      g.tube(bend(r, q, e, 2, 0.03), th * 0.32, th * 0.1, 4, scale(c, 0.9), -0.8);
    }
  };
  for (let i = 0; i < 26; i++) {
    const t = i / 26, th = i < 9 ? 0.085 + r() * 0.06 : 0.035 + r() * 0.05, half = (i < 9 ? 0.75 + r() * 0.65 : 0.35 + r() * 0.6), turn = (i < 9 ? 0.45 : 1.5) * (r() + r() - 1);
    const x = (r() + r() - 1) * (long - half * 0.6), z = (r() + r() - 1) * 0.75, y = th + 0.72 * t * deep(x, z), tip = (r() - 0.35) * 0.3 * (i < 9 ? 0.3 : 1);
    const d = new V(Math.cos(turn) * half, 0, Math.sin(turn) * half), a = new V(x, y, z).sub(d), b = new V(x, y, z).add(d);
    a.y = Math.max(th, a.y - tip * half); b.y = Math.max(th * 0.6, b.y + tip * half);
    log(a, b, th, i < 9 ? i * 0.012 : 0.15 + 0.5 * t, 3);
  }
  // the stump: a fan of roots on edge, earth still between them
  const foot = new V(-long * 0.86, 0.36, (r() - 0.5) * 0.5), butt = new V(-long * 0.15, 0.17, foot.z + 0.25);
  log(foot, butt, 0.15, 0, 2);
  for (let i = 0; i < 17; i++) {
    const w = i * GOLDEN, l = 0.2 + r() * 0.36, e = foot.clone().add(new V(-0.05 - r() * 0.16, Math.max(0.02 - foot.y, Math.sin(w) * l), Math.cos(w) * l));
    g.group(i < 8 ? 0.02 : 0.3 + r() * 0.4, foot);
    g.tube(bend(r, foot.clone().add(new V(0.03, 0, 0)), e, 3, 0.05), 0.055, 0.010, 5, scale([.135, .098, .068], 0.7 + r() * 0.7), -0.65);
  }
  for (let i = 0; i < 90; i++) { // brushwood
    const x = (r() + r() - 1) * long, z = (r() + r() - 1) * 0.95, a = new V(x, 0.03 + r() * 0.8 * deep(x, z), z), w = r() * 6.283, l = 0.12 + r() * 0.4, b = a.clone().add(new V(Math.cos(w) * l, (r() - 0.35) * l * 0.7, Math.sin(w) * l * 0.7));
    b.y = Math.max(0.015, b.y);
    g.group(i < 30 ? 0.1 + r() * 0.2 : 0.35 + r() * 0.65, a);
    g.tube(bend(r, a, b, 3, 0.05), 0.010 + r() * 0.010, 0.004, 3, scale(grey, 0.45 + r() * 0.6), -0.7);
  }
  return g;
}

/** How a kind of fern holds its fronds (library/make/brush.py): how many, half their breadth, how far out and how high they go; lengths are shares of its height. */
interface Fern { many: number; half: number; out: [number, number]; up: [number, number] }

function fern(seed: number, leaf: C3, o: Fern = { many: 15, half: 0.15, out: [0.55, 1.10], up: [0.72, 1.02] }, cells: readonly number[] = [FROND]): Plant {
  const r = mulberry(seed), g = new Plant(), n = o.many;
  g.trim = true; // (three fronds grown broad enough to stand for a dozen are a tuft of straps)
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.4, out = o.out[0] + r() * (o.out[1] - o.out[0]), up = o.up[0] + r() * (o.up[1] - o.up[0]) - out * 0.12, d = new V(Math.cos(a), 0, Math.sin(a)), w = new V(-d.z, (r() - 0.5) * 0.3, d.x).normalize(), k = 0.75 + r() * 0.5, warm = r() * 0.10; // the tip is the youngest part, and the palest
    const path = [0, 0.22, 0.45, 0.7, 1].map((t) => new V(d.x * out * t, (1.85 * t - 1.22 * t * t) * up * 1.05, d.z * out * t));
    g.group((i + 0.2) / n * 0.6, new V());
    g.strap(path, () => o.half, w, (t) => scale(leaf, k * (0.70 + 0.75 * t), warm + 0.10 * t), (t) => 0.3 + 0.7 * t, cells[i % cells.length]);
  }
  return g;
}

/** Straps from one foot: sedge, or reeds with a cattail's brown head or, in the colour `plume`, a common reed's feather that hangs to one side. */
function tuft(seed: number, leaf: C3, reed: boolean, plume: C3 | null = null): Plant {
  const r = mulberry(seed), g = new Plant(), n = reed ? 58 : 90;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, s = Math.sqrt(r()) * (reed ? 0.26 : 0.16), foot = new V(Math.cos(a) * s, -0.03, Math.sin(a) * s), b = a + (r() - 0.5) * 1.6, out = (reed ? 0.10 : 0.30) + r() * (reed ? 0.18 : 0.42), h = (0.55 + r() * 0.42) * (reed ? 1 : 0.95), k = 0.7 + r() * 0.6;
    const path = [0, 0.35, 0.65, 0.85, 1].map((t) => new V(foot.x + Math.cos(b) * out * t * t, foot.y + h * (t - 0.24 * t * t * (out > 0.3 ? 1.35 : 0.5)), foot.z + Math.sin(b) * out * t * t)), w = r() * 6.283, half = reed ? 0.0062 : 0.0068;
    const dry = r() < 0.16;
    g.group(r(), foot);
    g.strap(path, (t) => half * (1 - t ** 3), new V(Math.cos(w), 0, Math.sin(w)), (t) => (dry ? scale([.24, .19, .10], k * (0.6 + t * 0.6)) : scale(leaf, k * (0.5 + 0.8 * t), t * 0.12)), (t) => 0.3 + 0.7 * t);
  }
  if (reed) for (let i = 0; i < (plume ? 3 : 1); i++) { // one stem in ten or so carries a head, and it is as thick as a thumb; of common reed every third has its feather
    const a = r() * 6.283, s = Math.sqrt(r()) * 0.2, h = 0.82 + r() * 0.18, foot = new V(Math.cos(a) * s, 0, Math.sin(a) * s), top = foot.clone().add(new V((r() - 0.5) * 0.08, h, (r() - 0.5) * 0.08));
    g.group(0.12 + i * (plume ? 0.3 : 0.5), foot);
    g.tube([foot, top], 0.0035, 0.0028, 3, scale(leaf, 1.1), 0.8);
    if (plume) {
      const lee = r() * 6.283;
      for (let k = 0; k < 13; k++) { // each branch rises from the stem, leans to leeward and droops at its tip; the lowest are the longest
        const t = k / 12, b = lee + (r() - 0.5) * 2.4, long = (0.085 - 0.045 * t) * (0.8 + r() * 0.4), from = foot.clone().lerp(top, 0.86 + 0.14 * t), out = new V(Math.cos(b), 0, Math.sin(b));
        g.strap([0, 0.35, 0.7, 1].map((q) => from.clone().addScaledVector(out, long * q * 0.62).add(new V(0, long * (0.85 * q - 0.62 * q * q), 0))), (q) => 0.0046 * Math.sin(0.35 + 2.5 * q), new V(-out.z, 0.4, out.x).normalize(), (q) => scale(plume, 0.75 + r() * 0.35 + 0.3 * q), () => 0.92);
      }
      continue;
    }
    const lo = foot.clone().lerp(top, 0.83), hi = foot.clone().lerp(top, 0.94);
    g.tube([lo, lo.clone().lerp(hi, 0.06), lo.clone().lerp(hi, 0.94), hi], 0.0072, 0.0066, 6, [.058, .034, .019], -0.9);
  }
  return g;
}

/** Jointed wire rush, as it closes round a sheltered salt shore: hundreds of stems without a leaf, thin as wire and nearly upright, green-gray where they are young,
 *  orange and rust where the sun has had them, dark rings at their joints, and small brown spikes along the last hand's breadth. */
function rush(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), young: C3 = [.135, .150, .085], ash: C3 = [.27, .235, .18], dark: C3 = [.055, .034, .022];
  for (let i = 0; i < 170; i++) {
    const a = i * GOLDEN, s = Math.sqrt((i + 0.5) / 170) * 0.34, foot = new V(Math.cos(a) * s, -0.02, Math.sin(a) * s), b = a + (r() - 0.5) * 2.2, out = 0.03 + r() * 0.13 + s * 0.35, h = (0.58 + r() * 0.44) * (1 - 0.5 * s), w = r() * 6.283, old = r();
    const c = scale(mixed(old < 0.22 ? young : old > 0.88 ? ash : leaf, old < 0.22 ? leaf : young, r() * 0.35), 0.75 + r() * 0.5), q = (t: number) => new V(foot.x + Math.cos(b) * out * t * t, h * t, foot.z + Math.sin(b) * out * t * t);
    g.group(((i * 0.618034) % 1), foot);
    g.strap([0, 0.3, 0.55, 0.8, 1].map(q), (t) => 0.0024 * (1 - 0.55 * t), new V(Math.cos(w), 0, Math.sin(w)), (t) => scale(c, 0.45 + 0.65 * t), (t) => 0.22 + 0.78 * t);
    if (i % 3) continue;
    for (let k = 0; k < 3; k++) { // its spikes, a few millimetres each
      const p = q(0.84 + k * 0.055 + r() * 0.03), d = new V(Math.cos(w + k * 2.1), 0.9, Math.sin(w + k * 2.1)).normalize();
      g.strap([p, p.clone().addScaledVector(d, 0.013), p.clone().addScaledVector(d, 0.026)], (t) => 0.0042 * Math.sin(0.5 + 2.2 * t), new V(-Math.sin(w), 0, Math.cos(w)), () => scale(dark, 0.9 + r() * 1.2), () => 0.9);
    }
  }
  return g;
}

/** Great paddle leaves from one root, as gingers, heliconias and young bananas have them: folded along the rib, torn at the edge, drooping at the tip. */
function broad(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), n = 11, green = scale(leaf, Math.min(1, 0.125 / leaf[1])); // thick and glossy: darker than thin leaves of the same green
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.5, d = new V(Math.cos(a), 0, Math.sin(a)), s = new V(-d.z, 0, d.x), young = i / n, up = 0.62 + r() * 0.36, out = 0.16 + (1 - young) * 0.42 + r() * 0.1, k = 0.72 + r() * 0.5, old = i < 4 && r() < 0.3;
    const at = (t: number) => new V(d.x * (0.03 + out * t * t), up * (1.5 * t - 0.5 * t ** 3 - (out > 0.4 ? 0.28 : 0.1) * t ** 4), d.z * (0.03 + out * t * t)), from = 0.24 + young * 0.10, wide = 0.095 + r() * 0.045;
    g.group(i / n * 0.10, new V());
    g.tube([at(0), at(0.2), at(from)], 0.012, 0.007, 4, mixed(scale(green, 0.75), [.10, .085, .035], r() * 0.5), -0.55);
    const rows = 7, last: number[][] = [], lean = (r() - 0.5) * 0.5;
    for (let q = 0; q <= rows; q++) {
      const f = q / rows, p = at(from + (1 - from) * f), w = wide * 1.12, lift = 0.46 - f * 0.40 + (r() - 0.5) * 0.10, roll = lean * f;
      const row = [-1, 0, 1].map((e) => {
        const o = p.clone().addScaledVector(s, e * w).add(new V(0, e ? w * (lift + e * roll) : 0, 0)), c = old ? scale([.20, .17, .06], k) : scale(green, k * (0.72 + 0.38 * f), (r() - 0.5) * 0.08);
        return g.vert(o.x, o.y, o.z, new V(-d.x * 0.25 - s.x * e * 0.7, 0.9, -d.z * 0.25 - s.z * e * 0.7).normalize(), ...onSheet(PADDLE, e, f), c, 0.45 + 0.5 * f + (1 - f) * young * 0.2);
      });
      last.push(row);
      if (q) for (const e of [0, 1]) { const b = last[q - 1]; g.tri(b[e], b[e + 1], row[e + 1], b[e], row[e + 1], row[e]); }
    }
  }
  return g;
}

/** A few dead stalks and leaves of last year's grass, as they stand out of snow. */
function stems(seed: number, leaf: C3): Plant {
  const r = mulberry(seed), g = new Plant(), n = 17;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, s = Math.sqrt(r()) * 0.16, b = a + (r() - 0.5) * 1.2, h = 0.35 + r() ** 1.5 * 0.65, out = (0.08 + r() * 0.42) * h, broke = r() < 0.3, w = r() * 6.283, k = 0.7 + r() * 0.6;
    const path = [0, 0.4, 0.75, 1].map((t) => new V(Math.cos(a) * s + Math.cos(b) * out * t * t, -0.04 + h * (broke && t > 0.7 ? 0.85 - (t - 0.7) * 1.1 : t - 0.18 * t * t), Math.sin(a) * s + Math.sin(b) * out * t * t));
    g.group(i < 5 ? 0 : r(), path[0]);
    g.strap(path, (t) => 0.0075 * (1.1 - t), new V(Math.cos(w), 0, Math.sin(w)), (t) => scale(leaf, k * (0.75 + t * 0.4), (r() - 0.5) * 0.08), () => -0.9);
    if (i % 6 === 0) g.card(path[2], path[3].clone().sub(path[2]).multiplyScalar(1.6), new V(Math.cos(w), 0, Math.sin(w)).multiplyScalar(0.035), STALK, UP, scale(leaf, k), -0.9);
  }
  return g;
}

/** where a plain colour lies on the sheet */
const FLAT = () => onSheet(SOLID, 0, 0.5);

export interface Bloom { form: string; colour: C3; eye: C3; size: number; h: readonly [number, number]; leaf?: C3; /** how much of its season is over, 0 to 1 */ late?: number; /** it stands close with its like, in wide clumps */ closed?: boolean; name?: string }

/** Flowers in a small stand, sizes in metres over the plant's mean height. */
function bloom(b0: Bloom, seed: number): Plant {
  const b = { ...b0, colour: petal(b0.colour) };
  const r = mulberry(seed), g = new Plant(), H = (b.h[0] + b.h[1]) / 2, S = b.size / H, prickly = b.form === 'thistle' && /thistle/.test(b.name ?? ''), stem: C3 = prickly ? [.040, .056, .021] : b.form === 'thistle' ? [.105, .110, .062] : [.075, .115, .036], N = b.form === 'thistle' ? 1 : b.form === 'umbel' ? 2 : b.form === 'spike' ? 4 : 5;
  const face = (c: THREE.Vector3, up: THREE.Vector3): [THREE.Vector3, THREE.Vector3] => { const x = new V(1, 0, 0).addScaledVector(up, -up.x).normalize(); return [x, up.clone().cross(x)]; };
  const petals = (c: THREE.Vector3, up: THREE.Vector3, n: number, rad: number, wide: number, cup: number, inner: number) => {
    const [x, z] = face(c, up);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r() * 0.2, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), s = up.clone().cross(d), k = 0.85 + r() * 0.3, len = rad * (0.88 + r() * 0.2);
      const pt = (t: number, y: number, w: number) => c.clone().addScaledVector(d, len * t).addScaledVector(up, len * y).addScaledVector(s, len * w);
      const nn = up.clone().addScaledVector(d, -cup).normalize(), v = (q: THREE.Vector3, m: number) => g.vert(q.x, q.y, q.z, nn, ...FLAT(), scale(b.colour, k * m), 1);
      const p = [v(pt(inner, 0, 0), 0.75), v(pt(0.62, cup * 0.5, -wide), 1), v(pt(0.62, cup * 0.5, wide), 1), v(pt(1, cup, -wide * 0.45), 1.05), v(pt(1, cup, wide * 0.45), 1.05)];
      g.tri(p[0], p[1], p[2], p[1], p[3], p[2], p[2], p[3], p[4]);
    }
  };
  const ball = (c: THREE.Vector3, rad: number, col: C3, tall: number, detail: number, occ = -0.9) => {
    const s = stone(detail, r, 0.05, 1), o = g.p.length / 3;
    for (let i = 0; i < s.p.length / 3; i++) {
      const n = new V(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]);
      g.vert(c.x + s.p[i * 3] * rad, c.y + s.p[i * 3 + 1] * rad * tall, c.z + s.p[i * 3 + 2] * rad, n, ...FLAT(), scale(col, 0.75 + 0.5 * r()), occ);
    }
    g.tri(...s.idx.map((i) => i + o));
  };
  const leaves = (path: THREE.Vector3[], n: number, len: number, wide: number, rank: number, c = stem) => {
    for (let i = 0; i < n; i++) {
      const t = 0.04 + (i / n) * 0.7, k = t * (path.length - 1), q = path[Math.floor(k)].clone().lerp(path[Math.min(path.length - 1, Math.floor(k) + 1)], k % 1), a = i * GOLDEN + r(), d = new V(Math.cos(a), 0, Math.sin(a)), l = len * (1.15 - t * 0.9) * (0.75 + r() * 0.5);
      g.group(rank + r() * 0.3, q);
      g.strap([0, 0.45, 1].map((s) => q.clone().add(new V(d.x * l * s, l * (0.55 * s - 0.42 * s * s), d.z * l * s))), (s) => l * wide * (s < 0.1 ? 0.35 : 1 - s ** 2), new V(-d.z, 0, d.x), (s) => scale(c, 0.75 + 0.4 * s + r() * 0.15), () => 0.8);
    }
  };
  const thistleHead = (c: THREE.Vector3, up: THREE.Vector3, k: number, open: number, rank: number) => {
    const R0 = S * k * (prickly ? 0.74 : 1), dry = open < 0.35, [x, z] = face(c, up), at = c.clone().addScaledVector(up, R0 * 0.75);
    g.group(rank, c);
    ball(at, R0 * (prickly ? 0.56 : 0.62), dry ? prickly ? [.15, .115, .085] : [.20, .145, .085] : prickly ? [.07, .072, .035] : [.105, .092, .055], 1.05, 1);
    // bracts stand off the bulb; above it the brush, purple while it is open, brown when it is done
    const fine = Math.min(1, 0.35 + k), M = prickly ? Math.round(210 * fine) : 46, B0 = prickly ? Math.round(84 * fine) : 18; // (a true thistle's bulb is all bracts, broad ones that end in a spine)
    for (let i = 0; i < M; i++) {
      const brush = i >= B0, a = i * GOLDEN, q = brush ? Math.sqrt((i - B0) / (M - B0)) : 0, lat = brush ? 0 : prickly ? -0.95 + (i / B0) * 1.85 : -0.35 + (i / B0) * 1.1;
      const out = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), s = up.clone().cross(out).normalize();
      const from = brush ? at.clone().addScaledVector(up, R0 * 0.45).addScaledVector(out, R0 * (prickly ? 0.46 : 0.36) * q) : at.clone().addScaledVector(out, R0 * 0.6 * Math.cos(lat)).addScaledVector(up, R0 * 0.62 * Math.sin(lat));
      const way = brush ? up.clone().addScaledVector(out, q * (prickly ? 0.7 + open * 1.1 : 0.35 + open * 0.9)).normalize() : out.clone().addScaledVector(up, 0.45 + lat * 0.5).normalize(), len = R0 * (brush ? prickly ? (0.58 + open * 0.30) * (1 - 0.35 * q * q) : 0.5 + open * 0.55 : 0.42), w = R0 * (brush ? (prickly ? 0.05 : 0.10) : prickly ? 0.15 : 0.075);
      const col = brush ? (dry ? scale(prickly ? [.27, .21, .165] : [.34, .24, .15], 0.7 + r() * 0.6) : scale(b.colour, prickly ? 0.42 + r() * 0.6 : 0.65 + r() * 0.8)) : scale(dry ? prickly ? [.20, .145, .105] : [.26, .19, .11] : prickly ? (r() < 0.4 ? [.12, .055, .07] : [.10, .115, .05]) : [.15, .14, .075], 0.7 + r() * 0.7), n = way.clone().add(out).normalize();
      const A = from.clone().addScaledVector(s, -w), B = from.clone().addScaledVector(s, w), T = from.clone().addScaledVector(way, len * (0.85 + r() * 0.3));
      g.tri(g.vert(A.x, A.y, A.z, n, ...FLAT(), scale(col, 0.7), 0.7), g.vert(B.x, B.y, B.z, n, ...FLAT(), scale(col, 0.7), 0.7), g.vert(T.x, T.y, T.z, n, ...FLAT(), scale(col, 1.2), 1));
    }
  };
  /** Spines all the way: a true thistle's stalk is winged with them, thick low down and bare under the head. */
  const spines = (path: THREE.Vector3[], n: number, len: number, to: number, rank: number) => {
    for (let i = 0; i < n; i++) {
      const t = (i + r()) / n * to, k = t * (path.length - 1), j = Math.min(path.length - 2, Math.floor(k)), q = path[j].clone().lerp(path[j + 1], k - j), along = path[j + 1].clone().sub(path[j]).normalize();
      const a = i * GOLDEN + r(), d = new V(Math.cos(a), 0, Math.sin(a)).addScaledVector(along, 0.35 + r() * 0.5).normalize(), l = len * (1.1 - 0.75 * t / to) * (0.6 + r() * 0.8), side = d.clone().cross(along).normalize(), hue = scale(stem, 0.85 + r() * 0.6, (r() - 0.5) * 0.25);
      if (i % 6 === 0) g.group(rank + r() * 0.4, q);
      // a leaf cut into lobes, each run out in a pale spine
      g.strap([0, 0.35, 0.7, 1].map((v) => q.clone().addScaledVector(d, l * v).add(new V(0, -0.35 * l * v * v, 0))), (v) => l * (v === 0 ? 0.10 : v < 0.5 ? 0.17 : v < 0.9 ? 0.11 : 0.004), side, (v) => scale(hue, 0.8 + v * 0.7), () => 0.8);
      for (const [v, w] of [[0.3, 1], [0.42, -1], [0.62, 1], [0.7, -1]]) {
        const f = q.clone().addScaledVector(d, l * v).add(new V(0, -0.35 * l * v * v, 0)), e = f.clone().addScaledVector(side, w * l * 0.42 * (1.2 - v)).addScaledVector(d, l * 0.14).add(new V(0, l * (r() - 0.2) * 0.25, 0)), n2 = new V(0, 1, 0).addScaledVector(side, w * 0.3).normalize(), b2 = f.clone().addScaledVector(d, -l * 0.13);
        g.tri(g.vert(f.x, f.y, f.z, n2, ...FLAT(), hue, 0.8), g.vert(b2.x, b2.y, b2.z, n2, ...FLAT(), hue, 0.8), g.vert(e.x, e.y, e.z, n2, ...FLAT(), scale(hue, 1.7), 1));
      }
    }
  };
  /** A nodding thistle in fruit and flower: one stout stalk, winged with spines, that forks low into arms as steep as itself, each bare for a hand's breadth under its head. */
  const nodding = () => {
    const path = bend(r, new V(0, -0.03, 0), new V((r() - 0.5) * 0.12, 0.80, (r() - 0.5) * 0.12), 6, 0.018), T = 0.0074 / Math.max(H, 0.4), brown = mixed(stem, [.062, .030, .024], 0.8); // (it reddens in the sun toward the heads)
    g.group(0, path[0]);
    g.tube(path, T, T * 0.42, 6, mixed(stem, brown, 0.35), 0.55);
    spines(path, 120, 0.070, 0.95, 0.2);
    thistleHead(path[6], path[6].clone().sub(path[5]).normalize(), 0.98, r(), 0.02);
    for (let k = 0; k < 13; k++) {
      const u = 0.5 + ((k + r() * 0.6) / 13) * 3.9, j = Math.floor(u), from = path[j].clone().lerp(path[j + 1], u - j), a = k * GOLDEN + 1, high = Math.min(0.99, from.y + 0.16 + r() * 0.50), rise = high - from.y, out = rise * (0.16 + r() * 0.26);
      // it leaves the stalk aslant and then goes up beside it
      const at = (t: number, more = 0) => new V(from.x + Math.cos(a + more) * out * t ** 0.62, from.y + rise * t ** 1.15, from.z + Math.sin(a + more) * out * t ** 0.62), sway = (r() - 0.5) * 0.35;
      const arm = [from, at(0.18), at(0.45, sway * 0.4), at(0.75, sway * 0.8), at(1, sway)], end = arm[4];
      g.group(0.03 + k * 0.035, from);
      g.tube(arm, T * 0.50, T * 0.27, 5, mixed(stem, brown, 0.75), 0.6);
      spines(arm, 46, 0.046, 0.78, 0.35);
      const nod = end.clone().sub(arm[3]).normalize().add(new V(Math.cos(a) * 0.7 * r(), -0.5 * r(), Math.sin(a) * 0.7 * r())).normalize();
      thistleHead(end, nod, 0.68 + r() * 0.34, r(), 0.04 + k * 0.035);
      for (const [n, w] of [[1, 0.9], [2, -1.0], [2, 2.2]]) { // and younger heads on short stalks of their own
        if (r() > 0.55) continue;
        const f = arm[n], b2 = a + w, l = rise * (0.22 + r() * 0.2), e = new V(f.x + Math.cos(b2) * l * 0.45, f.y + l, f.z + Math.sin(b2) * l * 0.45), twig = bend(r, f, e, 3, 0.008);
        g.group(0.25 + k * 0.04, f);
        g.tube(twig, T * 0.34, T * 0.22, 4, mixed(stem, brown, 0.75), 0.6);
        spines(twig, 9, 0.028, 0.6, 0.5);
        thistleHead(e, e.clone().sub(twig[2]).normalize(), 0.42 + r() * 0.30, 0.35 + r() * 0.65, 0.27 + k * 0.04);
      }
    }
  };
  if (prickly) { nodding(); return g; }
  for (let i = 0; i < N; i++) {
    const a = r() * 6.283, s = N > 1 ? (0.06 + Math.sqrt(r()) * 0.34) / Math.max(H, 0.35) * 0.55 : 0, h = N > 1 ? 0.68 + r() * 0.32 : 0.8, foot = new V(Math.cos(a) * s, -0.03, Math.sin(a) * s), top = foot.clone().add(new V((r() - 0.5) * 0.22, h, (r() - 0.5) * 0.22)), path = bend(r, foot, top, 4, 0.025), rk = i / N * 0.5, thick = b.form === 'thistle' ? 0.0075 : 0.0024 / H + 0.0012, up = top.clone().sub(path[2]).normalize();
    g.group(rk, foot);
    g.tube(path, thick, thick * 0.6, 4, stem, 0.7);
    if (b.form === 'thistle') {
      leaves(path, 13, 0.22, 0.13, 0.25);
      thistleHead(top, up, 1, r(), 0.02); // (the one at the top opens first, and is the first to be done)
      for (let k = 0; k < 13; k++) { // branches lift their heads to about the same height, lower ones shorter of it
        const from = path[1 + (k % 3)].clone().lerp(path[2 + (k % 3)], r()), b2 = k * GOLDEN + 1, out = 0.10 + r() * 0.17, end = new V(from.x + Math.cos(b2) * out, Math.min(1, from.y + 0.24 + r() * 0.34), from.z + Math.sin(b2) * out), arm = bend(r, from, end, 3, 0.02);
        g.group(0.03 + k * 0.035, from);
        g.tube(arm, thick * 0.6, thick * 0.42, 3, stem, 0.7);
        leaves(arm, 3, 0.10, 0.12, 0.45);
        thistleHead(end, end.clone().sub(arm[2]).normalize(), 0.6 + r() * 0.45, r(), 0.04 + k * 0.035);
      }
    } else if (b.form === 'spike') {
      leaves(path, 7, 0.26, 0.10, 0.4);
      const m = 44, tip = top.clone();
      for (let k = 0; k < m; k++) {
        const t = k / m, w = k * GOLDEN, y = 1 - 0.42 * (1 - t), rad = S * (1.25 - t * 0.95), q = foot.clone().lerp(tip, y), d = new V(Math.cos(w), 0.25 + t * 0.7, Math.sin(w)).normalize(), side = d.clone().cross(UP).normalize(), c = scale(b.colour, 0.7 + r() * 0.7, (r() - 0.5) * 0.3), c2 = scale(c, 1.5);
        if (k % 11 === 0) g.group(rk + 0.02 + (k / m) * 0.1, q);
        const e = q.clone().addScaledVector(d, rad), v = (p: THREE.Vector3, col: C3) => g.vert(p.x, p.y, p.z, d, ...FLAT(), col, 0.95);
        const p = [v(q, c), v(e.clone().addScaledVector(side, rad * 0.42).addScaledVector(d, -rad * 0.3), c), v(e.clone().addScaledVector(side, -rad * 0.42).addScaledVector(d, -rad * 0.3), c), v(e.addScaledVector(UP, rad * 0.35), c2)];
        g.tri(p[0], p[1], p[3], p[0], p[3], p[2]);
      }
    } else if (b.form === 'umbel') {
      leaves(path, 6, 0.24, 0.20, 0.4);
      // rays out of one point, each with its own small dome of flowers, and all of them together a wider one
      const [x, z] = face(top, up), rays = 11 + Math.floor(r() * 4), hub = top.clone().addScaledVector(up, -S * 0.55);
      for (let k = 0; k < rays; k++) {
        const q = Math.sqrt((k + 0.4) / rays), w = k * GOLDEN + a, d = x.clone().multiplyScalar(Math.cos(w)).addScaledVector(z, Math.sin(w)), out = d.clone().multiplyScalar(q * 1.05).addScaledVector(up, 1).normalize(), c = hub.clone().addScaledVector(d, q * S * 0.98).addScaledVector(up, S * (0.62 - 0.30 * q * q + (r() - 0.5) * 0.10)), e = S * (0.26 - 0.06 * q), tone = 0.72 + r() * 0.22;
        g.group(rk + (k / rays) * 0.25, hub);
        g.tube([hub, c.clone().addScaledVector(out, -e * 0.5)], 0.0010 / Math.max(H, 0.4), 0.0008 / Math.max(H, 0.4), 3, stem, 0.7);
        const [u, v] = face(c, out);
        for (let j = 0; j < 12; j++) { // (each turned out over its own dome, so that one side of a head is in the shade)
          const f = Math.sqrt((j + 0.3) / 12), y = j * GOLDEN + k, o = u.clone().multiplyScalar(Math.cos(y)).addScaledVector(v, Math.sin(y)), n = out.clone().addScaledVector(o, f * 1.1).normalize(), at = c.clone().addScaledVector(o, f * e * 0.86).addScaledVector(out, -f * f * e * 0.45), l = e * (0.20 + r() * 0.06), s1 = n.clone().cross(o).normalize().multiplyScalar(l), s2 = s1.clone().cross(n);
          const hue = scale(b.colour, tone * (0.80 + r() * 0.30) * (1 - 0.18 * f), (r() - 0.3) * 0.05), p = [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([i1, i2]) => g.vert(at.x + s1.x * i1 + s2.x * i2, at.y + s1.y * i1 + s2.y * i2, at.z + s1.z * i1 + s2.z * i2, n, ...FLAT(), hue, 0.55 + 0.45 * (1 - f * 0.6)));
          g.tri(p[0], p[1], p[2], p[0], p[2], p[3]);
        }
      }
    } else {
      g.trim = true; // (a head that grew to stand for its neighbors would be as broad as a plate)
      const poppy = b.form === 'poppy', tilt = up.clone().add(dirOn(r).multiplyScalar(0.55)).normalize(), k = 0.8 + r() * 0.35;
      leaves(path, 5, 0.26, 0.14, 0.4);
      g.group(rk + 0.02, top);
      petals(top, tilt, poppy ? 5 : 13, S * 0.5 * k, poppy ? 0.55 : 0.17, poppy ? 0.42 : 0.10, poppy ? 0.02 : 0.2);
      ball(top.clone().addScaledVector(tilt, S * 0.03), S * (poppy ? 0.09 : 0.15) * k, poppy ? [.02, .02, .015] : b.eye, 0.55, 0);
    }
  }
  return g;
}

/** One form, to be grown a few ways, each when it is called for (one alone can take a tenth of a second): `radius` is how far each spreads in its own heights, `tall` how tall it was meant to be, metres. `h` is how tall this kind stands here. */
export function growPlants(form: string, seed: number, leaf: C3, extra: C3 | null, b?: Bloom, h: readonly [number, number] = [0.5, 1.5], own?: { doc: BrushDoc; cells: number[] }, box?: readonly number[], face?: Face, latin?: string): (() => Grown)[] {
  const at = (t: number) => h[0] + (h[1] - h[0]) * t, ways = (n: number, f: (s: number) => Plant, radius: number): (() => Grown)[] => Array.from({ length: n }, (_, i) => () => ({ plant: f(seed + i * 7), radius, tall: 0 }));
  if (box) return [0, 1, 2].map((i) => () => hedge(seed + i * 7, leaf, extra, h[1], box, face));
  if (form === 'hydrangea') return [0.15, 0.5, 0.85, 0.5].map((t, i) => () => hydrangea(seed + i * 7, leaf, extra, at(t), [.70, .62, .66, .64][i], i < 3 ? 0.62 : 0.22)); // (and one bush in four has only its first heads)
  if (form === 'mum') return [0.62, 0.72, 0.82, 0.70].map((R, i) => () => mum(seed + i * 7, leaf, extra, at([0.5, 0.35, 0.4, 0.7][i]), R));
  if (form === 'fountain') return [0, 1].map((i) => () => fountain(seed + i * 7, leaf, extra ?? leaf, at(0.5)));
  if (form === 'sage') return [[0.12, 0.72], [0.42, 1.0], [0.62, 0.74], [0.95, 1.05]].map(([t, R], i) => () => shrubby(form, seed + i * 7, leaf, extra, at(t), R));
  if (form === 'fern') return ways(2, (s) => (own ? fern(s, leaf, own.doc.look as unknown as Fern, own.cells.slice(0, 2)) : fern(s, leaf)), 0.8);
  if (form === 'tussock') return [0.25, 0.75].map((t, i) => () => tussock(seed + i * 7, leaf, extra, at(t)));
  if (form === 'hummock') return [[0.2, 1.05], [0.75, 1.0], [0.6, 1.35], [0.45, 2.0]].map(([t, R], i) => () => hummock(seed + i * 7, leaf, extra, at(t), R, i === 3));
  if (form === 'bracken') return [0.3, 0.7].map((t, i) => () => bracken(seed + i * 7, leaf, at(t)));
  // agaves and aloes are broad, yuccas and their like narrow. One in a few is in flower
  if (form === 'rosette' || form === 'swords') return [0.25, 0.6, 0.8].map((t, i) => () => rosette(seed + i * 7, leaf, i === 2 ? extra : null, at(t), form === 'swords'));
  if (form === 'flax') return [0.2, 0.55, 0.75, 0.9].map((t, i) => () => flax(seed + i * 7, leaf, extra, at(t), [0, 0, 3, 4][i], h[1] < 2));
  if (form === 'treefern') return [0.1, 0.45, 0.85].map((t, i) => () => treefern(seed + i * 7, leaf, at(t)));
  if (form === 'yucca') return [0.12, 0.5, 0.9].map((t, i) => () => yucca(seed + i * 7, leaf, extra, at(t)));
  if (form === 'pricklypear') return [0.2, 0.55, 0.9].map((t, i) => () => pricklypear(seed + i * 7, leaf, extra, at(t)));
  if (form === 'cholla') return [0.35, 0.8].map((t, i) => () => cholla(seed + i * 7, leaf, extra, at(t)));
  // a saguaro is past fifty before it has an arm; what never grows tall is an organ pipe's clump
  if (form === 'saguaro') return [0.05, 0.45, 0.7, 0.95].map((t, i) => () => saguaro(seed + i * 7, leaf, extra, at(t), at(t) < 4 ? 0 : [0, 1, 3, 5][i], h[1] < 5));
  if (form === 'barrel') return [0.15, 0.7].map((t, i) => () => barrel(seed + i * 7, leaf, extra, at(t)));
  if (form === 'hedgehog') return [0.15, 0.5, 0.85].map((t, i) => () => hedgehog(seed + i * 7, leaf, extra, at(t)));
  if (form === 'fanpalm') return [0.25, 0.75].map((t, i) => () => fanpalm(seed + i * 7, leaf, at(t)));
  if (form === 'bamboo') return [0.3, 0.8].map((t, i) => () => bamboo(seed + i * 7, leaf, at(t)));
  if (form === 'ocotillo') return [0.3, 0.8].map((t, i) => () => ocotillo(seed + i * 7, leaf, extra, at(t)));
  if (form === 'rush') return ways(3, (s) => rush(s, leaf), 0.4);
  if (form === 'reed' || form === 'sedge') return ways(1, (s) => tuft(s, leaf, form === 'reed', form === 'reed' ? extra : null), 0.4);
  if (form === 'wand' || form === 'twigs') return ways(3, (s) => wands(s, leaf, form === 'twigs'), 0.45);
  if (form === 'great' && own) return [0.25, 0.6, 0.9].map((t, i) => () => { const p = great(seed + i * 7, leaf, extra, own.cells, own.doc.look as Great, at(t), own.doc.bloom); return { plant: p, radius: 0.55, tall: at(t) }; });
  if (form === 'broad' || form === 'great') return ways(2, (s) => broad(s, leaf), 0.6);
  if (form === 'stems') return ways(2, (s) => stems(s, leaf), 0.4);
  if (form === 'herb') return [0, 1, 2, 0].map((k, i) => () => herb(seed + i * 7, leaf, at([0.35, 0.5, 0.7, 0.9][i]), k));
  if (form === 'sapling') return [0.1, 0.4, 0.7, 0.95].map((t, i) => () => sapling(seed + i * 7, leaf, at(t), latin === 'Fagus' ? i === 3 : i !== 2)); // (most like the trees they come up under: with points, or plain)
  if (form === 'litter') return ways(3, (s) => litter(s), 0.7);
  if (form === 'duff') return ways(3, (s) => litter(s, true), 0.7);
  if (form === 'chips') return ways(3, (s) => chipped(s), 0.45);
  if (form === 'driftwood') return ways(3, (s) => driftwood(s), 0.5);
  if (form === 'jam') return ways(2, (s) => jam(s), 2.2);
  if (b && FLOWERS.includes(form)) return [0, 1].map((i) => () => wildflower(b, seed + i * 7));
  if (b) return ways(1, (s) => bloom(b, s), 0.4);
  if (form === 'stock') return [0.2, 0.75, 0.35, 0.5, 0.9, 0.65, 0.05, 0.8].map((t, i) => () => ({ plant: stock(seed + i * 7, at(t)), radius: 0.6, tall: at(t) }));
  if (form === 'trellis') return [0, 1, 2].map((i) => () => ({ plant: trellised(seed + i * 7, leaf, h[1], extra), radius: LONG / 2 / h[1], tall: h[1] }));
  if (form === 'vine') return [0.2, 0.5, 0.8].map((t, i) => () => shrubby(form, seed + i * 7, leaf, null, at(t), [0.50, 0.42, 0.46][i]));
  const o = LOOKS[form] ? form : 'shrub';
  return [0.2, 0.75].map((t, i) => () => shrubby(o, seed + i * 7, leaf, extra, at(t), LOOKS[o].broad?.[i] ?? [0.7, 0.62][i], own ? dressed(o, own.doc, own.cells, at(t)) : bladed(o, latin)));
}
