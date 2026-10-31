// The island's ground as a visitor sees it: snow on the land in one of two looks, the frozen lake (black ice
// recoloured from the room's ice-crack photograph, wind-packed snow lying on it in patches), the far fells where
// the cut squeezes them onto the rim, the four cut faces as drawn cross-sections, and the plinth.
//
// Three draw calls: the top, the faces, the plinth. Every pattern is a function of the place (world x, z, y)
// and of fields made once at mount (ground-tex.ts), so a still camera sees a still surface; only the glints
// answer the eye, and they are fixed to the snow. The two materials are exported for the engine, which hangs
// its own geometry: neither reads anything but the world position, the normal and the terrain's rasters.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, atan, attribute, cameraPosition, clamp, dFdx, dFdy, dot, exp, exp2, float, floor, fract, fwidth, length, log2, luminance, max, min, mix,
  mx_noise_float, mx_noise_vec3, normalWorldGeometry, normalize, positionWorld, select, sin, smoothstep, sqrt, step, texture, uint, vec2, vec3, vec4,
} from 'three/tsl';
import { loadTexture, prefetchTextures } from '../textures';
import type { Env } from './env';
import { FaceLight, GRAZE_FILTER, LOOKS, TopLight, beforeTone, type TopSurface } from './ground-light';
import { formFor } from './bake';
import { snowTile, tillGrain, windField, type Relief } from './ground-tex';
import { hexPatch, hexTile, neutral, vpMix } from './stochastic';
import detailDoc from './data/snow-detail.json';
import { GAB, clickAt, iceFields, iceSection, iceSurface, liveTops, releaseIce, shown, v3, type IceFields } from './ice';

export { iceCracks } from './ice';
import { cellDepth, farCamera, farGround, frameOf, TILE_STRIDES, tileGround, tileStride, type Outer, type Terrain } from './terrain';
import { LAMP, LAMP_AIM } from './tree-trace';
import { createOuter } from './outer';

export interface Ground {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** frees the textures, materials and geometry made here (not the terrain's own rasters and geometries) */
  dispose(): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** the close snow's scan (data/snow-detail.json): its tile and its slopes' kept span */
const DETAIL = detailDoc as { tile_m: number; span: number[]; albedo_sd: number };
/** the scan on the lake's crust: a larger tile, so its grain is coarser; and how strong each grain is */
const LAKE_TILE = 5.5;
const LAND_GRAIN = 0.35;
const LAKE_GRAIN = 0.45;
/** the scan's second octave on the land (metres a tile), and how loud its albedo's grain is told (log units per
 *  the scan's own): the cover's snow at 1:1 has a grain of about 4 levels in sRGB, sensor and snow together */
const OCT2_M = 24;
const GRAIN_GAIN = 3.2;
/** his lamp's strength on the snow, fitted at the trunk's foot: the snow cone's face toward him (about 10 m out, 20
 *  degrees off the beam's axis) takes about 1.5 times the open snow's light, as the cover's foot (sRGB 112, 148, 189)
 *  stands over its open snow (30, 94, 64) (0.8 is the aurora's at the reference) */
const LAMP_POWER = 450;
/** the beam (tree-look.ts lampOn's core and soft edge); its flood is fainter than the pine's, so the snow at his feet
 *  is lit a little and the pool from the orbit is the tongue toward the trunk, not a spot where nobody stands */
const BEAM_CORE = 0.3;
const BEAM_FLOOD = 0.075;
/** where the pool on the snow begins and is full (cosine off the beam's axis): from his tripod his cover has the
 *  lamp's light broad and soft over the snow before him, brightest on the near drift (sRGB 139,180,228) and falling
 *  off with distance to the trunk's foot (75,113,133), with the open snow either side left to the aurora (30,92,66) */
const FLOOD_FROM = 0.78;
const FLOOD_FULL = 0.86;
/** how much more of the scan's relief the low lamp finds than the high aurora (LAND_GRAIN) */
const LAMP_RELIEF = 0.7;
/** the snow's colour over the light's own: near white (snow's albedo is), fitted so the land's open snow at the
 *  default orbit and minute (20 March 22:40) shows as the cover's snow near the pine, sRGB 59, 102, 104 */
export const SNOW_TINT = [1.3, 1.3, 1.3];
/** how loud the land's wind-carving is told to the light (snow-sastrugi.ts carves it at its own scale) */
const CARVE = 0.55;
/** the lake's wind-packed snow: firmer and finer-grained than the land's, so a little paler under the same light, as
 *  the packed snow on the lake in his daylight frames stands whiter than the land's */
export const LAKE_TINT = [1.45, 1.38, 1.45];
/** seen toward grazing, snow goes the aurora's green (the cover's band behind the pine, 20 to 60 m off at a few
 *  degrees, against the pale blue-white round its foot); from the orbit, some degrees steeper, it does not. A filter
 *  on a tint, for the land, the lake's snow and the bank alike */
export const grazeTint = (tint: N, nSnow: N, view: N): N =>
  tint.mul(mix(vec3(1), v3(GRAZE_FILTER), float(1).sub(smoothstep(0.04, 0.22, clamp(dot(nSnow, view), 0, 1))).mul(0.9)
    // (lying snow only: a wall of snow seen edge-on, the bank's face, is not a field seen far off, and green there reads as moss)
    .mul(smoothstep(0.75, 0.93, nSnow.y))));
/** his trail: where he stood, from the pine's foot (def.ts views.vantage), and a pace */
const TRAIL_FROM = [-3.4, 9.2];
const PACE = 0.72;

/** a relief field as a texture: mipmapped, so its fine relief fades with distance by itself */
function reliefTexture(r: Relief, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(r.data, r.n, r.n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** four numbers 0..1 for a cell of a grid, the same for that cell for good */
const cellRand = Fn(([id, salt]: N[]) => {
  const x = id.x.add(65536).toUint();
  const y = id.y.add(65536).toUint();
  const st = x.mul(uint(0x9e3779b1)).bitXor(y.mul(uint(0x85ebca6b))).add(salt.toUint().mul(uint(0xc2b2ae35)));
  const s2 = st.mul(uint(747796405)).add(uint(2891336453));
  const word = s2.shiftRight(s2.shiftRight(uint(28)).add(uint(4))).bitXor(s2).mul(uint(277803737));
  const r = word.shiftRight(uint(22)).bitXor(word);
  return vec4(
    r.bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(8)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(16)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(24)).toFloat(),
  ).div(255);
});

interface Fields {
  tile: THREE.DataTexture;
  tileGrad: number;
  wind: THREE.DataTexture;
  windGrad: number;
  windN: number;
}
interface Shared {
  /** the ground's forms (ground-tex.ts formField) with the land's wind-carved snow (snow-sastrugi.ts packForm): the
   *  slope's high-pass, the sky the snow sees, the far fells' streaks; mipmapped */
  form: THREE.DataTexture;
  carvedSpan: number;
  /** the till's grain, a tile (ground-tex.ts tillGrain): made when a cut face first asks for it */
  till?: THREE.DataTexture;
  looks: Partial<Record<'a' | 'b', Fields>>;
}

const cache = new WeakMap<Terrain, Shared>();
function release(terrain: Terrain): void {
  const s = cache.get(terrain);
  if (!s) return;
  releaseIce(terrain);
  s.form.dispose();
  s.till?.dispose();
  for (const f of Object.values(s.looks)) {
    f?.tile.dispose();
    f?.wind.dispose();
  }
  cache.delete(terrain);
}
function shared(terrain: Terrain): Shared {
  let s = cache.get(terrain);
  if (!s) {
    // (the cut's bake has it; else made here, bake.ts formFor: the carving is made with the heights, shore.ts
    // shapeLake, and a terrain without one carves nothing)
    const c = terrain.form ?? formFor(terrain.heights, terrain.n, terrain.size, terrain.doc.wind_local_deg);
    s = {
      form: reliefTexture({ n: c.m, data: c.data, grad: 1 }, false),
      carvedSpan: c.slopeSpan,
      looks: {},
    };
    cache.set(terrain, s);
  }
  return s;
}
/** the wind's tile and the island-wide field: the ice's mottle and the lake snow's wind-cut edges (never the land's) */
function fieldsFor(terrain: Terrain): Fields {
  const s = shared(terrain);
  if (!s.looks.a) {
    const tile = snowTile('a');
    // (at the 60 m cut's 7.8 cm a texel, laid in its frame: terrain.ts CutDoc.origin)
    const wind = windField('a', terrain.size, terrain.doc.wind_local_deg, Math.round((768 * terrain.size) / 60), 31, frameOf(terrain.doc).origin);
    const windTex = reliefTexture(wind, false);
    windTex.anisotropy = 2;
    s.looks.a = { tile: reliefTexture(tile, true), tileGrad: tile.grad, wind: windTex, windGrad: wind.grad, windN: wind.n };
  }
  return s.looks.a!;
}

/** The close snow: snow_02's normal Gaussianised for stochastic tiling (pipeline/island_abisko_snow.py). */
export interface SnowDetail {
  tex: THREE.Texture;
  lut: THREE.Texture;
}
const DETAIL_URL = '/_islands/abisko/snow-detail.png';
const DETAIL_LUT_URL = '/_islands/abisko/snow-detail-lut.png';
/** Begin decoding the scan now (def.ts, as soon as the island is chosen); loadSnowDetail takes the bitmaps up. */
export function prefetchSnowDetail(): void {
  prefetchTextures([DETAIL_URL, DETAIL_LUT_URL]);
}
export async function loadSnowDetail(): Promise<SnowDetail> {
  // (decoded off the main thread, textures.ts: an <img> from a TextureLoader is decoded inside the first frame)
  const [tex, lut] = await Promise.all([
    loadTexture(DETAIL_URL, { colorSpace: THREE.NoColorSpace, anisotropy: 8 }),
    loadTexture(DETAIL_LUT_URL, { colorSpace: THREE.NoColorSpace, wrap: THREE.ClampToEdgeWrapping, mipmaps: false }),
  ]);
  return { tex, lut };
}

/**
 * The scan at a uv (tiles): histogram-preserving stochastic tiling after Heitz and Neyret (2018). Three taps of
 * the Gaussianised tile, each at its own random offset, from the corners of a triangle grid; blended with weights
 * w and the spread restored, (sum w (G - 1/2)) / |w| + 1/2; read back through the LUT. No repeat shows, and the
 * blend has the scan's own spread at every weight. Returns the slope (d/dx, d/dz, unscaled) and the albedo's
 * log-luminance grain. The uv's screen gradients come from outside, so this can run inside an If().
 */
function stochasticDetail(D: SnowDetail, uv: N, gx: N, gy: N, salt: number): N {
  const st = uv.mul(3.4641016).toVar();
  const sk = vec2(st.x.sub(st.y.mul(0.57735027)), st.y.mul(1.15470054)).toVar();
  const base = floor(sk).toVar();
  const f = fract(sk).toVar();
  const fz = float(1).sub(f.x).sub(f.y).toVar();
  const up = fz.lessThan(0);
  const w = select(up, vec3(fz.negate(), float(1).sub(f.y), float(1).sub(f.x)), vec3(fz, f.y, f.x)).toVar();
  const v1 = select(up, base.add(vec2(1, 1)), base);
  const v2 = select(up, base.add(vec2(1, 0)), base.add(vec2(0, 1)));
  const v3c = select(up, base.add(vec2(0, 1)), base.add(vec2(1, 0)));
  const tap = (v: N) => texture(D.tex, uv.add(cellRand(v, float(salt)).xy)).grad(gx, gy).xyz;
  const g = tap(v1).sub(0.5).mul(w.x).add(tap(v2).sub(0.5).mul(w.y)).add(tap(v3c).sub(0.5).mul(w.z))
    .div(length(w)).add(0.5).toVar();
  const lx = texture(D.lut, vec2(g.x, 0.5)).x;
  const ly = texture(D.lut, vec2(g.y, 0.5)).y;
  const la = texture(D.lut, vec2(g.z, 0.5)).z;
  return vec3(lx.sub(0.5).mul(2 * DETAIL.span[0]), ly.sub(0.5).mul(2 * DETAIL.span[1]).negate(), la.sub(0.5).mul(2 * DETAIL.span[2]));
}

/** the terrain's rasters at a world x, z (texel centres on the grid's vertices) */
function rasters(terrain: Terrain, xz: N) {
  const n = terrain.n;
  const uvI: N = clamp(xz.div(terrain.size).add(0.5), 0, 1).toVar(); // (a vec2: clamp's typing says float)
  const uvM = uvI.mul((n - 1) / n).add(0.5 / n).toVar();
  const meta = texture(terrain.metaTex, uvM).toVar();
  return {
    uvI, uvM,
    /** metres to the shore, land positive */
    shore: meta.x.mul(255).sub(128).mul(32 / 127),
    /** slab distance over real distance: 1 at true scale */
    scale: meta.y.mul(meta.y),
    /** metres above the lake, real */
    elev: meta.z.mul(meta.z).mul(1400),
    /** snow depth, metres */
    depth: meta.w,
  };
}

/** A grown cut's rasters round the inset (terrain.ts Outer) at a slab point: the band where a rect has it, else the
 *  lake's; the fields rasters() gives, and the height of the top and the lake's snow. */
function outerRasters(o: Outer, xz: N) {
  const size = o.doc.size_m;
  const uvI: N = clamp(xz.div(size).add(0.5), 0, 1).toVar();
  const nL = o.doc.lake.n;
  const L = texture(o.lake, uvI.mul((nL - 1) / nL).add(0.5 / nL)).toVar();
  const B = bandAt(o, xz);
  const Bt = texture(o.band, B.uv).toVar();
  const inB = B.inside;
  const shore = mix(L.x, Bt.y, inB).toVar();
  // (on the lake the band's height is its snow, at the band's quarter metre; the lake raster's snow is apart from
  // its ground's height)
  const onLake = step(shore, 0);
  const snow = mix(L.z, max(Bt.x, 0), inB).mul(onLake).toVar();
  return {
    uvI, uvM: uvI,
    shore,
    scale: float(1),
    elev: Bt.w.mul(inB),
    depth: Bt.z.mul(inB),
    /** the top: the ground and, on the lake, its snow */
    top: mix(L.y.add(L.z.mul(step(L.x, 0))), Bt.x, inB),
    snow,
  };
}
/** The land's form outside the inset (terrain.ts Outer.form, bake.ts computeGrown) at a slab point: the inset's
 *  form's layout; neutral where no region has it (the open lake). */
function outerForm(o: Outer, xz: N): N {
  const W = o.form.image.width as number;
  const H = o.form.image.height as number;
  let uv: N = vec2(0.5 / W, 0.5 / H);
  let inside: N = float(0);
  for (const g of o.formRegions) {
    const x1 = g.x0 + (g.nx - 1) * o.formCell;
    const z1 = g.z0 + (g.nz - 1) * o.formCell;
    const u = xz.x.sub(g.x0).div(o.formCell).add(0.5).div(W);
    const v = xz.y.sub(g.z0).div(o.formCell).add(g.row + 0.5).div(H);
    const k = step(g.x0, xz.x).mul(step(xz.x, x1)).mul(step(g.z0, xz.y)).mul(step(xz.y, z1));
    uv = mix(uv, vec2(u, v), k);
    inside = max(inside, k);
  }
  return mix(neutral(), texture(o.form, uv), inside);
}
/** Where a slab point lies in the band's atlas (terrain.ts Outer), and 1 if a rect has it. */
function bandAt(o: Outer, xz: N): { uv: N; inside: N } {
  const W = o.band.image.width as number;
  const H = o.band.image.height as number;
  let uv: N = vec2(0.5 / W, 0.5 / H);
  let inside: N = float(0);
  for (const r of o.rects) {
    const u = xz.x.sub(r.x0).div(r.x1 - r.x0).mul((r.nx - 1) / W).add(0.5 / W);
    const v = xz.y.sub(r.z0).div(r.z1 - r.z0).mul((r.nz - 1) / H).add((r.row + 0.5) / H);
    const k = step(r.x0, xz.x).mul(step(xz.x, r.x1)).mul(step(r.z0, xz.y)).mul(step(xz.y, r.z1));
    uv = mix(uv, vec2(u, v), k);
    inside = max(inside, k);
  }
  return { uv, inside };
}
/** A grown cut's top height at a slab point (the vertex stage of outer.ts, and the outer ground's slopes): the
 *  inset's heights inside it (one height function for both meshes at the seam), else the band's or the lake's. */
export function outerHeight(t: Terrain, xz: N, vertex = false): N {
  const o = t.outer!;
  const lvl = (tex: N): N => (vertex ? tex.level(0) : tex);
  const nL = o.doc.lake.n;
  const uvI = clamp(xz.div(o.doc.size_m).add(0.5), 0, 1);
  const L = lvl(texture(o.lake, uvI.mul((nL - 1) / nL).add(0.5 / nL)));
  const B = bandAt(o, xz);
  const Bt = lvl(texture(o.band, B.uv));
  // (the band's heights carry the lake's snow on the ice; the lake raster's do not)
  const top = mix(L.y.add(L.z.mul(step(L.x, 0))), Bt.x, B.inside);
  if (!vertex) return top;
  // (the inset's own heights, the bake's, inside it)
  const I = o.inset;
  const hi = I.size / 2;
  const loc = xz.sub(vec2(o.at[0], o.at[1]));
  const inI = step(abs(loc.x), hi).mul(step(abs(loc.y), hi));
  const uvL = clamp(loc.div(I.size).add(0.5), 0, 1).mul((I.n - 1) / I.n).add(0.5 / I.n);
  return mix(top, texture(I.heightTex, uvL).level(float(0)).x, inI);
}

/** The ice's network outside the inset: none yet (builder 1b grows it over the whole slab; its fields replace these).
 *  The same shapes as ice.ts iceFields, every cell empty and the far field far, so iceSurface draws the ice's body,
 *  bubbles, sheets of milk and snow grains, and no crack. */
const emptyNets = new WeakMap<Terrain, IceFields>();
export function outerIceFields(t: Terrain): IceFields {
  let f = emptyNets.get(t);
  if (f) return f;
  const real = iceFields(t.outer!.inset);
  const tiny = (data: Float32Array | Uint8Array, w: number, h: number): THREE.DataTexture => {
    const x = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, data instanceof Float32Array ? THREE.FloatType : THREE.UnsignedByteType);
    x.needsUpdate = true;
    return x;
  };
  const K = real.net.K;
  const cracks = tiny(new Uint8Array([128, 128, 255, 0, 128, 128, 255, 0, 128, 128, 255, 0, 128, 128, 255, 0]), 2, 2);
  cracks.magFilter = cracks.minFilter = THREE.LinearFilter;
  f = {
    ...real,
    net: { ...real.net, count: 0, nCentres: 0, G: 1, cell: t.size, overflow: 0, field: { ...real.net.field, n: 2 } },
    size: t.size,
    segs: tiny(new Float32Array(16), 4, 1),
    cells: tiny(new Float32Array(K).fill(-1), K / 4, 1),
    cracks,
    clickSegs: tiny(new Float32Array(16), 4, 1),
    clickCells: tiny(new Float32Array(K).fill(-1), K / 4, 1),
  };
  emptyNets.set(t, f);
  return f;
}

/** Where a top is laid. A grown cut's inset stands at `at` on the slab (its own frame is the 66 m cut's, so its
 *  ground is that cut's exactly); `outer` is the ground round it, on the grown cut's rasters. */
export interface Placing {
  at?: [number, number];
  outer?: boolean;
  /** the grown cut an inset stands in: its slopes by its border read the ground round it, not its own edge held */
  grown?: Terrain;
}
/** How far beyond the inset's border the outer ground hands its fields over (GROW-SPEC.md), metres. */
const HANDOVER = 8;
/** The outer ground's wind field: a patch this many metres a side from the inset's generator, read hex-stochastically
 *  with lattice corners CELL_W metres apart; and the wind's tile's lattice, in tiles. */
const PATCH_W = 80;
const CELL_W = 14;
const TILE_CELL = 0.85;
interface OuterFields {
  wind: THREE.DataTexture;
  windN: number;
}
const outerFieldCache = new WeakMap<Terrain, OuterFields>();
function outerFields(t: Terrain): OuterFields {
  let f = outerFieldCache.get(t);
  if (!f) {
    const n = Math.round((768 * PATCH_W) / 60);
    // (a place of the generator's well away from the inset's own field)
    const w = windField('a', PATCH_W, t.doc.wind_local_deg, n, 31, [-1400, 900]);
    const wind = reliefTexture(w, false);
    wind.anisotropy = 2;
    f = { wind, windN: n };
    outerFieldCache.set(t, f);
  }
  return f;
}

/**
 * The top: snow on the land, the lake's ice with the snow the wind leaves on it, and (the fells cut) the far
 * fells. The land and the lake are two materials split hard at the shoreline (the raster's shore distance), and
 * nothing of either crosses it. Where they meet, the bank (shore.ts) stands over the seam.
 *
 * The land's snow is his cover photograph's: smooth and matt, green from the aurora. Its forms are the
 * geometry's (the drifts and hollows in the heights), lit by the key and the form light; what is finer than the
 * grid is the CC0 scan snow_02's normal at a low amplitude, tiled stochastically, and a few glints.
 * The lake's snow is wind-packed: drift tails off the bank, fields far out, scoured black ice between; its edges
 * are cut by the wind's field, it is crusted (the same scan, coarser and stronger) and grey where it is thin.
 */
export function groundMaterial(terrain: Terrain, env: Env, look: 'a' | 'b', detail: SnowDetail, place: Placing = {}): THREE.Material {
  const O = place.outer && terrain.outer ? terrain.outer : null;
  // (the outer ground's tiles and the handover take the inset's fields)
  const S = shared(O ? O.inset : terrain);
  const F = fieldsFor(O ? O.inset : terrain);
  const OF = O ? outerFields(terrain) : null;
  const size = terrain.size;
  const at = place.at && (place.at[0] !== 0 || place.at[1] !== 0) ? place.at : null;
  // the wind's tile at two sizes (metres a repeat): the ice's mottle and the lake snow's crust
  const T1 = 4.7;
  const T2 = 0.67;
  // the fells cut's true-scale ground reaches this far from the pine (null in the shore cut: all of it is)
  const nearM = (terrain.doc as { near_m?: number | null }).near_m ?? null;
  const fells = terrain.doc.cut === 'fells';
  // his lamp in the world: the pine stands at the vantage on the ground, unturned (def.ts)
  const { x: vx0, z: vz0 } = terrain.doc.vantage;
  const pineY = terrain.heightAt(vx0, vz0);
  const lampAt = [vx0 + LAMP[0], pineY + LAMP[1], vz0 + LAMP[2]];
  const aim = [vx0 + LAMP_AIM[0] - lampAt[0], pineY + LAMP_AIM[1] - lampAt[1], vz0 + LAMP_AIM[2] - lampAt[2]];
  const lampAxis = aim.map((c) => c / Math.hypot(aim[0], aim[1], aim[2]));

  const surface = (): TopSurface => {
    // (an inset on a grown slab works in its own frame: its ground is the 66 m cut's exactly)
    const pw = at ? positionWorld.sub(vec3(at[0], 0, at[1])) : positionWorld;
    const xz = pw.xz.toVar();
    // (the outer ground: how far outside the inset, and the share of the inset's fields there, GROW-SPEC.md)
    const fromInset: N = O ? length(max(abs(xz.sub(vec2(O.at[0], O.at[1]))).sub(O.inset.size / 2), 0)).toVar() : null;
    const keep: N = O ? float(1).sub(smoothstep(0, HANDOVER, fromInset)).toVar() : null;
    if (O) {
      // (inside the inset its own top is drawn)
      // (by more than a centimetre: the outer ground's vertices inside it are moved onto its border, outer.ts, and a
      // pixel on the border is shaded at its centre, which may lie just inside while its samples lie out; dropped,
      // those samples would show the dark under the two grounds as a hairline)
      const lo = abs(xz.sub(vec2(O.at[0], O.at[1])));
      If(max(lo.x, lo.y).lessThan(O.inset.size / 2 - 0.01), () => {
        Discard();
      });
    }
    // (what is laid by place, the wind's tile, the lenses and the scan's grain, is laid in the 60 m cut's frame, so a
    // larger cut has the same snow where the two overlap: terrain.ts CutDoc.origin)
    const xzF = xz.sub(vec2(...frameOf(terrain.doc).origin)).toVar();
    const R: N = O ? outerRasters(O, xz) : rasters(terrain, xz);
    const toPine = xz.sub(vec2(terrain.doc.vantage.x, terrain.doc.vantage.z));
    const atScale = smoothstep(0.2, 0.8, R.scale);
    const near = (nearM === null ? atScale : max(atScale, float(1).sub(smoothstep(nearM, nearM + 6.5, length(toPine))))).toVar();
    // the split: hard at the shoreline, a pixel wide
    const sh = R.shore.toVar();
    const shE = max(fwidth(sh).mul(0.75), 0.004).toVar();
    const land = smoothstep(shE.negate(), shE, sh).toVar();
    // where each side's own work is done: its side of the split and three pixels over it, so a 2 x 2 block of pixels
    // at a gate's edge lies wholly where the other side has all of the weight (its derivatives are never shown)
    const landGate = sh.greaterThan(shE.mul(-4)).toVar();
    const lakeGate = sh.lessThan(shE.mul(4)).toVar();
    const view = normalize(cameraPosition.sub(positionWorld)).toVar();
    const ng = normalWorldGeometry;
    // the ground's forms and the land's wind-carved snow (snow-sastrugi.ts): the carving's slope high-pass (the
    // heights carry the rest), the sky the snow sees; mipmapped, so far off it averages to the heights' own slope
    // (outside a grown cut's inset the land's own form, carved by the same rules by place: bake.ts computeGrown)
    const form = (O ? outerForm(O, xz) : texture(S.form, clamp(xz.div(size).add(0.5), 0, 1))).toVar();
    // (told at a little over half: with the snow its own pale colour the carving no longer has to break up a green
    // field, and at full strength its lee faces read as dark dashes all over the land, where the cover's snow is smooth)
    const carvedSlope = form.xy.mul(2).sub(1).mul(S.carvedSpan * CARVE).mul(land).toVar();
    // footprint of a pixel on the ground, metres
    const dX = dFdx(xz);
    const dY = dFdy(xz);
    // (the outer ground's flanges, outer.ts, stand upright under its tiles' edges: there a pixel's footprint is the
    // one along the edge, or they take a close look's crisp lenses and glints and draw a dotted line)
    const pixMin = (O ? select(attribute('position', 'vec3').z.greaterThan(0.001), max(length(dX), length(dY)), min(length(dX), length(dY))) : min(length(dX), length(dY))).toVar();

    // the wind's frame and its tile (the ice's and the lake snow's, never the land's)
    const w = vec2(env.uWind);
    const along = dot(xzF, w);
    const across = dot(xzF, vec2(w.y.negate(), w.x));
    const uvT1 = vec2(along, across).div(T1);
    const uvT2 = vec2(along, across).div(T2).add(vec2(0.37, 0.11));
    // (outside a grown cut's inset hex-stochastic, handed over from the straight tile at the border)
    const t1 = (O ? vpMix(texture(F.tile, uvT1), hexTile(F.tile, uvT1, TILE_CELL, 3), keep) : texture(F.tile, uvT1)).toVar();
    const t2 = (O ? vpMix(texture(F.tile, uvT2), hexTile(F.tile, uvT2, TILE_CELL, 5), keep) : texture(F.tile, uvT2)).toVar();
    const toWorld = (g: N) => vec2(g.x.mul(w.x).sub(g.y.mul(w.y)), g.x.mul(w.y).add(g.y.mul(w.x)));
    const g1 = toWorld(t1.yz.sub(0.5).mul((2 * F.tileGrad) / T1)).toVar();
    const g2 = toWorld(t2.yz.sub(0.5).mul((2 * F.tileGrad) / T2)).toVar();
    const nu = F.windN;
    const fldIn = (uvI: N) => texture(F.wind, uvI.mul((nu - 1) / nu).add(0.5 / nu));
    const fld = (O && OF
      ? vpMix(fldIn(clamp(xz.sub(vec2(O.at[0], O.at[1])).div(O.inset.size).add(0.5), 0, 1)), hexPatch(OF.wind, OF.windN, xzF, PATCH_W, CELL_W, 7), keep)
      : fldIn(R.uvI)).toVar();

    // ---- the snow's grain: the scan (snow_02) at its own 2 m (on the lake's crust coarser), and on the land again,
    // turned, at OCT2_M: snow is much the same at a hand's width and an arm's, and the coarse octave is what the
    // orbit sees of its pits and lumps. Its slopes go to the light, its albedo's grain to the eye. Worked out where a
    // pixel is under 25 cm; beyond, the mipmaps have it flat. (The uv gradients are taken out here.)
    const tileM = mix(float(LAKE_TILE), float(DETAIL.tile_m), land);
    const uv1 = xzF.div(tileM).toVar();
    const uv2 = vec2(xzF.x.mul(0.8).sub(xzF.y.mul(0.6)), xzF.x.mul(0.6).add(xzF.y.mul(0.8))).div(OCT2_M).toVar();
    const u1x = dFdx(uv1).toVar();
    const u1y = dFdy(uv1).toVar();
    const u2x = dFdx(uv2).toVar();
    const u2y = dFdy(uv2).toVar();
    // ---- the snow lying on the lake, worked out first: the snow's grain is read only where there is snow, and the
    // ice only where the snow does not wholly cover it ----
    // (outside a grown cut's inset: the lake raster's depth; its fields are the shader's)
    const lk = (O ? vec4((R as N).snow, 0, smoothstep(0.012, 0.03, (R as N).snow), 0) : texture(terrain.lakeTex, R.uvM)).toVar();
    // its edges are cut by the wind (the wind's field and tile, long down the wind)
    const fray = fld.x.sub(0.5).mul(0.016).add(t1.x.sub(0.5).mul(0.008)).add(t2.x.sub(0.5).mul(0.003)).mul(near);
    const dl = lk.x.add(fray).toVar();
    // the slot: a click's crack and the black ice it opens (nothing on land)
    const click = (O || GAB.has('slot') ? vec3(0) : clickAt(R.uvI).mul(land.oneMinus())).toVar();
    // (its edges feathered: snow a few millimetres thick lets the black ice show through)
    const lakeCover = smoothstep(0.002, 0.016, dl).mul(click.z.oneMinus()).toVar();
    // (the ice shows where the lake's snow is under 16 mm or a click has opened it; its gate reaches four pixels
    // over that edge, so a 2 x 2 block of pixels the ice shows in is wholly worked out and its derivatives are its own)
    const iceShows = dl.lessThan(fwidth(dl).mul(4).add(0.016)).or(click.z.add(fwidth(click.z).mul(4)).greaterThan(0)).toVar();
    const snowShows: N = land.greaterThan(0).or((lakeCover as N).greaterThan(0)).toVar();
    const fine = float(1).sub(smoothstep(0.004, 0.02, pixMin)).toVar();
    const midK = float(1).sub(smoothstep(0.12, 0.25, pixMin)).mul(land).toVar();
    const det = vec3(0).toVar();
    if (!GAB.has('detail')) If(pixMin.lessThan(0.25), () => {
      // (the coarse octave is relief more than colour: snow a hand across and more varies in its shape, not its white)
      // (each octave is read only where it is told: the coarse one on the land, the fine one where a pixel is under
      // 2 cm; the sum is the same)
      If(midK.greaterThan(0), () => {
        det.assign(stochasticDetail(detail, uv2, u2x, u2y, 57).mul(midK).mul(vec3(1.0, 1.0, 0.5)));
      });
      If(fine.greaterThan(0).and(snowShows), () => {
        det.addAssign(stochasticDetail(detail, uv1, u1x, u1y, 31).mul(fine));
      });
    });
    const slope = det.xy;

    // ---- the land's snow ----
    // the drifts are low and soft: their slopes are told a little louder, so the forms read under a high light
    // (taken over 0.6 m, not from the grid's vertices: a crease finer than that is the grid's, not the snow's,
    // and lit it draws a hairline down every crest)
    const lean = mix(float(1), float(1.15), near);
    const hd = 0.3 / size;
    const Gr = !O && at && place.grown?.outer ? place.grown : null;
    const hAt = (du: number, dv: number): N => {
      if (O) return outerHeight(terrain, xz.add(vec2(du, dv).mul(size)));
      const own = texture(terrain.heightTex, R.uvM.add(vec2(du, dv))).x;
      if (!Gr) return own;
      // (an inset's last 0.3 m: past its edge the ground round it)
      const q = xz.add(vec2(du, dv).mul(size));
      const out = step(size / 2, max(abs(q.x), abs(q.y)));
      return mix(own, outerHeight(Gr, q.add(vec2(at![0], at![1]))), out);
    };
    const sx = hAt(-hd, 0).sub(hAt(hd, 0)).div(0.6).mul(lean);
    const sz = hAt(0, -hd).sub(hAt(0, hd)).div(0.6).mul(lean);
    const nLand = normalize(vec3(sx.sub(slope.x.mul(LAND_GRAIN)).sub(carvedSlope.x), 1, sz.sub(slope.y.mul(LAND_GRAIN)).sub(carvedSlope.y)));
    // how much of the sky a point sees: a crest more, a hollow less (the heights' own forms, a metre and several
    // across). The light takes it: a hollow is darker and, with less of the curtain in it, nearer the sky's grey.
    // (and where the wind worked the snow hard it is packed finer and a little whiter: snow-sastrugi.ts packForm)
    const visForm = clamp(form.z.mul(2).sub(1).mul(0.4).mul(near).add(1), 0.7, 1.2);

    // His lamp (the pine's: tree-trace.ts LAMP, where he stood, aimed at the fork). The beam is on the trunk; the
    // snow takes its spill, wide and soft, falling with the square of the distance and gone by twenty metres. It is
    // what makes the cover's foreground the blue-white it is (ground-light.ts LAMP_HUE).
    const toLamp = v3(lampAt).sub(pw).toVar();
    const dLamp = length(toLamp).toVar();
    const lDir = toLamp.div(dLamp).toVar();
    // His boot holes (all in the cover): a trail from where he stood to the pine's foot and back, a pace apart, left
    // and right of each line. Each hole is a pit a hand deep with a ragged outline (its radius goes round in a few
    // lobes by the hole's own numbers), steep walls in shade, a rounded floor; round its edge the crust he broke
    // stands in plates, tilted out, their broken edges bright, dark cracks between them; and in front of it the
    // snow his boot kicked out lies in lumps. Lumps of broken crust lie thinly over the rest of the snow too.
    // Drawn where it is seen (a pixel under 1.5 cm), by the nearest pace's own numbers: a hole or two a pixel.
    const tA = vec2(terrain.doc.vantage.x + TRAIL_FROM[0], terrain.doc.vantage.z + TRAIL_FROM[1]);
    const tB = vec2(terrain.doc.vantage.x, terrain.doc.vantage.z);
    const tL = Math.hypot(TRAIL_FROM[0], TRAIL_FROM[1]) - 0.55;
    const tD = tB.sub(tA).normalize();
    const tP = vec2(tD.y.negate(), tD.x);
    const holeSeen = float(1).sub(smoothstep(0.006, 0.015, pixMin)).mul(land).toVar();
    const lumpSeen = float(1).sub(smoothstep(0.0035, 0.009, pixMin)).mul(land).toVar();
    // what the marks hand on: a slope (d/dx, d/dz), the albedo's factor, the sky the snow sees, and a bright edge
    const mSlope = vec2(0).toVar();
    const mAlb = float(1).toVar();
    const mVis = float(1).toVar();
    const mLamp = float(1).toVar();
    if (!GAB.has('holes')) If(holeSeen.greaterThan(0), () => {
      const across = dot(xz.sub(tA), tP).toVar();
      const bestQ = float(9).toVar();
      const bSlope = vec2(0).toVar();
      const bAlb = float(1).toVar();
      const bVis = float(1).toVar();
      const bLamp = float(1).toVar();
      const lampXZ = normalize(lDir.xz).toVar();
      // (the holes lie within 0.44 m of the trail's line, and a hole's pit, plates and kicked-out snow end 0.59 m from
      // its centre at most (q 2.3 at the largest hole); outside the band every term below is nothing and bestQ stays
      // over 1.15, so the band is the same image; round seven A2: the land far off at his start view, each pixel there
      // under 1.5 cm across, worked the two passes out everywhere)
      const tAlong = dot(xz.sub(tA), tD);
      If(abs(across).lessThan(1.2).and(tAlong.greaterThan(-1.5)).and(tAlong.lessThan(tL + 1.5)), () => {
      for (let pass = 0; pass < 2; pass++) {
        // there (to the right of the line) and back (to the left), each its own numbers
        const off = tP.mul(pass === 0 ? 0.24 : -0.24);
        const rel = xz.sub(tA).sub(off);
        const k = clamp(floor(dot(rel, tD).div(PACE).add(pass === 0 ? 0.5 : 0.0)), 0, Math.floor(tL / PACE)).toVar();
        const hr = cellRand(vec2(k, 7 + pass * 13), float(41)).toVar();
        const hr2 = cellRand(vec2(k, 19 + pass * 13), float(43)).toVar();
        const side = step(0.5, fract(k.mul(0.5))).mul(2).sub(1);
        const hc = tA.add(off).add(tD.mul(k.mul(PACE).add(pass === 0 ? 0 : PACE * 0.5).add(hr.x.sub(0.5).mul(0.24))))
          .add(tP.mul(side.mul(0.13).add(hr.y.sub(0.5).mul(0.14))));
        const ho = xz.sub(hc).toVar();
        const hu = normalize(tD.add(tP.mul(hr.z.sub(0.5).mul(0.6)))).mul(pass === 0 ? 1 : -1).toVar();
        const hv = vec2(hu.y.negate(), hu.x);
        const hs = hr.w.mul(0.3).add(0.85).toVar();
        const e = vec2(dot(ho, hu).div(hs.mul(0.17)), dot(ho, hv).div(hs.mul(0.11))).toVar();
        const th = atan(e.y, e.x).toVar();
        const rr = sin(th.mul(2).add(hr2.x.mul(6.283))).mul(0.15).add(sin(th.mul(3).add(hr2.y.mul(6.283))).mul(0.1))
          .add(sin(th.mul(7).add(hr2.z.mul(6.283))).mul(0.05)).add(1);
        const q = length(e).div(rr).toVar();
        If(q.lessThan(bestQ), () => {
          bestQ.assign(q);
          // the pit: a steep wall from 0.72 to 1 of the outline, a floor a hand down, rounded
          const radial = ho.div(max(length(ho), 1e-4)).toVar();
          const perM = float(1).div(hs.mul(0.14)); // dq per metre, about
          const wall = smoothstep(0.7, 1.0, q).mul(float(1).sub(smoothstep(1.0, 1.06, q)));
          const dDepth = float(1).sub(smoothstep(0.72, 1.0, q)).mul(q).mul(0.06).add(wall.mul(wall.oneMinus()).mul(4.4)).mul(0.11).mul(perM);
          const inside = float(1).sub(smoothstep(0.92, 1.02, q)).toVar();
          // the rim's plates: seven sectors round the hole, most holding a plate of crust tilted out
          const sec = fract(th.div(6.2832).add(hr.x)).mul(7).toVar();
          const sid = floor(sec);
          const pr = cellRand(vec2(k.mul(7).add(sid), 3 + pass), float(47)).toVar();
          const outer = pr.y.mul(0.28).add(1.1).add(sin(th.mul(13).add(pr.z.mul(9))).mul(0.04));
          const plate = smoothstep(0.95, 0.99, q).mul(float(1).sub(smoothstep(outer.sub(0.03), outer, q))).mul(step(0.32, pr.x)).toVar();
          const crack = float(1).sub(smoothstep(0.0, 0.07, min(fract(sec), float(1).sub(fract(sec))))).mul(plate);
          const edge = float(1).sub(smoothstep(0.0, 0.05, q.sub(0.97))).mul(plate);
          // (a plate sinks a little toward the hole, its broken inner edge a face turned in and up)
          const tilt = radial.mul(pr.z.mul(0.12).add(0.05)).add(vec2(pr.w.sub(0.5), pr.y.sub(0.5)).mul(0.12)).add(radial.mul(edge.mul(1.4)));
          // the kicked-out snow: in front of the hole (down its own way), a fan of it to about twice its length
          const front = smoothstep(0.1, 0.7, dot(radial, hu)).mul(smoothstep(1.05, 1.25, q)).mul(float(1).sub(smoothstep(1.6, 2.3, q)));
          bSlope.assign(radial.mul(dDepth).mul(inside).add(tilt.mul(plate)));
          bAlb.assign(float(1).sub(inside.mul(smoothstep(0.95, 0.3, q)).mul(0.12)).mul(float(1).sub(crack.mul(0.4)))
            .add(plate.mul(0.14)).add(edge.mul(0.3)).add(front.mul(0.06)));
          bVis.assign(float(1).sub(inside.mul(smoothstep(1.0, 0.4, q)).mul(0.22)).add(plate.mul(0.12)).add(front.mul(0.08)));
          // the lamp comes in low: the wall on its side throws its shadow over the floor, the far wall takes it
          bLamp.assign(float(1).sub(float(1).sub(smoothstep(0.86, 0.98, q)).mul(smoothstep(-0.35, 0.25, dot(radial, lampXZ).mul(q).add(q.sub(0.7).mul(0.5)))).mul(0.85)).mul(plate.mul(0.6).add(1)));
        });
      }
      });
      // the lumps: one cell in so many holds one, many in the kicked-out band either side of the trail
      const band = float(1).sub(smoothstep(0.35, 0.75, abs(across))).mul(step(-0.2, dot(xz.sub(tA), tD))).mul(step(dot(xz.sub(tA), tD), tL + 0.2));
      const lc = xz.div(0.11).toVar();
      const lid = floor(lc);
      const lr = cellRand(lid, float(53)).toVar();
      const lo = lc.sub(lid).sub(lr.xy.mul(0.5).add(0.25)).mul(0.11).toVar(); // metres from its centre
      const lrad = lr.z.mul(lr.z).mul(0.035).add(0.014);
      const lth = atan(lo.y, lo.x);
      const ld = length(lo).div(lrad.mul(sin(lth.mul(3).add(lr.w.mul(6.28))).mul(0.18).add(sin(lth.mul(5).add(lr.x.mul(6.28))).mul(0.1)).add(1))).toVar();
      const has = step(fract(lr.w.mul(17.3).add(lr.x.mul(5.1))), mix(float(0.012), float(0.3), band).mul(float(1).sub(smoothstep(1.15, 0.9, bestQ)))).mul(lumpSeen);
      const lump = float(1).sub(smoothstep(0.85, 1.0, ld)).mul(has).toVar();
      const foot = smoothstep(0.95, 1.05, ld).mul(float(1).sub(smoothstep(1.05, 1.5, ld))).mul(has);
      // (a lump is a broken bit of crust: a flat plate lying tilted, its edge rounded off)
      const lt = vec2(lr.x.sub(0.5), fract(lr.y.mul(7.7)).sub(0.5)).mul(0.35);
      mSlope.assign(bSlope.mul(holeSeen).add(lt.add(lo.div(max(length(lo), 1e-4)).mul(smoothstep(0.55, 1.0, ld).mul(1.4))).mul(lump)));
      mAlb.assign(mix(float(1), bAlb, holeSeen).mul(float(1).add(lump.mul(0.6)).sub(foot.mul(0.06))));
      mVis.assign(mix(float(1), bVis, holeSeen).mul(float(1).add(lump.mul(0.1)).sub(foot.mul(0.15))));
      // (what stands proud, a lump or a plate, stands up into the lamp's low light: its top takes more of it)
      mLamp.assign(mix(float(1), bLamp, holeSeen).mul(lump.mul(0.8).add(1)));
    });
    // ... and past where a hole is drawn, the trail as it reads from further off: two lines of pits, each pace a pit
    // in shade with its rim of broken crust, averaged over the pixel (the holes' own mean, a little darker and less of
    // the sky), so from the orbit his walk to the pine and back is a line in the snow
    const tRel = xz.sub(tA).toVar();
    const tAl = dot(tRel, tD).toVar();
    const tAc = dot(tRel, tP).toVar();
    const tW = fwidth(tAc).add(0.02).toVar();
    const tLine = (o: number) => float(1).sub(smoothstep(float(0.1).sub(tW.mul(0.5)), float(0.2).add(tW), abs(tAc.sub(o))));
    const tIn = smoothstep(-0.25, 0.25, tAl).mul(float(1).sub(smoothstep(tL - 0.1, tL + 0.35, tAl)));
    // (the paces themselves while a pace is several pixels; their mean beyond)
    const tPace = float(1).sub(smoothstep(0.06, 0.14, pixMin));
    const tDots = mix(float(0.75), float(0.5).add(float(0.5).mul(sin(tAl.mul(6.2832 / PACE)))), tPace);
    const trailFar = max(tLine(0.24), tLine(-0.24)).mul(tIn).mul(smoothstep(0.006, 0.015, pixMin)).mul(land).mul(tDots).toVar();
    mAlb.mulAssign(float(1).sub(trailFar.mul(0.1)));
    mVis.mulAssign(float(1).sub(trailFar.mul(0.22)));
    // ---- the crust's lenses: the cover's crisp white lenses round the pine's foot and across its foreground. The
    // wind's glazed crust lies bare in lens-shaped plates along the wind, a hand to a stride long and a centimetre
    // or two proud, paler and bluer than the snow round them (ground-light.ts takes `crust` toward the cover's
    // brightest white, 138, 176, 221, and gives it the crust's sheen), each with a rim that falls away: lit on the
    // side toward the light, a hairline of shade on the other. Two sizes, each one lens or none to a cell of a grid
    // in the wind's frame; more where the wind worked the snow hard (the carving's own measure) and along his trail.
    // Their edges are a pixel wide; where a lens is under a few pixels across it is drawn as its mean, so nothing
    // crawls in orbit.
    const worked = clamp(form.z, 0, 1).toVar();
    const nearTrail = float(1).sub(smoothstep(0.4, 1.6, abs(dot(xz.sub(tA), tP)))).mul(step(-1.0, dot(xz.sub(tA), tD))).mul(step(dot(xz.sub(tA), tD), tL + 1.0));
    // (they lie in clusters where the wind bared the crust, sparse between: the wind's field over the slab and its tile)
    const clusters = smoothstep(0.38, 0.72, fld.x.mul(0.55).add(t1.w.mul(0.45))).mul(1.6).add(0.15).toVar();
    const nearPine = float(1).sub(smoothstep(1.2, 5.5, length(toPine))).toVar();
    const lensK = float(0).toVar();
    const lensSlope = vec2(0).toVar();
    const lensMean = float(0).toVar();
    const lensSet = (cellA: number, cellC: number, salt: number, base: number, nearPx: number, farPx: number) => {
      const density = clamp(worked.mul(1.1).add(0.35).mul(base).mul(clusters).add(nearTrail.mul(0.45)).add(nearPine.mul(0.45)), 0, 0.85).mul(land);
      const seen = float(1).sub(smoothstep(nearPx, farPx, pixMin)).toVar();
      // (about an eighth of a cell's area is lens where one lies; beyond the crisp range that is what a pixel holds)
      lensMean.addAssign(density.mul(0.12).mul(seen.oneMinus()));
      if (!GAB.has('lens')) If(seen.greaterThan(0).and(landGate), () => {
        const c = vec2(along.div(cellA), across.div(cellC)).toVar();
        const id = floor(c);
        const r = cellRand(id, float(salt)).toVar();
        const m0 = vec2(c.x.sub(id.x).sub(r.x.mul(0.5).add(0.25)).mul(cellA), c.y.sub(id.y).sub(r.y.mul(0.5).add(0.25)).mul(cellC));
        // (each turned off the wind by up to about 20 degrees, its own way)
        const ang = fract(r.y.mul(31.7).add(r.z.mul(7.1))).sub(0.5).mul(0.7);
        const ca = ang.cos().toVar();
        const sa = ang.sin().toVar();
        const m = vec2(m0.x.mul(ca).add(m0.y.mul(sa)), m0.y.mul(ca).sub(m0.x.mul(sa))).toVar();
        const hx = r.z.mul(0.22).add(0.16).mul(cellA).toVar();
        const hy = r.w.mul(0.12).add(0.1).mul(cellC).toVar();
        const u = m.x.div(hx).toVar();
        // a vesica, pointed at both ends, its outline a little ragged
        const wob = sin(u.mul(9).add(r.x.mul(40))).mul(0.08).add(sin(u.mul(23).add(r.y.mul(40))).mul(0.04)).add(1);
        const edgeM = max(abs(m.y).sub(hy.mul(max(float(1).sub(u.mul(u)), 0)).mul(wob)), abs(u).sub(1).mul(hx)).toVar();
        const on = step(fract(r.x.mul(13.7).add(r.w.mul(5.3))), density).mul(seen).toVar();
        const aa = max(pixMin.mul(0.6), fwidth(edgeM).mul(0.7)).toVar();
        const inside = float(1).sub(smoothstep(aa.negate(), aa, edgeM)).mul(on);
        // the rim, outside the outline and a pixel or a centimetre and a half wide: it falls away outward
        const rimW = max(aa.mul(2.2), 0.015);
        const rim = smoothstep(aa.negate().mul(0.5), aa, edgeM).mul(float(1).sub(smoothstep(rimW.mul(0.5), rimW, edgeM))).mul(on);
        const outL = normalize(vec2(m.x.div(hx.mul(hx)), m.y.div(hy.mul(hy))).add(vec2(1e-5, 0)));
        const outW = vec2(outL.x.mul(ca).sub(outL.y.mul(sa)), outL.y.mul(ca).add(outL.x.mul(sa)));
        const outWorld = vec2(outW.x.mul(w.x).sub(outW.y.mul(w.y)), outW.x.mul(w.y).add(outW.y.mul(w.x)));
        lensK.assign(max(lensK, inside));
        lensSlope.addAssign(outWorld.mul(rim.mul(-0.5)));
      });
    };
    lensSet(1.3, 0.62, 61, 0.3, 0.012, 0.03);
    lensSet(2.3, 1.05, 67, 0.12, 0.03, 0.075);
    const nLandH = normalize(nLand.add(vec3(mSlope.x.add(lensSlope.x).negate(), 0, mSlope.y.add(lensSlope.y).negate())));
    const albedoLand = exp(det.z.mul(GRAIN_GAIN)).mul(mAlb).mul(lensK.mul(1.0).add(lensMean.mul(1.0)).add(1));

    // ---- the snow lying on the lake (its depth, the slot and its cover are worked out above) ----
    // thin snow is grey with the ice under it; packed, it is the land's white
    const thick = smoothstep(0.004, 0.04, dl);
    // sastrugi in the packed fields: the wind's tile as relief, ridged down the wind
    const sas = lk.z.mul(smoothstep(0.012, 0.03, dl)).mul(near);
    const lakeSlope = g1.mul(0.05).add(g2.mul(0.012)).mul(sas).add(slope.mul(LAKE_GRAIN));
    const nLake = normalize(vec3(ng.x.div(ng.y).sub(lakeSlope.x), 1, ng.z.div(ng.y).sub(lakeSlope.y)));
    const albedoLake = mix(float(0.75), float(1.1), thick).mul(t2.w.sub(0.5).mul(0.08).add(1));

    const nSnow = normalize(mix(nLake, nLandH, land)).toVar();
    const cover = mix(lakeCover, 1, land).toVar();

    // (a headlamp aimed at the fork: the pine's own beam (tree-look.ts lampOn), a core of about 7 degrees with a
    // soft edge to 26 and a faint flood. On the snow the core comes down only toward the trunk's foot, so its pool is
    // a long tongue from a few metres before the tree to the foot and past it; at his feet only the flood)
    const onAxis = dot(lDir.negate(), v3(lampAxis)).toVar();
    // (the flood is a headlamp's: forward, to about 50 degrees off the axis, so the snow under his boots is not in it)
    const beam = smoothstep(0.93, 0.995, onAxis).mul(BEAM_CORE).add(smoothstep(FLOOD_FROM, FLOOD_FULL, onAxis).mul(BEAM_FLOOD));
    // (it comes in low, so it finds the crust's relief the high aurora does not: a face toward it bright, one turned
    // away left to the aurora's green, as at his feet in the cover)
    const nLampN = normalize(nSnow.add(vec3(slope.x.negate(), 0, slope.y.negate()).mul(LAMP_RELIEF).mul(land)));
    // (snow lit at grazing throws much of it back the way it came: seen from beside the lamp, as his camera saw it,
    // level snow far down the beam is brighter than a matt surface would be; seen from anywhere else it is not)
    const nl = clamp(dot(nLampN, lDir).mul(1.1).add(0.02), 0, 1);
    const retro = smoothstep(0.985, 0.999, dot(view, lDir));
    const lampE = beam.mul(mLamp).mul(LAMP_POWER).div(dLamp.mul(dLamp).add(1)).mul(smoothstep(22, 13, dLamp))
      .mul(nl.mul(float(1).add(nl.oneMinus().mul(2.2).add(0.8).mul(retro)))).toVar();

    // glints: facets fixed to the snow, a few pixels each whatever the distance, most cells empty
    const cell = 0.0042;
    const lod = log2(max(pixMin.mul(2.3 / cell), 1));
    const l0 = floor(lod);
    const lf = lod.sub(l0);
    const sA = exp2(l0).mul(cell);
    const gone = float(1).sub(smoothstep(0.004, 0.016, pixMin)).mul(near).mul(cover);
    // (laid in the inset's frame on a grown cut's outer ground, as the inset's own are: the same facets either side of
    // its border, and numbers small enough that a pixel's place in its cell is not rounded to a row of them)
    const xzG = O ? xz.sub(vec2(O.at[0], O.at[1])) : xz;
    const facet = (sz: N, salt: number) => {
      const cuv = xzG.div(sz);
      const id = floor(cuv);
      const r = cellRand(id, float(salt)).toVar();
      const tilt = r.xy.sub(0.5).mul(2.2);
      const at = r.zw.sub(0.5).mul(0.4).add(0.5);
      // (one cell in six holds a facet)
      const here = step(0.83, fract(r.x.mul(7.31).add(r.w.mul(3.17))));
      const spot = float(1).sub(smoothstep(0.18, 0.4, length(cuv.sub(id).sub(at)))).mul(here);
      return { n: normalize(nSnow.add(vec3(tilt.x, 0, tilt.y))).toVar(), k: spot };
    };
    const fa = facet(sA, 1);
    const fb = facet(sA.mul(2), 2);

    // ---- the ice (ice.ts), on the lake only ----
    const ice = iceSurface(terrain, O ? outerIceFields(terrain) : iceFields(terrain), { xz, uvI: R.uvI, near, view, fld, t1, t2, g1, g2, click, dX, dY, gate: lakeGate.and(iceShows) });

    let albedo: N = mix(albedoLake, albedoLand, land);
    let dark: N = float(0);
    let darkColour: N = float(0.2);
    if (fells) {
      // ---- the far fells (where the cut squeezes the ground): birch low down, scoured rock on the steep faces ----
      const farLand = float(1).sub(smoothstep(0.06, 0.4, R.scale)).mul(land).toVar();
      // Everything here is told by the real ground (its height above the lake, how far off it is, where the DEM's
      // slope is too steep to hold snow: the raster's snow depth is thin there), never by the slab's own slopes.
      const bearing = atan(toPine.y, toPine.x);
      const gully = mx_noise_float(vec2(bearing.mul(230), R.elev.mul(0.0055))).toVar();
      const rib = mx_noise_float(vec2(bearing.mul(560).add(7.3), R.elev.mul(0.014))).toVar();
      const patch = mx_noise_float(xz.mul(0.42).add(11.0)).toVar();
      const reach = float(1).sub(smoothstep(0.014, 0.075, R.scale.mul(exp(patch.mul(1.5).add(form.w.sub(0.5).mul(1.2))))));
      const treeline = float(1).sub(smoothstep(190, 330, R.elev.add(gully.mul(36)).add(patch.mul(75)).add(form.w.sub(0.5).mul(90))));
      const lower = smoothstep(18, 110, R.elev).mul(0.5).add(0.5);
      const wood = reach.mul(treeline).mul(lower).mul(smoothstep(0.4, 2.4, R.shore.add(form.w.sub(0.5).mul(1.6))));
      const fgrain = t2.w.mul(0.55).add(t1.w.mul(0.45)).sub(0.5);
      const forest = smoothstep(0.42, 0.56, wood.add(fgrain.mul(0.5)).add(rib.mul(0.08))).mul(0.92);
      const bare = float(1).sub(smoothstep(0.13, 0.36, R.depth));
      const rock = smoothstep(0.42, 0.62, bare.add(rib.mul(0.3)).add(gully.mul(0.22))).mul(float(1).sub(forest)).mul(0.85);
      // from down on the snow field the fells are a low dark line under the sky; from the orbit their snow is lit
      const fromBelow = float(1).sub(smoothstep(7, 15, cameraPosition.y)).mul(0.88);
      dark = max(max(forest, rock), fromBelow).mul(farLand).toVar();
      darkColour = mix(float(0.15).add(fgrain.mul(0.05)), float(0.3).add(rib.mul(0.06)), rock.mul(float(1).sub(forest))).toVar();
      albedo = albedo.add(farLand.mul(smoothstep(150, 520, R.elev).mul(0.16).add(gully.mul(0.1)).add(rib.mul(0.05))));
    }

    return {
      nSnow, albedo: albedo.toVar(), tint: grazeTint(mix(v3(LAKE_TINT), v3(SNOW_TINT), land), nSnow, view), cover, crust: mix(sas.mul(0.6).add(0.3), max(lensK, lensMean), land), ice, view,
      vis: mix(float(1), visForm.mul(mVis).mul(lensK.mul(0.08).add(1)), land), lamp: lampE, lampDir: lDir,
      facetA: fa.n, facetB: fb.n, glintA: fa.k.mul(lf.oneMinus()).mul(gone).toVar(), glintB: fb.k.mul(lf).mul(gone).toVar(),
      dark, darkColour,
    };
  };

  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.setupLightingModel = () => new TopLight(surface, LOOKS[look], env);
  liveTops.add(mat);
  mat.addEventListener('dispose', () => liveTops.delete(mat));
  return mat;
}

// The section's colours, as they should show (the faces carry their own light: ground-light.ts FaceLight).
const SEC = {
  snow: shown(176, 200, 210),
  snowDeep: shown(126, 156, 172),
  rim: shown(226, 244, 248),
  peat: shown(40, 31, 25),
  peatLight: shown(74, 57, 43),
  peatFibre: shown(96, 72, 50),
  silt: shown(62, 64, 62),
  // the till's matrix: grey-brown clay, greyer silt, sand in lenses, damp bands, a little iron at their edges
  clay: shown(106, 94, 81),
  clayGrey: shown(98, 95, 88),
  sand: shown(142, 124, 97),
  damp: shown(63, 54, 46),
  rust: shown(121, 82, 52),
  tillFoot: shown(58, 53, 49),
  // its stones: grey gneiss, pale quartzite, dark amphibolite, a rusty sandstone, a green-grey schist
  gneiss: shown(121, 117, 110),
  quartzite: shown(164, 157, 144),
  amphibolite: shown(60, 61, 64),
  sandstone: shown(131, 100, 76),
  schist: shown(98, 106, 95),
  rock: shown(84, 75, 68),
  rockLight: shown(138, 125, 108),
  rockDark: shown(46, 41, 38),
};

/** The cut faces: a drawn section of what the slab is cut through. Everything from the place and the rasters. */
export function cutFaceMaterial(terrain: Terrain, _env: Env): THREE.Material {
  const O = terrain.outer ?? null;
  const S = shared(O ? O.inset : terrain);
  const size = terrain.size;
  const half = size / 2;
  const foot = terrain.depth;
  // the till's grain: a tile about 5 m across, a whole number of them round the slab (so the last corner joins);
  // laid again finer, and again coarser and turned, each still a whole number round
  if (!S.till) {
    S.till = reliefTexture({ n: 512, data: tillGrain(512), grad: 1 }, true);
    S.till.anisotropy = 2; // (the faces are seen nearly square on or not at all)
  }
  const tillTex = S.till;
  const tiles = Math.round((4 * size) / 5);
  const tileM = (4 * size) / tiles;
  const k2 = Math.round(tiles * 2.625) / tiles;
  const k3 = Math.round(tiles * 0.4167) / tiles;

  const surface = () => {
    const p = positionWorld;
    const nf = normalWorldGeometry;
    const xz = p.xz.toVar();
    const y = p.y.toVar();
    const R: N = O ? outerRasters(O, xz) : rasters(terrain, xz);
    const top = (O ? (R as N).top : texture(terrain.heightTex, R.uvM).x).toVar();
    const landK = smoothstep(-0.25, 0.25, R.shore).toVar();
    const farK = float(1).sub(smoothstep(0.1, 0.5, R.scale)).toVar();
    // metres along the faces, continuous round the four corners (back, right, front, left)
    const q = select(nf.z.lessThan(-0.5), p.x.add(half), select(nf.x.greaterThan(0.5), p.z.add(half + size), select(nf.z.greaterThan(0.5), float(half + 2 * size).sub(p.x), float(half + 3 * size).sub(p.z)))).toVar();
    const aa = fwidth(y).mul(0.75).add(0.0015).toVar();

    // slow fields along the face (of the place, so they meet at the corners)
    const w1 = mx_noise_float(xz.mul(0.33).add(3.1)).toVar();
    const w2 = mx_noise_float(xz.mul(1.25).add(17.0)).toVar();
    const w3 = mx_noise_float(vec2(q.mul(4.2), y.mul(4.2))).toVar();

    // the mineral ground: under the land's snowpack; under the lake it falls away from the shore
    const pack = clamp(R.depth, 0.3, 0.7).add(w2.mul(0.05)).mul(mix(float(1), float(0.4), farK));
    const yLand = max(top.sub(pack), 0.0);
    const yBed = max(float(-0.03).add(min(R.shore, 0).mul(0.12)).add(w1.mul(0.24).add(w2.mul(0.08)).mul(smoothstep(0, -4, R.shore))), -(foot - 0.6));
    const yG = mix(yBed, yLand, landK).add(w3.mul(0.012)).toVar();
    const under = yG.sub(y).toVar(); // metres below the ground's surface
    const isGround = float(1).sub(smoothstep(aa.negate(), aa, under.negate())).toVar();
    const down = top.sub(y).toVar(); // metres below the top

    // --- snow: the pack in layers (wind slabs, a crust or two, coarse grey hoar at its base) ---
    // (each part of the section is worked out only where it has weight: the snow above the ground and the lake's
    // level, the lake's ice and water under that level, the bedrock where it comes up, the till's matrix and stones
    // where the till or the bed's cobbles show, the peat's frost in the peat; none of them takes a derivative)
    const snowShows = under.lessThan(aa).and(y.greaterThan(aa.negate())).toVar();
    const lay = float(0).toVar();
    If(snowShows, () => {
      lay.assign(mx_noise_float(vec2(q.mul(0.9), down.mul(34).add(w2.mul(1.5)))));
    });
    const thick = max(top.sub(yG), 0.02);
    const rel = down.div(thick);
    const crusts = float(1).sub(smoothstep(0.006, 0.014, abs(rel.sub(0.36).add(w2.mul(0.06))).mul(thick)))
      .add(float(1).sub(smoothstep(0.005, 0.012, abs(rel.sub(0.63).add(w1.mul(0.08))).mul(thick))));
    const hoar = smoothstep(0.78, 0.97, rel);
    let snow = mix(v3(SEC.snow), v3(SEC.snowDeep), clamp(rel.mul(0.8).add(lay.mul(0.22)), 0, 1));
    snow = snow.mul(float(1).sub(crusts.mul(0.2))).mul(float(1).sub(hoar.mul(w3.mul(0.25).add(0.3))));
    // --- the lake's ice and the water under it (ice.ts) ---
    const secPx = max(max(fwidth(q), fwidth(y)), 1e-5).toVar();
    const sec = iceSection(O ? outerIceFields(terrain) : iceFields(terrain), { p: vec3(p.x, y, p.z), nf, view: normalize(cameraPosition.sub(p)), q, w3, aa, px: secPx, gate: y.lessThan(aa).and(under.lessThan(aa)) });
    // --- the ground: peat and frozen soil over glacial till; bedrock under the far fells ---
    // The till is what the ice left: clay, silt, sand and stones of every size, unsorted. Its matrix and its
    // pockets are fields of the place in three dimensions, so the four corners join; its stones go by the metres
    // along the faces, each from its cell's own numbers; what is finer than a stone comes from the grain tile,
    // mipmapped, so the grit is sharp near and still far.
    const P3 = vec3(p.x, y, p.z).toVar();
    const guv = vec2(q, y).div(tileM).toVar();
    const g1 = texture(tillTex, guv).toVar();
    const g2 = texture(tillTex, guv.mul(k2).add(vec2(0.37, 0.61))).toVar();
    const g3 = texture(tillTex, vec2(guv.y, guv.x).mul(k3).add(vec2(0.23, 0))).toVar();
    // The section is the shore's own (snowpack, peat, till with its stones) all the way out. Bedrock comes up
    // under the fells only: the till over it is deeper than the slab under the flats, and thins to under a metre
    // on the fells, with a weathered, uneven top.
    // (told by the ground's own height at the cut, which has no steps: the rock's top dives under the slab's foot
    // where a fell runs down to the flats or the lake, and no line stands where one material gives way to the other)
    // (its top is the ground's own relief, deepened: under a valley in the rim the till is thicker, never a pocket with walls)
    // (which of the ground's parts show here: the bedrock where it comes up; the till where neither the rock nor the
    // peat covers it; the bed's cobbles along the lake's bed, which stand into the water)
    const fellK = smoothstep(2.3, 4.4, top).mul(farK).toVar();
    const mantle = mix(float(foot + 3), w1.mul(0.3).add(w2.mul(0.12)).add(0.8).add(max(float(4.4).sub(top), 0).mul(1.3)), farK);
    const inRock = smoothstep(-0.03, 0.03, under.sub(mantle).add(w3.mul(0.05))).toVar();
    const peatT = mix(float(0.16), w1.mul(0.24).add(w2.mul(0.16)).add(0.66), landK);
    const rag = g1.a.sub(0.5).mul(0.3).add(g3.a.sub(0.5).mul(0.34)).add(w3.mul(0.05)).mul(mix(float(0.3), float(1), landK));
    const inPeat = float(1).sub(smoothstep(peatT.sub(0.015), peatT.add(0.015), under.add(rag))).toVar();
    const peatW = inPeat.mul(float(1).sub(fellK.mul(0.5))).toVar();
    const wet = float(1).sub(landK).mul(float(1).sub(farK)).toVar();
    const inGround = isGround.greaterThan(0).toVar();
    const tillShows = inGround.and(inRock.lessThan(1)).and(peatW.lessThan(1)).toVar();
    const cobWhere = wet.greaterThan(0.004).and(abs(under.sub(0.2)).lessThan(0.6)).toVar();
    // the beds' own height: tilted and wandering, never level
    const dipY = float(0).toVar();
    // stony pockets and clean patches
    const pocket = float(0).toVar();
    // (two fields from one lattice: the clay's patches, and a second say in where the stones lie)
    const patch = vec3(0).toVar();
    // sand in lenses along the beds; damp bands, darker, broken, with iron at their edges
    // (one field lying along the beds: sand where it runs high, damp where it runs low, so the two never cross)
    const bedF = float(0).toVar();
    If(tillShows.or(cobWhere), () => {
      dipY.assign(y.add(mx_noise_float(xz.mul(0.085).add(vec2(3.3, 9.1))).mul(1.3)).add(w1.mul(0.35)));
      pocket.assign(mx_noise_float(vec3(p.x.mul(0.17), dipY.mul(0.42), p.z.mul(0.17)).add(vec3(31, 7, 13))));
      patch.assign(mx_noise_vec3(P3.mul(0.55).add(vec3(5, 19, 44))));
      bedF.assign(mx_noise_float(vec3(p.x.mul(0.36), dipY.mul(1.7), p.z.mul(0.36)).add(vec3(21, 0, 5))));
    });
    const pocket2 = patch.y;
    const m1 = patch.x;
    const mottle = m1.mul(0.5).add(g3.a.sub(0.5).mul(1.3)).add(g1.a.sub(0.5).mul(0.7)).toVar();
    const lensK = smoothstep(0.38, 0.54, bedF.add(g1.a.sub(0.5).mul(0.45)).add(g3.a.sub(0.5).mul(0.3)).add(min(pocket2.mul(0.5).sub(m1.mul(0.35)), 0.06))).toVar();
    const dampF = bedF.negate().add(g3.a.sub(0.5).mul(0.7)).add(g1.a.sub(0.5).mul(0.35)).add(m1.mul(0.15)).toVar();
    const dampK = smoothstep(0.3, 0.62, dampF).mul(float(1).sub(lensK)).toVar();
    const rustK = smoothstep(0.14, 0.3, dampF).mul(float(1).sub(smoothstep(0.3, 0.5, dampF))).mul(float(1).sub(lensK));
    let matrix: N = mix(v3(SEC.clayGrey), v3(SEC.clay), smoothstep(-0.3, 0.25, m1.add(pocket2.mul(0.7))));
    matrix = matrix.mul(mottle.mul(0.3).add(1));
    matrix = mix(matrix, v3(SEC.sand).mul(g1.a.mul(0.3).add(0.85)), lensK.mul(0.4));
    matrix = mix(matrix, v3(SEC.rust), rustK.mul(0.3));
    matrix = mix(matrix, v3(SEC.damp).mul(mottle.mul(0.2).add(1)), dampK.mul(0.5));
    // grit and pebbles in it, thick in the pockets, thin in the sand
    const stony = clamp(pocket.mul(2.2).add(0.5), 0.12, 1).mul(float(1).sub(lensK.mul(0.75))).toVar();
    matrix = matrix.mul(g1.r.mul(0.34).add(0.83)).mul(g2.r.mul(0.24).add(0.88))
      .mul(mix(float(1), g1.g.mul(2), stony)).mul(mix(float(1), g2.g.mul(2), stony.mul(0.7).add(0.2))).toVar();

    // Stones: at most one to a cell of a grid along the face, most cells empty outside the pockets. Each is its
    // own shape, a few flats cut round a centre and rounded by its own amount (angular to river-worn), turned and
    // drawn out by its own numbers; it stands a little proud of the face, lit from the upper left (the faces are
    // read from outside, where the metres along them run to the left), with its shadow in the matrix under it.
    const facePx = max(min(fwidth(q), 0.25), fwidth(y)).toVar(); // metres of the face to a pixel
    const stoneLayer = (uv: N, cell: number, salt: number, share: N, flats: number, r0 = 0.08, r1 = 0.2, even = false, cy0 = 0.25, cy1 = 0.75, row: number | null = null, where: N = null) => {
      const wrapN = Math.round((4 * size) / cell);
      const cs = (4 * size) / wrapN;
      const c = uv.div(cs);
      // a stone and its shadow reach at most 0.75 of a cell from its centre, so only the four cells nearest can touch a point
      const id0 = floor(c.sub(0.5)).toVar();
      const f = c.sub(id0).toVar();
      const shareV = float(share).toVar();
      const best4 = float(6561).toVar(); // the fourth power of the distance to the nearest stone, in its radii
      const who = vec4(0).toVar();
      const who2 = vec4(0).toVar();
      const loc = vec2(0).toVar(); // the point in the stone's own frame, in its radii
      const out = vec2(0, 1).toVar(); // which way its side faces here, along the face
      const radB = float(1).toVar();
      const cells = () => {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const id = id0.add(vec2(dx, dy)).toVar();
          const r = cellRand(vec2(id.x.sub(floor(id.x.div(wrapN)).mul(wrapN)), id.y), float(salt)).toVar();
          // (four more numbers for the cell, stirred from the first four)
          const r2 = fract(r.wzyx.mul(vec4(17.31, 23.17, 29.53, 31.71)).add(r.yxwz.mul(7.13))).toVar();
          const o = f.sub(vec2(dx, dy)).sub(vec2(r.x.mul(0.5).add(0.25), r.y.mul(cy1 - cy0).add(cy0))).toVar();
          const rad = (even ? r.z : r.z.mul(r.z)).mul(r1).add(r0).toVar(); // of a cell: most small, a few large (or evenly between)
          // most cells hold no stone, and most points are nowhere near their cell's: the stone is only worked out
          // within 2.4 of its radii (its body reaches 2.1 at the most, its shadow is gone by there)
          let near: N = fract(r.z.mul(13.7).add(r2.y)).lessThan(shareV).and(dot(o, o).lessThan(rad.mul(rad).mul(5.76)));
          if (row !== null) near = near.and(abs(id.y.sub(row)).lessThan(0.5));
          If(near, () => {
            // its lie: turned up to 52 degrees either way; drawn out along its own axis, the same area
            const lie: N = normalize(vec2(1, r.w.sub(0.5).mul(2.6)));
            const co: N = lie.x;
            const si: N = lie.y;
            const sx = r2.x.mul(r2.x).mul(0.37).add(1.03);
            const e = vec2(o.x.mul(co).add(o.y.mul(si)).div(sx), o.y.mul(co).sub(o.x.mul(si)).mul(sx)).div(rad).toVar();
            // the flats joined by a 4-norm (worn round) or an 8-norm (angular), by the stone's own number
            let a4: N = float(0);
            let a8: N = float(0);
            let g: N = vec2(0);
            for (let i = 0; i < flats; i++) {
              const hi = fract(r2.y.mul(13.7 + 9.1 * i).add(r2.z.mul(5.3 + 3.9 * i)));
              // (the flats face evenly round the stone's own frame, each turned a little by its own number)
              const a0 = (i * 6.2832) / flats + salt * 0.7;
              const n = vec2(Math.cos(a0), Math.sin(a0)).add(vec2(-Math.sin(a0), Math.cos(a0)).mul(hi.sub(0.5).mul(0.6)));
              const rho = fract(hi.mul(7.7).add(r.x)).mul(0.45).add(0.55);
              const di = max(dot(e, n).div(rho), 0);
              const d2 = di.mul(di);
              const d4 = d2.mul(d2);
              a4 = a4.add(d4);
              a8 = a8.add(d4.mul(d4));
              g = g.add(n.mul(mix(d2, d4.mul(d2), r2.w).mul(di).div(rho)));
            }
            const d = mix(a4, sqrt(a8), r2.w).toVar();
            const gv = g.toVar();
            If(d.lessThan(best4), () => {
              best4.assign(d);
              who.assign(r);
              who2.assign(r2);
              loc.assign(e);
              out.assign(vec2(co.mul(gv.x).div(sx).sub(si.mul(gv.y).mul(sx)), si.mul(gv.x).div(sx).add(co.mul(gv.y).mul(sx))));
              radB.assign(rad);
            });
          });
        }
      }
      };
      // (a layer that only lies in one place is not looked for anywhere else)
      if (where) If(where, cells); else cells();
      const best = sqrt(sqrt(best4)).toVar();
      const edge = min(facePx.mul(1.1).div(radB.mul(cs)), 0.6); // a pixel, in the stone's radii
      const inside = float(1).sub(smoothstep(float(1).sub(edge), 1, best));
      const side = out.div(max(length(out), 1e-5));
      // a flat cut top, rounded shoulders
      const nrm = normalize(vec3(side.mul(smoothstep(0.55, 1, best).mul(1.0)), 1));
      const lit = clamp(dot(nrm, vec3(0.497, 0.745, 0.447)), 0, 1).div(0.447);
      const shade = clamp(lit.mul(0.5).add(0.5), 0.45, 1.4);
      const away = clamp(dot(side, vec2(-0.555, -0.832)).mul(0.5).add(0.5), 0, 1);
      const seat = float(1).sub(exp(max(best.sub(1), 0).mul(-5.5)).mul(away.mul(0.8).add(0.2)).mul(0.52));
      // which rock, its own lightness, its foliation, a vein across a few
      const t = who2.x;
      let rockC: N = mix(v3(SEC.gneiss), v3(SEC.quartzite), step(0.42, t));
      rockC = mix(rockC, v3(SEC.amphibolite), step(0.56, t));
      rockC = mix(rockC, v3(SEC.sandstone), step(0.76, t));
      rockC = mix(rockC, v3(SEC.schist), step(0.9, t));
      const fdir = normalize(who2.yz.sub(0.5).add(0.003));
      const fol = sin(dot(loc, fdir).mul(who2.z.mul(7).add(5)).add(who.y.mul(40))).mul(0.1).mul(float(1).sub(step(0.56, t)));
      const vein = float(1).sub(smoothstep(0.03, 0.1, abs(dot(loc, vec2(fdir.y, fdir.x.negate())).sub(who.x.sub(0.5))))).mul(step(0.72, who2.w));
      // (and a dark crack through a few others; every stone's face mottled and speckled by the grain where it lies)
      const crack = float(1).sub(smoothstep(0.02, 0.07, abs(dot(loc, fdir).sub(who.y.sub(0.5).mul(0.8))))).mul(step(who2.w, 0.3));
      const colour = mix(rockC.mul(who.x.mul(0.36).add(0.82)).mul(fol.add(1)), v3(SEC.quartzite), vein.mul(0.45))
        .mul(shade).mul(g2.r.mul(0.44).add(0.78)).mul(g2.a.mul(0.5).add(0.75)).mul(float(1).sub(crack.mul(0.4)));
      return { inside, seat, colour };
    };
    const wq = vec2(m1, pocket2).mul(0.25); // (the cells pushed about by fields already to hand, so no grid shows)
    const suv = vec2(q, y.add(40)).add(wq).toVar();
    const rich = pocket.add(pocket2.mul(0.4)).toVar();
    // boulders 0.3 to 0.6 m across, few and in the pockets; cobbles 0.09 to 0.3 m; small cobbles 0.04 to 0.13 m
    // (looked for only where the till shows)
    const big = stoneLayer(suv, 1.25, 3, smoothstep(-0.08, 0.22, rich).mul(0.62).add(0.1), 5, 0.12, 0.12, true, 0.25, 0.75, null, tillShows);
    const mid = stoneLayer(suv.add(vec2(0, 7.3)), 0.55, 5, smoothstep(-0.2, 0.2, rich).mul(0.85).add(0.09).mul(float(1).sub(lensK.mul(0.6))), 5, 0.08, 0.2, false, 0.25, 0.75, null, tillShows);
    const small = stoneLayer(suv.add(vec2(0, 3.1)), 0.24, 7, smoothstep(-0.22, 0.18, rich).mul(0.8).add(0.14).mul(float(1).sub(lensK.mul(0.5))), 4, 0.08, 0.2, false, 0.25, 0.75, null, tillShows);
    // (a stone in a bank carries a film of the matrix)
    const film = (c: N) => mix(c, matrix, 0.14);
    let till: N = mix(matrix.mul(small.seat), film(small.colour), small.inside);
    till = mix(till.mul(mid.seat), film(mid.colour), mid.inside);
    till = mix(till.mul(big.seat), film(big.colour), big.inside);
    till = till.mul(mix(float(0.72), float(1), smoothstep(-foot, -1.2, y.add(w1.mul(0.6)))));
    till = mix(till, v3(SEC.tillFoot), smoothstep(-foot + 2.2, -foot, y).mul(0.4));
    // the lake's bed is the same till, wet: darker and a little colder, with cobbles lying along its top
    const cob = stoneLayer(vec2(q, under.negate()), 0.45, 9, pocket2.mul(0.7).add(0.78), 5, 0.15, 0.17, false, 0.5, 0.8, -1, cobWhere);
    till = till.mul(mix(float(1), cob.seat, wet)).mul(mix(vec3(1), vec3(0.9, 0.93, 0.97), wet));

    // peat: dark, fibrous along its lie, humified in patches, with thin lenses of ice; its base ragged
    const fibre = g1.b.mul(0.55).add(g2.b.mul(0.45)).toVar();
    const fibreK = smoothstep(0.4, 0.66, fibre.add(g2.r.sub(0.5).mul(0.2)));
    let peat: N = mix(mix(v3(SEC.silt), v3(SEC.peat), landK), v3(SEC.peatLight), fibreK.mul(0.8));
    peat = mix(peat, v3(SEC.peatFibre), smoothstep(0.62, 0.76, fibre).mul(landK).mul(0.4));
    peat = peat.mul(g3.a.mul(0.5).add(0.7)).mul(g2.r.mul(0.2).add(0.9));
    const frostN = float(0).toVar();
    If(inGround.and(peatW.greaterThan(0)).and(landK.greaterThan(0)), () => {
      frostN.assign(mx_noise_float(vec2(q.mul(2.6).add(40), y.mul(27).add(w2.mul(3)).add(w3.mul(1.6)))));
    });
    const frost = smoothstep(0.5, 0.62, frostN.add(g1.a.sub(0.5).mul(0.5)));
    peat = mix(peat, v3(SEC.snowDeep), frost.mul(landK).mul(0.28));
    // bedrock, where it comes up under the fells
    const rock = vec3(0).toVar();
    If(inGround.and(inRock.greaterThan(0)).and(peatW.lessThan(1)), () => {
      const grit = mx_noise_float(vec2(q.mul(37), y.mul(37)));
      // bedrock: beds dipping gently, a few paler, jointed across
      const dip = y.add(q.mul(0.16)).add(w1.mul(0.25));
      const strata = mx_noise_float(vec2(q.mul(0.12), dip.mul(3.1))).mul(0.6).add(mx_noise_float(vec2(q.mul(0.4), dip.mul(11))).mul(0.4));
      // joints: steep, straight, unevenly spaced (the zero crossings of a field that only varies across them)
      const across = q.add(y.mul(0.32)).add(w3.mul(0.04));
      const joint = float(1).sub(smoothstep(0.0, 0.016, abs(mx_noise_float(vec2(across.mul(0.55), 3.7))))).mul(smoothstep(-0.2, 0.3, mx_noise_float(vec2(q.mul(0.3), y.mul(0.5).add(9)))));
      // (schist: brown-grey beds, a few pale bands of quartzite, dark partings along the bedding)
      const parting = float(1).sub(smoothstep(0.0, 0.05, abs(mx_noise_float(vec2(q.mul(0.09).add(5), dip.mul(5.2))))));
      const pale = smoothstep(0.34, 0.5, mx_noise_float(vec2(q.mul(0.07).add(21), dip.mul(1.7))));
      let rk: N = mix(v3(SEC.rock), v3(SEC.rockLight), clamp(smoothstep(0.05, 0.6, strata).mul(0.4).add(pale.mul(0.6)), 0, 1)).mul(grit.mul(0.14).add(1));
      rk = mix(rk, v3(SEC.rockDark), max(parting.mul(0.55), joint.mul(0.5))).mul(mix(float(0.7), float(1), smoothstep(-foot, 0.5, y)));
      rock.assign(rk);
    });
    const ground = mix(mix(till, rock, inRock), peat, peatW);

    // put together: ground under its surface; above it, snow over the lake's level and on the land, ice and water under it
    const aboveLake = smoothstep(aa.negate(), aa, y);
    const lake = sec.lake;
    let colour = mix(mix(lake, snow, aboveLake), ground, isGround);
    // the bright line where the land's snow meets the face (the lake has none: its snow-ice is the section's own, ice.ts)
    const snowRim = float(1).sub(smoothstep(0.02, 0.05, down)).mul(float(1).sub(isGround));
    colour = mix(colour, v3(SEC.rim), snowRim.mul(landK));
    // the bed's cobbles, wet, some standing a little proud of it into the water
    colour = mix(colour, mix(cob.colour, matrix, 0.14).mul(vec3(0.74, 0.78, 0.84)), cob.inside.mul(wet));
    return { colour: colour.toVar(), normal: nf };
  };

  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.setupLightingModel = () => new FaceLight(surface);
  return mat;
}

/** The plinth: matt and near black; its top's outer edge and the head of its sides catch a little of the sky. */
function plinthMaterial(env: Env, halfW: number, yTop: number): THREE.Material {
  const mat = new THREE.MeshBasicNodeMaterial();
  const p = positionWorld;
  const n = normalWorldGeometry;
  const sky = vec3(env.uSkyLight as N); // (a colour uniform is a vec3 in the shader; vec3()'s typing wants it told)
  // the sky's hue, and its strength only loosely (the edge is a line of light, not a measure of it)
  const hue = mix(sky.div(max(luminance(sky), 1e-4)), vec3(0.8, 1, 1.1), 0.6);
  const strength = clamp(luminance(sky).mul(2.2), 0.2, 1);
  const topFace = step(0.5, n.y);
  const edge = float(halfW).sub(max(abs(p.x), abs(p.z)));
  const lip = exp(edge.mul(-1 / 0.07)).mul(topFace);
  const head = exp(float(yTop).sub(p.y).mul(-1 / 0.06)).mul(float(1).sub(topFace));
  const base = vec3(0.0085, 0.0095, 0.0115);
  mat.colorNode = base.mul(topFace.mul(0.5).add(1)).add(hue.mul(strength).mul(lip.mul(0.085).add(head.mul(0.05)).add(topFace.mul(0.004))));
  return mat;
}

/** A strip hung LIP metres down from a terrain's four edges (its own edge vertices), its normals up, so it shades as
 *  the ground at the edge does. */
const LIP = 0.3;
function insetLip(t: Terrain): THREE.BufferGeometry {
  const n = t.n;
  const half = t.size / 2;
  const cell = t.size / (n - 1);
  const pos: number[] = [];
  const idx: number[] = [];
  const edge = (cellAt: (j: number) => [number, number]) => {
    const b = pos.length / 3;
    for (let j = 0; j < n; j++) {
      const [c, r] = cellAt(j);
      const x = -half + c * cell;
      const z = -half + r * cell;
      const y = t.heights[r * n + c];
      pos.push(x, y, z, x, y - LIP, z);
    }
    // (both faces: the material is the top's, drawn from above)
    for (let j = 0; j < n - 1; j++) {
      const a = b + j * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  };
  edge((j) => [j, 0]);
  edge((j) => [j, n - 1]);
  edge((j) => [0, j]);
  edge((j) => [n - 1, j]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nor = new Float32Array(pos.length);
  for (let k = 1; k < nor.length; k += 3) nor[k] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export function createGround(terrain: Terrain, env: Env, look: 'a' | 'b', detail: SnowDetail): Ground {
  const object = new THREE.Group();
  // a grown cut: the inset's top where it stands on the slab, and the outer ground round it (outer.ts)
  const O = terrain.outer ?? null;
  const at: [number, number] = O ? O.at : [0, 0];
  const base = O ? O.inset : terrain;
  const top = new THREE.Mesh(terrain.ground, groundMaterial(base, env, look, detail, { at, grown: O ? terrain : undefined }));
  top.position.set(at[0], 0, at[1]);
  const outer = O ? createOuter(terrain, groundMaterial(terrain, env, look, detail, { outer: true }), env) : null;
  if (outer) object.add(outer.mesh);
  // (and a lip hung from the inset's edge, its own vertices and material: where the outer ground's coarser tiles pass
  // a hair under the inset's edge, the lip is seen there and not the dark under the two)
  const lip = O ? new THREE.Mesh(insetLip(base), top.material) : null;
  if (lip) {
    lip.position.copy(top.position);
    lip.userData.abiskoTop = true;
    lip.receiveShadow = false;
    object.add(lip);
  }
  top.receiveShadow = true;
  top.castShadow = false;
  // On a cut whose grid divides (the 100 m square) the top in tiles, each its own mesh, culled by its own bounds and
  // drawn at the stride its own nearest ground asks for (terrain.ts tileGround, tileStride). Their grids share the
  // terrain's draw range, as the far grid does. (`__abiskoTop`, for checks: the last frame's tiles drawn, their
  // triangles and strides)
  const tiles = O ? null : tileGround(terrain.ground, terrain.n, terrain.size);
  const pieces: THREE.Mesh[] = [];
  /** THE DETAIL RUNGS (governor.ts): a factor on a tile's cell depth as its stride is chosen, by rung */
  const GROUND_RUNG = [1, 2, 4];
  // MAX DETAIL (detail.ts): every tile at the full grid, stride 1, from every camera (1.49 M triangles on the 100 m
  // square; the finer grids are already made, so this costs no memory, only the triangles drawn)
  if (tiles && env.max) env.lifted(`abisko ground: every tile at stride 1 at every distance (was ${TILE_STRIDES.join(', ')} by the cell's depth on the window)`);
  if (tiles) {
    const stat = { triangles: 0, tiles: 0, strides: [] as number[], calls: -1 };
    (globalThis as unknown as { __abiskoTop?: typeof stat }).__abiskoTop = stat;
    for (const tile of tiles) {
      let was = env.max ? TILE_STRIDES[0] : TILE_STRIDES[1];
      const piece = new THREE.Mesh(tile.levels[TILE_STRIDES.indexOf(was)], top.material);
      piece.position.copy(top.position);
      piece.receiveShadow = true;
      piece.castShadow = false;
      piece.userData.abiskoTop = true;
      piece.onBeforeRender = (r, _scene, camera) => {
        const renderer = r as unknown as THREE.WebGPURenderer;
        // THE DETAIL RUNGS (governor.ts): the cell taken as GROUND_RUNG times as deep, so a tile is one stride finer at
        // rung 1 and two at 2 (was the coarsest whose cell is under 6 px deep; then 3, then 1.5): for the low eye the
        // skyline of drifts and shore, seen along the ground, where a far tile's 93 cm steps become 46, then 23
        const deep = env.max ? null : cellDepth(base, renderer, camera, at, tile.rect);
        const s = env.max ? TILE_STRIDES[0] : tileStride(deep === null ? null : deep * (GROUND_RUNG[env.detail] ?? 1), was);
        if (s !== was) {
          was = s;
          piece.geometry = tile.levels[TILE_STRIDES.indexOf(s)];
        }
        if (renderer.info.calls !== stat.calls) {
          stat.calls = renderer.info.calls;
          stat.triangles = stat.tiles = 0;
          stat.strides.length = 0;
        }
        stat.triangles += piece.geometry.index!.count / 3;
        stat.tiles++;
        stat.strides.push(s);
      };
      pieces.push(piece);
    }
  }
  // The far camera's ground (terrain.ts farGround, farCamera): the same vertices, every second one inside, drawn
  // from the orbit at its default distance and beyond. It shares the terrain's draw range, which crack.ts
  // changes to have its canvas uploaded: whichever grid is drawn sees the change.
  // MAX DETAIL (detail.ts): no far grid; the full grid from every camera
  const far = tiles || env.max ? null : farGround(terrain.ground, terrain.n);
  if (!tiles && env.max) env.lifted('abisko ground: the full grid from every camera (was every second vertex from the orbit)');
  if (far) {
    far.drawRange = terrain.ground.drawRange;
    top.onBeforeRender = (r, _scene, camera) => {
      const want = farCamera(base, r as unknown as THREE.WebGPURenderer, camera, top.geometry === far, at) ? far : terrain.ground;
      if (top.geometry !== want) top.geometry = want;
    };
  }
  const sides = new THREE.Mesh(terrain.skirt, cutFaceMaterial(terrain, env));
  sides.castShadow = true;
  const w = terrain.size * 1.03;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, w), plinthMaterial(env, w / 2, -terrain.depth));
  plinth.position.y = -terrain.depth - 0.6;
  if (tiles) object.add(...pieces);
  else object.add(top);
  object.add(sides, plinth);
  return {
    object,
    update() {},
    dispose() {
      // the fields are shared by the two materials: both go, with the plinth; the terrain's own stay
      release(base);
      if (outer) {
        outer.dispose();
        (outer.mesh.material as THREE.Material).dispose();
        outerFieldCache.get(terrain)?.wind.dispose();
        outerFieldCache.delete(terrain);
        const e = emptyNets.get(terrain);
        if (e) for (const x of [e.segs, e.cells, e.cracks, e.clickSegs, e.clickCells]) x?.dispose();
        emptyNets.delete(terrain);
        O!.band.dispose();
        O!.lake.dispose();
        O!.form.dispose();
      }
      lip?.geometry.dispose();
      // (the engine frees the geometry the top holds: that is the terrain's own again, and the far grid goes here)
      top.geometry = terrain.ground;
      far?.dispose();
      // (the tiles' grids; and no mesh holds the terrain's own grid for the engine to free)
      if (tiles) {
        for (const tile of tiles) for (const g of tile.levels) g.dispose();
        terrain.ground.dispose();
      }
      (top.material as THREE.Material).dispose();
      detail.tex.dispose();
      detail.lut.dispose();
      (sides.material as THREE.Material).dispose();
      (plinth.material as THREE.Material).dispose();
      plinth.geometry.dispose();
    },
  };
}
