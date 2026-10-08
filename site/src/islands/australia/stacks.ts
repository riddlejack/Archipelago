// Australia's sea stacks as modelled rock. Each stack was surveyed at the bake (stacks.json beside heights.json:
// its centre, its top, its outline at a few heights) and its tower in the heightfield then drawn in to a slimmer,
// lower core (pipeline/island_heights.py, --stack-cores 5,3). The core stays for the water and the picks; the stack is
// a closed mesh built here on the surveyed outline, round the core.
//
// How a stack is made:
//   - The plan is a few big faces: two along the stack's long axis, one or two at each end, their corners
//     rounded. A face's distance from the centre is the surveyed outline's support on its bearing, eased up the
//     stack, less a share of the room the core leaves at that height: a face that takes all of it is battered, one
//     that takes none stands sheer, so a stack tapers, more on one side than the other (it leans), a blade keeps
//     its length and loses its breadth, and one side steps in at a line (a shoulder). Below 2 m there is no room:
//     the foot is the surveyed one.
//   - A few lines run up the stack (two to seven, following the coast's dip). Between two lines a face either
//     follows the batter, or stands upright from the lower line, or leans out; where it then steps back at the
//     upper line there is a tread, and where a sector stands out over the wall below (a proud band) a soffit.
//     Most faces pass most lines unbroken: a line is a ledge only on the faces that break at it. A plinth stands
//     out from one sector up to a shoulder, a corner is cut off above another line, and one cleft is let into the
//     corner with the most room.
//   - Between the lines the wall is one smooth sheet (a slow swell, runnels down it, a few joints); the beds are
//     the material's: tone and thin partings drawn per pixel from the height in the bed's own frame.
//   - The foot is a low bench just above the water with a shallow undercut behind it, sweeping out to a flared
//     wall; the top is broken ground that falls from its high side and rounds off to its rim, a notch across
//     it and a knob on it where the photograph has them; no higher than the surveyed top by more than 2 m.
//   - Nothing comes nearer the core than 0.5 m: every vertex is held outside the core's outline at its height.
//   - Columns stand closer round a corner than along a face, rows closer at a line than between two.
// The rock is the island's limestone set (cliff_side) read from the side by world position; the cream and gold,
// the stains under ledges and down runnels, the brown crown and the wet foot are painted per vertex, with the
// hollows' share of the sky. Normals are made here: a ledge's edge is crisp where it has depth and smooth where
// it has none. ?stacks=0 leaves the towers bare.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardNodeMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three/webgpu';
import {
  Fn,
  attribute,
  cameraViewMatrix,
  dot,
  float,
  floor,
  fract,
  fwidth,
  hash,
  max,
  mix,
  normalWorldGeometry,
  normalize,
  positionWorld,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';
import surveyLookout from './lookout/stacks.json';
import surveyNear from './near/stacks.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const TEXTURES = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_textures/cliff_side`;
/** Metres between samples along a ray, and the least distance kept between the mesh and the tower. */
const DS = 0.25;
const MARGIN = 0.5;
/** Metres between columns of vertices along a face (and the turn between two round a corner), and between rows at a line and between two lines. */
const COLUMN = 0.6;
const TURN = 0.16;
const ROW = 0.42;
const ROW_MID = 0.85;
/** What the faces stand out beyond the surveyed outline, so that a runnel or a hollow can be let into them. */
const GIRTH = 0.4;
const TAU = Math.PI * 2;

// Albedos (sRGB). The body is paler and far less orange than the mainland's wall: his stacks are cream and gold
// in sun and grey in shade.
const BODY = new Color(0xd0c6ae);
const BODY_WARM = new Color(0xd6c094);
const FOOT = new Color(0xa4abae);
const WET = new Color(0x5c5d5e);
const CROWN_STAIN = new Color(0x8e7a68);
const CROWN = [new Color(0x6a5a4c), new Color(0x6e6a50), new Color(0xa8988a)];
/** What a full stain leaves of the rock's colour. */
const STAIN = [0.72, 0.7, 0.69];

interface Surveyed { key: string; x: number; z: number; top_m: number; reach_m: number; core_from_m: number; levels_m: number[]; outline_m: number[][] }
interface Survey { bearings: number; draw_in_m: number; drop_m: number; stacks: Surveyed[] }
/**
 * What a stack makes of its room. `side` and `end`: the share its long faces and its ends take (1 is fully
 * battered). `lean`: how much more the side away from `leanDir` takes than the side toward it. `step`: a shoulder,
 * the side on bearing `dir` stepping in at `at` of the height. `fall`, `dome`: metres the top falls from its high
 * side (bearing `tilt`) and rounds off toward its rim. `knob`, `notch`: metres. Bearings are from +x toward +z.
 */
interface Character { side: number; end: number; axis?: number; lean: number; leanDir?: number; step?: { dir: number; at: number }; fall: number; tilt?: number; dome: number; knob: number; notch: number }
/** The stacks of the cover photograph, by the survey's key (the same stack in either cut). Seaward is +z. */
const CHARACTER: Record<string, Partial<Character>> = {
  // the far one: a thin blade end-on to the lookout, upright to seaward, a notch and a knob on top
  '-38.66184,143.09514': { side: 1, end: 0.15, axis: 0.25, lean: 0.8, leanDir: 1.4, step: { dir: 4.5, at: 0.36 }, fall: 1.6, tilt: 1.2, dome: 0.3, knob: 1.5, notch: 2.2 },
  // the tall one: a plinth, a shoulder to seaward at two fifths of its height, a narrow head to a peak
  '-38.66215,143.09766': { side: 0.6, end: 0.55, lean: 0.45, leanDir: 5.2, step: { dir: 1.9, at: 0.42 }, fall: 4.5, tilt: 2.2, dome: 0.8, knob: 0, notch: 0 },
  // the block: sheer to landward, stepped shoulders to seaward, a rounded top
  '-38.66104,143.09569': { side: 0.35, end: 0.45, lean: 0.45, leanDir: 4.6, step: { dir: 1.3, at: 0.55 }, fall: 3.0, tilt: 1.0, dome: 1.4, knob: 0, notch: 1.2 },
  // the low lump by the beach
  '-38.66253,143.09969': { side: 0.9, end: 0.9, lean: 0.1, fall: 0.8, dome: 2.4, knob: 0, notch: 0 },
};

const h3 = (a: number, b: number, c: number): number => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth value noise, 0..1. */
const noise2 = (x: number, y: number, s: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = h3(i, j, s) + (h3(i + 1, j, s) - h3(i, j, s)) * u;
  const b = h3(i, j + 1, s) + (h3(i + 1, j + 1, s) - h3(i, j + 1, s)) * u;
  return a + (b - a) * v;
};
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far the beds stand above their nominal height at (x, z): the mainland's dip, and a slow warp. */
const dip = (x: number, z: number): number => -0.011 * x - 0.006 * z + 0.45 * Math.sin(x / 38 + 1.3) + 0.35 * Math.sin(z / 27 + 0.4);

interface Tower { cx: number; cz: number; top: number; reach: number; id: number; s: Surveyed; survey: Survey }

interface Arrays { pos: number[]; col: number[]; ao: number[]; bed: number[]; shift: number[]; group: number[]; index: number[] }
interface Vert { r: number; y: number; ao: number; c: number[] }
interface Face { phi: number; hug: Float32Array; from: number; w: Float32Array; mode: Uint8Array; y0: Float32Array; rate: Float32Array; cos: Float32Array }
interface Slot { j: number; half: number; deep: number; y0: number; y1: number; fade: number }

function buildStack(ctx: IslandContext, t: Tower, out: Arrays): void {
  const hf = ctx.heightfield!;
  const S = t.s;
  let seed = 101;
  for (let i = 0; i < S.key.length; i++) seed = (Math.imul(seed, 31) + S.key.charCodeAt(i)) & 0xffff;
  const rnd = (a: number, b = 0): number => h3(a, b, seed);
  const steps = Math.ceil((t.reach + 14) / DS);

  /** Along one bearing: the highest ground at or beyond each distance, as far as the tower's own foot. */
  const ray = (theta: number): Float32Array => {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const env = new Float32Array(steps);
    let end = steps;
    let left = false;
    for (let k = 0; k < steps; k++) {
      env[k] = hf.heightAt(t.cx + c * k * DS, t.cz + s * k * DS);
      if (env[k] < 6) left = true;
      // the foot: the platform, or ground that rises again (the next rock, the mainland)
      if (k * DS > 2 && (env[k] < 1.0 || (left && env[k] > env[k - 1] + 0.05))) {
        end = k;
        break;
      }
    }
    for (let k = end; k < steps; k++) env[k] = -99;
    for (let k = end - 2; k >= 0; k--) if (env[k + 1] > env[k]) env[k] = env[k + 1];
    return env;
  };
  /** The tower's radius on that bearing at height y. */
  const radius = (env: Float32Array, y: number): number => {
    if (!(env[0] > y)) return 0;
    let a = 0;
    let b = steps - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (env[m] > y) a = m;
      else b = m;
    }
    return (a + 1) * DS;
  };

  // ---- the stack as surveyed: its outline at any height, its long axis, its least half-width; and the room the
  // core leaves inside it (as the bake drew the core in, less the margin)
  const NB = t.survey.bearings;
  const NLV = S.levels_m.length;
  const level = (y: number): number => {
    const L = S.levels_m;
    if (y <= L[0]) return 0;
    if (y >= L[NLV - 1]) return NLV - 1;
    let i = 0;
    while (L[i + 1] < y) i++;
    return i + (y - L[i]) / (L[i + 1] - L[i]);
  };
  const reachOf = (l: number, phi: number): number => {
    let h = 0;
    for (let u = 0; u < NB; u++) {
      const c = Math.cos((u / NB) * TAU - phi);
      if (c > 0) h = Math.max(h, S.outline_m[l][u] * c);
    }
    return h;
  };
  const support = (phi: number, y: number): number => {
    const s = level(y);
    const i = Math.floor(s);
    return s > i ? reachOf(i, phi) * (1 - (s - i)) + reachOf(i + 1, phi) * (s - i) : reachOf(i, phi);
  };
  const room = (y: number): number => {
    const y1 = S.core_from_m + 5;
    const u = Math.min(1, Math.max(0, (y - S.core_from_m) / 5));
    return Math.max(0, t.survey.draw_in_m * u * u * (3 - 2 * u) * (1 + 0.5 * Math.max(0, (y - y1) / Math.max(1, t.top - y1))) - 0.7 * u);
  };
  /** How much of its share of the room a face has taken by a height: none at the foot, all of it by the core's top. */
  const grade = (y: number): number => Math.pow(Math.min(1, Math.max(0, (y - S.core_from_m) / Math.max(1, t.top - t.survey.drop_m - S.core_from_m))), 0.8);
  const l6 = Math.max(0, S.levels_m.findIndex((v) => v >= 6));
  let sxx = 0;
  let szz = 0;
  let sxz = 0;
  let slim = Infinity;
  for (let u = 0; u < NB; u++) {
    const r = S.outline_m[l6][u];
    const x = r * Math.cos((u / NB) * TAU);
    const z = r * Math.sin((u / NB) * TAU);
    sxx += x * x;
    szz += z * z;
    sxz += x * z;
    slim = Math.min(slim, r);
  }
  const small = t.top < 15;
  const ch: Character = { side: 0.3 + 0.3 * rnd(80), end: 0.25 + 0.3 * rnd(81), lean: 0.2 + 0.15 * rnd(82), fall: small ? 0.8 : 1.5 + 2 * rnd(83), dome: 1.2 + 1.2 * rnd(84), knob: 0, notch: rnd(85) < 0.4 ? 1.4 : 0, ...CHARACTER[S.key] };
  if (!ch.step && !small) ch.step = { dir: rnd(86) * TAU, at: 0.35 + 0.3 * rnd(87) };
  const axis = ch.axis ?? 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const leanDir = ch.leanDir ?? rnd(14) * TAU;
  const scale = Math.max(0.45, Math.min(1.25, slim / 9));
  const turn = (a: number): number => ((a % TAU) + TAU) % TAU;
  const apart = (a: number, b: number): number => {
    const d = Math.abs(turn(a - b));
    return Math.min(d, TAU - d);
  };

  // ---- the plan: a few big faces, the two long ones along the tower's axis, its ends one face or two
  let bearings: number[] = [axis + Math.PI / 2 + (rnd(3, 0) - 0.5) * 0.4, axis - Math.PI / 2 + (rnd(3, 1) - 0.5) * 0.4];
  for (let e = 0; e < 2; e++) {
    const mid = axis + e * Math.PI + (rnd(6, e) - 0.5) * 0.5;
    if (small || rnd(4, e) < 0.55) {
      const spread = 0.45 + 0.3 * rnd(5, e);
      bearings.push(mid - spread, mid + spread * (0.7 + 0.6 * rnd(8, e)));
    } else bearings.push(mid);
  }
  for (;;) {
    // (no corner sharper than a face 100 degrees from its neighbour makes)
    bearings = bearings.map(turn).sort((a, b) => a - b);
    let wide = 0;
    let at = -1;
    for (let i = 0; i < bearings.length; i++) {
      const gap = (i + 1 < bearings.length ? bearings[i + 1] : bearings[0] + TAU) - bearings[i];
      if (gap > wide) { wide = gap; at = i; }
    }
    if (wide <= 1.75) break;
    bearings.push(bearings[at] + wide / 2);
  }
  /** A face's distance from the centre by height, before its taper: the survey's support there, eased over the four metres under it. */
  const TS = 0.5;
  const NT = Math.ceil((t.top + 6) / TS) + 1;
  const hugTable = (phi: number): Float32Array => {
    const s = new Float32Array(NT);
    for (let m = 0; m < NT; m++) s[m] = support(phi, Math.max(3, m * TS));
    const h = new Float32Array(NT);
    for (let m = 0; m < NT; m++) {
      let a = 0;
      let n = 0;
      for (let k = Math.max(6, m - 8); k <= m; k++) { a += s[k]; n++; }
      h[m] = (n ? a / n : s[m]) + GIRTH;
    }
    return h;
  };
  const hugAt = (h: Float32Array, y: number): number => {
    const s = Math.min(NT - 1, Math.max(0, y / TS));
    const i = Math.floor(s);
    return h[i] + (h[Math.min(NT - 1, i + 1)] - h[i]) * (s - i);
  };
  const P = small ? 10 : 20 + 10 * rnd(9);

  // ---- the breaks: a few lines up the stack (they follow the coast's dip), most faces passing most of them unbroken
  const yBase = 3.6;
  const lift = dip(t.cx, t.cz);
  const lines: number[] = [];
  let band = -1;
  {
    const lo = yBase + 2.6;
    const hi = t.top - 4.5;
    if (hi - lo < 3) lines.push(yBase + 0.45 * (t.top - 1.5 - yBase));
    else {
      const n = Math.max(2, Math.min(6, Math.round((hi - lo) / 7)));
      for (let l = 0; l < n; l++) lines.push(lo + ((hi - lo) * (l + 0.12 + 0.76 * rnd(7, l))) / n);
      // a proud band wants a second line close above its first
      const b = Math.floor(rnd(8) * (n - 1));
      const y = lines[b] + 1.3 + 1.2 * rnd(10);
      if (lines[b + 1] - y > 2.2) {
        lines.splice(b + 1, 0, y);
        band = b + 1;
      }
    }
  }
  const NL = lines.length;
  const NQ = NL + 1;

  /** The share of the room a face on a bearing takes: the long faces and the ends their own, less toward the lean. */
  const share = (phi: number): number => {
    const along = Math.cos(phi - axis) ** 2;
    return Math.min(1, Math.max(-0.12, ch.side + (ch.end - ch.side) * along - ch.lean * Math.cos(phi - leanDir) + (rnd(71, Math.round(phi * 40)) - 0.5) * 0.2));
  };
  const face = (phi: number, from: number, w = share(phi)): Face => ({ phi, hug: hugTable(phi), from, w: new Float32Array(NQ).fill(w), mode: new Uint8Array(NQ), y0: new Float32Array(NQ), rate: new Float32Array(NQ), cos: new Float32Array(0) });
  const faces: Face[] = bearings.map((phi) => face(phi, 0));
  // the shoulder: above its line the faces on that side take all their room, and one more cuts the corner off
  if (ch.step && NL >= 2) {
    let qs = 1;
    for (let l = 1; l < NL; l++) if (Math.abs(lines[l] - ch.step.at * t.top) < Math.abs(lines[qs - 1] - ch.step.at * t.top)) qs = l + 1;
    for (const f of faces) if (apart(f.phi, ch.step.dir) < 1.0) for (let q = 0; q < NQ; q++) f.w[q] = q < qs ? Math.min(f.w[q], 0.1) : 2;
    faces.push(face(turn(ch.step.dir), qs, 2));
  }
  // a corner or two cut off above a line: a shoulder with the corner's own tread
  if (!small) {
    const corners = bearings.map((a, i) => ({ mid: a + ((i + 1 < bearings.length ? bearings[i + 1] : bearings[0] + TAU) - a) / 2, gap: (i + 1 < bearings.length ? bearings[i + 1] : bearings[0] + TAU) - a }))
      .filter((c) => c.gap > 0.95).sort((a, b) => b.gap - a.gap);
    for (let m = 0; m < Math.min(corners.length, 1 + Math.floor(rnd(11) * 2)); m++) {
      const phi = turn(corners[m].mid + (rnd(12, m) - 0.5) * 0.2);
      faces.push(face(phi, 1 + Math.floor(rnd(13, m) * (NQ - 1) * 0.85), Math.min(1, share(phi) + 0.3)));
    }
  }
  /** What a face has given up of the surveyed outline at a height (a share over 1 is a shoulder: all the room at once). */
  const taken = (f: Face, q: number, y: number): number => room(y) * (f.w[q] > 1.5 ? 1 : f.w[q] * grade(y));
  const faceH = (f: Face, q: number, y: number): number => {
    const m = f.mode[q];
    const at = m === 0 ? y : f.y0[q];
    const h0 = Math.max(1.5, hugAt(f.hug, at) - taken(f, q, at));
    return m === 2 ? h0 + f.rate[q] * Math.max(0, y - f.y0[q]) : h0;
  };

  // ---- columns: equal steps along the outline a little above the foot
  const plain = (theta: number): number => {
    let acc = 0;
    for (const f of faces) {
      if (f.from > 0) continue;
      const c = Math.cos(theta - f.phi);
      if (c > 0.15) acc += Math.pow(faceH(f, 0, 5) / c, -P);
    }
    return Math.pow(acc, -1 / P);
  };
  // (a column every COLUMN metres of the outline, and every TURN of its turning: close round a corner)
  const FINE = 1440;
  const arc = new Float32Array(FINE + 1);
  let perimeter = 0;
  {
    let px = plain(0);
    let pz = 0;
    let heading = NaN;
    for (let f = 1; f <= FINE; f++) {
      const th = (f / FINE) * TAU;
      const r = plain(th);
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const d = Math.atan2(z - pz, x - px);
      const turned = Number.isNaN(heading) ? 0 : apart(d, heading);
      heading = d;
      perimeter += Math.hypot(x - px, z - pz);
      arc[f] = arc[f - 1] + Math.hypot(x - px, z - pz) / COLUMN + turned / TURN;
      px = x;
      pz = z;
    }
  }
  const NA = Math.max(48, Math.round(arc[FINE]));
  const theta = new Float32Array(NA);
  for (let j = 0, f = 0; j < NA; j++) {
    const want = (j / NA) * arc[FINE];
    while (f < FINE - 1 && arc[f + 1] < want) f++;
    theta[j] = ((f + (want - arc[f]) / Math.max(1e-6, arc[f + 1] - arc[f])) / FINE) * TAU;
  }
  const cos = new Float32Array(NA);
  const sin = new Float32Array(NA);
  const rays: Float32Array[] = [];
  // where each column stands on the outline, for noise fixed to the world; and the dip there
  const bx = new Float32Array(NA);
  const bz = new Float32Array(NA);
  const dipj = new Float32Array(NA);
  for (let j = 0; j < NA; j++) {
    cos[j] = Math.cos(theta[j]);
    sin[j] = Math.sin(theta[j]);
    rays.push(ray(theta[j]));
    const r = plain(theta[j]);
    bx[j] = t.cx + cos[j] * r;
    bz[j] = t.cz + sin[j] * r;
    dipj[j] = dip(bx[j], bz[j]) - lift;
  }
  for (const f of faces) {
    f.cos = new Float32Array(NA);
    for (let j = 0; j < NA; j++) f.cos[j] = Math.cos(theta[j] - f.phi);
  }
  const wrap = (j: number): number => ((j % NA) + NA) % NA;
  /** The least radius a vertex of column j may have at height y. */
  const least = (j: number, y: number): number =>
    Math.max(radius(rays[j], y), radius(rays[wrap(j - 1)], y), radius(rays[wrap(j + 1)], y)) + MARGIN;

  // ---- heights as the columns meet them: the visor over the foot, the lines, the rim
  // the top: it falls from its high side and rounds off toward its rim; a notch across it, a knob on it
  const tiltDir = ch.tilt ?? rnd(60) * TAU;
  const crest = { x: t.cx + Math.cos(tiltDir) * slim * 0.25, z: t.cz + Math.sin(tiltDir) * slim * 0.25 };
  const knob = { x: crest.x, z: crest.z, h: ch.knob, r: (1.6 + 0.8 * rnd(63)) * Math.max(0.8, scale) };
  const knobAt = (x: number, z: number): number => 1 - smooth(0.55, 1, Math.hypot(x - knob.x, z - knob.z) / knob.r);
  const notchOff = (rnd(64) - 0.75) * slim * 0.7;
  const notchAt = (x: number, z: number): number =>
    1 - smooth(0.45, 0.95, Math.abs((x - t.cx) * Math.cos(tiltDir) + (z - t.cz) * Math.sin(tiltDir) - notchOff + 0.5 * noise2(x / 3, z / 3, seed + 75)));
  const topH = (x: number, z: number): number => {
    const a = (x - t.cx) * Math.cos(tiltDir) + (z - t.cz) * Math.sin(tiltDir);
    const d = Math.hypot(x - crest.x, z - crest.z) / Math.max(3, slim);
    const h = t.top - 0.4 - ch.fall * (1 - smooth(-slim * 0.7, slim * 0.4, a)) - ch.dome * Math.min(1.6, d * d) + knob.h * knobAt(x, z) - ch.notch * notchAt(x, z);
    if (small) return h;
    // (it falls in beds: treads and short risers)
    const s = h / 1.15 + 0.3 * noise2(x / 6, z / 6, seed + 76);
    return h + (Math.floor(s) + smooth(0.3, 0.7, s - Math.floor(s)) - s) * 1.15;
  };
  const key: Float32Array[] = [];
  for (let k = 0; k <= NQ; k++) {
    const row = new Float32Array(NA);
    for (let j = 0; j < NA; j++) {
      if (k === 0) row[j] = yBase + (noise2(bx[j] / 7, bz[j] / 7, seed + 3) - 0.5) * 0.9;
      else if (k === NQ) {
        let acc = 0;
        for (const f of faces) if (f.cos[j] > 0.15) acc += Math.pow(Math.max(1.5, hugAt(f.hug, t.top - 1.5) - taken(f, NQ - 1, t.top - 1.5)) / f.cos[j], -P);
        const rt = Math.pow(acc, -1 / P);
        row[j] = Math.max(key[k - 1][j] + 1.4, topH(t.cx + cos[j] * rt, t.cz + sin[j] * rt) - 0.5 - 1.0 * noise2(bx[j] / 3, bz[j] / 3, seed + 5));
      } else row[j] = Math.max(key[k - 1][j] + 1.0, lines[k - 1] + dipj[j] + (noise2(bx[j] / 8 + k * 0.37, bz[j] / 8 - k * 0.21, seed + 9) - 0.5) * 1.0);
    }
    key.push(row);
  }
  // each face in each interval: it follows the tower's batter, or stands upright from the interval's foot, or
  // leans out; the side the stack leans to stands and leans, the other side is battered
  faces.forEach((f, i) => {
    const toward = Math.cos(f.phi - leanDir);
    for (let q = 0; q < NQ; q++) {
      let low = Infinity;
      for (let j = 0; j < NA; j++) low = Math.min(low, key[q][j]);
      f.y0[q] = low - 0.3;
      const r = rnd(20 + q, i);
      f.rate[q] = 0.04 + 0.07 * rnd(40 + q, i);
      // (most faces stand upright from a line to the next and step back there: the taper is taken in treads)
      f.mode[q] = small ? 0 : q === NQ - 1 ? 1 : toward > 0.35 ? (q > 0 && r < 0.15 ? 2 : r < 0.6 ? 1 : 0) : r < 0.7 ? 1 : 0;
    }
  });
  // what stands out from a sector of the stack over some intervals: a plinth to a shoulder, a lower step, a proud band
  const features: { at: number; half: number; q0: number; q1: number; amp: number }[] = [];
  if (NQ >= 3) {
    const shoulder = Math.max(0, Math.floor(rnd(41) * (NQ - 2)));
    features.push({ at: rnd(42) * TAU, half: 0.9 + 0.8 * rnd(43), q0: 0, q1: shoulder, amp: (1.2 + 1.4 * rnd(44)) * scale });
    const step = Math.max(0, Math.floor(rnd(45) * (NQ - 2)));
    features.push({ at: rnd(46) * TAU, half: 0.6 + 0.6 * rnd(47), q0: 0, q1: step, amp: (0.6 + 0.7 * rnd(48)) * scale });
    if (band >= 0) features.push({ at: rnd(49) * TAU, half: 0.5 + 0.6 * rnd(50), q0: band, q1: band, amp: (0.45 + 0.4 * rnd(51)) * scale });
  } else features.push({ at: rnd(42) * TAU, half: 1.3, q0: 0, q1: 0, amp: 0.55 });
  const feat: Float32Array[] = [];
  for (let q = 0; q < NQ; q++) {
    const row = new Float32Array(NA);
    for (const f of features) {
      if (q < f.q0 || q > f.q1) continue;
      // (it stands out more here and less there along its length, and dies out at its ends)
      for (let j = 0; j < NA; j++) row[j] += f.amp * (0.4 + 0.8 * noise2(bx[j] / 5 + q * 3.1, bz[j] / 5, seed + 35)) * (1 - smooth(f.half - 0.14, f.half + 0.04, apart(theta[j], f.at)));
    }
    feat.push(row);
  }
  const polygon = (j: number, q: number, y: number): number => {
    let acc = 0;
    for (const f of faces) {
      if (q < f.from) continue;
      const c = f.cos[j];
      if (c > 0.15) acc += Math.pow(faceH(f, q, y) / c, -P);
    }
    return Math.pow(acc, -1 / P);
  };

  // ---- what is cut into the faces: runnels down them, a few joints, one cleft where the plan has room for it
  const runnel = new Float32Array(NA);
  const flare = new Float32Array(NA);
  for (let j = 0; j < NA; j++) {
    const g = 1 - Math.abs(2 * noise2(bx[j] / 1.3, bz[j] / 1.3, seed + 33) - 1);
    runnel[j] = g * g * g;
    flare[j] = (0.15 + 0.9 * Math.pow(noise2(bx[j] / 9, bz[j] / 9, seed + 6), 1.3)) * Math.max(0.6, scale);
  }
  const slots: Slot[] = [];
  for (let m = 0, n = small ? 1 : Math.round(perimeter / 16); m < n; m++) {
    const y0 = yBase + rnd(21, m) * (t.top - yBase) * 0.6;
    slots.push({ j: Math.floor(rnd(22, m) * NA), half: 1.5, deep: 0.25 + rnd(23, m) * 0.3, y0, y1: y0 + 4 + rnd(24, m) * (t.top - yBase) * 0.5, fade: 1 });
  }
  if (!small) {
    const q = Math.floor(NQ / 2);
    const y = (key[q][0] + key[q + 1][0]) / 2;
    let spare = 0;
    let at = 0;
    for (let j = 0; j < NA; j++) {
      const s = polygon(j, q, y) + feat[q][j] - least(j, y);
      if (s > spare) { spare = s; at = j; }
    }
    if (spare > 0.9) slots.push({ j: at, half: Math.max(2, Math.round((1.1 + 0.7 * rnd(25)) / COLUMN)), deep: Math.min(spare * 0.85, 2.0), y0: yBase + (0.15 + 0.4 * rnd(26)) * (t.top - yBase), y1: t.top + 9, fade: 2.5 });
  }
  const grooves = (j: number, y: number): number => {
    const mask = smooth(0.35, 0.7, noise2(bx[j] / 6 + 3, bz[j] / 6 + y / 19, seed + 32));
    let g = runnel[j] * 0.16 * mask * (0.6 + 0.4 * smooth(t.top * 0.3, t.top * 0.7, y)) * (1 - smooth(t.top - 3, t.top - 0.5, y));
    for (const m of slots) {
      if (y < m.y0 || y > m.y1) continue;
      let d = Math.abs(j - m.j - Math.round(1.6 * Math.sin(y / 2.7 + m.y0)));
      d = Math.min(d, NA - d);
      if (d < m.half) g += m.deep * (1 - d / m.half) * smooth(m.y0, m.y0 + m.fade, y) * (1 - smooth(m.y1 - m.fade, m.y1, y));
    }
    return g;
  };
  /** The stack's radius at column j, in interval q, at height y. */
  const R = (j: number, q: number, y: number): number => {
    const x = bx[j];
    const z = bz[j];
    const swell = (noise2(x / 11 + y / 19, z / 11 - y / 15, seed + 30) - 0.5) * 0.9 + (noise2(x / 3.7 - y / 7, z / 3.7 + y / 6, seed + 31) - 0.5) * 0.3;
    const foot = 1 - smooth(key[0][j], key[0][j] + 4 + 3 * noise2(x / 5, z / 5, seed + 34), y);
    const brow = smooth(key[NQ][j] - 1.6, key[NQ][j], y);
    const r = polygon(j, q, y) + feat[q][j] + swell + flare[j] * foot * foot - grooves(j, y) - 0.2 * brow * brow;
    return Math.max(r, least(j, y - 0.45));
  };

  // ---- the lines' steps: how far the wall under each stands out beyond the wall over it, and the tread's rise
  const stepAt: Float32Array[] = [new Float32Array(NA)];
  const rise: Float32Array[] = [new Float32Array(NA)];
  for (let l = 1; l <= NL; l++) {
    const d = new Float32Array(NA);
    const up = new Float32Array(NA);
    for (let j = 0; j < NA; j++) {
      d[j] = R(j, l - 1, key[l][j]) - R(j, l, key[l][j]);
      up[j] = d[j] > 0 ? Math.min(0.6 * d[j], 0.8) : 0;
    }
    stepAt.push(d);
    rise.push(up);
  }
  stepAt.push(new Float32Array(NA));
  const streak = new Float32Array(NA);
  const reach = new Float32Array(NA);
  for (let j = 0; j < NA; j++) {
    streak[j] = 0.3 + 0.7 * smooth(0.3, 0.7, noise2(bx[j] / 0.9, bz[j] / 0.9, seed + 67));
    reach[j] = Math.pow(noise2(bx[j] / 2.3, bz[j] / 2.3, seed + 68), 2);
  }

  // ---- rows
  const base = out.pos.length / 3;
  const su = rnd(52) * 7.13;
  const sv = rnd(53) * 5.71;
  let rows = 0;
  const lin = (c: Color, m: number, o: number[]): void => { o[0] = c.r * m; o[1] = c.g * m; o[2] = c.b * m; };
  const tmp = [0, 0, 0];
  const v: Vert = { r: 0, y: 0, ao: 1, c: [0, 0, 0] };
  /** One ring of vertices. `join` ties it to the ring before. A column where `weld` says so shades with ring `to`'s vertex. */
  const ring = (join: boolean, at: (j: number, v: Vert) => void, weld?: (j: number) => boolean, to = 0): number => {
    const first = base + rows * NA;
    for (let j = 0; j < NA; j++) {
      v.ao = 1;
      at(j, v);
      out.pos.push(t.cx + cos[j] * v.r, v.y, t.cz + sin[j] * v.r);
      out.col.push(v.c[0], v.c[1], v.c[2]);
      out.ao.push(v.ao);
      out.bed.push(v.y - dipj[j]);
      out.shift.push(su, sv);
      out.group.push(weld && weld(j) ? to + j : first + j);
    }
    if (join) {
      const a0 = first - NA;
      for (let j = 0; j < NA; j++) {
        const j1 = (j + 1) % NA;
        out.index.push(a0 + j, first + j, a0 + j1, a0 + j1, first + j, first + j1);
      }
    }
    rows++;
    return first;
  };

  /** The rock's paint at a column and height: cream to gold, the stains, the crown's brown let down, the wet foot. */
  const rock = (j: number, y: number, stain: number, o: number[]): void => {
    const x = bx[j];
    const z = bz[j];
    const blotch = 0.93 + 0.14 * noise2(x / 9 + y / 14, z / 9 - y / 11, seed + 60);
    const warm = smooth(0.25, 0.75, noise2(x / 13 - y / 9, z / 13 + y / 21, seed + 66)) * (0.35 + 0.65 * smooth(4, 22, y));
    lin(BODY, blotch, o);
    lin(BODY_WARM, blotch, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * warm;
    // weather runs down from the top, further in streaks; the upper third is greyer for it
    const under = t.top - y;
    const run = smooth(0.52, 0.8, noise2(x / 1.1, z / 1.1, seed + 61) * 0.6 + noise2(x / 4, z / 4, seed + 62) * 0.4);
    // dark patches that cling along the beds, more of them higher up
    const patch = smooth(0.55, 0.75, noise2(x / 6 + y / 9, z / 6 + y / 1.3, seed + 59)) * (0.3 + 0.7 * smooth(0.15 * t.top, 0.6 * t.top, y));
    const weather = Math.min(1, stain + 0.75 * patch + run * (1 - smooth(3, 0.7 * t.top, under)) * 0.8 + 0.35 * (1 - smooth(0, 0.45 * t.top, under)) * noise2(x / 6 + y / 5, z / 6, seed + 69));
    for (let c = 0; c < 3; c++) o[c] *= 1 - weather * (1 - STAIN[c]);
    const crown = 1 - smooth(0.3, 0.8 + 7 * Math.pow(noise2(x / 5, z / 5, seed + 63), 2) + run * 4, t.top - 0.3 - y);
    lin(CROWN_STAIN, 1, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * crown * 0.7;
    // the foot: greyer where the spray reaches, dark and wet in the first metres
    const spray = 1 - smooth(2, 5 + 10 * Math.pow(noise2(x / 9, z / 9, seed + 64), 1.5), y);
    lin(FOOT, blotch, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * spray * 0.55;
    const wet = 1 - smooth(1.2, 3.0 + 1.6 * noise2(x / 3, z / 3, seed + 65), y);
    lin(WET, 1, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * wet * 0.85;
  };

  // the foot: closed underneath; a skirt down into the seabed; a low bench just above the water; a shallow
  // undercut behind it, sweeping out to the wall
  const floorY = Math.min(-3, hf.minY) - 2;
  const bodyV = new Float32Array(NA);
  const back = new Float32Array(NA);
  const shelf = new Float32Array(NA);
  const lobe = rnd(27) * TAU;
  for (let j = 0; j < NA; j++) {
    bodyV[j] = R(j, 0, key[0][j]);
    // (the water's sheet climbs a cell or two up the tower's foot: the heel stands outside that)
    back[j] = Math.max(bodyV[j] - 0.75 * flare[j] - 0.2 - 0.5 * noise2(bx[j] / 6, bz[j] / 6, seed + 7), least(j, 0.3) + 0.9);
  }
  for (let pass = 0; pass < 2; pass++) {
    const was = back.slice();
    for (let j = 0; j < NA; j++) back[j] = Math.max(was[j], (was[wrap(j - 1)] + was[j] + was[wrap(j + 1)]) / 3);
  }
  for (let j = 0; j < NA; j++) {
    shelf[j] = 0.1 + 1.6 * Math.pow(noise2(bx[j] / 7, bz[j] / 7, seed + 8), 2.2) * Math.max(0.6, scale) + 1.2 * scale * (1 - smooth(0.3, 1.1, apart(theta[j], lobe)));
  }
  const ground = (j: number, r: number, y: number): number => Math.max(y, hf.heightAt(t.cx + cos[j] * r, t.cz + sin[j] * r) + 0.15);
  const benchY = (j: number): number => 0.05 + 0.35 * noise2(bx[j] / 3, bz[j] / 3, seed + 12);
  const wetRock = (j: number, v: Vert): void => rock(j, v.y, 0, v.c);
  ring(false, (j, v) => { v.r = 0; v.y = floorY; wetRock(j, v); });
  ring(true, (j, v) => { v.r = back[j] + shelf[j] + 0.5; v.y = floorY; wetRock(j, v); });
  ring(false, (j, v) => { v.r = back[j] + shelf[j] + 0.5; v.y = floorY; wetRock(j, v); });
  ring(true, (j, v) => { v.r = back[j] + shelf[j] + 0.35; v.y = -0.9; wetRock(j, v); });
  ring(true, (j, v) => { v.r = back[j] + shelf[j] + 0.08; v.y = ground(j, v.r, benchY(j) - 0.22); v.ao = 0.9; wetRock(j, v); });
  ring(true, (j, v) => { v.r = back[j] + shelf[j] - Math.min(0.25, 0.4 * shelf[j]); v.y = ground(j, v.r, benchY(j)); wetRock(j, v); });
  ring(true, (j, v) => { v.r = back[j] + 0.35 * shelf[j]; v.y = ground(j, v.r, benchY(j) + 0.3); v.ao = 0.85; wetRock(j, v); });
  const heel = new Float32Array(NA);
  ring(true, (j, v) => { v.r = back[j]; v.y = heel[j] = ground(j, v.r, benchY(j) + 1.0); v.ao = 0.6; wetRock(j, v); });
  const UNDER = 7;
  for (let k = 1; k <= UNDER; k++) {
    const f = k / UNDER;
    ring(true, (j, v) => {
      v.y = heel[j] + (key[0][j] - heel[j]) * f;
      const sweep = Math.pow(smooth(0.25, 1, f), 1.4);
      v.r = k === UNDER ? bodyV[j] : Math.max(back[j] + (bodyV[j] - back[j]) * sweep, least(j, v.y - 0.3));
      v.ao = 1 - 0.5 * (1 - sweep) * smooth(0.15, 0.9, bodyV[j] - back[j]) - 0.1 * (1 - f);
      rock(j, v.y, 0, v.c);
    });
  }

  // the body, interval by interval, a tread or a soffit at each line
  let last = 0;
  for (let q = 0; q < NQ; q++) {
    let tall = 0;
    for (let j = 0; j < NA; j++) tall = Math.max(tall, key[q + 1][j] - key[q][j]);
    // (rows ROW apart at the interval's foot and under its head, opening to ROW_MID between)
    const up = [0];
    for (let y = 0, s = ROW; y + s < tall / 2; s = Math.min(ROW_MID, s * 1.35)) up.push((y += s));
    const fr = up.map((y) => y / tall);
    if (tall / 2 - up[up.length - 1] > 0.3) fr.push(0.5);
    for (let i = up.length - 1; i >= 0; i--) fr.push(1 - up[i] / tall);
    const welded = (j: number): boolean => Math.abs(stepAt[q][j]) < 0.06;
    for (let k = q === 0 ? 1 : 0; k < fr.length; k++) {
      const f = fr[k];
      last = ring(k > 0 || q === 0, (j, v) => {
        const y0 = key[q][j] + rise[q][j];
        const y1 = key[q + 1][j];
        v.y = y0 + (y1 - y0) * f;
        v.r = R(j, q, v.y);
        const cut = grooves(j, v.y);
        let ao = 1 - Math.min(0.22, cut * 0.7);
        let stain = Math.min(0.35, cut * 0.9);
        // under the line above: its shade if it overhangs, what runs off it down the wall
        const over = stepAt[q + 1][j];
        if (q < NQ - 1 && Math.abs(over) > 0.12) {
          const below = y1 - v.y;
          if (over < 0) ao -= 0.45 * smooth(0.12, 0.6, -over) * (1 - smooth(0, 1 + 2.5 * -over, below));
          stain += smooth(0.12, 0.6, Math.abs(over)) * streak[j] * (1 - smooth(0.2, 1.5 + 6 * reach[j], below));
        }
        // the foot of a wall that stands on a tread
        if (q > 0 && stepAt[q][j] > 0.12 && v.y - y0 < 0.6) ao -= 0.18 * (1 - (v.y - y0) / 0.6);
        v.ao = Math.max(0.42, ao);
        rock(j, v.y, Math.min(1, stain), v.c);
      }, k === 0 ? welded : undefined, last);
    }
    if (q < NQ - 1) {
      const l = q + 1;
      const a = last;
      const weld = (j: number): boolean => Math.abs(stepAt[l][j]) < 0.06;
      const tread = (j: number, v: Vert): void => {
        v.ao = stepAt[l][j] < 0 ? 0.55 : 0.85;
        rock(j, v.y, 0, v.c);
        for (let c = 0; c < 3; c++) v.c[c] *= 0.94;
      };
      ring(false, (j, v) => { v.y = key[l][j]; v.r = R(j, q, v.y); tread(j, v); }, weld, a);
      ring(true, (j, v) => { v.y = key[l][j] + rise[l][j]; v.r = R(j, l, v.y); tread(j, v); }, weld, a);
    }
  }

  // the top: broken ground over the tower's own top, scrub over it
  const rim = new Float32Array(NA);
  let mean = 0;
  for (let j = 0; j < NA; j++) {
    rim[j] = R(j, NQ - 1, key[NQ][j]);
    mean += rim[j] / NA;
  }
  const around = (x: number, z: number): number =>
    Math.max(hf.heightAt(x, z), hf.heightAt(x - 0.8, z), hf.heightAt(x + 0.8, z), hf.heightAt(x, z - 0.8), hf.heightAt(x, z + 0.8));
  const rings = Math.max(6, Math.ceil(mean / 0.75));
  for (let q = 1; q <= rings; q++) {
    const f = 1 - q / rings;
    ring(true, (j, v) => {
      v.r = rim[j] * f;
      const x = t.cx + cos[j] * v.r;
      const z = t.cz + sin[j] * v.r;
      const k = knobAt(x, z);
      const e = ch.notch > 0 ? notchAt(x, z) : 0;
      const rubble = 0.1 + 0.5 * noise2(x / 1.6, z / 1.6, seed + 73) + 0.25 * noise2(x / 0.6, z / 0.6, seed + 74);
      const plane = topH(x, z);
      const f5 = Math.pow(f, 5);
      v.y = Math.max(around(x, z) + MARGIN + 0.1, plane + (key[NQ][j] - plane) * f5) + rubble * (1 - f5);
      v.ao = 0.8 + 0.2 * rubble;
      const a = noise2(x / 2.2, z / 2.2, seed + 70);
      const b = noise2(x / 1.5, z / 1.5, seed + 71);
      const c = CROWN[0].clone().lerp(CROWN[1], smooth(0.35, 0.65, a)).lerp(CROWN[2], smooth(0.55, 0.9, b) * 0.45);
      // (the knob's sides are bare rock)
      if ((knob.h > 0 && k > 0.04 && k < 0.96) || (e > 0.06 && e < 0.94)) c.lerp(BODY, 0.75);
      lin(c, 0.85 + 0.3 * noise2(x / 5, z / 5, seed + 72), v.c);
    });
  }
}

/** The limestone set from the side by world position, the beds as colour and fine relief, the vertex paint, the hollows. */
function material(diff: Texture, nor: Texture): MeshStandardNodeMaterial {
  const LUMA = vec3(0.2126, 0.7152, 0.0722);
  const low = Math.max(0, Math.log2(((diff.image as { width?: number } | null)?.width ?? 2048) / 8));
  const shift = attribute('shift', 'vec2');
  const weights = (): { n: N; bx: N; by: N; bz: N } => {
    const n = normalize(normalWorldGeometry);
    const bx = max(n.x.abs().pow(3).sub(0.03), 0);
    const bz = max(n.z.abs().pow(3).sub(0.03), 0);
    const by = max(n.y.abs().pow(3).sub(0.03), 0);
    const sum = bx.add(bz).add(by).max(1e-4);
    return { n, bx: bx.div(sum), by: by.div(sum), bz: bz.div(sum) };
  };
  /** The three planes' coordinates in metres: two walls and the top. */
  const planes = (): N[] => {
    const wp = positionWorld;
    return [vec2(wp.z, wp.y), vec2(wp.x, wp.y), vec2(wp.x, wp.z.negate())];
  };
  const SCALES: [number, number, number][] = [[9, 0.32, 0.8], [31, 0.2, 0.4]]; // metres a repeat covers, contrast, relief

  /**
   * The beds where the fragment is: groups of them and single beds as tone, and partings as thin lines with a
   * groove's relief, each coming and going along the wall. All of it is band-limited by the pixel's own height in
   * metres: from far off the beds are colour, close to they are fine relief.
   */
  const beds = (): { tone: N; line: N; tilt: N } => {
    const wp = positionWorld;
    const v = attribute('bed', 'float').add(sin(wp.x.mul(0.9).add(wp.z.mul(1.3))).mul(0.05)).add(sin(wp.x.mul(0.23).sub(wp.z.mul(0.31))).mul(0.12));
    const fw = fwidth(v).max(1e-4);
    const lattice = (cell: number, salt: number, soft: number): { tone: N; d: N; n: N } => {
      const s = v.div(cell).add(4096);
      const n = floor(s);
      // one parting in each cell, at its own height in it; d is metres above it
      const d = fract(s).sub(hash(n.add(salt)).mul(0.6).add(0.2)).mul(cell);
      const aa = max(fw.mul(0.75), float(soft));
      return { tone: mix(hash(n.add(salt + 7)), hash(n.add(salt + 8)), smoothstep(aa.negate(), aa, d)), d, n };
    };
    const group = lattice(4.3, 911, 0.5);
    const bed = lattice(1.25, 1301, 0.012);
    const along = sin(wp.x.mul(0.21).add(bed.n.mul(2.4))).mul(sin(wp.z.mul(0.19).add(bed.n.mul(1.3))));
    const strength = smoothstep(0.3, 0.95, hash(bed.n.add(77))).mul(smoothstep(-0.45, 0.35, along));
    const w = max(fw.mul(1.2), float(0.035));
    const near = float(1).sub(smoothstep(w.mul(0.3), w, bed.d.abs()));
    const line = float(1).sub(near.mul(strength).mul(float(1).sub(smoothstep(0.05, 0.16, fw))).mul(0.42));
    // (a few beds are soft and dark)
    const tone = group.tone.mul(0.14).add(0.93).mul(bed.tone.mul(0.14).add(0.93)).mul(smoothstep(0.08, 0.2, bed.tone).mul(0.2).add(0.8));
    const wn = max(fw.mul(1.5), float(0.06));
    const tilt = bed.d.div(wn).clamp(-1, 1).mul(float(1).sub(smoothstep(wn.mul(0.4), wn, bed.d.abs()))).mul(strength)
      .mul(float(1).sub(smoothstep(0.03, 0.1, fw))).mul(-0.9);
    return { tone, line, tilt };
  };

  const colour = Fn(() => {
    const { bx, by, bz } = weights();
    const [mx, mz, my] = planes();
    const detail = (m: N, scale: number, contrast: number): N => {
      const p = m.div(scale).add(shift);
      const sharp = texture(diff, p).rgb;
      const blur = texture(diff, p).level(float(low)).rgb;
      const grey = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012)));
      return mix(vec3(grey), sharp.div(max(blur, vec3(0.012))), 0.2).clamp(0.3, 2.6).pow(contrast);
    };
    const d = vec3(0).toVar();
    d.addAssign(detail(mx, SCALES[0][0], SCALES[0][1]).mul(detail(mx, SCALES[1][0], SCALES[1][1])).mul(bx));
    d.addAssign(detail(mz, SCALES[0][0], SCALES[0][1]).mul(detail(mz, SCALES[1][0], SCALES[1][1])).mul(bz));
    d.addAssign(detail(my, SCALES[0][0], SCALES[0][1]).mul(by));
    const b = beds();
    // laminations inside a bed, parallel to its partings; they fade out under a pixel
    const v = attribute('bed', 'float').div(0.34).add(4096);
    const seen = float(1).sub(smoothstep(0.25, 0.7, fwidth(v)));
    const w = max(fwidth(v).mul(1.5), float(0.2));
    const k = smoothstep(float(1).sub(w), float(1), fract(v));
    const lam = mix(hash(floor(v).add(1301)), hash(floor(v).add(1302)), k);
    const wall = float(1).sub(by);
    return attribute('tint', 'vec3').mul(d).mul(mix(float(1), lam.mul(0.2).add(0.9), seen.mul(wall))).mul(mix(float(1), b.tone.mul(b.line), wall));
  });

  const normal = Fn(() => {
    const { n, bx, by, bz } = weights();
    const [mx, mz, my] = planes();
    const bump = (m: N, scale: number, U: N, V: N): N => {
      const t = texture(nor, m.div(scale).add(shift)).rg.mul(2).sub(1);
      return U.mul(t.x).add(V.mul(t.y));
    };
    const push = vec3(0).toVar();
    for (const [scale, , relief] of SCALES) {
      push.addAssign(bump(mx, scale, vec3(0, 0, 1), vec3(0, 1, 0)).mul(bx).mul(relief));
      push.addAssign(bump(mz, scale, vec3(1, 0, 0), vec3(0, 1, 0)).mul(bz).mul(relief));
    }
    push.addAssign(bump(my, SCALES[0][0], vec3(1, 0, 0), vec3(0, 0, -1)).mul(by));
    push.addAssign(vec3(0, 1, 0).mul(beds().tilt.mul(float(1).sub(by))));
    return (cameraViewMatrix as N).transformDirection(normalize(n.add(push)));
  });

  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'australia stacks';
  m.colorNode = colour();
  m.normalNode = normal();
  m.roughnessNode = float(0.96);
  m.aoNode = attribute('ao', 'float');
  // The sun reaches less far into a joint or under a ledge than the sky does. (The shadow map cannot say so: a
  // joint a third of a metre wide is one of its texels, and its sunward wall would light up on a face in shade.)
  (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => vec3(shadow).mul(smoothstep(0.42, 0.8, attribute('ao', 'float')));
  return m;
}

/** Vertex normals: each triangle's (weighted by its area) gathered at its corners' groups. */
function normals(a: Arrays): Float32Array {
  const p = a.pos;
  const acc = new Float32Array(p.length);
  for (let i = 0; i < a.index.length; i += 3) {
    const ia = a.index[i] * 3;
    const ib = a.index[i + 1] * 3;
    const ic = a.index[i + 2] * 3;
    const ux = p[ib] - p[ia];
    const uy = p[ib + 1] - p[ia + 1];
    const uz = p[ib + 2] - p[ia + 2];
    const wx = p[ic] - p[ia];
    const wy = p[ic + 1] - p[ia + 1];
    const wz = p[ic + 2] - p[ia + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (let c = 0; c < 3; c++) {
      const g = a.group[a.index[i + c]] * 3;
      acc[g] += nx;
      acc[g + 1] += ny;
      acc[g + 2] += nz;
    }
  }
  const out = new Float32Array(p.length);
  for (let v = 0; v < a.group.length; v++) {
    const g = a.group[v] * 3;
    const l = Math.hypot(acc[g], acc[g + 1], acc[g + 2]) || 1;
    out[v * 3] = acc[g] / l;
    out[v * 3 + 1] = acc[g + 1] / l;
    out[v * 3 + 2] = acc[g + 2] / l;
  }
  return out;
}

export async function build(ctx: IslandContext): Promise<void> {
  if (!ctx.heightfield || ctx.query.get('stacks') === '0') return;
  const survey = (ctx.query.get('cut') === 'near' ? surveyNear : surveyLookout) as unknown as Survey;
  const towers: Tower[] = survey.stacks.map((s, id) => ({ cx: s.x, cz: s.z, top: s.top_m, reach: s.reach_m, id, s, survey }));
  if (towers.length === 0) return;
  const loader = new TextureLoader();
  const load = async (map: 'diff' | 'nor'): Promise<Texture> => {
    const tex = await loader.loadAsync(`${TEXTURES}/${map}.webp`);
    tex.name = `stacks cliff_side/${map}`;
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.colorSpace = map === 'diff' ? SRGBColorSpace : NoColorSpace;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = Math.min(8, ctx.renderer.getMaxAnisotropy());
    return tex;
  };
  const [diff, nor] = await Promise.all([load('diff'), load('nor')]);
  ctx.onDispose(() => {
    diff.dispose();
    nor.dispose();
  });

  const a: Arrays = { pos: [], col: [], ao: [], bed: [], shift: [], group: [], index: [] };
  for (const t of towers) buildStack(ctx, t, a);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(a.pos), 3));
  geometry.setAttribute('tint', new BufferAttribute(new Float32Array(a.col), 3));
  geometry.setAttribute('ao', new BufferAttribute(new Float32Array(a.ao), 1));
  geometry.setAttribute('bed', new BufferAttribute(new Float32Array(a.bed), 1));
  geometry.setAttribute('shift', new BufferAttribute(new Float32Array(a.shift), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(a.index), 1));
  geometry.setAttribute('normal', new BufferAttribute(normals(a), 3));
  geometry.computeBoundingSphere();

  const mesh = new Mesh(geometry, material(diff, nor));
  mesh.name = 'australia stacks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground;
  mesh.userData.triangles = a.index.length / 3;
  ctx.world.add(mesh);
  ctx.shadows.invalidate();
}
