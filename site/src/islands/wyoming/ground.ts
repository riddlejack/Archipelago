// Wyoming island: the ground. One instanced patch of 32 x 32 quads drawn once per tile of a quadtree laid over
// the slab in display space (remap.ts); every vertex finds its real place by the inverse map, reads the height
// sheets there in the vertex stage, takes the camera's refraction lift and is put back through the cut.
//
// LEVEL OF DETAIL is by size on screen. A tile at level L has samples g = g0 * 2^L apart (g0: 10 m with the
// true cut, 2.5 m with the diorama, both on range-h's texel centres). It is drawn at level L when no part of
// it is nearer than the distance at which its children's samples (g / 2) would stand `tau` device pixels apart;
// inside that distance it is split. Within a level every vertex slides onto the next coarser lattice over the
// last fifth of the level's reach (continuous: no pop), and a split tile's far children are drawn already slid,
// so neighbours a level apart share every edge vertex (no crack). Two things are added to that:
//   flat ground stops early   a tile whose measured loss at its own spacing (sheets.ts, `stats`) would move
//                             nothing by more than `flat` pixels is drawn as it is, however near;
//   ground no finer than its data   a tile whose samples already stand 10 m apart on the real ground (20 m
//                             where the ground is slab-h's 30 m alone) is not split;
//   hidden ground is skipped  outside the view's frustum; and, for a camera standing low on the slab, behind
//                             nearer ground: the view's own horizon is marched bearing by bearing through a
//                             40 m grid of the ground's lowest and highest points (`sweep`), and a tile none of
//                             whose cells rises above it is not drawn.
// A flat tile beside split ones leaves T-junctions no wider than `flat` pixels; every tile hangs a short flange
// from its edges to close them where a neighbour is of another level. If a view asks for more than its budget
// of triangles, `tau` is raised until it fits.
//
// NORMALS are per pixel, from slope textures made at load from the heights (sheets.ts): the mesh carries none.
import {
  BufferAttribute,
  ClampToEdgeWrapping,
  DataTexture,
  DynamicDrawUsage,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  NoColorSpace,
  RGBAFormat,
  RGFormat,
  RepeatWrapping,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  type PerspectiveCamera,
  type Texture,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
import record from './data/record.json';
import type { Air } from './air';
import { nearEarth } from './earth';
import { rangeRock, SKY_ON_RANGE } from './rock';
import { DATA, NEAR, RANGE, REFRACTION, REFRACTION_FADE, sFor, stretch, toRealEN, type Cut, type Rect } from './remap';
import { BLEND, FINE, type Derived, type Grid, type Sheets, type Terrain } from './sheets';

// TSL's published types are narrower than its nodes (a number where a node is asked, a vec2 into a vec3):
// the graph is checked by running it on both backends, not by the compiler.
/* eslint-disable @typescript-eslint/no-explicit-any */
const { abs, attribute, clamp, dot, exp, float, fract, length, log, max, min, mix, normalize, pow, reflect, select, smoothstep, texture, uniform, vec2, vec3 } = TSL as any;

// TSL's types are looser than its nodes; the graph below is checked by running it on both backends.
/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** Quads along a patch's side. */
export const PATCH = 32;
/** Triangles in one patch: the sheet, and with the flange on its four edges. */
export const SHEET_TRIANGLES = PATCH * PATCH * 2;
export const PATCH_TRIANGLES = SHEET_TRIANGLES + PATCH * 4 * 2;
const MAX_TILES = 6144;

// ---------------------------------------------------------------------------------------------------------
// textures

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
function half(v: number): number {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 112;
  const m = x & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return sign;
    return sign | (((m | 0x800000) >> (1 - e)) + 0x1000) >> 13;
  }
  if (e >= 31) return sign | 0x7c00;
  return (sign | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
}

function dataTexture(data: Uint8Array | Uint16Array, w: number, h: number, format: number, type: number, mips: boolean, name: string): DataTexture {
  const t = new DataTexture(data as never, w, h, format as never, type as never);
  t.name = name;
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = mips ? 8 : 1;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** Heights as two half floats whose sum is the height: a multiple of 16 m, and the rest (within 8 m, to 8 mm). */
function heightTexture(d: Float32Array, w: number, h: number, name: string): DataTexture {
  const out = new Uint16Array(w * h * 2);
  const coarse = new Uint16Array(1024);
  for (let k = 0; k < 1024; k++) coarse[k] = half((k - 512) * 16);
  for (let k = 0; k < d.length; k++) {
    const c = Math.round(d[k] / 16);
    out[k * 2] = coarse[c + 512];
    out[k * 2 + 1] = half(d[k] - c * 16);
  }
  return dataTexture(out, w, h, RGFormat, HalfFloatType, false, name);
}

function slopeTexture(d: Float32Array, w: number, h: number, name: string): DataTexture {
  const out = new Uint16Array(d.length);
  for (let k = 0; k < d.length; k++) out[k] = half(d[k]);
  return dataTexture(out, w, h, RGFormat, HalfFloatType, true, name);
}

/** R the mapped ice, G the sun's cast shadow (255 lit), B openness to the sky, A how well the ground holds late snow (snow.ts; the range's sheet alone has R and A). */
function maskTexture(snow: Uint8Array | null, shadow: Uint8Array, open: Uint8Array, w: number, h: number, name: string, late: Uint8Array | null = null): DataTexture {
  const out = new Uint8Array(w * h * 4);
  for (let k = 0; k < w * h; k++) {
    out[k * 4] = snow ? snow[k] : 0;
    out[k * 4 + 1] = shadow[k];
    out[k * 4 + 2] = open[k];
    out[k * 4 + 3] = late ? late[k] : 255;
  }
  return dataTexture(out, w, h, RGBAFormat, UnsignedByteType, true, name);
}

/** WorldCover's classes as four covers: R trees (10), G bare and built (60, 50), B water (80, 90), A moss, lichen and ice (100, 70). The rest is the open flat. */
function coverTexture(cover: Uint8Array, g: Grid): DataTexture {
  const out = new Uint8Array(g.w * g.h * 4);
  const lut = new Uint8Array(256);
  lut[10] = 1;
  lut[60] = lut[50] = 2;
  lut[80] = lut[90] = 3;
  lut[100] = lut[70] = 4;
  for (let k = 0; k < cover.length; k++) {
    const c = lut[cover[k]];
    if (c) out[k * 4 + c - 1] = 255;
  }
  return dataTexture(out, g.w, g.h, RGBAFormat, UnsignedByteType, true, 'wyoming cover');
}

/**
 * The breakup: a 512 tile that repeats, made here. R and G are two unrelated fractal noises (five octaves,
 * 1/f), B and A the slopes of the first across x and y, so the same lookup gives a tone and a tilt. It is read
 * at several sizes; its mipmaps take each size away as its texels shrink under a pixel, so nothing shimmers.
 */
function noiseTexture(): DataTexture {
  const S = 512;
  const field = (seed: number): Float32Array => {
    const f = new Float32Array(S * S);
    let amp = 1;
    let total = 0;
    for (let cells = 8; cells <= 128; cells *= 2) {
      const lat = new Float32Array(cells * cells);
      let s = (seed * 2654435761 + cells * 97) >>> 0;
      for (let k = 0; k < lat.length; k++) {
        s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
        lat[k] = ((s ^ (s >>> 13)) >>> 8) / 16777216;
      }
      const step = S / cells;
      for (let y = 0; y < S; y++) {
        const fy = y / step;
        const y0 = Math.floor(fy);
        const ty = fy - y0;
        const sy = ty * ty * (3 - 2 * ty);
        const r0 = (y0 % cells) * cells;
        const r1 = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < S; x++) {
          const fx = x / step;
          const x0 = Math.floor(fx);
          const tx = fx - x0;
          const sx = tx * tx * (3 - 2 * tx);
          const c0 = x0 % cells;
          const c1 = (x0 + 1) % cells;
          const a = lat[r0 + c0] + (lat[r0 + c1] - lat[r0 + c0]) * sx;
          const b = lat[r1 + c0] + (lat[r1 + c1] - lat[r1 + c0]) * sx;
          f[y * S + x] += (a + (b - a) * sy) * amp;
        }
      }
      total += amp;
      amp *= 0.56;
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < f.length; k++) {
      f[k] /= total;
      if (f[k] < lo) lo = f[k];
      if (f[k] > hi) hi = f[k];
    }
    for (let k = 0; k < f.length; k++) f[k] = (f[k] - lo) / (hi - lo);
    return f;
  };
  const a = field(11);
  const b = field(47);
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dx = a[y * S + ((x + 1) % S)] - a[y * S + ((x + S - 1) % S)];
      const dy = a[((y + 1) % S) * S + x] - a[((y + S - 1) % S) * S + x];
      out[k * 4] = Math.round(a[k] * 255);
      out[k * 4 + 1] = Math.round(b[k] * 255);
      out[k * 4 + 2] = Math.round(Math.min(1, Math.max(0, 0.5 + dx * 6)) * 255);
      out[k * 4 + 3] = Math.round(Math.min(1, Math.max(0, 0.5 + dy * 6)) * 255);
    }
  }
  const t = dataTexture(out, S, S, RGBAFormat, UnsignedByteType, true, 'wyoming breakup');
  t.wrapS = t.wrapT = RepeatWrapping;
  // little anisotropy: at a grazing angle more of it draws the breakup out into streaks toward the camera
  t.anisotropy = 2;
  return t;
}

export interface GroundTextures {
  rangeH: DataTexture;
  slabH: DataTexture;
  nearH: DataTexture;
  nearSlope: DataTexture;
  nearMask: DataTexture;
  rangeSlope: DataTexture;
  slabSlope: DataTexture;
  rangeMask: DataTexture;
  slabMask: DataTexture;
  cover: DataTexture;
  noise: DataTexture;
  all: Texture[];
}

export function makeTextures(s: Sheets, d: Derived): GroundTextures {
  const { range, slab, near } = s;
  const t = {
    nearH: heightTexture(near.data, near.w, near.h, 'wyoming near-h'),
    nearSlope: slopeTexture(d.nearSlope, near.w, near.h, 'wyoming near slope'),
    nearMask: maskTexture(null, d.nearShadow, d.nearOpen, near.w, near.h, 'wyoming near mask'),
    rangeH: heightTexture(range.data, range.w, range.h, 'wyoming range-h'),
    slabH: heightTexture(slab.data, slab.w, slab.h, 'wyoming slab-h'),
    rangeSlope: slopeTexture(d.rangeSlope, range.w, range.h, 'wyoming range slope'),
    slabSlope: slopeTexture(d.slabSlope, slab.w, slab.h, 'wyoming slab slope'),
    rangeMask: maskTexture(d.rangeIce, d.rangeShadow, d.rangeOpen, range.w, range.h, 'wyoming range mask', d.rangeLate),
    slabMask: maskTexture(null, d.slabShadow, d.slabOpen, slab.w, slab.h, 'wyoming slab mask'),
    cover: coverTexture(s.cover, s.coverGrid),
    noise: noiseTexture(),
  };
  return { ...t, all: Object.values(t) };
}

// ---------------------------------------------------------------------------------------------------------
// uniforms and the nodes other meshes share

export interface GroundUniforms {
  saddle: N;
  R0: N;
  s: N;
  dio: N;
  /** The hill cut's two boxes, reach from the saddle (west, east, south, north): the slab's and the real ground's (remap.ts). */
  boxD: N;
  boxR: N;
  /** Where plants stand as geometry: east, north and a radius, metres (the hill cut's true circle; the true cut: everywhere). */
  zone: N;
  /** Device pixels per metre under which the sage module draws no shrub (sage/lod.ts): the ground's painted stand takes over there. */
  sageCut: N;
  rectMin: N;
  rectMax: N;
  origin: N;
  /** The camera in display space (east', north', up') and in real space. */
  camD: N;
  camReal: N;
  /** The height the level-of-detail distances are measured to. */
  yRef: N;
  /** Device pixels per radian over tau: a tile whose samples are g apart reaches g * lodK. */
  lodK: N;
  /** Toward the sun, real space (east, north, up). */
  sun: N;
  /** The engine's sun and fill as irradiance: colour times intensity (the fill's sky and ground colours). */
  sunE: N;
  skyE: N;
  groundE: N;
  /** The camera's forward in real space, and device pixels per radian: what the near earth measures a plant's size on screen by, as the sage does. */
  camFwd: N;
  pxPerRad: N;
  /** Where the trees stand as geometry (trees/, mounted by plants.ts): east, north of their middle and their reach, metres; a reach of 0: none. */
  treesAt: N;
  /** 1 when the sage stands on the ground as geometry; how closed its stand is; 0 turns the near earth off (earth.ts). */
  sageOn: N;
  stand: N;
  nearOn: N;
  /**
   * The open crest: a line (east, north to east, north) and a half-width in metres within which the land cover's
   * trees are taken off. DRAWN from his cover photograph, not mapped: WorldCover's 10 m cells call the narrow open
   * ridge he rode along forest. A half-width of 0 leaves the map as it is.
   */
  crestA: N;
  crestB: N;
  crestR: N;
}

export function makeUniforms(cut: Cut): GroundUniforms {
  return {
    saddle: uniform(new Vector3(...cut.saddle)),
    R0: uniform(cut.R0),
    s: uniform(cut.s),
    dio: uniform(cut.diorama ? 1 : 0),
    boxD: uniform(new Vector4(...(cut.box ? cut.box.display : [1, 1, 1, 1]))),
    boxR: uniform(new Vector4(...(cut.box ? cut.box.real : [2, 2, 2, 2]))),
    zone: uniform(new Vector3(cut.saddle[0], cut.saddle[1], cut.diorama ? cut.R0 : 1e9)),
    sageCut: uniform(40),
    rectMin: uniform(new Vector2(cut.rect.west, cut.rect.south)),
    rectMax: uniform(new Vector2(cut.rect.east, cut.rect.north)),
    origin: uniform(new Vector2(cut.e0, cut.n0)),
    camD: uniform(new Vector3()),
    camReal: uniform(new Vector3()),
    yRef: uniform(0),
    lodK: uniform(3000),
    sun: uniform(new Vector3(0, 0, 1)),
    sunE: uniform(new Vector3(3.6, 3.4, 3.1)),
    skyE: uniform(new Vector3(0.45, 0.56, 0.75)),
    groundE: uniform(new Vector3(0.06, 0.05, 0.04)),
    camFwd: uniform(new Vector3(0, 0, -1)),
    pxPerRad: uniform(3000),
    treesAt: uniform(new Vector3()),
    sageOn: uniform(0),
    stand: uniform(1),
    nearOn: uniform(1),
    crestA: uniform(new Vector2()),
    crestB: uniform(new Vector2(1, 0)),
    crestR: uniform(0),
  };
}

const uvOf = (en: N, r: Rect): N => vec2(en.x.sub(r.west).div(r.east - r.west), float(r.north).sub(en.y).div(r.north - r.south));
const smooth01 = (t: N): N => smoothstep(0, 1, t);
/** sheets.ts `rangeWeight`, as a node. */
const rangeWeightNode = (east: N): N => smooth01(float(RANGE.east).sub(east).div(BLEND)).mul(smooth01(east.sub(RANGE.west).div(BLEND)));
/** sheets.ts `nearWeight`, as a node. */
const nearWeightNode = (en: N): N =>
  smooth01(float(NEAR.east).sub(en.x).div(BLEND))
    .mul(smooth01(en.x.sub(NEAR.west).div(BLEND)))
    .mul(smooth01(float(NEAR.north).sub(en.y).div(BLEND)))
    .mul(smooth01(en.y.sub(NEAR.south).div(BLEND)));

export interface GroundNodes {
  /** Display (east', north') to real (east, north) and k = r' / r: vec3. */
  toReal: (displayEN: N) => N;
  /** up at a real (east, north), read from the sheets at their finest (any stage). */
  height: (realEN: N) => N;
  /** The camera's refraction lift for a real point (east, north, up), metres. */
  lift: (real: N) => N;
  /** World position to real (east, north, up): what the air and the shadow want. Undoes the cut, not the lift. */
  realOfWorld: (world: N) => N;
  /** The sun's cast shadow from the ground at a real (east, north): 1 in the sun. */
  shadow: (realEN: N) => N;
  /** How open a real (east, north) is to the sky, 0..1. */
  open: (realEN: N) => N;
}

/** remap.ts `sFor`, as a node: the squeeze's length on the bearing of `dv` (from the saddle; `r` its length). */
export function sOf(U: GroundUniforms, dv: N, r: N): N {
  const side = (b: N): N => r.div(max(max(max(dv.x.negate().div(b.x), dv.x.div(b.y)), max(dv.y.negate().div(b.z), dv.y.div(b.w))), 1e-9));
  const t1 = side(U.boxD).sub(U.R0);
  const q = max(side(U.boxR).sub(U.R0).div(t1), 1.0001);
  let l: N = log(q).add(2);
  for (let i = 0; i < 3; i++) l = log(q.mul(l).add(1));
  return t1.div(l);
}

export function makeNodes(t: GroundTextures, U: GroundUniforms, boxed = false): GroundNodes {
  const toReal = (d: N): N => {
    const dv = d.sub(U.saddle.xy);
    const rd = length(dv);
    const s = boxed ? sOf(U, dv, rd) : U.s;
    const far = U.R0.add(s.mul(exp(min(rd.sub(U.R0).div(s), 30)).sub(1)));
    // q = r / r': 1 inside R0 and with the true cut, more beyond
    const q = select(U.dio.greaterThan(0.5).and(rd.greaterThan(U.R0)), far.div(max(rd, 1)), float(1));
    return vec3(U.saddle.xy.add(dv.mul(q)), float(1).div(q));
  };
  const height = (en: N): N => {
    const a = texture(t.rangeH, uvOf(en, RANGE)).level(0);
    const b = texture(t.slabH, uvOf(en, DATA)).level(0);
    const c = texture(t.nearH, uvOf(en, NEAR)).level(0);
    return mix(mix(b.r.add(b.g), a.r.add(a.g), rangeWeightNode(en.x)), c.r.add(c.g), nearWeightNode(en));
  };
  const lift = (p: N): N => {
    const dv = p.xy.sub(U.camReal.xy);
    const fade = float(1).sub(smoothstep(REFRACTION_FADE, REFRACTION_FADE * 2, abs(U.camReal.z.sub(p.z))));
    return dot(dv, dv).mul(REFRACTION.k / (2 * REFRACTION.R)).mul(fade);
  };
  const realOfWorld = (w: N): N => {
    const d = vec2(w.z.add(U.origin.x), w.x.add(U.origin.y));
    const r = toReal(d);
    return vec3(r.xy, U.saddle.z.add(w.y.sub(U.saddle.z).div(r.z)));
  };
  const masks = (en: N): N => mix(mix(texture(t.slabMask, uvOf(en, DATA)), texture(t.rangeMask, uvOf(en, RANGE)), rangeWeightNode(en.x)), texture(t.nearMask, uvOf(en, NEAR)), nearWeightNode(en));
  return { toReal, height, lift, realOfWorld, shadow: (en) => masks(en).g, open: (en) => masks(en).b };
}

// ---------------------------------------------------------------------------------------------------------
// the patch

function patchGeometry(flange: boolean): InstancedBufferGeometry {
  const P = PATCH;
  const row = P + 1;
  const sheet = row * row;
  const verts = sheet + (flange ? 4 * row : 0);
  const pos = new Float32Array(verts * 3);
  const nor = new Float32Array(verts * 3);
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      const o = (j * row + i) * 3;
      pos[o] = i;
      pos[o + 1] = j;
    }
  }
  // the flange: a second copy of each edge vertex, marked 1 in z; south, north, west, east
  const edge = (e: number, k: number): [number, number] => (e === 0 ? [k, 0] : e === 1 ? [k, P] : e === 2 ? [0, k] : [P, k]);
  for (let e = 0; flange && e < 4; e++) {
    for (let k = 0; k < row; k++) {
      const o = (sheet + e * row + k) * 3;
      const [i, j] = edge(e, k);
      pos[o] = i;
      pos[o + 1] = j;
      pos[o + 2] = 1;
    }
  }
  for (let k = 0; k < nor.length; k += 3) nor[k + 1] = 1;
  const idx = new Uint32Array((flange ? PATCH_TRIANGLES : SHEET_TRIANGLES) * 3);
  let o = 0;
  // x of a vertex is east', y is north'; world +y is (east step) x (north step), so this winding faces up
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx[o++] = a; idx[o++] = b; idx[o++] = d;
      idx[o++] = a; idx[o++] = d; idx[o++] = c;
    }
  }
  for (let e = 0; flange && e < 4; e++) {
    // faces outward as walked on the south and east edges; the other two are walked the other way
    const flip = e === 1 || e === 2;
    for (let k = 0; k < P; k++) {
      const [i0, j0] = edge(e, k);
      const [i1, j1] = edge(e, k + 1);
      const t0 = j0 * row + i0;
      const t1 = j1 * row + i1;
      const b0 = sheet + e * row + k;
      const b1 = b0 + 1;
      if (flip) {
        idx[o++] = t0; idx[o++] = t1; idx[o++] = b0;
        idx[o++] = t1; idx[o++] = b1; idx[o++] = b0;
      } else {
        idx[o++] = t0; idx[o++] = b0; idx[o++] = t1;
        idx[o++] = t1; idx[o++] = b0; idx[o++] = b1;
      }
    }
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setIndex(new BufferAttribute(idx, 1));
  const tile = new InstancedBufferAttribute(new Float32Array(MAX_TILES * 4), 4);
  tile.setUsage(DynamicDrawUsage);
  g.setAttribute('tile', tile);
  g.instanceCount = 0;
  return g;
}

// ---------------------------------------------------------------------------------------------------------
// the material

/**
 * Colours, linear albedo, from his photographs. Each line names the patch it was read from: the photograph's id
 * under /photos/, the box's centre and half-size in pixels of its largest rendition, and the mean sRGB there.
 * A patch's sRGB was taken back through the island's tone curve to scene light and divided by the light a level
 * sunlit surface gets here (about 1.06 of its albedo), then set by eye where the photograph's own grade is
 * warm (riders). The rock is the exception: it was set so that the five range patches of views.ts (PATCHES), seen
 * through 18 to 20 km of the air under the gate photograph's sun, come nearest his (checks/fit_air.py).
 */
export const PALETTE = {
  rock: [0.285, 0.28, 0.275], // gate photograph (wyoming-20250808-002): PATCHES, by fit
  cliff: [0.17, 0.17, 0.175], // the same rock where a wall is too steep to hold light: no patch of its own
  talus: [0.345, 0.335, 0.32], // paler than the rock by what the aprons under Moran are in the riders frame; by eye
  snow: [0.88, 0.89, 0.9], // riders (wyoming-20250809-003): the Skillet Glacier, 1996,362 +-5: 217, 217, 216
  ice: [0.6, 0.66, 0.7], // the grey of old ice; by eye
  gold: [0.4, 0.315, 0.2], // cover (wyoming-20250811-026): the crest's dry grass in the sun, about sRGB 198, 176, 145
  floor: [0.13, 0.105, 0.075], // a stand's floor between its trunks, needle litter: by eye
  forest: [0.024, 0.04, 0.024], // family (wyoming-20250808-004): pines, 183,611 +-14: 34, 42, 35; and 1907,575 +-14: 29, 40, 29
  forestLit: [0.034, 0.058, 0.03],
  brush: [0.036, 0.048, 0.03], // the range's open slopes under the tree line, between the forest and the willows; by eye against the riders frame
  meadow: [0.07, 0.085, 0.04], // riders: the willows of the middle ground, 2000,760 +-30: 66, 70, 40
  sage: [0.165, 0.165, 0.12], // riders: a sunlit bush, 860,1640 +-30: 140, 129, 110 (a warm grade); family: 1834,978 +-22: 100, 99, 90 (backlit)
  grass: [0.225, 0.2, 0.12], // riders: dry grass, 1120,1240 +-24: 170, 144, 109; drawn nearer the sage than it is, the flat kept quiet until the sage stands on it
  bare: [0.3, 0.28, 0.25], // family: the trail's earth, 403,1222 +-22: 192, 182, 171; river gravel is drawn darker than that
  alpine: [0.19, 0.19, 0.14], // turf and lichen above the trees: no patch (none of his frames is near enough); by eye
  water: [0.012, 0.035, 0.06], // deep water seen from above: no patch; by eye
} as const;

export interface MaterialOptions {
  /** For the checks: 'marks' (terrain grey; about each named peak four quadrant colours), 'albedo', 'normal', 'masks', 'light' (no air). */
  debug?: string | null;
  /** The cut is the diorama: vertices keep the skyline the saddle sees (see the vertex stage). */
  diorama: boolean;
}

function groundMaterial(t: GroundTextures, U: GroundUniforms, nodes: GroundNodes, air: Air, o: MaterialOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming ground';

  // ---- vertex: lattice, slide, clamp, inverse map, height, lift, cut
  const grid = attribute('position', 'vec3');
  const tile = attribute('tile', 'vec4');
  const g = tile.z.div(PATCH);
  const lat0 = tile.xy.add(grid.xy.mul(g));
  const dCam = length(vec3(lat0.sub(U.camD.xy), U.camD.z.sub(U.yRef)));
  const slide = clamp(dCam.div(g.mul(U.lodK)).sub(0.8).mul(5), 0, 1);
  const odd = fract(grid.xy.mul(0.5)).mul(2);
  const flange = grid.z;
  const hang = g.mul(0.6).add(2).mul(flange);
  const inset = hang.mul(0.4);
  const lat = clamp(lat0.sub(odd.mul(g).mul(slide)), U.rectMin.add(inset), U.rectMax.sub(inset));
  const real = nodes.toReal(lat);
  const up = nodes.height(real.xy);
  const lifted = up.add(nodes.lift(vec3(real.xy, up)));
  let upOut: N = U.saddle.z.add(lifted.sub(U.saddle.z).mul(real.z));
  if (o.diorama) {
    // Where the cut has squeezed the ground, neighbouring vertices along the line of sight from the saddle stand
    // many real metres apart (2.5 m of lattice is 23 m of the Grand's east face) and a crest falls between them.
    // The vertex takes the highest elevation angle, as the saddle sees it, of nine places along its own stretch
    // of that line: from the saddle the skyline keeps its height; from anywhere else a ridge is a metre fatter.
    const dv = real.xy.sub(U.saddle.xy);
    const r = length(dv);
    const dir = dv.div(max(r, 1));
    const span = g.mul(slide.add(1)).mul(float(1).add(max(r.sub(U.R0), 0).div(sOf(U, dv, r))));
    let tan: N = lifted.sub(U.saddle.z).div(max(r, 1));
    // (nine places, edge to edge of its stretch: on the hill cut's rim a lattice step is 80 m of the range's face, and the sheets' posts are 10 m apart)
    for (const f of [-0.5, -0.375, -0.25, -0.125, 0.125, 0.25, 0.375, 0.5]) {
      const rr = r.add(span.mul(f));
      const at = U.saddle.xy.add(dir.mul(rr));
      const h = nodes.height(at);
      tan = max(tan, h.add(nodes.lift(vec3(at, h))).sub(U.saddle.z).div(max(rr, 1)));
    }
    upOut = select(r.greaterThan(U.R0), U.saddle.z.add(tan.mul(length(lat.sub(U.saddle.xy)))), upOut);
  }
  const upD = upOut.sub(hang);
  m.positionNode = vec3(lat.y.sub(U.origin.y), upD, lat.x.sub(U.origin.x));
  const P = vec3(real.xy, up).toVarying('wyReal');

  m.colorNode = surfaceColour(t, U, air, o.debug, P);
  return m;
}

/**
 * The ground's fragment stage by itself: what the sheets say at a real point `P` (east, north, up: a varying), lit
 * by the engine's sun and fill and seen through the air from U.camReal. For any mesh that carries real positions:
 * the tiles above, and the flat cut's backdrop (flat.ts), whose camera in real space is held at the gate's eye.
 */
export function surfaceColour(t: GroundTextures, U: GroundUniforms, air: Air, debug: string | null | undefined, P: N): N {
  // ---- fragment: what the sheets say here
  const wR = rangeWeightNode(P.x);
  const uvR = uvOf(P, RANGE);
  const uvS = uvOf(P, DATA);
  const wN = nearWeightNode(P);
  const uvN = uvOf(P, NEAR);
  const slope0 = mix(mix(texture(t.slabSlope, uvS).rg, texture(t.rangeSlope, uvR).rg, wR), texture(t.nearSlope, uvN).rg, wN);
  const maskR = texture(t.rangeMask, uvR);
  const mask = mix(mix(texture(t.slabMask, uvS), maskR, wR), texture(t.nearMask, uvN), wN);
  const cover = texture(t.cover, uvS).bias(1);

  // the breakup at four sizes: about 2 to 80 cm, 0.4 to 12 m, 3 to 100 m, 25 to 800 m; and down the fall line on
  // steep rock. Each is a lookup in the same tile; its mipmaps take a size away as it shrinks under a pixel.
  // (each size is laid at its own angle, and all but the finest are read twice at unlike sizes and angles, so the
  // tile's repeat does not show: from straight above a single lookup draws its 47 m lattice on the flat)
  const turn = (deg: number): N => {
    const c = Math.cos((deg * Math.PI) / 180);
    const sn = Math.sin((deg * Math.PI) / 180);
    return vec2(P.x.mul(c).sub(P.y.mul(sn)), P.x.mul(sn).add(P.y.mul(c)));
  };
  const twice = (a: N, b: N): N => mix(a, b, 0.5).sub(0.5).mul(1.35).add(0.5);
  const n0 = texture(t.noise, turn(11).div(3.1).add(vec2(0.53, 0.29)));
  const n1 = twice(texture(t.noise, turn(31).div(47)), texture(t.noise, turn(-58).div(61.3).add(vec2(0.27, 0.61))));
  const n2 = twice(texture(t.noise, turn(67).div(431).add(vec2(0.37, 0.11))), texture(t.noise, turn(-23).div(577).add(vec2(0.81, 0.43))));
  const n3a = texture(t.noise, turn(19).div(3307).add(vec2(0.71, 0.53)));
  const n3b = texture(t.noise, turn(83).div(7919).add(vec2(0.13, 0.67)));
  const n3 = mix(n3a, n3b, 0.5);
  const along = P.x.mul(0.6).add(P.y.mul(0.8));
  const nV = texture(t.noise, vec2(along.div(61), P.z.div(190)));
  const nV2 = texture(t.noise, vec2(along.div(17), P.z.div(71)).add(vec2(0.19, 0.83)));

  const tanSlope = length(slope0);
  const steep = smoothstep(0.78, 1.12, tanSlope.add(n2.r.sub(0.5).mul(0.3))); // about 38 to 48 degrees
  const wall = smoothstep(1.3, 2.1, tanSlope.add(n2.g.sub(0.5).mul(0.4))); // 52 to 65 degrees
  // on the range the tree line breaks into the gullies: avalanche chutes are open far below it, spurs wooded a little above
  const hollow = float(1).sub(mask.b);
  const chute = smoothstep(0.2, 0.5, hollow.add(n2.g.sub(0.5).mul(0.12))).mul(wR);
  const spur = smoothstep(0.9, 1, mask.b).mul(wR);
  const high = smoothstep(820, 1040, P.z.add(n3.r.sub(0.5).mul(260)).add(n2.r.sub(0.5).mul(90)).add(chute.mul(380)).sub(spur.mul(150))); // the tree line, about 3,000 m
  const mountain = smoothstep(60, 220, P.z.add(n3.g.sub(0.5).mul(120)));

  // covers, their edges set by the breakup so that a 10 m map does not draw 10 m stairs
  const edge = n1.r.sub(0.5).mul(0.34).add(n2.g.sub(0.5).mul(0.3));
  const water = smoothstep(0.47, 0.53, cover.b.add(n2.r.sub(0.5).mul(0.08)));
  // the open crest (see GroundUniforms.crestA): no trees within its half-width, its edge set by the breakup
  const cba = U.crestB.sub(U.crestA);
  const cpa = P.xy.sub(U.crestA);
  const cd = length(cpa.sub(cba.mul(clamp(dot(cpa, cba).div(max(dot(cba, cba), 1)), 0, 1)))).add(n1.r.sub(0.5).mul(16));
  const wooded = float(1).sub(float(1).sub(smoothstep(U.crestR.mul(0.6), U.crestR.mul(1.2).add(0.01), cd)).mul(smoothstep(0.5, 1, U.crestR)));
  // (on the range the 10 m cover's single cells are not drawn: a stand is read from its 80 m mean)
  const coverWide = texture(t.cover, uvS).bias(3).r;
  const trees = smoothstep(0.4, 0.56, mix(cover.r, coverWide, wR).add(edge)).mul(float(1).sub(steep)).mul(float(1).sub(high)).mul(wooded).mul(float(1).sub(chute.mul(0.8)));
  const bare = smoothstep(0.42, 0.6, cover.g.add(edge));
  const lichen = smoothstep(0.4, 0.6, cover.a.add(edge));

  // snow (snow.ts): the mapped glaciers, and late snow where the ground's own shape holds it. Both are 10 m
  // fields whose line is crossed sharply; the breakup at 0.4 to 12 m and 3 to 100 m moves the line, so an edge is
  // ragged at the size of a boulder and a streak a few metres wide survives; walls shed the late snow
  const glacier = smoothstep(0.5, 0.62, maskR.r.mul(wR).add(n1.r.sub(0.5).mul(0.12)).add(n2.g.sub(0.5).mul(0.1)));
  const lateSnow = smoothstep(0.46, 0.54, maskR.a.mul(wR).add(n1.g.sub(0.5).mul(0.2)).add(n2.r.sub(0.5).mul(0.14))).mul(float(1).sub(wall));
  const snow = max(glacier, lateSnow);

  // rock: by slope and height; walls darker and streaked down the fall line, aprons of talus paler
  const streak = nV.r.mul(0.6).add(nV2.g.mul(0.4));
  const c3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);
  const mottle = float(0.62).add(n2.g.mul(0.76)).mul(float(0.86).add(n1.r.mul(0.28))).mul(float(0.92).add(n3.r.mul(0.16)));
  const gullies = mix(float(1), float(0.55), steep.mul(smoothstep(0.48, 0.7, streak)));
  const face = mix(c3(PALETTE.rock), c3(PALETTE.cliff), wall.mul(0.55));
  const apron = smoothstep(0.5, 0.74, tanSlope).mul(float(1).sub(steep)).mul(max(high, bare));
  // the range's own rock (rock.ts) inside the range's block; east of it the rock above, as it was
  const R = rangeRock({ P, slope: slope0, steep, wall, apron, noise: t.noise, n1, n2, n3 });
  const rock = mix(mix(face, c3(PALETTE.talus), apron.mul(0.8)).mul(mottle).mul(gullies), R.albedo, wR);
  const rocky = max(steep, high.mul(smoothstep(0.42, 0.7, tanSlope.add(n2.r.sub(0.5).mul(0.3))))).mul(mountain);

  // the open ground: the sage and grass flat in the valley, greener on the range's lower slopes, turf above
  const sageMix = smoothstep(0.44, 0.86, n1.g.mul(0.35).add(n2.g.mul(0.2)).add(n3.r.mul(0.45)).add(n0.r.sub(0.5).mul(0.25)));
  const flat0 = mix(c3(PALETTE.sage), c3(PALETTE.grass), sageMix).mul(float(0.8).add(n3.g.mul(0.28)).add(n0.g.sub(0.5).mul(0.3)));
  // the hills east of the river (ground well above the flat, or sloping off it) are grass country: dry gold grass,
  // the sage scattered on it as grey-green flecks (plants.ts hillOpen is the same rule for the plants)
  const hill = smoothstep(55, 110, P.z.add(tanSlope.mul(200)).add(n2.r.sub(0.5).mul(24))).mul(smoothstep(-4500, -3000, P.x));
  const fleck = smoothstep(0.5, 0.64, n0.g.mul(0.55).add(n1.r.mul(0.45)));
  const sward = c3(PALETTE.gold).mul(float(0.74).add(n1.g.mul(0.22)).add(n0.r.sub(0.5).mul(0.26)).add(n3.g.sub(0.5).mul(0.16)));
  const flat = mix(flat0, mix(sward, c3(PALETTE.sage).mul(float(0.7).add(n0.b.mul(0.4))), fleck.mul(0.62)), hill);
  // (the range's open slopes under the tree line are brush and avalanche track, darker than the valley's willows)
  const meadow = mix(c3(PALETTE.meadow), c3(PALETTE.brush), wR).mul(float(0.8).add(n2.r.mul(0.5)));
  const turf = mix(c3(PALETTE.alpine), c3(PALETTE.talus).mul(0.72), smoothstep(0.35, 0.75, n1.r.mul(0.7).add(n2.g.mul(0.3)))).mul(float(0.85).add(n2.r.mul(0.3)));
  // the greener slopes are the range's: east of the valley a hill of this height is sage and dry grass (his rays and cover frames)
  const meadowW = mountain.mul(float(1).sub(high)).mul(float(1).sub(smoothstep(-10000, -7000, P.x)));
  const open = mix(mix(flat, meadow, meadowW), turf, max(high, lichen));
  // on the range the forest is stippled at the size of a crown: lit tops, dark between
  const crown = smoothstep(0.3, 0.7, n1.g);
  const crownPaint = mix(c3(PALETTE.forest), c3(PALETTE.forestLit), n1.g).mul(mix(float(0.75).add(n2.r.mul(0.5)), float(0.45).add(crown.mul(0.9)).mul(float(0.7).add(n2.r.mul(0.6))), max(wR, 0.6)));
  // where the trees stand as geometry (within their reach, and larger than their 1.6 px per metre cut) the paint is
  // the stand's floor, not its crowns; it comes in over the first half of the size at which a tree stands whole
  const stoodPx = U.pxPerRad.div(max(dot(P.sub(U.camReal), U.camFwd), 0.5));
  // (and only where the stand is closed: plants.ts thins it from 120 m out, and there the crowns stay painted)
  // (and, with the hill cut, only inside its true circle: no tree stands on squeezed ground)
  const stood = smoothstep(1.6, 2.5, stoodPx).mul(smoothstep(0, 1, U.treesAt.z)).mul(float(1).sub(smoothstep(120, 450, length(P.xy.sub(U.treesAt.xy))))).mul(float(1).sub(wR)).mul(float(1).sub(smoothstep(U.zone.z.sub(14), U.zone.z.sub(2), length(P.xy.sub(U.zone.xy)))));
  const forest = mix(crownPaint, c3(PALETTE.floor).mul(float(0.66).add(n1.r.mul(0.4)).add(n0.g.sub(0.5).mul(0.36)).add(n2.g.mul(0.14))), stood);
  const earth = c3(PALETTE.bare).mul(float(0.72).add(n1.r.mul(0.36)).add(n0.r.mul(0.2)));
  // late snow is white; the mapped ice is grey where its firn has gone
  const snowTone = mix(c3(PALETTE.snow), c3(PALETTE.ice), glacier.mul(smoothstep(0.6, 0.85, n2.g.add(n1.r.sub(0.5).mul(0.3)))).mul(0.4)).mul(float(0.95).add(n2.r.mul(0.08)));

  let albedo: N = mix(open, earth, bare.mul(float(1).sub(mountain.mul(0.6))));
  // near the camera the open ground is earth.ts's: the earth itself, and the sage as paint beyond the plants
  const openGround = float(1).sub(max(high, lichen)).mul(float(1).sub(meadowW)).mul(float(1).sub(water));
  const grow = openGround
    .mul(float(1).sub(smoothstep(0.445, 0.6, tanSlope)))
    .mul(float(1).sub(smoothstep(0.06, 0.5, coverWide).mul(wooded)))
    .mul(float(1).sub(bare.mul(0.8)));
  const near = nearEarth(P, t.noise, U, grow, hill);
  const nearW = near.weight.mul(openGround).mul(float(1).sub(trees)).mul(float(1).sub(rocky)).mul(float(1).sub(snow));
  albedo = mix(albedo, near.albedo, nearW);
  albedo = mix(albedo, forest, trees);
  albedo = mix(albedo, rock, rocky);
  albedo = mix(albedo, snowTone, snow);

  // ---- the normal, real space: the sheets' slope, tilted by the breakup (more on rock, less under snow and trees)
  const rough = mix(float(0.3), float(1.7), rocky).mul(float(1).sub(snow.mul(0.6)));
  const tiltEast = n0.ba.sub(0.5).mul(0.45).add(n1.ba.sub(0.5).mul(rough)).add(n2.ba.sub(0.5).mul(rough.mul(0.85))).add(nV.ba.sub(0.5).mul(wall).mul(0.9));
  // the range: its ribs and fractures on rock, crowns on the forest
  const rockW = rocky.mul(float(1).sub(snow)).mul(wR);
  const tiltRange = n1.ba.sub(0.5).mul(rough.mul(0.6).add(trees.mul(1.3))).add(n2.ba.sub(0.5).mul(rough.mul(0.85))).add(R.tilt.mul(rockW));
  const tilt = mix(tiltEast, tiltRange, wR);
  // a lake lies on the level surface, which is not a plane in this frame (record: frame.level_surface)
  const level = vec2(P.x.div(-record.frame.level_surface.r_east_m), P.y.div(-record.frame.level_surface.r_north_m));
  const slope = mix(slope0.add(mix(tilt, near.slope.add(n0.ba.sub(0.5).mul(0.3)), nearW)), level, water);
  const nGround = normalize(vec3(slope.x.negate(), slope.y.negate(), 1));
  // a forest's crowns stand up whatever the slope under them
  const nReal = normalize(mix(nGround, vec3(0, 0, 1), trees.mul(0.35)));

  // ---- light: the engine's sun and fill (their colours and the sun's direction come in as uniforms every
  // frame), the cast shadow baked for this sun, the openness on the fill; Lambert, in three's own units
  const lit = mask.g;
  const canopy = mix(float(1), float(0.7).add(n1.r.mul(0.3)), trees);
  const openSky = mask.b.mul(canopy);
  const nl = max(dot(nReal, U.sun), 0);
  // the fill is the engine's hemisphere, leaned a little away from the sun: a face in shade is lit by the sky
  // it looks at, and that sky is the half the sun is not in
  const lean = normalize(vec3(U.sun.xy.mul(-0.45), 1));
  const hemi = mix(U.groundE, U.skyE, dot(nReal, lean).mul(0.5).add(0.5));
  // the sheets cannot hold a gully's own walls: where the ground is shut in, half of that is taken off the sun too
  // (on the range more of it: a couloir's walls stand over it; and the rock's own gullies and fractures, rock.ts)
  const cavity = mix(float(1), smoothstep(0.2, 0.85, mask.b), mix(float(0.5), float(0.6), wR));
  const sunSeen = mix(float(1), R.sun, rockW);
  const skySeen = mix(float(1), R.sky, rockW).mul(mix(float(1), float(SKY_ON_RANGE), wR.mul(mountain)));
  // the hour's cloud (air.deck: clear sky is 0, 0, 0, 1): the sun's share through it, and the overcast's light from above
  const deck = air.deck(P);
  const irradiance = U.sunE.mul(nl.mul(lit).mul(cavity).mul(sunSeen).mul(deck.a)).add(hemi.mul(air.fill).add(deck.rgb.mul(nReal.z.mul(0.5).add(0.5))).mul(openSky).mul(skySeen));
  const land = albedo.mul(irradiance).mul(1 / Math.PI);
  // still water: a little of its own colour, the sky by Fresnel, the sun's glint
  const V = normalize(U.camReal.sub(P));
  const fres = float(0.02).add(pow(float(1).sub(max(dot(nReal, V), 0)), 5).mul(0.98));
  const mirror = air.sky(reflect(V.negate(), nReal));
  const glint = pow(max(dot(nReal, normalize(V.add(U.sun))), 0), 900).mul(6).mul(lit);
  const lake = c3(PALETTE.water).mul(irradiance).mul(1 / Math.PI).mul(float(1).sub(fres)).add(mirror.mul(fres)).add(U.sunE.mul(glint));
  const surface = mix(land, lake, water);

  if (debug === 'marks') {
    let c: N = vec3(0.09, 0.09, 0.09);
    for (const p of record.peaks.list) {
      const d = P.xy.sub(vec2(p.east_m, p.north_m));
      const inBox = max(abs(d.x), abs(d.y)).lessThan(45);
      const q = select(d.x.greaterThanEqual(0), select(d.y.greaterThanEqual(0), vec3(0.7, 0.7, 0.7), vec3(0.7, 0, 0)), select(d.y.greaterThanEqual(0), vec3(0, 0.7, 0), vec3(0, 0, 0.7)));
      c = select(inBox, q, c);
    }
    return c;
  }
  if (debug === 'albedo') return mix(albedo, c3(PALETTE.water), water);
  if (debug === 'normal') return nReal.mul(0.5).add(0.5).mul(0.6);
  if (debug === 'masks') return vec3(lit.mul(0.6), mask.b.mul(0.6), snow.mul(0.6));
  if (debug === 'light') return surface;
  return air.apply(surface, P);
}

// ---------------------------------------------------------------------------------------------------------
// the tiles

export interface LodOptions {
  /** Device pixels between a level's samples at the near end of its reach. */
  tau: number;
  /** A tile stops splitting when its loss would move nothing by more than this, device pixels. */
  flat: number;
  /** Triangles a view may ask for: from a camera standing low on the slab (the range must hold its 10 m), and from any other (the orbit: its triangles are then 2 to 4 px, which the per-pixel normals hide). */
  budget: number;
  budgetFar: number;
  /** Skip ground hidden behind nearer ground. */
  horizon: boolean;
}

export interface LodStats {
  tiles: number;
  triangles: number;
  /** tau as used (raised when the budget asked). */
  tau: number;
  byLevel: number[];
  culledFrustum: number;
  culledHorizon: number;
  visited: number;
  /** Milliseconds choosing the tiles, of which the horizon's sweep. */
  ms: number;
  sweepMs: number;
}

interface Bounds {
  minY: number;
  maxY: number;
  /** The tile's loss at its own spacing, in display metres. */
  loss: number;
  /** Its samples are already as close on the real ground as the data's. */
  fine: boolean;
}

/** The sweep's rays stand this far apart, radians (0.05 degrees: 26 m at 30 km), and step this far, real metres. */
const SWEEP_RAY = (0.05 * Math.PI) / 180;
const SWEEP_STEP = 28;

export class Ground {
  /** The two draws: tiles that hang a flange (a neighbour of another level, or the slab's edge) and tiles that need none. */
  readonly object: Group;
  readonly uniforms: GroundUniforms;
  readonly nodes: GroundNodes;
  readonly textures: GroundTextures;
  readonly lod: LodOptions;
  stats: LodStats = { tiles: 0, triangles: 0, tau: 0, byLevel: [], culledFrustum: 0, culledHorizon: 0, visited: 0, ms: 0, sweepMs: 0 };

  private cut: Cut;
  private terrain: Terrain;
  private g0: number;
  private levels: number;
  private rootE: number;
  private rootN: number;
  private rootsE: number;
  private rootsN: number;
  private bounds = new Map<number, Bounds>();
  private draws: { geometry: InstancedBufferGeometry; tile: InstancedBufferAttribute; triangles: number }[] = [];
  private levelAt: Int8Array;
  private tauScale = 1;
  private planes = new Float64Array(24);
  private vp = new Matrix4();
  private inv = new Matrix4();
  private sel: Float64Array = new Float64Array(MAX_TILES * 8);
  private lastKey = '';
  /** Per level, which tiles the last sweep saw; null while the camera is not one the sweep is for. */
  private seen: Uint8Array[] = [];
  private swept = false;
  private sweepMs = 0;
  private topY: number | null = null;

  constructor(terrain: Terrain, derived: Derived, cut: Cut, U: GroundUniforms, air: Air, lod: LodOptions, mat: MaterialOptions) {
    this.terrain = terrain;
    this.cut = cut;
    this.lod = lod;
    this.textures = makeTextures(terrain.sheets, derived);
    this.uniforms = U;
    this.nodes = makeNodes(this.textures, this.uniforms, !!cut.box);
    const material = groundMaterial(this.textures, this.uniforms, this.nodes, air, mat);
    this.object = new Group();
    this.object.name = 'wyoming ground';
    for (const flange of [true, false]) {
      const geometry = patchGeometry(flange);
      const mesh = new Mesh(geometry, material);
      mesh.name = flange ? 'wyoming ground (flanged tiles)' : 'wyoming ground (tiles)';
      mesh.frustumCulled = false;
      // the ground's own shadow is baked for the sun (sheets.ts, castShadow) and nothing else stands on it yet,
      // so it neither draws into the engine's shadow map nor reads it
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      this.object.add(mesh);
      this.draws.push({ geometry, tile: geometry.getAttribute('tile') as InstancedBufferAttribute, triangles: flange ? PATCH_TRIANGLES : SHEET_TRIANGLES });
    }

    // the lattice stands on range-h's texel centres (5 m off the ten-metre lines) in both cuts
    // (the hill cut's finest lattice is 16 cm: its far rim holds the range 470 m from the saddle, where a device pixel of the gate photograph's lens is 17 cm)
    this.g0 = cut.diorama ? 0.15625 : 10;
    const leaf = this.g0 * PATCH;
    const span = Math.max(cut.rect.east - cut.rect.west, cut.rect.north - cut.rect.south);
    this.levels = Math.max(1, Math.ceil(Math.log2(span / leaf)));
    const root = leaf * 2 ** this.levels;
    this.rootE = 5 + root * Math.floor((cut.rect.west - 5) / root);
    this.rootN = 5 + root * Math.floor((cut.rect.south - 5) / root);
    this.rootsE = Math.ceil((cut.rect.east - this.rootE) / root);
    this.rootsN = Math.ceil((cut.rect.north - this.rootN) / root);
    for (let L = 0; L <= this.levels; L++) this.seen.push(new Uint8Array((this.rootsE << (this.levels - L)) * (this.rootsN << (this.levels - L))));
    this.levelAt = new Int8Array(this.seen[0].length);
  }

  /** The ground's height in display space at a display (east', north'), without the camera's lift. */
  displayHeight(ed: number, nd: number): number {
    const r = toRealEN(this.cut, ed, nd) as number[];
    return this.cut.saddle[2] + (this.terrain.heightAt(r[0], r[1]) - this.cut.saddle[2]) * r[2];
  }

  private boundsOf(level: number, ix: number, iz: number, e0: number, n0: number, size: number): Bounds {
    const key = (level * 4096 + ix) * 4096 + iz;
    let b = this.bounds.get(key);
    if (b) return b;
    const c = this.cut;
    const r = c.rect;
    const w = Math.max(r.west, e0);
    const e = Math.min(r.east, e0 + size);
    const s = Math.max(r.south, n0);
    const n = Math.min(r.north, n0 + size);
    // a display rectangle's real bounds are its corners' (the map is radial and monotonic)
    let rw = Infinity;
    let re = -Infinity;
    let rs = Infinity;
    let rn = -Infinity;
    let kMin = Infinity;
    let kMax = 0;
    const p = [0, 0, 0];
    for (let q = 0; q < 4; q++) {
      toRealEN(c, q & 1 ? e : w, q & 2 ? n : s, p);
      if (p[0] < rw) rw = p[0];
      if (p[0] > re) re = p[0];
      if (p[1] < rs) rs = p[1];
      if (p[1] > rn) rn = p[1];
      if (p[2] < kMin) kMin = p[2];
      if (p[2] > kMax) kMax = p[2];
    }
    // the nearest point to the saddle has the largest k; and with s following the bearing a side's middle may reach
    // farther than its corners, so the sides' middles and the tile's own are asked too
    if (c.diorama) {
      const ne = Math.min(e, Math.max(w, c.saddle[0]));
      const nn = Math.min(n, Math.max(s, c.saddle[1]));
      toRealEN(c, ne, nn, p);
      kMax = Math.max(kMax, p[2]);
      const me = (w + e) / 2;
      const mn = (s + n) / 2;
      for (const [qe, qn] of [[me, mn], [w, mn], [e, mn], [me, s], [me, n]]) {
        toRealEN(c, qe, qn, p);
        if (p[0] < rw) rw = p[0];
        if (p[0] > re) re = p[0];
        if (p[1] < rs) rs = p[1];
        if (p[1] > rn) rn = p[1];
        if (p[2] < kMin) kMin = p[2];
        if (p[2] > kMax) kMax = p[2];
      }
    }
    // samples g apart in display space stand farther apart on the real ground: by 1 / k across the line of
    // sight and by dr / dr' = 1 + (r - R0) / s along it
    const g = size / PATCH;
    let along = 1;
    if (c.diorama) {
      const rFar = Math.max(Math.hypot(rw - c.saddle[0], rs - c.saddle[1]), Math.hypot(re - c.saddle[0], rn - c.saddle[1]), Math.hypot(rw - c.saddle[0], rn - c.saddle[1]), Math.hypot(re - c.saddle[0], rs - c.saddle[1]));
      // the shortest s the tile's bearings have (its middle's and its corners')
      let sMin = sFor(c, (w + e) / 2 - c.saddle[0], (s + n) / 2 - c.saddle[1]);
      for (let q = 0; q < 4; q++) sMin = Math.min(sMin, sFor(c, (q & 1 ? e : w) - c.saddle[0], (q & 2 ? n : s) - c.saddle[1]));
      along = 1 + Math.max(0, rFar - c.R0) / sMin;
    }
    const st = this.terrain.stats({ west: rw, east: re, south: rs, north: rn }, g * Math.max(along, 1 / kMin));
    const su = c.saddle[2];
    const lo = st[0] - 1;
    const hi = st[1] + 1;
    const slabOnly = (rw >= RANGE.east || re <= RANGE.west) && (rw >= NEAR.east || re <= NEAR.west || rs >= NEAR.north || rn <= NEAR.south);
    b = {
      minY: su + (lo - su) * (lo >= su ? kMin : kMax),
      maxY: su + (hi - su) * (hi >= su ? kMax : kMin) + 4,
      loss: st[2] * kMax,
      fine: g * Math.max(along, 1 / kMin) <= (slabOnly ? 20 : 10) + 1e-6,
    };
    this.bounds.set(key, b);
    return b;
  }

  /**
   * Choose the tiles for a camera and write them to the instance buffer. `camD` and `camReal` are the camera in
   * display and real space (east, north, up); `heightPx` the canvas's height in device pixels.
   */
  update(camera: PerspectiveCamera, camD: [number, number, number], camReal: [number, number, number], yRef: number, heightPx: number): LodStats {
    const t0 = performance.now();
    const U = this.uniforms;
    U.camD.value.set(camD[0], camD[1], camD[2]);
    U.camReal.value.set(camReal[0], camReal[1], camReal[2]);
    U.yRef.value = yRef;
    const pxPerRad = heightPx / 2 / Math.tan((camera.fov * Math.PI) / 360);
    U.pxPerRad.value = pxPerRad;
    const cm = camera.matrixWorld.elements;
    // the camera looks down its own -z; real space is (world z, world x, world y)
    U.camFwd.value.set(-cm[10], -cm[8], -cm[9]).normalize();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // nothing moved: the tiles stand
    const key = `${this.vp.elements.join(',')}|${heightPx}|${yRef}`;
    if (key === this.lastKey) return this.stats;
    this.lastKey = key;
    this.setPlanes();
    const lod = this.lod;
    // a camera standing low on the slab: the one that sees the range across the valley
    const r = this.cut.rect;
    const low = camD[0] > r.west && camD[0] < r.east && camD[1] > r.south && camD[1] < r.north && camD[2] - yRef <= 2500;
    this.swept = low && lod.horizon && this.sweep(camera, camD, camReal);

    let count = 0;
    let stats = this.stats;
    // a view that asks for too much is asked again with a larger tau; tau comes back down only when there is
    // plenty of room, so it does not hunt from frame to frame
    let plain = 0;
    for (let pass = 0; pass < 16; pass++) {
      const tau = lod.tau * this.tauScale;
      stats = { tiles: 0, triangles: 0, tau, byLevel: new Array(this.levels + 1).fill(0), culledFrustum: 0, culledHorizon: 0, visited: 0, ms: 0, sweepMs: this.swept ? this.sweepMs : 0 };
      count = this.select(camD, yRef, pxPerRad, pxPerRad / tau, stats);
      plain = this.flanges(count);
      const asked = count * PATCH_TRIANGLES - plain * (PATCH_TRIANGLES - SHEET_TRIANGLES);
      stats.triangles = asked;
      const budget = low ? lod.budget : lod.budgetFar;
      if (asked > budget && pass < 15) this.tauScale *= Math.max(1.02, Math.min(1.5, Math.sqrt(asked / budget)));
      else {
        if (asked < budget * 0.78 && this.tauScale > 1) this.tauScale = Math.max(1, this.tauScale / 1.02);
        break;
      }
    }
    U.lodK.value = pxPerRad / stats.tau;
    const s = this.sel;
    const n = [0, 0];
    for (let k = 0; k < count; k++) {
      const which = s[k * 8 + 6] ? 0 : 1;
      const a = this.draws[which].tile.array as Float32Array;
      const o = n[which]++ * 4;
      a[o] = s[k * 8];
      a[o + 1] = s[k * 8 + 1];
      a[o + 2] = s[k * 8 + 2];
      a[o + 3] = s[k * 8 + 3];
      stats.byLevel[s[k * 8 + 3]]++;
    }
    for (let i = 0; i < 2; i++) {
      this.draws[i].tile.needsUpdate = true;
      this.draws[i].geometry.instanceCount = n[i];
    }
    stats.tiles = count;
    stats.ms = performance.now() - t0;
    this.stats = stats;
    return stats;
  }

  /**
   * Which of the chosen tiles need a flange: those with a neighbour drawn at another level, and those on the
   * slab's edge (where the flange stands behind the top of the cut face). Marks each in `sel` and returns how
   * many need none.
   */
  private flanges(count: number): number {
    const s = this.sel;
    const r = this.cut.rect;
    const leaf = this.g0 * PATCH;
    const dimE = this.rootsE << this.levels;
    const dimN = this.rootsN << this.levels;
    const at = this.levelAt.fill(-1);
    for (let k = 0; k < count; k++) {
      const o = k * 8;
      const span = 1 << s[o + 3];
      const lx = Math.round((s[o] - this.rootE) / leaf);
      const lz = Math.round((s[o + 1] - this.rootN) / leaf);
      for (let j = 0; j < span; j++) at.fill(s[o + 3], (lz + j) * dimE + lx, (lz + j) * dimE + lx + span);
    }
    let plain = 0;
    for (let k = 0; k < count; k++) {
      const o = k * 8;
      const L = s[o + 3];
      const span = 1 << L;
      const lx = Math.round((s[o] - this.rootE) / leaf);
      const lz = Math.round((s[o + 1] - this.rootN) / leaf);
      let need = s[o] <= r.west || s[o] + s[o + 2] >= r.east || s[o + 1] <= r.south || s[o + 1] + s[o + 2] >= r.north;
      for (let j = 0; !need && j < span; j++) {
        const w = lx > 0 ? at[(lz + j) * dimE + lx - 1] : -1;
        const e = lx + span < dimE ? at[(lz + j) * dimE + lx + span] : -1;
        const so = lz > 0 ? at[(lz - 1) * dimE + lx + j] : -1;
        const n = lz + span < dimN ? at[(lz + span) * dimE + lx + j] : -1;
        need = (w >= 0 && w !== L) || (e >= 0 && e !== L) || (so >= 0 && so !== L) || (n >= 0 && n !== L);
      }
      s[o + 6] = need ? 1 : 0;
      if (!need) plain++;
    }
    return plain;
  }

  /** The frustum's six planes in world space, from the view-projection matrix (the depth planes are left out: the near plane would cut the ground under a low camera). */
  private setPlanes(): void {
    const m = this.vp.elements;
    const p = this.planes;
    const row = (i: number): [number, number, number, number] => [m[i], m[i + 4], m[i + 8], m[i + 12]];
    const r3 = row(3);
    const set = (o: number, a: number[], sign: number): void => {
      for (let k = 0; k < 4; k++) p[o + k] = r3[k] + sign * a[k];
    };
    set(0, row(0), 1);
    set(4, row(0), -1);
    set(8, row(1), 1);
    set(12, row(1), -1);
    // in front of the camera at all
    p[16] = r3[0]; p[17] = r3[1]; p[18] = r3[2]; p[19] = r3[3];
  }

  private outside(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): boolean {
    const p = this.planes;
    for (let o = 0; o < 20; o += 4) {
      const a = p[o];
      const b = p[o + 1];
      const c = p[o + 2];
      if ((a > 0 ? a * x1 : a * x0) + (b > 0 ? b * y1 : b * y0) + (c > 0 ? c * z1 : c * z0) + p[o + 3] < 0) return true;
    }
    return false;
  }

  private select(camD: [number, number, number], yRef: number, pxPerRad: number, K: number, stats: LodStats): number {
    const c = this.cut;
    const r = c.rect;
    const s = this.sel;
    const flat = this.lod.flat;
    const dy = camD[2] - yRef;
    let count = 0;
    const visit = (level: number, ix: number, iz: number): void => {
      const size = this.g0 * PATCH * 2 ** level;
      const e0 = this.rootE + ix * size;
      const n0 = this.rootN + iz * size;
      if (e0 >= r.east || e0 + size <= r.west || n0 >= r.north || n0 + size <= r.south) return;
      stats.visited++;
      const b = this.boundsOf(level, ix, iz, e0, n0, size);
      const w = Math.max(r.west, e0);
      const e = Math.min(r.east, e0 + size);
      const so = Math.max(r.south, n0);
      const n = Math.min(r.north, n0 + size);
      // world: x = north' - n0, z = east' - e0
      if (this.outside(so - c.n0, n - c.n0, b.minY - 1, b.maxY + 1, w - c.e0, e - c.e0)) {
        stats.culledFrustum++;
        return;
      }
      if (this.swept && !this.seen[level][iz * (this.rootsE << (this.levels - level)) + ix]) {
        stats.culledHorizon++;
        return;
      }
      // the same distance the vertex stage slides by: to the lattice at the reference height
      const dx = camD[0] < e0 ? e0 - camD[0] : camD[0] > e0 + size ? camD[0] - e0 - size : 0;
      const dz = camD[1] < n0 ? n0 - camD[1] : camD[1] > n0 + size ? camD[1] - n0 - size : 0;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      const g = size / PATCH;
      let draw = level === 0 || b.fine || d > (g / 2) * K;
      if (!draw) {
        // flat enough to stand as it is: its loss, seen from the nearest it comes
        const cx = camD[0] < w ? w - camD[0] : camD[0] > e ? camD[0] - e : 0;
        const cz = camD[1] < so ? so - camD[1] : camD[1] > n ? camD[1] - n : 0;
        const cy = camD[2] < b.minY ? b.minY - camD[2] : camD[2] > b.maxY ? camD[2] - b.maxY : 0;
        const near = Math.max(1, Math.sqrt(cx * cx + cz * cz + cy * cy));
        draw = (b.loss * pxPerRad) / near < flat;
      }
      if (draw) {
        if (count < MAX_TILES) {
          const o = count * 8;
          s[o] = e0;
          s[o + 1] = n0;
          s[o + 2] = size;
          s[o + 3] = level;
          s[o + 4] = b.minY;
          s[o + 5] = b.maxY;
          count++;
        }
        return;
      }
      for (let q = 0; q < 4; q++) visit(level - 1, ix * 2 + (q & 1), iz * 2 + (q >> 1));
    };
    for (let j = 0; j < this.rootsN; j++) for (let i = 0; i < this.rootsE; i++) visit(this.levels, i, j);
    return count;
  }

  /**
   * The view's horizon, for a camera standing low on the slab and looking out across it: which tiles have any
   * ground above everything nearer on their bearing. Rays leave the camera SWEEP_RAY apart across the frustum's
   * bearings and step out together through the fine grid of bounds; a cell's lowest point raises its ray's
   * horizon, and a cell whose highest point stands above the horizon of its ray and the rays beside it marks
   * its tile seen. Returns false (and nothing is hidden) for a camera that looks steeply down.
   */
  private sweep(camera: PerspectiveCamera, camD: [number, number, number], camReal: [number, number, number]): boolean {
    const t0 = performance.now();
    const c = this.cut;
    const r = c.rect;
    // the bearings the frustum spans: its corners and edge midpoints as directions (east, north)
    this.inv.copy(this.vp).invert();
    const p = new Vector3();
    const o = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const fwd = new Vector3(0, 0, 0.5).applyMatrix4(this.inv).sub(o);
    if (Math.abs(fwd.y) > 0.6 * fwd.length()) return false;
    const mid = Math.atan2(fwd.z, fwd.x);
    let lo = 0;
    let hi = 0;
    for (let iy = -1; iy <= 1; iy++) {
      for (let ix = -1; ix <= 1; ix++) {
        p.set(ix, iy, 0.5).applyMatrix4(this.inv).sub(o);
        if (Math.abs(p.y) > 0.92 * p.length()) return false;
        let d = Math.atan2(p.z, p.x) - mid;
        d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
        if (d < lo) lo = d;
        if (d > hi) hi = d;
      }
    }
    lo -= 0.03;
    hi += 0.03;
    const rays = Math.ceil((hi - lo) / SWEEP_RAY) + 1;
    const sin = new Float64Array(rays);
    const cos = new Float64Array(rays);
    const hor = new Float32Array(rays + 2).fill(-1e9);
    for (let i = 0; i < rays; i++) {
      sin[i] = Math.sin(mid + lo + i * SWEEP_RAY);
      cos[i] = Math.cos(mid + lo + i * SWEEP_RAY);
    }
    const f = this.terrain.fine;
    const leaf = this.g0 * PATCH;
    const dimE = this.rootsE << this.levels;
    const dimN = this.rootsN << this.levels;
    const seen = this.seen[0].fill(0);
    const mark = (ed: number, nd: number): void => {
      const lx = Math.floor((ed - this.rootE) / leaf);
      const lz = Math.floor((nd - this.rootN) / leaf);
      if (lx >= 0 && lz >= 0 && lx < dimE && lz < dimN) seen[lz * dimE + lx] = 1;
    };
    // what the camera stands on, and its neighbours, whatever the rays make of them
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) mark(camD[0] + i * leaf, camD[1] + j * leaf);
    const [se, sn, su] = c.saddle;
    const far = Math.max(
      Math.hypot(r.west - camD[0], r.south - camD[1]),
      Math.hypot(r.east - camD[0], r.south - camD[1]),
      Math.hypot(r.west - camD[0], r.north - camD[1]),
      Math.hypot(r.east - camD[0], r.north - camD[1]),
    );
    const camU = camD[2];
    const bend = REFRACTION.k / (2 * REFRACTION.R);
    if (this.topY === null) {
      const root = leaf * 2 ** this.levels;
      let top = -Infinity;
      for (let j = 0; j < this.rootsN; j++) {
        for (let i = 0; i < this.rootsE; i++) {
          const e0 = this.rootE + i * root;
          const n0 = this.rootN + j * root;
          if (e0 < r.east && e0 + root > r.west && n0 < r.north && n0 + root > r.south) top = Math.max(top, this.boundsOf(this.levels, i, j, e0, n0, root).maxY);
        }
      }
      this.topY = top;
    }
    const topY = this.topY;
    const midSin = Math.sin(mid + (lo + hi) / 2);
    const midCos = Math.cos(mid + (lo + hi) / 2);
    let d = 10;
    while (d < far) {
      // the step is SWEEP_STEP on the real ground: shorter in display space where the cut has squeezed it
      let step = SWEEP_STEP;
      if (c.diorama) {
        const sde = camD[0] + midSin * d - se;
        const sdn = camD[1] + midCos * d - sn;
        const ss = sFor(c, sde, sdn);
        step = Math.max(2, SWEEP_STEP / (1 + Math.max(0, stretch(c, Math.hypot(sde, sdn), ss) - c.R0) / ss));
      }
      // nothing on the slab stands higher than this above the camera: a ray whose horizon is over it is done
      const ceiling = (topY + bend * far * far - camU) / d;
      for (let i = 0; i < rays; i++) {
        if (hor[i + 1] > ceiling && hor[i] > ceiling && hor[i + 2] > ceiling) continue;
        // a bearing, clockwise from north: east' is its sine, north' its cosine
        const ed = camD[0] + sin[i] * d;
        const nd = camD[1] + cos[i] * d;
        if (ed <= r.west || ed >= r.east || nd <= r.south || nd >= r.north) continue;
        let e = ed;
        let n = nd;
        let k = 1;
        if (c.diorama) {
          const de = ed - se;
          const dn = nd - sn;
          const rd = Math.sqrt(de * de + dn * dn);
          if (rd > c.R0) {
            const q = stretch(c, rd, sFor(c, de, dn)) / rd;
            e = se + de * q;
            n = sn + dn * q;
            k = 1 / q;
          }
        }
        const ci = Math.min(f.cols - 1, Math.max(0, Math.floor((e - DATA.west) / FINE)));
        const cj = Math.min(f.rows - 1, Math.max(0, Math.floor((DATA.north - n) / FINE)));
        const cell = cj * f.cols + ci;
        // the camera's refraction lift, as the vertex stage adds it: far ground stands higher over near ground
        // than the straight line says (half a pixel at the range behind a rise 5 km off)
        const re = e - camReal[0];
        const rn = n - camReal[1];
        const lifted = bend * (re * re + rn * rn);
        const top = su + (f.max[cell] + lifted - su) * k - camU;
        const low = su + (f.min[cell] + lifted - su) * k - camU;
        const reach = FINE * 1.42 * k;
        const tTop = top > 0 ? top / Math.max(1, d - reach) : top / (d + reach);
        const h0 = hor[i];
        const h1 = hor[i + 1];
        const h2 = hor[i + 2];
        if (tTop >= (h0 < h1 ? (h0 < h2 ? h0 : h2) : h1 < h2 ? h1 : h2) - 4e-5) mark(ed, nd);
        const tLow = low / d;
        if (tLow > h1) hor[i + 1] = tLow;
      }
      d += step;
    }
    // a tile is seen if any tile under it is
    for (let L = 1; L <= this.levels; L++) {
      const a = this.seen[L - 1];
      const b = this.seen[L];
      const wa = this.rootsE << (this.levels - L + 1);
      const wb = wa >> 1;
      const hb = this.rootsN << (this.levels - L);
      for (let j = 0; j < hb; j++) {
        for (let i = 0; i < wb; i++) {
          const q = j * 2 * wa + i * 2;
          b[j * wb + i] = a[q] | a[q + 1] | a[q + wa] | a[q + wa + 1];
        }
      }
    }
    this.sweepMs = performance.now() - t0;
    return true;
  }

  dispose(): void {
    for (const t of this.textures.all) t.dispose();
  }
}
