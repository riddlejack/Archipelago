// What the sled team needs to know of the ground it crosses: where snow lies on the lake and where the ice is
// bare, as the ground draws it (ground.ts lakeCover, without its fraying), on the CPU and as a node; and a loose
// sheet lying just over the ground for whatever is drawn onto it (the headlamp's light).
//
// One rule for everything of the team (its line, the sled's disc, the lamp's pool and the wake's marks): the lake's
// snow is the depth the ground draws, seen as snow from 2 mm and wholly from 16 mm; land is all snow. On the 66 m
// cut (and inside a grown cut's inset) the depth is the cut's own raster (terrain.lakeTex, shore.ts shapeLake); round
// the inset it is the grown lake raster's (terrain.ts Outer: grow-lake.bin's snow byte, the whole depth on the ice).
// (Until round four this read the meta raster's fourth channel, an older rule that put the resting sled on snow where
// the ground draws bare black ice.)
import * as THREE from 'three/webgpu';
import { abs, clamp, max, select, smoothstep, step, texture, vec2 } from 'three/tsl';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** ground.ts lakeCover: the lake's snow is seen from this depth (m) and wholly from the next */
const SEEN_FROM = 0.002;
const WHOLLY = 0.016;
const cover = (depth: number): number => {
  const e = Math.min(1, Math.max(0, (depth - SEEN_FROM) / (WHOLLY - SEEN_FROM)));
  return e * e * (3 - 2 * e);
};

/** How much of a cut's own ground (the 66 m cut, or a grown cut's inset, in its own frame) is snow, per raster cell,
 *  bilinear between them. */
function ownSnow(t: Terrain): (x: number, z: number) => number {
  const { n, size, meta } = t;
  const lake = t.lakeTex.image.data as unknown as Uint16Array;
  const half = size / 2, cell = size / (n - 1);
  const grid = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) grid[i] = meta[i * 4] > 128 ? 1 : cover(THREE.DataUtils.fromHalfFloat(lake[i * 4]));
  return (x, z) => {
    const fc = Math.min(n - 1.001, Math.max(0, (x + half) / cell)), fr = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const c0 = Math.floor(fc), r0 = Math.floor(fr), tc = fc - c0, tr = fr - r0, i = r0 * n + c0;
    return (grid[i] * (1 - tc) + grid[i + 1] * tc) * (1 - tr) + (grid[i + n] * (1 - tc) + grid[i + n + 1] * tc) * tr;
  };
}

/** How much of the ground at a slab point (x, z) is snow as the ground draws it: 0 bare ice .. 1 snow; land is all
 *  snow. On a grown cut, the inset's own inside it and the grown rasters round it. */
export function snowAt(terrain: Terrain): (x: number, z: number) => number {
  const O = terrain.outer;
  if (!O) return ownSnow(terrain);
  const inset = ownSnow(O.inset);
  const [ax, az] = O.at;
  return (x, z) => {
    if (O.insideInset(x, z)) return inset(x - ax, z - az);
    return O.shoreAt(x, z) > 0 ? 1 : cover(O.snowAt(x, z));
  };
}

/** The 66 m cut's (or an inset's) rule at a point of its own frame, in a material. */
function ownSnowNode(t: Terrain, xz: N): N {
  const n = t.n;
  const uvM = clamp(xz.div(t.size).add(0.5), 0, 1).mul((n - 1) / n).add(0.5 / n);
  const land = smoothstep(0.499, 0.507, texture(t.metaTex, uvM).x);
  return max(land, smoothstep(SEEN_FROM, WHOLLY, texture(t.lakeTex, uvM).x));
}

/** The same at a world x, z in a material. (Round the inset of a grown cut, the lake raster's shore and snow: the
 *  team keeps to the ice, where the band's finer shore adds nothing.) */
export function snowNode(terrain: Terrain, xz: N): N {
  const O = terrain.outer;
  if (!O) return ownSnowNode(terrain, xz);
  const at = vec2(O.at[0], O.at[1]);
  const rel = xz.sub(at).toVar();
  const inside = max(abs(rel.x), abs(rel.y)).lessThanEqual(O.inset.size / 2);
  const nL = O.doc.lake.n;
  const L = texture(O.lake, clamp(xz.div(O.doc.size_m).add(0.5), 0, 1).mul((nL - 1) / nL).add(0.5 / nL)).toVar();
  // (ground.ts outerRasters: the lake's snow where the shore distance is not above zero)
  const round = max(smoothstep(-0.2, 0.3, L.x), smoothstep(SEEN_FROM, WHOLLY, L.z.mul(step(L.x, 0))));
  return select(inside, ownSnowNode(O.inset, rel), round);
}

export interface Sheet {
  geometry: THREE.BufferGeometry;
  triangles: number;
}

/**
 * A coarse sheet over the slab wherever `wanted(x, z)` says, lying on the ground's high points: each of its
 * corners stands at the highest ground within a cell's diagonal of it, so the ground never comes through it,
 * and over the lake's flat ice it lies within a few centimetres. What is drawn on it reads the world's x and z.
 * `box` (x0, z0, x1, z1), if given, holds every cell that is wanted: only those are asked (on a grown slab of 700 m
 * the whole square is 310,000 cells).
 */
export function groundSheet(terrain: Terrain, cellM: number, lift: number, wanted: (x: number, z: number) => boolean, box?: [number, number, number, number]): Sheet {
  const half = terrain.size / 2;
  const cells = Math.round(terrain.size / cellM);
  const cell = terrain.size / cells;
  const reach = cell * Math.SQRT2;
  const STEP = 0.3;
  const k = Math.ceil(reach / STEP);
  const index = new Int32Array((cells + 1) * (cells + 1)).fill(-1);
  const pos: number[] = [], idx: number[] = [];
  const corner = (i: number, j: number) => {
    const o = j * (cells + 1) + i;
    if (index[o] >= 0) return index[o];
    const x = -half + i * cell, z = -half + j * cell;
    let top = -1e9;
    for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) {
      if (a * a + b * b > (k + 0.5) * (k + 0.5)) continue;
      const px = Math.min(half, Math.max(-half, x + a * STEP)), pz = Math.min(half, Math.max(-half, z + b * STEP));
      top = Math.max(top, terrain.heightAt(px, pz));
    }
    pos.push(x, top + lift, z);
    return (index[o] = pos.length / 3 - 1);
  };
  // (the cells in the same order whether or not a box is given, so the sheet is the same sheet)
  const range = (lo: number, hi: number): [number, number] =>
    [Math.max(0, Math.floor((lo + half) / cell) - 1), Math.min(cells - 1, Math.ceil((hi + half) / cell) + 1)];
  const [i0, i1] = box ? range(box[0], box[2]) : [0, cells - 1];
  const [j0, j1] = box ? range(box[1], box[3]) : [0, cells - 1];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!wanted(-half + (i + 0.5) * cell, -half + (j + 0.5) * cell)) continue;
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
    idx.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  return { geometry, triangles: idx.length / 3 };
}
