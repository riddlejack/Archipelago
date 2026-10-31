// Wyoming: the sage hill where he rode, below the Tetons, as an island: the hill at true scale and the valley and the
// range folded in round it by forced perspective, the range standing on the far rim (the far edge faces west) at the
// elevation angle and with the skyline the hill sees (remap.ts, the hill cut). ?cut=true is the whole valley at true scale.
// 39.5 x 33 km of USGS 3DEP ground (10 m on the range block and on the hill, the ranch flat and the river; 30 m elsewhere), ESA WorldCover and mapped ice
// (data/record.json has every source), under the sun of the rays photograph: 11 August 2025, 3:44:47 pm.
//
// The frames and the two cuts are in remap.ts, the sheets and what is derived from them in sheets.ts, the ground
// (tiles, level of detail, material) in ground.ts, the open ground near the camera in earth.ts, the sage's mount and
// where it grows in plants.ts (the sage itself: sage/), the air and the sky in air.ts, the posed cameras in views.ts.
//
// ADDRESS (on top of the engine's own switches, types.ts):
//   ?view=gate|rays|riders|family|cover   the camera where a photograph was taken (views.ts, data/poses.json)
//   ?view=down&e=&n=&ppm=             straight down on a real (east, north), ppm CSS px per metre
//   no ?cut= (or ?cut=bend)           THE DEFAULT, THE RIVER BEND UNDER THE RANGE (bend.ts, its head has its switches)
//   ?cut=flat                         THE MUSEUM DIORAMA (flat.ts): a flat 90 x 120 m slab of the sage flat at the ranch gate at
//                                     true scale, the range a relief backdrop on its far edge, true from the gate's eye.
//                                     &slab=wide: 150 x 200 m (any other by &west= &east= &south= &north=, metres from the gate).
//                                     Its own switches: &relief= &wall= &curve= (the backdrop's depth and body, metres),
//                                     &cols= &rows= (its lattice), &canopy= (the valley's trees on it, metres; 0: bare ground),
//                                     &bake=0|1 (its paint as a baked picture), &brush=0 (no painted brush at its foot), &gate=0, &dens= (the sage's stand, 0..1), &thick= (the slab);
//                                     ?view=gate|down, ?deck=, ?sage=a|b|0, ?sagePx=, ?az= &el= &dist=, ?t= as below
//   ?cut=creek                        THE CREEK CUT (creek.ts): the sage flat by Spread Creek, 420 x 400 m from the 1 m survey,
//                                     the range at its true place as the world round it (&cut2=1 the tighter cut); its head has its switches
//   ?cut=true                         the whole valley at true scale (36 x 37 km), to compare. ?cut=hill: THE HILL CUT
//                                     (remap.ts), the hill where he stood true out to &R0= (200 m) and the valley and
//                                     range folded onto a slab that reaches &slab=west,east,south,north metres from
//                                     the saddle (470,300,300,380); &back= the real east coordinate its far rim stands
//                                     on (-26000); &saddle=e,n another seat. A posed camera seats the saddle at its
//                                     own eye; the orbit's and ?view=down's seat is the cover photograph's eye
//   ?az= &el= &dist=  &te= &tn= &tu=  the hill cut's first view, and its orbit's centre from the saddle (metres)
//   ?sagePx=                          device pixels per metre under which no shrub is drawn (7 in the orbit, 40 posed)
//   ?sun=<utc>|gate                   another instant for the sun (gate: the gate photograph's, 8 August 13:26)
//   ?t=<seconds>                      freeze island time (and the drift)      ?zoom=  the orbit's start, of the fitted distance
//   ?west= &east= &south= &north=     the true cut's slab, metres from the gate
//   ?tau= &flat= &budget= &budgetFar= &horizon=0   level of detail (ground.ts)
//   ?deck=rays|plain|0                the hour's sky. rays (the default): the cloud of the rays photograph's minute, one
//                                     field (clouds.ts) that is the sky from below (sky.ts), the sun's patches on the
//                                     ground, the shafts in the air (shafts.ts), under that hour's air (air.ts AIR_RAYS).
//                                     plain: the same minute under a clear sky, the thin air. 0: rays, and no sky drawn
//                                     behind a posed camera.  &beam=sun: the gaps' light on the true sun (clouds.ts)
//   ?sage=a|b|0                       the sage's look (a: the closed flat, the default; b: the open brush), or none.
//                                     With the hill cut it stands inside the true circle; beyond it the ground paints its stand
//   ?trees=1|0                        the trees (trees/) round the hill where he stood (on unless ?trees=0: see TREES_ON); with the hill cut, inside the true circle.
//                                     &treeReach=<m> how far from the hill (1800), &treeTris= their triangle budget (900000)
//   ?near=0                           the ground without the near earth (earth.ts)
//   ?crest=<m>|0                      half-width of the open crest drawn where he stood (default 24; 0: the map's forest)
//   ?about=centre                     the orbit turns about the slab's middle at every distance (by default its
//                                     centre slides to the hill where he stood as a hand brings the camera in:
//                                     the nearest distance is 300 m from the hilltop)
//   ?debug=marks|albedo|normal|masks|light     flat outputs for the checks
//   ?H= &haze= &rayleigh= &gain=      the air (air.ts): scale height, and multipliers on the rest; &clear=1: the
//                                     closed form alone, also for a camera above the island's air
//
// FOR WHAT STANDS ON THIS GROUND (the sage, the trail): `wyoming()` gives the loaded world.
//   world.terrain.heightAt(east, north)        up, metres, on the CPU: the surface the mesh draws at its finest
//   world.place(east, north, above?)           the world position for a real point on the ground (through the cut)
//   world.nodes.realOfWorld(positionWorld)     in a material: the real (east, north, up) of a world position
//   world.nodes.shadow(real.xy), .open(real.xy) the ground's cast shadow for this sun, and its openness to the sky
//   world.nodes.lift(real)                     the camera's refraction lift, metres, to add to a vertex's height
//   world.air.apply(rgb, real)                 the air between the camera and that point, on a lit colour
// A mesh that uses three's lights takes the same sun and fill the ground does (ctx.sun, ctx.fill); multiply its
// direct light by nodes.shadow (material.receivedShadowNode, or in its own lighting) and wrap its output in
// air.apply (material.outputNode = vec4(air.apply(output.rgb, real), output.a)).
import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3, Vector2 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext, IslandDef } from '../types';
import record from './data/record.json';
import { AIR, AIR_RAYS, makeAir, type Air, type AirParams } from './air';
import { CLOUDS, beamOfSun, makeClouds, type Clouds } from './clouds';
import { makeHour, type Hour, type HourParams } from './sky';
import { makeBendDef } from './bend';
import { makeCreekDef } from './creek';
import { makeFlatDef } from './flat';
import { Ground, makeUniforms, type GroundNodes, type GroundUniforms, type LodOptions } from './ground';
import { drawnTrail, mountSage, mountTrees, type SageMount, type TreeMount, type Zone } from './plants';
import { DATA, DEFAULT_SLAB, HILL_BACK, HILL_R0, HILL_SLAB, displayToWorld, hillCut, lift, pointToReal, toDisplay, trueCut, type Cut, type Reach, type Rect } from './remap';
import { Terrain, loadSheets } from './sheets';
import { GATE_FALLBACK, PATCHES, downVantage, poseFor, poseVantage, readPoses, type Pose, type Vantage } from './views';
import { sceneSize } from '../renderer';
/** the picture's size as the scene pass draws it (a governor step shrinks it, not the canvas: renderer.ts sceneSize) */
const drawn = new Vector2();
// TSL's published types are narrower than its nodes (a number where a node is asked, a vec2 into a vec3):
// the graph is checked by running it on both backends, not by the compiler.
/* eslint-disable @typescript-eslint/no-explicit-any */
const { float, mix, normalize, output, positionLocal, positionWorld, vec3, vec4 } = TSL as any;

/** The rays photograph's instant: the island's own sun. */
export const SUN_UTC = record.sun.rays_photograph.utc;
const GATE_UTC = GATE_FALLBACK.utc as string;
/**
 * Whether the trees stand when the address does not say (?trees=0|1). OFF: mounted and standing with ?trees=1, but a
 * frame from the hill holds some 10,000 trees, the module's triangle budget is spent on their 24-blade floor, and the
 * near ones come out a tenth of their blades drawn three times the size (coarse triangles), below the bar.
 */
const TREES_ON = true;

/**
 * The hill cut's first view and the orbit's limits. `target`: metres east, north and up of the saddle, the point
 * the orbit turns about. `sagePx`: device pixels per metre under which no shrub is drawn.
 */
const HILL_VIEW = { azimuth: -24, elevation: 12, distance: 320, minElevation: 9, maxElevation: 40, minDistance: 250, maxDistance: 620, target: [-55, 0, 4] as [number, number, number], sagePx: 7 };

export interface WyomingWorld {
  cut: Cut;
  terrain: Terrain;
  ground: Ground;
  air: Air;
  uniforms: GroundUniforms;
  nodes: GroundNodes;
  /** World position of the real ground point (east, north), `above` metres over it (no refraction lift). */
  place: (east: number, north: number, above?: number) => [number, number, number];
  /** Island time, seconds: the engine's, or the address's ?t. */
  time: () => number;
}

let current: WyomingWorld | null = null;
/** The loaded world, or null before the ground is up or after dispose. */
export const wyoming = (): WyomingWorld | null => current;

let posesJson: unknown = null;
/** Hand in data/poses.json (the lab page and the harness do, when the file is there). */
export function setPoses(json: unknown): void {
  posesJson = json;
}

let sheetsBase = record.sheets.range_h.url.replace(/[^/]*$/, '');
/** Where the sheets are served, with a closing slash. Default: the record's ('/_islands/wyoming/'). */
export function setSheetsBase(url: string): void {
  sheetsBase = url;
}

export function makeDef(search: string = typeof location !== 'undefined' ? location.search : ''): IslandDef {
  const q = new URLSearchParams(search);
  // the flat cut, THE DEFAULT (the director's ruling, October 8: the one cut that is a slab on a plinth in the void),
  // is its own small island on the same sheets and the same sage (flat.ts): nothing below is its.
  // ?cut=hill and ?cut=true are the two cuts below.
  const cutArg = q.get('cut');
  // the river bend under the range (bend.ts), round three's island: THE DEFAULT from October 9 (Jack's ruling of October 8); also ?cut=bend
  // the sage flat by Spread Creek (creek.ts), round two's place A, the default until then: ?cut=creek; the gate cut ?cut=flat
  // the antialias: SMAA in place of the engine's 4x MSAA (core 684a77d; ?aa=msaa compares): the sage's and the trees'
  // alpha-to-coverage edges hold at 1:1 and the frame is 2 to 5 ms lighter where the plants fill the window
  if (cutArg === null || cutArg === '' || cutArg === 'bend') return { ...makeBendDef(search, { sheetsBase }), antialias: 'smaa' };
  if (cutArg === 'creek') return makeCreekDef(search, { poses: posesJson, sheetsBase });
  if (cutArg !== 'hill' && cutArg !== 'true') return makeFlatDef(search, { poses: posesJson, sheetsBase });
  const num = (k: string, d: number): number => {
    const v = q.get(k);
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const debug = q.get('debug');
  const view = q.get('view') ?? 'orbit';
  const frozen = q.has('t') ? num('t', 0) : null;
  const sunArg = q.get('sun');
  const utc = !sunArg ? SUN_UTC : sunArg === 'gate' ? GATE_UTC : sunArg;

  // ---- the cut
  const slab: Rect = { west: num('west', DEFAULT_SLAB.west), east: num('east', DEFAULT_SLAB.east), south: num('south', DEFAULT_SLAB.south), north: num('north', DEFAULT_SLAB.north) };
  // the saddle is the gate view's own eye unless the address names another place (then: the ground there plus
  // `eye` metres, read once the sheets are in)
  const poses0 = posesJson ? readPoses(posesJson) : {};
  const gate = poseFor('gate', poses0) ?? GATE_FALLBACK;
  const sad = q.has('saddle') ? (q.get('saddle') as string).split(',').map(Number) : null;
  // THE CUT. The island is the hill cut (remap.ts): the hill where he stood at true scale, the valley and the range
  // folded in round it. Its saddle is the eye of the cover photograph ("A wrangler above the valley": where the
  // descent ends), so that camera's picture is the true cut's; a camera posed where another photograph was taken
  // seats the saddle at its own eye (the same construction about that spot), so each posed picture is true as well.
  // ?cut=true is the whole valley at true scale (the saddle then only names the gate).
  const diorama = q.get('cut') !== 'true';
  const hillPose: Pose = poses0.cover ?? { ...GATE_FALLBACK, name: 'cover', east: 1568.5, north: -1745.4, eye: 2.4, up: undefined };
  const seat: Pose = diorama ? (view !== 'orbit' && view !== 'down' ? poseFor(view, poses0) : null) ?? hillPose : gate;
  const eye = num('eye', seat.eye);
  const saddle: [number, number, number] = sad ? [sad[0] || 0, sad[1] || 0, (diorama ? 188 : record.gate.slab_h_reads_m) + eye] : [seat.east, seat.north, seat.up ?? (diorama ? 188 : record.gate.slab_h_reads_m) + eye];
  const reachArg = (q.get('slab') ?? '').split(',').map(Number);
  const hillSlab = (reachArg.length === 4 && reachArg.every((v) => Number.isFinite(v) && v > 0) ? reachArg : HILL_SLAB) as Reach;
  const cut = diorama ? hillCut(DATA, saddle, num('R0', HILL_R0), hillSlab, num('back', HILL_BACK)) : trueCut(slab, saddle);

  // highest ground as drawn: the peaks through the cut
  let top = 0;
  for (const p of record.peaks.list) top = Math.max(top, (toDisplay(cut, p.sheet_top.east_m, p.sheet_top.north_m, p.sheet_top.up_m) as number[])[2]);
  const reach = Math.max(cut.width, cut.depth);
  // The hill cut's ground lies round its saddle's height (the hill is 190 m over the gate, the engine's datum): its
  // lowest is the foot of the hill's north-east face, some 60 m under the eye, and the highest thing on it a ridge
  // 2 km south that stands 9.5 degrees over the eye (taller on the slab than the range at 4.7). The base is put
  // under that, which is a NEGATIVE depth below the datum.
  // (measured on the island's own seat: the lowest ground 70.5 m under the eye, the highest 47.4 m over it, the rim
  // from 7 m under to 26 m over; another seat or another slab takes wider guesses)
  const own = diorama && seat === hillPose && !sad && hillSlab === HILL_SLAB && !q.has('R0');
  const lowest = diorama ? saddle[2] - (own ? 74 : 85) : -200;
  const baseDepth = diorama ? -(lowest - (own ? 14 : 30)) : Math.max(600, reach * 0.035);
  if (diorama) top = Math.max(top, saddle[2] + (own ? 50 : 0.17 * Math.hypot(Math.max(hillSlab[0], hillSlab[1]), Math.max(hillSlab[2], hillSlab[3]))));

  // (the hill cut's orbit is given 1.5 million triangles of ground; a posed camera, which looks along the squeezed apron
  // at the rim and is the skyline's check, 4 million)
  // (the horizon sweep is the true cut's: its steps are the real ground's, and on the hill cut's rim one of them is a kilometre)
  const lod: LodOptions = { tau: num('tau', 1), flat: num('flat', 0.35), budget: num('budget', diorama ? (view === 'orbit' ? 1.5e6 : 4.0e6) : 3.2e6), budgetFar: num('budgetFar', Math.min(diorama ? 1.5e6 : 2.0e6, num('budget', 3.2e6))), horizon: q.get('horizon') !== '0' && !diorama };
  // the hour's sky: the rays photograph's cloud, or the same minute clear (the flat outputs of ?debug stay clear)
  const rays = q.get('deck') !== 'plain' && !debug;
  const AIR0 = rays ? AIR_RAYS : AIR;
  const air: AirParams = {
    ...AIR0,
    H: num('H', AIR0.H),
    mie: AIR0.mie * num('haze', 1),
    rayleigh: AIR0.rayleigh.map((v) => v * num('rayleigh', 1)) as [number, number, number],
    gain: AIR0.gain * num('gain', 1),
    clear: num('clear', AIR0.clear),
  };
  let clouds: Clouds | null = null;
  let hour: Hour | null = null;

  let world: WyomingWorld | null = null;
  let islandTime = 0;
  const timings: Record<string, number> = {};

  const def: IslandDef = {
    id: 'wyoming',
    extent: {
      size: [cut.width, cut.depth],
      min: lowest,
      max: diorama ? top + 6 : top * 1.02 + 6,
      lat: record.gate.lat,
      lon: record.gate.lon,
      upBearingDeg: 270,
    },
    datum: 0,
    // the engine's key at its own strength, a little whiter than its default: at 49 degrees the sun is not yet warm
    sun: { utc, color: 0xfffaf0 },
    camera: diorama
      ? {
          // THE FIRST VIEW: from the south-east and low, up the open crest he rode (the map's forest on both its flanks):
          // the sage and the trail in front, the hilltop, and the range on the far rim behind it.
          // The orbit turns about a point a little west of the saddle and under it, so the hill sits in the lower
          // half of the window; it opens well inside the fitted distance (the slab's near corners are outside the
          // window) and a hand can pull back to the whole slab. The nearest distance and the lowest angle are what
          // the sage and the near earth hold at device pixels (ISLANDS section 9).
          fov: 32,
          azimuth: num('az', HILL_VIEW.azimuth),
          elevation: num('el', HILL_VIEW.elevation),
          // (nearer than 250 m the conifers by the camera are flat blades; lower than 9 degrees the near earth smears.
          // Farther than 620 m or higher than 40 degrees the slab is seen as the bowl it is: the apron's rings of
          // squeezed land cover and the range's back, which no camera on the hill sees)
          minElevation: HILL_VIEW.minElevation,
          maxElevation: HILL_VIEW.maxElevation,
          minDistance: HILL_VIEW.minDistance,
          maxDistance: HILL_VIEW.maxDistance,
          driftPeriod: frozen === null ? 300 : 0,
          near: 0.3,
          target: [saddle[1] + num('tn', HILL_VIEW.target[1]) - cut.n0, saddle[2] + num('tu', HILL_VIEW.target[2]), saddle[0] + num('te', HILL_VIEW.target[0]) - cut.e0],
        }
      : {
          fov: 32,
          azimuth: num('az', -12),
          elevation: num('el', 27),
          driftPeriod: frozen === null ? 300 : 0,
          near: 0.5,
          // a hand can bring the orbit down to the hill (see `about` in build): 300 m from its top
          minDistance: 300,
        },
    slab: { baseDepth },

    ground: async (ctx: IslandContext) => {
      let t0 = performance.now();
      const lap = (k: string): void => {
        const t1 = performance.now();
        timings[k] = Math.round(t1 - t0);
        t0 = t1;
      };
      const sheets = await loadSheets(sheetsBase);
      lap('fetch and decode ms');
      const terrain = new Terrain(sheets);
      const saddleGround = terrain.heightAt(saddle[0], saddle[1]);
      cut.saddle[2] = sad || seat.up === undefined ? saddleGround + eye : Math.max(saddleGround + 0.8, seat.up);
      lap('bounds and roughness ms');
      // the engine's sun, as a real-space vector: world x is north, y up, z east
      const s = ctx.sunDirection;
      const derived = terrain.derive([s.z, s.x, s.y]);
      lap('slopes, shadow, openness ms');
      const U = makeUniforms(cut);
      const theAir = makeAir(U, air);
      if (rays) {
        const field = (clouds = makeClouds({ ...CLOUDS, beam: q.get('beam') === 'sun' ? beamOfSun() : CLOUDS.beam }));
        hour = makeHour(field, U, theAir);
        theAir.deck = hour.deck;
        theAir.fill = hour.fill;
        theAir.shafts = hour.shafts;
        theAir.sky = hour.soft;
        ctx.onDispose(() => field.dispose());
        lap('cloud field ms');
      }
      const ground = new Ground(terrain, derived, cut, U, theAir, lod, { debug, diorama: cut.diorama });
      for (const tiles of ground.object.children) tiles.renderOrder = ctx.order.ground;
      lap('textures ms');
      world = current = {
        cut,
        terrain,
        ground,
        air: theAir,
        uniforms: U,
        nodes: ground.nodes,
        place: (e, n, above = 0) => {
          const p = toDisplay(cut, e, n, terrain.heightAt(e, n) + above) as number[];
          return displayToWorld(cut, p[0], p[1], p[2]);
        },
        time: () => frozen ?? islandTime,
      };
      ctx.onDispose(() => {
        ground.dispose();
        if (current === world) current = null;
        world = null;
      });
      return ground.object;
    },

    borderHeight: (x: number, z: number) => (world ? world.ground.displayHeight(z + cut.e0, x + cut.n0) : 0),

    build: (ctx: IslandContext) => {
      const w = world;
      if (!w) throw new Error('wyoming: build before ground');
      const { ground, terrain, uniforms: U } = w;
      const camera = ctx.camera;
      const groundAt = (e: number, n: number): number => terrain.heightAt(e, n);

      // ---- the sky behind a camera that stands in the island's air (a posed view); the orbit keeps the void
      const sky = new Mesh(new SphereGeometry(1, 48, 24), new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false }));
      const dir = normalize(positionLocal);
      (sky.material as MeshBasicNodeMaterial).colorNode = hour ? hour.dome(vec3(dir.z, dir.x, dir.y)) : w.air.sky(vec3(dir.z, dir.x, dir.y));
      sky.name = 'wyoming sky';
      sky.frustumCulled = false;
      sky.renderOrder = -1;
      sky.visible = false;
      ctx.world.add(sky);
      const wantSky = q.get('deck') !== '0' && !debug;

      // ---- the posed camera
      const poses = posesJson ? readPoses(posesJson) : {};
      let pose: Pose | null = null;
      let vantage: Vantage | null = null;
      let rolled = false;
      const css = (): [number, number] => [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
      const stand = (): void => {
        const [cw, ch] = css();
        if (view === 'down') {
          // (with the hill cut the camera hangs no higher than twelve times the half-frame, 300 m at least: from the
          // 2 km the far plane allows, the hour's air between turned the ground lilac and the trees blue)
          const ppm = num('ppm', diorama ? 4 : 1);
          const hang = diorama ? Math.min(camera.far * 0.6, Math.max(300, (ch / ppm / 2) * 12)) : camera.far * 0.6;
          vantage = downVantage(num('e', diorama ? saddle[0] : 0), num('n', diorama ? saddle[1] : 0), ppm, cut, groundAt, ch, hang);
        }
        else {
          pose = poseFor(view, poses);
          vantage = pose ? poseVantage(pose, cut, groundAt, cw, ch) : null;
        }
        if (!vantage) return;
        camera.up.set(...vantage.up);
        rolled = true;
        ctx.rig.setFree(vantage.position, vantage.target, vantage.fov);
      };
      if (view !== 'orbit') stand();
      // the engine fits the slab for a whole turn; the orbit starts nearer, the slab filling the window when the
      // range is its far wall (a corner may touch the window's side as it turns)
      else if (!q.has('dist')) ctx.rig.setView({ dist: diorama && !q.has('zoom') ? HILL_VIEW.distance : ctx.rig.fittedDistance * num('zoom', 0.85) });
      else ctx.rig.setView({ dist: num('dist', HILL_VIEW.distance) });
      const onResize = (): void => {
        if (rolled && ctx.rig.isFree) stand();
      };
      window.addEventListener('resize', onResize);
      ctx.onDispose(() => window.removeEventListener('resize', onResize));

      // ---- the sage, on true ground only: its plants are true size, so with the hill cut they stand inside its true
      // circle and the squeezed apron beyond is the ground's painted stand. From the orbit a shrub is 8 to 20 device
      // pixels to the metre, so the module's cut is brought down from 40 (it thins a plant to a dozen cut cards there)
      const zone: Zone | undefined = diorama ? { at: [saddle[0], saddle[1]], r: cut.R0 } : undefined;
      // (a posed camera stands among the plants: the module's own cut, and its cells near the camera first)
      const sagePx = num('sagePx', diorama && (view === 'orbit' || view === 'down') ? HILL_VIEW.sagePx : 40);
      const sageArg = q.get('sage') ?? 'a';
      const raysAt: [number, number] = poses.rays ? [poses.rays.east, poses.rays.north] : [1450.9, -1600.4];
      const coverAt: [number, number] = poses.cover ? [poses.cover.east, poses.cover.north] : [1580.9, -1670.4];
      // the open crest between the two places he stood and 70 m on toward the cover frame's view: drawn from that
      // photograph (WorldCover calls the ridge forest); ?crest=0 leaves the map as it is, ?crest=<m> sets its half-width
      const crest = { a: [coverAt[0] + 49.5, coverAt[1] - 49.5] as [number, number], b: raysAt, r: num('crest', 24) };
      U.crestA.value.set(crest.a[0], crest.a[1]);
      U.crestB.value.set(crest.b[0], crest.b[1]);
      U.crestR.value = crest.r;
      let mount: SageMount | null = null;
      if (sageArg !== '0' && !debug) {
        const sd = ctx.sunDirection;
        const toSun = (utc === SUN_UTC ? record.sun.rays_photograph.toward_sun_enu : [sd.z, sd.x, sd.y]) as [number, number, number];
        mount = mountSage(ctx.world, terrain, cut, { look: sageArg === 'b' ? 'b' : 'a', sun: toSun, rays: raysAt, cover: coverAt, crest, zone, minPx: sagePx, triangles: q.has('sageTris') ? num('sageTris', 1.15e6) : undefined });
        const m = mount;
        ctx.onDispose(() => m.dispose());
      }
      // ---- the trees, on true ground only, round the hill where he stood (TREES_ON: the default without ?trees=)
      let treeMount: TreeMount | null = null;
      const treesArg = q.get('trees');
      if (!debug && (treesArg === null ? TREES_ON : treesArg !== '0')) {
        const sd = ctx.sunDirection;
        const toSun = (utc === SUN_UTC ? record.sun.rays_photograph.toward_sun_enu : [sd.z, sd.x, sd.y]) as [number, number, number];
        // the sun's share of the light on level open ground, from the engine's key and fill
        const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, toSun[2]));
        const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
        const share = (k: 'r' | 'g' | 'b'): number => key[k] / Math.max(1e-6, key[k] + fill[k]);
        const reach = num('treeReach', diorama ? cut.R0 + 400 : 1800);
        treeMount = mountTrees(ctx.world, terrain, cut, {
          at: raysAt,
          reach,
          sun: toSun,
          sunShare: [share('r'), share('g'), share('b')],
          crest,
          trail: drawnTrail(raysAt, coverAt),
          triangles: num('treeTris', diorama ? 600_000 : 900_000),
          zone,
          // the island's air between the camera and a tree, and less light on it under the hour's cloud or in the ground's cast shadow
          // Worked out at the VERTICES and carried across each card (the air is `seen = haze + rgb * through`): a
          // stand's foliage is alpha-cut cards many deep, and the air per fragment (its ten shafts, the cloud, the cut's
          // inverse) made the first view's frame 2.3 times the bare ground's. With the hill cut a tree stands on true
          // ground, so its real place is its world place.
          dress: (m) => {
            const real = cut.box ? vec3(positionWorld.z.add(U.origin.x), positionWorld.x.add(U.origin.y), positionWorld.y) : w.nodes.realOfWorld(positionWorld);
            const lit = mix(float(0.5), float(1), w.air.deck(real).a.mul(w.nodes.shadow(real.xy))).toVarying('wyTreeLit');
            const haze = w.air.apply(vec3(0, 0, 0), real).toVarying('wyTreeHaze');
            const through = w.air.apply(vec3(1, 1, 1), real).sub(w.air.apply(vec3(0, 0, 0), real)).toVarying('wyTreeThrough');
            (m as unknown as { outputNode: unknown }).outputNode = vec4(haze.add(output.rgb.mul(lit).mul(through)), output.a);
            m.needsUpdate = true;
          },
        });
        // (the ground paints a stand's floor where the trees stand whole: with the hill cut that is the true circle, about the saddle)
        if (zone) U.treesAt.value.set(zone.at[0], zone.at[1], reach);
        else U.treesAt.value.set(raysAt[0], raysAt[1], reach);
        const tm = treeMount;
        ctx.onDispose(() => tm.dispose());
      }
      U.sageOn.value = mount ? 1 : 0;
      U.sageCut.value = sagePx;
      U.stand.value = sageArg === 'b' ? 0.55 : 1;
      U.nearOn.value = q.get('near') === '0' ? 0 : 1;

      // ---- the orbit's centre: the slab's middle from afar, the hill where he stood once a hand brings the camera
      // in. The engine's rig turns about one fixed point; the camera it has placed is carried across here, by the
      // same amount at every azimuth, so the turn stays a turn.
      // (off since round four: the engine's free eye is never carried; it was `!diorama && q.get('about') !== 'centre'`)
      const slide = false as boolean;
      const rigAt = new Vector3();
      const wrote = new Vector3(NaN, NaN, NaN);
      const carry = new Vector3();
      const smooth = (x: number): number => {
        const c = Math.min(1, Math.max(0, x));
        return c * c * (3 - 2 * c);
      };

      // ---- every frame: the light's numbers, the camera in both spaces, the tiles
      const camWorld = new Vector3();
      const target = new Vector3(...(def.camera?.target ?? [0, (-baseDepth + (def.extent?.max ?? 0)) / 2, 0]));
      ctx.onFrame((_dt, t) => {
        islandTime = t;
        if (clouds) clouds.update(frozen ?? t);
        if (rolled && !ctx.rig.isFree) {
          // a hand took the camera back to the orbit: stand it upright again
          rolled = false;
          camera.up.set(0, 1, 0);
          // (no lookAt here since round four: the engine's free eye has its own heading; a look at the slab's middle fought it)
        }
        if (slide && !ctx.rig.isFree) {
          if (!camera.position.equals(wrote)) rigAt.copy(camera.position);
          const farLog = Math.log(ctx.rig.fittedDistance * 0.62);
          const nearLog = Math.log(2500);
          const k = 1 - smooth((Math.log(Math.max(1, rigAt.distanceTo(target))) - nearLog) / (farLog - nearLog));
          carry.set(...w.place(raysAt[0], raysAt[1], 2)).sub(target);
          camera.position.copy(rigAt).addScaledVector(carry, k);
          wrote.copy(camera.position);
          camera.updateMatrixWorld();
        }
        const s = ctx.sunDirection;
        U.sun.value.set(s.z, s.x, s.y);
        U.sunE.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
        U.skyE.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity);
        U.groundE.value.set(ctx.fill.groundColor.r, ctx.fill.groundColor.g, ctx.fill.groundColor.b).multiplyScalar(ctx.fill.intensity);
        camWorld.setFromMatrixPosition(camera.matrixWorld);
        const camD: [number, number, number] = [camWorld.z + cut.e0, camWorld.x + cut.n0, camWorld.y];
        // The camera in real space. With the hill cut it is where it is drawn: an orbit camera 400 m from the hill is
        // 400 m from the hill for the air, the near earth and the sage's painted stand, and the range is its 21 km
        // off (stretched through the cut, a camera past the true circle would stand hundreds of kilometres away).
        const camReal: [number, number, number] = cut.box ? camD : pointToReal(cut, camD[0], camD[1], camD[2]);
        const over = camD[0] > cut.rect.west && camD[0] < cut.rect.east && camD[1] > cut.rect.south && camD[1] < cut.rect.north;
        const yRef = over ? ground.displayHeight(camD[0], camD[1]) : 0;
        ground.update(camera, camD, camReal, yRef, sceneSize(ctx.renderer, drawn).y);
        if (mount) mount.update(_dt, frozen ?? t, camera);
        if (treeMount) treeMount.update(_dt, frozen ?? t, camera, sceneSize(ctx.renderer, drawn).y);
        sky.visible = wantSky && ctx.rig.isFree && over && camD[2] - yRef < 6000;
        if (sky.visible) {
          sky.position.copy(camWorld);
          sky.scale.setScalar(camera.far * 0.5);
          sky.updateMatrixWorld();
        }
      });

      // ---- checks
      const recSun = record.sun.rays_photograph.toward_sun_enu;
      const sunOff =
        utc === SUN_UTC
          ? (Math.acos(Math.min(1, ctx.sunDirection.z * recSun[0] + ctx.sunDirection.x * recSun[1] + ctx.sunDirection.y * recSun[2])) * 180) / Math.PI
          : null;
      const v = new Vector3();
      ctx.onDispose(() => {
        delete (window as unknown as { __wyoming?: unknown }).__wyoming;
      });
      (window as unknown as { __wyoming?: unknown }).__wyoming = {
        world: w,
        sage: mount,
        trees: treeMount,
        timings,
        patches: PATCHES,
        /** What stands: the cut, the sun against the record's, the camera, the tiles. */
        info: () => ({
          cut: { diorama: cut.diorama, R0: cut.R0, box: cut.box, saddle: cut.saddle, rect: cut.rect, width: cut.width, depth: cut.depth },
          sun: { utc, engineTowardSunENU: [ctx.sunDirection.z, ctx.sunDirection.x, ctx.sunDirection.y], recordTowardSunENU: utc === SUN_UTC ? recSun : null, offDegrees: sunOff },
          view,
          pose,
          vantage,
          cameraReal: U.camReal.value.toArray(),
          fov: camera.fov,
          lod: ground.stats,
          timings,
          time: frozen ?? islandTime,
        }),
        heightAt: (e: number, n: number) => terrain.heightAt(e, n),
        /** A real point as the camera sees it: CSS px from the window's top left, and whether it is in front. */
        project: (e: number, n: number, u: number) => {
          const c = U.camReal.value;
          const d = toDisplay(cut, e, n, u + lift(c.x, c.y, c.z, e, n, u)) as number[];
          v.set(...displayToWorld(cut, d[0], d[1], d[2])).project(camera);
          const [cw, ch] = css();
          return [(v.x * 0.5 + 0.5) * cw, (0.5 - v.y * 0.5) * ch, v.z > -1 && v.z < 1];
        },
        /** Change the air while looking (calibration): any of H, mie, gain, ambient, rayleigh [r, g, b], zenith [r, g, b]. */
        setAir: (p: Partial<AirParams>) => {
          const a = w.air;
          if (p.H !== undefined) a.H.value = p.H;
          if (p.mie !== undefined) a.betaM.value = p.mie;
          if (p.gain !== undefined) a.gain.value = p.gain;
          if (p.ambient !== undefined) a.ambient.value = p.ambient;
          if (p.rayleigh) a.betaR.value.set(...p.rayleigh);
          if (p.zenith) a.zenith.value.set(...p.zenith);
          if (p.tint) a.tint.value.set(...p.tint);
          if (p.anisotropy !== undefined) a.anisotropy.value = p.anisotropy;
          if (p.clear !== undefined) a.clear.value = p.clear;
        },
        /** The same for the hour's light (sky.ts): any of fill, shaft, veilSun, overcast [r, g, b]. */
        setHour: (p: Partial<HourParams>) => {
          if (!hour) return;
          if (p.fill !== undefined) hour.fill.value = p.fill;
          if (p.shaft !== undefined) hour.shaft.value = p.shaft;
          if (p.veilSun !== undefined) hour.veilSun.value = p.veilSun;
          if (p.overcast) hour.overcast.value.set(...p.overcast);
        },
        clouds: () => clouds,
      };
    },
  };
  return def;
}

export default makeDef;
