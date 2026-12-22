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
// The open sides (round three, Australia's request). Where the sea runs on past the slab (`water.openEdges`) under a
// dome, the dome's own sea stands beyond the open side, and from a low eye the slab's water (paler at grazing
// angles, where it mirrors the sky) met it at a straight seam across the sea. The surface goes over to the dome
// along the ray over its last OPEN_FADE metres before an open side, the more the lower the eye looks at it (all of
// it under OPEN_GRAZE[0] degrees down to the water, none over OPEN_GRAZE[1]), so a low view has one sea and the
// orbit, which looks down on the slab as a cut diorama, keeps its edge. The walls along an open side go with it
// (their bright rim drew the crests' line along the side from a low eye).
// An island whose sea is a box (`water.box`, round nine: Sand to sea) has no such
// fade: from a low eye its sea ended some 60 m short of the slab's edge in a band of sky over the bare cut, with no
// side of water; as a box the surface runs to the edge and the walls stand under it, a straight top edge on the sky.
// An island whose sea runs on to the horizon (`water.far`, October 29: from Sand to sea's start view and through the
// Enter's first seconds its box read as a blue slab with a ruled edge and corner against the sky) keeps the box's
// surface without the open sides' walls and lays the far sea over its last metres and past it (surface.ts, FAR),
// handed to the backdrop with the rest.
//
// The backdrop: what the engine draws behind the slab along the ray, the dome (ctx.sky.at) or, with none, the void
// at the same pixel of the window (scene.backgroundNode). An island that lays its own sky over that (a dusk dome,
// transparent, coming in) sets `ctx.water.backdrop` in `build`, before the first frame, to a function from the
// engine's node to what its window shows there: `(behind) => mix(behind, dusk, domeIn)`. Its nodes are read in
// the water's fragment stage, where positionWorld and cameraPosition give the ray, as a dome's would be.
import { If, cameraPosition, float, max, min, mix, normalize, positionWorld, screenUV, smoothstep, uniform, vec3, vec4, viewportSharedTexture } from 'three/tsl';
import type { NodeMaterial } from 'three/webgpu';
import type { IslandContext, TslNode } from '../types';
import type { Solver } from './solver';

/** The sea as a box (`water.box`, round nine): no open sides' fade, so the surface and the cut walls stand to the
 *  slab's edge from every eye. `?waterbox=0` the fade as before, `?waterbox=1` the box on any island. */
export function seaIsBox(ctx: IslandContext): boolean {
  const lab = ctx.query.get('waterbox');
  return lab === '1' || (lab !== '0' && ctx.def.water?.box === true);
}

/** The sea runs on past the slab to the horizon (`water.far`, surface.ts FAR), under a dome only. `?farsea=0` the sea
 *  as before, `?farsea=1` the far sea on any island with a dome. */
export function seaIsFar(ctx: IslandContext): boolean {
  const lab = ctx.query.get('farsea');
  return ctx.sky.shown !== null && (lab === '1' || (lab !== '0' && ctx.def.water?.far === true));
}

/** Where the far sea stops (Jack's evening review, October 29: from far out the cape read as a lone islet adrift, the ocean running on past the mountain's cut; his idea, to stop the ocean where the rock ends). Along each side the land is cut on (`landCutSides`), carried on as a line to the
 *  horizon both ways: `?seacut=line` no far sea past that line (the side keeps its box: its walls and the earth under
 *  them), `?seacut=fade` the far sea going over to what stands behind it over SEA_CUT_FADE metres past it. Unset,
 *  Mallorca's (sand-to-sea) fades, his pick of October 30 (the fourth option, the far sea fading beyond the rock),
 *  and every other island's far sea runs all round; `?seacut=all` the far sea all round on Mallorca too. */
export type SeaCut = 'line' | 'fade' | null;
export function seaCutOf(ctx: IslandContext): SeaCut {
  if (!seaIsFar(ctx)) return null;
  const v = ctx.query.get('seacut');
  if (v === 'line' || v === 'fade') return v;
  return v !== 'all' && ctx.def.id === 'sand-to-sea' ? 'fade' : null;
}
/** `?seacut=fade`: from the line (all of the far sea) to where none of it is left, metres past it. */
export const SEA_CUT_FADE: [number, number] = [0, 260];

export interface Sides {
  px: boolean;
  mx: boolean;
  pz: boolean;
  mz: boolean;
}

/** The domain's sides the land is cut along: an open side whose border has ground over the still level along 20 m
 *  of it or more (Sand to sea's cape: -x, the hill's section; the other three are sea). */
export function landCutSides(ctx: IslandContext, solver: Solver): Sides {
  const E = solver.edges;
  const [OX, OZ] = solver.origin;
  const W = solver.nx * solver.dx;
  const D = solver.ny * solver.dx;
  const level = solver.level;
  const land = (open: boolean, x0: number, z0: number, x1: number, z1: number): boolean => {
    if (!open) return false;
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2);
    let over = 0;
    for (let k = 0; k <= n; k++) if (ctx.heightAt(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n) > level + 1) over++;
    return over * 2 >= 20;
  };
  return {
    px: land(E.px, OX + W, OZ, OX + W, OZ + D),
    mx: land(E.mx, OX, OZ, OX, OZ + D),
    pz: land(E.pz, OX, OZ + D, OX + W, OZ + D),
    mz: land(E.mz, OX, OZ, OX + W, OZ),
  };
}

/** The open sides the far sea lies past: all of them, or with `?seacut=line` all but those the land is cut on. */
export function farSides(ctx: IslandContext, solver: Solver): Sides {
  const E = solver.edges;
  const far = seaIsFar(ctx);
  const cut = seaCutOf(ctx) === 'line' ? landCutSides(ctx, solver) : { px: false, mx: false, pz: false, mz: false };
  return { px: far && E.px && !cut.px, mx: far && E.mx && !cut.mx, pz: far && E.pz && !cut.pz, mz: far && E.mz && !cut.mz };
}

/** How much of the far sea there is at a world (x, z): 1, or past a land cut's line nothing (`line`) or less
 *  (`fade`). `aa` (metres): the width a pixel spans there, for a line drawn without steps. */
export function seaCutMask(ctx: IslandContext, solver: Solver, xz: TslNode, aa: TslNode | null = null): TslNode {
  const mode = seaCutOf(ctx);
  if (!mode) return float(1);
  const cut = landCutSides(ctx, solver);
  const [OX, OZ] = solver.origin;
  const W = solver.nx * solver.dx;
  const D = solver.ny * solver.dx;
  // (how far in from each cut's line, seaward positive)
  const ins: TslNode[] = [];
  if (cut.mx) ins.push(xz.x.sub(OX));
  if (cut.px) ins.push(float(OX + W).sub(xz.x));
  if (cut.mz) ins.push(xz.y.sub(OZ));
  if (cut.pz) ins.push(float(OZ + D).sub(xz.y));
  let m: TslNode = float(1);
  for (const d of ins) {
    const w: TslNode = aa ? max(aa, 1e-3) : float(0.5);
    m = m.mul(mode === 'line' ? smoothstep(w.negate(), w, d) : smoothstep(-SEA_CUT_FADE[1], -SEA_CUT_FADE[0], d));
  }
  return m;
}

/** The open sides' fade: metres before the side, and the eye's angle down to the water (degrees) over which it goes. */
export const OPEN_FADE = 60;
export const OPEN_GRAZE: [number, number] = [8, 16];

/** How a draw composes with the frame: multiplies it, adds to it, is laid over it premultiplied, or replaces it. */
export type Draw = 'multiply' | 'add' | 'over' | 'whole';

export interface Backdrop {
  /** 0 the sea as it is, 1 the backdrop alone (a uniform: set `.value`). */
  amount: { value: number };
  /** What the island draws over the engine's backdrop (given the engine's node), or null for the engine's alone. */
  node: ((behind: TslNode) => TslNode) | null;
  /** How much of the open sides' fade stands, 0 to 1 (a uniform, 1 by default: `ctx.water.openFade`). An island that
   *  draws its own water past an open side takes it down while that water stands: there the slab's last metres went
   *  to the dome's colour in front of the island's water, a pale line along the join (High places' far lake). */
  open: { value: number };
  /** The sky the water mirrors, given the engine's (the dome along the mirror ray, or the island's drawn sky) and
   *  that ray, or null for the engine's alone (`ctx.water.mirrorSky`; read when the material is compiled). */
  mirror: ((day: TslNode, dir: TslNode) => TslNode) | null;
  /** How much of the air (ctx.sky.haze) the far sea's own draws take, 0 to 1 (a uniform, 1 by default:
   *  `ctx.water.farAir`): they lay it themselves, not through the scene's fogNode, so an island that takes its haze
   *  away (a dusk's) takes this with it. */
  air: { value: number };
}

export function makeBackdrop(): Backdrop {
  return { amount: uniform(0) as unknown as { value: number }, node: null, open: uniform(1) as unknown as { value: number }, mirror: null, air: uniform(1) as unknown as { value: number } };
}

/** The colour behind the slab along this fragment's ray (read when the material is compiled). */
function behind(ctx: IslandContext, b: Backdrop): TslNode {
  const engine = engineBehind(ctx);
  return b.node ? b.node(engine) : engine;
}
/** What the engine draws behind the slab along this fragment's ray, without the island's own over it. */
function engineBehind(ctx: IslandContext): TslNode {
  return ctx.sky.shown !== null ? ctx.sky.at(normalize(positionWorld.sub(cameraPosition))) : ((ctx.scene.backgroundNode as TslNode | null) ?? vec3(0, 0, 0));
}

/** Mix a material's output toward the backdrop by `b.amount`, after the air, as its blending composes. `land`
 *  (made inside the fragment stage, only while the amount is over 0): 1 where the water lies on ground over the
 *  still level, which goes to nothing instead. `gone` (a 'whole' draw's): how much of it is not there at all, which
 *  goes to what the window shows behind the slab there (the engine's own, going over to the island's with the
 *  amount: `?seacut=fade`'s far sea, where the island's backdrop by day is its dusk's sea). */
export function fadeToBackdrop(
  ctx: IslandContext,
  material: NodeMaterial,
  draw: Draw,
  b: Backdrop,
  land?: () => TslNode,
  edge?: (() => TslNode) | null,
  gone?: (() => TslNode) | null,
): void {
  const base = material.setupOutput;
  const amount = b.amount as unknown as TslNode;
  material.setupOutput = function (this: NodeMaterial, builder: unknown, outputNode: TslNode): TslNode {
    let out: TslNode = vec4((base as (this: NodeMaterial, ...a: unknown[]) => TslNode).call(this, builder, outputNode));
    if (gone && draw === 'whole') {
      const g: TslNode = gone().toVar();
      const shown: TslNode = out.rgb.toVar();
      If(g.greaterThan(0), () => {
        shown.assign(mix(shown, mix(engineBehind(ctx), behind(ctx, b), amount), g));
      });
      out = vec4(shown, out.a);
    }
    // (and, where the sea runs on past the slab under a dome, its last metres before an open side: `edge`)
    const t: TslNode = edge ? max(amount, edge()).toVar() : amount;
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

/** The open sides' fade at a fragment: under a dome, 1 at an open side going to 0 OPEN_FADE metres in, times how
 *  low the eye looks at the water there, times the backdrop's `open`; null without a dome or an open side (lab:
 *  ?openfade=off). */
export function openFadeOf(ctx: IslandContext, solver: Solver, b?: Backdrop | null): (() => TslNode) | null {
  const E = solver.edges;
  if (ctx.sky.shown === null || !(E.px || E.mx || E.pz || E.mz) || ctx.query.get('openfade') === 'off' || seaIsBox(ctx)) return null;
  const [OX, OZ] = solver.origin;
  const W = solver.nx * solver.dx;
  const D = solver.ny * solver.dx;
  const graze = OPEN_GRAZE.map((a) => Math.sin((a * Math.PI) / 180));
  return () => {
    const p: TslNode = positionWorld.xz;
    let d: TslNode = float(1e6);
    if (E.px) d = min(d, float(OX + W).sub(p.x));
    if (E.mx) d = min(d, p.x.sub(OX));
    if (E.pz) d = min(d, float(OZ + D).sub(p.y));
    if (E.mz) d = min(d, p.y.sub(OZ));
    const down: TslNode = normalize(positionWorld.sub(cameraPosition)).y.negate();
    const t: TslNode = float(1).sub(smoothstep(0, OPEN_FADE, d)).mul(float(1).sub(smoothstep(graze[0], graze[1], down)));
    return b ? t.mul(b.open as unknown as TslNode) : t;
  };
}
