// A cut of the Hallstatt bowl as the pipeline bakes it (pipeline/island_high_places.py): the engine's heightfield
// (the bed under the lake included) and four rasters on the same grid. Everything here is in the slab's frame:
// metres, y up from the lake's level, x to the right and +z toward the near edge, the origin at the slab's centre.
//
// The cuts: `bowl-village` (the default from round three: the morning's bowl less 300 m of the lake's far side,
// 3,800 x 2,400 m at 2 m, with the village inlaid at 1 m: the Inlay below; `?inlay=0` leaves it out), `village` (round two's default: the old town alone
// from the lake side, 584 x 560 m at 1 m), `village-wide` (the village from its south end to beyond the tripod with the
// wall 650 m back, 1,080 m at 1 m: whole on the lab page, cropped on the islands page), `capped` (the bowl planed
// off at 760 m above the lake, where his photograph's frame ends and the forest meets the rock), `bowl`, `town`,
// `lake`. A cap planes the ground off at a height: `capped` bakes its own (heights.json `cap_m`, also
// in heights.bin); on any other cut `?cap=<metres above the lake>` planes it at load (`?cap=0` or none: no cap).
// Under `?cap=` only this island's ground, skirts and heightAt are planed; the engine's own copy of the heights
// (ctx.heightfield, ctx.heightAt: the camera's lift and the pointer's pick) is not.
// The light's arrival (light.png): the sun's first minute on each cell's surface over the bare terrain's horizon;
// `?light=surface` loads the earlier raster, swept over the surface model (trees and roofs shading one another).
import * as THREE from 'three/webgpu';
import { maxDetail } from '../detail';

export type CutName = 'bowl-village' | 'village' | 'village-wide' | 'capped' | 'town' | 'bowl' | 'lake';
export const CUTS: CutName[] = ['bowl-village', 'village', 'village-wide', 'capped', 'bowl', 'town', 'lake'];
export const DEFAULT_CUT: CutName = 'bowl-village';
export const BASE = '/_islands/high-places';

/** How many height samples to a vertex of the drawn ground (ground.ts): its shape needs far fewer triangles than its
 *  shading, which a normal texture carries at the file's resolution. The inlay's own grid is drawn at INLAY_STEP. */
export const MESH_STEP: Record<string, number> = { 'bowl-village': 2, village: 2, 'village-wide': 2, town: 2, bowl: 2, capped: 2, lake: 2 };
export const INLAY_STEP = 2;
/** The drawn ground's step for a cut (MESH_STEP): 1, every sample, under MAX DETAIL (detail.ts). THE DETAIL RUNGS
 *  (governor.ts) leave it at MESH_STEP (October 29): the mesh is made once, and every sample on bowl-village is a second
 *  mesh of 4.4 M triangles and some 80 MB sent in one frame mid-visit, for the silhouettes alone (the light is baked
 *  per cell and the normals are the file's already), changed at once where it cannot be eased. */
export const meshStep = (name: string): number => (typeof location !== 'undefined' && maxDetail(new URLSearchParams(location.search)) ? 1 : (MESH_STEP[name] ?? 1));
/** Metres inside the inlay's edge over which its own heights and rasters take over from the cut's (0 at the edge,
 *  where the inlay's ground is exactly the cut's drawn ground, so no seam can show). */
export const INLAY_BLEND = 16;

/**
 * The drawn surface of a grid of samples laid every `step`-th sample as two triangles a quad, split from the quad's
 * second corner to its third (ground.ts's quads), over a rectangle of the slab from (x0, z0), W x D metres.
 * `at(i, j)` is the height at the drawn vertex (i, j). Returns world y at a world (x, z) (clamped to the rectangle).
 */
export function drawnSurface(gw: number, gh: number, x0: number, z0: number, W: number, D: number, at: (i: number, j: number) => number) {
  return (x: number, z: number) => {
    const fi = Math.min(gw - 1.0001, Math.max(0, ((x - x0) / W) * (gw - 1)));
    const fj = Math.min(gh - 1.0001, Math.max(0, ((z - z0) / D) * (gh - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const A = at(i, j), B = at(i + 1, j), C = at(i, j + 1), E = at(i + 1, j + 1);
    return a + b <= 1 ? A + (B - A) * a + (C - A) * b : E + (C - E) * (1 - a) + (B - E) * (1 - b);
  };
}

/** The village at its own detail inside a wider cut (pipeline: the cut's `inlay`, baked at 1 m into <cut>/inlay/):
 *  its own heights and rasters on its own grid over `rect`, in the cut's frame. Its edges lie on the cut's drawn
 *  mesh's lattice; within INLAY_BLEND of them its heights and rasters ease from the cut's to its own. */
export interface Inlay {
  /** world x0, z0, x1, z1 on the slab */
  rect: [number, number, number, number];
  w: number;
  h: number;
  W: number;
  D: number;
  cell: number;
  /** metres above the lake on the inlay's grid, row 0 its far edge (its own file, before any blending) */
  ground: Float32Array;
  canopy: Float32Array;
  depth: Uint8Array;
  cover: THREE.DataTexture;
  light: THREE.DataTexture;
  crown?: { normal: THREE.Texture; kind: THREE.Texture };
  /** 0 outside and on the edge, rising to 1 at INLAY_BLEND metres in */
  weight(x: number, z: number): number;
  /** the inlay's own file at a world point, bilinear */
  fineAt(x: number, z: number): number;
  /** the drawn inlay's vertex heights (INLAY_STEP), already eased into the cut's drawn ground at the edge, and
   *  the surface they draw */
  drawn: { gw: number; gh: number; y: Float32Array; at(x: number, z: number): number };
}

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
  /** the village at its own detail (bowl-village only) */
  inlay?: Inlay;
  /** the cut's own heights alone, bilinear (heightAt with no inlay) */
  coarseAt(x: number, z: number): number;
  /** the ground as drawn (ground.ts: the cut's mesh, and the inlay's inside it) */
  drawnAt(x: number, z: number): number;
}

async function pixels(url: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
  g.drawImage(bmp, 0, 0);
  return { data: g.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
}

/** One grid's files (a cut's, or its inlay's) as the island reads them. */
async function loadGrid(dir: string, q: URLSearchParams, capAsked: number | null) {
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
      // decoded off the main thread (an <img> is decoded inside the first frame that draws it), not flipped: row 0
      // is the far edge, as in the height grid
      const blob = await (await fetch(`${dir}/${file}`)).blob();
      const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
      t.flipY = false;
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
  // the town's own ground (pipeline/island_high_places_fabric.py; the village inlay only): where steep ground among the
  // houses is a garden bank or a wall's face, not the mountain's rock. Into the light texture's blue, which was free.
  // `?fabric=0` leaves it out (the rock rule everywhere, as before November 6).
  const fab = (doc as { layers?: Record<string, string> }).layers?.['fabric.png'] && q.get('fabric') !== '0'
    ? await pixels(`${dir}/fabric.png`).catch(() => null)
    : null;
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
  const capAt = doc.cap_m ?? capAsked;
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
    if (fab) lightPx[i * 4 + 2] = fab.data[i * 4];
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
  /** bilinear over the grid, at metres from its far left corner */
  const bilinear = (u: number, v: number) => {
    const fi = Math.min(w - 1.001, Math.max(0, (u / W) * (w - 1)));
    const fj = Math.min(h - 1.001, Math.max(0, (v / D) * (h - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const o = j * w + i;
    return (ground[o] * (1 - a) + ground[o + 1] * a) * (1 - b) + (ground[o + w] * (1 - a) + ground[o + w + 1] * a) * b;
  };
  return {
    doc, w, h, W, D, ground, canopy, depth, cover: tex(coverPx), light: tex(lightPx), bilinear, cap,
    planed: planedPx ? tex(planedPx) : null,
    crown: crownN && crownK ? { normal: crownN, kind: crownK } : undefined,
  };
}

export async function loadCut(name: CutName, q = new URLSearchParams(location.search)): Promise<Cut> {
  const dir = `${BASE}/${name}`;
  const asked = Number(q.get('cap') ?? 0);
  const g = await loadGrid(dir, q, Number.isFinite(asked) && asked > 0 ? asked : null);
  const { doc, w, h, W, D, ground, cap } = g;
  const coarseAt = (x: number, z: number) => g.bilinear(x + W / 2, z + D / 2);
  const step = meshStep(name);
  const cw = (w - 1) / step + 1, ch = (h - 1) / step + 1;
  const coarseDrawn = drawnSurface(cw, ch, -W / 2, -D / 2, W, D, (i, j) => ground[j * step * w + i * step]);
  // the village inlaid (`?inlay=0` leaves it out: the cut's own 2 m everywhere)
  const ind = (doc as { inlay?: { dir: string; rect: [number, number, number, number] } }).inlay;
  let inlay: Inlay | undefined;
  if (ind && q.get('inlay') !== '0') {
    const f = await loadGrid(`${dir}/${ind.dir}`, q, null);
    const [x0, z0, x1, z1] = ind.rect;
    const weight = (x: number, z: number) => {
      const d = Math.min(x - x0, x1 - x, z - z0, z1 - z);
      if (d <= 0) return 0;
      const t = Math.min(1, d / INLAY_BLEND);
      return t * t * (3 - 2 * t);
    };
    // the drawn inlay: every INLAY_STEP-th sample, eased into the cut's drawn surface at its edge
    const gw = (f.w - 1) / INLAY_STEP + 1, gh = (f.h - 1) / INLAY_STEP + 1;
    const y = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const x = x0 + ((i * INLAY_STEP) / (f.w - 1)) * f.W, z = z0 + ((j * INLAY_STEP) / (f.h - 1)) * f.D;
        const k = weight(x, z);
        const own = f.ground[j * INLAY_STEP * f.w + i * INLAY_STEP];
        y[j * gw + i] = k >= 1 ? own : coarseDrawn(x, z) * (1 - k) + own * k;
      }
    }
    inlay = {
      rect: ind.rect, w: f.w, h: f.h, W: f.W, D: f.D, cell: f.doc.cell_m[0],
      ground: f.ground, canopy: f.canopy, depth: f.depth, cover: f.cover, light: f.light, crown: f.crown,
      weight,
      fineAt: (x, z) => f.bilinear(x - x0, z - z0),
      drawn: { gw, gh, y, at: drawnSurface(gw, gh, x0, z0, f.W, f.D, (i, j) => y[j * gw + i]) },
    };
  }
  const heightAt = (x: number, z: number) => {
    const c = coarseAt(x, z);
    if (!inlay) return c;
    const k = inlay.weight(x, z);
    return k <= 0 ? c : c * (1 - k) + inlay.fineAt(x, z) * k;
  };
  const drawnAt = (x: number, z: number) => {
    if (inlay) {
      const [x0, z0, x1, z1] = inlay.rect;
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return inlay.drawn.at(x, z);
    }
    return coarseDrawn(x, z);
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
    name, doc, w, h, W, D, ground, canopy: g.canopy, depth: g.depth, cover: g.cover, light: g.light, heightAt, fromMap, toMap, bearing,
    cap, planed: g.planed, top: cap === null ? doc.max_m : Math.min(doc.max_m, cap),
    crown: g.crown, inlay, coarseAt, drawnAt,
  };
}
