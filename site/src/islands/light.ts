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
  PMREMGenerator,
  RGBAFormat,
  Vector2,
  Vector3,
  type ColorRepresentation,
  type RenderTarget,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { SHADOW_LAYER } from './slab';
import { Fn, dFdx, dFdy, float, texture, uniform, vec2, type vec3 } from 'three/tsl';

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
  /** Place the light and refit the shadow if the direction or the map's size changed. True when it did. */
  update: (mapSize: number) => boolean;
  /** Draw the shadow map again on the next frame. */
  invalidate: () => void;
  dispose: () => void;
}

export function makeLight(
  box: LightBox,
  o: { sunColor: ColorRepresentation; sunIntensity: number; sky: ColorRepresentation; ground: ColorRepresentation; fill: number; environment?: SkySpec | null },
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
  const soft = Fn(({ depthTexture, shadowCoord }: { depthTexture: never; shadowCoord: ReturnType<typeof vec3> }) => {
    // The receiver's own plane in the map (receiver-plane depth bias): each tap is compared with the depth the
    // receiver's surface would have there, not with the centre's. Without it the taps that fall beyond a
    // caster's foot read as lit, and a faint light line follows the foot of every stack inside its shadow.
    const uvx = dFdx(shadowCoord.xy);
    const uvy = dFdy(shadowCoord.xy);
    const zx = dFdx(shadowCoord.z);
    const zy = dFdy(shadowCoord.z);
    const det = uvx.x.mul(uvy.y).sub(uvx.y.mul(uvy.x));
    const safe = det.abs().greaterThan(1e-12);
    const slope = vec2(uvy.y.mul(zx).sub(uvx.y.mul(zy)), uvx.x.mul(zy).sub(uvy.x.mul(zx))).div(safe.select(det, float(1)));
    // per texel, and never more than the steepest receiver that still takes light
    const most = vec2(steepest, steepest);
    const perTexel = safe.select(slope.mul(texel), vec2(0)).clamp(most.negate(), most);
    const tap = (x: number, y: number, w: number) =>
      texture(depthTexture, shadowCoord.xy.add(vec2(x, y).mul(texel)))
        .compare(shadowCoord.z.add(perTexel.x.mul(x)).add(perTexel.y.mul(y)))
        .mul(w);
    return tap(-1, -1, 1).add(tap(0, -1, 2)).add(tap(1, -1, 1))
      .add(tap(-1, 0, 2)).add(tap(0, 0, 4)).add(tap(1, 0, 2))
      .add(tap(-1, 1, 1)).add(tap(0, 1, 2)).add(tap(1, 1, 1))
      .mul(1 / 16);
  });
  (sun.shadow as unknown as { filterNode: unknown }).filterNode = soft;

  const fill = new HemisphereLight(new Color(o.sky), new Color(o.ground), o.fill);
  fill.name = 'island fill';

  const direction = new Vector3(0, 1, 0);
  const placed = new Vector3();
  let placedSize = 0;
  const x = new Vector3();
  const y = new Vector3();
  const up = new Vector3(0, 1, 0);
  const c = new Vector3();

  /** Radians the light may turn before the map is drawn again: half a texel of shift (an eighth of the penumbra) for a caster as tall
   *  as the whole box (set at each fit). An island whose clock moves its sun a little every frame (High places)
   *  had the 4096 map drawn on every frame; now it is drawn when the shadows have moved by half a texel. */
  let turnLimit = 0;
  const update = (mapSize: number): boolean => {
    if (direction.lengthSq() < 1e-12) direction.set(0, 1, 0);
    direction.normalize();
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
    sun.shadow.mapSize.set(mapSize, mapSize);
    texel.value.set(1 / mapSize, 1 / mapSize);
    // Back faces are what the map holds, so lit faces have no caster near them and need no lift. A receiver
    // that touches the back face shadowing it (the foot of a cliff) is pushed a texel deeper so the join is
    // shadow, not a row of lit texels. (Tried from 0.3 to 3 texels: a few dozen pixels change in a frame.)
    const metresPerTexel = Math.max(r - l, t - b) / mapSize;
    turnLimit = Math.max(1e-6, (0.5 * metresPerTexel) / Math.max(1, box.y1 - box.y0));
    const range = cam.far - cam.near;
    sun.shadow.normalBias = 0;
    sun.shadow.bias = metresPerTexel / range;
    steepest.value = (metresPerTexel * 4) / range;
    sun.shadow.needsUpdate = true;
    return true;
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
    invalidate: () => {
      sun.shadow.needsUpdate = true;
    },
    dispose: () => {
      sun.dispose();
      fill.dispose();
      freeSky();
    },
  };
}
