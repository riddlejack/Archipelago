// The review page's candidates ("Sound: pick by ear", October 29, 2026): for each of the ten moments, two or three
// ways it could sound, each a few seconds of the moment rendered through the site's own synthesis, scenes and mix
// (site/src/sound/), at the site's loudness. tools/sound/render.mjs bundles this and calls render(id).
// Where a moment has a scene (Abisko's room, its island) the candidate drives that scene with a made-up state (a
// scroll through photographs of different winds, a drag, clicks), so it sounds as the room does.
import { brook, lakeEdge, rain, river, roomTone, sage, sand, snow, surf, wind } from '../../site/src/sound/beds';
import { createMix, placeMix, trimmed, type Mix, type SPACES } from '../../site/src/sound/mix';
import { abiskoBeds, DOG_VOICES, DOGS_BANK, SHUTTER_BANK, teamSounds, type DayKind } from '../../site/src/sound/scenes/abisko';
import { abiskoIsland, australiaIsland, hallstattIsland, islandSound, mallorcaIsland, vaticanIsland } from '../../site/src/sound/scenes/islands';
import { ARRAKIS_FILES, ARRAKIS_PASSAGES, arrakisBeds, type ArrakisBufs } from '../../site/src/sound/scenes/arrakis';
import { australiaBeds, CAW_BANK, GULL_BANK, gullSounds, LAMP_BANK, lampSounds, LIBRARY } from '../../site/src/sound/scenes/australia';
import { roomTeamOff, TEAM_RUN, TEAM_START, teamStart } from '../../site/src/sound/team-start';
import { TRIP } from '../../site/src/sound/trip';
import { WYOMING_ROOM, WYOMING_SECTIONS } from '../../site/src/sound/scenes/wyoming-room';
import { CANDLE, candles, GUST_BANK, HOLY_FILES, HOLY_PASSAGES, HOLY_SHOTS, HOLY_TOUCH, holyBeds, lightCandle, playOnce, rustleOf, SEPULCHRE_LIFE, sepulchreSpace, VATICAN, type HolyBufs, type HolyPassage } from '../../site/src/sound/scenes/holy-cities';
import { ELEVATION_PARTS, ELEVATION_ROOM, elevationLevels, LAKE, lakeSound, METEORA, SHORE, shoreBeds } from '../../site/src/sound/scenes/elevation';
import { FIELD, fieldAt, WYOMING_SETS, wyomingBed, wyomingMix, type WyomingLayer } from '../../site/src/sound/scenes/wyoming';
import { candleBuffer, dragVoice, dropBuffer, iceCrack, matchBuffer, stoneBuffer, thumpBuffer, thumperBuffer, wakeVoice, whoosh, worm, wormRise, type CandleKind, type CrackKind, type MatchKind, type ThumperKind, type WakeKind, type WormKind, type WormKind2 } from '../../site/src/sound/shots';
import { loopRecording, provide, provideData, skimVoice } from '../../site/src/sound/recorded';
import { bank } from '../../site/src/sound/takes';
import { biquad, playBuffer, rng } from '../../site/src/sound/synth';

/** `files`: the recordings a candidate plays (round three), read by render.mjs from the recordings directory and handed
 *  in with give() before it renders; `data`: files from site/public/_sound it reads (giveData). */
interface Sample { id: string; seconds: number; space?: keyof typeof SPACES; files?: string[]; data?: string[]; build(ctx: BaseAudioContext, m: Mix): void }

const ABC = 'abc';
/** A hand scrubbing back and forth for `secs`: speed rising and falling, direction turning each half. */
const scrubAt = (t: number, secs: number) => ({ speed: Math.abs(Math.sin((Math.PI * 2 * t) / secs)) ** 1.5, dir: Math.sign(Math.cos((Math.PI * 2 * t) / secs)) });

/** Abisko's day, scrolled: four photographs' recorded winds in turn (m/s; 21 to 23 March ran 0.18 to 3.58). */
const DAY_WINDS: [number, number][] = [[0, 0.3], [4.5, 2.4], [9, 3.6], [13.5, 1.0]];

/** Holy Cities' recordings, all handed in; the room's mix, its Sepulchre's space, and its beds at given passages. */
const HOLY_ALL = [...Object.values(HOLY_FILES), ...Object.values(HOLY_SHOTS), GUST_BANK.file, CANDLE.file, CANDLE.other];
function holyRoom(m: Mix, w: Partial<Record<HolyPassage, number>>, descent = 0) {
  placeMix(m, 'holy-cities');
  const bufs: HolyBufs = {};
  for (const [k, f] of Object.entries(HOLY_FILES) as [keyof typeof HOLY_FILES, string][]) bufs[k] = rec(f);
  holyBeds(m, bufs).set(w, descent, 0.8);
  return { wet: sepulchreSpace(m) };
}

const S: Sample[] = [
  // 1. Enter: the descent from an island to its room (Abisko's island under it, then the 3.5 s flight down)
  ...(['air', 'deep', 'breath'] as const).map((kind, i) => ({
    id: `enter-${ABC[i]}-${kind}`, seconds: 7.5, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const isl = abiskoIsland(m, 'wind');
      // (the bed fades as the page's does: from the press, over most of the descent)
      setAt(c, 2.5, () => isl.set(0, 3.5 * 0.7));
      whoosh(c, m.fx, 2.52, { dur: 3.9, kind, peak: 0.62, gain: 1.4 });
    },
  })),

  // 2. Abisko's island: its air, and one click on the ice at 8 s
  ...(['wind', 'still'] as const).map((kind, i) => ({
    id: `abisko-island-${ABC[i]}-${kind}`, seconds: 16, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      abiskoIsland(m, kind);
      iceCrack(c, m.fx, m.wet, 8, { kind: 'sing', strength: 0.85, pan: 0.2, seed: 5 });
    },
  })),

  // 3. Wyoming's island: the Snake River's bend under the Tetons, 4 pm, wind 3.1 m/s in the sage
  { id: 'wyoming-island-a-river', seconds: 14, build: (c, m) => { brook(c, m.beds, { size: 0.55, level: 0.55, fadeIn: 1.5 }); wind(c, m.beds, { strength: 0.18, brightness: 0.4, whistle: 0, fadeIn: 1.5, seed: 41 }); } },
  { id: 'wyoming-island-b-sage', seconds: 14, build: (c, m) => { wind(c, m.beds, { strength: 0.4, brightness: 0.65, whistle: 0.1, gustiness: 0.75, fadeIn: 1.5, seed: 42 }); brook(c, m.beds, { size: 0.5, level: 0.4, fadeIn: 1.5 }); } },
  {
    id: 'wyoming-island-c-broad', seconds: 14,
    build: (c, m) => {
      // the river heard from the bluff: broad, deep, its plips lost in the distance
      const lp = biquad(c, 'lowpass', 1400, 0.6);
      lp.connect(m.beds);
      brook(c, lp, { size: 1, level: 0.55, fadeIn: 1.5 });
      wind(c, m.beds, { strength: 0.25, brightness: 0.5, whistle: 0, fadeIn: 1.5, seed: 43 });
    },
  },

  // 4. Abisko's room by day: the snow, following four photographs' recorded winds as the page scrolls
  ...(['fine', 'drift', 'wind'] as DayKind[]).map((kind, i) => ({
    id: `abisko-day-${ABC[i]}-${kind}`, seconds: 18, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      void c;
      const b = abiskoBeds(m, { day: kind, startNight: 0 });
      for (const [t, w] of DAY_WINDS) setAt(c, t, () => b.set(0, w, 0, t === 0 ? 1.2 : 1.5));
    },
  })),

  // 5. Abisko's room: the visitor cracks the ice, three clicks over the day's snow
  ...(['sing', 'boom', 'snap'] as CrackKind[]).map((kind, i) => ({
    id: `abisko-ice-${ABC[i]}-${kind}`, seconds: 12, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const b = abiskoBeds(m, { day: 'drift', startNight: 0 });
      setAt(c, 0, () => b.set(0, 1.2, 0, 1));
      [[1.2, 1, -0.3], [4.6, 0.7, 0.35], [8, 0.45, 0]].forEach(([t, s, p], k) => iceCrack(c, m.fx, m.wet, t, { kind, strength: s, pan: p, seed: k + 3 }));
    },
  })),

  // 6. Abisko's room at night: dragging the aurora's scrubber over the still night (no wind, no snow on screen)
  ...(['none', 'air', 'fizz'] as const).map((kind, i) => ({
    id: `abisko-aurora-${ABC[i]}-${kind}`, seconds: 11, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const b = abiskoBeds(m, { startNight: 1 });
      setAt(c, 0, () => b.set(1, 1, 0, 0.5));
      if (kind === 'none') return;
      const v = dragVoice(c, m.fx, kind, 7);
      for (let t = 1; t < 8.5; t += 0.03) { const s = scrubAt(t - 1, 3.75); v.set(s.speed * 0.85, s.dir, t); }
      v.set(0, 0, 8.6);
    },
  })),

  // 7. Elevation (High places): the dawn lake at Hallstatt, the pointer's wake and a stone on a click
  ...(['plip', 'lap', 'stone'] as const).map((kind, i) => ({
    id: `elevation-lake-${ABC[i]}-${kind === 'stone' ? 'stone-only' : kind}`, seconds: 13, space: 'valley' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      lakeEdge(c, m.beds, { calm: 0.8, level: 0.7, fadeIn: 1 });
      const r = rng(70 + i);
      // two passes of the hand through the water: a ring laid every 90 ms or so at speed
      for (const [a, b] of [[1, 5], [8, 10.2]]) {
        for (let t = a; t < b; t += kind === 'lap' ? 0.32 + 0.2 * r() : 0.09 + 0.08 * r()) {
          const sp = Math.sin((Math.PI * (t - a)) / (b - a));
          if (kind === 'stone') continue;
          playBuffer(c, dropBuffer(c, kind, 0.35 + 0.5 * sp, Math.floor(r() * 1e4)), m.fx, t, { gain: kind === 'plip' ? 0.5 : 0.9, pan: (t - a) / (b - a) - 0.5 });
        }
      }
      for (const t of [6.4, 11]) {
        const st = stoneBuffer(c, 1, Math.floor(t));
        playBuffer(c, st, m.fx, t, { gain: 1, pan: 0.1 });
        playBuffer(c, st, m.wet, t, { gain: 0.3 });
      }
    },
  })),

  // 8. Arrakis (Sand to sea): a thumper planted, its thumps every 0.8 s, the worm coming, the breach at 6.8 s
  ...(['deep', 'roar', 'far'] as WormKind[]).map((kind, i) => ({
    id: `arrakis-worm-${ABC[i]}-${kind}`, seconds: 16, space: 'open' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      wind(c, m.beds, { strength: 0.32, brightness: 0.6, whistle: 0.1, fadeIn: 1, seed: 81 });
      snow(c, m.beds, { density: 0.4, drift: 0.8, brightness: 0.3, level: 0.6, fadeIn: 1, seed: 82 }); // blown sand: the same grains' physics
      for (let k = 0; k < 7; k++) playBuffer(c, thumpBuffer(c, 1, k + 1), m.fx, 1 + 0.8 * k, { gain: kind === 'far' ? 0.45 : 0.6 });
      worm(c, m.fx, 1, { dur: 5.8, kind, gain: kind === 'far' ? 0.6 : 0.6, pan: 0.15 });
      // the dive: sand pouring back as it goes under (the room's hold 2.2 s, then the dive)
      whoosh(c, m.fx, 9.2, { dur: 4, kind: 'deep', peak: 0.3, gain: kind === 'far' ? 0.5 : 0.8, seed: 83 });
    },
  })),

  // 9. Holy Cities, Jerusalem: lighting candles on the nave's floor, under the nave's hush
  ...(['catch', 'match', 'clink'] as CandleKind[]).map((kind, i) => ({
    id: `holy-candle-${ABC[i]}-${kind}`, seconds: 13, space: 'nave' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      roomTone(c, m.beds, { level: 0.5, fadeIn: 1 });
      [1.2, 5.2, 9.2].forEach((t, k) => {
        const b = candleBuffer(c, kind, k + 1);
        playBuffer(c, b, m.fx, t, { gain: 1.8, pan: [-0.3, 0.25, 0][k] });
        playBuffer(c, b, m.wet, t, { gain: 1.2 });
      });
    },
  })),

  // 10. Australia: from the coast (surf) through the fog bank rising (5 to 9 s) to the Blue Mountains' valley
  ...(['swallow', 'lift', 'hush'] as const).map((kind, i) => ({
    id: `australia-fog-${ABC[i]}-${kind}`, seconds: 17, space: 'valley' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const lp = biquad(c, 'lowpass', 12000, 0.5);
      const sea = c.createGain();
      lp.connect(sea).connect(m.beds);
      surf(c, lp, { distance: 0.35, level: 1, fadeIn: 1, period: 7 });
      // the fog closes over the sea: it darkens and goes
      lp.frequency.setValueAtTime(12000, 5); lp.frequency.exponentialRampToValueAtTime(kind === 'hush' ? 300 : 500, 9);
      sea.gain.setValueAtTime(1, 5); sea.gain.linearRampToValueAtTime(0, 9.5);
      if (kind !== 'hush') whoosh(c, m.fx, 4.8, { dur: 5, kind: kind === 'swallow' ? 'deep' : 'air', peak: 0.55, gain: kind === 'swallow' ? 0.9 : 1, seed: 91 });
      if (kind === 'lift') {
        const w = wind(c, m.beds, { strength: 0.5, brightness: 0.5, whistle: 0.2, level: 0, seed: 92 });
        setAt(c, 4.5, () => w.set(1, 2)); setAt(c, 8.5, () => w.set(0.25, 3));
      }
      // the valley: the shower on the trees, under fog
      const rn = rain(c, m.beds, { heavy: kind === 'lift' ? 0.6 : 0.3, leaves: 0.8, level: 0, seed: 93 });
      setAt(c, 8.2, () => rn.set(kind === 'hush' ? 0.7 : 1, 2.5));
    },
  })),

  // ---- Round two (October 29, afternoon): the four moments Jack sent back ----

  // 3. Wyoming's island, again: calmer and quieter, the river fainter, the sage's wind, real water
  { id: 'wyoming-r2-a-far', seconds: 16, build: (c, m) => { river(c, m.beds, { distance: 0.65, level: 0.4, fadeIn: 2 }); sage(c, m.beds, { strength: 0.3, gustiness: 0.6, level: 0.45, fadeIn: 2, seed: 61 }); } },
  { id: 'wyoming-r2-b-sage', seconds: 16, build: (c, m) => { sage(c, m.beds, { strength: 0.55, gustiness: 0.8, level: 0.7, fadeIn: 2, seed: 62 }); river(c, m.beds, { distance: 0.9, level: 0.3, fadeIn: 2 }); } },
  { id: 'wyoming-r2-c-quiet', seconds: 16, build: (c, m) => { river(c, m.beds, { distance: 1, level: 0.3, fadeIn: 2 }); sage(c, m.beds, { strength: 0.22, gustiness: 0.9, level: 0.45, fadeIn: 2, seed: 63 }); } },

  // 7. Elevation's lake, again: the hand dragged through the water (two passes), a click's stone after each
  ...(['wake', 'paddle', 'trail'] as WakeKind[]).map((kind, i) => ({
    id: `elevation-r2-${ABC[i]}-${kind}`, seconds: 13, space: 'valley' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      lakeEdge(c, m.beds, { calm: 0.8, level: 0.7, fadeIn: 1 });
      const v = wakeVoice(c, m.fx, kind, 7 + i);
      for (const [a, b] of [[1, 5], [8, 10.2]]) {
        for (let t = a; t < b; t += 0.03) v.set(0.9 * Math.sin((Math.PI * (t - a)) / (b - a)) ** 0.8, b - a > 3 ? 1 : -1, t);
        v.set(0, 0, b);
      }
      for (const t of [6.4, 11]) {
        const st = stoneBuffer(c, 1, Math.floor(t));
        playBuffer(c, st, m.fx, t, { gain: 1, pan: 0.1 });
        playBuffer(c, st, m.wet, t, { gain: 0.3 });
      }
    },
  })),

  // 8. Arrakis, again: a sound-alike after Dune: Part Two built from scratch (no film audio). The dunes toy's own
  // timeline: the thumper planted at 1 s and beating every 0.8 s through the approach (2.6 s) and the sink (3.2 s),
  // the breach at 6.8 s, the hold, the dive at 11.4 s
  ...([['machine', 'growl'], ['heavy', 'cavern'], ['far', 'far']] as [ThumperKind, WormKind2][]).map(([th, wk], i) => ({
    id: `arrakis-r2-${ABC[i]}-${th}`, seconds: 18, space: 'open' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const bed = sand(c, m.beds, { wind: 0.55, level: 0.8, fadeIn: 1, seed: 84 + i });
      const beat = thumperBuffer(c, th, 3 + i);
      for (let k = 0; k < 8; k++) {
        const t = 1 + 0.8 * k;
        // through the sink the thumper rides down into the hole: each beat fainter
        const sinking = Math.max(0, Math.min(1, (t - 3.6) / 3.2));
        playBuffer(c, beat, m.fx, t, { gain: (th === 'far' ? 0.45 : 0.75) * (1 - 0.7 * sinking), pan: -0.1 });
      }
      setAt(c, 2.1, () => bed.stir(0.6, 1.5));
      setAt(c, 3.6, () => bed.stir(1, 2));
      setAt(c, 9.2, () => bed.stir(0.3, 2));
      setAt(c, 15, () => bed.stir(0, 3));
      wormRise(c, m.fx, m.wet, 1, { kind: wk, gain: th === 'far' ? 0.2 : 0.26, pan: 0.15, seed: 5 + i });
    },
  })),

  // Round three (October 29, evening): published recordings (CC0 and CC-BY, Freesound; site/public/_sound/CREDITS.md),
  // cut by ~/.local/share/archipelago-review/sound-r3-work/cut.py into the recordings directory render.mjs is given.
  // 3. Wyoming's island, mixed by where the eye is, flown along FLIGHT
  wyomingR3('wyoming-r3-a-creek', { river: 'wy-river-264180.wav', wade: 'wy-wade-637960.wav', sage: 'wy-sage-503209.wav', trees: 'wy-trees-17508.wav', high: 'wy-high-135193.wav' }, { trees: 0.09 }),
  wyomingR3('wyoming-r3-b-stream', { river: 'wy-river-446019.wav', wade: 'wy-wade-433589.wav', sage: 'wy-sage-620099.wav', trees: 'wy-trees-181801.wav', high: 'wy-high-181252.wav' }, { trees: 0.22, high: 0.12, river: 0.26, wade: 0.22 }),
  wyomingR3('wyoming-r3-c-quieter', { river: 'wy-river-264180.wav', wade: 'wy-wade-637960.wav', sage: 'wy-sage-503209.wav', trees: 'wy-trees-17508.wav', high: 'wy-high-135193.wav' }, { river: 0.2, wade: 0.18, trees: 0.09 }),
  // 7. Elevation's lake: still water, a hand skimming it, a pebble
  lakeR3('elevation-r3-a-hand', { hand: 'lake-hand-576593.wav', still: 'lake-still-464799.wav', stone: 'lake-plip-160119.wav', stoneGain: 2.5, stillGain: 0.25 }),
  lakeR3('elevation-r3-b-light', { hand: 'lake-hand-783809.wav', still: 'lake-still-464799.wav', stone: 'lake-plip-364700.wav', share: 0.25, stoneGain: 0.5, stillGain: 0.25 }),
  lakeR3('elevation-r3-c-tub', { hand: 'lake-hand-431627.wav', still: 'lake-still-528067.wav', stone: 'lake-plip-178736.wav', stoneGain: 0.6, stillGain: 0.25, handRms: 0.2 }),
  // 9. The candle: a real match struck and the flame taking
  candleR3('holy-r3-a-match', 'candle-a-248236.wav'),
  candleR3('holy-r3-b-match', 'candle-b-248237.wav'),
  candleR3('holy-r3-c-close', 'candle-c-193301.wav', 0.35),
  // Jack's picks as they ship (October 29, 2026): the same scenes' code with the files in site/public/_sound/ (render
  // with that folder as the recordings), to check the shipped encodes against the round-three renders he picked.
  wyomingR3('shipped-wyoming', WYOMING_SETS.a.files, WYOMING_SETS.a.gains),
  lakeShipped('shipped-elevation'),
  candleShipped('shipped-holy'),

  // 9. Jerusalem's nave, again: a match struck to light a candle, three candles
  ...(['match', 'shake', 'close'] as MatchKind[]).map((kind, i) => ({
    id: `holy-r2-${ABC[i]}-${kind}`, seconds: 14, space: 'nave' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      roomTone(c, m.beds, { level: 0.3, fadeIn: 1 });
      [0.8, 5.2, 9.6].forEach((t, k) => {
        const b = matchBuffer(c, kind, k + 1);
        playBuffer(c, b, m.fx, t, { gain: 1.4, pan: [-0.3, 0.25, 0][k] });
        playBuffer(c, b, m.wet, t, { gain: kind === 'close' ? 0.4 : 0.9 });
      });
    },
  })),

  // ---- Levels (November 5, 2026): every place's bed at the state a visitor mostly hears, and the touches over it,
  // through the scenes' own code and each place's levels (mix.ts PLACE), rendered with site/public/_sound as the
  // recordings: node tools/sound/render.mjs <out> '^level-' site/public/_sound
  ...levelSamples(),
  ...roomSamples(),
];

/** An equal-power weight on a timeline: in from a to b, whole to c, out to d (seconds). */
const span = (t: number, a: number, b: number, c: number, d: number) =>
  t <= a || t >= d ? 0 : t < b ? Math.sin((Math.PI / 2) * (t - a) / (b - a)) : t <= c ? 1 : Math.sin((Math.PI / 2) * (d - t) / (d - c));
/** fn(t) four times a second, as the rooms' scenes read the page (passages.ts every) */
const poll = (c: BaseAudioContext, secs: number, fn: (t: number) => void) => { for (let t = 0; t <= secs; t += 0.25) setAt(c, t, () => fn(t)); };

/** November 6, 2026 (Jack's listening of November 5, late night, verbatim §9): Elevation's shore by its parts and a
 *  scroll through Meteora, and Arrakis's sand, at each passage alone and in a scroll from the desert's night into the
 *  dunes, rendered before and after the change (clips in Portfolio/builds/sound-2026-11-06-rooms/clips/):
 *  node tools/sound/render.mjs <out> '^(level-elevation|walk-|level-arrakis-(night|desert))' site/public/_sound
 *  The walk through Meteora (60 s): the afternoon's last rows, the haze rising (12 to 20 s), Meteora's photographs
 *  (from 20 s), the sunset from 44 s. */
function roomSamples(): Sample[] {
  const meteoraWalk = (t: number) => ({ 'hallstatt-evening': span(t, -1, -1, 6, 12), meteora: span(t, 6, 12, 44, 50), sunset: span(t, 44, 50, 99, 99) });
  // the chant on the same scroll: the label rising over the first photograph (19 to 23 s), out with the last row
  // (41 to 46 s), as scenes/elevation.ts meteoraChant
  const chantWalk = (t: number) => span(t, 19, 23, 41, 46);
  const files = [SHORE.spring, SHORE.winter, METEORA.chant];
  const shoreOf = (m: Mix) => shoreBeds(m, { birds: rec(SHORE.spring), winter: rec(SHORE.winter), chant: rec(METEORA.chant) });
  return [
    ...ELEVATION_PARTS.map((p): Sample => ({
      id: `level-elevation-${p}`, seconds: 24, space: 'shore', files,
      build: (_c, m) => { placeMix(m, 'high-places'); shoreOf(m).set({ ...ELEVATION_ROOM[p], chant: p === 'meteora' ? 1 : 0 }, 0.8); },
    })),
    {
      id: 'walk-elevation-meteora', seconds: 60, space: 'shore', files,
      build: (c, m) => {
        placeMix(m, 'high-places');
        const shore = shoreOf(m);
        poll(c, 60, (t) => shore.set({ ...elevationLevels(meteoraWalk(t)), chant: chantWalk(t) }));
      },
    },
    {
      // the desert's night (to 8 s) into the dunes (from 12 s), and on to the greening's rain (from 34 s)
      id: 'walk-arrakis-desert', seconds: 40, space: 'open', files: Object.values(ARRAKIS_FILES),
      build: (c, m) => {
        placeMix(m, 'sand-to-sea');
        const bufs: ArrakisBufs = {};
        for (const [k, f] of Object.entries(ARRAKIS_FILES) as [keyof typeof ARRAKIS_FILES, string][]) bufs[k] = rec(f);
        const beds = arrakisBeds(m, bufs);
        poll(c, 40, (t) => beds.set({ night: span(t, -1, -1, 8, 12), desert: span(t, 8, 12, 30, 34), rain: span(t, 30, 34, 99, 99) }));
      },
    },
  ];
}

/** Round three's Wyoming flight (46 s): the eye from the zoomed-out view down into the sage, across to the floodplain's
 *  trees, to the river's bank, into the water and under it, its place in the field mixed as the islands page mixes it
 *  (scenes/wyoming.ts). Stops picked from the field (east, north; tools/sound/wyoming_field.py): the terrace's sage
 *  118 m from the water, cottonwoods 68 m from it, an open bank 4 m from it, the water 0.7 m deep. */
export const FLIGHT: { t: number; e: number; n: number; h?: number; water?: number; what: string }[] = [
  { t: 0, e: -1780, n: 1430, h: 300, what: 'zoomed out, 300 m over the island' },
  { t: 6, e: -1780, n: 1430, h: 300, what: '' },
  { t: 11, e: -1854, n: 1128, h: 1.6, what: 'standing in the sage on the terrace, 118 m from the river' },
  { t: 17, e: -1854, n: 1128, h: 1.6, what: '' },
  { t: 20, e: -1950, n: 1444, h: 2, what: 'in the cottonwoods on the floodplain, 68 m from the river' },
  { t: 26, e: -1950, n: 1444, h: 2, what: '' },
  { t: 29, e: -1922, n: 1344, h: 1.6, what: 'on the open bank, 4 m from the water' },
  { t: 35, e: -1922, n: 1344, h: 1.6, what: '' },
  { t: 37, e: -1930, n: 1328, water: 0.5, what: 'standing in the river, the eye half a metre over the surface' },
  { t: 42, e: -1930, n: 1328, water: 0.5, what: '' },
  { t: 43, e: -1930, n: 1328, water: -0.5, what: 'under the surface' },
  { t: 46, e: -1930, n: 1328, water: -0.5, what: '' },
];

/** The eye at time t along FLIGHT: (east, north) and height eased between stops; over land never under 1 m. */
function flightAt(f: Uint8Array, t: number): { e: number; n: number; y: number } {
  const k = Math.max(0, FLIGHT.findIndex((s, i) => i + 1 < FLIGHT.length && t < FLIGHT[i + 1].t));
  const a = FLIGHT[k], b = FLIGHT[Math.min(FLIGHT.length - 1, k + 1)];
  const u0 = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
  const u = u0 * u0 * (3 - 2 * u0);
  const e = a.e + (b.e - a.e) * u, n = a.n + (b.n - a.n) * u;
  const yOf = (s: typeof a) => { const p = fieldAt(f, s.e, s.n); return s.water != null ? (p.level ?? p.ground) + s.water : p.ground + (s.h ?? 2); };
  const y = yOf(a) + (yOf(b) - yOf(a)) * u;
  const ground = fieldAt(f, e, n).ground;
  // (between two stops in the water the eye is never held over the ground: it held round three's 'under' 1 m up to 44.5 s)
  return { e, n, y: b.water != null && (u > 0.5 || a.water != null) ? y : Math.max(y, ground + 1) };
}

/** A Wyoming candidate set flown along FLIGHT: the eye's place mixed every 0.1 s, as the page polls it. */
function wyomingR3(id: string, set: Partial<Record<WyomingLayer, string>>, gains?: Partial<Record<WyomingLayer, number>>): Sample {
  return {
    id, seconds: 46, files: Object.values(set) as string[], data: [FIELD.file],
    build: (c, m) => {
      const bufs: Partial<Record<WyomingLayer, AudioBuffer>> = {};
      for (const [k, f] of Object.entries(set) as [WyomingLayer, string][]) bufs[k] = rec(f);
      const bed = wyomingBed(m, bufs, { fadeIn: 1.5, gains });
      const f = datas.get(FIELD.file)!;
      for (let t = 0; t < 46; t += 0.1) {
        const p = flightAt(f, t);
        bed.place(wyomingMix(fieldAt(f, p.e, p.n), p.y), t);
      }
    },
  };
}

/** Round three's lake (13 s): the still water, two drags of the hand (1 to 5 s, 8 to 10.4 s) and a pebble at 6.4 s
 *  and 11.2 s, on the dry shore space. `share` is the hand recording's threshold for its active parts. */
function lakeR3(id: string, o: { still: string; hand: string; stone: string; share?: number; stoneGain?: number; stillGain?: number; handRms?: number }): Sample {
  return {
    id, seconds: 13, space: 'shore', files: [o.still, o.hand, o.stone],
    build: (c, m) => {
      const still = loopRecording(c, rec(o.still), m.beds, { rms: 0.1, offset: 3 });
      still.out.gain.setValueAtTime(0, 0);
      still.out.gain.linearRampToValueAtTime(o.stillGain ?? 0.5, 1.5);
      const v = skimVoice(c, m.fx, rec(o.hand), { share: o.share, rms: o.handRms, offset: 0 });
      const pass = (t0: number, t1: number) => {
        for (let t = t0; t <= t1 + 0.6; t += 0.05) {
          const u = (t - t0) / (t1 - t0);
          v.set(u >= 0 && u <= 1 ? Math.sin(Math.PI * u) ** 0.8 * (0.75 + 0.25 * Math.sin(u * 9)) : 0, t);
        }
      };
      pass(1, 5);
      pass(8, 10.4);
      for (const [t, pan] of [[6.4, -0.2], [11.2, 0.3]]) {
        playBuffer(c, rec(o.stone), m.fx, t, { gain: o.stoneGain ?? 1, pan });
        playBuffer(c, rec(o.stone), m.wet, t, { gain: 0.15 });
      }
    },
  };
}

/** Round three's candle (14 s): the nave's hush and three candles lit, each a recording cut from a real match struck
 *  and a wick catching (one fluid strike, not the two separate sounds he heard in round two). */
function candleR3(id: string, cut: string, wet = 0.5): Sample {
  return {
    id, seconds: 14, space: 'nave', files: [cut],
    build: (c, m) => {
      roomTone(c, m.beds, { level: 0.3, fadeIn: 1 });
      [0.8, 5.2, 9.6].forEach((t, k) => {
        playBuffer(c, rec(cut), m.fx, t, { gain: 1, pan: [-0.3, 0.25, 0][k], rate: [1, 0.97, 1.03][k] });
        playBuffer(c, rec(cut), m.wet, t, { gain: wet, rate: [1, 0.97, 1.03][k] });
      });
    },
  };
}

/** The lake as the room plays it (scenes/elevation.ts lakeSound), on lakeR3's timeline: the still water in over
 *  1.5 s, two drags, two stones. */
function lakeShipped(id: string): Sample {
  return {
    id, seconds: 13, space: 'shore', files: [LAKE.still, LAKE.hand, LAKE.stone],
    build: (c, m) => {
      const lake = lakeSound(m, { still: rec(LAKE.still), hand: rec(LAKE.hand), stone: rec(LAKE.stone) }, { offset: 0 });
      lake.water(0, 0);
      for (let t = 0; t <= 1.5; t += 0.1) lake.water(t / 1.5, t);
      const pass = (t0: number, t1: number) => {
        for (let t = t0; t <= t1 + 0.6; t += 0.05) {
          const u = (t - t0) / (t1 - t0);
          lake.skim(u >= 0 && u <= 1 ? Math.sin(Math.PI * u) ** 0.8 * (0.75 + 0.25 * Math.sin(u * 9)) : 0, t);
        }
      };
      pass(1, 5);
      pass(8, 10.4);
      lake.stone(-0.2, 6.4);
      lake.stone(0.3, 11.2);
    },
  };
}

/** The candle as the room plays it (scenes/holy-cities.ts lightCandle), on candleR3's timeline. */
function candleShipped(id: string): Sample {
  return {
    id, seconds: 14, space: 'nave', files: [CANDLE.file],
    build: (c, m) => {
      roomTone(c, m.beds, { level: 0.3, fadeIn: 1 });
      [0.8, 5.2, 9.6].forEach((t, k) => lightCandle(m, rec(CANDLE.file), t, [-0.3, 0.25, 0][k], [1, 0.97, 1.03][k]));
    },
  };
}

/** The levels' renders (November 5, 2026): each place's bed alone at the state a visitor mostly hears (an island at
 *  its start view, each room passage at its whole), 24 s, and the touches over a bed, through the places' levels
 *  (mix.ts PLACE). render.mjs prints each one's short-term loudness after its first 4 s (median and loudest) and its
 *  loudest momentary, the figures mix.ts PLACE is set from. */
function levelSamples(): Sample[] {
  const wyFiles = Object.values(WYOMING_SETS.a.files) as string[];
  const wyBufs = () => {
    const b: Partial<Record<WyomingLayer, AudioBuffer>> = {};
    for (const [k, f] of Object.entries(WYOMING_SETS.a.files) as [WyomingLayer, string][]) b[k] = rec(f);
    return b;
  };
  // Mallorca's island plays the Arrakis room's sea and wind (November 5, 2026: recordings)
  const mallorcaFiles = [ARRAKIS_FILES.sea, ARRAKIS_FILES.wind];
  const mallorcaBufs = () => ({ sea: rec(ARRAKIS_FILES.sea), wind: rec(ARRAKIS_FILES.wind) });
  const island = (id: string, make: (m: Mix) => { set(v: number, s?: number): void }, files?: string[]): Sample => ({
    id: `level-island-${id}`, seconds: 24, space: 'lake', files,
    build: (_c, m) => { placeMix(m, 'islands'); make(trimmed(m, `island-${id}`)).set(1, 0.8); },
  });
  /** a hand moving through the water from t0 to t1 (Elevation's lake): its speed rising and falling, the lapping
   *  under it, settling after (scenes/elevation.ts since bc53275d) */
  const stroke = (lake: ReturnType<typeof lakeSound>, t0: number, t1: number) => {
    for (let t = t0; t <= t1 + 0.6; t += 0.05) {
      const u = (t - t0) / (t1 - t0), on = u >= 0 && u <= 1;
      lake.skim(on ? Math.sin(Math.PI * u) ** 0.8 * (0.75 + 0.25 * Math.sin(u * 9)) : 0, t);
      lake.water(on ? 1 : 0, t);
    }
  };
  return [
    island('sand-to-sea', (m) => mallorcaIsland(m, mallorcaBufs()), mallorcaFiles),
    island('abisko', (m) => abiskoIsland(m, 'wind')),
    island('high-places', (m) => hallstattIsland(m, { lake: rec(LAKE.still), birds: rec(SHORE.birds) }), [LAKE.still, SHORE.birds]),
    island('australia', australiaIsland),
    island('holy-cities', (m) => vaticanIsland(m, { chant: rec(VATICAN.chant), crowd: rec(VATICAN.crowd) }), [VATICAN.chant, VATICAN.crowd]),
    {
      // Wyoming's start view: the island opens zoomed in, the eye 8.5 m over the sage 50 m from the river (east -1619.5,
      // north 1329.3, height -21.7: window.__wyomingSound.last() on the built page, November 5, 2026)
      id: 'level-island-wyoming', seconds: 24, space: 'lake', files: wyFiles, data: [FIELD.file],
      build: (_c, m) => {
        placeMix(m, 'islands');
        const bed = wyomingBed(trimmed(m, 'island-wyoming'), wyBufs(), { fadeIn: 1.5, gains: WYOMING_SETS.a.gains });
        const f = datas.get(FIELD.file)!;
        bed.place(wyomingMix(fieldAt(f, -1619.5, 1329.27), -21.71), 0);
      },
    },
    {
      // and zoomed all the way out (FLIGHT's first stop, 300 m over it)
      id: 'level-island-wyoming-high', seconds: 24, space: 'lake', files: wyFiles, data: [FIELD.file],
      build: (_c, m) => {
        placeMix(m, 'islands');
        const bed = wyomingBed(trimmed(m, 'island-wyoming'), wyBufs(), { fadeIn: 1.5, gains: WYOMING_SETS.a.gains });
        const f = datas.get(FIELD.file)!, p = fieldAt(f, FLIGHT[0].e, FLIGHT[0].n);
        bed.place(wyomingMix(p, p.ground + (FLIGHT[0].h ?? 300)), 0);
      },
    },
    {
      // and round three's flight through it (zoomed out, the sage, the cottonwoods, the bank, the river, under it)
      id: 'level-island-wyoming-flight', seconds: 46, space: 'lake', files: wyFiles, data: [FIELD.file],
      build: (_c, m) => {
        placeMix(m, 'islands');
        const bed = wyomingBed(trimmed(m, 'island-wyoming'), wyBufs(), { fadeIn: 1.5, gains: WYOMING_SETS.a.gains });
        const f = datas.get(FIELD.file)!;
        for (let t = 0; t < 46; t += 0.1) { const p = flightAt(f, t); bed.place(wyomingMix(fieldAt(f, p.e, p.n), p.y), t); }
      },
    },
    {
      // the Enter rush at 6 s over Mallorca's island, its bed fading under it as the page fades it
      id: 'level-touch-enter', seconds: 14, space: 'lake', files: mallorcaFiles,
      build: (c, m) => {
        placeMix(m, 'islands');
        const s = mallorcaIsland(trimmed(m, 'island-sand-to-sea'), mallorcaBufs());
        s.set(1, 0.8);
        setAt(c, 6, () => s.set(0, 3.5 * 0.7));
        whoosh(c, m.fx, 6.02, { dur: 3.9, kind: 'air', peak: 0.62, gain: 1.4 });
      },
    },
    {
      // two clicks on Abisko's island's ice (5 s, 9 s) over its wind
      id: 'level-touch-island-ice', seconds: 14, space: 'lake',
      build: (c, m) => {
        placeMix(m, 'islands');
        abiskoIsland(trimmed(m, 'island-abisko'), 'wind').set(1, 0.8);
        [5, 9].forEach((t, k) => iceCrack(c, m.fx, m.wet, t, { kind: 'boom', strength: 0.85, pan: 0, seed: k + 3 }));
      },
    },
    { id: 'level-abisko-day', seconds: 24, space: 'lake', build: (_c, m) => { placeMix(m, 'abisko'); abiskoBeds(m, { startNight: 0 }).set(0, 2.4, 0, 1); } },
    { id: 'level-abisko-night', seconds: 24, space: 'lake', build: (_c, m) => { placeMix(m, 'abisko'); abiskoBeds(m, { startNight: 1 }).set(1, 1, 0, 1); } },
    {
      id: 'level-touch-abisko-ice', seconds: 14, space: 'lake',
      build: (c, m) => {
        placeMix(m, 'abisko');
        abiskoBeds(m, { startNight: 0 }).set(0, 2.4, 0, 1);
        [5, 9].forEach((t, k) => iceCrack(c, m.fx, m.wet, t, { kind: 'boom', strength: 0.7, pan: 0, seed: k + 3 }));
      },
    },
    {
      // Elevation has no bed (the water only under the hand): two strokes through the water and two stones
      id: 'level-touch-elevation', seconds: 14, space: 'shore', files: [LAKE.still, LAKE.hand, LAKE.stone],
      build: (_c, m) => {
        placeMix(m, 'high-places');
        const lake = lakeSound(m, { still: rec(LAKE.still), hand: rec(LAKE.hand), stone: rec(LAKE.stone) }, { offset: 0 });
        stroke(lake, 1, 5);
        stroke(lake, 8, 10.4);
        lake.stone(-0.2, 6.4);
        lake.stone(0.3, 12);
      },
    },
    {
      // one stone alone (the check's first touch is one)
      id: 'level-touch-elevation-stone', seconds: 6, space: 'shore', files: [LAKE.still, LAKE.hand, LAKE.stone],
      build: (_c, m) => {
        placeMix(m, 'high-places');
        lakeSound(m, { still: rec(LAKE.still), hand: rec(LAKE.hand), stone: rec(LAKE.stone) }, { offset: 0 }).stone(0, 1);
      },
    },
    {
      // Holy Cities: three candles lit in the Sepulchre, over its quiet (scenes/holy-cities.ts candles())
      id: 'level-touch-holy', seconds: 14, files: HOLY_ALL,
      build: (_c, m) => {
        const bed = holyRoom(m, { sepulchre: 1 });
        const lit = candles(m, { b: rec(CANDLE.file), a: rec(CANDLE.other) }, bed.wet);
        [1, 5.4, 9.8].forEach((t, k) => lit.light(t, [0.3, 0.7, 0.5][k], { take: k === 1 ? 1 : 0, rate: [1, 0.97, 1.03][k] }));
      },
    },
    // The rooms' toys alone (November 5, night), each at its level, for the loudness of each against its place's bed
    // (level-abisko-day, level-australia-sea, and the island's start view): Abisko's dogs one act after another, then
    // Jack's shutter; the gull's corn (a toss of six, two settling after a bounce), pecks, and a take-off's wingbeats
    // (three hard at the run's 4.2 Hz, then four at the flight's 3.3 Hz, smaller as it climbs); the island's team sent
    // from its start view (14 m).
    {
      id: 'level-toy-abisko-dogs', seconds: 22, space: 'lake', files: [DOGS_BANK.file, SHUTTER_BANK.file],
      build: (c, m) => {
        placeMix(m, 'abisko');
        const team = teamSounds(m, { dogs: rec(DOGS_BANK.file), shutter: rec(SHUTTER_BANK.file) });
        Object.keys(DOG_VOICES).forEach((act, k) => setAt(c, 0.5 + k * 2.4, () => team.dog(act, 0)));
        setAt(c, 0.5 + 8 * 2.4, () => team.jack(0));
      },
    },
    {
      id: 'level-toy-gull', seconds: 9, space: 'valley', files: [GULL_BANK.file],
      build: (c, m) => {
        placeMix(m, 'australia');
        const g = gullSounds(m, rec(GULL_BANK.file));
        [0, 0.02, 0.035, 0.05, 0.07, 0.09].forEach((t, k) => setAt(c, 0.5 + t, () => g.chip(0, 85, false)));
        [0.15, 0.19].forEach((t) => setAt(c, 0.5 + t, () => g.chip(0, 24, true)));
        [2.5, 3.7].forEach((t) => setAt(c, t, () => g.peck(0)));
        [0, 0.24, 0.48].forEach((t) => setAt(c, 5.5 + t, () => g.wing(0, 1, true)));
        [0, 0.3, 0.6, 0.9].forEach((t, k) => setAt(c, 6.3 + t, () => g.wing(0, 1 - 0.2 * k, false)));
      },
    },
    {
      id: 'level-toy-island-team', seconds: 8, space: 'lake', files: [TEAM_START.file, TEAM_RUN.file],
      build: (c, m) => {
        placeMix(m, 'islands');
        setAt(c, 1, () => teamStart(c, m.fx, 14, 0, 0, rec(TEAM_START.file), rec(TEAM_RUN.file)));
      },
    },
    // Holy Cities, November 6: each passage's bed alone (the palms' over the square, as #vatican hears them; Florence
    // at the top of the bell tower, half way down and at its foot), and its touches over the bed they sound in.
    ...HOLY_PASSAGES.filter((p) => p !== 'elsewhere' && p !== 'palms').map((p): Sample => ({
      id: `level-holy-${p}`, seconds: 24, files: HOLY_ALL, build: (_c, m) => { holyRoom(m, { [p]: 1 }); },
    })),
    { id: 'level-holy-palms', seconds: 24, files: HOLY_ALL, build: (_c, m) => { holyRoom(m, { square: 1, palms: 1 }); } },
    ...([['top', 0], ['mid', 0.5], ['foot', 1]] as const).map(([k, d]): Sample => ({
      id: `level-holy-florence-${k}`, seconds: 24, files: HOLY_ALL, build: (_c, m) => { holyRoom(m, { florence: 1 }, d); },
    })),
    {
      // one candle lit at 5 s, and (below) ten within a second: ten should be a few people's, a few dB over one
      id: 'level-toy-holy-candles-1', seconds: 12, files: HOLY_ALL,
      build: (_c, m) => {
        const bed = holyRoom(m, { sepulchre: 1 });
        candles(m, { b: rec(CANDLE.file), a: rec(CANDLE.other) }, bed.wet).light(5, 0.5, { take: 0, rate: 1 });
      },
    },
    {
      id: 'level-toy-holy-candles-10', seconds: 12, files: HOLY_ALL,
      build: (_c, m) => {
        const bed = holyRoom(m, { sepulchre: 1 });
        const lit = candles(m, { b: rec(CANDLE.file), a: rec(CANDLE.other) }, bed.wet);
        const r = rng(7);
        for (let k = 0; k < 10; k++) lit.light(5 + k * 0.1 + 0.03 * r(), 0.2 + 0.6 * r());
      },
    },
    {
      // the pointer through the fronds twice (5-7.5 s fast, 8.5-10.5 s slow), over the palms' wind and the square
      id: 'level-toy-holy-rustle', seconds: 13, files: HOLY_ALL,
      build: (c, m) => {
        holyRoom(m, { square: 1, palms: 1 });
        const v = skimVoice(c, m.fx, rec(HOLY_SHOTS.rustle), { rms: HOLY_TOUCH.rustleRms, share: 0.3, release: 0.35, offset: 0.2 });
        const pass = (t0: number, t1: number, px: number) => {
          for (let t = t0; t <= t1; t += 0.016) v.set(rustleOf(px * (0.6 + 0.4 * Math.sin((Math.PI * (t - t0)) / (t1 - t0)))), t);
          v.set(0, t1 + 0.12);
        };
        pass(5, 7.5, 1600);
        pass(8.5, 10.5, 500);
      },
    },
    {
      // two clicks' gusts among the fronds (5 s, 9 s)
      id: 'level-toy-holy-gust', seconds: 15, files: HOLY_ALL,
      build: (_c, m) => {
        holyRoom(m, { square: 1, palms: 1 });
        const g = bank(m.ctx, GUST_BANK, rec(GUST_BANK.file));
        [5, 9].forEach((t, k) => g.play('gust', m.fx, t, { gain: HOLY_TOUCH.gust, pan: k ? 0.2 : -0.2, take: k }));
      },
    },
    {
      // St Peter's bells as the dome comes up, over the basilica; the Duomo's bell and a gull at the bell tower's top
      id: 'level-toy-holy-bells', seconds: 12, files: HOLY_ALL,
      build: (_c, m) => { holyRoom(m, { dome: 1 }); playOnce(m.ctx, rec(HOLY_SHOTS.bells), m.fx, 5, { gain: HOLY_TOUCH.bells }); },
    },
    {
      id: 'level-toy-holy-duomo', seconds: 12, files: HOLY_ALL,
      build: (_c, m) => { holyRoom(m, { florence: 1 }, 0); playOnce(m.ctx, rec(HOLY_SHOTS.duomoBell), m.fx, 5, { gain: HOLY_TOUCH.duomoBell }); },
    },
    {
      id: 'level-toy-holy-gull', seconds: 18, files: HOLY_ALL,
      build: (_c, m) => { holyRoom(m, { florence: 1 }, 0); playOnce(m.ctx, rec(HOLY_SHOTS.gull), m.fx, 5, { gain: HOLY_TOUCH.gull, lowpass: 12000 }); },
    },
    {
      // the Sepulchre's own small sounds: someone's candle far off (5 s, 11 s), a camera's shutter (8.5 s)
      id: 'level-toy-holy-life', seconds: 15, files: [...HOLY_ALL, SHUTTER_BANK.file],
      build: (_c, m) => {
        const bed = holyRoom(m, { sepulchre: 1 });
        const L = SEPULCHRE_LIFE;
        [[5, 0], [11, 1]].forEach(([t, k]) => playOnce(m.ctx, rec(k ? CANDLE.other : CANDLE.file), m.fx, t, { gain: L.candleGain, pan: k ? 0.6 : -0.5, rate: 0.97, lowpass: L.candleLowpass, wet: bed.wet, wetGain: 0.8 }));
        bank(m.ctx, SHUTTER_BANK, rec(SHUTTER_BANK.file)).play('shutter', m.fx, 8.5, { gain: L.shutterGain, pan: 0.4, lowpass: L.shutterLowpass, wet: bed.wet, wetGain: 0.8, take: 0 });
      },
    },
    ...ARRAKIS_PASSAGES.map((p): Sample => ({
      id: `level-arrakis-${p}`, seconds: 24, space: 'open', files: Object.values(ARRAKIS_FILES),
      build: (_c, m) => {
        placeMix(m, 'sand-to-sea');
        const bufs: ArrakisBufs = {};
        for (const [k, f] of Object.entries(ARRAKIS_FILES) as [keyof typeof ARRAKIS_FILES, string][]) bufs[k] = rec(f);
        arrakisBeds(m, bufs).set({ [p]: 1 }, 0.8);
      },
    })),
    ...(['far', 'library', 'sea', 'rain'] as const).map((p): Sample => ({
      id: `level-australia-${p}`, seconds: 24, space: 'valley', files: Object.values(LIBRARY.files),
      build: (_c, m) => { placeMix(m, 'australia'); australiaBeds(m, { library: { whispers: rec(LIBRARY.files.whispers), pages: rec(LIBRARY.files.pages), typing: rec(LIBRARY.files.typing) } }).set({ [p]: 1 }, 0.8); },
    })),
    ...WYOMING_SECTIONS.map((s): Sample => ({
      id: `level-wyoming-${s}`, seconds: 24, space: 'valley', files: wyFiles,
      build: (_c, m) => { placeMix(m, 'wyoming'); wyomingBed(m, wyBufs(), { fadeIn: 1.5, gains: WYOMING_SETS.a.gains }).place(WYOMING_ROOM[s], 0); },
    })),
    // November 6 (the sound-rooms thread; Jack's §9 and §10). Abisko's whiteout scrolled through in 10 s, the night
    // into the day, with the prototype's rush (off since) and without it; the reading room's lamps lit by a hand, slowly
    // and then in one quick sweep through a desk (24 lamps in 0.45 s: the clicks spaced and capped); the gull's call as
    // it comes back in for more grain, over the coast's surf; the Abisko room's team set off from a stand by a scroll,
    // over the day's bed; and a trip from Holy Cities' Vatican to Wyoming: the square until the click at 3 s, the room
    // out in 0.12 s, Wyoming's island in (its river under the Tetons) with the poster, its 4 s descent from 3.7 s, gone
    // over the descent's last third.
    ...(['rush', 'none'] as const).map((kind): Sample => ({
      id: `level-abisko-whiteout-${kind}`, seconds: 16, space: 'lake',
      build: (c, m) => {
        placeMix(m, 'abisko');
        const b = abiskoBeds(m, { startNight: 1, whiteout: kind });
        b.set(1, 2.4, 0, 0.5);
        for (let t = 2; t <= 12.01; t += 0.1) {
          const p = (t - 2) / 10, k = p * p * (3 - 2 * p);
          setAt(c, t, () => b.set(1 - k, 2.4, Math.sin(Math.PI * p) ** 0.8));
        }
      },
    })),
    // (each toy also alone, '-alone', to set its level: its own momentary loudness against the bed's render)
    ...[false, true].map((alone): Sample => ({
      id: `level-toy-lamps${alone ? '-alone' : ''}`, seconds: 12, space: 'valley', files: [...Object.values(LIBRARY.files), LAMP_BANK.file],
      build: (c, m) => {
        placeMix(m, 'australia');
        if (!alone) australiaBeds(m, { library: { whispers: rec(LIBRARY.files.whispers), pages: rec(LIBRARY.files.pages), typing: rec(LIBRARY.files.typing) } }).set({ library: 1 }, 0.8);
        const L = lampSounds(m, rec(LAMP_BANK.file));
        [2, 2.45, 2.9, 3.55, 4.1, 4.4, 5.2].forEach((t, k) => setAt(c, t, () => L.click(-0.4 + 0.12 * k, t)));
        for (let k = 0; k < 24; k++) { const t = 7.5 + k * 0.019; setAt(c, t, () => L.click(-0.6 + k * 0.05, t)); }
      },
    })),
    ...[false, true].map((alone): Sample => ({
      id: `level-toy-gull-caw${alone ? '-alone' : ''}`, seconds: 10, space: 'valley', files: [...Object.values(LIBRARY.files), GULL_BANK.file, CAW_BANK.file],
      build: (c, m) => {
        placeMix(m, 'australia');
        if (!alone) australiaBeds(m, { library: { whispers: null, pages: null, typing: null } }).set({ sea: 1 }, 0.8);
        const g = gullSounds(m, rec(GULL_BANK.file), rec(CAW_BANK.file));
        setAt(c, 2.5, () => g.caw(0.3, 0.5));
        [0, 0.24].forEach((t) => setAt(c, 4.2 + t, () => g.wing(0.1, 1, true)));
        setAt(c, 7, () => g.caw(-0.2, 0.9));
      },
    })),
    ...[false, true].map((alone): Sample => ({
      id: `level-toy-abisko-team-off${alone ? '-alone' : ''}`, seconds: 10, space: 'lake', files: [TEAM_START.file, TEAM_RUN.file],
      build: (c, m) => {
        placeMix(m, 'abisko');
        if (!alone) abiskoBeds(m, { startNight: 0 }).set(0, 2.4, 0, 1);
        setAt(c, 2, () => roomTeamOff(c, m.fx, { pan0: -0.1, pan1: 0.6, dur: 4.6 }, rec(TEAM_START.file), rec(TEAM_RUN.file)));
      },
    })),
    {
      id: 'level-trip-holy-to-wyoming', seconds: 12, space: 'nave', files: [VATICAN.chant, VATICAN.crowd, ...wyFiles],
      build: (c, m) => {
        placeMix(m, 'holy-cities');
        holyBeds(m, { chant: rec(VATICAN.chant), crowd: rec(VATICAN.crowd) }).set({ vatican: 1 }, 0.8);
        const click = 3, film = 3.7, D = 4;
        setAt(c, click, () => { m.master.gain.setValueAtTime(m.master.gain.value, click); m.master.gain.linearRampToValueAtTime(0, click + TRIP.out); });
        const m2 = createMix(c, 'lake', 0);
        placeMix(m2, 'islands');
        const env = { reducedMotion: false, query: new URLSearchParams(''), picks: {} };
        const isl = islandSound(m2, 'wyoming', env, (mm) => {
          const bed = wyomingBed(mm, wyBufs(), { gains: WYOMING_SETS.a.gains, fadeIn: 0.01, tau: 0.4 });
          bed.place(WYOMING_ROOM.opener, 0);
          return bed;
        });
        isl.far(0, 0.01);
        isl.set(1, 0.05);
        m2.master.gain.setValueAtTime(0, click);
        m2.master.gain.linearRampToValueAtTime(1, click + TRIP.in);
        for (let t = film; t <= film + D + 0.01; t += 0.1) {
          const p = (t - film) / D, u = Math.max(0, Math.min(1, (p - TRIP.fall) / (1 - TRIP.fall)));
          setAt(c, t, () => isl.set(1 - u * u * (3 - 2 * u), 0.25));
        }
        m2.master.gain.setValueAtTime(1, 11.4);
        m2.master.gain.linearRampToValueAtTime(0, 11.95);
      },
    },
  ];
}

/** Offline, "later" is a scheduled change: a suspend at that time, the change, and on. */
const pendingAt: { t: number; fn: () => void }[] = [];
function setAt(_c: BaseAudioContext, t: number, fn: () => void) { pendingAt.push({ t, fn }); }

export function list() { return S.map(({ id, seconds, files, data }) => ({ id, seconds, files, data })); }

const recs = new Map<string, AudioBuffer>();
const datas = new Map<string, Uint8Array>();
/** render.mjs hands a recording in: 16-bit little-endian PCM, interleaved, base64. */
export function give(name: string, b64: string, channels: number, sr: number) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
  const n = Math.floor(pcm.length / channels);
  const buf = new AudioBuffer({ numberOfChannels: channels, length: n, sampleRate: sr });
  for (let c = 0; c < channels; c++) {
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = pcm[i * channels + c] / 32768;
    buf.copyToChannel(d, c);
  }
  recs.set(name, buf);
  provide(name, buf);
  return n / sr;
}
export function giveData(name: string, b64: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  datas.set(name, bytes);
  provideData(name, bytes);
  return bytes.length;
}
/** A recording handed in, by name (the candidate names it in `files`). */
function rec(name: string): AudioBuffer {
  const b = recs.get(name);
  if (!b) throw new Error(`recording ${name} not given`);
  return b;
}

export async function render(id: string, sr: number) {
  const s = S.find((x) => x.id === id);
  if (!s) throw new Error(`no sample ${id}`);
  const ctx = new OfflineAudioContext(2, Math.round(s.seconds * sr), sr);
  const m = createMix(ctx, s.space ?? 'open');
  pendingAt.length = 0;
  s.build(ctx, m);
  // the changes a page makes while it plays (a new photograph's wind), at their times; a suspend's time is rounded
  // to the render quantum (128 frames)
  const byT = new Map<number, (() => void)[]>();
  for (const p of pendingAt) {
    const q = Math.round((p.t * sr) / 128) * 128 / sr;
    if (q <= 0) { p.fn(); continue; }
    byT.set(q, [...(byT.get(q) ?? []), p.fn]);
  }
  for (const [t, fns] of byT) void ctx.suspend(t).then(() => { for (const f of fns) f(); void ctx.resume(); });
  // fade the render's last half second, so a bed cut at the end does not click
  m.master.gain.setValueAtTime(m.master.gain.value, s.seconds - 0.6);
  m.master.gain.linearRampToValueAtTime(0, s.seconds - 0.05);
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const pcm = new Int16Array(L.length * 2);
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767;
    pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { pcm: btoa(bin), peak };
}
