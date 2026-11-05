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
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { loopRecording, recording, skimVoice } from '../recorded';
import { playBuffer } from '../synth';

/** The recordings (under /_sound/; credits in CREDITS.md) and their levels, as round three's C was rendered. */
export const LAKE = { still: 'lake-still-528067.m4a', hand: 'lake-hand-431627.m4a', stone: 'lake-plip-178736.m4a', stillGain: 0.25, handRms: 0.2, stoneGain: 0.6 };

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
    stop() { stopped = true; clearTimeout(hush); lake?.stop(0.5); },
  };
}
