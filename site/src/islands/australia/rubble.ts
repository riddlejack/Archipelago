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
// ?rubble=0 leaves them out. `colliders` holds a box round each block (filled at build).
import { BufferAttribute, BufferGeometry, ClippingGroup, Mesh } from 'three/webgpu';
import type { CameraCollider, IslandContext } from '../types';
import { photoCamera, type PhotoCamera } from './stacks/camera';
import { addPiece, scatterBlocks, type Piece } from './stacks/blocks';
import { blobSurvey, lateral, loftStack, seedOf, type Arrays } from './stacks/loft';
import { groundBounce, loadRockTextures, rockMaterial, surfAlbedo } from './stacks/material';
import photo from './stacks/photo.json';

interface Block { group: string; box: [number, number, number, number]; w: number; h: number; range: number; shape: string; note: string }

export const colliders: CameraCollider[] = [];

/** Where his ray through a photo pixel meets the ground or the sea's still level (first), past the clifftop. */
function cast(ctx: IslandContext, cam: PhotoCamera, u: number, v: number, level: number): [number, number, number] | null {
  const d = cam.ray(u, v);
  const e = cam.eye;
  const at = (t: number): number => {
    const x = e[0] + d[0] * t;
    const z = e[2] + d[2] * t;
    return e[1] + d[1] * t - Math.max(ctx.heightAt(x, z), level);
  };
  let prev = 60;
  for (let t = 60; t < 1500; t += 0.25) {
    if (at(t) <= 0) {
      let lo = prev;
      let hi = t;
      for (let i = 0; i < 30; i++) {
        const m = (lo + hi) / 2;
        if (at(m) <= 0) hi = m;
        else lo = m;
      }
      return [e[0] + d[0] * hi, e[1] + d[1] * hi, e[2] + d[2] * hi];
    }
    prev = t;
  }
  return null;
}

export async function build(ctx: IslandContext): Promise<void> {
  colliders.length = 0;
  if (!ctx.heightfield || ctx.query.get('rubble') === '0') return;
  const meta = ctx.def.heights!.meta;
  const datum = ctx.def.datum ?? meta.sea_level_m ?? 0;
  const cam = photoCamera(meta, datum);
  const level = ctx.water?.level ?? 0;
  const W = ctx.slab.width / 2 - 1;
  const D = ctx.slab.depth / 2 - 1;
  const out: Arrays = { pos: [], nor: [], tint: [], shade: [], mark: [], index: [] };
  const blocks = photo.blocks as unknown as Record<string, Block>;
  const eHeap: [number, number][] = [];
  for (const [id, b] of Object.entries(blocks)) {
    // S4 is B's own wave-cut ledge, built with the stacks
    if (id === 'S4') continue;
    const [u0, v0, u1, v1] = b.box;
    const hit = cast(ctx, cam, (u0 + u1) / 2, v1, level);
    if (!hit) continue;
    const ax = lateral(cam, hit[0], hit[2]);
    const az: [number, number] = [ax[1], -ax[0]];
    // `az` must point away from him
    if ((hit[0] - cam.eye[0]) * az[0] + (hit[2] - cam.eye[2]) * az[1] < 0) { az[0] = -az[0]; az[1] = -az[1]; }
    const seed = seedOf(id) * 7 + 3;
    const r = (k: number): number => ((Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
    const hw = b.w / 2;
    const top = b.h - datum + level * 0;
    const ground = Math.min(hit[1], level) - 0.6;
    const pieces: Piece[] = [];
    const mk = (o: Partial<Piece> & { hw: number; hh: number; hd: number }, dx = 0, dz = 0): Piece => {
      const back = o.hd;
      return {
        x: hit[0] + ax[0] * dx + az[0] * (back + dz),
        z: hit[2] + ax[1] * dx + az[1] * (back + dz),
        base: ground,
        ax,
        az,
        yaw: (r(1) - 0.5) * 0.5,
        roll: 0,
        bedTilt: (r(2) - 0.5) * 0.3,
        cuts: 2 + Math.floor(r(3) * 3),
        round: 0.18,
        seed: seed + pieces.length * 13,
        ...o,
      };
    };
    const height = (t: number): number => Math.max(0.4, (t - ground) / 2);
    switch (b.shape) {
      case 'pyramid':
        // the big tilted slab: its beds dip steeply to the left (photo), a ridge to the upper right
        pieces.push(mk({ hw, hh: height(top), hd: hw * 0.75, roll: 0.12, bedTilt: 0.62, cuts: 2, planes: [[-0.62, 0.78, 0, 0.18], [0.55, 0.83, 0.1, 0.22], [0, 0.7, 0.72, 0.3]], yellow: 0.2 }));
        break;
      case 'square block':
        pieces.push(mk({ hw, hh: height(top), hd: hw * 0.7, yaw: 0.15, roll: -0.03, bedTilt: 0.03, cuts: 1, round: 0.08, yellow: 0.8 }));
        break;
      case 'wedge':
        pieces.push(mk({ hw, hh: height(top), hd: hw * 0.8, roll: (r(4) - 0.5) * 0.5, cuts: 2, planes: [[r(5) < 0.5 ? -0.7 : 0.7, 0.7, 0.1, 0.15]] }));
        break;
      case 'slabs':
        for (let k = 0; k < 3; k++) pieces.push(mk({ hw: 0.35 + 0.15 * r(6 + k), hh: height(top) * (0.7 + 0.3 * r(9 + k)), hd: 1.2 + 0.6 * r(12 + k), roll: -0.35 - 0.3 * r(15 + k), cuts: 2, round: 0.12 }, (k - 1) * 0.6, (r(18 + k) - 0.5) * 1.5));
        break;
      case 'rubble':
        for (let k = 0; k < 4; k++) {
          const s = 0.55 + 0.45 * r(20 + k);
          pieces.push(mk({ hw: hw * 0.32 * s, hh: height(top) * (0.55 + 0.45 * r(24 + k)), hd: hw * 0.3 * s, roll: (r(28 + k) - 0.5) * 0.6, cuts: 3 }, (k / 3 - 0.5) * hw * 1.4, (r(32 + k) - 0.5) * hw * 0.8));
        }
        break;
      case 'pinnacle':
        pieces.push(mk({ hw: hw * 0.8, hh: height(top), hd: hw * 0.8, roll: 0.1, cuts: 3, round: 0.2 }));
        break;
      case 'long low reef with a knob': {
        // the reef awash in broken flat slabs along its length, the knob at its right (east) end a broken pyramid
        for (let k = 0; k < 7; k++) {
          const f = (k + 0.5) / 7;
          pieces.push(mk({ hw: hw / 3.6 + 0.5 * r(50 + k), hh: height(0.7 + 0.8 * r(55 + k)), hd: 1.3 + 1.4 * r(60 + k), yaw: (r(75 + k) - 0.5) * 0.9, roll: (r(65 + k) - 0.5) * 0.3, bedTilt: 0.1, cuts: 4, round: 0.35 }, -hw + 2 * hw * f - 1.2, (r(70 + k) - 0.5) * 2.4));
        }
        pieces.push(mk({ hw: 2.1, hh: height(top), hd: 1.9, roll: -0.08, cuts: 3, round: 0.3, planes: [[-0.75, 0.66, 0, 0.1], [0.6, 0.8, 0.2, 0.25]] }, hw - 2.6, 0.3));
        break;
      }
      case 'low reef':
        pieces.push(mk({ hw, hh: height(top), hd: 1.5, cuts: 3, round: 0.35, planes: [[0, 1, 0, 0.6]] }));
        break;
      case 'boulders':
        pieces.push(mk({ hw: hw * 0.45, hh: height(top), hd: hw * 0.45, cuts: 2, round: 0.35 }, -hw * 0.45));
        pieces.push(mk({ hw: hw * 0.35, hh: height(top) * 0.75, hd: hw * 0.4, cuts: 2, round: 0.35 }, hw * 0.5, 0.4));
        break;
      default:
        // low blocks and slabs, flat slabs awash
        pieces.push(mk({ hw, hh: height(top), hd: hw * (b.shape.includes('slab') ? 0.6 : 0.75), roll: (r(40) - 0.5) * 0.25, cuts: 2 + Math.floor(r(41) * 2), round: b.shape.includes('slab') ? 0.25 : 0.2 }));
    }
    for (const p of pieces) {
      if (Math.abs(p.x) > W || Math.abs(p.z) > D) continue;
      const box = addPiece(ctx, p, out);
      colliders.push({ box: [box[0] - 0.5, box[1], box[2] - 0.5, box[3] + 0.5, box[4] + 0.5, box[5] + 0.5] });
      if (b.group === 'E') eHeap.push([p.x, p.z]);
    }
  }
  // the heap itself, as the survey measured it under the blocks: a low wet platform of broken rock over the bake's
  // ground (frame 09: 'a low wet platform joining them at low water'), so none of it reads as sand
  if (eHeap.length) {
    let ex = 0;
    let ez = 0;
    for (const [x, z] of eHeap) { ex += x / eHeap.length; ez += z / eHeap.length; }
    let top = -Infinity;
    let tx = ex;
    let tz = ez;
    for (let dz = -18; dz <= 18; dz += 1) {
      for (let dx = -18; dx <= 18; dx += 1) {
        const g = ctx.heightAt(ex + dx, ez + dz);
        if (g > top) { top = g; tx = ex + dx; tz = ez + dz; }
      }
    }
    const blob = blobSurvey(ctx, tx, tz, 'E heap', top, 32, 0.5);
    if (blob) {
      const sun: [number, number, number] = [ctx.sunDirection.x, ctx.sunDirection.y, ctx.sunDirection.z];
      const r = loftStack(ctx, null, { name: 'E heap', s: blob, bearings: 96, top: top + 0.3, bands: [], hug: true, stopAt: 0.05, coarse: 1.4 }, sun, out);
      // its surface broken into the smaller pieces frame 09 shows between the big ones
      scatterBlocks(ctx, seedOf('E heap pieces'), r.foot, 1.6, [0.35, 1.0], [0.4, 1.2], 0.15, out);
      const b = r.box;
      colliders.push({ box: [b[0] - 0.5, b[1], b[2] - 0.5, b[3] + 0.5, b[4] + 0.5, b[5] + 0.5] });
    }
  }
  // the smaller pieces between the big ones, and over the heap's own ground where it stands out of the water
  if (eHeap.length) {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of eHeap) { cx += x / eHeap.length; cz += z / eHeap.length; }
    let reach = 0;
    for (const [x, z] of eHeap) reach = Math.max(reach, Math.hypot(x - cx, z - cz));
    const s0 = seedOf('E heap');
    let made = 0;
    for (let k = 0; k < 400 && made < 26; k++) {
      const a = ((Math.sin(s0 + k * 3.1) * 43758.5453) % 1 + 1) % 1;
      const b = ((Math.sin(s0 + k * 7.7) * 12345.6789) % 1 + 1) % 1;
      const ang = a * Math.PI * 2;
      const rr = Math.sqrt(b) * (reach + 4);
      const x = cx + Math.cos(ang) * rr;
      const z = cz + Math.sin(ang) * rr;
      const g = ctx.heightAt(x, z);
      if (g < -0.6) continue;
      const size = 0.35 + 0.9 * (((Math.sin(s0 + k * 1.3) * 9973.1) % 1 + 1) % 1);
      const ax: [number, number] = [Math.cos(ang * 3), Math.sin(ang * 3)];
      const az: [number, number] = [-ax[1], ax[0]];
      const box = addPiece(ctx, { x, z, base: Math.max(g, level - 0.3) - size * 0.45, hw: size, hh: size * (0.4 + 0.3 * b), hd: size * (0.6 + 0.4 * a), ax, az, yaw: 0, roll: (a - 0.5) * 0.6, bedTilt: (b - 0.5), cuts: 3, round: 0.25, seed: s0 + k * 17 }, out);
      void box;
      made++;
    }
  }
  if (!out.index.length) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(out.pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(out.nor), 3));
  geometry.setAttribute('tint', new BufferAttribute(new Float32Array(out.tint), 3));
  geometry.setAttribute('shade', new BufferAttribute(new Float32Array(out.shade), 4));
  geometry.setAttribute('mark', new BufferAttribute(new Float32Array(out.mark), 4));
  geometry.setIndex(new BufferAttribute(new Uint32Array(out.index), 1));
  geometry.computeBoundingSphere();
  const tex = await loadRockTextures(ctx);
  const bounce = groundBounce(ctx, { level, albedo: surfAlbedo(ctx), reach: 10 });
  const mesh = new Mesh(geometry, rockMaterial(ctx, tex, { bounce, liveWet: true }));
  mesh.name = 'australia rubble';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground;
  mesh.userData.triangles = out.index.length / 3;
  const group = new ClippingGroup();
  group.name = 'australia rubble';
  group.clippingPlanes = ctx.cutPlanes;
  group.add(mesh);
  ctx.world.add(group);
  ctx.shadows.invalidate();
}
