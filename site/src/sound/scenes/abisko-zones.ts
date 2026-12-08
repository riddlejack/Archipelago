// Abisko's island by where the eye is (November 6, 2026; Jack, November 5, on this island: "The sounds are not louder
// when you're closer to them. There aren't different layers or directional sound. It works on the intro flight, but I
// want that for the entire island experience"; and "For Abisco, I'm happy with the environmental noise"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.3). Torneträsk's shore on the aurora night of 20 March 2025: a west
// wind of 4 m/s over the frozen lake, light snow, the ice far out booming now and then. The island's bed (his pick A)
// as layers (scenes/zones.ts; the field: tools/sound/island-field.mjs, 1 m cells, the ice 35% of the cut, the canopy from
// the pine at the vantage and the shore's scrub), the same synthesized wind and snow at the start view, and:
// - THE WIND (the bed's): everywhere, the stronger out on the open ice (the fetch: up to 2 dB 40 m out), a little down
//   in the shelter of the pine and the scrub, and giving way with height to the wind of altitude (the whole no louder
//   zoomed out than at the start view).
// - THE SNOW AND THE SPINDRIFT (the bed's): the hiss of snow carried over the crust and the flakes landing: a sound of
//   the ground, so the closer the ear is to the snow the louder (lying in it, 2 dB over the start view's 2.9 m; 10 m up,
//   9 dB under; gone by 40 m), and more of it over the glare ice than in the scrub.
// - THE PINE (wind in pine needles, CC BY 4.0): the soft roar of the Scots pine at the vantage and of the scrub pines, a
//   spread source (the canopy's share round the eye, each patch by its distance), heard from where the trees are:
//   standing under the pine it is over the wind, from the start view 64 m off it is under it.
// - THE FAR ICE (the bed's booms, Jack's pick B "boom"): each from a place out on the lake, beyond the cut where its
//   ice goes on (the field's edge on the ice), 120 m to 1.5 km off: panned from where it is, the nearer louder and less
//   dark; the far shore's echo as before.
// - THE WIND OF ALTITUDE (wind on rock, CC0): over 40 m up, as the eye is zoomed out over the slab.
// The intro flight keeps its FAR (islands.ts FAR_FLIGHT: Jack liked it, "the Abisko noise went from quieter to louder,
// so I appreciate that"): under the film the ear is the island's own, at the start view, and FAR brings it near.
// The visitor's crack (islands.ts cue 'island-ice') is heard from where the click landed: abiskoCrack, below.
import type { Mix } from '../mix';
import { snow, wind } from '../beds';
import { airHz, placeAt, type Ear, type Placed } from '../space';
import { iceCrackBuffer, type CrackKind } from '../shots';
import { biquad, gainNode, playBuffer, rng } from '../synth';
import { bank } from '../takes';
import { DOGS_BANK } from './abisko';
import { bedded, fall, looped, recordings, smooth, zoneAt, zoneAtNew, zoneSound, type Field, type ZoneLayer, type ZoneState } from './zones';

export const ABISKO_FILES = { pine: 'abisko-pine-849627.m4a', high: 'wy-high-135193.m4a' };

/** THE RESTING TEAM (the design 1.3's "moving thing", P1): the eight huskies on the ice between runs do what the
 *  island's team does (abisko/dogs.ts, its acts one dog at a time), and now they are heard doing it, from the dog that
 *  does it: the howler's howl in its two swells as its mouth opens into the O (dogs-acts.ts: 1.0 and 2.9 s after it
 *  sits), a yawn's whine as one stretches (0.9 s in), the ears and harness flapping as one shakes, a happy grumble as
 *  one rolls in the snow. The howl carries (`5 -> 800 m, -6 dB a doubling, air 120`, at 4 dB over the bed 5 m off:
 *  from the start view, 12 m from the team, a little under the bed); the rest only close (`2 -> 25 m`). The dogs' own
 *  voices are the room's (abisko.ts DOGS_BANK, all CC0). ?teamvoices=0 leaves them out, as ?emitters=off does (the checks' bed). */
export const TEAM = {
  /** each act's voice: the bank's kind, seconds into the act (from standing, the howl sits first: +1.0 s), its level
   *  (against the bed's 1 at the reference distance) and its falloff */
  voices: {
    howl: { kind: 'howl', at: [1.0, 2.9], gain: [1.6, 1.1], fall: { r0: 5, rMax: 800, air: 120 } },
    stretch: { kind: 'whine', at: [0.9], gain: [0.7], fall: { r0: 2, rMax: 25, air: 30 } },
    shake: { kind: 'shake', at: [0.08], gain: [0.8], fall: { r0: 2, rMax: 25, air: 30 } },
    roll: { kind: 'play', at: [0.6], gain: [0.5], fall: { r0: 2, rMax: 25, air: 30 } },
  } as Record<string, { kind: string; at: number[]; gain: number[]; fall: { r0: number; rMax: number; air: number } }>,
};

/** The layers' levels (the synthesized beds at their designed 1, a recording levelled to RMS 0.1; on the island's trim,
 *  mix.ts PLACE island-abisko), set by measuring the island (tools/sound/emitters-check.mjs, zones-abisko): the start
 *  view as the bed was. */
export const AZ = {
  wind: 1, snow: 0.8,
  /** the pine's sough standing in full canopy, and the spread's reach (m) */
  pine: 1.6, pineRings: [2, 4, 7, 11, 16, 23, 32], pineWays: 12,
  high: 0.3,
  /** the snow's ground: its level by the ear's height over the snow, 1 at the start view's 2.9 m */
  snowH: 6, snowAt: 2.9,
  /** the far ice: a boom at boomR0 m at this level (the old bed's booms were 0.12 on the fx bus, about 0.09 on this
   *  trim: at 300 m as before), every `every` s on average, 120 m to 1.5 km off; its echo on the wet send as before */
  boom: 0.18, boomR0: 150, boomAir: 220, boomMin: 120, boomMax: 1500, every: 30, first: 4, echo: 0.12 * 1.6,
};

/** A spread source round the eye (a canopy, a stand of trees), from a share over the ground: rings of `rings` metres,
 *  `ways` bearings, each sample's share times its patch's area over its squared distance (with the ear's height), the
 *  intensities summed. `amp` is the amplitude against standing in full canopy at its foot (1); (x, z) where its mass
 *  lies; `side` how one-sided it is (0 all round, 1 from one way). */
export interface Spread { amp: number; x: number; z: number; side: number; d: number }
export function spreadAround(share: (x: number, z: number) => number, ex: number, ez: number, h: number, rings: number[], ways: number, out: Spread): Spread {
  const r0 = rings[0];
  let I = share(ex, ez) * (Math.PI * r0 * r0) / (r0 * r0 + h * h), full = Math.PI;
  let vx = 0, vz = 0, wsum = 0, dsum = 0;
  for (let k = 1; k < rings.length; k++) {
    const r = rings[k], dr = (rings[Math.min(rings.length - 1, k + 1)] - rings[k - 1]) / 2;
    const area = (2 * Math.PI * r * dr) / ways;
    full += area / (r * r + r0 * r0) * ways;
    for (let i = 0; i < ways; i++) {
      const a = ((i + (k % 2) * 0.5) / ways) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      const s = share(ex + dx * r, ez + dz * r);
      if (s <= 0) continue;
      const w = s * area / (r * r + h * h + r0 * r0);
      I += w; vx += dx * w; vz += dz * w; wsum += w; dsum += w * r;
    }
  }
  out.amp = Math.sqrt(Math.max(0, I) / full);
  const l = Math.hypot(vx, vz);
  out.side = wsum > 0 ? l / wsum : 0;
  out.d = wsum > 0 ? dsum / wsum : 0;
  out.x = l > 0 ? ex + (vx / l) * out.d : ex; out.z = l > 0 ? ez + (vz / l) * out.d : ez;
  return out;
}

/** Place a layer at a spread's mass, panned by its one-sidedness: the point is set as far from the ear as the mass's
 *  mean distance but only `side` of it across, the rest above, so the pan is side x the bearing's. */
export function placeSpread(l: ZoneLayer, e: Ear, s: Spread): void {
  if (s.side < 0.05 || s.d < 0.5) { l.placed = false; return; }
  const ux = (s.x - e.x) / s.d, uz = (s.z - e.z) / s.d, across = s.side * s.d;
  l.placed = true;
  l.x = e.x + ux * across; l.z = e.z + uz * across;
  l.y = e.y + Math.sqrt(Math.max(0, s.d * s.d - across * across));
}

type Kind = 'wind' | 'still';

export function abiskoZones(m: Mix, kind: Kind = 'wind', bufs: Partial<Record<keyof typeof ABISKO_FILES | 'dogs', AudioBuffer | null>> = {}, o: { teamVoices?: boolean } = {}) {
  const c = m.ctx;
  return zoneSound(m, 'abisko', async (f, layer) => {
    const { dogs: dogsBuf, ...given } = bufs;
    const B = await recordings(c, ABISKO_FILES, given);
    const air = layer('wind'), sn = layer('snow'), pine = layer('pine'), high = layer('high'), ice = layer('ice far');
    // the bed's own beds, each into its layer at its designed level (abiskoIsland's, in islands.ts)
    if (kind === 'wind') {
      bedded(wind(c, air.input, { strength: 0.45, brightness: 0.35, whistle: 0.35, gustiness: 0.65, seed: 31, level: 1, fadeIn: 0.01 }), air);
      bedded(snow(c, sn.input, { density: 0.5, drift: 0.7, seed: 32, level: 1, fadeIn: 0.01 }), sn);
    } else bedded(wind(c, air.input, { strength: 0.14, brightness: 0.15, whistle: 0, gustiness: 0.4, speed: 0.5, seed: 33, level: 1, fadeIn: 0.01 }), air);
    looped(c, B.pine, pine, 9);
    looped(c, B.high, high, 3);
    const booms = farIce(c, f, ice, m.wet, kind === 'wind' ? AZ.every : 18);
    const voices = o.teamVoices === false ? null : restingTeam(c, layer('team'), dogsBuf);
    const tmp = zoneAtNew();
    const canopy = (x: number, z: number) => zoneAt(f, x, z, tmp).canopy;
    const sp: Spread = { amp: 0, x: 0, z: 0, side: 0, d: 0 };
    const tick = (s: ZoneState) => {
      const { at, h, ear: e } = s;
      // out on the ice, the way out from the shore (the fetch); in the trees' shelter
      const out = Math.max(0, -at.shore);
      spreadAround(canopy, e.x, e.z, h, AZ.pineRings, AZ.pineWays, sp);
      const shelter = sp.amp * (1 - smooth(4, 20, h));
      air.placed = false;
      // (with height the ice's gusts give way to the wind of altitude, the whole a little under the start view: zoomed
      // out over the slab the island is farther, as the intro flight's far start is quieter)
      air.level = AZ.wind * (0.94 + 0.18 * smooth(0, 40, out)) * (1 - 0.35 * smooth(15, 160, h)) * (1 - 0.15 * shelter);
      air.hz = 18000;
      // the snow: a sound of the ground (off the slab, the way off is as high)
      const hs = Math.max(h, at.off * 0.7);
      sn.placed = false;
      sn.level = AZ.snow * Math.min(1.3, (1 + (AZ.snowAt / AZ.snowH) ** 2) / (1 + (hs / AZ.snowH) ** 2)) * (0.85 + 0.15 * smooth(-5, -30, at.shore) + 0.1 * smooth(0, -5, at.shore)) * (1 - 0.3 * sp.amp);
      sn.hz = 18000;
      // the pine and the scrub: a spread source, from where they stand
      placeSpread(pine, e, sp);
      // (and fading with height: from 100 m up the needles are under the wind of altitude)
      pine.level = AZ.pine * sp.amp * (1 - smooth(25, 100, h));
      pine.hz = airHz(sp.d, 60);
      high.placed = false;
      high.level = AZ.high * smooth(40, 260, Math.max(h, at.off));
      high.hz = 18000;
      booms.tick(s);
      voices?.tick(s);
    };
    ice.stops.push(() => booms.stop());
    return Object.assign(tick, {
      state: () => ({ pine: { amp: Math.round(sp.amp * 1000) / 1000, side: Math.round(sp.side * 100) / 100, d: Math.round(sp.d * 10) / 10 }, ice: booms.state(), team: voices?.state() ?? null }),
    });
  }, { filmEar: false });
}

/** The far ice: booms from out on the lake, each from a place beyond the cut where the ice goes on, laid ahead on the
 *  clock and played into `l` (placed there) with the far shore's echo on `wet`. */
function farIce(c: BaseAudioContext, f: Field, l: ZoneLayer, wet: AudioNode, every: number) {
  const r = rng(77);
  // the bearings (from the cut's centre) of its edge where it is ice
  const { x0, z0, cell, nx, nz } = f.h, cx = x0 + ((nx - 1) * cell) / 2, cz = z0 + ((nz - 1) * cell) / 2;
  const ways: number[] = [];
  const t = zoneAtNew();
  for (let k = 0; k < 360; k += 3) {
    const a = (k * Math.PI) / 180, dx = Math.cos(a), dz = Math.sin(a);
    const s = Math.min(Math.abs(((nx - 1) * cell) / 2 / (dx || 1e-9)), Math.abs(((nz - 1) * cell) / 2 / (dz || 1e-9)));
    if (zoneAt(f, cx + dx * (s - 1), cz + dz * (s - 1), t).shore < 0) ways.push(a);
  }
  // (the boom's filters as the old bed's: far off a boom keeps its groan, low sound carries over ice)
  const dark = biquad(c, 'lowpass', 900, 0.6), thin = biquad(c, 'highpass', 60, 0.6);
  dark.connect(thin).connect(l.input);
  const wetLp = biquad(c, 'lowpass', 1200, 0.6), wetG = gainNode(c, AZ.echo);
  wetLp.connect(wetG).connect(wet);
  // (a boom's place held until its groan has ended, 3.2 s, so its tail is not moved to the next one's)
  let next = c.currentTime + AZ.first, placed: [number, number] | null = null, held = 0, heard = 0, last: { d: number; at: number[] } | null = null;
  const P: Placed = { d: 0, pan: 0, behind: 0 };
  const pick = (): [number, number] => {
    const a = ways.length ? ways[Math.floor(r() * ways.length)] + (r() - 0.5) * 0.15 : r() * Math.PI * 2;
    const d = AZ.boomMin * (AZ.boomMax / AZ.boomMin) ** r();
    return [cx + Math.cos(a) * d, cz + Math.sin(a) * d];
  };
  let stopped = false;
  // the next boom made ahead, off the tick (a boom's buffer is some 10 ms of synthesis): when the page is idle
  let ready: AudioBuffer | null = null, making = false;
  const make = () => {
    if (ready || making || stopped) return;
    making = true;
    const go = () => { making = false; if (!stopped) ready = iceCrackBuffer(c, { kind: 'boom' as CrackKind, strength: 0.3 + 0.5 * r(), seed: Math.floor(r() * 1000) }); };
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(go, { timeout: 3000 }); else setTimeout(go, 50);
  };
  make();
  return {
    tick(s: ZoneState) {
      if (stopped) return;
      // the next boom's place, set a second ahead so the layer has glided there when it sounds
      if (!placed && c.currentTime > held) placed = pick();
      if (!placed) return;
      l.placed = true; l.x = placed[0]; l.z = placed[1]; l.y = 1;
      placeAt(s.ear, l.x, l.y, l.z, P);
      l.level = AZ.boom * fall(P.d, AZ.boomR0);
      l.hz = Math.min(900, airHz(P.d, AZ.boomAir) * 3);
      if (c.currentTime + 1.2 < next) return;
      const buf = ready;
      if (!buf) { make(); return; }
      ready = null;
      const when = Math.max(next, c.currentTime + 0.05);
      playBuffer(c, buf, dark, when, {});
      playBuffer(c, buf, wetLp, when, {});
      held = when + buf.duration + 0.3;
      heard++;
      last = { d: Math.round(P.d), at: [Math.round(l.x), Math.round(l.z)] };
      next += every * (0.4 + 1.2 * r());
      placed = null;
      make();
    },
    state: () => ({ booms: heard, last, ways: ways.length }),
    stop() { stopped = true; wetG.gain.setTargetAtTime(0, c.currentTime, 0.3); setTimeout(() => { try { dark.disconnect(); thin.disconnect(); wetLp.disconnect(); wetG.disconnect(); } catch {} }, 1500); },
  };
}

/** The visitor's crack heard from where the click landed (the design 1.3: `10 -> 400 m, -6`, floored so a far click
 *  still answers): the level by the distance from the ear (full within CRACK.r0, 20 m, the start view's ice at hand, at
 *  the level it always had; -6 dB a doubling past it, never under CRACK.floorDb; nearDb over within `near` m, 0 since
 *  its 2 dB brought the crack's tail within 2 dB of the team it sends: default-check), panned by its bearing off the
 *  view (it was by the click's place across the window). */
export const CRACK = { r0: 20, floorDb: -14, near: 8, nearDb: 0 };
export function abiskoCrack(e: Ear, x: number, y: number, z: number): { gain: number; pan: number; d: number } {
  const P: Placed = { d: 0, pan: 0, behind: 0 };
  placeAt(e, x, y, z, P);
  const g = Math.max(fall(P.d, CRACK.r0), 10 ** (CRACK.floorDb / 20)) * (P.d < CRACK.near ? 10 ** ((CRACK.nearDb * (1 - P.d / CRACK.near)) / 20) : 1);
  return { gain: g, pan: Math.max(-0.8, Math.min(0.8, P.pan / 0.7 * 0.8)), d: P.d };
}

type Dogs = { state(): { state: string; acts: string[] }; dogs(): number[][] };
/** The resting team's voices (TEAM): each act a dog starts, read from the team ten times a second, voiced from that
 *  dog at the act's own moments, into `l` placed at the dog. */
function restingTeam(c: BaseAudioContext, l: ZoneLayer, given?: AudioBuffer | null) {
  const voices = bank(c, DOGS_BANK, given);
  const P: Placed = { d: 0, pan: 0, behind: 0 };
  let was: string[] = [], heard = 0, last: string | null = null;
  const queue: { when: number; kind: string; gain: number; dog: number; fall: { r0: number; rMax: number; air: number }; rate: number }[] = [];
  let now: { dog: number; until: number; gain: number; fall: { r0: number; rMax: number; air: number } } | null = null;
  return {
    tick(s: ZoneState) {
      const D = (window as unknown as { __dogs?: Dogs }).__dogs;
      const t = c.currentTime;
      if (!D) { l.level = 0; return; }
      const st = D.state();
      const acts = st.acts.map((a) => a.slice(a.indexOf(':') + 1));
      if (st.state === 'rest' && was.length === acts.length) {
        acts.forEach((k, i) => {
          const v = TEAM.voices[k];
          if (k === was[i] || !v) return;
          // (from standing the howler sits first: its howl a second later; the act was seen up to a tick late)
          const lead = k === 'howl' && was[i] === 'stand' ? 1.0 : 0;
          v.at.forEach((a, j) => queue.push({ when: t + lead + a - 0.05, kind: v.kind, gain: v.gain[j], dog: i, fall: v.fall, rate: k === 'howl' ? 0.92 : 1 }));
        });
      }
      if (st.state !== 'rest') queue.length = 0;
      was = acts;
      // the voices due within the next tick, played on the clock from their dog
      for (let q = queue.length - 1; q >= 0; q--) {
        const v = queue[q];
        if (v.when > t + 0.15) continue;
        queue.splice(q, 1);
        const pl = voices.play(v.kind, l.input, Math.max(t + 0.01, v.when), { gain: 1, rate: v.rate });
        if (pl) { now = { dog: v.dog, until: pl.end + 0.3, gain: v.gain, fall: v.fall }; heard++; last = `${v.dog}:${v.kind}`; }
      }
      if (now && t > now.until) now = null;
      if (!now) { l.level = 0; return; }
      const d = D.dogs()[now.dog];
      if (!d) return;
      l.placed = true; l.x = d[0]; l.y = d[1] + 0.6; l.z = d[2];
      placeAt(s.ear, l.x, l.y, l.z, P);
      l.level = now.gain * fall(P.d, now.fall.r0) * (1 - smooth(0.8 * now.fall.rMax, now.fall.rMax, P.d));
      l.hz = airHz(P.d, now.fall.air);
    },
    state: () => ({ heard, last, queued: queue.length }),
  };
}
