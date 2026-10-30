// The standing figures of St Peter's: the thirteen on the façade's balustrade, Peter and Paul at the foot of the
// steps, the saints on the colonnade and on the two corridors. Plain buffers (types.ts), no renderer.
//
// None of them is a portrait. Until October 29 each was what a carved saint is from four or five hundred metres (a
// draped mass, a ball for a head, five-sided tubes for arms), which was the nearest the orbit came. The free camera
// now flies to within a few metres of them, and Jack's review of October 29 (docs/ideation/2026-10-29-islands-review-
// evening.verbatim.md: he judged real ones to be solid carved marble) asked for
// carved figures. So each is now what a carver's figure reads as from five to fifty metres: a mantle over a tunic,
// its folds cut in as pipes with V hollows between them, the mantle's edge a real lip across the front, the hem
// breaking on the plinth with the toes showing; a head with a face's planes (brow, sockets, nose, mouth, chin), hair
// and, for some, a beard; a neck; sleeves with open mouths; hands with a thumb and (close) fingers; and the
// attributes made as things (a book with its boards, a staff and its cross, a crozier, a mitre with its two peaks,
// a palm of martyrdom). The stone is materials.ts's `statue` (and `marble` for Peter and Paul): one block, no
// courses.
//
// THREE LEVELS, for the count (cost): the 88 colonnade saints and the 44 on the corridors are `saint` (2,660 to 2,930
// triangles each since the second pass of October 29, were 2,180 to 2,410), the façade's thirteen are `near` (8,150 to
// 8,990, were 7,000 to 7,600), Peter and Paul, seen from ten metres at the foot of the steps, `close` (12,610 and 12,280,
// were about 10,500). The second pass went to the head (faces, hair, beards: about 640 triangles a saint, was 308), the
// hands (fingers at every level) and the mantle's back (folds, no triangles). All are set down as instances, one draw per
// stance. Every statue together: about 412,000 triangles where the old figures (442 to 476 each) were about 67,000.
// Measured October 29 at his window, tier 0, beside other threads' headless Chromes: no difference in frame time
// above the noise (the start view's median 16.0 and 25.4 ms before, 17.5 and 24.2 after, in two rounds); the
// island's build is about 150 ms longer (the bake of the finer figures and their carving).
//
// DRAWN FROM WHAT
//  - Jack's frames DSC_7086 (the north arm's saints from the square: about a third as wide as they are high with
//    their drapery, one arm lifted or holding a book or a staff, each on a low block) and DSC_7159 (the façade's
//    thirteen from behind: heavier, the arms lifted, crosses beside three of them, the Redeemer's on his left).
//    Looked at; no pixel of them is in the model.
//  - Peter and Paul: the Vatican's pages (https://www.vatican.va/content/vatican/en/ra/statua-san-pietro.html and
//    .../statua-san-paolo.html, read October 29, 2026): both marble, 5.55 m, on pedestals 4.91 m high, set at the
//    foot of the steps in 1847; Peter (Giuseppe De Fabris, 1838) on the left as one faces the basilica, two keys in
//    his right hand and a scroll in his left; Paul (Adamo Tadolini, 1836 to 1840) on the right, a sword 2.29 m long
//    in his right hand and a book in his left.
//  ESTIMATED: every proportion and every pose below. The head is an eighth of the height; the folds' number, depth
//  and run are drawn, not measured; which saint stands where is not followed (the figures are dealt out by a hash of
//  their place), nor which saint holds what (four kinds of figure, each with its mirror image: eight stances).

import { Mesh, add, awayFrom, ball, box, cross, dot, lathe, lerp, matBasis, matMul, matRotY, matRotZ, matScale, matTranslate, mul, skin, sub, tube, unit, type Mat4, type V3 } from './geom';
import type { Part } from './types';

const TAU = 2 * Math.PI;
const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (u: number): number => Math.exp(-u * u);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** A cloth's pipe folds round a turn: 1 on a fold's rounded crest, falling to a V in the hollow between two (the
 *  hollow is where |cos| turns, so it stays sharp however many facets cross it). */
const pipes = (phi: number): number => Math.abs(Math.cos(phi / 2)) ** 0.55;
/** The mean of `pipes` round a turn: subtracting it keeps a figure's girth as drawn. */
const PIPES_MEAN = 0.72;

/** How finely a figure is made. */
export type Detail = 'saint' | 'near' | 'close';
interface Res {
  /** facets round the body */
  seg: number;
  /** rows from the plinth to the mantle's edge, and from it to the neck */
  low: number;
  high: number;
  /** pipe folds round the tunic, round the mantle's hanging skirt, and the torso's slanting ones */
  folds: [number, number, number];
  /** the head's facets round and rows up */
  head: [number, number];
  /** a sleeve's sides */
  sleeve: number;
  /** the second order: a ripple between the folds, curls, the beard's strands, the fingers parted */
  fine: boolean;
}
const RES: Record<Detail, Res> = {
  saint: { seg: 30, low: 5, high: 15, folds: [7, 7, 6], head: [20, 16], sleeve: 7, fine: false },
  near: { seg: 64, low: 10, high: 27, folds: [14, 11, 9], head: [34, 26], sleeve: 11, fine: true },
  close: { seg: 80, low: 12, high: 33, folds: [17, 13, 10], head: [44, 34], sleeve: 13, fine: true },
};

/** The four kinds of figure. A stance is a kind, upright (k) or mirrored (k + 4): its busy hand on its right or left. */
const KINDS = ['blessing', 'cross', 'bishop', 'martyr'] as const;
type Kind = (typeof KINDS)[number];
/** How many different figures there are. */
export const STANCES = KINDS.length * 2;
/** The stances without a mitre: the façade's apostles, the Baptist and the Redeemer are not bishops. */
export const UNMITRED = Array.from({ length: STANCES }, (_, k) => k).filter((k) => KINDS[k % KINDS.length] !== 'bishop');

// --- the draped body ---------------------------------------------------------------------------------------------------

/** The body under its drapery, by height (one unit to the crown of the head): half-width side to side, half-depth
 *  front to back, how far it is carried toward the standing leg (+z), and forward (+x). The hip swings over the
 *  standing leg and the shoulders back the other way (contrapposto). */
const PROFILE: [number, number, number, number, number][] = [
  [0.0, 0.176, 0.146, 0.0, 0.004],
  [0.02, 0.173, 0.141, 0.0, 0.004],
  [0.1, 0.161, 0.127, 0.003, 0.004],
  [0.2, 0.152, 0.119, 0.007, 0.006],
  [0.3, 0.148, 0.115, 0.012, 0.008],
  [0.4, 0.15, 0.114, 0.018, 0.004],
  [0.47, 0.154, 0.114, 0.021, 0.0],
  [0.56, 0.142, 0.106, 0.013, -0.004],
  [0.65, 0.152, 0.11, 0.0, 0.0],
  [0.7, 0.159, 0.107, -0.006, 0.0],
  [0.735, 0.16, 0.1, -0.008, -0.002],
  [0.765, 0.143, 0.09, -0.008, -0.002],
  [0.79, 0.116, 0.08, -0.006, 0.0],
  [0.81, 0.084, 0.068, -0.005, 0.002],
  [0.828, 0.056, 0.053, -0.004, 0.004],
  [0.845, 0.028, 0.028, -0.003, 0.006],
];
function profileAt(y: number): [number, number, number, number] {
  const P = PROFILE;
  let i = 0;
  while (i < P.length - 2 && y > P[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, (y - P[i][0]) / (P[i + 1][0] - P[i][0])));
  const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let q = 1; q <= 4; q++) {
    // Catmull and Rom's spline through the rings: the body has no corners
    out[q - 1] = 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
  }
  return out;
}

/** The mantle's thickness at its lower edge. */
const LIP = 0.011;

/** The draped body for a figure standing on its right leg (+z), facing +x: a tunic to the plinth, and over it a
 *  mantle whose lower edge runs across the front from the standing hip down to the free shin and hangs long behind.
 *  The rows of the grid follow that edge, so its lip is one crisp row however coarse the figure. */
function drapery(r: Res, seed: number): Mesh {
  const n = r.seg, [nT, nH, nD] = r.folds;
  const hem = (th: number) => 0.285 - 0.125 * Math.cos(th - 0.75) + 0.012 * Math.sin(4 * th + seed);
  // the radial offset of the drapery at a place: `mantle` 0 below the mantle's edge (the tunic), 1 over it; and how far
  // down a fold's hollow the place lies (`deep`, in units: 0 on a crest), which the shelter reads (carveShelter)
  let deep = 0;
  const folds = (th: number, y: number, mantle: 0 | 1): number => {
    const front = 0.5 + 0.5 * Math.cos(th);
    // the cloth swung out on the free side at the hip, as the mantle is caught up there
    const billow = 0.03 * Math.max(0, Math.sin(-th - 0.2)) ** 2 * bump((y - 0.4) / 0.17);
    // the mantle bunched round the neck, a collar of its own
    const collar = 0.012 * bump((y - 0.812) / 0.016);
    // the free knee (-z, forward) and its shin push the cloth out; the folds fall from the knee
    const knee = Math.max(0, Math.cos(th + 0.55)) ** 3;
    let d = 0.024 * bump((y - 0.28) / 0.085) * knee + 0.01 * ss(0.04, 0.22, y) * (1 - ss(0.24, 0.32, y)) * knee + billow;
    if (!mantle) {
      // the tunic's folds, finer, falling straight, deeper and splaying where the hem breaks on the plinth
      const phi = nT * th + 0.7 * Math.sin(2 * th + seed) + 0.4 * Math.sin(3 * th - 2 * seed);
      const a = 0.013 * (0.6 + 0.4 * front) * (1 + 1.1 * (1 - ss(0, 0.08, y)));
      const p = pipes(phi);
      d += a * (p - PIPES_MEAN) + 0.012 * (1 - ss(0, 0.035, y));
      deep = a * (1 - p);
      if (r.fine) d += 0.003 * (pipes(2.3 * nT * th + 1.7 * seed) - PIPES_MEAN);
      return d;
    }
    // the mantle's skirt: deep pipes hanging from the hip, deeper on the standing side, fading out at the waist
    const phi = nH * th + 0.9 * Math.sin(2 * th + 1.3 * seed) + 0.45 * Math.sin(3 * th - seed) + 0.5 * (y - 0.2) * Math.sin(th);
    const a = 0.032 * (1 - ss(0.36, 0.58, y)) * (0.55 + 0.45 * front) * (0.75 + 0.25 * Math.cos(th - 0.9));
    // over the torso the folds slant, pulled from the free shoulder toward the standing hip
    const phi2 = nD * (th + 1.5 * (y - 0.45)) + seed;
    const a2 = 0.014 * ss(0.4, 0.5, y) * (1 - ss(0.72, 0.8, y)) * (0.4 + 0.6 * front);
    // the mantle's upper edge thrown across the body: a roll from the free shoulder down to the standing hip
    const thc = -0.95 + ((0.76 - y) / 0.31) * 1.7;
    const roll = 0.026 * bump(wrap(th - thc) / 0.22) * ss(0.43, 0.48, y) * (1 - ss(0.74, 0.78, y));
    const p = pipes(phi), p2 = pipes(phi2);
    d += a * (p - PIPES_MEAN) + a2 * (p2 - PIPES_MEAN) + roll + collar;
    deep = a * (1 - p) + a2 * (1 - p2) + 0.4 * collar;
    // (October 29, second pass) the mantle down the back: folds hanging from the shoulders and fanning out below the
    // shoulder blades, so the back reads as cloth and not one smooth mass
    const back = Math.max(0, -Math.cos(th));
    const phi3 = (nH + 1) * th + 0.6 * Math.sin(3 * th + seed) + 2.4 * (0.8 - y) * Math.sin(th);
    const a3 = 0.017 * back ** 0.8 * ss(0.4, 0.56, y) * (1 - ss(0.77, 0.83, y));
    const p3 = pipes(phi3);
    d += a3 * (p3 - PIPES_MEAN);
    deep += a3 * (1 - p3);
    if (r.fine) {
      d += 0.004 * (pipes(2.1 * nH * th + 0.8 * Math.sin(5 * th) + seed) - PIPES_MEAN) * (1 - ss(0.55, 0.75, y));
      // the swags across the belly, sagging between the hips (close up only: the rows are too far apart far off)
      const sag = y - 0.035 * (1 - Math.cos(th - 0.1)) * 2;
      d += 0.007 * (pipes((TAU * sag) / 0.055 + seed) - PIPES_MEAN) * bump((th - 0.1) / 0.9) * ss(0.4, 0.46, y) * (1 - ss(0.6, 0.66, y));
    }
    return d;
  };
  const hollows = new Map<string, number>();
  const point = (th: number, y: number, mantle: 0 | 1, out: number, tucked = 0): V3 => {
    const [W, D, side, fwd] = profileAt(y);
    const c = Math.cos(th), s = Math.sin(th);
    const d = out + folds(th, y, mantle);
    // out along the ring's own normal (an ellipse's: square to its flank, not to its centre)
    const nx = c / D, nz = s / W, nl = Math.hypot(nx, nz);
    const x = fwd + D * c + (d * nx) / nl, z = side + W * s + (d * nz) / nl;
    // the hip over the standing leg a little higher, the shoulder over it a little lower
    const tilt = 0.07 * bump((y - 0.47) / 0.12) - 0.06 * bump((y - 0.75) / 0.07);
    const q: V3 = [x, y + tilt * z, z];
    hollows.set(q.join(), Math.max(tucked, Math.min(1, deep / 0.02) ** 1.2));
    return q;
  };
  const g: V3[][] = [];
  for (let k = 0; k <= n; k++) {
    const th = (k / n) * TAU, h = hem(th), col: V3[] = [];
    // the hem on the plinth, then the tunic up to the mantle's edge (the last row tucked under its lip)
    col.push(point(th, 0, 0, 0.004));
    for (let j = 0; j <= r.low; j++) col.push(point(th, lerp(0.022, h, (j / r.low) ** 1.1), 0, 0, j === r.low ? 0.9 : j === r.low - 1 ? 0.25 : 0));
    // the lip: its underside, then its rounded face
    col.push(point(th, h + 0.002, 1, LIP * 0.75, 0.6));
    col.push(point(th, h + 0.011, 1, LIP));
    // the mantle up to the neck, the rows closer toward the shoulders
    for (let j = 1; j <= r.high; j++) {
      const y = lerp(h + 0.011, 0.84, 1 - (1 - j / r.high) ** 1.25);
      col.push(point(th, y, 1, LIP * (1 - ss(0.78, 0.84, y))));
    }
    g.push(col);
  }
  // each vertex's hollow, carried in its v (as -1 - hollow: everything else made here has v >= 0) to carveShelter
  const m = skin(g, { joinI: true, crease: 80 });
  for (let v = 0; v < m.vertices; v++) m.t[v * 2 + 1] = -1 - (hollows.get([m.p[v * 3], m.p[v * 3 + 1], m.p[v * 3 + 2]].join()) ?? 0);
  return m;
}

// --- the head --------------------------------------------------------------------------------------------------------------

/** How the hair is carved. `curls`: snail curls in staggered rows whorling from the crown; `locks`: wavy strands combed
 *  down from the crown, over the ears, curling up at the nape; `short`: cropped close in shallow strands (under a mitre);
 *  `tonsure`: a monk's shaven crown in a ring of curls; `bald`: Paul's bald crown and brow, locks round the back. */
type Hair = 'curls' | 'locks' | 'short' | 'tonsure' | 'bald';
interface HeadOpts {
  /** the beard's length below the chin, in heads (0: shaven) */
  beard: number;
  hair: Hair;
  /** a heavier brow (Paul's scowl) */
  brow?: number;
  /** a beard of tight curls (Peter's, a bishop's) rather than one combed in strands */
  curlyBeard?: boolean;
}

const smax = (a: number, b: number, k: number): number => 0.5 * (a + b + Math.sqrt((a - b) ** 2 + k * k));
/** A wider, gentler join (the polynomial one): no crease where the skull and the jaw meet, at most k / 4 proud. */
const blend = (a: number, b: number, k: number): number => { const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (a - b)) / k)); return lerp(b, a, h) + k * h * (1 - h) * 0.6; };
/** How far from the origin along the unit direction d the surface of an ellipsoid (centre c, radii R) lies; the origin
 *  is inside it. */
function rayEllipsoid(d: V3, c: V3, R: V3): number {
  const dx = d[0] / R[0], dy = d[1] / R[1], dz = d[2] / R[2], ox = -c[0] / R[0], oy = -c[1] / R[1], oz = -c[2] / R[2];
  const A = dx * dx + dy * dy + dz * dz, B = 2 * (ox * dx + oy * dy + oz * dz), C = ox * ox + oy * oy + oz * oz - 1;
  return (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A);
}
/** n + 1 values from a to b, spaced so that their density follows `dens`. */
function warp(n: number, a: number, b: number, dens: (x: number) => number): number[] {
  const K = 512, cum = [0];
  for (let k = 1; k <= K; k++) cum.push(cum[k - 1] + dens(a + ((b - a) * (k - 0.5)) / K));
  const out: number[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const target = (cum[K] * i) / n;
    while (k < K - 1 && cum[k + 1] < target) k++;
    const f = cum[k + 1] > cum[k] ? Math.min(1, Math.max(0, (target - cum[k]) / (cum[k + 1] - cum[k]))) : 0;
    out.push(i === n ? b : a + ((b - a) * (k + f)) / K);
  }
  return out;
}

/** A head one unit high (chin to crown) about its middle, facing +x, the eyes on its middle line. The skull and the
 *  jaw are two ellipsoids joined softly (the cranium broad behind, the face and jaw a block in front and below), read
 *  along rays from the middle; on them a carver's planes and features, all soft (no hard edge anywhere: the old head's
 *  creased rows read as a visor's slit): the brow over shallow sockets with the eyeballs in them (the eyes are read by
 *  the brow's shade), the cheekbones, the nose a wedge with its wings, the lips and the line between them, the chin,
 *  the ears. Then the hair as a mass proud of the skull from a hairline, carved in curls or strands, and the beard
 *  grown from the cheeks and the jaw (one surface with the face, so its edge is soft) and drawn down below the chin,
 *  combed in locks or curled. Everything is reckoned from the place on the head, never from the angle round it, so
 *  the crown and the underside stay closed. Each vertex carries how sunk it is (the grime's hollows: under the brow,
 *  between the locks, the mouth's line) in its v, as the drapery does, for carveShelter. */
function head(r: Res, o: HeadOpts): Mesh {
  const [nT, nA] = r.head, fine = r.fine, L = o.beard;
  const hollows = new Map<string, number>();
  // the rows closer through the face (and the beard's length, when there is one); the columns a little closer in front
  const alphas = warp(nA, 1e-4, Math.PI - 1e-4, (a) => 1 + 0.9 * bump((a - 1.95) / 0.55) + (L ? 0.7 * bump((a - 2.75) / 0.35) : 0));
  const thetas = Array.from({ length: nT + 1 }, (_, k) => { const t = -Math.PI + (TAU * k) / nT; return t - 0.2 * Math.sin(t); });
  // the hair's carving: lobes round the head and their period down it (fine enough for the facets to hold them)
  const curly = o.hair === 'curls' || o.hair === 'tonsure';
  const lobes = Math.round(nT / (curly ? 4 : 3)), period = (4.2 * Math.PI) / nA;
  const at = (alpha: number, th: number): V3 => {
    const d: V3 = [Math.sin(alpha) * Math.cos(th), Math.cos(alpha), Math.sin(alpha) * Math.sin(th)];
    const rad = blend(rayEllipsoid(d, [-0.03, 0.08, 0], [0.43, 0.42, 0.34]), rayEllipsoid(d, [0.08, -0.19, 0], [0.285, 0.31, 0.285]), 0.26);
    const x0 = d[0] * rad, y0 = d[1] * rad, z0 = d[2] * rad, az = Math.abs(z0);
    let x = x0, y = y0, z = z0, sunk = 0;
    // behind and under the skull the nape draws in to the neck
    const low = ss(-0.12, -0.45, y0);
    if (x0 < 0) x *= 1 - 0.3 * low;
    // the face's features, on its front only
    const fw = ss(0.1, 0.27, x0);
    const nw = lerp(0.075, 0.038, ss(-0.2, 0.06, y0)), sharp = fine ? 1 : 1.5;
    let dx = 0;
    // the brow: a broad ridge, and over each eye its arch
    dx += (0.03 + 0.025 * (o.brow ?? 0)) * bump((y0 - 0.088) / 0.045) * bump(z0 / 0.24);
    // the sockets, shallow and broad, deepest under the brow and at the inner corner; the eyeballs in them
    const eyeZ = (az - 0.12) / 0.075;
    dx -= 0.048 * bump((y0 - 0.02) / 0.058) * bump(eyeZ) + 0.012 * bump((y0 - 0.03) / 0.04) * bump((az - 0.065) / 0.03);
    dx += 0.028 * bump((y0 + 0.004) / 0.032) * bump((az - 0.12) / 0.048);
    sunk += 0.12 * bump((y0 - 0.045) / 0.035) * bump(eyeZ / 0.9);
    // the cheekbones out, and a little hollow under them
    dx += 0.02 * bump((y0 + 0.07) / 0.06) * bump((az - 0.2) / 0.08) - 0.01 * bump((y0 + 0.2) / 0.06) * bump((az - 0.19) / 0.07);
    // the nose: a wedge from between the brows to its tip, narrow at the bridge, its underside turning back to the lip
    const hN = (y0 > -0.2 ? lerp(0.15, 0.035, ss(-0.2, 0.07, y0)) : 0.15 * ss(-0.25, -0.2, y0)) * ss(0.13, 0.07, y0);
    dx += hN * bump(z0 / nw) + 0.034 * bump((y0 + 0.215) / 0.03) * bump((az - 0.055) / 0.028);
    sunk += 0.1 * bump((y0 + 0.245) / 0.02) * bump(z0 / 0.06);
    // the mouth: the muzzle forward, the upper lip, the line between the lips (shallow), the lower lip, the hollow
    // under it, and the chin
    dx += 0.03 * bump((y0 + 0.29) / 0.075) * bump(z0 / 0.14);
    dx += 0.016 * bump((y0 + 0.272) / 0.022) * bump(z0 / 0.075);
    dx -= (fine ? 0.018 : 0.012) * bump((y0 + 0.3) / (0.013 * sharp)) * bump(z0 / 0.064);
    sunk += 0.1 * bump((y0 + 0.3) / (0.015 * sharp)) * bump(z0 / 0.062);
    dx += 0.02 * bump((y0 + 0.325) / 0.02) * bump(z0 / 0.065);
    dx -= 0.014 * bump((y0 + 0.36) / 0.022) * bump(z0 / 0.08);
    dx += 0.03 * bump((y0 + 0.415) / 0.04) * bump(z0 / 0.09);
    x += dx * fw;
    // the cheeks a little broad, the temples a little in (on the face only: scaled round the side of the head this made
    // a band from the eye to the ear)
    z *= 1 + (0.04 * bump((y0 + 0.08) / 0.08) - 0.03 * bump((y0 - 0.14) / 0.07)) * ss(0.24, 0.34, x0);
    // the ears, on the sides a little behind the middle, the bowl of each a hollow
    const ear = bump((y0 + 0.03) / 0.09) * bump((x0 + 0.03) / 0.065) * ss(0.2, 0.28, az);
    const bowl = bump((y0 + 0.04) / 0.045) * bump((x0 + 0.015) / 0.032) * ss(0.2, 0.28, az);
    z += Math.sign(z0) * (0.042 * ear - 0.014 * bowl);
    sunk += 0.22 * bowl;
    // the hair: a mass proud of the skull from the hairline back
    const c = x0 / Math.max(1e-6, Math.hypot(x0, z0));
    // (the hairline: high over the brow, a corner at each temple, down in front of the ear to the sideburn, over the ear
    // and down behind it to the nape; long locks fall over the ears and lower behind)
    const temple = lerp(0.17, 0.27, ss(0.45, 1, c)), side = lerp(-0.06, temple, ss(0.18, 0.42, c));
    // (an arch over each ear: a level edge there read as a band round the head)
    let hl = Math.max(c >= 0.18 ? side : lerp(0.0, -0.32, ss(-0.25, -0.95, c)), -0.06 + 0.17 * bump((c + 0.03) / 0.11));
    if (o.hair === 'locks') hl = c >= 0.18 ? side : lerp(-0.06, -0.45, ss(0.18, -0.9, c));
    let hw = ss(hl - 0.02, hl + 0.08, y0);
    if (o.hair === 'tonsure') hw *= ss(0.4, 0.33, y0);
    if (o.hair === 'bald') hw *= ss(0.2, 0.04, y0 + 0.16 * (c + 1)) * ss(0.42, 0.2, c);
    const T = { curls: 0.072, locks: 0.07, short: 0.036, tonsure: 0.066, bald: 0.06 }[o.hair];
    // the carving on it: the lobes round the head whorl from the crown; none at the crown itself (it stays closed)
    const crown = ss(0.1, 0.8, alpha);
    const a2 = ((th + 0.55 * alpha) * lobes) / TAU, a1 = alpha / period;
    let lock: number;
    if (curly) lock = 2 * (0.5 + 0.5 * Math.cos(TAU * (a1 + 0.13 * Math.sin(3 * th + 2 * alpha))) * Math.cos(TAU * (a2 + 0.1 * Math.sin(2 * th - 3 * alpha)))) ** 1.6 - 0.75;
    else lock = 2 * pipes(TAU * (a2 + 0.12 * Math.sin(3 * alpha))) - 1.45 + 0.25 * Math.cos(TAU * a1 * 0.5);
    lock *= crown;
    // (long locks fuller toward the nape, and curling out where they end)
    const fall = o.hair === 'locks' ? 0.04 * ss(0.1, -0.25, y0) * ss(0.2, -0.4, c) : 0;
    const hairT = hw * (T + fall + T * (o.hair === 'short' ? 0.2 : 0.36) * lock);
    sunk += hw * 0.24 * Math.max(0, -lock);
    // the beard: grown from the sideburns, the cheeks and the upper lip, over the jaw; the lower lip shows through
    let beardT = 0;
    if (L) {
      // (its upper edge from the moustache across the cheek, then up in front of the ear to meet the hair; none behind
      // the jaw's angle, except under the jaw, where the angle round is not defined and the beard is whole)
      const top = c > 0.42 ? lerp(-0.25, -0.12, ss(0.95, 0.6, c)) : lerp(-0.12, 0.1, ss(0.42, 0.24, c));
      const under = ss(-0.36, -0.46, y0);
      let wb = ss(top + 0.02, top - 0.07, y0) * lerp(ss(0.1, 0.24, c), 1, under) * ss(-0.26, 0.06, x0);
      wb *= 1 - 0.55 * bump((y0 + 0.318) / 0.026) * bump(z0 / 0.055);
      const ab = Math.atan2(z0, Math.max(0.02, x0 + 0.1));
      const strands = o.curlyBeard
        ? Math.cos(TAU * (y0 / (fine ? 0.07 : 0.11))) * Math.cos(ab * nT * 0.25)
        : 2 * pipes(ab * nT * 0.37 + 2.2 * y0) - 1.45;
      const tache = bump((y0 + 0.268 + 0.9 * az * az) / 0.024) * bump((az - 0.07) / 0.06);
      beardT = wb * (0.045 + 0.042 * ss(-0.26, -0.42, y0) + 0.028 * strands * ss(-0.12, -0.24, y0 - 0.25 * az) + 0.03 * tache);
      sunk += wb * 0.2 * Math.max(0, -strands) * ss(-0.22, -0.3, y0);
    }
    // the hair and the beard out along the ray
    const grow = smax(hairT, beardT, 0.03) - 0.015;
    x += d[0] * grow; y += d[1] * grow; z += d[2] * grow;
    if (L) {
      // drawn down under the chin to its length, coming forward off the throat and narrowing to its end
      const pull = ss(-0.3, -0.49, y0) * ss(-0.1, 0.2, x0) * (0.35 + 0.65 * bump(z0 / (o.curlyBeard ? 0.24 : 0.18)));
      y -= L * pull * 1.05;
      x += 0.1 * L * pull;
      z *= 1 - (o.curlyBeard ? 0.3 : 0.45) * pull;
    }
    // (and the crown a little lower than an egg's: a carved head is broad across the temples; eased in, since a scale
    // that starts at once makes a crease all round the head at the eyes, which the old head had)
    if (y > 0) y -= 0.08 * y * ss(0, 0.45, y);
    const q: V3 = [x, y, z];
    hollows.set(q.join(), Math.min(0.6, sunk));
    return q;
  };
  // (each column from the underside up to the crown: the skin's outside is then the head's outside)
  const g: V3[][] = thetas.map((th) => alphas.map((a) => at(a, th)).reverse());
  const m = skin(g, { joinI: true, crease: 179 });
  for (let v = 0; v < m.vertices; v++) m.t[v * 2 + 1] = -1 - (hollows.get([m.p[v * 3], m.p[v * 3 + 1], m.p[v * 3 + 2]].join()) ?? 0);
  return m;
}

/** A bishop's mitre over a head (in the head's units): from the band round the brow up to its two peaks over the brow
 *  and the nape, each panel pointed like a shield, the cleft between them at the sides; and its two lappets, the
 *  bands that hang from the back of it over the hair and the nape onto the shoulders. */
function mitre(r: Res): Mesh {
  const n = r.head[0], rows = r.fine ? 7 : 4, g: V3[][] = [];
  for (let k = 0; k <= n; k++) {
    const th = (k / n) * TAU, c = Math.cos(th), s = Math.sin(th);
    const xt = Math.sign(c) * 0.46 * Math.abs(c) ** 0.35, zt = 0.4 * s, yt = 0.62 + 0.62 * (1 - Math.abs(s) ** 1.6);
    const col: V3[] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, band = r.fine && t < 0.2 ? 1.035 : 1;
      col.push([lerp((c > 0 ? 0.43 : 0.53) * c * band, xt, t), lerp(0.2, yt, t), lerp(0.405 * s * band, zt, t)]);
    }
    g.push(col);
  }
  const m = skin(g, { joinI: true, crease: 50 });
  // the lappets: down the back of the head, in at the nape, out over the mantle; a little wider at their fringed ends
  const path: V3[] = [[-0.53, 0.24, 0], [-0.55, -0.02, 0], [-0.48, -0.3, 0], [-0.46, -0.6, 0], [-0.6, -0.9, 0]];
  for (const side of [-1, 1]) {
    const strip: V3[][] = path.map(([x, y], k) => {
      const w = 0.055 + 0.012 * k, zc = side * (0.12 + 0.02 * k);
      return [[x, y, zc - w], [x, y, zc + w]];
    });
    m.add(skin(strip, { crease: 80 }).backed(0.012));
  }
  return m;
}

// --- arms and hands ----------------------------------------------------------------------------------------------------

/** Points through `pts` (Catmull and Rom), `k` to each span. */
function spline(pts: V3[], k: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    for (let q = 0; q < k; q++) {
      const t = q / k, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t2 + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t3)) as V3);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** Some direction square to `d`. */
const across = (d: V3): V3 => unit(cross(d, Math.abs(d[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0]));

/** A sleeve from the shoulder (inside the body) through the elbow to the wrist, widening to its mouth, and the mouth's
 *  hollow (a shallow cone the hand comes out of, which the shelter darkens). */
function sleeve(r: Res, sh: V3, el: V3, wr: V3, seed: number): Mesh {
  const path = spline([sh, el, wr], r.fine ? 4 : 2), m = path.length;
  const rad = (i: number, t: number) => {
    const u = i / (m - 1);
    const R = u < 0.62 ? lerp(0.047, 0.039, u / 0.62) : lerp(0.039, 0.045, (u - 0.62) / 0.38);
    return R * (1 + (r.fine ? 0.14 : 0.1) * (pipes(TAU * 3 * t + seed + i * 0.35) - PIPES_MEAN));
  };
  const s = tube(path, rad, r.sleeve, across(sub(wr, sh)), { crease: 85 });
  const dir = unit(sub(wr, el)), b = across(dir), c = cross(dir, b);
  const mouth = lathe([[0.001, -0.03], [0.026, -0.012], [0.04, -0.002], [0.045, 0.0]], { segments: r.sleeve, crease: 60 }).moved(matBasis(b, dir, c, wr));
  return s.add(awayFrom(mouth, add(wr, mul(dir, -0.05))));
}

type HandPose = 'open' | 'bless' | 'fist' | 'flat';
/** A right hand from the wrist (origin) along +x, the back of the hand +y, the palm -y, the thumb on -z; a left one is
 *  the mirror. A flattened bar for the palm; four fingers and a thumb of their own at every level (fewer sides far
 *  off), so a hand reads as a hand and not a ball: in a fist the fingers close round what it holds, the knuckles a
 *  ridge over it and the thumb across the fingers' middle joints; open, they lie together and curl a little; in
 *  blessing the first two stand and the last two fold to the palm, the thumb against them. */
function hand(r: Res, pose: HandPose): Mesh {
  const sides = r.fine ? 8 : 6, fs = r.fine ? 6 : 4, m = new Mesh();
  const flat = matScale(1, 0.43, 1);
  const bar = (line: V3[], radii: number[], sd = sides) => tube(line, (k) => radii[k], sd, [0, 1, 0], { crease: 70 });
  const digit = (line: V3[], r0: number, r1: number) => tube(line, (k) => lerp(r0, r1, k / (line.length - 1)), fs, [0, 1, 0], { crease: 100 });
  // the fingers across the hand, the first by the thumb: where each leaves the palm, its length, its thickness
  const fingers: [number, number, number][] = [[-0.0112, 0.04, 0.0072], [-0.0036, 0.044, 0.0074], [0.0041, 0.041, 0.007], [0.0112, 0.033, 0.0062]];
  m.add(bar([[-0.012, 0, 0], [0.02, 0, 0], [0.044, 0, 0]], [0.019, 0.023, 0.022]), flat);
  if (pose === 'fist') {
    // round the held line (along z through C), from the knuckles over its far side and back under it to the palm
    const C: [number, number] = [0.052, -0.01];
    const angles = r.fine ? [118, 72, 28, -18, -64, -110] : [112, 40, -35, -105];
    fingers.forEach(([z, l, t], q) => {
      const R = 0.0135 + 0.0004 * q, wrap = q === 3 ? 0.85 : 1;
      const line: V3[] = [[0.036, 0.003, z], ...angles.map((a): V3 => { const b = (a * wrap * Math.PI) / 180; return [C[0] + R * Math.cos(b), C[1] + R * Math.sin(b), z * 1.05]; })];
      m.add(digit(line, t * (l / 0.042) ** 0.3, t * 0.82));
    });
    m.add(digit([[0.008, -0.007, -0.019], [0.032, -0.024, -0.025], [0.056, -0.033, -0.017], [0.068, -0.032, -0.006]], 0.0088, 0.0058));
    return m;
  }
  const curl = pose === 'flat' ? 0.15 : 0.45;
  fingers.forEach(([z, l, t], q) => {
    const folded = pose === 'bless' && q >= 2;
    const n = r.fine ? 4 : 3, line: V3[] = [[0.038, 0.001, z * 0.95]];
    for (let k = 1; k <= n; k++) {
      // each joint bends the finger further toward the palm; a folded finger turns right back under
      const a = folded ? (k / n) * 2.4 : (k / n) ** 1.3 * curl, s = (l / n) * (folded ? 0.62 : 1);
      const p = line[k - 1];
      line.push([p[0] + s * Math.cos(a), p[1] - s * Math.sin(a), z * (1 + 0.04 * k * (pose === 'open' ? 1 : 0.1))]);
    }
    m.add(digit(line, t, t * 0.78));
  });
  m.add(pose === 'bless'
    ? digit([[0.008, -0.006, -0.019], [0.03, -0.014, -0.024], [0.05, -0.02, -0.01], [0.058, -0.022, 0.002]], 0.0088, 0.0058)
    : digit([[0.008, -0.005, -0.019], [0.03, -0.01, -0.03], [0.048, -0.012, -0.034], [0.062, -0.013, -0.031]], 0.0088, 0.0055));
  return m;
}

/** The hands a little over life for the figure's size, as a carver makes them to read from below. */
const HAND = 1.2;
/** Where a hand is: its wrist, the way its fingers point, the way the back of it faces; `left` mirrors it. */
interface HandAt { at: V3; a: V3; b: V3; left: boolean; pose: HandPose }
function placeHand(r: Res, h: HandAt): Mesh {
  const a = unit(h.a), b = unit(sub(h.b, mul(a, dot(h.b, a)))), c = cross(a, b);
  return hand(r, h.pose).moved(matMul(matBasis(a, b, c, sub(h.at, mul(a, 0.012))), matScale(HAND, HAND, h.left ? -HAND : HAND)));
}
/** A fist round something held along `s` (unit), the back of the hand toward `o`: the hand, and the point the held
 *  thing passes through. The fingers point along o x s, so the sense of `s` matters: a staff held upright at the
 *  right side, knuckles forward and the back of the hand out (+z), is held along -y. */
function fist(at: V3, s: V3, o: V3, left: boolean): { h: HandAt; grip: V3 } {
  const b = unit(sub(o, mul(s, dot(o, s)))), a = cross(b, s);
  // (a left fist is the right one mirrored in its own z, so its held line runs the other way round: the same line)
  const h: HandAt = { at, a, b, left, pose: 'fist' };
  return { h, grip: add(add(sub(at, mul(a, 0.012)), mul(a, 0.05 * HAND)), mul(b, -0.008 * HAND)) };
}

// --- what they hold ------------------------------------------------------------------------------------------------------

/** A closed book centred on the origin: `w` across (x), `h` high (y), `t` thick (z); the boards a little proud of the
 *  pages on three sides, the spine on -x. */
function book(w: number, h: number, t: number): Mesh {
  const m = new Mesh(), b = 0.0035;
  m.add(box(-w / 2, -h / 2, -t / 2, w / 2, h / 2, -t / 2 + b));
  m.add(box(-w / 2, -h / 2, t / 2 - b, w / 2, h / 2, t / 2));
  m.add(box(-w / 2, -h / 2, -t / 2, -w / 2 + b, h / 2, t / 2));
  m.add(box(-w / 2 + b, -h / 2 + b, -t / 2 + b, w / 2 - b * 1.4, h / 2 - b, t / 2 - b));
  return m;
}
/** A plain shaft from (x, y0, z) up to y1. */
const shaft = (x: number, z: number, y0: number, y1: number, r: number, sides: number) => lathe([[r, y0], [r, y1]], { segments: sides, crease: 60 }).moved(matTranslate(x, 0, z));
/** A staff with a cross at its head, standing on the plinth beside the figure. */
function staffCross(r: Res, x: number, z: number): Mesh {
  const m = shaft(x, z, 0.014, 1.12, 0.0085, r.fine ? 8 : 5);
  const t = 0.012;
  m.add(box(x - t, 0.97, z - 0.075, x + t, 0.97 + 2 * t, z + 0.075));
  m.add(box(x - t, 1.1, z - t, x + t, 1.135, z + t));
  if (r.fine) for (const [y, dz] of [[0.97 + t, -0.08], [0.97 + t, 0.08], [1.14, 0]] as [number, number][]) m.add(ball(0.013, 0, 6, 4), matTranslate(x, y, z + dz));
  return m;
}
/** A crozier: the shaft, and its crook curling forward over the top and in. */
function crozier(r: Res, x: number, z: number): Mesh {
  const m = shaft(x, z, 0.014, 1.06, 0.008, r.fine ? 8 : 5);
  const pts: V3[] = [[x, 1.04, z]];
  const steps = r.fine ? 14 : 7;
  for (let q = 0; q <= steps; q++) {
    const t = q / steps, a = Math.PI - t * 1.75 * Math.PI, R = lerp(0.042, 0.016, t);
    pts.push([x + 0.042 + R * Math.cos(a), 1.1 + R * Math.sin(a), z]);
  }
  m.add(tube(pts, (k) => (k === pts.length - 1 ? 0.004 : 0.0085), r.fine ? 7 : 5, [0, 0, 1], { crease: 70 }));
  if (r.fine) m.add(ball(0.014, 0, 7, 4), matTranslate(x, 1.035, z));
  return m;
}
/** A palm of martyrdom from the hand along `s`, bowing toward `bow`: a tapering blade with its rib raised, its edges
 *  cut into leaflets close up, seen from both sides. */
function palmFrond(r: Res, from: V3, s: V3, bow: V3, len: number): Mesh {
  const rows = r.fine ? 18 : 8, side = unit(cross(s, bow)), g: V3[][] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, p = add(add(from, mul(s, len * t)), mul(bow, 0.06 * Math.sin(t * Math.PI * 0.8) * t));
    const w = 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.05) ** 0.75) * (r.fine && i % 2 ? 0.62 : 1) + 0.003;
    const rib = mul(bow, -0.006);
    g.push([add(p, mul(side, w)), add(p, rib), add(p, mul(side, -w))]);
  }
  return skin(g, { crease: 80 }).backed(0.002);
}

// --- the figures -------------------------------------------------------------------------------------------------------

/** The head's place on the body and its turn: centre, yaw (toward +z when negative: three.js turns +x toward -z),
 *  and how far it bows. */
const HEAD_H = 0.134;
const headAt = (yaw: number, bow: number): Mat4 => matMul(matTranslate(0.016, 0.918, 0), matRotY(yaw), matRotZ(-bow), matScale(HEAD_H));
const SHOULDER_R: V3 = [0.0, 0.725, 0.135], SHOULDER_L: V3 = [0.0, 0.74, -0.135];

/** The parts every figure has: the drapery, the neck, the head, the plinth it is carved with, the toes under the hem. */
function bodyOf(r: Res, seed: number, h: HeadOpts, yaw: number, bow: number, mitred = false): Mesh {
  const m = drapery(r, seed);
  m.add(lathe([[0.031, 0.8], [0.032, 0.84], [0.031, 0.87], [0.026, 0.89]], { segments: r.fine ? 12 : 7, crease: 60 }).moved(matTranslate(0.01, 0, 0)));
  m.add(head(r, h), headAt(yaw, bow));
  if (mitred) m.add(mitre(r), headAt(yaw, bow));
  // the toes of both feet under the hem, the free foot forward and turned out
  for (const [x, z, a] of [[0.142, 0.055, 0.15], [0.152, -0.07, -0.35]] as [number, number, number][]) {
    m.add(ball(1, 0, r.fine ? 8 : 5, r.fine ? 4 : 3), matMul(matTranslate(x, 0.012, z), matRotY(a), matScale(0.032, 0.021, 0.028)));
  }
  m.add(box(-0.15, -0.03, -0.19, 0.185, 0.014, 0.19, ['y-']));
  return m;
}

/** A figure built for its busy hand on its right (+z); `figure` mirrors the other four stances. */
function kindOf(kind: Kind, r: Res): Mesh {
  let m: Mesh;
  if (kind === 'blessing') {
    // the right hand lifted in blessing, palm out; a book held on the left forearm against the hip; bearded
    m = bodyOf(r, 1.3, { beard: 0.32, hair: 'locks' }, -0.12, 0.14);
    m.add(sleeve(r, SHOULDER_R, [0.07, 0.62, 0.2], [0.13, 0.735, 0.178], 0.4));
    m.add(placeHand(r, { at: [0.13, 0.735, 0.178], a: [0.12, 1, -0.08], b: [-1, 0.12, 0], left: false, pose: 'bless' }));
    m.add(sleeve(r, SHOULDER_L, [0.03, 0.59, -0.175], [0.115, 0.575, -0.09], 1.9));
    m.add(placeHand(r, { at: [0.115, 0.575, -0.09], a: [0.3, 0, 1], b: [0, -1, 0], left: true, pose: 'open' }));
    m.add(book(0.07, 0.024, 0.1), matMul(matTranslate(0.142, 0.598, -0.07), matRotY(0.25), matRotZ(0.3)));
  } else if (kind === 'cross') {
    // a tall staff with a cross at its head in the right fist; the left hand on the breast; young, shaven
    m = bodyOf(r, 2.7, { beard: 0, hair: 'tonsure' }, -0.05, 0.12);
    const wr: V3 = [0.1, 0.655, 0.21];
    m.add(sleeve(r, SHOULDER_R, [0.045, 0.6, 0.2], wr, 0.9));
    const f = fist(wr, [0, -1, 0], [0, 0, 1], false);
    m.add(placeHand(r, f.h));
    m.add(staffCross(r, f.grip[0], f.grip[2]));
    m.add(sleeve(r, SHOULDER_L, [0.055, 0.6, -0.165], [0.105, 0.68, -0.075], 2.2));
    m.add(placeHand(r, { at: [0.105, 0.68, -0.075], a: [0.15, 0.3, 1], b: [1, 0, -0.1], left: true, pose: 'flat' }));
  } else if (kind === 'bishop') {
    // a bishop preaching: the right arm out over the square, the crozier in the left fist; the mitre; bearded
    m = bodyOf(r, 0.6, { beard: 0.26, hair: 'short', curlyBeard: true }, -0.3, 0.12, true);
    m.add(sleeve(r, SHOULDER_R, [0.075, 0.715, 0.25], [0.162, 0.765, 0.328], 0.2));
    m.add(placeHand(r, { at: [0.162, 0.765, 0.328], a: [0.62, 0.12, 0.78], b: [0.05, 1, -0.1], left: false, pose: 'open' }));
    const wr: V3 = [0.095, 0.55, -0.2];
    m.add(sleeve(r, SHOULDER_L, [0.03, 0.585, -0.19], wr, 1.4));
    const f = fist(wr, [0, 1, 0], [0, 0, -1], true);
    m.add(placeHand(r, f.h));
    m.add(crozier(r, f.grip[0], f.grip[2]));
  } else {
    // a martyr: the palm raised in the right fist, a book held upright against the breast in the left; shaven
    m = bodyOf(r, 3.4, { beard: 0, hair: 'curls' }, -0.15, 0.1);
    const wr: V3 = [0.112, 0.69, 0.18], s = unit([0.12, 1, 0.32]);
    m.add(sleeve(r, SHOULDER_R, [0.05, 0.6, 0.198], wr, 2.6));
    const f = fist(wr, mul(s, -1), [0, 0, 1], false);
    m.add(placeHand(r, f.h));
    m.add(palmFrond(r, sub(f.grip, mul(s, 0.03)), s, [0, 0, 1], 0.36));
    m.add(sleeve(r, SHOULDER_L, [0.03, 0.6, -0.17], [0.11, 0.62, -0.085], 0.7));
    m.add(placeHand(r, { at: [0.11, 0.62, -0.085], a: [0.35, 0, 1], b: [0, -1, 0], left: true, pose: 'open' }));
    m.add(book(0.03, 0.115, 0.085), matMul(matTranslate(0.138, 0.68, -0.05), matRotY(-0.3), matRotZ(-0.12)));
  }
  return m;
}

/** One figure: `stance` 0 to STANCES - 1, made at `detail`. One unit high to the crown (a mitre or a cross stands a
 *  little over that), facing +x, standing on y = 0. */
export function figure(stance: number, detail: Detail = 'saint'): Mesh {
  // (made once: the colonnade and the corridors share the saints; callers copy or read, never change, what they get)
  const key = `${stance}.${detail}`;
  let m = MADE.get(key);
  if (!m) {
    m = kindOf(KINDS[stance % KINDS.length], RES[detail]);
    if (stance >= KINDS.length) m.mirrorZ();
    MADE.set(key, m);
  }
  return m;
}
const MADE = new Map<string, Mesh>();

/** St Peter (De Fabris): two keys hanging from his right fist before his breast, the scroll in his left hand at his
 *  side; short curled hair and a short curled beard, looking down at the square. One unit high, as `figure`. */
export function peter(detail: Detail = 'close'): Mesh {
  const r = RES[detail];
  const m = bodyOf(r, 4.1, { beard: 0.2, hair: 'curls', curlyBeard: true }, -0.06, 0.16);
  const wr: V3 = [0.125, 0.645, 0.11];
  m.add(sleeve(r, SHOULDER_R, [0.06, 0.6, 0.19], wr, 0.3));
  const k = fist(wr, unit([0.7, 0, 0.6]), [0, 1, 0], false);
  m.add(placeHand(r, k.h));
  // the keys: their bows in the fist, the shafts falling forward and down, the bits turned out; one a little behind
  const down = unit([0.35, -1, 0.05]);
  for (const [dz, fan] of [[0.008, 0.12], [-0.008, -0.1]] as [number, number][]) {
    const o = add(k.grip, [0, 0, dz]), d = unit(add(down, [0, 0, fan]));
    const key = new Mesh();
    key.add(tube(Array.from({ length: r.fine ? 10 : 6 }, (_, q) => { const a = (q / (r.fine ? 10 : 6)) * TAU; return [0.02 * Math.cos(a), 0.022 * Math.sin(a) + 0.01, 0] as V3; }), () => 0.0045, 6, [0, 0, 1], { loop: true, crease: 70 }));
    key.add(tube([[0, -0.012, 0], [0, -0.07, 0], [0, -0.135, 0]], (q) => [0.0062, 0.0058, 0.0055][q], 7, [1, 0, 0], { crease: 70 }));
    key.add(box(0.004, -0.135, -0.004, 0.034, -0.1, 0.004));
    key.add(box(0.012, -0.124, -0.0045, 0.022, -0.111, 0.0045));
    const side = across(d), fwd = cross(side, d);
    m.add(key, matBasis(fwd, mul(d, -1), side, o));
  }
  // the scroll in the left hand, rolled, its end unrolled and hanging
  const wl: V3 = [0.075, 0.48, -0.168];
  m.add(sleeve(r, SHOULDER_L, [0.02, 0.585, -0.182], wl, 1.7));
  const sc = unit([1, -0.12, 0.08]), f = fist(wl, sc, [0, 0, -1], true);
  m.add(placeHand(r, f.h));
  const roll = lathe([[0.017, -0.075], [0.019, -0.07], [0.018, 0.07], [0.017, 0.075]], { segments: r.fine ? 12 : 6, crease: 60 });
  const ax = across(sc);
  m.add(roll, matBasis(ax, sc, cross(ax, sc), f.grip));
  // (the sheet comes off the roll's underside along its forward half, the width of the roll's length there)
  const sheet: V3[][] = [];
  for (let q = 0; q <= 6; q++) {
    const t = q / 6, p = add(f.grip, [0.012 * Math.sin(t * 3), -0.017 - 0.09 * t, 0]);
    sheet.push([add(p, mul(sc, 0.018)), add(p, mul(sc, 0.072))]);
  }
  m.add(skin(sheet, { crease: 80 }).backed(0.002));
  return m;
}

/** St Paul (Tadolini): the sword's hilt in his right fist at his hip, its blade (2.29 m of his 5.55) falling to the
 *  plinth beside his right foot, the book held to his breast in his left; a long beard, the crown of his head bald,
 *  the brow heavy. One unit high, as `figure`. */
export function paul(detail: Detail = 'close'): Mesh {
  const r = RES[detail];
  const m = bodyOf(r, 5.2, { beard: 0.42, hair: 'bald', brow: 1 }, 0.04, 0.12);
  const wr: V3 = [0.1, 0.5, 0.17];
  m.add(sleeve(r, SHOULDER_R, [0.04, 0.585, 0.198], wr, 2.1));
  const s = unit([0.12, -1, 0.04]), f = fist(wr, s, [0.15, 0, 1], false);
  m.add(placeHand(r, f.h));
  // the sword: pommel and grip above the guard, the blade flat to the square, a diamond in section
  const w = across(s), t = cross(s, w), L = 2.29 / 5.55;
  const at = (k: number) => add(f.grip, mul(s, k));
  m.add(ball(0.013, 0, 8, 5), matTranslate(...at(-0.042)));
  m.add(tube([at(-0.032), at(0.0), at(0.03)], (q) => [0.0075, 0.0085, 0.0075][q], 6, w, { crease: 70 }));
  m.add(box(-0.006, -0.05, -0.006, 0.006, 0.05, 0.006), matBasis(s, w, t, at(0.036)));
  const blade: V3[][] = [];
  const y0 = 0.042, y1 = L - 0.045;
  for (let q = 0; q <= 6; q++) {
    const k = q / 6, c = at(y0 + (y1 - y0) * k), half = lerp(0.014, 0.0025, k ** 1.6) * (q === 6 ? 0.2 : 1), th = 0.0035 * (1 - 0.6 * k);
    blade.push([add(c, mul(w, half)), add(c, mul(t, th)), add(c, mul(w, -half)), add(c, mul(t, -th)), add(c, mul(w, half))]);
  }
  m.add(awayFrom(skin(blade, { crease: 40 }), at((y0 + y1) / 2)));
  // the book against his breast, his left hand under it
  m.add(sleeve(r, SHOULDER_L, [0.035, 0.6, -0.175], [0.118, 0.635, -0.075], 0.8));
  m.add(placeHand(r, { at: [0.118, 0.635, -0.075], a: [0.35, 0.05, 1], b: [0, -1, 0], left: true, pose: 'open' }));
  m.add(book(0.034, 0.13, 0.095), matMul(matTranslate(0.142, 0.7, -0.04), matRotY(-0.25), matRotZ(-0.1)));
  return m;
}

// --- dealing them out ---------------------------------------------------------------------------------------------------

/** Which figure stands at the k-th place of a row, among `among`: a hash, so neighbours differ and nothing repeats in
 *  step. */
export const stanceAt = (k: number, among?: readonly number[]): number => {
  const h = Math.sin(k * 127.1 + 311.7) * 43758.5453, f = h - Math.floor(h);
  return among ? among[Math.floor(f * among.length) % among.length] : Math.floor(f * STANCES) % STANCES;
};

/** Figures set down by matrices (each already scaled to its figure's height), dealt among the stances: one list of
 *  matrices per stance. `fixed` gives chosen places their stance; `among` limits the rest. */
export function dealt(matrices: number[][], fixed: Record<number, number> = {}, among?: readonly number[]): Float32Array[] {
  const lists: number[][] = Array.from({ length: STANCES }, () => []);
  matrices.forEach((mat, k) => lists[fixed[k] ?? stanceAt(k, among)].push(...mat));
  return lists.map((l) => new Float32Array(l));
}

// --- the carving's own shelter -------------------------------------------------------------------------------------------

/** Adds to a figure part's shelter (Part.soot, reckoned by occlusion.ts in a grid of about 12 cm, which is coarser than
 *  a fold) the carving's own hollows: at each place of the surface, how far its neighbours stand in front of it, over
 *  the length of its edges (a fold's hollow, the underside of the mantle's lip, the sockets, between the fingers: the
 *  places the grime gathers and the rain does not wash). Call it after the shelter is reckoned. */
export function carveShelter(p: Part): void {
  const P = p.positions, N = p.normals, I = p.indices, nv = P.length / 3;
  const ids = new Map<string, number>(), id = new Int32Array(nv);
  for (let v = 0; v < nv; v++) {
    const key = `${Math.round(P[3 * v] * 2e4)},${Math.round(P[3 * v + 1] * 2e4)},${Math.round(P[3 * v + 2] * 2e4)}`;
    let g = ids.get(key);
    if (g === undefined) ids.set(key, (g = ids.size));
    id[v] = g;
  }
  const G = ids.size, pos = new Float64Array(G * 3), nrm = new Float64Array(G * 3), sum = new Float64Array(G * 3), cnt = new Float64Array(G), edge = new Float64Array(G);
  for (let v = 0; v < nv; v++) for (let e = 0; e < 3; e++) { pos[id[v] * 3 + e] = P[v * 3 + e]; nrm[id[v] * 3 + e] += N[v * 3 + e]; }
  for (let k = 0; k < I.length; k += 3) for (let e = 0; e < 3; e++) {
    const a = id[I[k + e]], b = id[I[k + ((e + 1) % 3)]];
    if (a === b) continue;
    const dx = pos[b * 3] - pos[a * 3], dy = pos[b * 3 + 1] - pos[a * 3 + 1], dz = pos[b * 3 + 2] - pos[a * 3 + 2], l = Math.hypot(dx, dy, dz);
    sum[a * 3] += dx; sum[a * 3 + 1] += dy; sum[a * 3 + 2] += dz; cnt[a]++; edge[a] += l;
    sum[b * 3] -= dx; sum[b * 3 + 1] -= dy; sum[b * 3 + 2] -= dz; cnt[b]++; edge[b] += l;
  }
  const raw = new Float32Array(G), hollow = new Float32Array(G), nb = new Float64Array(G), nn = new Float64Array(G);
  for (let g = 0; g < G; g++) {
    if (!cnt[g]) continue;
    const nl = Math.hypot(nrm[g * 3], nrm[g * 3 + 1], nrm[g * 3 + 2]) || 1;
    const lift = (sum[g * 3] * nrm[g * 3] + sum[g * 3 + 1] * nrm[g * 3 + 1] + sum[g * 3 + 2] * nrm[g * 3 + 2]) / nl / cnt[g];
    raw[g] = ss(0.03, 0.25, lift / (edge[g] / cnt[g]));
  }
  // (once smoothed over the neighbours: one vertex's number alone is a spot, not a hollow)
  for (let k = 0; k < I.length; k += 3) for (let e = 0; e < 3; e++) {
    const a = id[I[k + e]], b = id[I[k + ((e + 1) % 3)]];
    nb[a] += raw[b]; nn[a]++; nb[b] += raw[a]; nn[b]++;
  }
  for (let g = 0; g < G; g++) hollow[g] = nn[g] ? (0.5 * raw[g] + (0.5 * nb[g]) / nn[g]) * 0.9 : 0;
  // the drapery says its own (figures.ts drapery: v = -1 - hollow), finer than its facets
  const uv = p.uvs, soot = p.soot ?? new Float32Array(nv);
  for (let v = 0; v < nv; v++) {
    const own = uv && uv[v * 2 + 1] <= -1 ? Math.min(1, -1 - uv[v * 2 + 1]) * 0.85 : -1;
    const h = own >= 0 ? own : hollow[id[v]];
    soot[v] = 1 - (1 - soot[v] * (own >= 0 ? 0.7 : 1)) * (1 - h);
  }
  p.soot = soot;
}
