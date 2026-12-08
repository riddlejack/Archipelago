// The eagle over the bend (November 6, 2026, the night fleet's extra-bar round; Jack, October 8: "We just got to make
// this feel more alive instead of a still diorama. Let's add some wildlife. We could have birds flying around ... Just
// think through what cool wildlife kind of exists in Wyoming", docs/ideation/2026-10-08-islands-review-2.verbatim.md:86;
// and, of the cut, "line it up with the photograph and cut", :115).
//
// THE BIRD IS IN HIS PHOTOGRAPH. His cover, "The river bend under the range" (wyoming-20250808-001, the Enter cut's
// photograph), has a large dark bird of prey in a banked glide over the river left of the Grand: about 12.5 px long in
// the 3200 px rendition at (972.5, 586), 31 px in his full frame, its line rising to the right at about 72 degrees, its
// head and tail lost against the bright sky. It is drawn as an adult bald eagle (Haliaeetus leucocephalus), which nests
// and fishes along this reach of the Snake: the species is a reading of a 31 px silhouette, so wherever it is named it
// is "a bird of prey, drawn as a bald eagle".
//
// THE MODEL is "animated EAGLE" by Asim3d (Sketchfab 8fb150270adb45aa9653e857f3fa351b, CC BY 4.0; SOURCES.md), baked by
// pipeline/wyoming_eagle.py into eagle.bin: one skinned mesh of 3,858 triangles on 86 bones, its map as WebP with the
// feathers' cut-out edges kept as a mask (alpha test, never blended, so nothing sorts wrongly), and one clip: the file's
// flapping cycle (two wing beats, 1.3 s of the file) from its glide frame (wings widest and flat, the hand's tips a
// hair above the body) round to the same frame. The bird is the file at a 2.0 m span (an adult's 1.8 to 2.3 m).
//
// THE FLIGHT (data/eagle.json, MODELLED, 5 samples a second over a 171 s loop, in the bend's frame): A a thermal over the
// river's lower reach west of the bend's foot (left turns 15.8 m round at 11 m/s, banked 38, climbing 1.2 m/s from 35 m
// to 66 m over the water, drifting down his minute's wind); P the peel-off from its top, rolled hard over, on round to
// the left and down in a dive onto the reach; F low and fast up the river toward the bend's foot, beating; D a circle
// and a quarter to the left 7 to 10 m over the water at the bend's foot, 84 to 129 m from the start view in the open
// middle of it (November 6, so he finds it: before, the leg went straight up the river and passed nearest behind the
// pine at the view's right), then up the river's middle 15 to 18 m over the water past his bluff, two short bouts of
// beats; C a turn over the north reach,
// beating up; B a long glide south-west over the floodplain inside the loop, down into the thermal's foot. Between the
// samples the place is a Catmull-Rom curve (the samples are 2.2 m apart; straight lines would turn the bird in visible
// steps in the thermal), the heading, bank and pitch are eased; the wings beat in bouts of whole cycles at 2.4 beats a
// second and hold the glide frame between them. The feet are drawn up under the tail (the bake turns the thighs back).
//
// THE CUT. His photograph's bird is a streak 12.5 px long and about 2 px wide rising right at 72 degrees: a bird seen
// nearly edge-on with its wings' line steep, rolled over about 70 degrees as it peels off the top of the thermal (a
// soaring turn's 38 degrees draws a blob at that size, not a streak). The loop's moment `cut.t` is that instant: on the
// ray through his photograph's bird at 377 m, heading away from him, rolled 70 to the left, seen from below; its own
// skinned glide, projected through his pose, is a streak 12.5 x 2.7 px at 70.6 degrees (pipeline/wyoming_eagle.py THE
// CUT; ?eagleside is not built: the other silhouette that fits, rolled right and seen from above, is the bake's
// --side back). During Enter's descent the eagle's clock is set so that the loop is at `cut.t` on the descent's last
// frame: at once while the eagle is out of the view (or under 3 device px) both where it is and where it is put; else,
// when the shift is small enough, eased in by running its clock at most 35% fast or slow; else at the last frame, where
// the cut takes the window to the photograph. Back from the room, its clock runs on from there. Reduced motion and the
// still tier (no flight, the layer closes over 400 ms): nothing. ?eaglecut=off leaves the clock alone (to compare).
//
// LIGHT. The slab's own (creek.ts lightOn: the sun, the sky, the ground's hemisphere, the cumulus' shadows), as the
// elk and the riders take it, and the air between it and the eye (air.ts apply: at the cut it is 377 m off); its
// feathers both sides lit by the side the eye sees (faceDirection), so its underside is dark against the sky as his
// photograph's bird is. No shadow (it is 13 m or more over anything).
//
// COST. One skinned draw while the eagle is in the view, none otherwise (its sphere tested against the view each frame);
// its mixer posed only while it is drawn and its clock moves. A held clock (?t=, __eagle.hold) sends nothing after the
// frame it is held. On by default; ?eagle=off (or ?touches=off) builds and fetches nothing.
import {
  AnimationMixer, ClippingGroup, DoubleSide, Group, LoopRepeat, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3, type Object3D,
  type AnimationAction, type Mesh, type SkinnedMesh, type Texture,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cameraPosition, dot, faceDirection, float, mix, normalize, normalWorld, positionWorld, smoothstep, texture, uv, vec3 } from 'three/tsl';
import type { IslandContext } from '../types';
import { dropSource, listening, soundSource } from '../touches/sources';
import { lightOn, type Light } from './creek';
import flight from './data/eagle.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export const EAGLE_URL = '/_islands/wyoming/eagle.bin';

/** The file's bytes, fetched once as soon as they are asked for (bend.ts asks at the start of ground()). Handed out once. */
let pending: Promise<ArrayBuffer> | null = null;
export function prefetchEagle(): void {
  if (pending) return;
  pending = fetch(EAGLE_URL).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${EAGLE_URL}`);
    return r.arrayBuffer();
  });
  pending.catch(() => {});
}
function takeFile(): Promise<ArrayBuffer> {
  prefetchEagle();
  const p = pending!;
  pending = null;
  return p;
}

interface Flight {
  hz: number; loop_s: number; span_m: number; beats_per_cycle: number;
  cut: { t: number; east: number; north: number; up: number; seen: string };
  samples: number[][];
}
const F = flight as unknown as Flight;
const S = F.samples;
const NS = S.length;
const L = F.loop_s;
/** metres: the eagle's sphere for the view test, about its centre (the span's half and a margin) */
const REACH = 1.6;
/** device px: a bird whose span is under this is not seen to move when its clock is set */
const UNSEEN_PX = 3;
/** the most its clock may run fast or slow while it is seen during a descent */
const EASE = 0.35;
/** THE START (November 6; Jack, that morning: "I did not notice a bald eagle over the bend"). From loop time 0 the
 *  eagle was in the far thermal when the islands page hands over from the intro film (island time about 7 s: the
 *  Wyoming masters' clock, page/intros.json, 6.9 to 7.2 s), and its one pass through the start view came 42 s later,
 *  once in 153 s. Now the loop is at `u` at island time `t`: at the hand-over it is diving to the river against the
 *  far bank (15 to 18 device px at the Dell, too small and dark there to be seen to appear, though the films were
 *  recorded without it), and from about 7 s after the hand-over it circles low over the water and the bar in the open
 *  middle of the view for 20 s (84 to 129 m off, 29 to 46 device px across at the Dell, against the water) before it
 *  goes up the river behind the pine (from the hand-over pose, wyoming -100.73,-21.71,160.50 h4.4 p-11.5 f32: in the
 *  view from loop time 28.0 to 69.5, circling 48 to 67; checked with __eagle.hold). (The first version, u 26.5, had it
 *  drop in at the view's top 1.5 s after the hand-over, behind the title, then 13 to 28 px against the far bank's
 *  cutbank and sage until about 21 s: the proxy's walk found nothing to see for those 21 s.) Its calls:
 *  wyoming-emitters.ts WY.eagleAt, the first in its circle about 10 s after the hand-over. */
const START = { t: 7, u: 41 };
/** THE LOOK (November 6, the proxy's walk at the Dell: "a big dark bird", its underside near-black, its hands' tips
 *  curled up). 'brown' (?eaglelook=brown): the body's dark feathers a bald eagle's chocolate brown, lit a little from
 *  the sky through and round the wing (a soaring bird's underside is seldom black against a bright overcast), on the
 *  file's own glide (FLAT 0); 'dark' (?eaglelook=
 *  dark): the file's feathers under the slab's light alone, as first built. */
const LOOK: 'brown' | 'dark' = typeof location !== 'undefined' && new URLSearchParams(location.search).get('eaglelook') === 'dark' ? 'dark' : 'brown';
/** how far the hands and primaries go to the rest pose in the glide (brown look), 0 to 1: the file's glide curls the
 *  hands up, its rest pose hangs them down (lab: ?eagleflat=). 0, the file's glide: the proxy's walk at the Dell found
 *  0.3 a hand hanging from the wrist (a ∩ head-on, in 54 of 56 frames of the circle) and a 70 degree flick of the hand
 *  at each beat's end; the pull stacks along the chain of bones, so a level wing needs a pose of its own, not this */
const FLAT = (() => { const v = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('eagleflat') ?? NaN) : NaN; return Number.isFinite(v) ? v : 0; })();
/** the brown look is the eagle near (under this many metres, gone by 100 m more): at the cut (377 m) it is the file's
 *  dark glide, the streak registered to his photograph's bird, which the brown look draws fainter and thinner */
const LOOK_NEAR = 200;
/** the outer wing bones that curl (the file's Bone07 to Bone18 of each wing: the forearm on, the hand and its feathers) */
const CURL = /^Bone(0[7-9]|1[0-8])(\(mirrored\))?_/;
const RAD = Math.PI / 180;

export interface Eagle {
  object: Group;
  /** resolves when the eagle is in (or could not be): bend.ts holds the reveal for it */
  loaded: Promise<void>;
  /** the eagle's world position now (for checks, a camera, and a sound's emitter) */
  where(): Vector3 | null;
  /** checks: hold the eagle at its own loop time u (null lets go) and draw one frame */
  hold(u: number | null): void;
  /** checks: set the eagle's clock so its loop time is u now (the clock runs on from there) */
  phase(u: number): void;
  /** checks: what is drawn; sentBytes the bones posed in the last frame; the last descent's retime */
  stats(): { drawn: boolean; triangles: number; px: number; loopT: number; sentBytes: number; hookMs: number; cut: string; atCut: number | null; cutT: number; seenSetP: number | null; ndc: [number, number]; dist: number };
  dispose(): void;
}

export interface EagleOptions {
  ctx: IslandContext;
  light: Light;
  e0: number;
  n0: number;
  /** ?t= */
  frozen: number | null;
  /** the descent's length in seconds (bend.ts's descent.seconds): the remaining time before the first rate is read */
  descentSeconds: number;
  /** ?eaglecut=off: leave the clock alone at Enter */
  cut: boolean;
  /** the loop's start (START); false (?eaglestart=0) starts it at loop time 0, as before November 6 */
  start: boolean;
}

/** the loop's sample k (wrapped) */
const row = (k: number): number[] => S[((k % NS) + NS) % NS];
const wrapDeg = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
/** wraps a loop-time difference into [-L/2, L/2) */
const wrapT = (d: number): number => ((((d + L / 2) % L) + L) % L) - L / 2;

export function createEagle(o: EagleOptions): Eagle {
  const { ctx, light, e0, n0 } = o;
  const group = new ClippingGroup();
  group.name = 'wyoming eagle';
  group.clippingPlanes = ctx.cutPlanes;
  const root = new Group();
  root.name = 'wyoming eagle bird';
  root.visible = false;
  group.add(root);

  let mixer: AnimationMixer | null = null;
  let action: AnimationAction | null = null;
  let mesh: SkinnedMesh | null = null;
  let mat: MeshBasicNodeMaterial | null = null;
  let map: Texture | null = null;
  let triangles = 0;
  let cycleS = 1.3;
  /** the curling bones and their rest pose (the brown look) */
  const curl: { o: Object3D; rest: Quaternion }[] = [];
  let ready = false;
  /** the file's frame at the glide (columns forward, up, right) and its scale to the span */
  const fileBasis = new Matrix4();
  const fileBasisT = new Matrix4();
  let scale = 1;

  const loaded = takeFile().then((buf) => new GLTFLoader().parseAsync(buf, '/_islands/wyoming/')).then((gltf) => {
    const ex = (gltf.asset?.extras ?? {}) as { triangles?: number; span_file?: number; forward?: number[]; up?: number[]; right?: number[]; centre?: number[] };
    triangles = ex.triangles ?? 0;
    const f = ex.forward ?? [0, 0, 1], u = ex.up ?? [0, 1, 0], r = ex.right ?? [-1, 0, 0], c = ex.centre ?? [0, 0, 0];
    fileBasis.makeBasis(new Vector3(f[0], f[1], f[2]), new Vector3(u[0], u[1], u[2]), new Vector3(r[0], r[1], r[2]));
    fileBasisT.copy(fileBasis).transpose();
    scale = F.span_m / (ex.span_file ?? 175.6);
    const scene = gltf.scene;
    scene.position.set(-c[0], -c[1], -c[2]);
    scene.traverse((m) => {
      if ((m as SkinnedMesh).isSkinnedMesh) mesh = m as SkinnedMesh;
    });
    if (!mesh) throw new Error('no skinned mesh in eagle.bin');
    const sm = mesh as SkinnedMesh;
    const src = sm.material as unknown as { map?: Texture; dispose?: () => void };
    map = src.map ?? null;
    if (map) map.anisotropy = 4;
    mat = makeMaterial(light, e0, n0, map);
    src.dispose?.();
    sm.material = mat;
    sm.frustumCulled = false;
    sm.renderOrder = ctx.order.ground + 3;
    root.add(scene);
    root.scale.setScalar(scale);
    if (LOOK === 'brown' && FLAT > 0) scene.traverse((o) => { if (CURL.test(o.name)) curl.push({ o, rest: o.quaternion.clone() }); });
    mixer = new AnimationMixer(scene);
    const clip = gltf.animations[0];
    cycleS = clip.duration;
    action = mixer.clipAction(clip);
    action.setLoop(LoopRepeat, Infinity);
    action.play();
    action.paused = true;
    ready = true;
  }).catch((e) => { console.warn('wyoming: the eagle did not load', e); });

  // ---- the eagle at loop time u: its place (world), its frame, its clip time
  const at = new Vector3();
  const q = new Quaternion();
  const basis = new Matrix4();
  const fw = new Vector3(), upv = new Vector3(), rt = new Vector3();
  let clipT = 0;
  const pose = (u: number): void => {
    const x = (((u % L) + L) % L) * F.hz;
    const k = Math.floor(x), s = x - k;
    const a = row(k - 1), b = row(k), c = row(k + 1), d = row(k + 2);
    // uniform Catmull-Rom between b and c
    const s2 = s * s, s3 = s2 * s;
    const cr = (i: number): number => 0.5 * ((2 * b[i]) + (-a[i] + c[i]) * s + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * s2 + (-a[i] + 3 * b[i] - 3 * c[i] + d[i]) * s3);
    const E = cr(0), Nn = cr(1), U = cr(2);
    const h = (b[3] + wrapDeg(c[3] - b[3]) * s) * RAD;
    const bank = (b[4] + (c[4] - b[4]) * s) * RAD;
    const pitch = (b[5] + (c[5] - b[5]) * s) * RAD;
    const beats = b[6] + (c[6] - b[6]) * s;
    // the world: x north - n0, y up, z east - e0. The bird's frame in (east, north, up), then to the world's (n, u, e)
    const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(pitch), sp = Math.sin(pitch), cb = Math.cos(bank), sb = Math.sin(bank);
    // forward (sin h cos p, cos h cos p, sin p); right before the bank (cos h, -sin h, 0); up before it = right x forward
    const fE = sh * cp, fN = ch * cp, fU = sp;
    const r0E = ch, r0N = -sh, r0U = 0;
    const u0E = r0N * fU - r0U * fN, u0N = r0U * fE - r0E * fU, u0U = r0E * fN - r0N * fE;
    // bank about forward, positive the right wing down
    const rE = r0E * cb - u0E * sb, rN = r0N * cb - u0N * sb, rU = r0U * cb - u0U * sb;
    const uE = u0E * cb + r0E * sb, uN = u0N * cb + r0N * sb, uU = u0U * cb + r0U * sb;
    fw.set(fN, fU, fE);
    upv.set(uN, uU, uE);
    rt.set(rN, rU, rE);
    basis.makeBasis(fw, upv, rt).multiply(fileBasisT);
    q.setFromRotationMatrix(basis);
    at.set(Nn - n0, U, E - e0);
    const cyc = beats / F.beats_per_cycle;
    clipT = (cyc - Math.floor(cyc)) * cycleS;
  };

  // ---- the view
  const vp = new Vector3();
  /** (checks) where it was last seen in the view (-1..1 across and up) and how far off (m) */
  let ndcX = 0, ndcY = 0, seenDist = 0;
  /** the eagle's span on the screen in device px, or 0 out of the view */
  const seenPx = (p: Vector3): number => {
    const cam = ctx.camera;
    vp.copy(p).applyMatrix4(group.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
    if (vp.z > REACH) return 0;
    const dist = Math.max(-vp.z, 0.01);
    const ty = (Math.tan((cam.fov * Math.PI) / 360) * 1.1) / cam.zoom, tx = ty * cam.aspect;
    ndcX = (vp.x / (dist * tx)) * 1.1; ndcY = (vp.y / (dist * ty)) * 1.1; seenDist = dist;
    if (Math.abs(vp.y) > dist * ty + REACH * Math.hypot(1, ty) || Math.abs(vp.x) > dist * tx + REACH * Math.hypot(1, tx)) return 0;
    const H = (typeof window !== 'undefined' ? window.innerHeight * Math.min(window.devicePixelRatio || 1, 2) : 1080);
    return (F.span_m / dist) * (H / 2 / Math.tan((cam.fov * Math.PI) / 360)) * cam.zoom;
  };

  // ---- the clock: the eagle's loop time is island time plus `off`, from a start that has it come up the river into
  // the start view a few seconds after the islands page hands over from the intro film (START; ?eaglestart=0 as before)
  let off = o.start ? START.u - START.t : 0;
  let held: number | null = null;
  let lastU = Number.NaN;
  let drawn = false;
  let px = 0;
  let sent = 0;
  // the descent: its progress last frame, the island time then, its rate (progress a second of island time)
  let lastP = 0, lastPT = 0, rate = 0;
  let cutNote = 'no descent yet';
  /** the eagle's loop time on the descent's last frame (the frame the cut registers to his photograph), or NaN */
  let atCut = Number.NaN;
  /** the descent's progress when its clock was last set while the eagle was seen (null: never; checks want 1) */
  let seenSetP: number | null = null;
  const loopT = (t: number): number => held ?? (o.frozen ?? t) + off;
  const retime = (dt: number, t: number): void => {
    const p = ctx.descent;
    const descending = p > lastP && p > 0;
    if (descending) {
      if (lastP === 0) { rate = 1 / Math.max(0.5, o.descentSeconds); seenSetP = null; }
      else if (t > lastPT) rate = 0.5 * rate + 0.5 * ((p - lastP) / (t - lastPT));
      const remaining = p >= 1 ? 0 : (1 - p) / Math.max(rate, 1e-3);
      const want = F.cut.t - ((o.frozen ?? t) + remaining);
      const d = wrapT(want - off);
      if (Math.abs(d) > 1e-4) {
        const now = (o.frozen ?? t) + off;
        pose(now);
        const pxNow = seenPx(at);
        pose(now + d);
        const pxThen = seenPx(at);
        if (pxNow < UNSEEN_PX && pxThen < UNSEEN_PX) { off += d; cutNote = `set unseen at p ${p.toFixed(3)} by ${d.toFixed(2)} s`; }
        else if (Math.abs(d) <= EASE * remaining) {
          // spread over what is left of the descent: the clock at most EASE fast or slow
          const step = d * Math.min(1, dt / Math.max(remaining, dt));
          off += step;
          cutNote = `eased at p ${p.toFixed(3)}, ${(d - step).toFixed(3)} s to go`;
        } else if (p >= 1) {
          // only on the descent's last frame itself, the one registered to his photograph (November 6: set when the
          // estimate of what was left fell under a frame and a half, it jumped 2 to 6 frames before the cut, by up to
          // 750 CSS px while seen)
          off += d;
          seenSetP = p;
          cutNote = `set at the last frame (p ${p.toFixed(3)}) by ${d.toFixed(2)} s, seen at ${Math.round(pxNow)} px`;
        }
      } else if (p >= 1) cutNote = 'on the cut';
    }
    lastP = p;
    lastPT = t;
  };

  const heard = soundSource('eagle', 1, 2), heardP = new Vector3();
  heard.v[1] = L;
  let heardAt = -1;
  let islandT = 0;
  const frame = (dt: number, t: number): void => {
    islandT = t;
    if (!ready || !mixer || !action) return;
    sent = 0;
    if (o.cut && held === null && o.frozen === null && ctx.governor.tier < 4) retime(dt, t);
    const u = loopT(t);
    if (ctx.descent >= 1 && Number.isNaN(atCut)) atCut = (((u % L) + L) % L);
    else if (ctx.descent === 0) atCut = Number.NaN;
    group.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    pose(u);
    // THE SOUND: its place and its loop time ten times a second while a sound listens (its calls: sound/scenes/
    // wyoming-emitters.ts, laid at moments of its loop)
    if (listening()) {
      const now = performance.now();
      if (now - heardAt >= 100) {
        heardAt = now;
        heardP.copy(at).applyMatrix4(group.matrixWorld);
        heard.p[0] = heardP.x; heard.p[1] = heardP.y; heard.p[2] = heardP.z;
        heard.v[0] = ((u % L) + L) % L;
        heard.on[0] = group.visible ? 1 : 0;
        heard.t = t;
        heard.at = now;
      }
    }
    px = group.visible ? seenPx(at) : 0;
    const show = px > 0;
    if (show) {
      if (u !== lastU || !drawn) {
        root.position.copy(at);
        root.quaternion.copy(q);
        action.time = clipT;
        mixer.update(0);
        if (curl.length) {
          // the glide is the clip's first and last frame; between the beats' ends the hands go back to the file's
          // (and the file's own glide from 200 to 300 m off: at the cut, 377 m, the streak in his photograph is its)
          const edge = Math.min(clipT, cycleS - clipT), away = Math.min(1, Math.max(0, (at.distanceTo(ctx.camera.position) - LOOK_NEAR) / 100));
          const k = FLAT * (1 - Math.min(1, Math.max(0, (edge - 0.04) / 0.16))) * (1 - away);
          if (k > 0) for (const c of curl) c.o.quaternion.slerp(c.rest, k);
        }
        sent = 86 * 64;
      }
      lastU = u;
    }
    if (show !== drawn) { root.visible = show; drawn = show; }
  };
  let hookSum = 0, hookN = 0;
  const offFrame = ctx.onFrame((dt, t) => { const a = performance.now(); frame(dt, t); hookSum += performance.now() - a; hookN++; });
  // drawn in the reveal's unseen compile, wherever it is, so its first frame in the view compiles nothing
  const offCompile = ctx.forCompile(() => {
    if (!ready || drawn) return;
    root.visible = true;
    return () => { root.visible = drawn; ctx.requestFrame(); };
  });
  loaded.then(() => { ctx.requestFrame(); });

  return {
    object: group,
    loaded: loaded.then(() => {}),
    where: () => {
      if (!ready) return null;
      pose(Number.isNaN(lastU) ? loopT(0) : lastU);
      return at.clone().applyMatrix4(group.matrixWorld);
    },
    hold: (u) => { held = u; ctx.requestFrame(); },
    phase: (u) => { off = u - (o.frozen ?? islandT); held = null; ctx.requestFrame(); },
    stats: () => {
      const hookMs = hookN ? Math.round((hookSum / hookN) * 1e4) / 1e4 : 0;
      hookSum = 0; hookN = 0;
      const lt = Number.isNaN(lastU) ? 0 : (((lastU % L) + L) % L);
      return { drawn, triangles: drawn ? triangles : 0, px: Math.round(px * 10) / 10, loopT: Math.round(lt * 100) / 100, sentBytes: sent, hookMs, cut: cutNote, atCut: Number.isNaN(atCut) ? null : Math.round(atCut * 1000) / 1000, cutT: F.cut.t, seenSetP, ndc: [Math.round(ndcX * 1000) / 1000, Math.round(ndcY * 1000) / 1000], dist: Math.round(seenDist) };
    },
    dispose: () => {
      dropSource('eagle');
      offFrame();
      offCompile();
      mixer?.stopAllAction();
      (mesh as Mesh | null)?.geometry.dispose();
      mat?.dispose();
      map?.dispose();
    },
  };
}

function makeMaterial(L: Light, e0: number, n0: number, map: Texture | null): MeshBasicNodeMaterial {
  const P = vec3(positionWorld.z.add(e0), positionWorld.x.add(n0), positionWorld.y);
  // the side the eye sees: a wing's underside, drawn by the same faces as its top, is lit as the underside
  const nW = normalize(normalWorld).mul(faceDirection) as N;
  const nReal = vec3(nW.z, nW.x, nW.y);
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming eagle';
  m.side = DoubleSide;
  m.alphaTest = 0.5;
  const T = (map ? texture(map, uv()) : vec3(0.2, 0.15, 0.1)) as N;
  // the air between the eye and the bird (air.ts): a few hundred metres off over the thermal, it is grey-blue, as his
  // photograph's bird is against the sky
  let albedo = (map ? T.xyz : T) as N, light = lightOn(L, P, nReal, float(1)) as N;
  if (LOOK === 'brown') {
    // the dark feathers (not the white head and tail) to a bald eagle's chocolate brown, a little warmer and lighter
    const lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
    const near = float(1).sub(smoothstep(LOOK_NEAR, LOOK_NEAR + 100, positionWorld.distance(cameraPosition)));
    const body = float(1).sub(smoothstep(0.22, 0.45, lum)).mul(near);
    albedo = mix(albedo, albedo.mul(vec3(1.55, 1.3, 1.05)).add(vec3(0.03, 0.016, 0.006)), body) as N;
    // the sky's light through and round the feathers, seen from below: a part of what the top side takes
    light = light.add(lightOn(L, P, vec3(0, 0, 1), float(1)).mul(near.mul(0.16))) as N;
  }
  m.colorNode = L.air.apply(albedo.mul(light), P);
  if (map) m.opacityNode = T.w;
  return m;
}
