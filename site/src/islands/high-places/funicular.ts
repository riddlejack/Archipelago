// The Salzbergbahn: the funicular from Lahn up to the Salzberg, which Jack climbed beside at night by its
// emergency staircase ("what if I just climbed up the rail for the tram? ... there's an emergency staircase next
// to it ... always-on stairs, so I ended up climbing up that whole thing. It took definitely at least an hour",
// docs/ideation/2026-09-29-jack-photography-vision.verbatim.md:15). The line as it ran on 28 April 2025: Waagner
// Biro's of 1980 (lift-world.info 3220: 548 m between the buffers, 325 m of rise, 81.5 % at its steepest, 5 m/s,
// 2.5 minutes a trip, two cars of 24), closed on 31 August 2025 for the new one; its cars in the Salzwelten's
// orange of 2021 to 2025 (Wikimedia Commons, credited in SOURCES.md).
//
// The line (OpenStreetMap way 3012119, its passing loop 81178718): straight in plan, 466.05 m on a bearing of
// 340.56 degrees from the valley station's node; every node of the way lies within 1.2 m of that chord but the two
// on the loop's west track. Its height is the laser survey's: RAIL below, the rail's top every 2 m of plan, fitted
// to the surface model over the deck by pipeline/island_high_places_funicular.py (which says how). The deck stands
// on a steel trestle 1 to 24 m over the bare ground (24 over the gully under the rock step, 17 over the hollow
// under the loop); the bents are stood on the ground as drawn (cut.drawnAt), so none floats or is buried.
//
// What is built, from the photographs (the trestle from above at the loop, the cars side on and head on, the top
// station from below): two rails on a 1.2 m gauge on ties over two girders, the haul rope on its sheaves between
// them; the passing loop, its two tracks splitting 3.6 m apart for 22 m; the emergency staircase on the west side
// all the way up, 1.05 m wide, a tread every 20 cm of rise (about 1,560 of them), handrails both sides of it and
// one along the east edge; the bents every 6 m, X-braced where they stand tall; the valley station's glazed hall
// over the bottom of the track; the top station (its OSM ring, 81178717) in concrete with its glazed top floor and
// the track going in through its portal; and the two cars.
//
// The cars run the line's own cycle (?funicular=on, the default): 150 s up or down at 5 m/s with slow starts and
// stops (the speed eased in and out over the trip's first and last 38 s, so the 560 m between the stops take the
// published 2.5 minutes), 30 s at each station; tied by one rope, one goes up as the other comes down and they
// pass at the loop, which is at the middle of the rope's length (the survey puts the loop's middle 0.5 m from it).
// The clock is the island's own (plus START), so a held island holds them. ?funicular=parked: both at their
// stations, as at 06:00 to 08:30 on his morning (the line opened at 9); ?funicular=off: none of it, the fitted
// stations back and the forest standing over the line.
import * as THREE from 'three/webgpu';
import type { IslandContext } from '../types';
import type { Cut } from './cut';
import type { Env } from './light';
import { PART, steelMaterial } from './funicular-material';
import { SteelKit, Y, type V3 } from './funicular-kit';
import { buildBergstation, STAIR_IN, STAIR_TOP_OLD, stairTopS, topStationLook } from './bergstation';

export type FunicularMode = 'on' | 'parked' | 'off';
let addressMode: FunicularMode | null = null;
export function funicularMode(q?: URLSearchParams): FunicularMode {
  if (!q && addressMode) return addressMode;
  const v = (q ?? new URLSearchParams(typeof location === 'undefined' ? '' : location.search)).get('funicular');
  const m: FunicularMode = v === 'off' || v === '0' ? 'off' : v === 'parked' ? 'parked' : 'on';
  if (!q) addressMode = m;
  return m;
}

/** The line in the island's map: the valley station's node (metres east, north of the origin), the bearing, the
 *  plan length to the top station's node. */
export const LINE = { e: -316.78, n: -646.97, bearing: 340.56, plan: 466.05 };
/** The rail's top over the lake every 2 m of plan from the valley station's node (pipeline/island_high_places_funicular.py). */
const RAIL = [
  5.14, 5.86, 6.59, 7.32, 8.06, 8.80, 9.57, 10.34, 11.14, 11.96, 12.80, 13.66, 14.56, 15.48, 16.44, 17.43,
  18.44, 19.49, 20.57, 21.67, 22.80, 23.96, 25.13, 26.33, 27.56, 28.80, 30.06, 31.33, 32.63, 33.93, 35.26, 36.59,
  37.94, 39.30, 40.67, 42.05, 43.44, 44.84, 46.24, 47.65, 49.06, 50.48, 51.90, 53.33, 54.76, 56.18, 57.61, 59.04,
  60.47, 61.90, 63.33, 64.76, 66.19, 67.62, 69.04, 70.47, 71.89, 73.31, 74.74, 76.16, 77.58, 78.99, 80.41, 81.83,
  83.25, 84.67, 86.09, 87.51, 88.93, 90.35, 91.77, 93.19, 94.61, 96.04, 97.46, 98.89, 100.31, 101.74, 103.17, 104.60,
  106.03, 107.46, 108.89, 110.33, 111.76, 113.20, 114.64, 116.08, 117.52, 118.96, 120.41, 121.86, 123.30, 124.76, 126.21, 127.66,
  129.11, 130.57, 132.02, 133.48, 134.93, 136.39, 137.84, 139.29, 140.74, 142.20, 143.65, 145.10, 146.55, 147.99, 149.44, 150.89,
  152.33, 153.78, 155.22, 156.66, 158.11, 159.55, 160.99, 162.43, 163.87, 165.31, 166.75, 168.19, 169.63, 171.07, 172.52, 173.96,
  175.40, 176.85, 178.29, 179.74, 181.20, 182.65, 184.11, 185.57, 187.03, 188.50, 189.97, 191.44, 192.93, 194.41, 195.90, 197.40,
  198.90, 200.42, 201.93, 203.46, 204.99, 206.53, 208.08, 209.64, 211.21, 212.79, 214.38, 215.97, 217.58, 219.19, 220.81, 222.44,
  224.08, 225.73, 227.39, 229.04, 230.71, 232.37, 234.04, 235.70, 237.37, 239.03, 240.70, 242.37, 244.03, 245.70, 247.37, 249.03,
  250.70, 252.37, 254.04, 255.71, 257.38, 259.05, 260.72, 262.39, 264.06, 265.74, 267.41, 269.08, 270.75, 272.43, 274.10, 275.78,
  277.45, 279.13, 280.80, 282.47, 284.15, 285.82, 287.50, 289.17, 290.84, 292.52, 294.19, 295.86, 297.51, 299.14, 300.75, 302.35,
  303.92, 305.48, 307.00, 308.49, 309.94, 311.37, 312.76, 314.12, 315.44, 316.73, 317.97, 319.18, 320.35, 321.47, 322.56, 323.60,
  324.60, 325.53, 326.36, 327.08, 327.68, 328.21, 328.69, 329.17, 329.66, 330.14,
];
const STEP = LINE.plan / (RAIL.length - 1);
const B = THREE.MathUtils.degToRad(LINE.bearing);
const UA: [number, number] = [Math.sin(B), Math.cos(B)];
const UR: [number, number] = [Math.cos(B), -Math.sin(B)];
/** The passing loop in plan metres (way 81178718's ends), the two tracks' half spacing and the turnouts' length. */
export const LOOP = { s0: 209.66, s1: 265.77, half: 1.8, turn: 17 };
/** The fitted buildings this file builds by hand (town.ts leaves them out): the top station. The valley station's
 *  visitor centre (515564912) stands south of the line and keeps its fitted form. */
export const FUNICULAR_OSM = new Set([81178717]);

export function railAt(s: number): number {
  const f = s / STEP;
  if (f <= 0) return RAIL[0] + (RAIL[1] - RAIL[0]) * f;
  const n = RAIL.length - 1;
  if (f >= n) return RAIL[n] + (RAIL[n] - RAIL[n - 1]) * (f - n);
  const i = Math.floor(f), t = f - i;
  return RAIL[i] * (1 - t) + RAIL[i + 1] * t;
}
const smooth01 = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
/** how far each track of the loop stands off the line's axis at plan metre s (0 outside the loop) */
export function loopOffset(s: number): number {
  if (s <= LOOP.s0 || s >= LOOP.s1) return 0;
  return LOOP.half * Math.min(smooth01((s - LOOP.s0) / LOOP.turn), smooth01((LOOP.s1 - s) / LOOP.turn));
}
/** the map point at plan metre s and `c` metres right of the axis (east of the way up) */
export function mapAt(s: number, c = 0): [number, number] {
  return [LINE.e + UA[0] * s + UR[0] * c, LINE.n + UA[1] * s + UR[1] * c];
}
/** a map point to the line's plan metres along and across */
export function lineOf(e: number, n: number): [number, number] {
  const de = e - LINE.e, dn = n - LINE.n;
  return [de * UA[0] + dn * UA[1], de * UR[0] + dn * UR[1]];
}

// the rope's metres up the slope at each table point, and back
const SLOPE = (() => {
  const a = new Float64Array(RAIL.length);
  for (let i = 1; i < RAIL.length; i++) a[i] = a[i - 1] + Math.hypot(STEP, RAIL[i] - RAIL[i - 1]);
  return a;
})();
export const SLOPE_LENGTH = SLOPE[SLOPE.length - 1];
function slopeAt(s: number): number {
  const f = Math.min(RAIL.length - 1.0001, Math.max(0, s / STEP)), i = Math.floor(f);
  return SLOPE[i] + (SLOPE[i + 1] - SLOPE[i]) * (f - i);
}
function planAtSlope(p: number): number {
  if (p <= 0) return p * (STEP / SLOPE[1]);
  let lo = 0, hi = SLOPE.length - 1;
  if (p >= SLOPE[hi]) return LINE.plan + (p - SLOPE[hi]) * (STEP / (SLOPE[hi] - SLOPE[hi - 1]));
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (SLOPE[m] <= p) lo = m; else hi = m; }
  return (lo + (p - SLOPE[lo]) / (SLOPE[hi] - SLOPE[lo])) * STEP;
}

/** The stair: its nosings this far under the rail's top, from plan metre STAIR.s0 to s1, its middle this far left
 *  of the west track, this wide. It climbs to the top station's front (bergstation.ts ST.s0 449.6, the portal and the
 *  west pier): it stopped at 447, in the grass short of the station (the proxy's walk of Nov 7, 14:30);
 *  `?funistair=old` as before. */
const FUNI_STAIR_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('funistair') === 'old';
const STAIR = { drop: STAIR_IN.drop, s0: 18, s1: FUNI_STAIR_OLD ? 447 : STAIR_IN.s, off: 1.56, width: 1.05, rise: 0.2 };
/** The cars' stops, metres of rope: the bottom one inside the valley hall; the top one so the two meet at the loop. */
const LOOP_MID = slopeAt((LOOP.s0 + LOOP.s1) / 2);
const STOP = { bottom: 6.0, top: 2 * LOOP_MID - 6.0 };
/** the cycle (seconds): a trip, the stay at each end, the top speed; the island opens 12 s before the cars pass */
const RUN = { trip: 150, dwell: 30, speed: 5 };
const START = RUN.dwell + RUN.trip / 2 - 12;

/** The trip's distance after `tau` seconds of it: the speed eased in (a smoothstep in speed) over the ramp, held,
 *  eased out, so the published 150 s carry the car the 560 m between the stops at the line's 5 m/s. */
function along(tau: number, dist: number): number {
  const { trip, speed } = RUN;
  const ramp = Math.max(1, trip - dist / speed);
  const part = (x: number) => speed * ramp * (x * x * x - (x * x * x * x) / 2);
  if (tau <= 0) return 0;
  if (tau >= trip) return dist;
  if (tau < ramp) return part(tau / ramp);
  if (tau > trip - ramp) return dist - part((trip - tau) / ramp);
  return (speed * ramp) / 2 + speed * (tau - ramp);
}
/** the west car's rope metres at a clock (the east car is at STOP.bottom + STOP.top less it) */
function westCarAt(T: number): number {
  const { trip, dwell } = RUN;
  const D = STOP.top - STOP.bottom;
  const cycle = 2 * (trip + dwell);
  const t = ((T % cycle) + cycle) % cycle;
  if (t < dwell) return STOP.bottom;
  if (t < dwell + trip) return STOP.bottom + along(t - dwell, D);
  if (t < 2 * dwell + trip) return STOP.top;
  return STOP.top - along(t - 2 * dwell - trip, D);
}

/** Would a tree `hgt` metres tall standing at this map point be in the line's way: over the trestle, its stair or
 *  the stations? Its crown must stay 1.5 m off the deck's edges: a grown tree's crown is about 1.85 + 0.17 hgt
 *  metres round (forest.ts: a beech 3.2 + 0.3 hgt across, the fill's 15 % wider), so the corridor widens with the
 *  trees beside it, 4.5 m of deck and 6 to 8 m each side of it under a 20 to 30 m forest, as the photographs have
 *  it (the line a clear strip up the forest from the town; boughs reaching the handrails close to). */
export function inFunicularClearing(e: number, n: number, hgt = 20, foot?: number): boolean {
  if (funicularMode() === 'off') return false;
  const [s, c] = lineOf(e, n);
  if (s < -14 || s > LINE.plan + 28) return false;
  const d = loopOffset(s);
  const m = 1.5 + 1.85 + 0.17 * Math.max(0, hgt);
  // (and round the top station, whose west wall stands 6 to 7 m off the axis: bergstation.ts)
  if (c > -d - STAIR.off - STAIR.width / 2 - m - (s > 445 ? 5.5 : 0) && c < d + 1.0 + m + (s > 440 ? 4 : 0)) return true;
  // Below the station on its east side the slope falls away steeply, and the beech standing 13 to 20 m off the
  // axis there, their feet 25 m under its floor, carry their tops up to its walls' height: seen along the east wall
  // from the slope their highest leaves hung in front of the cream wall with no tree under them (the slope hides the
  // rest; the proxy's walk 3). None whose crown comes within EAST_CLEAR of that wall, from the open front to the
  // north end, and whose top (given its foot's height) rises past 4 m under the floor: the lower crowns stay, trees
  // on the slope under the station (?stationtrees=old as before).
  return s > 438 && s < 496 && c > 0 && c < 6.3 + EAST_CLEAR + 1.85 + 0.17 * Math.max(0, hgt) && (foot === undefined || foot + hgt > 327) && !stationTreesOld();
}
/** how far off the top station's east wall (c 5.2 to 6.3 m) a crown keeps */
const EAST_CLEAR = 8;
let treesOld: boolean | null = null;
const stationTreesOld = () => (treesOld ??= typeof location !== 'undefined' && new URLSearchParams(location.search).get('stationtrees') === 'old');

const col = (hex: number) => new THREE.Color(hex);
const C = {
  frame: col(0x5d6366), galv: col(0xb3b8ba), grate: col(0xa3a8aa), tie: col(0x8c9193), rail: col(0x6a625b), girder: col(0x737a7d),
  sheave: col(0xd3d4d0), rope: col(0x26282a), concrete: col(0xaeaca5), roof: col(0x4a4e51), dark: col(0x141619),
  glass: col(0x10161b), white: col(0xf0efea), orange: col(0xd95e16), lamp: col(0xf6efd2), chassis: col(0x2a2c2e),
};

export interface Funicular {
  object: THREE.Object3D;
  mount(ctx: IslandContext): void;
}

export function createFunicular(cut: Cut, env: Env, q: URLSearchParams): Funicular | null {
  const mode = funicularMode(q);
  if (mode === 'off') return null;
  const inside = (s: number) => {
    const [x, z] = cut.fromMap(...mapAt(s));
    return Math.abs(x) < cut.W / 2 - 20 && Math.abs(z) < cut.D / 2 - 20;
  };
  if (!inside(-10) || !inside(LINE.plan + 30)) return null;

  const W = (s: number, c: number, y: number): V3 => {
    const [x, z] = cut.fromMap(...mapAt(s, c));
    return new THREE.Vector3(x, y, z);
  };
  const groundAt = (s: number, c: number) => {
    const [x, z] = cut.fromMap(...mapAt(s, c));
    return cut.drawnAt(x, z);
  };
  // the line's level directions in the slab: along (up the line) and right (east of it)
  const o0 = W(0, 0, 0);
  const AL = W(1, 0, 0).sub(o0).normalize(), RT = W(0, 1, 0).sub(o0).normalize();
  const west = (s: number) => -loopOffset(s), east = (s: number) => loopOffset(s);
  // (F2, bergstation.ts STAIR_IN: past the portal's mouth the stair goes on into the hall at a stair's pitch, to the
  // gallery's floor; `?stairtop=old` stops it at the mouth)
  const inHall = !FUNI_STAIR_OLD && !STAIR_TOP_OLD && topStationLook(q) === 'built';
  const yMouth = railAt(STAIR.s1) - STAIR.drop, sTop = inHall ? stairTopS(railAt) : STAIR.s1;
  const stairY = (s: number) => (s <= STAIR.s1 ? railAt(s) - STAIR.drop : Math.min(STAIR_IN.floor, yMouth + (s - STAIR.s1) * STAIR_IN.pitch));
  const stairC = (s: number) => west(s) - STAIR.off;

  const kit = new SteelKit();
  /** a continuous member along the line, in 2 m pieces: at `c(s)` across, `y(s)` high */
  const run = (s0: number, s1: number, c: (s: number) => number, y: (s: number) => number, w: number, h: number, part: number, k: THREE.Color, top = part) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / STEP));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
      // (a hair longer each way, so the pieces meet without a seam on the bend of the profile)
      const ea = a - 0.03, eb = b + 0.03;
      kit.beam(W(ea, c(ea), y(ea)), W(eb, c(eb), y(eb)), w, h, part, k, RT, top);
    }
  };
  /** a box standing level at plan metre s, c across: along, high and across sizes, from y0 */
  const block = (s: number, c: number, y0: number, l: number, h: number, w: number, part: number, k: THREE.Color, top = part) => {
    kit.box(W(s, c, y0 + h / 2), AL, Y, RT, l / 2, h / 2, w / 2, part, k, top);
  };

  // ---- the tracks: the west one the whole way, the east one through the loop
  const tracks: [(s: number) => number, number, number][] = [[west, 0, LINE.plan], [east, LOOP.s0, LOOP.s1]];
  for (const [c, s0, s1] of tracks) {
    for (const side of [-0.6, 0.6]) {
      run(s0, s1, (s) => c(s) + side, (s) => railAt(s) - 0.075, 0.075, 0.15, PART.RAIL, C.rail);
      // the girder under each rail (and its flange's lighter edge is the rail seat's)
      run(s0, s1, (s) => c(s) + side, (s) => railAt(s) - 0.62, 0.2, 0.7, PART.STEEL, C.girder);
    }
    // the haul rope on its sheaves, between the rails
    run(s0, s1, c, (s) => railAt(s) - 0.12, 0.036, 0.036, PART.PAINT, C.rope);
    for (let s = s0 + 0.45; s < s1; s += 0.9) block(s, c(s), railAt(s) - 0.27, 0.16, 0.12, 1.75, PART.STEEL, C.tie);
    for (let s = s0 + 4; s < s1; s += 8) block(s, c(s), railAt(s) - 0.27, 0.34, 0.12, 0.3, PART.PAINT, C.sheave);
  }

  // ---- the emergency staircase on the west side: level treads of grating, a stringer each side, handrails
  const s0 = STAIR.s0, s1 = sTop;
  let treads = 0;
  {
    /** a member along the stair, broken where it turns up into the hall */
    const srun = (c: (s: number) => number, y: (s: number) => number, w: number, h: number, part: number, k: THREE.Color) => {
      run(s0, STAIR.s1, c, y, w, h, part, k);
      if (s1 > STAIR.s1 + 0.01) run(STAIR.s1, s1, c, y, w, h, part, k);
    };
    const y0 = stairY(s0), y1 = stairY(s1);
    // the plan metre at which the nosing line reaches a height (it only climbs)
    let sPrev = s0;
    const sAt = (y: number) => {
      let lo = sPrev, hi = s1;
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (stairY(m) < y) lo = m; else hi = m; }
      return (lo + hi) / 2;
    };
    for (let y = y0; y <= y1; y += STAIR.rise) {
      const s = sAt(y);
      const next = sAt(y + STAIR.rise);
      const goingOn = Math.min(0.3, Math.max(0.16, next - s + 0.03));
      block(s + goingOn / 2 - 0.03, stairC(s), y - 0.035, goingOn, 0.035, STAIR.width, PART.STEP, C.grate);
      sPrev = s;
      treads++;
    }
    for (const side of [-STAIR.width / 2 - 0.04, STAIR.width / 2 + 0.04]) {
      srun((s) => stairC(s) + side, (s) => stairY(s) - 0.2, 0.08, 0.4, PART.STEEL, C.frame);
    }
    // handrails: posts every 1.8 m of plan, a top rail at 1 m and a knee rail at 0.5 m over the nosings
    for (const side of [-STAIR.width / 2 - 0.06, STAIR.width / 2 + 0.06]) {
      const c = (s: number) => stairC(s) + side;
      for (let s = s0 + 0.4; s < s1; s += 1.8) block(s, c(s), stairY(s) - 0.05, 0.045, 1.1, 0.045, PART.STEEL, C.galv);
      srun(c, (s) => stairY(s) + 1.03, 0.05, 0.05, PART.STEEL, C.galv);
      srun(c, (s) => stairY(s) + 0.52, 0.035, 0.035, PART.STEEL, C.galv);
    }
    // and along the east edge of the deck
    const ce = (s: number) => east(s) + 0.98;
    for (let s = s0 + 1.3; s < STAIR.s1; s += 1.8) block(s, ce(s), railAt(s) - 0.45, 0.045, 1.42, 0.045, PART.STEEL, C.galv);
    run(s0, STAIR.s1, ce, (s) => railAt(s) + 0.95, 0.05, 0.05, PART.STEEL, C.galv);
    run(s0, STAIR.s1, ce, (s) => railAt(s) + 0.45, 0.035, 0.035, PART.STEEL, C.galv);
    if (inHall) {
      // the landing at the gallery's floor, out west to the gallery's edge (bergstation.ts leaves its railing open
      // there); the east handrail round it; the stair's stringers on posts down to the hall's pit
      const cW = -STAIR_IN.west, cE = stairC(s1) + STAIR.width / 2 + 0.04, L = STAIR_IN.landing;
      block(s1 + L / 2, (cW + cE) / 2, STAIR_IN.floor - 0.05, L, 0.05, cE - cW, PART.STEP, C.grate);
      block(s1 + L / 2, (cW + cE) / 2, STAIR_IN.floor - 0.3, L, 0.25, 0.08, PART.STEEL, C.frame);
      const cr = stairC(s1) + STAIR.width / 2 + 0.06, top = STAIR_IN.floor;
      for (const s of [s1 + 0.05, s1 + L - 0.05]) block(s, cr, top - 0.05, 0.045, 1.1, 0.045, PART.STEEL, C.galv);
      kit.beam(W(s1, cr, top + 1.03), W(s1 + L, cr, top + 1.03), 0.05, 0.05, PART.STEEL, C.galv, RT);
      kit.beam(W(s1 + L, cr, top + 1.03), W(s1 + L, cW + 0.05, top + 1.03), 0.05, 0.05, PART.STEEL, C.galv, AL);
      kit.beam(W(s1 + L, cr, top + 0.52), W(s1 + L, cW + 0.05, top + 0.52), 0.035, 0.035, PART.STEEL, C.galv, AL);
      for (let s = STAIR.s1 + 1.5; s < s1; s += 2.0) {
        for (const side of [-STAIR.width / 2 - 0.04, STAIR.width / 2 + 0.04]) {
          const pit = railAt(s) - 0.45, y = stairY(s) - 0.4;
          if (y - pit > 0.2) block(s, stairC(s) + side, pit, 0.08, y - pit, 0.08, PART.STEEL, C.frame);
        }
      }
    }
  }

  // ---- the bents: every 6 m of plan, a cap under the girders and the stair's stringers, a column under each edge
  // standing on the ground as drawn (sunk half a metre into it), X-braced where they stand over 2.5 m
  let bents = 0;
  const footing = (s: number, c: number, top: number) => {
    const g = groundAt(s, c);
    if (top - g < 0.05) return;
    block(s, c, g - 0.5, 0.7, top - g + 0.5, 0.7, PART.CONCRETE, C.concrete);
  };
  for (let s = 21; s < 446; s += 6) {
    const cap = railAt(s) - 0.97; // the girders' underside (the stringers' is 2 cm over it)
    const cl = stairC(s) - STAIR.width / 2 + 0.1, cr = east(s) + 0.72;
    const cols = [cl, cr];
    if (loopOffset(s) > 1.0) cols.splice(1, 0, (cl + cr) / 2 + 0.5);
    const feet = cols.map((c) => groundAt(s, c));
    const tallest = cap - Math.min(...feet);
    if (tallest < 0.6) {
      // on the rock: the deck rests on concrete sleepers
      for (const c of cols) footing(s, c, cap - 0.2);
      continue;
    }
    bents++;
    const thick = tallest > 10 ? 0.34 : 0.24;
    const capW = cr - cl + 0.4;
    kit.box(W(s, (cl + cr) / 2, cap - 0.11), AL, Y, RT, 0.13, 0.11, capW / 2, PART.STEEL, C.frame);
    cols.forEach((c, i) => {
      const foot = feet[i] - 0.5;
      if (cap - 0.22 - foot < 0.1) return;
      kit.box(W(s, c, (foot + cap - 0.22) / 2), AL, Y, RT, thick / 2, (cap - 0.22 - foot) / 2, thick / 2, PART.STEEL, C.frame);
      footing(s, c, feet[i] + 0.3);
    });
    // the X in the bent's own plane, panel by panel (about 5 m to a panel), a strut at each panel's head
    for (let i = 0; i + 1 < cols.length; i++) {
      const ca = cols[i], cb = cols[i + 1];
      const lo = Math.max(feet[i], feet[i + 1]) + 0.3, hi = cap - 0.3;
      if (hi - lo < 2.0) continue;
      const panels = Math.max(1, Math.round((hi - lo) / 5));
      for (let k = 0; k < panels; k++) {
        const ya = lo + ((hi - lo) * k) / panels, yb = lo + ((hi - lo) * (k + 1)) / panels;
        kit.beam(W(s, ca, ya), W(s, cb, yb), 0.09, 0.09, PART.STEEL, C.frame, AL);
        kit.beam(W(s, cb, ya), W(s, ca, yb), 0.09, 0.09, PART.STEEL, C.frame, AL);
        if (k + 1 < panels) kit.beam(W(s, ca, yb), W(s, cb, yb), 0.12, 0.12, PART.STEEL, C.frame, AL);
      }
    }
    // tall bents are tied to the next along each column line, halfway down and diagonally
    const sn = s + 6;
    if (tallest > 6 && sn < 446) {
      const capN = railAt(sn) - 0.97;
      for (const which of [0, 1]) {
        const c = which ? cr : cl, cN = which ? east(sn) + 0.72 : stairC(sn) - STAIR.width / 2 + 0.1;
        const g = groundAt(s, c), gN = groundAt(sn, cN);
        const mid = Math.max(g, gN) + (Math.min(cap, capN) - Math.max(g, gN)) * 0.5;
        if (mid - Math.max(g, gN) < 2) continue;
        kit.beam(W(s, c, mid), W(sn, cN, mid + (capN - cap) * 0.5), 0.1, 0.1, PART.STEEL, C.frame, RT);
        kit.beam(W(s, c, mid), W(sn, cN, capN - 0.4), 0.08, 0.08, PART.STEEL, C.frame, RT);
      }
    }
  }

  // ---- the valley station: a glazed hall over the foot of the track, its roof stepping up with the line; open
  // at its upper end, where the track leaves it
  {
    const h0 = -5, h1 = 17, cw = -2.9, ce = 2.3;
    const floor = (s: number) => Math.min(groundAt(s, cw), groundAt(s, ce), groundAt(s, 0));
    const roofY = (s: number) => Math.max(railAt(Math.max(0, s)), railAt(0)) + 4.4;
    // the rails' plinths inside, the platform beside the track
    for (let s = 0.5; s < h1; s += 1.5) footing(s, 0, railAt(s) - 0.27);
    for (let i = 0; i < 11; i++) {
      const a = h0 + ((h1 - h0) * i) / 11, b = h0 + ((h1 - h0) * (i + 1)) / 11;
      const ya = Math.max(railAt(Math.max(0, a)) - 0.9, floor(a)), yb = Math.max(railAt(Math.max(0, b)) - 0.9, floor(b));
      kit.face([W(a, 0.95, ya), W(b, 0.95, ya), W(b, ce - 0.1, ya), W(a, ce - 0.1, ya)], PART.CONCRETE, C.concrete, Y, AL);
      // the walls: a concrete plinth, glass between steel posts, under a roof slab
      for (const [c, out] of [[cw, RT.clone().negate()], [ce, RT]] as [number, V3][]) {
        const fa = floor(a) - 0.4, fb = floor(b) - 0.4;
        const ra = roofY(a), rb = roofY(b);
        kit.face([W(a, c, fa), W(b, c, fb), W(b, c, fb + 1.4), W(a, c, fa + 1.4)], PART.CONCRETE, C.concrete, out, AL);
        kit.face([W(a, c, fa + 1.4), W(b, c, fb + 1.4), W(b, c, rb - 0.3), W(a, c, ra - 0.3)], PART.GLASS, C.glass, out, AL);
        block(a, c, fa + 1.4, 0.14, ra - fa - 1.7, 0.16, PART.PAINT, C.frame);
      }
      const ra = roofY(a), rb = roofY(b);
      for (const [y, out, part, k] of [[0, Y, PART.PAINT, C.roof], [-0.3, Y.clone().negate(), PART.DARK, C.dark]] as [number, V3, number, THREE.Color][]) {
        kit.face([W(a, cw - 0.5, ra + y), W(b, cw - 0.5, rb + y), W(b, ce + 0.5, rb + y), W(a, ce + 0.5, ra + y)], part, k, out, AL);
      }
      for (const c of [cw - 0.5, ce + 0.5]) {
        kit.face([W(a, c, ra - 0.3), W(b, c, rb - 0.3), W(b, c, rb), W(a, c, ra)], PART.PAINT, C.roof, RT.clone().multiplyScalar(Math.sign(c)), AL);
      }
    }
    // the lower end: plinth and glass; the upper: a header over the portal
    const fl = floor(h0) - 0.4, rl = roofY(h0);
    kit.face([W(h0, cw, fl), W(h0, ce, fl), W(h0, ce, fl + 1.4), W(h0, cw, fl + 1.4)], PART.CONCRETE, C.concrete, AL.clone().negate(), RT);
    kit.face([W(h0, cw, fl + 1.4), W(h0, ce, fl + 1.4), W(h0, ce, rl - 0.3), W(h0, cw, rl - 0.3)], PART.GLASS, C.glass, AL.clone().negate(), RT);
    const ru = roofY(h1);
    kit.face([W(h1, cw - 0.5, railAt(h1) + 3.9), W(h1, ce + 0.5, railAt(h1) + 3.9), W(h1, ce + 0.5, ru), W(h1, cw - 0.5, ru)], PART.PAINT, C.roof, AL, RT);
  }

  // ---- the top station as it was (bergstation.ts); `?topstation=box`: its OSM ring in concrete to the eaves at 335.3
  // (the survey's), a glazed top floor over the slope, a pitched roof to 338.4 along the line, the portal the track
  // goes in by, and a dark inside behind it
  const st0 = kit.triangles * 3;
  if (topStationLook(q) === 'built') buildBergstation(kit, { W, groundAt, railAt, AL, RT });
  else {
    const RING: [number, number][] = [[-475.82, -204.57], [-478.58, -204.20], [-480.19, -203.90], [-481.50, -201.99], [-480.80, -199.36], [-482.31, -194.54], [-480.43, -191.74], [-482.70, -185.45], [-474.13, -182.32], [-461.69, -220.80], [-466.70, -223.23], [-471.96, -226.14], [-477.73, -208.18], [-474.81, -207.39]];
    const EAVE = 335.3, RIDGE = 338.4, BAND: [number, number] = [331.6, 334.8];
    // the portal: 3.6 m wide on the line's axis, its head 4.4 m over the rail
    const portal = (s: number, c: number) => (Math.abs(c) < 1.9 && s < 452 ? railAt(s) + 4.4 : null);
    const ringC = RING.map(([e, n]) => lineOf(e, n));
    const wall = (sa: number, ca: number, sb: number, cb: number, ya: number, yb: number, y1: number, out: V3) => {
      const a0 = W(sa, ca, ya), b0 = W(sb, cb, yb);
      const lift = (p: V3, y: number) => new THREE.Vector3(p.x, y, p.z);
      // concrete to the band (or to the eaves where the ground stands over it), glass in the band, a fascia over it
      const lo = Math.max(ya, yb);
      if (lo < BAND[0] - 1) {
        kit.face([a0, b0, lift(b0, BAND[0]), lift(a0, BAND[0])], PART.CONCRETE, C.concrete, out);
        kit.face([lift(a0, BAND[0]), lift(b0, BAND[0]), lift(b0, BAND[1]), lift(a0, BAND[1])], PART.GLASS, C.glass, out);
        kit.face([lift(a0, BAND[1]), lift(b0, BAND[1]), lift(b0, y1), lift(a0, y1)], PART.CONCRETE, C.concrete, out);
      } else {
        kit.face([a0, b0, lift(b0, y1), lift(a0, y1)], PART.CONCRETE, C.concrete, out);
      }
    };
    let sMin = 1e9, sMax = -1e9, cMin = 1e9, cMax = -1e9;
    for (const [s, c] of ringC) { sMin = Math.min(sMin, s); sMax = Math.max(sMax, s); cMin = Math.min(cMin, c); cMax = Math.max(cMax, c); }
    const mid = W((sMin + sMax) / 2, (cMin + cMax) / 2, 330);
    for (let i = 0; i < ringC.length; i++) {
      const [sa, ca] = ringC[i], [sb, cb] = ringC[(i + 1) % ringC.length];
      const L = Math.hypot(sb - sa, cb - ca);
      const pieces = Math.max(1, Math.ceil(L / 0.6));
      for (let k = 0; k < pieces; k++) {
        const t0 = k / pieces, t1 = (k + 1) / pieces;
        const pa = [sa + (sb - sa) * t0, ca + (cb - ca) * t0], pb = [sa + (sb - sa) * t1, ca + (cb - ca) * t1];
        const out = W(pa[0], pa[1], 330).sub(mid).setY(0);
        const edge = W(pb[0], pb[1], 0).sub(W(pa[0], pa[1], 0));
        const nrm = new THREE.Vector3(edge.z, 0, -edge.x);
        if (nrm.dot(out) < 0) nrm.negate();
        const ms = (pa[0] + pb[0]) / 2, mc = (pa[1] + pb[1]) / 2;
        const head = portal(ms, mc);
        const ga = groundAt(pa[0], pa[1]) - 0.5, gb = groundAt(pb[0], pb[1]) - 0.5;
        if (head !== null) kit.face([W(pa[0], pa[1], head), W(pb[0], pb[1], head), W(pb[0], pb[1], EAVE), W(pa[0], pa[1], EAVE)], PART.CONCRETE, C.concrete, nrm);
        else wall(pa[0], pa[1], pb[0], pb[1], ga, gb, EAVE, nrm);
        // its dark lining, 0.25 m in, seen through the portal and the glass
        const ia = W(pa[0], pa[1], 0).addScaledVector(nrm.clone().normalize(), -0.25), ib = W(pb[0], pb[1], 0).addScaledVector(nrm.clone().normalize(), -0.25);
        const la = head ?? ga, lb = head ?? gb;
        kit.face([ia.clone().setY(la), ib.clone().setY(lb), ib.clone().setY(EAVE - 0.3), ia.clone().setY(EAVE - 0.3)], PART.DARK, C.dark, nrm.clone().negate());
      }
    }
    // and its ceiling
    kit.face([W(sMin, cMin, EAVE - 0.3), W(sMax, cMin, EAVE - 0.3), W(sMax, cMax, EAVE - 0.3), W(sMin, cMax, EAVE - 0.3)], PART.DARK, C.dark, Y.clone().negate(), AL);
    // the roof over the ring's extent along the line, eaves 0.6 m out, the ridge on its middle
    const r0 = sMin - 0.3, r1 = sMax + 0.3, rw = cMin - 0.6, re = cMax + 0.6, rc = (cMin + cMax) / 2;
    const plane = (c0: number, out: number) => {
      const pts = [W(r0, c0, EAVE - 0.05), W(r1, c0, EAVE - 0.05), W(r1, rc, RIDGE), W(r0, rc, RIDGE)];
      kit.face(pts, PART.PAINT, C.roof, Y, AL);
      const under = pts.map((p) => p.clone().setY(p.y - 0.22));
      kit.face(under, PART.DARK, C.dark, Y.clone().negate(), AL);
      kit.face([pts[0], pts[1], under[1], under[0]], PART.PAINT, C.roof, RT.clone().multiplyScalar(out), AL);
    };
    plane(rw, -1);
    plane(re, 1);
    for (const [s, out] of [[r0, -1], [r1, 1]] as [number, number][]) {
      kit.face([W(s, rw + 0.6, EAVE), W(s, re - 0.6, EAVE), W(s, rc, RIDGE - 0.1)], PART.CONCRETE, C.concrete, AL.clone().multiplyScalar(out));
    }
  }
  const station = { start: st0, count: kit.triangles * 3 - st0 }; // (the collision check's piece: collide.mjs)
  // the rails' plinths inside the station
  for (let s = 447; s < LINE.plan; s += 1.5) footing(s, 0, railAt(s) - 0.27);

  const stat = new THREE.Mesh(kit.geometry(), steelMaterial(env));
  stat.name = 'funicular: the line';
  stat.geometry.userData.pieces = [{ id: 'bergstation', name: 'the Salzbergbahn top station', ...station }];
  const group = new THREE.Group();
  group.name = 'Salzbergbahn';
  group.add(stat);

  // ---- the cars
  const carGeo = carGeometry();
  const mat = steelMaterial(env, THREE.FrontSide);
  const cars = [new THREE.Mesh(carGeo, mat), new THREE.Mesh(carGeo, mat)];
  cars.forEach((m, i) => { m.name = `funicular: car ${i + 1}`; group.add(m); });
  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), basis = new THREE.Matrix4();
  /** a car with its middle `p` metres up the rope, on the west or east track of the loop */
  const place = (m: THREE.Mesh, p: number, eastTrack: boolean) => {
    const c = eastTrack ? east : west;
    const sr = planAtSlope(p - CAR.bogie), sf = planAtSlope(p + CAR.bogie);
    const pr = W(sr, c(sr), railAt(sr)), pf = W(sf, c(sf), railAt(sf));
    fwd.subVectors(pf, pr).normalize();
    up.copy(Y).addScaledVector(fwd, -fwd.dot(Y)).normalize();
    side.crossVectors(fwd, up);
    basis.makeBasis(fwd, up, side);
    m.position.addVectors(pr, pf).multiplyScalar(0.5);
    m.quaternion.setFromRotationMatrix(basis);
  };
  let offset = q.has('funiculart') ? Number(q.get('funiculart')) : START;
  let held: number | null = null;
  let now = offset;
  const setAt = (T: number) => {
    const p = mode === 'parked' ? STOP.bottom : westCarAt(T);
    place(cars[0], p, false);
    place(cars[1], STOP.bottom + STOP.top - p, true);
  };
  setAt(now);
  group.userData.counts = { triangles: kit.triangles, treads, bents, carTriangles: carGeo.index ? carGeo.index.count / 3 : carGeo.attributes.position.count / 3 };

  return {
    object: group,
    mount(ctx: IslandContext) {
      if (typeof location !== 'undefined' && location.pathname.startsWith('/lab/')) {
        (globalThis as any).__funicular = {
          mode,
          clock: () => now,
          hold: (T: number | null) => { held = T; },
          cars: () => cars.map((m) => m.position.toArray().map((v) => Math.round(v * 100) / 100)),
          rope: () => [mode === 'parked' ? STOP.bottom : westCarAt(now)],
          counts: () => group.userData.counts,
          railAt, mapAt, lineOf, loopOffset, slopeLength: SLOPE_LENGTH, stops: STOP,
          world: (s: number, c = 0, dy = 0) => W(s, c, railAt(s) + dy).toArray(),
        };
      }
      if (mode === 'parked') return;
      let last = Number.NaN;
      ctx.onFrame((_dt, t) => {
        if (held !== null) { now = held; offset = held - t; }
        else now = t + offset;
        if (now === last) return;
        last = now;
        setAt(now);
      });
    },
  };
}

/** The car, in its own frame: x up the track, y square off it, z across; the rail's top at y 0. Its ends stand
 *  plumb on the line's mean gradient (36.4 degrees: the body a parallelogram side on, as the photographs have it),
 *  7.4 m along the track, 2.4 m wide, 3 m from sill to roof; orange to the waist, glass round the top, white
 *  frames and roof, the roof's front edge orange; bogies under each end. */
const CAR = { bogie: 2.6, half: 3.3, width: 1.2, sill: 0.55, tall: 3.0, theta: Math.atan(0.737) };
function carGeometry(): THREE.BufferGeometry {
  const k = new SteelKit();
  const v = new THREE.Vector3(Math.sin(CAR.theta), Math.cos(CAR.theta), 0); // plumb, in the car's frame
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  const P = (x: number, t: number, z: number) => new THREE.Vector3(x, CAR.sill, z).addScaledVector(v, t);
  const H = CAR.half, Wd = CAR.width, T = CAR.tall;
  // the bands up the body: [from, to, part, colour]
  const bands: [number, number, number, THREE.Color][] = [
    [0, 0.22, PART.PAINT, C.white], [0.22, 1.28, PART.PAINT, C.orange], [1.28, 1.4, PART.PAINT, C.white],
    [1.4, 2.62, PART.GLASS, C.glass], [2.62, T, PART.PAINT, C.white],
  ];
  // the sides: the glass band split into four lights by white pillars
  for (const z of [-Wd, Wd]) {
    const out = new THREE.Vector3(0, 0, Math.sign(z));
    for (const [t0, t1, part, c] of bands) {
      if (part !== PART.GLASS) { k.face([P(-H, t0, z), P(H, t0, z), P(H, t1, z), P(-H, t1, z)], part, c, out, X); continue; }
      const lights = 4, pillar = 0.14;
      for (let i = 0; i < lights; i++) {
        const xa = -H + ((2 * H) * i) / lights, xb = -H + ((2 * H) * (i + 1)) / lights;
        k.face([P(xa + pillar / 2, t0, z), P(xb - pillar / 2, t0, z), P(xb - pillar / 2, t1, z), P(xa + pillar / 2, t1, z)], PART.GLASS, C.glass, out, X);
        k.face([P(xa - pillar / 2, t0, z), P(xa + pillar / 2, t0, z), P(xa + pillar / 2, t1, z), P(xa - pillar / 2, t1, z)], PART.PAINT, C.white, out, X);
      }
      k.face([P(H - pillar / 2, t0, z), P(H, t0, z), P(H, t1, z), P(H - pillar / 2, t1, z)], PART.PAINT, C.white, out, X);
    }
  }
  // the ends: plumb faces at x = -H and x = +H, the windscreen in a white frame, a cap of orange over it, lamps
  for (const x of [-H, H]) {
    const out = new THREE.Vector3(Math.sign(x), 0, 0);
    const endBands: [number, number, number, THREE.Color][] = [
      [0, 0.22, PART.PAINT, C.white], [0.22, 1.28, PART.PAINT, C.orange], [1.28, 1.4, PART.PAINT, C.white],
      [1.4, 2.62, PART.GLASS, C.glass], [2.62, 2.78, PART.PAINT, C.white], [2.78, T, PART.PAINT, C.orange],
    ];
    for (const [t0, t1, part, c] of endBands) {
      if (part === PART.GLASS) {
        k.face([P(x, t0, -Wd + 0.16), P(x, t0, Wd - 0.16), P(x, t1, Wd - 0.16), P(x, t1, -Wd + 0.16)], part, c, out, Z);
        for (const [za, zb] of [[-Wd, -Wd + 0.16], [Wd - 0.16, Wd]]) k.face([P(x, t0, za), P(x, t0, zb), P(x, t1, zb), P(x, t1, za)], PART.PAINT, C.white, out, Z);
      } else {
        k.face([P(x, t0, -Wd), P(x, t0, Wd), P(x, t1, Wd), P(x, t1, -Wd)], part, c, out, Z);
      }
    }
    for (const z of [-0.78, 0.78]) {
      const o = P(x, 0.42, z).addScaledVector(out, 0.03);
      k.box(o, Z, v, out, 0.16, 0.08, 0.03, PART.PAINT, C.lamp);
    }
    // the Salzwelten plate on the orange (white lettering, read as a pale bar)
    k.box(P(x, 0.92, 0).addScaledVector(out, 0.015), Z, v, out, 0.42, 0.13, 0.015, PART.PAINT, C.white);
  }
  // the roof (rising a little to its middle) and the floor
  const roofUp = new THREE.Vector3(-Math.sin(CAR.theta), Math.cos(CAR.theta), 0);
  const crown = (x: number) => P(x, T, 0).addScaledVector(roofUp, 0.14);
  for (const z of [-Wd, Wd]) {
    k.face([P(-H, T, z), P(H, T, z), crown(H), crown(-H)], PART.PAINT, C.white, roofUp, X);
  }
  for (const x of [-H, H]) k.face([P(x, T, -Wd), P(x, T, Wd), crown(x)], PART.PAINT, x > 0 ? C.orange : C.orange, new THREE.Vector3(Math.sign(x), 0, 0));
  k.face([P(-H, 0, -Wd), P(H, 0, -Wd), P(H, 0, Wd), P(-H, 0, Wd)], PART.PAINT, C.chassis, new THREE.Vector3(0, -1, 0), X);
  // the frame and the bogies, their wheels on the rails
  const Yl = new THREE.Vector3(0, 1, 0);
  k.box(new THREE.Vector3(0, 0.42, 0), X, Yl, Z, H - 0.2, 0.12, Wd - 0.15, PART.PAINT, C.chassis);
  for (const x of [-CAR.bogie, CAR.bogie]) {
    k.box(new THREE.Vector3(x, 0.3, 0), X, Yl, Z, 0.55, 0.12, 0.8, PART.PAINT, C.chassis);
    for (const z of [-0.6, 0.6]) k.box(new THREE.Vector3(x, 0.2, z), X, Yl, Z, 0.3, 0.2, 0.06, PART.STEEL, C.frame);
  }
  return k.geometry();
}
