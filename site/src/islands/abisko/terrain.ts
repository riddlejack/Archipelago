// The island's ground as data: one of the cuts written by pipeline/island_abisko.py, read into heights (metres above
// the lake's ice), the meta raster, a ground geometry, and the cut faces' skirts. No materials here.
import * as THREE from 'three/webgpu';
import { bakeMode, checkBake, fetchBake, openBake, shapeCut, startFields, type PackedForm } from './bake';
import { useBaked } from './ground-tex';

/** shore: the 66 m true-scale cut (round three); shore60: the 60 m one it grew from; fells: the skyline squeezed onto the rim */
export type CutName = 'shore' | 'shore60' | 'fells';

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
  heightAt(x: number, z: number): number;
  /** signed distance to the shore in metres, land positive */
  shoreAt(x: number, z: number): number;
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
  const baked = openBake(file, buf, doc);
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
    doc, n, size, heights, meta, heightTex, metaTex, lakeTex, form: baked?.form ?? null, ground, skirt, depth,
    heightAt: sampleGrid((i) => heights[i]),
    shoreAt: sampleGrid((i) => ((meta[i * 4] - 128) / 127) * 32),
  };
}

/** The far grids come in under the first depth of a full cell on the window, pixels, and go above the second. */
const FAR_PX = [3, 3.4] as const;
const drawn = new THREE.Vector2();

/**
 * Whether the far grids are to be drawn for this camera: a cell of the ground's full grid lying flat at the
 * ground nearest the camera, seen at the angle the camera stands over it, is under FAR_PX pixels deep on the
 * window. That is the orbit at its default distance and beyond, seen low; closer, or from above, and for every
 * camera on the slab, the full grids. `was` is the answer last time (the two depths keep it from flickering).
 * For a mesh's onBeforeRender, which is where the camera and the frame's size are known.
 */
export function farCamera(t: Terrain, renderer: THREE.WebGPURenderer, camera: THREE.Camera, was: boolean): boolean {
  const cam = camera as THREE.PerspectiveCamera;
  if (!cam.isPerspectiveCamera) return was;
  const half = t.size / 2;
  const e = cam.matrixWorld.elements;
  const x = Math.min(half, Math.max(-half, e[12]));
  const z = Math.min(half, Math.max(-half, e[14]));
  const up = Math.max(e[13] - t.heightAt(x, z), 0.01);
  const d2 = (e[12] - x) ** 2 + up * up + (e[14] - z) ** 2;
  const frame = renderer.getRenderTarget();
  const rows = frame ? frame.height : renderer.getDrawingBufferSize(drawn).y;
  const deep = ((t.size / (t.n - 1)) * 0.5 * rows * cam.projectionMatrix.elements[5] * up) / d2;
  return deep < FAR_PX[was ? 1 : 0];
}

/**
 * A grid for a far camera (the ground's, and the spindrift's sheets, which are laid out the same way, n by n
 * vertices row by row): the same vertices (the attributes are shared, nothing is copied), every
 * `stride`-th one inside, and every one along the four borders, so the top still meets the cut faces vertex for
 * vertex. The outermost ring of coarse cells is a fan from an inner corner to the border's own vertices: no
 * vertex lies on another triangle's edge. From the orbit a cell of the full grid is about a pixel deep on the
 * window, and a triangle that small is shaded several times over (every pixel it touches, in blocks of four,
 * once more for each neighbour under 4x MSAA): the top's frame time was the count of its triangles, not its
 * shading. Null if the grid does not divide.
 */
export function farGround(ground: THREE.BufferGeometry, n: number, stride = 2): THREE.BufferGeometry | null {
  const s = stride;
  const m = (n - 1) / s;
  if (!Number.isInteger(m) || m < 3 || !ground.index) return null;
  const idx: number[] = [];
  // a triangle in the full grid's own winding, (r, c), (r + 1, c), (r, c + 1), whatever order it is given in
  const tri = (ra: number, ca: number, rb: number, cb: number, rc: number, cc: number): void => {
    const o = (rb - ra) * (cc - ca) - (cb - ca) * (rc - ra);
    if (o > 0) idx.push(ra * n + ca, rb * n + cb, rc * n + cc);
    else if (o < 0) idx.push(ra * n + ca, rc * n + cc, rb * n + cb);
  };
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      const r0 = i * s;
      const c0 = j * s;
      const r1 = r0 + s;
      const c1 = c0 + s;
      // which of the cell's sides lie on the border: back, right, front, left
      const outer = [r0 === 0, c1 === n - 1, r1 === n - 1, c0 === 0];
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
  const far = new THREE.BufferGeometry();
  for (const name of Object.keys(ground.attributes)) far.setAttribute(name, ground.getAttribute(name));
  far.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  far.boundingBox = ground.boundingBox ? ground.boundingBox.clone() : null;
  far.boundingSphere = ground.boundingSphere ? ground.boundingSphere.clone() : null;
  return far;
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
