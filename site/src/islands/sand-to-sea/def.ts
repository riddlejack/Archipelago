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
  Fn, cameraPosition, color, densityFogFactor, float, fog, mix, output, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { groundGeometry } from '../slab';
import { loadTexture } from '../textures';
import { bearingToWorld } from '../sun';
import type { IslandContext, IslandDef } from '../types';
import { createCrestPlumes, findBrinks } from './dust';
import { SAND_SKY_SHARE } from './sand';
import { type Layout, createGroundMaterial, orientation, slabToWorld, worldToSlab } from './ground';
import { type Arrival, createArrival, sandToSeaDescent } from './arrival';
import { type CapeSheets, capeDaylight, loadCapeSheets } from './cape-ground';
import { createCapeTrees } from './cape-trees';
import { LIGHTHOUSE, createLighthouse } from './lighthouse';
import { type WormToy, createWormToy } from './worm';

const ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/sand-to-sea`;
/** The island's minute: his dune photograph's own (DSC_5106, 16:43 GMT; the sun stands 25 degrees up), the director's
 * ruling of October 8. The wind is that minute's on the room's hourly record (the bake carries it between its hours). */
export const DUNES_UTC = '2025-04-03T16:43:00Z';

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
  composition: { duneField: { toX: number }; capeMeasuredFromX: number; judging?: { x: number; z: number } };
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

/** The light under the dome (round three): the sun's strength, the environment's (the dome's light on everything, as a
 *  share of the dome as shown) and the ground's bounce in it (linear, what the lit sand and stone throw back up). */
export const DAY = { sun: 2.85, fill: 1.2, env: 0.12, bounce: [0.2, 0.13, 0.07] as [number, number, number] };

export async function loadSandToSea(layout: Layout = 't', q = new URLSearchParams(location.search)) {
  const dir = `${ROOT}/${layout}`;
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
  const [heights, meta] = (await Promise.all([json(`${dir}/heights.json`), json(`${dir}/meta.json`)])) as [any, SlabMeta];
  const { L, W } = meta.size;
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
  /** the measured cape's ground from the orthophoto and the canopy, where the bake has written it */
  let capeSheets: CapeSheets | null = null;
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

  const def: IslandDef = {
    id: 'sand-to-sea',
    heights: { bin: `${dir}/heights.bin`, meta: heights },
    // (?utc= moves the sun, for looking. 3.3: with the sun 25 degrees up a level back comes out at his frame's lit sand,
    // 200 150 85 against his 196 to 208, 140 to 156, 71 to 87; it was 2.7 for the 34 degrees of 16:00. Under the
    // dome the sky's light adds to it, so the sun is a little less: DAY.sun.)
    sun: { utc: q.get('utc') ?? DUNES_UTC, color: new THREE.Color().setRGB(1.0, 0.94, 0.84), intensity: Number(q.get('sun') ?? (domed ? DAY.sun : 3.3)) },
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
    sky: domed ? { map: `${ROOT}/sky.png`, sunGlow: 0.5 } : undefined,
    // The air: his far lees in DSC_5106 (86 49 15 at the frame's far left, a few hundred metres off) are within a few
    // levels of his nearest (92 54 16), so over the erg's own distances the haze takes under 3 per cent (a visibility
    // of 25 km or more); the low sky's dusty white (233 236 230) says it is not clear air either. 25 km: from the
    // orbit a light veil over the far end of the slab, none near.
    air: domed ? { visibility: Number(q.get('vis') ?? 60000) } : undefined,
    camera: {
      fov: 30,
      azimuth: Number(q.get('az') ?? (layout === 'b' ? 0 : -14)),
      elevation: Number(q.get('el') ?? 30),
      // the slab is long and low: stand nearer than the engine's default, which fits the slab's whole box
      distance: Number(q.get('dist') ?? Math.max(L, W) * (layout === 'b' ? 1.75 : 1.42)),
      // (the opening's nearest view; `limits` below sets it by place)
      minDistance: Math.max(L, W) * (layout === 'b' ? 1.0 : 0.8),
      // section 12's lower angles: at 10 degrees the cape's faces and the sea read from every side (at 6 the sea
      // mirrors the pale horizon and reads as ice)
      minElevation: 10,
      target: [0, 35, 0],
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
        const ergTo = meta.composition.duneField.toX + 30, capeFrom = meta.composition.capeMeasuredFromX;
        let d = 6 + (45 - 6) * s(ergTo - 20, ergTo + 40, xs);
        d += (35 - d) * s(capeFrom - 40, capeFrom + 10, xs);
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
    slab: { baseDepth: 85, ...(domed && q.get('plinth') !== '1' ? { plinth: false as const } : {}) },
    // The sea at the cape (the engine's solver; the manual, WATER, the domain and its open edges), layout t only;
    // on by default (`?sea=stand-in` for the old flat sheet; see engineSea). Layout t: world x = slab x - 720, z = 360 - slab z.
    // Slab x 130 to 1440, the whole depth: the cove at the wadi's mouth, the far edge's small cove and the cape end;
    // the -x side (slab x 130) stands 1.3 m or more over the sea along its length. (islands-core-3's lines.)
    water: engineSea ? {
      level: 0,
      domain: [-590, -360, 720, 360],
      grid: [786, 432], // 1.67 m cells; [1048, 576] is 1.25 m at about twice the cost
      // the sea runs on past the cut on three sides: back (-z, upwind), front (+z) and tip (+x)
      openEdges: ['-z', '+z', '+x'],
      // the record has wind only (ERA5, 6 April 2025 19:00 GMT: 18.9 mph from 283, gusts 25.7): a sea grown over a
      // 100 km fetch by JONSWAP's fetch laws (Hs 1.36 m, Tp 5.9 s; fully grown 1.53 m), from the wind's bearing
      swell: { height: 1.4, period: 6, from: 283 },
      // the wind sea carries only the young chop over it (13 km of fetch: Hs 0.56 m, peak 13 m), everywhere; the
      // solver's sea above is the grown part, with the cape's shelter, reflection and run-up
      wind: { speed: 18.9 * 0.44704, from: 283, fetch: 13000 }, // meta.json wind.formentor
      look: {
        // the Balearic sea over limestone: clearer than Australia's (red goes first, then green, blue last)
        absorption: [0.45, 0.075, 0.04],
        deep: 0x1d4f7a,
        milk: 0xa4cbd0,
        foaming: { life: [8, 3], breaking: 3, impact: 2.5, swash: 0.9, drying: 30 },
      },
    } : undefined,
    descent: door.spec,

    ground: async (ctx) => {
      const [masks, aux, normal, ripples, rockTile, rockTone, noise, cape] = await Promise.all([
        load(`${dir}/masks.png`), load(`${dir}/aux.png`), load(`${dir}/normal.png`), load(`${ROOT}/ripples.png`),
        // the stone: the photographed sets (rock.ts; pipeline/island_sand_to_sea_stone.py), or the grown tile (?stone=grown)
        ...(stone === 'grown'
          ? [loadOr(`${ROOT}/rock.png`, [128, 128, 255, 128]), loadOr(`${ROOT}/rock-tone.png`, [128, 128, 128, 255])]
          : [loadOr(`${ROOT}/stone.webp`, [128, 128, 128, 128]), loadOr(`${ROOT}/stone-tone.webp`, [128, 128, 207, 246])]),
        loadData(`${ROOT}/noise.png`), q.get('cape') === 'painted' ? Promise.resolve(null) : loadCapeSheets(dir),
      ]);
      capeSheets = cape;
      ctx.onDispose(() => [masks, aux, normal, ripples, rockTile, rockTone, noise, cape?.albedo, cape?.cover, cape?.tones].forEach((t) => t?.dispose()));
      noiseTile = noise;
      const material = createGroundMaterial({
        layout, L, W, masks, aux, normal, ripples, rockTile, rockTone, noise, windTo, windMs, stone,
        capeFromX: meta.composition.capeMeasuredFromX, duneToX: layout === 't' ? meta.composition.duneField.toX : undefined,
        sunDir: ctx.sunDirection.toArray() as [number, number, number], cape,
        // (under the dome the sand keeps the sky light it had under the old fill of 0.5: the lift is for the stone)
        sandSkyShare: domed ? (SAND_SKY_SHARE * 0.5) / Number(q.get('fill') ?? DAY.fill) : undefined,
      });
      sandUniforms = material.sandUniforms;
      groundFilled = material.ready;
      // on by default for Jack's review (director, October 8, evening); ?worm=0 turns it off
      if (q.get('worm') !== '0') forWorm = { material, normal, ripples };
      const mesh = new THREE.Mesh(groundGeometry(ctx.heightfield!), material);
      mesh.name = 'sand to sea ground';
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = ctx.order.ground;
      // the cape's warm bounce goes with the sun on its neighbours (cape-ground.ts): 1 1 1 at the island's day. Set as
      // the ground is drawn, so it follows a held descent too (a frame callback does not run while the island rests)
      {
        const dayColor = ctx.sun.color.clone(), dayK = ctx.sun.intensity * Math.max(ctx.sunDirection.y, 0.05);
        mesh.onBeforeRender = () => {
          const k = (ctx.sun.intensity * Math.max(ctx.sunDirection.y, 0)) / dayK;
          capeDaylight.value.setRGB(k * ctx.sun.color.r / dayColor.r, k * ctx.sun.color.g / dayColor.g, k * ctx.sun.color.b / dayColor.b);
        };
      }
      return mesh;
    },

    build: (ctx) => {
      const hf = ctx.heightfield!;
      places.ctx = ctx;
      ctx0 = ctx;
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
      const duneEnd = meta.composition.duneField.toX + (layout === 't' ? 20 : 70);
      const inDunes = (x: number, z: number) => worldToSlab(layout, L, W, x, z)[0] < duneEnd;
      const emitters = findBrinks(ctx.heightAt, [min[0] + 4, min[1] + 4], [-min[0] - 4, -min[1] - 4], windTo, 3, inDunes);
      const plumes = createCrestPlumes({
        emitters, count: Number(q.get('plumes') ?? 60000), windTo, windMs, noise: noiseTile!,
        sunDir: ctx.sunDirection.toArray() as [number, number, number], ground: { tex: htex, min, size },
      });
      plumes.renderOrder = ctx.order.afterWater;
      if (emitters.length) ctx.world.add(plumes);
      if (q.has('veil')) plumes.plumeUniforms.amount.value = Number(q.get('veil'));
      if (q.has('blow') && sandUniforms) sandUniforms.blow.value = Number(q.get('blow'));
      if (q.has('ripple') && sandUniforms) sandUniforms.ripple.value = Number(q.get('ripple'));
      places.uniforms = { sand: sandUniforms, plumes: plumes.plumeUniforms };

      // the lighthouse at OpenStreetMap's node, its group's origin where lighthouse.ts asks (LIGHTHOUSE.groupY, 188.2
      // m: everything inside it stands at its surveyed height less that); the lamp from its own frame
      const LH = LIGHTHOUSE as typeof LIGHTHOUSE & { groupY?: number; lampLocal?: THREE.Vector3; vantageLocal?: THREE.Vector3 };
      const GROUP_Y = LH.groupY ?? 210 - LIGHTHOUSE.lampHeight;
      const [lx, lz] = toWorld(meta.lighthouse.x, meta.lighthouse.z);
      const lh = createLighthouse(Math.max(3, GROUP_Y - SEA - ctx.heightAt(lx, lz) + 4));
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

      // the cape's pines and the maquis' shrubs near the camera, where the real place has them (cape-trees.ts)
      if (capeSheets && !q.has('notrees')) {
        const sheets = capeSheets;
        // (held: the trees are in the scene when the engine compiles it, so their pipelines are made before the reveal,
        // not the first time the camera comes near the cape: 92 pipelines and a 117 ms frame on the core's zoom)
        ctx.hold(fetch(`${dir}/${sheets.meta.trees.file}`).then((r) => (r.ok ? r.json() : null)).then((doc) => {
          if (!doc || !places.ctx) return;
          const wf = meta.wind.formentor ?? meta.wind.dunes;
          const w = bearingToWorld(wf.towardDeg, 0, up);
          const trees = createCapeTrees({
            crowns: doc.crowns, toWorld, heightAt: ctx.heightAt, noise: noiseTile!, windTo: [w[0], w[2]], windMs: wf.mph * 0.44704,
            reach: q.has('reach') ? Number(q.get('reach')) : undefined, ctx,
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
          ctx, layout: orientation(layout), L, W, duneToX: meta.composition.duneField.toX, toWorld, groundMaterial: forWorm.material,
          normal: forWorm.normal, ripples: forWorm.ripples, noise: noiseTile!, windTo, windMs, ground: { tex: htex, min, size }, q,
        });
      }

      // the door: the camera down to the hill as night falls, the dark (arrival.ts); the old lab switch plays the same
      const seam = {
        ctx, vantage: places.vantage, lamp: places.lamp, lampGlow: lh.lamp, dusk: meta.sun.formentorDusk, upBearing: up,
        sand: sandUniforms, plumes: plumes.plumeUniforms, ...(toBackdrop ? { standInSea: { toBackdrop } } : {}),
        dome: domed ? { env: ENV, haze: hazeDay } : null,
        roads: (meta.roads ?? []).filter((r) => r.measured).map((r) => r.points.map(([xs, zs, y]) => {
          const [wx, wz] = toWorld(xs, zs);
          return [wx, y, wz] as [number, number, number];
        })),
      };
      door.attach(seam);
      if (q.has('arrive') || q.has('arriveAt')) places.arrival = createArrival(seam);

      // the clock: `?t=` holds it (a capture wants the same frame twice)
      const held = q.has('t') ? Number(q.get('t')) : null;
      const clock = uniform(0);
      ctx.onFrame((_dt, t) => {
        const now = held ?? t;
        clock.value = now;
        if (sandUniforms) sandUniforms.time.value = now;
        plumes.plumeUniforms.time.value = now;
      });
    },
  };
  return { def, places };
}
