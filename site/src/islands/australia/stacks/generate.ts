// What stacks.ts and rubble.ts draw, as plain buffers: the stacks lofted on his silhouettes (loft.ts), the blocks
// at their feet and E's rubble (blocks.ts), creased where the rock breaks (crease.ts), with the camera's boxes, the
// places green may sit and the fit's report. Seeded and pure (no three object, no GPU, nothing of the page): the
// mount runs it only when the bake is missing or stale (stacks/bake.ts), and the bake runs this very code under node
// (pipeline/australia_rock/bake_stacks.mjs). The context it reads: the heightfield (heightAt, minY), the slab's
// size, the def's heights meta and datum, the sea's still level, the sun's direction and the query's `cut`.
import type { CameraCollider, IslandContext } from '../../types';
import surveyLookout from '../lookout/stacks.json';
import surveyNear from '../near/stacks.json';
import { photoCamera, type PhotoCamera } from './camera';
import { addPiece, inOutline, scatterBlocks, type Piece } from './blocks';
import { creaseArrays, type Creased } from './crease';
import { blobSurvey, lateral, loftStack, seedOf, type Arrays, type Band, type LoftResult, type Surveyed } from './loft';
import photo from './photo.json';

export interface Survey { bearings: number; stacks: Surveyed[] }
export interface PhotoStack { name: string; key: string; top_m: number; v0: number; left: (number | null)[]; right: (number | null)[]; bands: Band[] }
type Box = [number, number, number, number, number, number];

/** One mesh's worth: the creased buffers, the camera's boxes, where green may sit (x, y, z, room), the fit's report. */
export interface Part {
  mesh: Creased;
  colliders: CameraCollider[];
  green: number[];
  stacks: Omit<LoftResult, 'green' | 'foot'>[];
  leftovers: number[][];
}

/** The cover's stacks by the survey's key. */
export const BY_KEY = new Map(Object.entries(photo.stacks as Record<string, PhotoStack>).map(([letter, p]) => [p.key, { ...p, letter }]));
/** The survey's low rocks beside B (a lobe of its seaward foot, his cover's S4 ledge) and behind C (an annex): built
 *  as wet broken rock hugging the bake's own shape, part of those stacks' feet. */
const ANNEXES = new Set(['-38.66220,143.09735', '-38.66076,143.09590']);

export const surveyOf = (cut: string | null): Survey => (cut === 'near' ? surveyNear : surveyLookout) as unknown as Survey;

const empty = (): Arrays => ({ pos: [], nor: [], tint: [], shade: [], mark: [], index: [] });
const datumOf = (ctx: IslandContext): number => ctx.def.datum ?? ctx.def.heights!.meta.sea_level_m ?? 0;
const sunOf = (ctx: IslandContext): [number, number, number] => [ctx.sunDirection.x, ctx.sunDirection.y, ctx.sunDirection.z];

/**
 * Rock the bake left standing out of the water near a stack that no stack's mesh covers (a sliver beside A, a knob of
 * a skirt): ground over `thr` metres within `r` of (x, z), in pieces that do not reach the window's edge (so not the
 * beach or the mainland). Each piece: its middle, its highest ground, its area.
 */
function leftovers(ctx: IslandContext, x0: number, z0: number, r: number, feet: number[][], thr = 0.6): { x: number; z: number; top: number; area: number }[] {
  const c = 0.5;
  const n = Math.ceil((2 * r) / c);
  const g = new Float32Array(n * n);
  const keep = new Uint8Array(n * n);
  const W = ctx.slab.width / 2;
  const D = ctx.slab.depth / 2;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 - r + (i + 0.5) * c;
      const z = z0 - r + (j + 0.5) * c;
      if (Math.abs(x) > W || Math.abs(z) > D) continue;
      const h = ctx.heightAt(x, z);
      g[j * n + i] = h;
      if (h > thr && !feet.some((f) => inOutline(f, x, z))) keep[j * n + i] = 1;
    }
  }
  const seen = new Uint8Array(n * n);
  const out: { x: number; z: number; top: number; area: number }[] = [];
  for (let k = 0; k < n * n; k++) {
    if (!keep[k] || seen[k]) continue;
    const stack = [k];
    seen[k] = 1;
    let edge = false;
    let sx = 0;
    let sz = 0;
    let cnt = 0;
    let top = -Infinity;
    while (stack.length) {
      const q = stack.pop()!;
      const i = q % n;
      const j = (q - i) / n;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) edge = true;
      sx += i;
      sz += j;
      cnt++;
      top = Math.max(top, g[q]);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const qq = jj * n + ii;
        if (keep[qq] && !seen[qq]) { seen[qq] = 1; stack.push(qq); }
      }
    }
    const area = cnt * c * c;
    // (the beach and the sand bars are big; a sliver or a knob is small)
    if (edge || area < 4 || area > 250 || top < thr + 0.25) continue;
    out.push({ x: x0 - r + (sx / cnt + 0.5) * c, z: z0 - r + (sz / cnt + 0.5) * c, top, area });
  }
  return out;
}

/** The stacks of the cut (stacks.ts's head says what is measured). `flat`: his four alone (the silhouette check). */
export function generateStacks(ctx: IslandContext, flat = false): Part {
  const survey = surveyOf(ctx.query.get('cut'));
  const datum = datumOf(ctx);
  const cam = photoCamera(ctx.def.heights!.meta, datum);
  const sun = sunOf(ctx);
  const a = empty();
  const part: Part = { mesh: null as unknown as Creased, colliders: [], green: [], stacks: [], leftovers: [] };
  const feet: number[][] = [];
  const add = (inp: Parameters<typeof loftStack>[2], fit: boolean): void => {
    const r = loftStack(ctx, fit ? cam : null, inp, sun, a);
    const { green: g, foot, ...rest } = r;
    part.stacks.push(rest);
    feet.push(foot);
    for (const v of g) part.green.push(v);
    const b = r.box;
    part.colliders.push({ box: [b[0] - 1.5, b[1], b[2] - 1.5, b[3] + 1.5, b[4] + 1.5, b[5] + 1.5] });
    if (flat) return;
    // no collar of boulders round a foot: his stacks rise straight out of the surf on a narrow dark wet apron, and
    // fallen blocks lie only where his photograph shows them (a few at B's foot and by D); a low hugged rock is broken
    // by its own blocky skin (loft.ts), with a few loose pieces on it
    if (inp.hug) scatterBlocks(ctx, seedOf(inp.name), foot, 4.2, [0.5, 1.1], [0.4, 0.9], 0.4, a);
    else if (inp.name === 'B' || inp.name === 'D') scatterBlocks(ctx, seedOf(inp.name + ' fallen'), foot, 4.5, [0.4, 1.0], [0.4, 1.0], 0.1, a, (x, z) => ctx.heightAt(x, z) < 0.9);
  };
  for (const s of survey.stacks) {
    const p = BY_KEY.get(s.key);
    // (the foot's skin covers what the bake has standing out of the still water round each foot)
    if (flat && !p) continue;
    // (B's sea cave at its right foot: bands.json, 'cave mouth about 11 m wide, 5-7 m high'; its middle where
    // colours.json boxes the notch's dark interior, u 1295)
    if (p) add({ name: p.letter, s, bearings: survey.bearings, top: p.top_m - datum, photo: p, bands: p.bands, fitFrom: 2.0, stopAt: 0.05, cave: p.letter === 'B' ? { u: 1295, halfWidth: 5.5, height: 6.2 } : undefined }, true);
    else if (ANNEXES.has(s.key)) add({ name: s.key, s, bearings: survey.bearings, top: s.core_top_m + 0.45, bands: [], hug: true, stopAt: 0.05, coarse: 1.4 }, false);
    else add({ name: s.key, s, bearings: survey.bearings, top: s.top_m, bands: [], stopAt: 0.05, coarse: 1.6 }, false);
  }
  // what the bake left standing near the stacks that none of them covers: hugged as low broken rock
  for (const s of flat ? [] : survey.stacks) {
    for (const b of leftovers(ctx, s.x, s.z, s.reach_m + 32, feet)) {
      const blob = blobSurvey(ctx, b.x, b.z, `rock ${b.x.toFixed(1)},${b.z.toFixed(1)}`, b.top, 30, 0.5);
      if (!blob) continue;
      part.leftovers.push([+b.x.toFixed(1), +b.z.toFixed(1), +b.top.toFixed(1), +b.area.toFixed(0)]);
      add({ name: blob.key, s: blob, bearings: 96, top: b.top + 0.35, bands: [], hug: true, stopAt: 0.05, coarse: 1.4 }, false);
    }
  }
  // hard edges where the rock breaks (crease.ts)
  part.mesh = creaseArrays(a);
  return part;
}

interface Block { group: string; box: [number, number, number, number]; w: number; h: number; range: number; shape: string; note: string }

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

/** The rubble (rubble.ts's head says what is measured): E's blocks and heap, F, the small rocks. Null if none. */
export function generateRubble(ctx: IslandContext): Part | null {
  const meta = ctx.def.heights!.meta;
  const datum = datumOf(ctx);
  const cam = photoCamera(meta, datum);
  const level = ctx.water?.level ?? 0;
  const W = ctx.slab.width / 2 - 1;
  const D = ctx.slab.depth / 2 - 1;
  const out = empty();
  const colliders: CameraCollider[] = [];
  const blocks = photo.blocks as unknown as Record<string, Block>;
  const eHeap: [number, number][] = [];
  for (const [id, b] of Object.entries(blocks)) {
    // S4 is B's own wave-cut ledge, built with the stacks
    if (id === 'S4') continue;
    const [u0, v0, u1, v1] = b.box;
    void v0;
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
      const r = loftStack(ctx, null, { name: 'E heap', s: blob, bearings: 96, top: top + 0.3, bands: [], hug: true, stopAt: 0.05, coarse: 1.4 }, sunOf(ctx), out);
      // its surface broken into the smaller pieces frame 09 shows between the big ones
      scatterBlocks(ctx, seedOf('E heap pieces'), r.foot, 1.6, [0.35, 1.0], [0.4, 1.2], 0.15, out);
      const b: Box = r.box;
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
      addPiece(ctx, { x, z, base: Math.max(g, level - 0.3) - size * 0.45, hw: size, hh: size * (0.4 + 0.3 * b), hd: size * (0.6 + 0.4 * a), ax, az, yaw: 0, roll: (a - 0.5) * 0.6, bedTilt: (b - 0.5), cuts: 3, round: 0.25, seed: s0 + k * 17 }, out);
      made++;
    }
  }
  if (!out.index.length) return null;
  // hard edges where the rock breaks (crease.ts)
  return { mesh: creaseArrays(out), colliders, green: [], stacks: [], leftovers: [] };
}
