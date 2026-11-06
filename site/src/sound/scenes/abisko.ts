// Abisko's room in sound (the prototype, October 29, 2026; the map: docs/photography-run/SOUND-MAP-2026-10-29.md).
// The room's night has no snow and no wind on screen, so the night is near silence: the cold air barely moving, and
// now and then the lake's ice booming from far out, as Torneträsk does on a cold night. Through the whiteout the
// night gives way to the day as the ground does; the day is the spindrift, its wind and hiss following each
// photograph's recorded wind (the same values the drawn flakes follow, [data-abisko-day]); the visitor's clicks
// crack the ice; dragging the aurora's scrubber is a soft sound of moving air. At dusk the day's wind falls away into
// the night again.
//
// November 6, 2026 (Jack, the night before, verbatim §10 of docs/ideation/2026-11-05-launch-day-recording-and-site-
// review.verbatim.md: "I do not like the automatic scrolling transition noise audio that plays. It's this big brush of
// air that doesn't really make sense ... We should kill that and have proper transitions when they actually are
// applicable ... It should match the room, it shouldn't be a default"). The whiteout had its own rush, a strong white
// wind and blown snow swelling to 12 dB over the night (4 to 5 over the day) at the cloud's full cover: the one
// transition sound any room played on the scroll, the prototype's "whooshing of clouds for transitions" (October 29).
// It is gone; the night's air and the day's snow cross under the cloud instead, with the ground's share of day.
// ?soundpick=whiteout:rush hears the old rush, to compare.
//
// The room's state comes the way every layer's does (registerRoomLayer): the ground's share of day, the gap's
// progress, the photograph in view. The visitor's input comes as cues from the room's own listeners (_ice.ts,
// _night.ts).
import { registerRoomLayer, type LayerState } from '../../components/room/layers';
import { type Bed, snow, wind } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { distantIce, dragVoice, iceCrack, type CrackKind } from '../shots';
import { bank, logToy, type Bank, type BankSpec, type Played } from '../takes';
import { prefetchTeamStart, roomTeamOff } from '../team-start';

/** The sled team's voices (November 5, 2026, night; Jack: "the sled dogs let them do some barks or some yips or If
 *  you hover on them, maybe there's some behavior there"). All CC0, sources in CREDITS.md: barks, yips, the "woo" of
 *  a curious dog and a whimper from Michelle Phillips's Alaskan huskies in their yard at Carcross, Yukon
 *  (SoundsLikeYukon, f/795949) and a pack of Alaskan huskies (f/577651); a young husky's play barks and grumble
 *  (exe2be, f/535458); huskies howling (simcotter, f/115357; ilmari_freesound, f/664639); a dog shaking itself
 *  (JKata, f/619251; lukiacostello, f/479419) and panting (f/619251; PanFlutist, f/724909). */
export const DOGS_BANK: BankSpec = {
  file: 'abisko-dogs-bank.m4a',
  takes: [['bark', 0.05, 0.35], ['bark', 0.7, 0.33], ['bark', 1.33, 0.35], ['bark', 1.98, 0.37], ['bark', 2.65, 0.34], ['bark', 3.29, 0.34], ['yip', 3.93, 0.34], ['yip', 4.57, 0.31], ['yip', 5.18, 0.32], ['yip', 5.8, 0.29], ['yip', 6.39, 0.31], ['whine', 7.0, 1.11], ['whine', 8.41, 0.93], ['whine', 9.64, 0.93], ['whine', 10.87, 0.86], ['whimper', 12.03, 0.6625], ['whimper', 12.9925, 0.43], ['whimper', 13.7225, 0.53], ['play', 14.5525, 0.71], ['play', 15.5625, 0.34], ['play', 16.2025, 0.35], ['play', 16.8525, 0.43], ['howl', 17.5825, 1.5662], ['howl', 19.4488, 1.46], ['howl', 21.2088, 1.56], ['howl', 23.0688, 1.56], ['shake', 24.9288, 0.9375], ['shake', 26.1663, 0.9086], ['pant', 27.3748, 1.96], ['pant', 29.6348, 1.96], ['pant', 31.8948, 1.9438]],
};
/** Jack's camera: two single releases of a Nikon D7100 (his is a D7500), organicmanpl's f/204324 (CC0). */
export const SHUTTER_BANK: BankSpec = { file: 'abisko-shutter-204324.m4a', takes: [['shutter', 0.05, 0.27], ['shutter', 0.62, 0.2612]] };

/** Each dog's act in the room's team (pages/photography/abisko/_team.ts DUR, drawn in _team/dog.ts) and its voice:
 *  the bank's kind, when it sounds (seconds after the poke, where the drawing opens the mouth) and its level (dB).
 *  - tilt (1.5 s): a curious "woo" as the head tilts (dog.ts, from 0.1 of the act);
 *  - bow (1.7 s): a play bark or grumble as it goes down on its elbows;
 *  - howl (2.3 s): the howl while the jaw is open, 0.15 to 0.9 of the act (0.35 to 2.1 s);
 *  - shake (1.2 s): its ears and collar shaking;
 *  - lick (1.4 s): a small whimper;
 *  - bark (1.3 s): two barks, one each time the jaw snaps open (0.12 and 0.56 of the act: 0.16 and 0.73 s);
 *  - pant (2.2 s): panting while the jaw pumps;
 *  - hop (1.4 s): a yip on each hop (0.1 and 0.48 of the act: 0.14 and 0.67 s), the second smaller. */
export const DOG_VOICES: Record<string, { kind: string; at: number[]; db: number[] }> = {
  tilt: { kind: 'whine', at: [0.15], db: [-3] },
  bow: { kind: 'play', at: [0.22], db: [-2] },
  howl: { kind: 'howl', at: [0.35], db: [-2] },
  shake: { kind: 'shake', at: [0.06], db: [0] },
  lick: { kind: 'whimper', at: [0.3], db: [-5] },
  bark: { kind: 'bark', at: [0.16, 0.73], db: [0, -2] },
  pant: { kind: 'pant', at: [0.12], db: [-1] },
  hop: { kind: 'yip', at: [0.14, 0.67], db: [-1, -5] },
};
/** The toys' levels on the fx bus (1 a take as cut), set by measuring them over the day's bed
 *  (tools/sound/default-check.mjs: a voice's loudest moment a few dB over the bed's); their sends to the lake's
 *  space; the shutter fires 0.5 s into Jack's 1.7 s act (_team.ts jack.shutter), the camera up. At most three dogs
 *  sound at once; past that a dog acts in silence (a hand swept along the team pokes all eight in a second). */
export const TEAM_SOUND = { dog: 1.5, dogWet: 0.12, shutter: 1.4, shutterWet: 0.04, shutterAt: 0.5, voices: 3 };

export type DayKind = 'fine' | 'drift' | 'wind';
export type AuroraKind = 'none' | 'air' | 'fizz';
export type WhiteoutKind = 'none' | 'rush';
/** Jack's picks from the review page's candidates (October 29: day C, crack B, aurora B; verbatim in
 *  docs/ideation/2026-10-29-voice-sound-and-film-versions.verbatim.md). The others stay for ?soundpick=. The
 *  whiteout's rush is off since November 6 (no default transition sound in a room). */
export const ABISKO_DEFAULT = { day: 'wind' as DayKind, crack: 'boom' as CrackKind, aurora: 'air' as AuroraKind, whiteout: 'none' as WhiteoutKind };

/** The day's three layers' weights by character: fine grains of snow, the drift's hiss, the wind's body. */
const DAY_MIX: Record<DayKind, { fine: number; drift: number; wind: number }> = {
  fine: { fine: 1, drift: 0.35, wind: 0.45 },
  drift: { fine: 0.6, drift: 1, wind: 0.7 },
  wind: { fine: 0.35, drift: 0.55, wind: 1 },
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The sound of the room for a given state, apart from the visitor's: the night's share, the day's wind (m/s, as
 *  recorded for the photograph in view), how far into the whiteout. Kept separate from the room so the review
 *  page's samples (tools/sound/samples.ts) drive it with made-up states and sound as the room does. `whiteout`
 *  'rush' is the prototype's rush under the cloud (off by default since November 6): with 'none' the whiteout's
 *  cover is not heard, the beds following the night's share alone. */
export function abiskoBeds(m: Mix, o: { day?: DayKind; startNight?: number; whiteout?: WhiteoutKind } = {}) {
  const w8 = DAY_MIX[o.day ?? ABISKO_DEFAULT.day];
  const rush = (o.whiteout ?? ABISKO_DEFAULT.whiteout) === 'rush';
  const c = m.ctx;
  const night0 = o.startNight ?? 1;
  const night = wind(c, m.beds, { strength: 0.2, brightness: 0.12, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 21, level: night0 });
  const ice = distantIce(c, m.fx, m.wet, { every: 26, gain: 0.12, first: 6 });
  const fine = snow(c, m.beds, { density: 1, seed: 22, level: 0 });
  const drift = snow(c, m.beds, { density: 0.3, drift: 1, seed: 23, level: 0 });
  const air = wind(c, m.beds, { strength: 0.55, brightness: 0.45, whistle: 0.25, gustiness: 0.7, seed: 24, level: 0 });
  const white = rush ? wind(c, m.beds, { strength: 0.9, brightness: 0.7, whistle: 0.15, gustiness: 0.3, speed: 1.6, seed: 25, level: 0 }) : null;
  const whiteHiss = rush ? snow(c, m.beds, { density: 1.6, drift: 1.2, brightness: 0.8, seed: 26, level: 0 }) : null;
  const beds: Bed[] = [night, fine, drift, air, ...(white && whiteHiss ? [white, whiteHiss] : [])];
  const last = { night: -1, day: 0, w: -1, white: -1 };
  return {
    /** night 0..1 (the ground's share of night), w the day's wind in m/s, whiteout 0..1 (the cloud's cover) */
    set(nightShare: number, w: number, whiteout: number, seconds = 0.8) {
      // called every frame by the room: only a real change is written
      if (Math.abs(nightShare - last.night) < 0.004 && Math.abs(w - last.w) < 0.01 && Math.abs(whiteout - last.white) < 0.004) return;
      const day = 1 - nightShare;
      // the drawn flakes' density, as _day.ts draws them (0.14 + w/4.2)
      const density = Math.min(1, 0.14 + w / 4.2);
      const windy = clamp01(w / 3.6) ** 1.2;
      const drifty = clamp01((w - 0.6) / 2.8);
      // (the rush, where it is asked for, takes the cloud's cover: the beds give way under it)
      const under = rush ? 1 - whiteout : 1;
      night.set(nightShare * under, seconds);
      fine.set(day * (0.25 + 0.75 * density) * w8.fine * under, seconds);
      drift.set(day * drifty * w8.drift * under, seconds);
      air.set(day * (0.15 + 0.85 * windy) * w8.wind * under, seconds);
      white?.set(whiteout ** 1.2, seconds * 0.5);
      whiteHiss?.set(whiteout ** 1.5 * 0.8, seconds * 0.5);
      Object.assign(last, { night: nightShare, day, w, white: whiteout });
    },
    last,
    stop() { for (const b of beds) b.stop(); ice.stop(); },
  };
}

/** The team's sounds (the room's scene, and a render handing its banks in): a dog's voice for its act, Jack's
 *  shutter. `pan` -1..1. */
export function teamSounds(m: Mix, o: { dogs?: AudioBuffer | null; shutter?: AudioBuffer | null } = {}) {
  const c = m.ctx;
  const dogs: Bank = bank(c, DOGS_BANK, o.dogs);
  const shutter: Bank = bank(c, SHUTTER_BANK, o.shutter);
  // each dog's voice still sounding (or to come): when it ends, and its takes, to stop if the dog is poked again
  const sounding = new Map<string, { end: number; takes: Played[] }>();
  return {
    /** `age`: how long ago the poke was (s): a cue that waited for the context to run is still timed to its act */
    dog(act: string, pan: number, dog = act, age = 0) {
      const v = DOG_VOICES[act];
      if (!v || !dogs.ready) return false;
      const now = c.currentTime, t = now - Math.max(0, age);
      for (const [k, s] of sounding) if (s.end < now) sounding.delete(k);
      // poked again while its voice sounds (a click after the hover restarts the act): that voice gives way to the new
      const was = sounding.get(dog);
      if (was) { for (const p of was.takes) p.stop(); sounding.delete(dog); }
      else if (sounding.size >= TEAM_SOUND.voices) return false;
      const takes: Played[] = [];
      let end = now;
      v.at.forEach((at, k) => {
        if (t + at < now - 0.05) return;
        const gain = TEAM_SOUND.dog * 10 ** (v.db[k] / 20);
        const r = dogs.play(v.kind, m.fx, Math.max(now, t + at), { gain, pan, wet: m.wet, wetGain: TEAM_SOUND.dogWet });
        if (r) { takes.push(r); end = Math.max(end, r.end); logToy({ name: `dog:${dog}`, kind: v.kind, take: r.take, at: t + at, gain, lead: t + at - now }); }
      });
      if (takes.length) sounding.set(dog, { end, takes });
      return takes.length > 0;
    },
    jack(pan: number, age = 0) {
      const t = c.currentTime + TEAM_SOUND.shutterAt - Math.max(0, age);
      if (t < c.currentTime - 0.05) return false;
      const r = shutter.play('shutter', m.fx, Math.max(c.currentTime, t), { gain: TEAM_SOUND.shutter, pan, rate: 0.99 + 0.02 * Math.random(), wet: m.wet, wetGain: TEAM_SOUND.shutterWet });
      if (r) logToy({ name: 'jack', kind: 'shutter', take: r.take, at: t, gain: TEAM_SOUND.shutter, lead: t - c.currentTime });
      return !!r;
    },
  };
}

export default function abiskoScene(m: Mix, env: SceneEnv): Scene {
  m.setSpace('lake');
  placeMix(m, 'abisko');
  const day = (env.picks.day as DayKind) ?? ABISKO_DEFAULT.day;
  const crack = (env.picks.crack as CrackKind) ?? ABISKO_DEFAULT.crack;
  const aurora = (env.picks.aurora as AuroraKind) ?? ABISKO_DEFAULT.aurora;
  const beds = abiskoBeds(m, { day, whiteout: (env.picks.whiteout as WhiteoutKind) ?? ABISKO_DEFAULT.whiteout });
  const voice = aurora === 'none' ? null : dragVoice(m.ctx, m.fx, aurora, 7);
  const team = teamSounds(m);
  // the team's take-off when the visitor's scroll sets it off from a stand (team-start.ts roomTeamOff): the island's
  // recordings, fetched now rather than at the take-off
  prefetchTeamStart(m.ctx);
  let off: { stop(): void } | null = null;
  const ageOf = (d: CueDetail) => (d.t0 === undefined ? 0 : (performance.now() - Number(d.t0)) / 1000);
  const panOf = (d: CueDetail) => Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1));

  // the recorded wind for each day photograph, as the room bakes it for its drawn flakes
  let weather: Record<string, { w: number }> = {};
  try { weather = (JSON.parse(document.querySelector('[data-abisko-day]')?.textContent ?? '{}').weather ?? {}) as typeof weather; } catch {}
  let w = 1;

  let stopped = false;
  registerRoomLayer('abisko', {
    mount() {},
    frame(st: LayerState) {
      if (stopped) return;
      const id = st.active?.id;
      if (id && weather[id]) w = weather[id].w;
      const g = st.ground;
      const whiteout = g.phase === 'whiteout' && g.gap !== null ? Math.sin(Math.PI * clamp01(g.gap)) ** 0.8 : 0;
      beds.set(1 - g.t, w, whiteout);
    },
  });

  // the scrubber: speed from the change in replayed minutes between cues, let go after a pause
  let lastG = -1, lastT = 0, idle: ReturnType<typeof setTimeout> | null = null;
  let crackAt = 0;
  return {
    cue(name: string, d: CueDetail) {
      const t = m.ctx.currentTime;
      if (name === 'ice') {
        // no machine-gun of cracks from a hammered click: the ice needs a breath between them
        if (t - crackAt < 0.12) return;
        crackAt = t;
        const strength = clamp01(Number(d.strength ?? 0.7));
        const pan = Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1));
        const kind = d.kind === 'dwell' || d.kind === 'trail' ? 'snap' : crack;
        iceCrack(m.ctx, m.fx, m.wet, t + 0.005, { kind, strength: kind === crack ? strength : strength * 0.6, pan, seed: Math.floor(Math.random() * 1e6) });
      } else if (name === 'aurora' && voice) {
        const g = Number(d.g);
        if (lastG >= 0 && t > lastT) {
          // a quick drag crosses a night (540 replayed minutes) in about a second
          const v = (g - lastG) / (t - lastT);
          voice.set(Math.min(1, Math.abs(v) / 600), Math.sign(v));
        }
        lastG = g; lastT = t;
        if (idle) clearTimeout(idle);
        idle = setTimeout(() => { voice.set(0); lastG = -1; }, 140);
      } else if (name === 'aurora-end' && voice) {
        voice.set(0); lastG = -1;
      } else if (name === 'team-dog') {
        // a dog the visitor poked (hover, click, key: _team.ts): its voice, timed to its act
        team.dog(String(d.act), panOf(d), String(d.dog ?? d.act), ageOf(d));
      } else if (name === 'team-jack') {
        // Jack poked: his camera's shutter as the drawing's blades close
        team.jack(panOf(d), ageOf(d));
      } else if (name === 'team-off') {
        // the standing team takes off (_team.ts LAUNCH: the visitor's scroll, or the stand left alone after their last
        // poke): barks and yips from its first frame, as the dogs drop and dig in, then the runners and paws across the strip
        if (ageOf(d) > 0.5) return;
        off?.stop();
        const x1 = Number(d.x1 ?? d.x ?? innerWidth / 2);
        off = roomTeamOff(m.ctx, m.fx, { pan0: panOf(d), pan1: panOf({ x: x1 }), dur: Number(d.dur ?? 4), age: ageOf(d) });
      } else if (name === 'team-away') {
        // the strip scrolled out of view under the run
        off?.stop();
        off = null;
      }
    },
    stop() { stopped = true; beds.stop(); voice?.stop(); },
  };
}
