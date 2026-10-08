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
// ?stacks=0 leaves the bake's cores bare; ?stacks=flat draws the stacks in one flat colour (the silhouette check).
// `colliders` (filled at build) and `collidersFor(cut)` (from the survey alone, for a def) are boxes round each
// stack for camera.colliders.
import { BufferAttribute, BufferGeometry, ClippingGroup, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import type { CameraCollider, IslandContext } from '../types';
import * as heath from './heath';
import surveyLookout from './lookout/stacks.json';
import surveyNear from './near/stacks.json';
import { photoCamera } from './stacks/camera';
import { addPiece } from './stacks/blocks';
import { blobSurvey, loftStack, seedOf, type Arrays, type Band, type LoftResult, type StackInput, type Surveyed } from './stacks/loft';
import { groundBounce, loadRockTextures, rockMaterial, surfAlbedo } from './stacks/material';
import photo from './stacks/photo.json';

export { groundBounce } from './stacks/material';

interface Survey { bearings: number; stacks: Surveyed[] }
interface PhotoStack { name: string; key: string; top_m: number; v0: number; left: (number | null)[]; right: (number | null)[]; bands: Band[] }

/** The cover's stacks by the survey's key. */
const BY_KEY = new Map(Object.entries(photo.stacks as Record<string, PhotoStack>).map(([letter, p]) => [p.key, { ...p, letter }]));
/** The survey's low rocks beside B (a lobe of its seaward foot, his cover's S4 ledge) and behind C (an annex): built
 *  as wet broken rock hugging the bake's own shape, part of those stacks' feet. */
const ANNEXES = new Set(['-38.66220,143.09735', '-38.66076,143.09590']);

/** Boxes round each stack of a cut for camera.colliders, from the survey and his tops alone (no mount needed). */
export function collidersFor(cut: 'lookout' | 'near'): CameraCollider[] {
  const s = (cut === 'near' ? surveyNear : surveyLookout) as unknown as Survey;
  return s.stacks.map((t) => {
    const top = BY_KEY.get(t.key)?.top_m ?? t.top_m;
    const r = t.reach_m + 4;
    return { box: [t.x - r, -3, t.z - r, t.x + r, top + 2, t.z + r] as [number, number, number, number, number, number] };
  });
}

/** Boxes round the stacks as built, 1.5 m clear of the rock (filled by build). */
export const colliders: CameraCollider[] = [];
/** What the build measured (window.__stacks on lab pages): the fit's misses, sizes, the time it took. */
export const report: { stacks: Omit<LoftResult, 'green' | 'foot'>[]; ms: number; leftovers: number[][] } = { stacks: [], ms: 0, leftovers: [] };

/** A point inside a closed outline of (x, z) pairs. */
function inFoot(poly: number[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, n = poly.length / 2, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i];
    const zi = poly[2 * i + 1];
    const xj = poly[2 * j];
    const zj = poly[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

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
      if (h > thr && !feet.some((f) => inFoot(f, x, z))) keep[j * n + i] = 1;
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

export async function build(ctx: IslandContext): Promise<void> {
  colliders.length = 0;
  report.stacks = [];
  report.leftovers = [];
  if (!ctx.heightfield || ctx.query.get('stacks') === '0') return;
  const t0 = performance.now();
  const near = ctx.query.get('cut') === 'near';
  const survey = (near ? surveyNear : surveyLookout) as unknown as Survey;
  const meta = ctx.def.heights!.meta;
  const datum = ctx.def.datum ?? meta.sea_level_m ?? 0;
  const cam = photoCamera(meta, datum);
  const sun: [number, number, number] = [ctx.sunDirection.x, ctx.sunDirection.y, ctx.sunDirection.z];
  const tex = await loadRockTextures(ctx);

  const a: Arrays = { pos: [], nor: [], tint: [], shade: [], mark: [], index: [] };
  const green: number[] = [];
  const feet: number[][] = [];
  /**
   * Broken blocks over a foot's ground: on a jittered grid `spacing` apart inside the foot's outline, wherever the
   * bake's ground stands over `above`, each set into it so it stands `rise` metres proud of it (fallen blocks; for a
   * hugged rock, its surface broken into blocks).
   */
  const scatter = (key: string, foot: number[], spacing: number, size: [number, number], rise: [number, number], above: number, within?: (x: number, z: number) => boolean): void => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < foot.length; i += 2) {
      x0 = Math.min(x0, foot[i]); x1 = Math.max(x1, foot[i]);
      z0 = Math.min(z0, foot[i + 1]); z1 = Math.max(z1, foot[i + 1]);
    }
    const s0 = seedOf(key);
    const rnd = (i: number, k: number): number => ((Math.sin(s0 * 0.137 + i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
    let i = 0;
    for (let z = z0; z <= z1; z += spacing) {
      for (let x = x0; x <= x1; x += spacing, i++) {
        const px = x + (rnd(i, 1) - 0.5) * spacing * 0.9;
        const pz = z + (rnd(i, 2) - 0.5) * spacing * 0.9;
        if (!inFoot(foot, px, pz) || (within && !within(px, pz))) continue;
        const g = ctx.heightAt(px, pz);
        if (g < above) continue;
        const hw = size[0] + (size[1] - size[0]) * rnd(i, 3);
        const hh = (rise[0] + (rise[1] - rise[0]) * rnd(i, 4)) / 2 + 0.25;
        const ang = rnd(i, 5) * Math.PI * 2;
        const ax: [number, number] = [Math.cos(ang), Math.sin(ang)];
        const az: [number, number] = [-ax[1], ax[0]];
        addPiece(ctx, { x: px, z: pz, base: g - 0.5, hw, hh, hd: hw * (0.55 + 0.4 * rnd(i, 6)), ax, az, yaw: 0, roll: (rnd(i, 7) - 0.5) * 0.7, bedTilt: (rnd(i, 8) - 0.5) * 0.8, cuts: 2 + Math.floor(rnd(i, 9) * 3), round: 0.15, seed: s0 + i * 31 }, a);
      }
    }
  };
  const add = (inp: StackInput, fit: boolean): void => {
    const r = loftStack(ctx, fit ? cam : null, inp, sun, a);
    const { green: g, foot, ...rest } = r;
    report.stacks.push(rest);
    feet.push(foot);
    for (const v of g) green.push(v);
    const b = r.box;
    colliders.push({ box: [b[0] - 1.5, b[1], b[2] - 1.5, b[3] + 1.5, b[4] + 1.5, b[5] + 1.5] });
    if (inp.hug) scatter(inp.name, foot, 1.9, [0.55, 1.3], [0.5, 1.4], 0.25);
    // blocks fallen from the stack, on its foot's skin in the swash
    else scatter(inp.name + ' fallen', foot, 3.2, [0.4, 1.2], [0.4, 1.3], 0.1, (x, z) => ctx.heightAt(x, z) < 1.2);
  };
  for (const s of survey.stacks) {
    const p = BY_KEY.get(s.key);
    // (the foot's skin covers what the bake has standing out of the still water round each foot)
    if (p) add({ name: p.letter, s, bearings: survey.bearings, top: p.top_m - datum, photo: p, bands: p.bands, fitFrom: 2.0, stopAt: 0.05 }, true);
    else if (ANNEXES.has(s.key)) add({ name: s.key, s, bearings: survey.bearings, top: s.core_top_m + 0.45, bands: [], hug: true, stopAt: 0.05 }, false);
    else add({ name: s.key, s, bearings: survey.bearings, top: s.top_m, bands: [], stopAt: 0.05 }, false);
  }
  // what the bake left standing near the stacks that none of them covers: hugged as low broken rock
  for (const s of survey.stacks) {
    for (const b of leftovers(ctx, s.x, s.z, s.reach_m + 32, feet)) {
      const blob = blobSurvey(ctx, b.x, b.z, `rock ${b.x.toFixed(1)},${b.z.toFixed(1)}`, b.top, 30, 0.5);
      if (!blob) continue;
      report.leftovers.push([+b.x.toFixed(1), +b.z.toFixed(1), +b.top.toFixed(1), +b.area.toFixed(0)]);
      add({ name: blob.key, s: blob, bearings: 96, top: b.top + 0.35, bands: [], hug: true, stopAt: 0.05 }, false);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(a.pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(a.nor), 3));
  geometry.setAttribute('tint', new BufferAttribute(new Float32Array(a.tint), 3));
  geometry.setAttribute('shade', new BufferAttribute(new Float32Array(a.shade), 4));
  geometry.setAttribute('mark', new BufferAttribute(new Float32Array(a.mark), 4));
  geometry.setIndex(new BufferAttribute(new Uint32Array(a.index), 1));
  geometry.computeBoundingSphere();

  // the sea and the surf at each stack's foot light its faces back (the still level; the surf from the foam field)
  const bounce = groundBounce(ctx, { level: ctx.water?.level ?? 0, albedo: surfAlbedo(ctx), reach: 22 });
  // ?stacks=flat: the stacks in one flat colour, for measuring their silhouettes against his from his vantage
  const material = ctx.query.get('stacks') === 'flat' ? new MeshBasicNodeMaterial({ color: 0xff00ff }) : rockMaterial(ctx, tex, { bounce, liveWet: true });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'australia stacks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground;
  mesh.userData.triangles = a.index.length / 3;
  const group = new ClippingGroup();
  group.name = 'australia stacks';
  group.clippingPlanes = ctx.cutPlanes;
  group.add(mesh);
  ctx.world.add(group);
  ctx.shadows.invalidate();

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
      for (let q = 0; q < placed.length && ok; q += 3) if (Math.abs(placed[q + 1] - y) < 2 && Math.hypot(placed[q] - x, placed[q + 2] - z) < 2.4) ok = false;
      if (!ok) continue;
      placed.push(x, y, z);
      const k = rand();
      plant(ctx, [x, y - 0.05, z], room * (0.5 + 0.6 * rand()), k < 0.45 ? 'cushion' : k < 0.75 ? 'mat' : 'dark');
    }
  }
  report.ms = performance.now() - t0;
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __stacks: unknown }).__stacks = report;
}
