// Who is in a party and how they pass the time: a pose for a while, then another, and in company whoever is talking talks.
// All of it follows from the clock and a seed, so that the same moment always looks the same.
import * as THREE from 'three/webgpu';
import type { KinDoc, SpotDoc } from './folk';
import type { People, PersonAt } from './people';
import { ACTS, GRIP_ALONG, GRIP_OUT, type Act } from './person-acts';
import { ARM_OUT, IDLE_SECONDS, bindJoints, type Doable } from './person-gait';
import { BONE } from './person-rig';
import { hash } from './roads';
import type { Things } from './doings-gear';
import type { GearName } from './doings-props';

const V = THREE.Vector3, Q = THREE.Quaternion;
export type V3 = THREE.Vector3;
const TAU = Math.PI * 2, HAND = BONE.HAND_L;
export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const pick = <T>(l: readonly T[], r: number): T => l[Math.min(l.length - 1, Math.floor(r * l.length))];
/** The one a luck of r falls on, by weight. */
export const weigh = (w: readonly number[], r: number): number => { let s = 0; for (const v of w) s += v; let q = r * s; for (let i = 0; i < w.length; i++) if ((q -= w[i]) < 0) return i; return w.length - 1; };
/** How somebody stands who would be on their way if anybody went about (Street.life): alone, or with others, where most only listen. */
const ALONE: readonly (Doable | undefined)[] = ['phone', 'phone', 'phone', 'pockets', 'pockets', 'crossed', 'hip', 'photo', 'behind', undefined], TOGETHER: readonly (Doable | undefined)[] = [undefined, undefined, undefined, 'pockets', 'crossed', 'hip', 'phone'];
export const rest = (seed: number, company: boolean, child = false): Doable | undefined => (child ? undefined : pick(company ? TOGETHER : ALONE, hash(seed, 503)));
/** How long one round of an act is, seconds; for those that go by metres, metres. */
export const lengthOf = (a: Doable): number => (ACTS as Record<string, { seconds: number }>)[a]?.seconds ?? IDLE_SECONDS;

/** Colours cloth is dyed: strong ones, and quiet ones. */
export const BRIGHT = [0xc8402f, 0xe07a2a, 0xe8b93a, 0x3f8f5a, 0x2f7fa8, 0x274b8a, 0x7b4a8c, 0xd8597a, 0x36a39a, 0xb52f4a], QUIET = [0xe6dfcf, 0xcfc4ac, 0x9fae9c, 0x8fa3b3, 0x6f7f8c, 0xb58f72, 0x4f5f58, 0xd8cdb8], PALE = [0xf4f1ea, 0xeee7d8, 0xf0f0ee];

// ------------------------------------------------------------------------------------------------------------- a party

/** People who are together, and what they have with them. */
export interface Party {
  x: number; z: number; /** how far it spreads from there */ r: number;
  /** how high they are, if not on the ground */
  y?: number;
  people: PersonAt[];
  /** metres to each side that whoever comes along must leave free, of a company strolling about */
  band?: number;
  /** for those who go about: where they are by now, before anybody is moved */
  find?(t: number): void;
  /** put everybody where they are at a time */
  move(t: number): void;
  /** and what goes with them */
  show?(t: number, h: Hands): void;
  /** a lamp they have hung up, and the ground under it */
  lamp?: { x: number; y: number; z: number; ground: number; lumen: number; tone: [number, number, number] };
  /** what stays when they go home */
  stays?(t: number, h: Hands): void;
}

export interface Look { kin?: KinDoc; child?: boolean; female?: boolean; height?: number; wear?: SpotDoc['wear']; free?: boolean; cover?: SpotDoc['cover']; clan?: number; blood?: boolean; nth?: number; kit?: PersonAt['kit']; age?: number }

/** Picks people out of those a place has. */
export class Cast {
  private next = 1;
  constructor(readonly kins: KinDoc[], readonly spot: SpotDoc) {}

  kin(seed: number): KinDoc | undefined {
    const l = this.spot.kin ? this.kins.filter((k) => k.id === this.spot.kin) : this.kins;
    return l.length ? l[weigh(l.map((k) => k.share), hash(seed, 501))] : undefined;
  }
  /** Somebody, at rest at the origin until they are moved. */
  one(seed: number, o: Look = {}): PersonAt {
    const kin = o.kin ?? this.kin(seed), child = o.child ?? false, female = o.female ?? hash(seed, 502) < (child ? 0.5 : kin?.women ?? 0.5);
    return { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, seed: 1000 + Math.floor(hash(seed, 503) * 1e6) + this.next++, child, female, kin: kin?.id, wear: o.wear ?? this.spot.wear, cover: o.cover ?? this.spot.cover, clan: o.clan, blood: o.blood, nth: o.nth, kit: o.kit, age: o.age, free: o.free ?? true, same: true, ...(o.height ? { height: o.height } : {}) };
  }
  /** Children come with grown-ups: a few who go about together, the grown ones first. `most` is how many there is room for. */
  company(seed: number, most: number, o: Look = {}, alone = 0.35): PersonAt[] {
    const kin = this.kin(seed), young = kin?.ages[0] ?? 0.15, sum = kin ? kin.ages.reduce((a, b) => a + b, 0) || 1 : 1, r = hash(seed, 504);
    if (most < 2 || r < alone) return [this.one(seed, { kin, ...o })];
    if (most > 2 && hash(seed, 505) < Math.min(0.6, (young / sum) * 2.6)) {
      const both = hash(seed, 506) < 0.6, n = Math.min(most - (both ? 2 : 1), 1 + Math.floor(hash(seed, 507) * 2.4)), of = { kin, clan: seed, blood: true, ...o }, l = [this.one(seed, { ...of, nth: 0, female: true, age: 26 + hash(seed, 510) * 16 })];
      if (both) l.push(this.one(seed + 1, { ...of, nth: 1, blood: false, female: false, age: 28 + hash(seed, 510) * 18 }));
      for (let i = 0; i < n; i++) l.push(this.one(seed + 2 + i, { ...of, nth: 2 + i, child: true }));
      return l;
    }
    if (most === 2 || r < alone + (1 - alone) * 0.55) return [this.one(seed, { kin, clan: seed, nth: 0, ...o, female: true }), this.one(seed + 1, { kin, clan: seed, nth: 1, ...o, female: hash(seed, 508) < 0.35 })];
    return Array.from({ length: Math.min(most, 3 + Math.floor(hash(seed, 509) * 3)) }, (_, i) => this.one(seed + i, { kin, clan: seed, nth: i, ...o }));
  }
}

// ---------------------------------------------------------------------------------------------------------- passing time

export interface Role { p: PersonAt; seed: number; /** what they do when nothing is up, and what they do when it is their turn to speak */ calm: readonly Doable[]; say?: readonly Doable[] }
const FADE = 1.0;
/** How somebody stands who stands on a slope: by which way it climbs as they face. */
export const footed = (height: (x: number, z: number) => number, x: number, z: number, yaw: number): Doable | undefined => {
  const e = 0.35, gx = (height(x + e, z) - height(x - e, z)) / (2 * e), gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
  if (gx * gx + gz * gz < 0.13 * 0.13) return undefined;
  const ahead = gx * Math.sin(yaw) + gz * Math.cos(yaw), left = gx * Math.cos(yaw) - gz * Math.sin(yaw);
  return Math.abs(ahead) > Math.abs(left) ? (ahead > 0 ? 'slopeUp' : 'slopeDown') : left > 0 ? 'slopeL' : 'slopeR';
};
/** ways of standing that want level ground */
export const UPRIGHT = new Set<Doable>(['left', 'right', 'pockets', 'crossed', 'clasped', 'hip', 'behind']);

/** What somebody does in the k-th while. */
function doing(l: readonly Role[], i: number, k: number, key: number): Doable {
  const r = l[i], calm = (a: Doable): Doable => (r.p.brace && UPRIGHT.has(a) ? r.p.brace : a);
  // one speaks, and now and then nobody does
  if (r.say && l.length > 1) { const q = hash(k, key + 1); if (q < 0.86 && Math.floor((q / 0.86) * l.length) === i) return pick(r.say, hash(k + r.seed, 511)); }
  return calm(pick(r.calm, hash(Math.floor((k + (r.seed % 5)) / (l.length > 1 && r.say ? 3 : 1)) * 7 + r.seed, 512)));
}
/** A company passing the time: who does what changes every `long` seconds, one pose easing into the next. */
export function live(l: readonly Role[], t: number, long: number, key: number): void {
  const T = long * (0.85 + 0.3 * hash(key, 513)), u = t / T + hash(key, 514) + 50, k = Math.floor(u), left = (1 - (u - k)) * T;
  for (let i = 0; i < l.length; i++) {
    const { p, seed } = l[i], a = doing(l, i, k, key), b = left < FADE ? doing(l, i, k + 1, key) : a, off = hash(seed, 515);
    p.act = a; p.turn = t / lengthOf(a) + off; p.over = 0;
    // eased into the moment the next one will be at when it takes over
    if (b !== a) { p.next = b; p.nextTurn = (t + left) / lengthOf(b) + off; p.over = smooth(0, 1, 1 - left / FADE); }
  }
}
/** One act and nothing else, each at their own point in it. */
export const steady = (p: PersonAt, a: Doable, t: number, off = hash(p.seed, 516)): void => { p.act = a; p.turn = t / lengthOf(a) + off; p.over = 0; };

// --------------------------------------------------------------------------------------------------------- hands and things

/** Seats: how high each body's own is, for its size (person-acts.ts). */
const seatOf = (p: PersonAt): number => (p.act === 'sitDangle' ? 0.69 : p.female || p.child ? 0.505 : 0.468);
/** Sit someone on a seat so high above the ground at y: what does not fit is shared by the seat and the feet. */
export const sit = (p: PersonAt, people: People, y: number, seat: number): void => { p.y = y + (seat - seatOf(p) * people.scale(p)) * (p.act === 'sitDangle' ? 1 : 0.65); };

/** Where hands are, and things put into them. */
export class Hands {
  readonly at = new V(); readonly to = new V();
  private readonly a = new V(); private readonly b = new V(); private readonly c = new V(); private readonly m = new THREE.Matrix4();
  readonly q = new Q(); private readonly r = new Q();
  private readonly grips: V3[][];
  time = 0;
  constructor(readonly people: People, readonly things: Things) {
    this.grips = [false, true].map((f) => { const j = bindJoints(f); return [1, -1].map((s, i) => j[HAND + i].clone().add(new V(s * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0).multiplyScalar(GRIP_ALONG)).add(new V(-s * Math.cos(ARM_OUT), -Math.sin(ARM_OUT), 0).multiplyScalar(GRIP_OUT))); });
  }
  /** The middle of what a hand closes on (0 left, 1 right), into `at`; which way it runs, toward the thumb, into `to`; how the hand is turned into q. */
  grip(p: PersonAt, i: number, at = this.at): V3 {
    this.people.bone(p, HAND + i, this.time, at.copy(this.grips[p.female || p.child ? 1 : 0][i]), this.q);
    this.to.set(0, 0, 1).applyQuaternion(this.q);
    return at;
  }
  /** Turn so that +z runs along a direction and +y is as near `up` as it can be. */
  aim(d: V3, up: V3, q = this.r): THREE.Quaternion {
    const z = this.a.copy(d).normalize(), x = this.b.crossVectors(up, z);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0); else x.normalize();
    return q.setFromRotationMatrix(this.m.makeBasis(x, this.c.crossVectors(z, x), z));
  }
  flat(yaw: number): THREE.Quaternion { return this.r.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); }
  put(n: GearName, x: number, y: number, z: number, yaw: number, one?: number, two?: number, size?: number, roll?: number, stretch?: number): void { this.things.put(n, x, y, z, this.flat(yaw), one, two, size, roll, stretch); }
  /** A long tool in both hands: the right one `first` from its butt, the left further on, or the other way about. */
  tool(n: GearName, p: PersonAt, first: number, one?: number, leftFirst = false): void {
    const s = this.people.scale(p), l = this.grip(p, leftFirst ? 1 : 0, this.left), r = this.grip(p, leftFirst ? 0 : 1), d = this.dir.copy(l).sub(r);
    if (d.lengthSq() < 1e-4) return;
    d.normalize();
    this.things.put(n, r.x - d.x * first * s, r.y - d.y * first * s, r.z - d.z * first * s, this.aim(d, UP), one, undefined, s);
  }
  private readonly left = new V(); private readonly dir = new V();
  /** Something held in one fist, its own +z along it toward the thumb, or away from it. */
  fist(n: GearName, p: PersonAt, i: number, one?: number, two?: number, back = false): V3 {
    const g = this.grip(p, i);
    if (back) this.to.negate();
    this.things.put(n, g.x, g.y, g.z, this.aim(this.to, UP), one, two, this.people.scale(p));
    return g;
  }
}
export const UP = new V(0, 1, 0);
export const turnBy = (yaw: number, x: number, z: number): [number, number] => [x * Math.cos(yaw) + z * Math.sin(yaw), z * Math.cos(yaw) - x * Math.sin(yaw)];
export const wrap = (a: number): number => a - Math.round(a / TAU) * TAU;
export type { Act };
