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
import { Color, DirectionalLight, HemisphereLight, Vector2, Vector3, type ColorRepresentation } from 'three/webgpu';
import { SHADOW_LAYER } from './slab';
import { Fn, dFdx, dFdy, float, texture, uniform, vec2, type vec3 } from 'three/tsl';

export interface LightBox {
  hw: number;
  hd: number;
  y0: number;
  y1: number;
}

export interface IslandLight {
  sun: DirectionalLight;
  fill: HemisphereLight;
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
  o: { sunColor: ColorRepresentation; sunIntensity: number; sky: ColorRepresentation; ground: ColorRepresentation; fill: number },
): IslandLight {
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

  const update = (mapSize: number): boolean => {
    if (direction.lengthSq() < 1e-12) direction.set(0, 1, 0);
    direction.normalize();
    if (placed.distanceToSquared(direction) < 1e-12 && placedSize === mapSize) return false;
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
    update,
    invalidate: () => {
      sun.shadow.needsUpdate = true;
    },
    dispose: () => {
      sun.dispose();
      fill.dispose();
    },
  };
}
