// The islands page in sound: the awake island's own air, under the page; a click on Abisko's ice cracks it (load.ts
// cues it); Enter's descent is a rush of air down to the vantage. Abisko has its bed and Wyoming its recordings mixed
// by where the eye is (wyoming.ts, round three's A, his pick). The other four were silent until November 5, 2026
// (Jack: "there doesn't appear to be any audio for the Majorca room ... the audio when we were on the actual island
// was not playing"); now every island has its ground of sound, each at the one level the page's beds share
// (mix.ts PLACE), from the plan in docs/photography-run/SOUND-MAP-2026-10-29.md:
// - Mallorca (Arrakis's island): the sea against the cape's rocks, heard from above them, and the wind on the cape:
//   recordings since later that day (the coast of Mallorca at night, and a coastal path's wind through the brush).
// - Hallstatt (Elevation's): the lake's edge, the room's own recording of still water lapping, and the dawn's air.
// - Australia: the surf at the Twelve Apostles (his pick A, as in the room) and the wind on the heath.
// - The Vatican (Holy Cities'): its square, a recording since later that day (a great paved piazza, its crowd's
//   murmur and footsteps: the room's, holy-cities.ts VATICAN).
//
// The page's state is read off <html> (data-island, data-live, data-entering, data-explaining: page.ts and
// explainer.ts write them), so the islands' code needs no wiring beyond the one cue.
import { type Bed, sage, snow, surf, wind } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, trimmed, type Mix } from '../mix';
import { fetchedLayer, loopRecording, recording, type Layer } from '../recorded';
import { distantIce, iceCrack, whoosh, type CrackKind } from '../shots';
import { ARRAKIS_FILES, ARRAKIS_SEA } from './arrakis';
import { LAKE } from './elevation';
import { HOLY_MIX, vaticanSquare } from './holy-cities';
import { wyomingIsland } from './wyoming';

export type IslandBedKind = 'wind' | 'still';
/** Jack's picks (October 29): Abisko's island A; the crack his room pick, B (he did not want the lake's sound). Enter
 *  had no pick from him, so my recommendation stands. */
export const ISLANDS_DEFAULT = { abisko: 'wind' as IslandBedKind, enter: 'air' as 'air' | 'deep' | 'breath', crack: 'boom' as CrackKind };

/** What the page asks of an island's sound: its level (1 awake, a third under the first-visit cards, 0 on the way
 *  down), and to go. */
export interface IslandSound { set(v: number, seconds?: number): void; stop(seconds?: number): void }

/** Beds that move together, each at its own share of the island's level. */
function together(beds: [Layer, number][]): IslandSound {
  return {
    set(v, s = 1) { for (const [b, k] of beds) b.set(v * k, s); },
    stop(s = 1) { for (const [b] of beds) b.stop(s); },
  };
}

/** Abisko's island: the wind over the frozen lake on the record's night (20 March, 3.7 to 4.7 m/s, the spindrift's
 *  streamers), the snow it carries, and the ice far out. `still` is the quieter night of the other three. */
export function abiskoIsland(m: Mix, kind: IslandBedKind = ISLANDS_DEFAULT.abisko) {
  const c = m.ctx;
  const beds: Bed[] = kind === 'wind'
    ? [
        wind(c, m.beds, { strength: 0.45, brightness: 0.35, whistle: 0.35, gustiness: 0.65, seed: 31 }),
        snow(c, m.beds, { density: 0.5, drift: 0.7, seed: 32, level: 0.8 }),
      ]
    : [wind(c, m.beds, { strength: 0.14, brightness: 0.15, whistle: 0, gustiness: 0.4, speed: 0.5, seed: 33 })];
  const ice = distantIce(c, m.fx, m.wet, { every: kind === 'wind' ? 30 : 18, gain: 0.12, first: 4 });
  return {
    set(v: number, s = 1) { for (const b of beds) b.set(v, s); ice.set(v, s); },
    stop(s = 1) { for (const b of beds) b.stop(s); ice.stop(); },
  };
}

/** Mallorca's island (the cape at dusk, Arrakis's island): the sea against the rocks (the record's swell, 1.36 m every
 *  5.9 s), heard from the top of the cliffs, and the wind over the headland (8.4 m/s), steady with gusts. Recordings
 *  since November 5, 2026, the same two the Arrakis room's cape plays (arrakis.ts ARRAKIS_SEA): the sea is the coast
 *  of Mallorca itself, through a low-pass, darker as from above; the wind a coastal path's through the brush.
 *  `bufs` hands them in (a render; null leaves one silent); without them the page fetches them. */
export const MALLORCA = { sea: 0.71, wind: 0.355 };
export function mallorcaIsland(m: Mix, bufs: { sea?: AudioBuffer | null; wind?: AudioBuffer | null } = {}): IslandSound {
  const c = m.ctx;
  const sea = fetchedLayer(c, ARRAKIS_FILES.sea, m.beds, { buffer: bufs.sea, rms: 0.1, fade: ARRAKIS_SEA.fade, offset: 0, lowpass: ARRAKIS_SEA.above, fadeIn: 3 });
  const air = fetchedLayer(c, ARRAKIS_FILES.wind, m.beds, { buffer: bufs.wind, rms: 0.1, fade: ARRAKIS_SEA.fade, offset: 0, fadeIn: 3 });
  return together([[sea, MALLORCA.sea], [air, MALLORCA.wind]]);
}

/** Hallstatt's island (Elevation's): the lake's edge at dawn, the room's own recording of still water lapping (Lake
 *  Pukaki, CC0; the room plays it only under the visitor's hand), here the island's ground, with the morning's air
 *  barely moving over it. `lake` hands the recording in (a render); without it the page fetches it. */
export const HALLSTATT = { lake: 0.32, air: 0.5 };
export function hallstattIsland(m: Mix, o: { lake?: AudioBuffer | null } = {}): IslandSound {
  const c = m.ctx;
  let level = 1, stopped = false;
  const air = wind(c, m.beds, { strength: 0.12, brightness: 0.25, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 83, level: HALLSTATT.air });
  let lake: ReturnType<typeof loopRecording> | null = null;
  const start = (b: AudioBuffer | null) => {
    if (!b || stopped) return;
    lake = loopRecording(c, b, m.beds, { rms: 0.1, offset: 11 });
    lake.out.gain.setValueAtTime(0, c.currentTime);
    lake.out.gain.setTargetAtTime(HALLSTATT.lake * level, c.currentTime, 1);
  };
  if (o.lake !== undefined) start(o.lake);
  else void recording(c, LAKE.still).then(start);
  return {
    set(v, s = 1) {
      level = v;
      air.set(v * HALLSTATT.air, s);
      lake?.out.gain.setTargetAtTime(HALLSTATT.lake * v, c.currentTime, Math.max(0.01, s) / 3);
    },
    stop(s = 1) {
      stopped = true;
      air.stop(s);
      if (lake) { lake.out.gain.setTargetAtTime(0, c.currentTime, Math.max(0.01, s) / 3); lake.stop(c.currentTime + s + 0.1); }
    },
  };
}

/** Australia's island: the surf below the Twelve Apostles on the record's swell (1.78 m every 8.65 s), Jack's pick A
 *  heard from the island's height, and the wind on the heath (3 m/s), a breeze through low scrub. */
export function australiaIsland(m: Mix): IslandSound {
  const c = m.ctx;
  return together([
    [surf(c, m.beds, { distance: 0.5, period: 8.65, seed: 84, fadeIn: 3 }), 1],
    [sage(c, m.beds, { strength: 0.25, gustiness: 0.6, seed: 85, fadeIn: 3, level: 0.55 }), 0.55],
  ]);
}

/** The Vatican's island (Holy Cities'): its square on a spring morning, the room's recording (holy-cities.ts VATICAN)
 *  at the room's level. `square` hands it in (a render); without it the page fetches it. */
export function vaticanIsland(m: Mix, o: { square?: AudioBuffer | null } = {}): IslandSound {
  return together([[vaticanSquare(m, o.square), HOLY_MIX.square]]);
}

const BEDS: Record<string, (m: Mix, env: SceneEnv) => IslandSound> = {
  'sand-to-sea': (m) => mallorcaIsland(m),
  abisko: (m, env) => abiskoIsland(m, (env.picks.abisko as IslandBedKind) ?? ISLANDS_DEFAULT.abisko),
  'high-places': (m) => hallstattIsland(m),
  australia: (m) => australiaIsland(m),
  'holy-cities': (m) => vaticanIsland(m),
  wyoming: (m, env) => wyomingIsland(m, env),
};

/** An island's sound on its own trim (mix.ts PLACE, `island-<id>`), let go with it. */
function islandSound(m: Mix, id: string, env: SceneEnv): IslandSound {
  const tm = trimmed(m, `island-${id}`);
  const s = BEDS[id](tm, env);
  return {
    set: (v, sec) => s.set(v, sec),
    stop(sec = 1) { s.stop(sec); setTimeout(() => { try { tm.trim.disconnect(); } catch {} }, (sec + 0.6) * 1000); },
  };
}

export default function islandsScene(m: Mix, env: SceneEnv): Scene {
  m.setSpace('lake');
  placeMix(m, 'islands');
  const html = document.documentElement;
  let current: { id: string; s: IslandSound } | null = null;
  let entered = false;

  const sync = () => {
    const id = html.dataset.island ?? '';
    const live = 'live' in html.dataset;
    const held = 'explaining' in html.dataset;
    if (current && current.id !== id) { current.s.stop(0.6); current = null; }
    if (!current && live && BEDS[id]) current = { id, s: islandSound(m, id, env) };
    if (current && !('entering' in html.dataset)) current.s.set(held ? 0.35 : 1, 0.8);
    if ('entering' in html.dataset && !entered) {
      entered = true;
      const h = (window as unknown as { __island?: { handle?: { ctx?: { def?: { descent?: { seconds?: number } } } } } }).__island;
      const secs = h?.handle?.ctx?.def?.descent?.seconds ?? 3.5;
      current?.s.set(0, secs * 0.7);
      if (!env.reducedMotion) {
        const kind = (env.picks.enter as 'air' | 'deep' | 'breath') ?? ISLANDS_DEFAULT.enter;
        whoosh(m.ctx, m.fx, m.ctx.currentTime + 0.02, { dur: secs + 0.4, kind, peak: 0.62, gain: 1.4 });
      }
    } else if (!('entering' in html.dataset)) entered = false;
  };
  const mo = new MutationObserver(sync);
  mo.observe(html, { attributes: true, attributeFilter: ['data-island', 'data-live', 'data-entering', 'data-explaining'] });
  sync();

  let crackAt = 0;
  return {
    cue(name: string, d: CueDetail) {
      if (name !== 'island-ice') return;
      const t = m.ctx.currentTime;
      if (t - crackAt < 0.15) return;
      crackAt = t;
      const pan = Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1));
      const kind = (env.picks.crack as CrackKind) ?? ISLANDS_DEFAULT.crack;
      iceCrack(m.ctx, m.fx, m.wet, t + 0.005, { kind, strength: 0.85, pan, seed: Math.floor(Math.random() * 1e6) });
    },
    stop() { mo.disconnect(); current?.s.stop(0.3); },
  };
}
