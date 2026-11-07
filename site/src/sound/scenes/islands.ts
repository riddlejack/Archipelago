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
// explainer.ts write them; data-intro: intro.ts), so the islands' code needs no wiring beyond the one cue.
//
// THE INTRO FLIGHT (November 5, 2026, evening; Jack: "we need to make the intro flights also have audio. Presumably,
// we would be farther away from the location, so ... the noise is quieter and it gets progressively louder until it
// gets to the volume of the current version ... it shouldn't start out completely dead silent when the film is
// playing and then randomly audio appears"). The island's own bed starts with its film (data-intro="play"), heard from
// the film's first view: far, so quieter (FAR.db) and with its highs gone (FAR.hz: the air takes them first), and it
// comes near with the film's own progress (its video's time over its length), eased as the flight is, to the island's
// level as the flight lands; the hand-over (or a skip) takes it the rest of the way. While the film's first frame
// waits for the island (data-intro="still") the bed is made and its recordings fetched, silent. A film that never
// plays (given up on a slow link, none for this window) leaves the bed to come in at live, as before.
// What the browser allows: the context runs at the film's start when the visitor came by a click on this site (the
// activation carried over a same-origin navigation, Chrome) or switched islands on the page (the strip, the arrows: a
// click). Arriving by an address typed or opened from another site, it waits for the first click or key on the page,
// and on the island that first touch also skips the film: the film plays silent and the bed comes up at live, at the
// island's level (index.ts).
import { type Bed, sage, snow, surf, wind } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, trimmed, type Mix } from '../mix';
import { biquad, gainNode } from '../synth';
import { fetchedLayer, loopRecording, recording, type Layer } from '../recorded';
import { distantIce, iceCrack, whoosh, type CrackKind } from '../shots';
import { prefetchTeamStart, teamStart } from '../team-start';
import { logToy } from '../takes';
import { ARRAKIS_FILES, ARRAKIS_SEA } from './arrakis';
import { LAKE, SHORE } from './elevation';
import { alongside, switchedOff } from './emitters';
import { hallstattBoat } from './hallstatt-boat';
import { abiskoCrack, abiskoZones } from './abisko-zones';
import { hallstattZones } from './hallstatt-zones';
import { mallorcaGulls } from './mallorca-gulls';
import { mallorcaZones } from './mallorca-zones';
import { vaticanZones } from './vatican-zones';
import { australiaZones } from './australia-zones';
import { flightEye, loadField } from './zones';
import { ear, earFromIsland, overrideEar, setEar } from '../space';
import { HOLY_MIX, vaticanSquare } from './holy-cities';
import { wyomingIsland } from './wyoming';
import { wyomingEmitters } from './wyoming-emitters';
import { wyomingZones } from './wyoming-zones';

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

/** Hallstatt's island (Elevation's): the still lake at dawn under the wooded slopes. Since November 5, evening (Jack,
 *  on the room: "the water is basically still, so we kind of just need gentle environmental noise ... a little bit of
 *  tree noise, very subtle birds chirping ... right now, there's a disproportionate amount of water noise"), the room's
 *  shore: its birds and leaves (elevation.ts SHORE) and the morning's air barely moving, with the lake's lapping (Lake
 *  Pukaki, CC0) far under them, where it had been the island's whole ground. `lake` and `birds` hand the recordings in
 *  (a render); without them the page fetches them. */
export const HALLSTATT = { lake: 0.1, air: 0.5, birds: 0.3 };
export function hallstattIsland(m: Mix, o: { lake?: AudioBuffer | null; birds?: AudioBuffer | null } = {}): IslandSound {
  const c = m.ctx;
  let level = 1, stopped = false;
  const air = wind(c, m.beds, { strength: 0.12, brightness: 0.25, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 83, level: HALLSTATT.air });
  const birds = fetchedLayer(c, SHORE.birds, m.beds, { buffer: o.birds, rms: 0.1, fade: 3, offset: 20, fadeIn: 3 });
  birds.set(HALLSTATT.birds, 0.01);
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
      birds.set(v * HALLSTATT.birds, s);
      lake?.out.gain.setTargetAtTime(HALLSTATT.lake * v, c.currentTime, Math.max(0.01, s) / 3);
    },
    stop(s = 1) {
      stopped = true;
      air.stop(s);
      birds.stop(s);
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

/** The Vatican's island (Holy Cities'): its square on Palm Sunday morning, the room's (holy-cities.ts VATICAN: the
 *  procession's chant through the square's loudspeakers, and its crowd) at the room's level. `chant` and `crowd` hand
 *  them in (a render); without them the page fetches them. */
export function vaticanIsland(m: Mix, o: { chant?: AudioBuffer | null; crowd?: AudioBuffer | null } = {}): IslandSound {
  return together([[vaticanSquare(m, o), HOLY_MIX.square]]);
}

/** THE EMITTERS (November 5, 2026, the islands' positional sound: space.ts, emitters.ts): things on an island that sound
 *  from where they are, heard by the eye's distance to them, on the island's own mix (so the intro's distance and the
 *  page's level take them as they take the bed). Hallstatt's crossing boat (hallstatt-boat.ts); Wyoming's riders and
 *  elk (wyoming-emitters.ts). ?emitters=off leaves them out (the bed as before); ?emitters=solo, for the checks
 *  (tools/sound/emitters-check.mjs), plays them without the bed, so their own level can be measured. */
const BEDS: Record<string, (m: Mix, env: SceneEnv) => IslandSound> = {
  'sand-to-sea': (m, env) => withEmitters(env, () => zoned(env, 'sand-to-sea') ? mallorcaZones(m) : mallorcaIsland(m), () => (switchedOff(env.query, 'gullcalls') ? silent : mallorcaGulls(m))),
  abisko: (m, env) => zoned(env, 'abisko') ? abiskoZones(m, (env.picks.abisko as IslandBedKind) ?? ISLANDS_DEFAULT.abisko, {}, { teamVoices: !['0', 'off'].includes(env.query.get('teamvoices') ?? '') && !['0', 'off'].includes(env.query.get('emitters') ?? '') }) : abiskoIsland(m, (env.picks.abisko as IslandBedKind) ?? ISLANDS_DEFAULT.abisko),
  'high-places': (m, env) => withEmitters(env, () => zoned(env, 'high-places') ? hallstattZones(m, env) : hallstattIsland(m), () => hallstattBoat(m)),
  australia: (m, env) => zoned(env, 'australia') ? australiaZones(m) : australiaIsland(m),
  'holy-cities': (m, env) => zoned(env, 'holy-cities') ? vaticanZones(m) : vaticanIsland(m),
  wyoming: (m, env) => withEmitters(env, () => zoned(env, 'wyoming') ? wyomingZones(m, env) : wyomingIsland(m, env), () => wyomingEmitters(m, env)),
};
/** THE ZONES (November 6, 2026; scenes/zones.ts): the islands whose beds are laid by where the eye is, from their
 *  fields (tools/sound/island-field.mjs), by default once each passes emitters-check's zones and default-check
 *  (Hallstatt's, Mallorca's, the Vatican's, Abisko's and Wyoming's since November 6); ?zones=off plays the one-level bed as it was, for comparing. A zoned island hears
 *  its intro flight from the film's own camera, so FAR's distance is its own (but for FAR_FLIGHT's, below). */
export const ZONED = new Set(['high-places', 'sand-to-sea', 'holy-cities', 'australia', 'abisko', 'wyoming']);
/** Zoned only with ?zones=on, until its checks are measured (none now: Wyoming's measured and on by default since
 *  November 6, emitters-check zones-wyoming). */
export const ZONES_OPT_IN = new Set<string>();
export const zoned = (env: SceneEnv, id: string) => (ZONED.has(id) || (ZONES_OPT_IN.has(id) && env.query.get('zones') === 'on')) && !['off', '0'].includes(env.query.get('zones') ?? '');
const silent: IslandSound = { set() {}, stop() {} };
/** The zoned islands whose intro flight is still heard through FAR (its distance by the film's progress: a gain and a
 *  low-pass over the island's sound at its start view) rather than from the film's own camera: the zones' switch apart
 *  from the flight's, so an island whose flight Jack liked keeps it (sound-islands-2's advice, November 6). */
export const FAR_FLIGHT = new Set<string>(['abisko']);
/** Whether an island hears its intro flight from the film's own camera (its zones' field's flight): zoned, and not
 *  one of FAR_FLIGHT. Its scene passes the same to zoneSound (filmEar). */
export const filmEar = (env: SceneEnv, id: string) => zoned(env, id) && !FAR_FLIGHT.has(id);
function withEmitters(env: SceneEnv, bed: () => IslandSound, things: () => IslandSound): IslandSound {
  const v = env.query.get('emitters');
  if (v === 'off' || v === '0') return bed();
  if (v === 'solo') return things();
  return alongside(bed(), things());
}

/** The intro's first view against its last, as heard: this much quieter, and the highs above this gone (air absorbs
 *  them over a kilometre or so of flight); the low-pass opens to FAR.open as the flight lands. On the renders
 *  (tools/sound/samples.ts level-intro-*), a bed at its -28 LUFS sits about 14 dB lower from the first view. */
export const FAR = { db: -13, hz: 1400, open: 20000 };
/** Hallstatt's flight (November 5, late night; Jack: no "quieter to louder environmental noise as it flies in on the
 *  intro flight"). Its bed is birds and leaves, nearly all above 1.4 kHz, so through FAR's low-pass its 4.8 km flight
 *  began at -44 LUFS and was heard only in its last two seconds, where Abisko's wind came through from the start. Its
 *  low-pass opens from 3 kHz, and the wind of altitude (the design, 4.4: "Hallstatt's 2,465 m start is all wind") rides
 *  over the flight's first part at ALOFT's level and goes as it comes down. */
export const FAR_HZ: Record<string, number> = { 'high-places': 3000 };
export const ALOFT: Record<string, number> = { 'high-places': 0.3 };

/** How far the eye still is, 0..1 (1 the film's first view, 0 its last), at `p` of the film's length: the flight's
 *  own ease (in and out), so the sound comes near as the picture does. */
export const farAt = (p: number) => { const u = Math.max(0, Math.min(1, p)); return 1 - u * u * (3 - 2 * u); };

/** An island's sound with its distance: `far(d)` sets how far it is heard from (0 near, as live; 1 the intro's first
 *  view). */
export interface DistantSound extends IslandSound { far(d: number, seconds?: number): void }

/** An island's sound on its own trim (mix.ts PLACE, `island-<id>`), through its distance (FAR: a gain and a low-pass,
 *  open while near), let go with it. `make` is the island's bed (a render hands its own in). */
export function islandSound(m: Mix, id: string, env: SceneEnv, make: (m: Mix, env: SceneEnv) => IslandSound = BEDS[id]): DistantSound {
  const tm = trimmed(m, `island-${id}`);
  const c = m.ctx;
  const into = gainNode(c, 1), lp = biquad(c, 'lowpass', FAR.open, 0.5), dist = gainNode(c, 1);
  into.connect(lp).connect(dist).connect(tm.trim);
  const s = make({ ...tm, beds: into }, env);
  const hz = FAR_HZ[id] ?? FAR.hz;
  // (a zoned island hears its flight from the film's camera: its layers are far, high and dark as the eye is; one of
  // FAR_FLIGHT is heard from its start view through FAR, as an island without zones)
  const own = filmEar(env, id);
  // the wind of altitude, for the flights its bed alone would leave silent at their start (ALOFT)
  let aloft: Bed | null = ALOFT[id] && !own ? wind(c, tm.trim, { strength: 0.45, brightness: 0.3, whistle: 0.25, gustiness: 0.6, seed: 87, level: 0, fadeIn: 0.01 }) : null;
  // (the wind of altitude follows the island's level as the bed does, and its distance)
  let level = 1, high = 0;
  const lift = (sec: number) => { if (aloft) aloft.set(ALOFT[id] * high * level, sec); };
  return {
    set: (v, sec = 1) => { s.set(v, sec); level = v; lift(sec); },
    far(d, sec = 0.15) {
      const k = own ? 0 : Math.max(0, Math.min(1, d)), t = c.currentTime, tau = Math.max(0.01, sec) / 3;
      dist.gain.cancelScheduledValues(t);
      dist.gain.setTargetAtTime(10 ** ((FAR.db * k) / 20), t, tau);
      lp.frequency.cancelScheduledValues(t);
      lp.frequency.setTargetAtTime(hz * (FAR.open / hz) ** (1 - k), t, tau);
      if (aloft) {
        const u = Math.max(0, Math.min(1, (k - 0.05) / 0.6));
        high = u * u * (3 - 2 * u);
        lift(sec);
        // landed: the wind of altitude is done with
        if (k === 0) { const a = aloft; aloft = null; setTimeout(() => a.stop(0.5), sec * 1000 + 200); }
      }
    },
    stop(sec = 1) { s.stop(sec); aloft?.stop(sec); setTimeout(() => { try { tm.trim.disconnect(); into.disconnect(); lp.disconnect(); dist.disconnect(); } catch {} }, (sec + 0.6) * 1000); },
  };
}

/** The intro's film, as far as it has played (0..1), or null when none is on the page. intro.ts lays the film in its
 *  layer (a div with data-intro); while it steps down to a lighter film (THE STEP) two are there, the playing one
 *  read. A film whose length is not known yet counts as at its start. */
function introProgress(): number | null {
  const vs = Array.from(document.querySelectorAll<HTMLVideoElement>('div[data-intro] video'));
  const v = vs.find((x) => !x.paused) ?? vs[0];
  if (!v) return null;
  return Number.isFinite(v.duration) && v.duration > 0 ? v.currentTime / v.duration : 0;
}

export default function islandsScene(m: Mix, env: SceneEnv): Scene {
  m.setSpace('lake');
  placeMix(m, 'islands');
  const html = document.documentElement;
  let current: { id: string; s: DistantSound } | null = null;
  let entered = false;
  // THE INTRO FLIGHT: the film's progress read ten times a second while it plays, the bed's distance gliding with it;
  // `heard` from its film's start to live, `wall` the page's clock then (for a film whose video cannot be read: 4 s)
  let introTimer = 0, wall = 0, heard = false, descentTimer = 0;
  const follow = () => {
    if (!current) return;
    const p = introProgress() ?? (performance.now() - wall) / 4000;
    current.s.far(farAt(p), 0.3);
  };
  // (a zoned island's ear rides the film's camera while it plays: the field's flight at the film's progress)
  let flying = 0;
  const unfollow = () => { clearInterval(introTimer); introTimer = 0; flying++; overrideEar(null); };
  const fly = (id: string) => {
    if (!filmEar(env, id)) return;
    const mine = ++flying;
    void loadField(id).then((f) => {
      if (!f || mine !== flying) return;
      overrideEar((e) => {
        const q = flightEye(f, introProgress() ?? (performance.now() - wall) / 4000);
        if (!q) return false;
        setEar(e, q, q[3]);
        return true;
      });
    });
  };

  const sync = () => {
    const id = html.dataset.island ?? '';
    const live = 'live' in html.dataset;
    const held = 'explaining' in html.dataset;
    const intro = html.dataset.intro ?? '';
    if (current && current.id !== id) { current.s.stop(0.6); current = null; heard = false; unfollow(); }
    if (!current && (live || intro) && BEDS[id]) {
      current = { id, s: islandSound(m, id, env) };
      // (Abisko's team gets up barking when the visitor's click sends it: its recording fetched now, not at the click)
      if (id === 'abisko') prefetchTeamStart(m.ctx);
      // made under the film's still (its recordings fetched and decoded meanwhile), silent until the film plays
      if (!live) { current.s.far(1, 0.01); current.s.set(0, 0.01); }
    }
    if (current && !live && intro === 'play' && !heard) {
      heard = true;
      wall = performance.now();
      current.s.far(farAt(introProgress() ?? 0), 0.05);
      unfollow();
      fly(id);
      introTimer = window.setInterval(follow, 100);
    } else if (current && intro !== 'play' && (live || heard)) {
      // the flight landed, was skipped or held at its last frame (or there was none): near, over the hand-over
      unfollow();
      current.s.far(0, heard ? 0.5 : 0.01);
    }
    if (live) heard = false;
    if (current && !('entering' in html.dataset) && (live || heard)) current.s.set(held ? 0.35 : 1, 0.8);
    if ('entering' in html.dataset && !entered) {
      entered = true;
      const h = (window as unknown as { __island?: { handle?: { ctx?: { descent?: number; def?: { descent?: { seconds?: number } } } } } }).__island;
      const secs = h?.handle?.ctx?.def?.descent?.seconds ?? 3.5;
      // THE DESCENT HEARD (November 5, late night; Jack, on Australia's: "there's no audio playing as we were on the
      // beach on Australia moving the camera from where we were to the entry point and we would need audio there as
      // well"). The island's sound stays with the camera down to the vantage, through R's dip home before it, and goes
      // only as the cover closes, over the descent's last third (the engine's ctx.descent, read ten times a second),
      // under the rush. Until then it faded over the first 70% of the descent from the press of Enter.
      clearInterval(descentTimer);
      const fall = () => {
        const p = h?.handle?.ctx?.descent ?? 0, u = Math.max(0, Math.min(1, (p - 0.65) / 0.35));
        current?.s.set(1 - u * u * (3 - 2 * u), 0.25);
      };
      fall();
      descentTimer = window.setInterval(fall, 100);
      if (!env.reducedMotion) {
        const kind = (env.picks.enter as 'air' | 'deep' | 'breath') ?? ISLANDS_DEFAULT.enter;
        whoosh(m.ctx, m.fx, m.ctx.currentTime + 0.02, { dur: secs + 0.4, kind, peak: 0.62, gain: 1.4 });
      }
    } else if (!('entering' in html.dataset)) { entered = false; clearInterval(descentTimer); }
  };
  const mo = new MutationObserver(sync);
  mo.observe(html, { attributes: true, attributeFilter: ['data-island', 'data-live', 'data-entering', 'data-explaining', 'data-intro'] });
  sync();

  let crackAt = 0;
  const crackEar = ear();
  return {
    cue(name: string, d: CueDetail) {
      if (name === 'island-team') {
        // Abisko's sled team sent by the visitor's click on the ice: its barks and yips as it gets up (team-start.ts)
        teamStart(m.ctx, m.fx, Number(d.metres), Number(d.pan ?? 0), d.t0 === undefined ? 0 : (performance.now() - Number(d.t0)) / 1000);
        return;
      }
      if (name !== 'island-ice') return;
      const t = m.ctx.currentTime;
      if (t - crackAt < 0.15) return;
      crackAt = t;
      let pan = Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1)), gain = 1;
      // (zoned, the crack is heard from where the click landed: by its distance from the eye and its bearing;
      // abisko-zones.ts CRACK)
      if (zoned(env, 'abisko') && d.px !== undefined && earFromIsland(crackEar)) {
        const at = abiskoCrack(crackEar, Number(d.px), Number(d.py), Number(d.pz));
        pan = at.pan; gain = at.gain;
        logToy({ name: 'island-ice', kind: `crack ${Math.round(at.d)} m, pan ${pan.toFixed(2)}`, take: 0, at: t, gain });
      }
      const kind = (env.picks.crack as CrackKind) ?? ISLANDS_DEFAULT.crack;
      // (a new crack each click; the checks may pin its seed, window.__iceSeed, so that default-check hears the crack
      // that sends the team and the crack alone with the same tail)
      const seed = (window as { __iceSeed?: number }).__iceSeed ?? Math.floor(Math.random() * 1e6);
      iceCrack(m.ctx, m.fx, m.wet, t + 0.005, { kind, strength: 0.85, pan, gain, seed });
    },
    stop() { mo.disconnect(); unfollow(); clearInterval(descentTimer); current?.s.stop(0.3); },
  };
}
