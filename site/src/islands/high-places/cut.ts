// A cut of the Hallstatt bowl as the pipeline bakes it (pipeline/island_high_places.py): the engine's heightfield
// (the bed under the lake included) and four rasters on the same grid. Everything here is in the slab's frame:
// metres, y up from the lake's level, x to the right and +z toward the near edge, the origin at the slab's centre.
//
// The cuts: `village` (the default: the old town alone from the lake side, 580 x 550 m at 1 m, so that the islands
// page shows it whole under its words), `village-wide` (the village from its south end to beyond the tripod with the
// wall 650 m back, 1,080 m at 1 m: whole on the lab page, cropped on the islands page), `capped` (the bowl planed
// off at 760 m above the lake, where his photograph's frame ends and the forest meets the rock), `bowl`, `town`,
// `lake`. A cap planes the ground off at a height: `capped` bakes its own (heights.json `cap_m`, also
// in heights.bin); on any other cut `?cap=<metres above the lake>` planes it at load (`?cap=0` or none: no cap).
// Under `?cap=` only this island's ground, skirts and heightAt are planed; the engine's own copy of the heights
// (ctx.heightfield, ctx.heightAt: the camera's lift and the pointer's pick) is not.
// The light's arrival (light.png): the sun's first minute on each cell's surface over the bare terrain's horizon;
// `?light=surface` loads the earlier raster, swept over the surface model (trees and roofs shading one another).
import * as THREE from 'three/webgpu';

export type CutName = 'village' | 'village-wide' | 'capped' | 'town' | 'bowl' | 'lake';
export const CUTS: CutName[] = ['village', 'village-wide', 'capped', 'bowl', 'town', 'lake'];
export const DEFAULT_CUT: CutName = 'village';
export const BASE = '/_islands/high-places';

/** The cut an address asks for (`?cut=`) when it names one, else `fallback`, else the default (`village`). */
export function cutFrom(q: URLSearchParams, fallback?: CutName): CutName {
  const asked = q.get('cut') ?? '';
  return (CUTS as string[]).includes(asked) ? (asked as CutName) : (fallback ?? DEFAULT_CUT);
}

export interface CutDoc {
  name: string;
  says: string;
  width: number;
  height: number;
  size_m: [number, number];
  cell_m: [number, number];
  min_m: number;
  max_m: number;
  up_bearing_deg: number;
  centre_map_m: [number, number];
  /** The cut's own height cap, metres above the lake, baked into heights.bin (only `capped` has one). */
  cap_m?: number;
  sun: { from: string; step_min: number; alt_deg: number[]; az_deg: number[] };
  places: {
    vantage: { x: number; z: number; heading_deg: number; pitch_deg: number; fov_v_deg: number; eye_m: number; aspect: number };
    vantage_gps: { x: number; z: number };
    church: { x: number; z: number };
  };
}

export interface Cut {
  name: CutName;
  doc: CutDoc;
  w: number;
  h: number;
  W: number;
  D: number;
  /** metres above the lake's level, row 0 the far edge; negative under the water; never above `cap` */
  ground: Float32Array;
  /** tree height over the ground, metres (0 where the cap planed the ground off) */
  canopy: Float32Array;
  /** The height cap, metres above the lake (heights.json `cap_m`, else `?cap=`), or null: no cap. */
  cap: number | null;
  /** On the height grid, filtered like `cover`: R 255 where the cap planed the surface off (the ground stood above
   *  it), else 0. Null without a cap. */
  planed: THREE.DataTexture | null;
  /** The highest ground of the slab as drawn: doc.max_m, or the cap when lower. */
  top: number;
  /** R rock, G broadleaf, B paved, A depth (0 land, else 1 + 253 * depth / 125 m) */
  cover: THREE.DataTexture;
  /** The forest's crowns, finer than the height grid (pipeline: _crown_sheet): the crowns' facing, and R beech or
   *  spruce, G the tree's own shade, B height / 64 m. Absent on the whole-lake cut. */
  crown?: { normal: THREE.Texture; kind: THREE.Texture };
  /** R when the sun arrives over the bare terrain's horizon (v * 150 / 254 minutes after 06:00; 255 never; with
   *  `?light=surface` the surface model's own horizon), G canopy height / 64 m */
  light: THREE.DataTexture;
  depth: Uint8Array;
  heightAt(x: number, z: number): number;
  /** the island's map (metres east, north of the church's origin) to the slab's frame */
  fromMap(e: number, n: number): [number, number];
  /** the slab's frame back to the island's map */
  toMap(x: number, z: number): [number, number];
  /** a compass bearing as a unit vector on the slab (x, z) */
  bearing(deg: number): [number, number];
}

async function pixels(url: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
  g.drawImage(bmp, 0, 0);
  return { data: g.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
}

export async function loadCut(name: CutName, q = new URLSearchParams(location.search)): Promise<Cut> {
  const dir = `${BASE}/${name}`;
  const [doc, bin, can, cov, dep, lit] = await Promise.all([
    fetch(`${dir}/heights.json`).then((r) => r.json() as Promise<CutDoc>),
    fetch(`${dir}/heights.bin`).then((r) => r.arrayBuffer()),
    pixels(`${dir}/canopy.png`),
    pixels(`${dir}/cover.png`),
    pixels(`${dir}/depth.png`),
    pixels(`${dir}/${q.get('light') === 'surface' ? 'light-surface' : 'light'}.png`),
  ]);
  const sheet = async (file: string) => {
    try {
      const t = await new THREE.TextureLoader().loadAsync(`${dir}/${file}`);
      t.flipY = false; // row 0 is the far edge, as in the height grid
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    } catch {
      return null;
    }
  };
  const [crownN, crownK] = (doc as { crown_sheets?: unknown }).crown_sheets
    ? await Promise.all([sheet('crown-normal.webp'), sheet('crown-kind.webp')])
    : [null, null];
  const { width: w, height: h } = doc;
  const [W, D] = doc.size_m;
  const n = w * h;
  const raw = new Uint16Array(bin);
  const ground = new Float32Array(n);
  const canopy = new Float32Array(n);
  const depth = new Uint8Array(n);
  const coverPx = new Uint8Array(n * 4);
  const lightPx = new Uint8Array(n * 4);
  const k = (doc.max_m - doc.min_m) / 65535;
  // the cap: the cut's own (baked), else the address's; a cap at or above the highest ground planes nothing
  const asked = Number(q.get('cap') ?? 0);
  const capAt = doc.cap_m ?? (Number.isFinite(asked) && asked > 0 ? asked : null);
  const cap = capAt !== null && capAt < doc.max_m + k ? capAt : null;
  // planed: the ground stood above the cap (on a baked cap it is at the cap to within the file's step)
  const planedAbove = cap === null ? Infinity : cap - 1.5 * k - 1e-4;
  const planedPx = cap === null ? null : new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    let g = doc.min_m + raw[i] * k;
    let c = can.data[i * 4] * 0.25;
    if (g > planedAbove) {
      g = Math.min(g, cap!);
      c = 0;
      planedPx![i * 4] = 255;
      planedPx![i * 4 + 3] = 255;
    }
    ground[i] = g;
    canopy[i] = c;
    depth[i] = dep.data[i * 4];
    coverPx[i * 4] = cov.data[i * 4];
    coverPx[i * 4 + 1] = cov.data[i * 4 + 1];
    coverPx[i * 4 + 2] = cov.data[i * 4 + 2];
    coverPx[i * 4 + 3] = depth[i];
    lightPx[i * 4] = lit.data[i * 4];
    lightPx[i * 4 + 1] = Math.min(255, Math.round(c * 4));
    lightPx[i * 4 + 3] = 255;
  }
  const tex = (px: Uint8Array) => {
    const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.NoColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const heightAt = (x: number, z: number) => {
    const fi = Math.min(w - 1.001, Math.max(0, (x / W + 0.5) * (w - 1)));
    const fj = Math.min(h - 1.001, Math.max(0, (z / D + 0.5) * (h - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const o = j * w + i;
    return (ground[o] * (1 - a) + ground[o + 1] * a) * (1 - b) + (ground[o + w] * (1 - a) + ground[o + w + 1] * a) * b;
  };
  const up = THREE.MathUtils.degToRad(doc.up_bearing_deg);
  const fx = Math.sin(up), fy = Math.cos(up), rx = Math.cos(up), ry = -Math.sin(up);
  const fromMap = (e: number, nn: number): [number, number] => {
    const dx = e - doc.centre_map_m[0], dy = nn - doc.centre_map_m[1];
    return [dx * rx + dy * ry, -(dx * fx + dy * fy)];
  };
  const bearing = (deg: number): [number, number] => {
    const b = THREE.MathUtils.degToRad(deg);
    const e = Math.sin(b), nn = Math.cos(b);
    return [e * rx + nn * ry, -(e * fx + nn * fy)];
  };
  const toMap = (x: number, z: number): [number, number] => {
    const along = -z; // toward the far edge
    return [doc.centre_map_m[0] + x * rx + along * fx, doc.centre_map_m[1] + x * ry + along * fy];
  };
  return {
    name, doc, w, h, W, D, ground, canopy, depth, cover: tex(coverPx), light: tex(lightPx), heightAt, fromMap, toMap, bearing,
    cap, planed: planedPx ? tex(planedPx) : null, top: cap === null ? doc.max_m : Math.min(doc.max_m, cap),
    crown: crownN && crownK ? { normal: crownN, kind: crownK } : undefined,
  };
}
