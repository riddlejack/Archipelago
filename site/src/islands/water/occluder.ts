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
import { Mesh, Vector2 } from 'three';
import {
  Break,
  Discard,
  Fn,
  If,
  Loop,
  length,
  select,
  texture,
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
import { makeBedBake, type BedBake } from './bedbake';

/** The veil's factor (linear, its largest channel, after the air) under which the bed is not drawn: what the frame
 *  loses is the bed's light times it. Swept on Australia's low view with its surf up, in one page at one island time,
 *  the frame against the bed drawn everywhere (10 October 2026): 1/256 occludes 16% of the sea, 1/128 60%, 1/64 96%;
 *  at 1/64 5% of the frame is off by one 8-bit level and 0.003% by more (crest glints, a few pixels each). */
const THRESHOLD = 1 / 64;
/** With the bed's bake (bedbake.ts): under FILL the bed's light is written from the bake (at the straight ray's hit
 *  on the bed, the very point the ground would have drawn there, found by a march over the bake's heights), so the
 *  frame loses nothing but the bake's blur and the ground's view-dependent light times the factor; under BLACK, black
 *  as before (the march not run). Until the first bake is in, THRESHOLD and black. Swept below (P4b). */
const FILL = 1 / 8;
const BLACK = 1 / 1024;
/** The march to the bed along the pixel's ray: steps of STEP_SHARE of the height over the bed under the ray (so
 *  over a level bed the gap shrinks by 1 - STEP_SHARE a step), at least STEP_MIN metres down, MARCH steps at most,
 *  then the crossing between the last two. */
const MARCH = 10;
/** Where the eye looks down on the bed by less than GRAZE (the sine of the ray's angle under the level) the ground's
 *  wet sand takes the sky as a sheen (Australia's sand.ts, makeWetness: from 0.12 down), which a bake from above does
 *  not hold: there the ground is drawn from GRAZE_FILL up (the fill under it). Measured (P4b, Australia's low view,
 *  in one page against ?bed=all and against P4's black): pixels over 24 levels the fill adds 1 (max 30), over 8 42,
 *  mean 0.20 levels (P4's black 0.015); at a GRAZE of 0.02 with the band at 1/8 the frame was 16.1 to 16.5 ms against
 *  17.8, but a strip at the horizon came 30 to 80 levels off (the sheen). Lab: ?bedgraze, ?bedgrazethr. */
const GRAZE = 0.12;
const GRAZE_FILL = 1 / 64;
/** That band is the sheen's, and the sheen is the wet ground's: an island whose wet ground under standing water takes
 *  it only over some height (WaterLook.bedSheen: Australia's band, sand.ts makeShore, has none under -0.9 m) has the
 *  band only over beds higher than that, found by the march; over deeper beds the fill stands at FILL as it does
 *  for a steeper look (round seven, r7-lever: the sheen band was 1.4 to 1.7 ms of the clear shallows' 2.6 at the
 *  low view). There the ground's light is view-independent but for its specular at the seabed's roughness (0.9:
 *  0.055 of the sky at a grazing look against the bake's 0.061 from above), under one level times the factor.
 *  Lab: ?bedsheen=h (a height, or -1e6 for the band everywhere, 1e6 for none); live on mesh.userData.sheen. */
const STEP_SHARE = 0.7;
const STEP_MIN = 0.02;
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
export function makeBedOccluder(ctx: IslandContext, solver: Solver, veil: Mesh, groundAt: ((xz: TslNode) => TslNode) | null = null): BedOccluder | null {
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
  // (lab: ?bedfill=0, the black of P4 alone; ?bedthr=x, ?bedblack=x the two thresholds)
  const bakeOn = ctx.query.get('bedfill') !== '0' && groundAt !== null;
  const bed: BedBake | null = bakeOn ? makeBedBake(ctx, solver, groundAt!) : null;
  const thr = uniform(Number(ctx.query.get('bedthr')) || (bed ? FILL : THRESHOLD));
  const black = uniform(Number(ctx.query.get('bedblack')) || BLACK);
  /** The angle a pixel spans, radians (for the bake's mip at the bed point). */
  const pixelAngle = uniform(1e-3);
  // (lab: ?bedgraze=x the fill's least downward look, ?bedmarch=n the march's steps)
  const grazeQ = Number(ctx.query.get('bedgraze'));
  const graze = ctx.query.get('bedgraze') !== null && Number.isFinite(grazeQ) ? grazeQ : GRAZE;
  const marchQ = Number(ctx.query.get('bedmarch'));
  // the threshold where the look is lower than that (the sheen's error is the factor's share of it)
  const grazeThr = uniform(Number(ctx.query.get('bedgrazethr')) || GRAZE_FILL);
  const grazeU = uniform(graze);
  // (lab: ?bedsheen=h, the height over which the bed may take the sheen; else the look's own, else the band everywhere)
  const sheenQ = Number(ctx.query.get('bedsheen'));
  const sheenAt: number | null = ctx.query.get('bedsheen') !== null && Number.isFinite(sheenQ) ? sheenQ : (look?.bedSheen ?? null);
  const banded = bed !== null && sheenAt !== null;
  const sheenU = uniform(sheenAt ?? -1e6);
  const march = ctx.query.get('bedmarch') !== null && Number.isFinite(marchQ) ? Math.round(marchQ) : MARCH;
  const ready: TslNode = bed ? bed.ready : uniform(0);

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
  // The bed's light at the pixel from the bake: the straight ray from the eye through the sheet's point marched down
  // to the bed (the ground's own draw there is along that ray: the 'through' route does not bend it), the bake read
  // there at the mip of the pixel's footprint on the bed, and the air from the eye to that point laid over it as the
  // ground's own fog would.
  const bedLight = bed
    ? Fn(() => {
        const tex = bed.texture;
        const lv = bed.level;
        const p0: TslNode = positionWorld.toVar();
        const dir: TslNode = normalize(p0.sub(cameraPosition)).toVar();
        const dy: TslNode = max(dir.y.negate(), 0.02).toVar();
        const k: TslNode = dir.xz.div(dy).toVar();
        const gap = (s: TslNode): TslNode => p0.y.sub(s).sub(texture(tex, bed.uvAt(p0.xz.add(k.mul(s)))).level(float(0)).a.add(float(lv)));
        const s: TslNode = float(0).toVar();
        const f: TslNode = gap(float(0)).toVar();
        const sP: TslNode = float(0).toVar();
        const fP: TslNode = f.toVar();
        if (march > 0) Loop(march, () => {
          If(f.lessThanEqual(0.005), () => {
            Break();
          });
          sP.assign(s);
          fP.assign(f);
          s.addAssign(max(f.mul(STEP_SHARE), STEP_MIN));
          f.assign(gap(s));
        });
        // past the bed: back to where the line between the last two crosses it
        If(f.lessThan(0), () => {
          s.assign(sP.add(s.sub(sP).mul(fP.div(max(fP.sub(f), 1e-5)))));
        });
        const q: TslNode = vec3(p0.x.add(k.x.mul(s)), p0.y.sub(s), p0.z.add(k.y.mul(s))).toVar();
        // the footprint: the pixel's angle at the bed's distance, drawn out along the ray over a level bed by
        // 1 / sin of its grazing angle; the geometric mean of the two
        const foot: TslNode = length(q.sub(cameraPosition)).mul(pixelAngle).div(dy.sqrt());
        const lod: TslNode = log2(max(foot.div(bed.texel), 1));
        const c: TslNode = texture(tex, bed.uvAt(q.xz)).level(lod).rgb;
        const air: TslNode = ctx.sky.haze(q);
        // (w: the bed's height there, for the sheen band)
        return vec4(c.mul(air.a).add(air.rgb), q.y);
      })
    : null;
  const veilOutput = vm.setupOutput;
  m.setupOutput = function (this: NodeMaterial, builder: unknown, outputNode: TslNode): TslNode {
    // the veil's factor as its draw would multiply the frame by it: after the air and the backdrop
    const v: TslNode = vec4((veilOutput as (this: NodeMaterial, ...a: unknown[]) => TslNode).call(this, builder, outputNode)).toVar();
    if (showV) return vec4(log2(max(v.rgb, vec3(1e-6, 1e-6, 1e-6))).negate().div(20), 1);
    const most: TslNode = max(max(v.r, v.g), v.b).toVar();
    const filling: TslNode = ready.greaterThan(0.5);
    const steep: TslNode = normalize(positionWorld.sub(cameraPosition)).y.lessThan(grazeU.negate());
    // (with a sheen height the graze band is settled after the march, over the bed it finds)
    If(most.greaterThanEqual(select(filling, banded ? thr : select(steep, thr, grazeThr), float(THRESHOLD))), () => {
      Discard();
    });
    if (!bed) return debug ? vec4(1, 0, 1, 1) : vec4(0, 0, 0, 1);
    const out: TslNode = vec4(debug ? vec3(1, 0, 1) : vec3(0, 0, 0), 1).toVar();
    If(filling.and(most.greaterThanEqual(black)), () => {
      const b: TslNode = vec4(bedLight!()).toVar();
      if (banded) {
        If(steep.not().and(most.greaterThanEqual(grazeThr)).and(b.w.greaterThan(sheenU)), () => {
          Discard();
        });
      }
      out.assign(debug ? vec4(0, 1, 1, 1) : vec4(b.xyz, 1));
    });
    return out;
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
  mesh.userData.black = black;
  mesh.userData.graze = grazeU;
  mesh.userData.sheen = sheenU;
  mesh.userData.force = null as boolean | null;
  const px = new Vector2();
  const stop = ctx.onFrame(() => {
    const f = mesh.userData.force as boolean | null;
    mesh.visible = f ?? (always || ctx.camera.position.y - solver.level < LOW);
    if (bed) {
      bed.tick(ctx.camera.position.y - solver.level >= LOW);
      ctx.renderer.getDrawingBufferSize(px);
      pixelAngle.value = (2 * Math.tan((ctx.camera.fov * Math.PI) / 360)) / Math.max(1, px.y);
    }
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
      bed?.dispose();
      m.dispose();
    },
  };
}
