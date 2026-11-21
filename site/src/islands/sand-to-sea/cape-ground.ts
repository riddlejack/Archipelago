// Sand to sea island: the measured cape's ground from the real place (pipeline/island_sand_to_sea_cape.py ground).
//  - Its colour from the orbit is Spain's 2024 25 cm orthophoto (PNOA, CC BY 4.0), with the flight's own midday shading
//    divided out (the 50 cm surface model lit by the flight's sun, its cast shadows filled from their neighbours) so the
//    island's sun lights it, and scaled so its bare limestone has the albedo his day frames show (008, 009).
//  - Near the camera that picture hands over to materials: the bare stone's colour and the maquis' colour, each the
//    orthophoto's own carried under the other (cape-tones.png, 2 m), laid by the survey's canopy (cape-cover.png, 0.5 m)
//    and given detail (the stone's grown tile, lichen, the maquis' clumps), so the orthophoto's pixels never show and the
//    hand-over has no change of value or hue.
//  - The maquis is a surface: where the canopy stands it is the dense dark green-grey of his frames, in the canopy's own
//    shapes, its top turned to the sun by the canopy's slope and its skirts shaded, and it throws its shadow down the sun
//    (three taps of the canopy toward the light). The rubble walls stand the same way, stone-coloured.
//  - Nothing here is laid on a cliff: every sheet is top-down, so the weight falls to nothing on steep ground and the
//    cliffs take rock.ts's stone from the side.
import * as THREE from 'three/webgpu';
import {
  Fn, If, cameraPosition, dFdx, dFdy, dot, float, floor, fract, ivec2, length, max, min, mix, mod, normalize, positionWorld, property, saturate, select, sin, smoothstep, sqrt, texture, textureLoad, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { loadTexture } from '../textures';
import { pixelFoot } from '../footprint';
import { bend, rockDetail, type RockTile } from '../rock-detail';
import { noiseTaps } from './sand';
import type { Layout } from './ground';
import { BED_CELL, bedSize } from './scree-core';
import { GRIT_GAIN, GRIT_LAY, GRIT_LIME, GRIT_MIX, GRIT_N, GRIT_TILE_M, SLOPE_MAX, VALUE_HI, VALUE_LO } from './scree-grit';

export interface CapeMeta {
  rect: { x0: number; x1: number; z0: number; z1: number; cell: number; nx: number; nz: number };
  tones: { nx: number; nz: number; cell: number };
  albedo: { gain: number; stoneAlbedo: number };
  flightSun: { azimuth: number; elevation: number };
  capeFromX: number;
  trees: { file: string; count: number };
}

export interface CapeSheets {
  albedo: THREE.Texture;
  cover: THREE.Texture;
  tones: THREE.Texture;
  meta: CapeMeta;
  /** the scree's gravel bed (screeBed), once asked for */
  bed?: THREE.DataTexture;
  /** the grit's tile (screeGrit), once asked for */
  grit?: ScreeGrit;
}

/** The scree's grit (round four, scree-grit.ts): its tile, neutral until scree.ts writes what its worker made, and the
 *  means of its value and of the sun it keeps (the tile is read about them) */
export interface ScreeGrit {
  tex: THREE.DataTexture;
  valueMean: any;
  visMean: any;
}
export function screeGrit(sheets: CapeSheets): ScreeGrit {
  if (sheets.grit) return sheets.grit;
  const px = new Uint8Array(GRIT_N * GRIT_N * 4);
  for (let k = 0; k < px.length; k += 4) { px[k] = 115; px[k + 1] = 255; px[k + 2] = 128; px[k + 3] = 128; }
  const t = new THREE.DataTexture(px, GRIT_N, GRIT_N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.flipY = false;
  t.needsUpdate = true;
  t.name = 'cape scree grit';
  sheets.grit = { tex: t, valueMean: uniform(115 / 255), visMean: uniform(1) };
  return sheets.grit;
}

/** The scree's gravel bed (site-1ust, the proxy of November 7: "stones on bare mud with no gravel between"): a metre a
 *  texel over the cover sheet's rect, 0 until scree.ts writes what its worker found (scree-core.ts). One for the
 *  sheets, so the ledge's ground reads the same. Under SCREE_BED (by default the grit, SCREE_GROUND). */
export function screeBed(sheets: CapeSheets): THREE.DataTexture {
  if (sheets.bed) return sheets.bed;
  const [w, h] = bedSize(sheets.meta.rect);
  // (with the grit's tile, SCREE_GRIT, read by hand: as a filtered map it takes a sampler, and the ground's fragment has
  // the sixteen a stage may have. So each texel holds its own value and its three neighbours' over and across (RGBA:
  // i j, i+1 j, i j+1, i+1 j+1; scree.ts packs them), one load a pixel, weighed as the filter would)
  const t = SCREE_GRIT ? new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.UnsignedByteType)
    : new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = t.magFilter = SCREE_GRIT ? THREE.NearestFilter : THREE.LinearFilter;
  t.generateMipmaps = false;
  t.flipY = false;
  t.needsUpdate = true;
  t.name = 'cape scree bed';
  sheets.bed = t;
  return t;
}

function prepare(t: THREE.Texture, srgb: boolean, aniso = 8) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  t.needsUpdate = true;
}

/** The cape's sheets for a layout, or null where the bake has not written them (the island then draws as before). */
export async function loadCapeSheets(dir: string): Promise<CapeSheets | null> {
  try {
    const r = await fetch(`${dir}/cape.json`);
    if (!r.ok) return null;
    const meta = (await r.json()) as CapeMeta;
    // (decoded off the main thread, flipped as a TextureLoader's image is: textures.ts)
    const [albedo, cover, tones] = await Promise.all([
      loadTexture(`${dir}/cape-albedo.webp`), loadTexture(`${dir}/cape-cover.png`), loadTexture(`${dir}/cape-tones.png`),
    ]);
    prepare(albedo, true);
    prepare(cover, false, 4);
    prepare(tones, true, 1);
    return { albedo, cover, tones, meta };
  } catch {
    console.warn(`sand to sea: the cape's ground sheets are not baked in ${dir}; the cape keeps its painted ground`);
    return null;
  }
}

export interface CapeOptions {
  sheets: CapeSheets;
  /** the slab's own metres of the pixel (ground.ts, slabCoords) */
  xs: any;
  zs: any;
  layout: Layout;
  /** world-space unit normal of the bare earth (normal.png) */
  macroNormal: any;
  /** 0..1 how much of this ground is the cape's own to the eye (left out: all of it); where it is 0 nothing is read */
  shows?: any;
  noise: THREE.Texture;
  /** rock-tone.png: a multiplier round mid grey (rock.ts) */
  rockTone: THREE.Texture;
  /** unit vector to the sun, world */
  sunDir: [number, number, number];
  /** the photographed stone (rock.ts, 'cc0'): its normal tile (stone.webp) beside the tone (`rockTone` is then
   *  stone-tone.webp). Left out: the grown tile's tone, as before (`?stone=grown`) */
  stoneTile?: THREE.Texture | null;
  /** the rock's detail (rock-detail.ts, E13): its tile and the governor's tier uniform; left out, the stone tile's
   *  top-down slope as before */
  detail?: { tile: RockTile; tier: any } | null;
  /** ?karst=1: 0..1 how near this ground is to a brink, the cliff's lip (ground.ts: the half-metre normal read at 16 m);
   *  where the orange lichen may grow. Left out, none */
  brink?: any;
}

/** The albedo of what grows and what stands, near the camera (linear), against his frames: the maquis' darkest
 * clumps in 008 are 39 38 33 and its lit crowns in 009 a dark olive. */
const LEAF_LIT = [0.06, 0.075, 0.035] as const;

const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** the scree's gravel bed is laid (screeBed). Off by default since the proxy's second walk of November 7 (site-0xt8):
 *  its 3.5 cm chip cells read from close by as flat polygon tiles with grout, a patio ("the hexagon thing is back"),
 *  and at the cliff's foot as a pale paved patch with an edge. The stones lie on the cape's own ground; `?screebed=1`
 *  lays the bed as it was. */
export const SCREE_BED_OLD = _q.get('screebed') === '1';
/** The ground under the scree (round three, the proxy's third walk: between the stones and their chips the cape's
 *  mauve-brown earth, where his aprons are pale limestone debris): 'grit', the bed's density laid as his grey-cream grit
 *  and fines, no cells and no edge (its rim broken by the half-metre noise and let go over a wide band), the default;
 *  'chips' the cell bed of site-1ust (?screebed=1); 'none' the earth as round two left it (?screeground=old). */
export const SCREE_GROUND: 'grit' | 'chips' | 'none' = _q.get('scree') === '0' || _q.get('screebed') === '0' || (!SCREE_BED_OLD && _q.get('screeground') === 'old')
  ? 'none' : SCREE_BED_OLD ? 'chips' : 'grit';
export const SCREE_BED = SCREE_GROUND !== 'none';
/** The grit you can read (round four, the proxy's fourth walk of November 7: at the close view at 2x round three's grit
 *  was a smooth soft grey wash): in the grit, chips of 1.2 to 3.6 cm and the fines between at a 2.73rd of that, each chip
 *  its own value, tilted, with its shadow down the low sun (scree-grit.ts's tile), let go as a pixel grows past them.
 *  `?screegrit=old` the grit as round three left it. */
export const SCREE_GRIT = SCREE_GROUND === 'grit' && _q.get('screegrit') !== 'old';
/** lab: ?gritk=<value>,<sun kept>,<slope> the grit's three terms' gains; ?gritb=0 the chips alone, no fines' octave */
const GRIT_K = (() => { const v = (_q.get('gritk') ?? '').split(',').map(Number); return v.length === 3 && v.every(Number.isFinite) ? v : [1, 1, 1]; })();
const GRIT_B = _q.get('gritb') !== '0';
/** E15 (night of November 6-7, his "medium distance close ... the realism really does fall off a cliff"): the bare
 *  stone's relief is the rock's detail (rock-detail.ts), laid from the side as well as from above and hex-tiled, at
 *  these sizes and strengths, in place of the photographed cliff tile laid from above at 2.4 m: on the cape's 35 to 55
 *  degree slopes that tile's vertical grain was stretched down the fall line into a combed, fur-like streak (round the
 *  tripod's ledge; on a mid grey, ?gdbg=grey, it is all in the normal). `?capedetail=old` as before; lab
 *  ?cdsizes=a,b ?cdslope=a,b ?cdcav=a,b */
const CAPE_DETAIL_OLD = _q.get('capedetail') === 'old';
const _cn = (k: string, d: number[]): number[] => {
  const v = (_q.get(k) ?? '').split(',').filter(Boolean).map(Number);
  return v.length >= 1 && v.every(Number.isFinite) ? v : d;
};
const CAPE_DETAIL = { sizes: _cn('cdsizes', [1.1, 4.8]), slope: _cn('cdslope', [0.3, 0.24]), cavity: _cn('cdcav', [0.22, 0.18]), planes: (_q.get('cdplanes') === '1' ? 1 : 2) as 1 | 2, flat: Number(_q.get('cdflat') ?? 0.33) };
/**
 * THE KARST LOOK (`?karst=1`; November 19, Jack: "we do not like the texture that we have on the rocks... It's much more
 * jagged... porous rock"; lane docs/photography-run/islands/mallorca-ground-2026-11-19/, KARST.md). Off, nothing below
 * is built and the island draws as before. On:
 *  - its tiles are the cape's own from his footage, in the old ones' places (def.ts; pipeline/island_sand_to_sea_karst.py):
 *    the relief of the pitted pavement he filmed at 17:41 in rock-detail's tile, his limestone's skin and his cliff
 *    face's tone, and the brink's lichen and crust, in the stone pair;
 *  - the stone is his pale neutral grey, not the orthophoto's brown-grey (KARST_GRADE): the warmth comes from the
 *    island's evening sun;
 *  - its relief is the pavement's karren at their own size and stronger, kept on the level tops (they are the most
 *    pitted ground he walked on), with red earth in the deepest hollows and joints;
 *  - the orange lichen on the block tops of the brinks, a quarter to a third of the rock on the knob above the goats'
 *    ledge and next to none 15 m back; grey-black crust on the weathered stone everywhere.
 */
export const KARST = _q.get('karst') !== '0'; // (on by default since the landing of November 21; ?karst=0 as before)
/** (KARST, round four: lab, the frame-time bench by term) ?kx=light,tint,ao,bounce,gain,lichen,colony,ortoday each leaves
 *  one of rounds two and three's terms out (KARST.md, Round four) */
export const KX = new Set((_q.get('kx') ?? '').split(',').filter(Boolean));
const _kn = (k: string, d: number[]): number[] => {
  const v = (_q.get(k) ?? '').split(',').filter(Boolean).map(Number);
  return v.length === d.length && v.every(Number.isFinite) ? v : d;
};
/** The orthophoto's grade under the karst look: its green cast taken out (its bare stone reads 127 133 129) and scaled
 *  to his stone. (Round three: neutral, the stone's own colour; the warmth is the evening sun's, KARST_SUN. Round one's
 *  1.7 1.56 1.36 and the orthophoto's hue kept (0.3) read as sand near at hand.) Lab: ?karstg=r,g,b */
const KARST_GRADE = _kn('karstg', [1.6, 1.58, 1.5]) as [number, number, number];
/** how much of the orthophoto's own hue is kept on the near ground (its earth and litter): the rest is neutral */
const KARST_HUE_KEEP = Number(_q.get('karsthue') ?? 0);
/** metres the skin's tone and the lichen take a tile (their frames: the pavement 0.9 m, the blocks' lichen at 1.2 m) */
const KARST_TONE_M = Number(_q.get('karsttone') ?? 1.2);
/** the relief (rock-detail's tile, his pavement): sizes, slope, cavity and the level tops' share. Lab: ?kdsizes ?kdslope ?kdcav ?kdflat
 *  (Round four: round one's, the quiet grey skin, with the stone's own light let go near at hand, ground.ts
 *  KARST_NEAR. Round three's cavity, 0.65 0.42, and its warm low sun on this relief read as straw and fibres near at
 *  hand: KARST.md, Round four) */
const KARST_DETAIL = { sizes: _kn('kdsizes', [0.9, 4.2]), slope: _kn('kdslope', [0.7, 0.35]), cavity: _kn('kdcav', [0.32, 0.22]), flat: Number(_q.get('kdflat') ?? 0.85) };
/** (Round four, lab only, ?kshare=1) his own sun on his pavement (IMG_1651 t0), kept: karst-detail's B is the share of
 *  the light his sun gave each pixel of the skin's tile (his lit frame over the tone the tile carries, mean 1, linear
 *  over 0..6), the tile turned at bake time so his sun falls from the island's bearing (269 degrees; pipeline
 *  PAVE_TURN_DEG). On gentle bare stone it multiplies the island's direct sun only (sunKept), so his lobes are lit and
 *  his cups dark where the sun reaches, and in any shadow the tone is the sun-divided one. It took the fibres away but
 *  near at hand read as warm dirt with pale scribbles, not his rock, so it is not the default (KARST.md, Round four).
 *  With it, the relief should be left off gentle ground: ?kshare=1&kdflat=0&kdslope=0.35,0.35&karstsun=2.5,1.65,0.95&karstnear=0,0 */
const KARST_SHARE = _q.get('kshare') === '1';
/** (round four, lab ?klichen=1) the knob's and the brinks' lichen as round three. Off by default: its code alone cost
 *  0.4 ms at rock-3m, where it draws nothing (KARST.md, R4.3); the crust stays */
export const KARST_LICHEN_ON = _q.get('klichen') === '1';
const SUN_SHARE_MAX = 6;
/** The lichen, as REFERENCE-B.md measured it in diffuse light beside his clean stone (198 195 192): each colour over
 *  that stone's, linear, so it sits on the island's stone as it sat on his. Lemon at the edges, egg-yolk, deep orange
 *  at the cores; the grey-black crust (84 81 74) */
const LICHEN_EDGE = [0.91, 0.54, 0.057] as const;
/** (the tile's lichen level at which the knob's rock turns orange. Round two's tile is his block tops' mosaic: his
 *  rosettes as cores (0.55 up), closed into sheets by a join field (0.2 to 0.5 inside each sheet's outline). Round two
 *  drew from 0.38, so only the cores and the join beside them showed: lemon scribbles in lines. Round three draws the
 *  whole closed sheet (0.18), lemon only on its rim, and lets it grow only in colonies (karstColony): fewer, larger
 *  merged sheets.) */
const KARST_LICHEN_T = Number(_q.get('lichent') ?? 0.18);
/** (round three) metres a tile of the lichen in ground.ts's read (its own read; the cape's shares the skin's 1.2 m):
 *  his brink's sheets are 10 to 30 cm, the tile's 12 to 18 at 1.2 m. Lab ?lichenm= */
export const KARST_LICHEN_M = Number(_q.get('lichenm') ?? 1.8);
/** (round three) where on the knob the lichen grows at all: colonies a metre or two across, from a few sines of the
 *  world's x and z (arithmetic only, no read). Inside one the whole sheets show, between them the crust alone. About
 *  36% of the knob's ground. On the survey's smooth knob the sheets still read as flecks in lines, not his merged
 *  sheets, so the brief's fallback holds: less of it (-0.2 to 0.05, 57%, only put more flecks in view). Lab
 *  ?colony=lo,hi (the threshold on the field, -1..1; lower = more) */
const KARST_COLONY = _kn('colony', [0.05, 0.3]);
export const karstColony = (p: any) => {
  if (KX.has('colony')) return float(1);
  const a = sin(p.x.mul(1.9).add(sin(p.z.mul(1.3)).mul(1.5))).mul(sin(p.z.mul(2.2).add(sin(p.x.mul(1.1)).mul(1.5))));
  return smoothstep(KARST_COLONY[0], KARST_COLONY[1], a);
};
const LICHEN_MID = [0.67, 0.3, 0.024] as const;
const LICHEN_CORE = [0.54, 0.2, 0.012] as const;
const CRUST = [0.16, 0.15, 0.13] as const;
/** terra rossa in the joints (109 80 66 in shade, over his stone's 198 195 192) */
const ROSSA_K = [0.27, 0.14, 0.097] as const;
/** (lab: the red earth's strength, ?karstrossa=; round three 0.12 from 0.35: it warmed the near shade to brown) */
const KARST_ROSSA = Number(_q.get('karstrossa') ?? 0.12);
/** (round two) the crust mosaic's strength away from the brink's knob (the weathered tops' speckle) and on it (his
 *  block tops: the mosaic whole). Lab: ?karstcrust=out,knob */
const KARST_CRUST_AT = _kn('karstcrust', [0.6, 1]); // (round three: 0.6 off the knob, from 0.35: his weathered skin is crusted grey)
/** (round two) the lichen's ground. His block tops in the last metres before the brink are not in the survey: at his
 *  feet (-202, -226.2) its half metre is a shoulder of 75 to 80 degrees (normal y 0.2 to 0.25, the ground 168.7), and
 *  three metres in from it the top is level (y 0.84, 173.7); a metre out it has fallen 2.8 m and is the rounded upper
 *  face over the sheer one (1662-down's foreground). So the lichen goes by height, not by slope: on the brink's top and
 *  its shoulder down to about a metre and a half under his feet (KARST_LICHEN_Y), on anything but an overhang
 *  (KARST_LICHEN_UP, the normal's y), and nowhere down the face below. Lab ?licheny=a,b ?lichenup=a,b */
export const KARST_LICHEN_UP = _kn('lichenup', [0.1, 0.18]);
export const KARST_LICHEN_Y = _kn('licheny', [166.8, 167.6]);
/** where the lichen is heaviest: the knob of the north brink above the goats' ledge, his 19:10 clips (REFERENCE-B.md:
 *  world -202, 170.3, -226, the ground under his 1663 and 1662 eye), whole within LICHEN_KNOB_R[0] m of it and gone by LICHEN_KNOB_R[1] m (REFERENCE-B: a quarter to a
 *  third of the rock in the last 5 to 8 m, under 0.5% 15 m back) */
const LICHEN_KNOB = [-202, 170.3, -226] as const;
const LICHEN_KNOB_R = [Number(_q.get('lichenin') ?? 6), Number(_q.get('lichenout') ?? 16)] as const;
/** (KARST) how much of the knob's lichen a place takes, 1 within LICHEN_KNOB_R[0] m of the knob, 0 past [1]: the
 *  distance in three dimensions, so it runs a few metres over the brink and not down the sheer face */
export const karstKnob = (p: any) => smoothstep(LICHEN_KNOB_R[1], LICHEN_KNOB_R[0], length(p.sub(vec3(LICHEN_KNOB[0], LICHEN_KNOB[1], LICHEN_KNOB[2]))));
/** (KARST) the lichen over a stone: b the karst tone tile's B (0.5 none, above it the orange's depth with the halos),
 *  zone how heavily it grows here (0 to 1), lum the stone's own luminance (the colours are his over his 198 195 192
 *  stone, so they scale with it), far 1 where a sheet is under a pixel (the zone's mean cover, a third, in the middle
 *  colour). Returns the colour and its weight. */
/** (round two: under half, his block's stone value against its pale skin: the crust mosaic, laid first, whole on the
 *  knob and a speckle elsewhere; far off it averages, and is let go by half) */
export const karstCrust = (b: any, zone: any, far: any) =>
  float(0.5).sub(b).mul(2).max(0).mul(mix(float(KARST_CRUST_AT[0]), float(KARST_CRUST_AT[1]), zone)).mul(mix(float(1), float(0.5), far));
export function karstLichenOver(b: any, zone: any, lum: any, far: any, colony: any = float(1)): { col: any; k: any; crust: any } {
  const lf = b.sub(0.5).mul(2).max(0);
  const crust = karstCrust(b, zone, far);
  const t = mix(float(0.97), float(KARST_LICHEN_T), zone);
  const on = smoothstep(t, t.add(0.03), lf).mul(smoothstep(0.0, 0.05, zone)).mul(colony);
  // (round three: his egg-yolk (165 115 30) over the sheet, lemon only on its outer rim, his deeper orange where the
  // rosettes themselves lie inside it)
  const near = mix(mix(vec3(...LICHEN_EDGE), vec3(...LICHEN_MID), smoothstep(0.0, 0.07, lf.sub(t))), vec3(...LICHEN_CORE), smoothstep(0.6, 0.9, lf));
  const scale = lum.div(0.55);
  return { col: mix(near, vec3(...LICHEN_MID), far).mul(scale), k: mix(on, zone.mul(colony).mul(0.4), far), crust };
}
/** `?capelook=b6`: the cape's ground as it was before round three's B7 (the orthophoto's own grade, the whole sky light,
 *  no bounce; rock.ts reads the same switch for the limestone) */
export const CAPE_LOOK_B6 = _q.get('capelook') === 'b6';
const triple = (k: string, d: [number, number, number], old: [number, number, number] = [1, 1, 1]) => {
  const v = (_q.get(k) ?? '').split(',').map(Number);
  return (v.length === 3 && v.every(Number.isFinite) ? v : CAPE_LOOK_B6 ? old : d) as [number, number, number];
};
// The blue cast (round three, B7). Lit by the island's day (B2's dome) the cape's bare stone came out at 130 136 140
// close and 129 134 139 from 120 m, against 008's lit rock at 153 145 135. Two causes, measured at 120 m:
//  - the orthophoto's own grade: its bare stone is 127 133 129 (green over red, blue level with red), where his
//    limestone runs red over green over blue by 7 to 10 levels a step;
//  - the dome's light: with ?env=0 the lit stone went to 125 127 124 (the environment adds 15 levels of blue and 4 of
//    red), and in shade the sky's light alone is 71 79 96. The haze adds 3 of blue from there.
// So on the cape's own material: the stone's grade turned to his (STONE_GRADE, which also carries the dome's blue for
// the lit faces), a smaller share of the sky's light (CAPE_SKY), and in its place the warm light its own lit stone and
// leaves throw into its shade (CAPE_BOUNCE, going with the sun: capeDaylight). The island's light is untouched.
/** The orthophoto's grade taken out on the bare stone (linear multipliers on the albedo sheet and the stone's tone) */
export const STONE_GRADE = triple('capeg', [1.575, 1.31, 1.1]);
/** and on the leaves (the maquis' tone, and the albedo sheet where the cover says maquis) */
const LEAF_GRADE = triple('capel', [0.95, 1.0, 0.55]);
/** The cape's share of the sky's light (the fill and the dome's), and the warm light its own lit stone and leaves throw
 *  into its shade in place of the rest (linear, times the ground's own colour; ground.ts adds it as light) */
export const CAPE_SKY = Number(_q.get('capesky') ?? (CAPE_LOOK_B6 ? 1 : 0.7));
export const CAPE_BOUNCE = triple('capebounce', [0.1, 0.075, 0.04], [0, 0, 0]);
/** ?plants=kit (cape-trees.ts): the maquis stands as the plant kit's plants, each with its own shade on the ground, so
 *  near at hand the ground under the canopy's map is not painted as leaves (dark stains round every plant, and a
 *  second shadow): it is the bare ground darkened by the litter under the shrubs (CAPE_LITTER of the way to
 *  LITTER_TONE), with no canopy relief to turn its normal or cast its shade. Far off, the orthophoto's picture as before.
 *  (round five, s2s-plants-2: the plants now fill the measured crowns, so the map is mostly under them; where it shows
 *  past them it was olive-khaki patches, and on the cliff ledges at 300 m brown smears. The litter is a grey-brown a
 *  little darker than the stone, and the olive tufts keep to the map's edge as with today's shrubs, not under it.) */
const KIT_GROUND = _q.get('plants') !== 'old';
const CAPE_LITTER = Number(_q.get('capelitter') ?? 0.35);
const LITTER_TONE = triple('littertone', [0.8, 0.77, 0.72]);
/** how much of the olive tufts and the darkening round the clumps stand under the map in kit mode (?littertufts) */
const KIT_TUFTS = Number(_q.get('littertufts') ?? 0.3);
/** (?flora=1, the plants thread's switch, read here as cape-trees/maquis-kit.ts reads it) the shrub litter only where
 *  shrubs still stand: the lighthouse in the crowns' slab metres and the radius inside which every crown stays a shrub
 *  (cape-trees.ts LIGHTHOUSE_SLAB, FLORA_HILL; ?floraHill as there). Lab: ?floralitter=old, the litter as before */
const FLORA_GROUND = _q.get('flora') !== '0' && _q.get('floralitter') !== 'old';
const FLORA_HILL_M = Number(_q.get('floraHill') ?? 160);
const LIGHTHOUSE_SLAB_XZ: [number, number] = [551.08, 610.85];
/** The sun on the cape's neighbours against the island's day (1 1 1 by day): def.ts sets it each frame from the sun's
 *  colour, strength and height, so the bounce goes down with the descent's dusk and is nothing at night. */
export const capeDaylight = uniform(new THREE.Color(1, 1, 1));
/** (KARST) 1 by day, 0 once the sun has gone (the descent's blue hour and its night): his pale stone is his stone in
 *  his day's light. In the night the descent ends in, his photograph's rock is warm and dark (68 67 59 by the tripod);
 *  the karst albedo under the blue hour's fill read pale blue-grey. So with the sun's going the stone goes back to
 *  today's colours, and the descent's last frame, which hands over to his photograph, is today's (KARST.md, round two) */
// A fresh node at each use: one node shared by the cape's surface and the ground's light was built first inside a
// branch of the cape's surface and assigned there only, so the ground's light read it as 0 wherever that branch was
// not taken (most of the ground at rock-10m fell back to today's stone, with none of the stone's own light).
export const karstDay = () => smoothstep(0.02, 0.35, dot(capeDaylight, vec3(0.2126, 0.7152, 0.0722)));
/** (KARST) the stone's own light. Round three (KARST.md, Round three): judged by relations inside matched frames, the
 *  lighthouse's lit wall as the common white (his phone and the island at 1658, 4CA-end, 7C8-end, 357F and A6F1). His
 *  far hill's lit stone is 0.71 to 0.75 of the wall's luminance, red over green 1.10 to 1.16, blue over green 0.76 to
 *  0.86; his near weathered stone lit 0.67 to 0.68 of it, and in shade neutral grey. Round two's absolute targets were
 *  his palest clean block and drew snow. The 12 degree sun reaches the stone at a graze, so its warmth is carried by a
 *  low-sun colour on the island's sun (KARST_SUN), the sky's share is the cape's own (KARST_SKY 1), and the stone's
 *  albedo is neutral and a little down (KARST_GAIN): hill lit within 5% of his ratio, R/G and B/G within 4%.
 *  The stone only, by day only (karstDay); the light on the lighthouse, road, plants and sea is the island's.
 *  Lab: ?karstsun=r,g,b ?karstsky= ?karstgain= ?karstbounce= (and globalThis.__karstLight, to try values on one load) */
export const KARST_SUN = _kn('karstsun', [3.0, 1.65, 0.42]) as [number, number, number];
export const KARST_SKY = Number(_q.get('karstsky') ?? 1.0);
/** (KARST) the stone's albedo by day, a neutral gain (?karstgain=), capped at 0.9 */
export const KARST_GAIN = Number(_q.get('karstgain') ?? 0.85);
/** the three as uniforms, so the lab can try values on one load (globalThis.__karstLight under the switch) */
export const karstSunU = uniform(new THREE.Color(...KARST_SUN));
export const karstSkyU = uniform(KARST_SKY);
export const karstGainU = uniform(KARST_GAIN);
/** (KARST, round three) how much of the cape's warm bounce (CAPE_BOUNCE) the bare stone keeps by day. His weathered
 *  stone in shade is neutral to cool grey (R/G 0.94, B/G 0.95 beside the lit wall at 4CA and 7C8); with the whole
 *  bounce the island's read warm-brown (R/G 1.08 to 1.12), the near ground as sand. Lab ?karstbounce= */
export const KARST_BOUNCE = Number(_q.get('karstbounce') ?? 0.4);
export const karstBounceU = uniform(KARST_BOUNCE);
if (KARST) (globalThis as any).__karstLight = { sun: karstSunU, sky: karstSkyU, gain: karstGainU, bounce: karstBounceU };
/** (KARST) a karst value by day, today's by night (karstDay): both linear colours */
/** (Round four) metres from the eye over which the stone's own light (KARST_SUN, SKY, GAIN, BOUNCE) comes in: none
 *  nearer than the first, whole past the second. Near at hand the stone is round one's quiet grey skin under the
 *  island's light; from afar round three's colour. Lab ?karstnear=a,b (0,0 everywhere, as round three) */
const KARST_NEAR = _kn('karstnear', [20, 60]);
export const karstFar = (p: any) => (KARST_NEAR[1] <= 0 ? float(1) : smoothstep(KARST_NEAR[0], KARST_NEAR[1], length(cameraPosition.sub(p))));
export const karstOrToday =(karst: any, today: any) => (KARST ? (KX.has('ortoday') ? karst : mix(today, karst, karstDay())) : today);

export function capeSurface(o: CapeOptions) {
  const { rect, tones } = o.sheets.meta;
  const p = positionWorld;
  const inside = capeInside(o.sheets, o.xs);
  // The cape's ground is worked out only where it shows (`o.shows`; round three, B4: from the orbit it was read over
  // the whole slab). Everything it reads from outside is set down before the branch, the pixel's reach included, and
  // its maps are read with that reach (a map read inside a branch must be told it: sand.ts, tapWhere); what it gives
  // back is read with `gate` in the sum, so it is read after the branch.
  const inXs = property('float'), inZs = property('float'), inMacro = property('vec3'), inShows = property('float');
  const pxX = property('vec3'), pxY = property('vec3'); // the pixel's reach on the ground, across and down
  const outColor = property('vec3'), outN = property('vec3'), outRough = property('float'), outKept = property('float');
  const outVeg = property('float'), outRelief = property('float'), outSeen = property('float');
  const inBrink = KARST ? property('float') : null;
  const ab = o.layout !== 'b';
  /** the slab's (xs, zs) change over a world step (dx, dz): t and a, (dx, -dz); b, (-dz, -dx) */
  const slabStep = (r: any) => (ab ? vec2(r.x, r.z.negate()) : vec2(r.z.negate(), r.x.negate()));
  /** the sheets' uv change over a pixel across and down (u along xs, v against zs) */
  const sheetGrad = (r: any) => { const d = slabStep(r); return vec2(d.x.div(rect.cell * rect.nx), d.y.negate().div(rect.cell * rect.nz)); };
  const sheetTap = (t: THREE.Texture, at: any) => texture(t, at).grad(sheetGrad(pxX), sheetGrad(pxY));
  const toneTap = (at: any) => texture(o.sheets.tones, at).grad(sheetGrad(pxX).mul(vec2(0.5, 1)), sheetGrad(pxY).mul(vec2(0.5, 1)));
  const worldTap = (t: THREE.Texture, at: any, size: number) => texture(t, at).grad(pxX.xz.div(size), pxY.xz.div(size));
  const gate = Fn(() => {
    pxX.assign(dFdx(p));
    pxY.assign(dFdy(p));
    inXs.assign(o.xs);
    inZs.assign(o.zs);
    inMacro.assign(o.macroNormal);
    inShows.assign(o.shows ?? float(1));
    if (inBrink) inBrink.assign(o.brink ?? float(0));
    outColor.assign(vec3(0));
    outN.assign(inMacro);
    outRough.assign(0.9);
    outKept.assign(1);
    outVeg.assign(0);
    outRelief.assign(0);
    outSeen.assign(1);
    If(inShows.greaterThan(0), () => {
      // the sheets' u runs along x from the rectangle's first sample; v down the image (row 0 is the front edge, z = 0, and
      // three flips images on the way in)
      const u = inXs.sub(rect.x0).div(rect.cell).add(0.5).div(rect.nx);
      const v = float(1).sub(inZs.sub(rect.z0).div(rect.cell).add(0.5).div(rect.nz));
      const uv = vec2(u, v);
      const C = sheetTap(o.sheets.cover, uv);
      /** (KARST) a stone colour of the orthophoto's, its hue let go to his neutral grey and graded to his pale stone */
      const karstStone = (c: any) => mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, KARST_HUE_KEEP).mul(vec3(...KARST_GRADE));
      const albedoRaw = sheetTap(o.sheets.albedo, uv).rgb;
      const albedoToday = albedoRaw.mul(mix(vec3(...STONE_GRADE), vec3(...LEAF_GRADE), C.r));
      const albedo = KARST ? karstOrToday(mix(karstStone(albedoRaw), albedoRaw.mul(vec3(...LEAF_GRADE)), C.r), albedoToday) : albedoToday;
      // a texel of the cover sheet, in uv
      const du = 1 / rect.nx, dv = 1 / rect.nz;
      // the slab's x and z in uv: world to slab is (x, -z) for t and a, (-z, -x) for b; v runs against zs
      const ab = o.layout !== 'b';
      const [sx, sy, sz] = o.sunDir;
      const flat = Math.hypot(sx, sz) || 1;
      const sunXs = ab ? sx / flat : -sz / flat, sunZs = ab ? -sz / flat : -sx / flat;
      const sunTan = Math.max(sy, 0.05) / flat;

      // the canopy's (and the walls') height over the bare earth, metres, and its slope across the sheet
      const relief = C.g.mul(6);
      const rX = sheetTap(o.sheets.cover, uv.add(vec2(du, 0))).g.mul(6), rZ = sheetTap(o.sheets.cover, uv.sub(vec2(0, dv))).g.mul(6);
      const gXs = rX.sub(relief).div(rect.cell), gZs = rZ.sub(relief).div(rect.cell);
      // slab gradient to world: t and a, x = xs and z = -zs; b, x = -zs and z = -xs
      const gWorld = ab ? vec3(gXs, 0, gZs.negate()) : vec3(gZs.negate(), 0, gXs.negate());
      // its shadow down the sun: the canopy a metre, two and three and a half toward the sun, against the sun's height
      const towards = (m: number) => sheetTap(o.sheets.cover, uv.add(vec2(sunXs * m * du / rect.cell, -sunZs * m * dv / rect.cell))).g.mul(6);
      const over = max(max(towards(1.0).sub(relief).sub(1.0 * sunTan), towards(2.0).sub(relief).sub(2.0 * sunTan)), towards(3.5).sub(relief).sub(3.5 * sunTan));
      const castShade = KIT_GROUND ? float(0) : smoothstep(0.0, 0.5, over);

      // the pixel's reach on the ground, for the hand-over and for detail that must fade before it crawls
      const footprint = pixelFoot(pxX, pxY).max(1e-4); // (Wyoming's footprint; the long axis under ?fp=old: footprint.ts)
      const near = smoothstep(0.42, 0.18, footprint);          // the picture's 0.5 m texels are two pixels or more
      const fine = smoothstep(0.12, 0.04, footprint);           // detail of a few centimetres can show

      const noise = noiseTaps(o.noise);
      const n1 = noise.at(p.x.div(0.55), p.z.div(0.55), 0.31, 0.77);   // clumps and stones, about half a metre
      const n2 = noise.at(p.x.div(1.7), p.z.div(1.7), 0.61, 0.13);     // a metre or two
      const n0 = noise.at(p.x.div(0.17), p.z.div(0.17), 0.83, 0.47);   // leaves and grit
      // the maquis' edge, sharpened under the sheet's texel by noise so a bush is not a blurred square
      const vegSoft = C.r;
      const vegSharp = smoothstep(0.42, 0.58, vegSoft.add(n1.x.mul(0.22)).add(n2.y.mul(0.12)));
      const veg = mix(vegSoft, vegSharp, near);
      const stone = C.b.mul(float(1).sub(veg));

      // the two tones under the detail, side by side in one sheet (the bare stone left, the maquis right)
      const tU = u.clamp(0.5 / tones.nx, 1 - 0.5 / tones.nx).mul(0.5);
      const tv = v;
      const bareRaw = toneTap(vec2(tU, tv)).rgb;
      const bareTone = KARST ? karstOrToday(karstStone(bareRaw), bareRaw.mul(vec3(...STONE_GRADE))) : bareRaw.mul(vec3(...STONE_GRADE));
      const vegTone = toneTap(vec2(tU.add(0.5), tv)).rgb.mul(vec3(...LEAF_GRADE));

      // the stone near at hand: its grown tile's tone at two sizes (rock.ts's), lichen in orange patches and grit
      o.rockTone.wrapS = o.rockTone.wrapT = THREE.RepeatWrapping;
      // (with the photographed stone: the worn rock's tone and occlusion at its own size, and its relief from the normal
      // tile at the same place, in place of the grown tone's second size and the slope that was read off its colours)
      const cc0 = !!o.stoneTile;
      // (KARST: his skin's tone and the brink's lichen at their own size, the tile's place wandered by the metre noise
      // so its repeat does not line up)
      const stoneUv = KARST ? p.xz.div(KARST_TONE_M).add(0.37).add(vec2(n2.x, n2.z).mul(0.14)) : p.xz.div(2.4).add(0.37);
      const toneAt = cc0 ? worldTap(o.rockTone, stoneUv, KARST ? KARST_TONE_M : 2.4) : null;
      const toneA = toneAt ? vec3(toneAt.y.mul(mix(float(1), toneAt.w.div(0.9632), 0.5)).mul(2)) : worldTap(o.rockTone, p.xz.div(4.2).add(0.37), 4.2).rgb.mul(2);
      const toneB = cc0 ? vec3(1) : worldTap(o.rockTone, p.xz.div(1.3).add(0.71), 1.3).rgb.mul(2);
      const fineSlope = cc0 && !(o.detail && !CAPE_DETAIL_OLD) ? worldTap(o.stoneTile!, stoneUv, 2.4).zw.mul(2).sub(1) : null;
      // (KARST round four) his sun's share at the same place and turn as the skin's tone (KARST_SHARE)
      const shareAt = KARST && KARST_SHARE && toneAt && o.detail ? worldTap(o.detail.tile.tex, stoneUv, KARST_TONE_M).z.mul(SUN_SHARE_MAX) : null;
      const lichen = smoothstep(0.38, 0.62, n1.z.mul(0.7).add(n2.w.mul(0.5))).mul(smoothstep(0.2, 0.0, veg)).mul(0.55);
      const stoneDetail = mix(vec3(1), toneA, KARST ? 0.85 : 0.8).mul(mix(vec3(1), toneB, fine.mul(0.6)))
        .mul(float(1).add(n0.y.mul(0.12).mul(fine)));
      let bare: any = bareTone.mul(stoneDetail);
      let karstZone: any = float(0), karstLichen: any = float(0);
      if (KARST && toneAt && inBrink && !KX.has('lichen')) {
        // (KARST) the crust and the lichen from the tile's B (his 1662 blocks: above half the orange, its depth from
        // edge to core with a halo round each thallus; below half the grey-black crust)
        // where it grows: heavily on the knob above the goats' ledge, a little along the other brinks (inBrink), next
        // to nothing elsewhere; on the knob by height (round two, KARST_LICHEN_Y: the top and its shoulder, not the
        // rounded face nor the sheer one below), none under the plants
        karstZone = max(karstKnob(p).mul(smoothstep(KARST_LICHEN_Y[0], KARST_LICHEN_Y[1], p.y)), inBrink.mul(0.15)).mul(smoothstep(KARST_LICHEN_UP[0], KARST_LICHEN_UP[1], inMacro.y)).mul(float(1).sub(veg));
        // (a lower threshold where it is heavy: the halos join the thalli into sheets of 10 to 30 cm; from afar a sheet is
        // under a pixel, and the cover it averages to shows: karstLichenOver)
        // (round four: the crust everywhere, as before. The lichen's colour, its weight and the colonies' sines only under
        // ?klichen=1 (KARST_LICHEN_ON): left in the shader they cost 0.4 ms at rock-3m even where a branch skipped them,
        // with the zone 0 over all its ground (KARST.md, R4.3). What its colour reads is set down before the branch)
        const farL = property('float');
        farL.assign(smoothstep(0.02, 0.08, footprint));
        const crust = karstCrust(toneAt.z, karstZone, farL);
        // (the crust mosaic first, then the lichen in it: his block tops)
        bare = mix(bare, bareTone.mul(vec3(...CRUST)), crust);
        if (KARST_LICHEN_ON) {
          const lumL = property('float'), lK = property('float'), lCol = property('vec3');
          lumL.assign(dot(bareTone, vec3(0.2126, 0.7152, 0.0722)));
          lK.assign(0);
          lCol.assign(vec3(0));
          If(karstZone.greaterThan(0), () => {
            const li = karstLichenOver(toneAt.z, karstZone, lumL, farL, karstColony(p));
            lK.assign(li.k);
            lCol.assign(li.col);
          });
          karstLichen = lK;
          bare = mix(bare, lCol, karstLichen);
        }
      } else {
        bare = mix(bare, bareTone.mul(vec3(1.25, 0.8, 0.42)), lichen.mul(0.6)); // orange lichen on the grey (009)
      }
      // Round the maquis' clumps (the cover read over about 4 m): the ground darkens toward them, in their shade and
      // the litter under them, and the carritx grass and the low scrub between them turn the stone olive in tufts (009)
      // (?plants=kit: under the canopy's map too, so the tufts do not ring the clumps' painted outlines)
      const cover4 = texture(o.sheets.cover, uv).level(float(2));
      // (?flora=1, KARST round three) where the crowns round here stand as shrubs: the litter, the darkening and the
      // tufts go with them, and where a crown the survey saw nothing standing on grew as tussocks (cape-trees.ts, beyond
      // FLORA_HILL of the lighthouse) the bare ground carries none. The same read's G (canopy metres / 6) over its R
      // (cover), both over about 2 m: under 0.03 m round every unmeasured crown (p90 0.06), 0.27 m round the measured
      // (median; cape-cover.png against cape-trees.json). Without the switch, 1 as before.
      const shrubLitter: any = FLORA_GROUND
        ? max(smoothstep(0.05, 0.2, cover4.g.mul(6).div(max(cover4.r, 0.05))),
          smoothstep(FLORA_HILL_M + 10, FLORA_HILL_M - 10, length(vec2(inXs.sub(LIGHTHOUSE_SLAB_XZ[0]), inZs.sub(LIGHTHOUSE_SLAB_XZ[1])))))
        : float(1);
      const around = smoothstep(0.06, 0.4, cover4.r).mul(float(1).sub(veg.mul(KIT_GROUND ? 1 - KIT_TUFTS : 1))).mul(shrubLitter);
      const tufts = smoothstep(0.05, 0.35, n1.y.mul(0.6).add(n2.x.mul(0.5)).add(around.mul(0.5)).sub(0.25)).mul(around);
      bare = mix(bare, bareTone.mul(vec3(0.62, 0.66, 0.4)), tufts.mul(0.75));
      bare = bare.mul(float(1).sub(around.mul(0.32)));
      // and the small scrub and the grass's tussocks over all of it, half a metre and less, thickest by the maquis: the
      // fine dark speckle of 008's tops (bare, the ground read as snow from 120 m)
      const tussock = smoothstep(0.16, 0.36, n1.w.mul(0.7).add(n0.y.mul(0.45)).add(around.mul(0.25))).mul(float(1).sub(veg));
      // (close by they are let down to a tint: as flat patches under a few metres they read as paint, not plants)
      const seenFrom = smoothstep(40, 100, length(cameraPosition.sub(p)));
      bare = mix(bare, bareTone.mul(vec3(0.42, 0.46, 0.28)), tussock.mul(mix(float(0.22), float(0.7), seenFrom)));
      // rubble: stones of a hand to a forearm in a paler mortar, where the survey says stone stands
      const rubble = smoothstep(0.1, -0.1, n1.w.mul(0.8).add(n0.x.mul(0.4)));
      bare = mix(bare, mix(bareTone.mul(0.92), bareTone.mul(1.12), rubble), stone.mul(0.7));
      // the scree's gravel bed (screeBed): where its stones lie thick, the ground between them is the same broken
      // limestone, paler than the earth and grained a few centimetres (his 004: the aprons below the hairpins are pale
      // grey stone, not red earth); its edge broken by the half-metre noise, not the metre texels; the grain let go to
      // its mean before it crawls
      let bedShown: any = float(0), bedGrad: any = vec3(0), gritVis: any = float(0);
      if (SCREE_BED) {
        const [bw, bh] = bedSize(rect);
        const bedUv = vec2(inXs.sub(rect.x0).div(BED_CELL).add(0.5).div(bw), inZs.sub(rect.z0).div(BED_CELL).add(0.5).div(bh));
        // (round four, SCREE_GRIT: its four texels in one load, weighed as the filter would; screeBed)
        const bedFrac = vec2(inXs.sub(rect.x0).div(BED_CELL), inZs.sub(rect.z0).div(BED_CELL)).clamp(vec2(0), vec2(bw - 1, bh - 1));
        const bedCell = floor(bedFrac), bedW = bedFrac.sub(bedCell);
        const bed4 = SCREE_GRIT ? textureLoad(screeBed(o.sheets), ivec2(bedCell.clamp(vec2(0), vec2(bw - 1, bh - 1)))) : null;
        const bedRaw = bed4 ? mix(mix(bed4.r, bed4.g, bedW.x), mix(bed4.b, bed4.a, bedW.x), bedW.y)
          : texture(screeBed(o.sheets), bedUv).level(0).r;
        const GRIT = SCREE_GROUND === 'grit';
        const bedM = (GRIT ? smoothstep(0.06, 0.62, bedRaw.add(n1.x.mul(0.2)).add(n0.z.mul(0.1)))
          : smoothstep(0.1, 0.45, bedRaw.add(n1.x.mul(0.16)).add(n0.z.mul(0.08)))).mul(float(1).sub(veg));
        // its chips (site-1ust): a cell pattern of 3.5 cm (the nearest of nine jittered points), each cell a chip of
        // its own tone and tilt, a few sunk dark between the others, the gaps thin and broken; worked out only near at
        // hand on the bed, and let go to its mean before it crawls. (As noise alone the grains read as camouflage
        // blotches; with a whole dark line round every cell, as crazy paving)
        const chipK = GRIT ? float(0) : smoothstep(0.007, 0.003, footprint).mul(smoothstep(0.01, 0.06, bedM));
        const chipTone = property('float'), chipTilt = property('vec3');
        chipTone.assign(0);
        chipTilt.assign(vec3(0));
        if (!GRIT) If(chipK.greaterThan(0), () => {
          const CELL = 0.035;
          const g = p.xz.div(CELL), gi = floor(g), gf = fract(g);
          /** a hash of a cell to two numbers 0..1 (Hoskins' without sine, the cell kept small) */
          const hash2 = (c: any) => {
            const q: any = mod(c, 1024);
            let p3: any = fract(vec3(q.x, q.y, q.x).mul(vec3(0.1031, 0.103, 0.0973)));
            p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
            return fract(vec2(p3.x.add(p3.y), p3.x.add(p3.z)).mul(p3.zy));
          };
          let best: any = float(8), second: any = float(8), id: any = gi;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const c = gi.add(vec2(dx, dy));
            const d = vec2(dx, dy).add(hash2(c).mul(0.85).add(0.075)).sub(gf);
            const dd = dot(d, d);
            const nearer = dd.lessThan(best);
            second = select(nearer, best, min(second, dd));
            id = select(nearer, c, id);
            best = min(best, dd);
          }
          const edge = sqrt(second).sub(sqrt(best)); // about twice the distance to the gap, in cells
          const h = hash2(id.add(vec2(17, 59)));
          const h2 = hash2(id.add(vec2(83, 7)));
          // (the gap shows on about half of each cell's edges: where two chips' own numbers say they lie apart)
          const apart = smoothstep(0.35, 0.65, h2.x.add(hash2(gi.add(vec2(5, 31))).x).mul(0.5));
          const inChip = float(1).sub(smoothstep(0.08, 0.02, edge).mul(apart));
          const sunk = smoothstep(0.86, 0.92, h2.y);
          chipTone.assign(mix(float(-0.3), h.x.sub(0.5).mul(0.45).sub(sunk.mul(0.3)), inChip).mul(chipK));
          chipTilt.assign(vec3(h.x.sub(0.5), 0, h.y.sub(0.5)).mul(0.9).mul(inChip).mul(chipK));
        });
        const drift = noise.at(p.x.div(0.11), p.z.div(0.11), 0.43, 0.29).y.mul(smoothstep(0.06, 0.025, footprint));
        // (the grit: the cliffs' weathered limestone, rock.ts FACE_GREY, nearly twice as pale as fines are, a twelfth of the
        // earth's own tone kept; in patches of half a metre and flecked at 11 and 3 cm, the fine fleck let go before it
        // crawls; the rock's detail kept under it at three quarters, so it is not a flat wash)
        const fleck = noise.at(p.x.div(0.03), p.z.div(0.03), 0.17, 0.61).x.mul(smoothstep(0.02, 0.008, footprint));
        const patch = noise.at(p.x.div(0.45), p.z.div(0.45), 0.71, 0.13).z;
        // (round four, SCREE_GRIT: the grit's tile, scree-grit.ts, at a metre and again a 2.73rd of that for the fines; its
        // value on the grit's colour, the sun it keeps on the sun's light, its slope on the normal, each read about its
        // mean so the ground keeps its value as the mipmaps average it. The chips whole while a pixel is under 8 mm, gone
        // by 20; the fines whole under 3 mm, gone by 8, and at three fifths. Their strength varied over half a metre and
        // more, so no two of the tile's repeats read alike)
        let gritTone: any = float(0), gritSlope: any = vec2(0);
        if (GRIT && SCREE_GRIT) {
          const G = screeGrit(o.sheets);
          const gTone = property('float'), gVis = property('float'), gSlope = property('vec2');
          gTone.assign(0);
          gVis.assign(0);
          gSlope.assign(vec2(0));
          const kA = smoothstep(0.02, 0.008, footprint).mul(bedM);
          If(kA.greaterThan(0.002), () => {
            const kB = smoothstep(0.008, 0.003, footprint).mul(bedM).mul(0.6);
            const kAm = kA.mul(float(0.8).add(patch.mul(0.5)).add(n2.z.mul(0.3)).clamp(0.35, 1.25));
            const sA = GRIT_TILE_M, sB = GRIT_TILE_M / 2.73;
            const a = worldTap(G.tex, p.xz.div(sA).add(vec2(0.31, 0.67)), sA);
            const b = GRIT_B ? worldTap(G.tex, p.xz.div(sB).add(vec2(0.53, 0.19)), sB) : vec4(G.valueMean, G.visMean, 0.5, 0.5);
            gTone.assign(a.r.sub(G.valueMean).mul(kAm).add(b.r.sub(G.valueMean).mul(kB)).mul((VALUE_HI - VALUE_LO) * GRIT_K[0]));
            gVis.assign(a.g.sub(G.visMean).mul(kAm).add(b.g.sub(G.visMean).mul(kB)).mul(GRIT_K[1]));
            // (the slope at a third: at the evening's sun, 12 degrees up, a chip's face turned to it took several times
            // the light of the ground about it, and where the sun reaches the grit it read as salt and pepper)
            gSlope.assign(a.ba.sub(0.5).mul(kAm).add(b.ba.sub(0.5).mul(kB)).mul(2 * SLOPE_MAX * 0.35 * GRIT_K[2]));
          });
          gritTone = gTone;
          gritVis = gVis;
          gritSlope = gSlope;
        }
        const grit = mix(bareTone, karstOrToday(vec3(0.56, 0.555, 0.545), vec3(...GRIT_LIME)), GRIT_MIX).mul(float(GRIT_GAIN).add(patch.mul(0.12)).add(drift.mul(0.16)).add(fleck.mul(0.12))).mul(float(1).add(gritTone));
        const gravel = GRIT ? grit : mix(bareTone, vec3(0.43, 0.41, 0.36), 0.6).mul(float(0.86).add(chipTone.mul(0.5)).add(drift.mul(0.06)));
        bare = mix(bare, gravel, bedM.mul(GRIT ? GRIT_LAY : 0.9));
        bedGrad = GRIT ? vec3(gritSlope.x, 0, gritSlope.y) : chipTilt.mul(bedM);
        bedShown = bedM;
      }
      // the maquis near at hand: clumps lit on their crowns and dark in their gaps, dark olive to green-grey
      const clump = saturate(n1.x.mul(0.5).add(n0.z.mul(0.35)).add(0.5));
      const leaf = vegTone.mul(mix(float(0.55), float(1.3), clump)).mul(float(1).add(n0.w.mul(0.15).mul(fine)));
      const nearColor = KIT_GROUND ? mix(bare, bare.mul(vec3(...LITTER_TONE)), veg.mul(CAPE_LITTER).mul(shrubLitter)) : mix(bare, leaf, veg);
      let color: any = mix(albedo, nearColor, near);
      // the cast shadow of what stands is light, not colour; but its skirts are darker (the leaves' own shade, and the
      // ground under them sees little sky)
      const skirt = smoothstep(1.4, 0.25, relief).mul(veg).mul(KIT_GROUND ? 0 : 0.28);
      color = color.mul(float(1).sub(skirt));

      // the normal: the bare earth's, turned by what stands on it (the maquis' crowns to the light, its sides away), and the
      // stone's tile close by
      const standsUp = KIT_GROUND ? float(0) : smoothstep(0.1, 0.5, relief);
      const lean = gWorld.mul(mix(float(0.55), float(0.9), near)).mul(standsUp);
      // (the grown tone's channels read as a slope wrinkled the cape's ground like paper; the worn rock's own relief does not)
      const crownBump = vec3(n1.x.sub(n1.y), 0, n1.z.sub(n1.w)).mul(KIT_GROUND ? 0 : 0.5).mul(veg).mul(near);
      const CD = KARST ? { ...CAPE_DETAIL, ...KARST_DETAIL } : CAPE_DETAIL;
      const det = o.detail && !CAPE_DETAIL_OLD ? rockDetail({
        p, n: inMacro, dpx: pxX, dpy: pxY, tile: o.detail.tile, tier: o.detail.tier, salt: 9,
        sizes: CD.sizes, slope: CD.slope, cavity: CD.cavity, planes: CD.planes,
        // (on the slopes, where the tile combed; a level top keeps a third of it, where whole it read as crumpled paper)
        // (under the scree's bed, a third of it: the bed is gravel, not the rock's planes)
        shows: float(1).sub(veg).mul(mix(float(CD.flat), float(1), smoothstep(0.96, 0.82, inMacro.y))).mul(float(1).sub(bedShown.mul(SCREE_GROUND === 'grit' ? 0.25 : 0.66))),
      }) : null;
      const tileSlope = det ? vec3(0) : (fineSlope ? vec3(fineSlope.x, 0, fineSlope.y).mul(1.6 * 0.85)
        : vec3(toneA.x.sub(toneA.y), 0, toneA.z.sub(toneA.y)).mul(0.35)).mul(near).mul(float(1).sub(veg));
      const normal = det ? normalize(bend(normalize(inMacro.sub(lean)), det.grad).add(crownBump).sub(bedGrad))
        : normalize(inMacro.sub(lean).add(tileSlope).add(crownBump).sub(bedGrad));
      if (det) color = color.mul(det.tone);
      // (KARST) red earth in the deepest hollows and joints of the pavement, as in his 1651 and 1652, under the lichen
      if (det && KARST) {
        const hollow = smoothstep(0.1, 0.26, float(1).sub(det.tone)).mul(float(1).sub(veg)).mul(float(1).sub(karstLichen)).mul(near);
        color = mix(color, vec3(...ROSSA_K).mul(dot(bareTone, vec3(0.2126, 0.7152, 0.0722)).div(0.55)), hollow.mul(KARST_ROSSA));
      }

      // (lab, round nine r9-cliff: ?capedbg= shows one of the cape's terms in its colour; read it unlit with ?gdbg=cape)
      const CDBG = _q.get('capedbg');
      outColor.assign(CDBG === 'share' ? vec3(shareAt ? shareAt.div(SUN_SHARE_MAX) : float(0)) : CDBG === 'lichen' ? vec3(karstZone, karstLichen, inBrink ?? float(0)) : CDBG === 'bare' ? bareTone : CDBG === 'albedo' ? albedo : CDBG === 'veg' ? vec3(veg) : CDBG === 'near' ? vec3(near)
        : CDBG === 'around' ? vec3(around) : CDBG === 'cover' ? C.rgb : CDBG === 'veg-tone' ? vegTone : CDBG === 'bed' ? vec3(bedShown) : color);
      outN.assign(normal);
      outRough.assign(mix(float(0.86), float(0.93), veg));
      // (KARST round four) his sun's share on gentle bare stone, by day (KARST_SHARE)
      const shareK = shareAt ? float(1).sub(veg).mul(float(1).sub(bedShown)).mul(smoothstep(0.82, 0.96, inMacro.y)).mul(karstDay()) : null;
      const sunShare = shareAt && shareK ? mix(float(1), shareAt, shareK) : float(1);
      outKept.assign(float(1).sub(castShade.mul(0.85)).mul(float(1).add(gritVis)).mul(sunShare));
      outVeg.assign(veg);
      outRelief.assign(relief);
      // 0 where the sheets hold no stone to lay (round nine, r9-cliff): along the shore the orthophoto's bare-stone tone
      // (carried under the maquis) is near black, the flight's shade under the cliffs and the sea's dark water taken in
      // where the survey's land meets it (about 2% of the land's texels, all at the shore). Laid as albedo, that was the
      // black shadow in the lower left of Jack's view of October 15, with no caster at the island's sun; ground.ts gives such ground rock.ts's stone.
      // Lit bare limestone stands at 0.15 to 0.3 (linear luminance before the grade; the sheet's median 0.23).
      outSeen.assign(smoothstep(0.035, 0.085, KARST ? dot(bareRaw, vec3(0.2126, 0.7152, 0.0722)) : dot(bareTone, vec3(0.2126 / STONE_GRADE[0], 0.7152 / STONE_GRADE[1], 0.0722 / STONE_GRADE[2]))));
    });
    return float(0);
  })();
  return {
    color: outColor.add(gate),
    normal: outN.add(gate),
    roughness: outRough.add(gate),
    /** where the cape's sheets apply (1 inside their rectangle) */
    inside,
    /** 0..1, the sun's light kept on this ground (what stands toward the sun shades it) */
    sunKept: outKept.add(gate),
    veg: outVeg.add(gate),
    relief: outRelief.add(gate),
    /** 0..1, whether the sheets hold stone here (0 on the orthophoto's black shore: ground.ts lays rock.ts's stone) */
    stoneSeen: outSeen.add(gate),
    leafLit: vec3(...LEAF_LIT),
    /** the share of the sky's light this ground takes (ground.ts: aoNode) */
    skyShare: CAPE_SKY,
    /** the warm light thrown into it by its neighbours, as light leaving it (ground.ts: emissive) */
    bounce: outColor.add(gate).mul(vec3(...CAPE_BOUNCE)).mul(capeDaylight),
  };
}

/** Where the cape's sheets apply (1 inside their rectangle), from the slab's own x. */
export function capeInside(sheets: CapeSheets, xs: any) {
  const { rect } = sheets.meta;
  return smoothstep(rect.x0, rect.x0 + 8, xs).mul(smoothstep(rect.x1, rect.x1 - 2, xs));
}
