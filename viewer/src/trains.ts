// The trains of an elevated railway (`elevated` in world.json; photocopy/elevated.py builds what they run on). Where each one is
// follows from the clock alone: every track has one timetable, worked out once from its bends and its stops, and its trains all
// keep to it, so many seconds apart; so they never meet, and a still comes out the same twice. A car hangs between its two trucks,
// each of which follows the rail. All cars of one make are one draw, near and far, and so are all trucks.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, cameraWorldMatrix, clamp, cos, dot, exp, float, floor, fract, fwidth, length, max, mix, normalize, oneMinus, positionWorld, property, reflect, renderGroup, select, sin, smoothstep, step, texture,
  transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { toWorld } from './cars-material';
import { solid } from './casters';
import { indoors, lampLight, thrownLight } from './lamplight';
import { noiseTexture } from './noise';
import { hash } from './roads';
import { byHour } from './traffic';
import { CAR, SKIN, carShape, trucks, type Stock } from './trains-shapes';
import { drop, heaven, street, streetLight, type Setting } from './vehicle-street';
import type { Walls } from './vehicle-walls';
import type { WorldDoc } from './load';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface TrackDoc {
  id: number; /** x, y, z of the top of the rail, the way the trains run */ line: [number, number, number][]; loop: boolean;
  /** metres along the line where the middle of a train halts */ stops: number[]; /** which side each platform is on, 1 the right; found from the other tracks where it is not said */ sides?: (1 | -1)[];
  name: string; stock: string;
}
export interface ElevatedDoc { tracks: TrackDoc[]; seed: number }

// ------------------------------------------------------------------------------------------------ the timetable

/** Metres a second on the straight, and the least in any bend; the push to the side people put up with; how briskly it gets going and stops; seconds at a platform; seconds from one train to the next. */
const FAST = 11.1, SLOW = 4.3, ASIDE = 0.9, GO = 0.95, BRAKE = 0.9, HALT = 20, APART = 160;
/** metres between two points of a line as it is kept */
const STEP = 0.5;
/** what runs in Chicago: the colour on its box, how many cars, which make */
const LINES: Record<string, [colour: number, cars: number, stock: Stock]> = { brown: [0x7a4420, 8, 'old'], green: [0x0aa84a, 6, 'new'], orange: [0xff5a1c, 8, 'old'], pink: [0xf07fae, 6, 'new'], purple: [0x6a35b8, 6, 'new'], red: [0xd6162f, 8, 'new'], blue: [0x1c9fe0, 8, 'old'], yellow: [0xf5dd10, 2, 'new'] };

interface Spot { x: number; y: number; z: number }

export class Track {
  readonly len: number;
  /** seconds from one end to the other, or once round */
  readonly lasts: number;
  /** the most cars a train of it has, and half such a train's length */
  readonly cars: number;
  readonly half: number;
  readonly apart: number;
  /** trains on the way at once, on a line that closes */
  readonly round: number;
  /** seconds its clock is ahead of the page's */
  ahead = 0;
  private readonly p: Float32Array;
  private readonly n: number;
  /** seconds at which the middle of a train comes by each point of its way, and how fast; and when it stands: from, till, which side its doors open */
  private readonly at: Float32Array;
  private readonly v: Float32Array;
  readonly halts: { from: number; till: number; side: number }[] = [];
  private readonly runs: string[];

  constructor(readonly doc: TrackDoc, private readonly seed: number, side: (x: Spot, dx: number, dz: number) => number) {
    // a smooth line through its points: rails do not turn at corners
    const l = doc.line.filter((q, i, a) => !i || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1], q[2] - a[i - 1][2]) > 0.05), closed = doc.loop;
    if (closed && Math.hypot(l[0][0] - l.at(-1)![0], l[0][2] - l.at(-1)![2]) < 0.05) l.pop();
    const m = l.length, q = (i: number): [number, number, number] => (closed ? l[((i % m) + m) % m] : l[Math.max(0, Math.min(m - 1, i))]), gap = (i: number): number => { const a = q(i), b = q(i + 1); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); };
    const way = (i: number): number[] => { const a = q(i - 1), b = q(i), c = q(i + 1), h = gap(i - 1), k = gap(i); return b.map((v, j) => (h < 0.01 ? (c[j] - v) / k : k < 0.01 ? (v - a[j]) / h : (((v - a[j]) / h) * k + ((c[j] - v) / k) * h) / (h + k))); };
    const fine: number[] = [];
    for (let i = 0; i < (closed ? m : m - 1); i++) {
      const a = q(i), b = q(i + 1), h = gap(i), s = way(i), e = way(i + 1), n = Math.ceil(h / 0.25);
      for (let k = 0; k < n; k++) { const t = k / n, u = t * t, w = u * t; for (let j = 0; j < 3; j++) fine.push((2 * w - 3 * u + 1) * a[j] + (w - 2 * u + t) * h * s[j] + (3 * u - 2 * w) * b[j] + (w - u) * h * e[j]); }
    }
    fine.push(...(closed ? l[0] : l.at(-1)!));
    // the same distance from point to point; and where the stops, given along the line as it came, are on it
    const long = [0];
    for (let i = 3; i < fine.length; i += 3) long.push(long.at(-1)! + Math.hypot(fine[i] - fine[i - 3], fine[i + 1] - fine[i - 2], fine[i + 2] - fine[i - 1]));
    this.len = long.at(-1)!;
    this.n = Math.max(2, Math.round(this.len / STEP));
    this.p = new Float32Array((this.n + 1) * 3);
    for (let i = 0, k = 0; i <= this.n; i++) {
      const s = (i / this.n) * this.len;
      while (k < long.length - 2 && long[k + 1] < s) k++;
      const t = Math.min(1, (s - long[k]) / Math.max(1e-6, long[k + 1] - long[k]));
      for (let j = 0; j < 3; j++) this.p[i * 3 + j] = fine[k * 3 + j] + (fine[k * 3 + 3 + j] - fine[k * 3 + j]) * t;
    }
    let given = 0;
    for (let i = 0; i < (closed ? m : m - 1); i++) given += gap(i);
    const words = doc.name.toLowerCase(), named = Object.keys(LINES).filter((k) => words.includes(k));
    this.runs = named.length ? named : closed ? (/inner/.test(words) ? ['orange', 'pink', 'purple'] : ['brown', 'orange', 'pink']) : ['green', 'brown', 'pink', 'orange', 'purple'];
    // a short line has short trains
    const room = Math.max(1, Math.floor(this.len / (closed ? 3 : 1.2) / CAR.pitch / 2)) * 2;
    this.cars = Math.min(room, Math.max(...this.runs.map((k) => LINES[k][1])));
    this.half = (this.cars * CAR.pitch) / 2;

    // how fast each bend may be taken, by the sharpest under any part of the train
    const total = closed ? this.n : this.n + Math.ceil((this.half * 2) / STEP), first = closed ? 0 : -this.half, ds = closed ? this.len / this.n : STEP, bend = new Float32Array(this.n + 1), a: Spot = { x: 0, y: 0, z: 0 }, b = { ...a }, c = { ...a };
    for (let i = 0; i <= this.n; i++) {
      const s = (i / this.n) * this.len, h = 5;
      this.on(s - h, a); this.on(s, b); this.on(s + h, c);
      const u = Math.atan2(b.x - a.x, b.z - a.z), w = Math.atan2(c.x - b.x, c.z - b.z), k = Math.abs(Math.atan2(Math.sin(w - u), Math.cos(w - u))) / h;
      bend[i] = closed || (s > h && s < this.len - h) ? Math.max(SLOW, Math.min(FAST, Math.sqrt(ASIDE / Math.max(k, 1e-5)))) : FAST;
    }
    const v = (this.v = new Float32Array(total + 1)), reach = Math.ceil(this.half / STEP), low: number[] = [];
    for (let i = 0; i <= total; i++) { // the least within reach of each point, by a queue
      const from = (j: number): number => { const k = closed ? ((j % this.n) + this.n) % this.n : j - reach; return k < 0 || k > this.n ? FAST : bend[k]; };
      if (!i) for (let j = -reach; j < reach; j++) { while (low.length && from(low.at(-1)!) >= from(j)) low.pop(); low.push(j); }
      while (low.length && from(low.at(-1)!) >= from(i + reach)) low.pop();
      low.push(i + reach);
      while (low[0] < i - reach) low.shift();
      v[i] = from(low[0]);
    }
    const where = doc.stops.map((s, i) => ({ i: Math.round(((s / given) * this.len - first) / ds), side: doc.sides?.[i] ?? 0 })).filter((s) => s.i >= 0 && s.i <= total).sort((x, y) => x.i - y.i);
    for (const s of where) v[s.i] = 0;
    // gently at first and at last
    const ease = (u: number, most: number): number => most * Math.min(1, 0.45 + u * 0.3);
    for (let lap = 0; lap < (closed ? 2 : 1); lap++) {
      if (closed) v[0] = v[total] = Math.min(v[0], v[total]);
      for (let i = 1; i <= total; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * ease(v[i - 1], GO) * ds));
      if (closed) v[0] = v[total] = Math.min(v[0], v[total]);
      for (let i = total - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * ease(v[i + 1], BRAKE) * ds));
    }
    this.at = new Float32Array(total + 1);
    let t = 0, next = 0;
    for (let i = 0; i <= total; i++) {
      if (i) t += (2 * ds) / Math.max(0.05, v[i - 1] + v[i]);
      this.at[i] = t;
      if (where[next]?.i === i && !(closed && i === total)) {
        const s = first + i * ds;
        this.on(s - 1, a); this.on(s, b); this.on(s + 1, c);
        this.halts.push({ from: this.at[i], till: this.at[i] + HALT, side: where[next].side || side(b, c.x - a.x, c.z - a.z) });
        t = this.at[i] + HALT;
        while (where[next]?.i === i) next++;
      }
    }
    this.first = first; this.ds = ds;
    this.lasts = t;
    this.round = closed ? Math.max(1, Math.min(Math.max(2, Math.round(t / 260)), Math.floor(t / 75), Math.floor(this.len / (this.half * 2.6)))) : 0;
    this.apart = closed ? t / this.round : APART;
  }
  private readonly first: number;
  private readonly ds: number;

  /** The rail so far along; past an end of an open one, straight on. */
  on(s: number, out: Spot): boolean {
    const { p, n, len } = this, u = ((this.doc.loop ? ((s % len) + len) % len : s) / len) * n, i = Math.max(0, Math.min(n - 1, Math.floor(u))), t = u - i, o = i * 3;
    out.x = p[o] + (p[o + 3] - p[o]) * t; out.y = p[o + 1] + (p[o + 4] - p[o + 1]) * t; out.z = p[o + 2] + (p[o + 5] - p[o + 2]) * t;
    return u >= 0 && u <= n;
  }

  /** Where the middle of a train is, so many seconds on its way: metres along the line, how fast, and how far its doors are open and on which side. */
  when(t: number, out: Run): void {
    const { at, v, ds } = this;
    out.open = 0;
    let lo = 0, hi = at.length - 1;
    const h = this.halts.find((q) => t >= q.from && t <= q.till);
    if (h) out.open = h.side * Math.max(0, Math.min(1, (t - h.from - 1.2) / 1.6, (h.till - 1.6 - t) / 1.6));
    // the clock stands at a halt, so the time since the last point is counted from its end
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= t) lo = m; else hi = m; }
    const from = at[lo], stood = h ?? this.halts.find((q) => q.from === from), u = h ? 0 : Math.max(0, t - (stood ? stood.till : from)), push = (v[hi] ** 2 - v[lo] ** 2) / (2 * ds);
    out.s = this.first + lo * ds + Math.min(ds, v[lo] * u + 0.5 * push * u * u);
    out.v = h ? 0 : Math.max(0, v[lo] + push * u);
  }
  /** When the middle of a train is there. */
  time(s: number): number { return this.at[Math.max(0, Math.min(this.at.length - 1, Math.round((s - this.first) / this.ds)))]; }

  /** The line a train runs on, by its number. */
  run(k: number): [colour: number, cars: number, stock: Stock] {
    const [c, n, s] = LINES[this.runs[Math.floor(hash(k * 7 + this.seed, 811 + this.doc.id) * this.runs.length) % this.runs.length]];
    return [c, Math.min(n, this.cars), s];
  }
  /** Every train on it at a time of the page's clock. */
  *trains(clock: number, out: Run): Generator<Run> {
    const t = clock + this.ahead;
    if (this.doc.loop) for (let k = 0; k < this.round; k++) { this.when((((t + k * this.apart) % this.lasts) + this.lasts) % this.lasts, out); out.k = k; yield out; }
    else for (let k = Math.ceil((t - this.lasts) / this.apart); k <= Math.floor(t / this.apart); k++) { this.when(t - k * this.apart, out); out.k = k; yield out; }
  }
}
interface Run { k: number; s: number; v: number; open: number }

// ------------------------------------------------------------------------------------------------ what they are made of

/** What all their materials share. `unit` is the light that comes out as white on screen. */
export interface Shared { sky: Sky; unit: N; tar: N }

/**
 * Instance attributes. carA = x y z yaw; carB = pitch, roll, doors open (below nought on the right), lamps (1 white, 2 red);
 * carC = the line's colour, seed; carD = wall to the left, to the right (vehicle-walls.ts), rail over the street, how full.
 */
function frame() {
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), D = attribute('carD', 'vec4'), P = attribute('position', 'vec3'), stuff = attribute('stuff', 'vec3'), way = attribute('way', 'float');
  const who = step(abs(stuff.z.sub(SKIN.who)), 0.5), side = way.sign(), slide = max(B.z.mul(side), 0).mul(select(abs(way).greaterThan(1.5), float(-1), float(1))).mul(0.6).mul(oneMinus(who));
  // a seat nobody has taken: they are folded away into a point under the floor
  const gone = who.mul(step(D.w, fract(way.add(C.w.mul(7.31))))), p = select(gone.greaterThan(0.5), vec3(0, 0.9, 0), vec3(P.x, P.y, P.z.add(slide)));
  const position = toWorld(p, A.w, B.x, B.y).add(A.xyz), normal = toWorld(attribute('normal', 'vec3'), A.w, B.x, B.y);
  const turn = varying(vec2(cos(A.w), sin(A.w))) as N, walls = varying(vec4(D.x.mod(100), floor(D.x.div(100)), D.y.mod(100), floor(D.y.div(100)))) as N;
  // the point in the car's own frame, but as high as it is over the street
  const at = varying(vec4(p.x, p.y.add(D.z), p.z.mul(0.3), 1.42)) as N;
  return { B, C, D, stuff, position, normal, p, turn, at, setting: (k: Shared): Setting => ({ left: vec3(turn.x, 0, turn.y.negate()), ahead: vec3(turn.y, 0, turn.x), walls, at, tar: k.tar }) };
}

export function carMaterial(k: Shared): THREE.MeshStandardNodeMaterial {
  const m = solid(new THREE.MeshStandardNodeMaterial()), f = frame(), s = f.setting(k), { sky } = k, nW = varying(f.normal) as N;
  m.positionNode = f.position;
  // the far shape throws the shadow: let in a little, it cannot mottle the near one
  m.castShadowPositionNode = f.position.sub(f.normal.mul(0.035));
  m.receivedShadowPositionNode = positionWorld.add(normalize(nW).mul(0.05)).add(vec3(sky.sunDir).mul(0.03));
  const paint = varying(vec4(attribute('paint', 'vec3'), f.stuff.x)) as N, kind = varying(vec3(f.stuff.y, f.stuff.z, f.B.w)) as N, own = varying(f.C) as N, P = varying(f.p) as N;
  const pR = property('float', 'trainRough'), pM = property('float', 'trainMetal'), pE = property('vec3', 'trainGlow'), pA = property('float', 'trainShut'), pN = property('vec3', 'trainNormal');
  m.colorNode = Fn(() => {
    const col = paint.rgb.toVar(), rough = paint.a.toVar(), metal = kind.x.toVar(), what = floor(kind.y.add(0.5)).toVar(), n = normalize(nW).toVar(), ao = float(1).toVar(), glow = vec3(0).toVar(), is = (i: number): N => what.equal(i);
    const px = length(fwidth(P)).toVar(), L = length(positionWorld.sub(cameraPosition)).toVar(), dark = sky.darkness, along = vec3(s.ahead), warm = vec3(1, 0.93, 0.80);
    const soft = texture(noiseTexture(), vec2(P.z.mul(0.11).add(own.w), P.y.mul(0.16).add(own.w.mul(3)).add(P.x.sign().mul(0.21)))).toVar(), grit = texture(noiseTexture(), vec2(P.z.mul(0.9).add(own.w.mul(5)), P.y.mul(0.13))).toVar();
    If(is(SKIN.flute).or(is(SKIN.sheet)), () => {
      // steel in sheets that are not quite flat, rubbed lengthwise; and what the rain has run down it since it was last washed
      const wave = soft.rg.sub(0.5).mul(oneMinus(smoothstep(60, 160, L))).toVar();
      n.addAssign(vec3(0, 1, 0).mul(wave.x.mul(0.055)).add(along.mul(wave.y.mul(0.03))));
      const film = clamp(grit.b.sub(0.42).mul(0.8).add(smoothstep(1.7, 1.0, P.y).mul(0.22)), 0, 0.4).mul(own.w.mul(0.4).add(0.25));
      If(is(SKIN.flute), () => {
        // ribs a hand's breadth apart, half round: each mirrors sky and street in turn
        const turn = P.y.sub(1.08).div(0.0514).toVar(), near = smoothstep(0.55, 0.16, px.div(0.0514)).toVar(), u = fract(turn).mul(2).sub(1).toVar();
        n.addAssign(vec3(0, 1, 0).mul(u.mul(0.62).mul(near)));
        ao.assign(mix(float(0.90), oneMinus(smoothstep(0.62, 1, abs(u)).mul(0.55)), near));
        rough.addAssign(oneMinus(near).mul(0.14));
      });
      // (rubbed lengthwise it throws light up and down, not along: a street in it is a grey blur, so some of it counts as dull)
      col.assign(mix(col, vec3(0.20, 0.185, 0.165), film)); metal.assign(float(0.6).sub(film.mul(0.5))); rough.addAssign(film.mul(0.4).add(grit.g.sub(0.5).mul(0.06)).add(0.18));
    }).ElseIf(is(SKIN.roof), () => {
      const soot = clamp(soft.b.sub(0.5).mul(0.22).add(grit.r.sub(0.5).mul(0.16)).add(0.48), 0, 0.85);
      // ribs along it, and the dust of brakes
      const rib = abs(fract(P.x.div(0.12)).sub(0.5)).mul(2), near = smoothstep(0.5, 0.14, px.div(0.12));
      ao.assign(oneMinus(smoothstep(0.75, 1, rib).mul(near).mul(0.5)));
      col.assign(mix(col, vec3(0.115, 0.10, 0.088), soot)); metal.mulAssign(oneMinus(soot)); rough.assign(mix(rough, float(0.9), soot));
    }).ElseIf(is(SKIN.under), () => {
      // everything down there is the colour of brake dust; the floor over it keeps the sky off
      col.assign(mix(col, vec3(0.135, 0.108, 0.086), grit.r.mul(0.5).add(0.3))); metal.mulAssign(0.6);
      ao.assign(smoothstep(1.2, 0.35, P.y).mul(0.6).add(0.3));
    }).ElseIf(is(SKIN.room).or(is(SKIN.who)), () => {
      ao.assign(0.32);
      glow.assign(col.mul(warm).mul(indoors.mul(0.62).add(k.unit.mul(0.08))).mul(smoothstep(0.7, 3.2, P.y).mul(0.6).add(0.4)).mul(select(P.z.greaterThan(5.965), float(0.07), float(1)))); // it is dark in the cab
    }).ElseIf(is(SKIN.tube), () => {
      ao.assign(0.3); glow.assign(warm.mul(indoors.mul(2.6).add(k.unit.mul(0.9))));
    }).ElseIf(is(SKIN.pane), () => {
      // glass one doesn't see through from there: a lit room with heads along its foot
      const heads = step(0.45, texture(noiseTexture(), vec2(P.z.mul(0.23).add(own.w.mul(3)), own.w)).g).mul(smoothstep(2.42, 2.30, P.y)), seen = smoothstep(1.85, 2.75, P.y).mul(0.55).add(0.35).mul(oneMinus(heads.mul(0.75)));
      glow.assign(warm.mul(seen).mul(indoors.mul(0.42).add(k.unit.mul(0.045))).mul(select(P.z.greaterThan(6.0), float(0.07), float(1))));
    }).ElseIf(is(SKIN.line), () => {
      // rows of small lamps, once one is near enough to tell
      const dots = length(fract(vec2(P.x.add(P.z), P.y).div(0.022)).sub(0.5)), near = smoothstep(0.4, 0.12, px.div(0.022));
      col.assign(own.rgb.mul(0.25));
      glow.assign(own.rgb.mul(k.unit).mul(mix(float(0.75), smoothstep(0.48, 0.25, dots).mul(1.35), near)).mul(dark.mul(1.6).add(1)));
    }).ElseIf(is(SKIN.head), () => {
      glow.assign(vec3(1, 0.95, 0.86).mul(k.unit).mul(step(abs(kind.z.sub(1)), 0.5)).mul(dark.mul(9).add(2.2)));
    }).ElseIf(is(SKIN.tail), () => {
      glow.assign(vec3(1, 0.035, 0.025).mul(k.unit).mul(step(abs(kind.z.sub(2)), 0.5)).mul(dark.mul(1.6).add(0.9)));
    });
    n.assign(normalize(n));
    const out = step(what, SKIN.pane - 0.5).mul(oneMinus(step(abs(what.sub(6.5)), 0.6))).add(step(SKIN.who + 0.5, what)), pools = max(nW.y.mul(0.58).add(0.40), 0.06);
    pE.assign(glow.add(col.mul(oneMinus(metal.mul(0.5))).mul(lampLight(positionWorld, s.at.y).mul(pools).add(thrownLight(positionWorld, nW, s.at.y))).mul(ao).mul(out)));
    pR.assign(clamp(rough, 0.05, 1)); pM.assign(metal); pA.assign(ao); pN.assign(n);
    return vec4(col, 1);
  })();
  m.normalNode = transformNormalToView(pN);
  m.roughnessNode = pR; m.metalnessNode = pM; m.aoNode = pA; m.emissiveNode = pE;
  (m as N).envNode = streetLight(sky, () => s);
  return m;
}

/** The windows of those close by: a little dark, and the more of a mirror the more aslant one looks. As the cars' in cars-material.ts. */
export function glassMaterial(k: Shared): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const f = frame(), s = f.setting(k), nW = varying(f.normal) as N, own = varying(f.C.w) as N, { sky } = k;
  m.positionNode = f.position;
  m.colorNode = Fn(() => {
    const V = normalize(positionWorld.sub(cameraPosition)).toVar(), n0 = normalize(nW).toVar(), n = n0.mul(select(dot(n0, V).greaterThan(0), float(-1), float(1))).toVar(), c = dot(n, V).negate().max(0).toVar();
    const F1 = oneMinus(c).pow(5).mul(0.96).add(0.043), F = F1.mul(2).div(F1.add(1)).toVar(), r = normalize(reflect(V, n)).toVar(), env = street(sky, s, r, float(0.06), heaven(r, float(0.06))).toVar();
    const film = texture(noiseTexture(), vec2(s.at.z.mul(1.3).add(own), s.at.y.mul(0.6))).b.mul(0.05).add(0.015), haze = sky.around(n.y).add(lampLight(positionWorld, s.at.y)).mul(vec3(0.30, 0.29, 0.27));
    return vec4(env.mul(F).add(haze.mul(film)), clamp(F.add(film).add(0.30), 0, 1));
  })();
  return m;
}

/** A glow round each lamp of an end, after dark, that never shrinks below a point of light. x and y of the shape are a corner, z which of the two. */
function haloMaterial(k: Shared): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), P = attribute('position', 'vec3'), red = step(1.5, B.w);
  const w = toWorld(vec3(P.z.mul(mix(float(0.80), float(1.05), red)), 1.46, CAR.half + 0.03), A.w, B.x, B.y).add(A.xyz), to = cameraPosition.sub(w), L = max(length(to), 0.1), facing = dot(toWorld(vec3(0, 0, 1), A.w, B.x), to.div(L));
  const size = max(mix(float(0.55), float(0.30), red).add(L.mul(0.0025)), L.mul(0.0045)), right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz, upward = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  m.positionNode = w.add(to.div(L).mul(0.35)).add(right.mul(P.x).add(upward.mul(P.y)).mul(size));
  const c = varying(P.xy) as N, tint = varying(mix(vec3(1, 0.93, 0.82).mul(3.4).mul(facing.max(0).pow(2).mul(0.8).add(0.2)), vec3(1.2, 0.04, 0.03), red).mul(smoothstep(-0.05, 0.2, facing)).mul(exp(L.div(-1800)))) as N;
  m.colorNode = Fn(() => { const r = length(c), g = exp(r.mul(r).mul(-28)).mul(1.6).add(exp(r.mul(-5)).mul(0.28)).mul(drop(1, 0.7, r)); return vec4(tint.mul(g).mul(k.unit).mul(k.sky.darkness), 1); })();
  return m;
}

// ------------------------------------------------------------------------------------------------ drawing them

/** Metres to which one sees into the windows, to which a truck has springs, and to which there is anything at all, at a field of view of fifty degrees; and how far off one still throws a shadow. */
const NEAR = 60, SPRINGS = 45, END = 2600, SHADED = 420;
/** floats an instance, carA to carD */
export const F = 16;

/** All of one shape. */
export class List {
  readonly data: Float32Array;
  n = 0;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly shapes: THREE.InstancedBufferGeometry[] = [];
  readonly meshes: THREE.Mesh[] = [];
  constructor(most: number, into: THREE.Group, ...parts: [THREE.BufferGeometry, THREE.Material][]) {
    this.data = new Float32Array(most * F);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, F, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    for (const [from, mat] of parts) {
      const g = new THREE.InstancedBufferGeometry(), m = new THREE.Mesh(g, mat);
      g.index = from.index;
      for (const k of Object.keys(from.attributes)) g.setAttribute(k, from.attributes[k]);
      ['carA', 'carB', 'carC', 'carD'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
      m.frustumCulled = m.visible = false;
      m.receiveShadow = !mat.transparent;
      if (mat.transparent) m.renderOrder = 4;
      this.shapes.push(g); this.meshes.push(m);
      into.add(m);
    }
  }
  add(from: Float32Array): void { if ((this.n + 1) * F <= this.data.length) this.data.set(from, this.n++ * F); }
  /** Draw them; `shown` of them only, when those after are here for their shadows. */
  send(shown = this.n): void {
    for (const [i, g] of this.shapes.entries()) { g.instanceCount = shown; this.meshes[i].visible = this.n > 0; }
    if (!this.n) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * F);
    this.buffer.needsUpdate = true;
  }
  /** Have it throw shadows for all of its list, whatever is shown of it. */
  shades(): this {
    const m = this.meshes[0], g = this.shapes[0];
    let shown = 0;
    m.castShadow = true;
    m.onBeforeShadow = () => { shown = g.instanceCount; g.instanceCount = this.n; };
    m.onAfterShadow = () => { g.instanceCount = shown; };
    return this;
  }
}

const tint = new THREE.Color();

export class Trains {
  readonly group = new THREE.Group();
  /** one spot of each train, the nearest to the ear, for sound-cars.ts; and where each car was drawn last */
  readonly heard: { x: number; y: number; z: number; yaw: number; kind: string; seed: number; brake: 0 | 1; speed: number }[] = [];
  readonly spots: { x: number; z: number }[] = [];
  private readonly k: Shared;
  private readonly tracks: Track[];
  private readonly bodies: Record<Stock, { near: List; far: List }>;
  private readonly near: List;
  private readonly far: List;
  private readonly halos: List;
  private readonly full: number;

  constructor(doc: WorldDoc, sky: Sky, private readonly height: (x: number, z: number) => number, private readonly walls: Walls | null) {
    const e = doc.elevated!, lines = e.tracks.filter((t) => t.line.length > 1), at = new Date(doc.time.utc), hour = at.getUTCHours() + at.getUTCMinutes() / 60 + doc.time.offset_h;
    this.k = { sky, unit: uniform(4).setGroup(renderGroup), tar: uniform(new THREE.Vector3(...(doc.roads?.tar ?? [0.10, 0.098, 0.095]))) };
    this.full = byHour([0.1, 0.05, 0.03, 0.03, 0.05, 0.15, 0.4, 0.8, 0.85, 0.5, 0.35, 0.35, 0.4, 0.4, 0.4, 0.5, 0.75, 0.9, 0.75, 0.5, 0.4, 0.35, 0.3, 0.2], hour);
    // the platform is away from the other track beside this one; or between the two, if they have drawn apart for it
    this.tracks = lines.map((t) => new Track(t, e.seed, (p, dx, dz) => {
      let best = 14, by = 1;
      for (const o of lines) if (o !== t) for (const q of o.line) { const d = Math.hypot(q[0] - p.x, q[2] - p.z); if (d < best && Math.abs(q[1] - p.y) < 3) { best = d; by = ((q[0] - p.x) * -dz + (q[2] - p.z) * dx > 0 ? 1 : -1) * (d < 6.5 ? -1 : 1); } }
      return by;
    }));
    this.begin(doc, e.seed);
    const most = this.tracks.reduce((n, t) => n + t.cars * (t.doc.loop ? t.round : Math.ceil(t.lasts / t.apart) + 1), 0), mat = carMaterial(this.k), glass = glassMaterial(this.k);
    const body = (s: Stock): { near: List; far: List } => { const q = carShape(s); return { near: new List(most, this.group, [q.near, mat], [q.glass, glass]), far: new List(most, this.group, [q.far, mat]).shades() }; };
    this.bodies = { new: body('new'), old: body('old') };
    const t = trucks();
    this.near = new List(most * 2, this.group, [t.near, mat]);
    this.far = new List(most * 2, this.group, [t.far, mat]).shades();
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([1, -1].flatMap((i) => [-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.halos = new List(most, this.group, [quad, haloMaterial(this.k)]);
  }

  /** Set each track's clock: where a track passes one of the places a world is looked at from first, a train is there as the clock begins. */
  private begin(doc: WorldDoc, seed: number): void {
    const eyes = [...doc.photos.map((p) => [p.pose.position[0], p.pose.position[2]]), ...(doc.stands ?? []), [0, 0]], p: Spot = { x: 0, y: 0, z: 0 };
    let met = 0;
    for (const t of this.tracks) {
      t.ahead = hash(t.doc.id + seed, 821) * t.apart;
      for (const [x, z] of eyes) {
        let best = 150, at = -1;
        for (let s = 0; s < t.len; s += 2) { t.on(s, p); const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; at = s; } }
        if (at < 0) continue;
        // one coming by, or standing at a platform if that is near; the next track's farther off, for two side by side hide each other
        const from = Math.max(0, at - 24 - 95 * met++), due = t.time(from), stop = t.halts.find((h) => Math.abs(h.from - t.time(at)) < 14);
        t.ahead = met === 1 && stop ? stop.from + 4 : due;
        break;
      }
    }
  }

  private readonly a: Spot = { x: 0, y: 0, z: 0 };
  private readonly b: Spot = { x: 0, y: 0, z: 0 };
  private readonly c: Spot = { x: 0, y: 0, z: 0 };
  private readonly d: Spot = { x: 0, y: 0, z: 0 };
  private readonly one = new Float32Array(F);
  private readonly run: Run = { k: 0, s: 0, v: 0, open: 0 };

  update(camera: THREE.PerspectiveCamera, clock: number): void {
    const { a, b, c, d, one, near, far, halos } = this, sky = this.k.sky, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), all = [near, far, halos, ...Object.values(this.bodies).flatMap((q) => [q.near, q.far])];
    this.k.unit.value = 0.32 / sky.exposure;
    for (const l of all) l.n = 0;
    this.heard.length = this.spots.length = 0;
    const later: [List, Float32Array][] = [];
    for (const t of this.tracks) for (const r of t.trains(clock, this.run)) {
      const [colour, cars, stock] = t.run(r.k), id = t.doc.id * 4096 + (r.k & 4095);
      let close = 1e9, ear: Trains['heard'][0] | null = null;
      tint.setHex(colour);
      for (let i = 0; i < cars; i++) {
        // coupled in pairs, back to back: every other one runs with its cab behind
        const s = r.s + ((cars - 1) / 2 - i) * CAR.pitch, way = i % 2 ? -1 : 1;
        if (!t.on(s + CAR.truck * way, a) || !t.on(s - CAR.truck * way, b)) continue; // not here yet, or gone
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2, L = Math.hypot(x - e.x, y + 2 - e.y, z - e.z);
        if (L > END * zoom) continue;
        const yaw = Math.atan2(a.x - b.x, a.z - b.z), [wl, wr] = this.walls?.sides(x, z, yaw) ?? [560, 560], over = Math.max(0, y - this.height(x, z)), luck = hash(id, 830 + i);
        one[0] = x; one[1] = y; one[2] = z; one[3] = yaw;
        one[4] = Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)); one[5] = Math.sin(s * 0.19 + luck * 6) * 0.0055 * Math.min(1, r.v / 8) * way;
        // (x runs to the left of whoever looks ahead)
        one[6] = -r.open * way; one[7] = i === 0 ? 1 : i === cars - 1 ? 2 : 0;
        one[8] = tint.r; one[9] = tint.g; one[10] = tint.b; one[11] = luck;
        one[12] = wl; one[13] = wr; one[14] = over; one[15] = Math.min(0.95, this.full * (0.6 + 0.8 * hash(id, 850 + i)));
        const own = this.bodies[stock], shade = L < SHADED * zoom;
        if (L < NEAR * zoom) { own.near.add(one); if (shade) later.push([own.far, one.slice()]); } else own.far.add(one);
        if (one[7] && (sky.darkness.value as number) > 0.02) halos.add(one);
        this.spots.push({ x, z });
        if (L < close) { close = L; ear = { x, y: y + 0.6, z, yaw: way > 0 ? yaw : yaw + Math.PI, kind: 'train', seed: 700000 + id, brake: 0, speed: r.v }; }
        for (const g of [way, -way]) {
          // each truck lies along its own two axles
          t.on(s + CAR.truck * g + 0.99, c); t.on(s + CAR.truck * g - 0.99, d);
          one[0] = (c.x + d.x) / 2; one[1] = (c.y + d.y) / 2; one[2] = (c.z + d.z) / 2; one[3] = Math.atan2(c.x - d.x, c.z - d.z); one[4] = Math.atan2(c.y - d.y, Math.hypot(c.x - d.x, c.z - d.z)); one[5] = one[6] = one[7] = 0;
          if (L < SPRINGS * zoom) { near.add(one); if (shade) later.push([far, one.slice()]); } else if (L < 700 * zoom) far.add(one);
        }
      }
      if (ear && close < 400) this.heard.push(ear);
    }
    // those one sees the near shape of come last in the far one's list, for the sun alone
    const shown = new Map(all.map((l) => [l, l.n]));
    for (const [l, v] of later) l.add(v);
    for (const l of all) l.send(shown.get(l));
  }
}
