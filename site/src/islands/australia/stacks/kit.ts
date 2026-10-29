// Round seven: the kit's scanned rock on the sea stacks (Jack's ruling, October 12: kit rock on all cliff walls and stacks). stacks.ts calls startKit() with the loft's buffers once its mesh is made; the laying runs in
// a worker (stacks/kit-worker.ts over stacks/kitlay.ts, whose head says how the rock is bent round each stack) while
// the rest of the island mounts, and def.ts awaits stackKitReady() before the first frame.
//
// What this file does on the main thread: sends the loft's buffers (a copy) and the stacks' centres to the worker;
// when the rock comes back, sinks the loft behind it (its position attribute, in place, before its first upload) and
// draws it after the rock (renderOrder ground + 1, so the loft's dear fragments fail the depth test where the rock
// covers), and makes a mesh per chunk (a stack's girth in sectors of about 28 m) with the material below.
//
// The material (copied from cliff/kit.ts, r6, to share after both land: the scan's normal map on a frame from the
// screen derivatives, its tone about its mean at DETAIL, its occlusion from the normal map's blue): the colour is the
// stacks' own paint at that point of the loft (loft.ts: the bed's colour per height from his cover, the stains, the
// red-brown cap, the wet foot and the weed, the treads' lichen) times the scan's detail; the light is the stacks'
// (stacks/material.ts): the loft's sky share and sun visibility, the sea's and the surf's light thrown back
// (groundBounce over surfAlbedo), wet darker and glossier where the swash and the sea's live memory say so.
//
// Near and far (r7, second pass): by the pixel's footprint on the rock (FAR, 1.2 to 5 cm a pixel) the scan's tone,
// its normal map, its occlusion and the relief's own normals give way to the loft's paint and the loft's own outline's
// normal (kitlay.ts's far normal, its ledges kept), so from the middle distance on the stacks read as the old clean
// plates and the scan shows only where it resolves as stone (S1). Past FAR_M from a stack the stack is the loft alone,
// unsunk (the far level: his vantage and the start view draw nothing of the kit, his outlines exact); the unfitted
// stack at (372, -50), out of his frame, is the loft only. The library's fine level within NEAR, as before.
//
// The switch that does not show (r7, third pass): what the footprint fades to is the loft's own paint read per pixel
// (an atlas per stack over bearing and height, painted by stacks/material.ts's rockPaint: the beds' partings, the
// burrowed band), and over MORPH the rock's vertices run onto the loft's raw outline (15% of the relief kept) while
// the loft comes out from behind it, so at FAR_M the rock and the loft are one surface in one paint (stack C at its
// switch on S2's line: 5.29 levels mean on its pixels, 8.14 before). The paint is the dear part (S2, 120 m: 18.0 ms
// against 13.6 without it, the old stacks about 15.5): the fine level, within NEAR, where the footprint is under the
// paint's start, draws without it (S1 10.4 to 12.2 ms against 17 to 19 with it). Not the pieces' overlaps: the rock's depth drawn
// first, so each pixel is shaded once, gained nothing at S2 (18.4 both, under the lock).
//
// His stone up close (r7 stacks-near): within NEAR_LOOK's distances the cliff's look-3 (cliff/kit.ts LOOK2) on the
// stacks: the scan's tone turned far down and taken about its own blur, its normal map at 0.6, the relief's light
// flattened toward the loft's outline, the loft's own beds (their tone, and soft warm partings at the bases the loft
// marks dark) and a gain toward his buff-cream; the laying shades by the relief without the edges' dive and without
// each piece's lean (the panels: crisp rims and paler windows where the pieces overlap). Past 100 m nothing of it, so
// S2 and the far switch stand. The fine level reads one more texel (the paint atlas's bed coordinate), not the paint.
//
// Lab: window.__stackkit (worker ms, triangles per stack, the silhouettes with ?stackkitsil=1); ?stackkit=0 the
// stacks as before (no kit, no sink); ?rock=old also leaves them as before; ?stackkitdebug=pieces|sil colours the
// pieces or the silhouette press (red) and the cover (green); ?stackkitsink=<m>; ?stackkitlod=0 the library's fine level;
// ?stackkitfar=0 no footprint fade (the first pass), ?stackkitfar=<a>,<b> other bounds; ?stackkitdist=<m> the far level's
// distance; ?stackkit3=0 the second pass (no morph, no paint per pixel), ?stackkitmorph=0|<a>,<b>, ?stackkitpaint=0,
// ?stackkitnear=paint the paint on the fine level too; ?stacknear=0 the stacks up close as before (NEAR_LOOK). __stackkit.drawn: the kit's triangles in the frustum [fine,
// coarse]; .near: the stacks whose rock is drawn.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Frustum, HalfFloatType, LinearFilter, Matrix4, Mesh, MeshStandardNodeMaterial, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector4, type Object3D, type Texture } from 'three/webgpu';
import { atan, attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, distance, dot, float, fwidth, hash, int, inverseSqrt, max, min, mix, modelWorldMatrix, normalize, positionLocal, positionWorld, sin, smoothstep, sqrt, texture, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext } from '../../types';
import { kitAtlases } from '../kit-atlases';
import type { Creased } from './crease';
import { BY_KEY, surveyOf } from './generate';
import { FAR_SINK, MO, type KitChunk, type LayInput, type LayOutput, type StackIn } from './kitlay';
import type { LoftResult } from './loft';
import { uploader } from '../upload';
import { groundBounce, loadRockTextures, rockPaint, surfAlbedo, type RockTextures } from './material';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/kit`;
/** The scan's tone about its mean, kept at this share (cliff/kit.ts's DETAIL). */
const DETAIL = 0.6;
/** The pixel's footprint on the rock (metres a pixel covers, from the screen derivatives) over which the scan's tone,
 *  its normal map and the relief's own normals give way to the beds' colour and the loft's own outline's normal (its
 *  ledges): up close the scanned stone, from the middle distance on (his frame, 120 m out) his clean pale plates. */
const FAR = [0.012, 0.05];
/** How far the loft sinks behind the rock (metres): past the rock's relief behind its sheet (0.9), so the rock's lit
 *  faces stand in front of the shadow's caster and only the deepest cracks show the loft. */
const SINK = 1.3;
/** Stacks shorter than this keep the loft alone (the low hugged rocks, the annexes). */
const MIN_HEIGHT = 10;
/** The far level: past this (metres from a stack's box, HYST more to come back) a stack is the loft alone, unsunk, as
 *  before the kit (his outline exact, nothing of the kit drawn). By then the footprint (FAR) has faded the rock to the
 *  loft's own paint and normal, so the switch moves only the relief's outline (a few decimetres, 1-2 px). */
const FAR_M = 220;
const HYST = 20;
/** (stacks-3) The morph, by the camera's distance to each vertex (metres): from MORPH[0] the kit's rock runs onto the
 *  loft's own outline (relief to FAR_KEEP of itself, kitlay.ts) and the loft comes out from behind it (to FAR_SINK of
 *  its sink), whole by MORPH[1], short of FAR_M, so where the far level swaps the kit for the loft the two are the
 *  same surface in the same paint (the loft's, read per pixel from the paint atlas). Near (S1, 12 m) the full relief. */
const MORPH = [110, 200];
/** The sheet's bearings and height step (kitlay.ts). */
const NB = 512;
const DYS = 0.25;
/** (r7 stacks-near) His stone up close, the cliff's near look (cliff/kit.ts LOOK2, look-3) on the stacks: all of it
 *  within near[0] metres of the eye, none past near[1] (short of MORPH[0]: S2, 120 m out, and the far switch are as
 *  they were). detail and crev: the scan's tone kept about its mean, and its dark side's share (its mean differs
 *  window to window: the pieces' overlaps read as paler panels with crisp outlines at 0.6); nmap: the scan's normal
 *  map's share; flat: the share of the relief's light taken off (the normal toward the loft's outline's, fnor); ao:
 *  the scan's occlusion's share (0.45 before); bed and part: the loft's own beds (the paint atlas's bed coordinate, a
 *  whole number at each bed's base, 0.75 to 2 m apart), each its own tone, and at the bases the loft marks dark
 *  (rockPaint's `marked`) a thin soft warm parting partW[0] to partW[0] + partW[1] of a bed thick, coming and going
 *  round the girth in runs (three to a turn); hp: the scan's tone is taken about its own blur at this mip of the
 *  atlas (about 0.75 m) rather than about the scan's mean, so a window's slow drift does not make a panel; warm: the
 *  gain toward his buff-cream, fitted on the stacks' own paint (the cliff's [1.11, 1.0, 0.94] left them yellow-green:
 *  linear G/R 0.69 and B/R 0.33 at S1 against 011's 0.65 and 0.42; now 0.67 and 0.37 at S1, 0.71 and 0.46 on C at
 *  50 m). With it, kitlay.ts lays the normals without the edges' dive and each piece's lean (LayInput undive,
 *  detilt): the pieces' crisp rims and paler panels were mostly those, not the tone (`?stackundive=0`,
 *  `?stackdetilt=0` leave each out). `?stacknear=0` the state before (the material and the laying);
 *  `?stacknearq=key:value,...` overrides entries for fitting (warm as warm:r:g:b). */
const NEAR_LOOK = { near: [45, 100], hp: 6, detail: 0.14, crev: 0.3, nmap: 0.6, flat: 0.45, ao: 0.3, bed: 0.24, part: 0.55, partW: [0.012, 0.03], warm: [1.11, 0.97, 1.06] };
/** THE DETAIL RUNGS (governor.ts): the distance within which a stack's chunk takes the library's fine level, at rung
 *  0, 1 and 2 (startKit). */
const NEAR_RUNGS = [40, 40, 60];

/**
 * MAX DETAIL (detail.ts): a lab switch's value as the address gives it, or under max detail the value that lifts its
 * limit (the stacks drawn as if the GPU were unlimited), or null. The address naming the switch always wins. Not
 * lifted: the footprint fade (FAR), which is the look of his clean plates from the middle distance and keeps the scan's
 * normal map from shimmering, not a saving (the paint it fades to is the dearer part).
 */
const MAX_SWITCHES = {
  // the library's fine level on every chunk, laid at the mount (a fine chunk is 11 to 13 MB: upload.ts)
  stackkitlod: { value: '0', note: 'the fine level on every chunk, laid at the mount, as ?stackkitlod=0 (was the coarse level, the fine one within 40 m)' },
  stackkitdist: { value: '1e7', note: `the scanned rock on every stack at every distance, as ?stackkitdist=1e7 (was the loft alone past ${FAR_M} m)` },
  stackkitmorph: { value: '0', note: `the rock's full relief at every distance, as ?stackkitmorph=0 (was run onto the loft's outline over ${MORPH[0]} to ${MORPH[1]} m)` },
  // (the paint was left off the fine level for its 3.8 ms; a fine chunk far off needs it, as the footprint fades the scan to it)
  stackkitnear: { value: 'paint', note: "the loft's paint per pixel on the fine level too, as ?stackkitnear=paint (was left off there for its cost)" },
} as const;
function lab(ctx: IslandContext, name: keyof typeof MAX_SWITCHES): string | null {
  return ctx.query.get(name) ?? (ctx.detailMax ? MAX_SWITCHES[name].value : null);
}

export const report: { on: boolean; triangles: number[]; drawn: number[]; near: string[]; fineMs: number; ms: number; fetchMs: number; workerMs: number; applyMs: number; postMs: number; meshes: number; error: string | null; lay: LayOutput['report'] | null } = {
  on: false, triangles: [0, 0], drawn: [0, 0], near: [], fineMs: 0, ms: 0, fetchMs: 0, workerMs: 0, applyMs: 0, postMs: 0, meshes: 0, error: null, lay: null,
};

let pending: Promise<void> = Promise.resolve();
/** Resolves when the stacks' rock is in the world (or given up): def.ts awaits it before the first frame. */
export const stackKitReady = (): Promise<void> => pending;

/** Whether this mount lays the kit on the stacks. */
export const kitWanted = (ctx: IslandContext): boolean => ctx.query.get('stackkit') !== '0' && ctx.query.get('rock') !== 'old' && ctx.query.get('stacks') !== 'flat' && typeof Worker !== 'undefined';

/** Begins the laying; the loft's geometry is sunk in place when the rock arrives. */
export function startKit(ctx: IslandContext, mesh: Creased, stacks: Omit<LoftResult, 'green' | 'foot'>[], loft: BufferGeometry, parent: Object3D): void {
  const t0 = performance.now();
  report.on = true;
  report.error = null;
  const survey = surveyOf(ctx.query.get('cut'));
  const byLetter = new Map([...BY_KEY.values()].map((p) => [p.letter, p.key]));
  const list: StackIn[] = [];
  for (const st of stacks) {
    const key = byLetter.get(st.name) ?? st.name;
    const s = survey.stacks.find((q) => q.key === key);
    if (!s || st.box[4] - (ctx.water?.level ?? 0) < MIN_HEIGHT) continue;
    // the unfitted stack (372, -50), out of his frame, keeps the loft: the far level only
    if (!byLetter.has(st.name)) continue;
    list.push({ name: st.name, x: s.x, z: s.z, box: [...st.box] });
  }
  const datum = ctx.def.datum ?? ctx.def.heights!.meta.sea_level_m ?? 0;
  const input: LayInput = {
    pos: mesh.pos,
    tint: mesh.tint,
    shade: mesh.shade,
    mark: mesh.mark,
    index: mesh.index,
    stacks: list,
    meta: ctx.def.heights!.meta,
    datum,
    level: ctx.water?.level ?? 0,
    seed: Number(ctx.query.get('stackkitseed') ?? 3),
    sink: Number(ctx.query.get('stackkitsink') ?? SINK),
    lod: Number(lab(ctx, 'stackkitlod') ?? 1),
    debug: ctx.query.get('stackkitdebug'),
    sil: ctx.query.get('stackkitsil') === '1',
    undive: ctx.query.get('stacknear') !== '0' && ctx.query.get('stackundive') !== '0',
    detilt: ctx.query.get('stacknear') !== '0' && ctx.query.get('stackdetilt') !== '0',
  };
  // the kit's atlases are the cliff's own textures (kit-atlases.ts: one upload, one copy on the GPU)
  const texP = Promise.all([kitAtlases(ctx), loadRockTextures(ctx)] as const);
  const worker = new Worker(new URL('./kit-worker.ts', import.meta.url), { type: 'module' });
  let disposed = false;
  ctx.onDispose(() => {
    disposed = true;
    worker.terminate();
  });
  const tp = performance.now();
  pending = new Promise<{ ok: boolean; out?: LayOutput; error?: string; fetchMs?: number }>((resolve) => {
    worker.onmessage = (e) => resolve(e.data);
    worker.onerror = (e) => resolve({ ok: false, error: e.message || 'worker error' });
    worker.postMessage({ base: new URL(BASE, location.href).href, input });
  }).then(async (msg) => {
    report.workerMs = performance.now() - tp;
    if (disposed) return;
    if (!msg.ok || !msg.out) {
      report.error = msg.error ?? 'no result';
      console.warn('australia stacks kit: the laying failed, the stacks stay as they were', report.error);
      worker.terminate();
      return;
    }
    const [[diff, nor], rock] = await texP;
    if (disposed) return;
    const ta = performance.now();
    const out = msg.out;
    report.fetchMs = msg.fetchMs ?? 0;
    report.lay = out.report;
    // (stacks-3) the loft sinks behind a stack's rock in the vertex stage, never by rewriting its positions: an
    // attribute (dx, dz, stack + 1) and a switch per stack (on while that stack's rock is drawn), scaled down to
    // FAR_SINK over MORPH; it casts its shadow and takes it from where it stands unsunk, so the shadow map is the
    // same with the kit or without, near or far, and is never redrawn for it
    const sinkA = new Float32Array(loft.getAttribute('position').count * 3);
    for (let i = 0; i < out.sinkIdx.length; i++) {
      const v = out.sinkIdx[i] * 3;
      (sinkA[v] = out.sinkD[i * 2]), (sinkA[v + 1] = out.sinkD[i * 2 + 1]), (sinkA[v + 2] = out.sinkK[i] + 1);
    }
    loft.setAttribute('ksink', new BufferAttribute(sinkA, 3));
    const sunkU = uniformArray(new Array(list.length + 1).fill(0), 'float');
    const loftMesh = parent.children.find((o) => (o as Mesh).geometry === loft) as Mesh | undefined;
    if (loftMesh) {
      const lm = loftMesh.material as MeshStandardNodeMaterial;
      const p0: N = attribute('position', 'vec3');
      const ks: N = attribute('ksink', 'vec3');
      const w0: N = modelWorldMatrix.mul(vec4(p0, 1)).xyz;
      const mo: N = ctx.query.get('stackkit3') === '0' || lab(ctx, 'stackkitmorph') === '0' ? float(0) : smoothstep(MORPH[0], MORPH[1], distance(cameraPosition, w0));
      lm.positionNode = p0.add((vec3 as N)(ks.x, 0, ks.y).mul(sunkU.element(int(ks.z))).mul((mix as N)(float(1), float(FAR_SINK), mo)));
      (lm as unknown as { castShadowPositionNode: unknown }).castShadowPositionNode = p0;
      (lm as unknown as { receivedShadowPositionNode: unknown }).receivedShadowPositionNode = w0;
      lm.needsUpdate = true;
    }
    const sunk = new Uint8Array(list.length);
    const farM = Number(lab(ctx, 'stackkitdist') ?? FAR_M);
    // MAX DETAIL (detail.ts): what MAX_SWITCHES lifted (those the address does not name)
    if (ctx.detailMax) for (const [k, v] of Object.entries(MAX_SWITCHES)) if (!ctx.query.has(k)) ctx.lifted(`australia stacks kit: ${v.note}`);
    const sinkStack = (k: number, on: boolean): void => {
      sunk[k] = on ? 1 : 0;
      (sunkU.array as number[])[k + 1] = on ? 1 : 0;
    };
    // the paint atlas: the loft's tint and bed coordinate (half floats), its sky, sun, pitted and clay (bytes)
    const atlas = (data: Uint16Array | Uint8Array, type: typeof HalfFloatType | typeof UnsignedByteType): DataTexture => {
      const t = new DataTexture(data, out.paint.w, out.paint.h, RGBAFormat, type);
      t.magFilter = t.minFilter = LinearFilter;
      t.generateMipmaps = false;
      t.wrapS = RepeatWrapping;
      t.wrapT = ClampToEdgeWrapping;
      t.colorSpace = NoColorSpace;
      t.needsUpdate = true;
      ctx.onDispose(() => t.dispose());
      return t;
    };
    const paint = {
      a: atlas(out.paint.a, HalfFloatType),
      b: atlas(out.paint.b, UnsignedByteType),
      st: uniformArray(list.map((_, k) => new Vector4(...out.paint.st.slice(k * 4, k * 4 + 4))), 'vec4'),
      h: out.paint.h,
    };
    const material = kitMaterial(ctx, diff, nor, rock, paint);
    ctx.onDispose(() => material.dispose());
    // the fine level (within NEAR) without the loft's paint per pixel: there the footprint is under FAR's start on
    // all but grazing pixels, so the paint's two dozen texture reads bought nothing and cost 3.8 ms at S1 (pairs under
    // the lock, 1 Chrome: 17.1 against the old stacks' 13.3). ?stackkitnear=paint keeps it on the fine level.
    const materialNear = lab(ctx, 'stackkitnear') === 'paint' ? material : kitMaterial(ctx, diff, nor, rock, paint, true);
    if (materialNear !== material) ctx.onDispose(() => materialNear.dispose());
    const make = (c: KitChunk): Mesh => {
      const m = new Mesh(geometryOf(c), c.level === 0 ? materialNear : material);
      m.name = `australia stacks kit ${c.stack} ${c.sec} L${c.level}`;
      // the rock does not cast: the loft behind it casts the stack's shadow
      m.castShadow = false;
      m.receiveShadow = true;
      m.renderOrder = ctx.order.ground;
      m.userData.triangles = c.tris;
      parent.add(m);
      return m;
    };
    interface Live { k: number; sec: number; box: number[]; mesh: [Mesh | null, Mesh]; shown: number; queued: boolean }
    const live: Live[] = out.chunks.map((c) => ({ k: c.k, sec: c.sec, box: c.box, mesh: [null, make(c)], shown: 1, queued: false }));
    // Buffers made ahead of the first draw (upload.ts; r7-flight): a stack's coarse chunks (2.3 to 3.7 MB each, five or
    // six a stack shown in one frame) once the eye is within AHEAD_COARSE of the far level's switch, so they are made
    // over the frames of the approach; a fine chunk (11 to 13 MB) as soon as the worker hands it back, shown only once
    // made (the coarse one meanwhile). The coarse ones are not held back: the loft sinks behind them at the switch.
    const up = uploader(ctx);
    const AHEAD_COARSE = 150;
    // Both materials are first drawn when the eye comes within FAR_M (the coarse) and NEAR (the fine): at the reveal
    // (the start view, his vantage) every chunk is hidden, so one coarse chunk and a stand-in for the fine material
    // on its geometry are shown for the reveal's compile, and their pipelines are made then and not mid-flight
    // (types.ts, forCompile; without it the first approach made the coarse one in flight)
    if (live.length) {
      const coarse = live[0].mesh[1];
      let pre: Mesh | null = null;
      if (materialNear !== material) {
        pre = new Mesh(coarse.geometry, materialNear);
        pre.name = 'australia stacks kit (fine material, compile only)';
        pre.visible = false;
        pre.castShadow = false;
        pre.receiveShadow = true;
        pre.renderOrder = ctx.order.ground;
        parent.add(pre);
      }
      ctx.forCompile(() => {
        const was = coarse.visible;
        coarse.visible = true;
        if (pre) pre.visible = true;
        return () => {
          coarse.visible = was;
          if (pre) pre.visible = false;
        };
      });
    }
    const frustum = new Frustum();
    const pv = new Matrix4();
    ctx.onDispose(() => {
      for (const L of live) for (const m of L.mesh) m?.geometry.dispose();
    });
    // the fine level (the library's level 0, about four times the triangles) within NEAR of the camera: one chunk at
    // a time asked of the worker AHEAD metres before it is wanted, shown once it is whole, let go past `drop`
    const NEAR = 40;
    const AHEAD = 30;
    // THE DETAIL RUNGS (governor.ts): at 2 the fine level within 60 m (NEAR_RUNGS; was 40, and at 0 and 1), taken up a
    // chunk at a time as the eye's approach does. Its material is still the right one there: the pixel's footprint at
    // 60 m of his window (1.4 cm on a face seen square) is all but at FAR's start (1.2 cm), so the paint it leaves out
    // is about 1% of the pixel; the coarse level's 5 cm error there is 3.5 px. Not under max detail (every chunk fine
    // at the mount).
    let fineAt = NEAR;
    let drop = NEAR + AHEAD + 25;
    const gov = ctx.governor;
    if (!ctx.detailMax && gov && typeof gov.onDetail === 'function') {
      const rung = (level: number): void => {
        fineAt = NEAR_RUNGS[Math.min(NEAR_RUNGS.length - 1, Math.max(0, level))];
        drop = fineAt + AHEAD + 25;
      };
      rung(gov.detail);
      ctx.onDispose(
        gov.onDetail((level) => {
          rung(level);
          ctx.requestFrame();
        }),
      );
    }
    let asked: Live | null = null;
    const failed = new Set<Live>();
    // MAX DETAIL (detail.ts): a fine level being laid in the worker, and the fine meshes not yet up (ctx.pending; none
    // with the fine level laid at the mount)
    if (ctx.detailMax) ctx.onDispose(ctx.pending(() => (asked ? 1 : 0) + live.filter((L) => L.mesh[0] && !up.ready(L.mesh[0])).length));
    worker.onmessage = (e) => {
      const d = e.data as { ok: boolean; fine?: [number, number]; chunk?: KitChunk | null; ms?: number };
      const L = asked;
      asked = null;
      if (disposed || !L) return;
      if (!d.ok || !d.chunk) {
        failed.add(L);
        return;
      }
      report.fineMs = Math.max(report.fineMs, d.ms ?? 0);
      const m = make(d.chunk);
      m.visible = false;
      L.mesh[0] = m;
      up.queue(m);
      ctx.requestFrame();
    };
    const dist = (b: number[], x: number, y: number, z: number): number =>
      Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - y, 0, y - b[4]), Math.max(b[2] - z, 0, z - b[5]));
    const step = (): void => {
      const c = ctx.camera.position;
      for (let k = 0; k < list.length; k++) {
        const d = dist(list[k].box, c.x, c.y, c.z);
        const want = d < farM + (sunk[k] ? HYST : 0);
        if (want !== (sunk[k] === 1)) sinkStack(k, want);
      }
      for (const L of live) {
        if (L.queued || dist(L.box, c.x, c.y, c.z) > farM + AHEAD_COARSE) continue;
        L.queued = true;
        up.queue(L.mesh[1]);
      }
      // (MAX DETAIL: with the fine level laid at the mount every chunk already is it; none is asked for again)
      if (!asked && !(ctx.detailMax && input.lod === 0)) {
        let near: Live | null = null;
        let nd = fineAt + AHEAD;
        for (const L of live) {
          const d = dist(L.box, c.x, c.y, c.z);
          if (d < nd && sunk[L.k] && !L.mesh[0] && !failed.has(L)) (nd = d), (near = L);
        }
        if (near) {
          asked = near;
          worker.postMessage({ fine: [near.k, near.sec] });
        }
      }
      const tris = [0, 0];
      const drawn = [0, 0];
      ctx.camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse));
      for (const L of live) {
        const d = dist(L.box, c.x, c.y, c.z);
        const want: number = !sunk[L.k] ? -1 : d < fineAt && L.mesh[0] && up.ready(L.mesh[0]) ? 0 : 1;
        if (want !== L.shown) {
          if (L.shown >= 0) L.mesh[L.shown]!.visible = false;
          if (want >= 0) L.mesh[want]!.visible = true;
          L.shown = want;
        }
        if (L.mesh[0] && L.shown !== 0 && d > drop) {
          parent.remove(L.mesh[0]);
          L.mesh[0].geometry.dispose();
          L.mesh[0] = null;
        }
        if (L.shown < 0) continue;
        const m = L.mesh[L.shown]!;
        tris[L.shown] += m.userData.triangles as number;
        if (frustum.intersectsObject(m)) drawn[L.shown] += m.userData.triangles as number;
      }
      report.triangles = tris;
      report.drawn = drawn;
      report.near = list.filter((_, k) => sunk[k]).map((q) => q.name);
    };
    step();
    ctx.onFrame(step);
    report.meshes = out.chunks.length;
    report.applyMs = performance.now() - ta;
    report.ms = performance.now() - t0;
  });
  report.postMs = performance.now() - tp;
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __stackkit: unknown }).__stackkit = report;
}

function geometryOf(c: KitChunk): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(c.pos, 3));
  g.setAttribute('kmo', new BufferAttribute(c.kmo, 4, true));
  g.setAttribute('normal', new BufferAttribute(c.nor, 3, true));
  g.setAttribute('fnor', new BufferAttribute(c.fnor, 3, true));
  g.setAttribute('uv', new BufferAttribute(c.uv, 2, true));
  g.setAttribute('kcol', new BufferAttribute(c.col, 4, true));
  g.setAttribute('klit', new BufferAttribute(c.lit, 4, true));
  g.setIndex(new BufferAttribute(c.index, 1));
  g.boundingBox = null;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

interface Paint { a: Texture; b: Texture; st: N; h: number }

/** (r7 stacks-near) NEAR_LOOK with `?stacknearq=key:value,...` over it; null under `?stacknear=0`. */
function nearLookOf(ctx: IslandContext): typeof NEAR_LOOK | null {
  if (ctx.query.get('stacknear') === '0') return null;
  const L = JSON.parse(JSON.stringify(NEAR_LOOK)) as typeof NEAR_LOOK;
  for (const e of (ctx.query.get('stacknearq') ?? '').split(',')) {
    const [k, ...v] = e.split(':');
    if (!(k in L) || !v.length) continue;
    const r = L as unknown as Record<string, number | number[]>;
    r[k] = Array.isArray(r[k]) ? v.map(Number) : Number(v[0]);
  }
  return L;
}

/** The rock's vertex in the morph to the far shape (stacks-3), or null with ?stackkitmorph=0 or ?stackkit3=0. */
function morphPosition(ctx: IslandContext): N | null {
  const morphQ = ctx.query.get('stackkit3') === '0' ? '0' : lab(ctx, 'stackkitmorph');
  if (morphQ === '0') return null;
  const mR = morphQ ? morphQ.split(',').map(Number) : MORPH;
  const p0: N = attribute('position', 'vec3');
  const mo: N = smoothstep(mR[0], mR[1], distance(cameraPosition, modelWorldMatrix.mul(vec4(p0, 1)).xyz));
  return p0.add(attribute('kmo', 'vec4').xyz.mul(MO).mul(mo));
}

function kitMaterial(ctx: IslandContext, diff: Texture, nor: Texture, rock: RockTextures, paint: Paint, near = false): MeshStandardNodeMaterial {
  const debug = ctx.query.get('stackkitdebug');
  const material = new MeshStandardNodeMaterial({ metalness: 0 });
  material.name = near ? 'australia stacks kit fine' : 'australia stacks kit';
  // (stacks-3) the morph to the far shape, by the camera's distance to the vertex (?stackkitmorph=0 leaves it out)
  const kmo: N = attribute('kmo', 'vec4');
  // ?stackkit3=0: neither the morph nor the paint per pixel (the second pass's look; the loft's sink stays in the vertex stage)
  const off3 = ctx.query.get('stackkit3') === '0';
  const morphQ = off3 ? '0' : lab(ctx, 'stackkitmorph');
  const mR = morphQ && morphQ !== '0' ? morphQ.split(',').map(Number) : MORPH;
  const morphed = morphPosition(ctx);
  if (morphed) material.positionNode = morphed;
  const T: N = texture(diff, uv());
  const NM: N = texture(nor, uv());
  const Ng: N = normalize(attribute('normal', 'vec3'));
  const p: N = positionWorld;
  // (r7 stacks-near) the share of his stone up close (NEAR_LOOK): 1 within its near[0] metres, 0 past near[1]
  const L = nearLookOf(ctx);
  const nearF: N = L ? float(1).sub(smoothstep(L.near[0], L.near[1], distance(cameraPosition, p))).toVar() : float(0);
  // the scan's normal map on a frame from the screen derivatives (cliff/kit.ts), at NEAR_LOOK.nmap of itself near
  const nk: N | null = L ? mix(float(1), float(L.nmap), nearF) : null;
  const nx: N = nk ? NM.r.mul(2).sub(1).mul(nk) : NM.r.mul(2).sub(1);
  const ny: N = nk ? NM.g.mul(2).sub(1).mul(nk) : NM.g.mul(2).sub(1);
  const nz: N = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0));
  const dp1: N = dFdx(p);
  const dp2: N = dFdy(p);
  const duv1: N = dFdx(uv());
  const duv2: N = dFdy(uv());
  const dp2perp: N = cross(dp2, Ng);
  const dp1perp: N = cross(Ng, dp1);
  const Tg: N = dp2perp.mul(duv1.x).add(dp1perp.mul(duv2.x));
  const Bg: N = dp2perp.mul(duv1.y).add(dp1perp.mul(duv2.y));
  const inv: N = inverseSqrt(max(max(dot(Tg, Tg), dot(Bg, Bg)), 1e-20));
  const nNear: N = ctx.query.get('kitnor') === '0' ? Ng : normalize(Tg.mul(inv).mul(nx).add(Bg.mul(inv).mul(ny)).add(Ng.mul(nz)));
  // the far fade by the pixel's footprint (FAR; ?stackkitfar=0 leaves it out, ?stackkitfar=a,b moves it)
  const farQ = ctx.query.get('stackkitfar');
  const farR = farQ && farQ !== '0' ? farQ.split(',').map(Number) : FAR;
  const fp: N = sqrt(max(dot(dp1, dp1), dot(dp2, dp2)));
  const far: N = farQ === '0' ? float(0) : smoothstep(farR[0], farR[1], fp).toVar();
  const fnor: N = normalize(attribute('fnor', 'vec3'));
  // (r7 stacks-near) near, the relief's light flattened toward the loft's outline (NEAR_LOOK.flat)
  const nRock: N = L ? normalize((mix as N)(nNear, fnor, nearF.mul(L.flat))) : nNear;
  const nW: N = normalize(mix(nRock, fnor, far)).toVar();
  const kcol: N = attribute('kcol', 'vec4');
  const klit: N = attribute('klit', 'vec4');
  // wet: the loft's swash band, and the sea's live memory at the foot (stacks/material.ts)
  let wet: N = klit.y;
  if (ctx.water) wet = max(wet, ctx.water.foamAt(positionWorld.xz).y.mul(float(1).sub(smoothstep(0.8, 3.5, positionWorld.y))));
  wet = clamp(wet, 0, 1);
  // (stacks-3) the loft's paint per pixel: the fragment's bearing and height about its stack's centre in the atlas,
  // painted by the loft's own colour and normal (stacks/material.ts's rockPaint: the beds' partings, the burrowed
  // band's pits, the grain), on the sheet's normal; the scan gives way to it by the footprint (?stackkitpaint=0: the
  // vertex paint as before)
  const paintOn = !near && !off3 && ctx.query.get('stackkitpaint') !== '0';
  const st: N = paint.st.element(int(kmo.w.mul(16).add(0.5)));
  const bear: N = atan(p.z.sub(st.y), p.x.sub(st.x)).div(Math.PI * 2).add(0.5 / NB);
  const pv: N = st.w.add(p.y.sub(st.z).div(DYS)).add(0.5).div(paint.h);
  const pa: N = texture(paint.a, vec2(bear, pv));
  const pb: N = texture(paint.b, vec2(bear, pv));
  const tint: N = kcol.rgb.mul(kcol.rgb);
  const sky: N = paintOn ? mix(kcol.a, pb.x, far) : kcol.a;
  const sun: N = paintOn ? mix(klit.x, pb.y, far) : klit.x;
  let ao: N = mix(NM.b.mul(0.45).add(0.55), float(1), far);
  let albedoK: N = tint.mul(T.rgb.mul(2).sub(1).mul(float(DETAIL).mul(float(1).sub(far))).add(1)).mul(mix(float(1), float(0.5), wet));
  if (L) {
    // (r7 stacks-near) the scan's tone near at NEAR_LOOK.detail, its dark side at crev of itself, its occlusion at ao
    const aoK: N = mix(float(0.45), float(L.ao), nearF);
    ao = mix(NM.b.mul(aoK).add(float(1).sub(aoK)), float(1), far);
    // the scan's tone about its own blur (the atlas's mip hp, about 0.75 m) rather than about the scan's mean: each
    // window's slow drift (a paler or darker part of the scan) left out, so neighbouring pieces meet at one tone
    const dHP: N = T.rgb.div(max(texture(diff, uv()).level(float(L.hp)).rgb, vec3(0.02))).sub(1);
    const dT: N = mix(T.rgb.mul(2).sub(1), dHP, nearF);
    const dTone: N = max(dT, dT.mul(mix(float(1), float(L.crev), nearF)));
    albedoK = tint.mul(dTone.mul(mix(float(DETAIL), float(L.detail), nearF).mul(float(1).sub(far))).add(1)).mul(mix(float(1), float(0.5), wet));
    // the loft's own beds up close (the paint atlas's bed coordinate): each bed its own tone, and a thin soft warm
    // parting at the bases the loft marks dark, coming and going round the girth; faded by the bed's footprint
    const bc: N = pa.w;
    const fwB: N = float(1).sub(smoothstep(0.25, 0.5, fwidth(bc)));
    const tB: N = hash(bc.floor().add(41)).sub(0.5).mul(L.bed).mul(fwB);
    const nb: N = bc.add(0.5).floor();
    const marked: N = smoothstep(0.2, 0.6, hash(nb.add(17)));
    const halfW: N = hash(nb.add(53)).mul(L.partW[1]).add(L.partW[0]);
    const line: N = float(1).sub(smoothstep(halfW.mul(0.4), halfW.add(0.03), bc.sub(nb).abs()));
    const run: N = smoothstep(0.3, 0.7, sin(bear.mul(Math.PI * 6).add(nb.mul(2.3)).add(kmo.w.mul(16 * 1.7))).mul(0.5).add(0.5));
    const beds: N = vec3(tB, tB.mul(1.1), tB.mul(1.35)).add(1).mul(mix(vec3(1), vec3(0.68, 0.62, 0.58), line.mul(marked).mul(run).mul(fwB).mul(L.part)));
    albedoK = albedoK.mul(mix(vec3(1), beds, nearF.mul(float(1).sub(wet))));
  }
  let albedo: N = albedoK;
  let nView: N = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  if (paintOn) {
    const lp = rockPaint(ctx, rock, { bounce: null, liveWet: true }, { tint: pa.rgb, shade: vec4(pb.x, pb.y, klit.y, pa.w), mark: vec4(pb.z, pb.w, 0, 0), normal: fnor });
    albedo = mix(albedoK, lp.albedo, far);
    nView = normalize(mix(nView, lp.normal, far));
  }
  // (r7 stacks-near) the gain toward his buff-cream up close
  if (L) albedo = albedo.mul(mix(vec3(1), vec3(...(L.warm as [number, number, number])), nearF));
  albedo = albedo.toVar();
  material.normalNode = nView;
  material.colorNode = debug === 'pieces' || debug === 'sil' ? tint : albedo;
  material.roughnessNode = mix(float(0.95), float(0.55), wet);
  material.aoNode = sky.mul(ao);
  (material as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => vec3(shadow).mul(min(sun.mul(1.15), float(1)));
  // the shadow read where the loft stands in front of the rock (it casts unsunk, stacks-3): out along the sheet's
  // normal by the loft's sink at this distance
  const moF: N = morphQ === '0' ? float(0) : smoothstep(mR[0], mR[1], distance(cameraPosition, p));
  (material as unknown as { receivedShadowPositionNode: unknown }).receivedShadowPositionNode = p.add(fnor.mul(mix(float(SINK), float(SINK * FAR_SINK), moF)));
  const bounce: N = groundBounce(ctx, { level: ctx.water?.level ?? 0, albedo: surfAlbedo(ctx), reach: 22 }, positionWorld, nW);
  material.emissiveNode = albedo.mul(bounce).mul(sky).mul(ao);
  return material;
}
