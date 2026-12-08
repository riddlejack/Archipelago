// Wyoming island: THE WORLD round the slab. The Teton range and the valley's other horizons at their true place and
// size, the slab floating in the valley's air in front of them (Jack, October 8: the mountains apart from the slab as its surroundings, at true size, moving with the pan). One call, `mountWorld`, for any cut: the slab's rectangle in the gate's frame, the floor, the instant.
//
// GEOMETRY. The true cut's tiles (ground.ts: the 10 m range-h on the range, the 30 m slab-h elsewhere, level of
// detail by size on screen) over the valley's rectangle (remap.ts DEFAULT_SLAB, 39.5 x 33 km), hung at their real
// place in the slab's frame. Real geometry, not a picture: the skyline is the sheets' own from wherever the camera
// stands (measured against one marched from the sheets: `skyline` below), and the range turns with the orbit.
//
// COST. Measured on the probe (world.ts, October 8): with the near ground's own material the far world cost 30 ms a
// frame at 4000 x 2400; the same two million triangles in a flat colour cost nothing measurable. So the triangles
// stay and the material is the far world's own: per pixel one baked albedo (each sheet's ground paint, run once at
// load over its own grid by ground.ts surfaceColour into a half-float picture with mipmaps: the same paint the slab
// and the old backdrop have, prefiltered at the sheet's texel), the sheets' slope, cast shadow and openness, the land
// cover's water, the hour's cloud over the point, the sun and the sky's light, the air (air.ts, closed form) and the
// shafts. Eight lookups where the near ground has forty.
//
// THE FLOOR, two to compare (&floor=):
//   haze (the default)  the floor near the slab dissolves into the air. How much is a function of the VIEW
//                       DIRECTION only (and the camera's height over the floor): a ray going down at depression d
//                       from a camera h metres over the floor would meet a level floor h / d metres off, and that
//                       distance, from `near` (all air) to `far` (all land), is the dissolve. Every point along one
//                       ray is dissolved alike, so nothing nearer can let anything farther show through it (the
//                       probe's ridges 1.5 to 6 km off ghosted through each other: it faded each point by its own
//                       distance, by opacity). Land standing above the camera's horizon is never dissolved. The land
//                       is opaque and depth tested; what it dissolves into is the colour of the sky behind it in that
//                       direction (`behind`, the same function the background is drawn with), with a dither of a
//                       255th against banding, so the floor's edge and the hole round the slab cannot be seen.
//   valley              the valley floor drawn in full from the slab's edge.
// The data's own edges fade into the same air over `rim` metres.
//
// THE TETONS ALONE (`tetons`, round three, the default from creek.ts; Jack, October 8: remove all but the distant Tetons and the clouds; the slab floats free). Only the range is drawn. Everything east of the range sheet (TETONS.east:
// Signal Mountain, the hills toward Mount Leidy, the Gros Ventre; the range front itself is at east -16,000 to
// -18,500, its northern hills at -14,000) sinks TETONS.sink metres in the vertex stage, so nothing of it stands over
// the horizon; tiles wholly east of it are not drawn. Ground less than TETONS.lo to TETONS.hi metres over the slab's
// floor (the valley floor, the lake, the moraines, what sank) takes the colour behind it; over the horizon that is the
// haze band just under the horizon in the same bearing (valley.ts lower), so the range's foot goes into the haze and
// the range stands on it rather than floating, and under the horizon it is the background itself, so it vanishes.
//
// SHAFTS: sky.ts lets them stand only in air above the horizon.
import { ClampToEdgeWrapping, DoubleSide, DynamicDrawUsage, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene, Vector3, type WebGPURenderer, Vector2 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { IslandContext } from '../types';
import { makeAir, type Air, type AirParams } from './air';
import type { Clouds } from './clouds';
import { Ground, makeNodes, makeUniforms, surfaceColour, type GroundTextures, type GroundUniforms, type LodStats } from './ground';
import { DATA, DEFAULT_SLAB, RANGE, trueCut, type Cut, type Rect } from './remap';
import { BLEND, type Derived, type Terrain } from './sheets';
import { makeHour, type Hour } from './sky';
import { sceneSize } from '../renderer';
import { warmDraw } from '../warm-pipelines';
/** the picture's size as the scene pass draws it (a governor step shrinks it, not the canvas: renderer.ts sceneSize) */
const drawn = new Vector2();
/* eslint-disable @typescript-eslint/no-explicit-any */
const { clamp, dot, float, fract, length, max, min, mix, normalize, positionWorld, pow, reflect, screenCoordinate, smoothstep, texture, uniform, uv, vec2, vec3 } = TSL as any;
type N = any;

export type Floor = 'haze' | 'valley' | 'sunk';

export interface FarSpec {
  floor: Floor;
  /** Metres the world is lowered (the sunk floor; 0 otherwise). */
  drop: number;
  /** The haze floor: where a ray's level floor would lie all air (`near`) and all land (`far`), metres. Tiles wholly within `near` of the slab are not drawn. */
  near: number;
  far: number;
  /** The valley floor: metres past the slab's edge where the world's ground starts. */
  hole: number;
  /** Metres over which the world fades into the air at the data's own edges. */
  rim: number;
  /** Triangles. */
  budget: number;
  /** Skip ground behind nearer ground (ground.ts sweep: script time on every moving frame). */
  horizon: boolean;
  /** 'far' (the far material), 'full' (the near ground's own, for comparison), 'mask' (white, for the skyline check), 'albedo'. */
  material: 'far' | 'full' | 'mask' | 'albedo';
  /**
   * THE FOOT: the valley's air lies thickest on its floor, so ground low over the valley and far off goes into the
   * air behind it: by its height over the slab's floor (curvature put back), all of `footMax` at the floor and none
   * `foot` metres up, and by its horizontal distance from the camera, from none at `footFrom` to all at `footTo`.
   * The range's foot, the moraines and the far valley's tree lines then fade into the valley's air (valley.ts) with
   * no hard base line round the turn. 0: off.
   */
  foot: number;
  footMax: number;
  footFrom: number;
  footTo: number;
  /** The Teton range alone (TETONS; the head of this file). */
  tetons: boolean;
}

/** The Teton range alone: the front (east, metres in the gate's frame) and its ease; the foot's band over the slab's floor. */
export const TETONS = { east: -12500, blend: 500, sink: 900, lo: 110, hi: 420 };

export const FAR: FarSpec = { floor: 'haze', drop: 0, near: 1500, far: 9000, hole: 0, rim: 2500, budget: 2.0e6, horizon: false, material: 'far', foot: 380, footMax: 0.62, footFrom: 2500, footTo: 16000, tetons: false };

export interface FarWorld {
  spec: FarSpec;
  cut: Cut;
  ground: Ground;
  object: Group;
  textures: GroundTextures;
  uniforms: GroundUniforms;
  air: Air;
  /** Every frame: the light's numbers, the bake on the first, the tiles for this camera. */
  update: (ctx: IslandContext, camera: PerspectiveCamera) => LodStats;
  /** The bake's pipelines asked for ahead (the reveal's compile), where the first frame would make them. */
  warm: (renderer: WebGPURenderer) => void;
  /** For the checks: the skyline marched from the sheets for this camera, device px from the top, per column (NaN: none). */
  skyline: (camera: PerspectiveCamera, width: number, height: number, stride?: number) => Float32Array;
  dispose: () => void;
}

export interface FarOptions {
  terrain: Terrain;
  derived: Derived;
  /** The slab's rectangle (gate frame, metres) and the world's origin: world x = north - n0, y = up, z = east - e0. */
  rect: Rect;
  e0: number;
  n0: number;
  spec: FarSpec;
  air: AirParams;
  clouds: Clouds | null;
  /** The colour behind the world in a real-space unit direction (east, north, up): what the background shows there. */
  behind: ((dir: N) => N) | null;
  /** The near ground's textures, if already made (they are made here otherwise and shared back). */
  debug: string | null;
}

const uvOf = (en: N, r: Rect): N => vec2(en.x.sub(r.west).div(r.east - r.west), float(r.north).sub(en.y).div(r.north - r.south));
const rangeW = (east: N): N => smoothstep(0, 1, float(RANGE.east).sub(east).div(BLEND)).mul(smoothstep(0, 1, east.sub(RANGE.west).div(BLEND)));

/** The ground's paint (ground.ts surfaceColour, its 'albedo' output) over one sheet's grid, drawn once into a picture. */
class AlbedoBake {
  readonly target: RenderTarget;
  private scene = new Scene();
  private camera = new OrthographicCamera(0, 1, 1, 0, -1, 1);
  private material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, side: DoubleSide });
  private plane = new PlaneGeometry(1, 1);
  constructor(t: GroundTextures, U: GroundUniforms, r: Rect, cell: number, name: string) {
    const w = Math.round((r.east - r.west) / cell);
    const h = Math.round((r.north - r.south) / cell);
    this.target = new RenderTarget(w, h, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.target.texture.name = name;
    this.target.texture.wrapS = this.target.texture.wrapT = ClampToEdgeWrapping;
    this.target.texture.anisotropy = 4;
    this.plane.translate(0.5, 0.5, 0);
    // (a picture drawn into a target is read back top row first: the quad's y = 1 is the north edge, read at v = 0, as uvOf has it)
    const nodes = makeNodes(t, U);
    const en = vec2(uv().x.mul(r.east - r.west).add(r.west), uv().y.mul(r.north - r.south).add(r.south));
    const P = vec3(en, nodes.height(en));
    const air = makeAir(U);
    this.material.colorNode = surfaceColour(t, U, air, 'albedo', P);
    this.material.toneMapped = false;
    this.material.name = name;
    const mesh = new Mesh(this.plane, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  /** Its pipeline asked for ahead, without drawing (warm-pipelines.ts). */
  warm(renderer: WebGPURenderer): void {
    warmDraw(renderer, this.scene, this.target, this.camera);
  }
  render(renderer: WebGPURenderer): void {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
  }
  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.plane.dispose();
  }
}

/**
 * The far material's colour at the real point P (east, north, up): what the camera at U.camReal sees, before the
 * floor's dissolve. Eight lookups: two albedos, two slopes, two masks, the cover's water, the cloud over P.
 */
function farColour(t: GroundTextures, U: GroundUniforms, air: Air, albR: N, albS: N, P: N): N {
  const wR = rangeW(P.x);
  const uR = uvOf(P, RANGE);
  const uS = uvOf(P, DATA);
  const albedo = mix(texture(albS, uS).rgb, texture(albR, uR).rgb, wR);
  const slope = mix(texture(t.slabSlope, uS).rg, texture(t.rangeSlope, uR).rg, wR);
  const mask = mix(texture(t.slabMask, uS), texture(t.rangeMask, uR), wR);
  const water = smoothstep(0.47, 0.53, texture(t.cover, uS).bias(1).b);
  const n = normalize(vec3(slope.x.negate(), slope.y.negate(), 1));
  // the light as the near ground has it (ground.ts surfaceColour): the sun with its baked cast shadow and the hour's
  // cloud, the fill leaned away from the sun, the overcast from above, the openness on both and half of it on the sun
  const nl = max(dot(n, U.sun), 0);
  const lean = normalize(vec3(U.sun.xy.mul(-0.45), 1));
  const hemi = mix(U.groundE, U.skyE, dot(n, lean).mul(0.5).add(0.5));
  const cavity = mix(float(1), smoothstep(0.2, 0.85, mask.b), mix(float(0.5), float(0.6), wR));
  const deck = air.deck(P);
  const irradiance = U.sunE.mul(nl.mul(mask.g).mul(cavity).mul(deck.a)).add(hemi.mul(air.fill).add(deck.rgb.mul(n.z.mul(0.5).add(0.5))).mul(mask.b));
  const land = albedo.mul(irradiance).mul(1 / Math.PI);
  // still water (Jackson Lake, the Snake): the sky by Fresnel over a dark body
  const V = normalize(U.camReal.sub(P));
  const fres = float(0.02).add(pow(float(1).sub(max(V.z, 0)), 5).mul(0.98));
  const lake = vec3(0.012, 0.035, 0.06).mul(irradiance).mul(1 / Math.PI).mul(float(1).sub(fres)).add(air.sky(reflect(V.negate(), vec3(0, 0, 1))).mul(fres));
  return air.apply(mix(land, lake, water), P);
}

/** The world's ground and its far material, hung in the slab's frame. */
export function makeFar(o: FarOptions): FarWorld {
  const { terrain, spec } = o;
  const R: Rect = { ...DEFAULT_SLAB };
  const rect = o.rect;
  const cx = (rect.west + rect.east) / 2;
  const cy = (rect.south + rect.north) / 2;
  const floorUp = terrain.heightAt(cx, cy);
  const cut = trueCut(R, [cx, cy, floorUp]);
  const U = makeUniforms(cut);
  const air = makeAir(U, o.air);
  let hour: Hour | null = null;
  if (o.clouds) {
    hour = makeHour(o.clouds, U, air);
    air.deck = hour.deck;
    air.fill = hour.fill;
    air.shafts = hour.shafts;
    air.sky = hour.soft;
  }
  const ground = new Ground(terrain, o.derived, cut, U, air, { tau: 1, flat: 0.35, budget: spec.budget, budgetFar: spec.budget, horizon: spec.horizon }, { debug: o.debug, diorama: false });
  const t = ground.textures;

  // ---- the bakes: each sheet's paint over its own grid (made at once, drawn on the first frame)
  const Ubake = makeUniforms(cut);
  Ubake.nearOn.value = 0;
  Ubake.camReal.value.set(cx, cy, floorUp + 2.0e5);
  const bakeR = new AlbedoBake(t, Ubake, RANGE, 10, 'wyoming far albedo (range-h)');
  const bakeS = new AlbedoBake(t, Ubake, DATA, 30, 'wyoming far albedo (slab-h)');
  let baked = false;

  // ---- the material
  const m = (ground.object.children[0] as Mesh).material as MeshBasicNodeMaterial;
  const P = vec3(positionWorld.z.add(o.e0), positionWorld.x.add(o.n0), positionWorld.y.add(spec.drop));
  const D = P.sub(U.camReal);
  const view = D.div(max(length(D), 1e-3));
  // the haze floor's dissolve (the head of this file): by the ray's level-floor distance, so alike along the ray
  const floorZ = uniform(floorUp - spec.drop);
  const h = max(U.camReal.z.sub(floorZ), 1);
  const dNom = h.div(max(view.z.negate(), 1e-6));
  let a: N = spec.floor === 'haze' ? float(1).sub(smoothstep(spec.near, Math.max(spec.near + 1, spec.far), dNom)) : float(0);
  // the foot: low ground far off goes into the valley's air (FarSpec.foot)
  if (spec.foot > 0) {
    const hz = length(D.xy);
    const over = P.z.sub(floorZ).add(hz.mul(hz).mul(0.87 / 6371000 / 2));
    const low = float(1).sub(smoothstep(0, spec.foot, over));
    a = max(a, low.mul(low).mul(smoothstep(spec.footFrom, spec.footTo, hz)).mul(spec.footMax));
  }
  // the data's edges
  const edge = min(min(P.x.sub(R.west), float(R.east).sub(P.x)), min(P.y.sub(R.south), float(R.north).sub(P.y)));
  a = max(a, float(1).sub(smoothstep(0, Math.max(1, spec.rim), edge)));
  // a 255th of dither (interleaved gradient noise on the device pixel) so the long fades do not band
  const ign = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
  a = clamp(a.add(ign.sub(0.5).mul(1 / 255)), 0, 1);
  const behind = o.behind ?? (hour ? hour.behind : (d: N): N => air.sky(d));
  let colour: N;
  if (spec.material === 'mask') colour = vec3(1, 1, 1);
  else if (spec.material === 'full') colour = mix(m.colorNode, behind(view), a);
  else {
    colour = spec.material === 'albedo' ? mix(texture(bakeS.target.texture, uvOf(P, DATA)).rgb, texture(bakeR.target.texture, uvOf(P, RANGE)).rgb, rangeW(P.x)) : mix(farColour(t, U, air, bakeR.target.texture, bakeS.target.texture, P), behind(view), a);
  }
  // the Tetons alone: all that is not the range goes into the haze band at the horizon in its own bearing
  if (spec.tetons && spec.material !== 'mask') {
    const hz = length(D.xy);
    const over = P.z.sub(floorZ).add(hz.mul(hz).mul(0.87 / 6371000 / 2));
    const off = float(1).sub(smoothstep(TETONS.lo, TETONS.hi, over));
    const band = behind(normalize(vec3(view.x, view.y, min(view.z, -0.0008))));
    colour = mix(colour, band, clamp(off.add(ign.sub(0.5).mul(1 / 255)), 0, 1));
    // what is east of the range sinks out of sight (the local frame's z is east - origin.x)
    const base = m.positionNode as N;
    const sink = smoothstep(TETONS.east - TETONS.blend, TETONS.east, base.z.add(U.origin.x)).mul(TETONS.sink);
    m.positionNode = vec3(base.x, base.y.sub(sink), base.z);
  }
  m.colorNode = colour;
  m.opacityNode = null;
  m.transparent = false;
  m.fog = false;
  m.needsUpdate = true;

  // ---- tiles: the haze floor's near ring is left out tile by tile; tiles that cross its edge, or touch the slab on
  // the valley floor, are drawn with a second material that cuts them there. NOTHING ELSE DISCARDS: a material that
  // can discard loses the GPU's early depth test for every fragment it draws.
  const e = P.x;
  const nn = P.y;
  const dx = max(max(float(rect.west).sub(e), e.sub(rect.east)), 0);
  const dn = max(max(float(rect.south).sub(nn), nn.sub(rect.north)), 0);
  const dSlab = length(vec2(dx, dn));
  let hole: { parts: { to: InstancedBufferGeometry; tile: InstancedBufferAttribute }[] } | null = null;
  const CUT = 384;
  const mats: MeshBasicNodeMaterial[] = [];
  if (spec.floor !== 'sunk') {
    const mat = new MeshBasicNodeMaterial();
    mat.name = 'wyoming world ground (round the slab)';
    mat.positionNode = m.positionNode;
    mat.colorNode = colour;
    mat.fog = false;
    mat.maskNode = dSlab.greaterThan(spec.floor === 'haze' ? spec.near : spec.hole);
    mats.push(mat);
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
      return { to, tile };
    });
    hole = { parts };
  }
  const reachOf = (e0: number, n0: number, size: number): [number, number] => {
    const gap = (a0: number, a1: number, b0: number, b1: number): number => Math.max(0, b0 - a1, a0 - b1);
    const near = Math.hypot(gap(e0, e0 + size, rect.west, rect.east), gap(n0, n0 + size, rect.south, rect.north));
    let far = 0;
    for (const ce of [e0, e0 + size]) for (const cn of [n0, n0 + size]) far = Math.max(far, Math.hypot(Math.max(0, rect.west - ce, ce - rect.east), Math.max(0, rect.south - cn, cn - rect.north)));
    return [near, far];
  };
  const sort = (): void => {
    (ground.object.children.slice(0, 2) as Mesh[]).forEach((mesh, k) => {
      const g = mesh.geometry as InstancedBufferGeometry;
      const attr = g.getAttribute('tile') as InstancedBufferAttribute;
      const arr = attr.array as Float32Array;
      const out = hole ? hole.parts[k] : null;
      const b = out ? (out.tile.array as Float32Array) : null;
      let kept = 0;
      let moved = 0;
      for (let i = 0; i < g.instanceCount; i++) {
        const q = i * 4;
        const size = arr[q + 2];
        const pad = (size / 32) * 0.6 + 2;
        const [near, far] = reachOf(arr[q] - pad, arr[q + 1] - pad, size + 2 * pad);
        if (spec.floor === 'haze' && far < spec.near) continue;
        // the Tetons alone: a tile wholly east of the range front is not drawn
        if (spec.tetons && arr[q] - pad > TETONS.east) continue;
        if (b && near <= (spec.floor === 'haze' ? spec.near : spec.hole + 1) && moved < CUT) {
          b.set(arr.subarray(q, q + 4), moved * 4);
          moved++;
          continue;
        }
        if (kept !== i) arr.copyWithin(kept * 4, q, q + 4);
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

  // ---- hung in the slab's world: the ground's own world is (north - its n0, up, east - its e0)
  const object = new Group();
  object.name = 'wyoming world';
  object.add(ground.object);
  ground.object.position.set(cut.n0 - o.n0, -spec.drop, cut.e0 - o.e0);
  ground.object.updateMatrixWorld(true);
  const proxy = new PerspectiveCamera();
  proxy.matrixAutoUpdate = false;
  const shift = new Matrix4().makeTranslation(-(cut.n0 - o.n0), spec.drop, -(cut.e0 - o.e0));
  const at = new Vector3();
  const update = (ctx: IslandContext, camera: PerspectiveCamera): LodStats => {
    if (!baked) {
      bakeR.render(ctx.renderer as unknown as WebGPURenderer);
      bakeS.render(ctx.renderer as unknown as WebGPURenderer);
      baked = true;
    }
    const s = ctx.sunDirection;
    U.sun.value.set(s.z, s.x, s.y);
    U.sunE.value.set(ctx.sun.color.r, ctx.sun.color.g, ctx.sun.color.b).multiplyScalar(ctx.sun.intensity);
    U.skyE.value.set(ctx.fill.color.r, ctx.fill.color.g, ctx.fill.color.b).multiplyScalar(ctx.fill.intensity);
    U.groundE.value.set(ctx.fill.groundColor.r, ctx.fill.groundColor.g, ctx.fill.groundColor.b).multiplyScalar(ctx.fill.intensity);
    proxy.projectionMatrix.copy(camera.projectionMatrix);
    proxy.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    proxy.fov = camera.fov;
    proxy.aspect = camera.aspect;
    proxy.near = camera.near;
    proxy.far = camera.far;
    proxy.matrixWorld.multiplyMatrices(shift, camera.matrixWorld);
    proxy.matrixWorldInverse.copy(proxy.matrixWorld).invert();
    at.setFromMatrixPosition(camera.matrixWorld);
    const camE = at.z + o.e0;
    const camN = at.x + o.n0;
    const camU = at.y + spec.drop;
    U.camReal.value.set(camE, camN, camU);
    const inside = camE > R.west && camE < R.east && camN > R.south && camN < R.north;
    const before = ground.stats;
    const stats = ground.update(proxy, [camE, camN, camU], [camE, camN, camU], inside ? terrain.heightAt(camE, camN) : 0, sceneSize(ctx.renderer, drawn).y);
    if (stats !== before && spec.floor !== 'sunk') sort();
    return stats;
  };

  /** The skyline from the sheets (the checks): per column, the topmost device row whose ray meets the ground. */
  const skyline = (camera: PerspectiveCamera, W: number, H: number, stride = 1): Float32Array => {
    camera.updateMatrixWorld();
    const out = new Float32Array(W).fill(NaN);
    const C = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ce = C.z + o.e0;
    const cn = C.x + o.n0;
    const cu = C.y + spec.drop;
    const inv = camera.projectionMatrixInverse;
    const mw = camera.matrixWorld;
    const p = new Vector3();
    const dirOf = (x: number, y: number): [number, number, number] => {
      p.set((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).applyMatrix4(inv).applyMatrix4(mw).sub(C).normalize();
      return [p.z, p.x, p.y];
    };
    const bend = 0.13 / (2 * 6371000);
    // does the ray meet the ground within the data? (5 m steps on the range's 10 m, 15 m beyond 30 km)
    const hits = (d: [number, number, number]): boolean => {
      const hz = Math.hypot(d[0], d[1]);
      for (let s = 50; s < 42000; s += s < 30000 ? 5 : 15) {
        const e = ce + (d[0] / hz) * s;
        const n = cn + (d[1] / hz) * s;
        if (e < R.west || e > R.east || n < R.south || n > R.north) return false;
        const z = cu + (d[2] / hz) * s;
        const g = terrain.heightAt(e, n);
        if (g - spec.drop + bend * s * s * (Math.abs(cu - g) < 3000 ? 1 : 0) >= z) return true;
      }
      return false;
    };
    for (let x = 0; x < W; x += stride) {
      let lo = 0;
      let hi = H * 0.95;
      if (!hits(dirOf(x + 0.5, hi))) continue;
      if (hits(dirOf(x + 0.5, lo))) {
        out[x] = 0;
        continue;
      }
      for (let k = 0; k < 16; k++) {
        const mid = (lo + hi) / 2;
        if (hits(dirOf(x + 0.5, mid))) hi = mid;
        else lo = mid;
      }
      out[x] = (lo + hi) / 2;
    }
    return out;
  };

  return {
    spec,
    cut,
    ground,
    object,
    textures: t,
    uniforms: U,
    air,
    update,
    warm: (renderer) => {
      if (baked) return;
      bakeR.warm(renderer);
      bakeS.warm(renderer);
    },
    skyline,
    dispose: () => {
      ground.dispose();
      bakeR.dispose();
      bakeS.dispose();
      for (const x of mats) x.dispose();
    },
  };
}

export interface MountWorldOptions extends Partial<FarSpec> {
  terrain: Terrain;
  derived: Derived;
  rect: Rect;
  e0: number;
  n0: number;
  air: AirParams;
  clouds?: Clouds | null;
  /** The instant the world is lit for (ISO UTC): the engine's sun is the def's; this is recorded for the checks. */
  instant?: string;
  /** What the floor dissolves into, a real-space direction (valley.ts behind); else the core's dome, else the hour's sky. */
  behind?: ((dir: N) => N) | null;
}

/**
 * The world round any cut's slab: made, added to ctx.world, updated every frame, disposed with the island. The colour
 * the floor dissolves into is the core's dome (ctx.sky.at) when the island has one, else the hour's sky (sky.ts).
 */
export function mountWorld(ctx: IslandContext, opts: MountWorldOptions): FarWorld {
  const spec: FarSpec = { ...FAR, ...Object.fromEntries(Object.entries(opts).filter(([k]) => k in FAR)) } as FarSpec;
  const core = ctx.sky && ctx.sky.shown ? ctx.sky : null;
  let behind: ((dir: N) => N) | null = opts.behind ?? null;
  if (!behind && core) behind = (d: N): N => core.at(vec3(d.y, d.z, d.x));
  const w = makeFar({ terrain: opts.terrain, derived: opts.derived, rect: opts.rect, e0: opts.e0, n0: opts.n0, spec, air: opts.air, clouds: opts.clouds ?? null, behind, debug: null });
  ctx.world.add(w.object);
  for (const m of w.ground.object.children) m.renderOrder = ctx.order.ground;
  ctx.onFrame(() => w.update(ctx, ctx.camera));
  // the bake's pipelines in the reveal's compile, not the first frame's (speed build, lever 3)
  let warmed = false;
  ctx.onDispose(ctx.forCompile(() => {
    if (warmed) return;
    warmed = true;
    w.warm(ctx.renderer as unknown as WebGPURenderer);
  }));
  ctx.onDispose(() => {
    ctx.world.remove(w.object);
    w.dispose();
  });
  return w;
}

