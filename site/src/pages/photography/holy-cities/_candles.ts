// The candles of the Church of the Holy Sepulchre: one scene, painted twice in the room as a picture in the page.
//
//   import { mountCandles } from './_candles';
//   const candles = mountCandles(box, {
//     kind: 'opening' | 'ending',     // the nave that opens Jerusalem, or the calmer one the room ends on
//     height: () => px,               // optional: the picture's height (default: the window's, times ENDING_SCREENS for the ending)
//     text: () => [rect, ...],        // WINDOW px: text standing on the picture (the title, the link); no flame comes near
//     shade: () => [rect, ...],       // optional, WINDOW px: boxes with no light behind them (default: text)
//     litFrom: () => y,               // optional, document px: the candles are lit only once the page is scrolled this far (the
//                                     // ending: where the room's ground has become black); leaving upward, they go out
//     title: el,                      // optional: the picture's title (shown while the picture is on screen, through _titles.ts)
//     reducedMotion: boolean,         // optional; default the media query
//     feedGovernor: boolean,          // optional; true where no room loop reports frames to the governor (the lab page)
//   });
//   candles.relayout();  // the page's boxes moved: read them again
//   candles.info();      // numbers for checks
//   candles.destroy();
//
// The picture is painted in `box`, an element in the page's column: the opening LEAD_SCREENS down its box (so the room's
// first frame is the opener alone), a window high and the window's whole width, under the rail too (full bleed: its
// canvases reach out of the column to the window's left edge; the rail's lines stand on it, and no light is behind
// them); the ending at the top of its box, ENDING_SCREENS high and as wide as the box. Each moves with the page as a
// photograph does: the scroll only moves the page. Nothing in it is driven by the scroll: no drift, no zoom, no kindling by position. Its canvases are
// transparent where it is dark, so it has no edge on any ground; at its top, foot and sides the light falls off to
// nothing before the picture ends.
//
// The scene is the nave of a dark church at eye level, seen only by its candles. The horizon is half way down the
// picture. Stands of tapers in ranks down the floor, none nearer than 3.3 m (Jack, October 5, 2026: he liked the ending's camera, pulled back from the candles), to small sharp points under the horizon; and the
// church they light: a worn stone floor, two rows of columns (the plinth, base and plain shaft at the left edge of
// DSC_7346) with the arches they carry, each lit by the stands near its foot, the light falling off up the stone into
// the dark. One world, in metres (the lists SET_OPEN, SET_END and what follows them in build()). The ending is the
// same nave from the same place with fewer stands: smaller flames, a dimmer church, the link to the next room in the
// dark above them. (SET, the October 4 opening with a stand at each side near enough to show its pixels, is kept.)
//
// On arrival (a fifth of a window of the picture in view, from above or below) the candles kindle by themselves, nearest
// first, in KINDLE_S seconds of the clock, and always finish. The ending's kindle once the page has reached `litFrom`
// and go out (OUT_S) if the page goes back up past it by an eighth of a screen.
//
// Two canvases, because flames want pixels and soft light does not: the ground (the church, the air, the stems) is
// the picture at RENDER_PX at most; the flames, tapers and trays are drawn on a second, transparent canvas that covers
// only the band they can stand in (from just above the horizon to the picture's foot), at RENDER_PX at most again.
//
// What is sampled and what is drawn: _candles-data.ts. Each stand repeats one of the three stands of DSC_7346, the
// flames at their places across it and their tapers at their heights; colours from the same frame. Where the stands
// and columns are set, the floor, the arches, and all motion are drawn, not measured.
//
// The pointer: flames within reach lean with its movement as from a draught and settle (a damped spring per flame).
// A click on open floor lights a candle on its own iron stem standing there, at that depth and sized for it: the
// pointer's ray must meet the floor (below the horizon, 3 to 19 m off) before any column, clear of the plinths and of
// the stands, and the whole candle must be in sight (blocked()); a click anywhere else does nothing. It kindles over a
// second, burns for the visit, slowly shortens, and lights the stone round it. Not stored. Nothing answers on text.
// CANDLE_CLICK = false takes the click away.
//
// Budget: idle while the picture is off screen (an IntersectionObserver); the room's governor
// (components/room/governor.ts) lowers the scale, then the rate, then at tier 4 draws the still frame that reduced
// motion gets: the candles lit, the clock stopped, the pointer unanswered. A phone draws thirty frames a second.
//
// In the black round the Holy Sepulchre's photographs below the opening, small candles hang at different depths:
// _candles-lights.ts (FLOAT_LIGHTS there turns them off or thins them).
//
// Before October 5, 2026 the opening was a 4.5-screen passage driven by the scroll (the dome's ring narrowing, a
// drift down the nave, kindling by position) and the nave went on behind the Holy Sepulchre's photographs. Jack found the zoom pointless and the candles beside the photographs a distraction from them.
// The ring's shader is still in _candles-glsl.ts, off.
//
// Debug: ?t=12.5 pins the clock (seconds; the candles lit); ?candles=still draws the reduced-motion frame;
// ?tier=0..4 (the governor's).

import { governor } from '../../../components/room/governor';
import { CANDLE, FLAMES, FLAME_H, FRAME_AR } from './_candles-data';
import { BACK_FS, BACK_VS, CANDLE_FS, CANDLE_VS, GLOW_FS, GLOW_VS } from './_candles-glsl';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';
import { mountFloatLights, type FloatHandle } from './_candles-lights';
import { COPING_AT, mountCandleGround, type Overlay } from './_candles-ground';
import { ledgesBetween } from './_candles-wall';

export const CANDLE_CLICK = true;
/** The opening's track, in screens (the room sizes the `lights` slot with it): LEAD_SCREENS of black, the picture, a
 *  window high, then half a screen of black to the candles photograph. */
export const PASSAGE_SCREENS = 2.15;
/** Where the opening's picture starts in its track, in screens: low enough that the room's first frame (the opener
 *  photograph and its caption) shows nothing of the scene or its title (Jack found it busy, October 5, 2026). */
export const LEAD_SCREENS = 0.65;
/** The ending's picture, in screens. */
export const ENDING_SCREENS = 0.85;
const RENDER_PX = 2.5e6;
const KINDLE_S = 1.5;
/** The opening's title shows once the picture's top is this far down the window, or higher (css px). */
const TITLE_FROM = 200;
const OUT_S = 0.7;

// the nave (metres; the picture's height is the unit of the lens)
const FOCAL = 1.05;
const EYE = 1.5;
const Z_NEAR = 0.6;
const Z_FAR: [number, number] = [24, 29];
const FRAME_M = 3.9; // DSC_7346's height in metres at its stands: its fullest stand is then 0.35 m across, a flame 8 cm
const TRAY = 0.85; // the sand, above the floor
const TOP = 1.3; // no flame's tip stands higher: under the eye, so under the horizon
// the church: two rows of columns, the left's x and first z, the right's, the bay (shader: _candles-glsl.ts)
const ROWS = { xl: -3.9, xr: 2.3, zl: 5.0, zr: 5.4, bay: 3.2, n: 8 };
const LIGHTS = 32;
// a column's lower parts (as the shader draws them): the plinth's half width and height, the base's radius
const COLUMN = { plh: 0.47, hpl: 0.72, rbs: 0.43 };
// The stands down the nave, nearest first: metres from the aisle's middle, metres from the viewer, which of the
// photograph's stands (null: one tall taper on its own stem). The opening's two nearest of all, one at each side of
// the column, are set in build() from the picture's own width.
type Placed = readonly [number, number, number[] | null];
const SET: readonly Placed[] = [
  [-1.25, 2.15, [1]],
  [0.72, 1.85, [0]],
  [1.5, 3.15, [2]],
  [-2.3, 3.4, [1, 2]],
  [-3.15, 4.15, [2]], // at the foot of the first column on the left
  [1.5, 4.9, [1, 2]], // and on the right
  [-1.05, 5.9, [2]],
  [0.95, 6.7, [0, 1]],
  [-3.0, 7.7, [1]],
  [1.55, 8.1, [2]],
  [-0.9, 9.3, null],
  [1.1, 10.0, [1]],
  [-3.0, 10.9, [2]],
  [1.55, 11.4, [1, 2]],
];
// The opening's, since Jack's third review (October 5, 2026: pulled back, no candle close by): the
// ending's camera, none nearer than 3.3 m, but more of them and wider, so the full width of the window is filled.
const SET_OPEN: readonly Placed[] = [
  [-2.3, 3.4, [1, 2]],
  [1.45, 3.55, [2]],
  [-3.55, 4.3, [2]], // at the foot of the first column on the left
  [2.75, 4.7, [1, 2]], // and beyond the first on the right
  [-0.85, 4.95, [1]],
  [0.65, 5.7, [0, 1]],
  [-5.2, 5.6, [1, 2]], // in the aisle beyond the left row
  [-2.75, 6.5, [1]],
  [1.65, 6.95, [2]],
  [3.4, 7.6, [1]],
  [-1.3, 7.75, [2]],
  [-4.9, 8.4, [2]],
  [0.35, 8.7, null],
  [-3.0, 9.4, [1, 2]],
  [1.45, 10.0, [1]],
  [-0.65, 10.8, [2]],
  [2.25, 11.4, [1, 2]],
  [-2.05, 12.1, [1]],
];
// The ending's: fewer, none near, most of them to the right of the link.
const SET_END: readonly Placed[] = [
  [1.35, 4.2, [2]],
  [-2.9, 5.6, [1]],
  [0.55, 6.6, [1, 2]],
  [2.0, 8.4, [1]],
  [-0.7, 9.6, null],
  [-3.0, 10.9, [2]],
  [1.2, 11.8, [0, 1]],
];

interface Look {
  bleed: boolean; // the picture spans the window's width (under the rail too), else its box's
  lead: number; // where it starts in its box, in screens
  hor: number; // the horizon, down the picture
  gain: number; // the stone's light
  near: boolean; // a stand at each side of the column
  set: readonly Placed[];
  farStep: number; // metres between the far stands, at least
  fade: [number, number, number]; // the light falls off over this share of the picture at its top, its foot, its sides
}
const LOOKS: Record<'opening' | 'ending', Look> = {
  opening: { bleed: true, lead: LEAD_SCREENS, hor: 0.5, gain: 0.62, near: false, set: SET_OPEN, farStep: 1.15, fade: [0.1, 0.17, 0] },
  ending: { bleed: false, lead: 0, hor: 0.5, gain: 0.42, near: false, set: SET_END, farStep: 2.6, fade: [0.12, 0.2, 0.06] },
};

export interface CandleRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface CandlesOptions {
  kind?: 'opening' | 'ending';
  height?: () => number;
  text?: () => CandleRect[];
  /** WINDOW px: boxes with no light behind them (default: `text`). The opening's title is not among them: its words
   *  stand straight on the scene (Jack asked for the dark backing to go, October 5, 2026). */
  shade?: () => CandleRect[];
  litFrom?: () => number;
  title?: HTMLElement | null;
  reducedMotion?: boolean;
  feedGovernor?: boolean;
}
export interface CandlesHandle {
  relayout(): void;
  /** the stands lit this frame: their foot on the floor (window x, document y) and their light (for the ground below the picture) */
  emitters?(): readonly { x: number; yDoc: number; I: number; z: number }[];
  /** the picture's place: its top (document px), height, and the fall-off at its top and foot (css px) */
  geometry?(): { top: number; height: number; fadeTop: number; fadeFoot: number };
  info(): Record<string, unknown>;
  destroy(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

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
  v: number; // and how clear it stands of text and of the picture's edges, 0..1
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
  /** Draw n candle instances into a box W x H css px whose top is `top` in the picture (pic: the picture's size; edge: its fall-off, css px). */
  const drawCandles = (data: Float32Array, n: number, W: number, H: number, top: number, px: number, t: number, pic: [number, number], edge: [number, number, number]) => {
    if (!n) return;
    gl.useProgram(candleP.p);
    gl.uniform2f(candleP.u.uRes, W, H);
    gl.uniform1f(candleP.u.uTop, top);
    gl.uniform1f(candleP.u.uPx, px);
    gl.uniform1f(candleP.u.uTime, t);
    gl.uniform1f(candleP.u.uFade, 1);
    gl.uniform2f(candleP.u.uPic, pic[0], pic[1]);
    gl.uniform3f(candleP.u.uEdge, edge[0], edge[1], edge[2]);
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
 * The scene in the room (_light.ts mounts it): the opening picture in the `lights` slot at the head of #jerusalem,
 * under its title, and the ending's in the `ending` slot, round the link to the next room, lit once the room's
 * ground is black (the #ending section's top at the window's top). Behind the Holy Sepulchre's photographs there is
 * nothing of it: the room's black ground.
 */
/** An element's box in document px from its offsets: where it rests, whatever transform it is under. */
function restingBox(el: HTMLElement): CandleRect {
  let top = 0;
  let left = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    top += e.offsetTop;
    left += e.offsetLeft;
  }
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

export function candleGround(ctx: LightContext): LightHandle {
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="lights"]');
  const ending = ctx.room.querySelector<HTMLElement>('[data-hc-ending]');
  const rectOf = (el: Element | null | undefined): CandleRect[] => {
    if (!el) return [];
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : [];
  };
  const handles: CandlesHandle[] = [];
  // The landing (Jack, October 6, 2026: the first screen on the dome photograph's own colours, then a passage to the wall on the scroll): the colours hold to the foot of the first screen or just
  // past the photograph, whichever is lower, then half a screen of passage into the stone and the candles.
  const openerFrame = ctx.room.querySelector<HTMLElement>('section.visit#opener figure[data-photo] .photo__frame');
  const passage = () => {
    const vh = window.innerHeight;
    const foot = openerFrame ? ctx.doc(openerFrame).bottom : 0;
    const t0 = Math.max(foot + 0.05 * vh, vh);
    return { t0, t1: t0 + 0.5 * vh };
  };
  let nave: CandlesHandle | null = null;
  let floats: FloatHandle | null = null;
  if (track) {
    const title = track.querySelector<HTMLElement>('[data-hc-title]');
    // full bleed: the rail's lines stand on the picture too
    // the title is pinned beside the rail's own title while the scene is behind it; flames keep clear of it while it is
    // shown, and no light is cut from behind it (only from behind the rail's lines)
    const shown = () => (title && title.style.visibility !== 'hidden' ? rectOf(title) : []);
    const h = mountCandles(track, { kind: 'opening', title, text: () => [...shown(), ...ctx.railText()], shade: ctx.railText });
    handles.push(h);
    nave = h;
    (window as unknown as { __candles: CandlesHandle }).__candles = h;
    // the lamps hanging in the dark and the trays on the wall's ledges, from under the opener to the section's last
    // photograph; over the nave's picture only lamps, high in its vault and clear of its title and its stands
    const hs = ctx.section('holy-sepulchre');
    if (hs) {
      const desk = window.matchMedia('(min-width: 960px)');
      const pic = () => {
        const top = ctx.doc(track).top + Math.round(LEAD_SCREENS * window.innerHeight);
        return { top, coping: top + COPING_AT * window.innerHeight };
      };
      const f = mountFloatLights({
        host: track,
        // (the lamps come in during the passage out of the landing's colours, never on the first screen)
        region: () => {
          const t = passage().t0 + 0.3 * window.innerHeight;
          const ph = ctx.photos('holy-sepulchre');
          return { top: t, bottom: ph.length ? Math.max(...ph.map((p) => p.bottom)) : ctx.doc(hs).bottom };
        },
        avoid: () => {
          const p = pic();
          const vh = window.innerHeight;
          const tl = track.getBoundingClientRect().left;
          return [
            { left: -1e5, right: tl + 780, top: p.top - 40, bottom: p.top + 0.56 * vh }, // the scene's title
            { left: -1e5, right: 1e5, top: p.top + 0.36 * vh, bottom: p.coping + 50 }, // its stands and floor
          ];
        },
        ledges: (top, bottom) => {
          const p = pic();
          const pa = passage();
          return ledgesBetween(top, bottom).filter((y) => (y < p.top - 60 || y > p.coping + 80) && y > pa.t0 + 0.42 * window.innerHeight);
        },
        clickable: (_x, yDoc) => {
          const p = pic();
          return yDoc < p.top || yDoc > p.coping;
        },
        // (where the photographs rest: their boxes without the room's arrival transform, which holds a photograph
        // 28 px low until it is in view)
        photos: () => [...ctx.room.querySelectorAll<HTMLElement>('section.visit:is(#opener, #holy-sepulchre) figure[data-photo] .photo__frame')].map(restingBox),
        railText: ctx.railText,
        railRight: () => (desk.matches ? track.getBoundingClientRect().left : 0),
      });
      handles.push({ relayout: f.relayout, destroy: f.destroy, info: () => ({ onScreen: false }) });
      floats = f;
      (window as unknown as { __floatLights: typeof f }).__floatLights = f;
    }
  }
  // Jerusalem's ground: the stone behind the photographs, lit by these candles, from the top of the room to the Wall
  const scroll = ctx.room.querySelector<HTMLElement>('.scroll');
  const wall = ctx.section('western-wall');
  if (scroll && track) {
    let fadeAt = { from: 1e9, to: 1e9 };
    // it hands over to the Wall's stone (which the room brings in under the Holy Sepulchre's last row, Jack's October 5
    // review) over the last row's foot, and is gone just past it, before the rail's inks turn dark for the Wall (they
    // turn as the room's own ground does; a dark band left over them read 1.3:1)
    const readFade = () => {
      const ph = ctx.photos('holy-sepulchre');
      const gap = wall?.previousElementSibling as HTMLElement | null;
      const end = ph.length ? Math.max(...ph.map((p) => p.bottom)) : gap ? ctx.doc(gap).top : 1e9;
      fadeAt = { from: end - 0.2 * window.innerHeight, to: end + 0.03 * window.innerHeight };
    };
    readFade();
    let overlayAt: Overlay[] = [];
    const readOverlays = () => {
      const vh = window.innerHeight;
      const top = (id: string) => { const e = ctx.section(id); return e ? ctx.doc(e).top : NaN; };
      const bottom = (id: string) => { const e = ctx.section(id); return e ? ctx.doc(e).bottom : NaN; };
      const out: typeof overlayAt = [];
      const w0 = top('western-wall');
      const w1 = bottom('old-city');
      if (Number.isFinite(w0) && Number.isFinite(w1)) out.push({ mode: 1, from: w0 - 0.2 * vh, full: w0 + 0.15 * vh, end: w1 - 0.6 * vh, to: w1 });
      const r0 = top('palm-sunday');
      const r1 = top('april-21');
      if (Number.isFinite(r0) && Number.isFinite(r1)) out.push({ mode: 2, from: r0 - 0.15 * vh, full: r0 + 0.25 * vh, end: r1 - 0.4 * vh, to: r1 });
      // Florence: from its first row (under the Duomo's scene, which is its own picture) to the foot of its street
      const fp = ctx.photos('florence');
      const f0 = fp.length ? Math.min(...fp.map((p) => p.top)) : NaN;
      const f1 = bottom('florence-street');
      // (its foot: the room's inks turn for Elsewhere when the gap's top is 0.37 of a window below the window's top,
      // measured October 7, 2026; the light leaves the marble there, _candles-ground-glsl.ts AIR_FS)
      if (Number.isFinite(f0) && Number.isFinite(f1)) out.push({ mode: 3, from: f0 - 0.12 * vh, full: f0 + 0.1 * vh, end: f1 + 0.05 * vh, to: f1 + 0.25 * vh, dusk: f1 - 0.37 * vh });
      // Elsewhere: the Sagrada Família's floor under the Barcelona rows (the second and third), fading out before the ending
      const el = ctx.section('elsewhere');
      const rows = el ? [...el.querySelectorAll<HTMLElement>(':scope > .row')] : [];
      if (rows.length >= 2) {
        const b0 = ctx.doc(rows[1]).top;
        const e1 = bottom('elsewhere');
        out.push({ mode: 4, from: b0 - 0.25 * vh, full: b0 - 0.02 * vh, end: e1 - 0.06 * vh, to: e1 + 0.22 * vh });
      }
      overlayAt = out;
    };
    readOverlays();
    const g = mountCandleGround({
      room: ctx.room,
      scroll,
      photos: () => [...ctx.room.querySelectorAll<HTMLElement>('section.visit:is(#opener, #holy-sepulchre, #western-wall, #old-city, #palm-sunday, #st-peters-dome, #florence, #florence-street, #elsewhere) figure[data-photo] .photo__frame')],
      floats,
      nave,
      fade: () => fadeAt,
      opener: openerFrame ? { frame: openerFrame, id: openerFrame.closest<HTMLElement>('figure[data-photo]')?.dataset.photo ?? '' } : null,
      passage,
      // the daylight grounds (Jack's option A, October 6, 2026): the Wall's plaza air over the Wall's and the Old City's
      // stone; the colonnade's shadows on St Peter's Square from Palm Sunday's first row until the label of 21 April,
      // the day nothing is drawn for
      overlays: () => overlayAt,
      florenceHost: () => ctx.room.querySelector<HTMLElement>('[data-duomo-marble]'),
      // the coping closes the nave's picture: its canvases end at the coping's top
      onCoping: (y) => {
        for (const c of track.querySelectorAll<HTMLCanvasElement>(':scope > canvas')) {
          const r = c.getBoundingClientRect();
          const cut = Math.max(0, r.bottom + window.scrollY - y);
          c.style.clipPath = cut > 0 ? `inset(0 0 ${cut.toFixed(1)}px 0)` : '';
        }
      },
    });
    handles.push({ relayout: () => { readFade(); readOverlays(); g.relayout(); }, destroy: g.destroy, info: () => ({ ...g.info(), onScreen: g.onScreen() }) });
    (window as unknown as { __hcGround: typeof g }).__hcGround = g;
  }
  if (ending) {
    const link = ending.querySelector('.hc-next');
    const h = mountCandles(ending, {
      kind: 'ending',
      text: () => rectOf(link),
      // lit on arrival, as the opening is: the picture is transparent wherever nothing is lit, and the ground above
      // it is already near black (the room's tinted dark easing to black), so it has no edge there
    });
    handles.push(h);
    (window as unknown as { __candlesEnd: CandlesHandle }).__candlesEnd = h;
  }
  return {
    relayout: () => handles.forEach((h) => h.relayout()),
    destroy: () => handles.forEach((h) => h.destroy()),
    onScreen: () => handles.some((h) => h.info().onScreen === true && h.info().still !== true),
  };
}

export function mountCandles(box: HTMLElement, o: CandlesOptions = {}): CandlesHandle {
  const kind = o.kind ?? 'opening';
  const look = LOOKS[kind];
  const query = new URLSearchParams(location.search);
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const forceStill = (query.get('candles') ?? '').split(',').includes('still');
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();
  // the title's opacity is _titles.ts's: this scene only says whether its picture is on screen
  // The opening's title (Jack, October 5, 2026: level with the room's heading, gone at the first click): pinned at the rail title's height (CSS), shown while the picture is behind it, from its top
  // TITLE_FROM px below the window's top to the horizon coming up under it; a click in the scene puts it away for as
  // long as the scene stays on screen.
  let dismissed = false;
  let picDocTop = 0;
  let titleTo = Infinity; // the page offset past which the scene no longer suits the words
  const said = announce(o.title, { ramp: 220, until: () => (dismissed ? -Infinity : titleTo) });

  const mkCanvas = () => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;';
    return c;
  };
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  const canvas = mkCanvas(); // the ground
  const flameCanvas = mkCanvas(); // the flames' band
  box.prepend(canvas, flameCanvas);
  const opts: WebGLContextAttributes = { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' };
  const gl = canvas.getContext('webgl2', opts);
  const fgl = gl ? flameCanvas.getContext('webgl2', opts) : null;
  if (!gl || !fgl) {
    box.dataset.candles = 'off';
    canvas.remove();
    flameCanvas.remove();
    said.say(1);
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
  let W = 0; // the picture, css px
  let PH = 0;
  let px = 1; // the ground: canvas px per css px
  let fpx = 1; // the flames' band
  let bandTop = 0;
  let bandH = 0;
  let F = 1; // the lens, css px
  let yH = 0; // the horizon, css px down the picture
  let cx = 0; // the vanishing point's x
  let edge: [number, number, number] = [1, 1, 1]; // the light's fall-off at the top, the foot and the sides, css px
  let off = 0; // how far into the window the box starts (full bleed), css px
  let colCx = 0; // the box's middle, picture px
  let lead = 0; // the picture's top in its box, css px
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
  let picDoc = 0; // the picture's top, document px
  let emit: { x: number; yDoc: number; I: number; z: number }[] = [];
  let lastTier = gov.tier;
  let visible = false; // the IntersectionObserver's word
  let onScreen = false;
  // the kindling: 0 dark to 1 lit (the clock's, never the scroll's)
  let kp = 0;
  let arrivedAt = -1; // the opening: when its flames' band first came into the window (performance.now ms)
  let want = 0; // the ending: lit or not

  const still = () => forceStill || o.reducedMotion === true || (o.reducedMotion === undefined && rmQuery.matches) || gov.tier >= 4;

  /** Size the two canvases: the ground the picture, the flames their band; RENDER_PX at most each, less at the governor's lower tiers. */
  function size() {
    const vh = window.innerHeight;
    // full bleed: the canvases reach from the window's left edge (under the rail) to its right, however far into the
    // window the box starts; the vanishing point stays on the box's middle
    const boxW = box.clientWidth || document.documentElement.clientWidth;
    off = look.bleed ? Math.max(0, box.getBoundingClientRect().left) : 0;
    W = look.bleed ? document.documentElement.clientWidth : boxW;
    colCx = off + boxW / 2;
    lead = Math.round(look.lead * vh);
    PH = Math.max(200, Math.round(o.height ? o.height() : kind === 'ending' ? ENDING_SCREENS * vh : vh));
    // (a phone: two canvas pixels to a CSS pixel at most, and thirty frames a second in frame(): the flicker, at less heat)
    const dpr = Math.min(window.devicePixelRatio || 1, lite() ? 2 : 8);
    const tierK = [1, 0.85, 0.7, 0.7, 1][Math.min(4, gov.tier)];
    px = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * PH))) * tierK;
    bandTop = Math.round((look.hor - 0.02) * PH);
    bandH = PH - bandTop;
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
      c.style.top = `${lead + top}px`;
      c.style.left = `${-off}px`;
    };
    set(canvas, W, PH, px, 0);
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

  /** One of the photograph's stands (or a single taper on its own stem), set on the floor. */
  function makeStand(r: () => number, x: number, z: number, group: number | null, mirror: number, th: number | null, tray = TRAY, top = TOP): Stand {
    const seed = r();
    const lean = (r() - 0.5) * 0.7; // a stand's flames lean together, in the air of the place
    const candles: Candle[] = [];
    const base = { born: -1, col: [1e5, 1e5] as [number, number] };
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

  const rowsAt = (): [number, number][] => [[ROWS.xl * xs, ROWS.zl], [ROWS.xr * xs, ROWS.zr]];
  /**
   * Does the line of sight from the eye to (x, y, z) (metres) pass through a column before it gets there? The plinth
   * as its box, the base and the shaft as one cylinder of the base's radius up to above the eye (the shader's
   * columns, _candles-glsl.ts, are inside these).
   */
  function blocked(qx: number, qy: number, qz: number) {
    const dy = qy - EYE;
    const T1 = 0.999;
    for (const [X, z0] of rowsAt())
      for (let i = 0; i < ROWS.n; i++) {
        const cz = z0 + i * ROWS.bay;
        if (cz - 0.8 > qz) break;
        // the plinth (slabs)
        let t0 = 0;
        let t1 = T1;
        const slab = (o: number, d: number, lo: number, hi: number) => {
          if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
          let a = (lo - o) / d;
          let b = (hi - o) / d;
          if (a > b) [a, b] = [b, a];
          t0 = Math.max(t0, a);
          t1 = Math.min(t1, b);
          return t0 <= t1;
        };
        if (slab(0, qx, X - COLUMN.plh, X + COLUMN.plh) && slab(EYE, dy, 0, COLUMN.hpl) && slab(0, qz, cz - COLUMN.plh, cz + COLUMN.plh)) return true;
        // the base and the shaft
        const ox = -X;
        const oz = -cz;
        const a = qx * qx + qz * qz;
        const b = 2 * (ox * qx + oz * qz);
        const c = ox * ox + oz * oz - COLUMN.rbs * COLUMN.rbs;
        const disc = b * b - 4 * a * c;
        if (disc <= 0) continue;
        const sq = Math.sqrt(disc);
        const ta = Math.max(0, (-b - sq) / (2 * a));
        const tb = Math.min(T1, (-b + sq) / (2 * a));
        if (ta > tb) continue;
        const ya = EYE + dy * ta;
        const yb = EYE + dy * tb;
        if (Math.max(ya, yb) >= COLUMN.hpl && Math.min(ya, yb) <= EYE + 0.3) return true;
      }
    return false;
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

  /** Set the stands down the nave. Deterministic for the picture's size. */
  function build() {
    const R = rng(kind === 'ending' ? 7419 : 7346);
    const out: Stand[] = [];
    xs = Math.min(1, Math.max(0.42, W / (1.55 * PH))); // a narrower picture, a narrower nave
    const kindle = (z: number) => 0.74 * Math.pow(clamp01((z - 0.8) / 24), 0.6);
    const cluster = (x: number, z: number, groups: number[] | null, tray = TRAY, top = TOP) => {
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
      for (let i = first; i < out.length; i++) out[i].col = columnBy(out[i].x, out[i].z);
    };
    if (look.near) {
      // the two nearest, one at each side of the column: a taller stand, its flames a hand high
      const wide = W >= 960;
      const zf = wide ? 1.3 : 1.9;
      cluster(((off + 0.075 * (W - off) - cx) * zf) / F, zf, [2], 0.8, 1.22);
      cluster(((0.93 * W - cx) * zf * 0.88) / F, zf * 0.88, [1], 1.02, 1.42);
    }
    for (const [x, z, groups] of look.set) cluster(x * xs, z, groups);
    // farther: fewer, smaller, to the dark
    let side = 1;
    for (let z = 12.6; z < Z_FAR[0] - 1; z += look.farStep + 1.5 * R()) {
      const p = R();
      cluster(side * (p < 0.5 ? 0.85 + 0.5 * R() : 1.6 + 0.5 * R()) * xs, z, p < 0.2 ? null : VARIANTS[Math.floor(R() * 3)].groups);
      side = -side;
    }
    stands = [...out, ...clicked].sort((a, b) => b.z - a.z);
  }

  function layout(force = false) {
    size();
    F = FOCAL * PH;
    yH = look.hor * PH;
    cx = colCx;
    edge = [Math.max(1, look.fade[0] * PH), Math.max(1, look.fade[1] * PH), Math.max(1, look.fade[2] * W)];
    const sig = [W, PH].join(',');
    if (force || sig !== signature) {
      signature = sig;
      build();
    }
    request();
  }

  // ---- the pointer
  const ptr = { x: -1, y: -1, px: -1, py: -1, has: false, vx: 0, vy: 0 };
  let texts: CandleRect[] = []; // picture px
  let pic = { left: 0, top: 0 }; // the picture's place in the window this frame
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    if (!ptr.has) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.has = true; }
    if (visible) request();
  };
  const onLeave = () => { ptr.has = false; };
  /** Is this point of the picture on the dark, inside the light's fall-off and clear of text by `pad`? */
  const onGround = (x: number, y: number, pad: number) => {
    if (x < edge[2] || x > W - edge[2] || y < edge[0] || y > PH - edge[1]) return false;
    for (const rc of texts) if (x > rc.left - pad && x < rc.right + pad && y > rc.top - pad && y < rc.bottom + pad) return false;
    return true;
  };
  /**
   * Light a candle where the pointer is (window px), or say why not. Where the pointer's ray meets the world: only
   * open floor takes a candle (Jack, October 5, 2026: candles clicked onto the pillars and plinths seemed to hang in the air):
   * not above the horizon, not where a column stands in front of the floor, not on a plinth or beside one, not on a
   * stand; the candle then stands at that depth on its own iron stem, and nothing nearer may cover it.
   */
  function place(clientX: number, clientY: number, commit: boolean): string {
    if (!visible || kp < 0.9) return 'not lit yet';
    const r = canvas.getBoundingClientRect();
    const lx = clientX - r.left;
    const ly = clientY - r.top;
    if (lx < 0 || lx > W || ly < 0 || ly > PH) return 'off the picture';
    texts = readTexts(r);
    // (the foot may stand in the upper half of the fall-off at the picture's foot)
    if (!onGround(lx, Math.min(ly, PH - edge[1] - 1), 10) || ly > PH - 0.5 * edge[1]) return 'on text or in the fall-off';
    if (ly < yH + 8) return 'above the floor';
    const zr = (F * EYE) / (ly - yH);
    if (zr < 3 || zr > 19) return 'too near or too far';
    const wx = ((lx - cx) * zr) / F;
    if (blocked(wx, 0.002, zr)) return 'a column in front';
    for (const [X, z0] of rowsAt()) for (let i = 0; i < ROWS.n; i++) if (Math.max(Math.abs(wx - X), Math.abs(zr - z0 - i * ROWS.bay)) < COLUMN.plh + 0.2) return 'on or against a plinth';
    for (const o2 of stands) if (Math.abs(wx - o2.x) < o2.half + 0.2 && Math.abs(zr - o2.z) < 0.35) return 'on a stand';
    const st = makeStand(rng(Math.floor(clientX * 31 + (clientY + window.scrollY) * 17 + clicked.length * 101)), wx, zr, null, 1, null);
    st.col = columnBy(st.x, st.z);
    const c = st.candles[0];
    if (blocked(wx, st.tray, zr) || blocked(wx, c.foot + 1.2 * c.H, zr) || blocked(wx + 0.1, 0.002, zr) || blocked(wx - 0.1, 0.002, zr)) return 'partly behind a column';
    // its flame must stand on the dark too, clear of text and inside the picture's light
    const k = F / zr;
    const fx = cx + wx * k;
    const fy = yH + (EYE - c.foot) * k;
    if (!onGround(fx, fy - 1.3 * c.H * k, 12 + c.H * k)) return 'its flame on text or out of the light';
    if (!commit) return 'ok';
    st.born = clock();
    clicked.push(st);
    if (clicked.length > 120) clicked.shift();
    stands = [...stands.filter((x) => x.born < 0 || clicked.includes(x)), st].sort((a, b) => b.z - a.z);
    request();
    return 'lit';
  }
  const onClick = (e: MouseEvent) => {
    if (!CANDLE_CLICK || e.button !== 0 || e.defaultPrevented) return;
    const t = e.target as Element | null;
    if (t?.closest?.('a, button, summary, input, textarea, select, label, img, picture, video, svg, dialog, [data-no-candle]')) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return;
    // a click in the scene puts its title away (and lights a candle where one may stand)
    if (o.title && visible) {
      const r = canvas.getBoundingClientRect();
      if (e.clientY >= Math.max(0, r.top) && e.clientY <= Math.min(window.innerHeight, r.bottom) && !dismissed) {
        dismissed = true;
        said.say(0);
      }
    }
    lastPlace = place(e.clientX, e.clientY, true);
    request();
  };
  let lastPlace = '';
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('click', onClick);

  /** The text standing on the picture, in picture px. */
  function readTexts(r: DOMRect): CandleRect[] {
    return readBoxes(r, o.text?.() ?? []);
  }
  function readBoxes(r: DOMRect, boxes: CandleRect[]): CandleRect[] {
    return boxes.map((rc) => ({ left: rc.left - r.left, right: rc.right - r.left, top: rc.top - r.top, bottom: rc.bottom - r.top }));
  }

  // ---- the clock and the loop
  const t0 = performance.now();
  const stillClock = 3.7;
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  function request() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  /** 0 where a box is within `inner` of a rectangle, 1 beyond `outer` (px). */
  const clearOf = (rc: CandleRect, l: number, r: number, t: number, b: number, inner: number, outer: number) => smooth(inner, outer, Math.max(l - rc.right, rc.left - r, t - rc.bottom, rc.top - b));

  function frame(now: number) {
    raf = 0;
    const isStill = still();
    const r = canvas.getBoundingClientRect();
    const vhW = window.innerHeight;
    // (the opening kindles while it is still most of a screen away, so a dash down the page never finds its picture
    // dark under the lit wall above it: October 7, 2026)
    if (!o.litFrom && arrivedAt < 0 && visible && r.top < 1.8 * vhW && r.bottom > -0.8 * vhW) arrivedAt = now;
    onScreen = visible && !document.hidden && r.bottom > 0 && r.top < vhW;
    if (!onScreen) {
      last = 0;
      dismissed = false;
      said.say(0);
      return;
    }
    if (o.title) {
      // pinned, its foot this far down the window; shown from the picture's top TITLE_FROM px down the window until the
      // horizon comes within 20 px under it
      const foot = (parseFloat(getComputedStyle(o.title).top) || 0) + o.title.offsetHeight;
      picDocTop = r.top + window.scrollY;
      titleTo = picDocTop + look.hor * PH - foot - 20;
      const k = !dismissed && arrivedAt >= 0 && r.top <= TITLE_FROM && r.top + look.hor * PH - 20 >= foot ? 1 : 0;
      said.say(k);
    }
    pic = { left: r.left, top: r.top };
    picDoc = r.top + window.scrollY;
    const dtMs = last ? now - last : 16.7;
    last = now;
    if (o.feedGovernor && !isStill && pinT === null) gov.frame(dtMs, now);
    if (gov.tier !== lastTier) { lastTier = gov.tier; size(); }
    const animate = !isStill && pinT === null;
    const dt = Math.min(0.05, dtMs / 1000);

    // the kindling, on the clock: the opening's on arrival, the ending's once the room's ground is black
    const instant = isStill || pinT !== null;
    if (o.litFrom) {
      const y = window.scrollY;
      const from = o.litFrom();
      if (y >= from - 2) want = 1;
      else if (y < from - 0.12 * vhW) want = 0;
      kp = instant ? want : want > kp ? Math.min(1, kp + dt / KINDLE_S) : Math.max(0, kp - dt / OUT_S);
    } else {
      // (arrival: a fifth of the window's height of the picture in view, from above or below, so the flames are lit
      // or kindling by the time their band comes into the window)
      if (arrivedAt < 0 && r.top < 0.8 * vhW && r.bottom > 0.2 * vhW) arrivedAt = now;
      kp = arrivedAt < 0 ? 0 : instant ? 1 : clamp01((now - arrivedAt) / (KINDLE_S * 1000));
    }
    const settling = o.litFrom ? kp !== want : arrivedAt >= 0 && kp < 1;
    if (animate || settling) request();
    // tier 3, and a phone: thirty frames a second
    if (animate && (gov.tier === 3 || lite()) && now - lastDraw < 30) return;
    lastDraw = now;
    const t = isStill ? stillClock : clock();
    const started = performance.now();
    if (!o.title) said.say(1);

    texts = readTexts(r);
    // the draught: the pointer's movement since the last frame, in the picture's px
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
    const lx = ptr.x - pic.left;
    const ly = ptr.y - pic.top;
    const draught = animate && ptr.has && speed > 20 && lx > -100 && lx < W + 100 && ly > -100 && ly < PH + 100;
    const litK = smooth(0, 0.35, kp); // a clicked candle goes out with the rest

    stems.n = 0;
    lights.n = 0;
    found = [];
    let gn = 0;
    const glow = (x: number, y: number, rx: number, ry: number, i: number, kind: number) => {
      if (i <= 0.002 || y - ry > PH || y + ry < 0 || x + rx < 0 || x - rx > W) return;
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
      const zr = st.z;
      if (zr < Z_NEAR || zr > Z_FAR[1]) continue;
      const k = F / zr;
      const sx = cx + st.x * k;
      const Hpx = FLAME_H * FRAME_M * k;
      const halfPx = (st.half + 0.06) * k;
      if (sx + halfPx + 2 * Hpx < -30 || sx - halfPx - 2 * Hpx > W + 30) continue;
      let age = 0;
      let burn = 0;
      if (st.born >= 0) {
        age = Math.max(0, t - st.born);
        const c = st.candles[0];
        burn = Math.min(c.len - 0.07, age * 0.012 * c.H); // it shortens: a flame's height in about 80 s
      }
      const trayY = yH + (EYE - st.tray) * k;
      const trayRy = st.single ? 0 : Math.max(0.6, (halfPx * (EYE - st.tray)) / zr);
      const floorY = yH + EYE * k;
      const base = smooth(Z_NEAR, Z_NEAR + 0.12, zr) * (1 - smooth(Z_FAR[0], Z_FAR[1], zr));
      // the tray and stem keep clear of text as one box
      let visS = base;
      if (trayY - trayRy < PH) for (const rc of texts) visS *= clearOf(rc, sx - halfPx, sx + halfPx, trayY - trayRy, Math.min(PH, floorY), 10, 46);
      // each flame: its kindling, and whether it stands clear of text and inside the picture's light
      const n = st.candles.length;
      let sum = 0;
      for (const c of st.candles) {
        const kind = st.born >= 0 ? (isStill ? 1 : clamp01(age / 1.1)) * litK : c.th < 0 ? litK : smooth(c.th, c.th + 0.07, kp);
        const len = Math.max(0.05, c.len - burn);
        const x = sx + c.dx * k;
        const y = yH + (EYE - st.tray - len) * k;
        const H = c.H * k;
        let v = base;
        const b = Math.min(PH, y + len * k);
        for (const rc of texts) v *= clearOf(rc, x - 0.5 * H, x + 0.5 * H, y - 1.3 * H, b, 10, 46);
        // a flame is whole or not there: none stands in the fall-off at the picture's edges
        v *= smooth(edge[2] * 0.6, edge[2], x - 0.5 * H) * smooth(edge[2] * 0.6, edge[2], W - x - 0.5 * H) * smooth(PH - edge[1] * 0.5, PH - edge[1] * 0.8, y);
        c.k = kind;
        c.v = v;
        sum += c.k * v;
      }
      const avg = sum / n;
      visS *= Math.min(1, avg * 4); // an unlit stand is not seen
      if (avg <= 0.0005 && visS <= 0.002) continue;
      const far = clamp01((zr - 3) / 24);
      const gainD = 1 - 0.36 * far;
      const many = st.single ? 0.42 : 0.5 + 0.5 * Math.min(1, n / 8);
      const flick = animate || pinT !== null ? 1 + 0.035 * Math.sin(t * 1.7 + st.seed * 40) + 0.025 * Math.sin(t * 2.9 + st.seed * 17) : 1;
      const light = avg * many * flick;
      nStands++;
      // the stem and the tray
      if (visS > 0.002 && trayY - trayRy < PH) {
        const stemW = Math.max(0.6, (st.single ? 0.026 : 0.042) * k);
        stems.put(sx, trayY, Hpx, light, 1, Math.min(1, avg * 3), 0, 1, floorY - trayY, stemW, st.seed, 3, visS, 0, 0, 0);
        if (!st.single) lights.put(sx, trayY, halfPx, light, 1, Math.min(1, avg * 3), 0, 1, trayRy, 0, st.seed, 2, visS, 0, 0, 0);
      }
      for (const c of st.candles) {
        const v = c.v;
        const len = Math.max(0.05, c.len - burn);
        const x = sx + c.dx * k;
        const y = yH + (EYE - st.tray - len) * k;
        // it stands in the sand a little behind or in front of the tray's middle
        const across = st.single ? 0 : Math.sqrt(Math.max(0, 1 - ((c.dx * k) / halfPx) ** 2));
        const L = Math.max(4, len * k + c.back * across * trayRy);
        const H = c.H * k;
        if (animate) {
          if (draught) {
            const dx = x - lx;
            const dy = y - 0.5 * H - ly;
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
        const gut = Math.min(1, c.gut);
        const stretch = c.stretch * (1 - 0.18 * gut) * (1 + Math.min(0.25, Math.abs(c.lean - c.lean0) * 0.12));
        const gain = c.gain * gainD;
        lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 1, v, c.tilt, c.bend, gut);
        if (c.k > 0.004) {
          lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 0, v, c.tilt, c.bend, gut);
          flames++;
          if (c.k > 0.5 && x > 0 && x < W) {
            lit++;
            if (H > tallest && y < PH) tallest = H;
          }
        }
      }
      // its light: on the stone (the shader's), in the air round it, and its reflection down the floor
      const I = light;
      if (I > 0.004) {
        found.push(st.x, st.hL - burn, st.z, I, st.col[0], st.col[1], sx, floorY, k);
        const midY = yH + (EYE - st.hL) * k;
        const airR = Math.min(11 * Hpx, 0.22 * PH);
        glow(sx, midY, halfPx + airR, airR, I * (st.single ? 0.45 : 0.8), 0);
        glow(sx, yH + (EYE + st.tray + 0.25) * k, Math.max(2.5, halfPx * 0.9), 0.62 * k, I * (st.single ? 0.3 : 0.46), 2);
      }
    }
    // the stands' light for the ground below the picture (_candles-ground.ts)
    emit = [];
    for (let i = 0; i < found.length; i += 9) emit.push({ x: pic.left + found[i + 6], yDoc: picDoc + found[i + 7], I: found[i + 3], z: found[i + 2] });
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
      gl!.uniform2f(glowP.u.uRes, W, PH);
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
    gl!.uniform2f(backP.u.uRes, W, PH);
    gl!.uniform1f(backP.u.uPx, px);
    gl!.uniform1f(backP.u.uTime, t);
    gl!.uniform4f(backP.u.uCam, yH, F, EYE, 0);
    gl!.uniform1f(backP.u.uCx, cx);
    gl!.uniform1f(backP.u.uFade, 1);
    gl!.uniform1f(backP.u.uGain, look.gain);
    gl!.uniform4fv(backP.u.uLight, lightU);
    gl!.uniform4fv(backP.u.uLightB, lightB);
    gl!.uniform1i(backP.u.uLights, nl);
    gl!.uniform4f(backP.u.uRows, ROWS.xl * xs, ROWS.xr * xs, ROWS.zl, ROWS.zr);
    gl!.uniform1f(backP.u.uBay, ROWS.bay);
    gl!.uniform3fv(backP.u.cFloor, CANDLE.stone);
    gl!.uniform3fv(backP.u.cShaft, CANDLE.shaft);
    // no light behind the link or the rail's lines over a full-bleed picture: a box round each
    const shades = o.shade ? readBoxes(r, o.shade()) : texts;
    const flat = new Float32Array(32);
    const nt = Math.min(8, shades.length);
    for (let i = 0; i < nt; i++) flat.set([shades[i].left, shades[i].top, shades[i].right, shades[i].bottom], i * 4);
    for (let i = 8; i < shades.length; i++) {
      const j = 28;
      flat[j] = Math.min(flat[j], shades[i].left); flat[j + 1] = Math.min(flat[j + 1], shades[i].top);
      flat[j + 2] = Math.max(flat[j + 2], shades[i].right); flat[j + 3] = Math.max(flat[j + 3], shades[i].bottom);
    }
    gl!.uniform4fv(backP.u.uRect, flat);
    gl!.uniform1i(backP.u.uRects, nt);
    gl!.uniform2f(backP.u.uClear, 6, 0.12 * PH);
    gl!.uniform3f(backP.u.uEdge, edge[0], edge[1], edge[2]);
    gl!.uniform2f(backP.u.uDarkF, 0, 1);
    gl!.uniform4f(backP.u.uRing, 0, 0, 0, 0); // the dome's ring: off since October 5, 2026
    gl!.bindVertexArray(backVao);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);
    ground.drawCandles(stems.data, stems.n, W, PH, 0, px, t, [W, PH], edge);
    // ---- the flames' band
    fgl!.viewport(0, 0, flameCanvas.width, flameCanvas.height);
    fgl!.clearColor(0, 0, 0, 0);
    fgl!.clear(fgl!.COLOR_BUFFER_BIT);
    flame.drawCandles(lights.data, lights.n, W, bandH, bandTop, fpx, t, [W, PH], edge);

    drawn = { stands: nStands, flames, lit, lights: nl, tallest: Math.round(tallest), ms: performance.now() - started };
  }

  const onScroll = () => { if (visible) request(); };
  const onResize = () => layout();
  const onVis = () => { last = 0; request(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
  ro?.observe(box);
  const io =
    'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          const e = entries[entries.length - 1];
          visible = e.isIntersecting;
          // the ending, left upward unseen: dark when it comes back, so nothing of it shows before the ground is black
          if (!visible && o.litFrom && window.scrollY < o.litFrom() - 2) kp = want = 0;
          request();
        }, kind === 'opening' ? { rootMargin: '100% 0px 100% 0px' } : undefined)
      : null;
  if (io) io.observe(canvas);
  else visible = true;
  layout(true);

  return {
    relayout: () => layout(),
    emitters: () => (onScreen ? emit : []),
    geometry: () => ({ top: picDoc || canvas.getBoundingClientRect().top + window.scrollY, height: PH, fadeTop: edge[0], fadeFoot: edge[1] }),
    info: () => ({
      kind,
      ground: [canvas.width, canvas.height],
      groundMegapixels: (canvas.width * canvas.height) / 1e6,
      groundPxPerCss: px,
      flames_: [flameCanvas.width, flameCanvas.height],
      flameMegapixels: (flameCanvas.width * flameCanvas.height) / 1e6,
      flamePxPerCss: fpx,
      picture: [W, PH],
      tier: gov.tier,
      still: still(),
      kindled: kp,
      placed: stands.length,
      clicked: clicked.length,
      lastClick: lastPlace,
      titleDismissed: dismissed,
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
      rmQuery.removeEventListener('change', onVis);
      ro?.disconnect();
      io?.disconnect();
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      fgl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      flameCanvas.remove();
    },
  };
}
