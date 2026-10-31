// The design of travertine bands in the paving of St Peter's Square, as geometry lying 5 mm over the field of
// setts and following its dish (levels.ts), a point every 2 m. One piece of square.ts; its header says what is drawn from what. Everything here is set out in frame.ts's
// site coordinates (metres along the axis from the obelisk, east positive; metres south of it) and is the same in
// the four quadrants, mirrored in the two axes.
//
// TRACED FROM Jack's frame DSC_7159 (the square from the dome's lantern, 14 April 2025), through the camera fitted to
// it (square.ts, THE EYE): the frame's ground was drawn out as a plan in a scratch folder and every radius, offset
// and width below was read off that plan (TRACED, each with its note). Nothing of the photograph is in the model.
import { OVAL, PAVING } from './published';
import { site } from './frame';
import { groundNormal, groundY } from './levels';
import { Mesh, type P2 } from './geom';

const RAD = Math.PI / 180;
/** How far the bands lie over the field (the brief's 5 mm: nothing coplanar). */
const LIFT = 0.005;
/** No band runs farther than this between two points set on the ground, so that it lies on the dish (levels.ts)
 *  as the ground's own net does: a chord sags under a millimetre. */
const STEP = 2;
/** A line with points put in along its straight runs, none farther apart than STEP. */
function dense(line: P2[], closed: boolean): P2[] {
  const out: P2[] = [], n = line.length;
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const p = line[k], q = line[(k + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / STEP));
    for (let i = 0; i < m; i++) out.push([p[0] + ((q[0] - p[0]) * i) / m, p[1] + ((q[1] - p[1]) * i) / m]);
  }
  if (!closed) out.push(line[n - 1]);
  return out;
}

/** Read off the rectified frame. Metres. Good to about 0.15 m near the obelisk and 0.5 m at the oval's edge, where
 *  the frame's ground is no longer the level plane it was drawn out on (square.ts, WHAT FALLS SHORT). */
export const TRACED = {
  /** every travertine band of the design: 0.82 to 0.88 m measured at twenty places */
  band: 0.85,
  /** the wind rose's two rings (centre lines): 17.4 to 17.75 and 19.7 to 20.0 round the sixteen bearings measured */
  roseInner: 17.55,
  roseOuter: 19.83,
  /** the wind discs' ring, between the two */
  roseDiscs: 18.7,
  /** a wind disc: an oval about 0.9 by 0.55 m */
  windDisc: [0.45, 0.28] as const,
  /** the saltire inside the rose: two bands to each diagonal, from the platform's corner to the cartouche; their
   *  centre lines stand 0.78 m either side of the diagonal at 8 m out and open 0.043 m for each metre */
  saltire: { from: 8.2, to: 16.5, offset: 0.78, opening: 0.043, width: 0.88 },
  /** the cartouche on each diagonal (a long hexagon lying along the diagonal, 16.3 to 21.1 m out, 2.4 m across) and
   *  on each axis (a hexagon lying along the rings, 3.4 m long); their frames about 0.4 m */
  cartoucheDiagonal: { from: 16.3, to: 21.1, shoulder: 1.1, half: 1.2, frame: 0.4 },
  cartoucheAxis: { half: 1.7, shoulder: 0.75, frame: 0.35 },
  /** the round figure outside the ring of bollards: arcs about the obelisk (26.9 to 27.6 m at twenty-eight bearings) */
  round: 27.25,
  /** the four lanes (to the two fountains, to the basilica, to the mouth): two bands each, their centre lines this
   *  far either side of the axis (7.0 to 7.3 at fourteen stations) */
  lane: 7.15,
  /** the two bands that leave the round figure in each quadrant. The one on the fountain's side runs parallel to
   *  the diagonal, this far from it (3.4 to 3.7 at eight stations in the east quadrants) */
  diagonalOuter: 3.5,
  /** the one on the long axis's side stands 4.33 m from the diagonal at 30 m out and opens 0.138 m for each metre */
  diagonalInner: { at: 30, offset: 4.33, opening: 0.138 },
  /** the border band: Bernini's oval drawn 7 m inside itself (the hemicycle's band 58.4 to 61.3 m from its centre,
   *  59.3 taken; the closing arc's 124.8 to 126.1 m from its centre, 125.5 taken) */
  borderInset: 7,
  /** the band on the oval's own closing arc across the square's mouth, where the bollards stand: as far as this
   *  many metres either side of the axis */
  mouthHalf: 47.5,
  /** the sundial's discs: metres north of the obelisk, the five that the frame shows (the two beyond the fountain
   *  are hidden in it and are set out by the same gnomon, 35.6 m, which is what these five give) */
  meridianSeen: [11.9, 14.2, 21.8, 32.1, 49.1] as const,
  meridianComputed: [67.1, 77.5] as const,
  /** a sundial disc and a centre stone as the frame shows them (the published 20 cm is the stone's plaque) */
  disc: 0.4,
} as const;

/** The centre of the circle that closes Serlio's oval on the east and the west: where the two hemicycles' circles
 *  cross, on the axis. */
const CLOSE = (Math.sqrt(3) / 2) * OVAL.radius;

class Paving {
  m = new Mesh();
  private v(a: number, s: number): number {
    const [x, z] = site(a, s);
    return this.m.vert([x, groundY(a, s) + LIFT, z], groundNormal(a, s), a, s);
  }
  /** A band of the given width along a line of site points, its corners mitred. */
  strip(corners: P2[], width: number, closed = false): void {
    const line = dense(corners, closed), n = line.length, h = width / 2;
    const L: number[] = [], R: number[] = [];
    const dir = (p: P2, q: P2): P2 => { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    for (let k = 0; k < n; k++) {
      const p = line[k];
      const a = closed ? line[(k - 1 + n) % n] : line[k - 1], b = closed ? line[(k + 1) % n] : line[k + 1];
      const d0 = a ? dir(a, p) : dir(p, b!), d1 = b ? dir(p, b) : d0;
      const n0: P2 = [-d0[1], d0[0]], n1: P2 = [-d1[1], d1[0]];
      const k2 = 1 + n0[0] * n1[0] + n0[1] * n1[1];
      const mx = k2 > 1e-6 ? (n0[0] + n1[0]) / k2 : n0[0], my = k2 > 1e-6 ? (n0[1] + n1[1]) / k2 : n0[1];
      L.push(this.v(p[0] + mx * h, p[1] + my * h));
      R.push(this.v(p[0] - mx * h, p[1] - my * h));
    }
    for (let k = 0; k < (closed ? n : n - 1); k++) { const j = (k + 1) % n; this.m.quad(L[k], R[k], R[j], L[j]); }
  }
  /** An oval disc: half-axes ra (along the direction `turn`, radians from east toward south) and rb. */
  disc(a: number, s: number, ra: number, rb = ra, turn = 0): void {
    const c = this.v(a, s), n = 16, ct = Math.cos(turn), st = Math.sin(turn);
    const ring: number[] = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * 2 * Math.PI, u = ra * Math.cos(t), w = rb * Math.sin(t);
      ring.push(this.v(a + u * ct - w * st, s + u * st + w * ct));
    }
    for (let k = 0; k < n; k++) this.m.tri(c, ring[k], ring[(k + 1) % n]);
  }
}

/** Points on an arc about (ca, cs), from angle t0 to t1 (degrees from east toward south), no chord sagging more than 2 cm. */
function arc(ca: number, cs: number, r: number, t0: number, t1: number): P2[] {
  const n = Math.max(2, Math.ceil((Math.abs(t1 - t0) * RAD) / (2 * Math.acos(1 - 0.02 / r))));
  const out: P2[] = [];
  for (let k = 0; k <= n; k++) { const t = (t0 + ((t1 - t0) * k) / n) * RAD; out.push([ca + r * Math.cos(t), cs + r * Math.sin(t)]); }
  return out;
}
/** Where a line (p + t·d, t from t0 up) meets the circle about c of radius r: bisection on a bracket given. */
function meet(f: (t: number) => P2, c: P2, r: number, t0: number, t1: number): number {
  const g = (t: number) => { const p = f(t); return Math.hypot(p[0] - c[0], p[1] - c[1]) - r; };
  let lo = t0, hi = t1;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (g(lo) * g(mid) <= 0) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}

/** What the design's corners come to, for the checks and the report (one quadrant: along east, across south). */
export interface PavingFigures { roundToLane: P2; outerFrom: P2; outerCorner: P2; innerFrom: P2; innerCorner: P2; laneEastEnd: P2; laneFountainEnd: P2 }

/** The paving's design. */
export function buildPaving(): { mesh: Mesh; figures: PavingFigures } {
  const T = TRACED, P = new Paving();
  const S2 = Math.SQRT1_2;
  // a quadrant's own coordinates: u along the long axis, w across it; the diagonal's (r out, o toward the long axis)
  const diag = (r: number, o: number): P2 => [(r + o) * S2, (r - o) * S2];
  const RB = OVAL.radius - T.borderInset, RC = 2 * OVAL.radius - T.borderInset;
  const hemi: P2 = [0, OVAL.centre], close: P2 = [-CLOSE, 0];

  // the two diagonal bands of a quadrant
  const outer = (r: number): P2 => diag(r, -T.diagonalOuter);
  const inner = (r: number): P2 => diag(r, T.diagonalInner.offset + T.diagonalInner.opening * (r - T.diagonalInner.at));
  const rOuter0 = meet(outer, [0, 0], T.round, 20, 30), rInner0 = meet(inner, [0, 0], T.round, 20, 30);
  const rOuter1 = meet(outer, hemi, RB, 40, 110), rInner1 = meet(inner, close, RC, 40, 110);
  const outerFrom = outer(rOuter0), outerCorner = outer(rOuter1), innerFrom = inner(rInner0), innerCorner = inner(rInner1);
  const deg = (p: P2, c: P2 = [0, 0]) => Math.atan2(p[1] - c[1], p[0] - c[0]) / RAD;
  const laneAz = Math.asin(T.lane / T.round) / RAD;
  const laneEastEnd: P2 = [-CLOSE + Math.sqrt(RC * RC - T.lane * T.lane), T.lane];
  const laneFountainEnd: P2 = [T.lane, OVAL.centre + Math.sqrt(RB * RB - T.lane * T.lane)];
  const roundToLane: P2 = [T.round * Math.cos(laneAz * RAD), T.lane];

  for (const sa of [1, -1]) for (const ss of [1, -1]) {
    const q = (line: P2[]): P2[] => line.map(([u, w]) => [sa * u, ss * w]);
    // the round figure: the lane's band turns into the arc, which ends where the diagonal band leaves it
    P.strip(q([laneEastEnd, roundToLane, ...arc(0, 0, T.round, laneAz, deg(innerFrom)).slice(1), innerCorner]), T.band);
    P.strip(q([laneFountainEnd, [T.lane, roundToLane[0]], ...arc(0, 0, T.round, 90 - laneAz, deg(outerFrom)).slice(1), outerCorner]), T.band);
    // the border: the closing arc from the lane to the inner diagonal band, the hemicycle's from the fountain's lane
    // to the outer one
    P.strip(q(arc(close[0], close[1], RC, deg(laneEastEnd, close), deg(innerCorner, close))), T.band);
    P.strip(q(arc(hemi[0], hemi[1], RB, deg(laneFountainEnd, hemi), deg(outerCorner, hemi))), T.band);
    // the saltire's two bands and the diagonal's cartouche with its wind disc
    const X = T.saltire;
    for (const sg of [1, -1]) P.strip(q([diag(X.from, sg * X.offset), diag(X.to, sg * (X.offset + X.opening * (X.to - X.from)))]), X.width);
    const C = T.cartoucheDiagonal;
    P.strip(q([diag(C.from, 0), diag(C.from + C.shoulder, C.half), diag(C.to - C.shoulder, C.half), diag(C.to, 0), diag(C.to - C.shoulder, -C.half), diag(C.from + C.shoulder, -C.half)]), C.frame, true);
  }
  // the oval's own closing arc across the mouth, where the state's line and its bollards are (east only: the west
  // side opens into the straight square)
  const mouth = Math.asin(T.mouthHalf / (2 * OVAL.radius)) / RAD;
  P.strip(arc(-CLOSE, 0, 2 * OVAL.radius, -mouth, mouth), T.band);

  // the wind rose: two rings, sixteen discs, a cartouche on each axis
  for (const r of [T.roseInner, T.roseOuter]) P.strip(arc(0, 0, r, 0, 360).slice(0, -1), T.band, true);
  for (let k = 0; k < PAVING.windDiscs; k++) {
    const t = k * (360 / PAVING.windDiscs) * RAD, c = Math.cos(t), s = Math.sin(t);
    P.disc(T.roseDiscs * c, T.roseDiscs * s, T.windDisc[1], T.windDisc[0], t);
    if (k % 4 === 0) {
      const A = T.cartoucheAxis, half = (T.roseOuter - T.roseInner) / 2;
      const at = (dr: number, dt: number): P2 => [(T.roseDiscs + dr) * c - dt * s, (T.roseDiscs + dr) * s + dt * c];
      P.strip([at(0, -A.half), at(half, -A.half + A.shoulder), at(half, A.half - A.shoulder), at(0, A.half), at(-half, A.half - A.shoulder), at(-half, -A.half + A.shoulder)], A.frame, true);
    }
  }
  // the two centre stones of the colonnade, and the sundial's discs on the meridian (true north of the obelisk)
  for (const sg of [1, -1]) P.disc(0, sg * OVAL.centre, T.disc);
  const north = meridian();
  for (const d of [...T.meridianSeen, ...T.meridianComputed]) P.disc(north[0] * d, north[1] * d, T.disc);

  return { mesh: P.m, figures: { roundToLane, outerFrom, outerCorner, innerFrom, innerCorner, laneEastEnd, laneFountainEnd } };
}

/** True north as a unit vector in site coordinates (along, south). */
function meridian(): P2 {
  // north in the frame is (x 0, z -1); its components along the site's two directions
  return [-site(1, 0)[1], -site(0, 1)[1]];
}
