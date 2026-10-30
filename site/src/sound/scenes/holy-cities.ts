// Holy Cities' room in sound: the candle a visitor lights in Jerusalem's nave. Jack's pick of October 29, 2026 (round
// three's B, verbatim in docs/ideation/2026-10-29-sound-r3-title-picks-and-priorities.verbatim.md): a real match
// struck once, its fuller flare, then a quiet flame, in the nave's long space. Nothing else in the room sounds yet.
//
// The candles' own code cues it (holy-cities/_candles.ts) when the visitor's click lights one; the ghost pointer's
// demonstration lights through another path and is silent.
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import type { Mix } from '../mix';
import { recording } from '../recorded';
import { playBuffer } from '../synth';

/** The recording (under /_sound/; credits in CREDITS.md): JarredGibb's match from its strike, with roisin.gleeson's
 *  wick coming in under it as the flare dies, cut into one; its send to the nave's space as round three's B was
 *  rendered. */
export const CANDLE = { file: 'candle-b-248237.m4a', gain: 1, wet: 0.5 };
/** At most this many candles sounding at once (the file is 4.5 s): past it a candle lights silently. */
const VOICES = 3;

/** One candle lit at `at`, panned and a touch faster or slower each time, so a row of them is not one sound. */
export function lightCandle(m: Mix, buf: AudioBuffer, at: number, pan: number, rate: number) {
  playBuffer(m.ctx, buf, m.fx, at, { gain: CANDLE.gain, pan, rate });
  playBuffer(m.ctx, buf, m.wet, at, { gain: CANDLE.wet, rate });
}

export default function holyCitiesScene(m: Mix, _env: SceneEnv): Scene {
  m.setSpace('nave');
  let buf: AudioBuffer | null = null;
  void recording(m.ctx, CANDLE.file).then((b) => { buf = b; });
  const ends: number[] = []; // when each candle still sounding ends
  let lastAt = -1;
  return {
    cue(name: string, d: CueDetail) {
      if (name !== 'candle' || !buf) return;
      const t = m.ctx.currentTime;
      while (ends.length && ends[0] < t) ends.shift();
      if (ends.length >= VOICES || t - lastAt < 0.15) return;
      lastAt = t;
      const rate = 0.97 + 0.06 * Math.random();
      ends.push(t + buf.duration / rate);
      lightCandle(m, buf, t + 0.005, Math.max(-0.6, Math.min(0.6, (Number(d.x ?? innerWidth / 2) / innerWidth - 0.5) * 1.2)), rate);
    },
    stop() {},
  };
}
