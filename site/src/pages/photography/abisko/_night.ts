// The Abisko room's night layer (registered on the room's layer hook, components/room/layers.ts):
// the aurora replayed from the Abisko magnetometer, drawn on the fixed sky host behind the page over
// the skyline computed from the DEM, with real stars for the replayed minute; the dusk passage from
// the day back to night; the captions' clock and readings; the polar dial and trace in the rail; and
// the night hover.
//
// Which minute plays: the viewport's middle line is mapped onto the night's clock, piecewise linearly
// between anchors in the page (night one: the section's top is 18:00, the headlamp photographs the
// minute the phone took them, the sky band holds the night's most active minute while it crosses the screen, the section's end 03:00;
// night two: the dusk gap's top is 18:00, its foot the most active minute of the dark evening (20:30 to 21:45), the last
// photographs the night's most active minute, the section's end 04:00). That is only the target:
// the minute on screen follows it calmly (pacing.ts), and the record sets the aurora's character at
// that minute, never where its curtains stand. The anchors are places in the scroll, not claims
// about when any aurora photograph was taken (only the headlamp frames carry a real time).
//
// Debug: ?aurora=20T21:14 (day of month, CET clock) holds every band at that minute of that night's
// record; ?aurora=still draws the reduced-motion end state.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { at, cetOnNight, clockCET, type NightSignal } from '../../../atmosphere/aurora/activity';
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
import type { MagRecord } from '../../../atmosphere/aurora/activity';
import { useRecords, NIGHTS, RECORDS, INCLINATION, eveningMinute, minuteOf, peakMinute, signalOf, type NightConfig, type NightId } from './_nights';
import { PHOTO } from './_room';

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
const STICK = 0.45; // the horizon holds at this share of the viewport once the band has gone up
const FAINT = 0.42; // the light's gain behind the content, where no band is open
const END_HORIZON = 0.84; // night two's ending: the horizon near the foot of the screen
const END_GAIN = 0.8; // and the light there, behind the last pair
const END_PITCH = 8; // and the camera looks a little further up there, towards the corona

interface View {
  id: string;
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
let VIEWS = new Map<string, View>();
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
  VIEWS = new Map(sky.viewpoints.map((v) => [v.id, { id: v.id, lat: v.lat, lon: v.lon, alt: v.alt, far: v.far, step: sky.step_deg }]));
  LAP = sky.viewpoints.find((v) => v.id === 'abisko')!.landmarks.find((l) => l.qid === 'Q734943')!;
  kp = k;
  useRecords({ '2025-03-20': m20, '2025-03-21': m21, '2025-03-22': m22, '2025-03-23': m23 });
}

function skyAlt(v: View, b: number, far = false): number {
  const arr = far ? v.far : v.alt;
  const n = arr.length;
  const i = ((((b % 360) + 360) % 360) / v.step) % n;
  const i0 = Math.floor(i);
  const i1 = (i0 + 1) % n;
  return (arr[i0] + (arr[i1] - arr[i0]) * (i - i0)) / 100;
}

function kpAt(ms: number): { kp: number; thirds: string } {
  let best = kp.series[0];
  for (const s of kp.series) if (Date.parse(s.start_utc) <= ms) best = s;
  return { kp: best.kp, thirds: best.kp_thirds };
}

const fmtDx = (dx: number) => `ΔX ${dx > 0.5 ? '+' : dx < -0.5 ? '−' : ''}${Math.abs(Math.round(dx))} nT`;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Anchor {
  y: number;
  m: number;
}

interface Band {
  id: NightId;
  el: HTMLElement;
  cfg: NightConfig;
  sig: NightSignal;
  view: View;
  clock: HTMLElement | null;
  dx: HTMLElement | null;
  kp: HTMLElement | null;
  still: HTMLCanvasElement | null;
  anchors: Anchor[];
  peak: number;
}

function parseDebug(): { night: string; ms: number } | 'still' | null {
  const q = new URLSearchParams(location.search).get('aurora');
  if (!q) return null;
  if (q === 'still') return 'still';
  const m = /^(\d{1,2})T(\d{2}):(\d{2})$/.exec(q);
  if (!m) return null;
  const day = Number(m[1]);
  const h = Number(m[2]);
  const nightDay = h < 12 ? day - 1 : day;
  const night = `2025-03-${String(nightDay).padStart(2, '0')}`;
  if (!RECORDS[night]) return null;
  return { night, ms: cetOnNight(night, `${m[2]}:${m[3]}`) };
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

function mountNight(hosts: LayerHosts, first: LayerState) {
  const debug = parseDebug();
  const palette = readPalette();
  const room = hosts.room;
  const sky = hosts.sky;
  const bands: Band[] = [...room.querySelectorAll<HTMLElement>('[data-sky-band]')].map((el) => {
    const id = el.dataset.skyBand as NightId;
    const cfg = NIGHTS[id];
    return {
      id,
      el,
      cfg,
      sig: signalOf(cfg.record),
      view: VIEWS.get(cfg.viewpoint)!,
      clock: el.querySelector<HTMLElement>('[data-band-clock]'),
      dx: el.querySelector<HTMLElement>('[data-band-dx]'),
      kp: el.querySelector<HTMLElement>('[data-band-kp]'),
      still: el.querySelector<HTMLCanvasElement>('[data-band-still]'),
      anchors: [],
      peak: peakMinute(cfg),
    };
  });
  if (!sky || !bands.length) return null;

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
  // the light's resolution: device pixels, lowered (never below CSS pixels) if frames run long
  let quality = 1;
  let slow = 0;
  let fast = 0;

  // --- stars: HYG to magnitude 4.6, fetched after first paint, only once a band is near ---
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

  // --- anchors: where in the page each night's clock reads what ---
  // Document positions from the layout (offsetTop), not the screen: a photograph still sliding in
  // (its arrival transform) must not move the anchors.
  const docY = (el: Element | null | undefined, where: 'top' | 'mid' | 'bottom') => {
    if (!(el instanceof HTMLElement)) return null;
    let top = 0;
    for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop;
    const h = el.offsetHeight;
    return where === 'top' ? top : where === 'bottom' ? top + h : top + h / 2;
  };
  const measure = () => {
    for (const b of bands) {
      const cfg = b.cfg;
      const m = (hhmm: string) => minuteOf(cfg, hhmm);
      const a: (Anchor | null)[] = [];
      if (b.id === 'night-one') {
        const sec = room.querySelector('#night-one');
        const lamp = room.querySelector(`[data-visit] [data-photo="${PHOTO.headlamps}"]`);
        const lampMs = Number((document.querySelector('[data-abisko-times]') as HTMLElement | null)?.dataset.headlamps ?? NaN);
        const lampM = Number.isFinite(lampMs) ? (lampMs - b.sig.start) / 60000 : m('20:35');
        a.push({ y: docY(sec, 'top')!, m: m(cfg.from) });
        const ly = docY(lamp, 'mid');
        if (ly !== null) a.push({ y: ly, m: lampM });
        // the open sky holds the night's height while it crosses the middle of the screen
        a.push({ y: docY(b.el, 'top')!, m: b.peak - 4 });
        a.push({ y: docY(b.el, 'bottom')!, m: b.peak + 6 });
        a.push({ y: docY(sec, 'bottom')!, m: m(cfg.to) });
      } else {
        const gap = b.el.closest('[data-ground-gap]') ?? b.el;
        const sec = room.querySelector('#night-two');
        const cabin = room.querySelector(`[data-visit] [data-photo="${PHOTO.cabinAurora}"]`);
        const evening = eveningMinute(cfg);
        a.push({ y: docY(gap, 'top')!, m: m(cfg.from) });
        a.push({ y: docY(b.el, 'bottom')!, m: evening });
        const cy = docY(cabin, 'mid');
        if (cy !== null) a.push({ y: cy, m: b.peak });
        a.push({ y: docY(sec, 'bottom')!, m: m(cfg.to) });
      }
      b.anchors = (a.filter(Boolean) as Anchor[]).sort((p, q) => p.y - q.y);
      for (let i = 1; i < b.anchors.length; i++) b.anchors[i].m = Math.max(b.anchors[i].m, b.anchors[i - 1].m);
    }
  };
  const minuteAtY = (b: Band, y: number): number => {
    const a = b.anchors;
    if (!a.length) return b.peak;
    if (y <= a[0].y) return a[0].m;
    for (let i = 1; i < a.length; i++) if (y <= a[i].y) return a[i - 1].m + ((a[i].m - a[i - 1].m) * (y - a[i - 1].y)) / Math.max(1, a[i].y - a[i - 1].y);
    return a[a.length - 1].m;
  };

  let lastW = 0;
  let lastH = 0;
  let hover = 0;
  let hoverRect: { x: number; y: number; r: number } | null = null;
  let leanX = 0;
  let lastMinuteKey = '';
  let stillDrawn = '';
  let stillDial = '';
  // pacing: one clock and one character for the night that is playing
  const clock = new ReplayClock();
  const sunClock = { m: NaN };
  const chf = new CharacterFilter();
  let playing: NightId | null = null;
  let lastNow = 0;
  const T0 = performance.now();

  const stillMode = (st: LayerState) => st.reducedMotion || st.vw < STILL_MAX_W || debug === 'still';

  /** The band whose night is playing at this scroll. */
  const pick = (st: LayerState) => {
    const mid = st.scrollY + st.vh / 2;
    const day = room.querySelector<HTMLElement>('#day');
    const dayTop = docY(day, 'top') ?? Infinity;
    const dayBottom = docY(day, 'bottom') ?? Infinity;
    const b = mid < (dayTop + dayBottom) / 2 ? bands.find((x) => x.id === 'night-one') : bands.find((x) => x.id === 'night-two');
    return b ?? bands[0];
  };

  interface Sample {
    sig: NightSignal;
    m: number;
    ms: number;
    sunMs: number;
    intensity: number;
    restless: number;
    activity: number;
    dx: number;
  }
  const read = (sig: NightSignal, m: number, sunM = m): Sample => ({
    sig,
    m,
    ms: sig.start + m * 60000,
    sunMs: sig.start + sunM * 60000,
    intensity: at(sig.intensity, m),
    restless: at(sig.restless, m),
    activity: at(sig.activity, m),
    dx: at(sig.dx, m),
  });

  const camFor = (b: Band, vw: number, vh: number, railW: number, horizonY: number, pitchAdd = 0): Camera =>
    makeCamera({ vw, vh, centreX: railW + (vw - railW) / 2, width: Math.max(320, vw - railW), hfov: b.cfg.hfov, horizonY, yaw: b.cfg.yaw, pitch: b.cfg.pitch + pitchAdd });

  let groundRgb: [number, number, number] = [0, 0, 0];
  let toGround = 0;
  const frameFor = (b: Band, s: Sample, cam: Camera, gain: number, railW: number, geoT: number, sky: number, dusk: number, soft: number): AuroraFrame => {
    const sun = sunAltAz(s.sunMs, b.view.lat, b.view.lon);
    return {
      cam,
      magNorth: s.sig.declination ?? 10.5,
      incl: INCLINATION,
      curtains: b.cfg.curtains,
      lights: chf.lightsFor(
        b.cfg.curtains.map((c) => c.thr),
        0,
      ),
      ch: chf.c,
      geoT,
      rayT: chf.rayT,
      gain,
      sunAlt: sun.alt,
      sunAz: sun.az,
      railW,
      hover: hoverRect ? [hoverRect.x, hoverRect.y, hoverRect.r, hover] : [0, 0, 1, 0],
      leanX,
      sky,
      dusk,
      soft,
      ground: groundRgb,
      toGround,
      ...palette,
    };
  };

  /** Land and stars, on a 2D canvas in CSS px (its own dpr), through the same camera. */
  const drawLand = (ctx: CanvasRenderingContext2D, b: Band, cam: Camera, s: Sample, sunAlt: number, landAlpha: number, ground: string, dpr: number, railW: number, starGain: number) => {
    const { vw, vh } = cam;
    const horizonY = cam.cy + cam.f * Math.tan((cam.pitch * Math.PI) / 180);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    if (horizonY < -40 || horizonY > vh + 400) return;
    const ppd = (cam.f * Math.PI) / 180;
    // Stars: the HYG catalogue for this minute at this viewpoint, above the skyline, coming out as the
    // sky darkens (the brightest first).
    const dep = -sunAlt;
    if (stars && dep > 4.5 && starGain > 0.01) {
      const H = horizonMatrix(julianDate(s.ms), b.view.lat, b.view.lon);
      const lim = 1.0 + Math.min(1, (dep - 4.5) / 9) * 3.6; // limiting magnitude rising with the dusk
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
        if (alt < skyAlt(b.view, az) + 0.2) continue;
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
    // The skyline, through the camera: far ridges first, paler; then the full skyline over them.
    const path = (far: boolean) => {
      ctx.beginPath();
      let started = false;
      let lastX = -1e9;
      for (let k = -88; k <= 88; k += 0.25) {
        const bb = b.cfg.yaw + k;
        const alt = Math.max(skyAlt(b.view, bb, far), -0.5);
        const p = project(cam, dirOf(alt, bb));
        if (!p) continue;
        if (p[0] < -40 || p[0] > vw + 40) {
          if (p[0] > vw + 40 && started) break;
          continue;
        }
        if (!started) {
          ctx.moveTo(p[0], horizonY + 160);
          ctx.lineTo(p[0], p[1]);
          started = true;
        } else if (Math.abs(p[0] - lastX) > 0.4) ctx.lineTo(p[0], p[1]);
        lastX = p[0];
      }
      ctx.lineTo(lastX, horizonY + 160);
      ctx.closePath();
    };
    ctx.globalAlpha = landAlpha;
    const fade = (top: number, color: string) => {
      const g = ctx.createLinearGradient(0, top, 0, horizonY + 60);
      g.addColorStop(0, color);
      g.addColorStop(Math.max(0.01, Math.min(0.99, (horizonY - top) / (horizonY + 60 - top))), color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      return g;
    };
    const shade = (alpha: number[]) => {
      const dk = ctx.createLinearGradient(0, horizonY - 9 * ppd, 0, horizonY + 150);
      const k0 = (9 * ppd) / (9 * ppd + 150);
      dk.addColorStop(0, `rgba(0,4,6,${alpha[0]})`);
      dk.addColorStop(k0, `rgba(0,4,6,${alpha[1]})`);
      dk.addColorStop(k0 + (1 - k0) * 0.4, `rgba(0,4,6,${alpha[2]})`);
      dk.addColorStop(k0 + (1 - k0) * 0.75, `rgba(0,4,6,${alpha[3]})`);
      dk.addColorStop(1, 'rgba(0,4,6,0)');
      return dk;
    };
    path(true);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = fade(horizonY - 12 * ppd, ground);
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    ctx.fillStyle = shade([0.45, 0.22, 0.07, 0.02]);
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    ctx.restore();
    path(false);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = fade(horizonY - 12 * ppd, ground);
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    ctx.fillStyle = shade([0.62, 0.36, 0.14, 0.04]);
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    ctx.restore();
    // Lapporten, named where it stands on the skyline
    if (b.cfg.showLapporten) {
      const p = project(cam, dirOf(skyAlt(b.view, LAP.bearing_deg), LAP.bearing_deg));
      if (p && p[0] > railW + 20 && p[0] < vw - 40) {
        const [x, y] = p;
        ctx.strokeStyle = 'rgba(241,228,200,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y - 22);
        ctx.lineTo(x, y - 8);
        ctx.stroke();
        ctx.fillStyle = 'rgba(241,228,200,0.78)';
        ctx.font = '500 9.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '1.2px';
        ctx.fillText('LAPPORTEN', x, y - 27);
      }
    }
    ctx.globalAlpha = 1;
  };

  const setCaption = (x: Band, s: Sample) => {
    const k = kpAt(s.ms);
    if (x.clock) x.clock.textContent = `${clockCET(s.ms)} CET`;
    if (x.dx) x.dx.textContent = fmtDx(s.dx);
    if (x.kp) x.kp.textContent = `Kp ${k.thirds}`;
  };
  const updateCaption = (b: Band, s: Sample) => {
    const key = `${b.id}|${Math.round(s.m)}`;
    if (key === lastMinuteKey) return;
    lastMinuteKey = key;
    for (const x of bands) {
      if (x !== b && !(debug && debug !== 'still')) continue;
      setCaption(x, s);
    }
    updateDial(s);
  };

  const updateDial = (s: Sample) => {
    if (!dial || !geo) return;
    const k = kpAt(s.ms);
    const ring = ovalRing(s.ms, k.kp);
    const d = ring.map((p, i) => `${i ? 'L' : 'M'}${proj(p.lat, p.lon)[0].toFixed(1)} ${proj(p.lat, p.lon)[1].toFixed(1)}`).join('') + 'Z';
    dialOval?.setAttribute('d', d);
    dialHit?.setAttribute('d', d);
    // the oval's band: from the edge five degrees poleward
    const inner = ring.map((p, i) => `${i ? 'L' : 'M'}${proj(Math.min(89, p.lat + 5), p.lon)[0].toFixed(1)} ${proj(Math.min(89, p.lat + 5), p.lon)[1].toFixed(1)}`).join('') + 'Z';
    dialFill?.setAttribute('d', d + inner);
    const ni = geo.nights.indexOf(s.sig.night);
    if (ni >= 0 && dialNow) {
      const x = ni * (geo.NW + geo.GAP) + ((Math.max(geo.M0, Math.min(geo.M1, s.m)) - geo.M0) / (geo.M1 - geo.M0)) * geo.NW;
      dialNow.style.transform = `translate(${x.toFixed(1)}px, 0px)`;
    }
    const abisko = VIEWS.get('abisko')!;
    const edge = ring.reduce((best, p) => (km(abisko.lat, abisko.lon, p.lat, p.lon) < km(abisko.lat, abisko.lon, best.lat, best.lon) ? p : best), ring[0]);
    const inside = edge.lat < abisko.lat;
    if (rClock) rClock.textContent = `${clockCET(s.ms)} CET`;
    if (rDx) rDx.textContent = fmtDx(s.dx).replace(/^ΔX /, '');
    if (rKp) rKp.textContent = k.thirds;
    if (rOval) rOval.textContent = `Abisko ${inside ? 'inside' : 'outside'} the oval`;
  };

  // Under reduced motion, on phones, or with ?aurora=still: one frame per band, drawn into the band.
  const drawStills = (st: LayerState) => {
    const key = `${st.vw}x${st.vh}|${!!stars}`;
    if (stillDrawn === key) return;
    stillDrawn = key;
    glCanvas.style.display = 'none';
    landCanvas.style.display = 'none';
    if (!gl) return;
    const railW = st.vw >= RAIL_MIN_W ? (room.querySelector('.rail')?.getBoundingClientRect().width ?? 0) : 0;
    const dpr = dprOf();
    for (const b of bands) {
      const c = b.still;
      if (!c) continue;
      const r = b.el.getBoundingClientRect();
      const colLeft = r.left;
      const w = Math.round(r.width + colLeft);
      const BELOW = 150; // the land fades out under the band, into the page
      const hb = Math.round(r.height);
      const h = hb + BELOW;
      const s = read(b.sig, b.peak);
      chf.step({ intensity: s.intensity, restless: s.restless, activity: s.activity, dark: 1 }, 0, true);
      chf.lightsFor(
        b.cfg.curtains.map((x) => x.thr),
        0,
        true,
      );
      const cam = makeCamera({ vw: w, vh: h, centreX: colLeft + r.width / 2, width: r.width, hfov: b.cfg.hfov, horizonY: hb, yaw: b.cfg.yaw, pitch: b.cfg.pitch });
      gl.scale = dpr;
      gl.draw(frameFor(b, s, cam, 1, railW, 40, 0.75, 0, 0));
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(h * dpr);
      c.style.display = 'block';
      const ctx = c.getContext('2d');
      if (!ctx) continue;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(glCanvas, (colLeft / w) * glCanvas.width, 0, (r.width / w) * glCanvas.width, glCanvas.height, 0, 0, c.width, c.height);
      const tmp = document.createElement('canvas');
      tmp.width = Math.round(w * dpr);
      tmp.height = c.height;
      const tctx = tmp.getContext('2d')!;
      drawLand(tctx, b, cam, s, sunAltAz(s.ms, b.view.lat, b.view.lon).alt, 1, 'rgba(0,0,0,0)', dpr, railW, 1);
      ctx.drawImage(tmp, colLeft * dpr, 0, r.width * dpr, c.height, 0, 0, c.width, c.height);
      setCaption(b, s);
      b.el.querySelector<HTMLElement>('[data-lead-live]')?.toggleAttribute('hidden', true);
      b.el.querySelector<HTMLElement>('[data-lead-still]')?.toggleAttribute('hidden', false);
    }
    gl.clear();
    stillDial = '';
  };

  let hidden = false;
  const opener = room.querySelector<HTMLElement>('#opener');
  const night2 = room.querySelector<HTMLElement>('#night-two');
  const frame = (st: LayerState) => {
    if (st.vw !== lastW || st.vh !== lastH) {
      lastW = st.vw;
      lastH = st.vh;
      measure();
      stillDrawn = '';
    }
    const dt = lastNow ? Math.min(0.25, Math.max(0, (st.now - lastNow) / 1000)) : 0;
    lastNow = st.now;
    if (stillMode(st)) {
      loadStars();
      drawStills(st);
      const pb = pick(st);
      if (pb.id !== stillDial) {
        stillDial = pb.id;
        updateDial(read(pb.sig, pb.peak));
      }
      return;
    }
    if (glCanvas.style.display === 'none') {
      glCanvas.style.display = '';
      landCanvas.style.display = '';
      for (const b of bands) {
        if (b.still) b.still.style.display = 'none';
        b.el.querySelector<HTMLElement>('[data-lead-live]')?.toggleAttribute('hidden', false);
        b.el.querySelector<HTMLElement>('[data-lead-still]')?.toggleAttribute('hidden', true);
      }
    }
    const b = pick(st);
    const night = 1 - st.ground.t;
    // the band's horizon on screen
    const br = b.el.getBoundingClientRect();
    const bandBottom = br.bottom;
    let horizonY = Math.min(st.vh, Math.max(bandBottom, st.vh * STICK));
    // the ending: once night two's band has gone up, the horizon eases down towards the foot of the
    // screen and the camera looks further up, so the storm stands overhead behind the last photographs
    let endK = 0;
    if (b.id === 'night-two') {
      const k = Math.min(1, Math.max(0, (st.vh * STICK - bandBottom) / (st.vh * 0.8)));
      endK = k * k * (3 - 2 * k);
      horizonY += (st.vh * END_HORIZON - horizonY) * endK;
    }
    const own = 1 - Math.min(1, Math.abs(bandBottom - horizonY) / (st.vh * 0.18));
    const open = Math.max(0, Math.min(br.bottom, st.vh) - Math.max(br.top, 0)) / st.vh;
    if (open > 0 || Math.abs(br.top) < st.vh * 2) loadStars();
    // the dusk passage: across the gap before night two the sky's own colour covers the screen, from
    // the white page through the real twilight to night
    const inDusk = b.id === 'night-two' && st.ground.phase === 'blue-hour' && st.ground.gap !== null;
    const gp = inDusk ? st.ground.gap! : st.ground.phase === 'night' && b.id === 'night-two' && bandBottom > 0 ? 1 : 0;
    const dusk = inDusk ? smooth(0.0, 0.45, gp) * (1 - smooth(0.82, 1.0, gp) * 0.3) : 0;
    // never bright over a light ground: the light is tied to how dark the page is (or to the dusk sky
    // covering it) as well as to the sun's depression (the shader)
    const groundL = st.ground.bg?.l ?? 0;
    // while the page still carries the day's dark inks (its ground lighter than about 0.62), the dusk sky
    // stays near the ground's own lightness, so the text over it stays legible; past that it is the sky's
    if (st.ground.bg) {
      const c = oklchToSrgb(st.ground.bg);
      groundRgb = [c[0], c[1], c[2]];
    }
    toGround = inDusk ? smooth(0.56, 0.72, groundL) * 0.85 : 0;
    const darkK0 = Math.min(1, Math.max(0, (0.44 - groundL) / 0.24));
    const darkK = Math.max(darkK0 * darkK0 * (3 - 2 * darkK0) * night, dusk);
    // the opener stands alone: the strip under it stays quiet until it has mostly scrolled away
    const opR = opener?.getBoundingClientRect();
    const opQ = opR ? Math.min(1, Math.max(0, (opR.bottom - st.vh * 0.1) / (st.vh * 0.45))) : 0;
    // and the colophon after the ending is text to read: the light behind it settles low
    const n2R = b.id === 'night-two' ? night2?.getBoundingClientRect() : null;
    const past = n2R ? Math.min(1, Math.max(0, (st.vh * 0.6 - n2R.bottom) / (st.vh * 0.5))) : 0;
    const quiet = (1 - opQ * opQ * (3 - 2 * opQ)) * (1 - 0.7 * past * past * (3 - 2 * past));
    const openK = Math.min(1, open / 0.35);
    const gain = quiet * darkK * (FAINT + (END_GAIN - FAINT) * endK + (1 - FAINT - (END_GAIN - FAINT) * endK) * openK);

    // the clock: scroll sets the target, the minute on screen follows calmly
    let sig = b.sig;
    let target: number;
    const pinned = debug && debug !== 'still';
    if (pinned) {
      sig = signalOf(debug.night);
      target = (debug.ms - sig.start) / 60000;
    } else target = minuteAtY(b, st.scrollY + st.vh / 2);
    let jump = false;
    if (playing !== b.id || pinned) {
      playing = b.id;
      clock.set(target);
      sunClock.m = target;
      jump = true;
    }
    const m = clock.step(target, dt);
    // the twilight follows the scroll more closely (it is a colour, not a structure)
    sunClock.m += (target - sunClock.m) * (1 - Math.exp(-dt / 0.15));
    const s = read(sig, m, sunClock.m);
    const sun = sunAltAz(s.sunMs, b.view.lat, b.view.lon);
    const dep = -sun.alt;
    chf.step({ intensity: s.intensity, restless: s.restless, activity: s.activity, dark: smooth(12, 18, dep) }, dt, jump);
    chf.lightsFor(
      b.cfg.curtains.map((c) => c.thr),
      dt,
      jump,
    );

    if (gain < 0.01 && dusk < 0.01) {
      if (!hidden) {
        gl?.clear();
        land?.clearRect(0, 0, landCanvas.width, landCanvas.height);
        hidden = true;
        glCanvas.style.visibility = 'hidden';
        landCanvas.style.visibility = 'hidden';
      }
      return;
    }
    if (hidden) {
      hidden = false;
      glCanvas.style.visibility = '';
      landCanvas.style.visibility = '';
    }
    // hover: a night photograph under the pointer or focused brightens the curtains around it, and
    // the rays lean a little towards the pointer
    const a = st.active;
    const want = a && a.hovered && (a.section === 'night-one' || a.section === 'night-two' || a.section === 'opener') ? 1 : 0;
    if (a && want) hoverRect = { x: a.rect.left + a.rect.width / 2, y: a.rect.top + a.rect.height / 2, r: Math.max(a.rect.width, a.rect.height) * 0.8 };
    hover += (want - hover) * (1 - Math.exp(-dt / 0.6));
    const px = st.pointer && want && hoverRect ? (st.pointer.x - hoverRect.x) / st.vw : 0;
    leanX += (px * 70 * hover - leanX) * (1 - Math.exp(-dt / 0.8));
    const railW = st.vw >= RAIL_MIN_W ? (room.querySelector('.rail')?.getBoundingClientRect().width ?? 0) : 0;
    const cam = camFor(b, st.vw, st.vh, railW, horizonY, END_PITCH * endK);
    const geoT = (st.now - T0) / 1000 + 37;
    const skyCov = 0.75 * own * Math.max(night, dusk);
    if (gl) {
      // resolution governor: device pixels, down towards CSS pixels if frames run long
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
      gl.draw(frameFor(b, s, cam, gain, railW, geoT, skyCov, dusk, (1 - own) * 14));
      if (perf) {
        const w = window as unknown as { __aurora?: number[]; __auroraState?: unknown };
        (w.__aurora ??= []).push(gl.lastMs);
        w.__auroraState = { scale: gl.scale, band: b.id, phase: st.ground.phase, gap: st.ground.gap, groundL: st.ground.bg?.l, dusk, gain, sunAlt: sun.alt, m: clock.m, target, ch: chf.c };
      }
    }
    if (land) {
      const dpr = dprOf();
      const w = Math.round(st.vw * dpr);
      const h = Math.round(st.vh * dpr);
      if (landCanvas.width !== w || landCanvas.height !== h) {
        landCanvas.width = w;
        landCanvas.height = h;
      }
      const starGain = Math.min(1, Math.max(gain * 1.6, dusk));
      drawLand(land, b, cam, s, sun.alt, own * Math.max(night, dusk), st.ground.css || '#0b1210', dpr, railW, starGain);
    }
    updateCaption(b, s);
  };

  frame(first);
  window.addEventListener('resize', () => (lastW = 0), { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => (lastW = 0)).observe(room);
  // The page's height settles as photographs load: re-measure the anchors now and then.
  window.addEventListener('load', () => (lastW = 0));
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
