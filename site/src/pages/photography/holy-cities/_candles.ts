// The lights going down, and the candle ground of the Church of the Holy Sepulchre: one WebGL canvas.
//
//   import { mountCandles } from './_candles';
//   const candles = mountCandles(hostEl, {
//     passage: () => ({ top, height, left, width }),   // the passage's track, document px (the photo column's box)
//     clear: () => [{ left, top, right, bottom }],     // every photograph on the ground, document px
//     candlesPhoto: () => ({ left, top, right, bottom }) | null,  // DSC_7346's box: its flames are carried on beside it
//     title: el,                 // optional: the passage's title; --pt-k and visibility are written on it
//     reducedMotion: boolean,    // optional; default the media query
//     feedGovernor: boolean,     // optional; true where no room loop reports frames to the governor (the lab page)
//   });
//   candles.relayout();  // the page's boxes moved (a photograph loaded): read them again
//   candles.info();      // numbers for checks
//   candles.destroy();
//
// hostEl is a positioned box, the window's full width (under the rail too), covering the page from the top of the
// opener to the end of the section: the ground shows wherever the host is and no photograph is. The canvas is one
// window in size, inside the host, and is carried down the page each frame (a transform), so between two frames it
// scrolls with the photographs: a flame never slides onto a photograph when the page is flung.
//
// The passage, by s = how far the track's top has come up from the foot of the window, in screens (so the same at
// every window size; nothing but the scroll's place decides it, both ways):
//   to 1.0     the dome photograph leaves; the dome's light, drawn, comes up under it: the ring of the drum's sixteen
//              windows, the ribs, the lantern's eye; it stops at the middle of the window
//   0.8-1.5    the ring narrows to the lantern's point and goes out
//   0.62-1.5   the flames kindle, the nearest stands first, each stand flame by flame, the farthest last
//   1.55-2.28  the title (0.95 or more from 1.645 to 2.165)
//   2.28-      the candles alone, until the track ends and the candles photograph comes up
// The field is stands at five distances; the page moves the nearest at its own pace and the farther ones more
// slowly, as if going down past them. A stand in the photograph's way dims out ahead of it. Beside the photographs
// the ground goes on in the rail's column and wherever a stand stands clear; beside DSC_7346 the stands are at the
// photograph's own scale and height, so its flames carry on outward.
//
// What is sampled and what is drawn: _candles-data.ts. Each stand repeats (whole, in part, or mirrored) the 27 flames
// that could be told apart in DSC_7346, at their places in the frame; colours from the same frame; the dome's from
// IMG_1763. Where the stands are set, the tapers' lengths, the tray, and all motion are drawn, not measured.
//
// The pointer: flames within reach lean with its movement as from a draught and settle (a damped spring per flame).
// A click on the ground lights a candle there: it kindles over a second, burns for the visit, slowly shortens. Not
// stored. Nothing answers over a photograph. CANDLE_CLICK = false takes the click away.
//
// Budget: at most RENDER_PX canvas pixels whatever the window and the pixel ratio; idle while the host is off
// screen; the room's governor (components/room/governor.ts) lowers the scale, then the rate, then at tier 4 draws
// the still frame that reduced motion gets: the clock stopped and the pointer unanswered; the page's place still
// decides the passage, as it does when the clock runs.
//
// Debug: ?t=12.5 pins the clock (seconds); ?candles=still draws the reduced-motion frame; ?tier=0..4 (the governor's).

import { governor } from '../../../components/room/governor';
import { CANDLE, DOME, FLAMES, FLAME_H, FLAME_H_MEDIAN, FRAME_AR } from './_candles-data';
import { BACK_FS, BACK_VS, CANDLE_FS, CANDLE_VS, GLOW_FS, GLOW_VS } from './_candles-glsl';

export const CANDLE_CLICK = true;
/** The passage track's height in screens (the lab page and the room size the track with it). */
export const PASSAGE_SCREENS = 3.8;
const RENDER_PX = 2.5e6;

// the timeline, in s (see the top)
const S_FULL = 1.55;
const S_KINDLE: [number, number] = [0.62, 1.5];
const S_RING: [number, number] = [0.8, 1.5];
const S_TITLE = { in0: 1.55, in1: 1.66, out0: 2.14, out1: 2.28 };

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

// The five distances: scale (1 = the photograph's own size when it is a screen high), share of the page's pace,
// defocus (css px), brightness, rows per screen and stands per row (at 2000 x 1200), and when its stands kindle.
const LAYERS = [
  { s: 0.34, f: 0.12, blur: 1.25, gain: 0.5, rowGap: 0.085, perRow: 8, kindle: 0.6 },
  { s: 0.55, f: 0.25, blur: 0.7, gain: 0.66, rowGap: 0.14, perRow: 4.6, kindle: 0.48 },
  { s: 0.9, f: 0.45, blur: 0.3, gain: 0.84, rowGap: 0.25, perRow: 2.8, kindle: 0.28 },
  { s: 1.45, f: 0.7, blur: 0, gain: 1, rowGap: 0.4, perRow: 2.3, kindle: 0.14 },
  { s: 2.3, f: 1, blur: 0, gain: 1, rowGap: 0.6, perRow: 1.7, kindle: 0 },
] as const;
// which of the photograph's three stands a drawn stand repeats, and how often
const VARIANTS: { groups: number[]; weight: number }[] = [
  { groups: [0, 1, 2], weight: 2 },
  { groups: [1, 2], weight: 2 },
  { groups: [1], weight: 2.2 },
  { groups: [2], weight: 2.2 },
  { groups: [0, 1], weight: 1 },
  { groups: [0], weight: 0.6 },
];
const FOOT_V = 0.6; // where the tapers stand, in the frame's height (drawn: the photograph's are hidden)

interface Candle {
  kind: 0;
  x: number;
  y0: number;
  f: number;
  H: number;
  blur: number;
  gain: number;
  th: number;
  lean0: number;
  stretch: number;
  L: number;
  w: number;
  seed: number;
  tilt: number;
  bend: number;
  glow: number;
  lean: number;
  vel: number;
  gut: number;
  born: number; // a clicked candle's time of lighting, else -1
}
interface Tray {
  kind: 2;
  x: number;
  y0: number;
  f: number;
  rx: number;
  ry: number;
  blur: number;
  seed: number;
  glow: number;
}
interface Glow {
  x: number;
  y0: number;
  f: number;
  rx: number;
  ry: number;
  gain: number;
  sum: number;
  n: number;
  vis: number;
}
type Item = Candle | Tray;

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

export function mountCandles(host: HTMLElement, o: CandlesOptions): CandlesHandle {
  const query = new URLSearchParams(location.search);
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const forceStill = (query.get('candles') ?? '').split(',').includes('still');
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;will-change:transform;';
  host.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) {
    host.dataset.candles = 'off';
    canvas.remove();
    return { relayout() {}, info: () => ({ off: true }), destroy() {} };
  }
  const floatOk = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');

  const glowP = program(gl, GLOW_VS, GLOW_FS);
  const backP = program(gl, BACK_VS, BACK_FS);
  const candleP = program(gl, CANDLE_VS, CANDLE_FS);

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
  const candleVao = instanced(16);
  const glowVao = instanced(8);
  const backVao = gl.createVertexArray()!;
  gl.bindVertexArray(backVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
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
  let px = 1; // canvas px per css px
  let hostTop = 0;
  let hostBottom = 0;
  let track = { top: 0, height: 0, left: 0, width: 0 };
  let rects: CandleRect[] = [];
  let photo: CandleRect | null = null;
  let signature = '';
  let items: Item[] = [];
  let glows: Glow[] = [];
  let clicked: Candle[] = [];
  let inst = new Float32Array(16 * 4096);
  let ginst = new Float32Array(8 * 512);
  let drawn = { flames: 0, lit: 0, inst: 0, ms: 0 };
  let lastTier = gov.tier;

  const still = () => forceStill || o.reducedMotion === true || (o.reducedMotion === undefined && rmQuery.matches) || gov.tier >= 4;

  /** Size the canvas: one window, at most RENDER_PX, less at the governor's lower tiers. */
  function size() {
    W = host.clientWidth || document.documentElement.clientWidth;
    vh = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const tierK = [1, 0.85, 0.7, 0.7, 1][Math.min(4, gov.tier)];
    px = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * vh))) * tierK;
    const cw = Math.max(2, Math.round(W * px));
    const ch = Math.max(2, Math.round(vh * px));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${vh}px`;
    const w4 = Math.max(2, Math.round(cw / 4));
    const h4 = Math.max(2, Math.round(ch / 4));
    if (w4 !== gw || h4 !== gh) {
      gw = w4;
      gh = h4;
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
  /** q, the field's travel in px, at a document scroll. */
  const qOf = (scrollY: number) => scrollY - track.top - (S_FULL - 1) * vh;
  /** document y of a stand that keeps the page's pace */
  const docY = (y0: number) => y0 + track.top + (S_FULL - 1) * vh;

  /** Build the field and the ground beside the photographs from the page's boxes. Deterministic. */
  function build() {
    const R = rng(7346);
    const out: { layer: number; y: number; items: Item[] }[] = [];
    glows = [];
    const sectionTop = track.top + track.height; // where the photographs begin
    const qMin = qOf(Math.max(0, hostTop));
    const qMax = qOf(hostBottom);
    const qPhoto = qOf(sectionTop - vh); // the candles photograph's top at the window's foot
    const medU = (g: number[]) => {
      const us = FLAMES.filter((fl) => g.includes(fl[3])).map((fl) => fl[0]);
      return [Math.min(...us), Math.max(...us)];
    };
    const boxes: { layer: number; l: number; r: number; t: number; b: number }[] = [];
    // the title's place (the upper left of the column) is kept for the far, dim stands while the title is up
    const tz = { l: track.left - 10, r: track.left + Math.min(0.62 * track.width, 800), t: 0.07 * vh, b: 0.5 * vh, qa: (S_TITLE.in0 - 0.04 - S_FULL) * vh, qb: (S_TITLE.out1 + 0.02 - S_FULL) * vh };

    // and the ring's, for the nearer stands, while it stands at the middle of the window
    const R0 = Math.min(0.36 * vh, 0.27 * track.width);
    const rz = { l: track.left + track.width / 2 - 1.05 * R0, r: track.left + track.width / 2 + 1.05 * R0, t: 0.5 * vh - 1.05 * R0, b: 0.5 * vh + 1.05 * R0, qa: (0.95 - S_FULL) * vh, qb: (1.22 - S_FULL) * vh };

    const stand = (layer: number, cx: number, y0: number, groups: number[], mirror: number, S: number, f: number, opt: { th?: number; force?: boolean } = {}): boolean => {
      const L = LAYERS[layer];
      const [u0, u1] = medU(groups);
      const uc = (u0 + u1) / 2;
      const r = rng(Math.floor(R() * 1e9));
      const standLean = (r() - 0.5) * 0.7; // the photograph's flames lean together, in the air of the place
      const cands: Candle[] = [];
      const trays: Tray[] = [];
      const myGlows: Glow[] = [];
      const base = opt.th ?? L.kindle + r() * 0.2;
      const dir = r() < 0.5 ? 1 : -1;
      const drop = r() * 0.35; // a stand is the photograph's, less a few
      for (const g of groups) {
        const fl = FLAMES.filter((x) => x[3] === g);
        const gu0 = Math.min(...fl.map((x) => x[0]));
        const gu1 = Math.max(...fl.map((x) => x[0]));
        const gx = cx + ((gu0 + gu1) / 2 - uc) * S * FRAME_AR * mirror;
        const half = ((gu1 - gu0) / 2) * S * FRAME_AR;
        const Hm = FLAME_H * S;
        const trayY = y0 + (FOOT_V - 0.5 + (r() - 0.5) * 0.012) * S;
        const rx = half + 0.016 * S;
        const ry = Math.max(0.0085 * S, rx * 0.11);
        const gi = glows.length + myGlows.length;
        const vs = fl.map((x) => x[1]);
        const gy = y0 + ((Math.min(...vs) + Math.max(...vs)) / 2 - 0.5) * S;
        myGlows.push({ x: gx, y0: gy + 2 * Hm, f, rx: half + 9 * Hm, ry: 8.5 * Hm + (Math.max(...vs) - Math.min(...vs)) * S * 0.5, gain: L.gain, sum: 0, n: 0, vis: 0 });
        if (layer >= 2) trays.push({ kind: 2, x: gx, y0: trayY, f, rx, ry, blur: L.blur, seed: r(), glow: gi });
        for (const [u, v, h] of fl) {
          if (!opt.force && fl.length > 2 && r() < drop) continue;
          const rel = Math.min(2.1, Math.max(0.5, h / FLAME_H_MEDIAN));
          const H = Hm * (0.82 + 0.2 * rel) * (0.92 + 0.16 * r());
          const x = cx + (u - uc) * S * FRAME_AR * mirror;
          const y = y0 + (v - 0.5) * S;
          const footY = trayY + (r() - 0.5) * 1.1 * ry;
          const len = Math.max(2 * H, footY - (y + 0.1 * H));
          const order = dir > 0 ? (u - u0) / Math.max(1e-6, u1 - u0) : (u1 - u) / Math.max(1e-6, u1 - u0);
          cands.push({
            kind: 0, x, y0: y, f, H, blur: L.blur, gain: L.gain * (0.9 + 0.2 * r()), th: opt.th !== undefined ? -1 : base + order * 0.15 + r() * 0.03,
            lean0: (standLean + (r() - 0.5) * 0.3) * mirror, stretch: 0.94 + 0.14 * r(), L: len, w: H * (0.31 + 0.09 * r()), seed: r(),
            tilt: (r() - 0.5) * 0.15, bend: (r() - 0.5) * 0.06, glow: gi, lean: 0, vel: 0, gut: 0, born: -1,
          });
        }
      }
      for (const c of cands) c.lean = c.lean0;
      // its box, and the tests
      const l = Math.min(...cands.map((c) => c.x - 0.6 * c.H - Math.abs(c.tilt) * c.L), ...trays.map((t) => t.x - t.rx));
      const rr = Math.max(...cands.map((c) => c.x + 0.6 * c.H + Math.abs(c.tilt) * c.L), ...trays.map((t) => t.x + t.rx));
      const t = Math.min(...cands.map((c) => c.y0 - 1.3 * c.H));
      const b = Math.max(...cands.map((c) => c.y0 + c.L), ...trays.map((tr) => tr.y0 + tr.ry));
      if (!opt.force) {
        if (rr < -0.02 * W || l > 1.02 * W) return false;
        if (opt.th !== undefined && (l < 4 || rr > W - 4)) return false;
        for (const bx of boxes) if (bx.layer === layer && l < bx.r + 0.012 * S && rr > bx.l - 0.012 * S && t < bx.b + 0.02 * S && b > bx.t - 0.02 * S) return false;
        if (layer >= 1 && rr > tz.l && l < tz.r && t - f * tz.qb < tz.b && b - f * tz.qa > tz.t) return false;
        if (layer >= 3 && rr > rz.l && l < rz.r && t - f * rz.qb < rz.b && b - f * rz.qa > rz.t) return false;
      }
      const mx = marginX(FLAME_H * S * 1.2);
      const across = (rc: CandleRect) => rr + mx > rc.left && l - mx < rc.right;
      if (f >= 1) {
        const dt = docY(t);
        const db = docY(b);
        if (dt < hostTop + 8 || db > hostBottom - 8) return false;
        for (const rc of rects) if (across(rc) && db + MARGIN_Y > rc.top && dt - MARGIN_Y < rc.bottom) return false;
      } else {
        // a slower stand that first comes on screen once the photographs are near must stand clear of them across
        const qOn = (t - 1.05 * vh) / f;
        if (qOn > qPhoto - 0.45 * vh) for (const rc of rects) if (rc.top >= sectionTop - 1 && across(rc)) return false;
      }
      boxes.push({ layer, l, r: rr, t, b });
      glows.push(...myGlows);
      out.push({ layer, y: b, items: [...trays, ...cands.sort((a, c) => a.y0 + a.L - (c.y0 + c.L))] });
      return true;
    };

    // beside DSC_7346: its own stands at its own scale and height, carried on to the right and into the rail's column
    if (photo) {
      const S = photo.bottom - photo.top;
      const y0 = (photo.top + photo.bottom) / 2 - track.top - (S_FULL - 1) * vh;
      const span = (g: number[]) => (medU(g)[1] - medU(g)[0]) * S * FRAME_AR;
      let x = photo.right + marginX(FLAME_H * S * 1.2) + 14;
      for (const [g, m, dy] of [[[1], -1, 0.012], [[2], 1, -0.004], [[0], 1, 0.02], [[1], 1, -0.02]] as [number[], number, number][]) {
        const w = span(g) + 0.02 * S;
        if (x + w > W - 6) break;
        stand(3, x + w / 2, y0 + dy * S, g, m, S, 1, { th: -1, force: true });
        x += w + 0.035 * S;
      }
      x = photo.left - marginX(FLAME_H * S * 1.2) - 14;
      for (const [g, m, dy] of [[[2], -1, 0.006], [[1], 1, -0.012], [[0], -1, 0.018]] as [number[], number, number][]) {
        const w = span(g) + 0.02 * S;
        if (x - w < 6) break;
        stand(3, x - w / 2, y0 + dy * S, g, m, S, 1, { th: -1, force: true });
        x -= w + 0.035 * S;
      }
    }
    // the field: rows of stands at each distance, over all the travel the host allows
    const wide = W / (1.667 * vh);
    const total = VARIANTS.reduce((a, v) => a + v.weight, 0);
    for (let layer = LAYERS.length - 1; layer >= 0; layer--) {
      const L = LAYERS[layer];
      const S = L.s * vh;
      const yA = L.f * qMin - 0.3 * vh;
      const yB = 1.15 * vh + L.f * qMax;
      const pickVariant = () => {
        let pick = R() * total;
        for (const c of VARIANTS) {
          pick -= c.weight;
          if (pick <= 0) return c;
        }
        return VARIANTS[0];
      };
      const mx0 = marginX(FLAME_H * S * 1.2);
      for (let y = yA; y < yB; y += L.rowGap * vh) {
        // beside the photographs a row keeps to the lanes no photograph crosses (the rail's column; the black beside
        // a photograph narrower than the column)
        const inZone = L.f >= 1 ? docY(y + 0.12 * S) > sectionTop - MARGIN_Y : (y - 0.15 * S - 1.05 * vh) / L.f > qPhoto - 0.45 * vh;
        if (inZone) {
          if (layer > 2) continue; // beside the photographs nothing larger than the photographs' own candles
          const band = L.f >= 1 ? [docY(y - 0.2 * S) - MARGIN_Y, docY(y + 0.2 * S) + MARGIN_Y] : [sectionTop - 1, Infinity];
          const blocks = rects.filter((rc) => rc.bottom > band[0] && rc.top < band[1]).map((rc) => [rc.left - mx0, rc.right + mx0]).sort((a, b) => a[0] - b[0]);
          const lanes: [number, number][] = [];
          let at = 0;
          for (const [l, r] of blocks) {
            if (l > at) lanes.push([at, l]);
            at = Math.max(at, r);
          }
          if (at < W) lanes.push([at, W]);
          for (const [l, r] of lanes) {
            if (r - l < 40) continue;
            const want = Math.max(1, Math.round(((L.perRow * wide * (r - l)) / W) * 1.5 + R() * 0.8));
            let got = 0;
            for (let tries = 0; tries < 10 && got < want; tries++) {
              const v = pickVariant();
              if (stand(layer, l + R() * (r - l), y + (R() - 0.5) * 0.8 * L.rowGap * vh, v.groups, R() < 0.5 ? 1 : -1, S, L.f, { th: -1 })) got++;
            }
          }
          continue;
        }
        const n = Math.max(1, Math.round(L.perRow * wide + (R() - 0.5)));
        const off = R();
        for (let i = 0; i < n; i++) {
          for (let tries = 0; tries < 9; tries++) {
            const v = pickVariant();
            const cx = ((i + off + (R() - 0.5) * 0.7) / n) * 1.16 * W - 0.08 * W;
            const cy = y + (R() - 0.5) * 0.8 * L.rowGap * vh;
            if (stand(layer, cx, cy, v.groups, R() < 0.5 ? 1 : -1, S, L.f)) break;
          }
        }
      }
    }
    out.sort((a, b) => a.layer - b.layer || a.y - b.y);
    items = out.flatMap((s) => s.items);
    for (const c of clicked) c.glow = addClickGlow(c);
  }

  function addClickGlow(c: Candle) {
    glows.push({ x: c.x, y0: c.y0 + 2 * c.H, f: 1, rx: 9 * c.H, ry: 9 * c.H, gain: 0.5, sum: 0, n: 0, vis: 0 });
    return glows.length - 1;
  }

  function layout(force = false) {
    size();
    const hr = host.getBoundingClientRect();
    hostTop = hr.top + window.scrollY;
    hostBottom = hostTop + hr.height;
    track = o.passage();
    rects = o.clear();
    photo = o.candlesPhoto?.() ?? null;
    const sig = [W, vh, Math.round(hostTop), Math.round(hostBottom), Math.round(track.top), Math.round(track.height), Math.round(track.left), ...rects.flatMap((r) => [r.left, r.top, r.right, r.bottom].map(Math.round))].join(',');
    if (force || sig !== signature) {
      signature = sig;
      build();
    }
    request();
  }

  // ---- the pointer
  const ptr = { x: -1, y: -1, px: -1, py: -1, has: false, vx: 0, vy: 0 };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    if (!ptr.has) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.has = true; }
    request();
  };
  const onLeave = () => { ptr.has = false; };
  const onGround = (x: number, yDoc: number, pad: number) => {
    if (yDoc < hostTop || yDoc > hostBottom) return false;
    for (const rc of rects) if (x > rc.left - pad && x < rc.right + pad && yDoc > rc.top - pad && yDoc < rc.bottom + pad) return false;
    return true;
  };
  const onClick = (e: MouseEvent) => {
    if (!CANDLE_CLICK || e.button !== 0 || e.defaultPrevented) return;
    const t = e.target as Element | null;
    if (t?.closest?.('a, button, summary, input, textarea, select, label, img, picture, video, canvas, svg, [data-no-candle]')) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return;
    const yDoc = e.clientY + window.scrollY;
    const r = rng(Math.floor(e.clientX * 31 + yDoc * 17 + clicked.length * 101));
    const H = 27 + 15 * r();
    if (!onGround(e.clientX, yDoc - 0.5 * H, 22 + 0.6 * H)) return;
    const y0 = yDoc - track.top - (S_FULL - 1) * vh;
    const c: Candle = {
      kind: 0, x: e.clientX, y0, f: 1, H, blur: 0, gain: 1, th: -1, lean0: (r() - 0.5) * 0.24, stretch: 0.96 + 0.12 * r(), L: H * (5.2 + 2.6 * r()), w: H * (0.28 + 0.06 * r()),
      seed: r(), tilt: (r() - 0.5) * 0.07, bend: (r() - 0.5) * 0.04, glow: 0, lean: 0, vel: 0, gut: 0, born: clock(),
    };
    c.lean = c.lean0;
    // the taper must stand clear of a photograph below it too
    for (const rc of rects) if (c.x > rc.left - 30 && c.x < rc.right + 30 && yDoc < rc.top && yDoc + c.L > rc.top - 30) c.L = Math.max(1.2 * H, rc.top - 30 - yDoc);
    c.glow = addClickGlow(c);
    clicked.push(c);
    if (clicked.length > 160) clicked.shift();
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

  function put(i: number, a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, k: number, l: number, m: number, n: number, p: number, q: number, r: number, s: number) {
    if ((i + 1) * 16 > inst.length) {
      const bigger = new Float32Array(inst.length * 2);
      bigger.set(inst);
      inst = bigger;
    }
    const j = i * 16;
    inst[j] = a; inst[j + 1] = b; inst[j + 2] = c; inst[j + 3] = d; inst[j + 4] = e; inst[j + 5] = f; inst[j + 6] = g; inst[j + 7] = h;
    inst[j + 8] = k; inst[j + 9] = l; inst[j + 10] = m; inst[j + 11] = n; inst[j + 12] = p; inst[j + 13] = q; inst[j + 14] = r; inst[j + 15] = s;
  }

  function frame(now: number) {
    raf = 0;
    const isStill = still();
    const scrollY = window.scrollY;
    onScreen = hostBottom > scrollY && hostTop < scrollY + vh && !document.hidden;
    if (!onScreen) { last = 0; return; }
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
    const q = qOf(scrollY);
    const kappa = clamp01((s - S_KINDLE[0]) / (S_KINDLE[1] - S_KINDLE[0]));
    canvas.style.transform = `translate3d(0,${(scrollY - hostTop).toFixed(2)}px,0)`;

    // the photographs near the window, in window px
    const near: CandleRect[] = [];
    for (const rc of rects) {
      const top = rc.top - scrollY;
      const bottom = rc.bottom - scrollY;
      if (bottom > -0.6 * vh && top < 1.6 * vh) near.push({ left: rc.left, right: rc.right, top, bottom });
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

    for (const g of glows) { g.sum = 0; g.n = 0; g.vis = 0; }
    let n = 0;
    let flames = 0;
    let lit = 0;
    const W2 = 6.2832 * 1.25;
    const one = (c: Candle) => {
      let y = c.y0 - c.f * q;
      let L = c.L;
      let k = c.th < 0 ? 1 : smooth(c.th, c.th + 0.07, kappa);
      if (c.born >= 0) {
        const age = Math.max(0, t - c.born);
        k = isStill ? 1 : clamp01(age / 1.1);
        const burn = Math.min(L - 1.1 * c.H, age * 0.012 * c.H); // it shortens: a flame's height in about 80 s
        y += burn;
        L -= burn;
      }
      if (y + L < -40 || y - 2.4 * c.H > vh + 40) return;
      // clear of the photographs: nothing across from one; dimming ahead of one coming up or going
      let vis = 1;
      const mx = marginX(c.H) + Math.abs(c.tilt) * L;
      for (const rc of near) {
        if (c.x + mx < rc.left || c.x - mx > rc.right) continue;
        const gap = Math.max(rc.top - (y + L), y - 1.35 * c.H - rc.bottom);
        vis *= smooth(MARGIN_Y - 6, MARGIN_Y + 30 + (1 - c.f) * 0.42 * vh, gap);
        if (vis <= 0) break;
      }
      const g = glows[c.glow];
      if (vis <= 0.002) return;
      // the spring
      if (animate) {
        if (draught) {
          const dx = c.x - ptr.x;
          const dy = y - 0.5 * c.H - ptr.y;
          const reach = 150 + 3 * c.H;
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
      g.sum += k * vis;
      g.n++;
      g.vis = Math.max(g.vis, vis);
      const stretch = c.stretch * (1 - 0.18 * c.gut) * (1 + Math.min(0.25, Math.abs(c.lean - c.lean0) * 0.12));
      put(n++, c.x, y, c.H, c.blur, c.gain, k, c.lean, stretch, L, c.w, c.seed, 1, vis, c.tilt, c.bend, c.gut);
      if (k > 0.004) {
        put(n++, c.x, y, c.H, c.blur, c.gain, k, c.lean, stretch, L, c.w, c.seed, 0, vis, c.tilt, c.bend, c.gut);
        flames++;
        if (k > 0.5 && y > 0 && y < vh) lit++;
      }
    };
    const trayLater: [Tray, number, number][] = [];
    for (const it of items) {
      if (it.kind === 0) one(it);
      else {
        const y = it.y0 - it.f * q;
        if (y + it.ry < -40 || y - it.ry > vh + 40) continue;
        let vis = 1;
        for (const rc of near) {
          if (it.x + it.rx + 14 < rc.left || it.x - it.rx - 14 > rc.right) continue;
          const gap = Math.max(rc.top - (y + it.ry), y - it.ry - rc.bottom);
          vis *= smooth(MARGIN_Y - 6, MARGIN_Y + 30 + (1 - it.f) * 0.42 * vh, gap + 0.1 * vh * (1 - it.f));
        }
        if (vis <= 0.002) continue;
        // its light is its stand's, known once the stand's flames are counted: written now, lit next frame's worth
        const g = glows[it.glow];
        trayLater.push([it, n, vis]);
        put(n++, it.x, y, it.rx, it.blur, 1, g.n ? g.sum / g.n : 0, 0, 1, it.ry, 0, it.seed, 2, vis, 0, 0, 0);
      }
    }
    for (const c of clicked) one(c);
    for (const [tr, at] of trayLater) {
      const g = glows[tr.glow];
      inst[at * 16 + 5] = g.n ? g.sum / g.n : 0;
    }
    // the pools of light
    let gn = 0;
    for (const g of glows) {
      if (!g.n) continue;
      const y = g.y0 - g.f * q;
      if ((gn + 1) * 8 > ginst.length) {
        const bigger = new Float32Array(ginst.length * 2);
        bigger.set(ginst);
        ginst = bigger;
      }
      const j = gn++ * 8;
      ginst[j] = g.x; ginst[j + 1] = y; ginst[j + 2] = g.rx; ginst[j + 3] = g.ry;
      ginst[j + 4] = (g.sum / g.n) * g.gain * (0.55 + 0.45 * Math.min(1, g.n / 8)) * (animate || pinT !== null ? 1 + 0.035 * Math.sin(t * 1.7 + g.x * 0.013) + 0.025 * Math.sin(t * 2.9 + g.y0 * 0.021) : 1);
      ginst[j + 5] = 0; ginst[j + 6] = 0; ginst[j + 7] = 0;
    }

    // ---- draw
    gl!.disable(gl!.DEPTH_TEST);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, glowFbo);
    gl!.viewport(0, 0, gw, gh);
    gl!.clearColor(0, 0, 0, 1);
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
    gl!.uniform1f(backP.u.uScroll, scrollY % 8192);
    gl!.uniform1f(backP.u.uTime, t);
    const flat = new Float32Array(32);
    const nr = Math.min(8, near.length);
    for (let i = 0; i < nr; i++) flat.set([near[i].left, near[i].top, near[i].right, near[i].bottom], i * 4);
    gl!.uniform4fv(backP.u.uRect, flat);
    gl!.uniform1i(backP.u.uRects, nr);
    gl!.uniform2f(backP.u.uClear, 10, 96);
    // the dome's light
    {
      const nrw = smooth(S_RING[0], S_RING[1], s);
      const R0 = Math.min(0.36 * vh, 0.27 * track.width);
      const anchor = track.top + 0.5 * vh - scrollY;
      const cy = Math.max(0.5 * vh, anchor);
      const R = R0 * (1 - 0.99 * nrw);
      const on = nrw < 0.999 && cy - 1.8 * R0 < vh && cy + 1.8 * R0 > 0 ? 1 : 0;
      gl!.uniform4f(backP.u.uRing, track.left + track.width / 2, cy, R, on);
      gl!.uniform3f(backP.u.uRingK, 1 - smooth(0.62, 0.93, nrw), 1 - smooth(0.9, 1, nrw), 1 - smooth(0.45, 0.85, nrw));
      gl!.uniform3fv(backP.u.cGlass, DOME.glass);
      gl!.uniform3fv(backP.u.cGoldB, DOME.goldBright);
      gl!.uniform3fv(backP.u.cGold, DOME.gold);
      gl!.uniform3fv(backP.u.cGoldD, DOME.goldDeep);
      gl!.uniform3fv(backP.u.cTeal, DOME.teal);
      gl!.uniform3fv(backP.u.cEye, DOME.eye);
    }
    gl!.bindVertexArray(backVao);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    if (n) {
      gl!.useProgram(candleP.p);
      gl!.uniform2f(candleP.u.uRes, W, vh);
      gl!.uniform2f(candleP.u.uCanvas, canvas.width, canvas.height);
      gl!.uniform1f(candleP.u.uPx, px);
      gl!.uniform1f(candleP.u.uTime, t);
      gl!.uniform1i(candleP.u.uGlow, 0);
      gl!.uniform3fv(candleP.u.cCore, CANDLE.core);
      gl!.uniform3fv(candleP.u.cEdge, CANDLE.edge);
      gl!.uniform3fv(candleP.u.cTaperLit, CANDLE.taperLit);
      gl!.uniform3fv(candleP.u.cTaperMid, CANDLE.taperMid);
      gl!.uniform3fv(candleP.u.cTaperDark, CANDLE.taperDark);
      gl!.uniform3fv(candleP.u.cHalo, CANDLE.halo);
      gl!.bindVertexArray(candleVao.vao);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, candleVao.buf);
      gl!.bufferData(gl!.ARRAY_BUFFER, inst.subarray(0, n * 16), gl!.DYNAMIC_DRAW);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, n);
    }
    gl!.bindVertexArray(null);

    // the title
    if (o.title) {
      const k = titleK(s);
      const str = k.toFixed(3);
      if (o.title.dataset.k !== str) {
        o.title.dataset.k = str;
        o.title.style.setProperty('--pt-k', str);
        o.title.style.visibility = k > 0.002 ? '' : 'hidden';
      }
    }
    drawn = { flames, lit, inst: n, ms: performance.now() - started };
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
      canvas: [canvas.width, canvas.height],
      megapixels: (canvas.width * canvas.height) / 1e6,
      pxPerCss: px,
      tier: gov.tier,
      still: still(),
      s: (window.scrollY + vh - track.top) / vh,
      titleK: titleK((window.scrollY + vh - track.top) / vh),
      candles: items.filter((i) => i.kind === 0).length,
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
      canvas.remove();
    },
  };
}
