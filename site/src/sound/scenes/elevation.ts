// Elevation's room in sound (the room's code id is high-places): the lake. Jack's pick of October 29, 2026 (round
// three's C, verbatim in docs/ideation/2026-10-29-sound-r3-title-picks-and-priorities.verbatim.md): still water
// lapping, a hand skimming its top as the visitor's pointer drags across the water (as over a puddle), and a rock's plop where they click it. Light, dry and close: the shore's space is 0.6 s,
// since round two's drops sounded like a rock dropped into a cavern.
//
// The lake's own code says what the visitor did (lab/_high-places-reflect-glsl.ts, the one water's pointer): a cue
// 'lake-skim' with the pointer's speed while it moves in the water, and 'lake-stone' where a press drops a stone.
// Nothing of the water is heard until the pointer moves in it: the lapping comes in under the hand and falls still
// with it (Jack, November 2, 2026, on the film: "make sure that the audio recording of the water isn't going to play
// on the site until someone is actually like moving their cursor around in the water. It's not just environmental
// noise"; until then the lapping played whenever the lake's sections were on screen).
//
// November 5, evening (Jack: "we need to replace the audio currently on the elevation room. The water is basically
// still, so we kind of just need gentle environmental noise. Maybe I guess a tiny bit of wind, but there isn't really
// any wind on the water ... So maybe a little bit of tree noise, very subtle birds chirping kind of thing. But right
// now, there's a disproportionate amount of water noise"). The room has a ground of sound now, by its parts
// (ELEVATION_ROOM, cross-fading with the scroll): the lake's shore at dawn, a forest lake's birds and leaves in a
// light breeze (a recording, CC0: a small lake in Lower Saxony on a June afternoon, the steadiest minute, its traffic's
// rumble high-passed out), with the air barely moving; fewer birds on February's darker water; the afternoon a little
// livelier; Meteora's dry air on the rock, the birds far; the sunset's quiet; the night's air alone, near silence.
// The water is now barely there: the hand in it 6 dB down and the lapping under it 8 dB down, the stone 1.6 dB down,
// so a drag or a stone is heard just over the birds (tools/sound/default-check.mjs: 0.5 to 6 dB).
//
// November 6 (Jack, the night before, verbatim §9 of docs/ideation/2026-11-05-launch-day-recording-and-site-review
// .verbatim.md: "I'm happy with the water volume. I just think the birds might be a little bit loud ... I also don't
// think leaves make sense ... It was spring"). The shore's recording was a June forest lake in a light breeze, its
// leaves moving all through it; the room now plays a spring dawn chorus by a lake on a still morning (SHORE.spring),
// its song 4 dB under the old birds'. The water is as it was. Hallstatt's island still plays the old recording
// (SHORE.birds, islands.ts), which another thread is reworking.
// And at Meteora ("why not some like monk ... whatever the monasteries sing ... At least for the section that actually
// covers the monastery. Once we get back into Hallstatt again ... I don't know if it makes sense to keep the monk
// noises going"): Byzantine chant, men's voices over their drone, as if heard from outside the walls (METEORA), from
// the part's label over its first photograph to its last row, and gone before the sunset's. It is the place's own
// sound, as the Vatican's chant is, not a score: the rule against music stands (SOUND-MAP-2026-10-29.md, 7).
//
// November 6, morning (bead site-mu9; Jack, November 5: "given the day and the time and the location, what would you
// expect to hear?"): February's water (#hallstatt-february, 24 and 25 February 2025, a ferry crossing at dusk at 17:06)
// played the May dawn chorus at 0.55. A late-February Alpine lake at dusk has no dawn chorus. February has its own bed
// now (SHORE.winter): a winter lake on a still afternoon, 3 degrees and barely any wind, the town's voices far off
// across the water and a crow now and then (a CC BY recording from a lake by the Maas in the Netherlands, January 2021;
// its rumble below 200 Hz cut), and the chorus at 0 there. The water is still heard only under the visitor's hand (his
// rule of November 2). The afternoon of 27 April keeps a thinner share of the chorus than the dawn (0.6 of it, was 0.9),
// and the sunset, whose frames are February's warm ones and one April alpenglow, the winter bed under a little of it.
import type { CueDetail } from '../cue';
import { wind } from '../beds';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { fetchedLayer, loopRecording, recording, skimVoice, type Layer } from '../recorded';
import { playBuffer } from '../synth';
import { every, middle, onPage, shareOf, weightAt } from './passages';

/** The recordings (under /_sound/; credits in CREDITS.md) and their levels: round three's C, the hand 6 dB and the lapping
 *  under it 8 dB down and the stone 1.6 dB down since November 5 ("a disproportionate amount of water noise"). */
export const LAKE = { still: 'lake-still-528067.m4a', hand: 'lake-hand-431627.m4a', stone: 'lake-plip-178736.m4a', stillGain: 0.1, handRms: 0.1, stoneGain: 0.5 };

/** The shore's birds (CREDITS.md), and each part's levels of them and of the air (1 a layer at its designed level,
 *  SHORE). `birds` is the forest lake with its leaves, which Hallstatt's island plays; the room plays `spring`, at
 *  `birdsGain`: the dawn's part 4 dB under November 5's (tools/sound/samples.ts level-elevation-hallstatt). */
export const SHORE = { birds: 'hallstatt-birds-814217.m4a', spring: 'hallstatt-spring-852696.m4a', winter: 'hallstatt-winter-580059.m4a', birdsGain: 0.072, winterGain: 0.085, airGain: 0.5 };

/** Meteora's chant (CC-BY; CREDITS.md): heard through the walls and across the rock, so dark (`lowpass`, Hz) and
 *  low (`gain`, its level at the part's height, set by measuring: tools/sound/samples.ts level-elevation-meteora). */
export const METEORA = { chant: 'meteora-chant-157294.m4a', gain: 0.16, lowpass: 1600, fade: 3 };
export type ElevationPart = 'hallstatt' | 'hallstatt-february' | 'hallstatt-evening' | 'meteora' | 'sunset' | 'climb' | 'colophon';
export const ELEVATION_ROOM: Record<ElevationPart, { birds: number; air: number; winter: number }> = {
  hallstatt: { birds: 1, air: 0.2, winter: 0 },
  'hallstatt-february': { birds: 0, air: 0.25, winter: 1 },
  'hallstatt-evening': { birds: 0.6, air: 0.35, winter: 0 },
  meteora: { birds: 0.15, air: 0.8, winter: 0 },
  sunset: { birds: 0.2, air: 0.15, winter: 0.5 },
  climb: { birds: 0, air: 0.3, winter: 0 },
  colophon: { birds: 0, air: 0.2, winter: 0 },
};
export const ELEVATION_PARTS = Object.keys(ELEVATION_ROOM) as ElevationPart[];

/** The parts' levels for their shares of the window (any scale; normalised); with no part in view, the dawn's. */
export function elevationLevels(share: Partial<Record<ElevationPart, number>>) {
  const sum = ELEVATION_PARTS.reduce((s, k) => s + (share[k] ?? 0), 0);
  if (sum <= 0) return { ...ELEVATION_ROOM.hallstatt };
  const out = { birds: 0, air: 0, winter: 0 };
  for (const k of ELEVATION_PARTS) {
    const w = (share[k] ?? 0) / sum;
    out.birds += w * ELEVATION_ROOM[k].birds;
    out.air += w * ELEVATION_ROOM[k].air;
    out.winter += w * ELEVATION_ROOM[k].winter;
  }
  return out;
}

/** The room's ground: the birds (fetched, or handed in by a render as `birds`; null leaves them silent), February's
 *  winter lake (`winter`, the same) and the air, barely moving; and Meteora's chant (`chant` 0..1), fetched the first time a level for it is given (the scene gives
 *  one from two and a half screens above the part's photographs, so a visitor who stops at the lake never fetches it). */
export function shoreBeds(m: Mix, o: { birds?: AudioBuffer | null; winter?: AudioBuffer | null; chant?: AudioBuffer | null } = {}) {
  const c = m.ctx;
  const birds = fetchedLayer(c, SHORE.spring, m.beds, { buffer: o.birds, rms: 0.1, fade: 3, offset: 0, fadeIn: 2 });
  const winter = fetchedLayer(c, SHORE.winter, m.beds, { buffer: o.winter, rms: 0.1, fade: 3, offset: 0, fadeIn: 2 });
  const air = wind(c, m.beds, { strength: 0.12, brightness: 0.25, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 87, level: 0 });
  let chant: Layer | null = null;
  let last = { birds: -1, air: -1, winter: -1, chant: -1 };
  return {
    set(L: { birds: number; air: number; winter?: number; chant?: number }, s = 0.8) {
      if (L.chant !== undefined && !chant) chant = fetchedLayer(c, METEORA.chant, m.beds, { buffer: o.chant, rms: 0.1, fade: METEORA.fade, lowpass: METEORA.lowpass, fadeIn: 2 });
      const ch = L.chant ?? 0;
      const wi = L.winter ?? 0;
      if (Math.abs(L.birds - last.birds) + Math.abs(L.air - last.air) + Math.abs(wi - last.winter) + Math.abs(ch - last.chant) < 0.004) return;
      last = { birds: L.birds, air: L.air, winter: wi, chant: ch };
      birds.set(L.birds * SHORE.birdsGain, s);
      winter.set(wi * SHORE.winterGain, s);
      air.set(L.air * SHORE.airGain, s);
      chant?.set(ch * METEORA.gain, s);
    },
    stop(s = 1) { birds.stop(s); winter.stop(s); air.stop(s); chant?.stop(s); },
  };
}

export interface MeteoraMarks { label: Element | null; part: Element | null }

/** The chant's weight (0..1) for where the window's middle is: in as the part's label rises from the window's foot to
 *  above its middle (over the haze it is not heard), whole through the photographs, out as the last row passes the
 *  middle, gone a tenth of a screen into the sunset. `near` is true from two and a half screens above, to fetch it in
 *  time. */
export function meteoraChant(el: MeteoraMarks): { w: number; near: boolean } {
  const { y, vh } = middle();
  const label = onPage(el.label), part = onPage(el.part);
  if (!label || !part) return { w: 0, near: false };
  return {
    w: weightAt(y, { a: label.top - 0.5 * vh, b: label.top + 0.3 * vh, c: part.bottom - 0.6 * vh, d: part.bottom + 0.1 * vh }),
    near: y > label.top - 2.5 * vh && y < part.bottom + vh,
  };
}

/** The pointer's speed over the water (window px a second) as the hand's 0..1: a slow drift is a trickle, a brisk
 *  stroke of 1500 px a second or more is the whole hand. */
export const skimOf = (pxPerS: number) => Math.min(1, Math.max(0, pxPerS) / 1500) ** 0.7;

export interface LakeBufs { still: AudioBuffer | null; hand: AudioBuffer | null; stone: AudioBuffer | null }

/** The lake from decoded recordings (the room's scene and the review page's renders share it). `offset` is where
 *  the hand's loop starts (0..1; a render fixes it so two renders match). */
export function lakeSound(m: Mix, b: LakeBufs, o: { offset?: number } = {}) {
  const c = m.ctx;
  const still = b.still ? loopRecording(c, b.still, m.beds, { rms: 0.1, offset: 3 }) : null;
  const hand = b.hand ? skimVoice(c, m.fx, b.hand, { rms: LAKE.handRms, offset: o.offset }) : null;
  return {
    /** the lapping under the hand, 0..1: in quickly with a move, settling over about a second after the last */
    water(v: number, at = c.currentTime) { still?.out.gain.setTargetAtTime(LAKE.stillGain * v, at, v > 0 ? 0.08 : 0.3); },
    /** the hand's speed, 0..1 */
    skim(v: number, at = c.currentTime) { hand?.set(v, at); },
    stone(pan: number, at = c.currentTime) {
      if (!b.stone) return;
      playBuffer(c, b.stone, m.fx, at, { gain: LAKE.stoneGain, pan });
      playBuffer(c, b.stone, m.wet, at, { gain: 0.15 });
    },
    stop(s = 1) {
      const at = c.currentTime;
      still?.out.gain.setTargetAtTime(0, at, s / 3);
      still?.stop(at + s + 0.1);
      hand?.stop(at);
    },
  };
}

export default function elevationScene(m: Mix, _env: SceneEnv): Scene {
  m.setSpace('shore');
  placeMix(m, 'high-places');
  let lake: ReturnType<typeof lakeSound> | null = null;
  let stopped = false;
  void Promise.all([recording(m.ctx, LAKE.still), recording(m.ctx, LAKE.hand), recording(m.ctx, LAKE.stone)]).then(([still, hand, stone]) => {
    if (stopped) return;
    lake = lakeSound(m, { still, hand, stone });
  });
  // the ground, by the part in view
  const shore = shoreBeds(m);
  const room = document.querySelector('.room[data-room="high-places"]') ?? document;
  const parts = ELEVATION_PARTS.map((id) => [id, room.querySelector(`#${id}`)] as const);
  const meteora: MeteoraMarks = { label: room.querySelector('#meteora > .visit__label--sub'), part: room.querySelector('#meteora') };
  let last: (ReturnType<typeof elevationLevels> & { chant?: number }) | null = null;
  let chantMade = false;
  const stopPoll = every(() => {
    const share: Partial<Record<ElevationPart, number>> = {};
    for (const [id, el] of parts) share[id] = shareOf(el);
    const ch = meteoraChant(meteora);
    chantMade ||= ch.near;
    last = { ...elevationLevels(share), ...(chantMade ? { chant: ch.w } : {}) };
    shore.set(last);
  }, 250);
  (window as unknown as { __elevationSound?: () => unknown }).__elevationSound = () => last;

  // the hand and the lapping under it fall still when the pointer does (no cue for a while), on their own release
  let hush = 0;
  let stoneAt = 0;
  return {
    cue(name: string, d: CueDetail) {
      if (!lake) return;
      if (name === 'lake-skim') {
        lake.skim(skimOf(Number(d.speed ?? 0)));
        lake.water(1);
        clearTimeout(hush);
        hush = window.setTimeout(() => {
          lake?.skim(0);
          lake?.water(0);
        }, 90);
      } else if (name === 'lake-stone') {
        const t = m.ctx.currentTime;
        if (t - stoneAt < 0.08) return;
        stoneAt = t;
        lake.stone(Math.max(-0.6, Math.min(0.6, (Number(d.x ?? innerWidth / 2) / innerWidth - 0.5) * 1.2)), t + 0.005);
      }
    },
    stop() { stopped = true; clearTimeout(hush); stopPoll(); shore.stop(0.5); lake?.stop(0.5); },
  };
}
