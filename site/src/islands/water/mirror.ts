// The still water's mirror (`water.mirror`): the scene drawn again as the water gives it back, into a target the
// surface reads where it forms its reflection (surface.ts, the MIRROR line), in place of the sky where the scene
// stands and over it where the scene is partly see-through.
//
// The reflected camera. The camera's world matrix reflected in the plane y = level, with its own x turned over
// (so the reflected camera is a proper one and every triangle keeps its winding), the camera's own projection
// (any lens shift kept), and so its own depth scheme: reversed-z in float on both backends, as the scene's pass.
// A point on the plane is seen by the reflected camera where the camera sees it, mirrored left to right; so the
// reflection of what a water pixel gives back along a direction R is read where R itself projects (its vanishing
// point): for the level surface that is exactly the pixel's own place, for a tilted facet the direction it
// mirrors. Exact for far things; for near ones the shift is somewhat too large, which ripples hide.
//
// The clip. What lies under the plane (the bed, the cut walls' lower parts, foundations) must not stand between
// the reflected camera and the plane. The island's world is put under a ClippingGroup (three's WebGPU scene-graph
// clipping, a discard in each material's fragment stage, on both backends) with one plane at the level, enabled
// only while the mirror is drawn. No oblique near plane (three's Reflector's way, which draws nothing under
// reversed-z). Shadows are not clipped. The scene's own pass sees a plain group.
//
// What it costs, and when it is drawn. A second drawing of the island. It is drawn only while the camera looks
// along the water enough for Fresnel to show it: by the steepest-looking ray that still reaches the water at its
// far side (the shallowest angle down to the water in the window), all of it under `fade[0]` degrees and none
// over `fade[1]`, smoothly between (a function of the view, so it never pops). Only the rows and columns of the
// window the water's rectangle can cover are drawn (a viewport in a target the size of the drawing buffer times
// `scale`): from the tripod about half the window, from a low orbit a third. Layers in `leaveOut` are kept out
// of the reflection (the island puts a heavy object on such a layer; the engine shows that layer to the scene's
// camera and hides it from the reflected one). The water itself and its walls are never in it.
//
// Rough water. The surface hands its own slopes (the swell, the wind sea, the ripple layer) in the direction R,
// and the slopes inside a pixel as GGX's alpha squared: the reflection is read along a vertical streak as long as
// those slopes turn the mirrored ray (twice their rms), with five taps, as rough water draws a light's
// reflection out toward the eye. Still water (alpha squared at the surface's floor): a sharp mirror at the
// drawing buffer's own pixels.
import {
  ClippingGroup,
  Color,
  DataUtils,
  DepthTexture,
  FloatType,
  HalfFloatType,
  Matrix4,
  PerspectiveCamera,
  Plane,
  RenderTarget,
  Vector2,
  Vector3,
  Vector4,
  type Object3D,
} from 'three/webgpu';
import { Fn, If, abs, clamp, float, max, min, mix, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext, TslNode, WaterMirror } from '../types';

/** The defaults of `water.mirror` (the manual, WATER, the mirror). */
export const MIRROR = { scale: 1, fade: [28, 40] as [number, number], leaveOut: [] as number[], samples: 4 };
/** surface.ts POLISH: the least GGX alpha squared the surface hands over, kept for the sun's glint. */
const POLISH = 0.0009;
/** The margin kept round the water's rectangle on the screen (normalised device units), for what ripples move. */
const MARGIN = 0.06;

export interface MirrorStats {
  /** 0..1: how much of the reflection is shown this frame (0: not drawn). */
  fade: number;
  /** The shallowest angle down to the water in the window, degrees. */
  shallowest: number;
  /** Pixels drawn into the target this frame (0 when not drawn), and the target's size. */
  pixels: number;
  target: [number, number];
  /** Frames drawn since mount. */
  drawn: number;
}

export interface Mirror {
  /**
   * The surface's reflection with the mirror in it: `sky` the surface's own reflection of the sky, `dir` the
   * direction the pixel mirrors (unit, upward), `a2` GGX's alpha squared of the slopes inside the pixel. Called
   * once, while the surface's material is built, inside its fragment stage.
   */
  colour: (sky: TslNode, dir: TslNode, a2: TslNode) => TslNode;
  /** Objects never in the reflection (the water's own draws). */
  hide: (...objects: Object3D[]) => void;
  /** Draw the reflection for this frame. The engine calls it after the frame's hooks, before the scene's pass. */
  render: () => void;
  stats: () => MirrorStats;
  probe: () => Promise<unknown>;
  dispose: () => void;
}

export function optionsOf(spec: boolean | WaterMirror | undefined): Required<WaterMirror> | null {
  if (!spec) return null;
  const o = spec === true ? {} : spec;
  return { scale: o.scale ?? MIRROR.scale, fade: o.fade ?? MIRROR.fade, leaveOut: o.leaveOut ?? MIRROR.leaveOut, samples: o.samples ?? MIRROR.samples };
}

/**
 * The mirror for still water at `level` over the world rectangle `wet` (x0, z0, x1, z1: where the still water
 * lies). Puts the island's world under its clipping group at once.
 */
export function createMirror(ctx: IslandContext, level: number, wet: [number, number, number, number], opts: Required<WaterMirror>): Mirror {
  const { renderer, scene, world } = ctx;
  const camera = ctx.camera as PerspectiveCamera;

  // ---- the clip: the world under a group that clips at the plane while the mirror is drawn
  const clip = new ClippingGroup();
  clip.name = 'mirror clip';
  clip.clippingPlanes = [new Plane(new Vector3(0, 1, 0), -level)];
  clip.enabled = false;
  const parent = world.parent ?? scene;
  parent.add(clip);
  clip.add(world);

  // ---- the reflected camera and its layers
  const mirrorCam = new PerspectiveCamera();
  mirrorCam.name = 'mirror camera';
  mirrorCam.matrixAutoUpdate = false;
  mirrorCam.matrixWorldAutoUpdate = false;
  for (const k of opts.leaveOut) camera.layers.enable(k);
  const reflect = new Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * level, 0, 0, 1, 0, 0, 0, 0, 1);
  const flipX = new Matrix4().makeScale(-1, 1, 1);
  const crop = new Matrix4();

  // ---- the target: the drawing buffer's size times `scale`; each frame drawn into the part the water can cover
  const size = new Vector2();
  const target = new RenderTarget(1, 1, { type: HalfFloatType, samples: opts.samples, depthBuffer: true });
  target.texture.name = 'mirror';
  // (a float depth texture: under WebGL2 a multisampled depth buffer is resolved into it, and must match the
  // 32-bit float buffer renderer.ts makes for reversed-z)
  target.depthTexture = new DepthTexture(1, 1);
  target.depthTexture.type = FloatType;
  let tw = 0;
  let th = 0;

  // ---- what the surface reads
  const uVP = uniform(new Matrix4());
  /** (part of the target's width and height the band was drawn into; spare; spare) */
  const uBand = uniform(new Vector4(1, 1, 0, 0));
  const uFade = uniform(0);
  /** half the projection's vertical scale: target uv per radian, near the middle */
  const uFocal = uniform(1);
  const tex = texture(target.texture);

  const clearWas = new Color();
  const hidden: Object3D[] = [];
  const stats: MirrorStats = { fade: 0, shallowest: 90, pixels: 0, target: [0, 0], drawn: 0 };
  let warm = false;

  const colour = (sky: TslNode, dir: TslNode, a2: TslNode): TslNode =>
    Fn(() => {
      const out: TslNode = vec3(sky).toVar();
      If(uFade.greaterThan(0.001), () => {
        const c: TslNode = uVP.mul(vec4(dir, 0)).toVar();
        const w: TslNode = max(c.w, 1e-6);
        const band: TslNode = c.xy.div(w).mul(vec2(0.5, -0.5)).add(0.5).toVar();
        // the streak: as far as the slopes inside the pixel turn the mirrored ray (twice their rms), up and down the
        // reflection; the surface's floor for the glint (surface.ts POLISH) is not a slope the water has
        const along: TslNode = min(sqrt(max(a2.sub(POLISH), 0)).mul(2), 0.3).mul(uFocal).mul(uBand.y);
        const at = (k: number): TslNode => {
          const uv: TslNode = vec2(band.x.mul(uBand.x), band.y.mul(uBand.y).add(along.mul(k)));
          return tex.sample(clamp(uv, vec2(0, 0), vec2(uBand.x, uBand.y))).level(float(0));
        };
        const s: TslNode = at(0).mul(0.36).add(at(-0.5).add(at(0.5)).mul(0.22)).add(at(-1).add(at(1)).mul(0.1)).toVar();
        // what the mirror holds over the sky behind it (its colours are premultiplied by its coverage)
        const shown: TslNode = s.rgb.add(vec3(sky).mul(float(1).sub(s.a)));
        // nothing from outside the band or behind the reflected camera
        const inside: TslNode = smoothstep(0, 0.01, min(min(band.x, float(1).sub(band.x)), min(band.y, float(1).sub(band.y)))).mul(smoothstep(0, 0.02, c.w.div(abs(c.w).add(1e-6))));
        out.assign(mix(sky, shown, uFade.mul(inside)));
      });
      return out;
    })();

  // ---- the band of the window the water can cover, and the shallowest angle down to it
  const corner = new Vector4();
  const vp = new Matrix4();
  const ray = new Vector3();
  const eye = new Vector3();
  const band = (): { x0: number; x1: number; y0: number; y1: number; shallowest: number } | null => {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let behind = false;
    eye.setFromMatrixPosition(camera.matrixWorld);
    let shallowest = 90;
    // the rectangle's corners and its edges' middles (a long edge passing in front of the camera)
    const xs = [wet[0], (wet[0] + wet[2]) / 2, wet[2]];
    const zs = [wet[1], (wet[1] + wet[3]) / 2, wet[3]];
    for (const x of xs) {
      for (const z of zs) {
        corner.set(x, level, z, 1).applyMatrix4(vp);
        if (corner.w <= camera.near * 0.5) {
          behind = true;
          continue;
        }
        const nx = corner.x / corner.w;
        const ny = corner.y / corner.w;
        x0 = Math.min(x0, nx);
        x1 = Math.max(x1, nx);
        y0 = Math.min(y0, ny);
        y1 = Math.max(y1, ny);
        const down = (Math.atan2(eye.y - level, Math.hypot(x - eye.x, z - eye.z)) * 180) / Math.PI;
        if (Math.abs(nx) <= 1 && Math.abs(ny) <= 1) shallowest = Math.min(shallowest, down);
      }
    }
    if (behind) {
      // part of the water lies behind the camera: it reaches the bottom of the window and its sides
      y0 = -1;
      x0 = -1;
      x1 = 1;
    }
    if (!(y1 > -1 - MARGIN) || !(y0 < 1 + MARGIN) || !(x1 > -1 - MARGIN) || !(x0 < 1 + MARGIN)) return null;
    x0 = Math.max(-1, x0 - MARGIN);
    x1 = Math.min(1, x1 + MARGIN);
    y0 = Math.max(-1, y0 - MARGIN);
    y1 = Math.min(1, y1 + MARGIN);
    // the farthest water the window shows: the top of the band's ray, where the water reaches it, else its corners
    const top = Math.min(1, y1);
    for (const nx of [x0, 0, x1]) {
      corner.set(Math.max(-1, Math.min(1, nx)), top, 0.5, 1).applyMatrix4(camera.projectionMatrixInverse);
      ray.set(corner.x / corner.w, corner.y / corner.w, corner.z / corner.w).transformDirection(camera.matrixWorld);
      if (ray.y < -1e-4) {
        const t = (level - eye.y) / ray.y;
        const hx = eye.x + ray.x * t;
        const hz = eye.z + ray.z * t;
        if (hx >= wet[0] && hx <= wet[2] && hz >= wet[1] && hz <= wet[3]) shallowest = Math.min(shallowest, (Math.asin(Math.min(1, -ray.y)) * 180) / Math.PI);
      }
    }
    return { x0, x1, y0, y1, shallowest };
  };

  const render = (): void => {
    const b = band();
    const fade = b ? 1 - smooth(opts.fade[0], opts.fade[1], b.shallowest) : 0;
    stats.shallowest = b ? b.shallowest : 90;
    uFade.value = fade;
    stats.fade = fade;
    stats.pixels = 0;
    if (!b || (fade <= 0.001 && warm)) return;

    renderer.getDrawingBufferSize(size);
    const W = Math.max(1, Math.round(size.x * opts.scale));
    const H = Math.max(1, Math.round(size.y * opts.scale));
    if (W !== tw || H !== th) {
      target.setSize(W, H);
      tw = W;
      th = H;
      stats.target = [W, H];
    }
    // the reflected camera: the main one's matrix reflected in the plane, its x turned over; the same lens
    camera.updateMatrixWorld();
    mirrorCam.matrixWorld.multiplyMatrices(reflect, camera.matrixWorld).multiply(flipX);
    mirrorCam.matrixWorldInverse.copy(mirrorCam.matrixWorld).invert();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirrorCam.near = camera.near;
    mirrorCam.far = camera.far;
    (mirrorCam as unknown as { _reversedDepth: boolean })._reversedDepth = (camera as unknown as { _reversedDepth: boolean })._reversedDepth;
    mirrorCam.coordinateSystem = camera.coordinateSystem;
    mirrorCam.layers.mask = camera.layers.mask;
    for (const k of opts.leaveOut) mirrorCam.layers.disable(k);
    // the band in the reflected camera's window (mirrored left to right), stretched over the part of the target
    // drawn: x' = sx (x - cx w), y' = sy (y - cy w)
    const mx0 = -b.x1;
    const mx1 = -b.x0;
    const sx = 2 / (mx1 - mx0);
    const sy = 2 / (b.y1 - b.y0);
    const cx = (mx0 + mx1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    crop.set(sx, 0, 0, -cx * sx, 0, sy, 0, -cy * sy, 0, 0, 1, 0, 0, 0, 0, 1);
    mirrorCam.projectionMatrix.premultiply(crop);
    mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
    const vw = Math.max(1, Math.min(W, Math.ceil((W * (mx1 - mx0)) / 2)));
    const vh = Math.max(1, Math.min(H, Math.ceil((H * (b.y1 - b.y0)) / 2)));
    target.viewport.set(0, 0, vw, vh);
    target.scissor.set(0, 0, vw, vh);
    uBand.value.set(vw / W, vh / H, 0, 0);
    uFocal.value = 0.5 * camera.projectionMatrix.elements[5] * sy;
    uVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);

    // draw: the world clipped at the plane, no background (the sky is the surface's), the water's own draws hidden
    const wasTarget = renderer.getRenderTarget();
    const wasBackground = scene.backgroundNode;
    const wasClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearWas);
    const shown = hidden.map((o) => o.visible);
    for (const o of hidden) o.visible = false;
    clip.enabled = true;
    scene.backgroundNode = null;
    renderer.setClearColor(0x000000, 0);
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, mirrorCam);
    } finally {
      renderer.setRenderTarget(wasTarget);
      renderer.setClearColor(clearWas, wasClearAlpha);
      scene.backgroundNode = wasBackground;
      clip.enabled = false;
      hidden.forEach((o, k) => (o.visible = shown[k]));
    }
    warm = true;
    stats.pixels = vw * vh;
    stats.drawn++;
  };

  return {
    colour,
    hide: (...objects) => {
      hidden.push(...objects);
    },
    render,
    stats: () => ({ ...stats, target: [...stats.target] as [number, number] }),
    // (lab: the target's drawn band read back: mean alpha and colour, and the band's size)
    probe: async () => {
      const vw = Math.round(uBand.value.x * tw);
      const vh = Math.round(uBand.value.y * th);
      const px = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, Math.min(vw, 512), Math.min(vh, 512))) as Float32Array | Uint16Array;
      const f = px instanceof Uint16Array ? (v: number) => DataUtils.fromHalfFloat(v) : (v: number) => v;
      let a = 0, r = 0, n = 0;
      for (let k = 0; k < px.length; k += 4) { r += f(px[k]); a += f(px[k + 3]); n++; }
      return { vw, vh, meanR: r / n, meanA: a / n, band: [uBand.value.x, uBand.value.y] };
    },
    dispose: () => {
      target.dispose();
      for (const k of opts.leaveOut) camera.layers.disable(k);
      // the world back where it was
      parent.add(world);
      parent.remove(clip);
    },
  };
}

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
