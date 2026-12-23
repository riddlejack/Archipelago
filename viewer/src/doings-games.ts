// Games and running about. A minute or two of each is played out once when the place opens, a tenth of a second at a
// time, and then shown over and over: at its end everybody is back where they began.
import * as THREE from 'three/webgpu';
import type { SpotDoc } from './folk';
import type { PersonAt } from './people';
import type { Doable } from './person-gait';
import { hash } from './roads';
import { BRIGHT, Cast, lengthOf, pick, smooth, turnBy, wrap, type Hands, type Party } from './doings-cast';
import type { GearName } from './doings-props';
import { Area } from './doings-site';
import type { Ctx } from './doings-lay';

const DT = 0.1, TAU = Math.PI * 2, F = 6, clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));

/** One who plays: steered toward a place, now and then doing something once. */
class Player {
  x = 0; z = 0; yaw = 0; v = 0; cyc = 0;
  hx = 0; hz = 0;
  tx = 0; tz = 0; /** how fast they want to be */ want = 0; /** where they look when they stand */ lx = 0; lz = 0;
  act: Doable | null = null; since = 0; long = 1;
  readonly log: number[] = []; readonly acts: { k: number; act: Doable; long: number }[] = [];
  constructor(readonly p: PersonAt, readonly size: number, readonly quick: number) {}
  at(x: number, z: number): this { this.x = this.hx = this.tx = x; this.z = this.hz = this.tz = z; return this; }
  go(x: number, z: number, v: number): void { this.tx = x; this.tz = z; this.want = v * this.quick; }
  look(x: number, z: number): void { this.lx = x; this.lz = z; }
  once(act: Doable, k: number, long = lengthOf(act)): void { this.act = act; this.since = k * DT; this.long = long; this.acts.push({ k, act, long }); }
  free(t: number): boolean { return !this.act || t - this.since > this.long; }
  step(t: number, all: Player[], ok: (x: number, z: number) => boolean): void {
    const dx = this.tx - this.x, dz = this.tz - this.z, d = Math.hypot(dx, dz), busy = !this.free(t), slow = busy ? 0.25 : 1, want = d < 0.25 ? 0 : Math.min(this.want, Math.sqrt(2 * 2.2 * Math.max(0, d - 0.1))) * slow;
    let ax = dx / (d || 1), az = dz / (d || 1);
    // round each other, not through
    for (const o of all) { if (o === this) continue; const u = this.x - o.x, v = this.z - o.z, q = Math.hypot(u, v); if (q < 1.3 && q > 1e-3) { const w = (1.3 - q) * 1.1; ax += (u / q) * w - (v / q) * w * 0.5; az += (v / q) * w + (u / q) * w * 0.5; } }
    this.v += clamp(want - this.v, -4.5 * DT, 2.6 * DT);
    if (this.v < 0.12 && want === 0) this.v = 0;
    const toward = this.v > 0.35 ? Math.atan2(ax, az) : Math.atan2(this.lx - this.x, this.lz - this.z), rate = this.v > 0.35 ? 5.5 - Math.min(2.5, this.v * 0.5) : 4;
    this.yaw += clamp(wrap(toward - this.yaw), -rate * DT, rate * DT);
    const nx = this.x + Math.sin(this.yaw) * this.v * DT, nz = this.z + Math.cos(this.yaw) * this.v * DT;
    if (ok(nx, nz)) { this.x = nx; this.z = nz; } else { this.v *= 0.5; this.tx = this.hx; this.tz = this.hz; }
    // shoulder to shoulder at the closest
    for (const o of all) { const u = this.x - o.x, w = this.z - o.z, q = Math.hypot(u, w); if (o !== this && q < 0.62 && q > 1e-3) { this.x += (u / q) * (0.62 - q) * 0.4; this.z += (w / q) * (0.62 - q) * 0.4; } }
    this.cyc += (this.v * DT) / (stride(this.v) * this.size);
  }
  write(): void { this.log.push(this.x, this.z, this.yaw, this.v, this.cyc, 0); }
}
/** Metres a stride covers at a speed: a walk's, a jog's, a run's. */
const stride = (v: number): number => (v < 1.9 ? 1.31 : v < 3.6 ? 2.0 + (v - 2.7) * 0.35 : 3.1);
/** Where the ball is: on its own, or in somebody's hand (their number and which hand). */
interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; hold: number; hand: number }

/** What was played, to be shown at any time. */
class Tape {
  readonly ball: number[] = [];
  private readonly at = new THREE.Vector3(); private readonly q = new THREE.Quaternion(); private readonly spin = new THREE.Vector3(); private readonly now: number[];
  constructor(readonly l: Player[], readonly calm: Doable, private readonly off: number) { this.now = l.map(() => 0); }
  length = 0;
  /** After the last step: whatever is left between where they are and where they began is made up over the last moments. */
  close(): void {
    this.length = this.l[0].log.length / F;
    const m = Math.min(25, this.length - 1);
    for (const p of this.l) { const L = p.log, e = (this.length - 1) * F, dx = L[0] - L[e], dz = L[1] - L[e + 1], dy = wrap(L[2] - L[e + 2]); for (let i = 0; i < m; i++) { const k = e - (m - 1 - i) * F, w = smooth(0, 1, (i + 1) / m); L[k] += dx * w; L[k + 1] += dz * w; L[k + 2] += dy * w; } }
    const B = this.ball, e = B.length - 5; if (e > 0) for (let i = 0; i < m; i++) { const k = e - (m - 1 - i) * 5, w = smooth(0, 1, (i + 1) / m); if (B[k + 3] < 0 && B[3] < 0) for (let c = 0; c < 3; c++) B[k + c] += (B[c] - B[e + c]) * w; }
  }
  move(t: number, height: (x: number, z: number) => number, scale: (p: PersonAt) => number): void {
    const n = this.length - 1, f = (((t + this.off) / DT) % n + n) % n, i = Math.floor(f), u = f - i, secs = f * DT;
    this.l.forEach((o, q) => {
      const L = o.log, a = i * F, b = a + F, p = o.p, v = L[a + 3] + (L[b + 3] - L[a + 3]) * u, cyc = L[a + 4] + (L[b + 4] - L[a + 4]) * u, s = scale(p);
      p.x = L[a] + (L[b] - L[a]) * u; p.z = L[a + 1] + (L[b + 1] - L[a + 1]) * u; p.yaw = L[a + 2] + wrap(L[b + 2] - L[a + 2]) * u; p.y = height(p.x, p.z);
      let k = this.now[q]; const A = o.acts;
      if (k >= A.length || A[k]?.k > i) k = 0;
      while (k < A.length - 1 && A[k + 1].k <= i) k++;
      this.now[q] = k;
      const c = A[k], next = c && c.k > i ? c : A[k + 1];
      // nobody crouches the whole time: between one thing and the next they straighten up, more or less
      gait(p, v, cyc, s, t, this.calm, Math.min(1, next ? (next.k * DT - secs) / 0.7 : 1, c && c.k <= i ? Math.max(0, secs - c.k * DT - c.long) / 0.7 : 1) * smooth(-0.5, 0.6, Math.sin(t * 0.37 + p.seed * 0.91)));
      // anything done once is laid over how they move, coming in and going out quickly
      if (c && c.k <= i) {
        const w = secs - c.k * DT, r = w / c.long;
        if (r < 1) { const in_ = smooth(0, 0.16, w), out = 1 - smooth(c.long - 0.2, c.long, w), y = Math.min(in_, out); if (y >= 0.5) { p.next = p.act ?? undefined; p.nextTurn = p.turn; p.over = p.act ? 1 - y : 0; p.act = c.act; p.turn = r; } else { p.next = c.act; p.nextTurn = r; p.over = y; } }
      }
    });
  }
  /** The ball, and how it has rolled. */
  show(t: number, h: Hands, name: GearName, r: number, height: (x: number, z: number) => number, one = 0xffffff, two = 0xffffff): void {
    const B = this.ball, n = this.length - 1, f = (((t + this.off) / DT) % n + n) % n, i = Math.floor(f), u = f - i, a = i * 5, b = a + 5, hold = B[a + 3], at = this.at;
    if (hold >= 0) { const p = this.l[hold].p, both = B[a + 4] === 2; h.grip(p, both ? 1 : B[a + 4], at); at.addScaledVector(this.spin.set(0, 0, 1).applyQuaternion(h.q), 0); if (both) at.add(h.grip(p, 0, this.spin)).multiplyScalar(0.5); else { this.spin.set(B[a + 4] ? 1 : -1, 0, 0).applyQuaternion(h.q); at.addScaledVector(this.spin, Math.max(0, r - 0.035)); } }
    else { const j = B[b + 3] >= 0 ? a : b; at.set(B[a] + (B[j] - B[a]) * u, 0, B[a + 2] + (B[j + 2] - B[a + 2]) * u); at.y = height(at.x, at.z) + r + B[a + 1] + (B[j + 1] - B[a + 1]) * u; }
    const w = f * 0.35; this.q.set(Math.sin(w * 0.7) * 0.6, Math.sin(w * 0.31) * 0.4, Math.cos(w * 0.53) * 0.5, Math.cos(w)).normalize();
    if (hold < 0) { const d = Math.hypot(B[b] - B[a], B[b + 2] - B[a + 2]); if (d < 0.004) this.q.set(0.2, 0.1, 0.3, 0.92).normalize(); }
    h.things.put(name, at.x, at.y, at.z, this.q, one, two, r);
  }
  record(b: Ball): void { this.ball.push(b.x, b.y, b.z, b.hold, b.hand); }
}
/** Standing, walking, jogging or running, whichever the speed asks for. */
function gait(p: PersonAt, v: number, cyc: number, s: number, t: number, calm: Doable, ease: number): void {
  p.speed = v; p.pace = 1.3 * s; p.phase = cyc * 1.31 * s; p.over = 0;
  const rest = t / lengthOf(calm) + p.seed * 0.37;
  if (v < 0.02) { p.act = calm; p.turn = rest; p.next = 'left'; p.nextTurn = rest * 0.1; p.over = calm === 'left' ? 0 : 0.8 * Math.max(0, ease); return; }
  if (v < 1.9) {
    p.act = undefined;
    if (v > 1.5) { p.next = 'jog'; p.nextTurn = cyc; p.over = smooth(1.5, 2.1, v); } else { p.next = calm; p.nextTurn = rest; p.over = 1 - smooth(0.05, 0.7, v); }
    return;
  }
  const run = smooth(3.0, 4.2, v), low = 1 - smooth(1.5, 2.1, v);
  p.act = run > 0.5 ? 'run' : 'jog'; p.turn = cyc;
  if (low > 0) { p.next = 'jog'; p.nextTurn = cyc; p.over = 0; } else { p.next = run > 0.5 ? 'jog' : 'run'; p.nextTurn = cyc; p.over = run > 0.5 ? 1 - run : run; }
}
const fly = (b: Ball, g = 9.81): void => { b.x += b.vx * DT; b.z += b.vz * DT; b.vy -= g * DT; b.y += b.vy * DT; };
/** Send the ball to a place so that it comes down there after so long. */
const send = (b: Ball, x: number, y: number, z: number, T: number, g = 9.81): void => { b.vx = (x - b.x) / T; b.vz = (z - b.z) / T; b.vy = (y - b.y + 0.5 * g * T * T) / T - 0.5 * g * DT; b.hold = -1; };

interface Pitch { x: number; z: number; yaw: number; long: number; wide: number }
/** The biggest box that lies clear in an area, long side along it. */
function pitchIn(c: Ctx, area: Area, most: [number, number], least: number): Pitch | null {
  for (const k of [0.92, 0.75, 0.6, 0.45, 0.32]) {
    const long = Math.min(most[0], area.long * k), wide = Math.min(most[1], area.wide * k);
    if (Math.min(long, wide) < least) return null;
    for (const [i, j] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2], [0.25, 0.25], [-0.25, -0.25]]) {
      const [u, v] = turnBy(area.yaw, j * area.wide, i * area.long), x = area.cx + u, z = area.cz + v;
      let bad = 0, n = 0;
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const [p, q] = turnBy(area.yaw, (b / 6) * wide, (a / 6) * long); n++; if (!area.has(x + p, z + q) || c.site.solid(x + p, z + q, 0.4) || c.site.wet(x + p, z + q) || !c.site.empty(x + p, z + q, 0.4) || c.site.seen(x + p, z + q, 0.5)) bad++; }
      if (bad === 0 || (n > 40 && bad <= 1 && k < 0.5)) return { x, z, yaw: area.yaw, long, wide };
    }
  }
  return null;
}

/** A tape made into a party. */
function shown(c: Ctx, tape: Tape, at: { x: number; z: number; r: number }, ball: [GearName, number, number?, number?] | null, more?: (t: number, h: Hands) => void, stays?: (t: number, h: Hands) => void): Party {
  tape.close();
  const height = (x: number, z: number): number => c.site.height(x, z), scale = (p: PersonAt): number => c.people.scale(p);
  if (ball) c.things.need(ball[0]);
  return { ...at, people: tape.l.map((p) => p.p), move: (t) => tape.move(t, height, scale), show: (t, h) => { if (ball) tape.show(t, h, ball[0], ball[1], height, ball[2], ball[3]); more?.(t, h); }, stays };
}

// ------------------------------------------------------------------------------------------------------------- football

/** What sides play in: shirt, trim, shorts. The two chosen are never alike; the third is a keeper's. */
const KITS = [[0xb0242a, 0xf0eee8, 0xf0eee8], [0x24489a, 0xf0eee8, 0x24489a], [0xf0eee8, 0x1c1f2a, 0x1c1f2a], [0xe0b824, 0x1c1f2a, 0x1c1f2a], [0x1f7a45, 0xf0eee8, 0xf0eee8], [0x1c1f2a, 0xe0b824, 0x1c1f2a], [0x7a1f38, 0x9cc4e4, 0xf0eee8], [0x8cc0e8, 0xf0eee8, 0x1c1f2a], [0xd8661f, 0x1c1f2a, 0x1c1f2a]] as const, KEEPS = [[0x8fc43a, 0x1c1f2a, 0x1c1f2a], [0xd8661f, 0x1c1f2a, 0x1c1f2a]] as const;
/** The shirt of the i-th of a side, 0 or 1; `keeper` wears another. */
function kit(key: number, side: number, i: number, keeper = false): NonNullable<PersonAt['kit']> {
  const a = Math.floor(hash(key, 940) * KITS.length), k = keeper ? KEEPS[side] : KITS[(a + side * (1 + Math.floor(hash(key, 941) * (KITS.length - 1)))) % KITS.length];
  return [k[0], k[1], k[2], keeper ? 1 : 2 + ((i * 3 + Math.floor(hash(key + side, 942) * 9)) % 21)];
}

function football(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const area = new Area(spot.area!), cast = new Cast(c.folk.kin, { ...spot, wear: spot.wear ?? 'sport' }), n = clamp(Math.ceil(spot.n), 2, 14), young = hash(key, 900) < 0.4, P = pitchIn(c, area, n < 7 ? [22, 16] : [30 + n * 3, 18 + n * 1.6], 7);
  if (!P) return [];
  const sided = n >= 6 && !(spot.wear && spot.wear !== 'sport'), first = Math.ceil(n / 2), keeps = n >= 7 && P.long > 26;
  const one = (i: number): Player => { const p = cast.one(key * 31 + i, { child: young, female: hash(key, 901) < 0.25, ...(sided ? { kit: kit(key, i < first ? 0 : 1, i % first, keeps && (i === 0 || i === first)) } : {}) }); return new Player(p, c.people.scale(p), 0.92 + hash(i, key + 902) * 0.16); };
  const l = Array.from({ length: n }, (_, i) => one(i)), off = hash(key, 903) * 100, at = { x: P.x, z: P.z, r: P.long / 2 + 3 }, w = (u: number, v: number): [number, number] => { const [a, b] = turnBy(P.yaw, u, v); return [P.x + a, P.z + b]; };
  const loc = (x: number, z: number): [number, number] => turnBy(-P.yaw, x - P.x, z - P.z), inside = (x: number, z: number): boolean => { const [u, v] = loc(x, z); return Math.abs(u) < P.wide / 2 + 2 && Math.abs(v) < P.long / 2 + 2 && !c.site.solid(x, z, 0.3) && !c.site.wet(x, z); };
  const goals = n >= 7 && P.long > 26, game = n >= 6, tape = new Tape(l, 'ready', off), b: Ball = { x: P.x, y: 0, z: P.z, vx: 0, vy: 0, vz: 0, hold: -1, hand: 0 }, steps = 1100, home: [number, number][] = [];
  const half = Math.ceil(n / 2), side = (i: number): 1 | -1 => (i < half ? 1 : -1);
  l.forEach((p, i) => {
    let u: number, v: number;
    if (game) { const m = i < half ? half : n - half, k = i < half ? i : i - half; if (goals && k === 0) { u = 0; v = 0.47; } else { const a = goals ? k - 1 : k, q = goals ? m - 1 : m, row = a % 2; u = ((a + 0.5) / q - 0.5) * 0.8; v = row ? 0.12 : 0.30; } v *= -side(i); }
    else { const a = (i / n) * TAU + hash(i, key + 904) * 0.5; u = Math.sin(a) * 0.36; v = Math.cos(a) * 0.36 * Math.min(1, P.wide / P.long + 0.2); }
    const [x, z] = w(u * P.wide, v * P.long); home.push([u * P.wide, v * P.long]); p.at(x, z); p.look(P.x, P.z); p.yaw = Math.atan2(P.x - x, P.z - z);
  });
  // `boot` is who will strike it, when their foot gets there, and where to
  let boot: { i: number; t: number; x: number; z: number; T: number; lob: boolean } | null = null, last = -1, idle = 0, fetch = 0;
  const near = (x: number, z: number, team = 0, but = -1): number => { let k = -1, d = 1e9; l.forEach((p, i) => { if (i === but || (team && side(i) !== team)) return; const e = Math.hypot(p.x - x, p.z - z) + (goals && (i === 0 || i === half) ? 6 : 0); if (e < d) { d = e; k = i; } }); return k; };
  for (let k = 0; k < steps; k++) {
    const t = k * DT, ending = k > steps - 150, sp = Math.hypot(b.vx, b.vz);
    // where it is going to be, a moment on
    const ax = b.x + b.vx * 0.55, az = b.z + b.vz * 0.55, [bu, bv] = loc(b.x, b.z);
    const chase = ending ? [] : game ? [near(ax, az, 1, last), near(ax, az, -1, last)] : [near(ax, az, 0, last)];
    l.forEach((p, i) => {
      p.look(b.x, b.z);
      if (ending) { p.go(p.hx, p.hz, k > steps - 60 ? 1.7 : 1.3); if (k > steps - 40) p.look(P.x, P.z); return; }
      if (boot?.i === i) { p.go(b.x - Math.sin(p.yaw) * 0.32, b.z - Math.cos(p.yaw) * 0.32, 2.2); return; }
      if (chase.includes(i)) { p.go(ax, az, Math.hypot(ax - p.x, az - p.z) > 5 ? 5 : 3.4); return; }
      // everyone else shifts with the ball, and drifts a little on their own
      const [hu, hv] = home[i], keeper = goals && (i === 0 || i === half), wob = Math.sin(t * 0.35 + i * 2.1) * 1.6, tu = keeper ? clamp(bu * 0.18, -2, 2) : hu + (bu - hu) * 0.25 + wob, tv = keeper ? hv : clamp(hv + (game ? bv * 0.55 + side(i) * 2 : (bv - hv) * 0.1), -P.long * 0.47, P.long * 0.47), [x, z] = w(tu, tv), d = Math.hypot(x - p.x, z - p.z);
      if (d > 1.4 || p.v > 0.5) p.go(x, z, d > 6 ? 3.6 : d > 2.5 ? 2.5 : 1.4);
    });
    if (!ending && !boot && b.y < 0.5 && !fetch) {
      const i = chase.reduce((a, q) => (q >= 0 && (a < 0 || Math.hypot(l[q].x - b.x, l[q].z - b.z) < Math.hypot(l[a].x - b.x, l[a].z - b.z)) ? q : a), -1), p = i >= 0 ? l[i] : null;
      if (p && Math.hypot(p.x - b.x, p.z - b.z) < 0.85 && p.free(t)) {
        // on its way to the feet: shoot, or find somebody ahead with room
        const s = side(i), [pu, pv] = loc(p.x, p.z); let x: number, z: number, T: number, lob = false;
        if (goals && P.long / 2 - pv * s < 15 && hash(k, key + 905) < 0.7) { [x, z] = w((hash(k, key + 906) - 0.5) * 6.4, (P.long / 2 + 1.2) * s); T = Math.max(0.55, Math.hypot(x - b.x, z - b.z) / 15); lob = true; }
        else {
          let best = -1e9, to = -1; l.forEach((q, j) => { if (j === i || (game && side(j) !== s)) return; const [qu, qv] = loc(q.x, q.z), d = Math.hypot(qu - pu, qv - pv), gain = game ? (qv - pv) * s * 0.35 : 0, room = game ? Math.min(...l.filter((_, m) => side(m) !== s).map((o) => Math.hypot(o.x - q.x, o.z - q.z))) : 3, v = gain + Math.min(5, room) - Math.abs(d - 9) * 0.35 + hash(k + j, key + 907) * 4 - (j === last ? 3 : 0); if (v > best) { best = v; to = j; } });
          const q = l[to < 0 ? i : to]; x = q.x + Math.sin(q.yaw) * q.v * 0.7; z = q.z + Math.cos(q.yaw) * q.v * 0.7; const d = Math.hypot(x - b.x, z - b.z); lob = d > 14; T = lob ? 0.9 + d * 0.035 : 0.55 + d * 0.085;
        }
        boot = { i, t: t + 0.46, x, z, T, lob }; p.once('kick', k); p.look(x, z);
        b.vx = b.vz = 0; b.vy = 0;
      }
    }
    if (boot) {
      const p = l[boot.i], aim = Math.atan2(boot.x - p.x, boot.z - p.z);
      // turned to where it is meant to go, the ball by the right foot
      p.yaw += clamp(wrap(aim - p.yaw), -0.7, 0.7); p.want = 0;
      const u = clamp((t - boot.t + 0.46) / 0.4, 0, 1), [fx, fz] = turnBy(p.yaw, -0.09, 0.42); b.x += (p.x + fx - b.x) * u * 0.5; b.z += (p.z + fz - b.z) * u * 0.5; b.y *= 0.6;
      if (t >= boot.t) { const d = Math.hypot(boot.x - b.x, boot.z - b.z); if (boot.lob) send(b, boot.x, 0.6, boot.z, boot.T); else { const v0 = d / boot.T + 0.9 * boot.T; b.vx = ((boot.x - b.x) / d) * v0; b.vz = ((boot.z - b.z) / d) * v0; b.vy = 0.8; } last = boot.i; boot = null; idle = 0; }
    } else {
      fly(b); if (b.y < 0) { b.y = 0; b.vy = b.vy < -1.2 ? -b.vy * 0.55 : 0; }
      const drag = b.y > 0.02 ? 0.1 : 1.5, q = Math.hypot(b.vx, b.vz), m = q > 0 ? Math.max(0, q - drag * DT) / q : 0; b.vx *= m; b.vz *= m;
      if (++idle > 12) last = -1;
      const [u, v] = loc(b.x, b.z), net = goals && Math.abs(v) > P.long / 2 + 0.9 && Math.abs(u) < 2.4;
      if (net) { b.vx *= 0.3; b.vz *= 0.3; if (!fetch) { const s = Math.sign(v); l.forEach((p, i) => { if (side(i) === s && hash(i, k) < 0.5) p.once('cheer', k); }); fetch = k; } }
      else if (Math.abs(u) > P.wide / 2 + 1 || Math.abs(v) > P.long / 2 + 1) { b.vx *= 0.7; b.vz *= 0.7; if (!fetch) fetch = k; }
      // out of play: somebody fetches it and it is put down again inside
      if (fetch && k > fetch + 34) { const [x, z] = w(clamp(u, -P.wide * 0.4, P.wide * 0.4), clamp(v, -P.long * 0.38, P.long * 0.38)); const T = 0.9; send(b, x, 0, z, T); fetch = 0; last = -1; }
      if (ending) { const e = clamp((k - steps + 150) / 100, 0, 1); b.x += (P.x - b.x) * e * 0.12; b.z += (P.z - b.z) * e * 0.12; b.vx *= 0.8; b.vz *= 0.8; }
    }
    if (sp > 40) { b.vx = b.vz = 0; }
    for (const p of l) { p.step(t, l, inside); p.write(); }
    tape.record(b);
  }
  if (goals) c.things.need('goal');
  const G = goals ? [1, -1].map((s) => { const [x, z] = w(0, s * P.long / 2); return { x, z, y: c.site.height(x, z), yaw: P.yaw + (s > 0 ? Math.PI : 0) }; }) : [];
  return [shown(c, tape, at, ['football', 0.11], undefined, goals ? (_, h) => G.forEach((g) => h.put('goal', g.x, g.y, g.z, g.yaw)) : undefined)];
}

// ------------------------------------------------------------------------------------------------ throwing, catching, hoops

/** Round a hoop: one shoots, whoever is under it gathers the ball and passes out. */
function basketball(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const area = new Area(spot.area!), cast = new Cast(c.folk.kin, { ...spot, wear: spot.wear ?? 'sport' }), n = clamp(Math.ceil(spot.n), 1, 8), P = pitchIn(c, area, [26, 15], 5);
  if (!P) return [];
  const w = (u: number, v: number): [number, number] => { const [a, b] = turnBy(P.yaw, u, v); return [P.x + a, P.z + b]; }, [px, pz] = w(0, P.long / 2), yaw = P.yaw + Math.PI, hoop: [number, number] = [px + Math.sin(yaw) * 1.2, pz + Math.cos(yaw) * 1.2];
  const l = Array.from({ length: n }, (_, i) => { const p = cast.one(key * 37 + i, { child: hash(key, 910) < 0.3, female: hash(i, key + 911) < 0.25, ...(n > 5 && hash(key, 943) < 0.5 ? { kit: kit(key, i % 2, i >> 1) } : {}) }), a = yaw + ((i + 0.5) / n - 0.5) * 2.3, d = i === 1 ? 1.6 : 4.3 + hash(i, key + 912) * 2, q = new Player(p, c.people.scale(p), 0.95 + hash(i, key + 913) * 0.1).at(hoop[0] + Math.sin(a) * d, hoop[1] + Math.cos(a) * d); q.yaw = a + Math.PI; q.look(hoop[0], hoop[1]); return q; });
  const ok = (x: number, z: number): boolean => { const [u, v] = turnBy(-P.yaw, x - P.x, z - P.z); return Math.abs(u) < P.wide / 2 + 1 && Math.abs(v) < P.long / 2 && Math.hypot(x - px, z - pz) > 0.5 && !c.site.solid(x, z, 0.3); };
  const tape = new Tape(l, 'ready', hash(key, 914) * 80), b: Ball = { x: l[0].x, y: 1, z: l[0].z, vx: 0, vy: 0, vz: 0, hold: 0, hand: 2 }, steps = 900;
  let has = 0, mode: 'hold' | 'dribble' | 'shoot' | 'fly' | 'loose' | 'pass' = 'hold', until = 1, to = 0, goes = true;
  for (let k = 0; k < steps; k++) {
    const t = k * DT, ending = k > steps - 90, p = l[has];
    l.forEach((q, i) => { q.look(b.hold >= 0 ? l[b.hold].x : b.x, b.hold >= 0 ? l[b.hold].z : b.z); const d = Math.hypot(q.hx - q.x, q.hz - q.z); if (i !== has && d > 1) q.go(q.hx, q.hz, 2.0); });
    if (mode === 'hold') { b.hold = has; b.hand = 2; p.look(hoop[0], hoop[1]); if (t > until) { if (ending) { p.go(p.hx, p.hz, 1.4); if (has !== 0 && p.free(t)) { mode = 'pass'; to = 0; until = t + 0.64; p.once('toss', k); } } else if (n > 1 && hash(k, key + 915) < 0.35) { mode = 'pass'; to = (has + 1 + Math.floor(hash(k, key + 916) * (n - 1))) % n; until = t + 0.64; p.once('toss', k); } else if (Math.hypot(p.x - hoop[0], p.z - hoop[1]) > 5.6 || hash(k, key + 917) < 0.5) { mode = 'dribble'; until = t + 1.5 + hash(k, key + 918) * 1.5; } else { mode = 'shoot'; until = t + 0.8; p.once('shoot', k); goes = hash(k, key + 919) < 0.5; } } }
    else if (mode === 'dribble') { const a = yaw + (hash(k - (k % 15), key + 920) - 0.5) * 1.6, x = hoop[0] + Math.sin(a) * 3.8, z = hoop[1] + Math.cos(a) * 3.8; p.go(x, z, 1.7); const f = ((t * 1.34) % 1 + 1) % 1, [u, v] = turnBy(p.yaw, -0.30, 0.42); b.hold = -1; b.x = p.x + u; b.z = p.z + v; b.y = 0.72 * Math.abs(Math.cos(f * Math.PI)) ** 1.0 * p.size; if (t > until) { mode = 'hold'; until = t + 0.35; p.want = 0; } }
    else if (mode === 'shoot') { p.look(hoop[0], hoop[1]); p.want = 0; if (t >= until) { const [u, v] = turnBy(p.yaw, -0.06, 0.3); b.x = p.x + u; b.z = p.z + v; b.y = 2.15 * p.size; const miss = goes ? 0 : 0.3; send(b, hoop[0] + miss * Math.cos(k), 3.1 - 0.12, hoop[1] + miss * Math.sin(k), 0.95); mode = 'fly'; until = t + 0.95; } }
    else if (mode === 'pass') { const q = l[to]; p.look(q.x, q.z); q.look(p.x, p.z); q.want = 0; if (b.hold >= 0 && t >= until) { const [u, v] = turnBy(p.yaw, -0.1, 0.5); b.x = p.x + u; b.z = p.z + v; b.y = 1.4 * p.size; const [m, o] = turnBy(q.yaw, 0, 0.4), T = 0.35 + Math.hypot(q.x - p.x, q.z - p.z) * 0.07; send(b, q.x + m, 1.15 * q.size, q.z + o, T); until = t + T; q.once('catch', Math.max(0, Math.round(k + T / DT - 5.5))); } else if (b.hold < 0) { fly(b); if (t >= until) { has = to; mode = 'hold'; until = t + 0.6 + hash(k, key + 921); } } }
    else if (mode === 'fly') { fly(b); if (t >= until) { b.vx = goes ? 0 : (hash(k, key + 922) - 0.5) * 3 + Math.sin(yaw) * 1.4; b.vz = goes ? 0 : (hash(k, key + 923) - 0.5) * 3 + Math.cos(yaw) * 1.4; b.vy = goes ? -1.5 : 1.6; mode = 'loose'; let d = 1e9; l.forEach((q, i) => { const e = Math.hypot(q.x - hoop[0], q.z - hoop[1]) + (i === has && n > 1 ? 2 : 0); if (e < d) { d = e; to = i; } }); has = to; } }
    else { fly(b); if (b.y < 0) { b.y = 0; b.vy = Math.max(0, -b.vy * 0.68); b.vx *= 0.8; b.vz *= 0.8; if (b.vy < 0.4) b.vy = 0; } p.go(b.x + b.vx * 0.3, b.z + b.vz * 0.3, 3); if (Math.hypot(p.x - b.x, p.z - b.z) < 0.7 && b.y < 1.5) { mode = 'hold'; until = t + 0.7; p.want = 0; } }
    if (k === steps - 1) { b.hold = 0; b.hand = 2; }
    for (const q of l) { q.step(t, l, ok); q.write(); }
    tape.record(b);
  }
  c.things.need('hoop'); c.site.take(px, pz, 0.5);
  const y = c.site.height(px, pz);
  return [shown(c, tape, { x: P.x, z: P.z, r: P.long / 2 + 2 }, ['basketball', 0.12], undefined, (_, h) => h.put('hoop', px, y, pz, yaw))];
}

/** Two or four, and a ball over the net and back, with a wait between one rally and the next. */
function tennis(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const area = new Area(spot.area!), cast = new Cast(c.folk.kin, { ...spot, wear: spot.wear ?? 'sport' }), P = pitchIn(c, area, [30, 14], 7);
  if (!P) return [];
  const n = spot.n >= 3.5 && P.wide > 10 ? 4 : 2, H = Math.min(11.2, P.long / 2 - 1), w = (u: number, v: number): [number, number] => { const [a, b] = turnBy(P.yaw, u, v); return [P.x + a, P.z + b]; };
  const l = Array.from({ length: n }, (_, i) => { const s = i % 2 ? -1 : 1, p = cast.one(key * 41 + i, { child: false }), [x, z] = w(n === 4 ? (i < 2 ? 2.4 : -2.4) * s : 0.4, s * H * (i < 2 ? 1 : 0.55)), q = new Player(p, c.people.scale(p), 1).at(x, z); q.yaw = P.yaw + (s > 0 ? Math.PI : 0); return q; });
  const ok = (x: number, z: number): boolean => !c.site.solid(x, z, 0.3), tape = new Tape(l, 'ready', hash(key, 930) * 60), b: Ball = { x: l[0].x, y: 1, z: l[0].z, vx: 0, vy: 0, vz: 0, hold: 0, hand: 0 }, steps = 760, g = 7;
  let turn = 0, shots = 0, hit = 0, next: [number, number] = [l[0].x, l[0].z], live = false, serve = 2;
  for (let k = 0; k < steps; k++) {
    const t = k * DT, ending = k > steps - 60, s = turn % 2 ? -1 : 1, p = l[turn];
    l.forEach((q, i) => { const o = i % 2 ? -1 : 1, [nx, nz] = w(0, -o * H); q.look(b.hold < 0 ? b.x : nx, b.hold < 0 ? b.z : nz); if (!(live && i === turn)) { const d = Math.hypot(q.hx - q.x, q.hz - q.z); if (d > 0.7) q.go(q.hx, q.hz, live ? 2.4 : 1.3); } });
    if (!live) {
      if (b.hold < 0) { fly(b, g); if (b.y < 0) { b.y = 0; b.vy = Math.max(0, -b.vy * 0.6); b.vx *= 0.7; b.vz *= 0.7; } if (t > serve - 2.2) { turn = shots % 2; b.hold = turn; b.hand = 0; } }
      else { const q = l[b.hold]; if (t >= serve && !ending && q.v < 0.2) { live = true; turn = b.hold; next = [q.x, q.z]; hit = t + 0.68; q.once('forehand', k); shots = 5 + Math.floor(hash(k, key + 931) * 7); } }
      if (ending && b.hold !== 0) { b.hold = 0; b.hand = 0; }
    } else {
      // to where it comes down, then round with the racket
      if (b.hold < 0) fly(b, g);
      if (b.y < 0) { b.y = 0; b.vy = -b.vy * 0.78; }
      const reach = Math.hypot(next[0] - p.x, next[1] - p.z), left = hit - t;
      if (reach > 0.3) p.go(next[0], next[1], clamp(reach / Math.max(0.3, left - 0.35), 1.2, 5));
      if (left <= 0) {
        if (b.hold >= 0) { const [u, v] = turnBy(p.yaw, -0.7, 0.4); b.x = p.x + u; b.z = p.z + v; b.y = 0.95; b.hold = -1; }
        if (--shots <= 0 || ending) { live = false; serve = t + 5; const [x, z] = w((hash(k, key + 932) - 0.5) * 6, s * 0.4); send(b, x, 0, z, 0.8, g); shots = k; }
        else {
          const side = turn % 2 ? -1 : 1, mates = l.map((_, i) => i).filter((i) => i % 2 !== turn % 2), to = mates[Math.floor(hash(k, key + 933) * mates.length)], q = l[to], hand = hash(k, key + 934) < 0.62, T = 1.35 + hash(k, key + 935) * 0.25, [hu, hv] = turnBy(-P.yaw, q.hx - P.x, q.hz - P.z), U = clamp(hu + (hash(k, key + 936) - 0.5) * (n === 4 ? 2.6 : 5.6), -4.3, 4.3), [x, z] = w(U, hv);
          // over the net, down once, up to the racket
          b.vx = (x - b.x) / T; b.vz = (z - b.z) / T; const T1 = T * 0.68; b.vy = (0 - b.y + 0.5 * g * T1 * T1) / T1;
          const yawTo = P.yaw + (side > 0 ? 0 : Math.PI), [ou, ov] = turnBy(yawTo, hand ? 0.72 : -0.62, -0.42); next = [x + ou, z + ov]; turn = to; hit = t + T;
          q.once(hand ? 'forehand' : 'backhand', Math.round(k + T / DT - 6.75));
        }
      }
    }
    for (const q of l) { q.step(t, l, ok); q.write(); }
    tape.record(b);
  }
  c.things.need('net'); c.things.need('racket');
  const y = c.site.height(P.x, P.z), hues = l.map((_, i) => pick(BRIGHT, hash(i, key + 937)));
  for (let u = -5; u <= 5; u += 1) { const [x, z] = w(u, 0); c.site.take(x, z, 0.4); }
  return [shown(c, tape, { x: P.x, z: P.z, r: H + 3 }, ['tennisball', 0.034], (_, h) => l.forEach((q, i) => h.fist('racket', q.p, 1, hues[i])), (_, h) => h.put('net', P.x, y, P.z, P.yaw))];
}

// ------------------------------------------------------------------------------------------------------ children, and dogs' days

/** Children let loose: one is it, the rest keep away; or a ball goes round a ring. Grown-ups stand by and watch. */
function play(c: Ctx, spot: SpotDoc, key: number): Party[] {
  const area = new Area(spot.area!), cast = new Cast(c.folk.kin, spot), out: Party[] = [], ok = (x: number, z: number): boolean => c.site.free(x, z, 0.3, 0.4) && area.has(x, z);
  let left = Math.max(2, Math.ceil(spot.n));
  for (let g = 0; left > 0 && g < 30; g++) {
    const seed = key * 47 + g * 53, m = Math.min(left, 3 + Math.floor(hash(seed, 940) * 4)), R = clamp(Math.sqrt(area.size / Math.PI) * 0.7, 2.5, 9), at = area.find(seed, (x, z) => ok(x, z) && [0, 1, 2, 3, 4, 5].filter((i) => ok(x + Math.sin(i) * R * 0.7, z + Math.cos(i) * R * 0.7)).length > 3 && c.site.empty(x, z, R * 0.6), 60);
    if (!at) { if (g > 6) break; continue; }
    const [x, z] = at, ball = m > 1 && hash(seed, 941) < 0.45, near = (u: number, v: number): boolean => Math.hypot(u - x, v - z) < R + 1.5 && ok(u, v), l = Array.from({ length: m }, (_, i) => { const p = cast.one(seed + i, { child: true, free: true }), a = (i / m) * TAU + hash(seed + i, 942) * 0.6, d = ball ? Math.min(R, 2.2 + m * 0.35) : R * (0.4 + hash(seed + i, 943) * 0.5), q = new Player(p, c.people.scale(p), 0.85 + hash(seed + i, 944) * 0.3).at(x + Math.sin(a) * d, z + Math.cos(a) * d); q.yaw = a + Math.PI; q.look(x, z); return q; });
    const tape = new Tape(l, ball ? 'ready' : 'left', hash(seed, 945) * 90), steps = 820, b: Ball = { x: l[0].x, y: 1, z: l[0].z, vx: 0, vy: 0, vz: 0, hold: ball ? 0 : -1, hand: 2 };
    let has = 0, to = 0, until = 1.5, it = 0, since = 0;
    for (let k = 0; k < steps; k++) {
      const t = k * DT, ending = k > steps - 90;
      if (ball) {
        const p = l[has], q = l[to];
        l.forEach((o, i) => { const s = b.hold >= 0 ? l[b.hold] : null; o.look(s && s !== o ? s.x : s ? q.x : b.x, s && s !== o ? s.z : s ? q.z : b.z); if (i !== to || b.hold >= 0) { const d = Math.hypot(o.hx - o.x, o.hz - o.z); if (d > 0.8 || ending) o.go(o.hx, o.hz, 1.6); } });
        if (b.hold >= 0) {
          if (to === has) { if (t > until && (!ending || has !== 0)) { to = ending ? 0 : (has + 1 + Math.floor(hash(k, seed + 946) * (m - 1))) % m; p.once('toss', k); until = t + 0.64; } }
          else if (t >= until) { const [u, v] = turnBy(p.yaw, -0.1, 0.5); b.x = p.x + u; b.z = p.z + v; b.y = 1.45 * p.size; const wild = hash(k, seed + 947) < 0.25 && !ending ? 1.6 : 0.2, tx = q.x + (hash(k, seed + 948) - 0.5) * wild, tz = q.z + (hash(k, seed + 949) - 0.5) * wild, [m0, m1] = turnBy(q.yaw, 0, 0.35), T = 0.75 + Math.hypot(tx - p.x, tz - p.z) * 0.06; send(b, tx + m0, 1.15 * q.size, tz + m1, T); q.go(tx, tz, 2.6); q.once('catch', Math.round(k + T / DT - 5.5)); until = t + T; }
        } else { fly(b); if (t >= until) { has = to; b.hold = has; b.hand = 2; until = t + 0.8 + hash(k, seed + 950) * 1.6; } }
      } else if (ending) l.forEach((o) => { o.go(o.hx, o.hz, 1.8); o.look(x, z); });
      else {
        // it runs at the nearest; those it is close to run; the rest dance about and get their breath back
        const c0 = l[it]; let d0 = 1e9, prey = -1;
        l.forEach((o, i) => { if (i === it) return; const d = Math.hypot(o.x - c0.x, o.z - c0.z) + (i === since ? 6 : 0); if (d < d0) { d0 = d; prey = i; } });
        l.forEach((o, i) => {
          o.look(c0.x, c0.z);
          if (i === it) { const q = l[prey] ?? o, tired = Math.sin(t * 0.5 + seed) > 0.75; o.look(q.x, q.z); if (tired) o.want = 0; else o.go(q.x + Math.sin(q.yaw) * q.v * 0.4, q.z + Math.cos(q.yaw) * q.v * 0.4, 3.9); return; }
          const d = Math.hypot(o.x - c0.x, o.z - c0.z);
          if (d < 4.2) { const a = Math.atan2(o.x - c0.x, o.z - c0.z) + Math.sin(t * 0.9 + i * 2) * 0.9, e = Math.hypot(o.x - x, o.z - z) / R; let u = o.x + Math.sin(a) * 3.5, v = o.z + Math.cos(a) * 3.5; u += (x - u) * Math.min(0.85, e * e * 0.7); v += (z - v) * Math.min(0.85, e * e * 0.7); o.go(u, v, i === prey ? 4.0 : 3.2); }
          else if (o.v < 0.3 && o.free(t) && hash(k + i * 77, seed + 951) < 0.012) o.once(pick(['cheer', 'wave'] as Doable[], hash(k, i)), k);
          else if (hash(k + i * 31, seed + 952) < 0.01) { const a = hash(k, i + 5) * TAU, d1 = R * Math.sqrt(hash(k, i + 9)); o.go(x + Math.sin(a) * d1, z + Math.cos(a) * d1, 1.6 + hash(k, i) * 1.6); }
        });
        if (d0 < 0.95 && prey >= 0) { since = it; it = prey; l[it].want = 0; l[it].v *= 0.4; }
      }
      for (const o of l) { o.step(t, l, near); o.write(); }
      tape.record(b);
    }
    left -= m;
    c.site.take(x, z, R);
    out.push(shown(c, tape, { x, z, r: R + 1 }, ball ? ['beachball', 0.14, pick(BRIGHT, hash(seed, 953)), pick(BRIGHT, hash(seed, 954))] : null));
  }
  return out;
}

/** The parties of a spot whose doing is a game. */
export function games(c: Ctx, spot: SpotDoc, key: number): Party[] {
  if (!spot.area || spot.area.length < 6) return [];
  return spot.do === 'football' ? football(c, spot, key) : spot.do === 'basketball' ? basketball(c, spot, key) : spot.do === 'tennis' ? tennis(c, spot, key) : spot.do === 'play' ? play(c, spot, key) : [];
}
