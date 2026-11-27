// The water ground (High places room, piece 2): the ground the lake's photographs lie on, from the lake story to
// the foot of February. Water drawn in code: it rings where the pointer moves, a click or a tap drops a stone, and
// when the visitor holds still it settles to glass, as the lake did for the 68 frames.
//
//   const water = mount(host, { feedGovernor: true, type: '<the page's blocks of type>' });
//
// `host` is the element the water lies behind (in the room: the room itself, rail and column alike). It must be
// positioned, and its content must stack above z-index 0. mount() puts one layer in it as its first child:
//   1. the ground as CSS gradients, the whole height of the host: the water's colour at every height. This is what
//      shows before the first frame, without WebGL2, behind a photograph that has not loaded, and for the one
//      frame a fling outruns the canvas.
//   2. one WebGL2 canvas a window high plus a margin, at the screen's own pixels (tier 0), moved down the page with
//      the scroll in the same frame its picture is drawn for that place, so what it draws never slides against
//      the rows: between frames it scrolls with the page like any other element. Only the ground that shows is
//      drawn: the rectangles between and beside the photographs (`covers`), worked out when the layout is read.
//      state().shaded says how many megapixels the last frame shaded.
//
// What is drawn (the shaders are _high-places-water-glsl.ts):
// - The mirror. The still lake gives back what stands over it. Every photograph in the host that the record knows
//   ([data-photo="<content id>"]) is in the record as a grid of its own colours, 40 across by 6 down, and the
//   colours along its foot, 96 across (pipeline/high_places_water.py, records/generated/high-places/water.json:
//   `mirror`, `foot`). Under each row they run down the water as long soft columns, the foot of the photograph
//   first and sharpest, as the village does in the lower half of the stack photograph; beside a row the water takes the photograph's colours at the heights they occur,
//   out across the rail. Away from the rows it is the lake's own colour: the silver of the dawn frames' water
//   (the record's `mid` of each April row), and in February the blue-black of the boat frame and the dusk ferry
//   frame (their `mid`, not the edges of the warm frames beside the rail).
// - Two lights. April's water is pale and February's is dark, and nothing between is left to chance: at every
//   height the picture is held above FLOOR (pale water, dark ink) or below CAP (dark water, pale ink), in the
//   field and again in the shader, rings and glints included. Where April's last row gives way to February's
//   first, the silver darkens down the open water; it passes between the two bounds over a short band (the
//   crossing), set in the widest stretch of that water with no type in it.
// - Inks. Each block of type (`type`) takes its ink from the water under it: a near-black in the water's own hue
//   on pale water, WATER_INK.pale on dark. A block in a sticky rail is followed down the page without reading the
//   layout; while the crossing passes under it, it is away (faded out before the band reaches it, back in the
//   other ink once it has gone by), as Abisko's rail is under its cloud. So type holds 4.5:1 on every painted
//   pixel in every state by its ink alone: nothing is dimmed under it and there is no box behind it.
// - Stones. A click or a tap is a splash: rings whose crests are the real ones of a splash in deep water (see the
//   shader), and a second, shorter set from the rebound.
// - The pointer's wake. A pointer moving faster than the waves leaves the common front of all the rings its path
//   would have sent: two long waves leaving the path at an angle, closed by an arc round where it met the water
//   and one round where it is (or stopped). A pointer slower than the waves leaves separate rings. They all add,
//   so they cross and interfere; they pass under everything and are bounced by nothing. In February's water every
//   wave is longer, slower, heavier and lasts longer.
// - The resting ripple. Short waves running with the modelled wind of the hour of the photographs at that height
//   (Open-Meteo, ECMWF IFS; modelled, not measured): its strength from the wind's speed, its patchiness from the
//   gusts over the mean, its direction the wind's own with north up the page, seen from as low as the photographs
//   were taken, so the crests lie nearly level. Its lines are as fine as the dawn frames' at the size they are
//   shown (about six device px apart; DSC_7654 has five to six). April: 07:00 CEST, 28 April 2025. February: the
//   mean of midday on the 24th and the 25th (the rows mix the two days): lighter wind, gustier, so sparser.
// - Glass. The visitor is still by the rule of Hold still (_high-places-still.ts: no scroll, wheel or touch, and a
//   pointer whose place on the screen has not changed, for WAIT seconds; the constants are that file's). Then the
//   ripple dies away over DIE seconds; with it gone and the last ring faded the loop stops and nothing is drawn
//   until something moves. Any movement brings the ripple back in RELEASE seconds.
// - No frost: the record puts the air at 13.1 C and 15.2 C at midday on 24 and 25 February 2025 (the days' lowest
//   hours 4.3 and 4.6 C), above freezing, so none is drawn.
//
// In a room (photography/high-places/_lake.ts) the host is the whole room and the water lies in a part of it:
// `range` says where (px from the host's top, read with the layout), and everything here is then measured from the
// range's top. A picture the page stands in for with an element of its own ([data-water-photo="<id>"]: the foot of
// the Hold still scene) is mirrored like any other, from the record's entry of that name or from one the page
// hands in (`records`: the scene's own colours, not the finished photograph's). Boxes are read as laid out, less any translation a
// row is under on its way in. Type outside the range is left to the page. `fadeVar` names a custom property the
// crossing's fade is written to instead of the block's opacity, for a page that fades the same blocks itself.
//
// Still (reduced motion, below 960 px, the governor's last tier, or no float target): the glass with four finished
// rings set into the open ground; one frame when the window has moved, none otherwise; no clock, no pointer.
// Nothing is drawn while the host is off screen or the page is hidden.
//
// Debug: ?water=glass | rest | ring:<x>,<y>:<seconds> | wake[:<seconds>][@<y>] (x, y in px from the host's top
// left; each pins the picture; rest runs the ripple's clock unless &at=<seconds> pins that too), ?waterperf
// collects frame times in window.__waterPerf, ?density=<n> holds the canvas at n device px per CSS px,
// ?tier=0..4 holds the governor (components/room/governor.ts: 0 the screen's own pixels, 1 the rings at half
// resolution and a 2 MP canvas, 2 a 1.4 MP canvas, 3 a 1 MP canvas at 30 frames a second, 4 the still).
import record from '../../atmosphere/records/generated/high-places/water.json';
import { governor, TIER_MAX } from '../../components/room/governor';
import { FORE, FRAG, RING_FRAG, RING_VERT, ROW_TEXELS, VERT } from './_high-places-water-glsl';

type Lab = [number, number, number];
type Lch = [number, number, number];
interface PhotoRec {
  name: string;
  hour: string;
  left?: Lch[];
  right?: Lch[];
  light: Lch;
  mid: Lch;
  dark: Lch;
  /** the photograph's colours on a grid, OKLab x 1000, rows from the top (colours.mirror) */
  mirror: number[];
  /** the colours along its foot, finer across, the same way */
  foot: number[];
}
interface HourRec {
  local: string;
  wind_ms: number;
  wind_from_deg: number;
  gust_ms: number;
  temp_c: number;
  freezing: boolean;
}
const REC = record as unknown as { hours: Record<string, HourRec>; photos: Record<string, PhotoRec>; colours: { mirror: { cols: number; rows: number; foot: number } } };
const MC = REC.colours.mirror.cols;
const MR = REC.colours.mirror.rows;
const FC = REC.colours.mirror.foot;

// --- stillness: the constants of _high-places-still.ts, so the two pieces agree ---------------------------------
const WAIT = 0.6; // seconds of stillness before the water starts to settle
const DIE = 6.4; // the ripple is gone this long after that: seven seconds after the last movement
const RELEASE = 0.5; // any movement brings it back in this long

// --- the picture ---------------------------------------------------------------------------------------------
/** pale water: nothing is painted darker than this (relative luminance), so the dark inks hold 4.5:1 on it */
const FLOOR = 0.205;
/** dark water: nothing is painted brighter than this, so the pale inks hold 4.5:1 on it */
const CAP = 0.14;
/** what the picture keeps clear of each bound (8-bit rounding and the dither) */
const EDGE_LO = 0.006;
const EDGE_HI = 0.004;
/** The inks. On dark water: these two (5.0:1 and 4.6:1 on CAP itself). On pale water: OKLCH lightness `darkL`
 *  and `darkMutedL` at chroma 0.02 in the hue of the water under the type (4.8:1 and 4.7:1 on FLOOR itself). */
export const WATER_INK = { pale: { ink: '#f6f3ed', muted: '#eeebe4' }, darkL: 0.14, darkMutedL: 0.165, darkC: 0.02, floor: FLOOR, cap: CAP } as const;
/** tier 0 draws at the screen's own pixels, up to this many in the canvas (a 2000 x 1200 window at 2x is 11.1) */
const MAX_BACKING_MP = 14;
const TIER_MP = [0, 2.0, 1.4, 1.0, 2.5];
const MARGIN = 96; // CSS px of canvas above and below the window (the CSS ground shows where a fling outruns it)
const SIGMA = 260; // px: how far a row's own water colour reaches up and down the page
const FEATHER = 36;
const MAX_SRC = 72;
const MAX_RECTS = 192;
/** the field: CSS px between its texels across and down the page */
const GX = 6;
const GY = 12;
/** the mirror: how far a photograph's colours reach beside it, across a gutter, above it; the lake's own share */
const SIG_SIDE = 250;
const SIG_SEAM = 26;
const SIG_UP = 64;
const LAKE_A = 0.2;
const LAKE_F = 0.55;
/** February's black water gives a photograph back at this share of April's */
const MIRROR_F = 0.32;
/** px of clear water a block of type keeps between itself and the crossing before it starts to go */
const INK_FADE = 30;
const BLOCKERS =
  'a, button, summary, input, select, textarea, label, video, img, picture, canvas, svg, [role="slider"], [tabindex], [data-clip], [data-viewer], [data-map], [data-instrument], dialog';
const COVERS = '[data-photo] img, [data-photo] video, [data-water-cover]';
const TYPE = 'h1, h2, h3, h4, p, li, dt, dd, figcaption, blockquote, details, [data-water-type]';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smoother = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const mixLab = (p: Lab, r: Lab, t: number): Lab => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t];
function labToLin([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, 0, 1),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, 0, 1),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s, 0, 1),
  ];
}
const lum = (c: Lab) => {
  const [r, g, b] = labToLin(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour with its lightness moved (hue and chroma kept) until its luminance is inside lo..hi. In place. */
function bound(c: Lab, lo: number, hi: number): Lab {
  let y = lum(c);
  for (let i = 0; i < 5 && (y < lo || y > hi); i++) {
    c[0] = y < lo ? Math.max(c[0] + 0.004, c[0] * Math.cbrt((lo * 1.012) / Math.max(y, 1e-5))) : c[0] * Math.cbrt((hi * 0.988) / y);
    y = lum(c);
  }
  return c;
}
const cssLab = ([l, a, b]: Lab) => `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})`;
const hex = (c: Lab) =>
  '#' +
  labToLin(c)
    .map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'))
    .join('');
const lchLab = ([l, c, h]: Lch): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];

// A photograph's colour as the water gives it back. A nearly grey frame (the dawn rows, the black water) keeps a
// little of the lake's own blue so the ground is never neutral.
const LAKE_HUE = 250;
/** on April's pale water: lifted into the light, the shadows no darker than the far shore's reflection */
function paleTone(L: number, a: number, b: number, out: Float32Array | Lab, o = 0) {
  const c = Math.hypot(a, b);
  const w = Math.min(1, c / 0.02);
  const k = Math.min(1.1, 0.17 / Math.max(c, 1e-4)) * w;
  const f = 0.01 * (1 - w);
  out[o] = Math.max(0.6, 0.61 + (L - 0.25) * 0.33 + 0.14 * Math.max(0, L - 0.7));
  out[o + 1] = a * k + f * Math.cos((LAKE_HUE * Math.PI) / 180);
  out[o + 2] = b * k + f * Math.sin((LAKE_HUE * Math.PI) / 180);
}
/** on February's black water: kept low, the snow a grey */
function darkTone(L: number, a: number, b: number, out: Float32Array | Lab, o = 0) {
  const c = Math.hypot(a, b);
  const k = Math.min(0.8, 0.05 / Math.max(c, 1e-4));
  out[o] = 0.12 + 0.36 * L;
  out[o + 1] = a * k;
  out[o + 2] = b * k;
}
const meanLab = (cs: Lab[], ws?: number[]): Lab => {
  const acc: Lab = [0, 0, 0];
  let sum = 0;
  cs.forEach((c, i) => {
    const w = ws ? ws[i] : 1;
    for (let k = 0; k < 3; k++) acc[k] += c[k] * w;
    sum += w;
  });
  return [acc[0] / sum, acc[1] / sum, acc[2] / sum];
};
// February's water: the black of the dusk ferry frame (its water's middle; the boat frame's left with Jack's cut of
// November 27), a little more of its own blue than the frame's pixels hold at that depth, so it reads as blue-black
// on a screen.
const FEB_LAKE: Lab = (() => {
  const from = ['hallstatt-feb-20250224-005'].map((id) => REC.photos[id]).filter(Boolean);
  const m = from.length ? meanLab(from.map((r) => lchLab(r.mid))) : lchLab([0.21, 0.017, 211]);
  const c = Math.hypot(m[1], m[2]) || 1;
  const k = 0.03 / c;
  return [0.19, m[1] * k, m[2] * k];
})();
const FEB_LIGHT: Lab = bound([0.5, FEB_LAKE[1] * 0.4, FEB_LAKE[2] * 0.4], 0, CAP - EDGE_HI);
const FEB_DARK: Lab = [0.085, FEB_LAKE[1] * 0.5, FEB_LAKE[2] * 0.5];

// --- the wind, from the record ---------------------------------------------------------------------------------
/** page y over plane y for the resting ripple: the photographs' own low angle over the lake, lower than the rings' */
const REST_FORE = 0.16;
interface Regime {
  /** the way the ripple travels on the page (the wind's own way with north up the page, seen from low), unit */
  dir: [number, number];
  /** the ripple's length on the page, CSS px, where the screen has the pixels for it */
  len: number;
  /** slope of the resting ripple, in the units a ring's is in */
  slope: number;
  /** 0 even .. 1 in patches */
  gust: number;
  speed: number;
  from: number;
}
function regime(speed: number, fromDeg: number, gust: number): Regime {
  const to = ((fromDeg + 180) * Math.PI) / 180;
  const x = Math.sin(to);
  const y = -Math.cos(to) / REST_FORE;
  const n = Math.hypot(x, y);
  return {
    dir: [x / n, y / n],
    len: 2 + 0.55 * speed,
    slope: 0.5 + 0.16 * speed,
    gust: clamp((gust / Math.max(0.2, speed) - 1.5) / 3.5, 0, 1),
    speed,
    from: fromDeg,
  };
}
const H = REC.hours;
const APRIL = regime(H.april.wind_ms, H.april.wind_from_deg, H.april.gust_ms);
// February's rows mix the two days: the mean of the two middays (the direction from the mean of the two vectors)
const FEBRUARY = (() => {
  const v = [H.feb24, H.feb25].map((h) => {
    const a = (h.wind_from_deg * Math.PI) / 180;
    return [Math.sin(a) * h.wind_ms, Math.cos(a) * h.wind_ms];
  });
  const from = ((Math.atan2(v[0][0] + v[1][0], v[0][1] + v[1][1]) * 180) / Math.PI + 360) % 360;
  return regime((H.feb24.wind_ms + H.feb25.wind_ms) / 2, from, (H.feb24.gust_ms + H.feb25.gust_ms) / 2);
})();
/** Whether the record's air was below freezing at either February midday. It was not, so no frost is drawn
 *  (and none is written: if a new record ever says true, the frost is still to be made). */
export const FROST = H.feb24.freezing || H.feb25.freezing;
/** The record the water is drawn from, for the page's words (modelled, not measured). */
export const WATER_RECORD = { april: H.april, feb24: H.feb24, feb25: H.feb25, frost: FROST } as const;

// --- rings -------------------------------------------------------------------------------------------------------
interface Source {
  /** a stone's rings; a ring where the pointer met the water; a stretch of the pointer's path */
  kind: 'stone' | 'ring' | 'wake';
  /** the older end (host px) and when the pointer was there, s; a ring has one point: B is A */
  ax: number;
  ay: number;
  ta: number;
  bx: number;
  by: number;
  tb: number;
  amp: number;
  /** the wave's size, px on the plane (its length is 4.44 of it) */
  a: number;
  /** the front's speed, px a second on the plane */
  v: number;
  life: number;
  rn: number;
  /** the band: its width in px, and how much it widens per px of radius */
  sig: number;
  beta: number;
  /** a wake stretch that is the first of its path, or the last: the arc round that end is drawn */
  capA: boolean;
  capB: boolean;
  /** where a stretch hands over to its neighbours: the path's direction on the plane at A, and at B (unit) */
  m: [number, number, number, number];
}
const mixn = (a: number, b: number, t: number) => a + (b - a) * t;

export interface WaterOptions {
  /** what the pointer does not ring: a selector (photographs, clips, links and controls by default) */
  blockers?: string;
  /** what hides the water wholly, so it is not drawn there: a selector (the photographs' own images by default) */
  covers?: string;
  /** the blocks of type that take their ink from the water under them: a selector */
  type?: string;
  /** report frame intervals to the room's governor (a lab page has no room loop to do it) */
  feedGovernor?: boolean;
  /** px over which the water comes in at the host's top and goes at its foot (0: it meets the edges whole) */
  fadeTop?: number;
  fadeBottom?: number;
  /** where the water lies in the host: its top and its foot, px from the host's top (default: the whole host);
   *  called whenever the layout is read */
  range?: (host: DOMRect) => [number, number];
  /** a custom property that takes a block's fade over the crossing (0 to 1) instead of its opacity */
  fadeVar?: string;
  /** records of pictures the page stands in for ([data-water-photo="<id>"]), in the shape of the record's own
   *  (pipeline/high_places_water.py): hour, light, mid, dark, mirror, foot */
  records?: Record<string, unknown>;
}
export interface WaterHandle {
  destroy(): void;
  /** read the layout again (rows moved, images loaded) */
  measure(): void;
  /** drop a stone at a place in the host, px */
  drop(x: number, y: number): void;
  /** what the water is doing now (for the checks) */
  state(): Record<string, number | string | boolean>;
}

export function mount(host: HTMLElement, options: WaterOptions = {}): WaterHandle {
  const q = new URLSearchParams(location.search);
  const dbg = q.get('water') ?? '';
  const pinClock = q.has('at') ? Math.max(0, Number(q.get('at')) || 0) : null;
  const holdDensity = Math.max(0, Number(q.get('density')) || 0);
  const blockers = options.blockers ?? BLOCKERS;
  const ranged = !!options.range;
  const gov = governor();
  const perf = q.has('waterperf') ? { frames: 0, js: 0, jsMax: 0, intervals: [] as number[], draws: 0, shadedMax: 0 } : null;
  if (perf) (window as unknown as { __waterPerf: typeof perf }).__waterPerf = perf;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };

  // --- the layer -------------------------------------------------------------------------------------------------
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.water = '';
  layer.style.cssText = `position:absolute;left:0;top:0;right:0;${options.range ? 'height:0' : 'bottom:0'};z-index:0;pointer-events:none;overflow:hidden;overflow:clip`;
  const ground = document.createElement('div');
  ground.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;will-change:transform;visibility:hidden';
  layer.append(ground, canvas);
  host.prepend(layer);
  host.style.setProperty('--water-ink', WATER_INK.pale.ink);
  host.style.setProperty('--water-ink-muted', WATER_INK.pale.muted);

  // --- GL ---------------------------------------------------------------------------------------------------------
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  let ok = !!gl;
  let floatTarget = false;
  let progWater: WebGLProgram | null = null;
  let progRing: WebGLProgram | null = null;
  let vaoRects: WebGLVertexArrayObject | null = null;
  let vaoRing: WebGLVertexArrayObject | null = null;
  let instBuf: WebGLBuffer | null = null;
  let rectBuf: WebGLBuffer | null = null;
  let texGround: WebGLTexture | null = null;
  let texRows: WebGLTexture | null = null;
  let texNoise: WebGLTexture | null = null;
  let texRings: WebGLTexture | null = null;
  let fbo: WebGLFramebuffer | null = null;
  let ringW = 0;
  let ringH = 0;
  const uW: Record<string, WebGLUniformLocation | null> = {};
  const uR: Record<string, WebGLUniformLocation | null> = {};
  const INST = 18; // floats a source
  const inst = new Float32Array(MAX_SRC * INST);
  const rectVerts = new Float32Array(MAX_RECTS * 12);
  let lost = false;

  const program = (g: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram | null => {
    const sh = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) console.warn('water:', g.getShaderInfoLog(s));
      return s;
    };
    const p = g.createProgram()!;
    g.attachShader(p, sh(g.VERTEX_SHADER, vs));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, fs));
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) {
      console.warn('water:', g.getProgramInfoLog(p));
      return null;
    }
    return p;
  };
  const tex2d = (g: WebGL2RenderingContext, filter: number, wrap: number) => {
    const t = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wrap);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const initGL = (): boolean => {
    const g = gl;
    if (!g) return false;
    floatTarget = !!(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'));
    progWater = program(g, VERT, FRAG);
    progRing = program(g, RING_VERT, RING_FRAG);
    if (!progWater || !progRing) return false;
    for (const n of ['uGround', 'uRows', 'uRings', 'uNoise', 'uView', 'uWinTop', 'uField', 'uCell', 'uTime', 'uRest', 'uRings01', 'uWindA', 'uWindB', 'uLookA', 'uLookB', 'uFeather']) uW[n] = g.getUniformLocation(progWater, n);
    for (const n of ['uView', 'uWinTop']) uR[n] = g.getUniformLocation(progRing, n);
    // the open ground: two triangles a rectangle, rewritten when the window moves
    vaoRects = g.createVertexArray();
    g.bindVertexArray(vaoRects);
    rectBuf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, rectBuf);
    g.bufferData(g.ARRAY_BUFFER, rectVerts.byteLength, g.DYNAMIC_DRAW);
    const lp = g.getAttribLocation(progWater, 'p');
    g.enableVertexAttribArray(lp);
    g.vertexAttribPointer(lp, 2, g.FLOAT, false, 0, 0);
    // a ring's quad, one instance a source
    vaoRing = g.createVertexArray();
    g.bindVertexArray(vaoRing);
    const corner = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, corner);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const lc = g.getAttribLocation(progRing, 'aCorner');
    g.enableVertexAttribArray(lc);
    g.vertexAttribPointer(lc, 2, g.FLOAT, false, 0, 0);
    instBuf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, instBuf);
    g.bufferData(g.ARRAY_BUFFER, inst.byteLength, g.DYNAMIC_DRAW);
    const at = (name: string, size: number, off: number) => {
      const l = g.getAttribLocation(progRing!, name);
      if (l < 0) return;
      g.enableVertexAttribArray(l);
      g.vertexAttribPointer(l, size, g.FLOAT, false, INST * 4, off);
      g.vertexAttribDivisor(l, 1);
    };
    at('aAB', 4, 0);
    at('aM', 4, 16);
    at('aT', 4, 32);
    at('aP', 4, 48);
    at('aS', 2, 64);
    g.bindVertexArray(null);
    // noise: four channels, white, repeating
    texNoise = tex2d(g, g.LINEAR, g.REPEAT);
    const nz = new Uint8Array(256 * 256 * 4);
    let seed = 20250428;
    for (let i = 0; i < nz.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      nz[i] = (seed >>> 24) & 255;
    }
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 256, 256, 0, g.RGBA, g.UNSIGNED_BYTE, nz);
    texGround = tex2d(g, g.LINEAR, g.CLAMP_TO_EDGE);
    texRows = tex2d(g, g.LINEAR, g.CLAMP_TO_EDGE);
    texRings = tex2d(g, g.LINEAR, g.CLAMP_TO_EDGE);
    fbo = g.createFramebuffer();
    ringW = ringH = 0;
    g.useProgram(progWater);
    g.uniform1i(uW.uGround, 0);
    g.uniform1i(uW.uRows, 1);
    g.uniform1i(uW.uRings, 2);
    g.uniform1i(uW.uNoise, 3);
    g.disable(g.DEPTH_TEST);
    g.clearColor(0, 0, 0, 0);
    return true;
  };
  if (ok) ok = initGL();

  // --- the field: what the glass gives back at every place, the two lights, the open ground, the type ------------
  let hostTop = 0; // page px
  let hostLeft = 0;
  let W = 0; // host, CSS px
  let HH = 0;
  let fieldCols = 0;
  let fieldRows = 0;
  let seasonAt: Float32Array = new Float32Array(0);
  /** by field row: +1 pale water (dark ink holds), -1 dark water (pale ink holds), 0 the crossing */
  let zone: Int8Array = new Int8Array(0);
  /** by field row: px to the nearest row that is not pale water, and to the nearest that is not dark */
  let toNotPale: Float32Array = new Float32Array(0);
  let toNotDark: Float32Array = new Float32Array(0);
  /** by field row: the hue of the water there, as an index into the dark inks */
  let hueAt: Uint8Array = new Uint8Array(0);
  let fieldDirty = true;
  let groundData: Float32Array = new Float32Array(0);
  let rowData: Float32Array = new Float32Array(0);
  /** the open ground: x0, y0, x1, y1 a rectangle, host px, top to bottom */
  let rects: Float32Array = new Float32Array(0);
  let rectCount = 0;
  let crossings: number[] = [];
  let stillRings: Source[] = [];
  let geo = '';
  let measureMs = 0;

  interface Fig {
    x0: number;
    x1: number;
    top: number;
    bot: number;
    rec: PhotoRec;
    feb: number;
    /** nothing of its row stands on that side of it: its colours run out across the page there */
    freeL: boolean;
    freeR: boolean;
    /** where the next row down begins (its reflection passes behind it) */
    next: number;
    grid: Float32Array;
    foot: Float32Array;
    wx: Float32Array;
    gu: Float32Array;
    line: Float32Array;
  }
  interface Row {
    top: number;
    bot: number;
    figs: Fig[];
    season: number;
    lake: Lab;
    light: Lab;
    dark: Lab;
  }

  // --- the type ----------------------------------------------------------------------------------------------------
  interface Stick {
    /** its `top`, the highest it sits in its container, and the lowest (host px) */
    top: number;
    natural: number;
    limit: number;
  }
  interface Block {
    el: HTMLElement;
    /** host px; for a block in a sticky box, from that box's top */
    y: number;
    h: number;
    stick: Stick | null;
    ink: string;
    o: string;
  }
  let blocks: Block[] = [];
  const HUES = 12;
  const darkInks: { ink: string; muted: string }[] = [];
  for (let i = 0; i < HUES; i++) {
    const h = ((i + 0.5) / HUES) * 360;
    darkInks.push({ ink: hex(lchLab([WATER_INK.darkL, WATER_INK.darkC, h])), muted: hex(lchLab([WATER_INK.darkMutedL, WATER_INK.darkC, h])) });
  }
  const stickTop = (s: Stick, y: number) => clamp(y + s.top, s.natural, Math.max(s.natural, s.limit));
  const setFade = (b: Block, o: string) => {
    if (o === b.o) return;
    b.o = o;
    if (!options.fadeVar) b.el.style.opacity = o;
    else if (o) b.el.style.setProperty(options.fadeVar, o);
    else b.el.style.removeProperty(options.fadeVar);
  };
  const release = (b: Block) => {
    setFade(b, '');
    if (!b.ink) return;
    b.ink = '';
    delete b.el.dataset.waterInk;
    b.el.style.removeProperty('--ink');
    b.el.style.removeProperty('--ink-muted');
  };
  /** Give every block the ink of the water under it now; a block the crossing is under is away. */
  const inks = () => {
    inkRaf = 0;
    if (!fieldRows) return;
    const y = window.scrollY - hostTop;
    const last = fieldRows - 1;
    for (const b of blocks) {
      const y0 = b.stick ? stickTop(b.stick, y) + b.y : b.y;
      // a block in a sticky box that is over the range's top edge or above it, or below its foot, is the page's
      if (ranged && b.stick && (y0 < 0 || y0 >= HH)) {
        release(b);
        continue;
      }
      const i0 = clamp(Math.floor(y0 / GY), 0, last);
      const i1 = clamp(Math.ceil((y0 + b.h) / GY), 0, last);
      let pale = Math.min(toNotPale[i0], toNotPale[i1]);
      let dark = Math.min(toNotDark[i0], toNotDark[i1]);
      for (let i = i0; i <= i1 && (pale > 0 || dark > 0); i++) {
        if (zone[i] !== 1) pale = 0;
        if (zone[i] !== -1) dark = 0;
      }
      const im = clamp(Math.round((y0 + b.h / 2) / GY), 0, last);
      const ink = pale > dark ? `d${hueAt[im]}` : dark > pale ? 'p' : b.stick ? b.ink || 'p' : seasonAt[im] < 0.4 ? `d${hueAt[im]}` : 'p';
      // (only a block that travels with a sticky box goes away over the crossing; one that stands on the page keeps
      // the ink of the water most of it stands on)
      const vis = b.stick ? smoother((Math.max(pale, dark) - GY / 2) / INK_FADE) : 1;
      // a block in a sticky box keeps the ink it has while its water's hue only drifts; it changes ink out of sight
      if (ink !== b.ink && !(b.stick && b.ink[0] === 'd' && ink[0] === 'd' && vis > 0)) {
        b.ink = ink;
        const d = ink[0] === 'd' ? darkInks[Number(ink.slice(1))] : WATER_INK.pale;
        b.el.dataset.waterInk = ink[0] === 'd' ? 'dark' : 'pale';
        b.el.style.setProperty('--ink', d.ink);
        b.el.style.setProperty('--ink-muted', d.muted);
      }
      setFade(b, vis >= 0.995 ? '' : vis.toFixed(2));
    }
  };
  let inkRaf = 0;
  const inkSoon = () => {
    if (!inkRaf) inkRaf = requestAnimationFrame(inks);
  };

  /** An element's box as it is laid out: less any translation it or a box it is in is under (a row on its way in). */
  const settled = (el: Element): DOMRect => {
    const r = el.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    for (let a: Element | null = el; a && a !== host; a = a.parentElement) {
      const t = getComputedStyle(a).transform;
      if (!t || t === 'none') continue;
      const m = new DOMMatrixReadOnly(t);
      dx += m.e;
      dy += m.f;
    }
    return dx || dy ? new DOMRect(r.left - dx, r.top - dy, r.width, r.height) : r;
  };
  const measure = (force = false) => {
    const t0 = performance.now();
    const whole = host.getBoundingClientRect();
    const Y = window.scrollY;
    // the water's own box: the host, or the part of it the page names; everything below is measured from its top
    let hr: { left: number; top: number; width: number; height: number } = whole;
    if (options.range) {
      const [a, b] = options.range(whole);
      // (to whole px, outwards: no sliver of the host's own ground between the water and what stands at its head)
      const top = clamp(Math.floor(a), 0, Math.round(whole.height));
      const foot = clamp(Math.ceil(b), top, Math.round(whole.height));
      hr = { left: whole.left, top: whole.top + top, width: whole.width, height: foot - top };
      layer.style.top = `${top}px`;
      layer.style.height = `${foot - top}px`;
    }
    const key = `${Math.round(hr.width)}x${Math.round(hr.height)}x${window.innerHeight}x${Math.round(hr.top + Y)}`;
    if (key === geo && !force) return;
    geo = key;
    hostTop = hr.top + Y;
    hostLeft = hr.left + window.scrollX;
    W = hr.width;
    HH = hr.height;

    // the photographs, grouped into rows
    const figs: Fig[] = [];
    for (const el of host.querySelectorAll<HTMLElement>('[data-photo], [data-water-photo]')) {
      const id = el.dataset.waterPhoto ?? el.dataset.photo ?? '';
      const rec = (options.records?.[id] as PhotoRec | undefined) ?? REC.photos[id];
      if (!rec) continue;
      const r = settled(el.querySelector('.photo__frame') ?? el.querySelector('img') ?? el);
      if (r.width < 2 || r.height < 2) continue;
      const feb = rec.hour === 'april' ? 0 : 1;
      const tone = feb ? darkTone : paleTone;
      const grid = new Float32Array(MC * MR * 3);
      for (let i = 0; i < MC * MR; i++) tone(rec.mirror[i * 3] / 1000, rec.mirror[i * 3 + 1] / 1000, rec.mirror[i * 3 + 2] / 1000, grid, i * 3);
      const foot = new Float32Array(FC * 3);
      for (let i = 0; i < FC; i++) tone(rec.foot[i * 3] / 1000, rec.foot[i * 3 + 1] / 1000, rec.foot[i * 3 + 2] / 1000, foot, i * 3);
      figs.push({ x0: r.left - hr.left, x1: r.right - hr.left, top: r.top - hr.top, bot: r.bottom - hr.top, rec, feb, freeL: true, freeR: true, next: Infinity, grid, foot, wx: new Float32Array(0), gu: new Float32Array(0), line: new Float32Array(FC * 3) });
    }
    figs.sort((a, b) => a.top - b.top || a.x0 - b.x0);
    const groups: Fig[][] = [];
    for (const f of figs) {
      const g = groups[groups.length - 1];
      if (g && (f.top + f.bot) / 2 < Math.max(...g.map((x) => x.bot)) && (f.top + f.bot) / 2 > Math.min(...g.map((x) => x.top))) g.push(f);
      else groups.push([f]);
    }
    const rows: Row[] = [];
    for (const g of groups) {
      g.sort((a, b) => a.x0 - b.x0);
      g.forEach((f, i) => {
        f.freeL = i === 0;
        f.freeR = i === g.length - 1;
      });
      const ws = g.map((f) => f.x1 - f.x0);
      const tone = (c: Lch): Lab => {
        const l = lchLab(c);
        const out: Lab = [0, 0, 0];
        paleTone(l[0], l[1], l[2], out);
        return out;
      };
      // the far shore as pale water gives it back: its own hue, as dark as pale water is ever painted
      const shore = meanLab(g.map((f) => lchLab(f.rec.dark)), ws);
      const sc = Math.min(1.3, 0.035 / Math.max(1e-4, Math.hypot(shore[1], shore[2])));
      const sky = meanLab(g.map((f) => lchLab(f.rec.light)), ws);
      const kc = Math.min(0.25, 0.018 / Math.max(1e-4, Math.hypot(sky[1], sky[2])));
      rows.push({
        top: Math.min(...g.map((f) => f.top)),
        bot: Math.max(...g.map((f) => f.bot)),
        figs: g,
        season: g.reduce((s, f, i) => s + f.feb * ws[i], 0) / ws.reduce((s, w) => s + w, 0) >= 0.5 ? 1 : 0,
        lake: meanLab(g.map((f) => tone(f.rec.mid)), ws),
        light: [0.975, sky[1] * kc, sky[2] * kc],
        dark: bound([0.58, shore[1] * sc, shore[2] * sc], FLOOR + EDGE_LO, FLOOR + EDGE_LO + 0.012),
      });
    }
    rows.forEach((r, i) => {
      for (const f of r.figs) f.next = rows[i + 1]?.top ?? Infinity;
    });

    // the type: where each block is (a block in a sticky box by its place in the box, and how far the box travels)
    for (const b of blocks) {
      b.el.style.removeProperty(options.fadeVar ?? 'opacity');
    }
    const sticks = new Map<Element, Stick | null>();
    const stickOf = (el: Element): { box: Element; s: Stick } | null => {
      for (let a = el.parentElement; a && a !== host; a = a.parentElement) {
        let s = sticks.get(a);
        if (s === undefined) {
          const cs = getComputedStyle(a);
          s = null;
          if (cs.position === 'sticky' && a.parentElement) {
            const pr = a.parentElement.getBoundingClientRect();
            const ps = getComputedStyle(a.parentElement);
            const natural = pr.top - hr.top + (parseFloat(ps.paddingTop) || 0) + (parseFloat(ps.borderTopWidth) || 0) + (parseFloat(cs.marginTop) || 0);
            s = { top: parseFloat(cs.top) || 0, natural, limit: pr.bottom - hr.top - (parseFloat(ps.paddingBottom) || 0) - a.getBoundingClientRect().height };
          }
          sticks.set(a, s);
        }
        if (s) return { box: a, s };
      }
      return null;
    };
    const old = new Map(blocks.map((b) => [b.el, b]));
    // (a page that names its own blocks may name a caption that hangs under a photograph)
    const found = [...host.querySelectorAll<HTMLElement>(options.type ?? TYPE)].filter((el) => !el.closest(options.type ? '[data-water], dialog' : '[data-water], [data-photo], dialog'));
    blocks = [];
    for (const el of found) {
      // the outermost block that matches takes the ink for what is in it
      if (found.some((o) => o !== el && o.contains(el))) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 2 || r.width < 2) continue;
      const st = stickOf(el);
      // (a block that stands on the page outside the water's part of it is not the water's)
      if (ranged && !st && (r.bottom - hr.top <= 0 || r.top - hr.top >= hr.height)) continue;
      const was = old.get(el);
      blocks.push({ el, y: st ? r.top - st.box.getBoundingClientRect().top : r.top - hr.top, h: r.height, stick: st?.s ?? null, ink: was?.ink ?? '', o: '' });
      old.delete(el);
    }
    for (const b of old.values()) {
      delete b.el.dataset.waterInk;
      b.el.style.removeProperty('--ink');
      b.el.style.removeProperty('--ink-muted');
    }
    // (a block is given its ink afresh: whatever released it since the last reading is forgotten)
    for (const b of blocks) if (b.ink && b.el.dataset.waterInk === undefined) b.ink = '';

    // --- the two lights down the page: 0 April, 1 February, and between two rows of different seasons the
    // passage from one to the other, with its crossing where no type stands -------------------------------------
    const n = Math.max(2, Math.ceil(HH / GY) + 1);
    const cols = Math.max(2, Math.ceil(W / GX) + 1);
    fieldRows = n;
    fieldCols = cols;
    const tau = new Float32Array(n);
    const lo = new Float32Array(n);
    const hi = new Float32Array(n);
    // (by field row: where on the way from April to February the lake's own colour meets each bound)
    const tLoAt = new Float32Array(n).fill(0.3);
    const tHiAt = new Float32Array(n).fill(0.45);
    crossings = [];
    const firstApril = rows.find((r) => r.season === 0);
    const fallbackLake: Lab = [0.74, 0.016 * Math.cos((LAKE_HUE * Math.PI) / 180), 0.016 * Math.sin((LAKE_HUE * Math.PI) / 180)];
    /** April's own water at a height: the rows' lakes, each reaching SIGMA up and down the page */
    const aprilAt = (y: number, pick: (r: Row) => Lab, fallback: Lab): Lab => {
      const acc: Lab = [0, 0, 0];
      let ws = 0;
      for (const row of rows) {
        if (row.season) continue;
        const d = y < row.top ? row.top - y : y > row.bot ? y - row.bot : 0;
        const z = d / SIGMA;
        const w = Math.exp(-0.5 * z * z) + 1e-7 / (1 + z * z);
        const c = pick(row);
        for (let k = 0; k < 3; k++) acc[k] += w * c[k];
        ws += w;
      }
      return ws ? [acc[0] / ws, acc[1] / ws, acc[2] / ws] : fallback;
    };
    tau.fill(rows[0]?.season ?? 0);
    const staticType = blocks.filter((b) => !b.stick).map((b) => [b.y, b.y + b.h]);
    let from = 0;
    for (let r = 0; r + 1 < rows.length; r++) {
      const a = rows[r];
      const b = rows[r + 1];
      if (a.season === b.season) continue;
      // the passage runs from the foot of the one row to the head of the other; the crossing lies in the open
      // water between them, and February's dark goes on deepening beside its own first row
      const flank = (row: Row) => Math.min(300, 0.5 * (row.bot - row.top));
      const ya = Math.max(from, a.season ? a.bot - flank(a) : a.bot);
      const yb = Math.max(ya + 1, b.season ? b.top + flank(b) : b.top);
      const o0 = Math.max(ya, a.bot);
      const o1 = Math.max(o0 + 1, b.top - Math.min(110, (b.top - o0) * 0.25));
      const span = o1 - o0;
      const hz = clamp(span * 0.06, Math.min(36, span / 3), 56);
      // where the lake's own colour passes each bound on its way from the one season to the other
      const lakeA = aprilAt(a.season ? b.top : a.bot, (row) => row.lake, fallbackLake);
      const meets = (want: number) => {
        let t0 = 0;
        let t1 = 1;
        for (let i = 0; i < 22; i++) {
          const t = (t0 + t1) / 2;
          if (lum(mixLab(lakeA, FEB_LAKE, t)) > want) t0 = t;
          else t1 = t;
        }
        return (t0 + t1) / 2;
      };
      const tLo = meets(FLOOR + EDGE_LO + 0.004);
      const tHi = meets(CAP - EDGE_HI - 0.004);
      // the crossing: in the widest stretch of the passage with no type in it, towards its February end; if the
      // type leaves no room there, anywhere in the open water between the two rows
      const clear = INK_FADE + hz + GY;
      const widest = (s0: number, s1: number): [number, number] | null => {
        let best: [number, number] | null = null;
        let at = s0;
        for (const [t, u] of [...staticType.filter(([t, u]) => u > s0 - clear && t < s1 + clear).sort((p, q) => p[0] - q[0]), [s1 + clear, Infinity]]) {
          const end = Math.min(s1, t - clear);
          if (end >= at && (!best || end - at > best[1] - best[0])) best = [at, end];
          at = Math.max(at, u + clear);
        }
        return best;
      };
      const p0 = o0 + span * (a.season ? 0.12 : 0.3) + hz;
      const p1 = Math.max(p0, o1 - span * (a.season ? 0.3 : 0.12) - hz);
      const best = widest(p0, p1) ?? widest(o0 + hz, Math.max(o0 + hz, o1 - hz)) ?? [p0, p1];
      const yc = best[0] + (best[1] - best[0]) * (a.season ? 0.35 : 0.65);
      crossings.push(Math.round(yc));
      // one smooth turn from the one water to the other (a tanh), set so the lake's colour is between the two
      // bounds for hz px at the crossing; it has all but arrived at each end of the passage
      const uLo = Math.atanh(2 * tLo - 1);
      const uHi = Math.atanh(2 * tHi - 1);
      const w = hz / Math.max(1e-3, uHi - uLo);
      const mid = a.season ? ya + yb - yc : yc;
      const y0 = mid - (w * (uLo + uHi)) / 2;
      const turn = (y: number) => 0.5 * (1 + Math.tanh((y - y0) / w));
      const t0 = turn(ya);
      const t1 = turn(yb);
      const rise = (y: number) => clamp((turn(y) - t0) / Math.max(1e-6, t1 - t0), 0, 1);
      const curve = a.season ? (y: number) => rise(ya + yb - y) : rise;
      for (let i = clamp(Math.ceil(ya / GY), 0, n); i < n; i++) {
        tau[i] = i * GY >= yb ? b.season : curve(i * GY);
        tLoAt[i] = tLo;
        tHiAt[i] = tHi;
      }
      from = yb;
    }
    // the bounds: pale water down to the crossing's near edge, dark water from its far edge; inside it the floor
    // falls away and the ceiling comes down, so the picture passes from the one to the other without a step
    for (let i = 0; i < n; i++) {
      const u = (tau[i] - tLoAt[i]) / Math.max(1e-6, tHiAt[i] - tLoAt[i]);
      lo[i] = u <= 1e-4 ? FLOOR : FLOOR * Math.max(0, 1 - 2.2 * u);
      hi[i] = u <= 1e-4 ? 4 : u >= 1 - 1e-4 ? CAP : CAP ** Math.sqrt(u);
    }

    // --- the rows texture: the sky and the shore a tipped face gives back, and the bounds ---------------------------
    rowData = new Float32Array(n * ROW_TEXELS * 4);
    seasonAt = tau;
    zone = new Int8Array(n);
    hueAt = new Uint8Array(n);
    const loP = new Float32Array(n);
    const hiP = new Float32Array(n);
    const presentAt = new Float32Array(n);
    const lakeRow: Lab[] = new Array(n);
    const fadeTop = options.fadeTop ?? 0;
    const fadeBottom = options.fadeBottom ?? 0;
    const fbLight: Lab = [0.975, 0, 0];
    const fbDark: Lab = bound([0.58, 0, -0.02], FLOOR + EDGE_LO, FLOOR + EDGE_LO + 0.012);
    for (let i = 0; i < n; i++) {
      const y = i * GY;
      const t = tau[i];
      zone[i] = lo[i] >= FLOOR - 1e-6 ? 1 : hi[i] <= CAP + 1e-6 ? -1 : 0;
      loP[i] = lo[i] > 0 ? lo[i] + EDGE_LO : 0;
      hiP[i] = hi[i] > 1 ? 4 : hi[i] - EDGE_HI;
      lakeRow[i] = t < 1 ? aprilAt(y, (r) => r.lake, firstApril?.lake ?? fallbackLake) : FEB_LAKE;
      const light = bound(mixLab(t < 1 ? aprilAt(y, (r) => r.light, fbLight) : FEB_LIGHT, FEB_LIGHT, t), loP[i], Math.min(1, hiP[i]));
      const dark = bound(mixLab(t < 1 ? aprilAt(y, (r) => r.dark, fbDark) : FEB_DARK, FEB_DARK, t), loP[i], Math.min(1, hiP[i]));
      const present = (fadeTop > 0 ? smoother(y / fadeTop) : 1) * (fadeBottom > 0 ? smoother((HH - y) / fadeBottom) : 1);
      presentAt[i] = present;
      const l = labToLin(light);
      const d = labToLin(dark);
      // (the ripple's season: April's until the water has all but crossed, February's from there)
      const ripple = smoother((t - 0.25) / 0.5);
      rowData.set([l[0], l[1], l[2], ripple, d[0], d[1], d[2], present, loP[i], hiP[i], mixn(1, 0.35, t), 0], i * ROW_TEXELS * 4);
    }
    toNotPale = new Float32Array(n);
    toNotDark = new Float32Array(n);
    for (const [want, out] of [[1, toNotPale], [-1, toNotDark]] as const) {
      let d = Infinity;
      for (let i = 0; i < n; i++) out[i] = d = zone[i] === want ? d + GY : 0;
      d = Infinity;
      for (let i = n - 1; i >= 0; i--) out[i] = Math.min(out[i], (d = zone[i] === want ? d + GY : 0));
    }

    // --- the field: what the glass gives back, cell by cell ------------------------------------------------------------
    groundData = new Float32Array(cols * n * 4);
    const css: Lab[] = new Array(n);
    for (const f of figs) {
      const w = f.x1 - f.x0;
      f.wx = new Float32Array(cols);
      f.gu = new Float32Array(cols);
      for (let c = 0; c < cols; c++) {
        const x = c * GX;
        const d = x < f.x0 ? f.x0 - x : x > f.x1 ? x - f.x1 : 0;
        const sig = d === 0 ? 1 : (x < f.x0 ? f.freeL : f.freeR) ? SIG_SIDE : SIG_SEAM;
        f.wx[c] = Math.exp(-0.5 * (d / sig) ** 2) * (f.feb ? MIRROR_F : 1);
        // beyond its edge the photograph is given back turned over, as a reflection is
        f.gu[c] = x < f.x0 ? d / w : x > f.x1 ? 1 - d / w : (x - f.x0) / w;
      }
    }
    const sinX = new Float32Array(cols);
    const cosX = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      sinX[c] = Math.sin((c * GX) / 170);
      cosX[c] = Math.cos((c * GX) / 170);
    }
    // (a foot column's place in the grid's columns: which two it lies between, and how far towards the second;
    // a grid column keeps its colour across most of its width and turns to its neighbour's at the edge)
    const gi = new Int32Array(FC);
    const gf = new Float32Array(FC);
    for (let k = 0; k < FC; k++) {
      const gx = clamp(((k + 0.5) / FC) * MC - 0.5, 0, MC - 1.001);
      gi[k] = Math.floor(gx);
      const lin = gx - gi[k];
      gf[k] = lin * lin * (3 - 2 * lin);
    }
    const active: Fig[] = [];
    const wy: number[] = [];
    const wav: number[] = [];
    const cell: Lab = [0, 0, 0];
    for (let j = 0; j < n; j++) {
      const y = j * GY;
      const t = tau[j];
      active.length = wy.length = wav.length = 0;
      for (const f of figs) {
        if ((f.feb && t <= 0) || (!f.feb && t >= 1)) continue;
        const h = f.bot - f.top;
        let w = 1;
        let v = (y - f.top) / h;
        let wave = 0;
        let far = 1; // 0: the foot's own colours; 1: the photograph's, from the grid
        if (y > f.bot) {
          // under the photograph: the colours along its foot, drawn down the water (a little more of what stands
          // above them, the further down); fainter with distance and once they have passed behind the next row
          const d = y - f.bot;
          w = Math.exp(-0.5 * (d / clamp(0.55 * h, 160, 420)) ** 2) * (y > f.next ? Math.exp(-(y - f.next) / 140) : 1);
          v = 1 - (0.25 * d) / h;
          wave = 1.5 + 9 * Math.min(1, d / 300);
          far = smoother((d - 0.1 * h) / (0.5 * h));
        } else if (y < f.top) {
          const d = f.top - y;
          w = Math.exp(-0.5 * (d / SIG_UP) ** 2);
          v = (0.25 * d) / h;
          wave = 1.5;
        }
        if (w < 0.004) continue;
        // this height of the photograph: two rows of its grid, mixed, drawn out to the foot's columns; just under
        // the photograph the foot's own colours, as sharp as its edge, giving way to the grid's further down
        const gv = clamp(clamp(v, 0, 1) * MR - 0.5, 0, MR - 1);
        const r0 = Math.min(MR - 2, Math.floor(gv));
        const fv = gv - r0;
        const g = f.grid;
        const a0 = r0 * MC * 3;
        const a1 = a0 + MC * 3;
        for (let k = 0; k < FC; k++) {
          const o = gi[k] * 3;
          const fx = gf[k];
          for (let ch = 0; ch < 3; ch++) {
            const p0 = g[a0 + o + ch] * (1 - fv) + g[a1 + o + ch] * fv;
            const p1 = g[a0 + o + 3 + ch] * (1 - fv) + g[a1 + o + 3 + ch] * fv;
            f.line[k * 3 + ch] = f.foot[k * 3 + ch] * (1 - far) + (p0 * (1 - fx) + p1 * fx) * far;
          }
        }
        active.push(f);
        wy.push(w);
        wav.push(wave / (f.x1 - f.x0));
      }
      const lake = lakeRow[j];
      const sy = Math.sin(y / 41);
      const cy = Math.cos(y / 41);
      const s2 = Math.sin(y / 17.3 + 1.7);
      const mean: Lab = [0, 0, 0];
      for (let c = 0; c < cols; c++) {
        // the columns waver a little: more, the further down the water they have run
        const waver = 0.7 * (sy * cosX[c] + cy * sinX[c]) + 0.3 * s2;
        let aL = LAKE_A * lake[0];
        let aA = LAKE_A * lake[1];
        let aB = LAKE_A * lake[2];
        let aW = LAKE_A;
        let fL = LAKE_F * FEB_LAKE[0];
        let fA = LAKE_F * FEB_LAKE[1];
        let fB = LAKE_F * FEB_LAKE[2];
        let fW = LAKE_F;
        for (let a = 0; a < active.length; a++) {
          const f = active[a];
          const w = f.wx[c] * wy[a];
          if (w < 0.003) continue;
          const gx = clamp((f.gu[c] + waver * wav[a]) * FC - 0.5, 0, FC - 1.001);
          const i0 = Math.floor(gx);
          const fx = gx - i0;
          const o = i0 * 3;
          const L = f.line[o] * (1 - fx) + f.line[o + 3] * fx;
          const A = f.line[o + 1] * (1 - fx) + f.line[o + 4] * fx;
          const B = f.line[o + 2] * (1 - fx) + f.line[o + 5] * fx;
          if (f.feb) (fL += w * L), (fA += w * A), (fB += w * B), (fW += w);
          else (aL += w * L), (aA += w * A), (aB += w * B), (aW += w);
        }
        cell[0] = (aL / aW) * (1 - t) + (fL / fW) * t;
        cell[1] = (aA / aW) * (1 - t) + (fA / fW) * t;
        cell[2] = (aB / aW) * (1 - t) + (fB / fW) * t;
        bound(cell, loP[j], hiP[j]);
        for (let k = 0; k < 3; k++) mean[k] += cell[k] / cols;
        const rgb = labToLin(cell);
        const o = (j * cols + c) * 4;
        groundData[o] = rgb[0];
        groundData[o + 1] = rgb[1];
        groundData[o + 2] = rgb[2];
        groundData[o + 3] = 1;
      }
      css[j] = bound(mean, loP[j], hiP[j]);
      hueAt[j] = Math.floor((((Math.atan2(mean[2], mean[1]) / (2 * Math.PI)) % 1) + 1) * HUES) % HUES;
    }
    fieldDirty = true;

    // the CSS ground under the canvas
    ground.textContent = '';
    const CHUNK = 2400;
    for (let y0 = 0; y0 < HH; y0 += CHUNK) {
      const h = Math.min(CHUNK, HH - y0);
      const parts: string[] = [];
      for (let y = 0; y <= h + GY; y += GY) {
        const yy = Math.min(y, h + 1);
        const at = clamp(Math.round((y0 + yy) / GY), 0, n - 1);
        // (where the water comes in or goes, the ground under the canvas goes with it)
        const c = cssLab(css[at]);
        parts.push(`${presentAt[at] < 0.999 ? c.replace(')', ` / ${presentAt[at].toFixed(3)})`) : c} ${(yy + 1).toFixed(0)}px`);
      }
      const d = document.createElement('div');
      d.style.cssText = `position:absolute;left:0;right:0;top:${y0 - 1}px;height:${h + 2}px;background-image:linear-gradient(in oklab to bottom, ${parts.join(', ')})`;
      ground.appendChild(d);
    }

    // --- the open ground: the host less what covers it, as rectangles (the water runs a px under each cover) ----------
    {
      const covers: [number, number, number, number][] = [];
      for (const el of host.querySelectorAll<HTMLElement>(options.covers ?? COVERS)) {
        const r = settled(el);
        if (r.width < 4 || r.height < 4) continue;
        covers.push([r.left - hr.left + 1, r.top - hr.top + 1, r.right - hr.left - 1, r.bottom - hr.top - 1]);
      }
      const ys = [...new Set([0, HH, ...covers.flatMap((c) => [clamp(c[1], 0, HH), clamp(c[3], 0, HH)])])].sort((a, b) => a - b);
      const out: number[] = [];
      let prev: number[] = [];
      let prevAt = -1;
      for (let i = 0; i + 1 < ys.length; i++) {
        const ya = ys[i];
        const yb = ys[i + 1];
        if (yb - ya <= 0) continue;
        const over = covers.filter((c) => c[1] <= ya && c[3] >= yb).sort((p, q) => p[0] - q[0]);
        const spans: number[] = [];
        let x = 0;
        for (const c of over) {
          if (c[0] > x) spans.push(x, Math.min(W, c[0]));
          x = Math.max(x, c[2]);
        }
        if (x < W) spans.push(x, W);
        // the same stretches as the band above: one rectangle carries on
        if (prevAt >= 0 && spans.length === prev.length && spans.every((v, k) => v === prev[k])) {
          for (let k = 0; k < spans.length / 2; k++) out[prevAt + k * 4 + 3] = yb;
        } else {
          prevAt = out.length;
          for (let k = 0; k < spans.length; k += 2) out.push(spans[k], ya, spans[k + 1], yb);
          prev = spans;
        }
      }
      rects = new Float32Array(out);
      rectCount = out.length / 4;
    }

    // the still's rings: one in each of the four widest stretches of open ground between the rows, towards the
    // far side and then nearer the rail in turn (clear of a story's lines, which keep to the left), each at a
    // different age; on a phone they are younger, so a ring is no wider than the screen
    const bands: { top: number; bot: number }[] = [];
    let prev = 0;
    for (const row of rows) {
      if (row.top - prev > 150) bands.push({ top: prev, bot: row.top });
      prev = Math.max(prev, row.bot);
    }
    if (HH - prev > 150) bands.push({ top: prev, bot: HH });
    bands.sort((a, b) => b.bot - b.top - (a.bot - a.top));
    const small = narrow.matches;
    const ages = small ? [1.0, 0.7, 1.15, 0.85] : [2.3, 1.5, 2.9, 1.9];
    stillRings = bands
      .slice(0, 4)
      .sort((a, b) => a.top - b.top)
      .flatMap((b, i) => stone(W * (i % 2 ? (small ? 0.3 : 0.52) : small ? 0.68 : 0.76), b.top + (b.bot - b.top) * (i % 2 ? 0.56 : 0.44), -ages[i]));
    inks();
    measureMs = performance.now() - t0;
  };

  const seasonAtY = (y: number) => (fieldRows ? seasonAt[clamp(Math.round(y / GY), 0, fieldRows - 1)] : 0);
  // A stone and its rebound (the water closing over it sends a second, shorter train after the first); a ring
  // where the pointer meets the water or moves slower than the waves; a stretch of a faster pointer's path.
  // In February's water every wave is longer, slower, heavier and lasts longer.
  function stone(x: number, y: number, t0: number): Source[] {
    const s = seasonAtY(y);
    const a = mixn(10, 13.5, s);
    const v = mixn(132, 90, s);
    const first: Source = { kind: 'stone', ax: x, ay: y, ta: t0, bx: x, by: y, tb: t0, amp: mixn(1.5, 1.8, s), a, v, life: mixn(7, 9, s), rn: 420, sig: mixn(26, 34, s), beta: 0.06, capA: false, capB: false, m: [1, 0, 1, 0] };
    return [first, { ...first, ta: t0 + 0.17, tb: t0 + 0.17, amp: mixn(0.85, 1, s), a: a * 0.7, v: v * 0.6, sig: first.sig * 0.7 }];
  }
  function stretch(ax: number, ay: number, ta: number, bx: number, by: number, tb: number, strength: number): Source {
    const s = seasonAtY((ay + by) / 2);
    const a = mixn(7.2, 9.6, s);
    let dx = bx - ax;
    let dy = (by - ay) / FORE;
    const n = Math.hypot(dx, dy) || 1;
    dx /= n;
    dy /= n;
    return { kind: 'wake', ax, ay, ta, bx, by, tb, amp: mixn(1.3, 1.55, s) * strength, a, v: WAKE_V(s), life: mixn(2.8, 3.7, s), rn: 260, sig: mixn(24, 31, s), beta: 0.03, capA: true, capB: true, m: [dx, dy, dx, dy] };
  }
  const WAKE_V = (s: number) => mixn(96, 66, s);

  // --- the canvas window ---------------------------------------------------------------------------------------------
  type Mode = 'idle' | 'live' | 'still' | 'off';
  let mode: Mode = 'idle';
  let tier = gov.tier;
  let cssH = 0; // the canvas's height, CSS px
  let winTop = NaN; // host px of the canvas's top, as placed
  let sx = 1;
  let sy = 1;
  let sized = '';
  let shaded = 0; // megapixels the last frame shaded
  const layout = () => {
    if (!ok || !gl || (mode !== 'live' && mode !== 'still') || !W) return;
    const vh = window.innerHeight;
    cssH = vh + 2 * MARGIN;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    // tier 0: the screen's own pixels; below it the canvas is held to a size, as it was
    const t = clamp(tier, 0, TIER_MAX);
    const k = t === 0 ? Math.min(holdDensity || dpr, Math.sqrt((MAX_BACKING_MP * 1e6) / (W * cssH))) : Math.min(dpr, Math.sqrt((TIER_MP[t] * 1e6) / (W * cssH)));
    const bw = Math.max(2, Math.round(W * k));
    const bh = Math.max(2, Math.round(cssH * k));
    const key = `${bw}x${bh}x${Math.round(W)}x${cssH}`;
    if (key === sized) return;
    sized = key;
    canvas.width = bw;
    canvas.height = bh;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${cssH}px`;
    sx = bw / W;
    sy = bh / cssH;
    // the rings' target: a texel a CSS px at tier 0 (their slope is smooth; the picture's lines are cut from it
    // at the canvas's own pixels), half the canvas's below
    const rk = tier >= 1 ? 0.5 : Math.min(1, 1 / k);
    ringW = Math.max(2, Math.round(bw * rk));
    ringH = Math.max(2, Math.round(bh * rk));
    if (floatTarget) {
      gl.bindTexture(gl.TEXTURE_2D, texRings);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, ringW, ringH, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texRings, 0);
      const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!whole) {
        // no target for the rings after all: the still
        floatTarget = false;
        choose();
      }
    }
    winTop = NaN;
    dirty = true;
  };

  // --- stillness (the rule of _high-places-still.ts) -------------------------------------------------------------------
  const sources: Source[] = [];
  let visible = false;
  let heldSince = Infinity;
  let lastMove = performance.now() / 1000;
  let rest = 1; // the resting ripple on screen, 1 whole .. 0 glass
  let relFrom = 1;
  let relStart = -Infinity;
  let px = NaN;
  let py = NaN;
  let clock = 0;
  let dirty = true;
  let raf = 0;
  let last = 0;
  let frames = 0;
  let wakes = 0;
  let stones = 0;
  let lastSource = '';
  let skip = false;

  // a pinned picture (debug): what is on screen never changes by itself
  let pin: { rest: number; sources: Source[]; runs: boolean } | null = null;
  const pinNow = 1000; // the instant a pinned picture is drawn for

  const moved = () => {
    const now = performance.now() / 1000;
    if (rest < 1 && now - relStart >= RELEASE) {
      relFrom = rest;
      relStart = now;
    }
    lastMove = now;
    wake();
  };

  // --- the pointer --------------------------------------------------------------------------------------------------
  const isGround = (e: Event) => {
    const t = e.target as Element | null;
    return !!t && t.nodeType === 1 && host.contains(t) && !t.closest(blockers);
  };
  const add = (s: Source) => {
    if (sources.length >= MAX_SRC) {
      // the oldest wake goes (it has all but faded by then)
      const i = sources.findIndex((o) => o.kind !== 'stone');
      sources.splice(i < 0 ? 0 : i, 1);
    }
    sources.push(s);
    lastSource = `${s.kind}@${Math.round(s.bx)},${Math.round(s.by)}`;
    wake();
  };
  /** A ring where the pointer is: where it meets the water, and each step of a pointer slower than its waves. */
  const ringAt = (x: number, y: number, t: number, strength: number): Source => {
    const r: Source = { ...stretch(x, y, t, x, y, t, strength), kind: 'ring', capA: false, capB: false };
    add(r);
    return r;
  };
  // the pointer's path over the water: its last point, the stretch that ended there, the ring it began with
  const path = { x: NaN, y: NaN, t: -Infinity, seg: null as Source | null, ring: null as Source | null };
  /** The pointer is at a place on the water (host px) at time t: the wake it leaves. */
  const trail = (x: number, y: number, t: number) => {
    const dt = t - path.t;
    if (!(dt < 0.22)) {
      // it has just met the water, or moved on after a rest: a ring where it is
      path.ring = ringAt(x, y, t, 0.8);
      path.seg = null;
      wakes++;
      path.x = x;
      path.y = y;
      path.t = t;
      return;
    }
    const dist = Math.hypot(x - path.x, (y - path.y) / FORE);
    if (dist < 12 || dt < 0.022 * (1 + sources.length / 36)) return;
    const speed = dist / Math.max(0.004, dt);
    const v = WAKE_V(seasonAtY(y));
    if (speed < v * 1.3) {
      // slower than its own waves: no front forms; each step is a ring inside the last
      if (dist < 30) return;
      path.ring = ringAt(x, y, t, 0.8);
      path.seg = null;
    } else {
      const seg = stretch(path.x, path.y, path.t, x, y, t, 0.74 + 0.4 * clamp(speed / 1000, 0, 1));
      const prev = path.seg;
      const dot = prev ? prev.m[0] * seg.m[0] + prev.m[1] * seg.m[1] : 0;
      if (prev && dot > -0.3) {
        // the path goes on: the two stretches hand over along the line that halves the turn between them
        let mx = prev.m[0] + seg.m[0];
        let my = prev.m[1] + seg.m[1];
        const n = Math.hypot(mx, my) || 1;
        mx /= n;
        my /= n;
        prev.m[2] = seg.m[0] = mx;
        prev.m[3] = seg.m[1] = my;
        prev.capB = false;
        seg.capA = false;
      } else if (path.ring) {
        // the ring it began with is this stretch's own first arc
        const i = sources.indexOf(path.ring);
        if (i >= 0 && t - path.ring.ta < 0.3) sources.splice(i, 1);
      }
      path.ring = null;
      add(seg);
      path.seg = seg;
    }
    wakes++;
    path.x = x;
    path.y = y;
    path.t = t;
  };
  const pointer = (e: PointerEvent) => {
    // Chrome sends a mousemove with unchanged coordinates when the page moves or changes under a resting
    // pointer; only a change of place on the screen is movement. The first event only tells where it is.
    const same = e.screenX === px && e.screenY === py;
    const first = Number.isNaN(px);
    px = e.screenX;
    py = e.screenY;
    if (!same && !first) moved();
    if (same || pin || mode !== 'live' || e.pointerType === 'touch') return;
    const y = e.clientY + window.scrollY - hostTop;
    if (!isGround(e) || y < 0 || y > HH) {
      path.t = -Infinity; // the path starts again where it next meets the water
      return;
    }
    trail(e.clientX - hostLeft + window.scrollX, y, performance.now() / 1000);
  };
  const drop = (x: number, y: number) => {
    const now = performance.now() / 1000;
    for (const s of stone(x, y, now)) add(s);
    stones++;
  };
  const click = (e: MouseEvent) => {
    if (pin || mode !== 'live' || !isGround(e)) return;
    const y = e.clientY + window.scrollY - hostTop;
    if (y < 0 || y > HH) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    moved();
    drop(e.clientX - hostLeft + window.scrollX, y);
  };

  // --- drawing -----------------------------------------------------------------------------------------------------
  /** The ripple's wavenumber on the page: as fine as the frames' where the screen has the pixels (2x), never
   *  finer than six device px a wave. */
  const waveK = (r: Regime) => (2 * Math.PI) / (r.len * Math.max(1, 1.9 / sy));
  /** How much the ripple's trains cross and braid: wholly at April's 2.25 m/s, little in February's 1.3 m/s. */
  const braidOf = (r: Regime) => clamp((r.speed - 1) / 1.2, 0.25, 1);
  const draw = (now: number, list: Source[], restNow: number, t: number) => {
    const g = gl!;
    if (fieldDirty) {
      g.bindTexture(g.TEXTURE_2D, texGround);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, fieldCols, fieldRows, 0, g.RGBA, g.FLOAT, groundData);
      g.bindTexture(g.TEXTURE_2D, texRows);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, ROW_TEXELS, fieldRows, 0, g.RGBA, g.FLOAT, rowData);
      fieldDirty = false;
    }
    // the rings alive and in reach of the window
    let n = 0;
    if (floatTarget) {
      for (const s of list) {
        const ageA = now - s.ta;
        const ageB = now - s.tb;
        if (ageA <= 0 || ageB >= s.life) continue;
        const rp = s.v * ageA;
        const rout = (rp + 3 * (s.sig + s.beta * rp) + 4) * FORE;
        if (Math.max(s.ay, s.by) + rout < winTop || Math.min(s.ay, s.by) - rout > winTop + cssH) continue;
        const flags = s.kind === 'wake' ? (s.capA ? 1 : 0) + (s.capB ? 2 : 0) : 4;
        inst.set([s.ax, s.ay, s.bx, s.by, s.m[0], s.m[1], s.m[2], s.m[3], ageA, ageB, flags, s.amp, s.a, s.v, s.life, s.rn, s.sig, s.beta], n * INST);
        if (++n >= MAX_SRC) break;
      }
    }
    if (n) {
      g.bindFramebuffer(g.FRAMEBUFFER, fbo);
      g.viewport(0, 0, ringW, ringH);
      g.clear(g.COLOR_BUFFER_BIT);
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE);
      g.useProgram(progRing);
      g.uniform2f(uR.uView, W, cssH);
      g.uniform1f(uR.uWinTop, winTop);
      g.bindVertexArray(vaoRing);
      g.bindBuffer(g.ARRAY_BUFFER, instBuf);
      g.bufferSubData(g.ARRAY_BUFFER, 0, inst, 0, n * INST);
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, n);
      g.disable(g.BLEND);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
    }
    // the open ground inside the window
    let nr = 0;
    let area = 0;
    const top = winTop;
    const bot = winTop + cssH;
    for (let i = 0; i < rectCount && nr < MAX_RECTS; i++) {
      const y0 = Math.max(top, rects[i * 4 + 1]);
      const y1 = Math.min(bot, rects[i * 4 + 3]);
      if (y1 <= y0) continue;
      const x0 = rects[i * 4];
      const x1 = rects[i * 4 + 2];
      const o = nr * 12;
      rectVerts[o] = rectVerts[o + 4] = rectVerts[o + 6] = x0;
      rectVerts[o + 2] = rectVerts[o + 8] = rectVerts[o + 10] = x1;
      rectVerts[o + 1] = rectVerts[o + 3] = rectVerts[o + 9] = y0;
      rectVerts[o + 5] = rectVerts[o + 7] = rectVerts[o + 11] = y1;
      area += (x1 - x0) * (y1 - y0);
      nr++;
    }
    shaded = Math.round(area * sx * sy) / 1e6;
    g.viewport(0, 0, canvas.width, canvas.height);
    g.clear(g.COLOR_BUFFER_BIT);
    if (nr) {
      g.useProgram(progWater);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, texGround);
      g.activeTexture(g.TEXTURE1);
      g.bindTexture(g.TEXTURE_2D, texRows);
      g.activeTexture(g.TEXTURE2);
      g.bindTexture(g.TEXTURE_2D, texRings);
      g.activeTexture(g.TEXTURE3);
      g.bindTexture(g.TEXTURE_2D, texNoise);
      g.activeTexture(g.TEXTURE0);
      g.uniform2f(uW.uView, W, cssH);
      g.uniform1f(uW.uWinTop, winTop);
      g.uniform2f(uW.uField, fieldCols * GX, fieldRows * GY);
      g.uniform2f(uW.uCell, GX, GY);
      g.uniform1f(uW.uTime, t);
      g.uniform1f(uW.uRest, restNow);
      g.uniform1f(uW.uRings01, n ? 1 : 0);
      g.uniform4f(uW.uWindA, APRIL.dir[0], APRIL.dir[1], waveK(APRIL), APRIL.slope);
      g.uniform4f(uW.uWindB, FEBRUARY.dir[0], FEBRUARY.dir[1], waveK(FEBRUARY), FEBRUARY.slope);
      // how much lies calm (more, the gustier the wind over its mean), the crests' speed, the patches' drift
      g.uniform4f(uW.uLookA, mixn(0.4, 0.6, APRIL.gust), 1.6 + 0.9 * APRIL.speed, 3 + 2 * APRIL.speed, braidOf(APRIL));
      g.uniform4f(uW.uLookB, mixn(0.4, 0.6, FEBRUARY.gust), 1.6 + 0.9 * FEBRUARY.speed, 3 + 2 * FEBRUARY.speed, braidOf(FEBRUARY));
      g.uniform1f(uW.uFeather, FEATHER);
      g.bindVertexArray(vaoRects);
      g.bindBuffer(g.ARRAY_BUFFER, rectBuf);
      g.bufferSubData(g.ARRAY_BUFFER, 0, rectVerts, 0, nr * 12);
      g.drawArrays(g.TRIANGLES, 0, nr * 6);
      g.bindVertexArray(null);
    }
    frames++;
    if (perf) {
      perf.draws++;
      perf.shadedMax = Math.max(perf.shadedMax, shaded);
    }
    return n;
  };

  /** Put the canvas over the window: true if it had to move. */
  const place = (): boolean => {
    const want = Math.round(window.scrollY - hostTop - MARGIN);
    if (want === winTop) return false;
    winTop = want;
    canvas.style.transform = `translate3d(0,${winTop}px,0)`;
    return true;
  };

  const frame = (ms: number) => {
    raf = 0;
    if (!canRun()) return;
    const T0 = performance.now();
    const now = ms / 1000;
    const dtReal = last ? now - last : 0;
    if (options.feedGovernor && last && mode === 'live' && !pin) gov.frame(dtReal * 1000, ms);
    if (perf && last) perf.intervals.push(Math.round(dtReal * 10000) / 10);
    const dt = Math.min(0.1, Math.max(0, dtReal));
    last = now;
    if (gov.tier !== tier) {
      tier = gov.tier;
      choose();
      layout();
    }
    if (sized === '') layout();

    if (mode === 'still' || (pin && !pin.runs)) {
      // a still picture: drawn when the window has to move, or something changed
      const movedWin = place();
      if (movedWin || dirty) {
        const p = pin ?? { rest: 0, sources: stillRings };
        draw(pin ? pinNow : 0, p.sources, p.rest, pinClock ?? 3.2);
        dirty = false;
        reveal();
      }
      last = 0;
      return;
    }

    // the resting ripple: whole while the visitor moves, dying once they are still
    const real = performance.now() / 1000;
    if (pin) rest = pin.rest;
    else if (real - relStart < RELEASE) rest = relFrom + (1 - relFrom) * smoother((real - relStart) / RELEASE);
    else {
      const b = real - Math.max(lastMove, heldSince) - WAIT;
      rest = b <= 0 ? 1 : 1 - smoother(b / DIE);
    }
    for (let i = sources.length - 1; i >= 0; i--) if (real - sources[i].tb >= sources[i].life) sources.splice(i, 1);

    // tier 3: every other frame
    skip = tier >= 3 && !skip;
    if (!skip) {
      if (pinClock === null) clock += dt * (tier >= 3 ? 2 : 1);
      place();
      draw(pin ? pinNow : real, pin ? pin.sources : sources, rest, pinClock ?? clock);
      dirty = false;
      reveal();
    }
    if (perf) {
      const js = performance.now() - T0;
      perf.frames++;
      perf.js += js;
      perf.jsMax = Math.max(perf.jsMax, js);
    }
    // again next frame unless it is glass and nothing is alive
    if (pin || rest > 0 || sources.length) wake();
    else last = 0;
  };
  let revealed = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    canvas.style.visibility = 'visible';
    host.dataset.waterMode = mode;
  };
  const canRun = () => ok && !lost && visible && !document.hidden && (mode === 'live' || mode === 'still');
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  };

  // --- which picture: live, or the still -------------------------------------------------------------------------------
  const choose = () => {
    const want: Mode = !ok ? 'off' : reduce.matches || narrow.matches || tier >= TIER_MAX || !floatTarget ? 'still' : 'live';
    if (want === mode) return;
    mode = want;
    host.dataset.waterMode = mode;
    sized = '';
    dirty = true;
    if (mode === 'still') sources.length = 0;
    if (mode === 'off') canvas.style.display = 'none';
  };

  // --- debug pins ------------------------------------------------------------------------------------------------------
  const setPin = () => {
    if (!dbg) return;
    let m: RegExpExecArray | null;
    if (dbg === 'glass') pin = { rest: 0, sources: [], runs: false };
    else if (dbg === 'rest') pin = { rest: 1, sources: [], runs: pinClock === null };
    else if ((m = /^ring:(-?[\d.]+),(-?[\d.]+):([\d.]+)$/.exec(dbg))) {
      pin = { rest: 1, sources: stone(Number(m[1]), Number(m[2]), pinNow - Number(m[3])), runs: false };
    } else if ((m = /^wake(?::([\d.]+))?(?:@(-?[\d.]+))?$/.exec(dbg))) {
      // a pointer crossing the water in a long S at about 1,000 px a second, t seconds after it set out
      const t = m[1] ? Number(m[1]) : 1.5;
      const yc = m[2] ? Number(m[2]) : window.scrollY - hostTop + window.innerHeight * 0.55;
      const DUR = 1.25;
      const steps = Math.round(DUR / 0.04);
      const keep = sources.splice(0);
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        if (f * DUR > t) break;
        trail(W * (0.03 + 0.6 * f), yc + window.innerHeight * (0.2 * Math.cos(f * Math.PI * 1.5) - 0.02), pinNow - (t - f * DUR));
      }
      pin = { rest: 1, sources: sources.splice(0), runs: false };
      sources.push(...keep);
      path.t = -Infinity;
      wakes = 0;
    }
    if (pin) dirty = true;
  };

  // --- wiring ----------------------------------------------------------------------------------------------------------
  const relayout = () => {
    measure();
    layout();
    if (pin === null && dbg) setPin();
    dirty = true;
    wake();
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(relayout));
  ro.observe(host);
  cleanup.push(() => ro.disconnect());
  on(window, 'resize', relayout);
  on(window, 'load', () => requestAnimationFrame(() => {
    measure(true);
    relayout();
  }));
  const io = new IntersectionObserver(([e]) => {
    const was = visible;
    visible = e.isIntersecting;
    if (visible && !was) {
      heldSince = performance.now() / 1000;
      dirty = true;
      wake();
    } else if (!visible && was) {
      stop();
      heldSince = Infinity;
    }
  });
  // (the water's own box: the host, or the part of it the water lies in)
  io.observe(layer);
  cleanup.push(() => io.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) stop();
    else {
      lastMove = performance.now() / 1000;
      dirty = true;
      wake();
    }
  });
  const scrolled = () => {
    moved();
    inkSoon();
  };
  on(window, 'scroll', scrolled, { passive: true, capture: true });
  on(window, 'wheel', moved, { passive: true });
  on(window, 'touchstart', moved, { passive: true });
  on(window, 'touchmove', moved, { passive: true });
  on(window, 'pointermove', pointer, { passive: true });
  on(host, 'click', click);
  on(reduce, 'change', () => {
    choose();
    relayout();
  });
  on(narrow, 'change', () => {
    choose();
    measure(true);
    relayout();
  });
  gov.onChange(() => wake());
  on(canvas, 'webglcontextlost', (e: Event) => {
    e.preventDefault();
    lost = true;
    stop();
    canvas.style.visibility = 'hidden';
    revealed = false;
  });
  on(canvas, 'webglcontextrestored', () => {
    lost = false;
    ok = initGL();
    fieldDirty = true;
    sized = '';
    layout();
    dirty = true;
    wake();
  });

  measure(true);
  choose();
  layout();
  setPin();
  wake();

  return {
    destroy() {
      stop();
      if (inkRaf) cancelAnimationFrame(inkRaf);
      for (const fn of cleanup) fn();
      for (const b of blocks) {
        delete b.el.dataset.waterInk;
        b.el.style.removeProperty('--ink');
        b.el.style.removeProperty('--ink-muted');
        b.el.style.removeProperty(options.fadeVar ?? 'opacity');
      }
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      layer.remove();
    },
    measure() {
      measure(true);
      relayout();
    },
    drop(x: number, y: number) {
      if (mode !== 'live' || pin) return;
      moved();
      drop(x, y);
    },
    state() {
      return {
        mode, tier, running: raf !== 0, frames, rest: mode === 'still' ? 0 : Math.round(rest * 1000) / 1000, sources: sources.length, wakes, stones, lastSource,
        canvas: `${canvas.width}x${canvas.height}`, mp: Math.round((canvas.width * canvas.height) / 1e4) / 100, density: Math.round(sy * 100) / 100, shaded, rects: rectCount, rings: `${ringW}x${ringH}`,
        winTop, cssH, W, H: HH, rows: fieldRows, cols: fieldCols, floatTarget, pinned: !!pin, measureMs: Math.round(measureMs * 10) / 10,
        crossings: crossings.join(','), type: blocks.length, inks: blocks.map((b) => (b.o === '' ? b.ink[0] : b.ink[0].toUpperCase())).join(''),
        april: `${APRIL.speed} m/s from ${APRIL.from}`, february: `${FEBRUARY.speed.toFixed(2)} m/s from ${FEBRUARY.from.toFixed(0)}`, frost: FROST,
      };
    },
  };
}
