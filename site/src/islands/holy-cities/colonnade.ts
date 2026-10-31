// Bernini's colonnade round St Peter's Square, as geometry: the two hemicycles, each 142 columns and 44 pilasters
// in four rows on three steps, the entablature, the tiled roof, the balustrades and the saints. Plain buffers
// (types.ts), no renderer. One piece of the Holy Cities island. Tonight: the masses (plan, heights, proportion,
// silhouette); no carving, no lettering.
//
// DRAWN FROM WHAT
//  - The oval is Serlio's fourth figure: two circles, each through the other's centre, on the square's cross axis
//    (published.ts OVAL, from Bernini's own 890 by 670 palmi). Each hemicycle stands on one true circle about its
//    own centre, 33.14 m from the obelisk; every support stands on a radius from that centre, so the four rows line
//    up from it.
//  - WHAT THE 890 PALMI IS MEASURED BETWEEN. Villani does not say (p. 147: "le misure dei due assi dell'ovale ...
//    della piazza"). Taken here: between the axes of the two first rows on the square's cross axis, so the first
//    row's columns stand on Bernini's circle itself (66.28 m) and the stylobate's edge 1.00 m inside it. Settled on
//    Jack's frame from the dome, DSC_7159, with a camera fitted to the obelisk's foot and tip and the two fountains
//    as OpenStreetMap has them (they fit to 6 px, 0.3 m): on this reading the first row's columns of both arms fall
//    on the photographed ones at the cross axis to within 0.3 m; with the stylobate's edge on the circle instead
//    (tried first) they fall 0.9 m outside them on the north arm and 0.8 m on the south. Two things agree: the rows
//    behind then stand 4.577, 5.000 and 5.290 m between axes, and Villani's intercolumniations (13 3/4, 15 1/3 and
//    16 5/12 palmi) make 4.580, 4.989 and 5.287 m; and OpenStreetMap's column dots put the first rows 98.96 m from
//    the site's axis (99.41 m here). One thing does not: OpenStreetMap's outline of the roofs (the two arms
//    averaged) lies farther from the site's axis than the model's cornice, by 0.6 m on the inner side and 1.3 m on
//    the outer (the plan in the check frames shows it).
//  - The order, from Villani through the room's _rome-data.ts (ORDER, ROWS, TAPER, CORNICE_OUT): the column 57 1/2
//    palmi with base and capital, lower diameters 6 1/2 to 7 1/4 palmi from the first row to the fourth, the rows'
//    depths, the entablature 4 1/3 + 4 3/4 + 5 palmi, the balustrade 10 palmi, the saints 3.10 m.
//  - The bay: the first row's 6 1/2 + 12 3/4 palmi between axes, as a chord of the first row's circle: 3.718
//    degrees at the centre.
//  - THE COUNTS. Each arm: 142 columns and 44 pilasters (Villani, the whitewasher's account of 8 January 1664).
//    Sixteen regular columns in each row between two pavilions: counted on Jack's frame DSC_7086 (north arm, between
//    the middle pavilion's arms and the eastern pavilion's: sixteen columns, sixteen saints). 2 x 16 x 4 = 128
//    columns; the other 14 columns and the 44 pilasters stand in the three pavilions (colonnade-plan.ts).
//  - THE SAINTS. On the hemicycles there are 88, not 140: sixteen between pavilions and four on each pavilion's
//    front in Jack's frame, 44 an arm; Villani has four set "alla testa", four "nel mezzo" and four at the other end
//    of each Portico, 43 in place on 29 June 1668 and "le rimanenti 45" by 1673, and the statues over the two
//    straight Bracci placed only after 1700. The Vatican's 140 is the
//    hemicycles and the straight corridors together; the other 52 belong on the corridors (the basilica's module).
//  - The pavilions ("Ingressi"): the middle one on the cross axis, one at each end. Their fronts are read off
//    DSC_7086 and DSC_7159: the middle, four columns in two couples standing forward of four pilasters; the ends,
//    pilaster, column, the opening, column, pilaster; over each a solid attic with four saints and Alexander VII's
//    arms. The four columns designed for the outer side of the middle pavilion were never set (Villani), so the
//    outer side there runs through.
//  - The arms' ends come out of the counts, the bay and the pavilions' rhythm, not from the map: the corner
//    supports stand 76.3 degrees either side of the cross axis. On DSC_7159 the eastern pavilions' supports of both
//    arms then fall within about 0.4 m of the photographed ones; OpenStreetMap's four ends lie between 73 and 77 degrees
//    and disagree with one another by 2 to 3 m.
//  - LEVELS. One level for both arms: a building is level. The foot of the three steps stands on levels.ts's
//    OVAL_RIM_Y, 1.1 m above the paving at the obelisk's foot, which is the level the square's dish is drawn to
//    reach all round the oval's edge (levels.ts says from what: inferred from DSC_7159, not surveyed); the
//    stylobate is three steps (0.48 m) above that. Before the dish this module stood on a level oval, and DSC_7159
//    had the colonnade 1.0 to 1.5 m higher against the obelisk's foot than it was drawn. Checked on that frame
//    through the square's fitted eye (square.ts) after the change: at the eastern ends of both arms the corner
//    piers fall within about 0.3 m of the photographed ones across the view, and the cornice and the foot of the
//    steps within about 0.5 m in height; the middle pavilions' and the western ends' balustrades follow the
//    photographed ones within about 0.5 m (by eye on the drawn-over frame, not measured point by point). The
//    paving under the pavilions' fronts is up to 15 mm under the rim, and at the western ends' outer corners the
//    straight square's rise covers the lowest step.
//  - The eastern ends carry a gabled roof whose gable looks toward the mouth of the square: read off DSC_7159 (the
//    tiled gable behind each eastern pavilion's arms). The western ends stop square, for the corridors.
//
// SOURCES
//  1. Marcello Villani, "Il colonnato di piazza S. Pietro", Roma: Gangemi, 2016 (the author's copy,
//     https://ricerca.unich.it/retrieve/e4233f16-4dae-2860-e053-6605fe0a460a/Il%20Colonnato%20di%20piazza%20S.%20Pietro.%20Pdf.pdf ),
//     through site/src/pages/photography/holy-cities/_rome-data.ts (which gives his pages) and read again for the
//     counts, the pavilions, the statues and the foundations' "denti" (pp. 91, 147 and the accounts).
//  2. The Vatican, "Colonnade and statues of the saints",
//     https://www.vatican.va/content/vatican/en/ra/colonnato-statue-santi.html (published.ts COLONNADE).
//  3. OpenStreetMap as mapped (data/plan.json; (c) OpenStreetMap contributors, ODbL): the two arms' outlines (way
//     149958437, relation 12043628), used to check, not to set out. Its column dots are a sketch and are not used.
//  4. Jack's frames DSC_7086 (the north arm from the square, 13 April 2025) and DSC_7159 (the square from the
//     dome, 14 April 2025): counted and measured, nothing of them in the model.
//  No other source was consulted and nothing was downloaded.
//
// ESTIMATED, said once
//  - A pavilion's rhythm (the opening 1.45 bays, the couples about half a bay, 0.9 of a bay or so to the first
//    regular column: colonnade-plan.ts PAV): off DSC_7086, trimmed on DSC_7159; with it the arms' ends (above).
//  - How the 14 columns and 44 pilasters that are not on a regular radius divide among the pavilions' inner
//    supports, and the pilasters behind the end pavilions' fronts: the frames do not show the inside.
//  - The plinth's side (1 3/8 modules, Vignola's Tuscan), the capital and base profiles (as _rome-data.ts says of
//    them), a step's going (0.40 m); three steps drawn on the outer side as on the inner (Villani has them only
//    "all round the inner side").
//  - The entablature's mouldings within Villani's three heights; the soffit is flat (the vaults are not drawn).
//  - The balustrade's thickness (0.45 m), its pedestals (1.0 m), the balusters' pitch (0.31 m, nine or ten to a
//    bay on DSC_7086) and their plain turned shape; the walk behind it (0.6 m).
//  - The roof: two slopes at 15 degrees to a ridge in the middle (Villani p. 108 has the two slopes, not the pitch).
//  - The eastern gables: that they span the whole pavilion, their pitch (18 degrees) and their plain fronts. DSC_7159
//    shows a tiled gable behind each eastern pavilion's arms and no more of it; it is probably smaller than drawn.
//  - The arms of Alexander VII: a blocked shield 5.0 m high, off DSC_7086. The saints are figures.ts's.

import { CORNICE_OUT, ORDER } from '../../pages/photography/holy-cities/_rome-data';
import { site } from './frame';
import { OVAL_RIM_Y } from './levels';
import { Mesh, Path2, box, lathe, matBasis, matMul, matRotY, matScale, matTranslate, polygon, prism, skin, sweepPlan, toPart, type Mat4, type P2, type V3 } from './geom';
import { ARC, BAY, C, LEVELS, PLINTH_HALF, R, R1, R_BACK, R_FRONT, R_LOW, R_TOP, TH, U_ARMS, U_E1, U_E4, U_END_LINES, U_MID, U_MID_LINES, U_REG, U_SAINTS, supports } from './colonnade-plan';
import { carveShelter, dealt, figure } from './figures';
import { bakeAlone } from './occlusion';
import type { Parts } from './types';

const RAD = Math.PI / 180;
const [SX, SZ] = site(1, 0);
const [TX, TZ] = site(0, 1);
/** Site coordinates (x along the axis, z south of it) into the island's frame, and the colonnade's own heights
 *  (above the paving at the foot of its steps) onto that paving's level: one level for both arms (LEVELS, above). */
const M_SITE: Mat4 = matBasis([SX, 0, SZ], [0, 1, 0], [TX, 0, TZ], [0, OVAL_RIM_Y, 0]);

const EST = {
  /** a step's going */
  going: 0.4,
  /** the balustrade's thickness, a pedestal's width along it and through it */
  balThick: 0.45,
  pedestal: 1.0,
  pedestalThrough: 0.62,
  /** balusters' centres */
  balusterPitch: 0.31,
  /** the walk between a balustrade and the roof's eave */
  walk: 0.6,
  roofPitch: 15 * RAD,
  gablePitch: 18 * RAD,
  /** the arms: height above the attic, and through */
  armsHeight: 5.0,
  armsThrough: 0.9,
} as const;

const { stylobate: Y_S, soffit: Y_C, terrace: Y_T, rail: Y_R } = LEVELS;

// --- lines round an arm ----------------------------------------------------------------------------------------------------

/** A line that runs round the south arm at one radius and steps to another at the pavilions. `m`: how far beyond a
 *  pavilion's outermost support the step is made, metres along the first row. */
interface Line { reg: number; pav: number; mid: boolean; ends: boolean; m: number }

function radiusAt(s: Line, u: number): number {
  const au = Math.abs(u), k = s.m / ARC;
  if (s.mid && au < U_MID + k) return s.pav;
  if (s.ends && au > U_E1 - k) return s.pav;
  return s.reg;
}

/** Two lines sampled together from the eastern end to the western (no chord sags a centimetre), point for point,
 *  each step of either line doubled in both. */
function pair(a: Line, b: Line, uFrom: number, uTo: number): { A: P2[]; B: P2[] } {
  const cuts = new Set<number>();
  for (const s of [a, b]) {
    const k = s.m / ARC;
    if (s.mid) { cuts.add(U_MID + k); cuts.add(-(U_MID + k)); }
    if (s.ends) { cuts.add(U_E1 - k); cuts.add(-(U_E1 - k)); }
  }
  const stops = [uFrom, ...[...cuts].filter((u) => u < uFrom - 1e-6 && u > uTo + 1e-6).sort((p, q) => q - p), uTo];
  const A: P2[] = [], B: P2[] = [];
  for (let k = 0; k + 1 < stops.length; k++) {
    const u0 = stops[k], u1 = stops[k + 1], um = (u0 + u1) / 2;
    const ra = radiusAt(a, um), rb = radiusAt(b, um);
    const n = Math.max(1, Math.ceil(((u0 - u1) * BAY) / (2 * RAD)));
    for (let i = 0; i <= n; i++) {
      const th = TH(u0 + ((u1 - u0) * i) / n), c = Math.cos(th), s = Math.sin(th);
      A.push([ra * c, C + ra * s]);
      B.push([rb * c, C + rb * s]);
    }
  }
  return { A, B };
}

const dedupe = (l: P2[]): P2[] => {
  const out: P2[] = [];
  for (const p of l) { const e = out[out.length - 1]; if (!e || Math.hypot(p[0] - e[0], p[1] - e[1]) > 1e-5) out.push(p); }
  const a = out[0], z = out[out.length - 1];
  if (out.length > 1 && Math.hypot(a[0] - z[0], a[1] - z[1]) <= 1e-5) out.pop();
  return out;
};

/** The level face between two lines sampled point for point, facing up or down. */
function strip(a: P2[], b: P2[], y: number, up: 1 | -1): Mesh {
  const m = new Mesh();
  const ia = a.map((p) => m.vert([p[0], y, p[1]], [0, up, 0], p[0], p[1]));
  const ib = b.map((p) => m.vert([p[0], y, p[1]], [0, up, 0], p[0], p[1]));
  const area = (p: P2, q: P2, r: P2) => Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  for (let i = 0; i + 1 < a.length; i++) {
    if (area(a[i], b[i], b[i + 1]) > 1e-7) m.tri(ia[i], ib[i], ib[i + 1]);
    if (area(a[i], b[i + 1], a[i + 1]) > 1e-7) m.tri(ia[i], ib[i + 1], ia[i + 1]);
  }
  return m.finish();
}

/** A closed body between an inner and an outer line: the profile (out from the line, height; from out 0 or beyond
 *  at the bottom to out 0 at the top) carried all the way round, and the level faces that close it. */
function body(inner: Line, outer: Line, uFrom: number, uTo: number, profile: P2[], bottom: boolean): Mesh {
  const { A, B } = pair(inner, outer, uFrom, uTo);
  // clockwise on a plan with north up (x east, z south): the outside is on the left of the way round
  const m = sweepPlan(profile, dedupe([...B, ...A.slice().reverse()]), { closed: true });
  m.add(strip(A, B, profile[profile.length - 1][1], 1));
  if (bottom) m.add(strip(A, B, profile[0][1], -1));
  return m;
}

// --- the order -------------------------------------------------------------------------------------------------------------

/** A column of the first row, standing on the stylobate at y = 0: square plinth, torus, shaft with its entasis
 *  (straight for the lowest third), astragal, necking, echinus, square abacus. */
function column(): Mesh {
  const r0 = R_LOW[0], r1 = R_TOP[0];
  const H = ORDER.column, cap = ORDER.astragal + ORDER.necking + ORDER.annulets + ORDER.echinus + ORDER.abacus;
  const yShaft0 = ORDER.plinth + ORDER.torus + ORDER.fillet, yShaft1 = H - cap;
  const p = new Path2(PLINTH_HALF - ORDER.torus / 2 - 0.02, ORDER.plinth).round(ORDER.torus / 2, ORDER.torus, 3);
  p.to(r0 * 1.12, ORDER.plinth + ORDER.torus).to(r0 * 1.12, yShaft0).quarter(-r0 * 0.12, ORDER.apophyge, 'h', 2);
  const y0 = yShaft0 + ORDER.apophyge, third = y0 + (yShaft1 - y0) / 3;
  p.to(r0, third);
  for (const t of [0.3, 0.55, 0.8, 1]) p.to(r0 - (r0 - r1) * t * t, third + (yShaft1 - third) * t);
  p.round(0.04, ORDER.astragal, 2).by(0, ORDER.necking).by(0.03, 0).by(0, ORDER.annulets);
  const aba = r0 * 1.2;
  p.quarter(aba - 0.03 - (r1 + 0.03), ORDER.echinus, 'h', 2);
  const m = lathe(p.pts, { segments: 16, crease: 40 });
  m.add(box(-PLINTH_HALF, 0, -PLINTH_HALF, PLINTH_HALF, ORDER.plinth, PLINTH_HALF, ['y-']));
  m.add(box(-aba, H - ORDER.abacus, -aba, aba, H, aba, ['y+']));
  return m;
}

/** A pilaster of the first row's size: a square pier with the column's plinth, a blocked base and capital. */
function pilaster(): Mesh {
  const r0 = R_LOW[0], H = ORDER.column, aba = r0 * 1.2;
  const yBase = ORDER.plinth + ORDER.torus + ORDER.fillet, yNeck = H - ORDER.abacus - ORDER.echinus - ORDER.annulets;
  const m = box(-PLINTH_HALF, 0, -PLINTH_HALF, PLINTH_HALF, ORDER.plinth, PLINTH_HALF, ['y-']);
  m.add(box(-r0 * 1.14, ORDER.plinth, -r0 * 1.14, r0 * 1.14, yBase, r0 * 1.14, ['y-']));
  m.add(box(-r0, yBase, -r0, r0, yNeck, r0, ['y-', 'y+']));
  m.add(box(-r0 * 1.1, yNeck, -r0 * 1.1, r0 * 1.1, H - ORDER.abacus, r0 * 1.1, ['y+']));
  m.add(box(-aba, H - ORDER.abacus, -aba, aba, H, aba, ['y+']));
  return m;
}

/** The entablature's face from the columns' heads to the top of the cornice: out from the architrave's face, up. */
function entablatureProfile(): P2[] {
  const A = ORDER.architrave, F = ORDER.frieze, K = ORDER.cornice;
  const p = new Path2(0, Y_C).by(0, A * 0.48).by(0.04, 0).by(0, A * 0.36).by(0.07, 0).by(0, A * 0.16).to(0, Y_C + A);
  p.by(0, F);
  // the cornice: bed mould, the dentils' band, the corona on its soffit, the cyma and its fillet
  p.quarter(0.14, K * 0.16, 'h', 3).by(0, K * 0.2).by(CORNICE_OUT - 0.42, 0).by(0, K * 0.27).cyma(0.24, K * 0.27, 'h', 2).by(0.04, 0).by(0, K * 0.1);
  p.to(0, Y_C + A + F + K);
  return p.pts;
}

/** A plain turned baluster, its foot at y = 0. */
function baluster(h: number): Mesh {
  return lathe([[0.075, 0], [0.075, h * 0.1], [0.13, h * 0.3], [0.055, h * 0.72], [0.085, h * 0.9], [0.085, h]], { segments: 6, crease: 50 });
}

/** A saint: one of figures.ts's stances at 3.10 m (its `saint` level: there are 88 of them here), on its block;
 *  faces +x. */
function saint(stance: number): Mesh {
  const H = ORDER.statue, b = ORDER.statuePlinth;
  const m = figure(stance, 'saint').moved(matMul(matTranslate(0, b, 0), matScale(H)));
  m.add(box(-0.42, 0, -0.5, 0.42, b, 0.5, ['y-']));
  return m;
}

/** Alexander VII's arms as a blocked shield with its scrolls and the tiara: across, up; pushed through. */
function arms(): Mesh {
  const h = EST.armsHeight;
  const half: P2[] = [[2.5, 0], [2.5, 0.1 * h], [1.75, 0.2 * h], [1.3, 0.24 * h], [1.55, 0.36 * h], [1.55, 0.6 * h], [1.2, 0.72 * h], [0.75, 0.78 * h], [0.85, 0.9 * h], [0.4, h]];
  const poly: P2[] = [...half, ...half.slice().reverse().map(([a, b2]) => [-a, b2] as P2)];
  return prism(poly, [0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], -EST.armsThrough / 2, EST.armsThrough / 2, { back: true });
}

// --- setting down ----------------------------------------------------------------------------------------------------------

/** Sets a thing down in both arms at radius r, place u, height y: its +x looks out along the radius (or in, with
 *  `inward`), its z runs along the arm. */
function setDown(list: number[], r: number, u: number, y: number, o: { inward?: boolean; sx?: number; sz?: number } = {}): void {
  const th = TH(u), c = Math.cos(th), s = Math.sin(th);
  for (const sg of [1, -1]) {
    const m = matMul(M_SITE, matTranslate(r * c, y, sg * (C + r * s)), matRotY(-sg * th + (o.inward ? Math.PI : 0)), matScale(o.sx ?? 1, 1, o.sz ?? o.sx ?? 1));
    for (const v of m) list.push(v);
  }
}

/** The south arm's mesh and its mirror in the site's axis, as one part in the island's frame. */
function bothArms(name: string, material: Parameters<typeof toPart>[1], south: Mesh, o: { castShadow?: boolean } = {}) {
  const north = new Mesh().add(south).mirrorZ();
  return toPart(name, material, new Mesh().add(south).add(north), { matrix: M_SITE, ...o });
}

/** The free runs of a balustrade between its pedestals and its solid attics: [uLow, uHigh] pairs. */
function runs(posts: number[], solids: [number, number][], uEnd: number, r: number): [number, number][] {
  const hw = EST.pedestal / 2 / (r * BAY);
  const blocks: [number, number][] = [...posts.map((u) => [u - hw, u + hw] as [number, number]), ...solids].sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let at = -uEnd;
  for (const [lo, hi] of blocks) {
    if (lo > at + 1e-6) out.push([at, lo]);
    at = Math.max(at, hi);
  }
  if (uEnd > at + 1e-6) out.push([at, uEnd]);
  return out;
}

// --- the whole -------------------------------------------------------------------------------------------------------------

export function buildColonnade(): Parts {
  const parts: Parts = [];
  // the architrave's face stands over the shafts' heads: the lines the entablature and the balustrades follow
  const mE = R_TOP[0];
  const faceIn: Line = { reg: R1 - R_TOP[0], pav: R_FRONT - R_TOP[0], mid: true, ends: true, m: mE };
  const faceOut: Line = { reg: R[3] + R_TOP[3], pav: R_BACK + R_TOP[3], mid: false, ends: true, m: mE };
  const uEnd = U_E4 + mE / ARC;
  const shift = (l: Line, d: number, dm = 0): Line => ({ ...l, reg: l.reg + d, pav: l.pav + d, m: l.m + dm });

  // the three steps and the floor: the top step's edge is Bernini's oval
  {
    const ph = PLINTH_HALF + 0.05, g = EST.going, s = ORDER.stepRise;
    const inner: Line = { reg: R1 - PLINTH_HALF, pav: R_FRONT - PLINTH_HALF, mid: true, ends: true, m: ph };
    const outer: Line = { reg: R[3] + 1.375 * R_LOW[3] + 0.05, pav: R_BACK + 1.375 * R_LOW[3] + 0.05, mid: false, ends: true, m: ph };
    const profile: P2[] = [[2 * g, -0.4], [2 * g, s], [g, s], [g, 2 * s], [0, 2 * s], [0, Y_S]];
    const ue = U_E4 + ph / ARC;
    parts.push(bothArms('colonnade.stylobate', 'travertine', body(inner, outer, ue, -ue, profile, false)));
  }

  // the supports
  {
    const cols: number[] = [], pils: number[] = [];
    for (const s of supports()) setDown(s.kind === 'column' ? cols : pils, s.r, s.u, Y_S, { sx: R_LOW[s.row] / R_LOW[0] });
    parts.push(toPart('colonnade.column', 'travertine', column(), { instances: new Float32Array(cols) }));
    parts.push(toPart('colonnade.pilaster', 'travertine', pilaster(), { instances: new Float32Array(pils) }));
  }

  // the entablature, the balustrades' plinth courses and rails, the attics over the pavilions, the gables' fronts,
  // the arms
  const stone = new Mesh();
  stone.add(body(faceIn, faceOut, uEnd, -uEnd, entablatureProfile(), true));
  const t = EST.balThick, balH = ORDER.balustrade;
  const inFront = shift(faceIn, 0.02), inBack = shift(faceIn, 0.02 + t, -t);
  const outFront = shift(faceOut, -0.02), outBack = shift(faceOut, -0.02 - t, -t);
  const band = (y0: number, y1: number, grow: number, from = uEnd, to = -uEnd) => {
    const prof: P2[] = [[0, y0], [0, y1]];
    stone.add(body(shift(inFront, -grow, grow), shift(inBack, grow, -grow), from, to, prof, true));
    stone.add(body(shift(outBack, -grow, -grow), shift(outFront, grow, grow), from, to, prof, true));
  };
  band(Y_T - 0.03, Y_T + ORDER.balPlinth, 0);
  band(Y_R - ORDER.balRail, Y_R, 0.03);
  // the attics: solid over the pavilions
  const kE = mE / ARC;
  const solidsIn: [number, number][] = [[-(U_MID + kE), U_MID + kE], [U_E1 - kE, uEnd], [-uEnd, -(U_E1 - kE)]];
  const solidsOut: [number, number][] = [[U_E1 - kE, uEnd], [-uEnd, -(U_E1 - kE)]];
  for (const [lo, hi] of solidsIn) stone.add(body(shift(inFront, -0.015, 0.015), shift(inBack, 0.015, -0.015), hi, lo, [[0, Y_T + ORDER.balPlinth - 0.02], [0, Y_R - ORDER.balRail + 0.02]], false));
  for (const [lo, hi] of solidsOut) stone.add(body(shift(outBack, -0.015, -0.015), shift(outFront, 0.015, 0.015), hi, lo, [[0, Y_T + ORDER.balPlinth - 0.02], [0, Y_R - ORDER.balRail + 0.02]], false));

  // pedestals, saints, balusters
  {
    const rIn = (u: number) => radiusAt(inFront, u) + t / 2, rOut = (u: number) => radiusAt(outFront, u) - t / 2;
    const peds: number[] = [], saints: number[] = [], bals: number[] = [];
    const postsOut = [...U_REG, ...U_REG.map((u) => -u), ...U_MID_LINES, ...U_END_LINES, ...U_END_LINES.map((u) => -u)];
    for (const u of U_SAINTS) {
      setDown(peds, rIn(u), u, Y_T);
      setDown(saints, rIn(u), u, Y_R + 0.03, { inward: true });
    }
    for (const u of postsOut) setDown(peds, rOut(u), u, Y_T);
    const hBal = balH - ORDER.balPlinth - ORDER.balRail;
    const fill = (free: [number, number][], r: number) => {
      for (const [lo, hi] of free) {
        const n = Math.round(((hi - lo) * BAY * r) / EST.balusterPitch);
        for (let i = 0; i < n; i++) setDown(bals, r, lo + ((hi - lo) * (i + 0.5)) / n, Y_T + ORDER.balPlinth);
      }
    };
    fill(runs(U_SAINTS.filter((u) => Math.abs(u) > U_MID + 0.1 && Math.abs(u) < U_E1 - 0.1), solidsIn, uEnd, faceIn.reg), faceIn.reg + 0.02 + t / 2);
    fill(runs(postsOut.filter((u) => Math.abs(u) < U_E1 - 0.1), solidsOut, uEnd, faceOut.reg), faceOut.reg - 0.02 - t / 2);
    const ped = box(-EST.pedestalThrough / 2, -0.03, -EST.pedestal / 2, EST.pedestalThrough / 2, balH + 0.03, EST.pedestal / 2, ['y-']);
    parts.push(toPart('colonnade.pedestal', 'travertine', ped, { instances: new Float32Array(peds) }));
    // the saints, dealt among the stances so that neighbours differ
    const each: number[][] = [];
    for (let k = 0; k < saints.length; k += 16) each.push(saints.slice(k, k + 16));
    dealt(each).forEach((list, k) => {
      if (!list.length) return;
      const part = toPart(`colonnade.saint.${k}`, 'travertine', saint(k), { instances: list });
      bakeAlone(part, (_x, y) => y < 0);
      // (and the carving's own hollows, finer than the bake's grid: figures.ts)
      carveShelter(part);
      parts.push(part);
    });
    parts.push(toPart('colonnade.baluster', 'travertine', baluster(hBal), { instances: new Float32Array(bals), castShadow: false }));
  }

  // the arms over the three pavilions, standing on the attic
  {
    const shield = arms();
    for (const u of U_ARMS) {
      const r = radiusAt(inFront, u) + t / 2, th = TH(u);
      stone.add(shield, matMul(matTranslate(r * Math.cos(th), Y_R - 0.05, C + r * Math.sin(th)), matRotY(-th)));
    }
  }

  // the roof: two slopes to a ridge, from the eastern gable to the western end; and the eastern gable
  const tile = new Mesh();
  {
    const rA = faceIn.reg + 0.02 + t + EST.walk, rB = faceOut.reg - 0.02 - t - EST.walk, rM = (rA + rB) / 2;
    const yE = Y_T + 0.25, yM = yE + ((rB - rA) / 2) * Math.tan(EST.roofPitch);
    const section: P2[] = [[rA, Y_T - 0.05], [rA, yE], [rM, yM], [rB, yE], [rB, Y_T - 0.05]];
    const u0 = U_E1 - kE, u1 = -uEnd + 0.12;
    const n = Math.ceil(((u0 - u1) * BAY) / (2 * RAD));
    const grid: V3[][] = [];
    for (let i = 0; i <= n; i++) {
      const th = TH(u0 + ((u1 - u0) * i) / n), c = Math.cos(th), s = Math.sin(th);
      grid.push(section.map(([r, y]) => [r * c, y, C + r * s] as V3));
    }
    const sk = skin(grid, { crease: 20 });
    // the slopes must look up
    let up = 0;
    for (let k = 1; k < sk.n.length; k += 3) up += sk.n[k];
    if (up < 0) sk.flip();
    tile.add(sk);
    for (const [u, flip] of [[u0, true], [u1, false]] as [number, boolean][]) {
      const th = TH(u);
      tile.add(polygon(section, [0, 0, C], [Math.cos(th), 0, Math.sin(th)], [0, 1, 0], flip));
    }
    // the eastern gable: a ridge along the arm over the end pavilion, its gable toward the mouth of the square
    // (set out square to the end's face; the arm curves under it, so it is set 0.4 m in to sit over the pavilion)
    const th = TH(uEnd), rc = (faceIn.pav + faceOut.pav) / 2 - 0.4;
    const w = (faceOut.pav - faceIn.pav) / 2 - t - EST.walk, h = w * Math.tan(EST.gablePitch), len = (uEnd - u0) * BAY * rc;
    const o: V3 = [rc * Math.cos(th), Y_T - 0.05, C + rc * Math.sin(th)];
    const out: V3 = [Math.cos(th), 0, Math.sin(th)], toMouth: V3 = [Math.sin(th), 0, -Math.cos(th)];
    tile.add(prism([[-w, 0], [w, 0], [0, h]], o, out, [0, 1, 0], toMouth, -len - 0.4, -0.5, { back: true }));
    stone.add(prism([[-w - 0.25, 0], [w + 0.25, 0], [0, h + 0.14]], o, out, [0, 1, 0], toMouth, -0.5, -0.05, { back: true }));
  }

  parts.push(bothArms('colonnade.entablature', 'travertine', stone));
  parts.push(bothArms('colonnade.roof', 'tile', tile));
  return parts;
}
