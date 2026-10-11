// The sea bed not drawn where the water hides it (round six, P4; the audit's win 4, PERFORMANCE-2026-10-10.md).
//
// Why. The water is drawn over the ground (ground at ctx.order.ground, the surface at ctx.order.water): the
// ground's whole shader (sand, rock, the wet band, their textures) runs under every pixel of sea, and then the
// veil (surface.ts, the 'through' route's first draw) multiplies it by what the water lets through. Where that
// factor is nothing, the ground's work is thrown away: at Australia's low view, with its surf up, under 98% of
// the sea's pixels (measured: the frame with the ground hidden equals the frame, to the last 8-bit level).
//
// How. One more draw of the veil's own sheet, before the ground (renderOrder ground - 1), opaque: it works out
// the veil's very output at each pixel (the same nodes: its vertex stage, its picture, the air over it and the
// hand-over to the backdrop, so it follows every change to the water's look without a copy of its sums), and
// where the largest channel of that factor is under THRESHOLD it writes black and a depth a little under the
// water's surface along the pixel's ray; elsewhere it discards. The ground's fragments under it then fail the
// depth test before they are shaded (the ground's shader writes no depth and discards nothing, so the GPU's early
// depth test holds), and the veil multiplies black where it would have multiplied the bed by under THRESHOLD.
// The water's own draws stand above the occluder's depth and pass as before (they test depth, write none).
//
// What it changes. The frame: by the bed's light times a factor under THRESHOLD (the foam over it only
// lowers that). The depth read (renderer.ts, the pick): over hidden water it finds a point DEPTH under the
// surface instead of the bed. It rides on the veil (a child of its mesh), so whatever hides the veil hides
// it, the mirror's draw included; it casts and takes no shadow.
// It costs what the veil costs (its picture once a pixel of the sheet, land in front included, plus a discard), so
// it is drawn only where that pays (the gate, LOW below). Measured on his Mac, GPU timestamps, Australia with its
// surf up, on against off in one page: 2 m over the sea 28.7 to 22.0 ms; 10 m 28.2 to 24.6; 40 m 29.9 to 30.1;
// the start view 18.4 to 19.4 (so off there). `?bed=all` draws the bed everywhere (the before), `?bed=on` draws it at
// every height on any island, `?bed=debug` paints where it acts magenta (no ground skipped), `?bed=v` the factor.
import { Mesh } from 'three';
import {
  Discard,
  If,
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraViewMatrix,
  depth,
  clamp,
  float,
  floor,
  ivec2,
  vec2,
  log2,
  max,
  normalize,
  positionWorld,
  uniform,
  vec3,
  vec4,
  viewZToLogarithmicDepth,
  viewZToPerspectiveDepth,
  viewZToReversedPerspectiveDepth,
} from 'three/tsl';
import { NodeMaterial, NoBlending } from 'three/webgpu';
import type { IslandContext, TslNode } from '../types';
import type { Solver } from './solver';
import { FORWARD, beamOf, bedHiddenDepth } from './light';

/** The veil's factor (linear, its largest channel, after the air) under which the bed is not drawn: what the frame
 *  loses is the bed's light times it. Swept on Australia's low view with its surf up, in one page at one island time,
 *  the frame against the bed drawn everywhere (10 October 2026): 1/256 occludes 16% of the sea, 1/128 60%, 1/64 96%;
 *  at 1/64 5% of the frame is off by one 8-bit level and 0.003% by more (crest glints, a few pixels each). */
const THRESHOLD = 1 / 64;
/** Where the occluder's depth stands along the pixel's ray: at a vertical depth under the surface of SHARE of the
 *  column there (the solver's surface less its bed, at the cell), and never less than DEPTH metres. Deep
 *  enough that the water's other sheets (the veil's stepped lattice against the foam's whole one) and its other
 *  layers along a grazing ray (the far side of a crest, seen through it: the water writes no depth, so every layer
 *  is drawn) stand in front of it; shallow enough that the bed under a level bed stands behind it. A bed that rises
 *  along the ray in front of it is simply drawn, as before. Measured (Australia's low view, surf up): at 0.3 m
 *  flat, the far sides of crests were cut along thin lines (0.12% of the frame, up to 177 levels). */
const SHARE = 0.8;
const DEPTH = 0.3;

/** Where it is drawn. It shades the veil's whole sheet before anything else is drawn, so also where land stands in
 *  front of the sea (the veil itself, drawn after the land, is rejected there by the depth test): it pays only where
 *  much of the bed under the sea is hidden and costly. So it is on by default only where the look hides the bed under
 *  the water near a low eye (round six, W4b, in place of a gate on the blue beam alone, which W4's clearer Australia
 *  fell under): the depth past which a low view's veil factor is under THRESHOLD (bedTransmittance's own rule,
 *  light.ts bedHiddenDepth, for a view LOW_COS off the level, (1 - Fresnel) there LOW_PASS, a sun path SUN_PATH) must
 *  be under HIDDEN_MAX metres (a shore's low views look over water a few metres deep: Australia's beam hides the bed
 *  past 4.2 m with W4's look, 2.4 m with the old; High places' past 11.1 m, Sand to sea's 30.6, the default look's
 *  13.6, where it hides only far water and costs 0.3 to 2 ms), and at least HIDDEN_SHARE of the solver's wet cells
 *  must be deeper than that (Australia 0.21 under W4's look). On window.__bedGate in the lab.
 *  And only while the eye is under LOW metres over the still level (the low views, where the ground's shader runs
 *  under most of the frame at grazing angles). `?bed=on` draws it at every height on any island, `?bed=all` never. */
const LOW_COS = 0.1;
const LOW_PASS = 0.4;
const SUN_PATH = 1.15;
const HIDDEN_MAX = 6;
const HIDDEN_SHARE = 0.1;
const LOW = 30;

export interface BedOccluder {
  mesh: Mesh;
  dispose: () => void;
}

/** The occluder for the veil's mesh (surface.ts's 'through' route); null where there is no veil (the copy route)
 *  or the address asks for the bed everywhere. */
export function makeBedOccluder(ctx: IslandContext, solver: Solver, veil: Mesh): BedOccluder | null {
  const mode = ctx.query.get('bed');
  if (mode === 'all') return null;
  const look = ctx.def.water?.look;
  const always = mode === 'on' || mode === 'debug' || mode === 'v';
  const hiddenPast = bedHiddenDepth(beamOf({ absorption: look?.absorption ?? [0.5, 0.16, 0.09], scattering: look?.scattering ?? 0 }), LOW_COS, SUN_PATH, THRESHOLD / LOW_PASS, FORWARD * (look?.scattering ?? 0));
  let wet = 0;
  let hidden = 0;
  for (const b of solver.bed) {
    const d = solver.level - b;
    if (d <= 0.05) continue;
    wet++;
    if (d > hiddenPast) hidden++;
  }
  const share = wet > 0 ? hidden / wet : 0;
  // (lab: the gate's numbers on window.__bedGate)
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __bedGate: unknown }).__bedGate = { hiddenPast: +hiddenPast.toFixed(2), share: +share.toFixed(3), wet, on: always || (hiddenPast <= HIDDEN_MAX && share >= HIDDEN_SHARE) };
  if (!always && (hiddenPast > HIDDEN_MAX || share < HIDDEN_SHARE)) return null;
  const vm = veil.material as NodeMaterial;
  if (!vm || vm.name !== 'water veil' || !vm.positionNode || !vm.colorNode) return null;
  const debug = mode === 'debug' || mode === 'v';
  const [OX, OZ] = solver.origin;
  const showV = mode === 'v';
  // (lab: ?bedthr=x, the threshold)
  const thr = uniform(Number(ctx.query.get('bedthr')) || THRESHOLD);

  const m = new NodeMaterial();
  m.name = 'water bed occluder';
  m.lights = false;
  m.fog = vm.fog;
  m.transparent = debug;
  m.depthTest = !debug;
  m.depthWrite = !debug;
  m.blending = NoBlending;
  // the veil's vertex stage and picture, the same node objects
  m.positionNode = vm.positionNode;
  m.colorNode = vm.colorNode;
  const veilOutput = vm.setupOutput;
  m.setupOutput = function (this: NodeMaterial, builder: unknown, outputNode: TslNode): TslNode {
    // the veil's factor as its draw would multiply the frame by it: after the air and the backdrop
    const v: TslNode = vec4((veilOutput as (this: NodeMaterial, ...a: unknown[]) => TslNode).call(this, builder, outputNode)).toVar();
    if (showV) return vec4(log2(max(v.rgb, vec3(1e-6, 1e-6, 1e-6))).negate().div(20), 1);
    If(max(max(v.r, v.g), v.b).greaterThanEqual(thr), () => {
      Discard();
    });
    return debug ? vec4(1, 0, 1, 1) : vec4(0, 0, 0, 1);
  } as unknown as NodeMaterial['setupOutput'];
  // the depth: DEPTH metres down along the pixel's ray from the surface, by the depth scheme in force
  m.setupDepth = function (this: NodeMaterial, builder: { renderer: { reversedDepthBuffer?: boolean; logarithmicDepthBuffer?: boolean } }): void {
    if (debug) return;
    const dir: TslNode = normalize(positionWorld.sub(cameraPosition)).toVar();
    const cell: TslNode = ivec2(clamp(floor(positionWorld.xz.sub(vec2(OX, OZ)).div(solver.dx)), vec2(0, 0), vec2(solver.nx - 1, solver.ny - 1))).toVar();
    const down: TslNode = max(solver.H.load(cell).x.sub(solver.B.load(cell).r).mul(SHARE), DEPTH);
    const under: TslNode = positionWorld.add(dir.mul(down.div(max(dir.y.negate(), 1e-3))));
    const viewZ: TslNode = cameraViewMatrix.mul(vec4(under, 1)).z;
    const r = builder.renderer;
    const d: TslNode = r.logarithmicDepthBuffer
      ? viewZToLogarithmicDepth(viewZ, cameraNear, cameraFar)
      : r.reversedDepthBuffer
        ? viewZToReversedPerspectiveDepth(viewZ, cameraNear, cameraFar)
        : viewZToPerspectiveDepth(viewZ, cameraNear, cameraFar);
    depth.assign(d).toStack();
  } as unknown as NodeMaterial['setupDepth'];

  const mesh = new Mesh(veil.geometry, m);
  mesh.name = 'water bed occluder';
  mesh.renderOrder = debug ? ctx.order.afterWater : ctx.order.ground - 1;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // the veil's own per-draw hooks (none today), so its uniforms stand as they do for the veil
  if (veil.onBeforeRender) mesh.onBeforeRender = veil.onBeforeRender;
  // (lab: the threshold, live, for a sweep in one page at one island time; `force`, true or false, holds it on or
  // off at every height for a measurement)
  mesh.userData.threshold = thr;
  mesh.userData.force = null as boolean | null;
  const stop = ctx.onFrame(() => {
    const f = mesh.userData.force as boolean | null;
    mesh.visible = f ?? (always || ctx.camera.position.y - solver.level < LOW);
  });
  // made with the island's other pipelines at the reveal, though it is off at the start view (none made mid-flight
  // when the eye first comes down: on Australia's first 2 m flight that was a 117 ms frame)
  const unCompile = ctx.forCompile(() => {
    const was = mesh.userData.force as boolean | null;
    mesh.userData.force = true;
    mesh.visible = true;
    return () => {
      mesh.userData.force = was;
      mesh.visible = was ?? (always || ctx.camera.position.y - solver.level < LOW);
    };
  });
  return {
    mesh,
    dispose: () => {
      stop();
      unCompile();
      m.dispose();
    },
  };
}
