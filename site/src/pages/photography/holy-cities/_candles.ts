// The lights going down, and the candle ground of the Church of the Holy Sepulchre: two WebGL canvases, one scene.
//
//   import { mountCandles } from './_candles';
//   const candles = mountCandles(hostEl, {
//     passage: () => ({ top, height, left, width }),   // the passage's track, document px (the photo column's box)
//     clear: () => [{ left, top, right, bottom }],     // every photograph on the ground, document px
//     candlesPhoto: () => ({ left, top, right, bottom }) | null,  // DSC_7346's box: its flames are carried on beside it
//     domePhoto: () => rect | null,   // the opener: the dome's light waits until three quarters of it have left
//     text: () => [rect, ...],        // WINDOW px: text standing on the ground (the rail's); no flame comes near
//     extent: () => ({ top, bottom }),// document px: where the ground runs; it goes to black over the last half screen
//     fixed: boolean,                 // the host is fixed to the window (the room's); else it spans the page (the lab's)
//     title: el,                 // optional: the passage's title; --pt-k and visibility are written on it
//     reducedMotion: boolean,    // optional; default the media query
//     feedGovernor: boolean,     // optional; true where no room loop reports frames to the governor (the lab page)
//   });
//   candles.relayout();  // the page's boxes moved (a photograph loaded): read them again
//   candles.info();      // numbers for checks
//   candles.destroy();
//
// The scene is the nave of a dark church at eye level: a stone floor running to a horizon HOR of the way down the
// window, an aisle of true black down its middle, and a few stands of tapers set down either side of it, the nearest
// largest and lowest, the farthest small sharp points under the horizon. Each stand lights a pool of the floor where
// it stands, throws a streak of reflection toward the viewer, and a little light into the air. One world, in metres;
// the page's place is how far forward down the aisle the viewer has come (TRAVEL metres a screen), so near stands
// pass to the sides and far ones approach. Nothing else decides the picture, so it is the same arriving from above
// or below.
//
// The passage, by s = how far the track's top has come up from the foot of the window, in screens:
//   to ~0.9    the dome photograph leaves; once three quarters of it have gone the dome's own light stands in the
//              dark: the drum's sixteen windows and the lantern's eye
//   1.05-1.8   that ring narrows to the lantern's point at the vanishing point of the floor and goes out
//   1.2-2.05   the flames kindle, the farthest stand first, coming down the nave to the nearest, flame by flame
//   2.02-3.0   the title (0.95 or more from 2.13 to 2.87), in the black above the horizon
//   3.0-       the candles alone; from about 3.4 the stands in the photograph's way go down ahead of it
// Beside DSC_7346 the stands are that photograph's own, at its scale when it fills the window. Behind the section's
// rows the ground goes on wherever a stand stands clear of the photographs and of the rail's text.
//
// Two canvases, because flames want pixels and soft light does not: the ground (the floor, the pools, the air, the
// dome's light, the stems) is one window at RENDER_PX at most; the flames, tapers and trays are drawn on a second,
// transparent canvas that covers only the band they can stand in (from just above the horizon to BAND of the way
// down), at RENDER_PX at most again, so about 1.6 canvas px per css px at 2000 x 1200 on a 2x screen.
//
// What is sampled and what is drawn: _candles-data.ts. Each stand repeats one of the three stands of DSC_7346, the
// flames at their places across it and their tapers at their heights; colours from the same frame; the dome's from
// IMG_1763. Where the stands are set down the floor, the floor itself, and all motion are drawn, not measured.
//
// The pointer: flames within reach lean with its movement as from a draught and settle (a damped spring per flame).
// A click on the dark lights a candle standing on the floor at that place, sized for its distance: it kindles over a
// second, burns for the visit, slowly shortens. Not stored. Nothing answers over a photograph. CANDLE_CLICK = false
// takes the click away.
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
export const PASSAGE_SCREENS = 3.7;
const RENDER_PX = 2.5e6;

// the timeline, in s (see the top)
const S_FULL = 2.05; // the viewer stands at 0 m here
const S_KINDLE: [number, number] = [1.2, 2.05];
const S_RING: [number, number] = [1.05, 1.8];
const S_TITLE = { in0: 2.02, in1: 2.14, out0: 2.86, out1: 3.0 };

// the nave (metres; the window's height is the unit of the lens)
const HOR = 0.36; // the horizon, down the window
const FOCAL = 1.15;
const EYE = 1.5;
const TRAVEL = 1.5; // metres forward per screen of page
const BAND = 0.74; // nothing of a flame, taper or tray is lower in the window than this
const Z_NEAR: [number, number] = [1.55, 2.05];
const Z_FAR: [number, number] = [27, 34];
const FRAME_M = 3.9; // DSC_7346's height in metres at its stands: its fullest stand is then 0.35 m across, a flame 8 cm
const TRAY = 0.85; // the sand, above the floor
const TOP = 1.3; // no flame's tip stands higher: under the eye, so under the horizon

export interface CandleRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface CandlesOptions {
  passage: () => { top: number; height: number; left: number; width: number };
  clear: () => CandleRect[];
  candlesPhoto?: () => CandleRect | null;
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
}
interface Stand {
  x: number; // m from the aisle's middle
  z: number; // m down the nave
  half: number; // half its width, m
  tray: number; // the sand's height, m; a single candle on its own stem has no tray
  single: boolean;
  seed: number;
  born: number; // a clicked candle's time of lighting, else -1
  beside: boolean; // one of the photograph's own, set beside it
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
 * #jerusalem section, the ground runs from the top of the page to the end of #holy-sepulchre, and keeps clear of
 * those sections' photographs and of the rail's text.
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
    clear: () => ctx.photos('opener', 'jerusalem', 'holy-sepulchre'),
    candlesPhoto: () => {
      const el = ctx.photo(PHOTO.candles);
      return el ? ctx.doc(el) : null;
    },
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
  let photo: CandleRect | null = null;
  let dome: CandleRect | null = null;
  let signature = '';
  let stands: Stand[] = []; // far to near
  const clicked: Stand[] = [];
  const stems = new Instances();
  const lights = new Instances();
  let ginst = new Float32Array(8 * 256);
  let drawn = { stands: 0, flames: 0, lit: 0, ms: 0 };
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
    bandH = Math.round(BAND * vh) - bandTop;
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

  // how close a flame may stand to a photograph: across, and above or below
  const marginX = (H: number) => 18 + 0.75 * H;
  const MARGIN_Y = 44;
  /** How far forward the viewer has come, in metres, at a document scroll. */
  const zCam = (scrollY: number) => (TRAVEL * (scrollY - track.top - (S_FULL - 1) * vh)) / vh;

  /** One of the photograph's stands (or a single taper on its own stem), set on the floor. */
  function makeStand(r: () => number, x: number, z: number, group: number | null, mirror: number, th: number | null, beside = false): Stand {
    const seed = r();
    const lean = (r() - 0.5) * 0.7; // a stand's flames lean together, in the air of the place
    const candles: Candle[] = [];
    const one = (dx: number, len: number, rel: number, order: number): Candle => {
      const H = FLAME_H * FRAME_M * (0.86 + 0.16 * rel) * (0.92 + 0.16 * r());
      const c: Candle = {
        dx, foot: 0, H, len, w: H * (0.3 + 0.08 * r()), th: th === null ? -1 : th + order * 0.12 + r() * 0.03,
        lean0: (lean + (r() - 0.5) * 0.3) * mirror, stretch: 0.94 + 0.14 * r(), seed: r(), tilt: (r() - 0.5) * 0.13, bend: (r() - 0.5) * 0.06,
        gain: 0.9 + 0.2 * r(), back: (r() * 2 - 1) * 0.8, lean: 0, vel: 0, gut: 0, k: 0,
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
      return { x, z, half: 0.02, tray: c.foot - c.len, single: true, seed, born: -1, beside, candles: [c] };
    }
    const G = GROUPS[group];
    const dir = r() < 0.5 ? 1 : -1;
    const drop = beside ? 0 : r() * 0.3; // a stand is the photograph's, less a few
    for (const [u, v, h] of G.fl) {
      if (G.fl.length > 2 && r() < drop) continue;
      const dx = (u - G.uc) * FRAME_M * FRAME_AR * mirror;
      const order = (dir * dx) / Math.max(1e-6, 2 * G.half) + 0.5;
      const c = one(dx, 0, Math.min(2.1, Math.max(0.5, h / 0.0117)), order);
      // the taper's height over the sand: the photograph's own spread of heights, kept under the eye
      c.len = Math.min(TOP - TRAY - c.H * 1.1, 0.09 + (V_LOW - v) * FRAME_M * 0.92 + 0.03 * r());
      c.foot = TRAY + c.len;
      candles.push(c);
    }
    candles.sort((a, b) => b.foot - a.foot);
    return { x, z, half: G.half, tray: TRAY, single: false, seed, born: -1, beside, candles };
  }

  /** Set the stands down the nave. Deterministic for the page's boxes. */
  function build() {
    const R = rng(7346);
    const out: Stand[] = [];
    const xs = Math.min(1.25, Math.max(0.5, track.width / 2 / (0.69 * vh))); // a narrower window, a narrower nave
    const z0 = zCam(track.top + (S_KINDLE[0] - 1) * vh) + Z_NEAR[1] + 0.2;
    const z1 = zCam(ext.bottom) + Z_FAR[0];
    const free = (x: number, z: number, half: number) => !out.some((s) => Math.abs(s.z - z) < 1.7 && Math.abs(s.x - x) < s.half + half + 0.55);
    // when it kindles: the farthest first, then down the nave to the viewer; past the far dark, already lit
    const kindle = (z: number) => (z > Z_FAR[1] + TRAVEL ? null : 0.7 * (1 - clamp01((z - 2) / (Z_FAR[0] - 2))));
    const cluster = (x: number, z: number, groups: number[], mirror: number, beside = false): boolean => {
      const gs = mirror < 0 ? [...groups].reverse() : groups;
      const widths = gs.map((g) => 2 * GROUPS[g].half + 0.12);
      const total = widths.reduce((a, b) => a + b, 0) + (gs.length - 1) * 0.16;
      if (!beside && !free(x, z, total / 2)) return false;
      let at = x - total / 2;
      gs.forEach((g, i) => {
        out.push(makeStand(rng(Math.floor(R() * 1e9)), at + widths[i] / 2, z + (beside ? 0 : (R() - 0.5) * 0.3), g, mirror, beside ? null : kindle(z), beside));
        at += widths[i] + 0.16;
      });
      return true;
    };

    // beside DSC_7346: its own stands at its own scale when it fills the window, carried on to its right
    if (photo && W >= 960) {
      const S = photo.bottom - photo.top;
      const zr = (F * FRAME_M) / S;
      const z = zCam(photo.top) + zr;
      const m = zr / F; // metres per css px there
      let at = photo.right + marginX(FLAME_H * S * 1.3) + 16;
      for (const [g, mir] of [[1, -1], [2, 1], [0, 1]] as [number, number][]) {
        const w = (2 * GROUPS[g].half + 0.12) / m;
        if (at + w > W - 8) break;
        out.push(makeStand(rng(Math.floor(R() * 1e9)), (at + w / 2 - cx) * m, z + (g === 2 ? 0.25 : 0), g, mir, kindle(z), true));
        at += w + 0.2 / m;
      }
    }
    // the nave: bays down the floor, each with a stand on one side or two, set in the ranks either side of the aisle
    const lanes = { l2: -3.0, l1: -1.3, r1: 1.22, r2: 2.85 };
    const total = VARIANTS.reduce((a, v) => a + v.weight, 0);
    const pick = () => {
      let p = R() * total;
      for (const v of VARIANTS) {
        p -= v.weight;
        if (p <= 0) return v.groups;
      }
      return VARIANTS[0].groups;
    };
    let side = R() < 0.5 ? 1 : -1;
    let sinceSingle = 4;
    for (let z = z0; z < z1; z += 2.6 + 1.8 * R()) {
      const p = R();
      const inner = side > 0 ? lanes.r1 : lanes.l1;
      const outerSame = side > 0 ? lanes.r2 : lanes.l2;
      const outerFar = side > 0 ? lanes.l2 : lanes.r2;
      const innerFar = side > 0 ? lanes.l1 : lanes.r1;
      const jx = () => (R() - 0.5) * 0.45;
      const place = (lane: number, dz: number) => {
        for (let tries = 0; tries < 4; tries++) if (cluster((lane + jx()) * xs, z + dz + (R() - 0.5) * 0.8, pick(), R() < 0.5 ? 1 : -1)) return;
      };
      if (p < 0.15) place(inner, 0);
      else if (p < 0.4) {
        place(inner, 0);
        place(outerFar, 0.5 + R());
      } else if (p < 0.85) {
        place(inner, 0);
        place(innerFar, 0.9 + 1.1 * R());
      } else {
        place(outerSame, 0);
        place(innerFar, 0.8 + R());
      }
      side = -side;
      // now and then a single tall taper on its own stem, between the ranks
      if (++sinceSingle > 3 && R() < 0.4) {
        const x = (R() < 0.5 ? -1 : 1) * (1.95 + 0.3 * R()) * xs;
        const zz = z + 1.4 + R();
        if (free(x, zz, 0.3)) {
          out.push(makeStand(rng(Math.floor(R() * 1e9)), x, zz, null, 1, kindle(zz)));
          sinceSingle = 0;
        }
      }
    }
    stands = [...out, ...clicked].sort((a, b) => b.z - a.z);
  }

  function layout(force = false) {
    size();
    const hr = host.getBoundingClientRect();
    hostTop = hr.top + window.scrollY;
    ext = o.extent?.() ?? { top: hostTop, bottom: hostTop + hr.height };
    track = o.passage();
    rects = o.clear();
    photo = o.candlesPhoto?.() ?? null;
    dome = o.domePhoto?.() ?? null;
    F = FOCAL * vh;
    yH = HOR * vh;
    cx = track.left + track.width / 2;
    const sig = [W, vh, Math.round(ext.top), Math.round(ext.bottom), Math.round(track.top), Math.round(track.height), Math.round(track.left), Math.round(track.width), ...rects.flatMap((r) => [r.left, r.top, r.right, r.bottom].map(Math.round))].join(',');
    if (force || sig !== signature) {
      signature = sig;
      build();
    }
    request();
  }

  // ---- the pointer
  const ptr = { x: -1, y: -1, px: -1, py: -1, has: false, vx: 0, vy: 0 };
  let texts: CandleRect[] = [];
  let titleBox: CandleRect | null = null;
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
    const s = (scrollY + vh - track.top) / vh;
    if (s < S_KINDLE[0] + 0.1 || scrollY + vh > ext.bottom - 0.25 * vh) return; // not before the candles, nor as they go
    if (!onGround(e.clientX, e.clientY, 10)) return;
    // the place on the floor under the pointer; above the horizon, the far end of the nave
    const zr = e.clientY > yH + 6 ? Math.max(2.25, Math.min(Z_FAR[0] - 3, (F * EYE) / (e.clientY - yH))) : Z_FAR[0] - 3;
    const st = makeStand(rng(Math.floor(e.clientX * 31 + (e.clientY + scrollY) * 17 + clicked.length * 101)), ((e.clientX - cx) * zr) / F, zCam(scrollY) + zr, null, 1, null);
    // its flame must stand on the ground too, clear of a photograph and of text
    const c = st.candles[0];
    const k = F / (st.z - zCam(scrollY));
    const fy = yH + (EYE - c.foot) * k;
    if (!onGround(e.clientX, fy - 0.6 * c.H * k, 26 + c.H * k) || !onGround(e.clientX, fy + c.len * k, 26)) return;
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
    const fade = 1 - smooth(ext.bottom - 0.5 * vh, ext.bottom, scrollY + vh);
    onScreen = ext.bottom > scrollY && ext.top < scrollY + vh && fade > 0.001 && !document.hidden;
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

    const s = (scrollY + vh - track.top) / vh;
    const zc = zCam(scrollY);
    const kappa = clamp01((s - S_KINDLE[0]) / (S_KINDLE[1] - S_KINDLE[0]));
    if (!o.fixed) {
      const tr = `translate3d(0,${(scrollY - hostTop).toFixed(2)}px,0)`;
      canvas.style.transform = tr;
      flameCanvas.style.transform = tr;
    }

    // the photographs near the window, in window px; the text on the ground; the title's box while it shows
    const near: CandleRect[] = [];
    for (const rc of rects) {
      const top = rc.top - scrollY;
      const bottom = rc.bottom - scrollY;
      if (bottom > -0.6 * vh && top < 1.6 * vh) near.push({ left: rc.left, right: rc.right, top, bottom });
    }
    texts = o.text?.() ?? [];
    const tk = o.title ? titleK(s) : 0;
    titleBox = null;
    if (o.title && tk > 0.002) {
      const b = o.title.getBoundingClientRect();
      if (b.width > 0) titleBox = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    }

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
    const W2 = 6.2832 * 1.25;
    const bandBottom = bandTop + bandH;
    for (const st of stands) {
      const zr = st.z - zc;
      if (zr < Z_NEAR[0] || zr > Z_FAR[1]) continue;
      const k = F / zr;
      const sx = cx + st.x * k;
      const Hpx = FLAME_H * FRAME_M * k;
      const halfPx = (st.half + 0.06) * k;
      if (sx + halfPx + 2 * Hpx < -30 || sx - halfPx - 2 * Hpx > W + 30) continue;
      const trayY = yH + (EYE - st.tray) * k;
      const trayRy = st.single ? 0 : Math.max(0.6, (halfPx * (EYE - st.tray)) / zr);
      const floorY = yH + EYE * k;
      let age = 0;
      let burn = 0;
      if (st.born >= 0) {
        age = Math.max(0, t - st.born);
        const c = st.candles[0];
        burn = Math.min(c.len - 0.07, age * 0.012 * c.H); // it shortens: a flame's height in about 80 s
      }
      const topY = yH + (EYE - (st.candles[0].foot - burn) - 1.3 * st.candles[0].H) * k;
      const l = sx - halfPx - 0.6 * Hpx;
      const r = sx + halfPx + 0.6 * Hpx;
      // clear of the photographs (dimming ahead of one coming up or going), of text, of the band's foot
      let vis = smooth(Z_NEAR[0], Z_NEAR[1], zr) * (1 - smooth(Z_FAR[0], Z_FAR[1], zr));
      const mx = marginX(Hpx);
      const foot = Math.min(floorY, vh);
      for (const rc of near) {
        if (r + mx < rc.left || l - mx > rc.right) continue;
        vis *= smooth(MARGIN_Y - 6, MARGIN_Y + 0.22 * vh, Math.max(rc.top - foot, topY - rc.bottom));
        if (vis <= 0) break;
      }
      for (const rc of texts) vis *= clearOf(rc, l, r, topY, trayY + trayRy, 10, 46);
      if (titleBox) vis *= 1 - (1 - clearOf(titleBox, l, r, topY, trayY + trayRy, Hpx < 5 ? 2 : 40, Hpx < 5 ? 12 : 70)) * smooth(0, 0.25, tk);
      vis *= smooth(bandBottom - 1, bandBottom - 0.03 * vh, trayY + trayRy + 2);
      if (vis <= 0.002) continue;
      // each flame's kindling, and the stand's light
      let sum = 0;
      for (const c of st.candles) {
        c.k = st.born >= 0 ? (isStill ? 1 : clamp01(age / 1.1)) : c.th < 0 ? 1 : smooth(c.th, c.th + 0.07, kappa);
        sum += c.k;
      }
      const n = st.candles.length;
      const avg = sum / n;
      if (avg <= 0.0005) continue;
      const far = clamp01((zr - 3) / 24);
      const gainD = 1 - 0.36 * far;
      const many = 0.5 + 0.5 * Math.min(1, n / 8);
      const flick = animate || pinT !== null ? 1 + 0.035 * Math.sin(t * 1.7 + st.seed * 40) + 0.025 * Math.sin(t * 2.9 + st.seed * 17) : 1;
      const light = avg * many * gainD * flick;
      nStands++;
      // the stem, on the ground canvas
      const stemW = Math.max(0.5, (st.single ? 0.022 : 0.034) * k);
      stems.put(sx, trayY, Hpx, light, 1, avg, 0, 1, floorY - trayY, stemW, st.seed, 3, vis, 0, 0, 0);
      if (!st.single) lights.put(sx, trayY, halfPx, light, 1, avg, 0, 1, trayRy, 0, st.seed, 2, vis, 0, 0, 0);
      for (const c of st.candles) {
        const x = sx + c.dx * k;
        const y = yH + (EYE - c.foot + burn) * k;
        // it stands in the sand a little behind or in front of the tray's middle
        const across = st.single ? 0 : Math.sqrt(Math.max(0, 1 - ((c.dx * k) / halfPx) ** 2));
        const L = Math.max(4, (c.len - burn) * k + c.back * across * trayRy);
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
        const stretch = c.stretch * (1 - 0.18 * c.gut) * (1 + Math.min(0.25, Math.abs(c.lean - c.lean0) * 0.12));
        const gain = c.gain * gainD;
        lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 1, vis, c.tilt, c.bend, c.gut);
        if (c.k > 0.004) {
          lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 0, vis, c.tilt, c.bend, c.gut);
          flames++;
          if (c.k > 0.5 && x > 0 && x < W) lit++;
        }
      }
      // its light: in the air round it, on the floor where it stands, and its reflection down the floor
      const I = light * vis;
      const midY = yH + (EYE - st.tray - 0.2) * k;
      glow(sx, midY, halfPx + 11 * Hpx, 11 * Hpx, I * (st.single ? 0.45 : 0.8), 0);
      const pool = (st.single ? 0.9 : 1.5 + st.half) * k;
      glow(sx, floorY, pool, Math.min(pool, Math.max(2, (pool * EYE) / zr)), I * (st.single ? 0.36 : 0.72), 1);
      glow(sx, yH + (EYE + st.tray + 0.25) * k, Math.max(2.5, halfPx * 0.9), 0.62 * k, I * (st.single ? 0.3 : 0.46), 2);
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
    gl!.uniform3fv(backP.u.cFloor, CANDLE.stone);
    gl!.uniform3fv(backP.u.cFloorHot, CANDLE.stoneLit);
    const flat = new Float32Array(32);
    const nr = Math.min(8, near.length);
    for (let i = 0; i < nr; i++) flat.set([near[i].left, near[i].top, near[i].right, near[i].bottom], i * 4);
    gl!.uniform4fv(backP.u.uRect, flat);
    gl!.uniform1i(backP.u.uRects, nr);
    gl!.uniform2f(backP.u.uClear, 12, 230);
    // the dome's light: once three quarters of the photograph have left; then it narrows to the floor's vanishing point
    {
      let on = smooth(0.72, 0.9, s);
      if (dome) {
        const share = (Math.min(dome.bottom, scrollY + vh) - Math.max(dome.top, scrollY)) / Math.max(1, dome.bottom - dome.top);
        on = 1 - smooth(0.1, 0.25, share);
      }
      const nrw = smooth(S_RING[0], S_RING[1], s);
      const R0 = Math.min(0.31 * vh, 0.27 * track.width);
      const cy = 0.55 * vh + (yH - 0.55 * vh) * smooth(0.25, 1, nrw);
      const R = R0 * (1 - 0.992 * nrw);
      gl!.uniform4f(backP.u.uRing, cx, cy, R, nrw < 0.999 && s > 0 ? on : 0);
      gl!.uniform3f(backP.u.uRingK, 1 - smooth(0.62, 0.93, nrw), 1 - smooth(0.9, 1, nrw), 1 - smooth(0.4, 0.85, nrw));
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
    drawn = { stands: nStands, flames, lit, ms: performance.now() - started };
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
      s: (window.scrollY + vh - track.top) / vh,
      titleK: titleK((window.scrollY + vh - track.top) / vh),
      metres: zCam(window.scrollY),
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
