// Sand to sea island, the worm toy: sand in the air. One set of soft sprites; at the click every one's flight is worked
// out on the CPU from the worm's own path (where on the body it left, when, how fast that part was moving), so any
// moment of the sequence can be held and both backends draw the same thing. In flight each falls under gravity
// against the air's drag towards the wind: a sprite's terminal speed is what it is made of, and that speed is what
// makes the worm's size read (a sheet of sand off a 120 m head takes six seconds to come down):
//   sheets   sand sliding off the lip and the rings' edges in clots: 20 to 28 m/s; they land round the body's foot and
//            are laid into the simulated sand where they land (the deposit handed to worm-sim.ts), and go
//   grains   2.5 to 4 m/s: they stream off downwind and fade as they land
//   dust     a few tenths of a metre a second: it hangs, drifts with the wind and goes
// Besides the pour: the plume off the breach (big soft billows the record's wind carries off); the billow where the
// head goes into the sand at B, a crown of thrown sand and a cloud rolling out low; dust along the arch as it settles
// under; the wormsign's crest, thrown up as the mound passes; and dust lifting wherever the simulated sand is
// flowing (the funnel's rim as it lets go, the mound's flanks), read from the simulation itself.
// As in the crests' veil (dust.ts), no sprite is drawn smaller than about a dozen pixels: from far a small one is
// made that large and that much fainter, so dust is a haze from the orbit and never dots or hairs. Every colour is the
// island's sand (sand.ts), lit forward towards the low sun.
import * as THREE from 'three/webgpu';
import {
  cameraPosition, dot, exp, float, instancedBufferAttribute, int, ivec2, max, mix, normalize, pow, saturate, select, smoothstep,
  step, uniform, uv, varying, vec2, vec3,
} from 'three/tsl';
import { SAND } from './sand';
import { EDGES } from './worm-body';
import { HEAD_AT, RAIL_B, SEQ, SIGN_RUN, type Spine, type WormPlace, archAt, headAt, spineAt, spinePoint } from './worm-path';
import { WORM, coreR } from './worm-shape';
import type { SandSim } from './worm-sim';

const G = 9.81;
/** Kinds of sprite. */
const SHEET = 0, GRAIN = 1, DUST = 2, RIM = 3;
const COUNTS = { pour: 7600, plume: 1100, crown: 1400, cloud: 1300, settle: 700, sign: 900, rim: 3200 };
const TOTAL = Object.values(COUNTS).reduce((a, b) => a + b, 0);
/** Everything in the air is down before the heal ends (so the healed sand is seen clear). */
const LAST = SEQ.heal - 0.25;

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DustOptions {
  sunDir: [number, number, number];
  windTo: [number, number];
  windMs: number;
  sim: SandSim;
  /** the simulation's rectangle (patchUniforms origin and size) */
  origin: any;
  size: any;
}

export interface DustPlan {
  place: WormPlace;
  /** the untouched ground at (x, z), world y */
  ground: (x: number, z: number) => number;
  /** the wormsign's road: from where it sets out to A, and the way it travels */
  road: { from: [number, number]; length: number; height: number; dir: [number, number] };
  /** the simulation's rectangle */
  x0: number; z0: number; cell: number; nx: number; nz: number;
}

export function createWormDust(o: DustOptions) {
  const tau = uniform(0);
  const A0 = new Float32Array(TOTAL * 4), A1 = new Float32Array(TOTAL * 4), A2 = new Float32Array(TOTAL * 4), A3 = new Float32Array(TOTAL * 4);
  const at = [A0, A1, A2, A3].map((a) => new THREE.InstancedBufferAttribute(a, 4));
  const [p0, v0, life, look] = at.map((a) => instancedBufferAttribute(a, 'vec4') as any);
  // p0: where it set out, and when; v0: its speed then, and its terminal speed; life: when it is gone, its size at
  // birth and at the end, its kind; look: how dense it is, how far it rises by itself (m/s), a seed, its stretch
  const wind = vec3(o.windTo[0] * o.windMs * 0.75, 0, o.windTo[1] * o.windMs * 0.75);
  const t = max(tau.sub(p0.w), 0);
  const span = max(life.x.sub(p0.w), 1e-3);
  const age = saturate(t.div(span));
  const alive = step(p0.w, tau).mul(step(tau, life.x));
  const vt = max(v0.w, 0.02);
  const td = vt.div(G);
  const e = float(1).sub(exp(t.div(td).negate()));
  const drift = wind.mul(t).add(v0.xyz.sub(wind).mul(td).mul(e)).sub(vec3(0, 1, 0).mul(vt.mul(t.sub(td.mul(e)))));
  const kind = life.w;
  const rim = step(RIM - 0.5, kind);
  // the rim's dust: from its place, up and off downwind over its short life, as dense as the sand under it is flowing
  const ni = p0.x.sub(o.origin.x).div(o.origin.z), nj = p0.z.sub(o.origin.y).div(o.origin.z);
  const flowing = o.sim.state.load(ivec2(int(max(ni.add(0.5), 0)), int(max(nj.add(0.5), 0)))).y;
  const cyc = t.div(max(life.x.sub(p0.w), 0.1)); // (rim sprites live the whole sequence; their own cycle below)
  const ph = cyc.mul(12).add(look.z.mul(7)).fract();
  const rimPos = p0.xyz.add(wind.mul(ph.mul(1.7))).add(vec3(0, 1, 0).mul(ph.mul(look.y)));
  const pos = mix(p0.xyz.add(drift).add(vec3(0, 1, 0).mul(look.y.mul(t))), rimPos, rim);
  const sizeNear = mix(life.y, life.z, pow(mix(age, ph, rim), 0.6));
  // never smaller than about a dozen pixels of the window: from far a small one is drawn that large and fainter
  const dist = cameraPosition.sub(pos).length();
  const size = max(sizeNear, dist.mul(0.0052).mul(age.mul(0.9).add(0.55)));
  const fade = select(rim.greaterThan(0.5), smoothstep(0, 0.15, ph).mul(pow(float(1).sub(ph), 1.4)).mul(saturate(flowing.mul(1.6))),
    smoothstep(0, 0.07, age).mul(pow(float(1).sub(age), 1.25)));
  const thin = sizeNear.div(size).pow(1.5);
  // lit forward: brightest with the sun behind the sand; the sand's own colour, greyed a little by the air in it
  const sun = vec3(...o.sunDir);
  const c = dot(normalize(cameraPosition.sub(pos)), sun.negate());
  const gph = 0.5;
  const hg = float(1 - gph * gph).div(pow(float(1 + gph * gph).sub(c.mul(2 * gph)), 1.5));
  const sandA = SAND.albedo;
  const lum = 0.2126 * sandA[0] + 0.7152 * sandA[1] + 0.0722 * sandA[2];
  const base = vec3(...sandA.map((v) => (v + (lum - v) * 0.35) * 0.75) as [number, number, number]);
  const glow = vec3(...sandA.map((v) => (v + (lum - v) * 0.2) * 0.12) as [number, number, number]);
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  m.positionNode = pos;
  // a falling sheet is taller than it is wide
  m.scaleNode = (vec2 as any)(size.mul(look.w), size).mul(alive);
  const disc = pow(smoothstep(1.0, 0.0, uv().sub(0.5).length().mul(2)), 1.4);
  m.opacityNode = disc.mul(varying(fade.mul(thin).mul(look.x).mul(alive)));
  m.colorNode = varying(base.add(glow.mul(hg)));
  m.fog = false;
  const sprite = new THREE.Sprite(m);
  sprite.count = TOTAL;
  sprite.frustumCulled = false;
  sprite.name = 'worm: sand in the air';

  /** Lay out every flight for a sequence at this place. Returns the pour's deposit (metres per node, the seconds it
   *  lands between), for the simulation. */
  const plan = (pl: DustPlan): Float32Array => {
    const rnd = mulberry(20251008);
    const R = (a: number, b: number) => a + (b - a) * rnd();
    const wx = o.windTo[0], wz = o.windTo[1];
    let n = 0;
    const put = (p: number[], tLeave: number, v: number[], vtm: number, tEnd: number, s0: number, s1: number, kd: number, dense: number, rise: number, stretch: number) => {
      const end = Math.min(tEnd, LAST);
      A0.set([p[0], p[1], p[2], end > tLeave ? tLeave : 1e4], n * 4);
      A1.set([v[0], v[1], v[2], vtm], n * 4);
      A2.set([end, s0, s1, kd], n * 4);
      A3.set([dense, rise, rnd(), stretch], n * 4);
      n++;
    };
    // where a flight comes down on the untouched ground (a hole round A is allowed for), and when
    const ax = pl.place.ax, az = pl.place.az;
    const funnel = (x: number, z: number) => Math.max(0, Math.min(8.5, (33 - Math.hypot(x - ax, z - az)) * 0.65));
    const flight = (p: number[], v: number[], vt: number, k: number, out: number[]) => {
      const td = vt / G, e = 1 - Math.exp(-k / td);
      const W = [wx * o.windMs * 0.75, 0, wz * o.windMs * 0.75];
      for (let c = 0; c < 3; c++) out[c] = p[c] + W[c] * k + (v[c] - W[c]) * td * e - (c === 1 ? vt * (k - td * e) : 0);
      return out;
    };
    const land = (p: number[], v: number[], vt: number, maxT: number) => {
      const q = [0, 0, 0];
      for (let k = 0.05; k < maxT; k += 0.05) {
        flight(p, v, vt, k, q);
        if (q[1] <= pl.ground(q[0], q[2]) - funnel(q[0], q[2])) return { k, x: q[0], z: q[2] };
      }
      return null;
    };
    // ---- the deposit
    const dep = new Float32Array(pl.nx * pl.nz * 4);
    for (let k = 0; k < pl.nx * pl.nz; k++) { dep[k * 4 + 1] = 1e4; dep[k * 4 + 2] = -1e4; }
    const lay = (x: number, z: number, vol: number, when: number, sigma: number) => {
      const ci = (x - pl.x0) / pl.cell, cj = (z - pl.z0) / pl.cell;
      const rr = Math.ceil((2.5 * sigma) / pl.cell);
      const norm = vol / (2 * Math.PI * sigma * sigma);
      for (let j = Math.max(2, Math.floor(cj) - rr); j <= Math.min(pl.nz - 3, Math.ceil(cj) + rr); j++) {
        for (let i = Math.max(2, Math.floor(ci) - rr); i <= Math.min(pl.nx - 3, Math.ceil(ci) + rr); i++) {
          const dx = (i - ci) * pl.cell, dz = (j - cj) * pl.cell;
          const w = norm * Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
          if (w < 1e-5) continue;
          const kk = (j * pl.nx + i) * 4;
          dep[kk] += w;
          dep[kk + 1] = Math.min(dep[kk + 1], when);
          dep[kk + 2] = Math.max(dep[kk + 2], when + 0.25);
        }
      }
    };
    // ---- spines through the climb, a thirtieth of a second apart
    const spines = new Map<number, Spine>();
    const spineNear = (tq: number) => {
      const key = Math.round(tq * 30);
      let sp = spines.get(key);
      if (!sp) { sp = spineAt(pl.place, key / 30); spines.set(key, sp); }
      return sp;
    };
    const surf = (tq: number, s: number, phi: number, lift: number, out: number[]) => {
      const sp = spineNear(tq);
      const f = (s - (-6)) / 2.25;
      const i = Math.max(0, Math.min(158, Math.floor(f)));
      const c = [0, 0, 0, 0];
      spinePoint(sp, s, c);
      const r = (coreR(s) + lift) * c[3];
      const cs = Math.cos(phi), sn = Math.sin(phi);
      for (let q = 0; q < 3; q++) out[q] = c[q] + (sp.nrm[i * 4 + q] * cs + sp.bin[i * 4 + q] * sn) * r;
      return out;
    };
    // ---- the pour: off the lip and the rings' edges as the body comes up out of the sand
    const pourVol = 4200, sheets: number[][] = [];
    for (let k = 0; k < COUNTS.pour; k++) {
      const tl = SEQ.sink + 0.12 + (SEQ.breach + 0.7 - SEQ.sink) * Math.pow(rnd(), 1.5);
      const s = rnd() < 0.35 ? R(-0.4, 2.8) : EDGES[Math.floor(Math.pow(rnd(), 1.6) * EDGES.length)] + R(-0.3, 0.6);
      const phi = R(0, Math.PI * 2);
      const p = surf(tl, s, phi, 0.8, [0, 0, 0]);
      // only what has come up out of the sand pours
      if (p[1] - pl.ground(p[0], p[2]) < 4) { put([0, 0, 0], 1e4, [0, 0, 0], 1, 0, 1, 1, SHEET, 0, 0, 1); continue; }
      const q = surf(tl + 1 / 30, s, phi, 0.8, [0, 0, 0]);
      const vb = [(q[0] - p[0]) * 30, (q[1] - p[1]) * 30, (q[2] - p[2]) * 30];
      const c = spinePoint(spineNear(tl), s, [0, 0, 0, 0]);
      const out = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
      const ol = Math.hypot(...out) || 1;
      const kindR = rnd();
      const kd = kindR < 0.46 ? SHEET : kindR < 0.82 ? GRAIN : DUST;
      const lag = kd === SHEET ? 0.22 : 0.15;
      const spd = R(1.5, 4.5);
      const v = [vb[0] * lag + (out[0] / ol) * spd, Math.min(vb[1] * lag, 12) - R(0, 2), vb[2] * lag + (out[2] / ol) * spd];
      const vt = kd === SHEET ? R(20, 28) : kd === GRAIN ? R(2.5, 4) : R(0.2, 0.5);
      if (kd === DUST) { put(p, tl, v, vt, tl + R(3, 5.5), R(5, 8), R(14, 24), DUST, 0.1, R(0.3, 1.2), 1); continue; }
      const hit = land(p, v, vt, 14);
      const tEnd = hit ? tl + hit.k : tl + 8;
      if (kd === SHEET) {
        put(p, tl, v, vt, tEnd, R(3, 4.5), R(6, 10), SHEET, 0.34, 0, R(0.22, 0.38));
        if (hit) sheets.push([hit.x, hit.z, tl + hit.k]);
      } else put(p, tl, v, vt, tEnd, R(4, 6), R(9, 15), GRAIN, 0.18, 0, R(0.6, 0.9));
    }
    for (const [x, z, when] of sheets) lay(x, z, pourVol / Math.max(1, sheets.length), when, 2.6);
    // ---- the plume: billows off the breach and the body's lower length, carried off down the wind
    for (let k = 0; k < COUNTS.plume; k++) {
      const tl = R(SEQ.sink + 0.3, SEQ.dive - 1.2);
      const fromBody = rnd() < 0.55 && tl > SEQ.sink + 0.8;
      let p: number[];
      if (fromBody) p = surf(tl, R(20, 70), R(0, Math.PI * 2), 3, [0, 0, 0]);
      else { const a = R(0, Math.PI * 2), r = R(16, 36); p = [ax + Math.cos(a) * r, 0, az + Math.sin(a) * r]; p[1] = pl.ground(p[0], p[2]) - funnel(p[0], p[2]) + R(1, 5); }
      if (fromBody && p[1] < pl.ground(p[0], p[2]) + 1) p[1] = pl.ground(p[0], p[2]) + R(2, 6);
      const v = [wx * R(3, 7) + R(-2, 2), R(1.5, 5), wz * R(3, 7) + R(-2, 2)];
      put(p, tl, v, 0.3, tl + R(4, 6.5), R(10, 16), R(40, 70), DUST, R(0.06, 0.11), R(0.8, 2.2), 1);
    }
    // ---- the head into the sand at B: a crown thrown up and out, and a cloud rolling out low
    let tHit = SEQ.hold;
    while (tHit < SEQ.dive && headAt(tHit) < RAIL_B.u) tHit += 0.02;
    const bx = ax + pl.place.hx * RAIL_B.h, bz = az + pl.place.hz * RAIL_B.h;
    for (let k = 0; k < COUNTS.crown; k++) {
      const tl = tHit + Math.pow(rnd(), 1.8) * 1.4;
      const a = R(0, Math.PI * 2), r = WORM.lipR + R(0, 7);
      const p = [bx + Math.cos(a) * r, 0, bz + Math.sin(a) * r];
      p[1] = pl.ground(p[0], p[2]) + R(0, 2);
      const up = R(8, 24), outS = R(4, 14);
      const v = [Math.cos(a) * outS, up, Math.sin(a) * outS];
      const heavy = rnd() < 0.55;
      const vt = heavy ? R(14, 22) : R(1.5, 3);
      const hit = land(p, v, vt, 10);
      put(p, tl, v, vt, hit ? tl + hit.k : tl + 4, heavy ? R(1.8, 3) : R(3, 5), heavy ? R(3, 5) : R(8, 14), heavy ? SHEET : GRAIN, heavy ? 0.42 : 0.24, 0, heavy ? R(0.4, 0.6) : 0.8);
    }
    for (let k = 0; k < COUNTS.cloud; k++) {
      const tl = tHit + R(-0.1, 1.6);
      const a = R(0, Math.PI * 2), r = WORM.lipR * R(0.6, 1.3);
      const p = [bx + Math.cos(a) * r, 0, bz + Math.sin(a) * r];
      p[1] = pl.ground(p[0], p[2]) + R(0.5, 3);
      const sp = R(6, 16);
      const v = [Math.cos(a) * sp, R(0.5, 3), Math.sin(a) * sp];
      put(p, tl, v, 0.35, tl + R(2.6, 4.2), R(8, 13), R(26, 42), DUST, R(0.1, 0.18), R(0.6, 1.6), 1);
    }
    // ---- the arch settling under the sand: dust along the line from A to B as it goes
    let tSettle = SEQ.hold;
    while (tSettle < SEQ.dive && archAt(tSettle) > 0.12) tSettle += 0.02;
    for (let k = 0; k < COUNTS.settle; k++) {
      const tl = tSettle + R(-0.5, 0.9);
      const f = rnd(), a = R(-1, 1) * 24;
      const p = [ax + pl.place.hx * RAIL_B.h * f - pl.place.hz * a, 0, az + pl.place.hz * RAIL_B.h * f + pl.place.hx * a];
      p[1] = pl.ground(p[0], p[2]) + R(0, 3);
      const v = [wx * R(1, 4) + R(-3, 3), R(2, 7), wz * R(1, 4) + R(-3, 3)];
      put(p, tl, v, 0.4, tl + R(2.2, 3.6), R(6, 10), R(20, 34), DUST, R(0.08, 0.15), R(0.4, 1.2), 1);
    }
    // ---- the wormsign's crest: thrown up as the mound passes under, hanging behind it as its wake
    const rd = pl.road, [rx, rz] = rd.dir;
    for (let k = 0; k < COUNTS.sign; k++) {
      const f = rnd(); // the share of the road from A
      const tl = SIGN_RUN.to - f * (SIGN_RUN.to - SIGN_RUN.from) + R(-0.05, 0.05);
      const across = (rnd() + rnd() + rnd() - 1.5) * 9;
      const along = rd.length * (1 - f);
      const p = [rd.from[0] + rx * along - rz * across, 0, rd.from[1] + rz * along + rx * across];
      p[1] = pl.ground(p[0], p[2]) + rd.height * Math.exp(-((across / 8) ** 4)) * R(0.6, 1);
      const v = [wx * R(4, 10) + R(-1.5, 1.5), R(1.5, 5), wz * R(4, 10) + R(-1.5, 1.5)];
      const grow = Math.min(1, (tl - SIGN_RUN.from) / 0.7);
      put(p, tl, v, R(0.4, 1.5), tl + R(1.3, 2.4), R(3, 5), R(9, 15), DUST, 0.22 * (0.3 + 0.7 * grow), 0, 1);
    }
    // ---- dust off flowing sand, read from the simulation: round A and B, and along the road
    for (let k = 0; k < COUNTS.rim; k++) {
      let x: number, z: number;
      const w = rnd();
      if (w < 0.55) { const a = R(0, Math.PI * 2), r = Math.sqrt(rnd()) * 44; x = ax + Math.cos(a) * r; z = az + Math.sin(a) * r; }
      else if (w < 0.8) { const a = R(0, Math.PI * 2), r = Math.sqrt(rnd()) * 36; x = bx + Math.cos(a) * r; z = bz + Math.sin(a) * r; }
      else { const along = R(0, rd.length), across = R(-16, 16); x = rd.from[0] + rx * along - rz * across; z = rd.from[1] + rz * along + rx * across; }
      put([x, pl.ground(x, z) - funnel(x, z) * 0.5, z], 0, [0, 0, 0], 1, LAST, R(2.5, 4), R(7, 12), RIM, R(0.12, 0.2), R(2, 5), 1);
    }
    for (const a of at) a.needsUpdate = true;
    return dep;
  };
  return { sprite, tau, plan };
}
export { HEAD_AT };
