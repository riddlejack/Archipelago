// St Peter's below the dome: the levels of the order that runs round the whole building, its mouldings as profiles,
// and how a run of wall is divided into bays. Shared by basilica.ts and basilica-front.ts; what is estimated is
// said in basilica.ts's header.

import { FLOOR_Y } from './frame';
import { BODY_GROUND_Y } from './levels';
import { FACADE } from './published';
import type { P2 } from './geom';
import type { Hole, Run } from './basilica-kit';

/** Metres above the basilica's floor.
 *  (Version 5, November 29, 2026) THE ORDER STANDS ON PLINTHS: `base` is their top, where the bases' lower torus
 *  begins, and the order's top, its entablature and the attic's foot are 1.2 to 0.7 m higher than they were; the attic is
 *  that much lower, and the terrace and the balustrade stay (the PST LiDAR has the terrace behind the balustrade at 54.4 m
 *  over the obelisk's paving, 44.2 over the floor; the Vatican's 45.5 m to the rail). FROM: his DSC_6834 through the camera
 *  solved with the lens's bend (tools/solve/height of rome-colour-2026-11-29: plinths' top 0.95 m, the capitals' rings 25.65,
 *  the columns' tops 28.95, the entablature's top 34.6), the CC0 frontal "Fassade des Petersdoms 1" through its own fitted
 *  camera (1.1, 26.0, 29.4, 35.1), and Ferrabosco's plate XV, 1684, public domain, at the scale its columns stand in the survey
 *  (1.1, 25.2, 28.5, 34.3). The published 27.48 m is the column from its lower torus to its abacus, without the plinth: here
 *  27.7, the mean of the four. */
export const LEVELS = {
  /** the paving round the body */
  ground: BODY_GROUND_Y - FLOOR_Y,
  base: 1.0,
  order: 28.7,
  entablature: 34.35,
  atticFoot: 34.5,
  atticCornice: 42.7,
  terrace: 43.9,
  parapet: 44.9,
  balustrade: FACADE.height,
  eaves: 45.6,
  ridge: 49.25,
} as const;
const L = LEVELS;

/** How a run is divided: where its pilasters stand, and the openings of the order's storey and of the attic. */
export function bays(run: Run): { pil: number[]; order: Hole[]; attic: Hole[] } {
  const pil: number[] = [], order: Hole[] = [], attic: Hole[] = [];
  const bay = (c: number, clear: number) => {
    if (clear >= 3.4) {
      const a = Math.min(1.7, clear / 2 - 0.7), b = Math.min(2.2, clear / 2 - 0.55);
      order.push({ s0: c - a, s1: c + a, y0: 2.6, y1: 9.4 }, { s0: c - b, s1: c + b, y0: 13.2, y1: 22.4 });
      attic.push({ s0: c - 1.35, s1: c + 1.35, y0: 36.0, y1: 40.6, depth: 0.6 });
    } else if (clear >= 1.9) {
      for (const y of [3.2, 11.4, 19.6]) order.push({ s0: c - 0.75, s1: c + 0.75, y0: y, y1: y + 4.6, depth: 0.55, niche: true });
    }
  };
  if (run.line.length > 2) {
    const c = run.L / 2;
    for (const d of [6.4, 11.8, 24.6]) if (d + 1.6 < c) pil.push(c - d, c + d);
    bay(c, 10);
    for (const sgn of [-1, 1]) {
      bay(c + sgn * 9.1, 2.6);
      if (18.2 + 2.6 < c) bay(c + sgn * 18.2, 10);
    }
  } else if (run.L >= 7.5) {
    const e = 1.9, nb = Math.max(1, Math.round((run.L - 2 * e) / 9.4)), sp = (run.L - 2 * e) / nb;
    for (let k = 0; k <= nb; k++) pil.push(e + k * sp);
    for (let k = 0; k < nb; k++) bay(e + (k + 0.5) * sp, sp - FACADE.column.diameter);
  } else if (run.L >= 3.4) pil.push(run.L / 2);
  return { pil, order, attic };
}

/** The mouldings that run round the body: (out from the wall's face, up). */
export const PLINTH: P2[] = [[0.9, L.ground - 0.6], [0.9, -0.35], [0.78, 0], [0, 0]];
export const ENTABLATURE: P2[] = [[0, L.order], [0.55, L.order], [0.55, 30.5], [0.65, 30.5], [0.65, 32.6], [0.8, 32.6], [1.0, 32.9], [1.75, 33.4], [1.9, 33.85], [1.9, L.entablature], [0, L.atticFoot]];
export const atticCornice = (top: number): P2[] => [[0, L.atticCornice], [0.2, L.atticCornice], [0.55, 43.3], [0.7, 43.35], [0.7, L.terrace], [0.2, L.terrace], [0.2, top], [-0.45, top], [-0.45, L.terrace]];

