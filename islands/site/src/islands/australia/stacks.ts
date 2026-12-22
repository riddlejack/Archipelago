// Australia's sea stacks, from his photograph and the survey (round two, item 2 of australia-log.md's plan).
//
// What is measured and what is modelled:
//   - Where each stack stands and its plan at every height: the bake's survey (VCDEM 2021 via pipeline/
//     island_australia.py, stacks.json beside the cut's heights), smoothed over 3 m of height so the sculpt's tiers
//     are gone. Measured, at the survey's 2.5 m grain.
//   - Its silhouette from where he stood: A (the thin one), B (the tall one), C (the wide one) and D (the near
//     rock) are fitted ring by ring to their outlines traced in his cover (pipeline/australia_rock/masks, through
//     stacks/photo.json and his solved camera, stacks/camera.ts), so from his vantage each lies on his within a few
//     pixels at 3,200 px; the tops are his (A 37.3 m, B 53.1 m, C 56.9 m, D 14.0 m), not the survey's, which are 1 to
//     2 m low. Measured. Where the bake's core stands outside his outline (A's seaward foot 2 to 3.6 m up, D's foot
//     2 to 3 m up, C's crown on the right at 49 to 51 m) the core wins, so the water's obstacle stays inside the rock,
//     and the miss is stated in the log.
//   - The beds: their heights on A, B and C are read off his cover (bands.json: the marker ledge at 19 to 21 m, the
//     waist notch, the plates, the burrowed band, the red-brown cap, the wet foot), and how each bed weathers (a
//     proud ledge, a notch, a flared foot) from bands.json's notes. Measured heights; the depths of ledges and notches
//     on the faces whose edge he could not see are modelled, coming and going round each stack.
//   - The seaward faces no photograph of ours sees, the joints, the scars of fallen blocks, the depth of the cave in
//     B's right foot, and every detail under about a metre: modelled (stacks/loft.ts says how), from the openly
//     licensed close-ups of the same rock (looked at for form only; none of their pixels is used).
//   - Three more rocks of the survey stand in the lookout cut (one behind C, B's seaward foot ledge, one past the
//     vantage out of his frame): modelled on their survey outlines, without a fit.
// The rock's material and the light the sea throws back onto it: stacks/material.ts (groundBounce is shared with
// the cliff). Green on the tops and the ledges: the heath's plantClump, where the heath's module has it.
//
// ?stacks=0 leaves the bake's cores bare; ?stackkit=0 the stacks without the kit's scanned rock (round seven, stacks/kit.ts); ?stacks=flat draws the stacks in one flat colour (the silhouette check).
// `colliders` (filled at build) and `collidersFor(cut)` (from the survey alone, for a def) are boxes round each
// stack for camera.colliders.
// The meshes are made by stacks/generate.ts and baked to a file per cut (stacks/bake.ts says how, and how to remake
// it: node pipeline/australia_rock/bake_stacks.mjs); ?bake=off lofts them live at mount, as before.
import { ClippingGroup, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import type { CameraCollider, IslandContext } from '../types';
import * as heath from './heath';
import { bakedFor } from './stacks/bake';
import { geometryOf } from './stacks/crease';
import { BY_KEY, generateStacks, surveyOf, type Part } from './stacks/generate';
import type { LoftResult } from './stacks/loft';
import { groundBounce, loadRockTextures, rockMaterial, surfAlbedo } from './stacks/material';
import { kitWanted, startKit } from './stacks/kit';

export { groundBounce } from './stacks/material';
export { stackKitReady } from './stacks/kit';

/** Boxes round each stack of a cut for camera.colliders, from the survey and his tops alone (no mount needed). */
export function collidersFor(cut: 'lookout' | 'near'): CameraCollider[] {
  return surveyOf(cut).stacks.map((t) => {
    const top = BY_KEY.get(t.key)?.top_m ?? t.top_m;
    const r = t.reach_m + 4;
    return { box: [t.x - r, -3, t.z - r, t.x + r, top + 2, t.z + r] as [number, number, number, number, number, number] };
  });
}

/** Boxes round the stacks as built, 1.5 m clear of the rock (filled by build). */
export const colliders: CameraCollider[] = [];
/** What the build measured (window.__stacks on lab pages): the fit's misses, sizes, the time it took, whether the
 *  meshes came from the bake. */
export const report: { stacks: Omit<LoftResult, 'green' | 'foot'>[]; ms: number; leftovers: number[][]; baked: boolean; decodeMs: number } = { stacks: [], ms: 0, leftovers: [], baked: false, decodeMs: 0 };

export async function build(ctx: IslandContext): Promise<void> {
  colliders.length = 0;
  report.stacks = [];
  report.leftovers = [];
  report.baked = false;
  if (!ctx.heightfield || ctx.query.get('stacks') === '0') return;
  const t0 = performance.now();
  // ?stacks=flat: his four stacks alone, in one flat colour (the rest is left out so it cannot touch their outlines)
  const flat = ctx.query.get('stacks') === 'flat';
  const texP = loadRockTextures(ctx);
  const baked = flat ? null : await bakedFor(ctx);
  const part: Part = baked ? baked.stacks : generateStacks(ctx, flat);
  report.baked = !!baked;
  report.decodeMs = (baked as { decodeMs?: number } | null)?.decodeMs ?? 0;
  report.stacks = part.stacks;
  report.leftovers = part.leftovers;
  colliders.push(...part.colliders);
  const green = part.green;
  const tex = await texP;
  const geometry = geometryOf(part.mesh);

  // the sea and the surf at each stack's foot light its faces back (the still level; the surf from the foam field)
  const bounce = groundBounce(ctx, { level: ctx.water?.level ?? 0, albedo: surfAlbedo(ctx), reach: 22 });
  // ?stacks=flat: the stacks in one flat colour, for measuring their silhouettes against his from his vantage
  const material = flat ? new MeshBasicNodeMaterial({ color: 0xff00ff }) : rockMaterial(ctx, tex, { bounce, liveWet: true });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'australia stacks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground;
  mesh.userData.triangles = part.mesh.index.length / 3;
  const group = new ClippingGroup();
  group.name = 'australia stacks';
  group.clippingPlanes = ctx.cutPlanes;
  group.add(mesh);
  ctx.world.add(group);
  ctx.shadows.invalidate();
  // (round seven) the kit's scanned rock round the stacks, laid in a worker; the loft sinks behind it and is drawn
  // after it (stacks/kit.ts); ?stackkit=0 the stacks as they were
  if (!flat && kitWanted(ctx)) {
    mesh.renderOrder = ctx.order.ground + 1;
    startKit(ctx, part.mesh, part.stacks, geometry, group);
  }

  // green on the tops and the ledges, through the heath's own plants when its module has them
  const plant = (heath as unknown as Record<string, unknown>)['plant' + 'Clump'] as
    | ((c: IslandContext, p: [number, number, number], size: number, kind: string) => number)
    | undefined;
  if (plant && ctx.query.get('heath') !== '0') {
    const placed: number[] = [];
    let seed = 7;
    const rand = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    for (let i = 0; i < green.length; i += 4) {
      const x = green[i];
      const y = green[i + 1];
      const z = green[i + 2];
      const room = green[i + 3];
      let ok = true;
      // (clumps of different sizes that touch into mats where the green is thick, not beads at one spacing)
      for (let q = 0; q < placed.length && ok; q += 4) if (Math.abs(placed[q + 1] - y) < 2 && Math.hypot(placed[q] - x, placed[q + 2] - z) < 0.75 * (room + placed[q + 3])) ok = false;
      if (!ok) continue;
      placed.push(x, y, z, room);
      const k = rand();
      // his tufts are green and grey-green over the dark crust: few silver cushions
      plant(ctx, [x, y - 0.05, z], room * (0.6 + 0.8 * rand()), k < 0.15 ? 'cushion' : k < 0.6 ? 'mat' : 'dark');
    }
  }
  report.ms = performance.now() - t0;
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __stacks: unknown }).__stacks = report;
}
