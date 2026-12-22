// The living sea: the ground of the Sand to sea room's last two acts (Mallorca and Cinque Terre), drawn from straight
// above on one canvas behind the page, which scrolls over it. It continues the greening's foot (the flat deep blue
// SEA_DEEP, seen from above) and runs through four stretches (regimes) down the page:
//
//   mallorca     deep clear water moving on the wind modelled for Cap de Formentor on 6 April 2025 (replayed, 10 am to
//                10 pm local, an hour every 4 s): swell lines running downwind, wind ripple in the gusts' patches,
//                soft sun glitter, slow fields of lighter and darker blue, whitecap streaks when the gusts are up
//   lighthouse   the night sea of the lighthouse photograph; the light's four beams turn once in 20 s about a lamp off
//                the top right of the column (the published character: a group of 4 flashes every 20 s)
//   cinque       the Ligurian green-blue, warming as the sun drops at Monterosso on 11 April 2025 (the sun's height
//                and bearing computed, mid-afternoon at its top to just before sunset at its foot); calmer water, as
//                the modelled wind there died that evening
//   ending       one full screen: the sun's glitter as a gold road across the water, narrowing and reddening as the
//                sun goes down over 20 s on the ending's own clock, then dusk, then the blue hour of the lighthouse
//                photograph, where it holds. It plays from its start each time the ending comes on screen.
//
// The page is laid out with west at the top and north to the right (the way you face to watch the sun set over the
// sea), so the wind (from 285 degrees) runs the swell down the page and the sun's road runs up it.
//
// The sea is one fragment shader (_sand-to-sea-sea-glsl.ts) computing each pixel from (where, when): a sum of plain
// waves travelling downwind, each at the speed deep water gives its length. What changes down the page is a small
// table of states (the colours, the sun, the night) built here from the regimes; the same table answers
// seaGroundAt() for the rail's ink. It is one sea from the window's left edge to its right, the rail included: the
// same waves and the same light everywhere; behind words only its brightest things are held down.
//
// What the visitor does to it is simulated (components/room/water-sim.ts, shared with other rooms' water): the
// pointer's path presses a furrow into a height field and a click drops a stone; the disturbance spreads as real
// ripples do (long waves outrunning short ones), comes back off the photographs' edges, stays where it is on the page
// while the page scrolls, and its slope is added to the sea's own before anything is lit. SEA_WATER and the two
// lines under it are this room's tuning.
//
// API:
//   const sea = mountSea(hostEl, {
//     getTop: () => number,              // the sea's top, viewport px (read once a frame)
//     layout: () => SeaLayout,           // length, regimes, rail, photographs and the title's box (read on relayout)
//     anchored?: number,                 // hostEl is the sea's own box: the canvas rides the page inside it, reaching
//                                        // this share of a screen past the window; without it hostEl is a fixed layer
//     pointer?: boolean,                 // the pointer leaves a wake on the water, a click drops a stone (water-sim.ts)
//     govern?: boolean, reducedMotion?: boolean,
//     onFrame?: (r: SeaReadout) => void, // the replayed hour's wind, the ending's sun, the foot's colour now
//   });
//   sea.setVisible(bool) / sea.update() / sea.relayout() / sea.destroy() / sea.groundAt(y)
//
// Resolution: device pixels (2x on Jack's Mac) at tier 0, because the glitter and the wind ripple are a pixel or two
// wide and go to mush at half that; nothing is computed under a photograph (their boxes are passed in and the shader
// leaves at its first lines), so the work is the rail's strip, the gutters and the gaps, and the ending's one screen.
// The governor steps it down: 0.75, 0.5, 0.5 at 30 fps, then a still frame.
//
// Debug: ?stage=<0..1> (the lab page scrolls there), ?t=<s> pins the clock (and the ending's), ?sun=<degrees> pins
// the ending's sun, ?beam=<0..1> pins the beam's turn, ?tier=<0..4>, ?still, ?perf, ?debug=1 (flat) / 2 (slopes) /
// 3 (the simulated water's slope alone) / 4 (its height field, walls dark).

import { VS, FS, LUT_COLS, MAX_RECTS, MAX_CALM, WORD_KNEE, WORD_TOP, WAVE_N } from './_sand-to-sea-sea-glsl';
import { createWaterSim, type WaterSim } from '../../components/room/water-sim';
import record from './_sand-to-sea-sea-record.json';
import { governor } from '../../components/room/governor';

// ---------------------------------------------------------------- the words (Jack's words (2026-10-19, the wording page))
export const WORDS = {
  /** the lab's only: the room's ending no longer shows the title or the way back (Jack, 2026-10-19) */
  title: 'The last sunset',
  line: 'Monterosso, April 11, 2025.',
  back: 'Back to the lighthouse',
  /** the Mallorca readout: the replayed hour's wind */
  wind: (hour: number, mph: number, from: number, gust: number) => `Cap de Formentor, 6 April 2025, ${fmtHour(hour)}: wind ${Math.round(mph)} mph from the ${compass(from)}, gusts ${Math.round(gust)} (modelled)`,
  /** the light's character, as published */
  light: 'The light at Cap de Formentor: a group of four flashes every 20 seconds, 689 ft above the sea.',
  /** the ending's readout */
  sun: (alt: number) => (alt > -0.833 ? `Sun ${alt.toFixed(1)}° above the horizon, bearing ${Math.round(SUNSET.azimuth)}° (computed)` : `Sunset at Monterosso: ${SUNSET.local} (computed)`),
};
function fmtHour(h: number): string {
  const hh = ((Math.floor(h) % 24) + 24) % 24;
  return hh === 0 ? 'midnight' : hh === 12 ? 'noon' : hh < 12 ? `${hh} am` : `${hh - 12} pm`;
}
const compass = (deg: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];

// ---------------------------------------------------------------- colours
type RGB = [number, number, number];
const hexRGB = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const unlin = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const L = (hex: string, k = 1): RGB => hexRGB(hex).map((v) => lin(v) * k) as RGB;
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, unlin(v))) * 255).toString(16).padStart(2, '0')).join('');

/** the flat colour at the top seam: the greening's foot (its SEA_DEEP) */
export const SEA_DEEP = '#08325f';
/** the ink for words on the sea (the room's light ink) */
export const INK_LIGHT = '#f7f1e6';

// ---------------------------------------------------------------- the sun, computed
const RAD = Math.PI / 180;
/** The sun's altitude (degrees, with refraction near the horizon) and azimuth (degrees from north, clockwise) at a
 *  moment (UTC ms) and place: the NOAA solar position equations. */
export function sunAt(ms: number, lat: number, lon: number): { alt: number; az: number; geo: number } {
  const jd = ms / 86400000 + 2440587.5, T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
  const om = 125.04 - 1934.136 * T;
  const lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(om * RAD);
  const dec = Math.asin(Math.sin(eps * RAD) * Math.sin(lam * RAD)) / RAD;
  const y = Math.tan((eps / 2) * RAD) ** 2;
  const eot = 4 * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD)) / RAD;
  const mins = ((ms / 60000) % 1440 + 1440) % 1440;
  const tst = (((mins + eot + 4 * lon) % 1440) + 1440) % 1440;
  const ha = tst / 4 - 180;
  const cz = Math.sin(lat * RAD) * Math.sin(dec * RAD) + Math.cos(lat * RAD) * Math.cos(dec * RAD) * Math.cos(ha * RAD);
  const zen = Math.acos(Math.min(1, Math.max(-1, cz))) / RAD;
  let az = Math.acos(Math.min(1, Math.max(-1, (Math.sin(lat * RAD) * cz - Math.sin(dec * RAD)) / (Math.cos(lat * RAD) * Math.sin(zen * RAD))))) / RAD;
  az = ha > 0 ? (az + 180) % 360 : (540 - az) % 360;
  const el = 90 - zen;
  let refr = 0;
  if (el > 85) refr = 0;
  else if (el > 5) refr = (58.1 / Math.tan(el * RAD) - 0.07 / Math.tan(el * RAD) ** 3 + 0.000086 / Math.tan(el * RAD) ** 5) / 3600;
  else if (el > -0.575) refr = (1735 + el * (-518.2 + el * (103.4 + el * (-12.79 + el * 0.711)))) / 3600;
  else refr = -20.774 / Math.tan(el * RAD) / 3600;
  return { alt: el + refr, az, geo: el };
}
const MONTEROSSO = { lat: 44.146, lon: 9.654 };
const FORMENTOR = { lat: 39.96, lon: 3.21 };
/** 11 April 2025 at Monterosso (CEST, UTC + 2) */
const CT_DAY = Date.UTC(2025, 3, 11);
const ctSun = (localHour: number) => sunAt(CT_DAY + (localHour - 2) * 3600000, MONTEROSSO.lat, MONTEROSSO.lon);
/** the moment the sun's upper limb meets the sea horizon (centre 0.833 degrees below it, geometric), and where */
export const SUNSET = (() => {
  // (the convention: the centre 0.833 degrees below the horizon before refraction)
  let a = 18, b = 21.5;
  const f = (h: number) => ctSun(h).geo + 0.833;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
  const h = (a + b) / 2, hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  return { hour: h, local: `${hh - 12}:${String(mm).padStart(2, '0')} pm`, azimuth: ctSun(h).az };
})();
/** the Cinque Terre stretch runs from this local hour (mid-afternoon) to the moment the sun stands EVENING_END_ALT up */
const CT_FROM_H = 15.5;
const END_ALT0 = 7, END_ALT1 = -0.833, END_ALT2 = -6;
const hourAtAlt = (alt: number) => { let a = 15, b = 21.5; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (ctSun(m).alt > alt) a = m; else b = m; } return (a + b) / 2; };
const CT_TO_H = hourAtAlt(END_ALT0);
/** the ending: END_DOWN_S for the sun to go from END_ALT0 to the horizon, END_DUSK_S more to the blue hour */
export const END_DOWN_S = 20, END_DUSK_S = 9;

// ---------------------------------------------------------------- the wind, replayed
interface Hourly { time: string[]; wind_speed_10m: number[]; wind_direction_10m: number[]; wind_gusts_10m: number[] }
const WH = (record.wind as unknown as Record<string, { hourly: Hourly }>)[record.wind.used].hourly;
const w0 = WH.time.indexOf('2025-04-06T08:00');
/** 08:00 to 20:00 UTC on 6 April (10 am to 10 pm at the cape): mph, from (degrees), gusts */
const WIND = Array.from({ length: 13 }, (_, i) => ({ utc: 8 + i, mph: WH.wind_speed_10m[w0 + i], from: WH.wind_direction_10m[w0 + i], gust: WH.wind_gusts_10m[w0 + i] }));
/** the hour the swell's direction is taken at: 18:00 UTC, the hour of the lighthouse photograph */
export const WIND_AT = WIND[10];
export const WIND_HOUR_S = 4;
/** the clock starts at 5 pm UTC, the gusts up */
const T0 = 8.6 * WIND_HOUR_S;
const STILL_T = 9.4 * WIND_HOUR_S;
function windAt(t: number) {
  // out and back (10 am to 10 pm, then back down the afternoon), so the replay never jumps
  const n = WIND.length - 1, x = (((t / WIND_HOUR_S) % (2 * n)) + 2 * n) % (2 * n), h = x <= n ? x : 2 * n - x;
  const k = Math.min(n - 1, Math.floor(h)), f = h - k;
  const a = WIND[k], b = WIND[k + 1];
  return { hour: a.utc + f + 2, mph: a.mph + (b.mph - a.mph) * f, from: a.from + (b.from - a.from) * f, gust: a.gust + (b.gust - a.gust) * f };
}
const MW = (record as unknown as { wind_monterosso: { hourly: Hourly } }).wind_monterosso.hourly;
/** Monterosso's modelled wind, mph, at a local hour on 11 April */
const ctWind = (localHour: number) => { const u = Math.min(22, Math.max(0, localHour - 2)), k = Math.floor(u), f = u - k; return MW.wind_speed_10m[k] * (1 - f) + MW.wind_speed_10m[k + 1] * f; };

// ---------------------------------------------------------------- the states
/** What the water is at one place down the page (colours linear). */
interface State {
  deep: RGB; light: RGB; sky: RGB; sun: RGB; tint: RGB;
  night: number; beam: number; glit: number; roadW: number; low: number; foam: number; tintK: number; az: number;
  wind: number; replay: number; gust: number; end: number; refl: number;
}
const NUM: (keyof State)[] = ['night', 'beam', 'glit', 'roadW', 'low', 'foam', 'tintK', 'az', 'wind', 'replay', 'gust', 'end', 'refl'];
const COL: (keyof State)[] = ['deep', 'light', 'sky', 'sun', 'tint'];
const mixS = (a: State, b: State, f: number): State => {
  const o = { ...a } as unknown as Record<string, unknown>;
  for (const k of NUM) o[k] = (a[k] as number) * (1 - f) + (b[k] as number) * f;
  for (const k of COL) o[k] = (a[k] as RGB).map((v, i) => v * (1 - f) + (b[k] as RGB)[i] * f);
  return o as unknown as State;
};
const base = { night: 0, beam: 0, glit: 0, roadW: 2400, low: 0, foam: 0, tintK: 0, az: 270, wind: 1, replay: 0, gust: 0, end: 0, refl: 1 };

/** Mallorca by day. DSC_6059 (Formentor, 6 April 2025): its sea, dark to light #022b5a #063364 #124178, its sky
 *  #6498d4; DSC_5994 (the cove): the turquoise #206c75 to #1fa9bb in the water lifted thin on the crests; DSC_6232:
 *  the dark sea #00182b to #001f37 in the fields of shadow. The sun where it stood at the cape at 5 pm local. */
const mSun = sunAt(Date.UTC(2025, 3, 6, 15), FORMENTOR.lat, FORMENTOR.lon);
// (the faces take little of the sky: seen from straight above the water is its own blue, not the sky's grey-blue;
// the glitter is small and white, DSC_6232)
const DAY: State = { ...base, deep: L('#03285a'), light: L('#0d4f9e'), sky: L('#4f8fe0'), sun: L('#fff4de'), tint: L('#001a33'), glit: 0.06, roadW: 7000, low: 0, foam: 1, tintK: 0.5, az: mSun.az, replay: 1, refl: 0.2 };
/** The lighthouse at night. LighthouseLongExposure (6 April 2025, the blue hour): its sea #021f3e to #01254f, the sky
 *  low over it #3a6d94 and above #86a1ca. */
const NIGHT: State = { ...base, deep: L('#011a36'), light: L('#0a3765'), sky: L('#3a6d94', 0.55), sun: L('#86a1ca'), tint: L('#000d1c'), night: 1, beam: 1, foam: 0.6, tintK: 0.5, az: 290, wind: 0.8, gust: 0.5 };
/** The evening at Monterosso by the sun's height. DSC_6749 and DSC_6742 (11 April 2025): the green-blue #378190
 *  #488393 #5898a6 and the pale sky in it #89aebc; DSC_6824 (the last sunset): rose #e0aa9b #f7c3a6, gold #ffe9b8
 *  #ffc693, slate #828088; then the lighthouse photograph's blue hour again. */
const EVE: { alt: number; s: Omit<State, 'az' | 'wind' | 'end' | 'refl'> & { refl?: number } }[] = [
  { alt: 40, s: { ...base, deep: L('#145a6c'), light: L('#3f97a6'), sky: L('#a9cfe0'), sun: L('#fff6e0'), tint: L('#0d4353'), glit: 0.6, roadW: 2000, low: 0.15, foam: 0.3, tintK: 0.4 } },
  { alt: 16, s: { ...base, deep: L('#103f52'), light: L('#3a8591'), sky: L('#e6d2a0'), sun: L('#ffe2a4'), tint: L('#15485e'), glit: 0.85, roadW: 1100, low: 0.5, foam: 0.1, tintK: 0.22 } },
  // (the last sunset, DSC_6824: its darks and its saturation, not an average of it. Deep blue-black water; the glow
  // (orange, then rose) only in the faces tilted toward it; violet in the faces tilted away.)
  { alt: 7, s: { ...base, deep: L('#0f2038'), light: L('#2c3f66'), sky: L('#f6a66e'), sun: L('#ffc76e'), tint: L('#3c3a72'), glit: 1.0, roadW: 900, low: 0.8, tintK: 0.36 } },
  { alt: 2.5, s: { ...base, deep: L('#0e1932'), light: L('#2a3160'), sky: L('#f48a62'), sun: L('#ff9d4a'), tint: L('#42357a'), glit: 1.0, roadW: 620, low: 0.95, tintK: 0.4 } },
  { alt: -0.833, s: { ...base, deep: L('#0c152e'), light: L('#262a58'), sky: L('#e0667a'), sun: L('#ff6a36'), tint: L('#3a2f72'), glit: 0.6, roadW: 380, low: 1, tintK: 0.36 } },
  { alt: -3, s: { ...base, deep: L('#10264a'), light: L('#27446f'), sky: L('#7f86a8'), sun: L('#ff5a30'), tint: L('#4c5580'), glit: 0, roadW: 160, low: 1, tintK: 0.3, night: 0.5 } },
  { alt: -6, s: { ...base, deep: L('#011d3b'), light: L('#0c3a6a'), sky: L('#3a6d94', 0.7), sun: L('#86a1ca'), tint: L('#000f20'), glit: 0, roadW: 160, low: 1, tintK: 0.45, night: 0.9 } },
];
/** the evening's state for a sun at alt degrees, bearing az, and a wind of mph */
function evening(alt: number, az: number, mph: number, end = 0): State {
  let i = 0;
  while (i < EVE.length - 2 && alt < EVE[i + 1].alt) i++;
  const a = EVE[i], b = EVE[i + 1];
  const f = Math.min(1, Math.max(0, (a.alt - alt) / (a.alt - b.alt)));
  const s = mixS({ ...a.s, az: 0, wind: 0, end: 0 } as State, { ...b.s, az: 0, wind: 0, end: 0 } as State, f);
  return { ...s, az, wind: Math.min(1, 0.14 + mph / 20), end, refl: 1 };
}
/** the ending's state at s seconds on its own clock (or at a pinned sun) */
export function endingAlt(s: number): number {
  if (s <= END_DOWN_S) return END_ALT0 + (END_ALT1 - END_ALT0) * Math.max(0, s / END_DOWN_S);
  const k = Math.min(1, (s - END_DOWN_S) / END_DUSK_S);
  return END_ALT1 + (END_ALT2 - END_ALT1) * (k * (2 - k));
}
const endingState = (alt: number): State => evening(alt, SUNSET.azimuth, ctWind(SUNSET.hour), 1);

export type SeaKind = 'mallorca' | 'lighthouse' | 'cinque' | 'ending';
export interface SeaRegime { from: number; to: number; kind: SeaKind }
/** Where things are, in px: `length`, the regimes and the photographs' boxes are measured down the sea from its top;
 *  x from the window's left. */
export interface SeaLayout {
  width: number;                    // the canvas: as wide as the window
  left: number;                     // how far the host's left edge is from the window's
  rail: number;                     // the rail's right edge (0: none)
  view: number;                     // the window's height
  length: number;                   // the sea's height
  regimes: SeaRegime[];
  photos?: [number, number, number, number][];   // left, top, right, foot of everything that covers the sea
  calm?: [number, number, number, number];       // the ending's words: left, right, top, foot
  calms?: [number, number, number, number][];    // more words on the water (labels, a story's lines): the same
  /** the Cinque Terre stretch's sun runs over this span (default: the 'cinque' regime's own) */
  cinqueSpan?: [number, number];
  lamp?: [number, number];          // the light: x, y; default off the top right of the lighthouse stretch
  /** the mean shoreline, px down the sea (the room: the greening's beach ends on it; the sea draws the beach face,
   *  the swash and the shallows from there). None: open water from the top. */
  shore?: number;
}

/** the state at y px down the sea, for a layout's regimes (the ending's own clock is not in it: its row is the
 *  ending's start) */
function stateAt(y: number, lay: SeaLayout): State {
  const rs = lay.regimes;
  if (!rs.length) return DAY;
  const B = Math.max(60, lay.view * 0.26);
  let out: State | null = null, wsum = 0;
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i];
    const s0 = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    // (into the ending the change is quicker: its screen is the ending's alone)
    const bi = r.kind === 'ending' ? B * 0.6 : B, bo = rs[i + 1]?.kind === 'ending' ? B * 0.6 : B;
    const w = (i === 0 ? 1 : s0(y, r.from - bi, r.from + bi)) * (i === rs.length - 1 ? 1 : 1 - s0(y, r.to - bo, r.to + bo));
    if (w <= 0) continue;
    let s: State;
    if (r.kind === 'mallorca') s = DAY;
    else if (r.kind === 'lighthouse') s = NIGHT;
    else if (r.kind === 'cinque') {
      const cs = lay.cinqueSpan ?? [r.from, r.to];
      const f = Math.min(1, Math.max(0, (y - cs[0]) / Math.max(1, cs[1] - cs[0])));
      const h = CT_FROM_H + (CT_TO_H - CT_FROM_H) * f, sn = ctSun(h);
      s = evening(sn.alt, sn.az, ctWind(h));
    } else s = endingState(END_ALT0);
    out = out ? mixS(out, s, w / (wsum + w)) : s;
    wsum += w;
  }
  return out ?? DAY;
}
/** the mean ground under the rail for a state: the open water's mean (the sea is one sea), with what the shader
 *  does behind words (its brightest things held down: the knee) and a margin for the lit faces and the light's loom,
 *  so the ink chosen from this is right on the painted water at its lightest */
function railGround(s: State): RGB {
  const LOOM: RGB = [0.03, 0.045, 0.07];
  const d = meanGround(s).map((v, i) => v * 1.25 + LOOM[i] * s.beam) as RGB;
  const l = lum(d), lc = l <= WORD_KNEE ? l : WORD_KNEE + (WORD_TOP - WORD_KNEE) * (1 - Math.exp(-(l - WORD_KNEE) / (WORD_TOP - WORD_KNEE)));
  return d.map((v) => (v * lc) / Math.max(l, 1e-5)) as RGB;
}
/** the water's mean colour in the open column for a state (what the foot settles to), linear */
function meanGround(s: State): RGB {
  const c = s.deep.map((v, i) => v + (s.light[i] - v) * 0.25) as RGB;
  // (the sky in the tilted faces: the glow in half of them, the far sky in the other half)
  // (measured against the painted ending, October 5: its median, not its mean, which the sun's road lifts; a foot
  // in the mean's colour lay under the dark water like a pale veil)
  const k = 0.045 * s.refl * (1 + s.low);
  return c.map((v, i) => v + ((s.sky[i] + s.tint[i]) / 2 - v) * k) as RGB;
}
/** west up, north right: a compass bearing as a page direction */
const pageDir = (az: number): [number, number] => [Math.cos(az * RAD), Math.sin(az * RAD)];

export interface SeaReadout {
  /** the replayed hour at the cape (local), its wind (mph), where from (degrees), gusts */
  hour: number; mph: number; from: number; gust: number;
  /** the ending: seconds on its clock, the sun's height, whether the blue hour has come */
  endS: number; alt: number; blueHour: boolean;
  /** the colour at the sea's foot now, sRGB hex (for whatever ground follows it) */
  foot: string;
}
export interface SeaOptions {
  getTop: () => number;
  layout: () => SeaLayout;
  anchored?: number;
  pointer?: boolean;
  govern?: boolean;
  reducedMotion?: boolean;
  onFrame?: (r: SeaReadout) => void;
  /** the top seam fades to nothing over what lies under the canvas (the room's painted ground) */
  fade?: boolean;
  /** canvas px per CSS px behind the photographs (the ending and the lighthouse stretch take the device's, up to 2) */
  ratio?: number;
}
/** How the simulated water (components/room/water-sim.ts) is set for this sea: slow and long-lived, a sea seen from
 *  high up. A 60 px ripple travels at 54 px/s and its group at half that; a stone's rings are still crossing the
 *  window ten seconds on. */
export const SEA_WATER = { cell: 5, gravity: 300, damping: 0.1, viscosity: 0.003, radius: 10, rest: 28 };
/** the pointer's furrow and a stone: radius (px) and depth; and how much of the simulated slope the sea shows */
const WAKE = { radius: 10, depth: 0.6 }, STONE = { radius: 9, depth: 12 }, SIM_SHOWN = 5;
export interface SeaHandle {
  setVisible(v: boolean): void;
  update(): void;
  relayout(): void;
  destroy(): void;
  /** the mean ground under the rail at y px down the sea, sRGB hex (the ending's as it is now) */
  groundAt(y: number): string;
  readout(): SeaReadout;
}
/** The ground under the rail at y px down a sea laid out as `lay` (the ending at its start), sRGB hex: for the ink. */
export function seaGroundAt(y: number, lay: SeaLayout): string {
  const k = Math.min(1, Math.max(0, y / Math.max(1, lay.view * 0.14)));
  const kk = k * k * (3 - 2 * k);
  const g = railGround(stateAt(y, lay)).map(unlin), t = hexRGB(SEA_DEEP);
  return toHex(g.map((v, i) => lin(t[i] + (v - t[i]) * kk)) as RGB);
}
/** the colours at the two ends: the top seam, and the foot once the blue hour holds */
export const SEA_TOP = SEA_DEEP;
export const SEA_FOOT = toHex(meanGround(endingState(END_ALT2)));
/** the foot's colour at its lightest, while the sun goes down (for an ink that reads on it the whole time) */
export const SEA_FOOT_LIGHTEST = toHex([END_ALT0, 4.5, 2.5, 0.8, END_ALT1].map((al) => meanGround(endingState(al))).sort((x, y) => lum(y) - lum(x))[0]);

const TIERS = [{ scale: 1, fps: 0 }, { scale: 0.75, fps: 0 }, { scale: 0.5, fps: 0 }, { scale: 0.5, fps: 30 }, { scale: 0.5, fps: 30 }];
const NOISE = 512;
function bakeNoise(): Uint8Array {
  // white noise blurred (a periodic Gaussian, sigma 2 texels), each channel to mean 0.5, sd 0.17
  let s = 0x2545f491;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const N = NOISE, a = new Float32Array(N * N), b = new Float32Array(N * N), out = new Uint8Array(N * N * 4);
  const R = 6, sig = 2.0, ker: number[] = [];
  for (let k = -R; k <= R; k++) ker.push(Math.exp(-(k * k) / (2 * sig * sig)));
  const ks = ker.reduce((x, y) => x + y, 0);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < N * N; i++) a[i] = rnd();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (let k = -R; k <= R; k++) v += a[y * N + ((x + k + N) % N)] * ker[k + R]; b[y * N + x] = v / ks; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (let k = -R; k <= R; k++) v += b[((y + k + N) % N) * N + x] * ker[k + R]; a[y * N + x] = v / ks; }
    let m = 0, m2 = 0;
    for (let i = 0; i < N * N; i++) { m += a[i]; m2 += a[i] * a[i]; }
    m /= N * N;
    const sd = Math.sqrt(m2 / (N * N) - m * m);
    for (let i = 0; i < N * N; i++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, 0.5 + ((a[i] - m) / sd) * 0.17)) * 255);
  }
  return out;
}

/** The short waves, baked once: a random sea with a continuous directional spectrum on a tile of WAVE_N texels that
 *  repeats without a seam. Every wave the tile can hold between 10 and 90 texels long is in it, heading within a
 *  quarter turn of downwind (+x; the long ones nearly straight down it, the short ones spread wide), each with its
 *  own random phase, their heights falling as k^-2.6 past the peak at 34 texels: the slopes are smooth and mostly
 *  long, and what fine detail there is is low. RG: slope downwind and across; B: height; each in units of its rms
 *  (0.5 is zero, 1/9 a unit). An inverse FFT of the spectrum. */
function bakeWaves(): Uint8Array {
  const N = WAVE_N, M = N * N;
  let sd = 0x9e3779b9;
  const rnd = () => { sd ^= sd << 13; sd ^= sd >>> 17; sd ^= sd << 5; return ((sd >>> 0) + 0.5) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const hr = new Float64Array(M), hi = new Float64Array(M);
  const kp = (2 * Math.PI) / 34, kc = (2 * Math.PI) / 10;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const fx = i < N / 2 ? i : i - N, fy = j < N / 2 ? j : j - N;
    const kx = (2 * Math.PI * fx) / N, ky = (2 * Math.PI * fy) / N, k = Math.hypot(kx, ky);
    if (k === 0 || kx <= 0) continue;
    const c = kx / k;
    // (the long waves hold close to the wind, the short ones spread)
    const n = 1.5 + 4.5 * Math.exp(-((k / (2.2 * kp)) ** 2));
    const a = Math.pow(k, -2.6) * Math.exp(-((kp / k) ** 2) * 1.2) * Math.exp(-((k / kc) ** 4)) * Math.pow(c, n);
    hr[j * N + i] = gauss() * a;
    hi[j * N + i] = gauss() * a;
  }
  // an in-place radix-2 transform of one row or column
  const fft = (re: Float64Array, im: Float64Array, off: number, step: number) => {
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { const a = off + i * step, b = off + j * step; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; }
    }
    for (let len = 2; len <= N; len <<= 1) {
      const ang = (2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < N; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = off + (i + k) * step, b = off + (i + k + len / 2) * step;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  };
  const field = (mul: (kx: number, ky: number) => [number, number]): Float64Array => {
    const re = new Float64Array(M), im = new Float64Array(M);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const fx = i < N / 2 ? i : i - N, fy = j < N / 2 ? j : j - N;
      const [mr, mi] = mul((2 * Math.PI * fx) / N, (2 * Math.PI * fy) / N), o = j * N + i;
      re[o] = hr[o] * mr - hi[o] * mi; im[o] = hr[o] * mi + hi[o] * mr;
    }
    for (let j = 0; j < N; j++) fft(re, im, j * N, 1);
    for (let i = 0; i < N; i++) fft(re, im, i, N);
    let v = 0;
    for (let o = 0; o < M; o++) v += re[o] * re[o];
    const k = 1 / Math.sqrt(v / M);
    for (let o = 0; o < M; o++) re[o] *= k;
    return re;
  };
  const sx = field((kx) => [0, kx]), sy = field((_kx, ky) => [0, ky]), h = field(() => [1, 0]);
  // (the two slopes keep their true proportion: together they are one unit)
  let vx = 0, vy = 0;
  const out = new Uint8Array(M * 4);
  // the slope across the wind is smaller than the one along it by the spectrum's spread: measured from the fields'
  // own spectra (both were normalised above, so put the proportion back)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const fx = i < N / 2 ? i : i - N, fy = j < N / 2 ? j : j - N, o = j * N + i, p2 = hr[o] * hr[o] + hi[o] * hi[o];
    vx += p2 * fx * fx; vy += p2 * fy * fy;
  }
  const tot = Math.sqrt(vx + vy), ax = Math.sqrt(vx) / tot, ay = Math.sqrt(vy) / tot;
  const enc = (v: number) => Math.round(Math.min(1, Math.max(0, 0.5 + v / 9)) * 255);
  for (let o = 0; o < M; o++) { out[o * 4] = enc(sx[o] * ax); out[o * 4 + 1] = enc(sy[o] * ay); out[o * 4 + 2] = enc(h[o]); out[o * 4 + 3] = 255; }
  return out;
}

function readDebug() {
  const q = new URLSearchParams(location.search);
  const num = (k: string) => { const v = q.get(k); return v != null && v !== '' && isFinite(parseFloat(v)) ? parseFloat(v) : null; };
  return { t: num('t'), sun: num('sun'), beam: num('beam'), still: q.has('still'), perf: q.has('perf'), debug: num('debug') ?? 0, px: num('seapx') };
}

/** the light turns once in this many seconds (the published period); four beams 45 degrees apart */
export const LIGHT_PERIOD_S = 20;

export function mountSea(host: HTMLElement, opts: SeaOptions): SeaHandle {
  const dbg = readDebug();
  const reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const anchored = opts.anchored != null;
  const MARGIN = opts.anchored ?? 0;
  canvas.style.cssText = anchored ? 'position:absolute;top:0;left:0;display:block;pointer-events:none;will-change:transform;' : 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  canvas.width = canvas.height = 1;
  host.appendChild(canvas);
  let Lay: SeaLayout = opts.layout();
  const fallback = () => { canvas.style.background = `linear-gradient(${SEA_DEEP}, #052d5c 40%, #011a36 55%, #1a5061 75%, ${SEA_FOOT})`; };
  const readoutOf = (clock: number, endS: number, alt: number): SeaReadout => {
    const w = windAt(clock), es = endingState(alt);
    return { hour: w.hour, mph: w.mph, from: w.from, gust: w.gust, endS, alt, blueHour: alt <= END_ALT2 + 0.25, foot: toHex(meanGround(es)) };
  };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) {
    fallback();
    return { setVisible(v) { canvas.style.visibility = v ? '' : 'hidden'; }, update() {}, relayout() {}, destroy() { canvas.remove(); }, groundAt: (y) => seaGroundAt(y, Lay), readout: () => readoutOf(T0, 0, END_ALT0) };
  }
  const gov = governor();
  let tier = gov.tier;
  const timer = dbg.perf ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, FS);
  gl.compileShader(fs);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  let linked = false, failed = false;
  const checkLinked = (wait: boolean) => {
    if (linked || failed) return linked;
    if (!wait && par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('sea shader:', gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
      failed = true;
      fallback();
      return false;
    }
    linked = true;
    return true;
  };
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => { if (!U.has(n)) U.set(n, gl.getUniformLocation(prog, n)); return U.get(n)!; };

  const noiseTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE, NOISE, 0, gl.RGBA, gl.UNSIGNED_BYTE, bakeNoise());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

  const waveTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, waveTex);
  const bake0 = performance.now();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WAVE_N, WAVE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, bakeWaves());
  const bakeMs = performance.now() - bake0;
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

  // the state table: 256 rows down the sea, LUT_COLS texels across, linear RGB as half floats
  const LUT_N = 256;
  const lutTex = gl.createTexture()!;
  const packState = (s: State, out: Float32Array, o: number) => {
    out.set([...s.deep, s.night, ...s.light, s.beam, ...s.sky, s.glit, ...s.sun, s.roadW, s.low, s.end, s.foam, s.az * RAD, ...s.tint, s.tintK, s.wind, s.replay, s.gust, s.refl], o);
  };
  function buildLut() {
    const data = new Float32Array(LUT_N * LUT_COLS * 4);
    for (let i = 0; i < LUT_N; i++) packState(stateAt((i / (LUT_N - 1)) * Lay.length, Lay), data, i * LUT_COLS * 4);
    gl!.bindTexture(gl!.TEXTURE_2D, lutTex);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA16F, LUT_COLS, LUT_N, 0, gl!.RGBA, gl!.FLOAT, data);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
  }

  // ---- sizes
  let W = 1, CH = 1;
  const isStill = () => dbg.still || reduced || window.innerWidth < 960 || tier >= 4;
  // the pixel ratio: the device's (up to 2) where the water is the subject (the ending, the lighthouse stretch), the
  // background ratio behind the photographs
  let hi = true;
  const scale = () => {
    const full = Math.min(2, window.devicePixelRatio || 1);
    const bg = dbg.px ?? opts.ratio ?? full;
    return (hi ? full : Math.min(full, bg)) * TIERS[Math.min(4, Math.max(0, tier))].scale;
  };
  let ending: SeaRegime | null = null, lightR: SeaRegime | null = null;
  const hiAt = (pan: number) => {
    if ((dbg.px ?? opts.ratio) == null) return true;
    const m = 0.2 * Lay.view;
    return Lay.regimes.some((r) => (r.kind === 'ending' || r.kind === 'lighthouse') && r.to > pan - m && r.from < pan + CH + m);
  };
  function resize() {
    const s = scale();
    const cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(CH * s));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }
  function size() {
    Lay = opts.layout();
    W = Math.max(1, Lay.width);
    CH = anchored ? Math.round(Lay.view * (1 + 2 * MARGIN)) : Lay.view;
    if (anchored) {
      canvas.style.left = `${-Lay.left}px`;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${CH}px`;
    }
    resize();
    sim?.setObstacles(Lay.photos ?? []);
    ending = Lay.regimes.find((r) => r.kind === 'ending') ?? null;
    lightR = Lay.regimes.find((r) => r.kind === 'lighthouse') ?? null;
    buildLut();
  }

  // ---- the visitor's hand on the water: the pointer's path presses a furrow into the simulated surface (a still
  // pointer does nothing), a click drops a stone. Not over a photograph or a control.
  const sim: WaterSim | null = opts.pointer && !reduced ? createWaterSim(gl, SEA_WATER) : null;
  if (dbg.perf) sim?.measure(true);
  const BLOCK = 'figure, picture, video, [data-room-photo], a, button, summary, details, input, dialog';
  let px = NaN, py = NaN, pAt = 0;
  const seaPoint = (e: PointerEvent): [number, number] | null => {
    if (!sim || e.pointerType === 'touch' || isStill() || !shown) return null;
    if ((e.target as Element | null)?.closest?.(BLOCK)) return null;
    const y = e.clientY - opts.getTop();
    if (y < 0 || y > Lay.length) return null;
    return [e.clientX, y];
  };
  const onPointer = (e: PointerEvent) => {
    const at = seaPoint(e);
    if (!at) { px = NaN; return; }
    const now = performance.now();
    // (a path is from where the pointer last was on the water, if that was a moment ago)
    // (a hand through water is never even: each stretch presses a little more or less, so the furrow breaks into
    // wavelets that cross, and is not a ruled line)
    // (and a jump of the pointer across the window between two events is no path at all)
    if (isFinite(px) && now - pAt < 120 && Math.hypot(at[0] - px, at[1] - py) < 220) sim!.stroke(px, py, at[0], at[1], WAKE.radius * (0.8 + 0.5 * Math.random()), WAKE.depth * (0.45 + 1.1 * Math.random()));
    px = at[0]; py = at[1]; pAt = now;
    kick();
  };
  const onDown = (e: PointerEvent) => {
    const at = seaPoint(e);
    if (!at || e.button !== 0) return;
    sim!.drop(at[0], at[1], STONE.radius, STONE.depth);
    kick();
  };

  // ---- the clocks: the sea's own (real seconds, standing still while unseen), and the ending's, which starts when
  // the ending comes on screen
  let t = dbg.t ?? T0, endS = 0, endOn = false;
  const pinned = () => dbg.t != null || isStill();
  const top3 = hexRGB(SEA_DEEP);
  const endData = new Float32Array(LUT_COLS * 4);
  const rectData = new Float32Array(MAX_RECTS * 4);
  const calmData = new Float32Array(MAX_CALM * 4);
  const MOON = (record as unknown as { moon?: { altitude_deg: number; azimuth_deg: number; lit: number } }).moon;
  const moonDir = MOON ? pageDir(MOON.azimuth_deg) : [0, 0];
  const moonK = MOON && MOON.altitude_deg > 0 ? MOON.lit * Math.min(1, Math.sin(MOON.altitude_deg * RAD) * 1.2) : 0;
  let altNow = END_ALT0;

  function render(clock: number, pan: number, es: number) {
    const w = windAt(clock);
    // the ending's sun: pinned, the still frame's (low, the road long), or its clock's
    altNow = dbg.sun ?? (isStill() && dbg.t == null ? 3.2 : endingAlt(es));
    packState(endingState(altNow), endData, 0);
    gl!.useProgram(prog);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, noiseTex);
    gl!.uniform1i(u('uNoise'), 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, lutTex);
    gl!.uniform1i(u('uLut'), 1);
    gl!.activeTexture(gl!.TEXTURE3);
    gl!.bindTexture(gl!.TEXTURE_2D, waveTex);
    gl!.uniform1i(u('uWave'), 3);
    gl!.uniform2f(u('uRes'), canvas.width, canvas.height);
    gl!.uniform1f(u('uScale'), canvas.width / W);
    gl!.uniform1f(u('uPan'), pan);
    gl!.uniform1f(u('uLen'), Lay.length);
    gl!.uniform1f(u('uVH'), Lay.view);
    gl!.uniform1f(u('uRail'), Lay.rail);
    gl!.uniform1f(u('uW'), W);
    gl!.uniform1f(u('uT'), clock);
    gl!.uniform3f(u('uTop'), top3[0], top3[1], top3[2]);
    gl!.uniform4fv(u('uEnd[0]'), endData);
    const ft = meanGround(endingState(altNow)).map(unlin);
    gl!.uniform3f(u('uFoot'), ft[0], ft[1], ft[2]);
    // the wind: the record says where it blows from; the swell's direction is the photograph's hour's
    const d = pageDir(WIND_AT.from + 180);
    gl!.uniform2f(u('uWind'), d[0], d[1]);
    gl!.uniform1f(u('uWindK'), Math.min(1, w.mph / 20));
    gl!.uniform1f(u('uGust'), Math.min(1, Math.max(0, (w.gust - 15) / 9)));
    // the road's axis: through the column's middle (a little right of it)
    const colMid = Lay.rail + (W - Lay.rail) * 0.56;
    gl!.uniform2f(u('uRoad'), colMid, ending ? (ending.from + ending.to) / 2 : 0);
    const lamp = Lay.lamp ?? (lightR ? [W + 90, lightR.from - 40] : [W + 90, 0]);
    gl!.uniform2f(u('uLamp'), lamp[0], lamp[1]);
    // the beams turn clockwise on the page; ?beam pins the turn (0..1 of a revolution)
    // (the still frame: one beam across the middle of the stretch)
    gl!.uniform1f(u('uBeam'), (dbg.beam ?? (isStill() && dbg.t == null ? 0.4167 : (clock / LIGHT_PERIOD_S) % 1)) * 2 * Math.PI);
    // the words on screen (the nearest to the window's middle first, if there are more than the shader takes)
    let nc = 0;
    const mid = pan + CH / 2;
    const cs = [...(Lay.calm ? [Lay.calm] : []), ...(Lay.calms ?? [])].filter((c) => c[1] > c[0] && c[3] > pan - 400 && c[2] < pan + CH + 400);
    if (cs.length > MAX_CALM) cs.sort((a, b) => Math.abs((a[2] + a[3]) / 2 - mid) - Math.abs((b[2] + b[3]) / 2 - mid));
    for (const c of cs) { if (nc >= MAX_CALM) break; calmData.set(c, nc * 4); nc++; }
    gl!.uniform4fv(u('uCalm[0]'), calmData);
    gl!.uniform1i(u('uCalmN'), nc);
    gl!.uniform1f(u('uFade'), opts.fade ? 1 : 0);
    gl!.uniform3f(u('uMoon'), moonDir[0], moonDir[1], moonK);
    // the photographs on screen (nothing is drawn under them)
    let nr = 0;
    for (const r of Lay.photos ?? []) {
      if (nr >= MAX_RECTS) break;
      if (r[3] < pan || r[1] > pan + CH || r[2] <= r[0]) continue;
      rectData.set([r[0] + 2, r[1] + 2, r[2] - 2, r[3] - 2], nr * 4);
      nr++;
    }
    gl!.uniform4fv(u('uRect[0]'), rectData);
    gl!.uniform1i(u('uRectN'), nr);
    if (sim) sim.bind(prog, 2);
    else gl!.uniform4f(u('uSimField'), 0, 0, 1, 0);
    gl!.uniform1f(u('uSimK'), SIM_SHOWN);
    gl!.uniform1f(u('uShore'), Lay.shore ?? -1e6);
    gl!.uniform1f(u('uDebug'), dbg.debug);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    if (sim && dbg.debug === 4) { gl!.viewport(0, 0, canvas.width, canvas.height); sim.drawDebug(); }
  }

  let shown = true, raf = 0, last = 0, lastDraw = 0, lastKey = '', lastTy = NaN, dead = false;
  let gpuMs = 0, query: WebGLQuery | null = null;
  const frames: number[] = [];
  let perfEl: HTMLElement | null = null;
  if (dbg.perf) {
    perfEl = document.createElement('pre');
    perfEl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;margin:0;padding:4px 8px;font:11px/1.4 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.55);pointer-events:none';
    document.body.appendChild(perfEl);
  }
  const win = window as unknown as { __sea?: Record<string, unknown>; __seaShot?: (type?: string, q?: number) => string };

  function frame(now: number) {
    raf = 0;
    if (dead || failed || !shown || document.hidden) { last = 0; return; }
    if (!checkLinked(false)) { if (!failed) raf = requestAnimationFrame(frame); return; }
    const topPx = opts.getTop();
    const pan = anchored ? Math.round(Math.max(0, Math.min(Lay.length - CH, -topPx - MARGIN * Lay.view))) : -topPx;
    if (anchored && pan !== lastTy) { lastTy = pan; canvas.style.transform = `translate3d(0, ${pan}px, 0)`; }
    const onScreen = topPx < Lay.view - 1 && topPx + Lay.length > 1;
    const h = hiAt(pan);
    // (a new size clears the canvas: it is drawn again in this same frame, also on a tier that draws every other frame)
    if (h !== hi) { hi = h; resize(); lastDraw = 0; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = onScreen && !pinned();
    if (running) t += dt;
    if (running && opts.govern && gov.forced === null && dt < 0.1) gov.frame(dt * 1000, now);
    // the ending's clock: it starts when two fifths of the ending is in the window and starts over once it has left
    if (ending) {
      const a = Math.max(ending.from + topPx, 0), b = Math.min(ending.to + topPx, Lay.view);
      const vis = Math.max(0, b - a) / Math.max(1, Math.min(Lay.view, ending.to - ending.from));
      if (!endOn && vis >= 0.4) { endOn = true; endS = 0; }
      else if (endOn && vis <= 0) { endOn = false; endS = 0; }
      else if (endOn && running) endS += dt;
    }
    // the simulated water: where the canvas is on the sea now, and a step (nothing while the water is at rest)
    if (sim) {
      if (onScreen && !isStill()) { sim.setView(0, pan, W, CH); sim.step(dt); }
      else if (sim.active) sim.clear();
    }
    const clock = pinned() ? (dbg.t ?? STILL_T) : t;
    const es = dbg.t != null ? dbg.t : endS;
    const fps = TIERS[Math.min(4, tier)].fps;
    const key = `${pan.toFixed(2)}|${canvas.width}x${canvas.height}`;
    const due = !fps || now - lastDraw >= 1000 / fps - 3;
    if (onScreen && due && (running || key !== lastKey || sim?.active)) {
      if (timer && !query) { query = gl!.createQuery(); gl!.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
      render(clock, pan, es);
      lastDraw = now;
      lastKey = key;
      opts.onFrame?.(readoutOf(clock, es, altNow));
      if (timer && query) {
        gl!.endQuery(timer.TIME_ELAPSED_EXT);
        const qq = query;
        const poll = () => {
          if (gl!.getQueryParameter(qq, gl!.QUERY_RESULT_AVAILABLE)) { gpuMs = gl!.getQueryParameter(qq, gl!.QUERY_RESULT) / 1e6; gl!.deleteQuery(qq); query = null; }
          else setTimeout(poll, 4);
        };
        setTimeout(poll, 4);
      }
    }
    frames.push(dt * 1000);
    if (frames.length > 90) frames.shift();
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
    if (perfEl && frames.length % 20 === 0) perfEl.textContent = `frame ${avg.toFixed(1)} ms · gpu ${gpuMs.toFixed(2)} ms · sim ${(sim?.gpuMs() ?? 0).toFixed(2)} ms · ${canvas.width}x${canvas.height} · tier ${tier}`;
    win.__sea = { hi, bakeMs, sim: sim ? { active: sim.active, size: sim.size, gpuMs: sim.gpuMs() } : null, t: clock, endS: es, alt: altNow, pan, tier, size: [canvas.width, canvas.height], gpuMs, avg, onScreen };
    if (running || (onScreen && (!due || sim?.active))) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => { if (!raf && !dead && shown) raf = requestAnimationFrame(frame); };
  win.__seaShot = (type = 'image/png', q?: number) => {
    checkLinked(true);
    render(pinned() ? (dbg.t ?? STILL_T) : t, anchored ? (lastTy || 0) : -opts.getTop(), dbg.t != null ? dbg.t : endS);
    return canvas.toDataURL(type, q);
  };

  let rz = 0;
  const onResize = () => { clearTimeout(rz); rz = window.setTimeout(() => { size(); lastKey = ''; kick(); }, 100); };
  const onVis = () => { if (!document.hidden) kick(); };
  gov.onChange((tr) => { if (dead) return; tier = tr; size(); lastKey = ''; kick(); });
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  if (opts.pointer) { window.addEventListener('pointermove', onPointer, { passive: true }); window.addEventListener('pointerdown', onDown, { passive: true }); }
  size();
  kick();
  return {
    setVisible(v: boolean) {
      if (v === shown) return;
      shown = v;
      canvas.style.visibility = v ? '' : 'hidden';
      if (v) { lastKey = ''; kick(); }
    },
    update() { lastKey = ''; kick(); },
    relayout() { size(); lastKey = ''; kick(); },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onDown);
      sim?.destroy();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      perfEl?.remove();
    },
    groundAt(y: number) {
      if (ending && y >= ending.from) return toHex(railGround(endingState(altNow)));
      return seaGroundAt(y, Lay);
    },
    readout: () => readoutOf(pinned() ? (dbg.t ?? STILL_T) : t, dbg.t != null ? dbg.t : endS, altNow),
  };
}

/** the solar facts, for the page's words and the report */
export const SUN_FACTS = {
  sunsetLocal: SUNSET.local,
  sunsetAzimuth: SUNSET.azimuth,
  cinqueFrom: { hour: CT_FROM_H, ...ctSun(CT_FROM_H) },
  cinqueTo: { hour: CT_TO_H, ...ctSun(CT_TO_H) },
  mallorca: mSun,
};

// ---------------------------------------------------------------- the ending's title
/** on a fling past it the title stays whole for this long after it was first whole (s), then fades in FADE_S */
export const TITLE_GRACE_S = 2.4;
export const TITLE_FADE_S = 0.35;
/** a pass that carries it out of the window sooner than this after it was first whole is a fling */
export const TITLE_FAST_S = 0.8;
/** The title stands in the scene, on the page, and is whole whenever it is in the window. Flung past (carried out of
 *  the window within TITLE_FAST_S of first being whole in it), it is held at the head of the column (the class
 *  'is-held', which the page styles as position: fixed) until TITLE_GRACE_S after it was first whole, then fades in
 *  TITLE_FADE_S: the same reading time however the visitor arrives. (The greening's title does the same;
 *  this is that logic, copied.) `at()` gives the heading's top in the window from cached page offsets (no layout
 *  reads here), its height, and whether the place it is held at is clear of photographs. */
export function mountSeaTitle(el: HTMLElement, at: () => { top: number; height: number; clear?: boolean }, reduced = false): { destroy(): void; held(): boolean; reset(): void } {
  let raf = 0, wholeAt = -1, backAt = -1, dead = false, held = false, lastKey = '';
  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const { top, height, clear = true } = at();
    const whole = top >= 0 && top + height <= window.innerHeight;
    let op = 1, again = false;
    if (!reduced) {
      if (whole && wholeAt === -1 && !held) wholeAt = now;
      if (wholeAt >= 0) {
        const age = (now - wholeAt) / 1000;
        const grace = age < TITLE_GRACE_S ? 1 : 1 - Math.min(1, (age - TITLE_GRACE_S) / TITLE_FADE_S);
        if (grace <= 0 || (held && !clear)) {
          if (held) { held = false; backAt = now; }
          wholeAt = -2;
        } else if (held) { op = grace; again = true; }
        else if (!whole) {
          if (age < TITLE_FAST_S && clear) { held = true; op = grace; again = true; }
          else wholeAt = -2;
        } else if (age < TITLE_FAST_S) again = true;
      }
      if (backAt >= 0) {
        const k = Math.min(1, (now - backAt) / 300);
        op = k;
        if (k >= 1) backAt = -1; else again = true;
      }
      if (wholeAt === -2 && !held && (top + height < -40 || top > window.innerHeight + 40)) wholeAt = -1;
    }
    const key = `${op.toFixed(3)}|${held}`;
    if (key !== lastKey) {
      lastKey = key;
      el.style.opacity = op.toFixed(3);
      el.classList.toggle('is-held', held);
    }
    if (again) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick);
  kick();
  return { destroy() { dead = true; if (raf) cancelAnimationFrame(raf); window.removeEventListener('scroll', kick); window.removeEventListener('resize', kick); }, held: () => held,
    reset() { held = false; backAt = -1; wholeAt = -2; lastKey = ''; kick(); } };
}
