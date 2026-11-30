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
//    at the end. Measured on the frame against the column's 27.48 m, by eye and without a fitted camera: good to about a
//    metre. (Version 5, November 29, 2026: every level read again through the camera solved with the lens's bend, with
//    the order on its plinths (basilica-order.ts LEVELS); the numbers above are the old reading.)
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
//  three, b5). Built plain (the stone, November 24, 2026): the side doors' reliefs (an eagle and a festoon), the
//  shells in the heads of the loggia's second windows and the outer blind niches, the cherubs over the pediments,
//  the balconies' scrolled consoles, the eared mezzanine and attic frames. Not built at all: the arms' carving, the
//  doors' bronze, the Navicella's portico behind the entrances (the openings are dark, 3.5 m deep).

import { FACADE } from './published';
import { Mesh, add, awayFrom, ball, box, cross, dot, lathe, matMul, matRotX, matRotZ, matScale, matTranslate, mul, polygon, prism, skin, sweep, sweepPlan, type Frame, type Mat4, type P2, type V3 } from './geom';
import { Run, ribbon, sheet, smallColumn, type Hole } from './basilica-kit';
import { ENTABLATURE, LEVELS as L, PLINTH, atticCornice, bays } from './basilica-order';

const RAD = Math.PI / 180;
/** The façade's wall, metres east of the dome's axis; the middle part stands `FWD` further forward. */
/** HALF: the published width, 114.69 m (round three; FACADE.width's 116 is the rounded figure). */
export const F = 135.6, FWD = 0.9, MID = 14.6, HALF = 114.69 / 2, BACK = 118.5;
/** THE FRONT'S ENDS (version 6; DSC_6834, whose right side the model's end stood 104 px past). The front itself ends at END: in
 *  his frame the last pilaster's shaft is 52.5 to 55.3 m from the axis and its frieze 52.3 to 55.4, where the model had 54.0 to
 *  56.8 and 57.4 (the published 114.69 m is then over the cornice: twice 55.4 + 1.45 is 113.7). Behind it the body keeps its
 *  width (HALF) from SET back, so the corridors and the ramps meet it where they did; his frame has mouldings of it past the end.
 *  The gate's bay, from the pilaster at STEP out, stands `OUT` forward of the wall beside it (a tower's bay, as it was begun):
 *  his frame's frieze breaks forward 1.1 m over the pilaster at STEP from the south and only 0.4 m over the last one, its
 *  pilaster stands 0.35 m off the strip beside it and the strip 0.2 to 0.3 m off the wall, and only a wall 1.2 to 1.5 m out has
 *  the gate midway between its pilasters. Its attic `ATTIC` forward (his attic's end at 55.4 there). The south end alike
 *  (ESTIMATED: not in his frame). */
export const END = 55.3, OUT = 1.35, ATTIC = 1.0;
const SET = F - 2.5;
/** The second column 12.95 m out (round three: the fitted camera reads 12.94 to 13.04, the rectified elevation 12.9;
 *  OpenStreetMap's dot made 12.39). */
const COLUMNS = [5.41, 12.95, 16.86, 27.08];
const FIGURES = [0, 5.41, 12.95, 16.86, 27.08, 38.7, 53.85];
/** The pilasters (round three): under the two outer figures, where OpenStreetMap's statue points put them (38.7 and
 *  55.4 m), with the gate's bay between them centred at 47.05 m (the rectified elevation read 47; the fitted camera
 *  48.5 and 40.4 for the pilaster, a metre or two either way so far out). Was 35.5, 50.3 and 56.3 with the gate at
 *  42.9: the outer bays 3 to 5 m too narrow. */
// (Version 5: the first at 39.27, where DSC_6834 has both it (39.24) and the entablature's break over it (37.89 to 40.67);
// the figure over it stays on OpenStreetMap's point and the gate's bay where it was.)
// (Version 6: the last at 53.85, where his frame has it, its figure over it.)
const PILASTERS = [39.27, 53.85];
export const STEP = PILASTERS[0];
/** (Round three, b5) The pilasters at the outer bays stand on piers 1.55 m deep, their faces 2.0 m out from the wall,
 *  about where the columns' fronts are: in DSC_6834 with b2's fitted camera their capitals' astragals and abaci read
 *  at 2.0 to 2.5 m out (rows 757 to 760 and 490 to 500 at full resolution against 800 and 561 for a pilaster on the
 *  wall), and the gate bay's balcony and window agree within a metre. On the wall they sat about 30 px (of 2000) low
 *  in the last frame, under an architrave that stood 1.5 m in front of them. */
const PIER = 1.55;
// (Version 6: 46.6, midway between the pilasters and where his arch, window and balcony have it on a wall OUT forward.)
export const GATE = 46.6;
/** (Round 3, marks 7 and 8) How deep the passage behind each end gate goes: was 3.5 m, a flat black hole at his spot;
 *  in his cover the right gate is a deep vault going back into shade, a statue's niche in its side wall. */
export const PASSAGE = 9;
const CLOCK = GATE;
/** The entablature where it rides over the columns; its frieze stands OVER metres out from the wall. */
const FRONT_ENT: P2[] = [[0, L.order], [1.95, L.order], [1.95, 29.45], [2.0, 29.45], [2.0, 30.5], [2.05, 30.5], [2.05, 32.6], [2.2, 32.6], [2.4, 32.85], [2.4, 33.05], [3.3, 33.4], [3.5, 33.85], [3.5, L.entablature], [0, L.atticFoot]];
const OVER = 2.05;
/** WHERE THE ENTABLATURE BREAKS (version 5; Jack's frame: forward over the columns, back after "MD", forward again under
 *  "VII"): metres from the axis. Forward over the columns to `at` (his 28.16), back to a frieze `back` metres out from the wall
 *  (ESTIMATED: the shift of its letters and mouldings across the break, 1.3 to 1.6 m), forward over each pilaster for its own
 *  width and `lap` (his 37.89 to 40.67), the last to the front's end; over the gate's bay its frieze is `gate` metres out
 *  (version 6: the break over the last pilaster is 0.4 to 0.5 m in his frame). Straight sweeps; no new part. */
const BREAK = { at: 28.2, back: 0.6, lap: 0.035, gate: 1.5 } as const;
/** Levels of the storeys behind the order, metres above the floor. (Version 5: read off DSC_6834 with the order on its
 *  plinths, each 0.35 to 1.1 m higher than the November 24 reading, which had the columns on the floor.) */
const Y = { band: 12.6, mezz: [13.95, 15.75] as [number, number], balcony: 18.0, rail: 19.6, attic: [36.9, 40.6] as [number, number], parapet: 44.3, railFoot: 45.24 };

/** (Version 6) The gate's bay, its own levels on a wall OUT forward (DSC_6834 through the engine's camera): the balcony's
 *  floor and its rail, the window's columns from their foot to their capitals' top, the top of the entablature they carry,
 *  their size and place; the impost's foot and top; the wall's two strips beside the pilasters. */
const GATE_Y = { balcony: 17.35, rail: 18.95, foot: 19.3, cap: 25.0, ent: 26.15, d: 0.67, zc: 2.55, imp: [10.95, 12.62] as [number, number], strip: 1.6 } as const;

/** (Version 5) The outer bays' niche: the opening's sill. */
const NICHE_SILL = 4.1;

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
  win: { half: number; crown: number; blind?: boolean; curved: boolean; shell?: boolean };
  /** half the attic window's width; 0 where the pediment stands in front */
  attic: number;
}
const BAYS: Bay[] = [
  { v: 0, low: { kind: 'door', half: 2.45, top: 11.3 }, mezz: 0, win: { half: 1.65, crown: 25.95, curved: true }, attic: 0 },
  { v: 8.9, low: { kind: 'arch', half: 1.7, top: 7.4 }, mezz: 1.4, win: { half: 1.3, crown: 25.85, curved: false, shell: true }, attic: 0 },
  { v: 21.97, low: { kind: 'door', half: 2.25, top: 11.3 }, mezz: 1.4, win: { half: 1.5, crown: 25.95, curved: true }, attic: 1.35 },
  { v: (27.08 + 38.7) / 2, low: { kind: 'niche', half: 1.0, top: 10.3 }, mezz: 0, win: { half: 1.15, crown: 26.05, blind: true, curved: false, shell: true }, attic: 1.1 },
  { v: GATE, low: { kind: 'gate', half: 3.8, top: 16.0 }, mezz: 0, win: { half: 1.6, crown: 25.5, curved: true }, attic: 1.35 },
];

/** The wall's face at v (and, past STEP, at that height: the order's storey or the attic's). */
const plane = (v: number, y = 0) => (Math.abs(v) < MID ? F + FWD : Math.abs(v) < STEP ? F : F + (y > L.entablature ? ATTIC : OUT));
/** A flat piece drawn on the front (metres south of the axis, metres above the floor), standing from `back` to
 *  `out` proud of the wall at v. */
const proud = (poly: P2[], v: number, back: number, out: number): Mesh => prism(poly, [plane(v), 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], back, out);
/** A block on the wall from v0 to v1 and y0 to y1, `out` proud of it. */
const block = (v0: number, v1: number, y0: number, y1: number, out: number, back = 0): Mesh => box(plane((v0 + v1) / 2, y0) + back, y0, Math.min(v0, v1), plane((v0 + v1) / 2, y0) + out, y1, Math.max(v0, v1), back === 0 ? ['x-'] : []);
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
/** A raised frame round a square opening; `ears`, its top corners stepped out and down (the crossettes of DSC_6834's
 *  mezzanine and attic windows). */
function frame(m: Mesh, c: number, half: number, y0: number, y1: number, w: number, out: number, ears = false): void {
  for (const s of [-1, 1]) m.add(block(c + s * half, c + s * (half + w), y0 - w, y1 + w, out));
  m.add(block(c - half, c + half, y1, y1 + w, out));
  m.add(block(c - half - w * 1.4, c + half + w * 1.4, y0 - w * 1.3, y0, out + 0.12));
  if (ears) for (const s of [-1, 1]) m.add(block(c + s * (half + w), c + s * (half + w * 1.75), y1 + w - Math.min(0.55, (y1 - y0) * 0.22), y1 + w, out));
}

// (Carving round 3, November 24, 2026: Jack's marks 1 to 10, docs/ideation/2026-11-24-rome-facade-details.verbatim.md)
// Moulded, not boxed: profiles carried along paths drawn on a wall, measured on Ferrabosco's plate XV (1684, public
// domain: the left end's bays in palmi) and on the CC0 and CC BY frontals of OUTSIDE.md, sized to this façade's own
// openings. Each kind is one profile; a frame, a pediment's cornice or an archivolt is that profile swept.

/** A wall's frame: `o` its origin, `u` along it, `v` up it, `n` out of it. */
interface WallFrame { o: V3; u: V3; v: V3; n: V3 }
const FRONT = (c: number): WallFrame => ({ o: [plane(c), 0, 0], u: [0, 0, 1], v: [0, 1, 0], n: [1, 0, 0] });
const onWall = (w: WallFrame, u: number, v: number, out = 0): V3 => [w.o[0] + w.u[0] * u + w.v[0] * v + w.n[0] * out, w.o[1] + w.u[1] * u + w.v[1] * v + w.n[1] * out, w.o[2] + w.u[2] * u + w.v[2] * v + w.n[2] * out];
/** Profiles, (out, off): `off` away from the opening or up from the line, in units scaled where used. */
const ARCHITRAVE: P2[] = [[0, 0], [0.07, 0], [0.07, 0.07], [0.1, 0.09], [0.1, 0.19], [0.135, 0.215], [0.15, 0.265], [0.11, 0.3], [0, 0.3]];
/** A cornice one unit high and about one out: fillet, ovolo, the corona's face, the cyma recta. */
const CORNICE: P2[] = [[0, 0], [0.1, 0], [0.1, 0.12], [0.2, 0.17], [0.27, 0.28], [0.62, 0.34], [0.62, 0.6], [0.7, 0.64], [0.8, 0.74], [0.9, 0.9], [0.98, 0.94], [1, 1], [0, 1]];
const scaled = (p: P2[], out: number, off: number): P2[] => p.map(([a, b]) => [a * out, b * off]);

/** A moulding's profile carried along a path drawn on a wall (points (u, v) in its frame), `off` away from `centre`;
 *  its corners mitred, its ends capped (or `closed` round). */
function moulding(m: Mesh, w: WallFrame, path: P2[], profile: P2[], centre: P2, closed = false): void {
  const pts = closed ? [...path, path[0]] : path;
  const segs = pts.slice(1).map((p, k) => { const du = p[0] - pts[k][0], dv = p[1] - pts[k][1], l = Math.hypot(du, dv) || 1; return { t: [du / l, dv / l] as P2, n: [dv / l, -du / l] as P2 }; });
  const m0: P2 = [(pts[0][0] + pts[1][0]) / 2 - centre[0], (pts[0][1] + pts[1][1]) / 2 - centre[1]];
  const sg = m0[0] * segs[0].n[0] + m0[1] * segs[0].n[1] < 0 ? -1 : 1;
  for (const s of segs) s.n = [s.n[0] * sg, s.n[1] * sg];
  const S = segs.length;
  const frames: Frame[] = pts.map((p, k) => {
    const a = segs[closed ? (k - 1 + S) % S : Math.max(0, k - 1)].n, b = segs[closed ? k % S : Math.min(S - 1, k)].n;
    const k2 = 1 + a[0] * b[0] + a[1] * b[1];
    const mm: P2 = k2 > 1e-6 ? [(a[0] + b[0]) / k2, (a[1] + b[1]) / k2] : a;
    return { o: onWall(w, p[0], p[1]), a: w.n, b: add(mul(w.u, mm[0]), mul(w.v, mm[1])) };
  });
  const s = awayFrom(sweep(profile, frames, { crease: 40, joinI: closed }), onWall(w, centre[0], centre[1], -3));
  m.add(s);
  if (closed) return;
  for (const [k, sgn] of [[0, -1], [pts.length - 1, 1]] as const) {
    const f = frames[k], t = segs[k ? S - 1 : 0].t, want = mul(add(mul(w.u, t[0]), mul(w.v, t[1])), sgn), nb = segs[k ? S - 1 : 0].n;
    const bv = add(mul(w.u, nb[0]), mul(w.v, nb[1]));
    m.add(polygon(profile, f.o, w.n, bv, dot(cross(w.n, bv), want) < 0));
  }
}
/** A straight moulding along the front from u0 to u1, its profile (out, up) from (out0, y). */
function ledge(m: Mesh, c: number, u0: number, u1: number, y: number, profile: P2[], out0 = 0): void {
  m.add(prism(profile.map(([a, b]) => [out0 + a, y + b] as P2), [plane(c), 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], Math.min(u0, u1), Math.max(u0, u1), { back: true, crease: 40 }));
}
/** A segmental (rise over half-span) or a pointed pediment on the line y from c - a to c + a: its tympanum `tymp`
 *  proud, its raking cornice `prof` swept over it. */
function pedimentMoulded(m: Mesh, c: number, y: number, a: number, h: number, curved: boolean, tymp: number, prof: P2[]): void {
  const R = (a * a + h * h) / (2 * h), cy = y + h - R;
  const path: P2[] = curved ? Array.from({ length: 15 }, (_, k) => { const x = a * (1 - (2 * k) / 14); return [c + x, cy + Math.sqrt(R * R - x * x)] as P2; }) : [[c + a, y], [c, y + h], [c - a, y]];
  m.add(proud([...path], c, 0, tymp));
  moulding(m, FRONT(c), path, prof, curved ? [c, cy] : [c, y]);
}
/** A pilaster strip on the front, fluted (raised fillets between the flutes), with an Ionic capital: necking, two
 *  volutes and the abacus. */
function fluted(m: Mesh, c: number, z: number, wid: number, y0: number, y1: number, out: number): void {
  m.add(block(z - wid / 2, z + wid / 2, y0, y1, out));
  for (let k = 1; k <= 4; k++) { const f = z - wid / 2 + (wid * k) / 5; m.add(box(plane(c) + out - 0.01, y0 + 0.35, f - 0.018, plane(c) + out + 0.03, y1 - 0.3, f + 0.018, ['x-'])); }
  m.add(block(z - wid / 2 - 0.05, z + wid / 2 + 0.05, y1, y1 + 0.14, out + 0.05));
  for (const s of [-1, 1]) m.add(lathe([[0.001, -0.06], [0.08, -0.05], [0.1, 0], [0.08, 0.05], [0.001, 0.06]], { segments: 8, crease: 50 }), matMul(matTranslate(plane(c) + out + 0.05, y1 + 0.06, z + s * (wid / 2 - 0.02)), matRotZ(Math.PI / 2)));
  m.add(block(z - wid / 2 - 0.1, z + wid / 2 + 0.1, y1 + 0.14, y1 + 0.24, out + 0.1));
}

/** (Round 3, marks 7 and 8) An end gate, as his cover's right one and Ferrabosco's plate XV (the Arco delle Campane):
 *  a moulded archivolt springing from imposts on fluted pilasters with Ionic capitals, a console for its keystone;
 *  inside, the barrel vault the passage's depth, coffered by ribs across and along it, the impost's cornice running
 *  back along both side walls, and each side wall faced, with a statue's niche between two pilasters a few metres in.
 *  The passage dims with its depth (materials.ts behindWall). */
function gate(m: Mesh, dark: Mesh, c: number, r: number, top: number): void {
  // (the first LIT metres in the stone, beyond them the openings' dark: the stone's shader over a deep passage cost
  // about 1 ms on the laptop's screen at his spot, and the far part reads near black in his cover anyway)
  const spring = top - r, x0 = plane(c), y0 = L.ground, D = PASSAGE, LIT = 3.0, [im, it] = GATE_Y.imp, ic = it - 0.6, clad = 0.45;
  const corners: P2[][] = [[...arc(c, spring, r, 0, 90, 14), [c + r, spring + r]], [...arc(c, spring, r, 90, 180, 14), [c - r, spring + r]]];
  for (const q of corners) { m.add(proud(q, c, -LIT, 0)); dark.add(proud(q, c, -D, -LIT + 0.02)); }
  const rib = (d: number) => proud([...arc(c, spring, r, 0, 180, 18), ...arc(c, spring, r - 0.17, 180, 0, 18)], c, -(d + 0.22), -d);
  for (let d = 0.9; d < D - 0.5; d += 1.3) (d + 0.22 < LIT ? m : dark).add(rib(d));
  for (const a of [30, 60, 90, 120, 150]) {
    const ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), rr = r - 0.085;
    const sq = ([[-0.085, -0.09], [0.085, -0.09], [0.085, 0.09], [-0.085, 0.09]] as P2[]).map(([p, q]) => [c + (rr + p) * ca - q * sa, spring + (rr + p) * sa + q * ca] as P2);
    m.add(proud(sq, c, -LIT, -0.7));
    dark.add(proud(sq, c, -D + 0.1, -LIT));
  }
  moulding(m, FRONT(c), arc(c, spring, r, 180, 0, 28), scaled(ARCHITRAVE, 1.5, 3.9), [c, spring]);
  m.add(proud([[c - 0.42, top + 0.95], [c + 0.42, top + 0.95], [c + 0.26, top - 0.1], [c - 0.26, top - 0.1]], c, 0, 0.5));
  // (version 6) across the bay between the pilasters: the band the balcony stands on and the ledge under it, as his; the wall's
  // strips beside the pilasters, over it
  const [e0, e1] = [STEP + 1.5, PILASTERS[1] - 1.5], sv = Math.sign(c);
  m.add(block(sv * e0, sv * e1, GATE_Y.balcony - 0.35, GATE_Y.balcony + 0.1, 0.32));
  ledge(m, c, sv * e0, sv * e1, GATE_Y.balcony - 1.1, scaled(CORNICE, 0.16, 0.26));
  for (const [a, b] of [[e0, e0 + GATE_Y.strip - 0.1], [e1 - GATE_Y.strip + 0.1, e1]]) m.add(block(sv * a, sv * b, GATE_Y.balcony + 0.1, L.order, 0.25));
  for (const s of [-1, 1]) {
    const zw = c + s * (r - clad), zi = c + s * r, z0 = Math.min(zi, zw), z1 = Math.max(zi, zw);
    fluted(m, c, c + s * (r + 0.58), 1.1, y0, im - 0.24, 0.3);
    // (version 6: the impost as his, a frieze under a cornice, from the opening to the pilaster)
    const z1i = c + s * (r - clad), z1o = sv * (s * sv < 0 ? e0 : e1);
    m.add(block(z1i, z1o, im, ic, 0.4));
    m.add(block(z1i, z1o, ic, it, 0.39));
    const imp: P2[] = [[0, im], [0.06, im], [0.06, ic], ...scaled(CORNICE, 0.4, 0.6).slice(1, -1).map(([a, b]) => [a, ic + b] as P2), [0, it]];
    // (its mouldings turned from the passage's side wall round the jamb and along the front)
    const turn: P2[] = [[x0 - LIT, zw], [x0 + 0.4, zw], [x0 + 0.4, z1o]];
    m.add(awayFrom(sweepPlan(imp, s > 0 ? turn : turn.reverse(), { crease: 40 }), [x0 - 1, (im + it) / 2, zw + s * 2]));
    dark.add(prism(imp, [x0, 0, zw], [0, 0, -s], [0, 1, 0], [1, 0, 0], -D, -LIT, { crease: 40 }));
    // the side wall faced 0.45 m in from the jamb, a statue's niche in it between two pilasters
    const n0 = -2.6, n1 = -1.0, ny0 = y0 + 1.3, ny1 = y0 + 4.9;
    for (const [a, b, ya, yb] of [[n1, 0, y0, im], [-LIT, n0, y0, im], [n0, n1, y0, ny0], [n0, n1, ny1, im]]) m.add(box(x0 + a, ya, z0, x0 + b, yb === im ? it - 0.02 : yb, z1));
    dark.add(box(x0 - D, y0, z0, x0 - LIT, it - 0.02, z1));
    const side: WallFrame = { o: [0, 0, zw], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, -s] };
    moulding(m, side, [[x0 + n0, ny0], [x0 + n0, ny1], [x0 + n1, ny1], [x0 + n1, ny0]], scaled(ARCHITRAVE, 0.7, 0.7), [x0 + (n0 + n1) / 2, (ny0 + ny1) / 2], true);
    for (const xa of [n0 - 0.36, n1 + 0.06]) m.add(box(x0 + xa, y0, Math.min(zw, zw - s * 0.14), x0 + xa + 0.3, im, Math.max(zw, zw - s * 0.14)));
  }
}

/** (Round 3, marks 2 to 4) A balustrade on the front from c - half to c + half: its sill `out` proud from y - 0.3 to
 *  y, posts at the ends and between `groups` runs of balusters (instanced, `bal`), the rail over them to `top`. */
function balustrade(m: Mesh, bal: Mat4[], c: number, half: number, out: number, y: number, top: number, groups: number): void {
  const x0 = plane(c), xf = x0 + out - 0.22, h = top - 0.16 - y, gl = (2 * half) / groups;
  m.add(block(c - half - 0.15, c + half + 0.15, y - 0.3, y, out));
  m.add(block(c - half - 0.25, c + half + 0.25, y - 0.42, y - 0.3, out - 0.1));
  m.add(box(xf - 0.15, top - 0.16, c - half, xf + 0.15, top, c + half));
  for (let g = 0; g <= groups; g++) { const z = c - half + g * gl; m.add(box(x0, y, z - 0.14, xf + 0.15, top - 0.16, z + 0.14, ['x-'])); }
  for (let g = 0; g < groups; g++) {
    const za = c - half + g * gl + 0.24, zb = za + gl - 0.48, n = Math.max(2, Math.round((zb - za) / 0.27));
    for (let q = 0; q < n; q++) bal.push(matMul(matTranslate(xf, y, za + ((zb - za) * (q + 0.5)) / n), matScale(0.75, h, 0.75)));
  }
}

/** (Round 3, marks 4, 9 and 10) A loggia window between two small columns under a segmental pediment, as in the
 *  right bays of DSC_6834 and Ferrabosco's plate XV (the Arco delle Campane's window): a moulded archivolt round the
 *  opening and down its jambs, a cherub for the keystone; the columns 0.5 m across, free of the wall on pedestals as
 *  high as the balustrade, a pilaster behind each; the entablature broken forward over them, its cornice right
 *  across; the pediment's arc spanning past the columns with a winged head in its tympanum. */
function columnedWindow(m: Mesh, c: number, half: number, crown: number, gate = false): void {
  // (version 6: the gate's bay has its own, as his: GATE_Y)
  const fl = gate ? GATE_Y.balcony : Y.balcony, foot = gate ? GATE_Y.foot : Y.rail;
  const spring = crown - half, y0 = fl + 0.15, x0 = plane(c), d = gate ? GATE_Y.d : 0.5, zc = gate ? GATE_Y.zc : half + 0.62, xc = x0 + 0.45, k = d / 0.5;
  moulding(m, FRONT(c), [[c - half, y0], ...arc(c, spring, half, 180, 0, 16).map(([u, v]) => [u, v] as P2), [c + half, y0]], scaled(ARCHITRAVE, 1, 0.85), [c, spring]);
  cherub(m, c, crown + 0.12, 0.3, 0.6);
  const ye0 = gate ? GATE_Y.cap : crown - 0.3, ye1 = gate ? GATE_Y.ent : ye0 + 0.6;
  for (const s of [-1, 1]) {
    const z = c + s * zc;
    m.add(box(xc - 0.36 * k, fl, z - 0.36 * k, xc + 0.36 * k, foot - 0.12, z + 0.36 * k, ['y-']));
    m.add(box(xc - 0.42 * k, foot - 0.12, z - 0.42 * k, xc + 0.42 * k, foot, z + 0.42 * k));
    m.add(smallColumn(d, ye0 - foot), matTranslate(xc, foot, z));
    m.add(block(z - 0.34 * k, z + 0.34 * k, foot, ye0, 0.14));
    // the architrave and frieze broken forward over the column
    m.add(box(x0, ye0, z - 0.4 * k, xc + 0.36 * k, ye1, z + 0.4 * k, ['x-']));
  }
  // the frieze back over the arch, the cornice right across
  m.add(block(c - zc - 0.4, c + zc + 0.4, Math.max(ye0 + 0.3, crown + 0.1), ye1, 0.2));
  ledge(m, c, c - zc - 0.62, c + zc + 0.62, ye1, scaled(CORNICE, 1.15, 0.45));
  pedimentMoulded(m, c, ye1 + 0.45, zc + 0.55, 1.05, true, 0.22, scaled(CORNICE, 0.95, 0.4));
  cherub(m, c, ye1 + 0.85, 0.3, 0.85);
}

/** (Round 3) A window or blind niche in an eared frame between panelled strips, under a frieze with a winged head and
 *  a pointed pediment with another (the loggia's second windows and the outer bays' blind niches in DSC_6834). */
function framedWindow(m: Mesh, c: number, half: number, crown: number, y0: number): void {
  const w = FRONT(c), k = 0.9, e = 0.3 * k;
  // the architrave round the opening, square-headed over the round head, its upper corners eared
  moulding(m, w, [[c - half, y0], [c - half, crown], [c + half, crown], [c + half, y0]], scaled(ARCHITRAVE, 1, k), [c, (y0 + crown) / 2]);
  for (const s of [-1, 1]) m.add(block(c + s * (half + e), c + s * (half + e + 0.2), crown - 0.45, crown + e, 0.12));
  // the strips either side, each with a sunk panel's raised edge
  for (const s of [-1, 1]) {
    const z = c + s * (half + e + 0.42);
    m.add(block(z - 0.24, z + 0.24, y0 - 0.1, crown + 0.15, 0.14));
    moulding(m, { ...w, o: [plane(c) + 0.14, 0, 0] }, [[z - 0.13, y0 + 0.3], [z - 0.13, crown - 0.25], [z + 0.13, crown - 0.25], [z + 0.13, y0 + 0.3]], scaled(ARCHITRAVE, 0.4, 0.2), [z, (y0 + crown) / 2], true);
  }
  // the frieze with a winged head, the cornice, the pediment with a winged head
  const a = half + e + 0.75, f0 = crown + e, f1 = f0 + 0.48;
  m.add(block(c - a, c + a, f0, f1, 0.16));
  cherub(m, c, f0 + 0.24, 0.22, 0.5);
  ledge(m, c, c - a - 0.2, c + a + 0.2, f1, scaled(CORNICE, 0.6, 0.36));
  pedimentMoulded(m, c, f1 + 0.36, a + 0.15, 0.95, false, 0.18, scaled(CORNICE, 0.55, 0.34));
  cherub(m, c, f1 + 0.7, 0.26, 0.6);
}

// (the stone, November 24, 2026: STONE-BRIEF.md step 4) The carving, as geometry, measured by eye on DSC_6834 (his
// cover; the bays' readings above) and drawn plain: what reads at his spot and from the square, not the sculptor's.

/** A scallop shell in a round head (DSC_6834: the loggia window beside the middle door has one over its glazing, the
 *  outer bays' blind niches one in their heads): a half-dome from the springing line at (c, spring), radius r, `depth`
 *  back into the wall at its hinge, its ribs fanning from the hinge to the rim, which they scallop; on a lintel. */
function shell(m: Mesh, c: number, spring: number, r: number, depth: number): void {
  const x0 = plane(c), RIBS = 11, NI = RIBS * 4, NJ = 7;
  const g: V3[][] = [];
  for (let i = 0; i <= NI; i++) {
    const a = (Math.PI * i) / NI, rib = 0.5 + 0.5 * Math.cos(2 * Math.PI * RIBS * (i / NI));
    const col: V3[] = [];
    for (let j = 0; j <= NJ; j++) {
      const f = (Math.PI / 2) * (j / NJ), s = 1 - 0.11 * Math.sin(f) * rib;
      col.push([x0 - depth * Math.cos(f) * s, spring + r * Math.sin(f) * Math.sin(a) * s, c + r * Math.sin(f) * Math.cos(a) * s]);
    }
    g.push(col);
  }
  m.add(awayFrom(skin(g, { crease: 50 }), [x0 - depth - 3, spring + r * 0.4, c]));
  m.add(box(x0 - depth - 0.05, spring - 0.22, c - r, x0 + 0.06, spring, c + r));
}

/** A scrolled console under a balcony (DSC_6834's are S-scrolls, a large curl at the top front and a small one at the
 *  foot against the wall), `width` wide at v = z, its top at y0, `h` tall and `reach` out from the wall. */
function scrollConsole(m: Mesh, c: number, z: number, y0: number, h: number, reach: number, width: number): void {
  const top = 0.27 * h, foot = 0.15 * h, yb = y0 - h;
  const curl = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): P2[] =>
    Array.from({ length: n + 1 }, (_, q) => { const a = (a0 + ((a1 - a0) * q) / n) * RAD; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as P2; });
  const poly: P2[] = [[0, y0], ...curl(reach - top, y0 - top, top, 90, -125, 9), ...curl(0.22 * reach, yb + foot, foot, 70, -90, 6), [0, yb]];
  m.add(prism(poly, [plane(c), 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], z - width / 2, z + width / 2, { back: true, crease: 40 }));
}

/** A feather, or a leaf: a flattened lump `len` long from (x, y, z) in the wall's plane at `a` radians from upright
 *  toward the south, `wid` across and `thick` deep (a flat proud face parallel to the wall is lit as the wall is and
 *  does not read; a rounded one does). */
function feather(m: Mesh, x: number, y: number, z: number, len: number, wid: number, thick: number, a: number): void {
  m.add(ball(1, 0, 8, 4), matMul(matTranslate(x, y + (Math.cos(a) * len) / 2, z + (Math.sin(a) * len) / 2), matRotX(a), matScale(thick, len / 2, wid / 2)));
}

/** A cherub's head and its two wings, `out` proud of the wall at (v, y): over the pediments of the loggia's windows
 *  and the outer niches in DSC_6834. */
function cherub(m: Mesh, v: number, y: number, out: number, size = 1): void {
  const x = plane(v) + out;
  m.add(ball(0.2 * size, 0, 8, 6), matMul(matTranslate(x, y, v), matScale(0.75, 1.05, 1)));
  for (const s of [-1, 1]) for (const [deg, len] of [[55, 0.5], [80, 0.56], [105, 0.42]]) feather(m, x - 0.05, y + 0.02, v + s * 0.1 * size, len * size, 0.17 * size, 0.06, s * deg * RAD);
}

/** A festoon of fruit and leaves hung from (v0, y) to (v1, y), sagging `sag`, `out` proud of the wall: a string of
 *  lumps, fullest at the bottom; and the two short drops hung from its ends. */
function festoon(m: Mesh, v0: number, v1: number, y: number, sag: number, out: number, size = 1, drops = true): void {
  const n = Math.max(8, Math.round(Math.abs(v1 - v0) / 0.16)), x = plane((v0 + v1) / 2) + out;
  for (let q = 0; q <= n; q++) {
    const t = q / n, r = (0.085 + 0.075 * Math.sin(Math.PI * t)) * size;
    m.add(ball(r, 0, 7, 4), matMul(matTranslate(x, y - sag * Math.sin(Math.PI * t), v0 + (v1 - v0) * t), matScale(0.8, 1, 1)));
  }
  if (drops) for (const v of [v0, v1]) for (let q = 1; q <= 3; q++) {
    const r = (0.09 - 0.017 * q) * size;
    m.add(ball(r, 0, 7, 4), matMul(matTranslate(x, y - 0.17 * q * size, v), matScale(0.8, 1, 1)));
  }
}

/** (Round 3, marks 5 and 6: "the engravings here", the white lump that read as an eagle stuck on) The relief over a
 *  side door, as his cover's left door has it: in a moulded, eared panel between two scrolled consoles, the Borghese
 *  eagle small in the middle, its wings spread level with their tips raised, each wing seven long flat feathers, its
 *  tail fanned short under it; a festoon swagged right across under it, a short drop at each end. */
function doorRelief(m: Mesh, c: number, half: number, y0: number, y1: number): void {
  const x = plane(c), cy = y0 + (y1 - y0) * 0.58;
  moulding(m, FRONT(c), [[c - half, y0], [c - half, y1], [c + half, y1], [c + half, y0]], scaled(ARCHITRAVE, 1, 0.85), [c, (y0 + y1) / 2], true);
  m.add(ball(0.12, 0, 8, 6), matMul(matTranslate(x + 0.02, cy, c), matScale(0.45, 1.5, 0.95)));
  m.add(ball(0.065, 0, 7, 5), matMul(matTranslate(x + 0.05, cy + 0.25, c), matScale(0.8, 1, 0.9)));
  // (one heavy swag right across, hung from the panel's sides and passing under the eagle, as his)
  festoon(m, c - half + 0.28, c + half - 0.28, cy + 0.14, 0.5, 0.05, 1.0, false);
  for (const s of [-1, 1]) {
    // the wing's leading edge from the shoulder up and out to the tip, the feathers hung from it down and outward
    feather(m, x + 0.02, cy + 0.12, c + s * 0.08, 0.66, 0.09, 0.04, s * 68 * RAD);
    for (let k = 0; k < 7; k++) { const t = k / 6; feather(m, x + 0.012, cy + 0.12 + 0.2 * t, c + s * (0.12 + 0.5 * t), 0.26 + 0.2 * Math.sin(Math.PI * (0.25 + 0.6 * t)), 0.085, 0.022, s * (150 - 22 * t) * RAD); }
    feather(m, x + 0.015, cy - 0.12, c + s * 0.04, 0.3, 0.08, 0.025, s * 168 * RAD);
    const v1 = c + s * (half - 0.28);
    m.add(ball(0.07, 0, 7, 4), matMul(matTranslate(x + 0.05, cy + 0.14, v1), matScale(0.7, 1, 1)));
    for (let q = 1; q <= 3; q++) m.add(ball(0.075 - 0.012 * q, 0, 7, 4), matMul(matTranslate(x + 0.04, cy + 0.12 - 0.15 * q, v1), matScale(0.75, 1, 1)));
    scrollConsole(m, c, c + s * (half + 0.36), y1 - 0.05, y1 - y0 - 0.15, 0.3, 0.24);
    m.add(block(c + s * (half + 0.25), c + s * (half + 0.45), y1 - 0.4, y1 + 0.25, 0.12));
  }
}
/** (Round 3, marks 5 and 6) Over a side door's arch: a winged head for its keystone and from it a garland swagged
 *  over each spandrel, a long drop of fruit and leaves hung at its outer end down toward the springing. */
function archGarlands(m: Mesh, c: number, r: number, top: number): void {
  const x = plane(c);
  cherub(m, c, top + 0.28, 0.3, 0.8);
  for (const s of [-1, 1]) {
    const v0 = c + s * 0.4, v1 = c + s * (r + 0.55);
    festoon(m, Math.min(v0, v1), Math.max(v0, v1), top + 0.3, 0.5, 0.08, 1.05, false);
    for (let q = 1; q <= 6; q++) m.add(ball(0.1 - 0.008 * q, 0, 7, 4), matMul(matTranslate(x + 0.07, top + 0.3 - 0.17 * q, v1), matScale(0.75, 1, 1)));
  }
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

/** (Version 6, Jack's frame) The middle loggia's two outer pilasters, between its window and the giant columns: a pedestal
 *  behind the balcony's end, a shaft faced with red marble (square-dress.ts loggiaMarbles; `face` is the stone behind it),
 *  an impost over it and the strip going up behind the giant capital. Measured on DSC_6834 through the engine's camera, the
 *  two alike to 5 cm: the marble from 3.43 to 4.06 m out and 19.45 to 24.02 m up, about half a metre proud of the wall. Their
 *  outer sides stand behind the columns. ESTIMATED: how far proud, the mouldings' profiles, the pedestal's foot. */
export const LOGGIA_MARBLE = { v: [3.43, 4.06], y: [19.45, 24.02], out: 0.5 } as const;
function loggiaPilasters(m: Mesh): void {
  const { v: [a, b], y: [y0, y1], out } = LOGGIA_MARBLE, e = b + 0.22;
  for (const s of [-1, 1]) {
    const ends = (d: number): [number, number] => (s < 0 ? [-e, -(a - d)] : [a - d, e]);
    m.add(block(s * (a - 0.1), s * e, Y.balcony - 0.4, y0 - 0.24, out + 0.1));
    m.add(block(s * (a - 0.16), s * e, Y.balcony - 0.4, Y.balcony + 0.25, out + 0.18));
    ledge(m, 0, ...ends(0.1), y0 - 0.24, scaled(CORNICE, 0.16, 0.24), out + 0.02);
    m.add(block(s * a, s * e, y0 - 0.24, y0, out + 0.02));
    // the shaft's stone core, the marble's slab on its face
    m.add(block(s * a, s * e, y0, y1, out - 0.06));
    m.add(block(s * a, s * e, y1, 27.6, out));
    ledge(m, 0, ...ends(0.14), y1, scaled(CORNICE, 0.2, 0.42), out);
    ledge(m, 0, ...ends(0.1), y1 + 1.12, scaled(CORNICE, 0.14, 0.34), out);
  }
}

/** One bay's openings as holes of the order's storey and of the attic, along a run that starts at v0. */
function holesOf(b: Bay, c: number): { order: Hole[]; attic: Hole[] } {
  const order: Hole[] = [], attic: Hole[] = [];
  const lo = b.low;
  if (lo.kind === 'niche') order.push({ s0: c - lo.half, s1: c + lo.half, y0: NICHE_SILL, y1: lo.top, depth: 0.9, niche: true });
  // the gates at the ends open from the ramps' paving beside the platform (levels.ts), the doors from the floor
  else order.push({ s0: c - lo.half, s1: c + lo.half, y0: lo.kind === 'gate' ? L.ground : 0, y1: lo.top, depth: lo.kind === 'gate' ? PASSAGE : 3.5 });
  if (b.mezz) order.push({ s0: c - b.mezz, s1: c + b.mezz, y0: Y.mezz[0], y1: Y.mezz[1], depth: 0.6 });
  if (b.win.blind) order.push({ s0: c - b.win.half, s1: c + b.win.half, y0: Y.balcony + 0.15, y1: b.win.crown, depth: 0.8, niche: true });
  else order.push({ s0: c - b.win.half, s1: c + b.win.half, y0: (lo.kind === 'gate' ? GATE_Y.balcony : Y.balcony) + 0.15, y1: b.win.crown, depth: lo.kind === 'gate' ? 0.45 : 0.7 });
  if (b.attic) attic.push({ s0: c - b.attic, s1: c + b.attic, y0: Y.attic[0], y1: Y.attic[1], depth: 0.6 });
  return { order, attic };
}

/** What one bay carries on the wall round its openings; balusters are set down into `bal`. */
function dress(b: Bay, c: number, stone: Mesh, dark: Mesh, bal: Mat4[]): void {
  const lo = b.low, w = b.win;
  if (lo.kind === 'door') {
    // its own two columns, on plinths as high as the giant ones' (version 5), the lintel they carry and the cornice over it
    const d = 0.85, hc = lo.top - 0.1;
    for (const s of [-1, 1]) {
      const z = c + s * (lo.half + 0.62);
      stone.add(smallColumn(d, hc - L.base), matTranslate(plane(c) + 0.6, L.base, z));
      stone.add(box(plane(c), 0, z - 0.64, plane(c) + 1.24, L.base, z + 0.64, ['y-', 'x-']));
    }
    stone.add(block(c - lo.half - 1.25, c + lo.half + 1.25, hc, Y.band - 0.25, 1.15));
    stone.add(block(c - lo.half - 1.45, c + lo.half + 1.45, Y.band - 0.25, Y.band + 0.2, 1.4));
    if (b.v === 0) frame(stone, c, 2.5, 13.35, 16.4, 0.3, 0.2);
  } else if (lo.kind === 'gate') gate(stone, dark, c, lo.half, lo.top);
  else if (lo.kind === 'arch') {
    // (round 3) its archivolt moulded down to the floor, the garlands over it, a ledge, and the relief panel
    const r = lo.half, spring = lo.top - r, band = 0.4;
    roundHead(stone, c, spring, r, 3.5);
    moulding(stone, FRONT(c), [[c - r, 0], ...arc(c, spring, r, 180, 0, 16), [c + r, 0]], scaled(ARCHITRAVE, 1.3, 1.35), [c, spring]);
    for (const s of [-1, 1]) stone.add(block(c + s * (r - 0.05), c + s * (r + band + 0.15), spring - 0.35, spring, 0.34));
    archGarlands(stone, c, r, lo.top);
    ledge(stone, c, c - 2.3, c + 2.3, 8.8, scaled(CORNICE, 0.34, 0.36));
    doorRelief(stone, c, 1.75, 9.3, 11.25);
  } else {
    // (round 3, marks 1 and 3: the "awning") a niche with a shell in its head, in a moulded frame, between two
    // fluted pilasters with Ionic capitals, their entablature, and over it the hood: a segmental pediment with a deep
    // cornice that stands about a metre out, a winged head and a festoon in its tympanum (DSC_6834; his -001 and -007).
    // Over it at the mezzanine's height, a moulded panel with a blank cartouche.
    const r = lo.half, spring = lo.top - r, pz = r + 0.62, pt = 10.4;
    roundHead(stone, c, spring, r, 0.9);
    shell(stone, c, spring, r, 0.82);
    moulding(stone, FRONT(c), [[c - r, NICHE_SILL], ...arc(c, spring, r, 180, 0, 14), [c + r, NICHE_SILL]], scaled(ARCHITRAVE, 0.8, 0.7), [c, spring]);
    for (const s of [-1, 1]) fluted(stone, c, c + s * pz, 0.5, 3.3, pt, 0.3);
    stone.add(block(c - pz - 0.4, c + pz + 0.4, 2.7, 3.3, 0.45));
    stone.add(block(c - r - 0.05, c + r + 0.05, NICHE_SILL - 0.25, NICHE_SILL, 0.2));
    stone.add(block(c - pz - 0.35, c + pz + 0.35, pt + 0.24, pt + 0.84, 0.36));
    ledge(stone, c, c - pz - 0.55, c + pz + 0.55, pt + 0.84, scaled(CORNICE, 0.75, 0.42));
    pedimentMoulded(stone, c, pt + 1.26, pz + 0.75, 1.35, true, 0.3, scaled(CORNICE, 1.0, 0.45));
    cherub(stone, c, pt + 1.8, 0.42, 0.9);
    festoon(stone, c - r - 0.35, c + r + 0.35, pt + 1.85, 0.3, 0.38, 0.75, false);
    moulding(stone, FRONT(c), [[c - 1.15, 13.95], [c - 1.15, 16.45], [c + 1.15, 16.45], [c + 1.15, 13.95]], scaled(ARCHITRAVE, 1, 0.8), [c, 15.2], true);
    moulding(stone, FRONT(c), [[c - 0.8, 14.35], [c - 0.8, 16.1], [c + 0.8, 16.1], [c + 0.8, 14.35]], scaled(ARCHITRAVE, 0.6, 0.45), [c, 15.2], true);
    stone.add(ball(0.32, 0, 10, 5), matMul(matTranslate(plane(c) + 0.02, 15.2, c), matScale(0.25, 1.25, 1)));
  }
  if (b.mezz) frame(stone, c, b.mezz, Y.mezz[0], Y.mezz[1], 0.26, 0.16, true);
  // the loggia: the window's round head, its two small pilasters and their pediment; the balcony
  const spring = w.crown - w.half, top = w.crown + 0.75;
  roundHead(stone, c, spring, w.half, w.blind ? 0.8 : lo.kind === 'gate' ? 0.45 : 0.7);
  // (round 3) the windows' and niches' real surrounds; the middle loggia's as it was (behind the hanging in his frame)
  if (b.v === 0) {
    for (const s of [-1, 1]) stone.add(block(c + s * (w.half + 0.1), c + s * (w.half + 0.55), Y.balcony, top - 0.4, 0.24));
    stone.add(block(c - w.half - 0.7, c + w.half + 0.7, top - 0.4, top, 0.3));
    pedimentOver(stone, c, top, w.half + 0.85, 1.45, w.curved, 0.42);
    cherub(stone, c, top + 0.55, 0.52);
    loggiaPilasters(stone);
  } else if (w.curved) columnedWindow(stone, c, w.half, w.crown, lo.kind === 'gate');
  else framedWindow(stone, c, w.half, w.crown, Y.balcony + 0.15);
  if (w.shell) shell(stone, c, spring, w.half, w.blind ? 0.72 : 0.62);
  // (round 3, marks 2 to 4) the blind niche's balustrade and the gate bay's, shallow between the window's pedestals
  if (w.blind) balustrade(stone, bal, c, w.half + 0.55, 0.5, Y.balcony, Y.rail, 2);
  else if (lo.kind === 'gate') {
    balustrade(stone, bal, c, w.half + 0.27, 0.75, GATE_Y.balcony, GATE_Y.rail, 2);
    stone.add(block(c - w.half - 1.63, c + w.half + 1.63, GATE_Y.balcony - 0.35, GATE_Y.balcony, 0.85));
  }
  else {
    const half = w.half + (b.v === 0 ? 1.6 : 0.95), out = 1.2;
    stone.add(block(c - half, c + half, Y.balcony - 0.4, Y.balcony, out));
    // (the stone) its consoles scrolled, as DSC_6834's are (were plain blocks)
    for (const s of [-1, 1]) for (const q of [0.25, 0.75]) scrollConsole(stone, c, c + s * half * q, Y.balcony - 0.4, 0.75, out * 0.78, 0.4);
    // the rail and its corner posts, and the balusters under it along the front and the two returns
    const x0 = plane(c), xf = x0 + out - 0.12, h = Y.rail - 0.18 - Y.balcony;
    stone.add(box(xf - 0.12, Y.rail - 0.18, c - half, xf + 0.12, Y.rail, c + half));
    for (const s of [-1, 1]) {
      stone.add(box(x0, Y.rail - 0.18, c + s * half - 0.12, xf, Y.rail, c + s * half + 0.12));
      stone.add(box(xf - 0.16, Y.balcony, c + s * (half - 0.04) - 0.16, xf + 0.16, Y.rail + 0.06, c + s * (half - 0.04) + 0.16));
      for (let x = x0 + 0.3; x < xf - 0.3; x += 0.32) bal.push(matMul(matTranslate(x, Y.balcony, c + s * half), matScale(0.82, h, 0.82)));
    }
    // (round 3) the front in groups between posts, as his: two on the second windows' balconies, three on the others'
    const ng = b.v < 14 && b.v > 0 ? 2 : 3, gl = (2 * half) / ng;
    for (let g = 0; g < ng; g++) {
      const za = c - half + g * gl + 0.2, zb = za + gl - 0.4, n = Math.max(2, Math.round((zb - za) / 0.3));
      if (g) stone.add(box(xf - 0.15, Y.balcony, za - 0.34, xf + 0.15, Y.rail - 0.18, za - 0.06));
      for (let q = 0; q < n; q++) bal.push(matMul(matTranslate(xf, Y.balcony, za + ((zb - za) * (q + 0.5)) / n), matScale(0.82, h, 0.82)));
    }
  }
  // the attic's window: an eared frame and a small cornice over it
  if (b.attic) {
    frame(stone, c, b.attic, Y.attic[0], Y.attic[1], 0.28, 0.16, true);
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
  const T = L.terrace, x0 = F + ATTIC - 1.9, x1 = F + ATTIC + 0.5, w = 2.7, top = 50.3;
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
  // (version 6) the outline on plan, the gates' bays `g` forward of the wall beside them: the body's half width from SET back,
  // the front's ends END
  const outline = (g: number): P2[] => [[BACK, -38], [BACK, -HALF], [SET, -HALF], [SET, -END], [F + g, -END], [F + g, -STEP], [F, -STEP], [F, -MID], [F + FWD, -MID], [F + FWD, MID], [F, MID], [F, STEP], [F + g, STEP], [F + g, END], [SET, END], [SET, HALF], [BACK, HALF], [BACK, 38]];
  const pts = outline(ATTIC);
  const runsOf = (o: P2[]): Run[] => o.slice(1).map((p, k) => new Run([o[k], p]));
  const faces = (run: Run): boolean => run.line[0][0] === run.line[1][0] && run.line[0][0] > F - 0.01;
  const runs = runsOf(pts), pil: Mat4[] = [], bal: Mat4[] = [];
  const halfPil = FACADE.column.diameter / 2;
  // (the stone, November 24: the front's wall in cells of 0.8 by 0.5 m, for its shelter per vertex)
  const FINE: [number, number] = [0.8, 0.5], COARSE: [number, number] = [2.4, 1.7];
  for (const run of runsOf(outline(OUT))) {
    const front = faces(run), v0 = run.line[0][1], body = run.L > 7 && !front;
    let order: Hole[] = [];
    if (front) {
      for (const b of BAYS) for (const s of b.v ? [-1, 1] : [1]) {
        const c = s * b.v - v0;
        if (c < 1 || c > run.L - 1) continue;
        order.push(...holesOf(b, c).order);
        dress(b, s * b.v, stone, dark, bal);
      }
    } else if (body) {
      const b = bays(run);
      order = b.order;
      for (const s of b.pil) pil.push(run.stand(s));
    }
    // the front comes down to the ramps' paving where it stands beside the platform (levels.ts)
    const near = run.line.every(([x, v]) => x > SET - 0.01 && Math.abs(v) < END + 0.01);
    ribbon(run, near ? L.ground - 0.6 : 0, L.order, order, stone, dark, 0.8, near ? FINE : COARSE);
  }
  for (const run of runs) {
    const front = faces(run), v0 = run.line[0][1], body = run.L > 7 && !front;
    let attic: Hole[] = [];
    if (front) for (const b of BAYS) for (const s of b.v ? [-1, 1] : [1]) {
      const c = s * b.v - v0;
      if (c > 1 && c < run.L - 1) attic.push(...holesOf(b, c).attic);
    }
    else if (body) attic = bays(run).attic;
    ribbon(run, L.atticFoot, L.atticCornice, attic, stone, dark, 0.8, run.line.every(([x, v]) => x > SET - 0.01 && Math.abs(v) < END + 0.01) ? FINE : COARSE);
  }
  for (const s of [-1, 1]) for (const v of PILASTERS) {
    // (the matrix a straight run's `stand` gives: out along +x, its width along z)
    pil.push(matTranslate(F + PIER, 0, s * v));
    const o = Math.min(v + halfPil + 0.15, END);
    stone.add(box(F, L.ground - 0.6, Math.min(s * (v - halfPil - 0.15), s * o), F + PIER, L.order, Math.max(s * (v - halfPil - 0.15), s * o), ['x-']));
  }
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
  // (Version 5: the line swept is the frieze's own, OVER out from the wall, so a pilaster's narrow break keeps its width; the
  // breaks as BREAK has them.)
  const half = halfPil + BREAK.lap, E = END + 0.1, [fr, md, bk, gk] = [F + OVER, F + FWD + OVER, F + BREAK.back, F + BREAK.gate];
  const [p1, p2] = PILASTERS;
  const south: P2[] = [
    [md, MID], [fr, MID], [fr, BREAK.at], [bk, BREAK.at], [bk, p1 - half], [fr, p1 - half], [fr, p1 + half], [gk, p1 + half], [gk, p2 - half], [fr, p2 - half], [fr, E], [SET, E],
  ];
  const front: P2[] = [...south.map(([x, v]): P2 => [x, -v]).reverse(), ...south];
  stone.add(awayFrom(sweepPlan(FRONT_ENT.map(([d, y]): P2 => [d - OVER, y]), front), inside));
  for (const s of [-1, 1]) {
    // (version 6: the body's own, round its corner and along the set-back strip into the front's end)
    const side: P2[] = s < 0 ? [[BACK, -38], [BACK, -HALF], [SET, -HALF], [SET, -END + 1]] : [[SET, END - 1], [SET, HALF], [BACK, HALF], [BACK, 38]];
    stone.add(awayFrom(sweepPlan(ENTABLATURE, side), inside));
    stone.add(awayFrom(sweepPlan(PLINTH, side), inside));
  }
  // the attic: a strip over every support, its cornice, the balustrade's foot and its rail
  for (const v of supports) if (Math.abs(v) > FACADE.pediment.length / 2 + 1.5) {
    // (version 6: the strip at STEP stands over the attic's own step, back to the wall beside it; the last one's outer edge
    // the front's end)
    const back = Math.abs(v) === STEP ? -ATTIC : 0, [a0, a1, b0, b1] = Math.abs(v) > STEP ? (v < 0 ? [-END, v + 1.2, -END - 0.1, v + 1.35] : [v - 1.2, END, v - 1.35, END + 0.1]) : [v - 1.2, v + 1.2, v - 1.35, v + 1.35];
    stone.add(block(a0, a1, L.atticFoot + 0.5, L.atticCornice - 0.5, 0.28, back));
    stone.add(block(b0, b1, L.atticCornice - 0.5, L.atticCornice, 0.4, back));
    stone.add(block(b0, b1, L.atticFoot, L.atticFoot + 0.5, 0.4, back));
  }
  stone.add(awayFrom(sweepPlan(atticCornice(Y.parapet), pts), [127, 44, 0]));
  stone.add(awayFrom(sweepPlan([[-0.45, Y.railFoot], [0.2, Y.railFoot], [0.26, Y.railFoot + 0.08], [0.26, L.balustrade], [-0.51, L.balustrade], [-0.51, Y.railFoot + 0.08], [-0.45, Y.railFoot]], pts), [127, 43, 0]));
  pediment(stone);
  // the columns, and the figures on the balustrade with their pedestals; the Redeemer's cross at his left hand
  const col: Mat4[] = [], fig: Mat4[] = [];
  for (const v of COLUMNS) for (const s of [-1, 1]) col.push(matTranslate(F + 0.95 + (v < MID ? FWD : 0), 0, s * v));
  for (const v of FIGURES) for (const s of v ? [-1, 1] : [1]) {
    const u = F - 0.12 + (v < MID ? FWD : v > STEP ? ATTIC : 0), h = v ? FACADE.statue : FACADE.redeemer;
    stone.add(box(u - 0.75, L.terrace + 0.05, s * v - 0.8, u + 0.75, 46.2, s * v + 0.8, ['y-']));
    stone.add(box(u - 0.85, 46.2, s * v - 0.9, u + 0.85, 46.4, s * v + 0.9));
    fig.push(matMul(matTranslate(u, 46.4, s * v), matScale(h)));
  }
  const cu = F + FWD - 0.02;
  stone.add(box(cu - 0.1, 46.4, -1.52, cu + 0.1, 52.6, -1.32, ['y-']));
  stone.add(box(cu - 0.1, 50.9, -2.3, cu + 0.1, 51.1, -0.54));
  // the balusters between the pedestals, all the way round the block
  const hb = Y.railFoot - Y.parapet;
  runs.forEach((run) => {
    const front = faces(run), v0 = run.line[0][1];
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
  tile.add(sheet([[BACK, T, -HALF], [SET, T, -HALF], [SET, T, HALF], [BACK, T, HALF]], [0, 1, 0]));
  tile.add(sheet([[SET, T, -END], [F, T, -END], [F, T, END], [SET, T, END]], [0, 1, 0]));
  for (const s of [-1, 1]) tile.add(sheet(([[F, T, STEP], [F + ATTIC, T, STEP], [F + ATTIC, T, END], [F, T, END]] as V3[]).map(([x, y, v]) => [x, y, s * v] as V3), [0, 1, 0]));
  tile.add(sheet([[F, T + 0.01, -MID], [F + FWD, T + 0.01, -MID], [F + FWD, T + 0.01, MID], [F, T + 0.01, MID]], [0, 1, 0]));
  const u0 = 121, u1 = 132, um = 126.5, w = 37, wr = 31.5, ye = T + 1.0, yr = T + 4.0;
  stone.add(box(u0, T - 0.1, -w, u1, ye, w, ['y-', 'y+']));
  lead.add(sheet([[u0, ye, -w], [u0, ye, w], [um, yr, wr], [um, yr, -wr]], [-1, 1, 0]));
  lead.add(sheet([[u1, ye, -w], [u1, ye, w], [um, yr, wr], [um, yr, -wr]], [1, 1, 0]));
  for (const s of [-1, 1]) lead.add(sheet([[u0, ye, s * w], [u1, ye, s * w], [um, yr, s * wr]], [0, 1, s]));
  return { pil, col, fig, bal };
}
