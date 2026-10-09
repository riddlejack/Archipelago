// The sea's hand-over to what stands behind the slab (`ctx.water.toBackdrop`, `ctx.water.backdrop`; the manual,
// WATER). An island whose light leaves the day draws its own sky round the slab (Sand to sea's descent: a dusk
// dome and a dusk sea out to the horizon, descent-seam.ts). The engine's sea mirrors the island's light where it
// can (the sun, and the sky's light as `scene.environmentIntensity` or the fill take it down: surface.ts, the
// sky's strength), but it cannot know a sky the island draws itself; so the island hands the sea over. At
// `toBackdrop` 1 every one of the sea's draws (the surface's two, its foam, the cut walls' two) gives, at each
// pixel, `backdrop` along that pixel's ray in place of the water: the slab's sea and its square edge are gone into
// what surrounds them, and the island's own dusk sea can come in over the slab and its surroundings alike.
//
// How. Each draw's output, after the air (the scene's fogNode), is mixed toward the backdrop by `toBackdrop`, in
// the way its blending composes: the draws that multiply the frame by what the water lets through go to black,
// the draws that add the water's light (and the copy route's one draw) go to the backdrop, and the foam (laid
// over, premultiplied) goes to nothing. So the frame is, at every pixel, mix(the sea as it was, backdrop, t)
// exactly for the surface and the walls (the foam's share within a few per cent of t(1 - t)), and nothing but the
// backdrop at 1. Free at 0: one uniform test per pixel, the backdrop not evaluated.
// Water over ground that stands above the still level (the swash on a beach, spray up a cliff foot) is the land's,
// not the sea's: there the surface goes to nothing instead (lets the ground through, adds no light), so at 1 the
// slab shows its land as it stands and the backdrop where the still sea lay. (Measured on Sand to sea at the
// descent's 0.5: without this, 1.1% of the window, the run-up on the beaches, stood out as the day dome's pale
// blue against the dusk.)
//
// The backdrop: what the engine draws behind the slab along the ray, the dome (ctx.sky.at) or, with none, the void
// at the same pixel of the window (scene.backgroundNode). An island that lays its own sky over that (a dusk dome,
// transparent, coming in) sets `ctx.water.backdrop` in `build`, before the first frame, to a function from the
// engine's node to what its window shows there: `(behind) => mix(behind, dusk, domeIn)`. Its nodes are read in
// the water's fragment stage, where positionWorld and cameraPosition give the ray, as a dome's would be.
import { If, cameraPosition, mix, normalize, positionWorld, screenUV, uniform, vec3, vec4, viewportSharedTexture } from 'three/tsl';
import type { NodeMaterial } from 'three/webgpu';
import type { IslandContext, TslNode } from '../types';

/** How a draw composes with the frame: multiplies it, adds to it, is laid over it premultiplied, or replaces it. */
export type Draw = 'multiply' | 'add' | 'over' | 'whole';

export interface Backdrop {
  /** 0 the sea as it is, 1 the backdrop alone (a uniform: set `.value`). */
  amount: { value: number };
  /** What the island draws over the engine's backdrop (given the engine's node), or null for the engine's alone. */
  node: ((behind: TslNode) => TslNode) | null;
}

export function makeBackdrop(): Backdrop {
  return { amount: uniform(0) as unknown as { value: number }, node: null };
}

/** The colour behind the slab along this fragment's ray (read when the material is compiled). */
function behind(ctx: IslandContext, b: Backdrop): TslNode {
  const engine: TslNode =
    ctx.sky.shown !== null ? ctx.sky.at(normalize(positionWorld.sub(cameraPosition))) : ((ctx.scene.backgroundNode as TslNode | null) ?? vec3(0, 0, 0));
  return b.node ? b.node(engine) : engine;
}

/** Mix a material's output toward the backdrop by `b.amount`, after the air, as its blending composes. `land`
 *  (made inside the fragment stage, only while the amount is over 0): 1 where the water lies on ground over the
 *  still level, which goes to nothing instead. */
export function fadeToBackdrop(ctx: IslandContext, material: NodeMaterial, draw: Draw, b: Backdrop, land?: () => TslNode): void {
  const base = material.setupOutput;
  const t = b.amount as unknown as TslNode;
  material.setupOutput = function (this: NodeMaterial, builder: unknown, outputNode: TslNode): TslNode {
    const out: TslNode = vec4((base as (this: NodeMaterial, ...a: unknown[]) => TslNode).call(this, builder, outputNode));
    const rgb: TslNode = out.rgb.toVar();
    const a: TslNode = out.a.toVar();
    If(t.greaterThan(0), () => {
      const ground: TslNode = land ? land() : null;
      if (draw === 'multiply') rgb.assign(mix(rgb, ground ? vec3(ground) : vec3(0, 0, 0), t));
      else if (draw === 'over') {
        rgb.assign(rgb.mul(t.oneMinus()));
        a.assign(a.mul(t.oneMinus()));
      } else if (draw === 'add') rgb.assign(mix(rgb, ground ? behind(ctx, b).mul(ground.oneMinus()) : behind(ctx, b), t));
      else rgb.assign(mix(rgb, ground ? mix(behind(ctx, b), viewportSharedTexture(screenUV).rgb, ground) : behind(ctx, b), t));
    });
    return vec4(rgb, a);
  } as unknown as NodeMaterial['setupOutput'];
}
