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
// THE HOUR (the address's ?hour=). Jack rules on it; evening is the director's default for night one.
//   evening   the afterglow as a weak key from the west-north-west, a deep blue fill, the openings lit from within
//   morning   Palm Sunday, 13 April 2025, 09:30: the real sun's bearing, under the day's full overcast (ERA5 has 99
//             to 100 percent cloud; the room's _palms-wind.json), so a soft key and a high fill
//   noon      14 April 2025, 12:12, the minute of Jack's photograph of the square from the dome, with a clear sun:
//             for checking the model against that frame, not a look
// Also ?only=dome,square,... (which modules are built), ?look=clay (plain stand-in tones in place of the materials)
// and ?look=flat (one dark tone on white: silhouettes).
// ?fronds=0 leaves out the palm fronds at the colonnade's foot and their wind (fronds.ts). ?wind=plain leaves the
// hour's gusts off the paving (they are drawn there faintly as they cross: wind.ts, materials.ts).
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
  type Material,
} from 'three/webgpu';
import { bearingToWorld, sunPosition } from '../sun';
import type { IslandContext, IslandDef } from '../types';
import { AXIS_BEARING, ORIGIN, SLAB, bearing } from './frame';
import { addFronds } from './fronds';
import { buildIsland } from './index';
import { groundY } from './levels';
import { makeMaterials } from './materials';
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

export type Hour = 'evening' | 'morning' | 'noon';
export const HOURS: Record<Hour, { utc: string }> = {
  evening: { utc: '2025-04-13T17:44:22Z' },
  morning: { utc: '2025-04-13T07:30:00Z' },
  noon: { utc: '2025-04-14T10:12:08Z' },
};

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
export const hourOf = (search = ''): Hour => (['evening', 'morning', 'noon'] as const).find((h) => h === new URLSearchParams(search).get('hour')) ?? 'evening';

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
        m = made[id];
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

  const light: IslandDef['light'] =
    hour === 'evening'
      ? { exposure: 1.2, fill: { sky: 0x36436c, ground: 0x241c16, intensity: 1.3 } }
      : hour === 'morning'
        ? { exposure: 1, fill: { sky: 0xdfe6ee, ground: 0x8d8780, intensity: 1.5 } }
        : { exposure: 1 };

  return {
    id: 'holy-cities',
    extent: { size: [WIDTH, DEPTH], min: 0, max: 8, lat: ORIGIN.lat, lon: ORIGIN.lon, upBearingDeg: UP_BEARING },
    datum: 0,
    // noon is the real sun; the other two hours drive the key themselves in build()
    ...(hour === 'noon' ? { sun: { utc: HOURS.noon.utc } } : {}),
    light,
    // the far plane is long so that a check can look straight down from 20 km through a 1 degree lens (a plan)
    // the first view looks up the square from its mouth to the façade and the dome; the orbit keeps to the distances
    // at which the masses hold (the dome alone is modelled to be seen close)
    camera: { azimuth: 38, elevation: 19, distance: 680, minDistance: 470, maxDistance: 1100, minElevation: 11, maxElevation: 72, target: [0, 18, -25], driftPeriod: 170, far: 30000 },
    slab: { baseDepth: 26, headroom: 150 },
    ground: () => {
      // the square's own ground (square.ts: the whole slab, at levels.ts's heights); a level plane stands in when
      // the square is left out by ?only=
      const group = new Group();
      group.name = 'holy-cities.ground';
      const laid = model().filter((p) => p.name === GROUND);
      if (laid.length) {
        setIntoWorld(group);
        for (const p of laid) group.add(meshOf(p, materialFor(p.material)));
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
        group.add(meshOf(p, materialFor(p.material)));
        const n = p.instances ? p.instances.length / 16 : 1;
        stats.parts.push({ name: p.name, material: p.material, triangles: p.indices.length / 3, instances: p.instances ? n : 0 });
        stats.triangles += (p.indices.length / 3) * n;
      }
      ctx.world.add(group);
      (globalThis as unknown as { __holyCities?: HolyCitiesStats }).__holyCities = stats;
      // the wind's clock (wind.ts): the stones' gusts and the fronds read it
      ctx.onFrame((_dt, t) => {
        windTime.value = t;
      });
      // the fronds in the wind of the hour, and `gust(worldPoint)` beside the numbers (fronds.ts)
      if (q.get('fronds') !== '0') Object.assign(stats, addFronds(ctx, hour, HOURS[hour].utc));

      if (hour === 'evening') {
        // the afterglow stands in for the key: low in the west-north-west, where the sun went down
        ctx.sunDirection.fromArray(bearingToWorld(sunAt.azimuth, 11, UP_BEARING));
        ctx.sun.color.set(0xffb48c);
        ctx.sun.intensity = 0.7;
      } else if (hour === 'morning') {
        // the sun's true bearing behind full cloud: a little direction, no hard shadow to speak of
        ctx.sunDirection.fromArray(bearingToWorld(sunAt.azimuth, Math.max(sunAt.altitude, 30), UP_BEARING));
        ctx.sun.color.set(0xf4f1ea);
        ctx.sun.intensity = 0.9;
      }
      if (flat) ctx.scene.background = new Color(0xffffff);
    },
  };
}
