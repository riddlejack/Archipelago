// Hallstatt's island by where the eye is (November 6, 2026; Jack, November 5: "if I'm right next to a tree, I would
// expect to hear more of the tree kind of noises. And if I'm on the water, I would expect to hear more of the water
// noises"; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.2). The lake at dawn is glass and nearly
// silent; the dawn chorus is in the gardens and along the forest's edge; sound carries far over still water, so the
// far shore is faint but clear. The layers (scenes/zones.ts; the field: tools/sound/island-field.mjs):
// - THE CHORUS (a May dawn chorus in Central Europe, CC0; since November 6, zones-fixes, in place of the June forest
//   lake "whose leaves moved all through it": Jack, on Hallstatt, "I also don't think leaves make sense ... It was
//   spring ... The birds should be a little bit quieter"): the birds are on the land. Heard by one distance, the way
//   to the nearest land with birds on it: over the water the shore's (placed at its nearest point, so it pans), on the
//   land the height over it, and both together high over the water, so crossing the shore at any height changes
//   nothing at once (until November 6 the birds faded with height over 700 m over the water and 120 m over the land:
//   a 5 to 17 dB step at the shore up high). The birds are a carpet over the land, so the level is a carpet's heard
//   from that far (the power of a disc of sources of radius R heard from d off its middle: ln(1 + R^2/d^2), R 600 m,
//   full within 15 m): about -2 dB at 60 m, -7 at 300, -9 from the start view across the lake (490 m), -13 at 900 m up;
//   its highs by the distance (air 300); as many as the trees and the town are near (half in the open).
// - THE GARDENS (the room's spring birds, the marina's dawn chorus): the town's blackbirds and robins, by the share of
//   houses near, low over the town.
// - THE LAPPING (Lake Pukaki's still water, CC0): only within 25 m of the waterline and a few metres over it, from the
//   nearest edge (Jack, on the room: "there's a disproportionate amount of water noise, given that there's not really
//   much in the way of water movement"). None over the open lake.
// - THE AIR (synthesized, barely moving: 1 m/s from 160 degrees) over the land, a little more with height; over the
//   water a third of it (Jack: "there isn't really any wind on the water. It's pretty much just reflective and still":
//   the design's -14 dB of the open lake, and out there the far shores' birds are the loudest thing left).
// - THE WIND OF ALTITUDE (wind on rock, the Wyoming island's high recording, CC0): over 150 m above the ground and on
//   the peaks over 600 m, where the valley's sounds go dark and far. It is the intro flight's start, 2.5 km up.
// - THE BELLS (D13, Jack's "bells in, dropping off with distance"; a church striking 7 a.m. by Lake Como, CC-BY): the
//   hour struck from the lakefront's Evangelical tower each time the island's clock (the record of 06:00 to 08:30, out
//   and back) passes one, as many strokes as the hour, the parish church above answering. Since November 6 (zones-
//   fixes; the proxy: "the 07:00 bells strike about 97 s after landing, so most visitors never hear them"): every hour
//   the morning passes, not 07:00 alone; the island lands at 07:09 going forward, so the first is eight o'clock about
//   half a minute in, then seven on the way back. At most one a minute (08:00 is passed twice within 35 s at the
//   turn). The hour is the island's own, never faked. Heard far across still water: full within 150 m, -6 dB a
//   doubling past, air 200, so from the start view (870 m) a stroke stands a little over the birds. ?bells=0 leaves
//   them out.
// - UNDER THE WATER (zones-medium.ts): the air's layers through the surface, 14 dB down and dark, no wind; the lake's
//   own inside, a low slosh; and the crossing boat's propeller from wherever the boat is, which carries far under water
//   (as a diver hears a ship long before seeing it), its pitch with the boat's speed.
// THE CEILING (zones-medium.ts): the layers' sum at most a few dB over the start view, so the forest's birds and the
//   town's waterline stay inside the site's band.
// Off the slab (the intro's flight) every layer is the farther by the way off, 12 dB down at the flight's first view and
// nearer by the log of the distance; with the valley's fading by height, the high wind is heard first.
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { wind } from '../beds';
import { loopRecording } from '../recorded';
import { airHz, falloff, type Falloff } from '../space';
import { readSource } from '../../islands/touches/sources';
import { SHORE, LAKE } from './elevation';
import { BOAT, BOAT_FILES } from './hallstatt-boat';
import { switchedOff } from './emitters';
import { bedded, clamp01, fall, looped, recordings, shorePoint, smooth, zoneAt, zoneAtNew, zoneSound, type ZoneLayer, type ZoneState } from './zones';
import { ceiling, mediumAt, mediumNew, muffle, powerDb } from './zones-medium';

export const HALLSTATT_FILES = { chorus: 'hallstatt-dawn-740989.m4a', gardens: SHORE.spring, lap: LAKE.still, high: 'wy-high-135193.m4a', bell: 'hallstatt-bells-161187.m4a', prop: BOAT_FILES.outside };

/** The layers' levels (a recording levelled to RMS 0.1, on the island's trim: mix.ts PLACE island-high-places), set by
 *  measuring the island (tools/sound/emitters-check.mjs, the zones): the start view a few dB under the bed as it was
 *  (-27.2 LUFS: Jack's "the birds should be a little bit quieter"), the forest and the waterline at most 4 to 5 dB
 *  over it, the open lake 6 or more under the waterline. `trimDb` is the whole island's level, after the ceiling (so
 *  the ceiling's `ref` stays the start view's power before it): measured under the sound slot (zones-fixes-2, 04:46)
 *  the start view was -25.9 LUFS, 1.3 dB over the bed as it was, so the island comes down 5 dB to about -31. */
export const HZ = {
  chorus: 0.71, gardens: 0.2, lap: 0.22, air: 0.42, high: 0.32,
  /** the chorus's distance: a carpet of birds of radius R heard from d, full within d0; its highs by air */
  chorusFall: { R: 600, d0: 15, air: 300 },
  /** how many birds a shore holds, heard from out on the water (its own trees' share near it, this far out) */
  shoreMany: 0.8,
  /** the air over the open water, of the land's (Jack: "there isn't really any wind on the water. It's pretty much just
   *  reflective and still"; a third left the open lake only 3.5 dB under the start view, zones-fixes-2's run 5) */
  airOnWater: 0.2,
  /** the bell at its tower within bellFall.r0, against the bed's 1, before the trim; past r0 it falls `perDoubling` dB
   *  a doubling, not a point's 6: the still cold air over a lake at dawn carries a bell (as it carries the far shore's
   *  birds). Measured from the start view (870 m): at 0.7 on a point's law, no trim, a stroke peaked 0.8 dB under the
   *  birds' loudest moment; at 1.0 under the trim's -5, level with it (unheard over the birds' peaks). 0.95 at -5 dB a
   *  doubling: heard alone it peaked -28.6 LUFS (M), 2 dB over the bed's average and 2.6 under its loudest moment
   *  (run 5, ?bellsolo=1). 1.45: about 6.5 over the bed's average, 2 over its loudest moment. `bellMax` holds it near the
   *  towers (within about 430 m) to a stroke of about -20 LUFS (M), an event on a laptop, not a blast. */
  bell: 1.45, bellMax: 0.6, bellFall: { r0: 150, rMax: 4000, air: 200, perDoubling: 5 },
  /** the stroke's times in the recording (s): its seven strokes' onsets, read off the file (hallstatt-bells-161187) */
  strokes: [0.05, 2.36, 4.46, 6.56, 8.67, 10.78, 12.89], strokeEnd: 16.0,
  /** seconds after the lakefront's first stroke the parish church's begins; its level and pitch */
  answer: 2.6, answerDb: -3, answerRate: 0.94,
  /** the hours struck (minutes after 06:00) and the least time between two strikes (s) */
  hours: [0, 60, 120], spacing: 60,
  /** under the water: the lake's inside (the lapping, low) and the boat's propeller (its hum, low and slow) */
  deep: 0.1, deepHz: 220,
  prop: 2, propFall: { r0: 40, rMax: 2600, air: 400 } as Falloff, propHz: 520, propRate: 0.82,
  /** the ceiling: the sum at most `cap` dB over the start view (`ref`, its power as the ceiling reads it), `knee` as it is.
   *  At ratio 3 and cap 4.5 the forest read 2.3 LUFS over the start view and the town's waterline 1.0 (run 5, 8 s
   *  each): inside the dawn chorus barely louder than from across the lake (Jack: "if I'm right next to a tree, I would
   *  expect to hear more of the tree kind of noises"). Ratio 2 and cap 6 (run 6): the forest 3.1 over, the waterline
   *  1.6, still only 5 dB over the open lake. Ratio 1.6 and cap 7.5: about 1.5 dB more for both. `ref` is the start
   *  view's power with the stiller air on the water. */
  ceiling: { ref: -13.4, knee: 2.5, ratio: 1.6, cap: 7.5 },
  /** the whole island's level (dB), every layer, after the ceiling */
  trimDb: -5,
  /** off the slab (the intro's flight): farDb down at farMax m off, nothing within farR0 (the start view is 103 m off) */
  farDb: 12, farR0: 150, farMax: 4800,
};

/** The chorus's level by the way to the nearest birds (m): a carpet's (see above), 1 within d0. */
export function chorusReach(d: number, f = HZ.chorusFall): number {
  const dd = Math.max(d, f.d0);
  return Math.sqrt(Math.log(1 + (f.R / dd) ** 2) / Math.log(1 + (f.R / f.d0) ** 2));
}

type Clock = { clockState?: () => Record<string, unknown> };
const WINDS = new Set(['air', 'high']);
const UNSCALED = new Set(['bell lakefront', 'bell parish', 'prop', 'deep']);

export function hallstattZones(m: Mix, env: SceneEnv, bufs: Partial<Record<keyof typeof HALLSTATT_FILES, AudioBuffer | null>> = {}) {
  const c = m.ctx;
  const bellsOn = !switchedOff(env.query, 'bells');
  // (for the checks: ?bellsolo=1 silences every layer but the bells, so a stroke's own loudness can be read)
  const bellSolo = env.query.get('bellsolo') === '1';
  return zoneSound(m, 'high-places', async (f, layer) => {
    const B = await recordings(c, HALLSTATT_FILES, bufs);
    const chorus = layer('chorus'), gardens = layer('gardens'), lap = layer('lap'), air = layer('air'), high = layer('high');
    const deep = layer('deep'), prop = layer('prop');
    looped(c, B.chorus, chorus, 20);
    looped(c, B.gardens, gardens, 7);
    looped(c, B.lap, lap, 11);
    looped(c, B.high, high, 3);
    looped(c, B.lap, deep, 37);
    if (B.prop) {
      const r = loopRecording(c, B.prop, prop.input, { rms: 0.1, rate: HZ.propRate });
      r.out.gain.value = 1;
      prop.stops.push((at) => { try { r.stop(at); } catch {} });
    }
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
    const all: ZoneLayer[] = [chorus, gardens, lap, air, high, deep, prop, ...bells.map(([l]) => l)];
    const struck: { hour: number; strokes: number; at: number }[] = [];
    let liveSince = 0, lastMin: number | null = null, lastStrike = -Infinity;
    /** `n` strokes from a tower's layer at audio time t: the recording's strokes in order, the last one (with its whole
     *  ring) at the n-th stroke's time, past the seventh at the recording's own spacing */
    const strike = (l: ZoneLayer, n: number, t: number, rate: number) => {
      const S = HZ.strokes, gap = S[S.length - 1] - S[S.length - 2];
      const onset = (k: number) => (k < S.length ? S[k] : S[S.length - 1] + (k - S.length + 1) * gap);
      const seg = (from: number, to: number, when: number) => {
        const src = c.createBufferSource();
        src.buffer = B.bell;
        src.playbackRate.value = rate;
        const g = c.createGain();
        const len = (to - from) / rate, fade = 0.006;
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(1, when + fade);
        g.gain.setValueAtTime(1, when + len - fade);
        g.gain.linearRampToValueAtTime(0, when + len);
        src.connect(g).connect(l.input);
        src.start(when, from, to - from);
        src.onended = () => { try { src.disconnect(); g.disconnect(); } catch {} };
      };
      const lead = 0.03;
      // strokes 1..n-1, each with its ring up to the next (the seventh's again past it); then the last, whole
      for (let k = 0; k < n - 1; k++) {
        const from = S[Math.min(k, S.length - 1)] - lead;
        seg(from, from + onset(k + 1) - onset(k), t + (onset(k) - S[0]) / rate);
      }
      seg(S[S.length - 1] - lead, HZ.strokeEnd, t + (onset(n - 1) - S[0]) / rate);
    };
    const sp: [number, number] = [0, 0], med = mediumNew(), shoreAt = zoneAtNew();
    let pw: [number, number] = [0, 0], startDb = 0;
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
      shorePoint(f, e.x, e.z, at, sp);
      // THE CHORUS: the way to the nearest birds, over the water to the shore and up from the ground, as one
      const dB = Math.hypot(out, h);
      const here = out > 0 ? zoneAt(f, sp[0], sp[1], shoreAt) : at;
      const own = 0.5 + 0.5 * Math.max(here.canopy, here.crowd) ** 0.7;
      const many = own + (HZ.shoreMany - own) * smooth(0, 60, out);
      chorus.placed = out > 15; chorus.x = sp[0]; chorus.z = sp[1]; chorus.y = s.heightAt(sp[0], sp[1]) + 8;
      chorus.level = HZ.chorus * many * chorusReach(dB) * away;
      chorus.hz = airHz(dB, HZ.chorusFall.air);
      gardens.placed = false;
      gardens.level = HZ.gardens * at.crowd ** 0.7 / (1 + (h / 60) ** 2) * away;
      gardens.hz = airHz(h, HZ.chorusFall.air);
      // the lapping: the edge within 25 m, and within a few metres over the water
      const edge = Math.abs(at.shore);
      lap.placed = edge > 2; lap.x = sp[0]; lap.z = sp[1]; lap.y = f.h.level ?? 0;
      lap.level = HZ.lap * clamp01(1 - (edge - 3) / 22) * fall(Math.hypot(edge, h), 4, true) / (1 + (h / 12) ** 2);
      lap.hz = 18000;
      air.placed = false;
      air.level = HZ.air * (0.85 + 0.3 * smooth(20, 400, h)) * (1 - (1 - HZ.airOnWater) * smooth(5, 80, out)) * away;
      air.hz = 18000;
      high.placed = false;
      high.level = HZ.high * Math.max(smooth(150, 900, h), smooth(500, 900, s.ground)) * away;
      high.hz = 18000;
      // UNDER THE WATER: the air's layers through the surface; the lake's inside; the boat's propeller far
      mediumAt(s, med);
      muffle([chorus, gardens, lap, air, high], med, WINDS);
      deep.placed = false;
      deep.level = HZ.deep * med.under;
      deep.hz = HZ.deepHz;
      const fe = readSource('ferry');
      if (fe && fe.on[0] && med.under > 0) {
        prop.placed = true; prop.x = fe.p[0]; prop.y = (f.h.level ?? 0) - 1; prop.z = fe.p[2];
        const d = Math.hypot(e.x - fe.p[0], e.y - prop.y, e.z - fe.p[2]);
        const way = clamp01(fe.v[0] / BOAT.cruise);
        prop.level = HZ.prop * med.under * falloff(d, HZ.propFall) * (0.4 + 0.6 * way);
        prop.hz = Math.min(HZ.propHz, airHz(d, HZ.propFall.air));
      } else { prop.level = 0; prop.placed = false; }
      // THE CEILING: the sum a few dB over the start view at most
      pw = ceiling(all, { ...HZ.ceiling }, UNSCALED);
      startDb = powerDb(all, UNSCALED);
      // THE BELLS: each hour the island's morning passes, once it is live, at most one a minute
      const live = 'live' in document.documentElement.dataset;
      if (!live) liveSince = 0;
      else if (!liveSince) liveSince = s.now;
      const ck = (window as unknown as { __island?: { handle?: Clock | null } }).__island?.handle?.clockState?.()['high-places morning'] as [number, number] | undefined;
      const min = ck ? ck[0] : null;
      if (bells.length && live && liveSince && s.now - liveSince > 1000 && min != null && lastMin != null && lastMin !== min && s.now - lastStrike >= HZ.spacing * 1000) {
        const H = HZ.hours.find((hr) => (lastMin! - hr) * (min - hr) < 0 || (min === hr && lastMin !== hr));
        if (H !== undefined) {
          lastStrike = s.now;
          const n = 6 + Math.round(H / 60);
          struck.push({ hour: n, strokes: n, at: Math.round((s.now - liveSince) / 100) / 10 });
          const t = c.currentTime + 0.05;
          bells.forEach(([l], i) => strike(l, n, t + (i ? HZ.answer : 0), i ? HZ.answerRate : 1));
        }
      }
      lastMin = live ? min : null;
      for (const [l, p] of bells) {
        l.placed = true; l.x = p[0]; l.y = p[1]; l.z = p[2];
        const d = Math.hypot(e.x - p[0], e.y - p[1], e.z - p[2]);
        const bf = HZ.bellFall;
        const carry = d <= bf.r0 ? 1 : (bf.r0 / d) ** (bf.perDoubling / 6.02);
        l.level = Math.min(HZ.bellMax, HZ.bell * carry) * (1 - smooth(0.8 * bf.rMax, bf.rMax, d)) * (l === bells[1]?.[0] ? 10 ** (HZ.answerDb / 20) : 1);
        l.hz = airHz(d, HZ.bellFall.air);
      }
      muffle(bells.map(([l]) => l), med, WINDS);
      // THE ISLAND'S LEVEL: every layer, after the ceiling has read the sum
      const trim = 10 ** (HZ.trimDb / 20);
      for (const l of all) l.level *= trim;
      if (bellSolo) for (const l of all) if (!bells.some(([bl]) => bl === l)) l.level = 0;
    };
    return Object.assign(tick, {
      state: () => ({
        bells: { rung: struck.length, struck: struck.slice(-4), minute: lastMin == null ? null : Math.round(lastMin * 10) / 10, towers: bells.map(([, p]) => p) },
        under: { under: Math.round(med.under * 100) / 100, buried: Math.round(med.buried * 100) / 100, depth: Math.round(med.depth * 10) / 10 },
        ceiling: { overStart: Math.round(pw[0] * 10) / 10, after: Math.round(pw[1] * 10) / 10, powerDb: Math.round(startDb * 10) / 10 },
        trimDb: HZ.trimDb,
      }),
    });
  });
}

/** debug for the checks: the hours the morning strikes (minutes after 06:00) */
export const HALLSTATT_HOURS = HZ.hours;
