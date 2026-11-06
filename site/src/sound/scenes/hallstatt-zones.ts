// Hallstatt's island by where the eye is (November 6, 2026; Jack, November 5: "if I'm right next to a tree, I would
// expect to hear more of the tree kind of noises. And if I'm on the water, I would expect to hear more of the water
// noises"; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.2). The lake at dawn is glass and nearly
// silent; the dawn chorus is in the gardens and along the forest's edge; sound carries far over still water, so the
// far shore is faint but clear. The layers (scenes/zones.ts; the field: tools/sound/island-field.mjs):
// - THE CHORUS (the forest lake's birds and leaves, the island's recording since November 5): from the land. Over the
//   water it comes from the nearest shore (placed there, so it pans), fainter the farther out (a line along the shore,
//   -3 dB a doubling past 80 m) and darker (its highs by the distance, air 300: still air carries); on land all round, closer in the
//   trees and the gardens; quieter as the eye rises over them.
// - THE GARDENS (the room's spring birds): the town's blackbirds and robins, by the share of houses near.
// - THE LAPPING (Lake Pukaki's still water, CC0): only within 25 m of the waterline and a few metres over it, from the
//   nearest edge (Jack, on the room: "there's a disproportionate amount of water noise, given that there's not really
//   much in the way of water movement"). None over the open lake.
// - THE AIR (synthesized, barely moving: 1 m/s from 160 degrees) everywhere, a little more with height.
// - THE WIND OF ALTITUDE (wind on rock, the Wyoming island's high recording, CC0): over 150 m above the ground and on
//   the peaks over 600 m, where the valley's sounds go dark and far. It is the intro flight's start, 2.5 km up.
// - THE BELLS (D13, Jack's "bells in, dropping off with distance"; a church striking 7 a.m. by Lake Como, CC-BY): the
//   hour struck from the lakefront's Evangelical tower when the island's clock (the record of 06:00 to 08:30, out and
//   back) passes 07:00, the parish church above answering, `20 -> 3000 m, -6 dB a doubling, air 200`; once a visit,
//   and only once the island is live (the film's clock does not pass it). ?bells=0 leaves them out.
// Off the slab (the intro's flight) every layer is the farther by the way off, 12 dB down at the flight's first view and
// nearer by the log of the distance; with the valley's fading by height, the high wind is heard first.
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { wind } from '../beds';
import { airHz } from '../space';
import { SHORE, LAKE } from './elevation';
import { switchedOff } from './emitters';
import { bedded, clamp01, fall, looped, recordings, shorePoint, smooth, zoneSound, type ZoneLayer, type ZoneState } from './zones';

export const HALLSTATT_FILES = { chorus: SHORE.birds, gardens: SHORE.spring, lap: LAKE.still, high: 'wy-high-135193.m4a', bell: 'hallstatt-bells-161187.m4a' };

/** The layers' levels (a recording levelled to RMS 0.1, on the island's trim: mix.ts PLACE island-high-places), set by
 *  measuring the island (tools/sound/emitters-check.mjs, the zones): the start view as the island's bed was
 *  (-27.4 LUFS), the waterline and the trees up to 6 dB over it, the open lake 6 to 10 under. */
export const HZ = {
  chorus: 0.7, gardens: 0.24, lap: 0.16, air: 0.42, high: 0.32,
  /** the bell at 20 m from its tower, against the bed's 1 (a bell carries: +20 at 20 m, the design) */
  bell: 1.6, bellFall: { r0: 20, rMax: 3000, air: 200 },
  /** seconds after the lakefront's first stroke the parish church's begins; its level and pitch */
  answer: 2.6, answerDb: -3, answerRate: 0.94,
  /** 07:00 on the island's morning (minutes after 06:00) */
  hour: 60,
  /** off the slab (the intro's flight): farDb down at farMax m off, nothing within farR0 (the start view is 103 m off) */
  farDb: 12, farR0: 150, farMax: 4800,
};

type Clock = { clockState?: () => Record<string, unknown> };

export function hallstattZones(m: Mix, env: SceneEnv, bufs: Partial<Record<keyof typeof HALLSTATT_FILES, AudioBuffer | null>> = {}) {
  const c = m.ctx;
  const bellsOn = !switchedOff(env.query, 'bells');
  return zoneSound(m, 'high-places', async (f, layer) => {
    const B = await recordings(c, HALLSTATT_FILES, bufs);
    const chorus = layer('chorus'), gardens = layer('gardens'), lap = layer('lap'), air = layer('air'), high = layer('high');
    looped(c, B.chorus, chorus, 20);
    looped(c, B.gardens, gardens, 7);
    looped(c, B.lap, lap, 11);
    looped(c, B.high, high, 3);
    bedded(wind(c, air.input, { strength: 0.12, brightness: 0.25, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 83, level: 1, fadeIn: 0.01 }), air);
    // the bells: two towers, each its own layer placed at its top
    const tops = f.h.places ?? {};
    // (the Evangelical tower is the taller of the two churches by hand, 44 m over the lake; the parish church is Maria
    // am Berg above)
    const lakefront = (tops.churches ?? []).slice().sort((a, b) => b[1] - a[1])[0] ?? null;
    const parish = tops.maria?.[0] ?? null;
    const bells: [ZoneLayer, number[]][] = [];
    if (bellsOn && B.bell && lakefront) bells.push([layer('bell lakefront'), lakefront]);
    if (bellsOn && B.bell && parish && parish !== lakefront) bells.push([layer('bell parish'), parish]);
    let rung = 0, liveSince = 0, lastMin: number | null = null;
    const sp: [number, number] = [0, 0];
    const tick = (s: ZoneState) => {
      const { at, h, ear: e } = s;
      const off = at.off;
      // the way off the slab (the flight's 4.8 km in): the whole island the farther, FAR_DB down at the flight's first
      // view and evenly nearer by the log of the way off (so the flight comes in from quiet and grows all the way down,
      // not all at once at the end; Jack, November 5: "the noise is quieter and it gets progressively louder"); the
      // valley's layers fade with height besides, so the high wind is the flight's first sound
      const away = 10 ** (-(HZ.farDb * clamp01(Math.log(Math.max(off, HZ.farR0) / HZ.farR0) / Math.log(HZ.farMax / HZ.farR0))) / 20);
      // OVER THE WATER, the shore's distance; on land, 0
      const out = Math.max(0, -at.shore);
      const lift = 1 / (1 + (h / 700) ** 2);
      if (out > 0) {
        shorePoint(f, e.x, e.z, at, sp);
        chorus.placed = true; chorus.x = sp[0]; chorus.z = sp[1]; chorus.y = s.heightAt(sp[0], sp[1]) + 8;
        chorus.level = HZ.chorus * fall(out, 80, true) * lift * away;
        chorus.hz = airHz(Math.hypot(out, h), 300);
      } else {
        chorus.placed = false;
        chorus.level = HZ.chorus * (0.55 + 0.45 * Math.max(at.canopy, at.crowd) ** 0.7) / (1 + (h / 120) ** 2) * away;
        chorus.hz = 18000;
      }
      gardens.placed = false;
      gardens.level = HZ.gardens * at.crowd ** 0.7 / (1 + (h / 60) ** 2) * away;
      // the lapping: the edge within 25 m, and within a few metres over the water
      const edge = Math.abs(at.shore);
      shorePoint(f, e.x, e.z, at, sp);
      lap.placed = edge > 2; lap.x = sp[0]; lap.z = sp[1]; lap.y = f.h.level ?? 0;
      lap.level = HZ.lap * clamp01(1 - (edge - 3) / 22) * fall(Math.hypot(edge, h), 4, true) / (1 + (h / 12) ** 2);
      lap.hz = 18000;
      air.placed = false;
      air.level = HZ.air * (0.85 + 0.3 * smooth(20, 400, h)) * away;
      high.placed = false;
      high.level = HZ.high * Math.max(smooth(150, 900, h), smooth(500, 900, s.ground)) * away;
      // THE BELLS: the island's morning past 07:00, once a visit, the island live
      const live = 'live' in document.documentElement.dataset;
      if (!live) liveSince = 0;
      else if (!liveSince) liveSince = s.now;
      const ck = (window as unknown as { __island?: { handle?: Clock | null } }).__island?.handle?.clockState?.()['high-places morning'] as [number, number] | undefined;
      const min = ck ? ck[0] : null;
      if (bells.length && !rung && live && liveSince && s.now - liveSince > 1000 && min != null && lastMin != null && (lastMin - HZ.hour) * (min - HZ.hour) <= 0 && lastMin !== min) {
        rung++;
        const t = c.currentTime + 0.05;
        bells.forEach(([l], i) => {
          const src = c.createBufferSource();
          src.buffer = B.bell;
          src.playbackRate.value = i ? HZ.answerRate : 1;
          src.connect(l.input);
          src.start(t + (i ? HZ.answer : 0));
          src.onended = () => { try { src.disconnect(); } catch {} };
        });
      }
      lastMin = live ? min : null;
      for (const [l, p] of bells) {
        l.placed = true; l.x = p[0]; l.y = p[1]; l.z = p[2];
        const d = Math.hypot(e.x - p[0], e.y - p[1], e.z - p[2]);
        const g = d >= HZ.bellFall.rMax ? 0 : fall(d, HZ.bellFall.r0) * (1 - smooth(0.8 * HZ.bellFall.rMax, HZ.bellFall.rMax, d));
        l.level = HZ.bell * g * (l === bells[1]?.[0] ? 10 ** (HZ.answerDb / 20) : 1);
        l.hz = airHz(d, HZ.bellFall.air);
      }
    };
    return Object.assign(tick, { state: () => ({ bells: { rung, minute: lastMin == null ? null : Math.round(lastMin * 10) / 10, towers: bells.map(([, p]) => p) } }) });
  });
}

/** debug for the checks: when the morning next passes 07:00 */
export const HALLSTATT_HOUR = HZ.hour;
