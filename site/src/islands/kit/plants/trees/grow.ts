// One tree from a seed, free of three.js. Metres, y up, the foot at the origin. (wyoming/trees grow.ts, with the
// numbers that differ between species read from the tree's species, species.ts, and the open body plan added.)
//
// A tree is two lists of records, as the sage's plants are:
//   blades   one triangle each. A conifer's is a needle-clad twig (its point at the twig's tip, its wide end where
//            the twig leaves its branchlet); an aspen's is a leaf (its point at the stalk, widening to the tip); an
//            open-grown pine's is a fan of needles from a point on its shoot (a brush is several round the shoot).
//   wood     one tapering segment each (trunk, boughs, dead limbs), drawn as a ribbon turned to the eye.
// The blades are in an order whose every prefix is the whole crown thinned evenly from foot to top (sorted by
// height, then taken in bit-reversed order), so a far tree is the first few hundred of the near tree's own twigs,
// drawn larger: that is the whole of the level of detail. The wood is ordered thickest first.
//
// A conifer is grown the way one stands: a trunk with a little sweep, whorls of boughs up it (long and drooping low
// down, short and rising at the top), every bough a frond of branchlets that carry the twigs, bare near the trunk,
// with the dead grey limbs under the crown and, on some, a dead spike for a top. Its species says how (species.ts
// WhorledHabit: Wyoming's fir keeps its boughs to the ground, the spruce is broader with hanging branchlets, the
// lodgepole holds an open crown high on a bare trunk). An aspen is a pale sinuous trunk, bare for its lower half,
// rising limbs that fork, and leaves in loose bunches on the outer twigs with sky between the bunches. An open-grown
// pine (the Aleppo pine) is a leaning, sinuous trunk, long bare limbs that sweep out and fork two or three times to
// separate tufts, a flat-topped crown with sky between the tufts, needles as brushes at the twig ends.
import { gauss, mulberry32, range, smooth, valueNoise } from './rng';
import type { BarkKind, Grower, TreeParams } from './species';

export type Kind = Grower;
export type { TreeParams } from './species';

export const BLADE_FLOATS = 12, WOOD_FLOATS = 12;
export const MAX_BLADES = 40000, MAX_WOOD = 8192;
/** what a blade is: a needle-clad twig, an aspen leaf, a dry twig, a cottonwood's leaf spray, a willow's (the sprays are cards cut from the leaf atlas, library.ts) */
export const NEEDLE = 0, LEAF = 1, DRY = 2, SPRAY = 3, SPRAY_W = 4;
/** a cone: a pine's male cone cluster, or (kind DRY) an old cone on the branch */
export const CONE = 7;
/** a far clump of a cottonwood's sprays, of a willow's (library.ts farClumps: a card cut from a clump tile, always turned to the eye) */
export const CLUMP = 5, CLUMP_W = 6;
/** what a piece of wood is (ROUGH: a cottonwood's furrowed bark; STEM: a willow's) */
export const BARK = 0, DEAD = 1, PALE = 2, ROUGH = 3, STEM = 4;
const WOOD_OF: Record<BarkKind, number> = { BARK, PALE, ROUGH, STEM };
/** metres of bark the bark scan covers, each way (Poly Haven bark_willow_02: 2.15 m) */
export const BARK_TILE = 2.15;
/** the shadow tile: SHW texels across the sun, SHL along it */
export const SHW = 48, SHL = 192;

/**
 * Blade record, 12 floats:
 *   0..2  where the blade leaves its twig, metres      3   sky * 32 + depth, each 0..31
 *   4..6  from there to the blade's far end            7   half the width of the wide end
 *   8..9  the crown's outward normal there, octahedral 10  kind + 8 * value (0..127)     11  roll, radians
 * Wood record, 12 floats:
 *   0..2 one end, 3 its radius; 4..6 the other end, 7 its radius; 8 sky 0..1; 9 BARK | DEAD | PALE;
 *   10 metres along the limb at the first end; 11 a random 0..1 per limb
 */
export interface Tree {
  params: TreeParams;
  /** the farthest any blade reaches from the foot, level, metres */
  radius: number;
  top: number;
  blades: Float32Array;
  bladeCount: number;
  wood: Float32Array;
  woodCount: number;
  /** woodRadii[i]: segment i's larger radius (descending) */
  woodRadii: Float32Array;
  /**
   * The tree's shadow on level ground, SHW x SHL, 0..255 (the light stopped): across the sun over [-shadeHalf,
   * shadeHalf], along it from -shadeHalf to shadeLong, for the sun's height the library was grown with.
   */
  shadow: Uint8Array;
  shadeHalf: number;
  shadeLong: number;
  /** the crown top's offset from the foot, level (x, z) metres: the area-weighted middle of the highest fifth of the foliage */
  lean: [number, number];
  /**
   * the crown's radius about the middle of its foliage, level, metres, as a survey's crown radius is (sqrt(area / pi)):
   * sqrt(2) times the foliage's area-weighted root mean square distance from its middle, which is a disc's radius
   * (a leaning tree's reach from its foot is more). On the cape's pines it comes within 5% of the plan's hull.
   */
  crown: number;
}

const RAW = 120000;
const B = new Float32Array(RAW * BLADE_FLOATS), W = new Float32Array(MAX_WOOD * WOOD_FLOATS);
let nb = 0, nw = 0;

function blade(px: number, py: number, pz: number, dx: number, dy: number, dz: number, half: number, nx: number, ny: number, nz: number, sky: number, depth: number, kind: number, value: number, roll: number) {
  if (nb >= RAW) return;
  const o = nb++ * BLADE_FLOATS;
  B[o] = px; B[o + 1] = py; B[o + 2] = pz;
  B[o + 3] = Math.round(Math.min(1, Math.max(0, sky)) * 31) * 32 + Math.round(Math.min(1, Math.max(0, depth)) * 31);
  B[o + 4] = dx; B[o + 5] = dy; B[o + 6] = dz; B[o + 7] = half;
  const s = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
  let ox = nx / s, oz = nz / s;
  if (ny < 0) { const tx = (1 - Math.abs(oz)) * (ox >= 0 ? 1 : -1), tz = (1 - Math.abs(ox)) * (oz >= 0 ? 1 : -1); ox = tx; oz = tz; }
  B[o + 8] = ox; B[o + 9] = oz;
  B[o + 10] = kind + 8 * Math.round(Math.min(1, Math.max(0, value)) * 127);
  B[o + 11] = roll;
}

/** rep: how many times the bark scan goes round the limb (the same along a whole limb, so its pieces meet; 0: once) */
function wood(ax: number, ay: number, az: number, ra: number, bx: number, by: number, bz: number, rb: number, sky: number, type: number, along: number, rnd: number, rep = 0) {
  if (nw >= MAX_WOOD) return;
  const o = nw++ * WOOD_FLOATS;
  W[o] = ax; W[o + 1] = ay; W[o + 2] = az; W[o + 3] = ra; W[o + 4] = bx; W[o + 5] = by; W[o + 6] = bz; W[o + 7] = rb;
  W[o + 8] = sky; W[o + 9] = type + 8 * Math.min(63, Math.max(0, Math.round(rep))); W[o + 10] = along; W[o + 11] = rnd;
}
/** the bark scan's turns round a limb of radius r (metres) */
const turns = (r: number) => Math.max(1, Math.round((2 * Math.PI * r) / BARK_TILE));

/**
 * The roll that turns a blade's card to face `n` (as near as a card along `dir` can), in the plane the foliage
 * material builds round `dir` (materials.ts: the same basis, so what is reckoned here is what is drawn).
 */
function rollFor(dx: number, dy: number, dz: number, nx: number, ny: number, nz: number): number {
  const l = Math.hypot(dx, dy, dz) || 1, x = dx / l, y = dy / l, z = dz / l;
  const sg = z >= 0 ? 1 : -1, a = -1 / (sg + z), b = x * y * a;
  const b1x = sg * x * x * a + 1, b1y = sg * b, b1z = -sg * x, b2x = b, b2y = y * y * a + sg, b2z = -y;
  const sx = ny * z - nz * y, sy = nz * x - nx * z, sz = nx * y - ny * x;
  return Math.atan2(sx * b2x + sy * b2y + sz * b2z, sx * b1x + sy * b1y + sz * b1z);
}

function conifer(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, hb = P.base * H, S = P.species, Wh = S.whorled!, E = Wh.envelope;
  const barkK = WOOD_OF[S.bark], NL = S.leaf.length, NW = S.leaf.width;
  const lx = gauss(r) * 0.01, lz = gauss(r) * 0.01, sw = range(r, 0.03, 0.12), sp = r() * 6.28, sf = range(r, 0.8, 1.7);
  const ax = (y: number) => lx * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * (y / H) * Math.cos(sp * 3);
  const az = (y: number) => lz * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * (y / H) * Math.sin(sp * 3);
  const r0 = H * 0.008 + 0.02;
  const trunkR = (y: number) => 0.006 + r0 * Math.pow(Math.max(0, 1 - y / H), 0.9) * (y < 0.7 ? 1 + (0.7 - y) * 0.45 : 1);
  const spike = r() < Wh.deadTop.share ? range(r, Wh.deadTop.size[0], Wh.deadTop.size[1]) * H : 0; // a dead top
  const NT = 16;
  for (let i = 0; i < NT; i++) {
    const y0 = (H * i) / NT, y1 = (H * (i + 1)) / NT;
    wood(ax(y0), y0, az(y0), trunkR(y0), ax(y1), y1, az(y1), trunkR(y1), y1 < hb + 0.5 ? 0.9 : 0.35, y0 > H - spike ? DEAD : barkK, y0, 0.37, turns(trunkR(0)));
  }
  const top = H - spike;
  const env = (y: number, a: number) => {
    const t = Math.min(1, Math.max(0, (top - y) / (top - hb)));
    const e = Math.min(1, Math.pow(t / E.full, E.pow)) * (1 - E.skirt * smooth(E.skirtFrom, 1, t));
    return R * e * (0.72 + 0.56 * valueNoise(a * 1.1 + 7, y * 0.45, P.seed));
  };
  const droop = Wh.droop, upturn = Wh.upturn, hangLo = Wh.hang[0], hangHi = Wh.hang[1];

  const bough = (yb: number, a: number, L0: number, t: number, dead: boolean) => {
    let L = L0;
    const e0 = 0.95 + (-0.12 - 0.95) * smooth(0, 0.3, t) - Wh.bend * smooth(0.3, 1, t) + gauss(r) * 0.1;
    const n = Math.max(3, Math.ceil(L / 0.3)), step = L / n;
    let px = ax(yb) + Math.cos(a) * trunkR(yb) * 0.6, py = yb, pz = az(yb) + Math.sin(a) * trunkR(yb) * 0.6, head = a;
    const rb = 0.004 + 0.007 * L, rnd = r();
    if (dead) L *= 0.6;
    const inner = 0.1 + 0.14 * t + 0.08 * r();
    const ds = 0.05 + 0.03 * Math.min(1, L / 1.5), dt = 0.045 + 0.025 * Math.min(1, L / 1.5);
    let carry = r() * ds, side = r() < 0.5 ? 1 : -1;
    let wx = px, wy = py, wz = pz, ws = 0; // the wood is laid three steps to a piece
    for (let i = 0; i < n; i++) {
      const s0 = i / n, sm = (i + 0.5) / n;
      const e = e0 - droop * sm * Math.min(1.3, L / 1.6) + upturn * sm * sm;
      head += gauss(r) * 0.06;
      const tx = Math.cos(e) * Math.cos(head), ty = Math.sin(e), tz = Math.cos(e) * Math.sin(head);
      const qx = px + tx * step, qy = py + ty * step, qz = pz + tz * step;
      if (i % 3 === 2 || i === n - 1) {
        wood(wx, wy, wz, rb * (1 - 0.75 * ws), qx, qy, qz, rb * (1 - 0.75 * (i + 1) / n), dead ? 0.8 : 0.3, dead ? DEAD : barkK, ws * L, rnd);
        wx = qx; wy = qy; wz = qz; ws = (i + 1) / n;
      }
      const sx = -Math.sin(head), sz = Math.cos(head);
      for (let d = carry; d < step; d += ds) {
        const s = s0 + d / L;
        if (s < inner) continue;
        if (dead) continue; // a dead bough is bare
        const cx = px + tx * d, cy = py + ty * d, cz = pz + tz * d;
        const u = Math.min(1, (s - inner) / (1 - inner));
        const shape = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75) * 0.94 + 0.06), 0.7);
        const bl = (0.07 + 0.36 * Math.pow(L, 0.8) * shape) * range(r, 0.7, 1.15);
        side = -side;
        const hang = range(r, hangLo, hangHi);
        let bx = tx * 0.55 + sx * side * 0.78 + gauss(r) * 0.12, by = ty * 0.55 - hang + gauss(r) * 0.1, bz = tz * 0.55 + sz * side * 0.78 + gauss(r) * 0.12;
        const bn = Math.hypot(bx, by, bz); bx /= bn; by /= bn; bz /= bn;
        const kind = dead ? DRY : NEEDLE;
        for (let v = -dt; v < bl; v += dt * range(r, 0.8, 1.25)) {
          // v < 0: the twig that rides the bough itself
          const w = Math.max(0, v), sag = hang * 0.35 * w * w;
          const x = cx + bx * w, y = cy + by * w - sag, z = cz + bz * w;
          let dx = (v < 0 ? tx : bx * 0.6 + tx * 0.42) + gauss(r) * 0.2, dy = (v < 0 ? ty + 0.35 : by * 0.6 + ty * 0.42 + 0.12 - hang * 0.3) + gauss(r) * 0.2, dz = (v < 0 ? tz : bz * 0.6 + tz * 0.42) + gauss(r) * 0.2;
          const len = range(r, NL[0], NL[1]) / Math.hypot(dx, dy, dz); dx *= len; dy *= len; dz *= len;
          const hx = x - ax(y), hz = z - az(y), hd = Math.hypot(hx, hz) || 1e-3;
          const rf = Math.min(1.15, hd / Math.max(0.25, env(y, a)));
          const under = Math.max(0, cy - y);
          const depth = (1 - Math.min(1, rf)) * 0.85 + under * 1.3 + (w / Math.max(bl, 0.1)) * -0.12;
          const sky = 0.22 + 0.78 * Math.min(1, rf) * (0.62 + 0.38 * (1 - t)) - under * 0.55;
          const ups = 0.62 - Math.min(0.95, under * 4) + 0.3 * (1 - t);
          blade(x, y, z, dx, dy, dz, range(r, NW[0], NW[1]), (hx / hd) * 0.75, ups, (hz / hd) * 0.75, sky, depth, kind, 0.3 + 0.5 * (w / Math.max(bl, 0.1)) + gauss(r) * 0.13, r() * 6.28);
        }
      }
      carry = ((carry - step) % ds + ds) % ds;
      px = qx; py = qy; pz = qz;
    }
  };

  // whorls from the crown's base to the top
  let y = hb + r() * 0.2;
  while (y < top - 0.1) {
    const t = (top - y) / (top - hb);
    const gap = (0.17 + 0.25 * t) * Math.pow(H / 14, 0.4) * range(r, 0.8, 1.25);
    // (a whorl is long or short as a whole: the long ones are the tiers a spire shows)
    const count = Wh.whorl.least + Math.floor(r() * Wh.whorl.more), off = r() * 6.28, tier = range(r, 0.7, 1.14);
    for (let k = 0; k < count; k++) {
      if (r() < Wh.skip) continue;
      const a = off + (k / count) * 6.2832 + gauss(r) * 0.22, yb = y + gauss(r) * gap * 0.22;
      let L = env(yb, a) * range(r, 0.8, 1.1) * tier;
      if (r() < 0.06) L *= 1.3;
      if (L < 0.08) continue;
      bough(Math.min(top - 0.02, Math.max(hb * 0.9, yb)), a, L, t, t > 0.85 && r() < 0.22);
    }
    y += gap;
  }
  // the leader: twigs up the last of the stem
  if (!spike) for (let k = 0; k < 46; k++) {
    const yy = top - r() * r() * 0.9, a = r() * 6.28, out = 0.45 + r() * 0.5, len = range(r, 0.12, 0.2);
    blade(ax(yy), yy, az(yy), Math.cos(a) * out * len, len * 0.8, Math.sin(a) * out * len, 0.03, Math.cos(a) * 0.5, 0.85, Math.sin(a) * 0.5, 1, 0, NEEDLE, 0.7 + gauss(r) * 0.1, r() * 6.28);
  }
  // the dead limbs under the crown: grey, bare, short
  const dead = Math.round(range(r, Wh.deadLimbs.range[0], Wh.deadLimbs.range[1]) * Wh.deadLimbs.k * Math.min(1.4, P.base / 0.15));
  for (let k = 0; k < dead; k++) {
    const yy = range(r, Math.max(0.5, hb * 0.2), hb + 0.6), a = r() * 6.28, L = range(r, 0.3, 1.5), e = range(r, -0.5, 0.15), rnd = r();
    let px = ax(yy), py = yy, pz = az(yy);
    for (let i = 0; i < 2; i++) {
      const ee = e - i * 0.3, hh = a + gauss(r) * 0.25, qx = px + Math.cos(ee) * Math.cos(hh) * L / 2, qy = py + Math.sin(ee) * L / 2, qz = pz + Math.cos(ee) * Math.sin(hh) * L / 2;
      wood(px, py, pz, 0.012 - i * 0.005, qx, qy, qz, 0.007 - i * 0.005, 0.9, DEAD, i * L / 2, rnd);
      px = qx; py = qy; pz = qz;
    }
  }
}

function aspen(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, hb = P.base * H, S = P.species, Bh = S.broad!, barkK = WOOD_OF[S.bark];
  // (an olive's leaves are lances in sprays, coloured as needles; Wyoming's aspen's round leaves, as they were)
  const LK = Bh.lance ? NEEDLE : LEAF;
  const lx = gauss(r) * 0.02, lz = gauss(r) * 0.02, sw = range(r, Bh.sweep[0], Bh.sweep[1]), sp = r() * 6.28, sf = range(r, Bh.waves[0], Bh.waves[1]), ca = r() * 6.28;
  const ax = (y: number) => lx * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * Math.cos(ca) * Math.min(1, y / 2);
  const az = (y: number) => lz * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * Math.sin(ca) * Math.min(1, y / 2);
  const r0 = (H * 0.0105 + 0.02) * (Bh.girth ?? 1), th = H * (Bh.leader ?? 0.93);
  const trunkR = (y: number) => 0.008 + r0 * Math.pow(Math.max(0, 1 - y / H), 0.8) * (y < 0.5 ? 1 + (0.5 - y) * 0.5 : 1);
  const NT = 14;
  for (let i = 0; i < NT; i++) {
    const y0 = (th * i) / NT, y1 = (th * (i + 1)) / NT;
    wood(ax(y0), y0, az(y0), trunkR(y0), ax(y1), y1, az(y1), trunkR(y1), y1 < hb ? 0.95 : 0.6, barkK, y0, 0.61);
  }
  const cy0 = hb + (H - hb) * 0.52, ry = (H - hb) * 0.5 + 0.2;
  const leaves = (x: number, y: number, z: number, ox: number, oy: number, oz: number, count: number) => {
    // a twiglet from (x, y, z) towards (ox, oy, oz) with its leaves
    const L = range(r, 0.22, 0.5);
    if (r() < (Bh.twiglets ?? 0.22)) wood(x, y, z, 0.0035, x + ox * L, y + oy * L, z + oz * L, 0.002, 0.7, barkK, 0, r());
    for (let k = 0; k < count; k++) {
      const u = (k + r()) / count * L;
      const fx = x + ox * u + gauss(r) * 0.07, fy = y + oy * u + gauss(r) * 0.07, fz = z + oz * u + gauss(r) * 0.07;
      const hx = fx - ax(cy0), hy = (fy - cy0) * (R / ry), hz = fz - az(cy0), hd = Math.hypot(hx, hy, hz) || 1e-3;
      const rho = Math.min(1, hd / R);
      let dx = ox * 0.35 + gauss(r) * 0.55 + (hx / hd) * 0.3, dy = -0.45 + gauss(r) * 0.5, dz = oz * 0.35 + gauss(r) * 0.55 + (hz / hd) * 0.3;
      const len = range(r, S.leaf.length[0], S.leaf.length[1]) / Math.hypot(dx, dy, dz); dx *= len; dy *= len; dz *= len;
      const upness = hy / hd;
      const depth = (1 - rho) * 0.75 + Math.max(0, -upness) * 0.25 * rho;
      const sky = 0.3 + 0.7 * rho * (0.6 + 0.4 * upness);
      blade(fx, fy, fz, dx, dy, dz, range(r, S.leaf.width[0], S.leaf.width[1]), hx / hd + ox * 0.5, hy / hd + oy * 0.5 + 0.25, hz / hd + oz * 0.5, sky, depth, LK, 0.5 + gauss(r) * 0.2, r() * 6.28);
    }
  };
  const limbs = Math.round(Bh.limbs.base + H * Bh.limbs.perMetre);
  let a = r() * 6.28;
  for (let i = 0; i < limbs; i++) {
    const f = (i + r() * 0.7) / limbs, y = hb + (th - hb) * f;
    a += 2.4 + gauss(r) * 0.4;
    const L = R * (1.05 - 0.58 * Math.pow(f, 1.5)) * range(r, 0.72, 1.18) * (f < 0.12 ? 0.7 : 1);
    const e0 = 0.22 + 0.66 * f + gauss(r) * 0.12, rnd = r(), rl = Math.max(0.012, trunkR(y) * 0.42);
    let px = ax(y), py = y, pz = az(y), head = a;
    const n = 4, step = L / n, subs = 3 + Math.floor(L * 3.2);
    let nextSub = 0.32;
    for (let k = 0; k < n; k++) {
      const e = e0 + 0.32 * (k / n) + gauss(r) * 0.08;
      head += gauss(r) * 0.16;
      const tx = Math.cos(e) * Math.cos(head), ty = Math.sin(e), tz = Math.cos(e) * Math.sin(head);
      const qx = px + tx * step, qy = py + ty * step, qz = pz + tz * step;
      wood(px, py, pz, rl * (1 - 0.72 * k / n), qx, qy, qz, rl * (1 - 0.72 * (k + 1) / n), 0.6, barkK, k * step, rnd);
      for (let s = (k / n); s < (k + 1) / n; s += 0.68 / subs) {
        if (s < nextSub) continue;
        nextSub = s + (0.68 / subs) * range(r, 0.6, 1.3);
        const d = (s - k / n) * L, cx = px + tx * d, cy = py + ty * d, cz = pz + tz * d;
        // a side branch: off the limb at 40 to 75 degrees, rising a little, two pieces
        const turn = (r() < 0.5 ? 1 : -1) * range(r, 0.7, 1.3), he = head + turn, ee = e * 0.5 + range(r, -0.15, 0.5);
        const sl = L * range(r, 0.38, 0.62) * (1 - 0.3 * s);
        let bx = cx, by = cy, bz = cz;
        const srnd = r();
        for (let j = 0; j < 2; j++) {
          const e2 = ee + j * 0.25, h2 = he + gauss(r) * 0.2, ux = Math.cos(e2) * Math.cos(h2), uy = Math.sin(e2), uz = Math.cos(e2) * Math.sin(h2);
          const ex = bx + ux * sl / 2, ey = by + uy * sl / 2, ez = bz + uz * sl / 2;
          wood(bx, by, bz, 0.012 - j * 0.005, ex, ey, ez, 0.007 - j * 0.003, 0.65, barkK, j * sl / 2, srnd);
          for (let w = j === 0 ? sl * 0.2 : 0; w < sl / 2; w += 0.06) {
            const o1 = r() * 6.28, o2 = range(r, -0.7, 0.5);
            leaves(bx + ux * w, by + uy * w, bz + uz * w, Math.cos(o2) * Math.cos(o1) * 0.75 + ux * 0.4, Math.sin(o2), Math.cos(o2) * Math.sin(o1) * 0.75 + uz * 0.4, Bh.bunch.least + Math.floor(r() * Bh.bunch.more));
          }
          bx = ex; by = ey; bz = ez;
        }
      }
      if (k >= 2) for (let w = 0; w < step; w += 0.1) {
        const o1 = r() * 6.28, o2 = range(r, -0.6, 0.6);
        leaves(px + tx * w, py + ty * w, pz + tz * w, Math.cos(o2) * Math.cos(o1), Math.sin(o2), Math.cos(o2) * Math.sin(o1), Bh.bunch.least - 1 + Math.floor(r() * Bh.bunch.more));
      }
      px = qx; py = qy; pz = qz;
    }
  }
}


/**
 * A narrowleaf cottonwood as the grove on the flat has them (his 006 and 023): a dark furrowed stem, often leaning,
 * often forked low into two or three; sinuous leaders rising from the fork; laterals off them that curve up at
 * their ends; the foliage in clumps at the ends of the twigs with sky between the clumps; bare grey dead tips
 * standing out of the crown, and on some trees a whole dead leader or a dead top. Every spray of leaves is one
 * blade (a card cut from the leaf atlas). The crown's shade is reckoned afterwards from the foliage itself (occlude).
 */
function cottonwood(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, habit = P.habit;
  const hf = Math.max(1.2, P.base * H); // the fork
  const seed = P.seed;
  // the crown's envelope: its radius at a height (irregular round its axis), the axis itself leaning with the stem
  const leanA = r() * 6.2832, lean = (r() < 0.4 ? range(r, 0.12, 0.3) : range(r, 0.02, 0.12)) * (habit === 1 ? 0.5 : 1);
  const lx = Math.cos(leanA) * lean, lz = Math.sin(leanA) * lean;
  const env = (y: number, ang: number) => {
    const t = (y - hf * 0.85) / (H - hf * 0.85);
    if (t <= 0 || t >= 1.02) return 0.3;
    const sh = Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(Math.max(t, 0), 0.8))), 0.7);
    return Math.max(0.3, R * sh * (0.62 + 0.76 * valueNoise(ang * 1.1 + 5, y * 0.3, seed)));
  };
  const cx = (y: number) => lx * Math.min(y, hf) + lx * 0.4 * Math.max(0, y - hf), cz = (y: number) => lz * Math.min(y, hf) + lz * 0.4 * Math.max(0, y - hf);
  // where foliage is: clumps of a metre or so with gaps between (two octaves of noise over the crown)
  const clump = (x: number, y: number, z: number) => 0.6 * valueNoise(x * 0.75 + y * 0.31, z * 0.75 - y * 0.27, seed + 11) + 0.4 * valueNoise(x * 1.6 - z * 0.4 + 9, y * 1.5 + z * 0.3, seed + 12);
  const r0 = (0.06 + 0.0085 * H) * (habit === 1 ? 0.8 : 1);
  const fy = hf + (H - hf) * 0.55;

  const spray = (x: number, y: number, z: number, tx: number, ty: number, tz: number, scale: number) => {
    const ox0 = x - cx(y), oz0 = z - cz(y), oh = Math.hypot(ox0, oz0) || 1e-3, ox = ox0 / oh, oz = oz0 / oh;
    let dx = tx * 0.55 + ox * 0.4 + gauss(r) * 0.32, dy = ty * 0.45 + 0.05 + gauss(r) * 0.32, dz = tz * 0.55 + oz * 0.4 + gauss(r) * 0.32;
    const len = range(r, 0.22, 0.32) * scale / (Math.hypot(dx, dy, dz) || 1);
    dx *= len; dy *= len; dz *= len;
    // the card faces the light it grew to: up and out, scattered
    const nx = ox * 0.55 + gauss(r) * 0.45, ny = 0.75 + gauss(r) * 0.35, nz = oz * 0.55 + gauss(r) * 0.45;
    const up = (y - fy) / Math.max(1, H - fy);
    blade(x, y, z, dx, dy, dz, len * range(r, 0.36, 0.44) * Math.hypot(dx, dy, dz) / len, ox * 0.8, 0.45 + up * 0.4, oz * 0.8, 0.5, 0.5, SPRAY, 0.5 + gauss(r) * 0.2, rollFor(dx, dy, dz, nx, ny, nz));
  };

  // a limb: n pieces from (x, y, z) along (dx, dy, dz), its radius falling from ra to rb; level 0 stem, 1 leader, 2 lateral, 3 twig
  const limb = (x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, ra: number, rb: number, level: number, dead: boolean, rep: number): void => {
    const seg = [0.6, 0.55, 0.45, 0.5][level];
    const n = Math.max(2, Math.ceil(L / seg)), step = L / n;
    const gnarl = [0.06, 0.13, 0.2, 0.3][level], rise = [0.02, 0.05, 0.07, 0.04][level];
    const rnd = r();
    let nextChild = level === 1 ? range(r, 0.03, 0.12) : level === 2 ? range(r, 0.12, 0.25) : 2;
    // (metres between children, as a share of the limb)
    const childGap = (level === 1 ? range(r, 0.4, 0.62) : 0.12) / L;
    let phase = r() * 6.28;
    for (let i = 0; i < n; i++) {
      // (no wood left for the limb: nothing more of it, so no spray hangs in the air)
      if (nw >= MAX_WOOD - 8) return;
      const s0 = i / n, s1 = (i + 1) / n;
      // wander, rise, and come back in towards the envelope
      dx += gauss(r) * gnarl; dz += gauss(r) * gnarl; dy += gauss(r) * gnarl * 0.6 + rise;
      const out = Math.hypot(x - cx(y), z - cz(y)), lim = env(y, Math.atan2(z - cz(y), x - cx(y)));
      if (level >= 1 && out > lim) { dx -= (x - cx(y)) / out * 0.25; dz -= (z - cz(y)) / out * 0.25; }
      if (level >= 1 && y > H * 0.97) dy -= 0.25;
      const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      const qx = x + dx * step, qy = y + dy * step, qz = z + dz * step;
      const ra_ = ra + (rb - ra) * s0, rb_ = ra + (rb - ra) * s1;
      wood(x, y, z, ra_, qx, qy, qz, rb_, 0.6, dead ? DEAD : ROUGH, (level * 7 + 1) * 3 + i * step, rnd, level <= 2 ? rep : 1);
      // the children along this piece
      for (let s = Math.max(s0, nextChild); s < s1 && nextChild < 1.5; s = nextChild) {
        const f = (s - s0) / (s1 - s0), px = x + (qx - x) * f, py = y + (qy - y) * f, pz = z + (qz - z) * f;
        nextChild = s + childGap * range(r, 0.6, 1.4) * (level === 2 ? 0.8 : 1);
        phase += 2.4 + gauss(r) * 0.5;
        const rr = ra + (rb - ra) * s;
        if (level === 1) {
          // a lateral: off the leader at 40 to 70 degrees, its reach the envelope's
          const tilt = range(r, 0.7, 1.2), ux = -dz, uz = dx, uh = Math.hypot(ux, uz) || 1;
          let cxd = dx * Math.cos(tilt) + (Math.cos(phase) * ux / uh) * Math.sin(tilt), cyd = dy * Math.cos(tilt) + Math.sin(phase) * 0.35 * Math.sin(tilt), czd = dz * Math.cos(tilt) + (Math.cos(phase) * uz / uh) * Math.sin(tilt);
          cxd += Math.cos(phase) * 0.5; czd += Math.sin(phase) * 0.5;
          const reach = env(py, Math.atan2(czd, cxd)) * range(r, 0.55, 1.05) * (1 - 0.5 * Math.max(0, (py - fy) / (H - fy)));
          const Lc = Math.max(0.5, Math.min(reach + 0.4, R * 1.25));
          const deadC = dead || r() < 0.1;
          limb(px, py, pz, cxd, cyd, czd, Lc, Math.min(rr * 0.6, 0.012 + 0.016 * Lc), 0.006, 2, deadC, turns(Math.min(rr * 0.6, 0.012 + 0.016 * Lc)));
        } else if (level === 2) {
          // a twig, and its sprays (none on a dead limb)
          const tw = range(r, 0.5, 1.0), sx = Math.cos(phase), sz = Math.sin(phase);
          let tx = dx * Math.cos(tw) + sx * Math.sin(tw), ty = dy * Math.cos(tw) + 0.25 + gauss(r) * 0.2, tz = dz * Math.cos(tw) + sz * Math.sin(tw);
          const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
          const Lt = range(r, 0.3, 0.95) * (0.6 + 0.4 * (1 - s));
          limb(px, py, pz, tx, ty, tz, Lt, 0.006, 0.003, 3, dead, 1);
          if (!dead && clump(px, py, pz) > 0.38) for (let k = 0; k < 3; k++) spray(px, py, pz, dx, dy, dz, 1);
        }
      }
      if (level === 3 && !dead) {
        // sprays along the outer three quarters of a twig and a bunch at its end, where the crown's clumps are
        for (let d = r() * 0.02; d < step; d += range(r, 0.018, 0.03)) {
          const s = s0 + d / L;
          if (s < 0.2) continue;
          const px = x + dx * d, py = y + dy * d, pz = z + dz * d;
          if (clump(px, py, pz) < 0.42) continue;
          spray(px, py, pz, dx, dy, dz, 1);
        }
        if (i === n - 1 && clump(qx, qy, qz) > 0.36) for (let k = 0; k < 7; k++) spray(qx, qy, qz, dx, dy, dz, 0.9);
      }
      x = qx; y = qy; z = qz;
    }
    // a bare dead tip out of the crown (three in ten laterals), with a dead twiglet or two
    if (level === 2 && (dead || r() < 0.3)) {
      let tx = dx + gauss(r) * 0.3, ty = dy + 0.4, tz = dz + gauss(r) * 0.3;
      const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      const Ld = range(r, 0.4, 1.4);
      wood(x, y, z, rb * 1.1, x + tx * Ld * 0.5, y + ty * Ld * 0.5, z + tz * Ld * 0.5, rb * 0.8, 0.9, DEAD, 0, rnd);
      wood(x + tx * Ld * 0.5, y + ty * Ld * 0.5, z + tz * Ld * 0.5, rb * 0.8, x + (tx + gauss(r) * 0.3) * Ld, y + ty * Ld, z + (tz + gauss(r) * 0.3) * Ld, 0.002, 0.9, DEAD, 0, rnd);
      if (r() < 0.6) wood(x + tx * Ld * 0.3, y + ty * Ld * 0.3, z + tz * Ld * 0.3, rb * 0.7, x + tx * Ld * 0.3 + gauss(r) * 0.4, y + ty * Ld * 0.3 + range(r, 0.1, 0.5), z + tz * Ld * 0.3 + gauss(r) * 0.4, 0.002, 0.9, DEAD, 0, rnd);
    }
  };

  // the stems: one, leaning and swept, or two or three from low down (habit 1)
  const stems = habit === 1 ? 2 + (r() < 0.35 ? 1 : 0) : 1;
  for (let k = 0; k < stems; k++) {
    const a = leanA + (k / stems) * 6.2832 + gauss(r) * 0.4, spread = stems > 1 ? range(r, 0.12, 0.32) : 0;
    const dx = lx + Math.cos(a) * spread, dz = lz + Math.sin(a) * spread;
    const rs = r0 / Math.sqrt(stems) * range(r, 0.85, 1.15);
    const fork = (hf * (stems > 1 ? range(r, 0.75, 1.05) : 1)) / Math.max(0.6, Math.hypot(1, dx, dz) ** -1);
    // the stem to the fork (a bulging butt at the foot)
    let x = Math.cos(a) * rs * 0.6 * (stems > 1 ? 1 : 0), y = 0, z = Math.sin(a) * rs * 0.6 * (stems > 1 ? 1 : 0);
    const n = Math.max(3, Math.ceil(fork / 0.55)), rnd = r();
    let ddx = dx, ddz = dz, ddy = 1;
    const rep = turns(rs);
    for (let i = 0; i < n; i++) {
      ddx += gauss(r) * 0.035; ddz += gauss(r) * 0.035;
      const l = Math.hypot(ddx, ddy, ddz), step = fork / n;
      const qx = x + (ddx / l) * step, qy = y + (ddy / l) * step, qz = z + (ddz / l) * step;
      const butt = (t: number) => 1 + 0.45 * Math.exp(-t * 4);
      wood(x, y, z, rs * butt(y) * (1 - 0.18 * (i / n)), qx, qy, qz, rs * butt(qy) * (1 - 0.18 * ((i + 1) / n)), 0.85, habit === 2 && k === 0 && r() < 0.05 ? DEAD : ROUGH, y, rnd, rep);
      x = qx; y = qy; z = qz;
    }
    // the leaders from the fork
    const leaders = stems > 1 ? 2 : 2 + Math.floor(r() * 2.2);
    const deadLeader = habit === 2 ? Math.floor(r() * leaders) : -1;
    for (let j = 0; j < leaders; j++) {
      const b = a + (j / leaders) * 6.2832 + gauss(r) * 0.5, op = range(r, 0.22, 0.5);
      const lx2 = ddx / Math.hypot(ddx, ddy, ddz) + Math.cos(b) * op, lz2 = ddz / Math.hypot(ddx, ddy, ddz) + Math.sin(b) * op;
      const top = H * (j === 0 ? range(r, 0.92, 1) : range(r, 0.72, 0.95)) - y;
      const rl = rs * 0.82 / Math.sqrt(leaders * 0.8);
      const dl = j === deadLeader;
      limb(x, y, z, lx2, 1, lz2, Math.max(1, top * 1.06), rl, 0.012, 1, dl, turns(rl));
    }
    // a dead top over the crown on some (a spike with a few limbs)
    if (k === 0 && (habit === 2 || r() < 0.25)) {
      let px = cx(H * 0.85), py = H * 0.82, pz = cz(H * 0.85);
      for (let i = 0; i < 3; i++) {
        const qx = px + gauss(r) * 0.25, qy = py + H * 0.07, qz = pz + gauss(r) * 0.25;
        wood(px, py, pz, 0.05 - i * 0.014, qx, qy, qz, 0.036 - i * 0.012, 1, DEAD, i, 0.3);
        if (r() < 0.7) { const a2 = r() * 6.28, L2 = range(r, 0.6, 1.8); wood(qx, qy, qz, 0.018, qx + Math.cos(a2) * L2, qy + L2 * 0.7, qz + Math.sin(a2) * L2, 0.003, 1, DEAD, 0, 0.3); }
        px = qx; py = qy; pz = qz;
      }
    }
  }
}

/** Two unit vectors square to the unit vector (dx, dy, dz) and to each other. */
function across(dx: number, dy: number, dz: number): [number, number, number, number, number, number] {
  const ref = Math.abs(dy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let ax = ref[1] * dz - ref[2] * dy, ay = ref[2] * dx - ref[0] * dz, az = ref[0] * dy - ref[1] * dx;
  const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  return [ax, ay, az, dy * az - dz * ay, dz * ax - dx * az, dx * ay - dy * ax];
}

/**
 * One leaf card of a garden form: from (px, py, pz) along the unit (cx, cy, cz) for len metres, `half` across its
 * wide end, facing as near (nx, ny, nz) as a card along it can (sky and depth are occlude's).
 */
function leafCard(px: number, py: number, pz: number, cx: number, cy: number, cz: number, len: number, half: number, nx: number, ny: number, nz: number, kind: number, value: number) {
  blade(px, py, pz, cx * len, cy * len, cz * len, half, nx, ny, nz, 0.5, 0.5, kind, value, rollFor(cx, cy, cz, nx, ny, nz));
}

/**
 * A young tree of many thin stems from one root (broad.form 'sapling': Holy Cities' olive saplings on the steps'
 * grass, his DSC_6834: about a metre high, upright and spiky, the leaves held up along the upper stems). Ten to
 * sixteen stems leave the root fanned a little and wander up in five pieces, a few with short side shoots; the
 * leaves come in pairs along the upper three quarters of stem and shoot, pointing up and out, each pair a card of
 * the species' leaf (a spray of lances for an olive). The shade is reckoned afterwards from the leaves (occlude).
 */
function sapling(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, S = P.species, barkK = WOOD_OF[S.bark], LK = S.broad!.lance ? NEEDLE : LEAF;
  const LF = S.leaf;
  const leavesAlong = (x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, from: number) => {
    const [ax, ay, az, bx, by, bz] = across(dx, dy, dz);
    let ph = r() * 6.2832;
    for (let d = L * from + r() * H * 0.02; d < L; d += H * range(r, 0.028, 0.045)) {
      const px = x + dx * d, py = y + dy * d, pz = z + dz * d, s = d / L;
      ph += 1.5708 + gauss(r) * 0.25;
      for (let side = 0; side < 2; side++) {
        const a = ph + side * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
        const ox = ax * ca + bx * sa, oy = ay * ca + by * sa, oz = az * ca + bz * sa;
        // out from the stem at 25 to 55 degrees, a little more near the tip; held up
        const al = range(r, 0.45, 0.95) * (1.1 - 0.3 * s);
        let cx = dx * Math.cos(al) + ox * Math.sin(al), cy = dy * Math.cos(al) + oy * Math.sin(al) + 0.15, cz = dz * Math.cos(al) + oz * Math.sin(al);
        const cl = Math.hypot(cx, cy, cz); cx /= cl; cy /= cl; cz /= cl;
        const len = range(r, LF.length[0], LF.length[1]) * (0.75 + 0.35 * s);
        leafCard(px, py, pz, cx, cy, cz, len, range(r, LF.width[0], LF.width[1]), ox * 0.6, 0.8, oz * 0.6, LK, 0.45 + 0.25 * s + gauss(r) * 0.12);
      }
    }
  };
  const stems = 15 + Math.floor(r() * 8);
  for (let k = 0; k < stems; k++) {
    const a = r() * 6.2832, f = Math.sqrt(r()) * R * 0.12;
    let x = Math.cos(a) * f, y = 0, z = Math.sin(a) * f;
    const tilt = range(r, 0.04, 0.36) * (0.6 + 0.6 * f / (R * 0.12 + 1e-3)), az = a + gauss(r) * 0.4;
    let dx = Math.sin(tilt) * Math.cos(az), dy = Math.cos(tilt), dz = Math.sin(tilt) * Math.sin(az);
    const L = (H * range(r, 0.5, 1)) / Math.max(0.75, dy), n = 5, step = L / n, rs = H * range(r, 0.006, 0.012), rnd = r();
    for (let i = 0; i < n; i++) {
      dx += gauss(r) * 0.06; dz += gauss(r) * 0.06; dy += 0.01;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const qx = x + dx * step, qy = y + dy * step, qz = z + dz * step;
      wood(x, y, z, rs * (1 - 0.65 * i / n), qx, qy, qz, rs * (1 - 0.65 * (i + 1) / n), 0.7, barkK, i * step, rnd, 1);
      leavesAlong(x, y, z, dx, dy, dz, step, i === 0 ? 1.01 : i === 1 ? 0.5 : 0);
      // a short side shoot, rising, from half the pieces above the first
      if (i > 0 && r() < 0.5) {
        const [ax, ay, az2, bx, by, bz] = across(dx, dy, dz), b = r() * 6.2832, al = range(r, 0.55, 0.95);
        let sx = dx * Math.cos(al) + (ax * Math.cos(b) + bx * Math.sin(b)) * Math.sin(al), sy = dy * Math.cos(al) + (ay * Math.cos(b) + by * Math.sin(b)) * Math.sin(al), sz = dz * Math.cos(al) + (az2 * Math.cos(b) + bz * Math.sin(b)) * Math.sin(al);
        const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
        const Ls = H * range(r, 0.1, 0.28), t = r() * step;
        const ox = x + dx * t, oy = y + dy * t, oz = z + dz * t;
        wood(ox, oy, oz, rs * 0.4, ox + sx * Ls, oy + sy * Ls, oz + sz * Ls, rs * 0.18, 0.7, barkK, 0, r(), 1);
        leavesAlong(ox, oy, oz, sx, sy, sz, Ls, 0.2);
      }
      x = qx; y = qy; z = qz;
    }
  }
}

/**
 * A ball clipped to a sphere on a short stem (broad.form 'clipped': the box in terracotta pots by the altar and the
 * ambo, his -001). The ball's radius is the tree's reach (at most half its height), its centre that far under the
 * top; a little wider than tall and lumpy as shears leave it. The leaves are a shell facing out: cards of the
 * species' small leaf scattered over the sphere, each from just under the surface to it, laid along the surface
 * and tipped out a little, about three deep, so the ball reads clipped and dense from a metre and as a ball from
 * a hundred. A stem and a frame of branches inside, seen where the shell is thin. Shade by occlude.
 */
function clipped(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, S = P.species, barkK = WOOD_OF[S.bark], LK = S.broad!.lance ? NEEDLE : LEAF, LF = S.leaf;
  const R = Math.min(P.reach, H * 0.5), cy = H - R, sx = 1 + r() * 0.05, sy = 1 - r() * 0.05, seed = P.seed;
  wood(0, 0, 0, R * 0.07, 0, cy, 0, R * 0.055, 0.5, barkK, 0, r(), 1);
  for (let k = 0; k < 9; k++) {
    const th = r() * 6.2832, e = range(r, -0.4, 1.1), L = R * range(r, 0.55, 0.8);
    wood(0, cy - R * 0.35, 0, R * 0.035, Math.cos(e) * Math.cos(th) * L, cy - R * 0.35 + Math.sin(e) * L + R * 0.3, Math.cos(e) * Math.sin(th) * L, R * 0.012, 0.4, barkK, 0, r(), 1);
  }
  const lm = (LF.length[0] + LF.length[1]) / 2, wm = (LF.width[0] + LF.width[1]) / 2;
  // (about six deep: a ball must stay whole where an island draws its cards narrower, uniforms.leafArea)
  const n = Math.min(36000, Math.round((4 * Math.PI * R * R * sx * sy * 6) / (lm * wm)));
  for (let k = 0; k < n; k++) {
    let ux = gauss(r), uy = gauss(r), uz = gauss(r);
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    // the shears' lumps (a few centimetres over the ball) and how deep the card sits in the shell
    const lump = 1 + 0.035 * (valueNoise(ux * 2.3 + uz * 0.7 + 3, uy * 2.3 - uz * 0.5, seed) - 0.5) * 2, len = range(r, LF.length[0], LF.length[1]);
    const rho = R * lump - len * range(r, 0.1, 0.9) * 0.6;
    const [ax, ay, az, bx, by, bz] = across(ux, uy, uz), t = r() * 6.2832, ct = Math.cos(t), st = Math.sin(t);
    let cx = (ax * ct + bx * st) * 0.8 + ux * 0.5, cyy = (ay * ct + by * st) * 0.8 + uy * 0.5, cz = (az * ct + bz * st) * 0.8 + uz * 0.5;
    const cl = Math.hypot(cx, cyy, cz); cx /= cl; cyy /= cl; cz /= cl;
    const px = ux * rho * sx - cx * len * 0.5, py = cy + uy * rho * sy - cyy * len * 0.5, pz = uz * rho * sx - cz * len * 0.5;
    leafCard(px, py, pz, cx, cyy, cz, len, range(r, LF.width[0], LF.width[1]), ux, uy + 0.15, uz, LK, 0.5 + gauss(r) * 0.18);
  }
}

/**
 * Cut branches thrown on a pile (broad.form 'heap': the olive branches heaped behind the barriers near the obelisk for
 * Palm Sunday, his -010: a leafy mound about a metre high and two and a half long). The pile's half-length is the
 * reach, its height the tree's; its surface a dome over the ellipse, height (1 - rho^2)^0.7 of the top. Forty-odd
 * branches of 0.5 to 1.2 m lie on and in it, each started at a point of the dome (or a little inside it) and laid
 * down its slope and across it, so they criss-cross over the whole mound and none lies alone on the paving; each in
 * three gnarled pieces that follow the dome down, with side twigs, the leaves still on twig and branch end (the
 * species' leaf: a spray of lances for an olive) facing every way but mostly up. Shade by occlude.
 */
function heap(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, S = P.species, barkK = WOOD_OF[S.bark], LK = S.broad!.lance ? NEEDLE : LEAF, LF = S.leaf;
  const ex = R, ez = R * 0.55;
  /** the dome's height over (x, z) */
  const dome = (x: number, z: number) => H * Math.pow(Math.max(0, 1 - (x / ex) ** 2 - (z / ez) ** 2), 0.7);
  const leaves = (x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, from: number) => {
    const [ax, ay, az, bx, by, bz] = across(dx, dy, dz);
    for (let d = L * from; d < L; d += range(r, 0.012, 0.022)) {
      const px = x + dx * d, py = y + dy * d, pz = z + dz * d, a = r() * 6.2832, ca = Math.cos(a), sa = Math.sin(a);
      const ox = ax * ca + bx * sa, oy = ay * ca + by * sa, oz = az * ca + bz * sa, al = range(r, 0.5, 1.1);
      let cx = dx * Math.cos(al) + ox * Math.sin(al), cy = dy * Math.cos(al) + oy * Math.sin(al) + 0.25, cz = dz * Math.cos(al) + oz * Math.sin(al);
      const cl = Math.hypot(cx, cy, cz); cx /= cl; cy /= cl; cz /= cl;
      leafCard(px, py, pz, cx, cy, cz, range(r, LF.length[0], LF.length[1]), range(r, LF.width[0], LF.width[1]), ox * 0.5 + px * 0.3, 0.9, oz * 0.5 + pz * 0.3, LK, 0.5 + gauss(r) * 0.15);
    }
  };
  const n = 52 + Math.floor(r() * 14);
  for (let k = 0; k < n; k++) {
    // a start on the dome or anywhere inside it (the pile is branches through and through, not a shell)
    const u = Math.sqrt(r()) * 0.85, th = r() * 6.2832;
    let x = Math.cos(th) * u * ex, z = Math.sin(th) * u * ez;
    const deep = k % 3 === 0 ? range(r, 0.1, 0.55) : range(r, 0.65, 1);
    let y = Math.max(0.03, dome(x, z) * deep);
    // down the slope (outward) and across it, in every direction round the pile
    const out = th + gauss(r) * 0.9;
    let dx = Math.cos(out), dz = Math.sin(out) * 0.7, dy = 0;
    const L = range(r, 0.5, 1.2) * Math.max(0.6, R / 1.3), rb = range(r, 0.01, 0.022), rnd = r(), step = L / 3;
    for (let i = 0; i < 3; i++) {
      dx += gauss(r) * 0.15; dz += gauss(r) * 0.15;
      const hl = Math.hypot(dx, dz) || 1; dx /= hl; dz /= hl;
      // the piece's end on (or just under) the dome, never under the paving
      let qx = x + dx * step, qz = z + dz * step;
      const rho = (qx / ex) ** 2 + (qz / ez) ** 2;
      if (rho > 1.15) { const kk = Math.sqrt(1.15 / rho); qx *= kk; qz *= kk; }
      const qy = Math.max(0.025, dome(qx, qz) * Math.min(1.02, deep + range(r, -0.1, 0.15)));
      dy = qy - y;
      const sl = Math.hypot(qx - x, qy - y, qz - z) || 1e-3, ux = (qx - x) / sl, uy = (qy - y) / sl, uz = (qz - z) / sl;
      wood(x, y, z, rb * (1 - 0.6 * i / 3), qx, qy, qz, rb * (1 - 0.6 * (i + 1) / 3), 0.6, barkK, i * step, rnd, 1);
      // side twigs, alternating, rising off the branch
      for (let d = range(r, 0.02, 0.06); d < sl; d += range(r, 0.045, 0.085)) {
        const ox = x + ux * d, oy = y + uy * d, oz = z + uz * d;
        const [ax, ay, az, bx, by, bz] = across(ux, uy, uz), b = r() * 6.2832, al = range(r, 0.6, 1.1);
        let tx = ux * Math.cos(al) + (ax * Math.cos(b) + bx * Math.sin(b)) * Math.sin(al), ty = uy * Math.cos(al) + (ay * Math.cos(b) + by * Math.sin(b)) * Math.sin(al) + 0.35, tz = uz * Math.cos(al) + (az * Math.cos(b) + bz * Math.sin(b)) * Math.sin(al);
        const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
        const Lt = range(r, 0.12, 0.35);
        wood(ox, oy, oz, rb * 0.35, ox + tx * Lt, oy + ty * Lt, oz + tz * Lt, 0.003, 0.65, barkK, 0, r(), 1);
        leaves(ox, oy, oz, tx, ty, tz, Lt, 0.15);
      }
      if (i >= 1) leaves(x, y, z, ux, uy, uz, sl, 0.2);
      x = qx; y = qy; z = qz;
    }
  }
}

/** A willow clump on the creek's margin: ten to twenty stems from one root, a vase that arches out, narrow leaves in sprays along the upper stems. */
function willow(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach;
  const stems = 10 + Math.floor(r() * 12);
  for (let k = 0; k < stems; k++) {
    const a = r() * 6.2832, f = Math.sqrt(r()) * R * 0.22;
    let x = Math.cos(a) * f, y = 0, z = Math.sin(a) * f;
    const tilt = range(r, 0.08, 0.5) * (0.5 + f / (R * 0.22 + 1e-3)), az = a + gauss(r) * 0.4;
    let dx = Math.sin(tilt) * Math.cos(az), dy = Math.cos(tilt), dz = Math.sin(tilt) * Math.sin(az);
    const L = (H * range(r, 0.55, 1.05)) / Math.max(0.65, dy), n = 7, step = L / n, rs = range(r, 0.006, 0.013), rnd = r();
    for (let i = 0; i < n; i++) {
      dx += Math.cos(az) * 0.05 + gauss(r) * 0.05; dz += Math.sin(az) * 0.05 + gauss(r) * 0.05; dy -= 0.025;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const qx = x + dx * step, qy = y + dy * step, qz = z + dz * step;
      wood(x, y, z, rs * (1 - 0.7 * i / n), qx, qy, qz, rs * (1 - 0.7 * (i + 1) / n), 0.7, STEM, i * step, rnd, 1);
      for (let d = r() * 0.02, side = 0; d < step; d += range(r, 0.006, 0.012), side++) {
        const s = (i * step + d) / L;
        if (s < 0.15) continue;
        const px = x + dx * d, py = y + dy * d, pz = z + dz * d, oh = Math.hypot(px, pz) || 1e-3, ox = px / oh, oz = pz / oh;
        let ex = dx * 0.5 + ox * 0.45 + gauss(r) * 0.4, ey = dy * 0.4 + gauss(r) * 0.35, ez = dz * 0.5 + oz * 0.45 + gauss(r) * 0.4;
        const len = range(r, 0.2, 0.3) / (Math.hypot(ex, ey, ez) || 1); ex *= len; ey *= len; ez *= len;
        const nx = ox * 0.5 + gauss(r) * 0.5, ny = 0.6 + gauss(r) * 0.4, nz = oz * 0.5 + gauss(r) * 0.5;
        blade(px, py, pz, ex, ey, ez, Math.hypot(ex, ey, ez) * 0.4, ox * 0.8, 0.5, oz * 0.8, 0.5, 0.5, SPRAY_W, 0.5 + gauss(r) * 0.2, rollFor(ex, ey, ez, nx, ny, nz));
      }
      x = qx; y = qy; z = qz;
    }
  }
}

/**
 * An open-grown pine (grower 'open', species.ts OpenHabit; the Aleppo pine of the cape, his 007 and 009). The crown
 * is laid out first: separate tufts, wider than tall, thrown into a flat-topped dome over the lean with a clear gap
 * between any two (the sky between them), the outer ones hanging lower. Then the wood is grown back to them: the
 * tufts split by bearing into two or three groups at every fork, so each limb runs from a fork towards its group's
 * middle, sweeping out level first and rising at its end, thick by the pipe rule (sqrt of the tufts it carries).
 * The trunk leans along +x by the tree's lean (top offset over height) and wanders; the scrub forks at the foot.
 * A tuft is a hub with branchlets and shoots out to its upper surface; each live shoot carries a needle brush on its
 * last 15-25 cm (cards round the shoot, each a fan of needles from a point on it, materials.ts cuts the fan), some a
 * cluster of male cones at the brush's foot or an old cone angled back; a share of the shoots are dead, bare and
 * silver, and dead twiglets stand on the thin limbs inside the crown. The crown's shade is reckoned afterwards from
 * the needles themselves (occlude).
 */
function open(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, S = P.species, O = S.open!, barkK = WOOD_OF[S.bark];
  const hb = Math.max(0.25, P.base * H), leanTop = P.lean * H, flat = O.tuft.flat, tipR = O.limbs.tip;
  const LF = S.leaf, brush = LF.brush ?? { across: [0.15, 0.25], along: [0.15, 0.25] }, cards = LF.perTwig ?? [5, 7];
  type V = [number, number, number];

  // ---- the tufts: darts in the crown, kept where they clear every other tuft by `gap` of their radii
  const rm = (O.tuft.radius[0] + O.tuft.radius[1]) / 2, want = Math.max(1, Math.round((O.tuft.cover * R * R) / (rm * rm)));
  const cx = leanTop * 0.92, depth = H - hb;
  const tufts: { x: number; y: number; z: number; r: number }[] = [];
  for (let k = 0; k < want * 40 && tufts.length < want; k++) {
    const rt = range(r, O.tuft.radius[0], O.tuft.radius[1]), u = Math.sqrt(r()), th = r() * 6.2832, rho = u * Math.max(0.15, R - rt * 0.7);
    const top = H - rt * flat - O.dome * u * u * depth * 0.5, low = Math.max(hb + rt * flat * 0.6, H - depth * (0.3 + 0.6 * u));
    const y = top - Math.max(0, top - low) * Math.pow(r(), 1.6), x = cx + Math.cos(th) * rho, z = Math.sin(th) * rho;
    let clear = true;
    for (const t of tufts) {
      const dx = x - t.x, dy = (y - t.y) / flat, dz = z - t.z, need = (rt + t.r) * (1 + O.tuft.gap);
      if (dx * dx + dy * dy + dz * dz < need * need) { clear = false; break; }
    }
    if (clear) tufts.push({ x, y, z, r: rt });
  }
  const hubOf = (k: number): V => [tufts[k].x, tufts[k].y - tufts[k].r * flat * 0.55, tufts[k].z];
  /** the indices split into n runs of bearing about (x, z), as even as they come */
  const byBearing = (list: number[], x: number, z: number, n: number): number[][] => {
    const a0 = r() * 6.2832, ang = (k: number) => { const h = hubOf(k); return ((Math.atan2(h[2] - z, h[0] - x) - a0) % 6.2832 + 6.2832) % 6.2832; };
    const s = list.slice().sort((p, q) => ang(p) - ang(q)), out: number[][] = [];
    for (let i = 0; i < n; i++) { const g = s.slice(Math.round((i * s.length) / n), Math.round(((i + 1) * s.length) / n)); if (g.length) out.push(g); }
    return out;
  };

  // ---- a limb from a to b: out level first, rising at its end (a Bezier through the sweep), a little sinuous
  const limb = (a: V, b: V, ra: number, rb: number, along: number, type: number): number => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1e-3, sw = O.limbs.sweep;
    const k: V = [a[0] + dx * sw, a[1] + dy * (1 - sw) * 0.5, a[2] + dz * sw];
    const n = Math.max(2, Math.ceil(L / 0.3)), rnd = r(), rep = ra > 0.02 ? turns(ra) : 1;
    const ox = -dz / (Math.hypot(dx, dz) || 1), oz = dx / (Math.hypot(dx, dz) || 1), wob = gauss(r) * 0.035 * L, wob2 = gauss(r) * 0.025 * L;
    const at = (t: number): V => {
      const u = 1 - t, s = Math.sin(Math.PI * t);
      return [u * u * a[0] + 2 * u * t * k[0] + t * t * b[0] + ox * wob * s, u * u * a[1] + 2 * u * t * k[1] + t * t * b[1] + wob2 * Math.sin(2 * Math.PI * t), u * u * a[2] + 2 * u * t * k[2] + t * t * b[2] + oz * wob * s];
    };
    let p = a, run = along;
    for (let i = 1; i <= n; i++) {
      const q = at(i / n), seg = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      wood(p[0], p[1], p[2], ra + (rb - ra) * ((i - 1) / n), q[0], q[1], q[2], ra + (rb - ra) * (i / n), 0.6, type, run, rnd, rep);
      // silver dead twiglets on the thin limbs inside the crown
      if (type !== DEAD && ra < 0.045 && r() < S.dead * 0.9 && nw < MAX_WOOD - 600) {
        const h = r() * 6.2832, e = range(r, -0.4, 0.5), l2 = range(r, 0.15, 0.55), rr = r();
        const m: V = [p[0] + Math.cos(e) * Math.cos(h) * l2 * 0.55, p[1] + Math.sin(e) * l2 * 0.55, p[2] + Math.cos(e) * Math.sin(h) * l2 * 0.55];
        wood(p[0], p[1], p[2], 0.004, m[0], m[1], m[2], 0.0028, 0.8, DEAD, 0, rr);
        wood(m[0], m[1], m[2], 0.0028, m[0] + Math.cos(e + 0.3) * Math.cos(h + gauss(r) * 0.4) * l2 * 0.45, m[1] + Math.sin(e + 0.3) * l2 * 0.45, m[2] + Math.cos(e + 0.3) * Math.sin(h + gauss(r) * 0.4) * l2 * 0.45, 0.0015, 0.8, DEAD, 0, rr);
      }
      p = q; run += seg;
    }
    return run;
  };

  // ---- a needle brush on a shoot's last stretch: cards round it, each a fan of needles from its point
  const brushOn = (t: { x: number; y: number; z: number; r: number }, tip: V, d: V, l: number) => {
    const along = Math.min(l * 0.85, range(r, brush.along[0], brush.along[1])), across = range(r, brush.across[0], brush.across[1]);
    const ref: V = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let e1: V = [ref[1] * d[2] - ref[2] * d[1], ref[2] * d[0] - ref[0] * d[2], ref[0] * d[1] - ref[1] * d[0]];
    const el = Math.hypot(...e1); e1 = [e1[0] / el, e1[1] / el, e1[2] / el];
    const e2: V = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    const K = Math.round(range(r, cards[0], cards[1])), ph = r() * 6.2832;
    for (let j = 0; j < K; j++) {
      const s = (j + r()) / K, len = range(r, LF.length[0], LF.length[1]);
      const p: V = [tip[0] - d[0] * along * s, tip[1] - d[1] * along * s, tip[2] - d[2] * along * s];
      // (the needles at the tip point on along the shoot; behind it they stand out all round)
      const al = Math.asin(Math.min(0.97, across / (2 * len))) * (0.6 + 0.4 * s) + gauss(r) * 0.08, phi = ph + j * 2.39996 + gauss(r) * 0.3;
      const rad: V = [e1[0] * Math.cos(phi) + e2[0] * Math.sin(phi), e1[1] * Math.cos(phi) + e2[1] * Math.sin(phi), e1[2] * Math.cos(phi) + e2[2] * Math.sin(phi)];
      const c: V = [d[0] * Math.cos(al) + rad[0] * Math.sin(al), d[1] * Math.cos(al) + rad[1] * Math.sin(al), d[2] * Math.cos(al) + rad[2] * Math.sin(al)];
      // the fan lies round the shoot (its side along d x rad), so K of them make a ring of needles
      const tg: V = [d[1] * rad[2] - d[2] * rad[1], d[2] * rad[0] - d[0] * rad[2], d[0] * rad[1] - d[1] * rad[0]];
      const nC: V = [c[1] * tg[2] - c[2] * tg[1], c[2] * tg[0] - c[0] * tg[2], c[0] * tg[1] - c[1] * tg[0]];
      const half = len * Math.max(0.22, Math.sin(al) * Math.tan(Math.PI / K) * 1.1);
      const qn: V = [(p[0] - t.x) / t.r, (p[1] - t.y) / (t.r * flat) + 0.35, (p[2] - t.z) / t.r];
      blade(p[0], p[1], p[2], c[0] * len, c[1] * len, c[2] * len, half, qn[0], qn[1], qn[2], 0.5, 0.5, NEEDLE, 0.35 + 0.45 * (1 - s) + gauss(r) * 0.1, rollFor(c[0], c[1], c[2], nC[0], nC[1], nC[2]));
    }
    // early April: a cluster of orange male cones at the foot of the new shoot
    const male = S.cones?.male;
    if (male && r() < male.share) {
      const base: V = [tip[0] - d[0] * along * 0.95, tip[1] - d[1] * along * 0.95, tip[2] - d[2] * along * 0.95];
      for (let j = 0, m = 3 + Math.floor(r() * 3); j < m; j++) {
        const phi = r() * 6.2832, len = range(r, male.size[0], male.size[1]), u = range(r, -0.6, 0.2);
        const o: V = [base[0] + d[0] * u * 0.04, base[1] + d[1] * u * 0.04, base[2] + d[2] * u * 0.04];
        const c: V = [d[0] * 0.45 + (e1[0] * Math.cos(phi) + e2[0] * Math.sin(phi)) * 0.9, d[1] * 0.45 + (e1[1] * Math.cos(phi) + e2[1] * Math.sin(phi)) * 0.9, d[2] * 0.45 + (e1[2] * Math.cos(phi) + e2[2] * Math.sin(phi)) * 0.9];
        const cl = Math.hypot(...c);
        blade(o[0], o[1], o[2], (c[0] / cl) * len, (c[1] / cl) * len, (c[2] / cl) * len, len * 0.38, c[0], c[1] + 0.3, c[2], 0.5, 0.5, CONE, 0.5 + gauss(r) * 0.15, r() * 6.28);
      }
    }
  };

  // ---- a tuft: a hub low in it, branchlets out and up, shoots from them to its upper surface
  const tuft = (k: number, along: number) => {
    const t = tufts[k], hub = hubOf(k);
    const shoots = Math.max(4, Math.round(O.tuft.twigs * Math.PI * t.r * t.r)), m = Math.max(2, Math.round(shoots / 4));
    for (let b = 0; b < m; b++) {
      if (nw > MAX_WOOD - 40) return;
      const phb = (b / m) * 6.2832 + gauss(r) * 0.3;
      let bd: V = [Math.cos(phb) * 0.8, 0.9 + gauss(r) * 0.2, Math.sin(phb) * 0.8];
      const bl = Math.hypot(...bd); bd = [bd[0] / bl, bd[1] / bl, bd[2] / bl];
      const bp: V = [hub[0] + bd[0] * t.r * 0.45, hub[1] + bd[1] * t.r * flat * 0.45, hub[2] + bd[2] * t.r * 0.45];
      const run = along + Math.hypot(bp[0] - hub[0], bp[1] - hub[1], bp[2] - hub[2]);
      wood(hub[0], hub[1], hub[2], O.twig.radius * 1.6, bp[0], bp[1], bp[2], O.twig.radius * 1.15, 0.5, barkK, along, r());
      const per = Math.round(((b + 1) * shoots) / m) - Math.round((b * shoots) / m);
      for (let j = 0; j < per; j++) {
        let dd: V = [bd[0] + gauss(r) * 0.55, Math.max(-0.25, bd[1] + gauss(r) * 0.45), bd[2] + gauss(r) * 0.55];
        const dl = Math.hypot(...dd); dd = [dd[0] / dl, dd[1] / dl, dd[2] / dl];
        const f = range(r, 0.8, 1.05), tp: V = [t.x + dd[0] * t.r * f, t.y + dd[1] * t.r * flat * f, t.z + dd[2] * t.r * f];
        let d: V = [tp[0] - bp[0], tp[1] - bp[1], tp[2] - bp[2]];
        const l = Math.hypot(...d);
        if (l < 0.08) continue;
        d = [d[0] / l, d[1] / l, d[2] / l];
        const mid: V = [bp[0] + d[0] * l * 0.5 + gauss(r) * 0.02, bp[1] + d[1] * l * 0.5 + gauss(r) * 0.02, bp[2] + d[2] * l * 0.5 + gauss(r) * 0.02];
        const dead = r() < S.dead, type = dead ? DEAD : barkK, rr = r();
        wood(bp[0], bp[1], bp[2], O.twig.radius, mid[0], mid[1], mid[2], O.twig.radius * 0.8, dead ? 0.8 : 0.5, type, run, rr);
        wood(mid[0], mid[1], mid[2], O.twig.radius * 0.8, tp[0], tp[1], tp[2], O.twig.radius * 0.55, dead ? 0.8 : 0.5, type, run + l * 0.5, rr);
        if (dead) {
          // a bare silver shoot, forked once
          if (r() < 0.6) wood(mid[0], mid[1], mid[2], O.twig.radius * 0.6, mid[0] + (d[0] + gauss(r) * 0.6) * l * 0.4, mid[1] + (d[1] + 0.2) * l * 0.4, mid[2] + (d[2] + gauss(r) * 0.6) * l * 0.4, 0.0012, 0.8, DEAD, 0, rr);
          continue;
        }
        brushOn(t, tp, d, l);
        // an old cone, angled back along the branchlet
        const old = S.cones?.old;
        if (old && r() < old.share) {
          const len = range(r, old.size[0], old.size[1]);
          let c: V = [-d[0] * 0.55 + gauss(r) * 0.2, -d[1] * 0.55 - 0.45, -d[2] * 0.55 + gauss(r) * 0.2];
          const cl = Math.hypot(...c); c = [c[0] / cl, c[1] / cl, c[2] / cl];
          const o: V = [bp[0] + d[0] * l * 0.2, bp[1] + d[1] * l * 0.2, bp[2] + d[2] * l * 0.2];
          blade(o[0] + c[0] * 0.01, o[1] + c[1] * 0.01, o[2] + c[2] * 0.01, c[0] * len, c[1] * len, c[2] * len, len * 0.2, -c[0], 0.3, -c[2], 0.5, 0.5, DRY, 0.45 + gauss(r) * 0.12, r() * 6.28);
        }
      }
    }
  };

  // ---- the wood back to the tufts: at every fork the tufts split by bearing into two or three groups
  const branch = (a: V, list: number[], level: number, along: number) => {
    if (list.length === 1 || level >= O.limbs.forks) {
      for (const k of list) { const h = hubOf(k); tuft(k, limb(a, h, tipR * 1.1, tipR * 0.7, along, barkK)); }
      return;
    }
    let mx = 0, my = 0, mz = 0;
    for (const k of list) { const h = hubOf(k); mx += h[0]; my += h[1]; mz += h[2]; }
    mx /= list.length; my /= list.length; mz /= list.length;
    const f = range(r, 0.38, 0.58), q: V = [a[0] + (mx - a[0]) * f, a[1] + (my - a[1]) * f * 0.85, a[2] + (mz - a[2]) * f];
    const rr = tipR * Math.sqrt(list.length);
    const run = limb(a, q, rr, rr * 0.88, along, barkK);
    for (const g of byBearing(list, q[0], q[2], list.length >= 3 && r() < 0.4 ? 3 : 2)) branch(q, g, level + 1, run);
  };

  // ---- the stems: one, or two or three from the foot, each to the middle of its share of the tufts, leaning and sinuous
  const all = tufts.map((_, k) => k);
  const stems = r() < O.forkLow ? 2 + (r() < 0.35 ? 1 : 0) : 1;
  const groups = stems > 1 ? byBearing(all, cx, 0, stems) : [all];
  for (const g of groups) {
    let gx = 0, gz = 0;
    for (const k of g) { gx += tufts[k].x; gz += tufts[k].z; }
    gx /= g.length; gz /= g.length;
    const hs = hb * (groups.length > 1 ? range(r, 0.75, 1.1) : 1);
    const ax = leanTop * Math.pow(hs / H, 1.25), splay = groups.length > 1 ? O.splay : 0;
    const top: V = [ax + (gx - ax) * splay, hs, gz * splay];
    const foot: V = groups.length > 1 ? [Math.sign(top[0] - ax || 1) * 0.04, 0, Math.sign(top[2] || 1) * 0.04] : [0, 0, 0];
    const sw = range(r, O.sinuous[0], O.sinuous[1]) * H, wv = range(r, O.waves[0], O.waves[1]), ph = r() * 6.2832, side = r() * 6.2832;
    const rs = tipR * Math.sqrt(g.length) * 1.12, n = Math.max(4, Math.ceil(hs / 0.35)), rnd = r(), rep = turns(rs);
    const at = (y: number): V => {
      const t = y / hs, w = sw * Math.sin(Math.PI * wv * t + ph) * Math.sin(Math.PI * t);
      return [foot[0] + (top[0] - foot[0]) * Math.pow(t, 1.25) + Math.cos(side) * w, y, foot[2] + (top[2] - foot[2]) * Math.pow(t, 1.25) + Math.sin(side) * w];
    };
    const butt = (y: number) => 1 + 0.5 * Math.exp(-y * 3);
    let run = 0;
    for (let i = 0; i < n; i++) {
      const p = at((hs * i) / n), q = at((hs * (i + 1)) / n);
      wood(p[0], p[1], p[2], rs * butt(p[1]) * (1 - 0.2 * (i / n)), q[0], q[1], q[2], rs * butt(q[1]) * (1 - 0.2 * ((i + 1) / n)), 0.85, barkK, run, rnd, rep);
      run += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    }
    // the dead limbs on the bare stem under the crown: grey stubs
    for (let k = 0, nd = Math.round(O.deadLimbs * hs * range(r, 0.5, 1.5)); k < nd; k++) {
      const y = range(r, Math.min(0.6, hs * 0.3), hs * 0.95), p = at(y), h = r() * 6.2832, e = range(r, -0.5, 0.35), L = range(r, 0.2, 0.9), rr = r();
      wood(p[0], p[1], p[2], 0.014, p[0] + Math.cos(e) * Math.cos(h) * L, p[1] + Math.sin(e) * L, p[2] + Math.cos(e) * Math.sin(h) * L, 0.004, 0.9, DEAD, 0, rr);
    }
    const first = Math.min(g.length, Math.round(range(r, O.limbs.first[0], O.limbs.first[1])));
    for (const sub of byBearing(g, top[0], top[2], first)) branch(top, sub, 1, run);
  }
}

/**
 * The shade inside a broadleaf crown, from its own foliage: the sprays' leaf area into a grid of 0.4 m cells, then
 * for every blade the light let through along five rays to the sky (straight up, four at 55 degrees) and six at the
 * sun's height of a summer afternoon (30 degrees, round the compass, since a placed tree may face any way):
 * sky = what the first let through, depth = what the second stopped. Wood segments get the sky the same way.
 */
function occlude(cover: number) {
  if (nb === 0) return;
  const C = 0.4;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS, x = B[o] + B[o + 4] * 0.5, y = B[o + 1] + B[o + 5] * 0.5, z = B[o + 2] + B[o + 6] * 0.5;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  x0 -= C; y0 -= C; z0 -= C;
  const nx = Math.ceil((x1 - x0) / C) + 2, ny = Math.ceil((y1 - y0) / C) + 2, nz = Math.ceil((z1 - z0) / C) + 2;
  const D = new Float32Array(nx * ny * nz);
  const at = (x: number, y: number, z: number) => {
    const i = Math.floor((x - x0) / C), j = Math.floor((y - y0) / C), k = Math.floor((z - z0) / C);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  // extinction per metre: half the leaf area per volume (leaves at random angles), the card covered `cover` by leaves
  const k0 = (0.5 * cover) / (C * C * C);
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS, v = at(B[o] + B[o + 4] * 0.5, B[o + 1] + B[o + 5] * 0.5, B[o + 2] + B[o + 6] * 0.5);
    if (v >= 0) D[v] += Math.hypot(B[o + 4], B[o + 5], B[o + 6]) * B[o + 7] * k0;
  }
  const dirs: number[][] = [[0, 1, 0]];
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; dirs.push([Math.cos(a) * 0.574, 0.819, Math.sin(a) * 0.574]); }
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; dirs.push([Math.cos(a) * 0.866, 0.5, Math.sin(a) * 0.866]); }
  const through = (x: number, y: number, z: number, d: number[]) => {
    let tau = 0;
    for (let s = C * 0.75; s < 14; s += C) {
      const v = at(x + d[0] * s, y + d[1] * s, z + d[2] * s);
      if (v < 0) break;
      tau += D[v] * C;
      if (tau > 6) break;
    }
    return Math.exp(-tau);
  };
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS, x = B[o] + B[o + 4] * 0.5, y = B[o + 1] + B[o + 5] * 0.5, z = B[o + 2] + B[o + 6] * 0.5;
    let sky = through(x, y, z, dirs[0]) * 2;
    for (let k = 1; k < 5; k++) sky += through(x, y, z, dirs[k]);
    let sun = 0;
    for (let k = 5; k < 11; k++) sun += through(x, y, z, dirs[k]);
    sky /= 6; sun /= 6;
    B[o + 3] = Math.round(Math.min(1, Math.max(0, sky)) * 31) * 32 + Math.round(Math.min(1, Math.max(0, 1 - sun)) * 31);
  }
  for (let i = 0; i < nw; i++) {
    const o = i * WOOD_FLOATS, x = (W[o] + W[o + 4]) * 0.5, y = (W[o + 1] + W[o + 5]) * 0.5, z = (W[o + 2] + W[o + 6]) * 0.5;
    let sky = 0;
    for (let k = 0; k < 5; k++) sky += through(x, y, z, dirs[k]);
    W[o + 8] = Math.min(W[o + 8] + 0.2, sky / 5 * 0.85 + 0.15);
  }
}

/** grow one tree. cot: the cotangent of the sun's height, for the shadow it throws on level ground */
export function grow(P: TreeParams, cot: number): Tree {
  nb = 0; nw = 0;
  if (P.kind === 'conifer') conifer(P);
  else if (P.kind === 'cottonwood') { cottonwood(P); occlude(0.42); }
  else if (P.kind === 'willow') { willow(P); occlude(0.45); }
  else if (P.kind === 'open') { open(P); occlude(0.4); }
  else if (P.species.broad?.form === 'sapling') { sapling(P); occlude(0.45); }
  else if (P.species.broad?.form === 'clipped') { clipped(P); occlude(0.6); }
  else if (P.species.broad?.form === 'heap') { heap(P); occlude(0.5); }
  else aspen(P);

  // ---- extent
  let top = 0, radius = 0;
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS;
    top = Math.max(top, B[o + 1], B[o + 1] + B[o + 5]);
    radius = Math.max(radius, Math.hypot(B[o] + B[o + 4], B[o + 2] + B[o + 6]));
  }
  top = Math.max(top, P.height);
  // ---- the lean, and the crown about its own middle
  let lx = 0, lz = 0, la = 0, mx = 0, mz = 0, ma = 0, crown = 0;
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS, x = B[o] + B[o + 4] * 0.5, y = B[o + 1] + B[o + 5] * 0.5, z = B[o + 2] + B[o + 6] * 0.5, a = Math.hypot(B[o + 4], B[o + 5], B[o + 6]) * B[o + 7];
    mx += a * x; mz += a * z; ma += a;
    if (y > top * 0.8) { lx += a * x; lz += a * z; la += a; }
  }
  mx /= ma || 1; mz /= ma || 1;
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS, a = Math.hypot(B[o + 4], B[o + 5], B[o + 6]) * B[o + 7];
    crown += a * ((B[o] + B[o + 4] * 0.5 - mx) ** 2 + (B[o + 2] + B[o + 6] * 0.5 - mz) ** 2);
  }
  crown = Math.sqrt((2 * crown) / (ma || 1));

  // ---- the shadow on level ground: across = x, along = z + y * cot (the tree's own turn is not in it)
  const shadeHalf = radius + 0.3, shadeLong = top * cot + shadeHalf;
  const acc = new Float32Array(SHW * SHL);
  const kx = SHW / (2 * shadeHalf), kz = SHL / (shadeLong + shadeHalf), cellArea = 1 / (kx * kz);
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS;
    const x = B[o] + B[o + 4] * 0.5, y = B[o + 1] + B[o + 5] * 0.5, z = B[o + 2] + B[o + 6] * 0.5;
    const u = Math.floor((x + shadeHalf) * kx), v = Math.floor((z + y * cot + shadeHalf) * kz);
    if (u >= 0 && u < SHW && v >= 0 && v < SHL) acc[v * SHW + u] += (Math.hypot(B[o + 4], B[o + 5], B[o + 6]) * B[o + 7] * 0.8) / cellArea;
  }
  for (let i = 0; i < nw; i++) {
    const o = i * WOOD_FLOATS, len = Math.hypot(W[o + 4] - W[o], (W[o + 5] - W[o + 1]) * cot + W[o + 6] - W[o + 2]);
    const n = Math.max(1, Math.ceil(len * kz * 1.5));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, x = W[o] + (W[o + 4] - W[o]) * f, y = W[o + 1] + (W[o + 5] - W[o + 1]) * f, z = W[o + 2] + (W[o + 6] - W[o + 2]) * f;
      const rad = W[o + 3] + (W[o + 7] - W[o + 3]) * f;
      const u = Math.floor((x + shadeHalf) * kx), v = Math.floor((z + y * cot + shadeHalf) * kz);
      if (u >= 0 && u < SHW && v >= 0 && v < SHL) acc[v * SHW + u] += (2 * rad * (len / n)) / cellArea * 1.6;
    }
  }
  const shadow = new Uint8Array(SHW * SHL);
  for (let v = 0; v < SHL; v++) for (let u = 0; u < SHW; u++) {
    let s = 0, wsum = 0;
    for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) {
      const uu = u + du, vv = v + dv;
      if (uu < 0 || uu >= SHW || vv < 0 || vv >= SHL) continue;
      const w = (du ? 1 : 2) * (dv ? 1 : 2);
      s += acc[vv * SHW + uu] * w; wsum += w;
    }
    const edge = Math.min(1, u / 2, (SHW - 1 - u) / 2, v / 2, (SHL - 1 - v) / 2);
    shadow[v * SHW + u] = Math.round(255 * (1 - Math.exp(-1.5 * s / wsum)) * edge);
  }

  // ---- order: by height into bins, then bit-reversed, so any prefix is the crown thinned evenly
  const BINS = 512, start = new Int32Array(BINS + 1), sorted = new Int32Array(nb);
  const bin = (i: number) => Math.min(BINS - 1, Math.max(0, Math.floor((B[i * BLADE_FLOATS + 1] / top) * BINS)));
  for (let i = 0; i < nb; i++) start[bin(i) + 1]++;
  for (let k = 0; k < BINS; k++) start[k + 1] += start[k];
  const fill = start.slice(0, BINS);
  for (let i = 0; i < nb; i++) sorted[fill[bin(i)]++] = i;
  const bits = Math.max(1, Math.ceil(Math.log2(Math.max(2, nb)))), M = 1 << bits;
  const count = Math.min(nb, MAX_BLADES), swell = Math.sqrt(nb / count);
  const blades = new Float32Array(count * BLADE_FLOATS);
  let out = 0;
  for (let i = 0; i < M && out < count; i++) {
    let j = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) j |= 1 << (bits - 1 - b);
    if (j >= nb) continue;
    const s = sorted[j] * BLADE_FLOATS, d = out++ * BLADE_FLOATS;
    for (let k = 0; k < BLADE_FLOATS; k++) blades[d + k] = B[s + k];
    if (swell > 1) { blades[d + 4] *= swell; blades[d + 5] *= swell; blades[d + 6] *= swell; blades[d + 7] *= swell; }
  }
  const order = Array.from({ length: nw }, (_, i) => i).sort((p, q) => Math.max(W[q * 12 + 3], W[q * 12 + 7]) - Math.max(W[p * 12 + 3], W[p * 12 + 7]));
  const woodOut = new Float32Array(nw * WOOD_FLOATS), woodRadii = new Float32Array(nw);
  order.forEach((s, d) => { woodOut.set(W.subarray(s * 12, s * 12 + 12), d * 12); woodRadii[d] = Math.max(W[s * 12 + 3], W[s * 12 + 7]); });
  return { params: P, radius, top, blades, bladeCount: count, wood: woodOut, woodCount: nw, woodRadii, shadow, shadeHalf, shadeLong, lean: [lx / (la || 1), lz / (la || 1)], crown };
}
