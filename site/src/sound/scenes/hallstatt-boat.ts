// Hallstatt's crossing boat in sound (November 5, 2026; Jack: "it would be kind of cool if, in the islands, if you got
// closer and closer to the boat, and you'd have to be pretty close to hear it, but like, let's say you got really close
// to the boat, whatever would be an appropriate distance, you could kind of hear a boat hum or the engine hum. And then,
// if you got really close, it would sound like you were kind of standing on the boat as it was moving. I remember it's
// not like a disproportionately loud boat"; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md, 1.2).
//
// The boat is the ferry the island draws (islands/high-places/ferry.ts, its place written to touches/sources.ts
// 'ferry' as it is drawn): Hallstatt Markt to the Bahnhof and back at 3.2 m/s, lying at each landing between.
// - OUTSIDE, the engine heard across the water: a small ferry's diesel cruising (a recording, below), from the hull at
//   `10 -> 250 m, -6 dB a doubling, air 40`: clear within 50 m, a hum at 100 m, its highs gone first, nothing past 250 m.
//   The start view is 372 m from its nearest pass, so it is silent there, as he asked. At a landing it idles, 8 dB down
//   and a tenth lower in pitch; it comes up to its cruise with the boat's speed.
// - ON BOARD (the eye within 2 m of the hull, coming in from 8 m): the engine through the deck, low and steady (a
//   2-deck diesel ferry recorded on board, its wash in it), and the water along the hull with the boat's way (a bow
//   wave recorded close, at the speed's share), both all round the listener; the outside hum steps back under them.
// The distance is to the hull (a box 20 m long, 5.2 m across, to 6.5 m over the water), not its centre, so walking its
// deck from bow to stern sounds the same.
import { readSource } from '../../islands/touches/sources';
import type { Mix } from '../mix';
import { recording } from '../recorded';
import { db, warm, type Falloff, type Space } from '../space';
import { emitters, type Emitters } from './emitters';

/** The recordings (credits in site/public/_sound/CREDITS.md). */
export const BOAT_FILES = { outside: 'hallstatt-boat-703118.m4a', deck: 'hallstatt-deck-450554.m4a', hull: 'hallstatt-hull-360631.m4a' };

/** The levels (dB over a recording levelled to RMS 0.1, on the island's trim: mix.ts PLACE island-high-places) and the
 *  falloffs. Set by measuring the island (tools/sound/emitters-check.mjs): OUTSIDE at 10 m about 9.5 dB over the
 *  island's bed, on board the deck and the water together about 10 dB over it, so the engine rules on board (Jack,
 *  November 5, late night, on the island as it was: "I can barely hear it even when I'm right next to it. The dominant
 *  sound when I put the person or the camera inside of the boat is still the birds chirping ... We might even need to
 *  double the current volume"; first set at the design's +6 and +4). November 6: the zones' fixes (zones-fixes-2) left
 *  the island's bed 4 to 5 dB quieter at the start view and on the lake, so the hum across the water 3 dB down to keep
 *  its place against the bed (+9.5 dB at 10 m), and on board 2 dB up, the engine clearly over the lake's bed there
 *  (q9: about +12 dB). */
export const BOAT = {
  outside: { r0: 10, rMax: 250, air: 40 } as Falloff,
  outsideDb: 0,
  /** on board: in full within ON[0] metres of the hull, none past ON[1] (the design's 4 and 15 m, brought in: from 10 m
   *  off its side the boat is a boat going by, not a deck under the feet) */
  on: [2, 8] as [number, number],
  deckDb: 3,
  hullDb: -1,
  /** the outside hum's share left under the deck's on board */
  outsideOnBoard: 0.35,
  /** idle at a landing, and the engine's pitch there */
  idleDb: -8,
  idleRate: 0.9,
  cruise: 3.2,
};
/** The hull in its own frame (ferry.ts buildCrosser: the bow 9.5 m ahead of its centre, the flag at the stern 10.7 m
 *  aft, the upper cabin's roof about 5.5 m over the water). */
const HULL = { fore: 9.5, aft: 10.5, half: 2.6, top: 6.5, under: 1 };
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The boat's emitters, on the island's own mix (`m.beds` the island's input). `bufs` hands the recordings in (a
 *  render); without them the page fetches them. */
export function hallstattBoat(m: Mix, bufs: Partial<Record<keyof typeof BOAT_FILES, AudioBuffer | null>> = {}): Emitters {
  const c = m.ctx;
  const get = (k: keyof typeof BOAT_FILES) => (bufs[k] !== undefined ? Promise.resolve(bufs[k]!) : recording(c, BOAT_FILES[k]));
  return emitters(c, m.beds, 'hallstatt boat', async () => {
    const [outside, deck, hull] = await Promise.all([get('outside'), get('deck'), get('hull')]);
    await warm(c, [outside, deck, hull]);
    return (space: Space) => {
      const out = space.loop('boat outside', outside, BOAT.outside, { gainDb: BOAT.outsideDb, prio: 2 });
      // on board: no distance of their own (the weight is the distance's), all round the listener
      const near: Falloff = { r0: 1e6, rMax: 2e6, air: 1e6 };
      const deckL = space.loop('boat deck', deck, near, { gainDb: BOAT.deckDb, prio: 3, centred: true });
      const hullL = space.loop('boat hull', hull, near, { gainDb: BOAT.hullDb, prio: 3, centred: true });
      deckL.d = hullL.d = 0;
      let last = { dHull: Infinity, board: 0, speed: 0, leg: 0 };
      return {
        tick(sp) {
          const s = readSource('ferry');
          const e = sp.ear;
          if (!s || !s.on[0]) { out.level = deckL.level = hullL.level = 0; return; }
          const x = s.p[0], y = s.p[1], z = s.p[2];
          const speed = s.v[0], bx = s.v[2], bz = s.v[3];
          // the eye in the boat's frame: along the bow, across, and up from the water
          const rx = e.x - x, rz = e.z - z;
          const along = rx * bx + rz * bz, across = rx * -bz + rz * bx;
          const ea = Math.max(0, along - HULL.fore, -HULL.aft - along);
          const ec = Math.max(0, Math.abs(across) - HULL.half);
          const ev = Math.max(0, e.y - y - HULL.top, y - HULL.under - e.y);
          const dHull = Math.hypot(ea, ec, ev);
          const way = Math.max(0, Math.min(1, speed / BOAT.cruise));
          const engine = db(BOAT.idleDb * (1 - way));
          const board = 1 - smooth(BOAT.on[0], BOAT.on[1], dHull);
          // the outside hum from the hull's nearest point
          out.x = x; out.y = y; out.z = z;
          out.d = Math.max(dHull, 0.5);
          out.level = engine * (1 - (1 - BOAT.outsideOnBoard) * board);
          out.rate = BOAT.idleRate + (1 - BOAT.idleRate) * way;
          deckL.level = board * engine;
          deckL.rate = out.rate;
          hullL.level = board * way;
          hullL.rate = 0.85 + 0.15 * way;
          last = { dHull, board, speed, leg: s.v[1] };
        },
        state: () => ({ boat: { dHull: Math.round(last.dHull * 10) / 10, board: Math.round(last.board * 100) / 100, speed: Math.round(last.speed * 100) / 100, leg: last.leg } }),
      };
    };
  });
}
