// The kit's far level for every tree (wyoming/trees: the grove's alone; the kit gives the aspen its leaves' clumps
// and the open pine its needles', since no kit tree has a spire): a tree's foliage gathered into clumps (library.ts packs them after the tree's own blades;
// index.ts hands over to them as the blades grow; materials.ts turns them to the eye). No three.js here.
import { BLADE_FLOATS, CLUMP, CLUMP_W, LEAF, NEEDLE, SPRAY_W, type Tree } from './grow';

/** the clumps begin to come in when the blades are drawn this share of a clump's size */
export const HAND_FROM = 0.62;
/** about this many clumps to a tree's crown */
const CLUMPS = 110;
/** a clump card's alpha covers about this share of its triangle (atlas.ts's clump tiles); a spray card's, of its */
const CLUMP_FILL = 0.5, SPRAY_FILL = 0.45;

/**
 * The far level of a tree: its blades binned into cubes (a side such that the crown holds about CLUMPS of them),
 * each non-empty cube one clump at the area-weighted middle of its blades, carrying their mean crown normal, sky
 * and value, and the depth of its outer half (the side of a clump the eye sees). A clump's card covers what its cube
 * of blades covers seen from a side: the cube's face times 1 - exp(-tau), tau the blades' leaf area seen from a
 * random side (half their cards' area times the share of a card that is leaf) over the face; so a far crown is as
 * dense as the near one, and a cube of a few twigs is a small card, not a lump. Cards point out and up from the
 * crown's middle, like the sprays.
 */
export function farClumps(t: Tree): { blades: Float32Array; count: number; at: number } {
  const n = t.bladeCount, B = t.blades;
  const kind = t.params.kind;
  if (n === 0) return { blades: new Float32Array(0), count: 0, at: 0 };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, lenSum = 0, areaSum = 0;
  for (let i = 0; i < n; i++) {
    const o = i * BLADE_FLOATS, mx = B[o] + B[o + 4] / 2, my = B[o + 1] + B[o + 5] / 2, mz = B[o + 2] + B[o + 6] / 2;
    x0 = Math.min(x0, mx); x1 = Math.max(x1, mx); y0 = Math.min(y0, my); y1 = Math.max(y1, my); z0 = Math.min(z0, mz); z1 = Math.max(z1, mz);
    const len = Math.hypot(B[o + 4], B[o + 5], B[o + 6]), a = len * B[o + 7];
    lenSum += len * a; areaSum += a;
  }
  const meanLen = lenSum / Math.max(areaSum, 1e-9);
  const vol = Math.max(0.01, (x1 - x0 + 0.2) * (y1 - y0 + 0.2) * (z1 - z0 + 0.2));
  const c = Math.min(3, Math.max(0.35, Math.cbrt(vol / CLUMPS) * 0.8));
  const cells = new Map<number, number>();
  const acc: number[][] = [];
  const key = (i: number, j: number, k: number) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
  for (let i = 0; i < n; i++) {
    const o = i * BLADE_FLOATS, mx = B[o] + B[o + 4] / 2, my = B[o + 1] + B[o + 5] / 2, mz = B[o + 2] + B[o + 6] / 2;
    const len = Math.hypot(B[o + 4], B[o + 5], B[o + 6]), a = len * B[o + 7];
    const kk = key(Math.floor(mx / c), Math.floor(my / c), Math.floor(mz / c));
    let at = cells.get(kk);
    if (at === undefined) { at = acc.length; cells.set(kk, at); acc.push(new Array(14).fill(0)); }
    const A = acc[at];
    // crown normal from its octahedral pair
    const ox = B[o + 8], oz = B[o + 9], ny = 1 - Math.abs(ox) - Math.abs(oz), fold = Math.max(-ny, 0);
    let nx = ox + (ox >= 0 ? -fold : fold), nz = oz + (oz >= 0 ? -fold : fold);
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; const nyy = ny / nl; nz /= nl;
    const skyI = Math.floor((B[o + 3] + 0.5) / 32), sky = skyI / 31, deep = (B[o + 3] - skyI * 32) / 31;
    const kv = B[o + 10] + 0.5, val = Math.floor(kv / 8) / 127;
    A[0] += a; A[1] += a * mx; A[2] += a * my; A[3] += a * mz; A[4] += a * (mx * mx + my * my + mz * mz);
    A[5] += a * nx; A[6] += a * nyy; A[7] += a * nz; A[8] += a * sky; A[9] += a * deep; A[10] += a * val; A[11] += a * len; A[12] = A[12] ? Math.min(A[12], deep) : deep + 1e-6;
    A[13] += a * (Math.floor(kv) - Math.floor(kv / 8) * 8 === SPRAY_W ? 1 : 0);
  }
  const list: { y: number; rec: number[] }[] = [];
  let clumpLenSum = 0, clumpArea = 0;
  for (const A of acc) {
    const a = A[0];
    if (a <= 0) continue;
    const cx = A[1] / a, cy = A[2] / a, cz = A[3] / a;
    const spread = Math.sqrt(Math.max(0, A[4] / a - (cx * cx + cy * cy + cz * cz)));
    const tau = (0.5 * a * SPRAY_FILL) / (c * c);
    const seen = c * c * (1 - Math.exp(-tau));
    const r = Math.max(0.12, Math.min(c * 1.15, spread * 1.6 + (A[11] / a) * 0.5, Math.sqrt(seen / (CLUMP_FILL * 2.42))));
    let nx = A[5], ny = A[6], nz = A[7];
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    // the card runs out and up from the crown: its point inward, its wide end outward
    let dx = nx * 0.8, dy = ny * 0.8 + 0.6, dz = nz * 0.8;
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const L = 2.2 * r, half = 1.1 * r;
    const s = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
    let ox = nx / s, oz = nz / s;
    if (ny < 0) { const tx = (1 - Math.abs(oz)) * (ox >= 0 ? 1 : -1), tz = (1 - Math.abs(ox)) * (oz >= 0 ? 1 : -1); ox = tx; oz = tz; }
    const willow = A[13] / a > 0.5;
    const k = kind === 'conifer' || kind === 'open' ? NEEDLE : kind === 'aspen' ? LEAF : willow ? CLUMP_W : CLUMP;
    const sky = A[8] / a, deep = (A[9] / a + A[12]) / 2, val = A[10] / a;
    const h = Math.sin((cx * 12.9898 + cy * 78.233 + cz * 37.719) * 43758.5453);
    list.push({ y: cy, rec: [cx - dx * L / 2, cy - dy * L / 2, cz - dz * L / 2, Math.round(Math.min(1, Math.max(0, sky)) * 31) * 32 + Math.round(Math.min(1, Math.max(0, deep)) * 31),
      dx * L, dy * L, dz * L, half, ox, oz, k + 8 * Math.round(Math.min(1, Math.max(0, val)) * 127), (h - Math.floor(h)) * 6.2832] });
    clumpLenSum += L * L * half; clumpArea += L * half;
  }
  // the same order rule as the blades: by height, then bit-reversed, so any prefix is the crown thinned evenly
  list.sort((p, q) => p.y - q.y);
  const m = list.length, bits = Math.max(1, Math.ceil(Math.log2(Math.max(2, m)))), M = 1 << bits;
  const out = new Float32Array(m * BLADE_FLOATS);
  let w = 0;
  for (let i = 0; i < M && w < m; i++) {
    let j = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) j |= 1 << (bits - 1 - b);
    if (j >= m) continue;
    out.set(list[j].rec, w++ * BLADE_FLOATS);
  }
  const clumpLen = clumpLenSum / Math.max(clumpArea, 1e-9);
  return { blades: out, count: m, at: Math.max(1.5, clumpLen / Math.max(meanLen, 1e-3)) };
}
