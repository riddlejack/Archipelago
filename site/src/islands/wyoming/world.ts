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
//   &lens=0                the lens rule below off (the orbit's own 22 degree lens, no shift)
//   &top= &ref=peaks|horizon &jfov= &bottom= &upTo= &off=   the lens rule's numbers (makeLens)
//   &vfov=                 a posed camera's lens with ?world= (?view=gate stands at the gate's eye at his lens: 24)
//
// THE LENS RULE (makeLens). The core's round two names it (types.ts: camera.horizon { below, top } and camera.lens(
// elevation, distance)), accepted but inert until its camera lands; ctx.onView fires on a 2% change of distance or
// centre, not of elevation, so the rule runs as the island's first frame hook, after the rig has placed the camera
// and before anything reads its projection. Under &upTo= (30) degrees of elevation the
// field of view and the lens shift are set together so that the line `ref` (peaks: the highest summit as seen from
// the camera's height; horizon: the true horizon) sits &top= (0.15) of the window under its top, and the slab's
// lowest corner toward the camera stays &bottom= (0.08) over the window's foot: the narrowest lens that holds both,
// and never narrower than &jfov= (24 degrees vertical, his lens: the riders frame is about 22, the gate photograph's
// phone wider). Low down that is his lens; higher up it has to widen, since the slab and the horizon are then the
// elevation apart. Between upTo and &off= (36) it eases back to the orbit's own lens.
// (Tried and taken out: bringing the camera in as the lens widens, to keep the slab's size. It has no answer above
// about 10 degrees: at 15 the camera would have to come to 135 m, where the slab's near corner is all but under it,
// which widens the lens again; it ran to the nearest distance and a 175 degree lens.)
//
// AS MEASURED (October 8; 4000 x 2400, tier 0, under the lock, another thread's headless Chrome alive: provisional).
// The default address 6.5 to 7.0 ms; with the world, at the first view and at 6 degrees facing the range: haze 36.5
// and 36.5, valley 47.5 and 48.1, sunk 46.4 and 48.9. The cost is the true cut's whole ground material (forty
// lookups, the air, the hour's shafts) over half the window, its triangles held to the budget (it asks for more).
// No pure-black pixel at 1000 x 600, tier 2, the farthest zoom (three views a floor).
import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext } from '../types';
import record from './data/record.json';
import { AIR_FAR, type AirParams } from './air';
import { FAR, makeFar, type FarSpec, type Floor } from './far';
export type { Floor };
import type { Clouds } from './clouds';
import type { Ground, GroundTextures, GroundUniforms, LodStats } from './ground';
import { REFRACTION, type Cut } from './remap';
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
  lens: LensSpec | null;
  /** A posed camera's vertical field of view with the world on, degrees. */
  posedFov: number;
  /** &farMat=far|full|mask|albedo (far.ts). */
  material: FarSpec['material'];
  /** The far world's air (air.ts AIR_FAR), with the address's changes for calibrating: &ftint=r,g,b &fray=r,g,b (per Mm) &fmie= &fgain= &fanis= &fH= &fclear= */
  air: AirParams;
}

export interface LensSpec {
  /** Where the line sits, a share of the window's height under its top. */
  top: number;
  /** What the line is: the highest summit as seen from the camera, or the true horizon. */
  ref: 'peaks' | 'horizon';
  /** The narrowest the lens goes, vertical degrees (his). */
  jack: number;
  /** The slab's lowest corner is kept this share of the window's height over its foot. */
  bottom: number;
  /** The rule holds up to `upTo` degrees of elevation and is gone by `off`. */
  upTo: number;
  off: number;
}

function farAir(q: URLSearchParams): AirParams {
  const v3 = (k: string, d: [number, number, number], scale = 1): [number, number, number] => {
    const a = (q.get(k) ?? '').split(',').map(Number);
    return a.length === 3 && a.every(Number.isFinite) ? [a[0] * scale, a[1] * scale, a[2] * scale] : d;
  };
  const n = (k: string, d: number, scale = 1): number => (q.get(k) !== null && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) * scale : d);
  const A = AIR_FAR;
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
    lens:
      q.get('lens') === '0'
        ? null
        : {
            top: num('top', 0.15),
            ref: q.get('ref') === 'horizon' ? 'horizon' : 'peaks',
            jack: num('jfov', 24),
            bottom: num('bottom', 0.08),
            upTo: num('upTo', 30),
            off: num('off', 36),
          },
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
  /** Every frame, after the lens rule: the light's numbers and the tiles for this camera. */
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

// ---------------------------------------------------------------------------------------------------------
// the lens rule

export interface LensState {
  on: boolean;
  el: number;
  weight: number;
  fov: number;
  /** The window's centre, tangent units over the line of sight (the lens shift). */
  centre: number;
  /** The line's elevation over the true horizon (degrees), its tangent in the frame, the slab's lowest corner's. */
  above: number;
  line: number;
  slab: number;
  distance: number;
}

export interface LensOptions {
  spec: LensSpec;
  /** The orbit's own vertical field of view, degrees. */
  fov0: number;
  /** The orbit's centre (world), the slab's horizontal reach from it and how far under it the plinth's foot lies. */
  target: Vector3;
  reach: number;
  under: number;
  /** World metres the world is lowered; the flat's display origin (for the peaks' places). */
  drop: number;
  e0: number;
  n0: number;
}

const RAD = Math.PI / 180;
const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/** The rule as a frame hook (see the head of this file). Returns the hook and its last state, for the checks. */
export function makeLens(ctx: IslandContext, o: LensOptions): { frame: () => void; state: LensState } {
  const camera = ctx.camera;
  const L = o.spec;
  const tJ = Math.tan((L.jack * RAD) / 2);
  const t0 = Math.tan((o.fov0 * RAD) / 2);
  const peaks = record.peaks.list.map((p) => [p.sheet_top.east_m, p.sheet_top.north_m, p.sheet_top.up_m] as [number, number, number]);
  const bend = REFRACTION.k / (2 * REFRACTION.R);
  const state: LensState = { on: false, el: 0, weight: 0, fov: o.fov0, centre: 0, above: 0, line: 0, slab: 0, distance: 0 };
  const dir = new Vector3();
  const pos = new Vector3();
  let applied = false;

  /** The highest summit's elevation over the horizon as seen from a world point, radians. */
  const summit = (p: Vector3): number => {
    const e = p.z + o.e0;
    const n = p.x + o.n0;
    let best = -Math.PI / 2;
    for (const q of peaks) {
      const h = Math.hypot(q[0] - e, q[1] - n);
      best = Math.max(best, Math.atan2(q[2] - o.drop + bend * h * h - p.y, h));
    }
    return best;
  };
  /** At a distance d along the camera's line: the lens (tangent of its half-field) and the window's centre. */
  const solve = (el: number, d: number): { t: number; c: number; A: number; line: number; slab: number } => {
    pos.copy(o.target).addScaledVector(dir, d);
    const A = L.ref === 'peaks' ? Math.max(0, summit(pos)) : 0;
    const line = Math.tan(el + A);
    // the slab's lowest corner toward the camera: `reach` nearer, `under` below the orbit's centre
    const y = -o.reach * Math.sin(el) - o.under * Math.cos(el);
    const depth = Math.max(1, d - o.reach * Math.cos(el) + o.under * Math.sin(el));
    const slab = -y / depth;
    const t = Math.max(tJ, (line + slab) / Math.max(0.2, 2 - 2 * L.top - 2 * L.bottom));
    return { t, c: line - t * (1 - 2 * L.top), A, line, slab };
  };

  const frame = (): void => {
    if (ctx.rig.isFree || ctx.rig.flying) {
      state.on = false;
      applied = false;
      return;
    }
    dir.copy(camera.position).sub(o.target);
    const d = dir.length();
    if (d < 1e-3) return;
    dir.divideScalar(d);
    const el = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    const w = 1 - smooth01((el / RAD - L.upTo) / Math.max(1e-3, L.off - L.upTo));
    const r = solve(el, d);
    const t = t0 + (r.t - t0) * w;
    const c = r.c * w;
    const fov = (2 * Math.atan(t)) / RAD;
    state.on = w > 0;
    state.el = el / RAD;
    state.weight = w;
    state.fov = fov;
    state.centre = c;
    state.above = r.A / RAD;
    state.line = r.line;
    state.slab = r.slab;
    state.distance = d;
    if (w <= 0) {
      if (applied) {
        camera.fov = o.fov0;
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
        applied = false;
      }
      return;
    }
    camera.fov = fov;
    // three's view offset: the frustum's top moves down by offsetY of the full height, so the centre is -2 t offsetY
    camera.setViewOffset(camera.aspect, 1, 0, -c / (2 * t), camera.aspect, 1);
    camera.updateProjectionMatrix();
    applied = true;
  };
  return { frame, state };
}
