// Parties on the move: along paths and roads and back again, wandering about a square, swimming, paddling, skiing down.
// Where anybody is follows from the time alone: tables of how long each metre takes, up hill and down, are read backwards.
import * as THREE from 'three/webgpu';
import type { SpotDoc } from './folk';
import type { PersonAt } from './people';
import { BONE } from './person-rig';
import { cycleOf, type Doable } from './person-gait';
import { along, hash, pathOf, type At, type Path } from './roads';
import { BRIGHT, Cast, PALE, live, pick, sit, smooth, steady, turnBy, wrap, type Party, type Role } from './doings-cast';
import type { GearName } from './doings-props';
import { Area, pieces, type Site } from './doings-site';
import type { Ctx } from './doings-lay';

const TAU = Math.PI * 2, clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const need = (c: Ctx, ...n: GearName[]): void => n.forEach((k) => c.things.need(k));

// ----------------------------------------------------------------------------------------------------------- along a line

type Slower = (grade: number) => number;
/** Walkers slow down on slopes, most of all on steep ones, and are quickest a little down hill. */
const FEET: Slower = (g) => Math.max(0.32, Math.exp(-3.5 * Math.abs(g + 0.05)) / 0.84), WHEELS: Slower = (g) => clamp(g > 0 ? 1 / (1 + 14 * g) : 1 - g * 5, 0.35, 1.45), FLAT: Slower = () => 1;

/** Where somebody on a line has got to. */
interface Gone { s: number; dir: 1 | -1; /** 0 at rest .. 1 */ go: number; /** metres since the clock's start, and the same with steps on slopes counted as the shorter ones they are */ far: number; steps: number; /** how far they have turned round for the way back */ turned: number; grade: number }

class Line {
  readonly path: Path; readonly len: number; readonly ring: boolean;
  private readonly n: number; private readonly step: number;
  /** how far to either side of the way there is nothing in the way */
  private readonly room: [Float32Array, Float32Array];
  private readonly time: [Float32Array, Float32Array]; private readonly pace: Float32Array; private readonly grade: Float32Array;
  constructor(site: Site, whole: Path, readonly s0: number, s1: number, slower: Slower) {
    this.path = whole; this.len = s1 - s0;
    const a: At = { x: 0, z: 0, dx: 0, dz: 0 }, n = (this.n = Math.max(2, Math.ceil(this.len)) + 1), d = (this.step = this.len / (n - 1)), h = new Float32Array(n);
    for (let i = 0; i < n; i++) { along(whole, s0 + i * d, a); h[i] = site.height(a.x, a.z); }
    along(whole, s0, a); const x = a.x, z = a.z; along(whole, s1, a);
    this.ring = this.len > 60 && Math.hypot(a.x - x, a.z - z) < 4;
    this.grade = h.map((_, i) => (h[Math.min(n - 1, i + 1)] - h[Math.max(0, i - 1)]) / ((Math.min(n - 1, i + 1) - Math.max(0, i - 1)) * d));
    // the ground's small bumps are not hills
    for (let r = 0; r < 2; r++) this.grade.set(this.grade.map((_, i, g) => (g[Math.max(0, i - 1)] + 2 * g[i] + g[Math.min(n - 1, i + 1)]) / 4));
    // drawn in some metres before a corner and let out as slowly
    this.room = [1, -1].map((side) => {
      let R = new Float32Array(n);
      for (let i = 0; i < n; i++) { along(whole, s0 + i * d, a); let o = 0; while (o < 9 && !site.solid(a.x - a.dz * (o + 0.25) * side, a.z + a.dx * (o + 0.25) * side, 0.25)) o += 0.25; R[i] = o; }
      R = R.map((_, i, q) => { let m = 9; for (let k = -3; k <= 3; k++) m = Math.min(m, q[Math.max(0, Math.min(n - 1, i + k))]); return m; });
      for (let p = 0; p < 6; p++) R = R.map((_, i, q) => (q[Math.max(0, i - 1)] + 2 * q[i] + q[Math.min(n - 1, i + 1)]) / 4);
      return R;
    }) as [Float32Array, Float32Array];
    this.time = [new Float32Array(n), new Float32Array(n)]; this.pace = new Float32Array(n);
    for (let i = 1; i < n; i++) { const g = (this.grade[i] + this.grade[i - 1]) / 2; this.time[0][i] = this.time[0][i - 1] + d / slower(g); this.time[1][i] = this.time[1][i - 1] + d / slower(-g); this.pace[i] = this.pace[i - 1] + d / (1 - Math.min(0.42, Math.abs(g)) * 0.75); }
  }
  /** So far out to one side, or as near to it as walls let anyone. */
  beside(s: number, out: number): number { const R = this.read(this.room[out > 0 ? 0 : 1], clamp((s - this.s0) / this.step, 0, this.n - 1)); return clamp(out, -R, R); }
  private inv(T: Float32Array, v: number): number { let a = 0, b = this.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= v) a = m; else b = m; } return a + clamp((v - T[a]) / (T[b] - T[a] || 1), 0, 1); }
  private read(T: Float32Array, i: number): number { const k = Math.min(this.n - 2, Math.floor(i)); return T[k] + (T[k + 1] - T[k]) * (i - k); }
  /** At a time, for somebody whose pace on the flat is `v`, who rests so long at each end, and set out so many seconds ago. */
  where(t: number, v: number, rest: number, out: Gone, way: 1 | -1 = 1): Gone {
    const F = this.time[0], B = this.time[1], N = this.n - 1, tf = F[N] / v, tb = B[N] / v, P = this.pace[N];
    if (this.ring) {
      const T = way > 0 ? tf : tb, k = Math.floor(t / T), u = (t - k * T) * v, i = way > 0 ? this.inv(F, u) : N - this.inv(this.rev(), u);
      out.s = this.s0 + i * this.step; out.dir = way; out.go = 1; out.turned = 0; out.far = k * this.len + (way > 0 ? i : N - i) * this.step; out.steps = k * P + (way > 0 ? this.read(this.pace, i) : P - this.read(this.pace, i)); out.grade = this.read(this.grade, i) * way;
      return out;
    }
    // stopping and setting off take a moment: half a second's walk is lost at each
    const soft = 0.5, lap = tf + tb + 2 * (rest + soft * 2), k = Math.floor(t / lap);
    let u = t - k * lap, back = false;
    if (u >= tf + soft * 2 + rest) { u -= tf + soft * 2 + rest; back = true; }
    const T = back ? tb : tf, w = 2 * soft, e = T + 2 * soft, q = u < w ? (u * u) / (2 * w) : u < e - w ? u - soft : u < e ? T - (e - u) ** 2 / (2 * w) : T, j = back ? N - this.inv(this.rev(), q * v) : this.inv(F, q * v);
    out.go = u < w ? u / w : u < e - w ? 1 : u < e ? (e - u) / w : 0;
    out.s = this.s0 + j * this.step; out.dir = back ? -1 : 1;
    out.far = k * 2 * this.len + (back ? this.len + (N - j) * this.step : j * this.step); out.steps = k * 2 * P + (back ? 2 * P - this.read(this.pace, j) : this.read(this.pace, j));
    out.turned = u > e ? smooth(0.35, 0.65, (u - e) / rest) : 0;
    out.grade = this.read(this.grade, j) * out.dir * (out.turned > 0.5 ? -1 : 1);
    return out;
  }
  private back: Float32Array | null = null;
  /** Times for the way back, from the far end. */
  private rev(): Float32Array { return (this.back ??= this.time[1].map((_, i, B) => B[this.n - 1] - B[this.n - 1 - i])); }
}

interface Rider { p: PersonAt; /** out from the middle, on the side they keep to, and how long after the first they come */ lat: number; late: number; /** they walk like this, up, down, and stand like this */ gait: 'walk' | 'hike' | 'jog' | 'hold' | 'held' | 'push' | 'bike' | 'race' | 'boat' | 'load' | 'shoulder' | 'child'; stand: Doable; seed: number }
interface Trip { l: Rider[]; v: number; rest: number; off: number; way: 1 | -1; s: number; lat: number }

const HILLS: Partial<Record<Rider['gait'], [flat: Doable | null, up: Doable, down: Doable]>> = { walk: [null, 'up', 'down'], hike: ['hike', 'hikeUp', 'hikeDown'], child: [null, 'up', 'down'] };
const G: Gone = { s: 0, dir: 1, go: 1, far: 0, steps: 0, turned: 0, grade: 0 }, A: At = { x: 0, z: 0, dx: 0, dz: 0 }, B: At = { x: 0, z: 0, dx: 0, dz: 0 };
/** round a turn, in the way of someone going the other way or slower */
const PASS = 2.4;

/** Everybody who goes along one line. */
function lineOf(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, kind = spot.do, wet = kind === 'row', wheels = kind === 'cycle', whole = pathOf(spot.line!, 1), out: Party[] = [], cast = new Cast(c.folk.kin, spot);
  const parts = pieces(site, whole, wet ? (x, z) => site.afloat(x, z, 0.25) : (x, z) => !site.solid(x, z, 0.25) && site.footing(x, z), 14).slice(0, 4);
  if (!parts.length) return out;
  const lines = parts.map(([a, b]) => new Line(site, whole, a, b, wet ? FLAT : wheels ? WHEELS : FEET)), total = lines.reduce((s, l) => s + l.len, 0), trips: Trip[][] = lines.map(() => []);
  along(whole, whole.len / 2, A);
  const verge = site.verge(A.x, A.z), left = /^(GB|IE|JP|AU|NZ|IN|PK|BD|LK|NP|TH|MY|SG|ID|HK|ZA|KE|TZ|UG|CY|MT|JM|TT|BB)$/.test(c.cc) ? -1 : 1, keep = (wheels || kind === 'jog') && verge > 1.6 ? verge - 0.6 : kind === 'promenade' ? 0.85 : wet ? 5 : wheels ? 0.75 : 0.36;
  let n = Math.max(1, Math.ceil(spot.n)), i = 0;
  while (n > 0 && i < 400) {
    const seed = key * 991 + i * 17 + 5;
    let r = hash(seed, 800) * total, q = 0;
    while (q < lines.length - 1 && (r -= lines[q].len) > 0) q++;
    const L = lines[q], l: Rider[] = [], add = (p: PersonAt, lat: number, late: number, gait: Rider['gait'], stand: Doable): void => { l.push({ p, lat, late, gait, stand, seed: p.seed }); };
    let v = 1.25 + hash(seed, 801) * 0.3, rest = 6 + hash(seed, 802) * 14;
    const idle = (p: PersonAt): Doable => pick(['left', 'right', 'hip', 'shade', 'photo', 'clasped'], hash(p.seed, 803));
    if (kind === 'jog') { const m = Math.min(n, hash(seed, 804) < 0.75 ? 1 : 2); v = 2.35 + hash(seed, 805) * 0.75; rest = 3; for (let k = 0; k < m; k++) add(cast.one(seed + k, { child: false, wear: spot.wear ?? 'sport' }), k * 0.75, k * 0.12, 'jog', 'hip'); }
    else if (wheels) { const m = Math.min(n, hash(seed, 804) < 0.7 ? 1 : 2 + Math.floor(hash(seed, 806) * 2)), race = spot.wear === 'sport' || hash(seed, 807) < 0.3; v = race ? 6.6 + hash(seed, 805) * 2 : 4 + hash(seed, 805) * 1.4; rest = 2; for (let k = 0; k < m; k++) add(cast.one(seed + k, { child: false, wear: spot.wear ?? (race ? 'sport' : undefined) }), (hash(seed + k, 808) - 0.5) * 0.35, k * (race ? 0.42 : 0.75), race ? 'race' : 'bike', 'left'); }
    else if (wet) { v = 1.1 + hash(seed, 805) * 0.5; rest = 5; add(cast.one(seed, { child: false }), 0, 0, 'boat', 'kayak'); }
    else {
      const load = kind === 'hike' || kind === 'climb' ? null : kind === 'ride' ? 'hike' : /^(IN|BD|NP|MM|NG|GH|ML|SN|CI|CM|KE|TZ|UG|ET|MZ|MG|MW|RW|CD|BF|NE|TG|BJ|HT)$/.test(c.cc) && hash(seed, 809) < 0.16 ? 'load' : null, l0 = cast.company(seed, Math.min(5, n), { free: kind !== 'hike', wear: spot.wear }, kind === 'hike' ? 0.4 : 0.45), kids = l0.filter((p) => p.child), big = l0.filter((p) => !p.child);
      if (kind === 'hike' || kind === 'climb' || load === 'hike') { v = 1.2 + hash(seed, 805) * 0.3; let k = 0; for (const p of big) { add(p, (hash(p.seed, 810) - 0.5) * 0.3, k, hash(p.seed, 811) < 0.55 ? 'hike' : 'walk', idle(p)); k += 1.15 + hash(p.seed, 812) * 0.9; } for (const p of kids) { add(p, (hash(p.seed, 810) - 0.5) * 0.4, k - 0.4, 'child', idle(p)); k += 0.9; } }
      else {
        v = 0.9 + hash(seed, 805) * 0.35;
        const push = big.length > 0 && kids.length > 0 && hash(seed, 813) < 0.4, hold = !push && kids.length > 0;
        big.forEach((p, k) => add(p, k * 0.68 - (big.length - 1) * 0.34, (hash(p.seed, 814)) * 0.12 + (k > 2 ? 0.9 : 0), k ? 'walk' : push ? 'push' : hold ? 'hold' : load === 'load' ? (hash(p.seed, 815) < 0.75 ? 'load' : 'shoulder') : 'walk', idle(p)));
        kids.slice(push ? 1 : 0).forEach((p, k) => (hold && !k ? add(p, 0, 0, 'held', 'standHeld') : add(p, (big.length / 2) * 0.68 + 0.35 + k * 0.4, -0.5 - k * 0.6, 'child', 'left')));
        if (push) l[0].stand = 'push';
      }
    }
    i++;
    n -= l.length;
    const T = (L.len / v) * 2 + rest * 2, trip: Trip = { l, v, rest, off: hash(seed, 816) * T + 40, way: hash(seed, 817) < 0.5 ? 1 : -1, s: 0, lat: (hash(seed, 818) - 0.5) * (kind === 'promenade' ? 1.6 : 0.2) }, mates = trips[q];
    mates.push(trip);
    need(c, 'stick', 'bicycle', 'racer', 'kayak', 'oar', 'stroller', 'load', 'bundle', 'sack');
    out.push(journey(c, L, trip, mates, keep, left as 1 | -1));
  }
  return out;
}

/** A trip as a party: its middle goes along with it. */
function journey(c: Ctx, L: Line, trip: Trip, mates: Trip[], keep: number, left: 1 | -1): Party {
  const { site, people } = c, first = trip.l[0].p, hue = pick(BRIGHT, hash(first.seed, 819)), two = pick(BRIGHT, hash(first.seed, 820)), far = new Float32Array(trip.l.length);
  const me: Party = {
    x: 0, z: 0, r: 3 + trip.l.length, people: trip.l.map((r) => r.p),
    find(t) { trip.s = L.where(t + trip.off, trip.v, trip.rest, G, trip.way).s; along(L.path, trip.s, A); me.x = A.x; me.z = A.z; },
    move(t) {
      // give way: both sides draw in, the more the nearer they are
      let shift = 0;
      for (const o of mates) { if (o === trip) continue; const d = Math.abs(o.s - trip.s); if (d < PASS) { const side = trip.lat === o.lat ? 1 : Math.sign(trip.lat - o.lat); shift += side * 0.3 * (1 - smooth(0.5, PASS, d)); } }
      trip.l.forEach((r, i) => {
        const p = r.p, z = people.scale(p), q = L.where(t + trip.off - r.late / trip.v * (r.gait === 'bike' || r.gait === 'race' ? 3 : 1), trip.v, trip.rest, G, trip.way), dir = q.dir;
        const wide = clamp((keep + trip.lat) * left + (r.lat + shift) * 1, -4, 9);
        // a little before and behind, so that corners are gone round
        along(L.path, q.s - 0.7, A); const x0 = A.x, z0 = A.z; along(L.path, q.s + 0.7, B);
        const hx = (B.x - x0) * dir, hz = (B.z - z0) * dir, h = Math.hypot(hx, hz) || 1;
        along(L.path, q.s, A);
        // turned round, they have the way's other side
        const mid = L.beside(q.s, wide * (1 - 2 * q.turned) * dir) * dir;
        p.x = A.x - (hz / h) * mid; p.z = A.z + (hx / h) * mid;
        p.yaw = Math.atan2(hx, hz) + q.turned * Math.PI * (r.seed % 2 ? 1 : -1);
        p.speed = trip.v * q.go; far[i] = q.far;
        p.y = r.gait === 'boat' ? site.top(p.x, p.z) + site.lift(p.x, p.z, t) : site.height(p.x, p.z);
        ride(r, z, q);
      });
      const h = trip.l.findIndex((r) => r.gait === 'held');
      if (h > 0) { const a = trip.l[0].p, b = trip.l[h].p, d = 0.30 * people.scale(a) + 0.40 * people.scale(b), [u, v] = turnBy(a.yaw, -d, 0.02); b.x = a.x + u; b.z = a.z + v; b.y = site.height(b.x, b.z); b.yaw = a.yaw; }
    },
    show(t, H) {
      trip.l.forEach((r, i) => {
        const p = r.p, s = people.scale(p);
        if (r.gait === 'hike') for (const k of [0, 1]) { const g = H.grip(p, k), up = H.to; if (up.y < 0) up.negate(); up.y = Math.max(up.y, 0.5); H.things.put('stick', g.x, g.y, g.z, Q.setFromUnitVectors(Y, up.normalize()), hue, undefined, s * 0.98); }
        else if (r.gait === 'bike' || r.gait === 'race') { const [u, v] = turnBy(p.yaw, 0, 0.9), y = (site.height(p.x + u, p.z + v) - site.height(p.x - u, p.z - v)) / 1.8, a = Math.atan(clamp(y, -0.3, 0.3)); H.things.put(r.gait === 'race' ? 'racer' : 'bicycle', p.x, p.y, p.z, Q.setFromAxisAngle(X, -a).premultiply(H.flat(p.yaw)), i % 2 ? two : hue, undefined, s, far[i] / s); }
        else if (r.gait === 'boat') { H.put('kayak', p.x, p.y, p.z, p.yaw, hue, 0xf3eee2, s); oar(H, p, two); }
        else if (r.gait === 'push') { const l = H.grip(p, 0, LL), g = H.grip(p, 1), x = (l.x + g.x) / 2, z = (l.z + g.z) / 2; H.put('stroller', x, site.height(x, z), z, p.yaw, pick([0x2c3f5f, 0x3a3d40, 0x7a2f3a, 0x4f6a5a], hash(r.seed, 821)), 0xd9d4c8, ((l.y + g.y) / 2 - p.y) / 1.02, far[i]); }
        else if (r.gait === 'load') { const h = people.bone(p, BONE.HEAD, H.time, LL.set(0, 1.765, 0.0), H.q); H.put(r.seed % 3 ? 'load' : 'bundle', h.x, h.y - 0.01, h.z, p.yaw, hue, two, s); }
        else if (r.gait === 'shoulder') { const h = people.bone(p, BONE.CHEST, H.time, LL.set(-0.17, 1.57, 0.0), H.q); H.put('sack', h.x, h.y + 0.03, h.z, p.yaw + 0.15, undefined, undefined, 0.9 * s); }
      });
    },
  };
  return me;
}
const Q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), LL = new THREE.Vector3(), MM = new THREE.Vector3(), BASIS = new THREE.Matrix4();
/** A kayak's paddle through both hands, the blade that is lower facing back. */
function oar(H: import('./doings-cast').Hands, p: PersonAt, hue: number): void {
  const l = H.grip(p, 0, LL), r = H.grip(p, 1), x = MM.copy(l).sub(r).normalize(), z = H.to.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)); z.addScaledVector(x, -z.dot(x)).normalize();
  H.things.put('oar', (l.x + r.x) / 2, (l.y + r.y) / 2, (l.z + r.z) / 2, Q.setFromRotationMatrix(BASIS.makeBasis(x, UPP.crossVectors(z, x), z)), hue, undefined, H.people.scale(p));
}
const UPP = new THREE.Vector3();

/** Which way of moving fits the slope and the speed, and how far through a stride they are. */
function ride(r: Rider, s: number, g: Gone): void {
  const p = r.p, still = 1 - smooth(0.02, 0.6, g.go);
  p.over = 0;
  if (r.gait === 'jog') { p.act = 'jog'; p.turn = g.far / (2.0 * s); p.next = r.stand; p.nextTurn = 0; p.over = still; return; }
  if (r.gait === 'bike' || r.gait === 'race') { p.act = r.gait === 'race' ? 'racer' : 'bicycle'; p.turn = g.far / (4.6 * s); return; }
  if (r.gait === 'boat') { p.act = 'kayak'; p.turn = g.far / 3.4; return; }
  const cyc = g.steps / (cycleOf(2) * s), H = HILLS[r.gait];
  if (!H) { // something in the hands: the slope makes no odds
    p.act = r.gait === 'load' ? 'headload' : r.gait as Doable; p.turn = g.steps / (cycleOf(r.gait === 'load' || r.gait === 'hold' ? 1 : 2) * s);
    // whoever is held keeps step by the other's stride, not their own
    if (r.gait === 'push') return;
    p.next = r.gait === 'hold' ? 'standHold' : r.gait === 'held' ? 'standHeld' : r.stand; p.nextTurn = 0; p.over = r.gait === 'load' || r.gait === 'shoulder' ? 0 : still;
    return;
  }
  const up = smooth(0.09, 0.13, g.grade), down = smooth(0.09, 0.13, -g.grade), k = Math.max(up, down), hill = up > down ? (H[1] === 'up' && g.grade > 0.3 ? 'steep' : H[1]) : H[2] === 'down' && g.grade < -0.29 ? 'drop' : H[2];
  p.pace = 1.3 * s; p.phase = cyc * cycleOf(2) * s;
  if (k > 0.5) { p.act = hill; p.turn = cyc; p.next = H[0] ?? 'up'; p.nextTurn = cyc; p.over = H[0] ? 1 - k : 0; if (!H[0] && k < 1) { p.act = undefined; p.next = hill; p.over = k; } }
  else { p.act = H[0] ?? undefined; p.turn = cyc; p.next = hill; p.nextTurn = cyc; p.over = k; }
  if (still > (p.over ?? 0) && p.act) { p.next = r.stand; p.nextTurn = 0; p.over = still; }
}

// ------------------------------------------------------------------------------------------------------- round and about

/** A way round a few points and back to the first, with a stop at each. */
export class Route {
  readonly total: number;
  private readonly t: number[] = []; private readonly d: number[] = [];
  readonly far: number;
  private readonly yaw: number[] = []; private readonly flip: number[] = [];
  constructor(readonly p: [number, number][], readonly rests: number[], readonly v: number) {
    let t = 0, d = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); t += rests[i]; this.t.push(t); this.d.push(d); t += l / v + 0.8; d += l; });
    this.total = t; this.far = d;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; this.yaw.push(Math.atan2(b[0] - a[0], b[1] - a[1])); });
    for (let i = 0, f = 1; i <= p.length; i++) { this.flip.push(f); f *= Math.cos(this.yaw[(i + 1) % p.length] - this.yaw[i % p.length]) < 0 ? -1 : 1; }
  }
  private abreast(lap: number, i: number, side: number, back: number): [number, number] {
    const n = this.p.length, f = this.flip[i] * (this.flip[n] < 0 && lap % 2 ? -1 : 1);
    return turnBy(this.yaw[i], side * f, back * f);
  }
  /** Where one of several who go together is beside the middle of them: nobody swings round the others when they turn back, each turns
   *  on the spot and whoever was on the left is on the right. x, z, which way they face, which way they go, 0..1 how far into a turn of their own. */
  beside(time: number, side: number, back: number, late: number, o: Float64Array): Float64Array {
    const n = this.p.length, lap = Math.floor(time / this.total), t = time - lap * this.total;
    let i = n - 1;
    while (i > 0 && t < this.t[i] - this.rests[i]) i--;
    const u = t - this.t[i], j = (i + n - 1) % n, a = this.abreast(i ? lap : lap - 1, j, side, back), b = this.abreast(lap, i, side, back), x = clamp(u / 3.2, 0, 1), k = x * x * (3 - 2 * x), q = (6 * x * (1 - x)) / 3.2;
    o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k;
    const by = wrap(this.yaw[i] - this.yaw[j]), w = clamp((u + late) / 1.2 + 1, 0, 1), y = this.yaw[i], go = clamp(u / 0.8, 0, 1) * this.v;
    o[2] = this.yaw[j] + by * w * w * (3 - 2 * w); o[3] = Math.abs(by) * w * w * (3 - 2 * w); o[4] = u < 0 && Math.abs(by) > 0.5 ? 4 * w * (1 - w) : 0;
    if (u > 0 && go > 0.2) o[2] = Math.atan2(Math.sin(y) * go + (b[0] - a[0]) * q, Math.cos(y) * go + (b[1] - a[1]) * q);
    o[5] = side * this.flip[w < 0.5 ? j : i] * (this.flip[n] < 0 && (w < 0.5 && !i ? lap - 1 : lap) % 2 ? -1 : 1);
    return o;
  }
  /** seconds since they got to stop i, and until they leave it */
  since(time: number, i: number): number { return time - Math.floor(time / this.total) * this.total - (this.t[i] - this.rests[i]); }
  left(time: number, i: number): number { return this.t[i] - (time - Math.floor(time / this.total) * this.total); }
  /** x, z, yaw, speed 0..1, metres gone, stop number */
  at(time: number, o: Float64Array): Float64Array {
    const n = this.p.length, laps = Math.floor(time / this.total), t = time - laps * this.total;
    let i = n - 1;
    while (i > 0 && t < this.t[i] - this.rests[i]) i--;
    const a = this.p[i], b = this.p[(i + 1) % n], c = this.p[(i + n - 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = t - this.t[i], T = l / this.v + 0.8, w = 0.8;
    const s = u <= 0 ? 0 : (u < w ? (u * u) / (2 * w) : u < T - w ? u - w / 2 : T - w - Math.max(0, T - u) ** 2 / (2 * w)) * this.v, k = clamp(s / l, 0, 1), y1 = Math.atan2(b[0] - a[0], b[1] - a[1]), y0 = Math.atan2(a[0] - c[0], a[1] - c[1]);
    o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; o[2] = u < 0 ? y0 + wrap(y1 - y0) * smooth(-1.1, 0, u) : y1; o[3] = u <= 0 ? 0 : clamp(Math.min(u, T - u) / w, 0, 1); o[4] = laps * this.far + this.d[i] + s; o[5] = i;
    return o;
  }
}
const O = new Float64Array(6), BY = new Float64Array(6);
export const clearWay = (a: [number, number], b: [number, number], ok: (x: number, z: number) => boolean): boolean => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6); for (let i = 1; i <= n; i++) if (!ok(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false; return true; };
/** Points to wander between, each in sight of the last. */
function rove(area: Area, seed: number, n: number, reach: [number, number], ok: (x: number, z: number) => boolean): [number, number][] | null {
  const first = area.find(seed, ok, 60);
  if (!first) return null;
  const l = [first];
  for (let k = 0; k < n * 14 && l.length < n; k++) {
    const a = l[l.length - 1], h = hash(seed + k, 830) * TAU, d = reach[0] + hash(seed + k, 831) * (reach[1] - reach[0]), b: [number, number] = [a[0] + Math.sin(h) * d, a[1] + Math.cos(h) * d];
    if (area.has(b[0], b[1]) && ok(b[0], b[1]) && clearWay(a, b, ok) && (l.length < n - 1 || clearWay(b, first, ok))) l.push(b);
  }
  return l.length > 1 && clearWay(l[l.length - 1], first, ok) ? l : l.length > 2 ? [first, l[1]] : null;
}
/** Strolling about a square or a park, stopping to look and to talk. */
function* strollers(c: Ctx, spot: SpotDoc, key: number, n = Math.ceil(spot.n)): Generator<void, Party[]> {
  const { site } = c, area = new Area(spot.area!), cast = new Cast(c.folk.kin, spot), out: Party[] = [], ok = (x: number, z: number): boolean => site.free(x, z, 0.8, 0.4);
  for (let i = 0; n > 0 && i < 300; i++) {
    yield;
    const seed = key * 983 + i * 19 + 7, way = rove(area, seed, 3 + Math.floor(hash(seed, 832) * 3), [6, 26], ok);
    if (!way) break;
    const l = cast.company(seed, Math.min(4, n), { free: false }, 0.45), m = l.length, R = new Route(way, way.map((_, k) => 2 + hash(seed + k, 833) ** 2 * 22), 0.85 + hash(seed, 834) * 0.35), off = hash(seed, 835) * R.total + 100;
    n -= m;
    const acts: Role[] = l.map((p) => ({ p, seed: p.seed, calm: p.child ? ['left', 'right', 'behind'] : ['left', 'hip', 'right', 'photo', 'clasped', 'crossed'], say: ['talk', 'point'] }));
    const me: Party = { x: 0, z: 0, r: 3, band: 0.3 + 0.34 * (Math.min(3, m) - 1), people: l, find(t) { const o = R.at(t + off, O); me.x = o[0]; me.z = o[1]; }, move(t) {
      const o = R.at(t + off, O), x = o[0], z = o[1], go = o[3], far = o[4];
      live(acts, t, 7, seed);
      l.forEach((p, k) => {
        R.beside(t + off, (k % 3 - (Math.min(3, m) - 1) / 2) * 0.68, -Math.floor(k / 3) * 0.9 - hash(p.seed, 836) * 0.15, hash(p.seed, 837) * 0.5, BY);
        p.x = x + BY[0]; p.z = z + BY[1]; p.y = site.height(p.x, p.z);
        // stopped, they half turn to each other
        p.yaw = BY[2] - BY[5] * 1.1 * (1 - smooth(0, 1, go)) * (1 - BY[4]);
        const s = c.people.scale(p), was = p.act!;
        // a few short steps on the spot to turn about
        if (go <= 0 && BY[4] > 0) { p.act = undefined; p.speed = 0.4; p.pace = 1.0 * s; p.phase = far + BY[3] * 0.25; p.next = was; p.nextTurn = p.turn; p.over = 1 - 0.8 * BY[4]; return; }
        if (go > 0) { p.act = undefined; p.speed = go * R.v; p.pace = 1.0 * s; p.phase = far; p.next = was; p.nextTurn = p.turn; p.over = 1 - smooth(0.05, 0.6, go); } else p.speed = 0;
      });
    } };
    out.push(me);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------- in the water

/** Round and round a long thin loop, metres gone to place. */
class Oval {
  readonly path: Path;
  constructor(x: number, z: number, yaw: number, a: number, b: number) { const p: number[] = []; for (let i = 0; i <= 40; i++) { const t = (i / 40) * TAU, [u, v] = turnBy(yaw, Math.sin(t) * b, Math.cos(t) * a); p.push(x + u, z + v); } this.path = pathOf(p, 0.5); }
  at(far: number, p: PersonAt): void { const L = this.path.len, s = ((far % L) + L) % L; along(this.path, s, A); along(this.path, (s + 0.8) % L, B); p.x = A.x; p.z = A.z; p.yaw = Math.atan2(B.x - A.x, B.z - A.z); }
  ok(f: (x: number, z: number) => boolean): boolean { for (let s = 0; s < this.path.len; s += 1.5) { along(this.path, s, A); if (!f(A.x, A.z)) return false; } return true; }
}
function swimmers(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, area = new Area(spot.area!), cast = new Cast(c.folk.kin, { ...spot, wear: spot.wear ?? 'beach' }), out: Party[] = [];
  let n = Math.ceil(spot.n);
  for (let i = 0, fails = 0; n > 0 && fails < 25; i++) {
    const seed = key * 979 + i * 23 + 3, at = hash(seed, 839) < 0.45 ? offshore(site, area, seed, 1.3, 30, 1.2) : area.find(seed, (x, z) => site.afloat(x, z, 0.25) && site.empty(x, z, 0.8), 30);
    if (!at) { fails++; continue; }
    const deep = site.depth(at[0], at[1]), [x, z] = at, me: Party = { x, z, r: 2, people: [], move: () => {} };
    if (deep < 1.25) {
      // up to the waist: talking, larking about, or going in step by step
      const l = cast.company(seed, Math.min(4, n), {}, 0.4), m = l.length, bed = (p: PersonAt): void => { p.y = site.height(p.x, p.z); };
      site.take(x, z, 0.8);
      l.forEach((p, k) => { const a = (k / m) * TAU + hash(seed, 840), d = m > 1 ? 0.55 + hash(p.seed, 841) * 0.3 : 0; p.x = x + Math.sin(a) * d; p.z = z + Math.cos(a) * d; p.yaw = m > 1 ? a + Math.PI : (site.shore(x, z, 2)?.yaw ?? a); bed(p); });
      const R: Role[] = l.map((p) => ({ p, seed: p.seed, calm: p.child ? ['cheer', 'squat', 'left', 'danceUp'] : ['left', 'hip', 'right', 'crossed'], say: ['talk', 'wave'] })), off = hash(seed, 842) * 50, b: [number, number] = [x + (hash(seed, 843) - 0.5) * 9, z + (hash(seed, 844) - 0.5) * 9];
      const walks = m === 1 && clearWay(at, b, (u, v) => site.afloat(u, v, 0.15, 1.2)), W = walks ? new Route([at, b], [7, 9], 0.45) : null;
      me.people = l;
      me.move = (t) => {
        live(R, t, 5.5, seed);
        if (W) { const p = l[0], o = W.at(t + off, O); p.x = o[0]; p.z = o[1]; p.yaw = o[2]; if (o[3] > 0) { p.next = p.act; p.nextTurn = p.turn; p.act = 'wade'; p.turn = o[4] / (0.9 * c.people.scale(p)); p.over = 1 - smooth(0.05, 0.6, o[3]); } bed(p); }
      };
      n -= m;
    } else {
      const p = cast.one(seed, { child: false }), r = hash(seed, 845), oval = new Oval(x, z, (site.shore(x, z, 60)?.yaw ?? 0) + Math.PI / 2 + (hash(seed, 846) - 0.5) * 0.4, 7 + hash(seed, 847) * 9, 1.4 + hash(seed, 848) * 1.6), goes = r < 0.55 && oval.ok((u, v) => site.afloat(u, v, 1.15)), act: Doable = goes ? (r < 0.25 ? 'crawl' : 'breast') : r > 0.9 ? 'float' : 'tread', len = act === 'crawl' ? 1.9 : 1.35, v = act === 'crawl' ? 1.05 : 0.62, off = hash(seed, 849) * 90, yaw = hash(seed, 850) * TAU;
      site.take(x, z, 1.2);
      p.x = x; p.z = z; p.yaw = yaw; me.people = [p]; me.r = goes ? 16 : 1.5;
      me.move = (t) => { const s = c.people.scale(p); if (goes) { oval.at((t + off) * v, p); p.act = act; p.over = 0; p.turn = ((t + off) * v) / (len * s); } else { steady(p, act, t); p.yaw = yaw + 0.5 * Math.sin(t * 0.13 + off); } p.y = site.top(p.x, p.z) + site.lift(p.x, p.z, t) - (act === 'crawl' ? 0.09 : 0.06) * s; };
      n--;
    }
    out.push(me);
  }
  return out;
}
/** In to the ankles, the knees or the waist: along the edge and back, or standing about. Where the river is holy, to pray and go under. */
function waders(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, area = new Area(spot.area!), holy = spot.hours === 'temple', cast = new Cast(c.folk.kin, spot), out: Party[] = [], most = holy ? 1.05 : 0.7;
  // steps go on down under holy water, wherever the bed was dug: nobody stands deeper than so much near the bank
  const nigh = (x: number, z: number): boolean => { for (let i = 0; i < 12; i++) if (!site.wet(x + Math.sin(i * 0.5236) * 3.2, z + Math.cos(i * 0.5236) * 3.2)) return true; return false; };
  const bed = (x: number, z: number): number => (holy ? Math.max(site.height(x, z), site.top(x, z) - 0.92) : site.height(x, z)), ok = (x: number, z: number): boolean => { const d = site.depth(x, z); return d > 0.04 && d < 5 && (d < most || holy && nigh(x, z)) && !site.solid(x, z) && !site.seen(x, z, 0.5); };
  for (let i = 0, n = Math.ceil(spot.n), fails = 0; n > 0 && fails < 20 && i < 300; i++) {
    const seed = key * 963 + i * 43 + 21, at = area.find(seed, (x, z) => ok(x, z) && site.empty(x, z, 0.7), 40);
    if (!at) { fails++; continue; }
    const [x, z] = at, look = site.shore(x, z, 2)?.yaw ?? 0;
    if (holy) {
      const female = hash(seed, 890) < 0.42, p = cast.one(seed, { child: false, female, free: false, ...(female ? { wear: hash(seed, 891) < 0.6 ? 'sari' as const : 'salwar' as const } : { wear: hash(seed, 891) < 0.75 ? 'beach' as const : 'sarong' as const }) }), T = 34 + hash(seed, 892) * 30, off = hash(seed, 893) * T, yaw = c.sun + (hash(seed, 894) - 0.5) * 0.7, y = bed(x, z), deep = site.top(x, z) - y, dips = deep > 0.55 ? 3 : 0, still: Doable = pick(['pray', 'prayOpen', 'pray'], hash(seed, 895));
      site.take(x, z, 0.6); n--;
      out.push({ x, z, r: 1, people: [p], move(t) {
        p.x = x; p.z = z; p.yaw = yaw; p.y = y;
        const u = (t + off) % T, k = u / 3.2, down = k < dips ? smooth(0.15, 0.42, k % 1) * (1 - smooth(0.55, 0.85, k % 1)) : 0;
        steady(p, still, t); p.next = 'squat'; p.nextTurn = 0; p.over = down;
      } });
      continue;
    }
    const l = cast.company(seed, Math.min(4, n), { free: true }, 0.35), m = l.length, a = look + (hash(seed, 896) < 0.5 ? 1 : -1) * Math.PI / 2 + (hash(seed, 897) - 0.5) * 0.5;
    n -= m;
    // the way along the edge, as far as it stays shallow
    let far = 0; while (far < 34 && ok(x + Math.sin(a) * (far + 1), z + Math.cos(a) * (far + 1)) && ok(x + Math.sin(a) * (far + 1) + Math.cos(a) * 0.6, z + Math.cos(a) * (far + 1) - Math.sin(a) * 0.6)) far++;
    const kids = l.some((p) => p.child), W = far > 9 && m < 4 && hash(seed, 898) < (kids ? 0.3 : 0.7) ? new Route([[x, z], [x + Math.sin(a) * far, z + Math.cos(a) * far]], [3 + hash(seed, 899) * 12, 5], 0.62 + hash(seed, 900) * 0.2) : null, off = hash(seed, 901) * 90;
    const R: Role[] = l.map((p) => ({ p, seed: p.seed, calm: p.child ? ['cheer', 'squat', 'left', 'weed', 'danceUp'] : ['left', 'hip', 'right', 'crossed', 'shade', 'behind'], say: p.child ? ['wave'] : ['talk', 'point'] })), me: Party = { x, z, r: 2, people: l, move: () => {} };
    if (W) {
      me.find = (t) => { const o = W.at(t + off, O); me.x = o[0]; me.z = o[1]; };
      me.move = (t) => { const o = W.at(t + off, O); live(R, t, 7, seed); l.forEach((p, k) => {
        W.beside(t + off, (k - (m - 1) / 2) * 0.72, -hash(p.seed, 902) * 0.3, hash(p.seed, 903) * 0.5, BY); const s = c.people.scale(p); p.x = o[0] + BY[0]; p.z = o[1] + BY[1]; p.y = bed(p.x, p.z); p.yaw = BY[2]; p.speed = 0;
        if (o[3] > 0) { const d = site.top(p.x, p.z) - p.y; p.next = p.act; p.nextTurn = p.turn; p.over = 1 - smooth(0.05, 0.6, o[3]); if (d > 0.4) { p.act = 'wade'; p.turn = o[4] / (0.9 * s); } else { p.act = undefined; p.speed = o[3] * W.v; p.pace = 0.85 * s; p.phase = o[4]; } }
      }); };
    } else {
      site.take(x, z, 0.7 + m * 0.2);
      l.forEach((p, k) => { const b = (k / m) * TAU + hash(seed, 903), d = m > 1 ? 0.5 + hash(p.seed, 904) * 0.35 + (p.child ? 0.4 : 0) : 0; p.x = x + Math.sin(b) * d; p.z = z + Math.cos(b) * d; p.yaw = m > 1 ? b + Math.PI + (hash(p.seed, 905) - 0.5) : look + (hash(seed, 906) - 0.5); p.y = bed(p.x, p.z); });
      me.move = (t) => live(R, t, 6, seed);
    }
    out.push(me);
  }
  return out;
}
/** A wooden boat with somebody at the oars and the rest along for the ride, up the water and back. */
function boats(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site, people } = c, whole = pathOf(spot.line!, 1), cast = new Cast(c.folk.kin, spot), out: Party[] = [], parts = pieces(site, whole, (x, z) => site.afloat(x, z, 0.3), 24).slice(0, 3), sights = /^(temple|view)$/.test(spot.hours);
  if (!parts.length) return out;
  const lines = parts.map(([a, b]) => new Line(site, whole, a, b, FLAT)), total = lines.reduce((s, l) => s + l.len, 0), g: Gone = { s: 0, dir: 1, go: 1, far: 0, steps: 0, turned: 0, grade: 0 };
  need(c, 'skiff', 'paddle');
  for (let i = 0, n = Math.ceil(spot.n); n > 0 && i < 30; i++) {
    const seed = key * 957 + i * 47 + 23; let r = hash(seed, 910) * total, k0 = 0; while (k0 < lines.length - 1 && (r -= lines[k0].len) > 0) k0++;
    const L = lines[k0], v = 0.75 + hash(seed, 911) * 0.35, rest = 12, off = hash(seed, 912) * ((L.len / v) * 2 + 24) + 40, way = hash(seed, 913) < 0.5 ? 1 : -1;
    // as far out to the side as there is water all the way
    let lat = (hash(seed, 914) - 0.5) * (sights ? 60 : 24);
    for (let j = 0; j < 5; j++, lat *= j > 3 ? 0 : 0.55) { let good = true; for (let s = 0; s <= L.len; s += 6) { along(L.path, L.s0 + s, A); if (!site.afloat(A.x - A.dz * lat, A.z + A.dx * lat, 0.25)) { good = false; break; } } if (good) break; }
    const crew = sights ? cast.one(seed, { child: false, female: false, kin: c.folk.kin[0] }) : null, l = cast.company(seed + 1, Math.min(sights ? 5 : 3, Math.max(2, n)), { free: false }, 0), all = crew ? [crew, ...l] : l, hue = sights ? pick([0x2f7fa8, 0xc8402f, 0x3f8f5a, 0xe8b93a, 0xe6dfcf], hash(seed, 915)) : pick([0x9a6b42, 0xf0ece0, 0x3f6f5a, 0x8a3a2c], hash(seed, 916)), two = pick([0xf3eee2, 0x7a4a2a, 0xe07a2a], hash(seed, 917));
    if (!crew) all.sort((a, b) => Number(!!a.child) - Number(!!b.child));
    n -= all.length;
    const seat: [number, number][] = [[0, 0.9], [-0.32, -0.3], [0.32, -1.15], [0.32, -0.3], [-0.32, -1.15], [0, -1.95]], R: Role[] = all.slice(1).map((p) => ({ p, seed: p.seed, calm: p.child ? ['sitDangle'] : sights ? ['sit', 'sitPhone', 'sit', 'sitLean'] : ['sit', 'sitArm', 'sitLean'], say: p.child ? undefined : ['sitTalkL', 'sitTalkR'] })), roll = new THREE.Quaternion();
    let yaw = 0, y = 0;
    const me: Party = { x: 0, z: 0, r: 4, people: all, find(t) { const q = L.where(t + off, v, rest, g, way as 1 | -1); along(L.path, q.s, A); me.x = A.x - A.dz * lat; me.z = A.z + A.dx * lat; }, move(t) {
      const q = L.where(t + off, v, rest, g, way as 1 | -1); along(L.path, q.s, A); me.x = A.x - A.dz * lat; me.z = A.z + A.dx * lat;
      yaw = Math.atan2(A.dx * q.dir, A.dz * q.dir) + q.turned * Math.PI; y = site.top(me.x, me.z) + site.lift(me.x, me.z, t);
      live(R, t, 9, seed);
      all.forEach((p, k) => { const [u, w] = turnBy(yaw, seat[k][0], seat[k][1]); p.x = me.x + u; p.z = me.z + w; p.yaw = yaw + (k ? 0 : Math.PI); if (!k) steady(p, 'row', t); sit(p, people, y - 0.018, 0.468); });
    }, show(t, H) {
      H.things.put('skiff', me.x, y, me.z, roll.setFromAxisAngle(FORE, 0.015 * Math.sin(t * 1.1 + off)).premultiply(H.flat(yaw)), hue, two);
      // from each hand out over the side
      for (const k of [0, 1]) { const h = H.grip(all[0], k), side = k ? 1 : -1, [u, w] = turnBy(yaw, side * 0.77, 0.45); MM.set(me.x + u - h.x, y + 0.56 - h.y, me.z + w - h.z).normalize(); H.things.put('paddle', h.x - MM.x * 0.1, h.y - MM.y * 0.1, h.z - MM.z * 0.1, H.aim(MM, UPP.set(0, 1, 0)), 0x9c7a4e, undefined, 1, 0, 1.35); }
    } };
    out.push(me);
  }
  return out;
}
/** Somewhere in the water of an area, or out from it down the bed until it is so deep, and as far beyond as luck has it. */
function offshore(site: Site, area: Area, seed: number, deep: number, past: number, room = 3): [number, number] | null {
  const at = area.find(seed, (x, z) => site.wet(x, z), 30);
  if (!at) return null;
  let [x, z] = at, dx = 0, dz = 0, more = hash(seed, 863) * past;
  for (let i = 0; i < 60; i++) {
    if (site.afloat(x, z, deep) && (more -= 4) < 0) return site.empty(x, z, room) ? [x, z] : null;
    // down the bed as it lies over some metres, and on the same way where it is flat
    const gx = site.height(x - 9, z) - site.height(x + 9, z), gz = site.height(x, z - 9) - site.height(x, z + 9), g = Math.hypot(gx, gz) || 1, k = Math.min(1, g / 0.2);
    dx = dx * 0.6 + (gx / g) * 0.4 * k; dz = dz * 0.6 + (gz / g) * 0.4 * k;
    const l = Math.hypot(dx, dz); if (l < 1e-3) return null;
    x += (dx / l) * 4; z += (dz / l) * 4;
    if (!site.wet(x, z)) return null;
  }
  return null;
}
/** Standing up on a long board, or sitting low in a kayak. */
function paddlers(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, area = new Area(spot.area!), cast = new Cast(c.folk.kin, spot), out: Party[] = [];
  need(c, 'sup', 'paddle', 'kayak', 'oar');
  for (let i = 0, n = Math.min(40, Math.ceil(spot.n)); n > 0 && i < 160; i++) {
    const seed = key * 977 + i * 29 + 11, at = offshore(site, area, seed, 0.75, 50);
    if (!at) continue;
    const [x, z] = at, stands = hash(seed, 851) < 0.5, a = 9 + hash(seed, 852) * 26;
    let oval: Oval | null = null;
    for (const k of [1, 0.6, 0.35]) { const o = new Oval(x, z, (site.shore(x, z, 90)?.yaw ?? 0) + Math.PI / 2, a * k, (3 + hash(seed, 853) * 6) * Math.sqrt(k)); if (o.ok((u, v) => site.afloat(u, v, 0.5))) { oval = o; break; } }
    if (!oval) continue;
    const p = cast.one(seed, { child: false, wear: spot.wear ?? (c.folk.air.feels > 21 ? 'beach' : 'sport') }), v = stands ? 1.0 : 1.3, off = hash(seed, 854) * 200, hue = pick(BRIGHT, hash(seed, 855)), two = pick(PALE, hash(seed, 856)), way = oval;
    site.take(x, z, 3); n--;
    const roll = new THREE.Quaternion();
    const me: Party = { x, z, r: a + 3, people: [p], move(t) { way.at((t + off) * v, p); p.y = site.top(p.x, p.z) + site.lift(p.x, p.z, t) - 0.04; steady(p, stands ? 'sup' : 'kayak', t); }, show(t, H) {
      const s = c.people.scale(p); roll.setFromAxisAngle(FORE, 0.02 * Math.sin(t * 1.3 + off)).premultiply(H.flat(p.yaw));
      H.things.put(stands ? 'sup' : 'kayak', p.x, p.y, p.z, roll, hue, two, stands ? 1 : s);
      if (stands) { const top = H.grip(p, 0, LL), low = H.grip(p, 1), d = MM.copy(low).sub(top).normalize(); H.things.put('paddle', top.x - d.x * 0.02, top.y - d.y * 0.02, top.z - d.z * 0.02, H.aim(d, UPP.set(Math.sin(p.yaw), 0, Math.cos(p.yaw))), two, undefined, 1.08 * s); } else oar(H, p, two);
    } };
    out.push(me);
  }
  return out;
}
const FORE = new THREE.Vector3(0, 0, 1);
/** Waiting astride, paddling for one, up and in toward the shore, and out again. */
function surfers(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, area = new Area(spot.area!), cast = new Cast(c.folk.kin, { ...spot, wear: spot.wear ?? 'beach' }), out: Party[] = [];
  need(c, 'surfboard');
  for (let i = 0, n = Math.ceil(spot.n); n > 0 && i < 80; i++) {
    const seed = key * 971 + i * 31 + 13, at = offshore(site, area, seed, 1.4, 25);
    if (!at) continue;
    // the way in is up the bed
    const [x, z] = at, gx = site.height(x + 8, z) - site.height(x - 8, z), gz = site.height(x, z + 8) - site.height(x, z - 8), yaw = Math.hypot(gx, gz) > 0.05 ? Math.atan2(gx, gz) : 0;
    let run = 0; while (run < 60 && site.afloat(x + Math.sin(yaw) * (run + 3), z + Math.cos(yaw) * (run + 3), 0.7)) run += 2;
    const p = cast.one(seed, { child: false }), V = 4.6, rides = run > 18 && hash(seed, 857) < 0.65, wait = 22 + hash(seed, 858) * 40, go = 3, T = rides ? wait + go + run / V + run / 1.15 + 3 : 1, off = hash(seed, 859) * T, hue = pick([0xf3eee2, 0xf3eee2, 0xe8b93a, 0x36a39a, 0xc8402f], hash(seed, 860)), lean = new THREE.Quaternion(), slant = (hash(seed, 861) - 0.5) * 0.5;
    site.take(x, z, 2.5); n--;
    const me: Party = { x, z, r: 4 + run, people: [p], move(t) {
      let u = rides ? (t + off) % T : 0, d = 0, turn = 0, act: Doable = 'astride', next: Doable = 'prone', over = 0;
      if (u >= wait) {
        u -= wait; act = 'prone';
        if (u < go) { d = u * 0.8; next = u < 0.7 ? 'astride' : 'surf'; over = u < 0.7 ? 1 - smooth(0, 0.7, u) : smooth(go - 0.35, go, u); }
        else if ((u -= go) < run / V) { act = 'surf'; d = 2.4 + u * V * ((run - 2.4) / run); next = 'prone'; over = smooth(run / V - 0.5, run / V, u); }
        else { u -= run / V; d = run; turn = smooth(0, 3, u) * Math.PI; if (u > 3) d = Math.max(0, run - (u - 3) * 1.15); }
      } else if (rides) { turn = Math.PI * (1 - smooth(0.5, 4, u)); over = 1 - smooth(0, 0.7, u); }
      const a = yaw + slant; p.x = x + Math.sin(a) * d; p.z = z + Math.cos(a) * d; p.yaw = a + turn + (rides ? 0 : 0.4 * Math.sin(t * 0.08 + off)); p.y = site.top(p.x, p.z) + site.lift(p.x, p.z, t) - 0.03;
      p.act = act; p.turn = act === 'prone' ? t / 1.7 : act === 'surf' ? t / 5 : t / 10; p.next = next; p.nextTurn = 0; p.over = over;
    }, show(t, H) { lean.setFromAxisAngle(FORE, p.act === 'surf' ? 0.10 * Math.sin((t / 5) * TAU) : 0.02 * Math.sin(t + off)).premultiply(H.flat(p.yaw)); H.things.put('surfboard', p.x, p.y, p.z, lean, hue, pick(BRIGHT, hash(seed, 862)), 1); } };
    out.push(me);
  }
  return out;
}

// --------------------------------------------------------------------------------------------------------- on snow, on wheels

/** Down the fall line in long turns, a rest at the foot, and there they are at the top again. */
function skiers(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, area = new Area(spot.area!), cast = new Cast(c.folk.kin, { ...spot, wear: spot.wear ?? 'snow' }), out: Party[] = [], ok = (x: number, z: number): boolean => area.has(x, z) && !site.solid(x, z, 1) && !site.wet(x, z) && site.empty(x, z, 1.5) && !site.seen(x, z, 1);
  need(c, 'ski', 'skipole');
  const runs: Path[] = [];
  for (let k = 0; k < 40 && runs.length < 6; k++) {
    const at = area.find(key + k * 7, (x, z) => ok(x, z) && site.slope(x, z, 4) > 0.09, 20);
    if (!at) continue;
    // up from there and then all the way down
    const trace = (sign: number): number[] => { let [x, z] = at, dx = 0, dz = 0; const l: number[] = []; for (let i = 0; i < 90; i++) { const gx = site.height(x + 5, z) - site.height(x - 5, z), gz = site.height(x, z + 5) - site.height(x, z - 5), g = Math.hypot(gx, gz); if (g < 0.35) break; dx = dx * 0.7 - (gx / g) * 0.3 * sign; dz = dz * 0.7 - (gz / g) * 0.3 * sign; const h = Math.hypot(dx, dz) || 1; x += (dx / h) * 4; z += (dz / h) * 4; if (!ok(x, z)) break; l.push(x, z); } return l; };
    const up = trace(-1), down = trace(1), line: number[] = [];
    for (let i = up.length - 2; i >= 0; i -= 2) line.push(up[i], up[i + 1]);
    line.push(at[0], at[1], ...down);
    if (line.length > 24) runs.push(pathOf(line, 2));
  }
  if (!runs.length) return out;
  for (let i = 0, n = Math.ceil(spot.n); n > 0 && i < 80; i++, n--) {
    const seed = key * 967 + i * 37 + 17, P = runs[Math.floor(hash(seed, 870) * runs.length)], p = cast.one(seed, { child: hash(seed, 871) < 0.15 }), v = 4.5 + hash(seed, 872) * 4, W = v * 4.4, amp = Math.min(3.4, W * 0.11), rest = 5 + hash(seed, 873) * 8, T = P.len / v + rest, off = hash(seed, 874) * T, side = (hash(seed, 875) - 0.5) * 9, hue = pick(BRIGHT, hash(seed, 876)), foot = new THREE.Vector3(), turn = new THREE.Quaternion();
    const spotAt = (s: number, o: At): void => { along(P, s, o); const lat = -amp * Math.sin((s / W) * TAU) * smooth(0, 10, s) * smooth(0, 14, P.len - s) + side; o.x += o.dz * lat; o.z -= o.dx * lat; };
    const me: Party = { x: 0, z: 0, r: 3, people: [p], find(t) { me.move(t); }, move(t) {
      const u = (t + off) % T, ran = P.len / v, w = 3, s = u < ran - w ? u * v : Math.min(P.len - 0.6, (ran - w) * v + (w * v) * (1 - (1 - Math.min(1, (u - ran + w) / (w * 2))) ** 2)), stop = smooth(ran - w, ran + w, u);
      spotAt(s, A); spotAt(Math.min(P.len + 2, s + 0.8), B);
      me.x = p.x = A.x; me.z = p.z = A.z; p.yaw = Math.atan2(B.x - A.x, B.z - A.z); p.y = site.height(p.x, p.z) + 0.045;
      p.act = 'ski'; p.turn = s / W; p.next = 'left'; p.nextTurn = 0; p.over = smooth(0.85, 1, stop);
    }, show(_, H) {
      const s = c.people.scale(p);
      for (const k of [0, 1]) { c.people.bone(p, BONE.FOOT_L + k * 4, H.time, foot.set(k ? -0.09 : 0.09, -0.045, 0.02), turn); H.things.put('ski', foot.x, foot.y, foot.z, turn, hue, undefined, s); }
      for (const k of [0, 1]) { const g = H.grip(p, k); MM.set(-Math.sin(p.yaw) * 0.55, -1, -Math.cos(p.yaw) * 0.55).negate().normalize(); H.things.put('skipole', g.x, g.y, g.z, Q.setFromUnitVectors(Y, MM), 0x2a2d31, undefined, s * 0.95); }
    } };
    out.push(me);
  }
  return out;
}
/** Round the rink or the park on eight wheels. */
function skaters(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const { site } = c, area = new Area(spot.area!), cast = new Cast(c.folk.kin, spot), out: Party[] = [], ice = c.folk.air.feels < 1 || spot.wear === 'snow';
  need(c, 'roller');
  for (let i = 0, n = Math.ceil(spot.n); n > 0 && i < 60; i++) {
    const seed = key * 961 + i * 41 + 19;
    let oval: Oval | null = null;
    for (const k of [0.40, 0.32, 0.24, 0.16]) { const j = 0.82 + hash(seed, 880) * 0.3, o = new Oval(area.cx, area.cz, area.yaw, area.long * k * j, Math.min(area.wide * k * j, area.long * k)); if (o.path.len > 14 && o.ok((x, z) => area.has(x, z) && !site.solid(x, z, 0.4) && site.empty(x, z, 0.5))) { oval = o; break; } }
    if (!oval) continue;
    const p = cast.one(seed, { child: hash(seed, 881) < 0.25, wear: spot.wear }), v = 2.6 + hash(seed, 882) * 2.4, off = hash(seed, 883) * 300, foot = new THREE.Vector3(), turn = new THREE.Quaternion(), way = oval, hue = pick(BRIGHT, hash(seed, 884));
    n--;
    const me: Party = { x: 0, z: 0, r: 3, people: [p], find(t) { way.at((t + off) * v, p); me.x = p.x; me.z = p.z; }, move(t) { const s = c.people.scale(p), far = (t + off) * v; way.at(far, p); me.x = p.x; me.z = p.z; p.y = site.height(p.x, p.z) + (ice ? 0.03 : 0.075) * s; p.act = 'skate'; p.turn = far / (Math.min(7.5, v * 1.9) * s); p.over = 0; }, show(_, H) {
      if (ice) return;
      for (const k of [0, 1]) { c.people.bone(p, BONE.FOOT_L + k * 4, H.time, foot.set(k ? -0.09 : 0.09, 0, 0.02), turn); H.things.put('roller', foot.x, foot.y, foot.z, turn, hue, undefined, c.people.scale(p)); }
    } };
    out.push(me);
  }
  return out;
}

/** The parties of a spot whose doing is going somewhere. */
export function* travel(c: Ctx, spot: SpotDoc, key: number): Generator<void, Party[]> {
  switch (spot.do) {
    case 'hike': case 'jog': case 'cycle': case 'ride': case 'promenade': case 'climb': return spot.line && spot.line.length > 3 ? lineOf(c, spot, key) : [];
    case 'row': { if (!spot.line || spot.line.length < 4) return []; const share = /^(temple|view)$/.test(spot.hours) ? 1 : /^(US|CA|AU|NZ|NO|SE|FI|IS)$/.test(c.cc) ? 0.4 : 0.85, n = Math.max(spot.n * share, 2); return [...boats(c, { ...spot, n }, key), ...(share < 1 && spot.n - n > 0.5 ? lineOf(c, { ...spot, n: spot.n - n }, key + 3) : [])]; }
    case 'stroll': return spot.area ? yield* strollers(c, spot, key) : spot.line ? lineOf(c, { ...spot, do: 'promenade' }, key) : [];
    case 'swim': return spot.area ? swimmers(c, spot, key) : [];
    case 'wade': return spot.area ? waders(c, spot, key) : [];
    case 'paddle': return spot.area ? paddlers(c, spot, key) : [];
    case 'surf': return spot.area ? surfers(c, spot, key) : [];
    case 'ski': return spot.area ? skiers(c, spot, key) : [];
    case 'skate': return spot.area ? skaters(c, spot, key) : [];
    // half of those at a market walk about it
    case 'market': return spot.area && spot.n > 6 ? yield* strollers(c, spot, key + 1, Math.floor(spot.n * 0.35)) : [];
    default: return [];
  }
}
