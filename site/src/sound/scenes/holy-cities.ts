// Holy Cities' room in sound, section by section (November 6, 2026; Jack's review after midnight, verbatim §10 of
// docs/ideation/2026-11-05-launch-day-recording-and-site-review.verbatim.md; the design, SOUND-DESIGN-2026-11-05.md
// §2.4; what was there before, SOUND-MAP-2026-10-29.md "Holy Cities").
//
// The page is heard where the window's middle stands, a passage at a time (each section is pure: its bed sounds in it
// and fades across its edges, never inside a neighbour's), read four times a second:
// - The opener, the palms and Palm Sunday: St Peter's Square on Palm Sunday 2025, the procession's chant over the
//   crowd, from Vatican Media's broadcast (VATICAN, below; Jack: "I like the Palm Sunday audio that was added").
//   Over the palms, their own wind: a palm's fronds in a light wind (PALMS). The pointer moving through them rustles
//   them, a click's gust rushes through them (Jack: "they need audio as your cursor goes through them. They need wind.
//   They also need a gust of wind when you click").
// - Into 14 April (the dome): St Peter's bells, once, as the dome's photographs come up (they ring every day at noon;
//   that day he photographed the square from the top of the dome at 12:12). Then the basilica's visitors, a murmur and
//   footsteps in the great church, quiet (Jack: "crowd noise in the Vatican specifically ... We wouldn't want it to be
//   too loud that's annoying").
// - 21 April and Rome's evening street: outside St Peter's, people passing on the stone; fainter and further off in
//   the street at dusk.
// - Florence: the Duomo's great bell, once, as the eye stands at the top of the bell tower (?duomobell=0 leaves it out); a gull going over now and
//   then while the eye is high; the Piazza del Duomo's crowd coming up as the eye comes down (Jack: "seagulls going
//   overhead for the Duomo section or like the bell chiming or people in the square"). Florence's streets: the
//   piazza further off.
// - The Holy Sepulchre (the nave that opens Jerusalem and its section, and the nave again at the room's ending): no
//   wind (the synthesized hush that stood here was a band of noise Jack heard as wind, "from our perspective it looks
//   like we're going underground"). The stone's own quiet, people whispering their prayers, and now and then someone
//   lighting a candle somewhere in the church or a camera's shutter (Jack: "close to quiet, but not actually quiet").
//   Short and dark, not a long echo ("I don't think there are echoes in there").
// - The Western Wall: the plaza's murmured prayer. The Old City: the market's alleys, further off.
// - Elsewhere: nothing (Jack: "I don't think we need audio for the assorted or elsewhere section").
//
// The visitor's candles (_candles.ts, and the tapers on the gallery's ledges, _candles-lights.ts): every click that
// lights one is heard, and each plays to its end, as if several people were lighting candles side by side (Jack: "I
// don't want the lighting of a second candle to stop the audio from the first candle from finishing"). Two takes of
// a match, each a little faster or slower, panned where it was lit; the more are sounding, the quieter each new one,
// so ten at once are a few people's matches, not one loud chord. The ghost pointer's candle and its gust are silent
// (they come through the scenes' own functions, not their DOM listeners).
//
// No default transition: the room's only transitions are the two bells, once a visit each, and none under reduced
// motion (index.ts).
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { fetchedLayer, recordedLayer, recording, skimVoice, type Layer } from '../recorded';
import { biquad, gainNode, reverb } from '../synth';
import { bank, logToy, type Bank, type BankSpec } from '../takes';
import { SHUTTER_BANK } from './abisko';
import { switchedOff } from './emitters';
import { every, middle, onPage, weightAt } from './passages';

/** The visitor's candle (Jack's pick of October 29, round three's B): JarredGibb's match from its strike, with
 *  roisin.gleeson's wick coming in under it as the flare dies, cut into one. `wet` is its send into the Sepulchre's
 *  stone (SEPULCHRE_SPACE). Since November 6 a second take, the same recordist's other match (round three's A), lights
 *  some of them. */
export const CANDLE = { file: 'candle-b-248237.m4a', other: 'candle-a-248236.m4a', gain: 1, wet: 0.35 };
/** Every candle lit is heard to its end (4.5 s), up to this many at once: more than a hand can light (it would take
 *  seven clicks a second to reach). */
export const CANDLE_VOICES = 32;
/** How a new candle's level falls with the candles already sounding: 1 / sqrt(1 + k n). Ten lit within a second rise
 *  about 4 dB over one (short-term; 3 dB at their loudest moment), where ten at full level would rise 10. */
export const CANDLE_CROWD = 0.8;

/** The Sepulchre's stone: a short, dark space (not the long nave of before: Jack, "I don't think there are echoes in
 *  there"). The candles and the church's own small sounds are sent to it. */
export const SEPULCHRE_SPACE = { seconds: 1.5, tone: 0.28, predelay: 0.012 };

/** The Vatican's square on Palm Sunday, 13 April 2025, on its island and in the room's opener, palms and Palm Sunday
 *  (Jack, November 5, evening: "find audio of the actual broadcast of last year's Palm Sunday"): from Vatican Media's
 *  broadcast of that morning (the international feed, no commentary; source and terms in CREDITS.md), in two layers:
 *  - the procession: two minutes of the choir's chant as the clergy walked up from the obelisk ("Pueri Hebraeorum,
 *    portantes ramos olivarum ... Hosanna in excelsis"), as the square heard it through the loudspeakers along the
 *    colonnade: its highs above 7.5 kHz gone, and the colonnade's echo (0.23 and 0.41 s);
 *  - the crowd: the square's own murmur from the same broadcast, the forty thousand waiting before the Mass began.
 *  Each high-passed (150 and 120 Hz), looped over 3 s. */
export const VATICAN = { chant: 'vatican-palms-chant-2025.m4a', crowd: 'vatican-palms-crowd-2025.m4a', fade: 3, chantShare: 1, crowdShare: 0.55 };

/** The square's share as the Vatican's island has it (its level measured, tools/sound/samples.ts level-holy-vatican);
 *  the island's scene (islands.ts) plays it at this too. */
export const HOLY_MIX = { square: 0.66 };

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

/** The room's recordings (under /_sound/; sources, licences and cuts in CREDITS.md). Beds: */
export const HOLY_FILES = {
  chant: VATICAN.chant,
  crowd: VATICAN.crowd,
  /** dobroide's light wind by a palm (the gusts below are the same palm's, the same day) */
  palms: 'holy-palms-wind-51035.m4a',
  /** inside St Peter's: visitors walking and talking low under the dome */
  basilica: 'holy-basilica-646649.m4a',
  /** outside St Peter's by its exit: people passing on the stone */
  outside: 'holy-stpeters-outside-28430.m4a',
  /** the Piazza del Duomo: tourists walking and talking, a spring morning */
  piazza: 'holy-piazza-733254.m4a',
  /** a great church's quiet: the stone, the people standing in it, now and then a whisper */
  tone: 'holy-sepulchre-tone-715662.m4a',
  /** people praying under their breath */
  prayer: 'holy-sepulchre-prayer-223804.m4a',
  /** the Western Wall's prayer area */
  wall: 'holy-wall-524354.m4a',
  /** the Old City's market by the Damascus Gate */
  market: 'holy-market-239920.m4a',
} as const;
export type HolyFile = keyof typeof HOLY_FILES;

/** The one-shots and voices. */
export const HOLY_SHOTS = {
  /** a palm's leaves moved by hand, for the pointer among the fronds (its active parts looped, recorded.ts skimVoice) */
  rustle: 'holy-palms-rustle-350699.m4a',
  /** St Peter's bells (two strokes and the third's start, from the square) */
  bells: 'holy-stpeters-bells-197458.m4a',
  /** the Duomo's great bell, two strokes, from the piazza */
  duomoBell: 'holy-duomo-bell-734014.m4a',
  /** a herring gull calling as it passes over a roof */
  gull: 'holy-gull-744592.m4a',
};

/** Three gusts in the same palm (dobroide), each about 4.5 s: a click's gust. */
export const GUST_BANK: BankSpec = { file: 'holy-palms-gusts-bank.m4a', takes: [['gust', 0.01, 4.5], ['gust', 4.84, 4.5], ['gust', 9.67, 4.5]] };

/** The passages, in the page's order: each is a section's (or sections') bed. */
export type HolyPassage = 'square' | 'palms' | 'dome' | 'april' | 'street' | 'florence' | 'fstreet' | 'sepulchre' | 'wall' | 'market' | 'elsewhere' | 'ending';
export const HOLY_PASSAGES: HolyPassage[] = ['square', 'palms', 'dome', 'april', 'street', 'florence', 'fstreet', 'sepulchre', 'wall', 'market', 'elsewhere', 'ending'];
/** Each passage's sections (their anchors). The palms are the #vatican section, over which the square goes on. */
export const HOLY_SECTIONS: Record<HolyPassage, string[]> = {
  square: ['opener', 'vatican', 'palm-sunday'],
  palms: ['vatican'],
  dome: ['st-peters-dome'],
  april: ['april-21'],
  street: ['rome-street'],
  florence: ['florence'],
  fstreet: ['florence-street'],
  sepulchre: ['jerusalem', 'holy-sepulchre'],
  wall: ['western-wall'],
  market: ['old-city'],
  elsewhere: ['elsewhere'],
  ending: ['ending'],
};

/** The layers: a recording each (some twice, at a distance: `far` darker), looped and levelled to one RMS, so the
 *  shares below alone set how loud each is (set by measuring each passage alone, tools/sound/samples.ts level-holy-*). */
type HolyLayer = 'chant' | 'crowd' | 'palms' | 'basilica' | 'outside' | 'outsideFar' | 'piazza' | 'piazzaFar' | 'tone' | 'prayer' | 'wall' | 'market';
const LAYER_FILE: Record<HolyLayer, HolyFile> = {
  chant: 'chant', crowd: 'crowd', palms: 'palms', basilica: 'basilica', outside: 'outside', outsideFar: 'outside',
  piazza: 'piazza', piazzaFar: 'piazza', tone: 'tone', prayer: 'prayer', wall: 'wall', market: 'market',
};
/** A layer's low-pass (Hz), for a place heard from further off; its start in the loop (s), so a recording used twice
 *  is not heard twice at once. */
const LAYER_OPTS: Partial<Record<HolyLayer, { lowpass?: number; offset?: number }>> = {
  crowd: { offset: 20 },
  outsideFar: { lowpass: 2400, offset: 14 },
  piazzaFar: { lowpass: 2600, offset: 17 },
  market: { lowpass: 3200 },
  prayer: { lowpass: 2600 },
};

/** Each passage's layers at their shares. Florence's piazza is set by the descent (`florenceAt`). */
export const HOLY_LEVELS: Record<HolyPassage, Partial<Record<HolyLayer, number>>> = {
  square: { chant: HOLY_MIX.square * VATICAN.chantShare, crowd: HOLY_MIX.square * VATICAN.crowdShare },
  palms: { palms: 0.38 },
  dome: { basilica: 0.45 },
  april: { outside: 0.36 },
  street: { outsideFar: 0.29 },
  florence: {},
  fstreet: { piazzaFar: 0.35 },
  sepulchre: { tone: 0.175, prayer: 0.067 },
  wall: { wall: 0.44 },
  market: { market: 0.45 },
  elsewhere: {},
  ending: { tone: 0.14, prayer: 0.037 },
};

/** Florence's piazza as the eye comes down from the bell tower (d 0 at the top, 1 at the foot of the descent and in
 *  the photographs under it): far and dark up there, whole and bright at the foot. */
export function florenceAt(d: number): { piazza: number; lowpass: number } {
  const u = Math.max(0, Math.min(1, d));
  return { piazza: 0.2 + 0.4 * u ** 1.3, lowpass: 900 * 12 ** u };
}

export type HolyBufs = Partial<Record<HolyFile, AudioBuffer | null>>;

/** The room's beds for given passage weights (0..1 each) and the descent (0..1). Each layer is made the first time a
 *  passage needs it and its recording is in (a visitor who stops at the palms never decodes Jerusalem's). Shared by
 *  the room and the level renders, which hand the recordings in. */
export function holyBeds(m: Mix, bufs: HolyBufs) {
  const layers: Partial<Record<HolyLayer, Layer & { lp?: BiquadFilterNode }>> = {};
  const last: Partial<Record<HolyLayer, number>> = {};
  let lastLp = -1;
  const make = (k: HolyLayer) => {
    const buf = bufs[LAYER_FILE[k]];
    if (!buf) return null;
    const o = LAYER_OPTS[k] ?? {};
    if (k === 'piazza') {
      // its own low-pass, moved with the descent
      const lp = biquad(m.ctx, 'lowpass', 1200, 0.5);
      lp.connect(m.beds);
      return { ...recordedLayer(m.ctx, buf, lp, { rms: 0.1, fade: 2, offset: 0 }), lp };
    }
    return recordedLayer(m.ctx, buf, m.beds, { rms: 0.1, fade: buf.duration > 40 ? 3 : 1.5, offset: o.offset ?? 0, lowpass: o.lowpass });
  };
  return {
    set(w: Partial<Record<HolyPassage, number>>, descent = 0, seconds = 0.8) {
      const lv: Partial<Record<HolyLayer, number>> = {};
      for (const p of HOLY_PASSAGES) {
        const x = w[p] ?? 0;
        if (x <= 0) continue;
        const shares = p === 'florence' ? { piazza: florenceAt(descent).piazza } : HOLY_LEVELS[p];
        for (const [k, g] of Object.entries(shares) as [HolyLayer, number][]) lv[k] = Math.min(2, (lv[k] ?? 0) + x * g);
      }
      for (const k of Object.keys(LAYER_FILE) as HolyLayer[]) {
        const v = lv[k] ?? 0;
        if (v > 0.001 && !layers[k]) { const l = make(k); if (l) layers[k] = l; }
        const l = layers[k];
        if (l && Math.abs((last[k] ?? -1) - v) > 0.003) { l.set(v, seconds); last[k] = v; }
      }
      const lp = layers.piazza?.lp;
      const f = florenceAt(descent).lowpass;
      if (lp && Math.abs(f - lastLp) > 20) { lp.frequency.setTargetAtTime(f, m.ctx.currentTime, 0.3); lastLp = f; }
      return lv;
    },
    stop(s = 1) { for (const l of Object.values(layers)) l?.stop(s); },
  };
}

/** The Sepulchre's stone as a send (SEPULCHRE_SPACE), at the mix's own send level, into the master. */
export function sepulchreSpace(m: Mix): AudioNode {
  const c = m.ctx;
  const send = gainNode(c, (m.wet as GainNode).gain.value);
  const hp = biquad(c, 'highpass', 180, 0.6);
  send.connect(hp).connect(reverb(c, SEPULCHRE_SPACE)).connect(m.master);
  return send;
}

/** One recording played once, a little faster or slower, panned, through a low-pass if given, with a send. */
export function playOnce(c: BaseAudioContext, buf: AudioBuffer, dest: AudioNode, when: number, o: { gain?: number; pan?: number; rate?: number; lowpass?: number; wet?: AudioNode; wetGain?: number } = {}) {
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = o.rate ?? 1;
  let head: AudioNode = src;
  const lp = o.lowpass ? biquad(c, 'lowpass', o.lowpass, 0.5) : null;
  if (lp) { src.connect(lp); head = lp; }
  const g = gainNode(c, o.gain ?? 1);
  const p = c.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
  head.connect(g).connect(p).connect(dest);
  const w = o.wet && (o.wetGain ?? 0) > 0 ? gainNode(c, (o.gain ?? 1) * (o.wetGain ?? 0)) : null;
  if (w && o.wet) head.connect(w).connect(o.wet);
  src.start(when);
  src.onended = () => { for (const n of [src, lp, g, p, w]) try { n?.disconnect(); } catch {} };
  return when + buf.duration / (o.rate ?? 1);
}

/** The candles: every one lit heard to its end, each new one quieter by how many are sounding (CANDLE_CROWD). */
export function candles(m: Mix, b: { b: AudioBuffer | null; a: AudioBuffer | null }, wet: AudioNode) {
  const ends: number[] = [];
  let lastTake = -1;
  return {
    /** a candle lit at `when` (ctx time), at window x 0..1; returns the gain it got, or -1 if none sounded */
    light(when: number, x01: number, o: { take?: number; rate?: number } = {}) {
      const c = m.ctx;
      while (ends.length && ends[0] <= when) ends.shift();
      const takes = [b.b, b.a].map((t, i) => [t, i] as const).filter(([t]) => t) as [AudioBuffer, number][];
      if (!takes.length || ends.length >= CANDLE_VOICES) return -1;
      // B (his pick) twice as often as A, never the same take three times running
      let i = o.take ?? (Math.random() < 0.65 ? 0 : 1);
      if (o.take === undefined && i === lastTake && Math.random() < 0.5) i = 1 - i;
      const [buf, take] = takes.find(([, k]) => k === i) ?? takes[0];
      lastTake = take;
      const n = ends.length;
      const gain = CANDLE.gain / Math.sqrt(1 + CANDLE_CROWD * n);
      const rate = o.rate ?? 0.92 + 0.16 * Math.random();
      // (a candle lit while others sound starts a few ms off the click, so two lit at once never sum in phase)
      const at = when + (n ? 0.004 + 0.026 * Math.random() : 0.004);
      const pan = Math.max(-0.7, Math.min(0.7, (x01 - 0.5) * 1.3 + (n ? (Math.random() - 0.5) * 0.15 : 0)));
      const end = playOnce(c, buf, m.fx, at, { gain, pan, rate, lowpass: n ? 9000 + 9000 * Math.random() : undefined, wet, wetGain: CANDLE.wet });
      ends.push(end);
      ends.sort((p, q) => p - q);
      logToy({ name: 'candle', kind: take ? 'a' : 'b', take, at, gain });
      return gain;
    },
    sounding(at = m.ctx.currentTime) { return ends.filter((e) => e > at).length; },
  };
}

/** The Sepulchre's own small sounds, while its passage is heard: someone lighting a candle somewhere in the church
 *  every 7 to 14 s (Jack: "every 10 seconds or something someone lights a candle in the background"), a camera's
 *  shutter every 20 to 45 s ("the quiet click of a photograph"), each far off: low, darker, more of the stone. */
export const SEPULCHRE_LIFE = { candleEvery: [7, 14], candleGain: 0.32, candleLowpass: 3200, shutterEvery: [20, 45], shutterGain: 0.25, shutterLowpass: 3800 };

export interface HolyMarks { sections: Record<string, Element | null>; duomo: Element | null }

/** The passages' weights for where the window's middle is, and Florence's descent (0..1). A section's bed comes in
 *  across its top edge and goes across its bottom: the fades are centred on the gap between two sections (or the edge
 *  they share) and as wide as the gap, at least half a screen, so a bed is gone a little inside its neighbour. */
export function holyWeights(el: HolyMarks): { w: Partial<Record<HolyPassage, number>>; descent: number } {
  const { y, vh } = middle();
  const order = Object.entries(el.sections).map(([id, e]) => ({ id, r: onPage(e) })).filter((s) => s.r) as { id: string; r: { top: number; bottom: number } }[];
  const span: Record<string, { a: number; b: number; c: number; d: number }> = {};
  order.forEach((s, i) => {
    const prev = order[i - 1], next = order[i + 1];
    const top = prev ? (prev.r.bottom + s.r.top) / 2 : -Infinity;
    const topHalf = prev ? Math.max(0.25 * vh, (s.r.top - prev.r.bottom) / 2) : 0;
    const bot = next ? (s.r.bottom + next.r.top) / 2 : Infinity;
    const botHalf = next ? Math.max(0.25 * vh, (next.r.top - s.r.bottom) / 2) : 0;
    span[s.id] = { a: top - topHalf, b: top + topHalf, c: bot - botHalf, d: bot + botHalf };
  });
  const w: Partial<Record<HolyPassage, number>> = {};
  for (const p of HOLY_PASSAGES) {
    let v = 0;
    for (const id of HOLY_SECTIONS[p]) if (span[id]) v = Math.max(v, weightAt(y, span[id]));
    // (sections of one passage that follow each other do not dip where they meet)
    const ids = HOLY_SECTIONS[p].filter((id) => span[id]);
    if (ids.length > 1) {
      const first = span[ids[0]], lastS = span[ids[ids.length - 1]];
      v = Math.max(v, weightAt(y, { a: first.a, b: first.b, c: lastS.c, d: lastS.d }));
    }
    if (v > 0) w[p] = v;
  }
  const d = onPage(el.duomo);
  const descent = d ? Math.max(0, Math.min(1, (scrollY - d.top) / Math.max(1, d.bottom - d.top - vh))) : 0;
  return { w, descent };
}

/** The pointer's speed among the fronds (window px a second) as the rustle's 0..1. */
export const rustleOf = (pxPerS: number) => Math.min(1, Math.max(0, pxPerS) / 1400) ** 0.7;

/** Their levels: the rustle under the pointer, a click's gust, the bells, the gull (each over the place's bed, set by
 *  measuring: tools/sound/samples.ts level-toy-holy-*). */
export const HOLY_TOUCH = { rustleRms: 0.2, gust: 0.55, bells: 0.5, duomoBell: 0.42, gull: 0.3 };

export default function holyCitiesScene(m: Mix, env: SceneEnv): Scene {
  placeMix(m, 'holy-cities');
  const c = m.ctx;
  const wet = sepulchreSpace(m);
  const room = document.querySelector('.room[data-room="holy-cities"]') ?? document;
  const sections: Record<string, Element | null> = {};
  for (const id of [...new Set(Object.values(HOLY_SECTIONS).flat())]) sections[id] = room.querySelector(`#${id}`);
  // the room's order is the page's: sort by place
  const sorted = Object.fromEntries(Object.entries(sections).sort(([, a], [, b]) => (onPage(a)?.top ?? 0) - (onPage(b)?.top ?? 0)));
  const marks: HolyMarks = { sections: sorted, duomo: room.querySelector('[data-hc-passage="duomo"]') };

  // the recordings, each fetched once the page is within two screens of its passage (the square's and the palms' at
  // once: they are the opener's)
  const bufs: HolyBufs = {};
  const shots: Record<keyof typeof HOLY_SHOTS | 'candleB' | 'candleA', AudioBuffer | null> = { rustle: null, bells: null, duomoBell: null, gull: null, candleB: null, candleA: null };
  const asked = new Set<string>();
  const get = (name: string, put: (b: AudioBuffer | null) => void) => {
    if (asked.has(name)) return;
    asked.add(name);
    void recording(c, name).then(put);
  };
  const need: Record<HolyPassage, () => void> = {
    square: () => { get(HOLY_FILES.chant, (b) => { bufs.chant = b; }); get(HOLY_FILES.crowd, (b) => { bufs.crowd = b; }); },
    palms: () => { get(HOLY_FILES.palms, (b) => { bufs.palms = b; }); get(HOLY_SHOTS.rustle, (b) => { shots.rustle = b; }); },
    dome: () => { get(HOLY_FILES.basilica, (b) => { bufs.basilica = b; }); get(HOLY_SHOTS.bells, (b) => { shots.bells = b; }); },
    april: () => get(HOLY_FILES.outside, (b) => { bufs.outside = b; }),
    street: () => get(HOLY_FILES.outside, (b) => { bufs.outside = b; }),
    florence: () => { get(HOLY_FILES.piazza, (b) => { bufs.piazza = b; }); get(HOLY_SHOTS.duomoBell, (b) => { shots.duomoBell = b; }); get(HOLY_SHOTS.gull, (b) => { shots.gull = b; }); },
    fstreet: () => get(HOLY_FILES.piazza, (b) => { bufs.piazza = b; }),
    sepulchre: () => {
      get(HOLY_FILES.tone, (b) => { bufs.tone = b; }); get(HOLY_FILES.prayer, (b) => { bufs.prayer = b; });
      get(CANDLE.file, (b) => { shots.candleB = b; }); get(CANDLE.other, (b) => { shots.candleA = b; });
    },
    wall: () => get(HOLY_FILES.wall, (b) => { bufs.wall = b; }),
    market: () => get(HOLY_FILES.market, (b) => { bufs.market = b; }),
    elsewhere: () => {},
    ending: () => need.sepulchre(),
  };
  need.square();
  need.palms();
  const gusts: Bank = bank(c, GUST_BANK);
  const shutter: Bank = bank(c, SHUTTER_BANK);
  const beds = holyBeds(m, bufs);
  const lit = candles(m, { get b() { return shots.candleB; }, get a() { return shots.candleA; } } as { b: AudioBuffer | null; a: AudioBuffer | null }, wet);
  let rustle: ReturnType<typeof skimVoice> | null = null;

  // the room's two transitions: each bell once a visit, as the page goes down into its part (never under reduced motion)
  // (the Duomo's bell is a liberty with the hour: it rings at noon, his Florence frames are from mid-afternoon; ?duomobell=0
  // leaves it out, as Wyoming's elk bugle has ?elkbugle=0)
  const rang = { bells: false, duomoBell: switchedOff(env.query, 'duomobell') };
  const ring = (k: 'bells' | 'duomoBell') => {
    if (rang[k] || env.reducedMotion || !shots[k] || c.state !== 'running') return;
    rang[k] = true;
    playOnce(c, shots[k]!, m.fx, c.currentTime + 0.02, { gain: HOLY_TOUCH[k] });
    logToy({ name: 'holy-bell', kind: k, take: 0, at: c.currentTime + 0.02, gain: HOLY_TOUCH[k] });
  };

  // the Sepulchre's small sounds and Florence's gull, on their own clocks while their passages are heard
  let state: { w: Partial<Record<HolyPassage, number>>; descent: number } = { w: {}, descent: 0 };
  let lastY = middle().y;
  let nextCandle = 0, nextShutter = 0, nextGull = 0;
  const rnd = (a: number, b: number) => a + (b - a) * Math.random();
  const life = () => {
    if (c.state !== 'running') return;
    const t = c.currentTime;
    const inside = Math.max(state.w.sepulchre ?? 0, (state.w.ending ?? 0) * 0.6);
    if (inside > 0.5) {
      const L = SEPULCHRE_LIFE;
      if (!nextCandle) nextCandle = t + rnd(2, 6);
      if (!nextShutter) nextShutter = t + rnd(8, 20);
      const take = Math.random() < 0.5 ? shots.candleB : shots.candleA;
      if (t >= nextCandle && take) {
        playOnce(c, take, m.fx, t + 0.02, { gain: L.candleGain * inside, pan: rnd(-0.8, 0.8), rate: rnd(0.9, 1.08), lowpass: L.candleLowpass, wet, wetGain: 0.8 });
        logToy({ name: 'holy-life', kind: 'candle', take: 0, at: t, gain: L.candleGain * inside });
        nextCandle = t + rnd(L.candleEvery[0], L.candleEvery[1]);
      }
      if (t >= nextShutter && shutter.ready) {
        shutter.play('shutter', m.fx, t + 0.02, { gain: L.shutterGain * inside, pan: rnd(-0.85, 0.85), lowpass: L.shutterLowpass, wet, wetGain: 0.8 });
        logToy({ name: 'holy-life', kind: 'shutter', take: 0, at: t, gain: L.shutterGain * inside });
        nextShutter = t + rnd(L.shutterEvery[0], L.shutterEvery[1]);
      }
    } else { nextCandle = 0; nextShutter = 0; }
    const high = (state.w.florence ?? 0) * (1 - state.descent);
    if (high > 0.35 && shots.gull) {
      if (!nextGull) nextGull = t + rnd(1.5, 4);
      if (t >= nextGull) {
        const g = HOLY_TOUCH.gull * (0.5 + 0.5 * high);
        playOnce(c, shots.gull, m.fx, t + 0.02, { gain: g, pan: rnd(-0.5, 0.5), rate: rnd(0.95, 1.05), lowpass: 6000 + 6000 * high });
        logToy({ name: 'holy-life', kind: 'gull', take: 0, at: t, gain: g });
        nextGull = t + rnd(22, 45);
      }
    } else if (high < 0.1) nextGull = 0;
  };

  const stopPoll = every(() => {
    state = holyWeights(marks);
    // fetch what is within two screens of the middle
    const { y, vh } = middle();
    for (const p of HOLY_PASSAGES) {
      if ((state.w[p] ?? 0) > 0) { need[p](); continue; }
      for (const id of HOLY_SECTIONS[p]) {
        const r = onPage(marks.sections[id]);
        if (r && y > r.top - 2.2 * vh && y < r.bottom + vh) { need[p](); break; }
      }
    }
    beds.set(state.w, state.descent);
    // the bells: going down into their parts (the middle passing their tops), once
    const dome = onPage(marks.sections['st-peters-dome']);
    if (dome && lastY < dome.top + 0.1 * vh && y >= dome.top + 0.1 * vh) ring('bells');
    const duomo = onPage(marks.duomo);
    if (duomo && lastY < duomo.top + 0.6 * vh && y >= duomo.top + 0.6 * vh) ring('duomoBell');
    lastY = y;
    life();
  }, 250);
  (window as unknown as { __holySound?: () => unknown }).__holySound = () => ({ ...state, rang: { ...rang }, candles: lit.sounding(), rustle: !!rustle });

  let hush = 0;
  let stroke = false;
  return {
    cue(name: string, d: CueDetail) {
      const t = c.currentTime;
      if (name === 'candle') {
        need.sepulchre();
        lit.light(t, Number(d.x ?? innerWidth / 2) / (innerWidth || 1));
      } else if (name === 'fronds') {
        // the visitor's pointer among the fronds: their rustle, with its speed, falling still when it stops
        if (!rustle && shots.rustle) rustle = skimVoice(c, m.fx, shots.rustle, { rms: HOLY_TOUCH.rustleRms, share: 0.3, release: 0.35 });
        if (!rustle) return;
        const v = rustleOf(Number(d.speed ?? 0));
        rustle.set(v);
        // (one entry a stroke, for the checks)
        if (!stroke) logToy({ name: 'holy-rustle', kind: 'rustle', take: 0, at: t, gain: v });
        stroke = true;
        clearTimeout(hush);
        hush = window.setTimeout(() => { rustle?.set(0); stroke = false; }, 120);
      } else if (name === 'gust') {
        const x = Number(d.x ?? innerWidth / 2) / (innerWidth || 1);
        const p = gusts.play('gust', m.fx, t + 0.01, { gain: HOLY_TOUCH.gust, pan: (x - 0.5) * 0.8 });
        if (p) logToy({ name: 'holy-gust', kind: 'gust', take: p.take, at: t + 0.01, gain: HOLY_TOUCH.gust });
      }
    },
    stop() { stopPoll(); clearTimeout(hush); beds.stop(0.5); rustle?.stop(); },
  };
}

/** For the renders: a candle lit through the room's own voice (candles() above), on a given timeline. */
export function lightCandle(m: Mix, buf: AudioBuffer, at: number, pan: number, rate: number, wet: AudioNode = m.wet) {
  playOnce(m.ctx, buf, m.fx, at, { gain: CANDLE.gain, pan, rate, wet, wetGain: CANDLE.wet });
}
