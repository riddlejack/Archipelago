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
import { loadStreetMesh, streetLattice, streetMeshOn, type StreetMeshData } from './street-mesh-data';

export type CutName = 'bowl-village' | 'village' | 'village-wide' | 'capped' | 'town' | 'bowl' | 'lake';
export const CUTS: CutName[] = ['bowl-village', 'village', 'village-wide', 'capped', 'bowl', 'town', 'lake'];
export const DEFAULT_CUT: CutName = 'bowl-village';
export const BASE = '/_islands/high-places';

/** How many height samples to a vertex of the drawn ground (ground.ts): its shape needs far fewer triangles than its
 *  shading, which a normal texture carries at the file's resolution. The inlay's own grid is drawn at INLAY_STEP. */
export const MESH_STEP: Record<string, number> = { 'bowl-village': 2, village: 2, 'village-wide': 2, town: 2, bowl: 2, capped: 2, lake: 2 };
export const INLAY_STEP = 2;
/** THE BANKS (November 6, N55 after the proxy's walk: grey teeth on the bank under Gosaumühlstraße by his stair, and
 *  the houses' feet). The inlay's 2 m quads are drawn where they fit its 1 m survey and at 1 m where they do not: a
 *  quad whose nine samples stand more than REFINE_M off its two triangles (split along whichever diagonal fits its
 *  middle sample better) is drawn as four 1 m quads, each split along the diagonal whose ends differ least (the one
 *  that runs along the contour), and a 2 m quad beside one is drawn as a fan round its own middle sample through its
 *  split edges' midpoints, so no crack opens. The bank below the lane drops 8 to 9 m in 3 to 4 m along a line at 45
 *  degrees to the grid: 2 m triangles split across that line bridged the lane's edge to the bank's foot, and the
 *  lane's paving and the wall's code, read at the pixel's xz, lay on those bridging faces as grey teeth. About 2,900
 *  of the 55,500 dry quads are refined (+about 30 k triangles). `?banks=0`: every quad at 2 m, split as before. */
export const REFINE_M = 0.2;
export const banksOn = (q: URLSearchParams) => q.get('banks') !== '0';
/** THE STREETS' MATERIALS (November 7, his E3: "these streets aren't real streets. They're just kind of bland patches
 *  of gravel"): material.png beside roads.png (pipeline/island_high_places_streets.py), R its code (1 asphalt, 2 setts,
 *  3 slabs, 4 fine gravel, 5 earth, 6 stairs), G the paved ground beside the streets as a signed distance. Into the
 *  surface texture's B as an ordered kind (PAVING_KIND: neighbours in the order blend into each other between the
 *  samples) and A. `?material=0`: one grey for every street, the gravel yard round every house, as before. */
export const materialOn = (q: URLSearchParams) => q.get('material') !== '0';
/** material.png's code to the kind the ground draws: 0 setts, 1 stone slabs (and stairs), 2 asphalt, 3 gravel, 4 earth */
export const PAVING_KIND = [2, 2, 0, 1, 3, 4, 1, 2, 2];

/** The inlay's drawn surface where the banks are on: its 1 m vertex heights (eased into the cut's at its edge), and
 *  per 2 m quad whether it is drawn at 1 m and which diagonal splits it. */
export interface FineTopology {
  /** vertices: every 1 m sample, w x h, row 0 the far edge */
  w: number;
  h: number;
  y: Float32Array;
  /** per 2 m quad (qw x qh): 1 drawn as four 1 m quads */
  refined: Uint8Array;
  /** per 2 m quad: 1 split from its first corner to its fourth (a-e), 0 from its second to its third (b-c) */
  diag: Uint8Array;
  qw: number;
  qh: number;
  /** triangles (vertex indices into the w x h grid) of the quads `keep` keeps (all by default) */
  indices(keep?: (qi: number, qj: number) => boolean): Uint32Array;
  /** the surface they draw, at grid coordinates (fx, fz in samples from the far left corner) */
  at(fx: number, fz: number): number;
}

/** The fine topology of a 1 m grid (cut.ts THE BANKS): `y` its heights, w x h, both odd. */
export function fineTopology(w: number, h: number, y: Float32Array, refineM = REFINE_M, where?: (qi: number, qj: number) => boolean,
  force?: (qi: number, qj: number) => boolean): FineTopology {
  const qw = (w - 1) / 2, qh = (h - 1) / 2;
  const refined = new Uint8Array(qw * qh), diag = new Uint8Array(qw * qh);
  const Y = (i: number, j: number) => y[j * w + i];
  for (let qj = 0; qj < qh; qj++) {
    for (let qi = 0; qi < qw; qi++) {
      const i = qi * 2, j = qj * 2;
      const A = Y(i, j), B = Y(i + 2, j), C = Y(i, j + 2), E = Y(i + 2, j + 2), M = Y(i + 1, j + 1);
      const offBC = Math.abs(M - (B + C) / 2), offAE = Math.abs(M - (A + E) / 2);
      const ae = offAE < offBC ? 1 : 0;
      diag[qj * qw + qi] = ae;
      const mid = Math.max(Math.abs(Y(i + 1, j) - (A + B) / 2), Math.abs(Y(i + 1, j + 2) - (C + E) / 2),
        Math.abs(Y(i, j + 1) - (A + C) / 2), Math.abs(Y(i + 2, j + 1) - (B + E) / 2), ae ? offAE : offBC);
      refined[qj * qw + qi] = (mid > refineM && (!where || where(qi, qj))) || force?.(qi, qj) ? 1 : 0;
    }
  }
  const R = (qi: number, qj: number) => qi >= 0 && qj >= 0 && qi < qw && qj < qh && refined[qj * qw + qi] === 1;
  /** which of a quad's edges carry a midpoint: far (z = j), near (j + 2), left (i), right (i + 2) */
  const splits = (qi: number, qj: number) => [R(qi, qj - 1), R(qi, qj + 1), R(qi - 1, qj), R(qi + 1, qj)];
  const V = (i: number, j: number) => j * w + i;
  /** the diagonal of a 1 m quad: along whichever pair of corners differs least */
  const subAE = (i: number, j: number) => Math.abs(Y(i, j) - Y(i + 1, j + 1)) < Math.abs(Y(i + 1, j) - Y(i, j + 1));
  const quadTris = (out: number[], a: number, b: number, c: number, e: number, ae: boolean) => {
    // (counter-clockwise from above as ground.ts's quads: a c b, b c e; or a c e, a e b)
    if (ae) out.push(a, c, e, a, e, b);
    else out.push(a, c, b, b, c, e);
  };
  const quadOf = (out: number[], qi: number, qj: number) => {
    const i = qi * 2, j = qj * 2;
    if (R(qi, qj)) {
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
        const ii = i + a, jj = j + b;
        quadTris(out, V(ii, jj), V(ii + 1, jj), V(ii, jj + 1), V(ii + 1, jj + 1), subAE(ii, jj));
      }
      return;
    }
    const [far, near, left, right] = splits(qi, qj);
    if (!far && !near && !left && !right) {
      quadTris(out, V(i, j), V(i + 2, j), V(i, j + 2), V(i + 2, j + 2), diag[qj * qw + qi] === 1);
      return;
    }
    // a fan round the middle sample, through the corners and the split edges' midpoints
    const ring: number[] = [V(i, j)];
    if (far) ring.push(V(i + 1, j));
    ring.push(V(i + 2, j));
    if (right) ring.push(V(i + 2, j + 1));
    ring.push(V(i + 2, j + 2));
    if (near) ring.push(V(i + 1, j + 2));
    ring.push(V(i, j + 2));
    if (left) ring.push(V(i, j + 1));
    const m = V(i + 1, j + 1);
    for (let k = 0; k < ring.length; k++) out.push(m, ring[(k + 1) % ring.length], ring[k]);
  };
  const indices = (keep?: (qi: number, qj: number) => boolean) => {
    const out: number[] = [];
    for (let qj = 0; qj < qh; qj++) for (let qi = 0; qi < qw; qi++) if (!keep || keep(qi, qj)) quadOf(out, qi, qj);
    return Uint32Array.from(out);
  };
  const scratch: number[] = [];
  /** the height at grid coordinates: the triangle of the quad's that holds the point (the one it is least outside of,
   *  on an edge to within rounding), by its barycentric weights */
  const at = (fx: number, fz: number) => {
    const x = Math.min(w - 1.0001, Math.max(0, fx)), z = Math.min(h - 1.0001, Math.max(0, fz));
    const qi = Math.min(qw - 1, Math.floor(x / 2)), qj = Math.min(qh - 1, Math.floor(z / 2));
    scratch.length = 0;
    quadOf(scratch, qi, qj);
    let best = 0, bestIn = -Infinity;
    for (let t = 0; t < scratch.length; t += 3) {
      const p = scratch[t], q = scratch[t + 1], r = scratch[t + 2];
      const px = p % w, pz = (p - px) / w, qx = q % w, qz = (q - qx) / w, rx = r % w, rz = (r - rx) / w;
      const d = (qz - rz) * (px - rx) + (rx - qx) * (pz - rz);
      const l1 = ((qz - rz) * (x - rx) + (rx - qx) * (z - rz)) / d;
      const l2 = ((rz - pz) * (x - rx) + (px - rx) * (z - rz)) / d;
      const l3 = 1 - l1 - l2;
      const inside = Math.min(l1, l2, l3);
      if (inside > bestIn) {
        bestIn = inside;
        best = l1 * y[p] + l2 * y[q] + l3 * y[r];
        if (inside >= 0) break;
      }
    }
    return best;
  };
  return { w, h, y, refined, diag, qw, qh, indices, at };
}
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
  /** its folder under the cut's (BASE/<cut>/<dir>), and the heights file read there (cut.ts loadCut: `?streets=0`, `?seat=0`) */
  dir: string;
  heights: string;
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
   *  the surface they draw; `fine` the 1 m topology the ground is drawn with when the banks are on (THE BANKS above;
   *  null under `?banks=0`, when the surface is the 2 m grid's) */
  drawn: { gw: number; gh: number; y: Float32Array; at(x: number, z: number): number; fine: FineTopology | null };
  /** On the inlay's 1 m grid, half floats: R the ground as drawn (metres over the lake), G the signed distance to the
   *  nearest street's edge (metres, negative on it; roads.png, pipeline/island_high_places_fabric.py; 99 where none
   *  is baked). Null under `?banks=0`. Read by the ground (the streets' crisp edge) and the houses' walls (the ground
   *  along them). */
  surface: THREE.DataTexture | null;
  /** the surface texture's B and A carry the streets' materials (THE STREETS' MATERIALS above): B the kind
   *  (PAVING_KIND), A the paved ground beside the streets' signed distance (metres, negative on it) */
  paving: boolean;
  /** the files its heights.json lists beside its heights (`layers`): read only those (`?inlay=village` has no seats.json) */
  layers: string[];
  /** the streets as their own mesh (street-mesh.ts, his morning review M13), and its surface's height at each of the
   *  grid's samples (NaN off the paving); null under `?streetmesh=0` or where none is baked */
  streets: StreetMeshData | null;
  streetY: Float32Array | null;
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
async function loadGrid(dir: string, q: URLSearchParams, capAsked: number | null, heights = 'heights.bin') {
  const [doc, bin, can, cov, dep, lit] = await Promise.all([
    fetch(`${dir}/heights.json`).then((r) => r.json() as Promise<CutDoc>),
    fetch(`${dir}/${heights}`).then((r) => (r.ok ? r : fetch(`${dir}/heights.bin`))).then((r) => r.arrayBuffer()),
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
  // (`?banks=0`: the fabric as it was baked before THE BANKS, with a wall's face along the top of every tall bank)
  const fab = (doc as { layers?: Record<string, string> }).layers?.['fabric.png'] && q.get('fabric') !== '0'
    ? await (banksOn(q) ? Promise.reject() : pixels(`${dir}/fabric-0.png`)).catch(() => pixels(`${dir}/fabric.png`)).catch(() => null)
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
  const up = THREE.MathUtils.degToRad(doc.up_bearing_deg);
  const fx = Math.sin(up), fy = Math.cos(up), rx = Math.cos(up), ry = -Math.sin(up);
  const fromMap = (e: number, nn: number): [number, number] => {
    const dx = e - doc.centre_map_m[0], dy = nn - doc.centre_map_m[1];
    return [dx * rx + dy * ry, -(dx * fx + dy * fy)];
  };
  // the village inlaid (`?inlay=0` leaves it out: the cut's own 2 m everywhere)
  // (`?inlay=village`: the village's inlay alone, as it was before the whole town was inlaid, when the cut keeps it)
  type InlayDoc = { dir: string; rect: [number, number, number, number] };
  const docs = doc as { inlay?: InlayDoc; inlay_village?: InlayDoc };
  const ind = q.get('inlay') === 'village' && docs.inlay_village ? docs.inlay_village : docs.inlay;
  let inlay: Inlay | undefined;
  if (ind && q.get('inlay') !== '0') {
    // the town's ground before its streets were levelled (`?streets=0`: the survey with the water stair's carve alone),
    // or before its houses were seated (`?seat=0`: the streets levelled, the houses' ground as the survey has it)
    // (pipeline/island_high_places_fabric.py writes both beside heights.bin; the island's own inlay has neither)
    // (THE STREETS BUILT, November 7: heights.bin's ground is fitted under the streets' own mesh; `?streetmesh=0` reads
    // heights-seated.bin, the ground before it was, and paints the streets on it as before)
    const before = q.get('streets') === '0' ? 'heights-plain.bin' : q.get('seat') === '0' ? 'heights-streets.bin' : !streetMeshOn(q) ? 'heights-seated.bin' : 'heights.bin';
    const f = await loadGrid(`${dir}/${ind.dir}`, q, null, before);
    const [x0, z0, x1, z1] = ind.rect;
    const weight = (x: number, z: number) => {
      const d = Math.min(x - x0, x1 - x, z - z0, z1 - z);
      if (d <= 0) return 0;
      const t = Math.min(1, d / INLAY_BLEND);
      return t * t * (3 - 2 * t);
    };
    // the drawn inlay: every sample, eased into the cut's drawn surface at its edge; the 2 m grid every INLAY_STEP-th
    const all = new Float32Array(f.w * f.h);
    for (let j = 0; j < f.h; j++) {
      for (let i = 0; i < f.w; i++) {
        const x = x0 + (i / (f.w - 1)) * f.W, z = z0 + (j / (f.h - 1)) * f.D;
        const k = weight(x, z);
        const own = f.ground[j * f.w + i];
        all[j * f.w + i] = k >= 1 ? own : coarseDrawn(x, z) * (1 - k) + own * k;
      }
    }
    const gw = (f.w - 1) / INLAY_STEP + 1, gh = (f.h - 1) / INLAY_STEP + 1;
    const y = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) y[j * gw + i] = all[j * INLAY_STEP * f.w + i * INLAY_STEP];
    const banks = banksOn(q) && INLAY_STEP === 2 && (f.w - 1) % 2 === 0 && (f.h - 1) % 2 === 0;
    // (THE TOWN'S OWN DETAIL, November 7: the whole town inlaid at 1 m drew the mountain's rough wall round it at 1 m too,
    // 7.8 M triangles at the opening against main's 5.0 M, and as many at tier 3. A 2 m quad is refined to its 1 m samples
    // only in the town's fabric (the light texture's blue: within reach of a house or a street, its banks and walls),
    // where the seats' steps, the levelled streets and the houses' terraces are; the mountain keeps its 2 m quads.
    // `?refine=all` refines everywhere, as before.)
    const lightPx = (f.light.image as { data?: Uint8Array }).data;
    const fabricAt = lightPx && q.get('refine') !== 'all'
      ? (qi: number, qj: number) => {
          for (let b = 0; b <= 2; b++) for (let a = 0; a <= 2; a++) if (lightPx[((qj * 2 + b) * f.w + qi * 2 + a) * 4 + 2] > 0) return true;
          return false;
        }
      : undefined;
    // the streets' own mesh (street-mesh.ts), and where it lies: every 2 m quad under it is drawn at 1 m, so the ground
    // fitted under the street (the bake) stays under it
    const fLayers = Object.keys((f.doc as { layers?: Record<string, string> }).layers ?? {});
    const streets = before === 'heights.bin' && !q.get('inlay') ? await loadStreetMesh(`${dir}/${ind.dir}`, fLayers, q) : null;
    const streetY = streets ? streetLattice(streets, { fromMap }, ind.rect, f.w, f.h) : null;
    // (every quad under the paving or beside it, whatever its shape: the ground there is fitted to the street's edge at
    // its 1 m samples, and a 2 m triangle across the edge stood through the street in green shards)
    const underStreet = streetY
      ? (qi: number, qj: number) => {
          for (let b = Math.max(0, qj * 2 - 2); b <= Math.min(f.h - 1, qj * 2 + 4); b++)
            for (let a = Math.max(0, qi * 2 - 2); a <= Math.min(f.w - 1, qi * 2 + 4); a++) if (!Number.isNaN(streetY[b * f.w + a])) return true;
          return false;
        }
      : undefined;
    // (and along the lines the bake asks for, `refine_lines` [e0, n0, e1, n1, half width]: the funicular's corridor, its
    // ground cut under its deck, his morning review M14)
    const lines = ((f.doc as { refine_lines?: number[][] }).refine_lines ?? []).map(([e0, n0, e1, n1, hw]) => {
      const [ax, az] = fromMap(e0, n0), [bx, bz] = fromMap(e1, n1);
      return { ax, az, dx: bx - ax, dz: bz - az, L2: (bx - ax) ** 2 + (bz - az) ** 2, hw: hw + 1.5 };
    });
    const onLine = (qi: number, qj: number) => {
      const x = x0 + ((qi * 2 + 1) / (f.w - 1)) * f.W, z = z0 + ((qj * 2 + 1) / (f.h - 1)) * f.D;
      for (const l of lines) {
        const t = Math.min(1, Math.max(0, ((x - l.ax) * l.dx + (z - l.az) * l.dz) / l.L2));
        if (Math.hypot(x - l.ax - l.dx * t, z - l.az - l.dz * t) <= l.hw) return true;
      }
      return false;
    };
    const force = lines.length || underStreet ? (qi: number, qj: number) => (lines.length > 0 && onLine(qi, qj)) || (!!underStreet && underStreet(qi, qj)) : undefined;
    const fine = banks ? fineTopology(f.w, f.h, all, REFINE_M, fabricAt, force) : null;
    const sx = (f.w - 1) / f.W, sz = (f.h - 1) / f.D;
    const at = fine
      ? (x: number, z: number) => fine.at((x - x0) * sx, (z - z0) * sz)
      : drawnSurface(gw, gh, x0, z0, f.W, f.D, (i, j) => y[j * gw + i]);
    // the surface texture: the drawn heights and the streets' signed distance (roads.png: 128 on the edge, 25 a metre)
    let surface: THREE.DataTexture | null = null;
    let paving = false;
    if (fine) {
      const layers = (f.doc as { layers?: Record<string, string> }).layers;
      const [roads, mat, unpaint] = await Promise.all([
        layers?.['roads.png'] ? pixels(`${dir}/${ind.dir}/roads.png`).catch(() => null) : null,
        layers?.['material.png'] && materialOn(q) ? pixels(`${dir}/${ind.dir}/material.png`).catch(() => null) : null,
        streetY && layers?.['unpaint.png'] && q.get('unpaint') !== '0' ? pixels(`${dir}/${ind.dir}/unpaint.png`).catch(() => null) : null,
      ]);
      paving = !!mat;
      const px = new Uint16Array(f.w * f.h * 4);
      const half = THREE.DataUtils.toHalfFloat;
      const kinds = PAVING_KIND.map((k) => half(k));
      const h1 = half(1);
      // (THE STREETS BUILT: within NEAR_STREET samples of the streets' own mesh the ground paints no street and no paved
      // forecourt, 5 m off either: the mesh is the street there, and the ground beside its edge is the garden's. Elsewhere,
      // the paths of bare earth and the tracks out of the town, and by his stair, painted as before)
      // (THE WAYS THE MESH DECIDED, his review of the branch, H6, H10, H11: the ground paints no street where the bake
      // built one, cut one back or left one out, nor on a stair's flights (unpaint.png), and no paved forecourt
      // anywhere: the mesh paves to the walls. Before, a lane the mesh had not built stayed a grey smear between the
      // houses. `?unpaint=0`: only NEAR_STREET round the mesh, as before)
      const NEAR_STREET = 2;
      let nearStreet: Uint8Array | null = null;
      if (streetY) {
        nearStreet = new Uint8Array(f.w * f.h);
        if (unpaint) for (let o = 0; o < f.w * f.h; o++) if (unpaint.data[o * 4] > 127) nearStreet[o] = 1;
        for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
          if (Number.isNaN(streetY[j * f.w + i])) continue;
          for (let b = Math.max(0, j - NEAR_STREET); b <= Math.min(f.h - 1, j + NEAR_STREET); b++)
            for (let a = Math.max(0, i - NEAR_STREET); a <= Math.min(f.w - 1, i + NEAR_STREET); a++) nearStreet[b * f.w + a] = 1;
        }
      }
      const h5 = half(5);
      for (let o = 0; o < f.w * f.h; o++) {
        px[o * 4] = half(all[o]);
        px[o * 4 + 1] = nearStreet?.[o] ? h5 : half(roads ? (roads.data[o * 4] - 128) / 25 : 99);
        px[o * 4 + 2] = mat ? kinds[Math.min(mat.data[o * 4], 8)] : 0;
        px[o * 4 + 3] = nearStreet?.[o] || unpaint ? h5 : mat ? half((mat.data[o * 4 + 1] - 128) / 25) : h1;
      }
      surface = new THREE.DataTexture(px, f.w, f.h, THREE.RGBAFormat, THREE.HalfFloatType);
      surface.colorSpace = THREE.NoColorSpace;
      surface.magFilter = surface.minFilter = THREE.LinearFilter;
      surface.wrapS = surface.wrapT = THREE.ClampToEdgeWrapping;
      surface.needsUpdate = true;
    }
    inlay = {
      rect: ind.rect, dir: `${dir}/${ind.dir}`, heights: before, w: f.w, h: f.h, W: f.W, D: f.D, cell: f.doc.cell_m[0],
      ground: f.ground, canopy: f.canopy, depth: f.depth, cover: f.cover, light: f.light, crown: f.crown,
      weight,
      fineAt: (x, z) => f.bilinear(x - x0, z - z0),
      drawn: { gw, gh, y, at, fine },
      surface,
      paving,
      layers: fLayers,
      streets,
      streetY,
    };
  }
  const heightAt = (x: number, z: number) => {
    const c = coarseAt(x, z);
    if (!inlay) return c;
    const k = inlay.weight(x, z);
    const g = k <= 0 ? c : c * (1 - k) + inlay.fineAt(x, z) * k;
    // (on the streets' own mesh: its surface, the ground fitted under it a little lower; by its edge the higher of the two)
    const sy = inlay.streetY;
    if (!sy || k <= 0) return g;
    const [x0, z0, x1, z1] = inlay.rect;
    const fi = ((x - x0) / (x1 - x0)) * (inlay.w - 1), fj = ((z - z0) / (z1 - z0)) * (inlay.h - 1);
    const i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= inlay.w - 1 || j >= inlay.h - 1) return g;
    const a = fi - i, b = fj - j;
    const o = j * inlay.w + i;
    const ys = [sy[o], sy[o + 1], sy[o + inlay.w], sy[o + inlay.w + 1]], ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
    let acc = 0, wt = 0;
    for (let m = 0; m < 4; m++) if (!Number.isNaN(ys[m])) { acc += ys[m] * ws[m]; wt += ws[m]; }
    if (wt <= 0) return g;
    return wt > 0.999 ? acc : Math.max(g, acc / wt);
  };
  const drawnAt = (x: number, z: number) => {
    if (inlay) {
      const [x0, z0, x1, z1] = inlay.rect;
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return inlay.drawn.at(x, z);
    }
    return coarseDrawn(x, z);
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
