// The night-sky passage's geometry and colours, shared by the room's ground (_ground.ts, which paints the field behind
// everything and computes the inks from it) and the drawn sky (_night-sky.ts, which draws the trails and the dunes over
// that field). One function of page height for both, so the canvas and the ground can never disagree. No DOM here.
//
// The slot, top to bottom (_NightSky.astro; heights in screens of the window, vh):
//   the opener's foot -> NIGHT_STORY_TOP_VH -> the star-trail story -> the open sky (NIGHT_SKY_VH) -> the desert
// In the open sky, from its top (O): the title moment (TITLE_WINDOW, in screens of scroll past O), then, measured up
// from the slot's foot, the horizon FOOT_VH up with the dunes on it, the pole POLE_VH above the horizon, the dawn from
// DAWN_VH above the horizon.
//
// The camera: from the camp (30.37 N, 5.77 W) looking north, aimed at the celestial pole, a rectilinear lens (gnomonic
// projection about the pole). The diurnal turning is then an exact rotation of the picture about the pole, and the
// horizon is the straight line tan(latitude) * F below it (hidden by the dunes). F is set so the pole stands POLE_VH
// above the horizon: one screen is about 36 degrees of sky (IMG_1617 holds about 50 in its height).
//
// Colours, sampled from Jack's photographs (oklch):
// - the blue hour: the lighthouse photograph's sea (LighthouseLongExposure, 0.26 0.085 255), taken a little darker;
// - the night: the sky of IMG_1617 between its trails (3200 px rendition, the darker pixels of 300 x 120 px patches):
//   0.09 0.018 262 a quarter down, 0.17 0.039 252 and 0.19 0.046 250 halfway, 0.24 0.057 249 and 0.29 0.063 251 in its
//   light dome over the horizon. The page takes that blue a little lifted high up (never black), the dome as a band
//   above the dawn; the drawn sky (_night-sky.ts) adds the dome's bright middle under the pole, where the photograph
//   has it;
// - the dunes: the shaded and lit sand of DSC_5104 (0.49 0.092 63 and 0.73 0.10 73), their crest from its skyline;
// - the dawn is drawn, not sampled (the camp's dawn was not photographed). It follows the morning of 4 April 2025 at
//   the camp, computed (DAWN below): down the page from astronomical dawn to sunrise. This field is the sky away from
//   the sun (the north-west, under the rail): deep blue, blue-violet, then the dusty rose that stands opposite a rising
//   sun, never lighter than oklch 0.50, so the rail's light ink reads on it down to the dunes' crest. The glow itself
//   is the drawn sky's (_night-sky.ts): it brightens to the right, toward the sun's bearing;
// - the sand at the foot is the room's own ground at the desert's top (_ground.ts passes it in), never a second value.

export type Lab = [number, number, number];

/** Latitude of the camp (Jack's phone GPS, _records.ts CAMP). */
export const CAMP_LAT = 30.37;
export const CAMP_LON = -5.77;
/** The open sky below the story is NIGHT_SKY_VH (_room.ts) tall; these are offsets inside it, in screens. */
export const FOOT_VH = 0.3; // the horizon above the slot's foot
export const POLE_VH = 0.94; // the pole above the horizon
export const DAWN_VH = 0.95; // where the dawn begins, above the horizon
/** The title's window, in screens scrolled since O (the open sky's top) met the top of the window. */
export const TITLE_WINDOW = { in0: 0.03, in1: 0.1, out0: 0.68, out1: 0.78 };

/** The morning of 4 April 2025 at the camp (30.37 N, 5.77 W), computed (Meeus' low-precision sun; hours GMT, the
 *  sun's azimuth east of north): the sun's altitude at each, and how far above the horizon line (in screens) the page
 *  puts it. The Moon (36 to 38% lit, waxing) set at 00:56 GMT, azimuth 304, so no moon is drawn in the dawn. */
export const DAWN = [
  { what: 'astronomical dawn', gmt: 4.782, alt: -18, az: 71.7, up: 0.95 },
  { what: 'nautical dawn', gmt: 5.264, alt: -12, az: 75.9, up: 0.62 },
  { what: 'civil dawn', gmt: 5.738, alt: -6, az: 79.7, up: 0.3 },
  { what: 'sunrise', gmt: 6.142, alt: -0.83, az: 82.8, up: 0 },
] as const;
/** Astronomical dusk on 3 April: 20:05 GMT (the sun 18 degrees down); the trails never begin before it. */
export const DUSK_GMT = 20.083;

const DEG = Math.PI / 180;

export interface NightGeom {
  gapTop: number;
  gapBot: number;
  storyTop: number;
  /** O: the open sky's top (the story's foot) */
  open: number;
  vh: number;
  /** the horizon line, page y */
  horizon: number;
  /** the pole, page y */
  poleY: number;
  /** focal length, CSS px */
  F: number;
}

export function nightGeom(gapTop: number, gapBot: number, storyTop: number, open: number, vh: number): NightGeom {
  const horizon = gapBot - FOOT_VH * vh;
  const poleY = horizon - POLE_VH * vh;
  return { gapTop, gapBot, storyTop, open, vh, horizon, poleY, F: (POLE_VH * vh) / Math.tan(CAMP_LAT * DEG) };
}

const lch = (l: number, c: number, h: number): Lab => [l, c * Math.cos(h * DEG), c * Math.sin(h * DEG)];
const mix = (p: Lab, q: Lab, t: number): Lab => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

const BLUE = lch(0.215, 0.068, 256); // the lighthouse's sea, darker
const NIGHT1 = lch(0.175, 0.052, 256); // IMG_1617 halfway down
const NIGHT2 = lch(0.15, 0.048, 258); // IMG_1617 high up, lifted: a deep blue, never black
const NIGHT3 = lch(0.17, 0.052, 255);
const GLOW = lch(0.225, 0.06, 251); // IMG_1617's light dome over the horizon, at its edge
const NAUT = lch(0.27, 0.072, 262); // nautical dawn: the blue lifts
const CIVIL = lch(0.385, 0.075, 285); // civil dawn, away from the sun: blue-violet
const MAUVE = lch(0.455, 0.07, 325);
const ROSEH = lch(0.5, 0.068, 5); // at the horizon, opposite the rising sun: dusty rose
const CREST = lch(0.65, 0.088, 62); // DSC_5104's shade, lifted by the dawn
/** ?sky=one (November 6 2026, site-m9z; _night-sky.ts ONE): round the star trail's two panels the sky is IMG_1617's own,
 *  between its trails (the 3200 px rendition, the frame's edges, 40th percentile: oklch 0.05 to 0.08, chroma under
 *  0.02, hue about 250 in its top half), so the panels read as windows in one sky; the open sky under them lifts to
 *  the night's blue as before. */
const ONE_SKY = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sky') === 'one';
const HIS_SKY = lch(0.08, 0.02, 252);

/** The sky's stops (page y, colour), top to bottom; the first is the opener's own ground. */
function skyStops(g: NightGeom, top: Lab): [number, Lab][] {
  const { vh, horizon: H } = g;
  return [
    [g.gapTop, top],
    [g.storyTop, ONE_SKY ? HIS_SKY : BLUE],
    [g.open, ONE_SKY ? HIS_SKY : NIGHT1],
    [g.open + 0.5 * vh, NIGHT2],
    [H - 1.7 * vh, NIGHT3],
    [H - (DAWN[0].up + 0.12) * vh, GLOW],
    [H - (DAWN[0].up - 0.1) * vh, GLOW],
    [H - DAWN[1].up * vh, NAUT],
    [H - DAWN[2].up * vh, CIVIL],
    [H - 0.14 * vh, MAUVE],
    [H, ROSEH],
  ];
}

function piecewise(stops: [number, Lab][], y: number): Lab {
  if (y <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [y1, c1] = stops[i];
    if (y <= y1) {
      const [y0, c0] = stops[i - 1];
      return mix(c0, c1, y1 > y0 ? (y - y0) / (y1 - y0) : 1);
    }
  }
  return stops[stops.length - 1][1];
}

/** The sky at page y: the stops joined in OKLab and softened (a 9-tap mean over 0.12 screen), so no stop shows as a
 *  crease. Above the horizon only. */
export function skyLab(y: number, g: NightGeom, top: Lab): Lab {
  const stops = skyStops(g, top);
  const w = 0.06 * g.vh;
  const acc: Lab = [0, 0, 0];
  let n = 0;
  for (let k = -4; k <= 4; k++) {
    // never reach above the slot (the opener's colour holds there) or under the horizon
    const yy = clamp(y + (k / 4) * w, g.gapTop, g.horizon);
    const c = piecewise(stops, yy);
    acc[0] += c[0];
    acc[1] += c[1];
    acc[2] += c[2];
    n++;
  }
  return [acc[0] / n, acc[1] / n, acc[2] / n];
}

/** The dunes' sand at page y (their crests stand above the horizon; under it this is the ground itself), turning
 *  into the room's sand at the slot's foot. */
export function bodyLab(y: number, g: NightGeom, sand: Lab): Lab {
  // one long turn from the crests' shade to the room's sand, so no part of it reads as a band
  const top = g.horizon - 0.2 * g.vh;
  const t = clamp((y - top) / (g.gapBot - top), 0, 1);
  return mix(CREST, sand, t * t * (3 - 2 * t) * 0.6 + t * 0.4);
}

/** The field the room's ground paints through the slot: the sky above the horizon, the dunes' sand below it. The
 *  step at the horizon is always under the drawn dunes (their crests stand at least CREST_MIN_VH above it). */
export function fieldLab(y: number, g: NightGeom, top: Lab, sand: Lab): Lab {
  return y < g.horizon ? skyLab(y, g, top) : bodyLab(y, g, sand);
}

// --- the dunes -------------------------------------------------------------------------------------------------
/** The skyline of DSC_5104 (morocco-20250403-017, the 3200 px rendition): for 65 columns left to right, the
 *  sky-to-sand edge as a share of the frame's height from its top (sand where red exceeds blue by 40). */
export const DSC5104_SKYLINE = [
  0.929, 0.913, 0.899, 0.886, 0.873, 0.861, 0.849, 0.836, 0.825, 0.813, 0.804, 0.796, 0.789, 0.783, 0.757, 0.733, 0.711, 0.691, 0.669,
  0.644, 0.624, 0.603, 0.579, 0.559, 0.538, 0.516, 0.497, 0.477, 0.459, 0.441, 0.422, 0.404, 0.389, 0.373, 0.357, 0.343, 0.329, 0.314,
  0.3, 0.287, 0.275, 0.264, 0.254, 0.245, 0.237, 0.229, 0.222, 0.214, 0.208, 0.203, 0.197, 0.193, 0.19, 0.188, 0.176, 0.156, 0.136, 0.115,
  0.095, 0.073, 0.052, 0.03, 0.01, 0.0, 0.0,
];
export const CREST_MIN_VH = 0.032;
const sampleSkyline = (u: number) => {
  const t = clamp(u, 0, 1) * (DSC5104_SKYLINE.length - 1);
  const i = Math.min(DSC5104_SKYLINE.length - 2, Math.floor(t));
  return DSC5104_SKYLINE[i] + (DSC5104_SKYLINE[i + 1] - DSC5104_SKYLINE[i]) * (t - i);
};
/** Where the near dune's crest peaks, as a share of the window's width. */
export const PEAK_U = 0.7;
/** Height of the near dune's crest above the horizon, in screens, at u (0 the window's left edge, 1 its right): its
 *  windward side is DSC_5104's skyline, rising to the right to a sharp crest at PEAK_U 0.15 of a screen up; past
 *  the crest the slip face falls away steeply. */
export function frontCrest(u: number): number {
  const peak = CREST_MIN_VH + 0.15;
  if (u <= PEAK_U) return CREST_MIN_VH + 0.15 * (1 - sampleSkyline(0.04 + 0.96 * (u / PEAK_U)) / 0.929);
  const t = clamp((u - PEAK_U) / (1 - PEAK_U), 0, 1);
  return peak + (CREST_MIN_VH + 0.05 - peak) * Math.pow(Math.sin((t * Math.PI) / 2), 0.9);
}
/** The far dune behind it: a broad swell rising to the left (under the rail, where the near dune is low), its slope
 *  the same skyline read the other way, flattened. */
export function backCrest(u: number): number {
  const w = sampleSkyline(clamp(0.1 + 1.1 * u, 0, 1)) / 0.929; // 1 low .. 0 high, falling to the right
  const swell = Math.pow(Math.sin(Math.PI * clamp((u + 0.25) / 1.05, 0, 1)), 1.6);
  return CREST_MIN_VH + 0.006 + 0.1 * swell * (0.35 + 0.65 * (1 - Math.abs(w - 0.55)));
}

// --- the ends, from the room's ground ---------------------------------------------------------------------------
type EndsListener = (top: Lab, sand: Lab) => void;
let ends: { top: Lab; sand: Lab } | null = null;
const listeners: EndsListener[] = [];
/** _ground.ts: the opener's ground at the slot's top and the desert's sand at its foot, each time it measures. */
export function publishNightEnds(top: Lab, sand: Lab): void {
  if (ends && ends.top.every((v, i) => Math.abs(v - top[i]) < 1e-5) && ends.sand.every((v, i) => Math.abs(v - sand[i]) < 1e-5)) return;
  ends = { top, sand };
  for (const fn of listeners) fn(top, sand);
}
export function onNightEnds(fn: EndsListener): void {
  listeners.push(fn);
  if (ends) fn(ends.top, ends.sand);
}
