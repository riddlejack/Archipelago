// Gulls: a few birds riding the updraft along an island's windward cliffs (round six, the touches; Jack, October 9, asked for birds overhead as a small detail, and set a limit: never so many that they strain the rendering). Shared by the islands that
// have them; each passes its own numbers (the species, where its cliffs are, the wind, how many).
//
// THE BIRD. One procedural gull at its true size (GULL_PLAN, at the yellow-legged gull's 1.42 m span; a species scales
// it by its span): a lathed body with the head raised and the bill, a square white tail, and two wings each in two
// parts jointed at the wrist (the arm, the secondaries' trailing edge white; the hand swept back, its trailing edge cut
// into the primaries' points), drawn top and bottom with the species' colours per vertex (the mantle grey above, the
// black wingtips with their white mirrors, white below with the dark tips showing through). About 600 triangles.
// A bird on the sand draws a body of its own instead, its wings folded onto it (THE STANDING BIRD'S OWN FORM, round
// seven); the fliers draw this one.
//
// HOW IT FLIES. A gull at a cliff in an onshore wind slope-soars: it hangs in the band of rising air in front of and a
// little above the brink, beats back and forth along it turning into the wind at each end (so its track is a long
// figure-eight lying along the cliff), now and then goes out over the water and comes back, and flaps only where the
// lift does not hold it: climbing, and out past the lift band (Pennycuick 2008, Modelling the Flying Bird, ch. 11 on
// slope soaring). So each bird's path is built here once, on the CPU, from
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
// (Pennycuick 1990, J. Exp. Biol. 150, predicts and measures about 3 Hz for gulls of 1.3 to 1.5 m; the brief's 3 to 4), the arm's stroke about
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
// Switches: on by default; ?gulls=off (or ?touches=off) leaves them out, ?gulls=<n> sets how many fly.
//
// Species (sources in SOURCES.md): the yellow-legged gull, Larus michahellis (Cap de Formentor): 52 to 68 cm, span 120
// to 155 cm; white, a mid-grey mantle (Kodak grey 4 to 6), black wingtips with white mirrors, a yellow bill with a red
// gonys spot, yellow legs (Olsen & Larsson, Gulls of Europe, Asia and North America, 2004). The silver gull,
// Chroicocephalus novaehollandiae (the Victorian coast): 40 to 45 cm, span 91 to 96 cm; a pale grey mantle, black tips
// with white mirrors, red bill and legs (Menkhorst et al., The Australian Bird Guide, 2017).
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cos, cross, float, floor, fract, ivec2, max, mix, mod, normalLocal, normalize,
  positionLocal, positionWorld, screenCoordinate, screenSize, select, sign, sin, smoothstep, step, textureLoad, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { IslandContext } from '../types';
import { touchOn } from './switch';
import { floorShedOn } from '../governor';
import { createGullTracks, type Print } from './gull-tracks';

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
  /** the legs and feet */
  legs: [number, number, number];
  /** beats a second in flapping flight */
  beatHz: number;
  /** cruising air speed, m/s */
  airspeed: number;
}

/** Larus michahellis (the brief; Olsen & Larsson 2004): span 1.42 m; the mantle a mid grey (sRGB about 130 135 142). */
export const YELLOW_LEGGED: GullSpecies = {
  name: 'yellow-legged gull', span: 1.42,
  white: [0.8, 0.8, 0.79], mantle: [0.21, 0.225, 0.245], tips: [0.028, 0.028, 0.03],
  bill: [0.78, 0.55, 0.05], gonys: [0.62, 0.05, 0.03], legs: [0.7, 0.52, 0.06], beatHz: 3.1, airspeed: 10,
};
/** Chroicocephalus novaehollandiae (Menkhorst et al. 2017): span 0.93 m; the mantle a pale grey (sRGB about 175 182 190). */
export const SILVER: GullSpecies = {
  name: 'silver gull', span: 0.93,
  white: [0.8, 0.8, 0.79], mantle: [0.43, 0.46, 0.5], tips: [0.028, 0.028, 0.03],
  bill: [0.6, 0.06, 0.04], gonys: [0.6, 0.06, 0.04], legs: [0.55, 0.05, 0.04], beatHz: 3.8, airspeed: 9,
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
  /** how many of `count` fly low over the surf instead, along the waterline of the same coast */
  surf?: number;
  /** birds on the sand: where each stands (world x, z); the island's own sand relief laid into its ground's
   *  geometry near the camera (metres at x, z), with the metres a device pixel at the ground over which the ground
   *  takes it (all of it under the first, none past the second); the loop's length, s */
  standing?: { spots: [number, number][]; drift?: { at: (x: number, z: number) => number; fade: [number, number] }; period?: number;
    /** each step prints a track into the sand where the foot lands (gull-tracks.ts) */
    tracks?: boolean };
  seed?: number;
  /** more fliers after the island's own `count` (Mallorca, November 6: three more, Jack: "Maybe if we could add a
   *  couple more birds"): placed from a seed of their own, so the first `count` fly exactly as before (as an intro
   *  film recorded them), and drawn only as much as `fade` says (0 to 1, a dissolve: they come in with the island's
   *  other new life after the film's hand-over) */
  extra?: { count: number; fade?: { value: number } };
}

export interface Gulls {
  object: THREE.Object3D;
  /** the birds' paths, for the lab: each bird's period (s) and its loop's world points every second */
  paths: { period: number; duty: number; maxBank: number; clear?: number; points: [number, number, number][] }[];
  /** world position of bird i at time t (CPU, for placing a camera on one) */
  at(i: number, t: number): [number, number, number];
  /** the lab's own clock for the birds (a strip stepped by hand while the island is paused); null gives it back */
  hold(t: number | null): void;
  /** bird i at time t: where, its heading (unit), its bank (radians) and how hard it flaps (0 to 1) */
  state(i: number, t: number): { p: [number, number, number]; f: [number, number, number]; bank: number; flap: number; fold: number; legs: number; head: number; peck: number };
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

/** The body's section at z (model metres): half-width, half-height, centre height (BODY, interpolated). */
function bodyAt(z: number): [number, number, number] {
  if (z <= BODY[0][0]) return [BODY[0][1], BODY[0][2], BODY[0][3]];
  for (let i = 0; i + 1 < BODY.length; i++) {
    const a = BODY[i], b = BODY[i + 1];
    if (z <= b[0]) {
      const t = (z - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
  }
  const l = BODY[BODY.length - 1];
  return [l[1], l[2], l[3]];
}

/** Where a wing's point lies with the wing folded (model metres; x the span out from the body, c the chord from
 *  the leading edge, top its upper surface): the arm closed up against the shoulder, the hand laid back along the
 *  flank with its leading edge low (the bend of the wing at the breast) and the primaries' tips crossed over the
 *  tail, past it by a few centimetres (his gull frame at Gibson Steps, australia-20260317-001, shows them so). The
 *  upper surface faces out, so its mantle grey, the secondaries' white tips along the top
 *  edge (the tertial crescent's place) and the black tips with their mirrors behind are what a standing bird shows. */
function foldedAt(side: number, x: number, c: number, top: boolean): { p: [number, number, number]; n: [number, number, number] } {
  const arm = x <= WRIST[0];
  const zf = arm ? 0.11 - ((x - 0.045) / (WRIST[0] - 0.045)) * 0.07 : 0.04 - ((x - WRIST[0]) / (0.71 - WRIST[0])) ** 0.85 * 0.395;
  const th = arm ? 0.12 + c * 1.0 : 0.1 + c * 1.0;
  const [rx, ry, yc] = bodyAt(Math.max(zf, -0.2));
  const lift = top ? 0.011 : 0.006;
  let px = side * (rx + lift) * Math.cos(th), py = yc + (ry + lift) * Math.sin(th);
  if (zf < -0.16) {
    // behind the body: the hands lie flat over the tail, the leading edge outside, the tips nearly meeting
    const t = Math.min(1, (-0.16 - zf) / 0.2);
    px = side * (0.005 + 0.034 * (1 - c) * (1 - 0.55 * t));
    py = 0.03 - 0.008 * t + 0.004 * c + (top ? 0.003 : 0);
  }
  const n: [number, number, number] = zf < -0.16 ? [0, 1, 0] : [side * Math.cos(th), Math.sin(th), 0];
  if (!top) { n[0] = -n[0]; n[1] = -n[1]; }
  return { p: [px, py, zf], n };
}

/** the legs' hip, model metres (x by side) */
const HIP: [number, number, number] = [0.03, -0.05, -0.02];
/** the standing bird's body centre above the ground on its feet, model metres: 9.6 cm at the silver gull's size, so
 *  its belly (STAND below) is about 4.4 cm up and the red tarsus (TARSUS) all of the leg that shows; a silver gull
 *  stands low (round seven; it was 10.3 cm on a thinner body, with 7 cm of leg showing) */
const STAND_H = 9.6 * 0.01 / (0.93 / 1.42);
/** the standing bird's tarsus, model metres (4.6 cm: the intertarsal joint just inside the belly's feathers) */
const TARSUS = 4.6 * 0.01 / (0.93 / 1.42);

// ---------------------------------------------------------------------------------------------------------------------
// THE STANDING BIRD'S OWN FORM (round seven; the brief P2: close up the standing bird was a faceted wedge with the
// fliers' big bill, stilt legs and its wingtips as two black spikes). The fliers keep the lathe above, untouched; a bird
// on the sand draws this body instead (part 5, swapped per instance by aBird2.z), folds its wings onto it (foldedStand)
// and closes its tail (STAND_TAIL). Drawn at the silver gull's size in centimetres (+z forward, +y up, the body's
// centre at 0) and scaled with the rest by the species' span. Its references: his frame at Gibson Steps
// (australia-20260317-001: a round white head on a short neck, a smooth breast, the white eye in a red ring, a slender
// red bill, the black wingtips with their white mirrors crossed over the tail and past it) and the field guides'
// figures: length 40 to 45 cm, the bill (exposed culmen) about 3.6 to 4.2 cm and 1 cm deep at the gonys, the tarsus
// about 5 cm, the iris white and the orbital ring, bill and legs red (Menkhorst et al., The Australian Bird Guide,
// 2017; Higgins and Davies, HANZAB vol. 3, 1996). Here: 41.5 cm bill tip to tail tip, the wingtips 3 cm past the
// tail, a bill of 3.9 cm, 0.8 cm deep at the gonys, 4.6 cm of tarsus showing, the crown about 19 cm over the sand,
// the eye 9 mm across. A bird on the sand also blackens the shared colours' mirror vertices on two rows near the tip and
// greys the trailing edge forward of the tertials (mat.colorNode), since folded they lie where they would read wrong.
// The surface is a smooth union of ellipsoids (body, breast, vent, head), a capsule (neck) and the bill's own sections,
// cut into 31 rings of 16 (each ring where its slice's outline meets rays from the slice's middle) with normals from
// the surface itself, so the body is round where the lathe was an octagon.

/** model metres a centimetre at the silver gull's size */
const CM = 0.01 / (0.93 / 1.42);
type V3 = [number, number, number];
/** an ellipsoid's distance (Quilez's bound), centre c, radii r, its long axis raised by `pitch` (radians, nose up) */
function ell(x: number, y: number, z: number, c: V3, r: V3, pitch = 0): number {
  let dy = y - c[1], dz = z - c[2];
  if (pitch) { const cp = Math.cos(pitch), sp = Math.sin(pitch); const a = dy * cp - dz * sp; dz = dy * sp + dz * cp; dy = a; }
  const dx = x - c[0];
  const k0 = Math.hypot(dx / r[0], dy / r[1], dz / r[2]), k1 = Math.hypot(dx / (r[0] * r[0]), dy / (r[1] * r[1]), dz / (r[2] * r[2]));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
}
function capsule(x: number, y: number, z: number, a: V3, b: V3, r: number): number {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - r;
}
const smin = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const sstep = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the bill's sections, cm: z, the culmen's height, the lower edge's (the gonys its lowest point), the half-width;
 *  its base (the feathers' edge) at z 14.6, the tip hooked a little */
const BILL: [number, number, number, number][] = [
  [13.9, 7.2, 5.6, 0.56], [14.6, 6.9, 5.78, 0.45], [15.5, 6.68, 5.76, 0.38], [16.5, 6.47, 5.69, 0.32],
  [17.3, 6.35, 5.57, 0.27], [17.9, 6.2, 5.68, 0.21], [18.25, 5.98, 5.67, 0.145], [18.5, 5.74, 5.61, 0.07],
];
/** the bill's section at z (Catmull-Rom through BILL): culmen, lower edge, half-width */
function billSec(z: number): [number, number, number] {
  const n = BILL.length;
  let i = 0;
  while (i < n - 2 && z > BILL[i + 1][0]) i++;
  const p0 = BILL[Math.max(0, i - 1)], p1 = BILL[i], p2 = BILL[i + 1], p3 = BILL[Math.min(n - 1, i + 2)];
  const t = Math.min(1, Math.max(0, (z - p1[0]) / (p2[0] - p1[0])));
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  return [cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2]), Math.max(0.02, cr(p0[3], p1[3], p2[3], p3[3]))];
}
function billD(x: number, y: number, z: number): number {
  const z0 = BILL[0][0], z1 = BILL[BILL.length - 1][0];
  const [top, bot, hw] = billSec(Math.min(z1, Math.max(z0, z)));
  const yc = (top + bot) / 2, hd = Math.max(0.02, (top - bot) / 2);
  const d = (Math.hypot(x / hw, (y - yc) / hd) - 1) * Math.min(hw, hd);
  const dz = Math.max(0, z - z1, z0 - z);
  return dz > 0 ? Math.hypot(Math.max(d, 0), dz) : d;
}
/** the body without its head: body, breast and vent */
function standCore(x: number, y: number, z: number): number {
  let d = ell(x, y, z, [0, 0.1, 0], [4.5, 4.75, 10.8], 0.08);
  d = smin(d, ell(x, y, z, [0, -0.6, 5.0], [4.3, 4.6, 6.3]), 2.5);
  return smin(d, ell(x, y, z, [0, 0.6, -9.8], [2.6, 2.4, 4.5]), 2.0);
}
/** the whole standing body but the bill: with the neck and the round head */
function standHead(x: number, y: number, z: number): number {
  const d = smin(standCore(x, y, z), capsule(x, y, z, [0, 2.0, 9.0], [0, 5.6, 11.7], 2.45), 2.0);
  return smin(d, ell(x, y, z, [0, 6.95, 12.25], [2.25, 2.45, 2.9]), 1.3);
}
/** the standing form leans forward and up a little (radians, about the body's centre): the back slopes down to the
 *  wingtips as a standing gull's does */
const TILT = 0.1;
const tcos = Math.cos(TILT), tsin = Math.sin(TILT);
/** a point of the tilted form into the form as drawn above (level), cm */
const untilt = (y: number, z: number): [number, number] => [y * tcos - z * tsin, y * tsin + z * tcos];
/** a point of the level form, tilted */
const tilt = (p: V3): V3 => [p[0], p[1] * tcos + p[2] * tsin, -p[1] * tsin + p[2] * tcos];
function standD(x: number, y: number, z: number): number {
  const [yy, zz] = untilt(y, z);
  return smin(standHead(x, yy, zz), billD(x, yy, zz), 0.45);
}
/** what the folded wings lie on: the body, and behind it the wings' own point over the tail (never drawn) */
function hugD(x: number, y: number, z: number): number {
  const [yy, zz] = untilt(y, z);
  return smin(standCore(x, yy, zz), ell(x, yy, zz, [0, 1.45, -14.4], [2.4, 1.55, 10.3]), 2.0);
}
function gradOf(f: (x: number, y: number, z: number) => number, p: V3): V3 {
  const h = 0.01;
  const g: V3 = [f(p[0] + h, p[1], p[2]) - f(p[0] - h, p[1], p[2]), f(p[0], p[1] + h, p[2]) - f(p[0], p[1] - h, p[2]), f(p[0], p[1], p[2] + h) - f(p[0], p[1], p[2] - h)];
  const l = Math.hypot(g[0], g[1], g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
}
const standGrad = (p: V3): V3 => gradOf(standD, p);
/** how far out along a ray the surface lies: f(t) < 0 inside; small steps, then halving */
function rayOut(f: (t: number) => number, tMax = 16): number {
  let d = f(0);
  if (d >= 0) return 0;
  let t0 = 0, t = 0;
  while (t < tMax) {
    t0 = t;
    t += Math.min(0.3, Math.max(0.03, -d * 0.5));
    d = f(t);
    if (d >= 0) break;
  }
  for (let i = 0; i < 20; i++) { const m = (t0 + t) / 2; if (f(m) < 0) t0 = m; else t = m; }
  return (t0 + t) / 2;
}
/** the middle of a slice's extent at x = 0 (cm), or null where the slice is empty */
function sliceMid(f: (x: number, y: number, z: number) => number, z: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let y = -8; y <= 13; y += 0.05) if (f(0, y, z) < 0) { if (y < lo) lo = y; hi = y; }
  return lo <= hi ? [(lo + hi) / 2, (hi - lo) / 2] : null;
}
/** the rings' places along the level body, cm: closer where the neck, the face and the bill change fast (each cut
 *  where the tilt puts that station on the body's axis, about the bill's height from the neck on) */
const STAND_Z = [-13.8, -13.2, -12.0, -10.5, -8.5, -6.2, -3.8, -1.4, 1.0, 3.2, 5.0, 6.8, 8.3, 9.4, 10.3, 11.0, 11.7, 12.4, 13.1,
  13.7, 14.2, 14.55, 14.85, 15.2, 15.7, 16.3, 16.9, 17.45, 17.9, 18.2, 18.4].map((z) => z * tcos - 6.3 * sstep(8, 12, z) * tsin);
const NSIDE = 16;
interface StandSlice { z: number; yc: number; rx: number; ry: number; ring: V3[] }
let standCache: StandSlice[] | null = null;
function standSlices(): StandSlice[] {
  if (standCache) return standCache;
  standCache = STAND_Z.map((z) => {
    const [yc, ry] = sliceMid(standD, z) ?? [0, 0];
    let rx = 0;
    const ring: V3[] = [];
    for (let j = 0; j < NSIDE; j++) {
      const a = (j / NSIDE) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      const t = rayOut((t) => standD(dx * t, yc + dy * t, z));
      ring.push([dx * t, yc + dy * t, z]);
      rx = Math.max(rx, Math.abs(dx * t));
    }
    return { z, yc, rx, ry, ring };
  });
  return standCache;
}
/** how much of the head's turn and peck a point takes: the head and bill whole, the neck between, the body none */
const standHeadWeight = (p: V3): number => { const [y, z] = untilt(p[1], p[2]); return sstep(8.6, 11.2, z) * sstep(1.5, 4.5, y); };
/** the head's turn is about the neck's foot, cm (y, z) */
const STAND_PIVOT: [number, number] = [tilt([0, 3.0, 10.0])[1], tilt([0, 3.0, 10.0])[2]];
function standColour(sp: GullSpecies, p: V3, g: V3): [number, number, number] {
  const [x, y, z] = p;
  const [yy, zz] = untilt(y, z);
  if (zz > 14.3 && billD(x, yy, zz) < standHead(x, yy, zz)) return sp.bill;
  // the mantle's grey between the folded wings
  if (g[1] > 0.3 && z > -12 && z < 7.5) return sp.mantle;
  return sp.white;
}
/** the eye on the head's side (his frame: a little above the gape, about 43% of the way from the bill's base to the
 *  back of the head): its place, normal, two tangents, and the head's section for the far widening */
function standEye(side: number): { p: V3; n: V3; u: V3; v: V3; w: V3 } {
  const [, y, z] = tilt([0, 7.4, 12.55]);
  const t = rayOut((t) => standD(side * t, y, z));
  const p: V3 = [side * t, y, z], n = standGrad(p);
  const ul = Math.hypot(n[2], n[0]) || 1;
  const u: V3 = [n[2] / ul, 0, -n[0] / ul];
  const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const s = standSlices().reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
  return { p, n, u, v, w: [s.yc, s.rx, s.ry] };
}
/** the standing bird's closed tail, cm, in the tail plate's order (left and right at its base, right and left at its
 *  end): narrower than the fliers' spread fan and under the wingtips */
const STAND_TAIL: V3[] = ([[-1.5, 1.3, -11.0], [1.5, 1.3, -11.0], [1.9, 0.1, -21.0], [-1.9, 0.1, -21.0]] as V3[]).map(tilt);
/** Where a wing's point lies folded on the standing body (model metres; x the span out, c the chord from the leading
 *  edge, ci its column, top its upper surface): the arm a rounded patch at the side of the breast (the bend of the
 *  wing in front), the hand back along the upper flank and over the rump, the primaries on the wings' own point over
 *  the tail (hugD), so both hands close to one point 3 cm past the tail's end; the leading edge low, the trailing edge
 *  high by the mantle; thickest a little above the lower edge (the coverts' and secondaries' stack). The upper surface
 *  faces out, so its grey, the secondaries' white tips along the top and the black tips with their mirrors behind
 *  are what a standing bird shows (his frame). */
function foldedStand(side: number, x: number, c: number, ci: number, top: boolean): { p: V3; n: V3 } {
  let z: number;
  if (x <= WRIST[0]) {
    const u = (x - 0.045) / (WRIST[0] - 0.045);
    // (the front edge rounded: farthest forward a third of the way up, the bend of the wing)
    const zf = c >= 0.35 ? 7.0 - 5.0 * ((c - 0.35) / 0.65) ** 1.6 : 7.0 - 2.0 * ((0.35 - c) / 0.35) ** 2;
    z = zf * (1 - u) + 2.4 * u;
  } else {
    // (the last stretch, past the mirrors to the black tip, drawn out: the tip black, the mirrors a spot before it)
    const v = (x - WRIST[0]) / (0.71 - WRIST[0]);
    z = 2.4 - 24.6 * v ** 0.7 - 2.5 * sstep(0.9, 1, v);
  }
  const thLow = z > 3 ? -0.05 : z > -10 ? -0.05 + 0.3 * sstep(3, -10, z) : 0.25 - 0.6 * sstep(-10, -15, z);
  const thHigh = 1.3 + 0.24 * sstep(-6, -14, z);
  const th = thLow + (thHigh - thLow) * c;
  // (z along the level form; its slice where the tilt has put it)
  const zt = -1.45 * tsin + z * tcos;
  const mid = sliceMid(hugD, zt);
  let s: V3;
  if (mid) {
    const dx = side * Math.cos(th), dy = Math.sin(th);
    const t = rayOut((t) => hugD(dx * t, mid[0] + dy * t, zt));
    s = [dx * t, mid[0] + dy * t, zt];
  } else s = tilt([0, 1.45, -24.7]);
  const n = gradOf(hugD, s);
  // (rising out of the body at the front row; the trailing edge laid flush on the mantle forward of the tertials,
  // where the shader greys its white, so the white shows only as their crescent at the back of the grey)
  const tuck = c > 0.99 && top ? 1 - sstep(-3, -6.5, z) : 0;
  const lift = top ? (0.15 + 0.3 * SHAPE[ci]) * (0.25 + 0.75 * sstep(0.045, 0.2, x)) * (1 - tuck) + 0.08 * tuck : -0.05;
  const p: V3 = [(s[0] + n[0] * lift) * CM, (s[1] + n[1] * lift) * CM, (s[2] + n[2] * lift) * CM];
  return { p, n: top ? n : [-n[0], -n[1], -n[2]] };
}
/** a walking step for a bird of the silver gull's size, metres */
const STEP_M = 0.055;

function gullGeometry(sp: GullSpecies, standing = false): THREE.BufferGeometry {
  const k = sp.span / 1.42;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const fold: number[] = [], foldN: number[] = [], wid: number[] = [];
  const out: number[] = []; // intended outward normal per triangle's first vertex (for winding)
  /** f: the folded place (wings) or a leg's or foot's own numbers; fn its folded normal; w the far widening's
   *  numbers (wings: mid-chord z, chord, thickness; body: centre height, half-width, half-height) */
  const vert = (x: number, y: number, z: number, c: [number, number, number], p: number,
    f: [number, number, number] = [x, y, z], fn: [number, number, number] = [0, 1, 0], w: [number, number, number] = [0, 0, 0]) => {
    pos.push(x * k, y * k, z * k);
    col.push(...c, p);
    fold.push(...f);
    foldN.push(...fn);
    wid.push(...w);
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
      ring.push(vert(rx * ca, yc + ry * sa, z, c, 0, undefined, undefined, [yc, rx, ry]));
    }
    rings.push(ring);
  }
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let j = 0; j < SIDES; j++) {
      const a = rings[r][j], b = rings[r][(j + 1) % SIDES], c = rings[r + 1][j], d = rings[r + 1][(j + 1) % SIDES];
      const am = ((j + 0.5) / SIDES) * Math.PI * 2;
      const o: [number, number, number] = [Math.cos(am), Math.sin(am), 0];
      tri(a, b, d, o);
      tri(a, d, c, o);
    }
  }
  {
    const [z0, rx0, ry0, y0] = BODY[0], [z1, rx1, ry1, y1] = BODY[BODY.length - 1];
    const tail = vert(0, y0, z0 - 0.01, sp.white, 0, undefined, undefined, [y0, rx0, ry0]);
    const tip = vert(0, y1 - 0.002, z1 + 0.008, sp.bill, 0, undefined, undefined, [y1, rx1, ry1]);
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
      // (its f: the standing bird's closed tail, STAND_TAIL; the fliers' spread fan is the position)
      const v = T.map(([x, y, z], i) => vert(x, y + dy, z, sp.white, 2,
        standing ? [STAND_TAIL[i][0] * CM, STAND_TAIL[i][1] * CM + dy, STAND_TAIL[i][2] * CM] : undefined));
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
          const f = standing ? foldedStand(side, x, c, ci, top) : foldedAt(side, x, c, top);
          row.push(vert(side * x, y, z, colr, 1, f.p, f.n, [(le + te) / 2, le - te, th * 1.35]));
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
  // the legs: a four-sided tube from the hip by the ankle (intertarsal joint) to the foot, placed by the vertex stage
  // (its f: side, place along it 0 | 0.5 | 1, angle round it); here in a nominal stance only for the winding
  for (const side of [1, -1]) {
    const ringsL: number[][] = [];
    for (const t of [0, 0.5, 1]) {
      const ring: number[] = [];
      for (let j = 0; j < 4; j++) {
        const a = (j / 4) * Math.PI * 2 + Math.PI / 4;
        const cy = HIP[1] + (-STAND_H - HIP[1]) * t;
        ring.push(vert(side * HIP[0] + Math.cos(a) * 0.006, cy, HIP[2] + Math.sin(a) * 0.006, sp.legs, 3, [side, t, a], [Math.cos(a), 0, Math.sin(a)]));
      }
      ringsL.push(ring);
    }
    for (let r = 0; r < 2; r++) {
      for (let j = 0; j < 4; j++) {
        const a = ringsL[r][j], b = ringsL[r][(j + 1) % 4], c = ringsL[r + 1][j], d = ringsL[r + 1][(j + 1) % 4];
        const am = ((j + 0.5) / 4) * Math.PI * 2 + Math.PI / 4;
        const o: [number, number, number] = [Math.cos(am), 0, Math.sin(am)];
        tri(a, b, d, o);
        tri(a, d, c, o);
      }
    }
    // the foot: three webbed toes forward, flat (its f: side, x, z about the foot's point)
    const F: [number, number][] = [[0, -0.01], [side * 0.026, 0.038], [0, 0.05], [-side * 0.021, 0.04]];
    const v = F.map(([fx, fz]) => vert(side * 0.034 + fx, -STAND_H, fz, sp.legs, 4, [side, fx, fz]));
    tri(v[0], v[1], v[2], [0, 1, 0]);
    tri(v[0], v[2], v[3], [0, 1, 0]);
  }
  // the standing bird's own body (part 5): only where an island has birds on the sand
  const n5: [number, number[]][] = [];
  if (standing) {
    const toM = (p: V3): V3 => [p[0] * CM, p[1] * CM, p[2] * CM];
    const SL = standSlices();
    const ringsS: number[][] = [];
    for (const s of SL) {
      const ring: number[] = [];
      for (const p of s.ring) {
        const g = standGrad(p);
        const v = vert(...toM(p), standColour(sp, p, g), 5, [standHeadWeight(p), 0, 0], [0, 1, 0], [s.yc * CM, s.rx * CM, s.ry * CM]);
        n5.push([v, g]);
        ring.push(v);
      }
      ringsS.push(ring);
    }
    const NS = ringsS[0].length;
    for (let r = 0; r + 1 < ringsS.length; r++) {
      for (let j = 0; j < NS; j++) {
        const a = ringsS[r][j], b = ringsS[r][(j + 1) % NS], c = ringsS[r + 1][j], d = ringsS[r + 1][(j + 1) % NS];
        const am = ((j + 0.5) / NS) * Math.PI * 2;
        const o: [number, number, number] = [Math.cos(am), Math.sin(am), 0];
        tri(a, b, d, o);
        tri(a, d, c, o);
      }
    }
    // the ends: the vent's point and the bill's tip
    const s0 = SL[0], s1 = SL[SL.length - 1];
    const e0: V3 = [0, s0.yc, s0.z - 0.3], e1: V3 = tilt([0, BILL[BILL.length - 1][2] + 0.04, BILL[BILL.length - 1][0] + 0.05]);
    const v0 = vert(...toM(e0), sp.white, 5, [0, 0, 0], [0, 1, 0], [s0.yc * CM, s0.rx * CM, s0.ry * CM]);
    const v1 = vert(...toM(e1), sp.bill, 5, [1, 0, 0], [0, 1, 0], [s1.yc * CM, s1.rx * CM, s1.ry * CM]);
    n5.push([v0, [0, 0, -1]], [v1, [0, 0, 1]]);
    for (let j = 0; j < NS; j++) {
      tri(ringsS[0][j], ringsS[0][(j + 1) % NS], v0, [0, 0, -1]);
      const L = ringsS[ringsS.length - 1];
      tri(L[j], L[(j + 1) % NS], v1, [0, 0, 1]);
    }
    // the eyes: a white iris with a black pupil in a red ring, laid on the head (a hint at 3 m: 9 mm across)
    for (const side of [1, -1]) {
      const e = standEye(side);
      const R = [0, 0.11, 0.155, 0.29, 0.33, 0.44];
      const iris: [number, number, number] = [0.72, 0.71, 0.64], pupil: [number, number, number] = [0.012, 0.012, 0.014];
      const C = [pupil, pupil, iris, iris, sp.bill, sp.bill];
      const SEG = 6;
      const ids: number[][] = [];
      R.forEach((r, ri) => {
        const ring: number[] = [];
        for (let j = 0; j < (ri === 0 ? 1 : SEG); j++) {
          const a = (j / SEG) * Math.PI * 2;
          const q: V3 = [0, 1, 2].map((i) => e.p[i] + (e.u[i] * Math.cos(a) + e.v[i] * Math.sin(a)) * r) as V3;
          const d = standD(...q), g = standGrad(q);
          const s: V3 = [0, 1, 2].map((i) => q[i] - g[i] * (d - 0.03)) as V3;
          const v = vert(...toM(s), C[ri], 5, [1, 0, 0], [0, 1, 0], [e.w[0] * CM, e.w[1] * CM, e.w[2] * CM]);
          n5.push([v, standGrad(s)]);
          ring.push(v);
        }
        ids.push(ring);
      });
      for (let j = 0; j < SEG; j++) tri(ids[0][0], ids[1][j], ids[1][(j + 1) % SEG], e.n);
      for (let r = 1; r + 1 < ids.length; r++) {
        for (let j = 0; j < SEG; j++) {
          const a = ids[r][j], b = ids[r][(j + 1) % SEG], c = ids[r + 1][j], d = ids[r + 1][(j + 1) % SEG];
          tri(a, b, d, e.n);
          tri(a, d, c, e.n);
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
  // (the colour and the part in one attribute: WebGPU allows eight vertex buffers, and the instances take two)
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 4));
  g.setAttribute('aFold', new THREE.Float32BufferAttribute(fold, 3));
  g.setAttribute('aFoldN', new THREE.Float32BufferAttribute(foldN, 3));
  g.setAttribute('aWide', new THREE.Float32BufferAttribute(wid, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // (the standing body's normals from its own surface, smooth across the rings)
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  for (const [v, n] of n5) nrm.setXYZ(v, n[0], n[1], n[2]);
  return g;
}
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------------------------------------------------------------
// the paths

/** samples in one loop (a standing bird's loop of 150 s: one every 73 ms) */
const S = 2048;
/** texture rows per bird: position and bank; heading and flap; fold, steps, head, pecks; legs, ground, contact, drift */
const ROWS = 4;
const G = 9.81;

interface Station { x: number; z: number; y: number; nx: number; nz: number; s: number; room: number; /** the same inland */ roomIn: number }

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
 *  above 15 m; smoothed along the coast. With `shoreLine`, the waterline instead (going out to sea from the line,
 *  the first point under half a metre after land), at the sea's level: the line a bird follows over the surf. */
function findBrink(ctx: IslandContext, coast: GullsOptions['coast'], shoreLine = false): Station[] {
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
    if (shoreLine) {
      // from the line out to sea: the first point back under half a metre after land (offshore rocks lie beyond)
      let w = NaN, land = false;
      for (let o = 0; o >= -150; o -= 1) {
        if (!inside(px - sx * o, pz - sz * o, 1)) continue;
        if (h(o) > 0.5) land = true;
        else if (land) { w = o; break; }
      }
      if (!Number.isNaN(w)) raw.push({ o: w, y: 0, px, pz });
      continue;
    }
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
    return { x: r.px - sx * o, z: r.pz - sz * o, y, nx: 0, nz: 0, s: 0, room: 0, roomIn: 0 };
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
    let roomIn = 0;
    while (roomIn < 400 && inside(st[i].x - nx * roomIn, st[i].z - nz * roomIn, 14)) roomIn += 2;
    st[i].roomIn = roomIn;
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
  return { x: L(a.x, b.x), z: L(a.z, b.z), y: L(a.y, b.y), nx: nx / nl, nz: nz / nl, s, room: L(a.room, b.room), roomIn: L(a.roomIn, b.roomIn) };
}

interface Loop { period: number; A: Float32Array; B: Float32Array; C: Float32Array; D: Float32Array; /** the share of the loop spent flapping */ duty: number; /** radians */ maxBank: number; /** a standing bird's least height over the ground in its flight, m */ clear?: number }

/** One bird's loop, flown and sampled at S even steps of its period. */
function flyLoop(ctx: IslandContext, st: Station[], o: GullsOptions, rand: () => number, sc: number, over: [number, number] | null, surf = false): Loop {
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
  // (over the surf: 12 to 32 m out from the waterline, 6 to 11 m up, gently)
  const d0 = ring ? dOver + B : surf ? 12 + rand() * 20 : 14 + rand() * 26;
  const h0 = ring ? 48 : surf ? 6 + rand() * 5 : 4 + rand() * 30;
  const C = surf ? 1.5 + rand() * 1.5 : 5 + rand() * 9, p3 = rand() * 6.28, C2 = 2 + rand() * 3, p4 = rand() * 6.28;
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
    // (and inland, where a brink runs near the slab's edge: the same soft limit, 25 m short of it)
    const limIn = -(b.roomIn - 25);
    if (d < limIn + 15) d = limIn + 15 * Math.exp((d - (limIn + 15)) / 15);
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
    const out = surf ? 1 : smoothstep01(0.35, 0.75, D[n]);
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
  return { period, A: Atex, B: Btex, C: new Float32Array(S * 4), D: new Float32Array(S * 4), duty, maxBank };
}
const smoothstep01 = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A track of keys (time, value), read between them linearly or eased. */
class Track {
  k: [number, number][] = [];
  constructor(v: number) { this.k.push([0, v]); }
  get last() { return this.k[this.k.length - 1][1]; }
  to(t: number, v: number) { this.k.push([t, v]); }
  at(t: number, ease = false): number {
    const k = this.k;
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i][0]) {
        const [t0, v0] = k[i - 1], [t1, v1] = k[i];
        let w = (t - t0) / Math.max(1e-9, t1 - t0);
        if (ease) w = w * w * (3 - 2 * w);
        return v0 + (v1 - v0) * w;
      }
    }
    return k[k.length - 1][1];
  }
}

/** One standing bird's loop: on the sand at its spot, looking round, pecking, a few steps now and then, and once a
 *  loop up into a low circle over the beach and the surf and down again where it began (so the loop closes). A gull
 *  walks at about two and a half steps a second, 7 to 8 cm a step for one of this size; it takes off and lands into
 *  the wind, a few hops and hard beats up, gliding in with its legs down for the last second or two, and folds its
 *  wings once down. Sampled at S steps of its period, as the fliers' loops are, with two more rows. */
function standLoop(ctx: IslandContext, o: GullsOptions, rand: () => number, spot: [number, number], period: number,
  drift: (x: number, z: number) => number): Loop {
  const k = o.species.span / 1.42;
  const hStand = STAND_H * k;
  const [wx, wz] = o.wind.toward;
  const wl = Math.hypot(wx, wz) || 1;
  /** upwind, the way it faces to take off and land */
  const psiU = Math.atan2(-wx / wl, -wz / wl);
  const ground = (x: number, z: number) => ctx.heightAt(x, z) + drift(x, z);
  const X = new Track(spot[0]), Z = new Track(spot[1]), PSI = new Track(psiU), WALK = new Track(0), PECK = new Track(0), HEAD = new Track(0);
  let t = 0;
  const hold = (d: number) => {
    t += d;
    for (const tr of [X, Z, PSI, WALK, PECK, HEAD]) tr.to(t, tr.last);
  };
  const head = (v: number, d = 0.25) => {
    for (const tr of [X, Z, PSI, WALK, PECK]) tr.to(t + d, tr.last);
    HEAD.to(t + d, v);
    t += d;
  };
  const STEP = STEP_M * (o.species.span / 0.93), CADENCE = 2.5;
  /** n steps (even), turning to psi' as it goes */
  const walk = (n: number, psi2: number, len = STEP) => {
    const d = n / CADENCE, psi0 = PSI.last, x0 = X.last, z0 = Z.last;
    let x = x0, z = z0;
    const m = Math.max(2, Math.round(d / 0.1));
    for (let j = 1; j <= m; j++) {
      const ps = psi0 + (psi2 - psi0) * (j / m);
      x += Math.sin(ps) * (len * n) / m;
      z += Math.cos(ps) * (len * n) / m;
      const tj = t + (d * j) / m;
      X.to(tj, x); Z.to(tj, z); PSI.to(tj, ps); WALK.to(tj, WALK.last + (n / 2) / m); PECK.to(tj, PECK.last); HEAD.to(tj, HEAD.last);
    }
    t += d;
  };
  const angTo = (a: number, b: number) => a + ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  // the flight: about 16 s; the rest after it 4 to 8 s
  const tFly = period - 16 - (4 + rand() * 4);
  hold(1 + rand() * 3);
  while (t < tFly - 6) {
    const r = rand();
    if (r < 0.34) {
      // stands and looks round: one to three turns of the head
      const n = 1 + Math.floor(rand() * 3);
      for (let j = 0; j < n; j++) { head((rand() * 2 - 1) * 1.3, 0.2 + rand() * 0.15); hold(0.6 + rand() * 2.2); }
      head(0, 0.25);
    } else if (r < 0.62) {
      // pecks at the sand: one to three
      const n = 1 + Math.floor(rand() * 3);
      for (let j = 0; j < n; j++) {
        const d = 0.38 + rand() * 0.1;
        for (const tr of [X, Z, PSI, WALK, HEAD]) tr.to(t + d, tr.last);
        PECK.to(t + d, PECK.last + 1);
        t += d;
        hold(0.15 + rand() * 0.35);
      }
    } else if (r < 0.85) {
      // a few steps, back toward its spot when it has strayed a metre and a half
      const x = X.last, z = Z.last, away = Math.hypot(x - spot[0], z - spot[1]);
      const psi2 = away > 1.5 ? angTo(PSI.last, Math.atan2(spot[0] - x, spot[1] - z) + (rand() - 0.5) * 0.6) : PSI.last + (rand() * 2 - 1) * 1.1;
      walk(2 * (1 + Math.floor(rand() * 4)), psi2);
    } else hold(1.5 + rand() * 3);
    hold(0.3 + rand() * 1.2);
  }
  // to face the wind: a few short steps turning on the spot, then stands
  walk(4, angTo(PSI.last, psiU), 0.025);
  if (t < tFly) hold(tFly - t);
  const tGround = t;

  // ---- the flight, as points every 1/50 s from the lift-off at P1 to the landing at the spot
  const P1: [number, number] = [X.last, Z.last];
  const ux = Math.sin(psiU), uz = Math.cos(psiU);
  const turn = rand() < 0.5 ? 1 : -1;
  const nx = -uz * turn, nz = ux * turn; // the side it circles to
  const R = 11 + rand() * 3, H = 4 + rand() * 3;
  const fl: { t: number; x: number; z: number; h: number }[] = [];
  const air = 7, wind = o.wind.speed;
  // lift-off: a hop and hard beats up to 1.6 m in the first 1.4 s, ground speed rising to about 4 m/s into the
  // wind, and on out to sea for a second more before it turns (so its circle lies over the beach and the surf, clear
  // of the cliff's foot)
  let ft = 0, fx = P1[0], fz = P1[1];
  const T1 = 2.4;
  for (let j = 0; j <= 70; j++) {
    const tau = (j / 70) * T1, v = 0.6 + 3.6 * smoothstep01(0, 1.4, tau);
    if (j > 0) { fx += ux * v * (T1 / 70); fz += uz * v * (T1 / 70); }
    fl.push({ t: ft + tau, x: fx, z: fz, h: 1.6 * smoothstep01(0.05, 1.4, tau) ** 0.8 + 0.4 * smoothstep01(1.4, T1, tau) });
  }
  ft += T1;
  // the circle: from where the lift-off ends round to 5 m short of the spot (upwind), its centre moving between
  const L5 = 5;
  const Pa: [number, number] = [fx, fz], Pb: [number, number] = [spot[0] - ux * L5, spot[1] - uz * L5];
  const Ca: [number, number] = [Pa[0] + nx * R, Pa[1] + nz * R], Cb: [number, number] = [Pb[0] + nx * R, Pb[1] + nz * R];
  const NP = 2000;
  let px = Pa[0], pz = Pa[1];
  for (let j = 1; j <= NP; j++) {
    const ph = (j / NP) * Math.PI * 2, w = smoothstep01(0, 1, j / NP);
    const cx = Ca[0] + (Cb[0] - Ca[0]) * w, cz = Ca[1] + (Cb[1] - Ca[1]) * w;
    const x = cx - nx * R * Math.cos(ph) + ux * R * Math.sin(ph), z = cz - nz * R * Math.cos(ph) + uz * R * Math.sin(ph);
    const ds = Math.hypot(x - px, z - pz), hx = (x - px) / (ds || 1), hz = (z - pz) / (ds || 1);
    const v = air + wind * (hx * wx + hz * wz) / wl;
    ft += ds / Math.max(2, v);
    fl.push({ t: ft, x, z, h: 2 + (H - 2) * Math.sin(ph / 2) ** 1.3 - 0.4 * smoothstep01(0.7, 1, j / NP) });
    px = x; pz = z;
  }
  // the landing: 5 m into the wind, gliding down and slowing from about 4 m/s to a step
  const T3 = 2.4;
  for (let j = 1; j <= 120; j++) {
    const tau = j / 120, s = 1 - (1 - tau) ** 2; // distance covered: fast at first, slowing
    fl.push({ t: ft + tau * T3, x: Pb[0] + ux * L5 * s, z: Pb[1] + uz * L5 * s, h: 1.6 * (1 - smoothstep01(0, 1, tau)) ** 1.1 });
  }
  ft += T3;
  const tLand = tGround + ft;
  // kept clear of the ground: at least a metre over it in the circle (the talus behind the beach), smoothly
  const hNeed = fl.map((p, j) => (j > 70 && j < fl.length - 120 ? ctx.heightAt(p.x, p.z) + 1 - (ground(spot[0], spot[1])) : -Infinity));
  const hy = fl.map((p, j) => Math.max(p.h, hNeed[j]));
  for (let pass = 0; pass < 4; pass++) {
    const tmp = hy.slice();
    for (let j = 1; j + 1 < hy.length; j++) {
      let a = 0, c = 0;
      for (let m = -25; m <= 25; m++) { const jj = j + m; if (jj >= 0 && jj < hy.length) { a += tmp[jj]; c++; } }
      hy[j] = j > 70 && j < fl.length - 120 ? Math.max(a / c, hNeed[j]) : hy[j];
    }
  }
  const flyAt = (tt: number) => {
    let lo = 0, hi = fl.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (fl[m].t <= tt) lo = m; else hi = m; }
    const a = fl[lo], b = fl[hi], w = Math.min(1, Math.max(0, (tt - a.t) / Math.max(1e-9, b.t - a.t)));
    return [a.x + (b.x - a.x) * w, hy[lo] + (hy[hi] - hy[lo]) * w, a.z + (b.z - a.z) * w];
  };

  // ---- sampled
  const dt = period / S;
  const A = new Float32Array(S * 4), B = new Float32Array(S * 4), C = new Float32Array(S * 4), D = new Float32Array(S * 4);
  const P = new Float64Array(S * 3);
  const g0 = ground(spot[0], spot[1]), g1 = ground(P1[0], P1[1]);
  let clear = Infinity;
  for (let n = 0; n < S; n++) {
    const tt = n * dt;
    let x: number, y: number, z: number;
    if (tt < tGround) { x = X.at(tt); z = Z.at(tt); y = ground(x, z) + hStand; }
    else if (tt < tLand) {
      const f = flyAt(tt - tGround);
      x = f[0]; z = f[2];
      // the height over the ground it rose from, eased over to its spot's for the landing; never into the sand
      const u = smoothstep01(0, tLand - tGround, tt - tGround);
      y = Math.max(g1 * (1 - u) + g0 * u + f[1], ground(x, z)) + hStand;
      if (tt - tGround > 2 && tLand - tt > 2) clear = Math.min(clear, y - ctx.heightAt(x, z));
    } else { x = spot[0]; z = spot[1]; y = g0 + hStand; }
    P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z;
  }
  const at = (n: number, c: number) => P[(((n % S) + S) % S) * 3 + c];
  const cn = rand() * 6.28;
  const bank = new Float64Array(S);
  for (let n = 0; n < S; n++) {
    const tt = n * dt;
    const inAir = tt > tGround && tt < tLand;
    let fx2: number, fy2: number, fz2: number;
    if (!inAir) {
      const ps = tt < tGround ? PSI.at(tt) : psiU;
      fx2 = Math.sin(ps); fy2 = 0; fz2 = Math.cos(ps);
    } else {
      const vx = at(n + 1, 0) - at(n - 1, 0), vy = at(n + 1, 1) - at(n - 1, 1), vz = at(n + 1, 2) - at(n - 1, 2);
      const vh = Math.hypot(vx, vz);
      // slow near the ground the heading is the wind's
      const w = Math.min(1, vh / (2 * dt) / 2);
      fx2 = (vh > 1e-9 ? vx / vh : ux) * w + ux * (1 - w); fz2 = (vh > 1e-9 ? vz / vh : uz) * w + uz * (1 - w);
      const l = Math.hypot(fx2, fz2) || 1;
      fx2 /= l; fz2 /= l;
      fy2 = Math.max(-0.3, Math.min(0.3, vy / Math.max(1e-6, Math.hypot(vx, vy, vz)))) * w;
      const H6 = 6;
      const ax = (at(n + H6, 0) - 2 * at(n, 0) + at(n - H6, 0)) / (H6 * H6 * dt * dt), az = (at(n + H6, 2) - 2 * at(n, 2) + at(n - H6, 2)) / (H6 * H6 * dt * dt);
      // (right of the heading: forward x up)
      bank[n] = Math.max(-0.8, Math.min(0.8, Math.atan((ax * -fz2 + az * fx2) / G))) * w;
    }
    const fl2 = Math.hypot(fx2, fy2, fz2) || 1;
    B[n * 4] = fx2 / fl2; B[n * 4 + 1] = fy2 / fl2; B[n * 4 + 2] = fz2 / fl2;
    // the beat: hard up off the ground, flap-gliding round (a light wind, no lift over a beach), braking beats in
    const ta = tt - tGround, tl = tLand - tt;
    let f = 0;
    if (inAir) {
      const spell = smoothstep01(-0.2, 0.3, Math.sin(((tt) * Math.PI * 2) / 2.6 + cn));
      f = ta < 2.4 ? 1 : tl < 0.7 ? 0.75 : tl < 2.4 ? 0 : 0.85 * spell;
    }
    B[n * 4 + 3] = f;
    // the wings: open just before the hop, folded a moment after touching down
    const fold = tt < tGround ? 1 - smoothstep01(tGround - 0.25, tGround, tt) : tt < tLand ? 0 : smoothstep01(tLand + 0.15, tLand + 0.8, tt);
    C[n * 4] = fold;
    C[n * 4 + 1] = tt < tGround ? WALK.at(tt) : WALK.last;
    C[n * 4 + 2] = tt < tGround ? HEAD.at(tt, true) : 0;
    C[n * 4 + 3] = tt < tGround ? PECK.at(tt) : PECK.last;
    // the legs: tucked up a second after lift-off, down again for the last second and a half
    const legs = !inAir ? 1 : Math.max(1 - smoothstep01(0.8, 1.8, ta), 1 - smoothstep01(1.5, 2.3, tl));
    const contact = tt < tGround + 0.12 || tt >= tLand ? 1 : tl < 0.12 ? 1 - tl / 0.12 : ta < 0.22 ? 1 - (ta - 0.12) / 0.1 : 0;
    const x = P[n * 3], z = P[n * 3 + 2];
    D[n * 4] = legs; D[n * 4 + 1] = ctx.heightAt(x, z); D[n * 4 + 2] = contact; D[n * 4 + 3] = drift(x, z);
    A[n * 4] = x; A[n * 4 + 1] = P[n * 3 + 1]; A[n * 4 + 2] = z;
  }
  // the bank smoothed over 0.4 s
  const R2 = Math.max(1, Math.round(0.2 / dt));
  for (let n = 0; n < S; n++) {
    let a = 0;
    for (let j = -R2; j <= R2; j++) a += bank[(n + j + S) % S];
    A[n * 4 + 3] = a / (2 * R2 + 1) + (tLandSafe(n * dt, tGround, tLand) ? 0.03 * Math.sin(n * dt * 2.1 + cn) : 0);
  }
  let duty = 0;
  for (let n = 0; n < S; n++) duty += B[n * 4 + 3] > 0.5 ? 1 / S : 0;
  let maxBank = 0;
  for (let n = 0; n < S; n++) maxBank = Math.max(maxBank, Math.abs(A[n * 4 + 3]));
  return { period, A, B, C, D, duty, maxBank, clear };
}
const tLandSafe = (t: number, t0: number, t1: number) => t > t0 + 1.5 && t < t1 - 1.5;

// ---------------------------------------------------------------------------------------------------------------------

/** The gulls of an island, or null with ?gulls=off (or ?touches=off; touches/switch.ts). Call from the island's build: the mesh goes into ctx.world there,
 *  so the reveal compiles it. */
export function createGulls(ctx: IslandContext, o: GullsOptions): Gulls | null {
  const q = ctx.query;
  const sw = q.get('gulls');
  if (!touchOn(q, 'gulls')) return null;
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
  const nSurf = Math.min(count - 1, o.surf ?? 0), nBrink = count - nSurf;
  const loops: Loop[] = [];
  for (let i = 0; i < nBrink; i++) {
    const isOver = i === 0 && overS >= 0;
    const lo = 75, hi = smax - 75;
    let sc = isOver ? overS : lo + ((i + 0.3 + rand() * 0.4) / nBrink) * (hi - lo);
    sc = Math.min(hi, Math.max(lo, sc));
    loops.push(flyLoop(ctx, st, o, rand, sc, isOver ? o.over! : null));
  }
  if (nSurf > 0) {
    const ss = findBrink(ctx, o.coast, true);
    const sm = ss[ss.length - 1].s;
    for (let i = 0; i < nSurf; i++) loops.push(flyLoop(ctx, ss, o, rand, 90 + ((i + 0.3 + rand() * 0.4) / nSurf) * (sm - 180), null, true));
  }
  // the extra fliers: after the island's own (and its surf birds), from their own seed
  // (?gulls=<n> sets the whole count: no extras then)
  const nExtra = sw && Number.isFinite(Number(sw)) ? 0 : Math.max(0, Math.round(o.extra?.count ?? 0));
  if (nExtra > 0) {
    const rand2 = rng((o.seed ?? 1663) + 7919);
    for (let i = 0; i < nExtra; i++) {
      const lo = 75, hi = smax - 75;
      const sc = lo + ((i + 0.5 + (rand2() - 0.5) * 0.4) / nExtra) * (hi - lo);
      loops.push(flyLoop(ctx, st, o, rand2, Math.min(hi, Math.max(lo, sc)), null));
    }
  }
  // the standing birds, after the fliers
  const spots = o.standing?.spots ?? [];
  const drift = o.standing?.drift?.at ?? (() => 0);
  const nFly = loops.length;
  for (const spot of spots) loops.push(standLoop(ctx, o, rand, spot, (o.standing?.period ?? 150) * (0.9 + rand() * 0.2), drift));
  const n = loops.length;
  const data = new Float32Array(S * 4 * ROWS * n);
  loops.forEach((l, i) => {
    [l.A, l.B, l.C, l.D].forEach((r, j) => data.set(r, (ROWS * i + j) * S * 4));
  });
  const tex = new THREE.DataTexture(data, S, ROWS * n, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  ctx.onDispose(() => tex.dispose());

  // ---- the mesh
  const base = gullGeometry(o.species, spots.length > 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const name of Object.keys(base.attributes)) geo.setAttribute(name, base.attributes[name]);
  const bird = new Float32Array(n * 4), bird2 = new Float32Array(n * 4);
  loops.forEach((l, i) => {
    bird.set([i, l.period, rand() * l.period, o.species.beatHz * (0.93 + rand() * 0.14)], i * 4);
    // (z: 1 for a bird on the sand, which draws the standing body, its closed tail and short legs)
    bird2.set([rand() * 6.283, rand() * 6.283, i >= nFly ? 1 : 0, i >= nFly - nExtra && i < nFly ? 1 : 0], i * 4);
  });
  geo.setAttribute('aBird', new THREE.InstancedBufferAttribute(bird, 4));
  geo.setAttribute('aBird2', new THREE.InstancedBufferAttribute(bird2, 4));
  geo.instanceCount = n;

  const uTime = uniform(0);
  const k = o.species.span / 1.42;
  const fade = o.standing?.drift?.fade ?? [1e9, 2e9];
  /** the loop's rows for the instance's bird at the clock: A, B, C, D, with the counters held across the seam */
  const rowsAt = (bx: N, by: N, bz: N, plain = false) => {
    const V = (n: N): N => (plain ? n : n.toVar());
    const row = bx.mul(ROWS);
    const tt = V((uTime as N).add(bz));
    const f = V(fract(tt.div(by)).mul(S));
    const i0 = floor(f), w = f.sub(i0), i1 = mod(i0.add(1), S);
    const at = (i: N, r: N) => textureLoad(tex, ivec2(vec2(i.add(0.25), r.add(0.25)))) as N;
    const A = V(mix(at(i0, row), at(i1, row), w));
    const B = V(mix(at(i0, row.add(1)), at(i1, row.add(1)), w));
    const C0 = V(at(i0, row.add(2))), C1 = V(at(i1, row.add(2)));
    const C = V(mix(C0, C1, w));
    const dW = C1.y.sub(C0.y), dP = C1.w.sub(C0.w);
    const walkN = V(C0.y.add(select(abs(dW).greaterThan(1), float(0), dW).mul(w)));
    const peckN = V(C0.w.add(select(abs(dP).greaterThan(1), float(0), dP).mul(w)));
    const D = V(mix(at(i0, row.add(3)), at(i1, row.add(3)), w));
    // metres a device pixel at the bird, and how much of the beach's drifts the ground takes there (cdlod.ts's rule)
    const P11 = (cameraProjectionMatrix as N).element(1).element(1);
    const mPx = V((cameraPosition as N).distance(A.xyz).mul(2).div(P11.mul((screenSize as N).y)));
    const near = float(1).sub(smoothstep(fade[0], fade[1], mPx));
    // on the ground the bird stands on the ground as drawn: its drifts as far as they are drawn
    const adj = D.w.mul(near.sub(1)).mul(D.z);
    const groundY = V(D.y.add(D.w.mul(near)));
    return { tt, A, B, C, D, walkN, peckN, mPx, adj, groundY };
  };
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  {
    // a bird on the sand: of the hand's white only the mirrors of one row (x 0.665) stay; folded, the shared colours'
    // other mirror vertices (rows 0.635 and 0.69) lie close before the tip, so the wing ended in a white smear; now
    // the tip is black with one white mirror before it (his frame). The fliers' colours as made
    const ac = attribute('aColor', 'vec4') as N, b2 = attribute('aBird2', 'vec4') as N;
    const ax = abs((attribute('position', 'vec3') as N).x).div(o.species.span / 1.42);
    const keep = step(0.655, ax).mul(step(ax, 0.675));
    const isW = step(0.5, ac.x).mul(step(0.5, ac.w)).mul(step(ac.w, 1.5)).mul(step(0.5, b2.z));
    const row = step(0.6, ax).mul(float(1).sub(keep)).mul(isW);
    // (and the trailing edge's white tucked under the mantle, forward of the tertials' crescent, grey: aFold.z is
    // where it lies folded)
    const tucked = step(ax, 0.47).mul(step(-3.5 * CM, (attribute('aFold', 'vec3') as N).z)).mul(isW);
    mat.colorNode = select(row.greaterThan(0.5), vec3(...o.species.tips), select(tucked.greaterThan(0.5), vec3(...o.species.mantle), ac.xyz)).toVarying();
  }
  {
    const hx = ctx.slab.width / 2, hz = ctx.slab.depth / 2;
    const inSlab = abs(positionWorld.x).lessThan(hx).and(abs(positionWorld.z).lessThan(hz));
    // (an extra flier, aBird2.w 1, dissolves in with `extra.fade`: a fixed screen pattern, each pixel in once)
    const fadeU = o.extra?.fade ? (o.extra.fade as N) : null;
    mat.maskNode = fadeU
      ? inSlab.and((attribute('aBird2', 'vec4') as N).w.lessThan(0.5).or(fract(fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715))).mul(52.9829189)).lessThan(fadeU)))
      : inSlab;
  }
  const STRIDE = (1.2 * STEP_M * (o.species.span / 0.93)) / k;
  const place = Fn(() => {
    const b = attribute('aBird', 'vec4') as N, b2 = attribute('aBird2', 'vec4') as N;
    const { tt, A, B, C, D, walkN, peckN, mPx, adj, groundY } = rowsAt(b.x, b.y, b.z);
    const Fw = (normalize(B.xyz) as N).toVar() as N;
    const bank = A.w, flap = B.w, fold = C.x, legs = D.x, contact = D.z;
    // the body's frame: forward, the banked up, and across (the model's +x: up x forward)
    const R = (normalize(cross(Fw, vec3(0, 1, 0))) as N).toVar() as N;
    const U = cross(R, Fw) as N;
    const cb = cos(bank), sb = sin(bank);
    const U2 = U.mul(cb).add(R.mul(sb)).toVar() as N;
    const X = (cross(U2, Fw) as N).toVar() as N;

    const part = (attribute('aColor', 'vec4') as N).w;
    const aF = attribute('aFold', 'vec3') as N, aFN = attribute('aFoldN', 'vec3') as N, aW = attribute('aWide', 'vec3') as N;
    const p = positionLocal.toVar(), nl = normalLocal.toVar();
    const isBody = float(1).sub(step(0.5, part));
    const isWing = step(0.5, part).mul(step(part, 1.5));
    const isLeg = step(2.5, part).mul(step(part, 3.5));
    const is5 = step(4.5, part); // the standing body
    const isFoot = step(3.5, part).mul(float(1).sub(is5));
    const stander = b2.z.greaterThan(0.5);
    // far off, every part held at least about a device pixel and a third across (a sliver under a pixel twinkles
    // as the samples catch it or miss it); the span stays true
    const wMin = mPx.mul(1.3 / k).toVar();
    const sg = sign(p.x);
    const ax = abs(p.x).div(k), py0 = p.y.div(k), pz0 = p.z.div(k);
    const pz = aW.x.add(pz0.sub(aW.x).mul(max(float(1), wMin.div(max(aW.y, 1e-4)))));
    const py = float(SHOULDER[1]).add(py0.sub(SHOULDER[1]).mul(max(float(1), wMin.mul(0.5).div(max(aW.z, 1e-4)))));

    // the wing: the arm about the shoulder, the hand about the wrist (swept back, then bent), by the beat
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
    const wingS = vec3(sg.mul(u3.add(SHOULDER[0])), v3.add(SHOULDER[1]), z1);
    // the normal through the same turns
    const nu = sg.mul(nl.x), nv = nl.y, nz = nl.z;
    const snu = nu.mul(cs).add(nz.mul(ss)), snz = nu.negate().mul(ss).add(nz.mul(cs));
    const bnu = snu.mul(c2).sub(nv.mul(s2)), bnv = snu.mul(s2).add(nv.mul(c2));
    const nu1 = mix(nu, bnu, hand), nv1 = mix(nv, bnv, hand), nz1 = mix(nz, snz, hand);
    const nu3 = nu1.mul(c1).sub(nv1.mul(s1)), nv3 = nu1.mul(s1).add(nv1.mul(c1));
    const wingN = vec3(sg.mul(nu3), nv3, nz1);
    // folded on the ground (the folded place made with the geometry)
    const wingP = mix(wingS, aF, fold), wingNf = mix(wingN, aFN, fold);

    // the body: widened far off; on the ground the head raised on its neck, turned to look round and down to peck
    const bx = p.x.div(k).mul(max(float(1), wMin.div(max(aW.y.mul(2), 1e-4))));
    const by = aW.x.add(py0.sub(aW.x).mul(max(float(1), wMin.div(max(aW.z.mul(2), 1e-4)))));
    // (the standing body: its head's share made with it, aFold.x; its head built raised, lowered only in flight)
    const hw = select(is5.greaterThan(0.5), aF.x, smoothstep(0.11, 0.17, pz0).mul(isBody));
    const pk = sin(fract(peckN).mul(Math.PI)).toVar();
    const hp = pk.mul(select(is5.greaterThan(0.5), float(0.75), float(1.25))).mul(hw), hy = C.z.mul(hw);
    const hr = select(is5.greaterThan(0.5), fold.sub(1).mul(0.025), fold.mul(0.035)).mul(hw);
    const pvY = select(is5.greaterThan(0.5), float(STAND_PIVOT[0] * CM), float(0.035)), pvZ = select(is5.greaterThan(0.5), float(STAND_PIVOT[1] * CM), float(0.13));
    const qy = by.add(hr).sub(pvY), qz = pz0.sub(select(is5.greaterThan(0.5), fold.sub(1).mul(0.01), fold.mul(0.01)).mul(hw)).sub(pvZ);
    const cph = cos(hp), sph = sin(hp), cy = cos(hy), sy = sin(hy);
    const ry1 = qy.mul(cph).sub(qz.mul(sph)), rz1 = qy.mul(sph).add(qz.mul(cph));
    const bodyP = vec3(bx.mul(cy).add(rz1.mul(sy)), ry1.add(pvY), bx.negate().mul(sy).add(rz1.mul(cy)).add(pvZ));
    const ny1 = nl.y.mul(cph).sub(nl.z.mul(sph)), nz1b = nl.y.mul(sph).add(nl.z.mul(cph));
    const bodyN = vec3(nl.x.mul(cy).add(nz1b.mul(sy)), ny1, nl.x.negate().mul(sy).add(nz1b.mul(cy)));

    // the legs and feet: from the hip to a foot on the ground (its place in the step), or tucked up in flight
    const side = aF.x;
    const lph = fract(walkN.add(select(side.greaterThan(0), float(0), float(0.5))));
    const stance = lph.lessThan(0.6);
    const zf = select(stance, float(STRIDE / 2).sub(lph.div(0.6).mul(STRIDE)), float(-STRIDE / 2).add(lph.sub(0.6).div(0.4).mul(STRIDE)));
    const lift = select(stance, float(0), sin(lph.sub(0.6).div(0.4).mul(Math.PI)).mul(0.03));
    const gRel = groundY.sub(A.y.add(adj)).div(k);
    const H = vec3(side.mul(HIP[0]), HIP[1], HIP[2]);
    const Fg = vec3(side.mul(0.034), gRel.add(0.004).add(lift), zf);
    const Fa = H.add(vec3(0, legs.mul(-0.11).sub(0.01), legs.mul(-0.045)));
    const Ft = mix(Fa, Fg, contact).toVar() as N;
    // (on the sand the standing bird's intertarsal joint is a tarsus over its foot, just in the belly's feathers)
    const J0 = H.add(Ft).mul(0.5).add(vec3(0, 0, -0.02));
    const J = select(stander, mix(J0, vec3(side.mul(0.032), Ft.y.add(TARSUS), Ft.z.sub(0.006)), contact), J0);
    const tL = aF.y, ang = aF.z;
    const ringC = select(tL.lessThan(0.25), H, select(tL.lessThan(0.75), J, Ft));
    const rr = select(tL.lessThan(0.25), select(stander, float(0.006), float(0.011)), select(stander, float(0.004), float(0.0055)));
    const legP = ringC.add(vec3(cos(ang).mul(rr), 0, sin(ang).mul(rr)));
    const legN = vec3(cos(ang), 0, sin(ang));
    const footP = Ft.add(vec3(aF.y, 0.003, aF.z).mul(max(legs, 0.05)));

    // (the tail as made; a bird on the sand closes it as it folds its wings, aFold)
    const tailP = select(stander.and(part.lessThan(2.5)), mix(p.div(k), aF, fold), p.div(k));
    let lp = mix(mix(bodyP, wingP, isWing), tailP, step(1.5, part).mul(float(1).sub(is5))) as N;
    let ln = mix(mix(bodyN, wingNf, isWing), nl, step(1.5, part).mul(float(1).sub(is5))) as N;
    // the body tips forward to peck, about the hip
    const bp = pk.mul(0.45);
    const cbp = cos(bp), sbp = sin(bp);
    const ly = lp.y.sub(HIP[1]), lz = lp.z.sub(HIP[2]);
    lp = vec3(lp.x, ly.mul(cbp).sub(lz.mul(sbp)).add(HIP[1]), ly.mul(sbp).add(lz.mul(cbp)).add(HIP[2]));
    ln = vec3(ln.x, ln.y.mul(cbp).sub(ln.z.mul(sbp)), ln.y.mul(sbp).add(ln.z.mul(cbp)));
    lp = mix(mix(lp, legP, isLeg), footP, isFoot).mul(k);
    // a flier draws the lathe, a bird on the sand its own body: the other one's triangles all go to one point
    lp = select(select(stander, isBody, is5).greaterThan(0.5), vec3(0, 0, 0), lp);
    ln = normalize(mix(mix(ln, legN, isLeg), vec3(0, 1, 0), isFoot));
    // (the body rides a little against the stroke)
    const bob = flap.mul(0.012).mul(sp).negate().mul(k);
    const base = vec3(A.x, A.y.add(adj), A.z);
    positionLocal.assign(base.add(X.mul(lp.x)).add(U2.mul(lp.y.add(bob))).add(Fw.mul(lp.z)));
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
  // THE FLOOR (governor.ts; engine-r7 part B): the gulls stand down while the island is at its floor (?floorshed=)
  const standing: THREE.Object3D[] = [mesh];
  ctx.onDispose(() => { geo.dispose(); base.dispose(); mat.dispose(); });

  // ---- the standing birds' soft shadows on the sand: under the body, and the sun's (if the sun reaches the spot)
  const lits: number[] = [];
  if (spots.length) {
    const sg2 = new THREE.InstancedBufferGeometry();
    sg2.setIndex([0, 2, 1, 0, 3, 2]); // (facing up)
    sg2.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    const sb = new Float32Array(spots.length * 4);
    const L = ctx.sunDirection, Lh = Math.hypot(L.x, L.z) || 1;
    spots.forEach((sp2, j) => {
      // lit: the sun's ray from 15 cm over the spot clears the ground for 400 m
      let lit = 1;
      const y0 = ctx.heightAt(sp2[0], sp2[1]) + 0.15;
      for (let d = 1; d < 400 && lit; d += 1) {
        const x = sp2[0] + (L.x / Lh) * d, z = sp2[1] + (L.z / Lh) * d;
        if (Math.abs(x) > ctx.slab.width / 2 || Math.abs(z) > ctx.slab.depth / 2) break;
        if (ctx.heightAt(x, z) > y0 + (d * L.y) / Lh) lit = 0;
      }
      const i = nFly + j;
      lits[j] = lit;
      sb.set([i, loops[i].period, bird[i * 4 + 2], lit], j * 4);
    });
    sg2.setAttribute('aBird', new THREE.InstancedBufferAttribute(sb, 4));
    sg2.instanceCount = spots.length;
    const smat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    smat.blending = THREE.CustomBlending;
    smat.blendSrc = THREE.ZeroFactor;
    smat.blendDst = THREE.SrcColorFactor;
    smat.fog = false;
    smat.toneMapped = false;
    const uSun = uniform(ctx.sunDirection);
    const ks = o.species.span / 0.93;
    // (plain nodes, not a Fn: what the fragment needs goes to it as varyings, the fountains' way)
    const b = attribute('aBird', 'vec4') as N;
    const { A, B, adj, groundY } = rowsAt(b.x, b.y, b.z, true);
    const sun = uSun as N;
    const hb = max(A.y.add(adj).sub(groundY).sub(STAND_H * k), 0);
    const offOf = (h: N) => sun.xz.negate().div(max(sun.y, 0.2)).mul(h.add(STAND_H * k * 0.7));
    const fwv = normalize(vec2(B.x, B.z).add(vec2(1e-5, 0)));
    const pxz = A.xz.add(offOf(hb).mul(0.5)).add((positionLocal as N).xz.mul(0.32 * ks));
    smat.positionNode = vec3(pxz.x, groundY.add(0.012), pxz.y);
    const vFoot = varying(vec4(A.x, A.z, hb, b.w), 'vGullFoot') as N, vHead = varying(fwv, 'vGullHead') as N, vXZ = varying(pxz, 'vGullXZ') as N;
    {
      const foot = vFoot.xy, h = vFoot.z, lit = vFoot.w;
      const fw = vHead, rt = vec2(fw.y.negate(), fw.x);
      const d0 = vXZ.sub(foot);
      const e0 = d0.dot(fw).div(0.12 * ks).pow(2).add(d0.dot(rt).div(0.065 * ks).pow(2));
      const under = e0.mul(-2).exp().mul(0.32).mul(h.div(-0.15).exp());
      const d1 = d0.sub(offOf(h));
      const e1 = d1.dot(fw).div(0.14 * ks).pow(2).add(d1.dot(rt).div(0.06 * ks).pow(2));
      const cast = e1.mul(-1.6).exp().mul(0.5).mul(lit).mul(h.div(-0.35).exp());
      smat.colorNode = vec3(float(1).sub(under).mul(float(1).sub(cast)));
    }
    const smesh = new THREE.Mesh(sg2, smat);
    smesh.name = 'gulls (shadows on the sand)';
    smesh.frustumCulled = false;
    smesh.castShadow = false;
    smesh.receiveShadow = false;
    smesh.renderOrder = ctx.order.afterWater;
    ctx.world.add(smesh);
    standing.push(smesh);
    ctx.onDispose(() => { sg2.dispose(); smat.dispose(); });
  }

  // ---- the standing birds' footprints (gull-tracks.ts)
  let tracks: { mesh: THREE.Mesh; prints: Print[] } | null = null;
  if (spots.length && o.standing?.tracks) {
    tracks = createGullTracks(ctx, {
      birds: spots.map((_, j) => {
        const l = loops[nFly + j];
        return { period: l.period, t0: bird[(nFly + j) * 4 + 2], A: l.A, B: l.B, C: l.C, D: l.D, lit: lits[j] ?? 1 };
      }),
      samples: S, stride: STRIDE * k, side: 0.034 * k, drift, fade, time: uTime,
    });
    standing.push(tracks.mesh);
  }

  if (floorShedOn(q, 'touches')) {
    const stand = (on: boolean): void => standing.forEach((m) => (m.visible = !on));
    stand(ctx.governor.floor);
    const stop = ctx.governor.onFloor(stand);
    ctx.onDispose(stop);
  }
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
    paths: loops.map((l, i) => ({ period: l.period, duty: l.duty, maxBank: l.maxBank, ...(l.clear !== undefined ? { clear: l.clear } : {}), points: Array.from({ length: Math.ceil(l.period) }, (_, s) => at(i, s - bird[i * 4 + 2])) })),
    at,
    state(i, t) {
      const l = loops[i], t0 = bird[i * 4 + 2];
      const f = ((((t + t0) / l.period) % 1) + 1) % 1 * S;
      const i0 = Math.floor(f), w = f - i0, i1 = (i0 + 1) % S;
      const L = (a: Float32Array, c: number) => a[i0 * 4 + c] + (a[i1 * 4 + c] - a[i0 * 4 + c]) * w;
      return { p: [L(l.A, 0), L(l.A, 1), L(l.A, 2)], f: [L(l.B, 0), L(l.B, 1), L(l.B, 2)], bank: L(l.A, 3), flap: L(l.B, 3), fold: L(l.C, 0), legs: L(l.D, 0), head: L(l.C, 2), peck: Math.sin((((L(l.C, 3) % 1) + 1) % 1) * Math.PI) };
    },
    hold(t) {
      lab = t;
      ctx.requestFrame();
    },
  };
  // (for the lab and the checks: where each bird is)
  (globalThis as any).__gulls = Object.assign(Object.create(gulls), { camera: ctx.camera,
    prints: tracks ? { list: tracks.prints, t0: spots.map((_, j) => bird[(nFly + j) * 4 + 2]), period: spots.map((_, j) => loops[nFly + j].period) } : null });
  return gulls;
}
