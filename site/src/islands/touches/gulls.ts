// Gulls: a few birds riding the updraft along an island's windward cliffs (round six, the touches; Jack, October 9, asked for birds overhead as a small detail, and set a limit: never so many that they strain the rendering). Shared by the islands that
// have them; each passes its own numbers (the species, where its cliffs are, the wind, how many).
//
// THE BIRD. One procedural gull at its true size (GULL_PLAN, at the yellow-legged gull's 1.42 m span; a species scales
// it by its span): a lathed body with the head raised and the bill, a square white tail, and two wings each in two
// parts jointed at the wrist (the arm, the secondaries' trailing edge white; the hand swept back, its trailing edge cut
// into the primaries' points), drawn top and bottom with the species' colours per vertex (the mantle grey above, the
// black wingtips with their white mirrors, white below with the dark tips showing through). About 600 triangles.
//
// HOW IT FLIES. A gull at a cliff in an onshore wind slope-soars: it hangs in the band of rising air in front of and a
// little above the brink, beats back and forth along it turning into the wind at each end (so its track is a long
// figure-eight lying along the cliff), now and then goes out over the water and comes back, and flaps only where the
// lift does not hold it: climbing, and out past the lift band (Pennycuick 2008, Modelling the Flying Bird, ch. 11 on
// slope soaring; gulls along sea cliffs, Wilson 1975 Auk 92). So each bird's path is built here once, on the CPU, from
// the island's ground: the brink is found along the coast the island names (where the ground's profile across it bends
// over most sharply), each bird is given a stretch of it and a loop (a lemniscate along the brink, with harmonics, one
// pass out to sea), the loop is lifted clear of the ground (`ctx.heightAt`, and any obstacle such as a lighthouse) and
// kept inside the slab with room to spare, then flown at a ground speed that is the bird's air speed plus some of the
// wind's along its heading (about 7.5 m/s into the wind to 12.5 down it; a gull's cruising air speed is 10 to 11 m/s,
// Pennycuick 1987, J. Exp. Biol. 128). Its bank is the turn's own (tan of the bank = lateral acceleration over g, kept
// under 55 degrees), with small corrections; its flapping is where it climbs, where it is out past the lift, and in
// short bursts. All of it is baked into a float texture, two rows per bird (position and bank; heading and flap), one
// loop of 1024 samples, so the vertex shader plays it back from the clock: a held clock shows the same moment, and
// nothing is sent to the GPU but the clock's one uniform.
//
// THE WINGBEAT in the vertex shader from the bird's own numbers: about 3 beats a second for a gull of this size
// (herring gull, 1.4 m: 2.9 to 3.3 Hz, Pennycuick 1990, J. Exp. Biol. 150; the brief's 3 to 4), the arm's stroke about
// 40 degrees either side of its glide, the hand lagging it and swept back and bent on the upstroke; in the glide the
// arm a little raised and the hand a little dropped (the gull's crooked wing), each wing with its own small
// corrections.
//
// HOW IT IS DRAWN. One plain mesh of an instanced geometry (the crowd's way, holy-cities/probe-crowd.ts: the vertex
// stage places each instance itself), lit as the island lights its other parts: the standard material under the
// island's sun, its fill and its dome (environment), its haze, and the cliffs' shadows on it; it casts none. It is in
// the scene from the build, so the reveal's unseen frame makes its pipeline (engine.ts compileAll). Outside the slab
// nothing of it is drawn (the mask), though the paths are kept inside.
//
// Switches: ?gulls=off leaves them out; ?gulls=<n> sets how many fly.
//
// Species (sources in SOURCES.md): the yellow-legged gull, Larus michahellis (Cap de Formentor): 52 to 68 cm, span 120
// to 155 cm; white, a mid-grey mantle (Kodak grey 4 to 6), black wingtips with white mirrors, a yellow bill with a red
// gonys spot, yellow legs (Olsen & Larsson, Gulls of Europe, Asia and North America, 2004). The silver gull,
// Chroicocephalus novaehollandiae (the Victorian coast): 40 to 45 cm, span 91 to 96 cm; a pale grey mantle, black tips
// with white mirrors, red bill and legs (Menkhorst et al., The Australian Bird Guide, 2017).
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cos, cross, float, floor, fract, ivec2, max, mix, mod, normalLocal, normalize, positionLocal, positionWorld,
  sign, sin, smoothstep, step, textureLoad, uniform, vec2, vec3,
} from 'three/tsl';
import type { IslandContext } from '../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface GullSpecies {
  name: string;
  /** wingspan, metres */
  span: number;
  /** linear albedos */
  white: [number, number, number];
  mantle: [number, number, number];
  tips: [number, number, number];
  bill: [number, number, number];
  gonys: [number, number, number];
  /** beats a second in flapping flight */
  beatHz: number;
  /** cruising air speed, m/s */
  airspeed: number;
}

/** Larus michahellis (the brief; Olsen & Larsson 2004): span 1.42 m; the mantle a mid grey (sRGB about 130 135 142). */
export const YELLOW_LEGGED: GullSpecies = {
  name: 'yellow-legged gull', span: 1.42,
  white: [0.8, 0.8, 0.79], mantle: [0.21, 0.225, 0.245], tips: [0.028, 0.028, 0.03],
  bill: [0.78, 0.55, 0.05], gonys: [0.62, 0.05, 0.03], beatHz: 3.1, airspeed: 10,
};
/** Chroicocephalus novaehollandiae (Menkhorst et al. 2017): span 0.93 m; the mantle a pale grey (sRGB about 175 182 190). */
export const SILVER: GullSpecies = {
  name: 'silver gull', span: 0.93,
  white: [0.8, 0.8, 0.79], mantle: [0.43, 0.46, 0.5], tips: [0.028, 0.028, 0.03],
  bill: [0.6, 0.06, 0.04], gonys: [0.6, 0.06, 0.04], beatHz: 3.8, airspeed: 9,
};

export interface GullsOptions {
  species: GullSpecies;
  /** how many fly (?gulls=<n> overrides) */
  count: number;
  /** the windward coast, world metres: a line roughly along its brink, and the direction from the land out to sea
   *  across it (horizontal, unit) */
  coast: { from: [number, number]; to: [number, number]; seaward: [number, number] };
  /** the wind: the horizontal direction it blows toward (unit) and its speed, m/s */
  wind: { toward: [number, number]; speed: number };
  /** what the birds keep clear of besides the ground: a column of radius r up to top (a lighthouse) */
  obstacles?: { x: number; z: number; r: number; top: number }[];
  /** one bird's beat is centred on the nearest brink to this point (over the lighthouse) */
  over?: [number, number];
  seed?: number;
}

export interface Gulls {
  object: THREE.Object3D;
  /** the birds' paths, for the lab: each bird's period (s) and its loop's world points every second */
  paths: { period: number; duty: number; maxBank: number; points: [number, number, number][] }[];
  /** world position of bird i at time t (CPU, for placing a camera on one) */
  at(i: number, t: number): [number, number, number];
  /** the lab's own clock for the birds (a strip stepped by hand while the island is paused); null gives it back */
  hold(t: number | null): void;
  /** bird i at time t: where, its heading (unit), its bank (radians) and how hard it flaps (0 to 1) */
  state(i: number, t: number): { p: [number, number, number]; f: [number, number, number]; bank: number; flap: number };
}

// ---------------------------------------------------------------------------------------------------------------------
// the bird's form, metres at the 1.42 m span (+z forward, +y up, x across; the shoulder at |x| 0.05)

/** body stations: z, half-width, half-height, centre height */
const BODY: [number, number, number, number][] = [
  [-0.215, 0.012, 0.01, 0.012],
  [-0.17, 0.034, 0.03, 0.008],
  [-0.11, 0.056, 0.05, 0.0],
  [-0.03, 0.068, 0.064, -0.006],
  [0.05, 0.066, 0.062, -0.002],
  [0.12, 0.05, 0.05, 0.012],
  [0.165, 0.038, 0.042, 0.03],
  [0.205, 0.037, 0.041, 0.038],
  [0.24, 0.026, 0.03, 0.036],
  [0.258, 0.011, 0.017, 0.032],
  [0.3, 0.0035, 0.0075, 0.024],
];
const BILL_FROM = 0.252;
/** wing stations: |x|, leading edge z, trailing edge z (the hand's trailing edge cut into the primaries' points) */
const WING: [number, number, number][] = [
  [0.045, 0.085, -0.125],
  [0.12, 0.092, -0.12],
  [0.2, 0.092, -0.115],
  [0.27, 0.085, -0.11],
  [0.34, 0.072, -0.108],
  [0.4, 0.05, -0.13],
  [0.46, 0.026, -0.152],
  [0.51, 0.002, -0.138],
  [0.555, -0.022, -0.172],
  [0.6, -0.048, -0.158],
  [0.635, -0.072, -0.186],
  [0.665, -0.095, -0.172],
  [0.69, -0.12, -0.19],
  [0.71, -0.152, -0.166],
];
const CHORD = [0, 0.2, 0.55, 0.85, 1];
const SHAPE = [0, 1, 0.75, 0.35, 0];
const SHOULDER: [number, number] = [0.05, 0.02];
const WRIST: [number, number] = [0.34, 0.06];

function gullGeometry(sp: GullSpecies): THREE.BufferGeometry {
  const k = sp.span / 1.42;
  const pos: number[] = [], col: number[] = [], part: number[] = [], idx: number[] = [];
  const out: number[] = []; // intended outward normal per triangle's first vertex (for winding)
  const vert = (x: number, y: number, z: number, c: [number, number, number], p: number) => {
    pos.push(x * k, y * k, z * k);
    col.push(...c);
    part.push(p);
    return pos.length / 3 - 1;
  };
  const tri = (a: number, b: number, c: number, o: [number, number, number]) => {
    idx.push(a, b, c);
    out.push(...o);
  };
  // the body: a lathe of 8 sides
  const SIDES = 8;
  const rings: number[][] = [];
  for (const [z, rx, ry, yc] of BODY) {
    const ring: number[] = [];
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let c = sp.white;
      if (z >= BILL_FROM) c = z > 0.276 && z < 0.292 && sa < -0.2 ? sp.gonys : sp.bill;
      else if (sa > 0.4 && z > -0.13 && z < 0.1) c = sp.mantle;
      ring.push(vert(rx * ca, yc + ry * sa, z, c, 0));
    }
    rings.push(ring);
  }
  for (let r = 0; r + 1 < rings.length; r++) {
    const zm = (BODY[r][0] + BODY[r + 1][0]) / 2, ym = (BODY[r][3] + BODY[r + 1][3]) / 2;
    for (let j = 0; j < SIDES; j++) {
      const a = rings[r][j], b = rings[r][(j + 1) % SIDES], c = rings[r + 1][j], d = rings[r + 1][(j + 1) % SIDES];
      const am = ((j + 0.5) / SIDES) * Math.PI * 2;
      const o: [number, number, number] = [Math.cos(am), Math.sin(am), 0];
      void zm; void ym;
      tri(a, b, d, o);
      tri(a, d, c, o);
    }
  }
  {
    const [z0, , , y0] = BODY[0], [z1, , , y1] = BODY[BODY.length - 1];
    const tail = vert(0, y0, z0 - 0.01, sp.white, 0), tip = vert(0, y1 - 0.002, z1 + 0.008, sp.bill, 0);
    for (let j = 0; j < SIDES; j++) {
      tri(rings[0][j], rings[0][(j + 1) % SIDES], tail, [0, 0, -1]);
      const L = rings[rings.length - 1];
      tri(L[j], L[(j + 1) % SIDES], tip, [0, 0, 1]);
    }
  }
  // the tail: a square fan, top and bottom
  {
    const T: [number, number, number][] = [[-0.042, 0.016, -0.16], [0.042, 0.016, -0.16], [0.068, 0.006, -0.33], [-0.068, 0.006, -0.33]];
    for (const [s, dy] of [[1, 0.003], [-1, -0.003]] as const) {
      const v = T.map(([x, y, z]) => vert(x, y + dy, z, sp.white, 2));
      tri(v[0], v[1], v[2], [0, s, 0]);
      tri(v[0], v[2], v[3], [0, s, 0]);
    }
  }
  // the wings
  for (const side of [1, -1]) {
    for (const top of [true, false]) {
      const grid: number[][] = [];
      for (const [x, le, te] of WING) {
        const row: number[] = [];
        const th = 0.024 * Math.max(0, 1 - x / 0.78) + 0.003;
        CHORD.forEach((c, ci) => {
          const z = le + (te - le) * c;
          const y = SHOULDER[1] + (top ? th : -0.35 * th) * SHAPE[ci];
          let colr: [number, number, number];
          if (top) {
            colr = sp.mantle;
            if (x <= 0.46 && c >= 0.99) colr = sp.white; // the secondaries' and inner primaries' white tips
            if (x >= 0.53 || (x >= 0.5 && c >= 0.5)) colr = sp.tips;
            if ((x >= 0.66 && x < 0.705 && c > 0.1 && c < 0.6) || (x >= 0.62 && x < 0.65 && c > 0.45 && c < 0.6)) colr = sp.white; // mirrors
          } else {
            colr = x <= 0.36 ? sp.white : mix3(sp.white, sp.mantle, 0.35);
            if (x >= 0.58 && c > 0.15) colr = sp.tips;
            if (x >= 0.66 && x < 0.705 && c > 0.1 && c < 0.6) colr = sp.white;
          }
          row.push(vert(side * x, y, z, colr, 1));
        });
        grid.push(row);
      }
      const o: [number, number, number] = [0, top ? 1 : -1, 0];
      for (let i = 0; i + 1 < grid.length; i++) {
        for (let c = 0; c + 1 < CHORD.length; c++) {
          tri(grid[i][c], grid[i + 1][c], grid[i + 1][c + 1], o);
          tri(grid[i][c], grid[i + 1][c + 1], grid[i][c + 1], o);
        }
      }
    }
  }
  // winding: every triangle faces the way it was meant to (outward)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    const ax = pos[b * 3] - pos[a * 3], ay = pos[b * 3 + 1] - pos[a * 3 + 1], az = pos[b * 3 + 2] - pos[a * 3 + 2];
    const bx = pos[c * 3] - pos[a * 3], by = pos[c * 3 + 1] - pos[a * 3 + 1], bz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (nx * out[t] + ny * out[t + 1] + nz * out[t + 2] < 0) { idx[t + 1] = c; idx[t + 2] = b; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------------------------------------------------------------
// the paths

/** samples in one loop */
const S = 1024;
const G = 9.81;

interface Station { x: number; z: number; y: number; nx: number; nz: number; s: number; room: number }

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The brink along the coast: at stations every 8 m on the island's line, the ground's profile across it from 150 m
 *  out to 250 m in, and the point where it bends over most sharply (the most negative second difference over 12 m),
 *  above 15 m; smoothed along the coast. */
function findBrink(ctx: IslandContext, coast: GullsOptions['coast']): Station[] {
  const [fx, fz] = coast.from, [tx, tz] = coast.to;
  const [sx, sz] = coast.seaward;
  const len = Math.hypot(tx - fx, tz - fz);
  const n = Math.max(2, Math.round(len / 8));
  const hx = ctx.slab.width / 2, hz = ctx.slab.depth / 2;
  const inside = (x: number, z: number, m: number) => Math.abs(x) < hx - m && Math.abs(z) < hz - m;
  const raw: { o: number; y: number; px: number; pz: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const px = fx + ((tx - fx) * i) / n, pz = fz + ((tz - fz) * i) / n;
    const h = (o: number) => ctx.heightAt(px - sx * o, pz - sz * o); // o: metres inland of the line
    let shore = NaN;
    for (let o = -150; o <= 250; o += 2) if (inside(px - sx * o, pz - sz * o, 1) && h(o) > 0.5) { shore = o; break; }
    if (Number.isNaN(shore)) continue;
    let best = 0, bo = NaN;
    for (let o = shore; o <= shore + 160; o += 2) {
      const y = h(o);
      if (y < 15) continue;
      const c = h(o + 12) - 2 * y + h(o - 12);
      if (c < best) { best = c; bo = o; }
    }
    if (!Number.isNaN(bo)) raw.push({ o: bo, y: h(bo), px, pz });
  }
  // smoothed: the median of five, then the mean of nine
  const med = raw.map((_, i) => {
    const w = raw.slice(Math.max(0, i - 2), i + 3);
    const os = w.map((r) => r.o).sort((a, b) => a - b), ys = w.map((r) => r.y).sort((a, b) => a - b);
    return { o: os[os.length >> 1], y: ys[ys.length >> 1] };
  });
  const st: Station[] = raw.map((r, i) => {
    const w = med.slice(Math.max(0, i - 4), i + 5);
    const o = w.reduce((a, b) => a + b.o, 0) / w.length, y = w.reduce((a, b) => a + b.y, 0) / w.length;
    return { x: r.px - sx * o, z: r.pz - sz * o, y, nx: 0, nz: 0, s: 0, room: 0 };
  });
  for (let i = 0; i < st.length; i++) {
    const a = st[Math.max(0, i - 1)], b = st[Math.min(st.length - 1, i + 1)];
    let ex = b.x - a.x, ez = b.z - a.z;
    const l = Math.hypot(ex, ez) || 1;
    ex /= l; ez /= l;
    // the seaward normal: across the tangent, on the sea's side
    let nx = -ez, nz = ex;
    if (nx * sx + nz * sz < 0) { nx = -nx; nz = -nz; }
    st[i].nx = nx; st[i].nz = nz;
    if (i > 0) st[i].s = st[i - 1].s + Math.hypot(st[i].x - st[i - 1].x, st[i].z - st[i - 1].z);
    let room = 0;
    while (room < 400 && inside(st[i].x + nx * room, st[i].z + nz * room, 14)) room += 2;
    st[i].room = room;
  }
  return st;
}

function stationAt(st: Station[], s: number) {
  const last = st[st.length - 1];
  if (s <= 0) return st[0];
  if (s >= last.s) return last;
  let lo = 0, hi = st.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (st[m].s <= s) lo = m; else hi = m;
  }
  const a = st[lo], b = st[hi], t = (s - a.s) / Math.max(1e-6, b.s - a.s);
  const L = (p: number, q: number) => p + (q - p) * t;
  const nx = L(a.nx, b.nx), nz = L(a.nz, b.nz), nl = Math.hypot(nx, nz) || 1;
  return { x: L(a.x, b.x), z: L(a.z, b.z), y: L(a.y, b.y), nx: nx / nl, nz: nz / nl, s, room: L(a.room, b.room) };
}

interface Loop { period: number; A: Float32Array; B: Float32Array; /** the share of the loop spent flapping */ duty: number; /** radians */ maxBank: number }

/** One bird's loop, flown and sampled at S even steps of its period. */
function flyLoop(ctx: IslandContext, st: Station[], o: GullsOptions, rand: () => number, sc: number, over: [number, number] | null): Loop {
  const smax = st[st.length - 1].s;
  const at0 = stationAt(st, sc);
  // The beat along the brink (A), the lobes across it (B), and one pass out to sea (E). A lemniscate's lobes turn on a
  // radius of about A^2 / 8B, so B is held under A^2 / 190 to keep every turn wider than about 24 m (a gull soaring at
  // 10 m/s banks 25 to 45 degrees: a radius of 10 to 20 m at the tightest). The bird over an obstacle instead rings
  // round over it, a circle along the brink whose landward side passes over it.
  const ring = over !== null;
  const A = ring ? 36 + rand() * 10 : Math.min(60 + rand() * 70, (Math.min(sc, smax - sc) - 15) / 1.15);
  const A2 = ring ? 0 : A * (0.04 + rand() * 0.06), p1 = rand() * 6.28;
  const B = ring ? 34 : Math.min(22 + rand() * 22, (A * A) / 190);
  const dOver = over ? (over[0] - at0.x) * at0.nx + (over[1] - at0.z) * at0.nz : 0;
  const d0 = ring ? dOver + B : 14 + rand() * 26;
  const h0 = ring ? 48 : 4 + rand() * 30;
  const C = 5 + rand() * 9, p3 = rand() * 6.28, C2 = 2 + rand() * 3, p4 = rand() * 6.28;
  // the pass out: an oval loop E out from the beat and 2Wp along it, flown over 0.9 rad of the loop's parameter, kept
  // inside the sea's room off this stretch of brink
  const E = Math.max(25, Math.min(50 + rand() * 70, at0.room - Math.max(d0, 0) - B - 45));
  const uE = rand() * 6.28, Wp = E * (0.36 + rand() * 0.12), turn = rand() < 0.5 ? 1 : -1;
  const pass = (u: number) => {
    const x = (((u - uE) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    if (Math.abs(x) >= 0.45) return [0, 0];
    const th = Math.PI * 2 * smoothstep01(-0.45, 0.45, x);
    return [turn * Wp * Math.sin(th), (1 - Math.cos(th)) / 2];
  };
  const NU = 4096;
  const P = new Float64Array(NU * 3);
  /** how far into its pass out to sea the bird is (0 at the cliff .. 1 at the pass's farthest) */
  const dOut = new Float64Array(NU);
  const obstacles = o.obstacles ?? [];
  const need = new Float64Array(NU);
  for (let i = 0; i < NU; i++) {
    const u = (i / NU) * Math.PI * 2;
    const [ps, out] = pass(u);
    const s = Math.min(smax - 5, Math.max(5, sc + A * Math.sin(u) + A2 * Math.sin(3 * u + p1) + ps));
    const b = stationAt(st, s);
    let d = d0 + B * (ring ? Math.cos(u) : Math.sin(2 * u)) + E * out;
    // (kept off the slab's edge: the room out to sea, less 25 m, as a soft minimum)
    const lim = b.room - 25;
    if (d > lim - 15) d = lim - 15 * Math.exp(-(d - (lim - 15)) / 15);
    const h = h0 + C * Math.sin(2 * u + p3) + C2 * Math.sin(5 * u + p4) - 0.12 * E * out;
    const x = b.x + b.nx * d, z = b.z + b.nz * d;
    P[i * 3] = x; P[i * 3 + 1] = b.y + h; P[i * 3 + 2] = z;
    dOut[i] = out;
    // clear of the ground (more over the land than over the face and the sea), and of the obstacles
    const g = ctx.heightAt(x, z);
    let n = g > 0.5 ? g + (d < 0 ? 9 : 6) : 4;
    for (const ob of obstacles) {
      const r = Math.hypot(x - ob.x, z - ob.z);
      const k = 1 - Math.min(1, Math.max(0, (r - ob.r - 6) / 16));
      n = Math.max(n, n + (ob.top + 9 - n) * k * k * (3 - 2 * k));
    }
    need[i] = n;
  }
  // lift the loop over what it must clear, smoothly: raise, then smooth, four times over
  const y = new Float64Array(NU);
  for (let i = 0; i < NU; i++) y[i] = Math.max(P[i * 3 + 1], need[i]);
  const tmp = new Float64Array(NU);
  for (let pass = 0; pass < 6; pass++) {
    const R = 40;
    let acc = 0;
    for (let j = -R; j <= R; j++) acc += y[(j + NU) % NU];
    for (let i = 0; i < NU; i++) {
      tmp[i] = acc / (2 * R + 1);
      acc += y[(i + R + 1) % NU] - y[(i - R + NU) % NU];
    }
    for (let i = 0; i < NU; i++) y[i] = Math.max(tmp[i], need[i]);
  }
  for (let i = 0; i < NU; i++) P[i * 3 + 1] = y[i];
  // fly it: ground speed by heading against the wind; time at each point
  const [wx, wz] = o.wind.toward;
  const air = o.species.airspeed * (0.95 + rand() * 0.1);
  const tAt = new Float64Array(NU + 1);
  for (let i = 0; i < NU; i++) {
    const j = (i + 1) % NU;
    const dx = P[j * 3] - P[i * 3], dy = P[j * 3 + 1] - P[i * 3 + 1], dz = P[j * 3 + 2] - P[i * 3 + 2];
    const ds = Math.hypot(dx, dy, dz);
    const hl = Math.hypot(dx, dz) || 1;
    const along = (dx * wx + dz * wz) / hl;
    const v = Math.max(6.5, Math.min(13.5, air + 0.3 * o.wind.speed * along - 2.5 * (dy / Math.max(ds, 1e-6))));
    tAt[i + 1] = tAt[i] + ds / v;
  }
  const period = tAt[NU];
  // sampled evenly in time
  const Q = new Float64Array(S * 3), D = new Float64Array(S);
  let k = 0;
  for (let n = 0; n < S; n++) {
    const t = (n / S) * period;
    while (k < NU - 1 && tAt[k + 1] < t) k++;
    const w = (t - tAt[k]) / Math.max(1e-9, tAt[k + 1] - tAt[k]);
    const j = (k + 1) % NU;
    for (let c = 0; c < 3; c++) Q[n * 3 + c] = P[k * 3 + c] + (P[j * 3 + c] - P[k * 3 + c]) * w;
    D[n] = dOut[k] + (dOut[j] - dOut[k]) * w;
  }
  const dt = period / S;
  const at = (n: number, c: number) => Q[(((n % S) + S) % S) * 3 + c];
  const bank = new Float64Array(S), flap = new Float64Array(S), F = new Float64Array(S * 3);
  // bursts of flapping: one to three a loop, each 0.8 to 2 s
  const bursts: [number, number][] = [];
  const nb = 1 + Math.floor(rand() * 3);
  for (let b = 0; b < nb; b++) bursts.push([rand() * period, 0.8 + rand() * 1.2]);
  const cn = rand() * 6.28;
  for (let n = 0; n < S; n++) {
    const vx = (at(n + 1, 0) - at(n - 1, 0)) / (2 * dt), vy = (at(n + 1, 1) - at(n - 1, 1)) / (2 * dt), vz = (at(n + 1, 2) - at(n - 1, 2)) / (2 * dt);
    const H = 6; // the turn's acceleration over a wider step (the sampled path is linear between its points)
    const ax = (at(n + H, 0) - 2 * at(n, 0) + at(n - H, 0)) / (H * H * dt * dt);
    const az = (at(n + H, 2) - 2 * at(n, 2) + at(n - H, 2)) / (H * H * dt * dt);
    const vh = Math.hypot(vx, vz) || 1;
    // right of the heading: (forward x up)
    const rx = -vz / vh, rz = vx / vh;
    const lat = ax * rx + az * rz;
    const t = n * dt;
    bank[n] = Math.max(-0.96, Math.min(0.96, Math.atan(lat / G))) + 0.05 * Math.sin(t * 0.9 + cn) + 0.03 * Math.sin(t * 2.3 + 2 * cn);
    const vl = Math.hypot(vx, vy, vz) || 1;
    let fy = vy / vl;
    fy = Math.max(-0.35, Math.min(0.35, fy));
    const fl = Math.hypot(vx / vl, fy, vz / vl) || 1;
    F[n * 3] = vx / vl / fl; F[n * 3 + 1] = fy / fl; F[n * 3 + 2] = vz / vl / fl;
    // out on the pass, where the cliff's lift does not reach, and climbing there; in the lift band the updraft carries
    // the climb (2 to 4 m/s up in front of a cliff in a wind of 8: Pennycuick 2008, ch. 11), so little flapping there
    const out = smoothstep01(0.35, 0.75, D[n]);
    // (out there it flap-glides: a few beats, a glide of as long)
    const spell = smoothstep01(-0.35, 0.15, Math.sin((t * Math.PI * 2) / 3.4 + cn));
    let f = Math.max(0.9 * out * spell, smoothstep01(2.5, 3.6, vy) * (0.3 + 0.7 * smoothstep01(0.1, 0.3, D[n])));
    for (const [b0, len] of bursts) {
      const dtb = ((t - b0) % period + period) % period;
      if (dtb < len) f = Math.max(f, 1);
    }
    flap[n] = f;
  }
  // smoothed: the bank over 0.5 s, the flap's onset over 0.3 s
  const smooth = (a: Float64Array, sec: number) => {
    const R = Math.max(1, Math.round(sec / dt / 2));
    const o2 = new Float64Array(S);
    for (let n = 0; n < S; n++) {
      let s = 0;
      for (let j = -R; j <= R; j++) s += a[(n + j + S) % S];
      o2[n] = s / (2 * R + 1);
    }
    return o2;
  };
  const bk = smooth(smooth(bank, 0.5), 0.5), fp = smooth(flap, 0.3);
  const Atex = new Float32Array(S * 4), Btex = new Float32Array(S * 4);
  for (let n = 0; n < S; n++) {
    Atex[n * 4] = Q[n * 3]; Atex[n * 4 + 1] = Q[n * 3 + 1]; Atex[n * 4 + 2] = Q[n * 3 + 2]; Atex[n * 4 + 3] = bk[n];
    Btex[n * 4] = F[n * 3]; Btex[n * 4 + 1] = F[n * 3 + 1]; Btex[n * 4 + 2] = F[n * 3 + 2]; Btex[n * 4 + 3] = Math.min(1, fp[n]);
  }
  let duty = 0;
  for (let n = 0; n < S; n++) duty += Atex.length && Btex[n * 4 + 3] > 0.5 ? 1 / S : 0;
  let maxBank = 0;
  for (let n = 0; n < S; n++) maxBank = Math.max(maxBank, Math.abs(bk[n]));
  return { period, A: Atex, B: Btex, duty, maxBank };
}
const smoothstep01 = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------------------------------------------------

/** The gulls of an island, or null with ?gulls=off. Call from the island's build: the mesh goes into ctx.world there,
 *  so the reveal compiles it. */
export function createGulls(ctx: IslandContext, o: GullsOptions): Gulls | null {
  const q = ctx.query;
  const sw = q.get('gulls');
  if (sw === 'off' || sw === '0') return null;
  const count = sw && Number.isFinite(Number(sw)) ? Math.max(1, Math.min(24, Math.round(Number(sw)))) : o.count;
  const st = findBrink(ctx, o.coast);
  if (st.length < 4) {
    console.warn('gulls: no brink found along the coast given');
    return null;
  }
  const rand = rng(o.seed ?? 1663);
  const smax = st[st.length - 1].s;
  // the birds' stretches: spread along the coast, one over the obstacle's brink
  let overS = -1;
  if (o.over) {
    let best = Infinity;
    for (const s of st) {
      const d = Math.hypot(s.x - o.over[0], s.z - o.over[1]);
      if (d < best) { best = d; overS = s.s; }
    }
  }
  const loops: Loop[] = [];
  for (let i = 0; i < count; i++) {
    const isOver = i === 0 && overS >= 0;
    const lo = 75, hi = smax - 75;
    let sc = isOver ? overS : lo + ((i + 0.3 + rand() * 0.4) / count) * (hi - lo);
    sc = Math.min(hi, Math.max(lo, sc));
    loops.push(flyLoop(ctx, st, o, rand, sc, isOver ? o.over! : null));
  }
  const data = new Float32Array(S * 4 * 2 * count);
  loops.forEach((l, i) => {
    data.set(l.A, (2 * i) * S * 4);
    data.set(l.B, (2 * i + 1) * S * 4);
  });
  const tex = new THREE.DataTexture(data, S, 2 * count, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  ctx.onDispose(() => tex.dispose());

  // ---- the mesh
  const base = gullGeometry(o.species);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const name of Object.keys(base.attributes)) geo.setAttribute(name, base.attributes[name]);
  const bird = new Float32Array(count * 4), bird2 = new Float32Array(count * 4);
  loops.forEach((l, i) => {
    bird.set([i, l.period, rand() * l.period, o.species.beatHz * (0.93 + rand() * 0.14)], i * 4);
    bird2.set([rand() * 6.283, rand() * 6.283, 0, 0], i * 4);
  });
  geo.setAttribute('aBird', new THREE.InstancedBufferAttribute(bird, 4));
  geo.setAttribute('aBird2', new THREE.InstancedBufferAttribute(bird2, 4));
  geo.instanceCount = count;

  const uTime = uniform(0);
  const k = o.species.span / 1.42;
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  mat.colorNode = (attribute('aColor', 'vec3') as N).toVarying();
  {
    const hx = ctx.slab.width / 2, hz = ctx.slab.depth / 2;
    mat.maskNode = abs(positionWorld.x).lessThan(hx).and(abs(positionWorld.z).lessThan(hz));
  }
  const place = Fn(() => {
    const b = attribute('aBird', 'vec4') as N, b2 = attribute('aBird2', 'vec4') as N;
    const row = b.x.mul(2);
    const tt = (uTime as N).add(b.z).toVar();
    const f = fract(tt.div(b.y)).mul(S).toVar();
    const i0 = floor(f), w = f.sub(i0), i1 = mod(i0.add(1), S);
    const at = (i: N, r: N) => textureLoad(tex, ivec2(vec2(i.add(0.25), r.add(0.25)))) as N;
    const A = (mix(at(i0, row), at(i1, row), w) as N).toVar() as N;
    const B = (mix(at(i0, row.add(1)), at(i1, row.add(1)), w) as N).toVar() as N;
    const Fw = (normalize(B.xyz) as N).toVar() as N;
    const bank = A.w, flap = B.w;
    // the body's frame: forward, the banked up, and across (the model's +x: up x forward)
    const R = (normalize(cross(Fw, vec3(0, 1, 0))) as N).toVar() as N;
    const U = cross(R, Fw) as N;
    const cb = cos(bank), sb = sin(bank);
    const U2 = U.mul(cb).add(R.mul(sb)).toVar() as N;
    const X = (cross(U2, Fw) as N).toVar() as N;

    // the wing: the arm about the shoulder, the hand about the wrist (swept back, then bent), by the beat
    const p = positionLocal.toVar(), nl = normalLocal.toVar();
    const isWing = step(0.5, attribute('aPart', 'float') as N).mul(step(attribute('aPart', 'float') as N, 1.5));
    const sg = sign(p.x);
    const ax = abs(p.x).div(k), py = p.y.div(k), pz = p.z.div(k);
    const ph = tt.mul(b.w).mul(Math.PI * 2).add(b2.x).toVar();
    const sp = sin(ph), cp = cos(ph);
    const corr = sin(tt.mul(sg.mul(0.35).add(1.1)).add(b2.y)).mul(0.05).mul(float(1).sub(flap));
    const th1 = float(0.1).add(corr).add(flap.mul(0.72).mul(sp));
    const th2 = float(-0.17).mul(float(1).sub(flap)).add(flap.mul(0.45).mul(sin(ph.sub(0.9))));
    const sweep = float(0.08).add(flap.mul(0.5).mul(max(cp, 0)));
    const hand = smoothstep(WRIST[0] - 0.004, WRIST[0] + 0.004, ax);
    // (u, v, z): outward from the wrist, up, forward
    const hu = ax.sub(WRIST[0]), hz0 = pz.sub(WRIST[1]);
    const cs = cos(sweep), ss = sin(sweep);
    const su = hu.mul(cs).add(hz0.mul(ss)), sz = hu.negate().mul(ss).add(hz0.mul(cs));
    const vv = py.sub(SHOULDER[1]);
    const c2 = cos(th2), s2 = sin(th2);
    const bu = su.mul(c2).sub(vv.mul(s2)), bv = su.mul(s2).add(vv.mul(c2));
    const u1 = mix(ax.sub(SHOULDER[0]), bu.add(WRIST[0] - SHOULDER[0]), hand);
    const v1 = mix(vv, bv, hand);
    const z1 = mix(pz, sz.add(WRIST[1]), hand);
    const c1 = cos(th1), s1 = sin(th1);
    const u3 = u1.mul(c1).sub(v1.mul(s1)), v3 = u1.mul(s1).add(v1.mul(c1));
    const wingP = vec3(sg.mul(u3.add(SHOULDER[0])), v3.add(SHOULDER[1]), z1).mul(k);
    // the normal through the same turns
    const nu = sg.mul(nl.x), nv = nl.y, nz = nl.z;
    const snu = nu.mul(cs).add(nz.mul(ss)), snz = nu.negate().mul(ss).add(nz.mul(cs));
    const bnu = snu.mul(c2).sub(nv.mul(s2)), bnv = snu.mul(s2).add(nv.mul(c2));
    const nu1 = mix(nu, bnu, hand), nv1 = mix(nv, bnv, hand), nz1 = mix(nz, snz, hand);
    const nu3 = nu1.mul(c1).sub(nv1.mul(s1)), nv3 = nu1.mul(s1).add(nv1.mul(c1));
    const wingN = vec3(sg.mul(nu3), nv3, nz1);
    const lp = mix(p, wingP, isWing), ln = normalize(mix(nl, wingN, isWing));
    // (the body rides a little against the stroke)
    const bob = flap.mul(0.012).mul(sp).negate().mul(k);
    positionLocal.assign(A.xyz.add(X.mul(lp.x)).add(U2.mul(lp.y.add(bob))).add(Fw.mul(lp.z)));
    normalLocal.assign(X.mul(ln.x).add(U2.mul(ln.y)).add(Fw.mul(ln.z)));
  }, 'void');
  {
    const m = mat as unknown as { setupPosition: (builder: unknown) => unknown };
    const setup = m.setupPosition.bind(mat);
    m.setupPosition = (builder: unknown) => {
      place();
      return setup(builder);
    };
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `gulls (${o.species.name})`;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.afterWater;
  ctx.world.add(mesh);
  ctx.onDispose(() => { geo.dispose(); base.dispose(); mat.dispose(); });

  const held = q.has('t') ? Number(q.get('t')) : null;
  let lab: number | null = null;
  ctx.onFrame((_dt, t) => {
    const now = lab ?? held ?? t;
    if (uTime.value !== now) uTime.value = now;
  });

  const at = (i: number, t: number): [number, number, number] => {
    const l = loops[i], t0 = bird[i * 4 + 2];
    const f = ((((t + t0) / l.period) % 1) + 1) % 1 * S;
    const i0 = Math.floor(f), w = f - i0, i1 = (i0 + 1) % S;
    return [0, 1, 2].map((c) => l.A[i0 * 4 + c] + (l.A[i1 * 4 + c] - l.A[i0 * 4 + c]) * w) as [number, number, number];
  };
  const gulls: Gulls = {
    object: mesh,
    paths: loops.map((l, i) => ({ period: l.period, duty: l.duty, maxBank: l.maxBank, points: Array.from({ length: Math.ceil(l.period) }, (_, s) => at(i, s - bird[i * 4 + 2])) })),
    at,
    state(i, t) {
      const l = loops[i], t0 = bird[i * 4 + 2];
      const f = ((((t + t0) / l.period) % 1) + 1) % 1 * S;
      const i0 = Math.floor(f), w = f - i0, i1 = (i0 + 1) % S;
      const L = (a: Float32Array, c: number) => a[i0 * 4 + c] + (a[i1 * 4 + c] - a[i0 * 4 + c]) * w;
      return { p: [L(l.A, 0), L(l.A, 1), L(l.A, 2)], f: [L(l.B, 0), L(l.B, 1), L(l.B, 2)], bank: L(l.A, 3), flap: L(l.B, 3) };
    },
    hold(t) {
      lab = t;
      ctx.requestFrame();
    },
  };
  // (for the lab and the checks: where each bird is)
  (globalThis as any).__gulls = Object.assign(Object.create(gulls), { camera: ctx.camera });
  return gulls;
}
