// Wyoming's island by where the eye is, and from where its sounds are (November 6, 2026; Jack, November 5: "If I'm next
// to the horses, I'd hear the horses moving. If I'm next to the water, I'd hear the water more", and on Abisko's, "There
// aren't different layers or directional sound"; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.6). The
// Snake River bend on 8 August 2025 at 16:08, a west wind of 3 m/s gusting 8, high summer. The island's five recordings
// (Jack's pick A of October 29, scenes/wyoming.ts) at the levels his pick has, by the bend's own field (wyoming_field.py:
// the river's distance, the sage's and the trees' shares, the water's surface), and now each from where it is
// (scenes/zones.ts; the cut's lattice and the intro's flight: tools/sound/island-field.mjs):
// - THE RIVER: from the nearest of its water (the field's distance to it, down its slope), panned by its bearing; behind
//   the bluff's edge (the lines to it and to the water past it under the ground, the engine's heightAt) 9 dB down and a
//   quarter of its highs, so stepping back from the edge of the bluff the river drops away and at the edge it opens.
//   All round in the water.
// - THE WADING WATER: within a few metres of the water, from its edge.
// - THE COTTONWOODS: the poplars' leaves as a spread source (the trees' share round the eye, each patch by its distance):
//   all round in a grove, from the grove's side outside it, and heard from 60 m off, where his pick was silent past 15.
// - THE SAGE: its wind all round on the terrace, from the terrace's side at its edge (the same spread).
// - THE OPEN WIND: with height, as his pick.
// - THE GRASSHOPPERS (TRP's wing snaps, Kamloops and the Alberta badlands, CC0): the day's insect, not crickets (the
//   design's): in the sage, low down, one now and then (every 6 to 20 s, the more sage the more often) flying up 3 to
//   25 m from the eye with the crackle of its wings, `2 -> 30 m`. Never high over the bend, never in the water.
// - A RAVEN (Nivatius's, Yellowstone, CC0): now and then (every one to three minutes) a croak from 200 to 600 m off and
//   40 to 90 m up, `20 -> 800 m, air 150`. ?raven=0 leaves it out.
// THE FLIGHT is heard from the film's camera (the zones' ear), coming in from 600 m east of the cut and 640 m up: the
// open wind first, every layer the farther by the log of the way off the cut (12 dB down at its first view), the river
// growing as it comes down to the bluff. Riders and elk are the emitters' (wyoming-emitters.ts), alongside.
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { soundData } from '../recorded';
import { airHz, placeAt, type Placed } from '../space';
import { bank, type BankSpec } from '../takes';
import { rng } from '../synth';
import { switchedOff } from './emitters';
import { placeSpread, spreadAround, type Spread } from './abisko-zones';
import { FIELD, fieldAt, LAYER_LEVEL, WYOMING_DEFAULT, WYOMING_SETS, worldToEN, wyomingMix, type FieldPoint, type WyomingLayer } from './wyoming';
import { clamp01, fall, looped, recordings, smooth, zoneSound, type ZoneState } from './zones';

/** The grasshoppers' and the raven's takes (the cutting script: ~/Documents/ChatGPT/Portfolio/builds/
 *  sound-islands-b-2026-11-06/work/bank.py; sources in CREDITS.md): a grasshopper's crackling flight (Kamloops, f/573934),
 *  its shorter snaps (the badlands, f/573935), and a raven's croaks (Yellowstone, f/519591). */
export const WY_BANK: BankSpec = {
  file: 'wy-sage-raven-bank.m4a',
  takes: [['flight', 0.3333, 1.95], ['flight', 2.6167, 2.85], ['flight', 5.8, 2.8], ['snap', 8.9333, 1.9], ['snap', 11.1666, 1.35], ['snap', 12.85, 1.3], ['snap', 14.4833, 0.9], ['snap', 15.7167, 0.65], ['snap', 16.7, 0.6], ['croak', 17.6334, 1.5], ['croak', 19.4667, 1.3], ['croak', 21.1, 1.55], ['croak', 22.9834, 1.45]],
};

/** The layers' levels over his pick's (wyoming.ts LAYER_LEVEL and the set's gains, kept), set by measuring the island
 *  (tools/sound/emitters-check.mjs, zones-wyoming): the start view as the bed was. */
export const WZ = {
  /** the river behind the ground: this much of it, and of its highs */
  hidden: 10 ** (-9 / 20), hiddenHz: 0.25,
  /** the spreads' rings (m) and bearings: the trees heard from 60 m, the sage's side from 30 */
  treeRings: [4, 8, 13, 19, 27, 37, 50, 64], sageRings: [3, 6, 10, 15, 22, 30], ways: 12,
  /** the trees' spread against his pick's near level (which was silent past 15 m, so never heard from his start view):
   *  twice it, so in a grove in the afternoon's gusts the cottonwoods' leaves are the loudest thing (at 1 the grove
   *  was 3.5 dB under the start view in the listening tour) */
  trees: 2,
  /** the grasshoppers: a take's level at 2 m (the bank's takes peak near 0 dBFS: a crackle close by is sharp), its
   *  falloff, how often (s, in full sage), and where (in sage of this share or more, under this height) */
  snap: 0.5, snapFall: { r0: 2, rMax: 30, air: 25 }, snapEvery: [6, 20], snapSage: 0.25, snapLow: 8,
  /** the raven: a croak's level at 20 m, its falloff, how often (s) */
  raven: 0.9, ravenFall: { r0: 20, rMax: 800, air: 150 }, ravenEvery: [60, 180], ravenFirst: [20, 50],
  /** off the cut (the intro's flight): farDb down at farMax m off, nothing within farR0 */
  farDb: 12, farR0: 60, farMax: 900,
};

type Way = { x: number; z: number };

export function wyomingZones(m: Mix, env: SceneEnv, bufs: Partial<Record<WyomingLayer | 'bank', AudioBuffer | null>> = {}, given?: Uint8Array | null) {
  const c = m.ctx;
  const { files: set = {}, gains = {} } = WYOMING_SETS[env.picks.wyoming ?? WYOMING_DEFAULT] ?? {};
  const ravenOn = !switchedOff(env.query, 'raven');
  const gainOf = (k: WyomingLayer) => gains[k] ?? LAYER_LEVEL[k];
  return zoneSound(m, 'wyoming', async (_f, layer) => {
    const { bank: bankBuf, ...layerBufs } = bufs;
    const [bend, B] = await Promise.all([
      given !== undefined ? Promise.resolve(given) : soundData(FIELD.file).catch(() => null),
      recordings(c, set as Record<WyomingLayer, string>, layerBufs),
    ]);
    if (!bend) return null;
    const f = bend as Uint8Array;
    const river = layer('river'), wade = layer('wade'), sage = layer('sage'), trees = layer('trees'), high = layer('high');
    const snaps = layer('grasshoppers'), raven = layer('raven');
    looped(c, B.river ?? null, river, 0);
    looped(c, B.wade ?? null, wade, 7.3);
    looped(c, B.sage ?? null, sage, 14.6);
    looped(c, B.trees ?? null, trees, 21.9);
    looped(c, B.high ?? null, high, 29.2);
    const takes = bank(c, WY_BANK, bankBuf);
    // the field at world (x, z): the bend's (east, north)
    const at = (x: number, z: number): FieldPoint => { const [e, n] = worldToEN(x, z); return fieldAt(f, e, n); };
    const share = (k: 'sage' | 'trees') => (x: number, z: number) => at(x, z)[k];
    const sageAt = share('sage'), treesAt = share('trees');
    const ts: Spread = { amp: 0, x: 0, z: 0, side: 0, d: 0 }, ss: Spread = { amp: 0, x: 0, z: 0, side: 0, d: 0 };
    const water: Way = { x: 0, z: 0 };
    /** the nearest of the river's water from (x, z), down the field's distance (world x = north - 1430, z = east + 1780) */
    const nearestWater = (x: number, z: number, d: number, out: Way): Way => {
      const e = FIELD.cell;
      const gx = at(x + e, z).river - at(x - e, z).river, gz = at(x, z + e).river - at(x, z - e).river;
      const l = Math.hypot(gx, gz);
      if (l < 1e-6) { out.x = x; out.z = z; return out; }
      out.x = x - (gx / l) * d; out.z = z - (gz / l) * d;
      return out;
    };
    /** how far the line from the eye down to the water passes under the ground: 0 clear .. 1 behind it (4 m or more) */
    const behind = (s: ZoneState, x: number, y: number, z: number): number => {
      const e = s.ear, run = Math.hypot(x - e.x, z - e.z);
      let worst = 0;
      for (let k = 1; k < 12; k++) {
        const u = k / 12;
        if (run * u < 4 || run * (1 - u) < 6) continue;
        worst = Math.max(worst, s.heightAt(e.x + (x - e.x) * u, e.z + (z - e.z) * u) - (e.y + (y - e.y) * u));
      }
      return smooth(0.5, 4, worst);
    };
    /** the river hidden from the eye: the nearest water behind the ground, and the water past it on the same bearing
     *  (10, 25, 50 m on, while it is water) too, so from up on the bluff the far side of the river counts when the edge
     *  hides the near bank's foot */
    const hiddenFrom = (s: ZoneState, w: Way, wl: number): number => {
      const e = s.ear, dx = w.x - e.x, dz = w.z - e.z, l = Math.hypot(dx, dz) || 1;
      let worst = behind(s, w.x, wl + 0.3, w.z);
      for (const k of [10, 25, 50]) {
        if (worst <= 0) break;
        const x = w.x + (dx / l) * k, z = w.z + (dz / l) * k, q = at(x, z);
        if (q.level == null) break;
        worst = Math.min(worst, behind(s, x, q.level + 0.3, z));
      }
      return worst;
    };
    const r = rng(1931);
    const P: Placed = { d: 0, pan: 0, behind: 0 };
    const seen = { x: NaN, y: NaN, z: NaN };
    let hid = 0, wl = 0, nextSnap = 0, snapEnd = 0, snapsHeard = 0, nextCroak = 0, croaks = 0;
    let fly: { x0: number; z0: number; x1: number; z1: number; y: number; t0: number; t1: number } | null = null;
    let last: { p: FieldPoint; L: ReturnType<typeof wyomingMix> } | null = null;
    const tick = (s: ZoneState) => {
      const e = s.ear, now = c.currentTime;
      const p = at(e.x, e.z), L = wyomingMix(p, e.y);
      last = { p, L };
      const away = 10 ** (-(WZ.farDb * clamp01(Math.log(Math.max(s.at.off, WZ.farR0) / WZ.farR0) / Math.log(WZ.farMax / WZ.farR0))) / 20);
      const muffle = L.under > 0 ? 18000 - 17400 * L.under : 18000;
      const inWater = p.level != null;
      // (the places round the eye, some 200 reads of the field, only when the eye has moved half a metre: most ticks it
      // is still, and the reads' garbage made the tick's longest 7.6 ms)
      const h = Math.max(0, e.y - p.ground);
      const moved = !(Math.hypot(e.x - seen.x, e.y - seen.y, e.z - seen.z) <= 0.5);
      if (moved) { seen.x = e.x; seen.y = e.y; seen.z = e.z; }
      // THE RIVER, from its nearest water (behind the bluff's edge, darker and down)
      const placedRiver = !inWater && p.river > 3;
      if (moved) {
        nearestWater(e.x, e.z, p.river, water);
        const w = at(water.x, water.z);
        wl = inWater ? (p.level ?? 0) : (w.level ?? w.ground);
        hid = placedRiver ? hiddenFrom(s, water, wl) : 0;
      }
      river.placed = placedRiver; river.x = water.x; river.z = water.z; river.y = wl;
      river.level = gainOf('river') * L.river * (1 - hid * (1 - WZ.hidden)) * away;
      river.hz = Math.min(muffle, L.riverHz * (1 - hid * (1 - WZ.hiddenHz)));
      wade.placed = placedRiver; wade.x = water.x; wade.z = water.z; wade.y = wl;
      wade.level = gainOf('wade') * L.wade * (1 - hid * (1 - WZ.hidden)) * away;
      wade.hz = muffle;
      // THE COTTONWOODS AND THE SAGE, each a spread round the eye
      if (moved) spreadAround(treesAt, e.x, e.z, h, WZ.treeRings, WZ.ways, ts);
      placeSpread(trees, e, ts);
      trees.level = gainOf('trees') * Math.max(L.trees, WZ.trees * ts.amp * (1 - L.under)) * away;
      trees.hz = Math.min(muffle, airHz(ts.d, 80));
      if (moved) spreadAround(sageAt, e.x, e.z, h, WZ.sageRings, WZ.ways, ss);
      placeSpread(sage, e, ss);
      sage.level = gainOf('sage') * L.sage * away;
      sage.hz = muffle;
      high.placed = false;
      high.level = gainOf('high') * L.high * away;
      high.hz = muffle;
      // THE GRASSHOPPERS: in the sage, low, one now and then
      const live = 'live' in document.documentElement.dataset;
      const low = !inWater && h < WZ.snapLow && p.sage >= WZ.snapSage;
      if (!nextSnap) nextSnap = now + WZ.snapEvery[0] * (0.5 + r());
      if (low && live && now >= nextSnap && now > snapEnd && takes.ready) {
        // a spot 3 to 25 m off in the sage (a few tries), the hopper flying 1 to 4 m from it
        for (let k = 0; k < 6; k++) {
          const a = r() * Math.PI * 2, d = Math.sqrt(9 + r() * (625 - 9));
          const x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d;
          if (at(x, z).sage < WZ.snapSage) continue;
          const b = a + (r() - 0.5) * 2.5, run = 1 + 3 * r();
          const y = s.heightAt(x, z) + 0.4;
          const kind = r() < 0.3 ? 'flight' : 'snap';
          const when = now + 0.3;
          const pl = takes.play(kind, snaps.input, when, { gain: 1 });
          if (pl) {
            fly = { x0: x, z0: z, x1: x + Math.cos(b) * run, z1: z + Math.sin(b) * run, y, t0: when, t1: pl.end };
            snapEnd = pl.end; snapsHeard++;
          }
          break;
        }
        const k = WZ.snapEvery[0] + (WZ.snapEvery[1] - WZ.snapEvery[0]) * r();
        nextSnap = now + k / Math.max(0.4, Math.min(1, p.sage / 0.6));
      }
      if (fly) {
        const u = clamp01((now - fly.t0) / Math.max(0.1, fly.t1 - fly.t0));
        snaps.placed = true; snaps.x = fly.x0 + (fly.x1 - fly.x0) * u; snaps.z = fly.z0 + (fly.z1 - fly.z0) * u; snaps.y = fly.y + 0.6 * Math.sin(Math.PI * u);
        placeAt(e, snaps.x, snaps.y, snaps.z, P);
        snaps.level = WZ.snap * fall(P.d, WZ.snapFall.r0) * (1 - smooth(0.8 * WZ.snapFall.rMax, WZ.snapFall.rMax, P.d)) * (1 - L.under);
        snaps.hz = Math.min(muffle, airHz(P.d, WZ.snapFall.air) * 1.5);
        if (now > fly.t1 + 0.5) fly = null;
      } else snaps.level = 0;
      // THE RAVEN: a croak far off now and then
      if (ravenOn) {
        if (!nextCroak) nextCroak = now + WZ.ravenFirst[0] + (WZ.ravenFirst[1] - WZ.ravenFirst[0]) * r();
        if (live && now >= nextCroak && takes.ready) {
          const a = r() * Math.PI * 2, d = 200 + 400 * r();
          raven.placed = true; raven.x = e.x + Math.cos(a) * d; raven.z = e.z + Math.sin(a) * d;
          raven.y = s.heightAt(raven.x, raven.z) + 40 + 50 * r();
          // (placed now, sounding a moment later: the layer glides to its place first)
          if (takes.play('croak', raven.input, now + 0.6, { gain: 1 })) croaks++;
          nextCroak = now + WZ.ravenEvery[0] + (WZ.ravenEvery[1] - WZ.ravenEvery[0]) * r();
        }
        if (raven.placed) {
          placeAt(e, raven.x, raven.y, raven.z, P);
          raven.level = WZ.raven * fall(P.d, WZ.ravenFall.r0) * (1 - smooth(0.8 * WZ.ravenFall.rMax, WZ.ravenFall.rMax, P.d)) * (1 - L.under);
          raven.hz = Math.min(muffle, airHz(P.d, WZ.ravenFall.air));
        }
      }
    };
    // debug for the checks and the islands' old debug (window.__wyomingSound.last())
    (window as unknown as { __wyomingSound?: unknown }).__wyomingSound = { at: (e: number, n: number) => fieldAt(f, e, n), last: () => last };
    return Object.assign(tick, {
      state: () => ({
        river: { d: last ? Math.round(last.p.river) : null, behind: Math.round(hid * 100) / 100, at: [Math.round(water.x), Math.round(water.z)] },
        trees: { amp: Math.round(ts.amp * 1000) / 1000, side: Math.round(ts.side * 100) / 100, d: Math.round(ts.d) },
        sage: { share: last ? Math.round(last.p.sage * 100) / 100 : null, side: Math.round(ss.side * 100) / 100 },
        grasshoppers: snapsHeard, croaks,
        next: { snap: Math.round((nextSnap - c.currentTime) * 10) / 10, croak: Math.round((nextCroak - c.currentTime) * 10) / 10 },
      }),
    });
  });
}
