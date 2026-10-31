// Broken blocks of the limestone: the 2005 rubble (rubble.ts), and the fallen blocks and low rock at the stacks' feet
// (stacks.ts). Each is a rounded box cut by a few planes (fresh broken faces), roughened, tilted as it fell, its own beds
// tilted with it, wet and dark below the swash, weed and kelp at the waterline; written into the stacks' buffers and
// drawn with their material (material.ts).
import type { IslandContext } from '../../types';
import { noise3, smooth, type Arrays } from './loft';

const SRGB = (h: number): [number, number, number] => {
  const c = [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255);
  return c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
};
// his rubble (colours.json): E1's lit face grey-cream, E10's top pale yellow, the shaded faces grey, the wet base dark;
// set absolutely under the sky dome with the stacks' gain (stacks/loft.ts, PAL)
const PAL = { body: SRGB(0xc4baa1), yellow: SRGB(0xdfca9d), grey: SRGB(0xa9a490), wet: SRGB(0x777362), weed: SRGB(0x46482c), kelp: SRGB(0x5d5329) };
// E's wet blocks in his cover are a warm brown (E15, the right end: 128,106,98 and 148,124,112 under the sky), not a
// blue-grey: their swash band takes this brown, its weed a brown kelp, and darkens less (round three, stacks3b)
const BROWN = { wet: SRGB(0x8a705c), weed: SRGB(0x5e4a33) };

type Out = Arrays;

export interface Piece {
  /** centre of the base, world */
  x: number;
  z: number;
  base: number;
  /** half-sizes along `across`, up, `along` */
  hw: number;
  hh: number;
  hd: number;
  /** unit horizontal axes: across his view, and along it (away from him) */
  ax: [number, number];
  az: [number, number];
  /** turn about the vertical, radians; tilt of the whole block (radians) about `along`, and of its beds */
  yaw: number;
  roll: number;
  bedTilt: number;
  cuts: number;
  round: number;
  seed: number;
  /** extra plane cuts as (normal in the block's frame, offset as a share of the half-size along it) */
  planes?: [number, number, number, number][];
  yellow?: number;
  /** Metres between the partings of its beds (default 0.95; E's slabs are thin-bedded, 0.42). */
  bedM?: number;
  /** How high the swash wets it (metres over the still level; default 1.4) and how far its weed reaches up. */
  swash?: number;
  /** E's blocks: the wet band a warm brown (BROWN), darkened less. */
  brown?: boolean;
  /** Cut at a third of a metre however big (his photographed blocks); otherwise at most ten cells a side. */
  fine?: boolean;
}

/** One broken block: a rounded box, cut by planes, roughened, turned and set into the ground. */
export function addPiece(ctx: IslandContext, p: Piece, out: Out): [number, number, number, number, number, number] {
  // (a big block of E is cut finer, so its broken faces meet in straight arrises: a cell of about a third of a metre)
  const big = Math.max(p.hw, p.hh, p.hd);
  const n = p.fine && big > 1.8 ? Math.max(10, Math.min(32, Math.round((big * 2) / 0.33))) : Math.max(4, Math.min(10, Math.round((big * 2) / 0.36)));
  const verts = new Map<string, number>();
  const local: number[] = [];
  const faces: number[] = [];
  const rnd = (a: number, b = 0): number => {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(p.seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // a cube's six faces as grids, their shared edges welded
  const key = (i: number, j: number, k: number): string => `${i},${j},${k}`;
  const vid = (i: number, j: number, k: number): number => {
    const s = key(i, j, k);
    let v = verts.get(s);
    if (v === undefined) {
      v = local.length / 3;
      verts.set(s, v);
      local.push((i / n) * 2 - 1, (j / n) * 2 - 1, (k / n) * 2 - 1);
    }
    return v;
  };
  const face = (map: (a: number, b: number) => [number, number, number]): void => {
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const v00 = vid(...map(a, b));
        const v10 = vid(...map(a + 1, b));
        const v01 = vid(...map(a, b + 1));
        const v11 = vid(...map(a + 1, b + 1));
        faces.push(v00, v10, v11, v00, v11, v01);
      }
    }
  };
  face((a, b) => [n, a, b]);
  face((a, b) => [0, b, a]);
  face((a, b) => [b, n, a]);
  face((a, b) => [a, 0, b]);
  face((a, b) => [a, b, n]);
  face((a, b) => [b, a, 0]);
  // shape it in the block's own frame (x across, y up, z along), sizes in metres
  const H = [p.hw, p.hh, p.hd];
  // (fresh breaks in bedded limestone: angular, edges barely worn; frame 09, the cover's E)
  const r = p.round * 0.25 * Math.min(p.hw, p.hh, p.hd);
  const planes: [number, number, number, number][] = [...(p.planes ?? [])];
  // broken faces across the corners and edges, and the top broken off at a slant: no block keeps a box's faces
  for (let c = 0; c < p.cuts + 3; c++) {
    const nx = (rnd(10, c) - 0.5) * 2;
    const ny = c === 0 ? 1.4 + rnd(11, c) : rnd(11, c) * 1.2 - 0.2;
    const nz = (rnd(12, c) - 0.5) * 2;
    const l = Math.hypot(nx, ny, nz) || 1;
    planes.push([nx / l, ny / l, nz / l, (c === 0 ? 0.62 : 0.5) + 0.38 * rnd(13, c)]);
  }
  const NV = local.length / 3;
  const P = new Float64Array(NV * 3);
  for (let v = 0; v < NV; v++) {
    const q = [local[v * 3] * H[0], local[v * 3 + 1] * H[1], local[v * 3 + 2] * H[2]];
    // rounded box
    const inner = q.map((c, i) => Math.max(-(H[i] - r), Math.min(H[i] - r, c)));
    const d = q.map((c, i) => c - inner[i]);
    const dl = Math.hypot(d[0], d[1], d[2]) || 1;
    for (let i = 0; i < 3; i++) q[i] = inner[i] + (d[i] / dl) * r;
    // the cuts: flat broken faces
    for (const [nx, ny, nz, off] of planes) {
      const reach = Math.abs(nx) * H[0] + Math.abs(ny) * H[1] + Math.abs(nz) * H[2];
      const s = q[0] * nx + q[1] * ny + q[2] * nz - off * reach;
      if (s > 0) { q[0] -= nx * s; q[1] -= ny * s; q[2] -= nz * s; }
    }
    P.set(q, v * 3);
  }
  // roughen along the outward direction, more on the broken faces than on the bedding faces
  const size = Math.min(p.hw, p.hh, p.hd);
  const cy = Math.cos(p.yaw);
  const sy = Math.sin(p.yaw);
  const cr = Math.cos(p.roll);
  const sr = Math.sin(p.roll);
  const world = new Float64Array(NV * 3);
  for (let v = 0; v < NV; v++) {
    let x = P[v * 3];
    let y = P[v * 3 + 1];
    let z = P[v * 3 + 2];
    const l = Math.hypot(x / H[0], y / H[1], z / H[2]) || 1;
    const amp = Math.min(0.12, size * 0.09);
    const k = (noise3(x / 0.9, y / 0.7, z / 0.9, p.seed) - 0.5) * amp + (noise3(x / 0.32, y / 0.28, z / 0.32, p.seed + 1) - 0.5) * amp * 0.45;
    x += (x / H[0] / l) * k;
    y += (y / H[1] / l) * k;
    z += (z / H[2] / l) * k;
    // tilt about the block's along-axis (z), then turn about the vertical, then into the world's axes
    const x1 = x * cr - y * sr;
    const y1 = x * sr + y * cr;
    const x2 = x1 * cy - z * sy;
    const z2 = x1 * sy + z * cy;
    world[v * 3] = p.x + p.ax[0] * x2 + p.az[0] * z2;
    world[v * 3 + 1] = p.base + p.hh + y1;
    world[v * 3 + 2] = p.z + p.ax[1] * x2 + p.az[1] * z2;
  }
  // normals
  const nor = new Float64Array(NV * 3);
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i] * 3;
    const b = faces[i + 1] * 3;
    const c = faces[i + 2] * 3;
    const ux = world[b] - world[a];
    const uy = world[b + 1] - world[a + 1];
    const uz = world[b + 2] - world[a + 2];
    const wx = world[c] - world[a];
    const wy = world[c + 1] - world[a + 1];
    const wz = world[c + 2] - world[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const o of [a, b, c]) { nor[o] += nx; nor[o + 1] += ny; nor[o + 2] += nz; }
  }
  // the faces were wound outward if this points away from the middle
  let flip = false;
  {
    let dot = 0;
    for (let v = 0; v < NV; v++) dot += nor[v * 3] * (world[v * 3] - p.x) + nor[v * 3 + 2] * (world[v * 3 + 2] - p.z) + nor[v * 3 + 1] * (world[v * 3 + 1] - (p.base + p.hh));
    flip = dot < 0;
  }
  const base = out.pos.length / 3;
  const box: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const tb = Math.cos(p.bedTilt);
  const sb = Math.sin(p.bedTilt);
  for (let v = 0; v < NV; v++) {
    const x = world[v * 3];
    const y = world[v * 3 + 1];
    const z = world[v * 3 + 2];
    let nx = nor[v * 3];
    let ny = nor[v * 3 + 1];
    let nz = nor[v * 3 + 2];
    const l = (Math.hypot(nx, ny, nz) || 1) * (flip ? -1 : 1);
    nx /= l; ny /= l; nz /= l;
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.min(box[2], z);
    box[3] = Math.max(box[3], x); box[4] = Math.max(box[4], y); box[5] = Math.max(box[5], z);
    // its beds, tilted as it fell
    const lx = P[v * 3];
    const ly = P[v * 3 + 1];
    const bed = (lx * sb + ly * tb) / (p.bedM ?? 0.95) + p.seed * 0.13;
    // paint: pale yellow-grey, a fresher yellow on broken faces, darker and wet low down, weed at the waterline
    const fresh = Math.min(1, (p.yellow ?? 0.3) * smooth(0.4, 0.7, noise3(x / 1.5, y / 1.5, z / 1.5, p.seed + 5)));
    const c = [0, 1, 2].map((i) => PAL.body[i] + (PAL.yellow[i] - PAL.body[i]) * fresh + (PAL.grey[i] - PAL.body[i]) * 0.4 * (1 - Math.max(0, ny)));
    const blotch = 0.88 + 0.24 * noise3(x / 2.3, y / 2.3, z / 2.3, p.seed + 6);
    const swash = (p.swash ?? 1.4) + 0.8 * noise3(x / 3, 0, z / 3, p.seed + 7);
    const wet = 1 - smooth(swash - 0.5, swash + 0.3, y);
    const weedTop = 0.7 * ((p.swash ?? 1.4) / 1.4);
    const weed = (1 - smooth(0.2, weedTop + 0.4 * noise3(x / 1.4, 0, z / 1.4, p.seed + 8), y)) * smooth(0.3, 0.55, noise3(x / 0.9, y / 0.6, z / 0.9, p.seed + 9));
    const kelp = (1 - smooth(-0.1, 0.45, y)) * smooth(0.55, 0.7, noise3(x / 0.5, y / 2, z / 0.5, p.seed + 10));
    const wetC = p.brown ? BROWN.wet : PAL.wet;
    const weedC = p.brown ? BROWN.weed : PAL.weed;
    for (let i = 0; i < 3; i++) {
      c[i] *= blotch;
      c[i] += (wetC[i] - c[i]) * wet * (p.brown ? 0.75 : 0.5);
      c[i] += (weedC[i] - c[i]) * weed * 0.85;
      c[i] += (PAL.kelp[i] - c[i]) * kelp * 0.9;
    }
    // the sky a point sees: less low down between the blocks and on faces turned down
    const ground = ctx.heightAt(x, z);
    // (E's slabs lie on the bake's own mound, so the ground under a vertex is nearly always just below it: the sky they
    // see is judged more kindly there, as his lit brown blocks show)
    const ao = p.brown ? (0.72 + 0.28 * smooth(-0.2, 0.8, y - ground)) * (0.82 + 0.18 * (0.5 + 0.5 * ny)) : (0.55 + 0.45 * smooth(-0.2, 1.2, y - ground)) * (0.75 + 0.25 * (0.5 + 0.5 * ny));
    out.pos.push(x, y, z);
    out.nor.push(nx, ny, nz);
    out.tint.push(c[0], c[1], c[2]);
    out.shade.push(ao, 1, wet * (p.brown ? 0.55 : 1), bed);
    out.mark.push(0.6, 0, Math.max(weed, kelp), 0);
  }
  for (let i = 0; i < faces.length; i += 3) {
    if (flip) out.index.push(base + faces[i], base + faces[i + 2], base + faces[i + 1]);
    else out.index.push(base + faces[i], base + faces[i + 1], base + faces[i + 2]);
  }
  return box;
}


/** A point inside a closed outline of (x, z) pairs. */
export function inOutline(poly: number[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, n = poly.length / 2, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i];
    const zi = poly[2 * i + 1];
    const xj = poly[2 * j];
    const zj = poly[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/**
 * Broken blocks over a foot's ground: on a jittered grid `spacing` apart inside the outline, wherever the bake's
 * ground stands over `above`, each set into it so it stands about `rise` metres proud of it (fallen blocks at a
 * stack's foot; the broken surface of a low rock or of the 2005 heap).
 */
export function scatterBlocks(ctx: IslandContext, seed: number, foot: number[], spacing: number, size: [number, number], rise: [number, number], above: number, out: Arrays, within?: (x: number, z: number) => boolean): number {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < foot.length; i += 2) {
    x0 = Math.min(x0, foot[i]); x1 = Math.max(x1, foot[i]);
    z0 = Math.min(z0, foot[i + 1]); z1 = Math.max(z1, foot[i + 1]);
  }
  const rnd = (i: number, k: number): number => ((Math.sin(seed * 0.137 + i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  let i = 0;
  let made = 0;
  for (let z = z0; z <= z1; z += spacing) {
    for (let x = x0; x <= x1; x += spacing, i++) {
      const px = x + (rnd(i, 1) - 0.5) * spacing * 0.9;
      const pz = z + (rnd(i, 2) - 0.5) * spacing * 0.9;
      if (!inOutline(foot, px, pz) || (within && !within(px, pz))) continue;
      const g = ctx.heightAt(px, pz);
      if (g < above) continue;
      const hw = size[0] + (size[1] - size[0]) * rnd(i, 3);
      const hh = (rise[0] + (rise[1] - rise[0]) * rnd(i, 4)) / 2 + 0.25;
      const ang = rnd(i, 5) * Math.PI * 2;
      const ax: [number, number] = [Math.cos(ang), Math.sin(ang)];
      const az: [number, number] = [-ax[1], ax[0]];
      addPiece(ctx, { x: px, z: pz, base: g - 0.5, hw, hh, hd: hw * (0.55 + 0.4 * rnd(i, 6)), ax, az, yaw: 0, roll: (rnd(i, 7) - 0.5) * 0.7, bedTilt: (rnd(i, 8) - 0.5) * 0.8, cuts: 2 + Math.floor(rnd(i, 9) * 3), round: 0.22, seed: seed + i * 31 }, out);
      made++;
    }
  }
  return made;
}
