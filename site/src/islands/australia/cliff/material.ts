// The cliff's rock: the band table from his cover, drawn per pixel over two CC0 scanned sets, lit by the sun, the
// sky and the sunlit beach in front (bounce.ts).
//
// The units, top down (bands.json's cliff and the survey's summary; heights per station, cast onto this face from
// his traced rows, face.ts's `units` and `beds`): the Hesse Clay cap in red-brown over the brink, its upper edge the
// ragged soil-slip edge; the bank of soil and heath above it; the gold upper face (yellow grainstone) bedded every
// metre or two with dark lichen-streaked partings and three darker beds (38, 35 and 33 m in his frame); the pale
// cream bed; the overhang and the gold-to-grey change; the pitted burrowed band under it; the grey clay-rich lower
// third, streaked by seeps and flowstone "shawls". The per-pixel bed coordinate maps the local units onto one
// regional table (face.ts `bedY`), so the fine beds run parallel to the measured ones and the dip between his
// columns is carried.
//
// Colour is a unit's albedo times the scanned sets' grain about their own mean (cliff_side for the beds' texture,
// worn_rock_natural_01 for the pits; Poly Haven, CC0), laid from the side by world position at two scales so no
// repeat shows, fading to that mean as the pixel's footprint grows (mipmaps, and the partings through
// filteredPulsePeriodic), so nothing crawls in orbit. Streaks are a noise drawn long down the wall.
//
// Light: the engine's sun with its shadow (the face is in its own shade at his minute), the drawn sky through the
// face's own sky share (face.ts: what the overhangs above leave of it, as the material's ao), and the sunlit beach's
// light thrown back (bounce.ts), which is what makes the shaded face gold.
import { Color, DataTexture, Vector3, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Texture } from 'three/webgpu';
import { loadTexture } from '../../textures';
import { Fn, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, distance, dot, float, fwidth, max, min, mix, normalize, positionGeometry, positionWorld, pow, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { filteredPulse, filteredPulsePeriodic } from '../../tsl-helpers';
import type { IslandContext, TslNode } from '../../types';
import { stripBounce } from './bounce';
import { REF, SLOT_D, SLOT_HW, SLOT_REACH } from './face';
import { WALLSHAPE_HEIGHTS } from '../wallshape';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const BASE = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_textures`;

/** Albedos (sRGB), chosen so that under the island's light the face comes out as his cover has it (calibrated at his
 *  vantage: material.ts's head, the log). */
export const ALBEDO = {
  gold: 0xdbac7d,
  goldDeep: 0xbf9063,
  pale: 0xb89d80,
  burrowed: 0x8f7d68,
  grey: 0x968270,
  dark: 0x5e554c,
  cap: 0x6d5244,
  capTop: 0x7c5c48,
  bank: 0x7a6450,
  // (November 6, the shoulder: cliff/bank.ts) his slip's red-brown soil (his cover: the soil pixels on the slip, median
  // 86,69,60 as displayed) and the closed bank's floor between its plants: crowns over dark gaps (his near stretch's
  // heath, median 69,74,49 as displayed)
  slip: 0x9a6a52,
  bankFloor: 0x3a3a2a,
  bankCrown: 0x6a6e4c,
  green: 0x5a5c3a,
  shrub: 0x2c3320,
  talus: 0x7d7262,
  seep: 0x2f2e2d,
  flow: 0xb8b2a8,
};
/** (the cliff lane's final round; ?wallshape=1&wallmap=1 only) The bank's slip paint over the cap, times this (linear):
 *  his slope there, read through his cover over the bank's own pixels from his spot (the bank above the cap's top,
 *  eroded 14 px), is a dull olive-brown, median (86, 71, 59) and its soil (88, 71, 60); ours read (63, 54, 45) and
 *  (63, 46, 44), too dark and too red for its green. Fitted at his spot (soil (87, 71, 61) with it), checked through
 *  DSC_9121's solved camera (his (82, 67, 59) in the cover's edit; ours (64, 46, 42) to (88, 70, 59)). PATCH-FINAL.md. */
export const SLOPE_GAIN: [number, number, number] = [1.9, 2.2, 2.05];

/** The beach and the sea in front (linear albedos for the light they throw back): def.ts's beach tint, and beyond
 *  the wet line the surf, which his cover and Sentinel-2 show white for 100 to 200 m out (the foam as he
 *  photographed it in the sun, 160,176,185, over clear water). */
export const SAND = new Color(0xd6b294);
export const SEA = new Color(0xa8b8c0);

/** The stain map's dark channel is his darkening (1 minus his ratio to the face's own light) over 0.8, from a ratio of
 *  0.95 (make_face.py's stain_map); the veils together never darken the rock past DARK_MAX (his seep's head is 0.16 to
 *  0.2 of its light as displayed; the display's toe takes a scene ratio of 0.32 to about 0.18). */
const DARK_SPAN = 0.8;
const DARK_MAX = 0.68;
/** How strongly the streaks carry a mark's density (each noise's spread about its mean times this). */
const STREAK = { run: 2.6, curtain: 2.2, mottle: 2.2 };
/** (round four, cliffs) The face's occlusion by its own relief (face.ts `occ`, make_face.py's occlusion) as a power on
 *  the sky's light and the beach's: the face is in shade all afternoon, so a recess reads only by what it is denied. */
const OCC_POW = { sky: 1.6, beach: 1.3 };
/** (cliffs2) The sky's light by direction. The engine's drawn sky (light.ts skyTexture) is a zenith-to-horizon ramp
 *  with a narrow glow round the sun and a uniform ground under the horizon, so its light on a vertical face is the same
 *  for every bearing (0.3% between faces looking 190 and 220 degrees; cliffs2/py/skyirr.py) and greater on an
 *  underside than on a ledge's top (its ground is brighter than its zenith). The dome the island shows is Preetham's
 *  sky (T = 2, the sun at 341.6 and 51.3: sky.ts, pipeline/island_sky.py), brighter toward the horizon and the sun's
 *  side; its share of the face's light (0.43 of the drawn sky's on a vertical face, the rest its ground, kept) taken
 *  by direction and divided by the drawn sky's, fitted over the face's normals (bearings 130 to 300, tilts -80 to 80;
 *  rms 0.006) as a polynomial in the normal's height ny and its cosine to the sun ns:
 *  D = c0 + c1 ny + c2 ny^2 + c3 ns + c4 ns^2. 1 on a vertical face looking 206 degrees (the calibration's). */
const SKY_DIR = [1.0805, -0.1661, -0.1375, 0.2441, 0.1319];
/** (round four, cliffs) How much of the fine beds' tones, partings and dark beds is left when a pixel covers
 *  FAR_FP metres or more (about 250 m off at his screen): at 100 to 300 m they read as paint ruled across the shapes. */
const FAR_KEEP = 0.4;
/** (round five, faces) Beyond his frame (the face's photo weight 0): the tall weathering columns' tones (greyer and
 *  darker, lighter and creamier), how much the grey lower third is lifted, how much grey the deepest recesses take,
 *  and the share of the rock's chroma taken out near and far (his faces at 100 to 300 m: chroma 11.5 in his cover
 *  at 200 m against our 14 to 19; cliffs3's COMPARE). */
const R5 = {
  // (faces6) the columns' tones 1.15 of faces4's and the chroma taken out 0.41/0.55 (was 0.3/0.45): the 10-60 m share
  // at 002/008 0.641/0.700 -> 0.617/0.688 (his 0.62/0.58), chroma 13.3/15.7 -> 12.2/14.4 (his 12.0)
  colDark: [0.816, 0.816, 0.793] as [number, number, number],
  colLight: [1.08, 1.08, 1.0] as [number, number, number],
  lowLift: 1.45,
  recess: 0.45,
  recessTint: [0.64, 0.63, 0.6] as [number, number, number],
  desat: [0.41, 0.55] as [number, number],
  /** the chroma is taken toward this buff, not toward grey: under the sand's warm bounce a grey albedo comes out pink */
  buff: [1.08, 1.0, 0.76] as [number, number, number],
};
const FAR_FP: [number, number] = [0.012, 0.06];
/** (round five, faces4) The occlusion's shade beyond his frame, crisp: read per pixel (the texture, not the vertices),
 *  kept only where the sky's occlusion (1 minus) passes `t` or the beach's passes `t + tb` (over a ledge the beach it
 *  hides is mostly the near sand in the cliff's own shadow), its edge a pixel wide and ragged: the sky's by runs drawn
 *  down the wall (two sets, `run` and `run2`: across, up, metres; their spreads `jit`, `jit2`), both by a fine mottle
 *  (`fine`). Inside, the shade is the occlusion's own, at least `floor`, times `gain` (so its edge is a step). */
const OCC_CRISP = { t: 0.45, tb: 0.15, run: [0.3, 2.5] as [number, number], jit: 0.05, run2: [1.2, 7] as [number, number], jit2: 0.07, fine: 0.035, gain: 1.0, floor: 0.5, soft: 0.35 };
/** (round five, faces5) The shape's light crisp beyond his frame (cliffMaterial's nLit): the turn from the wall's own
 *  normal (1 - cos) where the arris falls, the turn's gain either side of it, and the runs' spread on it. */
const NCRISP = { t: 0.05, lo: 0.3, hi: 1.8, jit: 0.02, comp: 0.25 };
/** (round five, faces6) The overhang's shade beyond his frame graded by the sky's occlusion (1 minus): none below the
 *  first, full past the second. */
const MKW_SOFT: [number, number] = [0.25, 0.65];
/** (round five, faces6) The slots crisp at his pose 12: where the sky's occlusion changes across the screen (its share of
 *  the screen gradient from v[0] to v[1]) the crisp core's threshold is t, and the trough's light outside it takes the
 *  wall's normal from n[0] to n[1] of the occlusion. */
const SLOTC = { t: 0.28, n: [0.03, 0.15] as [number, number], v: [0.55, 0.8] as [number, number] };
/** (round five, faces7) The slots and clefts cut per pixel (cliffMaterial): the walls at w of the groove's half-width
 *  either side (make_face.py's half-width, 0.6 to 1.5 m: at 0.8 the 2-20 m share at 002/008 went 0.491/0.470 to
 *  0.451/0.461, at 0.62 0.514/0.498, his 0.533/0.497), ragged by jit (m), its line wandering wan (m), the floor dk of
 *  its depth in, and fill of the light the walls deny it given back (between them: at 0.15 the floor near black, the
 *  100 m face's fine contrast 0.46 against today's 0.24 and his 0.15; at 0.3, 0.40 and the 2-20 m share 0.534/0.503). */
const SLOT = { w: 0.62, dk: 1.0, jit: 0.05, fill: 0.3, wan: 0.12 };
/** (round five, faces3) The beds where the face changes tier (make_face.py's TIER_BEDS, bed heights): the weathering
 *  columns change there too, so the tone does not run on through a bench or an overhang (lab: ?cliffcoltier=0). */
const TIER_BEDS = [24.6, 29.4, 41.8];
/** The noise texture's channel means (its spread is about 0.15 a channel, 0.11 for two scales mixed). */
const NMEAN = { r: 0.495, g: 0.551, b: 0.512, a: 0.522 };
/** His stains' colour as a chroma (linear colour over its luminance) in the albedo, so that under the island's warm
 *  light (the sunlit sand's bounce warms the shaded face by about 1.13, 0.93, 0.80) they come out as his cover has
 *  them from his vantage: the seep and the upper face's streaks 1.28, 0.94, 0.71 (his gold face 1.56, 0.89, 0.49), the
 *  lower third's stains 1.38, 0.92, 0.73 over the alcove to 1.10, 0.99, 0.87 right of it, the wash his face between
 *  them, 1.34, 0.92, 0.77 and 1.18, 0.97, 0.80 (the bounce warms the lower third more than the upper face), his moss 0.84 to 0.99, 1.03 to 1.07, 0.75, his flowstone column 1.13
 *  to 1.19, 0.95, 0.90 to 1.11. */
const CHROMA = {
  stain: [1.14, 0.985, 0.74] as [number, number, number],
  stainLow: [1.16, 0.97, 0.8] as [number, number, number],
  wash: [1.0, 1.0, 0.96] as [number, number, number],
  moss: [0.76, 1.08, 0.9] as [number, number, number],
  flow: [0.98, 0.99, 1.17] as [number, number, number],
};

/** His cover's marks on his wall (make_face.py's stain map; cliff.ts): dark, green, pale over the wall's s and y. */
export interface StainMap { texture: DataTexture; wall: number; s0: number; ds: number; ns: number; y0: number; dy: number; ny: number }
/** (faces4) The face's occlusion as a texture (face.ts occMap): walls stacked `stride` rows apart, rows from y0 every dy. */
export interface OccTex { texture: DataTexture; width: number; height: number; stride: number; y0: number; dy: number }
/** (November 6, the shoulder) The bank's bare share per station (cliff/bank.ts bareTexture): a row per wall. */
export interface BareTex { texture: DataTexture; width: number; rows: number }
/** (the cliff lane, November 19; `?wallmap=1`) His cover's colour as wall A's stone (cliff/wall_map.py): rgb the albedo
 *  sRGB-encoded at gamma 2.2, a where it is used, over the wall's (s, y) from (s0, y0) every (ds, dy); grey: the lab's
 *  flat grey under the mask (`?wallmapgrey=0.5`, the light-only capture wall_map.py divides by). */
export interface WallMap { texture: DataTexture; wall: number; s0: number; ds: number; ns: number; y0: number; dy: number; ny: number; grey: number | null }
export interface CliffTextures { bedDiff: Texture; bedNor: Texture; pitDiff: Texture; pitNor: Texture; soil: Texture; noise: DataTexture; relief: Texture; stain?: StainMap | null; occ?: OccTex | null; slot?: OccTex | null; bare?: BareTex | null; wallmap?: WallMap | null }

/** Near the wall map's colour is read from a coarse level (WALLMAP_NEAR: [full coarse within, sharp beyond] metres from the
 *  eye, and the level: 3.5 is about 1.1 m): his pixels on the wall are 3 to 25 cm and filled between, and close up they
 *  read as a photograph's smears stretched over the rock; coarse, they are the stone's colour under the scan's own grain. */
export const WALLMAP_NEAR = { from: 40, to: 110, level: 3.5 };

/** The wall map at a station s and height y of its wall: the stone's linear colour and the share it takes (0 off the map). */
export function wallMapAt(W: WallMap, s: N, y: N): { col: N; mask: N } {
  const u: N = s.sub(W.s0).div(W.ns * W.ds).add(0.5 / W.ns);
  const v: N = y.sub(W.y0).div(W.ny * W.dy).add(0.5 / W.ny);
  const t: N = texture(W.texture, vec2(u, v));
  const tc: N = texture(W.texture, vec2(u, v)).level(float(WALLMAP_NEAR.level));
  const far: N = smoothstep(WALLMAP_NEAR.from, WALLMAP_NEAR.to, distance(cameraPosition, positionWorld));
  const inside: N = step(0, u).mul(step(u, 1)).mul(step(0, v)).mul(step(v, 1));
  const col: N = W.grey !== null ? vec3(W.grey) : pow(max(mix(tc.rgb, t.rgb, far), vec3(0)), vec3(2.2));
  return { col, mask: t.a.mul(inside) };
}

export async function loadTextures(ctx: IslandContext): Promise<CliffTextures> {
  labSwitches(ctx);
  // decoded off the main thread, one decode per file shared by the cliff and the stacks (textures.ts)
  const load = (set: string, map: 'diff' | 'nor'): Promise<Texture> =>
    loadTexture(`${BASE}/${set}/${map}.webp`, {
      name: `australia cliff ${set}/${map}`,
      colorSpace: map === 'diff' ? SRGBColorSpace : NoColorSpace,
      anisotropy: LAB.aniso ?? (ctx.governor.tier >= 2 ? 1 : Math.min(8, ctx.renderer.getMaxAnisotropy())),
      share: true,
    });
  // the close skin (round three): the stacks' scanned height of pitted limestone (stacks/material.ts, one decode
  // shared), read the same way
  const relief = loadTexture(`${BASE.replace(/_textures$/, 'australia/stacks')}/relief.webp`, {
    name: 'australia rock relief',
    colorSpace: NoColorSpace,
    anisotropy: LAB.aniso ?? (ctx.governor.tier >= 2 ? 1 : Math.min(8, ctx.renderer.getMaxAnisotropy())),
    share: true,
  });
  const [bedDiff, bedNor, pitDiff, pitNor, soil, rel] = await Promise.all([
    load('cliff_side', 'diff'),
    load('cliff_side', 'nor'),
    load('worn_rock_natural_01', 'diff'),
    load('worn_rock_natural_01', 'nor'),
    load('brown_mud_leaves_01', 'diff'),
    relief,
  ]);
  const noise = noiseTexture();
  ctx.onDispose(() => [bedDiff, bedNor, pitDiff, pitNor, soil, noise, rel].forEach((t) => t.dispose()));
  return { bedDiff, bedNor, pitDiff, pitNor, soil, noise, relief: rel };
}

/** A tileable noise, 256 x 256, four channels of smoothed lattice noise (periods 8, 16, 32, 64 summed), mipmapped. */
function noiseTexture(): DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  let seed = 20261008;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(n * n);
    let amp = 0.5;
    let total = 0;
    for (const period of [8, 16, 32, 64]) {
      const lat = Float32Array.from({ length: period * period }, rand);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const x = (i / n) * period;
          const y = (j / n) * period;
          const x0 = Math.floor(x);
          const y0 = Math.floor(y);
          const fx = x - x0;
          const fy = y - y0;
          const sx = fx * fx * (3 - 2 * fx);
          const sy = fy * fy * (3 - 2 * fy);
          const at = (a: number, b: number): number => lat[(b % period) * period + (a % period)];
          const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
          const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
          sum[j * n + i] += (top + (bot - top) * sy) * amp;
        }
      }
      total += amp;
      amp *= 0.55;
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < n * n; k++) {
      lo = Math.min(lo, sum[k]);
      hi = Math.max(hi, sum[k]);
    }
    for (let k = 0; k < n * n; k++) data[k * 4 + ch] = Math.round((255 * (sum[k] - lo)) / (hi - lo));
    void total;
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.name = 'australia cliff noise';
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** (faces2) lab switches for the softness's cause: ?cliffaniso=n, ?clifflod=bias (the grain's and the skin's sharp
 *  reads), ?cliffgrain=k (the scanned grain's contrast), ?cliffcav=k (the skin's cavity), ?cliffside=x|z (one side
 *  projection), ?cliffstripe=1 (the fine beds kept far off) */
const LAB: { aniso?: number; lod: number; grain: number; cav: number; side: string | null; stripe: boolean; stretch: number; g13: number; pocket: number; cluster: number; crisp: number; gS: number; col: number; recess: number; streak: number; lowLift: number; colTier: number } = { crisp: 0, gS: 0.7, col: 1, recess: 1, streak: 1, lowLift: 1.45, colTier: 1, lod: 0, grain: 1, cav: 1, side: null, stripe: false, stretch: 2.4, g13: 0.6, pocket: 0.44, cluster: 0.16 };
/** (faces2) The hollows: the scan's two scales (metres a repeat, along and up), the coarse mip their depth is taken
 *  under, how much the cut drops in their clusters, and their darkening (more where deeper). */
const POCKET = { scale: [[30, 13], [43, 19]] as [number, number][], lod: 2, blur: 7, cluster: 0.16, parting: 0.06, dark: 0.45 };
function labSwitches(ctx: IslandContext): void {
  const q = (k: string): string | null => ctx.query.get(k);
  LAB.aniso = q('cliffaniso') ? Number(q('cliffaniso')) : undefined;
  LAB.lod = Number(q('clifflod') ?? 0);
  LAB.grain = Number(q('cliffgrain') ?? 1);
  LAB.cav = Number(q('cliffcav') ?? 1);
  LAB.side = q('cliffside');
  LAB.stripe = q('cliffstripe') === '1';
  LAB.stretch = Number(q('cliffstretch') ?? 2.4);
  LAB.g13 = Number(q('cliffg13') ?? 0.6);
  LAB.pocket = Number(q('cliffpocket') ?? 0.44);
  LAB.crisp = Number(q('cliffcrisp') ?? 0);
  LAB.gS = Number(q('cliffgs') ?? 0.7);
  LAB.col = Number(q('cliffcol') ?? 1);
  LAB.recess = Number(q('cliffrecess') ?? 1);
  LAB.streak = Number(q('cliffstreak') ?? 1);
  LAB.lowLift = Number(q('clifflowlift') ?? R5.lowLift);
  LAB.colTier = Number(q('cliffcoltier') ?? 1);
  LAB.cluster = Number(q('cliffcluster') ?? POCKET.cluster);
}

const lin = (hex: number): N => {
  const c = new Color(hex);
  return vec3(c.r, c.g, c.b);
};

export interface CliffMaterialOptions {
  /** Scale on the light the beach throws back (the calibration against his pixels). */
  bounce: number;
  /** Scale on the sky's light (the material's ao: the drawn sky's lower half is the sea's and the sky's colour,
   *  where the face's lower half sees the beach, which `bounce` carries). */
  sky: number;
}

/**
 * The cliff's material. Vertex attributes (face.ts): position and normal with their morph targets `coarse` and
 * `coarseNormal` and the `morph` range; `cliff` (s + wall x 10000, talus share, sky share, his-frame weight);
 * `units` (the grey change, the pale bed's top, the brink, the cap's top); `beds` (the three dark beds, the
 * photographed marks); `bounce` (height over the beach, where its sunlit part begins and ends, the beach's height).
 */
export function cliffMaterial(ctx: IslandContext, tex: CliffTextures, o: CliffMaterialOptions): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'australia cliff';
  const lean = ctx.governor.tier >= 2;

  // ---- the morph (vertex): each vertex slides to the next level's place as its distance nears its range's end
  const P: N = positionGeometry;
  const range: N = attribute('morph', 'vec2');
  const k: N = smoothstep(range.x, range.y, distance(cameraPosition, P));
  m.positionNode = mix(P, attribute('coarse', 'vec3'), k);
  const nGeo: N = normalize(mix(attribute('normal', 'vec3'), attribute('coarseNormal', 'vec3'), k)).toVarying('vCliffN');

  const A: N = attribute('cliff', 'vec4');
  const U4: N = attribute('units', 'vec4');
  const B4: N = attribute('beds', 'vec3');
  const MK: N = attribute('marks', 'vec4');
  const BO: N = attribute('bounce', 'vec3');
  const SEAW: N = attribute('sea', 'vec2');
  const OC: N = attribute('occ', 'vec2');
  // (faces5) lab: ?cliffphoto=k scales the photo weight (0: every r5 change applies in his frame too, for the cause)
  const photoK = Number(ctx.query.get('cliffphoto') ?? 1);
  const Aw: N = photoK === 1 ? A.w : A.w.mul(photoK);
  // lab: ?cliffocc=0 leaves the relief's occlusion out
  const occOn = ctx.query.get('cliffocc') !== '0';
  // (faces4) lab: ?cliffshade=u,l,n,b leaves out, for the soft grid's cause: u the overhang's shade (marks w), l the sky
  // the overhangs above leave (cliff z), n the shape's normal in the light (the wall's own normal instead), b the bed
  // bands (the dark beds, the beds' tones, the partings)
  const SH = new Set((ctx.query.get('cliffshade') ?? '').split(','));
  const bedsK = SH.has('b') ? 0 : 1;
  // ---- (round five, faces4) the occlusion per pixel and its shade crisp beyond his frame (OCC_CRISP). Read per vertex
  // its metre texel was drawn again at the level's spacing, and its ramps were the soft grid: the slots' and clefts'
  // dark bars (93% of their darkness at 100 m, 78% at 300 m) and a quarter of the bands, their edges 90 cm wide (38 cm
  // without it). lab: ?cliffoccpx=0 the per-vertex occlusion everywhere (the before); ?cliffoct=, ?cliffocj=,
  // ?cliffocf=, ?cliffocg= the crisp shade's threshold, runs, mottle and gain
  const OT = tex.occ;
  const ocOn = !!OT && ctx.query.get('cliffoccpx') !== '0' && ctx.query.get('cliffr5') !== '0';
  const qn = (k: string, v: number): number => (ctx.query.get(k) !== null && Number.isFinite(Number(ctx.query.get(k))) ? Number(ctx.query.get(k)) : v);
  const OCt = qn('cliffoct', OCC_CRISP.t);
  const OCj = qn('cliffocj', OCC_CRISP.jit);
  const OCf = qn('cliffocf', OCC_CRISP.fine);
  const OCg = qn('cliffocg', OCC_CRISP.gain);
  const OCl = qn('cliffocl', OCC_CRISP.floor);
  const OCs = qn('cliffocs', OCC_CRISP.soft);
  const OCtb = qn('cliffoctb', OCC_CRISP.tb);
  const outside: N = ocOn ? float(1).sub(Aw).clamp(0, 1) : float(0);
  let OCx: N = OC.x;
  let OCy: N = OC.y;
  let ocCore: N = float(1);
  let OCr: N = OC.x;
  let ocDbg: N = vec3(OC.x, OC.y, 0);
  let ocQS: N = float(1).sub(OC.x);
  let ocVert: N = float(0);
  // lab: faces6's slots are off by default (the lead's call: pose 12's bars 41 to 39 cm only, while the 2-20 m share
  // went 0.491/0.472 to 0.463/0.450 against his 0.533/0.497, and 100 m edges 36 cm against his 44); ?cliffslotc=1
  // puts them in, ?cliffslotc=t,n0,n1 sets them
  const scq = (ctx.query.get('cliffslotc') ?? '').split(',').map(Number);
  const SC = { on: (ctx.query.get('cliffslotc') ?? '0') !== '0', t: SLOTC.t, n: SLOTC.n };
  if (scq.length === 3 && scq.every(Number.isFinite)) [SC.t, SC.n[0], SC.n[1]] = scq;
  if (ocOn && OT) {
    const sW: N = A.x.sub(A.x.div(10000).floor().mul(10000));
    const wI: N = A.x.div(10000).floor();
    const op: N = texture(OT.texture, vec2(sW.add(0.5).div(OT.width), wI.mul(OT.stride).add(positionWorld.y.sub(OT.y0).div(OT.dy)).add(0.5).div(OT.height)));
    const qS: N = float(1).sub(op.r);
    const qB: N = float(1).sub(op.g);
    const nz = (a: number, b: number, ss: N, yy: N, ch: 'r' | 'g' | 'b' | 'a'): N =>
      texture(tex.noise, vec2(ss.div(a * 8), yy.div(b * 8)))[ch].mul(0.6).add(texture(tex.noise, vec2(ss.add(37.1).div(a * 0.382 * 8), yy.add(5.3).div(b * 0.447 * 8)))[ch].mul(0.4));
    const yW: N = positionWorld.y;
    const jit: N = nz(OCC_CRISP.run[0], OCC_CRISP.run[1], sW.add(17.3), yW, 'g').sub(NMEAN.g).div(0.11).mul(OCj)
      .add(nz(OCC_CRISP.run2[0], OCC_CRISP.run2[1], sW.add(91.1), yW, 'r').sub(NMEAN.r).div(0.11).mul(OCC_CRISP.jit2 * (OCj / OCC_CRISP.jit)))
      .add(nz(0.16, 0.2, sW.add(5.9), yW, 'b').sub(NMEAN.b).div(0.11).mul(OCf));
    // the runs only on the sky's shade (under an overhang the stains run down from it); over a ledge, where the
    // beach's is, the mottle only (the runs there went up)
    const fineJ: N = nz(0.16, 0.2, sW.add(5.9), yW, 'b').sub(NMEAN.b).div(0.11).mul(OCf);
    const qmS: N = qS.add(jit);
    const qmB: N = qB.add(fineJ);
    const owS: N = fwidth(qmS).mul(0.75).add(0.002);
    const owB: N = fwidth(qmB).mul(0.75).add(0.002);
    // (faces6) where the sky's occlusion changes across the screen (a slot or a cleft, not the shade under a lip or over
    // a bench) the core is taken lower (SLOTC.t), so the slot's whole run is drawn crisp, not its soft trough
    const gX: N = dFdx(qS).abs();
    const gY: N = dFdy(qS).abs();
    ocVert = SC.on ? smoothstep(SLOTC.v[0], SLOTC.v[1], gX.div(gX.add(gY).add(1e-4))).mul(outside) : float(0);
    const tS: N = mix(float(OCt), float(SC.t), ocVert);
    ocCore = max(smoothstep(tS.sub(owS), tS.add(owS), qmS), smoothstep(float(OCt + OCtb).sub(owB), float(OCt + OCtb).add(owB), qmB)).toVar();
    // inside, at least `floor` (so the edge is a step, not the ramp's foot), the deeper sides kept
    const qq = qS.max(qB).max(1e-4);
    const lift: N = max(qq, float(OCl)).div(qq);
    // and `soft` of the occlusion's own shade everywhere (the broad tone of a recess, at 10 to 60 m his faces' vertical
    // structure, and its grey: without it the chroma rose 2 and the 10-60 m share went 0.04 to 0.08 horizontal)
    const kS: N = mix(float(OCs), lift.mul(OCg), ocCore);
    OCx = mix(OC.x, float(1).sub(qS.mul(kS)).clamp(0, 1), outside);
    OCy = mix(OC.y, float(1).sub(qB.mul(kS)).clamp(0, 1), outside);
    OCr = mix(OC.x, op.r, outside);
    ocDbg = vec3(qS, ocCore, qB);
    ocQS = qS;
  }
  // the sky an overhang above leaves (cliff z: the column's own, 18 m under it) beyond his frame left to the occlusion
  const Az: N = SH.has('l') ? float(1) : ocOn ? mix(A.z, float(1), outside) : A.z;
  // the overhang's shade (marks w, 7 m under any overhang) beyond his frame only where the occlusion's is.
  // (faces6) graded by the sky's occlusion itself, not cut by the crisp core: gated by the core, whose edge carries the
  // runs, its 0.8 of the bounce made the drip fringe under the pale lip (a comb of teeth, read as paint; ?cliffshade=u
  // took 3/4 of it, ?cliffocj=0 its teeth). lab: ?cliffmkw=core the faces4 gate, ?cliffmkw=0 none beyond his frame
  const mkwQ = ctx.query.get('cliffmkw');
  const MKw: N = SH.has('u') ? float(0) : !ocOn ? MK.w
    : mix(MK.w, mkwQ === '0' ? float(0) : MK.w.mul(mkwQ === 'core' ? ocCore : smoothstep(MKW_SOFT[0], MKW_SOFT[1], ocQS)), outside);
  const LUMA = vec3(0.2126, 0.7152, 0.0722);

  const wp: N = positionWorld;
  const nW: N = normalize(nGeo);
  // ---- (round five, faces5) the shape's light crisp beyond his frame. The bake's slots, clefts and lips are troughs
  // and shelves a few metres across, drawn at the levels' 0.6 to 1.2 m spacing, so their light came and went over
  // metres: the soft dark bars at his pose 12 (45% of their darkness the normal's light, 43% the occlusion's). Rock
  // turns at an arris: where the normal turns from the wall's own (its seaward normal) by less than NCRISP.t it is
  // drawn nearer the wall's (gain lo), past it the full turn and more (gain hi), the edge a pixel wide and ragged by
  // runs down the wall. The light only (nLit); the grain's projection keeps the smooth normal. Lab only (off by
  // default: at pose 12 the bars' edge 43 -> 38 cm, but at 100 m 46 -> 53 cm and chroma +0.3): ?cliffnc=t,lo,hi,jit,comp
  // (NCRISP's values: ?cliffnc=0.05,0.3,1.8,0.02,0.25)
  let nLit: N = nW;
  const ncq = (ctx.query.get('cliffnc') ?? '').split(',').map(Number);
  const NC = { t: NCRISP.t, lo: NCRISP.lo, hi: NCRISP.hi, jit: NCRISP.jit, comp: NCRISP.comp };
  if (ncq.length === 5 && ncq.every(Number.isFinite)) [NC.t, NC.lo, NC.hi, NC.jit, NC.comp] = ncq;
  if (ncq.length === 5 && ncq.every(Number.isFinite) && ctx.query.get('cliffr5') !== '0') {
    const sC: N = A.x.sub(A.x.div(10000).floor().mul(10000));
    const nzC = (a: number, b: number, ss: N, yy: N, ch: 'r' | 'g' | 'b' | 'a'): N =>
      texture(tex.noise, vec2(ss.div(a * 8), yy.div(b * 8)))[ch].mul(0.6).add(texture(tex.noise, vec2(ss.add(37.1).div(a * 0.382 * 8), yy.add(5.3).div(b * 0.447 * 8)))[ch].mul(0.4));
    const nRef: N = normalize(vec3(SEAW.x, 0, SEAW.y));
    const turn: N = float(1).sub(dot(nW, nRef));
    const jitC: N = nzC(0.35, 2.8, sC.add(29.3), wp.y, 'a').sub(NMEAN.a).div(0.11).mul(NC.jit)
      .add(nzC(0.14, 0.18, sC.add(3.1), wp.y, 'g').sub(NMEAN.g).div(0.11).mul(NC.jit * 0.5));
    const tq: N = turn.add(jitC);
    const fwC: N = fwidth(tq).mul(0.75).add(0.002);
    const arris: N = smoothstep(float(NC.t).sub(fwC), float(NC.t).add(fwC), tq);
    const kC: N = float(1).sub(Aw).clamp(0, 1);
    // the turn as an angle about the wall's normal: under the arris taken down by lo; past it a facet: at least the
    // arris' angle times hi, the turn's own variation over it pressed by comp (so a slot's side reads as a plane)
    const cosT: N = dot(nW, nRef).clamp(-1, 1);
    const dT: N = nW.sub(nRef.mul(cosT));
    const dir: N = dT.div(dT.length().max(1e-5));
    const ang: N = dT.length().clamp(0, 1).asin().mul(step(float(0), cosT).mul(2).sub(1)).add(float(Math.PI / 2).mul(float(1).sub(step(float(0), cosT)))).toVar();
    const thT = Math.acos(1 - NC.t);
    const ang2: N = mix(ang.mul(NC.lo), float(thT * NC.hi).add(ang.sub(thT).max(0).mul(NC.comp)), arris);
    nLit = normalize(mix(nW, nRef.mul(ang2.cos()).add(dir.mul(ang2.sin())), kC));
  }
  // (faces6) beyond his frame, in a slot's soft trough (the sky's occlusion, 1 minus, from SLOTC.n[0] to n[1], changing
  // across the screen) but outside its crisp core, the light takes the wall's own normal: the trough's walls, a metre or
  // two of the bake's 1 m stations, lit as the wall, and the slot drawn by its crisp core alone
  if (ocOn && SC.on) {
    const kF: N = smoothstep(SC.n[0], SC.n[1], ocQS).mul(float(1).sub(ocCore)).mul(ocVert);
    nLit = normalize(mix(nLit, normalize(vec3(SEAW.x, 0, SEAW.y)), kF));
  }
  const sunDir = uniform(new Vector3(0, 1, 0));
  const placeSun = (): void => {
    (sunDir.value as Vector3).copy(ctx.sunDirection as Vector3).normalize();
  };
  placeSun();
  ctx.onFrame(placeSun);
  // ---- (round five, faces7) the slots cut per pixel (face.ts slotMap; make_face.py leaves them out of the field). Each
  // is a groove: walls square to the face SLOT.w of its half-width either side of its line (ragged by SLOT.jit), its
  // floor SLOT.dk of its depth in. The eye's ray through the pixel goes in until it meets the floor or a wall (the
  // groove's own parallax: obliquely one wall shows, the floor narrows), and what it meets is lit as a groove's
  // surface is: its normal, and what the walls leave it of the sky and the beach (cosine-weighted, the groove taken as
  // long: the floor between its two walls, a wall over the far lip), lifted by SLOT.fill for the light between the
  // walls. Its edges are a pixel wide wherever it is, not the stations' metre. Lab: ?cliffslot=0 leaves them out
  // (the field without its troughs: with FACE_SLOT_FIELD=1 at bake, the before); ?cliffslot=w,dk,jit,fill[,wan]
  let slotVis: N = float(1);
  let slotDbg: N = vec3(0);
  const slq = (ctx.query.get('cliffslot') ?? '').split(',').map(Number);
  const SL = { ...SLOT };
  if (slq.length >= 4 && slq.every(Number.isFinite)) [SL.w, SL.dk, SL.jit, SL.fill, SL.wan] = [...slq, SL.wan];
  const STx = tex.slot;
  if (STx && ctx.query.get('cliffslot') !== '0' && ctx.query.get('cliffr5') !== '0') {
    const sS: N = A.x.sub(A.x.div(10000).floor().mul(10000));
    const wS: N = A.x.div(10000).floor();
    const sp: N = texture(STx.texture, vec2(sS.add(0.5).div(STx.width), wS.mul(STx.stride).add(wp.y.sub(STx.y0).div(STx.dy)).add(0.5).div(STx.height)));
    const valid: N = float(1).sub(smoothstep(0.04, 0.12, min(sp.a, float(1).sub(sp.a))));
    // the line wanders a little down the wall (wan m over about 3 m: a cleft's joint is not ruled)
    const nW3: N = texture(tex.noise, vec2(sS.div(40 * 8).add(0.71), wp.y.div(3 * 8)));
    const dT: N = sp.r.mul(2 * SLOT_REACH).sub(SLOT_REACH).sub(nW3.r.sub(NMEAN.r).div(0.15).mul(SL.wan));
    const Dp: N = sp.b.mul(SLOT_D * SL.dk);
    const gate: N = valid.mul(float(1).sub(A.y)).mul(step(wp.y, U4.w)).mul(smoothstep(0.03, 0.25, Dp));
    // the walls either side, each ragged on its own (the noise's slow along the wall: the same at every pixel of a row)
    const hw: N = sp.g.mul(SLOT_HW * SL.w);
    const nE: N = texture(tex.noise, vec2(sS.div(40 * 8), wp.y.div(0.7 * 8)));
    const nE2: N = texture(tex.noise, vec2(sS.div(40 * 8).add(0.37), wp.y.div(0.23 * 8)));
    const xR: N = hw.add(nE.r.sub(NMEAN.r).add(nE2.g.sub(NMEAN.g).mul(0.5)).div(0.15).mul(SL.jit)).max(0.08);
    const xL: N = hw.add(nE.b.sub(NMEAN.b).add(nE2.a.sub(NMEAN.a).mul(0.5)).div(0.15).mul(SL.jit)).max(0.08).negate();
    const Wd: N = xR.sub(xL);
    // the groove's frame: the facet's own normal (level) and along it
    const Nh: N = normalize(vec3(nW.x, 0, nW.z));
    const Th: N = vec3(Nh.z.negate(), 0, Nh.x);
    const Vv: N = normalize(cameraPosition.sub(wp));
    const tt: N = dot(Vv, Th).negate().div(dot(Vv, Nh).max(0.05));
    const xf: N = dT.add(tt.mul(Dp));
    const fw: N = fwidth(dT).mul(0.75).add(0.002);
    const fw2: N = fwidth(xf).mul(0.75).add(0.002);
    const open: N = smoothstep(xL.sub(fw), xL.add(fw), dT).mul(float(1).sub(smoothstep(xR.sub(fw), xR.add(fw), dT)));
    const onFloor: N = smoothstep(xL.sub(fw2), xL.add(fw2), xf).mul(float(1).sub(smoothstep(xR.sub(fw2), xR.add(fw2), xf)));
    const xc: N = xf.clamp(xL, xR);
    const aR: N = xR.sub(xc);
    const aL: N = xc.sub(xL);
    const visF: N = aR.div(aR.mul(aR).add(Dp.mul(Dp)).sqrt().max(1e-4)).add(aL.div(aL.mul(aL).add(Dp.mul(Dp)).sqrt().max(1e-4))).mul(0.5);
    const right: N = step(float(0), tt);
    const zW: N = mix(xL.sub(dT).div(tt.min(-1e-3)), xR.sub(dT).div(tt.max(1e-3)), right).clamp(0, Dp);
    const visW: N = float(1).sub(zW.div(zW.mul(zW).add(Wd.mul(Wd)).sqrt().max(1e-4))).mul(0.5);
    const vis: N = mix(visW, visF, onFloor);
    // the sun reaches no further into the groove than it reaches the face (behind the face, none of it)
    const nS0: N = normalize(mix(mix(Th, Th.negate(), right), Nh, onFloor));
    const nS: N = normalize(nS0.sub(sunDir.mul(dot(nS0, sunDir).sub(dot(Nh, sunDir).max(0)).max(0))));
    const kS: N = open.mul(gate);
    nLit = normalize(mix(nLit, nS, kS));
    slotVis = mix(float(1), vis.add(float(1).sub(vis).mul(SL.fill)), kS);
    slotDbg = vec3(kS, onFloor.mul(kS), vis.mul(kS));
  }
  // triplanar weights and the three planes' coordinates in metres (walls: along and up; top: x and z)
  const bx: N = max(nW.x.abs().pow(4).sub(0.02), 0);
  const by: N = max(nW.y.abs().pow(4).sub(0.02), 0);
  const bz: N = max(nW.z.abs().pow(4).sub(0.02), 0);
  const bsum: N = bx.add(by).add(bz).max(1e-4);
  const wx: N = bx.div(bsum).toVar();
  const wy: N = by.div(bsum).toVar();
  const wz: N = bz.div(bsum).toVar();
  const mx: N = vec2(wp.z, wp.y);
  const mz: N = vec2(wp.x, wp.y);
  const my: N = vec2(wp.x, wp.z);
  const low = (t: Texture): number => Math.max(0, Math.log2(((t.image as { width?: number } | null)?.width ?? 2048) / 8));
  /** A set's grain about its own mean at one scale (metres a repeat), as a colour ratio. */
  const grain = (t: Texture, mm: N, scale: number | [number, number], off: [number, number], contrast: N): N => {
    const p: N = (typeof scale === 'number' ? mm.div(scale) : mm.div(vec2(...scale))).add(vec2(...off));
    const sharp: N = (LAB.lod ? texture(t, p).bias(float(LAB.lod)) : texture(t, p)).rgb;
    const blur: N = texture(t, p).level(float(low(t))).rgb;
    const g: N = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012)));
    return mix(vec3(g), sharp.div(max(blur, vec3(0.012))), 0.2).clamp(0.35, 2.2).pow(typeof contrast === 'number' ? contrast * LAB.grain : contrast.mul(LAB.grain));
  };
  // the rock's grain from the side only (the walls; a ledge's top takes the nearer wall's), the soil's from above.
  // (round five, faces) The two sides' shares always sum to one: on rock flatter than about 32 degrees both triplanar
  // side weights are 0 and the grain was 0, so a ledge's top or the flat step over a talus drew black (the black patch he saw on the cliff's edge, screenshot 12); there the shares follow the normal's two horizontal parts
  const hx: N = nW.x.abs().pow(4).add(1e-6);
  const hz: N = nW.z.abs().pow(4).add(1e-6);
  const sxw: N = LAB.side === 'x' ? float(1) : LAB.side === 'z' ? float(0) : bx.add(hx.mul(1e-3)).div(bx.add(bz).add(hx.add(hz).mul(1e-3))).toVar();
  const side = (f: (mm: N) => N): N => f(mx).mul(sxw).add(f(mz).mul(float(1).sub(sxw)));

  /** The noise texture read so that its features are about sizeS metres along and sizeY metres up. */
  const nS = (sizeS: number, sizeY: number, ss: N, yy: N): N => texture(tex.noise, vec2(ss.div(sizeS * 8), yy.div(sizeY * 8)));
  const nX = (size: number, xz: N): N => texture(tex.noise, xz.div(size * 8));

  // ---- the close skin: the scanned height (relief.webp, 1.36 m of pitted limestone) from the side at two scales
  // that never line up (stretched along the beds as the stacks have it), and its own mean five mips blurrier: their
  // difference is the cavity (pits dark, lips a little light), which goes to 0 as the pixel's footprint grows, so far
  // off the face keeps its colour and nothing crawls; the height bends the normal (normal() below)
  const rAt = (mm: N, sx: number, sy: number, off: [number, number], bias: number): N => {
    const tt = texture(tex.relief, vec2(mm.x.div(sx), mm.y.div(sy)).add(vec2(...off)));
    return (bias ? tt.bias(float(bias)) : tt).r;
  };
  const rWall = (mm: N, bias: number): N => rAt(mm, 3.0, 2.0, [0.23, 0.61], bias).mul(0.6).add(rAt(mm, 7.1, 5.3, [0.67, 0.13], bias).mul(0.4));
  const rh: N = side((mm) => rWall(mm, LAB.lod));
  const rlow: N = side((mm) => rWall(mm, 5));
  // deepest in the burrowed band under the change, least on the cap and the bank, none on the talus
  const kGrey: N = U4.x;
  const burrow: N = smoothstep(kGrey.sub(6), kGrey.sub(4.5), wp.y).mul(float(1).sub(smoothstep(kGrey.sub(0.5), kGrey, wp.y)));
  const reliefK: N = burrow.mul(0.7).add(0.45).mul(float(1).sub(A.y)).mul(float(1).sub(smoothstep(U4.z.sub(0.1), U4.z.add(0.1), wp.y).mul(0.6)));

  const colour = Fn(() => {
    // the wall's own coordinate along it, and the regional bed height (the local units mapped onto one table)
    const sAlong: N = A.x.sub(A.x.div(10000).floor().mul(10000)).toVar();
    const y: N = wp.y;
    const kG: N = U4.x;
    const kP: N = max(U4.y, kG.add(0.5));
    const kC: N = max(B4.z, kP.add(1));
    const kB: N = max(B4.y, kC.add(0.5));
    const kA: N = max(B4.x, kB.add(0.5));
    const seg = (a: N, b: N, ra: number, rb: number): N => clamp(y.sub(a).div(b.sub(a)), 0, 1).mul(rb - ra);
    const yb0: N = float(REF.grey).add(min(y.sub(kG), 0)).add(seg(kG, kP, REF.grey, REF.pale)).add(seg(kP, kC, REF.pale, REF.c))
      .add(seg(kC, kB, REF.c, REF.b)).add(seg(kB, kA, REF.b, REF.a)).add(max(y.sub(kA), 0));
    const brink: N = U4.z;
    const capTop: N = U4.w;
    // (round four) the fine stripes' share at this pixel's footprint: all of it near, FAR_KEEP of it far off
    const stripe: N = LAB.stripe ? float(1) : float(1).sub(smoothstep(FAR_FP[0], FAR_FP[1], fwidth(y)).mul(1 - FAR_KEEP)).toVar();
    // weathering along the wall: patches tens of metres long, smaller ones, and the beds' own wander. Each field is
    // the noise read at two scales whose ratio is not a fraction, so its repeat is never seen
    const n2 = (sizeS: number, sizeY: number, ss: N, yy: N): N => nS(sizeS, sizeY, ss, yy).mul(0.6).add(nS(sizeS * 0.382, sizeY * 0.447, ss.add(71.3), yy.add(13.1)).mul(0.4));
    const big: N = n2(34, 18, sAlong, yb0).toVar();
    const mid: N = n2(7, 3.5, sAlong, yb0).toVar();
    const yb: N = yb0.add(mid.r.sub(0.5).mul(0.6)).add(big.b.sub(0.5).mul(0.8)).toVar();

    // ---- the units: the grey lower third, the burrowed band, the pale bed, the gold face
    const gold: N = mix(lin(ALBEDO.goldDeep), lin(ALBEDO.gold), smoothstep(0.25, 0.75, big.r).mul(0.85).add(mid.g.mul(0.15))).toVar();
    const lower: N = mix(lin(ALBEDO.grey), lin(ALBEDO.burrowed), smoothstep(REF.grey - 6.5, REF.grey - 4, yb).mul(0.75)).toVar();
    // over the change: the pale cream bed (its lower part, his lightest band), a greyer gold over it, the notch's
    // dark line at the base of the gold face
    const face: N = mix(lower, lin(ALBEDO.pale), smoothstep(REF.grey - 0.2, REF.grey + 0.2, yb)).toVar();
    face.assign(mix(face, mix(gold, lin(ALBEDO.grey), 0.35), smoothstep(REF.grey + 1.1, REF.grey + 1.6, yb)));
    face.assign(mix(face, gold, smoothstep(REF.pale - 0.1, REF.pale + 0.5, yb)));
    face.mulAssign(float(1).sub(filteredPulse(REF.pale - 0.55, REF.pale - 0.15, yb).mul(0.45)));
    // big weathering: whole stretches a little lighter or greyer
    face.mulAssign(mix(vec3(0.84, 0.86, 0.9), vec3(1.1, 1.06, 1.0), smoothstep(0.3, 0.7, big.a)));
    // the three dark beds he photographed (the upper pair close together), coming and going along the wall
    const darkBed = (at: number, thick: number): N => filteredPulse(at - thick / 2, at + thick / 2, yb);
    const darks: N = darkBed(REF.a, 0.5).add(darkBed(REF.b, 0.3)).add(darkBed(REF.b + 0.75, 0.25)).add(darkBed(REF.c, 0.45)).clamp(0, 1);
    face.assign(mix(face, lin(ALBEDO.dark), darks.mul(smoothstep(0.25, 0.7, mid.b).mul(0.3).add(0.2)).mul(stripe).mul(bedsK)));
    // the fine beds: each its own tone (beds of 0.6 to 2 m: two sets of different thickness laid over each other);
    // a few partings, soft
    const v: N = yb.div(1.07).add(4096);
    const v2: N = yb.div(0.61).add(4096.3);
    const tone: N = texture(tex.noise, vec2(v.floor().mul(0.137), sAlong.div(310))).b.mul(0.2).add(0.9);
    const tone2: N = texture(tex.noise, vec2(v2.floor().mul(0.211), sAlong.div(190))).g.mul(0.1).add(0.95);
    face.mulAssign(mix(float(1), tone, float(1).sub(smoothstep(0.25, 0.5, fwidth(v))).mul(stripe).mul(bedsK)));
    face.mulAssign(mix(float(1), tone2, float(1).sub(smoothstep(0.25, 0.5, fwidth(v2))).mul(stripe).mul(bedsK)));
    const p1: N = filteredPulsePeriodic(0.0, 0.05, v.add(0.025), 1).mul(smoothstep(0.5, 0.7, n2(11, 1.1, sAlong, yb).g));
    face.mulAssign(float(1).sub(p1.mul(0.18).mul(stripe).mul(bedsK)));
    // streaks down the wall: dark stains of every width, long under the brink and in the lower third
    const st1: N = n2(4.2, 30, sAlong, yb).a;
    const st2: N = n2(9.5, 45, sAlong.add(17), yb).r;
    const streak: N = max(smoothstep(0.6, 0.86, st1), smoothstep(0.6, 0.84, st2).mul(0.85));
    const under: N = float(1).sub(smoothstep(0, 14, brink.sub(y))).mul(0.5).add(float(1).sub(smoothstep(REF.grey - 6, REF.grey + 2, yb)).mul(0.5)).add(0.25);
    face.mulAssign(float(1).sub(streak.mul(under).mul(smoothstep(0.35, 0.65, big.g).mul(0.22).add(0.14)).mul(LAB.streak)));
    // and pale ones (salt and flowstone) in the lower third
    const pale: N = smoothstep(0.66, 0.86, n2(5.5, 12, sAlong.add(53), yb).g).mul(float(1).sub(smoothstep(REF.grey - 3, REF.grey + 1, yb)));
    face.assign(mix(face, lin(ALBEDO.flow), pale.mul(0.1)));
    // ---- (round five, faces) beyond his frame what makes his faces read as rock from 100 to 300 m is vertical (his
    // 002 and 008: buttress edges, clefts, flutes and dark recesses), so the tone goes with it: tall weathering
    // columns, each a few metres to fifteen along and the face's height up, a little greyer or a little creamier; the
    // recesses greyer and darker where the relief keeps the sky off (lichen and damp; face.ts occ); and the grey lower
    // third lifted toward his (his 002 lower third paler than the upper face, 008's barely darker; ours was 11 L
    // darker end to end). ?cliffr5=0 leaves this out (the before)
    const r5on = ctx.query.get('cliffr5') !== '0';
    const outF: N = r5on ? float(1).sub(Aw).clamp(0, 1).toVar() : float(0);
    // (faces3) each tier its own columns: two reads, the one taken alternating at the tiers' beds
    const colA: N = n2(8.5, 140, sAlong.add(131.7), yb).g;
    const tierP: N = smoothstep(TIER_BEDS[0] - 0.1, TIER_BEDS[0] + 0.1, yb).sub(smoothstep(TIER_BEDS[1] - 0.1, TIER_BEDS[1] + 0.1, yb)).add(smoothstep(TIER_BEDS[2] - 0.1, TIER_BEDS[2] + 0.1, yb));
    const colN: N = LAB.colTier > 0 ? mix(colA, n2(8.5, 140, sAlong.add(263.9), yb).g, tierP) : colA;
    const colK: N = smoothstep(0.4, 0.6, colN);
    face.mulAssign(mix(vec3(1), mix(vec3(...R5.colDark), vec3(...R5.colLight), colK), outF.mul(LAB.col)));
    const lowK: N = float(1).sub(smoothstep(REF.grey - 1.5, REF.grey + 0.5, yb));
    face.mulAssign(mix(float(1), float(LAB.lowLift), lowK.mul(outF)));
    const recess: N = smoothstep(0.9, 0.55, OCr).mul(outF);
    face.assign(mix(face, vec3(dot(face, LUMA)).mul(vec3(...R5.recessTint)), recess.mul(R5.recess * LAB.recess)));
    if (r5on && LAB.crisp > 0) {
      // (faces2) the recess's damp edge: where the relief keeps the sky off past a cut, a darker stain with an edge a
      // pixel wide, ragged by a streaky noise down the wall (lab: ?cliffcrisp=k)
      const jit: N = n2(0.9, 3.2, sAlong.add(61.7), yb).g.sub(NMEAN.g).mul(0.5);
      const ov: N = OC.x.add(jit);
      const ow: N = fwidth(ov).mul(0.7).add(0.003);
      const damp: N = smoothstep(float(0.78).add(ow), float(0.78).sub(ow), ov).mul(outF);
      face.mulAssign(float(1).sub(damp.mul(0.22 * LAB.crisp)));
    }
    // ---- the photographed marks (marks pass, October 9): his stains drawn as he photographed them, as veils, not
    // paint. The stain map (make_face.py) holds, every half metre in his frame, how much darker his rock is than its
    // own light round it, how green and how pale. A mark multiplies the rock by his ratio, so the bands and the grain
    // show through it; within the half metre its density is carried by streaks running down the wall (thin runs and
    // wider ones about a mean of one, so the mark's mean stays his), darker in the pits and along the partings; its
    // colour turns towards his stains' own grey-brown (grey-green where his are green, cooler on the grey lower third)
    // as it darkens. Nothing is darker than his darkest (the map's darkest ratio, 0.15, is under his seep's head).
    // lab: ?cliffmarks=0 leaves his marks out (the frame-time check with and without)
    const SM = ctx.query.get('cliffmarks') === '0' ? null : tex.stain;
    // read through a warp of a few decimetres (the runs stretched down the wall), so the map's half-metre cells never
    // show as steps close to; the warp's noise fades with the footprint, so far off the map is read as it is
    const warpS: N = n2(1.1, 1.6, sAlong.add(7.7), yb).a.sub(NMEAN.a).mul(3.2);
    const warpY: N = n2(0.7, 3.2, sAlong.add(23.3), yb).g.sub(NMEAN.g).mul(4.4);
    const stn: N = SM
      ? texture(SM.texture, vec2(sAlong.add(warpS).sub(SM.s0 - SM.ds / 2).div(SM.ns * SM.ds), y.add(warpY).sub(SM.y0 - SM.dy / 2).div(SM.ny * SM.dy)))
          .mul(step(float(SM.wall * 10000 - 0.5), A.x).mul(step(A.x, float(SM.wall * 10000 + 9999))))
      : vec4(0);
    // the density: runs 20 to 30 cm across and a couple of metres long, curtains a metre across, and a mottle of
    // decimetres; strongest in his faint veils, least in his dark heads (his are masses there, dark in the pits).
    // The noise fades to its mean with the footprint, so far off a mark is the map's own mean, near to it runs
    const aHis: N = stn.r.mul(DARK_SPAN);
    const sRun: N = n2(0.3, 2.2, sAlong.add(3.7), yb).g;
    const sCurtain: N = n2(1.2, 9, sAlong.add(19.1), yb).r;
    const sMottle: N = n2(0.45, 0.6, sAlong.add(41.3), yb).b;
    const streaky: N = float(1).sub(smoothstep(0.35, 0.75, aHis).mul(0.6));
    const dens: N = clamp(float(1).add(sRun.sub(NMEAN.g).mul(STREAK.run).add(sCurtain.sub(NMEAN.r).mul(STREAK.curtain)).mul(streaky)).add(sMottle.sub(NMEAN.b).mul(STREAK.mottle)), 0.12, 2.2).toVar();
    // darker in the pits (the close skin's cavity, which fades with the footprint) and along the partings
    const cav: N = rlow.sub(rh).mul(reliefK);
    dens.mulAssign(clamp(float(1).add(cav.mul(2.0)), 0.6, 1.4).mul(float(1).add(p1.mul(0.9))));
    // the drawing: darkening a, its colour turning to the stain's as it darkens
    const lowerK: N = float(1).sub(smoothstep(REF.grey - 1, REF.grey + 2, yb));
    const stainChroma: N = mix(vec3(...CHROMA.stain), vec3(...CHROMA.stainLow), lowerK);
    // what the veils have left of the rock's light so far: together they never darken past DARK_MAX
    const kept: N = float(1).toVar();
    const veil = (aIn: N, green: N, chroma: N = stainChroma, reach = 0.55): void => {
      const a: N = clamp(aIn, 0, float(1).sub(float(1 - DARK_MAX).div(kept)).max(0));
      kept.mulAssign(float(1).sub(a));
      const lum: N = dot(face, LUMA);
      const tint: N = mix(chroma, vec3(...CHROMA.moss), clamp(green, 0, 1));
      face.assign(mix(face, tint.mul(lum), smoothstep(0, reach, a).mul(0.8)).mul(float(1).sub(a)));
    };
    // the broad wash first (his lower third's light under ours: wet rock, grey, carried in curtains), then his marks
    // (the density works on his ratio as a power, so a mark's mean darkening in log stays his and a dark head is not
    // clipped flat by the cap)
    const thick = (a0: N, k: N): N => float(1).sub(pow(float(1).sub(min(a0, 0.95)), k));
    // (not where the overhang's shade is modelled, marks w: his shade there is the shape's, which the light carries)
    veil(thick(stn.a.mul(lowerK).mul(float(1).sub(MKw).clamp(0, 1)), clamp(float(1).add(sCurtain.sub(NMEAN.r).mul(1.6)), 0.6, 1.4)), float(0), vec3(...CHROMA.wash), 0.3);
    veil(thick(aHis, dens), stn.g.mul(1.4));
    // the flowstone shawl and the pale scars: his pale grey film (the column right of the alcove), ribbed down the
    // wall, a little lighter than the rock it covers
    const ribs: N = smoothstep(0.3, 0.7, n2(0.6, 6, sAlong.add(11), yb).g).mul(0.45).add(0.55);
    const paleK: N = clamp(stn.b.mul(ribs).mul(1.3), 0, 1);
    face.assign(mix(face, vec3(...CHROMA.flow).mul(dot(face, LUMA)).mul(1.18), paleK.mul(0.85)));
    // moss on the face's ledges the survey names (face.ts marks z): his dark grey-green, in patches
    const mossK: N = smoothstep(0.7, 0.85, MK.z.mul(0.5).add(n2(1.4, 0.8, sAlong, yb).b.mul(0.7)));
    veil(thick(mossK.mul(0.55), dens), mossK);
    // the alcove's back: deep shade the bake's wall leaves too little room to make (his 44,38,35)
    face.mulAssign(mix(float(1), float(0.55), MKw));
    // seeps of our own beyond his frame, in the lower half (modelled): the same veils, a mean darkening of a third
    const ownSeep: N = smoothstep(0.64, 0.8, n2(19, 60, sAlong, float(0)).a).mul(float(1).sub(Aw)).mul(float(1).sub(smoothstep(REF.grey - 2, REF.grey + 9, yb)));
    veil(thick(ownSeep.mul(0.38), dens), float(0.15));

    // ---- the cap: red-brown clay over the brink; its upper edge ragged (the soil-slip edge)
    const rag: N = big.g.sub(0.5).mul(1.6).add(mid.r.sub(0.5).mul(0.8));
    const brinkLine: N = brink.add(mid.a.sub(0.5).mul(0.3));
    const inCap: N = smoothstep(brinkLine.sub(0.05), brinkLine.add(0.05), y);
    let capCol: N = mix(lin(ALBEDO.cap), lin(ALBEDO.capTop), smoothstep(brink, capTop, y).mul(0.5).add(mid.g.mul(0.35)));
    if (WALLSHAPE_HEIGHTS && tex.wallmap) {
      // (the cliff lane, round two: ?wallshape=1&wallmap=1) his brow is not a red-brown band: his gold rock goes on
      // over the brink, up to a thin cap of grey-brown soil under the heath (his cover at the far wall's top: the
      // gold 143,107,74 as displayed, the lip 64,56,51; DSC_9121 the same). The gold is the map's own just under the
      // brink, so the rock carries on in its own colour; where the map does not hold, the table's gold
      const WM = tex.wallmap;
      const g = wallMapAt(WM, sAlong, min(y, brink.sub(0.8)));
      const gK: N = g.mask.mul(step(float(WM.wall * 10000 - 0.5), A.x).mul(step(A.x, float(WM.wall * 10000 + 9999))));
      const gold: N = mix(lin(ALBEDO.gold).mul(mix(float(0.82), float(1), mid.g)), g.col, gK);
      const lip: N = smoothstep(capTop.add(rag).sub(1.3), capTop.add(rag).sub(0.6), y);
      capCol = mix(gold, lin(ALBEDO.dark).mul(mix(float(0.85), float(1.05), mid.r)), lip.mul(0.9));
    }
    const aboveCap: N = smoothstep(capTop.add(rag).sub(0.3), capTop.add(rag).add(0.3), y);
    // ---- the bank: heath over brown soil, bare where the soil has slipped
    const heathy: N = smoothstep(0.38, 0.6, nX(2.2, wp.xz).r.mul(0.65).add(nX(0.7, wp.xz.add(7.1)).g.mul(0.35)));
    // (r5: the kit's plants now stand on the bank, so its paint is mostly their soil; ?bankGreen=0.85 the old paint)
    const bankGreen = Number(ctx.query.get('bankGreen') ?? 0.3);
    let bankCol: N = mix(lin(ALBEDO.bank), lin(ALBEDO.green), heathy.mul(bankGreen));
    // (November 6, the shoulder: cliff/bank.ts) where the bank is heath, its floor between the plants; where it has
    // slipped, his slip's red-brown soil, a little of the old brown in it (?shoulder=open: the paint above)
    if (tex.bare) {
      const BT = tex.bare;
      const bareK: N = texture(BT.texture, vec2(sAlong.add(0.5).div(BT.width), A.x.div(10000).floor().add(0.5).div(BT.rows))).r;
      // (the floor carries the canopy where the drawn plants leave it, as the ground does under the stand seen low
      // (def.ts): crowns a metre or so across, lit grey-green and olive over their dark gaps, not a lawn)
      const crown: N = smoothstep(0.42, 0.62, nX(1.1, wp.xz.add(3.1)).r.mul(0.65).add(nX(0.42, wp.xz.add(9.7)).g.mul(0.35)));
      const floorCol: N = mix(mix(lin(ALBEDO.bankFloor), lin(ALBEDO.bankCrown), crown), lin(ALBEDO.green), heathy.mul(0.3));
      // (the slip's soil in rills down it, and darker over its foot, where his slip's lower metres over the cap are a
      // band of dark clay)
      const rill: N = smoothstep(0.35, 0.75, n2(1.4, 7, sAlong.add(5.3), y).g);
      const foot: N = smoothstep(capTop.add(0.4), capTop.add(3.2), y);
      let slipCol: N = mix(lin(ALBEDO.slip), lin(ALBEDO.bank), heathy.mul(0.35)).mul(mix(float(0.8), float(1.06), rill)).mul(mix(float(0.72), float(1), foot));
      // (the cliff lane's final round, ?wallshape=1&wallmap=1) his slope over the cap is a dull olive-brown, not this
      // red-brown: the slip's paint times SLOPE_GAIN
      if (WALLSHAPE_HEIGHTS && tex.wallmap) slipCol = slipCol.mul(vec3(...SLOPE_GAIN));
      bankCol = mix(floorCol, slipCol, smoothstep(0.15, 0.85, bareK));
    }
    const top: N = mix(capCol, bankCol, aboveCap);
    const albedo: N = mix(face, top, inCap).toVar();
    // ---- the talus: soil and rubble under the slump's shrubs, dark green where it is grown over
    const talus: N = A.y;
    const grown: N = smoothstep(0.25, 0.55, nX(1.8, wp.xz).b.mul(0.6).add(nX(0.6, wp.xz.add(3.3)).g.mul(0.4)));
    const rubble: N = mix(lin(ALBEDO.talus), lin(ALBEDO.shrub), grown.mul(0.9).add(0.05));
    albedo.assign(mix(albedo, rubble, talus));
    // (the cliff lane, November 19; ?wallmap=1) his stone's colour where the map holds (wall_map.py), in place of the
    // band table, his marks' veils, the cap's paint and the talus's: the grain, the relief's light and the light on top as before
    let wallK: N = null;
    if (tex.wallmap) {
      const WM = tex.wallmap;
      const at = wallMapAt(WM, sAlong, y);
      wallK = at.mask.mul(step(float(WM.wall * 10000 - 0.5), A.x).mul(step(A.x, float(WM.wall * 10000 + 9999))));
      albedo.assign(mix(albedo, at.col, wallK));
    }

    // ---- the scanned grain
    const isRock: N = float(1).sub(talus).mul(float(1).sub(inCap.mul(aboveCap)));
    const bed = (mm: N): N => grain(tex.bedDiff, mm, 4.7, [0.13, 0.37], 0.38).mul(grain(tex.bedDiff, mm, 13, [0.61, 0.07], 0.22));
    const pitBand: N = smoothstep(REF.grey - 6, REF.grey - 4.5, yb).mul(float(1).sub(smoothstep(REF.grey - 0.5, REF.grey, yb)));
    const pc: N = pitBand.mul(0.7).add(0.3);
    const pit = (mm: N): N => grain(tex.pitDiff, mm, 1.6, [0.29, 0.71], pc).mul(grain(tex.pitDiff, mm, 5.1, [0.83, 0.19], pc.mul(0.6)));
    // (round five, faces2) beyond his frame the scan's blocks drawn out along the beds (STRETCH): read square, its
    // joints made a grid of tiles a metre or so across at 100 m (?cliffgrain=0 takes the grid away); drawn out they
    // are the laminae his upper face shows at 100 to 200 m
    const k1 = LAB.stretch;
    const bedS = (mm: N): N => grain(tex.bedDiff, mm, [4.7 * k1, 4.7], [0.13, 0.37], 0.38 * LAB.gS).mul(grain(tex.bedDiff, mm, [13 * k1, 13], [0.61, 0.07], 0.22 * LAB.g13 * LAB.gS));
    const rockGrain: N = side((mm) => (r5on && k1 !== 1 ? mix(bed(mm), bedS(mm), outF) : bed(mm)).mul(pit(mm)));
    const soilGrain: N = grain(tex.soil, my, 3.1, [0.4, 0.2], 0.8);
    albedo.mulAssign(mix(soilGrain, rockGrain, isRock));
    // (the pits under a dark veil are not darkened twice: the floor rises with the veil, so nothing goes under his
    // darkest)
    albedo.mulAssign(clamp(float(1).add(rh.sub(rlow).mul(reliefK).mul(2.4 * LAB.cav)), mix(float(0.3), float(0.8), float(1).sub(kept)), 1.25));
    // (round five, faces2) hollows: the close skin's scan read at POCKET.scale (its pits become hollows of a few
    // decimetres to a metre), its depth under its own mean at a fixed coarse mip (POCKET.blur: so the set fades as the
    // pixel's footprint nears that mip, not with it), cut at POCKET.thr with an edge a pixel wide (what was soft is the
    // ramps; this is the face's sharp detail at 100 to 300 m, his dark pockets and holes). In clusters along the wall;
    // beyond his frame only. Nothing smaller than the mip's texel crosses the cut, so nothing crawls
    if (r5on && LAB.pocket > 0) {
      // the read's mip: the pixel's own, never finer than POCKET.lod (so the smallest pits never cross the cut)
      const pcav = (mm: N, sc: [number, number], off: [number, number]): N => {
        const q: N = vec2(mm.x.div(sc[0]), mm.y.div(sc[1])).add(vec2(...off));
        const tpp: N = max(dFdx(q).length(), dFdy(q).length()).mul(1024);
        const lod: N = max(tpp.max(1e-6).log2(), float(POCKET.lod));
        return texture(tex.relief, q).level(float(POCKET.blur)).r.sub(texture(tex.relief, q).level(lod).r);
      };
      const pc: N = side((mm) => max(pcav(mm, POCKET.scale[0], [0.41, 0.17]), pcav(mm, POCKET.scale[1], [0.07, 0.83]).mul(0.94))).toVar();
      const pw: N = fwidth(pc).mul(0.7).add(0.004);
      const thr: N = float(LAB.pocket).sub(smoothstep(0.45, 0.72, n2(23, 14, sAlong.add(301.3), yb).b).mul(LAB.cluster)).sub(p1.mul(POCKET.parting));
      // (under about 15 m, where the level-0 shape and the close skin carry the face, a hollow with no shape of its
      // own would read as paint: it keeps a third, a stain)
      const nearK: N = mix(float(0.35), float(1), smoothstep(0.002, 0.005, fwidth(y)));
      const hollow: N = smoothstep(thr.sub(pw), thr.add(pw), pc).mul(isRock).mul(outF).mul(nearK);
      const deep: N = smoothstep(thr, thr.add(0.12), pc).mul(0.3).add(POCKET.dark);
      albedo.mulAssign(float(1).sub(hollow.mul(deep)));
    }
    // (round five, faces) beyond his frame the rock's chroma brought toward his, a little more as the pixel's footprint
    // grows (far off his rock is a mixture of gold, grey lichen and shade; ours fades to the gold's mean)
    // (faces5) lab: ?cliffdesat=near,far
    const dq = (ctx.query.get('cliffdesat') ?? '').split(',').map(Number);
    const DS = dq.length === 2 && dq.every(Number.isFinite) ? dq : R5.desat;
    const desat0: N = mix(float(DS[0]), float(DS[1]), smoothstep(0.02, 0.1, fwidth(y))).mul(outF).mul(isRock);
    const desat: N = wallK ? desat0.mul(float(1).sub(wallK)) : desat0;
    const buffL = R5.buff[0] * 0.2126 + R5.buff[1] * 0.7152 + R5.buff[2] * 0.0722;
    albedo.assign(mix(albedo, vec3(...R5.buff).mul(dot(albedo, LUMA).div(buffL)), desat));
    return albedo;
  });
  const albedo: N = colour().toVar();
  m.colorNode = albedo;
  // lab: ?cliffdebug=stain shows his marks as the stain map holds them (dark red, green green, pale blue), unlit
  const SMd = tex.stain;
  const stainDebug: N = SMd
    ? texture(SMd.texture, vec2(A.x.sub(A.x.div(10000).floor().mul(10000)).sub(SMd.s0 - SMd.ds / 2).div(SMd.ns * SMd.ds), positionWorld.y.sub(SMd.y0 - SMd.dy / 2).div(SMd.ny * SMd.dy))).rgb
        .mul(step(float(SMd.wall * 10000 - 0.5), A.x).mul(step(A.x, float(SMd.wall * 10000 + 9999))))
    : vec3(0);

  // ---- normals: the face's own, the sets' relief, the partings as grooves
  const normal = Fn(() => {
    const bump = (t: Texture, mm: N, scale: number, off: [number, number], Uv: N, Vv: N, kk: number): N => {
      const s: N = texture(t, mm.div(scale).add(vec2(...off))).rg.mul(2).sub(1);
      return Uv.mul(s.x).add(Vv.mul(s.y)).mul(kk);
    };
    const push: N = vec3(0).toVar();
    push.addAssign(bump(tex.bedNor, mx, 4.7, [0.13, 0.37], vec3(0, 0, 1), vec3(0, 1, 0), 0.75).mul(wx));
    push.addAssign(bump(tex.bedNor, mz, 4.7, [0.13, 0.37], vec3(1, 0, 0), vec3(0, 1, 0), 0.75).mul(wz));
    if (!lean) {
      push.addAssign(bump(tex.pitNor, mx, 1.6, [0.29, 0.71], vec3(0, 0, 1), vec3(0, 1, 0), 0.9).mul(wx));
      push.addAssign(bump(tex.pitNor, mz, 1.6, [0.29, 0.71], vec3(1, 0, 0), vec3(0, 1, 0), 0.9).mul(wz));
    }
    push.addAssign(bump(tex.pitNor, my, 2.3, [0.5, 0.1], vec3(1, 0, 0), vec3(0, 0, -1), 0.6).mul(wy));
    const nb: N = normalize(nLit.add(push));
    // the close skin's height (8 cm at full depth) bends the normal: the surface gradient from screen derivatives
    const hm: N = rh.mul(reliefK).mul(0.08);
    const dpx: N = dFdx(wp);
    const dpy: N = dFdy(wp);
    const r1: N = cross(dpy, nb);
    const r2: N = cross(nb, dpx);
    const det: N = dot(dpx, r1);
    const grad: N = r1.mul(dFdx(hm)).add(r2.mul(dFdy(hm))).mul(det.sign());
    // lab: ?cliffbump=0 leaves the close skin's bend out
    if (ctx.query.get('cliffbump') === '0') return (cameraViewMatrix as N).transformDirection(nb);
    if (SH.has('n')) return (cameraViewMatrix as N).transformDirection(normalize(vec3(SEAW.x, 0, SEAW.y)));
    return (cameraViewMatrix as N).transformDirection(normalize(nb.mul(det.abs().max(1e-12)).sub(grad)));
  });
  m.normalNode = normal();
  m.roughnessNode = float(0.95);
  // the sky the face sees past the overhangs above it
  // (round four) and past the relief beside and above it, whichever leaves it less
  // (cliffs2) times the dome's sky by direction over the drawn sky's (SKY_DIR; lab: ?cliffskydir=0 leaves it out)
  const nL: N = SH.has('n') ? normalize(vec3(SEAW.x, 0, SEAW.y)) : nLit;
  const ns: N = dot(nL, sunDir);
  const skyDir: N = float(SKY_DIR[0]).add(nL.y.mul(float(SKY_DIR[1]).add(nL.y.mul(SKY_DIR[2])))).add(ns.mul(float(SKY_DIR[3]).add(ns.mul(SKY_DIR[4]))));
  const skyOn = ctx.query.get('cliffskydir') !== '0';
  m.aoNode = clamp(occOn ? min(Az, pow(OCx, OCC_POW.sky)) : Az, 0.3, 1).mul(o.sky).mul(skyOn ? skyDir : float(1)).mul(pow(slotVis, OCC_POW.sky));
  // the sunlit beach and sea in front, thrown back
  const back: N = stripBounce(ctx, {
    normal: nL,
    seaward: SEAW,
    height: BO.x,
    near: BO.y,
    far: BO.z,
    ground: SAND,
    sea: SEA,
  });
  m.emissiveNode = albedo.mul(back).mul(o.bounce).mul(float(1).sub(MKw.mul(0.8))).mul(occOn ? pow(OCy, OCC_POW.beach) : float(1)).mul(pow(slotVis, OCC_POW.beach));
  // lab: ?cliffdebug=marks shows the photographed marks (seep red, flowstone green, alcove blue), unlit
  if (ctx.query.get('cliffdebug') === 'marks') {
    m.colorNode = vec3(0);
    m.emissiveNode = vec3(MK.x, MK.y, MK.w).add(vec3(0.05));
  }
  // lab: ?cliffdebug=normal shows the geometric world normal, unlit, as 0.06 + 0.25 (n / 2 + 1/2) (cliffs2's tone measure)
  if (ctx.query.get('cliffdebug') === 'normal') {
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    m.emissiveNode = nW.mul(0.5).add(0.5).mul(0.25).add(0.06);
  }
  // lab: ?cliffdebug=brink shows the limestone under the brink white and the cap and bank over it black, unlit
  if (ctx.query.get('cliffdebug') === 'brink') {
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    m.emissiveNode = vec3(step(wp.y, U4.z).mul(0.6));
  }
  // lab: ?cliffdebug=albedo shows the albedo, unlit (round five: the black ledge tops were the albedo's)
  if (ctx.query.get('cliffdebug') === 'albedo') {
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    m.emissiveNode = albedo;
  }
  // (faces5) lab: ?cliffdebug=photo shows the photo weight red, his stain map's cover green, the occlusion's sky blue, unlit
  if (ctx.query.get('cliffdebug') === 'photo') {
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    const inMap: N = SMd ? step(float(SMd.wall * 10000 - 0.5), A.x).mul(step(A.x, float(SMd.wall * 10000 + 9999))) : float(0);
    m.emissiveNode = vec3(Aw.clamp(0, 1), inMap, OC.x).mul(0.8).add(0.02);
  }
  // (faces7) lab: ?cliffdebug=s shows the stations along the wall (s mod 24 m, the chunks, red; s mod 1 m green)
  if (ctx.query.get('cliffdebug') === 's') {
    const sD: N = A.x.sub(A.x.div(10000).floor().mul(10000));
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    m.emissiveNode = vec3(sD.div(24).fract(), sD.fract().mul(0.3), 0);
  }
  // (faces7) lab: ?cliffdebug=slot shows the slots: the groove red, its floor green, what it leaves of the light blue
  if (ctx.query.get('cliffdebug') === 'slot') {
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    m.emissiveNode = slotDbg.mul(0.8).add(0.02);
  }
  // (faces5) lab: ?cliffdebug=occ shows the occlusion per pixel: the sky's (1 minus) red, the crisp core green, the beach's blue
  if (ctx.query.get('cliffdebug') === 'occ') {
    m.colorNode = vec3(0);
    m.aoNode = float(0);
    m.emissiveNode = ocDbg.mul(0.8).add(0.02);
  }
  if (ctx.query.get('cliffdebug') === 'stain') {
    m.colorNode = vec3(0);
    m.emissiveNode = stainDebug.add(vec3(0.03, 0, 0.03));
  }
  return m;
}
