// The Abisko room's night layer (registered on the room's layer hook, components/room/layers.ts):
// the aurora replayed from the Abisko magnetometer, drawn on the fixed sky host behind the page over
// the skyline computed from the DEM, with real stars for the replayed minute; the captions' clock and
// value; the polar dial and trace in the rail; and the night hover.
//
// Which minute plays: the viewport's middle line is mapped onto the night's clock, piecewise linearly
// between anchors in the page. Night one: the section's top is 18:00, the headlamp photographs are
// the minute the phone took them, the sky band is the night's most active minute, the section's end
// is 03:00. Night two: the blue-hour gap's top is 18:00, its horizon (the gap's foot) the most active
// minute of the evening (19:00 to 21:30), the cabin the night's most active minute, the section's end
// 04:00. When the visitor stops, the minute stays and the curtains keep moving at that minute.
//
// Debug: ?aurora=20T21:14 (day of month, CET clock) holds every band at that minute of that night's
// record; ?aurora=still draws the reduced-motion end state.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { at, cetOnNight, clockCET, type NightSignal } from '../../../atmosphere/aurora/activity';
import { AuroraRenderer, type AuroraParams } from '../../../atmosphere/aurora/renderer';
import { km, ovalRing, sunAltAz } from '../../../atmosphere/aurora/geo';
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
import { useRecords, NIGHTS, RECORDS, minuteOf, peakMinute, signalOf, type NightConfig, type NightId } from './_nights';
import { PHOTO } from './_room';

type RGB = [number, number, number];
interface Palette {
  green: RGB;
  teal: RGB;
  pink: RGB;
  red: RGB;
}

const RAIL_MIN_W = 960;
const STILL_MAX_W = 768;
const STICK = 0.45; // the horizon holds at this share of the viewport once the band has gone up
const FAINT = 0.42; // the light's gain behind the content, where no band is open
const END_HORIZON = 0.84; // night two's ending: the horizon near the foot of the screen
const END_GAIN = 0.78; // and the light there, behind the last pair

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

/** The arc's signed distance (km, towards magnetic north) from the record's intensity: see the colophon. */
export function arcKm(intensity: number): number {
  return 430 - 620 * Math.pow(intensity, 0.9);
}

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
  const fallback: Palette = { green: [0.14, 0.86, 0.36], teal: [0.12, 0.55, 0.47], pink: [1.0, 0.36, 0.62], red: [0.62, 0.16, 0.3] };
  if (!raw) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(raw) as Partial<Palette>) };
  } catch {
    return fallback;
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
      still: el.querySelector<HTMLCanvasElement>('[data-band-still]'),
      anchors: [],
      peak: peakMinute(cfg),
    };
  });
  if (!sky || !bands.length) return null;

  // --- canvases on the sky host: the light (WebGL, half resolution) and the land and stars (2D) ---
  const glCanvas = document.createElement('canvas');
  const landCanvas = document.createElement('canvas');
  for (const c of [glCanvas, landCanvas]) {
    c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    sky.appendChild(c);
  }
  const gl = AuroraRenderer.create(glCanvas);
  const land = landCanvas.getContext('2d');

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
  const proj = (lat: number, lon: number): [number, number] => {
    const r = ((90 - lat) / (90 - geo!.LAT_EDGE)) * geo!.R;
    const t = ((lon - geo!.LON0) * Math.PI) / 180;
    return [geo!.CX + r * Math.sin(t), geo!.CY + r * Math.cos(t)];
  };

  // --- anchors: where in the page each night's clock reads what ---
  // Document positions from the layout (offsetTop), not the screen: a photograph still sliding in
  // (its arrival transform) must not move the anchors.
  const docY = (el: Element | null | undefined, where: 'top' | 'mid' | 'bottom', _scrollY?: number) => {
    if (!(el instanceof HTMLElement)) return null;
    let top = 0;
    for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop;
    const h = el.offsetHeight;
    return where === 'top' ? top : where === 'bottom' ? top + h : top + h / 2;
  };
  const measure = (scrollY: number) => {
    for (const b of bands) {
      const cfg = b.cfg;
      const m = (hhmm: string) => minuteOf(cfg, hhmm);
      const a: (Anchor | null)[] = [];
      if (b.id === 'night-one') {
        const sec = room.querySelector('#night-one');
        const lamp = room.querySelector(`[data-visit] [data-photo="${PHOTO.headlamps}"]`);
        const lampMs = Number((document.querySelector('[data-abisko-times]') as HTMLElement | null)?.dataset.headlamps ?? NaN);
        const lampM = Number.isFinite(lampMs) ? (lampMs - b.sig.start) / 60000 : m('20:35');
        a.push({ y: docY(sec, 'top', scrollY)!, m: m(cfg.from) });
        const ly = docY(lamp, 'mid', scrollY);
        if (ly !== null) a.push({ y: ly, m: lampM });
        a.push({ y: docY(b.el, 'mid', scrollY)!, m: b.peak });
        a.push({ y: docY(sec, 'bottom', scrollY)!, m: m(cfg.to) });
      } else {
        const gap = b.el.closest('[data-ground-gap]') ?? b.el;
        const sec = room.querySelector('#night-two');
        const cabin = room.querySelector(`[data-visit] [data-photo="${PHOTO.cabinAurora}"]`);
        const evening = b.sig.peak(Math.round(m('19:00')), Math.round(m('21:30')));
        a.push({ y: docY(gap, 'top', scrollY)!, m: m(cfg.from) });
        a.push({ y: docY(b.el, 'bottom', scrollY)!, m: evening });
        const cy = docY(cabin, 'mid', scrollY);
        if (cy !== null) a.push({ y: cy, m: b.peak });
        a.push({ y: docY(sec, 'bottom', scrollY)!, m: m(cfg.to) });
      }
      b.anchors = (a.filter(Boolean) as Anchor[]).sort((p, q) => p.y - q.y);
      // keep the clock running forward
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

  const stillMode = (st: LayerState) => st.reducedMotion || st.vw < STILL_MAX_W || debug === 'still';

  /** The band whose night is playing at this scroll, and how open its sky is. */
  const pick = (st: LayerState) => {
    const mid = st.scrollY + st.vh / 2;
    const day = room.querySelector<HTMLElement>('#day');
    const dayTop = docY(day, 'top', st.scrollY) ?? Infinity;
    const dayBottom = docY(day, 'bottom', st.scrollY) ?? Infinity;
    // The whiteout gap sits before the day section: night one plays until the day takes over.
    const b = mid < (dayTop + dayBottom) / 2 ? bands.find((x) => x.id === 'night-one') : bands.find((x) => x.id === 'night-two');
    return b ?? bands[0];
  };

  const sample = (b: Band, st: LayerState, still: boolean) => {
    let sig = b.sig;
    let m: number;
    if (debug && debug !== 'still') {
      sig = signalOf(debug.night);
      m = (debug.ms - sig.start) / 60000;
    } else if (still) m = b.peak;
    else m = minuteAtY(b, st.scrollY + st.vh / 2);
    const ms = sig.start + m * 60000;
    return { sig, m, ms, intensity: at(sig.intensity, m), restless: at(sig.restless, m), activity: at(sig.activity, m), dx: at(sig.dx, m) };
  };

  const params = (b: Band, s: ReturnType<typeof sample>, vw: number, vh: number, horizonY: number, gain: number, railW: number, time: number, dark = 0, soft = 0): AuroraParams => {
    const colW = vw - railW;
    const ppd = Math.max(5, colW / b.cfg.viewFov);
    const bearing0 = b.cfg.viewFrom - railW / ppd;
    const sun = sunAltAz(s.ms, b.view.lat, b.view.lon);
    return {
      vw,
      vh,
      horizonY,
      ppd,
      bearing0,
      magNorth: s.sig.declination ?? 10.6,
      arcKm: arcKm(s.intensity),
      intensity: s.intensity,
      restless: s.restless,
      activity: s.activity,
      gain,
      time,
      sunAlt: sun.alt,
      sunAz: sun.az,
      railW,
      hover: hoverRect ? [hoverRect.x, hoverRect.y, hoverRect.r, hover] : [0, 0, 1, 0],
      leanX,
      dark,
      soft,
      ...palette,
    };
  };

  /** Land and stars, on a 2D canvas in CSS px (its own dpr). */
  const drawLand = (
    ctx: CanvasRenderingContext2D,
    b: Band,
    q: AuroraParams,
    s: ReturnType<typeof sample>,
    landAlpha: number,
    ground: string,
    dpr: number,
    starsOn: boolean,
  ) => {
    const { vw, vh, horizonY, ppd, bearing0 } = q;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    if (horizonY < -40 || horizonY > vh + 400) return;
    // Stars: the HYG catalogue for this minute at this viewpoint, above the skyline, out of twilight.
    const dep = -q.sunAlt;
    if (starsOn && stars && dep > 9) {
      const H = horizonMatrix(julianDate(s.ms), b.view.lat, b.view.lon);
      const tw = Math.min(1, (dep - 9) / 7);
      ctx.globalCompositeOperation = 'lighter';
      for (const st of stars) {
        const [alt, az] = altAz(apply(H, st.v));
        if (alt < 0.5) continue;
        let bb = az;
        while (bb < bearing0) bb += 360;
        const x = (bb - bearing0) * ppd;
        if (x < 0 || x > vw) continue;
        const y = horizonY - alt * ppd;
        if (y < -4 || y > vh) continue;
        if (alt < skyAlt(b.view, az) + 0.2) continue;
        const ext = Math.exp(-0.25 * (1 / Math.sin(Math.max(alt, 1) * (Math.PI / 180)) - 1));
        const a = Math.min(1, Math.pow(2.512, (2.2 - st.mag)) * 0.55) * tw * ext * (x < q.railW ? 0.45 : 1) * Math.min(1, q.gain * 1.6);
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
    // The skyline: far ridges first, paler; then the full skyline, darker, over them.
    const step = 2;
    const path = (far: boolean) => {
      ctx.beginPath();
      ctx.moveTo(-2, horizonY + 160);
      for (let x = -2; x <= vw + 2; x += step) {
        const alt = Math.max(skyAlt(b.view, bearing0 + x / ppd, far), -0.5);
        ctx.lineTo(x, horizonY - alt * ppd);
      }
      ctx.lineTo(vw + 2, horizonY + 160);
      ctx.closePath();
    };
    ctx.globalAlpha = landAlpha;
    const fade = (top: number, color: string, shade: number) => {
      const g = ctx.createLinearGradient(0, top, 0, horizonY + 60);
      g.addColorStop(0, color);
      g.addColorStop(Math.max(0.01, Math.min(0.99, (horizonY - top) / (horizonY + 60 - top))), color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      return { g, shade };
    };
    // ground colour as the land, a little darker for the near ridges
    ctx.fillStyle = ground;
    path(true);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = fade(horizonY - 12 * ppd, ground, 0).g;
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    const fk = ctx.createLinearGradient(0, horizonY - 9 * ppd, 0, horizonY + 150);
    const f0 = (9 * ppd) / (9 * ppd + 150);
    fk.addColorStop(0, 'rgba(2,8,10,0.45)');
    fk.addColorStop(f0, 'rgba(2,8,10,0.22)');
    fk.addColorStop(f0 + (1 - f0) * 0.45, 'rgba(2,8,10,0.07)');
    fk.addColorStop(1, 'rgba(2,8,10,0)');
    ctx.fillStyle = fk;
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    ctx.restore();
    path(false);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = fade(horizonY - 12 * ppd, ground, 0).g;
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    // the near land: the ground's own colour, shaded only along the ridges, so its foot is the page's
    // ground with no band where the drawing ends
    const dk = ctx.createLinearGradient(0, horizonY - 9 * ppd, 0, horizonY + 150);
    const k0 = (9 * ppd) / (9 * ppd + 150);
    dk.addColorStop(0, 'rgba(0,4,6,0.6)');
    dk.addColorStop(k0, 'rgba(0,4,6,0.34)');
    dk.addColorStop(k0 + (1 - k0) * 0.4, 'rgba(0,4,6,0.14)');
    dk.addColorStop(k0 + (1 - k0) * 0.75, 'rgba(0,4,6,0.04)');
    dk.addColorStop(1, 'rgba(0,4,6,0)');
    ctx.fillStyle = dk;
    ctx.fillRect(0, horizonY - 14 * ppd, vw, 14 * ppd + 161);
    ctx.restore();
    // Lapporten, named where it stands on the skyline
    if (b.cfg.showLapporten) {
      let bb = LAP.bearing_deg;
      while (bb < bearing0) bb += 360;
      const x = (bb - bearing0) * ppd;
      const y = horizonY - skyAlt(b.view, LAP.bearing_deg) * ppd;
      if (x > q.railW + 20 && x < vw - 40) {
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

  const updateCaption = (b: Band, s: ReturnType<typeof sample>) => {
    const key = `${b.id}|${Math.round(s.m)}`;
    if (key === lastMinuteKey) return;
    lastMinuteKey = key;
    const clock = `${clockCET(s.ms)} CET`;
    for (const x of bands) {
      if (x !== b && !(debug && debug !== 'still')) continue;
      if (x.clock) x.clock.textContent = clock;
      if (x.dx) x.dx.textContent = fmtDx(s.dx);
    }
    updateDial(s);
  };

  const updateDial = (s: ReturnType<typeof sample>) => {
    if (!dial || !geo) return;
    const k = kpAt(s.ms);
    const ring = ovalRing(s.ms, k.kp);
    const d = ring.map((p, i) => `${i ? 'L' : 'M'}${proj(p.lat, p.lon)[0].toFixed(1)} ${proj(p.lat, p.lon)[1].toFixed(1)}`).join('') + 'Z';
    dialOval?.setAttribute('d', d);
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
    if (dialRead) dialRead.textContent = `${clockCET(s.ms)} CET · ${fmtDx(s.dx)} · Kp ${k.thirds} · Abisko ${inside ? 'inside' : 'outside'} the oval`;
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
    for (const b of bands) {
      const c = b.still;
      if (!c) continue;
      const r = b.el.getBoundingClientRect();
      const colLeft = r.left;
      const w = Math.round(r.width + colLeft);
      const BELOW = 150; // the land fades out under the band, into the page
      const hb = Math.round(r.height);
      const h = hb + BELOW;
      const s = sample(b, st, true);
      const q = params(b, s, w, h, hb, 1, railW, 40, 0.72, 0);
      gl.draw(q);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(h * dpr);
      c.style.display = 'block';
      const ctx = c.getContext('2d');
      if (!ctx) continue;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(glCanvas, (colLeft / w) * glCanvas.width, 0, (r.width / w) * glCanvas.width, glCanvas.height, 0, 0, c.width, c.height);
      // the land, dark over whatever the ground is doing at that moment (the blue hour, the night)
      const tmp = document.createElement('canvas');
      tmp.width = Math.round(w * dpr);
      tmp.height = c.height;
      const tctx = tmp.getContext('2d')!;
      drawLand(tctx, b, q, s, 1, 'rgba(0,0,0,0)', dpr, true);
      ctx.drawImage(tmp, colLeft * dpr, 0, r.width * dpr, c.height, 0, 0, c.width, c.height);
      if (b.clock) b.clock.textContent = `${clockCET(s.ms)} CET`;
      if (b.dx) b.dx.textContent = fmtDx(s.dx);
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
      measure(st.scrollY);
      stillDrawn = '';
    }
    if (stillMode(st)) {
      loadStars();
      drawStills(st);
      const pb = pick(st);
      if (pb.id !== stillDial) {
        stillDial = pb.id;
        updateDial(sample(pb, st, true));
      }
      return;
    }
    if (glCanvas.style.display === 'none') {
      glCanvas.style.display = '';
      landCanvas.style.display = '';
      for (const b of bands) if (b.still) b.still.style.display = 'none';
    }
    const b = pick(st);
    const night = 1 - st.ground.t;
    // the band's horizon on screen
    const br = b.el.getBoundingClientRect();
    const bandBottom = br.bottom;
    let horizonY = Math.min(st.vh, Math.max(bandBottom, st.vh * STICK));
    // the ending: once night two's band has gone up, the horizon eases down towards the foot of the
    // screen, so the storm stands behind the last photographs and its lower border and rays are seen in
    // the gutters and above the pair at the peak minute, a little brighter than behind other content
    let endK = 0;
    if (b.id === 'night-two') {
      const k = Math.min(1, Math.max(0, (st.vh * STICK - bandBottom) / (st.vh * 0.8)));
      endK = k * k * (3 - 2 * k);
      horizonY += (st.vh * END_HORIZON - horizonY) * endK;
    }
    const own = 1 - Math.min(1, Math.abs(bandBottom - horizonY) / (st.vh * 0.18));
    const open = Math.max(0, Math.min(br.bottom, st.vh) - Math.max(br.top, 0)) / st.vh;
    if (open > 0 || Math.abs(br.top) < st.vh * 2) loadStars();
    // and never bright over a light ground (the blue hour): the light is tied to how dark the page is
    // as well as to the sun's depression (the shader), under the debug minute too
    const groundL = st.ground.bg?.l ?? 0;
    const darkK = Math.min(1, Math.max(0, (0.44 - groundL) / 0.24));
    // the opener stands alone: the strip under it stays quiet until it has mostly scrolled away
    const opR = opener?.getBoundingClientRect();
    const opQ = opR ? Math.min(1, Math.max(0, (opR.bottom - st.vh * 0.1) / (st.vh * 0.45))) : 0;
    // and the colophon after the ending is text to read: the light behind it settles low
    const n2R = b.id === 'night-two' ? night2?.getBoundingClientRect() : null;
    const past = n2R ? Math.min(1, Math.max(0, (st.vh * 0.6 - n2R.bottom) / (st.vh * 0.5))) : 0;
    const quiet = (1 - opQ * opQ * (3 - 2 * opQ)) * (1 - 0.7 * past * past * (3 - 2 * past));
    const gain = quiet * night * darkK * darkK * (3 - 2 * darkK) * (FAINT + (END_GAIN - FAINT) * endK + (1 - FAINT - (END_GAIN - FAINT) * endK) * Math.min(1, open / 0.35));
    if (gain < 0.01) {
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
    // hover: a night photograph under the pointer or focused brightens the curtains around it
    const a = st.active;
    const want = a && a.hovered && (a.section === 'night-one' || a.section === 'night-two' || a.section === 'opener') ? 1 : 0;
    if (a && want) hoverRect = { x: a.rect.left + a.rect.width / 2, y: a.rect.top + a.rect.height / 2, r: Math.max(a.rect.width, a.rect.height) * 0.8 };
    hover += (want - hover) * 0.06;
    const px = st.pointer && want && hoverRect ? (st.pointer.x - hoverRect.x) / st.vw : 0;
    const s = sample(b, st, false);
    const sgn = arcKm(s.intensity) >= 0 ? 1 : -1;
    leanX += (-sgn * px * 90 * hover - leanX) * 0.05;
    const railW = st.vw >= RAIL_MIN_W ? (room.querySelector('.rail')?.getBoundingClientRect().width ?? 0) : 0;
    const q = params(b, s, st.vw, st.vh, horizonY, gain, railW, st.now / 1000, 0.7 * own * night, (1 - own) * 14);
    gl?.draw(q);
    if (land) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(st.vw * dpr);
      const h = Math.round(st.vh * dpr);
      if (landCanvas.width !== w || landCanvas.height !== h) {
        landCanvas.width = w;
        landCanvas.height = h;
      }
      drawLand(land, b, q, s, own * night, st.ground.css || '#0b1210', dpr, true);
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
