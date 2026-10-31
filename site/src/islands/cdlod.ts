// The engine's ground as CDLOD patches: finer where the camera is and where the ground is rough, coarser away
// from it, at about the same size on the screen everywhere (the manual, THE SLAB). The grid, the morph and the
// heights read in the vertex stage are Filip Strugar's CDLOD ("Continuous Distance-Dependent Level of Detail for
// Rendering Heightmaps", Journal of Graphics, GPU, and Game Tools 14(4), 2009); the choice of level by screen-space
// error as well as distance, and the skirts that close the joins it leaves, are Thatcher Ulrich's chunked LOD
// ("Rendering Massive Terrains using Chunked Level of Detail Control", SIGGRAPH 2002 course notes). SOURCES.md.
//
// How it is put together, for whoever changes it:
//   - One grid of PATCH x PATCH quads with a skirt round it, drawn instanced. Each instance is a node of a quadtree
//     over the slab: its corner, its quad size (level l has quads quad0 * 2^l metres wide), its morph and its
//     error. The vertex stage reads the heights from a float texture of the heightfield (four loads, bilinear, as
//     heightAt does on the CPU), so the patches carry no heights of their own and one grid serves every level.
//   - Why not Strugar's distance rings alone: they draw the slab at one density whatever its shape, and a 60 m
//     cliff whose lip runs between 1 to 2 m quads comes out sawn, the lip's triangles shaded as wall (seen on
//     Australia's opening view). So a node is split while either its quads are more than EDGE_PX device pixels
//     across or its geometric error (how far the file's samples lie from its own grid) is more than ERROR_PX: the
//     cliff is drawn at the file's spacing at the orbit, the flat ground in large quads, and a close view in fine
//     quads near the camera. Below the file's spacing the error is nil (no data finer than the samples), so only
//     the density rule refines there, and the patches draw the bilinear surface between samples.
//   - Morph (Strugar's, by the parent's need): the four children of a node that has just been split begin as their
//     parent's grid exactly (every odd vertex slid onto its even neighbour) and unfold as the parent's need grows
//     to MORPH_BAND times the limit, so a split or a merge never pops. Siblings share their morph, so they meet
//     without a crack; where nodes of other parents or levels meet, the joins are a sub-pixel apart and each
//     patch's skirt (a strip hanging from its edges, as deep as its error and a few pixels) closes them. Inside a
//     detail window the error is the file's and nil at its level, so there a skirt hangs as deep as the window's own
//     heights lie off the node's edges (windowEdges, round nine: the cape's cliffs showed sky through the joins).
//   - Patches are cut at the slab's border (their vertices clamped to it; no skirt there). The cut faces' top
//     edge is moved in its own vertex stage onto the ground's edge as drawn (the level and morph along each border
//     are a small texture written with the selection), so ground and faces share one edge at every level.
//   - Detail windows (def.detail): finer rasters over rectangles, fetched when the orbit's centre is inside one
//     and the camera within its `near`, laid over the file's heights in the vertex stage and in heightAt (picks,
//     clearance, the pan), blended in over a band inside their border; freed when the camera leaves. Up to
//     SLOTS at once, the finest winning where they overlap. A window goes to the GPU in bands of rows, BAND_BYTES a
//     drawn frame (round six, r6-P3-uploads: the cape's 8.1 MB in one frame was a stall on an ordinary laptop),
//     into a texture made empty at its full size; it is laid (heightAt, the slots) only once whole, so the ground
//     is never drawn from a part-sent window, and is the same once in. Each window keeps its texture while it is
//     laid, whichever slot it is in. Lab: ?detailup=old sends a window whole in the frame it lands.
//   - Relief (GroundSpec.relief, ground.ts): metres finer than any raster, added along the normal near the camera
//     and faded out by the pixel's footprint (far ground untouched), and faded to nothing at the border.
//   - The sun's shadow map is drawn by the same patches (a second instanced mesh on the shadow layer) at one
//     level, the one at the file's own spacing, over the whole slab: the map is drawn once and must not depend on
//     where the camera was when it was drawn.
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Frustum,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  RGBAFormat,
  RedFormat,
  Vector3,
  Vector4,
  type Material,
  type PerspectiveCamera,
  type Texture,
  Vector2,
} from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  cameraPosition,
  clamp,
  float,
  floor,
  fract,
  int,
  ivec2,
  max,
  min,
  mix,
  normalLocal,
  normalize,
  positionGeometry,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { layWindow, loadWindow, type Heightfield, type HeightWindow } from './heightfield';
import type { DetailWindow, IslandView } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Quads along a patch's side (even: the morph pairs vertices), device pixels a quad may span at the node's
 *  nearest point before the node is split (about half to whole of that settled), and device pixels the file's
 *  samples may lie off a node's grid before it is split. The lab's ?lod=<edge>,<error>,<patch> overrides them.
 *  (The edge was 12 until October 9: at Australia's closest view 24 draws 0.44 M fewer triangles and the frame
 *  about 2 ms faster, the ground's costly fragment stage run over fewer, larger triangles; the frames at the
 *  default and closest views differ by a mean of 0.001 and 0.010 of 255, 0.001% of pixels over 8 levels. 32
 *  gains nothing more.) */
const TUNE = { patch: 16, edge: 24, error: 1 };
/** A split node's children unfold from its grid while its need (quad or error over its limit) goes from 1 to this. */
const MORPH_BAND = 1.6;
/** Device pixels a skirt hangs below its patch's edge, beyond the patch's own error. */
const SKIRT_PX = 3;
/** Round nine (r9-cliff2): skirts inside a detail window hang as deep as the window's own heights lie off the patches'
 *  edges (windowEdges). `?skirt=old` (or `?cliff2=old`): as before, the file's error alone. */
const WINDOW_SKIRT = typeof location === 'undefined'
  || !['skirt', 'cliff2'].some((k) => new URLSearchParams(location.search).get(k) === 'old');
/** Detail windows laid at once. */
const SLOTS = 4;
/** Bytes of a detail window sent to the GPU a drawn frame (rows in bands; WebGL2 sends a band twice: its own texture, then the copy). */
const BAND_BYTES = 1 << 20;
const DETAIL_WHOLE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('detailup') === 'old';
/** The texture drawing as a renderer sees it (the patches' mesh hands it over on its first draw). */
type Sender = { initTexture: (t: Texture) => void; copyTextureToTexture: (src: Texture, dst: Texture, region: null, at: Vector2) => void };
/** The finest quad as a share of the finest raster's spacing (the file's, or a window's): below the spacing the
 *  patches draw the bilinear surface between samples, so a cell seen close is smooth, not two flat triangles. */
const SUB = 4;
/** Metres the frustum test is widened by (windows and relief lift the ground a little off its file's box). */
const CULL_MARGIN = 1;

export interface ReliefHook {
  /** Metres along `normal` at a world position (vec3), and the ground's normal there. */
  at: (p: N) => { h: N; normal: N };
  /** The shortest wavelength in it, metres: the geometry takes it only where a quad is a small share of that. */
  scale: number;
}

export interface Patches {
  /** The camera's patches (instanced; `frustumCulled` off, selected here). */
  mesh: Mesh;
  /** The same patches at one level on the shadow layer: what casts the ground's shadow. */
  caster: Mesh;
  /** Put the patches' position (and with `normals`, the normal) on a material for the ground mesh. */
  wear: (material: Material, o: { normals: boolean; relief: ReliefHook | null }) => void;
  /** Put the cut faces' top edge on the ground's edge as drawn, on the skirt's material. False if it has its own positionNode. */
  follow: (material: Material) => boolean;
  /** Select for the camera as placed (call before each drawn frame). Returns true when anything changed. */
  update: (camera: PerspectiveCamera, heightPx: number) => boolean;
  /** Detail windows: load or free by the view and the eye (call each drawn frame). Calls `changed` when one lands or
   *  goes. */
  tick: (view: IslandView, eye?: { x: number; y: number; z: number }) => void;
  /** For the ground's material: where windows lie (0..1) and the ground's normal from their heights (world). */
  detail: { weight: (p: N) => N; normal: (p: N) => N } | null;
  /** The ground's height at a world (x, z) (vec2) as the patches draw it at the file's spacing and finer: the
   *  file's cells split as fileHeight splits them, the loaded detail windows laid over them (heightAt's rule).
   *  Not the relief. For ctx.groundHeight. */
  height: (p: N) => N;
  info: () => { patches: number; levels: number; quad0: number; windows: string[] };
  /** Detail windows asked for and not yet laid (loading, or on their way to the GPU): a capture draws until 0. */
  pending: () => number;
  /** THE DETAIL RUNGS (governor.ts): the error a node may show, as a share of the tune's, from the next update. */
  errorScale: (share: number) => void;
  dispose: () => void;
}

interface Level {
  q: number;
  size: number;
  cols: number;
  rows: number;
  min: Float32Array;
  max: Float32Array;
  /** Metres the file's samples lie off this level's grid at most, per node. */
  err: Float32Array;
  /** The largest twist (a + d - b - c) of a cell split the other way from the grid's diagonal, per node: at the
   *  file's level and finer the grid cuts across such a cell's crease by up to a quarter of it (scaled by q). */
  crease: Float32Array;
  /** Metres the laid detail windows' heights lie off this level's patch edges at most, per node (0 off a window):
   *  what a skirt must close there (windowEdges). */
  edge: Float32Array;
}

function floatTexture(data: Float32Array, w: number, h: number, rgba = false): DataTexture {
  const t = new DataTexture(data, w, h, rgba ? RGBAFormat : RedFormat, FloatType);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/**
 * The file's heights at a world (x, z) (vec2), as the slab's old mesh drew them: each cell two triangles split
 * along the diagonal whose ends are nearer in height, so a cliff's lip and foot stay straight whichever way
 * they run (bilinear between samples rounds them into scallops at a close view). heightAt on the CPU stays
 * bilinear (the sea's bed and every island read it); the two differ by a quarter of a cell's twist at most.
 * `base` is a texture node of hf.y (floatTexture, nearest). The patches read it; so does ctx.groundHeight.
 */
export function fileHeight(base: N, hf: Heightfield): (p: N) => N {
  const W = hf.width, D = hf.depth;
  const half = vec2(W / 2, D / 2);
  const baseSize = vec2(hf.nx, hf.nz);
  const baseScale = vec2((hf.nx - 1) / W, (hf.nz - 1) / D);
  return (p: N): N => {
    const c = clamp(p.add(half).mul(baseScale), vec2(0, 0), baseSize.sub(1));
    const i = min(floor(c), baseSize.sub(2));
    const f = c.sub(i);
    const at = ivec2(i);
    const a = base.load(at).r;
    const b = base.load(at.add(ivec2(1, 0))).r;
    const cc = base.load(at.add(ivec2(0, 1))).r;
    const d = base.load(at.add(ivec2(1, 1))).r;
    const alongAD = a.sub(d).abs().lessThanEqual(b.sub(cc).abs());
    const ad = f.x.greaterThanEqual(f.y).select(a.add(b.sub(a).mul(f.x)).add(d.sub(b).mul(f.y)), a.add(cc.sub(a).mul(f.y)).add(d.sub(cc).mul(f.x)));
    const bc = f.x.add(f.y).lessThanEqual(1).select(a.add(b.sub(a).mul(f.x)).add(cc.sub(a).mul(f.y)), d.add(cc.sub(d).mul(float(1).sub(f.x))).add(b.sub(d).mul(float(1).sub(f.y))));
    return alongAD.select(ad, bc);
  };
}

/** The file's heights as a texture for fileHeight, for an island whose ground is not the patches (ctx.groundHeight). */
export function fileHeightTexture(hf: Heightfield): DataTexture {
  const t = floatTexture(hf.y, hf.nx, hf.nz);
  t.name = 'island heights (ground height)';
  return t;
}

/**
 * The one grid: (PATCH + 1)^2 vertices at integer (i, 0, j), every quad split along the same diagonal, and a
 * skirt: each border vertex again with y = 1 (the vertex stage hangs it below its twin), joined to it by quads
 * facing out of the patch.
 */
function gridAttributes(PATCH: number): { position: BufferAttribute; normal: BufferAttribute; uv: BufferAttribute; index: BufferAttribute } {
  const n = PATCH + 1;
  const ring: [number, number][] = [];
  for (let i = 0; i < PATCH; i++) ring.push([i, 0]);
  for (let j = 0; j < PATCH; j++) ring.push([PATCH, j]);
  for (let i = PATCH; i > 0; i--) ring.push([i, PATCH]);
  for (let j = PATCH; j > 0; j--) ring.push([0, j]);
  const count = n * n + ring.length;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  // uv: 0..1 across the patch (not the slab: an island's material reads positionWorld; three's WebGL2 shadow path
  // asks for a uv attribute when a material moves its shadow position, and warns without one)
  const uv = new Float32Array(count * 2);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      pos[k * 3] = i;
      pos[k * 3 + 2] = j;
      nor[k * 3 + 1] = 1;
      uv[k * 2] = i / PATCH;
      uv[k * 2 + 1] = j / PATCH;
    }
  }
  ring.forEach(([i, j], r) => {
    const k = n * n + r;
    pos[k * 3] = i;
    pos[k * 3 + 1] = 1;
    pos[k * 3 + 2] = j;
    nor[k * 3 + 1] = 1;
    uv[k * 2] = i / PATCH;
    uv[k * 2 + 1] = j / PATCH;
  });
  // the diagonal from (i, j) to (i + 1, j + 1) in every quad: a fully morphed grid is then its parent's,
  // triangle for triangle
  const idx: number[] = [];
  for (let j = 0; j < PATCH; j++) {
    for (let i = 0; i < PATCH; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      idx.push(a, c, d, a, d, b);
    }
  }
  // the skirt: round the border (anticlockwise seen from above, +y), each piece a quad facing out
  ring.forEach(([i, j], r) => {
    const [i2, j2] = ring[(r + 1) % ring.length];
    const t0 = j * n + i;
    const t1 = j2 * n + i2;
    const s0 = n * n + r;
    const s1 = n * n + ((r + 1) % ring.length);
    // the quad's normal must point away from the patch's centre: (t1 - t0) x (down) has that sign or its opposite
    const ex = i2 - i;
    const ez = j2 - j;
    // cross((ex, 0, ez), (0, -1, 0)) = (ez, 0, -ex); outward is away from (PATCH/2, PATCH/2)
    const out = ez * (i - PATCH / 2) - ex * (j - PATCH / 2) > 0;
    if (out) idx.push(t0, t1, s1, t0, s1, s0);
    else idx.push(t0, s1, t1, t0, s0, s1);
  });
  const all = new Uint16Array(idx);
  return {
    position: new BufferAttribute(pos, 3),
    normal: new BufferAttribute(nor, 3),
    uv: new BufferAttribute(uv, 2),
    index: new BufferAttribute(all, 1),
  };
}

export function makePatches(o: {
  hf: Heightfield;
  detail: DetailWindow[];
  datum: number;
  reliefScale: number | null;
  /** Called when a detail window lands or is freed (a frame is owed). */
  changed: () => void;
  /** Lab: [edge px, error px, quads a patch] in place of TUNE's. */
  tune?: number[];
  /** Lab: the ground takes the sun's shadow where it is drawn, not on the caster's surface. */
  drawnShadow?: boolean;
  /** MAX DETAIL (detail.ts): every detail window wanted from the start, wherever the eye is, and laid whole when it
   *  lands (a capture's eye flies over all of them). */
  everyWindow?: boolean;
  /** What casts the ground's shadow: the slab's old mesh (positions only). */
  casterGeometry: BufferGeometry;
}): Patches {
  const { hf } = o;
  const EDGE_PX = o.tune?.[0] || TUNE.edge;
  const ERROR_TUNED = o.tune?.[1] || TUNE.error;
  let ERROR_PX = ERROR_TUNED;
  const PATCH = Math.max(2, Math.round((o.tune?.[2] || TUNE.patch) / 2) * 2);
  const W = hf.width;
  const D = hf.depth;
  const dx = W / (hf.nx - 1);
  const dz = D / (hf.nz - 1);
  const spacing = Math.max(dx, dz);

  // ---- the levels
  const windowSpacing = o.detail.map((d) => Math.max((d.rect[2] - d.rect[0]) / (d.meta.width - 1), (d.rect[3] - d.rect[1]) / (d.meta.height - 1)));
  // the finest quad outside detail windows, and inside them
  let quadBase = spacing / SUB;
  if (o.reliefScale) quadBase = Math.min(quadBase, o.reliefScale / 4);
  const quad0 = Math.min(quadBase, ...windowSpacing.map((w) => w / 2));
  const count = Math.max(1, Math.ceil(Math.log2(Math.max(W, D) / (PATCH * quad0) - 1e-9)) + 1);
  const levels: Level[] = [];
  for (let l = 0; l < count; l++) {
    const q = quad0 * 2 ** l;
    const size = q * PATCH;
    const cols = Math.max(1, Math.ceil(W / size - 1e-9));
    const rows = Math.max(1, Math.ceil(D / size - 1e-9));
    const n = cols * rows;
    levels.push({ q, size, cols, rows, min: new Float32Array(n), max: new Float32Array(n), err: new Float32Array(n), crease: new Float32Array(n), edge: new Float32Array(n) });
  }
  /** The finest level drawn outside a loaded detail window. */
  let baseLevel = 0;
  while (baseLevel + 1 < count && levels[baseLevel].q < quadBase * 0.9999) baseLevel++;
  /** The finest level whose quads are no wider than the file's spacing: from it down, the error is nil. */
  let fileLevel = 0;
  while (fileLevel + 1 < count && levels[fileLevel + 1].q <= spacing * 1.0001) fileLevel++;
  {
    // each node's lowest and highest ground (the file's samples it spans; bilinear never leaves their range)
    const L0 = levels[0];
    for (let iz = 0; iz < L0.rows; iz++) {
      const j0 = Math.max(0, Math.floor((iz * L0.size) / dz));
      const j1 = Math.min(hf.nz - 1, Math.ceil(((iz + 1) * L0.size) / dz));
      for (let ix = 0; ix < L0.cols; ix++) {
        const i0 = Math.max(0, Math.floor((ix * L0.size) / dx));
        const i1 = Math.min(hf.nx - 1, Math.ceil(((ix + 1) * L0.size) / dx));
        let lo = Infinity;
        let hi = -Infinity;
        let twist = 0;
        const y = hf.y;
        const nx = hf.nx;
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const v = y[j * nx + i];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
            if (i < i1 && j < j1) {
              const k = j * nx + i;
              const a = y[k];
              const b = y[k + 1];
              const c = y[k + nx];
              const d = y[k + nx + 1];
              if (Math.abs(a - d) > Math.abs(b - c)) twist = Math.max(twist, Math.abs(a + d - b - c));
            }
          }
        }
        L0.min[iz * L0.cols + ix] = lo;
        L0.max[iz * L0.cols + ix] = hi;
        L0.crease[iz * L0.cols + ix] = twist;
      }
    }
    // a level's error: how far its children's grid vertices (the five in each of its cells: the four edges'
    // middles and the centre) lie off its own triangles, and its children's own error (Ulrich's bound)
    const h = hf.baseHeightAt;
    for (let l = 1; l < count; l++) {
      const a = levels[l - 1];
      const b = levels[l];
      for (let iz = 0; iz < b.rows; iz++) {
        for (let ix = 0; ix < b.cols; ix++) {
          let lo = Infinity;
          let hi = -Infinity;
          let err = 0;
          for (let v = 0; v < 2; v++) {
            for (let u = 0; u < 2; u++) {
              const cx = ix * 2 + u;
              const cz = iz * 2 + v;
              if (cx >= a.cols || cz >= a.rows) continue;
              lo = Math.min(lo, a.min[cz * a.cols + cx]);
              hi = Math.max(hi, a.max[cz * a.cols + cx]);
              err = Math.max(err, a.err[cz * a.cols + cx]);
              b.crease[iz * b.cols + ix] = Math.max(b.crease[iz * b.cols + ix], a.crease[cz * a.cols + cx]);
            }
          }
          b.min[iz * b.cols + ix] = lo;
          b.max[iz * b.cols + ix] = hi;
          if (l > fileLevel) {
            const q = b.q;
            const x0 = -W / 2 + ix * b.size;
            const z0 = -D / 2 + iz * b.size;
            const cells = Math.min(PATCH, Math.ceil((W / 2 - x0) / q));
            const rowsN = Math.min(PATCH, Math.ceil((D / 2 - z0) / q));
            const clampX = (x: number): number => Math.min(W / 2, x);
            const clampZ = (z: number): number => Math.min(D / 2, z);
            for (let j = 0; j < rowsN; j++) {
              const za = clampZ(z0 + j * q);
              const zb = clampZ(z0 + (j + 1) * q);
              const zm = (za + zb) / 2;
              for (let i = 0; i < cells; i++) {
                const xa = clampX(x0 + i * q);
                const xb = clampX(x0 + (i + 1) * q);
                const xm = (xa + xb) / 2;
                const A = h(xa, za);
                const B = h(xb, za);
                const C = h(xa, zb);
                const Dd = h(xb, zb);
                err = Math.max(
                  err,
                  Math.abs(h(xm, za) - (A + B) / 2),
                  Math.abs(h(xa, zm) - (A + C) / 2),
                  Math.abs(h(xm, zm) - (A + Dd) / 2),
                );
                if (i === cells - 1) err = Math.max(err, Math.abs(h(xb, zm) - (B + Dd) / 2));
                if (j === rowsN - 1) err = Math.max(err, Math.abs(h(xm, zb) - (C + Dd) / 2));
              }
            }
          }
          b.err[iz * b.cols + ix] = err;
        }
      }
    }
  }

  // ---- the heights on the GPU
  const baseTex = floatTexture(hf.y, hf.nx, hf.nz);
  baseTex.name = 'island heights';
  const base = texture(baseTex);
  const half = vec2(W / 2, D / 2);
  const toSlab = (p: N): N => clamp(p, half.negate(), half);
  /** Bilinear between the four samples round `s` (in samples) of a raster `size` (nx, nz) samples. */
  const bilinear = (t: N, size: N, s: N): N => {
    const c = clamp(s, vec2(0, 0), size.sub(1));
    const i = min(floor(c), size.sub(2));
    const f = c.sub(i);
    const at = ivec2(i);
    const h00 = t.load(at).r;
    const h10 = t.load(at.add(ivec2(1, 0))).r;
    const h01 = t.load(at.add(ivec2(0, 1))).r;
    const h11 = t.load(at.add(ivec2(1, 1))).r;
    return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
  };
  const baseHeight = fileHeight(base, hf);

  // detail windows: SLOTS textures, each with its rectangle and (nx, nz, blend, on)
  const placeholder = floatTexture(new Float32Array(4), 2, 2);
  const nSlots = Math.min(SLOTS, o.detail.length);
  const slots = Array.from({ length: nSlots }, () => ({
    tex: texture(placeholder),
    rect: uniform(new Vector4(0, 0, 1, 1)),
    info: uniform(new Vector4(2, 2, 1, 0)),
    window: null as HeightWindow | null,
  }));
  const finest = uniform(spacing);
  /** How much of slot s lies at p (the CPU's windowWeight). */
  const slotWeight = (s: (typeof slots)[number], p: N): N => {
    const e = min(min(p.x.sub(s.rect.x), s.rect.z.sub(p.x)), min(p.y.sub(s.rect.y), s.rect.w.sub(p.y)));
    return smoothstep(float(0), s.info.z, e).mul(s.info.w);
  };
  /** The ground at a world (x, z) with the loaded windows laid over the file's (heightAt's rule). */
  const height = (p: N): N => {
    let h: N = baseHeight(p);
    for (const s of slots) {
      const size = s.info.xy;
      const at = p.sub(s.rect.xy).div(s.rect.zw.sub(s.rect.xy)).mul(size.sub(1));
      h = mix(h, bilinear(s.tex, size, at), slotWeight(s, p));
    }
    return h;
  };
  /** The ground's unit normal at p from central differences `e` metres either side. */
  const normalAt = (p: N, e: N): N => {
    const hx = height(p.add(vec2(e, 0))).sub(height(p.sub(vec2(e, 0))));
    const hz = height(p.add(vec2(0, e))).sub(height(p.sub(vec2(0, e))));
    return normalize(vec3(hx.negate(), e.mul(2), hz.negate()));
  };

  // ---- the meshes
  const grid = gridAttributes(PATCH);
  let capacity = 1024;
  const patchData = { a: new Float32Array(capacity * 4), b: new Float32Array(capacity * 4) };
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(grid.index);
  geometry.setAttribute('position', grid.position);
  geometry.setAttribute('normal', grid.normal);
  geometry.setAttribute('uv', grid.uv);
  const setInstances = (): void => {
    geometry.setAttribute('cdlodPatch', new InstancedBufferAttribute(patchData.a, 4));
    geometry.setAttribute('cdlodNode', new InstancedBufferAttribute(patchData.b, 4));
  };
  setInstances();
  geometry.instanceCount = 0;
  /** Device pixels a metre spans at a metre from the camera, inverted: metres a pixel at distance d is d * pxAngle. */
  const pxAngle = uniform(0);

  /** The patch vertex: morphed, clamped to the slab, on the ground; a skirt vertex hung below its twin. */
  const vertex = (v: { camera: boolean; windows: boolean; normals: boolean; relief: ReliefHook | null }): N =>
    Fn(() => {
      const g = positionGeometry.xz;
      const P = attribute('cdlodPatch', 'vec4');
      const corner = P.xy;
      const q = P.z;
      // the morph: odd vertices slide onto their even neighbours by the node's k (P.w)
      const gm = v.camera ? g.sub(fract(g.mul(0.5)).mul(2).mul(P.w)) : g;
      const p = toSlab(corner.add(gm.mul(q))).toVar();
      const out = vec3(p.x, v.windows ? height(p) : baseHeight(p), p.y).toVar();
      if (v.normals) normalLocal.assign(normalAt(p, max(q, finest)));
      if (v.camera) {
        const foot = cameraPosition.distance(out).mul(pxAngle);
        // from the slab's border inward, metres (the border's own edge belongs to the cut faces)
        const inside = min(half.x.sub(p.x.abs()), half.y.sub(p.y.abs()));
        if (v.relief) {
          const r = v.relief.at(out);
          // the geometry takes the relief only where a quad is a small share of its shortest wavelength (a
          // pixel at most a sixth of a quad's share of it; none from a third), and none at the border
          const s = v.relief.scale;
          const near = float(1).sub(smoothstep(s / (EDGE_PX * 6), s / (EDGE_PX * 3), foot));
          out.addAssign(r.normal.mul(r.h.mul(near).mul(smoothstep(float(0), float(0.5), inside))));
        }
        const E = attribute('cdlodNode', 'vec4');
        const drop = max(E.x.mul(2), foot.mul(SKIRT_PX)).mul(positionGeometry.y).mul(inside.greaterThan(1e-4).select(float(1), float(0)));
        out.y.subAssign(drop);
      }
      return out;
    })();

  const mesh: Mesh<InstancedBufferGeometry, Material> = new Mesh(geometry, new MeshBasicNodeMaterial() as Material);
  mesh.name = 'island ground';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  /** the renderer, from the mesh's first draw: detail windows are sent with it in bands (sendBand) */
  let sender: Sender | null = null;
  const drawn = mesh.onBeforeRender;
  mesh.onBeforeRender = function (this: Mesh, renderer, ...rest) {
    sender = renderer as unknown as Sender;
    return drawn.call(this, renderer, ...rest);
  };

  // the caster: the slab's old mesh (slab.ts, groundGeometry), the same surface as baseHeight draws at the file's
  // level and finer, on the shadow layer. The map is drawn once and must not depend on where the camera was then.
  const caster = new Mesh(o.casterGeometry, new MeshBasicNodeMaterial());
  caster.name = 'island ground shadow';
  (caster.material as Material).name = 'island ground (shadow)';
  caster.frustumCulled = false;
  caster.castShadow = true;
  caster.receiveShadow = false;

  // The ground takes the sun's shadow as if it lay on the caster's surface (receivedShadowPositionNode), so a
  // coarse patch, a patch between levels or one bent by relief is never shadowed by the ground it stands for.

  const wear = (material: Material, w: { normals: boolean; relief: ReliefHook | null }): void => {
    const m = material as Material & { positionNode: N; receivedShadowPositionNode: N };
    m.positionNode = vertex({ camera: true, windows: nSlots > 0, normals: w.normals, relief: w.relief });
    if (!m.receivedShadowPositionNode && !o.drawnShadow) m.receivedShadowPositionNode = vec3(positionWorld.x, baseHeight(positionWorld.xz), positionWorld.z);
    (mesh.material as Material).dispose();
    mesh.material = material;
  };

  // ---- the border, for the cut faces' top edge: rows 0..3 each edge's cells (level, morph); row 4 each level's quad
  const cell = levels[0].size;
  const cellsX = Math.ceil(W / cell - 1e-9);
  const cellsZ = Math.ceil(D / cell - 1e-9);
  const borderW = Math.max(cellsX, cellsZ, count);
  const borderData = new Float32Array(borderW * 5 * 4);
  for (let l = 0; l < count; l++) borderData[(4 * borderW + l) * 4] = levels[l].q;
  const borderTex = floatTexture(borderData, borderW, 5, true);
  borderTex.name = 'island ground border';
  const border = texture(borderTex);

  const follow = (material: Material): boolean => {
    const m = material as Material & { positionNode: N };
    if (m.positionNode) return false;
    m.positionNode = Fn(() => {
      const out = positionGeometry.toVar();
      const edge = attribute('rim', 'float');
      If(edge.greaterThanEqual(0), () => {
        // which axis the edge runs along, and the coordinate along it
        const alongX = edge.equal(0).or(edge.equal(2));
        const s = alongX.select(out.x, out.z);
        const origin = alongX.select(float(-W / 2), float(-D / 2));
        const end = origin.negate();
        const cells = alongX.select(float(cellsX), float(cellsZ));
        const c = floor(s.sub(origin).div(cell)).clamp(0, cells.sub(1));
        const node = border.load(ivec2(int(c), int(edge)));
        const q = border.load(ivec2(int(node.x), int(4))).x;
        const k = node.y;
        const at = (t: N): N => alongX.select(vec2(t, out.z), vec2(out.x, t));
        // the drawn edge round s: the even vertex at or before it, the odd one after (slid back by k), the next even
        const m0 = floor(s.sub(origin).div(q.mul(2))).mul(2);
        const s0 = clamp(origin.add(m0.mul(q)), origin, end).toVar();
        const s1 = clamp(origin.add(m0.add(float(1).sub(k)).mul(q)), origin, end).toVar();
        const s2 = clamp(origin.add(m0.add(2).mul(q)), origin, end).toVar();
        const h0 = height(at(s0));
        const h1 = height(at(s1));
        const h2 = height(at(s2));
        const y = s
          .lessThan(s1)
          .select(mix(h0, h1, s.sub(s0).div(max(s1.sub(s0), 1e-6)).clamp(0, 1)), mix(h1, h2, s.sub(s1).div(max(s2.sub(s1), 1e-6)).clamp(0, 1)));
        out.y.assign(max(y, attribute('rimFloor', 'float')));
      });
      return out;
    })();
    return true;
  };

  // ---- selection
  const camPos = new Vector3();
  const frustum = new Frustum();
  const viewProj = new Matrix4();
  let n = 0;
  let lastKey = '';
  let foot1 = 1; // metres a device pixel spans at a metre
  const baseY = Math.min(hf.minY, 0) - Math.max(W, D);
  let box = { x0: 0, x1: 0, z0: 0, z1: 0, y0: 0, y1: 0 };
  const nodeBox = (l: number, ix: number, iz: number): boolean => {
    const L = levels[l];
    const x0 = -W / 2 + ix * L.size;
    const z0 = -D / 2 + iz * L.size;
    if (x0 >= W / 2 || z0 >= D / 2) return false;
    box = { x0, z0, x1: Math.min(W / 2, x0 + L.size), z1: Math.min(D / 2, z0 + L.size), y0: L.min[iz * L.cols + ix], y1: L.max[iz * L.cols + ix] };
    return true;
  };
  /** Whether the node's box meets a loaded detail window (only there may it be finer than baseLevel). */
  const inWindow = (): boolean =>
    hf.windows.some((w) => box.x0 < w.rect[2] && box.x1 > w.rect[0] && box.z0 < w.rect[3] && box.z1 > w.rect[1]);
  /** The node's need: its quads' width and its error at its nearest point, each over its limit (split above 1). */
  const need = (l: number, ix: number, iz: number): number => {
    const ex = Math.max(box.x0 - camPos.x, 0, camPos.x - box.x1);
    const ey = Math.max(box.y0 - camPos.y, 0, camPos.y - box.y1);
    const ez = Math.max(box.z0 - camPos.z, 0, camPos.z - box.z1);
    const px = Math.hypot(ex, ey, ez) * foot1;
    if (px <= 0) return Infinity;
    const L = levels[l];
    let err = L.err[iz * L.cols + ix];
    // at the file's level and finer, where a cell is eight pixels or more, the creases the grid cuts across
    if (l <= fileLevel && spacing > px * 8) err = Math.max(err, (L.crease[iz * L.cols + ix] * L.q) / (4 * spacing));
    // Finer than the file's level the ground between samples is flat triangles (baseHeight), so quads there buy
    // nothing but where relief or a detail window has more to draw (or a crease to cut, above)
    const dense = l > fileLevel || o.reliefScale !== null || inWindow();
    return Math.max(dense ? L.q / (px * EDGE_PX) : 0, err / (px * ERROR_PX));
  };
  const seen = (): boolean => {
    const m = CULL_MARGIN;
    // a node on the border keeps the face under it in the test
    const low = box.x0 <= -W / 2 || box.z0 <= -D / 2 || box.x1 >= W / 2 || box.z1 >= D / 2 ? baseY : box.y0;
    for (let k = 0; k < 4; k++) {
      const pl = frustum.planes[k];
      const nx = pl.normal.x;
      const ny = pl.normal.y;
      const nz = pl.normal.z;
      // the box's corner farthest along the plane's normal
      const px = nx >= 0 ? box.x1 + m : box.x0 - m;
      const py = ny >= 0 ? box.y1 + m : low - m;
      const pz = nz >= 0 ? box.z1 + m : box.z0 - m;
      if (nx * px + ny * py + nz * pz + pl.constant < 0) return false;
    }
    return true;
  };
  const emit = (l: number, ix: number, iz: number, k: number): void => {
    const L = levels[l];
    if (n === capacity) {
      capacity *= 2;
      const a = new Float32Array(capacity * 4);
      const b = new Float32Array(capacity * 4);
      a.set(patchData.a);
      b.set(patchData.b);
      patchData.a = a;
      patchData.b = b;
      setInstances();
    }
    const o4 = n * 4;
    patchData.a[o4] = -W / 2 + ix * L.size;
    patchData.a[o4 + 1] = -D / 2 + iz * L.size;
    patchData.a[o4 + 2] = L.q;
    patchData.a[o4 + 3] = k;
    // the skirt hangs at least twice the error the node is drawn with (its own, or its parent's while morphing)
    const parent = l + 1 < count ? levels[l + 1].err[(iz >> 1) * levels[l + 1].cols + (ix >> 1)] : 0;
    let skirt = Math.max(L.err[iz * L.cols + ix], parent * k);
    // (inside a detail window: the deepest a window's heights lie off this node's edges, its parent's or its
    // grandparent's, so a neighbour a level or two coarser is closed whichever side of the join stands higher)
    if (windowEdgeOn) {
      for (let a = 0, lx = ix, lz = iz; a < 3 && l + a < count; a++, lx >>= 1, lz >>= 1) {
        const La = levels[l + a];
        skirt = Math.max(skirt, La.edge[lz * La.cols + lx]);
      }
    }
    patchData.b[o4] = skirt;
    n++;
    // the border's cells under it: its level and morph, for the cut faces' top edge
    const c0 = Math.round((box.x0 + W / 2) / cell);
    const c1 = Math.ceil((box.x1 + W / 2) / cell - 1e-6);
    const r0 = Math.round((box.z0 + D / 2) / cell);
    const r1 = Math.ceil((box.z1 + D / 2) / cell - 1e-6);
    const put = (row: number, from: number, to: number): void => {
      for (let c = from; c < to; c++) {
        const at = (row * borderW + c) * 4;
        borderData[at + 0] = l;
        borderData[at + 1] = k;
      }
    };
    if (box.z1 >= D / 2) put(0, c0, c1);
    if (box.x1 >= W / 2) put(1, r0, r1);
    if (box.z0 <= -D / 2) put(2, c0, c1);
    if (box.x0 <= -W / 2) put(3, r0, r1);
  };
  const visit = (l: number, ix: number, iz: number, k: number): void => {
    if (!nodeBox(l, ix, iz) || !seen()) return;
    const b = need(l, ix, iz);
    if (b <= 1 || l === 0 || (l <= baseLevel && !inWindow())) {
      emit(l, ix, iz, k);
      return;
    }
    // the children unfold from this node's grid as its need goes from 1 to MORPH_BAND
    const kc = Math.min(1, Math.max(0, (MORPH_BAND - b) / (MORPH_BAND - 1)));
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) visit(l - 1, ix * 2 + u, iz * 2 + v, kc);
  };

  const update = (camera: PerspectiveCamera, heightPx: number): boolean => {
    camera.updateMatrixWorld();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    const tan = Math.tan(((camera.getEffectiveFOV() * Math.PI) / 180) / 2);
    const key = `${heightPx},${camera.projectionMatrix.elements.join(',')},${camera.matrixWorld.elements.join(',')}`;
    if (key === lastKey) return false;
    lastKey = key;
    foot1 = (2 * tan) / Math.max(1, heightPx);
    pxAngle.value = foot1;
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProj);
    n = 0;
    const top = count - 1;
    for (let iz = 0; iz < levels[top].rows; iz++) for (let ix = 0; ix < levels[top].cols; ix++) visit(top, ix, iz, 0);
    geometry.instanceCount = n;
    (geometry.getAttribute('cdlodPatch') as InstancedBufferAttribute).needsUpdate = true;
    (geometry.getAttribute('cdlodNode') as InstancedBufferAttribute).needsUpdate = true;
    borderTex.needsUpdate = true;
    return true;
  };

  // ---- the windows' joins (round nine, r9-cliff2)
  // A node's error (above) is the file's: at the file's level and finer it is nil, so inside a detail window a skirt
  // hung only SKIRT_PX. But the window's own samples are finer than the file's, and where a patch edge a level coarser
  // than its neighbour crosses a cliff's lip it skips samples that stand metres off its straight line: the join opened
  // into a thin wedge down the face, sky and sea showing through (Sand to sea's cape, the blue specks on the faces
  // at 1:1). So when windows are laid, each level's patch edges over them are walked at the window's spacing and the
  // most the drawn heights (hf.heightAt, the vertex stage's rule) lie off each edge's quads is kept per node; a skirt
  // hangs at least that. The split rule (need) is untouched: no node is drawn finer or coarser for it. A skirt is a
  // curtain under its edge, inside the ground (a heightfield has no overhang), so a deeper one shows only in a gap.
  // The walk is made for a window while its bands go to the GPU (a share each band, edgeStep), so its ~10 ms (this Mac)
  // is not one frame's; a window laid at once (?detailup=old) is walked when it lands.
  let windowEdgeOn = false;
  /** ms the windows' walks took, all told (info) */
  let windowEdgeMs = 0;
  /** the longest single share of a walk (info) */
  let windowEdgeSliceMs = 0;
  type EdgeJob = { w: HeightWindow; per: Float32Array[]; lines: [number, boolean][]; next: number; lb: number; h: (x: number, z: number) => number };
  /** Each window's walked edges, per level and node, kept while it is laid. */
  const edgeOf = new Map<HeightWindow, Float32Array[]>();
  const edgeJob = (w: HeightWindow): EdgeJob => {
    let lb = 0;
    while (lb < count && Math.round(levels[lb].q / w.spacing) < 2) lb++;
    const lines: [number, boolean][] = [];
    if (lb < count) {
      // the finest such level's node lines over the window; every coarser level's node edges lie on them
      const Sb = levels[lb].size;
      const [wx0, wz0, wx1, wz1] = w.rect;
      const kz0 = Math.max(0, Math.ceil((wz0 + D / 2) / Sb - 1e-9)), kz1 = Math.floor((Math.min(wz1, D / 2) + D / 2) / Sb + 1e-9);
      for (let k = kz0; k <= kz1; k++) lines.push([k, true]);
      const kx0 = Math.max(0, Math.ceil((wx0 + W / 2) / Sb - 1e-9)), kx1 = Math.floor((Math.min(wx1, W / 2) + W / 2) / Sb + 1e-9);
      for (let k = kx0; k <= kx1; k++) lines.push([k, false]);
    }
    // the ground as it will be drawn with this window laid (coarsest first, the finest wins: heightAt's rule)
    const h = (x: number, z: number): number => {
      let y = hf.baseHeightAt(x, z);
      for (const o of hf.windows) if (o !== w && o.spacing >= w.spacing) y = layWindow(o, x, z, y);
      return layWindow(w, x, z, y);
    };
    return { w, per: levels.map((L) => new Float32Array(L.cols * L.rows)), lines, next: 0, lb, h };
  };
  const hsBuf = new Float32Array(Math.ceil(Math.max(W, D) / quad0) + 4);
  /** Walk up to n of a job's lines: the drawn heights along each at the window's spacing, read once, then each level
   *  whose node edges include the line takes its quads' worst deviation from them, for the nodes on both sides. */
  const edgeStep = (j: EdgeJob, n: number): boolean => {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const { w, per, lb, h } = j;
    const [wx0, wz0, wx1, wz1] = w.rect;
    const step = w.spacing;
    const Sb = levels[lb]?.size ?? 1;
    const hs = hsBuf;
    for (const end = Math.min(j.lines.length, j.next + n); j.next < end; j.next++) {
      const [k, alongX] = j.lines[j.next];
      const fixed = Math.min((alongX ? -D / 2 : -W / 2) + k * Sb, alongX ? D / 2 : W / 2);
      const base = alongX ? -W / 2 : -D / 2, stop = alongX ? W / 2 : D / 2;
      const lo = alongX ? wx0 : wz0, hi = alongX ? wx1 : wz1;
      const c0 = Math.max(0, Math.floor((lo - base) / step)), c1 = Math.min(Math.floor((stop - base) / step + 1e-6), Math.ceil((hi - base) / step));
      for (let c = c0; c <= c1; c++) {
        const sp = Math.min(base + c * step, stop);
        hs[c - c0] = alongX ? h(sp, fixed) : h(fixed, sp);
      }
      for (let l = lb; l < count; l++) {
        const L = levels[l];
        const every = 2 ** (l - lb); // (this level's node edges lie on every every-th line)
        if (k % every !== 0) continue;
        const kk = k / every; // the node row (alongX) or column on the line's + side
        const m = Math.round(L.q / step);
        const E = per[l];
        for (let qa = Math.floor(c0 / m) * m; qa < c1; qa += m) {
          const a = Math.max(qa, c0), b = Math.min(qa + m, c1);
          if (b - a < 2) continue;
          const ha = hs[a - c0], hb = hs[b - c0];
          let dev = 0;
          for (let c = a + 1; c < b; c++) dev = Math.max(dev, Math.abs(hs[c - c0] - (ha + ((hb - ha) * (c - a)) / (b - a))));
          if (dev <= 0) continue;
          const along = Math.floor((qa * step) / L.size + 1e-9);
          if (along >= (alongX ? L.cols : L.rows)) continue;
          const across = alongX ? L.rows : L.cols;
          for (let r = kk - 1; r <= kk; r++) {
            if (r < 0 || r >= across) continue;
            const ni = alongX ? r * L.cols + along : along * L.cols + r;
            if (dev > E[ni]) E[ni] = dev;
          }
        }
      }
    }
    const dt = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
    windowEdgeMs += dt;
    windowEdgeSliceMs = Math.max(windowEdgeSliceMs, dt);
    return j.next >= j.lines.length;
  };
  /** The laid windows' walked edges into each level's `edge` (a window not yet walked is walked now). */
  const windowEdges = (): void => {
    for (const L of levels) L.edge.fill(0);
    windowEdgeOn = WINDOW_SKIRT && hf.windows.length > 0;
    for (const w of [...edgeOf.keys()]) if (!hf.windows.includes(w)) edgeOf.delete(w);
    if (!windowEdgeOn) return;
    for (const w of hf.windows) {
      let per = edgeOf.get(w);
      if (!per) {
        const j = edgeJob(w);
        edgeStep(j, Infinity);
        per = j.per;
        edgeOf.set(w, per);
      }
      levels.forEach((L, l) => { const E = per![l]; for (let i = 0; i < E.length; i++) if (E[i] > L.edge[i]) L.edge[i] = E[i]; });
    }
  };

  // ---- detail windows
  const state = new Map<string, { d: DetailWindow; loading: AbortController | null; window: HeightWindow | null; failed: boolean }>();
  for (const d of o.detail) state.set(d.name, { d, loading: null, window: null, failed: false });
  const inside = (d: DetailWindow, x: number, z: number, grow: number): boolean =>
    x >= d.rect[0] - grow && x <= d.rect[2] + grow && z >= d.rect[1] - grow && z <= d.rect[3] + grow;
  /** Each laid window's texture (made whole by sendBand, or at once under ?detailup=old), whichever slot it is in. */
  const texOf = new Map<HeightWindow, Texture>();
  /** A window on its way to the GPU: its texture made empty at full size, the band texture, the next row. */
  type Sending = { w: HeightWindow; gpu: Texture; band: DataTexture | null; rows: number; row: number; land: () => void; job: EdgeJob | null };
  let sending: Sending[] = [];
  const startSend = (w: HeightWindow, land: () => void): void => {
    const rows = Math.max(1, Math.min(w.nz, Math.floor(BAND_BYTES / (w.nx * 4))));
    const gpu = floatTexture(w.y, w.nx, w.nz);
    gpu.name = `island detail ${w.name}`;
    // made at its size and never sent from w.y (three skips the upload of a source not ready): the bands fill it
    gpu.source.dataReady = false;
    sending.push({ w, gpu, band: null, rows, row: 0, land, job: WINDOW_SKIRT ? edgeJob(w) : null });
  };
  const dropSend = (w: HeightWindow): void => {
    for (const x of sending) if (x.w === w) { x.gpu.dispose(); x.band?.dispose(); }
    sending = sending.filter((x) => x.w !== w);
  };
  /** One band of the first window being sent (BAND_BYTES); a window whole is laid at once. */
  const sendBand = (): void => {
    const x = sending[0];
    if (!x || !sender) return;
    const { w } = x;
    if (x.row === 0) sender.initTexture(x.gpu);
    const r0 = Math.min(x.row, w.nz - x.rows);
    if (!x.band) {
      x.band = floatTexture(w.y.subarray(r0 * w.nx, (r0 + x.rows) * w.nx), w.nx, x.rows);
      x.band.name = `island detail band ${w.name}`;
    } else {
      x.band.image.data = w.y.subarray(r0 * w.nx, (r0 + x.rows) * w.nx);
      x.band.needsUpdate = true;
    }
    sender.copyTextureToTexture(x.band, x.gpu, null, new Vector2(0, r0));
    x.row += x.rows;
    // (a share of the window's edge walk with each band, all of it by the last)
    if (x.job) edgeStep(x.job, x.row >= w.nz ? Infinity : Math.ceil(x.job.lines.length / Math.ceil(w.nz / x.rows)));
    if (x.row >= w.nz) {
      if (x.job) edgeOf.set(w, x.job.per);
      sending.shift();
      x.band.dispose();
      texOf.set(w, x.gpu);
      x.land();
    }
  };
  /** The loaded windows into the GPU's slots, coarsest first (the finest is laid last and wins). */
  const assign = (): void => {
    const loaded = [...state.values()].filter((s) => s.window).map((s) => s.window!) as HeightWindow[];
    loaded.sort((a, b) => b.spacing - a.spacing);
    const kept = loaded.slice(Math.max(0, loaded.length - nSlots));
    for (const w of hf.windows.slice()) if (!kept.includes(w)) hf.removeWindow(w.name);
    for (const w of kept) hf.addWindow(w);
    windowEdges();
    let finestSpacing = spacing;
    slots.forEach((s, k) => {
      const w = kept[k] ?? null;
      if (s.window !== w) {
        let t = w ? texOf.get(w) : undefined;
        if (w && !t) {
          t = floatTexture(w.y, w.nx, w.nz);
          t.name = `island detail ${w.name}`;
          texOf.set(w, t);
        }
        s.tex.value = t ?? placeholder;
        s.window = w;
      }
      if (w) {
        s.rect.value.set(w.rect[0], w.rect[1], w.rect[2], w.rect[3]);
        s.info.value.set(w.nx, w.nz, w.blend, 1);
        finestSpacing = Math.min(finestSpacing, w.spacing);
      } else {
        s.rect.value.set(0, 0, 1, 1);
        s.info.value.set(2, 2, 1, 0);
      }
    });
    finest.value = finestSpacing;
    // a window no longer laid gives its texture back
    for (const [w, t] of texOf) if (!kept.includes(w)) { t.dispose(); texOf.delete(w); }
    lastKey = '';
    o.changed();
  };
  const tick = (view: IslandView, eye?: { x: number; y: number; z: number }): void => {
    if (state.size === 0) return;
    sendBand();
    const { x, z } = view.centre;
    // A window is wanted while the point looked at is on it and near, and kept a little further. Round eight: and
    // while the eye itself stands over it or beside it, wherever it looks. Turning in place on Sand to sea's cape
    // to look out to sea took the point ahead off the cape and freed its relief, and turning back fetched it and sent
    // it to the GPU again (the freeze he saw when turning), the cliffs changing as it landed.
    const eyeNear = (s: { d: DetailWindow }, grow: number): boolean =>
      !!eye && inside(s.d, eye.x, eye.z, grow) && eye.y < s.d.near;
    for (const s of state.values()) {
      const want = !s.failed && (!!o.everyWindow || (inside(s.d, x, z, 0) && view.distance < s.d.near) || eyeNear(s, 0));
      const keep = !!o.everyWindow || (inside(s.d, x, z, s.d.near * 0.25) && view.distance < s.d.near * 1.25) || eyeNear(s, s.d.near * 0.25);
      if (want && !s.window && !s.loading) {
        const ctl = new AbortController();
        s.loading = ctl;
        loadWindow(s.d, o.datum, ctl.signal).then(
          (w) => {
            if (s.loading !== ctl) return;
            const land = (): void => {
              if (s.loading !== ctl) return;
              s.loading = null;
              s.window = w;
              assign();
            };
            // (still `loading` while its bands are sent: leaving the window aborts that too)
            if (DETAIL_WHOLE || o.everyWindow) land();
            else startSend(w, land);
          },
          (e: unknown) => {
            if (s.loading !== ctl) return;
            s.loading = null;
            s.failed = true;
            console.warn(`island detail ${s.d.name}: not loaded (${e instanceof Error ? e.message : String(e)})`);
          },
        );
      } else if (!keep && (s.window || s.loading)) {
        s.loading?.abort();
        s.loading = null;
        for (const x of sending) if (x.w.name === s.d.name) dropSend(x.w);
        if (s.window) {
          s.window = null;
          assign();
        }
      }
    }
  };

  const detail =
    nSlots === 0
      ? null
      : {
          weight: (p: N): N => {
            let keep: N = float(1);
            for (const s of slots) keep = keep.mul(float(1).sub(slotWeight(s, p)));
            return float(1).sub(keep);
          },
          normal: (p: N): N => normalAt(p, finest),
        };

  return {
    mesh,
    caster,
    wear,
    follow,
    update,
    tick,
    detail,
    height,
    info: () => ({ patches: n, levels: count, quad0, windows: hf.windows.map((w) => w.name), windowEdgeMs: Math.round(windowEdgeMs * 10) / 10, windowEdgeSliceMs: Math.round(windowEdgeSliceMs * 10) / 10 }),
    errorScale: (share: number) => {
      if (ERROR_PX === ERROR_TUNED * share) return;
      ERROR_PX = ERROR_TUNED * share;
      lastKey = '';
    },
    pending: () => {
      let k = sending.length;
      for (const s of state.values()) if (s.loading) k++;
      return k;
    },
    dispose: () => {
      for (const s of state.values()) s.loading?.abort();
      for (const t of texOf.values()) t.dispose();
      texOf.clear();
      for (const x of sending) { x.gpu.dispose(); x.band?.dispose(); }
      sending = [];
      for (const w of hf.windows.slice()) hf.removeWindow(w.name);
      baseTex.dispose();
      placeholder.dispose();
      borderTex.dispose();
    },
  };
}
