// Wyoming island, the river bend (?cut=bend): the Snake's bend under the range where he stood on its east bluff on
// 8 August 2025 at 16:08 MDT ("The river bend under the range", wyoming-20250808-001, his phone's own fix), as a
// 700 x 700 m slab from the 2022 survey on the engine's plinth, the Teton range at its true place and size as the
// world round it (far.ts mountWorld), under the hour's sky and its deck. The creek cut's code (creek.ts) by import.
//
// THE PLACE (pipeline/wyoming_bend.py, data/bend.json; the gate's frame: east, north, up metres from the ranch gate;
// world x = north - n0, y = up, z = east - e0 of the cut's centre, the far edge west, facing the range):
//   the cut   east -2130 to -1430, north 1080 to 1780: his bluff 197 m inside the east edge, the sage terrace behind
//             it, the river coming down from the north under the bluff and turning under him to run off west-north-
//             west, the gravel bar on the inside of the bend, cottonwood, spruce and willow on the floodplain inside
//             the loop; the river in through the north edge and out through the west edge.
// THE GROUND. bed.bin (the 1 m lidar DEM at 0.5 m with the river's MODELLED bed under its surface) as a 1 m mesh, its
// shading per pixel from the 0.5 m sheet; the creek's ground material over the bend's six masks (NAIP 0.6 m, 19 July
// 2022; the bar the only gravel). The cut faces (the creek's): soil and silt over the Snake's cobble outwash, and
// where the border crosses the river (the north and west edges) a wall of water over its bed.
// THE WATER is a STILL-WATER STAND-IN (named so in the scene: 'wyoming bend water (still stand-in)'): surface0.bin
// over channel-bed.bin, the bed seen through it by depth and the sky by Fresnel. The core's flowing river replaces
// it (CORE-REQUESTS, d752083: inflow, outflow and the measured discharge). &still=0 takes it off.
// THE PLANTS. The sage from the masks (sage/place.ts placeFromField: density sage, trail tracks, grass, wet,
// rabbitbrush toward the bar's margins), the grass tufts from 60 device px a metre; every crown of trees.bin inside
// the cut through the trees module with the lidar's class, height, radius and ground.
// THE WORLD. mountWorld with the Tetons alone (round three), the island's instant his minute, 16:08:21 MDT
// (22:08:21 UTC), for the engine's sun; the wind of that minute (bend.json `wind`: the ECMWF IFS 9 km analysis
// through Open-Meteo's archive, 3.1 m/s from 291, MODELLED) for the sage, the trees and the clouds. THE SKY is his
// cover's: scattered fair-weather cumulus at the bases KJAC reported (cumulus.ts), computed, their shadows on the
// ground and the range, over a clear sky measured on his frame by elevation and bearing (valley.ts makeBendSky);
// &sky=deck the creek's 11 August deck instead, &rays=1 the 11 August shafts over the cumulus, &deck=plain no clouds.
// THE CAMERA. One lens, 32 degrees vertical, never changed by the island; the floor is `minElevation`. The first view
// (VIEW below): low in the sage on the terrace behind his bluff, facing the range, the bend under the bluff's lip out
// of sight; zooming out on the core's orbit shows the island whole.
// ?view=bend (or cover) stands where he stood with his lens (bend.json `pose`: the fix refined on the Tetons'
// skyline and the tree row); ?view=down&e=&n=&ppm=. Enter (the descent) ends on the same camera and hands the engine
// `descent.photo` for its cut.
// ADDRESS: &az= &el= &dist= the first view; &sagePx= &grassPx= &sageTris= &treeTris= the plants' cuts and budgets;
// &fartrees=old the trees' clumps from round three's handover (100 to 230 m), not FAR_HAND's (past the slab's far edge,
// for trees under FAR_HAND_PX's 24 to 32 px a metre: farther than about 130 to 175 m); &fartrees=all FAR_HAND at any size;
// &handKeep= the share of their blades those trees keep (FAR_HAND_KEEP, 0.7); &willowDetail= &cottonwoodDetail=
// those kinds' factor on their size for their level of detail (KIND_DETAIL: 3, max detail's, and 2; 1 is before October 29);
// &stones3d=0 the bar's stones painted only, not stood up (cobbles.ts; before October 30), &stones3d=check the stones as
// flat magenta discs over their paint in green, to see that the two agree; &stonesPx=<lo>,<hi> the stones' relief from
// none to whole between these radii on screen (device px; cobbles.ts FADE_PX), &stonesPeb=<k> the pebbles' at k times
// those (PEB_FADE), &stoneSets=cobbles the pebbles painted, &stoneShade=0 no shade of the stones on each other,
// &stonesWatch=1 counts in __wyoming.info() the stones that come in already standing (pops), &stonePlants=0 no shade of
// the sage on the stones;
// &shore=0 no stony margin on the banks away from the bar (bar.ts shoreHand; before October 29); &grassTint=0 the
// tufts straw on the meadow too (MEADOW_TUFT); &grassWhole=0 the tufts thinned as the shrubs are, not left out whole
// (sage/lod.ts GRASS_WHOLE, 0.4; both before October 29); &grassReach=0 the tufts as before October 30: handed to the
// sage's far level from 480 device px a metre (8.7 m at his window) though grass has no far cards, so none was seen past
// it, and each blade drawn at its own width however thin on screen (sage/materials.ts FAR GRASS; the room's mount sets it);
// &graze=8 the sage's far cards cut as the sight line grazes as the module's own (GRAZE_BEND's 4 keeps the far stand);
// &sage=0 &trees=0 &still=0 &near=0 to take a part off; &world=all round two's whole valley; &below=valley; ?t= freezes
// island time; &hold=0 lets the plants fill over the first frames (the old way; by default the first frame holds
// them whole, see ONE FRAME).
import { BackSide, BufferAttribute, BufferGeometry, CustomBlending, Group, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, SphereGeometry, Vector3, Vector2 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext, IslandDef, IslandDescent } from '../types';
import { photographerOn, spotOf } from '../touches/photographer';
import bend from './data/bend.json';
import { AIR, AIR_BEND, AIR_RAYS, makeAir } from './air';
import { CLOUDS, makeClouds, type Clouds, type DeckClouds } from './clouds';
import { CUMULUS, makeCumulus, type Cumulus } from './cumulus';
import { GROUND_AB, SAGE_CROWN, SAGE_STAND, blur, cutMaterial, driveSage, groundMaterial, latUv, latticeMesh, loadMask, loadPlace, placeTextures, sampleSheet, TONE, waterFaces, waterMaterial, type Lattice, type Light, type Place, type PlaceTextures } from './creek';
import { groundMap } from './earth';
import { mountWorld, type FarWorld } from './far';
import { makeUniforms, type GroundUniforms } from './ground';
import { trueCut, type Rect } from './remap';
import { createSage, placeFromField, prepareSage, sampler, warmSage, type Placement, type PreparedSage, type Raster, type Sage } from './sage';
import { createCarpet, type Carpet } from './grass-carpet';
import { GRASS_MIN_PX } from './sage/lod';
import { GRAZE0, GRAZE1, setRabbitNear } from './sage/materials';
import { setRabbitFar } from './sage/far';
import { latticeGround } from './sage/lattice-ground';
import { Terrain, loadSheets, type Coarse, type Derived, type Fine, type Sheets } from './sheets';
import { makeHour, type Hour } from './sky';
import { HIGH_AB, loadHisSky, type HisSky } from './his-sky';
import { makeBendSky, makeValley, valleyStops, type Valley } from './valley';
import { FAR_HAND, FAR_HAND_KEEP, FAR_HAND_PX, KIND_DETAIL, TREE_PASS_LIFT, TRUNK_FLOOR, createTrees, warmTrees, type Trees } from './trees';
import { setFlora as setTreeFlora } from './trees/materials';
import { setFlora as setSageFlora } from './sage/palette';
import { barOver, loadFlow, riverMaterial, riverMesh } from './river';
import { barCobbles, driftClear, driftWood, loadBarSheet, shoreHand, type DriftPiece } from './bar';
import { driftShade, type DriftShade } from './drift-shade';
import { FADE_PX, MAX_FADE_PX, PEB_FADE, createCobbles, type Cobbles } from './cobbles';
import { downVantage, poseVantage, type Pose, type Vantage } from './views';
import { farAir } from './world';
import { makeLip } from './lip';
import { sceneSize } from '../renderer';
import { createRiders, prefetchRiders } from './riders';
import { createJackRide } from './jack-ride';
import { touchOn } from '../touches/switch';
import { createElk, prefetchElk } from './elk';
import { createEagle, prefetchEagle } from './eagle';
import { createDescentPath, type BendGround } from './descent-path';
import trailDoc from './data/riders.json';
import { addVisit } from '../touches/visit';
import { standDownAtFloor } from '../touches/visit-story';
/** the picture's size as the scene pass draws it (a governor step shrinks it, not the canvas: renderer.ts sceneSize) */
const drawn = new Vector2();

/* eslint-disable @typescript-eslint/no-explicit-any */
const { Fn, If, clamp, float, length, max, min, mix, normalize, positionLocal, smoothstep, texture, uniform, vec2, vec3, vec4 } = TSL as any;
type N = any;

/** For looking: &cu_<name>=<number> sets any number of the cumulus' parameters (cumulus.ts CUMULUS). */
const cuTune = (q: URLSearchParams): Partial<typeof CUMULUS> => {
  const o: Record<string, number> = {};
  for (const [k, v] of Object.entries(CUMULUS)) if (typeof v === 'number' && q.has('cu_' + k)) o[k] = Number(q.get('cu_' + k));
  return o as Partial<typeof CUMULUS>;
};

/** The island's instant: his minute, 8 August 2025, 16:08:21 MDT. */
const WORLD_UTC = '2025-08-08T22:08:21Z';
const LAT: Lattice = bend.lattice as Lattice;
export const BEND_RECT: Rect = { ...bend.cut.rect_en };
const RAD = Math.PI / 180;
/** The wind at his minute (bend.json `wind.at_1608`, MODELLED). */
const WIND = { speed: bend.wind.at_1608.speed_ms, fromDeg: bend.wind.at_1608.from_deg };

/**
 * His pose for the cover (bend.json `pose`). camera_x is heading, pitch, roll, focal and principal point in px of the
 * 16:9 band it was solved on (`pose.image.band_16x9`: his November 6 crop, 3200 x 1800); the lip's picks (lip/grow.ts)
 * are in that band too, so they take CX as it is. The cover is his whole 3:2 edit since November 27 (Jack: "grab the
 * newer edit"), the band its rows 154 to 4690 at full size: `pose.image` is that 3:2 rendition (3200 x 2133) with the
 * band's principal point moved down by the band's top (61.111 px), so the cut lands on his whole frame.
 */
const CX = bend.pose.camera_x;
const IMG = bend.pose.image;
export const BEND_POSE: Pose = {
  name: 'bend',
  photo: 'wyoming-20250808-001',
  east: bend.pose.east,
  north: bend.pose.north,
  eye: bend.pose.eye_over_ground_m,
  up: bend.pose.eye_up_m,
  heading: CX[0],
  pitch: CX[1],
  roll: CX[2],
  focalPx: CX[3],
  width: IMG.width,
  height: IMG.height,
  principal: [IMG.principal_point_px[0], IMG.principal_point_px[1]],
  utc: WORLD_UTC,
  source: 'data/bend.json pose (pipeline/wyoming_bend.py pose: the fix refined on the Tetons and the tree row)',
};
/** The 16:9 band of his frame the pose was solved on, in px of the 3200 rendition: the room's move and its closing tilt
 *  are recorded through the lens that fills a window with this band, its principal point in the window's middle. */
export const BEND_BAND = { top: IMG.band_16x9.top_px, width: IMG.band_16x9.width, height: IMG.band_16x9.height };

/**
 * His meadow behind the bar against the creek's straw sward, as lit (linear, per channel): the 75th percentile of his
 * frame's sunlit green floodplain (sRGB 106, 109, 52) over the render's straw there at his pose (166, 153, 108), the
 * bar matching between the two. Laid on the ground's colour by the bake's `meadow` mask.
 */
const MEADOW_OLD = [0.38, 0.48, 0.23] as const;
/**
 * (E21, bead site-npg5; Jack's night review, November 6: the flora toward his cover.) His cover's sunlit floodplain in
 * front of the willows (wyoming-20250808-001 at 2200 px, [880,735,1070,790]) reads mean (97,110,55), brightest 40%
 * (141,158,78): a bright yellow-green, green over red by 1.12. The island's meadow beside the bar (wyoming_146.51,
 * -37.50,182.72 h-66.2 p-12.0 f31.6, sunlit) read mean (113,110,63), brightest 40% (131,128,84): as bright, but khaki,
 * red over green. Per channel in linear light x (1.1, 1.41, 1.1) on the old, most of the way to his (blue kept: at
 * his pose the far meadow is short of blue already, mean (78,81,30) against his (97,110,55)). ?flora=old
 * MEADOW_OLD, as before. The ground, the grass carpet and the tufts all take it from here.
 */
const MEADOW_NEW = [0.42, 0.68, 0.25] as const;
const MEADOW: [number, number, number] = [...MEADOW_NEW];
/**
 * The same on the tufts of grass that stand on the meadow (sage, SageOptions.grassTint; their seed heads keep their
 * straw), 1.3 times the ground's: a sunlit blade over the meadow's mean, which has its shade and soil in it. Drawn
 * straw over the meadow's green, the tufts a few metres from the eye stood out from it as a pale ring that ended
 * where they were thinned away (Jack, October 29: grass drew only in a ring close around the viewer).
 */
const MEADOW_TUFT: [number, number, number] = [MEADOW[0] * 1.3, MEADOW[1] * 1.3, MEADOW[2] * 1.3];
/** THE FLORA (E21): his cover's colours on the meadow (MEADOW), the sage's leaves (sage/palette.ts) and the trees
 *  (trees/materials.ts), or with ?flora=old all as before. Set before anything is built. */
function setFlora(old: boolean): void {
  const m = old ? MEADOW_OLD : MEADOW_NEW;
  for (let i = 0; i < 3; i++) { MEADOW[i] = m[i]; MEADOW_TUFT[i] = m[i] * 1.3; }
  setSageFlora(old);
  setTreeFlora(old);
}

/**
 * The sage's far cards' cut where the sight line grazes the ground, as a factor on its 1.5 device px a metre (sage/
 * materials.ts grazeCut; the module's own is 8). Round seven, Wyoming's far trees: at the first view the floodplain
 * 480 to 650 m out (east -1900 to -2120, north 1100 to 1320; the sage mask 0.5 to 0.9 there, no meadow) is seen at a
 * sine of 0.02 to 0.03, so 8 cut its cards under 7 to 9 px a metre, where they stand at 6 to 8; the ground's stand
 * paint seen low (creek.ts, TONE.standBody) was all that was left, a flat dark band under the far cottonwoods. At 4
 * the cards stand to the slab's far edge. &graze=8 the old cut.
 */
const GRAZE_BEND = 4;
/** metres of water over the drawn ground at a lidar crown's foot beyond which the crown is left out (M21: a crown in
 *  the river; a bank tree's foot at the water's edge, under a few centimetres of the surface's last cell, stays) */
const WET_FOOT = 0.1;

/** (r10-wymount) The page's thread let go for a moment between the ground's long steps, so a scroll (or a frame)
 *  waiting on it gets in. */
const yieldMain = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** (r10-wymount) The terrain (sheets.ts Terrain: its cells, and derive for the sun) made in three workers side by side
 *  (terrain.worker.ts, the same code to the bit: the cells, derive's range-h part, its slab-h and near-h part) from
 *  the moment the sheets are loaded, beside the rest of the ground's loading (the bend's masks closed, the flow and
 *  the bar's sheet decoded): on the page it was one step of 0.58 to 0.63 s that held the page's thread. Any failure,
 *  or no Worker: made here, as before. ?wymount=old or ?terrain=main: made here. */
export function deriveTerrain(sheets: Sheets, sun: [number, number, number], offThread: boolean): Promise<{ terrain: Terrain; derived: Derived }> {
  const here = (): { terrain: Terrain; derived: Derived } => {
    const terrain = new Terrain(sheets);
    return { terrain, derived: terrain.derive(sun) };
  };
  if (!offThread || typeof Worker === 'undefined') return Promise.resolve().then(here);
  const ask = <T,>(msg: unknown): Promise<T> =>
    new Promise((done, fail) => {
      const w = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ error?: string; out: T }>) => {
        w.terminate();
        if (e.data.error) fail(new Error(e.data.error));
        else done(e.data.out);
      };
      w.onerror = (e) => {
        w.terminate();
        fail(e);
      };
      w.postMessage(msg);
    });
  const { range, slab, near, snow } = sheets;
  return Promise.all([
    ask<{ coarse: Coarse; fine: Fine }>({ job: 'cells', sheets: { range, slab, near } }),
    ask<Pick<Derived, 'rangeSlope' | 'rangeShadow' | 'rangeOpen' | 'rangeIce' | 'rangeLate'>>({ job: 'range', range, snow, sun }),
    ask<Pick<Derived, 'nearSlope' | 'nearShadow' | 'nearOpen' | 'slabSlope' | 'slabShadow' | 'slabOpen'>>({ job: 'rest', slab, near, sun }),
  ]).then(
    ([cells, r, o]) => ({ terrain: new Terrain(sheets, cells), derived: { ...o, ...r } as Derived }),
    () => here(),
  );
}

/** A grey mask's closing (dilation then erosion, square, radius r cells): gaps narrower than 2r filled. */
function closeMask(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const pass = (a: Uint8Array, take: (x: number, y: number) => number, init: number): Uint8Array => {
    const t = new Uint8Array(a.length);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let v = init;
        for (let d = -r; d <= r; d++) {
          const ii = Math.min(w - 1, Math.max(0, i + d));
          v = take(v, a[j * w + ii]);
        }
        t[j * w + i] = v;
      }
    const o = new Uint8Array(a.length);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let v = init;
        for (let d = -r; d <= r; d++) {
          const jj = Math.min(h - 1, Math.max(0, j + d));
          v = take(v, t[jj * w + i]);
        }
        o[j * w + i] = v;
      }
    return o;
  };
  return pass(pass(src, Math.max, 0), Math.min, 255);
}

/** The bend's own sheets beside the creek's six (pipeline/wyoming_bend.py masks): cut banks and the floodplain's meadow. */
async function loadBendPlace(base: string, shoreOn = true): Promise<Place & { bank: Uint8Array; meadow: Uint8Array; shore: Float32Array }> {
  const n = LAT.width * LAT.height;
  const [pl, bank, meadow] = await Promise.all([loadPlace(base, LAT), loadMask(`${base}bank.png`, n), loadMask(`${base}meadow.png`, n)]);
  const m = pl.masks;
  // the bar's paint closed over its thin lines (round three, builder W): NAIP's 1 to 1.5 m lines of grass and wrack
  // along the bar (his frame's drift logs and tufts) painted as hard olive stripes; the paint is closed over 1.5 m (a
  // dilation then an erosion of the gravel mask), the grass layer that places the tufts keeps them
  m.gravel = closeMask(m.gravel, LAT.width, LAT.height, 3);
  await yieldMain();
  // the shore (bar.ts shoreHand): every bank's stony margin, up to about 30 cm over the water and gone by 65; no tuft
  // or bush is placed on it (Jack, October 29: odd holes in the stony margin)
  const shore = shoreOn ? shoreHand(pl.bed, pl.surface, pl.channel, LAT) : new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k++) {
    const h = shore[k];
    if (!(h >= 0) || m.wet[k] > 127) continue;
    const t = Math.min(1, Math.max(0, (h - 0.3) / 0.35)), b = 1 - t * t * (3 - 2 * t);
    if (b <= 0) continue;
    m.grass[k] = Math.round(m.grass[k] * (1 - b));
    m.sage[k] = Math.round(m.sage[k] * (1 - b));
  }
  await yieldMain();
  // the cut banks are bare (no plant is placed on them, and the ground's own bare earth shows): with the tracks
  for (let k = 0; k < n; k++) if (bank[k] > m.tracks[k]) m.tracks[k] = bank[k];
  // rabbitbrush on the terraces among the sage, more by the tracks, none on the floodplain or the bar (the creek's
  // rule sends it to the bars' margins, where the Spread Creek fan has it; no bar here carries it in his frame; his
  // 001 shows no yellow on the bluff, so a scatter only)
  const sageS = new Float32Array(n);
  for (let k = 0; k < n; k++) sageS[k] = m.sage[k] / 255;
  const sm = blur(sageS, LAT.width, LAT.height, 8);
  for (let k = 0; k < n; k++) {
    const t = Math.min(1, Math.max(0, (sm[k] - 0.3) / 0.3));
    pl.rabbit[k] = (0.05 + 0.12 * (m.tracks[k] / 255)) * t * t * (3 - 2 * t) * (1 - meadow[k] / 255) * (1 - m.gravel[k] / 255);
  }
  return { ...pl, bank, meadow, shore };
}

/**
 * The still water over the river's domain inside the cut. As the creek's (creek.ts waterMesh), except that the
 * surface runs on past the wet cells, carrying the water's level, until the ground stands over it (up to 12 cells),
 * so its edge always lies under the bank and the bank cuts it: on the bar's gentle shelf the creek's one-cell ring
 * left the surface's 1 m cells standing in the air as stairs at his pose.
 */
function waterMeshBend(p: Place, rect: Rect, e0: number, n0: number): BufferGeometry | null {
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
  for (let pass = 0; pass < 12; pass++) {
    const next = lvl.slice();
    let grew = 0;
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
            const kk = jj * W + ii;
            const v = lvl[kk];
            // grow only from a cell whose water stands over its ground (its edge would show)
            if (!Number.isNaN(v) && v > p.channel.data[kk] + 0.002 && !(v <= best)) best = v;
          }
        if (!Number.isNaN(best)) {
          next[k] = best;
          grew++;
        }
      }
    lvl.set(next);
    if (!grew) break;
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
      if (Number.isNaN(lvl[k]) || !inside(e, n)) continue;
      map[k] = pos.length / 3;
      // (a hair under the level where the cell is dry, so the ground wins the depth test at the very edge)
      pos.push(n - n0, lvl[k] + (dep[k] > 0.015 ? 0.01 : 0.0), e - e0);
      depth.push(Math.max(0, lvl[k] - p.channel.data[k]));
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

/**
 * The first view and the orbit's limits. The target (east, north in the gate's frame; on the ground there) is on the
 * terrace behind his bluff; azimuth 0 looks west from the east edge toward the range. The seat (round three, the lead):
 * chosen from trees.bin so that no crown within 600 m whose top stands over 2 degrees falls between bearings 255 and
 * 285 (the range from the Grand to Moran, nothing tall across it; the first seat had a bare snag at its centre) and
 * six over 6 degrees stand at the sides (trees framing the view, as in his screenshot 13); its target 0.5 m over the
 * ground there. &tilt=zoom (for Jack to feel, NOT the default): the floor rises with distance, 3 degrees within 70 m to
 * 12 beyond about 110 m, so a wheel-out from the low first view also tilts the camera up and shows the island whole.
 * That is camera motion tied to his zoom; the default moves only where his own drag takes it.
 */
/** MAX DETAIL (detail.ts): the sage's and trees' level of detail as if the picture were this many times as tall, and
 *  the triangle budget each then has (none of a capture's views reaches it). */
const MAX_PLANTS = 3;
const MAX_PLANT_TRIS = 40_000_000;
/** MAX DETAIL: the world past the slab (far.ts) within this many triangles (a visitor's 2,000,000), the cumulus' march
 *  in this many steps (CUMULUS' 40). */
const MAX_WORLD_TRIS = 8_000_000;
const MAX_CLOUD_STEPS = 96;
/** THE DETAIL RUNGS (governor.ts): factors on what build set. trees: the trees' level of detail (debug.detail, was 1:
 *  a far tree keeps its blades by the square of it, each drawn smaller, and a near one hands over to its clumps that
 *  much farther; FAR_HAND_PX's band moves with it, so the far belt is blades where it was); treeTris: their triangle
 *  budget (was VIEW.treeTris); keep: how much of the way from FAR_HAND_KEEP's 0.7 of the far belt's blades to all of
 *  them (was 0); sage: the sage's level of detail over its WIDE 1.25 (was 1: more blades in the middle distance, its
 *  far cards handed over to as plants that much farther); sageTris: its triangle budget (was VIEW.sageTris). Chosen
 *  from round seven's costs (trees/index.ts FAR_HAND_KEEP), not yet timed at his window (October 29).
 *  ?wyrung=trees,treeTris,keep,sage,sageTris (lab) puts one set at rungs 1 and 2, ten numbers rung 1's then rung 2's,
 *  to time others without a build. */
interface RungLift {
  trees: number;
  treeTris: number;
  keep: number;
  sage: number;
  sageTris: number;
}
const RUNG_LIFTS: RungLift[] = [
  { trees: 1, treeTris: 1, keep: 0, sage: 1, sageTris: 1 },
  // 1: the far trees (lumpy, to Jack): about 2.8 times the far belt's blades (1.4 squared, and all of them, not 0.7),
  // each that much smaller; the sage a little (1.1: about 1.2 times its blades)
  { trees: 1.4, treeTris: 1.7, keep: 1, sage: 1.1, sageTris: 1.25 },
  // 2: the far trees at 1.8 (about 4.6 times their blades) and the middle distance's sage at 1.3 (1.7 times)
  { trees: 1.8, treeTris: 2.6, keep: 1, sage: 1.3, sageTris: 1.75 },
];
/** THE DETAIL RUNGS: seconds over which a rung's lifts come in or go (no pop: the trees are chosen each frame of it). */
const RUNG_EASE = 0.6;
/** STEPPED DOWN (October 29): the far sage's card cut in the scene pass's own pixels a metre from half scale down (at
 *  full scale the creek's, sagePx; eased between); the canvas's cut is that over the scale, never under sagePx.
 *  ?farcut=<from half scale down> (lab), ?farcut=off the cut as before (canvas pixels whatever the scale). */
const STEP_CUT_HALF = 3;
/** THE SCREEN'S LIFT (November 6, site-hpd). The sage is chosen on the canvas's device pixels, so a window drawn at one
 *  pixel a CSS px (his Dell, 1920 x 1080 at 1x) chose it as if the picture were half as tall as his Mac's at 2x: each
 *  shrub thinned to a few blades drawn large (dark, blotchy crowns, the path between them bare, a rabbitbrush's few
 *  heads one big yellow patch), where the intro's film, recorded at max detail and scaled down, shows the shrubs whole;
 *  the hand-over from its last frame jumped 6.84 levels at the Dell (64 x 38; the Mac's 4.75). Now a window under 2 px a
 *  CSS px chooses the sage as if it were drawn at 2 (the factor on its level of detail: 2 at 1x, 1.33 at 1.5x, 1 at 2x
 *  and over), so the Dell's shrubs are the Mac's, at a fifth of the pixels. Whole at the pass's full scale (and under a
 *  boost, whose larger pass is what the lift chooses for) and down to SCREEN_LIFT_WHOLE of it, eased out to none by
 *  SCREEN_LIFT_GONE: a governor step's smaller pass is STEPPED DOWN's. Whole through tier 0's small step (0.8: the proxy
 *  review, November 6, saw it thin the crowns again 4.5 s after the hand-over when it went at 0.75 to 1), mostly kept
 *  at tier 1 (0.75: 1.8), gone at tier 1's small step (0.62). ?sagelift=0 as before (the canvas's pixels),
 *  ?sagelift=<k> that factor (lab). */
const SCREEN_LIFT_AT = 2;
const SCREEN_LIFT_WHOLE = 0.8;
const SCREEN_LIFT_GONE = 0.62;
/** The stepped-down far sage's paint (the ground phase, SATELLITE): the crowns' albedo and how much of the light their
 *  shade beside them takes, set so the field at his zoomed-out view at half scale has the mean colour of the cards'
 *  field at full scale (October 29: 128, 138, 132 against 131, 138, 133 in sRGB over the field west of the river;
 *  earth.ts's near crown, 0.215, 0.228, 0.175 at 0.45, came out 136, 145, 140). ?sat=r,g,b,shade (lab). */
const SAT_TONE: [number, number, number] = [0.19, 0.205, 0.14];
const SAT_SHADE = 0.85;
const VIEW = { fov: 32, target: [-1560, 1410] as [number, number], targetUp: -29.96, azimuth: 6, elevation: 3.5, distance: 40, minElevation: 3, maxElevation: 90, minDistance: 20, maxDistance: 1100, sagePx: 1.5, grassPx: 60, sageTris: 450_000, treeTris: 600_000 };

export interface BendDeps {
  sheetsBase: string;
}

export function makeBendDef(search: string, deps: BendDeps): IslandDef {
  const q = new URLSearchParams(search);
  setFlora(q.get('flora') === 'old');
  setRabbitFar(q.get('rabbitfar') === 'old');
  setRabbitNear(q.get('rabbitnear') === 'old', q.get('rabbitheadk') ? Number(q.get('rabbitheadk')) : undefined);
  const num = (k: string, d: number): number => {
    const v = q.get(k);
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const view = q.get('view') ?? 'orbit';
  const posed = view !== 'orbit' && view !== 'down';
  const frozen = q.has('t') ? num('t', 0) : null;
  const deckArg = q.get('deck') ?? 'rays';
  const rays = deckArg !== 'plain';
  // the sky: his cover's cumulus (the default), or the creek's deck (&sky=deck); &rays=1 lays the deck's shafts over
  // the cumulus
  const useCumulus = q.get('sky') !== 'deck';
  const shaftsOn = q.get('rays') === '1';
  // HIS EDIT'S SKY (his-sky.ts; N47, November 6): the cumulus is the record and stays the island's sky; his sky is
  // cross-faded in where the island hands over to his photograph (the Enter, below; the room's opening move,
  // _wyoming-room.ts, through __wyoming.hisSky). ?skyfade=0 the plain hand-overs (no his sky at all); ?bendsky=his his
  // sky on the whole island instead of the cumulus (to compare: no cumulus drawn, no cloud shadows)
  // E19 (Jack's night review, November 6: "I like the MySky replacement version more. I really do"): HIS SKY IS THE
  // ISLAND'S DEFAULT now, with the high layer over the extension (his-sky.ts). ?bendsky=cumulus the 8 August cumulus as
  // before (with the hand-overs' cross-fades). The room keeps the cumulus (_wyoming-room.ts sets bendsky=cumulus: its
  // arrival films were recorded with it). Until the Wyoming intro is recorded again, its film (the cumulus) hands over
  // to his sky inside the film's own 0.5 s dissolve.
  const skyFade = q.get('skyfade') !== '0';
  const bendHis = q.get('bendsky') !== 'cumulus' && !(q.get('skyfade') === '0' && !q.has('bendsky'));
  let hisSky: HisSky | null = null;
  let hisP: Promise<HisSky | null> | null = null;
  const dome = q.get('dome') !== '0';
  // ONE FRAME (the default; builder L, round three): build holds the first frame until the plants are whole for the
  // opening camera (see the ONE FRAME block). &hold=0 the old progressive fill, to compare
  const hold = q.get('hold') !== '0';
  const rect: Rect = { ...BEND_RECT };
  const centre: [number, number] = [(rect.west + rect.east) / 2, (rect.south + rect.north) / 2];
  const cut = trueCut(rect, [centre[0], centre[1], 25]);
  const base = `${deps.sheetsBase}bend/`;
  const bedMin = bend.sheets.bed.min_m;
  const bedMax = bend.sheets.bed.max_m;
  // the slab's base 2.5 m under the deepest modelled bed: on the river's edges a wall of water over a thin band of
  // bed, on the terrace a face of soil over the outwash as tall as the bluff
  const baseY = bedMin - 2.5;
  const at = (e: number, n: number): [number, number] => [n - cut.n0, e - cut.e0];
  const tiltZoom = q.get('tilt') === 'zoom';
  const t0w = at(num('te', VIEW.target[0]), num('tn', VIEW.target[1]));

  let place: Place | null = null;
  let T: PlaceTextures | null = null;
  let world: FarWorld | null = null;
  let U: GroundUniforms | null = null;
  /** the stepped-down far sage's paint (SATELLITE): its band in the pass's pixels a metre, set each frame by the build */
  let sat: { lo: N; hi: N; tone: N; shade: N } | null = null;
  let light: Light | null = null;
  let hour: Hour | null = null;
  let valleyOf: Valley | null = null;
  let clouds: Clouds | null = null;
  let cumulus: Cumulus | null = null;
  let meshH: ((e: number, n: number) => number) | null = null;
  /** the slab's mesh as drawn, for the plants' shade to lie on (sage/lattice-ground.ts) */
  let slabGeo: BufferGeometry | null = null;
  /** the bar's cobbles as stones (cobbles.ts), laid in ground(), kept about the eye by the build's frames */
  let cobbles: Cobbles | null = null;
  const stonesArg = q.get('stones3d');
  let placement: Placement | null = null;
  /** the drift wood's shade (drift-shade.ts), for the grass carpet's blades in it (site-3mi0) */
  let driftShadeMade: DriftShade | null = null;
  /** where the grass carpet stands, 0..1, on the CPU (the bake's meadow and grass, none on gravel, a trail's tread, wet) */
  let carpetDensity: ((e: number, n: number) => number) | null = null;
  // the sage's library, placement, cells and far blocks, made ready in workers beside the ground (sage/prepare.ts)
  let prep: PreparedSage | null = null;
  // the river's ripples' clock (river.ts), set each frame
  let riverTime: { value: number } | null = null;
  // (the engine reads the target before ground() has the heights: the bed's height there, measured, half a metre up)
  // (&tu= gives it with &te= &tn=, the ground there plus half a metre: the rig reads the target before ground())
  let targetY = q.has('tu') ? num('tu', VIEW.targetUp) : q.has('te') || q.has('tn') ? (bedMin + bedMax) / 2 : VIEW.targetUp;
  let islandTime = 0;
  const timings: Record<string, number> = {};
  const loadLog: [string, number][] = [];
  const mark = (what: string): void => {
    loadLog.push([what, Math.round(performance.now())]);
  };

  // The door (the manual, DESCENT): where he stood, facing the way his photograph faces, with its lens, in its light
  // (the island's instant is his minute). Laid in ground(), where the ground's height is known; the engine reads it
  // after build. `photo` is for the core's cut (the photograph registered to the last frame), as Abisko gives it;
  // with no `colour` there is no cover: the descent ends on the pose until the core's cut is merged.
  const PHOTO_FOV = (2 * Math.atan(BEND_POSE.width / (2000 / 1200) / 2 / BEND_POSE.focalPx)) / RAD;
  const descent: IslandDescent & { photo?: { id: string; size?: [number, number]; k?: number; centre?: [number, number] } } = {
    position: [t0w[0], -28, t0w[1]],
    target: [t0w[0], -28, t0w[1] - 10],
    fov: PHOTO_FOV,
    roll: BEND_POSE.roll,
    seconds: 3.5,
    photo: { id: BEND_POSE.photo as string, size: [BEND_POSE.width, BEND_POSE.height], k: BEND_POSE.focalPx, centre: BEND_POSE.principal },
  };
  // Jack at his camera (touches/photographer.ts), when he is on the island: the sage keeps clear of his feet, placed
  // from his spot (PLACES' feet) before the plants are prepared in workers, so nothing grows through his shins
  const jackSpot = photographerOn(q, 'wyoming') ? spotOf('wyoming', descent) : null;
  const jackClear0: [number, number, number][] = jackSpot ? [[jackSpot.z + cut.e0, jackSpot.x + cut.n0, 0.6]] : [];
  // (site-6ya6) and the drift wood's footprint: no tuft or shrub grows up through a log (bar.ts driftClear); ?logclear=0 as before
  const driftPieces = (bend as { bar?: { drift?: DriftPiece[] } }).bar?.drift;
  const wantsOldWood = q.get('drift') === 'old' || q.get('driftwood') === 'old';
  const logClear = driftPieces && q.get('drift') !== '0' && q.get('logclear') !== '0' ? driftClear(driftPieces, wantsOldWood) : [];
  const jackClear: [number, number, number][] | undefined = jackClear0.length || logClear.length ? [...jackClear0, ...logClear] : undefined;
  // The island's own flight (descent-path.ts): since round ten the short way from the eye, over what stands in the
  // way, and down onto the tripod (Jack, October 16: round seven's, out over the river and back along his line of
  // sight, was too harsh; ?wyenter=old flies it). ?descentpath=engine flies the engine's straight flight, which
  // went through the bluff's spruce from his start view.
  if (q.get('descentpath') !== 'engine') {
    let bendGround: BendGround | null = null;
    const groundForPath = (): BendGround | null => {
      if (bendGround) return bendGround;
      const pl = place, hm = meshH;
      if (!pl || !hm) return null;
      const wetM = pl.masks.wet, lr = LAT.rect_en, lw = LAT.width, lh = LAT.height;
      const cell = (lr.east - lr.west) / (lw - 1);
      return (bendGround = {
        e0: cut.e0,
        n0: cut.n0,
        heightAt: hm,
        wet: (e, n) => {
          const j = Math.round((e - lr.west) / cell), i = Math.round((n - lr.south) / cell);
          return j >= 0 && i >= 0 && j < lh && i < lw && wetM[j * lw + i] > 25;
        },
        trees: pl.trees,
        fields: bend.trees.fields.length,
        trail: (trailDoc as { points: number[][] }).points,
        rect: { west: rect.west, east: rect.east, south: rect.south, north: rect.north },
      });
    };
    descent.path = createDescentPath(groundForPath, () => ({ position: descent.position, target: descent.target }), descent.seconds ?? 3.5, q.get('wyenter') === 'old');
  }
  // THE ENTER'S SKY (N47, November 6): the flight ends in a cut to his photograph, whose sky is his edit's, not the
  // cumulus; over its last stretch (from progress ENTER_FADE, on the clock) his sky comes in over the cumulus (his-sky.ts),
  // whole on the last frame, so the cut changes no cloud. ?enterfade=0 the plain cut; ?enterfade=<p> from progress p.
  // The room's opening move sets its own amount (__wyoming.hisSky.set); the larger of the two is drawn.
  let enterAmt = 0, enterAt = 0, roomAmt = 0;
  const ENTER_FADE = q.get('enterfade') === '0' ? null : Math.min(0.95, Math.max(0, num('enterfade', 0.6)));
  const setHisAmount = (): void => {
    if (hisSky && !bendHis) hisSky.amount.value = Math.max(roomAmt, enterAmt);
  };
  if (descent.path && skyFade && !bendHis && ENTER_FADE !== null) {
    const inner = descent.path, p0 = ENTER_FADE;
    descent.path = (p, c, from) => {
      const t = Math.min(1, Math.max(0, (p - p0) / (1 - p0)));
      enterAmt = t * t * (3 - 2 * t);
      enterAt = performance.now();
      setHisAmount();
      return inner(p, c, from);
    };
  }

  const def: IslandDef = {
    id: 'wyoming',
    extent: { size: [cut.width, cut.depth], min: bedMin - 0.5, max: bedMax + 4, lat: bend.pose.lat, lon: bend.pose.lon, upBearingDeg: 270 },
    datum: 0,
    sun: { utc: q.get('sun') ?? WORLD_UTC, color: 0xfffaf0 },
    ...(dome ? { sky: { stops: valleyStops() }, light: { fill: { intensity: 1.25 } }, air: { visibility: 1e7 } } : {}),
    camera: {
      fov: VIEW.fov,
      azimuth: num('az', VIEW.azimuth),
      elevation: num('el', VIEW.elevation),
      distance: num('dist', VIEW.distance),
      // THE FLOOR (Jack's, round three): nothing else holds the camera (&tilt=zoom: see VIEW)
      minElevation: tiltZoom ? 12 : VIEW.minElevation,
      maxElevation: VIEW.maxElevation,
      minDistance: VIEW.minDistance,
      maxDistance: VIEW.maxDistance,
      close: tiltZoom ? { distance: 70, minElevation: 3 } : { distance: 90, minElevation: 1.5 },
      clearance: 1.6,
      driftPeriod: frozen === null ? 300 : 0,
      near: 0.3,
      far: 60000,
      target: [t0w[0], targetY, t0w[1]],
    },
    slab: {
      baseDepth: -baseY,
      headroom: 34,
      cutMaterial: () => {
        if (!world || !T || !light) throw new Error('wyoming bend: cut faces before ground');
        return cutMaterial(world.textures.noise, T, light, cut.e0, cut.n0, LAT);
      },
    },
    descent,
    // THE WATER on the engine (the core's river, d644391; types.ts WATER, the river), behind ?water=engine for now:
    // the measured discharge (USGS, 16:08 MDT) in through the north edge's three threads, out through the west edge by
    // a rating that holds the lidar's stage there, over the modelled bed, from the lidar's own water surface, Manning's
    // n 0.033. Not the default (lead islands-wyoming-4, October 9): it costs 3.6 ms a frame over the bend against an
    // 8 ms budget the island already exceeds; the stage stands up to 30 cm high below the inflow and 20 to 25 cm low
    // round the bend until the modelled bed is calibrated on it; its look is the engine's sea (river.ts is ours).
    // The default is river.ts's surface on the stand-in's still level, its ripples carried by the flow.
    ...(q.get('water') === 'engine'
      ? {
          water: {
            level: bend.water.inflow.level_up_m,
            domain: bend.water.domain.world as [number, number, number, number],
            grid: [541, 529] as [number, number],
            open: null,
            surface0: { url: `${base}surface0.json`, rect: bend.water.domain.world as [number, number, number, number] },
            inflow: {
              edge: '+x' as const,
              discharge: bend.water.record.discharge_m3s,
              threads: bend.water.inflow.threads_en.map(([a, b]: number[]) => [a - cut.e0, b - cut.e0] as [number, number]),
            },
            outflow: { edge: '-z' as const, span: bend.water.outflow.span_world as [number, number] },
            manning: bend.water.manning.n,
            look: { foaming: { impact: num('impact', 0.3), swash: num('swash', 0.2) } },
          },
        }
      : {}),

    ground: async (ctx: IslandContext) => {
      if (touchOn(q, 'riders')) prefetchRiders();
      if (touchOn(q, 'elk')) prefetchElk();
      if (touchOn(q, 'eagle')) prefetchEagle();
      mark('ground start');
      // THE PLANTS' LIBRARIES grow in workers from now, beside the ground (builder L; the same plants to the bit)
      {
        const sd0 = ctx.sunDirection;
        if (q.get('sage') !== '0') warmSage(811);
        if (q.get('trees') !== '0') warmTrees({ sun: [sd0.z, sd0.x, sd0.y], set: 'grove' });
      }
      let t0 = performance.now();
      const lap = (k: string): void => {
        const t1 = performance.now();
        timings[k] = Math.round(t1 - t0);
        t0 = t1;
      };
      const barArg = q.get('bar') ?? 'cobble';
      const sheetsP = loadSheets(deps.sheetsBase);
      // his sky's two files fetched beside the sheets (the default only needs it at a hand-over; ?skyfade=0 none)
      if (rays && useCumulus && (skyFade || bendHis)) {
        hisP = loadHisSky(base, { highCover: q.get('hisup') === '0' ? 0 : q.has('hisupcover') ? num('hisupcover', 0.62) : undefined, wind: [bend.wind.at_1608.toward_enu[0], bend.wind.at_1608.toward_enu[1]] }).catch((e) => {
          console.warn('wyoming his sky: not loaded, the hand-overs are plain', e);
          return null;
        });
      }
      const sdT = ctx.sunDirection;
      const terrainP = sheetsP.then((s) => deriveTerrain(s, [sdT.z, sdT.x, sdT.y], q.get('wymount') !== 'old' && q.get('terrain') !== 'main'));
      terrainP.catch(() => undefined); // (awaited below)
      const shoreCells = new Uint8Array(LAT.width * LAT.height);
      const [sheets, pl, flow, barHand] = await Promise.all([sheetsP, loadBendPlace(base, q.get('shore') !== '0'), loadFlow(`${base}flow.png`), barArg === 'cobble' ? loadBarSheet(`${base}bar.png`, LAT) : Promise.resolve(null)]);
      ctx.onDispose(() => flow.tex.dispose());
      if (barHand) {
        ctx.onDispose(() => barHand.dispose());
        // the shore's height over the water where the bar's sheet has none (bar.ts shoreHand); ?shore=0 as before
        {
          const d = barHand.image.data as Uint8Array;
          for (let k = 0; k < d.length; k++) {
            const h = pl.shore[k];
            if (d[k] === 255 && h >= 0 && h < 2.54) { d[k] = Math.round(h * 100); shoreCells[k] = 1; }
          }
          barHand.needsUpdate = true;
        }
      }
      place = pl;
      lap('fetch and decode ms');
      mark('sheets and place loaded');
      // THE PLANTS' PLACEMENT, CELLS AND FAR BLOCKS in workers from the masks, beside the slopes and the world (builder L)
      if (q.get('sage') !== '0') {
        const geo0 = LAT.geo as [number, number, number, number, number, number];
        const R0 = (data: ArrayLike<number>, scale = 255): Raster => ({ data, width: LAT.width, height: LAT.height, scale, geo: geo0 });
        const sd0 = ctx.sunDirection;
        prep = prepareSage({
          seed: 811,
          fields: { density: R0(pl.masks.sage), trail: R0(pl.masks.tracks), grass: R0(pl.masks.grass), rabbit: R0(pl.rabbit, 1), wet: R0(pl.masks.wet) },
          place: { bounds: [rect.west + 0.6, rect.south + 0.6, rect.east - 0.6, rect.north - 0.6], stand: num('stand', SAGE_STAND), crown: num('crown', SAGE_CROWN), clear: jackClear },
          bed: pl.bed, lattice: rect, fallback: bedMin,
          sun: [sd0.z, sd0.x, sd0.y],
        });
      }
      void sheets;
      const { terrain, derived } = await terrainP;
      const sd = ctx.sunDirection;
      lap('slopes, shadow, openness ms');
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
      targetY = meshH(num('te', VIEW.target[0]), num('tn', VIEW.target[1])) + 0.5;
      if (def.camera) def.camera.target = [t0w[0], targetY, t0w[1]];
      // the descent's end: his pose (the eye at its solved height, his heading, pitch, roll and lens)
      const v = poseVantage(BEND_POSE, cut, meshH, 2000, 1200);
      descent.position = v.position;
      descent.target = v.target;
      // ---- the slab's own light: the ground's uniforms, the hour's air and deck
      if (rays && useCumulus) {
        const sunReal: [number, number, number] = [sd.z, sd.x, sd.y];
        const clear = makeBendSky(sunReal);
        const shaftDeck: DeckClouds | null = shaftsOn ? makeClouds({ ...CLOUDS }) : null;
        if (shaftDeck) ctx.onDispose(() => shaftDeck.dispose());
        const tw = bend.wind.at_1608.toward_enu;
        const t0c = performance.now();
        cumulus = makeCumulus(
          { sun: sunReal, e0: cut.e0, n0: cut.n0, clear, rays: shaftDeck },
          { ...CUMULUS, ...cuTune(q), centre, wind: [WIND.speed * tw[0], WIND.speed * tw[1]], scale: num('cloudScale', CUMULUS.scale), steps: num('cloudSteps', ctx.detailMax ? MAX_CLOUD_STEPS : CUMULUS.steps) },
        );
        timings['cumulus ms'] = Math.round(performance.now() - t0c);
        if (bendHis) {
          // ?bendsky=his: high streaky cloud throws no shadow that shows, so the cumulus' shadows on the slab and the
          // range are taken off (the sun's whole share everywhere), and so are its clouds in what reads the sky's
          // cheap twin (the far floor's dissolve); the river mirrors his sky (below)
          const c = cumulus, h0 = c.hour;
          c.hour = (U0, air0) => {
            const h = h0(U0, air0), d = h.deck;
            return { ...h, deck: (P: N): N => vec4(d(P).xyz, 1), layer: (): N => vec4(0, 0, 0, 0) };
          };
          hisSky = hisP ? await hisP : null;
        }
        if (ctx.detailMax && !q.has('cloudSteps')) ctx.lifted(`wyoming cumulus: marched in ${MAX_CLOUD_STEPS} steps (was ${CUMULUS.steps})`);
        clouds = cumulus;
      } else if (rays) clouds = makeClouds({ ...CLOUDS });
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
      const core = ctx.sky && ctx.sky.shown ? ctx.sky : null;
      // (with the cumulus, the dome over the horizon is the bend's own clear sky, as the sky mesh draws it)
      const cum = cumulus;
      const domeOf = cum ? (d: N): N => cum.clear(vec3(d.z, d.x, d.y)) : core ? (d: N): N => core.at(d) : null;
      const valley = (valleyOf = makeValley(core ? domeOf : null, deckArg === '0' ? null : hour, (d: N): N => air.sky(d), undefined, undefined, q.get('below') === 'valley' ? 'valley' : 'air'));
      await yieldMain();
      const w = (world = mountWorld(ctx, { terrain, derived, rect, e0: cut.e0, n0: cut.n0, air: farAir(q, AIR_BEND), clouds, instant: WORLD_UTC, behind: core ? valley.behind : null, tetons: q.get('world') !== 'all', ...(ctx.detailMax ? { budget: MAX_WORLD_TRIS } : {}) }));
      if (ctx.detailMax) ctx.lifted(`wyoming world past the slab: within ${MAX_WORLD_TRIS / 1e6}M triangles (was 2M)`);
      lap('world ms');
      await yieldMain();
      const tex = (T = placeTextures(pl, LAT));
      // the meadow in the second sheet's free channel (b), for the ground's colour below
      {
        const d = tex.b.image.data as Uint8Array;
        // (and the shore's cells, bar.ts shoreHand, as 0 in its alpha: the bar's stones draw them with two taps)
        for (let k = 0; k < pl.meadow.length; k++) { d[k * 4 + 2] = pl.meadow[k]; if (shoreCells[k]) d[k * 4 + 3] = 0; }
        tex.b.needsUpdate = true;
      }
      ctx.onDispose(() => {
        for (const t of tex.all) t.dispose();
      });
      const geo = LAT.geo as [number, number, number, number, number, number];
      const R = (data: ArrayLike<number>, scale = 255): Raster => ({ data, width: LAT.width, height: LAT.height, scale, geo });
      {
        const sMeadow = sampler(R(pl.meadow)), sGrass = sampler(R(pl.masks.grass)), sGravel = sampler(R(pl.masks.gravel)), sTrack = sampler(R(pl.masks.tracks)), sWet = sampler(R(pl.masks.wet));
        carpetDensity = (e, n) => Math.min(1, Math.max(sMeadow(e, n), sGrass(e, n) * 0.75) / 0.4) * (sGravel(e, n) > 0.55 ? 0 : 1) * (sTrack(e, n) > 0.7 ? 0 : 1) * (sWet(e, n) > 0.65 ? 0 : 1);
      }
      if (q.get('sage') !== '0') {
        const t0p = performance.now();
        const bounds: [number, number, number, number] = [rect.west + 0.6, rect.south + 0.6, rect.east - 0.6, rect.north - 0.6];
        placement = prep ? await prep.placement : placeFromField({ density: R(pl.masks.sage), trail: R(pl.masks.tracks), grass: R(pl.masks.grass), rabbit: R(pl.rabbit, 1), wet: R(pl.masks.wet) }, { bounds, stand: num('stand', SAGE_STAND), crown: num('crown', SAGE_CROWN), clear: jackClear });
        timings['sage placed ms'] = Math.round(performance.now() - t0p);
        timings['sage plants'] = placement.count;
      }
      const nearOn = q.get('near') !== '0';
      const gmap = nearOn ? groundMap({ trail: R(pl.masks.tracks), grass: R(pl.masks.grass) }, placement, [rect.west, rect.south, rect.east, rect.north]) : null;
      if (gmap) ctx.onDispose(() => gmap.tex.dispose());
      lap('placement and map ms');
      await yieldMain();
      const group = new Group();
      group.name = 'wyoming bend';
      // (E16) the open ground lit from the bed's slope over 4 m (creek.ts THE WIDE SLOPE); ?groundslope=1m as before;
      // the pixel's footprint from the sight line, not the facets (creek.ts THE FOOTPRINT); ?groundfoot=screen as before
      const gm = groundMaterial(w.textures.noise, tex, light, cut.e0, cut.n0, { near: nearOn, map: gmap, lat: LAT, wide: q.get('groundslope') === '1m' ? 0 : num('groundwide', 4), foot: q.get('groundfoot') === 'screen' ? 'screen' : 'sight' });
      gm.name = 'wyoming bend ground';
      // the floodplain's meadow green, as his frame has it behind the bar (MEADOW; the bake's meadow mask)
      if (q.get('meadow') !== '0') {
        const pEN = vec3(positionLocal.z.add(cut.e0), positionLocal.x.add(cut.n0), positionLocal.y).toVarying('wyBendP').xy;
        const share = texture(tex.b, latUv(pEN, LAT)).b;
        gm.colorNode = (gm.colorNode as N).mul(mix(vec3(1, 1, 1), vec3(MEADOW[0], MEADOW[1], MEADOW[2]), share));
        // THE SWARD'S GRAIN (E17: "Grass doesn't really look like grass"; the meadow under the cottonwoods was flat
        // green paint past the near earth's few metres). Its tussocks, darker hollows and paler tops at a third of a
        // metre to a few metres, from the noise tile at three turned scales, by the meadow's share: the tile's own mips
        // average it to nothing where it is under a pixel, so the far meadow keeps its colour and nothing sparkles.
        // ?swardgrain=0 the plain green as before
        if (q.get('swardgrain') !== '0') {
          const nz = w.textures.noise;
          const base = gm.colorNode as N;
          // (GROUND_AB.grain: the lab's live off, for the frame-time split; a branch on a uniform)
          gm.colorNode = Fn(() => {
            const c = vec3(base).toVar('wyGrainC');
            If(GROUND_AB.grain.greaterThan(0.5), () => {
              const a1 = texture(nz, pEN.div(2.3).add(vec2(0.41, 0.13)));
              const a2 = texture(nz, vec2(pEN.x.mul(0.83).add(pEN.y.mul(0.56)), pEN.y.mul(0.83).sub(pEN.x.mul(0.56))).div(0.9).add(vec2(0.07, 0.59)));
              const a3 = texture(nz, vec2(pEN.x.mul(0.6).sub(pEN.y.mul(0.8)), pEN.y.mul(0.6).add(pEN.x.mul(0.8))).div(7.3).add(vec2(0.77, 0.37)));
              const g = a1.r.sub(0.5).mul(0.55).add(a2.g.sub(0.5).mul(0.5)).add(a3.b.sub(0.5).mul(0.45));
              const amt = smoothstep(0.05, 0.5, share).mul(num('swardgrain', 0.7));
              c.assign(c.mul(float(1).add(g.mul(amt))).mul(mix(vec3(1, 1, 1), vec3(1.06, 1.03, 0.86), clamp(g.mul(2.5), 0, 1).mul(amt))));
            });
            return c;
          })();
        }
      }
      // the bar: river cobble grown stone by stone from its lie and its height over the water (bar.ts, round three,
      // builder W2); &bar=mottle builder W's mottled paint (river.ts barOver), &bar=paint the ground's own
      // (the stones' relief's sizes on screen, cobbles.ts)
      const fadeAsked = (q.get('stonesPx') ?? '').split(',').map(Number);
      const fadePx: [number, number] = fadeAsked.length === 2 && fadeAsked.every(Number.isFinite) ? (fadeAsked as [number, number]) : ctx.detailMax ? MAX_FADE_PX : FADE_PX;
      const pebFade = num('stonesPeb', PEB_FADE);
      // the drift wood his frame shows on the bar (bend.json bar.drift, MODELLED); &drift=0 takes it off, &driftavg= (0 to 1) how far a thin log is shaded as its average (bar.ts DRIFT_AVG)
      const driftMesh = q.get('drift') !== '0' && (bend as { bar?: { drift?: DriftPiece[] } }).bar?.drift ? driftWood((bend as unknown as { bar: { drift: DriftPiece[] } }).bar.drift, light, (e, n) => H1(e, n), cut.e0, cut.n0, w.textures.noise, q.has('driftavg') ? Number(q.get('driftavg')) : undefined) : null;
      // (site-mjek) its shadow and the shade at its foot, on the bar's paint and its stones (drift-shade.ts);
      // &driftshade=0 as before (none)
      let driftShadeOn: DriftShade | null = null;
      if (driftMesh && barHand && q.get('driftshade') !== '0') {
        const lines = driftMesh.userData.allLines as number[][][];
        const ds = (driftShadeOn = lines.length ? driftShade(lines, [sd.z, sd.x, sd.y], (e, n) => H1(e, n)) : null);
        driftShadeMade = ds;
        if (ds) {
          ctx.onDispose(() => ds.tex.dispose());
          timings['drift shade ms'] = ds.ms;
          (window as unknown as { __wyDriftShade?: unknown }).__wyDriftShade = { tiles: ds.tiles, side: ds.side, cols: ds.cols, ms: ds.ms, stats: ds.stats };
        }
      }
      if (barHand) gm.colorNode = barCobbles(gm.colorNode as N, { L: light, T: tex, lat: LAT, noise: w.textures.noise, hand: barHand, e0: cut.e0, n0: cut.n0, centre, flatOnly: q.get('barFar') === '1', mark: stonesArg === 'check', drift: driftShadeOn });
      else if (barArg === 'mottle') gm.colorNode = barOver(gm.colorNode as N, { L: light, T: tex, lat: LAT, noise: w.textures.noise, e0: cut.e0, n0: cut.n0 });
      // ---- SATELLITE: the far sage stepped down (the build's STEPPED DOWN). Where a governor step has handed shrubs over
      // from their cards (a shrub's size in the pass's pixels a metre between the full scale's cut, lo, and the step's,
      // hi), the ground paints the placement's own crowns from its map (gmap B: each crown a disc, half a metre a texel,
      // mipmapped, so a smaller pass reads their share over its pixel as a photograph from above does), in the far
      // cards' tone, each with its shade beside it away from the sun (as earth.ts lays the near crowns' shade). Outside
      // that band (always at full scale, where lo is hi) the ground is as it was.
      if (gmap) {
        const satAsked = q.get('sat')?.split(',').map(Number);
        const satOk = !!satAsked && satAsked.length === 4 && satAsked.every(Number.isFinite);
        const s = (sat = { lo: uniform(1), hi: uniform(1), tone: uniform(new Vector3(...(satOk ? satAsked!.slice(0, 3) as [number, number, number] : SAT_TONE))), shade: uniform(satOk ? satAsked![3] : SAT_SHADE) });
        const P = vec3(positionLocal.z.add(cut.e0), positionLocal.x.add(cut.n0), positionLocal.y);
        const g = gmap.geo;
        const crownAt = (o: N): N => texture(gmap.tex, vec2(P.x.add(o.x).sub(g[0]).mul(g[2]), P.y.add(o.y).sub(g[1]).mul(g[3]))).b;
        const toEye = Us.camReal.sub(P), far = max(length(toEye), 1);
        const ppm = Us.pxPerRad.div(far);
        // the cards' own cuts at this foot (sage/materials.ts grazeCut): the full scale's rises as the sight line grazes,
        // the step's is a floor under it, so where it grazes nothing is handed over and this is nothing
        const lo = s.lo.mul(mix(float(GRAZE_BEND), float(1), smoothstep(GRAZE0, GRAZE1, toEye.z.div(far))));
        const band = clamp(smoothstep(lo.mul(0.8), lo.mul(1.25), ppm).sub(smoothstep(max(lo, s.hi).mul(0.8), max(lo, s.hi).mul(1.25), ppm)), 0, 1);
        const crowns = crownAt(vec2(0, 0));
        const shaded = crownAt(Us.sun.xy.div(max(Us.sun.z, 0.2)).mul(0.6));
        const base = gm.colorNode as N;
        const painted = mix(base.mul(float(1).sub(shaded.mul(s.shade))), s.tone, crowns);
        gm.colorNode = mix(base, painted, band);
        (window as unknown as { __wySat?: unknown }).__wySat = s;
      }
      const slab = new Mesh(latticeMesh(rect, cut.e0, cut.n0, 1, (e, n) => H1(e, n)), gm);
      slabGeo = slab.geometry;
      slab.name = 'wyoming bend ground';
      const parts: Mesh[] = [slab];
      // the bar's cobbles and large cobbles stood up as stones over their paint, about the eye (cobbles.ts; Jack, October 29: the stones looked flat); &stones3d=0 the paint alone
      if (barHand && stonesArg !== '0') {
        const c = (cobbles = createCobbles({
          source: {
            lat: LAT,
            hand: barHand.image.data as Uint8Array,
            a: tex.a.image.data as Uint8Array,
            noise: w.textures.noise.image.data as Uint8Array,
            centre,
            slab: { heights: Float32Array.from({ length: slabGeo.getAttribute('position').count }, (_, k) => slabGeo!.getAttribute('position').getY(k)), rect },
            water: { surface: pl.surface, channel: pl.channel },
            e0: cut.e0,
            n0: cut.n0,
          },
          L: light,
          U: Us,
          noise: w.textures.noise,
          max: ctx.detailMax,
          check: stonesArg === 'check',
          fadePx,
          pebFade,
          sets: q.get('stoneSets') === 'cobbles' ? 'cobbles' : 'all',
          shade: q.get('stoneShade') !== '0',
          watch: q.get('stonesWatch') === '1',
          // (the sage's shade on the stones, as placed, for this sun)
          plants: q.get('stonePlants') === '0' ? null : { sun: [ctx.sunDirection.z, ctx.sunDirection.x, ctx.sunDirection.y], shrubs: placement },
          drift: driftShadeOn,
          // (E23) the frame's tile scans kept to the bar and, under the room's narrow lens, to the ground in view (cobbles.ts span)
          scan: q.get('stonescan') === 'old' ? 'old' : null,
        }));
        ctx.onDispose(() => c.dispose());
        parts.push(...c.meshes);
        if (ctx.detailMax) ctx.lifted('wyoming bar stones: stood up twice as far out, each level of detail at half the size on screen');
      }
      if (driftMesh) parts.push(driftMesh);
      if (q.get('still') !== '0' && q.get('water') !== 'engine') {
        const skyFn = core ? valley.behind : hour ? hour.dome : (d: N): N => air.sky(d);
        // the river (river.ts): the stand-in's surface, its ripples carried by the flow, its edge the bed's own
        // contour; &ripples=0 the round-three-first mirror (waterMeshBend, the creek's material) to compare
        if (q.get('ripples') === '0') {
          const wg = waterMeshBend(pl, rect, cut.e0, cut.n0);
          if (wg) {
            const water = new Mesh(wg, waterMaterial(light, skyFn, cut.e0, cut.n0, false));
            water.name = 'wyoming bend water (still stand-in)';
            (water.material as MeshBasicNodeMaterial).name = 'wyoming bend water (still stand-in)';
            parts.push(water);
          }
        } else {
          const wg = riverMesh(pl, rect, cut.e0, cut.n0, meshH);
          if (wg) {
            const cum = cumulus;
            const his = bendHis ? hisSky : null;
            const clear = his ? (d: N): N => his.at(d).rgb : cum ? (d: N): N => cum.clear(d) : skyFn;
            const layer = cum && hour && !his ? hour.layer : null;
            const fr = bend.sheets.flow;
            const surf = bend.water.domain.en;
            const rm = riverMaterial({ L: light, clear, layer, noise: w.textures.noise, T: tex, lat: LAT, flow: { tex: flow.tex, width: fr.width, height: fr.height, west: surf.west, south: surf.south, cell: bend.water.grid.cell_m }, e0: cut.e0, n0: cut.n0 });
            riverTime = rm.time;
            const water = new Mesh(wg, rm.material);
            water.name = 'wyoming bend water (still stand-in, moving ripples)';
            parts.push(water);
          }
        }
        const fg = waterFaces(pl, rect, cut.e0, cut.n0, meshH);
        if (fg) {
          const faces = new Mesh(fg, waterMaterial(light, skyFn, cut.e0, cut.n0, true));
          faces.name = 'wyoming bend water face (still stand-in)';
          (faces.material as MeshBasicNodeMaterial).name = 'wyoming bend water face (still stand-in)';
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
      // the stones before the ground: the bar's paint under them (its costliest pixels) is then not drawn at all
      if (cobbles) for (const m of cobbles.meshes) m.renderOrder = ctx.order.ground - 0.5;
      lap('meshes ms');
      mark('ground ready');
      return group;
    },

    borderHeight: (x: number, z: number) => (meshH ? meshH(z + cut.e0, x + cut.n0) : bedMin),

    build: async (ctx: IslandContext) => {
      mark('build start');
      addVisit(ctx); // "Where I stood": the label over him, the visit to his eye (touches/visit.ts)
      const pl = place;
      const Us = U;
      const H = meshH;
      if (!pl || !Us || !H || !light) throw new Error('wyoming bend: build before ground');
      const camera = ctx.camera;
      const stones = cobbles;
      if (stones) {
        // made with the reveal's pipelines though no stone is near the first view (no compile on the first one seen);
        // gone at the floor (the paint stays), back as the floor is left
        ctx.onDispose(ctx.forCompile(() => {
          const was = stones.meshes.map((m) => m.visible);
          for (const m of stones.meshes) m.visible = true;
          return () => stones.meshes.forEach((m, k) => { m.visible = was[k]; });
        }));
        ctx.onDispose(ctx.governor.onFloor((on) => (on ? stones.hide() : stones.refresh())));
        if (ctx.governor.floor) stones.hide();
      }
      const sd = ctx.sunDirection;
      const toSun: [number, number, number] = [sd.z, sd.x, sd.y];

      const core = ctx.sky && ctx.sky.shown ? ctx.sky : null;
      const valley = valleyOf as Valley;
      if (!hisSky && hisP) hisSky = await hisP;
      if (hisSky) {
        const h = hisSky;
        ctx.onDispose(() => h.dispose());
        if (bendHis) h.amount.value = 1;
      }
      // ---- the hour's sky behind the world (the creek's: the deck and its shafts over the core's dome, the valley's
      // air under the horizon)
      const sky = new Mesh(new SphereGeometry(1, 64, 48), new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false }));
      const dir = normalize(positionLocal);
      const dReal = vec3(dir.z, dir.x, dir.y);
      const skyMat = sky.material as MeshBasicNodeMaterial;
      if (core && cumulus && hour && hour.screen && deckArg !== '0') {
        // the bend: over the horizon the clear sky measured on his frame with the cumulus' own pass over it (opaque:
        // the core's dome is not seen), under it the valley's air
        const up = smoothstep(-0.00017, 0.00017, dReal.z);
        const l = hour.screen;
        let above = cumulus.clear(dReal).mul(float(1).sub(l.a)).add(l.rgb);
        if (shaftsOn) {
          const m = float(1).div(max(dReal.z, 0.012));
          above = above.add(hour.shafts(dReal, min(m.mul(float(CLOUDS.deck).sub(Us.camReal.z)), 60000)));
        }
        // his sky over it by its amount (his-sky.ts: the hand-overs; 1 with ?bendsky=his)
        const his = hisSky;
        if (his) {
          const h = his.at(dReal);
          above = mix(above, h.rgb, h.a.mul(his.amount));
        }
        skyMat.colorNode = mix(valley.lower(dReal), above, up);
        skyMat.opacityNode = float(1);
        skyMat.transparent = true;
        skyMat.blending = CustomBlending;
        skyMat.blendSrc = OneFactor;
        skyMat.blendDst = OneMinusSrcAlphaFactor;
        skyMat.blendSrcAlpha = OneFactor;
        skyMat.blendDstAlpha = OneMinusSrcAlphaFactor;
        skyMat.fog = false;
        skyMat.toneMapped = false;
      } else if (core) {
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
      sky.name = core ? 'wyoming bend sky layer (deck and valley over the dome)' : 'wyoming bend sky';
      sky.frustumCulled = false;
      sky.renderOrder = -1;
      ctx.world.add(sky);
      const wantSky = core ? true : deckArg !== '0';
      const skyR = core ? 0.97 : 0.5;
      sky.visible = wantSky;

      // ---- posed cameras: his (?view=bend or cover), or straight down
      let vantage: Vantage | null = null;
      const css = (): [number, number] => [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
      const stand = (): void => {
        const [cw, ch] = css();
        if (view === 'down') vantage = downVantage(num('e', centre[0]), num('n', centre[1]), num('ppm', 8), cut, H, ch, Math.max(300, (ch / num('ppm', 8) / 2) * 12));
        else if (view === 'bend' || view === 'cover') vantage = poseVantage(BEND_POSE, cut, H, cw, ch, true);
        if (!vantage) return;
        ctx.rig.setFree(vantage.position, vantage.target, vantage.fov, view === 'down' ? 0 : BEND_POSE.roll);
      };
      if (view !== 'orbit') stand();
      const onResize = (): void => {
        if (vantage && ctx.rig.isFree) stand();
      };
      window.addEventListener('resize', onResize);
      ctx.onDispose(() => window.removeEventListener('resize', onResize));

      // ---- the sage, placed from the masks (the creek's cuts: its far level as cards down to 1.5 device px a metre,
      // the grass tufts from 60)
      const sagePx = num('sagePx', VIEW.sagePx);
      const grassReach = q.get('grassReach') !== '0';
      let sage: Sage | null = null;
      let drive: ReturnType<typeof driveSage> | null = null;
      // (the sage's lift: the detail rung's (THE DETAIL RUNGS) times the screen's (THE SCREEN'S LIFT), set together)
      const liftAsked = q.get('sagelift');
      const screenLiftAt = (): number => {
        if (liftAsked === '0') return 1;
        if (liftAsked !== null && Number(liftAsked) > 0) return Number(liftAsked);
        return SCREEN_LIFT_AT / Math.min(SCREEN_LIFT_AT, Math.max(1, window.devicePixelRatio || 1));
      };
      let rungSage = 1;
      let screenLift = 1;
      const liftSage = (renew = false): void => drive?.lift(Math.round(rungSage * screenLift * 1000) / 1000, renew);
      // MAX DETAIL (detail.ts): the sage and the trees chosen as if the picture were MAX_PLANTS times as tall (every cut,
      // hand-over and kept-blade count moves out that far), within budgets no view reaches, the sage chosen on every frame
      const maxed = ctx.detailMax;
      const tris = q.has('sageTris') || !maxed ? num('sageTris', posed ? 1_150_000 : VIEW.sageTris) : MAX_PLANT_TRIS;
      if (maxed) ctx.lifted(`wyoming sage: chosen as if the picture were ${MAX_PLANTS}x as tall, every frame, within ${MAX_PLANT_TRIS / 1e6}M triangles (was 1.25x, on rest or 400 ms, within ${VIEW.sageTris / 1e3}k)`);
      // (the sage's and trees' shade laid on the slab as drawn, not a board in the air where the bank falls away: the
      // kit's ground-shade.ts, round seven; ?groundshade=plane the old)
      const shadeGround = slabGeo ? latticeGround(slabGeo, rect) : undefined;
      if (shadeGround) ctx.onDispose(() => shadeGround.dispose());
      if (placement) {
        const bounds: [number, number, number, number] = [rect.west + 0.6, rect.south + 0.6, rect.east - 0.6, rect.north - 0.6];
        // the tufts on the floodplain take its meadow green as the ground does (MEADOW_TUFT, the bake's meadow mask), so
        // where they thin out the meadow beyond is their colour (Jack, October 29: grass drew only in a ring close around the viewer); ?grassTint=0 the straw tufts as before
        const Tm = T;
        const meadowTint = Tm && q.get('meadow') !== '0' && q.get('grassTint') !== '0' ? { share: (en: N): N => texture(Tm.b, latUv(en, LAT)).level(0).b, colour: MEADOW_TUFT } : undefined;
        sage = createSage({ heightAt: H, placement, look: 'a', wind: WIND, sun: toSun, bounds, minPx: sagePx, grassPx: q.has('grassPx') ? num('grassPx', VIEW.grassPx) : q.has('sagePx') ? undefined : VIEW.grassPx, triangles: tris, groundShade: true, ground: shadeGround, prepared: prep ?? undefined, grassTint: meadowTint, grassWhole: q.has('grassWhole') ? num('grassWhole', 0.4) : undefined, grassReach, drift: q.get('drifttufts') === '0' ? null : driftShadeMade });
        ctx.hold(sage.ready);
        sage.uniforms.grazeK.value = num('graze', GRAZE_BEND);
        sage.object.rotation.y = -Math.PI / 2;
        sage.object.position.set(-cut.n0, 0, -cut.e0);
        sage.object.updateMatrixWorld(true);
        sage.object.name = 'wyoming bend sage';
        ctx.world.add(sage.object);
        drive = driveSage(sage, camera, null, maxed ? { detail: MAX_PLANTS } : undefined);
        const s = sage;
        ctx.onDispose(() => {
          ctx.world.remove(s.object);
          s.dispose();
        });
      }
      // THE GRASS CARPET (E16/E17, grass-carpet.ts): a sward of blades about the eye wherever the meadow or the grass
      // is, under the plants' shade; ?carpet=0 none, as before
      let carpet: Carpet | null = null;
      if (T && carpetDensity && q.get('carpet') !== '0' && q.get('sage') !== '0') {
        const toward = ((WIND.fromDeg + 180) * Math.PI) / 180;
        carpet = createCarpet({
          T, lat: LAT, L: light, noise: world!.textures.noise, e0: cut.e0, n0: cut.n0, heightAt: H, drift: driftShadeMade,
          density: carpetDensity,
          meadow: q.get('meadow') === '0' ? [1, 1, 1] : MEADOW, straw: TONE.straw, strawGreen: TONE.strawGreen,
          wind: { east: Math.sin(toward), north: Math.cos(toward), speed: WIND.speed },
          reach: q.has('carpetreach') ? num('carpetreach', 100) : undefined,
          k: q.has('carpetk') ? num('carpetk', 1) : undefined,
          debug: q.get('carpetdbg') === '1',
        });
        ctx.world.add(carpet.object);
        const c = carpet;
        ctx.onDispose(() => { ctx.world.remove(c.object); c.dispose(); });
      }
      Us.sageOn.value = sage ? 1 : 0;
      Us.sageCut.value = sagePx;
      // ---- STEPPED DOWN (October 29, Jack's evening review, under load: it looked pixelated, like a camouflage print, and oddly sharp, where a satellite image is what he would expect). A governor step draws the scene pass smaller
      // (renderer.ts sceneSize), but the sage is chosen on the canvas's pixels: its far cards, a few canvas pixels each,
      // became one or two of the pass's, each a hard speck with its near-black shade beside it, and the upscale kept
      // them hard. Now, as the pass shrinks, a shrub stays a card only where it is sagePx (1.5, as before) of the pass's
      // own pixels a metre at full scale, STEP_CUT_HALF (3) from half scale down; smaller, it is the ground's paint of
      // the same placement's crowns (earth.ts groundMap: half a metre a texel, mipmapped), which a smaller pass filters
      // as a photograph from above does. The paint's cut is the cards' (earth.ts reads it in the pass's pixels). The far
      // field's cost goes with the cards: at his zoomed-out view the sage was 6.4 of the frame's 13.1 ms.
      const farCutAsked = q.get('farcut');
      const stepCut = farCutAsked === 'off' ? null : { full: sagePx, half: farCutAsked !== null && Number(farCutAsked) > 0 ? Number(farCutAsked) : STEP_CUT_HALF };
      const canvasPx = new Vector2();
      const stepCuts = (scenePxH: number): void => {
        if (!sage || maxed) return;
        const k = Math.min(1, scenePxH / Math.max(1, ctx.renderer.getDrawingBufferSize(canvasPx).y));
        // (the grass's blades no narrower than a pixel of the pass, not of the canvas: sage/materials.ts FAR GRASS)
        const grassMin = Math.round((GRASS_MIN_PX / Math.max(k, 0.25)) * 100) / 100;
        if (grassReach && sage.uniforms.grassMinPx.value !== grassMin) sage.uniforms.grassMinPx.value = grassMin;
        // THE SCREEN'S LIFT, whole down to SCREEN_LIFT_WHOLE of full scale, eased out by SCREEN_LIFT_GONE of it
        const g = Math.min(1, Math.max(0, (k - SCREEN_LIFT_GONE) / (SCREEN_LIFT_WHOLE - SCREEN_LIFT_GONE)));
        const lift = 1 + (screenLiftAt() - 1) * g * g * (3 - 2 * g);
        if (Math.abs(lift - screenLift) > 0.004) {
          screenLift = lift;
          liftSage();
        }
        if (!stepCut) return;
        const e = Math.min(1, Math.max(0, (1 - k) / 0.5)), ease = e * e * (3 - 2 * e);
        const inPass = stepCut.full + (stepCut.half - stepCut.full) * ease;
        const cardCut = Math.max(sagePx, inPass / k);
        if (sage.cuts.minPx !== cardCut) sage.cuts.minPx = cardCut;
        // (where the sight line grazes the cards stand as at full scale: only the creek's cut rises there)
        sage.uniforms.farBase.value = sagePx;
        // (the ground's own paint stands back where the cards were at full scale: the band between is SATELLITE's)
        Us.sageCut.value = sagePx * k;
        if (sat) {
          sat.lo.value = sagePx * k;
          sat.hi.value = cardCut * k;
        }
      };
      Us.stand.value = 1;
      Us.nearOn.value = q.get('near') === '0' ? 0 : 1;

      // ---- the trees: every crown of trees.bin inside the cut (bend.json trees.fields; class 0 spruce, 1 cottonwood,
      // 2 and 3 willow clumps), but for a crown whose foot the river covers (Jack, November 7, M21: "there are some
      // trees in the water", at 'wyoming 128.62,-36.75,107.01 h-55.4 p-9.5 f40' and 'wyoming 205.73,-36.36,84.36
      // h-74.7 p-6.5 f40': spruces and a willow clump standing metres out in the channel, where none of his frames
      // shows a tree). The lidar's crowns were read off the canopy model, the river is the modelled stage over the
      // modelled bed, and where the two disagree a crown stands in open water: a crown whose foot has more than
      // WET_FOOT of water over the drawn ground (the still water's surface, surface0, against the ground the island
      // draws) is left out. ?rivertrees=keep keeps them, as before.
      let trees: Trees | null = null;
      if (q.get('trees') !== '0') {
        const F = bend.trees.fields.length;
        const list: { east: number; north: number; class: number; height: number; radius: number; up: number; yawDeg: number }[] = [];
        const tb = pl.trees;
        const keepWet = q.get('rivertrees') === 'keep';
        let wet = 0;
        for (let k = 0; k + F <= tb.length; k += F) {
          const e = tb[k];
          const n = tb[k + 1];
          if (e < rect.west || e > rect.east || n < rect.south || n > rect.north) continue;
          if (!keepWet && sampleSheet(pl.surface, e, n) - H(e, n) > WET_FOOT) {
            wet++;
            continue;
          }
          list.push({ east: e, north: n, class: tb[k + 6], height: Math.max(1.5, tb[k + 3]), radius: tb[k + 4], up: tb[k + 2], yawDeg: ((k * 0.618034) % 1) * 360 });
        }
        timings['trees placed'] = list.length;
        timings['trees left out of the water'] = wet;
        trees = createTrees({ heightAt: H, density: () => 0, wind: WIND, sun: toSun, bounds: [rect.west, rect.south, rect.east, rect.north], place: list, triangles: q.has('treeTris') || !maxed ? num('treeTris', VIEW.treeTris) : MAX_PLANT_TRIS, handGrow: q.get('fartrees') === 'old' ? undefined : FAR_HAND, handPx: q.get('fartrees') === 'all' ? undefined : FAR_HAND_PX, handKeep: q.has('handKeep') || !maxed ? num('handKeep', FAR_HAND_KEEP) : 1, kindDetail: maxed ? undefined : { willow: num('willowDetail', KIND_DETAIL.willow ?? 1), cottonwood: num('cottonwoodDetail', KIND_DETAIL.cottonwood ?? 1) }, passLift: maxed || q.get('treelod') === 'old' ? undefined : { ...TREE_PASS_LIFT, triangles: num('treelifttris', TREE_PASS_LIFT.triangles) }, trunkFloor: q.get('trunkfloor') === '0' ? undefined : TRUNK_FLOOR, ground: shadeGround });
        if (maxed) {
          trees.debug.detail = MAX_PLANTS;
          ctx.lifted(`wyoming trees: chosen as if the picture were ${MAX_PLANTS}x as tall, every blade the far belt asks kept, within ${MAX_PLANT_TRIS / 1e6}M triangles (was 1x, ${FAR_HAND_KEEP} of the far belt's blades, within ${VIEW.treeTris / 1e3}k)`);
        }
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
        trees.object.name = 'wyoming bend trees';
        ctx.world.add(trees.object);
        const tr = trees;
        ctx.onDispose(() => {
          ctx.world.remove(tr.object);
          tr.dispose();
        });
      }

      // ---- HIS LIP (round three, builder B): the big sagebrush on the bluff's lip at his lower left, the cutbank under
      // it and the bull thistles in his frame's bottom middle, laid through his pose so Enter's last frame is his
      // photograph's twin (lip/: MODELLED from his frame; the 2022 lidar rounds the lip off 1 to 1.8 m under his
      // cutbank). Grown in a worker and held for the reveal; &lip=0 takes them off
      if (q.get('lip') !== '0') {
        const size = 121, cell = 0.25, west = BEND_POSE.east - 15, south = BEND_POSE.north - 15;
        const heights = new Float32Array(size * size);
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) heights[j * size + i] = H(west + j * cell, south + i * cell);
        const g0 = H(BEND_POSE.east, BEND_POSE.north);
        const tw = bend.wind.at_1608.toward_enu;
        const lip = makeLip({ eye: [BEND_POSE.east, BEND_POSE.north, Math.max(g0 + 0.8, BEND_POSE.up ?? g0 + BEND_POSE.eye)], camera: CX, e0: cut.e0, n0: cut.n0, ground: { west, south, cell, size, heights }, wind: [tw[0], tw[1], WIND.speed], sun: toSun, seed: 808 });
        ctx.hold(lip.ready);
        ctx.world.add(lip.object);
        const offLip = ctx.onFrame((_dt, t) => lip.update(frozen ?? t, sceneSize(ctx.renderer, drawn).y / 2 / Math.tan((camera.fov * Math.PI) / 360)));
        (window as unknown as { __wyomingLip?: unknown }).__wyomingLip = lip;
        ctx.onDispose(() => {
          offLip();
          ctx.world.remove(lip.object);
          lip.dispose();
          delete (window as unknown as { __wyomingLip?: unknown }).__wyomingLip;
        });
      }

      // ---- at the governor's floor (weak machines only; his Mac does not reach it): half the sage's triangles and the
      // sage's and trees' detail at 0.7, so their hand-overs come nearer (W1b's handGrow, handPx and handKeep compare
      // against the detail-scaled size and move the same way), the riders and elk stood down below. Each shed scales
      // what is in force when the floor comes (the room's and the study page's debug.detail stays theirs) and puts it
      // back when the tier climbs off it (islands-engine-r7's floor part B, October 12; ?tier=3&floor=on shows it)
      {
        const s = sage, tr = trees;
        let shed = false, sTris = tris, sDetail = 1, tDetail = 1;
        const atFloor = (on: boolean): void => {
          if (on === shed) return;
          shed = on;
          if (s) {
            if (on) { sTris = s.budget.triangles; sDetail = s.debug.detail; }
            s.budget.triangles = on ? Math.round(sTris * 0.5) : sTris;
            s.debug.detail = on ? 0.7 * sDetail : sDetail;
          }
          if (tr) {
            if (on) tDetail = tr.debug.detail;
            tr.debug.detail = on ? 0.7 * tDetail : tDetail;
          }
        };
        ctx.onDispose(ctx.governor.onFloor(atFloor));
        if (ctx.governor.floor) atFloor(true);
      }
      // ---- THE DETAIL RUNGS (governor.ts): the far plants (Jack, October 28: still lumpy at a distance). Each rung a factor on what build set (lab cuts kept), eased in over RUNG_EASE s, the
      // trees chosen again each frame of it and the sage at its next selection, so nothing pops; given back at 0.
      // RUNG_LIFTS says what each lifts and what it was. Max detail's are larger and win (none of this under it); at
      // the floor the floor's sheds above hold what is in force (the governor gives the rungs up long before it).
      let rungNow: (() => RungLift) | null = null;
      if (!maxed && (sage || trees)) {
        const s = sage, tr = trees, dr = drive;
        const base = { sageTris: s ? s.budget.triangles : 0, trees: tr ? tr.debug.detail : 1, treeTris: tr ? tr.budget.triangles : 0, keep: tr ? tr.debug.handKeep : 1, handPx: tr ? tr.debug.handPx : null };
        const lab = q.get('wyrung')?.split(',').map(Number);
        const labOk = !!lab && (lab.length === 5 || lab.length === 10) && lab.every((x) => Number.isFinite(x) && x >= 0);
        const lifts = RUNG_LIFTS.map((l, i) => {
          if (i === 0 || !lab || !labOk) return l;
          const o = lab.length === 10 ? (i - 1) * 5 : 0;
          return { trees: lab[o] || 1, treeTris: lab[o + 1] || 1, keep: Math.min(1, lab[o + 2]), sage: lab[o + 3] || 1, sageTris: lab[o + 4] || 1 };
        });
        let from = lifts[0], to = lifts[0], u = 1;
        const now = (): RungLift => {
          const e = u * u * (3 - 2 * u), g = (a: number, b: number): number => (u >= 1 ? b : a * Math.pow(b / a, e));
          return { trees: g(from.trees, to.trees), treeTris: g(from.treeTris, to.treeTris), keep: u >= 1 ? to.keep : from.keep + (to.keep - from.keep) * e, sage: g(from.sage, to.sage), sageTris: g(from.sageTris, to.sageTris) };
        };
        const apply = (l: RungLift): void => {
          if (ctx.governor.floor) return;
          const sTris = s ? s.budget.triangles : 0;
          if (s) s.budget.triangles = Math.round(base.sageTris * l.sageTris);
          if (dr) {
            rungSage = l.sage;
            liftSage(!!s && s.budget.triangles !== sTris);
          }
          if (tr) {
            tr.debug.detail = base.trees * l.trees;
            // (FAR_HAND_PX moved with it: the far belt keeps its late handover, its blades, at the distance it had)
            tr.debug.handPx = base.handPx && l.trees !== 1 ? [base.handPx[0] * l.trees, base.handPx[1] * l.trees] : base.handPx;
            tr.budget.triangles = Math.round(base.treeTris * l.treeTris);
            tr.debug.handKeep = base.keep + (1 - base.keep) * l.keep;
          }
        };
        const level = (n: number, ease: boolean): void => {
          const want = lifts[Math.max(0, Math.min(lifts.length - 1, n))];
          if (want === to) return;
          from = ease ? now() : want;
          to = want;
          u = ease ? 0 : 1;
          apply(ease ? from : to);
        };
        rungNow = now;
        level(ctx.governor.detail, false);
        ctx.onDispose(ctx.governor.onDetail((n) => level(n, true)));
        // (off the floor, after its sheds have put back what they held: the rung's own again)
        ctx.onDispose(ctx.governor.onFloor((on) => on || apply(now())));
        ctx.onDispose(
          ctx.onFrame((dt) => {
            if (u >= 1) return;
            u = Math.min(1, u + dt / RUNG_EASE);
            apply(now());
            if (u < 1) ctx.requestFrame();
          }),
        );
      }
      // what the sage and the trees still owe the frame (a selection made or waiting, cells still to lay): a capture on a
      // stepped clock draws the frame again until it is 0 (ctx.pending)
      {
        const s = sage, tr = trees;
        ctx.onDispose(ctx.pending(() => (s?.stats().pending ?? 0) + (tr?.stats().pending ?? 0) + (stones?.pending() ?? 0)));
      }

      // ---- his family's trail ride along the river (riders.ts); on unless ?riders=off or ?touches=off
      if (touchOn(q, 'riders')) {
        // (THE STORY, the default with him on the island: the file turns back and halts at his spot, and he gets off
        // his horse and goes to his camera, jack-ride.ts; ?ride=loop the loop as before)
        const rideStory = photographerOn(q, 'wyoming') && q.get('ride') !== 'loop';
        const riders = createRiders({ ctx, light, heightAt: H, e0: cut.e0, n0: cut.n0, frozen, story: rideStory });
        if (riders.story) {
          const jack = createJackRide(ctx, riders.story);
          ctx.onDispose(ctx.onFrame((dt) => jack.update(dt)));
        }
        ctx.hold(riders.loaded);
        ctx.world.add(riders.object);
        (window as unknown as { __riders?: unknown }).__riders = riders;
        standDownAtFloor(ctx, (shown) => { riders.object.visible = shown; });
        ctx.onDispose(() => { ctx.world.remove(riders.object); riders.dispose(); delete (window as unknown as { __riders?: unknown }).__riders; });
      }
      // ---- a few elk grazing the meadow inside the loop (elk.ts); on unless ?elk=off or ?touches=off
      if (touchOn(q, 'elk')) {
        const elk = createElk({ ctx, light, heightAt: H, e0: cut.e0, n0: cut.n0, frozen });
        ctx.hold(elk.loaded);
        ctx.world.add(elk.object);
        (window as unknown as { __elk?: unknown }).__elk = elk;
        ctx.onDispose(ctx.governor.onFloor((on) => { elk.object.visible = !on; }));
        if (ctx.governor.floor) elk.object.visible = false;
        ctx.onDispose(() => { ctx.world.remove(elk.object); elk.dispose(); delete (window as unknown as { __elk?: unknown }).__elk; });
      }
      // ---- the bird of prey in his cover photograph, drawn as a bald eagle, over the bend (eagle.ts); Enter's cut lands it
      // on his frame's bird. On unless ?eagle=off or ?touches=off; ?eaglecut=off leaves its clock alone at Enter
      if (touchOn(q, 'eagle')) {
        const eagle = createEagle({ ctx, light, e0: cut.e0, n0: cut.n0, frozen, descentSeconds: descent.seconds ?? 3.5, cut: q.get('eaglecut') !== 'off', start: q.get('eaglestart') !== '0' });
        ctx.hold(eagle.loaded);
        ctx.world.add(eagle.object);
        (window as unknown as { __eagle?: unknown }).__eagle = eagle;
        ctx.onDispose(ctx.governor.onFloor((on) => { eagle.object.visible = !on; }));
        if (ctx.governor.floor) eagle.object.visible = false;
        ctx.onDispose(() => { ctx.world.remove(eagle.object); eagle.dispose(); delete (window as unknown as { __eagle?: unknown }).__eagle; });
      }

      // ---- every frame
      const camWorld = new Vector3();
      const syncUniforms = (): void => {
        const s = ctx.sunDirection;
        Us.sun.value.set(s.z, s.x, s.y);
        Us.sunE.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
        Us.skyE.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity);
        Us.groundE.value.set(ctx.fill.groundColor.r, ctx.fill.groundColor.g, ctx.fill.groundColor.b).multiplyScalar(ctx.fill.intensity);
        camWorld.setFromMatrixPosition(camera.matrixWorld);
        Us.camReal.value.set(camWorld.z + cut.e0, camWorld.x + cut.n0, camWorld.y);
        const heightPx = sceneSize(ctx.renderer, drawn).y;
        Us.pxPerRad.value = heightPx / 2 / Math.tan((camera.fov * Math.PI) / 360);
        stepCuts(heightPx);
        const cm = camera.matrixWorld.elements;
        Us.camFwd.value.set(-cm[10], -cm[8], -cm[9]).normalize();
      };
      ctx.onFrame((dt, t) => {
        islandTime = t;
        if (clouds) clouds.update(frozen ?? t);
        if (riverTime) riverTime.value = frozen ?? t;
        syncUniforms();
        // the cumulus' pass for this frame's camera (the rig has moved it), before the frame is drawn
        // (?bendsky=his: no cumulus drawn, but for the closing sundown's pass, ?sunset=1, which keeps its cumulus)
        if (cumulus && wantSky && (!bendHis || q.get('sunset') === '1')) cumulus.render(ctx.renderer, camera as PerspectiveCamera);
        // the Enter's sky let go once the flight is no longer asking for it (ended in the cut, or stopped)
        if (enterAt && performance.now() - enterAt > 300) {
          enterAt = 0;
          enterAmt = 0;
          setHisAmount();
        }
        if (drive) drive.frame(dt, frozen ?? t);
        if (trees) trees.update(dt, frozen ?? t, camera, sceneSize(ctx.renderer, drawn).y);
        if (carpet) carpet.update(camera, Us.pxPerRad.value, Math.min(1, sceneSize(ctx.renderer, drawn).y / Math.max(1, ctx.renderer.getDrawingBufferSize(canvasPx).y)), frozen ?? t);
        if (stones && !ctx.governor.floor) stones.update(camera);
        sky.visible = wantSky;
        if (wantSky) {
          sky.position.copy(camWorld);
          sky.scale.setScalar(camera.far * skyR);
          sky.updateMatrixWorld();
        }
      });

      // ---- ONE FRAME (Jack saw the room arrive piece by piece; ISLANDS 12: shown once, whole, within 2 s). The engine shows the
      // island after its first frame, drawn unseen once build resolves and what it held has come; so build holds until
      // the plants can be drawn whole in that frame: the libraries grown and the sage's cells and far blocks laid (in
      // workers, beside the ground: sage/prepare.ts), the far level's pictures taken now (sage.prime) rather than on the
      // first frame, the trees' cells worked out for the opening view, and every near draw shown once so the engine's
      // compile makes its pipeline (a zoom then makes none on sight: the 83 ms frame). The selections themselves are
      // made by that first frame (the canvas has its tier's size only then). &hold=0 the old fill over frames.
      if (hold && (sage || trees)) {
        const tHold = performance.now();
        if (sage) await sage.ready;
        mark('sage library ready');
        if (trees) await trees.ready;
        mark('trees library ready');
        if (sage) sage.prime(ctx.renderer as unknown as Parameters<Sage['prime']>[0]);
        timings['far pictures ms'] = Math.round(performance.now() - tHold);
        if (trees) {
          // (the camera as the first frame will have it, the buffer's height at full tier: the cells the view can reach)
          ctx.rig.frameTop = ctx.frame.top;
          ctx.rig.update(0);
          camera.updateMatrixWorld();
          const px = Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
          for (let i = 0; i < 400; i++) {
            trees.update(0, frozen ?? 0, camera as PerspectiveCamera, px);
            if (trees.stats().pending === 0) break;
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        if (sage) sage.forCompile();
        if (trees) trees.forCompile();
        if (stones && !ctx.governor.floor) {
          // (the stones about the opening view, from the worker)
          ctx.rig.update(0);
          camera.updateMatrixWorld();
          syncUniforms();
          for (let i = 0; i < 300; i++) {
            stones.update(camera, true);
            if (stones.pending() === 0) break;
            await new Promise((r) => setTimeout(r, 5));
          }
        }
        timings['hold ms'] = Math.round(performance.now() - tHold);
        mark('plants filled');
      }
      mark('build end');

      // ---- checks
      ctx.onDispose(() => {
        delete (window as unknown as { __wyoming?: unknown }).__wyoming;
      });
      (window as unknown as { __wyoming?: unknown }).__wyoming = {
        sage,
        trees,
        carpet,
        camera,
        timings,
        /** (lab) live on/off of the ground's layers for a same-page A/B (creek.ts GROUND_AB) */
        ab: GROUND_AB,
        abSky: HIGH_AB,
        load: loadLog,
        info: () => ({
          cut: { bend: true, rect, e0: cut.e0, n0: cut.n0, width: cut.width, depth: cut.depth, baseY, targetY },
          sun: { utc: def.sun && 'utc' in def.sun ? def.sun.utc : null, engineTowardSunENU: [ctx.sunDirection.z, ctx.sunDirection.x, ctx.sunDirection.y] },
          wind: WIND,
          deck: deckArg,
          sky: cumulus ? { cumulus: cumulus.stats(), rays: shaftsOn } : useCumulus ? 'none' : 'deck',
          view,
          pose: BEND_POSE,
          vantage,
          descent: { position: descent.position, target: descent.target, fov: descent.fov, roll: descent.roll },
          fov: camera.fov,
          world: world ? { lod: world.ground.stats } : null,
          sage: sage ? { ...sage.stats(), library: undefined } : null,
          selection: drive ? drive.stats() : null,
          trees: trees ? { ...trees.stats(), library: undefined } : null,
          carpet: carpet ? carpet.stats() : null,
          stones: stones ? stones.stats() : null,
          rung: { level: ctx.governor.detail, lift: rungNow ? rungNow() : null, screenLift, trees: trees ? { detail: trees.debug.detail, triangles: trees.budget.triangles, handKeep: trees.debug.handKeep } : null, sage: sage ? { detail: sage.debug.detail, triangles: sage.budget.triangles } : null },
          timings,
          load: loadLog,
          time: frozen ?? islandTime,
        }),
        heightAt: H,
        clouds: () => clouds,
        /** his edit's sky (his-sky.ts): the room's opening move sets how much of it the bend's sky shows (0 to 1) */
        hisSky: hisSky
          ? {
              set: (v: number) => {
                roomAmt = Math.min(1, Math.max(0, v));
                setHisAmount();
              },
              get amount() {
                return hisSky ? hisSky.amount.value : 0;
              },
              frame: hisSky.frame,
              mode: bendHis ? 'his' : 'fade',
            }
          : null,
      };
    },
  };
  return def;
}
