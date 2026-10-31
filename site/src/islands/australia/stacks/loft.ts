// One sea stack as a closed mesh lofted in horizontal rings, from the survey's outline and his photograph.
//
// How a stack is made (stacks.ts calls loftStack for each; the head of stacks.ts says what is measured):
//   1. The plan at each height is the bake's surveyed outline (stacks.json: the VCDEM 2021 stack as sculpted, 96
//      bearings at a dozen heights), smoothed over 3 m of height so the sculpt's tiers are gone, and cut into a few
//      flat faces whose corners wander up the stack and jump at the beds, so no stack is turned on a lathe.
//   2. What the rock does to it, from the bands read off his cover (bands.json) and the openly licensed close-ups
//      (looked at for form only): the lower half wider than the upper, the marker ledge standing proud at its height,
//      the waist notch where the soft beds are, plates and notches, a flared grey foot, the wave-cut notch at the
//      waterline (B's cave at its right foot), the red-brown cap rounded off; every bed a little proud or a little
//      back of its neighbours; vertical joints; corners broken off and blocks left hanging over the scar; the faces
//      leaning. Each comes and goes round the stack (noise along its girth), never a tread all round.
//   3. The fit: from his solved camera, every ring's leftmost and rightmost points are moved across his line of sight
//      (the ring shifted and its two halves stretched) until they land on his silhouette at the row they project to;
//      four passes, because a point's row depends on its depth. What no photograph of ours sees (the seaward side)
//      keeps the survey's outline: modelled, not measured.
//   4. The bake's core stays inside: no point comes nearer the heightfield's tower than 0.5 m (the water sees the
//      core, not this mesh). Where the core stands outside his silhouette, the core wins and the miss is reported.
//   5. The foot: a narrow wet bench just above the bake's mid-tide ledge, then a skirt into the seabed; the top is
//      the crown closed in rings, rubble on it.
// Rings every 0.25 m, columns about every 0.35 m of girth (closer at corners): detail to about 0.3 m in the geometry;
// finer than that is the material's.
import type { IslandContext } from '../../types';
import type { PhotoCamera } from './camera';

export interface Surveyed { key: string; x: number; z: number; top_m: number; reach_m: number; core_from_m: number; core_top_m: number; levels_m: number[]; outline_m: number[][] }
export interface Band { band: string; bottom: number; top: number; form: string }
export interface PhotoRows { v0: number; left: (number | null)[]; right: (number | null)[] }
export interface StackInput {
  name: string;
  s: Surveyed;
  bearings: number;
  /** World y of the top. */
  top: number;
  photo?: PhotoRows;
  bands: Band[];
  /** Lowest ring the photograph is fitted from (his foot is in the foam under it). */
  fitFrom?: number;
  /** A low rock the bake left as heightfield (a stack's annex, a lobe of its foot, a reef): the mesh hugs the
   *  heightfield's own shape a little outside it, broken into blocks, wet; no beds read off a photograph. */
  hug?: boolean;
  /** The foot's skin runs out over the bake's ground until the ground falls under this (world y). Default -0.25. */
  stopAt?: number;
  /** Rings and columns this many times further apart (a rock out of his frame, a low rock). Default 1. */
  coarse?: number;
  /** A sea cave at the foot, centred where his photograph shows it (photo u), its half-width and height in metres. */
  cave?: { u: number; halfWidth: number; height: number };
}

/** What the generator writes: everything of all the stacks in one buffer set. */
export interface Arrays {
  pos: number[];
  nor: number[];
  tint: number[];
  /** ao (sky), sun (self-shadow), wet, bed coordinate (integers at the partings) */
  shade: number[];
  /** pitted, cap (clay), weed, stain */
  mark: number[];
  index: number[];
}

export interface LoftResult {
  name: string;
  box: [number, number, number, number, number, number];
  /** Silhouette misses from his vantage, px at 3200: [y, left, right, 1 if the core pushed the ring] for each fitted ring. */
  residual: [number, number, number, number][];
  /** Where green clumps may sit: x, y, z, and the room (m) there. */
  green: number[];
  vertices: number;
  triangles: number;
  /** Rings whose silhouette the core pushed out, and by how much (px). */
  coreMiss: number;
  /** The foot's outer edge (x, z pairs): what the stack covers of the bake's ground. */
  foot: number[];
}

const TAU = Math.PI * 2;
/** Metres between rings and between columns along the girth, for his four stacks (a modelled rock takes `coarse`). */
const DY = 0.28;
const COL = 0.42;
const MARGIN = 0.5;
/** The steps a ledge takes between joints (m): his lips step up or down a few tenths where a joint crosses them. */
const LIFTS = [-0.56, -0.28, 0, 0, 0.28];

// ---------------------------------------------------------------- noise
const h3 = (a: number, b: number, c: number): number => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const fade = (t: number): number => t * t * (3 - 2 * t);
export const noise2 = (x: number, y: number, s: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = fade(x - i);
  const v = fade(y - j);
  const a = h3(i, j, s) + (h3(i + 1, j, s) - h3(i, j, s)) * u;
  const b = h3(i, j + 1, s) + (h3(i + 1, j + 1, s) - h3(i, j + 1, s)) * u;
  return a + (b - a) * v;
};
export const noise3 = (x: number, y: number, z: number, s: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = fade(x - i);
  const v = fade(y - j);
  const w = fade(z - k);
  const c = (a: number, b: number, d: number): number => h3(i + a + 7919 * (k + d), j + b, s);
  const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * u;
  const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * u;
  const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * u;
  const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
};
export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Boulders a `cell` across: 1 at a boulder's middle, falling to 0 at its rim (one minus the nearest jittered point's
 *  distance over the cell, a Worley F1), so a surface pushed out by it is a heap of rounded stones. */
const boulders = (x: number, y: number, z: number, cell: number, s: number): number => {
  const fx = x / cell;
  const fy = y / cell;
  const fz = z / cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const iz = Math.floor(fz);
  let best = 9;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      for (let c = -1; c <= 1; c++) {
        const px = ix + a + h3(ix + a, iy + b, (iz + c) * 7 + s);
        const py = iy + b + h3(iy + b, iz + c, (ix + a) * 7 + s + 1);
        const pz = iz + c + h3(iz + c, ix + a, (iy + b) * 7 + s + 2);
        best = Math.min(best, Math.hypot(fx - px, fy - py, fz - pz));
      }
    }
  }
  return Math.max(0, 1 - best / 0.85);
};

/** A seeded hash for a stack. */
export function seedOf(key: string): number {
  let seed = 101;
  for (let i = 0; i < key.length; i++) seed = (Math.imul(seed, 31) + key.charCodeAt(i)) & 0xffff;
  return seed;
}

// ---------------------------------------------------------------- colours (sRGB as albedo; linearised on use)
// From his cover at the solved camera (colours.json, bands.json: a grey lower half, a yellow upper half, the
// red-brown cap, the dark wet foot), set as albedos so the faces come out near his values under this light.
const SRGB = (h: number): [number, number, number] => {
  const c = [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255);
  return c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
};
// Calibrated against his cover at the solved camera under the island's sky dome: band by band on B and C (the render
// warped to his pixels, medians over the same pixels) for their ratios to each other and their hues, then set
// absolutely by tools/page-checks/exposure.mjs on patches of B's lit and shaded faces and C's front at exposure 1.5
// (an albedo gain of 1.77, 1.93, 1.82 in linear light over the ratios), then each band's median against his once
// more in the same frame (blue held: his blue at 600 to 800 m is partly the air's). The cap a pale pinkish brown,
// the foot a dark wet grey.
const PAL = {
  yellow: SRGB(0xc3ab7e),
  yellowPale: SRGB(0xc1ac7e),
  marker: SRGB(0x947b5d),
  pitted: SRGB(0xc3a87d),
  grey: SRGB(0x9d9a89),
  greyCream: SRGB(0xb6ad93),
  plates: SRGB(0xaf986a),
  cap: SRGB(0x7d7466),
  capDark: SRGB(0x544e45),
  // (D's boulder heap: his 85,79,76 to 105,95,83 on the crown facing him, in the shade of the afternoon sun)
  capD: SRGB(0xab9682),
  wet: SRGB(0x373b40),
  weed: SRGB(0x46482c),
  lichen: SRGB(0x746a53),
  hug: SRGB(0x908a79),
  foot: SRGB(0x62645f),
};

type Kind = 'ledge' | 'wider' | 'notch' | 'plates' | 'overhang' | 'flare' | 'recess' | 'cap' | 'foot';
interface Feature { kind: Kind; y0: number; y1: number; amp: number; come: Float32Array; n?: number; lift?: Float32Array }
interface Cut { s0: number; hw: number; y0: number; y1: number; depth: number; v: boolean }

/** The colour band at a height: which named bed of the stack's table, and the default sequence for a stack without one. */
function bandColour(bands: Band[], y: number, top: number): { c: [number, number, number]; pitted: number; cap: number } {
  for (const b of bands) {
    if (y >= b.bottom - 0.01 && y <= b.top + 0.01) {
      const n = b.band;
      if (/cap/.test(n)) return { c: PAL.cap, pitted: 0, cap: 1 };
      if (/marker/.test(n)) return { c: PAL.marker, pitted: 0.2, cap: 0 };
      if (/pitted|burrowed/.test(n)) return { c: PAL.pitted, pitted: 1, cap: 0 };
      if (/plates/.test(n)) return { c: PAL.plates, pitted: 0.1, cap: 0 };
      if (/cream/.test(n)) return { c: PAL.greyCream, pitted: 0.15, cap: 0 };
      // (B's and A's lowest band: lit grey rock in his cover (colours.json: B's grey lower 94,92,87 down to the
      // swash), dark only where the swash wets it (the wet term below) and in B's cave; round three, stacks3)
      if (/^wet foot/.test(n)) return { c: PAL.grey, pitted: 0.45, cap: 0 };
      if (/grey|foot/.test(n)) return { c: PAL.grey, pitted: 0.25, cap: 0 };
      if (/upper/.test(n)) return { c: PAL.yellowPale, pitted: 0, cap: 0 };
      return { c: PAL.yellow, pitted: 0.05, cap: 0 };
    }
  }
  // D (his near rock, 14 m): pale above a dark wet foot, a dark crust on its rounded crown
  if (top < 16) return y > top - 4.5 ? { c: PAL.cap, pitted: 0, cap: 1 } : y < 2.4 ? { c: PAL.foot, pitted: 0.35, cap: 0 } : { c: PAL.greyCream, pitted: 0.3, cap: 0 };
  // the coast's sequence, for a stack whose beds were not read (the modelled ones)
  if (y > top - 3.2) return { c: PAL.cap, pitted: 0, cap: 1 };
  if (y > 20.5) return { c: PAL.yellow, pitted: 0.05, cap: 0 };
  if (y > 19.6) return { c: PAL.marker, pitted: 0.2, cap: 0 };
  if (y > 15.5) return { c: PAL.pitted, pitted: 1, cap: 0 };
  if (y > 8.5) return { c: PAL.greyCream, pitted: 0.15, cap: 0 };
  return { c: PAL.grey, pitted: 0.25, cap: 0 };
}

export function loftStack(ctx: IslandContext, cam: PhotoCamera | null, inp: StackInput, sunDir: [number, number, number], out: Arrays): LoftResult {
  const hf = ctx.heightfield!;
  const S = inp.s;
  const seed = seedOf(S.key);
  const rnd = (a: number, b = 0): number => h3(a, b, seed);
  const cx0 = S.x;
  const cz0 = S.z;
  const top = inp.top;
  const small = top < 16;

  // ---------------------------------------------------------------- the survey's outline, smoothed
  const NB = inp.bearings;
  const L = S.levels_m;
  const NLV = L.length;
  const rawAt = (b: number, y: number): number => {
    const o = S.outline_m;
    if (y <= L[0]) return o[0][b];
    if (y >= L[NLV - 1]) return o[NLV - 1][b];
    let i = 0;
    while (L[i + 1] < y) i++;
    const t = (y - L[i]) / (L[i + 1] - L[i]);
    return o[i][b] + (o[i + 1][b] - o[i][b]) * t;
  };
  const TY = 0.5;
  const NTY = Math.ceil((top + 3) / TY) + 1;
  const table = new Float64Array(NTY * NB);
  const W5 = [1, 2, 3, 2, 1];
  for (let ty = 0; ty < NTY; ty++) {
    // (the foot is not the survey's: under 3 m its skirt is the bake's, and the foot is drawn below)
    const y = Math.max(3, ty * TY);
    for (let b = 0; b < NB; b++) {
      let acc = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let db = -2; db <= 2; db++) acc += W5[dy + 2] * W5[db + 2] * rawAt((b + db + NB) % NB, Math.max(3, y + dy * 0.75));
      }
      table[ty * NB + b] = Math.max(0.8, acc / 81);
    }
  }
  const outline = (theta: number, y: number): number => {
    const tb = ((((theta / TAU) * NB) % NB) + NB) % NB;
    const b0 = Math.floor(tb);
    const b1 = (b0 + 1) % NB;
    const fb = tb - b0;
    const ty = Math.min(NTY - 1.001, Math.max(0, y / TY));
    const t0 = Math.floor(ty);
    const ft = ty - t0;
    const a = table[t0 * NB + b0] + (table[t0 * NB + b1] - table[t0 * NB + b0]) * fb;
    const c = table[(t0 + 1) * NB + b0] + (table[(t0 + 1) * NB + b1] - table[(t0 + 1) * NB + b0]) * fb;
    return a + (c - a) * ft;
  };

  // ---------------------------------------------------------------- columns: equal steps along the girth, closer at corners
  const yRef = Math.min(8, Math.max(3, top * 0.35));
  const FINE = 1440;
  const arc = new Float64Array(FINE + 1);
  let perimeter = 0;
  {
    let px = outline(0, yRef);
    let pz = 0;
    let heading = NaN;
    for (let f = 1; f <= FINE; f++) {
      const th = (f / FINE) * TAU;
      const r = outline(th, yRef);
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      const d = Math.atan2(z - pz, x - px);
      let turned = 0;
      if (!Number.isNaN(heading)) {
        turned = Math.abs(d - heading);
        turned = Math.min(turned, TAU - turned);
      }
      heading = d;
      const step = Math.hypot(x - px, z - pz);
      perimeter += step;
      arc[f] = arc[f - 1] + step / (COL * (inp.coarse ?? 1)) + turned / (0.2 * (inp.coarse ?? 1));
      px = x;
      pz = z;
    }
  }
  const NA = Math.max(72, Math.round(arc[FINE]));
  const theta = new Float64Array(NA);
  for (let j = 0, f = 0; j < NA; j++) {
    const want = (j / NA) * arc[FINE];
    while (f < FINE - 1 && arc[f + 1] < want) f++;
    theta[j] = ((f + (want - arc[f]) / Math.max(1e-9, arc[f + 1] - arc[f])) / FINE) * TAU;
  }
  const cosT = new Float64Array(NA);
  const sinT = new Float64Array(NA);
  const girth = new Float64Array(NA); // metres along the girth at yRef
  const bx = new Float64Array(NA);
  const bz = new Float64Array(NA);
  for (let j = 0; j < NA; j++) {
    cosT[j] = Math.cos(theta[j]);
    sinT[j] = Math.sin(theta[j]);
    const r = outline(theta[j], yRef);
    bx[j] = cx0 + r * cosT[j];
    bz[j] = cz0 + r * sinT[j];
    if (j > 0) girth[j] = girth[j - 1] + Math.hypot(bx[j] - bx[j - 1], bz[j] - bz[j - 1]);
  }
  const P = girth[NA - 1] + Math.hypot(bx[0] - bx[NA - 1], bz[0] - bz[NA - 1]);
  /** Smooth noise round the girth, 0..1, about `lambda` metres a swing; periodic. */
  const around = (j: number, lambda: number, salt: number): number => {
    const R = P / (TAU * lambda);
    const a = (girth[j] / P) * TAU;
    return noise2(R * Math.cos(a) + 31.7, R * Math.sin(a) - 17.3, seed + salt);
  };
  const aroundArr = (lambda: number, salt: number): Float32Array => {
    const a = new Float32Array(NA);
    for (let j = 0; j < NA; j++) a[j] = around(j, lambda, salt);
    return a;
  };
  const gap = (a: number, b: number): number => {
    const d = Math.abs(a - b) % P;
    return Math.min(d, P - d);
  };

  // ---------------------------------------------------------------- the faces: a few, with corners that wander and jump
  const K = Math.max(small ? 5 : 6, Math.min(16, Math.round(perimeter / 8.5)));
  const corner0 = new Float64Array(K);
  for (let i = 0; i < K; i++) corner0[i] = ((i + 0.5 + (rnd(200, i) - 0.5) * 0.6) / K) * TAU;
  const breaks: number[] = [];
  for (const b of inp.bands) breaks.push(b.bottom, b.top);
  for (let y = 6 + rnd(201) * 4; y < top - 2; y += 6 + rnd(202, Math.round(y)) * 5) breaks.push(y);
  breaks.sort((a, b) => a - b);
  const jump = breaks.map((_, bi) => Float64Array.from({ length: K }, (_, i) => (rnd(210 + bi, i) < 0.45 ? (rnd(230 + bi, i) - 0.5) * 0.3 : 0)));
  const cornerAt = (i: number, y: number): number => {
    let a = corner0[i] + 0.04 * Math.sin(y / 6.3 + 2.1 * i);
    let acc = 0;
    for (let bi = 0; bi < breaks.length; bi++) acc += jump[bi][i] * smooth(breaks[bi] - 0.03, breaks[bi] + 0.03, y);
    a += Math.max(-0.14, Math.min(0.14, acc));
    return a;
  };
  /** The faceted plan radius on column j at height y (the corners for this height in `cs`). */
  const cx = new Float64Array(K);
  const cz = new Float64Array(K);
  const ca = new Float64Array(K);
  const setCorners = (y: number): void => {
    for (let i = 0; i < K; i++) {
      const a = cornerAt(i, y);
      const r = outline(a, y);
      ca[i] = ((a % TAU) + TAU) % TAU;
      cx[i] = r * Math.cos(a);
      cz[i] = r * Math.sin(a);
    }
  };
  const faceted = (j: number, y: number): number => {
    const th = theta[j];
    // corners are sorted by their base bearing; find the segment that contains th
    let a = K - 1;
    for (let q = 0; q < K; q++) {
      const q1 = (q + 1) % K;
      let lo = ca[q];
      let hi = ca[q1];
      if (hi < lo) hi += TAU;
      let t = th;
      if (t < lo) t += TAU;
      if (t >= lo && t <= hi) { a = q; break; }
    }
    const b = (a + 1) % K;
    const ex = cx[b] - cx[a];
    const ez = cz[b] - cz[a];
    const dx = cosT[j];
    const dz = sinT[j];
    const den = dx * ez - dz * ex;
    const r = Math.abs(den) < 1e-9 ? outline(th, y) : (cx[a] * ez - cz[a] * ex) / den;
    const o = outline(th, y);
    return r > 0 && r < o * 1.5 ? r : o;
  };

  // ---------------------------------------------------------------- what the rock does, from the band table
  const feats: Feature[] = [];
  // (round three, stacks3b: a ledge is not a tread round the whole girth. His beds come and go: a lip runs part way
  // round and dies into the face, steps up or down a few tenths at a joint, and is broken where blocks fell. So each
  // ledge is cut along the girth into stretches of 3 to 9 m, each at its own step of LIFTS, the lip's reach varies
  // at a metre or two and drops out in gaps, and it is present on about half the girth)
  const segAt = (salt: number): Float32Array => {
    const lift = new Float32Array(NA);
    const marks: number[] = [];
    for (let s0 = rnd(700, salt) * 4; s0 < P; s0 += 3 + 6 * rnd(701, salt + marks.length)) marks.push(s0);
    for (let j = 0; j < NA; j++) {
      let k = 0;
      while (k < marks.length && marks[k] <= girth[j]) k++;
      const q = Math.floor(rnd(702 + k, salt) * LIFTS.length);
      lift[j] = k === 0 || k === marks.length ? LIFTS[Math.floor(rnd(702, salt) * LIFTS.length)] : LIFTS[q];
    }
    return lift;
  };
  const add = (kind: Kind, y0: number, y1: number, amp: number, presence: number, lambda: number, salt: number, n?: number): void => {
    const a = aroundArr(lambda, salt);
    const come = new Float32Array(NA);
    const ledge = kind === 'ledge';
    // present on about `presence` of the girth, fading in and out (a ledge over a metre or so, its reach broken)
    const p = ledge ? Math.min(presence, 0.55) : presence;
    const w = ledge ? 0.06 : 0.12;
    const fine = ledge ? aroundArr(1.6, salt + 50) : null;
    for (let j = 0; j < NA; j++) {
      come[j] = smooth(1 - p - w, 1 - p + w, a[j]) * (0.65 + 0.35 * a[j]);
      if (fine) come[j] *= smooth(0.18, 0.3, fine[j]) * (0.55 + 0.45 * fine[j]);
    }
    // (the step under the marker, where the lower body stands wider than the tower, steps with its ledge: the same
    // stretches, the ledge being added just before it with the salt one less)
    feats.push({ kind, y0, y1, amp, come, n, lift: small ? undefined : ledge ? segAt(salt) : kind === 'wider' ? segAt(salt - 1) : undefined });
  };
  let marker = -1;
  // (D's crown in his cover: a dark brown heap of boulders over its top third, 4.5 m; the tall stacks' caps 3.2 m)
  let capFrom = top - (small ? 4.5 : 3.2);
  let footTop = 3.2;
  for (const b of inp.bands) {
    const n = b.band;
    const salt = 300 + feats.length * 7;
    if (/marker/.test(n)) {
      marker = b.top;
      add('ledge', b.bottom, b.top, 0.7, 0.7, 7, salt);
      add('wider', -2, b.bottom, 1.1, 0.75, 9, salt + 1);
    } else if (/notched/.test(n)) add('notch', b.bottom, b.top, 1.5, 0.75, 8, salt);
    else if (/middle block/.test(n)) add('notch', b.bottom, b.top, 0.9, 0.7, 6, salt);
    else if (/plates/.test(n)) add('plates', b.bottom, b.top, 0.45, 0.75, 6, salt, Math.max(3, Math.round((b.top - b.bottom) / 0.9)));
    else if (/overhang bed/.test(n)) {
      add('ledge', b.bottom, b.top, 0.6, 0.6, 5, salt);
      add('overhang', b.top, b.top + 2.6, 0.6, 0.55, 6, salt + 1);
    } else if (/cap/.test(n)) capFrom = b.bottom;
    else if (/dark-streaked/.test(n)) add('ledge', b.bottom, b.bottom + 0.9, 0.55, 0.65, 7, salt);
    else if (/upper yellow$/.test(n)) add('ledge', b.bottom, b.bottom + 0.7, 0.6, 0.6, 8, salt);
    else if (/upper yellow tower/.test(n)) add('overhang', b.bottom, b.bottom + 1.6, 0.5, 0.5, 6, salt);
    else if (/^grey lower$/.test(n)) add('flare', b.bottom, b.top, 1.0, 0.8, 10, salt);
    else if (/pitted|burrowed/.test(n)) add('recess', b.bottom, b.top, 0.25, 0.7, 5, salt);
    else if (/foot/.test(n)) footTop = Math.min(4.5, Math.max(2.6, b.top * 0.55));
  }
  if (!inp.bands.length && !small && top > 22) {
    marker = 20.3;
    add('ledge', 19.7, 20.3, 0.7, 0.65, 7, 390);
    add('wider', -2, 19.7, 0.9, 0.7, 9, 391);
    add('notch', 21.5, 27, 1.0, 0.6, 7, 392);
  }
  if (!inp.bands.length && small) add('ledge', 0.55 * top, 0.55 * top + 0.6, 0.4, 0.5, 5, 393);
  add('cap', capFrom, top + 1, small ? 1.3 : 1.8, 0.85, 7, 394);
  add('foot', 0.3, footTop, small ? 0.5 : 2.0, 0.8, 6, 395);
  // (D is broader at its base, one lumpy rock)
  if (small && !inp.hug) add('flare', 0.3, 0.45 * top, 1.4, 0.9, 10, 396);

  // vertical joints, and the scars where blocks fell (corners broken off, a block left hanging over each)
  const cuts: Cut[] = [];
  const nJ = small ? 1 : Math.max(2, Math.round(P / 14));
  for (let m = 0; m < nJ; m++) {
    const y0 = (small ? 0.2 : 0.25 + 0.35 * rnd(400, m)) * top;
    cuts.push({ s0: rnd(401, m) * P, hw: 0.25 + 0.35 * rnd(402, m), y0, y1: Math.min(top + 1, y0 + (0.25 + 0.4 * rnd(403, m)) * top), depth: (small ? 0.35 : 1) * (0.3 + 0.6 * rnd(404, m)), v: true });
  }
  const nS = (small ? 2 : 3) + Math.round(P / 40);
  for (let m = 0; m < nS; m++) {
    // near a corner most of the time
    const ci = Math.floor(rnd(410, m) * K);
    const nearCorner = rnd(411, m) < 0.7;
    const s0 = nearCorner ? (((corner0[ci] / TAU) * P + (rnd(412, m) - 0.5) * 3) % P + P) % P : rnd(413, m) * P;
    const y0 = 2.5 + rnd(414, m) * Math.max(1, top - 6);
    const tall = 1.6 + rnd(415, m) * (small ? 3 : 6);
    cuts.push({ s0, hw: 0.9 + rnd(416, m) * (small ? 1.5 : 2.6), y0, y1: Math.min(top - 0.5, y0 + tall), depth: (0.5 + rnd(417, m) * 1.4) * (!small && rnd(418, m) < 0.2 ? -0.6 : 1), v: false });
  }
  // B's cave at its right foot (bands.json: 'cave mouth about 11 m wide, 5-7 m high at the right foot'): on the face
  // toward the lookout, right of its middle
  let cave: { s0: number; hw: number; h: number; depth: number } | null = null;
  if (cam && inp.cave) {
    // the column that faces him where his photograph shows the cave's middle (colours.json: B's notch interior)
    const o3 = new Float64Array(3);
    cam.project(cx0, 3, cz0, o3);
    const mid = o3[2];
    let best = 0;
    let bd = Infinity;
    for (let j = 0; j < NA; j++) {
      cam.project(bx[j], 3, bz[j], o3);
      if (o3[2] > mid) continue;
      const d = Math.abs(o3[0] - inp.cave.u);
      if (d < bd) { bd = d; best = j; }
    }
    cave = { s0: girth[best], hw: inp.cave.halfWidth, h: inp.cave.height, depth: 6 };
  }

  // the beds: each a little proud or a little back of its neighbours, the measured band edges among them
  const bedY: number[] = [0.2];
  {
    const forced = inp.bands.flatMap((b) => [b.bottom, b.top]).filter((y) => y > 0.6 && y < top - 0.3).sort((a, b) => a - b);
    let y = 0.2;
    let fi = 0;
    while (y < top + 1) {
      let t = 0.75 + 1.25 * rnd(500, bedY.length);
      while (fi < forced.length && forced[fi] <= y + 0.3) fi++;
      if (fi < forced.length && forced[fi] < y + t + 0.3) { t = forced[fi] - y; fi++; }
      y += Math.max(0.35, t);
      bedY.push(y);
    }
  }
  const NBED = bedY.length;
  const bedOff: Float32Array[] = [];
  for (let i = 0; i < NBED; i++) {
    // most beds sit flush; a few stand a little proud or a little back, and only along part of the girth
    const a = aroundArr(4 + 3 * rnd(510, i), 520 + i);
    // (seen from his 600 m a step of a tenth of a metre at every bed reads as stripes: most beds are flush)
    // (D, one lumpy rock: its beds barely step at all; its form is its blocks')
    const marked = (rnd(512, i) < 0.3 ? 1 : 0.15) * (small ? 0.3 : 1);
    const base = (rnd(511, i) - 0.5) * 0.12 * marked;
    const o = new Float32Array(NA);
    for (let j = 0; j < NA; j++) o[j] = (base + (a[j] - 0.5) * 0.06 * marked) * (0.3 + 0.7 * smooth(0.35, 0.65, a[j]));
    bedOff.push(o);
  }
  const lean = aroundArr(12, 600);
  const capIn = aroundArr(6, 601);
  const footAmp = aroundArr(5, 602);
  const footH = aroundArr(7, 603);
  const yMid = top * 0.5;

  const dr = (j: number, y: number, bedI: number): number => {
    let d = 0;
    // the beds
    const y0 = bedY[bedI];
    const y1 = bedY[Math.min(NBED - 1, bedI + 1)];
    const lo = bedOff[bedI][j];
    const hiO = bedOff[Math.min(NBED - 1, bedI + 1)][j];
    d += lo + (hiO - lo) * smooth(y1 - 0.2, y1 + 0.2, y);
    void y0;
    for (const f of feats) {
      const L = f.lift ? f.lift[j] : 0;
      const fy0 = f.y0 + L;
      const fy1 = f.y1 + L;
      if (y < fy0 - 0.2 || y > fy1 + 0.2) continue;
      const c = f.come[j];
      const t = (y - fy0) / Math.max(0.01, fy1 - fy0);
      const edge = smooth(fy0 - 0.03, fy0 + 0.03, y) * (1 - smooth(fy1 - 0.03, fy1 + 0.03, y));
      switch (f.kind) {
        case 'ledge': {
          // a lip about 0.3 m thick at the bed's top, the softer bed under it cut back (a dark line under the lip)
          const lip = smooth(fy1 - 0.36, fy1 - 0.3, y);
          d += f.amp * c * edge * (lip - 0.55 * (1 - lip));
          break;
        }
        case 'wider': d += f.amp * c * (1 - smooth(f.y1 - 0.03, f.y1 + 0.03, y)); break;
        case 'notch': d -= f.amp * c * Math.pow(Math.max(0, Math.sin(Math.PI * clamp01(t))), 0.6); break;
        case 'plates': {
          const n = f.n ?? 4;
          // a hard plate in the lower part of each period, a soft bed cut back over it
          const u = clamp01(t) * n;
          const k = u - Math.floor(u);
          const hard = smooth(0.0, 0.06, k) * (1 - smooth(0.38, 0.46, k));
          d += edge * c * f.amp * (hard - 0.75 * (1 - hard));
          break;
        }
        case 'overhang': d += f.amp * c * smooth(f.y0 - 0.03, f.y0 + 0.03, y) * (1 - smooth(f.y1 - 1.2, f.y1, y)); break;
        case 'flare': d += f.amp * c * Math.pow(clamp01(1 - t), 2) * edge; break;
        case 'recess': d -= f.amp * c * edge; break;
        case 'cap': d -= (0.4 + capIn[j] * f.amp) * Math.pow(clamp01(t * 1.15), 2.2); break;
        case 'foot': {
          const yt = f.y1 * (0.75 + 0.5 * footH[j]);
          const tt = (y - f.y0) / Math.max(0.5, yt - f.y0);
          if (tt > 0 && tt < 1) d -= f.amp * (0.35 + 0.65 * footAmp[j]) * Math.pow(Math.sin(Math.PI * Math.pow(tt, 0.8)), 0.7);
          break;
        }
      }
    }
    for (const k of cuts) {
      if (y < k.y0 - 0.3 || y > k.y1 + 0.3) continue;
      const g = gap(girth[j], k.s0);
      if (g > k.hw + 0.3) continue;
      if (k.v) {
        const taper = smooth(k.y0, k.y0 + 1.5, y) * (1 - smooth(k.y1 - 1.5, k.y1, y));
        d -= k.depth * Math.pow(clamp01(1 - g / k.hw), 1.4) * taper;
      } else {
        const inS = 1 - smooth(k.hw - 0.25, k.hw + 0.05, g);
        const inY = smooth(k.y0 - 0.05, k.y0 + 0.2, y) * (1 - smooth(k.y1 - 0.2, k.y1 + 0.05, y));
        // the scar's back is a fresh face, a little uneven
        d -= k.depth * inS * inY * (0.85 + 0.3 * noise2(girth[j] / 1.1, y / 0.9, seed + 77));
      }
    }
    if (cave) {
      const g = gap(girth[j], cave.s0);
      if (g < cave.hw) {
        const u = g / cave.hw;
        const roof = cave.h * Math.sqrt(Math.max(0, 1 - u * u)) * (0.85 + 0.3 * noise2(girth[j] / 2, 1, seed + 78));
        if (y < roof) d -= cave.depth * Math.pow(1 - u * u, 0.6) * smooth(roof, roof - 1.2, y) * smooth(-0.3, 0.6, y);
      }
    }
    // vertical flutes: grooves a few tenths of a metre deep down the faces, a metre or so across, every few metres,
    // each running over a few beds (his cover and 05, 06: the faces are fluted and jointed, not turned)
    if (!inp.hug && y > 1.5 && y < capFrom) {
      const fl = Math.abs(noise2(girth[j] / 2.6, y / 9, seed + 81) - 0.5) * 2;
      const on = smooth(0.45, 0.6, noise2(girth[j] / 7, y / 5, seed + 82));
      d -= (small ? 0.12 : 0.3) * on * (1 - smooth(0.04, 0.2, fl));
    }
    // the faces lean; slow swells and fine roughness, fixed to the world
    d += 0.035 * (2 * lean[j] - 1) * (y - yMid);
    const x = bx[j];
    const z = bz[j];
    d += 0.18 * (noise3(x / 6, y / 5, z / 6, seed + 90) - 0.5) + 0.16 * (noise3(x / 1.4, y / 2.6, z / 1.4, seed + 91) - 0.5) + 0.06 * (noise3(x / 0.6, y / 0.9, z / 0.6, seed + 92) - 0.5);
    // the cap's crumbled rubble
    // (D's top is a heap of boulders a metre across in his photograph; the tall stacks' caps crumble finer)
    if (y > capFrom - 0.5) {
      const w = smooth(capFrom - 0.5, capFrom + 0.5, y);
      // (round three: D's crown a heap of boulders a metre across, rounded, not a smooth swell)
      if (small) d += w * (0.75 * boulders(x, y, z, 1.15, seed + 94) - 0.3 + 0.2 * (noise3(x / 2.5, y / 2, z / 2.5, seed + 93) - 0.5));
      else d += 0.35 * w * (noise3(x / 0.9, y / 0.8, z / 0.9, seed + 93) - 0.5);
    }
    // (round three: D is one lumpy, craggy rock: blocks of its face a couple of metres across stand out or are cut back
    // by their own amount, each face of them tilted a little, their edges sharp; under the crown, over the foot)
    if (small && !inp.hug && y > 0.6 && y < capFrom + 0.5) {
      // (rows 2.2 m tall whose joints dip along the girth and wander, so they do not read as level terraces)
      const yv = y / 2.2 + 0.6 * noise2(girth[j] / 3, 0.5, seed + 95) + 0.12 * Math.sin((girth[j] / P) * TAU * 2 + seed);
      const row = Math.floor(yv);
      // (the joints between its blocks meander: no straight-sided boxes close up)
      const u = girth[j] / 2.4 + 0.41 * row + 0.75 * (noise2(girth[j] / 1.3, y / 1.1, seed + 96) - 0.5) + 0.35 * (noise2(girth[j] / 0.5, y / 0.45, seed + 100) - 0.5);
      const cell = Math.floor(u);
      const fu = u - cell;
      const fv = yv - row;
      const e = Math.min(smooth(0, 0.07, fu), smooth(1, 0.93, fu), smooth(0, 0.1, fv), smooth(1, 0.9, fv));
      const out = h3(cell, row, seed + 97) - 0.45;
      const tilt = (h3(cell, row, seed + 98) - 0.5) * (fu - 0.5) + (h3(cell, row, seed + 99) - 0.5) * (fv - 0.5);
      d += (0.75 * out + 0.45 * tilt) * e * (1 - smooth(capFrom - 0.5, capFrom + 0.5, y));
    }
    return d;
  };

  // ---------------------------------------------------------------- the side rings
  const yLo = 0.35;
  const yTopSide = top - 0.3;
  // rings evenly every DY, and a pair 6 cm apart at every edge where the rock steps (a lip's top and underside, a
  // notch's roof and floor, an overhang, a face's corner jumping at a bed): so a ledge is a hard horizontal edge with its
  // shadow line under it, not a tread smoothed over a ring's height
  const ringList: number[] = [];
  {
    const n0 = Math.max(4, Math.round((yTopSide - yLo) / (DY * (inp.coarse ?? 1))) + 1);
    for (let k = 0; k < n0; k++) ringList.push(yLo + ((yTopSide - yLo) * k) / (n0 - 1));
    const sharp: number[] = [...breaks];
    for (const f of feats) {
      if (f.kind === 'cap' || f.kind === 'foot' || f.kind === 'flare') continue;
      for (const L of f.lift ? LIFTS : [0]) {
        sharp.push(f.y0 + L, f.y1 + L);
        if (f.kind === 'ledge') sharp.push(f.y1 + L - 0.33);
      }
    }
    for (const y of sharp) if (y > yLo + 0.1 && y < yTopSide - 0.1) ringList.push(y - 0.03, y + 0.03);
    ringList.sort((a, b) => a - b);
    for (let k = ringList.length - 2; k > 0; k--) if (ringList[k + 1] - ringList[k] < 0.02) ringList.splice(k, 1);
  }
  const NS = ringList.length;
  const ringY = Float64Array.from(ringList);
  const RX: Float64Array[] = [];
  const RZ: Float64Array[] = [];
  const BEDC: Float32Array[] = [];
  let bi = 0;
  for (let k = 0; k < NS; k++) {
    const y = ringY[k];
    while (bi < NBED - 2 && bedY[bi + 1] <= y) bi++;
    setCorners(Math.max(3, y));
    const x = new Float64Array(NA);
    const z = new Float64Array(NA);
    const bc = new Float32Array(NA);
    for (let j = 0; j < NA; j++) {
      const r = inp.hug ? 0.3 : Math.max(0.6, faceted(j, Math.max(3, y)) + dr(j, y, bi));
      x[j] = cx0 + cosT[j] * r;
      z[j] = cz0 + sinT[j] * r;
      bc[j] = bi + (y - bedY[bi]) / Math.max(0.05, bedY[bi + 1] - bedY[bi]);
    }
    RX.push(x);
    RZ.push(z);
    BEDC.push(bc);
  }

  // ---------------------------------------------------------------- the core: the heightfield's tower, ray by ray
  const DS = 0.2;
  const NRAY = 720;
  const coreFloor = inp.hug ? 0.3 : 1.0;
  const steps = Math.ceil((S.reach_m + 16) / DS);
  const coreEnv: Float32Array[] = [];
  for (let q = 0; q < NRAY; q++) {
    const a = (q / NRAY) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const env = new Float32Array(steps);
    let end = steps;
    let left = false;
    for (let k = 0; k < steps; k++) {
      env[k] = hf.heightAt(cx0 + c * k * DS, cz0 + s * k * DS);
      if (env[k] < 6) left = true;
      // (a hugged rock takes in every lump along the ray; a stack stops where the ground rises toward its neighbour)
      if (k * DS > (inp.hug ? 0.6 : 2) && (env[k] < coreFloor || (!inp.hug && left && env[k] > env[k - 1] + 0.05))) { end = k; break; }
    }
    for (let k = end; k < steps; k++) env[k] = -99;
    for (let k = end - 2; k >= 0; k--) if (env[k + 1] > env[k]) env[k] = env[k + 1];
    coreEnv.push(env);
  }
  const coreR = (q: number, y: number): number => {
    const env = coreEnv[((q % NRAY) + NRAY) % NRAY];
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
  const margin = inp.hug ? 0.3 : MARGIN;
  const least = (x: number, y: number, z: number): { q: number; need: number } => {
    const a = Math.atan2(z - cz0, x - cx0);
    const q = Math.round((((a / TAU) * NRAY) % NRAY + NRAY) % NRAY);
    const need = Math.max(coreR(q - 2, y), coreR(q, y), coreR(q + 2, y), coreR(q, y + 0.4)) + margin;
    return { q, need };
  };
  const pushed: Uint8Array[] = [];
  const pushOut = (x: Float64Array, z: Float64Array, y: number, mark?: Uint8Array): number => {
    let moved = 0;
    for (let j = 0; j < NA; j++) {
      const dx = x[j] - cx0;
      const dz = z[j] - cz0;
      const rho = Math.hypot(dx, dz);
      const { need } = least(x[j], y, z[j]);
      if (rho < need) {
        const k = need / Math.max(1e-6, rho);
        x[j] = cx0 + dx * k;
        z[j] = cz0 + dz * k;
        moved = Math.max(moved, need - rho);
        if (mark && need - rho > 0.05) mark[j] = 1;
      }
    }
    return moved;
  };
  /** Every ring out of the core, then (round three, stacks3b) no shelf where the core's skirt stops: where the core
   *  pushed a low ring of D out (the bake's skirt round its foot, wider than the rock above it in his photograph), the
   *  rings over it lean back from it at most 1.6 m of run to a metre of rise, so the foot flares out down to the water
   *  instead of standing as a drum with a flat top (D's 'black disc'). Returns how far each ring moved. */
  const coreAndApron = (): number[] => {
    const moved: number[] = [];
    for (let k = 0; k < NS; k++) {
      pushed[k] = new Uint8Array(NA);
      moved.push(pushOut(RX[k], RZ[k], ringY[k], pushed[k]));
    }
    // (D only: on A and C the skirt stands out under his foot's silhouette, and an apron there would widen it)
    if (inp.hug || !small) return moved;
    const RUN = 1.6;
    for (let j = 0; j < NA; j++) {
      let on = false;
      for (let k = 0; k < NS - 1; k++) {
        if (ringY[k] > 6.5) break;
        if (pushed[k][j]) on = true;
        if (!on) continue;
        const r0 = Math.hypot(RX[k][j] - cx0, RZ[k][j] - cz0);
        const dx = RX[k + 1][j] - cx0;
        const dz = RZ[k + 1][j] - cz0;
        const r1 = Math.hypot(dx, dz);
        const want = r0 - (ringY[k + 1] - ringY[k]) * RUN;
        if (r1 < want) {
          const f = want / Math.max(1e-6, r1);
          RX[k + 1][j] = cx0 + dx * f;
          RZ[k + 1][j] = cz0 + dz * f;
          moved[k + 1] = Math.max(moved[k + 1], want - r1);
        } else on = false;
      }
      // and under the skirt's top the foot slopes out to the water (0.9 m out to a metre down), not a drum's wall
      for (let k = NS - 2; k >= 0; k--) {
        if (ringY[k] > 3 || !pushed[k][j]) continue;
        const r1 = Math.hypot(RX[k + 1][j] - cx0, RZ[k + 1][j] - cz0);
        const dx = RX[k][j] - cx0;
        const dz = RZ[k][j] - cz0;
        const r0 = Math.hypot(dx, dz);
        const want = r1 + (ringY[k + 1] - ringY[k]) * 0.9;
        if (r0 < want) {
          const f = want / Math.max(1e-6, r0);
          RX[k][j] = cx0 + dx * f;
          RZ[k][j] = cz0 + dz * f;
          moved[k] = Math.max(moved[k], want - r0);
        }
      }
    }
    return moved;
  };

  // ---------------------------------------------------------------- the fit to his silhouette
  const residual: [number, number, number, number][] = [];
  /** His top profile: the first row of his silhouette at each column (for the crown), or null without a photograph. */
  let topAt: ((u: number) => number) | null = null;
  let coreMiss = 0;
  if (cam && inp.photo) {
    const ph = inp.photo;
    const rowsN = ph.left.length;
    const edgeAt = (side: 0 | 1, v: number): number | null => {
      const arr = side === 0 ? ph.left : ph.right;
      const t = v - ph.v0;
      if (t < 0 || t > rowsN - 1) return null;
      const i = Math.floor(t);
      const a = arr[i];
      const b = arr[Math.min(rowsN - 1, i + 1)];
      if (a == null || b == null) return a ?? b ?? null;
      return a + (b - a) * (t - i);
    };
    {
      let lo = Infinity;
      let hi = -Infinity;
      for (let t = 0; t < rowsN; t++) {
        if (ph.left[t] != null) lo = Math.min(lo, ph.left[t]!);
        if (ph.right[t] != null) hi = Math.max(hi, ph.right[t]!);
      }
      const u0 = Math.floor(lo);
      const prof = new Float64Array(Math.ceil(hi) - u0 + 1).fill(Infinity);
      for (let t = 0; t < rowsN; t++) {
        const a = ph.left[t];
        const b = ph.right[t];
        if (a == null || b == null) continue;
        for (let u = Math.ceil(a); u <= Math.floor(b); u++) if (prof[u - u0] === Infinity) prof[u - u0] = ph.v0 + t - 0.5;
      }
      topAt = (u: number): number => {
        const i = Math.round(u) - u0;
        return i < 0 || i >= prof.length ? Infinity : prof[i];
      };
    }
    const lat = lateral(cam, cx0, cz0);
    const o = new Float64Array(3);
    const fitFrom = inp.fitFrom ?? 1.8;
    const fitted = new Uint8Array(NS);
    const extremes = (x: Float64Array, z: Float64Array, y: number): { jL: number; jR: number; uL: number; uR: number; vL: number; vR: number; dL: number; dR: number } => {
      let uL = Infinity;
      let uR = -Infinity;
      let jL = 0;
      let jR = 0;
      let vL = 0;
      let vR = 0;
      let dL = 1;
      let dR = 1;
      for (let j = 0; j < NA; j++) {
        cam.project(x[j], y, z[j], o);
        if (o[0] < uL) { uL = o[0]; jL = j; vL = o[1]; dL = o[2]; }
        if (o[0] > uR) { uR = o[0]; jR = j; vR = o[1]; dR = o[2]; }
      }
      return { jL, jR, uL, uR, vL, vR, dL, dR };
    };
    const apply = (x: Float64Array, z: Float64Array, shift: number, sL: number, sR: number, mid: number): void => {
      for (let j = 0; j < NA; j++) {
        const l = (x[j] - cx0) * lat[0] + (z[j] - cz0) * lat[1];
        const l2 = mid + shift + (l - mid) * (l < mid ? sL : sR);
        x[j] += lat[0] * (l2 - l);
        z[j] += lat[1] * (l2 - l);
      }
    };
    for (let k = 0; k < NS; k++) {
      const y = ringY[k];
      if (y < fitFrom) continue;
      const x = RX[k];
      const z = RZ[k];
      let ok = true;
      for (let it = 0; it < 5; it++) {
        const e = extremes(x, z, y);
        const tL = edgeAt(0, e.vL);
        const tR = edgeAt(1, e.vR);
        if (tL == null || tR == null) { ok = false; break; }
        const lL = (x[e.jL] - cx0) * lat[0] + (z[e.jL] - cz0) * lat[1];
        const lR = (x[e.jR] - cx0) * lat[0] + (z[e.jR] - cz0) * lat[1];
        const wantL = lL + (tL - e.uL) * cam.metresPerPixel(e.uL, e.vL, e.dL);
        const wantR = lR + (tR - e.uR) * cam.metresPerPixel(e.uR, e.vR, e.dR);
        if (wantR - wantL < 0.4) { ok = false; break; }
        const mid = (lL + lR) / 2;
        const shift = (wantL + wantR) / 2 - mid;
        const sL = (mid + shift - wantL) / Math.max(0.05, mid - lL);
        const sR = (wantR - mid - shift) / Math.max(0.05, lR - mid);
        apply(x, z, shift, Math.max(0.05, sL), Math.max(0.05, sR), mid);
        if (Math.abs(tL - e.uL) < 0.05 && Math.abs(tR - e.uR) < 0.05) break;
      }
      if (ok) fitted[k] = 1;
    }
    // rings the photograph does not reach (under his foam, over his top, a row he has none for) take the extent
    // across his line of sight of the nearest fitted ring: its middle, and its half-width, narrowed toward the top
    const extent = (k: number): [number, number] => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let j = 0; j < NA; j++) {
        const l = (RX[k][j] - cx0) * lat[0] + (RZ[k][j] - cz0) * lat[1];
        lo = Math.min(lo, l);
        hi = Math.max(hi, l);
      }
      return [lo, hi];
    };
    let first = -1;
    let last = -1;
    for (let k = 0; k < NS; k++) if (fitted[k]) { if (first < 0) first = k; last = k; }
    if (first >= 0) {
      for (let k = 0; k < NS; k++) {
        if (fitted[k]) continue;
        let from = first;
        let narrow = 1;
        if (k > last) { from = last; narrow = Math.max(0.4, 1 - (k - last) * 0.12); }
        else if (k > first) {
          for (let d = 1; d < NS; d++) {
            if (k - d >= 0 && fitted[k - d]) { from = k - d; break; }
            if (k + d < NS && fitted[k + d]) { from = k + d; break; }
          }
        }
        const [fl, fr] = extent(from);
        const [kl, kr] = extent(k);
        const mid = (kl + kr) / 2;
        const shift = (fl + fr) / 2 - mid;
        const half = ((fr - fl) / 2) * narrow;
        apply(RX[k], RZ[k], shift, half / Math.max(0.05, mid - kl), half / Math.max(0.05, kr - mid), mid);
      }
    }
    // the core wins; then measure what is left
    const movedAll = coreAndApron();
    for (let k = 0; k < NS; k++) {
      const moved = movedAll[k];
      const y = ringY[k];
      if (!fitted[k]) continue;
      const e = extremes(RX[k], RZ[k], y);
      const tL = edgeAt(0, e.vL);
      const tR = edgeAt(1, e.vR);
      if (tL == null || tR == null) continue;
      residual.push([y, e.uL - tL, e.uR - tR, moved > 0.02 ? 1 : 0]);
      if (moved > 0.02) coreMiss = Math.max(coreMiss, Math.max(tL - e.uL, e.uR - tR));
    }
  } else coreAndApron();
  if (small && !inp.hug) {
    // (round three: D's foot, where the bake's skirt holds it out, broken into blocks that stand out by their own
    // amounts with sharp risers, so it is not a smooth dark drum)
    for (let k = 0; k < NS; k++) {
      const y = ringY[k];
      if (y > 2.8) break;
      const fade = 1 - smooth(1.8, 2.8, y);
      for (let j = 0; j < NA; j++) {
        if (!pushed[k]?.[j] && y > 1.2) continue;
        const dx = RX[k][j] - cx0;
        const dz = RZ[k][j] - cz0;
        const rho = Math.hypot(dx, dz) || 1;
        const x = RX[k][j];
        const z = RZ[k][j];
        const fx = x / 1.5 + 0.37 * Math.floor(y / 0.8);
        const fz = z / 1.5;
        const ix = Math.floor(fx);
        const iz = Math.floor(fz);
        const iy = Math.floor(y / 0.8);
        const e = Math.min(smooth(0, 0.1, fx - ix), smooth(1, 0.9, fx - ix), smooth(0, 0.1, fz - iz), smooth(1, 0.9, fz - iz));
        const out = (0.1 + 0.55 * h3(ix * 7 + iy, iz, seed + 162) * e + 0.1 * noise3(x / 0.6, y / 0.5, z / 0.6, seed + 163)) * fade;
        RX[k][j] = cx0 + (dx / rho) * (rho + out);
        RZ[k][j] = cz0 + (dz / rho) * (rho + out);
      }
    }
  }
  if (inp.hug) {
    // broken into blocks: each cell of about 1.4 x 0.9 x 1.4 m stands out by its own amount, with sharp risers
    for (let k = 0; k < NS; k++) {
      const y = ringY[k];
      for (let j = 0; j < NA; j++) {
        const dx = RX[k][j] - cx0;
        const dz = RZ[k][j] - cz0;
        const rho = Math.hypot(dx, dz) || 1;
        const x = RX[k][j];
        const z = RZ[k][j];
        const fx = x / 1.4 + 0.37 * Math.floor(y / 0.9);
        const fz = z / 1.4;
        const ix = Math.floor(fx);
        const iz = Math.floor(fz);
        const iy = Math.floor(y / 0.9);
        const e = Math.min(smooth(0, 0.12, fx - ix), smooth(1, 0.88, fx - ix), smooth(0, 0.12, fz - iz), smooth(1, 0.88, fz - iz));
        const out = 0.12 + 0.5 * h3(ix * 7 + iy, iz, seed + 160) * e + 0.12 * noise3(x / 0.6, y / 0.5, z / 0.6, seed + 161);
        RX[k][j] = cx0 + (dx / rho) * (rho + out);
        RZ[k][j] = cz0 + (dz / rho) * (rho + out);
      }
    }
  }

  // ---------------------------------------------------------------- rings: the skirt and the bench, the sides, the crown
  interface Ring { x: Float64Array; y: Float64Array; z: Float64Array; bed: Float32Array; join: boolean; kind: 'skirt' | 'bench' | 'side' | 'crown'; ky: number }
  const rings: Ring[] = [];
  const foot: number[] = [];
  const flat = (v: number): Float64Array => new Float64Array(NA).fill(v);
  const floorY = Math.min(-3, hf.minY) - 2;
  // the foot: a skin of wet broken rock over the bake's own ground, from the wall out along each column to where the
  // ground falls under the low water (the mid-tide ledge's edge, or the end of the survey's skirt or cone) or rises
  // again (the beach, the next rock), never further than 25 m; then a lip, and a skirt down into the seabed. So no
  // ground of the bake round a foot shows as sand or as a bare cone.
  {
    const x0 = RX[0];
    const z0 = RZ[0];
    let mx = 0;
    let mz = 0;
    for (let j = 0; j < NA; j++) { mx += x0[j] / NA; mz += z0[j] / NA; }
    const stopAt = inp.stopAt ?? -0.25;
    const ux = new Float64Array(NA);
    const uz = new Float64Array(NA);
    const send = new Float64Array(NA);
    for (let j = 0; j < NA; j++) {
      let dx = x0[j] - mx;
      let dz = z0[j] - mz;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      ux[j] = dx;
      uz[j] = dz;
      let gmin = Infinity;
      let S = 0.3;
      for (let t = 0.2; t <= 25; t += 0.2) {
        const g = hf.heightAt(x0[j] + dx * t, z0[j] + dz * t);
        S = t;
        if (g < stopAt) break;
        if (t > 1 && g > gmin + 0.35) break;
        gmin = Math.min(gmin, g);
      }
      // (D: its foot a narrow dark band at the waterline as in his cover, not a plate two metres round it)
      send[j] = Math.max(0.35, small ? Math.min(S, 1.4) : S);
    }
    // no spike between neighbours: each column reaches at least most of its neighbours' mean
    for (let pass = 0; pass < 3; pass++) {
      const was = send.slice();
      for (let j = 0; j < NA; j++) send[j] = Math.max(was[j], 0.85 * (was[(j + NA - 1) % NA] + was[(j + 1) % NA]) / 2);
    }
    const NK = 7;
    const zero = new Float32Array(NA);
    const lip = { x: new Float64Array(NA), y: new Float64Array(NA), z: new Float64Array(NA) };
    for (let j = 0; j < NA; j++) {
      const t = send[j] + 0.2;
      lip.x[j] = x0[j] + ux[j] * t;
      lip.z[j] = z0[j] + uz[j] * t;
      lip.y[j] = Math.min(stopAt, hf.heightAt(lip.x[j], lip.z[j])) - 0.45;
    }
    for (let j = 0; j < NA; j++) foot.push(lip.x[j], lip.z[j]);
    rings.push({ x: flat(cx0), y: flat(floorY), z: flat(cz0), bed: zero, join: false, kind: 'skirt', ky: -1 });
    rings.push({ x: lip.x, y: flat(floorY), z: lip.z, bed: zero, join: true, kind: 'skirt', ky: -1 });
    rings.push({ x: lip.x, y: flat(floorY), z: lip.z, bed: zero, join: false, kind: 'skirt', ky: -1 });
    rings.push({ x: lip.x, y: lip.y, z: lip.z, bed: zero, join: true, kind: 'skirt', ky: -1 });
    for (let k = NK; k >= 1; k--) {
      const x = new Float64Array(NA);
      const y = new Float64Array(NA);
      const z = new Float64Array(NA);
      for (let j = 0; j < NA; j++) {
        const t = 0.2 + (send[j] - 0.2) * Math.pow(k / NK, 1.25);
        const px = x0[j] + ux[j] * t;
        const pz = z0[j] + uz[j] * t;
        // over the highest ground round the point, a little rough: broken rock, not a sheet
        let g = hf.heightAt(px, pz);
        g = Math.max(g, hf.heightAt(px + 0.35, pz), hf.heightAt(px - 0.35, pz), hf.heightAt(px, pz + 0.35), hf.heightAt(px, pz - 0.35));
        const rough = 0.14 * noise2(px / 0.7, pz / 0.7, seed + 170) + 0.1 * noise2(px / 2.1, pz / 2.1, seed + 171);
        x[j] = px + ux[j] * 0.15 * (noise2(px / 1.1, pz / 1.1, seed + 172) - 0.5);
        z[j] = pz + uz[j] * 0.15 * (noise2(px / 1.1, pz / 1.1, seed + 172) - 0.5);
        y[j] = g + 0.07 + rough * (k === NK ? 0.4 : 1);
        // (round three: D's foot runs down into the water as broken rock, its blocks standing out by their own
        // amounts; the flat wet plate round it read as a black disc in calm water)
        if (small) {
          const f = 1 - k / NK;
          const blk = h3(Math.floor(px / 1.2), Math.floor(pz / 1.2), seed + 173);
          y[j] += 1.1 * Math.pow(f, 1.3) + 0.35 * blk * (0.3 + 0.7 * f);
        }
      }
      rings.push({ x, y, z, bed: zero, join: true, kind: 'bench', ky: -1 });
    }
  }
  for (let k = 0; k < NS; k++) rings.push({ x: RX[k], y: flat(ringY[k]), z: RZ[k], bed: BEDC[k], join: true, kind: 'side', ky: k });
  // the crown: rings closing in to the top's middle, rubble on them
  {
    const xs = RX[NS - 1];
    const zs = RZ[NS - 1];
    let mx = 0;
    let mz = 0;
    for (let j = 0; j < NA; j++) { mx += xs[j] / NA; mz += zs[j] / NA; }
    let mean = 0;
    for (let j = 0; j < NA; j++) mean += Math.hypot(xs[j] - mx, zs[j] - mz) / NA;
    const n = Math.max(4, Math.ceil(mean / 0.45));
    const tilt = rnd(130) * TAU;
    for (let q = 1; q <= n; q++) {
      const f = 1 - q / n;
      const x = new Float64Array(NA);
      const z = new Float64Array(NA);
      const y = new Float64Array(NA);
      for (let j = 0; j < NA; j++) {
        x[j] = mx + (xs[j] - mx) * f;
        z[j] = mz + (zs[j] - mz) * f;
        const rub = small
          ? 0.7 * boulders(x[j], yTopSide, z[j], 1.15, seed + 133) - 0.25 + 0.15 * (noise2(x[j] / 2.5, z[j] / 2.5, seed + 132) - 0.5)
          : 0.28 * (noise2(x[j] / 0.8, z[j] / 0.8, seed + 131) - 0.5) + 0.15 * (noise2(x[j] / 2.5, z[j] / 2.5, seed + 132) - 0.5);
        const dome = 0.3 * (1 - f * f);
        const fall = 0.25 * Math.cos(Math.atan2(z[j] - mz, x[j] - mx) - tilt) * (1 - f);
        y[j] = Math.min(top + 0.15, yTopSide + dome + fall + rub * (1 - Math.pow(f, 4)));
        // never over his top: a point seen above his silhouette's first row at its column is let down onto it
        if (cam && topAt) {
          const o = new Float64Array(3);
          for (let it = 0; it < 3; it++) {
            cam.project(x[j], y[j], z[j], o);
            const want = topAt(o[0]) + 0.3;
            if (!(o[1] < want)) break;
            y[j] -= ((want - o[1]) * o[2]) / cam.f + 0.01;
          }
          y[j] = Math.max(y[j], yTopSide - 1.2);
        }
      }
      rings.push({ x, y, z, bed: BEDC[NS - 1], join: true, kind: 'crown', ky: NS - 1 });
    }
  }

  // ---------------------------------------------------------------- his skyline: nothing stands above his top profile
  // A ring seen from his height shows its far side higher than its near side; where the far side of the top rings
  // would stand over his silhouette's first row, it is let down onto it (the crown falls away from him), and every
  // ring under it is kept under it.
  if (cam && topAt) {
    const o = new Float64Array(3);
    const from = rings.findIndex((g) => g.kind === 'side' && g.y[0] > top - 6);
    for (let r = rings.length - 1; r >= Math.max(0, from); r--) {
      const g = rings[r];
      const above = r + 1 < rings.length ? rings[r + 1] : null;
      for (let j = 0; j < NA; j++) {
        for (let it = 0; it < 3; it++) {
          cam.project(g.x[j], g.y[j], g.z[j], o);
          const want = topAt(o[0]) + 0.3;
          if (!(o[1] < want) || want === Infinity) break;
          g.y[j] -= ((want - o[1]) * o[2]) / cam.f + 0.01;
        }
        if (above && g.kind === 'side') g.y[j] = Math.min(g.y[j], above.y[j] - 0.03);
      }
    }
  }

  // ---------------------------------------------------------------- polar tables, for the sky each point sees and the sun
  const NBIN = 256;
  const pc = new Float64Array(NS * 2);
  const ptab = new Float32Array(NS * NBIN);
  for (let k = 0; k < NS; k++) {
    let mx = 0;
    let mz = 0;
    for (let j = 0; j < NA; j++) { mx += RX[k][j] / NA; mz += RZ[k][j] / NA; }
    pc[2 * k] = mx;
    pc[2 * k + 1] = mz;
    const tab = ptab.subarray(k * NBIN, (k + 1) * NBIN);
    for (let j = 0; j < NA; j++) {
      const j1 = (j + 1) % NA;
      const a0 = Math.atan2(RZ[k][j] - mz, RX[k][j] - mx);
      const a1 = Math.atan2(RZ[k][j1] - mz, RX[k][j1] - mx);
      const r0 = Math.hypot(RZ[k][j] - mz, RX[k][j] - mx);
      const r1 = Math.hypot(RZ[k][j1] - mz, RX[k][j1] - mx);
      let da = a1 - a0;
      if (da > Math.PI) da -= TAU;
      if (da < -Math.PI) da += TAU;
      const b0 = (a0 / TAU) * NBIN;
      const nb = Math.max(1, Math.ceil(Math.abs(da / TAU) * NBIN) + 1);
      for (let t = 0; t <= nb; t++) {
        const f = t / nb;
        const b = ((Math.round(b0 + (da / TAU) * NBIN * f) % NBIN) + NBIN) % NBIN;
        tab[b] = Math.max(tab[b], r0 + (r1 - r0) * f);
      }
    }
  }
  /** Inside the stack's own rings by more than `by` metres (so a ring's small step over its neighbour casts nothing). */
  const inside = (x: number, y: number, z: number, by: number): boolean => {
    if (y < yLo - 0.2 || y > ringY[NS - 1]) return false;
    let lo = 0;
    let hi = NS - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (ringY[m] > y) hi = m;
      else lo = m;
    }
    const k = y - ringY[lo] < ringY[hi] - y ? lo : hi;
    const dx = x - pc[2 * k];
    const dz = z - pc[2 * k + 1];
    const b = ((Math.round((Math.atan2(dz, dx) / TAU) * NBIN) % NBIN) + NBIN) % NBIN;
    const r = ptab[k * NBIN + b] - by;
    return r > 0 && dx * dx + dz * dz < r * r;
  };

  // ---------------------------------------------------------------- write: positions, normals, paint
  const base = out.pos.length / 3;
  const NR = rings.length;
  const pos = new Float64Array(NR * NA * 3);
  for (let r = 0; r < NR; r++) {
    const g = rings[r];
    for (let j = 0; j < NA; j++) {
      const o = (r * NA + j) * 3;
      pos[o] = g.x[j];
      pos[o + 1] = g.y[j];
      pos[o + 2] = g.z[j];
    }
  }
  const nor = new Float64Array(NR * NA * 3);
  const idx: number[] = [];
  for (let r = 1; r < NR; r++) {
    if (!rings[r].join) continue;
    const a0 = (r - 1) * NA;
    const b0 = r * NA;
    for (let j = 0; j < NA; j++) {
      const j1 = (j + 1) % NA;
      idx.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1);
    }
  }
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] * 3;
    const ib = idx[i + 1] * 3;
    const ic = idx[i + 2] * 3;
    const ux = pos[ib] - pos[ia];
    const uy = pos[ib + 1] - pos[ia + 1];
    const uz = pos[ib + 2] - pos[ia + 2];
    const wx = pos[ic] - pos[ia];
    const wy = pos[ic + 1] - pos[ia + 1];
    const wz = pos[ic + 2] - pos[ia + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const v of [ia, ib, ic]) {
      nor[v] += nx;
      nor[v + 1] += ny;
      nor[v + 2] += nz;
    }
  }
  // orient outward: the ring order (bearing increasing anticlockwise from +x toward +z, rings upward) gives one
  // winding for all; check one side face against its outward direction and flip all if needed
  {
    const r = rings.findIndex((g) => g.kind === 'side') + Math.floor(NS / 2);
    const j = 0;
    const o = (r * NA + j) * 3;
    const ox = pos[o] - pc[2 * Math.floor(NS / 2)];
    const oz = pos[o + 2] - pc[2 * Math.floor(NS / 2) + 1];
    if (nor[o] * ox + nor[o + 2] * oz < 0) {
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = t;
      }
      for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
    }
  }
  for (let v = 0; v < NR * NA; v++) {
    const l = Math.hypot(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]) || 1;
    nor[v * 3] /= l;
    nor[v * 3 + 1] /= l;
    nor[v * 3 + 2] /= l;
  }

  // sky and sun from the stack's own rings: a handful of rays into the sky above each point's face, and one to the sun
  const sx = sunDir[0];
  const sy = sunDir[1];
  const sz = sunDir[2];
  const sunPath = [0.5, 0.9, 1.4, 2, 3, 4.5, 6.5, 9, 12.5, 17, 23, 30];
  const skyPath = [0.45, 1.1, 2.2, 4];
  const box: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const green: number[] = [];
  for (let r = 0; r < NR; r++) {
    const g = rings[r];
    for (let j = 0; j < NA; j++) {
      const v = r * NA + j;
      const x = pos[v * 3];
      const y = pos[v * 3 + 1];
      const z = pos[v * 3 + 2];
      const nx = nor[v * 3];
      const ny = nor[v * 3 + 1];
      const nz = nor[v * 3 + 2];
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.min(box[2], z);
      box[3] = Math.max(box[3], x); box[4] = Math.max(box[4], y); box[5] = Math.max(box[5], z);
      let ao = 1;
      let sun = 1;
      if (g.kind === 'side' || g.kind === 'bench') {
        // sky: five directions over the face, leaning up
        const hx = nx;
        const hz = nz;
        const hl = Math.hypot(hx, hz) || 1;
        const tx = -hz / hl;
        const tz = hx / hl;
        let open = 0;
        let all = 0;
        const dirs: [number, number, number, number][] = [
          [hx / hl * 0.6, 0.8, hz / hl * 0.6, 1.2],
          [hx / hl * 0.85, 0.35, hz / hl * 0.85, 1],
          [(hx / hl * 0.6 + tx * 0.6), 0.5, (hz / hl * 0.6 + tz * 0.6), 0.8],
          [(hx / hl * 0.6 - tx * 0.6), 0.5, (hz / hl * 0.6 - tz * 0.6), 0.8],
          [0, 1, 0, 0.8],
        ];
        for (const [dx, dyy, dz, w] of dirs) {
          const l = Math.hypot(dx, dyy, dz);
          let blocked = 0;
          for (let s = 0; s < skyPath.length; s++) {
            const t = skyPath[s];
            if (inside(x + nx * 0.25 + (dx / l) * t, y + 0.05 + (dyy / l) * t, z + nz * 0.25 + (dz / l) * t, 0.12)) { blocked = 1 - s * 0.18; break; }
          }
          open += w * (1 - blocked);
          all += w;
        }
        ao = 0.3 + 0.7 * (open / all);
        // in the cave: the sky comes in only at its mouth
        if (cave && g.kind === 'side') {
          const gg = gap(girth[j], cave.s0);
          if (gg < cave.hw && y < cave.h) ao *= 0.35 + 0.65 * Math.max(gg / cave.hw, smooth(cave.h * 0.6, cave.h, y));
        }
        // the sun, if the face is turned to it
        if (nx * sx + ny * sy + nz * sz > 0) {
          for (const t of sunPath) {
            if (inside(x + nx * 0.3 + sx * t, y + 0.05 + sy * t, z + nz * 0.3 + sz * t, 0.15)) { sun = 0; break; }
          }
        }
      }
      // paint
      const band = inp.hug ? { c: PAL.hug, pitted: 0.7, cap: 0 } : bandColour(inp.bands, y, top);
      const c = [band.c[0], band.c[1], band.c[2]];
      const blotch = 0.9 + 0.2 * noise3(x / 7, y / 9, z / 7, seed + 140);
      const warm = smooth(0.35, 0.75, noise3(x / 11, y / 6, z / 11, seed + 141)) * 0.35;
      c[0] *= blotch * (1 + warm * 0.06);
      c[1] *= blotch;
      c[2] *= blotch * (1 - warm * 0.1);
      // dark streaks run down from a ledge and from the cap; a few weathered patches
      let stain = 0;
      if (g.kind === 'side' && g.ky < NS - 4) {
        const kk = g.ky;
        let over = 0;
        for (let up = 1; up <= 10 && kk + up < NS; up++) {
          const dxx = RX[kk + up][j] - pc[2 * (kk + up)];
          const dzz = RZ[kk + up][j] - pc[2 * (kk + up) + 1];
          const dx0 = RX[kk][j] - pc[2 * kk];
          const dz0 = RZ[kk][j] - pc[2 * kk + 1];
          const step = Math.hypot(dxx, dzz) - Math.hypot(dx0, dz0);
          if (step > 0.3) { over = Math.max(over, (1 - up / 11) * smooth(0.3, 1.2, step)); }
        }
        const streak = smooth(0.45, 0.75, noise3(x / 0.8, y / 6, z / 0.8, seed + 142));
        // and dark patches that cling along the beds, more of them higher up
        const patch = smooth(0.58, 0.78, noise3(x / 5, y / 1.2, z / 5, seed + 150)) * (0.35 + 0.65 * smooth(0.2 * top, 0.65 * top, y));
        const run = smooth(0.62, 0.8, noise3(x / 1.1, y / 16, z / 1.1, seed + 151)) * (0.5 + 0.5 * smooth(0.3, 0.7, noise3(x / 9, y / 9, z / 9, seed + 152)));
        stain = Math.min(1, over * (0.4 + 0.6 * streak) + 0.35 * smooth(0.6, 0.8, noise3(x / 4, y / 2.2, z / 4, seed + 143)) + 0.6 * patch + 0.75 * run);
      }
      // (D's crown edge wanders a metre and a half and runs down only a little: not a thatch of streaks)
      const capEdge = capFrom + (small ? 2.6 : 1.6) * (noise3(x / 3, 0, z / 3, seed + 148) - 0.5) - (small ? 0.8 : 2.2) * smooth(0.6, 0.85, noise3(x / 0.9, y / 7, z / 0.9, seed + 149));
      const capW = inp.hug ? 0 : Math.min(1, smooth(capEdge - 0.5, capEdge + 0.9, y) * (0.75 + 0.25 * band.cap) + (g.kind === 'crown' ? 1 : 0));
      // (the caps a dark brown-grey crust: two parts in three the dark crust, in patches)
      // (D's boulder heap a lit grey-brown, his 85,79,76: one part in three the dark crust)
      const capCol = small ? (noise3(x / 1.5, y / 1.5, z / 1.5, seed + 144) > 0.7 ? PAL.cap : PAL.capD) : noise3(x / 1.5, y / 1.5, z / 1.5, seed + 144) > 0.38 ? PAL.capDark : PAL.cap;
      for (let q = 0; q < 3; q++) c[q] += (capCol[q] - c[q]) * Math.min(1, capW);
      for (let q = 0; q < 3; q++) c[q] += (PAL.lichen[q] - c[q]) * stain * 0.55;
      // the foot: weed and the wet dark rock where the swash reaches
      const swash = 1.6 + 1.4 * noise2(x / 4, z / 4, seed + 145) + (g.kind === 'bench' || g.kind === 'skirt' ? 3 : 0);
      const wet = 1 - smooth(swash - 0.6, swash + 0.4, y);
      const weed = (1 - smooth(0.25, 0.75 + 0.5 * noise2(x / 2, z / 2, seed + 146), y)) * smooth(0.35, 0.6, noise3(x / 1.2, y, z / 1.2, seed + 147));
      for (let q = 0; q < 3; q++) c[q] += (PAL.wet[q] - c[q]) * wet * (small && g.kind === 'bench' ? 0.4 : 0.55);
      for (let q = 0; q < 3; q++) c[q] += (PAL.weed[q] - c[q]) * weed * 0.8;
      // (round three: a ledge's tread is a grey-brown crust with lichen, not its bed's brown: the marker's lip read
      // as a flat brown plank at 12 m)
      if (g.kind === 'side' && !inp.hug && ny > 0.45 && capW < 0.5) {
        const tread = smooth(0.45, 0.8, ny) * (0.55 + 0.45 * noise3(x / 0.7, y, z / 0.7, seed + 154));
        for (let q = 0; q < 3; q++) c[q] += (PAL.lichen[q] - c[q]) * tread * 0.6;
      }
      out.pos.push(x, y, z);
      out.nor.push(nx, ny, nz);
      out.tint.push(c[0], c[1], c[2]);
      out.shade.push(ao, sun, wet, g.bed[j] + (g.kind === 'side' ? 0 : 0));
      out.mark.push(band.pitted * (1 - capW), Math.min(1, capW), weed, stain);
      // green: on the crown, and on treads (a ring set back over this one) near the marker and the ledges
      // (his caps carry green and grey-green tufts over a dark crust: B, C and A in the cover and in 05, 06)
      // (round three: in patches, not a row of beads: a slow noise sets where the green is thick, the seaward (+z)
      // half of a crown and a ledge's corners (where the ring above steps back most) take more; the room varies)
      const patchy = smooth(0.42, 0.7, noise3(x / 3.5, y / 2, z / 3.5, seed + 153));
      const seaward = 0.5 + 0.5 * smooth(-0.3, 0.6, (z - inp.s.z) / Math.max(1, inp.s.reach_m));
      if (!inp.hug && g.kind === 'crown' && h3(v, 7, seed) < 0.16 * patchy * seaward) green.push(x, y, z, 0.35 + 1.1 * h3(v, 9, seed));
      if (!inp.hug && g.kind === 'side' && marker > 0 && Math.abs(y - marker) < 1.2 && ny > 0.5 && h3(v, 8, seed) < 0.12 * patchy * (0.4 + Math.min(1.2, ny))) green.push(x, y, z, 0.25 + 0.6 * h3(v, 10, seed));
    }
  }
  for (const i of idx) out.index.push(base + i);
  return { name: inp.name, box, residual, green, vertices: NR * NA, triangles: idx.length / 3, coreMiss, foot };
}

/**
 * A low rock the bake left in the heightfield and no survey names, as a survey entry for a hugging mesh: its outline
 * at heights every 0.5 m from `floor` to its top, along 96 bearings from (x, z), out to `maxR` metres.
 */
export function blobSurvey(ctx: IslandContext, x: number, z: number, key: string, top: number, maxR = 30, floor = 0.5): Surveyed | null {
  const hf = ctx.heightfield!;
  if (!(top > floor + 0.3)) return null;
  const NB = 96;
  const step = 0.25;
  const n = Math.ceil(maxR / step);
  const prof: Float32Array[] = [];
  for (let b = 0; b < NB; b++) {
    const a = (b / NB) * TAU;
    const p = new Float32Array(n);
    for (let k = 0; k < n; k++) p[k] = hf.heightAt(x + Math.cos(a) * k * step, z + Math.sin(a) * k * step);
    prof.push(p);
  }
  const levels: number[] = [];
  for (let y = floor; y < top; y += 0.5) levels.push(y);
  const outline = levels.map((y) =>
    prof.map((p) => {
      let k = 0;
      while (k < n - 1 && p[k + 1] > y) k++;
      return Math.max(0.3, k * step);
    }),
  );
  let reach = 0;
  for (const r of outline[0]) reach = Math.max(reach, r);
  return { key, x, z, top_m: top, reach_m: reach, core_from_m: 0, core_top_m: top, levels_m: levels, outline_m: outline };
}

/** The horizontal unit vector across his line of sight to (x, z), + to the right in his photograph. */
export function lateral(cam: PhotoCamera, x: number, z: number): [number, number] {
  const dx = x - cam.eye[0];
  const dz = z - cam.eye[2];
  const l = Math.hypot(dx, dz);
  let a: [number, number] = [-dz / l, dx / l];
  if (a[0] * cam.right[0] + a[1] * cam.right[2] < 0) a = [-a[0], -a[1]];
  return a;
}
