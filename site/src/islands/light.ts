// The island's light: one directional key (the sun, or whatever an island makes of it) with a shadow map
// fitted to the whole slab, and a hemisphere fill so faces turned from the key are dark, not black.
//
// The shadow: an orthographic map looking down the light, its frustum the slab's box (plinth included) seen
// from the light, so every texel is used and nothing depends on the camera: the map is drawn once and its
// edges hold still while the orbit turns. three draws back faces into it (see types.ts, LIGHT), which keeps
// lit faces free of acne without a bias wide enough to lift shadows off their casters. The cut faces do not
// cast (slab.ts): an unseen body inside the slab, on the shadow layer, does it for them.
//
// The filter is the engine's own rather than three's PCF (r186 turns five taps by a per-pixel noise, which
// reads as grain at device pixels): nine hardware-filtered comparisons under a tent, each against the depth
// the receiver's own plane has at that tap; a penumbra about four texels wide (about a metre on the Australia
// slab at 4096), the same on both backends.
//
// The near map (round four; his review 3, Australia: jagged shadow edges). The slab's map is about
// 0.25 m a texel on Australia and 0.35 m or more on Sand to sea, while the camera now flies to a few metres off
// any surface. A second map, NEAR_SIZE square, is fitted round the ground the camera sees close by: the view's
// edge and centre rays are marched to the ground (heightAt), out to NEAR_REACH times the nearest hit, the hits
// and the same points raised a little are boxed in the light's own axes, the box padded by half again and
// rounded up a step of a square root of two from NEAR_TEXEL_MIN a texel, its corner snapped to whole texels (so
// a box that moves draws every edge it keeps exactly as before). It is drawn again only when what the camera
// sees leaves the box's inner part, the box would be half the size, or the light has turned by half a near
// texel; never while the camera holds still. Its casters are what its narrow frustum keeps (three culls by it).
// Fragments read it inside the box, the slab's map outside, and the two mixed across NEAR_FADE of the box at its
// edge, so the join is a band where the edge sharpens, not a line; only the map in force is read away from the
// band. It stands aside where it would be no finer than three quarters of the slab's texel (a far orbit: it is not drawn at
// all there), easing out on the way, at the governor's tiers 3 and 4 (a 1024 slab map), and with ?near=off
// (the slab's map alone, as before). Same filter and the same receiver-plane bias, at its own texel.
import {
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  LinearSRGBColorSpace,
  NodeUpdateType,
  PMREMGenerator,
  RGBAFormat,
  RedFormat,
  ShadowBaseNode,
  ShadowNode,
  UnsignedByteType,
  Vector2,
  Vector3,
  DepthTexture,
  Box3,
  GreaterEqualCompare,
  LessEqualCompare,
  type Camera,
  type ColorRepresentation,
  type LightShadow,
  type Light,
  type NodeBuilder,
  type NodeFrame,
  type Bone,
  type BufferGeometry,
  type Mesh,
  type Object3D,
  type RenderTarget,
  type Scene,
  type UniformNode,
  type WebGPURenderer,
} from 'three/webgpu';
import { SHADOW_LAYER } from './slab';
import {
  Fn,
  If,
  Loop,
  array,
  dFdx,
  dFdy,
  float,
  int,
  lightShadowMatrix,
  min,
  mix,
  normalWorld,
  normalView,
  lightTargetDirection,
  property,
  reference,
  renderGroup,
  sqrt,
  textureLoad,
  ivec2,
  shadowPositionWorld,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec4,
  type vec3,
} from 'three/tsl';

export interface LightBox {
  hw: number;
  hd: number;
  y0: number;
  y1: number;
}

export interface SkySpec {
  zenith?: ColorRepresentation;
  horizon?: ColorRepresentation;
  ground?: ColorRepresentation;
  intensity?: number;
  glow?: number;
}

/**
 * A drawn sky as an equirectangular map (64 x 32, half float; three filters it into the environment's mips):
 * the zenith's colour easing to the horizon's, a broad glow round the sun (the sun itself is the key light,
 * not in the map), and below the horizon what the ground gives back. Linear radiance.
 */
function skyTexture(o: SkySpec, sun: Vector3): DataTexture {
  const W = 64;
  const H = 32;
  const k = o.intensity ?? 1;
  const glow = o.glow ?? 0.6;
  const zenith = new Color(o.zenith ?? 0x5473a3);
  const horizon = new Color(o.horizon ?? 0x94a3b5);
  const ground = new Color(o.ground ?? 0x7b7061);
  const data = new Uint16Array(W * H * 4);
  const c = new Color();
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI;
      const dx = Math.cos(lon) * Math.cos(lat);
      const dy = Math.sin(lat);
      const dz = Math.sin(lon) * Math.cos(lat);
      if (dy >= 0) {
        c.copy(zenith).lerp(horizon, Math.pow(1 - dy, 2.6));
        const toSun = Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z);
        c.multiplyScalar(1 + glow * (Math.pow(toSun, 6) + 0.6 * Math.pow(toSun, 40)));
      } else {
        // just under the horizon the sky's own haze still shows; lower, the ground
        const t = Math.min(1, -dy / 0.18);
        c.copy(horizon).multiplyScalar(0.75).lerp(ground, t * t * (3 - 2 * t));
      }
      const q = (j * W + i) * 4;
      data[q] = DataUtils.toHalfFloat(c.r * k);
      data[q + 1] = DataUtils.toHalfFloat(c.g * k);
      data[q + 2] = DataUtils.toHalfFloat(c.b * k);
      data[q + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const t = new DataTexture(data, W, H, RGBAFormat, HalfFloatType);
  t.name = 'island sky';
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = LinearSRGBColorSpace;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export interface IslandLight {
  sun: DirectionalLight;
  fill: HemisphereLight;
  /** Give the scene its sky (if the island asked for one) for the light's direction as it stands. */
  environment: (scene: Scene, renderer: WebGPURenderer) => void;
  /** Unit vector from the ground toward the light; the island may write it. */
  direction: Vector3;
  /** Place the light and refit the slab's map if the direction or the map's size changed (true when it did); given
   *  the camera and the ground's height, place the near map for this view too (see the head of this file). */
  update: (mapSize: number, camera?: Camera, heightAt?: (x: number, z: number) => number) => boolean;
  /** Draw the shadow maps again on the next frame. */
  invalidate: () => void;
  /** This frame's moving casters (types.ts, LIGHT: ctx.shadows.moving), given each frame after update and before the
   *  scene's pass. */
  moving: (list: readonly Object3D[], bias?: MovingBias) => void;
  /** Draw every near map in the next frame whatever the view, where it stands (engine.ts, the reveal's compile):
   *  its casters' shadow pipelines are made then, unseen, with the rest. A map not in force is drawn there and not
   *  read (its `on` is 0); one in force is drawn as it is. Three makes a caster's shadow shader once per map, not once
   *  for all (an instanced mesh of up to 1000 instances binds its matrices as a uniform buffer named afresh at each
   *  build: Abisko's crust, Sand to sea's balusters), so drawing the slab's map alone at the compile is not enough. */
  forCompile: () => void;
  /** Run fn (a draw of the island's own, from another camera: water/bedbake.ts) with the slab's map alone read and no
   *  map drawn: every near map's share held at 0 and no map's redraw consumed, then all put back as they were. False
   *  (fn not run) while the slab's map is owed a redraw: it would be drawn with what fn's draw shows. */
  slabOnly: (fn: () => void) => boolean;
  dispose: () => void;
}

/** The sun's width as the ground sees it: tan(0.53 degrees). A shadow's edge is this times the distance from the
 *  receiver to the caster's edge soft (half a metre under a 50 m cliff, a few millimetres at a boot's sole). */
const SUN_WIDTH = Math.tan((0.53 * Math.PI) / 180);
/** The penumbra this fragment takes, metres across: found once per fragment (the blocker search in
 *  NearOrSlabShadow) and read by every map's filter. Unset (0) where there is no search: the old fixed edge. */
const penumbra = property('float', 'sunPenumbra');

/**
 * (r9-auperf, with the sun's gate) The screen derivatives the filters and the near maps' hand-over take, worked out
 * before the gate's branch, per material: a derivative inside a branch that some of a 2x2 block of pixels skip is
 * undefined, and the receiver's plane came out wrong in specks along every terminator (max 50 code values at the
 * slab's edge, 343 pixels over 8). Here each map's derivatives are its matrix times the receiver's position's and
 * normal's (shadowCoord is that matrix times position plus normal x normalBias, y flipped), the same quantity.
 */
const hoisted = new WeakMap<object, { dpx: Tsl; dpy: Tsl; dnx: Tsl; dny: Tsl }>();

/**
 * The engine's filter for one map: nine hardware-filtered comparisons under a tent, each against the receiver's own
 * plane. Given the map's texel in metres (`texelM`) and `soft` (the blocker search runs), the taps spread so the
 * edge is as wide as the sun makes it at this fragment (`penumbra`): spacing s texels with s*s/2 + 1/6 (the tent's and
 * the bilinear tap's variance) equal to the sun disc's, (w/2)^2/4; never under one texel (the old filter: an edge
 * about 3.3 texels wide), never over 1.5 (past that the nine taps part and the edge bands; the next coarser map takes
 * over first, NearOrSlabShadow).
 */
function softFilter(texel: UniformNode<'vec2', Vector2>, steepest: UniformNode<'float', number>, texelM?: UniformNode<'float', number>, soft?: () => boolean) {
  return Fn(({ depthTexture, shadowCoord, shadow, depthLayer }: { depthTexture: never; shadowCoord: ReturnType<typeof vec3>; shadow: LightShadow; depthLayer: number }, builder?: NodeBuilder) => {
    const layered = (depthTexture as unknown as { isArrayTexture?: boolean }).isArrayTexture === true;
    // The receiver's own plane in the map (receiver-plane depth bias): each tap is compared with the depth the
    // receiver's surface would have there, not with the centre's. Without it the taps that fall beyond a
    // caster's foot read as lit, and a faint light line follows the foot of every stack inside its shadow.
    const h = builder?.material ? hoisted.get(builder.material) : undefined;
    let uvx: Tsl, uvy: Tsl, zx: Tsl, zy: Tsl;
    if (h) {
      const m: Tsl = (reference('matrix', 'mat4', shadow) as Tsl).setGroup(renderGroup);
      const nb: Tsl = (reference('normalBias', 'float', shadow) as Tsl).setGroup(renderGroup);
      const ex: Tsl = m.mul(vec4(h.dpx.add(h.dnx.mul(nb)), 0)).xyz;
      const ey: Tsl = m.mul(vec4(h.dpy.add(h.dny.mul(nb)), 0)).xyz;
      uvx = vec2(ex.x, ex.y.negate());
      uvy = vec2(ey.x, ey.y.negate());
      zx = ex.z;
      zy = ey.z;
    } else {
      uvx = dFdx(shadowCoord.xy);
      uvy = dFdy(shadowCoord.xy);
      zx = dFdx(shadowCoord.z);
      zy = dFdy(shadowCoord.z);
    }
    const det = uvx.x.mul(uvy.y).sub(uvx.y.mul(uvy.x));
    const safe = det.abs().greaterThan(1e-12);
    const slope = vec2(uvy.y.mul(zx).sub(uvx.y.mul(zy)), uvx.x.mul(zy).sub(uvy.x.mul(zx))).div(safe.select(det, float(1)));
    // per texel, and never more than the steepest receiver that still takes light
    const most = vec2(steepest, steepest);
    const perTexel = safe.select(slope.mul(texel), vec2(0)).clamp(most.negate(), most);
    // the taps' spacing in texels (1: the fixed edge)
    const k = texelM ? penumbra.div(texelM) : float(0);
    const step = texelM && soft?.() ? (sqrt(k.mul(k).mul(1 / 8).sub(1 / 3).max(1)).min(1.5) as unknown as ReturnType<typeof float>) : float(1);
    if (SHADOW_LOOPS) return loopedFilter(depthTexture, shadowCoord, depthLayer, layered, texel, perTexel, step, k, !!(texelM && soft?.())) as never;
    const stepUv = texel.mul(step);
    const stepZ = perTexel.mul(step);
    const tap = (x: number, y: number, w: number) => {
      const t = texture(depthTexture, shadowCoord.xy.add(vec2(x, y).mul(stepUv)));
      return (layered ? t.depth(int(depthLayer)) : t).compare(shadowCoord.z.add(stepZ.x.mul(x)).add(stepZ.y.mul(y))).mul(w);
    };
    const tent = () => tap(-1, -1, 1).add(tap(0, -1, 2)).add(tap(1, -1, 1))
      .add(tap(-1, 0, 2)).add(tap(0, 0, 4)).add(tap(1, 0, 2))
      .add(tap(-1, 1, 1)).add(tap(0, 1, 2)).add(tap(1, 1, 1))
      .mul(1 / 16);
    if (!(texelM && soft?.())) return tent();
    // Past the tent's reach (an edge over TENT_REACH texels): the sun's disc itself, VOGEL taps of equal weight on a
    // golden-angle spiral of radius k/2 texels, each a bilinear comparison against the receiver's plane. The pattern
    // is the same at every pixel (no grain); its taps project onto any line no more than about two texels apart up
    // to VOGEL_REACH, so the edge has no bands. The edge keeps the fine map's position (its stair is a quarter of
    // that map's texel, whatever the width), and takes the sun's width from the taps.
    const lit = float(0).toVar();
    If(k.greaterThan(TENT_REACH), () => {
      // never wider than the disc draws without bands: past that the next coarser map takes the edge (NearOrSlabShadow)
      const half = k.min(VOGEL_REACH).mul(0.5);
      const r = texel.mul(half);
      const rz = perTexel.mul(half);
      type F = ReturnType<typeof float>;
      const taps = VOGEL_TAPS.map(([x, y]) => {
        const t = texture(depthTexture, shadowCoord.xy.add(vec2(x, y).mul(r)));
        return (layered ? t.depth(int(depthLayer)) : t).compare(shadowCoord.z.add(rz.x.mul(x)).add(rz.y.mul(y))) as unknown as F;
      });
      lit.assign(taps.reduce((a, b) => a.add(b) as unknown as F).mul(1 / VOGEL_TAPS.length));
    }).Else(() => {
      lit.assign(tent());
    });
    return lit;
  });
}

/** Lab: ?shadowloops=off keeps the filters' taps and the blocker search written out one by one (before round eight). */
const SHADOW_LOOPS = typeof location === 'undefined' || new URLSearchParams(location.search).get('shadowloops') !== 'off';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tsl = any; // the loops' nodes: TSL's types do not follow a Loop's index, an array's element or a var's swizzles
/** three's Loop with a named index (its types leave `name` out; nested loops need their own names). */
const LoopNamed = Loop as unknown as (p: { start: number; end: number; type: 'int'; condition: '<'; name: string }, body: (inputs: Tsl) => void) => void;

/**
 * softFilter's taps as loops (round eight: written out one by one, the five maps' filters and the blocker search
 * were thousands of nodes in every lit shader, and three built them in JavaScript on the main thread at the
 * reveal, about 30 ms a lit material at his Mac). The same taps, weights and order of summation, the same
 * comparison call; each loop's body a few nodes, emitted as a loop in WGSL and GLSL (constant bounds). What every
 * tap reads is held in variables before the loops, so each is worked out once per fragment and map.
 */
function loopedFilter(
  depthTexture: never,
  shadowCoord: Tsl,
  depthLayer: number,
  layered: boolean,
  texel: Tsl,
  perTexel: Tsl,
  step: Tsl,
  k: Tsl,
  soft: boolean,
): Tsl {
  type F = Tsl;
  type V2 = Tsl;
  const uv0 = shadowCoord.xy.toVar();
  const z0 = shadowCoord.z.toVar();
  const tex = (uv: V2) => {
    const t = texture(depthTexture, uv);
    return layered ? t.depth(int(depthLayer)) : t;
  };
  // the tent: rows y = -1, 0, 1, each x = -1, 0, 1, weights (2 - |x|)(2 - |y|) = 1 2 1 / 2 4 2 / 1 2 1, over 16
  const tent = (): F => {
    const stepUv = texel.mul(step).toVar();
    const stepZ = perTexel.mul(step).toVar();
    const sum = float(0).toVar();
    LoopNamed({ start: -1, end: 2, type: 'int', condition: '<', name: 'ty' }, ({ ty }: { ty: F }) => {
      LoopNamed({ start: -1, end: 2, type: 'int', condition: '<', name: 'tx' }, ({ tx }: { tx: F }) => {
        const x = float(tx);
        const y = float(ty);
        const w = float(2).sub(x.abs()).mul(float(2).sub(y.abs()));
        sum.addAssign(tex(uv0.add(vec2(x, y).mul(stepUv))).compare(z0.add(stepZ.x.mul(x)).add(stepZ.y.mul(y))).mul(w));
      });
    });
    return sum.mul(1 / 16);
  };
  if (!soft) return tent();
  const lit = float(0).toVar();
  If(k.greaterThan(TENT_REACH), () => {
    const half = k.min(VOGEL_REACH).mul(0.5);
    const r = texel.mul(half).toVar();
    const rz = perTexel.mul(half).toVar();
    const disc: Tsl = array(VOGEL_TAPS.map(([x, y]) => vec2(x, y))).toConst();
    const sum = float(0).toVar();
    LoopNamed({ start: 0, end: VOGEL_N, type: 'int', condition: '<', name: 'vi' }, ({ vi }: { vi: F }) => {
      const o = disc.element(vi);
      sum.addAssign(tex(uv0.add(o.mul(r))).compare(z0.add(rz.x.mul(o.x)).add(rz.y.mul(o.y))));
    });
    lit.assign(sum.mul(1 / VOGEL_TAPS.length));
  }).Else(() => {
    lit.assign(tent());
  });
  return lit;
}

/** The tent's widest edge, texels (its taps 1.5 texels apart); past it the disc of taps (softFilter). */
const TENT_REACH = 4.5;
/** The disc's taps: N points of equal weight on a golden-angle (Vogel) spiral in the unit disc. */
const VOGEL_N = 24;
const VOGEL_TAPS: Array<[number, number]> = Array.from({ length: VOGEL_N }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / VOGEL_N);
  const a = i * 2.399963229728653;
  return [r * Math.cos(a), r * Math.sin(a)];
});
/** The widest edge the disc draws without bands, texels: its taps about two texels apart, 2.26 sqrt(N). */
const VOGEL_REACH = 2.26 * Math.sqrt(VOGEL_N);

/** A near map's side in texels (at the governor's tiers 0 to 2; none below). */
const NEAR_SIZE = 2048;
/** Their finest texel, metres: a penumbra of about 4 cm at the closest views. Not coarser: the edge's stair (about
 *  a third of a texel, along the edge) stays under two device pixels to 5 m from the sand, as the 0.25 m slab
 *  texel did not at 60 m. */
const NEAR_TEXEL_MIN = 0.01;
/** How far each near map reaches along the view's rays, as a multiple of the nearest ground they meet: the first
 *  is finest; the others take over where a texel of the one before would cover more than a few pixels. */
// Three maps: what the grazing view needs (r4-E3 saw a later map's layer leave the first empty: that was the destroyed
// depth texture, fixed in NearArray.get by r4-E3c).
const NEAR_REACH = [2.5, 6, 15];
/** A near map counts fully while its texel is under the first share of the slab's, and not at all from the second. Up
 *  to half, it holds a 200 m view straight down over Australia's sand (a 0.11 m texel against the slab's 0.22): the
 *  slab map's stair there was 1.12 px RMS, 0.88 with it (r4-E3d; 0.3 and 0.5 before, which left 200 m to the slab). */
const NEAR_ON: [number, number] = [0.5, 0.75];
/** How much larger than what it must cover a map is drawn (so a moving camera does not draw it on every frame). */
const NEAR_PAD = 1.25;
/** The band at a near map's edge over which it gives way to the next, as a share of its side. */
const NEAR_FADE = 0.05;
/** The view's rays marched to the ground: the corners, the edges' middles, the centre (NDC). */
const NEAR_RAYS: Array<[number, number]> = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]];

/**
 * The near maps share one render target, an array of NEAR_REACH.length layers, so that every lit shader reads
 * them through one texture and one sampler (WebGPU allows a shader stage 16 samplers; the Australia cliff's
 * shader used 15). The colour attachment three gives a shadow target is one byte a texel here.
 */
class NearArray {
  private made: { shadowMap: RenderTarget; depthTexture: DepthTexture } | null = null;
  constructor(private readonly size: number, private readonly layers: number) {}
  get(builder: NodeBuilder): { shadowMap: RenderTarget; depthTexture: DepthTexture } {
    if (this.made) return this.made;
    const depthTexture = new DepthTexture(this.size, this.size, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, this.layers);
    depthTexture.name = 'NearShadowDepthTexture';
    depthTexture.compareFunction = builder.renderer.reversedDepthBuffer ? GreaterEqualCompare : LessEqualCompare;
    const shadowMap = (builder as unknown as { createRenderTarget: (w: number, h: number, o: object) => RenderTarget }).createRenderTarget(this.size, this.size, {
      depth: this.layers,
      useArrayDepthTexture: true,
    });
    shadowMap.texture.name = 'NearShadowMap';
    shadowMap.texture.type = UnsignedByteType;
    shadowMap.texture.format = RedFormat;
    shadowMap.depthTexture = depthTexture;
    // Made on the GPU now, while the shaders that read it are still being built. Left to its first draw (which can
    // come long after, when the eye first comes down), three makes the depth texture again at that draw and
    // destroys the first, which every lit shader built before then still binds: "Destroyed texture used in a
    // submit" on every frame after (round four, r4-E3c). (Each layer's first draw is still empty: `fresh` in makeLight.)
    (builder.renderer as unknown as { initRenderTarget: (t: RenderTarget) => void }).initRenderTarget(shadowMap);
    this.made = { shadowMap, depthTexture };
    return this.made;
  }
}

/**
 * three's ShadowNode.setup without the material's receivedShadowNode: under NearOrSlabShadow the maps' raw shadows
 * are mixed and the material's function is applied once, to the mix. Applied to each map inside the mix's branches,
 * a material's terms came out wrong: Sand to sea's ground (its terminator and the cape's terms) read a sunlit sea
 * cliff as shade wherever a near map held it (r5: a 200 m view, 110 against 162 levels; without its function, or
 * with the near maps off, 162).
 */
function bareShadowSetup(node: ShadowNode, builder: NodeBuilder) {
  if (builder.renderer.shadowMap.enabled === false) return;
  const self = node as unknown as { _currentShadowType: unknown; _node: unknown; _reset: () => void; setupShadow: (b: NodeBuilder) => unknown };
  return Fn(() => {
    const type = builder.renderer.shadowMap.type;
    if (self._currentShadowType !== type) {
      self._reset();
      self._node = null;
    }
    node.setupShadowPosition(builder);
    if (self._node === null) {
      self._node = self.setupShadow(builder);
      self._currentShadowType = type;
    }
    return self._node as never;
  })();
}

/** One near map: three's shadow node drawing into, and reading from, its layer of the shared array. */
/**
 * The moving casters (types.ts, LIGHT: `ctx.shadows.moving`). They have a map of their own (the near array's last layer, LayerShadowNode with only): an
 * orthographic box down the light fitted round them, MOVERS_SIZE square (a fourth layer of the near maps' array, so
 * no shader takes a texture or sampler more: Australia's ground is at WebGPU's limit), redrawn with them alone on a frame they moved,
 * and left out of the slab's map and the near maps, which are then not drawn for them at all (Abisko's team at his
 * start view: the slab and near maps redrawn whole each frame cost 1.4 ms, October 12). Receivers inside its box take
 * the darker of it and the slab's or near maps' shadow. Where the near maps cannot be had (WebGL2, an adapter at
 * WebGPU's default 16) or are off, they stay in the slab's and near maps and a frame they
 * moved redraws every map whole, as `ctx.shadows.dynamic` does. Their draws, and the others without them, go through
 * the renderer's object filter: the same casters' pipelines, nothing made after the reveal, nothing copied.
 */
class Movers {
  /** every object under the movers' roots, this frame */
  readonly set = new Set<Object3D>();
  /** they have their own map: the slab's and near maps leave them out */
  exclude = false;
  /** lab (window.__shadowMovers): draws since the load of the slab's map, the near layers and their own map, the frames
   *  they moved, and their reach (a box round their bones and casting meshes) and their map's side, metres */
  readonly count = { slab: 0, near: 0, own: 0, moved: 0, reach: [0, 0, 0, 0, 0, 0], side: 0 };
}

/** The movers' own map's least depth bias and its normal bias, metres (types.ts, ctx.shadows.movingBias). */
export interface MovingBias { depth: number; normal: number }
/** a texel's depth bias, no normal bias: the map as Abisko's team has had it */
const NO_BIAS: MovingBias = { depth: 0, normal: 0 };

/** The movers' own map's size, texels: about a centimetre and a quarter a texel on a box round Abisko's team (24 m). */
const MOVERS_SIZE = 2048; // NEAR_SIZE: a layer of the near maps' array

type RenderObjectFn = (object: Object3D, ...rest: unknown[]) => void;

/** three's shadow pass (draw) with only the objects for which keep(object) holds */
function drawKept(frame: NodeFrame, keep: (o: Object3D) => boolean, draw: () => void): void {
  const renderer = (frame as unknown as { renderer: WebGPURenderer }).renderer;
  const base = renderer.getRenderObjectFunction() as unknown as RenderObjectFn | null;
  const pass: RenderObjectFn = base ?? ((object, ...rest) => (renderer.renderObject as unknown as RenderObjectFn).call(renderer, object, ...rest));
  renderer.setRenderObjectFunction(((object: Object3D, ...rest: unknown[]) => {
    if (keep(object)) pass(object, ...rest);
  }) as never);
  try {
    draw();
  } finally {
    renderer.setRenderObjectFunction(base as never);
  }
}

class LayerShadowNode extends ShadowNode {
  /** only: the movers' own layer (Movers), drawn with them alone */
  constructor(light: Light, shadow: LightShadow, private readonly array: NearArray, layer: number, private readonly movers: Movers, private readonly only = false) {
    super(light, shadow);
    (this as unknown as { depthLayer: number }).depthLayer = layer;
  }
  setup(builder: NodeBuilder) {
    return bareShadowSetup(this, builder);
  }
  setupRenderTarget(_shadow: LightShadow, builder: NodeBuilder) {
    return this.array.get(builder);
  }
  renderShadow(frame: NodeFrame): void {
    // only this layer is cleared and drawn (three's pass takes the layer as the face of the target)
    const self = this as unknown as { shadowMap: RenderTarget; depthLayer: number };
    const m = this.movers;
    if (this.only) m.count.own++;
    else m.count.near++;
    const draw = (): void => {
      (frame as unknown as { renderer: WebGPURenderer }).renderer.setRenderTarget(self.shadowMap, self.depthLayer);
      (ShadowNode.prototype as unknown as { renderShadow: (f: NodeFrame) => void }).renderShadow.call(this, frame);
    };
    if (this.only) drawKept(frame, (o) => m.set.has(o), draw);
    else if (m.exclude && m.set.size > 0) drawKept(frame, (o) => !m.set.has(o), draw);
    else draw();
  }
}

/**
 * The slab's map as three draws it, its target made once and handed out early: the blocker search reads its depths.
 * Its colour attachment is one byte a texel, as the near maps' is (NearArray): three reads a shadow map's colour only
 * for transmitted shadows, which the islands never ask for, and a caster's pipeline depends on the attachment's
 * format, so with the two the same the near maps draw with the pipelines the reveal made for the slab's map (with
 * three's RGBA they were made at first sight, when the eye first came near the ground: Holy Cities 47 in the audit's
 * low flight; P1, October 10). A 4096 map's colour is 16 MB rather than 64. ?slabmap=rgba: three's, as before.
 */
class SlabShadowNode extends ShadowNode {
  private target: { shadowMap: RenderTarget; depthTexture: DepthTexture } | null = null;
  constructor(light: Light, shadow: LightShadow, private readonly movers: Movers) {
    super(light, shadow);
  }
  /** three's own step with the map's height its true size (THE SLAB'S RESIZES: the stored height carries the count) */
  private square<T>(step: () => T): T {
    const ms = (this as unknown as { shadow: LightShadow }).shadow.mapSize;
    const y = ms.y;
    ms.y = Math.round(ms.x);
    try {
      return step();
    } finally {
      ms.y = y;
    }
  }
  renderShadow(frame: NodeFrame): void {
    const draw = (): void => this.square(() => (ShadowNode.prototype as unknown as { renderShadow: (f: NodeFrame) => void }).renderShadow.call(this, frame));
    const m = this.movers;
    m.count.slab++;
    if (m.exclude && m.set.size > 0) drawKept(frame, (o) => !m.set.has(o), draw);
    else draw();
  }
  setup(builder: NodeBuilder) {
    return bareShadowSetup(this, builder);
  }
  setupRenderTarget(shadow: LightShadow, builder: NodeBuilder) {
    if (!this.target) {
      this.target = this.square(() => (ShadowNode.prototype as unknown as { setupRenderTarget: (s: LightShadow, b: NodeBuilder) => { shadowMap: RenderTarget; depthTexture: DepthTexture } }).setupRenderTarget.call(this, shadow, builder));
      if (typeof location === 'undefined' || new URLSearchParams(location.search).get('slabmap') !== 'rgba') {
        this.target.shadowMap.texture.format = RedFormat;
        this.target.shadowMap.texture.type = UnsignedByteType;
      }
    }
    return this.target;
  }
}

interface MoversPart {
  light: DirectionalLight;
  node: ShadowNode;
  /** 1 while they have their own map (Movers), else 0: the receivers skip it */
  on: UniformNode<'float', number>;
}

interface NearPart {
  light: DirectionalLight;
  node: ShadowNode;
  on: UniformNode<'float', number>;
  /** its texel, metres */
  texelM: UniformNode<'float', number>;
  /** the texel of the next coarser map in force (the next near map, else the slab's), metres */
  nextTexelM: UniformNode<'float', number>;
}

/** What the blocker search reads: the slab map's texel (uv), its texel in metres, its depth range in metres, and the
 *  steepest receiver's depth step per texel (so a tilted receiver does not block itself). */
interface SearchSpec {
  shadow: LightShadow;
  texel: UniformNode<'vec2', Vector2>;
  texelM: UniformNode<'float', number>;
  range: UniformNode<'float', number>;
  steepest: UniformNode<'float', number>;
}
/** Penumbra widths (in a map's texels) over which a near map hands the edge to the next coarser one. */
const HANDOVER: [number, number] = [VOGEL_REACH * 0.8, VOGEL_REACH];

/**
 * THE SUN'S GATE (round nine, r9-auperf; ?sungate=old is before). The search and the filters cost a fragment some 25 to
 * 60 texture reads; on a face turned from the sun (Australia's walls in his frame stand in their own shade at his
 * minute) none of it can show: three's standard lighting takes the sun as max(N.L, 0) times its colour times the
 * shadow, so where N.L is not above zero the product is zero whatever the shadow is. So for the materials whose
 * lighting is three's own (standardLit: MeshStandardNodeMaterial, Lambert, Phong, and no lighting model of their own;
 * not the water's, not Abisko's TopLight and FaceLight, not a physical material's clearcoat, whose normal is another),
 * the shadow is worked out only where N.L (the same normalView and light direction the lighting reads) is above zero.
 */
const SUN_GATE = typeof location === 'undefined' || new URLSearchParams(location.search).get('sungate') !== 'old';
/** Lab: ?shadowsearch=off leaves the blocker search out (penumbra 0, the fixed edge): what it costs, measured. */
const SEARCH_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('shadowsearch') === 'off';
/** Lab: ?sunhoist=off takes the derivatives inside the gate's branch (the specks along the terminators, measured). */
const HOIST_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sunhoist') === 'off';
/**
 * THE SLAB'S RESIZES (site-vbat, November 7: Jack's "the site just freaked out" over Mallorca). Each change of the slab
 * map's size (the governor's tiers: 1024 at tier 3, 4096, 8192 at the most detail) makes its render target again, and
 * three destroys the old depth texture. three gives a render object a full update (its bind groups checked against
 * the textures they hold) only when the light's map size differs from the size that object last drew with
 * (NodeMaterialObserver.getLightsData: width and height), so an object out of view while the size went 1024 -> 4096 ->
 * 1024 came back "unchanged" and drew with its old bind group: "Destroyed texture [ShadowDepthTexture] used in a
 * submit" on every frame (each frame refused, the canvas stale) until the size changed again. Measured on main: the
 * Formentor lighthouse's balusters, 15 frames; turned round over a tier change and back, 151; his flight, 12 s. So the
 * map's stored height carries a count of its resizes as a fraction (size + count / 4096), which three compares and
 * never draws with (SlabShadowNode draws and builds at the true size): every resize is new to every object, and each
 * takes its full update on its next draw, whatever size it last saw. The sizes per tier are as they were.
 * Lab: ?slabgen=off, without the count (the fault, for checking it).
 */
const SLAB_GEN_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('slabgen') === 'off';
/** Lab: ?ownlayer=old, the movers' own map as it was before November 6 (no shadow layer on its camera). */
const OWN_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ownlayer') === 'old';
function standardLit(m: unknown): boolean {
  const mat = m as { type?: string } | null;
  if (!mat || Object.prototype.hasOwnProperty.call(mat, 'setupLightingModel')) return false;
  return mat.type === 'MeshStandardNodeMaterial' || mat.type === 'MeshLambertNodeMaterial' || mat.type === 'MeshPhongNodeMaterial';
}

/**
 * The sun's shadow as the receiver takes it: the finest near map whose box holds it, the slab's map outside them
 * all, each mixed into the next across its box's edge band. Only the maps in force are read (the reads sit under
 * branches; the filter's derivatives are only off at a quad that straddles a band's edge, where the weight is 0
 * or 1).
 */
class NearOrSlabShadow extends ShadowBaseNode {
  constructor(
    light: Light,
    private readonly slab: SlabShadowNode,
    private readonly near: NearPart[],
    private readonly search: SearchSpec,
    /** Told once whether the near maps can be had: more sampled textures in every lit shader (renderer.ts). */
    private readonly usable: (yes: boolean) => void,
    /** The movers' own map (Movers), and told once whether a shader can take it (a third more sampled texture). */
    private readonly own: MoversPart,
    private readonly ownUsable: (yes: boolean) => void,
  ) {
    super(light);
    // the maps draw themselves (their own nodes); nothing to do before a render here
    this.updateBeforeType = NodeUpdateType.NONE;
  }

  setup(builder: NodeBuilder) {
    // WebGL2 (16 texture units on many machines) and an adapter that gave no more than WebGPU's default 16: the
    // slab's map alone, as before (the Australia cliff's and the ground's shaders already sample 16). The near maps
    // and the search's read of the slab map are two more textures; the near maps' one sampler is the only new one.
    const device = (builder.renderer.backend as unknown as { device?: { limits: { maxSampledTexturesPerShaderStage: number } } }).device;
    const yes = !!device && device.limits.maxSampledTexturesPerShaderStage >= 16 + 2;
    this.usable(yes);
    // (a layer of the near maps' array: no texture or sampler more than they take)
    const ownYes = yes;
    this.ownUsable(ownYes);
    // the maps below are set up bare (bareShadowSetup); the material's own function takes the result once
    const received = (builder.material as unknown as { receivedShadowNode?: (s: unknown) => unknown }).receivedShadowNode;
    hoisted.delete(builder.material);
    // (r9-auperf, with the gate: ?sungate=old) a material whose received shadow takes no argument draws its own shade
    // and never reads the maps (Australia's heath: its lobes, tussocks and canopy take the canopy's own shade): the
    // search and the filters are not written into its shader at all
    if (SUN_GATE && typeof received === 'function' && received.length === 0 && !(received as unknown as { isFn?: boolean }).isFn) {
      return Fn(() => {
        normalWorld.toVar('shadowNormalWorld');
        return (received as () => unknown)() as never;
      })();
    }
    if (!yes) return received ? Fn(() => received(this.slab) as never)() : this.slab;
    const reversed = builder.renderer.reversedDepthBuffer === true;
    const { depthTexture: slabDepth } = this.slab.setupRenderTarget(this.search.shadow, builder);
    const gate = SUN_GATE && standardLit(builder.material);
    return Fn(() => {
      this.setupShadowPosition(builder);
      // Built here, before any branch: three's shadow nodes read normalWorld (their normal bias), and a shared var
      // first built inside a branch below is assigned there only, so what reads it after this node (the lighting's
      // irradiance) read garbage wherever that branch was skipped. Abisko's snow, which reads the normal first in its
      // lighting, went black wherever the finest near map was in force (r5: 0 to 3 levels against 14 to 38).
      normalWorld.toVar('shadowNormalWorld');
      // (r9-auperf) the whole search and filter only where the sun can reach the fragment at all (SUN_GATE); without
      // the gate the variable is made where it was before (its place in the shader is kept as it was)
      let litVar: Tsl = gate ? float(1).toVar('sunShadow') : null;
      if (gate && !HOIST_OFF) {
        hoisted.set(builder.material, {
          dpx: dFdx(shadowPositionWorld as never).toVar('sunDpx'),
          dpy: dFdy(shadowPositionWorld as never).toVar('sunDpy'),
          dnx: dFdx(normalWorld).toVar('sunDnx'),
          dny: dFdy(normalWorld).toVar('sunDny'),
        });
      }
      const body = (): void => {
        // The blocker search, in the slab's map (it holds every caster big enough to cast a soft edge; what it is too
        // coarse to hold casts a sharp one, which is right): a 4 x 4 block of its depths round the receiver, a texel
        // apart, read without filtering. What lies nearer the light than the receiver's own plane allows is a blocker;
        // the penumbra is the sun's width times the mean distance from the receiver to them, along the light.
        // (lab: ?shadowsearch=off skips it, the fixed edge everywhere: for measuring what it costs, not a look)
        const search = (): void => {
          const sc = lightShadowMatrix(this.light as never).mul(vec4(shadowPositionWorld as never, 1)).xyz;
          const size = vec2(1, 1).div(this.search.texel);
          const at = vec2(sc.x, sc.y.oneMinus()).mul(size).sub(0.5);
          const base = at.floor();
          const sum = float(0).toVar('blockerSum');
          const count = float(0).toVar('blockerCount');
          // depth units: reversed depth stores the nearer surface as the larger value
          const sign = reversed ? 1 : -1;
          const slack = this.search.steepest.mul(2.5);
          if (SHADOW_LOOPS) {
            // the same 16 reads in the same order (rows y = -1 to 2, each x = -1 to 2), as a loop (loopedFilter)
            type F = Tsl;
            const baseV: Tsl = base.toVar('blockerBase');
            const last: Tsl = size.sub(1).toVar('blockerLast');
            const zc: Tsl = sc.z.toVar('blockerZ');
            const slackV: Tsl = slack.toVar('blockerSlack');
            LoopNamed({ start: -1, end: 3, type: 'int', condition: '<', name: 'by' }, ({ by }: { by: F }) => {
              LoopNamed({ start: -1, end: 3, type: 'int', condition: '<', name: 'bx' }, ({ bx }: { bx: F }) => {
                const p = baseV.add(vec2(float(bx), float(by))).clamp(vec2(0, 0), last);
                const read = textureLoad(slabDepth as never, ivec2(p) as never);
                // as below: this read and the filter's comparisons share one binding (the sampler's kind)
                (read as unknown as { _samplerComparison: boolean })._samplerComparison = true;
                const d = read as F;
                const ahead = d.sub(zc).mul(sign);
                const hit = ahead.greaterThan(slackV);
                sum.addAssign(hit.select(ahead, float(0)));
                count.addAssign(hit.select(float(1), float(0)));
              });
            });
          } else for (const y of [-1, 0, 1, 2]) {
            for (const x of [-1, 0, 1, 2]) {
              const p = base.add(vec2(x, y)).clamp(vec2(0, 0), size.sub(1));
              const read = textureLoad(slabDepth as never, ivec2(p) as never);
              // this read and the filter's comparisons share one binding, and three takes the sampler's kind from
              // whichever node it met first: say this one compares too, or the sampler comes out plain
              (read as unknown as { _samplerComparison: boolean })._samplerComparison = true;
              const d = read as unknown as ReturnType<typeof float>;
              const ahead = d.sub(sc.z).mul(sign);
              const hit = ahead.greaterThan(slack);
              sum.addAssign(hit.select(ahead, float(0)));
              count.addAssign(hit.select(float(1), float(0)));
            }
          }
          const between = sum.div(count.max(1)).mul(this.search.range);
          penumbra.assign(between.mul(SUN_WIDTH).min(2));
        };
        if (SEARCH_OFF) penumbra.assign(float(0));
        else search();
        // each near map counts inside its box, and hands the edge to the next coarser map where the penumbra is wider
        // than its taps can spread (HANDOVER, in its texels)
        // ... but only where that coarser map's stair (about a third of its texel, along the edge) stays under a device
        // pixel or so: close to the ground a near map keeps the edge, as wide as its taps can spread it
        const hd = hoisted.get(builder.material);
        const pixel = hd ? hd.dpx.length().max(hd.dpy.length()) : dFdx(shadowPositionWorld as never).length().max(dFdy(shadowPositionWorld as never).length());
        const share = this.near.map((n, i) => {
          const uv = lightShadowMatrix(n.light).mul(vec4(shadowPositionWorld as never, 1)).xy;
          const edge = min(min(uv.x, uv.y), min(uv.x.oneMinus(), uv.y.oneMinus()));
          const wide = smoothstep(HANDOVER[0], HANDOVER[1], penumbra.div(n.texelM));
          // ... but only where that coarser map's stair (about a quarter of its texel, along the edge, whatever the
          // edge's width: r4-E3c measured 2.2 px RMS on the slab map's 0.6 m edge at 60 m) stays under a pixel or so
          const coarseOk = smoothstep(2, 3, n.nextTexelM.div(pixel.max(1e-6))).oneMinus();
          const fits = wide.mul(coarseOk).oneMinus();
          return smoothstep(0, NEAR_FADE, edge).mul(n.on).mul(fits).toVar(`nearShare${i}`);
        });
        if (!litVar) litVar = float(1).toVar('sunShadow');
        const lit: Tsl = litVar;
        const from = (i: number): void => {
          if (i === this.near.length) {
            lit.assign(this.slab as never);
            return;
          }
          If(share[i].lessThan(1), () => from(i + 1));
          If(share[i].greaterThan(0), () => {
            lit.assign(mix(lit, this.near[i].node as never, share[i]));
          });
        };
        from(0);
        // the movers' own map (Movers), inside its box: the darker of the two
        if (ownYes) {
          const own = this.own;
          const uv = lightShadowMatrix(own.light).mul(vec4(shadowPositionWorld as never, 1)).xy;
          const edge = min(min(uv.x, uv.y), min(uv.x.oneMinus(), uv.y.oneMinus()));
          If(edge.greaterThan(0).and(own.on.greaterThan(0)), () => {
            lit.assign(min(lit, own.node as never));
          });
        }
      };
      // the same quantity the lighting takes (PhysicalLightingModel.direct: normalView . lightTargetDirection, clamped):
      // where it is not above zero the sun adds nothing whatever its shadow, so the shadow is left at 1 there
      if (gate) If(normalView.dot(lightTargetDirection(this.light as never)).greaterThan(0), body);
      else body();
      return (received ? received(litVar) : litVar) as never;
    })();
  }

  dispose(): void {
    this.slab.dispose();
    for (const n of this.near) n.node.dispose();
    this.own.node.dispose();
    super.dispose();
  }
}

export function makeLight(
  box: LightBox,
  o: { sunColor: ColorRepresentation; sunIntensity: number; sky: ColorRepresentation; ground: ColorRepresentation; fill: number; environment?: SkySpec | null; near?: boolean },
): IslandLight {
  // The sky is filtered into the environment's mips here, with a generator of the island's own, and both are
  // freed with the island: left to three (scene.environment = the drawn map) every mount would leave a
  // generator, its seven plane geometries and a render target behind.
  let skyMap: DataTexture | null = null;
  let filtered: RenderTarget | null = null;
  let generator: PMREMGenerator | null = null;
  const freeSky = (): void => {
    filtered?.dispose();
    generator?.dispose();
    skyMap?.dispose();
    filtered = null;
    generator = null;
    skyMap = null;
  };
  const sun = new DirectionalLight(new Color(o.sunColor), o.sunIntensity);
  sun.name = 'island sun';
  sun.castShadow = true;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  sun.shadow.bias = 0;
  // the shadow layer: casters the camera never draws (the slab's shadow body)
  sun.shadow.camera.layers.enable(SHADOW_LAYER);

  const texel = uniform(new Vector2(1 / 4096, 1 / 4096));
  /** The most a tap's depth may be moved per texel of offset (depth units): a receiver tilted 76 degrees from the light. */
  const steepest = uniform(0);
  /** The slab map's texel and depth range, metres (the blocker search and the sun-sized edge). */
  const slabTexelM = uniform(1);
  const slabRange = uniform(1);

  // ---- the near maps (the head of this file): lights that are never in the scene hold their cameras and matrices
  const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
  const nearWanted = query?.get('near') !== 'off' && o.near !== false;
  /** Whether the filters spread by the sun's size: the blocker search runs only with the near maps (set as the shaders are built). */
  let soft = false;
  const softLive = (): boolean => soft && query?.get('pcss') !== 'off';
  (sun.shadow as unknown as { filterNode: unknown }).filterNode = nearWanted ? softFilter(texel, steepest, slabTexelM, softLive) : softFilter(texel, steepest);
  /** Whether the shaders read them (set when the first lit material is built; WebGL2 and a 16-texture adapter do not). */
  let nearUsable = true;
  /** Lab: ?near=every draws them on every frame (the cost of a camera that never stops). */
  const nearEvery = query?.get('near') === 'every';
  /** One near map: its light, its uniforms, and the box it was last drawn for (its own light axes about the slab's centre, metres). */
  const cascades = NEAR_REACH.map((_, i) => {
    const holder = new DirectionalLight();
    holder.name = `island sun (near map ${i})`;
    holder.castShadow = true;
    const sh = holder.shadow;
    sh.autoUpdate = false;
    sh.needsUpdate = false;
    sh.bias = 0;
    sh.normalBias = 0;
    sh.camera.layers.enable(SHADOW_LAYER);
    sh.mapSize.set(NEAR_SIZE, NEAR_SIZE);
    const texelU = uniform(new Vector2(1 / NEAR_SIZE, 1 / NEAR_SIZE));
    const steepU = uniform(0);
    const texelMU = uniform(1);
    (sh as unknown as { filterNode: unknown }).filterNode = softFilter(texelU, steepU, texelMU, softLive);
    return {
      light: holder,
      shadow: sh,
      texel: texelU,
      steepest: steepU,
      texelM: texelMU,
      nextTexelM: uniform(1),
      /** How much it counts (0 to 1): it eases out as its texel nears three quarters of the slab's (NEAR_ON). */
      on: uniform(0),
      dir: new Vector3(),
      turn: 0,
      /** Its layer has never been drawn: the first draw of each layer comes out empty, so it is drawn on the next
       *  frame too (r4-E3d: Australia, the first box at 60 m showed no shadow; a box placed later, anywhere on the
       *  slab, matched ?near=every to the pixel on its first draw). Why the first is empty is not known. */
      fresh: true,
      again: false,
      state: { valid: false, level: 0, side: 0, l: 0, r: 0, b: 0, t: 0, on: 0, draws: 0 },
    };
  });
  const movers = new Movers();
  // the movers' own map (Movers): a light of its own pointing as the sun does, its box placed round them (placeOwn)
  const ownLight = new DirectionalLight();
  ownLight.name = 'island sun (the moving casters\' map)';
  ownLight.castShadow = true;
  const ownShadow = ownLight.shadow;
  ownShadow.autoUpdate = false;
  ownShadow.needsUpdate = false;
  ownShadow.bias = 0;
  ownShadow.normalBias = 0;
  // The shadow layer, as the sun's and the near maps' cameras have it. three draws a shadow camera that has only layer 0
  // with the frame camera's layers instead (ShadowNode.updateShadow), and the frame's first draw that uses the sun need
  // not be the eye's: on Australia it is likely the half water's camera, on HALF_LAYER alone, so the walkers (layer 0)
  // were left out of their own map and cast nothing (australia-polish, November 6; seen: the deck's walkers shadowless,
  // and with the layer their shadows on the boards; Abisko's team as it was, measured). Lab: ?ownlayer=old, as before.
  if (!OWN_OLD) ownShadow.camera.layers.enable(SHADOW_LAYER);
  ownShadow.mapSize.set(MOVERS_SIZE, MOVERS_SIZE);
  const ownTexelM = uniform(1);
  const ownSteepest = uniform(0);
  (ownShadow as unknown as { filterNode: unknown }).filterNode = softFilter(uniform(new Vector2(1 / MOVERS_SIZE, 1 / MOVERS_SIZE)), ownSteepest, ownTexelM, softLive);
  const ownOn = uniform(0);
  let ownUsable = false;
  if (nearWanted) {
    // one layer more than the near maps: the movers' own (Movers)
    const array = new NearArray(NEAR_SIZE, cascades.length + 1);
    (sun.shadow as unknown as { shadowNode: unknown }).shadowNode = new NearOrSlabShadow(
      sun,
      new SlabShadowNode(sun, sun.shadow, movers),
      cascades.map((c, i) => ({ light: c.light, node: new LayerShadowNode(c.light, c.shadow, array, i, movers), on: c.on, texelM: c.texelM, nextTexelM: c.nextTexelM })),
      { shadow: sun.shadow, texel, texelM: slabTexelM, range: slabRange, steepest },
      (yes) => {
        nearUsable = yes;
        soft = yes;
      },
      { light: ownLight, node: new LayerShadowNode(ownLight, ownShadow, array, cascades.length, movers, true), on: ownOn },
      (yes) => {
        ownUsable = yes;
      },
    );
  }
  if (nearWanted && query?.get('near') === 'log') {
    (window as unknown as { __nearShadow?: unknown }).__nearShadow = cascades.map((c) => c.state);
  }

  const fill = new HemisphereLight(new Color(o.sky), new Color(o.ground), o.fill);
  fill.name = 'island fill';

  const direction = new Vector3(0, 1, 0);
  const placed = new Vector3();
  let placedSize = 0;
  /** THE SLAB'S RESIZES: how many times the slab map has changed size (SlabShadowNode) */
  let slabResizes = 0;
  const x = new Vector3();
  const y = new Vector3();
  const up = new Vector3(0, 1, 0);
  const c = new Vector3();

  /** Radians the light may turn before the map is drawn again: half a texel of shift (an eighth of the penumbra) for a caster as tall
   *  as the whole box (set at each fit). An island whose clock moves its sun a little every frame (High places)
   *  had the 4096 map drawn on every frame; now it is drawn when the shadows have moved by half a texel. */
  let turnLimit = 0;
  // the slab map's frame, which the near map shares: the box's centre, the light's distance, the depth range
  let centreY = 0;
  let lightReach = 0;
  let camNear = 0;
  let camFar = 1;
  let slabTexel = 1;
  const fitSlab = (mapSize: number): boolean => {
    if (placedSize === mapSize && placed.distanceTo(direction) <= turnLimit) return false;
    placed.copy(direction);
    placedSize = mapSize;
    const cy = (box.y0 + box.y1) / 2;
    const radius = Math.hypot(box.hw, box.hd, (box.y1 - box.y0) / 2);
    const reach = radius * 3;
    sun.target.position.set(0, cy, 0);
    sun.position.set(0, cy, 0).addScaledVector(direction, reach);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
    // the map's own axes, as Matrix4.lookAt builds them for the shadow camera
    x.crossVectors(up, direction);
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
    x.normalize();
    y.crossVectors(direction, x);
    let l = Infinity;
    let r = -Infinity;
    let b = Infinity;
    let t = -Infinity;
    for (let k = 0; k < 8; k++) {
      c.set(k & 1 ? box.hw : -box.hw, (k & 2 ? box.y1 : box.y0) - cy, k & 4 ? box.hd : -box.hd);
      const px = c.dot(x);
      const py = c.dot(y);
      l = Math.min(l, px);
      r = Math.max(r, px);
      b = Math.min(b, py);
      t = Math.max(t, py);
    }
    // a texel and a half of margin, so the filter never reads past the map's edge
    const mx = ((r - l) / mapSize) * 1.5;
    const my = ((t - b) / mapSize) * 1.5;
    const cam = sun.shadow.camera;
    cam.left = l - mx;
    cam.right = r + mx;
    cam.bottom = b - my;
    cam.top = t + my;
    // casters may stand above the highest ground (trees, a dome): the near plane starts well above the box
    cam.near = reach - radius * 2;
    cam.far = reach + radius * 1.05;
    cam.updateProjectionMatrix();
    centreY = cy;
    lightReach = reach;
    camNear = cam.near;
    camFar = cam.far;
    // (THE SLAB'S RESIZES, below: each change of size counted in the map's height, a fraction three never draws with)
    if (Math.round(sun.shadow.mapSize.x) !== mapSize && sun.shadow.mapSize.x > 0 && !SLAB_GEN_OFF) slabResizes++;
    sun.shadow.mapSize.set(mapSize, mapSize + slabResizes / 4096);
    texel.value.set(1 / mapSize, 1 / mapSize);
    // Back faces are what the map holds, so lit faces have no caster near them and need no lift. A receiver
    // that touches the back face shadowing it (the foot of a cliff) is pushed a texel deeper so the join is
    // shadow, not a row of lit texels. (Tried from 0.3 to 3 texels: a few dozen pixels change in a frame.)
    const metresPerTexel = Math.max(r - l, t - b) / mapSize;
    slabTexel = metresPerTexel;
    turnLimit = Math.max(1e-6, (0.5 * metresPerTexel) / Math.max(1, box.y1 - box.y0));
    const range = cam.far - cam.near;
    sun.shadow.normalBias = 0;
    sun.shadow.bias = metresPerTexel / range;
    steepest.value = (metresPerTexel * 4) / range;
    slabTexelM.value = metresPerTexel;
    slabRange.value = range;
    // the matrix the receivers read, now (three also sets it when it draws the map; whichever comes first in a frame)
    sun.shadow.updateMatrices(sun);
    sun.shadow.needsUpdate = true;
    return true;
  };

  // ---- placing the near maps
  const ax = new Vector3();
  const ay = new Vector3();
  const eye = new Vector3();
  const pt = new Vector3();
  const hits = new Float64Array(NEAR_RAYS.length);
  const rays = NEAR_RAYS.map(() => new Vector3());
  const nearMin = NEAR_SIZE * NEAR_TEXEL_MIN;
  type Cascade = (typeof cascades)[number];
  const stepOut = (c: Cascade): void => {
    c.state.valid = false;
    c.state.on = 0;
    c.on.value = 0;
  };
  /** The distance along the ray from o to the first ground under it, or Infinity if none within tMax. */
  const groundHit = (heightAt: (x: number, z: number) => number, o: Vector3, d: Vector3, tMax: number): number => {
    const above = (t: number): number => {
      const x = Math.min(box.hw, Math.max(-box.hw, o.x + d.x * t));
      const z = Math.min(box.hd, Math.max(-box.hd, o.z + d.z * t));
      return o.y + d.y * t - heightAt(x, z);
    };
    if (above(0) <= 0) return 0;
    let t0 = 0;
    for (let i = 1; i <= 40; i++) {
      const t1 = tMax * (i / 40) ** 2;
      if (above(t1) <= 0) {
        let a = t0;
        let b = t1;
        for (let k = 0; k < 10; k++) {
          const m = (a + b) / 2;
          if (above(m) > 0) a = m;
          else b = m;
        }
        return b;
      }
      t0 = t1;
    }
    return Infinity;
  };
  /** Fit one near map to the rays cut at `reach` (metres along each), and draw it again if what it must hold has left it. */
  const placeOne = (c: Cascade, heightAt: (x: number, z: number) => number, reach: number, lift: number, size: number): void => {
    const st = c.state;
    // the light's axes: the map's own while the light has not turned by half its texel, else the light's now
    const turned = !st.valid || c.dir.distanceTo(direction) > c.turn;
    const d = turned ? direction : c.dir;
    ax.crossVectors(up, d);
    if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0);
    ax.normalize();
    ay.crossVectors(d, ax);
    let l = Infinity;
    let r = -Infinity;
    let b = Infinity;
    let t = -Infinity;
    for (let i = 0; i < NEAR_RAYS.length; i++) {
      pt.copy(eye).addScaledVector(rays[i], Math.min(hits[i], reach));
      pt.x = Math.min(box.hw, Math.max(-box.hw, pt.x));
      pt.z = Math.min(box.hd, Math.max(-box.hd, pt.z));
      pt.y = heightAt(pt.x, pt.z) - centreY;
      for (let k = 0; k < 2; k++) {
        const px = pt.dot(ax);
        const py = pt.dot(ay);
        l = Math.min(l, px);
        r = Math.max(r, px);
        b = Math.min(b, py);
        t = Math.max(t, py);
        pt.y += lift;
      }
    }
    const need = Math.max(nearMin, NEAR_PAD * Math.max(r - l, t - b));
    // it counts fully while its texel is under half the slab's, and not at all from three quarters (NEAR_ON)
    const on = Math.min(1, Math.max(0, (NEAR_ON[1] - need / size / slabTexel) / (NEAR_ON[1] - NEAR_ON[0])));
    if (on === 0) return stepOut(c);
    st.on = on;
    c.on.value = on;
    const level = Math.max(0, Math.ceil(2 * Math.log2(need / nearMin) - 1e-9));
    const band = NEAR_FADE * st.side;
    const keep =
      !turned &&
      level <= st.level &&
      level > st.level - 2 &&
      l >= st.l + band &&
      r <= st.r - band &&
      b >= st.b + band &&
      t <= st.t - band;
    if (keep) {
      if (nearEvery) c.shadow.needsUpdate = true;
      return;
    }
    // a new box: its side a step of the ladder, its corner on the texel grid of that step
    const side = nearMin * Math.pow(2, level / 2);
    const tx = side / size;
    st.level = level;
    st.side = side;
    st.l = Math.floor(((l + r) / 2 - side / 2) / tx) * tx;
    st.b = Math.floor(((b + t) / 2 - side / 2) / tx) * tx;
    st.r = st.l + side;
    st.t = st.b + side;
    st.valid = true;
    st.draws++;
    c.dir.copy(d);
    c.turn = Math.max(1e-6, (0.5 * tx) / Math.max(1, box.y1 - box.y0));
    c.light.target.position.set(0, centreY, 0);
    c.light.position.set(0, centreY, 0).addScaledVector(c.dir, lightReach);
    c.light.target.updateMatrixWorld();
    c.light.updateMatrixWorld();
    const cam = c.shadow.camera;
    cam.left = st.l;
    cam.right = st.r;
    cam.bottom = st.b;
    cam.top = st.t;
    cam.near = camNear;
    cam.far = camFar;
    cam.updateProjectionMatrix();
    c.shadow.mapSize.set(size, size);
    c.texel.value.set(1 / size, 1 / size);
    c.texelM.value = tx;
    const range = camFar - camNear;
    c.shadow.bias = tx / range;
    c.steepest.value = (tx * 4) / range;
    // the matrix the receivers read, now: the map is drawn later in this frame, in the scene's pass
    c.shadow.updateMatrices(c.light);
    c.shadow.needsUpdate = true;
    if (c.fresh) c.again = true;
    c.fresh = false;
  };
  const placeNear = (camera: Camera, heightAt: (x: number, z: number) => number, size: number): void => {
    if (!nearWanted || !nearUsable || size === 0) return cascades.forEach(stepOut);
    for (const c of cascades) {
      if (c.again && c.state.valid) c.shadow.needsUpdate = true;
      c.again = false;
    }
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    // the view's rays to the ground: the nearest hit sets how far each map reaches
    const far = eye.distanceTo(pt.set(0, centreY, 0)) + Math.hypot(box.hw, box.hd, box.y1 - box.y0);
    let nearest = Infinity;
    let farthest = 0;
    for (let i = 0; i < NEAR_RAYS.length; i++) {
      const d = rays[i].set(NEAR_RAYS[i][0], NEAR_RAYS[i][1], 0.5).unproject(camera).sub(eye).normalize();
      hits[i] = groundHit(heightAt, eye, d, far);
      nearest = Math.min(nearest, hits[i]);
      farthest = Math.max(farthest, hits[i]);
    }
    if (!Number.isFinite(nearest)) return cascades.forEach(stepOut);
    const lift = Math.min(10, Math.max(0.5, 0.5 * nearest));
    for (let i = 0; i < cascades.length; i++) {
      // a map is wanted only where the one before it stops short of the ground the view reaches
      if ((i > 0 && farthest <= NEAR_REACH[i - 1] * Math.max(1, nearest)) || query?.get('nearoff') === String(i)) stepOut(cascades[i]);
      else placeOne(cascades[i], heightAt, NEAR_REACH[i] * Math.max(1, nearest), lift, size);
    }
    // each map's next coarser one in force, for the handover of wide edges
    for (let i = 0; i < cascades.length; i++) {
      const next = cascades.slice(i + 1).find((c) => c.state.valid && c.on.value > 0);
      cascades[i].nextTexelM.value = next ? next.texelM.value : slabTexel;
    }
    const dbg = query?.get('nearonly');
    if (dbg !== null && dbg !== undefined) cascades.forEach((c, i) => { if (String(i) !== dbg) { c.on.value = 0; } });
  };

  const update = (mapSize: number, camera?: Camera, heightAt?: (x: number, z: number) => number): boolean => {
    if (direction.lengthSq() < 1e-12) direction.set(0, 1, 0);
    direction.normalize();
    const refit = fitSlab(mapSize);
    // the near map at the full tiers only (a 4096 slab map); the slab's map alone at 1024
    if (camera && heightAt) placeNear(camera, heightAt, mapSize >= 4096 ? NEAR_SIZE : 0);
    return refit;
  };

  // ---- the moving casters (Movers)
  /** Lab: ?moving=off redraws every map whole on a frame they moved, as `ctx.shadows.dynamic` does; ?moving=freeze never
   *  redraws a map for them (their shadow stays where it was drawn: the shadows' cost alone, against the two). */
  const movingMode = query?.get('moving') ?? '';
  if (typeof window !== 'undefined') (window as unknown as { __shadowMovers?: unknown }).__shadowMovers = movers.count;
  let roots: Object3D[] = [];
  let seen = new Float32Array(256);
  let seenLength = -1;
  let now = new Float32Array(256);
  /** each moving geometry's position version at its last bounding sphere (a rope rewritten each frame: its sphere is
   *  found again when its points change) */
  const sphereAt = new WeakMap<BufferGeometry, number>();
  const reach = new Box3();
  const lastReach = new Box3();
  const both = new Box3();
  const at = new Vector3();
  const corner = new Vector3();
  const span = { x0: 0, x1: 0, y0: 0, y1: 0 };
  /** box b seen down near map c's light, in its camera's units (span) */
  /** box b seen down a light from camera cam, in its units (span) */
  const seenBy = (cam: Camera, b: Box3): void => {
    const inv = cam.matrixWorldInverse;
    span.x0 = span.y0 = Infinity;
    span.x1 = span.y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(inv);
      span.x0 = Math.min(span.x0, corner.x);
      span.x1 = Math.max(span.x1, corner.x);
      span.y0 = Math.min(span.y0, corner.y);
      span.y1 = Math.max(span.y1, corner.y);
    }
  };
  /** Their own map's box round box b, down the light as it now points, its side a step of a square root of two (so it
   *  keeps its size as they turn), its corner on its texel grid; drawn this frame. */
  /** its layer never drawn yet: the first draw of a layer comes out empty (fresh, above), so drawn again next frame */
  let ownFresh = true;
  let ownAgain = false;
  /** the movers' own map's least depth bias and normal bias, metres: the island's (moving's second argument) */
  let ownBias: MovingBias = NO_BIAS;
  const placeOwn = (b: Box3): void => {
    ownLight.target.position.set(0, centreY, 0);
    ownLight.position.set(0, centreY, 0).addScaledVector(direction, lightReach);
    ownLight.target.updateMatrixWorld();
    ownLight.updateMatrixWorld();
    const cam = ownShadow.camera;
    ownShadow.updateMatrices(ownLight);
    seenBy(cam, b);
    const need = Math.max(4, 1.15 * Math.max(span.x1 - span.x0, span.y1 - span.y0));
    const side = Math.pow(2, Math.ceil(2 * Math.log2(need) - 1e-9) / 2);
    const tx = side / MOVERS_SIZE;
    cam.left = Math.floor(((span.x0 + span.x1) / 2 - side / 2) / tx) * tx;
    cam.right = cam.left + side;
    cam.bottom = Math.floor(((span.y0 + span.y1) / 2 - side / 2) / tx) * tx;
    cam.top = cam.bottom + side;
    cam.near = camNear;
    cam.far = camFar;
    cam.updateProjectionMatrix();
    const range = camFar - camNear;
    // a texel's depth bias, or the island's floor if more, and its normal bias (ctx.shadows.movingBias, types.ts)
    ownShadow.bias = Math.max(tx, ownBias.depth) / range;
    ownShadow.normalBias = ownBias.normal;
    ownSteepest.value = (tx * 4) / range;
    ownTexelM.value = tx;
    ownShadow.updateMatrices(ownLight);
    ownShadow.needsUpdate = true;
    if (ownFresh) ownAgain = true;
    ownFresh = false;
    movers.count.side = side;
  };
  const invalidate = (): void => {
    sun.shadow.needsUpdate = true;
    for (const c of cascades) if (c.state.valid) c.shadow.needsUpdate = true;
  };
  const moving = (list: readonly Object3D[], bias?: MovingBias): void => {
    ownBias = bias ?? NO_BIAS;
    if (list.length !== roots.length || list.some((o, i) => o !== roots[i])) {
      // a caster joined them or left: the slab's map is drawn whole, with or without them as below
      roots = list.slice();
      seenLength = -1;
      sun.shadow.needsUpdate = true;
    }
    if (ownAgain) ownShadow.needsUpdate = true;
    ownAgain = false;
    movers.set.clear();
    if (roots.length === 0) {
      if (movers.exclude) invalidate();
      movers.exclude = false;
      ownOn.value = 0;
      return;
    }
    // what they are this frame (every matrix under them, bones included; shown or not), and where their casting reaches
    let n = 0;
    reach.makeEmpty();
    for (const root of roots) {
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        movers.set.add(o);
        if (n + 18 > now.length) {
          const more = new Float32Array(now.length * 2);
          more.set(now.subarray(0, n));
          now = more;
        }
        now.set(o.matrixWorld.elements, n);
        n += 16;
        now[n++] = o.visible ? 1 : 0;
        // points rewritten on the CPU (a rope between bodies) move it as a matrix does
        const pos = (o as Mesh).isMesh ? ((o as Mesh).geometry.getAttribute('position') as unknown as { version?: number; data?: { version: number } } | undefined) : undefined;
        const version = pos ? (pos.version ?? pos.data?.version ?? 0) : 0;
        now[n++] = version;
        if ((o as Bone).isBone) reach.expandByPoint(at.setFromMatrixPosition(o.matrixWorld));
        else if ((o as Mesh).isMesh && o.castShadow && !(o as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) {
          // (a skinned body is reached by its bones; its geometry's sphere is its rest pose's)
          const g = (o as Mesh).geometry;
          if (!g.boundingSphere || sphereAt.get(g) !== version) {
            g.computeBoundingSphere();
            sphereAt.set(g, version);
          }
          const s = g.boundingSphere;
          if (s && s.radius > 0) {
            at.copy(s.center).applyMatrix4(o.matrixWorld);
            const r = s.radius * o.matrixWorld.getMaxScaleOnAxis();
            reach.expandByPoint(corner.copy(at).addScalar(r)).expandByPoint(corner.copy(at).addScalar(-r));
          }
        }
      });
    }
    let moved = n !== seenLength;
    for (let i = 0; !moved && i < n; i++) if (now[i] !== seen[i]) moved = true;
    [seen, now] = [now, seen];
    seenLength = n;
    // a metre round them: a skinned body reaches past its bones
    if (!reach.isEmpty()) reach.expandByScalar(1);
    both.copy(reach).union(lastReach);
    lastReach.copy(reach);
    const rc = movers.count.reach;
    if (!reach.isEmpty()) [rc[0], rc[1], rc[2], rc[3], rc[4], rc[5]] = [reach.min.x, reach.min.y, reach.min.z, reach.max.x, reach.max.y, reach.max.z];
    if (movingMode === 'freeze') {
      movers.exclude = false;
      return;
    }
    if (moved) movers.count.moved++;
    // their own map, where the shaders take it (else, and with ?moving=off, every map whole on a frame they moved)
    const own = movingMode !== 'off' && nearUsable && ownUsable && !reach.isEmpty();
    if (own !== movers.exclude) {
      // the slab's and near maps take them in or leave them out: drawn whole once
      movers.exclude = own;
      ownOn.value = own ? 1 : 0;
      invalidate();
      if (own) return placeOwn(both);
    }
    if (!own) {
      if (moved) invalidate();
      return;
    }
    // moved, or the light refitted (the slab's map is drawn this frame): their box again, drawn
    if (moved || sun.shadow.needsUpdate) placeOwn(both);
  };

  return {
    sun,
    fill,
    direction,
    environment: (scene, renderer) => {
      if (!o.environment) return;
      freeSky();
      skyMap = skyTexture(o.environment, direction);
      generator = new PMREMGenerator(renderer);
      filtered = generator.fromEquirectangular(skyMap) as unknown as RenderTarget;
      scene.environment = filtered.texture;
    },
    update,
    invalidate,
    moving,
    forCompile: () => {
      if (!nearWanted) return;
      for (const c of cascades) c.shadow.needsUpdate = true;
      ownShadow.needsUpdate = true;
    },
    slabOnly: (fn) => {
      if (sun.shadow.needsUpdate) return false;
      const was = cascades.map((c) => [c.on.value, c.shadow.needsUpdate] as const);
      for (const c of cascades) {
        c.on.value = 0;
        c.shadow.needsUpdate = false;
      }
      try {
        fn();
      } finally {
        cascades.forEach((c, i) => {
          c.on.value = was[i][0];
          c.shadow.needsUpdate = was[i][1];
        });
      }
      return true;
    },
    dispose: () => {
      sun.dispose();
      for (const c of cascades) c.light.dispose();
      ownLight.dispose();
      fill.dispose();
      freeSky();
    },
  };
}
