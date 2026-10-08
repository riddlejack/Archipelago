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
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext } from '../types';
import record from './data/record.json';
import { makeAir, type AirParams } from './air';
import type { Clouds } from './clouds';
import { Ground, makeUniforms, type GroundTextures, type GroundUniforms, type LodStats } from './ground';
import { DEFAULT_SLAB, REFRACTION, trueCut, type Cut, type Rect } from './remap';
import type { Derived, Terrain } from './sheets';
import { makeHour } from './sky';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { float, length, max, min, positionWorld, smoothstep, vec2 } = TSL as any;

export type Floor = 'haze' | 'valley' | 'sunk';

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
    near: num('near', 1500),
    far: num('far', 6000),
    hole: num('hole', 0),
    rim: num('rim', 2000),
    budget: num('ringBudget', 2.0e6),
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
}

/**
 * The true cut's ground over the valley's rectangle, hung in the flat cut's world: the gate at the origin, the
 * ground at its own height (less `drop`). The slab's own ground and its textures are the flat's; this ground makes
 * the textures the flat then shares (flat.ts), so nothing is held twice.
 */
export function makeRing(o: RingOptions): WorldRing {
  const { terrain, flat, spec } = o;
  const R: Rect = { ...DEFAULT_SLAB };
  const cut = trueCut(R, [flat.saddle[0], flat.saddle[1], flat.saddle[2]]);
  const U = makeUniforms(cut);
  const air = makeAir(U, o.air);
  if (o.clouds) {
    // the hour's cloud on this ground as on the flat's: the same field, seen from this camera
    const hour = makeHour(o.clouds, U, air);
    air.deck = hour.deck;
    air.fill = hour.fill;
    air.shafts = hour.shafts;
    air.sky = hour.soft;
  }
  const ground = new Ground(terrain, o.derived, cut, U, air, { tau: 1, flat: 0.35, budget: spec.budget, budgetFar: spec.budget, horizon: spec.horizon }, { debug: o.debug, diorama: false });

  // ---- where it is drawn: the floor, and its fade at the data's edges (by the fragment's real place)
  const m = (ground.object.children[0] as Mesh).material as MeshBasicNodeMaterial;
  const rect = flat.rect;
  const e = positionWorld.z.add(flat.e0);
  const n = positionWorld.x.add(flat.n0);
  // horizontal metres from the slab's rectangle
  const dx = max(max(float(rect.west).sub(e), e.sub(rect.east)), 0);
  const dn = max(max(float(rect.south).sub(n), n.sub(rect.north)), 0);
  const d = length(vec2(dx, dn));
  const edge = min(min(e.sub(R.west), float(R.east).sub(e)), min(n.sub(R.south), float(R.north).sub(n)));
  let opacity: any = smoothstep(0, Math.max(1, spec.rim), edge);
  if (spec.floor === 'haze') opacity = opacity.mul(smoothstep(spec.near, Math.max(spec.near + 1, spec.far), d));
  m.opacityNode = opacity;
  m.transparent = true;
  m.needsUpdate = true;
  // NOTHING ON THE WORLD'S GROUND AT LARGE DISCARDS. A material that can discard loses the GPU's early depth test for
  // every fragment it draws (measured at the first view: the valley floor with its hole cut that way 125 ms a frame,
  // the same ground sunk with no hole 47). So the haze floor's near ring is left out tile by tile (a tile wholly inside
  // it is not drawn), and the tiles that cross its edge, or touch the slab on the valley floor, are drawn with a
  // second material that cuts them there (`sort`, after every choice of tiles). (Faded by opacity alone, a crossing
  // tile's unseen part still wrote depth and hid the hill behind it.)
  let hole: { mat: MeshBasicNodeMaterial; parts: { from: InstancedBufferGeometry; to: InstancedBufferGeometry; tile: InstancedBufferAttribute }[] } | null = null;
  const CUT = 384;
  if (spec.floor !== 'sunk') {
    const mat = new MeshBasicNodeMaterial();
    mat.name = 'wyoming world ground (round the slab)';
    mat.positionNode = m.positionNode;
    mat.colorNode = m.colorNode;
    mat.opacityNode = opacity;
    mat.transparent = true;
    mat.maskNode = d.greaterThan(spec.floor === 'haze' ? spec.near : spec.hole);
    const parts = (ground.object.children as Mesh[]).map((src) => {
      const from = src.geometry as InstancedBufferGeometry;
      const to = new InstancedBufferGeometry();
      to.setIndex(from.getIndex());
      to.setAttribute('position', from.getAttribute('position'));
      to.setAttribute('normal', from.getAttribute('normal'));
      const tile = new InstancedBufferAttribute(new Float32Array(CUT * 4), 4);
      tile.setUsage(DynamicDrawUsage);
      to.setAttribute('tile', tile);
      to.instanceCount = 0;
      const mesh = new Mesh(to, mat);
      mesh.name = `${src.name} round the slab`;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      ground.object.add(mesh);
      return { from, to, tile };
    });
    hole = { mat, parts };
  }
  /** Horizontal metres from the slab's rectangle to a tile's (display = real) square: nearest, farthest. */
  const reachOf = (e0: number, n0: number, size: number): [number, number] => {
    const gap = (a0: number, a1: number, b0: number, b1: number): number => Math.max(0, b0 - a1, a0 - b1);
    const near = Math.hypot(gap(e0, e0 + size, rect.west, rect.east), gap(n0, n0 + size, rect.south, rect.north));
    let far = 0;
    for (const ce of [e0, e0 + size]) for (const cn of [n0, n0 + size]) far = Math.max(far, Math.hypot(Math.max(0, rect.west - ce, ce - rect.east), Math.max(0, rect.south - cn, cn - rect.north)));
    return [near, far];
  };
  // (a tile's flange hangs 0.6 of a sample and 2 m more past its square: counted in, so no flange is left out of a hole's tiles)
  const sort = (): void => {
    const draws = ground.object.children.slice(0, 2) as Mesh[];
    draws.forEach((mesh, k) => {
      const g = mesh.geometry as InstancedBufferGeometry;
      const attr = g.getAttribute('tile') as InstancedBufferAttribute;
      const a = attr.array as Float32Array;
      const out = hole ? hole.parts[k] : null;
      const b = out ? (out.tile.array as Float32Array) : null;
      let kept = 0;
      let moved = 0;
      for (let i = 0; i < g.instanceCount; i++) {
        const o = i * 4;
        const size = a[o + 2];
        const pad = (size / 32) * 0.6 + 2;
        const [near, far] = reachOf(a[o] - pad, a[o + 1] - pad, size + 2 * pad);
        if (spec.floor === 'haze' && far < spec.near) continue;
        if (b && near <= (spec.floor === 'haze' ? spec.near : spec.hole + 1) && moved < CUT) {
          b.set(a.subarray(o, o + 4), moved * 4);
          moved++;
          continue;
        }
        if (kept !== i) a.copyWithin(kept * 4, o, o + 4);
        kept++;
      }
      g.instanceCount = kept;
      attr.needsUpdate = true;
      if (out) {
        out.to.instanceCount = moved;
        out.tile.needsUpdate = true;
      }
    });
  };

  // ---- hung in the flat's world: the ground's own world is (north' - n0, up, east' - e0) of its rectangle
  const object = new Group();
  object.name = 'wyoming world';
  object.add(ground.object);
  ground.object.position.set(cut.n0 - flat.n0, -spec.drop, cut.e0 - flat.e0);
  ground.object.updateMatrixWorld(true);

  // the camera as the ground's own frame sees it (Ground.update culls and sweeps in that frame)
  const proxy = new PerspectiveCamera();
  proxy.matrixAutoUpdate = false;
  const shift = new Matrix4().makeTranslation(-(cut.n0 - flat.n0), spec.drop, -(cut.e0 - flat.e0));
  const at = new Vector3();
  const update = (ctx: IslandContext, camera: PerspectiveCamera): LodStats => {
    const s = ctx.sunDirection;
    U.sun.value.set(s.z, s.x, s.y);
    U.sunE.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
    U.skyE.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity);
    U.groundE.value.set(ctx.fill.groundColor.r, ctx.fill.groundColor.g, ctx.fill.groundColor.b).multiplyScalar(ctx.fill.intensity);
    proxy.fov = camera.fov;
    proxy.aspect = camera.aspect;
    proxy.near = camera.near;
    proxy.far = camera.far;
    proxy.projectionMatrix.copy(camera.projectionMatrix);
    proxy.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    proxy.matrixWorld.multiplyMatrices(shift, camera.matrixWorld);
    proxy.matrixWorldInverse.copy(proxy.matrixWorld).invert();
    at.setFromMatrixPosition(camera.matrixWorld);
    // real space (the true cut's display space is real space): east, north, and up over the lowered ground
    const camE = at.z + flat.e0;
    const camN = at.x + flat.n0;
    const camU = at.y + spec.drop;
    const inside = camE > R.west && camE < R.east && camN > R.south && camN < R.north;
    const yRef = inside ? terrain.heightAt(camE, camN) : 0;
    const before = ground.stats;
    const stats = ground.update(proxy, [camE, camN, camU], [camE, camN, camU], yRef, ctx.renderer.domElement.height);
    // (a new choice of tiles: sort it; an unchanged one was sorted when it was made)
    if (stats !== before && spec.floor !== 'sunk') sort();
    return stats;
  };

  return {
    spec,
    cut,
    ground,
    object,
    textures: ground.textures,
    uniforms: U,
    update,
    dispose: () => ground.dispose(),
  };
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
