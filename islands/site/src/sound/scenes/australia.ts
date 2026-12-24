// Australia's room in sound (November 5, 2026), Jack's picks of October 29 (verbatim in
// docs/ideation/2026-10-29-voice-sound-and-film-versions.verbatim.md, moment 10): "I like the sound of A for the
// actual surf ... when the water is on screen, or when we're on the beach, and then I think I like C for the sound of
// the transition and the light rain". So, cross-fading with the scroll (passages.ts):
// - the opener, the Apostles from the clifftop: the surf below, far and dark;
// - the way into the library: the surf darkens and goes, and the reading room's hush comes in, low;
// - the water's iris and the coast: the surf (A) opening with the iris, whole on the beach, the wind on the heath
//   under it;
// - the fog to the Blue Mountains (C): no rush; the surf goes dark and quiet as the fog bank rises, and the light rain
//   on the valley's trees comes in;
// - the valley: the rain (C's light shower), thinning under the colophon.
// November 5, evening (Jack: "Right now there is ocean noise coming when I'm in the Australia library. So maybe like
// hushed whispers or a faint sound of a page turning or the faint sound of someone typing, like very faint. But it
// should be quiet like a library"). The passages were right (the surf is gone by the library's top: its weight 0 there,
// tools/sound/default-check.mjs logs it), but the library's own hush was a band of filtered noise, and a band of noise
// is what surf sounds like. The reading room is now three recordings, all CC0 (sources in CREDITS.md): students
// whispering in the Oval Room of the Bibliothèque nationale (a domed reading room, as the State Library's La Trobe
// Reading Room is), a quiet university library's pages, pens and chairs, and one person typing, fainter still.
import { rain, sage, surf } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { fetchedLayer } from '../recorded';
import { biquad } from '../synth';
import { bank, logToy, type BankSpec } from '../takes';
import { every, middle, onPage, weightAt } from './passages';

export type AustraliaPassage = 'far' | 'library' | 'sea' | 'rain';
/** Each layer's share at its passage: set by measuring each passage alone (tools/sound/samples.ts level-australia-*). */
export const AUSTRALIA_MIX = { far: 0.71, sea: 1, heath: 0.3, hush: 0.2, rain: 1.13 };

/** The reading room's recordings (under /_sound/) and their shares of the library's level: the whispers its ground,
 *  the pages and chairs a little under them, the typing faint. */
export const LIBRARY = {
  files: { whispers: 'library-whispers-742477.m4a', pages: 'library-pages-620683.m4a', typing: 'library-typing-455682.m4a' },
  shares: { whispers: 1, pages: 0.7, typing: 0.3 },
};
export type LibraryLayer = keyof typeof LIBRARY.files;

/** The room's beds for given passage weights (0..1 each); shared by the room and the level renders, which hand the
 *  library's recordings in (`library`; null leaves one silent). */
export function australiaBeds(m: Mix, o: { library?: Partial<Record<LibraryLayer, AudioBuffer | null>> } = {}) {
  const c = m.ctx;
  // the surf as his pick A was rendered (moment 10: distance 0.35, a wave every 7 s), through a low-pass that closes
  // as it goes far or under the fog
  const lp = biquad(c, 'lowpass', 12000, 0.5);
  lp.connect(m.beds);
  const sea = surf(c, lp, { distance: 0.35, period: 7, level: 0 });
  const heath = sage(c, m.beds, { strength: 0.25, gustiness: 0.6, seed: 102, level: 0 });
  // the reading room: whispers, pages and chairs, a little typing; no air moving
  const layers = (Object.keys(LIBRARY.files) as LibraryLayer[]).map((k, i) => [k, fetchedLayer(c, LIBRARY.files[k], m.beds, { buffer: o.library ? (o.library[k] ?? null) : undefined, rms: 0.1, fade: 2, offset: i * 11 })] as const);
  const hush = { set(v: number, s = 0.8) { for (const [k, l] of layers) l.set(v * LIBRARY.shares[k], s); }, stop(s = 1) { for (const [, l] of layers) l.stop(s); } };
  // C's light rain on the valley's trees
  const shower = rain(c, m.beds, { heavy: 0.3, leaves: 0.8, seed: 93, level: 0 });
  const last = { far: -1, library: -1, sea: -1, rain: -1 };
  return {
    set(w: Partial<Record<AustraliaPassage, number>>, s = 0.8) {
      const far = w.far ?? 0, lib = w.library ?? 0, open = w.sea ?? 0, wet = w.rain ?? 0;
      if (Math.abs(far - last.far) + Math.abs(lib - last.library) + Math.abs(open - last.sea) + Math.abs(wet - last.rain) < 0.004) return;
      Object.assign(last, { far, library: lib, sea: open, rain: wet });
      sea.set(Math.max(far * AUSTRALIA_MIX.far, open * AUSTRALIA_MIX.sea), s);
      // dark as it goes: 350 Hz gone, 12 kHz open (the far surf from the clifftop at most 2.7 kHz)
      const lit = Math.max(open, far * 0.45);
      lp.frequency.setTargetAtTime(350 + 11650 * lit * lit, c.currentTime, Math.max(0.01, s) / 3);
      heath.set(open * AUSTRALIA_MIX.heath, s);
      hush.set(lib * AUSTRALIA_MIX.hush, s);
      shower.set(wet * AUSTRALIA_MIX.rain, s);
    },
    stop(s = 1) { for (const b of [sea, heath, hush, shower]) b.stop(s); },
  };
}

/** The gull on the sand (November 5, 2026, night; Jack: "the sound of you know corn kind of scattering if you threw
 *  it, the sound of it pecking wouldn't be too loud ... the sound of its wings flapping as it flies"). All CC0, sources
 *  in CREDITS.md: single seeds dropped on a table top (Wigglesworth, f/833732) and a bird pecking grain in a wooden
 *  feeder (bruno.auzet, f/727299), both low-passed toward sand; a raven's wingbeats overhead (JamesOC, f/86883), each
 *  beat alone. No call: the gull's long call comes on its own clock, not from the visitor's hand, and its drawing has
 *  it silent. */
export const GULL_BANK: BankSpec = {
  file: 'australia-gull-bank.m4a',
  takes: [['chip', 0.05, 0.09], ['chip', 0.44, 0.09], ['chip', 0.83, 0.09], ['chip', 1.22, 0.09], ['chip', 1.61, 0.09], ['peck', 2.0, 0.15], ['peck', 2.45, 0.0988], ['peck', 2.8488, 0.13], ['peck', 3.2788, 0.14], ['wing', 3.7188, 0.41], ['wing', 4.4288, 0.43], ['wing', 5.1588, 0.41], ['wing', 5.8688, 0.33], ['wing', 6.4988, 0.35], ['wing', 7.1488, 0.35]],
};
/** Their levels on the fx bus (1 a take as cut), measured over the coast's surf (tools/sound/default-check.mjs): a
 *  chip's tick soft (the 5 to 7 of a toss a light patter), lighter again where it settles after a bounce; a peck soft;
 *  a wingbeat at the strip a few dB over the surf, the hard beats of the take-off run and the landing's braking a
 *  little louder, quieter and darker as it climbs away (the flight's scale `k`, 1 at the strip). All 3 dB down from the
 *  first cut (x0.7, November 5, late): on the combined build the gull's loudest moment stood 5.1 dB over the surf's,
 *  past default-check's 3 dB. */
export const GULL_SOUND = { chip: 1.19, chipAgain: 0.45, peck: 1.33, wing: 1.09, wingHard: 1.23, wet: 0.03 };

/** The gull's call as it comes back in for more of the visitor's grain (November 6, 2026; Jack, the night before,
 *  verbatim §10: "a little caw maybe as it comes back in when you throw more grain"): one short call as its return
 *  glide comes into the window, only on a return the visitor's seed brought about (the room's rule: its own flights,
 *  the cameo's and the fog's, stay silent, and so does the long call it gives standing, on its own clock). A
 *  black-headed gull's (the silver gull's own genus, Chroicocephalus, the same harsh "kee-arr"), calling at the
 *  Baltic's shore while it waited for almonds to be thrown (Fania_Katz, f/848876, CC0; CREDITS.md): four calls, its
 *  shore's wind and waves high-passed and de-noised. `gain` on the fx bus, quieter and darker than near (the bird is
 *  above the strip, coming down to it): a little over the coast's surf. */
export const CAW_BANK: BankSpec = { file: 'australia-gull-caw-848876.m4a', takes: [['caw', 0.05, 0.47], ['caw', 0.82, 0.41], ['caw', 1.53, 0.55], ['caw', 2.38, 0.54]] };
export const CAW_SOUND = { gain: 1.15, lowpass: 6500, wet: 0.08 };

/** The gull's sounds (the room, and a render handing its banks in). `pan` -1..1; `age` how long ago it happened (s). */
export function gullSounds(m: Mix, given?: AudioBuffer | null, givenCaw?: AudioBuffer | null) {
  const c = m.ctx;
  const b = bank(c, GULL_BANK, given);
  const cb = bank(c, CAW_BANK, givenCaw);
  let burstAt = -1, burstN = 0;
  const at = (age: number) => Math.max(c.currentTime, c.currentTime - age + 0.005);
  return {
    chip(pan: number, v: number, again: boolean, age = 0) {
      const t = c.currentTime;
      // a toss's 5 to 7 chips land within a tenth of a second, and those that bounce settle a tenth later: at most
      // fourteen ticks a toss (a hammered click is not a hailstorm)
      if (t - burstAt > 0.4) { burstAt = t; burstN = 0; }
      if (++burstN > 14) return;
      const k = Math.min(1, Math.max(0.35, v / 90));
      const gain = GULL_SOUND.chip * k * (again ? GULL_SOUND.chipAgain : 1);
      const r = b.play('chip', m.fx, at(age), { gain, pan, rate: 0.85 + 0.25 * Math.random(), lowpass: again ? 2200 : 3200 });
      if (r) logToy({ name: 'gull', kind: again ? 'chip-again' : 'chip', take: r.take, at: at(age), gain });
    },
    peck(pan: number, age = 0) {
      const r = b.play('peck', m.fx, at(age), { gain: GULL_SOUND.peck, pan, rate: 0.9 + 0.15 * Math.random(), lowpass: 2600 });
      if (r) logToy({ name: 'gull', kind: 'peck', take: r.take, at: at(age), gain: GULL_SOUND.peck });
    },
    wing(pan: number, k: number, hard: boolean, age = 0) {
      const gain = (hard ? GULL_SOUND.wingHard : GULL_SOUND.wing) * Math.max(0.08, k);
      const r = b.play('wing', m.fx, at(age), { gain, pan, rate: (hard ? 1.02 : 0.9) + 0.08 * Math.random(), lowpass: 2500 + 9500 * k, wet: m.wet, wetGain: GULL_SOUND.wet });
      if (r) logToy({ name: 'gull', kind: hard ? 'wing-hard' : 'wing', take: r.take, at: at(age), gain });
    },
    /** its call coming back in; `k` its flight's scale (1 at the strip: nearer is louder and brighter) */
    caw(pan: number, k = 0.6, age = 0) {
      const near = Math.max(0.3, Math.min(1, k));
      const gain = CAW_SOUND.gain * near;
      const r = cb.play('caw', m.fx, at(age), { gain, pan, rate: 1.04 + 0.08 * Math.random(), lowpass: CAW_SOUND.lowpass * (0.6 + 0.4 * near), wet: m.wet, wetGain: CAW_SOUND.wet });
      if (r) logToy({ name: 'gull', kind: 'caw', take: r.take, at: at(age), gain });
    },
  };
}

/** The reading room's lamps (November 6, 2026; Jack, the night before, verbatim §10: "when you hover over the little
 *  lamps, there's little like lamp switch clicks that turn on one for each individual dot that you illuminate"): each
 *  lamp the visitor's hand lights clicks its switch as it comes on (pages/photography/australia/_library-passage.ts
 *  cues it with the lamp's warm-up delay). All CC0, sources in CREDITS.md: a floor lamp's pull-chain switch (Filmscore,
 *  f/828772), the first click of three yanks, and three small lamp switches turned on (ftpalad, f/119920 to f/119922),
 *  the mains hum high-passed out. Quiet, in the room's space, a touch darker than close to (the plan is the room seen
 *  from above). Every lamp clicks, none is dropped (November 6; Jack: "one for each individual dot that you illuminate or
 *  that gets illuminated", and of the candles, "If I start spam clicking, it just goes silent instead of having a bunch
 *  of them play"): the page paces the lamps themselves to the clicks (_library-passage.ts pacer: never two at once,
 *  34 to 70 ms apart), so each click is played when its lamp comes on, each a little softer the more came in the half
 *  second before it (to `floor` of its level: a sweep is a quick run of switches, not a louder one). The room lighting
 *  itself, and the readers' lamps, click `soft`: quieter, darker and farther into the room's space. */
export const LAMP_BANK: BankSpec = { file: 'australia-lamps-bank.m4a', takes: [['click', 0.05, 0.17], ['click', 0.52, 0.17], ['click', 0.99, 0.17], ['click', 1.46, 0.17], ['click', 1.93, 0.17], ['click', 2.4, 0.19]] };
export const LAMP_SOUND = { gain: 1.6, lowpass: 7500, wet: 0.12, floor: 0.45, soft: { gain: 0.36, lowpass: 3800, wet: 0.24 } };

export function lampSounds(m: Mix, given?: AudioBuffer | null) {
  const c = m.ctx;
  const b = bank(c, LAMP_BANK, given);
  const recent: number[] = [];
  // every click played, for the checks (window.__lampClicks; the toys' own log keeps only the last 60)
  const played: { at: number; soft: boolean }[] = [];
  if (typeof window !== 'undefined') (window as unknown as { __lampClicks?: () => typeof played }).__lampClicks = () => played.slice();
  // (the page paces its lamps 34 ms apart or more on its own clock; carried onto the context's, a frame's lateness can
  // close two of them up, so no click is put within GAP of the last: later by a few ms, never dropped)
  const GAP = 0.03;
  let last = -1;
  return {
    /** a lamp coming on at `when` (the context's time), `pan` -1..1; `soft`: the room's own lamp, farther off */
    click(pan: number, when: number, soft = false) {
      const t = Math.max(when, c.currentTime, last + GAP);
      last = t;
      while (recent.length && recent[0] < t - 0.5) recent.shift();
      const k = Math.max(LAMP_SOUND.floor, 1 / Math.sqrt(1 + recent.length / 3));
      const v = soft ? LAMP_SOUND.soft : LAMP_SOUND;
      const gain = LAMP_SOUND.gain * (soft ? LAMP_SOUND.soft.gain : 1) * k * 10 ** (-2.5 * Math.random() / 20);
      const r = b.play('click', m.fx, t, { gain, pan, rate: 0.93 + 0.14 * Math.random(), lowpass: v.lowpass, wet: m.wet, wetGain: v.wet });
      if (!r) return false;
      recent.push(t);
      if (played.length < 4000) played.push({ at: t, soft });
      logToy({ name: 'lamp', kind: soft ? 'click-soft' : 'click', take: r.take, at: t, gain, lead: t - c.currentTime });
      return true;
    },
  };
}

export interface AustraliaMarks { opener: Element | null; library: Element | null; colophon: Element | null; gaps: Element[] }

/** The passages' weights for where the window's middle is. The gaps, in order: the way into the library (70vh), the
 *  water's iris (its full bleed 0.3 of a screen past the gap's top, _water-timing.ts), the fog (130vh). */
export function australiaWeights(el: AustraliaMarks): Partial<Record<AustraliaPassage, number>> {
  const { y, vh } = middle();
  const op = onPage(el.opener), [entry, water, fog] = el.gaps.map(onPage), col = onPage(el.colophon);
  if (!op || !entry || !water || !fog) return { sea: 1 };
  const end = col ? 1 - 0.5 * weightAt(y, { a: col.top - 0.3 * vh, b: col.top + 0.5 * vh, c: Infinity, d: Infinity }) : 1;
  return {
    far: weightAt(y, { a: -Infinity, b: -Infinity, c: op.bottom - 0.2 * vh, d: entry.bottom - 0.1 * vh }),
    library: weightAt(y, { a: entry.top + 0.3 * vh, b: entry.bottom, c: water.top - 0.2 * vh, d: water.top + 0.8 * vh }),
    sea: weightAt(y, { a: water.top - 0.2 * vh, b: water.top + 0.8 * vh, c: fog.top + 0.1 * vh, d: fog.bottom - 0.1 * vh }),
    rain: weightAt(y, { a: fog.top + 0.4 * vh, b: fog.bottom + 0.2 * vh, c: Infinity, d: Infinity }) * end,
  };
}

export default function australiaScene(m: Mix, _env: SceneEnv): Scene {
  m.setSpace('valley');
  placeMix(m, 'australia');
  const beds = australiaBeds(m);
  const room = document.querySelector('.room[data-room="australia"]') ?? document;
  const el: AustraliaMarks = {
    opener: room.querySelector('#opener'), library: room.querySelector('#library'), colophon: room.querySelector('#colophon'),
    gaps: [...room.querySelectorAll('[data-ground-gap]')],
  };
  let last: Partial<Record<AustraliaPassage, number>> = {};
  const stop = every(() => { last = australiaWeights(el); beds.set(last); }, 250);
  (window as unknown as { __australiaSound?: () => unknown }).__australiaSound = () => last;
  // the gull's toys: the visitor's corn landing, its pecks at that corn, its wings when the visitor sent it off
  // (pages/photography/australia/_gull.ts cues them at the moment it draws them)
  const gull = gullSounds(m);
  // the reading room's lamps the visitor's hand lights (pages/photography/australia/_library-passage.ts)
  const lamps = lampSounds(m);
  const panOf = (d: CueDetail) => Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1));
  const ageOf = (d: CueDetail) => (d.t0 === undefined ? 0 : (performance.now() - Number(d.t0)) / 1000);
  return {
    cue(name: string, d: CueDetail) {
      // a cue that waited for the context (the first click) more than a moment is let go: a tick late is wrong
      const age = ageOf(d);
      if (age > 0.25) return;
      if (name === 'gull-chip') gull.chip(panOf(d), Number(d.v ?? 60), !!d.again, age);
      else if (name === 'gull-peck') gull.peck(panOf(d), age);
      else if (name === 'gull-wing') gull.wing(panOf(d), Number(d.k ?? 1), !!d.hard, age);
      else if (name === 'gull-caw') gull.caw(panOf(d), Number(d.k ?? 0.6), age);
      // (the lamp comes on `delay` s after its cue: its warm-up's stagger by distance)
      else if (name === 'au-lamp') lamps.click(panOf(d) * 0.7, m.ctx.currentTime + Math.max(0, Number(d.delay ?? 0) - age), !!d.soft);
    },
    stop() { stop(); beds.stop(0.5); },
  };
}
