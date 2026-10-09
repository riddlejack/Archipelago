// Australia's rubble (round two, item 2 of australia-log.md's plan): the blocks of the stack that fell on 3 July 2005
// at the beach point (E), the long low rock awash mid-frame (F), the small rocks by D, and the low rock between A
// and B, block by block from the rock survey of his cover (pipeline/australia_rock/rubble.py through
// stacks/photo.json).
//
// Where each block is: the ray from where he stood (his solved camera, stacks/camera.ts) through the middle of the
// block's visible base in his cover, run down to the ground of the bake (or the sea's still level, whichever it meets
// first), so its bearing is his photograph's to the pixel and its range is where that ray meets the measured ground
// (the survey keeps E's heap as it was measured in 2007 to 2009; rubble.py's water-level ranges are 0 to 9 m nearer).
// The block stands back from that point by half its depth along the ray. Its width across his view and its height
// above the water are his (rubble.py: pixel extents at that range); its depth along the view, its shape round the
// back, and the twenty smaller pieces between the big ones (frame 09 shows 12 to 16 among them, and a low wet
// platform) are modelled. Shapes as rubble.py names them: E1 the big tilted slab with its beds dipping steeply to
// the left, E10 the square cuboid block with a flat pitted top, wedges, thin slabs, low blocks, an upright piece.
//
// The rock is the stacks' (stacks/material.ts), broken: rounded a little at the edges, then cut by a few planes
// (fresh broken faces), with its own beds tilted as the block fell; wet and dark below the swash, weed and kelp at
// the waterline. E's heap is in the bake's heightfield, so the water meets it; F, S2, S3 and S5 are not (the survey
// has them under 1 m): the water runs through them until the core takes them (a request in the log).
//
// ?rubble=0 leaves them out. `colliders` holds a box round each block (filled at build). The mesh is made by
// stacks/generate.ts (generateRubble) and baked with the stacks' (stacks/bake.ts); ?bake=off makes it live.
import { ClippingGroup, Mesh } from 'three/webgpu';
import type { CameraCollider, IslandContext } from '../types';
import { bakedFor } from './stacks/bake';
import { geometryOf } from './stacks/crease';
import { generateRubble } from './stacks/generate';
import { groundBounce, loadRockTextures, rockMaterial, surfAlbedo } from './stacks/material';

export const colliders: CameraCollider[] = [];

export async function build(ctx: IslandContext): Promise<void> {
  colliders.length = 0;
  if (!ctx.heightfield || ctx.query.get('rubble') === '0') return;
  const texP = loadRockTextures(ctx);
  const baked = await bakedFor(ctx);
  const part = baked ? baked.rubble : generateRubble(ctx);
  if (!part) return;
  colliders.push(...part.colliders);
  const level = ctx.water?.level ?? 0;
  const geometry = geometryOf(part.mesh);
  const tex = await texP;
  const bounce = groundBounce(ctx, { level, albedo: surfAlbedo(ctx), reach: 10 });
  // (the blocks carry their own swash band; the sea's live wetness memory under them blackened every face of a low
  // block in calm water, where his are a lit warm brown: round three, stacks3b)
  const mesh = new Mesh(geometry, rockMaterial(ctx, tex, { bounce, liveWet: false }));
  mesh.name = 'australia rubble';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground;
  mesh.userData.triangles = part.mesh.index.length / 3;
  const group = new ClippingGroup();
  group.name = 'australia rubble';
  group.clippingPlanes = ctx.cutPlanes;
  group.add(mesh);
  ctx.world.add(group);
  ctx.shadows.invalidate();
}
