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
// Lab: window.__stackkit (worker ms, triangles per stack, the silhouettes with ?stackkitsil=1); ?stackkit=0 the
// stacks as before (no kit, no sink); ?rock=old also leaves them as before; ?stackkitdebug=pieces|sil colours the
// pieces or the silhouette press (red) and the cover (green); ?stackkitsink=<m>; ?stackkitlod=0 the library's fine level;
// ?stackkitfar=0 no footprint fade (the first pass), ?stackkitfar=<a>,<b> other bounds; ?stackkitdist=<m> the far level's
// distance. __stackkit.drawn: the kit's triangles in the frustum [fine, coarse]; .near: the stacks whose rock is drawn.
import { BufferAttribute, BufferGeometry, Frustum, Matrix4, Mesh, MeshStandardNodeMaterial, NoColorSpace, type Object3D, type Texture } from 'three/webgpu';
import { attribute, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, inverseSqrt, max, min, mix, normalize, positionWorld, smoothstep, sqrt, texture, uv, vec3, vec4 } from 'three/tsl';
import type { IslandContext } from '../../types';
import { loadTexture } from '../../textures';
import type { Creased } from './crease';
import { BY_KEY, surveyOf } from './generate';
import type { KitChunk, LayInput, LayOutput, StackIn } from './kitlay';
import type { LoftResult } from './loft';
import { groundBounce, surfAlbedo } from './material';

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
    index: mesh.index,
    stacks: list,
    meta: ctx.def.heights!.meta,
    datum,
    level: ctx.water?.level ?? 0,
    seed: Number(ctx.query.get('stackkitseed') ?? 3),
    sink: Number(ctx.query.get('stackkitsink') ?? SINK),
    lod: Number(ctx.query.get('stackkitlod') ?? 1),
    debug: ctx.query.get('stackkitdebug'),
    sil: ctx.query.get('stackkitsil') === '1',
  };
  const texP = Promise.all([
    loadTexture(`${BASE}/diff.webp`, { preview: false, name: 'australia stacks kit diffuse' }),
    loadTexture(`${BASE}/nor.webp`, { preview: false, name: 'australia stacks kit normal', colorSpace: NoColorSpace }),
  ]);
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
    const [diff, nor] = await texP;
    if (disposed) return;
    ctx.onDispose(() => (diff.dispose(), nor.dispose()));
    const ta = performance.now();
    const out = msg.out;
    report.fetchMs = msg.fetchMs ?? 0;
    report.lay = out.report;
    // the loft sinks behind a stack's rock (its own radius, so a creased vertex's copies move together) only while
    // that rock is drawn (within FAR_M); past it the stack is the loft as it was, its positions put back exactly
    const P = loft.getAttribute('position') as BufferAttribute;
    const arr = P.array as Float32Array;
    const orig = new Float32Array(out.sinkIdx.length * 2);
    for (let i = 0; i < out.sinkIdx.length; i++) (orig[i * 2] = arr[out.sinkIdx[i] * 3]), (orig[i * 2 + 1] = arr[out.sinkIdx[i] * 3 + 2]);
    const sunk = new Uint8Array(list.length);
    const farM = Number(ctx.query.get('stackkitdist') ?? FAR_M);
    const sinkStack = (k: number, on: boolean): void => {
      sunk[k] = on ? 1 : 0;
      for (let i = 0; i < out.sinkIdx.length; i++) {
        if (out.sinkK[i] !== k) continue;
        const v = out.sinkIdx[i] * 3;
        arr[v] = orig[i * 2] + (on ? out.sinkD[i * 2] : 0);
        arr[v + 2] = orig[i * 2 + 1] + (on ? out.sinkD[i * 2 + 1] : 0);
      }
      P.needsUpdate = true;
      ctx.shadows.invalidate();
    };
    const material = kitMaterial(ctx, diff, nor);
    ctx.onDispose(() => material.dispose());
    const make = (c: KitChunk): Mesh => {
      const m = new Mesh(geometryOf(c), material);
      m.name = `australia stacks kit ${c.stack} ${c.sec} L${c.level}`;
      // the rock does not cast: the loft behind it casts the stack's shadow
      m.castShadow = false;
      m.receiveShadow = true;
      m.renderOrder = ctx.order.ground;
      m.userData.triangles = c.tris;
      parent.add(m);
      return m;
    };
    interface Live { k: number; sec: number; box: number[]; mesh: [Mesh | null, Mesh]; shown: number }
    const live: Live[] = out.chunks.map((c) => ({ k: c.k, sec: c.sec, box: c.box, mesh: [null, make(c)], shown: 1 }));
    const frustum = new Frustum();
    const pv = new Matrix4();
    ctx.onDispose(() => {
      for (const L of live) for (const m of L.mesh) m?.geometry.dispose();
    });
    // the fine level (the library's level 0, about four times the triangles) within NEAR of the camera: one chunk at
    // a time asked of the worker AHEAD metres before it is wanted, shown once it is whole, let go past DROP
    const NEAR = 40;
    const AHEAD = 30;
    const DROP = NEAR + AHEAD + 25;
    let asked: Live | null = null;
    const failed = new Set<Live>();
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
      if (!asked) {
        let near: Live | null = null;
        let nd = NEAR + AHEAD;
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
        const want: number = !sunk[L.k] ? -1 : d < NEAR && L.mesh[0] ? 0 : 1;
        if (want !== L.shown) {
          if (L.shown >= 0) L.mesh[L.shown]!.visible = false;
          if (want >= 0) L.mesh[want]!.visible = true;
          L.shown = want;
        }
        if (L.mesh[0] && L.shown !== 0 && d > DROP) {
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
    ctx.shadows.invalidate();
    report.applyMs = performance.now() - ta;
    report.ms = performance.now() - t0;
  });
  report.postMs = performance.now() - tp;
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __stackkit: unknown }).__stackkit = report;
}

function geometryOf(c: KitChunk): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(c.pos, 3));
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

function kitMaterial(ctx: IslandContext, diff: Texture, nor: Texture): MeshStandardNodeMaterial {
  const debug = ctx.query.get('stackkitdebug');
  const material = new MeshStandardNodeMaterial({ metalness: 0 });
  material.name = 'australia stacks kit';
  const T: N = texture(diff, uv());
  const NM: N = texture(nor, uv());
  const Ng: N = normalize(attribute('normal', 'vec3'));
  // the scan's normal map on a frame from the screen derivatives (cliff/kit.ts)
  const nx: N = NM.r.mul(2).sub(1);
  const ny: N = NM.g.mul(2).sub(1);
  const nz: N = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0));
  const p: N = positionWorld;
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
  const nW: N = normalize(mix(nNear, normalize(attribute('fnor', 'vec3')), far)).toVar();
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  const kcol: N = attribute('kcol', 'vec4');
  const klit: N = attribute('klit', 'vec4');
  const tint: N = kcol.rgb.mul(kcol.rgb);
  const sky: N = kcol.a;
  const ao: N = mix(NM.b.mul(0.45).add(0.55), float(1), far);
  // wet: the loft's swash band, and the sea's live memory at the foot (stacks/material.ts)
  let wet: N = klit.y;
  if (ctx.water) wet = max(wet, ctx.water.foamAt(positionWorld.xz).y.mul(float(1).sub(smoothstep(0.8, 3.5, positionWorld.y))));
  wet = clamp(wet, 0, 1);
  const albedo: N = tint.mul(T.rgb.mul(2).sub(1).mul(float(DETAIL).mul(float(1).sub(far))).add(1)).mul(mix(float(1), float(0.5), wet)).toVar();
  material.colorNode = debug === 'pieces' || debug === 'sil' ? tint : albedo;
  material.roughnessNode = mix(float(0.95), float(0.55), wet);
  material.aoNode = sky.mul(ao);
  (material as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => vec3(shadow).mul(min(klit.x.mul(1.15), float(1)));
  const bounce: N = groundBounce(ctx, { level: ctx.water?.level ?? 0, albedo: surfAlbedo(ctx), reach: 22 }, positionWorld, nW);
  material.emissiveNode = albedo.mul(bounce).mul(sky).mul(ao);
  return material;
}
