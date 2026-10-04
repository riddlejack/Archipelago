// The water ground (High places room, piece 2): the ground the lake's photographs lie on, from the lake story to
// the foot of February. Water drawn in code: it rings where the pointer moves, a click or a tap drops a stone, and
// when the visitor holds still it settles to glass, as the lake did for the 68 frames.
//
//   const water = mount(host, { feedGovernor: true });
//
// `host` is the element the water lies behind (in the room: the room itself, rail and column alike). It must be
// positioned, and its content must stack above z-index 0. mount() puts one layer in it as its first child:
//   1. the ground as CSS gradients, the whole height of the host: the photographs' colours at their heights.
//      This is what shows before the first frame, without WebGL2, and for the one frame a fling outruns the canvas.
//   2. one WebGL2 canvas a window high plus a margin (at most CAP_MP megapixels), moved down the page with the
//      scroll in the same frame its picture is drawn for that place, so what it draws never slides against the
//      rows: between frames it scrolls with the page like any other element.
//
// What is drawn (the shaders are _high-places-water-glsl.ts):
// - Colours. Every photograph in the host that the record knows ([data-photo="<content id>"]) gives the colours
//   down its left and right edges and the light and dark of its own water (pipeline/high_places_water.py,
//   records/generated/high-places/water.json). At every height of the page the ground takes those of the rows
//   beside it (a Gaussian-weighted mean in OKLab, as the Sand to sea ground does): the left edges under the rail,
//   the right edges at the far side, one field across. Three colours a height: the dark a trough shows, the ground,
//   and the light a crest shows. April's ground is the dawn frames' grey silver and the stack's gold-green;
//   February's is black with the snow's grey for its light. Nothing is painted brighter than LUM_CAP, so text in
//   the inks below keeps 4.5:1 on every pixel in every state (WATER_INK), with no box behind it.
// - Stones. A click or a tap is a splash: rings whose crests are the real ones of a splash in deep water (see the
//   shader), and a second, shorter set from the rebound.
// - The pointer's wake. A pointer moving faster than the waves leaves the common front of all the rings its path
//   would have sent: two long waves leaving the path at an angle, closed by an arc round where it met the water
//   and one round where it is (or stopped). A pointer slower than the waves leaves separate rings. They all add,
//   so they cross and interfere; they pass under everything and are bounced by nothing. In February's water every
//   wave is longer, slower and lasts longer.
// - The resting ripple. Short waves running with the modelled wind of the hour of the photographs at that height
//   (Open-Meteo, ECMWF IFS; modelled, not measured): its strength from the wind's speed, its patchiness from the
//   gusts over the mean, its direction the wind's own with north up the page, seen from as low as the photographs
//   were taken, so the crests lie nearly level. April: 07:00 CEST, 28 April 2025. February: the mean of midday on
//   the 24th and the 25th (the rows mix the two days).
// - Glass. The visitor is still by the rule of Hold still (_high-places-still.ts: no scroll, wheel or touch, and a
//   pointer whose place on the screen has not changed, for WAIT seconds; the constants are that file's). Then the
//   ripple dies away over DIE seconds; with it gone and the last ring faded the loop stops and nothing is drawn
//   until something moves. Any movement brings the ripple back in RELEASE seconds.
// - No frost: the record puts the air at 13.1 C and 15.2 C at midday on 24 and 25 February 2025 (the days' lowest
//   hours 4.3 and 4.6 C), above freezing, so none is drawn.
//
// Still (reduced motion, below 960 px, the governor's last tier, or no float target): the glass with four finished
// rings set into the open ground; one frame when the window has moved, none otherwise; no clock, no pointer.
// Nothing is drawn while the host is off screen or the page is hidden.
//
// Debug: ?water=glass | rest | ring:<x>,<y>:<seconds> | wake[:<seconds>][@<y>] (x, y in px from the host's top
// left; each pins the picture; rest runs the ripple's clock unless &at=<seconds> pins that too), ?waterperf
// collects frame times in window.__waterPerf, ?tier=0..4 holds the governor (components/room/governor.ts:
// 1 the rings at half resolution and a 2 MP canvas, 2 a 1.4 MP canvas, 3 a 1 MP canvas at 30 frames a second,
// 4 the still).
import record from '../../atmosphere/records/generated/high-places/water.json';
import { governor, TIER_MAX } from '../../components/room/governor';
import { FORE, FRAG, RAMP, RING_FRAG, RING_VERT, VERT } from './_high-places-water-glsl';

type Lab = [number, number, number];
type Lch = [number, number, number];
interface PhotoRec {
  name: string;
  hour: string;
  left: Lch[];
  right: Lch[];
  light: Lch;
  mid: Lch;
  dark: Lch;
}
interface HourRec {
  local: string;
  wind_ms: number;
  wind_from_deg: number;
  gust_ms: number;
  temp_c: number;
  freezing: boolean;
}
const REC = record as unknown as { hours: Record<string, HourRec>; photos: Record<string, PhotoRec> };

// --- stillness: the constants of _high-places-still.ts, so the two pieces agree ---------------------------------
const WAIT = 0.6; // seconds of stillness before the water starts to settle
const DIE = 6.4; // the ripple is gone this long after that: seven seconds after the last movement
const RELEASE = 0.5; // any movement brings it back in this long

// --- the picture ---------------------------------------------------------------------------------------------
/** the brightest the water is ever painted (relative luminance): the crest colour's ceiling */
const LUM_CAP = 0.128;
/** inks that keep 4.5:1 on every pixel of the water (on LUM_CAP itself `ink` is 5.3:1 and `muted` 5.0:1) */
export const WATER_INK = { ink: '#f6f3ed', muted: '#eeebe4', maxLuminance: LUM_CAP } as const;
const CAP_MP = 2.5;
const MARGIN = 96; // CSS px of canvas above and below the window (the CSS ground shows where a fling outruns it)
const SIGMA = 260; // px: how far a row's colours reach up and down the page
const FEATHER = 36;
const MAX_SRC = 72;
const BLOCKERS =
  'a, button, summary, input, select, textarea, label, video, img, picture, canvas, svg, [role="slider"], [tabindex], [data-clip], [data-viewer], [data-map], [data-instrument], dialog';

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
const cssLab = ([l, a, b]: Lab) => `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})`;

// A photograph's colour as the water's: its hue, inside the range the water is painted in. A nearly grey frame
// (the dawn rows, the black water) keeps a little of the lake's own blue-green so the ground is never neutral.
const LAKE_HUE = 232;
function tone([l, c, h]: Lch, l0: number, l1: number, lo: number, hi: number, cGain: number, cMax: number): Lab {
  const L = clamp(l0 + l1 * l, lo, hi);
  const C = Math.min(cMax, c * cGain);
  const w = Math.min(1, c / 0.028);
  const floor = 0.012 * (1 - w);
  const hr = (h * Math.PI) / 180;
  const lr = (LAKE_HUE * Math.PI) / 180;
  return [L, C * Math.cos(hr) * w + floor * Math.cos(lr), C * Math.sin(hr) * w + floor * Math.sin(lr)];
}
// April's water is the dawn frames' grey silver (and the stack's gold-green beside it); February's is black,
// with the snow's grey for its light. `feb` is 0 for an April frame, 1 for a February one.
const groundOf = (c: Lch, feb: number) => (feb ? tone(c, 0.105, 0.2, 0.14, 0.235, 0.8, 0.055) : tone(c, 0.15, 0.36, 0.2, 0.42, 0.7, 0.07));
const deepOf = (c: Lch, feb: number) => (feb ? tone(c, 0.03, 0.1, 0.045, 0.085, 0.8, 0.035) : tone(c, 0.04, 0.14, 0.06, 0.12, 0.9, 0.045));
function crestOf(c: Lch, feb: number): Lab {
  const t = feb ? tone(c, 0.42, 0.13, 0.46, 0.53, 0.4, 0.035) : tone(c, 0.4, 0.15, 0.44, 0.53, 0.5, 0.055);
  while (lum(t) > LUM_CAP && t[0] > 0.3) t[0] -= 0.004;
  return t;
}

// --- the wind, from the record ---------------------------------------------------------------------------------
/** page y over plane y for the resting ripple: the photographs' own low angle over the lake, lower than the rings' */
const REST_FORE = 0.16;
interface Regime {
  /** the way the ripple travels on the page (the wind's own way with north up the page, seen from low), unit */
  dir: [number, number];
  /** base wavenumber, rad per page px */
  k: number;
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
    k: (2 * Math.PI) / (7 + 1.2 * speed),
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
  /** report frame intervals to the room's governor (a lab page has no room loop to do it) */
  feedGovernor?: boolean;
  /** px over which the water comes in at the host's top and goes at its foot (0: it meets the edges whole) */
  fadeTop?: number;
  fadeBottom?: number;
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
  const blockers = options.blockers ?? BLOCKERS;
  const gov = governor();
  const perf = q.has('waterperf') ? { frames: 0, js: 0, jsMax: 0, intervals: [] as number[], draws: 0 } : null;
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
  layer.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;z-index:0;pointer-events:none;overflow:hidden;overflow:clip';
  const ground = document.createElement('div');
  ground.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;will-change:transform;visibility:hidden';
  layer.append(ground, canvas);
  host.prepend(layer);
  host.style.setProperty('--water-ink', WATER_INK.ink);
  host.style.setProperty('--water-ink-muted', WATER_INK.muted);

  // --- GL ---------------------------------------------------------------------------------------------------------
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  let ok = !!gl;
  let floatTarget = false;
  let progWater: WebGLProgram | null = null;
  let progRing: WebGLProgram | null = null;
  let vaoFull: WebGLVertexArrayObject | null = null;
  let vaoRing: WebGLVertexArrayObject | null = null;
  let instBuf: WebGLBuffer | null = null;
  let texField: WebGLTexture | null = null;
  let texParams: WebGLTexture | null = null;
  let texNoise: WebGLTexture | null = null;
  let texRings: WebGLTexture | null = null;
  let fbo: WebGLFramebuffer | null = null;
  let ringW = 0;
  let ringH = 0;
  const uW: Record<string, WebGLUniformLocation | null> = {};
  const uR: Record<string, WebGLUniformLocation | null> = {};
  const INST = 18; // floats a source
  const inst = new Float32Array(MAX_SRC * INST);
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
    for (const n of ['uField', 'uParams', 'uRings', 'uNoise', 'uRes', 'uScale', 'uWinTop', 'uFieldGrid', 'uWidth', 'uTime', 'uRest', 'uRings01', 'uWindA', 'uWindB', 'uGust', 'uFeather']) uW[n] = g.getUniformLocation(progWater, n);
    for (const n of ['uView', 'uWinTop']) uR[n] = g.getUniformLocation(progRing, n);
    // the full-window quad
    vaoFull = g.createVertexArray();
    g.bindVertexArray(vaoFull);
    const quad = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quad);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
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
    texField = tex2d(g, g.LINEAR, g.CLAMP_TO_EDGE);
    texParams = tex2d(g, g.LINEAR, g.CLAMP_TO_EDGE);
    texRings = tex2d(g, g.LINEAR, g.CLAMP_TO_EDGE);
    fbo = g.createFramebuffer();
    ringW = ringH = 0;
    g.useProgram(progWater);
    g.uniform1i(uW.uField, 0);
    g.uniform1i(uW.uParams, 1);
    g.uniform1i(uW.uRings, 2);
    g.uniform1i(uW.uNoise, 3);
    g.disable(g.DEPTH_TEST);
    g.clearColor(0, 0, 0, 0);
    return true;
  };
  if (ok) ok = initGL();

  // --- the field: the photographs' colours down the page, the season, the still's rings ---------------------------
  let hostTop = 0; // page px
  let hostLeft = 0;
  let W = 0; // host, CSS px
  let HH = 0;
  let fieldRows = 0;
  let step = 8;
  let seasonAt: Float32Array = new Float32Array(0);
  let fieldDirty = true;
  let fieldData: Float32Array = new Float32Array(0);
  let paramData: Float32Array = new Float32Array(0);
  let stillRings: Source[] = [];
  let geo = '';
  let measureMs = 0;

  interface Row {
    top: number;
    bot: number;
    left: Lab[];
    right: Lab[];
    crest: Lab;
    deep: Lab;
    season: number;
  }
  const stopsAt = (cols: Lab[], t: number): Lab => {
    const u = clamp(t, 0, 1) * cols.length - 0.5;
    const i = clamp(Math.floor(u), 0, cols.length - 1);
    const j = Math.min(cols.length - 1, i + 1);
    return mixLab(cols[i], cols[j], clamp(u - i, 0, 1));
  };

  const measure = (force = false) => {
    const t0 = performance.now();
    const hr = host.getBoundingClientRect();
    const Y = window.scrollY;
    const key = `${Math.round(hr.width)}x${Math.round(hr.height)}x${window.innerHeight}x${Math.round(hr.top + Y)}`;
    if (key === geo && !force) return;
    geo = key;
    hostTop = hr.top + Y;
    hostLeft = hr.left + window.scrollX;
    W = hr.width;
    HH = hr.height;
    // the photographs, grouped into rows
    const figs: { top: number; bot: number; left: number; w: number; rec: PhotoRec }[] = [];
    for (const el of host.querySelectorAll<HTMLElement>('[data-photo]')) {
      const rec = REC.photos[el.dataset.photo ?? ''];
      if (!rec) continue;
      const r = (el.querySelector('img') ?? el).getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      figs.push({ top: r.top - hr.top, bot: r.bottom - hr.top, left: r.left, w: r.width, rec });
    }
    figs.sort((a, b) => a.top - b.top || a.left - b.left);
    const rows: Row[] = [];
    const feb = (r: PhotoRec) => (r.hour === 'april' ? 0 : 1);
    const groups: (typeof figs)[] = [];
    for (const f of figs) {
      const g = groups[groups.length - 1];
      if (g && (f.top + f.bot) / 2 < Math.max(...g.map((x) => x.bot)) && (f.top + f.bot) / 2 > Math.min(...g.map((x) => x.top))) g.push(f);
      else groups.push([f]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.left - b.left);
      const wsum = g.reduce((s, f) => s + f.w, 0);
      const mean = (pick: (r: PhotoRec) => Lab): Lab => {
        const acc: Lab = [0, 0, 0];
        for (const f of g) {
          const c = pick(f.rec);
          for (let k = 0; k < 3; k++) acc[k] += (c[k] * f.w) / wsum;
        }
        return acc;
      };
      rows.push({
        top: Math.min(...g.map((f) => f.top)),
        bot: Math.max(...g.map((f) => f.bot)),
        left: g[0].rec.left.map((c) => groundOf(c, feb(g[0].rec))),
        right: g[g.length - 1].rec.right.map((c) => groundOf(c, feb(g[g.length - 1].rec))),
        crest: mean((r) => crestOf(r.light, feb(r))),
        deep: mean((r) => deepOf(r.dark, feb(r))),
        season: g.reduce((s, f) => s + feb(f.rec) * f.w, 0) / wsum,
      });
    }
    step = Math.max(8, Math.ceil(HH / 2040));
    const n = Math.max(2, Math.ceil(HH / step) + 1);
    fieldRows = n;
    fieldData = new Float32Array(n * RAMP * 2 * 4);
    paramData = new Float32Array(n * 4);
    seasonAt = new Float32Array(n);
    const fallback: Row = { top: 0, bot: HH, left: [groundOf([0.5, 0.01, LAKE_HUE], 0)], right: [groundOf([0.5, 0.01, LAKE_HUE], 0)], crest: crestOf([0.75, 0.012, 258], 0), deep: deepOf([0.3, 0.02, 230], 0), season: 0 };
    const use = rows.length ? rows : [fallback];
    const css: Lab[] = new Array(n);
    const fadeTop = options.fadeTop ?? 0;
    const fadeBottom = options.fadeBottom ?? 0;
    for (let i = 0; i < n; i++) {
      const y = i * step;
      let ws = 0;
      const l: Lab = [0, 0, 0];
      const r: Lab = [0, 0, 0];
      const cr: Lab = [0, 0, 0];
      const dp: Lab = [0, 0, 0];
      let se = 0;
      for (const row of use) {
        const d = y < row.top ? row.top - y : y > row.bot ? y - row.bot : 0;
        const z = d / SIGMA;
        const w = Math.exp(-0.5 * z * z) + 1e-7 / (1 + z * z);
        const t = (y - row.top) / Math.max(1, row.bot - row.top);
        const cl = stopsAt(row.left, t);
        const cq = stopsAt(row.right, t);
        for (let k = 0; k < 3; k++) {
          l[k] += w * cl[k];
          r[k] += w * cq[k];
          cr[k] += w * row.crest[k];
          dp[k] += w * row.deep[k];
        }
        se += w * row.season;
        ws += w;
      }
      for (let k = 0; k < 3; k++) {
        l[k] /= ws;
        r[k] /= ws;
        cr[k] /= ws;
        dp[k] /= ws;
      }
      while (lum(cr) > LUM_CAP && cr[0] > 0.3) cr[0] -= 0.004;
      seasonAt[i] = se / ws;
      css[i] = mixLab(l, r, 0.5);
      const present = (fadeTop > 0 ? smoother(y / fadeTop) : 1) * (fadeBottom > 0 ? smoother((HH - y) / fadeBottom) : 1);
      paramData.set([se / ws, present, 0, 0], i * 4);
      for (let side = 0; side < 2; side++) {
        const base = side ? r : l;
        for (let j = 0; j < RAMP; j++) {
          const t = (j / (RAMP - 1)) * 2 - 1;
          const c = labToLin(t < 0 ? mixLab(base, dp, -t) : mixLab(base, cr, t));
          fieldData.set([c[0], c[1], c[2], 1], (i * RAMP * 2 + side * RAMP + j) * 4);
        }
      }
    }
    fieldDirty = true;
    // the CSS ground under the canvas
    ground.textContent = '';
    const CHUNK = 2400;
    const STOP = 16;
    for (let y0 = 0; y0 < HH; y0 += CHUNK) {
      const h = Math.min(CHUNK, HH - y0);
      const parts: string[] = [];
      for (let y = 0; y <= h + STOP; y += STOP) {
        const yy = Math.min(y, h + 1);
        parts.push(`${cssLab(css[clamp(Math.round((y0 + yy) / step), 0, n - 1)])} ${(yy + 1).toFixed(0)}px`);
      }
      const d = document.createElement('div');
      d.style.cssText = `position:absolute;left:0;right:0;top:${y0 - 1}px;height:${h + 2}px;background-image:linear-gradient(in oklab to bottom, ${parts.join(', ')})`;
      ground.appendChild(d);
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
    measureMs = performance.now() - t0;
  };

  const seasonAtY = (y: number) => (fieldRows ? seasonAt[clamp(Math.round(y / step), 0, fieldRows - 1)] : 0);
  // A stone and its rebound (the water closing over it sends a second, shorter train after the first); a ring
  // where the pointer meets the water or moves slower than the waves; a stretch of a faster pointer's path.
  // In February's water every wave is longer, slower and lasts longer.
  function stone(x: number, y: number, t0: number): Source[] {
    const s = seasonAtY(y);
    const a = mixn(10, 13.5, s);
    const v = mixn(132, 90, s);
    const first: Source = { kind: 'stone', ax: x, ay: y, ta: t0, bx: x, by: y, tb: t0, amp: 1.5, a, v, life: mixn(7, 9, s), rn: 420, sig: mixn(26, 34, s), beta: 0.06, capA: false, capB: false, m: [1, 0, 1, 0] };
    return [first, { ...first, ta: t0 + 0.17, tb: t0 + 0.17, amp: 0.85, a: a * 0.7, v: v * 0.6, sig: first.sig * 0.7 }];
  }
  function stretch(ax: number, ay: number, ta: number, bx: number, by: number, tb: number, strength: number): Source {
    const s = seasonAtY((ay + by) / 2);
    const a = mixn(7.2, 9.6, s);
    let dx = bx - ax;
    let dy = (by - ay) / FORE;
    const n = Math.hypot(dx, dy) || 1;
    dx /= n;
    dy /= n;
    return { kind: 'wake', ax, ay, ta, bx, by, tb, amp: 1.3 * strength, a, v: WAKE_V(s), life: mixn(2.8, 3.7, s), rn: 260, sig: mixn(24, 31, s), beta: 0.03, capA: true, capB: true, m: [dx, dy, dx, dy] };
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
  const layout = () => {
    if (!ok || !gl || (mode !== 'live' && mode !== 'still') || !W) return;
    const vh = window.innerHeight;
    cssH = vh + 2 * MARGIN;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cap = [CAP_MP, 2.0, 1.4, 1.0, CAP_MP][clamp(tier, 0, TIER_MAX)];
    const k = Math.min(dpr, Math.sqrt((cap * 1e6) / (W * cssH)));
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
    // the rings' target: the canvas's own size at tier 0, half below
    const rk = tier >= 1 ? 0.5 : 1;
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
    if (!isGround(e)) {
      path.t = -Infinity; // the path starts again where it next meets the water
      return;
    }
    trail(e.clientX - hostLeft + window.scrollX, e.clientY + window.scrollY - hostTop, performance.now() / 1000);
  };
  const drop = (x: number, y: number) => {
    const now = performance.now() / 1000;
    for (const s of stone(x, y, now)) add(s);
    stones++;
  };
  const click = (e: MouseEvent) => {
    if (pin || mode !== 'live' || !isGround(e)) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    moved();
    drop(e.clientX - hostLeft + window.scrollX, e.clientY + window.scrollY - hostTop);
  };

  // --- drawing -----------------------------------------------------------------------------------------------------
  const draw = (now: number, list: Source[], restNow: number, t: number) => {
    const g = gl!;
    if (fieldDirty) {
      g.bindTexture(g.TEXTURE_2D, texField);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, RAMP * 2, fieldRows, 0, g.RGBA, g.FLOAT, fieldData);
      g.bindTexture(g.TEXTURE_2D, texParams);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, 1, fieldRows, 0, g.RGBA, g.FLOAT, paramData);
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
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(progWater);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, texField);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, texParams);
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_2D, texRings);
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_2D, texNoise);
    g.activeTexture(g.TEXTURE0);
    g.uniform2f(uW.uRes, canvas.width, canvas.height);
    g.uniform2f(uW.uScale, sx, sy);
    g.uniform1f(uW.uWinTop, winTop);
    g.uniform2f(uW.uFieldGrid, step, fieldRows);
    g.uniform1f(uW.uWidth, W);
    g.uniform1f(uW.uTime, t);
    g.uniform1f(uW.uRest, restNow);
    g.uniform1f(uW.uRings01, n ? 1 : 0);
    g.uniform4f(uW.uWindA, APRIL.dir[0], APRIL.dir[1], APRIL.k, APRIL.slope);
    g.uniform4f(uW.uWindB, FEBRUARY.dir[0], FEBRUARY.dir[1], FEBRUARY.k, FEBRUARY.slope);
    g.uniform2f(uW.uGust, APRIL.gust, FEBRUARY.gust);
    g.uniform1f(uW.uFeather, FEATHER);
    g.bindVertexArray(vaoFull);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.bindVertexArray(null);
    frames++;
    if (perf) perf.draws++;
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
  io.observe(host);
  cleanup.push(() => io.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) stop();
    else {
      lastMove = performance.now() / 1000;
      dirty = true;
      wake();
    }
  });
  on(window, 'scroll', moved, { passive: true, capture: true });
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
      for (const fn of cleanup) fn();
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
        canvas: `${canvas.width}x${canvas.height}`, mp: Math.round((canvas.width * canvas.height) / 1e4) / 100, rings: `${ringW}x${ringH}`,
        winTop, cssH, W, H: HH, rows: fieldRows, floatTarget, pinned: !!pin, measureMs: Math.round(measureMs * 10) / 10,
        april: `${APRIL.speed} m/s from ${APRIL.from}`, february: `${FEBRUARY.speed.toFixed(2)} m/s from ${FEBRUARY.from.toFixed(0)}`, frost: FROST,
      };
    },
  };
}
