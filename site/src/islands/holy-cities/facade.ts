// Maderno's façade of St Peter's (1607 to 1614), as it is seen from the island's orbit: the giant order of eight
// columns and its pilasters, the pediment over the middle four, the five entrances and the two gates at the ends,
// the mezzanine, the loggia's nine windows on their balconies, the attic and its windows, the balustrade with the
// thirteen figures and the two clocks, and the terrace and roof behind. Plain buffers (types.ts), no renderer;
// built in the basilica's own frame (basilica-kit.ts SETB: x east of the dome's axis, y above the floor, z south).
//
// DRAWN FROM WHAT
//  - The Vatican's figures (published.ts FACADE): 116 m wide and 45.5 m to the top of the balustrade; eight columns
//    27.48 m high and 2.77 m across; the pediment 30 m long and 7.5 m high; thirteen figures 5.65 m (the Redeemer
//    6 m); five entrances; the loggia's balconies.
//  - Where the columns and the figures stand along it: OpenStreetMap's eight column dots and thirteen statue points
//    (data/plan.json), made symmetrical about the basilica's axis: columns 5.41, 12.39, 16.86 and 27.08 m either
//    side (the second corrected to 12.95 in round three); figures over them and at 38.7 and 55.4 m, over the pilasters.
//  - What each bay holds, read off Jack's frame DSC_6834 (the lower order from the square on Palm Sunday, the
//    middle door to the south gate): the middle door square-headed between its own small columns, about 4.9 m
//    wide and 10.7 m to its head; the doors beside it round-headed and lower, a relief panel over each; a band at
//    about 11.6 m that runs between the giant columns; square mezzanine windows at about 13.6 to 15.6 m; the
//    loggia's windows round-headed, their balconies' floors at about 17.2 m and their heads just under the
//    capitals, each under a curved or a pointed pediment in turn; the bay between the last column and the first
//    pilaster with a niche in a pedimented frame below and a blind round-headed niche above; the tall round arch
//    at the end, 6.2 m wide and 12.5 m to its crown. Measured on the frame against the column's 27.48 m, by eye
//    and without a fitted camera: good to about a metre.
//  - The figures from behind and the two clocks: DSC_7159. The Redeemer's cross stands at his left hand.
//  - The outer doors (22 m either side) are hidden in his frame by the altar's canopy: square-headed between
//    columns, as the Vatican's "five entrances" are usually drawn. Not from his photograph.
//
// ESTIMATED (not from a source)
//  - every opening's exact size and level beyond the reading above; the pilasters' places beyond the columns
//    (38.7 and 55.4 m since round three, under the figures); how far the middle four columns and their wall stand forward (0.9 m);
//  - the entablature's and the attic's mouldings within their heights (basilica-order.ts LEVELS); the attic's
//    windows and the strips over each support; the pediment's cornice (1.15 m) and that its field lies in the
//    frieze's plane; Paul V's arms as a blocked shield under a tiara;
//  - the balustrade (balusters at 0.34 m), the pedestals, the clocks' surrounds (5.4 m wide, 8.6 m over the
//    terrace with their curved heads);
//  - the roof behind the attic: 11 m by 74 m, its ridge 3 m over its eaves; lead.
//  NOT BUILT here: the frieze's inscription is the stone's, not this geometry's (materials.ts INSCRIPTION: laid in
//  round three, V-cut into the material's normal in round six); the capitals' leaves are basilica-kit.ts's (round
//  three, b5). Not built at all: the reliefs, the arms' carving, the doors' bronze, the Navicella's portico behind the
//  entrances (the openings are dark, 3.5 m deep).

import { FACADE } from './published';
import { Mesh, awayFrom, ball, box, lathe, matMul, matScale, matTranslate, polygon, prism, sweepPlan, type Mat4, type P2 } from './geom';
import { Run, ribbon, sheet, smallColumn, type Hole } from './basilica-kit';
import { ENTABLATURE, LEVELS as L, PLINTH, atticCornice, bays } from './basilica-order';

const RAD = Math.PI / 180;
/** The façade's wall, metres east of the dome's axis; the middle part stands `FWD` further forward. */
/** HALF: the published width, 114.69 m (round three; FACADE.width's 116 is the rounded figure). */
export const F = 135.6, FWD = 0.9, MID = 14.6, HALF = 114.69 / 2, BACK = 118.5;
/** The second column 12.95 m out (round three: the fitted camera reads 12.94 to 13.04, the rectified elevation 12.9;
 *  OpenStreetMap's dot made 12.39). */
const COLUMNS = [5.41, 12.95, 16.86, 27.08];
const FIGURES = [0, 5.41, 12.95, 16.86, 27.08, 38.7, 55.4];
/** The pilasters (round three): under the two outer figures, where OpenStreetMap's statue points put them (38.7 and
 *  55.4 m), with the gate's bay between them centred at 47.05 m (the rectified elevation read 47; the fitted camera
 *  48.5 and 40.4 for the pilaster, a metre or two either way so far out). Was 35.5, 50.3 and 56.3 with the gate at
 *  42.9: the outer bays 3 to 5 m too narrow. */
const PILASTERS = [38.7, 55.4];
/** (Round three, b5) The pilasters at the outer bays stand on piers 1.55 m deep, their faces 2.0 m out from the wall,
 *  about where the columns' fronts are: in DSC_6834 with b2's fitted camera their capitals' astragals and abaci read
 *  at 2.0 to 2.5 m out (rows 757 to 760 and 490 to 500 at full resolution against 800 and 561 for a pilaster on the
 *  wall), and the gate bay's balcony and window agree within a metre. On the wall they sat about 30 px (of 2000) low
 *  in the last frame, under an architrave that stood 1.5 m in front of them. */
const PIER = 1.55;
const GATE = (PILASTERS[0] + PILASTERS[1]) / 2;
const CLOCK = 47.9;
/** The entablature where it rides over the columns. */
const FRONT_ENT: P2[] = [[0, L.order], [1.95, L.order], [1.95, 28.3], [2.0, 28.3], [2.0, 29.3], [2.05, 29.3], [2.05, 31.2], [2.2, 31.2], [2.4, 31.5], [2.4, 31.75], [3.3, 32.3], [3.5, 32.9], [3.5, L.entablature], [0, L.atticFoot]];
/** Levels of the storeys behind the order, metres above the floor. */
const Y = { band: 11.6, mezz: [13.6, 15.6] as [number, number], balcony: 17.2, rail: 18.45, attic: [36.4, 40.6] as [number, number], parapet: 44.3, railFoot: 45.24 };

interface Bay {
  /** metres from the axis */
  v: number;
  /** the ground storey: a square-headed door between its own columns, a round-headed door, a niche in a pedimented
   *  frame, or the tall gate at the end; half its width and its head or crown */
  low: { kind: 'door' | 'arch' | 'niche' | 'gate'; half: number; top: number };
  /** half the mezzanine window's width; 0 for none */
  mezz: number;
  /** the loggia: a round-headed window on its balcony, or a blind niche; half its width, its crown, and whether
   *  the pediment over it is curved */
  win: { half: number; crown: number; blind?: boolean; curved: boolean };
  /** half the attic window's width; 0 where the pediment stands in front */
  attic: number;
}
const BAYS: Bay[] = [
  { v: 0, low: { kind: 'door', half: 2.45, top: 10.7 }, mezz: 0, win: { half: 1.65, crown: 24.2, curved: true }, attic: 0 },
  { v: 8.9, low: { kind: 'arch', half: 1.7, top: 7.9 }, mezz: 1.4, win: { half: 1.3, crown: 24.0, curved: false }, attic: 0 },
  { v: 21.97, low: { kind: 'door', half: 2.25, top: 10.2 }, mezz: 1.4, win: { half: 1.5, crown: 24.1, curved: true }, attic: 1.35 },
  { v: (27.08 + 38.7) / 2, low: { kind: 'niche', half: 1.0, top: 7.8 }, mezz: 0, win: { half: 1.1, crown: 22.4, blind: true, curved: false }, attic: 1.1 },
  { v: GATE, low: { kind: 'gate', half: 3.1, top: 12.5 }, mezz: 0, win: { half: 1.45, crown: 24.0, curved: true }, attic: 1.35 },
];

/** The wall's face at v. */
const plane = (v: number) => (Math.abs(v) < MID ? F + FWD : F);
/** A flat piece drawn on the front (metres south of the axis, metres above the floor), standing from `back` to
 *  `out` proud of the wall at v. */
const proud = (poly: P2[], v: number, back: number, out: number): Mesh => prism(poly, [plane(v), 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], back, out);
/** A block on the wall from v0 to v1 and y0 to y1, `out` proud of it. */
const block = (v0: number, v1: number, y0: number, y1: number, out: number, back = 0): Mesh => box(plane((v0 + v1) / 2) + back, y0, Math.min(v0, v1), plane((v0 + v1) / 2) + out, y1, Math.max(v0, v1), back === 0 ? ['x-'] : []);
/** Points round a circle about (c, y): degrees from the south side over the top. */
function arc(c: number, y: number, r: number, a0: number, a1: number, n = 8): P2[] {
  const out: P2[] = [];
  for (let k = 0; k <= n; k++) { const a = (a0 + ((a1 - a0) * k) / n) * RAD; out.push([c + r * Math.cos(a), y + r * Math.sin(a)]); }
  return out;
}
/** The stone that makes a square hole round-headed: the two corners over the springing, as deep as the opening. */
function roundHead(m: Mesh, c: number, spring: number, r: number, depth: number): void {
  m.add(proud([...arc(c, spring, r, 0, 90), [c + r, spring + r]], c, -depth, 0));
  m.add(proud([...arc(c, spring, r, 90, 180), [c - r, spring + r]], c, -depth, 0));
}
/** A band round an arch and down its jambs to y0. */
function archivolt(m: Mesh, c: number, y0: number, spring: number, r: number, w: number, out: number): void {
  m.add(proud([...arc(c, spring, r + w, 0, 180, 12), ...arc(c, spring, r, 180, 0, 12)], c, 0, out));
  for (const s of [-1, 1]) m.add(block(c + s * r, c + s * (r + w), y0, spring, out));
  m.add(block(c - 0.3, c + 0.3, spring + r - 0.1, spring + r + w + 0.25, out + 0.12));
}
/** A raised frame round a square opening. */
function frame(m: Mesh, c: number, half: number, y0: number, y1: number, w: number, out: number): void {
  for (const s of [-1, 1]) m.add(block(c + s * half, c + s * (half + w), y0 - w, y1 + w, out));
  m.add(block(c - half, c + half, y1, y1 + w, out));
  m.add(block(c - half - w * 1.4, c + half + w * 1.4, y0 - w * 1.3, y0, out + 0.12));
}
/** A pediment on a line: pointed, or a segment of a circle. */
function pedimentOver(m: Mesh, c: number, y: number, a: number, h: number, curved: boolean, out: number): void {
  const poly: P2[] = [[c + a, y]];
  if (curved) {
    const R = (a * a + h * h) / (2 * h);
    for (let k = 1; k < 10; k++) { const x = a * (1 - k / 5); poly.push([c + x, y + h - R + Math.sqrt(R * R - x * x)]); }
  } else poly.push([c, y + h]);
  poly.push([c - a, y]);
  m.add(proud(poly, c, 0, out));
  m.add(block(c - a - 0.15, c + a + 0.15, y - 0.28, y, out + 0.15));
}

/** One bay's openings as holes of the order's storey and of the attic, along a run that starts at v0. */
function holesOf(b: Bay, c: number): { order: Hole[]; attic: Hole[] } {
  const order: Hole[] = [], attic: Hole[] = [];
  const lo = b.low;
  if (lo.kind === 'niche') order.push({ s0: c - lo.half, s1: c + lo.half, y0: 3, y1: lo.top, depth: 0.9, niche: true });
  // the gates at the ends open from the ramps' paving beside the platform (levels.ts), the doors from the floor
  else order.push({ s0: c - lo.half, s1: c + lo.half, y0: lo.kind === 'gate' ? L.ground : 0, y1: lo.top, depth: 3.5 });
  if (b.mezz) order.push({ s0: c - b.mezz, s1: c + b.mezz, y0: Y.mezz[0], y1: Y.mezz[1], depth: 0.6 });
  if (b.win.blind) order.push({ s0: c - b.win.half, s1: c + b.win.half, y0: 16.6, y1: b.win.crown, depth: 0.8, niche: true });
  else order.push({ s0: c - b.win.half, s1: c + b.win.half, y0: Y.balcony + 0.15, y1: b.win.crown, depth: 0.7 });
  if (b.attic) attic.push({ s0: c - b.attic, s1: c + b.attic, y0: Y.attic[0], y1: Y.attic[1], depth: 0.6 });
  return { order, attic };
}

/** What one bay carries on the wall round its openings; balusters are set down into `bal`. */
function dress(b: Bay, c: number, stone: Mesh, bal: Mat4[]): void {
  const lo = b.low, w = b.win;
  if (lo.kind === 'door') {
    // its own two columns, the lintel they carry and the cornice over it
    const d = 0.85, hc = lo.top - 0.1;
    for (const s of [-1, 1]) stone.add(smallColumn(d, hc), matTranslate(plane(c) + 0.6, 0, c + s * (lo.half + 0.62)));
    stone.add(block(c - lo.half - 1.25, c + lo.half + 1.25, hc, Y.band - 0.25, 1.15));
    stone.add(block(c - lo.half - 1.45, c + lo.half + 1.45, Y.band - 0.25, Y.band + 0.2, 1.4));
    if (b.v === 0) frame(stone, c, 2.5, 12.7, 16.2, 0.3, 0.2);
  } else if (lo.kind === 'arch' || lo.kind === 'gate') {
    const r = lo.half, spring = lo.top - r, band = lo.kind === 'gate' ? 0.55 : 0.4;
    roundHead(stone, c, spring, r, 3.5);
    archivolt(stone, c, lo.kind === 'gate' ? L.ground : 0, spring, r, band, 0.22);
    for (const s of [-1, 1]) stone.add(block(c + s * (r - 0.05), c + s * (r + band + 0.15), spring - 0.35, spring, 0.34));
    // the relief panel over a door
    if (lo.kind === 'arch') frame(stone, c, 1.75, 9.1, 10.9, 0.22, 0.16);
  } else {
    // a niche in a frame of two small pilasters under a pointed pediment
    const r = lo.half, spring = lo.top - r;
    roundHead(stone, c, spring, r, 0.9);
    for (const s of [-1, 1]) stone.add(block(c + s * (r + 0.15), c + s * (r + 0.7), 2.2, 8.9, 0.3));
    stone.add(block(c - r - 0.95, c + r + 0.95, 1.6, 2.2, 0.45));
    stone.add(block(c - r - 0.85, c + r + 0.85, 8.9, 9.4, 0.4));
    pedimentOver(stone, c, 9.4, r + 0.95, 1.25, false, 0.5);
  }
  if (b.mezz) frame(stone, c, b.mezz, Y.mezz[0], Y.mezz[1], 0.26, 0.16);
  // the loggia: the window's round head, its two small pilasters and their pediment; the balcony
  const spring = w.crown - w.half, top = w.crown + 0.75;
  roundHead(stone, c, spring, w.half, w.blind ? 0.8 : 0.7);
  for (const s of [-1, 1]) stone.add(block(c + s * (w.half + 0.1), c + s * (w.half + 0.55), w.blind ? 16.4 : Y.balcony, top - 0.4, 0.24));
  stone.add(block(c - w.half - 0.7, c + w.half + 0.7, top - 0.4, top, 0.3));
  pedimentOver(stone, c, top, w.half + 0.85, 1.45, w.curved, 0.42);
  if (w.blind) stone.add(block(c - w.half - 0.6, c + w.half + 0.6, 15.9, 16.4, 0.4));
  else {
    const half = w.half + (b.v === 0 ? 1.6 : 0.95), out = 1.2;
    stone.add(block(c - half, c + half, Y.balcony - 0.4, Y.balcony, out));
    for (const s of [-1, 1]) for (const q of [0.25, 0.75]) stone.add(block(c + s * half * q - 0.22, c + s * half * q + 0.22, Y.balcony - 1.15, Y.balcony - 0.4, out * 0.72));
    // the rail and its corner posts, and the balusters under it along the front and the two returns
    const x0 = plane(c), xf = x0 + out - 0.12, h = Y.rail - 0.18 - Y.balcony;
    stone.add(box(xf - 0.12, Y.rail - 0.18, c - half, xf + 0.12, Y.rail, c + half));
    for (const s of [-1, 1]) {
      stone.add(box(x0, Y.rail - 0.18, c + s * half - 0.12, xf, Y.rail, c + s * half + 0.12));
      stone.add(box(xf - 0.16, Y.balcony, c + s * (half - 0.04) - 0.16, xf + 0.16, Y.rail + 0.06, c + s * (half - 0.04) + 0.16));
      for (let x = x0 + 0.3; x < xf - 0.3; x += 0.32) bal.push(matMul(matTranslate(x, Y.balcony, c + s * half), matScale(0.82, h, 0.82)));
    }
    const n = Math.max(2, Math.round((2 * half - 0.5) / 0.32));
    for (let q = 0; q < n; q++) bal.push(matMul(matTranslate(xf, Y.balcony, c - half + 0.25 + ((2 * half - 0.5) * (q + 0.5)) / n), matScale(0.82, h, 0.82)));
  }
  // the attic's window: an eared frame and a small cornice over it
  if (b.attic) {
    frame(stone, c, b.attic, Y.attic[0], Y.attic[1], 0.28, 0.16);
    stone.add(block(c - b.attic - 0.6, c + b.attic + 0.6, Y.attic[1] + 0.3, Y.attic[1] + 0.6, 0.4));
  }
}

/** The pediment over the middle four columns: its raking cornice in two steps, the field set back in the frieze's
 *  plane, and Paul V's arms on it as a blocked shield under the tiara. */
function pediment(stone: Mesh): void {
  const a = FACADE.pediment.length / 2, h = FACADE.pediment.height, y = L.entablature;
  const slope = Math.atan2(h, a);
  const chevron = (t0: number, t1: number): P2[] => {
    const o = (t: number): P2[] => [[-(a - t / Math.sin(slope)), y], [0, y + h - t / Math.cos(slope)], [a - t / Math.sin(slope), y]];
    return [...o(t0), ...o(t1).reverse()];
  };
  stone.add(proud(chevron(0, 0.6), 0, 0, 3.5));
  stone.add(proud(chevron(0.55, 1.15), 0, 0, 2.75));
  const t = 1.1;
  // (the field as a fan about its middle, so that its shelter lies along its edges and not over the whole of it)
  const field: P2[] = [];
  const corners: P2[] = [[-(a - t / Math.sin(slope)), y], [a - t / Math.sin(slope), y], [0, y + h - t / Math.cos(slope)]];
  corners.forEach((p, k) => { const q = corners[(k + 1) % 3]; for (let e = 0; e < 6; e++) field.push([p[0] + ((q[0] - p[0]) * e) / 6, p[1] + ((q[1] - p[1]) * e) / 6]); });
  const mid: P2 = [0, y + (h - t / Math.cos(slope)) * 0.36], inner = field.map(([p, q]) => [mid[0] + (p - mid[0]) * 0.6, mid[1] + (q - mid[1]) * 0.6] as P2);
  const fan = new Mesh(), at = (p: P2) => fan.vert([plane(0) + 2.05, p[1], p[0]], [1, 0, 0], p[0], p[1]);
  const ring0 = field.map(at), ring1 = inner.map(at), hub = at(mid);
  for (let k = 0; k < field.length; k++) {
    const k1 = (k + 1) % field.length;
    fan.quad(ring0[k], ring0[k1], ring1[k1], ring1[k]);
    fan.tri(ring1[k], ring1[k1], hub);
  }
  stone.add(fan.finish());
  // the arms: the shield, the tiara over it and the two keys' bows either side
  const cy = y + 0.75;
  const half: P2[] = [[0, 0], [1.05, 0.25], [1.75, 1.1], [1.9, 2.2], [1.6, 3.1], [1.95, 3.6], [1.2, 3.95], [0.55, 3.7]];
  stone.add(proud([...half.map(([p, q]) => [p, cy + q] as P2), ...half.slice(1).reverse().map(([p, q]) => [-p, cy + q] as P2)], 0, 2.0, 2.55));
  stone.add(lathe([[0.62, 0], [0.7, 0.3], [0.6, 0.75], [0.36, 1.1], [0.1, 1.3], [0.02, 1.45]], { segments: 10, crease: 40 }), matMul(matTranslate(plane(0) + 2.25, cy + 3.75, 0), matScale(0.7, 1, 1)));
}

/** A clock at one end: its surround on the balustrade with the scrolls at its sides, the curved head, the tiara,
 *  and the dial. */
function clock(v: number, stone: Mesh, dark: Mesh): void {
  const T = L.terrace, x0 = F - 1.9, x1 = F + 0.5, w = 2.7, top = 50.3;
  stone.add(box(x0, T + 0.05, v - w, x1, top, v + w, ['y-']));
  for (const s of [-1, 1]) {
    const scroll: P2[] = [[w, 0], [w + 1.5, 0], [w + 1.35, 0.9], [w + 0.7, 1.6], [w + 0.5, 2.9], [w + 0.2, 4.4], [w, 4.6]];
    stone.add(prism(scroll.map(([p, q]) => [v + s * p, T + 0.05 + q] as P2), [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], x0 + 0.5, x1 - 0.25, { back: true }));
  }
  stone.add(box(x0 - 0.1, top, v - w - 0.3, x1 + 0.35, top + 0.45, v + w + 0.3));
  const head: P2[] = [[v + w + 0.1, top + 0.45]];
  const a = w + 0.1, h = 1.75, R = (a * a + h * h) / (2 * h);
  for (let k = 1; k < 12; k++) { const x = a * (1 - k / 6); head.push([v + x, top + 0.45 + h - R + Math.sqrt(R * R - x * x)]); }
  head.push([v - a, top + 0.45]);
  stone.add(prism(head, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], x0, x1 + 0.2, { back: true }));
  stone.add(lathe([[0.7, 0], [0.78, 0.35], [0.66, 0.9], [0.4, 1.3], [0.12, 1.55], [0.02, 1.75]], { segments: 10, crease: 40 }), matTranslate((x0 + x1) / 2, top + 0.45 + h - 0.1, v));
  stone.add(ball(0.2, 0, 6, 4), matTranslate((x0 + x1) / 2, top + 0.45 + h + 1.8, v));
  // the dial in its ring
  const cy = 47.25;
  stone.add(prism([...arc(v, cy, 2.3, 0, 360, 28).slice(0, -1)], [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], x1, x1 + 0.16));
  dark.add(polygon(arc(v, cy, 1.95, 0, 360, 28).slice(0, -1).map(([p, q]) => [p - v, q - cy] as P2), [x1 + 0.18, cy, v], [0, 0, 1], [0, 1, 0], true));
}

export interface FacadeSetting { pil: Mat4[]; col: Mat4[]; fig: Mat4[]; bal: Mat4[] }

/** The façade and the block behind it. Stone, openings, the terrace's tiles and the roof's lead are added to the
 *  four meshes; where the pilasters, the columns, the figures and the balusters stand comes back as matrices in
 *  the basilica's frame. The first figure is the Redeemer. */
export function facade(stone: Mesh, dark: Mesh, tile: Mesh, lead: Mesh): FacadeSetting {
  const pts: P2[] = [[BACK, -38], [BACK, -HALF], [F, -HALF], [F, -MID], [F + FWD, -MID], [F + FWD, MID], [F, MID], [F, HALF], [BACK, HALF], [BACK, 38]];
  const runs = pts.slice(1).map((p, k) => new Run([pts[k], p]));
  const pil: Mat4[] = [], bal: Mat4[] = [];
  runs.forEach((run, k) => {
    let order: Hole[] = [], attic: Hole[] = [];
    if (k === 2 || k === 4 || k === 6) {
      const v0 = run.line[0][1];
      for (const b of BAYS) for (const s of b.v ? [-1, 1] : [1]) {
        const c = s * b.v - v0;
        if (c < 1 || c > run.L - 1) continue;
        const h = holesOf(b, c);
        order.push(...h.order);
        attic.push(...h.attic);
        dress(b, s * b.v, stone, bal);
      }
      if (k !== 4) for (const v of PILASTERS) {
        const w = k === 2 ? -v : v;
        pil.push(run.stand(w - v0, 0, -PIER));
        stone.add(block(w - FACADE.column.diameter / 2 - 0.15, w + FACADE.column.diameter / 2 + 0.15, L.ground - 0.6, L.order, PIER));
      }
    } else if (k !== 3 && k !== 5) {
      const b = bays(run);
      order = b.order; attic = b.attic;
      for (const s of b.pil) pil.push(run.stand(s));
    }
    // the front comes down to the ramps' paving where it stands beside the platform (levels.ts)
    ribbon(run, k === 2 || k === 4 || k === 6 ? L.ground - 0.6 : 0, L.order, order, stone, dark);
    ribbon(run, L.atticFoot, L.atticCornice, attic, stone, dark);
  });
  const inside: [number, number, number] = [127, 30, 0];
  // the band of the doors' own order, between the giant supports (the gates at the ends rise through it)
  const supports = [...COLUMNS, ...PILASTERS].flatMap((v) => [-v, v]).sort((p, q) => p - q);
  for (let q = 0; q + 1 < supports.length; q++) {
    const v0 = supports[q] + 1.5, v1 = supports[q + 1] - 1.5, c = (v0 + v1) / 2;
    if (v1 - v0 < 1 || (v0 < -MID && v1 > -MID) || (v0 < MID && v1 > MID) || Math.abs(Math.abs(c) - GATE) < 2 || BAYS.some((b) => b.low.kind === 'door' && Math.abs(Math.abs(c) - b.v) < 1)) continue;
    stone.add(block(v0, v1, Y.band - 0.2, Y.band + 0.2, 0.3));
  }
  // the mouldings: the deep entablature across the front and a little way round each corner, the body's elsewhere
  // (b5: swept along the wall's own line, every moulding's step lay its own projection beyond the wall's step, the
  // frieze's 2.05 m and the cornice's 3.5 m north and south of it: in the last frame the forward cornice's corner hid
  // the recessed frieze's first letters, and the step stood about 70 px (of 2000) right of his. The line is drawn in
  // by the frieze's projection, so that the frieze steps where the wall does, as DSC_6834 has it.)
  const m0 = MID - FRONT_ENT[5][0];
  const front: P2[] = [[F - 2.5, -HALF], [F, -HALF], [F, -m0], [F + FWD, -m0], [F + FWD, m0], [F, m0], [F, HALF], [F - 2.5, HALF]];
  stone.add(awayFrom(sweepPlan(FRONT_ENT, front), inside));
  for (const s of [-1, 1]) {
    stone.add(sheet([[F - 2.5, L.order, s * HALF], [F - 2.5, L.order, s * (HALF + 3.5)], [F - 2.5, L.entablature, s * (HALF + 3.5)], [F - 2.5, L.entablature, s * HALF]], [-1, 0, 0]));
    const side: P2[] = s < 0 ? [[BACK, -38], [BACK, -HALF], [F - 2.5, -HALF]] : [[F - 2.5, HALF], [BACK, HALF], [BACK, 38]];
    stone.add(awayFrom(sweepPlan(ENTABLATURE, side), inside));
    stone.add(awayFrom(sweepPlan(PLINTH, s < 0 ? [[BACK, -38], [BACK, -HALF], [F, -HALF]] : [[F, HALF], [BACK, HALF], [BACK, 38]]), inside));
  }
  // the attic: a strip over every support, its cornice, the balustrade's foot and its rail
  for (const v of supports) if (Math.abs(v) > FACADE.pediment.length / 2 + 1.5) {
    stone.add(block(v - 1.2, v + 1.2, L.atticFoot + 0.5, L.atticCornice - 0.5, 0.28));
    stone.add(block(v - 1.35, v + 1.35, L.atticCornice - 0.5, L.atticCornice, 0.4));
    stone.add(block(v - 1.35, v + 1.35, L.atticFoot, L.atticFoot + 0.5, 0.4));
  }
  stone.add(awayFrom(sweepPlan(atticCornice(Y.parapet), pts), [127, 44, 0]));
  stone.add(awayFrom(sweepPlan([[-0.45, Y.railFoot], [0.2, Y.railFoot], [0.26, Y.railFoot + 0.08], [0.26, L.balustrade], [-0.51, L.balustrade], [-0.51, Y.railFoot + 0.08], [-0.45, Y.railFoot]], pts), [127, 43, 0]));
  pediment(stone);
  // the columns, and the figures on the balustrade with their pedestals; the Redeemer's cross at his left hand
  const col: Mat4[] = [], fig: Mat4[] = [];
  for (const v of COLUMNS) for (const s of [-1, 1]) col.push(matTranslate(F + 0.95 + (v < MID ? FWD : 0), 0, s * v));
  for (const v of FIGURES) for (const s of v ? [-1, 1] : [1]) {
    const u = F - 0.12 + (v < MID ? FWD : 0), h = v ? FACADE.statue : FACADE.redeemer;
    stone.add(box(u - 0.75, L.terrace + 0.05, s * v - 0.8, u + 0.75, 46.2, s * v + 0.8, ['y-']));
    stone.add(box(u - 0.85, 46.2, s * v - 0.9, u + 0.85, 46.4, s * v + 0.9));
    fig.push(matMul(matTranslate(u, 46.4, s * v), matScale(h)));
  }
  const cu = F + FWD - 0.02;
  stone.add(box(cu - 0.1, 46.4, -1.52, cu + 0.1, 52.6, -1.32, ['y-']));
  stone.add(box(cu - 0.1, 50.9, -2.3, cu + 0.1, 51.1, -0.54));
  // the balusters between the pedestals, all the way round the block
  const hb = Y.railFoot - Y.parapet;
  runs.forEach((run, k) => {
    const front = k === 2 || k === 4 || k === 6, v0 = run.line[0][1];
    const n = Math.floor(run.L / 0.34);
    for (let q = 0; q < n; q++) {
      const s = ((q + 0.5) * run.L) / n, v = front ? v0 + s : NaN;
      if (front && (FIGURES.some((f) => Math.abs(Math.abs(v) - f) < 0.95) || Math.abs(Math.abs(v) - CLOCK) < 3.1)) continue;
      bal.push(matMul(run.stand(s, Y.parapet, 0.125), matScale(1, hb, 1)));
    }
  });
  for (const s of [-1, 1]) clock(s * CLOCK, stone, dark);
  // the terrace behind the balustrade and the long hipped roof on it
  const T = L.terrace;
  tile.add(sheet([[BACK, T, -HALF], [F, T, -HALF], [F, T, HALF], [BACK, T, HALF]], [0, 1, 0]));
  tile.add(sheet([[F, T + 0.01, -MID], [F + FWD, T + 0.01, -MID], [F + FWD, T + 0.01, MID], [F, T + 0.01, MID]], [0, 1, 0]));
  const u0 = 121, u1 = 132, um = 126.5, w = 37, wr = 31.5, ye = T + 1.0, yr = T + 4.0;
  stone.add(box(u0, T - 0.1, -w, u1, ye, w, ['y-', 'y+']));
  lead.add(sheet([[u0, ye, -w], [u0, ye, w], [um, yr, wr], [um, yr, -wr]], [-1, 1, 0]));
  lead.add(sheet([[u1, ye, -w], [u1, ye, w], [um, yr, wr], [um, yr, -wr]], [1, 1, 0]));
  for (const s of [-1, 1]) lead.add(sheet([[u0, ye, s * w], [u1, ye, s * w], [um, yr, s * wr]], [0, 1, s]));
  return { pil, col, fig, bal };
}
