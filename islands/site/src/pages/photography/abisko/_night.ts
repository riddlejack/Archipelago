// The Abisko room's night layer (registered on the room's layer hook, components/room/layers.ts): the
// aurora drawn from the Abisko magnetometer on the fixed sky host behind the page, over the skyline
// computed from the DEM, with real stars for the minute shown; the dusk passage from the day back to night;
// the captions' readings; the polar dial and trace in the rail; the four-night scrubber; the night hover.
//
// One camera for the whole room, held still: from the village looking east-south-east to Lapporten, the
// horizon at a fixed height near the foot of the screen (HORIZON). Nothing about it follows the scroll.
// Where the sky is the subject (the band at the foot of the aurora section, the dusk and the ending) the skyline
// and the sky's own colour fade in and out at that height; behind the photographs the aurora is a quiet
// light in the gutters and margins, quieter still behind the story and the colophon.
//
// Which minute plays. Scrolling never sets it. In the aurora section (and from the opener) the sky loops on
// its own through the night of 20 March (_nights.ts loopOf), faster through the quiet stretches and slower
// where the record is active, until the visitor takes the scrubber at the foot of the section; from then on
// the scrubber's minute plays on from wherever it is let go, through the four nights, and the photographs
// above keep it in their gutters. Leaving the section freezes it; coming back carries on from there. In the
// ending the storm night loops on its own (stormLoop), slowly, and (November 6, 2026, ?endsky=drag, the default) a drag
// across the ending's sky takes it in hand: the band's width is the whole night of 21 March, and let go it replays on
// from there (endHand below). The minute on
// screen follows its target calmly (pacing.ts: a damped clock with a top speed, the character low-passed,
// each curtain lighting in no less than about two seconds). While the scrubber is dragged (or stepped with
// the keys) the sky follows the dragged minute at once: the clock is the dragged minute, the character's time
// constants shrink to a fifth of a second, and nothing dissolves. A discontinuous jump (the loop wrapping, the
// storm button, a preset, a click far along the trace) cross-fades from the sky on screen to the sky at the
// new minute; it never fades to the page's ground. The anchors of the old scroll replay are gone: no
// photograph is tied to a minute.
//
// The curtains' folds, curls, heights and patches run on a clock that is the replayed minute itself
// (GEO_PER_MIN), so a minute always has the same curtains and different hours look different; only the fine
// rays shimmer on real time.
//
// Away from the dusk passage the sun is held at least MIN_DEP degrees down: the four nights' evenings and
// dawns (19:00 and 04:00 at 68° N are nautical twilight) would otherwise turn the sky blue at every night
// boundary of the trace. The dusk passage keeps the real twilight.
//
// The loop runs whenever a night ground is on screen, from the opener on, so the rail's dial, clock, ΔX and
// Kp move from the first screen; the rail says which night it is replaying.
//
// Cost: the curtains' geometry is computed on the GPU (renderer.ts); the land is drawn once per change and
// the stars only when the replayed minute has moved; behind the photographs, where the light is faint and
// slow, the sky is drawn at 30 fps; the render scale and pass count follow the room's governor
// (components/room/governor.ts); the buffers are let go when the night is far off screen.
//
// Debug: ?aurora=20T21:14 (day of month, CET clock) holds the sky at that minute; ?aurora=still draws the
// reduced-motion stills; ?aurora=loop:<seconds> starts the loop that far in; ?auroraperf logs frame times
// (window.__aurora, and window.__auroraState); ?tier=0..4 holds the governor's tier; ?storm=<seconds> starts
// the ending's loop that far in.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { ghost, glide, rest, type GhostStep } from '../../../components/room/ghost';
import { cue } from '../../../sound/cue';
import { at, cetOnNight, clockCET } from '../../../atmosphere/aurora/activity';
import { AuroraRenderer, type AuroraFrame } from '../../../atmosphere/aurora/renderer';
import { makeCamera, project, dirOf, type Camera } from '../../../atmosphere/aurora/camera';
import { CharacterFilter, ReplayClock } from '../../../atmosphere/aurora/pacing';
import { km, ovalRing, sunAltAz } from '../../../atmosphere/aurora/geo';
import { oklchToSrgb } from '../../../lib/ambient';
import { governor, auroraScale, TIER_MAX } from '../../../components/room/governor';
import { horizonMatrix, julianDate, apply, altAz, decodeStars, starColour, type Star } from '../../../atmosphere/sky/sky';
import starsUrl from '../../../atmosphere/sky/generated/stars.json?url';
// The records come as separate fetches after first paint (they would triple this chunk's size).
import skylineUrl from '../../../atmosphere/records/generated/abisko/skyline.json?url';
import kpUrl from '../../../atmosphere/records/generated/abisko/kp.json?url';
import mag20Url from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-20.json?url';
import mag21Url from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-21.json?url';
import mag22Url from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-22.json?url';
import mag23Url from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-23.json?url';
import type { MagRecord, NightSignal } from '../../../atmosphere/aurora/activity';
import { useRecords, INCLINATION, SKY, G_MAX, M0, M1, NIGHT_KEYS, dateOfG, fromG, loopOf, signalOf, stormLoop, toG } from './_nights';

type RGB = [number, number, number];
interface Palette {
  green: RGB;
  teal: RGB;
  pink: RGB;
  red: RGB;
  violet: RGB;
}

const RAIL_MIN_W = 960;
const STILL_MAX_W = 768;
/** The horizon's height on screen, as a share of the viewport, for the whole room. */
export const HORIZON = 0.8;
/** The light's gain behind the photographs, behind the story, and behind the colophon. */
const FAINT = 0.42;
const STORY_GAIN = 0.16;
const COLOPHON_GAIN = 0.26;
/** The loop's pace, replayed minutes per real second: quick through quiet stretches, slow where it is active. */
const RATE_QUIET = 1.8;
const RATE_ACTIVE = 0.6;
/** The scrubber's playback after the visitor lets go, replayed minutes per second. */
const PLAY_RATE = 1;
/** The ending's storm loop, replayed minutes per second: slow, an hour of the record in about 100 s. */
const STORM_RATE = 0.6;
/** Farther than this (replayed minutes) and the sky cross-fades to the new minute rather than running there. */
const JUMP = 75;
/** The cross-fade between two skies, seconds. */
const XFADE = 1.3;
/** The geometry's clock: seconds of it per replayed minute (folds and curls follow the minute shown). */
const GEO0 = 37;
const GEO_PER_MIN = 0.8;
/** While the scrubber is dragged: the character's time constants times this (about a fifth of a second). */
const DRAG_TAU = 0.07;
/** Outside the dusk passage, the sun is held at least this far below the horizon (degrees). */
const MIN_DEP = 12;
const geoOf = (g: number) => GEO0 + g * GEO_PER_MIN;

interface View {
  lat: number;
  lon: number;
  alt: number[];
  far: number[];
  step: number;
}
interface Skyline {
  step_deg: number;
  viewpoints: { id: string; lat: number; lon: number; alt: number[]; far: number[]; landmarks: { qid: string; bearing_deg: number }[] }[];
}
interface KpSeries {
  series: { start_utc: string; kp: number; kp_thirds: string }[];
}
let VIEW: View = { lat: 68.35, lon: 18.83, alt: [0], far: [0], step: 1 };
let LAP: { bearing_deg: number } = { bearing_deg: 149 };
let kp: KpSeries = { series: [] };

const getJson = <T,>(u: string) => fetch(u).then((r) => r.json() as Promise<T>);
async function loadRecords(): Promise<void> {
  const [sky, k, m20, m21, m22, m23] = await Promise.all([
    getJson<Skyline>(skylineUrl),
    getJson<KpSeries>(kpUrl),
    getJson<MagRecord>(mag20Url),
    getJson<MagRecord>(mag21Url),
    getJson<MagRecord>(mag22Url),
    getJson<MagRecord>(mag23Url),
  ]);
  const v = sky.viewpoints.find((x) => x.id === SKY.viewpoint)!;
  VIEW = { lat: v.lat, lon: v.lon, alt: v.alt, far: v.far, step: sky.step_deg };
  LAP = v.landmarks.find((l) => l.qid === 'Q734943')!;
  kp = k;
  useRecords({ '2025-03-20': m20, '2025-03-21': m21, '2025-03-22': m22, '2025-03-23': m23 });
}

function skyAlt(b: number, far = false): number {
  const arr = far ? VIEW.far : VIEW.alt;
  const n = arr.length;
  const i = ((((b % 360) + 360) % 360) / VIEW.step) % n;
  const i0 = Math.floor(i);
  const i1 = (i0 + 1) % n;
  return (arr[i0] + (arr[i1] - arr[i0]) * (i - i0)) / 100;
}

function kpAt(ms: number): { kp: number; thirds: string } {
  let best = kp.series[0];
  for (const s of kp.series) if (Date.parse(s.start_utc) <= ms) best = s;
  return { kp: best?.kp ?? 0, thirds: best?.kp_thirds ?? '' };
}

const fmtDx = (dx: number) => `ΔX ${dx > 0.5 ? '+' : dx < -0.5 ? '−' : ''}${Math.abs(Math.round(dx))} nT`;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function parseDebug(): { g: number } | { loop: number } | 'still' | null {
  const q = new URLSearchParams(location.search).get('aurora');
  if (!q) return null;
  if (q === 'still') return 'still';
  const lp = /^loop:([\d.]+)$/.exec(q);
  if (lp) return { loop: Number(lp[1]) };
  const m = /^(\d{1,2})T(\d{2}):(\d{2})$/.exec(q);
  if (!m) return null;
  const day = Number(m[1]);
  const h = Number(m[2]);
  const nightDay = h < 12 ? day - 1 : day;
  const night = `2025-03-${String(nightDay).padStart(2, '0')}`;
  if (!NIGHT_KEYS.includes(night as never)) return null;
  return { g: toG(night, (cetOnNight(night, `${m[2]}:${m[3]}`) - signalOf(night).start) / 60000) };
}

function readPalette(): Palette {
  const raw = document.querySelector('[data-abisko-palette]')?.textContent;
  const fallback: Palette = { green: [0.14, 0.86, 0.36], teal: [0.12, 0.55, 0.47], pink: [1.0, 0.36, 0.62], red: [0.62, 0.16, 0.3], violet: [0.42, 0.3, 0.72] };
  // as emission colours: the hue of each swatch at full strength (the record sets the brightness)
  const norm = (p: Palette): Palette => {
    const n = (c: RGB): RGB => {
      const m = Math.max(...c, 1e-3);
      return [c[0] / m, c[1] / m, c[2] / m];
    };
    return { green: n(p.green), teal: n(p.teal), pink: n(p.pink), red: n(p.red), violet: n(p.violet) };
  };
  if (!raw) return norm(fallback);
  try {
    return norm({ ...fallback, ...(JSON.parse(raw) as Partial<Palette>) });
  } catch {
    return norm(fallback);
  }
}

interface Sample {
  sig: NightSignal;
  night: string;
  g: number;
  m: number;
  ms: number;
  intensity: number;
  restless: number;
  activity: number;
  dx: number;
}
const read = (g: number): Sample => {
  const p = fromG(g);
  const sig = signalOf(p.night);
  return {
    sig,
    night: p.night,
    g,
    m: p.m,
    ms: sig.start + p.m * 60000,
    intensity: at(sig.intensity, p.m),
    restless: at(sig.restless, p.m),
    activity: at(sig.activity, p.m),
    dx: at(sig.dx, p.m),
  };
};

/**
 * The curtains' light for this frame: as pacing.ts lights them, and then, as the field is disturbed, the
 * arcs in the far north fade (the oval moves south in a storm), so a storm stands overhead and south of
 * the village instead of piling every sheet on top of the next; and the total stays under SKY.maxLit.
 */
function shapeLights(lights: number[], act: number): number[] {
  const south = smooth(0.42, 0.78, act);
  const out = lights.map((l, k) => {
    const D = SKY.curtains[k].D;
    return l * (D > 100 ? 1 - 0.65 * south : 1);
  });
  const total = out.reduce((a, l, k) => a + l * SKY.curtains[k].weight, 0);
  return total > SKY.maxLit ? out.map((l) => (l * SKY.maxLit) / total) : out;
}

function mountNight(hosts: LayerHosts, first: LayerState) {
  const debug = parseDebug();
  const palette = readPalette();
  const room = hosts.room;
  const sky = hosts.sky;
  const loopBand = room.querySelector<HTMLElement>('[data-sky-band="loop"]');
  const endBand = room.querySelector<HTMLElement>('[data-sky-band="ending"]');
  const bands = [loopBand, endBand].filter((b): b is HTMLElement => !!b);
  if (!sky || !bands.length) return null;
  const duskGap = room.querySelector<HTMLElement>('[data-ground-gap][data-to="dark"]');
  const opener = room.querySelector<HTMLElement>('#opener');
  const lights = room.querySelector<HTMLElement>('#lights');
  const story = room.querySelector<HTMLElement>('#story-abisko-hunt');
  const day = room.querySelector<HTMLElement>('#day');
  const colophon = room.querySelector<HTMLElement>('#colophon');
  const caps = new Map(bands.map((b) => [b, b.querySelector<HTMLElement>('[data-band-cap]')]));
  const bandReads = bands.map((b) => b.querySelector<HTMLElement>('[data-band-read]')).filter((e): e is HTMLElement => !!e);
  const gov = governor();

  // --- where things are on the page: read once per layout change, not every frame ---
  const tracked = [loopBand, endBand, duskGap, opener, lights, story, day, colophon].filter((e): e is HTMLElement => !!e);
  let geo: Map<HTMLElement, [number, number]> | null = null;
  let railW0 = 0;
  const readGeo = () => {
    const y = window.scrollY;
    geo = new Map(tracked.map((el) => {
      const r = el.getBoundingClientRect();
      return [el, [r.top + y, r.bottom + y]];
    }));
    railW0 = room.querySelector('.rail')?.getBoundingClientRect().width ?? 0;
  };
  if ('ResizeObserver' in window) new ResizeObserver(() => (geo = null)).observe(room);
  window.addEventListener('resize', () => (geo = null), { passive: true });
  window.addEventListener('load', () => (geo = null));
  const rectOf = (el: HTMLElement | null, scrollY: number): { top: number; bottom: number; height: number } | undefined => {
    if (!el) return undefined;
    if (!geo) readGeo();
    const g = geo!.get(el);
    return g ? { top: g[0] - scrollY, bottom: g[1] - scrollY, height: g[1] - g[0] } : undefined;
  };

  // --- canvases on the sky host: the light (WebGL2), the land and stars (2D), and the cross-fade ---
  const glCanvas = document.createElement('canvas');
  const landCanvas = document.createElement('canvas');
  const xfCanvas = document.createElement('canvas');
  for (const c of [glCanvas, landCanvas, xfCanvas]) {
    c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    sky.appendChild(c);
  }
  xfCanvas.style.display = 'none';
  const gl = AuroraRenderer.create(glCanvas);
  const perf = /[?&]auroraperf/.test(location.search);
  if (gl && perf) gl.timing = true;
  const land = landCanvas.getContext('2d');
  const dprOf = () => Math.min(2, window.devicePixelRatio || 1);

  // --- stars: HYG to magnitude 4.6, fetched after first paint ---
  let stars: Star[] | null = null;
  let starsLoading = false;
  const loadStars = () => {
    if (stars || starsLoading) return;
    starsLoading = true;
    fetch(starsUrl)
      .then((r) => r.json())
      .then((f) => (stars = decodeStars(f).filter((s) => s.mag <= 4.6)))
      .catch(() => (stars = []));
  };

  // --- the dial ---
  const dial = hosts.instrument?.querySelector<HTMLElement>('[data-dial]') ?? null;
  const dgeo = dial ? (JSON.parse(dial.dataset.geometry ?? '{}') as { W: number; R: number; CX: number; CY: number; LAT_EDGE: number; LON0: number; NW: number; GAP: number; M0: number; M1: number; nights: string[] }) : null;
  const dialOval = dial?.querySelector<SVGPathElement>('[data-dial-oval]');
  const dialFill = dial?.querySelector<SVGPathElement>('[data-dial-ovalfill]');
  const dialNow = dial?.querySelector<SVGGElement>('[data-dial-now]');
  const dialRead = dial?.querySelector<HTMLElement>('[data-dial-read]');
  const dialHit = dial?.querySelector<SVGPathElement>('[data-dial-ovalhit]');
  const rd = (k: string) => dialRead?.querySelector<HTMLElement>(`[data-r-${k}]`) ?? null;
  const rWhat = dial?.querySelector<HTMLElement>('[data-r-what]') ?? null;
  const rClock = rd('clock');
  const rDx = rd('dx');
  const rKp = rd('kp');
  const rOval = rd('oval');
  const proj = (lat: number, lon: number): [number, number] => {
    const r = ((90 - lat) / (90 - dgeo!.LAT_EDGE)) * dgeo!.R;
    const t = ((lon - dgeo!.LON0) * Math.PI) / 180;
    return [dgeo!.CX + r * Math.sin(t), dgeo!.CY + r * Math.cos(t)];
  };

  // --- the program: which minute the sky aims for ---
  const loop = loopOf();
  const stormL = stormLoop();
  const stormQ = Number(new URLSearchParams(location.search).get('storm'));
  let stormG = stormL.from + (Number.isFinite(stormQ) && stormQ > 0 ? stormQ * STORM_RATE : 0);
  // the scrubber's minute is the sky's minute in the aurora section: it runs the 20 March loop by itself
  // until the visitor touches it (`touched`), and plays on through the four nights after that
  const g0 = debug && typeof debug === 'object' && 'loop' in debug ? loop.enter + debug.loop * RATE_QUIET : loop.enter;
  const scrub = { g: g0, playing: true, dragging: false, touched: false };
  type Mode = 'loop' | 'ending';
  let mode: Mode = 'loop';
  const clock = new ReplayClock();
  const chf = new CharacterFilter();
  let started = false;
  let lastNow = 0;
  /** a discontinuous jump asked for (the storm button, a preset, a click far along the trace, a wrap) */
  let jumpReq = false;
  /** when the keys last stepped the scrubber: the sky follows them as it follows a drag */
  let nudgeAt = -1e9;
  /** the character's time-constant scale: DRAG_TAU while the scrubber is in hand, easing back to 1 */
  let tsc = 1;
  /** the cross-fade: 1 when it starts, 0 when the old sky has gone */
  let xfK = 0;

  // --- the scrubber ---
  const scrubEl = loopBand?.querySelector<HTMLElement>('[data-scrub]') ?? null;
  const track = scrubEl?.querySelector<HTMLElement>('[data-scrub-track]') ?? null;
  const handle = scrubEl?.querySelector<HTMLElement>('[data-scrub-handle]') ?? null;
  const playBtn = scrubEl?.querySelector<HTMLButtonElement>('[data-scrub-play]') ?? null;
  const presetsEl = scrubEl?.querySelector<HTMLElement>('[data-scrub-presets]') ?? null;
  let stillDirty = true;
  let trackRect: DOMRect | null = null;
  const setPlaying = (on: boolean) => {
    scrub.playing = on;
    if (playBtn) {
      playBtn.setAttribute('aria-pressed', String(on));
      playBtn.setAttribute('aria-label', on ? 'Pause the replay' : 'Play the replay');
    }
  };
  let shownHandle = -1;
  const showHandle = () => {
    const pct = (scrub.g / G_MAX) * 100;
    if (handle && Math.abs(pct - shownHandle) > 0.004) {
      handle.style.left = `${pct.toFixed(3)}%`;
      shownHandle = pct;
    }
  };
  let ariaAt = 0;
  const setAria = (force = false) => {
    if (!track) return;
    const now = performance.now();
    // the slider's value for assistive technology, at most a few times a second while it moves
    if (!force && now - ariaAt < 250) return;
    ariaAt = now;
    track.setAttribute('aria-valuenow', String(Math.round(scrub.g)));
    track.setAttribute('aria-valuetext', readoutText(read(scrub.g)));
  };
  const setScrub = (g: number) => {
    scrub.g = Math.min(G_MAX - 1, Math.max(0, g));
    stillDirty = true;
    showHandle();
    setAria();
  };
  const jumpTo = (g: number) => {
    scrub.touched = true;
    setScrub(g);
    jumpReq = true;
    setAria(true);
  };
  const gAtX = (clientX: number) => {
    const r = trackRect ?? track!.getBoundingClientRect();
    return clamp01((clientX - r.left) / Math.max(1, r.width)) * G_MAX;
  };
  if (track) {
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      trackRect = track.getBoundingClientRect();
      scrub.dragging = true;
      scrub.touched = true;
      track.setPointerCapture(e.pointerId);
      const g = gAtX(e.clientX);
      // a press far from the minute shown is a jump (a cross-fade); from there on the drag is followed
      if (Math.abs(g - clock.m) > JUMP) jumpTo(g);
      else setScrub(g);
      cue('aurora', { g: scrub.g });
    });
    // (the scrubber's sound, sound/scenes/abisko.ts, hears these DOM listeners only: the visitor's hand, never the
    // ghost's, which calls setScrub itself)
    track.addEventListener('pointermove', (e) => {
      if (scrub.dragging) { setScrub(gAtX(e.clientX)); cue('aurora', { g: scrub.g }); }
    });
    const release = () => {
      if (!scrub.dragging) return;
      cue('aurora-end');
      scrub.dragging = false;
      trackRect = null;
      setAria(true);
      setPlaying(true);
    };
    track.addEventListener('pointerup', release);
    track.addEventListener('pointercancel', release);
    track.addEventListener('lostpointercapture', release);
    track.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 60 : 10;
      const step: Record<string, number> = { ArrowRight: big, ArrowUp: big, ArrowLeft: -big, ArrowDown: -big, PageUp: 60, PageDown: -60 };
      if (e.key in step) {
        nudgeAt = performance.now();
        scrub.touched = true;
        setScrub(scrub.g + step[e.key]);
        cue('aurora', { g: scrub.g });
      } else if (e.key === 'Home') jumpTo(0);
      else if (e.key === 'End') jumpTo(G_MAX - 1);
      else if (e.key === ' ' || e.key === 'Enter') {
        setPlaying(!scrub.playing);
        e.preventDefault();
        return;
      } else return;
      setAria(true);
      e.preventDefault();
      setPlaying(false);
    });
  }
  playBtn?.addEventListener('click', () => setPlaying(!scrub.playing));

  // The rail's dial: its trace is the scrubber's four nights over again, with the minute shown marked on it, and it
  // looked like a second handle on the scrubber and was not (the photography film's recorder dragged it, October 29).
  // Now it is one, where the scrubber is in the visitor's hand (the aurora section, from the opener on): a press or a
  // drag along the trace sets the minute as the scrubber's own track does. In the ending, where nothing is in the
  // visitor's hand, it stays a read-out (no drag cursor, its tooltip without the invitation).
  const dialTrace = dial?.querySelector<SVGGElement>('.dial__trace') ?? null;
  const dialSvg = dial?.querySelector<SVGSVGElement>(':scope > svg') ?? null;
  const traceTip = dialTrace?.getAttribute('data-tip') ?? '';
  let dialHand = false;
  /** whether the dial's trace is a handle now: wherever the sky plays the scrubber's minute */
  const syncHand = () => {
    const on = wasStill ? stillDial !== 'ending' : mode === 'loop';
    if (on === dialHand || !dial || !dialTrace) return;
    dialHand = on;
    dial.toggleAttribute('data-hand', on);
    dialTrace.setAttribute('data-tip', on ? `${traceTip} Drag along it to replay the sky.` : traceTip);
  };
  const gAtDial = (clientX: number) => {
    const r = dialSvg!.getBoundingClientRect();
    const x = ((clientX - r.left) / Math.max(1, r.width)) * dgeo!.W;
    const k = Math.max(0, Math.min(dgeo!.nights.length - 1, Math.floor((x + dgeo!.GAP / 2) / (dgeo!.NW + dgeo!.GAP))));
    const u = clamp01((x - k * (dgeo!.NW + dgeo!.GAP)) / dgeo!.NW);
    return toG(dgeo!.nights[k], dgeo!.M0 + u * (dgeo!.M1 - dgeo!.M0));
  };
  if (dialTrace && dialSvg && dgeo) {
    let dialDrag = false;
    dialTrace.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !dialHand) return;
      dialDrag = true;
      scrub.dragging = true;
      scrub.touched = true;
      dial!.setAttribute('data-dragging', '');
      dialTrace.setPointerCapture(e.pointerId);
      const g = gAtDial(e.clientX);
      if (Math.abs(g - clock.m) > JUMP) jumpTo(g);
      else setScrub(g);
      cue('aurora', { g: scrub.g });
      e.preventDefault();
    });
    dialTrace.addEventListener('pointermove', (e) => {
      if (dialDrag) { setScrub(gAtDial(e.clientX)); cue('aurora', { g: scrub.g }); }
    });
    const release = () => {
      if (!dialDrag) return;
      dialDrag = false;
      dial!.removeAttribute('data-dragging');
      cue('aurora-end');
      scrub.dragging = false;
      setAria(true);
      setPlaying(true);
    };
    dialTrace.addEventListener('pointerup', release);
    dialTrace.addEventListener('pointercancel', release);
    dialTrace.addEventListener('lostpointercapture', release);
  }

  // The ending's sky in the visitor's hand (?endsky=drag, the default; _SkyBand.astro). Until November 6, "Drag the night
  // yourself" glided about 17,000 px back up through the whole room to the scrubber (the proxy; Jack on a trip: "the
  // animation is really violent.", 2026-10-16-islands-review-10:7). Now the storm night itself takes the drag, where it
  // is: across the band's width is the whole night of 21 March (19:00 to 04:00 CET), the sky following the hand at once
  // as it follows the scrubber; let go, it replays on from there at the ending's slow rate, on to the night's end before
  // it wraps to the storm's start. The arrow keys step it (Shift: an hour). Shown only where the sky is live (the band's
  // data-end-hand); the still sky of reduced motion and phones keeps the link back up, which jumps there.
  const endDrag = endBand?.querySelector<HTMLElement>('[data-band-drag]') ?? null;
  const endNight = fromG(stormL.from).night;
  const endFrom = toG(endNight, M0);
  const endTo = toG(endNight, M1) - 1;
  const endHand = { dragging: false, x0: 0, g0: 0, at: -1e9, touched: false };
  const setEnd = (g: number) => {
    stormG = Math.min(endTo, Math.max(endFrom, g));
    endHand.at = performance.now();
    endHand.touched = true;
  };
  const endAria = () => {
    if (!endDrag) return;
    endDrag.setAttribute('aria-valuenow', String(Math.round(stormG)));
    endDrag.setAttribute('aria-valuetext', readoutText(read(stormG)));
  };
  if (endDrag) {
    endDrag.setAttribute('aria-valuemin', String(Math.round(endFrom)));
    endDrag.setAttribute('aria-valuemax', String(Math.round(endTo)));
    endDrag.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !endBand?.hasAttribute('data-end-hand')) return;
      endHand.dragging = true;
      endHand.x0 = e.clientX;
      endHand.g0 = stormG;
      endHand.at = performance.now();
      endDrag.setPointerCapture(e.pointerId);
      endDrag.dataset.dragging = '';
      cue('aurora', { g: stormG });
    });
    endDrag.addEventListener('pointermove', (e) => {
      if (!endHand.dragging) return;
      const w = Math.max(1, endDrag.getBoundingClientRect().width);
      setEnd(endHand.g0 + ((e.clientX - endHand.x0) / w) * (endTo - endFrom));
      cue('aurora', { g: stormG });
    });
    const release = () => {
      if (!endHand.dragging) return;
      endHand.dragging = false;
      delete endDrag.dataset.dragging;
      cue('aurora-end');
      endAria();
    };
    endDrag.addEventListener('pointerup', release);
    endDrag.addEventListener('pointercancel', release);
    endDrag.addEventListener('lostpointercapture', release);
    endDrag.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 60 : 10;
      const step: Record<string, number> = { ArrowRight: big, ArrowUp: big, ArrowLeft: -big, ArrowDown: -big };
      if (!(e.key in step)) return;
      setEnd(stormG + step[e.key]);
      cue('aurora', { g: stormG });
      endAria();
      e.preventDefault();
    });
  }

  // The ghost pointer (components/room/ghost.ts), once: the first time the scrubber's line is in the window, playing
  // and untouched, with the page at rest, a faint pointer takes its handle and drags it forward and back along the 20
  // March loop, so the sky above scrubs through those minutes as it does in the visitor's own hand ("Drag the line";
  // Jack, October 28: the Abisko aurora draggable to and fro, shown as he saw it there). It stays inside the loop and lets go where it took hold, so the loop runs on as before; it does not
  // count as the visitor's touch. Nothing is shown to a visitor who has touched the scrubber already.
  let ghosting = false;
  if (track) {
    ghost({
      name: 'aurora',
      el: track,
      where: () => {
        if (scrub.touched || scrub.dragging || !scrub.playing || wasStill) return null;
        // (the scrubber is the band's second beat, pinned low on the screen: _SkyBand.astro)
        const beat = track.closest<HTMLElement>('[data-beat]');
        if (beat && beat.dataset.beat !== '2') return null;
        const r = track.getBoundingClientRect();
        if (r.width < 120 || r.top < 0.15 * innerHeight || r.bottom > innerHeight - 4) return null;
        const xOf = (g: number) => r.left + (g / G_MAX) * r.width;
        const cy = r.top + r.height / 2;
        const g0 = Math.min(loop.to - 30, Math.max(loop.from + 30, scrub.g));
        const ga = Math.min(loop.to - 8, g0 + (loop.to - loop.from) * 0.45);
        const gb = Math.max(loop.from + 8, g0 - (loop.to - loop.from) * 0.3);
        const [x0, xa, xb] = [xOf(g0), xOf(ga), xOf(gb)];
        // in from below to the handle, a breath, the press; forward, a beat, back past where it took hold, a beat,
        // back to it; let go
        let steps: GhostStep[] = [{ x: x0 + 60, y: cy + 150, ms: 0 }, ...glide([[x0 + 60, cy + 150], [x0 + 12, cy + 40], [x0, cy]], 260, 900)];
        steps = rest(steps, 1450, true);
        steps = rest([...steps, ...glide([[x0, cy], [xa, cy]], 1450, 1200)], 2900);
        steps = rest([...steps, ...glide([[xa, cy], [xb, cy]], 2900, 1500)], 4600);
        steps = rest([...steps, ...glide([[xb, cy], [x0, cy]], 4600, 800)], 5600);
        return steps;
      },
      move: (x) => {
        if (ghosting) setScrub(gAtX(x));
      },
      press: () => {
        trackRect = track.getBoundingClientRect();
        scrub.dragging = true;
        ghosting = true;
      },
      end: () => {
        if (!ghosting) return;
        ghosting = false;
        scrub.dragging = false;
        trackRect = null;
        setAria(true);
        setPlaying(true);
      },
    });
  }
  scrubEl?.querySelectorAll<HTMLButtonElement>('[data-scrub-go]').forEach((b) => b.addEventListener('click', () => jumpTo(Number(b.dataset.scrubGo))));

  // --- readouts ---
  const readoutText = (s: Sample) => `${dateOfG(s.g)} · ${clockCET(s.ms)} CET · ${fmtDx(s.dx)} · Kp ${kpAt(s.ms).thirds}`;
  /** What the rail is showing, in a few plain words: the replay, not the time a photograph was taken. */
  const whatText = (s: Sample, m: Mode, still: boolean) => {
    const night = `${Number(s.night.slice(8))} March`;
    const storm = s.night === '2025-03-21' ? ', the storm night' : '';
    if (m === 'ending') return still ? `A minute of the night of ${night}${storm}` : endHand.dragging ? `Scrubbing the night of ${night}${storm}` : `Replaying the night of ${night}${storm}`;
    if (scrub.dragging) return `Scrubbing the night of ${night}${storm}`;
    if (still || !scrub.playing) return `Held at a minute of the night of ${night}${storm}`;
    return `Replaying the night of ${night}${storm}`;
  };
  let ovalKey = '';
  const updateDial = (s: Sample, what: string) => {
    if (!dial || !dgeo) return;
    const k = kpAt(s.ms);
    // the oval moves with the hour (its rotation) and Kp: recomputed only when either has changed
    const ok = `${k.kp}|${Math.round(s.ms / 300000)}`;
    if (ok !== ovalKey) {
      ovalKey = ok;
      const ring = ovalRing(s.ms, k.kp);
      const pts = ring.map((p) => proj(p.lat, p.lon));
      const d = pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('') + 'Z';
      dialOval?.setAttribute('d', d);
      dialHit?.setAttribute('d', d);
      const inner = ring.map((p, i) => {
        const q = proj(Math.min(89, p.lat + 5), p.lon);
        return `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
      }).join('') + 'Z';
      dialFill?.setAttribute('d', d + inner);
      const edge = ring.reduce((best, p) => (km(VIEW.lat, VIEW.lon, p.lat, p.lon) < km(VIEW.lat, VIEW.lon, best.lat, best.lon) ? p : best), ring[0]);
      if (rOval) rOval.textContent = `Abisko ${edge.lat < VIEW.lat ? 'inside' : 'outside'} the oval`;
    }
    const ni = dgeo.nights.indexOf(s.night);
    if (ni >= 0 && dialNow) {
      const x = ni * (dgeo.NW + dgeo.GAP) + ((Math.max(dgeo.M0, Math.min(dgeo.M1, s.m)) - dgeo.M0) / (dgeo.M1 - dgeo.M0)) * dgeo.NW;
      dialNow.style.transform = `translate(${x.toFixed(1)}px, 0px)`;
    }
    if (rWhat && rWhat.textContent !== what) rWhat.textContent = what;
    if (rClock) rClock.textContent = `${dateOfG(s.g)} · ${clockCET(s.ms)} CET`;
    if (rDx) rDx.textContent = fmtDx(s.dx).replace(/^ΔX /, '');
    if (rKp) rKp.textContent = k.thirds;
  };
  let lastKey = '';
  const updateReadouts = (s: Sample, what: string, force = false) => {
    const key = `${Math.round(s.g)}|${what}`;
    if (key === lastKey && !force) return;
    lastKey = key;
    const text = readoutText(s);
    for (const el of bandReads) el.textContent = text;
    updateDial(s, what);
  };

  // --- the camera: one, held still ---
  const railWidth = (vw: number) => {
    if (vw < RAIL_MIN_W) return 0;
    if (!geo) readGeo();
    return railW0;
  };
  // ?skycam=yaw,pitch,hfov tries another view (debug)
  const sc = new URLSearchParams(location.search).get('skycam')?.split(',').map(Number);
  if (sc && sc.length === 3 && sc.every(Number.isFinite)) [SKY.yaw, SKY.pitch, SKY.hfov] = sc;
  // the sky is framed on the column, as the bands' stills are on their boxes in it: right of the rail, capped on a
  // window at least 2.2 times as wide as tall and centred there (call 8c: Room.astro, --col-cap and --col-x), so its
  // middle is the same
  const colWidth = (vw: number, vh: number, railW: number) => (railW <= 0 ? vw : vw * 5 < vh * 11 ? vw - railW : Math.min(vw - railW, 1.5 * vh + 64));
  const camFor = (vw: number, vh: number, railW: number, horizonY = vh * HORIZON, centreX = railW + (vw - railW) / 2, width = Math.max(320, colWidth(vw, vh, railW))): Camera =>
    makeCamera({ vw, vh, centreX, width, hfov: SKY.hfov, horizonY, yaw: SKY.yaw, pitch: SKY.pitch });

  let groundRgb: RGB = [0, 0, 0];
  let hover = 0;
  let hoverRect: { x: number; y: number; r: number } | null = null;
  let leanX = 0;
  const frameFor = (s: Sample, cam: Camera, o: { landK?: number; gain: number; railW: number; geoT: number; sky: number; dusk: number; duskRange: [number, number, number]; soft: number; sunAlt: number; sunAz: number; toGround: number; lights: number[] }): AuroraFrame => ({
    cam,
    magNorth: s.sig.declination ?? 10.5,
    incl: INCLINATION,
    curtains: SKY.curtains,
    lights: o.lights,
    ch: chf.c,
    geoT: o.geoT,
    rayT: chf.rayT,
    gain: o.gain,
    sunAlt: o.sunAlt,
    sunAz: o.sunAz,
    railW: o.railW,
    hover: hoverRect ? [hoverRect.x, hoverRect.y, hoverRect.r, hover] : [0, 0, 1, 0],
    leanX,
    sky: o.sky,
    dusk: o.dusk,
    duskRange: o.duskRange,
    landK: o.landK ?? 1,
    soft: o.soft,
    ground: groundRgb,
    toGround: o.toGround,
    ...palette,
  });

  /** Stars for this minute at this viewpoint, above the skyline, coming out as the sky darkens. */
  const drawStars = (ctx: CanvasRenderingContext2D, cam: Camera, s: Sample, sunAlt: number, railW: number, starGain: number) => {
    const { vw, vh } = cam;
    const dep = -sunAlt;
    if (!stars || dep <= 4.5 || starGain <= 0.01) return;
    const H = horizonMatrix(julianDate(s.ms), VIEW.lat, VIEW.lon);
    const lim = 1.0 + Math.min(1, (dep - 4.5) / 9) * 3.6;
    ctx.globalCompositeOperation = 'lighter';
    const d3: [number, number, number] = [0, 0, 0];
    for (const st of stars) {
      if (st.mag > lim) continue;
      const v = apply(H, st.v);
      if (v[2] < 0.009) continue;
      d3[0] = v[0];
      d3[1] = v[1];
      d3[2] = v[2];
      const p = project(cam, d3);
      if (!p) continue;
      const [x, y] = p;
      if (x < 0 || x > vw || y < -4 || y > vh) continue;
      const [alt, az] = altAz(v);
      if (alt < skyAlt(az) + 0.2) continue;
      const ext = Math.exp(-0.25 * (1 / Math.sin(Math.max(alt, 1) * (Math.PI / 180)) - 1));
      const fadeIn = Math.min(1, (lim - st.mag) / 1.2);
      const a = Math.min(1, Math.pow(2.512, 2.2 - st.mag) * 0.55) * fadeIn * ext * (x < railW ? 0.45 : 1) * starGain;
      if (a < 0.03) continue;
      const [r, g, bl] = starColour(st.bv);
      ctx.fillStyle = `rgba(${r},${g},${bl},${a.toFixed(3)})`;
      const rad = Math.max(0.55, 1.5 - (st.mag - 0.5) * 0.22);
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  };
  // Lapporten's label is in the room's sans: the kit's text face (styles/photography-kit.css sets --sans on the room),
  // or under ?kit=0, which leaves --sans unset, the system stack it had. A canvas draws in a face only once the face
  // has loaded, and the land is drawn once into its cache: so the label waits for the face (it is left out of the
  // land until then), and the land is drawn again when the face is ready. Its size and weight are the kit's labels'
  // (12 px, the one weight: --room-label-min, --room-label-weight), or with ?kit=0 or ?labels=old the 9.5 px at 500
  // it had.
  const LABEL_SYSTEM = 'ui-sans-serif, system-ui, -apple-system, sans-serif';
  const roomCss = getComputedStyle(room);
  const labelSans = roomCss.getPropertyValue('--sans').trim();
  const labelPx = Math.max(parseFloat(roomCss.getPropertyValue('--room-label-min')) || 0, 9.5);
  const labelWeight = roomCss.getPropertyValue('--room-label-weight').trim() || '500';
  const labelFont = `${labelWeight} ${labelPx}px ${labelSans || LABEL_SYSTEM}`;
  let labelReady = !labelSans || document.fonts.check(labelFont, 'LAPPORTEN');
  if (!labelReady) {
    const ready = () => {
      labelReady = true;
      // the land's cache, the live land and the stills, drawn again with the label
      landCacheKey = '';
      landKey = '';
      stillKey = '';
    };
    document.fonts.load(labelFont, 'LAPPORTEN').then(ready, ready);
  }
  /** The land under the skyline (two ridges from the DEM) and Lapporten's label, at full opacity. */
  const drawLandShape = (ctx: CanvasRenderingContext2D, cam: Camera, ground: string, railW: number) => {
    const { vw, vh } = cam;
    const horizonY = cam.cy + cam.f * Math.tan((cam.pitch * Math.PI) / 180);
    const ppd = (cam.f * Math.PI) / 180;
    const below = vh - horizonY + 10;
    const path = (far: boolean) => {
      ctx.beginPath();
      let begun = false;
      let lastX = -1e9;
      for (let k = -88; k <= 88; k += 0.25) {
        const bb = SKY.yaw + k;
        const alt = Math.max(skyAlt(bb, far), -0.5);
        const p = project(cam, dirOf(alt, bb));
        if (!p) continue;
        if (p[0] < -40 || p[0] > vw + 40) {
          if (p[0] > vw + 40 && begun) break;
          continue;
        }
        if (!begun) {
          ctx.moveTo(p[0], horizonY + below);
          ctx.lineTo(p[0], p[1]);
          begun = true;
        } else if (Math.abs(p[0] - lastX) > 0.4) ctx.lineTo(p[0], p[1]);
        lastX = p[0];
      }
      ctx.lineTo(lastX, horizonY + below);
      ctx.closePath();
    };
    const shade = (alpha: number[]) => {
      const dk = ctx.createLinearGradient(0, horizonY - 9 * ppd, 0, vh);
      const k0 = (9 * ppd) / (9 * ppd + below);
      dk.addColorStop(0, `rgba(0,4,6,${alpha[0]})`);
      dk.addColorStop(k0, `rgba(0,4,6,${alpha[1]})`);
      dk.addColorStop(k0 + (1 - k0) * 0.4, `rgba(0,4,6,${alpha[2]})`);
      dk.addColorStop(1, `rgba(0,4,6,${alpha[3]})`);
      return dk;
    };
    for (const far of [true, false]) {
      path(far);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = ground;
      ctx.fillRect(0, horizonY - 14 * ppd, vw, vh);
      ctx.fillStyle = shade(far ? [0.45, 0.22, 0.12, 0.1] : [0.62, 0.4, 0.3, 0.3]);
      ctx.fillRect(0, horizonY - 14 * ppd, vw, vh);
      ctx.restore();
    }
    // Lapporten, named where it stands on the skyline
    const p = project(cam, dirOf(skyAlt(LAP.bearing_deg), LAP.bearing_deg));
    if (labelReady && p && p[0] > railW + 20 && p[0] < vw - 40) {
      const [x, y] = p;
      ctx.strokeStyle = 'rgba(241,228,200,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x, y - 8);
      ctx.stroke();
      ctx.fillStyle = 'rgba(241,228,200,0.74)';
      ctx.font = labelFont;
      ctx.textAlign = 'center';
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '1.2px';
      ctx.fillText('LAPPORTEN', x, y - 27);
    }
  };
  /** Land and stars together, in CSS px (the stills). */
  const drawLand = (ctx: CanvasRenderingContext2D, cam: Camera, s: Sample, sunAlt: number, landAlpha: number, ground: string, dpr: number, railW: number, starGain: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cam.vw, cam.vh);
    drawStars(ctx, cam, s, sunAlt, railW, starGain);
    if (landAlpha <= 0.01) return;
    ctx.globalAlpha = landAlpha;
    drawLandShape(ctx, cam, ground, railW);
    ctx.globalAlpha = 1;
  };
  // the live land: drawn once into its own canvas per size and ground colour, then laid over the stars
  const landCache = document.createElement('canvas');
  let landCacheKey = '';
  let landKey = '';

  // --- stills: under reduced motion, on phones, at the governor's last tier, or with ?aurora=still ---
  const stillMode = (st: LayerState) => st.reducedMotion || st.vw < STILL_MAX_W || debug === 'still' || gov.tier >= TIER_MAX;
  let stillKey = '';
  const drawStill = (b: HTMLElement, g: number, st: LayerState) => {
    const c = b.querySelector<HTMLCanvasElement>('[data-band-still]');
    if (!c || !gl) return;
    const railW = railWidth(st.vw);
    // at the governor's last tier (a slow machine) the still is drawn at one pixel per CSS pixel
    const dpr = gov.tier >= TIER_MAX ? 1 : dprOf();
    const r = b.getBoundingClientRect();
    const colLeft = r.left;
    const w = Math.round(r.width + colLeft);
    const h = Math.round(r.height);
    const s = read(g);
    chf.step({ intensity: s.intensity, restless: s.restless, activity: s.activity, dark: 1 }, 0, true);
    const lit = shapeLights(chf.lightsFor(SKY.curtains.map((x) => x.thr), 0, true), chf.c.act);
    // the skyline stands just above the caption (on a phone the caption is tall)
    const capEl = caps.get(b);
    const capTop = capEl ? capEl.getBoundingClientRect().top - r.top : h;
    const cam = camFor(w, h, railW, Math.max(h * 0.45, Math.min(h * HORIZON, capTop - 28)), colLeft + r.width / 2, r.width);
    const sun = sunAltAz(s.ms, VIEW.lat, VIEW.lon);
    const sunAlt = Math.min(sun.alt, -MIN_DEP);
    gl.scale = dpr;
    gl.glowPasses = 2;
    gl.draw(frameFor(s, cam, { gain: 1, railW, geoT: geoOf(g), sky: 0.75, dusk: 0, duskRange: [-1e5, 1e5, 1], soft: 0, sunAlt, sunAz: sun.az, toGround: 0, lights: lit }));
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(h * dpr);
    c.style.display = 'block';
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(glCanvas, (colLeft / w) * glCanvas.width, 0, (r.width / w) * glCanvas.width, glCanvas.height, 0, 0, c.width, c.height);
    const tmp = document.createElement('canvas');
    tmp.width = Math.round(w * dpr);
    tmp.height = c.height;
    const tctx = tmp.getContext('2d')!;
    drawLand(tctx, cam, s, sunAlt, 1, 'rgb(6,12,11)', dpr, railW, 1);
    ctx.drawImage(tmp, colLeft * dpr, 0, r.width * dpr, c.height, 0, 0, c.width, c.height);
    caps.get(b)?.setAttribute('data-on', '');
    const el = b.querySelector<HTMLElement>('[data-band-read]');
    if (el) el.textContent = readoutText(s);
  };
  let stillDial = '';
  let wasStill = false;
  const drawStills = (st: LayerState) => {
    const key = `${st.vw}x${st.vh}|${!!stars}|${gov.tier >= TIER_MAX}`;
    if (stillKey !== key) {
      stillKey = key;
      stillDirty = true;
      if (endBand) drawStill(endBand, stormL.still, st);
      released = false;
    }
    if (stillDirty && loopBand) {
      stillDirty = false;
      drawStill(loopBand, scrub.g, st);
      stillDial = '';
      released = false;
    }
    glCanvas.style.display = 'none';
    landCanvas.style.display = 'none';
    xfCanvas.style.display = 'none';
    // the stills hold their own pictures: the live sky's buffers can go
    if (!released) {
      gl?.release();
      landCanvas.width = landCanvas.height = 1;
      released = true;
    }
    if (playBtn) playBtn.hidden = true;
    if (presetsEl) presetsEl.hidden = false;
    // the dial follows whichever band is nearer
    const mid = st.scrollY + st.vh / 2;
    const dr = rectOf(day, st.scrollY);
    const dayMid = dr ? dr.top + st.scrollY + dr.height / 2 : Infinity;
    const want: Mode = mid < dayMid ? 'loop' : 'ending';
    if (want !== stillDial) {
      stillDial = want;
      const s = read(want === 'loop' ? scrub.g : stormL.still);
      updateDial(s, whatText(s, want, true));
    }
  };

  let hidden = false;
  let hiddenSince = 0;
  let released = false;
  let odd = false;
  const cover = (el: HTMLElement | null, st: LayerState) => {
    const r = rectOf(el, st.scrollY);
    if (!r) return 0;
    return Math.max(0, Math.min(r.bottom, st.vh) - Math.max(r.top, 0)) / st.vh;
  };
  /** the old sky, frozen on the cross-fade canvas, fading out over the new one */
  const startXfade = (vw: number, vh: number) => {
    const dpr = dprOf();
    const w = Math.round(vw * dpr);
    const h = Math.round(vh * dpr);
    if (xfCanvas.width !== w || xfCanvas.height !== h) {
      xfCanvas.width = w;
      xfCanvas.height = h;
    }
    const x = xfCanvas.getContext('2d');
    if (!x) return;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, w, h);
    if (glCanvas.width > 1) x.drawImage(glCanvas, 0, 0, w, h);
    if (landCanvas.width > 1) x.drawImage(landCanvas, 0, 0, w, h);
    xfK = 1;
    xfCanvas.style.opacity = '1';
    xfCanvas.style.display = '';
  };

  const frame = (st: LayerState) => {
    const dt = lastNow ? Math.min(0.25, Math.max(0, (st.now - lastNow) / 1000)) : 0;
    lastNow = st.now;
    if (stillMode(st)) {
      // (the still sky takes no drag: the ending keeps its link back up)
      endBand?.removeAttribute('data-end-hand');
      loadStars();
      wasStill = true;
      drawStills(st);
      syncHand();
      return;
    }
    if (wasStill) {
      wasStill = false;
      released = false;
      glCanvas.style.display = '';
      landCanvas.style.display = '';
      landKey = '';
      if (playBtn) playBtn.hidden = false;
      if (presetsEl) presetsEl.hidden = true;
      for (const b of bands) {
        const c = b.querySelector<HTMLCanvasElement>('[data-band-still]');
        if (c) c.style.display = 'none';
      }
    }
    const { vw, vh } = st;
    const night = 1 - st.ground.t;

    // --- where we are: the sky as the subject, or a light behind the photographs ---
    const ownL = smooth(0.55, 0.97, cover(loopBand, st));
    const ownE = smooth(0.55, 0.97, cover(endBand, st));
    const gr = rectOf(duskGap, st.scrollY);
    const er = rectOf(endBand, st.scrollY);
    // the dusk sky's region on screen: from the gap's top to the ending band's foot, softly edged
    const duskRange: [number, number, number] = gr && er ? [gr.top, er.bottom, vh * 0.22] : [0, 0, 1];
    const duskOn = gr && er ? Math.max(0, Math.min(er.bottom, vh) - Math.max(gr.top, 0)) / vh : 0;
    const inDusk = st.ground.phase === 'blue-hour' && st.ground.gap !== null && gr !== undefined && gr.top < vh && gr.bottom > 0;
    const gp = inDusk ? st.ground.gap! : gr && gr.bottom <= vh * 0.5 ? 1 : 0;
    const duskCov = duskOn > 0 ? (gp >= 1 ? 1 : smooth(0, 0.14, gp)) : 0;
    // the page under the dusk: while it still carries the day's dark inks, the sky stays near its lightness
    const groundL = st.ground.bg?.l ?? 0;
    if (st.ground.bg) {
      const c = oklchToSrgb(st.ground.bg);
      groundRgb = [c[0], c[1], c[2]];
    }
    const toGround = inDusk ? smooth(0.56, 0.72, groundL) * 0.85 : 0;
    const darkK0 = clamp01((0.44 - groundL) / 0.24);
    const darkK = Math.max(darkK0 * darkK0 * (3 - 2 * darkK0) * night, duskCov);
    // the opener stands alone: the light under it stays quiet until it has mostly scrolled away
    const opR = rectOf(opener, st.scrollY);
    const opQ = opR ? clamp01((opR.bottom - vh * 0.1) / (vh * 0.45)) : 0;
    const quiet = 1 - opQ * opQ * (3 - 2 * opQ);
    // behind the story's text, quieter; behind the colophon, low
    const sr = rectOf(story, st.scrollY);
    const storyK = sr ? smooth(0, 0.3, Math.max(0, Math.min(sr.bottom, vh * 0.9) - Math.max(sr.top, vh * 0.1)) / vh) : 0;
    const colK = smooth(0.1, 0.6, cover(colophon, st));
    const behind = lerp(lerp(FAINT, STORY_GAIN, storyK), COLOPHON_GAIN, colK);
    const full = Math.max(ownL, ownE, inDusk ? 1 : 0);
    // the skyline comes into the dusk only once the dusk sky covers its line, and as the twilight deepens
    const duskLand = gr ? smooth(0, vh * 0.25, vh * HORIZON - gr.top) * smooth(0.18, 0.55, gp) : 0;
    const own = Math.max(ownL, ownE, duskCov * duskLand * (1 - colK));

    // --- the program ---
    const mid = st.scrollY + vh / 2;
    const dr = rectOf(day, st.scrollY);
    const dayMid = dr ? dr.top + st.scrollY + dr.height / 2 : Infinity;
    const want: Mode = mid < dayMid ? 'loop' : 'ending';
    const pinned = debug && typeof debug === 'object' && 'g' in debug ? debug.g : null;
    if (pinned === null) {
      // the aurora section's minute runs whenever a night ground is on screen there, from the opener on,
      // while the scrubber is playing and not in hand: the 20 March loop until the visitor has touched the
      // scrubber, then on through the four nights from wherever it was let go
      if (want === 'loop' && st.ground.t < 0.99 && scrub.playing && !scrub.dragging) {
        if (!scrub.touched) {
          const p = fromG(scrub.g);
          const a = at(signalOf(p.night).activity, p.m);
          scrub.g += dt * lerp(RATE_QUIET, RATE_ACTIVE, smooth(0.08, 0.4, a));
          if (scrub.g > loop.to || scrub.g < loop.from) {
            scrub.g = loop.from;
            jumpReq = true;
          }
        } else {
          scrub.g += dt * PLAY_RATE;
          if (scrub.g >= G_MAX - 1) {
            scrub.g = 0;
            jumpReq = true;
          }
        }
        showHandle();
        setAria();
      }
      // the ending's storm loop plays while it is shown (and is not in the visitor's hand); taken in hand and let go,
      // it plays on to the night's end before it wraps to the storm's start
      if (want === 'ending' && duskOn > 0 && !endHand.dragging) {
        stormG += dt * STORM_RATE;
        if (stormG > (endHand.touched ? endTo : stormL.to)) {
          stormG = stormL.from;
          endHand.touched = false;
          jumpReq = true;
        }
      }
    }
    const target = pinned ?? (want === 'loop' ? scrub.g : stormG);
    // the light on screen: a jump while nothing shows needs no cross-fade
    const shownGain = quiet * darkK * Math.max(lerp(behind, 1, full), 0);
    const inHand = (want === 'loop' && (scrub.dragging || st.now - nudgeAt < 900)) || (want === 'ending' && (endHand.dragging || performance.now() - endHand.at < 900));
    if (endBand && !endBand.hasAttribute('data-end-hand')) endBand.setAttribute('data-end-hand', '');
    tsc += ((inHand ? DRAG_TAU : 1) - tsc) * (1 - Math.exp(-dt / (inHand ? 0.05 : 0.6)));
    let chJump = false;
    if (!started || pinned !== null) {
      chJump = !started;
      clock.set(target);
      started = true;
    } else if (want !== mode && shownGain < 0.02) {
      clock.set(target);
      chJump = true;
    } else if (want !== mode || (!inHand && Math.abs(target - clock.m) > JUMP)) jumpReq = true;
    mode = want;
    syncHand();
    if (jumpReq) {
      jumpReq = false;
      if (shownGain >= 0.02 && !hidden) startXfade(vw, vh);
      clock.set(target);
      chJump = true;
    }
    let g: number;
    if (inHand) {
      // the scrubber in hand: the sky is the dragged minute, smoothed only against the pointer's jitter
      clock.m += (target - clock.m) * (1 - Math.exp(-dt / 0.035));
      clock.v = 0;
      g = clock.m;
    } else g = clock.step(target, dt);
    const s = read(g);
    const sun = sunAltAz(s.ms, VIEW.lat, VIEW.lon);
    // the dusk passage: the sun's depression from the scroll, from the day page through a long twilight
    // (the blue and the violet held) to the night at the minute the ending opens on
    let dep = Math.max(-sun.alt, MIN_DEP);
    if (inDusk || (gp > 0 && gp < 1)) {
      const p = gp;
      dep = p < 0.28 ? lerp(-1, 3, smooth(0, 0.28, p)) : p < 0.82 ? lerp(3, 9.5, (p - 0.28) / 0.54) : lerp(9.5, Math.max(12, dep), smooth(0.82, 1, p));
    }
    chf.step({ intensity: s.intensity, restless: s.restless, activity: s.activity, dark: smooth(12, 18, dep) }, dt, chJump, tsc);
    const lit = shapeLights(chf.lightsFor(SKY.curtains.map((c) => c.thr), dt, chJump, tsc), chf.c.act);
    const what = whatText(s, want, false);

    // the cross-fade's old sky goes
    if (xfK > 0) {
      xfK = Math.max(0, xfK - dt / XFADE);
      xfCanvas.style.opacity = (xfK * xfK * (3 - 2 * xfK)).toFixed(3);
      if (xfK <= 0) {
        xfCanvas.style.display = 'none';
        xfCanvas.width = xfCanvas.height = 1;
      }
    }

    const gain = shownGain;
    if (gain < 0.01 && duskCov < 0.01 && own < 0.01) {
      if (!hidden) {
        gl?.clear();
        land?.clearRect(0, 0, landCanvas.width, landCanvas.height);
        landKey = '';
        hidden = true;
        hiddenSince = st.now;
        glCanvas.style.visibility = 'hidden';
        landCanvas.style.visibility = 'hidden';
        xfK = 0;
        xfCanvas.style.display = 'none';
        for (const [, cap] of caps) cap?.removeAttribute('data-on');
      }
      // far into the day: let the buffers go (they come back on the way to the dusk)
      if (!released && st.ground.t > 0.99 && st.now - hiddenSince > 2500) {
        gl?.release();
        landCanvas.width = landCanvas.height = 1;
        landCache.width = landCache.height = 1;
        landCacheKey = '';
        released = true;
      }
      updateReadouts(s, what);
      return;
    }
    if (hidden) {
      hidden = false;
      released = false;
      glCanvas.style.visibility = '';
      landCanvas.style.visibility = '';
    }
    loadStars();
    // the ending's line shows while its band fills the screen (the lights band's beats are its own script's)
    if (endBand) caps.get(endBand)?.toggleAttribute('data-on', ownE > 0.6);

    // hover: a night photograph under the pointer or focused brightens the curtains around it
    const a = st.active;
    const hv = a && a.hovered && (a.section === 'lights' || a.section === 'opener') ? 1 : 0;
    if (a && hv) hoverRect = { x: a.rect.left + a.rect.width / 2, y: a.rect.top + a.rect.height / 2, r: Math.max(a.rect.width, a.rect.height) * 0.8 };
    hover += (hv - hover) * (1 - Math.exp(-dt / 0.6));
    const px = st.pointer && hv && hoverRect ? (st.pointer.x - hoverRect.x) / vw : 0;
    leanX += (px * 70 * hover - leanX) * (1 - Math.exp(-dt / 0.8));
    updateReadouts(s, what);

    // Behind the photographs the light is faint and slow: drawn every other frame there (and everywhere
    // at the governor's tier 3). Where the sky is the subject, or while it is hovered, dragged or
    // cross-fading, every frame.
    const tier = gov.tier;
    const calm = own < 0.04 && duskCov < 0.04 && hover < 0.02 && Math.abs(leanX) < 0.5 && !inHand && xfK === 0 && !chJump;
    odd = !odd;
    if ((calm || tier >= 3) && odd && !perf) return;

    const railW = railWidth(vw);
    const cam = camFor(vw, vh, railW);
    // the sky's own colour above the skyline in the bands; over the whole region in the dusk and ending
    const skyCov = 0.75 * Math.max(ownL, ownE) * Math.max(night, duskCov);
    const dpr = dprOf();
    if (gl) {
      gl.scale = auroraScale(tier, dpr);
      gl.glowPasses = tier >= 2 ? 1 : 2;
      gl.draw(
        frameFor(s, cam, {
          gain,
          railW,
          geoT: geoOf(g),
          sky: skyCov,
          dusk: duskCov * (1 - 0.25 * colK),
          duskRange,
          landK: inDusk ? smooth(0.18, 0.55, gp) : 1,
          soft: (1 - own) * 14,
          sunAlt: -dep,
          sunAz: sun.az,
          toGround,
          lights: lit,
        }),
      );
      if (perf) {
        const w = window as unknown as { __aurora?: number[]; __auroraState?: unknown };
        (w.__aurora ??= []).push(gl.lastMs);
        w.__auroraState = { scale: gl.scale, tier, mode, phase: st.ground.phase, gap: st.ground.gap, groundL, duskCov, gain, dep, g: clock.m, target, xfK, tsc, inHand, ch: chf.c, ownL, ownE, own, bytes: gl.bytes() };
      }
    }
    if (land) {
      const w = Math.round(vw * dpr);
      const h = Math.round(vh * dpr);
      if (landCanvas.width !== w || landCanvas.height !== h) {
        landCanvas.width = w;
        landCanvas.height = h;
        landKey = '';
      }
      const starGain = Math.min(1, Math.max(gain * 1.6, duskCov));
      const landAlpha = own * Math.max(night, duskCov);
      const groundCss = st.ground.css || '#0b1210';
      // the land, drawn once per size and ground colour
      const lck = `${w}x${h}|${railW}|${groundCss}`;
      if (landAlpha > 0.01 && lck !== landCacheKey) {
        landCacheKey = lck;
        landCache.width = w;
        landCache.height = h;
        const lc = landCache.getContext('2d')!;
        lc.setTransform(dpr, 0, 0, dpr, 0, 0);
        lc.clearRect(0, 0, vw, vh);
        drawLandShape(lc, cam, groundCss, railW);
      }
      // the stars and the land are redrawn only when the minute has moved (a quarter of a replayed
      // minute: under a pixel of the stars' turning), or the land's opacity or colour has changed
      const key = `${lck}|${Math.round(s.ms / 15000)}|${(Math.round(starGain * 50) / 50).toFixed(2)}|${(Math.round(landAlpha * 80) / 80).toFixed(4)}|${(Math.round(dep * 4) / 4).toFixed(2)}|${!!stars}`;
      if (key !== landKey) {
        landKey = key;
        land.setTransform(dpr, 0, 0, dpr, 0, 0);
        land.clearRect(0, 0, vw, vh);
        drawStars(land, cam, s, -dep, railW, starGain);
        if (landAlpha > 0.01) {
          land.setTransform(1, 0, 0, 1, 0, 0);
          land.globalAlpha = landAlpha;
          land.drawImage(landCache, 0, 0);
          land.globalAlpha = 1;
        }
      }
    }
  };

  frame(first);
  return frame;
}

let frameFn: ((st: LayerState) => void) | null = null;
registerRoomLayer('abisko', {
  animate: true,
  // frames while a night ground is on screen (the opener included: the rail's replay runs from the first
  // screen), and from a few screens before the dusk to the end; none in the white day
  wants(st) {
    if (!frameFn || st.ground.t < 0.99) return true;
    const end = st.sections.find((x) => x.id === 'ending');
    return !!end && end.top - st.scrollY < st.vh * 4;
  },
  mount(hosts, state) {
    // one retry, a moment later, if a fetch fails
    loadRecords()
      .catch(() => new Promise((r) => setTimeout(r, 1500)).then(loadRecords))
      .then(() => (frameFn = mountNight(hosts, state)))
      .catch((e) => console.warn('aurora: records did not load', e));
  },
  frame(state) {
    frameFn?.(state);
  },
});

void M0;
void M1;
