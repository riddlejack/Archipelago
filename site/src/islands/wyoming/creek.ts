// Wyoming island, the creek cut (?cut=creek): the sage flat by Spread Creek where he rode on 11 August 2025, 4:34 to
// 4:47 pm ("Two riders on the flat, the range ahead" was taken inside it), on the engine's plinth, with the Teton
// range at its true place and size as the world round it (far.ts mountWorld), under the hour's sky and its deck.
//
// THE PLACE (pipeline/wyoming_creek.py, data/creek.json; all in the gate's frame: east, north, up metres from the
// ranch gate; world x = north - n0, y = up, z = east - e0, the far edge west, facing the range):
//   the wide cut     east 1220 to 1640, north -730 to -330 (420 deep, 400 across; E4b, the second assembly): the open
//                    sage south of the creek's fan, the brush in front of the opening view; the dry fan's bars along
//                    the north half running toward the range; scattered cottonwood and spruce, the tallest clump on
//                    010's line of sight and a strip of the conifer forest's edge on the west (range) side; Spread
//                    Creek's main braid across the north-east corner (in through the east edge, out the north).
//   &cut2=1          a tighter cut, east 1300 to 1560, north -680 to -420 (260 x 260): the sage round 010's eye, the
//                    trail, scattered trees; no water. Both from creek.json `cuts` (pipeline/wyoming_creek.py).
// THE GROUND. bed.bin (the 1 m lidar DEM at 0.5 m with the July 2022 threads cut down by their modelled depth) as a
// 1 m mesh, its shading per pixel from the 0.5 m sheet; the material reads the six masks (NAIP 0.6 m, 19 July 2022):
// soil, dry grass and meadow, the sage's own colour where its plants are not drawn, gravel bars as cobbles, bare
// hoof-churned tracks; earth.ts's near earth over all of it close up. The cut faces show what they cut: soil over the
// creek's cobble outwash on the flat, cobble and gravel from the top under a bar, and where an edge crosses a channel
// a band of water over its bed.
// THE WATER is a STILL-WATER STAND-IN (named so in the scene: 'wyoming creek water (still stand-in)'): surface0.bin
// over the channel's domain, the bed seen through it by depth and the sky by Fresnel. The engine's flowing creek
// replaces it. &still=0 takes it off.
// THE PLANTS. sage/place.ts placeFromField from the masks (density: sage; trail: tracks; grass; wet; rabbitbrush's
// propensity made here: toward the bars' margins), drawn by createSage, its far level as cards down to 1.5 device px
// a metre. The ground's map (earth.ts groundMap) from the trail, the grass and the placement's own crowns. Every
// crown of trees.bin inside the cut through the trees module with the lidar's class, height, radius and ground:
// spruce, cottonwood (a willow clump under 4.5 m), willow clumps for willow and shrub.
// THE WORLD. mountWorld with the haze floor at the island's hour, 11 August 2025 16:41 MDT (sun azimuth 250.4,
// altitude 39.9), the rays deck of that afternoon (?deck=rays, the default; plain: a clear sky; 0: no sky drawn).
// THE CAMERA. The first view low (6 degrees) from the east-south-east, facing the range across the slab as his
// frames face it (heading 292). One lens, 32 degrees vertical, never changed by the island: the camera goes only where
// the hand takes it (round three: the lens rule that set the field of view and shifted the picture from the
// elevation every frame is gone; Jack, October 8: the imposed vertical camera swings made him queasy). His fix is the floor: the lowest elevation is today's, 3 degrees, and 1.5 within 90 m
//, so the
// camera never goes under the slab's edge and the range never falls below it. ?view=flat stands at 010's eye RE-SEATED on this ground (FLAT_SEAT: the solved eye is inside a stand of
// 13 m trees on this survey and no seat of its region has his open foreground; the seat is 165 m back along his line
// of sight and 40 m aside, outside the region, on open sage) with his heading, pitch, roll and lens;
// &seat=e,n another seat; ?view=down&e=&n=&ppm=.
// ADDRESS: &world=all the round-two world (the whole valley, the side ranges, the far floor) in place of the Tetons
// alone; &below=valley the valley's colours under the horizon in place of open air (valley.ts);
// &az= &el= &dist= the first view; &sagePx= &grassPx= &sageTris= &treeTris= the plants' cuts and budgets; &sage=0
// &trees=0 &still=0 &near=0 to take a part off; ?t= freezes island time.
import { BackSide, BufferAttribute, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, Group, HalfFloatType, LinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, NoColorSpace, PerspectiveCamera, RGBAFormat, RedFormat, SphereGeometry, UnsignedByteType, Vector3, Vector2 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext, IslandDef } from '../types';
import creek from './data/creek.json';
import record from './data/record.json';
import { AIR, AIR_FAR, AIR_RAYS, makeAir, type Air } from './air';
import { CLOUDS, makeClouds, type Clouds } from './clouds';
import { EARTH, groundMap, nearEarth, type GroundMap } from './earth';
import { mountWorld, type FarWorld } from './far';
import { makeUniforms, type GroundUniforms } from './ground';
import { trueCut, type Rect } from './remap';
import { createSage, placeFromField, type Placement, type Raster, type Sage } from './sage';
import { Terrain, loadSheets } from './sheets';
import { makeHour, type Hour } from './sky';
import { makeValley, valleyStops, type Valley } from './valley';
import { createTrees, type Trees } from './trees';
import { downVantage, poseFor, poseVantage, readPoses, type Pose, type Vantage } from './views';
import { sceneSize } from '../renderer';
/** the picture's size as the scene pass draws it (a governor step shrinks it, not the canvas: renderer.ts sceneSize) */
const drawn = new Vector2();
/* eslint-disable @typescript-eslint/no-explicit-any */
const { Fn, If, abs, attribute, cameraPosition, clamp, dFdx, dFdy, dot, exp, float, floor, fract, length, max, min, mix, normalize, positionLocal, positionWorld, pow, reflect, select, smoothstep, step, texture, uniform, vec2, vec3, vec4 } = TSL as any;
type N = any;

/** The island's instant: 11 August 2025, 16:41 MDT. */
const WORLD_UTC = '2025-08-11T22:41:00Z';
export const CREEK_WIDE: Rect = { ...creek.cuts.wide.rect_en };
export const CREEK_TIGHT: Rect = { ...creek.cuts.tight.rect_en };
/**
 * 010's eye re-seated on this ground (east, north in the gate's frame; its eye 2.4 m over the ground there), his
 * heading, pitch, roll and lens kept. NOT INSIDE THE SOLVE'S REGION: on this survey every seat of that region inside
 * the cut has 9 to 13 m crowns 55 to 100 m ahead in his frame (his frame has none nearer than about 250 m: the solved
 * eye itself stands in a stand of them). This seat is 180 m from his solved eye, 116 m beyond the region's nearest
 * cell, back along his line of sight (165 m) and 40 m to its left, on open sage: the nearest crown in his frame
 * 42 m off, the tree line 100 to 250 m out under 6 degrees, Moran over it.
 */
export const FLAT_SEAT: [number, number] = [1510, -585];
const LAT = creek.lattice;
/** A 0.5 m lattice of masks and heights (creek.json or bend.json `lattice`): rect_en, width, height, geo. */
export type Lattice = { rect_en: Rect; width: number; height: number; geo: number[] };
const RAD = Math.PI / 180;

/**
 * The first view and the orbit's limits. The target is the slab's middle at its ground. Nearer than `minDistance`
 * the orbit is not let come (ISLANDS section 9): what holds there today is the near earth and the sage's near level.
 */
const VIEW = { fov: 32, azimuth: -22, elevation: 6, distance: 520, minElevation: 3, maxElevation: 90, minDistance: 25, maxDistance: 950, sagePx: 1.5, grassPx: 60, sageTris: 450_000, treeTris: 600_000 };

/**
 * Linear albedo. The open flat's colours are his 11 August frames' (NAIP, July and green, says only where things
 * are): the ground between the crowns from afar is the sward of earth.ts (023's sun, 011's straw) over dust; the
 * crowns where the module draws no plant are 007's and 010's silver-olive (CALIBRATION below for the numbers).
 */
export const TONE = {
  // the straw and gold-green bunchgrass between the brush, seen from afar (the near earth's sward as a whole)
  straw: [0.31, 0.245, 0.105],
  strawGreen: [0.19, 0.175, 0.085],
  // a sage crown from afar, sun and its own shade together (007's crowns in sun, 010's field)
  crown: [0.2, 0.19, 0.125],
  // the stand seen low (groundMaterial): what fills the gaps between the drawn crowns as the sight line grazes (the
  // far sides of crowns, their stems, the grass in their shade), and the gold-green grass under the brush; set so
  // the rows past 30 m come out at his 007's (sRGB median 56, 61, 41 from 30 to 300 m, the seat's eye 2.4 m)
  standBody: [0.1, 0.105, 0.062],
  underGrass: [0.13, 0.14, 0.06],
  bar: [0.33, 0.315, 0.285],
  wetBed: [0.1, 0.095, 0.08],
  topsoil: [0.085, 0.066, 0.05],
  silt: [0.2, 0.165, 0.13],
  matrix: [0.2, 0.175, 0.145],
  sand: [0.27, 0.235, 0.19],
  cobble: [
    [0.29, 0.28, 0.27],
    [0.27, 0.23, 0.185],
    [0.12, 0.115, 0.112],
    [0.29, 0.24, 0.215],
  ],
} as const;
export const c3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);
/**
 * The stand as placed (sage/place.ts stand, crown; &stand= &crown= to compare): his 007 and 008 at eye level are a
 * closed stand of shrubs as tall as wide, where NAIP's cover from above (the mask, mean 0.51) placed as round two
 * had it gave separate domes over open ground.
 */
export const SAGE_STAND = 1.5, SAGE_CROWN = 1.2;
/** the stand's height as the ground's paint takes it to hide what is behind (metres of crown per unit of the sage mask) */
const SAGE_STAND_H = 0.22;
const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};
/** Two numbers 0..1 for a lattice cell (earth.ts's hash). */
export const hash = (cell: N, ox: number, oy: number): N => {
  const p = cell.sub(floor(cell.div(1024)).mul(1024)).add(vec2(ox, oy));
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const q = p3.add(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
  return fract(vec2(q.x.add(q.y), q.x.add(q.z)).mul(vec2(q.z, q.y)));
};

// ---------------------------------------------------------------------------------------------------------
// the place's sheets

export interface Sheet {
  data: Float32Array;
  width: number;
  height: number;
  rect: Rect;
  cell: number;
}
/** A heights sheet in the engine's format: column i north from the rect's south, row j east from its west. */
export async function loadHeights(base: string, name: string): Promise<Sheet> {
  const meta = await (await fetch(`${base}${name}.json`)).json();
  const raw = new Uint16Array(await (await fetch(`${base}${name}.bin`)).arrayBuffer());
  const data = new Float32Array(raw.length);
  const k = (meta.max_m - meta.min_m) / 65535;
  for (let i = 0; i < raw.length; i++) data[i] = meta.min_m + raw[i] * k;
  // (the bake writes `rect_en_m`; read as `rect_en` the water's window fell back to the whole lattice and its 62 x 54 m
  // of threads were drawn stretched over the slab as one pond)
  const rect = meta.rect_en_m ?? meta.rect_en ?? LAT.rect_en;
  return { data, width: meta.width, height: meta.height, rect, cell: (rect.north - rect.south) / (meta.width - 1) };
}
/** Bilinear on a sheet at (east, north); NaN outside it. */
export function sampleSheet(s: Sheet, e: number, n: number): number {
  const fi = (n - s.rect.south) / s.cell;
  const fj = (e - s.rect.west) / s.cell;
  if (fi < 0 || fj < 0 || fi > s.width - 1 || fj > s.height - 1) return NaN;
  const i = Math.min(s.width - 2, Math.floor(fi));
  const j = Math.min(s.height - 2, Math.floor(fj));
  const a = fi - i;
  const b = fj - j;
  const d = s.data;
  const k = j * s.width + i;
  const top = d[k] + (d[k + 1] - d[k]) * a;
  const bot = d[k + s.width] + (d[k + s.width + 1] - d[k + s.width]) * a;
  return top + (bot - top) * b;
}
/** One of the 8-bit mask sheets: its first channel. */
export async function loadMask(url: string, count: number): Promise<Uint8Array> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
  const out = new Uint8Array(count);
  for (let k = 0; k < count; k++) out[k] = px[k * 4];
  bmp.close();
  return out;
}
/** A box blur of a lattice field, radius r cells (two passes of prefix sums). */
export function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const line = new Float64Array(Math.max(w, h) + 1);
  for (let j = 0; j < h; j++) {
    line[0] = 0;
    for (let i = 0; i < w; i++) line[i + 1] = line[i] + src[j * w + i];
    for (let i = 0; i < w; i++) {
      const a = Math.max(0, i - r);
      const b = Math.min(w, i + r + 1);
      tmp[j * w + i] = (line[b] - line[a]) / (b - a);
    }
  }
  for (let i = 0; i < w; i++) {
    line[0] = 0;
    for (let j = 0; j < h; j++) line[j + 1] = line[j] + tmp[j * w + i];
    for (let j = 0; j < h; j++) {
      const a = Math.max(0, j - r);
      const b = Math.min(h, j + r + 1);
      out[j * w + i] = (line[b] - line[a]) / (b - a);
    }
  }
  return out;
}

export interface Place {
  bed: Sheet;
  surface: Sheet;
  channel: Sheet;
  masks: Record<'sage' | 'tracks' | 'grass' | 'gravel' | 'wet' | 'willow', Uint8Array>;
  rabbit: Float32Array;
  trees: Float32Array;
}
export async function loadPlace(base: string, lat: Lattice = LAT): Promise<Place> {
  const n = lat.width * lat.height;
  const names = ['sage', 'tracks', 'grass', 'gravel', 'wet', 'willow'] as const;
  const [bed, surface, channel, trees, ...m] = await Promise.all([
    loadHeights(base, 'bed'),
    loadHeights(base, 'surface0'),
    loadHeights(base, 'channel-bed'),
    fetch(`${base}trees.bin`).then((r) => r.arrayBuffer()),
    ...names.map((k) => loadMask(`${base}${k}.png`, n)),
  ]);
  const masks = Object.fromEntries(names.map((k, i) => [k, m[i] as Uint8Array])) as Place['masks'];
  // rabbitbrush's propensity (no sheet has it): rubber rabbitbrush takes the disturbed, gravelly margins of the bars
  // and the trail's verges, and stands scattered through the rest of the open flat (his 011: gold caps among the sage;
  // his 007 and 008 show almost none on the open flat, so the scatter is a third of round two's)
  const g = new Float32Array(n);
  for (let k = 0; k < n; k++) g[k] = masks.gravel[k] / 255;
  const near = blur(g, lat.width, lat.height, 16);
  const rabbit = new Float32Array(n);
  for (let k = 0; k < n; k++) rabbit[k] = Math.min(1, 0.05 + 0.8 * near[k] + 0.12 * (masks.tracks[k] / 255)) * (1 - g[k]) ** 2 * (1 - masks.wet[k] / 255);
  return { bed, surface, channel, masks, rabbit, trees: new Float32Array(trees) };
}

// ---------------------------------------------------------------------------------------------------------
// materials

/** What every plain thing on the slab is lit by: the engine's sun and fill (the ground's uniforms) and the hour's deck. */
export interface Light {
  U: GroundUniforms;
  air: Air;
}
/** Lambert on a real-space normal at real point P, `lit` the share of the sun that reaches it. */
export const lightOn = (L: Light, P: N, nReal: N, lit: N): N => {
  const { U, air } = L;
  const nl = max(dot(nReal, U.sun), 0);
  const lean = normalize(vec3(U.sun.xy.mul(-0.45), 1));
  const hemi = mix(U.groundE, U.skyE, dot(nReal, lean).mul(0.5).add(0.5));
  const deck = air.deck(P);
  return U.sunE
    .mul(nl.mul(lit).mul(deck.a))
    .add(hemi.mul(air.fill))
    .add(deck.rgb.mul(nReal.z.mul(0.5).add(0.5)))
    .mul(1 / Math.PI);
};

/** The place's sheets as textures: masks A (sage, grass, gravel, tracks), B (wet, willow), the bed (half float, over its minimum). */
export interface PlaceTextures {
  a: DataTexture;
  b: DataTexture;
  bed: DataTexture;
  bedMin: number;
  all: DataTexture[];
}
export function placeTextures(p: Place, lat: Lattice = LAT): PlaceTextures {
  const W = lat.width;
  const H = lat.height;
  const A = new Uint8Array(W * H * 4);
  const B = new Uint8Array(W * H * 4);
  const m = p.masks;
  for (let k = 0; k < W * H; k++) {
    A[k * 4] = m.sage[k];
    A[k * 4 + 1] = m.grass[k];
    A[k * 4 + 2] = m.gravel[k];
    A[k * 4 + 3] = m.tracks[k];
    B[k * 4] = m.wet[k];
    B[k * 4 + 1] = m.willow[k];
    B[k * 4 + 3] = 255;
  }
  let lo = Infinity;
  for (const v of p.bed.data) lo = Math.min(lo, v);
  const hb = new Uint16Array(W * H);
  for (let k = 0; k < W * H; k++) hb[k] = DataUtils.toHalfFloat(p.bed.data[k] - lo);
  const make = (d: Uint8Array | Uint16Array, half: boolean, name: string): DataTexture => {
    const t = half ? new DataTexture(d, W, H, RedFormat, HalfFloatType) : new DataTexture(d, W, H, RGBAFormat, UnsignedByteType);
    t.name = name;
    t.colorSpace = NoColorSpace;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.magFilter = t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  const a = make(A, false, 'wyoming creek masks a');
  const b = make(B, false, 'wyoming creek masks b');
  const bed = make(hb, true, 'wyoming creek bed');
  return { a, b, bed, bedMin: lo, all: [a, b, bed] };
}
/** The lattice's texture coordinate for a real (east, north) node. */
export const latUv = (en: N, lat: Lattice = LAT): N => vec2(en.y.sub(lat.rect_en.south).mul(2).add(0.5).div(lat.width), en.x.sub(lat.rect_en.west).mul(2).add(0.5).div(lat.height));

/**
 * Stones lying in a plane `q` (metres), as flat.ts's cut face has them: four sizes, each in a sheared lattice so no
 * row lines up, each stone lumpy, lit from above and shading the matrix under it; `fw` metres to a device pixel.
 */
export function stones(noise: N, q: N, fw: N, base: N, shares: [N, N, N, N]): N {
  const b = texture(noise, q.div(1.7).add(vec2(0.37, 0.61)));
  const c = texture(noise, q.div(0.33).add(vec2(0.71, 0.13)));
  let col: N = base;
  const one = (cell: number, r0: number, r1: number, share: N, ox: number, oy: number): void => {
    const qs = q.add(vec2(ox, oy));
    const qq = vec2(qs.x.add(qs.y.mul(0.37)).div(cell * 1.5), qs.y.div(cell));
    const id = floor(qq);
    const h1 = hash(id, 0, 0);
    const h2 = hash(id, 37.2, 91.7);
    const r = mix(float(r0), float(r1), h2.x.mul(h2.x)).div(cell);
    const centre = h1.sub(0.5).mul(float(1).sub(r.mul(2.1))).add(0.5);
    const d0 = fract(qq).sub(centre).mul(vec2(1.5, 1));
    const ang = h1.x.mul(6.283);
    const ax = vec2(ang.cos(), ang.sin().mul(0.45));
    const d = d0.add(ax.mul(dot(d0, ax)).mul(h2.y.mul(1.3)));
    const t = length(d).div(r).add(c.g.sub(0.5).mul(0.42)).add(b.g.sub(0.5).mul(0.2));
    const there = step(h1.y, share);
    const aa = clamp(fw.div(max(r.mul(cell), 1e-3)), 0.05, 0.6);
    const mk = float(1).sub(smoothstep(float(0.95).sub(aa), float(0.95).add(aa), t)).mul(there);
    const kind = mix(mix(c3(TONE.cobble[0]), c3(TONE.cobble[1]), smoothstep(0.25, 0.75, h2.y)), mix(c3(TONE.cobble[2]), c3(TONE.cobble[3]), step(0.5, h1.x)), step(0.8, h2.x.add(h1.x).mul(0.5)));
    const round = float(1).sub(d0.y.div(max(r, 1e-3)).mul(0.22)).mul(float(0.78).add(h1.x.mul(0.3)).add(c.r.sub(0.5).mul(0.3)));
    const under = float(1).sub(smoothstep(0.85, 1.4, length(d.sub(vec2(0, r.mul(0.28)))).div(r))).mul(there).mul(float(1).sub(mk));
    col = mix(col.mul(float(1).sub(under.mul(0.3))), kind.mul(round), mk);
  };
  one(0.09, 0.016, 0.042, shares[0], 0.37, 2.9);
  one(0.21, 0.035, 0.1, shares[1], 11.7, 5.3);
  one(0.47, 0.08, 0.225, shares[2], 3.1, 0.7);
  one(1.3, 0.22, 0.5, shares[3], 7.9, 1.3);
  return col;
}

/**
 * The slab's ground: the masks' cover, the near earth close up, the bed's own shading at 0.5 m.
 * COST (builder P, round three): the near earth (earth.ts, dozens of lookups and hashes) and the bar's stones are
 * worked out only where they are seen: the near earth where a pixel is under 4 cm (its weight is 0 from 3.5 cm), the
 * stones where there is bar and a pixel is under 12.5 cm (their share is 0 from 12 cm). The picture is the same
 * (the weights are exactly 0 where the work is skipped); at the bend's 600 m view the whole ground was 8.6 ms. Every
 * value read after a branch is a variable made before it (ISLANDS 9: a node first built inside an If reads 0).
 */
export interface GroundOptions {
  near: boolean;
  map: GroundMap | null;
  lat?: Lattice;
  /** (the bend, E16) the open ground lit from the bed's slope over this many texels each way, smoothed over a 3 x 3
   *  of them, where the ground is gentle; the bed's own 1 m slope on steep ground (banks, the terrace's scarp). 0 or
   *  absent: the 1 m slope everywhere, as before. */
  wide?: number;
  /** (the bend, E16) 'screen': the pixel's footprint from the screen's derivatives of the faceted ground, as before;
   *  otherwise from the sight line and the smoothed slope (THE FOOTPRINT). */
  foot?: 'screen' | 'sight';
}
/** (lab, the frame-time split, wyoming-ground-3) live on/off of the bend ground's own layers, for a same-page A/B:
 *  each 1 as built; 0 skips the layer's work (a branch on a uniform) as its ?switch's old look does. window.__wyAB. */
export const GROUND_AB = { wide: uniform(1), sight: uniform(1), grain: uniform(1) };
export function groundMaterial(noise: N, T: PlaceTextures, L: Light, e0: number, n0: number, opts: GroundOptions): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming creek ground';
  m.colorNode = Fn(() => groundColour(noise, T, L, e0, n0, opts))();
  return m;
}

function groundColour(noise: N, T: PlaceTextures, L: Light, e0: number, n0: number, opts: GroundOptions): N {
  const { U } = L;
  const P = vec3(positionLocal.z.add(e0), positionLocal.x.add(n0), positionLocal.y).toVarying('wyCreekP');
  const p = P.xy;
  const lat = opts.lat ?? LAT;
  const uvL = latUv(p, lat);
  const A = texture(T.a, uvL);
  const B = texture(T.b, uvL);
  // the bed's slope at its own 0.5 m (d up / d east, d up / d north)
  const du = 1 / lat.width;
  const dv = 1 / lat.height;
  let sx: N = texture(T.bed, uvL.add(vec2(0, dv))).r.sub(texture(T.bed, uvL.sub(vec2(0, dv))).r);
  let sy: N = texture(T.bed, uvL.add(vec2(du, 0))).r.sub(texture(T.bed, uvL.sub(vec2(du, 0))).r);
  // THE WIDE SLOPE (E16, Jack's night review: "you can see these diagonal patterns on the ground, like the ground kind
  // of warping or bending"). The survey's ground model is a TIN: under the 1 m slope its 1 to 6 m facets and risers
  // (slope RMS 0.127 over 1 m against 0.080 over 6 m on the meadow, 41% of the 1.5 to 10 m slope power in one NE-SW
  // lie) were lit as diagonal bands, and the half-float bed's 1.6 cm steps on the terrace as bands along its contours.
  // On gentle ground the light now takes the bed's slope over a 3 x 3 Sobel of +-`wide` texels (the bar's own lighting
  // takes 6 m, bar.ts); on steep ground (a bank, the scarp) the 1 m slope as before, so their edges stay sharp.
  if (opts.wide && opts.wide > 0) {
    const W = opts.wide;
    const sV = vec2(sx, sy).toVar('wySlopeWide');
    If(GROUND_AB.wide.greaterThan(0.5), () => {
      const h = (a: number, b: number): N => texture(T.bed, uvL.add(vec2(a * du * W, b * dv * W))).r;
      const wx = h(0, 1).sub(h(0, -1)).mul(2).add(h(1, 1).sub(h(1, -1))).add(h(-1, 1).sub(h(-1, -1))).div(4 * W);
      const wy = h(1, 0).sub(h(-1, 0)).mul(2).add(h(1, 1).sub(h(-1, 1))).add(h(1, -1).sub(h(-1, -1))).div(4 * W);
      const steep = smoothstep(0.22, 0.45, length(vec2(wx, wy)));
      sV.assign(mix(vec2(wx, wy), sV, steep));
    });
    sx = sV.x;
    sy = sV.y;
  }
  const n0t = texture(noise, p.div(3.1).add(vec2(0.53, 0.29)));
  const n1 = texture(noise, vec2(p.x.mul(0.857).sub(p.y.mul(0.515)), p.x.mul(0.515).add(p.y.mul(0.857))).div(47));
  const n2 = texture(noise, vec2(p.x.mul(0.391).add(p.y.mul(0.921)), p.y.mul(0.391).sub(p.x.mul(0.921))).div(331).add(vec2(0.37, 0.11)));
  // THE FOOTPRINT (E16: the dark straight-edged parallelograms on the meadow, Jack's "diagonal warping patterns"). How
  // much ground a device pixel covers decides where the near earth (its tufts and grain, darker than the far paint)
  // comes in, how much of the stand's body hides the ground, and every layer's fade. Taken from the screen's
  // derivatives it is the slant of the 1 m triangle under the pixel, and the survey's TIN tilts its 1 to 6 m facets
  // by a few degrees each: at a grazing sight line that moves the footprint by half or double from one facet to the
  // next, so the near earth stood on some facets and not their neighbours, edge for straight edge (?near=0 took the
  // parallelograms away; ?groundfoot=screen brings them back). Now: the sight line's distance over the device pixels a
  // radian, along the line stretched by the grazing angle over the smoothed slope's normal (sx, sy above).
  const fwScreen = max(length(dFdx(p)), length(dFdy(p)));
  let fw: N = fwScreen;
  let footNear: N | undefined;
  if (opts.foot !== 'screen') {
    const toEyeF = U.camReal.sub(P);
    const distF = max(length(toEyeF), 0.05);
    const nS = normalize(vec3(sx.negate(), sy.negate(), 1));
    const sinG = max(abs(dot(toEyeF.div(distF), nS)), 0.015);
    const across = distF.div(U.pxPerRad);
    const along = across.div(sinG);
    const on = GROUND_AB.sight.greaterThan(0.5);
    fw = select(on, along, fwScreen);
    // (earth.ts's own f: the long side a quarter, as an anisotropic lookup counts it, or the short side)
    const fa = length(dFdx(P)), fb = length(dFdy(P));
    footNear = select(on, max(along.mul(0.25), across), max(max(fa, fb).mul(0.25), min(fa, fb)));
  }
  const sage = A.r;
  const grass = A.g;
  const bar = smoothstep(0.25, 0.75, A.b.add(n0t.r.sub(0.5).mul(0.25)));
  const track = smoothstep(0.2, 0.7, A.a);
  const wet = smoothstep(0.3, 0.7, B.r);

  // ---- the open flat from afar in his August colours: the straw and gold-green sward over a little dust (more where
  // NAIP sees bare ground, less where it sees meadow), the sage's crowns painted only where its plants are not drawn
  const tint = float(0.86).add(n2.r.mul(0.2)).add(n1.g.sub(0.5).mul(0.16));
  const soil = c3(EARTH.dust).mul(0.92);
  const sward = mix(c3(TONE.straw), c3(TONE.strawGreen), n1.r.mul(0.5).add(grass.mul(0.25)).mul(0.6)).mul(tint);
  let far: N = mix(soil, sward, clamp(grass.mul(0.2).add(sage.mul(0.2)).add(0.72), 0, 1));
  // where the module draws the plants (on, and a metre of them over its cut in device px), their own cards and ground
  // shade stand for the crowns; elsewhere each crown is a blob of the noise over its cover's share, its edge no sharper
  // than a pixel, with the shade between them
  const ppm = U.pxPerRad.div(max(length(P.sub(U.camReal)), 1));
  const drawn = U.sageOn.mul(smoothstep(U.sageCut.mul(0.8), U.sageCut.mul(1.25), ppm));
  const paint = sage.mul(float(1).sub(drawn));
  const cn = texture(noise, p.div(1.15).add(vec2(0.21, 0.67))).r.mul(0.7).add(texture(noise, p.div(0.47).add(vec2(0.83, 0.41))).g.mul(0.3));
  const aaC = clamp(fw.mul(1.6), 0.04, 0.5);
  const crown = smoothstep(float(1).sub(paint).sub(aaC), float(1).sub(paint).add(aaC), cn);
  const crownCol = c3(TONE.crown).mul(tint).mul(float(0.82).add(cn.mul(0.36)));
  far = mix(far.mul(float(1).sub(paint.mul(0.35))), crownCol, crown.mul(0.9));
  // under the brush the sward is greener and in the crowns' shade (his 007: gold-green grass between the crowns, not
  // open straw), by the stand's cover
  const under = clamp(sage.mul(1.25), 0, 1);
  far = mix(far, c3(TONE.underGrass).mul(tint), under.mul(0.6));
  let albedo: N = far;
  let slope: N = vec2(0, 0);
  if (opts.near) {
    const nearA = vec3(far).toVar('wyNearAlbedo');
    const nearS = vec2(0, 0).toVar('wyNearSlope');
    If(fw.lessThan(0.04), () => {
      const near = nearEarth(P, noise, U, sage, grass, { ...(opts.map ? { map: opts.map } : {}), ...(footNear ? { foot: footNear } : {}) });
      // (earth.ts's band is the hill's dust and gold: here only within a few centimetres a pixel, under the masks' own cover)
      const w = near.weight.mul(float(1).sub(smoothstep(0.012, 0.035, fw))).mul(0.85);
      nearA.assign(mix(far, near.albedo.mul(mix(vec3(1), c3(TONE.underGrass).div(c3(EARTH.sward)), under.mul(0.45))), w));
      nearS.assign(near.slope.mul(w));
    });
    albedo = nearA;
    slope = nearS;
  }
  // the stand seen low: a metre of stand hides the ground behind it by its cover times its height over the sight
  // line's run, so of the open ground in a gap only exp(-cover * height / tan(grazing)) is seen and the rest is the
  // stand's own shaded body (the crowns drawn as themselves or as cards stand in front of both). Not where the near
  // earth is drawn: there the gaps between the drawn crowns are seen as they are
  {
    const toEye = U.camReal.sub(P);
    const graze = max(toEye.z, 0.02).div(max(length(toEye.xy), 0.1));
    const hidden = float(1).sub(exp(sage.mul(SAGE_STAND_H).div(graze).negate()));
    albedo = mix(albedo, c3(TONE.standBody).mul(float(0.85).add(n1.g.mul(0.3))), hidden.mul(0.92).mul(smoothstep(0.015, 0.05, fw)));
  }
  // ---- bare tracks: hoof-churned dust, darker in the trodden middle
  const churn = texture(noise, p.div(0.6).add(vec2(0.11, 0.83)));
  const dust = c3(EARTH.dust).mul(float(0.92).add(churn.r.sub(0.5).mul(0.3)).add(n0t.g.sub(0.5).mul(0.15)));
  albedo = mix(albedo, dust, track.mul(0.9).mul(float(1).sub(bar)));
  // ---- the bars: cobbles and gravel, pale and dry; the wet channel's bed darker under the water
  const barBase = vec3(c3(TONE.bar).mul(float(0.84).add(n1.r.mul(0.2)).add(n0t.g.sub(0.5).mul(0.16)))).toVar('wyBarBase');
  const barCol = vec3(barBase).toVar('wyBarCol');
  If(bar.greaterThan(0.001).and(fw.lessThan(0.125)), () => {
    const stony = stones(noise, p, fw, mix(c3(TONE.sand), barBase, 0.6), [float(0.8), float(0.75), float(0.6), float(0.25)]);
    barCol.assign(mix(barBase, stony, float(1).sub(smoothstep(0.02, 0.12, fw))));
  });
  albedo = mix(albedo, barCol, bar);
  albedo = mix(albedo, c3(TONE.wetBed).mul(tint), wet);
  slope = slope.mul(float(1).sub(bar.mul(0.7)));
  const nReal = normalize(vec3(sx.add(slope.x).negate(), sy.add(slope.y).negate(), 1));
  return albedo.mul(lightOn(L, P, nReal, float(1)));
}

/** The cut faces: on the flat, topsoil and silt over the creek's cobble outwash; under a bar, cobbles from the top. */
export function cutMaterial(noise: N, T: PlaceTextures, L: Light, e0: number, n0: number, lat: Lattice = LAT): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming creek cut';
  const depth = attribute('depth', 'float');
  const q = vec2(attribute('uv', 'vec2').x, depth);
  const en = vec2(positionWorld.z.add(e0), positionWorld.x.add(n0));
  const A = texture(T.a, latUv(en, lat));
  const W = texture(T.b, latUv(en, lat)).r;
  const bar = clamp(smoothstep(0.25, 0.75, A.b).add(smoothstep(0.3, 0.7, W)), 0, 1);
  const a = texture(noise, q.div(vec2(11.3, 2.9)));
  const b = texture(noise, q.div(1.7).add(vec2(0.37, 0.61)));
  const c = texture(noise, q.div(0.33).add(vec2(0.71, 0.13)));
  const wav = a.r.sub(0.5).mul(0.6).add(b.g.sub(0.5).mul(0.14));
  const bed = texture(noise, vec2(q.x.div(37), q.y.add(a.g.mul(1.4)).div(1.9)));
  const coarse = smoothstep(0.35, 0.65, bed.r);
  const fw = max(length(dFdx(q)), length(dFdy(q)));
  const base = c3(TONE.matrix).mul(float(0.8).add(bed.g.mul(0.3)).add(c.r.sub(0.5).mul(0.3)).add(b.r.sub(0.5).mul(0.2)));
  let col: N = stones(noise, q, fw, base, [float(0.75), mix(float(0.5), float(0.9), coarse), mix(float(0.3), float(0.8), coarse), mix(float(0.04), float(0.3), coarse)]);
  // the soil over it: a metre of silt and a hand of topsoil on the flat, a thin sandy rind under a bar
  const keep = float(1).sub(bar.mul(0.92));
  const silt = float(1).sub(smoothstep(0.75, 1.25, depth.add(wav.mul(1.5)).div(max(keep, 0.05))));
  const soil = float(1).sub(smoothstep(0.2, 0.36, depth.add(wav.mul(0.35)).div(max(keep, 0.05)))).mul(float(1).sub(bar));
  col = mix(col, mix(c3(TONE.silt), c3(TONE.sand), bar).mul(float(0.82).add(b.r.mul(0.3)).add(c.r.sub(0.5).mul(0.16))), silt);
  col = mix(col, c3(TONE.topsoil).mul(float(0.7).add(c.g.mul(0.6))), soil);
  col = col.mul(mix(float(1), float(0.74), smoothstep(1.5, 12, depth)));
  const nw = attribute('normal', 'vec3');
  const P = vec3(en, positionWorld.y);
  const nR = normalize(vec3(nw.z, nw.x, nw.y));
  // a face turned from the sun sees the bright afternoon sky and the sunlit flat round it, not the void: its light is
  // the fill raised (it read 50 sRGB, near black, at the first view, which faces the shaded east and south faces)
  const away = float(1).sub(clamp(dot(nR, L.U.sun).mul(3), 0, 1));
  m.colorNode = col.mul(lightOn(L, P, nR, float(1))).mul(away.mul(0.9).add(1));
  return m;
}

/** The still-water stand-in: the bed through the water by depth, the sky by Fresnel. */
export function waterMaterial(L: Light, sky: (dir: N) => N, e0: number, n0: number, face: boolean): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = face ? 'wyoming creek water face (still stand-in)' : 'wyoming creek water (still stand-in)';
  const depth = attribute('wdepth', 'float');
  const P = vec3(positionWorld.z.add(e0), positionWorld.x.add(n0), positionWorld.y);
  const lit = lightOn(L, P, vec3(0, 0, 1), float(1));
  const body = c3([0.012, 0.03, 0.026]).mul(lit);
  if (face) {
    // the water's section on the cut face: the body, clearer at its top, the bed's dark at its foot
    const t = clamp(depth, 0, 1);
    m.colorNode = mix(c3(TONE.wetBed).mul(lit).mul(0.55), body.mul(1.6), t);
    return m;
  }
  const seenBed = c3(TONE.wetBed).mul(lit).mul(exp(depth.mul(-3.2)));
  const camReal = vec3(cameraPosition.z.add(e0), cameraPosition.x.add(n0), cameraPosition.y);
  const V = normalize(camReal.sub(P));
  const fres = float(0.02).add(pow(float(1).sub(max(V.z, 0)), 5).mul(0.98));
  const refl = sky(reflect(V.negate(), vec3(0, 0, 1)));
  m.colorNode = mix(mix(seenBed, body, float(1).sub(exp(depth.mul(-2.2)))), refl, fres);
  return m;
}

// ---------------------------------------------------------------------------------------------------------
// meshes

/** A lattice mesh at `step` metres over the cut, heights from `h`. World: x north - n0, z east - e0. */
export function latticeMesh(rect: Rect, e0: number, n0: number, step: number, h: (e: number, n: number) => number): BufferGeometry {
  const nx = Math.round((rect.north - rect.south) / step) + 1;
  const nz = Math.round((rect.east - rect.west) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const n = rect.south + i * step;
      const e = rect.west + j * step;
      const k = (j * nx + i) * 3;
      pos[k] = n - n0;
      pos[k + 1] = h(e, n);
      pos[k + 2] = e - e0;
    }
  const ix = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let w = 0;
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      ix[w++] = a;
      ix[w++] = a + nx;
      ix[w++] = a + 1;
      ix[w++] = a + 1;
      ix[w++] = a + nx;
      ix[w++] = a + nx + 1;
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(new BufferAttribute(ix, 1));
  return g;
}

/** The water over the channel's domain inside the cut (each dry cell next to wet ones carries the water's level, so the bank cuts the surface). */
export function waterMesh(p: Place, rect: Rect, e0: number, n0: number): BufferGeometry | null {
  const s = p.surface;
  const W = s.width;
  const H = s.height;
  const lvl = new Float32Array(W * H).fill(NaN);
  const dep = new Float32Array(W * H);
  for (let k = 0; k < W * H; k++) {
    const d = s.data[k] - p.channel.data[k];
    dep[k] = d;
    if (d > 0.015) lvl[k] = s.data[k];
  }
  const ext = lvl.slice();
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!Number.isNaN(lvl[k])) continue;
      let best = NaN;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const jj = j + dj;
          const ii = i + di;
          if (jj < 0 || jj >= H || ii < 0 || ii >= W) continue;
          const v = lvl[jj * W + ii];
          if (!Number.isNaN(v) && !(v <= best)) best = v;
        }
      ext[k] = best;
    }
  const pos: number[] = [];
  const depth: number[] = [];
  const map = new Int32Array(W * H).fill(-1);
  const inside = (e: number, n: number): boolean => e >= rect.west && e <= rect.east && n >= rect.south && n <= rect.north;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const e = s.rect.west + j * s.cell;
      const n = s.rect.south + i * s.cell;
      if (Number.isNaN(ext[k]) || !inside(e, n)) continue;
      map[k] = pos.length / 3;
      pos.push(n - n0, ext[k] + 0.01, e - e0);
      depth.push(Math.max(0, dep[k]));
    }
  const ix: number[] = [];
  for (let j = 0; j < H - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const a = map[j * W + i];
      const b = map[j * W + i + 1];
      const c = map[(j + 1) * W + i];
      const d = map[(j + 1) * W + i + 1];
      if (a >= 0 && c >= 0 && b >= 0) ix.push(a, c, b);
      if (b >= 0 && c >= 0 && d >= 0) ix.push(b, c, d);
    }
  if (!ix.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('wdepth', new BufferAttribute(new Float32Array(depth), 1));
  g.setIndex(new BufferAttribute(new Uint32Array(ix), 1));
  return g;
}

/** Where an edge of the cut crosses water: a band from the ground's edge up to the water's level, facing out. */
export function waterFaces(p: Place, rect: Rect, e0: number, n0: number, ground: (e: number, n: number) => number): BufferGeometry | null {
  const pos: number[] = [];
  const depth: number[] = [];
  const edges: [number, number, number, number][] = [
    [rect.west, rect.north, rect.east, rect.north],
    [rect.east, rect.north, rect.east, rect.south],
    [rect.east, rect.south, rect.west, rect.south],
    [rect.west, rect.south, rect.west, rect.north],
  ];
  const lift = 0.004;
  for (const [ea, na, eb, nb] of edges) {
    const len = Math.hypot(eb - ea, nb - na);
    const steps = Math.round(len / 0.5);
    // outward: the edge's own normal away from the slab's middle
    const mid = [(rect.west + rect.east) / 2, (rect.south + rect.north) / 2];
    const out = [(ea + eb) / 2 - mid[0], (na + nb) / 2 - mid[1]];
    const ol = Math.hypot(out[0], out[1]) || 1;
    const oe = (out[0] / ol) * lift;
    const on = (out[1] / ol) * lift;
    let prev: [number, number, number, number] | null = null;
    for (let k = 0; k <= steps; k++) {
      const e = ea + ((eb - ea) * k) / steps;
      const n = na + ((nb - na) * k) / steps;
      const top = sampleSheet(p.surface, e, n);
      const bot = ground(e, n);
      const wet = Number.isFinite(top) && top - sampleSheet(p.channel, e, n) > 0.015 && top > bot + 0.005;
      const cur: [number, number, number, number] | null = wet ? [e + oe, n + on, bot, top] : null;
      if (prev && cur) {
        const quad = [prev, cur];
        const v = (q: [number, number, number, number], up: boolean): void => {
          pos.push(q[1] - n0, up ? q[3] : q[2], q[0] - e0);
          depth.push(up ? 1 : 0);
        };
        v(quad[0], false);
        v(quad[1], false);
        v(quad[0], true);
        v(quad[0], true);
        v(quad[1], false);
        v(quad[1], true);
      }
      prev = cur;
    }
  }
  if (!pos.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('wdepth', new BufferAttribute(new Float32Array(depth), 1));
  return g;
}

// ---------------------------------------------------------------------------------------------------------
// the sage's selection, off the frame (flat.ts driveSage: asked when the camera rests, or has moved 4 degrees or 5%
// of its distance, at most every 400 ms; chosen through a lens a quarter wider so nothing is missing at the edge)

/** `max` (MAX DETAIL, detail.ts): a selection on every drawn frame the camera has moved in (a capture's stepped clock
 *  moves the eye every frame and never rests), with every plant's size on screen as the level of detail sees it times
 *  `max.detail`. `lift(k)` (the bend's detail rungs) sets one more factor on that size, 1 as before, and asks for a
 *  selection with it (made at once where the camera rests, as one after a move is); `renew` asks for one whatever k
 *  (the sage's budget changed). */
export function driveSage(sage: Sage, camera: PerspectiveCamera, budgetFor: ((c: PerspectiveCamera) => number) | null, max?: { detail: number }): { frame: (dt: number, t: number) => void; stats: () => { selections: number; lastMs: number; worstMs: number }; lift: (k: number, renew?: boolean) => void } {
  const WIDE = 1.25;
  let lifted = 1;
  const lens = new PerspectiveCamera();
  const seen = new Matrix4().set(NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const at = new Vector3();
  const atC = new Vector3(NaN, NaN, NaN);
  const fwd = new Vector3();
  const fwdC = new Vector3();
  let fovC = 0;
  let aspC = 0;
  let moved = 0;
  let chosen = -1e9;
  let stale = true;
  let selections = 0;
  let lastMs = 0;
  let worstMs = 0;
  const choose = (dt: number, t: number): void => {
    sage.uniforms.time.value = t;
    const now = performance.now();
    if (!camera.matrixWorld.equals(seen)) {
      seen.copy(camera.matrixWorld);
      moved = now;
      stale = true;
    }
    if (camera.fov !== fovC || camera.aspect !== aspC) stale = true;
    const st = sage.stats();
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    let due = filling || (!!max && stale);
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      const e = camera.matrixWorld.elements;
      fwd.set(-e[8], -e[9], -e[10]);
      const far = at.distanceTo(atC) > 0.05 * Math.max(20, at.length()) || fwd.dot(fwdC) < Math.cos(4 * RAD) || camera.fov !== fovC || camera.aspect !== aspC;
      // (or the eye has come far enough from the plants held about it to want them decided again: sage/index.ts HELD)
      due = now - moved > 160 || (far && now - chosen > 400) || (now - chosen > 100 && sage.heldDue(camera));
    }
    if (!due) return;
    lens.projectionMatrix.copy(camera.projectionMatrix);
    lens.projectionMatrix.elements[0] /= WIDE;
    lens.projectionMatrix.elements[5] /= WIDE;
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    lens.matrixAutoUpdate = false;
    lens.matrix.copy(camera.matrixWorld);
    lens.matrixWorld.copy(camera.matrixWorld);
    sage.debug.detail = WIDE * (max?.detail ?? 1) * lifted;
    if (budgetFor) sage.budget.triangles = budgetFor(camera);
    const t0 = performance.now();
    sage.update(dt, t, lens);
    lastMs = performance.now() - t0;
    if (!filling && lastMs > worstMs) worstMs = lastMs;
    selections++;
    chosen = now;
    atC.setFromMatrixPosition(camera.matrixWorld);
    const e = camera.matrixWorld.elements;
    fwdC.set(-e[8], -e[9], -e[10]);
    fovC = camera.fov;
    aspC = camera.aspect;
    stale = false;
  };
  // (the plants held about the eye are cut to the drawn camera's view every frame, after any selection: none comes
  // into the view late, none behind the eye is drawn; sage/index.ts HELD)
  const frame = (dt: number, t: number): void => {
    choose(dt, t);
    sage.hold(camera);
  };
  const lift = (k: number, renew = false): void => {
    if (k === lifted && !renew) return;
    lifted = k;
    stale = true;
  };
  return { frame, stats: () => ({ selections, lastMs, worstMs }), lift };
}

// ---------------------------------------------------------------------------------------------------------
// the island

export interface CreekDeps {
  poses: unknown;
  sheetsBase: string;
}

export function makeCreekDef(search: string, deps: CreekDeps): IslandDef {
  const q = new URLSearchParams(search);
  const num = (k: string, d: number): number => {
    const v = q.get(k);
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const view = q.get('view') ?? 'orbit';
  const posed = view !== 'orbit' && view !== 'down';
  const frozen = q.has('t') ? num('t', 0) : null;
  const deckArg = q.get('deck') ?? 'rays';
  const rays = deckArg !== 'plain';
  // the core's dome (def.sky) from his frames' colours by bearing (valley.ts); &dome=0: the island's own sky as before
  const dome = q.get('dome') !== '0';
  const tight = q.has('cut2') && q.get('cut2') !== '0';
  const rect: Rect = { ...(tight ? CREEK_TIGHT : CREEK_WIDE) };
  const centre: [number, number] = [(rect.west + rect.east) / 2, (rect.south + rect.north) / 2];
  const cut = trueCut(rect, [centre[0], centre[1], 25]);
  const poses = deps.poses ? readPoses(deps.poses) : {};
  const base = `${deps.sheetsBase}creek/`;
  // the base of the slab 6 m under its lowest ground (the creek's deepest thread), so every face shows the outwash
  const bedMin = creek.sheets.ground.min_m;
  const bedMax = creek.sheets.ground.max_m;
  const baseY = bedMin - 6;
  const size = Math.max(cut.width, cut.depth) / 420;

  let place: Place | null = null;
  let T: PlaceTextures | null = null;
  let world: FarWorld | null = null;
  let U: GroundUniforms | null = null;
  let light: Light | null = null;
  let hour: Hour | null = null;
  let valleyOf: Valley | null = null;
  let clouds: Clouds | null = null;
  let meshH: ((e: number, n: number) => number) | null = null;
  let placement: Placement | null = null;
  let targetY = (bedMin + bedMax) / 2;
  let cornerLow = bedMin;
  let islandTime = 0;
  const timings: Record<string, number> = {};

  const def: IslandDef = {
    id: 'wyoming',
    extent: { size: [cut.width, cut.depth], min: bedMin - 0.5, max: bedMax + 4, lat: record.gate.lat, lon: record.gate.lon, upBearingDeg: 270 },
    datum: 0,
    sun: { utc: q.get('sun') ?? WORLD_UTC, color: 0xfffaf0 },
    // ON THE CORE'S DOME: its sky from his frames by bearing, the valley under its horizon (valley.ts). The island
    // keeps its own light and air: the fill at the engine's clear-day strength (the ground's uniforms read it), and
    // the core's haze held off (a visibility of 10,000 km), since every Wyoming material carries its own air.
    ...(dome ? { sky: { stops: valleyStops() }, light: { fill: { intensity: 1.25 } }, air: { visibility: 1e7 } } : {}),
    camera: {
      fov: VIEW.fov,
      azimuth: num('az', VIEW.azimuth),
      elevation: num('el', VIEW.elevation),
      distance: num('dist', VIEW.distance * size),
      // THE FLOOR (Jack's, round three): today's lowest elevation, lower only close in; nothing else holds the camera
      minElevation: VIEW.minElevation,
      maxElevation: VIEW.maxElevation,
      minDistance: VIEW.minDistance,
      maxDistance: VIEW.maxDistance * size,
      close: { distance: 90, minElevation: 1.5 },
      clearance: 1.6,
      driftPeriod: frozen === null ? 300 : 0,
      near: 0.3,
      far: 60000,
      target: [0, (bedMin + bedMax) / 2, 0],
    },
    slab: {
      baseDepth: -baseY,
      headroom: 34,
      cutMaterial: () => {
        if (!world || !T || !light) throw new Error('wyoming creek: cut faces before ground');
        return cutMaterial(world.textures.noise, T, light, cut.e0, cut.n0);
      },
    },

    ground: async (ctx: IslandContext) => {
      let t0 = performance.now();
      const lap = (k: string): void => {
        const t1 = performance.now();
        timings[k] = Math.round(t1 - t0);
        t0 = t1;
      };
      const [sheets, pl] = await Promise.all([loadSheets(deps.sheetsBase), loadPlace(base)]);
      place = pl;
      lap('fetch and decode ms');
      const terrain = new Terrain(sheets);
      const sd = ctx.sunDirection;
      const derived = terrain.derive([sd.z, sd.x, sd.y]);
      lap('slopes, shadow, openness ms');
      // the ground as drawn: a 1 m mesh on the 0.5 m bed (each vertex is a sample of it), bilinear between
      const bed = pl.bed;
      const H1 = (e: number, n: number): number => {
        const v = sampleSheet(bed, e, n);
        return Number.isFinite(v) ? v : bedMin;
      };
      meshH = (e: number, n: number): number => {
        const fe = e - rect.west;
        const fn = n - rect.south;
        const j = Math.max(0, Math.min(Math.floor(fe), rect.east - rect.west - 1));
        const i = Math.max(0, Math.min(Math.floor(fn), rect.north - rect.south - 1));
        const a = Math.min(1, Math.max(0, fn - i));
        const b = Math.min(1, Math.max(0, fe - j));
        const h00 = H1(rect.west + j, rect.south + i);
        const h01 = H1(rect.west + j, rect.south + i + 1);
        const h10 = H1(rect.west + j + 1, rect.south + i);
        const h11 = H1(rect.west + j + 1, rect.south + i + 1);
        return (h00 + (h01 - h00) * a) * (1 - b) + (h10 + (h11 - h10) * a) * b;
      };
      targetY = H1(centre[0], centre[1]) + 1;
      cornerLow = Math.min(H1(rect.west, rect.south), H1(rect.west, rect.north), H1(rect.east, rect.south), H1(rect.east, rect.north));
      if (def.camera) def.camera.target = [0, targetY, 0];
      // ---- the slab's own light: the ground's uniforms, the hour's air and deck
      if (rays) clouds = makeClouds({ ...CLOUDS });
      if (clouds) {
        const c = clouds;
        ctx.onDispose(() => c.dispose());
      }
      const Us = (U = makeUniforms(cut));
      const air = makeAir(Us, rays ? AIR_RAYS : AIR);
      if (clouds) {
        hour = makeHour(clouds, Us, air);
        air.deck = hour.deck;
        air.fill = hour.fill;
        air.shafts = hour.shafts;
        air.sky = hour.soft;
      }
      light = { U: Us, air };
      // ---- what lies behind the world: the core's dome with the deck over it, the valley's air under the horizon
      const core = ctx.sky && ctx.sky.shown ? ctx.sky : null;
      const valley = (valleyOf = makeValley(core ? (d: N): N => core.at(d) : null, deckArg === '0' ? null : hour, (d: N): N => air.sky(d), undefined, undefined, q.get('below') === 'valley' ? 'valley' : 'air'));
      // ---- the world round the slab: the range at its true place, the haze floor, at the hour, under the deck
      // (round three: the Teton range alone, its foot in the haze; &world=all is round two's whole valley to compare)
      const w = (world = mountWorld(ctx, { terrain, derived, rect, e0: cut.e0, n0: cut.n0, air: AIR_FAR, clouds, instant: WORLD_UTC, behind: core ? valley.behind : null, tetons: q.get('world') !== 'all' }));
      lap('world ms');
      const tex = (T = placeTextures(pl));
      ctx.onDispose(() => {
        for (const t of tex.all) t.dispose();
      });
      // ---- the sage's placement, made here so the ground's map (earth.ts groundMap) paints its own crowns under it:
      // the trail the only bare ground, the sward everywhere else
      const geo = LAT.geo as [number, number, number, number, number, number];
      const R = (data: ArrayLike<number>, scale = 255): Raster => ({ data, width: LAT.width, height: LAT.height, scale, geo });
      if (q.get('sage') !== '0') {
        const t0p = performance.now();
        const bounds: [number, number, number, number] = [rect.west + 0.6, rect.south + 0.6, rect.east - 0.6, rect.north - 0.6];
        placement = placeFromField({ density: R(pl.masks.sage), trail: R(pl.masks.tracks), grass: R(pl.masks.grass), rabbit: R(pl.rabbit, 1), wet: R(pl.masks.wet) }, { bounds, stand: num('stand', SAGE_STAND), crown: num('crown', SAGE_CROWN) });
        timings['sage placed ms'] = Math.round(performance.now() - t0p);
        timings['sage plants'] = placement.count;
      }
      const nearOn = q.get('near') !== '0';
      const gmap = nearOn ? groundMap({ trail: R(pl.masks.tracks), grass: R(pl.masks.grass) }, placement, [rect.west, rect.south, rect.east, rect.north]) : null;
      if (gmap) ctx.onDispose(() => gmap.tex.dispose());
      lap('placement and map ms');
      const group = new Group();
      group.name = 'wyoming creek';
      const slab = new Mesh(latticeMesh(rect, cut.e0, cut.n0, 1, (e, n) => H1(e, n)), groundMaterial(w.textures.noise, tex, light, cut.e0, cut.n0, { near: nearOn, map: gmap }));
      slab.name = 'wyoming creek ground';
      const parts: Mesh[] = [slab];
      if (q.get('still') !== '0') {
        const skyFn = core ? valley.behind : hour ? hour.dome : (d: N): N => air.sky(d);
        const wg = waterMesh(pl, rect, cut.e0, cut.n0);
        if (wg) {
          const water = new Mesh(wg, waterMaterial(light, skyFn, cut.e0, cut.n0, false));
          water.name = 'wyoming creek water (still stand-in)';
          parts.push(water);
        }
        const fg = waterFaces(pl, rect, cut.e0, cut.n0, meshH);
        if (fg) {
          const faces = new Mesh(fg, waterMaterial(light, skyFn, cut.e0, cut.n0, true));
          faces.name = 'wyoming creek water face (still stand-in)';
          parts.push(faces);
        }
      }
      for (const mesh of parts) {
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = ctx.order.ground;
        group.add(mesh);
      }
      lap('meshes ms');
      return group;
    },

    borderHeight: (x: number, z: number) => (meshH ? meshH(z + cut.e0, x + cut.n0) : bedMin),

    build: (ctx: IslandContext) => {
      const pl = place;
      const Us = U;
      const H = meshH;
      if (!pl || !Us || !H || !light) throw new Error('wyoming creek: build before ground');
      const camera = ctx.camera;
      const sd = ctx.sunDirection;
      const toSun: [number, number, number] = [sd.z, sd.x, sd.y];
      const wind = record.wind.at_1600;

      const core = ctx.sky && ctx.sky.shown ? ctx.sky : null;
      const valley = valleyOf as Valley;
      // ---- the hour's sky behind the world. On the core's dome: a LAYER where nothing else is drawn (in the
      // transparent pass, near the far plane, depth tested): over the horizon the deck and its shafts laid over the
      // dome (premultiplied), under it the valley's air, opaque (valley.ts). Without the dome: the island's own sky
      // drawn first (?deck=0: none).
      const sky = new Mesh(new SphereGeometry(1, 64, 48), new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false }));
      const dir = normalize(positionLocal);
      const dReal = vec3(dir.z, dir.x, dir.y);
      const skyMat = sky.material as MeshBasicNodeMaterial;
      if (core) {
        const up = smoothstep(-0.00017, 0.00017, dReal.z);
        const l = hour && deckArg !== '0' ? hour.layer(dReal, true) : vec4(0, 0, 0, 0);
        skyMat.colorNode = mix(valley.lower(dReal), l.rgb, up);
        skyMat.opacityNode = mix(float(1), l.a, up);
        skyMat.transparent = true;
        skyMat.blending = CustomBlending;
        skyMat.blendSrc = OneFactor;
        skyMat.blendDst = OneMinusSrcAlphaFactor;
        skyMat.blendSrcAlpha = OneFactor;
        skyMat.blendDstAlpha = OneMinusSrcAlphaFactor;
        skyMat.fog = false;
        skyMat.toneMapped = false;
      } else {
        skyMat.colorNode = hour ? hour.dome(dReal) : light.air.sky(dReal);
      }
      sky.name = core ? 'wyoming creek sky layer (deck and valley over the dome)' : 'wyoming creek sky';
      sky.frustumCulled = false;
      sky.renderOrder = -1;
      ctx.world.add(sky);
      const wantSky = core ? true : deckArg !== '0';
      const skyR = core ? 0.97 : 0.5;
      sky.visible = wantSky;

      // ---- posed cameras
      let pose: Pose | null = null;
      let vantage: Vantage | null = null;
      let rolled = false;
      const css = (): [number, number] => [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
      const stand = (): void => {
        const [cw, ch] = css();
        if (view === 'down') vantage = downVantage(num('e', centre[0]), num('n', centre[1]), num('ppm', 8), cut, H, ch, Math.max(300, (ch / num('ppm', 8) / 2) * 12));
        else {
          pose = poseFor(view, poses);
          // 010 re-seated on this ground (FLAT_SEAT; &seat=e,n another), its eye 2.4 m over the ground there
          if (pose && view === 'flat') {
            const s = (q.get('seat') ?? '').split(',').map(Number);
            const at = s.length === 2 && s.every(Number.isFinite) ? s : FLAT_SEAT;
            pose = { ...pose, east: at[0], north: at[1], up: undefined, source: `${pose.source}, re-seated on the creek cut at (${at[0]}, ${at[1]})` };
          }
          vantage = pose ? poseVantage(pose, cut, H, cw, ch) : null;
        }
        if (!vantage) return;
        camera.up.set(...vantage.up);
        rolled = true;
        ctx.rig.setFree(vantage.position, vantage.target, vantage.fov);
      };
      if (view !== 'orbit') stand();
      const onResize = (): void => {
        if (rolled && ctx.rig.isFree) stand();
      };
      window.addEventListener('resize', onResize);
      ctx.onDispose(() => window.removeEventListener('resize', onResize));

      // ---- the sage, placed from the masks
      // (the far level draws a shrub as its card down to 1.5 device px a metre: every plant of the cut stands in the
      // orbit and in a posed view. The grass tufts from 60 device px a metre, about 70 m from an eye in the sage: at
      // 16 they reached 300 m, 28,000 tufts took the budget and every shrub past a few metres was thinned to a few
      // enlarged blades, the shards; at his 007 eye the budget's factor goes from 0.015 to 0.041. &grassPx= to compare)
      const sagePx = num('sagePx', VIEW.sagePx);
      let sage: Sage | null = null;
      let drive: ReturnType<typeof driveSage> | null = null;
      if (placement) {
        const bounds: [number, number, number, number] = [rect.west + 0.6, rect.south + 0.6, rect.east - 0.6, rect.north - 0.6];
        const tris = num('sageTris', posed ? 1_150_000 : VIEW.sageTris);
        sage = createSage({ heightAt: H, placement, look: 'a', wind: { speed: wind.speed_ms, fromDeg: wind.from_deg }, sun: toSun, bounds, minPx: sagePx, grassPx: q.has('grassPx') ? num('grassPx', VIEW.grassPx) : q.has('sagePx') ? undefined : VIEW.grassPx, triangles: tris, groundShade: true });
        ctx.hold(sage.ready);
        sage.object.rotation.y = -Math.PI / 2;
        sage.object.position.set(-cut.n0, 0, -cut.e0);
        sage.object.updateMatrixWorld(true);
        sage.object.name = 'wyoming creek sage';
        ctx.world.add(sage.object);
        const about = new Vector3(0, targetY, 0);
        const eyeAt = new Vector3();
        const D0 = VIEW.distance * size;
        const budgetFor = posed || q.has('sageTris') ? null : (c: PerspectiveCamera): number => tris * (1 + 0.6 * smooth01((D0 - eyeAt.setFromMatrixPosition(c.matrixWorld).distanceTo(about)) / (D0 - VIEW.minDistance)));
        drive = driveSage(sage, camera, budgetFor);
        const s = sage;
        ctx.onDispose(() => {
          ctx.world.remove(s.object);
          s.dispose();
        });
      }
      Us.sageOn.value = sage ? 1 : 0;
      Us.sageCut.value = sagePx;
      Us.stand.value = 1;
      Us.nearOn.value = q.get('near') === '0' ? 0 : 1;

      // ---- the trees: every crown of trees.bin inside the cut (conifers; cottonwood and willow as the module's aspens, a stand-in)
      let trees: Trees | null = null;
      if (q.get('trees') !== '0') {
        const F = 13;
        // trees.bin's own fields (creek.json trees.fields: east, north, up, height, radius, base, class, ...): the module
        // draws class 0 as spruce, 1 as cottonwood (a willow clump under 4.5 m), 2 and 3 as willow clumps
        const list: { east: number; north: number; class: number; height: number; radius: number; up: number; yawDeg: number }[] = [];
        const tb = pl.trees;
        for (let k = 0; k + F <= tb.length; k += F) {
          const e = tb[k];
          const n = tb[k + 1];
          const cls = tb[k + 6];
          if (e < rect.west || e > rect.east || n < rect.south || n > rect.north) continue;
          list.push({ east: e, north: n, class: cls, height: Math.max(1.5, tb[k + 3]), radius: tb[k + 4], up: tb[k + 2], yawDeg: ((k * 0.618034) % 1) * 360 });
        }
        timings['trees placed'] = list.length;
        trees = createTrees({ heightAt: H, density: () => 0, wind: { speed: wind.speed_ms, fromDeg: wind.from_deg }, sun: toSun, bounds: [rect.west, rect.south, rect.east, rect.north], place: list, triangles: num('treeTris', VIEW.treeTris) });
        // (one reveal: the trees are shown dressed, their maps in, not a frame later: Jack saw the room arrive piece by piece)
        ctx.hold(trees.ready);
        const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, toSun[2]));
        const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
        const share = (k: 'r' | 'g' | 'b'): number => Math.min(0.5, key[k] / Math.max(1e-6, key[k] + fill[k]));
        trees.uniforms.sunShare.value.set(share('r'), share('g'), share('b'));
        trees.uniforms.underCrown.value = 0.78;
        trees.object.rotation.y = -Math.PI / 2;
        trees.object.position.set(-cut.n0, 0, -cut.e0);
        trees.object.updateMatrixWorld(true);
        trees.object.name = 'wyoming creek trees';
        ctx.world.add(trees.object);
        const tr = trees;
        ctx.onDispose(() => {
          ctx.world.remove(tr.object);
          tr.dispose();
        });
      }

      // ---- every frame
      const camWorld = new Vector3();
      const target = new Vector3(0, targetY, 0);
      ctx.onFrame((dt, t) => {
        islandTime = t;
        if (clouds) clouds.update(frozen ?? t);
        if (rolled && !ctx.rig.isFree) {
          rolled = false;
          camera.up.set(0, 1, 0);
          // (no lookAt here since round four: the engine's free eye has its own heading; a look at the slab's middle fought it)
        }
        const s = ctx.sunDirection;
        Us.sun.value.set(s.z, s.x, s.y);
        Us.sunE.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
        Us.skyE.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity);
        Us.groundE.value.set(ctx.fill.groundColor.r, ctx.fill.groundColor.g, ctx.fill.groundColor.b).multiplyScalar(ctx.fill.intensity);
        camWorld.setFromMatrixPosition(camera.matrixWorld);
        Us.camReal.value.set(camWorld.z + cut.e0, camWorld.x + cut.n0, camWorld.y);
        const heightPx = sceneSize(ctx.renderer, drawn).y;
        Us.pxPerRad.value = heightPx / 2 / Math.tan((camera.fov * Math.PI) / 360);
        const cm = camera.matrixWorld.elements;
        Us.camFwd.value.set(-cm[10], -cm[8], -cm[9]).normalize();
        if (drive) drive.frame(dt, frozen ?? t);
        if (trees) trees.update(dt, frozen ?? t, camera, heightPx);
        sky.visible = wantSky;
        if (wantSky) {
          sky.position.copy(camWorld);
          sky.scale.setScalar(camera.far * skyR);
          sky.updateMatrixWorld();
        }
      });

      // ---- checks
      ctx.onDispose(() => {
        delete (window as unknown as { __wyoming?: unknown }).__wyoming;
      });
      (window as unknown as { __wyoming?: unknown }).__wyoming = {
        sage,
        trees,
        camera,
        timings,
        info: () => ({
          cut: { creek: true, tight, rect, e0: cut.e0, n0: cut.n0, width: cut.width, depth: cut.depth, baseY, targetY, cornerLow },
          sun: { utc: def.sun && 'utc' in def.sun ? def.sun.utc : null, engineTowardSunENU: [ctx.sunDirection.z, ctx.sunDirection.x, ctx.sunDirection.y] },
          deck: deckArg,
          view,
          pose,
          vantage,
          fov: camera.fov,
          world: world ? { lod: world.ground.stats } : null,
          sage: sage ? { ...sage.stats(), library: undefined } : null,
          selection: drive ? drive.stats() : null,
          trees: trees ? { ...trees.stats(), library: undefined } : null,
          timings,
          time: frozen ?? islandTime,
        }),
        heightAt: H,
        clouds: () => clouds,
      };
    },
  };
  return def;
}
