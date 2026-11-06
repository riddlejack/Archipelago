// The islands' start views on this page, as Jack chose them: pasted from the unified review build with C on October
// 12, 2026, about 17:50 (docs/ideation/2026-10-12-islands-review-7.verbatim.md); Sand to sea's again on October 15
// (docs/ideation/2026-10-15-islands-review-9.verbatim.md). Each line goes to its island's
// `camera.start` before the mount (camera.ts, THE START VIEW), so the eye opens where he put it, the page's framing
// leaves it there (frame.ts, clearTheWords), and Enter's descent and the fallback's recordings (tools/ship/
// fallback-capture.mjs) start from it. `?eye=<a line>` still wins (engine.ts); `?start=def` opens on the island's own
// opening (its def's, as its lab page does). A line moves only on his word.
//
// The eye holds there until a hand moves it: no spawn turn (camera.ts, spawn; driftPeriod 0, as Australia's own since
// his review 5). The turn goes about the point at the window's centre, which from these views is far off: from High
// places' it carried the eye into the mountain within 4 s (22.7 m high, 25 m under the ground there; 770 m under at
// 16 s), from Sand to sea's down to 12 m over the cape's road in 30 s, from Holy Cities' 29 m off the façade's axis in
// 3 s (islands-ship-r7, October 12, on the unified build).
import type { IslandDef } from '../types';
import type { IslandId } from './words';

export const STARTS: Record<IslandId, string> = {
  // his intro flight's last view (October 29, evening: docs/ideation/2026-10-29-islands-review-evening.verbatim.md;
  // October 12's was 'abisko -4.27,2.02,63.41 h-10.2 p-0.7 f32')
  abisko: 'abisko 4.99,2.87,54.91 h-2.9 p-9.1 f32',
  // his intro flight's last view (October 29, evening; October 12's was 'australia 471.21,74.11,-116.24 h100.3 p-12.1 f32')
  // (November 6: the lookout cut grew inland, every position on it less (37.5, -45): this is October 29's 366.53, -152.11)
  australia: 'australia 329.03,11.75,-107.11 h120.6 p-6.4 f32',
  // his intro flight's last view, from the same eye turned a little left and up (November 5: "I want it to end up here
  // on this view": docs/ideation/2026-11-05-launch-day-recording-and-site-review.verbatim.md; October 29's was
  // 'sand-to-sea -302.51,219.86,-224.03 h-92.5 p-11.5 f30', review 9's of October 15 'sand-to-sea -273.86,213.94,-224.03
  // h-88.1 p-16.5 f30')
  'sand-to-sea': 'sand-to-sea -302.51,219.86,-224.03 h-93.8 p-9.3 f30',
  // his intro flight's last view (October 28: the start of live control; tools/ship/intros.mjs), so the island opens
  // where the intro hands over, with or without it; his of October 29, evening (October 28's was 'high-places
  // 2336.97,152.37,910.33 h66.9 p0.9 f30', October 12's 'high-places 1899.98,22.71,509.03 h74.2 p1.4 f30')
  'high-places': 'high-places 1994.99,57.47,681.07 h64.7 p-1.1 f30',
  // his intro flight's last view (October 29, evening; October 12's was 'holy-cities -33.15,63.78,305.17 h-4.4 p-9.8 f32')
  'holy-cities': 'holy-cities 6.34,2.55,129.02 h9.7 p2.0 f32',
  // his intro flight's last view (October 29, evening; October 12's was 'wyoming -100.80,-21.71,160.48 h7.5 p-7.9 f32')
  wyoming: 'wyoming -100.73,-21.71,160.50 h4.4 p-11.5 f32',
};

/** The def with his start view as its `camera.start` and no spawn turn (in place: a def's own code may hold it),
 *  unless the address asks for the def's own (`?start=def`) or the def has a line of its own. */
export function withStart(id: IslandId, def: IslandDef, q: URLSearchParams): IslandDef {
  if (q.get('start') === 'def' || def.camera?.start) return def;
  def.camera = { ...def.camera, start: STARTS[id], driftPeriod: 0 };
  return def;
}
