// Wyoming's own flight to his vantage on the bluff's lip (the manual in types.ts, DESCENT, THE PATH): out over the
// river first, then a slow pull back along his line of sight onto the tripod. Round seven (October 12): from his start
// view (page/starts.ts, the eye over the east bluff 50 m south of the vantage, a big spruce at the view's right) the
// engine's own flight (a straight ease to the vantage) turned right toward it and flew through the bluff's spruce, the
// tree filling the frame for about a tenth of the flight. High places met the same fault with an island-own path
// (high-places/descent-path.ts); this is the same idea on the bend.
//
// The flight, built once when Enter is pressed (`createDescentPath`), on the gate frame (east, north, up):
//   out     from the eye the shortest way out to open river (a point over water with water OPEN_R all round; none when
//           the eye is already high over the slab, or when that river is not on the way: DETOUR), never lower than
//           what stands round it needs (NEED below);
//   lead    to the landing's door B, beside his line of sight on the eye's side of it, PULL + ARC metres out over the
//           river from the vantage and LEAD + ARC metres off the line, then straight toward the line to A0;
//   in      the landing, the same from every start but for its side: a quarter turn of radius ARC over the river that
//           leaves the camera on his line PULL metres out, travelling back along it, then the pull back: the last PULL
//           metres straight back along his line of sight onto the tripod, the height easing from the door's
//           (DOOR_DH over his eye) down to his eye's. From his start view the eye looks west over the bend as his
//           photograph does, so the whole flight translates under a view that hardly turns: out over the crest and
//           the water, north up the river, back onto the lip.
// The pull back is the landing because his line of sight from the lip crosses only the cut bank and the river (his
// photograph: nothing stands between), so the camera backs along it facing his view and in the last second nothing
// in the window turns or slides across it: only the frame's edges widen to his.
//
// NEED (what the flight keeps over, out of the landing): the ground by G_CLEAR; each crown as the island draws it
// (trees.bin's radius x 1.35 + 0.3 m, the top 10 % higher: the spruce's needles reach past the lidar's cone) by the
// cone's surface T_MARGIN metres out, plus T_CLEAR; the riders' trail (data/riders.json) as RIDER_H metres standing
// within RIDER_R of it, plus R_CLEAR (the file walks the crest the flight crosses). Dilated and blurred along the
// course over about 16 m, so the flight rises before what it passes. Where the eye stands lower than it needs (in
// the sage, under the trees) it rises straight up first.
// The view: from the eye's own heading and pitch, eased over the first VIEW_P of the flight to the line to a point on
// his line of sight LOOK metres out, then that line to the end (on the pull back it is his line exactly). The pace:
// metres per second in proportion to the root of the camera's height over the ground (at least FLOW_H), eased with
// no speed and no acceleration at either end; when the start view's slow turn is running at Enter its speed is
// carried in and dies away over a third of a second, as the engine's own flight does.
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

/** A flight as built: its pose at p, and for the checks its samples (world x, y, z per step of the clock), the step
 *  the landing begins at, and its keys (gate frame). */
export interface WyomingFlight {
  pose(p: number): DescentPose;
  samples: Float64Array;
  landingFrom: number;
  keys: P2[];
  side: number;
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
  let kDoor = 0;
  {
    const Aw = W(A0[0], 0, A0[1]);
    let bd = Infinity;
    for (let k = 0; k < m; k++) {
      const d = Math.hypot(pts[k][0] - Aw[0], pts[k][2] - Aw[2]);
      if (d < bd) { bd = d; kDoor = k; }
    }
  }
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
  return { pose, samples, landingFrom, keys: [...keys, ...arc.slice(-1), V], side };
}

/** The descent's `path` (the manual, DESCENT, THE PATH): the flight built when Enter is pressed (the engine's first
 *  call, p = 0, with the camera as it is) and kept for that flight and its flight back. `ground` is read then. */
export function createDescentPath(
  ground: () => BendGround | null,
  vantage: () => { position: [number, number, number]; target: [number, number, number] },
  seconds: number,
) {
  let made: { from: DescentFrom; key: string; flight: WyomingFlight } | null = null;
  return (p: number, _ctx: IslandContext, from: DescentFrom): DescentPose => {
    const key = `${from.position.join(',')}|${from.target.join(',')}`;
    if (!made || (made.from !== from && made.key !== key)) {
      const g = ground();
      if (!g) throw new Error('wyoming descent path: no ground yet');
      made = { from, key, flight: buildFlight(g, vantage(), from, seconds) };
      (window as unknown as { __wyFlight?: WyomingFlight }).__wyFlight = made.flight;
    }
    return made.flight.pose(p);
  };
}
