// The Holy Cities island's ground levels: how high the paving stands at any point, metres above the paving at the
// obelisk's foot, in frame.ts's site coordinates (metres along the axis from the obelisk, east positive; metres
// south of it). One function, so the square, the colonnade, the corridors and the basilica's steps agree.
//
// PROVISIONAL (October 8, 2026). What it rests on: the Italian Wikipedia's "pendenza del 3%" between the obelisk
// and the façade ("Piazza San Pietro"), laid here over the straight square only (the piazza retta, from the oval's
// western edge to the foot of the basilica's steps); the oval itself is drawn level, which it is not quite (it
// falls gently to the obelisk); and the basilica's floor 3.75 m above the foot of its steps, which is the
// difference between the height long printed for the cross's top above the ground (136.57 m) and Letarouilly's
// plates 22 and 24 above the floor (132.75 m). No survey is behind any of the three. The open surface models
// (EU-DEM, SRTM, ASTER, read October 7) smear the basilica across the square and settle nothing.
import { OVAL, RISE } from './published';

/** Where the straight square starts to rise (the oval's western edge on the axis) and where it meets the steps. */
export const RETTA = { from: -OVAL.short / 2, to: -150 } as const;
/** The paving at the foot of the basilica's steps. */
export const STEPS_FOOT_Y = (RETTA.from - RETTA.to) * RISE;

/** The paving's height at a point of the site. */
export function groundY(along: number, _south = 0): number {
  if (along >= RETTA.from) return 0;
  if (along >= RETTA.to) return (RETTA.from - along) * RISE;
  return STEPS_FOOT_Y;
}
