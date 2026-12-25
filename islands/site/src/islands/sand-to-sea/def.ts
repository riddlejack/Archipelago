// Sand to sea: a composed slab, not a map. Dunes at one end, placed from the phone's GPS fix on the dune photographs
// (30.24 N, 5.60 W, south-east of Zagora, the Tinfou patch) and shaped by that afternoon's modelled wind; the
// foothills greening across the middle; the end of Cap de Formentor, measured (Spain's 2024 50 cm LiDAR survey,
// OpenStreetMap registered on it), with the lighthouse, at the sea end. By day: the sun of 3 April 2025, 16:43 GMT, at the dunes (the minute of his dune photograph, DSC_5106;
// the wind is the record's for that minute, in the bake's meta.json). The ground is this island's own
// (ground.ts: sand, stone, scrub laid by baked sheets); the engine hangs the skirts and the plinth from it.
//
// Three cuts for Jack to choose between: `t` (the default), the Tinfou-sized cut, 1.44 x 0.72 km: the real dune patch
// at its true size, his Atlas valley in terraces down to a cove, the cape from 205 m behind his hill; `a`, the arc
// left to right, 2.0 x 0.96 km; `b`, the arc front to back. `?layout=a|b` for the older two.
// Everything baked is under site/public/_islands/sand-to-sea/<layout>/ (pipeline/island_sand_to_sea.py); the tiles the
// materials read (ripples, rock, noise) are beside the layouts.
//
// Stand-ins on this island, by name: the sea (a flat sheet coloured by depth until the engine's water lands), and
// the stone's tile if rock.png has not been baked (a flat grey).
import * as THREE from 'three/webgpu';
import {
  Fn, cameraPosition, color, densityFogFactor, dot, float, fog, mix, normalWorld, output, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { groundGeometry } from '../slab';
import { loadTexture } from '../textures';
import { bearingToWorld } from '../sun';
import type { DetailWindow, IslandContext, IslandDef } from '../types';
import { createCrestPlumes, findBrinks } from './dust';
import { SAND_SKY_SHARE } from './sand';
import { type GroundOptions, type Layout, createGroundMaterial, layoutFolder, orientation, slabToWorld, worldToSlab } from './ground';
import { type Arrival, createArrival, sandToSeaDescent } from './arrival';
import { type CapeSheets, KARST, SCREE_BED, SCREE_GRIT, capeDaylight, loadCapeSheets, screeBed, screeGrit } from './cape-ground';
import { makeReliefShade } from './relief-shade';
import { makeDrawnUp } from './drawn-up';
import { detailTierUniform, loadRockTile, rockDetailTier } from '../rock-detail';
import { createCapeTrees } from './cape-trees';
import { LIGHTHOUSE, createLighthouse } from './lighthouse';
import { type WormToy, createWormToy } from './worm';
import { createRoad, fetchRoadDoc, roadOpenings } from './road';
import { type CutTiles, createCapeCutFaces } from './cut-faces';
import { YELLOW_LEGGED, createGulls } from '../touches/gulls';
import { createJackLedge } from './jack-ledge';
import { ROCK2_ON, createRock2Shell, fetchRock2, withRock2 } from './rock2';
import { BRINK_ON, LEDGE_GOATS, LEDGE_ON, SLOPE_LIFE_ON, brinkTufts, createBrinkRubble, createLedgeRocks, ledgeCrowns, ledgeTufts, slopeStones, slopeTufts } from './goats-ledge';
import { createGoats } from './goats';
import { addVisit } from '../touches/visit';
import { type CapeLife, blocksBuilding, createCapeLife } from './life';
import type { WaterPast } from '../water/past';
import { CAPE_SEABED } from './cape-seabed';
import { createScree } from './scree';

const ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/sand-to-sea`;
/** The island's minute: his dune photograph's own (DSC_5106, 16:43 GMT; the sun stands 25 degrees up), the director's
 * ruling of October 8. The wind is that minute's on the room's hourly record (the bake carries it between its hours). */
export const DUNES_UTC = '2025-04-03T16:43:00Z';
/** The cape alone's minute (round five): his maquis frame's own, mallorca-20250406-009 (6 April 2025, 17:09 GMT; the
 * sun 12 degrees up from 269 at the cape), the evening of his cover, an hour and three quarters before it. Its sun is
 * reckoned at the cape (his tripod's fix), not at the dunes. ?utc= moves it (2025-04-06T15:45:00Z: the same afternoon
 * with the sun 28 degrees up, near the dunes' minute's 25). */
export const CAPE_UTC = '2025-04-06T17:09:08Z';
const CAPE_PLACE = { lat: 39.9592222, lon: 3.2093472 };

/** What the bake's meta.json holds that the island reads. */
export interface SlabMeta {
  size: { L: number; W: number };
  wind: {
    dunes: { fromDeg: number; towardDeg: number; mph: number; gustMph: number };
    formentor?: { fromDeg: number; towardDeg: number; mph: number; gustMph: number };
  };
  /** the survey's own open water in its heights (the measured ground is the survey less this; lighthouse.survey and
   * lighthouse-plan.json are the survey's own heights) */
  surveySea?: { m: number };
  lighthouse: {
    x: number; z: number; groundY: number;
    /** what the 50 cm survey says (pipeline/island_sand_to_sea_cape.py, lighthouse_facts) */
    survey?: { towerTopY: number; houseFloorY: number; houseRoofY: number; towerX: number; towerZ: number; towerWorld: [number, number, number] };
  };
  vantage: { x: number; z: number; groundY: number; hilltop?: { x: number; z: number; groundY: number } };
  composition: {
    /** 'cape': the cape alone (layouts c and cb, `?extent=c|cb`): no dunes, no valley, the measured cape cut straight
     *  across at x = 0, the sea round its other three sides (pipeline/island_sand_to_sea_alone.py) */
    kind?: 'cape';
    /** where the dune field ends (not on the cape alone) */
    duneField?: { toX: number };
    capeMeasuredFromX: number; judging?: { x: number; z: number };
    /** the cape alone: the sea beyond the land's reach on each side, metres */
    seaBeyondCape?: { front?: number; back?: number; tip?: number };
  };
  sun: { formentorDusk: { azimuth: number; elevation: number } };
  roads?: { measured?: boolean; points: [number, number, number][] }[];
}

/** What the lab page reads back after the mount (the vantage, the places), in world metres. */
export interface SandToSeaPlaces {
  layout: Layout;
  meta: SlabMeta;
  upBearing: number;
  /** where he stood, eye height included */
  vantage: THREE.Vector3;
  /** how the vantage was found from the phone's fix (the derivation in build(), for the log and the choices page) */
  vantageWalk: {
    eyeY: number; fixGroundY: number; toward: 'lighthouse' | 'hilltop' | 'none'; metres: number;
    /** with the light-trail solve: how far it lies from the walk's end, and its eye */
    solvedApartM?: number; solvedEyeY?: number;
  } | null;
  /** the lamp */
  lamp: THREE.Vector3;
  toWorld: (xs: number, zs: number) => [number, number];
  ctx: IslandContext | null;
  uniforms: { sand: any; plumes: any } | null;
  /** the toy behind `?worm=1` (worm.ts), for the page to hand its clicks to; null without the switch */
  worm: WormToy | null;
  /** the seam behind `?arrive=1` and `?arriveAt=` (arrival.ts), for the page to play and to lay his photograph under; null without the switch */
  arrival: Arrival | null;
}

const json = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`sand to sea: ${url} answered ${r.status}`);
  return r.json();
};
/** A baked sheet, decoded off the main thread (textures.ts; a TextureLoader <img> is decoded inside the first frame
 * that draws it). It samples as a TextureLoader texture did: flipped as it is decoded. */
const load = (url: string) => loadTexture(url, { colorSpace: THREE.NoColorSpace });
/** A baked tile that may not exist yet, read as stored (no flip: rock.ts reads its tiles unflipped): a 1 x 1 stand-in
 * of the given colour takes its place. */
async function loadOr(url: string, rgba: [number, number, number, number]) {
  try {
    return await loadData(url);
  } catch {
    const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
    t.needsUpdate = true;
    console.warn(`sand to sea: ${url} is not baked; a flat stand-in is used`);
    return t;
  }
}

/**
 * A tile whose four channels are all data, alpha included (noise.png): decoded as it is in the file. An image element
 * may hand its pixels over multiplied by alpha, which would grind the other three wherever alpha is low.
 */
async function loadData(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`sand to sea: ${url} answered ${r.status}`);
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.needsUpdate = true;
  return t;
}

/**
 * The karst look's detail tile (`?karst=1`; pipeline/island_sand_to_sea_karst.py, from Jack's IMG_1651): the cape's own,
 * in rock-detail.ts's layout, loaded as loadRockTile loads the shared marble tile (the same decode, flip and sampler) and
 * handed to rockDetail through its `tile` argument, so the shared code is not touched. It takes the marble tile's place:
 * one tile of the same size, fetched instead of it, not beside it.
 */
async function loadKarstDetail(anisotropy = 4): Promise<import('../rock-detail').RockTile | null> {
  try {
    const meta = await fetch(`${ROOT}/karst-detail.json`).then((r) => (r.ok ? r.json() : null));
    if (!meta) return null;
    const tex = await loadTexture(`${ROOT}/karst-detail.webp`, { colorSpace: THREE.NoColorSpace, preview: false, anisotropy, name: 'rock detail karst' });
    return { tex, K: meta.K, rms: meta.rmsSlope, name: 'karst' };
  } catch {
    return null;
  }
}

/** The cape alone's opening pose (`?extent=c|cb`): the orbit's azimuth and elevation (degrees), its share of the
 *  engine's fitted distance, and the target's height (metres; its x is the land's middle). From the north-west, the
 *  back: the lighthouse on its 180 m cliffs at the left, the hairpins over them, his knoll at the right before the cut,
 *  the sun (west-south-west) on the faces turned to the camera. */
export const CAPE_VIEW = { az: 200, el: 30, zoom: 0.8, y: -20 };

/** The light under the dome (round three): the sun's strength, the environment's (the dome's light on everything, as a
 *  share of the dome as shown) and the ground's bounce in it (linear, what the lit sand and stone throw back up). */
export const DAY = { sun: 2.85, fill: 1.2, env: 0.12, bounce: [0.2, 0.13, 0.07] as [number, number, number] };

/** The sea past the cape's slab (water/past.ts; film review #467, December 2), at the solver's `cell`: `?sea2=0` none,
 *  `a` the solver's sea alone, `b` the far sheet alone, `ab` both; `?seamargin=` metres past -z, +x and +z (one number
 *  for all three or three); lab: ?seadeepest= metres, ?seabed=rrggbb, ?seagain=. */
function seaPast(q: URLSearchParams, cell: number): WaterPast | undefined {
  const v = q.get('sea2') ?? 'ab';
  if (v !== 'a' && v !== 'b' && v !== 'ab') return undefined;
  const m = (q.get('seamargin') ?? '200').split(',').map(Number);
  const cells = (k: number): number => Math.max(0, Math.round((m[k] ?? m[0] ?? 0) / cell));
  return {
    depths: CAPE_SEABED,
    deepest: Number(q.get('seadeepest') ?? 18),
    bed: parseInt(q.get('seabed') ?? '969595', 16),
    wide: v.includes('a') ? [0, cells(1), cells(0), cells(2)] : null,
    gain: Number(q.get('seagain') ?? 0.85),
    swell: v.includes('b'),
  };
}

export async function loadSandToSea(layout: Layout = 't', q = new URLSearchParams(location.search)) {
  const dir = `${ROOT}/${layoutFolder(layout, q)}`;
  /** the day sky's dome (?sky=void: the slate void as before) */
  const domed = q.get('sky') !== 'void';
  // the engine's sea on the Tinfou cut (islands-core-3) behind `?sea=engine`, until it goes down into the dusk with the
  // descent: at the page's Enter it held its day blue and the slab's square edge against the dusk's dark sea for about
  // a tenth of the flight (p 0.26 to 0.34), where the stand-in has already gone over to what stands behind it. So the
  // flat sheet (and layouts a and b) is the default until the core's sea takes the descent's dusk.
  const engineSea = layout === 't' && q.get('sea') !== 'stand-in';
  /** the stone's tiles (rock.ts): the photographed sets since round three, the grown tile with ?stone=grown */
  const stone: 'cc0' | 'grown' = q.get('stone') === 'grown' ? 'grown' : 'cc0';
  // (?env= and ?bounce= scale the two, for looking)
  const ENV = Number(q.get('env') ?? DAY.env);
  const BOUNCE = DAY.bounce.map((v) => v * Number(q.get('bounce') ?? 1)) as [number, number, number];
  // The measured cape's own relief in geometry (round four, s2s-relief): the survey's 0.5 m ground as the engine's
  // detail window over the cape (pipeline/island_sand_to_sea.py, write_cape_heights), fetched when the orbit's centre
  // is on the cape and the camera within its `near` (?reliefnear=), and drawn by the engine's patches (cdlod.ts: finer
  // near the camera and where the ground is rough, each level's triangles a few device pixels) wearing this island's
  // material. ?relief=0: the old ground, one 2 m mesh with the fine relief in the normal sheet only.
  const reliefOn = q.get('relief') !== '0' && q.get('cape') !== 'painted';
  // the road as its own mesh (road.ts); `?road=paint` the paint on the ground as before
  const roadMesh = q.get('road') !== 'paint';
  const [heights, meta, capeWindow, roadDoc] = (await Promise.all([
    json(`${dir}/heights.json`), json(`${dir}/meta.json`),
    reliefOn ? fetch(`${dir}/cape-heights.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null),
    roadMesh ? fetchRoadDoc(dir) : null,
  ])) as [any, SlabMeta, any, Awaited<ReturnType<typeof fetchRoadDoc>>];
  // (round six, ?rock2=1: the rock at his tripod with depth, rock2.ts; nothing fetched without it)
  const rock2 = ROCK2_ON ? await fetchRock2(dir) : null;
  const relief: DetailWindow | null = capeWindow
    // (`?wallbank=old`: the window as baked before night of November 6-7, kept beside it as cape-heights-old.bin, whose
    // ground at the garden wall's foot in the east walk stood 0.46 m over the car park's flags, a jagged earth bank;
    // pipeline island_sand_to_sea_cape.reseat_window, seat_complex `under_lower`)
    // (?rock2=1: cape-heights-rock2.bin, the same window set back under the shell over his outcrop and the cut face, rock2.ts)
    ? { name: capeWindow.name, rect: capeWindow.rect, meta: capeWindow.meta, bin: `${dir}/cape-heights${q.get('wallbank') === 'old' ? '-old' : rock2 ? '-rock2' : ''}.bin`, near: Number(q.get('reliefnear') ?? capeWindow.near) }
    : null;
  // The cape's stone shaded by its own relief when the window lands (relief-shade.ts, round five s2s-rock from round
  // four's s2s-relief-2): the sun kept under ledges and crags, the sky kept in joints and gullies, on ground gentler than
  // about 55 degrees. Opt-in (?relshade=1; ?relshade=r4 round four's): at the ladder it adds a little shade on shelves and
  // at the walls' feet and nothing on the faces, not yet a clear gain over today's (s2s-rock, round five).
  const relShade = relief && (q.get('relshade') === '1' || q.get('relshade') === 'r4')
    ? makeReliefShade(relief.name, relief.rect as [number, number, number, number], relief.meta.width, relief.meta.height, q) : null;
  // how upright the drawn ground is, from the window's own heights when it lands (drawn-up.ts; E12, night of Nov 6)
  const drawnUp = relief && q.get('capegate') !== 'sheet' && q.get('capegate') !== 'old'
    ? makeDrawnUp(relief.name, relief.rect as [number, number, number, number], relief.meta.width, relief.meta.height) : null;
  let rockDetailOpt: { tile: import('../rock-detail').RockTile; tier: any } | null = null;
  const { L, W } = meta.size;
  /** The cape alone (Jack's fifth review, October 9; `?extent=c|cb`): the dunes, the valley, the worm, the crest
   * plumes and the sand's own sheets are not loaded (their code stays for t). */
  const capeOnly = meta.composition.kind === 'cape';
  /** (?blue=1, the cape alone; Mallorca ground lane round five, November 21: Jack, "match the sky to his deep blue",
   *  and the sea "the deeper blue as well") his own sky read off his Formentor frames (sky-cape.png,
   *  pipeline/island_sand_to_sea_sky.py --cape) and a deeper column for the sea; the sea's fade to pale at the
   *  horizon (his pick of October 30) is the water's own and stays. */
  const deepBlue = capeOnly && q.get('blue') !== '0'; // (on by default since the landing of November 21; ?blue=0 as before)
  const up: number = heights.up_bearing_deg;
  const toWorld = (xs: number, zs: number) => slabToWorld(layout, L, W, xs, zs);
  const w3 = bearingToWorld(meta.wind.dunes.towardDeg, 0, up);
  const windTo: [number, number] = [w3[0], w3[2]];
  const windMs = meta.wind.dunes.mph * 0.44704;
  // The house's floor. From the 50 cm survey: the bare earth under the house, 173.0 m (the surface model has its roof
  // at 178.0 and the tower's top at 199.3). Before the survey it was the charted focal plane (210 m) less the lamp's
  // measured height over the terrace (21.8 m): 188.2 m, which stood the house on 9 m of masonry over the 5 m model's
  // 179 m; the chart's 210 m is some 12 m over the surveyed tower.
  // The survey's heights stand its own open water (1.55 m) over the island's sea level (October 8): the bake takes it
  // off the ground, and the survey's numbers here (the house, the tower, lighthouse-plan.json's) are moved down by it.
  const SEA = meta.surveySea?.m ?? 0;
  const TERRACE_Y = (meta.lighthouse.survey?.houseFloorY ?? 210 - LIGHTHOUSE.lampHeight) - SEA;

  const places: SandToSeaPlaces = {
    layout, meta, upBearing: up, toWorld, ctx: null, uniforms: null, worm: null, arrival: null,
    vantage: new THREE.Vector3(), lamp: new THREE.Vector3(), vantageWalk: null,
  };
  /** the door: the engine's descent to his hill as night falls (arrival.ts) */
  const door = sandToSeaDescent(q);
  let sandUniforms: any = null;
  /** what the ground's material fills in after it is made (the ripples' directions) */
  let groundFilled: Promise<unknown> = Promise.resolve();
  let noiseTile: THREE.Texture | null = null;
  /** the ground's material once made (with the cape's window the engine's patches wear it) */
  let groundMat: THREE.Material | null = null;
  /** what it was made from, for a mesh that wears the same ground (Jack's ledge, jack-ledge.ts) */
  let groundOpts: GroundOptions | null = null;
  /** the measured cape's ground from the orthophoto and the canopy, where the bake has written it */
  let capeSheets: CapeSheets | null = null;
  let capeTreesDoc: { crowns: number[][] } | null = null;
  /** the ground's stone and noise tiles, for the cape alone's cut faces (cut-faces.ts) */
  let faceTiles: CutTiles | null = null;
  /** what the worm toy takes from the ground (only kept with `?worm`) */
  let forWorm: { material: THREE.Material; normal: THREE.Texture; ripples: THREE.Texture } | null = null;

  /** The camera's ground and colliders need the context; `limits` is called before `build` hands it over. */
  let ctx0: IslandContext | null = null;
  /** Boxes round the lighthouse complex, from the survey (the house's 19.7 m square round the tower, up to its roof;
   * the tower, its gallery about 7 m across, up to its top), else from the OSM node and the old model's heights. */
  function lighthouseColliders() {
    const sv = meta.lighthouse.survey;
    const [ox, oz] = toWorld(meta.lighthouse.x, meta.lighthouse.z);
    const [tx, tz] = sv ? [sv.towerWorld[0], sv.towerWorld[2]] : [ox, oz];
    const floor = TERRACE_Y, roof = sv ? sv.houseRoofY - SEA : TERRACE_Y + 5, top = sv ? sv.towerTopY - SEA : TERRACE_Y + LIGHTHOUSE.lampHeight + 3;
    const box = (cx: number, cz: number, half: number, y0: number, y1: number) =>
      ({ box: [cx - half, y0, cz - half, cx + half, y1, cz + half] as [number, number, number, number, number, number] });
    return [box(tx, tz, 10.6, floor - 1, roof + 1.5), box(tx, tz, 4.2, floor - 1, top + 1.5)];
  }

  /** The ground's material (ground.ts), for either way the ground is drawn (`groundMaterial` or `ground` below). */
  const groundMaterial = async (ctx: IslandContext): Promise<THREE.Material> => {
    // The rock's detail (E13, night of November 6-7; rock-detail.ts): the cliff set's height and slopes, hex-tiled, on the
    // stone everywhere it shows and most on the faces. ?rockdetail=0 none, as before; ?rockdetail=b its cheap tier at any tier.
    const detailMode = q.get('rockdetail');
    // (?karst=1: the cape's own tile from his footage in its place, loadKarstDetail)
    const detailP = detailMode === '0' || stone === 'grown' ? Promise.resolve(null) : KARST ? loadKarstDetail() : loadRockTile('marble_cliff_03');
    const [masks, aux, normal, ripples, rockTile, rockTone, noise, cape] = await Promise.all([
      load(`${dir}/masks.png`), load(`${dir}/extra.png`), load(`${dir}/normal.png`),
      // (the grown ripples serve only the worm's sand: none on the cape alone)
      capeOnly ? Promise.resolve<THREE.Texture>(new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1)) : load(`${ROOT}/ripples.png`),
      // the stone: the photographed sets (rock.ts; pipeline/island_sand_to_sea_stone.py), or the grown tile (?stone=grown)
      ...(stone === 'grown'
        ? [loadOr(`${ROOT}/rock.png`, [128, 128, 255, 128]), loadOr(`${ROOT}/rock-tone.png`, [128, 128, 128, 255])]
        : KARST
          // (?karst=1: the cape's own pair from his footage, the same size and layout, in their place: KARST in cape-ground.ts)
          ? [loadOr(`${ROOT}/karst-stone.webp`, [128, 128, 128, 128]), loadOr(`${ROOT}/karst-tone.webp`, [128, 128, 128, 246])]
          : [loadOr(`${ROOT}/stone.webp`, [128, 128, 128, 128]), loadOr(`${ROOT}/stone-tone.webp`, [128, 128, 207, 246])]),
      loadData(`${ROOT}/noise.png`), q.get('cape') === 'painted' ? Promise.resolve(null) : loadCapeSheets(dir),
    ]);
    capeSheets = cape;
    // (the survey's crowns, fetched here so the lighthouse's terraces can leave the ground round them: E14)
    capeTreesDoc = cape && q.get('notrees') === null ? await fetch(`${dir}/${cape.meta.trees.file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    const detailTile = await detailP;
    if (detailTile) {
      ctx.onDispose(() => detailTile.tex.dispose());
      const tierU = detailTierUniform();
      const setTier = (t: number) => { tierU.value = detailMode === 'b' ? Math.min(0.5, rockDetailTier(t)) || 0.5 : rockDetailTier(t); };
      setTier(ctx.governor.tier);
      ctx.onDispose(ctx.governor.onChange((t: number) => setTier(t)));
      rockDetailOpt = { tile: detailTile, tier: tierU };
      // (lab: the tier's uniform, so a bench can take the detail away and back in one page: 1 A, 0.5 B, 0 none)
      (globalThis as any).__rockDetailTier = tierU;
    }
    faceTiles = { stone: rockTile as THREE.Texture, tone: rockTone as THREE.Texture, noise: noise as THREE.Texture, cc0: stone === 'cc0' };
    ctx.onDispose(() => [masks, aux, normal, ripples, rockTile, rockTone, noise, cape?.albedo, cape?.cover, cape?.tones].forEach((t) => t?.dispose()));
    noiseTile = noise;
    const opts: GroundOptions = {
      layout, L, W, masks, aux, normal, ripples, rockTile, rockTone, noise, windTo, windMs, stone,
      // (the cape alone is all the measured cape: its greening and its limestone read as t's do past its cut)
      capeFromX: meta.composition.capeMeasuredFromX - (capeOnly ? 400 : 0),
      duneToX: layout === 't' && !capeOnly ? meta.composition.duneField!.toX : undefined, sand: capeOnly ? false : undefined,
      sunDir: ctx.sunDirection.toArray() as [number, number, number], cape, paintRoads: !roadMesh, relShade, drawnUp, rockDetail: rockDetailOpt,
      // (under the dome the sand keeps the sky light it had under the old fill of 0.5: the lift is for the stone)
      sandSkyShare: domed ? (SAND_SKY_SHARE * 0.5) / Number(q.get('fill') ?? DAY.fill) : undefined,
      // the goats' ledge under his tripod its own turf and stone (goats-ledge.ts; ?ledge=old as before)
      ledge: capeOnly && LEDGE_ON,
    };
    groundOpts = opts;
    const material = createGroundMaterial(opts);
    sandUniforms = material.sandUniforms;
    groundFilled = material.ready;
    groundMat = material; // (build sets the cape's daylight on the patches that wear it: it was never set before; relief-2's fix)
    // on by default for Jack's review (director, October 8, evening); ?worm=0 turns it off
    if (q.get('worm') !== '0' && !capeOnly) forWorm = { material, normal, ripples };
    return material;
  };
  /** What sets the cape's daylight as the ground is drawn (an onBeforeRender). */
  const daylight = (ctx: IslandContext) => {
    const dayColor = ctx.sun.color.clone(), dayK = ctx.sun.intensity * Math.max(ctx.sunDirection.y, 0.05);
    return () => {
      const k = (ctx.sun.intensity * Math.max(ctx.sunDirection.y, 0)) / dayK;
      capeDaylight.value.setRGB(k * ctx.sun.color.r / dayColor.r, k * ctx.sun.color.g / dayColor.g, k * ctx.sun.color.b / dayColor.b);
    };
  };

  const def: IslandDef = {
    id: 'sand-to-sea',
    // The cape alone has no dunes and no toy (round five): its line (DRAFT, worded by the round-five lead, for Jack) and no
    // click prompt. words.ts takes the same line when the cape becomes the default.
    ...(capeOnly ? { words: { glance: 'Wind and swell at Cap de Formentor, 6 April 2025, 7:09 pm', prompt: null } } : {}),
    heights: { bin: `${dir}/heights.bin`, meta: capeOnly ? { ...heights, centre: CAPE_PLACE } : heights },
    // (?utc= moves the sun, for looking. 3.3: with the sun 25 degrees up a level back comes out at his frame's lit sand,
    // 200 150 85 against his 196 to 208, 140 to 156, 71 to 87; it was 2.7 for the 34 degrees of 16:00. Under the
    // dome the sky's light adds to it, so the sun is a little less: DAY.sun.)
    sun: { utc: q.get('utc') ?? (capeOnly ? CAPE_UTC : DUNES_UTC), color: new THREE.Color().setRGB(1.0, 0.94, 0.84), intensity: Number(q.get('sun') ?? (domed ? DAY.sun : 3.3)) },
    light: {
      exposure: Number(q.get('exp') ?? 0.85),
      // Without the dome (?sky=void) the fill is the open afternoon sky over warm ground; the sand takes only a share
      // of it (ground.ts). Under the dome the sky's light is the dome itself (the engine's environment, scaled in
      // build by DAY.env, its lower half the ground's bounce, DAY.bounce), and the fill stays on over it as the lift
      // Jack asked for (detail before realism): a near
      // neutral light from above and the sand's and the stone's warm bounce from below (DAY.fill), so a face turned
      // from the sun reads its relief in grey and ochre, not in the sky's blue. The descent turns it to the blue hour.
      fill: domed ? {
        sky: new THREE.Color().setRGB(0.8, 0.82, 0.86),
        ground: new THREE.Color().setRGB(0.62, 0.5, 0.36),
        intensity: Number(q.get('fill') ?? DAY.fill),
      } : {
        sky: new THREE.Color().setRGB(0.66, 0.76, 0.94),
        ground: new THREE.Color().setRGB(0.52, 0.42, 0.3),
        intensity: Number(q.get('fill') ?? 0.5),
      },
      // (the environment's ground is given at the dome's own level: build scales the whole environment by DAY.env)
      sky: domed ? { ground: new THREE.Color().setRGB(BOUNCE[0] / ENV, BOUNCE[1] / ENV, BOUNCE[2] / ENV) } : undefined,
    },
    // The sky (ISLANDS 12; director's call 43): one clear day sky at every bearing, his own blues, deeper at the
    // zenith and paling into the erg's dusty haze at the horizon, and the same air carried on under the horizon so the
    // slab floats in it (pipeline/island_sand_to_sea_sky.py writes it and names each colour's photograph and pixels).
    // ?sky=void: the slate void as before, to compare.
    sky: domed ? { map: `${ROOT}/${deepBlue ? 'sky-cape' : 'sky'}.png`, sunGlow: 0.5 } : undefined,
    // The air: his far lees in DSC_5106 (86 49 15 at the frame's far left, a few hundred metres off) are within a few
    // levels of his nearest (92 54 16), so over the erg's own distances the haze takes under 3 per cent (a visibility
    // of 25 km or more); the low sky's dusty white (233 236 230) says it is not clear air either. 25 km: from the
    // orbit a light veil over the far end of the slab, none near.
    air: domed ? { visibility: Number(q.get('vis') ?? 60000) } : undefined,
    camera: {
      fov: 30,
      azimuth: Number(q.get('az') ?? (capeOnly ? CAPE_VIEW.az : layout === 'b' ? 0 : -14)),
      elevation: Number(q.get('el') ?? (capeOnly ? CAPE_VIEW.el : 30)),
      // the slab is long and low: stand nearer than the engine's default, which fits the slab's whole box (the cape
      // alone: a little nearer than the engine's fit, CAPE_VIEW.zoom of it)
      distance: capeOnly && !q.has('dist') ? undefined : Number(q.get('dist') ?? Math.max(L, W) * (layout === 'b' ? 1.75 : 1.42)),
      zoom: capeOnly ? Number(q.get('zoom') ?? CAPE_VIEW.zoom) : undefined,
      // (the opening's nearest view; `limits` below sets it by place)
      minDistance: Math.max(L, W) * (layout === 'b' ? 1.0 : 0.8),
      // section 12's lower angles: at 10 degrees the cape's faces and the sea read from every side (at 6 the sea
      // mirrors the pale horizon and reads as ice)
      minElevation: 10,
      // (the cape alone: the land's middle, half the tip's sea in from the slab's)
      target: capeOnly ? [-(meta.composition.seaBeyondCape?.tip ?? 0) / 2, CAPE_VIEW.y, 0] : [0, 35, 0],
      // The closest view that holds, by place (ISLANDS section 9; the core's round-two camera): on the erg down to a
      // dune's crest at a few metres; over the valley and the drawn hills (their relief is the survey's, transplanted)
      // about 45 m; on the measured cape what the 50 cm ground holds, about 35 m from the rock, 90 m from a cliff's
      // face; over open sea 60 m.
      limits: (x, z) => {
        const [xs] = worldToSlab(layout, L, W, x, z);
        const s = (a: number, b: number, v: number) => {
          const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
          return t * t * (3 - 2 * t);
        };
        // (the cape alone: the measured cape's 35 m everywhere, as t's has it past its cut)
        let d = 35;
        if (!capeOnly) {
          const ergTo = meta.composition.duneField!.toX + 30, capeFrom = meta.composition.capeMeasuredFromX;
          d = 6 + (45 - 6) * s(ergTo - 20, ergTo + 40, xs);
          d += (35 - d) * s(capeFrom - 40, capeFrom + 10, xs);
        }
        if (ctx0) {
          if (ctx0.heightAt(x, z) < -2) d = Math.max(d, 60);
          // a cliff is a 2 m heightfield stood on end: its face smears under about 90 m, so the camera stops there
          // (until the engine's finer detail windows land)
          const gx = (ctx0.heightAt(x + 3, z) - ctx0.heightAt(x - 3, z)) / 6, gz = (ctx0.heightAt(x, z + 3) - ctx0.heightAt(x, z - 3)) / 6;
          d = Math.max(d, 35 + 55 * s(0.8, 2.0, Math.hypot(gx, gz)));
        }
        return { minDistance: q.has('mind') ? Number(q.get('mind')) : d };
      },
      // low angles once close: a crest at eye height, the surf at the cliff foot
      close: { distance: 160, minElevation: 2 },
      clearance: 2.5,
      colliders: lighthouseColliders(),
    },
    // Under the dome the slab floats in the air with no plinth: the engine's plinth takes the air's colour below
    // (a pale blue rim round the slab, as High places found); ?plinth=1 puts it back.
    slab: {
      baseDepth: 85, ...(domed && q.get('plinth') !== '1' ? { plinth: false as const } : {}),
      // the cape alone's cut faces as the cape's limestone cut through (cut-faces.ts); ?faces=engine the engine's earth
      ...(capeOnly && q.get('faces') !== 'engine' ? { cutMaterial: (ctx: IslandContext) => createCapeCutFaces(ctx, faceTiles!) } : {}),
    },
    // The sea at the cape (the engine's solver; the manual, WATER, the domain and its open edges), layout t only;
    // on by default (`?sea=stand-in` for the old flat sheet; see engineSea). Layout t (and its cuts): world x = slab x - L/2, z = W/2 - slab z.
    // Slab x 130 to L (1440 on t), the whole depth: the cove at the wadi's mouth, the far edge's small cove and the cape end;
    // the -x side (slab x 130) stands 1.3 m or more over the sea along its length. (islands-core-3's lines.)
    water: engineSea ? {
      level: 0,
      // (from slab x 130 to the slab's end, the whole depth: [-590, -360, 720, 360] on t's 1440 x 720; its cuts are
      // shorter, the cells the same. The cape alone: the whole slab, at t's cells)
      domain: capeOnly ? [-L / 2, -W / 2, L / 2, W / 2] : [130 - L / 2, -W / 2, L / 2, W / 2],
      grid: [Math.round(((L - (capeOnly ? 0 : 130)) * 786) / 1310), Math.round((W * 432) / 720)], // 1.67 m cells; [1048, 576] is 1.25 m at about twice the cost
      // the sea runs on past the cut on three sides: back (-z, upwind), front (+z) and tip (+x); on the cape alone on
      // the fourth as well, where the cut's own side meets the sea beside the cape (the land there takes no swell:
      // the sponge acts only over still water)
      openEdges: capeOnly ? ['-x', '+x', '-z', '+z'] : ['-z', '+z', '+x'],
      // the sea as a box (Jack's complaint, October 15; the manual, WATER, the open sides): its surface
      // and cut walls stand to the slab's edge from every eye, where the open sides' fade took both into the sky from
      // a low eye and left the bare cut under a band of sky. ?waterbox=0 as before
      box: true,
      // and on the cape alone the sea runs on past it to the horizon (October 29: from his start view and through the
      // Enter's first seconds the box read as a blue slab with a ruled edge and a corner against the sky; the manual,
      // WATER, `far`): open water past the slab, out to the horizon, and no cut walls on its sides. ?farsea=0 the box
      far: capeOnly,
      // and its seabed, its swell and the solver itself carried on past the slab (film review #467, December 2: "a more
      // generous radius of real water"; water/past.ts). ?sea2=0 as before; a: the solver's sea wider, the far sheet as
      // it was; b: the far sheet alone, on the swell and the bed; ab: both. ?seamargin= metres past the -z, +x and +z
      // sides (one number, or three); the -x side is the land's cut
      past: capeOnly ? seaPast(q, W / Math.round((W * 432) / 720)) : undefined,
      // the record has wind only (ERA5, 6 April 2025 19:00 GMT: 18.9 mph from 283, gusts 25.7): a sea grown over a
      // 100 km fetch by JONSWAP's fetch laws (Hs 1.36 m, Tp 5.9 s; fully grown 1.53 m), from the wind's bearing
      swell: { height: 1.4, period: 6, from: 283 },
      // the wind sea carries only the young chop over it (13 km of fetch: Hs 0.56 m, peak 13 m), everywhere; the
      // solver's sea above is the grown part, with the cape's shelter, reflection and run-up
      wind: { speed: 18.9 * 0.44704, from: 283, fetch: 13000 }, // meta.json wind.formentor
      look: {
        // the Balearic sea over limestone: clearer than Australia's (red goes first, then green, blue last)
        absorption: [0.45, 0.075, 0.04],
        // (?blue=1: deeper toward his sea, 15 94 154 straight down from the brink in 1663 (the island 2 52 130 with this) and
        // D7500-008's navy 9 52 101 seen obliquely, where the sea is mostly the sky's reflection; lab ?seadeep=rrggbb)
        deep: deepBlue ? parseInt(q.get('seadeep') ?? '145a78', 16) : 0x1d4f7a,
        milk: 0xa4cbd0,
        // (the cliff's foot: by the metre the water rises against the face or breaks on the ledge, once a wave, and
        // gone in about a wave's half: his photograph 008 has a thin broken line at the foot and nothing more. The
        // rates held a standing wave's foot at 0.78 of white, 1.3 in half its cells; water/foam.ts RISE)
        foaming: { life: [3, 3], breaking: 3, impact: 2.5, swash: 0.9, drying: 30, rise: 0.4 },
      },
    } : undefined,
    descent: door.spec,

    detail: relief ? [relief] : undefined,
    // With the cape's window the engine draws the ground (its patches wearing this material); without it the island's
    // one mesh. The cape's warm bounce goes with the sun on its neighbours (cape-ground.ts): 1 1 1 at the island's day.
    // Set as the ground is drawn, so it follows a held descent too (a frame callback does not run while the island rests).
    groundMaterial: relief ? groundMaterial : undefined,
    ground: relief ? undefined : async (ctx) => {
      const material = await groundMaterial(ctx);
      const mesh = new THREE.Mesh(groundGeometry(ctx.heightfield!), material);
      mesh.name = 'sand to sea ground';
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = ctx.order.ground;
      mesh.onBeforeRender = daylight(ctx);
      return mesh;
    },

    build: (ctx) => {
      const hf = ctx.heightfield!;
      places.ctx = ctx;
      ctx0 = ctx;
      relShade?.attach(ctx);
      (globalThis as any).__relShade = relShade;
      drawnUp?.attach(ctx);
      (globalThis as any).__drawnUp = drawnUp;
      // the engine's patches wear the ground's material: the cape's daylight is set as they are drawn
      if (relief && groundMat) {
        const set = daylight(ctx);
        ctx.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === groundMat) {
            const before = o.onBeforeRender;
            o.onBeforeRender = function (...a) {
              before.apply(this, a);
              set();
            };
          }
        });
        // M6 (his review of November 7: "some sections still have weird texture", at -26.35,144.13,-212.20): a fine
        // woven pattern of light and shade in rows over the lit ground, there on the knob below the cliff. It is the
        // near shadow maps' acne, in the maps' own texel grid (gone with ?near=off; none in the albedo or the normal):
        // the ground takes the sun's shadow on its caster's own surface (cdlod.ts), and at the evening's low sun that
        // surface runs steeply through the map's depth, past the one texel of bias and the receiver plane's limit
        // (light.ts), so it shades itself texel by texel. Here the place the ground looks its shadow up is moved toward
        // the sun along the ray (so no shadow moves across the ground; only a caster within that distance of the ground
        // along the ray no longer shades it): 8 cm everywhere, which clears his view, rising to 20 cm where the sun
        // grazes the surface (within about 14 degrees of it; more detaches the long low shadows from their casters). Lab ?grazem=<m> ?grazen=<hi,lo> ?grazebase=<m>.
        // ?grazebias=old as before
        const rs = groundMat as unknown as { receivedShadowPositionNode: any };
        if (q.get('grazebias') !== 'old' && rs.receivedShadowPositionNode) {
          const toSun = uniform(ctx.sunDirection.clone());
          ctx.onFrame(() => { toSun.value.copy(ctx.sunDirection); });
          const gn = (q.get('grazen') ?? '0.3,0.06').split(',').map(Number);
          const grazed = smoothstep(gn[0], gn[1], dot(normalWorld, toSun));
          const lift = grazed.mul(Number(q.get('grazem') ?? 0.12)).add(Number(q.get('grazebase') ?? 0.08));
          rs.receivedShadowPositionNode = rs.receivedShadowPositionNode.add(toSun.mul(lift));
        }
      }
      // The island is shown once, whole (ISLANDS 12): the reveal waits for what the ground fills in after it is made
      // (his sand's exemplar, the ripples' directions), so their first sight neither pops nor builds anything.
      ctx.hold(Promise.all([(globalThis as any).__sandExemplarReady, groundFilled]));

      // the ground's height as a texture (row 0 the far edge), for the veil and the stand-in sea
      const htex = new THREE.DataTexture(hf.y, hf.nx, hf.nz, THREE.RedFormat, THREE.FloatType);
      htex.needsUpdate = true;
      ctx.onDispose(() => htex.dispose());
      const min: [number, number] = [-hf.width / 2, -hf.depth / 2];
      const size: [number, number] = [hf.width, hf.depth];

      // the veil off the crests: brinks inside the dune field only
      // (on the Tinfou cut the valley's terrace risers lie 20 m past the patch: no brinks are looked for there)
      // (none on the cape alone: no dunes)
      const plumes = capeOnly ? null : (() => {
        const duneEnd = meta.composition.duneField!.toX + (layout === 't' ? 20 : 70);
        const inDunes = (x: number, z: number) => worldToSlab(layout, L, W, x, z)[0] < duneEnd;
        const emitters = findBrinks(ctx.heightAt, [min[0] + 4, min[1] + 4], [-min[0] - 4, -min[1] - 4], windTo, 3, inDunes);
        const p = createCrestPlumes({
          emitters, count: Number(q.get('plumes') ?? 60000), windTo, windMs, noise: noiseTile!,
          sunDir: ctx.sunDirection.toArray() as [number, number, number], ground: { tex: htex, min, size },
        });
        p.renderOrder = ctx.order.afterWater;
        if (emitters.length) ctx.world.add(p);
        return p;
      })();
      if (q.has('veil') && plumes) plumes.plumeUniforms.amount.value = Number(q.get('veil'));
      if (q.has('blow') && sandUniforms) sandUniforms.blow.value = Number(q.get('blow'));
      if (q.has('ripple') && sandUniforms) sandUniforms.ripple.value = Number(q.get('ripple'));
      places.uniforms = { sand: sandUniforms, plumes: plumes?.plumeUniforms ?? null };

      // the lighthouse at OpenStreetMap's node, its group's origin where lighthouse.ts asks (LIGHTHOUSE.groupY, 188.2
      // m: everything inside it stands at its surveyed height less that); the lamp from its own frame
      const LH = LIGHTHOUSE as typeof LIGHTHOUSE & { groupY?: number; lampLocal?: THREE.Vector3; vantageLocal?: THREE.Vector3 };
      const GROUP_Y = LH.groupY ?? 210 - LIGHTHOUSE.lampHeight;
      const [lx, lz] = toWorld(meta.lighthouse.x, meta.lighthouse.z);
      // (the survey's crowns in the plan's frame, near the complex: a deck the old cut left out stays out round each)
      const planOf = new THREE.Object3D();
      planOf.position.set(lx, GROUP_Y - SEA, lz);
      planOf.rotation.y = ((up - 315) * Math.PI) / 180;
      planOf.updateMatrixWorld(true);
      const pv = new THREE.Vector3();
      // (with the ground's height under each, in the survey's metres, and none the trees leave out for a building: a bed
      // only round a plant that is drawn, at the deck's level; E14 round four)
      const crownsPlan = (capeTreesDoc?.crowns ?? []).map((c) => {
        const [wx, wz] = toWorld(c[0], c[1]);
        planOf.worldToLocal(pv.set(wx, 0, wz));
        return [pv.x, pv.z, c[3], ctx.heightAt(wx, wz) + SEA] as [number, number, number, number];
      }).filter(([x, z, r]) => Math.abs(x) < 60 && Math.abs(z) < 60 && (q.get('deckcut') === 'band' || !blocksBuilding([x, z], r)));
      const lh = createLighthouse(Math.max(3, GROUP_Y - SEA - ctx.heightAt(lx, lz) + 4), roadMesh ? roadOpenings(roadDoc) : {}, crownsPlan);
      lh.position.set(lx, GROUP_Y - SEA, lz);
      lh.rotation.y = ((up - 315) * Math.PI) / 180; // the model's +x is bearing 45, as layout A's world x is
      ctx.world.add(lh);
      lh.updateMatrixWorld(true);
      // the keeper's door lit from inside once the sun is down (his frame: pale blue, brighter than the wall)
      ctx.onFrame(() => {
        const el = (Math.asin(Math.max(-1, Math.min(1, ctx.sunDirection.y))) * 180) / Math.PI;
        const k = Math.min(1, Math.max(0, (3 - el) / 8));
        lh.doorGlow.value = k * k * (3 - 2 * k);
      });
      if (LH.lampLocal) places.lamp.copy(lh.localToWorld(LH.lampLocal.clone()));
      else places.lamp.set(lx, GROUP_Y - SEA + LIGHTHOUSE.lampHeight, lz);
      // lighthouse-plan.json's frame to the world and back (the group's own: x and z as made, a height in the survey's metres)
      const v3 = new THREE.Vector3();
      const fromPlan = (px: number, h: number, pz: number): [number, number, number] => lh.localToWorld(v3.set(px, h - GROUP_Y, pz)).toArray() as [number, number, number];
      const toPlan = (x: number, z: number): [number, number] => { lh.worldToLocal(v3.set(x, 0, z)); return [v3.x, v3.z]; };
      /** the cape's life (life.ts), made with the road below; the trees keep out of its parked cars */
      let life: CapeLife | null = null;

      // the cape's pines and the maquis' shrubs near the camera, where the real place has them (cape-trees.ts)
      if (capeSheets && !q.has('notrees')) {
        const sheets = capeSheets;
        // (held: the trees are in the scene when the engine compiles it, so their pipelines are made before the reveal,
        // not the first time the camera comes near the cape: 92 pipelines and a 117 ms frame on the core's zoom)
        ctx.hold((capeTreesDoc ? Promise.resolve(capeTreesDoc) : fetch(`${dir}/${sheets.meta.trees.file}`).then((r) => (r.ok ? r.json() : null))).then((doc) => {
          if (!doc || !places.ctx) return;
          const wf = meta.wind.formentor ?? meta.wind.dunes;
          const w = bearingToWorld(wf.towardDeg, 0, up);
          // none in the lighthouse's walls (Jack, November 5: "There's a tree poking through the side of the lighthouse
          // ... Front right corner": the survey's crowns at the house's south-west face and its corner, and the kiosk's
          // roof read as a crown) nor in a parked car (life.ts)
          const crowns = (doc.crowns as number[][]).filter((c) => {
            const [wx, wz] = toWorld(c[0], c[1]);
            // (nor up through the terraces' asphalt and flags: E14, night of November 6-7; ?deckcut=old as before)
            // (one whose ground is a bed in the paving keeps it: only a crown with paving all round goes)
            if (q.get('deckcut') !== 'old') {
              const [px, pz] = toPlan(wx, wz), rr = 0.6 * c[3];
              if ([[0, 0], [rr, 0], [-rr, 0], [0, rr], [0, -rr]].every(([dx, dz]) => lh.pavedAt(px + dx, pz + dz))) return false;
            }
            return !(life ? life.blocks(wx, wz, c[3]) : blocksBuilding(toPlan(wx, wz), c[3]));
          }).concat(capeOnly && LEDGE_ON ? ledgeCrowns((x, z) => worldToSlab(layout, L, W, x, z)) : []);
          // (and the goats' ledge's shrubs and small pines, above, and its grass: goats-ledge.ts)
          const trees = createCapeTrees({
            crowns, toWorld, heightAt: ctx.heightAt, noise: noiseTile!, windTo: [w[0], w[2]], windMs: wf.mph * 0.44704,
            // (no maquis plant on the terraces' asphalt and flags: E14's restored decks, night of November 6-7;
            // ?maquispave=old as before)
            keepPlant: q.get('deckcut') === 'old' || q.get('maquispave') === 'old' ? undefined : (px: number, pz: number) => { const [a, b] = toPlan(px, pz); return !lh.pavedAt(a, b); },
            reach: q.has('reach') ? Number(q.get('reach')) : undefined, ctx,
            // (and the grass in its brink's rubble, brinkTufts, ?brink=old none; its life carried up the slope toward his
            // tripod, slopeTufts, ?slopelife=old none: goats-ledge.ts)
            extraPlants: capeOnly && LEDGE_ON ? ledgeTufts().concat(BRINK_ON ? brinkTufts() : [], SLOPE_LIFE_ON ? slopeTufts(ctx.heightAt) : []) : undefined,
          });
          trees.renderOrder = ctx.order.ground;
          ctx.world.add(trees);
          ctx.shadows.invalidate();
          ctx.onFrame((_dt, t) => trees.update(ctx.camera, t));
          ctx.requestFrame();
        }).catch((e) => console.warn('sand to sea: the cape\'s trees did not load', e)));
      }

      // where he stood (a check, where the lighthouse's own solve is given: below). The long exposure's own geometry (its sea horizon crosses the house 2.9 m above the terrace,
      // 346 m away) puts the lens 5.6 m above the house's floor. On the 50 cm survey that is 178.6 m, and the phone's
      // fix on the tripod frame lies on the knoll's slope at 183.3 m, so the lens stood a little down the slope from
      // the fix: from the fix towards the lighthouse, the first ground that carries a tripod (1.5 m) at that height.
      // (On the 5 m model the floor was 188.2 and the walk went the other way, up towards the hilltop. Derived either
      // way; the choices page asks him.)
      const EYE_Y = TERRACE_Y + 5.6;
      const fix = toWorld(meta.vantage.x, meta.vantage.z);
      let [vx, vz] = fix;
      const fixY = ctx.heightAt(fix[0], fix[1]) + 1.5;
      const top = meta.vantage.hilltop ? toWorld(meta.vantage.hilltop.x, meta.vantage.hilltop.z) : null;
      const goal = fixY > EYE_Y ? [lx, lz] : top;
      let walked = 0;
      if (goal && Math.abs(fixY - EYE_Y) > 0.25) {
        const d = Math.hypot(goal[0] - fix[0], goal[1] - fix[1]);
        for (let step = 0; step <= Math.min(d, 60); step += 0.5) {
          const x = fix[0] + ((goal[0] - fix[0]) / d) * step, z = fix[1] + ((goal[1] - fix[1]) / d) * step;
          vx = x; vz = z; walked = step;
          const y = ctx.heightAt(x, z) + 1.5;
          if (fixY > EYE_Y ? y <= EYE_Y : y >= EYE_Y) break;
        }
      }
      places.vantageWalk = { eyeY: EYE_Y, fixGroundY: fixY - 1.5, toward: !goal || walked === 0 ? 'none' : fixY > EYE_Y ? 'lighthouse' : 'hilltop', metres: walked };
      places.vantage.set(vx, ctx.heightAt(vx, vz) + 1.5, vz);
      // The lighthouse's builder solved his vantage from the frame's light trails on the road (lighthouse-plan.json:
      // eye 178.76 m, 12 m north of the fix, the frame's centre at bearing 47.5 and 0.5 degrees down): where it is
      // given it is used, and the walk above stays as the check (it lands within a few metres and 0.2 m of it).
      if (LH.vantageLocal) {
        const solved = lh.localToWorld(LH.vantageLocal.clone());
        places.vantageWalk = { ...places.vantageWalk!, solvedApartM: Math.hypot(solved.x - vx, solved.z - vz), solvedEyeY: solved.y };
        places.vantage.copy(solved);
      }

      let toBackdrop: { value: number } | null = ctx.water?.toBackdrop ?? null;
      if (!engineSea) {
        // STAND-IN: the sea as a flat sheet, clear over the shallows and blue with depth, until the engine's water
        // (matt on purpose: a flat sheet with a mirror's gloss throws one blown glare at the low sun)
        const sea = new THREE.MeshPhysicalNodeMaterial({ transparent: true, roughness: 0.55, metalness: 0 });
        const bed = texture(htex, vec2(positionWorld.x, positionWorld.z).sub(vec2(...min)).div(vec2(...size))).r;
        const depth = bed.negate();
        const murk = float(1).sub(depth.mul(-0.11).exp()); // Beer-Lambert, by eye
        // Through the descent it goes over to what stands behind it outside the slab (the sky dome along the same ray,
        // or with none the void), so the slab's square edge never shows when the dusk's sea comes in round it
        // (descent-seam.ts, `standInSea`).
        const toBackdropU = uniform(0);
        toBackdrop = toBackdropU;
        sea.colorNode = mix(mix(vec3(0.07, 0.42, 0.44), vec3(0.008, 0.07, 0.19), smoothstep(0.0, 1.0, murk)), vec3(0, 0, 0), toBackdropU);
        // (behind it: the dome along the same ray; with no dome, the engine's void at the same pixel of the window, which
        // is made after `build`, so it is taken on the first frame)
        if (ctx.def.sky) sea.emissiveNode = ctx.sky.at(positionWorld.sub(cameraPosition).normalize()).mul(toBackdropU);
        else {
          const off = ctx.onFrame(() => {
            off();
            if (!ctx.scene.backgroundNode) return;
            sea.emissiveNode = (ctx.scene.backgroundNode as any).mul(toBackdropU);
            sea.needsUpdate = true;
          });
        }
        sea.specularIntensityNode = float(0.25).mul(toBackdropU.oneMinus());
        sea.opacityNode = mix(smoothstep(0.0, 0.35, depth).mul(mix(float(0.55), float(0.97), murk)), float(1), toBackdropU);
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(hf.width, hf.depth).rotateX(-Math.PI / 2), sea);
        sheet.name = 'sea (stand-in)';
        sheet.renderOrder = ctx.order.water;
        sheet.receiveShadow = true;
        ctx.world.add(sheet);
      }

      // Under the dome: its light on everything at DAY.env of the dome as shown (the descent takes it down with the sun),
      // and the haze through a share the descent can take away as its dusk comes in, so the far cape does not keep the
      // day's blue into the night.
      const hazeDay = uniform(1);
      if (domed) {
        ctx.scene.environmentIntensity = ENV;
        const engineFog = ctx.scene.fogNode as any;
        if (engineFog) {
          ctx.scene.fogNode = Fn(() => vec4(mix(output.rgb, engineFog.rgb, hazeDay), output.a))();
          ctx.onDispose(() => { ctx.scene.environmentIntensity = 1; });
        }
      }

      // For looking at the sand beside his photograph only (?sky=1): the photographs' own sky round the camera (pale
      // sage overhead, nearly white low down and towards the sun) and their dust in the air, which takes the far
      // dunes towards that white, drawn over the day's dome; the light is the dome's.
      if (q.has('sky') && q.get('sky') !== 'void') {
        const sd = ctx.sunDirection;
        const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
        const d = positionWorld.sub(cameraPosition).normalize();
        const upness = smoothstep(-0.02, 0.6, d.y);
        const toSun = smoothstep(0.3, 1.0, d.dot(vec3(sd.x, 0, sd.z).normalize()));
        // (scene values that come out of the engine's filmic curve as the photographs' sky: 198 209 200 overhead,
        // 244 248 249 low down)
        dome.colorNode = mix(mix(vec3(2.3, 2.6, 2.45), vec3(0.8, 1.0, 0.86), upness), vec3(3.2, 3.4, 3.4), toSun.mul(0.7));
        const sky = new THREE.Mesh(new THREE.SphereGeometry(ctx.camera.far * 0.7, 48, 24), dome);
        sky.renderOrder = -10;
        sky.frustumCulled = false;
        ctx.world.add(sky);
        ctx.onFrame(() => sky.position.copy(ctx.camera.position));
        ctx.scene.fogNode = fog(color(0xf3d7a8), densityFogFactor(float(Number(q.get('haze') ?? 0.00055))));
        ctx.onDispose(() => { ctx.scene.fogNode = null; });
      }

      // the one toy, behind its switch: a click on the dunes plants a thumper (worm.ts)
      if (forWorm) {
        places.worm = createWormToy({
          ctx, layout: orientation(layout), L, W, duneToX: meta.composition.duneField!.toX, toWorld, groundMaterial: forWorm.material,
          normal: forWorm.normal, ripples: forWorm.ripples, noise: noiseTile!, windTo, windMs, ground: { tex: htex, min, size }, q,
        });
      }

      const road = roadMesh ? createRoad({ ctx, doc: roadDoc, metaRoads: meta.roads ?? [], toWorld }) : null;
      if (road) ctx.world.add(road.group);
      // the traffic, the cyclist, the parked cars and the people at the lighthouse (life.ts; Jack, November 5)
      if (capeOnly && road?.trails[0]) life = createCapeLife({ ctx, road: road.trails[0], doc: roadDoc, fromPlan, toPlan, sea: SEA, beds: lh.beds, exposed: lh.exposed });
      // the gulls on the updraft along the windward cliffs, one over the lighthouse (../touches/gulls.ts; ?gulls=on|<n> until Jack's look);
      // and three more since November 6 (Jack, November 5: "Maybe if we could add a couple more birds"), placed apart
      // from the five so those fly as the intro film recorded them, and dissolving in with the life after its hand-over
      if (capeOnly) {
        const wf = meta.wind.formentor ?? meta.wind.dunes, w = bearingToWorld(wf.towardDeg, 0, up), sv = meta.lighthouse.survey;
        const tower: [number, number] = sv ? [sv.towerWorld[0], sv.towerWorld[2]] : [lx, lz];
        createGulls(ctx, {
          species: YELLOW_LEGGED, count: 5, extra: { count: 3, ...(life ? { fade: life.fade } : {}) }, coast: { from: [-370, -215], to: [265, -178], seaward: [0, -1] },
          wind: { toward: [w[0], w[2]], speed: wf.mph * 0.44704 }, over: tower,
          obstacles: [{ x: tower[0], z: tower[1], r: 11, top: (sv ? sv.towerTopY : TERRACE_Y + LIGHTHOUSE.lampHeight + 3) - SEA }],
        });
      }
      // the door: the camera down to the hill as night falls, the dark (arrival.ts); the old lab switch plays the same
      const seam = {
        ctx, vantage: places.vantage, lamp: places.lamp, lampGlow: lh.lamp, exposed: lh.exposed, dusk: meta.sun.formentorDusk, upBearing: up,
        sand: sandUniforms, plumes: plumes?.plumeUniforms ?? null, ...(toBackdrop ? { standInSea: { toBackdrop } } : {}),
        dome: domed ? { env: ENV, haze: hazeDay } : null,
        // THE TRAIL CAR (life.ts; Jack's review of November 7): its lamps draw the long exposure (`?trail=old`: as before)
        trailCar: life?.trail ?? null,
        roads: road?.trails ?? (meta.roads ?? []).filter((r) => r.measured).map((r) => r.points.map(([xs, zs, y]) => {
          const [wx, wz] = toWorld(xs, zs);
          return [wx, y, wz] as [number, number, number];
        })),
      };
      door.attach(seam);
      // Jack's ledge (jack-ledge.ts): level rock under his feet and his tripod, when he is on the island
      // (in the island's own ground, its sheets read at the same place, all but the normal sheet: a bed's level top lit
      // as level; the engine's patches' material has the engine's positionNode, so the ledge has its own)
      const ledgeGround = groundOpts ? () => {
        const flat = new THREE.DataTexture(new Uint8Array([128, 255, 128, 255]), 1, 1);
        flat.needsUpdate = true;
        ctx.onDispose(() => flat.dispose());
        return createGroundMaterial({ ...groundOpts!, normal: flat });
      } : null;
      // the goats' ledge on the north cliff, 60 m under his tripod (goats-ledge.ts; November 7): its rocks, the heaps of
      // rounded limestone on its brink (?brink=old none) and its two goats where his photograph has them (goats.ts;
      // ?goats=0 none)
      if (capeOnly && LEDGE_ON) {
        ctx.world.add(createLedgeRocks(ctx, noiseTile));
        if (BRINK_ON) ctx.world.add(createBrinkRubble(ctx, noiseTile));
        const goats = createGoats(ctx, { goats: LEDGE_GOATS });
        if (goats) ctx.world.add(goats.group);
      }
      const jackLedge = createJackLedge(ctx, door.spec as { position: [number, number, number]; target: [number, number, number] }, ledgeGround);
      if (jackLedge) {
        ctx.world.add(jackLedge.mesh);
        // (its ground's uniforms follow the patches' as the descent moves the sun and the clock runs)
        const own = (jackLedge.mesh.material as { sandUniforms?: Record<string, { value: any }> }).sandUniforms;
        if (own && sandUniforms) {
          jackLedge.mesh.onBeforeRender = () => {
            for (const [k, u] of Object.entries(sandUniforms as Record<string, { value: any }>)) {
              const v = own[k];
              if (!v) continue;
              if (v.value?.copy) v.value.copy(u.value);
              else v.value = u.value;
            }
          };
        }
      }
      // (?rock2=1: his outcrop and the cut face between the hairpins as a shell of his light and shade, rock2.ts)
      if (rock2 && faceTiles?.cc0) void createRock2Shell(ctx, dir, { stone: faceTiles.stone, tone: faceTiles.tone });
      // The scree (scree.ts; M9, his review of November 7): broken limestone in aprons at the foot of the crags and the
      // road's cuts and loose over the bare ground, as stones, near the eye. ?scree=0: none, as before
      if (capeOnly && relief && capeSheets && q.get('scree') !== '0') {
        const sheets = capeSheets as CapeSheets;
        const lhR = 140;
        const scree = createScree({
          ctx, window: relief.name, dir, sheet: sheets.meta.rect, toneCell: sheets.meta.tones.cell, L, W,
          road: roadDoc?.roads?.map((r: { points: number[][] }) => r.points) ?? [], noise: noiseTile!, q,
          bed: SCREE_BED ? screeBed(sheets) : null,
          grit: SCREE_GRIT ? screeGrit(sheets) : null,
          // the ground's own stone pair, one texture each (they were fetched, decoded and uploaded a second time here:
          // BASELINE.md section 7)
          stoneTiles: faceTiles?.cc0 ? { stone: faceTiles.stone, tone: faceTiles.tone } : null,
          // (none under his feet and his tripod: his ledge's beds stand there)
          keepOut: [[places.vantage.x, places.vantage.z, 6]],
          // the lichened stones round the goats' ledge and up the slope toward his tripod (goats-ledge.ts; ?slopelife=old
          // as before. The goats' brink's rubble, laid here until the night of November 7, is its own: createBrinkRubble)
          extra: withRock2(capeOnly && SLOPE_LIFE_ON ? slopeStones() : undefined, capeOnly ? rock2 : null),
          keep: (x, z, r) => {
            if ((x - lx) ** 2 + (z - lz) ** 2 > lhR * lhR) return true;
            const [px, pz] = toPlan(x, z);
            if (lh.pavedAt(px, pz) || lh.pavedAt(px + r, pz) || lh.pavedAt(px - r, pz) || lh.pavedAt(px, pz + r) || lh.pavedAt(px, pz - r)) return false;
            return !(life ? life.blocks(x, z, r + 0.3) : blocksBuilding([px, pz], r + 0.3));
          },
        });
        for (const m of scree.meshes) ctx.world.add(m);
        ctx.onFrame(() => scree.update(ctx.camera));
        (globalThis as any).__scree = scree;
      }
      if (q.has('arrive') || q.has('arriveAt')) places.arrival = createArrival(seam);

      // the clock: `?t=` holds it (a capture wants the same frame twice)
      const held = q.has('t') ? Number(q.get('t')) : null;
      const clock = uniform(0);
      ctx.onFrame((_dt, t) => {
        const now = held ?? t;
        clock.value = now;
        if (sandUniforms) sandUniforms.time.value = now;
        if (plumes) plumes.plumeUniforms.time.value = now;
      });
      addVisit(ctx); // "Where I stood": the label over him, the visit to his eye (touches/visit.ts)
    },
  };
  return { def, places };
}
