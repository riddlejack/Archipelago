// High places' own flight to the tripod (the manual in types.ts, DESCENT, THE PATH): out over the water first, from
// wherever the eye is. Jack, review 3 (9 October 2026): Enter's flight passed through a house from some starts, and always crossed water first. The engine's own flight (a straight ease from the eye to the tripod,
// lifted only over the bare ground) crossed the town from most free poses.
//
// The flight, built once when Enter is pressed (`createDescentPath`), in three parts:
//   up      where the eye stands lower than what is round it (a street, under the trees), it rises straight up
//           first, to clear every roof, spire and crown within 10 m by CLEAR, before it moves across;
//   out     the shortest way out to open water (a cell of the lake with water 40 m all round it; none when the eye
//           is already over it), then over the water to the landing's door W, east of the tripod, never lower than
//           CLEAR over what stands within 10 m of it (houses as HOUSE metres over the paved and built ground, the
//           two church towers at their height, the survey's canopy) and easing down to DOOR_H metres at W;
//   in      the landing, the same from every start: from W west across the lake (over both ferry lanes at 12 m
//           or more, 90 m and more from the quay), a right turn over the water off the shore north of the town
//           (radius ARC) that leaves the camera facing his view, then a slow pull back the last PULL metres along
//           his line of sight to the tripod, settling the last metres down onto his 2.2 m (the landing's height
//           is the door's eased to the tripod's as glide(x^DESCEND)), so the last frame does not move and the cut
//           lines up on it.
// The pull back is the landing chosen: the camera arrives on his line of sight facing his view and only backs
// along it, so in the last second nothing in the window turns or slides across it: the town and the tower stay
// where the photograph has them and only the frame's edges widen to his. (A turn along the shore into the tripod
// would still be turning in the last frames; the shore behind the tripod is land, so a push in along his line
// would come through the trees.)
//
// The view: from the eye's own heading and pitch, eased over the first VIEW_P of the flight to the line to a point
// on his line of sight LOOK metres out (far past the Evangelical tower his photograph is centred on: the flights from
// the west and south cross his line out on the lake, and the line to a near point swings as they cross it), then
// that line to the end; on the pull back it is his line of sight exactly. The pace: metres per second in proportion to the root of the camera's height over what stands under it
// (at least FLOW_H), eased with no speed and no acceleration at either end over the flight's seconds; so it is quick
// high over the bowl and slower over the water, and the landing takes about the last 2.5 s from any start.
// When the start view's slow turn is running as Enter is pressed (the islands page before any input) its speed is
// carried in and dies away over a third of a second, as the engine's own flight does.
//
// What it stands on: the cut's own heights (heightAt), its canopy, its cover's paved and built ground and its water
// (depth), and the two towers of heroes.ts. Checked against the 1 m surface model (BEV ALS DSM, houses and trees
// included) in the report of 10 October 2026 (branch r6-finish-hpenter).
import type { DescentFrom, DescentPose, IslandContext } from '../types';
import type { Cut } from './cut';

/** The landing in the island's map (metres east and north): the door, and the arc's and the pull back's shape. */
export const LANDING = {
  /** metres the pull back runs along his line of sight to the tripod */
  PULL: 30,
  /** the right turn onto his line of sight, metres */
  ARC: 45,
  /** the compass bearing the camera travels on as the turn begins (from the door) */
  IN_BEARING: 285,
  /** metres from the door to the turn */
  IN: 110,
  /** the camera's height at the door, metres over the lake */
  DOOR_H: 24,
  /** the landing's height: the door's, down to the tripod's as glide(x^DESCEND), x the share of the landing left */
  DESCEND: 0.7,
  /** metres along his line of sight to the point the view turns to (on his line, so the last frame is his). At 600
   *  the flight from over the wall crossed his line 120 m short of it and the view swung 195 deg/s; at 2,000 the
   *  most from the five starts is 81 deg/s, but for the turn round from the south (112, its own 167 degrees) */
  LOOK: 2000,
};
/** Metres over what stands within RADIUS of the camera, out of the landing. */
export const CLEAR = 6;
const RADIUS = 10;
/** Houses: metres over the ground where the cover says paved or built (the tallest of the survey's houses stands
 *  24.9 m over its lowest ground: buildings.json). */
const HOUSE = 26;
/** The cover's paved and built channel (B) at or over this is the town. */
const TOWN_B = 24;
/** The two towers (heroes.ts): the Evangelical church's spire to 47 m (the cross 49), Maria am Berg's helm to 60.4. */
const TOWERS: { map: [number, number]; top: number; r: number }[] = [
  { map: [10.0, 64.9], top: 50, r: 9 },
  { map: [-38.25, 126.25], top: 61.5, r: 9 },
];
/** Open water: cells of OPEN_CELL metres with water OPEN_RING cells all round. */
const OPEN_CELL = 20;
const OPEN_RING = 2;
/** The view turns to his line over this share of the flight. */
const VIEW_P = 0.55;
/** The pace: height over what stands under the camera, at least this, sets the speed. */
const FLOW_H = 12;
/** ... and the speed goes as the root of that height: at an even flow of the ground (the power 1) the camera fell from
 *  the opening's 1,456 m to the lake in under a second and then crawled the last two (the last second 2.6 m); at the
 *  root it is under 100 m by 1.8 s and the landing takes the last 2.5 s, its last second about 9 m. */
const FLOW_POW = 0.5;
/** The start view's carried turn dies away over this long, seconds (the engine's TAU_CARRY). */
const TAU = 0.35;
/** Samples of the flight on its clock. */
const STEPS = 1200;

const RAD = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** No speed and no acceleration at either end. */
const glide = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** The flight's clock to its share of the way: glide on a clock that runs a half faster at the start and a half
 *  slower at the end, so the landing is long and soft (no speed and no acceleration at either end). */
const pace = (p: number) => glide(p + 0.5 * p * (1 - p));
const wrapPi = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
/** The engine's view of a direction: heading (0 looks toward -z, positive toward -x) and pitch, radians. */
const facing = (dx: number, dy: number, dz: number): [number, number] => {
  const h = Math.hypot(dx, dz);
  return [h > 1e-9 ? Math.atan2(-dx, -dz) : 0, Math.atan2(dy, Math.max(h, 1e-12))];
};

/** What the flight is built on: the cut's grid, heights, canopy, water and cover (a test passes its own). */
export type PathGround = Pick<Cut, 'W' | 'D' | 'w' | 'h' | 'canopy' | 'depth' | 'heightAt' | 'fromMap' | 'bearing'> & {
  cover: { image: unknown };
};

/** A flight as built: its pose at p, and its samples for the checks. */
export interface HighPlacesFlight {
  pose(p: number): DescentPose;
  /** world x, y, z per sample of the clock (STEPS + 1), and where the landing begins (the sample index) */
  samples: Float64Array;
  landingFrom: number;
  /** the course's parts, for the checks: the open water reached (or null), the water it went by (or null), the door */
  out: [number, number] | null;
  via: [number, number] | null;
  door: [number, number];
}

interface Lands {
  top(x: number, z: number): number;
  topNear(x: number, z: number): number;
  over(x: number, z: number): number;
  inSlab(x: number, z: number): boolean;
  water(x: number, z: number): boolean;
  open: Float64Array;
  isOpen(x: number, z: number): boolean;
}

const lands = new WeakMap<object, Lands>();

/** The ground's tops, once per cut: what stands at a point and within RADIUS of it, and the open water. */
function landsOf(g: PathGround): Lands {
  const had = lands.get(g);
  if (had) return had;
  const { W, D, w, h } = g;
  const cover = (g.cover.image as { data?: Uint8Array } | null)?.data ?? null;
  const towers = TOWERS.map((t) => {
    const [x, z] = g.fromMap(t.map[0], t.map[1]);
    return { x, z, top: t.top, r: t.r };
  });
  const index = (x: number, z: number) => {
    const i = Math.round(((x + W / 2) / W) * (w - 1));
    const j = Math.round(((z + D / 2) / D) * (h - 1));
    return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i;
  };
  /** the ground under the camera: the land, or the lake's level over its bed */
  const over = (x: number, z: number) => {
    const k = index(x, z);
    const y = g.heightAt(x, z);
    return k >= 0 && g.depth[k] > 0 ? Math.max(0, y) : y;
  };
  const top = (x: number, z: number) => {
    const k = index(x, z);
    let y = over(x, z);
    if (k >= 0) {
      const town = cover && cover[k * 4 + 2] >= TOWN_B && g.depth[k] === 0 ? HOUSE : 0;
      y += Math.max(g.canopy[k], town);
    }
    for (const t of towers) if (Math.hypot(x - t.x, z - t.z) < t.r) y = Math.max(y, t.top);
    return y;
  };
  const ring: [number, number][] = [[0, 0]];
  for (const [r, n] of [[RADIUS * 0.5, 8], [RADIUS, 14]] as const) {
    for (let k = 0; k < n; k++) ring.push([r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)]);
  }
  const topNear = (x: number, z: number) => {
    let y = -Infinity;
    for (const [dx, dz] of ring) y = Math.max(y, top(x + dx, z + dz));
    return y;
  };
  // open water: every sample of a cell is water, and so is every cell OPEN_RING round it
  const cw = Math.floor(W / OPEN_CELL), ch = Math.floor(D / OPEN_CELL);
  const wet = new Uint8Array(cw * ch);
  for (let cj = 0; cj < ch; cj++) {
    for (let ci = 0; ci < cw; ci++) {
      let all = 1;
      for (let z = cj * OPEN_CELL; all && z <= (cj + 1) * OPEN_CELL; z += 2) {
        for (let x = ci * OPEN_CELL; x <= (ci + 1) * OPEN_CELL; x += 2) {
          const k = index(x - W / 2, z - D / 2);
          if (k < 0 || g.depth[k] === 0) { all = 0; break; }
        }
      }
      wet[cj * cw + ci] = all;
    }
  }
  const openCells: number[] = [];
  const openMask = new Uint8Array(cw * ch);
  for (let cj = OPEN_RING; cj < ch - OPEN_RING; cj++) {
    for (let ci = OPEN_RING; ci < cw - OPEN_RING; ci++) {
      let all = 1;
      for (let dj = -OPEN_RING; all && dj <= OPEN_RING; dj++) {
        for (let di = -OPEN_RING; di <= OPEN_RING; di++) if (!wet[(cj + dj) * cw + ci + di]) { all = 0; break; }
      }
      if (all) {
        openMask[cj * cw + ci] = 1;
        openCells.push((ci + 0.5) * OPEN_CELL - W / 2, (cj + 0.5) * OPEN_CELL - D / 2);
      }
    }
  }
  const isOpen = (x: number, z: number) => {
    const ci = Math.floor((x + W / 2) / OPEN_CELL), cj = Math.floor((z + D / 2) / OPEN_CELL);
    return ci >= 0 && cj >= 0 && ci < cw && cj < ch && openMask[cj * cw + ci] === 1;
  };
  const inSlab = (x: number, z: number) => index(x, z) >= 0;
  const water = (x: number, z: number) => {
    const k = index(x, z);
    return k < 0 || g.depth[k] > 0;
  };
  const out: Lands = { top, topNear, over, inSlab, water, open: Float64Array.from(openCells), isOpen };
  lands.set(g, out);
  return out;
}

/** A centripetal Catmull-Rom through 2D points, sampled every `step` metres or so (no cusps, no loops). */
function catmullRom(pts: [number, number][], step: number): [number, number][] {
  if (pts.length < 2) return pts.slice();
  const P = [
    [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]] as [number, number],
    ...pts,
    [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]] as [number, number],
  ];
  const out: [number, number][] = [pts[0]];
  for (let s = 1; s < P.length - 2; s++) {
    const [p0, p1, p2, p3] = [P[s - 1], P[s], P[s + 1], P[s + 2]];
    const d = (a: [number, number], b: [number, number]) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 1; k <= n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const L = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => {
        const u = (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      };
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  return out;
}

/** The start view's turn as Enter found it (the rig's spawn turn, read if the rig has it: rad/s about a pivot). */
function startTurn(ctx: IslandContext | null): { rate: number; px: number; pz: number } | null {
  const rig = ctx?.rig as unknown as { spawnRate?: unknown; spawnPivot?: { x?: unknown; z?: unknown } | null } | undefined;
  const rate = rig?.spawnRate;
  const pv = rig?.spawnPivot;
  if (typeof rate !== 'number' || !(Math.abs(rate) > 1e-6) || !pv || typeof pv.x !== 'number' || typeof pv.z !== 'number') return null;
  return { rate, px: pv.x, pz: pv.z };
}

/**
 * The flight from `from` to the tripod (`vantage`: its position, the point it looks at and the compass bearing of
 * that line), on the cut's ground.
 * `seconds` is the flight's length (for the carried turn); `ctx` gives the start view's turn when it is running.
 */
export function buildFlight(
  g: PathGround,
  vantage: { position: [number, number, number]; target: [number, number, number]; bearing: number },
  from: DescentFrom,
  seconds: number,
  ctx: IslandContext | null = null,
): HighPlacesFlight {
  const L = landsOf(g);
  const [tx, ty, tz] = vantage.position;
  // the point the view turns to: on his line of sight, LOOK metres out (the vantage's target is on it too)
  const [lx, ly, lz] = [vantage.target[0] - tx, vantage.target[1] - ty, vantage.target[2] - tz];
  const ll = Math.hypot(lx, ly, lz) || 1;
  const look: [number, number, number] = [tx + (lx / ll) * LANDING.LOOK, ty + (ly / ll) * LANDING.LOOK, tz + (lz / ll) * LANDING.LOOK];
  // his line of sight across the ground, and the landing in world metres
  let bx = look[0] - tx, bz = look[2] - tz;
  const bl = Math.hypot(bx, bz) || 1;
  bx /= bl;
  bz /= bl;
  const dirOf = (deg: number) => g.bearing(deg);
  const P: [number, number] = [tx + LANDING.PULL * bx, tz + LANDING.PULL * bz];
  // the turn: a right turn (the travel's bearing rising) that ends at P travelling back along his line (his
  // bearing reversed); the right of travel at bearing b is bearing b + 90
  const bEnd = vantage.bearing + 180;
  const bStart = LANDING.IN_BEARING;
  const turn = (((bEnd - bStart) % 360) + 360) % 360; // degrees turned right
  const [cx0, cz0] = dirOf(bEnd + 90);
  const C: [number, number] = [P[0] + LANDING.ARC * cx0, P[1] + LANDING.ARC * cz0];
  const arc: [number, number][] = [];
  const nArc = Math.max(8, Math.ceil(((turn * RAD) * LANDING.ARC) / 2));
  for (let k = 0; k <= nArc; k++) {
    const b = bStart + (turn * k) / nArc;
    const [ux, uz] = dirOf(b - 90);
    arc.push([C[0] + LANDING.ARC * ux, C[1] + LANDING.ARC * uz]);
  }
  const A0 = arc[0];
  const [ix, iz] = dirOf(bStart);
  const door: [number, number] = [A0[0] - LANDING.IN * ix, A0[1] - LANDING.IN * iz];

  // ---- the course across the ground: the eye, open water (when it is not over it), the door, the landing
  const S = from.position;
  let out: [number, number] | null = null;
  if (L.inSlab(S[0], S[2]) && !L.isOpen(S[0], S[2]) && L.open.length) {
    let bd = Infinity;
    for (let k = 0; k < L.open.length; k += 2) {
      const d = Math.hypot(L.open[k] - S[0], L.open[k + 1] - S[2]);
      if (d < bd) { bd = d; out = [L.open[k], L.open[k + 1]]; }
    }
  }
  // over water from there to the door: where the straight way crosses land, by the open water that makes it shortest
  const wet = (a: [number, number], b: [number, number]) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
    for (let k = 0; k <= n; k++) if (!L.water(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) return false;
    return true;
  };
  const from2: [number, number] = out ?? [S[0], S[2]];
  let via: [number, number] | null = null;
  if ((out || L.water(S[0], S[2])) && !wet(from2, door)) {
    const order: number[] = [];
    for (let k = 0; k < L.open.length; k += 2) order.push(k);
    const len = (k: number) => Math.hypot(L.open[k] - from2[0], L.open[k + 1] - from2[1]) + Math.hypot(door[0] - L.open[k], door[1] - L.open[k + 1]);
    order.sort((a, b) => len(a) - len(b));
    for (const k of order) {
      const c: [number, number] = [L.open[k], L.open[k + 1]];
      if (wet(from2, c) && wet(c, door)) { via = c; break; }
    }
  }
  const keys: [number, number][] = [[S[0], S[2]]];
  const far = (a: [number, number], b: [number, number], m: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) > m;
  if (out && far(out, keys[0], 15) && far(out, door, 60)) keys.push(out);
  if (via && far(via, keys[keys.length - 1], 40) && far(via, door, 60)) keys.push(via);
  if (far(door, keys[keys.length - 1], 30)) keys.push(door);
  keys.push(A0);
  const head = catmullRom(keys, 2);
  const course: [number, number][] = [...head, ...arc.slice(1)];
  const nPull = Math.ceil(LANDING.PULL / 2);
  for (let k = 1; k <= nPull; k++) course.push([P[0] + ((tx - P[0]) * k) / nPull, P[1] + ((tz - P[1]) * k) / nPull]);
  const n = course.length;
  const u = new Float64Array(n);
  for (let k = 1; k < n; k++) u[k] = u[k - 1] + Math.hypot(course[k][0] - course[k - 1][0], course[k][1] - course[k - 1][1]);
  const total = u[n - 1];
  // where the landing begins: the door (the last key before A0), by its length from the tripod
  const landLen = LANDING.IN + (turn * RAD) * LANDING.ARC + LANDING.PULL;
  const uDoor = Math.max(0, total - landLen);

  // ---- heights: the landing's own profile, and out of it the eye's height easing to the door's, never lower than
  // CLEAR over what stands within RADIUS (smoothed from above, so it stays over it)
  const need = new Float64Array(n);
  for (let k = 0; k < n; k++) need[k] = u[k] < uDoor ? L.topNear(course[k][0], course[k][1]) + CLEAR : -Infinity;
  // the first metres: the eye's own spot is the start, so what it needs is read from the first step past it
  const y = new Float64Array(n);
  const landY = (k: number) => {
    const x = clamp01((total - u[k]) / landLen);
    return ty + (LANDING.DOOR_H - ty) * glide(Math.pow(x, LANDING.DESCEND));
  };
  // dilate then blur what is needed over about 16 m of the course (a sample is about 2 m)
  const R = 8;
  const dil = new Float64Array(n).fill(-Infinity);
  for (let k = 0; k < n; k++) for (let j = Math.max(0, k - R); j <= Math.min(n - 1, k + R); j++) dil[k] = Math.max(dil[k], need[j]);
  const smooth = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0, wsum = 0;
    for (let j = Math.max(0, k - R); j <= Math.min(n - 1, k + R); j++) {
      if (!Number.isFinite(dil[j])) continue;
      const wgt = Math.exp(-0.5 * ((j - k) / (R / 2)) ** 2);
      s += dil[j] * wgt;
      wsum += wgt;
    }
    smooth[k] = wsum > 0 ? Math.max(s / wsum, need[k]) : -Infinity;
  }
  const lift0 = Math.max(S[1], Number.isFinite(smooth[0]) ? smooth[0] : -Infinity);
  for (let k = 0; k < n; k++) {
    if (u[k] >= uDoor) { y[k] = landY(k); continue; }
    const nominal = LANDING.DOOR_H + (lift0 - LANDING.DOOR_H) * (1 - glide(u[k] / Math.max(uDoor, 1)));
    y[k] = Math.max(nominal, smooth[k]);
  }
  // ease the join at the door from the out leg's last height into the landing's
  // (both are DOOR_H there unless the out leg needed more; then the landing starts from it over 40 m)
  // ---- the path in 3D: straight up first where the eye is lower than it needs, with a fillet onto the course
  const pts: [number, number, number][] = [];
  const climb = y[0] - S[1];
  const FILLET = 6;
  if (climb > 0.5) {
    const r = Math.min(FILLET, climb * 0.5);
    const nUp = Math.max(2, Math.ceil((climb - r) / 2));
    for (let k = 0; k < nUp; k++) pts.push([S[0], S[1] + ((climb - r) * k) / nUp, S[2]]);
    // the fillet: from (S, top - r) to the course point r metres along, about the corner (S, top)
    let kr = 1;
    while (kr < n - 1 && u[kr] < r) kr++;
    const a: [number, number, number] = [S[0], y[0] - r, S[2]];
    const c: [number, number, number] = [S[0], y[0], S[2]];
    const b: [number, number, number] = [course[kr][0], y[kr], course[kr][1]];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const q = (i: 0 | 1 | 2) => (1 - t) * (1 - t) * a[i] + 2 * (1 - t) * t * c[i] + t * t * b[i];
      pts.push([q(0), q(1), q(2)]);
    }
    for (let k = kr; k < n; k++) pts.push([course[k][0], y[k], course[k][1]]);
  } else {
    pts.push([S[0], S[1], S[2]]);
    for (let k = 1; k < n; k++) pts.push([course[k][0], y[k], course[k][1]]);
  }
  pts[pts.length - 1] = [tx, ty, tz];
  // the pace: speed as the root of the height over what stands under the camera
  const m = pts.length;
  const sig = new Float64Array(m);
  const flowAt = (q: [number, number, number]) => Math.pow(Math.max(FLOW_H, q[1] - L.top(q[0], q[2])), -FLOW_POW);
  for (let k = 1; k < m; k++) {
    const a = pts[k - 1], b = pts[k];
    const ds = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    sig[k] = sig[k - 1] + ds * 0.5 * (flowAt(a) + flowAt(b));
  }
  const Sig = sig[m - 1] || 1;
  // where the landing begins, as a sample of the path
  let kDoor = 0;
  {
    const [dx, dz] = door;
    let bd = Infinity;
    for (let k = 0; k < m; k++) {
      const d = Math.hypot(pts[k][0] - dx, pts[k][2] - dz);
      if (d < bd) { bd = d; kDoor = k; }
    }
  }

  // ---- on the clock: position, then the view
  const turnIn = startTurn(ctx);
  const own = facing(from.target[0] - S[0], from.target[1] - S[1], from.target[2] - S[2]);
  const samples = new Float64Array((STEPS + 1) * 3);
  const views = new Float64Array((STEPS + 1) * 2);
  let j = 0;
  let prevRaw = 0, unwrapped = 0;
  let landingFrom = STEPS;
  for (let i = 0; i <= STEPS; i++) {
    const p = i / STEPS;
    const want = Sig * pace(p);
    while (j < m - 2 && sig[j + 1] < want) j++;
    const f = sig[j + 1] > sig[j] ? clamp01((want - sig[j]) / (sig[j + 1] - sig[j])) : 0;
    let x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f;
    const yy = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
    let z = pts[j][2] + (pts[j + 1][2] - pts[j][2]) * f;
    if (j >= kDoor && landingFrom === STEPS) landingFrom = i;
    // the start view's turn carried in, gone by the end
    let spin = 0;
    if (turnIn) {
      spin = turnIn.rate * TAU * (1 - Math.exp((-p * seconds) / TAU)) * (1 - glide(p));
      const c = Math.cos(spin), s = Math.sin(spin);
      const rx = x - turnIn.px, rz = z - turnIn.pz;
      x = turnIn.px + rx * c + rz * s;
      z = turnIn.pz - rx * s + rz * c;
    }
    if (i === 0) [x, z] = [S[0], S[2]];
    samples[i * 3] = x;
    samples[i * 3 + 1] = i === 0 ? S[1] : yy;
    samples[i * 3 + 2] = z;
    // the view: the eye's own, eased to the line to the point his photograph is centred on
    const [hL, pL] = facing(look[0] - x, look[1] - samples[i * 3 + 1], look[2] - z);
    if (i === 0) {
      unwrapped = own[0] + wrapPi(hL - own[0]);
    } else {
      unwrapped += wrapPi(hL - prevRaw);
    }
    prevRaw = hL;
    const wv = glide(p / VIEW_P);
    views[i * 2] = own[0] + (unwrapped - own[0]) * wv + spin;
    views[i * 2 + 1] = own[1] + (pL - own[1]) * wv;
  }
  const dist0 = Math.max(1, Math.hypot(from.target[0] - S[0], from.target[1] - S[1], from.target[2] - S[2]));
  const dist1 = Math.max(1, Math.hypot(look[0] - tx, look[1] - ty, look[2] - tz));
  const pose = (p: number): DescentPose => {
    if (!(p > 0)) return { position: [S[0], S[1], S[2]], target: [from.target[0], from.target[1], from.target[2]] };
    if (p >= 1) return { position: [tx, ty, tz], target: [vantage.target[0], vantage.target[1], vantage.target[2]] };
    const fi = p * STEPS;
    const i = Math.min(STEPS - 1, Math.floor(fi));
    const f = fi - i;
    const at = (o: number) => samples[i * 3 + o] + (samples[(i + 1) * 3 + o] - samples[i * 3 + o]) * f;
    const vh = views[i * 2] + (views[(i + 1) * 2] - views[i * 2]) * f;
    const vp = views[i * 2 + 1] + (views[(i + 1) * 2 + 1] - views[i * 2 + 1]) * f;
    const x = at(0), yy = at(1), z = at(2);
    const d = dist0 + (dist1 - dist0) * glide(p);
    const c = Math.cos(vp);
    return { position: [x, yy, z], target: [x - Math.sin(vh) * c * d, yy + Math.sin(vp) * d, z - Math.cos(vh) * c * d] };
  };
  return { pose, samples, landingFrom, out, via, door };
}

/** The descent's `path` (the manual, DESCENT, THE PATH): the flight built when Enter is pressed (the engine's first
 *  call, p = 0, with the camera as it is) and kept for that flight and its flight back. */
export function createDescentPath(
  g: PathGround,
  vantage: () => { position: [number, number, number]; target: [number, number, number]; bearing: number },
  seconds: number,
) {
  let made: { from: DescentFrom; key: string; flight: HighPlacesFlight } | null = null;
  return (p: number, ctx: IslandContext, from: DescentFrom): DescentPose => {
    const key = `${from.position.join(',')}|${from.target.join(',')}`;
    if (!made || (made.from !== from && made.key !== key)) made = { from, key, flight: buildFlight(g, vantage(), from, seconds, ctx) };
    return made.flight.pose(p);
  };
}
