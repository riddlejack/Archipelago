// Wyoming: the valley below the Tetons as an island, the range its far wall (the far edge faces west).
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
//   ?cut=true|diorama  &R0= &s=       the forced-perspective cut and its two lengths (remap.ts); &back= how far
//                      &saddle=e,n    west of the saddle the slab reaches, &saddle= the point it is true from
//   ?sun=<utc>|gate                   another instant for the sun (gate: the gate photograph's, 8 August 13:26)
//   ?t=<seconds>                      freeze island time (and the drift)      ?zoom=  the orbit's start, of the fitted distance
//   ?west= &east= &south= &north=     the true cut's slab, metres from the gate
//   ?tau= &flat= &budget= &budgetFar= &horizon=0   level of detail (ground.ts)
//   ?sky=rays|plain|0                 the hour's sky. rays (the default): the cloud of the rays photograph's minute, one
//                                     field (clouds.ts) that is the sky from below (sky.ts), the sun's patches on the
//                                     ground, the shafts in the air (shafts.ts), under that hour's air (air.ts AIR_RAYS).
//                                     plain: the same minute under a clear sky, the thin air. 0: rays, and no sky drawn
//                                     behind a posed camera.  &beam=sun: the gaps' light on the true sun (clouds.ts)
//   ?sage=a|b|0                       the sage's look (a: the closed flat, the default; b: the open brush), or none.
//                                     The true cut only: with ?cut=diorama the sage is left out (its plants are true
//                                     size and the diorama's ground is not), and the ground paints its stand instead
//   ?trees=1|0                        the trees (trees/) round the hill where he stood (on unless ?trees=0: see TREES_ON). The true cut only.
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
import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext, IslandDef } from '../types';
import record from './data/record.json';
import { AIR, AIR_RAYS, makeAir, type Air, type AirParams } from './air';
import { CLOUDS, beamOfSun, makeClouds, type Clouds } from './clouds';
import { makeHour, type Hour, type HourParams } from './sky';
import { Ground, makeUniforms, type GroundNodes, type GroundUniforms, type LodOptions } from './ground';
import { drawnTrail, mountSage, mountTrees, type SageMount, type TreeMount } from './plants';
import { DATA, DEFAULT_SLAB, dioramaCut, displayToWorld, lift, pointToReal, toDisplay, trueCut, type Cut, type Rect } from './remap';
import { Terrain, loadSheets } from './sheets';
import { GATE_FALLBACK, PATCHES, downVantage, poseFor, poseVantage, readPoses, type Pose, type Vantage } from './views';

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
  const gate = poseFor('gate', posesJson ? readPoses(posesJson) : {}) ?? GATE_FALLBACK;
  const sad = q.has('saddle') ? (q.get('saddle') as string).split(',').map(Number) : null;
  const eye = num('eye', gate.eye);
  const saddle: [number, number, number] = sad ? [sad[0] || 0, sad[1] || 0, record.gate.slab_h_reads_m + eye] : [gate.east, gate.north, gate.up ?? record.gate.slab_h_reads_m + eye];
  const diorama = q.get('cut') === 'diorama';
  const cut = diorama ? dioramaCut(slab, DATA, saddle, num('R0', 1500), num('s', 2500), num('back', 24500)) : trueCut(slab, saddle);

  // highest ground as drawn: the peaks through the cut
  let top = 0;
  for (const p of record.peaks.list) top = Math.max(top, (toDisplay(cut, p.sheet_top.east_m, p.sheet_top.north_m, p.sheet_top.up_m) as number[])[2]);
  const reach = Math.max(cut.width, cut.depth);
  const baseDepth = Math.max(diorama ? 260 : 600, reach * 0.035);

  const lod: LodOptions = { tau: num('tau', 1), flat: num('flat', 0.35), budget: num('budget', 3.2e6), budgetFar: num('budgetFar', Math.min(2.0e6, num('budget', 3.2e6))), horizon: q.get('horizon') !== '0' };
  // the hour's sky: the rays photograph's cloud, or the same minute clear (the flat outputs of ?debug stay clear)
  const rays = q.get('sky') !== 'plain' && !debug;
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
      min: -200,
      max: top * 1.02 + 6,
      lat: record.gate.lat,
      lon: record.gate.lon,
      upBearingDeg: 270,
    },
    datum: 0,
    // the engine's key at its own strength, a little whiter than its default: at 49 degrees the sun is not yet warm
    sun: { utc, color: 0xfffaf0 },
    camera: {
      fov: 32,
      azimuth: num('az', -12),
      elevation: num('el', 27),
      driftPeriod: frozen === null ? 300 : 0,
      near: diorama ? 0.3 : 0.5,
      // a hand can bring the orbit down to the hill (see `about` in build): 300 m from its top
      ...(diorama ? {} : { minDistance: 300 }),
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
      cut.saddle[2] = sad || gate.up === undefined ? saddleGround + eye : Math.max(saddleGround + 0.8, gate.up);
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
      const wantSky = q.get('sky') !== '0' && !debug;

      // ---- the posed camera
      const poses = posesJson ? readPoses(posesJson) : {};
      let pose: Pose | null = null;
      let vantage: Vantage | null = null;
      let rolled = false;
      const css = (): [number, number] => [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
      const stand = (): void => {
        const [cw, ch] = css();
        if (view === 'down') vantage = downVantage(num('e', 0), num('n', 0), num('ppm', 1), cut, groundAt, ch, camera.far * 0.6);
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
      else if (!q.has('dist')) ctx.rig.setView({ dist: ctx.rig.fittedDistance * num('zoom', 0.85) });
      const onResize = (): void => {
        if (rolled && ctx.rig.isFree) stand();
      };
      window.addEventListener('resize', onResize);
      ctx.onDispose(() => window.removeEventListener('resize', onResize));

      // ---- the sage, on the true ground only: its plants are true size and the diorama's ground is squeezed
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
      if (!diorama && sageArg !== '0' && !debug) {
        const sd = ctx.sunDirection;
        const toSun = (utc === SUN_UTC ? record.sun.rays_photograph.toward_sun_enu : [sd.z, sd.x, sd.y]) as [number, number, number];
        mount = mountSage(ctx.world, terrain, cut, { look: sageArg === 'b' ? 'b' : 'a', sun: toSun, rays: raysAt, cover: coverAt, crest });
        const m = mount;
        ctx.onDispose(() => m.dispose());
      }
      // ---- the trees, on the true ground only, round the hill where he stood (TREES_ON: the default without ?trees=)
      let treeMount: TreeMount | null = null;
      const treesArg = q.get('trees');
      if (!diorama && !debug && (treesArg === null ? TREES_ON : treesArg !== '0')) {
        const sd = ctx.sunDirection;
        const toSun = (utc === SUN_UTC ? record.sun.rays_photograph.toward_sun_enu : [sd.z, sd.x, sd.y]) as [number, number, number];
        // the sun's share of the light on level open ground, from the engine's key and fill
        const key = ctx.sun.color.clone().multiplyScalar(ctx.sun.intensity * Math.max(0.05, toSun[2]));
        const fill = ctx.fill.color.clone().multiplyScalar(ctx.fill.intensity);
        const share = (k: 'r' | 'g' | 'b'): number => key[k] / Math.max(1e-6, key[k] + fill[k]);
        const reach = num('treeReach', 1800);
        treeMount = mountTrees(ctx.world, terrain, cut, {
          at: raysAt,
          reach,
          sun: toSun,
          sunShare: [share('r'), share('g'), share('b')],
          crest,
          trail: drawnTrail(raysAt, coverAt),
          triangles: num('treeTris', 900_000),
          // the island's air between the camera and a tree, and less light on it under the hour's cloud or in the ground's cast shadow
          dress: (m) => {
            const real = w.nodes.realOfWorld(positionWorld);
            const sunHere = w.air.deck(real).a.mul(w.nodes.shadow(real.xy));
            (m as unknown as { outputNode: unknown }).outputNode = vec4(w.air.apply(output.rgb.mul(mix(float(0.5), float(1), sunHere)), real), output.a);
            m.needsUpdate = true;
          },
        });
        U.treesAt.value.set(raysAt[0], raysAt[1], reach);
        const tm = treeMount;
        ctx.onDispose(() => tm.dispose());
      }
      U.sageOn.value = mount ? 1 : 0;
      U.stand.value = sageArg === 'b' ? 0.55 : 1;
      U.nearOn.value = q.get('near') === '0' ? 0 : 1;

      // ---- the orbit's centre: the slab's middle from afar, the hill where he stood once a hand brings the camera
      // in. The engine's rig turns about one fixed point; the camera it has placed is carried across here, by the
      // same amount at every azimuth, so the turn stays a turn.
      const slide = !diorama && q.get('about') !== 'centre';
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
          camera.lookAt(target);
          camera.updateMatrixWorld();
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
        const camReal = pointToReal(cut, camD[0], camD[1], camD[2]);
        const over = camD[0] > cut.rect.west && camD[0] < cut.rect.east && camD[1] > cut.rect.south && camD[1] < cut.rect.north;
        const yRef = over ? ground.displayHeight(camD[0], camD[1]) : 0;
        ground.update(camera, camD, camReal, yRef, ctx.renderer.domElement.height);
        if (mount) mount.update(_dt, frozen ?? t, camera);
        if (treeMount) treeMount.update(_dt, frozen ?? t, camera, ctx.renderer.domElement.height);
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
          cut: { diorama: cut.diorama, R0: cut.R0, s: cut.s, saddle: cut.saddle, rect: cut.rect, width: cut.width, depth: cut.depth },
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
