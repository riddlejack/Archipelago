// The Abisko room's night layer (registered on the room's layer hook, components/room/layers.ts): the
// aurora drawn from the Abisko magnetometer on the fixed sky host behind the page, over the skyline
// computed from the DEM, with real stars for the minute shown; the dusk passage from the day back to night;
// the captions' readings; the polar dial and trace in the rail; the ending's scrubber; the night hover.
//
// One camera for the whole room, held still: from the village looking east-south-east to Lapporten, the
// horizon at a fixed height near the foot of the screen (HORIZON). Nothing about it follows the scroll.
// Where the sky is the subject (the band early in the aurora section, the dusk and the ending) the skyline
// and the sky's own colour fade in and out at that height; behind the photographs the aurora is a quiet
// light in the gutters and margins, quieter still behind the story and the colophon.
//
// Which minute plays. Scrolling never sets it. In the aurora section the sky loops on its own through the
// night of 20 March (_nights.ts loopOf), faster through the quiet stretches and slower where the record is
// active; in the ending the visitor's scrubber sets it, and on release it plays on from there. The minute on
// screen follows its target calmly (pacing.ts: a damped clock with a top speed, the character low-passed,
// each curtain lighting in no less than about two seconds); a jump farther than JUMP minutes (the loop
// wrapping, a drag across the nights, the storm button) dissolves the light and the stars and re-forms
// them at the new minute. The anchors of the old scroll replay are gone: no photograph is tied to a minute.
//
// Debug: ?aurora=20T21:14 (day of month, CET clock) holds the sky at that minute; ?aurora=still draws the
// reduced-motion stills; ?aurora=loop:<seconds> starts the loop that far in; ?auroraperf logs frame times.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { at, cetOnNight, clockCET } from '../../../atmosphere/aurora/activity';
import { AuroraRenderer, type AuroraFrame } from '../../../atmosphere/aurora/renderer';
import { makeCamera, project, dirOf, type Camera } from '../../../atmosphere/aurora/camera';
import { CharacterFilter, ReplayClock } from '../../../atmosphere/aurora/pacing';
import { km, ovalRing, sunAltAz } from '../../../atmosphere/aurora/geo';
import { oklchToSrgb } from '../../../lib/ambient';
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
import { useRecords, INCLINATION, SKY, G_MAX, M0, M1, NIGHT_KEYS, dateOfG, endingStart, fromG, loopOf, signalOf, toG } from './_nights';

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
/** The ending's playback after the visitor lets go, replayed minutes per second. */
const PLAY_RATE = 1;
/** Farther than this (replayed minutes) and the sky dissolves and re-forms rather than running there. */
const JUMP = 75;
const FADE_OUT = 0.8;
const FADE_IN = 2.2;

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

  // --- canvases on the sky host: the light (WebGL2) and the land and stars (2D) ---
  const glCanvas = document.createElement('canvas');
  const landCanvas = document.createElement('canvas');
  for (const c of [glCanvas, landCanvas]) {
    c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    sky.appendChild(c);
  }
  const gl = AuroraRenderer.create(glCanvas);
  const perf = /[?&]auroraperf/.test(location.search);
  if (gl && perf) gl.timing = true;
  const land = landCanvas.getContext('2d');
  const dprOf = () => Math.min(2, window.devicePixelRatio || 1);
  let quality = 1;
  let slow = 0;
  let fast = 0;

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
  const geo = dial ? (JSON.parse(dial.dataset.geometry ?? '{}') as { W: number; R: number; CX: number; CY: number; LAT_EDGE: number; LON0: number; NW: number; GAP: number; M0: number; M1: number; nights: string[] }) : null;
  const dialOval = dial?.querySelector<SVGPathElement>('[data-dial-oval]');
  const dialFill = dial?.querySelector<SVGPathElement>('[data-dial-ovalfill]');
  const dialNow = dial?.querySelector<SVGGElement>('[data-dial-now]');
  const dialRead = dial?.querySelector<HTMLElement>('[data-dial-read]');
  const dialHit = dial?.querySelector<SVGPathElement>('[data-dial-ovalhit]');
  const rd = (k: string) => dialRead?.querySelector<HTMLElement>(`[data-r-${k}]`) ?? null;
  const rClock = rd('clock');
  const rDx = rd('dx');
  const rKp = rd('kp');
  const rOval = rd('oval');
  const proj = (lat: number, lon: number): [number, number] => {
    const r = ((90 - lat) / (90 - geo!.LAT_EDGE)) * geo!.R;
    const t = ((lon - geo!.LON0) * Math.PI) / 180;
    return [geo!.CX + r * Math.sin(t), geo!.CY + r * Math.cos(t)];
  };

  // --- the program: which minute the sky aims for ---
  const loop = loopOf();
  let loopG = debug && typeof debug === 'object' && 'loop' in debug ? loop.enter + debug.loop * RATE_QUIET : loop.enter;
  const scrub = { g: endingStart(), playing: true, dragging: false };
  type Mode = 'loop' | 'ending';
  let mode: Mode = 'loop';
  const clock = new ReplayClock();
  const chf = new CharacterFilter();
  /** the dissolve: 1 shown, falling to 0 before a jump, then rising again */
  let fadeK = 1;
  let fading: 'none' | 'out' | 'in' = 'none';
  let started = false;
  let lastNow = 0;
  const T0 = performance.now();

  // --- the scrubber ---
  const scrubEl = endBand?.querySelector<HTMLElement>('[data-scrub]') ?? null;
  const track = scrubEl?.querySelector<HTMLElement>('[data-scrub-track]') ?? null;
  const handle = scrubEl?.querySelector<HTMLElement>('[data-scrub-handle]') ?? null;
  const playBtn = scrubEl?.querySelector<HTMLButtonElement>('[data-scrub-play]') ?? null;
  const presetsEl = scrubEl?.querySelector<HTMLElement>('[data-scrub-presets]') ?? null;
  let stillDirty = true;
  const setPlaying = (on: boolean) => {
    scrub.playing = on;
    if (playBtn) {
      playBtn.setAttribute('aria-pressed', String(on));
      playBtn.setAttribute('aria-label', on ? 'Pause the replay' : 'Play the replay');
    }
  };
  const setScrub = (g: number) => {
    scrub.g = Math.min(G_MAX - 1, Math.max(0, g));
    stillDirty = true;
    showHandle();
  };
  const showHandle = () => {
    if (handle) handle.style.left = `${((scrub.g / G_MAX) * 100).toFixed(3)}%`;
    if (track) {
      track.setAttribute('aria-valuenow', String(Math.round(scrub.g)));
      track.setAttribute('aria-valuetext', readoutText(read(scrub.g)));
    }
  };
  const gAtX = (clientX: number) => {
    const r = track!.getBoundingClientRect();
    return (clamp01((clientX - r.left) / Math.max(1, r.width)) * G_MAX);
  };
  if (track) {
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      scrub.dragging = true;
      track.setPointerCapture(e.pointerId);
      setScrub(gAtX(e.clientX));
    });
    track.addEventListener('pointermove', (e) => {
      if (scrub.dragging) setScrub(gAtX(e.clientX));
    });
    const release = () => {
      if (!scrub.dragging) return;
      scrub.dragging = false;
      setPlaying(true);
    };
    track.addEventListener('pointerup', release);
    track.addEventListener('pointercancel', release);
    track.addEventListener('lostpointercapture', release);
    track.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 60 : 10;
      const step: Record<string, number> = { ArrowRight: big, ArrowUp: big, ArrowLeft: -big, ArrowDown: -big, PageUp: 60, PageDown: -60 };
      if (e.key in step) setScrub(scrub.g + step[e.key]);
      else if (e.key === 'Home') setScrub(0);
      else if (e.key === 'End') setScrub(G_MAX - 1);
      else if (e.key === ' ' || e.key === 'Enter') {
        setPlaying(!scrub.playing);
        e.preventDefault();
        return;
      } else return;
      e.preventDefault();
      setPlaying(false);
    });
  }
  playBtn?.addEventListener('click', () => setPlaying(!scrub.playing));
  scrubEl?.querySelectorAll<HTMLButtonElement>('[data-scrub-go]').forEach((b) =>
    b.addEventListener('click', () => {
      setScrub(Number(b.dataset.scrubGo));
    }),
  );

  // --- readouts ---
  const readoutText = (s: Sample) => `${dateOfG(s.g)} · ${clockCET(s.ms)} CET · ${fmtDx(s.dx)} · Kp ${kpAt(s.ms).thirds}`;
  const updateDial = (s: Sample) => {
    if (!dial || !geo) return;
    const k = kpAt(s.ms);
    const ring = ovalRing(s.ms, k.kp);
    const d = ring.map((p, i) => `${i ? 'L' : 'M'}${proj(p.lat, p.lon)[0].toFixed(1)} ${proj(p.lat, p.lon)[1].toFixed(1)}`).join('') + 'Z';
    dialOval?.setAttribute('d', d);
    dialHit?.setAttribute('d', d);
    const inner = ring.map((p, i) => `${i ? 'L' : 'M'}${proj(Math.min(89, p.lat + 5), p.lon)[0].toFixed(1)} ${proj(Math.min(89, p.lat + 5), p.lon)[1].toFixed(1)}`).join('') + 'Z';
    dialFill?.setAttribute('d', d + inner);
    const ni = geo.nights.indexOf(s.night);
    if (ni >= 0 && dialNow) {
      const x = ni * (geo.NW + geo.GAP) + ((Math.max(geo.M0, Math.min(geo.M1, s.m)) - geo.M0) / (geo.M1 - geo.M0)) * geo.NW;
      dialNow.style.transform = `translate(${x.toFixed(1)}px, 0px)`;
    }
    const edge = ring.reduce((best, p) => (km(VIEW.lat, VIEW.lon, p.lat, p.lon) < km(VIEW.lat, VIEW.lon, best.lat, best.lon) ? p : best), ring[0]);
    const inside = edge.lat < VIEW.lat;
    if (rClock) rClock.textContent = `${dateOfG(s.g)} · ${clockCET(s.ms)} CET`;
    if (rDx) rDx.textContent = fmtDx(s.dx).replace(/^ΔX /, '');
    if (rKp) rKp.textContent = k.thirds;
    if (rOval) rOval.textContent = `Abisko ${inside ? 'inside' : 'outside'} the oval`;
  };
  let lastKey = '';
  const updateReadouts = (s: Sample, force = false) => {
    const key = String(Math.round(s.g));
    if (key === lastKey && !force) return;
    lastKey = key;
    const text = readoutText(s);
    for (const b of bands) {
      const el = b.querySelector<HTMLElement>('[data-band-read]');
      if (el) el.textContent = text;
    }
    updateDial(s);
  };

  // --- the camera: one, held still ---
  const railWidth = (vw: number) => (vw >= RAIL_MIN_W ? (room.querySelector('.rail')?.getBoundingClientRect().width ?? 0) : 0);
  // ?skycam=yaw,pitch,hfov tries another view (debug)
  const sc = new URLSearchParams(location.search).get('skycam')?.split(',').map(Number);
  if (sc && sc.length === 3 && sc.every(Number.isFinite)) [SKY.yaw, SKY.pitch, SKY.hfov] = sc;
  const camFor = (vw: number, vh: number, railW: number, horizonY = vh * HORIZON, centreX = railW + (vw - railW) / 2, width = Math.max(320, vw - railW)): Camera =>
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

  /** Land and stars, on a 2D canvas in CSS px (its own dpr), through the same camera. */
  const drawLand = (ctx: CanvasRenderingContext2D, cam: Camera, s: Sample, sunAlt: number, landAlpha: number, ground: string, dpr: number, railW: number, starGain: number) => {
    const { vw, vh } = cam;
    const horizonY = cam.cy + cam.f * Math.tan((cam.pitch * Math.PI) / 180);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    const ppd = (cam.f * Math.PI) / 180;
    // Stars: the HYG catalogue for this minute at this viewpoint, above the skyline, coming out as the
    // sky darkens (the brightest first).
    const dep = -sunAlt;
    if (stars && dep > 4.5 && starGain > 0.01) {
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
    }
    if (landAlpha <= 0.01) return;
    const below = vh - horizonY + 10;
    const path = (far: boolean) => {
      ctx.beginPath();
      let started = false;
      let lastX = -1e9;
      for (let k = -88; k <= 88; k += 0.25) {
        const bb = SKY.yaw + k;
        const alt = Math.max(skyAlt(bb, far), -0.5);
        const p = project(cam, dirOf(alt, bb));
        if (!p) continue;
        if (p[0] < -40 || p[0] > vw + 40) {
          if (p[0] > vw + 40 && started) break;
          continue;
        }
        if (!started) {
          ctx.moveTo(p[0], horizonY + below);
          ctx.lineTo(p[0], p[1]);
          started = true;
        } else if (Math.abs(p[0] - lastX) > 0.4) ctx.lineTo(p[0], p[1]);
        lastX = p[0];
      }
      ctx.lineTo(lastX, horizonY + below);
      ctx.closePath();
    };
    ctx.globalAlpha = landAlpha;
    const fill = (top: number, color: string) => {
      const g = ctx.createLinearGradient(0, top, 0, vh);
      g.addColorStop(0, color);
      g.addColorStop(1, color);
      return g;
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
      ctx.fillStyle = fill(horizonY - 12 * ppd, ground);
      ctx.fillRect(0, horizonY - 14 * ppd, vw, vh);
      ctx.fillStyle = shade(far ? [0.45, 0.22, 0.12, 0.1] : [0.62, 0.4, 0.3, 0.3]);
      ctx.fillRect(0, horizonY - 14 * ppd, vw, vh);
      ctx.restore();
    }
    // Lapporten, named where it stands on the skyline
    const p = project(cam, dirOf(skyAlt(LAP.bearing_deg), LAP.bearing_deg));
    if (p && p[0] > railW + 20 && p[0] < vw - 40) {
      const [x, y] = p;
      ctx.strokeStyle = 'rgba(241,228,200,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x, y - 8);
      ctx.stroke();
      ctx.fillStyle = 'rgba(241,228,200,0.74)';
      ctx.font = '500 9.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '1.2px';
      ctx.fillText('LAPPORTEN', x, y - 27);
    }
    ctx.globalAlpha = 1;
  };

  // --- stills: under reduced motion, on phones, or with ?aurora=still ---
  const stillMode = (st: LayerState) => st.reducedMotion || st.vw < STILL_MAX_W || debug === 'still';
  let stillKey = '';
  const drawStill = (b: HTMLElement, g: number, st: LayerState) => {
    const c = b.querySelector<HTMLCanvasElement>('[data-band-still]');
    if (!c || !gl) return;
    const railW = railWidth(st.vw);
    const dpr = dprOf();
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
    gl.scale = dpr;
    gl.draw(frameFor(s, cam, { gain: 1, railW, geoT: 40, sky: 0.75, dusk: 0, duskRange: [-1e5, 1e5, 1], soft: 0, sunAlt: sun.alt, sunAz: sun.az, toGround: 0, lights: lit }));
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
    drawLand(tctx, cam, s, sun.alt, 1, 'rgb(6,12,11)', dpr, railW, 1);
    ctx.drawImage(tmp, colLeft * dpr, 0, r.width * dpr, c.height, 0, 0, c.width, c.height);
    const cap = caps.get(b);
    cap?.setAttribute('data-on', '');
    cap?.querySelector('[data-lead-live]')?.toggleAttribute('hidden', true);
    cap?.querySelector('[data-lead-still]')?.toggleAttribute('hidden', false);
    const el = b.querySelector<HTMLElement>('[data-band-read]');
    if (el) el.textContent = readoutText(s);
  };
  const drawStills = (st: LayerState) => {
    const key = `${st.vw}x${st.vh}|${!!stars}`;
    if (stillKey !== key) {
      stillKey = key;
      stillDirty = true;
      if (loopBand) {
        drawStill(loopBand, loop.enter, st);
      }
    }
    if (stillDirty && endBand) {
      stillDirty = false;
      drawStill(endBand, scrub.g, st);
      stillDial = '';
    }
    glCanvas.style.display = 'none';
    landCanvas.style.display = 'none';
    gl?.clear();
    if (playBtn) playBtn.hidden = true;
    if (presetsEl) presetsEl.hidden = false;
    // the dial follows whichever band is nearer
    const mid = st.scrollY + st.vh / 2;
    const dayMid = day ? day.getBoundingClientRect().top + st.scrollY + day.offsetHeight / 2 : Infinity;
    const want = mid < dayMid ? 'loop' : 'ending';
    if (want !== stillDial) {
      stillDial = want;
      updateDial(read(want === 'loop' ? loop.enter : scrub.g));
    }
  };
  let stillDial = '';
  let wasStill = false;

  let hidden = false;
  const cover = (el: Element | null | undefined, vh: number) => {
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / vh;
  };

  const frame = (st: LayerState) => {
    const dt = lastNow ? Math.min(0.25, Math.max(0, (st.now - lastNow) / 1000)) : 0;
    lastNow = st.now;
    if (stillMode(st)) {
      loadStars();
      wasStill = true;
      drawStills(st);
      return;
    }
    if (wasStill) {
      wasStill = false;
      glCanvas.style.display = '';
      landCanvas.style.display = '';
      if (playBtn) playBtn.hidden = false;
      if (presetsEl) presetsEl.hidden = true;
      for (const b of bands) {
        const c = b.querySelector<HTMLCanvasElement>('[data-band-still]');
        if (c) c.style.display = 'none';
        caps.get(b)?.querySelector('[data-lead-live]')?.toggleAttribute('hidden', false);
        caps.get(b)?.querySelector('[data-lead-still]')?.toggleAttribute('hidden', true);
      }
    }
    const { vw, vh } = st;
    const night = 1 - st.ground.t;

    // --- where we are: the sky as the subject, or a light behind the photographs ---
    const ownL = smooth(0.55, 0.97, cover(loopBand, vh));
    const ownE = smooth(0.55, 0.97, cover(endBand, vh));
    const gr = duskGap?.getBoundingClientRect();
    const er = endBand?.getBoundingClientRect();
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
    const opR = opener?.getBoundingClientRect();
    const opQ = opR ? clamp01((opR.bottom - vh * 0.1) / (vh * 0.45)) : 0;
    const quiet = 1 - opQ * opQ * (3 - 2 * opQ);
    // behind the story's text, quieter; behind the colophon, low
    const sr = story?.getBoundingClientRect();
    const storyK = sr ? smooth(0, 0.3, Math.max(0, Math.min(sr.bottom, vh * 0.9) - Math.max(sr.top, vh * 0.1)) / vh) : 0;
    const colK = smooth(0.1, 0.6, cover(colophon, vh));
    const behind = lerp(lerp(FAINT, STORY_GAIN, storyK), COLOPHON_GAIN, colK);
    const full = Math.max(ownL, ownE, inDusk ? 1 : 0);
    // the skyline comes into the dusk only once the dusk sky covers its line, and as the twilight deepens
    const duskLand = gr ? smooth(0, vh * 0.25, vh * HORIZON - gr.top) * smooth(0.18, 0.55, gp) : 0;
    const own = Math.max(ownL, ownE, duskCov * duskLand * (1 - colK));

    // --- the program ---
    const mid = st.scrollY + vh / 2;
    const dr = day?.getBoundingClientRect();
    const dayMid = dr ? dr.top + st.scrollY + dr.height / 2 : Infinity;
    const want: Mode = mid < dayMid ? 'loop' : 'ending';
    const pinned = debug && typeof debug === 'object' && 'g' in debug ? debug.g : null;
    // the loop runs while the aurora section is near; the ending plays while it is shown
    const lr = lights?.getBoundingClientRect();
    const loopNear = !!lr && lr.top < vh * 2 && lr.bottom > -vh;
    if (pinned === null) {
      if (want === 'loop' && loopNear) {
        const a = at(signalOf(fromG(loopG).night).activity, fromG(loopG).m);
        loopG += dt * lerp(RATE_QUIET, RATE_ACTIVE, smooth(0.08, 0.4, a));
        if (loopG > loop.to) loopG = loop.from;
      }
      if (want === 'ending' && scrub.playing && !scrub.dragging && duskOn > 0) {
        scrub.g += dt * PLAY_RATE;
        if (scrub.g >= G_MAX - 1) scrub.g = 0;
        showHandle();
      }
    }
    const target = pinned ?? (want === 'loop' ? loopG : scrub.g);
    // the light on screen before the dissolve: a jump while nothing shows needs no dissolve
    const shownGain = quiet * darkK * Math.max(lerp(behind, 1, full), 0);
    if (!started || pinned !== null) {
      clock.set(target);
      started = true;
      fadeK = 1;
      fading = 'none';
    } else if (fading !== 'out' && Math.abs(target - clock.m) > JUMP) {
      if (shownGain < 0.02 || want !== mode) {
        clock.set(target);
      } else fading = 'out';
    }
    mode = want;
    if (fading === 'out') {
      fadeK -= dt / FADE_OUT;
      if (fadeK <= 0) {
        fadeK = 0;
        clock.set(target);
        fading = 'in';
      }
    } else if (fading === 'in') {
      fadeK += dt / FADE_IN;
      if (fadeK >= 1) {
        fadeK = 1;
        fading = 'none';
      }
    }
    const g = fading === 'out' ? clock.m : clock.step(target, dt);
    const s = read(g);
    const sun = sunAltAz(s.ms, VIEW.lat, VIEW.lon);
    // the dusk passage: the sun's depression from the scroll, from the day page through a long twilight
    // (the blue and the violet held) to the night at the minute the ending opens on
    let dep = -sun.alt;
    if (inDusk || (gp > 0 && gp < 1)) {
      const p = gp;
      const d = p < 0.28 ? lerp(-1, 3, smooth(0, 0.28, p)) : p < 0.82 ? lerp(3, 9.5, (p - 0.28) / 0.54) : lerp(9.5, Math.max(12, dep), smooth(0.82, 1, p));
      dep = d;
    }
    chf.step({ intensity: s.intensity, restless: s.restless, activity: s.activity, dark: smooth(12, 18, dep) }, dt, false);
    const lit = shapeLights(chf.lightsFor(SKY.curtains.map((c) => c.thr), dt, false), chf.c.act);

    const gain = shownGain * fadeK;
    if (gain < 0.01 && duskCov < 0.01 && own < 0.01) {
      if (!hidden) {
        gl?.clear();
        land?.clearRect(0, 0, landCanvas.width, landCanvas.height);
        hidden = true;
        glCanvas.style.visibility = 'hidden';
        landCanvas.style.visibility = 'hidden';
      }
      for (const [, cap] of caps) cap?.removeAttribute('data-on');
      updateReadouts(s);
      return;
    }
    if (hidden) {
      hidden = false;
      glCanvas.style.visibility = '';
      landCanvas.style.visibility = '';
    }
    loadStars();
    // the captions show while their band fills the screen
    if (loopBand) caps.get(loopBand)?.toggleAttribute('data-on', ownL > 0.6);
    if (endBand) caps.get(endBand)?.toggleAttribute('data-on', ownE > 0.6);

    // hover: a night photograph under the pointer or focused brightens the curtains around it
    const a = st.active;
    const hv = a && a.hovered && (a.section === 'lights' || a.section === 'opener') ? 1 : 0;
    if (a && hv) hoverRect = { x: a.rect.left + a.rect.width / 2, y: a.rect.top + a.rect.height / 2, r: Math.max(a.rect.width, a.rect.height) * 0.8 };
    hover += (hv - hover) * (1 - Math.exp(-dt / 0.6));
    const px = st.pointer && hv && hoverRect ? (st.pointer.x - hoverRect.x) / vw : 0;
    leanX += (px * 70 * hover - leanX) * (1 - Math.exp(-dt / 0.8));
    const railW = railWidth(vw);
    const cam = camFor(vw, vh, railW);
    const geoT = (st.now - T0) / 1000 + 37;
    // the sky's own colour above the skyline in the bands; over the whole region in the dusk and ending
    const skyCov = 0.75 * Math.max(ownL, ownE) * Math.max(night, duskCov);
    if (gl) {
      if (dt > 0.024) slow++;
      else if (dt > 0 && dt < 0.0175) fast++;
      if (slow > 40) {
        quality = Math.max(1 / dprOf() - 1e-6, quality * 0.8, 0.5);
        slow = 0;
        fast = 0;
      } else if (fast > 240 && quality < 1) {
        quality = Math.min(1, quality * 1.15);
        fast = 0;
        slow = 0;
      }
      gl.scale = Math.max(1, dprOf() * quality);
      gl.draw(
        frameFor(s, cam, {
          gain,
          railW,
          geoT,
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
        w.__auroraState = { scale: gl.scale, mode, phase: st.ground.phase, gap: st.ground.gap, groundL, duskCov, gain, dep, g: clock.m, target, fadeK, ch: chf.c, ownL, ownE, own };
      }
    }
    if (land) {
      const dpr = dprOf();
      const w = Math.round(vw * dpr);
      const h = Math.round(vh * dpr);
      if (landCanvas.width !== w || landCanvas.height !== h) {
        landCanvas.width = w;
        landCanvas.height = h;
      }
      const starGain = Math.min(1, Math.max(gain * 1.6, duskCov)) * fadeK;
      drawLand(land, cam, s, -dep, own * Math.max(night, duskCov), st.ground.css || '#0b1210', dpr, railW, starGain);
    }
    updateReadouts(s);
  };

  frame(first);
  return frame;
}

let frameFn: ((st: LayerState) => void) | null = null;
registerRoomLayer('abisko', {
  animate: true,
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
