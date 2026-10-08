// Sand to sea: a composed slab, not a map. Dunes at one end, placed from the phone's GPS fix on the dune photographs
// (30.24 N, 5.60 W, south-east of Zagora) and shaped by that afternoon's modelled wind; the foothills greening across
// the middle; the last 830 m of Cap de Formentor, measured (IGN's 5 m model, OpenStreetMap), with the lighthouse, at
// the sea end. By day: the sun of 3 April 2025, 16:43 GMT, at the dunes (the minute of his dune photograph, DSC_5106;
// the wind is the record's for that minute, in the bake's meta.json). The ground is this island's own
// (ground.ts: sand, stone, scrub laid by baked sheets); the engine hangs the skirts and the plinth from it.
//
// Two layouts for Jack to choose between (the same pieces): `a`, the arc left to right; `b`, the arc front to back.
// Everything baked is under site/public/_islands/sand-to-sea/<layout>/ (pipeline/island_sand_to_sea.py); the tiles the
// materials read (ripples, rock, noise) are beside the layouts.
//
// Stand-ins on this island, by name: the sea (a flat sheet coloured by depth until the engine's water lands), and
// the stone's tile if rock.png has not been baked (a flat grey).
import * as THREE from 'three/webgpu';
import {
  cameraPosition, color, densityFogFactor, float, fog, mix, positionWorld, smoothstep, texture, uniform, vec2, vec3,
} from 'three/tsl';
import { groundGeometry } from '../slab';
import { bearingToWorld } from '../sun';
import type { IslandContext, IslandDef } from '../types';
import { createCrestPlumes, findBrinks } from './dust';
import { type Layout, createGroundMaterial, slabToWorld } from './ground';
import { type Arrival, createArrival } from './arrival';
import { LIGHTHOUSE, createLighthouse } from './lighthouse';
import { type WormToy, createWormToy } from './worm';

const ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/sand-to-sea`;
/** The island's minute: his dune photograph's own (DSC_5106, 16:43 GMT; the sun stands 25 degrees up), the director's
 * ruling of October 8. The wind is that minute's on the room's hourly record (the bake carries it between its hours). */
export const DUNES_UTC = '2025-04-03T16:43:00Z';

/** What the bake's meta.json holds that the island reads. */
export interface SlabMeta {
  size: { L: number; W: number };
  wind: { dunes: { fromDeg: number; towardDeg: number; mph: number; gustMph: number } };
  lighthouse: { x: number; z: number; groundY: number };
  vantage: { x: number; z: number; groundY: number; hilltop?: { x: number; z: number; groundY: number } };
  composition: { duneField: { toX: number }; capeMeasuredFromX: number };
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
const loader = new THREE.TextureLoader();
const load = (url: string) => loader.loadAsync(url);
/** A baked tile that may not exist yet: a 1 x 1 stand-in of the given colour takes its place. */
async function loadOr(url: string, rgba: [number, number, number, number]) {
  try {
    return await load(url);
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

export async function loadSandToSea(layout: Layout = 'a', q = new URLSearchParams(location.search)) {
  const dir = `${ROOT}/${layout}`;
  const [heights, meta] = (await Promise.all([json(`${dir}/heights.json`), json(`${dir}/meta.json`)])) as [any, SlabMeta];
  const { L, W } = meta.size;
  const up: number = heights.up_bearing_deg;
  const toWorld = (xs: number, zs: number) => slabToWorld(layout, L, W, xs, zs);
  const w3 = bearingToWorld(meta.wind.dunes.towardDeg, 0, up);
  const windTo: [number, number] = [w3[0], w3[2]];
  const windMs = meta.wind.dunes.mph * 0.44704;
  const TERRACE_Y = 210 - LIGHTHOUSE.lampHeight; // the charted focal plane less the lamp's height over the terrace

  const places: SandToSeaPlaces = {
    layout, meta, upBearing: up, toWorld, ctx: null, uniforms: null, worm: null, arrival: null,
    vantage: new THREE.Vector3(), lamp: new THREE.Vector3(),
  };
  let sandUniforms: any = null;
  let noiseTile: THREE.Texture | null = null;
  /** what the worm toy takes from the ground (only kept with `?worm`) */
  let forWorm: { material: THREE.Material; normal: THREE.Texture; ripples: THREE.Texture } | null = null;

  const def: IslandDef = {
    id: 'sand-to-sea',
    heights: { bin: `${dir}/heights.bin`, meta: heights },
    // (?utc= moves the sun, for looking. 3.3: with the sun 25 degrees up a level back comes out at his frame's lit sand,
    // 200 150 85 against his 196 to 208, 140 to 156, 71 to 87; it was 2.7 for the 34 degrees of 16:00)
    sun: { utc: q.get('utc') ?? DUNES_UTC, color: new THREE.Color().setRGB(1.0, 0.94, 0.84), intensity: Number(q.get('sun') ?? 3.3) },
    light: {
      exposure: Number(q.get('exp') ?? 0.85),
      // the fill is the open afternoon sky over warm ground; the sand takes only a share of it (ground.ts)
      fill: {
        sky: new THREE.Color().setRGB(0.66, 0.76, 0.94),
        ground: new THREE.Color().setRGB(0.52, 0.42, 0.3),
        intensity: Number(q.get('fill') ?? 0.5),
      },
    },
    camera: {
      fov: 30,
      azimuth: Number(q.get('az') ?? (layout === 'a' ? -14 : 0)),
      elevation: Number(q.get('el') ?? 30),
      // the slab is long and low: stand nearer than the engine's default, which fits the slab's whole box
      distance: Number(q.get('dist') ?? Math.max(L, W) * (layout === 'a' ? 1.42 : 1.75)),
      // The nearest view is the nearest that holds (ISLANDS section 9): from closer than this the scrub is a stain
      // and the 2 m ground shows its facets. Widen it as detail lands.
      minDistance: Math.max(L, W) * (layout === 'a' ? 0.8 : 1.0),
      minElevation: 16,
      target: [0, 35, 0],
    },
    slab: { baseDepth: 85 },

    ground: async (ctx) => {
      const [masks, aux, normal, ripples, rockTile, rockTone, noise] = await Promise.all([
        load(`${dir}/masks.png`), load(`${dir}/aux.png`), load(`${dir}/normal.png`), load(`${ROOT}/ripples.png`),
        loadOr(`${ROOT}/rock.png`, [128, 128, 255, 128]), loadOr(`${ROOT}/rock-tone.png`, [128, 128, 128, 255]),
        loadData(`${ROOT}/noise.png`),
      ]);
      ctx.onDispose(() => [masks, aux, normal, ripples, rockTile, rockTone, noise].forEach((t) => t.dispose()));
      noiseTile = noise;
      const material = createGroundMaterial({
        layout, L, W, masks, aux, normal, ripples, rockTile, rockTone, noise, windTo, windMs,
        capeFromX: meta.composition.capeMeasuredFromX,
        sunDir: ctx.sunDirection.toArray() as [number, number, number],
      });
      sandUniforms = material.sandUniforms;
      if (q.has('worm')) forWorm = { material, normal, ripples };
      const mesh = new THREE.Mesh(groundGeometry(ctx.heightfield!), material);
      mesh.name = 'sand to sea ground';
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = ctx.order.ground;
      return mesh;
    },

    build: (ctx) => {
      const hf = ctx.heightfield!;
      places.ctx = ctx;

      // the ground's height as a texture (row 0 the far edge), for the veil and the stand-in sea
      const htex = new THREE.DataTexture(hf.y, hf.nx, hf.nz, THREE.RedFormat, THREE.FloatType);
      htex.needsUpdate = true;
      ctx.onDispose(() => htex.dispose());
      const min: [number, number] = [-hf.width / 2, -hf.depth / 2];
      const size: [number, number] = [hf.width, hf.depth];

      // the veil off the crests: brinks inside the dune field only
      const duneEnd = meta.composition.duneField.toX + 70;
      const inDunes = (x: number, z: number) => (layout === 'a' ? x + L / 2 : L / 2 - z) < duneEnd;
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

      // the lighthouse on its terrace (188 m: the focal plane less the lamp's measured height)
      const [lx, lz] = toWorld(meta.lighthouse.x, meta.lighthouse.z);
      const lh = createLighthouse(Math.max(3, TERRACE_Y - ctx.heightAt(lx, lz) + 4));
      lh.position.set(lx, TERRACE_Y, lz);
      lh.rotation.y = ((up - 315) * Math.PI) / 180; // the model's +x is bearing 45, as layout A's world x is
      ctx.world.add(lh);
      places.lamp.set(lx, TERRACE_Y + LIGHTHOUSE.lampHeight, lz);

      // where he stood. The phone's fix on the tripod frame is on the knoll's slope at 183 m; the long exposure's own
      // geometry (its sea horizon crosses the house 2.9 m above the terrace, 346 m away) puts the lens 5.6 m above
      // the terrace, about 194 m: some 10 m up the slope from the fix. So: from the fix towards the knoll's top,
      // the first ground that carries a tripod at that height. (Derived; the choices page asks him.)
      const EYE_Y = TERRACE_Y + 5.6;
      const fix = toWorld(meta.vantage.x, meta.vantage.z);
      let [vx, vz] = fix;
      const top = meta.vantage.hilltop ? toWorld(meta.vantage.hilltop.x, meta.vantage.hilltop.z) : null;
      if (top) {
        const d = Math.hypot(top[0] - fix[0], top[1] - fix[1]);
        for (let step = 0; step <= Math.min(d, 60); step += 0.5) {
          const x = fix[0] + ((top[0] - fix[0]) / d) * step, z = fix[1] + ((top[1] - fix[1]) / d) * step;
          vx = x; vz = z;
          if (ctx.heightAt(x, z) + 1.5 >= EYE_Y) break;
        }
      }
      places.vantage.set(vx, ctx.heightAt(vx, vz) + 1.5, vz);

      // STAND-IN: the sea as a flat sheet, clear over the shallows and blue with depth, until the engine's water
      // (matt on purpose: a flat sheet with a mirror's gloss throws one blown glare at the low sun)
      const sea = new THREE.MeshPhysicalNodeMaterial({ transparent: true, roughness: 0.55, metalness: 0, specularIntensity: 0.25 });
      const bed = texture(htex, vec2(positionWorld.x, positionWorld.z).sub(vec2(...min)).div(vec2(...size))).r;
      const depth = bed.negate();
      const murk = float(1).sub(depth.mul(-0.11).exp()); // Beer-Lambert, by eye
      sea.colorNode = mix(vec3(0.07, 0.42, 0.44), vec3(0.008, 0.07, 0.19), smoothstep(0.0, 1.0, murk));
      sea.opacityNode = smoothstep(0.0, 0.35, depth).mul(mix(float(0.55), float(0.97), murk));
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(hf.width, hf.depth).rotateX(-Math.PI / 2), sea);
      sheet.name = 'sea (stand-in)';
      sheet.renderOrder = ctx.order.water;
      sheet.receiveShadow = true;
      ctx.world.add(sheet);

      // For looking at the sand beside his photograph only (?sky): the photographs' own sky round the camera (pale
      // sage overhead, nearly white low down and towards the sun) and their dust in the air, which takes the far
      // dunes towards that white. The island itself stands in the void.
      if (q.has('sky')) {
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
          ctx, layout, L, W, duneToX: meta.composition.duneField.toX, toWorld, groundMaterial: forWorm.material,
          normal: forWorm.normal, ripples: forWorm.ripples, noise: noiseTile!, windTo, windMs, ground: { tex: htex, min, size }, q,
        });
      }

      // the seam, behind its switch: the camera down to the hill as night falls, the dark, his photograph (arrival.ts)
      if (q.has('arrive') || q.has('arriveAt')) {
        places.arrival = createArrival({
          ctx, vantage: places.vantage, lamp: places.lamp, lampGlow: lh.lamp, dusk: meta.sun.formentorDusk, upBearing: up,
          sand: sandUniforms, plumes: plumes.plumeUniforms,
          roads: (meta.roads ?? []).filter((r) => r.measured).map((r) => r.points.map(([xs, zs, y]) => {
            const [wx, wz] = toWorld(xs, zs);
            return [wx, y, wz] as [number, number, number];
          })),
        });
      }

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
