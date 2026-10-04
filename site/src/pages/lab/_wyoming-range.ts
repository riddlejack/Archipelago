// The Wyoming room's range: the Teton skyline from the ranch gate, lit by the hour.
//
// What it draws. The western horizon from the gate, Mount Moran to the Grand Teton, from the relief record that
// pipeline/wyoming_range.py computes from the USGS 3DEP elevation model (per bearing and elevation angle: the
// distance, height, surface normal and openness of the first ground the eye meets, and the snow: OpenStreetMap's
// mapped glaciers plus modelled late snow). Each face is lit by the sun's real direction at the instant shown
// (_wyoming-range-sun.ts) and hazed by its distance in the blues of Jack's photographs. The sky follows the sun's
// height; first light comes down the range by the minute the sun clears the eastern horizon as each height sees it;
// the cloud is as much as the hourly modelled record says (ERA5 through Open-Meteo, the room's _weather.json: high and
// middle cloud cover, drifting with the modelled wind; how far up the cloud travels with that wind, and where its
// fields lie, is drawing, not record). Near wooded ground carries a line of trees (the elevation model is bare earth).
// Heights are drawn EXAGGERATE times their true angle; the sun's disc is kept round and sits at its true altitude on
// that scale, so it meets the drawn ridge within half a minute of the computed second.
//
// Two modes, one scene:
//   passage  full-bleed, playing a named replay on its own clock (never on scroll): firstlight, afternoon, sundown.
//            Each loops with a cross-fade. The pointer over the range names the peak under it.
//   ground   held at one instant behind a page; draws only when the instant or the size changes (a change of instant
//            is a short cross-fade).
//
//   const range = createRange(canvas, { mode: 'passage' });
//   range.lapse('sundown');                       // or null to stop
//   range.setInstant('2025-08-11T15:45');         // local time (Mountain Daylight), a Date, or ms
//   range.setLand((u) => [r, g, b]);              // the land below the range's foot: a row of colours, u 0..1 across
//   range.layout();                               // where the horizon and the land's top sit, CSS px
//   range.destroy();
//
// Reduced motion, widths under 960 px, the governor's last tier and ?still get one still frame of each replay (the
// sundown at the minute the sun meets the ridge). Nothing is drawn while the canvas is off screen or the page hidden.
//
// Debug: ?t=2025-08-10T19:45 holds every range at that local time; ?lapse=sundown:0.6 holds that replay at that
// fraction; ?still the still frames; ?tier=0..4 the governor's tier.
import record from './_wyoming-range.json';
import reliefA from './_wyoming-range-a.png?url';
import reliefB from './_wyoming-range-b.png?url';
import weather from '../photography/wyoming/_weather.json';
import { governor } from '../../components/room/governor';
import { BAKE_FS, FS, VS } from './_wyoming-range-glsl';
import { skyVector, sunAt } from './_wyoming-range-sun';

export type LapseName = 'firstlight' | 'afternoon' | 'sundown';
export type RGB = [number, number, number];
/** A row of land colours: u runs 0..1 across the canvas; returns display RGB, 0..255. */
export type LandFn = (u: number) => RGB;

export interface RangeOptions {
  mode?: 'passage' | 'ground';
  /** where the horizon sits, as a fraction of the canvas height from the top (default 0.72 passage, 0.6 ground) */
  horizon?: number;
  /** centre bearing, degrees (default 271: Moran right, the Grand left) */
  yaw?: number;
  /** width of the view, degrees (default 40 at 16:10, narrower on narrow screens) */
  hfov?: number;
  /** heights are drawn this many times their true angle (default EXAGGERATE; 1 is the true shape) */
  exaggerate?: number;
  /** the peak finder (default: on in passage mode) */
  finder?: boolean;
  /** called with the scene's instant (ms, UTC) and the sun there whenever a frame is drawn */
  onInstant?: (ms: number, sun: { az: number; alt: number }) => void;
  /** report frame intervals to the room's governor (a lab page with no room loop sets this) */
  reportFrames?: boolean;
}

export interface RangeLayout {
  /** CSS px from the canvas's top */
  horizonY: number;
  landTopY: number;
  pxPerDegX: number;
  pxPerDegY: number;
  yaw: number;
  hfov: number;
}

export interface Range {
  setInstant(when: Date | number | string): void;
  lapse(name: LapseName | null): void;
  setLand(land: 'soft' | LandFn): void;
  layout(): RangeLayout;
  /** the peak drawn nearest a point of the canvas (CSS px), if the point is on the range */
  peakAt(x: number, y: number): Peak | null;
  /** for checks: frames drawn so far, seconds into the replay's pass, the instant shown (ms, UTC) */
  stats(): { draws: number; clock: number; instant: number };
  destroy(): void;
  readonly ready: Promise<void>;
}

export interface Peak {
  name: string;
  height_ft: number;
  distance_mi: number;
  bearing_deg: number;
  angle_deg: number;
}

// ---- the record ---------------------------------------------------------------------------------------------------

const PANO = record.panorama;
const VIEWPOINT = record.viewpoint;
const UTC_OFFSET_H = record.sundown.utc_offset_hours; // Mountain Daylight Time
const LINE = Float32Array.from(record.skyline.alt, (v) => v / 1000);
export const PEAKS: Peak[] = record.peaks
  .filter((p) => p.on_skyline)
  .map((p) => ({ name: p.name, height_ft: p.height_ft, distance_mi: p.distance_mi, bearing_deg: p.bearing_deg, angle_deg: p.angle_deg }));
/** Heights are drawn this many times their true angle. */
export const EXAGGERATE = 1.35;
const MAX_PIXELS = 2.5e6;
const LAND_TOP_DEG = -0.16;
const LAND_FADE_DEG = 0.46;

/** A local time at the ranch ('2025-08-10T19:45' or with seconds) as ms UTC. */
export function localMs(s: string): number {
  const m = s.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - UTC_OFFSET_H, +m[5], +(m[6] ?? 0));
}
/** 'h:mm am' at the ranch. */
export function localClock(ms: number): string {
  const d = new Date(ms + UTC_OFFSET_H * 3600000);
  const h = d.getUTCHours();
  return `${((h + 11) % 12) + 1}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** The replays. `seconds` is one pass; `still` is the frame for reduced motion and phones; `focus` the bearing a
 *  narrow screen centres on. */
export const LAPSES: Record<LapseName, { from: number; to: number; seconds: number; still: number; focus: number }> = {
  firstlight: { from: localMs('2025-08-09T05:50'), to: localMs('2025-08-09T07:30'), seconds: 44, still: localMs('2025-08-09T06:22'), focus: 257 },
  afternoon: { from: localMs('2025-08-11T13:00'), to: localMs('2025-08-11T16:00'), seconds: 40, still: localMs('2025-08-11T15:45'), focus: 257 },
  sundown: { from: localMs('2025-08-10T19:15'), to: localMs('2025-08-10T21:08'), seconds: 46, still: localMs(record.sundown.touches.local), focus: 284 },
};
const LOOP_FADE_S = 1.8;

function skylineAt(bearing: number): number {
  const c = Math.min(LINE.length - 1.001, Math.max(0, (bearing - PANO.bearing_from) / PANO.step_deg - 0.5));
  const i = Math.floor(c);
  return LINE[i] + (LINE[i + 1] - LINE[i]) * (c - i);
}

// ---- the weather record -----------------------------------------------------------------------------------------

interface Hour {
  ms: number;
  high: number;
  mid: number;
  low: number;
  kph: number;
  dir: number;
  tempC: number;
  // how far the cloud has travelled down the wind by this hour, km (the wind summed from the record's first hour)
  hs: number;
  ms2: number;
}
const HIGH_WIND = 5.5; // cloud-level wind as a multiple of the modelled 10 m wind: a drawing choice, not a record
const MID_WIND = 3.6;
const HOURS: Hour[] = (() => {
  const out: Hour[] = [];
  let hs = 0;
  let ms2 = 0;
  for (const h of weather.hours) {
    const ms = Date.parse(h.t);
    out.push({ ms, high: h.cloudHigh / 100, mid: h.cloudMid / 100, low: h.cloudLow / 100, kph: h.windKph, dir: h.windDir, tempC: h.tempC, hs, ms2 });
    hs += h.windKph * HIGH_WIND;
    ms2 += h.windKph * MID_WIND;
  }
  return out;
})();

function weatherAt(ms: number) {
  const n = HOURS.length;
  const f = Math.min(n - 1.001, Math.max(0, (ms - HOURS[0].ms) / 3600000));
  const i = Math.floor(f);
  const k = f - i;
  const a = HOURS[i];
  const b = HOURS[i + 1];
  const mix = (x: number, y: number) => x + (y - x) * k;
  const ta = ((a.dir + 180) * Math.PI) / 180;
  const tb = ((b.dir + 180) * Math.PI) / 180;
  const dx = mix(Math.sin(ta), Math.sin(tb));
  const dy = mix(Math.cos(ta), Math.cos(tb));
  const dl = Math.hypot(dx, dy) || 1;
  return {
    high: mix(a.high, b.high),
    mid: mix(a.mid, b.mid),
    low: mix(a.low, b.low),
    tempC: mix(a.tempC, b.tempC),
    windTo: [dx / dl, dy / dl] as [number, number],
    // eased within the hour by that hour's own wind, so the cloud never stops between hours
    drift: [a.hs + (b.hs - a.hs) * k, a.ms2 + (b.ms2 - a.ms2) * k] as [number, number],
  };
}

// ---- the look: every colour and strength of the scene at an instant ----------------------------------------------

const lin = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)) as RGB;
};
const mix3 = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scale3 = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

type Key<T> = [number, T];
/** A value keyed on the sun's altitude (keys in descending altitude), eased between keys. */
function keyed<T extends number | RGB>(keys: Key<T>[], alt: number): T {
  if (alt >= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (alt >= keys[i][0]) {
      const k = (alt - keys[i][0]) / (keys[i - 1][0] - keys[i][0]);
      const a = keys[i][1];
      const b = keys[i - 1][1];
      return (typeof a === 'number' ? a + ((b as number) - a) * k : mix3(a as RGB, b as RGB, k)) as T;
    }
  }
  return keys[keys.length - 1][1];
}
const K = (rows: [number, string][]): Key<RGB>[] => rows.map(([a, h]) => [a, lin(h)]);

// Sky, toward the sun (afternoon and evening from the gate) and away from it (morning). Top is the colour well up
// the sky, horizon the colour at the horizon; the shader blends them by air mass. Sampled from the photographs where
// they have that hour (IMG_3251 and IMG_3236 afternoon, IMG_3241 morning, IMG_2375 midday), by eye otherwise.
const SOLAR_TOP = K([[60, '#5f97d6'], [40, '#5e95d4'], [20, '#5f92cf'], [10, '#6591c9'], [5, '#6a8dc0'], [2, '#6a84b2'], [0, '#6078a4'], [-2, '#4f6690'], [-4, '#3b507e'], [-6, '#293b66'], [-9, '#19284b'], [-12, '#0e1934'], [-18, '#070c1c']]);
const SOLAR_HOR = K([[60, '#d9e5f1'], [40, '#dde6ef'], [20, '#ebece8'], [10, '#eee9dc'], [5, '#f0e2c4'], [2, '#f1d3a6'], [0, '#e6c3a4'], [-2, '#c9a9a2'], [-4, '#a38c9e'], [-6, '#777099'], [-9, '#474c7a'], [-12, '#232f55'], [-18, '#0e1730']]);
const ANTI_TOP = K([[60, '#5990d0'], [40, '#558ccb'], [20, '#5589c6'], [10, '#5b8ac1'], [5, '#628cbd'], [2, '#698cb6'], [0, '#6884ac'], [-2, '#587098'], [-4, '#43577f'], [-6, '#31446a'], [-9, '#1d2c4e'], [-12, '#111c38'], [-18, '#070c1c']]);
const ANTI_HOR = K([[60, '#d3deea'], [40, '#cdd9e6'], [20, '#c8d5e3'], [10, '#c8d1de'], [5, '#ced1db'], [2, '#d5cfd6'], [0, '#cfc2cb'], [-2, '#9aa0b8'], [-4, '#6f7c9c'], [-6, '#4d5b7e'], [-9, '#2f3d60'], [-12, '#1c2848'], [-18, '#0d152c']]);
// Direct sunlight on the range, and the light of the sky.
// (low suns are brighter than their true light: the eye, and a camera, open up for them)
const SUN_LIGHT: Key<RGB>[] = [[60, [1.0, 0.97, 0.92]], [20, [1.0, 0.94, 0.86]], [10, [1.08, 0.90, 0.72]], [5, [1.25, 0.88, 0.62]], [2, [1.55, 0.86, 0.56]], [0.5, [1.85, 0.78, 0.50]], [-0.3, [1.7, 0.58, 0.40]], [-0.9, [0.9, 0.24, 0.18]], [-1.5, [0, 0, 0]]];
const AMBIENT: Key<RGB>[] = [[60, [0.23, 0.30, 0.43]], [20, [0.22, 0.29, 0.42]], [5, [0.20, 0.25, 0.38]], [0, [0.16, 0.19, 0.31]], [-3, [0.10, 0.12, 0.21]], [-6, [0.055, 0.068, 0.125]], [-9, [0.028, 0.036, 0.072]], [-12, [0.014, 0.019, 0.040]], [-18, [0.006, 0.008, 0.018]]];
// The air between: its colour toward the sun (Jack's afternoon blues) and away from it (his morning blues).
const HAZE_SOLAR = K([[60, '#6fa5e4'], [30, '#6da2e2'], [14, '#6391d0'], [8, '#5278b4'], [4, '#43659d'], [1, '#3a588d'], [-1, '#344e7f'], [-3, '#2c436f'], [-6, '#24365b'], [-9, '#1b2645'], [-12, '#111b35'], [-18, '#080e20']]);
const HAZE_ANTI = K([[60, '#558fd8'], [30, '#528cd6'], [12, '#5289cf'], [6, '#5888c8'], [2, '#6387ba'], [0, '#6380ad'], [-2, '#5a6f96'], [-4, '#46597f'], [-6, '#33456a'], [-9, '#1f2d4e'], [-12, '#121d39'], [-18, '#080e20']]);
const GLOW = K([[60, '#fff6e6'], [20, '#fff1d6'], [10, '#ffe2b0'], [5, '#ffcf8a'], [2, '#ffb568'], [0, '#ff9a5c'], [-2, '#f47e62'], [-4, '#d2677a'], [-7, '#8a5a8a'], [-12, '#30305a']]);
const GLOW_WIDE: Key<number>[] = [[60, 0.10], [20, 0.16], [10, 0.26], [5, 0.36], [2, 0.42], [0, 0.40], [-2, 0.30], [-4, 0.20], [-7, 0.08], [-12, 0]];
const GLOW_NEAR: Key<number>[] = [[60, 0.35], [10, 0.5], [4, 0.6], [0, 0.5], [-1.5, 0.25], [-3, 0]];
const ARCH = K([[10, '#f9e3b0'], [6, '#fad892'], [2, '#fbbd72'], [0, '#f79c62'], [-2, '#ee8468'], [-4, '#d26c7c'], [-6, '#9c5c88'], [-9, '#5a4a80'], [-14, '#232a52']]);
const ARCH_K: Key<number>[] = [[14, 0], [8, 0.34], [4, 0.56], [0, 0.72], [-3, 0.82], [-6, 0.66], [-10, 0.32], [-14, 0.08], [-18, 0]];
const BELT_K: Key<number>[] = [[2.5, 0], [0.5, 0.42], [-1.5, 0.78], [-4, 0.55], [-6.5, 0.16], [-8, 0]];
const BELT = K([[1, '#e3b9b4'], [-1.5, '#dba3a8'], [-4, '#b98aa0'], [-7, '#6f6288']]);
const SHADOW = K([[1, '#93a0bb'], [-1.5, '#6f7fa2'], [-4, '#4f5f86'], [-7, '#34446c']]);
// Cloud: its lit colour by the sun's height as the cloud sees it, and its shaded underside.
const CLOUD_LIT = K([[40, '#fbfcfd'], [10, '#fdf6ea'], [5, '#ffe6c4'], [2, '#ffcb96'], [0, '#ff9f73'], [-2, '#f0806f'], [-3.5, '#c46a80'], [-5, '#7a5f8c'], [-7, '#3e4672'], [-10, '#1c2748'], [-18, '#0b1124']]);
const CLOUD_DARK = K([[40, '#93a3ba'], [10, '#8997b0'], [4, '#74809c'], [0, '#5d6787'], [-3, '#454f72'], [-6, '#2c375a'], [-10, '#172142'], [-18, '#090f20']]);
const LAND_LIGHT: Key<RGB>[] = [[40, [1.0, 1.0, 1.0]], [15, [1.0, 0.97, 0.92]], [7, [0.92, 0.82, 0.68]], [3, [0.70, 0.56, 0.44]], [0.5, [0.40, 0.36, 0.36]], [-1.5, [0.27, 0.27, 0.33]], [-4, [0.15, 0.17, 0.25]], [-7, [0.075, 0.09, 0.15]], [-12, [0.022, 0.03, 0.058]], [-18, [0.008, 0.011, 0.024]]];
const LAND_SHADE: Key<RGB>[] = [[40, [0.36, 0.40, 0.50]], [7, [0.33, 0.36, 0.45]], [0.5, [0.27, 0.28, 0.35]], [-1.5, [0.22, 0.23, 0.30]], [-4, [0.14, 0.16, 0.24]], [-7, [0.075, 0.09, 0.15]], [-12, [0.022, 0.03, 0.058]], [-18, [0.008, 0.011, 0.024]]];

const EAST_HORIZON = record.first_light.table.map((r) => r.horizon_deg);

interface Look {
  ms: number;
  sunAz: number;
  sunAlt: number;
  sunRadius: number;
  sunDir: RGB;
  discK: number;
  sunCol: RGB;
  ambCol: RGB;
  east: number;
  skyTop: RGB;
  skyHor: RGB;
  turb: number;
  glowCol: RGB;
  glow: [number, number, number, number];
  archCol: RGB;
  arch: RGB;
  beltCol: RGB;
  shadowCol: RGB;
  belt: [number, number, number, number];
  hazeCol: RGB;
  haze: [number, number, number, number];
  rays: number;
  cloud: [number, number, number, number];
  wind: [number, number];
  windDir: [number, number];
  cloudLit: RGB;
  cloudDark: RGB;
  cloudRim: RGB;
  landLight: RGB;
  /** ink for small text over the sky just above the range */
  ink: string;
  /** ink for a title in the upper sky */
  inkSky: string;
}

function lookAt(ms: number, yaw: number): Look {
  const w = weatherAt(ms);
  const sun = sunAt(ms, VIEWPOINT.lat, VIEWPOINT.lon, 78.6, w.tempC);
  const alt = sun.app;
  const front = sstep(0, 1, 0.5 + 0.5 * Math.cos(((sun.az - yaw) * Math.PI) / 180));
  const east = sun.az < 180 ? 1 : 0;
  const over = clamp01(0.2 * w.high + 0.65 * w.mid + 0.8 * w.low);
  const day = sstep(-6, 6, alt);

  // is the sun's disc clear of what stands in front of it from the gate: the range in the west, the hills in the east
  let clear: number;
  if (sun.az > PANO.bearing_from && sun.az < PANO.bearing_to) clear = clamp01((alt - skylineAt(sun.az)) / (2 * sun.radius) + 0.5);
  else if (east) clear = clamp01((alt - EAST_HORIZON[0]) / (2 * sun.radius) + 0.5);
  else clear = clamp01(alt / (2 * sun.radius) + 0.5);

  let skyTop = mix3(keyed(ANTI_TOP, alt), keyed(SOLAR_TOP, alt), front);
  let skyHor = mix3(keyed(ANTI_HOR, alt), keyed(SOLAR_HOR, alt), front);
  // an overcast sky is whiter and flatter
  const grey = (c: RGB, k: number): RGB => mix3(c, scale3([0.93, 0.96, 1.0], lum(c) * 1.12 + 0.03 * day), k);
  skyTop = grey(skyTop, 0.34 * over);
  skyHor = grey(skyHor, 0.2 * over * (0.4 + 0.6 * day));
  const turb = 0.07 + 0.03 * front + 0.02 * over;

  const direct = Math.max(0.3, 1 - 0.14 * w.high - 0.34 * w.mid - 0.5 * w.low);
  const sunCol = scale3(keyed(SUN_LIGHT, alt), direct * 1.02);
  const ambCol = scale3(keyed(AMBIENT, alt), 1 + 0.35 * over);

  const hazeCol = grey(mix3(keyed(HAZE_ANTI, alt), keyed(HAZE_SOLAR, alt), front), 0.3 * over);
  const density = (0.058 + 0.010 * front * day + 0.01 * over) * (1 + 0.2 * (1 - day));

  const glowCol = keyed(GLOW, alt);
  const lowSun = 1 - sstep(8, 30, alt);
  const glow: [number, number, number, number] = [keyed(GLOW_NEAR, alt), 1.1 + 1.3 * lowSun, keyed(GLOW_WIDE, alt) * (0.55 + 0.45 * front), 9 + 8 * lowSun];
  const archK = keyed(ARCH_K, alt) * front * (1 - 0.35 * over);
  const beltK = keyed(BELT_K, alt) * (1 - front) * (1 - 0.5 * over);

  // shafts: while the sun is near the ridge or behind it and still up
  const inPano = sun.az > PANO.bearing_from + 1 && sun.az < PANO.bearing_to - 1;
  const over_ridge = inPano ? alt - skylineAt(sun.az) : 99;
  const rays = inPano ? (1 - sstep(0.5, 5.5, over_ridge)) * sstep(-2.6, 0.4, alt) * 0.92 : 0;

  // cloud light: the sun as the cloud sees it, a few degrees higher than the ground does
  const cAlt = alt + 2.6;
  const cloudLit = scale3(keyed(CLOUD_LIT, cAlt), 0.96);
  const cloudDark = keyed(CLOUD_DARK, alt);
  const rimK = sstep(-6, 1, alt) * (1 - sstep(12, 40, alt) * 0.6);
  const cloudRim = scale3(glowCol, 0.55 * rimK);
  const veil = 0.07 * w.high * w.high;

  // the land: in the sun or in the range's shadow; against a low sun it is exposed for the sky, and goes dark
  const lit = keyed(LAND_LIGHT, alt);
  const shade = keyed(LAND_SHADE, alt);
  const against = 1 - 0.5 * front * lowSun * day;
  const landLight = scale3(mix3(shade, lit, clear * direct), against);

  // ink over the sky above the range: dark while that sky is bright
  const behind = lum(skyHor) + (front > 0.5 ? glow[2] * 0.5 : 0);
  const ink = behind > 0.16 ? '#101a2c' : '#efe9dc';
  const upper = lum(mix3(skyTop, skyHor, 0.45)) + 0.25 * w.high * day * 0.2;
  const inkSky = upper > 0.17 ? '#0f1828' : '#f1ece0';

  const discK = keyed<number>([[60, 1], [8, 1], [3, 0.92], [0, 0.72], [-0.6, 0]], alt);
  return {
    ms,
    sunAz: sun.az,
    sunAlt: alt,
    sunRadius: sun.radius,
    sunDir: skyVector(sun.az, alt),
    discK,
    sunCol,
    ambCol,
    east,
    skyTop,
    skyHor,
    turb,
    glowCol,
    glow,
    archCol: keyed(ARCH, alt),
    arch: [archK, 32, 4.6],
    beltCol: keyed(BELT, alt),
    shadowCol: keyed(SHADOW, alt),
    belt: [beltK, Math.max(0.2, -alt * 0.9 + 0.4), 2.8, beltK * 0.9],
    hazeCol,
    haze: [density, 1900, 0.2 * day, 1.0],
    rays,
    cloud: [w.high, w.mid, veil, 1 - sstep(0.5, 5, alt)],
    wind: w.drift,
    windDir: w.windTo,
    cloudLit,
    cloudDark,
    cloudRim,
    landLight,
    ink,
    inkSky,
  };
}

// ---- the relief textures, decoded once for every range on the page -----------------------------------------------

let reliefPromise: Promise<[ImageBitmap, ImageBitmap]> | null = null;
function loadRelief(): Promise<[ImageBitmap, ImageBitmap]> {
  if (!reliefPromise) {
    const get = async (url: string) => {
      const blob = await (await fetch(url)).blob();
      return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    };
    reliefPromise = Promise.all([get(reliefA), get(reliefB)]);
  }
  return reliefPromise;
}

const UNIFORMS = [
  'uRes', 'uView', 'uPano', 'uPanoSize', 'uCode', 'uEye', 'uA', 'uB', 'uLine', 'uNoise', 'uLand', 'uSeed', 'uFade', 'uSunDir', 'uSun',
  'uSunCol', 'uAmbCol', 'uLight', 'uEast', 'uSkyTop', 'uSkyHor', 'uTurb', 'uGlowCol', 'uGlow', 'uArchCol', 'uArch', 'uBeltCol',
  'uShadowCol', 'uBelt', 'uHazeCol', 'uHaze', 'uRays', 'uCloud', 'uWind', 'uWindDir', 'uCloudLit', 'uCloudDark', 'uCloudRim', 'uLandA',
  'uLandLight', 'uDetail',
] as const;
type U = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`wyoming range shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}
function link(gl: WebGL2RenderingContext, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`wyoming range program: ${gl.getProgramInfoLog(p)}`);
  return p;
}

// ---- a range ----------------------------------------------------------------------------------------------------

export function createRange(canvas: HTMLCanvasElement, opts: RangeOptions = {}): Range {
  const mode = opts.mode ?? 'passage';
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const pinT = q.get('t') ? localMs(q.get('t')!) : NaN;
  const pinLapse = (q.get('lapse') ?? '').match(/^(firstlight|afternoon|sundown):([\d.]+)$/);
  const forceStill = q.has('still');
  const gov = governor();
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isStill = () => forceStill || reduced || innerWidth < 960 || gov.tier >= 4;

  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let u = {} as U;
  let landTex: WebGLTexture | null = null;
  let landMode = 0;
  let landRow: Uint8Array | null = null;
  let destroyed = false;
  let visible = false;
  let raf = 0;
  let cssW = 0;
  let cssH = 0;
  let lapse: LapseName | null = null;
  let clock = 0; // seconds into the current pass of the replay
  let lastNow = 0;
  let lastDraw = 0;
  let instant = Number.isFinite(pinT) ? pinT : LAPSES.sundown.still;
  let from: number | null = null; // ground: the instant being faded out of
  let fadeStart = 0;
  let dirty = true;
  let lastInk = '';
  let lastInkSky = '';
  let draws = 0;
  const seed = Math.random() * 64;

  const view = (): RangeLayout => {
    const aspect = cssW / Math.max(1, cssH);
    const hfov = opts.hfov ?? Math.min(42, Math.max(15, 40 * (aspect / 1.6)));
    const wide = clamp01((aspect - 0.9) / 0.5);
    const focus = lapse ? LAPSES[lapse].focus : 271;
    const yaw = opts.yaw ?? focus + (271 - focus) * wide;
    const ppx = cssW / hfov;
    const horizonY = cssH * (opts.horizon ?? (mode === 'passage' ? 0.72 : 0.6));
    const ex = opts.exaggerate ?? EXAGGERATE;
    return { horizonY, landTopY: horizonY - LAND_TOP_DEG * ppx * ex, pxPerDegX: ppx, pxPerDegY: ppx * ex, yaw, hfov };
  };

  const ready = (async () => {
    const [a, b] = await loadRelief();
    if (destroyed) return;
    init(a, b);
    canvas.style.opacity = '1';
    dirty = true;
    kick();
  })().catch((e) => {
    console.error(e);
  });

  function tex(unit: number, filter: number, wrap: number): WebGLTexture {
    const g = gl!;
    const t = g.createTexture()!;
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter === g.NEAREST ? g.NEAREST : g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wrap);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, wrap);
    return t;
  }

  function init(a: ImageBitmap, b: ImageBitmap): void {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) return;
    const g = gl;
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    const quad = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quad);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);

    // the baked noise (unit 3)
    const N = 512;
    const noise = tex(3, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    const fbo = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, noise, 0);
    const bake = link(g, BAKE_FS);
    g.useProgram(bake);
    g.uniform2f(g.getUniformLocation(bake, 'uSize'), N, N);
    g.viewport(0, 0, N, N);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.deleteFramebuffer(fbo);
    g.deleteProgram(bake);
    g.generateMipmap(g.TEXTURE_2D);
    const aniso = g.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));

    // the relief (units 0 and 1), the skyline (2), the land's row (4)
    tex(0, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB8, g.RGB, g.UNSIGNED_BYTE, a);
    tex(1, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB8, g.RGB, g.UNSIGNED_BYTE, b);
    tex(2, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.R32F, LINE.length, 1, 0, g.RED, g.FLOAT, LINE);
    landTex = tex(4, g.LINEAR, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([120, 110, 80, 255]));
    if (landRow) uploadLand();

    prog = link(g, FS);
    g.useProgram(prog);
    for (const name of UNIFORMS) u[name] = g.getUniformLocation(prog, name);
    g.uniform1i(u.uA, 0);
    g.uniform1i(u.uB, 1);
    g.uniform1i(u.uLine, 2);
    g.uniform1i(u.uNoise, 3);
    g.uniform1i(u.uLand, 4);
    g.uniform4f(u.uPano, PANO.bearing_from, PANO.step_deg, PANO.angle_to, PANO.angle_step_deg);
    g.uniform2f(u.uPanoSize, PANO.width, PANO.height);
    g.uniform4f(u.uCode, PANO.d_min_m, Math.log(PANO.d_max_m / PANO.d_min_m), PANO.encoding.z_min, PANO.encoding.z_max - PANO.encoding.z_min);
    g.uniform1f(u.uEye, VIEWPOINT.eye_m);
    g.uniform1fv(u.uLight, new Float32Array(EAST_HORIZON));
    g.uniform1f(u.uSeed, seed);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    size();
  }

  function uploadLand(): void {
    if (!gl || !landTex || !landRow) return;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, landTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, landRow.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, landRow);
  }

  function size(): void {
    const r = canvas.getBoundingClientRect();
    cssW = Math.max(1, r.width);
    cssH = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const tier = [1, 0.85, 0.7, 0.55, 0.7][Math.min(4, Math.max(0, gov.tier))];
    const scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (cssW * cssH))) * tier;
    const w = Math.max(2, Math.round(cssW * scale));
    const h = Math.max(2, Math.round(cssH * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    dirty = true;
  }

  function draw(look: Look, fade: number): void {
    const g = gl!;
    const v = view();
    const k = canvas.width / cssW;
    g.viewport(0, 0, canvas.width, canvas.height);
    g.uniform2f(u.uRes, canvas.width, canvas.height);
    g.uniform4f(u.uView, v.yaw, v.hfov, v.horizonY * k, v.pxPerDegY * k);
    g.uniform1f(u.uFade, fade);
    g.uniform3fv(u.uSunDir, look.sunDir);
    g.uniform4f(u.uSun, look.sunAz, look.sunAlt, look.sunRadius, look.discK);
    g.uniform3fv(u.uSunCol, look.sunCol);
    g.uniform3fv(u.uAmbCol, look.ambCol);
    g.uniform1f(u.uEast, look.east);
    g.uniform3fv(u.uSkyTop, look.skyTop);
    g.uniform3fv(u.uSkyHor, look.skyHor);
    g.uniform1f(u.uTurb, look.turb);
    g.uniform3fv(u.uGlowCol, look.glowCol);
    g.uniform4fv(u.uGlow, look.glow);
    g.uniform3fv(u.uArchCol, look.archCol);
    g.uniform3fv(u.uArch, look.arch);
    g.uniform3fv(u.uBeltCol, look.beltCol);
    g.uniform3fv(u.uShadowCol, look.shadowCol);
    g.uniform4fv(u.uBelt, look.belt);
    g.uniform3fv(u.uHazeCol, look.hazeCol);
    g.uniform4fv(u.uHaze, look.haze);
    g.uniform1f(u.uRays, look.rays);
    g.uniform4fv(u.uCloud, look.cloud);
    g.uniform2fv(u.uWind, look.wind);
    g.uniform2fv(u.uWindDir, look.windDir);
    g.uniform3fv(u.uCloudLit, look.cloudLit);
    g.uniform3fv(u.uCloudDark, look.cloudDark);
    g.uniform3fv(u.uCloudRim, look.cloudRim);
    g.uniform4f(u.uLandA, landMode, LAND_TOP_DEG, LAND_FADE_DEG, 0);
    g.uniform3fv(u.uLandLight, look.landLight);
    g.uniform1f(u.uDetail, gov.tier >= 3 ? 0 : 1);
    if (fade < 1) g.enable(g.BLEND);
    else g.disable(g.BLEND);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    draws++;
  }

  function announce(look: Look): void {
    if (look.ink !== lastInk) {
      lastInk = look.ink;
      canvas.parentElement?.style.setProperty('--range-ink', look.ink);
    }
    if (look.inkSky !== lastInkSky) {
      lastInkSky = look.inkSky;
      canvas.parentElement?.style.setProperty('--range-ink-sky', look.inkSky);
    }
    opts.onInstant?.(look.ms, { az: look.sunAz, alt: look.sunAlt });
  }

  /** One frame. Returns whether another is wanted. */
  function frame(now: number): boolean {
    if (!gl || !prog) return false;
    const yaw = view().yaw;
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
    lastNow = now;

    if (lapse && !Number.isFinite(pinT)) {
      const L = LAPSES[lapse];
      const pin = pinLapse && pinLapse[1] === lapse ? clamp01(Number(pinLapse[2])) : null;
      if (pin !== null || isStill()) {
        if (!dirty) return false;
        instant = pin !== null ? L.from + (L.to - L.from) * pin : L.still;
        const look = lookAt(instant, yaw);
        draw(look, 1);
        announce(look);
        dirty = false;
        return false;
      }
      clock += dt;
      if (clock >= L.seconds + LOOP_FADE_S) clock -= L.seconds + LOOP_FADE_S;
      if (clock <= L.seconds) {
        instant = L.from + (L.to - L.from) * (clock / L.seconds);
        const look = lookAt(instant, yaw);
        draw(look, 1);
        announce(look);
      } else {
        // the loop: the last frame, and the first coming up over it
        const kf = (clock - L.seconds) / LOOP_FADE_S;
        draw(lookAt(L.to, yaw), 1);
        const first = lookAt(L.from, yaw);
        draw(first, kf * kf * (3 - 2 * kf));
        announce(kf > 0.5 ? first : lookAt(L.to, yaw));
      }
      dirty = false;
      return true;
    }

    // held at an instant; a change of instant is a short cross-fade
    if (from !== null) {
      const kf = clamp01((now - fadeStart) / 900);
      draw(lookAt(from, yaw), 1);
      const look = lookAt(instant, yaw);
      draw(look, kf * kf * (3 - 2 * kf));
      if (kf >= 1) {
        from = null;
        announce(look);
      }
      dirty = false;
      return from !== null;
    }
    if (!dirty) return false;
    const look = lookAt(instant, yaw);
    draw(look, 1);
    announce(look);
    dirty = false;
    return false;
  }

  function tick(now: number): void {
    raf = 0;
    if (destroyed || !visible || document.hidden) return;
    // 60 frames a second at the full tiers, 30 from tier 2
    const gap = gov.tier >= 2 ? 30 : 13;
    if (now - lastDraw < gap) {
      raf = requestAnimationFrame(tick);
      return;
    }
    if (opts.reportFrames && lastDraw && lapse) gov.frame(now - lastDraw, now);
    lastDraw = now;
    if (frame(now)) raf = requestAnimationFrame(tick);
    else lastNow = 0;
  }
  function kick(): void {
    if (!raf && !destroyed && visible && !document.hidden && gl) raf = requestAnimationFrame(tick);
  }

  // ---- the peak finder
  let finderEl: HTMLElement | null = null;
  let finderLine: HTMLElement | null = null;
  let finderText: HTMLElement | null = null;
  const peakAt = (x: number, y: number): Peak | null => {
    const v = view();
    const bearing = v.yaw + (x / cssW - 0.5) * v.hfov;
    const e = (v.horizonY - y) / v.pxPerDegY;
    if (bearing < PANO.bearing_from || bearing > PANO.bearing_to) return null;
    // on the range: from its foot to a little above the skyline at the pointer
    if (e < LAND_TOP_DEG || e > skylineAt(bearing) + 46 / v.pxPerDegY) return null;
    let best: Peak | null = null;
    let bd = 1.4;
    for (const p of PEAKS) {
      const d = Math.abs(p.bearing_deg - bearing);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  const onMove = (ev: PointerEvent) => {
    if (!finderEl || !finderLine || !finderText) return;
    const r = canvas.getBoundingClientRect();
    const p = ev.pointerType === 'touch' ? null : peakAt(ev.clientX - r.left, ev.clientY - r.top);
    if (!p) {
      finderEl.style.opacity = '0';
      return;
    }
    const v = view();
    const x = ((p.bearing_deg - v.yaw) / v.hfov + 0.5) * cssW;
    const y = v.horizonY - p.angle_deg * v.pxPerDegY;
    const lift = 54;
    finderLine.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - lift)}px)`;
    finderLine.style.height = `${lift - 5}px`;
    finderText.innerHTML = `<b style="font-weight:600">${p.name}</b>&ensp;${p.height_ft.toLocaleString('en-US')} ft&ensp;·&ensp;${p.distance_mi.toFixed(1)} mi`;
    const leftSide = x > cssW - 280;
    finderText.style.transform = `translate(${Math.round(x + (leftSide ? -8 : 8))}px, ${Math.round(y - lift - 7)}px)` + (leftSide ? ' translateX(-100%)' : '');
    finderEl.style.opacity = '1';
  };
  const onLeave = () => {
    if (finderEl) finderEl.style.opacity = '0';
  };
  const host = canvas.parentElement;
  if ((opts.finder ?? mode === 'passage') && host) {
    finderEl = document.createElement('div');
    finderEl.setAttribute('aria-hidden', 'true');
    finderEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;color:var(--range-ink,#101a2c);z-index:2;overflow:hidden';
    finderLine = document.createElement('i');
    finderLine.style.cssText = 'position:absolute;left:0;top:0;width:1px;background:currentColor;opacity:.85';
    finderText = document.createElement('span');
    finderText.style.cssText =
      "position:absolute;left:0;top:0;white-space:nowrap;font:400 13px/1 ui-sans-serif,system-ui,-apple-system,'Helvetica Neue',sans-serif;letter-spacing:.01em";
    finderEl.append(finderLine, finderText);
    host.append(finderEl);
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
  }

  // ---- what wakes it
  const ro = new ResizeObserver(() => {
    if (!gl) return;
    size();
    kick();
  });
  ro.observe(canvas);
  const io = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      lastNow = 0;
      lastDraw = 0;
      if (visible) kick();
      else onLeave();
    },
    { rootMargin: '0px' },
  );
  io.observe(canvas);
  const onVis = () => {
    lastNow = 0;
    lastDraw = 0;
    kick();
  };
  document.addEventListener('visibilitychange', onVis);
  gov.onChange(() => {
    if (destroyed || !gl) return;
    size();
    kick();
  });
  canvas.style.transition = 'opacity .5s ease';
  canvas.style.opacity = '0';

  return {
    ready,
    setInstant(when) {
      if (Number.isFinite(pinT)) return;
      const ms = typeof when === 'string' ? localMs(when) : +when;
      if (!Number.isFinite(ms)) return;
      if (lapse === null && gl && !dirty && Math.abs(ms - instant) > 1000 && !isStill()) {
        from = instant;
        fadeStart = performance.now();
      }
      lapse = null;
      instant = ms;
      dirty = true;
      kick();
    },
    lapse(name) {
      lapse = name;
      clock = 0;
      from = null;
      dirty = true;
      lastNow = 0;
      kick();
    },
    setLand(land) {
      if (land === 'soft') {
        landMode = 0;
      } else {
        const n = 512;
        const row = new Uint8Array(n * 4);
        for (let i = 0; i < n; i++) {
          const c = land((i + 0.5) / n);
          row[i * 4] = c[0];
          row[i * 4 + 1] = c[1];
          row[i * 4 + 2] = c[2];
          row[i * 4 + 3] = 255;
        }
        landRow = row;
        landMode = 1;
        uploadLand();
      }
      dirty = true;
      kick();
    },
    layout: view,
    peakAt,
    stats: () => ({ draws, clock, instant }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      host?.removeEventListener('pointermove', onMove);
      host?.removeEventListener('pointerleave', onLeave);
      finderEl?.remove();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
    },
  };
}
