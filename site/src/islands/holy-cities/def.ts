// The Holy Cities island on the shared engine (site/src/islands, manual in types.ts): the Vatican, St Peter's and
// its square, as built geometry on a supplied ground. The model is plain buffers (types.ts, index.ts); this file
// sets them into the engine's world and lights them for the island's hour.
//
// THE SLAB (frame.ts SLAB). 256 m across by 550 m deep: from behind the apse to just past the mouth of the square,
// and a margin outside each arm of the colonnade. The engine's world has the slab centred on the origin with its near
// edge at +z; here the near edge is the square's east end and the far edge the apse, so the first view looks up the
// axis at the façade and the dome, as a visitor walking up Via della Conciliazione has it. World x = metres north
// of the axis, world z = metres east along it, both from the slab's centre (SLAB, in frame.ts's site coordinates).
//
// THE HOUR (the address's ?hour=). The default is Palm Sunday at 10:15 (round two's plan, approved October 8).
//   palm      13 April 2025, 10:15 CEST (08:15 UTC), the procession going up the axis to the altar: the real sun
//             (117.5 degrees, 39.5 up) behind the record's 7/8 mid and high deck (altocumulus and altostratus with
//             cirrostratus over them, nothing below 1,500 m, 15 to 20 km visibility, brief sun: the references file
//             docs/references/2026-10-08-palm-sunday-2025-and-vatican-data.md). So the drawn sky carries most of the
//             light and a soft key from the sun's bearing gives the stone its direction and soft shadows (PALM, below)
//   evening   the afterglow as a weak key from the west-north-west, a deep blue fill, the openings lit from within
//             (night one's default)
//   morning   Palm Sunday, 13 April 2025, 09:30: the real sun's bearing, under the day's full overcast (ERA5 has 99
//             to 100 percent cloud; the room's _palms-wind.json), so a soft key and a high fill (night one's day)
//   noon      14 April 2025, 12:12, the minute of Jack's photograph of the square from the dome, with a clear sun:
//             for checking the model against that frame, not a look
// Also ?only=dome,square,... (which modules are built), ?look=clay (plain stand-in tones in place of the materials)
// and ?look=flat (one dark tone on white: silhouettes).
// ?fronds=0 leaves out the palm fronds at the colonnade's foot and their wind (fronds.ts). ?wind=plain leaves the
// hour's gusts off the paving (they are drawn there faintly as they cross: wind.ts, materials.ts).
//
// THE CAMERA (firstView and the frame hook in build, below). The slab is long and the dome stands 140 m over its far
// half, so one fixed point to turn about cannot serve both ends of the zoom: about the slab's middle the whole island
// sits centred in the window but the dome leaves its top as the camera comes in; about the façade's foot the dome
// holds at the nearest but the slab sits low and runs out of the bottom. So the point the orbit turns about follows
// the zoom: the slab's middle at the first view's distance and beyond, the façade's foot (night one's centre, the
// one its nearest views were checked from) at the nearest. The first view's distance is fitted to the window as the
// engine fits a slab's box (camera.ts), with the dome in the reckoning. The engine has no such centre yet (asked for
// in CORE-REQUESTS.md, October 8): the hook places the camera after the rig has, on the rig's own azimuth, elevation
// and distance, and if the engine ever runs its hooks before the rig the orbit simply turns about `camera.target`.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Vector3,
  type Material,
} from 'three/webgpu';
import { bearingToWorld, sunPosition } from '../sun';
import type { IslandContext, IslandDef } from '../types';
import { AXIS_BEARING, DOME_ALONG, FLOOR_Y, ORIGIN, SLAB, bearing } from './frame';
import { addFronds } from './fronds';
import { buildIsland } from './index';
import { groundY } from './levels';
import { PART_VARIANTS, makeMaterials } from './materials';
import { windTime } from './wind';
import { windAt } from '../../pages/photography/holy-cities/_palms-wind';
import type { MaterialId, Part } from './types';

export { SLAB };
const WIDTH = SLAB.s1 - SLAB.s0;
const DEPTH = SLAB.a1 - SLAB.a0;
/** The part that is the slab's ground (square.ts). */
const GROUND = 'square.ground';
/** The far edge looks west down the axis. */
const UP_BEARING = (AXIS_BEARING + 180) % 360;
/** How far the slab's flat base lies below the paving at the obelisk's foot. */
const BASE = 26;
const RAD = Math.PI / 180;

/** The orbit: where it starts (from over the square's mouth, north of the axis, looking up it at the façade and the
 *  dome), the nearest it comes (what the masses hold at: ISLANDS.md section 9), and the point it turns about there. */
const ORBIT = { azimuth: 46, elevation: 21, fov: 32, nearest: 470, focus: [0, 18, -25] as [number, number, number] };
/** `camera.target`: where the orbit turns about if the frame hook's centre is ever not applied (between the two). */
const TARGET: [number, number, number] = [0, 8, 0];

/** The first view for a window of this shape (width over height): the distance at which the whole island, the
 *  slab with its plinth and the dome over it, stays inside the window through a turn at the starting elevation, and
 *  the height of the point on the slab's middle to turn about so that the first view is centred top to bottom. */
function firstView(aspect: number): { distance: number; y: number } {
  const hw = WIDTH / 2 + WIDTH * 0.022, hd = DEPTH / 2 + WIDTH * 0.022, zDome = DOME_ALONG - (SLAB.a0 + SLAB.a1) / 2;
  // the plinth's corners and the corners of what stands at the slab's edge; the cross, and the dome's shoulder
  const pts: number[][] = [[0, FLOOR_Y + 132.75, zDome]];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx * hw, -(BASE + WIDTH * 0.012), sz * hd], [sx * hw, 25, sz * hd]);
  for (let k = 0; k < 8; k++) pts.push([30 * Math.cos(k * 0.7854), FLOOR_Y + 72, zDome + 30 * Math.sin(k * 0.7854)]);
  const t = Math.tan((ORBIT.fov * RAD) / 2), ce = Math.cos(ORBIT.elevation * RAD), se = Math.sin(ORBIT.elevation * RAD);
  /** How far the island reaches in the frame from azimuth a: to the side, down and up, the window's edges at 1. */
  const reach = (a: number, d: number, y: number): [number, number, number] => {
    const s = Math.sin(a * RAD), c = Math.cos(a * RAD);
    let side = 0, lo = Infinity, hi = -Infinity;
    for (const [px, py, pz] of pts) {
      const along = px * s + pz * c, depth = d - along * ce - (py - y) * se;
      const v = ((py - y) * ce - along * se) / depth / t;
      side = Math.max(side, Math.abs(px * c - pz * s) / depth / t / aspect);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [side, lo, hi];
  };
  let near = 420, far = 20000, y = 0;
  for (let i = 0; i < 26; i++) {
    const d = (near + far) / 2;
    let a = -300, b = 300;
    for (let j = 0; j < 20; j++) {
      y = (a + b) / 2;
      const r = reach(ORBIT.azimuth, d, y);
      if (r[1] + r[2] > 0) a = y;
      else b = y;
    }
    let inside = true;
    for (let k = 0; k < 24 && inside; k++) {
      const r = reach(ORBIT.azimuth + 15 * k, d, y);
      inside = r[0] <= 0.94 && -r[1] <= 0.93 && r[2] <= 0.93;
    }
    if (inside) far = d;
    else near = d;
  }
  return { distance: far, y };
}

export type Hour = 'palm' | 'evening' | 'morning' | 'noon';
export const HOURS: Record<Hour, { utc: string }> = {
  palm: { utc: '2025-04-13T08:15:00Z' },
  evening: { utc: '2025-04-13T17:44:22Z' },
  morning: { utc: '2025-04-13T07:30:00Z' },
  noon: { utc: '2025-04-14T10:12:08Z' },
};

/** The palm hour's light, sky and air (THE HOUR, at the head of this file). Values from Jack's frames, sampled in
 *  their sRGB (each box x, y, w, h in pixels of the 2200 px rendition, a mean in linear light):
 *    the sky   DSC_7086 (-009, 11:51, looking north across the square at the north hemicycle): the top edge
 *              40-2160 x 10-70, 239,248,255; just over the colonnade 1300,200,200,40, 235,245,253. DSC_6834 (-001,
 *              09:12, looking west-north-west at the façade): the top right corner 2140,4,56,56, 229,242,255. Both are
 *              clipped in blue: a bright, cool, nearly white deck, a little darker and bluer away from the sun (west
 *              north-west) than across it (north). Nothing in his frames is a cream sky toward the basilica; the
 *              sun's side (east-south-east, over the Tiber) is the bright one at this hour.
 *    the stone DSC_6834's clean shafts of the lower order 695,300,50,300 and 955,300,45,300: 193,189,186 and
 *              200,197,193 (the façade faces the sun's side, 29 degrees off it). The exposure is set so that the
 *              same shafts come out at that value and hue from 110 m (materials.ts holds the stone's albedo).
 *  The key is the sun dimmed by the deck (a disc seen through altostratus: soft shadows, its direction kept), and the
 *  drawn sky is most of the light: its glow round the sun is the deck's bright side. Estimated, the split between
 *  them: about a quarter of the light on level stone comes straight from the sun. */
const PALM = {
  sun: { color: 0xfffaf2, intensity: 1.5 },
  light: { exposure: 1, tone: 'neutral', sky: { zenith: 0xf3f5f6, horizon: 0xc4cad0, ground: 0x8e8a83, intensity: 1, glow: 1.1 } },
  // the void as shown until the core's sky lands: the deck's pearl at the window's middle, its grey at the corners
  void: { centre: 0xe2e7ea, corner: 0xb4bcc3 },
  // the sky by bearing (the core draws it when its piece lands): pearl overhead everywhere; the horizon brightest and
  // warmest on the sun's side (117 degrees, over the Tiber), a cooler grey toward the basilica (west) as DSC_6834's
  // corner has it, DSC_7086's paler cool white to the north
  sky: {
    stops: [
      { bearing: 0, zenith: 0xeef1f3, horizon: 0xe3e9ee, below: 0xb9bec2, nadir: 0x8e8a83 },
      { bearing: 117, zenith: 0xf1f2f2, horizon: 0xeeefec, below: 0xc2c3c0, nadir: 0x8e8a83 },
      { bearing: 200, zenith: 0xeef1f3, horizon: 0xe4e8ea, below: 0xbabdbf, nadir: 0x8e8a83 },
      { bearing: 288, zenith: 0xebeff2, horizon: 0xd8e1e8, below: 0xb1b8be, nadir: 0x8e8a83 },
    ],
    sunGlow: 0.5,
  },
  // the meteorological range of the morning's synops (Ciampino, 06 and 09 UTC): 15 to 20 km
  air: { visibility: 17500 },
} as const;

/** Plain stand-in tones (?look=clay), for looking at the geometry without the materials. */
const CLAY: Record<MaterialId, { color: number; roughness: number; metalness?: number }> = {
  travertine: { color: 0xd9cfbd, roughness: 0.82 },
  lead: { color: 0x7d8288, roughness: 0.6, metalness: 0.2 },
  tile: { color: 0xb0836a, roughness: 0.9 },
  paving: { color: 0x6f6d6c, roughness: 0.92 },
  granite: { color: 0xb0736a, roughness: 0.7 },
  gilt: { color: 0xd0a040, roughness: 0.35, metalness: 0.9 },
  bronze: { color: 0x4a4038, roughness: 0.55, metalness: 0.6 },
  plaster: { color: 0xd6b98a, roughness: 0.9 },
  opening: { color: 0x14161a, roughness: 0.4 },
  water: { color: 0x6f97a6, roughness: 0.15 },
  strata: { color: 0x5a4c40, roughness: 0.95 },
  garden: { color: 0x3d4a34, roughness: 0.95 },
};

/** The model's frame (x east, z south, the obelisk at the origin) set into the engine's world. */
function setIntoWorld(group: Group): void {
  const [ax, az] = bearing(AXIS_BEARING);
  group.rotation.y = Math.atan2(-ax, az);
  group.position.set((SLAB.s0 + SLAB.s1) / 2, 0, -(SLAB.a0 + SLAB.a1) / 2);
}

function meshOf(part: Part, material: Material): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(part.positions, 3));
  g.setAttribute('normal', new BufferAttribute(part.normals, 3));
  if (part.uvs) g.setAttribute('uv', new BufferAttribute(part.uvs, 2));
  if (part.glow) g.setAttribute('glow', new BufferAttribute(part.glow, 1));
  // the travertine reads its shelter (occlusion.ts); a part that was not reckoned is open to the sky
  if (part.material === 'travertine') g.setAttribute('soot', new BufferAttribute(part.soot ?? new Float32Array(part.positions.length / 3), 1));
  g.setIndex(new BufferAttribute(part.indices, 1));
  let mesh: Mesh;
  if (part.instances) {
    const im = new InstancedMesh(g, material, part.instances.length / 16);
    im.instanceMatrix.array.set(part.instances);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    mesh = im;
  } else {
    g.computeBoundingSphere();
    mesh = new Mesh(g, material);
  }
  mesh.name = part.name;
  mesh.castShadow = part.castShadow !== false;
  mesh.receiveShadow = true;
  return mesh;
}

/** Site coordinates (metres along the axis from the obelisk, east positive; metres south of it) in the engine's world. */
export function siteToWorld(along: number, south: number, y = 0): [number, number, number] {
  return [(SLAB.s0 + SLAB.s1) / 2 - south, y, along - (SLAB.a0 + SLAB.a1) / 2];
}

export interface HolyCitiesStats {
  hour: Hour;
  parts: { name: string; material: MaterialId; triangles: number; instances: number }[];
  triangles: number;
  buildMs: number;
}

/** The hour an address asks for. */
export const hourOf = (search = ''): Hour => (['palm', 'evening', 'morning', 'noon'] as const).find((h) => h === new URLSearchParams(search).get('hour')) ?? 'palm';

/** The island's definition for an address's query (see the head of this file). */
export function holyCities(search = ''): IslandDef {
  const q = new URLSearchParams(search);
  const hour = hourOf(search);
  const only = q.get('only')?.split(',').filter(Boolean);
  const flat = q.get('look') === 'flat';
  const sunAt = sunPosition(HOURS[hour].utc, ORIGIN.lat, ORIGIN.lon);

  const clay = q.get('look') === 'clay';
  // the hour's wind from the record, for the gusts drawn on the stones (?wind=plain leaves them off)
  const blowing = windAt(HOURS[hour].utc);
  const [dx, , dz] = bearingToWorld(blowing.from + 180, 0, UP_BEARING);
  const made = flat || clay ? null : makeMaterials(hour, q.get('wind') === 'plain' ? undefined : { down: [dx, dz], gust: blowing.gust });
  const materials = new Map<MaterialId, Material>();
  const materialFor = (id: MaterialId): Material => {
    let m = materials.get(id);
    if (!m) {
      if (flat) {
        m = new MeshBasicNodeMaterial({ color: 0x1c1c1c });
      } else if (made) {
        m = made.byId[id];
      } else {
        const c = CLAY[id];
        const s = new MeshStandardNodeMaterial({ color: c.color, roughness: c.roughness, metalness: c.metalness ?? 0 });
        if (id === 'opening' && hour === 'evening') {
          s.emissive = new Color(0xffc98a);
          s.emissiveIntensity = 2.2;
        }
        m = s;
      }
      materials.set(id, m);
    }
    return m;
  };

  /** A part's material: its own variant where it has one (materials.ts PART_VARIANTS), else its material's. */
  const materialOf = (p: Part): Material => (made && PART_VARIANTS[p.name] ? made.variants[PART_VARIANTS[p.name]] : materialFor(p.material));

  // the model is built once, for the ground and for the rest
  let built: Part[] | null = null;
  let buildMs = 0;
  const model = (): Part[] => {
    if (!built) {
      const t0 = performance.now();
      built = buildIsland(only);
      buildMs = performance.now() - t0;
    }
    return built;
  };

  // the first view for this window (the engine keeps an island's own distance when the window changes shape)
  const first = firstView(typeof window === 'undefined' ? 5 / 3 : window.innerWidth / Math.max(1, window.innerHeight));

  const light: IslandDef['light'] =
    hour === 'palm'
      ? { ...PALM.light, sky: { ...PALM.light.sky } }
      : hour === 'evening'
        ? { exposure: 1.2, fill: { sky: 0x36436c, ground: 0x241c16, intensity: 1.3 } }
        : hour === 'morning'
          ? { exposure: 1, fill: { sky: 0xdfe6ee, ground: 0x8d8780, intensity: 1.5 } }
          : { exposure: 1 };

  return {
    id: 'holy-cities',
    extent: { size: [WIDTH, DEPTH], min: 0, max: 8, lat: ORIGIN.lat, lon: ORIGIN.lon, upBearingDeg: UP_BEARING },
    datum: 0,
    // noon and palm are the real sun (palm's dimmed by the deck); the other two hours drive the key in build()
    ...(hour === 'noon' ? { sun: { utc: HOURS.noon.utc } } : {}),
    ...(hour === 'palm' ? { sun: { utc: HOURS.palm.utc, ...PALM.sun }, void: { ...PALM.void }, sky: { stops: PALM.sky.stops.map((s) => ({ ...s })), sunGlow: PALM.sky.sunGlow }, air: { ...PALM.air } } : {}),
    light,
    // the first view fills the window with the whole island and the orbit keeps to the distances at which the masses
    // hold (the dome alone is modelled to be seen close); the far plane is long so that a check can look straight
    // down from 20 km through a 1 degree lens (a plan)
    camera: {
      fov: ORBIT.fov,
      azimuth: ORBIT.azimuth,
      elevation: ORBIT.elevation,
      distance: first.distance,
      minDistance: ORBIT.nearest,
      maxDistance: Math.max(1100, first.distance * 1.45),
      minElevation: 11,
      maxElevation: 72,
      target: TARGET,
      driftPeriod: 170,
      far: 30000,
    },
    slab: { baseDepth: BASE, headroom: 150 },
    ground: () => {
      // the square's own ground (square.ts: the whole slab, at levels.ts's heights); a level plane stands in when
      // the square is left out by ?only=
      const group = new Group();
      group.name = 'holy-cities.ground';
      const laid = model().filter((p) => p.name === GROUND);
      if (laid.length) {
        setIntoWorld(group);
        for (const p of laid) group.add(meshOf(p, materialOf(p)));
      } else {
        const plane = new Mesh(new PlaneGeometry(WIDTH, DEPTH), materialFor('paving'));
        plane.rotation.x = -Math.PI / 2;
        plane.receiveShadow = true;
        group.add(plane);
      }
      return group;
    },
    // world x is metres north of the axis, world z metres east along it, from the slab's centre
    borderHeight: (x: number, z: number) => groundY(z + (SLAB.a0 + SLAB.a1) / 2, -x),
    build: (ctx: IslandContext) => {
      const parts = model().filter((p) => p.name !== GROUND);
      const group = new Group();
      group.name = 'holy-cities.model';
      setIntoWorld(group);
      const stats: HolyCitiesStats = { hour, parts: [], triangles: 0, buildMs };
      for (const p of parts) {
        group.add(meshOf(p, materialOf(p)));
        const n = p.instances ? p.instances.length / 16 : 1;
        stats.parts.push({ name: p.name, material: p.material, triangles: p.indices.length / 3, instances: p.instances ? n : 0 });
        stats.triangles += (p.indices.length / 3) * n;
      }
      ctx.world.add(group);
      (globalThis as unknown as { __holyCities?: HolyCitiesStats }).__holyCities = stats;
      // the point the orbit turns about follows the zoom (THE CAMERA, at the head of this file): the rig has placed
      // the camera for this frame; it is placed again here on the same azimuth, elevation and distance
      const wide = new Vector3(0, first.y, 0), close = new Vector3(...ORBIT.focus), centre = new Vector3();
      ctx.onFrame(() => {
        const v = ctx.rig.view();
        if (v.free) return;
        const k = Math.min(1, Math.max(0, (first.distance - v.dist) / Math.max(1, first.distance - ORBIT.nearest)));
        centre.lerpVectors(wide, close, k * k * (3 - 2 * k));
        const ce = Math.cos(v.el * RAD);
        ctx.camera.position.set(centre.x + v.dist * Math.sin(v.az * RAD) * ce, centre.y + v.dist * Math.sin(v.el * RAD), centre.z + v.dist * Math.cos(v.az * RAD) * ce);
        ctx.camera.lookAt(centre);
        ctx.camera.updateMatrixWorld();
      });
      // the wind's clock (wind.ts): the stones' gusts and the fronds read it
      ctx.onFrame((_dt, t) => {
        windTime.value = t;
      });
      // the fronds in the wind of the hour, and `gust(worldPoint)` beside the numbers (fronds.ts)
      if (q.get('fronds') !== '0') Object.assign(stats, addFronds(ctx, hour === 'palm' ? 'morning' : hour, HOURS[hour].utc));
      // for the light's checks: set the exposure, the key and the sky's share at once (island.mjs eval:)
      Object.assign(stats, {
        tune: (o: { exposure?: number; sun?: number; env?: number }) => {
          if (o.exposure !== undefined) ctx.exposure = o.exposure;
          if (o.sun !== undefined) ctx.sun.intensity = o.sun;
          if (o.env !== undefined) (ctx.scene as unknown as { environmentIntensity: number }).environmentIntensity = o.env;
          ctx.requestFrame();
        },
      });

      if (hour === 'evening') {
        // the afterglow stands in for the key: low in the west-north-west, where the sun went down
        ctx.sunDirection.fromArray(bearingToWorld(sunAt.azimuth, 11, UP_BEARING));
        ctx.sun.color.set(0xf2b49a);
        ctx.sun.intensity = 0.5;
      } else if (hour === 'morning') {
        // the sun's true bearing behind full cloud: a little direction, no hard shadow to speak of
        ctx.sunDirection.fromArray(bearingToWorld(sunAt.azimuth, Math.max(sunAt.altitude, 30), UP_BEARING));
        ctx.sun.color.set(0xf4f1ea);
        ctx.sun.intensity = 0.9;
      }
      if (flat) ctx.scene.background = new Color(0xffffff);
      // lab probes, ?probe=a,b (each its own file, loaded only when asked for; any of them together)
      const probes = q.get('probe')?.split(',') ?? [], probing: Promise<void>[] = [];
      // a probe, ?probe=crowd (loaded only when asked for): the Palm Sunday crowd and procession (probe-crowd.ts)
      if (probes.includes('crowd')) probing.push(import('./probe-crowd').then((m) => void Object.assign(stats, { crowd: m.addCrowd(ctx, hour, HOURS[hour].utc) })));
      // ?probe=fountains: the fountains in the wind (probe-fountains.ts)
      if (probes.includes('fountains')) probing.push(import('./probe-fountains').then((m) => void Object.assign(stats, { fountains: m.addFountains(ctx, HOURS[hour].utc) })));
      if (probing.length) return Promise.all(probing).then(() => undefined);
    },
  };
}
