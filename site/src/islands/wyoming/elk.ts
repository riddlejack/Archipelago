// A few elk on the river bend (round six, touches; Jack, October 9, asked for elk at Wyoming's natural numbers, without overdoing it): a small
// group of Rocky Mountain elk (Cervus canadensis nelsoni), three cows and a calf grazing the open sage of the terrace
// behind his bluff among its scattered spruce, and a bull on his own 90 m off toward the bend, as elk graze the valley
// floor's sage and meadows near cover on a summer afternoon (Skovlin et al. 2002, "Elk habitat selection and
// evaluation", in Toweill & Thomas, North American Elk; Grand Teton NP, elk summer on the valley floor's sagebrush
// flats, meadows and forest edges), the bulls apart from the cows and calves until the rut in September (Geist 1998).
//
// WHERE (round seven, Jack, October 12: he could not spot them; his start view, page/starts.ts, the eye at east -1619.5,
// north 1329.2 on the east bluff looking west): the cows and the calf on the grass meadow inside the bend across the
// river, 184 to 202 m out and 9 to 12 degrees right of the view's middle, seen over the water with nothing between, left
// of the big spruce at the view's right (29 to 31 px tall at 2000x1200 at 2x, the calf 21); the bull on his own 70 m
// farther in by the loop's willows, 263 m out; every bout's place inside his frame and seen from his eye, and 100 m or
// more off the riders' trail on the near crest (pipeline/wyoming_elk.py seen_from_start; data/elk.json `checks`). They
// had been on the terrace behind his bluff (the def's own opening looked over them; his start view has them behind it),
// and before that 390 m off in the floodplain meadow deeper in the loop.
//
// THE ELK is "Realistic Animated Elk 3D Model" by WildMesh 3D (WildMesh_3D on Sketchfab, CC BY 4.0): a rigged bull,
// baked by pipeline/wyoming_elk.py into elk.bin (7,886 triangles: the body 2,884, the head 1,730, the eyes 360, the
// antlers 2,912; one WebP atlas; four of its 53 clips). The file's bull stands 1.49 m at the withers, true size (a
// bull 1.4 to 1.5 m at the shoulder, a cow about 1.3 to 1.4 m, Geist 1998, "Deer of the World"); each animal is the
// file at its own withers (data/elk.json: the cows 1.37 to 1.42 m, the calf of the year, about three months old in
// August, 1.02 m, the bull 1.50 m). Only the bull carries antlers (the cows' are folded away), in velvet in August
// (they harden and the velvet is shed late in the month into September): the file's antlers darkened to velvet.
//
// THE COAT (round seven: the file's paint, a saturated orange-red brown all over, read as brown cattle at the start view).
// An August Rocky Mountain elk: the body light buffy fawn, the head, neck, belly and legs dull rusty brown to dark umber
// (the legs blackish toward the hooves), a creamy buff rump patch edged dark, a straw tail (Bailey 1935, the type
// description of C. c. nelsoni, Proc. Biol. Soc. Wash. 48; Missouri Dept. of Conservation field guide, Elk: "a dark brown
// head, neck, legs, and belly ... a light-colored rump"). The bake regrades the file's own paint by region on the bind
// pose (pipeline/wyoming_elk.py coat(): each region's colour times the paint's own hair and shading), so the atlas is the
// coat; here each elk's tint touches only the light coat (TINTS: the bull's body paler than the cows', Geist 1998).
//
// WHAT THEY DO (data/elk.json, drawn once by the pipeline; MODELLED). Each elk keeps to a small disc of the opening
// (5.5 m, the calf 2.5 m by its mother, the bull 6 m and about 90 m apart) and its day is a loop of bouts on the clock:
// mostly grazing ("Stand_Eating_01", head down cropping, 15 to 50 s a bout), now and then a step of 1 to 2 m or a
// walk of 3 to 8 m ("WalkSlow", at 0.9 m/s), and a head up to look round ("Stand_Breathing_01", 4 to 9 s). The five
// share one 15-minute loop, drawn together so no elk walks into another. Every bout's place is open ground (3 m outside every crown, 20 m from the water,
// under 12 degrees, 40 m off the riders' trail). A walk's clip runs on the ground it covers (clip cycles = metres / the
// elk's stride: the clip's, measured on the bake, times the elk's size), so no hoof slides; it eases in and out, and the
// elk turns to its new heading over its first second. One clip gives way to the next over 0.6 s (both drawn, blended).
// A held clock (?t=) holds them.
//
// IN PLACE (Jack, October 29: the island's elk seemed to jump from place to place at random). The file's WalkSlow is not in place: its root bone runs 1.57 m straight ahead over each 1.33 s cycle and
// is back at the start for the next. Baked as it was, a walking elk went at twice its pace (the herd's walk carrying it
// as well) and sprang back a stride at every cycle's end, and slid back as much over a walk's last 0.6 s, as the
// clip gave way to grazing. The bake takes the root's travel over the ground out of every row (its height and the
// body's sway on it are kept), so each clip stands in place and only the herd's walk moves an elk; that travel is the
// stride.
//
// LIGHT. The slab's own (creek.ts lightOn: the sun, the sky, the ground's hemisphere, the cumulus' shadows), as the
// riders take it; no shadow map. Under each elk a soft contact shadow and its cast shadow thrown from the sun
// (ctx.sunDirection), the riders' way.
//
// HOW IT IS DRAWN (the riders' way, riders.ts: its partGeometry by import). The four clips are baked once at load into
// one float texture of bone matrices (each clip at 24 rows a second of its own length, its first row repeated at its
// end, a row of 38 bones x 4 columns); the four parts are one instanced draw (each vertex's part picks its place in
// the atlas by its UVs, the antlers ride the head's bone), its vertex stage skinning itself at two clips' rows for its
// elk (each the two rows either side, blended, the two clips blended by the fade), then the elk's size, slope,
// heading and place. An elk's size, antlers and coat are read by its index from a small texture.
//
// COST. 1 instanced draw and 1 instanced shadow draw while an elk is in view, none otherwise (each elk's disc tested
// against the view every frame; the slab holds them always). What is sent while the clock runs: the drawn elk's place
// and rows (32 bytes each, at most 160), and their shadows' (32 bytes for each of two, at most 320) only when one of
// them is walking or who is drawn changes; while it is held and the view does not change who is drawn, nothing. No
// mixer runs after the bake. On by default; ?elk=off (or ?touches=off) leaves them out.
import {
  AnimationMixer, BufferAttribute, ClippingGroup, DataTexture, DynamicDrawUsage, FloatType, Group,
  InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicNodeMaterial, NearestFilter,
  PlaneGeometry, RGBAFormat, SkinnedMesh, Vector3, type AnimationClip, type BufferGeometry, type Texture,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  Fn, attribute, cos, float, floor, ivec2, length, mix, normalLocal, normalize, normalWorld, positionLocal,
  positionWorld, select, sin, smoothstep, texture, textureLoad, uv, vec2, vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';
import { dropSource, listening, soundSource } from '../touches/sources';
import { lightOn, type Light } from './creek';
import { partGeometry } from './riders';
import herdDoc from './data/elk.json';

/** THE SOUND (November 5, 2026; Jack: "if I was right next to the elk that we have, there'd be kind of elk noises, or
 *  one of them might do the little ... big noise"): each elk for the sound (touches/sources.ts 'elk'; site/src/sound/
 *  scenes/wyoming-emitters.ts): its world place, on while the elk are shown (the governor's floor hides them), and
 *  v = [its bout's kind (0 graze, 1 look, 2 walk), the bout's index in its loop]. A drawn elk is written where it is
 *  placed; while a sound listens, the ones out of view are placed for it too, at most ten times a second. */
export const SOUND_K = 2;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

export const ELK_URL = '/_islands/wyoming/elk.bin';

/** The file's bytes, fetched once as soon as they are asked for (bend.ts asks at the start of ground()). Handed out once. */
let pending: Promise<ArrayBuffer> | null = null;
export function prefetchElk(): void {
  if (pending) return;
  pending = fetch(ELK_URL).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${ELK_URL}`);
    return r.arrayBuffer();
  });
  pending.catch(() => {});
}
function takeFile(): Promise<ArrayBuffer> {
  prefetchElk();
  const p = pending!;
  pending = null;
  return p;
}

interface Animal { who: string; withers_m: number; antlers: number; home: [number, number]; radius_m: number; loop_s: number; bouts: number[][] }
const HERD = (herdDoc as unknown as { animals: Animal[] }).animals;
/** the clips, in the order of the bake (a bout's kind: 0 graze, 1 look, 2 walk) */
const CLIPS = ['Stand_Eating_01', 'Stand_Breathing_01', 'WalkSlow'] as const;
/** rows a second of each clip baked */
const FPS = 24;
/** seconds one clip gives way to the next */
const FADE = 0.6;
/** seconds a walking elk takes to turn to its new heading */
const TURN = 1.2;
/** metres: an elk's sphere for the view test, about its home (its disc and its body; centre 1 m up) */
const REACH = 3.5;
/** each elk's light coat (the fawn body and the rump; the dark head, neck, belly and legs are left as they are): a tint
 *  on the bake's, sRGB-ish multipliers, in data/elk.json's order (three cows, the calf, the bull). The bull's body paler
 *  than the cows' (a bull's summer coat the palest of the herd against his darker neck, Geist 1998), the cows a little
 *  darker and each its own, the calf a shade greyer. */
const TINTS: RGB[] = [[0.95, 0.94, 0.93], [0.9, 0.89, 0.88], [0.98, 0.96, 0.94], [0.96, 0.96, 0.97], [1.13, 1.12, 1.1]];
/** the bake's withers (pipeline/wyoming_elk.py extras), metres */
const FILE_WITHERS = 1.486;

export interface Elk {
  object: Group;
  /** resolves when the elk are in (or could not be): bend.ts holds the reveal for it */
  loaded: Promise<void>;
  /** world position of elk i now (for checks and for placing a camera) */
  where(i: number): Vector3 | null;
  /** checks: hold the elk at island time t (null lets go) and draw one frame */
  hold(t: number | null): void;
  /** checks: the group now; sentBytes what the last frame sent; hookMs the frame hook's mean ms since the last call */
  stats(): { elk: number; drawn: number; triangles: number; sentBytes: number; hookMs: number; strideM: number; states: string };
  dispose(): void;
}

export interface ElkOptions {
  ctx: IslandContext;
  light: Light;
  /** the ground mesh's height, gate frame (east, north) */
  heightAt: (e: number, n: number) => number;
  e0: number;
  n0: number;
  /** ?t= */
  frozen: number | null;
}

export function createElk(o: ElkOptions): Elk {
  const { ctx, light, heightAt, e0, n0 } = o;
  const group = new ClippingGroup();
  group.name = 'wyoming elk';
  group.clippingPlanes = ctx.cutPlanes;
  const COUNT = HERD.length;
  const heard = soundSource('elk', COUNT, SOUND_K);
  let heardAt = -1;

  // ---- the loops: each bout's heading (a walk's own; a stand keeps the last walk's), the loop offset per elk
  const loops = HERD.map((a, k) => {
    const B = a.bouts;
    const yaw = new Float64Array(B.length);
    let last = 0;
    for (let i = B.length - 1; i >= 0; i--) if (B[i][1] === 2) { last = Math.atan2(B[i][5] - B[i][3], B[i][4] - B[i][2]); break; }
    for (let i = 0; i < B.length; i++) {
      if (B[i][1] === 2) last = Math.atan2(B[i][5] - B[i][3], B[i][4] - B[i][2]);
      yaw[i] = last;
    }
    // the grazing clip's phase offset per elk, so no two crop in step; its size against the file's (its stride's share)
    return { B, yaw, loop: a.loop_s, offset: 0, seed: (k * 0.618) % 1, size: a.withers_m / FILE_WITHERS };
  });

  // ---- the shadows: a contact shadow under each elk and its cast shadow, soft ellipses on the ground (riders.ts)
  const decal = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  shadowMat.name = 'wyoming elk shadow';
  {
    const d = length(uv().sub(0.5).mul(2)) as N;
    shadowMat.colorNode = vec3(0, 0, 0);
    const k = (attribute('sB', 'vec4') as N).z;
    shadowMat.opacityNode = float(1).sub(smoothstep(0.25, 1.0, d)).mul(select(k.lessThan(0.5), float(0.4), float(0.28)));
    const lay = Fn(() => {
      const a = attribute('sA', 'vec4') as N, b = attribute('sB', 'vec4') as N;
      const pl = positionLocal.toVar() as N;
      const x = pl.x.mul(b.x), z = pl.z.mul(b.y), c = cos(a.w), sn = sin(a.w);
      positionLocal.assign(vec3(x.mul(c).add(z.mul(sn)), pl.y, x.negate().mul(sn).add(z.mul(c))).add(a.xyz));
    }, 'void') as unknown as () => void;
    const mm = shadowMat as unknown as { setupPosition: (builder: unknown) => unknown };
    const setup = mm.setupPosition.bind(shadowMat);
    mm.setupPosition = (builder: unknown) => { lay(); return setup(builder); };
  }
  const SH_PER = 2;
  const sA = new InstancedBufferAttribute(new Float32Array(COUNT * SH_PER * 4), 4).setUsage(DynamicDrawUsage);
  const sB = new InstancedBufferAttribute(new Float32Array(COUNT * SH_PER * 4), 4).setUsage(DynamicDrawUsage);
  const shGeo = new InstancedBufferGeometry();
  shGeo.index = decal.index;
  shGeo.setAttribute('position', decal.attributes.position);
  shGeo.setAttribute('uv', decal.attributes.uv);
  shGeo.setAttribute('sA', sA);
  shGeo.setAttribute('sB', sB);
  shGeo.instanceCount = 0;
  const shadows = new Mesh(shGeo, shadowMat);
  shadows.name = 'wyoming elk shadows';
  shadows.frustumCulled = false;
  shadows.renderOrder = ctx.order.ground + 2;
  shadows.visible = false;
  group.add(shadows);

  // ---- the instances: iA east-west x, up, north-south z (the group's frame), heading; iB slope, clip A's row (with
  // its fraction), clip B's row, the elk's index * 2 + the fade's weight on B
  const iA = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const iB = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  let mesh: Mesh | null = null;
  let geo: InstancedBufferGeometry | null = null;
  let mat: MeshBasicNodeMaterial | null = null;
  const textures: Texture[] = [];
  let triangles = 0;
  let stride = 1.0; // metres a WalkSlow cycle (measured on the bake)
  let clipRows: { start: number; n: number; dur: number }[] = [];
  let ready = false;
  const loaded = takeFile().then((buf) => new GLTFLoader().parseAsync(buf, '/_islands/wyoming/')).then((gltf) => {
    const ex = (gltf.asset?.extras ?? {}) as { triangles?: number };
    triangles = ex.triangles ?? 0;
    const src: Record<string, SkinnedMesh> = {};
    let antler: Mesh | null = null;
    gltf.scene.traverse((m) => {
      if ((m as SkinnedMesh).isSkinnedMesh) src[m.name] = m as SkinnedMesh;
      else if ((m as Mesh).isMesh && m.name === 'antlers') antler = m as Mesh;
    });
    const body = src.body;
    const baked = bakeClips(gltf.scene, CLIPS.map((n) => gltf.animations.find((a) => a.name === n) as AnimationClip), body);
    clipRows = baked.rows;
    stride = baked.stride;
    const herdTex = herdTexture();
    textures.push(baked.tex, herdTex);
    // the antlers: a plain mesh on the head's bone, made a part skinned wholly to that bone (its vertices carried into
    // the bind's frame by the bone's inverse bind, so the head's baked matrix puts them where the head carries them)
    const parts: SkinnedMesh[] = [src.body, src.head, src.eye].filter(Boolean);
    if (antler) {
      const a = antler as Mesh;
      const sk = body.skeleton;
      const h = sk.bones.findIndex((b) => b.name === 'RigHead_00');
      const g = (a.geometry as BufferGeometry).clone();
      const rel = new Matrix4().copy(sk.bones[h].matrixWorld).invert().multiply(a.matrixWorld);
      g.applyMatrix4(new Matrix4().copy(sk.boneInverses[h]).invert().multiply(rel));
      const n = g.attributes.position.count;
      const J = new Float32Array(n * 4), W = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { J[i * 4] = h; W[i * 4] = 1; }
      g.setAttribute('skinIndex', new BufferAttribute(J, 4));
      g.setAttribute('skinWeight', new BufferAttribute(W, 4));
      parts.push({ geometry: g, bindMatrix: new Matrix4(), name: 'antlers' } as unknown as SkinnedMesh);
    }
    geo = partGeometry(parts, iA, iB);
    const map = (body.material as { map?: Texture }).map ?? null;
    if (map) map.anisotropy = 4;
    mat = makeMaterial(light, e0, n0, baked.tex, herdTex, map);
    mesh = new Mesh(geo, mat);
    mesh.name = 'wyoming elk';
    mesh.frustumCulled = false;
    mesh.renderOrder = ctx.order.ground + 3;
    mesh.visible = false;
    group.add(mesh);
    for (const sm of Object.values(src)) { sm.geometry.dispose(); (sm.material as { dispose?: () => void }).dispose?.(); }
    if (antler) (antler as Mesh).geometry.dispose();
    ready = true;
  }).catch((e) => { console.warn('wyoming: the elk did not load', e); });

  // ---- an elk at island time: its place, heading, and the two clips' rows and the fade
  const ground = (e: number, n: number): number => heightAt(Math.min(Math.max(e, -2130), -1430), Math.min(Math.max(n, 1080), 1780));
  const st = Array.from({ length: COUNT }, () => ({ at: new Vector3(), yaw: 0, pitch: 0, rowA: 0, rowB: 0, fade: 0, walking: false, bout: 0 }));
  const clipRow = (kind: number, u: number): number => {
    const c = clipRows[kind];
    const f = ((u % 1) + 1) % 1;
    return c.start + f * c.n;
  };
  /** the clip position (in cycles) of bout i at loop time lt */
  const clipAt = (L: (typeof loops)[number], i: number, lt: number): number => {
    const b = L.B[i];
    const kind = b[1];
    const c = clipRows[kind];
    if (kind !== 2) return (lt - b[0]) / c.dur + L.seed;
    const t1 = i + 1 < L.B.length ? L.B[i + 1][0] : L.loop;
    const u = Math.min(Math.max((lt - b[0]) / Math.max(0.1, t1 - b[0]), 0), 1);
    const d = Math.hypot(b[4] - b[2], b[5] - b[3]);
    return (ease(u) * d) / (stride * L.size);
  };
  const ease = (u: number): number => u * u * (3 - 2 * u);
  const evaluate = (k: number, time: number): void => {
    const L = loops[k], r = st[k];
    const lt = (((time + L.offset) % L.loop) + L.loop) % L.loop;
    let lo = 0, hi = L.B.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L.B[m][0] <= lt) lo = m; else hi = m - 1; }
    const i = lo, b = L.B[i];
    const t1 = i + 1 < L.B.length ? L.B[i + 1][0] : L.loop;
    let e = b[2], n = b[3];
    r.walking = b[1] === 2;
    let yaw = L.yaw[i];
    if (r.walking) {
      const u = ease(Math.min(Math.max((lt - b[0]) / Math.max(0.1, t1 - b[0]), 0), 1));
      e = b[2] + (b[4] - b[2]) * u;
      n = b[3] + (b[5] - b[3]) * u;
      const prev = L.yaw[(i - 1 + L.B.length) % L.B.length];
      let dy = yaw - prev;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      yaw = prev + dy * ease(Math.min(1, (lt - b[0]) / TURN));
    }
    r.bout = i;
    r.rowA = clipRow(b[1], clipAt(L, i, lt));
    // the fade from the bout before (its clip run on to now)
    const age = lt - b[0];
    if (age < FADE) {
      // (bout 0's is the loop's last, a walk home, at its end)
      const pi = i > 0 ? i - 1 : L.B.length - 1, pb = L.B[pi];
      r.rowB = clipRow(pb[1], pb[1] === 2 ? clipAt(L, pi, i > 0 ? b[0] : L.loop) : clipAt(L, pi, i > 0 ? lt : lt + L.loop));
      r.fade = 1 - ease(age / FADE);
    } else {
      r.rowB = r.rowA;
      r.fade = 0;
    }
    // the place: east, north to the group's frame; the slope from the ground a metre ahead and behind
    const fx = Math.cos(yaw), fz = Math.sin(yaw); // (east, north) of the heading
    const hb = ground(e - fx * 0.9, n - fz * 0.9), hf = ground(e + fx * 0.9, n + fz * 0.9);
    r.at.set(n - n0, (hb + hf) / 2, e - e0);
    // world x is north, z east: the riders' heading atan2(dx = north, dz = east)
    r.yaw = Math.atan2(fz, fx);
    r.pitch = Math.atan2(hf - hb, 1.8);
  };

  // ---- every frame
  const SA = sA.array as Float32Array, SB = sB.array as Float32Array;
  const vp = new Vector3();
  const homes = HERD.map((a) => new Vector3(a.home[1] - n0, ground(a.home[0], a.home[1]), a.home[0] - e0));
  const radius = HERD.map((a) => a.radius_m + REACH);
  const inView = (p: Vector3, R: number): boolean => {
    const cam = ctx.camera;
    vp.set(p.x, p.y + 1, p.z).applyMatrix4(group.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
    if (vp.z > R) return false;
    const d = -vp.z;
    const ty = Math.tan((cam.fov * Math.PI) / 360) * 1.1 / cam.zoom, tx = ty * cam.aspect;
    return Math.abs(vp.y) <= d * ty + R * Math.hypot(1, ty) && Math.abs(vp.x) <= d * tx + R * Math.hypot(1, tx);
  };
  const slots: number[] = [];
  let lastTime = Number.NaN;
  let lastSig = -1;
  let drawn = 0;
  let sent = 0;
  let held: number | null = null;
  const fill = (time: number, sig: number): void => {
    const A = iA.array as Float32Array, B = iB.array as Float32Array;
    let walking = false;
    for (let s = 0; s < slots.length; s++) {
      const k = slots[s];
      evaluate(k, time);
      const r = st[k];
      walking ||= r.walking;
      A[s * 4] = r.at.x; A[s * 4 + 1] = r.at.y; A[s * 4 + 2] = r.at.z; A[s * 4 + 3] = r.yaw;
      B[s * 4] = r.pitch; B[s * 4 + 1] = r.rowA; B[s * 4 + 2] = r.rowB; B[s * 4 + 3] = k * 2 + r.fade;
    }
    iA.needsUpdate = true;
    iB.needsUpdate = true;
    sent += slots.length * 32;
    // the shadows only when an elk walks or who is drawn changes (a grazing elk's shadow does not move)
    if (walking || sig !== lastSig) {
      const sun = ctx.sunDirection;
      const sy = Math.max(0.15, sun.y);
      const sx = -sun.x / sy, sz = -sun.z / sy;
      for (let s = 0; s < slots.length; s++) {
        const k = slots[s], r = st[k], sc = HERD[k].withers_m / 1.4;
        for (let q = 0; q < SH_PER; q++) {
          const j = (s * SH_PER + q) * 4;
          const hgt = q === 0 ? 0 : 0.95 * sc;
          const x = r.at.x + sx * hgt, z = r.at.z + sz * hgt;
          SA[j] = x; SA[j + 1] = ground(z + e0, x + n0) + 0.1; SA[j + 2] = z; SA[j + 3] = r.yaw;
          SB[j] = (q === 0 ? 0.8 : 0.75 * (1 + Math.hypot(sx, sz) * 0.35)) * sc; SB[j + 1] = 2.3 * sc; SB[j + 2] = q; SB[j + 3] = 0;
        }
      }
      shGeo.instanceCount = slots.length * SH_PER;
      sA.needsUpdate = true;
      sB.needsUpdate = true;
      sent += slots.length * SH_PER * 32;
    }
  };
  const show = (n: number): void => {
    if (geo && mesh) { geo.instanceCount = n; mesh.visible = n > 0; }
    shadows.visible = n > 0;
    if (n === 0) shGeo.instanceCount = 0;
  };
  const frame = (_dt: number, t: number): void => {
    if (!ready) return;
    const time = held ?? o.frozen ?? t;
    const moved = time !== lastTime;
    sent = 0;
    group.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    slots.length = 0;
    let sig = 0;
    for (let k = 0; k < COUNT; k++) if (inView(homes[k], radius[k])) { slots.push(k); sig |= 1 << k; }
    if (sig !== lastSig || (moved && slots.length > 0)) {
      if (slots.length > 0) fill(time, sig);
      show(slots.length);
      lastSig = sig;
    }
    // THE SOUND: every elk's place ten times a second while a sound listens (the drawn as fill() placed them)
    if (listening() && (moved || heardAt < 0)) {
      const now = performance.now();
      if (now - heardAt >= 100) {
        heardAt = now;
        for (let k = 0; k < COUNT; k++) {
          if (!(sig & (1 << k))) evaluate(k, time);
          const r = st[k];
          vp.copy(r.at).applyMatrix4(group.matrixWorld);
          heard.p[k * 3] = vp.x; heard.p[k * 3 + 1] = vp.y; heard.p[k * 3 + 2] = vp.z;
          heard.v[k * SOUND_K] = loops[k].B[r.bout][1];
          heard.v[k * SOUND_K + 1] = r.bout;
          heard.on[k] = group.visible ? 1 : 0;
        }
        heard.t = time;
        heard.at = now;
      }
    }
    lastTime = time;
    drawn = slots.length;
  };
  let hookSum = 0, hookN = 0;
  const offFrame = ctx.onFrame((dt, t) => { const a = performance.now(); frame(dt, t); hookSum += performance.now() - a; hookN++; });
  // every part drawn in the reveal's unseen compile: whatever is in view then, at least one elk, and its shadows
  const offCompile = ctx.forCompile(() => {
    if (!ready) return;
    if (drawn > 0) return;
    slots.length = 0;
    slots.push(0);
    fill(lastTime === lastTime ? lastTime : 0, -2);
    show(1);
    return () => {
      slots.length = 0;
      lastSig = -1;
      lastTime = Number.NaN;
      show(0);
      ctx.requestFrame();
    };
  });
  loaded.then(() => frame(0, 0));

  return {
    object: group,
    loaded: loaded.then(() => {}),
    where: (i) => {
      if (i < 0 || i >= COUNT || !ready) return null;
      evaluate(i, held ?? o.frozen ?? (Number.isNaN(lastTime) ? 0 : lastTime));
      return st[i].at.clone();
    },
    hold: (t) => { held = t; ctx.requestFrame(); },
    stats: () => {
      const hookMs = hookN ? Math.round((hookSum / hookN) * 1e4) / 1e4 : 0;
      hookSum = 0; hookN = 0;
      const states = slots.map((k) => `${HERD[k].who}:${['graze', 'look', 'walk'][loops[k].B[st[k].bout][1]]}`).join(' ');
      return { elk: COUNT, drawn, triangles: drawn * triangles, sentBytes: sent, hookMs, strideM: Math.round(stride * 1000) / 1000, states };
    },
    dispose: () => {
      offFrame();
      offCompile();
      dropSource('elk');
      decal.dispose();
      shGeo.dispose();
      shadowMat.dispose();
      geo?.dispose();
      mat?.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

/** The clips baked: each by its own mixer at FPS rows a second over its length, its first row repeated after its last
 *  (so a row and the next are always the same clip), each row every bone's matrix (bone world x its inverse bind) as
 *  four RGBA texels, its columns, with the root's travel over the ground since the clip's first row taken out (IN
 *  PLACE, at the head of this file). The stride: WalkSlow's root's travel over one cycle, the ground a planted hoof
 *  covers in one cycle (the forefoot's swing is logged beside it as a check). */
function bakeClips(scene: Group, clips: AnimationClip[], body: SkinnedMesh): { tex: DataTexture; rows: { start: number; n: number; dur: number }[]; stride: number } {
  const root = new Group();
  root.add(scene);
  const mixer = new AnimationMixer(scene);
  const sk = body.skeleton;
  const nb = sk.bones.length;
  const rows = clips.map((c) => ({ dur: c.duration, n: Math.max(2, Math.round(c.duration * FPS)), start: 0 }));
  let total = 0;
  for (const r of rows) { r.start = total; total += r.n + 1; }
  const data = new Float32Array(nb * 16 * total);
  const foot = sk.bones.findIndex((b) => b.name === 'RigLFLegAnkle_018');
  // the skeleton's root: the bone the file moves over the ground (RigRoot_01; else the first bone under no bone)
  let top = sk.bones.findIndex((b) => b.name === 'RigRoot_01');
  if (top < 0) top = sk.bones.findIndex((b) => b.parent?.type !== 'Bone');
  const wp = new Vector3(), rp = new Vector3(), r0 = new Vector3();
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
  let travel = 0;
  // (every clip from the rest pose, so a bone one clip leaves alone is not left where the last put it)
  const rest = sk.bones.map((b) => [b.position.clone(), b.quaternion.clone(), b.scale.clone()] as const);
  clips.forEach((clip, ci) => {
    sk.bones.forEach((b, i) => { b.position.copy(rest[i][0]); b.quaternion.copy(rest[i][1]); b.scale.copy(rest[i][2]); });
    const act = mixer.clipAction(clip);
    act.play();
    const r = rows[ci];
    for (let k = 0; k <= r.n; k++) {
      mixer.setTime(((k % r.n) / r.n) * clip.duration);
      root.updateMatrixWorld(true);
      sk.update();
      const at = (r.start + k) * nb * 16;
      data.set(sk.boneMatrices!.subarray(0, nb * 16), at);
      // the root's travel over the ground since the clip's first row, taken off every bone (a matrix's last column)
      if (top >= 0) {
        sk.bones[top].getWorldPosition(rp);
        if (k === 0) r0.copy(rp);
        const dx = rp.x - r0.x, dz = rp.z - r0.z;
        for (let b = 0; b < nb; b++) { data[at + b * 16 + 12] -= dx; data[at + b * 16 + 14] -= dz; }
        // (WalkSlow's at its last row before the repeat, carried on to the cycle's end)
        if (clip.name === 'WalkSlow' && k === r.n - 1) travel = (Math.hypot(dx, dz) * r.n) / (r.n - 1);
      }
      if (clip.name === 'WalkSlow' && foot >= 0) {
        sk.bones[foot].getWorldPosition(wp);
        lo.min(wp); hi.max(wp);
      }
    }
    act.stop();
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  const tex = new DataTexture(data, nb * 4, total, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  // (the body's forward axis is whichever of x and z the foot swings along most; a clip in place in the file has no
  // travel, and its stride is the planted foot's swing under the body)
  const swing = Math.max(hi.x - lo.x, hi.z - lo.z);
  const stride = travel > 0.2 ? travel : Number.isFinite(swing) && swing > 0.2 ? swing : 1.0;
  console.info('wyoming elk: WalkSlow root travel', travel.toFixed(3), 'm a cycle; forefoot swing (x, y, z) m', (hi.x - lo.x).toFixed(3), (hi.y - lo.y).toFixed(3), (hi.z - lo.z).toFixed(3));
  return { tex, rows, stride };
}

/** Each elk's size (its withers over the file's), antlers (0 or 1) and coat tint (linear), a row per elk. */
function herdTexture(): DataTexture {
  const data = new Float32Array(2 * HERD.length * 4);
  HERD.forEach((a, i) => {
    data.set([a.withers_m / FILE_WITHERS, a.antlers, 0, 0], i * 8);
    data.set([...TINTS[i % TINTS.length].map((v) => v ** 2.2), 0], i * 8 + 4);
  });
  const tex = new DataTexture(data, 2, HERD.length, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** The vertex stage: skin by the baked clips at the elk's two rows (each the two rows either side of it, blended; the
 *  two blended by the fade), fold the antlers (part 3) away for an elk without them, scale to its size, then set it on
 *  its place (the slope about x, the heading about y, the station). */
function skinner(bones: DataTexture, herd: DataTexture): () => void {
  return Fn(() => {
    const A = attribute('iA', 'vec4') as N, B = attribute('iB', 'vec4') as N;
    const id = floor((B.w as N).mul(0.5)).toVar() as N;
    const fade = (B.w as N).sub(id.mul(2)).toVar() as N;
    const fa = (B.y as N).toVar() as N, fb = (B.z as N).toVar() as N;
    const a0r = floor(fa).toVar() as N, wa = fa.sub(a0r).toVar() as N;
    const b0r = floor(fb).toVar() as N, wb = fb.sub(b0r).toVar() as N;
    const J = attribute('aJoint', 'vec4') as N, Wt = attribute('aWeight', 'vec4') as N;
    const p = positionLocal.toVar() as N, nl = normalLocal.toVar() as N;
    const P = vec3(0).toVar() as N, Nn = vec3(0).toVar() as N;
    const col = (j: N, k: number, r: N): N => (textureLoad(bones, ivec2(vec2(j.add(k + 0.25), r.add(0.25)))) as N).xyz;
    for (const c of ['x', 'y', 'z', 'w']) {
      const j = (J[c] as N).mul(4).toVar() as N, wt = Wt[c] as N;
      const m = (k: number): N => mix(mix(col(j, k, a0r), col(j, k, a0r.add(1)), wa), mix(col(j, k, b0r), col(j, k, b0r.add(1)), wb), fade);
      const c0 = m(0), c1 = m(1), c2 = m(2), c3 = m(3);
      P.addAssign(c0.mul(p.x).add(c1.mul(p.y)).add(c2.mul(p.z)).add(c3).mul(wt));
      Nn.addAssign(c0.mul(nl.x).add(c1.mul(nl.y)).add(c2.mul(nl.z)).mul(wt));
    }
    const h0 = textureLoad(herd, ivec2(vec2(0.25, id.add(0.25)))) as N;
    const part = attribute('aPart', 'float') as N;
    const sp = P.mul(h0.x).mul(select(part.greaterThan(2.5), h0.y, float(1))) as N;
    const ca = cos((B.x as N).negate()), sa = sin((B.x as N).negate()), cy = cos(A.w), sy = sin(A.w);
    const rot = (v: N): N => {
      const y1 = v.y.mul(ca).sub(v.z.mul(sa)), z1 = v.y.mul(sa).add(v.z.mul(ca));
      return vec3(v.x.mul(cy).add(z1.mul(sy)), y1, v.x.negate().mul(sy).add(z1.mul(cy)));
    };
    positionLocal.assign(rot(sp).add(A.xyz));
    normalLocal.assign(normalize(rot(Nn)));
  }, 'void') as unknown as () => void;
}

function makeMaterial(L: Light, e0: number, n0: number, bones: DataTexture, herd: DataTexture, map: Texture | null): MeshBasicNodeMaterial {
  const P = vec3(positionWorld.z.add(e0), positionWorld.x.add(n0), positionWorld.y);
  const nW = normalize(normalWorld) as N;
  const nReal = vec3(nW.z, nW.x, nW.y);
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming elk';
  const id = floor((attribute('iB', 'vec4') as N).w.mul(0.5));
  const tint = (textureLoad(herd, ivec2(vec2(1.25, id.add(0.25)))) as N).xyz;
  const T = (map ? (texture(map, uv()) as N).xyz : vec3(0.35, 0.22, 0.12)) as N;
  // the antlers in velvet: the file's bone darkened toward the velvet's grey-brown, its own light and dark kept
  const part = attribute('aPart', 'float') as N;
  const velvet = vec3(0.12, 0.085, 0.06).mul(T.dot(vec3(0.33)).mul(2.2).add(0.4));
  // the elk's own tint on its light coat only (the bake's fawn body and cream rump, linear luminance about 0.17 to 0.6;
  // its dark umber head, neck, belly and legs, 0.02 to 0.06, keep the bake's colour)
  const coat = smoothstep(0.07, 0.15, T.dot(vec3(0.2126, 0.7152, 0.0722)));
  const albedo = select(part.greaterThan(2.5), velvet, T.mul(mix(vec3(1), tint, coat)));
  m.colorNode = albedo.mul(lightOn(L, P, nReal, float(1)));
  const place = skinner(bones, herd);
  const mm = m as unknown as { setupPosition: (builder: unknown) => unknown };
  const setup = mm.setupPosition.bind(m);
  mm.setupPosition = (builder: unknown) => { place(); return setup(builder); };
  return m;
}
