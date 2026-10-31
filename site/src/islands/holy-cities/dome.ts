// St Peter's dome from the basilica's roof up, as geometry: the plain base, Michelangelo's drum with its sixteen
// buttresses and windows, the attic, della Porta's dome with its ribs and lucarnes, the lantern, the ball and the
// cross. Plain buffers (types.ts), no renderer. One piece of the Holy Cities island.
//
// DRAWN FROM WHAT
//  - Every radius and level that the plates give is read where it lies in
//    site/src/pages/lab/_holy-cities-dome-data.ts (Letarouilly's plates 22, 24 and 7, measured; see that file's
//    header) through dome-plates.ts: the base under the drum (the ruled cut's 'footR' and 'pedestal'); the drum's
//    wall, the order's levels, the entablature's reach and the attic cornice's levels (DRUM.outside); the attic's
//    panel wall and plinth, and the window with its reveal, glass, inner lintel and pediment (the ruled cut 'drum');
//    the outer shell's outside as one arc (centre -3.552, 79.308; radius 28.599) for the lead fields; the ribs'
//    stand off the shell (the mean of OUTER_SHELL.rib where the plate draws the rib clear of the shell); the
//    lantern (dome-lantern.ts). Heights there are above the basilica's floor: frame.ts FLOOR_Y is added when a
//    piece is set down.
//  - The sixteen windows stand on the axes (the plate's words), one looking straight down the site's axis, so the
//    buttresses and ribs stand 11.25 degrees off it.
//  - Which window carries which pediment, and everything the plates' data has no figure for, is read off Jack's
//    photograph of the dome, DSC_7194 (14 April 2025, 82 mm on a DX body).
//
// THE PHOTOGRAPH, AND THE EYE FITTED TO IT. It is taken from north of the dome, not west: the cross on the ball and
// the cross on the Gregoriana's small dome at the frame's left edge are both seen edge on, and they face east.
// Fitted (the dome's arc and the ball against the photograph's outline, then the north window's place): the eye
// stands 2.3 degrees east of north of the dome's axis, 412 m from it, about 32 m above the basilica's floor, looking
// up 7.4 degrees, the camera rolled a third of a degree; in the island's frame, x -306.2, z -402.0, y 38.0. The
// distance holds the lens at its nominal 82 mm. The height is the weak number: the outline alone would have it
// anywhere from 25 to 50 m, the cornices seen near and at the edge together want 22 to 30 m, the ground under that
// spot (the museums' garden terrace) is some 30 to 36 m above the floor; 32 m is taken, give or take 6. Levels
// read at the dome's edges do not depend on it; a level read off the near side moves 0.06 m for each metre of it.
//  - So the window that faces the camera is the north one. It carries a segmental pediment with triangular ones
//    either side: the windows on the four axes and the four diagonals are segmental, the eight between triangular.
//    The first tier of lucarnes alternates in step with the windows under it.
//
// WHERE THE PHOTOGRAPH AND THE DATA PART (ESTIMATED.cutLift and atticLift, and dome-plates.ts for the dome's top):
//  - against the outer shell's arc, the ruled cut's outside line of the drum and the base lies about 1.3 m lower
//    than the photograph has those things (the window, its pediment, the plinth under the lead, the terrace, the
//    base's small window: the same within 0.3 m at each); DRUM.outside, read off the same plate's elevation, lies
//    within 0.4 m of the photograph and is followed (its attic cornice set 0.2 m lower), except the columns' foot
//    (59.6 m), which with the terrace where the photograph has it would leave them on a course that is not there;
//  - above about 100 m the photograph's outline runs fuller than the arc, up to the parapet under the railing.
//  Either the plate's drum is low against its shell or its shell is high against its drum; the shell (and with it
//  the lantern, the ball and the cross) is left where the plates put it, and the drum's outside is lifted.
//
// SOURCES
//  1. site/src/pages/lab/_holy-cities-dome-data.ts and the sources in its header: Paul Letarouilly and Alphonse
//     Simil, "Le Vatican et la basilique de Saint-Pierre de Rome", vol. 1, Paris 1882, plates 22, 24 and 7
//     (ETH-Bibliothek, e-rara, https://www.e-rara.ch/zut/content/zoom/7007573 , .../7007575 , .../7007558 ); the
//     Vatican's "Dome and Lantern" page, https://www.vatican.va/content/vatican/en/ra/cupolone-lanterna.html
//     (the globe 2.50 m across, the cross 3.33 m high). Neither was opened again for this model: both are taken
//     through that file.
//  2. Jack's frame DSC_7194 (tools/triage/cache/sort-thumbs/29043dc29d50.jpg, and the raw file's own full-size
//     preview, 3712 x 5568 px, read in a scratch folder).
//  No other source was consulted and nothing was downloaded.
//
// ESTIMATED (measured off DSC_7194 in proportion to a dimension the plates give, through the fitted eye; good to
// about 0.3 m unless said): every number in ESTIMATED below, in LANTERN_ESTIMATED (dome-lantern.ts), in
// LUCARNE_ESTIMATED (dome-lucarnes.ts) and the dome's top in dome-plates.ts. Each carries its note.
//
// SIMPLIFIED, said once: the columns' capitals (dome-order.ts: smooth leaves, four corner scrolls); the pilasters'
// capitals on the buttress's flanks and beside it on the wall are a moulded profile (the leaf tiers as rolled
// bands), not cut leaves; the buttress's plan behind its columns (a spur with a broader head) is from the plate's
// side view and the photograph's oblique ones, not from a plan; the attic's swags are a garland with a boss where
// the lion's head is and a drop at each end, without the ribbons; the windows' consoles are scrolls in profile,
// uncarved; the lead is smooth (its rolls and sheets belong to the material) and so are the ribs' iron hooks; the
// base is one round wall (the plate's cut, turned), which the basilica's roof will meet; the lucarnes' carved
// frames are their main shapes (dome-lucarnes.ts); the lantern's simplifications are in dome-lantern.ts.

import type { Parts } from './types';
import {
  Mesh, Path2, arcSteps, awayFrom, bend, box, face, lathe, matMul, matRotZ, matTranslate, planBreak, polygon, prism, sweep, sweepPlan, sweepWall, toPart, tube, wall,
  type Frame, type Mat4, type P2, type V3,
} from './geom';
import { CREST_TOP, DRUM, HALF, RIB_PROUD, crestLevelFor, leadAt, meridian, ring, ruled, run } from './dome-plates';
import { atticBaseProfile, corinthianColumn, pilasterCapitalProfile } from './dome-order';
import { buildLantern } from './dome-lantern';
import { buildLucarnes } from './dome-lucarnes';

const O = DRUM.outside;
/** The drum's wall, outside. */
const RW = O.face;

/** Measured off DSC_7194, not from the plates. */
export const ESTIMATED = {
  /** THE LIFTS (see the header). Against the outer shell's arc the photograph has the drum's outside higher than
   *  the ruled cut's outside line does: by 1.3 m at the window's head and its pediment, the plinth under the lead,
   *  the terrace and the base's small window (each within 0.3 m of that). DRUM.outside's order is kept as it
   *  stands (the photograph has the capitals and the entablature some 0.35 m higher on the near side and as much
   *  lower at the edges, which is the eye's height speaking); its attic cornice sits 0.2 m lower at both edges.
   *  Set all three to 0 for the drum exactly as the data has it. */
  cutLift: 1.3,
  orderLift: 0,
  atticLift: -0.2,
  /** the drum's columns: diameters at the foot and under the capital (the plate's side view gives 1.2 m across;
   *  the photograph, 1.50 and 1.25), and half the distance between the two columns' centres */
  columnD: 1.5,
  columnDTop: 1.25,
  columnHalfSpread: 1.15,
  /** the buttress: the spur's half-width at its neck and at its head, the pilaster beside it on the wall (from, to,
   *  out from the wall), the entablature block's half-width over the columns */
  spurNeck: 1.3,
  spurHead: 1.6,
  wallPilaster: [1.3, 2.2, 0.25],
  entablatureHalf: 1.9,
  /** the window outside: half the clear opening, the consoles' width and drop, the pediment's reach either side */
  windowHalf: 1.38,
  consoleWidth: 0.45,
  consoleDrop: 1.7,
  pedimentHalf: 3.0,
  /** the attic: the pier over each buttress in two layers (half-width, how far it stands off the panel wall: the
   *  outer face stands 25.75 m from the axis at both edges of the photograph), the cornice's reach beyond the wall
   *  it crowns (26.6 m at the piers; DRUM.outside.atticProjection reads 26.0 m off the plate, which draws that
   *  pier turned 11.25 degrees from its picture plane: 26.6 m so turned shows as 26.1 m), the panel and its swag */
  pierBack: [1.17, 0.55],
  pierFront: [0.66, 1.09],
  atticReach: 0.85,
  panelHalf: 3.4,
  panel: [74.7, 77.95],
  swag: { half: 2.55, hang: 77.0, sag: 1.0, thick: 0.32, drop: 0.9, head: 0.42 },
  /** the ribs: half-widths at the foot and at the top; half the share of the width the flat middle band takes (the
   *  one the iron hooks run up), and that band's height as a share of the two rolls' either side of it */
  ribHalf: [1.2, 0.85],
  ribMiddle: 0.11,
  ribShoulder: 0.6,
  /** the three stone blocks at each rib's foot: two below (width, height, depth), one above */
  ribFoot: { lower: [0.6, 0.8, 0.5], upper: [0.47, 0.75, 0.45], gap: 0.1 },
  /** the small windows in the base, one under each window: half-width, and its foot and head above the terrace's
   *  edge (negative: below it) */
  baseWindow: [0.47, -3.1, -2.15],
};
const E = ESTIMATED;

/** The ruled cut through the drum on a window's axis, and what is read from its outside line. Every level from it
 *  is lifted by ESTIMATED.cutLift. */
const CUT = ruled('drum');
const lifted = (pts: P2[]): P2[] => pts.map(([x, y]) => [x, y + E.cutLift] as P2);
/** The terrace the drum stands on: the top of the base, where the ruled cut of the pedestal reaches the wall. */
const PEDESTAL = lifted(run(ruled('pedestal'), [29.83, 55.96], [24.9, 58.06]));
const TERRACE = PEDESTAL[PEDESTAL.length - 1][1];
/** The attic's panel wall. */
const R_ATTIC = run(CUT, [24.66, 73.95], [24.66, 77])[0][0];
/** The plinth between the attic's cornice and the lead: its top, where the lead begins. */
const SPRING = lifted(run(CUT, [24.75, 78.1], [24.75, 79.1]))[1][1];
/** The window: the opening's head (the outer soffit), the glass far behind the wall's face under an inner lintel,
 *  and the pediment over it (the frame's top, the level cornice's foot and top, the apex), all from the cut. */
const WINDOW_HEAD = lifted(run(CUT, [24.18, 66.4], [24.26, 66.89]))[0][1];
const GLASS = lifted(run(CUT, [22.66, 66.8], [22.58, 65.55]));
const GLASS_BACK = RW - GLASS[0][0];
const GLASS_HEAD = GLASS[GLASS.length - 1][1];
const PED = lifted(run(CUT, [24.72, 66.89], [24.78, 69.54]));
const FRAME_TOP = PED[0][1], PED_CORNICE = PED[1][1], PED_CORNICE_TOP = PED[2][1], PED_APEX = PED[6][1];
/** The opening's height is the plate's (the inside's window). */
const WINDOW_SILL = WINDOW_HEAD - (DRUM.window.head - DRUM.window.sill);
const WINDOW_BAND = FRAME_TOP - WINDOW_HEAD;

/** The order's levels: DRUM.outside's, the capital and the entablature lifted. */
/** The columns stand on the terrace, as the photograph has them (with the cut lifted, DRUM.outside.base would leave
 *  them on a course 0.4 m high that is not there): the bases' foot is the terrace's level under them, and the base
 *  keeps the plate's height. */
const BASE_FOOT = E.cutLift ? TERRACE - 0.12 : O.base;
const ORDER = { base: BASE_FOOT, shaft: BASE_FOOT + O.shaft - O.base, capital: O.capital + E.orderLift, entablature: O.entablature + E.orderLift, frieze: O.frieze + E.orderLift, cornice: O.cornice + E.orderLift, top: O.top + E.orderLift };
const ATTIC = { cornice: O.atticCornice + E.atticLift, top: O.atticTop + E.atticLift };

/** The radius of the columns' axes: the middle of the plate's column. */
const RC = (O.column[0] + O.column[1]) / 2;
/** How far the cornice of the order reaches beyond its frieze. */
const ENT_REACH = 1.12;
/** The frieze's face over the columns. */
const X_ENT = O.projection - ENT_REACH;

// --- the base ----------------------------------------------------------------------------------------------------------------

/** The plain base under the drum, one sixteenth, a window's axis in the middle: the ruled cut's outside from the
 *  roof to the terrace, turned (lifted as ESTIMATED.cutLift says, with the plain wall at its foot carried down to
 *  the roof's level as the plate has it); the wall between its cornice and its cap has the small window. */
function base(): { stone: Mesh; dark: Mesh } {
  const cut = run(ruled('footR'), [31.47, 47.05], [30.02, 54.32]);
  const lower: P2[] = [cut[0], ...lifted(cut.slice(1))];
  const yA = lower[lower.length - 1][1], rB = PEDESTAL[0][0], yB = PEDESTAL[1][1];
  const stone = new Mesh();
  const seg = arcSteps(Math.max(...lower.map((p) => p[0])), 2 * HALF);
  stone.add(lathe([...lower, [rB, yA]], { from: -HALF, to: HALF, segments: seg }));
  stone.add(lathe(PEDESTAL.slice(1), { from: -HALF, to: HALF, segments: seg }));
  const edge = PEDESTAL[3][1];
  const hw = E.baseWindow[0], y0 = edge + E.baseWindow[1], y1 = edge + E.baseWindow[2];
  const a = Math.asin(hw / rB);
  stone.add(wall(rB, -HALF, HALF, yA, yB, [{ a0: -a, a1: a, y0, y1 }]));
  const r = recess(rB, hw, y0, y1, 0.45);
  stone.add(r.stone);
  return { stone, dark: r.dark };
}

/** The four faces of a square opening through a round wall of radius R about its axis (+x), `depth` deep, and
 *  the dark panel that closes it. */
function recess(R: number, hw: number, y0: number, y1: number, depth: number): { stone: Mesh; dark: Mesh } {
  const xf = Math.sqrt(R * R - hw * hw), xb = xf - depth;
  const stone = new Mesh();
  stone.add(face([xb, y0, -hw], [depth, 0, 0], [0, y1 - y0, 0], [0, 0, 1]));
  stone.add(face([xb, y0, hw], [depth, 0, 0], [0, y1 - y0, 0], [0, 0, -1]));
  stone.add(face([xb, y1, -hw], [depth, 0, 0], [0, 0, 2 * hw], [0, -1, 0]));
  stone.add(face([xb, y0, -hw], [depth, 0, 0], [0, 0, 2 * hw], [0, 1, 0]));
  return { stone, dark: face([xb, y0, -hw], [0, 0, 2 * hw], [0, y1 - y0, 0], [1, 0, 0]) };
}

// --- the drum ----------------------------------------------------------------------------------------------------------------

/** The order's entablature as a profile (out from the frieze's face, up): architrave in two fasciae under a cyma,
 *  plain frieze, cornice (cove, ovolo, corona, cymatium), and the weathering back. */
function entablatureProfile(): P2[] {
  const a = ORDER.entablature, f = ORDER.frieze, c = ORDER.cornice, t = ORDER.top;
  const ha = f - a, hc = t - c;
  return new Path2(-0.25, a).to(0.05, a)
    .by(0, 0.37 * ha).by(0.035, 0).by(0, 0.37 * ha)
    .quarter(0.07, 0.15 * ha, 'v', 3).by(0, 0.11 * ha)
    .to(0, f).to(0, c)
    .quarter(0.13, 0.14 * hc, 'v', 3).by(0.02, 0).by(0, 0.04 * hc)
    .quarter(0.17, 0.16 * hc, 'h', 3)
    .to(ENT_REACH - 0.2, c + 0.36 * hc).by(0, 0.28 * hc)
    .cyma(0.2, 0.26 * hc, 'h', 3).by(0, 0.1 * hc)
    .to(-0.35, t + 0.12).pts;
}

/** The attic as a profile (out from its panel wall, up): plinth, wall, cornice, and the plinth the lead stands on. */
function atticProfile(): P2[] {
  const t = ORDER.top, c = ATTIC.cornice, top = ATTIC.top, h = top - c, reach = E.atticReach;
  return new Path2(0.14, t).to(0.14, t + 0.45)
    .quarter(-0.14, 0.15, 'h', 3)
    .to(0, c - 0.4)
    .quarter(0.12, 0.16, 'v', 3).by(0.02, 0).by(0, 0.05)
    .quarter(0.18, 0.17, 'h', 3)
    .to(reach - 0.22, c + 0.02).by(0, 0.34 * h)
    .cyma(0.22, 0.44 * h, 'h', 3).to(reach, top)
    .to(0.12, top + 0.06).to(0.12, SPRING).to(-0.5, SPRING).pts;
}

/** One sixteenth of the drum from the terrace to the lead, a buttress's axis in the middle: the wall (half a window
 *  open at either edge), the entablature breaking forward over the buttress, the attic with its pier. */
function drum(): Mesh {
  const m = new Mesh();
  const aO = E.windowHalf / RW;
  m.add(wall(RW, -HALF, HALF, TERRACE - 0.3, ORDER.entablature, [
    { a0: HALF - aO, a1: HALF + 1, y0: WINDOW_SILL, y1: WINDOW_HEAD },
    { a0: -HALF - 1, a1: -HALF + aO, y0: WINDOW_SILL, y1: WINDOW_HEAD },
  ]));
  const ent = planBreak(RW, HALF, [[E.entablatureHalf, X_ENT]]);
  m.add(awayFrom(sweepPlan(entablatureProfile(), ent.line, ent), [0, ORDER.frieze, 0]));
  // the block's soffit between the capitals and its flat top
  const eh = E.entablatureHalf;
  m.add(face([RW - 0.3, ORDER.entablature, -eh + 0.25], [X_ENT - RW + 0.05, 0, 0], [0, 0, 2 * eh - 0.5], [0, -1, 0]));
  m.add(face([RW - 0.5, ORDER.top + 0.12, -eh + 0.35], [X_ENT - RW + 0.15, 0, 0], [0, 0, 2 * eh - 0.7], [0, 1, 0]));
  const att = planBreak(R_ATTIC, HALF, [[E.pierBack[0], R_ATTIC + E.pierBack[1]], [E.pierFront[0], R_ATTIC + E.pierFront[1]]]);
  m.add(awayFrom(sweepPlan(atticProfile(), att.line, att), [0, ATTIC.cornice, 0]));
  return m;
}

/** The buttress between the terrace and the entablature, without its columns: the spur with the pilaster on each
 *  flank of its head, the pilaster beside it on the wall, their bases and capitals, and the course they stand on. */
function buttress(): Mesh {
  const m = new Mesh();
  const R = E.columnD / 2;
  const [p0, p1, pOut] = E.wallPilaster;
  const xw = Math.sqrt(RW * RW - p1 * p1) - 0.05, xp = Math.sqrt(RW * RW - ((p0 + p1) / 2) ** 2) + pOut;
  const xh0 = O.columnBehind[0], xh1 = RC - R;
  const half: P2[] = [[xw, -p1], [xp, -p1], [xp, -p0], [xh0, -E.spurNeck], [xh0, -E.spurHead], [xh1, -E.spurHead]];
  const line: P2[] = [...half, ...half.slice().reverse().map(([x, z]) => [x, -z] as P2)];
  const hb = ORDER.shaft - ORDER.base, hc = ORDER.entablature - ORDER.capital;
  const from: V3 = [RW - 1, (ORDER.base + ORDER.entablature) / 2, 0];
  m.add(awayFrom(sweepPlan([[0, ORDER.shaft + 0.1 * hb], [0, ORDER.capital]], line), from));
  m.add(awayFrom(sweepPlan(atticBaseProfile(R, ORDER.base, hb), line), from));
  m.add(awayFrom(sweepPlan(pilasterCapitalProfile(E.columnD, ORDER.capital, hc), line), from));
  // the course the buttress stands on: the terrace falls a little toward its edge, the bases' foot is level
  const xpl = RC + 1.38 * R + 0.06, zpl = p1 + 0.4 * R + 0.06;
  const pl: P2[] = [[RW - 0.2, -zpl], [xpl, -zpl], [xpl, zpl], [RW - 0.2, zpl]];
  m.add(awayFrom(sweepPlan([[0, TERRACE - 0.5], [0, ORDER.base]], pl), from));
  m.add(face([RW - 0.2, ORDER.base, -zpl], [xpl - RW + 0.2, 0, 0], [0, 0, 2 * zpl], [0, 1, 0]));
  return m;
}

// --- the windows -------------------------------------------------------------------------------------------------------------
// Built flat against the wall (x out from its face, z along it, y up) and then bent onto the drum.

/** A line cut into steps of at most `step` so that it bends with the wall. */
function cutLine(pts: P2[], step = 0.9): P2[] {
  const out: P2[] = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const n = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / step));
    for (let s = 1; s <= n; s++) out.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]);
  }
  return out;
}

const BEHIND: V3 = [-6, 66, 0];
/** The level cornice of a window's pediment: its thickness, and how far its edge stands off the frieze. */
const PED_T = PED_CORNICE_TOP - PED_CORNICE, PED_REACH = 0.5;

/** What every window has: the architrave round the opening, the reveal back to the glass, the inner lintel, the
 *  sill's two blocks, the consoles, the frieze and the pediment's level cornice. And its glass and glazing bars. */
function windowCommon(): { stone: Mesh; glass: Mesh; bars: Mesh } {
  const hw = E.windowHalf, band = WINDOW_BAND, y0 = WINDOW_SILL, y1 = WINDOW_HEAD;
  const stone = new Mesh();
  // the architrave: a fascia, a second, a cyma and a fillet, carried round the opening (to the left of a line that
  // goes up the left jamb, across the head and down the right)
  const arch = new Path2(-0.05, 0).to(0.1, 0).by(0, 0.2).by(0.03, 0).by(0, 0.14).quarter(0.05, 0.08, 'v', 3).by(0, band - 0.42).to(0, band).pts;
  stone.add(awayFrom(sweepWall(arch, cutLine([[-hw, y0], [-hw, y1], [hw, y1], [hw, y0]]), { closed: true }), BEHIND));
  // the reveal, to the glass
  const nz = 2 * arcSteps(RW, hw / RW), d = GLASS_BACK;
  stone.add(face([-d, y0, -hw], [d, 0, 0], [0, y1 - y0, 0], [0, 0, 1]));
  stone.add(face([-d, y0, hw], [d, 0, 0], [0, y1 - y0, 0], [0, 0, -1]));
  stone.add(face([-d, y1, -hw], [0, 0, 2 * hw], [d, 0, 0], [0, -1, 0], nz, 1));
  stone.add(face([-d, y0, -hw], [0, 0, 2 * hw], [d, 0, 0], [0, 1, 0], nz, 1));
  stone.add(face([-d, GLASS_HEAD, -hw], [0, 0, 2 * hw], [0, y1 - GLASS_HEAD, 0], [1, 0, 0], nz, 1));
  const glass = face([-d, y0, -hw], [0, 0, 2 * hw], [0, GLASS_HEAD - y0, 0], [1, 0, 0], nz, 1);
  // the glazing bars: four upright, six across (the photograph: five lights by seven)
  const bars = new Mesh();
  const bw = 0.05;
  for (let k = 1; k <= 4; k++) { const z = -hw + (2 * hw * k) / 5; bars.add(box(-d, y0, z - bw / 2, -d + 0.06, GLASS_HEAD, z + bw / 2, ['x-', 'y-', 'y+'])); }
  for (let k = 1; k <= 6; k++) { const y = y0 + ((GLASS_HEAD - y0) * k) / 7; bars.add(box(-d, y - bw / 2, -hw, -d + 0.055, y + bw / 2, hw, ['x-', 'z-', 'z+'])); }
  // the two blocks under the frame's foot
  for (const s of [-1, 1]) stone.add(box(0, y0 - band - 0.22, s * (hw + band - 0.14) - 0.14, 0.2, y0 - band + 0.02, s * (hw + band - 0.14) + 0.14, ['x-']));
  // the consoles either side of the frame's head: a scroll in profile, pushed across
  const yT = FRAME_TOP, yC = PED_CORNICE;
  const scroll = new Path2(0, yC - E.consoleDrop).by(0.1, 0).round(0.1, 0.34, 5).quarter(0.26, E.consoleDrop - 0.34 - 0.2, 'v', 6).round(0.06, 0.2, 4).to(0, yC).pts;
  for (const s of [-1, 1]) {
    const z0 = s * (hw + band + 0.03), z1 = s * (hw + band + 0.03 + E.consoleWidth);
    stone.add(prism(scroll, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], Math.min(z0, z1), Math.max(z0, z1), { back: true, crease: 35 }));
  }
  // the frieze between them, and the level cornice with its returns
  const zf = hw + band + 0.03;
  stone.add(face([0.07, yT, -zf], [0, 0, 2 * zf], [0, yC - yT, 0], [1, 0, 0], 4, 1));
  const zc = E.pedimentHalf - PED_REACH;
  const cornice = new Path2(0, yC).quarter(0.1, 0.24 * PED_T, 'v', 3).by(0.02, 0).quarter(0.1, 0.2 * PED_T, 'h', 3).to(PED_REACH - 0.08, yC + 0.48 * PED_T).by(0, 0.34 * PED_T).by(0.08, 0.06 * PED_T).to(PED_REACH, yC + PED_T).to(-0.07, yC + PED_T + 0.02).pts;
  stone.add(awayFrom(sweepPlan(cornice, [[-0.3, -zc], ...cutLine([[-zc, 0], [zc, 0]]).map(([z]) => [0.07, z] as P2), [-0.3, zc]]), BEHIND));
  return { stone, glass, bars };
}

/** A pediment over the level cornice: the raking cornice (or the arc of one) and the tympanum behind it. */
function pediment(kind: 'triangular' | 'segmental'): Mesh {
  const tip = E.pedimentHalf, y0 = PED_CORNICE_TOP;
  const m = new Mesh();
  // the raking cornice (out, across the rake): soffit, corona, cymatium, the weathering back to the wall
  const rake = new Path2(0.05, 0).quarter(0.12, 0.1, 'v', 3).to(0.5, 0.12).by(0, 0.14).cyma(0.09, 0.14, 'h', 3).by(0, 0.05).to(0, 0.5).pts;
  const rakeTop = 0.5;
  let line: P2[];
  if (kind === 'triangular') {
    // the bed's apex so that the cornice's top at the apex is the cut's
    let rise = PED_APEX - y0 - rakeTop;
    for (let k = 0; k < 6; k++) rise = PED_APEX - y0 - rakeTop * Math.hypot(tip, rise) / tip;
    line = [...cutLine([[-tip, y0], [0, y0 + rise]]), ...cutLine([[0, y0 + rise], [tip, y0]]).slice(1)];
  } else {
    const rise = PED_APEX - y0 - rakeTop, rho = (tip * tip + rise * rise) / (2 * rise), cy = y0 + rise - rho, a = Math.asin(tip / rho), n = 14;
    line = [];
    for (let k = 0; k <= n; k++) { const t = -a + (2 * a * k) / n; line.push([rho * Math.sin(t), cy + rho * Math.cos(t)]); }
  }
  m.add(awayFrom(sweepWall(rake, line, { cut0: [0, 1], cut1: [0, 1] }), BEHIND));
  // the ends, cut upright
  const end = (s: number) => {
    const p = line[s < 0 ? 0 : line.length - 1], q = line[s < 0 ? 1 : line.length - 2];
    const dz = Math.abs(q[0] - p[0]), dy = Math.abs(q[1] - p[1]), k = Math.hypot(dz, dy) / dz;
    return prism(rake.map(([d, h]) => [d, p[1] + h * k] as P2), [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], p[0] - s * 0.01, p[0], { crease: 35 });
  };
  m.add(end(-1)).add(end(1));
  // the tympanum
  m.add(polygon(line, [0.09, 0, 0], [0, 0, 1], [0, 1, 0], true));
  return m;
}

// --- the attic's swags ----------------------------------------------------------------------------------------------------

/** The panel between two piers: its frame, and the swag hung in it. Built flat against the attic's wall. */
function swag(): Mesh {
  const m = new Mesh();
  const [y0, y1] = E.panel, hw = E.panelHalf, s = E.swag;
  const frame = new Path2(0, 0).to(0.04, 0).quarter(0.03, 0.05, 'v', 2).by(0, 0.03).to(0, 0.12).pts;
  m.add(awayFrom(sweepWall(frame, cutLine([[-hw, y0], [-hw, y1], [hw, y1], [hw, y0]]), { closed: true }), [-6, 76, 0]));
  // the garland: a half-round bar hanging between two points, thickest in the middle, lumpy as fruit is
  const n = 26, line: V3[] = [];
  for (let k = 0; k <= n; k++) { const t = (k / n) * 2 - 1; line.push([0.0, s.hang - s.sag * (1 - t * t), t * s.half]); }
  m.add(tube(line, (k, t) => (s.thick * (0.62 + 0.38 * Math.sin((Math.PI * k) / n))) * (1 + 0.1 * Math.sin(k * 2.4 + t * 9)), 7, [1, 0, 0], { from: -Math.PI * 0.55, to: Math.PI * 0.55 }));
  // the drops at its ends and the boss over its middle (the lion's head)
  for (const q of [-1, 1]) {
    const drop: V3[] = [];
    for (let k = 0; k <= 6; k++) drop.push([0, s.hang + 0.15 - (s.drop * k) / 6, q * (s.half + 0.12)]);
    m.add(tube(drop, (k, t) => (0.07 + 0.13 * Math.sin((Math.PI * (k + 0.6)) / 7.2)) * (1 + 0.08 * Math.sin(k * 2 + t * 8)), 6, [1, 0, 0], { from: -Math.PI * 0.55, to: Math.PI * 0.55 }));
    // the knot it hangs from
    m.add(lathe([[0.18, 0], [0.17, 0.08], [0.1, 0.17], [0.001, 0.2]], { segments: 8, crease: 50 }), matMul(matTranslate(0, s.hang + 0.18, q * (s.half + 0.12)), matRotZ(-Math.PI / 2)));
  }
  m.add(lathe([[s.head + 0.04, 0], [s.head, 0.02], [0.36, 0.14], [0.2, 0.24], [0.001, 0.26]], { segments: 12, crease: 50 }), matMul(matTranslate(0, s.hang + 0.22, 0), matRotZ(-Math.PI / 2)));
  return m;
}

// --- the dome ------------------------------------------------------------------------------------------------------------------

/** The level on the ribs' line whose point on the lead stands at the plinth's top. */
const CREST_FOOT = crestLevelFor(SPRING);

/** One sixteenth of the lead between two ribs, from the plinth to the parapet under the lantern's railing. */
function field(): Mesh {
  const prof: P2[] = [[R_ATTIC - 0.1, SPRING], ...meridian(CREST_FOOT, CREST_TOP, 60).map((p) => [p.r, p.y] as P2)];
  return lathe(prof, { from: -HALF, to: HALF, segments: arcSteps(prof[1][0], 2 * HALF, 0.008) });
}

/** A rib: three mouldings (a broad roll either side of a narrow flat band, lower than the rolls' crowns) carried up
 *  the lead, its width drawing in toward the top. The rolls' crowns are the plates' line of the rib. */
function rib(): Mesh {
  const e = RIB_PROUD, band = E.ribShoulder * e, mid = E.ribMiddle;
  // half of it, from its edge on the lead to the middle of the band: the roll is a half round on a low upright foot
  const halfSection = new Path2(-1, -0.08).to(-1, 0.04).quarter((1 - mid) / 2, e - 0.04, 'v', 7).quarter((1 - mid) / 2 - 0.015, -(e - band), 'h', 5).to(-mid, band).to(0, band).pts;
  const section: P2[] = [...halfSection, ...halfSection.slice(0, -1).reverse().map(([a, b]) => [-a, b] as P2)];
  const line = meridian(CREST_FOOT, CREST_TOP, 60);
  const frames: Frame[] = line.map((p, k) => {
    const w = E.ribHalf[0] + (E.ribHalf[1] - E.ribHalf[0]) * (k / (line.length - 1));
    return { o: [p.r, p.y, 0], a: [0, 0, w], b: [p.nx, p.ny, 0] };
  });
  const m = awayFrom(sweep(section, frames), [0, 92, 0]);
  // its foot, closed
  const f = frames[0];
  m.add(polygon(section.map(([a, b]) => [a * f.a[2], b] as P2), f.o, [0, 0, 1], [f.b[0], f.b[1], 0], true));
  return m;
}

/** The three stone blocks at a rib's foot, and the break of the plinth they stand on. */
function ribFoot(): Mesh {
  const m = new Mesh();
  const f = E.ribFoot, xf = leadAt(SPRING).r + RIB_PROUD + 0.25, y0 = SPRING;
  const block = (z: number, y: number, [w, h, d]: number[]) => {
    const p = new Path2(-w / 2, y).to(-w / 2, y + h - 0.12).quarter(0.12, 0.12, 'v', 3).to(w / 2 - 0.12, y + h).quarter(0.12, -0.12, 'h', 3).to(w / 2, y).pts;
    m.add(prism(p.map(([a, b]) => [a + z, b] as P2), [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], xf - d, xf, { crease: 35 }));
  };
  block(-(f.lower[0] + f.gap) / 2, y0, f.lower);
  block((f.lower[0] + f.gap) / 2, y0, f.lower);
  block(0, y0 + f.lower[1], f.upper);
  const zp = E.ribHalf[0] + 0.15, xp = xf + 0.05;
  m.add(awayFrom(sweepPlan([[0, ATTIC.top + 0.02], [0, y0 - 0.1], [0.04, y0 - 0.1], [0.04, y0 + 0.012]], [[R_ATTIC, -zp], [xp, -zp], [xp, zp], [R_ATTIC, zp]]), [R_ATTIC - 2, y0, 0]));
  m.add(face([R_ATTIC, y0 + 0.012, -zp - 0.04], [xp + 0.04 - R_ATTIC, 0, 0], [0, 0, 2 * zp + 0.08], [0, 1, 0]));
  return m;
}

// --- all of it ---------------------------------------------------------------------------------------------------------------

/** The dome from the basilica's roof to the cross. */
export function buildDome(): Parts {
  const parts: Parts = [];
  const onAxes = ring(0), onRibs = ring(11.25);
  const b = base();
  parts.push(toPart('dome.base', 'travertine', b.stone, { instances: onAxes }));
  parts.push(toPart('dome.base.window', 'opening', b.dark, { instances: onAxes, glow: 1, castShadow: false }));

  parts.push(toPart('dome.drum', 'travertine', drum(), { instances: onRibs }));
  parts.push(toPart('dome.buttress', 'travertine', buttress(), { instances: onRibs }));
  const column = corinthianColumn({ y0: ORDER.base, shaft: ORDER.shaft, capital: ORDER.capital, top: ORDER.entablature, d: E.columnD, dTop: E.columnDTop, segments: 16 });
  parts.push(toPart('dome.buttress.column', 'travertine', column, { instances: pairs(onRibs, [matTranslate(RC, 0, -E.columnHalfSpread), matTranslate(RC, 0, E.columnHalfSpread)]) }));

  const w = windowCommon();
  parts.push(toPart('dome.window', 'travertine', bend(w.stone, RW), { instances: onAxes }));
  parts.push(toPart('dome.window.glass', 'opening', bend(w.glass, RW), { instances: onAxes, glow: 1, castShadow: false }));
  parts.push(toPart('dome.window.bars', 'bronze', bend(w.bars, RW), { instances: onAxes, castShadow: false }));
  parts.push(toPart('dome.window.pediment.segmental', 'travertine', bend(pediment('segmental'), RW), { instances: ring(0, 8) }));
  parts.push(toPart('dome.window.pediment.triangular', 'travertine', bend(pediment('triangular'), RW), { instances: ring(22.5, 8) }));

  parts.push(toPart('dome.attic.swag', 'travertine', bend(swag(), R_ATTIC), { instances: onAxes }));

  parts.push(toPart('dome.field', 'lead', field(), { instances: onAxes }));
  parts.push(toPart('dome.rib', 'lead', rib(), { instances: onRibs }));
  parts.push(toPart('dome.rib.foot', 'travertine', ribFoot(), { instances: onRibs }));

  parts.push(...buildLucarnes(SPRING));
  parts.push(...buildLantern());
  return parts;
}

/** Every matrix of `ringOf` with each of `locals` applied first. */
export function pairs(ringOf: Float32Array, locals: Mat4[]): Float32Array {
  const n = ringOf.length / 16, out = new Float32Array(n * locals.length * 16);
  for (let k = 0; k < n; k++) for (let q = 0; q < locals.length; q++) out.set(matMul(Array.from(ringOf.subarray(k * 16, k * 16 + 16)), locals[q]), (k * locals.length + q) * 16);
  return out;
}
