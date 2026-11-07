// The sled team on the island's ice: four pairs of Alaskan huskies on a gangline, a basket sled, the musher on
// the runners and Jack at the front of the basket with his camera to his eye, as it was on the lake on
// 24 March 2025. The dogs are a skinned husky (dogs-husky.ts, from pipeline/abisko_dogs.py) posed by numbers
// (dogs-pose.ts): its gaits (dogs-gait.ts) and the resting team's acts (dogs-acts.ts).
//
// Two ways, by the address (?team=):
// - rest (the default): the team waits on the ice near the shore in harness, the sled anchored and the musher on
//   its runners. One dog at a time, a few seconds apart, does something (lies down, rolls on its back in the
//   snow, sits and howls, shakes the snow off, wags, stands and stretches); between acts every dog is still but
//   for its breath. A click on the ice sends the team: it gets up, trots out over the far cut edge, and some
//   seconds later trots back in from the other edge and settles at its spot.
// - cross: the team crosses once on arrival and on a click, out of the void at one cut edge and off the other.
//
// And two paces (?pace=, read in def.ts): trot (the default), the working trot a tour team keeps on the lake;
// gallop, the rotary gallop of rounds one to three, and its trot home, as they were.
//
// It is night, so the team is seen the way a team is seen at night: by the musher's headlamp (dogs-lamp.ts), a
// warm point at his brow and a pool of its light over the snow and ice ahead of the dogs.
//
// Everything is a function of the clock: the team's place, each dog's stride and act, the lamp, the snow it
// kicks up and the marks it leaves (dogs-wake.ts). A held or stepped clock shows the same moment.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, clamp, dot, float, fwidth, interleavedGradientNoise, length, max, mix, mx_noise_float, normalize, normalLocal, normalWorld, normalView,
  positionGeometry, positionLocal, positionViewDirection, positionWorld, pow, screenCoordinate, sin, smoothstep, vec3, uniform, uv,
} from 'three/tsl';
import type { Env } from './env';
import { snowAt } from './dogs-ground';
import { createLamp, type Lamp } from './dogs-lamp';
import { LINES } from './dogs-rig';
import { KIND, SLED, sledMesh } from './dogs-sled';
import { createWake, swayAt } from './dogs-wake';
import { createHuskies, HUSKY_URL, ORDER, teamFile } from './dogs-husky';
import { blankPose, copyPose, lerpPose, type Pose } from './dogs-pose';
import { GALLOP, HOMEWARD, TROT, WORK, gaitPose, runFace, standPose } from './dogs-gait';
import { createActs, type ActKind, type Acts, type Rest } from './dogs-acts';
import { frameOf, type Terrain } from './terrain';
import { createFigures, FIGURES_URL } from './figures';

export interface Dogs {
  object: THREE.Object3D;
  /** ?team=rest (the default) or ?team=cross */
  readonly mode: 'rest' | 'cross';
  /** the musher's headlamp: its light at a world point (lamp.glow), for whatever else it should warm */
  lamp: Lamp;
  update(dt: number, t: number): void;
  /** Send the team across the ice. False if it is already under way. */
  run(): boolean;
  /** true while anything of the team moves (its shadows must be redrawn) */
  readonly running: boolean;
  /** resolves when the huskies and the figures are in (or could not be): def.ts holds the reveal for it, so the
   *  team appears with the island, never after it */
  loaded: Promise<void>;
  /** Jack's seat: 0 he rides in the basket .. 1 he is off it, at his tripod (figures.ts seat); his camera at his eye
   *  (dogs-sled.ts) goes with him */
  seat(gone: number): void;
  /** Send the team on from where it waits, whatever the click's arming (jack-sled.ts: the story's departures). False
   *  if it is not waiting. */
  go(): boolean;
  /** where the team is in its round: waiting (at its rest or at the route's stop), getting up, moving, or off the slab;
   *  `stop` is true while it waits at the route's stop; `over` while it is on its way over to the stop (findOver) */
  phase(): { state: 'rest' | 'ready' | 'run' | 'away' | 'home' | 'idle'; stop: boolean; route: boolean; over: boolean };
  /** Put the team at once at the route's stop, waiting, the dogs standing (jack-sled.ts: only while none of it, and
   *  not the stop, is in view: under the door's last frames). False without a route. */
  park(): boolean;
  /** the sled's frame in the world (x along the runners forward, y up, z to its right), as last placed */
  readonly sledMatrix: THREE.Matrix4;
  /** with a route (createDogs `route`): the sled's frame when it stands at the stop, for where he gets off; else null */
  readonly stopMatrix: THREE.Matrix4 | null;
}

/** A way round the lake that pulls up beside his spot (jack-sled.ts, ?sled=stop): the sled stops on the ice `off`
 *  metres from the shore nearest `near`, the basket beside the shore, and the team runs on along the shore. */
export interface RouteAsk {
  near: [number, number];
}

/** Start fetching the team's glTF files now (def.ts, at the start of ground()), so they arrive with the ground. */
export function prefetchTeam(): void {
  teamFile(HUSKY_URL, true);
  teamFile(FIGURES_URL, true);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** ?team=rest (the default) or ?team=cross */
const MODE: 'rest' | 'cross' = typeof location !== 'undefined' && new URLSearchParams(location.search).get('team') === 'cross' ? 'cross' : 'rest';
/** ?teamway=over (the default): with the route, the first departure goes over the ice to the stop (findOver);
 *  ?teamway=round: off the near edge and round the lake to it, as before November 7 */
const WAY: 'over' | 'round' = typeof location !== 'undefined' && new URLSearchParams(location.search).get('teamway') === 'round' ? 'round' : 'over';

/** The team along its line, metres behind the lead pair's station (a dog's station is under the middle of its back). */
const PAIRS = 4;
const GAP = 2.2;
/** each dog stands this far to its side of the gangline */
const LATERAL = 0.27;
/** from a dog's station forward to its nose */
const NOSE = 0.6;
const LINE_Y = LINES.tugTo[1];
/** the musher looks this far ahead of his leaders' station, metres */
const AIM_AHEAD = 3;

/** What the ice must be under the team: this far out from the shore, metres. */
const CLEAR = 1.7;
/** The default orbit's right, in the slab's x and z: the team crosses left to right as it is first seen. */
const SCREEN_RIGHT: [number, number] = [0.88, -0.474];
/** The default orbit's line of sight along the ground, and how far its elevation flattens a length lying along it. */
const SCREEN_DEEP: [number, number] = [0.474, 0.88];
const FLATTEN = 0.29;
/** what a device pixel covers at the team, metres, beyond which a harness strap (25 mm) is under a pixel and
 *  is not drawn */
const HARNESS_FAR = 0.02;
/** ... and beyond which the far body is drawn (its 16 mm grid is about two device pixels there) */
const FAR = 0.008;
/** A curve is no tighter than this, metres: a sled at a gallop on ice. */
const TIGHTEST = 30;
/** The line keeps this far from the cut edges it is not crossing, metres. */
const CUT_CLEAR = 8;
/** A stretch of the line that shows under this share of its length to the default orbit is run at the eye. */
const KNOT = 0.45;
/** On a grown cut the line runs on this far beyond each end of its curve, metres (GROWTH.md C.6), not to the slab's
 *  edges (680 m and more on the 700 m slab, two minutes at the trot) ... */
const RUN_ON = 120;
/** ... and the team fades into the dark over this much of each end of it, metres (night: a team 150 m off is a
 *  few pixels and its lamp) */
const FADE_M = 24;
/** ... and there it bends away from a shore it comes near: at this radius (m; a sled at a trot turns this tight
 *  easily), looking this far ahead (m), and stops this near the shore (m) */
const RUN_TURN = 10;
const RUN_LOOK = 12;
const RUN_CLEAR = 1.2;

/** each dog's place in its stride as the run starts, so the team ripples; its size; whether it leads with the other side */
const STRIDE0 = [0.0, 0.56, 0.31, 0.83, 0.64, 0.17, 0.92, 0.45];
const SIZE = [1.0, 0.97, 1.02, 1.0, 0.96, 1.03, 1.05, 1.02];
const OTHER_LEAD = [0, 1, 1, 0, 0, 0, 1, 1];
/** at a trot, the two that carry their tails up over their backs, as two of his team do (abisko-20250324-005, -015) */
const CURL = [0, 0, 1, 0, 0, 1, 0, 0];
/** the red-orange braided line of his frames (abisko-20250324-005, -015), linear */
const ROPE: [number, number, number] = [0.62, 0.075, 0.022];
/** the rope's radius (an 11 mm line) and how much longer than the span each kind of line is, at rest and at a run */
const ROPE_R = 0.0055;
const SLACK = { gang: [0.05, 0.0008], tug: [0.16, 0.0015], neck: [0.12, 0.02] };
/** at rest: how each dog begins, how far it has turned from the line (radians), its breath's phase */
const REST0: Rest[] = ['stand', 'lie', 'stand', 'sit', 'lie', 'stand', 'lie', 'stand'];
const TURN = [0.12, -0.3, 0.2, 0.35, -0.25, -0.15, 0.4, 0.1];

interface Line {
  length: number;
  /** where along it the chosen curve lies, when it was run on beyond its ends (runOn): the team rests on that */
  span?: [number, number];
  /** its ends lie out on the ice, not at the slab's edges (a grown cut): the team fades in and out there */
  capped?: boolean;
  /** the point s metres along from the entry edge (it runs on straight beyond both edges) and the way it heads */
  at(s: number, out: { x: number; z: number; hx: number; hz: number }): void;
}

/**
 * The team's line across the lake, from one cut edge to another: every pair of points on the slab's edge that
 * stand on the lake, joined by a curve (a shallow one, or a wide sweep), kept if the whole of it is clear of
 * the shore and no tighter than a sled can take. The best is the one that shows longest across the default
 * orbit's view and is nowhere run straight at the eye (where the team is foreshortened to a knot), crosses
 * snow and bare ice both, more than once, with snow under it as it arrives, and keeps off the cut edges
 * between its ends.
 *
 * It is chosen on the 60 m cut's square (terrain.ts CutDoc.origin: where that square's centre lies on this slab),
 * so on a larger cut the team keeps the route and the rest it had there as nearly as it can: an end that falls
 * inside this slab runs on straight to its edge, over the ice the slab gained, and where that run comes too near
 * the shore the next best line of that square is taken. (Should none run on clear, the line is chosen on this
 * slab's own square.)
 *
 * A grown cut (terrain.ts Outer, round four) has the 66 m cut's line exactly: it is chosen as there, from the
 * inset's own ground, on the 60 m square and run on to the inset's edges, or (should none run on clear) on the
 * inset's own square, as the 66 m cut's is on its slab's: the search is never made over the grown slab's own square,
 * a hundred times the 60 m one. Beyond the inset it runs on over the grown ice, to RUN_ON metres from each end of
 * its curve or short of the first land, not to the slab's edges 300 m and more away, and the team fades into the
 * dark at its ends (createDogs, uSeen).
 */
function findLine(terrain: Terrain, snow: (x: number, z: number) => number): Line | null {
  const [ox, oz] = frameOf(terrain.doc).origin;
  const O = terrain.outer;
  if (ox || oz) {
    const lines = findLineOn(terrain, snow, ox, oz, Math.min(30, terrain.size / 2), 80);
    // (the square it first runs on to: the slab, or a grown cut's inset)
    const [cx, cz, half] = O ? [O.at[0], O.at[1], O.inset.size / 2] : [0, 0, terrain.size / 2];
    for (const line of lines) {
      const reach = runOn(terrain, line, cx, cz, half);
      if (reach) return O ? runOut(terrain, line, RUN_ON, cx, cz, half) : reach;
    }
  }
  if (O) {
    const line = findLineOn(terrain, snow, O.at[0], O.at[1], O.inset.size / 2, 1)[0];
    return line ? runOut(terrain, line, RUN_ON, O.at[0], O.at[1], O.inset.size / 2) : null;
  }
  return findLineOn(terrain, snow, 0, 0, terrain.size / 2, 1)[0] ?? null;
}

/** how far from (x, z) along (dx, dz) the edge of the square of half side `half` centred on (cx, cz) is */
function toEdge(x: number, z: number, dx: number, dz: number, cx: number, cz: number, half: number): number {
  const tx = dx > 1e-9 ? (half - (x - cx)) / dx : dx < -1e-9 ? (-half - (x - cx)) / dx : Infinity;
  const tz = dz > 1e-9 ? (half - (z - cz)) / dz : dz < -1e-9 ? (-half - (z - cz)) / dz : Infinity;
  return Math.max(0, Math.min(tx, tz));
}

/** A line that ends inside the square (cx, cz, half), run on straight from both ends to its edges; null if that
 *  meets land. */
function runOn(terrain: Terrain, line: Line, cx: number, cz: number, half: number): Line | null {
  const p = { x: 0, z: 0, hx: 1, hz: 0 };
  line.at(0, p);
  const e0 = toEdge(p.x, p.z, -p.hx, -p.hz, cx, cz, half);
  line.at(line.length, p);
  const e1 = toEdge(p.x, p.z, p.hx, p.hz, cx, cz, half);
  const length = line.length + e0 + e1;
  for (let s = 0; s <= length; s += 0.25) {
    line.at(s - e0, p);
    if ((s < e0 || s > e0 + line.length) && terrain.shoreAt(p.x, p.z) > -CLEAR) return null;
  }
  return { length, span: [e0, e0 + line.length], at: (s, out) => line.at(s - e0, out) };
}

/**
 * A curve run on from both ends over a grown slab's ice, up to `cap` metres a side: straight as far as the 66 m cut
 * runs it (to the inset's edges, `cx, cz, half`), then on, bending away from the shore where it comes near, at the
 * trot's own turn (RUN_TURN), and ending short of land and of the slab's edges. (The 66 m cut's line can end a
 * couple of metres off its shore, headed at it: on that cut it goes off the slab there, here the ice goes on.)
 */
function runOut(terrain: Terrain, line: Line, cap: number, cx: number, cz: number, half: number): Line {
  const slab = terrain.size / 2;
  const STEP = 0.25;
  const p = { x: 0, z: 0, hx: 1, hz: 0 };
  /** the least shore distance (as a positive clearance) along heading (hx, hz) from (x, z), over the next LOOK metres */
  const ahead = (x: number, z: number, hx: number, hz: number): number => {
    let c = Infinity;
    for (let d = 1.5; d <= RUN_LOOK; d += 1.5) c = Math.min(c, -terrain.shoreAt(x + hx * d, z + hz * d));
    return c;
  };
  /** the way on from the curve's end s0 (way -1: back from its start), as points every STEP metres */
  const path = (s0: number, way: number): Float32Array => {
    line.at(s0, p);
    let x = p.x, z = p.z, hx = p.hx * way, hz = p.hz * way;
    const straight = toEdge(x, z, hx, hz, cx, cz, half);
    const out: number[] = [];
    for (let d = STEP; d <= cap; d += STEP) {
      if (d > straight && ahead(x, z, hx, hz) < CLEAR + 2) {
        // turn toward the side the ice opens on
        const a = 0.35, ca = Math.cos(a), sa = Math.sin(a);
        const left = ahead(x, z, hx * ca - hz * sa, hx * sa + hz * ca), right = ahead(x, z, hx * ca + hz * sa, -hx * sa + hz * ca);
        const t = (STEP / RUN_TURN) * (left > right ? 1 : -1), ct = Math.cos(t), st = Math.sin(t);
        [hx, hz] = [hx * ct - hz * st, hx * st + hz * ct];
      }
      x += hx * STEP; z += hz * STEP;
      if (terrain.shoreAt(x, z) > -RUN_CLEAR || Math.abs(x) > slab - 2 || Math.abs(z) > slab - 2) break;
      out.push(x, z);
    }
    return Float32Array.from(out);
  };
  const back = path(0, -1), on = path(line.length, 1);
  const e0 = (back.length / 2) * STEP, e1 = (on.length / 2) * STEP;
  /** a point d metres along a path (0: the curve's end; past its last point it goes on straight) and the way it
   *  heads there, in the way of travel `way` */
  const along = (pts: Float32Array, s0: number, way: number, d: number, out: { x: number; z: number; hx: number; hz: number }) => {
    line.at(s0, p);
    const n = pts.length / 2;
    const f = Math.max(0, d / STEP);
    const i = Math.max(0, Math.min(n - 1, Math.floor(f)));
    const ax = i ? pts[i * 2 - 2] : p.x, az = i ? pts[i * 2 - 1] : p.z;
    const bx = n ? pts[i * 2] : p.x + p.hx * way * STEP, bz = n ? pts[i * 2 + 1] : p.z + p.hz * way * STEP;
    const k = f - i, hx = (bx - ax) / STEP, hz = (bz - az) / STEP, h = Math.hypot(hx, hz) || 1;
    out.x = ax + (bx - ax) * k; out.z = az + (bz - az) * k;
    out.hx = (hx / h) * way; out.hz = (hz / h) * way;
  };
  return {
    length: e0 + line.length + e1,
    span: [e0, e0 + line.length],
    capped: true,
    at(s, out) {
      if (s < e0) along(back, 0, -1, e0 - s, out);
      else if (s > e0 + line.length) along(on, line.length, 1, s - e0 - line.length, out);
      else line.at(s - e0, out);
    },
  };
}

/** findLine on the square of side 2 h centred on (mx, mz), its ends on that square's edges: the best `count`, best first. */
function findLineOn(terrain: Terrain, snow: (x: number, z: number) => number, mx: number, mz: number, h: number, count: number): Line[] {
  const half = h;
  const ends: { x: number; z: number; nx: number; nz: number }[] = [];
  for (let u = -half + 2.5; u <= half - 2.5; u += 1.25) {
    for (const [x0, z0, nx, nz] of [[u, -half, 0, -1], [u, half, 0, 1], [-half, u, -1, 0], [half, u, 1, 0]]) {
      const x = x0 + mx, z = z0 + mz;
      if (terrain.shoreAt(x, z) < -CLEAR - 0.4 && terrain.shoreAt(x - nx * 2, z - nz * 2) < -CLEAR - 0.4) ends.push({ x, z, nx, nz });
    }
  }
  const found: { a: typeof ends[0]; b: typeof ends[0]; cx: number; cz: number; score: number }[] = [];
  const STEPS = 56;
  const xs = new Float32Array(STEPS + 1), zs = new Float32Array(STEPS + 1), on = new Uint8Array(STEPS + 1);
  for (const a of ends) for (const b of ends) {
    if (a === b || (a.nx === b.nx && a.nz === b.nz)) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const chord = Math.hypot(dx, dz);
    // left to right as it is first seen
    if (chord < 24 || dx * SCREEN_RIGHT[0] + dz * SCREEN_RIGHT[1] < 0) continue;
    for (const bend of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) for (const skew of bend ? [0.5, 0.38, 0.62] : [0.5]) {
      const cx = a.x + dx * skew - (dz / chord) * bend * chord, cz = a.z + dz * skew + (dx / chord) * bend * chord;
      // it must cross each edge squarely enough that the team is not half in the void along it
      const ta = Math.hypot(cx - a.x, cz - a.z), tb = Math.hypot(b.x - cx, b.z - cz);
      if (Math.abs(((cx - a.x) * a.nx + (cz - a.z) * a.nz) / ta) < 0.5 || Math.abs(((b.x - cx) * b.nx + (b.z - cz) * b.nz) / tb) < 0.5) continue;
      const ax = 2 * (a.x - 2 * cx + b.x), az = 2 * (a.z - 2 * cz + b.z);
      let ok = true, len = 0, shown = 0, knot = 0;
      xs[0] = a.x; zs[0] = a.z;
      for (let k = 1; k <= STEPS && ok; k++) {
        const t = k / STEPS;
        const x = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * cx + t * t * b.x, z = (1 - t) * (1 - t) * a.z + 2 * t * (1 - t) * cz + t * t * b.z;
        if (k < STEPS && (Math.abs(x - mx) > half - 0.02 || Math.abs(z - mz) > half - 0.02)) ok = false;
        else if (terrain.shoreAt(x, z) > -CLEAR) ok = false;
        const vx = 2 * ((1 - t) * (cx - a.x) + t * (b.x - cx)), vz = 2 * ((1 - t) * (cz - a.z) + t * (b.z - cz));
        const sp = Math.hypot(vx, vz);
        if (Math.abs(vx * az - vz * ax) * TIGHTEST > sp * sp * sp) ok = false;
        const sx = x - xs[k - 1], sz = z - zs[k - 1];
        const run = Math.hypot(sx, sz);
        const seen = Math.hypot(sx * SCREEN_RIGHT[0] + sz * SCREEN_RIGHT[1], (sx * SCREEN_DEEP[0] + sz * SCREEN_DEEP[1]) * FLATTEN);
        len += run;
        shown += seen;
        // a stretch run at the eye shows the team as a knot
        if (seen < run * KNOT) knot += run;
        xs[k] = x; zs[k] = z;
        on[k] = snow(x, z) > 0.5 ? 1 : 0;
      }
      if (!ok) continue;
      const step = len / STEPS;
      let white = 0, changes = 0, early = 0, earlyN = 0, edge = 0;
      for (let k = 1; k <= STEPS; k++) {
        white += on[k];
        if (k > 1 && on[k] !== on[k - 1]) changes++;
        const gone = k * step;
        if (gone < 9) { early += on[k]; earlyN++; }
        // near a cut edge (but for the edge it is crossing, close to that crossing)
        let off = 1e9;
        for (const [d, nx, nz] of [[half - (xs[k] - mx), 1, 0], [half + (xs[k] - mx), -1, 0], [half - (zs[k] - mz), 0, 1], [half + (zs[k] - mz), 0, -1]]) {
          if ((gone < 7 && nx === a.nx && nz === a.nz) || (gone > len - 7 && nx === b.nx && nz === b.nz)) continue;
          off = Math.min(off, d);
        }
        edge += Math.max(0, 1 - off / CUT_CLEAR) * step;
      }
      const share = white / STEPS;
      const score = shown + 18 * Math.max(0, 1 - Math.abs(share - 0.58) / 0.58) + 1.6 * Math.min(changes, 5) + 4 * (early / Math.max(1, earlyN)) - 1.5 * edge - 0.5 * knot - (bend ? 0 : 2);
      found.push({ a, b, cx, cz, score });
    }
  }
  // (best first; of equal scores the first found, as a running maximum would keep it)
  found.sort((p, q) => q.score - p.score);
  return found.slice(0, count).map(({ a, b, cx, cz }) => curveLine(a, b, cx, cz));
}

/**
 * The route for ?sled=stop (jack-sled.ts): the team pulls up on the ice beside his spot, `STOP_OFF` metres off the shore
 * nearest `near`, heading along that shore toward the near cut edge (+z), and runs on along it, ROUTE_OFF metres off,
 * and off the slab; it came there the same way from the other side, along the shore round the lake's corner and in from
 * the far edge. Each way is marched from the stop at a quarter metre a step, turned no tighter than the trot's own turn
 * (RUN_TURN) toward whichever heading keeps the shore nearest ROUTE_OFF over the next ROUTE_LOOK metres. Null where no
 * stop is found or a way comes nearer the shore than RUN_CLEAR (then the team keeps its line, and ?sled=stop falls back
 * to the swap out of view). `stop` is the leaders' station when the basket's seat is at the stop; `sled` the sled's
 * frame there (as placeTeam lays it at rest, less the pitch).
 */
const STOP_OFF = 2.0;
const ROUTE_OFF = 3.2;
const ROUTE_LOOK = 12;
function findRoute(terrain: Terrain, near: [number, number], half: number, sledBack: number): { line: Line; stop: number; sled: THREE.Matrix4; at: [number, number] } | null {
  const clear = (x: number, z: number): number => -terrain.shoreAt(x, z);
  let at: [number, number] | null = null, bd = Infinity;
  for (let dx = -14; dx <= 14; dx += 0.25) for (let dz = -14; dz <= 14; dz += 0.25) {
    const x = near[0] + dx, z = near[1] + dz;
    if (Math.abs(clear(x, z) - STOP_OFF) > 0.12 || Math.abs(x) > half - 6 || Math.abs(z) > half - 6) continue;
    const d = Math.hypot(dx, dz);
    if (d < bd) { bd = d; at = [x, z]; }
  }
  if (!at) return null;
  const e = 0.5;
  const gx = terrain.shoreAt(at[0] + e, at[1]) - terrain.shoreAt(at[0] - e, at[1]);
  const gz = terrain.shoreAt(at[0], at[1] + e) - terrain.shoreAt(at[0], at[1] - e);
  let tx = -gz, tz = gx;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl; tz /= tl;
  if (tz < 0) { tx = -tx; tz = -tz; }
  const STEP = 0.25, TURN = STEP / RUN_TURN;
  const march = (hx0: number, hz0: number): number[] | null => {
    let x = at![0], z = at![1], hx = hx0, hz = hz0;
    const out: number[] = [];
    for (let d = STEP; d < 600; d += STEP) {
      const want = STOP_OFF + (ROUTE_OFF - STOP_OFF) * Math.min(1, d / 10);
      let pick = 0, score = -Infinity;
      for (const a of [-TURN, -TURN / 2, 0, TURN / 2, TURN]) {
        const ca = Math.cos(a), sa = Math.sin(a), nx = hx * ca - hz * sa, nz = hx * sa + hz * ca;
        let sc = 0;
        for (let l = 1; l <= ROUTE_LOOK; l += 1) {
          const c = clear(x + nx * l, z + nz * l);
          sc -= (Math.abs(c - want) * (c < want ? 4 : 1)) / (1 + l * 0.3);
        }
        if (sc > score) { score = sc; pick = a; }
      }
      const ca = Math.cos(pick), sa = Math.sin(pick);
      [hx, hz] = [hx * ca - hz * sa, hx * sa + hz * ca];
      x += hx * STEP; z += hz * STEP;
      out.push(x, z);
      if (Math.abs(x) > half + 1 || Math.abs(z) > half + 1) return out;
      if (d > 3 && clear(x, z) < RUN_CLEAR) return null;
    }
    return null;
  };
  const on = march(tx, tz), back = march(-tx, -tz);
  if (!on || !back) return null;
  const xs: number[] = [], zs: number[] = [];
  for (let i = back.length - 2; i >= 0; i -= 2) { xs.push(back[i]); zs.push(back[i + 1]); }
  xs.push(at[0]); zs.push(at[1]);
  for (let i = 0; i < on.length; i += 2) { xs.push(on[i]); zs.push(on[i + 1]); }
  const n = xs.length, ss = new Float32Array(n);
  for (let i = 1; i < n; i++) ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  const total = ss[n - 1];
  const sAt = ss[back.length / 2];
  const head = (i: number): [number, number] => {
    const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
    const hx = xs[b] - xs[a], hz = zs[b] - zs[a], h = Math.hypot(hx, hz) || 1;
    return [hx / h, hz / h];
  };
  const h0 = head(0), h1 = head(n - 1);
  const line: Line = {
    length: total,
    at(s, out) {
      if (s <= 0) { out.x = xs[0] + h0[0] * s; out.z = zs[0] + h0[1] * s; out.hx = h0[0]; out.hz = h0[1]; return; }
      if (s >= total) { out.x = xs[n - 1] + h1[0] * (s - total); out.z = zs[n - 1] + h1[1] * (s - total); out.hx = h1[0]; out.hz = h1[1]; return; }
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ss[mid] <= s) lo = mid; else hi = mid; }
      const f = (s - ss[lo]) / (ss[hi] - ss[lo] || 1);
      out.x = xs[lo] + (xs[hi] - xs[lo]) * f;
      out.z = zs[lo] + (zs[hi] - zs[lo]) * f;
      const a = head(lo), b = head(hi);
      const hx = a[0] + (b[0] - a[0]) * f, hz = a[1] + (b[1] - a[1]) * f, h = Math.hypot(hx, hz) || 1;
      out.hx = hx / h; out.hz = hz / h;
    },
  };
  // the basket's seat (the sled's frame x 0.3) over the stop
  const stop = sAt - 0.3 + sledBack;
  const p = { x: 0, z: 0, hx: 1, hz: 0 };
  line.at(sAt - 0.3, p);
  const y = terrain.heightAt(p.x, p.z);
  const sled = new THREE.Matrix4().makeBasis(new THREE.Vector3(p.hx, 0, p.hz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-p.hz, 0, p.hx)).setPosition(p.x, y, p.z);
  return { line, stop, sled, at };
}

/**
 * THE WAY OVER (?teamway=over, the default; Jack's review of November 7, M11: "I might want to have the dogs appear on
 * the ice to start ... barely on screen here on the ice and then they go over"). The team's first trip goes from its
 * rest on the ice, where the intro film's last frame has it, over the ice to the route's stop beside his spot, in
 * view, instead of off the near edge and round the lake (20 s off the slab, ?teamway=round as before). Its rest lies
 * in a corner (the shore beside it, the near cut edge ahead), so the way starts with a come-around: the leaders swing
 * round in the tightest of OVER_RADII that fits, and the team runs on in a sled's own turns (OVER_TURN) to join the
 * route's way in some metres before the stop, so it pulls up exactly as the route's homecomings do, its frame
 * `stopMatrix`. Each candidate is a turn, a straight and a turn (the tangent between the two circles), kept if the
 * whole of it stays RUN_CLEAR off the shore and OVER_EDGE inside the slab, and the leaders never come within
 * OVER_SELF of the team's own body behind them; the gentlest come-around wins, then the shortest. Null where none fits
 * (the team keeps the round).
 *
 * The pace: from standing, A_UP up to the working trot, slowed on a turn to what A_LAT allows (a 3 m come-around at
 * 1.7 m/s, nearly a walk), and A_DOWN down to the stop.
 */
const OVER_RADII = [10, 8, 6, 5, 4, 3.5, 3, 2.6];
const OVER_TURN = [10, 8];
const OVER_EDGE = 1.5;
const OVER_SELF = 2;
const A_LAT = 1.0;
const A_UP = 0.8;
const A_DOWN = 1.6;
interface Over {
  line: Line;
  /** the leaders' stations on it: at the team's rest (the start) and at the stop */
  from: number;
  stop: number;
  /** the leaders' station t seconds after the team starts off; the seconds to the stop */
  at(t: number): number;
  T: number;
  /** what was chosen, for the checks */
  shape: { come: number; turn: number; sides: [number, number]; join: number; length: number; ms: number };
}
function findOver(terrain: Terrain, line: Line, lead0: number, route: { line: Line; stop: number }, half: number, tailBack: number, speed: number): Over | null {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const STEP = 0.25;
  const p = { x: 0, z: 0, hx: 1, hz: 0 };
  line.at(lead0, p);
  const P0x = p.x, P0z = p.z, H0x = p.hx, H0z = p.hz;
  // the line behind the leaders at the rest: the team's body as it starts, and the way's first stations
  const pre = Math.ceil((tailBack + 3) / STEP);
  const bodyX: number[] = [], bodyZ: number[] = [];
  for (let i = pre; i >= 1; i--) { line.at(lead0 - i * STEP, p); bodyX.push(p.x); bodyZ.push(p.z); }
  const lim = half - OVER_EDGE;
  const selfFrom = Math.ceil((tailBack + 1) / STEP), selfTo = Math.floor(6 / STEP);
  /** the turn, straight, turn from the rest to (jx, jz) heading (jhx, jhz): its samples every STEP, or null */
  const csc = (r1: number, s1: number, r2: number, s2: number, jx: number, jz: number, jhx: number, jhz: number, longest: number) => {
    const c1x = P0x - s1 * r1 * H0z, c1z = P0z + s1 * r1 * H0x;
    const c2x = jx - s2 * r2 * jhz, c2z = jz + s2 * r2 * jhx;
    const dx = c2x - c1x, dz = c2z - c1z, D2 = dx * dx + dz * dz;
    const k = s2 * r2 - s1 * r1;
    if (D2 <= k * k + 1e-6) return null;
    const L = Math.sqrt(D2 - k * k);
    const ux = (L * dx + k * dz) / D2, uz = (L * dz - k * dx) / D2;
    const turn = (ax: number, az: number, bx: number, bz: number, s: number) => {
      let a = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) * s;
      if (a < 0) a += Math.PI * 2;
      return a;
    };
    const th1 = turn(H0x, H0z, ux, uz, s1), th2 = turn(ux, uz, jhx, jhz, s2);
    const len = r1 * th1 + L + r2 * th2;
    if (len >= longest) return null;
    const n = Math.max(1, Math.round(len / STEP));
    const xs = new Float32Array(n), zs = new Float32Array(n), rad = new Float32Array(n);
    const b1 = r1 * th1, b2 = b1 + L;
    const t1x = c1x + s1 * r1 * uz, t1z = c1z - s1 * r1 * ux;
    for (let i = 0; i < n; i++) {
      const d = ((i + 1) / n) * len;
      let x: number, z: number;
      if (d <= b1) {
        const a = (s1 * d) / r1, ca = Math.cos(a), sa = Math.sin(a), ox = P0x - c1x, oz = P0z - c1z;
        x = c1x + ox * ca - oz * sa; z = c1z + ox * sa + oz * ca; rad[i] = r1;
      } else if (d <= b2) {
        x = t1x + ux * (d - b1); z = t1z + uz * (d - b1); rad[i] = 1e9;
      } else {
        // back from the join along the second turn
        const a = (-s2 * (len - d)) / r2, ca = Math.cos(a), sa = Math.sin(a), ox = jx - c2x, oz = jz - c2z;
        x = c2x + ox * ca - oz * sa; z = c2z + ox * sa + oz * ca; rad[i] = r2;
      }
      if (Math.abs(x) > lim || Math.abs(z) > lim) return null;
      xs[i] = x; zs[i] = z;
    }
    for (let i = 0; i < n; i++) if (terrain.shoreAt(xs[i], zs[i]) > -RUN_CLEAR) return null;
    // the leaders never run into their own team: the stations the team covers behind them, all but the nearest
    const at = (j: number): [number, number] => (j < 0 ? [bodyX[pre + j], bodyZ[pre + j]] : [xs[j], zs[j]]);
    for (let i = 0; i < n; i++) {
      for (let j = i - selfFrom; j <= i - selfTo; j++) {
        if (j < -pre) continue;
        const [qx, qz] = at(j);
        if ((xs[i] - qx) ** 2 + (zs[i] - qz) ** 2 < OVER_SELF * OVER_SELF) return null;
      }
    }
    return { len, xs, zs, rad };
  };
  type Pick = { len: number; xs: Float32Array; zs: Float32Array; rad: Float32Array; join: number; r1: number; r2: number; s1: number; s2: number };
  const found: { best: Pick | null } = { best: null };
  for (const r1 of OVER_RADII) {
    for (const s1 of [1, -1]) for (const s2 of [1, -1]) for (const r2 of OVER_TURN) {
      // (the join a whole number of metres before the stop, so the stop falls on a sample)
      for (let back = 8; back <= 40; back++) {
        const sj = route.stop - back;
        route.line.at(sj, p);
        const c = csc(r1, s1, r2, s2, p.x, p.z, p.hx, p.hz, found.best ? found.best.len : Infinity);
        if (c) found.best = { ...c, join: sj, r1, r2, s1, s2 };
      }
    }
    if (found.best) break;
  }
  const best = found.best;
  if (!best) return null;
  // the way as one line: the rest's line behind the leaders, the turns, the route from the join on and off the slab
  const xs: number[] = [...bodyX, P0x], zs: number[] = [...bodyZ, P0z], vmax: number[] = new Array(pre + 1).fill(speed);
  for (let i = 0; i < best.xs.length; i++) { xs.push(best.xs[i]); zs.push(best.zs[i]); vmax.push(Math.min(speed, Math.sqrt(A_LAT * best.rad[i]))); }
  const iJoin = xs.length - 1;
  for (let s = best.join + STEP; s <= route.line.length + 2; s += STEP) { route.line.at(s, p); xs.push(p.x); zs.push(p.z); vmax.push(speed); }
  const n = xs.length;
  const ss = new Float32Array(n);
  for (let i = 1; i < n; i++) ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  const iFrom = pre, iStop = Math.min(n - 1, iJoin + Math.round((route.stop - best.join) / STEP));
  // the pace: up from standing, held under the turns' limits, down to the stop
  const v = new Float32Array(n);
  v[iFrom] = 0;
  for (let i = iFrom + 1; i <= iStop; i++) v[i] = Math.min(vmax[i], Math.sqrt(v[i - 1] ** 2 + 2 * A_UP * (ss[i] - ss[i - 1])));
  v[iStop] = 0;
  for (let i = iStop - 1; i > iFrom; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * A_DOWN * (ss[i + 1] - ss[i])));
  const ts = new Float32Array(n);
  for (let i = iFrom + 1; i <= iStop; i++) ts[i] = ts[i - 1] + (ss[i] - ss[i - 1]) / Math.max(0.08, (v[i] + v[i - 1]) / 2);
  const T = ts[iStop];
  const head = (i: number): [number, number] => {
    const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
    const hx = xs[b] - xs[a], hz = zs[b] - zs[a], h = Math.hypot(hx, hz) || 1;
    return [hx / h, hz / h];
  };
  const h0 = head(0), h1 = head(n - 1);
  const total = ss[n - 1];
  const way: Line = {
    length: total,
    at(s, out) {
      if (s <= 0) { out.x = xs[0] + h0[0] * s; out.z = zs[0] + h0[1] * s; out.hx = h0[0]; out.hz = h0[1]; return; }
      if (s >= total) { out.x = xs[n - 1] + h1[0] * (s - total); out.z = zs[n - 1] + h1[1] * (s - total); out.hx = h1[0]; out.hz = h1[1]; return; }
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ss[mid] <= s) lo = mid; else hi = mid; }
      const f = (s - ss[lo]) / (ss[hi] - ss[lo] || 1);
      out.x = xs[lo] + (xs[hi] - xs[lo]) * f;
      out.z = zs[lo] + (zs[hi] - zs[lo]) * f;
      const a = head(lo), b = head(hi);
      const hx = a[0] + (b[0] - a[0]) * f, hz = a[1] + (b[1] - a[1]) * f, h = Math.hypot(hx, hz) || 1;
      out.hx = hx / h; out.hz = hz / h;
    },
  };
  return {
    line: way,
    from: ss[iFrom],
    stop: ss[iStop],
    T,
    at(t) {
      if (t <= 0) return ss[iFrom];
      if (t >= T) return ss[iStop];
      let lo = iFrom, hi = iStop;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid; }
      return ss[lo] + (ss[hi] - ss[lo]) * ((t - ts[lo]) / (ts[hi] - ts[lo] || 1));
    },
    shape: { come: best.r1, turn: best.r2, sides: [best.s1, best.s2], join: +best.join.toFixed(2), length: +(ss[iStop] - ss[iFrom]).toFixed(1), ms: +((typeof performance !== 'undefined' ? performance.now() : 0) - t0).toFixed(1) },
  };
}

/** The quadratic curve from a to b with control point (cx, cz), by arc length. */
function curveLine(a: { x: number; z: number }, b: { x: number; z: number }, cx: number, cz: number): Line {
  // by arc length
  const M = 256;
  const px = new Float32Array(M + 1), pz = new Float32Array(M + 1), ss = new Float32Array(M + 1);
  for (let k = 0; k <= M; k++) {
    const t = k / M;
    px[k] = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * cx + t * t * b.x;
    pz[k] = (1 - t) * (1 - t) * a.z + 2 * t * (1 - t) * cz + t * t * b.z;
    ss[k] = k ? ss[k - 1] + Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]) : 0;
  }
  const total = ss[M];
  const h0 = Math.hypot(px[1] - px[0], pz[1] - pz[0]), h1 = Math.hypot(px[M] - px[M - 1], pz[M] - pz[M - 1]);
  const d0: [number, number] = [(px[1] - px[0]) / h0, (pz[1] - pz[0]) / h0], d1: [number, number] = [(px[M] - px[M - 1]) / h1, (pz[M] - pz[M - 1]) / h1];
  return {
    length: total,
    at(s, out) {
      if (s <= 0) { out.x = px[0] + d0[0] * s; out.z = pz[0] + d0[1] * s; out.hx = d0[0]; out.hz = d0[1]; return; }
      if (s >= total) { out.x = px[M] + d1[0] * (s - total); out.z = pz[M] + d1[1] * (s - total); out.hx = d1[0]; out.hz = d1[1]; return; }
      let lo = 0, hi = M;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ss[mid] <= s) lo = mid; else hi = mid; }
      const f = (s - ss[lo]) / (ss[hi] - ss[lo]);
      out.x = px[lo] + (px[hi] - px[lo]) * f;
      out.z = pz[lo] + (pz[hi] - pz[lo]) * f;
      const k0 = Math.max(0, lo - 1), k1 = Math.min(M, hi + 1);
      const h = Math.hypot(px[k1] - px[k0], pz[k1] - pz[k0]);
      out.hx = (px[k1] - px[k0]) / h;
      out.hz = (pz[k1] - pz[k0]) / h;
    },
  };
}

/**
 * The light every figure of the team shares beyond the key (which the standard model takes, with its shadow):
 * the sky from all round, a rim of it, and the headlamp from behind, warm on whatever faces it and along every
 * edge it grazes. `shade` 0..1 is how much of the sky a point sees past the figure's own body.
 */
export function figureLight(env: Env, lamp: Lamp, albedo: N, shade: N = float(1)): N {
  const sky = env.uSkyLight as N;
  const up = normalWorld.y.mul(0.5).add(0.5);
  // the whole sky is lit, and the snow throws a good share of it back up (snow under a night sky sends back most
  // of what it gets, so the undersides of dark cloth keep their shape rather than crush to black)
  const around = sky.mul(up.mul(0.45).add(0.55)).mul(0.2).mul(shade);
  // fur and cloth catch the sky at their edges whatever their own colour: it is what parts a black dog from black ice
  const edge = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 2.4).toVar();
  const rim = sky.mul(edge).mul(up.mul(0.6).add(0.4)).mul(0.5);
  const sheen = mix(vec3(0.5), albedo, 0.4);
  // the lamp: full on what faces it, and a line of it along the edges of what is turned away
  const glow = lamp.glow(positionWorld).toVar();
  const facing = clamp(dot(normalWorld, lamp.toward(positionWorld)).add(0.35).div(1.35), 0, 1).toVar();
  const lit = albedo.mul(0.7).add(0.012).mul(glow).mul(facing).mul(shade.mul(0.5).add(0.5));
  // the edge line is the lamp grazing fur and cloth: only where the lamp reaches round to it, never on a side
  // turned full away (a paw sole, the far side of a tail) and by the same falling-off glow as the rest
  const lampRim = sheen.mul(glow).mul(edge).mul(smoothstep(0.12, 0.5, facing)).mul(0.6);
  return albedo.mul(around).add(sheen.mul(rim)).add(lit).add(lampRim);
}

/** true inside the slab's square: the void beyond the cut edges is the wings, where nothing is seen */
export const onStage = (half: number): N => abs(positionWorld.x).lessThanEqual(half).and(abs(positionWorld.z).lessThanEqual(half));

/** the crossing's pace: the working trot (the default), or the gallop of rounds one to three */
export type Pace = 'trot' | 'gallop';

export function createDogs(terrain: Terrain, env: Env, pace: Pace = 'trot', o: { route?: RouteAsk } = {}): Dogs {
  const object = new THREE.Group();
  object.name = 'abisko-dogs';
  object.visible = false;
  const half = terrain.size / 2;
  // the snow as the ground draws it (dogs-ground.ts), for the line, the wake and the sled's light
  const snow = snowAt(terrain);
  // the snow's share under the sled, over the ground its people see from it (a disc of three metres)
  const DISC = [[0, 0], ...[1, 2, 3].flatMap((r) => Array.from({ length: 8 }, (_, i) => [r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]))];
  const sledSnow = (x: number, z: number): number => DISC.reduce((a, [dx, dz]) => a + snow(x + dx, z + dz), 0) / DISC.length;
  const line = findLine(terrain, snow);
  const COUNT = PAIRS * 2;
  const lamp = createLamp(terrain, env, line ?? { length: 1, at(_s, o) { o.x = 0; o.z = 0; o.hx = 1; o.hz = 0; } }, { lateral: LATERAL });
  if (!line) return { object, mode: MODE, lamp, update() {}, run: () => false, running: false, loaded: Promise.resolve(), seat() {}, go: () => false, park: () => false, phase: () => ({ state: 'idle', stop: false, route: false, over: false }), sledMatrix: new THREE.Matrix4(), stopMatrix: null };

  object.add(lamp.object);

  // what of the team is drawn: what is on the slab and, where the line ends out on the ice (a grown cut), the share
  // `uSeen` of it as the team fades into the dark at either end (a stipple, the same for every part of it)
  const uSeen = uniform(1);
  const stage = (): N => (line.capped ? onStage(half).and(interleavedGradientNoise(screenCoordinate).lessThan(uSeen)) : onStage(half));

  // ---- the dogs ----
  const huskies = createHuskies(env, lamp, COUNT, figureLight, stage());
  object.add(huskies.object);

  // ---- the sled, the musher and Jack: one rigid body; only the musher's knees give ----
  const uGive = uniform(0);
  let figureTriangles = 0;
  const sm = sledMesh();
  const sledGeo = new THREE.BufferGeometry();
  {
    const n = sm.position.length / 3;
    const v = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      v.set(sm.position.subarray(i * 3, i * 3 + 3), i * 16);
      v.set(sm.normal.subarray(i * 3, i * 3 + 3), i * 16 + 3);
      v.set(sm.color.subarray(i * 3, i * 3 + 3), i * 16 + 6);
      v.set(sm.give.subarray(i * 2, i * 2 + 2), i * 16 + 9);
      v[i * 16 + 11] = sm.shade[i];
      v.set(sm.axis.subarray(i * 3, i * 3 + 3), i * 16 + 12);
      v[i * 16 + 15] = sm.kind[i];
    }
    const vb = new THREE.InterleavedBuffer(v, 16);
    sledGeo.setAttribute('position', new THREE.InterleavedBufferAttribute(vb, 3, 0));
    sledGeo.setAttribute('normal', new THREE.InterleavedBufferAttribute(vb, 3, 3));
    sledGeo.setAttribute('aTint', new THREE.InterleavedBufferAttribute(vb, 3, 6));
    sledGeo.setAttribute('aGive', new THREE.InterleavedBufferAttribute(vb, 2, 9));
    sledGeo.setAttribute('aShade', new THREE.InterleavedBufferAttribute(vb, 1, 11));
    sledGeo.setAttribute('aAxis', new THREE.InterleavedBufferAttribute(vb, 3, 12));
    sledGeo.setAttribute('aKind', new THREE.InterleavedBufferAttribute(vb, 1, 15));
    sledGeo.setIndex(new THREE.BufferAttribute(sm.index, 1));
    // Jack's camera at his eye (dogs-sled.ts): it goes with him when his seat empties
    const cam = new Float32Array(n);
    cam.fill(1, sm.camera[0], sm.camera[1]);
    sledGeo.setAttribute('aCam', new THREE.BufferAttribute(cam, 1));
  }
  const uSeat = uniform(0);
  // the whole team draws after the lamp's pool on the ground (dogs-husky.ts ORDER), so nothing of it that lies in
  // the pool's sheet (a runner, a rope on the snow, a paw) takes the pool's light a second time
  const sledMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0, transparent: true, depthWrite: true });
  {
    const aGive = attribute('aGive', 'vec2') as N;
    const p = positionGeometry as N;
    // his hips sink as his knees go forward over the runners
    // (his camera's vertices fold to a point inside the bag once his seat is empty, as his own do: no draw, no shadow)
    const aCam = attribute('aCam', 'float') as N;
    sledMat.positionNode = mix(vec3(p.x.add(aGive.y.mul(uGive as N).mul(1.4)), p.y.sub(aGive.x.mul(uGive as N)), p.z), vec3(0.3, 0.3, 0), aCam.mul(smoothstep(0.98, 1.0, uSeat as N)));
    const tint = (attribute('aTint', 'vec3') as N).toVarying();
    const pl = (positionGeometry as N).toVarying();
    const kind = (attribute('aKind', 'float') as N).toVarying().toVar();
    const is = (k: number) => float(1).sub(clamp(abs(kind.sub(k)).mul(2), 0, 1));
    // the ash's grain runs along each member: long streaks and finer fibres, with the varnish over them
    const ax = normalize((attribute('aAxis', 'vec3') as N).toVarying());
    const along = dot(pl, ax);
    const across = pl.sub(ax.mul(along));
    const grain = mx_noise_float(across.mul(120).add(ax.mul(along.mul(2.2)))).mul(0.6)
      .add(mx_noise_float(across.mul(460).add(ax.mul(along.mul(11)))).mul(0.25));
    const weave = mx_noise_float(pl.mul(vec3(60, 60, 60)));
    // the bag's nylon weave, the skin's hair lying down it, the plastic's and the rubber's faint mottle
    const fine = mx_noise_float(pl.mul(vec3(700, 700, 700)));
    const hair = mx_noise_float(pl.mul(vec3(90, 900, 260)));
    const tone = float(1).add(weave.mul(0.1).mul(is(KIND.cloth)))
      .add(grain.mul(0.3).mul(is(KIND.wood)))
      .add(fine.mul(0.12).mul(is(KIND.bag).add(is(KIND.rubber))))
      .add(hair.mul(0.35).mul(is(KIND.fur)))
      .add(weave.mul(0.05).mul(is(KIND.plastic)));
    const albedo = tint.mul(tone).toVar();
    sledMat.colorNode = albedo;
    sledMat.roughnessNode = float(0.85).sub(is(KIND.wood).mul(0.45)).sub(is(KIND.plastic).mul(0.5)).sub(is(KIND.metal).mul(0.5)).add(is(KIND.fur).mul(0.1)).sub(is(KIND.bag).mul(0.12));
    sledMat.metalnessNode = is(KIND.metal).mul(0.85);
    // the headlamp's lens, lit
    sledMat.emissiveNode = figureLight(env, lamp, albedo, (attribute('aShade', 'float') as N).toVarying()).add(vec3(5, 3.4, 1.9).mul(is(KIND.lamp)).mul(lamp.on));
    // his camera goes by the same screen door as he does (figures.ts seat)
    sledMat.maskNode = stage().and((attribute('aCam', 'float') as N).toVarying().lessThan(0.5).or(interleavedGradientNoise(screenCoordinate.xy).greaterThanEqual(uSeat as N)));
  }
  const sled = new THREE.Mesh(sledGeo, sledMat);
  sled.frustumCulled = false;
  sled.castShadow = true;
  sled.renderOrder = ORDER;
  sled.matrixAutoUpdate = false;
  object.add(sled);
  // detail by what a device pixel covers at the middle of the team when it was last drawn (the shadow map's
  // camera is not an eye): past HARNESS_FAR a strap is under a pixel and the harnesses are left out
  let pixel = 0;
  const mid = new THREE.Vector3();
  let eye: THREE.PerspectiveCamera | null = null, canvas: HTMLCanvasElement | null = null;
  const measure = () => {
    if (!eye) return;
    pixel = (eye.position.distanceTo(mid) * 2 * Math.tan((eye.fov * Math.PI) / 360)) / (eye.zoom * (canvas?.height || 1200));
  };
  sled.onBeforeRender = (r, _s, camera) => {
    const c = camera as THREE.PerspectiveCamera;
    if (!c.isPerspectiveCamera) return;
    eye = c;
    canvas = (r as unknown as { domElement: HTMLCanvasElement }).domElement;
    measure();
  };

  // The musher and Jack in real garments (figures.ts, from pipeline/abisko_figures.py): they ride the sled as a
  // child of it, in their own material and light; until they arrive (or if they cannot), the drawn figures stand in.
  const figures = createFigures(env, lamp, sled, teamFile(FIGURES_URL), {
    give: uGive, mask: stage(), order: ORDER,
    onLoad(t) { sledGeo.setDrawRange(0, sm.people); figureTriangles = t; },
  });
  const figuresIn = figures.loaded;
  let cover = 0;

  // ---- the gangline, and each dog's tug line and neck line: braided rope that sags, slack on the snow at rest ----
  const ROPES = PAIRS + 1 + COUNT * 2;
  const SEG = 18, SIDES = 6, RING = SEG + 1;
  const ropeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, transparent: true, depthWrite: true });
  {
    // a line seen from far off keeps about a device pixel's width (thinner, it would flicker in and out)
    const away = length(cameraPosition.sub(positionLocal));
    ropeMat.positionNode = (positionLocal as N).add((normalLocal as N).mul(max(away.mul(0.00013).sub(ROPE_R), 0)));
    // the braid: strands winding round the line, faded out before they could alias
    const r = uv() as N;
    const fade = float(1).sub(smoothstep(0.002, 0.006, fwidth(r.y)));
    const braid = sin(r.y.mul(2 * Math.PI / 0.011).add(r.x.mul(2 * Math.PI * 2))).mul(fade).mul(0.22);
    const albedo = vec3(ROPE[0], ROPE[1], ROPE[2]).mul(braid.add(1)).toVar();
    ropeMat.colorNode = albedo;
    ropeMat.emissiveNode = figureLight(env, lamp, albedo);
    ropeMat.maskNode = stage();
  }
  const ropeGeo = new THREE.BufferGeometry();
  const rPos = new Float32Array(ROPES * RING * SIDES * 3), rNrm = new Float32Array(ROPES * RING * SIDES * 3), rUv = new Float32Array(ROPES * RING * SIDES * 2);
  {
    const idx: number[] = [];
    for (let r = 0; r < ROPES; r++) for (let k = 0; k < SEG; k++) for (let j = 0; j < SIDES; j++) {
      const a = (r * RING + k) * SIDES + j, b = (r * RING + k) * SIDES + ((j + 1) % SIDES);
      idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
    ropeGeo.setIndex(idx);
  }
  ropeGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage));
  ropeGeo.setAttribute('normal', new THREE.BufferAttribute(rNrm, 3).setUsage(THREE.DynamicDrawUsage));
  ropeGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2).setUsage(THREE.DynamicDrawUsage));
  const rope = new THREE.Mesh(ropeGeo, ropeMat);
  rope.frustumCulled = false;
  rope.castShadow = true;
  rope.renderOrder = ORDER;
  object.add(rope);
  const rc = new THREE.Vector3(), rt = new THREE.Vector3(), rn = new THREE.Vector3(), rb = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const cy = new Float32Array(RING), cxs = new Float32Array(RING), czs = new Float32Array(RING);
  /** Rope k from a to b, `slack` its length over the span less one: it hangs in a shallow curve (a parabola, the
   *  catenary's small-sag form) and lies on the snow wherever the curve would go under it. */
  const ropeTo = (k: number, a: THREE.Vector3, b: THREE.Vector3, slack: number) => {
    const span = a.distanceTo(b);
    const sag = span * Math.sqrt((3 * Math.max(slack, 0)) / 8);
    for (let i = 0; i < RING; i++) {
      const t = i / SEG;
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      cxs[i] = x; czs[i] = z;
      cy[i] = Math.max(a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), terrain.heightAt(x, z) + ROPE_R * 0.9);
    }
    let along = 0;
    for (let i = 0; i < RING; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(SEG, i + 1);
      rt.set(cxs[i1] - cxs[i0], cy[i1] - cy[i0], czs[i1] - czs[i0]).normalize();
      rn.crossVectors(rt, UP);
      if (rn.lengthSq() < 1e-6) rn.set(1, 0, 0);
      rn.normalize();
      rb.crossVectors(rn, rt);
      if (i) along += Math.hypot(cxs[i] - cxs[i - 1], cy[i] - cy[i - 1], czs[i] - czs[i - 1]);
      rc.set(cxs[i], cy[i], czs[i]);
      for (let j = 0; j < SIDES; j++) {
        const ang = (j / SIDES) * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang);
        const o = ((k * RING + i) * SIDES + j);
        const nx = rn.x * c + rb.x * sn, ny = rn.y * c + rb.y * sn, nz = rn.z * c + rb.z * sn;
        rNrm[o * 3] = nx; rNrm[o * 3 + 1] = ny; rNrm[o * 3 + 2] = nz;
        rPos[o * 3] = rc.x + nx * ROPE_R; rPos[o * 3 + 1] = rc.y + ny * ROPE_R; rPos[o * 3 + 2] = rc.z + nz * ROPE_R;
        rUv[o * 2] = j / SIDES; rUv[o * 2 + 1] = along;
      }
    }
  };

  /** where each thing rides, metres behind the lead pair's station */
  const dogBack = (i: number) => Math.floor(i / 2) * GAP;
  /** the gangline's knots: before the leaders, then where each pair's tugs meet it */
  const knotBack = (k: number) => (k === 0 ? -LINES.neckTo[0] : (k - 1) * GAP - LINES.tugTo[0]);
  const SLED_BACK = knotBack(PAIRS) + 0.45 + SLED.bridle[0];
  const TAIL_BACK = SLED_BACK - SLED.tail;

  // ---- where the team rests: on the line, as near the shore as the whole team and sled can be, on stage ----
  const pt = { x: 0, z: 0, hx: 1, hz: 0 };
  let restLead = line.length * 0.45;
  if (MODE === 'rest') {
    let best = Infinity;
    const [s0, s1] = line.span ?? [0, line.length];
    // (on its stage: the slab, or on a grown cut the inset it rests in as on the 66 m cut)
    const O = terrain.outer;
    const [cx, cz, ch] = O ? [O.at[0], O.at[1], O.inset.size / 2] : [0, 0, half];
    for (let s = s0 + TAIL_BACK + 7; s <= s1 - 12; s += 0.5) {
      let sum = 0, ok = true;
      for (let k = 0; k <= 8 && ok; k++) {
        line.at(s - (TAIL_BACK + 1) * (k / 8), pt);
        const d = -terrain.shoreAt(pt.x, pt.z);
        if (Math.abs(pt.x - cx) > ch - 3 || Math.abs(pt.z - cz) > ch - 3) ok = false;
        sum += d;
      }
      if (ok && sum < best) { best = sum; restLead = s; }
    }
  }
  /** the leaders' station when a run begins, and seconds until the runners' tails are off the far edge */
  const lead0 = MODE === 'rest' ? restLead : -NOSE;
  /** the gait out and the gait home */
  const G = pace === 'gallop' ? GALLOP : WORK;
  const H = pace === 'gallop' ? TROT : HOMEWARD;
  const crossS = (line.length - lead0 + TAIL_BACK + 0.6) / G.speed;
  // ---- the route (jack-sled.ts, ?sled=stop): in from the lake's far edge, round to a stop beside his spot, on along
  // the shore and off the near edge; the first departure is the line's, and every homecoming after it is the route's
  const route = o.route && !terrain.outer && MODE === 'rest' ? findRoute(terrain, o.route.near, half, SLED_BACK) : null;
  // ---- the way over (?teamway=over, the default; findOver): the first departure goes from the rest over the ice to
  // the route's stop, in view, instead of the line's run off the near edge and the route round from the far edge
  const over = route && WAY === 'over' ? findOver(terrain, line, lead0, route, half, TAIL_BACK, G.speed) : null;
  /** the trip under way in 'home' that is not the route's homecoming (the way over), else null */
  let trip: Over | null = null;
  /** the way the team is on now, and where its leaders stand while it waits there */
  let cur: Line = line;
  let restAt = lead0;
  /** the run under way: where it began and how long until the sled's tails are off the far edge */
  let runFrom = lead0;
  let crossNow = crossS;
  let wakeOn = true;
  const stance = (G.speed / G.freq) * G.duty;
  const foreStance = (G.speed / G.freq) * (G.foreDuty ?? G.duty);
  const foreAt = 0.235 + ((G.fore ?? 0.05) - 0.05);

  /** every footfall of the crossing, which the wake lays its marks and spray from */
  const footing = {
    speed: G.speed,
    lead0,
    freq: G.freq,
    duty: G.duty,
    dogs: Array.from({ length: COUNT }, (_, i) => ({ back: dogBack(i), side: (i % 2 ? -1 : 1) * LATERAL, size: SIZE[i], phase: STRIDE0[i], swap: !!OTHER_LEAD[i] })),
    // where each paw lands in the dog's frame (dogs-gait.ts: the stance is centred under the hip and by the shoulder;
    // a left paw is on the dog's -z, as the skeleton has it: until round four the marks lay mirrored, 13 cm across
    // from the paws that made them, measured with __dogs.paws)
    falls: [
      { touch: G.touch[0], x: -0.17 + stance / 2, z: -0.07, hind: true },
      { touch: G.touch[1], x: -0.17 + stance / 2, z: 0.07, hind: true },
      { touch: G.touch[2], x: foreAt + foreStance / 2, z: -0.067, hind: false },
      { touch: G.touch[3], x: foreAt + foreStance / 2, z: 0.067, hind: false },
    ],
  };
  const wake = createWake(terrain, env, line, {
    ...footing,
    gauge: SLED.gauge,
    tailBack: TAIL_BACK,
    crossing: crossS,
    snow,
    lamp,
    thin: env.tier >= 3,
    kick: G.kick,
  });
  object.add(wake.object);
  const FADE = crossS + wake.fade + 0.5;
  // nothing has run yet: no spray in the air, no marks on the ice
  wake.set(1e5, 1e5);

  // ---- the team's clock ----
  // rest: at its spot, acts by the scheduler; ready: getting up; run: the crossing; away: off the slab;
  // home: trotting back in; idle (cross only): nothing on the ice
  type State = 'rest' | 'ready' | 'run' | 'away' | 'home' | 'idle';
  let state: State = MODE === 'rest' ? 'rest' : 'idle';
  let since = 0;
  let last = 0;
  let began = -1e4;
  let before = -1e4;
  let armed = MODE === 'cross';
  const STILL = env.tier >= 4;
  if (env.max) env.lifted(`abisko team: the full body and the harnesses at every distance (were left out past ${FAR} and ${HARNESS_FAR} m a pixel)`);
  const READY = 0.8;
  const AWAY = 3;
  const HOME_DECEL = 2.2;
  // home: the leaders come in at the line's first edge (the sled follows them out of the wings)
  /** the gait home: the line's homeward trot, or on the route (its way in is 65 m) the working trot */
  let HG = H;
  let homeTo = lead0;
  let homeDist = lead0 + NOSE + 0.3;
  let homeT = (homeDist - HOME_DECEL) / HG.speed + (2 * HOME_DECEL) / HG.speed;
  /** the leaders' station on the way home, from the way's start edge, easing to a stop at the spot */
  const homeLead = (t: number) => {
    const s0 = homeTo - homeDist;
    const cruise = (homeDist - HOME_DECEL) / HG.speed;
    if (t <= cruise) return s0 + HG.speed * t;
    const u = Math.min(1, (t - cruise) / ((2 * HOME_DECEL) / HG.speed));
    return s0 + homeDist - HOME_DECEL + HOME_DECEL * (1 - (1 - u) * (1 - u));
  };

  // each dog: what it rests as, its act, its pose
  const rest0: Rest[] = REST0.slice(0, COUNT);
  const dogRest = rest0.slice();
  const act: { kind: ActKind | null; start: number } [] = Array.from({ length: COUNT }, () => ({ kind: null, start: 0 }));
  const pose = Array.from({ length: COUNT }, () => blankPose());
  const snap = Array.from({ length: COUNT }, () => blankPose());
  const tmp = blankPose();
  let acts: Acts | null = null;
  let stand: Pose | null = null;
  let gait: ReturnType<typeof gaitPose> | null = null;
  /** dirty: the dog's pose changed this frame and its bones need writing */
  const dirty = new Uint8Array(COUNT).fill(1);
  // the scheduler: a seeded sequence of acts, one dog at a time
  let rng = 0x2f6e2b1;
  const rand = () => { rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5; return ((rng >>> 0) % 100000) / 100000; };
  let nextAct = 3;
  let lastDog = -1;
  /** a check may hold one dog in an act at a moment of its own, and the run at a moment */
  let played: { i: number; kind: ActKind; from: Rest; t: number } | null = null;
  let held: { state: State; t: number } | null = null;

  const schedule = (now: number) => {
    if (!acts) return;
    if (act.some((a) => a.kind)) return;
    if (now < nextAct) return;
    let i = Math.floor(rand() * COUNT);
    if (i === lastDog) i = (i + 1 + Math.floor(rand() * (COUNT - 1))) % COUNT;
    const from = dogRest[i];
    // what this dog may do from how it rests, and how likely; the howler (the wolf-grey, dog 5) howls most
    const menu: [ActKind, number][] = from === 'stand'
      ? [['lie', 3], ['howl', i === 5 ? 4 : 1.2], ['shake', 2.5], ['wag', 2]]
      : from === 'lie' ? [['roll', i === 1 || i === 6 ? 4 : 2.2], ['wag', 1.5], ['stretch', 3]]
      : [['stretch', 3], ['wag', 1.5], ['howl', i === 5 ? 3 : 0.8]];
    let total = 0;
    for (const [, w] of menu) total += w;
    let r = rand() * total, kind: ActKind = menu[0][0];
    for (const [k, w] of menu) { if ((r -= w) <= 0) { kind = k; break; } }
    act[i] = { kind, start: now };
    lastDog = i;
  };

  const restPose = (i: number, now: number, out: Pose) => {
    if (!acts) return out;
    const a = act[i];
    if (a.kind) {
      const t = now - a.start;
      if (t >= acts.length(a.kind)) {
        dogRest[i] = acts.ends(a.kind, dogRest[i]);
        a.kind = null;
        nextAct = now + 2.2 + rand() * 3.2;
        copyPose(acts.rest[dogRest[i]], out);
        dirty[i] = 1;
        return out;
      }
      acts.pose(a.kind, dogRest[i], t, out);
      dirty[i] = 1;
      return out;
    }
    return out;
  };

  huskies.onReady(() => {
    const poser = huskies.poser!;
    acts = createActs(poser);
    stand = standPose(poser);
    gait = gaitPose(poser, stand);
    for (let i = 0; i < COUNT; i++) { copyPose(acts.rest[dogRest[i]], pose[i]); dirty[i] = 1; }
    if (state !== 'idle') place(last);
  });


  // ---- placing everything for a moment ----
  const lampAt = new THREE.Vector3(), lampAim = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), vp = new THREE.Vector3(), vq = new THREE.Vector3();
  const TAU = Math.PI * 2;
  const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  /** each dog's tug loop and collar in its own frame, as last posed */
  const tugAt = Array.from({ length: COUNT }, () => new THREE.Vector3(-0.3, 0.5, 0));
  const collarAt = Array.from({ length: COUNT }, () => new THREE.Vector3(0.3, 0.42, 0));
  let drawn = true;
  const show = (on: boolean) => {
    if (on === drawn) return;
    huskies.object.visible = sled.visible = rope.visible = on;
    drawn = on;
  };
  /** the gangline's height: taut at a run, slack on the snow while the team waits */
  let lineY = LINE_Y;
  const knot = (lead: number, k: number, out: THREE.Vector3) => {
    cur.at(lead - knotBack(k), pt);
    out.set(pt.x, terrain.heightAt(pt.x, pt.z) + lineY, pt.z);
  };
  /** Everything where it is: the leaders' station `lead`, the sled rocking by `go` (0 still .. 1 at a run), the
   *  dogs turned from the line by `turn` (0 .. 1 of their resting turns), the lamp's strength. */
  const placeTeam = (lead: number, go: number, turn: number, lampOn0: number, e: number) => {
    const ready = huskies.ready;
    // (where the line ends out on the ice, the team and its lamp fade by where its middle is)
    let lampOn = lampOn0;
    if (cur.capped) {
      const m = lead - TAIL_BACK / 2;
      uSeen.value = ease(m / FADE_M) * ease((cur.length - m) / FADE_M);
      lampOn *= uSeen.value;
    }
    lineY = 0.03 + (LINE_Y - 0.03) * Math.min(1, go * 1.6);
    for (let i = 0; i < COUNT && ready; i++) {
      const dog = huskies.dogs[i];
      cur.at(lead - dogBack(i), pt);
      const sd = i % 2 ? -1 : 1;
      const x = pt.x - pt.hz * LATERAL * sd, z = pt.z + pt.hx * LATERAL * sd;
      const head = Math.atan2(-pt.hz, pt.hx) + TURN[i] * turn;
      dog.root.position.set(x, terrain.heightAt(x, z), z);
      dog.root.rotation.set(0, head, 0);
      dog.root.scale.setScalar(SIZE[i]);
      if (dirty[i]) {
        dog.set(pose[i]);
        const P = huskies.poser!;
        // the tug line's snap on the harness's tug loop, the neck line's on the collar's ring, as posed
        const tg = huskies.tug, nk = huskies.neck;
        if (tg) tugAt[i].copy(tg.at).sub(P.skel.rest[tg.bone]).applyQuaternion(P.abs[tg.bone]).add(P.pos[tg.bone]);
        else tugAt[i].copy(P.pos[P.index('Tail1')]).add(vq.set(-0.02, 0.025, 0));
        if (nk) collarAt[i].copy(nk.at).sub(P.skel.rest[nk.bone]).applyQuaternion(P.abs[nk.bone]).add(P.pos[nk.bone]);
        else collarAt[i].copy(P.pos[P.index('Neck1')]).add(vq.set(0.02, -0.04, 0));
        dirty[i] = 0;
      }
    }

    // the sled rides the ground under its runners, and rocks a little as it glides; it swings on its bridle to
    // either side of the dogs' line (dogs-wake.ts swayAt), so the marks it leaves are where it ran
    cur.at(lead - GAP * 1.5, pt);
    mid.set(pt.x, terrain.heightAt(pt.x, pt.z) + 0.4, pt.z);
    const sSled = lead - SLED_BACK;
    cur.at(sSled + SLED.tail, pt);
    const swT = swayAt(sSled + SLED.tail) * go;
    const tx = pt.x - pt.hz * swT, tz = pt.z + pt.hx * swT;
    cur.at(sSled + SLED.front, pt);
    const swF = swayAt(sSled + SLED.front) * go;
    const fx = pt.x - pt.hz * swF, fz = pt.z + pt.hx * swF;
    const run = Math.hypot(fx - tx, fz - tz);
    const hx = (fx - tx) / run, hz = (fz - tz) / run;
    const ox = tx - hx * SLED.tail, oz = tz - hz * SLED.tail;
    const y0 = terrain.heightAt(ox, oz);
    const yF = terrain.heightAt(ox + hx * 0.9, oz + hz * 0.9), yB = terrain.heightAt(ox - hx * 1.3, oz - hz * 1.3);
    const pitch = Math.atan2(yF - yB, 2.2) + go * (0.009 * Math.sin(TAU * 1.9 * e) + 0.005 * Math.sin(TAU * 3.3 * e + 1));
    const roll = go * (0.013 * Math.sin(TAU * 1.3 * e + 2) + 0.006 * Math.sin(TAU * 2.9 * e));
    vx.set(hx * Math.cos(pitch), Math.sin(pitch), hz * Math.cos(pitch));
    vz.set(-hz, 0, hx);
    vy.crossVectors(vz, vx);
    vz.multiplyScalar(Math.cos(roll)).addScaledVector(vy, Math.sin(roll));
    vy.crossVectors(vz, vx);
    sled.matrix.makeBasis(vx, vy, vz).setPosition(ox, (y0 + yF + yB) / 3 + go * 0.005 * Math.sin(TAU * 2.3 * e), oz);
    sled.matrixWorldNeedsUpdate = true;
    const give = 0.03 + go * (0.022 * Math.sin(TAU * 1.15 * e + 0.4) + 0.012 * Math.sin(TAU * 2.6 * e + 1.9));
    uGive.value = give;

    // the lamp at his brow looks where he looks: ahead of his leaders at a run, at his team while it waits
    lampAt.set(SLED.lamp[0], SLED.lamp[1] - give, SLED.lamp[2]).applyMatrix4(sled.matrix);
    cur.at(lead + AIM_AHEAD * go - GAP * 1.2 * (1 - go), pt);
    lampAim.set(pt.x, terrain.heightAt(pt.x, pt.z), pt.z);
    lamp.set(lampAt, lampAim, lampOn);
    cover = sledSnow(ox, oz);
    figures.update(cover, lampAt, lampAim, lampOn);
    for (let k = 0; k < PAIRS; k++) {
      cur.at(lead - k * GAP, pt);
      lamp.body(k, pt.x, pt.z);
    }
    lamp.body(PAIRS, ox + hx * 0.15, oz + hz * 0.15);

    // the gangline, knot to knot, and the bridle to the sled's bow: taut at a run, slack on the snow at rest
    const taut = Math.min(1, go * 1.6);
    const slack = (k: keyof typeof SLACK) => SLACK[k][0] + (SLACK[k][1] - SLACK[k][0]) * taut;
    for (let k = 0; k < PAIRS + 1; k++) {
      knot(lead, k, vp);
      if (k + 1 < PAIRS + 1) knot(lead, k + 1, vq);
      else vq.set(SLED.bridle[0], SLED.bridle[1], 0).applyMatrix4(sled.matrix);
      ropeTo(k, vp, vq, slack('gang'));
    }
    // each dog's tug line back to the gangline, and its neck line in to it
    for (let i = 0; i < COUNT && ready; i++) {
      const root = huskies.dogs[i].root;
      root.updateMatrix();
      const s = lead - dogBack(i);
      cur.at(s + LINES.tugTo[0], pt);
      vq.set(pt.x, terrain.heightAt(pt.x, pt.z) + lineY, pt.z);
      vp.copy(tugAt[i]).applyMatrix4(root.matrix);
      ropeTo(PAIRS + 1 + i * 2, vp, vq, slack('tug'));
      cur.at(s + LINES.neckTo[0], pt);
      vq.set(pt.x, terrain.heightAt(pt.x, pt.z) + lineY + (LINES.neckTo[1] - LINE_Y), pt.z);
      vp.copy(collarAt[i]).applyMatrix4(root.matrix);
      ropeTo(PAIRS + 2 + i * 2, vp, vq, slack('neck'));
    }
    for (const at of ['position', 'normal', 'uv']) ropeGeo.attributes[at].needsUpdate = true;
  };

  let turnNow = 1;
  const step = (now: number) => {
    since = held ? held.t : now - began;
    if (held) state = held.state;
    const ready = huskies.ready && acts && gait && stand;
    // the wake of the last run, fading
    const runE = now - began;
    // (the marks are laid along the line from its rest; a run on the route leaves none yet)
    if (wakeOn && (state === 'run' || runE < FADE)) wake.set(held && held.state === 'run' ? held.t : runE, runE + (began - before));
    if (state === 'idle') { show(false); return; }
    if (state === 'away') {
      show(false);
      lamp.set(lampAt, lampAim, 0);
      if (!held && runE - crossNow > AWAY) {
        state = 'home';
        began2 = now;
        // with a route, home is its stop beside his spot
        trip = null;
        if (route) { HG = G; cur = route.line; homeTo = route.stop; homeDist = homeTo + NOSE + 0.3; homeT = (homeDist - HOME_DECEL) / HG.speed + (2 * HOME_DECEL) / HG.speed; }
      }
      return;
    }
    show(true);
    if (state === 'rest') {
      for (let i = 0; i < COUNT && ready; i++) {
        if (played && played.i === i) { acts!.pose(played.kind, played.from, played.t, pose[i]); dirty[i] = 1; continue; }
        if (!played) restPose(i, now, pose[i]);
      }
      if (!played && ready) schedule(now);
      turnNow = Math.min(1, turnNow + 0.01);
      breathe(now, 1);
      placeTeam(restAt, 0, ease(turnNow), 1, 0);
      return;
    }
    if (state === 'ready') {
      const u = ease(since / READY);
      for (let i = 0; i < COUNT && ready; i++) { lerpPose(snap[i], stand!, u, pose[i]); dirty[i] = 1; }
      breathe(now, 1 - u);
      placeTeam(restAt, 0, 1 - u, 1, 0);
      if (!held && since >= READY && over && cur === line && restAt === lead0) {
        // the first departure, with the way over: it comes round from its rest and goes over to the stop
        state = 'home'; began2 = now;
        cur = over.line; trip = over; HG = G; homeTo = over.stop;
        wakeOn = false;
        wake.set(1e5, 1e5);
      } else if (!held && since >= READY) {
        state = 'run'; before = began; began = now;
        runFrom = restAt;
        crossNow = (cur.length - runFrom + TAIL_BACK + 0.6) / G.speed;
        wakeOn = cur === line && runFrom === lead0;
        if (!wakeOn) wake.set(1e5, 1e5);
      }
      return;
    }
    if (state === 'run') {
      const e = since;
      const lead = runFrom + G.speed * e;
      const amt = MODE === 'rest' ? ease(e / 0.3) : 1;
      for (let i = 0; i < COUNT && ready; i++) {
        gait!(G, (e * G.freq) / SIZE[i] + STRIDE0[i], !!OTHER_LEAD[i], pose[i], amt);
        runFace(pose[i], amt, G.flex || !CURL[i] ? amt : 0.15 * amt);
        dirty[i] = 1;
      }
      breathe(now, 0);
      const arrived = MODE === 'cross' ? Math.min(1, Math.max(0, (lead + 2.5) / 7)) : 1;
      placeTeam(lead, 1, 0, arrived * arrived * (3 - 2 * arrived), e);
      if (!held && e > crossNow) state = MODE === 'rest' ? 'away' : 'idle';
      return;
    }
    if (state === 'home') {
      const t = held ? held.t : now - began2;
      const lead = trip ? trip.at(t) : homeLead(t);
      const d = lead - (trip ? trip.from : homeTo - homeDist);
      const v = trip ? (trip.at(t + 0.05) - trip.at(t - 0.05)) / 0.1 : (homeLead(t + 0.05) - homeLead(t - 0.05)) / 0.1;
      const amt = Math.min(1, v / HG.speed * 1.2);
      const strideLen = HG.speed / HG.freq;
      for (let i = 0; i < COUNT && ready; i++) {
        gait!(HG, d / strideLen / SIZE[i] + STRIDE0[i], !!OTHER_LEAD[i], pose[i], amt);
        runFace(pose[i], 0.45 * amt, HG === TROT || !CURL[i] ? 0.45 * amt : 0.15 * amt);
        dirty[i] = 1;
      }
      breathe(now, 0);
      placeTeam(lead, amt * 0.6, 0, 1, t);
      if (!held && t >= (trip ? trip.T : homeT)) {
        // home: standing in line; they settle into their acts again
        state = 'rest';
        restAt = homeTo;
        trip = null;
        for (let i = 0; i < COUNT; i++) { dogRest[i] = 'stand'; act[i].kind = null; copyPose(stand!, pose[i]); dirty[i] = 1; }
        turnNow = 0;
        nextAct = now + 2.5;
      }
    }
  };
  let began2 = 0;
  const breathe = (now: number, k: number) => {
    if (!huskies.ready) return;
    for (let i = 0; i < COUNT; i++) {
      // a resting dog's breath: about twenty a minute, a couple of millimetres at the lower ribs
      huskies.dogs[i].breath = STILL ? 0 : k * 0.0022 * Math.sin(TAU * (0.31 + 0.03 * i) * now + i * 1.9);
    }
  };
  const place = (now: number) => step(now);

  const self: Dogs = {
    object,
    mode: MODE,
    lamp,
    loaded: Promise.all([huskies.loaded, figuresIn]).then(() => {}),
    seat(gone) {
      figures.seat(gone);
      const g = Math.min(1, Math.max(0, gone));
      if (uSeat.value !== g) uSeat.value = g;
    },
    go() {
      if (STILL || MODE !== 'rest' || state !== 'rest') return false;
      for (let i = 0; i < COUNT; i++) { copyPose(pose[i], snap[i]); act[i].kind = null; }
      played = null;
      state = 'ready';
      began = last;
      return true;
    },
    park() {
      if (!route || STILL) return false;
      trip = null;
      cur = route.line;
      restAt = route.stop;
      state = 'rest';
      held = null; played = null;
      for (let i = 0; i < COUNT; i++) { dogRest[i] = 'stand'; act[i].kind = null; if (stand) copyPose(stand, pose[i]); dirty[i] = 1; }
      turnNow = 0;
      nextAct = last + 2.5;
      wake.set(1e5, 1e5);
      wakeOn = false;
      object.visible = true;
      return true;
    },
    phase: () => ({
      state,
      stop: !!route && state === 'rest' && ((cur === route.line && restAt === route.stop) || (!!over && cur === over.line && restAt === over.stop)),
      route: !!route,
      over: state === 'home' && !!trip,
    }),
    get sledMatrix() { return sled.matrix; },
    stopMatrix: route ? route.sled : null,
    get running() {
      return state === 'ready' || state === 'run' || state === 'home' || (state === 'rest' && (act.some((a) => a.kind) || !!played)) || (now() - began < FADE);
    },
    run() {
      if (STILL) return false;
      // at rest, the call the island makes on arrival is not a click: the resting team stays
      if (MODE === 'rest' && !armed) return false;
      if (state === 'run' || state === 'ready' || state === 'away' || state === 'home') return false;
      object.visible = true;
      if (MODE === 'rest') {
        for (let i = 0; i < COUNT; i++) { copyPose(pose[i], snap[i]); act[i].kind = null; }
        played = null;
        state = 'ready';
        began = last;
      } else {
        before = began;
        began = last;
        state = 'run';
      }
      return true;
    },
    update(dt, t) {
      // a clock that jumps only moves the team on; nothing here integrates but the settling turn
      void dt;
      last = t;
      if (!armed && t > 3.2) armed = true;
      measure();
      // MAX DETAIL (detail.ts): the full body and the harnesses at every distance
      huskies.detail(env.max || pixel < FAR, env.max || pixel < HARNESS_FAR);
      if (STILL && MODE === 'cross') {
        if (state === 'idle') { state = 'run'; held = { state: 'run', t: crossS * 0.5 }; object.visible = true; }
      }
      if (!held && MODE === 'cross' && state === 'idle' && t - began > FADE) { object.visible = false; return; }
      object.visible = true;
      step(t);
    },
  };
  const now = () => last;

  // for the checks: where the team is, and ways to hold a moment of it
  if (typeof window !== 'undefined') {
    const where = (s: number) => { const o = { x: 0, z: 0, hx: 0, hz: 0 }; line.at(s, o); return o; };
    (window as unknown as { __dogs?: unknown }).__dogs = {
      mode: MODE,
      length: line.length,
      seconds: crossS,
      restLead,
      ends: [where(0), where(line.length)],
      /** the route of ?sled=stop: its length, the leaders' station at the stop, the stop, and points along it */
      /** the way over (findOver): what was chosen, its seconds to the stop, and points along it */
      over: over && { ...over.shape, from: over.from, stop: over.stop, T: +over.T.toFixed(2), where: (s: number) => { const o = { x: 0, z: 0, hx: 0, hz: 0 }; over.line.at(s, o); return o; }, at: (t: number) => over.at(t) },
      route: route && { length: route.line.length, stop: route.stop, at: route.at, where: (s: number) => { const o = { x: 0, z: 0, hx: 0, hz: 0 }; route.line.at(s, o); return o; }, clear: (s: number) => { const o = { x: 0, z: 0, hx: 0, hz: 0 }; route.line.at(s, o); return -terrain.shoreAt(o.x, o.z); } },
      get on() { return cur === line ? 'line' : 'route'; },
      get triangles() { return huskies.triangles + sm.triangles + ROPES * SEG * SIDES * 2; },
      parts: { get dogs() { return huskies.triangles; }, sled: sm.triangles, get people() { return figureTriangles; }, wake: wake.triangles, lamp: lamp.triangles },
      /** the snow's share under the sled as its people are lit by it (figures.ts), and at any point within r metres */
      get cover() { return cover; },
      snowNear: (x: number, z: number, r: number) => { let a = 0, n = 0; for (let dx = -r; dx <= r; dx += 0.5) for (let dz = -r; dz <= r; dz += 0.5) if (dx * dx + dz * dz <= r * r) { a += snow(x + dx, z + dz); n++; } return a / n; },
      get ready() { return huskies.ready; },
      at: where,
      state: () => ({ state, since, acts: act.map((a, i) => (a.kind ? `${i}:${a.kind}` : `${i}:${dogRest[i]}`)) }),
      /** the footfalls the wake is laid from, and each paw of dog i as last posed, in the world (the IK's foot: the
       *  hind's fetlock, the fore's pastern), for checking that a mark lies under the paw that made it */
      footing,
      gait: G,
      paws(i: number) {
        const P = huskies.poser;
        if (!P) return null;
        P.solve(pose[i]);
        const root = huskies.dogs[i].root;
        root.updateMatrix();
        return ['IKBackLeg.L', 'IKBackLeg.R', 'IKFrontLeg.L', 'IKFrontLeg.R'].map((n) => P.pos[P.index(n)].clone().applyMatrix4(root.matrix).toArray());
      },
      /** each dog's place on the ice and heading (radians), for framing a camera */
      dogs: () => huskies.dogs.map((d) => [d.root.position.x, d.root.position.y, d.root.position.z, d.root.rotation.y]),
      /** hold dog i in an act t seconds in (from the rest it is in, or `from`); null lets the team go on */
      play(i: number | null, kind?: ActKind, t = 0, from?: Rest) {
        if (i === null) { played = null; return; }
        played = { i, kind: kind!, from: from ?? dogRest[i], t };
        if (state !== 'rest') state = 'rest';
        for (let k = 0; k < COUNT; k++) act[k].kind = null;
      },
      /** set every dog's resting pose (for a still frame of the team at rest) */
      rest(r: Rest | Rest[]) {
        state = 'rest'; held = null; played = null;
        for (let k = 0; k < COUNT; k++) { dogRest[k] = Array.isArray(r) ? r[k] : r; act[k].kind = null; if (acts) copyPose(acts.rest[dogRest[k]], pose[k]); dirty[k] = 1; }
        nextAct = 1e9;
      },
      /** step the team alone to island time t (the rest of the island stays as it is): for the no-crawl check */
      tick(t: number) { self.update(1 / 120, t); },
      /** hold the run (state 'run' or 'home') t seconds in; null lets it go */
      hold(st: State | null, t = 0) { held = st ? { state: st, t } : null; if (st) object.visible = true; },
      where(e: number) {
        const lead = lead0 + G.speed * e;
        const a = where(lead), b = where(lead - SLED_BACK);
        return { lead: [a.x, 0.4, a.z], sled: [b.x, 0.6, b.z], lamp: [b.x + b.hx * SLED.lamp[0], SLED.lamp[1], b.z + b.hz * SLED.lamp[0]], heading: [a.hx, a.hz], onSnow: snow(a.x, a.z) };
      },
    };
  }
  void place;
  return self;
}
