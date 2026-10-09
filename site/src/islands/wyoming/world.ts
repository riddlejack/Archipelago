// Wyoming island, a PROBE on the flat cut (?world=, flat.ts): the Teton range as the island's world at TRUE
// distance round the small slab, in place of the relief backdrop (which is off whenever ?world= is set).
//
// Jack, October 8, found the mountains standing at the slab's edge like a flat prop absurd, and wanted them apart from it as the surroundings, at true size, moving with the pan. So the real ground round the slab is drawn where it is: the true cut's
// ground (ground.ts, the 10 m and 30 m sheets, its level of detail, its snow, rock, cloud light and air) over the
// valley's rectangle (remap.ts DEFAULT_SLAB: 39.5 x 33 km), in the slab's own frame (the gate at the origin). The
// range then stands 18 to 22 km off at its true size and turns with the orbit as the real range would.
//
// ADDRESS (on the flat cut only; the default address is untouched):
//   ?world=ring            the world round the slab. Its floor, three to compare:
//     &floor=haze          (the probe's default) the ground near the slab is not drawn: it comes in by horizontal
//                          distance from the slab's edge, from &near= (1500 m) to &far= (6000 m), so the slab
//                          floats in the void and only the far land and the range rise on the horizon
//     &floor=valley        the valley floor drawn in full from the slab's edge (&hole= metres more), faded only by the air
//     &floor=sunk&drop=40  the whole world lowered `drop` metres: the slab floats over its own valley, faces showing
//   &rim=                  metres over which the world fades out at the data's own edges (2000)
//   &ringBudget=           its triangles (2,000,000)
//   &ringHorizon=1         skip ground hidden behind nearer ground (ground.ts `sweep`). OFF by default: from the
//                          orbit, which stands low on this ground, the sweep runs on every frame the camera moves and
//                          costs 10 to 30 ms of script; without it the frame draws more triangles inside the same budget
//   &vfov=                 a posed camera's lens with ?world= (?view=gate stands at the gate's eye at his lens: 24)
//
// THE LENS RULE (makeLens, a field of view and lens shift set from the camera's elevation every frame to hold the
// range at the window's top) is GONE (round three, Jack, October 8: the imposed vertical camera swings made him queasy; his fix, a floor, is each cut's lowest elevation). The orbit
// keeps its own lens.
//
// AS MEASURED (October 8; 4000 x 2400, tier 0, under the lock, another thread's headless Chrome alive: provisional).
// The default address 6.5 to 7.0 ms; with the world, at the first view and at 6 degrees facing the range: haze 36.5
// and 36.5, valley 47.5 and 48.1, sunk 46.4 and 48.9. The cost is the true cut's whole ground material (forty
// lookups, the air, the hour's shafts) over half the window, its triangles held to the budget (it asks for more).
// No pure-black pixel at 1000 x 600, tier 2, the farthest zoom (three views a floor).
import { Group, PerspectiveCamera } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext } from '../types';
import { AIR_FAR, type AirParams } from './air';
import { FAR, makeFar, type FarSpec, type Floor } from './far';
export type { Floor };
import type { Clouds } from './clouds';
import type { Ground, GroundTextures, GroundUniforms, LodStats } from './ground';
import type { Cut } from './remap';
import type { Derived, Terrain } from './sheets';

/* eslint-disable @typescript-eslint/no-explicit-any */


export interface WorldSpec {
  floor: Floor;
  /** Metres the world is lowered (the sunk floor; 0 otherwise). */
  drop: number;
  /** The haze floor: horizontal metres from the slab's edge where the ground starts to come in, and where it is whole. */
  near: number;
  far: number;
  /** The valley floor: metres past the slab's edge where the world's ground starts. */
  hole: number;
  /** Metres over which the world fades out at the data's own edges. */
  rim: number;
  budget: number;
  /** Skip ground behind nearer ground (the sweep: costly on a moving camera). */
  horizon: boolean;
  /** The camera's far plane with the world on, metres. */
  farPlane: number;
  /** A posed camera's vertical field of view with the world on, degrees. */
  posedFov: number;
  /** &farMat=far|full|mask|albedo (far.ts). */
  material: FarSpec['material'];
  /** The far world's air (air.ts AIR_FAR), with the address's changes for calibrating: &ftint=r,g,b &fray=r,g,b (per Mm) &fmie= &fgain= &fanis= &fH= &fclear= */
  air: AirParams;
}

export function farAir(q: URLSearchParams, base: AirParams = AIR_FAR): AirParams {
  const v3 = (k: string, d: [number, number, number], scale = 1): [number, number, number] => {
    const a = (q.get(k) ?? '').split(',').map(Number);
    return a.length === 3 && a.every(Number.isFinite) ? [a[0] * scale, a[1] * scale, a[2] * scale] : d;
  };
  const n = (k: string, d: number, scale = 1): number => (q.get(k) !== null && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) * scale : d);
  const A = base;
  return { ...A, tint: v3('ftint', A.tint), rayleigh: v3('fray', A.rayleigh, 1e-6), mie: n('fmie', A.mie, 1e-6), gain: n('fgain', A.gain), anisotropy: n('fanis', A.anisotropy), H: n('fH', A.H), clear: n('fclear', A.clear) };
}

/** ?world= on the flat cut, or null (the default: no world, the backdrop). */
export function readWorld(q: URLSearchParams): WorldSpec | null {
  const w = q.get('world');
  if (!w || w === '0') return null;
  const num = (k: string, d: number): number => {
    const v = q.get(k);
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const f = q.get('floor');
  const floor: Floor = f === 'valley' || f === 'sunk' ? f : 'haze';
  return {
    floor,
    drop: floor === 'sunk' ? num('drop', 40) : 0,
    near: num('near', FAR.near),
    far: num('far', FAR.far),
    hole: num('hole', 0),
    rim: num('rim', FAR.rim),
    budget: num('ringBudget', FAR.budget),
    material: (['full', 'mask', 'albedo'].includes(q.get('farMat') ?? '') ? q.get('farMat') : 'far') as FarSpec['material'],
    horizon: q.get('ringHorizon') === '1',
    farPlane: num('farPlane', 60000),
    posedFov: num('vfov', 24),
    air: farAir(q),
  };
}

// ---------------------------------------------------------------------------------------------------------
// the world's ground

export interface WorldRing {
  spec: WorldSpec;
  cut: Cut;
  ground: Ground;
  object: Group;
  textures: GroundTextures;
  uniforms: GroundUniforms;
  /** Every frame: the light's numbers and the tiles for this camera. */
  update: (ctx: IslandContext, camera: PerspectiveCamera) => LodStats;
  /** The checks: the skyline marched from the sheets for a camera, device rows per column. */
  skyline: (camera: PerspectiveCamera, width: number, height: number, stride?: number) => Float32Array;
  dispose: () => void;
}

export interface RingOptions {
  terrain: Terrain;
  derived: Derived;
  /** The flat cut: the slab's frame (its rectangle, and the display place of the world's origin). */
  flat: Cut;
  spec: WorldSpec;
  air: AirParams;
  clouds: Clouds | null;
  debug: string | null;
  /** The island (for the core's dome, when it has one: the floor dissolves into exactly what is drawn behind). */
  ctx?: IslandContext;
}

/** The world round the flat cut's slab: far.ts, hung in the flat's frame (the gate at the origin). */
export function makeRing(o: RingOptions): WorldRing {
  const core = o.ctx && o.ctx.sky && o.ctx.sky.shown ? o.ctx.sky : null;
  const { spec } = o;
  const w = makeFar({
    terrain: o.terrain,
    derived: o.derived,
    rect: o.flat.rect,
    e0: o.flat.e0,
    n0: o.flat.n0,
    spec: { ...FAR, floor: spec.floor, drop: spec.drop, near: spec.near, far: spec.far, hole: spec.hole, rim: spec.rim, budget: spec.budget, horizon: spec.horizon, material: spec.material },
    air: spec.air,
    clouds: o.clouds,
    behind: core ? (d: any): any => core.at(TSL.vec3(d.y, d.z, d.x)) : null,
    debug: o.debug,
  });
  return { spec, cut: w.cut, ground: w.ground, object: w.object, textures: w.textures, uniforms: w.uniforms, update: w.update, skyline: w.skyline, dispose: w.dispose };
}
