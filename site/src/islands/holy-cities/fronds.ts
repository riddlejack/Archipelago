// The Holy Cities island's one living thing: date-palm fronds stood in sheaves at the foot of the colonnade's steps,
// moving in the wind the record has over the square on Palm Sunday, 13 April 2025, and a gust where a visitor clicks.
//
// WHAT IS DRAWN FROM WHAT
//   A frond     a plain date-palm frond as carried that morning (Jack's frames rome-first-20250413-002, "Folding a
//               palm", and -006, "The crowd with palms", as the room's _palms-fronds.ts puts them into words): a curved
//               rachis, long folded leaflets leaving it at a steep angle, longest below the middle, shortening to the
//               tip; grey-green and matt, a paler streak along one side of the fold, the fold a fine pale line, a thin
//               yellow margin, the end yellowed to straw. Built: the rachis a tapered five-sided tube, each leaflet a
//               blade folded along its length (two halves either side of the crease, three lengths and a point), drawn
//               on both faces. Four variants, each one instanced mesh. No pixel of a photograph is in it.
//   Where       a sheaf of three before every second column of the first row of both hemicycles (colonnade-plan.ts's
//               supports), on the paving (levels.ts groundY) just clear of the lowest step. The plinth's front is the
//               top step's edge, so there is no ground at the shaft itself: the sheaf stands about 1.2 m from it.
//   The wind    the room's record (_palms-wind.ts windAt, ERA5 through Open-Meteo: modelled, never measured) at the
//               island's hour: mean speed, the hour's strongest gust, the bearing it comes from. The noon hour (14
//               April) is past the record's end; windAt gives its last hour (13 April, 23:00 UTC).
//   The motion  in the vertex stage. Each frond turns about its foot, downwind, by an angle that grows with the height
//               up it (a cantilever: the tip's travel goes with the square of the height). The angle goes with the
//               square of the local wind speed while the wind is light and levels off as the frond lies down into
//               it (LEAN); the local speed lies between the record's mean and its gust by a field of noise carried
//               across the square at the gust's speed; each frond also swings at its own pitch and phase, and its
//               leaflets shiver. A click starts a front at that point that spreads at FRONT.speed and fades with
//               FRONT.life; as it passes a frond bends away from the point, hard, and springs back through its rest.
//               A frond pushed at its column is turned round the shaft, not through it.
//
// SOURCES
//   The wind: site/src/pages/photography/holy-cities/_palms-wind.json (its request URL and retrieval date are in it;
//   https://open-meteo.com/en/docs/historical-weather-api). The fronds: Jack's two frames above, in _palms-fronds.ts's
//   words. No web source was consulted for this file.
//
// ESTIMATED (none of it from a source)
//   A frond's length (3.0 to 4.2 m: the director's brief), its curve, 84 leaflets (a real frond has more and finer),
//   their lengths (to about 0.5 m), breadth (4 cm), angles and fold; every colour (drawn after the words above, not
//   sampled); how far a frond bends for a wind speed (LEAN: the turn at the tip is 0.5 rad x (1 - exp(-(v / 6 m/s)^2)),
//   so 2.3 m/s is a lean of 4 degrees, 4.6 m/s one of 13 and 7.3 m/s one of 22); the gusts' spacing (GUSTS); the click's front (FRONT; the brief's 12 m/s and six
//   seconds, the six seconds taken as the time its strength falls to 1/e, since the fronds stand 80 to 97 m from the
//   obelisk, 7 to 8 s away); a step's going (0.40 m: colonnade.ts's EST.going, which is not exported). The evening's warm light is a
//   copy of materials.ts's aisle ring (AISLE), with a leaf lit from either face; it should come from there.
//
// SWITCH: the address's ?fronds=0 leaves them out (def.ts).
import { AISLE } from './materials';
import { FRONT, windClicks, windTime } from './wind';
import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  type Material,
  type Node,
} from 'three/webgpu';
import {
  abs,
  attribute,
  clamp,
  color,
  cos,
  cross,
  dot,
  exp,
  float,
  length,
  max,
  min,
  mix,
  mx_noise_float,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  vec2,
  vec3,
} from 'three/tsl';
import { windAt, type WindNow } from '../../pages/photography/holy-cities/_palms-wind';
import { ORDER } from '../../pages/photography/holy-cities/_rome-data';
import { bearingToWorld } from '../sun';
import type { IslandContext } from '../types';
import { LEVELS, PLINTH_HALF, R_LOW, pt, supports } from './colonnade-plan';
import { AXIS_BEARING, SLAB } from './frame';
import { groundY } from './levels';
import { OVAL } from './published';

/** The turn at a frond's tip for a wind speed v: max x (1 - exp(-(v / v0)^2)), radians and m/s; and the swing every
 *  frond keeps at its own pitch whatever the wind, radians. */
const LEAN = { max: 0.5, v0: 6, tremble: 0.012 } as const;
/** The travelling gusts: the noise's cell along the wind and across it, metres (crests come about two cells apart). */
const GUSTS = { along: 9, across: 30 } as const;
/** A step's going (colonnade.ts EST.going) and how far beyond the lowest riser a sheaf's foot stands, metres. */
const STEP_GOING = 0.4;
const FOOT_CLEAR = 0.16;

const WORLD_Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const WORLD_X0 = (SLAB.s0 + SLAB.s1) / 2;
/** The compass bearing the slab's far edge faces (def.ts UP_BEARING). */
const UP_BEARING = (AXIS_BEARING + 180) % 360;

type V = [number, number, number];
const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dt = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cr = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nm = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One variant of the frond, and where it is set down: plain buffers, as types.ts's Part with what the wind needs. */
export interface FrondPart {
  name: string;
  positions: Float32Array;
  normals: Float32Array;
  /** metres: across a blade from its crease (or round the rachis), and along it */
  uvs: Float32Array;
  /** per vertex: how far along its leaflet (0 at the rachis, 1 at the end), the leaflet's own phase (0 to 1), and
   *  where across the blade (0 on the crease, -1 and 1 at the margins; 2 on the rachis) */
  leaf: Float32Array;
  indices: Uint32Array;
  /** 4x4 matrices, column-major, into the engine's world */
  instances: Float32Array;
  /** per instance: the foot in the world and the frond's length */
  foot: Float32Array;
  /** per instance: phase (0 to 1), stiffness (about 1), and the axis of the column behind it (world x, z) */
  kin: Float32Array;
  castShadow: false;
  /** metres from foot to tip along the rachis, before the instance's scale */
  length: number;
}

class Buf {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  leaf: number[] = [];
  idx: number[] = [];
  vert(p: V, n: V, u: number, v: number, q: number, phase: number, c: number): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.leaf.push(q, phase, c);
    return this.pos.length / 3 - 1;
  }
  at(i: number, from: number[]): V {
    return [from[i * 3], from[i * 3 + 1], from[i * 3 + 2]];
  }
  /** A triangle wound so that its face looks the way its vertices' normals do (materials are front-side only). */
  tri(a: number, b: number, c: number): void {
    const pa = this.at(a, this.pos);
    const g = cr(add(this.at(b, this.pos), pa, -1), add(this.at(c, this.pos), pa, -1));
    const n = add(add(this.at(a, this.nor), this.at(b, this.nor)), this.at(c, this.nor));
    if (dt(g, n) >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }
}

interface Shape {
  seed: number;
  /** metres */
  length: number;
  /** the rachis's lean from upright at the foot (toward the column) and at the tip (back over the square), radians */
  lean: [number, number];
  /** its curve to one side, radians at the tip */
  side: number;
}
const SHAPES: Shape[] = [
  { seed: 11, length: 3.15, lean: [0.2, -0.3], side: 0.14 },
  { seed: 23, length: 3.55, lean: [0.26, -0.48], side: -0.1 },
  { seed: 37, length: 3.85, lean: [0.17, -0.22], side: -0.17 },
  { seed: 51, length: 4.1, lean: [0.23, -0.55], side: 0.08 },
];
const LEAFLETS_A_SIDE = 42;

/** One frond in its own frame: the foot at the origin, +y up, +z the way it leans at the foot, the leaflets to +-x. */
function frond(shape: Shape): Buf {
  const rand = rng(shape.seed);
  const L = shape.length;
  const M = 64;
  const P: V[] = [[0, -0.006, 0]];
  const T: V[] = [];
  for (let i = 0; i <= M; i++) {
    const u = i / M;
    const tl = shape.lean[0] + (shape.lean[1] - shape.lean[0]) * Math.pow(u, 1.7);
    const sd = shape.side * u * u;
    const t = nm([Math.sin(sd), Math.cos(tl) * Math.cos(sd), Math.sin(tl) * Math.cos(sd)]);
    T.push(t);
    if (i < M) P.push(add(P[i], t, L / M));
  }
  /** The rachis at u (0 foot, 1 tip): its point, its tangent, the side the leaflets leave to, and its upper face. */
  const frame = (u: number) => {
    const f = Math.min(M, Math.max(0, u * M));
    const i = Math.min(M - 1, Math.floor(f));
    const p = lerp(P[i], P[i + 1], f - i);
    const t = nm(lerp(T[i], T[i + 1], f - i));
    const x = nm(add([1, 0, 0], t, -t[0]));
    return { p, t, x, n: cr(t, x) };
  };
  const radius = (u: number) => 0.017 * Math.pow(1 - u, 0.8) + 0.003;
  const b = new Buf();

  // the rachis: twelve lengths of a five-sided tube, closed at the foot and drawn to a point at the tip
  const RINGS = 12;
  const SIDES = 5;
  const girth = 2 * Math.PI * radius(0);
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS;
    const { p, x, n } = frame(u);
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * 2 * Math.PI;
      const dir = add(mul(x, Math.cos(a)), n, Math.sin(a));
      b.vert(add(p, dir, radius(u)), dir, (k / SIDES) * girth, u * L, 0, 0, 2);
    }
  }
  for (let i = 0; i < RINGS; i++)
    for (let k = 0; k < SIDES; k++) {
      const a = i * SIDES + k;
      const c = i * SIDES + ((k + 1) % SIDES);
      b.tri(a, c, c + SIDES);
      b.tri(a, c + SIDES, a + SIDES);
    }
  {
    const tip = frame(1);
    const top = b.vert(add(tip.p, tip.t, 0.02), tip.t, 0, L, 0, 0, 2);
    for (let k = 0; k < SIDES; k++) b.tri(RINGS * SIDES + k, RINGS * SIDES + ((k + 1) % SIDES), top);
    const foot = frame(0);
    const down = mul(foot.t, -1);
    const ring: number[] = [];
    for (let k = 0; k < SIDES; k++) ring.push(b.vert(b.at(k, b.pos), down, 0, 0, 0, 0, 2));
    const mid = b.vert(foot.p, down, 0, 0, 0, 0, 2);
    for (let k = 0; k < SIDES; k++) b.tri(ring[k], ring[(k + 1) % SIDES], mid);
  }

  // the leaflets: from a sixth of the way up to the tip, longest below the middle, steep to the rachis and steeper
  // toward the tip, lifted toward the frond's upper face in two ranks (so the frond is a trough, never a flat card)
  const FOLD = 0.6; // each half's lift from the open blade, radians
  const HALF = 0.021; // half the open blade's breadth, metres
  const U0 = 0.16;
  for (const side of [1, -1])
    for (let j = 0; j < LEAFLETS_A_SIDE; j++) {
      const w = (j + 0.3 + rand() * 0.4) / LEAFLETS_A_SIDE;
      const u = U0 + (0.985 - U0) * w;
      const { p, t, x, n } = frame(u);
      const len = 0.52 * (L / 3.6) * (0.42 + 0.58 * sstep(0, 0.3, w)) * (1 - 0.66 * Math.pow(sstep(0.28, 1, w), 1.15)) * (0.86 + 0.28 * rand());
      const alpha = 0.87 - 0.5 * Math.pow(w, 1.3) + (rand() - 0.5) * 0.18;
      const beta = (j % 2 ? 0.62 : 0.16) + (rand() - 0.5) * 0.3;
      const out = add(mul(x, side * Math.cos(beta)), n, Math.sin(beta));
      const d0 = nm(add(mul(t, Math.cos(alpha)), out, Math.sin(alpha)));
      const twist = (rand() - 0.5) * 1.1;
      const droop = 0.2 + 0.5 * rand();
      const phase = rand();
      // four stations along the leaflet: the crease's point, the way it runs there, the blade's upper normal
      const sta: { c: V; d: V; m: V; wv: V }[] = [];
      let at = add(p, out, radius(u) * 0.8);
      for (let k = 0; k <= 3; k++) {
        const q = k / 3;
        const d = nm(add(d0, [0, -1, 0], droop * Math.pow(q, 1.3)));
        if (k > 0) at = add(at, nm(add(d, sta[k - 1].d)), len / 3);
        const m0 = nm(add(n, d, -dt(n, d)));
        const m = nm(add(mul(m0, Math.cos(twist)), cr(d, m0), Math.sin(twist)));
        sta.push({ c: at, d, m, wv: cr(d, m) });
      }
      const breadth = [0.5, 1, 0.74];
      for (const face of [1, -1])
        for (const half of [1, -1]) {
          const crease: number[] = [];
          const edge: number[] = [];
          for (let k = 0; k < 3; k++) {
            const s = sta[k];
            const h = HALF * breadth[k];
            const e = add(mul(s.wv, half * Math.cos(FOLD)), s.m, Math.sin(FOLD));
            const nrm = mul(add(mul(s.m, Math.cos(FOLD)), s.wv, -half * Math.sin(FOLD)), face);
            crease.push(b.vert(s.c, nrm, 0, (k / 3) * len, k / 3, phase, 0));
            edge.push(b.vert(add(s.c, e, h), nrm, half * h, (k / 3) * len, k / 3, phase, half));
          }
          const s3 = sta[3];
          const tip = b.vert(s3.c, mul(add(mul(s3.m, Math.cos(FOLD)), s3.wv, -half * Math.sin(FOLD)), face), 0, len, 1, phase, 0);
          for (let k = 0; k < 2; k++) {
            b.tri(crease[k], edge[k], edge[k + 1]);
            b.tri(crease[k], edge[k + 1], crease[k + 1]);
          }
          b.tri(crease[2], edge[2], tip);
        }
    }
  return b;
}

/** Site coordinates (metres along the axis, metres south of it) in the engine's world (def.ts siteToWorld). */
const toWorld = (along: number, south: number): [number, number] => [WORLD_X0 - south, along + WORLD_Z0];

/** The fronds as plain buffers: four variants, each set down wherever a sheaf has one of it. */
export function buildFronds(): FrondPart[] {
  const rand = rng(1304);
  const columns = supports()
    .filter((s) => s.kind === 'column' && s.row === 0)
    .sort((a, b) => a.u - b.u);
  // the sheaf's foot is on the paving, clear of the lowest of the stylobate's steps
  const steps = Math.max(1, Math.round(LEVELS.stylobate / ORDER.stepRise));
  const clear = PLINTH_HALF + (steps - 1) * STEP_GOING + FOOT_CLEAR;
  const set: { m: number[]; foot: number[]; kin: number[] }[] = SHAPES.map(() => ({ m: [], foot: [], kin: [] }));
  let sheaf = 0;
  for (const arm of [1, -1])
    columns.forEach((s, i) => {
      if (i % 2) return;
      const [fa, fs] = pt(s.r - clear, s.u);
      const [ca, cs] = pt(s.r, s.u);
      const y = groundY(fa, fs * arm);
      const [fx, fz] = toWorld(fa, fs * arm);
      const [cx, cz] = toWorld(ca, cs * arm);
      const toward = Math.atan2(cx - fx, cz - fz);
      for (let k = 0; k < 3; k++) {
        const yaw = toward + [-0.8, 0.05, 0.85][k] + (rand() - 0.5) * 0.3;
        const v = (sheaf + k + (rand() < 0.3 ? 1 : 0)) % SHAPES.length;
        const sc = 0.97 + 0.06 * rand();
        const x = fx + Math.sin(yaw) * 0.07;
        const z = fz + Math.cos(yaw) * 0.07;
        const c = Math.cos(yaw) * sc;
        const sn = Math.sin(yaw) * sc;
        set[v].m.push(c, 0, -sn, 0, 0, sc, 0, 0, sn, 0, c, 0, x, y, z, 1);
        set[v].foot.push(x, y, z, SHAPES[v].length * sc);
        set[v].kin.push(rand(), 0.8 + 0.45 * rand(), cx, cz);
      }
      sheaf++;
    });
  return SHAPES.map((shape, v) => {
    const b = frond(shape);
    return {
      name: `fronds.palm.${v + 1}`,
      positions: new Float32Array(b.pos),
      normals: new Float32Array(b.nor),
      uvs: new Float32Array(b.uv),
      leaf: new Float32Array(b.leaf),
      indices: new Uint32Array(b.idx),
      instances: new Float32Array(set[v].m),
      foot: new Float32Array(set[v].foot),
      kin: new Float32Array(set[v].kin),
      castShadow: false,
      length: shape.length,
    };
  });
}

type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
type F = Node<'float'>;

/** The evening's light from the two hemicycles' aisles on a leaf (materials.ts floods(), its aisle term; a leaf is
 *  thin, so it takes the light on either face). */
function aisleLight(): V3 {
  const p = positionWorld;
  const n = normalize(normalWorld);
  const r = OVAL.radius + AISLE.behind;
  let sum: F = float(0);
  for (const side of [-1, 1]) {
    const cx = WORLD_X0 - side * OVAL.centre;
    const d = vec2(p.x.sub(cx), p.z.sub(WORLD_Z0));
    const rho = max(length(d), 0.001);
    const out = d.div(rho);
    const toLight = vec3(out.x.mul(float(r).sub(rho)), float(AISLE.y).sub(p.y), out.y.mul(float(r).sub(rho)));
    const dist = max(length(toLight), 0.001);
    const facing = abs(dot(n, toLight.div(dist))).mul(0.6).add(0.4);
    const away = max(p.x.sub(cx).mul(-side), 0).div(rho);
    const fall = dist.div(AISLE.reach);
    sum = sum.add(facing.div(fall.mul(fall).add(1)).mul(smoothstep(0.28, 0.5, away)).mul(AISLE.gain));
  }
  return vec3(1.0, 0.78, 0.52).mul(sum);
}

export interface FrondsHandle {
  /** A gust from a world point (a Vector3, or x, y, z): the last three run together. */
  gust: (point: { x: number; z: number } | [number, number, number]) => void;
  fronds: { sheaves: number; fronds: number; triangles: number; wind: WindNow; lean: { mean: number; gust: number } };
}

/** Adds the fronds to the island's world and sets them moving. `utc` is the island's hour (def.ts HOURS). */
export function addFronds(ctx: IslandContext, hour: 'evening' | 'morning' | 'noon', utc: string): Partial<FrondsHandle> {
  // for measuring (the crowd's, b1): ?crowddebug lays the renderer and the world on globalThis.__islandDebug, and
  // ?crowdtime=<s> holds the wind's clock there, so frames from two builds can be compared pixel for pixel
  if (ctx.query.has('crowddebug')) (globalThis as unknown as { __islandDebug?: unknown }).__islandDebug = { renderer: ctx.renderer, world: ctx.world, scene: ctx.scene };
  if (ctx.query.has('crowdtime')) ctx.onFrame(() => void (windTime.value = Number(ctx.query.get('crowdtime'))));
  const only = ctx.query.get('only')?.split(',').filter(Boolean);
  if (only && !only.includes('colonnade') && !only.includes('fronds')) return {};
  const flat = ctx.query.get('look') === 'flat';
  const wind = windAt(utc);
  const [wx, , wz] = bearingToWorld(wind.from + 180, 0, UP_BEARING);

  const uTime = windTime;
  const clicks = windClicks;
  const foot: V4 = attribute('foot', 'vec4');
  const kin: V4 = attribute('kin', 'vec4');
  const leaf: V3 = attribute('leaf', 'vec3');
  const t: F = uTime;
  const stiff = kin.y;
  const here = vec2(foot.x, foot.z);
  const down: V2 = vec2(wx, wz);
  const across: V2 = vec2(-wz, wx);

  // the wind where this frond stands: between the record's mean and its gust, by a field carried downwind
  const carried = dot(here, down).sub(t.mul(wind.gust * 0.8)).div(GUSTS.along);
  const lull = mx_noise_float(vec2(carried, dot(here, across).div(GUSTS.across).add(t.mul(0.04))));
  const speed = float(wind.speed).add(smoothstep(-0.1, 0.55, lull).mul(wind.gust - wind.speed));
  const lean = float(1).sub(exp(speed.mul(speed).div(-LEAN.v0 * LEAN.v0))).mul(LEAN.max).div(stiff);
  // its own swing about that lean, at its own pitch and phase
  const pitch = stiff.mul(0.85 * 2 * Math.PI);
  const swing = sin(t.mul(pitch).add(kin.x.mul(6.283)));
  const yawing = sin(t.mul(pitch).mul(0.8).add(kin.x.mul(17)));
  let bend: V2 = down.mul(lean.mul(swing.mul(0.25).add(1)).add(swing.mul(LEAN.tremble))).add(across.mul(lean.mul(yawing).mul(0.22)));
  // the clicks' fronts
  for (const c of clicks) {
    const age = t.sub(c.z);
    const from = here.sub(vec2(c.x, c.y));
    const dist = length(from);
    const tau = age.sub(dist.div(FRONT.speed));
    const tp = max(tau, 0);
    const blow = tp.div(0.35).mul(exp(float(1).sub(tp.div(0.35))));
    const spring = sin(tp.mul(0.9 * 2 * Math.PI)).mul(exp(tp.div(-1.4))).mul(smoothstep(0.2, 0.9, tp)).mul(0.35);
    const strength = c.w.mul(exp(age.div(-FRONT.life))).mul(float(1).sub(smoothstep(FRONT.life * 2, FRONT.life * 3, age))).mul(step(0, tau));
    bend = bend.add(from.div(max(dist, 0.5)).mul(blow.sub(spring).mul(strength).mul(FRONT.push).div(stiff)));
  }
  // the turn about the foot: its angle grows with the height up the frond
  const rel = positionLocal.sub(foot.xyz);
  const size = length(bend);
  const dir = bend.div(max(size, 1e-5));
  const axis = vec3(dir.y, 0, dir.x.negate());
  const angle = min(size.mul(clamp(length(rel).div(foot.w), 0, 1.2)), 1.3);
  const turned = rel
    .mul(cos(angle))
    .add(cross(axis, rel).mul(sin(angle)))
    .add(axis.mul(dot(axis, rel)).mul(float(1).sub(cos(angle))));
  // the leaflets' shiver
  const shiver = pow(leaf.x, 1.5).mul(speed.mul(0.008).add(size.mul(0.08)));
  const beat = t.mul(leaf.y.mul(2.5).add(3.2).mul(2 * Math.PI)).add(leaf.y.add(kin.x.mul(7)).mul(6.283));
  const moved = foot.xyz.add(turned).add(axis.mul(sin(beat)).add(vec3(0, 0.6, 0).mul(sin(beat.mul(1.31)))).mul(shiver));
  // round the column's shaft, not through it
  const off = vec2(moved.x.sub(kin.z), moved.z.sub(kin.w));
  const reach = max(length(off), 0.001);
  const clear = off.mul(max(reach, R_LOW[0] + 0.03).div(reach));
  const place: V3 = vec3(clear.x.add(kin.z), moved.y, clear.y.add(kin.w));

  let material: Material;
  if (flat) {
    const m = new MeshBasicNodeMaterial({ color: 0x1c1c1c });
    m.positionNode = place;
    material = m;
  } else {
    const m = new MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0 });
    m.positionNode = place;
    // grey-green and matt; a paler streak along one side of the fold, the fold a pale line, a thin yellow margin,
    // the end yellowed to straw; the rachis a yellower green; each frond its own shade, some older and drier
    const q = leaf.x;
    const c = leaf.z;
    const rachis = step(1.5, c);
    const side = abs(c);
    const straw = color(0xcdbb7e);
    const green = mix(color(0x62755c), color(0x84937a), leaf.y);
    const streaked = mix(green, color(0x94a184), smoothstep(0.2, 0.45, c).mul(float(1).sub(smoothstep(0.55, 0.8, c))).mul(0.45));
    const creased = mix(streaked, color(0xb6b68c), float(1).sub(smoothstep(0.04, 0.16, side)).mul(0.55));
    const margined = mix(creased, color(0xa9a160), smoothstep(0.86, 0.96, side).mul(0.5));
    const blade = mix(margined, straw, smoothstep(0.52, 0.92, q).mul(0.9));
    const age = smoothstep(0.55, 1, kin.x);
    const own = mix(mix(blade, color(0x9ea06a), rachis), straw, age.mul(0.3)).mul(kin.y.mul(0.3).add(0.72));
    m.colorNode = own;
    if (hour === 'evening') m.emissiveNode = own.mul(aisleLight());
    material = m;
  }

  const parts = buildFronds();
  let count = 0;
  let triangles = 0;
  for (const p of parts) {
    const n = p.instances.length / 16;
    if (!n) continue;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p.positions, 3));
    g.setAttribute('normal', new BufferAttribute(p.normals, 3));
    g.setAttribute('uv', new BufferAttribute(p.uvs, 2));
    g.setAttribute('leaf', new BufferAttribute(p.leaf, 3));
    g.setAttribute('foot', new InstancedBufferAttribute(p.foot, 4));
    g.setAttribute('kin', new InstancedBufferAttribute(p.kin, 4));
    g.setIndex(new BufferAttribute(p.indices, 1));
    const mesh = new InstancedMesh(g, material, n);
    mesh.instanceMatrix.array.set(p.instances);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = p.name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    // the wind moves them outside the box three would fit to them at rest
    mesh.frustumCulled = false;
    mesh.renderOrder = ctx.order.ground;
    ctx.world.add(mesh);
    count += n;
    triangles += (p.indices.length / 3) * n;
  }

  let now = 0;
  let next = 0;
  ctx.onFrame((_dt, time) => {
    now = time;
    uTime.value = time;
  });
  const tip = (v: number) => LEAN.max * (1 - Math.exp(-(v * v) / (LEAN.v0 * LEAN.v0)));
  return {
    gust: (point) => {
      const [x, z] = Array.isArray(point) ? [point[0], point[2]] : [point.x, point.z];
      clicks[next % clicks.length].value.set(x, z, now, 1);
      next++;
      ctx.requestFrame();
    },
    fronds: { sheaves: count / 3, fronds: count, triangles, wind, lean: { mean: tip(wind.speed), gust: tip(wind.gust) } },
  };
}
