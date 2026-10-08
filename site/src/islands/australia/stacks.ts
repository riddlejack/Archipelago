// Australia's sea stacks as modelled rock. The heightfield's towers (ground above 6 m that is not joined to the
// mainland) stay where they are, for the water and the picks; each stands inside a closed mesh built here.
//
// How a stack is made:
//   - Rays from the tower's centre read its outline at any height (the farthest ground above that height).
//   - The body is a polygon of seven to ten faces of its own bearings, each face a plane pushed out to touch the
//     tower (its support on that bearing), held for a tier of three to seven beds and then let in to touch again,
//     the tiers breaking at different beds on different faces: walls are upright, and set back at other heights
//     on every side.
//   - The beds are the coast's (one sequence of partings for every stack, dipping as the mainland's beds dip),
//     thin soft ones cut back and hard ones standing proud, each by its own amount on each face; blocks between
//     staggered joints stand in and out a little, and a few joints run on through many beds.
//   - Every bed is its own strip of vertices (so a ledge is a crisp edge and its tread a level face), with rows
//     where its shoulders round. The foot is a notch cut by the sea, its roof one to three metres up; the top is
//     a low crown of rubble over the tower's own top.
//   - Nothing comes nearer the tower than 0.35 m: every vertex is held outside the tower's outline at its height.
// The rock is the island's limestone set (cliff_side) read from the side by world position, each bed from its
// own place in the scan, so nothing repeats up a wall; a bed's tone, the stains, the brown crown and the wet
// foot are painted per vertex, with the hollows' share of the sky. ?stacks=0 leaves the towers bare.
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
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const TEXTURES = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_textures/cliff_side`;
/** Metres between samples along a ray, and the least distance kept between the mesh and the tower. */
const DS = 0.25;
const MARGIN = 0.35;
/** Metres between columns of vertices round a stack. */
const COLUMN = 0.33;
/** What the body stands out beyond the tower's margin, so that a soft bed can be cut back into it. */
const GIRTH = 0.3;
const TAU = Math.PI * 2;

// Albedos (sRGB). The body is paler and far less orange than the mainland's wall: his stacks are cream in sun
// and grey in shade.
const BODY = new Color(0xd2ccb9);
const BODY_WARM = new Color(0xd6c8ac);
const SOFT = new Color(0xb4ad9f);
const FOOT = new Color(0xa4abae);
const WET = new Color(0x5f6a74);
const CROWN_STAIN = new Color(0x8e7a68);
const CROWN = [new Color(0x6a5a4c), new Color(0x6e6a50), new Color(0xa8988a)];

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

/** The coast's beds: partings from a little above the sea up, thin soft beds between thicker hard ones. */
interface Bed { y: number; soft: boolean; proud: number; tone: number }
function strata(): Bed[] {
  const beds: Bed[] = [];
  let y = -6;
  let lastSoft = true;
  for (let k = 0; y < 80; k++) {
    const soft = !lastSoft && h3(k, 1, 11) < 0.36;
    const thick = soft ? 0.5 + h3(k, 2, 11) * 0.5 : 1.1 + Math.pow(h3(k, 3, 11), 1.6) * 2.5;
    const r = h3(k, 4, 11);
    const proud = soft ? -(0.12 + 0.24 * r) : r > 0.86 ? 0.22 + h3(k, 5, 11) * 0.3 : (r - 0.4) * 0.04;
    // groups of about four beds share a slower tone
    const group = 0.9 + 0.16 * h3(Math.floor(k / 4), 6, 11);
    beds.push({ y, soft, proud, tone: (soft ? 0.89 : 0.93 + 0.13 * h3(k, 7, 11)) * group });
    y += thick;
    lastSoft = soft;
  }
  return beds;
}
/** How far the beds stand above their nominal height at (x, z): the mainland's dip, and a slow warp. */
const dip = (x: number, z: number): number => -0.011 * x - 0.006 * z + 0.45 * Math.sin(x / 38 + 1.3) + 0.35 * Math.sin(z / 27 + 0.4);

interface Tower { cx: number; cz: number; top: number; reach: number; id: number }

/** The towers: ground above 6 m that the mainland (what reaches the far edge above 6 m) does not include. */
function findTowers(ctx: IslandContext): Tower[] {
  const hf = ctx.heightfield!;
  const { nx, nz, y, width, depth } = hf;
  const mark = new Uint8Array(nx * nz);
  const flood = (seed: number[], tag: number): number[] => {
    const cells: number[] = [];
    const stack = seed.slice();
    for (const k of stack) mark[k] = tag;
    while (stack.length) {
      const k = stack.pop()!;
      cells.push(k);
      const i = k % nx;
      const j = (k - i) / nx;
      const visit = (q: number): void => {
        if (!mark[q] && y[q] > 6) {
          mark[q] = tag;
          stack.push(q);
        }
      };
      if (i > 0) visit(k - 1);
      if (i < nx - 1) visit(k + 1);
      if (j > 0) visit(k - nx);
      if (j < nz - 1) visit(k + nx);
    }
    return cells;
  };
  const far: number[] = [];
  for (let i = 0; i < nx; i++) if (y[i] > 6) far.push(i);
  flood(far, 1);
  const towers: Tower[] = [];
  for (let k = 0; k < nx * nz; k++) {
    if (mark[k] || y[k] <= 6) continue;
    const cells = flood([k], 2);
    if (cells.length < 30) continue;
    let sx = 0;
    let sz = 0;
    let top = -Infinity;
    for (const c of cells) {
      sx += c % nx;
      sz += Math.floor(c / nx);
      if (y[c] > top) top = y[c];
    }
    const cx = (sx / cells.length / (nx - 1) - 0.5) * width;
    const cz = (sz / cells.length / (nz - 1) - 0.5) * depth;
    let reach = 0;
    for (const c of cells) {
      const x = ((c % nx) / (nx - 1) - 0.5) * width;
      const z = (Math.floor(c / nx) / (nz - 1) - 0.5) * depth;
      reach = Math.max(reach, Math.hypot(x - cx, z - cz));
    }
    towers.push({ cx, cz, top, reach, id: towers.length });
  }
  return towers;
}

interface Arrays { pos: number[]; col: number[]; ao: number[]; bed: number[]; shift: number[]; index: number[] }

function buildStack(ctx: IslandContext, t: Tower, beds: Bed[], out: Arrays): void {
  const hf = ctx.heightfield!;
  const seed = 101 + t.id * 37;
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

  // ---- the body's faces
  const NU = 240;
  const uniform: Float32Array[] = [];
  for (let u = 0; u < NU; u++) uniform.push(ray((u / NU) * TAU));
  const support = (phi: number, y: number): number => {
    let h = 0;
    for (let u = 0; u < NU; u++) {
      const c = Math.cos((u / NU) * TAU - phi);
      if (c > 0) h = Math.max(h, radius(uniform[u], y) * c);
    }
    return h;
  };
  // (their bearings unevenly spaced, a wide face beside a narrow one: a round tower must not come out a regular prism)
  const K = 7 + Math.floor(rnd(1) * 3);
  const gaps: number[] = [];
  let turn = 0;
  for (let i = 0; i < K; i++) {
    gaps.push(0.75 + 0.8 * rnd(3, i));
    turn += gaps[i];
  }
  const faces: number[] = [];
  for (let i = 0, a = rnd(2) * TAU; i < K; i++) {
    faces.push(a);
    a += (gaps[i] / turn) * TAU;
  }

  // ---- this stack's beds: the notch's roof, the coast's partings above it, the crown's rim
  const lift = dip(t.cx, t.cz);
  const topY = t.top - 0.5;
  const part: number[] = [2.0];
  const own: Bed[] = [];
  let first = beds.findIndex((b) => b.y + lift > 3.4);
  own.push(beds[Math.max(0, first - 1)]);
  for (; beds[first].y + lift < topY - 0.7; first++) {
    part.push(beds[first].y + lift);
    own.push(beds[first]);
  }
  part.push(topY);
  const NB = own.length;
  // the lowest bed is hard rock whatever the sequence says: it carries the notch's roof
  own[0] = { ...own[0], soft: false, proud: 0.1 };

  // each face's plane, bed by bed: held for a tier, then let in to the tower again
  const plane: Float32Array[] = [];
  for (let i = 0; i < K; i++) {
    const H = new Float32Array(NB);
    let k = 0;
    while (k < NB) {
      // (near the top the tiers are a bed or two: the crown steps in as the tower's does)
      const len = k === 0 ? 2 + Math.floor(rnd(5, i) * 4) : NB - k <= 4 ? 1 + Math.floor(rnd(6, i * 31 + k) * 2) : 3 + Math.floor(rnd(6, i * 31 + k) * 5);
      const h = support(faces[i], k === 0 ? 1.0 : part[k] - 1.2);
      const end = Math.min(NB, k + len);
      // a tier is a little hollow in its middle and ends under a bed that stands out over it
      const cornice = 0.25 + rnd(9, i * 17 + k) * 0.5;
      // and stands out by its own amount, so two tiers meet at a ledge or an overhang even where the tower is upright
      const out = k === 0 ? 0 : Math.pow(rnd(11, i * 23 + k), 2) * 1.1;
      const hollow = rnd(10, i * 19 + k) * GIRTH;
      for (let q = k; q < end; q++) {
        const b = own[q];
        const f = end - k > 1 ? (q - k) / (end - k - 1) : 1;
        H[q] = h + MARGIN + GIRTH + out - hollow * Math.sin(Math.PI * Math.min(1, f * 1.15)) + (q === end - 1 && end - k > 1 ? cornice : 0) +
          b.proud * (b.soft ? 0.4 + 0.6 * rnd(7, i * 131 + q) : 1) + (b.soft ? 0 : (rnd(8, i * 57 + q) - 0.5) * 0.03);
      }
      k = end;
    }
    plane.push(H);
  }
  const core = (theta: number, k: number): number => {
    let r = Infinity;
    for (let i = 0; i < K; i++) {
      const c = Math.cos(theta - faces[i]);
      if (c > 0.12) r = Math.min(r, plane[i][k] / c);
    }
    return r;
  };
  // buttresses: blocks that stand out from a face, from the foot up to a shoulder (and a lower step above it)
  const pads: { phi: number; half: number; to: number; r: Float32Array }[] = [];
  for (let m = 0, n = 3 + Math.floor(rnd(12) * 4); m < n; m++) {
    const phi = rnd(13, m) * TAU;
    // (the first is the stack's shoulder: wide, deep, to about half its height)
    const deep = m === 0 ? 1.8 + rnd(15, m) : 0.7 + Math.pow(rnd(15, m), 1.5) * 1.9;
    const to = Math.max(1, Math.floor(NB * (m === 0 ? 0.4 + 0.3 * rnd(16, m) : 0.2 + 0.65 * rnd(16, m))));
    const r = new Float32Array(NB);
    for (let k = 0; k <= Math.min(NB - 1, to); k++) r[k] = core(phi, k) + deep * (k <= to * 0.55 ? 1 : 0.5);
    pads.push({ phi, half: m === 0 ? 3.5 + rnd(14, m) * 2.5 : 1.6 + rnd(14, m) * 3.4, to, r });
  }
  const body = (theta: number, k: number): number => {
    let r = core(theta, k);
    for (const p of pads) {
      if (k > p.to) continue;
      const d = theta - p.phi;
      const c = Math.cos(d);
      if (c < 0.3) continue;
      const face = p.r[k] / c;
      if (Math.abs(face * Math.sin(d)) < p.half && face > r) r = face;
    }
    return r;
  };

  // ---- columns: equal steps along the lowest bed's outline
  const FINE = 1440;
  const arc = new Float32Array(FINE + 1);
  {
    let px = body(0, 0);
    let pz = 0;
    for (let f = 1; f <= FINE; f++) {
      const th = (f / FINE) * TAU;
      const r = body(th, 0);
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      arc[f] = arc[f - 1] + Math.hypot(x - px, z - pz);
      px = x;
      pz = z;
    }
  }
  const perimeter = arc[FINE];
  const NA = Math.max(48, Math.round(perimeter / COLUMN));
  const theta = new Float32Array(NA);
  for (let j = 0, f = 0; j < NA; j++) {
    const want = (j / NA) * perimeter;
    while (f < FINE - 1 && arc[f + 1] < want) f++;
    theta[j] = ((f + (want - arc[f]) / Math.max(1e-6, arc[f + 1] - arc[f])) / FINE) * TAU;
  }
  const cos = new Float32Array(NA);
  const sin = new Float32Array(NA);
  const rays: Float32Array[] = [];
  // where each column stands on the lowest bed, for noise fixed to the world
  const bx = new Float32Array(NA);
  const bz = new Float32Array(NA);
  for (let j = 0; j < NA; j++) {
    cos[j] = Math.cos(theta[j]);
    sin[j] = Math.sin(theta[j]);
    rays.push(ray(theta[j]));
    const r = body(theta[j], 0);
    bx[j] = t.cx + cos[j] * r;
    bz[j] = t.cz + sin[j] * r;
  }
  const wrap = (j: number): number => ((j % NA) + NA) % NA;
  /** The least radius a vertex of column j may have at height y. */
  const least = (j: number, y: number): number =>
    Math.max(radius(rays[j], y), radius(rays[wrap(j - 1)], y), radius(rays[wrap(j + 1)], y)) + MARGIN;

  // partings as the columns meet them: the dip's change across the stack, and a ripple of their own
  const py: Float32Array[] = [];
  for (let k = 0; k <= NB; k++) {
    const row = new Float32Array(NA);
    for (let j = 0; j < NA; j++) {
      if (k === 0) row[j] = part[0] + (noise2(bx[j] / 9, bz[j] / 9, seed + 3) - 0.5) * 1.5 + (noise2(bx[j] / 2.5, bz[j] / 2.5, seed + 4) - 0.5) * 0.5;
      else if (k === NB) row[j] = part[k] + (noise2(bx[j] / 5, bz[j] / 5, seed + 5) - 0.5) * 0.9;
      else row[j] = part[k] + dip(bx[j], bz[j]) - lift + (noise2(bx[j] / 8 + k * 0.37, bz[j] / 8 - k * 0.21, seed + 9) - 0.5) * 0.8 + (noise2(bx[j] / 2.5 + k * 0.3, bz[j] / 2.5, seed + 10) - 0.5) * 0.22;
      if (k > 0) row[j] = Math.max(row[j], py[k - 1][j] + (k === 1 ? 0.7 : 0.3));
    }
    py.push(row);
  }

  // joints that run on through many beds
  const masters: { j: number; from: number; to: number; deep: number }[] = [];
  for (let m = 0; m < Math.round(perimeter / 11); m++) {
    const from = 1 + Math.floor(rnd(20, m) * NB * 0.7);
    masters.push({ j: Math.floor(rnd(21, m) * NA), from, to: from + 3 + Math.floor(rnd(22, m) * NB * 0.6), deep: 0.22 + rnd(23, m) * 0.3 });
  }

  // ---- each bed's wall: its radius at every column (before the shoulders), and what hollows it
  const notch = new Float32Array(NA);
  for (let j = 0; j < NA; j++) notch[j] = least(j, 1.0);
  for (let pass = 0; pass < 2; pass++) {
    // the notch's back wall, eased along itself (never inward)
    const was = notch.slice();
    for (let j = 0; j < NA; j++) notch[j] = Math.max(was[j], (was[wrap(j - 1)] + was[j] + was[wrap(j + 1)]) / 3);
  }
  const wall: Float32Array[] = [];
  const groove: Float32Array[] = [];
  for (let k = 0; k < NB; k++) {
    const b = own[k];
    const r = new Float32Array(NA);
    const g = new Float32Array(NA);
    const blockLen = 2.4 + rnd(30, k) * 3.8;
    const blockOff = rnd(31, k) * 50;
    for (let j = 0; j < NA; j++) {
      const u = (j / NA) * perimeter + blockOff;
      const block = Math.floor(u / blockLen);
      let v = body(theta[j], k);
      // how proud a bed stands changes along a face: ledges widen and die out
      if (!b.soft) v += (noise2(bx[j] / 7, bz[j] / 7, seed + 40 + Math.floor(k / 3)) - 0.5) * 0.16 + (rnd(32, block * 97 + k) - 0.5) * 0.04;
      // a soft bed's groove and a proud bed's ledge come and go along the wall
      if (b.soft || b.proud > 0.15) v -= smooth(0.35, 0.75, noise2(bx[j] / 6 + k * 1.7, bz[j] / 6, seed + 41)) * b.proud * 0.9;
      // the visor over the notch
      if (k < 2) v = Math.max(v, notch[j] + (0.6 + 1.3 * noise2(bx[j] / 8, bz[j] / 8, seed + 6)) * (k === 0 ? 1 : 0.45));
      // a joint between two blocks
      if (!b.soft && part[k + 1] - part[k] > 1.4 && Math.floor((u - (perimeter / NA)) / blockLen) !== block && rnd(33, block * 53 + k) < 0.28) {
        v -= 0.1;
        g[j] = 0.4;
      }
      for (const m of masters) {
        if (k < m.from || k > m.to) continue;
        const d = wrap(j - m.j);
        if (d === 0) { v -= m.deep; g[j] = 1; }
        else if (d === 1 || d === NA - 1) { v -= m.deep * 0.45; g[j] = Math.max(g[j], 0.5); }
      }
      r[j] = v;
    }
    wall.push(r);
    groove.push(g);
  }

  // ---- rows
  const base = out.pos.length / 3;
  let rows = 0;
  let count = 0;
  const lin = (c: Color, m: number, o: number[]): void => { o[0] = c.r * m; o[1] = c.g * m; o[2] = c.b * m; };
  const tmp = [0, 0, 0];
  const rgb = [0, 0, 0];
  /** One ring of vertices. `join` ties it to the ring before; without it the ring starts a new face (a crisp edge). */
  const ring = (join: boolean, shiftU: number, shiftV: number, at: (j: number) => { r: number; y: number; ao: number; bed: number }, colour: (j: number, y: number, o: number[]) => void): void => {
    for (let j = 0; j < NA; j++) {
      const p = at(j);
      out.pos.push(t.cx + cos[j] * p.r, p.y, t.cz + sin[j] * p.r);
      colour(j, p.y, rgb);
      out.col.push(rgb[0], rgb[1], rgb[2]);
      out.ao.push(p.ao);
      out.bed.push(p.bed);
      out.shift.push(shiftU, shiftV);
    }
    if (join) {
      const a0 = base + (rows - 1) * NA;
      const c0 = base + rows * NA;
      for (let j = 0; j < NA; j++) {
        const j1 = (j + 1) % NA;
        out.index.push(a0 + j, c0 + j, a0 + j1, a0 + j1, c0 + j, c0 + j1);
        count += 2;
      }
    }
    rows++;
  };

  /** The rock's colour at a column and height, before the bed's own tone. */
  const rock = (j: number, y: number, tone: number, soft: boolean, o: number[]): void => {
    const warm = smooth(4, 26, y) * 0.8;
    const blotch = 0.93 + 0.14 * noise2(bx[j] / 9 + y / 14, bz[j] / 9 - y / 11, seed + 60);
    lin(soft ? SOFT : BODY, tone * blotch, o);
    if (!soft) { lin(BODY_WARM, tone * blotch, tmp); for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * warm; }
    // streaks down the wall from the crown, and the crown's brown let down it raggedly
    const under = t.top - y;
    const streak = smooth(0.52, 0.8, noise2(bx[j] / 1.1, bz[j] / 1.1, seed + 61) * 0.6 + noise2(bx[j] / 4, bz[j] / 4, seed + 62) * 0.4);
    const run = streak * (1 - smooth(4, 34, under)) * 0.3;
    for (let c = 0; c < 3; c++) o[c] *= 1 - run;
    const crown = 1 - smooth(0.3, 0.8 + 7 * Math.pow(noise2(bx[j] / 5, bz[j] / 5, seed + 63), 2) + streak * 4, under);
    lin(CROWN_STAIN, tone, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * crown * 0.65;
    // the foot: greyer where the spray reaches, dark and wet in the notch
    const spray = 1 - smooth(2, 5 + 12 * Math.pow(noise2(bx[j] / 9, bz[j] / 9, seed + 64), 1.5), y);
    lin(FOOT, tone * blotch, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * spray * 0.6;
    const wet = 1 - smooth(0.9, 2.6 + noise2(bx[j] / 3, bz[j] / 3, seed + 65), y);
    lin(WET, 1, tmp);
    for (let c = 0; c < 3; c++) o[c] += (tmp[c] - o[c]) * wet * 0.85;
  };

  // the foot: closed underneath, a wall down into the seabed, the notch, its roof
  const floorY = Math.min(-3, hf.minY) - 2;
  const none = { r: 0, y: 0, ao: 0, bed: 0 };
  const wetRock = (j: number, y: number, o: number[]): void => rock(j, y, 0.95, false, o);
  ring(false, 0, 0, () => ({ ...none, y: floorY }), wetRock);
  ring(true, 0, 0, (j) => ({ r: notch[j], y: floorY, ao: 0.55, bed: floorY }), wetRock);
  ring(false, 0.31, 0.17, (j) => ({ r: notch[j], y: floorY, ao: 0.7, bed: floorY }), wetRock);
  ring(true, 0.31, 0.17, (j) => ({ r: notch[j], y: py[0][j] - 1.1, ao: 0.7, bed: -1.1 }), wetRock);
  ring(true, 0.31, 0.17, (j) => ({ r: notch[j] + 0.12, y: py[0][j], ao: 0.5, bed: 0 }), wetRock);
  ring(false, 0.31, 0.17, (j) => ({ r: notch[j] + 0.12, y: py[0][j], ao: 0.5, bed: 0 }), wetRock);

  // the beds
  const radiusAt = (k: number, j: number, y: number, inset: number): number => Math.max(wall[k][j] - inset, least(j, y - 0.45));
  let topInset = 0;
  for (let k = 0; k < NB; k++) {
    const b = own[k];
    const thick = part[k + 1] - part[k];
    const su = rnd(50, k) * 7.13;
    const sv = rnd(51, k) * 5.71;
    const profile = b.soft || thick < 1 ? [[0, 0.03], [0.5, 0], [1, 0.03]] : [[0, 0.02], [0.2, 0], [0.74, 0.01 + rnd(52, k) * 0.02], [1, 0.03 + rnd(53, k) * 0.05]];
    topInset = profile[profile.length - 1][1];
    const lower = k > 0 ? wall[k - 1] : null;
    const upper = k < NB - 1 ? wall[k + 1] : null;
    const at = (j: number, f: number, inset: number): { r: number; y: number; ao: number; bed: number } => {
      const y = py[k][j] + (py[k + 1][j] - py[k][j]) * f;
      const r = radiusAt(k, j, y, inset);
      // a bed cut back between two that stand out sees less sky; so does a joint, a bed's foot on a ledge and
      // its top under an overhang
      const outer = Math.max(lower ? lower[j] : r, upper ? upper[j] : r);
      let ao = 1 - 0.38 * smooth(0.08, 0.8, outer - r) - 0.42 * groove[k][j];
      if (lower && f < 0.3) ao -= 0.22 * smooth(0.08, 0.5, lower[j] - r) * (1 - f / 0.3);
      if (upper && f > 0.7) ao -= 0.3 * smooth(0.05, 0.4, upper[j] - r) * ((f - 0.7) / 0.3);
      if (k === 0) ao = Math.min(ao, 0.6 + 0.4 * f);
      return { r, y, ao: Math.max(0.4, ao), bed: part[k] + thick * f };
    };
    const paint = (j: number, y: number, o: number[]): void => rock(j, y, b.tone * (1 - 0.1 * groove[k][j]), b.soft, o);
    if (k === 0) {
      // the notch's roof, out to the lowest bed
      ring(true, 0.31, 0.17, (j) => ({ ...at(j, 0, profile[0][1]), ao: 0.6 }), wetRock);
    }
    profile.forEach(([f, inset], q) => ring(q > 0, su, sv, (j) => at(j, f, inset), paint));
    if (k < NB - 1) {
      // the tread (or the overhang's soffit) to the next bed
      const next = own[k + 1];
      const nextInset = next.soft || part[k + 2] - part[k + 1] < 1 ? 0.03 : 0.02;
      const ledge = (j: number, y: number, o: number[]): void => rock(j, y, (b.tone + next.tone) * 0.5 * 1.04, false, o);
      ring(false, su + 0.4, sv, (j) => ({ ...at(j, 1, profile[profile.length - 1][1]), ao: 0.9 }), ledge);
      ring(true, su + 0.4, sv, (j) => {
        const y = py[k + 1][j];
        const r = radiusAt(k + 1, j, y, nextInset);
        const here = radiusAt(k, j, y, profile[profile.length - 1][1]);
        return { r, y, ao: r < here ? 0.62 : 0.5, bed: part[k + 1] };
      }, ledge);
    }
  }

  // the crown: rubble and scrub over the tower's own top
  const rim = (j: number): number => radiusAt(NB - 1, j, py[NB][j], topInset);
  const around = (x: number, z: number): number =>
    Math.max(hf.heightAt(x, z), hf.heightAt(x - 0.8, z), hf.heightAt(x + 0.8, z), hf.heightAt(x, z - 0.8), hf.heightAt(x, z + 0.8));
  let mean = 0;
  for (let j = 0; j < NA; j++) mean += rim(j) / NA;
  const rings = Math.max(6, Math.ceil(mean / 0.5));
  const crown = (j: number, y: number, o: number[], f: number): void => {
    const x = t.cx + cos[j] * rim(j) * f;
    const z = t.cz + sin[j] * rim(j) * f;
    const a = noise2(x / 2.2, z / 2.2, seed + 70);
    const b = noise2(x / 1.5, z / 1.5, seed + 71);
    const c = CROWN[0].clone().lerp(CROWN[1], smooth(0.35, 0.65, a)).lerp(CROWN[2], smooth(0.55, 0.9, b) * 0.45);
    lin(c, 0.85 + 0.3 * noise2(x / 5, z / 5, seed + 72), o);
    void y;
  };
  for (let q = 0; q <= rings; q++) {
    const f = 1 - q / rings;
    ring(q > 0, 0.7, 0.3, (j) => {
      const r = rim(j) * f;
      if (q === 0) return { r, y: py[NB][j], ao: 0.85, bed: part[NB] };
      const x = t.cx + cos[j] * r;
      const z = t.cz + sin[j] * r;
      const rubble = noise2(x / 1.6, z / 1.6, seed + 73) * 0.55 + noise2(x / 0.6, z / 0.6, seed + 74) * 0.3;
      const y = Math.max(around(x, z) + MARGIN + 0.1, py[NB][j]) + (0.12 + rubble * 1.2 + 0.9 * Math.pow(noise2(x / 4.5, z / 4.5, seed + 75), 2)) * (1 - Math.pow(f, 4)) + 0.2 * (1 - f * f);
      return { r, y, ao: 0.8 + 0.2 * rubble, bed: part[NB] + 1 };
    }, (j, y, o) => crown(j, y, o, f));
  }
  void count;
}

/** The limestone set from the side by world position, the vertex paint, the hollows. */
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
  /** The three planes' coordinates in metres: two walls (the bed's own slide along them) and the top. */
  const planes = (): N[] => {
    const wp = positionWorld;
    return [vec2(wp.z, wp.y), vec2(wp.x, wp.y), vec2(wp.x, wp.z.negate())];
  };
  const SCALES: [number, number, number][] = [[9, 0.42, 0.9], [31, 0.25, 0.45]]; // metres a repeat covers, contrast, relief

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
    // laminations inside a bed, parallel to its partings; they fade out under a pixel
    const v = attribute('bed', 'float').div(0.34).add(4096);
    const seen = float(1).sub(smoothstep(0.25, 0.7, fwidth(v))).mul(float(1).sub(by));
    const w = max(fwidth(v).mul(1.5), float(0.2));
    const k = smoothstep(float(1).sub(w), float(1), fract(v));
    const lam = mix(hash(floor(v).add(1301)), hash(floor(v).add(1302)), k);
    return attribute('tint', 'vec3').mul(d).mul(mix(float(1), lam.mul(0.3).add(0.85), seen));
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
    return (cameraViewMatrix as N).transformDirection(normalize(n.add(push)));
  });

  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'australia stacks';
  m.colorNode = colour();
  m.normalNode = normal();
  m.roughnessNode = float(0.96);
  m.aoNode = attribute('ao', 'float');
  // The sun reaches less far into a joint or a cut-back bed than the sky does. (The shadow map cannot say so: a
  // joint a third of a metre wide is one of its texels, and its sunward wall would light up on a face in shade.)
  (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => vec3(shadow).mul(smoothstep(0.42, 0.8, attribute('ao', 'float')));
  return m;
}

export async function build(ctx: IslandContext): Promise<void> {
  if (!ctx.heightfield || ctx.query.get('stacks') === '0') return;
  const towers = findTowers(ctx);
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

  const beds = strata();
  const a: Arrays = { pos: [], col: [], ao: [], bed: [], shift: [], index: [] };
  for (const t of towers) buildStack(ctx, t, beds, a);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(a.pos), 3));
  geometry.setAttribute('tint', new BufferAttribute(new Float32Array(a.col), 3));
  geometry.setAttribute('ao', new BufferAttribute(new Float32Array(a.ao), 1));
  geometry.setAttribute('bed', new BufferAttribute(new Float32Array(a.bed), 1));
  geometry.setAttribute('shift', new BufferAttribute(new Float32Array(a.shift), 2));
  geometry.setIndex(new BufferAttribute(new Uint32Array(a.index), 1));
  geometry.computeVertexNormals();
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
