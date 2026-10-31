// Wyoming's own flight to his vantage on the bluff's lip (the manual in types.ts, DESCENT, THE PATH). From his start
// view (page/starts.ts: the eye 8.5 m over the east bluff, 49 m south of the vantage and 10.5 m behind his line, a big
// spruce 5 m off at the view's right, the riders' trail between the eye and the river) the engine's own flight (a
// straight ease to the vantage) turned right toward it and flew through the spruce, the tree filling the frame for
// about a tenth of the flight (round seven, October 12). High places met the same fault with an island-own path
// (high-places/descent-path.ts); this is the same idea on the bend.
//
// THE DIRECT FLIGHT (round ten, October 16; `buildDirectFlight`, the default). Jack, review 10: Enter was too harsh, and its flight strayed needlessly wide. Round seven's flight (below) flew 164 m for a 50.5 m move, 65 m
// off the straight line, at up to 111 m/s. This one, built once when Enter is pressed (`createDescentPath`):
//   course  the straight way across the ground from the eye to the vantage, every STEP metres;
//   height  the eye's (or the climb's top) easing to the settle's top, never under what stands along the course needs:
//           NEED (below), the riders' band kept RIDER_GAP off (7 m over their trail), and the sight: a crown at least
//           SIGHT_H tall, nearer than SIGHT_D and in the window (as wide as ASPECT, the view as it will be there) kept
//           under the window's lower edge. Dilated and blurred along the course as NEED is. Where the eye stands lower
//           than that it rises straight up first (from his start view 5 m, the spruce slipping out under the frame);
//   settle  round a corner of at most CORNER metres into a fall straight down onto the tripod, from what stands at
//           the vantage needs (4.5 m: the riders' trail passes 4.8 m behind it; the fall keeps their band as far off
//           as the vantage does).
// The view eases over the whole flight (VIEW_P) from the eye's own to the line to a point LOOK metres out on his line
// of sight, which from the course is within a degree or two of his: the window hardly turns (6.6 degrees from his
// start view). The pace and the carried turn are round seven's (onTheClock). The last pose is the vantage exactly, as
// before, so the cut, the cover and the room's arrival are unchanged. From his start view: 58.6 m flown in 3.5 s, peak
// 35.7 m/s, least gaps (gapsOf) over the ground 6.5 m, to the crowns 3.5 m (the eye's own, at the start), to the
// riders 3.8 m (the vantage's own).
//
// ROUND SEVEN'S FLIGHT (`buildFlight`, ?wyenter=old), on the gate frame (east, north, up):
//   out     from the eye the shortest way out to open river (a point over water with water OPEN_R all round; none when
//           the eye is already high over the slab, or when that river is not on the way: DETOUR), never lower than
//           what stands round it needs (NEED below);
//   lead    to the landing's door B, beside his line of sight on the eye's side of it, PULL + ARC metres out over the
//           river from the vantage and LEAD + ARC metres off the line, then straight toward the line to A0;
//   in      the landing, the same from every start but for its side: a quarter turn of radius ARC over the river that
//           leaves the camera on his line PULL metres out, travelling back along it, then the pull back: the last PULL
//           metres straight back along his line of sight onto the tripod, the height easing from the door's
//           (DOOR_DH over his eye) down to his eye's. From his start view the whole flight translates under a view
//           that hardly turns: out over the crest and the water, north up the river, back onto the lip.
// The pull back was the landing because his line of sight from the lip crosses only the cut bank and the river (his
// photograph: nothing stands between), so the camera backs along it facing his view and in the last second nothing
// in the window turns or slides across it: only the frame's edges widen to his.
//
// NEED (what both flights keep over; round seven's out of its landing): the ground by G_CLEAR; each crown as the
// island draws it (trees.bin's radius x 1.35 + 0.3 m, the top 10 % higher: the spruce's needles reach past the lidar's
// cone) by the cone's surface T_MARGIN metres out, plus T_CLEAR; the riders' trail (data/riders.json) as RIDER_H
// metres standing within RIDER_R of it, plus R_CLEAR (the file walks the crest the flight crosses). Dilated and blurred
// along the course over about 16 m, so the flight rises before what it passes. Where the eye stands lower than it
// needs (in the sage, under the trees) it rises straight up first.
// The view (round seven's): from the eye's own heading and pitch, eased over the first VIEW_P of the flight to the
// line to a point on his line of sight LOOK metres out, then that line to the end (on the pull back it is his line
// exactly). The pace (both): metres per second in proportion to the root of the camera's height over the ground (at
// least FLOW_H), eased with no speed and no acceleration at either end; when the start view's slow turn is running at
// Enter its speed is carried in and dies away over a third of a second, as the engine's own flight does.
// For the checks: window.__wyFlight (the flight as built: samples, kind, gaps()) and window.__wyGround.
// ?descentpath=engine flies the engine's straight flight (bend.ts).
import type { DescentFrom, DescentPose, IslandContext } from '../types';

/** What the flight is built on, in the gate frame (east, north, up). World x = north - n0, z = east - e0. */
export interface BendGround {
  e0: number;
  n0: number;
  /** the ground's height (the mesh's) */
  heightAt(e: number, n: number): number;
  /** the river's surface stands here */
  wet(e: number, n: number): boolean;
  /** trees.bin rows: east, north, up, height, radius, base, class, ... (`fields` floats a row) */
  trees: Float32Array;
  fields: number;
  /** the riders' trail, gate frame */
  trail: number[][];
  /** the slab, gate frame */
  rect: { west: number; east: number; south: number; north: number };
}

/** The landing, metres. */
export const LANDING = {
  /** the pull back along his line of sight onto the tripod */
  PULL: 30,
  /** the quarter turn onto his line */
  ARC: 25,
  /** the straight lead into the turn, toward his line */
  LEAD: 25,
  /** the door's height (at the turn's start) over his eye */
  DOOR_DH: 4,
  /** the landing's height: the door's, down to his eye's as glide(x^DESCEND), x the share of the landing left */
  DESCEND: 0.7,
  /** metres along his line of sight to the point the view turns to */
  LOOK: 2000,
};
const G_CLEAR = 5;
const T_MARGIN = 2;
const T_CLEAR = 2;
const RIDER_H = 3;
const RIDER_R = 5;
const R_CLEAR = 3;
/** Open river: a point with water OPEN_R metres all round (8 directions). */
const OPEN_R = 12;
/** Out leg skipped when the eye stands this high over the ground (already in the open). */
const HIGH = 40;
/** ... or when open river is not on the way: the way by it this many times the straight way to the door or more. */
const DETOUR = 1.25;
const VIEW_P = 0.55;
const FLOW_H = 12;
const FLOW_POW = 0.5;
const TAU = 0.35;
const STEPS = 1200;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const glide = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** glide on a clock that runs a half faster at the start and a half slower at the end: a long, soft landing */
const pace = (p: number) => glide(p + 0.5 * p * (1 - p));
const wrapPi = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
/** The engine's view of a world direction: heading (0 looks toward -z, positive toward -x) and pitch, radians. */
const facing = (dx: number, dy: number, dz: number): [number, number] => {
  const h = Math.hypot(dx, dz);
  return [h > 1e-9 ? Math.atan2(-dx, -dz) : 0, Math.atan2(dy, Math.max(h, 1e-12))];
};

type P2 = [number, number];

interface Stands {
  /** the height the flight keeps over at (e, n) */
  need(e: number, n: number): number;
  /** the nearest open river to (e, n), or null */
  openNear(e: number, n: number): P2 | null;
}
const standsOf = new WeakMap<BendGround, Stands>();
function stands(g: BendGround): Stands {
  const had = standsOf.get(g);
  if (had) return had;
  // crowns in 10 m buckets
  const B = 10;
  const buckets = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  const F = g.fields;
  for (let k = 0; k + F <= g.trees.length; k += F) {
    const e = g.trees[k], n = g.trees[k + 1];
    if (e < g.rect.west - 20 || e > g.rect.east + 20 || n < g.rect.south - 20 || n > g.rect.north + 20) continue;
    const kk = key(Math.floor(e / B), Math.floor(n / B));
    let l = buckets.get(kk);
    if (!l) buckets.set(kk, (l = []));
    l.push(k);
  }
  const trail = g.trail;
  const need = (e: number, n: number): number => {
    const ground = g.heightAt(e, n);
    let y = ground + G_CLEAR;
    const bi = Math.floor(e / B), bj = Math.floor(n / B);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const l = buckets.get(key(bi + di, bj + dj));
        if (!l) continue;
        for (const k of l) {
          const T = g.trees;
          const d = Math.hypot(T[k] - e, T[k + 1] - n);
          const R = T[k + 4] * 1.35 + 0.3;
          if (d >= R + T_MARGIN) continue;
          const up = T[k + 2], h = Math.max(1.5, T[k + 3]);
          const top = up + h * 1.1;
          const base = up + Math.min(T[k + 5], h * 0.5);
          const surf = top - (Math.max(0, d - T_MARGIN) * (top - base)) / R;
          y = Math.max(y, surf + T_CLEAR);
        }
      }
    }
    for (let k = 1; k < trail.length; k++) {
      const a = trail[k - 1], b = trail[k];
      if (Math.abs(a[0] - e) > 30 || Math.abs(a[1] - n) > 30) continue;
      const ab0 = b[0] - a[0], ab1 = b[1] - a[1];
      const u = clamp01(((e - a[0]) * ab0 + (n - a[1]) * ab1) / Math.max(1e-9, ab0 * ab0 + ab1 * ab1));
      if (Math.hypot(a[0] + ab0 * u - e, a[1] + ab1 * u - n) < RIDER_R) {
        y = Math.max(y, ground + RIDER_H + R_CLEAR);
        break;
      }
    }
    return y;
  };
  // open river on a 4 m lattice
  let open: Float64Array | null = null;
  const openNear = (e: number, n: number): P2 | null => {
    if (!open) {
      const o: number[] = [];
      const ring: P2[] = [];
      for (let k = 0; k < 8; k++) ring.push([OPEN_R * Math.cos((k * Math.PI) / 4), OPEN_R * Math.sin((k * Math.PI) / 4)]);
      for (let ee = g.rect.west + OPEN_R; ee <= g.rect.east - OPEN_R; ee += 4) {
        for (let nn = g.rect.south + OPEN_R; nn <= g.rect.north - OPEN_R; nn += 4) {
          if (!g.wet(ee, nn)) continue;
          let all = true;
          for (const [de, dn] of ring) if (!g.wet(ee + de, nn + dn) || !g.wet(ee + de / 2, nn + dn / 2)) { all = false; break; }
          if (all) o.push(ee, nn);
        }
      }
      open = Float64Array.from(o);
    }
    let best: P2 | null = null, bd = Infinity;
    for (let k = 0; k < open.length; k += 2) {
      const d = Math.hypot(open[k] - e, open[k + 1] - n);
      if (d < bd) { bd = d; best = [open[k], open[k + 1]]; }
    }
    return best;
  };
  const s = { need, openNear };
  standsOf.set(g, s);
  return s;
}

/** A centripetal Catmull-Rom through 2D points, sampled every `step` metres or so. */
function catmullRom(pts: P2[], step: number): P2[] {
  if (pts.length < 2) return pts.slice();
  const P: P2[] = [
    [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]],
    ...pts,
    [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]],
  ];
  const out: P2[] = [pts[0]];
  const d = (a: P2, b: P2) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const L = (a: P2, b: P2, ta: number, tb: number, t: number): P2 => {
    const u = (t - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  };
  for (let s = 1; s < P.length - 2; s++) {
    const [p0, p1, p2, p3] = [P[s - 1], P[s], P[s + 1], P[s + 2]];
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 1; k <= n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const A1 = L(p0, p1, t0, t1, t), A2 = L(p1, p2, t1, t2, t), A3 = L(p2, p3, t2, t3, t);
      out.push(L(L(A1, A2, t0, t2, t), L(A2, A3, t1, t3, t), t1, t2, t));
    }
  }
  return out;
}

/** The flight's points (world) on the clock: the pace (metres per second in proportion to the root of the height over
 *  the ground, at least FLOW_H; `pace` on the clock), the view (from the eye's own, eased over the first `viewP` of the
 *  flight, to the line to `look`), the carried turn, and the pose at p. `kLand` is the point the landing begins at
 *  (for the checks' `landingFrom`). */
function onTheClock(
  g: BendGround,
  pts: [number, number, number][],
  kLand: number,
  from: DescentFrom,
  look: [number, number, number],
  vantage: { position: [number, number, number]; target: [number, number, number] },
  seconds: number,
  viewP: number,
): { pose: (p: number) => DescentPose; samples: Float64Array; landingFrom: number } {
  const toG = (x: number, z: number): P2 => [z + g.e0, x + g.n0];
  const S3 = from.position;
  const [tx, ty, tz] = vantage.position;
  const kDoor = kLand;
  const VIEW_P = viewP;
  // the pace: speed as the root of the height over the ground
  const m = pts.length;
  const sig = new Float64Array(m);
  const flowAt = (q: [number, number, number]) => {
    const [e, nn] = toG(q[0], q[2]);
    return Math.pow(Math.max(FLOW_H, q[1] - g.heightAt(e, nn)), -FLOW_POW);
  };
  for (let k = 1; k < m; k++) {
    const a = pts[k - 1], b = pts[k];
    sig[k] = sig[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 0.5 * (flowAt(a) + flowAt(b));
  }
  const Sig = sig[m - 1] || 1;
  // ---- on the clock: position, then the view
  const sp = from.spin && Math.abs(from.spin.rate) > 1e-6 ? from.spin : null;
  const own = facing(from.target[0] - S3[0], from.target[1] - S3[1], from.target[2] - S3[2]);
  const samples = new Float64Array((STEPS + 1) * 3);
  const views = new Float64Array((STEPS + 1) * 2);
  let j = 0, prevRaw = 0, unwrapped = 0, landingFrom = STEPS;
  for (let i = 0; i <= STEPS; i++) {
    const p = i / STEPS;
    const want = Sig * pace(p);
    while (j < m - 2 && sig[j + 1] < want) j++;
    const f = sig[j + 1] > sig[j] ? clamp01((want - sig[j]) / (sig[j + 1] - sig[j])) : 0;
    let x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f;
    const yy = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
    let z = pts[j][2] + (pts[j + 1][2] - pts[j][2]) * f;
    if (j >= kDoor && landingFrom === STEPS) landingFrom = i;
    let spin = 0;
    if (sp) {
      spin = sp.rate * TAU * (1 - Math.exp((-p * seconds) / TAU)) * (1 - glide(p));
      const c = Math.cos(spin), s = Math.sin(spin);
      const rx = x - sp.pivot[0], rz = z - sp.pivot[2];
      x = sp.pivot[0] + rx * c + rz * s;
      z = sp.pivot[2] - rx * s + rz * c;
    }
    if (i === 0) [x, z] = [S3[0], S3[2]];
    samples[i * 3] = x;
    samples[i * 3 + 1] = i === 0 ? S3[1] : yy;
    samples[i * 3 + 2] = z;
    const [hL, pL] = facing(look[0] - x, look[1] - samples[i * 3 + 1], look[2] - z);
    if (i === 0) unwrapped = own[0] + wrapPi(hL - own[0]);
    else unwrapped += wrapPi(hL - prevRaw);
    prevRaw = hL;
    const wv = glide(p / VIEW_P);
    views[i * 2] = own[0] + (unwrapped - own[0]) * wv + spin;
    views[i * 2 + 1] = own[1] + (pL - own[1]) * wv;
  }
  const dist0 = Math.max(1, Math.hypot(from.target[0] - S3[0], from.target[1] - S3[1], from.target[2] - S3[2]));
  const dist1 = Math.max(1, Math.hypot(look[0] - tx, look[1] - ty, look[2] - tz));
  const pose = (p: number): DescentPose => {
    if (!(p > 0)) return { position: [S3[0], S3[1], S3[2]], target: [from.target[0], from.target[1], from.target[2]] };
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
  return { pose, samples, landingFrom };
}

/** A flight as built: its pose at p, and for the checks its samples (world x, y, z per step of the clock), the step
 *  the landing begins at, and its keys (gate frame). */
export interface WyomingFlight {
  pose(p: number): DescentPose;
  samples: Float64Array;
  landingFrom: number;
  keys: P2[];
  side: number;
  /** 'direct' (round ten) or 'old' (round seven's, ?wyenter=old) */
  kind: 'direct' | 'old';
  /** For the checks: the least gaps over the flight's samples (gapsOf). */
  gaps(): Gaps;
}

/** The least gaps a flight keeps, metres: over the ground (beyond 2 m of the tripod; `tripod`, the eye's own height
 *  there), to the crowns as the island draws them (trees.bin's radius x 1.35 + 0.3 m, the top 10 % higher, as NEED
 *  reads them; negative inside one), and to the riders (a band RIDE_W either side of their trail, RIDER_H tall). */
export interface Gaps {
  ground: number;
  tripod: number;
  crown: number;
  rider: number;
  at: { ground: number; crown: number; rider: number };
}
const RIDE_W = 1;

/** The gaps a flight's samples keep (Gaps), each with the step of the clock it is least at. */
export function gapsOf(g: BendGround, samples: Float64Array, vantage: [number, number, number]): Gaps {
  const toG = (x: number, z: number): P2 => [z + g.e0, x + g.n0];
  const m = samples.length / 3;
  let lo = [Infinity, Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < m; i++) {
    const [e, n] = toG(samples[i * 3], samples[i * 3 + 2]);
    lo = [Math.min(lo[0], e), Math.min(lo[1], n), 0, 0];
    hi = [Math.max(hi[0], e), Math.max(hi[1], n)];
  }
  const near: number[] = [];
  const F = g.fields;
  for (let k = 0; k + F <= g.trees.length; k += F) {
    const e = g.trees[k], n = g.trees[k + 1];
    if (e > lo[0] - 30 && e < hi[0] + 30 && n > lo[1] - 30 && n < hi[1] + 30) near.push(k);
  }
  const seg = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
    const abx = bx - ax, aby = by - ay;
    const t = clamp01(((px - ax) * abx + (py - ay) * aby) / Math.max(1e-12, abx * abx + aby * aby));
    return Math.hypot(ax + abx * t - px, ay + aby * t - py);
  };
  const [ve, vn] = toG(vantage[0], vantage[2]);
  const out: Gaps = { ground: Infinity, tripod: Infinity, crown: Infinity, rider: Infinity, at: { ground: -1, crown: -1, rider: -1 } };
  for (let i = 0; i < m; i++) {
    const y = samples[i * 3 + 1];
    const [e, n] = toG(samples[i * 3], samples[i * 3 + 2]);
    const ground = g.heightAt(e, n);
    const agl = y - ground;
    if (Math.hypot(e - ve, n - vn) > 2) {
      if (agl < out.ground) { out.ground = agl; out.at.ground = i; }
    } else out.tripod = Math.min(out.tripod, agl);
    for (const k of near) {
      const T = g.trees;
      const d = Math.hypot(T[k] - e, T[k + 1] - n);
      const R = T[k + 4] * 1.35 + 0.3;
      if (d > R + 40) continue;
      const h = Math.max(1.5, T[k + 3]);
      const top = T[k + 2] + h * 1.1, base = T[k + 2] + Math.min(T[k + 5], h * 0.5);
      // the crown's cone in the (distance from its axis, height) half plane: the base (0..R at base) and the slant
      const dist = Math.min(seg(d, y, 0, base, R, base), seg(d, y, R, base, 0, top));
      const inside = y >= base && y <= top && d <= (R * (top - y)) / Math.max(1e-6, top - base);
      const gap = inside ? -dist : dist;
      if (gap < out.crown) { out.crown = gap; out.at.crown = i; }
    }
    let dt = Infinity;
    const tr = g.trail;
    for (let k = 1; k < tr.length; k++) {
      if (Math.abs(tr[k][0] - e) > 60 || Math.abs(tr[k][1] - n) > 60) continue;
      dt = Math.min(dt, seg(e, n, tr[k - 1][0], tr[k - 1][1], tr[k][0], tr[k][1]));
    }
    const rg = Math.hypot(Math.max(0, dt - RIDE_W), Math.max(0, agl - RIDER_H));
    if (rg < out.rider) { out.rider = rg; out.at.rider = i; }
  }
  return out;
}

/**
 * The flight from `from` to the vantage (world `position` and `target`) on the bend's ground. `seconds` is the
 * flight's length (for the carried turn).
 */
export function buildFlight(
  g: BendGround,
  vantage: { position: [number, number, number]; target: [number, number, number] },
  from: DescentFrom,
  seconds: number,
): WyomingFlight {
  const st = stands(g);
  const toG = (x: number, z: number): P2 => [z + g.e0, x + g.n0];
  const [tx, ty, tz] = vantage.position;
  const V = toG(tx, tz);
  // his line of sight across the ground (gate frame, unit) and the point the view turns to
  const [lx, ly, lz] = [vantage.target[0] - tx, vantage.target[1] - ty, vantage.target[2] - tz];
  const ll = Math.hypot(lx, ly, lz) || 1;
  const look: [number, number, number] = [tx + (lx / ll) * LANDING.LOOK, ty + (ly / ll) * LANDING.LOOK, tz + (lz / ll) * LANDING.LOOK];
  let de = lz, dn = lx;
  const dl = Math.hypot(de, dn) || 1;
  de /= dl;
  dn /= dl;
  // the eye's side of his line (left of it, facing along it, is (-dn, de))
  const S3 = from.position;
  const S = toG(S3[0], S3[2]);
  const lat = (S[0] - V[0]) * -dn + (S[1] - V[1]) * de;
  const side = lat >= 0 ? 1 : -1;
  const sx = -dn * side, sy = de * side; // unit toward the eye's side
  const { PULL, ARC, LEAD } = LANDING;
  const P: P2 = [V[0] + PULL * de, V[1] + PULL * dn];
  const C: P2 = [P[0] + ARC * sx, P[1] + ARC * sy];
  const A0: P2 = [C[0] + ARC * de, C[1] + ARC * dn];
  const Bd: P2 = [A0[0] + LEAD * sx, A0[1] + LEAD * sy];
  // the quarter turn from A0 (travelling toward the line) to P (travelling back along it), about C
  const arc: P2[] = [];
  const nArc = Math.max(8, Math.ceil((Math.PI / 2) * ARC / 2));
  for (let k = 0; k <= nArc; k++) {
    const a = ((Math.PI / 2) * k) / nArc;
    // from C: A0 is along +d, P along -side; rotate from +d toward -side
    const c = Math.cos(a), s = Math.sin(a);
    arc.push([C[0] + ARC * (de * c - sx * s), C[1] + ARC * (dn * c - sy * s)]);
  }
  // ---- the course: the eye, open river (when the eye is low and not over it), the door, the landing
  const high = S3[1] - g.heightAt(S[0], S[1]) > HIGH;
  const keys: P2[] = [S];
  const far = (a: P2, b: P2, m: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) > m;
  if (!high) {
    const O = st.openNear(S[0], S[1]);
    // only on the way: a detour of more than DETOUR over the straight way to the door is flown over what stands instead
    const len = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (O && far(O, S, 12) && far(O, Bd, 30) && far(O, A0, 30) && len(S, O) + len(O, Bd) < DETOUR * len(S, Bd)) keys.push(O);
  }
  if (far(Bd, keys[keys.length - 1], 20)) keys.push(Bd);
  keys.push(A0);
  const head = catmullRom(keys, 2);
  const course: P2[] = [...head, ...arc.slice(1)];
  const nPull = Math.ceil(PULL / 2);
  for (let k = 1; k <= nPull; k++) course.push([P[0] + ((V[0] - P[0]) * k) / nPull, P[1] + ((V[1] - P[1]) * k) / nPull]);
  const n = course.length;
  const u = new Float64Array(n);
  for (let k = 1; k < n; k++) u[k] = u[k - 1] + Math.hypot(course[k][0] - course[k - 1][0], course[k][1] - course[k - 1][1]);
  const total = u[n - 1];
  const landLen = (Math.PI / 2) * ARC + PULL;
  const uDoor = Math.max(0, total - landLen);
  // ---- heights: the landing's own profile; out of it, the eye's height easing to the door's, never under NEED
  const doorY = ty + LANDING.DOOR_DH;
  const need = new Float64Array(n);
  for (let k = 0; k < n; k++) need[k] = u[k] < uDoor ? st.need(course[k][0], course[k][1]) : -Infinity;
  const R = 8;
  const dil = new Float64Array(n).fill(-Infinity);
  for (let k = 0; k < n; k++) for (let j = Math.max(0, k - R); j <= Math.min(n - 1, k + R); j++) dil[k] = Math.max(dil[k], need[j]);
  const smooth = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0, w = 0;
    for (let j = Math.max(0, k - R); j <= Math.min(n - 1, k + R); j++) {
      if (!Number.isFinite(dil[j])) continue;
      const wt = Math.exp(-0.5 * ((j - k) / (R / 2)) ** 2);
      s += dil[j] * wt;
      w += wt;
    }
    smooth[k] = w > 0 ? Math.max(s / w, need[k]) : -Infinity;
  }
  const y = new Float64Array(n);
  const lift0 = Math.max(S3[1], Number.isFinite(smooth[0]) ? smooth[0] : -Infinity);
  for (let k = 0; k < n; k++) {
    if (u[k] >= uDoor) {
      const x = clamp01((total - u[k]) / landLen);
      y[k] = ty + (doorY - ty) * glide(Math.pow(x, LANDING.DESCEND));
      continue;
    }
    const nominal = doorY + (lift0 - doorY) * (1 - glide(u[k] / Math.max(uDoor, 1)));
    y[k] = Math.max(nominal, smooth[k]);
  }
  // ---- the path in world metres: straight up first where the eye stands lower than it needs
  const W = (e: number, yy: number, nn: number): [number, number, number] => [nn - g.n0, yy, e - g.e0];
  const pts: [number, number, number][] = [];
  const climb = y[0] - S3[1];
  if (climb > 0.5) {
    const r = Math.min(6, climb * 0.5);
    const nUp = Math.max(2, Math.ceil((climb - r) / 2));
    for (let k = 0; k < nUp; k++) pts.push([S3[0], S3[1] + ((climb - r) * k) / nUp, S3[2]]);
    let kr = 1;
    while (kr < n - 1 && u[kr] < r) kr++;
    const top = W(S[0], y[0], S[1]);
    const end = W(course[kr][0], y[kr], course[kr][1]);
    const start: [number, number, number] = [S3[0], S3[1] + climb - r, S3[2]];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      pts.push([a * start[0] + b * top[0] + c * end[0], a * start[1] + b * top[1] + c * end[1], a * start[2] + b * top[2] + c * end[2]]);
    }
    for (let k = kr + 1; k < n; k++) pts.push(W(course[k][0], y[k], course[k][1]));
  } else {
    pts.push([S3[0], S3[1], S3[2]]);
    for (let k = 1; k < n; k++) pts.push(W(course[k][0], y[k], course[k][1]));
  }
  pts[pts.length - 1] = [tx, ty, tz];
  let kDoor = 0;
  {
    const Aw = W(A0[0], 0, A0[1]);
    let bd = Infinity;
    for (let k = 0; k < pts.length; k++) {
      const d = Math.hypot(pts[k][0] - Aw[0], pts[k][2] - Aw[2]);
      if (d < bd) { bd = d; kDoor = k; }
    }
  }
  const { pose, samples, landingFrom } = onTheClock(g, pts, kDoor, from, look, vantage, seconds, VIEW_P);
  return { pose, samples, landingFrom, keys: [...keys, ...arc.slice(-1), V], side, kind: 'old', gaps: () => gapsOf(g, samples, vantage.position) };
}

/** The direct flight (round ten), metres. */
export const DIRECT = {
  /** the course's spacing */
  STEP: 2,
  /** crowns this tall or taller, nearer than SIGHT_D and in the window, are kept under the window's lower edge */
  SIGHT_H: 6,
  SIGHT_D: 15,
  SIGHT_CLEAR: 0.5,
  /** the widest window it allows for, width over height */
  ASPECT: 2.2,
  /** the settle onto the tripod: at least this far straight down */
  SETTLE_MIN: 1,
  /** the corner from the glide into the settle, at most this far round */
  CORNER: 4,
  /** the view eases from the eye's own to his line over this share of the flight */
  VIEW_P: 1,
  /** the riders' band (Gaps) kept this far off: over the trail at RIDER_H + RIDER_GAP, less to either side */
  RIDER_GAP: 4,
};

/**
 * The direct flight (round ten; the head comment, THE DIRECT FLIGHT): from `from` the short way to the vantage on the
 * bend's ground, over what stands in the way and down onto the tripod.
 */
export function buildDirectFlight(
  g: BendGround,
  vantage: { position: [number, number, number]; target: [number, number, number] },
  from: DescentFrom,
  seconds: number,
): WyomingFlight {
  const st = stands(g);
  const toG = (x: number, z: number): P2 => [z + g.e0, x + g.n0];
  const W = (e: number, yy: number, nn: number): [number, number, number] => [nn - g.n0, yy, e - g.e0];
  const [tx, ty, tz] = vantage.position;
  const V = toG(tx, tz);
  const [lx, ly, lz] = [vantage.target[0] - tx, vantage.target[1] - ty, vantage.target[2] - tz];
  const ll = Math.hypot(lx, ly, lz) || 1;
  const look: [number, number, number] = [tx + (lx / ll) * LANDING.LOOK, ty + (ly / ll) * LANDING.LOOK, tz + (lz / ll) * LANDING.LOOK];
  const S3 = from.position;
  const S = toG(S3[0], S3[2]);
  // ---- the course: the straight way across the ground, every STEP metres
  const L = Math.hypot(V[0] - S[0], V[1] - S[1]);
  const n = Math.max(2, Math.ceil(L / DIRECT.STEP)) + 1;
  const course: P2[] = [];
  const u = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    course.push([S[0] + (V[0] - S[0]) * t, S[1] + (V[1] - S[1]) * t]);
    u[k] = L * t;
  }
  // ---- the sight: tall crowns near the course and in the window kept under its lower edge. The view as it will be
  // there (the eye's own, eased toward his line; the ease squared, so a little behind the clock's, which lags the
  // course at the start), its lower edge B below the level, the crown's top at depth D cos(off) under it.
  const own = facing(from.target[0] - S3[0], from.target[1] - S3[1], from.target[2] - S3[2]);
  const end = facing(look[0] - tx, look[1] - ty, look[2] - tz);
  const dh = wrapPi(end[0] - own[0]);
  const halfV = (from.fov * Math.PI) / 360;
  const halfW = Math.atan(Math.tan(halfV) * DIRECT.ASPECT);
  const tall: number[] = [];
  {
    const F = g.fields, T = g.trees;
    for (let k = 0; k + F <= T.length; k += F) {
      if (T[k + 3] < DIRECT.SIGHT_H) continue;
      const ab0 = V[0] - S[0], ab1 = V[1] - S[1];
      const t = clamp01(((T[k] - S[0]) * ab0 + (T[k + 1] - S[1]) * ab1) / Math.max(1e-9, ab0 * ab0 + ab1 * ab1));
      if (Math.hypot(S[0] + ab0 * t - T[k], S[1] + ab1 * t - T[k + 1]) < DIRECT.SIGHT_D + 10) tall.push(k);
    }
  }
  const sight = (e: number, nn: number, t: number): number => {
    const w = glide(t) ** 2;
    const h = own[0] + dh * w, pitch = own[1] + (end[1] - own[1]) * w;
    const B = halfV - pitch;
    if (B <= 0) return -Infinity;
    let y = -Infinity;
    for (const k of tall) {
      const T = g.trees;
      const de = T[k] - e, dn = T[k + 1] - nn;
      const D = Math.hypot(de, dn);
      const R = T[k + 4] * 1.35 + 0.3;
      if (D > DIRECT.SIGHT_D || D < R) continue;
      const off = Math.abs(wrapPi(facing(dn, 0, de)[0] - h));
      if (off > halfW + Math.atan2(R, D)) continue;
      const top = T[k + 2] + Math.max(1.5, T[k + 3]) * 1.1;
      y = Math.max(y, top + D * Math.max(0, Math.cos(off)) * Math.tan(B) + DIRECT.SIGHT_CLEAR);
    }
    return y;
  };
  const riders = (e: number, nn: number): number => {
    let d = Infinity;
    const tr = g.trail;
    for (let k = 1; k < tr.length; k++) {
      const a = tr[k - 1], b = tr[k];
      if (Math.abs(a[0] - e) > 30 || Math.abs(a[1] - nn) > 30) continue;
      const ab0 = b[0] - a[0], ab1 = b[1] - a[1];
      const t = clamp01(((e - a[0]) * ab0 + (nn - a[1]) * ab1) / Math.max(1e-9, ab0 * ab0 + ab1 * ab1));
      d = Math.min(d, Math.hypot(a[0] + ab0 * t - e, a[1] + ab1 * t - nn));
    }
    const x = Math.max(0, d - RIDE_W);
    return x >= DIRECT.RIDER_GAP ? -Infinity : g.heightAt(e, nn) + RIDER_H + Math.sqrt(DIRECT.RIDER_GAP ** 2 - x * x);
  };
  // ---- heights: never under NEED, the riders' gap or the sight (dilated and blurred along the course, as the old flight's), the
  // eye's height (or the climb's top) easing to the settle's top over the vantage
  const need = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const [e, nn] = course[k];
    need[k] = Math.max(st.need(e, nn), riders(e, nn), sight(e, nn, L > 0 ? u[k] / L : 1));
  }
  const R = 8;
  const dil = new Float64Array(n).fill(-Infinity);
  for (let k = 0; k < n; k++) for (let j = Math.max(0, k - R); j <= Math.min(n - 1, k + R); j++) dil[k] = Math.max(dil[k], need[j]);
  const smooth = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0, w = 0;
    for (let j = Math.max(0, k - R); j <= Math.min(n - 1, k + R); j++) {
      const wt = Math.exp(-0.5 * ((j - k) / (R / 2)) ** 2);
      s += dil[j] * wt;
      w += wt;
    }
    smooth[k] = Math.max(s / w, need[k]);
  }
  // the settle's top: what stands at the vantage needs (the riders' trail passes 4.8 m behind it)
  const topY = Math.max(ty + DIRECT.SETTLE_MIN, need[n - 1]);
  const lift0 = Math.max(S3[1], smooth[0]);
  const y = new Float64Array(n);
  for (let k = 0; k < n; k++) y[k] = Math.max(lift0 + (topY - lift0) * glide(L > 0 ? u[k] / L : 1), smooth[k]);
  y[n - 1] = topY;
  // ---- the path in world metres: straight up first where the eye stands lower than it needs, the course, then
  // round a corner into the settle straight down onto the tripod
  const bez = (a: [number, number, number], b: [number, number, number], c: [number, number, number], out: [number, number, number][]) => {
    for (let k = 1; k <= 6; k++) {
      const t = k / 6, A = (1 - t) * (1 - t), Bq = 2 * (1 - t) * t, C = t * t;
      out.push([A * a[0] + Bq * b[0] + C * c[0], A * a[1] + Bq * b[1] + C * c[1], A * a[2] + Bq * b[2] + C * c[2]]);
    }
  };
  const pts: [number, number, number][] = [[S3[0], S3[1], S3[2]]];
  const climb = y[0] - S3[1];
  const settle = topY - ty;
  const r2 = Math.min(DIRECT.CORNER, settle * 0.5, L * 0.3);
  let ks = n - 1;
  while (ks > 1 && u[ks] > L - r2) ks--;
  let kr = 1;
  if (climb > 0.5) {
    const r = Math.min(6, climb * 0.5, L * 0.3);
    const nUp = Math.max(2, Math.ceil((climb - r) / 2));
    for (let k = 1; k <= nUp; k++) pts.push([S3[0], S3[1] + ((climb - r) * k) / nUp, S3[2]]);
    while (kr < ks && u[kr] < r) kr++;
    bez(pts[pts.length - 1], W(S[0], y[0], S[1]), W(course[kr][0], y[kr], course[kr][1]), pts);
    kr++;
  }
  for (let k = kr; k <= ks; k++) pts.push(W(course[k][0], y[k], course[k][1]));
  const kLand = pts.length - 1;
  const corner = W(V[0], topY, V[1]);
  bez(pts[pts.length - 1], corner, [tx, topY - r2, tz], pts);
  const nDown = Math.max(1, Math.ceil((settle - r2) / 1));
  for (let k = 1; k <= nDown; k++) pts.push([tx, topY - r2 - ((settle - r2) * k) / nDown, tz]);
  pts[pts.length - 1] = [tx, ty, tz];
  const { pose, samples, landingFrom } = onTheClock(g, pts, kLand, from, look, vantage, seconds, DIRECT.VIEW_P);
  return { pose, samples, landingFrom, keys: [S, V], side: 0, kind: 'direct', gaps: () => gapsOf(g, samples, vantage.position) };
}

/** The descent's `path` (the manual, DESCENT, THE PATH): the flight built when Enter is pressed (the engine's first
 *  call, p = 0, with the camera as it is) and kept for that flight and its flight back. `ground` is read then. */
export function createDescentPath(
  ground: () => BendGround | null,
  vantage: () => { position: [number, number, number]; target: [number, number, number] },
  seconds: number,
  old = false,
) {
  let made: { from: DescentFrom; key: string; flight: WyomingFlight } | null = null;
  return (p: number, _ctx: IslandContext, from: DescentFrom): DescentPose => {
    const key = `${from.position.join(',')}|${from.target.join(',')}`;
    if (!made || (made.from !== from && made.key !== key)) {
      const g = ground();
      if (!g) throw new Error('wyoming descent path: no ground yet');
      made = { from, key, flight: (old ? buildFlight : buildDirectFlight)(g, vantage(), from, seconds) };
      (window as unknown as { __wyFlight?: WyomingFlight }).__wyFlight = made.flight;
      (window as unknown as { __wyGround?: unknown }).__wyGround = { g, need: stands(g).need };
    }
    return made.flight.pose(p);
  };
}
