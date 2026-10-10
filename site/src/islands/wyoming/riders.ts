// His family's trail ride along the river bend (round six, touches; Jack, October 9: his family riding round the river's bend): a wrangler leading him and his family at a walk, in single file,
// down the inside of the north reach, round the gravel bar inside the bend and out along the west reach.
//
// THE HORSE is "Horse" by Henry S (henry_7 on Sketchfab, CC BY 4.0): a rigged horse with a western saddle and a bridle,
// and its own walk, baked by pipeline/wyoming_riders.py into riders.bin (17,757 triangles with its rider: the body
// 9,450, the mane and tail 2,441, the saddle 2,847, the bridle 1,431, the rider 1,588). One skinned horse is drawn
// once per rider with a skeleton of its own (as Abisko's huskies are, abisko/dogs-husky.ts), set to a 15-hand ranch
// horse (1.52 m at the withers). Each horse wears the coat of one of the family's horses in his frames of 9 and 11
// August 2025 (wyoming-20250809-016 "Four riders", -003, -015; -20250811-008, -010): a buckskin, a chestnut paint, a
// bay, a near-black and a dark bay with a blaze and socks, and a sorrel. The coats share one texture: the model's
// own paint with its broad colour divided out (the hair's fine light and dark), its white and its pink skin (the bake).
//
// THE RIDERS are simple seated figures from the bake (hips, torso, arms to the reins, head, a cowboy hat, a ponytail),
// skinned to the saddle's bone and their lower legs to the stirrups', dressed per rider from his frames: the wrangler
// in a white hat and a pale shirt; his father in a black hat and a black T-shirt; his mother in a dark hat and a
// plaid shirt; his sister bare-headed, blonde, a ponytail and a teal shirt; his brother bare-headed in a dark
// flannel; Jack last.
//
// THE PACE. A walk on the clock: the file's leader is a function of island time (a held clock, ?t=, holds them), every
// horse 5.5 m behind the one ahead (a horse's length and three metres, as a wrangler spaces a family ride), breathing
// a little in its spacing. The walk's clip is the model's own (a four-beat walk, one second a cycle at its own rate);
// its stride is 0.91 m a cycle at true size, about half a real horse's, so a horse at 1.5 m/s would swing its legs 1.65
// times a second. The file walks at 1.15 m/s (2.6 mph, a family trail ride's slow walk) and every horse's clip runs on
// the ground it covers (clip time = distance / the clip's stride per clip second), so no hoof slides. MODELLED.
//
// THE TRAIL (data/riders.json, pipeline/wyoming_riders.py): 1,107 m from 30 m outside the north edge to 30 m outside
// the west edge, at least 5.4 m from the water, no steeper than 20 degrees; the file walks it end to end, is gone for
// a minute, and comes in again from the north (a loop closed off the slab). The slab's faces cut a horse that is half
// out (ctx.cutPlanes, a ClippingGroup).
//
// LIGHT. The slab's own (creek.ts lightOn: the sun, the sky and the ground's hemisphere, the cumulus' shadows from the
// hour's deck), as the drift wood on the bar takes it; no shadow map. Under each horse a soft contact shadow on the
// ground and its cast shadow thrown away from the sun (ctx.sunDirection), and a smaller one for its rider.
//
// COST. 6 horses x 7 skinned draws (body, mane, saddle, bridle, rider, hat, ponytail) and 2 instanced shadow draws;
// each frame every visible horse's 100 bone matrices (6.4 kB) and the shadows' 12 instance matrices go to the GPU.
// ?riders=off leaves them out.
import {
  AnimationMixer, ClippingGroup, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, NoColorSpace,
  Object3D, PlaneGeometry, Quaternion, SkinnedMesh, Vector3, Vector4, type AnimationClip, type Texture,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { attribute, clamp, float, instanceIndex, length, max, mix, normalize, normalWorld, positionWorld, select, smoothstep, step, texture, uniform, uv, vec3 } from 'three/tsl';
import type { IslandContext } from '../types';
import { lightOn, type Light } from './creek';
import trailDoc from './data/riders.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

export const RIDERS_URL = '/_islands/wyoming/riders.bin';

/** The file's bytes, fetched once as soon as they are asked for: bend.ts asks at the start of ground(), so the 1 MB
 *  arrives while the ground is laid out (as abisko/dogs-husky.ts teamFile). Handed out once. */
let pending: Promise<ArrayBuffer> | null = null;
export function prefetchRiders(): void {
  if (pending) return;
  pending = fetch(RIDERS_URL).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${RIDERS_URL}`);
    return r.arrayBuffer();
  });
  pending.catch(() => {});
}
function takeFile(): Promise<ArrayBuffer> {
  prefetchRiders();
  const p = pending!;
  pending = null;
  return p;
}

/** sRGB 0..255 to linear */
const lin = (c: RGB): RGB => c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as RGB;

/** A horse's coat: the body, its points (mane and lower legs) and their share, the paint's white share, socks per leg
 *  (near fore, off fore, near hind, off hind: how far up the lower leg, 0..1), a blaze, the mane's colour. sRGB. */
interface Coat { name: string; body: RGB; points: RGB; pointShare: number; paint: number; socks: [number, number, number, number]; blaze: number; mane: RGB }
const COATS: Coat[] = [
  { name: 'buckskin', body: [178, 138, 88], points: [28, 22, 18], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0, mane: [26, 21, 18] },
  { name: 'chestnut paint', body: [128, 66, 34], points: [128, 66, 34], pointShare: 0, paint: 1, socks: [1, 1, 1, 0.7], blaze: 1, mane: [150, 120, 95] },
  { name: 'bay', body: [104, 52, 28], points: [24, 19, 16], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0.6, mane: [24, 19, 16] },
  { name: 'near-black', body: [36, 28, 24], points: [24, 20, 18], pointShare: 1, paint: 0, socks: [0.5, 0, 0, 0.6], blaze: 1, mane: [20, 17, 15] },
  { name: 'dark bay', body: [66, 36, 22], points: [22, 18, 15], pointShare: 1, paint: 0, socks: [0, 0, 0.5, 0], blaze: 0, mane: [22, 18, 15] },
  { name: 'sorrel', body: [150, 78, 38], points: [150, 78, 38], pointShare: 0, paint: 0, socks: [0, 0, 0, 0.8], blaze: 0.8, mane: [170, 100, 55] },
];
/** A rider: skin, shirt, jeans, boots, hat (null bare-headed), hair, and whether the hair is long and tied. sRGB. */
interface Dress { who: string; skin: RGB; shirt: RGB; jeans: RGB; boots: RGB; hat: RGB | null; hair: RGB; tail: boolean }
const SKIN: RGB = [205, 152, 120];
const JEANS: RGB = [58, 72, 104];
const BOOTS: RGB = [88, 58, 38];
const RIDERS: Dress[] = [
  { who: 'the wrangler', skin: [190, 138, 104], shirt: [206, 212, 220], jeans: JEANS, boots: BOOTS, hat: [226, 220, 204], hair: [80, 60, 45], tail: false },
  { who: 'his father', skin: SKIN, shirt: [30, 30, 33], jeans: JEANS, boots: [40, 30, 26], hat: [28, 27, 28], hair: [70, 55, 45], tail: false },
  { who: 'his mother', skin: SKIN, shirt: [112, 100, 104], jeans: [44, 50, 70], boots: BOOTS, hat: [58, 44, 34], hair: [120, 90, 60], tail: false },
  { who: 'his sister', skin: SKIN, shirt: [40, 168, 172], jeans: JEANS, boots: BOOTS, hat: null, hair: [196, 166, 108], tail: true },
  { who: 'his brother', skin: SKIN, shirt: [74, 58, 62], jeans: JEANS, boots: [40, 30, 26], hat: null, hair: [60, 44, 32], tail: false },
  { who: 'Jack', skin: SKIN, shirt: [96, 104, 88], jeans: JEANS, boots: BOOTS, hat: null, hair: [74, 56, 40], tail: false },
];

/** metres per second, the file's walk */
export const SPEED = 1.15;
/** metres from one horse's station to the next behind it */
const SPACING = 5.5;
/** metres the file is away off the slab between passes */
const AWAY = 70;

export interface Riders {
  object: Group;
  /** resolves when the horses are in (or could not be): bend.ts holds the reveal for it */
  loaded: Promise<void>;
  /** world position of rider i's station now (for checks and for placing a camera) */
  where(i: number): Vector3 | null;
  /** checks: hold the riders at island time t (null lets go) and draw one frame */
  hold(t: number | null): void;
  stats(): { horses: number; visible: number; triangles: number; boneUploadBytes: number; trailM: number; cycleS: number };
  dispose(): void;
}

export interface RidersOptions {
  ctx: IslandContext;
  light: Light;
  /** the ground mesh's height, gate frame (east, north) */
  heightAt: (e: number, n: number) => number;
  e0: number;
  n0: number;
  /** ?t= */
  frozen: number | null;
}

export function createRiders(o: RidersOptions): Riders {
  const { ctx, light, heightAt, e0, n0 } = o;
  const group = new ClippingGroup();
  group.name = 'wyoming riders';
  group.clippingPlanes = ctx.cutPlanes;

  // ---- the trail, as arc length
  const pts = (trailDoc as { points: number[][] }).points;
  const S = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) S[i] = S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const L = S[pts.length - 1];
  const at = (s: number, out: [number, number]): [number, number] => {
    const c = Math.min(Math.max(s, 0), L);
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= c) lo = m; else hi = m; }
    const f = (c - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
    out[0] = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f;
    out[1] = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;
    return out;
  };
  const COUNT = RIDERS.length;
  const cycle = L + SPACING * COUNT + AWAY;
  // at the reveal the leader is 20 m short of the bar's north-east end, so the file walks the bar in the first minutes
  let s0 = 0;
  {
    let best = 1e9;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - -1700, pts[i][1] - 1430);
      if (d < best) { best = d; s0 = S[i]; }
    }
    s0 -= 20;
  }
  const ground = (e: number, n: number): number => {
    const ce = Math.min(Math.max(e, -2130), -1430), cn = Math.min(Math.max(n, 1080), 1780);
    return heightAt(ce, cn);
  };

  // ---- the shadows: a contact shadow under each horse, its cast shadow and its rider's, as soft ellipses on the ground
  const decal = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  shadowMat.name = 'wyoming riders shadow';
  {
    const d = length(uv().sub(0.5).mul(2)) as N;
    shadowMat.colorNode = vec3(0, 0, 0);
    // (the instances go contact, body, rider for each horse in turn)
    const k = float(instanceIndex).mod(3) as N;
    const strength = select(k.lessThan(0.5), float(0.42), select(k.lessThan(1.5), float(0.3), float(0.22)));
    shadowMat.opacityNode = float(1).sub(smoothstep(0.25, 1.0, d)).mul(strength);
  }
  const SH_PER = 3;
  const shadows = new InstancedMesh(decal, shadowMat, COUNT * SH_PER);
  shadows.name = 'wyoming riders shadows';
  shadows.frustumCulled = false;
  shadows.renderOrder = ctx.order.ground + 2;
  group.add(shadows);

  // ---- the horses
  const horses: { root: Group; mixer: AnimationMixer; meshes: SkinnedMesh[]; hat: Object3D | null; tail: Object3D | null; phase: number }[] = [];
  let triangles = 0;
  let unit = 0.0879;
  let stride = 0.91;
  let ready = false;
  const loaded = takeFile().then((buf) => new GLTFLoader().parseAsync(buf, '/_islands/wyoming/')).then((gltf) => {
    const ex = (gltf.asset?.extras ?? {}) as { unit_m?: number; stride_m_per_clip_s?: number; triangles?: number };
    unit = ex.unit_m ?? unit;
    stride = ex.stride_m_per_clip_s ?? stride;
    triangles = ex.triangles ?? 0;
    const clip = gltf.animations[0] as AnimationClip;
    const src: Record<string, SkinnedMesh> = {};
    gltf.scene.traverse((m) => { if ((m as SkinnedMesh).isSkinnedMesh) src[m.name] = m as SkinnedMesh; });
    const mats = makeMaterials(light, e0, n0, src);
    for (let i = 0; i < COUNT; i++) {
      const root = new Group();
      root.name = `wyoming rider ${i} (${RIDERS[i].who})`;
      const model = cloneSkinned(gltf.scene);
      model.scale.setScalar(unit);
      root.add(model);
      const meshes: SkinnedMesh[] = [];
      let hat: Object3D | null = null, tail: Object3D | null = null;
      const coat = COATS[i % COATS.length], dress = RIDERS[i];
      const ud = coatData(coat, dress);
      model.traverse((m) => {
        const sm = m as SkinnedMesh;
        if (!sm.isSkinnedMesh) return;
        const mat = mats[sm.name];
        if (mat) sm.material = mat;
        sm.frustumCulled = false;
        sm.userData = ud;
        sm.renderOrder = ctx.order.ground + 3;
        meshes.push(sm);
        if (sm.name === 'hat') { hat = sm; sm.visible = !!dress.hat; }
        if (sm.name === 'ponytail') { tail = sm; sm.visible = dress.tail; }
      });
      const mixer = new AnimationMixer(model);
      mixer.clipAction(clip).play();
      group.add(root);
      horses.push({ root, mixer, meshes, hat, tail, phase: (i * 0.37) % 1 });
    }
    ready = true;
  }).catch((e) => { console.warn('wyoming: the riders did not load', e); });

  // ---- every frame
  const p0: [number, number] = [0, 0], p1: [number, number] = [0, 0], p2: [number, number] = [0, 0];
  const m4 = new Matrix4(), q = new Quaternion(), sc = new Vector3(), pos = new Vector3(), up = new Vector3(0, 1, 0);
  const stations: (Vector3 | null)[] = new Array(COUNT).fill(null);
  let visible = 0;
  let held: number | null = null;
  const frame = (_dt: number, t: number): void => {
    if (!ready) return;
    const time = held ?? o.frozen ?? t;
    const lead = (((s0 + SPEED * time) % cycle) + cycle) % cycle;
    const sun = ctx.sunDirection;
    const sy = Math.max(0.15, sun.y);
    const sx = -sun.x / sy, sz = -sun.z / sy; // the ground's offset of a shadow, per metre of height
    visible = 0;
    for (let i = 0; i < COUNT; i++) {
      const h = horses[i];
      const s = lead - i * SPACING - 0.6 * Math.sin(time * 0.05 + i * 1.7);
      const on = s > 0 && s < L;
      h.root.visible = on;
      if (!on) {
        stations[i] = null;
        for (let k = 0; k < SH_PER; k++) { m4.makeScale(0, 0, 0); shadows.setMatrixAt(i * SH_PER + k, m4); }
        continue;
      }
      visible++;
      at(s, p0); at(s - 1.1, p1); at(s + 1.1, p2);
      const x = p0[1] - n0, z = p0[0] - e0;
      const hb = ground(p1[0], p1[1]), hf = ground(p2[0], p2[1]);
      const y = (hb + hf) / 2;
      const dx = p2[1] - p1[1], dz = p2[0] - p1[0];
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.atan2(hf - hb, Math.hypot(dx, dz));
      h.root.position.set(x, y, z);
      h.root.rotation.set(-pitch, yaw, 0, 'YXZ');
      h.root.updateMatrixWorld(true);
      // the walk on the ground covered: clip seconds = metres / the clip's stride per clip second
      h.mixer.setTime((s / stride + h.phase) % 1);
      stations[i] = h.root.position;
      // the shadows: contact under the hooves, the body's thrown off by the sun from 1 m up, the rider's from 1.9 m
      q.setFromAxisAngle(up, yaw);
      const parts: [number, number, number, number][] = [[0, 2.5, 0.9, 0], [0.95, 2.4, 0.95, 1], [1.9, 0.75, 0.6, 2]];
      for (const [hgt, len, wid, k] of parts) {
        pos.set(x + sx * hgt, 0, z + sz * hgt);
        pos.y = ground(pos.z + e0, pos.x + n0) + 0.12;
        const stretch = 1 + Math.hypot(sx, sz) * (k === 0 ? 0 : 0.35);
        sc.set(wid * stretch, 1, len);
        m4.compose(pos, q, sc);
        shadows.setMatrixAt(i * SH_PER + k, m4);
      }
    }
    shadows.instanceMatrix.needsUpdate = true;
  };
  const offFrame = ctx.onFrame(frame);
  // every part drawn in the reveal's unseen compile: the horses off the slab are hidden, so shown for it
  const offCompile = ctx.forCompile(() => {
    const was = horses.map((h) => h.root.visible);
    for (const h of horses) { h.root.visible = true; if (h.hat) h.hat.visible = true; if (h.tail) h.tail.visible = true; }
    return () => {
      horses.forEach((h, i) => {
        h.root.visible = was[i];
        if (h.hat) h.hat.visible = !!RIDERS[i].hat;
        if (h.tail) h.tail.visible = RIDERS[i].tail;
      });
    };
  });
  // the first frame's places before the reveal
  loaded.then(() => frame(0, 0));

  return {
    object: group,
    loaded: loaded.then(() => {}),
    where: (i) => stations[i]?.clone() ?? null,
    hold: (t) => { held = t; ctx.requestFrame(); },
    stats: () => ({ horses: COUNT, visible, triangles: triangles * COUNT, boneUploadBytes: visible * 100 * 64, trailM: Math.round(L), cycleS: Math.round(cycle / SPEED) }),
    dispose: () => {
      offFrame();
      offCompile();
      for (const h of horses) h.mixer.stopAllAction();
      decal.dispose();
      shadowMat.dispose();
    },
  };
}

/** what each rider's draws read (onObjectUpdate) */
function coatData(c: Coat, d: Dress): Record<string, Vector4> {
  const v = (rgb: RGB, w = 0): Vector4 => { const l = lin(rgb); return new Vector4(l[0], l[1], l[2], w); };
  return {
    cBody: v(c.body, c.paint), cPoints: v(c.points, c.pointShare), cSocks: new Vector4(...c.socks), cMane: v(c.mane, c.blaze),
    rSkin: v(d.skin), rShirt: v(d.shirt), rJeans: v(d.jeans), rBoots: v(d.boots), rHat: v(d.hat ?? [0, 0, 0]), rHair: v(d.hair),
  };
}

function makeMaterials(L: Light, e0: number, n0: number, src: Record<string, SkinnedMesh>): Record<string, MeshBasicNodeMaterial> {
  const per = (k: string): N => uniform(new Vector4()).onObjectUpdate((f: N) => f.object.userData[k]);
  const P = vec3(positionWorld.z.add(e0), positionWorld.x.add(n0), positionWorld.y);
  const nW = normalize(normalWorld) as N;
  const nReal = vec3(nW.z, nW.x, nW.y);
  const lit = (albedo: N): N => albedo.mul(lightOn(L, P, nReal, float(1)));
  const mapOf = (name: string, raw: boolean): Texture | null => {
    const t = (src[name]?.material as { map?: Texture } | undefined)?.map ?? null;
    if (t && raw) { t.colorSpace = NoColorSpace; t.needsUpdate = true; }
    if (t) t.anisotropy = 4;
    return t;
  };
  const out: Record<string, MeshBasicNodeMaterial> = {};

  // the coat
  {
    const m = new MeshBasicNodeMaterial();
    m.name = 'wyoming riders coat';
    const tex = mapOf('horse', true);
    const T = (tex ? texture(tex, uv()) : vec3(0.5, 0, 0)) as N;
    const detail = clamp(T.x.mul(2), 0.35, 1.6);
    const white = T.y, pink = T.z;
    const col = attribute('color', 'vec4') as N;
    const down = col.x, legId = col.y, face = col.z;
    const cBody = per('cBody'), cPoints = per('cPoints'), cSocks = per('cSocks'), cMane = per('cMane');
    const WHITE = vec3(0.62, 0.6, 0.56);
    let a: N = cBody.xyz;
    a = mix(a, WHITE, white.mul(cBody.w));
    a = mix(a, vec3(0.55, 0.3, 0.28), pink.mul(cBody.w));
    // the points: black from the hoof over the knee and hock
    a = mix(a, cPoints.xyz, smoothstep(0.0, 0.25, down).mul(cPoints.w));
    // socks: white up the lower leg as far as each leg's own
    const sock = select(legId.lessThan(0.25), cSocks.x, select(legId.lessThan(0.5), cSocks.y, select(legId.lessThan(0.75), cSocks.z, cSocks.w)));
    a = mix(a, WHITE, smoothstep(float(1).sub(sock).sub(0.05), float(1).sub(sock).add(0.05), down).mul(step(0.01, legId)).mul(step(0.01, sock)));
    // a blaze down the face
    a = mix(a, WHITE, smoothstep(0.3, 0.6, face).mul(cMane.w));
    // the hooves' horn
    a = mix(a, vec3(0.05, 0.045, 0.04), smoothstep(0.88, 0.95, down));
    m.colorNode = lit(max(a.mul(detail), vec3(0.01)));
    out.horse = m;
  }
  // the mane and tail: their strands as alpha
  {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide, alphaTest: 0.35 });
    m.name = 'wyoming riders mane';
    const tex = mapOf('hair', true);
    const strand = (tex ? (texture(tex, uv()) as N).x : float(1)) as N;
    m.colorNode = lit((per('cMane') as N).xyz.mul(float(0.65).add(strand.mul(0.5))));
    m.opacityNode = strand;
    out.hair = m;
  }
  // the tack: its own leather
  for (const name of ['saddle', 'bridle']) {
    const m = new MeshBasicNodeMaterial();
    m.name = `wyoming riders ${name}`;
    const tex = mapOf(name, false);
    m.colorNode = lit(tex ? (texture(tex, uv()) as N).xyz : vec3(0.2, 0.1, 0.05));
    out[name] = m;
  }
  // the riders
  {
    const kind = (attribute('color', 'vec4') as N).x.mul(8).round();
    const rSkin = per('rSkin'), rShirt = per('rShirt'), rJeans = per('rJeans'), rBoots = per('rBoots'), rHat = per('rHat'), rHair = per('rHair');
    const dress = select(kind.lessThan(0.5), rSkin.xyz, select(kind.lessThan(1.5), rShirt.xyz, select(kind.lessThan(2.5), rJeans.xyz,
      select(kind.lessThan(3.5), rBoots.xyz, select(kind.lessThan(4.5), rHat.xyz, rHair.xyz)))));
    for (const name of ['rider', 'hat', 'ponytail']) {
      const m = new MeshBasicNodeMaterial();
      m.name = `wyoming riders ${name}`;
      m.colorNode = lit(dress);
      out[name] = m;
    }
  }
  return out;
}
