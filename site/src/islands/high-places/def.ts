// High places on the island engine (site/src/islands, manual in types.ts): the Hallstatt bowl at dawn on
// 28 April 2025. The ground is this island's own (the laser survey's bare earth under the forest and the town);
// the engine hangs the skirts and the plinth from the same heights file and carries the camera, the void and the
// governor. The sun is driven here from the morning's record, 06:00 to 08:30 CEST, out and back.
//
// Cuts for Jack to choose between (pipeline/island_high_places.py, cut.ts): `bowl-village` (the default from round
// three: the morning's bowl, trimmed on the lake side, with the village inlaid at its own 1 m), `village` (the old town),
// `village-wide` (the village with the wall 650 m back), `capped` (the bowl planed off at 760 m), and the earlier
// `bowl`, `town`, `lake`. `?cut=` picks one; `?cap=<m>` caps any cut.
// The lake is the engine's still water with its mirror (water/, the manual's WATER; `?lake=standin` puts round
// one's stand-in back, water-standin.ts, for comparing). Stand-ins on this island, by name: the lake's bed, which
// trees are broadleaved, and the high snow are drawn (site/src/islands/SOURCES.md).
import * as THREE from 'three/webgpu';
import type { CameraCollider, IslandContext, IslandDef } from '../types';
import { BASE, cutFrom, loadCut, type Cut, type CutName } from './cut';
import { createCutFaces } from './cut-faces';
import { cropFov, highPlacesDescent, tripodCamera } from './descent';
import { createCanopy, createGround, groundNormalsReady, layCrowns, UNDER_LAYER } from './ground';
import { createWatersEdge, isBoathouse } from './boathouses';
import { createHeroes } from './heroes';
import { createFerries, createWake } from './ferry';
import { createFunicular, funicularMode, FUNICULAR_OSM } from './funicular';
import { createSummit, summitOn, SUMMIT_OSM } from './summit';
import { createFarShore, type FarShore } from './far-shore';
import { createLakefront, isModelled } from './lakefront';
import { createMaria } from './maria';
import { COVER_MIN, createEnv, SPAN_MIN, type Env } from './light';
import { townTable, type TownSky } from './town-light';
import { createJackLanding } from './jack-landing';
import { createMist, type Mist } from './mist';
import { createNearField, inNearField, setNearFabric } from './near-field';
import { createTown } from './town';
import { houseHeights } from './town-shadow';
import { createWaterStair } from './water-stair';
import { createLaneRail } from './lane-rail';
import { createLaneStairs } from './lane-stairs';
import { createStreetMesh } from './street-mesh';
import { createTrees, forestRise, type Trees } from './trees';
import { createForest, FOREST_LAYER } from './forest';
import { createLake, createWaterWall } from './water-standin';
import { addVisit } from '../touches/visit';
import { DEV_TOOLS } from '../../lib/devtools';
import { carryOnReload } from '../../review/live';

export interface HighPlacesPlaces {
  cut: Cut;
  env: Env;
  ctx: IslandContext | null;
  minute(): number;
  /** hold the morning at a minute after 06:00 */
  setMinute(m: number, hold?: boolean): void;
  label(): string;
  /** the arrival's cover: 0 the morning's own mist, 1 the window is mist */
  setArrive(p: number): void;
  /** the arrival's forest: 0 as the camera's tilt has it, 1 its trees standing whatever the tilt */
  setStand(k: number): void;
  /** how far the islands page will pull the opening back (frame.ts): the lab page opens there too; 1 for a cut it fits */
  pagePull: number;
  /** the tripod's view: with no point, the descent's last frame (descent.ts, fit A) at this window, so the lab's
   *  ?view=vantage shows the line-up without the flight; from a map point (metres east and north of the origin),
   *  round one's lens turned to the Evangelical tower. Position, target, the lens's height in degrees, roll. */
  tripod(e?: number, n?: number): { position: [number, number, number]; target: [number, number, number]; fov: number; roll?: number };
}

/** Replayed minutes per real second: the morning in about a minute and a half, slower round the stack's minute. */
const RATE = 1.9;

/** The orbit each cut opens on, and the closest view that holds on it (ISLANDS.md, section 9). */
interface CutCamera {
  azimuth: number; elevation: number; distance: number; target: [number, number, number]; minDistance: number; minElevation: number;
  limits?: (x: number, z: number) => { minDistance?: number; minElevation?: number };
  close?: { distance: number; minElevation: number };
  /** the farthest the zoom goes (the engine's default: 1.7 of the opening distance) */
  maxDistance?: number;
}

/**
 * The villages' closest view by where the orbit's centre is (the engine's camera.limits), judged at 1:1 on
 * 8 October 2026 before round two's house kit: over the lakefront row (its 36 modelled houses, with their windows,
 * shutters and galleries, and Maria am Berg above them) the houses hold to 250 m, their walls and galleries crisp,
 * the paving and the grass soft; over the rest of the town the survey-fitted houses hold to 400 m (nearer, their
 * walls read as flat paint); the forest's cards and the lake look the same at 400 m as at 600, so 400 there too.
 * Eased across `band` metres outside the row, so a pan or a zoom along the shore never jumps.
 */
const NEAREST = { row: 250, elsewhere: 400, band: 100 };
/** Lower angles once close: from the lake at 5 degrees and 250 to 300 m the town stands over its reflection as in his
 *  photograph (judged at 1:1); the default 12 holds farther out, where a low camera sees mostly the slab's sides. */
const CLOSE = { distance: 450, minElevation: 5 };
/** The lakefront row in the island's map (metres east and north): the modelled houses' centroids and 6 to 8 m. */
const ROW_MAP = { e0: -52, n0: -22, e1: 42, n1: 222 };
const smooth01 = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
function villageNearest(cut: Cut, x: number, z: number): number {
  const [e, n] = cut.toMap(x, z);
  const out = Math.hypot(Math.max(ROW_MAP.e0 - e, 0, e - ROW_MAP.e1), Math.max(ROW_MAP.n0 - n, 0, n - ROW_MAP.n1));
  return NEAREST.row + (NEAREST.elsewhere - NEAREST.row) * smooth01(out / NEAREST.band);
}

/** The bowl-village's opening as the islands page shows it: azimuth, elevation, metres from the orbit's centre (world). */
const OPEN = { azimuth: -5, elevation: 34, distance: 2300, east: -250, north: -30, up: 170 };
/** How far the islands page pulls back an island whose slab cannot clear its words (page/frame.ts, MOST). */
export const PAGE_PULL = 1.6;
/** The village's extent in the island's map (pipeline VILLAGE_EXTENT: north from, to; east from, to). */
const VILLAGE_MAP = { n0: -250, n1: 330, e0: -360, e1: 200 };
/** The bowl's closest view outside the village, eased in from the village's own across `band` metres outside the
 *  village's extent. Judged at 1:1 (8 October, night): Lahn's houses on the 2 m ground hold at 500 m (at 350 the
 *  ground under them is soft beside the village's 1 m), the forest's cards and the rock on the wall at 500 too. */
const BOWL_NEAREST = { elsewhere: 500, band: 200 };
/** Lower angles on the bowl: within 800 m of the orbit's centre the elevation may go down to 2 degrees (eased in
 *  from 1,280 m), so that from the lake the houses stand over their reflections (Jack's screenshot 11 was at the
 *  old floor of 12); the camera keeps its 12 m over the water. */
const BOWL_CLOSE = { distance: 800, minElevation: 2 };
function bowlNearest(cut: Cut, x: number, z: number): number {
  const [e, n] = cut.toMap(x, z);
  const out = Math.hypot(Math.max(VILLAGE_MAP.e0 - e, 0, e - VILLAGE_MAP.e1), Math.max(VILLAGE_MAP.n0 - n, 0, n - VILLAGE_MAP.n1));
  const v = villageNearest(cut, x, z);
  return v + (BOWL_NEAREST.elsewhere - v) * smooth01(out / BOWL_NEAREST.band);
}

function cutCamera(cut: Cut, q: URLSearchParams = new URLSearchParams()): CutCamera {
  const size = Math.max(cut.W, cut.D);
  // night one's orbit: from the lake's north-east, the slab's whole box in the window
  const wide: CutCamera = {
    azimuth: 24, elevation: 33, distance: size * 1.85, target: [0, cut.top * 0.22, 0],
    // Bowl: a house is a dozen pixels and a crown two or three texels at the nearest; under 12 degrees the far wall's
    // trees are plain shapes seen large. Town: nearer than this the houses' walls are flat paint; lower, the plain
    // trees stand. Widen each as its detail lands.
    minDistance: size * (cut.name === 'town' ? 1.25 : 0.9),
    minElevation: cut.name === 'town' ? 27 : cut.name === 'lake' ? 16 : 12,
  };
  if (cut.name === 'village-wide') {
    // The wider village (E1): the town across the water from the lake (the camera east by north of it, looking west
    // by south), low, as his stack photograph is; the town in the window's lower third and the wall rising behind it
    // to the slab's cut edge, the lake under it giving them back. The orbit turns about a point 130 m over the
    // church. Checked at 2000 x 1200 CSS px on the lab page: the lakefront from the church to the tripod spot 523 px,
    // the Evangelical tower 101 px (its helm 56), water 0.28 of the slab's top in the window. The closest view by
    // place is the village's (villageNearest; E1 held the whole cut at 600 m).
    const [cx, cz] = cut.fromMap(28.8, 46.1);
    return {
      ...wide, azimuth: 15, elevation: 15, distance: 870, target: [cx, 130, cz], minDistance: NEAREST.elsewhere, minElevation: 12,
      limits: (x, z) => ({ minDistance: villageNearest(cut, x, z) }), close: CLOSE,
    };
  }
  // capped: night one's orbit a little farther out, so the base's near corner stays in the window through a whole turn
  // on the islands page (at 1.85 it ran off the bottom at azimuths 114 and 294; the page clears only its words)
  if (cut.name === 'capped') return { ...wide, distance: size * 2.05 };
  if (cut.name === 'bowl-village') {
    // The bowl with the village inlaid (round three's default). It opens on the town and its church as the village did
    // (Jack liked opening on the church): from the lake east by south, the town across the
    // window's lower third, the bowl's walls rising behind it to the top edge, the road down the lake leaving to the
    // left and the lake a band along the bottom. The orbit turns about a point on the slope 250 m behind the church.
    // The islands page cannot fit a slab this large under its words at any distance, so it pulls every opening back
    // by its most, 1.6 (page/frame.ts); OPEN.distance is chosen for what the page shows (2,300 m), and the lab page
    // opens there too (lab-page.ts). `?open=whole` opens on the whole slab instead (night one's orbit).
    const near = {
      ...wide, azimuth: OPEN.azimuth, elevation: OPEN.elevation, distance: Number(q.get('opendist') ?? OPEN.distance / PAGE_PULL),
      target: [...(([x, z]) => [x, OPEN.up, z])(cut.fromMap(OPEN.east, OPEN.north))] as [number, number, number],
      minDistance: NEAREST.row, minElevation: 12,
      limits: (x: number, z: number) => ({ minDistance: bowlNearest(cut, x, z) }), close: BOWL_CLOSE,
      // out to the whole bowl in the window and a little more
      maxDistance: wide.distance * 1.15,
    };
    return q.get('open') === 'whole' ? { ...near, azimuth: wide.azimuth, elevation: wide.elevation, distance: wide.distance, target: wide.target } : near;
  }
  if (cut.name !== 'village') return wide;
  // The village: the old town from the lake side (the camera east by south, square to the lakefront's run), the
  // wall rising behind it to the slab's cut edge. The orbit turns about the slab's centre 93 m up, the height that
  // seats the slab lowest under the islands page's words; 1,680 m is the least distance at which the whole slab
  // stays inside the window (18 px clear of its edges) and clear of every word through a full turn at 35 degrees,
  // so the page's pull-back is 1.0. Measured on the page at 2000 x 1200 CSS px: the houses across 794 px (752 at
  // azimuth 0, 648 at 15), the Evangelical spire 25.5 px (the tower 46.5), water 0.25 of the slab's top. At 40
  // degrees the least distance is 1,715 m and the spire 23 px; at 45, 1,771 m.
  return {
    ...wide, azimuth: -10, elevation: 35, distance: 1680, target: [0, 93, 0], minDistance: NEAREST.elsewhere, minElevation: 12,
    limits: (x, z) => ({ minDistance: villageNearest(cut, x, z) }), close: CLOSE,
  };
}

export async function loadHighPlaces(asked?: CutName, q = new URLSearchParams(location.search)) {
  // the address's ?cut= when it names one, else the caller's, else the island's default (the village)
  const name = cutFrom(q, asked);
  // (the town's view all round, for its light: town-light.ts; small, fetched beside the cut)
  const townSky = name === 'bowl-village' && q.get('townlight') !== 'old'
    ? fetch(`${BASE}/${name}/town-sky.json`).then((r) => (r.ok ? (r.json() as Promise<TownSky>) : null)).catch(() => null)
    : Promise.resolve(null);
  const cut = await loadCut(name, q);
  const env = createEnv(cut);
  let minute = q.has('minute') ? Number(q.get('minute')) : COVER_MIN;
  let hold = q.has('hold');
  let dir = 1;
  env.setMinute(minute);
  const v = cut.doc.places.vantage;
  // Jack's review switchboard (review/live.ts): a reload into the same view keeps the morning at its minute, held there
  // (?hold), so a change and its before are lit alike, while this island is the one mounted
  carryOnReload(() => {
    const on = (window as unknown as { __island?: { handle?: { ctx?: unknown } | null } }).__island?.handle?.ctx;
    return on && on === places.ctx ? { minute: minute.toFixed(1), hold: '1' } : {};
  });
  const places: HighPlacesPlaces = {
    cut, env, ctx: null,
    pagePull: name === 'bowl-village' && q.get('open') !== 'whole' && !q.has('opendist') ? PAGE_PULL : 1,
    minute: () => minute,
    setMinute(m, h = true) { minute = m; hold = h; env.setMinute(m); },
    label: () => env.label(),
    setArrive: (p) => mist?.setArrive(p),
    setStand: (k) => trees?.stand(k),
    tripod(e, n) {
      if (e === undefined || n === undefined) {
        // the cut's last frame: his photograph's crop at this window's aspect (object-fit: cover), about its middle
        // (fit A's principal point is 0.1 px off it at the 2200 rendition)
        const aspect = places.ctx?.camera.aspect ?? innerWidth / Math.max(1, innerHeight);
        return { ...tripodCamera(cut), fov: cropFov(aspect) };
      }
      const [x, z] = cut.fromMap(e, n);
      // the lens is turned so the Evangelical tower stands where it does in the frame, 0.85 degrees right of centre
      const [tx, tz] = cut.fromMap(10.0, 64.9);
      const a = Math.atan2(tx - x, -(tz - z)) - THREE.MathUtils.degToRad(0.85);
      const t = Math.tan(THREE.MathUtils.degToRad(v.pitch_deg));
  return { position: [x, v.eye_m, z], target: [x + Math.sin(a) * 200, v.eye_m + t * 200, z - Math.cos(a) * 200], fov: v.fov_v_deg };
    },
  };
  const size = Math.max(cut.W, cut.D);
  const view = cutCamera(cut, q);
  const nearOn = name !== 'lake' && q.get('near') !== '0';
  // round one's lake (three's planar reflector over a flat colour), kept behind a switch for comparing
  const standin = q.get('lake') === 'standin';
  // the still water's cells: 1 m on the village (the core's tested grid, 580 x 560), coarser on the wider cuts, about
  // 600 a side. The engine wants them square, so the cell divides both sides: the sides' common divisor (whole
  // metres) split into the fewest parts that bring a cell to size / 600 or under (the bowl and bowl-village: 6.25 m,
  // 608 x 432 and 608 x 384). At 6.25 m the water's lit draw shows blue patches over dry hollows of the slope above
  // the town (the engine's: CORE-REQUESTS, October 8, night); 3.125 m (`?wcell=3.125`) leaves a few small ones but
  // cost about 20 ms a frame more at 4000 x 2400 with the mirror on (8 October, a shared GPU).
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const common = gcd(Math.round(cut.W), Math.round(cut.D));
  const cell = q.has('wcell') ? Number(q.get('wcell')) : Math.max(1, common / Math.ceil(common / Math.max(1, size / 600)));
  let trees: Trees | null = null;
  let canopy: THREE.Object3D | null = null;
  let mist: Mist | null = null;
  let farShore: FarShore | null = null;
  const keepOpenFade = q.get('openfade') === 'far';

  // the crossing ferry's wake, made before the def so the surface finds its hook (ferry.ts; null unless ?ferry=on)
  const wake = createWake(q, env);
  const def: IslandDef = {
    id: 'high-places',
    heights: { bin: `${BASE}/${name}/heights.bin`, meta: cut.doc as any },
    datum: 0,
    // the page's depth scheme (reversed-z: the engine's mirror is built for it, and depth adds no static, 0.04% at
    // 75 degrees and 2,600 m); only the stand-in lake needs the ordinary range (three's reflector clips with an
    // oblique near plane). `?depth=` overrides.
    depth: (q.get('depth') as IslandDef['depth']) ?? (standin ? 'standard' : undefined),
    light: { exposure: Number(q.get('exp') ?? 0.92) },
    // The sky (ISLANDS 11, call 33; round three, Jack asked for the same blue sky here): one sky blue all round, his phone's clear dawn sky over the Dachstein (0428-002) by elevation at every
    // bearing, under the horizon too (pipeline/island_sky.py, `all_round`). The island's light takes its sky light
    // from the band of it he photographed (light.ts useSky). ?sky=void keeps the slate void; ?skymap=<name> another
    // map in _islands/_sky (lab).
    sky: q.get('sky') === 'void' ? undefined : { map: `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_sky/${q.get('skymap') ?? 'high-places'}.png` },
    // The air: as good as none (1,000 km; ?vis= to compare). The engine hazes with the dome's colour undone through
    // ACES, and his pale horizon (194,226,247) undoes to a blue of 0.23 : 1.05 : 3.19, so even a few per cent of it
    // turns a forest blue: at the dome's 20 km the wall behind the town, 1 to 1.5 km from the tripod, went pale blue
    // and white where his is lit yellow-green, and from the orbit the bowl (4.7 km of path across it) went milky.
    // At 1,000 km the tripod's shade gains about 13 of blue on 80 and the orbit reads crisp; the far wall's dawn air
    // waits on the core (CORE-REQUESTS, round three, High places: the haze's colour as shown, and its share off the orbit).
    air: q.get('sky') === 'void' ? undefined : { visibility: Number(q.get('vis') ?? 1e6) },
    camera: {
      fov: 30,
      azimuth: Number(q.get('az') ?? view.azimuth),
      elevation: Number(q.get('el') ?? view.elevation),
      target: view.target,
      // the slab is tall at one end: stand nearer than the engine's default, which fits its whole box
      distance: Number(q.get('dist') ?? view.distance),
      // the near plane's ceiling: the engine's orbit draws with min(20, 2% of the distance), so from 1 km out the
      // depth buffer has 20 m of near plane to work with (it had a few decimetres: the houses' faces fought each
      // other from far off); off the orbit (the descent, a vantage) the engine keeps half the eye's height
      near: 20,
      far: size * 9,
      // metres the camera keeps above the ground (the engine's default would be four near planes, 80 m)
      clearance: 12,
      minDistance: view.minDistance,
      maxDistance: view.maxDistance,
      minElevation: view.minElevation,
      limits: view.limits,
      close: view.close,
      // straight down holds (judged at 1:1 on the village, 8 October): the stand-in lake from above is smooth still
      // water with no blotches (the mist thinned by its path, E3), the town reads as roofs, streets and the quay
      maxElevation: 90,
    },
    // The lake: still water (no swell), its solver asleep until touched, a true mirror of the town and the wall.
    // Its look is the core's starting point, checked from the tripod on the village (the core, 8 October); the wind
    // is the record's at the town, not ERA5's 2.25 m/s at 10 m: his stack frame's mirror says near calm, and
    // 0428-004 and -005 show faint cat's paws. A stone is a lake's, not the sea's default (5.3 m across, 1.9 m deep).
    water: standin
      ? undefined
      : {
          level: 0,
          grid: [Math.round(cut.W / cell), Math.round(cut.D / cell)],
          // The mirror fades out over 24 to 34 degrees of the shallowest angle down to the water: free at the
          // bowl-village's opening (35.8 degrees; with it held on there the frame differed by 0.04 of 255 on average,
          // no pixel over 20, for 1.7 M more triangles), whole at the low views over the lake (1 to 14 degrees). The
          // engine finds the water from low views off it since core3-mirror (9 October), so round three's hold is gone.
          // The mirror at 0.35 of the window's pixels a side (an eighth of them; 4 samples; 0.5 until hp4-R): his
          // reflection in 0428-001 is soft and drawn down by the long exposure, so the softer mirror is nearer his
          // photograph, and the pass was the frame's largest single cost (hp3-A3: the drawn mirror's fragments, the
          // ground, the trees and the mist again). From the tripod his reflection keeps 0.15 to 0.25 of its source's
          // detail along a row (the mean step from pixel to pixel, against the wall, church and row it mirrors); ours
          // kept 0.50 to 0.63 at 0.5, 0.45 to 0.55 at 0.35, 0.40 to 0.46 at 0.25. At 2 degrees 450 m out the houses
          // still stand over their reflections, windows and all. ?mirrorscale=1 draws it at the window's own pixels.
          // The lake's bed (ground.ts, UNDER_LAYER) is wholly under the water and kept out of it; the grown trees
          // (forest.ts, FOREST_LAYER) too, every tree is its far card there.
          mirror: { fade: [24, 34] as [number, number], scale: 0.35, leaveOut: [UNDER_LAYER, FOREST_LAYER] },
          look: {
            wind: { speed: 1, from: 160 },
            absorption: [0.5, 0.11, 0.17],
            deep: 0x174a4c,
            // (0.008 until round three: from the tripod it broke the mirror into level bands with the sky's blue between
            // them, so the lit wall came back as blue-grey; at 0.003 the wall's yellow holds in the mirror.)
            // The ripples' tiles 2 cm and 6 mm (the engine's 23 and 5.3 m until hp4-R): his photograph is 68 frames
            // averaged, so its ripples are not seen, only their spread, drawn down into a soft vertical smear (his one
            // frame shows them: level bands, as ours did). The surface keeps a tile's slopes while a pixel spans under
            // 3 of its texels and none past 32 (surface.ts); from the tripod a pixel spans 26 of the 2 cm tile's at the
            // window's foot (2 mm of water) and more everywhere else, so nearly all their variance goes to the mirror
            // as the streak (mirror.ts): the same 0.003 of rms slope, the long exposure's average, not one instant.
            // From the tripod the reflection's step from row to row fell from 1.8 to 1.9 times its source's to 0.34
            // to 0.44 (his 0.08 to 0.14): the level bands are gone and so is the sky between them. A larger slope
            // draws no softer: past 0.004 the streak's five taps stack copies of the church's roof (CORE-REQUESTS,
            // hp4-R). A stone's and a wake's rings are the ripple layer's, not these tiles.
            ripple: { slope: 0.003, tiles: [0.02, 0.006] },
            // The edge is a bank's, not a beach's: no thin water's roughness (WaterLook.thinRough), whose streak and
            // lifted ray read the sky past the bank's reflection, a blue hairline along the waterline by his landing
            // (hallstatt-fixes, November 6; ?thinrough=on for before).
            thinRough: q.get('thinrough') === 'on' ? undefined : 0,
            slopes: wake?.slopes,
            milk: 0x9cc8c0,
          },
          walls: {
            bands: [
              { thickness: 3, color: 0x4f9a94, opacity: 0.78, blend: 6 },
              { thickness: 15, color: 0x1d5560, opacity: 0.9, blend: 15 },
              { thickness: 0, color: 0x06202a, opacity: 0.97 },
            ],
          },
          pointer: { stone: { radius: Math.max(3 * cell, 2.5), depth: 0.3 } },
        },
    // (the villages: the base just under the deepest bed on the lake face, so that face is the water over a band of bed)
    slab: {
      baseDepth: name === 'village' || name === 'village-wide' ? -cut.doc.min_m + 6 : Math.max(140, -cut.doc.min_m + size * 0.02),
      // what the cut cuts (cut-faces.ts: the survey's rind, the map's deposits and rock); ?faces=engine: the engine's earth
      cutMaterial: q.get('faces') === 'engine' ? undefined : (ctx) => createCutFaces(cut, env, ctx),
    },
    // The door: the flight to his tripod for the stack photograph and the cut to it (descent.ts: fit A, rms 6.35 px).
    // The light comes with the camera (the frame hook below); the mist is the morning's own at 07:03, no cover.
    descent: highPlacesDescent(cut),

    ground: async (ctx) => {
      env.useSky(ctx); // (the dome's light, before any material of the island is made)
      const town = await townSky;
      if (town) env.useTown(townTable(town)); // (the town's sky, from the dome's: town-light.ts)
      const group = new THREE.Group();
      group.name = 'high places ground';
      const ground = await createGround(cut, env, q);
      ground.object.renderOrder = ctx.order.ground;
      group.add(ground.object);
      if (q.get('forest') !== '0') {
        // the forest is the surveyed canopy, every crown in its shading; along the lakefront the near field draws
        // the trees themselves and the canopy is left open there
        // (only in the town's own fabric, within about 20 m of a house or a street: a straight-sided hole in the
        // forest behind the town showed from the orbit; there the near field's trees stand in the canopy)
        const fabric = cut.cover.image.data as Uint8Array;
        const built = (e: number, n: number) => {
          const [x, z] = cut.fromMap(e, n);
          const i = Math.round((x / cut.W + 0.5) * (cut.w - 1)), j = Math.round((z / cut.D + 0.5) * (cut.h - 1));
          const r = Math.max(1, Math.round(10 / cut.doc.cell_m[0]));
          for (const [di, dj] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [2 * r, 0], [-2 * r, 0], [0, 2 * r], [0, -2 * r]]) {
            const a = Math.min(cut.w - 1, Math.max(0, i + di)), b = Math.min(cut.h - 1, Math.max(0, j + dj));
            if (fabric[(b * cut.w + a) * 4 + 2] > 60) return true;
          }
          return false;
        };
        setNearFabric(nearOn ? built : null);
        // The trees first (trees.ts surveyForest): in making them it is settled which crown is a spruce and which
        // a beech, and the canopy's sheet is restamped to agree. Grown trees near, their far cards beyond
        // (forest.ts; November 6); `?forest3d=0` the cards before them (trees.ts).
        trees = name === 'lake' ? null : q.get('forest3d') === '0' ? await createTrees(cut, env, { skipNear: nearOn }) : await createForest(cut, env, ctx, { skipNear: nearOn });
        if (trees) await layCrowns(cut); // (the shade of the trees as they stand, on the ground: ground.ts, THE OPEN WOODS)
        canopy = createCanopy(cut, env, { skip: nearOn ? inNearField : undefined }).object;
        group.add(canopy);
        // (they are cards now, two triangles a tree, and the lake's mirror draws them too: under standing trees
        // the canopy is only the dark between them, and the mirror must give the same hillside back)
        if (trees) group.add(trees.object);
      }
      ctx.onDispose(() => {
        for (const g of [cut, cut.inlay]) { g?.cover.dispose(); g?.light.dispose(); g?.crown?.normal.dispose(); g?.crown?.kind.dispose(); }
        cut.planed?.dispose();
      });
      // the ground's normals, made on a worker beside the build (ground.ts, speed build lever 5): in before the reveal
      ctx.hold(groundNormalsReady());
      return group;
    },
    // (the cut's own heights, planed by the cap: the skirts follow the planed ground, not the engine's file)
    borderHeight: (x, z) => cut.heightAt(x, z),

    build: async (ctx) => {
      // MAX DETAIL (detail.ts): the ground at every height sample (cut.ts meshStep)
      if (ctx.detailMax) ctx.lifted('high places ground: a vertex at every height sample (was every second)');
      places.ctx = ctx;
      // the collision check (tools/page-checks/collide.mjs) samples the ground as this island draws it (the cut's mesh
      // with the village inlaid), not the engine's heightfield; dev and review builds only
      if (DEV_TOOLS) {
        const w = window as unknown as { __islandGround?: (x: number, z: number) => number };
        w.__islandGround = (x, z) => cut.drawnAt(x, z);
        ctx.onDispose(() => { if (w.__islandGround) delete w.__islandGround; });
      }
      // the streets as built things: their own paving, level across, with their kerbs and walls, the ground fitted under
      // them (street-mesh.ts, his morning review M13; `?streetmesh=0` paints them on the ground as before)
      if (cut.inlay?.streets) ctx.world.add(createStreetMesh(cut, env, cut.inlay.streets).object);
      if (q.get('town') !== '0') {
        const built = q.get('row') !== 'painted', edge = q.get('edge') !== '0';
        // (the Salzbergbahn's top station and the Rudolfsturm are built by hand, funicular.ts and summit.ts: the town
        // leaves their fitted forms out)
        const lineOn = funicularMode(q) !== 'off', topOn = summitOn(q);
        const byHand = (osm: number) => (lineOn && FUNICULAR_OSM.has(osm)) || (topOn && SUMMIT_OSM.has(osm));
        const town = await createTown(cut, env, { bare: built ? isModelled : undefined, leaveOut: (osm) => (edge && isBoathouse(osm)) || byHand(osm) });
        const row = built ? await createLakefront(cut, env, q) : null;
        if (row) ctx.world.add(row.object);
        const we = edge ? await createWatersEdge(cut, env, q) : null;
        if (we) ctx.world.add(we.object);
        if (town) ctx.world.add(town.object);
        const maria = createMaria(cut, env);
        if (maria) ctx.world.add(maria.object);
        const heroes = createHeroes(cut, env, { maria: !maria });
        if (heroes) ctx.world.add(heroes.object);
        // the houses' tops, for their shadows on one another (town-shadow.ts; ?houseshadow=0)
        const tops = houseHeights([row?.object, we?.object, town?.object, maria?.object, heroes?.object].filter((o): o is THREE.Object3D => !!o));
        env.useHouses(tops);
        // the steps down the bank to the water at his tripod (water-stair.ts; ?stair=0)
        const stair = await createWaterStair(cut, env, q);
        if (stair) ctx.world.add(stair.object);
        // Gosaumühlstraße's railing on its kerb along the top of the bank (lane-rail.ts; ?rail=0)
        const rail = await createLaneRail(cut, env, q);
        if (rail) ctx.world.add(rail.object);
        // every other stair in the town in stone, on the levelling's own profiles (lane-stairs.ts; ?stairs=0)
        const stairs = await createLaneStairs(cut, env, q);
        if (stairs) ctx.world.add(stairs.object);
      }
      // the ferries: the "Hallstatt" at its berth, a second on the crossing to the Bahnhof and back (ferry.ts; ?ferry=on)
      const ferries = createFerries(cut, env, q, wake);
      ctx.world.add(ferries.object);
      ferries.mount(ctx);
      const jack = await createJackLanding(cut, env, q, ctx.def.descent); // Jack's landing (touches/photographer.ts), when he is on
      if (jack) ctx.world.add(jack.object);
      // the Salzbergbahn, its cars on the line's cycle (funicular.ts; ?funicular=parked, ?funicular=off)
      const funicular = createFunicular(cut, env, q);
      if (funicular) { ctx.world.add(funicular.object); funicular.mount(ctx); }
      // at its top: the Rudolfsturm, the Welterbeblick skywalk, the Panoramabrücke (summit.ts; ?summit=off)
      const summit = q.get('town') !== '0' ? await createSummit(cut, env, q) : null;
      if (summit) ctx.world.add(summit.object);
      // the land and lake beyond the slab, from inside it and low (far-shore.ts; ?farshore=0 the slab's edge)
      farShore = await createFarShore(cut, env, q);
      if (farShore) ctx.world.add(farShore.object);
      if (nearOn) {
        const near = await createNearField(cut, env, q, jack?.clears);
        if (near) ctx.world.add(near.object);
      }
      // round one's stand-ins for the engine's water (?lake=standin)
      const lake = standin ? createLake(cut, env, ctx.world, q.get('mirror') !== '0') : null;
      if (lake) {
        lake.renderOrder = ctx.order.water;
        const wall = createWaterWall(cut, env);
        wall.renderOrder = ctx.order.water + 1;
        ctx.world.add(lake, wall);
      }
      if (q.get('mist') !== '0') {
        mist = createMist(cut, env, ctx.order.afterWater, q.get('lean') !== '0');
        ctx.world.add(mist.object);
        // at the governor's floor (weak machines only; his Mac does not reach it) the mist stands down: 1.5 ms
        // (islands-engine-r7's floor part B, October 12; ?tier=3&floor=on shows it)
        const m = mist;
        ctx.onDispose(ctx.governor.onFloor((on) => { m.object.visible = !on; }));
        if (ctx.governor.floor) m.object.visible = false;
      }

      // THE ROOFS UNDER THE EYE (the proxy's walk of Nov 7, the "crack in the lawn" below his H8b lane): the near plane
      // follows the eye's height over the ground (half of it, camera.ts), so an eye a few metres over a roof that stands
      // 20 m over the ground cut the roof away and looked into the Evangelical church: its lawn floor and a wall's edge,
      // a black sliver. Every house's and both churches' boxes (the meshes' per-building pieces, the collision check's)
      // go to the camera's colliders, which keep the near plane clear of them. `?roofnear=old`: the ground alone.
      // (the boxes are many, ~20,000: the camera is given only those within ROOF_REACH of the eye, from a grid, as its
      // colliders are read; the near plane's ceiling is 20 m, half of 40, so none farther can lower it)
      if (q.get('roofnear') !== 'old') {
        const roofs: CameraCollider[] = [];
        addRoofColliders(ctx.world, roofs);
        const nearby = roofsNear(roofs);
        const rig = ctx.rig as unknown as { colliders: unknown[] };
        let own = rig.colliders ?? [];
        Object.defineProperty(rig, 'colliders', {
          configurable: true,
          // (read where the lens is being made for, the rig's own eye, pose or flight, not the camera's last place: one
          // jump from the opening to his H8b eye kept the opening's empty set and a 14 m near plane, the proxy's walk)
          get: () => {
            const k = rig as unknown as { eye?: THREE.Vector3; posed?: { position: THREE.Vector3 } | null; path?: unknown; flown?: { position: THREE.Vector3 } };
            const p = (k.path && k.flown ? k.flown.position : k.posed ? k.posed.position : k.eye) ?? ctx.camera.position;
            const r = nearby(p.x, p.z);
            return own.length ? [...own, ...r] : r;
          },
          set: (v: unknown[]) => { own = v; },
        });
        if (DEV_TOOLS) (window as unknown as { __roofColliders?: () => number[] }).__roofColliders = () => [roofs.length, nearby(ctx.camera.position.x, ctx.camera.position.z).length];
      }

      const gaze = new THREE.Vector3();
      const give = () => {
        trees?.follow(ctx.camera);
        // with the trees fully up the canopy surface has let go everywhere (ground.ts): not drawn at all
        if (canopy && trees) canopy.visible = forestRise.value < 0.995;
        mist?.follow(ctx.camera);
        if (farShore) {
          const rs = ctx.rig.state();
          if (farShore.follow(ctx.camera, ctx.descent > 0 || !rs.spawnEnded, rs.posed)) ctx.requestFrame();
          // the slab's lake runs on into the far lake while it stands: its last 60 m (the open sides' fade) no longer
          // go to the dome's colour, a pale line along the join (the proxy's walk 3; ?openfade=far keeps the fade)
          if (ctx.water && !keepOpenFade) ctx.water.openFade.value = 1 - farShore.shown;
        }
        if (lake) {
          // the stand-in's mirror only when the camera looks along the water (within about 20 degrees of level)
          ctx.camera.getWorldDirection(gaze);
          const down = Math.asin(Math.min(1, Math.max(-1, -gaze.y))) * (180 / Math.PI);
          (lake.userData as { setMirror?: (a: number) => void }).setMirror?.(1 - THREE.MathUtils.smoothstep(down, 19, 25));
        }
        // the engine's own light (its skirts take it): the island's sun, kept above the slab; it reaches the lake's
        // level only late in the morning, so until then it lights nothing of the engine's
        ctx.sunDirection.set(env.sunDir.x, Math.max(0.06, env.sunDir.y), env.sunDir.z).normalize();
        const up = THREE.MathUtils.smoothstep(minute, 96, 128);
        ctx.sun.color.setRGB(1.0, 0.86, 0.68);
        ctx.sun.intensity = 1.0 * up;
        const sky = env.uSky.value as THREE.Color;
        ctx.fill.color.setRGB(sky.r, sky.g, sky.b);
        ctx.fill.groundColor.setRGB(sky.r * 0.35, sky.g * 0.36, sky.b * 0.34);
        // (under the dome the engine's environment is the sky's light; a fill as well would light its meshes twice)
        ctx.fill.intensity = env.domed() ? 0 : 1.5;
      };
      give();
      // The descent's light (the manual, DESCENT: the island drives it from ctx.descent): the morning's minute eased
      // from wherever the clock stood to the stack's (COVER_MIN, 07:03) over the first ARRIVE_BY of the flight, so the
      // last of it flies in the photograph's light; held there at the end; on the ascend (the progress falling) the
      // clock is let go from that minute and runs on, with no jump.
      const ARRIVE_BY = 0.75;
      // (the morning's minute and its way, kept with the island's clock: an intro film hands over at its own minute)
      ctx.onDispose(ctx.keepWithClock('high-places morning', () => [minute, dir], (v) => {
        const [m, d] = v as [number, number];
        if (!Number.isFinite(m) || hold) return;
        minute = m;
        dir = d < 0 ? -1 : 1;
        env.setMinute(minute);
      }));
      let from: number | null = null;
      let lastP = 0;
      let leaving = false;
      ctx.onFrame((dt, t) => {
        env.uTime.value = t;
        const p = ctx.descent;
        if (p < lastP) leaving = true;
        if (p === 0) leaving = false;
        lastP = p;
        if (p > 0 && !leaving) {
          if (from === null) from = minute;
          minute = from + (COVER_MIN - from) * smooth01(p / ARRIVE_BY);
          env.setMinute(minute);
        } else {
          from = null;
          if (!hold) {
            // out to 08:30 and back to 06:00: the light's edge comes down the wall and climbs it again; no jump
            const near = 1 - 0.55 * Math.exp(-(((minute - COVER_MIN) / 9) ** 2));
            minute += dir * dt * RATE * near;
            if (minute >= SPAN_MIN) { minute = SPAN_MIN; dir = -1; }
            if (minute <= 0) { minute = 0; dir = 1; }
            env.setMinute(minute);
          }
        }
        give();
      });
      addVisit(ctx); // "Where I stood": the label over him, the visit to his eye (touches/visit.ts)
    },
  };
  return { def, places };
}

/** THE ROOFS UNDER THE EYE: the boxes within ROOF_REACH of a point (map-free world x, z), from a grid of ROOF_GRID m
 *  buckets, the last answer kept while the point stays in its bucket. */
const ROOF_GRID = 32, ROOF_REACH = 80;
function roofsNear(boxes: CameraCollider[]): (x: number, z: number) => CameraCollider[] {
  const grid = new Map<string, number[]>();
  boxes.forEach((c, i) => {
    const b = (c as { box: number[] }).box;
    for (let gx = Math.floor(b[0] / ROOF_GRID); gx <= Math.floor(b[3] / ROOF_GRID); gx++) {
      for (let gz = Math.floor(b[2] / ROOF_GRID); gz <= Math.floor(b[5] / ROOF_GRID); gz++) {
        const k = `${gx},${gz}`;
        const l = grid.get(k);
        if (l) l.push(i); else grid.set(k, [i]);
      }
    }
  });
  let lastKey = '', last: CameraCollider[] = [];
  const span = Math.ceil(ROOF_REACH / ROOF_GRID);
  return (x, z) => {
    const cx = Math.floor(x / ROOF_GRID), cz = Math.floor(z / ROOF_GRID), key = `${cx},${cz}`;
    if (key === lastKey) return last;
    const seen = new Set<number>();
    for (let gx = cx - span; gx <= cx + span; gx++) for (let gz = cz - span; gz <= cz + span; gz++) grid.get(`${gx},${gz}`)?.forEach((i) => seen.add(i));
    lastKey = key;
    last = [...seen].map((i) => boxes[i]);
    return last;
  };
}

/** THE ROOFS UNDER THE EYE: per building piece (geometry.userData.pieces: vertex ranges of a non-indexed mesh, as
 *  town.ts and heroes.ts mark them for the collision check), a box per ROOF_CELL-metre column of it that its triangles
 *  reach, from their lowest to their highest point there (a church's nave and its tower apart), in world metres. */
const ROOF_CELL = 4;
function addRoofColliders(world: THREE.Object3D, out: CameraCollider[]) {
  world.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  world.traverse((o) => {
    const m = o as THREE.Mesh;
    const pieces = m.isMesh ? (m.geometry?.userData?.pieces as { start: number; count: number }[] | undefined) : undefined;
    const pos = m.geometry?.getAttribute('position');
    if (!pieces || !pos || m.geometry.index) return;
    const P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
    for (const pc of pieces) {
      const cells = new Map<string, number[]>();
      const t0 = pc.start - (pc.start % 3);
      for (let t = t0; t + 2 < Math.min(pc.start + pc.count, pos.count); t += 3) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let k = t; k < t + 3; k++) {
          x0 = Math.min(x0, P[k * 3]); x1 = Math.max(x1, P[k * 3]);
          y0 = Math.min(y0, P[k * 3 + 1]); y1 = Math.max(y1, P[k * 3 + 1]);
          z0 = Math.min(z0, P[k * 3 + 2]); z1 = Math.max(z1, P[k * 3 + 2]);
        }
        for (let cx = Math.floor(x0 / ROOF_CELL); cx <= Math.floor(x1 / ROOF_CELL); cx++) {
          for (let cz = Math.floor(z0 / ROOF_CELL); cz <= Math.floor(z1 / ROOF_CELL); cz++) {
            const key = `${cx},${cz}`;
            const b = cells.get(key);
            const bx0 = Math.max(x0, cx * ROOF_CELL), bx1 = Math.min(x1, (cx + 1) * ROOF_CELL);
            const bz0 = Math.max(z0, cz * ROOF_CELL), bz1 = Math.min(z1, (cz + 1) * ROOF_CELL);
            if (!b) cells.set(key, [bx0, y0, bz0, bx1, y1, bz1]);
            else { b[0] = Math.min(b[0], bx0); b[1] = Math.min(b[1], y0); b[2] = Math.min(b[2], bz0); b[3] = Math.max(b[3], bx1); b[4] = Math.max(b[4], y1); b[5] = Math.max(b[5], bz1); }
          }
        }
      }
      for (const b of cells.values()) out.push({ box: b as [number, number, number, number, number, number] });
    }
  });
}
