// Holy Cities' room in sound: the candle a visitor lights in Jerusalem's nave. Jack's pick of October 29, 2026 (round
// three's B, verbatim in docs/ideation/2026-10-29-sound-r3-title-picks-and-priorities.verbatim.md): a real match
// struck once, its fuller flare, then a quiet flame, in the nave's long space.
// November 5, 2026: the room no longer opens silent after the Vatican's island (Jack: "room to room, it's very
// inconsistent"). The opener and the Vatican's palms carry on the island's square, fading as the page goes down to
// Rome; the colonnade and Florence stay quiet; the nave in Jerusalem and the Holy Sepulchre have a low interior hush,
// the space the candles are lit in. Later that day the square became a recording (the synthesized one was a band of
// noise): a great paved piazza, its crowd's murmur and footsteps on the stone (VATICAN, below).
//
// The candles' own code cues it (holy-cities/_candles.ts) when the visitor's click lights one; the ghost pointer's
// demonstration lights through another path and is silent.
import { square } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { fetchedLayer, recording } from '../recorded';
import { playBuffer } from '../synth';
import { every, shareOf } from './passages';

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

/** The Vatican's square on Palm Sunday, 13 April 2025, on its island and in the room's Vatican and Palm Sunday parts
 *  (Jack, November 5, evening: "the sound of birds is way too loud ... Sounds like we're at the beach ... find audio
 *  of the actual broadcast of last year's Palm Sunday"). Until then it was a walk across Piazza San Marco in Venice,
 *  whose gulls and pigeons were the "beach". Now it is the morning he photographed (his frames run 09:12 to 10:19,
 *  the cardinals' procession; the Mass began at 10:00), from Vatican Media's broadcast of it (Vatican News on YouTube,
 *  the international feed: no commentary; source and terms in CREDITS.md), in two layers:
 *  - the procession: two minutes of the choir's chant as the clergy walked up from the obelisk ("Pueri Hebraeorum,
 *    portantes ramos olivarum ... Hosanna in excelsis", with the psalm's verses), about when his cardinals passed;
 *    as the square heard it, through the loudspeakers along the colonnade: its highs above 7.5 kHz gone, and the
 *    colonnade's echo (0.23 and 0.41 s);
 *  - the crowd: the square's own murmur from the same broadcast, the forty thousand waiting before the Mass began,
 *    no voice near enough to make out (whisper.cpp hears no words in it).
 *  Each high-passed (150 and 120 Hz), looped over 3 s. */
export const VATICAN = { chant: 'vatican-palms-chant-2025.m4a', crowd: 'vatican-palms-crowd-2025.m4a', fade: 3, chantShare: 1, crowdShare: 0.55 };

/** The beds' shares: the square as the Vatican's island has it (its level measured, tools/sound/samples.ts
 *  level-holy-vatican), the nave's hush low (a quiet passage). */
export const HOLY_MIX = { square: 0.66, nave: 0.6 };

/** The Vatican's square as a layer: its chant and its crowd, fetched, or handed in (a render; null leaves one
 *  silent). */
export function vaticanSquare(m: Mix, bufs: { chant?: AudioBuffer | null; crowd?: AudioBuffer | null } = {}) {
  const o = { rms: 0.1, fade: VATICAN.fade };
  const chant = fetchedLayer(m.ctx, VATICAN.chant, m.beds, { ...o, buffer: bufs.chant, offset: 0 });
  const crowd = fetchedLayer(m.ctx, VATICAN.crowd, m.beds, { ...o, buffer: bufs.crowd, offset: 20 });
  return {
    set(v: number, s = 0.8) { chant.set(v * VATICAN.chantShare, s); crowd.set(v * VATICAN.crowdShare, s); },
    stop(s = 1) { chant.stop(s); crowd.stop(s); },
  };
}

/** The room's beds for the share of the window the Vatican's sections and the naves cover (0..1 each); shared by the
 *  room and the level renders, which hand the square's recording in (`square`). */
export function holyBeds(m: Mix, o: { chant?: AudioBuffer | null; crowd?: AudioBuffer | null } = {}) {
  const c = m.ctx;
  const sq = vaticanSquare(m, o);
  const hush = square(c, m.beds, { air: 0, seed: 111, level: 0 });
  const last = { vatican: -1, nave: -1 };
  return {
    set(w: { vatican?: number; nave?: number }, s = 0.8) {
      const v = w.vatican ?? 0, n = w.nave ?? 0;
      if (Math.abs(v - last.vatican) + Math.abs(n - last.nave) < 0.004) return;
      Object.assign(last, { vatican: v, nave: n });
      sq.set(v * HOLY_MIX.square, s);
      hush.set(n * HOLY_MIX.nave, s);
    },
    stop(s = 1) { for (const b of [sq, hush]) b.stop(s); },
  };
}

export default function holyCitiesScene(m: Mix, _env: SceneEnv): Scene {
  m.setSpace('nave');
  placeMix(m, 'holy-cities');
  let buf: AudioBuffer | null = null;
  void recording(m.ctx, CANDLE.file).then((b) => { buf = b; });
  const beds = holyBeds(m);
  const room = document.querySelector('.room[data-room="holy-cities"]') ?? document;
  const el = (ids: string[]) => ids.map((id) => room.querySelector(`#${id}`));
  // (November 5, evening: Palm Sunday's own photographs, the procession, carry the square on; until then the square
  // went silent at them)
  const vatican = el(['opener', 'vatican', 'palm-sunday']), naves = el(['jerusalem', 'holy-sepulchre']);
  const sum = (els: (Element | null)[]) => Math.min(1, els.reduce((s, e) => s + shareOf(e), 0));
  const stopPoll = every(() => beds.set({ vatican: sum(vatican), nave: sum(naves) }), 250);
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
    stop() { stopPoll(); beds.stop(0.5); },
  };
}
