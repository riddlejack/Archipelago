// Elevation's room in sound (the room's code id is high-places): the lake. Jack's pick of October 29, 2026 (round
// three's C, verbatim in docs/ideation/2026-10-29-sound-r3-title-picks-and-priorities.verbatim.md): still water
// lapping, a hand skimming its top as the visitor's pointer drags across the water (as over a puddle), and a rock's plop where they click it. Light, dry and close: the shore's space is 0.6 s,
// since round two's drops sounded like a rock dropped into a cavern.
//
// The lake's own code says what the visitor did (lab/_high-places-reflect-glsl.ts, the one water's pointer): a cue
// 'lake-skim' with the pointer's speed over the water while it moves there, and 'lake-stone' where a press drops a
// stone. The still water is heard while the lake's sections are on screen.
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import type { Mix } from '../mix';
import { loopRecording, recording, skimVoice } from '../recorded';
import { playBuffer } from '../synth';

/** The recordings (under /_sound/; credits in CREDITS.md) and their levels, as round three's C was rendered. */
export const LAKE = { still: 'lake-still-528067.m4a', hand: 'lake-hand-431627.m4a', stone: 'lake-plip-178736.m4a', stillGain: 0.25, handRms: 0.2, stoneGain: 0.6 };

/** The room's sections the lake's water lies under (high-places/_lake.ts: from the opening band through February and
 *  the afternoon, and again under the evening). */
const WATER_SECTIONS = ['hallstatt', 'hallstatt-february', 'hallstatt-evening', 'sunset'];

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
    /** how much the lake is here (0..1: the share of the window its sections cover) */
    water(v: number, at = c.currentTime) { still?.out.gain.setTargetAtTime(LAKE.stillGain * v, at, 0.6); },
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
  let lake: ReturnType<typeof lakeSound> | null = null;
  let stopped = false;
  let share = 0;
  // the lake's share of the window, read four times a second (never in a scroll handler)
  const els = WATER_SECTIONS.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
  const read = () => {
    const vh = innerHeight || 1;
    let s = 0;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      s += Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top)) / vh;
    }
    share = Math.min(1, s);
    lake?.water(share);
  };
  const timer = window.setInterval(read, 250);
  void Promise.all([recording(m.ctx, LAKE.still), recording(m.ctx, LAKE.hand), recording(m.ctx, LAKE.stone)]).then(([still, hand, stone]) => {
    if (stopped) return;
    lake = lakeSound(m, { still, hand, stone });
    read();
  });

  // the hand falls still when the pointer does (no cue for a while), on the voice's own release
  let hush = 0;
  let stoneAt = 0;
  return {
    cue(name: string, d: CueDetail) {
      if (!lake) return;
      if (name === 'lake-skim') {
        // (a page scrolled under a resting pointer draws a line in the water too: heard, softer)
        lake.skim(skimOf(Number(d.speed ?? 0)) * (d.trail ? 0.6 : 1));
        clearTimeout(hush);
        hush = window.setTimeout(() => lake?.skim(0), 90);
      } else if (name === 'lake-stone') {
        const t = m.ctx.currentTime;
        if (t - stoneAt < 0.08) return;
        stoneAt = t;
        lake.stone(Math.max(-0.6, Math.min(0.6, (Number(d.x ?? innerWidth / 2) / innerWidth - 0.5) * 1.2)), t + 0.005);
      }
    },
    stop() { stopped = true; clearInterval(timer); clearTimeout(hush); lake?.stop(0.5); },
  };
}
