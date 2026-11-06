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
import type { CueDetail } from '../cue';
import { wind } from '../beds';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { fetchedLayer, loopRecording, recording, skimVoice } from '../recorded';
import { playBuffer } from '../synth';
import { every, shareOf } from './passages';

/** The recordings (under /_sound/; credits in CREDITS.md) and their levels: round three's C, the hand 6 dB and the lapping
 *  under it 8 dB down and the stone 1.6 dB down since November 5 ("a disproportionate amount of water noise"). */
export const LAKE = { still: 'lake-still-528067.m4a', hand: 'lake-hand-431627.m4a', stone: 'lake-plip-178736.m4a', stillGain: 0.1, handRms: 0.1, stoneGain: 0.5 };

/** The shore's birds and leaves (CC0; CREDITS.md), and each part's levels of them and of the air (1 a layer at its
 *  designed level, SHORE). */
export const SHORE = { birds: 'hallstatt-birds-814217.m4a', birdsGain: 0.3, airGain: 0.5 };
export type ElevationPart = 'hallstatt' | 'hallstatt-february' | 'hallstatt-evening' | 'meteora' | 'sunset' | 'climb' | 'colophon';
export const ELEVATION_ROOM: Record<ElevationPart, { birds: number; air: number }> = {
  hallstatt: { birds: 1, air: 0.2 },
  'hallstatt-february': { birds: 0.55, air: 0.2 },
  'hallstatt-evening': { birds: 0.9, air: 0.35 },
  meteora: { birds: 0.15, air: 0.8 },
  sunset: { birds: 0.4, air: 0.15 },
  climb: { birds: 0, air: 0.3 },
  colophon: { birds: 0, air: 0.2 },
};
export const ELEVATION_PARTS = Object.keys(ELEVATION_ROOM) as ElevationPart[];

/** The parts' levels for their shares of the window (any scale; normalised); with no part in view, the dawn's. */
export function elevationLevels(share: Partial<Record<ElevationPart, number>>) {
  const sum = ELEVATION_PARTS.reduce((s, k) => s + (share[k] ?? 0), 0);
  if (sum <= 0) return { ...ELEVATION_ROOM.hallstatt };
  const out = { birds: 0, air: 0 };
  for (const k of ELEVATION_PARTS) {
    const w = (share[k] ?? 0) / sum;
    out.birds += w * ELEVATION_ROOM[k].birds;
    out.air += w * ELEVATION_ROOM[k].air;
  }
  return out;
}

/** The room's ground: the birds (fetched, or handed in by a render as `birds`; null leaves them silent) and the air,
 *  barely moving. */
export function shoreBeds(m: Mix, o: { birds?: AudioBuffer | null } = {}) {
  const c = m.ctx;
  const birds = fetchedLayer(c, SHORE.birds, m.beds, { buffer: o.birds, rms: 0.1, fade: 3, offset: 0, fadeIn: 2 });
  const air = wind(c, m.beds, { strength: 0.12, brightness: 0.25, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 87, level: 0 });
  let last = { birds: -1, air: -1 };
  return {
    set(L: { birds: number; air: number }, s = 0.8) {
      if (Math.abs(L.birds - last.birds) + Math.abs(L.air - last.air) < 0.004) return;
      last = { ...L };
      birds.set(L.birds * SHORE.birdsGain, s);
      air.set(L.air * SHORE.airGain, s);
    },
    stop(s = 1) { birds.stop(s); air.stop(s); },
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
  let last: ReturnType<typeof elevationLevels> | null = null;
  const stopPoll = every(() => {
    const share: Partial<Record<ElevationPart, number>> = {};
    for (const [id, el] of parts) share[id] = shareOf(el);
    last = elevationLevels(share);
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
