// The Holy Cities island's trees and planted things (round three, b3: trees and the grass beside them unmodelled and coarse): the umbrella pines of the gardens, the
// planes round the square, the holm oaks, the olive trees set out for Palm Sunday, the olive saplings on the steps and
// the clipped shrubs in pots by the altar. Each is a tree: a trunk, limbs and branches as tapered tubes, and at the
// branches' ends clumps of leaves, each clump a few dozen cards of drawn leaves round a dark core.
//
// HOW IT HOLDS ITS LOOK (ISLANDS 12: the same look across angles and distances, no blobs, no cards that flip, no pop)
//  - A card is square to the eye: it turns about its own middle to face the camera (the camera's own right and up,
//    so it never turns edge-on, from the lowest angle to straight down) and keeps its own fixed spin in that plane.
//    In the shadow's pass the same cards face the sun, so a crown's shadow is as full as the crown.
//  - Its light is the crown's, not the card's: each card carries the normal of the crown where it hangs (out of the
//    clump and out of the whole crown, a little up), so the sun's side of a tree is lit and the far side shaded from
//    every angle, and the leaves' own tilts (drawn into the sheet) break that into leaves.
//  - Its leaves are cut crisp while they are several pixels across; as the sheet's mips blur them the cut lowers
//    (by how many texels a pixel covers), so a far card is a soft disc of the clump's mean colour, and a crown far off
//    keeps its fill and its tone. One level, drawn at every distance: nothing to pop.
//  - Under the cards each clump has a core (a low ellipsoid in the crown's shade), so looking into a crown one sees
//    the dark of its inside, not the sky, and the crown never thins out.
//  - All of it is built at mount: each kind grown in a few variants, every stand's copy turned, scaled and baked
//    into the world, all the wood in one mesh and all the leaves in another (two draws).
//
// DRAWN FROM WHAT
//  - Umbrella pines: Jack's DSC_7159 (14 April 2025, from the dome): bare trunks forking high into a few limbs, a flat
//    dome of dense dark clumps (foliage 58,69,55 median, 46,57,47 to 75,91,63 in the frame).
//  - Planes: DSC_7159's row behind the north arm and DSC_7086 over the colonnade: tall, rather narrow crowns of fresh
//    leaves in rounded masses (59,70,40 median; 47,58,33 to 72,84,49), the lit side yellow-green.
//  - Olive trees and saplings: DSC_6834 (-001, 09:12): young olives about a metre high on the steps' grass, spiky,
//    narrow grey-green leaves; the large olives by Peter and Paul and round the obelisk from the Governorate's
//    release for the day (square-dress.ts). Clipped shrubs in pots by the altar and the ambo (-001).
// ESTIMATED: every proportion, branching and leaf size, by eye on those frames and the species' habit.
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh as ThreeMesh,
  MeshStandardNodeMaterial,
  RGBAFormat,
  UnsignedByteType,
  type Object3D,
} from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  cos,
  float,
  fract,
  fwidth,
  length,
  log2,
  max,
  mix,
  mx_noise_float,
  normalize,
  positionGeometry,
  positionWorld,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import { add, cross, mul, sub, unit, type V3 } from './geom';

/** What a planted thing is. */
export type Kind = 'pine' | 'plane' | 'oak' | 'olive' | 'sapling' | 'shrub' | 'heap' | 'bush';
/** One planted thing in the world: its foot (world metres), its height (metres) and its turn about up (radians). */
export interface Stand {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  h: number;
  yaw: number;
  /** a clipped shrub's bare stem between its pot and its ball (metres, in y) */
  stem?: number;
}

type Range = [number, number];
/** A kind's habit, in metres at its nominal height H. */
interface Habit {
  H: number;
  trunk: { h: number; r: number; lean: number; gnarl: number };
  limbs: { n: Range; tilt: Range; len: Range; r: number };
  twigs: { n: Range; tilt: Range; len: Range; r: number; spread: number };
  /** clumps at the twigs' ends (radii), and at the limbs' ends (a share of those radii; 0 none); lifted by `lift` */
  clump: { r: V3; limbEnds: number; lift: number };
  /** the whole crown, for the cards' light and how deep in it each card hangs */
  crown: { c: V3; r: V3 };
  card: { size: number; tile: number; perM2: number };
  /** leaf albedo (sRGB hex) and the bark's (sRGB 0..1) */
  leaf: number;
  bark: V3;
  variants: number;
}

// The sheet's tiles: 0 olive (narrow leaves), 1 pine (needle tufts), 2 plane (broad lobed leaves), 3 holm oak and box
// (small oval leaves). Each tile 512 texels square; a card shows its tile whole.
const TILE = 512;
const TILES = 4;

const HABITS: Record<Exclude<Kind, 'sapling' | 'shrub' | 'heap' | 'bush'>, Habit> = {
  pine: {
    H: 15,
    trunk: { h: 8.6, r: 0.38, lean: 0.12, gnarl: 0.12 },
    limbs: { n: [5, 6], tilt: [34, 54], len: [3.2, 4.4], r: 0.2 },
    twigs: { n: [3, 4], tilt: [55, 78], len: [1.8, 3.0], r: 0.08, spread: 75 },
    clump: { r: [2.1, 0.85, 2.1], limbEnds: 1.0, lift: 0.45 },
    crown: { c: [1.0, 12.6, 0], r: [7.0, 1.8, 7.0] },
    card: { size: 1.45, tile: 1, perM2: 2.3 },
    leaf: 0x24331b,
    bark: [0.43, 0.36, 0.3],
    variants: 3,
  },
  plane: {
    H: 17,
    trunk: { h: 5.2, r: 0.36, lean: 0.03, gnarl: 0.06 },
    limbs: { n: [3, 4], tilt: [12, 26], len: [6.0, 7.6], r: 0.2 },
    twigs: { n: [3, 4], tilt: [28, 52], len: [2.6, 3.8], r: 0.07, spread: 80 },
    clump: { r: [1.9, 1.7, 1.9], limbEnds: 0.95, lift: 0.3 },
    crown: { c: [0, 11.6, 0], r: [4.9, 5.4, 4.9] },
    card: { size: 1.3, tile: 2, perM2: 2.1 },
    leaf: 0x3f5a1e,
    bark: [0.6, 0.58, 0.5],
    variants: 3,
  },
  oak: {
    H: 10,
    trunk: { h: 2.4, r: 0.26, lean: 0.04, gnarl: 0.1 },
    limbs: { n: [4, 5], tilt: [28, 48], len: [2.8, 3.4], r: 0.14 },
    twigs: { n: [2, 3], tilt: [38, 64], len: [1.6, 2.2], r: 0.05, spread: 75 },
    clump: { r: [1.45, 1.3, 1.45], limbEnds: 0.9, lift: 0.25 },
    crown: { c: [0, 6.0, 0], r: [3.7, 3.5, 3.7] },
    card: { size: 1.0, tile: 3, perM2: 2.6 },
    leaf: 0x22301a,
    bark: [0.33, 0.3, 0.27],
    variants: 3,
  },
  olive: {
    H: 5.5,
    trunk: { h: 1.4, r: 0.3, lean: 0.1, gnarl: 0.25 },
    limbs: { n: [4, 5], tilt: [30, 55], len: [1.6, 2.3], r: 0.12 },
    twigs: { n: [2, 4], tilt: [40, 75], len: [0.9, 1.5], r: 0.04, spread: 90 },
    clump: { r: [0.85, 0.7, 0.85], limbEnds: 0.85, lift: 0.2 },
    crown: { c: [0.15, 3.9, 0], r: [2.9, 1.5, 2.9] },
    card: { size: 0.6, tile: 0, perM2: 2.6 },
    leaf: 0x5d6852,
    bark: [0.45, 0.42, 0.38],
    variants: 3,
  },
};

/** A seeded generator (Park and Miller). */
function rng(seed: number): () => number {
  let r = Math.max(1, Math.floor(seed) % 2147483647);
  return () => ((r = (r * 16807) % 2147483647) - 1) / 2147483646;
}
const between = (rnd: () => number, [a, b]: Range) => a + (b - a) * rnd();

/** What a kind's variant is made of, before it is set down: its wood and its cards (with the clumps' cores). */
interface Built {
  wood: { p: number[]; n: number[]; t: number[]; i: number[] };
  leaf: { p: number[]; n: number[]; corner: number[]; card: number[]; i: number[] };
}
const empty = (): Built => ({ wood: { p: [], n: [], t: [], i: [] }, leaf: { p: [], n: [], corner: [], card: [], i: [] } });

/** A tapered tube from a to b (radii r0, r1), `sides` round, its tone. */
function tube(w: Built['wood'], a: V3, b: V3, r0: number, r1: number, sides: number, tone: V3): void {
  const d = unit(sub(b, a));
  const t: V3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = unit(cross(d, t)), v = cross(d, u);
  const base = w.p.length / 3;
  for (const [c, r] of [[a, r0], [b, r1]] as [V3, number][]) {
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * 2 * Math.PI, nn = add(mul(u, Math.cos(ang)), mul(v, Math.sin(ang)));
      const p = add(c, mul(nn, r));
      w.p.push(p[0], p[1], p[2]);
      w.n.push(nn[0], nn[1], nn[2]);
      w.t.push(tone[0], tone[1], tone[2]);
    }
  }
  for (let k = 0; k < sides; k++) {
    const a0 = base + k, a1 = base + ((k + 1) % sides), b0 = a0 + sides, b1 = a1 + sides;
    // outward: (a1 - a0) x (b0 - a0) points along nn for this basis
    w.i.push(a0, a1, b0, a1, b1, b0);
  }
}

/** A limb from `from` along `dir`, bent a little on the way (gnarl), as `pieces` tubes; returns its end. */
function limb(B: Built, rnd: () => number, from: V3, dir: V3, length: number, r0: number, r1: number, gnarl: number, sides: number, tone: V3, pieces = 2): V3 {
  let p = from, d = dir;
  for (let k = 0; k < pieces; k++) {
    const q = add(p, mul(d, length / pieces));
    const ra = r0 + ((r1 - r0) * k) / pieces, rb = r0 + ((r1 - r0) * (k + 1)) / pieces;
    tube(B.wood, p, q, ra, rb, sides, tone);
    p = q;
    d = unit(add(d, [(rnd() - 0.5) * gnarl * 2, (rnd() - 0.4) * gnarl, (rnd() - 0.5) * gnarl * 2]));
  }
  return p;
}

/** A direction tilted `tilt` degrees from up toward the azimuth `az` (radians). */
const tilted = (tilt: number, az: number): V3 => {
  const t = (tilt * Math.PI) / 180;
  return [Math.sin(t) * Math.cos(az), Math.cos(t), Math.sin(t) * Math.sin(az)];
};

/** The cards of one clump (centre c, radii r) and its core, lit as part of the crown (cc, cr). */
function clump(B: Built, rnd: () => number, c: V3, r: V3, cc: V3, cr: V3, card: Habit['card']): void {
  const L = B.leaf;
  const area = 4 * Math.PI * Math.pow((r[0] * r[1] + r[0] * r[2] + r[1] * r[2]) / 3, 0.5) ** 2 * 0.62;
  const n = Math.max(6, Math.round(area * card.perM2 / (card.size * card.size)));
  for (let k = 0; k < n; k++) {
    // a direction on the sphere; the underside thinner (a crown's leaves face out and up)
    let dx = 0, dy = 0, dz = 0;
    for (;;) {
      dx = rnd() * 2 - 1; dy = rnd() * 2 - 1; dz = rnd() * 2 - 1;
      const l = Math.hypot(dx, dy, dz);
      if (l > 1 || l < 0.05) continue;
      dx /= l; dy /= l; dz /= l;
      if (dy < -0.35 && rnd() < 0.55) continue;
      break;
    }
    const rho = 0.55 + 0.45 * Math.sqrt(rnd());
    const p: V3 = [c[0] + dx * r[0] * rho, c[1] + dy * r[1] * rho, c[2] + dz * r[2] * rho];
    cardAt(B, p, [dx, dy, dz], cc, cr, card.size * (0.8 + 0.45 * rnd()), card.tile, rnd() * Math.PI * 2);
  }
  // the core: a low ellipsoid at 0.6 of the clump, in the crown's shade
  const SEG = 7, RING = 4, base = L.p.length / 3;
  for (let j = 0; j <= RING; j++) {
    const v = (j / RING) * Math.PI;
    for (let i = 0; i < SEG; i++) {
      const u = (i / SEG) * 2 * Math.PI;
      const d: V3 = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
      const p: V3 = [c[0] + d[0] * r[0] * 0.62, c[1] + d[1] * r[1] * 0.62, c[2] + d[2] * r[2] * 0.62];
      const [nn, ao] = crownLight(p, d, cc, cr);
      L.p.push(p[0], p[1], p[2]);
      L.n.push(nn[0], nn[1], nn[2]);
      L.corner.push(0, 0);
      L.card.push(0, -1, 0, ao * 0.75);
    }
  }
  for (let j = 0; j < RING; j++) for (let i = 0; i < SEG; i++) {
    const a = base + j * SEG + i, b = base + j * SEG + ((i + 1) % SEG), a2 = a + SEG, b2 = b + SEG;
    L.i.push(a, b, a2, b, b2, a2);
  }
}

/** The light a point of a crown takes: its normal (out of its clump, out of the crown, a little up) and how open it
 *  is (deep in the crown and low in it, darker). */
function crownLight(p: V3, out: V3, cc: V3, cr: V3): [V3, number] {
  const q: V3 = [(p[0] - cc[0]) / cr[0], (p[1] - cc[1]) / cr[1], (p[2] - cc[2]) / cr[2]];
  const ql = Math.hypot(q[0], q[1], q[2]);
  const nn = unit([out[0] * 0.45 + (q[0] / (ql || 1)) * 0.55, out[1] * 0.45 + (q[1] / (ql || 1)) * 0.55 + 0.3, out[2] * 0.45 + (q[2] / (ql || 1)) * 0.55]);
  const ao = Math.min(1, Math.max(0.35, 0.3 + 0.7 * Math.min(ql, 1))) * (0.78 + 0.22 * Math.min(1, Math.max(0, (q[1] + 1) / 2)));
  return [nn, ao];
}

/** One card: a quad whose four corners all sit at its middle (the shader spreads them square to the eye). */
function cardAt(B: Built, p: V3, out: V3, cc: V3, cr: V3, size: number, tile: number, spin: number): void {
  const L = B.leaf, base = L.p.length / 3;
  const [nn, ao] = crownLight(p, out, cc, cr);
  for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    L.p.push(p[0], p[1], p[2]);
    L.n.push(nn[0], nn[1], nn[2]);
    L.corner.push(cx, cy);
    L.card.push(size / 2, tile, spin, ao);
  }
  L.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A tree of a kind with a habit (metres at the habit's height). */
function growTree(h: Habit, seed: number): Built {
  const B = empty(), rnd = rng(seed);
  const T = h.trunk, bark = h.bark;
  const az0 = rnd() * Math.PI * 2;
  const trunkDir = unit([T.lean, 1, 0]);
  const top = limb(B, rnd, [0, -0.15, 0], trunkDir, T.h + 0.15, T.r * 1.25, T.r * 0.8, T.gnarl, 8, bark, 3);
  const nL = Math.round(between(rnd, h.limbs.n));
  const clumps: [V3, V3][] = [];
  for (let k = 0; k < nL; k++) {
    const az = az0 + (k / nL) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
    const end = limb(B, rnd, top, tilted(between(rnd, h.limbs.tilt), az), between(rnd, h.limbs.len), h.limbs.r, h.limbs.r * 0.55, T.gnarl, 6, bark);
    if (h.clump.limbEnds > 0) {
      const s = h.clump.limbEnds * (0.85 + 0.3 * rnd());
      clumps.push([add(end, [0, h.clump.lift + h.clump.r[1] * 0.3, 0]), [h.clump.r[0] * s, h.clump.r[1] * s, h.clump.r[2] * s]]);
    }
    const nT = Math.round(between(rnd, h.twigs.n));
    for (let j = 0; j < nT; j++) {
      const taz = az + ((rnd() - 0.5) * 2 * h.twigs.spread * Math.PI) / 180;
      const tip = limb(B, rnd, end, tilted(between(rnd, h.twigs.tilt), taz), between(rnd, h.twigs.len), h.twigs.r, h.twigs.r * 0.4, T.gnarl, 5, bark, 1);
      const s = 0.85 + 0.3 * rnd();
      clumps.push([add(tip, [0, h.clump.lift, 0]), [h.clump.r[0] * s, h.clump.r[1] * s, h.clump.r[2] * s]]);
    }
  }
  for (const [c, r] of clumps) clump(B, rnd, c, r, h.crown.c, h.crown.r, h.card);
  return B;
}

/** A young olive about a metre high (DSC_6834's steps): a few thin stems from the ground, spiky, leaves along them. */
function growSapling(seed: number): Built {
  const B = empty(), rnd = rng(seed), tone: V3 = [0.42, 0.38, 0.32];
  const n = 13 + Math.floor(rnd() * 4), az0 = rnd() * 6.3;
  const cc: V3 = [0, 0.65, 0], cr: V3 = [0.3, 0.6, 0.3];
  for (let k = 0; k < n; k++) {
    const az = az0 + (k / n) * Math.PI * 2 + rnd() * 0.5, len = 0.6 + 0.5 * rnd();
    const d = tilted(10 + 30 * rnd(), az);
    const end = limb(B, rnd, [0, 0, 0], d, len, 0.012, 0.005, 0.14, 3, tone, 2);
    // leaves along the upper three quarters, small and many: a spiky, upright young olive
    const m = 8 + Math.floor(rnd() * 3);
    for (let j = 0; j < m; j++) {
      const t = 0.25 + (0.75 * (j + rnd() * 0.6)) / m;
      const p: V3 = [end[0] * t + (rnd() - 0.5) * 0.05, end[1] * t + (rnd() - 0.5) * 0.05, end[2] * t + (rnd() - 0.5) * 0.05];
      cardAt(B, p, unit([d[0] * 2 + rnd() - 0.5, 0.9, d[2] * 2 + rnd() - 0.5]), cc, cr, 0.17 + 0.09 * rnd() * (1.2 - t), 0, rnd() * 6.3);
    }
  }
  return B;
}

/** A clipped round shrub (box or laurel) in a terracotta pot (DSC_6834, by the altar): the pot 0.55 m, the ball 1 m. */
function growShrub(seed: number): Built {
  const B = empty(), rnd = rng(seed), pot: V3 = [0.46, 0.3, 0.22];
  // the pot: a tapered tube with a rim, mostly hidden by the ball (his -001 shows the balls, not the pots)
  tube(B.wood, [0, 0, 0], [0, 0.4, 0], 0.22, 0.29, 12, pot);
  tube(B.wood, [0, 0.37, 0], [0, 0.45, 0], 0.32, 0.32, 12, pot);
  tube(B.wood, [0, 0.4, 0], [0, 0.55, 0], 0.04, 0.04, 4, [0.35, 0.3, 0.25]);
  const c: V3 = [0, 0.93, 0], r: V3 = [0.5, 0.47, 0.5];
  const card = { size: 0.3, tile: 3, perM2: 6 };
  clump(B, rnd, c, r, c, r, card);
  return B;
}

/** A heap of cut olive branches about a metre high and 2.6 m long, laid behind the barriers near the obelisk (-010). */
function growHeap(seed: number): Built {
  const B = empty(), rnd = rng(seed), tone: V3 = [0.42, 0.38, 0.32];
  const cc: V3 = [0, 0.45, 0], cr: V3 = [1.4, 0.6, 1.0];
  for (let k = 0; k < 14; k++) {
    const a: V3 = [(rnd() - 0.5) * 2.4, 0.05 + rnd() * 0.3, (rnd() - 0.5) * 1.4];
    limb(B, rnd, a, unit([rnd() - 0.5, 0.35 + rnd() * 0.5, rnd() - 0.5]), 0.6 + rnd() * 0.5, 0.02, 0.008, 0.3, 3, tone, 1);
  }
  for (let k = 0; k < 3; k++) clump(B, rnd, [(k - 1) * 0.85, 0.42, (k % 2) * 0.35 - 0.15], [0.75, 0.45, 0.6], cc, cr, { size: 0.5, tile: 0, perM2: 3.4 });
  return B;
}

/** The leaf sheet: four tiles of drawn leaves. RGB: the leaf's tone and its tilt (x, y) across the card; A: cover. The
 *  colour under the transparent texels is the tile's mean, so the mips blur toward it and not toward black. */
function leafSheet(): DataTexture {
  const W = TILE * TILES, H = TILE;
  const cv = new OffscreenCanvas(W, H), alpha = new OffscreenCanvas(W, H);
  const g = cv.getContext('2d')!, a = alpha.getContext('2d')!;
  g.fillStyle = 'rgb(140,128,128)';
  g.fillRect(0, 0, W, H);
  a.fillStyle = '#000';
  a.fillRect(0, 0, W, H);
  const rnd = rng(9173);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const leaf = (tile: number, x: number, y: number, len: number, wid: number, ang: number, shape: 'ell' | 'lobe' | 'needle') => {
    const tone = 0.35 + 0.65 * rnd(), tx = rnd() * 2 - 1, ty = rnd() * 2 - 1;
    g.fillStyle = `rgb(${Math.round(tone * 255)},${Math.round((tx * 0.5 + 0.5) * 255)},${Math.round((ty * 0.5 + 0.5) * 255)})`;
    a.fillStyle = '#fff';
    for (const c of [g, a]) {
      c.save();
      c.translate(tile * TILE + x, y);
      c.rotate(ang);
      c.beginPath();
      if (shape === 'needle') {
        c.rect(0, -wid / 2, len, wid);
      } else if (shape === 'lobe') {
        // a plane's leaf: five pointed lobes round a stalk
        for (let k = 0; k < 10; k++) {
          const t = (k / 10) * Math.PI * 2, rr = k % 2 ? len * 0.32 : len * 0.5;
          c.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
        }
        c.closePath();
      } else c.ellipse(0, 0, len / 2, wid / 2, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  };
  const C = TILE / 2;
  // 0 olive: narrow leaves 6 cm by 1.2 on a 0.6 m card, in twiggy sprays
  for (let s = 0; s < 22; s++) {
    const sx = C + gauss() * 130, sy = C + gauss() * 130, sa = rnd() * 6.3;
    for (let k = 0; k < 9; k++) {
      const t = k * 9, x = sx + Math.cos(sa) * t, y = sy + Math.sin(sa) * t;
      if (Math.hypot(x - C, y - C) > 235) continue;
      leaf(0, x, y, 46 + 14 * rnd(), 9 + 3 * rnd(), sa + (k % 2 ? 0.7 : -0.7) + (rnd() - 0.5) * 0.4, 'ell');
    }
  }
  // 1 pine: tufts of needles 12 to 18 cm on a 1.45 m card, radiating from their twig's end
  for (let s = 0; s < 34; s++) {
    const sx = C + gauss() * 120, sy = C + gauss() * 120;
    if (Math.hypot(sx - C, sy - C) > 200) continue;
    for (let k = 0; k < 26; k++) {
      const ang = rnd() * 6.3;
      leaf(1, sx, sy, 34 + 20 * rnd(), 2.2, ang, 'needle');
    }
  }
  // 2 plane: broad lobed leaves 15 to 20 cm on a 1.3 m card
  for (let k = 0; k < 70; k++) {
    const x = C + gauss() * 120, y = C + gauss() * 120;
    if (Math.hypot(x - C, y - C) > 215) continue;
    leaf(2, x, y, 58 + 22 * rnd(), 0, rnd() * 6.3, 'lobe');
  }
  // 3 holm oak and box: small oval leaves 4 to 5 cm, dense
  for (let k = 0; k < 420; k++) {
    const x = C + gauss() * 130, y = C + gauss() * 130;
    if (Math.hypot(x - C, y - C) > 230) continue;
    leaf(3, x, y, 22 + 8 * rnd(), 12 + 4 * rnd(), rnd() * 6.3, 'ell');
  }
  const rgb = g.getImageData(0, 0, W, H).data, al = a.getImageData(0, 0, W, H).data;
  const data = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    data[k * 4] = rgb[k * 4];
    data[k * 4 + 1] = rgb[k * 4 + 1];
    data[k * 4 + 2] = rgb[k * 4 + 2];
    data[k * 4 + 3] = al[k * 4];
  }
  const tex = new DataTexture(data, W, H, RGBAFormat, UnsignedByteType);
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Metres from the eye inside which a crown draws every card (leafMaterial: past it a share (THIN_FROM / d)^2). */
const THIN_FROM = 150;
/** THE DETAIL RUNGS (governor.ts): THIN_FROM at the detail rung 0, 1 and 2, eased there at TREE_RATE metres a second. */
const TREE_REACH = [THIN_FROM, 250, 400];
const TREE_RATE = 250;

type N = ReturnType<typeof vec3>;
const toView = (n: N): N => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);

/** The bark: its tone from the geometry, broken by patches (the plane's flaking shows as pale and dark plates). */
function woodMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const tone = attribute('tone', 'vec3');
  const patch = mx_noise_float(positionWorld.mul(vec3(3.2, 1.1, 3.2))).mul(0.5).add(0.5);
  const fine = mx_noise_float(positionWorld.mul(vec3(14, 5, 14))).mul(0.1);
  m.colorNode = tone.mul(tone).mul(patch.mul(0.45).add(0.75).add(fine));
  return m;
}

/** The leaves: cards square to the eye, lit as their crown, cut from the sheet (see the head). Every kind in one
 *  draw: each card carries its tree's leaf colour (`tint`, linear). `everyCard` (MAX DETAIL, detail.ts): every card at
 *  every distance. `reach` (THE DETAIL RUNGS): metres out to which every card is drawn (THIN_FROM unless given). */
function leafMaterial(sheet: DataTexture, everyCard = false, reach?: TslNode): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0, side: DoubleSide });
  const corner = attribute('corner', 'vec2'), card = attribute('card', 'vec4');
  // the eye's right and up in the world (rows of the view matrix: in the shadow's pass, the sun's)
  const right = vec4(1, 0, 0, 0).mul(cameraViewMatrix).xyz, up = vec4(0, 1, 0, 0).mul(cameraViewMatrix).xyz;
  const cs = cos(card.z), sn = sin(card.z);
  const ax = right.mul(cs).add(up.mul(sn)), ay = up.mul(cs).sub(right.mul(sn));
  // Far off, fewer and larger cards: past 150 m a crown keeps a share (150 / d)^2 of its cards (at least 0.12), each
  // grown by 1 / sqrt(share), so its leaf area and its look hold while the tiny cards' cost goes. Which cards stay is
  // each card's own (its spin), and a card leaving shrinks away over a band, so nothing pops in a zoom.
  // MAX DETAIL (detail.ts): every card at every distance, at its own size
  const own = fract(card.z.mul(1 / (2 * Math.PI)));
  const placed = (from: TslNode) => {
    const share = everyCard ? float(1) : clamp(from.div(length(cameraPosition.sub(positionGeometry))).pow(2), 0.12, 1);
    const half = card.x.mul(smoothstep(own, own.add(0.08), share.mul(1.08))).div(sqrt(share));
    return positionGeometry.add(ax.mul(corner.x).add(ay.mul(corner.y)).mul(half));
  };
  // THE DETAIL RUNGS (governor.ts): the thinning starts at `reach` (TREE_REACH: 150 m at the detail rung 0, as it was;
  // 250 at 1, 400 at 2), eased. The shadow's pass keeps 150 (castShadowPositionNode): the map is drawn once, so a
  // reach eased under it would leave it holding whatever share it was drawn at; a crown's shadow keeps its cover anyway.
  m.positionNode = placed(reach && !everyCard ? reach : float(THIN_FROM));
  if (reach && !everyCard) m.castShadowPositionNode = placed(float(THIN_FROM));
  const vAx = varying(ax, 'vLeafAx'), vAy = varying(ay, 'vLeafAy');
  const vN = varying(attribute('normal', 'vec3'), 'vLeafN');
  const vInfo = varying(vec2(card.y, card.w), 'vLeafInfo');
  const vUV = varying(corner.mul(0.5).add(0.5), 'vLeafUV');
  const vTint = varying(attribute('tint', 'vec3'), 'vLeafTint');
  const core = smoothstep(-0.5, -0.6, vInfo.x);
  const tile = max(vInfo.x, 0);
  const at = vec2(vUV.x.add(tile).div(TILES), vUV.y);
  const tex = texture(sheet, at);
  // texels a pixel covers, in the tile: the cut lowers as the leaves blur, so a far card keeps its share of cover
  const lod = max(log2(max(fwidth(vUV.x), fwidth(vUV.y)).mul(TILE)), 0);
  const cut = mix(0.5, 0.14, smoothstep(1.2, 5.0, lod));
  m.maskNode = max(tex.a, core).greaterThan(cut);
  const tilt = vec2(tex.g, tex.b).mul(2).sub(1).mul(float(1).sub(core));
  m.normalNode = toView(normalize(vN.add(vAx.mul(tilt.x).add(vAy.mul(tilt.y)).mul(0.55))));
  const toneLeaf = mix(tex.r.mul(0.8).add(0.55), float(0.62), core);
  m.colorNode = vTint.mul(toneLeaf).mul(vInfo.y);
  m.aoNode = clamp(vInfo.y.mul(1.15), 0, 1);
  // the shadow's grain: looked up off the card along its crown's normal
  m.receivedShadowPositionNode = positionWorld.add(vN.mul(0.5));
  return m;
}

const LEAF: Record<Kind, number> = { pine: HABITS.pine.leaf, plane: HABITS.plane.leaf, oak: HABITS.oak.leaf, olive: HABITS.olive.leaf, sapling: 0x2f3b25, shrub: 0x24391b, heap: 0x56624a, bush: 0x2f3b25 };
const NOMINAL: Record<Kind, number> = { pine: HABITS.pine.H, plane: HABITS.plane.H, oak: HABITS.oak.H, olive: HABITS.olive.H, sapling: 1, shrub: 1, heap: 1, bush: 1 };
const VARIANTS: Record<Kind, number> = { pine: 3, plane: 3, oak: 3, olive: 3, sapling: 4, shrub: 2, heap: 2, bush: 2 };
const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

export interface TreesInfo {
  stands: Record<string, number>;
  triangles: number;
  draws: number;
}

/** Sets every stand down in the world: each kind grown in a few variants (a stand's variant by its place), every
 *  stand's copy baked into the world in two meshes, the wood and the leaves (two draws for all of them). `detail`:
 *  the island's max detail (detail.ts) and its governor's detail rungs, when the caller has them. */
export function addTrees(world: Object3D, stands: Stand[], detail?: Pick<IslandContext, 'detailMax' | 'lifted' | 'governor' | 'onFrame' | 'onDispose'>): TreesInfo {
  const everyCard = !!detail?.detailMax;
  if (everyCard) detail!.lifted('holy cities trees: every leaf card at every distance (was a share (150 m / d)^2 of them past 150 m, at least 0.12, each grown)');
  // THE DETAIL RUNGS (governor.ts): where the cards start to thin, from the governor's rung (TREE_REACH), eased so the
  // cards come in and go each over its own band (leafMaterial)
  let reach: TslNode | undefined;
  if (detail && !everyCard) {
    const u = (reach = uniform(TREE_REACH[detail.governor.detail] ?? THIN_FROM));
    let to = u.value as number;
    detail.onDispose(detail.governor.onDetail((l) => void (to = TREE_REACH[l] ?? THIN_FROM)));
    detail.onFrame((dt) => {
      const v = u.value as number;
      if (v !== to) u.value = to > v ? Math.min(to, v + TREE_RATE * dt) : Math.max(to, v - TREE_RATE * dt);
    });
  }
  const wood = { p: [] as number[], n: [] as number[], t: [] as number[], i: [] as number[] };
  const leaf = { p: [] as number[], n: [] as number[], corner: [] as number[], card: [] as number[], tint: [] as number[], i: [] as number[] };
  const info: TreesInfo = { stands: {}, triangles: 0, draws: 2 };
  const grown = new Map<string, Built>();
  for (const st of stands) {
    info.stands[st.kind] = (info.stands[st.kind] ?? 0) + 1;
    const nv = VARIANTS[st.kind], v = Math.floor(Math.abs(Math.sin(st.x * 12.9898 + st.z * 78.233) * 43758.5453) % nv);
    const key = `${st.kind}.${v}`, seed = 1009 + v * 7919 + st.kind.length * 104729;
    let B = grown.get(key);
    if (!B) {
      B = st.kind === 'sapling' ? growSapling(seed) : st.kind === 'shrub' ? growShrub(seed) : st.kind === 'heap' || st.kind === 'bush' ? growHeap(seed) : growTree(HABITS[st.kind], seed);
      grown.set(key, B);
    }
    const k = st.h / NOMINAL[st.kind], c = Math.cos(st.yaw), sn = Math.sin(st.yaw);
    const put = (src: number[], dst: number[], o: number, scale: number, shift: boolean) => {
      const x = src[o], y = src[o + 1], z = src[o + 2];
      dst.push((x * c - z * sn) * scale + (shift ? st.x : 0), y * scale + (shift ? st.y : 0), (x * sn + z * c) * scale + (shift ? st.z : 0));
    };
    let base = wood.p.length / 3;
    for (let o = 0; o < B.wood.p.length; o += 3) {
      put(B.wood.p, wood.p, o, k, true);
      put(B.wood.n, wood.n, o, 1, false);
    }
    wood.t.push(...B.wood.t);
    for (const q of B.wood.i) wood.i.push(base + q);
    // the tree's own leaf colour: a little of its own value and hue (by its place), in linear light
    const hex = LEAF[st.kind], own = Math.abs(Math.sin(st.x * 0.37 + st.z * 1.91) * 9973.1) % 1;
    const tint = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map(srgbToLinear);
    tint[0] *= 0.92 + 0.16 * own;
    tint[2] *= 1.04 - 0.08 * own;
    base = leaf.p.length / 3;
    for (let o = 0, q = 0; o < B.leaf.p.length; o += 3, q += 4) {
      put(B.leaf.p, leaf.p, o, k, true);
      put(B.leaf.n, leaf.n, o, 1, false);
      leaf.card.push(B.leaf.card[q] * k, B.leaf.card[q + 1], B.leaf.card[q + 2], B.leaf.card[q + 3]);
      leaf.tint.push(tint[0], tint[1], tint[2]);
    }
    leaf.corner.push(...B.leaf.corner);
    for (const q of B.leaf.i) leaf.i.push(base + q);
  }
  const geo = (p: number[], n: number[], idx: number[], extra: Record<string, [number[], number]>) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    for (const [name, [arr, size]] of Object.entries(extra)) g.setAttribute(name, new BufferAttribute(new Float32Array(arr), size));
    g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
    g.computeBoundingSphere();
    return g;
  };
  const meshes: [BufferGeometry, MeshStandardNodeMaterial, string][] = [
    [geo(wood.p, wood.n, wood.i, { tone: [wood.t, 3] }), woodMaterial(), 'wood'],
    [geo(leaf.p, leaf.n, leaf.i, { corner: [leaf.corner, 2], card: [leaf.card, 4], tint: [leaf.tint, 3] }), leafMaterial(leafSheet(), everyCard, reach), 'leaves'],
  ];
  for (const [g, mat, name] of meshes) {
    const mesh = new ThreeMesh(g, mat);
    mesh.name = `trees.${name}`;
    // (a card's corners are spread in the shader, so the bounds are the cards' middles': never culled)
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    world.add(mesh);
    info.triangles += g.index!.count / 3;
  }
  return info;
}
