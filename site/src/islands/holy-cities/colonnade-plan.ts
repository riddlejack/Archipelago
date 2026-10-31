// Bernini's colonnade on plan: the two circles, the four rows' radii, and where every support of one arm stands.
// Numbers and places only; colonnade.ts makes the geometry. See colonnade.ts for the sources and what is estimated.
//
// An arm is set out in its own polar coordinates about its circle's centre: `u` is the place along the arm in bays
// of the regular colonnade (one bay = the first row's intercolumniation seen from the centre), zero on the square's
// cross axis (the middle pavilion's axis) and positive toward the east (the mouth of the square). The south arm is
// the one built; the north arm is its mirror in the site's axis.

import { ORDER, ROWS, TAPER } from '../../pages/photography/holy-cities/_rome-data';
import { OVAL, PALMO } from './published';

/** Half the side of a column's plinth: 1 3/8 modules (Vignola's Tuscan base), the module being half the first
 *  row's lower diameter. ESTIMATED: no built figure. */
export const PLINTH_HALF = 1.375 * (ROWS[0].dia / 2);
/** The first row's circle: Bernini's own. His 890 palmi is taken between the axes of the two first rows on the
 *  square's cross axis (colonnade.ts says why), so the first row's columns stand on the Serlian circle itself. */
export const R1 = OVAL.radius;
/** The four rows' radii: Villani's depths through the colonnade (ROWS[].z), behind the first row. */
export const R = ROWS.map((r) => R1 + r.z);
/** Lower and upper radius of a shaft, by row. */
export const R_LOW = ROWS.map((r) => r.dia / 2);
export const R_TOP = ROWS.map((r) => (r.dia / 2) * TAPER);
/** A circle's centre from the obelisk, along the cross axis (Serlio's fourth figure: half the oval's radius). */
export const C = OVAL.centre;
/** One bay as an angle at the centre: the first row's 6 1/2 + 12 3/4 palmi between axes, as a chord at R1. */
export const BAY = 2 * Math.asin(ROWS[0].centres / (2 * R1));
/** One bay as metres along the first row. */
export const ARC = R1 * BAY;

/** How far the pavilions' fronts stand forward of the first row (and the end pavilions' backs behind the fourth):
 *  the foundations' "denti" for the three Ingressi, "circa 10/11 palmi" (Villani p. 91); OpenStreetMap's outline
 *  breaks 2.2 to 2.4 m. */
export const PROJ = 10.5 * PALMO;
/** The pavilions' front line and the end pavilions' back line. */
export const R_FRONT = R1 - PROJ;
export const R_BACK = R[3] + PROJ;

/** A pavilion's rhythm, in bays: the middle opening, the coupled supports either side of it, and the bay to the
 *  first regular column. Measured on Jack's frame DSC_7086 against the regular bays beside it (1.45, 0.5, 1.0),
 *  then trimmed on his frame from the dome, DSC_7159, where the eastern pavilions of both arms are seen square on:
 *  an end pavilion's pier stands 0.88 of a bay from the last regular column, its couple is 0.57 of a bay on that
 *  side and 0.45 at the arm's corner. ESTIMATED, good to about a twentieth of a bay at the ends; the middle
 *  pavilion's rhythm is from DSC_7086 alone (a tenth of a bay). */
export const PAV = { opening: 1.45, pair: 0.5, toRegular: 0.95, endToRegular: 0.88, endPair: 0.57, cornerPair: 0.45 } as const;
/** Regular columns between two pavilions, in each row: counted on DSC_7086 (sixteen columns and sixteen saints
 *  between the middle pavilion's and the eastern pavilion's arms, north arm). */
export const REGULAR = 16;

const HG = PAV.opening / 2;
/** The middle pavilion's four lines, east positive. */
export const U_MID_LINES = [-(HG + PAV.pair), -HG, HG, HG + PAV.pair];
/** The outermost line of the middle pavilion. */
export const U_MID = HG + PAV.pair;
/** The regular lines of the eastern half (the western half is the same, negative). */
export const U_REG = Array.from({ length: REGULAR }, (_, i) => U_MID + PAV.toRegular + i);
/** An end pavilion's four lines, from the one next to the regular columns to the arm's corner. */
export const U_E1 = U_REG[REGULAR - 1] + PAV.endToRegular;
export const U_END_LINES = [U_E1, U_E1 + PAV.endPair, U_E1 + PAV.endPair + PAV.opening, U_E1 + PAV.endPair + PAV.opening + PAV.cornerPair];
export const U_E4 = U_END_LINES[3];

/** The angle of a place along the south arm: radians from east toward south about the arm's centre. */
export const TH = (u: number) => Math.PI / 2 - u * BAY;
/** A point of the south arm in site coordinates (metres along the axis, metres south of it). */
export const pt = (r: number, u: number): [number, number] => [r * Math.cos(TH(u)), C + r * Math.sin(TH(u))];

export interface Support {
  u: number;
  r: number;
  kind: 'column' | 'pilaster';
  /** whose diameter it has: 0 to 3 */
  row: number;
}

/** Every support of one arm: 142 columns and 44 pilasters (Villani: "142 colonne ed i 44 pilastri"). The pavilions'
 *  fronts are as Jack's frames show them (the middle: four columns before four pilasters; the ends: pilaster,
 *  column, the opening, column, pilaster). How the rest of the 142 and the 44 divide among the pavilions' inner
 *  supports is ESTIMATED: the frames do not show it. */
export function supports(): Support[] {
  const out: Support[] = [];
  for (const sg of [1, -1]) {
    // the regular colonnade: four columns on each radius
    for (const u of U_REG) for (let k = 0; k < 4; k++) out.push({ u: sg * u, r: R[k], kind: 'column', row: k });
    // an end pavilion
    U_END_LINES.forEach((u0, i) => {
      const u = sg * u0;
      const flank = i === 0 || i === 3;
      out.push({ u, r: R_FRONT, kind: flank ? 'pilaster' : 'column', row: 0 });
      out.push({ u, r: R_BACK, kind: 'pilaster', row: 3 });
      // the pavilion's two flanks (the line beside the regular columns, and the arm's end): piers in the first and
      // fourth rows behind the front's and the back's
      if (flank) for (const k of [0, 3]) out.push({ u, r: R[k], kind: 'pilaster', row: k });
      if (i < 2) for (const k of [1, 2]) out.push({ u, r: R[k], kind: 'pilaster', row: k });
      // the middle aisle's columns: beside the opening, and on the eastern end's face (the western end opens into
      // the corridor)
      else if (i === 2 || sg === 1) for (const k of [1, 2]) out.push({ u, r: R[k], kind: 'column', row: k });
    });
  }
  // the middle pavilion: four columns standing forward, pilasters behind them in every row
  for (const u of U_MID_LINES) {
    out.push({ u, r: R_FRONT, kind: 'column', row: 0 });
    for (let k = 0; k < 4; k++) out.push({ u, r: R[k], kind: 'pilaster', row: k });
  }
  return out;
}

/** Where a saint stands on the inner balustrade: over each first-row column and each support of a pavilion's
 *  front. Forty-four an arm. */
export const U_SAINTS = [...U_REG, ...U_REG.map((u) => -u), ...U_MID_LINES, ...U_END_LINES, ...U_END_LINES.map((u) => -u)];
/** Where the pavilions' coats of arms stand (three an arm). */
export const U_ARMS = [0, (U_END_LINES[1] + U_END_LINES[2]) / 2, -(U_END_LINES[1] + U_END_LINES[2]) / 2];

export const LEVELS = (() => {
  const stylobate = ORDER.steps * ORDER.stepRise;
  const soffit = stylobate + ORDER.column;
  const terrace = soffit + ORDER.architrave + ORDER.frieze + ORDER.cornice;
  return { stylobate, soffit, terrace, rail: terrace + ORDER.balustrade };
})();
