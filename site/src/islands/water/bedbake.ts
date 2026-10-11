// The sea bed's light baked once from above (round six, P4b), for the bed occluder's fill (occluder.ts).
//
// Why. Under clear water (Australia's, W4 and W4b) the bed is seen dimly far out: the veil's factor between 1/64 and
// a few tenths, where the ground's whole shader (sand, rock, the wet band, their textures, the near shadow maps) runs
// under most of a low view's sea. A bed seen through that much water is its lit colour, blurred: so the occluder
// writes that colour from a texture in place of the ground's shader, and the ground's fragments there fail the
// depth test as they do under its black.
//
// What. One orthographic draw straight down over the water's domain, of the ground alone (the meshes drawn at the
// ground's order that reach under the water, and 'island ground'), lit as it is (the sun, the fill, the sky's light,
// the slab's shadow map: the near maps held off for it, light.ts slabOnly, so the bake does not depend on where the
// eye stood), into a half-float texture a texel SIZE along the domain's longer side; then the ground's height (the
// island's heights at full resolution, less the still level) into its alpha, for the occluder's march to the bed.
// The camera stands TOP over the still level, so what stands higher (the stacks' tops, the cliffs) is cut away and
// the bed under it shows; and so the air between it and the bed is a few metres (no haze to speak of: the
// occluder lays the air from the real eye over the fill itself).
// Drawn once the island has settled after the reveal (its first frames redraw the shadows; SETTLE ms), or as soon as
// the occluder is first wanted, and again when the sun turns or the shadow map changes size (the governor's tiers).
// Its pipelines are made at the reveal's compile (ctx.forCompile), unseen, beside the island's.
import {
  AddEquation,
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector3,
  ZeroFactor,
  type Object3D,
  type Texture,
} from 'three/webgpu';
import { float, positionWorld, uniform, vec2, vec4 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import type { Solver } from './solver';

/** Texels along the domain's longer side (square texels). Australia's domain: see `texel` on window.__bedBake. */
const SIZE = 2048;
/** Metres over the still level the camera stands: higher ground is cut away. */
const TOP = 2;
/** After the first drawn frame, how long the island is let settle (its shadows redrawn) before the bake, ms. */
const SETTLE = 1600;
/** What else is drawn into it must reach this far under the still level, metres. */
const UNDER = 0.5;

export interface BedBake {
  texture: Texture;
  /** 1 once a bake is in the texture, else 0. */
  ready: TslNode & { value: number };
  /** The domain's -x, -z corner and its size, world metres; the texel, metres. */
  origin: [number, number];
  size: [number, number];
  texel: number;
  /** The texture's uv at a world (x, z). */
  uvAt: (xz: TslNode) => TslNode;
  /** The still level: the alpha holds the ground's height less it. */
  level: number;
  /** Draw it now (the lab's sweeps); ms on the page's thread, or -1 if the shadows were owed. */
  bake: () => number;
  /** Called on every drawn frame by the occluder: `wanted`, the occluder is drawn this frame. */
  tick: (wanted: boolean) => void;
  dispose: () => void;
}

export function makeBedBake(ctx: IslandContext, solver: Solver, groundAt: (xz: TslNode) => TslNode): BedBake {
  const { renderer, scene } = ctx;
  const level = solver.level;
  // (lab: ?bedsize=n the texels along the longer side, ?bedunder=m what else is drawn must reach m under the level)
  const SIZE_ = Number(ctx.query.get('bedsize')) || SIZE;
  const UNDER_ = Number.isFinite(Number(ctx.query.get('bedunder'))) && ctx.query.get('bedunder') !== null ? Number(ctx.query.get('bedunder')) : UNDER;
  const [OX, OZ] = solver.origin;
  const W = solver.nx * solver.dx;
  const D = solver.ny * solver.dx;
  const sx = W >= D ? SIZE_ : Math.max(1, Math.round((SIZE_ * W) / D));
  const sy = W >= D ? Math.max(1, Math.round((SIZE_ * D) / W)) : SIZE_;
  const texel = Math.max(W / sx, D / sy);
  const target = new RenderTarget(sx, sy, { type: HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  target.texture.name = 'water bed bake';
  target.texture.colorSpace = LinearSRGBColorSpace;
  // straight down, +x to the right and -z up the picture: uv (x - OX) / W, 1 - (z - OZ) / D
  const camera = new OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 0.1, TOP + Math.max(1, level - ctx.slab.minY) + 1);
  camera.position.set(OX + W / 2, level + TOP, OZ + D / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(OX + W / 2, level - 100, OZ + D / 2);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  // the heights into the alpha (the colour kept by the blend)
  const heights = new Scene();
  const hm = new MeshBasicNodeMaterial();
  hm.name = 'water bed bake heights';
  hm.fog = false;
  hm.transparent = true;
  hm.depthTest = false;
  hm.depthWrite = false;
  hm.side = DoubleSide;
  hm.blending = CustomBlending;
  hm.premultipliedAlpha = false;
  hm.blendEquation = AddEquation;
  hm.blendSrc = ZeroFactor;
  hm.blendDst = OneFactor;
  hm.blendEquationAlpha = AddEquation;
  hm.blendSrcAlpha = OneFactor;
  hm.blendDstAlpha = ZeroFactor;
  hm.colorNode = vec4(0, 0, 0, groundAt(positionWorld.xz).sub(level));
  const plane = new Mesh(new PlaneGeometry(W * 1.01, D * 1.01), hm);
  plane.name = 'water bed bake heights';
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(OX + W / 2, level, OZ + D / 2);
  plane.frustumCulled = false;
  heights.add(plane);
  heights.updateMatrixWorld(true);

  // what is drawn: the ground, and what else stands at its order and reaches under the water
  const box = new Vector3();
  const reachesUnder = (o: Object3D): boolean => {
    const m = o as Mesh & { isInstancedMesh?: boolean; boundingBox?: { min: Vector3 } | null; computeBoundingBox?: () => void };
    if (o.name === 'island ground') return true;
    if (m.isInstancedMesh) {
      if (!m.boundingBox) m.computeBoundingBox?.();
      if (!m.boundingBox) return true;
      box.copy(m.boundingBox.min);
    } else {
      const g = m.geometry;
      if (!g) return false;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox) return true;
      box.copy(g.boundingBox.min);
    }
    o.updateWorldMatrix(true, false);
    // the box's lowest corner, roughly (a scale or a turn can only lower another corner a little): under the still
    // level by UNDER (the heath on a beach's back and the like stand above any water)
    return box.applyMatrix4(o.matrixWorld).y < level - UNDER_;
  };
  const drawable = (o: Object3D): boolean => {
    const d = o as Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
    return !!(d.isMesh || d.isLine || d.isPoints || d.isSprite);
  };
  let keep: Set<Object3D> | null = null;
  const collect = (): Set<Object3D> => {
    const s = new Set<Object3D>();
    const shown = (o: Object3D | null): boolean => {
      for (; o; o = o.parent) if (!o.visible) return false;
      return true;
    };
    scene.traverse((o) => {
      if ((o as Mesh).isMesh && o.renderOrder === ctx.order.ground && o.layers.test(camera.layers) && shown(o) && reachesUnder(o)) s.add(o);
    });
    return s;
  };

  const ready = uniform(0);
  const lab = typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '');
  const stats = { texel: +texel.toFixed(3), size: [sx, sy], bytes: 0, objects: [] as string[], bakes: 0, lastMs: 0, firstMs: 0, compiled: false };
  // a half-float RGBA texture with its mips, and its depth buffer
  stats.bytes = Math.round(sx * sy * 8 * (4 / 3) + sx * sy * 4);

  // made at the reveal's compile, unseen (its colour target and its one sample are not the frame's)
  const unCompile = ctx.forCompile(() => {
    keep = collect();
    stats.objects = [...keep].map((o) => o.name || o.type);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    const jobs: Promise<unknown>[] = [];
    for (const o of keep) jobs.push(renderer.compileAsync(o, camera, scene));
    jobs.push(renderer.compileAsync(heights, camera));
    renderer.setRenderTarget(was);
    void Promise.all(jobs).then(
      () => (stats.compiled = true),
      (e) => console.warn('water: the bed bake did not compile', e),
    );
  });

  const bake = (): number => {
    if (!keep) keep = collect();
    const t0 = performance.now();
    const ran = ctx.shadows.slabOnly?.(() => {
      const hidden: Object3D[] = [];
      scene.traverse((o) => {
        if (o.visible && drawable(o) && !keep!.has(o)) {
          o.visible = false;
          hidden.push(o);
        }
      });
      const was = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      try {
        renderer.setRenderTarget(target);
        renderer.autoClear = true;
        renderer.render(scene, camera);
        renderer.autoClear = false;
        renderer.render(heights, camera);
      } finally {
        renderer.autoClear = autoClear;
        renderer.setRenderTarget(was);
        for (const o of hidden) o.visible = true;
      }
    });
    if (ran === false) return -1;
    const ms = performance.now() - t0;
    stats.bakes++;
    stats.lastMs = +ms.toFixed(2);
    if (stats.bakes === 1) stats.firstMs = stats.lastMs;
    ready.value = 1;
    return ms;
  };

  let first = 0;
  const sun = new Vector3();
  let mapSize = -1;
  const tick = (wanted: boolean): void => {
    const now = performance.now();
    if (!first) first = now;
    const shadow = ctx.governor.spec.shadow;
    const turned = ready.value > 0 && (sun.dot(ctx.sunDirection) < 0.999999 || shadow !== mapSize);
    if ((ready.value === 0 && (wanted || now - first > SETTLE)) || turned) {
      if (bake() >= 0) {
        sun.copy(ctx.sunDirection);
        mapSize = shadow;
      }
    }
  };

  if (lab) (window as unknown as { __bedBake: unknown }).__bedBake = { stats, bake, target, ready };

  const uvAt = (xz: TslNode): TslNode => vec2(xz.x.sub(OX).div(W), float(1).sub(xz.y.sub(OZ).div(D)));
  return {
    texture: target.texture,
    ready,
    origin: [OX, OZ],
    size: [W, D],
    texel,
    uvAt,
    level,
    bake,
    tick,
    dispose: () => {
      unCompile();
      target.dispose();
      hm.dispose();
      plane.geometry.dispose();
    },
  };
}
