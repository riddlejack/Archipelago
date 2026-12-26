// WHAT IT TAKES TO SAY "FOUND IT" of a photo that doesn't say where it was taken.
import type { Hint } from './hills';

/** A sight's own camera, meters: of those said to be under 3 m off 97 in 100 were within 5, of those from 10 m up only half. */
const SURE = 10;

/** Whether something else than the photo's own lines says it was taken there too. Among the thousands of cameras round a guess one always fits the lines well: of 12 finds that
 *  the lines alone were sure of, in photos without a place, 11 were 27 m to 2.7 km off (blind, 2026-12-26). So such a find is shown as a question. And of an
 *  AI's sure spots that a second look did not come to as well 6 in 13 were right; of those that two came to, 23 in 25. */
export const vouched = (h: Hint | null, at: { lat: number; lon: number }): boolean =>
  !!h && (h.by === 'sight' ? h.spots[0].error < SURE : h.spots.some((s) => s.from && !s.once && Math.hypot(at.lat - s.lat, (at.lon - s.lon) * Math.cos((at.lat * Math.PI) / 180)) * 111195 < Math.max(s.from === 'map' ? 20 : 50, (s.from === 'map' ? 1.5 : 1) * s.error)));
