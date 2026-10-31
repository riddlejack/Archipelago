// The island's ground as data: one of the cuts written by pipeline/island_abisko.py, read into heights (metres above
// the lake's ice), the meta raster, a ground geometry, and the cut faces' skirts. No materials here.
import * as THREE from 'three/webgpu';
import { bakeMode, bakeName, checkBake, computeGrown, cutKey, decodeBake, fetchBake, grownKey, openBake, shapeCut, startFields, tellBake, type GrownBaked, type GrownRegion, type PackedForm } from './bake';
import { useBaked } from './ground-tex';

/** shore: the 66 m true-scale cut (round three); shore60: the 60 m one it grew from; shore100: the 66 m one grown evenly
 *  to 100 m about the same centre (round five); fells: the skyline squeezed onto the rim; grow (700 m), grow640,
 *  grow800: the 66 m cut as an inset in a slab grown on its lake sides (GROWTH.md, round four) */
export type CutName = 'shore' | 'shore60' | 'shore100' | 'fells' | 'grow' | 'grow640' | 'grow800';
export const GROWN: readonly CutName[] = ['grow', 'grow640', 'grow800'];

export interface CutDoc {
  cut: CutName;
  n: number;
  size_m: number;
  min_m: number;
  max_m: number;
  vantage: { x: number; z: number };
  /** where the 60 m cut's centre lies on this slab (a slab point = that cut's point + origin): what is drawn by place
   *  (the drifts in the heights, the lake's snow, the carving) is laid in that cut's frame, so it keeps its ground */
  origin?: { x: number; z: number };
  wind_local_deg: number;
  /** the record's wind, the compass bearing it blows from */
  wind_from_deg: number;
  back_deg: number;
  ice_share: number;
}

export interface Terrain {
  doc: CutDoc;
  n: number;
  size: number;
  /** metres above the ice, row 0 at z = -size/2 */
  heights: Float32Array;
  /** RGBA8 per cell: shore distance, squeeze scale, real elevation, snow depth (see pipeline/island_abisko.py) */
  meta: Uint8Array;
  heightTex: THREE.DataTexture;
  metaTex: THREE.DataTexture;
  /** the snow lying on the lake (shore.ts shapeLake), RGBA float per cell: depth m, tail, field, upwind fetch m */
  lakeTex: THREE.DataTexture;
  /** the ground's form texture from the cut's bake (bake.ts), or null: ground.ts makes it live */
  form: PackedForm | null;
  ground: THREE.BufferGeometry;
  /** the four cut faces as one geometry; attribute `face`: x = top height (m), y = 1 land / 0 ice, z = distance along the face (m) */
  skirt: THREE.BufferGeometry;
  /** depth of the slab below the ice, metres */
  depth: number;
  /** its bake's key (bake.ts cutKey: its raster, JSON and code), which a grown cut's own bake names */
  key?: string;
  heightAt(x: number, z: number): number;
  /** signed distance to the shore in metres, land positive */
  shoreAt(x: number, z: number): number;
  /** a grown cut's: the 66 m cut inside it and the rasters round it (then every field above but doc, size, depth,
   *  heightAt and shoreAt is the inset's own, in the inset's frame) */
  outer?: Outer;
}

/** A grown cut's document (GROW-SPEC.md): the CutDoc's fields, and where the inset lies and what lies round it. */
export interface GrownDoc extends CutDoc {
  bin: string;
  inset: { x: number; z: number; size: number; cut: CutName };
  band: { cell: number; bin: string; min_m: number; max_m: number; shore_range_m: number; rects: { x0: number; z0: number; x1: number; z1: number; nx: number; nz: number }[] };
  lake: { cell: number; n: number; bin: string };
}

/** The ground round the inset, from 1a's rasters (GROW-SPEC.md), in the grown slab's frame. */
export interface Outer {
  doc: GrownDoc;
  /** the 66 m cut, loaded exactly as for ?cut=shore: its own frame, centred on its origin */
  inset: Terrain;
  /** the inset's centre on the grown slab: a point of the inset's frame + at = the slab's */
  at: [number, number];
  /** the band's rects stacked in one atlas, RGBA32F: height over the ice (m), shore distance (m), the land's snow
   *  depth (m), real elevation (m); each rect's place and rows in it */
  band: THREE.DataTexture;
  rects: { x0: number; z0: number; x1: number; z1: number; nx: number; nz: number; row: number }[];
  /** the whole slab at the lake's cell, RGBA32F: shore distance (m), height over the ice (m), snow depth (m), flags */
  lake: THREE.DataTexture;
  /** the land's form outside the inset (bake.ts computeGrown: the inset's form's layout), RGBA8, mipmapped; its
   *  regions' places in it, FORM cell metres a texel */
  form: THREE.DataTexture;
  formRegions: GrownRegion[];
  formCell: number;
  /** the ground's top (with the lake's snow) at a slab point, by the precedence inset, band, lake */
  heightAt(x: number, z: number): number;
  shoreAt(x: number, z: number): number;
  /** the snow lying on the lake (m) outside the inset, and the land's snow depth (m) */
  snowAt(x: number, z: number): number;
  insideInset(x: number, z: number): boolean;
}
/**
 * The unit vector (slab x, z) the record's wind blows toward: the cut's wind_local_deg (the angle of +x toward
 * +z), as def.ts gives env.uWind. +x faces the bearing back_deg + 90 and +z the bearing back_deg + 180
 * (pipeline/island_abisko.py to_geo), so a wind toward bearing b is (sin d, -cos d) with d = b - back_deg; the
 * bake writes that angle, and the drifts in the heights lie along it.
 */
export function windToward(doc: CutDoc): [number, number] {
  const a = (doc.wind_local_deg * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
}

/** The pine's place on the slab and the cut's origin (CutDoc.origin; none: 0, 0), for what is drawn by place. */
export interface CutFrame {
  pine: [number, number];
  origin: [number, number];
}
export function frameOf(doc: CutDoc): CutFrame {
  return { pine: [doc.vantage.x, doc.vantage.z], origin: [doc.origin?.x ?? 0, doc.origin?.z ?? 0] };
}

/** A cut's loading as begun: the raster, its bake (bake.ts: the shaped heights, the lake's snow and the form, made once
 *  offline by the same code) and the workers making the ground's drawn fields. */
interface Begun {
  buf: Promise<ArrayBuffer>;
  file: Promise<Uint8Array | null>;
  fields: Promise<[string, unknown][]>;
}
const begun = new Map<string, Begun>();
const begin = (binUrl: string, doc: CutDoc): Begun => {
  const b = { buf: fetch(binUrl).then((r) => r.arrayBuffer()), file: fetchBake(binUrl), fields: startFields(doc) };
  // (a cut begun and never loaded fails quietly; loadTerrain reports its own)
  b.buf.catch(() => {});
  return b;
};
/** Begin loading a cut now (def.ts, as soon as the island is chosen: its files and workers run while the engine
 *  starts the renderer); loadTerrain takes it up. */
export function prefetchCut(binUrl: string, doc: CutDoc): void {
  if (!begun.has(binUrl)) begun.set(binUrl, begin(binUrl, doc));
}

export async function loadTerrain(binUrl: string, doc: CutDoc, depth = 7): Promise<Terrain> {
  // the raster and its bake come together, while workers make the ground's drawn fields; without a bake that is this
  // cut's own, the same is computed here
  const started = begun.get(binUrl) ?? begin(binUrl, doc);
  begun.delete(binUrl);
  const fields = started.fields;
  const [buf, file] = await Promise.all([started.buf, started.file]);
  const n = doc.n;
  const size = doc.size_m;
  const key = cutKey(buf, doc);
  const baked = openBake(file, buf, doc, key);
  performance.mark('abisko:cut');
  if (baked && bakeMode() === 'check') checkBake(baked, buf, doc);
  const meta = new Uint8Array(buf, n * n * 2, n * n * 4);
  // the heights with the lake's snow (shore.ts shapeLake) and the land's carving (snow-sastrugi.ts) in them
  const { heights, lake: lakeHalf } = baked ?? shapeCut(buf, doc);
  const lakeTex = new THREE.DataTexture(lakeHalf, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  lakeTex.magFilter = lakeTex.minFilter = THREE.LinearFilter;
  lakeTex.wrapS = lakeTex.wrapT = THREE.ClampToEdgeWrapping;
  lakeTex.needsUpdate = true;

  const heightTex = new THREE.DataTexture(heights, n, n, THREE.RedFormat, THREE.FloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
  heightTex.wrapS = heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.needsUpdate = true;
  const metaTex = new THREE.DataTexture(meta, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  metaTex.magFilter = metaTex.minFilter = THREE.LinearFilter;
  metaTex.wrapS = metaTex.wrapT = THREE.ClampToEdgeWrapping;
  metaTex.needsUpdate = true;

  const half = size / 2;
  const cell = size / (n - 1);
  const pos = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      pos[i * 3] = -half + c * cell;
      pos[i * 3 + 1] = heights[i];
      pos[i * 3 + 2] = -half + r * cell;
      uv[i * 2] = c / (n - 1);
      uv[i * 2 + 1] = r / (n - 1);
    }
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const a = r * n + c;
      idx[k++] = a; idx[k++] = a + n; idx[k++] = a + 1;
      idx[k++] = a + 1; idx[k++] = a + n; idx[k++] = a + n + 1;
    }
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  ground.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  ground.setIndex(new THREE.BufferAttribute(idx, 1));
  ground.computeVertexNormals();

  // The cut faces: along each edge a strip from the ground's top down to the slab's foot.
  const sp: number[] = [];
  const sn: number[] = [];
  const sf: number[] = [];
  const si: number[] = [];
  const edge = (cells: (j: number) => number, nx: number, nz: number, flip: boolean) => {
    const base = sp.length / 3;
    for (let j = 0; j < n; j++) {
      const i = cells(j);
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      const land = meta[i * 4] > 128 ? 1 : 0;
      for (const yy of [y, -depth]) {
        sp.push(x, yy, z);
        sn.push(nx, 0, nz);
        sf.push(y, land, j * cell);
      }
    }
    for (let j = 0; j < n - 1; j++) {
      const a = base + j * 2;
      if (flip) si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };
  edge((j) => j, 0, -1, true); // back, z = -half
  edge((j) => (n - 1) * n + j, 0, 1, false); // front
  edge((j) => j * n, -1, 0, false); // left
  edge((j) => j * n + n - 1, 1, 0, true); // right
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  skirt.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3));
  skirt.setAttribute('face', new THREE.Float32BufferAttribute(sf, 3));
  skirt.setIndex(si);

  const sampleGrid = (get: (i: number) => number) => (x: number, z: number) => {
    const fc = Math.min(n - 1.001, Math.max(0, (x + half) / cell));
    const fr = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const tc = fc - c0;
    const tr = fr - r0;
    const i = r0 * n + c0;
    return (get(i) * (1 - tc) + get(i + 1) * tc) * (1 - tr) + (get(i + n) * (1 - tc) + get(i + n + 1) * tc) * tr;
  };
  // (the drawn fields, for ground-tex.ts's producers to hand out when the ground asks for them)
  useBaked([...(baked?.fields ?? []), ...(await fields)]);
  return {
    doc, n, size, heights, meta, heightTex, metaTex, lakeTex, form: baked?.form ?? null, ground, skirt, depth, key,
    heightAt: sampleGrid((i) => heights[i]),
    shoreAt: sampleGrid((i) => ((meta[i * 4] - 128) / 127) * 32),
  };
}

/**
 * A grown cut: the inset (the 66 m cut, loaded as loadTerrain loads it, with its bake and workers) and the band
 * and lake rasters round it. The terrain returned is the grown slab's (doc, size, heightAt, shoreAt over all of it)
 * with the inset's rasters and geometry in the inset's own frame, and `outer` for the ground round it.
 */
export async function loadGrown(doc: GrownDoc, insetDoc: CutDoc, insetBin: string, depth = 7): Promise<Terrain> {
  const fetchBin = (name: string) => fetch(`/_islands/abisko/${name}`).then((r) => {
    if (!r.ok) throw new Error(`abisko: ${name} ${r.status}`);
    return r.arrayBuffer();
  });
  // (the ground round the inset has a bake of its own: bake.ts computeGrown)
  const [inset, bandBuf, lakeBuf, grownFile] = await Promise.all([
    loadTerrain(insetBin, insetDoc, depth), fetchBin(doc.band.bin), fetchBin(doc.lake.bin), fetchBake(`/_islands/abisko/${doc.band.bin}`),
  ]);
  const gKey = grownKey(bandBuf, doc, inset.key ?? '');
  let grown = grownFile ? decodeBake<GrownBaked>(grownFile, gKey) : null;
  if (!grown) {
    tellBake(`the grown cut's bake (${bakeName(doc.band.bin)}) is ${grownFile ? 'stale' : 'missing'}`);
    grown = computeGrown(bandBuf, doc, { heights: inset.heights, meta: inset.meta, n: inset.n, size: inset.size });
  }
  performance.mark('abisko:grown');
  const at: [number, number] = [doc.inset.x, doc.inset.z];
  const hi = doc.inset.size / 2;
  const insideInset = (x: number, z: number): boolean => Math.abs(x - at[0]) <= hi && Math.abs(z - at[1]) <= hi;

  // the lake: shore distance dm (int16), height mm (uint16), snow cm (uint8), flags (uint8)
  const N = doc.lake.n;
  const NN = N * N;
  const sdL = new Int16Array(lakeBuf, 0, NN);
  const hL = new Uint16Array(lakeBuf, NN * 2, NN);
  const snL = new Uint8Array(lakeBuf, NN * 4, NN);
  const flL = new Uint8Array(lakeBuf, NN * 5, NN);
  const lakeData = new Float32Array(NN * 4);
  for (let i = 0; i < NN; i++) {
    lakeData[i * 4] = sdL[i] / 10;
    lakeData[i * 4 + 1] = hL[i] / 1000;
    lakeData[i * 4 + 2] = snL[i] / 100;
    lakeData[i * 4 + 3] = flL[i];
  }
  const half = doc.size_m / 2;
  const lc = doc.lake.cell;
  const lakeAt = (k: number) => (x: number, z: number): number => {
    const fc = Math.min(N - 1.001, Math.max(0, (x + half) / lc));
    const fr = Math.min(N - 1.001, Math.max(0, (z + half) / lc));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const tc = fc - c0;
    const tr = fr - r0;
    const i = r0 * N + c0;
    const g = (j: number) => lakeData[j * 4 + k];
    return (g(i) * (1 - tc) + g(i + 1) * tc) * (1 - tr) + (g(i + N) * (1 - tc) + g(i + N + 1) * tc) * tr;
  };
  const lakeSd = lakeAt(0);
  const lakeH = lakeAt(1);
  const lakeSnow = lakeAt(2);

  // the band: for each rect, u16 heights then RGBA8 (R shore distance over shore_range_m), stacked into one atlas
  const B = doc.band;
  const W = Math.max(...B.rects.map((r) => r.nx));
  const rects: Outer['rects'] = [];
  let rows = 0;
  for (const r of B.rects) {
    rects.push({ ...r, row: rows });
    rows += r.nz + 1;
  }
  const bandData = new Float32Array(W * rows * 4);
  let off = 0;
  const hs = (B.max_m - B.min_m) / 65535;
  // (the bake's: the land's carving and the inset's handover added to the heights, the shore distance smoothed)
  let gs = 0;
  for (const r of rects) {
    const n = r.nx * r.nz;
    const hb = new Uint16Array(bandBuf.slice(off, off + n * 2));
    const mb = new Uint8Array(bandBuf, off + n * 2, n * 4);
    off += n * 6;
    for (let j = 0; j < r.nz; j++) {
      for (let i = 0; i < r.nx; i++) {
        const s = j * r.nx + i;
        const o = ((r.row + j) * W + i) * 4;
        bandData[o] = B.min_m + hb[s] * hs + grown.dh[gs + s] / 1000;
        bandData[o + 1] = grown.sd[gs + s] / 100;
        bandData[o + 2] = mb[s * 4 + 3] / 255;
        bandData[o + 3] = (mb[s * 4 + 2] / 255) ** 2 * 1400;
      }
    }
    gs += n;
  }
  const inRect = (x: number, z: number) => rects.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
  const bandAt = (r: Outer['rects'][number], k: number, x: number, z: number): number => {
    const fc = Math.min(r.nx - 1.001, Math.max(0, ((x - r.x0) / (r.x1 - r.x0)) * (r.nx - 1)));
    const fr = Math.min(r.nz - 1.001, Math.max(0, ((z - r.z0) / (r.z1 - r.z0)) * (r.nz - 1)));
    const c0 = Math.floor(fc);
    const r0 = Math.floor(fr);
    const tc = fc - c0;
    const tr = fr - r0;
    const g = (c: number, rr: number) => bandData[((r.row + rr) * W + c) * 4 + k];
    return (g(c0, r0) * (1 - tc) + g(c0 + 1, r0) * tc) * (1 - tr) + (g(c0, r0 + 1) * (1 - tc) + g(c0 + 1, r0 + 1) * tc) * tr;
  };
  const tex = (data: Float32Array, w: number, h: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  // (the band's heights on the lake are its snow already; the lake raster's are the ground's, its snow apart)
  const heightAt = (x: number, z: number): number => {
    if (insideInset(x, z)) return inset.heightAt(x - at[0], z - at[1]);
    const r = inRect(x, z);
    if (r) return bandAt(r, 0, x, z);
    return lakeH(x, z) + (lakeSd(x, z) < 0 ? lakeSnow(x, z) : 0);
  };
  const shoreAt = (x: number, z: number): number => {
    if (insideInset(x, z)) return inset.shoreAt(x - at[0], z - at[1]);
    const r = inRect(x, z);
    return r ? bandAt(r, 1, x, z) : lakeSd(x, z);
  };
  const G = grown.form;
  const form = new THREE.DataTexture(G.data, G.w, G.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  form.wrapS = form.wrapT = THREE.ClampToEdgeWrapping;
  form.magFilter = THREE.LinearFilter;
  form.minFilter = THREE.LinearMipmapLinearFilter;
  form.generateMipmaps = true;
  form.anisotropy = 8;
  form.needsUpdate = true;
  const outer: Outer = {
    doc, inset, at, rects, band: tex(bandData, W, rows), lake: tex(lakeData, N, N), form, formRegions: G.regions, formCell: G.cell,
    heightAt, shoreAt, insideInset,
    snowAt: (x, z) => {
      if (shoreAt(x, z) >= 0) return 0;
      const r = inRect(x, z);
      return r ? Math.max(0, bandAt(r, 0, x, z)) : lakeSnow(x, z);
    },
  };
  return { ...inset, doc, size: doc.size_m, depth, heightAt, shoreAt, outer };
}

/** The far grids come in under the first depth of a full cell on the window, pixels, and go above the second. */
const FAR_PX = [3, 3.4] as const;
const drawn = new THREE.Vector2();

/**
 * The depth on the window, pixels, of a cell of the ground's full grid lying flat at the ground nearest the camera
 * within `rect` (x0, z0, x1, z1 in the terrain's frame; the whole slab if left out), seen at the angle the camera
 * stands over it. Null for a camera that is not a perspective one. For a mesh's onBeforeRender, which is where the
 * camera and the frame's size are known.
 */
export function cellDepth(t: Terrain, renderer: THREE.WebGPURenderer, camera: THREE.Camera, at: [number, number] = [0, 0], rect?: readonly [number, number, number, number]): number | null {
  const cam = camera as THREE.PerspectiveCamera;
  if (!cam.isPerspectiveCamera) return null;
  const half = t.size / 2;
  const [x0, z0, x1, z1] = rect ?? [-half, -half, half, half];
  const e = cam.matrixWorld.elements;
  // (the camera in the terrain's own frame: an inset stands at `at` on its grown slab)
  const ex = e[12] - at[0];
  const ez = e[14] - at[1];
  const x = Math.min(x1, Math.max(x0, ex));
  const z = Math.min(z1, Math.max(z0, ez));
  const up = Math.max(e[13] - t.heightAt(x, z), 0.01);
  const d2 = (ex - x) ** 2 + up * up + (ez - z) ** 2;
  const frame = renderer.getRenderTarget();
  const rows = frame ? frame.height : renderer.getDrawingBufferSize(drawn).y;
  return ((t.size / (t.n - 1)) * 0.5 * rows * cam.projectionMatrix.elements[5] * up) / d2;
}

/**
 * Whether the far grids are to be drawn for this camera: the full cell's depth at the ground nearest the camera
 * (cellDepth) is under FAR_PX pixels. That is the orbit at its default distance and beyond, seen low; closer, or
 * from above, and for every camera on the slab, the full grids. `was` is the answer last time (the two depths keep
 * it from flickering).
 */
export function farCamera(t: Terrain, renderer: THREE.WebGPURenderer, camera: THREE.Camera, was: boolean, at: [number, number] = [0, 0]): boolean {
  const deep = cellDepth(t, renderer, camera, at);
  return deep === null ? was : deep < FAR_PX[was ? 1 : 0];
}

/**
 * The index of a grid of the ground's vertices (n by n, row by row) over the rectangle of rows R0..R1 and columns
 * C0..C1 (vertices, inclusive), every `s`-th one inside and every one along the rectangle's four sides. The
 * outermost ring of coarse cells is a fan from an inner corner to the side's own vertices: no vertex lies on another
 * triangle's edge, so the rectangle meets whatever lies along its sides (the cut faces, a neighbouring tile at any
 * stride) vertex for vertex. Null if the rectangle does not divide by `s`.
 */
function strideIndex(n: number, R0: number, C0: number, R1: number, C1: number, s: number): number[] | null {
  const mr = (R1 - R0) / s;
  const mc = (C1 - C0) / s;
  if (!Number.isInteger(mr) || !Number.isInteger(mc) || (s > 1 && (mr < 3 || mc < 3))) return null;
  const idx: number[] = [];
  // a triangle in the full grid's own winding, (r, c), (r + 1, c), (r, c + 1), whatever order it is given in
  const tri = (ra: number, ca: number, rb: number, cb: number, rc: number, cc: number): void => {
    const o = (rb - ra) * (cc - ca) - (cb - ca) * (rc - ra);
    if (o > 0) idx.push(ra * n + ca, rb * n + cb, rc * n + cc);
    else if (o < 0) idx.push(ra * n + ca, rc * n + cc, rb * n + cb);
  };
  for (let i = 0; i < mr; i++) {
    for (let j = 0; j < mc; j++) {
      const r0 = R0 + i * s;
      const c0 = C0 + j * s;
      const r1 = r0 + s;
      const c1 = c0 + s;
      // which of the cell's sides lie on the rectangle's: back, right, front, left (at stride 1 every vertex is there)
      const outer = s > 1 ? [r0 === R0, c1 === C1, r1 === R1, c0 === C0] : [false, false, false, false];
      if (!outer[0] && !outer[1] && !outer[2] && !outer[3]) {
        tri(r0, c0, r1, c0, r0, c1);
        tri(r0, c1, r1, c0, r1, c1);
        continue;
      }
      // the cell's outline, walked round: every grid vertex of a side on the border, the two ends of any other
      const ring: number[][] = [];
      const side = (ra: number, ca: number, rb: number, cb: number, fine: boolean): void => {
        const steps = fine ? s : 1;
        for (let k = 0; k < steps; k++) ring.push([ra + ((rb - ra) * k) / steps, ca + ((cb - ca) * k) / steps]);
      };
      side(r0, c0, r0, c1, outer[0]);
      side(r0, c1, r1, c1, outer[1]);
      side(r1, c1, r1, c0, outer[2]);
      side(r1, c0, r0, c0, outer[3]);
      // fanned from a corner neither of whose sides is on the border (so it is in line with no border vertex)
      const corners = [[r0, c0, 3, 0], [r0, c1, 0, 1], [r1, c1, 1, 2], [r1, c0, 2, 3]];
      const apex = corners.find((k) => !outer[k[2]] && !outer[k[3]]);
      if (!apex) return null;
      const start = ring.findIndex((p) => p[0] === apex[0] && p[1] === apex[1]);
      for (let k = 1; k < ring.length - 1; k++) {
        const p = ring[(start + k) % ring.length];
        const q = ring[(start + k + 1) % ring.length];
        tri(apex[0], apex[1], p[0], p[1], q[0], q[1]);
      }
    }
  }
  return idx;
}

/**
 * A grid for a far camera (the ground's, and the spindrift's sheets, which are laid out the same way, n by n
 * vertices row by row): the same vertices (the attributes are shared, nothing is copied), every
 * `stride`-th one inside, and every one along the four borders, so the top still meets the cut faces vertex for
 * vertex (strideIndex). From the orbit a cell of the full grid is about a pixel deep on the
 * window, and a triangle that small is shaded several times over (every pixel it touches, in blocks of four,
 * once more for each neighbour under 4x MSAA): the top's frame time was the count of its triangles, not its
 * shading. Null if the grid does not divide.
 */
export function farGround(ground: THREE.BufferGeometry, n: number, stride = 2): THREE.BufferGeometry | null {
  if (!ground.index) return null;
  const idx = strideIndex(n, 0, 0, n - 1, n - 1, stride);
  if (!idx) return null;
  const far = new THREE.BufferGeometry();
  for (const name of Object.keys(ground.attributes)) far.setAttribute(name, ground.getAttribute(name));
  far.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  far.boundingBox = ground.boundingBox ? ground.boundingBox.clone() : null;
  far.boundingSphere = ground.boundingSphere ? ground.boundingSphere.clone() : null;
  return far;
}

/**
 * The strides of a tiled top's grids, finest first (tileGround), and its tiles a side: on the 100 m square (864
 * cells) 9 tiles of 96 cells, 11 m. (Of 4, 6, 9 and 12 a side, 9: the 4 x 4 tiles drew 840k triangles at the close
 * pose against 314k, 12 x 12 paid for its 144 draws; from the orbit all draw about the same, 90-120k.)
 */
export const TILE_STRIDES: readonly number[] = [1, 2, 4, 8];
const TILES = 9;

/** One tile of a tiled top: its rectangle on the slab (x0, z0, x1, z1, the terrain's frame) and a grid per stride. */
export interface GroundTile {
  rect: [number, number, number, number];
  /** for each of TILE_STRIDES: the ground's attributes and draw range, the tile's own index and bounds */
  levels: THREE.BufferGeometry[];
}

/**
 * The top cut in TILES x TILES tiles, each drawn at the stride its own distance asks for (tileStride) and culled
 * by its own bounds: on a large cut one grid drawn whole costs its full count of triangles from every camera,
 * near (none culled) or far (every cell under a pixel deep). Every grid of a tile keeps every vertex along the
 * tile's sides (strideIndex), so tiles at different strides meet vertex for vertex, as each meets the cut faces.
 * The grids share the ground's draw range, which crack.ts changes to have its canvas uploaded. Null unless the grid
 * divides into the tiles at every stride (the 66 m cut keeps its one grid and its far grid).
 */
export function tileGround(ground: THREE.BufferGeometry, n: number, size: number): GroundTile[] | null {
  const cells = (n - 1) / TILES;
  const coarsest = TILE_STRIDES[TILE_STRIDES.length - 1];
  if (!ground.index || !Number.isInteger(cells / coarsest) || cells / coarsest < 3) return null;
  const pos = ground.getAttribute('position') as THREE.BufferAttribute;
  const half = size / 2;
  const cell = size / (n - 1);
  const tiles: GroundTile[] = [];
  for (let ti = 0; ti < TILES; ti++) {
    for (let tj = 0; tj < TILES; tj++) {
      const R0 = ti * cells;
      const C0 = tj * cells;
      const R1 = R0 + cells;
      const C1 = C0 + cells;
      let lo = Infinity;
      let hi = -Infinity;
      for (let r = R0; r <= R1; r++) {
        for (let c = C0; c <= C1; c++) {
          const y = pos.getY(r * n + c);
          if (y < lo) lo = y;
          if (y > hi) hi = y;
        }
      }
      const rect: [number, number, number, number] = [-half + C0 * cell, -half + R0 * cell, -half + C1 * cell, -half + R1 * cell];
      const box = new THREE.Box3(new THREE.Vector3(rect[0], lo, rect[1]), new THREE.Vector3(rect[2], hi, rect[3]));
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const levels = TILE_STRIDES.map((s) => {
        const g = new THREE.BufferGeometry();
        for (const name of Object.keys(ground.attributes)) g.setAttribute(name, ground.getAttribute(name));
        g.setIndex(new THREE.BufferAttribute(new Uint32Array(strideIndex(n, R0, C0, R1, C1, s)!), 1));
        g.drawRange = ground.drawRange;
        g.boundingBox = box.clone();
        g.boundingSphere = sphere.clone();
        return g;
      });
      tiles.push({ rect, levels });
    }
  }
  return tiles;
}

/**
 * The stride a tile is drawn at: the coarsest of TILE_STRIDES whose cell is under twice FAR_PX deep on the window
 * at the tile's ground nearest the camera (`deep`, the full cell's depth there: cellDepth with the tile's rectangle),
 * which at stride 2 is farCamera's own rule. `was` is the stride last time (the two depths keep it from flickering).
 */
export function tileStride(deep: number | null, was: number): number {
  if (deep === null) return was;
  let pick = TILE_STRIDES[0];
  for (const s of TILE_STRIDES) {
    if (s === TILE_STRIDES[0]) continue;
    if ((s / 2) * deep < FAR_PX[s <= was ? 1 : 0]) pick = s;
    else break;
  }
  return pick;
}

/**
 * The engine's cut faces in fewer slivers. The engine hangs them as a column of two vertices (the ground's
 * edge, the slab's foot) at every border sample, 1024 a face: quads 6 cm wide and the whole face tall, two
 * pixels across from the orbit, so every pixel of a face is shaded for two or three triangles, in blocks of
 * four. The picture is the same outline filled by any triangles (the faces' material reads the place, not the
 * mesh), so here the same top vertices stand over a second row a little under the edge, one vertex every
 * `block` columns, and the slivers end there: under it the face is `block` columns to a quad. Every attribute
 * of the new row is the column's own, taken at that height. Null (keep the engine's) if the geometry is not
 * laid out as columns of top and foot, or the edge is too steep for the fans.
 */
export function leanFaces(g: THREE.BufferGeometry, block = 16, drop = 0.25): THREE.BufferGeometry | null {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  if (!pos || !nor || pos.count < 6 || pos.count % 2 !== 0) return null;
  const P = pos.array;
  const N = nor.array;
  const cols = pos.count / 2;
  const topY = (c: number): number => P[c * 6 + 1];
  const footY = (c: number): number => P[c * 6 + 4];
  for (let c = 0; c < cols; c++) {
    if (P[c * 6] !== P[c * 6 + 3] || P[c * 6 + 2] !== P[c * 6 + 5] || !(topY(c) > footY(c))) return null;
  }
  // a face: a run of columns with one normal
  const faces: number[][] = [];
  for (let c = 1, c0 = 0; c <= cols; c++) {
    if (c === cols || N[c * 6] !== N[c0 * 6] || N[c * 6 + 2] !== N[c0 * 6 + 2]) {
      faces.push([c0, c - 1]);
      c0 = c;
    }
  }

  for (let attempt = 0, under = drop; attempt < 4; attempt++, under *= 2) {
    /** the new row: [column, y] */
    const mids: number[][] = [];
    const idx: number[] = [];
    let sound = true;
    for (const [a, b] of faces) {
      if (b - a < 2) return null;
      const along = (c: number): number => Math.abs(P[c * 6] - P[a * 6]) + Math.abs(P[c * 6 + 2] - P[a * 6 + 2]);
      // a vertex of the face: its place along it and its height, by index
      const at = (v: number): number[] => (v < pos.count ? [along(v >> 1), P[v * 3 + 1]] : [along(mids[v - pos.count][0]), mids[v - pos.count][1]]);
      // anticlockwise seen from outside, as the engine's are (foot left, foot right, top right)
      const tri = (v0: number, v1: number, v2: number): void => {
        const [s0, y0] = at(v0);
        const [s1, y1] = at(v1);
        const [s2, y2] = at(v2);
        if ((s1 - s0) * (y2 - y0) - (s2 - s0) * (y1 - y0) <= 1e-7) sound = false;
        idx.push(v0, v1, v2);
      };
      const bounds: number[] = [];
      for (let j = a; j < b; j += block) bounds.push(j);
      bounds.push(b);
      const mid: number[] = [];
      for (const j of bounds) {
        // under the lowest of the edge in the blocks either side of it
        let low = Infinity;
        for (let c = Math.max(a, j - block); c <= Math.min(b, j + block); c++) low = Math.min(low, topY(c));
        if (low - under <= footY(j) + drop) return null;
        mid.push(pos.count + mids.length);
        mids.push([j, low - under]);
      }
      for (let q = 0; q < bounds.length - 1; q++) {
        const j = bounds[q];
        const e = bounds[q + 1];
        const mj = mid[q];
        const me = mid[q + 1];
        const h = j + ((e - j) >> 1);
        // under the row: one quad
        tri(j * 2 + 1, e * 2 + 1, me);
        tri(j * 2 + 1, me, mj);
        // over it: the edge's vertices fanned from the row's two, and the triangle between the fans
        tri(mj, me, h * 2);
        for (let k = j; k < h; k++) tri(mj, (k + 1) * 2, k * 2);
        for (let k = h; k < e; k++) tri(me, (k + 1) * 2, k * 2);
      }
    }
    if (!sound) continue;
    const out = new THREE.BufferGeometry();
    for (const name of Object.keys(g.attributes)) {
      const src = g.getAttribute(name);
      const size = src.itemSize;
      const data = new Float32Array((pos.count + mids.length) * size);
      data.set(src.array as ArrayLike<number>);
      mids.forEach(([c, y], k) => {
        const t = (topY(c) - y) / (topY(c) - footY(c));
        for (let i = 0; i < size; i++) {
          const top = src.array[c * 2 * size + i];
          data[(pos.count + k) * size + i] = top + (src.array[(c * 2 + 1) * size + i] - top) * t;
        }
        if (name === 'position') data[(pos.count + k) * 3 + 1] = y;
      });
      out.setAttribute(name, new THREE.BufferAttribute(data, size, src.normalized));
    }
    out.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    out.boundingBox = g.boundingBox ? g.boundingBox.clone() : null;
    out.boundingSphere = g.boundingSphere ? g.boundingSphere.clone() : null;
    return out;
  }
  return null;
}
