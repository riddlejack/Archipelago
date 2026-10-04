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
// API (the room imports this file; the lab page uses the same calls):
//
//   import { mountGreening, mountGreeningTitle, PASSAGE_SCREENS, SAND_TOP, SEA_DEEP, MARKS, PHOTO_ROW_U, WORDS }
//     from '../../lab/_sand-to-sea-greening';
//   const g = mountGreening(hostEl, {
//     getTop: () => number,      // the passage element's top, viewport px (read once a frame, in the animation frame)
//     reducedMotion?: boolean,   // default: the media query; also still below 960 px wide
//     onFrame?: (r: Readout) => void,  // every drawn frame: the replayed hour and its rain (for a readout)
//   });
//   g.setVisible(bool)  // from an IntersectionObserver on the passage: false hides the canvas and stops everything
//   g.update()          // ask for a frame (window scroll and resize are already listened to)
//   g.destroy()
//   const title = mountGreeningTitle(titleEl, () => -passageTop / innerHeight);   // the title's timing and ink
//
// hostEl is a fixed, full-viewport layer under the page; the passage element is PASSAGE_SCREENS * 100vh tall. Above
// the passage the canvas draws SAND_TOP and below it SEA_DEEP, exactly, so the neighbouring sections' flat grounds
// (those colours) meet it with no seam.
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

import { VS, fragmentShader, BAKE_VS, BAKE_FS, BAKE_SEG } from './_sand-to-sea-greening-glsl';
import record from './_sand-to-sea-greening-record.json';
import { governor } from '../../components/room/governor';

// ---------------------------------------------------------------- the words (drafts until Jack approves them)
export const WORDS = {
  title: 'The greening',
  line: 'Drawn in JavaScript, seen from above. The rain is Barcelona’s on 8 March 2025 (modelled). The green is how green each place looked from orbit that April.',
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
/** the three photographs' row: its top, screens down the passage (in the early rain) */
export const PHOTO_ROW_U = 0.8;
/** the mean shoreline */
export const SHORE_U = 3.72;
/** the greenness marks: where each place's NDVI is reached, screens down the passage, in the room's order */
export const MARKS = record.greenness.places.map((pl, i) => ({ name: pl.name, ndvi: pl.ndvi, u: [1.5, 2.15, 2.75, 3.3][i] }));
/** NDVI to the share of ground the green covers (bare sand reads about 0.07, closed crowns about 0.8) */
export const coverOf = (ndvi: number) => Math.pow(Math.min(1, Math.max(0, (ndvi - 0.07) / 0.73)), 1.1) * 1.0;

/** The growth level at each mark (the cover field's offset, in blade ranks) that makes the ground's covered share
 *  there (of the ground that is not under water) equal coverOf(ndvi): measured on the drawn frames at a 2000 x 1200
 *  window (?debug=7; see the report) and set by hand. The land is laid out from the window's width, so at other
 *  sizes the share at a mark differs. */
export const MARK_GROWTH = [0.1, 0.8, 0.66, 3];

// ---------------------------------------------------------------- the grass tile
/** its period (CSS px), its texels per CSS px, its blades (the first GRASS_CLUMPED grow in clumps of 24), baked in
 *  chunks of GRASS_CHUNK */
const GRASS_TILE = 1024;
const GRASS_TX = 2;
const GRASS_CLUMPED = 700 * 24;
const GRASS_BLADES = GRASS_CLUMPED + 600000;
const GRASS_CHUNK = 40000;

/** The title's text in the window (CSS px: its left edge and how far its longest line runs, as the page lays it out;
 *  measured: 435 px at a 2000 px window) and the marks' labels
 *  (their right inset, width and height): the ground under them is kept to one material (see the shader's Hm), so
 *  their ink reads without a backing shape. A page that puts them elsewhere changes these. */
export const TITLE_BOX = (w: number) => ({ left: Math.max(380, w / 2 - 805 + 40), width: Math.min(445, w - 32) });
export const MARK_LABEL = { right: 64, width: 225, height: 16 };

/** The title's window, in screens scrolled since the passage's top met the screen's top: in from `in0` to `in1`
 *  (the rain then fills the screen and the photographs have gone), whole until `out0`, gone at `out1`; after it
 *  1.55 screens of the passage go by with nothing over them. */
export const TITLE_WINDOW = { in0: 1.12, in1: 1.22, out0: 1.78, out1: 1.95 };
/** on a fling past it the title stays whole for this long after it was first whole (s), then fades in FADE_S */
export const TITLE_GRACE_S = 1.7;
export const TITLE_FADE_S = 0.35;

// ---------------------------------------------------------------- the colours
/** the flat ground the passage comes out of (the desert act's): the mean of the drawn dry ripples */
export const SAND_TOP = '#c99354';
/** the flat ground it ends on (the Mallorca act's): the deep sea's mean */
export const SEA_DEEP = '#08325f';

const PALETTE: Record<string, string> = {
  // DSC_5106 (Erg Chebbi, 3 April 2025): the ripples' shadowed, middle and sunlit tones
  SAND_SH: '#9b6329', SAND_MID: '#ca9550', SAND_LIT: '#dead6c',
  // the same sand wet: about half its reflectance, and cooler and greyer (wet sand is never more orange than dry)
  WET_SAND: '#776650', WET_SAND_SH: '#54493b',
  // the grey of the rain sky in the water, and the paler sky as the rain passes; the sun's glint
  SKY_RAIN: '#7a848c', SKY_CLEAR: '#b3c2cc', SUN: '#fff4de',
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
  const wet = Math.min(1, Math.max(0, (u - 0.95) / 0.35));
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
  reducedMotion?: boolean;
  onFrame?: (r: Readout) => void;
}
export interface GreeningHandle {
  setVisible(v: boolean): void;
  update(): void;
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
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  canvas.width = canvas.height = 1;
  host.appendChild(canvas);
  const fallback = () => {
    canvas.style.background = `linear-gradient(${SAND_TOP}, ${SAND_TOP} 20%, #6a5a4a 40%, #5a6a3a 62%, #6e8a3a 74%, #0b7f93 82%, ${SEA_DEEP})`;
  };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const noop: GreeningHandle = { setVisible(v) { canvas.style.visibility = v ? '' : 'hidden'; }, update() {}, destroy() { canvas.remove(); }, readout: () => readoutAt(T0) };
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
  let W = 1, VH = 1;
  const isStill = () => dbg.still || reduced || window.innerWidth < 960 || tier >= 4;
  const scale = () => Math.min(2, window.devicePixelRatio || 1) * TIERS[Math.min(4, Math.max(0, tier))].scale;
  function size() {
    W = host.clientWidth || window.innerWidth;
    VH = host.clientHeight || window.innerHeight;
    const s = scale();
    const cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(VH * s));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }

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
    gl!.uniform1f(u('uT'), clock);
    gl!.uniform1f(u('uHourS'), HOUR_S);
    gl!.uniform1f(u('uHour0'), 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, rateTex);
    gl!.uniform1i(u('uRateTex'), 1);
    gl!.uniform1f(u('uAcc'), interp(ACC, hour, 20));
    gl!.uniform1f(u('uCloud'), interp(DAY.map((d) => d.cloud), hour));
    // the wind: the record gives where it blows from (degrees from north); on the page north is up
    const from = interp(DAY.map((d) => d.from), hour) * (Math.PI / 180) + Math.PI;
    gl!.uniform2f(u('uWind'), Math.sin(from), -Math.cos(from));
    gl!.uniform1f(u('uWindK'), Math.min(1, 0.25 + interp(DAY.map((d) => d.mph), hour) / 22));
    gl!.uniform4f(u('uMarkU'), markU[0], markU[1], markU[2], markU[3]);
    gl!.uniform4f(u('uMarkC'), markC[0], markC[1], markC[2], markC[3]);
    gl!.uniform1f(u('uShoreU'), SHORE_U);
    gl!.uniform1f(u('uLen'), PASSAGE_SCREENS);
    gl!.uniform3f(u('uTop'), top[0], top[1], top[2]);
    gl!.uniform3f(u('uDeep'), deep[0], deep[1], deep[2]);
    gl!.uniform1f(u('uDither'), 1);
    gl!.uniform1f(u('uDebug'), dbg.debug);
    const tb = TITLE_BOX(W);
    gl!.uniform2f(u('uTitleX'), tb.left, tb.left + tb.width);
    gl!.uniform3f(u('uLabel'), W - MARK_LABEL.right - MARK_LABEL.width / 2, MARK_LABEL.width / 2, MARK_LABEL.height / 2 + 22);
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

  let shown = true, raf = 0, last = 0, lastDraw = 0, lastKey = '';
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
    const pan = -topPx;
    // nothing of the passage on screen: no draw (the flat grounds cover the screen)
    const onScreen = topPx < VH - 1 && topPx + PASSAGE_SCREENS * VH > 1;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = onScreen && !pinned();
    if (running) t += dt;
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
    render(pinned() ? (dbg.t ?? STILL_T) : t, -opts.getTop());
    return canvas.toDataURL(type, q);
  };

  let rz = 0;
  const onResize = () => { clearTimeout(rz); rz = window.setTimeout(() => { size(); lastKey = ''; kick(); }, 100); };
  const onVis = () => { if (!document.hidden) kick(); };
  gov.onChange((tr) => { if (dead) return; tier = tr; size(); lastKey = ''; kick(); });
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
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
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      perfEl?.remove();
    },
    readout: () => readoutAt(pinned() ? (dbg.t ?? STILL_T) : t),
  };
}

// ---------------------------------------------------------------- the title
/** The title's opacity for f screens scrolled since the passage's top met the screen's top. */
export function titleK(f: number): number {
  const w = TITLE_WINDOW;
  const sm = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
  return Math.min(sm((f - w.in0) / (w.in1 - w.in0)), 1 - sm((f - w.out0) / (w.out1 - w.out0)));
}

/** The title in the scene: sticky in its track in the passage, so it stands still in the window while its stretch
 *  passes (whole for 0.56 screens of scroll); its ink computed from the ground under it, no shape behind it. Flung
 *  past, it stays whole for TITLE_GRACE_S from the moment it was first whole, then fades: the same time however the
 *  visitor arrives. While that hold outlasts its track the element gets the class 'is-held', which the page styles
 *  as position: fixed at the same place (top 16vh, its own margin). */
export function mountGreeningTitle(el: HTMLElement, getF: () => number): { destroy(): void } {
  let raf = 0, wholeAt = -1, dead = false;
  el.style.color = inkAt((TITLE_WINDOW.in1 + TITLE_WINDOW.out0) / 2 + 0.3);
  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const f = getF();
    const k = titleK(f);
    if (k >= 0.999 && wholeAt < 0) wholeAt = now;
    let shown = k, grace = 0;
    if (wholeAt >= 0) {
      const age = (now - wholeAt) / 1000;
      grace = age < TITLE_GRACE_S ? 1 : 1 - Math.min(1, (age - TITLE_GRACE_S) / TITLE_FADE_S);
      shown = Math.max(k, grace);
      if (k <= 0 && grace <= 0) wholeAt = -1;
    }
    el.style.opacity = shown.toFixed(3);
    el.style.visibility = shown > 0 ? 'visible' : 'hidden';
    // flung past its stretch while still held: kept where it stood in the window until the hold has run
    el.classList.toggle('is-held', grace > 0 && k < 1);
    // (the page may clear the scene's small labels from under it on a narrow screen)
    document.documentElement.classList.toggle('greening-title-on', shown > 0.02);
    // keep running while it is changing on its own (the grace), else wait for the next scroll
    if (grace > 0 && k < 1) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick);
  kick();
  return { destroy() { dead = true; if (raf) cancelAnimationFrame(raf); window.removeEventListener('scroll', kick); window.removeEventListener('resize', kick); } };
}
