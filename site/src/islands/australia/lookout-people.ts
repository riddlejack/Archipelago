// The lookout's people (November 6; Jack, November 5: "it would be cool if we made this more lively, like having the
// exact spot where people actually take pictures here"; "It wasn't abandoned when I was there"; of the horses, October
// 13: "They look a little stiff, and they're not modeled with great detail"; October 9: "there shouldn't be a limit
// to how far someone can zoom"). Seven stand at the rails where people stand to take this picture, and five walk:
// from the tunnel under the road along the asphalt path, down the steps, along the boardwalk to the viewpoint, a
// photograph at its rail with the phone held up, and on east or back. Built from lookout.ts's build.
//
// THE FIGURES (pipeline/australia_people.py, its docstring the manual; /_islands/australia/people/figures.bin and
// atlas.webp). Twelve MakeHuman bodies in MakeHuman's own clothes, hair, brows, lashes and eyes (all CC0), a pair of
// sunglasses, a cap and a phone made there; one texture atlas for them all, so one material: each texel times its
// vertex's tint (a skin tone, a shirt's colour; the jeans keep their texture's), twice (the atlas is half-scale), its
// roughness the tint's alpha, the phone's screen lit (his cover of the Twelve Apostles on it). Each figure is one
// SkinnedMesh on its own skeleton (MakeHuman's game-engine rig, 53 bones and a phone's), at one of three levels by its
// own distance from the camera (LEVELS: near about 17,000 triangles with the face, the fingers and the hair's cards;
// mid about 5,000; low about 1,500; none past the last), culled by a sphere round its pelvis.
//
// THE POSE. Every bone's rotation is set in world space each frame (the file's bind pose has every bone unrotated, so a
// bone's pose is its rotation from rest; its position follows from its parent's): the pelvis and the spine from the
// body's place, heading and gait; the legs by two-bone IK onto ankle targets, the knee toward the foot's heading; the
// feet flat on their footstep, the heel lifting about the ball before toe-off and the toes up at heel strike; the arms
// by two-bone IK onto wrist targets, the elbow back; the hands along the forearm or holding the phone; the fingers
// curled a little (round the phone when they hold one); the head on the body's heading with its own slow look.
//
// THE WALK (lookout-walk.json `walkers`, laid by pipeline/australia_lookout.py: the routes on the decks, the steps and
// the paths with each point's deck height; the treads; the stops and who does what at each). Footsteps are laid once,
// at build, along each walker's own line (the route, off to its side by `side` metres, every walker to the steps'
// north side on them and near them, so none comes within 1.3 m of his spot): a stride of 0.39 of the body's height at
// a stroll (STRIDE), one footstep to a tread on the steps and slower there, two side by side at a stop. Each footstep
// has a time; between them a phase runs, and a foot is down for 62% of each two steps (the stance of a walking gait),
// so a planted foot stays where it was put until it lifts: the stride matches the speed and nothing skates. The pelvis
// rides over the feet with the gait's bob and sway (and low enough for the leg to reach the lower tread on the steps),
// the arms swing against the legs, the shoulders turn against the hips. At a stop the walker turns to the view, lifts
// the phone in both hands to the eyes, holds it a few seconds and walks on. A party loops its route every `period`
// seconds from `start` (staggered so someone is always on the clifftop and never a crowd); off the route's ends (the
// cut's edges: the tunnel inland, the east leg past the cut) they are out of sight.
//
// SHADOWS. The seven standing cast as still casters (the slab's and near maps; their idle head and weight shift is
// not redrawn into them, a few centimetres). A walker casts while in front of the camera and within reach (CAST: three
// times the nearest figure's distance, 20 to 150 m) as a moving caster (ctx.shadows.moving: the movers' own map, redrawn
// on the frames they move). Until November 6 that map was drawn without them (its camera took the half water's
// layers: light.ts, the movers' own map's SHADOW_LAYER), so the walkers cast nothing; ?ownlayer=old shows it as it was.
// At his start view (the cove, the clifftop behind the camera) no walker casts and none is drawn.
// Their own acne (November 6): the standing seven cast into the slab's and the near maps, whose bias is a texel's
// depth (the finest near map's texel is 1 cm) and no normal bias, so close up their skin and their white shirts took
// their own shadow in a lattice of diamonds wherever the sun met them aslant (the shadow acne of a curved receiver;
// it was on main as well). The material reads every map SELF_OFFSET (2 cm) out along the surface's normal
// (receivedShadowPositionNode, scoped to the figures; the walkers' own map had 2 cm of normal bias for the same
// stripes, which the material now gives, so its own normal bias is 0). Lab: ?figshadow=old as it was. That evening
// 2 cm still left rippled bands down s-m40's khaki trousers at 3 m, from the front and three quarters, in the near
// map; 3.5 cm fewer, 5 cm none (a slope-scaled 2 to 6 cm by 1 - N.L left them too): SELF_OFFSET is 5 cm.
// Lab: ?figoffset=<m> (?figoffset=0.02 as it was).
// The chinos (November 6, evening): s-m40's and w-m30's khaki trousers (male_casualsuit06 tinted whole) wore jagged
// dark-grey stains down both thighs and in the crotch at 3 m, the atlas's fill for MakeHuman's logo run over the
// jeans' texture (pipeline/australia_people.py suit_tile: now only over the shirt). Lab: ?suitfill=old the old atlas
// (atlas-suitfill-old.webp).
// Up close (November 6, night; pipeline/australia_people.py, figures.bin rebuilt): the four sunglasses' lenses sat on
// the eyes' own centres, their inner parts inside the nose, and only the bridge's '^' showed, floating on the brow
// between them (s-w35 and s-w22 at 1.2 m): now 5 mm wider each, a bar of a bridge from rim to rim, the pair brought
// forward clear of the nose. The caps' peaks (s-m60's, w-w25's, s-m40's) read as a black band cut by tan slashes from
// the front, their top and underside one surface with their normals averaged to nothing: now two surfaces 2.5 mm
// apart, smoothed only over the dome. s-m60's short grey hair stood through his cap's crown and back: short hair under
// a cap is drawn inside its dome, the dome centred on the scalp's depth (it had sat 35 mm forward, the back of his
// head standing through it) and measured as drawn, its back sagging with the rim's dip. s-m60's shirt showed skin
// behind the collar, the near body's decimation fanning across the trapezius: the body is kept whole within 5 cm
// of the suit's open edges. Lab: ?figures=old the file as it was (figures-old.bin, all four at once).
//
// Lab: ?tourists=0 none; ?tourists=still the seven at the rails only; ?tourists=busy two more parties on the routes;
// ?walkt=<s> moves the walkers' clock on by s seconds (for a still of a moment). window.__lookout.people(): each
// figure's level, place and feet against the deck under them (a ray down), and its phase.
import {
  Bone, BufferAttribute, BufferGeometry, DoubleSide, Frustum, Matrix4, Mesh, MeshStandardNodeMaterial, Object3D, Quaternion, Raycaster,
  Skeleton, SkinnedMesh, Sphere, SRGBColorSpace, TextureLoader, Vector3, type Group, type Texture,
} from 'three/webgpu';
import { attribute, float, max, normalWorld, positionWorld, pow, step, texture, uv, vec3 } from 'three/tsl';
import type { IslandContext } from '../types';

type V2 = [number, number];
type V3 = [number, number, number];

export interface StaticRec { fig: string; pose: string; where: string; x: number; y: number; z: number; yaw: number }
export interface RouteRec { name: string; pts: [number, number, number | null][]; treads: [number, number, number][]; stops: { s: number; yaw: number }[] }
export interface PartyRec { figs: string[]; route: number; speed: number; side: number[]; lag: number[]; period: number; start: number; acts: string[][]; hold: number[] }
export interface WalkersRec { routes: RouteRec[]; parties: PartyRec[] }

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/people`;

/** Levels by each figure's own distance: near within, mid within, low within, else not drawn (metres). */
const LEVELS = [30, 120, 520];
const LEVELS_LOW_TIER = [15, 70, 320];
const LEVELS_MAX = [200, 800, 1e9];
/** Shadows: cast within this many times the nearest figure's distance, clamped. */
const CAST: [number, number, number] = [3, 20, 150];
/** The screen's light (times its texel). */
const SCREEN = 1.6;
/** The side offset's fade round the steps (australia_lookout.py SIDE_FADE). */
const SIDE_FADE: [number, number] = [2.5, 2.0];
/** A footstep's half-width off the walker's line. */
const FOOT_W = 0.095;
/** A stride (one step) as a share of the body's height, at 1.2 m/s (scaled by speed^0.45). */
const STRIDE = 0.39;
/** A tread or a landing is at most this long, metres (the walk's longest is 4.01): a longer one is a mis-projected span (Walker). */
const TREAD_MAX = 6;
/** The stance's share of two steps (a foot is down for this much of the gait's cycle): in steps, either side of its time. */
const STANCE = 0.62;

// ---- small vector helpers (allocation-free where it counts)

const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _v4 = new Vector3(), _v5 = new Vector3();
const _q1 = new Quaternion(), _q2 = new Quaternion();
const _m0 = new Matrix4(), _m1 = new Matrix4();
const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function angLerp(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

/** out = the rotation taking the frame (a0, p0) to (a1, p1): a0 onto a1, and p0's part square to a0 onto p1's square to a1. */
function aim(out: Quaternion, a0: Vector3, p0: Vector3, a1: Vector3, p1: Vector3): Quaternion {
  const x0 = _v1.copy(a0).normalize();
  const y0 = _v2.copy(p0).addScaledVector(x0, -p0.dot(x0)).normalize();
  const z0 = _v3.crossVectors(x0, y0);
  _m0.makeBasis(x0, y0, z0).transpose();
  const x1 = _v1.copy(a1).normalize();
  const y1 = _v2.copy(p1).addScaledVector(x1, -p1.dot(x1)).normalize();
  const z1 = _v3.crossVectors(x1, y1);
  _m1.makeBasis(x1, y1, z1).multiply(_m0);
  return out.setFromRotationMatrix(_m1);
}

// ---- the file

interface LevelGeo { geo: BufferGeometry; tris: number }
interface FigureFile {
  name: string;
  sex: string;
  bones: [string, number, number, number, number][];
  anchors: { eyeL: V3; eyeR: V3; eyeFront: number; top: number; earHalf: number; tails: Record<string, V3> };
  levels: Record<string, { vertices: number; indices: number; index32: boolean; pos: number; nor: number; uv: number; tint: number; joints: number; weights: number; index: number }>;
}

async function loadFile(url: string): Promise<{ figures: FigureFile[]; geos: Map<string, Record<string, LevelGeo>>; bytes: number; atlas: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let buf = await res.arrayBuffer();
  const bytes = buf.byteLength;
  const b0 = new Uint8Array(buf, 0, 2);
  if (b0[0] === 0x1f && b0[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const dv = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  if (magic !== 'AUP1') throw new Error(`${url}: not AUP1`);
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))) as { qpos: number; atlas: { file: string }; figures: FigureFile[] };
  const data = 8 + hl;
  const geos = new Map<string, Record<string, LevelGeo>>();
  for (const f of head.figures) {
    const out: Record<string, LevelGeo> = {};
    for (const [lv, L] of Object.entries(f.levels)) {
      const n = L.vertices;
      const pos16 = new Int16Array(buf, data + L.pos, n * 4);
      const nor8 = new Int8Array(buf, data + L.nor, n * 4);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[3 * i] = pos16[4 * i] / head.qpos; pos[3 * i + 1] = pos16[4 * i + 1] / head.qpos; pos[3 * i + 2] = pos16[4 * i + 2] / head.qpos;
        nor[3 * i] = nor8[4 * i] / 127; nor[3 * i + 1] = nor8[4 * i + 1] / 127; nor[3 * i + 2] = nor8[4 * i + 2] / 127;
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(nor, 3));
      g.setAttribute('uv', new BufferAttribute(new Uint16Array(buf.slice(data + L.uv, data + L.uv + n * 4)), 2, true));
      g.setAttribute('tint', new BufferAttribute(new Uint8Array(buf.slice(data + L.tint, data + L.tint + n * 4)), 4, true));
      g.setAttribute('skinIndex', new BufferAttribute(Uint16Array.from(new Uint8Array(buf, data + L.joints, n * 4)), 4));
      g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(buf.slice(data + L.weights, data + L.weights + n * 4)), 4, true));
      const idx = L.index32 ? new Uint32Array(buf.slice(data + L.index, data + L.index + L.indices * 4)) : new Uint16Array(buf.slice(data + L.index, data + L.index + L.indices * 2));
      g.setIndex(new BufferAttribute(idx, 1));
      out[lv] = { geo: g, tris: L.indices / 3 };
    }
    geos.set(f.name, out);
  }
  return { figures: head.figures, geos, bytes, atlas: head.atlas.file };
}

/** How far out along its normal a figure's surface reads the sun's shadow maps, metres (SHADOWS: their own acne). */
const SELF_OFFSET = 0.05;

/** The one material (THE FIGURES): texel x tint x 2, roughness the tint's alpha, alpha cut through coverage, the screen
 *  lit; the shadows read SELF_OFFSET out from the surface unless `oldShadow` (SHADOWS). */
function peopleMaterial(atlas: Texture, oldShadow: boolean, fixedOffset: number | null): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, metalness: 0 });
  const tx = texture(atlas, uv());
  const tint = attribute('tint', 'vec4');
  const lin = pow(tint.xyz, vec3(2.2));
  const lit = step(tint.w, 0.02);
  const base = tx.xyz.mul(lin).mul(2);
  m.colorNode = base.mul(float(1).sub(lit.mul(0.92)));
  m.emissiveNode = tx.xyz.mul(2 * SCREEN).mul(lit);
  m.roughnessNode = max(tint.w, 0.05);
  m.opacityNode = tx.w;
  m.alphaTest = 0.5;
  m.alphaToCoverage = true;
  const offset = float(fixedOffset ?? SELF_OFFSET);
  if (!oldShadow) (m as unknown as { receivedShadowPositionNode: unknown }).receivedShadowPositionNode = positionWorld.add(normalWorld.mul(offset));
  return m;
}

// ---- the rig

class Rig {
  readonly name: string;
  readonly n: number;
  readonly parent: Int16Array;
  readonly rest: Vector3[];
  readonly idx: Record<string, number> = {};
  readonly Q: Quaternion[];
  readonly P: Vector3[];
  readonly bones: Bone[];
  readonly root = new Object3D();
  readonly mesh: SkinnedMesh;
  readonly levels: Record<string, LevelGeo>;
  readonly height: number;
  readonly eyeMid: Vector3;
  readonly legLen: [number, number];
  readonly armLen: [number, number];
  /** per hand: the rest frame for aiming it (finger direction, palm side) and the curl's axis and sign */
  readonly hand: { fd: Vector3; palm: Vector3; axis: Vector3; sign: number }[] = [];
  readonly heelSign: number;
  readonly sphere = new Sphere(new Vector3(), 1.3);
  level = -1;
  phoneShown = true;
  /** the phone's size as it comes out of the hand (0 to 1) */
  phoneScale = 1;

  constructor(f: FigureFile, levels: Record<string, LevelGeo>, mat: MeshStandardNodeMaterial) {
    this.name = f.name;
    this.n = f.bones.length;
    this.parent = Int16Array.from(f.bones.map((b) => b[1]));
    this.rest = f.bones.map((b) => new Vector3(b[2], b[3], b[4]));
    f.bones.forEach((b, i) => (this.idx[b[0]] = i));
    this.Q = f.bones.map(() => new Quaternion());
    this.P = this.rest.map((v) => v.clone());
    this.bones = f.bones.map((b) => {
      const bone = new Bone();
      bone.name = b[0];
      this.root.add(bone);
      return bone;
    });
    const inverses = this.rest.map((v) => new Matrix4().makeTranslation(-v.x, -v.y, -v.z));
    const skeleton = new Skeleton(this.bones, inverses);
    this.levels = levels;
    this.mesh = new SkinnedMesh(levels.near.geo, mat);
    this.mesh.name = `australia tourist ${f.name}`;
    this.mesh.bind(skeleton, new Matrix4());
    this.mesh.boundingSphere = this.sphere;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
    this.root.name = `australia tourist ${f.name}`;
    const a = f.anchors;
    this.height = a.top;
    this.eyeMid = new Vector3((a.eyeL[0] + a.eyeR[0]) / 2, (a.eyeL[1] + a.eyeR[1]) / 2, a.eyeFront);
    const r = (n: string) => this.rest[this.idx[n]];
    this.legLen = [r('thigh_l').distanceTo(r('calf_l')), r('calf_l').distanceTo(r('foot_l'))];
    this.armLen = [r('upperarm_l').distanceTo(r('lowerarm_l')), r('lowerarm_l').distanceTo(r('hand_l'))];
    for (const s of ['l', 'r']) {
      const fd = r(`middle_01_${s}`).clone().sub(r(`hand_${s}`)).normalize();
      const axis = r(`index_01_${s}`).clone().sub(r(`pinky_01_${s}`)).normalize();
      // the palm's side: where the thumb's tip stands off the knuckles' line
      const thumb = r(`thumb_03_${s}`).clone().sub(r(`middle_01_${s}`));
      const palm = thumb.addScaledVector(fd, -thumb.dot(fd)).addScaledVector(axis, -thumb.dot(axis)).normalize();
      const d2 = r(`middle_02_${s}`).clone().sub(r(`middle_01_${s}`));
      const turned = d2.clone().applyAxisAngle(axis, 0.3);
      const sign = turned.dot(palm) > d2.dot(palm) ? 1 : -1;
      this.hand.push({ fd, palm, axis, sign });
    }
    // the heel's lift about the ball: which way round the lateral axis raises the ankle
    const ar = r('foot_l').clone().sub(r('ball_l'));
    this.heelSign = ar.clone().applyAxisAngle(X, 0.3).y > ar.y ? 1 : -1;
  }

  /** the posed head of bone b from its parent's */
  fk(b: number): void {
    const p = this.parent[b];
    if (p < 0) return;
    this.P[b].copy(this.rest[b]).sub(this.rest[p]).applyQuaternion(this.Q[p]).add(this.P[p]);
  }

  set(b: number, q: Quaternion): void {
    this.Q[b].copy(q);
  }

  /** two-bone IK: upper (posed head known) to end's head at target, bending toward pole (world), restPole its rest frame's */
  ik(upper: number, lower: number, end: number, target: Vector3, pole: Vector3, restPole: Vector3): void {
    const A = this.P[upper];
    const a0 = _v4.copy(this.rest[lower]).sub(this.rest[upper]);
    const l1 = a0.length();
    const b0 = _v5.copy(this.rest[end]).sub(this.rest[lower]);
    const l2 = b0.length();
    const d = new Vector3().subVectors(target, A);
    const dist = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9995);
    const dir = d.normalize();
    const pp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const ca = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const sa = Math.sqrt(1 - ca * ca);
    const B = A.clone().addScaledVector(dir, l1 * ca).addScaledVector(pp, l1 * sa);
    const T = A.clone().addScaledVector(dir, dist);
    aim(this.Q[upper], a0, restPole, B.clone().sub(A), pp);
    aim(this.Q[lower], b0, restPole, T.sub(B), pp);
    this.P[lower].copy(B);
  }

  /** write the pose into the bones */
  commit(): void {
    for (let b = 0; b < this.n; b++) {
      const bone = this.bones[b];
      bone.position.copy(this.P[b]);
      bone.quaternion.copy(this.Q[b]);
    }
    const ph = this.idx.phone;
    if (ph !== undefined) this.bones[ph].scale.setScalar(this.phoneShown ? Math.max(1e-4, this.phoneScale) : 1e-4);
    this.sphere.center.copy(this.P[this.idx.pelvis]);
  }
}

// ---- a pose's inputs

interface Pose {
  /** pelvis (the bone's head), world */
  pelvis: Vector3;
  yaw: number;
  /** hips' turn with the stride, the shoulders' against it, a lean forward (radians) */
  twist: number;
  lean: number;
  look: [number, number];
  ankle: [Vector3, Vector3];
  foot: [Quaternion, Quaternion];
  ball: [Quaternion, Quaternion];
  /** the arms: 0 hanging (swing, -1 back to 1 forward), 1 holding the phone up (its share, eased) */
  swing: [number, number];
  phone: number;
  curl: number;
}

const yawQ = (out: Quaternion, a: number) => out.setFromAxisAngle(Y, a);

/** Every bone from a pose (THE POSE). */
function solve(r: Rig, p: Pose): void {
  const I = r.idx;
  const body = yawQ(new Quaternion(), p.yaw);
  const side = (s: number) => (s === 0 ? 1 : -1); // l is +x
  // the trunk
  r.Q[I.Root].copy(body);
  r.P[I.Root].set(p.pelvis.x, p.pelvis.y - r.rest[I.pelvis].y, p.pelvis.z);
  const hips = body.clone().multiply(yawQ(_q1, p.twist));
  const lean = new Quaternion().setFromAxisAngle(X, p.lean);
  r.Q[I.pelvis].copy(hips);
  r.P[I.pelvis].copy(p.pelvis);
  r.Q[I.spine_01].copy(body).multiply(yawQ(_q1, p.twist * 0.4)).multiply(lean);
  r.Q[I.spine_02].copy(body).multiply(yawQ(_q1, -p.twist * 0.3)).multiply(lean);
  r.Q[I.spine_03].copy(body).multiply(yawQ(_q1, -p.twist * 0.7)).multiply(lean);
  const lookQ = new Quaternion().setFromAxisAngle(Y, p.look[0]).multiply(_q2.setFromAxisAngle(X, p.look[1]));
  r.Q[I.neck_01].copy(body).multiply(new Quaternion().slerp(lookQ, 0.4));
  r.Q[I.head].copy(body).multiply(lookQ);
  r.Q[I.clavicle_l].copy(r.Q[I.spine_03]);
  r.Q[I.clavicle_r].copy(r.Q[I.spine_03]);
  for (const n of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r']) r.fk(I[n]);
  // the legs
  const fwd = new Vector3(0, 0, 1);
  for (let s = 0; s < 2; s++) {
    const k = s === 0 ? 'l' : 'r';
    const pole = new Vector3(0, 0, 1).applyQuaternion(p.foot[s]).setY(0).normalize().addScaledVector(Y, -0.05);
    r.ik(I[`thigh_${k}`], I[`calf_${k}`], I[`foot_${k}`], p.ankle[s], pole, fwd);
    r.fk(I[`foot_${k}`]);
    r.Q[I[`foot_${k}`]].copy(p.foot[s]);
    r.fk(I[`ball_${k}`]);
    r.Q[I[`ball_${k}`]].copy(p.ball[s]);
  }
  // the phone, before the arms that hold it: before the eyes, the screen to them
  const eye = r.eyeMid.clone().sub(r.rest[I.head]).applyQuaternion(r.Q[I.head]).add(r.P[I.head]);
  const bodyF = new Vector3(0, 0, 1).applyQuaternion(body);
  const phonePos = eye.clone().addScaledVector(bodyF, 0.34).addScaledVector(Y, -0.055);
  const zp = eye.clone().sub(phonePos).normalize();
  const yp = Y.clone().addScaledVector(zp, -zp.y).normalize();
  const xp = new Vector3().crossVectors(yp, zp);
  const phoneQ = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(xp, yp, zp));
  // the arms
  const back = new Vector3(0, 0, -1);
  for (let s = 0; s < 2; s++) {
    const k = s === 0 ? 'l' : 'r';
    const sg = side(s);
    const sh = r.P[I[`upperarm_${k}`]];
    const L = (r.armLen[0] + r.armLen[1]);
    const sw = p.swing[s];
    // hanging: down, a little out, swinging fore and aft, the elbow more bent forward
    const hang = new Vector3(sg * 0.14, -1, 0.07 + 0.34 * sw).normalize().multiplyScalar(L * (0.955 - 0.05 * Math.max(0, sw))).applyQuaternion(body).add(sh);
    const poleHang = new Vector3(sg * 0.35, -0.1, -1).applyQuaternion(body);
    let wrist = hang, pole = poleHang;
    const w = p.phone;
    let handQ: Quaternion | null = null;
    if (w > 0) {
      // the phone's edge in this hand: x of the phone points to the body's right (the r hand's side)
      const out = s === 1 ? 1 : -1;
      const H = r.hand[s];
      const fd1 = yp.clone().multiplyScalar(0.75).addScaledVector(xp, -out * 0.45).addScaledVector(zp, -0.35).normalize();
      const palm1 = xp.clone().multiplyScalar(-out);
      handQ = aim(new Quaternion(), H.fd, H.palm, fd1, palm1);
      const edge = phonePos.clone().addScaledVector(xp, out * 0.036).addScaledVector(yp, -0.02);
      const wr = edge.addScaledVector(fd1, -0.055).addScaledVector(palm1, -0.018);
      wrist = hang.clone().lerp(wr, w);
      pole = poleHang.clone().lerp(new Vector3(sg * 1, -1.3, -0.3).applyQuaternion(body), w);
    }
    r.ik(I[`upperarm_${k}`], I[`lowerarm_${k}`], I[`hand_${k}`], wrist, pole, back);
    r.fk(I[`hand_${k}`]);
    const hq = r.Q[I[`hand_${k}`]].copy(r.Q[I[`lowerarm_${k}`]]);
    if (handQ) hq.slerp(handQ, w);
    // the fingers
    const H = r.hand[s];
    const c = p.curl + w * 0.45;
    for (const f of ['index', 'middle', 'ring', 'pinky']) {
      let q = hq;
      for (let j = 1; j <= 3; j++) {
        const b = I[`${f}_0${j}_${k}`];
        r.fk(b);
        r.Q[b].copy(q).multiply(_q1.setFromAxisAngle(H.axis, H.sign * c * (j === 1 ? 0.8 : 1.1)));
        q = r.Q[b];
      }
    }
    let q = hq;
    for (let j = 1; j <= 3; j++) {
      const b = I[`thumb_0${j}_${k}`];
      r.fk(b);
      r.Q[b].copy(q).multiply(_q1.setFromAxisAngle(H.axis, H.sign * c * 0.25));
      q = r.Q[b];
    }
  }
  const ph = I.phone;
  if (ph !== undefined) {
    r.phoneShown = p.phone > 0.15;
    r.phoneScale = smooth((p.phone - 0.15) / 0.3);
    if (r.phoneShown) {
      r.P[ph].copy(phonePos);
      r.Q[ph].copy(phoneQ);
    } else {
      r.P[ph].copy(r.P[I.hand_r]);
      r.Q[ph].copy(r.Q[I.hand_r]);
    }
  }
  r.commit();
}

// ---- footsteps

interface Step {
  /** the ground point under the ankle, its heading, its foot (0 l, 1 r) */
  x: number; y: number; z: number; yaw: number; foot: number;
  /** the walker's line's point here (the pelvis rides over these) */
  cx: number; cz: number;
  /** a step up or down from the one before (m) */
  rise: number;
}

class Walker {
  readonly rig: Rig;
  readonly steps: Step[] = [];
  /** the phase's knots: time (s into the route) to phase (steps) */
  readonly kt: number[] = [];
  readonly kp: number[] = [];
  /** the stops: their time span and what is done there */
  readonly acts: { t0: number; t1: number; act: string; yaw: number }[] = [];
  readonly duration: number;
  readonly period: number;
  readonly start: number;
  hipY = NaN;
  lastT = -1;

  constructor(rig: Rig, route: RouteRec, party: PartyRec, k: number, heightAt: (x: number, z: number) => number) {
    this.rig = rig;
    this.period = party.period;
    this.start = party.start + party.lag[k] / party.speed;
    const pts = route.pts;
    const s: number[] = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = s[s.length - 1];
    const at = (t: number): { x: number; z: number; y: number | null; tx: number; tz: number } => {
      let i = 1;
      let lo = 1, hi = s.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (s[m] < t) lo = m + 1;
        else hi = m;
      }
      i = lo;
      const f = clamp((t - s[i - 1]) / Math.max(1e-6, s[i] - s[i - 1]), 0, 1);
      const a = pts[i - 1], b = pts[i];
      const ya = a[2], yb = b[2];
      const y = ya !== null && yb !== null ? lerp(ya, yb, f) : f < 0.5 ? ya : yb;
      const tx = b[0] - a[0], tz = b[1] - a[1];
      const tl = Math.hypot(tx, tz) || 1;
      return { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), y, tx: tx / tl, tz: tz / tl };
    };
    const flight = route.treads.filter((q) => q[1] - q[0] <= TREAD_MAX);
    const lo = flight.length ? Math.min(...flight.map((t) => t[0])) : 1e9;
    const hi = flight.length ? Math.max(...flight.map((t) => t[1])) : -1e9;
    const sideAt = (t: number) => {
      const d = Math.max(lo - SIDE_FADE[0] - t, t - hi - SIDE_FADE[0], 0);
      return party.side[k] * clamp(d / SIDE_FADE[1], 0, 1);
    };
    // (a tread is a step or a landing, 4 m at the most: lookout-walk.json's loop has one from 133 to 356 m, its two ends
    // projected onto the two passes by the top of the steps, which held its walker 2.1 m over 75 m of the ground path,
    // walking over the heath with his shadow 2 m off his feet; pipeline/australia_lookout.py now projects the far end
    // beside the near one. Without it the route's own heights hold: the deck's at its stations, the ground's off them.)
    const treadAt = (t: number) => flight.find((q) => t >= q[0] - 1e-3 && t <= q[1] + 1e-3);
    // the key arcs: the ends, the stops, each tread's middle (a landing longer than 1.2 m takes strides of its own)
    const stride = STRIDE * rig.height * Math.pow(party.speed / 1.2, 0.45);
    const keys = new Set<number>([0, total]);
    for (const q of route.stops) keys.add(q.s);
    for (const [a, b] of flight) {
      if (b - a < 1.2) keys.add((a + b) / 2);
      else {
        keys.add(a + 0.35);
        keys.add(b - 0.35);
      }
    }
    const K = [...keys].sort((a, b) => a - b);
    const arcs: { s: number; stop: number }[] = [{ s: 0, stop: -1 }];
    for (let i = 1; i < K.length; i++) {
      const a = K[i - 1], b = K[i];
      const onStairs = treadAt((a + b) / 2) && b - a < 1.3;
      const n = onStairs ? 1 : Math.max(1, Math.round((b - a) / stride));
      for (let j = 1; j <= n; j++) arcs.push({ s: a + ((b - a) * j) / n, stop: -1 });
      const si = route.stops.findIndex((q) => Math.abs(q.s - b) < 1e-6);
      if (si >= 0) {
        arcs[arcs.length - 1].stop = si;
        // the closing step: the other foot beside it
        arcs.push({ s: b, stop: si });
      }
    }
    // the footsteps
    let foot = 0;
    let prevY = NaN;
    for (let i = 0; i < arcs.length; i++) {
      const a = arcs[i];
      const p = at(a.s);
      const o = sideAt(a.s);
      let yaw = Math.atan2(p.tx, p.tz);
      let nx = -p.tz, nz = p.tx; // the left of travel
      const stopYaw = a.stop >= 0 ? route.stops[a.stop].yaw : NaN;
      // the steps into and out of a stop turn toward the view
      const near = (j: number) => (j >= 0 && j < arcs.length && arcs[j].stop >= 0 ? route.stops[arcs[j].stop].yaw : NaN);
      if (a.stop >= 0) yaw = stopYaw;
      else if (!isNaN(near(i + 1))) yaw = angLerp(yaw, near(i + 1), 0.45);
      else if (!isNaN(near(i - 1))) yaw = angLerp(yaw, near(i - 1), 0.4);
      if (a.stop >= 0) {
        nx = Math.cos(yaw); nz = -Math.sin(yaw); // the body's left at that heading
      }
      const cx = p.x + nx * o, cz = p.z + nz * o;
      const lat = (foot === 0 ? 1 : -1) * (a.stop >= 0 ? 0.115 : FOOT_W);
      const fx = cx + (a.stop >= 0 ? Math.cos(yaw) : nx) * lat, fz = cz + (a.stop >= 0 ? -Math.sin(yaw) : nz) * lat;
      const tr = treadAt(a.s);
      const y = tr ? tr[2] : p.y ?? heightAt(fx, fz);
      this.steps.push({ x: fx, y, z: fz, yaw, foot, cx, cz, rise: isNaN(prevY) ? 0 : y - prevY });
      prevY = y;
      foot = 1 - foot;
    }
    // the times: a step's length over the speed (slower on the steps; starting and stopping eased), the holds
    let t = 0;
    this.kt.push(0);
    this.kp.push(0);
    for (let i = 1; i < this.steps.length; i++) {
      const A = this.steps[i - 1], B = this.steps[i];
      const len = Math.hypot(B.cx - A.cx, B.cz - A.cz);
      const stairs = Math.abs(B.rise) > 0.06;
      let dt = stairs ? (B.rise > 0 ? 0.72 : 0.62) : Math.max(0.32, len / party.speed);
      const ai = arcs[i], an = arcs[i + 1], ap = arcs[i - 1];
      if (ai.stop >= 0 && ap.stop < 0) dt *= 1.25;
      if (an && an.stop >= 0 && ai.stop < 0) dt *= 1.1;
      if (ap.stop >= 0 && ai.stop >= 0) {
        // the closing step lands; then the hold, both feet down (the phase held between the two)
        dt = 0.55;
        t += dt;
        this.kt.push(t);
        this.kp.push(i - 0.45 + 0.0);
        const hold = party.hold[ai.stop] ?? 5;
        this.acts.push({ t0: t, t1: t + hold, act: party.acts[k]?.[ai.stop] ?? 'look', yaw: B.yaw });
        t += hold;
        this.kt.push(t);
        this.kp.push(i - 0.45);
        // and on: the first step away from a stop is a slow one
        t += 0.6;
        this.kt.push(t);
        this.kp.push(i);
        continue;
      }
      if (ap.stop >= 0 && ai.stop < 0 && i >= 2 && arcs[i - 2].stop >= 0) dt *= 1.3;
      t += dt;
      this.kt.push(t);
      this.kp.push(i);
    }
    this.duration = t;
  }

  /** the phase at time t into the route */
  phase(t: number): number {
    const kt = this.kt, kp = this.kp;
    if (t <= kt[0]) return kp[0];
    if (t >= kt[kt.length - 1]) return kp[kp.length - 1];
    let lo = 0, hi = kt.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (kt[m] <= t) lo = m;
      else hi = m;
    }
    return lerp(kp[lo], kp[hi], (t - kt[lo]) / Math.max(1e-6, kt[hi] - kt[lo]));
  }
}

// ---- the poses

const pose0 = (): Pose => ({
  pelvis: new Vector3(), yaw: 0, twist: 0, lean: 0, look: [0, 0],
  ankle: [new Vector3(), new Vector3()], foot: [new Quaternion(), new Quaternion()], ball: [new Quaternion(), new Quaternion()],
  swing: [0, 0], phone: 0, curl: 0.3,
});

/** a foot planted flat on a footstep (ground point g, heading yaw), the heel lifted by `heel` about the ball, or the
 *  toes lifted by `toe` about the heel */
function plant(r: Rig, s: number, gx: number, gy: number, gz: number, yaw: number, heel: number, toe: number, ankle: Vector3, foot: Quaternion, ball: Quaternion): void {
  const k = s === 0 ? 'l' : 'r';
  const I = r.idx;
  const yq = yawQ(_q2, yaw);
  const ay = r.rest[I[`foot_${k}`]].y;
  const flat = _v4.set(gx, gy + ay, gz);
  const lat = _v5.copy(X).applyQuaternion(yq);
  if (heel > 0) {
    const bo = new Vector3().subVectors(r.rest[I[`ball_${k}`]], r.rest[I[`foot_${k}`]]).applyQuaternion(yq);
    const B = flat.clone().add(bo);
    const rot = new Quaternion().setFromAxisAngle(lat, r.heelSign * heel);
    ankle.copy(flat).sub(B).applyQuaternion(rot).add(B);
    foot.copy(rot).multiply(yq);
    ball.copy(yq);
  } else if (toe > 0) {
    const H = flat.clone().setY(gy + 0.02).addScaledVector(new Vector3(0, 0, -0.045).applyQuaternion(yq), 1);
    const rot = new Quaternion().setFromAxisAngle(lat, -r.heelSign * toe);
    ankle.copy(flat).sub(H).applyQuaternion(rot).add(H);
    foot.copy(rot).multiply(yq);
    ball.copy(foot);
  } else {
    ankle.copy(flat);
    foot.copy(yq);
    ball.copy(yq);
  }
}

/** A walker's pose at time t into its route (THE WALK). */
function walkPose(w: Walker, t: number, p: Pose, dt: number): void {
  const r = w.rig;
  const S = w.steps;
  const phi = w.phase(t);
  const n = S.length;
  // each foot: its stance (the footstep it is on, of its own) or its swing between two
  for (let s = 0; s < 2; s++) {
    // the latest footstep of this foot whose heel strike (its index - STANCE) has come
    let k = -1;
    for (let i = Math.min(n - 1, Math.floor(phi + STANCE) + 1); i >= 0; i--) {
      if (S[i].foot === s && i - STANCE <= phi) {
        k = i;
        break;
      }
    }
    // (before its first footstep, a foot comes from one a stride behind the first: the walk is under way when the
    // route starts, past the cut's edge)
    const f0 = S[0];
    const back = n > 1 ? Math.hypot(S[1].cx - f0.cx, S[1].cz - f0.cz) * 2 : 0.7;
    const A = k >= 0 ? S[k] : { ...f0, x: f0.x - Math.sin(f0.yaw) * back + (f0.foot === s ? 0 : (s === 0 ? 1 : -1) * Math.cos(f0.yaw) * 2 * FOOT_W), z: f0.z - Math.cos(f0.yaw) * back - (f0.foot === s ? 0 : (s === 0 ? 1 : -1) * Math.sin(f0.yaw) * 2 * FOOT_W), foot: s };
    if (k < 0) k = s === f0.foot ? -2 : -1;
    const w0 = phi - k;
    const stairs = Math.abs(A.rise) > 0.06 || (k + 2 < n && Math.abs(S[k + 2].y - A.y) > 0.06);
    const HEEL = stairs ? 0.22 : 0.62, TOE = stairs ? 0.04 : 0.28;
    if (w0 <= STANCE || k + 2 >= n) {
      // down: toes coming down after the heel strike, flat, the heel lifting before toe-off
      const ws = Math.min(w0, STANCE);
      const toe = ws < -0.47 ? TOE * smooth((-0.47 - ws) / 0.15) : 0;
      const heel = ws > 0.22 && k + 2 < n ? HEEL * smooth((ws - 0.22) / (STANCE - 0.22)) : 0;
      plant(r, s, A.x, A.y, A.z, A.yaw, heel, toe, p.ankle[s], p.foot[s], p.ball[s]);
    } else {
      // in the air, from toe-off on A to heel strike on B
      const B = S[Math.max(0, k + 2)];
      const u = clamp((w0 - STANCE) / (2 - 2 * STANCE), 0, 1);
      const a0 = new Vector3(), f0 = new Quaternion(), b0 = new Quaternion();
      const a1 = new Vector3(), f1 = new Quaternion(), b1 = new Quaternion();
      plant(r, s, A.x, A.y, A.z, A.yaw, HEEL, 0, a0, f0, b0);
      plant(r, s, B.x, B.y, B.z, B.yaw, 0, TOE, a1, f1, b1);
      const e = smooth(u);
      const dy = a1.y - a0.y;
      const up = dy > 0.04 ? Math.pow(u, 0.55) : dy < -0.04 ? Math.pow(u, 1.7) : e;
      p.ankle[s].set(lerp(a0.x, a1.x, e), a0.y + dy * up + (0.055 + 0.04 * (stairs ? 1 : 0)) * Math.sin(Math.PI * u), lerp(a0.z, a1.z, e));
      p.foot[s].slerpQuaternions(f0, f1, u);
      p.ball[s].slerpQuaternions(b0, b1, u);
    }
  }
  // the pelvis over the walker's line between the footsteps (Catmull-Rom through their line's points), its heading
  const i0 = clamp(Math.floor(phi), 0, n - 1), i1 = Math.min(n - 1, i0 + 1);
  const im = Math.max(0, i0 - 1), ip = Math.min(n - 1, i1 + 1);
  const f = phi - Math.floor(phi);
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
  const cx = cr(S[im].cx, S[i0].cx, S[i1].cx, S[ip].cx), cz = cr(S[im].cz, S[i0].cz, S[i1].cz, S[ip].cz);
  const gy = lerp(S[i0].y, S[i1].y, smooth(f));
  const yaw = angLerp(S[i0].yaw, S[i1].yaw, smooth(f));
  // how much it is walking (0 while held at a stop)
  const held = w.kp.length > 1 ? Math.abs(w.phase(t + 0.05) - phi) < 1e-4 : true;
  const go = held ? 0 : 1;
  const bob = go * 0.017 * Math.cos(2 * Math.PI * phi);
  // (toward the foot that is down: footstep i is foot i % 2, the left at even i)
  const sway = go * 0.024 * Math.cos(Math.PI * phi);
  const yq = yawQ(_q1, yaw);
  const left = new Vector3(1, 0, 0).applyQuaternion(yq);
  let hip = gy + r.rest[r.idx.pelvis].y - 0.03 * go + bob;
  // low enough that each planted leg reaches its foot
  const L = (r.legLen[0] + r.legLen[1]) * 0.985;
  for (let s = 0; s < 2; s++) {
    const k = s === 0 ? 'l' : 'r';
    const off = new Vector3().subVectors(r.rest[r.idx[`thigh_${k}`]], r.rest[r.idx.pelvis]).applyQuaternion(yq);
    const hx = cx + left.x * sway + off.x, hz = cz + left.z * sway + off.z;
    const a = p.ankle[s];
    const h2 = (a.x - hx) ** 2 + (a.z - hz) ** 2;
    if (h2 < L * L) hip = Math.min(hip, a.y + Math.sqrt(L * L - h2) - off.y);
  }
  if (isNaN(w.hipY) || dt <= 0 || dt > 0.5 || Math.abs(t - w.lastT - dt) > 0.5) w.hipY = hip;
  else w.hipY = Math.min(hip, w.hipY + (hip - w.hipY) * (1 - Math.exp(-dt * 14)));
  w.lastT = t;
  p.pelvis.set(cx + left.x * sway, w.hipY, cz + left.z * sway);
  p.yaw = yaw;
  // the arms against the legs; the hips turn with the forward leg, the shoulders against them
  // (the left arm furthest back as the left heel strikes, at phi = 2j - STANCE)
  const sL = -Math.cos(Math.PI * (phi + STANCE));
  p.swing[0] = go * sL;
  p.swing[1] = -go * sL;
  p.twist = go * 0.08 * sL;
  p.lean = 0.035 * go + (S[i1].y < S[i0].y - 0.06 ? 0.05 : 0);
  // the stop's act
  let phone = 0, look: [number, number] = [0, S[i1].y < S[i0].y - 0.06 ? 0.22 : 0.06];
  for (const a of w.acts) {
    if (t >= a.t0 - 0.2 && t <= a.t1 + 0.2) {
      const u = Math.min(smooth((t - a.t0 - 0.25) / 0.9), smooth((a.t1 - 0.2 - t) / 0.7));
      if (a.act === 'photo') {
        phone = u;
        look = [0, lerp(look[1], 0.1, u)];
      } else {
        look = [0.35 * Math.sin((t - a.t0) * 0.6) * u, 0.02];
      }
    }
  }
  p.phone = phone;
  p.look = look;
  p.curl = 0.3;
}

/** One standing at the rail (THE FIGURES' seven): feet apart, the weight shifting, the head turning, the phone up or not. */
function standPose(r: Rig, rec: StaticRec, t: number, ph: number, p: Pose): void {
  const yaw = rec.yaw;
  const yq = yawQ(_q1, yaw);
  const left = new Vector3(1, 0, 0).applyQuaternion(yq);
  const fwd = new Vector3(0, 0, 1).applyQuaternion(yq);
  const stance = 0.13;
  const spread = (s: number) => (s === 0 ? 1 : -1) * stance;
  for (let s = 0; s < 2; s++) {
    const turn = (s === 0 ? 1 : -1) * 0.12;
    plant(r, s, rec.x + left.x * spread(s) + fwd.x * (s === 0 ? 0.03 : -0.02), rec.y, rec.z + left.z * spread(s) + fwd.z * (s === 0 ? 0.03 : -0.02), yaw + turn, 0, 0, p.ankle[s], p.foot[s], p.ball[s]);
  }
  // the weight: from one leg to the other on its own slow rate
  const shift = Math.sin(t * (0.05 + 0.05 * ((ph * 13.1) % 1)) + ph * 57);
  const sway = 0.035 * shift;
  p.pelvis.set(rec.x + left.x * sway, rec.y + r.rest[r.idx.pelvis].y - 0.012 - 0.01 * Math.abs(shift), rec.z + left.z * sway);
  const L = (r.legLen[0] + r.legLen[1]) * 0.985;
  for (let s = 0; s < 2; s++) {
    const k = s === 0 ? 'l' : 'r';
    const off = new Vector3().subVectors(r.rest[r.idx[`thigh_${k}`]], r.rest[r.idx.pelvis]).applyQuaternion(yq);
    const a = p.ankle[s];
    const h2 = (a.x - p.pelvis.x - off.x) ** 2 + (a.z - p.pelvis.z - off.z) ** 2;
    p.pelvis.y = Math.min(p.pelvis.y, a.y + Math.sqrt(Math.max(0, L * L - h2)) - off.y);
  }
  p.yaw = yaw;
  p.twist = -0.03 * shift;
  p.lean = 0.02;
  const turnHead = clamp(Math.sin(t * (ph * 0.17 + 0.19) + ph * 40) * 0.62 + Math.sin(t * (((ph * 7.3) % 1) * 0.06 + 0.07) + ph * 91) * 0.45, -1, 1);
  const phone = rec.pose === 'phone';
  p.look = phone ? [0.05 * turnHead, 0.1] : [0.5 * turnHead, 0.04];
  p.swing = [0, 0];
  p.phone = phone ? 1 : 0;
  p.curl = 0.32;
}

// ---- the build

export interface PeopleInfo {
  count: number;
  walkers: number;
  bytes: number;
  triangles: Record<string, number>;
  people: () => unknown;
}

export function buildPeople(ctx: IslandContext, group: Group, deck: Mesh, statics: StaticRec[], walkers: WalkersRec, cam: Vector3): Promise<PeopleInfo | null> {
  const mode = ctx.query.get('tourists');
  if (mode === '0') return Promise.resolve(null);
  const clockShift = Number(ctx.query.get('walkt') ?? 0) || 0;
  const parties: PartyRec[] = mode === 'still' ? [] : [...walkers.parties];
  if (mode === 'busy') {
    // two more parties: the loop's walker again, half a period on, and the east walker the other way round its period
    for (const q of walkers.parties.slice(1, 3)) parties.push({ ...q, start: q.start + q.period / 2 });
  }
  return Promise.all([loadFile(`${BASE}/${ctx.query.get('figures') === 'old' ? 'figures-old' : 'figures'}.bin`), new TextureLoader().loadAsync(`${BASE}/${ctx.query.get('suitfill') === 'old' ? 'atlas-suitfill-old' : 'atlas'}.webp`)]).then(([file, atlas]) => {
    atlas.colorSpace = SRGBColorSpace;
    atlas.anisotropy = 8;
    atlas.generateMipmaps = true;
    const fo = Number(ctx.query.get('figoffset'));
    const mat = peopleMaterial(atlas, ctx.query.get('figshadow') === 'old', ctx.query.has('figoffset') && Number.isFinite(fo) ? fo : null);
    const byName = new Map(file.figures.map((f) => [f.name, f]));
    const holder = new Object3D();
    holder.name = 'australia tourists';
    group.add(holder);
    const rigs: { rig: Rig; place: Vector3; stand?: StaticRec; walk?: Walker; ph: number; pose: Pose }[] = [];
    let ph = 0.137;
    const make = (name: string) => {
      const f = byName.get(name);
      const g = file.geos.get(name);
      if (!f || !g) return null;
      const r = new Rig(f, g, mat);
      holder.add(r.root);
      return r;
    };
    for (const rec of statics) {
      const r = make(rec.fig);
      if (!r) continue;
      rigs.push({ rig: r, place: new Vector3(rec.x, rec.y + 0.9, rec.z), stand: rec, ph, pose: pose0() });
      ph = (ph + 0.618034) % 1;
    }
    const used = new Set<string>();
    for (const q of parties) {
      q.figs.forEach((name, k) => {
        // (a party walked twice under ?tourists=busy wears the same people: the second time, two of the others)
        const spare = [...byName.keys()].filter((n) => n.startsWith('w-') && !used.has(n));
        const nm = used.has(name) ? spare[0] ?? name : name;
        used.add(nm);
        const r = make(nm);
        if (!r) return;
        const w = new Walker(r, walkers.routes[q.route], q, k, (x, z) => ctx.heightAt(x, z));
        rigs.push({ rig: r, place: new Vector3(), walk: w, ph, pose: pose0() });
        ph = (ph + 0.618034) % 1;
      });
    }
    let reach = ctx.detailMax ? LEVELS_MAX : LEVELS;
    if (ctx.detailMax) ctx.lifted('australia lookout people: the near figures within 200 m, the mid to 800 m, the low beyond (was 30, 120 and 520 m)');
    const onTier = (t: number) => {
      if (!ctx.detailMax) reach = t >= 3 ? LEVELS_LOW_TIER : LEVELS;
    };
    onTier(ctx.governor.tier);
    ctx.onDispose(ctx.governor.onChange((t) => onTier(t)));
    const LV = ['near', 'mid', 'low'] as const;
    let casting: Object3D[] = [];
    // Their own map's bias (types.ts, ctx.shadows.movingBias): a walker close up is its own receiver at a texel of about
    // a millimetre, and at that texel's bias alone its shirt, face and trousers came out striped. At 4 m on the deck
    // (November 6): 1 cm of depth and normal bias left a trace at the collar, 2 cm none, the collar's shadow on the
    // shoulder kept and the feet's shadows meeting the boards; depth alone (1.5 to 3 cm) dimmed the whole shirt. Lab:
    // ?moverbias=0 a texel's, as Abisko's team has it.
    // (Their normal bias now comes from the material, SELF_OFFSET, in every map: SHADOWS.)
    if (ctx.query.get('moverbias') !== '0') ctx.shadows.movingBias = { depth: 0.02, normal: ctx.query.get('figshadow') === 'old' ? 0.02 : 0 };
    const others = () => ctx.shadows.moving.filter((o) => !rigs.some((q) => q.rig.root === o));
    const camDir = new Vector3();
    const frustum = new Frustum();
    const viewM = new Matrix4();
    const probe = new Sphere(new Vector3(), 4);
    let lastT = 0;
    const update = (dt: number, tAll: number) => {
      const t = tAll + clockShift;
      ctx.camera.getWorldDirection(camDir);
      ctx.camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewM.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse));
      // where each is, and its level
      let nearest = Infinity;
      for (const q of rigs) {
        if (q.walk) {
          const w = q.walk;
          const local = ((((t - w.start) % w.period) + w.period) % w.period);
          q.place.set(NaN, NaN, NaN);
          if (local <= w.duration) {
            const phi = w.phase(local);
            const s = w.steps[clamp(Math.round(phi), 0, w.steps.length - 1)];
            q.place.set(s.cx, s.y + 0.9, s.cz);
          }
        }
        const d = isNaN(q.place.x) ? Infinity : q.place.distanceTo(cam);
        (q as { d?: number }).d = d;
        if (d < nearest) nearest = d;
      }
      const castR = clamp(nearest * CAST[0], CAST[1], CAST[2]);
      const nowCasting: Object3D[] = [];
      for (const q of rigs) {
        const d = (q as { d?: number }).d ?? Infinity;
        let lv = reach.findIndex((r, i) => d < r * (i === q.rig.level ? 1.1 : 1));
        if (lv < 0 || !isFinite(d)) lv = 3;
        const r = q.rig;
        if (lv !== r.level) {
          // (one standing at a rail is a still caster in the slab's and near maps: shown or hidden, they are drawn again)
          if (q.stand && (lv < 3) !== (r.level >= 0 && r.level < 3)) ctx.shadows.invalidate();
          r.level = lv;
          r.root.visible = lv < 3;
          r.mesh.castShadow = !!q.stand && lv < 3;
          if (lv < 3) r.mesh.geometry = r.levels[LV[lv]].geo;
        }
        if (lv >= 3) continue;
        // out of the view (a 4 m sphere round it, for a shadow falling into it): not posed this frame, its bones as
        // they were (his start view: all of them behind the camera)
        if (!frustum.intersectsSphere(probe.set(q.place, 4))) {
          r.mesh.castShadow = !!q.stand;
          continue;
        }
        // its pose
        if (q.walk) {
          const w = q.walk;
          const local = ((((t - w.start) % w.period) + w.period) % w.period);
          walkPose(w, local, q.pose, dt);
        } else if (q.stand) standPose(r, q.stand, t, q.ph, q.pose);
        solve(r, q.pose);
        // a walker's shadow: a moving caster while in front of the camera and within reach
        if (q.walk) {
          const toward = _v1.copy(q.place).sub(cam);
          const cast = toward.dot(camDir) > -2 && d < castR;
          r.mesh.castShadow = cast;
          if (cast) nowCasting.push(r.root);
        }
      }
      const same = nowCasting.length === casting.length && nowCasting.every((o, i) => o === casting[i]);
      if (!same) {
        casting = nowCasting;
        ctx.shadows.moving = [...others(), ...casting];
      }
      lastT = t;
    };
    ctx.onFrame((dt, t) => update(dt, t));
    // every level drawn once in the reveal's compile
    ctx.forCompile(() => {
      const was = rigs.map((q) => [q.rig.root.visible, q.rig.mesh.geometry] as const);
      for (const q of rigs) {
        q.rig.root.visible = true;
      }
      return () => rigs.forEach((q, i) => {
        q.rig.root.visible = was[i][0];
        q.rig.mesh.geometry = was[i][1];
      });
    });
    const tris: Record<string, number> = {};
    for (const lv of LV) tris[lv] = [...file.geos.values()].reduce((a, g) => a + (g[lv]?.tris ?? 0), 0);
    const ray = new Raycaster();
    const down = new Vector3(0, -1, 0);
    return {
      count: rigs.length,
      walkers: rigs.filter((q) => q.walk).length,
      bytes: file.bytes,
      triangles: tris,
      people: () => {
        deck.updateMatrixWorld(true);
        return rigs.map((q) => {
          const r = q.rig;
          const feet = [0, 1].map((s) => {
            const k = s === 0 ? 'l' : 'r';
            const b = r.idx[`ball_${k}`];
            const a = r.P[r.idx[`foot_${k}`]];
            // the sole under the ankle: the ankle less its rest height; the deck's top or the ground under it
            const sole = a.y - r.rest[r.idx[`foot_${k}`]].y * Math.cos(0);
            ray.set(new Vector3(a.x, a.y + 1.5, a.z), down);
            const hit = ray.intersectObject(deck, false)[0];
            const under = hit ? hit.point.y : ctx.heightAt(a.x, a.z);
            return { sole: +sole.toFixed(3), under: +under.toFixed(3), on: hit ? 'deck' : 'ground', ball: +r.P[b].y.toFixed(3), xz: [+a.x.toFixed(3), +a.z.toFixed(3)] };
          });
          return {
            fig: r.name, level: ['near', 'mid', 'low', 'none'][r.level], walking: !!q.walk,
            at: [+r.P[r.idx.pelvis].x.toFixed(2), +r.P[r.idx.pelvis].y.toFixed(2), +r.P[r.idx.pelvis].z.toFixed(2)],
            phase: q.walk ? +q.walk.phase(((((lastT - q.walk.start) % q.walk.period) + q.walk.period) % q.walk.period)).toFixed(2) : null,
            plan: q.walk ? { start: +q.walk.start.toFixed(2), period: q.walk.period, duration: +q.walk.duration.toFixed(1), acts: q.walk.acts.map((a) => [+a.t0.toFixed(1), +a.t1.toFixed(1), a.act]) } : null,
            feet,
          };
        });
      },
    };
  });
}
