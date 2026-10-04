// The lights going down, and the candle ground of the Church of the Holy Sepulchre: two WebGL canvases, one scene.
//
//   import { mountCandles } from './_candles';
//   const candles = mountCandles(hostEl, {
//     passage: () => ({ top, height, left, width }),   // the passage's track, document px (the photo column's box)
//     clear: () => [{ left, top, right, bottom }],     // every photograph on the ground, document px
//     domePhoto: () => rect | null,   // the opener: the dome's light follows its foot up the window
//     text: () => [rect, ...],        // WINDOW px: text standing on the ground (the rail's); no flame comes near
//     extent: () => ({ top, bottom }),// document px: where the ground runs; past its foot the stands gutter and go out
//     fixed: boolean,                 // the host is fixed to the window (the room's); else it spans the page (the lab's)
//     title: el,                 // optional: the passage's title; --pt-k and visibility are written on it
//     reducedMotion: boolean,    // optional; default the media query
//     feedGovernor: boolean,     // optional; true where no room loop reports frames to the governor (the lab page)
//   });
//   candles.relayout();  // the page's boxes moved (a photograph loaded): read them again
//   candles.info();      // numbers for checks
//   candles.destroy();
//
// The scene is the nave of a dark church at eye level, seen only by its candles. The horizon is HOR of the way down
// the window. A stand of tapers at each side of the viewer, near enough that its flames are a hand high on screen and
// its tapers run off the foot of the window; more stands in ranks down the floor to small sharp points under the
// horizon; and the church they light: a worn stone floor, two rows of columns (the plinth, base and plain shaft at
// the left edge of DSC_7346) with the arches they carry, each lit by the stands near its foot, the light falling off
// up the stone into the dark. One world, in metres (the list SET and what follows it in build()); the viewer stands
// still in it but for DOLLY metres of drift forward through the passage, so the picture is the same arriving from
// above or below.
//
// The passage, by s = how far the track's top has come up from the foot of the window, in screens:
//   to ~0.95   the dome photograph leaves, and the dome's own light is already under it, large: the drum's sixteen
//              windows and the lantern's eye, its upper arc first, following the photograph's foot up the window
//   0.95-1.95  that ring, centred on the nave's vanishing point, narrows to the lantern's point and goes out
//   1.12-2.0   the flames kindle, the nearest stands first (large, at the sides), then down the nave, flame by flame
//   2.0-3.0    the title (0.95 or more from 2.09 to 2.91), in the dark at the head of the column
//   3.0-4.5    the candles alone, nothing over them; then DSC_7346 comes up
// Among the section's photographs the same nave goes on wherever the page leaves it room (beside DSC_7346, under the
// rail, in the band between the two rows), each flame keeping clear of the photographs and of the rail's text. From
// the photograph on the tapers burn lower and a few stands go out; as the section's foot comes up the window the
// rest gutter and go out one by one (GUTTER of a screen), and the stone goes dark with them.
//
// Two canvases, because flames want pixels and soft light does not: the ground (the church, the air, the dome's
// light, the stems) is one window at RENDER_PX at most; the flames, tapers and trays are drawn on a second,
// transparent canvas that covers only the band they can stand in (from just above the horizon to the foot of the
// window), at RENDER_PX at most again.
//
// What is sampled and what is drawn: _candles-data.ts. Each stand repeats one of the three stands of DSC_7346, the
// flames at their places across it and their tapers at their heights; colours from the same frame; the dome's from
// IMG_1763. Where the stands and columns are set, the floor, the arches, and all motion are drawn, not measured.
//
// The pointer: flames within reach lean with its movement as from a draught and settle (a damped spring per flame).
// A click on the dark lights a candle standing on the floor at that place, sized for its distance: it kindles over a
// second, burns for the visit, slowly shortens, and lights the stone round it. Not stored. Nothing answers over a
// photograph. CANDLE_CLICK = false takes the click away.
//
// Budget: idle while the ground is off screen; the room's governor (components/room/governor.ts) lowers the scale,
// then the rate, then at tier 4 draws the still frame that reduced motion gets: the clock stopped and the pointer
// unanswered; the page's place still decides the picture, as it does when the clock runs.
//
// Debug: ?t=12.5 pins the clock (seconds); ?candles=still draws the reduced-motion frame; ?tier=0..4 (the governor's).

import { governor } from '../../../components/room/governor';
import { CANDLE, DOME, FLAMES, FLAME_H, FRAME_AR } from './_candles-data';
import { BACK_FS, BACK_VS, CANDLE_FS, CANDLE_VS, GLOW_FS, GLOW_VS } from './_candles-glsl';
import type { LightContext, LightHandle } from './_light';
import { PHOTO } from './_room';

export const CANDLE_CLICK = true;
/** The passage track's height in screens (the lab page and the room size the track with it). */
export const PASSAGE_SCREENS = 4.5;
const RENDER_PX = 2.5e6;

// the timeline, in s (see the top)
const S_KINDLE: [number, number] = [1.12, 2.0];
const S_RING: [number, number] = [0.95, 1.95];
const S_TITLE = { in0: 2.0, in1: 2.1, out0: 2.9, out1: 3.0 };
const GUTTER = 0.6; // of a screen: the stands go out as the section's foot rises this far up the window

// the nave (metres; the window's height is the unit of the lens)
const HOR = 0.47; // the horizon, down the window
const FOCAL = 1.05;
const EYE = 1.5;
const DOLLY = 0.5; // metres the viewer drifts forward through the passage
const Z_NEAR = 0.6;
const Z_FAR: [number, number] = [24, 29];
const FRAME_M = 3.9; // DSC_7346's height in metres at its stands: its fullest stand is then 0.35 m across, a flame 8 cm
const TRAY = 0.85; // the sand, above the floor
const TOP = 1.3; // no flame's tip stands higher: under the eye, so under the horizon
// the church: two rows of columns, the left's x and first z, the right's, the bay (shader: _candles-glsl.ts)
const ROWS = { xl: -3.9, xr: 2.3, zl: 5.0, zr: 5.4, bay: 3.2, n: 8 };
const LIGHTS = 32;
const GAIN = 0.62;
// The stands down the nave, nearest first: metres from the aisle's middle, metres from the viewer, which of the
// photograph's stands (null: one tall taper on its own stem), and whether it burns to the end. The two nearest of
// all, one at each side of the window, are set in build() from the window's own width.
const SET: readonly (readonly [number, number, number[] | null, boolean])[] = [
  [-1.25, 2.15, [1], false],
  [0.72, 1.85, [0], false],
  [1.5, 3.15, [2], true],
  [-2.3, 3.4, [1, 2], true],
  [-3.15, 4.15, [2], true], // at the foot of the first column on the left
  [1.5, 4.9, [1, 2], true], // and on the right
  [-1.05, 5.9, [2], false],
  [0.95, 6.7, [0, 1], false],
  [-3.0, 7.7, [1], true],
  [1.55, 8.1, [2], true],
  [-0.9, 9.3, null, false],
  [1.1, 10.0, [1], false],
  [-3.0, 10.9, [2], true],
  [1.55, 11.4, [1, 2], false],
];

export interface CandleRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface CandlesOptions {
  passage: () => { top: number; height: number; left: number; width: number };
  clear: () => CandleRect[];
  domePhoto?: () => CandleRect | null;
  text?: () => CandleRect[];
  extent?: () => { top: number; bottom: number };
  fixed?: boolean;
  title?: HTMLElement | null;
  reducedMotion?: boolean;
  feedGovernor?: boolean;
}
export interface CandlesHandle {
  relayout(): void;
  info(): Record<string, unknown>;
  destroy(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The title's opacity at s. */
export const titleK = (s: number) => smooth(S_TITLE.in0, S_TITLE.in1, s) * (1 - smooth(S_TITLE.out0, S_TITLE.out1, s));

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Candle {
  dx: number; // across its stand, m
  foot: number; // the flame's foot above the floor, m
  H: number; // the flame's height, m
  len: number; // the taper's length, m
  w: number; // its width, m
  th: number; // when it kindles (0..1 of the kindling), or -1: lit
  lean0: number;
  stretch: number;
  seed: number;
  tilt: number;
  bend: number;
  gain: number;
  back: number; // where it stands in the sand, -1 the back of the tray to 1 the front
  lean: number;
  vel: number;
  gut: number;
  k: number; // this frame's kindling
  v: number; // and how clear it stands of the photographs and of text, 0..1
}
interface Stand {
  x: number; // m from the aisle's middle
  z: number; // m down the nave
  half: number; // half its width, m
  tray: number; // the sand's height, m; a single candle on its own stem has no tray
  single: boolean;
  seed: number;
  born: number; // a clicked candle's time of lighting, else -1
  hL: number; // its light's height, m
  keep: boolean; // burns to the end of the section
  lateAt: number; // else when it goes out, as a share of the way through the section's photographs
  outAt: number; // when it gutters and goes out at the section's foot, 0..1
  col: [number, number]; // the column it stands by (its shadow on the floor), or far away
  candles: Candle[];
}

// the photograph's three stands: their flames' places across and their heights
const GROUPS = [0, 1, 2].map((g) => {
  const fl = FLAMES.filter((f) => f[3] === g);
  const us = fl.map((f) => f[0]);
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  return { fl, uc: (u0 + u1) / 2, half: ((u1 - u0) / 2) * FRAME_M * FRAME_AR };
});
const V_LOW = Math.max(...FLAMES.map((f) => f[1]));
// which of them a place on the floor takes, and how often (the pair of flames, group 0, mostly beside another)
const VARIANTS: { groups: number[]; weight: number }[] = [
  { groups: [1], weight: 2.6 },
  { groups: [2], weight: 3 },
  { groups: [1, 2], weight: 1.5 },
  { groups: [0, 1], weight: 0.7 },
  { groups: [0, 1, 2], weight: 0.3 },
  { groups: [0], weight: 0.4 },
];

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('candles shader: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('candles program: ' + gl.getProgramInfoLog(p));
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

/** One context's share: the quad, an instanced array of `floats` per instance, the candle program. */
function kit(gl: WebGL2RenderingContext) {
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const instanced = (floats: number) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < floats / 4; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, floats * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf };
  };
  const candleP = program(gl, CANDLE_VS, CANDLE_FS);
  const candleVao = instanced(16);
  /** Draw n candle instances into a box W x H css px whose top is `top` in the window. */
  const drawCandles = (data: Float32Array, n: number, W: number, H: number, top: number, px: number, t: number, fade: number) => {
    if (!n) return;
    gl.useProgram(candleP.p);
    gl.uniform2f(candleP.u.uRes, W, H);
    gl.uniform1f(candleP.u.uTop, top);
    gl.uniform1f(candleP.u.uPx, px);
    gl.uniform1f(candleP.u.uTime, t);
    gl.uniform1f(candleP.u.uFade, fade);
    gl.uniform3fv(candleP.u.cCore, CANDLE.core);
    gl.uniform3fv(candleP.u.cEdge, CANDLE.edge);
    gl.uniform3fv(candleP.u.cTaperLit, CANDLE.taperLit);
    gl.uniform3fv(candleP.u.cTaperMid, CANDLE.taperMid);
    gl.uniform3fv(candleP.u.cTaperDark, CANDLE.taperDark);
    gl.uniform3fv(candleP.u.cHalo, CANDLE.halo);
    gl.bindVertexArray(candleVao.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, candleVao.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 16), gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  };
  return { quad, instanced, drawCandles };
}

class Instances {
  data = new Float32Array(16 * 1024);
  n = 0;
  put(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, k: number, l: number, m: number, n: number, p: number, q: number, r: number, s: number) {
    if ((this.n + 1) * 16 > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    const j = this.n++ * 16;
    const o = this.data;
    o[j] = a; o[j + 1] = b; o[j + 2] = c; o[j + 3] = d; o[j + 4] = e; o[j + 5] = f; o[j + 6] = g; o[j + 7] = h;
    o[j + 8] = k; o[j + 9] = l; o[j + 10] = m; o[j + 11] = n; o[j + 12] = p; o[j + 13] = q; o[j + 14] = r; o[j + 15] = s;
  }
}

/**
 * The scene in the room (_light.ts mounts it for the Holy Sepulchre): the passage is the `lights` slot that opens the
 * #jerusalem section, the ground runs from the top of the page to the end of #holy-sepulchre (its `nave` slot is a
 * band of the ground alone between the two rows), and keeps clear of the photographs and of the rail's text.
 */
export function candleGround(ctx: LightContext): LightHandle {
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="lights"]');
  const end = ctx.section('holy-sepulchre');
  if (!track || !end) return { relayout() {}, destroy() {} };
  const h = mountCandles(ctx.host, {
    fixed: true,
    passage: () => {
      const r = ctx.doc(track);
      return { top: r.top, height: r.bottom - r.top, left: r.left, width: r.right - r.left };
    },
    clear: () => ctx.photos('opener', 'jerusalem', 'holy-sepulchre', 'western-wall'),
    domePhoto: () => {
      const el = ctx.photo(PHOTO.domeFromBelow);
      return el ? ctx.doc(el) : null;
    },
    text: ctx.railText,
    extent: () => ({ top: 0, bottom: ctx.doc(end).bottom }),
    title: track.querySelector<HTMLElement>('[data-hc-title]'),
  });
  (window as unknown as { __candles: CandlesHandle }).__candles = h;
  return { relayout: h.relayout, destroy: h.destroy, onScreen: () => h.info().onScreen === true && h.info().still !== true };
}

export function mountCandles(host: HTMLElement, o: CandlesOptions): CandlesHandle {
  const query = new URLSearchParams(location.search);
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const forceStill = (query.get('candles') ?? '').split(',').includes('still');
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const mkCanvas = () => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;' + (o.fixed ? '' : 'will-change:transform;');
    host.appendChild(c);
    return c;
  };
  const canvas = mkCanvas(); // the ground
  const flameCanvas = mkCanvas(); // the flames' band
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  const fgl = gl ? flameCanvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' }) : null;
  if (!gl || !fgl) {
    host.dataset.candles = 'off';
    canvas.remove();
    flameCanvas.remove();
    return { relayout() {}, info: () => ({ off: true }), destroy() {} };
  }
  const floatOk = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');

  const ground = kit(gl);
  const flame = kit(fgl);
  const glowP = program(gl, GLOW_VS, GLOW_FS);
  const backP = program(gl, BACK_VS, BACK_FS);
  const glowVao = ground.instanced(8);
  const backVao = gl.createVertexArray()!;
  gl.bindVertexArray(backVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, ground.quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const glowTex = gl.createTexture()!;
  const glowFbo = gl.createFramebuffer()!;
  let gw = 0;
  let gh = 0;

  // ---- state
  let W = 0;
  let vh = 0;
  let px = 1; // the ground: canvas px per css px
  let fpx = 1; // the flames' band
  let bandTop = 0;
  let bandH = 0;
  let F = 1; // the lens, css px
  let yH = 0; // the horizon, css px down the window
  let cx = 0; // the vanishing point's x
  let ext = { top: 0, bottom: 0 };
  let hostTop = 0;
  let track = { top: 0, height: 0, left: 0, width: 0 };
  let rects: CandleRect[] = [];
  let dome: CandleRect | null = null;
  let signature = '';
  let stands: Stand[] = []; // far to near
  const clicked: Stand[] = [];
  const stems = new Instances();
  const lights = new Instances();
  let ginst = new Float32Array(8 * 256);
  const lightU = new Float32Array(LIGHTS * 4);
  const lightB = new Float32Array(LIGHTS * 4);
  let found: number[] = []; // this frame's lights, far to near: x, height, z, strength, column x, column z, sx, floorY, k
  let xs = 1;
  let drawn = { stands: 0, flames: 0, lit: 0, lights: 0, tallest: 0, ms: 0 };
  let lastTier = gov.tier;
  let shown = true;

  const still = () => forceStill || o.reducedMotion === true || (o.reducedMotion === undefined && rmQuery.matches) || gov.tier >= 4;

  /** Size the two canvases: the ground one window, the flames their band; RENDER_PX at most each, less at the governor's lower tiers. */
  function size() {
    W = host.clientWidth || document.documentElement.clientWidth;
    vh = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const tierK = [1, 0.85, 0.7, 0.7, 1][Math.min(4, gov.tier)];
    px = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * vh))) * tierK;
    bandTop = Math.round((HOR - 0.02) * vh);
    bandH = vh - bandTop;
    fpx = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * bandH))) * tierK;
    const set = (c: HTMLCanvasElement, w: number, h: number, k: number, top: number) => {
      const cw = Math.max(2, Math.round(w * k));
      const ch = Math.max(2, Math.round(h * k));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      c.style.top = `${top}px`;
    };
    set(canvas, W, vh, px, 0);
    set(flameCanvas, W, bandH, fpx, bandTop);
    const w2 = Math.max(2, Math.round(canvas.width / 2));
    const h2 = Math.max(2, Math.round(canvas.height / 2));
    if (w2 !== gw || h2 !== gh) {
      gw = w2;
      gh = h2;
      gl!.bindTexture(gl!.TEXTURE_2D, glowTex);
      if (floatOk) gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA16F, gw, gh, 0, gl!.RGBA, gl!.HALF_FLOAT, null);
      else gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, gw, gh, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, glowFbo);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, glowTex, 0);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    }
  }

  /** Where the viewer stands, in metres, at s: DOLLY short of the place, coming to it as the passage ends. */
  const zCam = (s: number) => -DOLLY * (1 - smooth(S_KINDLE[0], Math.max(S_KINDLE[1] + 0.5, track.height / Math.max(1, vh)), s));
  const sAt = (scrollY: number) => (scrollY + vh - track.top) / vh;

  /** One of the photograph's stands (or a single taper on its own stem), set on the floor. */
  function makeStand(r: () => number, x: number, z: number, group: number | null, mirror: number, th: number | null, tray = TRAY, top = TOP): Stand {
    const seed = r();
    const lean = (r() - 0.5) * 0.7; // a stand's flames lean together, in the air of the place
    const candles: Candle[] = [];
    const base = { born: -1, keep: true, lateAt: 9, outAt: 0.4, col: [1e5, 1e5] as [number, number] };
    const one = (dx: number, len: number, rel: number, order: number): Candle => {
      const H = FLAME_H * FRAME_M * (0.86 + 0.16 * rel) * (0.92 + 0.16 * r());
      const c: Candle = {
        dx, foot: 0, H, len, w: H * (0.3 + 0.08 * r()), th: th === null ? -1 : th + order * 0.1 + r() * 0.03,
        lean0: (lean + (r() - 0.5) * 0.3) * mirror, stretch: 0.94 + 0.14 * r(), seed: r(), tilt: (r() - 0.5) * 0.13, bend: (r() - 0.5) * 0.06,
        gain: 0.9 + 0.2 * r(), back: (r() * 2 - 1) * 0.8, lean: 0, vel: 0, gut: 0, k: 0, v: 1,
      };
      c.lean = c.lean0;
      return c;
    };
    if (group === null) {
      // a single tall taper on an iron stem
      const c = one(0, 0.26 + 0.08 * r(), 1.5, 0);
      c.foot = 1.08 + 0.12 * r();
      c.H *= 1.12;
      c.tilt *= 0.4;
      return { ...base, x, z, half: 0.02, tray: c.foot - c.len, single: true, seed, hL: c.foot + 0.04, candles: [c] };
    }
    const G = GROUPS[group];
    const dir = r() < 0.5 ? 1 : -1;
    const drop = r() * 0.3; // a stand is the photograph's, less a few
    let sum = 0;
    for (const [u, v, h] of G.fl) {
      if (G.fl.length > 2 && r() < drop) continue;
      const dx = (u - G.uc) * FRAME_M * FRAME_AR * mirror;
      const order = (dir * dx) / Math.max(1e-6, 2 * G.half) + 0.5;
      const c = one(dx, 0, Math.min(2.1, Math.max(0.5, h / 0.0117)), order);
      // the taper's height over the sand: the photograph's own spread of heights, kept under the eye
      c.len = Math.min(top - tray - c.H * 1.1, 0.09 + (V_LOW - v) * FRAME_M * 0.92 + 0.03 * r());
      c.foot = tray + c.len;
      sum += c.foot;
      candles.push(c);
    }
    candles.sort((a, b) => b.foot - a.foot);
    return { ...base, x, z, half: G.half, tray, single: false, seed, hL: sum / candles.length + 0.04, candles };
  }

  /** The column a place on the floor stands by, if any. */
  const columnBy = (x: number, z: number): [number, number] => {
    let best: [number, number] = [1e5, 1e5];
    let d = 2.4;
    for (const [X, z0] of [[ROWS.xl * xs, ROWS.zl], [ROWS.xr * xs, ROWS.zr]])
      for (let i = 0; i < ROWS.n; i++) {
        const dd = Math.hypot(X - x, z0 + i * ROWS.bay - z);
        if (dd < d) { d = dd; best = [X, z0 + i * ROWS.bay]; }
      }
    return best;
  };

  /** Set the stands down the nave. Deterministic for the window's size. */
  function build() {
    const R = rng(7346);
    const out: Stand[] = [];
    xs = Math.min(1, Math.max(0.42, W / (1.55 * vh))); // a narrower window, a narrower nave
    const kindle = (z: number) => 0.74 * Math.pow(clamp01((z - 0.8) / 24), 0.6);
    const cluster = (x: number, z: number, groups: number[] | null, keep: boolean, tray = TRAY, top = TOP) => {
      const first = out.length;
      const mirror = R() < 0.5 ? 1 : -1;
      if (groups === null) out.push(makeStand(rng(Math.floor(R() * 1e9)), x, z, null, 1, kindle(z)));
      else {
        const gs = mirror < 0 ? [...groups].reverse() : groups;
        const widths = gs.map((g) => 2 * GROUPS[g].half + 0.12);
        const total = widths.reduce((a, b) => a + b, 0) + (gs.length - 1) * 0.16;
        let at = x - total / 2;
        gs.forEach((g, i) => {
          out.push(makeStand(rng(Math.floor(R() * 1e9)), at + widths[i] / 2, z + (R() - 0.5) * 0.2, g, mirror, kindle(z), tray, top));
          at += widths[i] + 0.16;
        });
      }
      for (let i = first; i < out.length; i++) {
        const st = out[i];
        st.keep = keep;
        st.lateAt = keep || R() > 0.55 ? 9 : 0.25 + 0.5 * R();
        st.col = columnBy(st.x, st.z);
      }
    };
    // the two nearest, one at each side of the window: a taller stand, its flames a hand high on screen
    const wide = W >= 960;
    const zf = wide ? 1.12 : 1.8;
    cluster((((track.left > 80 ? 0.44 * track.left : 0.1 * W) - cx) * zf) / F, zf, [2], true, 0.8, 1.22);
    cluster(((0.925 * W - cx) * zf * 0.86) / F, zf * 0.86, [1], true, 1.02, 1.42);
    for (const [x, z, groups, keep] of SET) cluster(x * xs, z, groups, keep);
    // farther: fewer, smaller, to the dark
    let side = 1;
    for (let z = 12.6; z < Z_FAR[0] - 1; z += 1.3 + 1.5 * R()) {
      const p = R();
      cluster(side * (p < 0.5 ? 0.85 + 0.5 * R() : 1.6 + 0.5 * R()) * xs, z, p < 0.2 ? null : VARIANTS[Math.floor(R() * 3)].groups, false);
      side = -side;
    }
    // the order they go out in at the end: the nearest two last
    const order = out.map((st, i) => ({ st, key: i < 2 ? 2 + i : rng(Math.floor(st.seed * 1e9))() })).sort((a, b) => a.key - b.key);
    order.forEach((e, i) => (e.st.outAt = 0.03 + (0.72 * i) / Math.max(1, order.length - 1)));
    stands = [...out, ...clicked].sort((a, b) => b.z - a.z);
  }

  function layout(force = false) {
    size();
    const hr = host.getBoundingClientRect();
    hostTop = hr.top + window.scrollY;
    ext = o.extent?.() ?? { top: hostTop, bottom: hostTop + hr.height };
    track = o.passage();
    rects = o.clear();
    dome = o.domePhoto?.() ?? null;
    F = FOCAL * vh;
    yH = HOR * vh;
    cx = track.left + track.width / 2;
    const sig = [W, vh, Math.round(track.left), Math.round(track.width)].join(',');
    if (force || sig !== signature) {
      signature = sig;
      build();
    }
    request();
  }

  // ---- the pointer
  const ptr = { x: -1, y: -1, px: -1, py: -1, has: false, vx: 0, vy: 0 };
  let texts: CandleRect[] = [];
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    if (!ptr.has) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.has = true; }
    request();
  };
  const onLeave = () => { ptr.has = false; };
  /** Is this window point on the ground, clear of the photographs and of text by `pad`? */
  const onGround = (x: number, y: number, pad: number) => {
    const yDoc = y + window.scrollY;
    if (yDoc < ext.top || yDoc > ext.bottom) return false;
    for (const rc of rects) if (x > rc.left - pad && x < rc.right + pad && yDoc > rc.top - pad && yDoc < rc.bottom + pad) return false;
    for (const rc of texts) if (x > rc.left - pad && x < rc.right + pad && y > rc.top - pad && y < rc.bottom + pad) return false;
    return true;
  };
  const onClick = (e: MouseEvent) => {
    if (!CANDLE_CLICK || e.button !== 0 || e.defaultPrevented || !shown) return;
    const t = e.target as Element | null;
    if (t?.closest?.('a, button, summary, input, textarea, select, label, img, picture, video, canvas, svg, dialog, [data-no-candle]')) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return;
    const scrollY = window.scrollY;
    const s = sAt(scrollY);
    if (s < S_KINDLE[0] + 0.1 || scrollY + vh > ext.bottom) return; // not before the candles, nor as they go
    if (!onGround(e.clientX, e.clientY, 10)) return;
    // the place on the floor under the pointer; above the horizon, far down the nave
    const zr = e.clientY > yH + 6 ? Math.max(3.05, Math.min(20, (F * EYE) / (e.clientY - yH))) : 20;
    const zc = zCam(s);
    let wx = ((e.clientX - cx) * zr) / F;
    const by = columnBy(wx, zc + zr);
    if (Math.abs(by[0] - wx) < 0.62 && Math.abs(by[1] - zc - zr) < 0.62) wx = by[0] - Math.sign(by[0]) * 0.8; // not inside a column: beside it
    const st = makeStand(rng(Math.floor(e.clientX * 31 + (e.clientY + scrollY) * 17 + clicked.length * 101)), wx, zc + zr, null, 1, null);
    st.col = columnBy(st.x, st.z);
    st.outAt = 0.1 + 0.6 * st.seed;
    // its flame must stand on the ground too, clear of a photograph and of text
    const c = st.candles[0];
    const k = F / zr;
    const fx = cx + wx * k;
    const fy = yH + (EYE - c.foot) * k;
    if (!onGround(fx, fy - 0.6 * c.H * k, 12 + c.H * k) || !onGround(fx, fy + c.len * k, 12)) return;
    st.born = clock();
    clicked.push(st);
    if (clicked.length > 120) clicked.shift();
    stands = [...stands.filter((x) => x.born < 0 || clicked.includes(x)), st].sort((a, b) => b.z - a.z);
    request();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('click', onClick);

  // ---- the clock and the loop
  const t0 = performance.now();
  const stillClock = 3.7;
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let onScreen = true;
  function request() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  const show = (on: boolean) => {
    if (on === shown) return;
    shown = on;
    canvas.style.visibility = flameCanvas.style.visibility = on ? '' : 'hidden';
  };
  /** 0 where a box is within `inner` of a rectangle, 1 beyond `outer` (window px). */
  const clearOf = (rc: CandleRect, l: number, r: number, t: number, b: number, inner: number, outer: number) => smooth(inner, outer, Math.max(l - rc.right, rc.left - r, t - rc.bottom, rc.top - b));

  function frame(now: number) {
    raf = 0;
    const isStill = still();
    const scrollY = window.scrollY;
    // the end: the section's foot coming up the window
    const g = (scrollY + vh - ext.bottom) / (GUTTER * vh);
    const fade = 1 - smooth(0.9, 1, g);
    onScreen = scrollY + vh > ext.top && g < 1 && !document.hidden;
    if (!onScreen) {
      last = 0;
      show(false);
      if (o.title && o.title.dataset.k !== '0.000') {
        o.title.dataset.k = '0.000';
        o.title.style.setProperty('--pt-k', '0');
        o.title.style.visibility = 'hidden';
      }
      return;
    }
    show(true);
    const dtMs = last ? now - last : 16.7;
    last = now;
    if (o.feedGovernor && !isStill && pinT === null) gov.frame(dtMs, now);
    if (gov.tier !== lastTier) { lastTier = gov.tier; size(); }
    const animate = !isStill && pinT === null;
    if (animate) request();
    // tier 3: thirty frames a second
    if (animate && gov.tier === 3 && now - lastDraw < 30) return;
    lastDraw = now;
    const dt = Math.min(0.05, dtMs / 1000);
    const t = isStill ? stillClock : clock();
    const started = performance.now();

    const s = sAt(scrollY);
    const zc = zCam(s);
    const kappa = clamp01((s - S_KINDLE[0]) / (S_KINDLE[1] - S_KINDLE[0]));
    // how far through the section's photographs: the tapers burn lower, a few stands go out
    const lateFrom = track.top + track.height;
    const late = clamp01((scrollY - lateFrom) / Math.max(1, ext.bottom - vh - lateFrom));
    if (!o.fixed) {
      const tr = `translate3d(0,${(scrollY - hostTop).toFixed(2)}px,0)`;
      canvas.style.transform = tr;
      flameCanvas.style.transform = tr;
    }

    // the photographs near the window, in window px; the text on the ground
    const near: CandleRect[] = [];
    for (const rc of rects) {
      const top = rc.top - scrollY;
      const bottom = rc.bottom - scrollY;
      if (bottom > -0.3 * vh && top < 1.3 * vh) near.push({ left: rc.left, right: rc.right, top, bottom });
    }
    texts = o.text?.() ?? [];
    const tk = o.title ? titleK(s) : 0;

    // the draught: the pointer's movement since the last frame
    let mvx = 0;
    let mvy = 0;
    if (ptr.has && animate) {
      mvx = (ptr.x - ptr.px) / dt;
      mvy = (ptr.y - ptr.py) / dt;
      ptr.px = ptr.x;
      ptr.py = ptr.y;
    }
    ptr.vx += (mvx - ptr.vx) * 0.5;
    ptr.vy += (mvy - ptr.vy) * 0.5;
    const speed = Math.hypot(ptr.vx, ptr.vy);
    let overPhoto = false;
    for (const rc of near) if (ptr.x >= rc.left && ptr.x <= rc.right && ptr.y >= rc.top && ptr.y <= rc.bottom) overPhoto = true;
    const draught = animate && ptr.has && speed > 20 && !overPhoto; // nothing answers over a photograph

    stems.n = 0;
    lights.n = 0;
    found = [];
    let gn = 0;
    const glow = (x: number, y: number, rx: number, ry: number, i: number, kind: number) => {
      if (i <= 0.002 || y - ry > vh || y + ry < 0 || x + rx < 0 || x - rx > W) return;
      if ((gn + 1) * 8 > ginst.length) {
        const bigger = new Float32Array(ginst.length * 2);
        bigger.set(ginst);
        ginst = bigger;
      }
      const j = gn++ * 8;
      ginst[j] = x; ginst[j + 1] = y; ginst[j + 2] = rx; ginst[j + 3] = ry; ginst[j + 4] = i; ginst[j + 5] = kind; ginst[j + 6] = 0; ginst[j + 7] = 0;
    };
    let nStands = 0;
    let flames = 0;
    let lit = 0;
    let tallest = 0;
    const W2 = 6.2832 * 1.25;
    for (const st of stands) {
      const zr = st.z - zc;
      if (zr < Z_NEAR || zr > Z_FAR[1]) continue;
      const k = F / zr;
      const sx = cx + st.x * k;
      const Hpx = FLAME_H * FRAME_M * k;
      const halfPx = (st.half + 0.06) * k;
      if (sx + halfPx + 2 * Hpx < -30 || sx - halfPx - 2 * Hpx > W + 30) continue;
      // has it gone out: partway through the photographs (a few), or at the end (all, one by one)
      const alive = (st.keep ? 1 : 1 - smooth(st.lateAt, st.lateAt + 0.08, late)) * (1 - smooth(st.outAt, st.outAt + 0.16, g));
      if (alive <= 0.001) continue;
      const gutter = smooth(st.outAt - 0.2, st.outAt + 0.04, g);
      let age = 0;
      let burn = 0;
      if (st.born >= 0) {
        age = Math.max(0, t - st.born);
        const c = st.candles[0];
        burn = Math.min(c.len - 0.07, age * 0.012 * c.H); // it shortens: a flame's height in about 80 s
      }
      const lower = 1 - 0.5 * late * (0.5 + 0.5 * st.seed); // the tapers, burnt lower
      const trayY = yH + (EYE - st.tray) * k;
      const trayRy = st.single ? 0 : Math.max(0.6, (halfPx * (EYE - st.tray)) / zr);
      const floorY = yH + EYE * k;
      const base = smooth(Z_NEAR, Z_NEAR + 0.12, zr) * (1 - smooth(Z_FAR[0], Z_FAR[1], zr));
      // the tray and stem keep clear of the photographs as one box
      let visS = base;
      if (trayY - trayRy < vh) {
        for (const rc of near) visS *= clearOf(rc, sx - halfPx, sx + halfPx, trayY - trayRy, Math.min(vh, floorY), 10, 40);
        for (const rc of texts) visS *= clearOf(rc, sx - halfPx, sx + halfPx, trayY - trayRy, Math.min(vh, floorY), 10, 46);
      }
      // each flame: its kindling, and whether it stands clear of the photographs and of text
      const n = st.candles.length;
      let sum = 0;
      for (const c of st.candles) {
        const kind = st.born >= 0 ? (isStill ? 1 : clamp01(age / 1.1)) : c.th < 0 ? 1 : smooth(c.th, c.th + 0.07, kappa);
        const len = Math.max(0.05, (c.len - burn) * lower);
        const x = sx + c.dx * k;
        const y = yH + (EYE - st.tray - len) * k;
        const H = c.H * k;
        let v = base;
        const b = Math.min(vh, y + len * k);
        for (const rc of near) {
          v *= clearOf(rc, x - 0.5 * H, x + 0.5 * H, y - 1.3 * H, b, 10 + 0.15 * H, 22 + 0.3 * H);
          if (v <= 0) break;
        }
        for (const rc of texts) v *= clearOf(rc, x - 0.5 * H, x + 0.5 * H, y - 1.3 * H, b, 10, 46);
        // going out: each in its own moment
        c.k = kind * (alive >= 1 ? 1 : clamp01(alive * 1.3 - 0.3 * c.seed));
        c.v = v;
        sum += c.k * v;
      }
      const avg = sum / n;
      visS *= Math.min(1, avg * 4); // an unlit stand is not seen
      if (avg <= 0.0005 && visS <= 0.002) continue;
      const far = clamp01((zr - 3) / 24);
      const gainD = 1 - 0.36 * far;
      const many = st.single ? 0.42 : 0.5 + 0.5 * Math.min(1, n / 8);
      const flick = animate || pinT !== null ? 1 + (0.035 + 0.2 * gutter) * Math.sin(t * (1.7 + 9 * gutter) + st.seed * 40) + 0.025 * Math.sin(t * 2.9 + st.seed * 17) : 1;
      const light = avg * many * flick;
      nStands++;
      // the stem and the tray
      if (visS > 0.002 && trayY - trayRy < vh) {
        const stemW = Math.max(0.6, (st.single ? 0.026 : 0.042) * k);
        stems.put(sx, trayY, Hpx, light, 1, Math.min(1, avg * 3), 0, 1, floorY - trayY, stemW, st.seed, 3, visS, 0, 0, 0);
        if (!st.single) lights.put(sx, trayY, halfPx, light, 1, Math.min(1, avg * 3), 0, 1, trayRy, 0, st.seed, 2, visS, 0, 0, 0);
      }
      for (const c of st.candles) {
        const v = c.v;
        const len = Math.max(0.05, (c.len - burn) * lower);
        const x = sx + c.dx * k;
        const y = yH + (EYE - st.tray - len) * k;
        // it stands in the sand a little behind or in front of the tray's middle
        const across = st.single ? 0 : Math.sqrt(Math.max(0, 1 - ((c.dx * k) / halfPx) ** 2));
        const L = Math.max(4, len * k + c.back * across * trayRy);
        const H = c.H * k;
        if (animate) {
          if (draught) {
            const dx = x - ptr.x;
            const dy = y - 0.5 * H - ptr.y;
            const reach = 150 + 3 * H;
            const w = Math.exp((-(dx * dx + dy * dy) / (reach * reach)) * 2.2);
            if (w > 0.004) {
              c.vel += (ptr.vx * 0.022 + Math.sign(dx || 1) * speed * 0.006) * w * dt * 3.6;
              c.gut = Math.min(1, c.gut + w * speed * 0.0009 * dt * 60);
            }
          }
          const acc = -W2 * W2 * (c.lean - c.lean0) - 2 * 0.26 * W2 * c.vel;
          c.vel += acc * dt;
          c.lean += c.vel * dt;
          if (c.lean > 1.1) { c.lean = 1.1; c.vel *= -0.2; }
          if (c.lean < -1.1) { c.lean = -1.1; c.vel *= -0.2; }
          c.gut *= Math.exp(-dt / 0.9);
        } else {
          c.lean = c.lean0;
          c.vel = 0;
          c.gut = 0;
        }
        if (v <= 0.002) continue;
        const gut = Math.min(1, c.gut + 0.8 * gutter);
        const stretch = c.stretch * (1 - 0.18 * gut) * (1 + Math.min(0.25, Math.abs(c.lean - c.lean0) * 0.12));
        const gain = c.gain * gainD;
        lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 1, v, c.tilt, c.bend, gut);
        if (c.k > 0.004) {
          lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 0, v, c.tilt, c.bend, gut);
          flames++;
          if (c.k > 0.5 && x > 0 && x < W) {
            lit++;
            if (H > tallest && y < vh) tallest = H;
          }
        }
      }
      // its light: on the stone (the shader's), in the air round it, and its reflection down the floor
      const I = light;
      if (I > 0.004) {
        found.push(st.x, st.tray + (st.hL - st.tray) * lower - burn, st.z, I, st.col[0], st.col[1], sx, floorY, k);
        const midY = yH + (EYE - st.hL) * k;
        const airR = Math.min(11 * Hpx, 0.22 * vh);
        glow(sx, midY, halfPx + airR, airR, I * (st.single ? 0.45 : 0.8), 0);
        glow(sx, yH + (EYE + st.tray + 0.25) * k, Math.max(2.5, halfPx * 0.9), 0.62 * k, I * (st.single ? 0.3 : 0.46), 2);
      }
    }
    // the stone's lights: the nearest LIGHTS of them; any farther get a plain pool on the floor
    const nf = found.length / 9;
    const from = Math.max(0, nf - LIGHTS);
    for (let i = 0; i < from; i++) {
      const j = i * 9;
      const k = found[j + 8];
      glow(found[j + 6], found[j + 7], 1.2 * k, Math.max(2, (1.2 * k * EYE * k) / F), found[j + 3] * 0.5, 1);
    }
    const nl = nf - from;
    for (let i = 0; i < nl; i++) {
      const j = (from + i) * 9;
      lightU[i * 4] = found[j]; lightU[i * 4 + 1] = found[j + 1]; lightU[i * 4 + 2] = found[j + 2]; lightU[i * 4 + 3] = found[j + 3];
      lightB[i * 4] = found[j + 4]; lightB[i * 4 + 1] = found[j + 5]; lightB[i * 4 + 2] = 0; lightB[i * 4 + 3] = 0;
    }

    // ---- draw: the ground
    gl!.disable(gl!.DEPTH_TEST);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, glowFbo);
    gl!.viewport(0, 0, gw, gh);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    if (gn) {
      gl!.useProgram(glowP.p);
      gl!.uniform2f(glowP.u.uRes, W, vh);
      gl!.uniform3f(glowP.u.uWarm, CANDLE.taperLit[0] * 0.5, CANDLE.taperLit[1] * 0.42, CANDLE.taperLit[2] * 0.4);
      gl!.uniform3f(glowP.u.uDeep, CANDLE.wall[0] * 2.2, CANDLE.wall[1] * 2.2, CANDLE.wall[2] * 2.2);
      gl!.bindVertexArray(glowVao.vao);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, glowVao.buf);
      gl!.bufferData(gl!.ARRAY_BUFFER, ginst.subarray(0, gn * 8), gl!.DYNAMIC_DRAW);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.ONE, gl!.ONE);
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, gn);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(backP.p);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, glowTex);
    gl!.uniform1i(backP.u.uGlow, 0);
    gl!.uniform2f(backP.u.uRes, W, vh);
    gl!.uniform1f(backP.u.uPx, px);
    gl!.uniform1f(backP.u.uTime, t);
    gl!.uniform4f(backP.u.uCam, yH, F, EYE, zc);
    gl!.uniform1f(backP.u.uCx, cx);
    gl!.uniform1f(backP.u.uFade, fade);
    gl!.uniform1f(backP.u.uGain, GAIN);
    gl!.uniform4fv(backP.u.uLight, lightU);
    gl!.uniform4fv(backP.u.uLightB, lightB);
    gl!.uniform1i(backP.u.uLights, nl);
    gl!.uniform4f(backP.u.uRows, ROWS.xl * xs, ROWS.xr * xs, ROWS.zl, ROWS.zr);
    gl!.uniform1f(backP.u.uBay, ROWS.bay);
    gl!.uniform3fv(backP.u.cFloor, CANDLE.stone);
    gl!.uniform3fv(backP.u.cShaft, CANDLE.shaft);
    const flat = new Float32Array(32);
    const nr = Math.min(8, near.length);
    for (let i = 0; i < nr; i++) flat.set([near[i].left, near[i].top, near[i].right, near[i].bottom], i * 4);
    gl!.uniform4fv(backP.u.uRect, flat);
    gl!.uniform1i(backP.u.uRects, nr);
    gl!.uniform2f(backP.u.uClear, 8, 76);
    // no light behind the rail's text: one box round all of it
    if (texts.length) {
      let l = 1e9, tp = 1e9, r = -1e9, b = -1e9;
      for (const rc of texts) { l = Math.min(l, rc.left); tp = Math.min(tp, rc.top); r = Math.max(r, rc.right); b = Math.max(b, rc.bottom); }
      gl!.uniform4f(backP.u.uDark, l, tp, r, b);
      gl!.uniform2f(backP.u.uDarkF, 1, 0.14 * vh);
    } else gl!.uniform2f(backP.u.uDarkF, 0, 1);
    // the dome's light: large under the photograph's foot as it leaves, following it up the window to the nave's
    // vanishing point; there it narrows to the lantern's point and goes out
    {
      const nrw = smooth(S_RING[0], S_RING[1], s);
      const R0 = Math.min(0.44 * vh, 0.3 * W);
      const R = R0 * (1 - 0.99 * nrw);
      const foot = (dome ? dome.bottom : track.top) - scrollY;
      const cy = Math.max(yH, foot + 0.04 * vh + R0);
      gl!.uniform4f(backP.u.uRing, cx, cy, R, nrw < 0.999 && s > -0.5 ? 1 : 0);
      gl!.uniform3f(backP.u.uRingK, 1 - smooth(0.7, 0.95, nrw), 1 - smooth(0.9, 1, nrw), 1 - smooth(0.45, 0.88, nrw));
      gl!.uniform3fv(backP.u.cGlass, DOME.glass);
      gl!.uniform3fv(backP.u.cGoldB, DOME.goldBright);
      gl!.uniform3fv(backP.u.cGold, DOME.gold);
      gl!.uniform3fv(backP.u.cGoldD, DOME.goldDeep);
      gl!.uniform3fv(backP.u.cEye, DOME.eye);
    }
    gl!.bindVertexArray(backVao);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);
    ground.drawCandles(stems.data, stems.n, W, vh, 0, px, t, fade);
    // ---- the flames' band
    fgl!.viewport(0, 0, flameCanvas.width, flameCanvas.height);
    fgl!.clearColor(0, 0, 0, 0);
    fgl!.clear(fgl!.COLOR_BUFFER_BIT);
    flame.drawCandles(lights.data, lights.n, W, bandH, bandTop, fpx, t, fade);

    // the title
    if (o.title) {
      const str = tk.toFixed(3);
      if (o.title.dataset.k !== str) {
        o.title.dataset.k = str;
        o.title.style.setProperty('--pt-k', str);
        o.title.style.visibility = tk > 0.002 ? '' : 'hidden';
      }
    }
    drawn = { stands: nStands, flames, lit, lights: nl, tallest: Math.round(tallest), ms: performance.now() - started };
  }

  const onScroll = () => request();
  const onResize = () => layout();
  const onVis = () => { last = 0; request(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
  ro?.observe(host);
  layout(true);

  return {
    relayout: () => layout(),
    info: () => ({
      ground: [canvas.width, canvas.height],
      groundMegapixels: (canvas.width * canvas.height) / 1e6,
      groundPxPerCss: px,
      flames_: [flameCanvas.width, flameCanvas.height],
      flameMegapixels: (flameCanvas.width * flameCanvas.height) / 1e6,
      flamePxPerCss: fpx,
      tier: gov.tier,
      still: still(),
      s: sAt(window.scrollY),
      titleK: titleK(sAt(window.scrollY)),
      metres: zCam(sAt(window.scrollY)),
      placed: stands.length,
      clicked: clicked.length,
      onScreen,
      running: !!raf,
      ...drawn,
    }),
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      ro?.disconnect();
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      fgl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      flameCanvas.remove();
    },
  };
}
