// One tree from a seed, free of three.js. Metres, y up, the foot at the origin.
//
// A tree is two lists of records, as the sage's plants are:
//   blades   one triangle each. A conifer's is a needle-clad twig (its point at the twig's tip, its wide end where
//            the twig leaves its branchlet); an aspen's is a leaf (its point at the stalk, widening to the tip).
//   wood     one tapering segment each (trunk, boughs, dead limbs), drawn as a ribbon turned to the eye.
// The blades are in an order whose every prefix is the whole crown thinned evenly from foot to top (sorted by
// height, then taken in bit-reversed order), so a far tree is the first few hundred of the near tree's own twigs,
// drawn larger: that is the whole of the level of detail. The wood is ordered thickest first.
//
// A conifer is grown the way one stands: a trunk with a little sweep, whorls of boughs up it (long and drooping low
// down, short and rising at the top), every bough a frond of branchlets that carry the twigs, bare near the trunk,
// with the dead grey limbs under the crown and, on some, a dead spike for a top. Three habits: 0 a spire that keeps
// its boughs to the ground (subalpine fir), 1 broader with hanging branchlets (spruce), 2 an open crown held high on
// a bare trunk (lodgepole). An aspen is a pale sinuous trunk, bare for its lower half, rising limbs that fork, and
// leaves in loose bunches on the outer twigs with sky between the bunches.
import { gauss, mulberry32, range, smooth, valueNoise, type Rng } from './rng';

export type Kind = 'conifer' | 'aspen';
export interface TreeParams {
  seed: number;
  kind: Kind;
  /** conifer: 0 fir, 1 spruce, 2 lodgepole. aspen: unused */
  habit: number;
  /** metres, foot to top */
  height: number;
  /** metres: the longest bough (conifer), the crown's radius (aspen) */
  reach: number;
  /** the share of the height that is bare trunk under the crown */
  base: number;
}

export const BLADE_FLOATS = 12, WOOD_FLOATS = 12;
export const MAX_BLADES = 40000, MAX_WOOD = 1536;
/** what a blade is */
export const NEEDLE = 0, LEAF = 1, DRY = 2;
/** what a piece of wood is */
export const BARK = 0, DEAD = 1, PALE = 2;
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
}

const RAW = 110000;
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

function wood(ax: number, ay: number, az: number, ra: number, bx: number, by: number, bz: number, rb: number, sky: number, type: number, along: number, rnd: number) {
  if (nw >= MAX_WOOD) return;
  const o = nw++ * WOOD_FLOATS;
  W[o] = ax; W[o + 1] = ay; W[o + 2] = az; W[o + 3] = ra; W[o + 4] = bx; W[o + 5] = by; W[o + 6] = bz; W[o + 7] = rb;
  W[o + 8] = sky; W[o + 9] = type; W[o + 10] = along; W[o + 11] = rnd;
}

function conifer(P: TreeParams) {
  const r = mulberry32(P.seed), H = P.height, R = P.reach, hb = P.base * H, habit = P.habit;
  const lx = gauss(r) * 0.01, lz = gauss(r) * 0.01, sw = range(r, 0.03, 0.12), sp = r() * 6.28, sf = range(r, 0.8, 1.7);
  const ax = (y: number) => lx * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * (y / H) * Math.cos(sp * 3);
  const az = (y: number) => lz * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * (y / H) * Math.sin(sp * 3);
  const r0 = H * 0.008 + 0.02;
  const trunkR = (y: number) => 0.006 + r0 * Math.pow(Math.max(0, 1 - y / H), 0.9) * (y < 0.7 ? 1 + (0.7 - y) * 0.45 : 1);
  const spike = r() < 0.22 ? range(r, 0.035, 0.08) * H : 0; // a dead top
  const NT = 16;
  for (let i = 0; i < NT; i++) {
    const y0 = (H * i) / NT, y1 = (H * (i + 1)) / NT;
    wood(ax(y0), y0, az(y0), trunkR(y0), ax(y1), y1, az(y1), trunkR(y1), y1 < hb + 0.5 ? 0.9 : 0.35, y0 > H - spike ? DEAD : BARK, y0, 0.37);
  }
  const top = H - spike;
  const env = (y: number, a: number) => {
    const t = Math.min(1, Math.max(0, (top - y) / (top - hb)));
    const e = habit === 2 ? Math.min(1, Math.pow(t / 0.42, 0.62)) * (1 - 0.25 * smooth(0.75, 1, t))
      : habit === 1 ? Math.pow(t, 0.78) * (1 - 0.15 * smooth(0.88, 1, t))
      : Math.min(1, Math.pow(t / 0.88, 0.7)) * (1 - 0.28 * smooth(0.8, 1, t));
    return R * e * (0.72 + 0.56 * valueNoise(a * 1.1 + 7, y * 0.45, P.seed));
  };
  const droop = habit === 1 ? 0.62 : habit === 0 ? 0.36 : 0.1, upturn = habit === 1 ? 0.6 : habit === 0 ? 0.3 : 0.42;
  const hangLo = habit === 1 ? 0.35 : habit === 0 ? 0.04 : -0.12, hangHi = habit === 1 ? 0.95 : habit === 0 ? 0.3 : 0.16;

  const bough = (yb: number, a: number, L0: number, t: number, dead: boolean) => {
    let L = L0;
    const e0 = 0.95 + (-0.12 - 0.95) * smooth(0, 0.3, t) - (habit === 1 ? 0.22 : habit === 0 ? 0.1 : -0.25) * smooth(0.3, 1, t) + gauss(r) * 0.1;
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
        wood(wx, wy, wz, rb * (1 - 0.75 * ws), qx, qy, qz, rb * (1 - 0.75 * (i + 1) / n), dead ? 0.8 : 0.3, dead ? DEAD : BARK, ws * L, rnd);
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
          const len = range(r, 0.13, 0.2) / Math.hypot(dx, dy, dz); dx *= len; dy *= len; dz *= len;
          const hx = x - ax(y), hz = z - az(y), hd = Math.hypot(hx, hz) || 1e-3;
          const rf = Math.min(1.15, hd / Math.max(0.25, env(y, a)));
          const under = Math.max(0, cy - y);
          const depth = (1 - Math.min(1, rf)) * 0.85 + under * 1.3 + (w / Math.max(bl, 0.1)) * -0.12;
          const sky = 0.22 + 0.78 * Math.min(1, rf) * (0.62 + 0.38 * (1 - t)) - under * 0.55;
          const ups = 0.62 - Math.min(0.95, under * 4) + 0.3 * (1 - t);
          blade(x, y, z, dx, dy, dz, range(r, 0.021, 0.03), (hx / hd) * 0.75, ups, (hz / hd) * 0.75, sky, depth, kind, 0.3 + 0.5 * (w / Math.max(bl, 0.1)) + gauss(r) * 0.13, r() * 6.28);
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
    const count = (habit === 2 ? 4 : 5) + Math.floor(r() * 3), off = r() * 6.28, tier = range(r, 0.7, 1.14);
    for (let k = 0; k < count; k++) {
      if (r() < (habit === 2 ? 0.26 : 0.12)) continue;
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
  const dead = Math.round(range(r, 3, 8) * (habit === 2 ? 1.6 : 1) * Math.min(1.4, P.base / 0.15));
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
  const r = mulberry32(P.seed), H = P.height, R = P.reach, hb = P.base * H;
  const lx = gauss(r) * 0.02, lz = gauss(r) * 0.02, sw = range(r, 0.08, 0.26), sp = r() * 6.28, sf = range(r, 1.2, 2.6), ca = r() * 6.28;
  const ax = (y: number) => lx * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * Math.cos(ca) * Math.min(1, y / 2);
  const az = (y: number) => lz * y + sw * Math.sin((y / H) * Math.PI * sf + sp) * Math.sin(ca) * Math.min(1, y / 2);
  const r0 = H * 0.0105 + 0.02, th = H * 0.93;
  const trunkR = (y: number) => 0.008 + r0 * Math.pow(Math.max(0, 1 - y / H), 0.8) * (y < 0.5 ? 1 + (0.5 - y) * 0.5 : 1);
  const NT = 14;
  for (let i = 0; i < NT; i++) {
    const y0 = (th * i) / NT, y1 = (th * (i + 1)) / NT;
    wood(ax(y0), y0, az(y0), trunkR(y0), ax(y1), y1, az(y1), trunkR(y1), y1 < hb ? 0.95 : 0.6, PALE, y0, 0.61);
  }
  const cy0 = hb + (H - hb) * 0.52, ry = (H - hb) * 0.5 + 0.2;
  const leaves = (x: number, y: number, z: number, ox: number, oy: number, oz: number, count: number) => {
    // a twiglet from (x, y, z) towards (ox, oy, oz) with its leaves
    const L = range(r, 0.22, 0.5);
    if (r() < 0.22) wood(x, y, z, 0.0035, x + ox * L, y + oy * L, z + oz * L, 0.002, 0.7, PALE, 0, r());
    for (let k = 0; k < count; k++) {
      const u = (k + r()) / count * L;
      const fx = x + ox * u + gauss(r) * 0.07, fy = y + oy * u + gauss(r) * 0.07, fz = z + oz * u + gauss(r) * 0.07;
      const hx = fx - ax(cy0), hy = (fy - cy0) * (R / ry), hz = fz - az(cy0), hd = Math.hypot(hx, hy, hz) || 1e-3;
      const rho = Math.min(1, hd / R);
      let dx = ox * 0.35 + gauss(r) * 0.55 + (hx / hd) * 0.3, dy = -0.45 + gauss(r) * 0.5, dz = oz * 0.35 + gauss(r) * 0.55 + (hz / hd) * 0.3;
      const len = range(r, 0.06, 0.082) / Math.hypot(dx, dy, dz); dx *= len; dy *= len; dz *= len;
      const upness = hy / hd;
      const depth = (1 - rho) * 0.75 + Math.max(0, -upness) * 0.25 * rho;
      const sky = 0.3 + 0.7 * rho * (0.6 + 0.4 * upness);
      blade(fx, fy, fz, dx, dy, dz, range(r, 0.033, 0.043), hx / hd + ox * 0.5, hy / hd + oy * 0.5 + 0.25, hz / hd + oz * 0.5, sky, depth, LEAF, 0.5 + gauss(r) * 0.2, r() * 6.28);
    }
  };
  const limbs = Math.round(9 + H * 1.25);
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
      wood(px, py, pz, rl * (1 - 0.72 * k / n), qx, qy, qz, rl * (1 - 0.72 * (k + 1) / n), 0.6, PALE, k * step, rnd);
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
          wood(bx, by, bz, 0.012 - j * 0.005, ex, ey, ez, 0.007 - j * 0.003, 0.65, PALE, j * sl / 2, srnd);
          for (let w = j === 0 ? sl * 0.2 : 0; w < sl / 2; w += 0.06) {
            const o1 = r() * 6.28, o2 = range(r, -0.7, 0.5);
            leaves(bx + ux * w, by + uy * w, bz + uz * w, Math.cos(o2) * Math.cos(o1) * 0.75 + ux * 0.4, Math.sin(o2), Math.cos(o2) * Math.sin(o1) * 0.75 + uz * 0.4, 9 + Math.floor(r() * 6));
          }
          bx = ex; by = ey; bz = ez;
        }
      }
      if (k >= 2) for (let w = 0; w < step; w += 0.1) {
        const o1 = r() * 6.28, o2 = range(r, -0.6, 0.6);
        leaves(px + tx * w, py + ty * w, pz + tz * w, Math.cos(o2) * Math.cos(o1), Math.sin(o2), Math.cos(o2) * Math.sin(o1), 8 + Math.floor(r() * 6));
      }
      px = qx; py = qy; pz = qz;
    }
  }
}

/** grow one tree. cot: the cotangent of the sun's height, for the shadow it throws on level ground */
export function grow(P: TreeParams, cot: number): Tree {
  nb = 0; nw = 0;
  if (P.kind === 'conifer') conifer(P); else aspen(P);

  // ---- extent
  let top = 0, radius = 0;
  for (let i = 0; i < nb; i++) {
    const o = i * BLADE_FLOATS;
    top = Math.max(top, B[o + 1], B[o + 1] + B[o + 5]);
    radius = Math.max(radius, Math.hypot(B[o] + B[o + 4], B[o + 2] + B[o + 6]));
  }
  top = Math.max(top, P.height);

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
  return { params: P, radius, top, blades, bladeCount: count, wood: woodOut, woodCount: nw, woodRadii, shadow, shadeHalf, shadeLong };
}

/** the library's trees: 24 conifers of three habits from young to old, 12 aspens */
export function specs(seed: number): TreeParams[] {
  const r: Rng = mulberry32(seed ^ 0x7ee5);
  const out: TreeParams[] = [];
  for (let i = 0; i < 24; i++) {
    const habit = [0, 1, 0, 1, 2, 0, 1][i % 7];
    const height = 6 + 16 * Math.pow(((i * 0.618034) % 1), 0.85);
    const reach = habit === 1 ? height * range(r, 0.17, 0.22) + 0.35 : habit === 0 ? height * range(r, 0.125, 0.165) + 0.35 : height * range(r, 0.12, 0.155) + 0.3;
    const base = habit === 2 ? range(r, 0.34, 0.52) : habit === 1 ? range(r, 0.07, 0.2) : range(r, 0.04, 0.16);
    out.push({ seed: (seed * 131 + i * 7919) >>> 0, kind: 'conifer', habit, height, reach, base });
  }
  for (let i = 0; i < 12; i++) {
    const height = 5 + 9 * (((i * 0.618034 + 0.3) % 1));
    out.push({ seed: (seed * 137 + i * 6151 + 99) >>> 0, kind: 'aspen', habit: 0, height, reach: height * range(r, 0.2, 0.26) + 0.4, base: range(r, 0.34, 0.52) });
  }
  return out;
}
