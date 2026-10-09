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
  const eHeap: Piece[] = [];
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
        // (E's blocks: thin-bedded, the beds lines across each block; wet and weedy to the swash's reach)
        fine: true,
        ...(b.group === 'E' ? { bedM: 0.42, swash: 1.7, round: 0.08, brown: true } : {}),
        ...o,
      };
    };
    const height = (t: number): number => Math.max(0.4, (t - ground) / 2);
    switch (b.shape) {
      case 'pyramid':
        // the big tilted slab: its beds dip steeply to the left (photo), a ridge to the upper right
        // (deep enough to stand over the mound's ridge behind it)
        pieces.push(mk({ hw, hh: height(top), hd: hw * 0.9, roll: 0.12, bedTilt: 0.62, cuts: 2, round: 0.05, planes: [[-0.62, 0.78, 0, 0.18], [0.55, 0.83, 0.1, 0.22], [0, 0.7, 0.72, 0.3]], yellow: 0.2 }));
        break;
      case 'square block':
        // (his E10: a big block of pale yellow rock, its top rounded off at the edges, its left face shaded)
        // (square to his view, not as deep as wide, its top edges worn off in broad chamfers: a loaf, not a box)
        pieces.push(mk({ hw, hh: height(top), hd: hw * 0.62, yaw: 0.04, roll: -0.05, bedTilt: 0.05, cuts: 1, round: 0.4, yellow: 1.6, planes: [[0, 0.72, -0.69, 0.5], [0, 0.6, 0.8, 0.55], [0.62, 0.78, 0, 0.66], [-0.66, 0.75, 0, 0.6]] }));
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
          pieces.push(mk({ hw: hw * 0.36 * s, hh: height(top) * (0.55 + 0.45 * r(24 + k)), hd: hw * 0.34 * s, roll: (r(28 + k) - 0.5) * 0.8, bedTilt: (r(36 + k) - 0.5) * 0.8, cuts: 3 }, (k / 3 - 0.5) * hw * 1.4, (r(32 + k) - 0.5) * hw * 0.8));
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
        // (E's low ones: slabs and blocks tilted as they fell, awash, not cubes set level on the sand)
        pieces.push(mk({ hw, hh: height(top), hd: hw * (b.shape.includes('slab') ? 0.6 : 0.75), roll: (r(40) - 0.5) * (b.group === 'E' ? 0.8 : 0.25), bedTilt: (r(42) - 0.5) * 0.6, cuts: 2 + Math.floor(r(41) * 2), round: b.shape.includes('slab') ? 0.25 : 0.2 }));
    }
    for (const p of pieces) {
      if (Math.abs(p.x) > W || Math.abs(p.z) > D) continue;
      const box = addPiece(ctx, p, out);
      colliders.push({ box: [box[0] - 0.5, box[1], box[2] - 0.5, box[3] + 0.5, box[4] + 0.5, box[5] + 0.5] });
      if (b.group === 'E') eHeap.push(p);
    }
  }
  // the heap (round three, stacks3b): the bake's mound under E (the survey's heap, 2 to 4.8 m) covered by big broken
  // slabs of thin-bedded rock, each set into the mound and standing a little proud of it, so the heap reads as his and
  // frame 09's: a compact pile of big angular blocks, tilted, at the beach's edge. Only the mound's own cells (ground over
  // 0.8 m, joined to its top) take slabs: the beach crest beside it, at 0.4 to 0.6 m, is left as sand (the hugged skin
  // of rounds one and two ran 30 m along it as a jetty of small blocks).
  if (eHeap.length) {
    let ex = 0;
    let ez = 0;
    for (const p of eHeap) { ex += p.x / eHeap.length; ez += p.z / eHeap.length; }
    const C = 0.5;
    const R = 26;
    const N = Math.ceil((2 * R) / C);
    const g = new Float32Array(N * N);
    let best = -1;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = ex - R + (i + 0.5) * C;
        const z = ez - R + (j + 0.5) * C;
        const h = Math.abs(x) > W || Math.abs(z) > D ? -9 : ctx.heightAt(x, z);
        g[j * N + i] = h;
        if (Math.hypot(x - ex, z - ez) < 14 && (best < 0 || h > g[best])) best = j * N + i;
      }
    }
    // the mound: cells over 0.8 m joined to its top
    const mound = new Uint8Array(N * N);
    const todo = [best];
    mound[best] = 1;
    while (todo.length) {
      const q = todo.pop()!;
      const i = q % N;
      const j = (q - i) / N;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
        const qq = jj * N + ii;
        if (!mound[qq] && g[qq] > 0.8) { mound[qq] = 1; todo.push(qq); }
      }
    }
    const at = (x: number, z: number): number => {
      const i = Math.floor((x - ex + R) / C);
      const j = Math.floor((z - ez + R) / C);
      return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
    };
    const under = (x: number, z: number): boolean => eHeap.some((p) => {
      const dx = x - p.x;
      const dz = z - p.z;
      return Math.abs(dx * p.ax[0] + dz * p.ax[1]) < p.hw * 0.75 && Math.abs(dx * p.az[0] + dz * p.az[1]) < p.hd * 0.75;
    });
    const s0 = seedOf('E heap slabs');
    const r = (k: number, q: number): number => ((Math.sin(s0 * 0.731 + k * 12.9898 + q * 78.233) * 43758.5453) % 1 + 1) % 1;
    const SP = 2.3;
    let k = 0;
    for (let z = ez - R; z <= ez + R; z += SP) {
      for (let x = ex - R; x <= ex + R; x += SP, k++) {
        const px = x + (r(k, 1) - 0.5) * SP * 0.8;
        const pz = z + (r(k, 2) - 0.5) * SP * 0.8;
        const q = at(px, pz);
        if (q < 0 || !mound[q] || under(px, pz)) continue;
        const hw = 1.25 + 1.0 * r(k, 3);
        const hd = hw * (0.7 + 0.5 * r(k, 4));
        const ang = r(k, 5) * Math.PI;
        const ax: [number, number] = [Math.cos(ang), Math.sin(ang)];
        const az: [number, number] = [-ax[1], ax[0]];
        // the mound under its footprint: its highest point (the slab's top stands a little over it) and its lowest
        let hi = -9;
        let lo = 99;
        for (let a = -1; a <= 1; a += 0.5) {
          for (let c = -1; c <= 1; c += 0.5) {
            const hx = px + ax[0] * a * hw * 0.8 + az[0] * c * hd * 0.8;
            const hz = pz + ax[1] * a * hw * 0.8 + az[1] * c * hd * 0.8;
            const h = ctx.heightAt(hx, hz);
            hi = Math.max(hi, h);
            lo = Math.min(lo, h);
          }
        }
        const top = hi + 0.15 + 0.35 * r(k, 6);
        const base = Math.min(lo, level) - 0.5;
        const piece: Piece = { x: px, z: pz, base, hw, hh: Math.max(0.4, (top - base) / 2), hd, ax, az, yaw: 0, roll: (r(k, 7) - 0.5) * 0.7, bedTilt: (r(k, 8) - 0.5) * 0.9, cuts: 3 + Math.floor(r(k, 9) * 2), round: 0.06, seed: s0 + k * 29, bedM: 0.42, swash: 2.4, yellow: 0.15, brown: true };
        const box = addPiece(ctx, piece, out);
        colliders.push({ box: [box[0] - 0.5, box[1], box[2] - 0.5, box[3] + 0.5, box[4] + 0.5, box[5] + 0.5] });
      }
    }
  }
  if (!out.index.length) return null;
  // hard edges where the rock breaks (crease.ts)
  return { mesh: creaseArrays(out), colliders, green: [], stacks: [], leftovers: [] };
}
