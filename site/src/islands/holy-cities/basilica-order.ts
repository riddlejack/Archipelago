// St Peter's below the dome: the levels of the order that runs round the whole building, its mouldings as profiles,
// and how a run of wall is divided into bays. Shared by basilica.ts and basilica-front.ts; what is estimated is
// said in basilica.ts's header.

import { FLOOR_Y } from './frame';
import { BODY_GROUND_Y } from './levels';
import { FACADE } from './published';
import type { P2 } from './geom';
import type { Hole, Run } from './basilica-kit';

/** Metres above the basilica's floor. */
export const LEVELS = {
  /** the paving round the body */
  ground: BODY_GROUND_Y - FLOOR_Y,
  order: FACADE.column.height,
  entablature: 33.6,
  atticFoot: 33.75,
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
export const ENTABLATURE: P2[] = [[0, L.order], [0.55, L.order], [0.55, 29.3], [0.65, 29.3], [0.65, 31.2], [0.8, 31.2], [1.0, 31.5], [1.75, 32.3], [1.9, 32.9], [1.9, L.entablature], [0, L.atticFoot]];
export const atticCornice = (top: number): P2[] => [[0, L.atticCornice], [0.2, L.atticCornice], [0.55, 43.3], [0.7, 43.35], [0.7, L.terrace], [0.2, L.terrace], [0.2, top], [-0.45, top], [-0.45, L.terrace]];

