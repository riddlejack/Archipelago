// Shelter: how much of the open sky each point of the stone cannot see, reckoned once when the model is built and
// kept as one number per vertex (Part.soot, types.ts). The travertine reads it twice (materials.ts): as ambient
// occlusion, so that the sky's light falls off where masses meet (a pilaster against its wall, a balcony over a
// window, the wall at the ground), and as where the rain does not reach, which is where travertine goes black.
//
// HOW. Everything that can stand in the way is set into a grid of cells 0.4 m across (a bit each). From each
// vertex twelve rays go out over its surface, four steep and eight shallow, and are walked a few metres through the
// grid; a ray that meets stone counts, the more the nearer. It is geometry only, not light: there is no sun in it.
// Pieces set down many times (a pilaster, a column, a figure) are reckoned once on their own, in a finer grid, with
// the wall they stand against given as a rule.
//
// It is a vertex's number, so it is only as fine as the mesh: the walls are cut to cells of about 2.4 by 1.7 m for
// it (basilica-kit.ts ribbon), and a moulding carries it on its profile. NOT COVERED here: the dome's drum and the
// colonnade (pieces set down many times, which one number per vertex cannot tell apart); the material reckons them
// from their plans instead (materials.ts, colonnadeOpen and drumOpen).
//
// THE GROUND'S SHELTER (round two, October 8). Under the palm hour's overcast the sky is most of the light, so what
// stands on the paving darkens it: the foot of every wall, the streets and courts between the neighbours, the paving
// before the colonnade, round the obelisk, the lamp standards, the fountains' basins and every bollard. Two rasters in
// the engine's world frame (x metres north of the axis, z metres east along it, from the slab's centre), filled once
// when the basilica is reckoned (its parts are what bakeShelter is given; the neighbours, the colonnade and the
// square's objects are read from their plans):
//  - COARSE, 1 m over the whole slab. What stands at each cell (the neighbours at their LiDAR eaves, the colonnade's
//    band at its terrace, the basilica's own vertices, the obelisk's die and shaft), then from each open cell the
//    horizon in eight directions out to 40 m. Channel 0: the share of an overcast sky (CIE, brighter overhead) a
//    level surface there still sees. Channel 1: the same for an upright wall standing just behind the cell, with the
//    wall's own building left out (a direction that meets stone within 2.5 m is not counted): how open the street or
//    court is that the wall looks onto.
//  - FINE, 0.25 m over the square: the contact of the small things the coarse cells cannot hold (the bollards, the
//    lamp standards' blocks, the fountains' basins, the obelisk's platform), as the share of the sky each one leaves.
// Geometry only, like the rest of this file; how dark it reads is the material's (materials.ts).
//
// THE NEIGHBOURS' PLASTER (round two, October 8). One colour per mapped mass, kept by whoever builds the neighbours
// (PLASTER, below: the mass's id to its plaster as photographed) and painted into a third raster on the coarse cells,
// each mass's outline less its courts, when the ground is baked; the plaster reads it a metre inside its own wall
// (materials.ts). A raster, not a vertex attribute, because def.ts hands the engine only the attributes it knows.

import { AXIS_BEARING, SLAB, bearing } from './frame';
import { MAP_MASSES } from './context-map';
import { BAY, C, LEVELS, R, U_E4 } from './colonnade-plan';
import { OVAL_RIM_Y, groundY } from './levels';
import { FOUNTAINS } from './square';
import { MAP_BOLLARDS, MAP_LAMPS } from './square-map';
import type { Part } from './types';

/** A grid of bits over a box. */
class Cells {
  readonly n: [number, number, number];
  readonly bits: Uint8Array;
  constructor(readonly min: [number, number, number], max: [number, number, number], readonly cell: number) {
    this.n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((max[k] - min[k]) / cell))) as [number, number, number];
    this.bits = new Uint8Array(Math.ceil((this.n[0] * this.n[1] * this.n[2]) / 8));
  }
  private at(x: number, y: number, z: number): number {
    const i = Math.floor((x - this.min[0]) / this.cell), j = Math.floor((y - this.min[1]) / this.cell), k = Math.floor((z - this.min[2]) / this.cell);
    if (i < 0 || j < 0 || k < 0 || i >= this.n[0] || j >= this.n[1] || k >= this.n[2]) return -1;
    return (j * this.n[2] + k) * this.n[0] + i;
  }
  set(x: number, y: number, z: number): void {
    const q = this.at(x, y, z);
    if (q >= 0) this.bits[q >> 3] |= 1 << (q & 7);
  }
  has = (x: number, y: number, z: number): boolean => {
    const q = this.at(x, y, z);
    return q >= 0 && (this.bits[q >> 3] & (1 << (q & 7))) !== 0;
  };
  /** Every triangle of a mesh, through a 4x4 matrix when one is given (sixteen numbers from `at` in `m`). */
  add(p: Float32Array, idx: Uint32Array, m?: ArrayLike<number>, at = 0): void {
    const step = this.cell * 0.7;
    const P = (v: number): [number, number, number] => {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      return m ? [m[at] * x + m[at + 4] * y + m[at + 8] * z + m[at + 12], m[at + 1] * x + m[at + 5] * y + m[at + 9] * z + m[at + 13], m[at + 2] * x + m[at + 6] * y + m[at + 10] * z + m[at + 14]] : [x, y, z];
    };
    for (let t = 0; t < idx.length; t += 3) {
      const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
      const e = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
      const n = Math.max(1, Math.ceil(e / step));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, w = j / n;
        this.set(a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * w, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * w, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * w);
      }
    }
  }
}

/** Twelve ways out over a surface whose normal is z: x, y, z and the weight (the cosine). */
const WAYS: [number, number, number, number][] = [];
for (let k = 0; k < 4; k++) WAYS.push([Math.cos((k + 0.5) * 1.5708) * 0.5, Math.sin((k + 0.5) * 1.5708) * 0.5, 0.866, 0.866]);
for (let k = 0; k < 8; k++) WAYS.push([Math.cos(k * 0.7854) * 0.906, Math.sin(k * 0.7854) * 0.906, 0.423, 0.423]);
const WEIGHT = WAYS.reduce((s, w) => s + w[3], 0);

type Solid = (x: number, y: number, z: number) => boolean;

/** The shelter of each vertex: 0 open to the sky all round, 1 shut in. */
function shelterOf(p: Float32Array, nrm: Float32Array, solid: Solid, cell: number, reach: number): Float32Array {
  const out = new Float32Array(p.length / 3);
  for (let v = 0; v < out.length; v++) {
    const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    // two directions along the surface
    let ax = 0, ay = 1, az = 0;
    if (Math.abs(ny) > 0.9) { ax = 1; ay = 0; }
    let sx = ny * az - nz * ay, sy = nz * ax - nx * az, sz = nx * ay - ny * ax;
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    const tx = ny * sz - nz * sy, ty = nz * sx - nx * sz, tz = nx * sy - ny * sx;
    const ox = p[v * 3] + nx * cell * 0.75, oy = p[v * 3 + 1] + ny * cell * 0.75, oz = p[v * 3 + 2] + nz * cell * 0.75;
    let shut = 0;
    for (const [dx, dy, dz, w] of WAYS) {
      const rx = sx * dx + tx * dy + nx * dz, ry = sy * dx + ty * dy + ny * dz, rz = sz * dx + tz * dy + nz * dz;
      for (let t = cell * 1.25; t <= reach; t += cell) {
        if (solid(ox + rx * t, oy + ry * t, oz + rz * t)) { shut += w * (1 - (t - cell) / reach); break; }
      }
    }
    out[v] = Math.min(1, (shut / WEIGHT) * 1.35);
  }
  return out;
}

function bounds(ps: Float32Array[], pad: number): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of ps) for (let q = 0; q < p.length; q++) { const k = q % 3; if (p[q] < min[k]) min[k] = p[q]; if (p[q] > max[k]) max[k] = p[q]; }
  return { min: [min[0] - pad, min[1] - pad, min[2] - pad], max: [max[0] + pad, max[1] + pad, max[2] + pad] };
}

/** What a piece that is set down many times stands against, in its own frame (true where there is stone). */
export type Against = (x: number, y: number, z: number) => boolean;

/** Reckons the shelter of a group of parts that stand together (a building), in the island's frame, and writes it
 *  into each travertine part's `soot`. The parts set down many times are reckoned on their own (`against` gives,
 *  by a part's name, what stands behind or under it); they still stand in the others' way. `ground` is the level
 *  of the ground at (x, z): everything under it is solid. */
export function bakeShelter(parts: Part[], ground: (x: number, z: number) => number, against: (name: string) => Against | undefined): void {
  const fixed = parts.filter((q) => !q.instances), stone = (q: Part) => q.material === 'travertine';
  const receivers = fixed.filter(stone);
  if (receivers.length) {
    const cell = 0.4, reach = 3.4;
    const b = bounds(receivers.map((q) => q.positions), reach + 1);
    const cells = new Cells(b.min, b.max, cell);
    // (the roofs' great flat sheets are left out: nothing of stone looks up at them from near)
    for (const q of fixed) if (q.material === 'travertine' || q.material === 'opening') cells.add(q.positions, q.indices);
    for (const q of parts) if (q.instances && stone(q) && q.indices.length < 9000) for (let k = 0; k < q.instances.length; k += 16) cells.add(q.positions, q.indices, q.instances, k);
    const low = b.min[1] + 30;
    const solid: Solid = (x, y, z) => cells.has(x, y, z) || (y < low && y < ground(x, z) - 0.05);
    for (const q of receivers) q.soot = shelterOf(q.positions, q.normals, solid, cell, reach);
  }
  for (const q of parts) if (q.instances && stone(q)) bakeAlone(q, against(q.name));
  bakeGround(parts);
}

/** The shelter of one piece on its own, in its own frame, at the size it is set down (its first instance's). */
export function bakeAlone(part: Part, against?: Against): void {
  const m = part.instances, scale = m ? Math.hypot(m[0], m[1], m[2]) || 1 : 1;
  const cell = 0.12 / scale, reach = 1.3 / scale;
  const b = bounds([part.positions], reach + cell);
  const cells = new Cells(b.min, b.max, cell);
  cells.add(part.positions, part.indices);
  const solid: Solid = against ? (x, y, z) => cells.has(x, y, z) || against(x, y, z) : cells.has;
  part.soot = shelterOf(part.positions, part.normals, solid, cell, reach);
}

// --- the ground's shelter ------------------------------------------------------------------------------------------------

/** The coarse raster: 1 m cells over the slab, x across (world x from -128), z along (world z from -275). */
export const COARSE = { cell: 1, x0: -(SLAB.s1 - SLAB.s0) / 2, z0: -(SLAB.a1 - SLAB.a0) / 2, nx: SLAB.s1 - SLAB.s0, nz: SLAB.a1 - SLAB.a0 } as const;
/** The fine raster: 0.25 m cells over the square (the oval, the fountains, the mouth and the straight square's foot). */
export const FINE = { cell: 0.25, x0: -112, z0: -12, nx: 896, nz: 1152 } as const;
/** The rasters' texels, RGBA bytes (coarse: R the level surface's share of the sky, G the upright wall's; fine: R),
 *  255 where nothing has been reckoned, so a material that reads them before the bake (or without the basilica, under
 *  ?only=) sees open sky. Filled in place by bakeGround; `baked` then calls each listener (the material's textures). */
export const GROUND = {
  coarse: new Uint8Array(COARSE.nx * COARSE.nz * 4).fill(255),
  fine: new Uint8Array(FINE.nx * FINE.nz * 4).fill(255),
  baked: [] as (() => void)[],
  ms: 0,
};

/** The neighbours' plaster: a mapped mass's id (context-map.ts `id`) to its colour AS PHOTOGRAPHED under the palm
 *  morning's overcast, sRGB 0xRRGGBB (materials.ts turns it into albedo by one gain). Set by the neighbours' builder
 *  before the basilica is reckoned (buildIsland builds the context first). */
export const PLASTER = new Map<string, number>();
/** A mass with no entry, and everything that is not a mass: the palace at the square's mouth in DSC_7086 (-009, the
 *  walls between its windows at 2040,410,18,40, 2125,470,15,20 and 2185,410,12,30 of the 2200 px rendition). */
export const PLASTER_DEFAULT = 0xa89882;
/** The plaster raster's bytes (RGBA, the coarse cells): the colour of the mass standing on each cell. */
export const PLASTER_CELLS = (() => {
  const a = new Uint8Array(COARSE.nx * COARSE.nz * 4);
  for (let k = 0; k < a.length; k += 4) { a[k] = PLASTER_DEFAULT >> 16; a[k + 1] = (PLASTER_DEFAULT >> 8) & 255; a[k + 2] = PLASTER_DEFAULT & 255; a[k + 3] = 255; }
  return a;
})();

/** Island frame (x east, z south) to the engine's world (x north of the axis, z east along it from the slab's centre). */
const [AX, AZ] = bearing(AXIS_BEARING);
const MID_A = (SLAB.a0 + SLAB.a1) / 2, MID_S = (SLAB.s0 + SLAB.s1) / 2;
const toWorld = (x: number, z: number): [number, number] => [MID_S - (z * AX - x * AZ), x * AX + z * AZ - MID_A];
const siteToWorld = (along: number, south: number): [number, number] => [MID_S - south, along - MID_A];

/** The share of a uniform-luminance CIE overcast sky (1 + 2 sin el) a level surface sees above a horizon at
 *  elevation e (sin e = s), and an upright one facing that way: each 1 with no horizon. */
const LEVEL_K = 7 / 6;
const levelOpen = (s: number) => (LEVEL_K - (s * s) / 2 - (2 * s * s * s) / 3) / LEVEL_K;
const uprightOpen = (s: number) => {
  // the integral of (1 + 2 sin el) cos^2 el from the horizon up, over its value from 0 (pi/4 + 2/3)
  const e = Math.asin(Math.min(1, Math.max(0, s))), c = Math.cos(e);
  const f = (a: number, ca: number, sa: number) => a / 2 + (sa * ca) / 2 + (2 / 3) * (1 - ca * ca * ca);
  return 1 - f(e, c, s) / f(Math.PI / 2, 0, 1);
};

/** What stands on each coarse cell (metres, absolute; -Infinity where it is open paving), and the paving's level. */
function standing(parts: Part[]): { top: Float32Array; floor: Float32Array } {
  const { nx, nz, x0, z0 } = COARSE;
  const top = new Float32Array(nx * nz).fill(-Infinity), floor = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) floor[j * nx + i] = groundY(z0 + j + 0.5 + MID_A, MID_S - (x0 + i + 0.5));
  const raise = (i: number, j: number, y: number) => {
    if (i >= 0 && j >= 0 && i < nx && j < nz && y > top[j * nx + i]) top[j * nx + i] = y;
  };
  // the neighbours: each outline less its courts, at its eave (the LiDAR's, else the mean ground plus its height)
  for (const b of MAP_MASSES) {
    const v = b.v;
    let a0 = Infinity, a1 = -Infinity, s0 = Infinity, s1 = -Infinity, g = 0;
    for (let k = 0; k < v.length; k += 2) { a0 = Math.min(a0, v[k]); a1 = Math.max(a1, v[k]); s0 = Math.min(s0, v[k + 1]); s1 = Math.max(s1, v[k + 1]); g += groundY(v[k], v[k + 1]); }
    const y = b.eave ?? g / (v.length / 2) + b.h;
    const tint = PLASTER.get(b.id) ?? PLASTER_DEFAULT;
    for (let s = Math.floor(s0); s <= s1; s++) for (let a = Math.floor(a0); a <= a1; a++) {
      const pa = a + 0.5, ps = s + 0.5;
      let inside = false;
      b.rings.forEach((ring, r) => { if (inRing(pa, ps, v, ring)) inside = r === 0 ? true : false; });
      if (!inside) continue;
      const [x, z] = siteToWorld(pa, ps);
      const i = Math.floor(x - x0), j = Math.floor(z - z0);
      raise(i, j, y);
      if (i >= 0 && j >= 0 && i < nx && j < nz) {
        const o = (j * nx + i) * 4;
        PLASTER_CELLS[o] = tint >> 16; PLASTER_CELLS[o + 1] = (tint >> 8) & 255; PLASTER_CELLS[o + 2] = tint & 255;
      }
    }
  }
  // the colonnade: both arms between the first row's face and the fourth's back, at the terrace
  const terrace = OVAL_RIM_Y + LEVELS.terrace, end = Math.cos(U_E4 * BAY);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const along = z0 + j + 0.5 + MID_A, south = MID_S - (x0 + i + 0.5);
    for (const sg of [1, -1]) {
      const rs = sg * south - C, rho = Math.hypot(along, rs);
      if (rho > R[0] - 0.8 && rho < R[3] + 0.8 && rs / rho > end) raise(i, j, terrace);
    }
  }
  // the basilica, the façade and the corridors: every vertex of what was reckoned (their walls are cut fine)
  for (const q of parts) {
    if (q.instances) continue;
    const p = q.positions;
    for (let k = 0; k < p.length; k += 3) {
      const [x, z] = toWorld(p[k], p[k + 2]);
      raise(Math.floor(x - x0), Math.floor(z - z0), p[k + 1]);
    }
  }
  // the obelisk: its die, and its shaft over it
  const [ox, oz] = siteToWorld(0, 0);
  for (let dj = -2; dj <= 1; dj++) for (let di = -2; di <= 1; di++) raise(Math.floor(ox - x0) + di, Math.floor(oz - z0) + dj, 8.25);
  for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) raise(Math.floor(ox - x0) + di, Math.floor(oz - z0) + dj, 33.6);
  // a cell that stands no more than 0.3 m over its paving is paving (a kerb, a step's nosing)
  for (let k = 0; k < top.length; k++) if (top[k] < floor[k] + 0.3) top[k] = -Infinity;
  return { top, floor };
}

/** Steps out from a cell (metres): fine near, coarser far, to 40 m. */
const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6.5, 8, 10, 12.5, 15.5, 19, 23.5, 29, 35, 40];
const DIRS = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as [number, number]);

/** Fills GROUND from the parts reckoned and the plans. Called once the basilica is reckoned (bakeShelter). */
export function bakeGround(parts: Part[]): void {
  const t0 = typeof performance === 'undefined' ? 0 : performance.now();
  const { nx, nz } = COARSE;
  const { top, floor } = standing(parts);
  const out = GROUND.coarse;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const c = j * nx + i, o = c * 4;
    if (top[c] > -Infinity) { out[o] = 255; out[o + 1] = 255; continue; }
    const g = floor[c];
    let level = 0, upright = 0, counted = 0;
    for (const [dx, dz] of DIRS) {
      let best = 0, near = Infinity;
      for (const t of STEPS) {
        const ii = Math.floor(i + 0.5 + dx * t), jj = Math.floor(j + 0.5 + dz * t);
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) break;
        const h = top[jj * nx + ii] - g;
        if (h > 0) { if (near === Infinity) near = t; const tan = h / t; if (tan > best) best = tan; }
      }
      const s = best / Math.sqrt(1 + best * best);
      level += levelOpen(s);
      if (near > 2.5) { upright += uprightOpen(s); counted++; }
    }
    out[o] = Math.round((level / DIRS.length) * 255);
    out[o + 1] = Math.round((counted ? upright / counted : 1) * 255);
  }
  // the fine raster: each small thing as a round post of radius r and height h on the paving; the share of the sky a
  // level surface at distance d from its side still sees, multiplied over every post near enough
  const fine = GROUND.fine, F = FINE;
  const post = (x: number, z: number, r: number, h: number) => {
    const reach = Math.min(3 * h, r + 6);
    const i0 = Math.max(0, Math.floor((x - reach - F.x0) / F.cell)), i1 = Math.min(F.nx - 1, Math.ceil((x + reach - F.x0) / F.cell));
    const j0 = Math.max(0, Math.floor((z - reach - F.z0) / F.cell)), j1 = Math.min(F.nz - 1, Math.ceil((z + reach - F.z0) / F.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(F.x0 + (i + 0.5) * F.cell - x, F.z0 + (j + 0.5) * F.cell - z) - r;
      if (d < 0 || d > reach) continue;
      // the post's width seen from there, as a share of the round, times how much of the sky's weight lies below its top
      const width = Math.asin(Math.min(1, r / (r + d))) / Math.PI;
      const s = h / Math.hypot(h, d);
      const shut = width * (1 - levelOpen(s)) * 2;
      const o = (j * F.nx + i) * 4;
      fine[o] = Math.max(115, Math.round(fine[o] * Math.max(0, 1 - shut)));
    }
  };
  for (let k = 0; k < MAP_BOLLARDS.length; k += 2) { const [x, z] = toWorld(MAP_BOLLARDS[k], MAP_BOLLARDS[k + 1]); post(x, z, 0.26, 0.95); }
  for (let k = 0; k < MAP_LAMPS.length; k += 2) { const [x, z] = toWorld(MAP_LAMPS[k], MAP_LAMPS[k + 1]); post(x, z, 1.15, 1.9); }
  for (const [a, s] of Object.values(FOUNTAINS)) { const [x, z] = siteToWorld(a, s); post(x, z, 4.8, 0.9); }
  { const [x, z] = siteToWorld(0, 0); post(x, z, 5.6, 0.55); post(x, z, 2.4, 8.25); }
  GROUND.ms = (typeof performance === 'undefined' ? 0 : performance.now()) - t0;
  for (const f of GROUND.baked) f();
}

/** Whether (a, s) lies inside one ring of an outline (even-odd). */
function inRing(a: number, s: number, v: readonly number[], ring: readonly number[]): boolean {
  let c = false;
  for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
    const i = ring[k] * 2, j = ring[l] * 2;
    if (v[i + 1] > s !== v[j + 1] > s && a < v[i] + ((s - v[i + 1]) * (v[j] - v[i])) / (v[j + 1] - v[i + 1])) c = !c;
  }
  return c;
}
