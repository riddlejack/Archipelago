// The greening: the Sand to sea room's passage from the desert to the sea (brief item 7), drawn from straight above
// on one canvas behind the page, which scrolls over it. One continuous ground, top to bottom:
//
//   dry sand    wind ripples in the colours of DSC_5106, lit from the upper right
//   the gloom   the shadows of broken cloud drift over on the record's wind: the sand cools, greys and flattens
//               under them; they close into the rain's overcast
//   rain        specks of darker sand where drops land, a wetting front that takes the ripples' troughs first, water
//               standing in the troughs and brimming into sheets that mirror the grey sky, and a ring on the water
//               for every drop; the rain's strength is a looping replay of the modelled hourly rain at Barcelona on
//               8 March 2025 (ERA5 via Open-Meteo; the record sits beside this file)
//   water       the sheets fill the land's hollows and spill into the channels of a braided wash that wanders down
//               the page round its sand bars (one drawn height field and a water level that rises against it; depth
//               shows: sand through the shallows, darker and greener in the channels); it fans into a delta
//   green       grass comes up where the ground is moist (the banks, the bars, round the pools), in clumps and
//               patches that merge until they cover the ground (fine blades, no plants drawn one by one), the wind
//               running through it; the share of ground it covers is set by the greenness from orbit (MODIS NDVI,
//               16 days from 7 April 2025) at four marks down the passage
//   sea         the stream runs out through the green into the shallows; wet sand, a soft swash edge of broken foam,
//               turquoise shallows whose ripples are the sand's ripples moving, the dark blue of Mallorca's sea, then
//               the flat colour the next section's ground continues
//
// Everything is computed per pixel from (where, when) in one shader (_sand-to-sea-greening-glsl.ts); the one stored
// thing is the grass's tile of blades, baked once on the GPU at mount (two 2048 px textures). Nothing is simulated or
// drawn in over time, so the ground is complete on every arrival and the same from above and
// from below. The passage runs on its own clock, which stands still while it is off screen or the page is hidden;
// scroll only decides which part of the ground is on screen.
//
// API (the room mounts it through photography/sand-to-sea/_greening.ts; the lab page uses the same calls):
//
//   const g = mountGreening(hostEl, {
//     getTop: () => number,      // the passage's top, viewport px (read once a frame, in the animation frame)
//     layout?: () => GreeningLayout,  // where the rail, the photographs' row and the title are (read on resize)
//     anchored?: number,         // the canvas is anchored to the page inside hostEl (the passage's own box) and reaches
//                                // this share of a screen past the window above and below; without it hostEl is a
//                                // fixed, full-viewport layer
//     from?: () => rgb | null,   // the ground the passage comes out of at its top (the room's own): the first sand is
//                                // that colour, the ripples come up in it and it warms to the dunes' tones
//     ends?: 'flat' | 'fade',    // 'flat' (the lab): the passage begins on SAND_TOP and ends on SEA_DEEP;
//                                // 'fade' (the room): its last 0.4 of a screen fades to nothing over the page's own
//                                // ground, so its foot is the room's ground itself
//     pointer?: boolean,         // the pointer brings a drift of rain
//     reducedMotion?: boolean,   // default: the media query; also still below 960 px wide
//     onFrame?: (r: Readout) => void,  // every drawn frame: the replayed hour and its rain (for a readout)
//   });
//   g.setVisible(bool)  // from an IntersectionObserver on the passage: false hides the canvas and stops everything
//   g.update()          // ask for a frame (window scroll and resize are already listened to)
//   g.relayout()        // the layout changed (the page calls it after measuring)
//   g.destroy()
//   mountGreeningTitle(titleEl, { top, height })   // the title's hold after a fling
//
// The layout is in the photo column's units: the land (pools, wash, grass, shore) is drawn in a frame mapped onto the
// column to the right of the rail (the shader's WT x HT), so it is the same picture at every window size; the same
// ground goes on under the rail to the window's edge, calmer behind the rail's words by what is natural there (dry
// sand, then wet sand from one drawn edge with no standing water, a stand of darker grass, the same shore and swash
// with deeper water off it), so the rail's words read on it in one light ink.
//
// Resolution: the canvas is drawn at the device's resolution (2x on this Mac: 4000 x 2400 at a 2000 x 1200 window).
// The detail is a pixel wide (grass blades, rings, the meniscus at a water edge, sand grain); at half resolution
// they go soft, the blur Jack rejects. The shader is analytic and costs about a texture fetch
// and a hash per feature, so the full resolution fits the frame (see the report's numbers). The room's governor
// (components/room/governor.ts) steps it down: 0.75 of device resolution, then CSS px, then 30 fps, then a still frame.
//
// Debug query parameters: ?stage=<0..1> (the lab page scrolls there: 0 the passage's top at the screen's top, 1 its
// foot at the screen's foot), ?t=<s> pins the clock, ?tier=<0..4> holds the governor's tier, ?still draws the still
// frame, ?perf shows frame and GPU time, ?debug=<n> isolates costs (1 flat colour only, 2 dry sand only, 3 no drops,
// 4 no green, 5 no sea, 7 the cover mask: red the grass, green the water), ?growth=a,b,c,d overrides MARK_GROWTH.

import { VS, fragmentShader, BAKE_VS, BAKE_FS, BAKE_SEG, FRONT } from './_sand-to-sea-greening-glsl';
import record from './_sand-to-sea-greening-record.json';
import { governor } from '../../components/room/governor';

// ---------------------------------------------------------------- the words (drafts until Jack approves them)
export const WORDS = {
  title: 'The greening',
  line: 'Drawn in JavaScript, seen from above. The rain is Barcelona’s on 8 March 2025 (modelled). The green is how green each place looked from orbit that April.',
  /** what the pointer does (wide screens with motion only) */
  todo: 'Move the pointer to bring more rain.',
  /** the live readout under the title: the replayed hour and how much it rained in it */
  readout: (hour: number, inches: number) => `Barcelona, 8 March 2025, ${fmtHour(hour)}: ${inches < 0.005 ? 'under 0.01' : inches.toFixed(2)} in of rain in the hour (modelled)`,
  /** a greenness mark's label */
  mark: (name: string, ndvi: number) => `${name} · ${ndvi.toFixed(2)}`,
};
function fmtHour(h: number): string {
  const hh = Math.floor(h) % 24;
  return hh === 0 ? 'midnight' : hh === 12 ? 'noon' : hh < 12 ? `${hh} am` : `${hh - 12} pm`;
}

// ---------------------------------------------------------------- the passage's geometry (screens from its top)
/** the passage is this many viewport heights tall */
export const PASSAGE_SCREENS = 4.5;
/** the three photographs' row with its label: the label's top, screens down the passage (in the rain: the wet ground
 *  begins at 0.9, the first pools just under it) */
export const PHOTO_ROW_U = 1.26;
/** the title stands under the row, this far (screens) under its foot */
export const TITLE_GAP_U = 0.13;
/** the mean shoreline */
export const SHORE_U = 3.72;
/**
 * A stretch a page inserts into the passage (GreeningLayout.ins): from `from` screens down, as the passage is laid
 * out, `len` screens long. The ground there stands as it does at `from`, and everything under it is `len` further
 * down. The room's Barcelona rows (photography/sand-to-sea/_greening.ts, October 28, 2026): two rows where the passage
 * was laid out round one, so the rain's ground goes on beside them and the greening begins under them, as before.
 * The page writes it on the passage's box (data-ins: from, len, px) for its other modules (_ground.ts, _sea-field.ts).
 */
export const heldU = (u: number, ins?: readonly [number, number] | null): number =>
  ins && ins[1] > 0 && u > ins[0] ? Math.max(ins[0], u - ins[1]) : u;
/** The stretch inserted into the passage whose box is `pass`, as the page wrote it: none where there is none. */
export function insertOf(pass: Element | null | undefined): { from: number; len: number; px: number } {
  const v = (pass as HTMLElement | null)?.dataset?.ins?.split(',').map(Number) ?? [];
  return v.length === 3 && v.every(Number.isFinite) && v[1] > 0 ? { from: v[0], len: v[1], px: v[2] } : { from: 0, len: 0, px: 0 };
}
/** the greenness marks: where each place's NDVI is reached, screens down the passage, in the room's order */
export const MARKS = record.greenness.places.map((pl, i) => ({ name: pl.name, ndvi: pl.ndvi, u: [1.98, 2.36, 2.82, 3.3][i] }));
/** NDVI to the share of ground the green covers (bare sand reads about 0.07, closed crowns about 0.8) */
export const coverOf = (ndvi: number) => Math.pow(Math.min(1, Math.max(0, (ndvi - 0.07) / 0.73)), 1.1) * 1.0;

/** The growth level at each mark (the cover field's offset, in blade ranks) that makes the ground's covered share
 *  there (of the photo column's ground that is not under water, within 0.06 of a screen of the mark) equal
 *  coverOf(ndvi): measured on the drawn frames (?debug=7; tools in the report) and set by hand. The land is laid out
 *  in the column's own units, so the share holds at every window size. */
export const MARK_GROWTH = [0.171, 0.553, 1.254, 7.96];

// ---------------------------------------------------------------- the grass tile
/** its period (CSS px), its texels per CSS px, its blades (the first GRASS_CLUMPED grow in clumps of 24), baked in
 *  chunks of GRASS_CHUNK */
const GRASS_TILE = 1024;
const GRASS_TX = 2;
const GRASS_CLUMPED = 700 * 24;
const GRASS_BLADES = GRASS_CLUMPED + 760000;
const GRASS_CHUNK = 40000;

/** The marks' labels stand in the photo column's right quarter (right-aligned on the column's edge, this far in, and
 *  never wider than `share` of the column): the valley's right flank comes in under each (the shader keeps the ground
 *  one material from 0.74 of the column's width), so the ink reads without a backing shape. */
export const MARK_LABEL = { right: 24, share: 0.25 };

/** on a fling past it the title stays whole for this long after it was first whole (s), then fades in FADE_S */
export const TITLE_GRACE_S = 1.7;
export const TITLE_FADE_S = 0.35;
/** a pass that carries it out of the window sooner than this after it was first whole is a fling */
export const TITLE_FAST_S = 0.8;
/** a held title leaves in this long when a photograph comes under it */
export const TITLE_CUT_S = 0.15;

/** The rail's width for a window (components/room/Room.astro: clamp(260px, 24vw, 340px); none below 960 px). */
export const railOf = (w: number) => (w < 960 ? 0 : Math.min(340, Math.max(260, 0.24 * w)));
/** Under the rail the wet ground begins at one drawn edge: its height, screens down the passage, at x (CSS px). */
export const wetFrontU = (x: number) => FRONT.u + FRONT.a1 * Math.sin(x / FRONT.k1 + FRONT.p1) + FRONT.a2 * Math.sin(x / FRONT.k2 + FRONT.p2);
export const WET_FRONT_REACH = FRONT.a1 + FRONT.a2;

/** Where things are on the page, for the ground to be laid out round them. */
export interface GreeningLayout {
  /** the canvas: as wide as the window, and how far the host's left edge is from the window's (the canvas reaches
   *  back under the rail by that much) */
  width: number;
  left: number;
  /** the photo column's left edge (the rail's right), px from the window's left; 0 where there is no rail */
  rail: number;
  /** a stretch inserted into the passage (heldU): from, length, screens; none if left out */
  ins?: [number, number];
  /** a screen of the passage, px: the passage's height / PASSAGE_SCREENS (the window's height on a wide screen) */
  unit: number;
  /** the window's height */
  view: number;
  /** the photographs' row with its label: top and foot, screens down the passage */
  row: [number, number];
  /** the title's text: left and right (px from the window's left), top and foot (screens down the passage) */
  title: [number, number, number, number];
  /** The water up to the photographs' edges (the room, November 6): the photographs' left and right edges (px from the
   *  window's left) and the label's words (left, right px; top, foot screens down the passage). Left out: the broad
   *  band of wet sand round the row and its label, as before. */
  tight?: { x: [number, number]; label: [number, number, number, number] };
}

// ---------------------------------------------------------------- the colours
/** the flat ground the passage comes out of (the desert act's): the mean of the drawn dry ripples */
export const SAND_TOP = '#c99354';
/** the flat ground it ends on (the Mallorca act's): the deep sea's mean */
export const SEA_DEEP = '#08325f';

const PALETTE: Record<string, string> = {
  // DSC_5106 (Erg Chebbi, 3 April 2025): the ripples' shadowed, middle and sunlit tones
  SAND_SH: '#9b6329', SAND_MID: '#ca9550', SAND_LIT: '#dead6c',
  // the same sand wet: a deeper tan, still warm (DSC_5106's ripple shadows, its 8th to 20th percentile: #5c3612,
  // #834e1d; the damp shore of DSC_6749, Monterosso, 11 April: #806958, #523b2d), never grey
  WET_SAND: '#8c6336', WET_SAND_SH: '#5c3d1e',
  // the grey of the rain cloud in the water, and the paler sky as the rain passes; the gaps in the cloud (pale in the
  // rain, warm as it clears); the sun's glint
  SKY_RAIN: '#7f8b95', SKY_CLEAR: '#b3c2cc', SKY_PALE: '#e3e9ec', SKY_WARM: '#f1e7d0', SUN: '#fff4de',
  // the stream's water where it runs deep (clear water over a dark bed: the oasis river, DSC_5832, darkened)
  RIVER: '#33473f', RIVER_B: '#2a5c5e',
  // the grass. DSC_5832 (the oasis valley, 4 April): the fields' greens, dark to lit; DSC_5128 (grass in the dunes,
  // 3 April): the sunlit blades' straw-green and their tips; DSC_6641 (Mallorca's hills, 7 April): the olive greens;
  // the shade under the blades, and their paler undersides
  GR_SH: '#34371a', GR_D: '#58681f', GR_M: '#748a30', GR_L: '#98a848',
  GR_Y: '#b9ab5c', GR_TIP: '#d3c981', GR_O: '#73784f', GR_O2: '#989d6a', GR_U: '#c6c9a2',
  // DSC_5994 (the cove, Mallorca, 6 April): the turquoise, light to dark (its 50th to 75th percentile, a little brighter: the water there is lit through); DSC_6059 (Formentor, 6 April): the deep blue
  TURQ_L: '#1fa9bb', TURQ: '#0d93a7', TURQ_D: '#09798d', DEEP_L: '#0c3a6d', DEEP: '#052f5e',
  SKY_BLUE: '#6396d1', FOAM: '#eef1ec',
};

type RGB = [number, number, number];
const hexRGB = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexLin = (hex: string): RGB => hexRGB(hex).map(lin) as RGB;
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** the ink for words over the ground at u screens down the passage: light over the wet and the green, dark over the
 *  dry sand, whichever reads better against the ground's mean there (WCAG contrast) */
export const INK_LIGHT = '#f7f1e6';
export const INK_DARK = '#2a1a0d';
export function inkAt(u: number): string {
  const wet = Math.min(1, Math.max(0, (u - FRONT.u) / 0.2));
  const g = hexLin(PALETTE.SAND_MID).map((v, i) => v * (1 - wet) + hexLin(PALETTE.WET_SAND)[i] * wet * 0.85) as RGB;
  let L = lum(g) * (wet > 0 ? 0.75 : 1);
  // where the grass has closed and the sun is back, the ground is the lit grass (the mean of its middle and lit greens)
  const green = Math.min(1, Math.max(0, (u - 2.95) / 0.25));
  L = L * (1 - green) + ((lum(hexLin(PALETTE.GR_M)) + lum(hexLin(PALETTE.GR_L))) / 2) * green;
  const cLight = (lum(hexLin(INK_LIGHT)) + 0.05) / (L + 0.05);
  const cDark = (L + 0.05) / (lum(hexLin(INK_DARK)) + 0.05);
  return cLight >= cDark ? INK_LIGHT : INK_DARK;
}

// ---------------------------------------------------------------- the record, replayed
/** seconds of the passage's clock per hour of 8 March */
export const HOUR_S = 2.5;
/** the clock starts at 3 am, in the night's heaviest rain */
const T0 = 3 * HOUR_S;
/** the still frame (reduced motion, phones): 4 am, drops landing */
const STILL_T = 4.3 * HOUR_S;

interface Hourly { time: string[]; precipitation: number[]; cloud_cover: number[]; wind_speed_10m: number[]; wind_direction_10m: number[] }
const H = record.rain.hourly as Hourly;
// local hours 0..23 of 8 March (CET, UTC + 1): the UTC hours 23:00 on the 7th to 22:00 on the 8th
const i0 = H.time.indexOf('2025-03-07T23:00');
const DAY = Array.from({ length: 24 }, (_, h) => ({
  mm: H.precipitation[i0 + h],
  cloud: H.cloud_cover[i0 + h] / 100,
  mph: H.wind_speed_10m[i0 + h],
  from: H.wind_direction_10m[i0 + h],
}));
/** where the day's wind blows to on the page (north up): the hours' directions averaged as vectors weighted by their
 *  speed. One direction, fixed: cloud shadows, the mirrored sky and the gusts in the grass all travel along it. */
const WIND_DIR = (() => {
  let x = 0, y = 0;
  for (const d of DAY) { const a = (d.from * Math.PI) / 180 + Math.PI; x += Math.sin(a) * d.mph; y += -Math.cos(a) * d.mph; }
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l] as const;
})();
/** how hard it rains, 0..1, for an hour's modelled mm: a trace still shows a few drops, 1.4 mm (the day's most) is
 *  the heaviest */
const rainK = (mm: number) => (mm <= 0.04 ? 0.07 : 0.2 + 0.8 * Math.sqrt(Math.min(1, mm / 1.4)));
const RATE = DAY.map((d) => rainK(d.mm));
/** the accumulated rain over the day, 0..1: an exponential memory of three hours, periodic over the loop */
const ACC = (() => {
  const n = 24 * 20, out = new Float32Array(n);
  let a = 0;
  const tau = 3 * 20;
  for (let loop = 0; loop < 4; loop++)
    for (let i = 0; i < n; i++) {
      const h = i / 20, k = Math.floor(h), f = h - k;
      const r = DAY[k].mm * (1 - f) + DAY[(k + 1) % 24].mm * f;
      a += (r - a) / tau;
      out[i] = a;
    }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return out.map((v) => (v - lo) / (hi - lo || 1));
})();
const interp = (arr: ArrayLike<number>, h: number, per = 1) => {
  const n = arr.length, x = (((h * per) % n) + n) % n, k = Math.floor(x), f = x - k, s = f * f * (3 - 2 * f);
  return arr[k] * (1 - s) + arr[(k + 1) % n] * s;
};

export interface Readout { hour: number; mm: number; inches: number; cloud: number; mph: number }
function readoutAt(t: number): Readout {
  const hour = ((t / HOUR_S) % 24 + 24) % 24;
  const k = Math.floor(hour);
  return { hour, mm: DAY[k].mm, inches: DAY[k].mm / 25.4, cloud: DAY[k].cloud, mph: DAY[k].mph };
}

// ---------------------------------------------------------------- the noise texture (baked once, on idle time)
const NOISE = 512;
function* bakeNoise(out: Float32Array): Generator<void, void, void> {
  // white noise, blurred (a periodic Gaussian, sigma 2 texels), each channel to mean 0.5 and sd 0.17
  let s = 0x9e3779b9;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const N = NOISE, a = new Float32Array(N * N), b = new Float32Array(N * N);
  const R = 6, sig = 2.0, ker: number[] = [];
  for (let k = -R; k <= R; k++) ker.push(Math.exp(-(k * k) / (2 * sig * sig)));
  const ks = ker.reduce((x, y) => x + y, 0);
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < N * N; i++) a[i] = rnd();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (let k = -R; k <= R; k++) v += a[y * N + ((x + k + N) % N)] * ker[k + R];
      b[y * N + x] = v / ks;
    }
    yield;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (let k = -R; k <= R; k++) v += b[((y + k + N) % N) * N + x] * ker[k + R];
      a[y * N + x] = v / ks;
    }
    let m = 0, m2 = 0;
    for (let i = 0; i < N * N; i++) { m += a[i]; m2 += a[i] * a[i]; }
    m /= N * N;
    const sd = Math.sqrt(m2 / (N * N) - m * m);
    for (let i = 0; i < N * N; i++) out[i * 4 + c] = Math.min(1, Math.max(0, 0.5 + ((a[i] - m) / sd) * 0.17));
    yield;
  }
}

// ---------------------------------------------------------------- debug parameters
function readDebug() {
  const q = new URLSearchParams(location.search);
  const t = q.get('t');
  const gr = (q.get('growth') || '').split(',').map(parseFloat);
  return { t: t != null && t !== '' ? parseFloat(t) : null, still: q.has('still'), perf: q.has('perf'), debug: parseFloat(q.get('debug') || '0'), growth: gr.length === 4 && gr.every(isFinite) ? gr : MARK_GROWTH };
}

export interface GreeningOptions {
  getTop: () => number;
  /** the ground the passage comes out of at its top (sRGB 0..1; the room's own ground there); default SAND_TOP */
  from?: () => [number, number, number] | null;
  layout?: () => GreeningLayout;
  anchored?: number;
  ends?: 'flat' | 'fade';
  pointer?: boolean;
  /** report frame times to the room's governor (where no other layer's loop does) */
  govern?: boolean;
  reducedMotion?: boolean;
  onFrame?: (r: Readout) => void;
}
export interface GreeningHandle {
  setVisible(v: boolean): void;
  update(): void;
  relayout(): void;
  destroy(): void;
  /** the clock now (s) and what it replays */
  readout(): Readout;
}

/** the governor's tiers: the render's scale against the device's pixel ratio, and the frame rate (0: the display's);
 *  at the last the clock stops and a still frame is drawn, still anchored to the page */
const TIERS = [
  { scale: 1, fps: 0 },
  { scale: 0.75, fps: 0 },
  { scale: 0.5, fps: 0 },
  { scale: 0.5, fps: 30 },
  { scale: 0.5, fps: 30 },
];

export function mountGreening(host: HTMLElement, opts: GreeningOptions): GreeningHandle {
  const dbg = readDebug();
  const reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const anchored = opts.anchored != null;
  const MARGIN = opts.anchored ?? 0;
  canvas.style.cssText = anchored ? 'position:absolute;top:0;left:0;display:block;pointer-events:none;will-change:transform;' : 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  canvas.width = canvas.height = 1;
  host.appendChild(canvas);
  // (no WebGL: the lab shows a plain gradient; in the room the page's own ground through the slot is the fallback)
  const fallback = () => {
    if (opts.ends === 'fade') canvas.style.display = 'none';
    else canvas.style.background = `linear-gradient(${SAND_TOP}, ${SAND_TOP} 20%, #6a5a4a 40%, #5a6a3a 62%, #6e8a3a 74%, #0b7f93 82%, ${SEA_DEEP})`;
  };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
  const noop: GreeningHandle = { setVisible(v) { canvas.style.visibility = v ? '' : 'hidden'; }, update() {}, relayout() {}, destroy() { canvas.remove(); }, readout: () => readoutAt(T0) };
  if (!gl) { fallback(); return noop; }
  const gov = governor();
  let tier = gov.tier;
  const timer = dbg.perf ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;

  // the program, compiled in parallel from mount
  const pal: Record<string, RGB> = {};
  for (const [k, v] of Object.entries(PALETTE)) pal[k] = hexLin(v);
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fragmentShader(pal, GRASS_TILE));
  gl.compileShader(fs);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  // the grass tile's program, compiled alongside
  const bvs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(bvs, BAKE_VS);
  gl.compileShader(bvs);
  const bfs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(bfs, BAKE_FS);
  gl.compileShader(bfs);
  const bprog = gl.createProgram()!;
  gl.attachShader(bprog, bvs);
  gl.attachShader(bprog, bfs);
  gl.linkProgram(bprog);
  let linked = false, failed = false;
  const checkLinked = (wait: boolean) => {
    if (linked || failed) return linked;
    if (!wait && par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) || !gl.getProgramParameter(bprog, gl.LINK_STATUS)) {
      console.error('greening shader:', gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog) || gl.getShaderInfoLog(bvs) || gl.getShaderInfoLog(bfs) || gl.getProgramInfoLog(bprog));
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

  // the noise: baked on idle time; the first frame that needs it finishes it at once
  const noiseData = new Float32Array(NOISE * NOISE * 4);
  let bake: Generator<void, void, void> | null = bakeNoise(noiseData);
  let noiseTex: WebGLTexture | null = null;
  const finishNoise = (until: number) => {
    while (bake) {
      if (bake.next().done) bake = null;
      else if (performance.now() > until) return false;
    }
    if (!noiseTex) {
      noiseTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE, NOISE, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.from(noiseData, (v) => Math.round(v * 255)));
      // (no mipmaps: every lookup magnifies; a half-float target is not renderable without an extension)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    }
    return true;
  };
  let dead = false;
  // the grass tile: baked on the GPU in chunks of blades, on idle time from mount; the first frame that needs it
  // finishes it at once. Two textures (the highest blade, the earliest blade), mipmapped.
  const TN = GRASS_TILE * GRASS_TX;
  let grassA: WebGLTexture | null = null, grassB: WebGLTexture | null = null;
  let grassStep = 0;           // chunks done, over both passes
  const CHUNKS = Math.ceil(GRASS_BLADES / GRASS_CHUNK);
  let bakeFb: WebGLFramebuffer | null = null, bakeDepth: WebGLRenderbuffer | null = null;
  const bakeTex = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(TN) + 1, gl.RGBA8, TN, TN);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  };
  const bakeChunk = () => {
    if (grassStep >= 2 * CHUNKS) return true;
    const pass = grassStep < CHUNKS ? 0 : 1, chunk = grassStep % CHUNKS;
    if (!bakeFb) {
      grassA = bakeTex();
      grassB = bakeTex();
      bakeFb = gl.createFramebuffer()!;
      bakeDepth = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, bakeDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, TN, TN);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, bakeFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pass ? grassB : grassA, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, bakeDepth);
    gl.viewport(0, 0, TN, TN);
    if (chunk === 0) {
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.useProgram(bprog);
    gl.uniform1f(gl.getUniformLocation(bprog, 'uN'), TN);
    gl.uniform1f(gl.getUniformLocation(bprog, 'uTx'), GRASS_TX);
    gl.uniform1i(gl.getUniformLocation(bprog, 'uNC'), GRASS_CLUMPED);
    gl.uniform1i(gl.getUniformLocation(bprog, 'uBase'), chunk * GRASS_CHUNK);
    gl.uniform1i(gl.getUniformLocation(bprog, 'uPass'), pass);
    const n = Math.min(GRASS_CHUNK, GRASS_BLADES - chunk * GRASS_CHUNK);
    gl.disableVertexAttribArray(0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (BAKE_SEG + 1), n * 9);
    gl.enableVertexAttribArray(0);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    grassStep++;
    if (chunk === CHUNKS - 1) {
      gl.bindTexture(gl.TEXTURE_2D, pass ? grassB : grassA);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (grassStep >= 2 * CHUNKS) {
      gl.deleteFramebuffer(bakeFb);
      gl.deleteRenderbuffer(bakeDepth);
      return true;
    }
    return false;
  };
  const finishGrass = () => { while (!bakeChunk()); return true; };
  type Idle = (f: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(() => f({ timeRemaining: () => 6 }), 1));
  const pumpBake = () => {
    if (bake) ric((d) => { finishNoise(performance.now() + Math.max(3, Math.min(10, d.timeRemaining()))); pumpBake(); }, { timeout: 200 });
    else if (grassStep < 2 * CHUNKS) ric(() => { if (!dead && checkLinked(false)) bakeChunk(); pumpBake(); }, { timeout: 300 });
  };
  pumpBake();

  // ---- sizes
  let W = 1, VH = 1, CH = 1;
  let L: GreeningLayout = { width: 1, left: 0, rail: 0, unit: 1, view: 1, row: [PHOTO_ROW_U, PHOTO_ROW_U + 0.3], title: [0, 0, 0, 0] };
  const isStill = () => dbg.still || reduced || window.innerWidth < 960 || tier >= 4;
  const scale = () => Math.min(2, window.devicePixelRatio || 1) * TIERS[Math.min(4, Math.max(0, tier))].scale;
  function size() {
    const w = host.clientWidth || window.innerWidth, h = window.innerHeight;
    L = opts.layout?.() ?? { width: w, left: 0, rail: railOf(window.innerWidth), unit: host.clientHeight || h, view: host.clientHeight || h, row: [PHOTO_ROW_U, PHOTO_ROW_U + 0.3], title: [0, 0, 0, 0] };
    W = Math.max(1, L.width);
    VH = Math.max(1, L.unit);
    CH = anchored ? Math.round(L.view * (1 + 2 * MARGIN)) : L.view;
    if (anchored) {
      canvas.style.left = `${-L.left}px`;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${CH}px`;
    }
    const s = scale();
    const cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(CH * s));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }

  // ---- the pointer's trail: where it has been over the last PTR_S seconds (never over a photograph or a control)
  const PTR_S = 2.2, PTR_N = 8;
  const trail: { x: number; y: number; at: number }[] = [];
  const ptrData = new Float32Array(PTR_N * 3);
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || isStill() || !shown) return;
    const tg = e.target as Element | null;
    if (tg?.closest?.('figure, [data-room-photo], a, button, summary, input')) return;
    const y = e.clientY - opts.getTop();
    if (y < 0 || y > (PASSAGE_SCREENS + (L.ins?.[1] ?? 0)) * VH) return;
    const now = performance.now();
    const lastP = trail[trail.length - 1];
    if (lastP && now - lastP.at < 500 && Math.hypot(e.clientX - lastP.x, y - lastP.y) < 36) { if (now - lastP.at > 120) lastP.at = now; return; }
    trail.push({ x: e.clientX, y, at: now });
    if (trail.length > PTR_N) trail.shift();
    kick();
  };

  // ---- the clock: its own, real seconds, standing still while unseen
  let t = dbg.t ?? T0;
  const pinned = () => dbg.t != null || isStill();

  // the record's rain, hour by hour, as a texture the shader reads at any moment (linear between hours, repeating)
  const rateTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, rateTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 24, 1, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from(RATE, (v) => Math.round(v * 255)));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const markU = MARKS.map((m) => m.u), markC = MARKS.map((m) => coverOf(m.ndvi));
  const top = hexRGB(SAND_TOP), deep = hexRGB(SEA_DEEP);
  function render(clock: number, pan: number) {
    const hour = ((clock / HOUR_S) % 24 + 24) % 24;
    gl!.useProgram(prog);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, noiseTex);
    gl!.uniform1i(u('uNoise'), 0);
    gl!.uniform2f(u('uRes'), canvas.width, canvas.height);
    gl!.uniform1f(u('uScale'), canvas.width / W);
    gl!.uniform1f(u('uPan'), pan);
    gl!.uniform1f(u('uVH'), VH);
    gl!.uniform1f(u('uRail'), L.rail);
    gl!.uniform1f(u('uCol'), Math.max(1, W - L.rail));
    gl!.uniform2f(u('uRow'), L.row[0], L.row[1]);
    gl!.uniform2f(u('uIns'), L.ins?.[0] ?? 0, L.ins?.[1] ?? 0);
    gl!.uniform4f(u('uTitleB'), L.title[0], L.title[1], L.title[2], L.title[3]);
    gl!.uniform1f(u('uTight'), L.tight ? 1 : 0);
    gl!.uniform2f(u('uRowX'), L.tight?.x[0] ?? 0, L.tight?.x[1] ?? 0);
    const lb = L.tight?.label ?? [0, 0, 0, 0];
    gl!.uniform4f(u('uLabelB'), lb[0], lb[1], lb[2], lb[3]);
    gl!.uniform1f(u('uEnds'), opts.ends === 'fade' ? 0 : 1);
    const nowP = performance.now();
    let np = 0;
    for (const s of trail) {
      const a = (nowP - s.at) / 1000 / PTR_S;
      if (a >= 1) continue;
      ptrData[np * 3] = s.x; ptrData[np * 3 + 1] = s.y; ptrData[np * 3 + 2] = Math.min(1, (nowP - s.at) / 90) * (1 - a) * (1 - a);
      np++;
    }
    gl!.uniform3fv(u('uPtr[0]'), ptrData);
    gl!.uniform1i(u('uPtrN'), np);
    gl!.uniform1f(u('uT'), clock);
    gl!.uniform1f(u('uHourS'), HOUR_S);
    gl!.uniform1f(u('uHour0'), 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, rateTex);
    gl!.uniform1i(u('uRateTex'), 1);
    gl!.uniform1f(u('uAcc'), interp(ACC, hour, 20));
    gl!.uniform1f(u('uCloud'), interp(DAY.map((d) => d.cloud), hour));
    // the wind: the record gives where it blows from (degrees from north); on the page north is up
    // (one direction for the whole day, WIND_DIR: everything that travels in the shader is direction x clock, so a
    // direction that turned with the replayed hour swung every moving field round the page)
    gl!.uniform2f(u('uWind'), WIND_DIR[0], WIND_DIR[1]);
    gl!.uniform1f(u('uWindK'), Math.min(1, 0.25 + interp(DAY.map((d) => d.mph), hour) / 22));
    gl!.uniform4f(u('uMarkU'), markU[0], markU[1], markU[2], markU[3]);
    gl!.uniform4f(u('uMarkC'), markC[0], markC[1], markC[2], markC[3]);
    gl!.uniform1f(u('uShoreU'), SHORE_U);
    gl!.uniform1f(u('uLen'), PASSAGE_SCREENS);
    gl!.uniform3f(u('uTop'), top[0], top[1], top[2]);
    gl!.uniform3f(u('uDeep'), deep[0], deep[1], deep[2]);
    const fr = opts.from?.() ?? top;
    gl!.uniform3f(u('uFrom'), fr[0], fr[1], fr[2]);
    gl!.uniform1f(u('uDither'), 1);
    gl!.uniform1f(u('uDebug'), dbg.debug);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, grassA);
    gl!.uniform1i(u('uBladeA'), 2);
    gl!.activeTexture(gl!.TEXTURE3);
    gl!.bindTexture(gl!.TEXTURE_2D, grassB);
    gl!.uniform1i(u('uBladeB'), 3);
    // the tile's mip level for a device pixel (its texels per CSS px against the canvas's px per CSS px)
    gl!.uniform1f(u('uBladeLod'), Math.max(0, Math.log2(GRASS_TX / (canvas.width / W)) - 0.25));
    gl!.uniform4f(u('uMarkA'), dbg.growth[0], dbg.growth[1], dbg.growth[2], dbg.growth[3]);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  let shown = true, raf = 0, last = 0, lastDraw = 0, lastKey = '', lastTy = NaN;
  let gpuMs = 0, query: WebGLQuery | null = null;
  const frames: number[] = [];
  let perfEl: HTMLElement | null = null;
  if (dbg.perf) {
    perfEl = document.createElement('pre');
    perfEl.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9999;margin:0;padding:4px 8px;font:11px/1.4 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.55);pointer-events:none';
    document.body.appendChild(perfEl);
  }
  const win = window as unknown as { __greening?: Record<string, unknown> };

  function frame(now: number) {
    raf = 0;
    if (dead || failed || !shown || document.hidden) { last = 0; return; }
    if (!checkLinked(false) || !finishNoise(Infinity) || !finishGrass()) {
      if (!failed) raf = requestAnimationFrame(frame);
      return;
    }
    const topPx = opts.getTop();
    // anchored: the canvas sits in the passage's own box and is moved to where the window is (so it scrolls with the
    // page between frames); else it is the fixed layer and the ground is panned under it
    const slotH = (PASSAGE_SCREENS + (L.ins?.[1] ?? 0)) * VH;
    const pan = anchored ? Math.round(Math.max(0, Math.min(slotH - CH, -topPx - MARGIN * L.view))) : -topPx;
    if (anchored && pan !== lastTy) { lastTy = pan; canvas.style.transform = `translate3d(0, ${pan}px, 0)`; }
    // nothing of the passage on screen: no draw (the neighbours' grounds cover the screen)
    const onScreen = topPx < L.view - 1 && topPx + slotH > 1;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = onScreen && !pinned();
    if (running) t += dt;
    if (running && opts.govern && gov.forced === null && dt < 0.1) gov.frame(dt * 1000, now);
    while (trail.length && now - trail[0].at > PTR_S * 1000) trail.shift();
    const clock = pinned() ? (dbg.t ?? STILL_T) : t;
    const fps = TIERS[Math.min(4, tier)].fps;
    const key = `${pan.toFixed(2)}|${canvas.width}x${canvas.height}`;
    const due = !fps || now - lastDraw >= 1000 / fps - 3;
    if (onScreen && due && (running || key !== lastKey)) {
      if (timer && !query) { query = gl!.createQuery(); gl!.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
      render(clock, pan);
      lastDraw = now;
      lastKey = key;
      opts.onFrame?.(readoutAt(clock));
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
    if (perfEl && frames.length % 20 === 0) perfEl.textContent = `frame ${avg.toFixed(1)} ms · gpu ${gpuMs.toFixed(2)} ms · ${canvas.width}x${canvas.height} · tier ${tier}`;
    win.__greening = { t: clock, pan, tier, size: [canvas.width, canvas.height], gpuMs, avg, onScreen, hour: readoutAt(clock).hour };
    if (running || (onScreen && !due)) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => { if (!raf && !dead && shown) raf = requestAnimationFrame(frame); };
  (window as unknown as { __greeningShot?: (type?: string, q?: number) => string }).__greeningShot = (type = 'image/png', q?: number) => {
    checkLinked(true);
    finishNoise(Infinity);
    finishGrass();
    render(pinned() ? (dbg.t ?? STILL_T) : t, anchored ? (lastTy || 0) : -opts.getTop());
    return canvas.toDataURL(type, q);
  };

  // (calibration, with ?debug=7: the green's share of the photo column's ground that is not under water, between u0
  // and u1 screens down the passage, read from the frame as drawn at the canvas's own resolution)
  (window as unknown as { __greeningCover?: (u0: number, u1: number) => number }).__greeningCover = (u0, u1) => {
    checkLinked(true);
    finishNoise(Infinity);
    finishGrass();
    const pan = anchored ? (lastTy || 0) : -opts.getTop();
    render(pinned() ? (dbg.t ?? STILL_T) : t, pan);
    const s = canvas.width / W;
    const ya = Math.max(0, Math.round((u0 * VH - pan) * s)), yb = Math.min(canvas.height, Math.round((u1 * VH - pan) * s));
    const x0 = Math.round(L.rail * s), w = canvas.width - x0, h = yb - ya;
    if (w <= 0 || h <= 0) return -1;
    const px = new Uint8Array(w * h * 4);
    gl!.readPixels(x0, canvas.height - yb, w, h, gl!.RGBA, gl!.UNSIGNED_BYTE, px);
    let g = 0, land = 0;
    for (let i = 0; i < px.length; i += 4) { g += px[i]; land += 255 - px[i + 1]; }
    return land > 0 ? g / land : 0;
  };

  let rz = 0;
  const onResize = () => { clearTimeout(rz); rz = window.setTimeout(() => { size(); lastKey = ''; kick(); }, 100); };
  const onVis = () => { if (!document.hidden) kick(); };
  gov.onChange((tr) => { if (dead) return; tier = tr; size(); lastKey = ''; kick(); });
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  if (opts.pointer) window.addEventListener('pointermove', onPointer, { passive: true });
  (window as unknown as { __greeningSet?: (g: number[]) => void }).__greeningSet = (g) => { dbg.growth = g; lastKey = ''; kick(); };
  size();
  kick();
  return {
    setVisible(v: boolean) {
      if (v === shown) return;
      shown = v;
      canvas.style.visibility = v ? '' : 'hidden';
      if (v) { lastKey = ''; kick(); }
    },
    update: kick,
    relayout() { size(); lastKey = ''; kick(); },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      perfEl?.remove();
    },
    readout: () => readoutAt(pinned() ? (dbg.t ?? STILL_T) : t),
  };
}

// ---------------------------------------------------------------- the title
/** The title stands in the scene, on the page (a bar of wet sand under the photographs' row): it scrolls with the
 *  ground and is whole whenever it is in the window. Flung past, it is held: from the moment its heading was first
 *  wholly in the window (if the page carries it out again within TITLE_FAST_S) it stays readable for TITLE_GRACE_S, at the head of the column (the class 'is-held', which the
 *  page styles as position: fixed), then fades in TITLE_FADE_S: the same time however the visitor arrives.
 *  `at()` gives the heading's top in the window as the page lays it out (from cached page offsets: no layout reads
 *  here) and its height, and whether the place it is held at is clear (over the passage's open ground: a held title is
 *  never over a photograph; where it would be, the hold ends at once, in TITLE_CUT_S). */
export function mountGreeningTitle(el: HTMLElement, at: () => { top: number; height: number; clear?: boolean }, reduced = false): { destroy(): void; held(): boolean; reset(): void; rest(seconds: number): boolean; forget(): void } {
  let raf = 0, wholeAt = -1, backAt = -1, cutAt = -1, dead = false, held = false, lastKey = '', seen = false;
  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const { top, height, clear = true } = at();
    const whole = top >= 0 && top + height <= window.innerHeight;
    let op = 1, again = false;
    if (!reduced) {
      if (whole) seen = true;
      if (whole && wholeAt === -1 && !held) wholeAt = now;
      if (wholeAt >= 0) {
        const age = (now - wholeAt) / 1000;
        const grace = age < TITLE_GRACE_S ? 1 : 1 - Math.min(1, (age - TITLE_GRACE_S) / TITLE_FADE_S);
        if (grace <= 0) {
          // it has had its time: no hold again until it has left the window
          if (held) { held = false; backAt = now; }
          wholeAt = -2;
        } else if (held) {
          op = grace;
          again = true;
          if (!clear && cutAt < 0) cutAt = now;
          if (cutAt >= 0) {
            op = Math.min(op, 1 - (now - cutAt) / (TITLE_CUT_S * 1000));
            if (op <= 0) { op = 0; held = false; cutAt = -1; wholeAt = -2; backAt = now; }
          }
        }
        else if (!whole) {
          // carried out of the window: held only if it was there for less than TITLE_FAST_S (a fling); a visitor
          // who had it longer has read it, and it leaves with the page
          if (age < TITLE_FAST_S && clear) { held = true; cutAt = -1; op = grace; again = true; }
          else wholeAt = -2;
        }
      }
      // back on the page after a hold: it comes up again where it stands, if it is in the window
      if (backAt >= 0) {
        const k = Math.min(1, (now - backAt) / 300);
        op = k;
        if (k >= 1) backAt = -1; else again = true;
      }
      // (wholeAt -2: spent; it can be held again once it has gone right out of the window)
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
    /** the page's layout moved under the title (photographs arriving on a reload part way down): no hold from what it saw before */
    reset() { held = false; backAt = -1; cutAt = -1; wholeAt = -2; lastKey = ''; kick(); },
    /** The page has come to rest in the passage with the title out of the window and not yet seen on this visit: it
     *  comes up held at the head of the column (0.3 s), stays whole for `seconds`, then fades as after a fling. Only
     *  where the held place is clear; true if it was taken. */
    rest(seconds: number) {
      if (reduced || dead || held || seen || wholeAt >= 0) return false;
      const { top, height, clear = true } = at();
      if (!clear || (top + height > 0 && top < window.innerHeight)) return false;
      const now = performance.now();
      seen = true; held = true; cutAt = -1; backAt = now;
      wholeAt = now - (TITLE_GRACE_S - seconds - 0.3) * 1000;
      kick();
      return true;
    },
    /** the passage has left the window: the next visit starts afresh */
    forget() { if (!held) seen = false; } };
}
