// The way into Meteora (High places room, piece 3): haze rising off the dark lake and clearing to a Greek afternoon.
//
//   const haze = mount(host, { gap, title, pinned: '.rail__inner > *', dark, light, feedGovernor: true });
//
// `host` is the element the passage lies behind (in the room: the room itself, rail and column alike). It must be
// positioned and its content must stack above z-index 0. `gap` is the passage's own stretch of the page
// (_HighPlacesHaze.astro: GAP_VH tall, with the title in it). mount() puts two things in the host, under its content:
//   1. a panel across the gap, the whole width of the host: the pale ground the passage ends on. It comes in over
//      a short stretch of scroll while the haze covers the whole window, so the ground turns from the lake's dark
//      to the afternoon's pale unseen (the host's own background is the dark);
//   2. one WebGL canvas (the shaders are _high-places-haze-glsl.ts), fixed to the window while the passage moves.
//
// The passage is anchored to the page: everything is a function of `a`, the viewport heights scrolled since the
// gap's top met the foot of the window (timeline() below), so the same place on the page shows the same picture
// from above and from below. Only the drift is on a clock: each layer slides along the horizon by itself, the
// way the modelled 10 m wind blew, and folds slowly. In order:
//   - four layers of haze come up from the foot of the window: the farthest with the gap's top, the three nearer
//     ones from under the window's foot, each faster than the last, until they too are up with it. None is ever
//     above the gap's top, so nothing of the haze is behind the rows above;
//   - once the gap's top has left the window the layers' tops go on up out of sight and the farthest one closes
//     (the cover): from there the window is opaque, the rail included, and what is seen is the far haze through
//     three sets of paler bands, each drifting at its own pace. The rail's lines (`pinned`) fade out ahead of the
//     haze and are told which ground they stand on (data-haze-on);
//   - as the cover closes the haze itself goes from the mist over the lake (cool, dim) to the afternoon's (pale,
//     lit from the sun's side, the sun a wide brightness in it), and under it the ground turns;
//   - the title is up while the window is covered, in an ink computed from the haze under it;
//   - then the haze thins from the top of the window down, streak by streak: the pale ground shows at the top
//     first, the photograph comes up from the foot into the haze that is left, and the last of it goes above the
//     photograph and beside it.
// The record (records/generated/high-places/meteora.json, pipeline/high_places_meteora.py; Open-Meteo's archive of
// ECMWF IFS, modelled, not measured): the mean relative humidity of 15:00 to 17:00 EEST on 4 May 2025 sets how
// thick the far layers are (dry air: they are drawn thin and broken); the mean 10 m wind sets which way the layers
// drift; the sun's bearing at 16:30 (computed) sets the side the haze is lit from. Its colours are the far ridges
// of DSC_7805 and the sky of DSC_7821, as the record has them.
//
// The title: its opacity follows the scroll. Once it has been fully shown it stays HOLD_MS whatever the scroll
// (a fling would pass it in a tenth of a second): in its place while the passage is still under it, and if the
// page has run on down past the passage, held at the same place in the window on a card of the pale ground fitted
// to its lines (as Abisko's "Click the ice" is), then faded. Going back up past the passage's top ends the hold,
// and a fling back up through its stretch does not bring it up at all. The page's scroll is never held.
//
// Still (reduced motion, below 960 px, ?haze=still, and the governor's last tier, which is only taken while the
// passage is off screen): one bank drawn once across the gap and anchored to the page: loose bands over the dark,
// closing to a solid bank, the ground turning under it, the title in the page on the bank, and an uneven foot
// thinning onto the pale ground above the photograph. Without WebGL: the panel alone, as a long turn of the ground.
// Nothing is drawn while the passage is off screen or the page is hidden; the canvas holds one pixel until the
// passage is near.
//
// Debug: ?haze=<0..1> puts the page at that share of the passage (0: its top at the foot of the window; 1: its
// foot at the top) and pins the clock; &hazeat=<seconds> pins the clock alone; ?haze=still, ?haze=off;
// ?tier=0..4 holds the governor (0: 2.5 MP; 1: 1.8; 2: 1.3; 3: 0.9 at 30 frames a second; 4: the still).
import record from '../../atmosphere/records/generated/high-places/meteora.json';
import { governor, TIER_MAX } from '../../components/room/governor';
import { BAKE_FRAG, FRAG, VERT } from './_high-places-haze-glsl';

export type RGB = [number, number, number];
type Lch = [number, number, number];

/** The passage's stretch of the page, in vh (and where it is a still: STILL_GAP_VH, set in _HighPlacesHaze.astro). */
export const GAP_VH = 190;
export const STILL_GAP_VH = 130;
/** The title stays this long once fully shown, and takes this long to go when the scroll has left it behind. */
export const HOLD_MS = 1800;
export const FADE_MS = 400;
/** Going back up faster than this share of a window a frame, the title is not brought up. */
export const UP_FAST = 0.035;
/** Where the title's sticky run begins, vh below the gap's top (_HighPlacesHaze.astro uses it). */
export const INTRO_TOP_VH = 20;

const TIER_MP = [2.5, 1.8, 1.3, 0.9, 2.5];
const NARROW = '(max-width: 959px)';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

// --- the timeline ------------------------------------------------------------------------------------------
// a: viewport heights scrolled since the gap's top met the foot of the window. G: the gap, in viewport heights.
// The gap's top leaves the top of the window at a = 1; its foot (the photograph's top) meets the foot of the
// window at a = G and the top of the window at a = G + 1.
export function timeline(G: number) {
  const cover = 1.14; // the layers' tops have gone up out of the window and the far one has closed
  const thinFrom = Math.max(cover + 0.44, G - 0.34);
  return {
    /** the air between the bands closes over this stretch */
    fillFrom: 1.03,
    cover,
    /** the ground turns under the cover */
    swapFrom: cover + 0.02,
    swapTo: cover + 0.1,
    /** the haze's own light turns, mist to afternoon */
    lightFrom: 1.0,
    lightTo: cover + 0.26,
    titleIn0: cover - 0.02,
    titleIn1: cover + 0.02,
    titleOut0: thinFrom + 0.06,
    titleOut1: thinFrom + 0.12,
    /** the thinning front sets out from above the window here... */
    thinFrom,
    /** the last of the haze, above the photograph and beside it, goes over this stretch */
    goneFrom: G + 0.5,
    end: G + 0.85,
  };
}
/** Half the front's width, viewport heights: the haze is whole this far below it, and gone this far above it and
 * FRONT_WAVE more (the front stands higher and lower along the window by that much: the shader's own number). */
const FRONT_HALF = 0.18;
const FRONT_WAVE = 0.05;
/** The thinning front's place in the window (0 top .. 1 foot) at a: it comes down from above the window, quickly
 * at first, so the pale ground shows at the top before the photograph comes in, then all but rests a third of
 * the way down, so the haze lasts while the photograph rises to meet it. It never goes back up. */
export function frontAt(a: number, tl: ReturnType<typeof timeline>, G: number) {
  const u = clamp((a - tl.thinFrom) / (G + 0.1 - tl.thinFrom), 0, 1);
  const v = clamp((a - (G + 0.1)) / 0.55, 0, 1);
  const from = -(FRONT_HALF + FRONT_WAVE);
  return from + (0.36 - from) * (1 - (1 - u) * (1 - u)) + 0.06 * v;
}

// --- colour ------------------------------------------------------------------------------------------------
export function lchToRgb([L, C, h]: Lch): RGB {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((x) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
    return clamp(v, 0, 1) * 255;
  }) as RGB;
}
const lum = (c: RGB) => {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const contrast = (a: RGB, b: RGB) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cssRgb = (c: RGB) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;

// The haze's colours, from the record. The frames' own blues are too deep to cover a window with (the far ridge
// of DSC_7805 is at lightness 0.61, the sky of DSC_7821 at 0.74): each keeps its hue and its chroma and is lifted
// to the lightness the haze is drawn at. A: the mist over the lake, cooler and dimmer. B: the afternoon's.
const HZ = record.colours.haze;
const ridge = HZ.DSC_7805.ridge_far.oklch as Lch;
const ridgeNear = HZ.DSC_7805.ridge_near.oklch as Lch;
const air = HZ.DSC_7805.valley_air.oklch as Lch;
const sky = HZ.DSC_7821.sky_high.oklch as Lch;
const horizon = HZ.DSC_7821.sky_horizon.oklch as Lch;
const ridge21 = HZ.DSC_7821.ridge_far.oklch as Lch;
const midHue = (a: number, b: number, t = 0.5) => a + (((b - a + 540) % 360) - 180) * t;
export const HAZE = {
  farA: lchToRgb([0.66, ridge[1], ridge[2]]),
  nearA: lchToRgb([0.83, sky[1] * 1.15, midHue(sky[2], ridge[2], 0.45)]),
  shadeA: lchToRgb([0.62, ridgeNear[1] * 0.9, ridgeNear[2]]),
  litA: lchToRgb([0.93, horizon[1] * 1.3, midHue(horizon[2], sky[2])]),
  farB: lchToRgb([0.765, ridge21[1] * 0.9, midHue(ridge21[2], air[2])]),
  nearB: lchToRgb([0.9, sky[1] * 0.88, sky[2]]),
  shadeB: lchToRgb([0.69, air[1], air[2]]),
  litB: lchToRgb([0.975, horizon[1], horizon[2]]),
} as const;
/** The dark ink on the haze: near-black in the haze's own hue. The pale one is for a record that drew it dark. */
const INK_DARK = lchToRgb([0.17, 0.03, ridge[2]]);
const INK_PALE: RGB = [246, 243, 237];
/** The darkest the haze is painted at a turn t: its shade (a band's unlit side). */
const hazeFloor = (t: number): RGB => mixRgb(HAZE.shadeA, HAZE.shadeB, t);
/** The title's ink for the haze under it at a turn t, and for the pale ground it leaves. */
export function titleInk(t: number, light: RGB): RGB {
  return Math.min(contrast(INK_DARK, hazeFloor(t)), contrast(INK_DARK, light)) >= 4.5 ? INK_DARK : INK_PALE;
}

// --- the record --------------------------------------------------------------------------------------------
const MEAN = record.mean;
/** 0 (dry: thin, broken far layers) .. 1 (wet: full ones), from the modelled relative humidity */
const DENSITY = clamp((MEAN.rh_pct - 20) / 60, 0, 1);
/** the layers drift along the horizon with the 10 m wind's east-west part (north up the page), never quite still */
const EAST = (MEAN.wind10.to_east_ms < 0 ? -1 : 1) * Math.max(0.7, Math.abs(MEAN.wind10.to_east_ms));
/** towards the light, in the picture: the sun's bearing with north up (west of south: from the left), from above */
const SUN = record.sun;
const LIGHT: [number, number] = (() => {
  const x = Math.sin((SUN.azimuth_deg * Math.PI) / 180) * Math.cos((SUN.altitude_deg * Math.PI) / 180);
  const y = -Math.sin((SUN.altitude_deg * Math.PI) / 180);
  const n = Math.hypot(x, y) || 1;
  return [x / n, y / n];
})();

// --- the layers --------------------------------------------------------------------------------------------
// In viewport heights. A moving layer's top line is at H * (1 + c - r * a) on screen, never above the gap's top
// plus its margin m; v is its drift, viewport heights a second at a wind of 1 m/s. The farthest layer is with the
// gap's top from the start (the haze comes up with the page), has the only solid body, and is the one the cover
// closes; the three nearer ones come up from under the foot of the window, each faster than the last, and stay
// banded all the way down.
interface Look {
  freq: number;
  alpha: number;
  amp: number;
  depth: number;
  contrast: number;
  soft: number;
  seed: number;
  stretch: number;
  tone: number;
  thin: number;
  /** the loose bands above its body: how far under its line the body begins */
  rise: number;
  /** how solid its body is, 0..1 */
  solid: number;
  /** how far the cover's fill closes it */
  fill: number;
  /** how much of its banding it keeps inside */
  keep: number;
}
const far = (x: number) => x * (0.7 + 0.3 * DENSITY);
const LAYERS: { r: number; c: number; m: number; v: number; look: Look }[] = [
  { r: 1, c: -0.3, m: 0.03, v: 0.004, look: { freq: 2.0, alpha: far(0.86), amp: 0.16, depth: 0.24, contrast: 2.0, soft: 0.6, seed: 0.13, stretch: 5.0, tone: 0, thin: (1 - DENSITY) * 0.1, rise: 0.04, solid: 1, fill: 1, keep: 0.35 } },
  { r: 1.02, c: 0.06, m: 0.03, v: 0.0065, look: { freq: 2.8, alpha: far(0.9), amp: 0.22, depth: 0.3, contrast: 1.9, soft: 0.6, seed: 0.41, stretch: 4.6, tone: 0.4, thin: (1 - DENSITY) * 0.08, rise: 0.08, solid: 0.5, fill: 0, keep: 0.85 } },
  { r: 1.2, c: 0.12, m: 0.03, v: 0.01, look: { freq: 3.8, alpha: far(0.96), amp: 0.22, depth: 0.26, contrast: 1.9, soft: 0.55, seed: 0.67, stretch: 4.0, tone: 0.72, thin: (1 - DENSITY) * 0.04, rise: 0.14, solid: 0.55, fill: 0, keep: 0.85 } },
  { r: 1.45, c: 0.32, m: 0.03, v: 0.014, look: { freq: 5.0, alpha: 1, amp: 0.2, depth: 0.22, contrast: 2.0, soft: 0.5, seed: 0.89, stretch: 3.6, tone: 1, thin: 0, rise: 0.16, solid: 0.6, fill: 0, keep: 0.85 } },
];
/** the still bank's top lines, viewport heights below the gap's top */
const STILL_LINES = [0.03, 0.07, 0.12, 0.16];
const STILL_CLOCK = 7.3;

export interface HazeOptions {
  /** the passage's stretch of the page */
  gap: HTMLElement;
  /** the title in it */
  title?: HTMLElement | null;
  /** lines pinned in the window that the haze passes behind (a sticky rail's): a selector, within the host */
  pinned?: string;
  /** the ground the passage rises from and the one it leaves, sRGB 0..255 */
  dark: RGB;
  light: RGB;
  /** report frame intervals to the room's governor (a lab page has no room loop to do it) */
  feedGovernor?: boolean;
  /** told when the passage's canvas starts and stops drawing: one heavy canvas at a time */
  onActive?: (active: boolean) => void;
}
export interface HazeHandle {
  destroy(): void;
  measure(): void;
  /** whether the passage's canvas is drawing */
  active(): boolean;
  /** what the passage is doing now (for the checks) */
  state(): Record<string, number | string | boolean>;
  /** draw now and read the canvas back: its least and mean alpha over the window (for the checks) */
  probe(): { min: number; mean: number; clear: number } | null;
}

interface Pinned {
  el: HTMLElement;
  /** its place in the window while its rail is stuck, px; NaN when it is not pinned at all */
  top: number;
  bottom: number;
  o: string;
  on: string;
}

export function mount(host: HTMLElement, options: HazeOptions): HazeHandle {
  const q = new URLSearchParams(location.search);
  const dbg = q.get('haze') ?? '';
  const pinP = /^(\d+(\.\d+)?|\.\d+)$/.test(dbg) ? clamp(Number(dbg), 0, 1) : null;
  const pinClock = q.has('hazeat') ? Number(q.get('hazeat')) || 0 : pinP !== null ? 40 : null;
  const { gap, title = null } = options;
  const gov = governor();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia(NARROW);
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };
  const off: HazeHandle = { destroy() {}, measure() {}, active: () => false, state: () => ({ mode: 'off' }), probe: () => null };
  if (dbg === 'off') {
    gap.dataset.hazeMode = 'off';
    return off;
  }

  // --- the two things in the host ----------------------------------------------------------------------------
  const panel = document.createElement('div');
  panel.setAttribute('aria-hidden', 'true');
  panel.dataset.hazePanel = '';
  panel.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;opacity:0';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.hazeCanvas = '';
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;z-index:0;pointer-events:none;display:block;visibility:hidden';
  canvas.width = canvas.height = 1;
  // the panel under every other ground layer; the canvas over them all, under the host's content
  host.prepend(panel);
  let firstContent: Element | null = panel.nextElementSibling;
  while (firstContent && firstContent.getAttribute('aria-hidden') === 'true') firstContent = firstContent.nextElementSibling;
  host.insertBefore(canvas, firstContent);
  const lightCss = cssRgb(options.light);

  // --- GL ------------------------------------------------------------------------------------------------------
  let gl: WebGLRenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let noise: WebGLTexture | null = null;
  let lost = false;
  const U: Record<string, WebGLUniformLocation | null> = {};
  const initGL = (): boolean => {
    try {
      gl = gl ?? (canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false }) as WebGLRenderingContext | null);
      if (!gl) return false;
      const g = gl;
      const program = (fs: string) => {
        const sh = (type: number, src: string) => {
          const s = g.createShader(type)!;
          g.shaderSource(s, src);
          g.compileShader(s);
          if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(`haze shader: ${g.getShaderInfoLog(s)}`);
          return s;
        };
        const p = g.createProgram()!;
        g.attachShader(p, sh(g.VERTEX_SHADER, VERT));
        g.attachShader(p, sh(g.FRAGMENT_SHADER, fs));
        g.bindAttribLocation(p, 0, 'aPos');
        g.linkProgram(p);
        if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(`haze program: ${g.getProgramInfoLog(p)}`);
        return p;
      };
      const buf = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      // bake the noise once
      const N = 1024;
      const bake = program(BAKE_FRAG);
      noise = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, noise);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.REPEAT);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      const fb = g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER, fb);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, noise, 0);
      g.viewport(0, 0, N, N);
      g.useProgram(bake);
      g.uniform2f(g.getUniformLocation(bake, 'uSize'), N, N);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.deleteFramebuffer(fb);
      g.deleteProgram(bake);
      // read small, a band is the mean of what is under it, not a sample of it
      g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      prog = program(FRAG);
      g.useProgram(prog);
      for (const u of ['uRes', 'uDpr', 'uVH', 'uTime', 'uNoise', 'uA', 'uB', 'uC', 'uD', 'uE', 'uFarA', 'uNearA', 'uShadeA', 'uLitA', 'uUnderA', 'uFarB', 'uNearB', 'uShadeB', 'uLitB', 'uUnderB', 'uTurn', 'uFill', 'uFront', 'uLight', 'uGlow', 'uFoot'])
        U[u] = g.getUniformLocation(prog, u);
      g.disable(g.BLEND);
      return true;
    } catch (e) {
      console.warn(e);
      return false;
    }
  };
  let ok = initGL();

  // --- layout: read when the page's layout changes, never on scroll ---------------------------------------------
  type Mode = 'live' | 'still' | 'plain';
  let mode: Mode = 'plain';
  let W = 0;
  let H = 0;
  let hostTop = 0;
  let hostW = 0;
  let gapTop = 0; // document px
  let gapH = 0;
  let G = GAP_VH / 100;
  let tl = timeline(G);
  let pinned: Pinned[] = [];
  let titleTop = 0; // where the sticky title rests, window px
  let titleH = 0;
  let titleLeft = 0;
  let titleW = 0;
  let stuckFrom = 0;
  let stuckTo = 0;
  let stillKey = '';
  let still = { canvasH: 0, fill0: 0, fill1: 0, turn0: 0, turn1: 0, title: 0, foot: 0, footFade: 0, groundFrom: 0, groundTo: 0 };
  let tier = gov.tier;
  let tierStill = gov.tier >= TIER_MAX;
  const aNow = () => (window.scrollY + H - gapTop) / Math.max(1, H);

  const wantMode = (): Mode => {
    if (!ok || lost) return 'plain';
    // the governor's last tier is taken only while the passage is off screen: the still bank and the moving one
    // cover different parts of it
    const t = gov.tier >= TIER_MAX;
    if (t !== tierStill) {
      const a = aNow();
      if (a <= -0.05 || a >= G + 1.05) tierStill = t;
    }
    return reduce.matches || narrow.matches || dbg === 'still' || tierStill ? 'still' : 'live';
  };

  const stickyOf = (el: HTMLElement): HTMLElement | null => {
    for (let p: HTMLElement | null = el; p && p !== host; p = p.parentElement) if (getComputedStyle(p).position === 'sticky') return p;
    return null;
  };

  const measure = () => {
    W = document.documentElement.clientWidth;
    H = window.innerHeight;
    const hr = host.getBoundingClientRect();
    hostTop = hr.top + window.scrollY;
    hostW = hr.width;
    mode = wantMode();
    gap.dataset.hazeMode = mode;
    gap.toggleAttribute('data-still', mode !== 'live');
    // (the attribute changes the title's place: read the layout after it)
    const gr = gap.getBoundingClientRect();
    gapTop = gr.top + window.scrollY;
    gapH = gr.height;
    G = gapH / Math.max(1, H);
    tl = timeline(G);

    // the lines pinned in the window: where each rests while its rail is stuck
    pinned = [];
    if (options.pinned) {
      for (const el of host.querySelectorAll<HTMLElement>(options.pinned)) {
        const st = stickyOf(el);
        const was = el.dataset.hazeOn ?? '';
        if (!st) {
          pinned.push({ el, top: NaN, bottom: NaN, o: '', on: was });
          continue;
        }
        const r = el.getBoundingClientRect();
        const sr = st.getBoundingClientRect();
        const rest = parseFloat(getComputedStyle(st).top) || 0;
        pinned.push({ el, top: r.top - sr.top + rest, bottom: r.bottom - sr.top + rest, o: el.style.opacity, on: was });
      }
    }

    if (mode === 'live') {
      panel.style.top = `${Math.round(gapTop - hostTop)}px`;
      panel.style.height = `${Math.round(gapH)}px`;
      panel.style.background = lightCss;
      if (title) {
        title.style.removeProperty('--haze-still-top');
        const cs = getComputedStyle(title);
        titleTop = parseFloat(cs.top) || 0;
        const r = title.getBoundingClientRect();
        titleH = r.height;
        titleLeft = r.left;
        titleW = r.width;
        // the sticky run: from the intro's top reaching the title's place to the gap's foot reaching its foot
        stuckFrom = 1 + (INTRO_TOP_VH / 100) - titleTop / H;
        stuckTo = G + 1 - (titleTop + titleH) / H;
      }
      Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', width: `${W}px`, height: `${H}px` });
      stillKey = '';
    } else {
      // the still bank, px below the gap's top: loose bands over the dark from the top, closing between fill0 and
      // fill1, the ground turning under the closed part, the title on it, and a foot above the photograph
      const tH = title ? title.getBoundingClientRect().height : 0;
      const fill0 = 0.42 * H;
      const fill1 = 0.62 * H;
      const titleAt = Math.round(Math.min(0.7 * H, Math.max(fill1 + 0.04 * H, gapH - tH - 0.34 * H)));
      const foot = Math.round(gapH - 0.08 * H);
      // (the foot's unevenness starts the fade up to 0.9 of its length sooner: the shader's own number)
      const footFade = Math.round(Math.min(0.24 * H, Math.max(0.12 * H, (foot - (titleAt + tH * 0.6)) / 1.9)));
      still = { canvasH: foot, fill0, fill1, turn0: fill1, turn1: fill1 + 0.3 * H, title: titleAt, foot, footFade, groundFrom: fill1 + 0.04 * H, groundTo: fill1 + 0.2 * H };
      if (title) title.style.setProperty('--haze-still-top', `${titleAt}px`);
      panel.style.top = `${Math.round(gapTop - hostTop)}px`;
      panel.style.height = `${Math.round(gapH)}px`;
      panel.style.opacity = '1';
      panel.style.background =
        mode === 'still'
          ? `linear-gradient(to bottom, transparent ${Math.round(still.groundFrom)}px, ${lightCss} ${Math.round(still.groundTo)}px)`
          : `linear-gradient(to bottom, transparent ${Math.round(0.12 * H)}px, ${lightCss} ${Math.round(gapH - 0.12 * H)}px)`;
      Object.assign(canvas.style, { position: 'absolute', left: '0', top: `${Math.round(gapTop - hostTop)}px`, width: `${Math.round(hr.width)}px`, height: `${still.canvasH}px` });
      if (title) {
        title.style.opacity = '1';
        title.style.color = cssRgb(titleInk(1, options.light));
        unfix();
      }
    }
    if (mode === 'plain') canvas.style.visibility = 'hidden';
  };

  // --- drawing ---------------------------------------------------------------------------------------------------
  let sized = '';
  const size = (w: number, h: number, mp: number) => {
    const k = Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt((mp * 1e6) / Math.max(1, w * h)));
    const bw = Math.max(1, Math.round(w * k));
    const bh = Math.max(1, Math.round(h * k));
    const key = `${bw}x${bh}`;
    if (key !== sized) {
      canvas.width = bw;
      canvas.height = bh;
      sized = key;
    }
    return bw / w;
  };
  const release = () => {
    if (sized !== '1x1') {
      canvas.width = canvas.height = 1;
      sized = '1x1';
    }
    canvas.style.visibility = 'hidden';
  };
  const rgb = (name: string, c: RGB) => gl!.uniform3f(U[name], c[0] / 255, c[1] / 255, c[2] / 255);
  interface Pic {
    lines: number[]; // each layer's top line, css px from the canvas's top
    drift: number[];
    thin: number[];
    lift: number[];
    time: number;
    turn: [number, number, number];
    fill: [number, number, number];
    front: [number, number, number];
    foot: [number, number];
    glow: number;
  }
  const draw = (w: number, h: number, dpr: number, pic: Pic) => {
    const g = gl!;
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(prog);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, noise);
    g.uniform1i(U.uNoise, 0);
    g.uniform2f(U.uRes, canvas.width, canvas.height);
    g.uniform1f(U.uDpr, dpr);
    g.uniform1f(U.uVH, H);
    g.uniform1f(U.uTime, pic.time);
    const A: number[] = [];
    const B: number[] = [];
    const C: number[] = [];
    const D: number[] = [];
    const E: number[] = [];
    LAYERS.forEach((l, i) => {
      E.push(pic.lift[i], 0, 0, 0);
      A.push(pic.lines[i], l.look.freq, pic.drift[i], pic.thin[i]);
      B.push(l.look.alpha, l.look.amp, l.look.depth, l.look.contrast);
      C.push(l.look.soft, l.look.seed, l.look.stretch, l.look.tone);
      D.push(l.look.rise, l.look.solid, l.look.fill, l.look.keep);
    });
    g.uniform4fv(U.uA, A);
    g.uniform4fv(U.uB, B);
    g.uniform4fv(U.uC, C);
    g.uniform4fv(U.uD, D);
    g.uniform4fv(U.uE, E);
    rgb('uFarA', HAZE.farA);
    rgb('uNearA', HAZE.nearA);
    rgb('uShadeA', HAZE.shadeA);
    rgb('uLitA', HAZE.litA);
    rgb('uUnderA', options.dark);
    rgb('uFarB', HAZE.farB);
    rgb('uNearB', HAZE.nearB);
    rgb('uShadeB', HAZE.shadeB);
    rgb('uLitB', HAZE.litB);
    rgb('uUnderB', options.light);
    g.uniform3f(U.uTurn, pic.turn[0], pic.turn[1], pic.turn[2]);
    g.uniform3f(U.uFill, pic.fill[0], pic.fill[1], pic.fill[2]);
    g.uniform3f(U.uFront, pic.front[0], pic.front[1], pic.front[2]);
    g.uniform2f(U.uLight, LIGHT[0], LIGHT[1]);
    // the sun, a wide brightness on its own side of the window, clear of the title
    g.uniform4f(U.uGlow, LIGHT[0] < 0 ? w * 0.2 : w * 0.8, h * 0.08, Math.max(w, h) * 0.5, pic.glow);
    g.uniform2f(U.uFoot, pic.foot[0], pic.foot[1]);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };

  /** The moving passage's picture at a and clock t (seconds). */
  const livePic = (a: number, t: number): Pic => {
    const gone = smooth((a - tl.goneFrom) / (tl.end - tl.goneFrom));
    return {
      lines: LAYERS.map((l) => H * Math.max(1 + l.c - l.r * a, 1 - a + l.m)),
      drift: LAYERS.map((l) => t * l.v * EAST),
      thin: LAYERS.map((l) => Math.max(l.look.thin, gone)),
      // once the gap's top has left the window each layer's top goes up past its line, out of sight, so the whole
      // window is under its body; its pattern stays where it was
      lift: LAYERS.map(() => clamp(4 * (a - 1), 0, 0.7)),
      time: t,
      turn: [smooth((a - tl.lightFrom) / (tl.lightTo - tl.lightFrom)), 0, 0],
      fill: [smooth((a - tl.fillFrom) / (tl.cover - tl.fillFrom)), -2e6, -1e6],
      front: a > tl.thinFrom ? [frontAt(a, tl, G) * H, FRONT_HALF * 2 * H, 1] : [-1e6, 1, 0],
      foot: [1e7, 1],
      glow: 0.8,
    };
  };
  const stillPic = (): Pic => ({
    lines: STILL_LINES.map((v) => v * H),
    drift: LAYERS.map(() => 0),
    thin: LAYERS.map((l) => l.look.thin),
    lift: LAYERS.map(() => 0),
    time: STILL_CLOCK,
    turn: [0, still.turn0, 1 / Math.max(1, still.turn1 - still.turn0)],
    fill: [1, still.fill0, still.fill1],
    front: [-1e6, 1, 0],
    foot: [still.foot, still.footFade],
    glow: 0.5,
  });

  // --- the lines pinned in the window -------------------------------------------------------------------------------
  const setPinned = (p: Pinned, f: number, ground: string) => {
    const o = f >= 0.999 ? '' : f <= 0.001 ? '0' : f.toFixed(3);
    if (o !== p.o) p.el.style.opacity = p.o = o;
    if (ground !== p.on) p.el.dataset.hazeOn = p.on = ground;
  };
  const livePinned = (a: number) => {
    const light = a >= (tl.swapFrom + tl.swapTo) / 2;
    // before the turn: each line goes ahead of the highest of the layers' lines, coming up under it
    const line = Math.min(...LAYERS.map((l) => H * Math.max(1 + l.c - l.r * a, 1 - a + l.m)));
    // after it: each comes back where the thinning front has left nothing over it, or when the last has gone
    const clear = a > tl.thinFrom ? (frontAt(a, tl, G) - FRONT_HALF - FRONT_WAVE) * H : -1e6;
    const gone = smooth((smooth((a - tl.goneFrom) / (tl.end - tl.goneFrom)) - 0.8) / 0.2);
    for (const p of pinned) {
      if (Number.isNaN(p.top)) {
        setPinned(p, 1, gapTop + gapH * 0.5 < window.scrollY ? 'light' : 'dark');
        continue;
      }
      const f = light ? Math.max(gone, smooth((clear - p.bottom) / (0.06 * H))) : 1 - smooth((p.bottom + 0.1 * H - line) / (0.1 * H));
      setPinned(p, f, light ? 'light' : 'dark');
    }
  };
  const stillPinned = () => {
    const y = window.scrollY - gapTop; // the window's top, px below the gap's top
    for (const p of pinned) {
      if (Number.isNaN(p.top)) {
        setPinned(p, 1, y > gapH * 0.5 ? 'light' : 'dark');
        continue;
      }
      if (mode === 'plain') {
        // a long turn of the ground and no bank: the line is away while the turn's middle passes under it
        const m = (y + (p.top + p.bottom) / 2) / Math.max(1, gapH);
        setPinned(p, Math.max(1 - smooth((m - 0.2) / 0.12), smooth((m - 0.68) / 0.12)), m > 0.5 ? 'light' : 'dark');
        continue;
      }
      const top = y + p.top;
      const bottom = y + p.bottom;
      const above = 1 - smooth((bottom + 0.1 * H - STILL_LINES[0] * H) / (0.1 * H));
      const below = smooth((top - (still.foot - still.footFade * 0.25)) / (0.08 * H));
      setPinned(p, Math.max(above, below), top > (still.groundFrom + still.groundTo) / 2 ? 'light' : 'dark');
    }
  };

  // --- the title ---------------------------------------------------------------------------------------------------
  let holdUntil = -1; // -1 armed, -2 spent until the scroll has left the title's stretch
  let titleO = -1;
  let titleA = NaN; // a at the last frame
  let fixed = false;
  let inkKey = '';
  let lastMs = 0;
  function unfix() {
    if (!title || !fixed) return;
    fixed = false;
    Object.assign(title.style, { position: '', left: '', width: '', top: '' });
    title.removeAttribute('data-held');
  }
  const fix = () => {
    if (!title || fixed) return;
    fixed = true;
    Object.assign(title.style, { position: 'fixed', left: `${titleLeft.toFixed(1)}px`, width: `${Math.ceil(titleW)}px`, top: `${titleTop.toFixed(1)}px` });
    title.setAttribute('data-held', '');
  };
  /** Sets the title for a; true while it still needs frames (a hold or a fade running). */
  const liveTitle = (a: number, ms: number): boolean => {
    if (!title) return false;
    const dt = lastMs ? Math.min(100, ms - lastMs) : 16;
    const s = smooth((a - tl.titleIn0) / (tl.titleIn1 - tl.titleIn0)) * (1 - smooth((a - tl.titleOut0) / (tl.titleOut1 - tl.titleOut0)));
    let o = s;
    let busy = false;
    // flung back up through its stretch (more than UP_FAST of a window a frame), it is not brought up at all: a
    // title seen for a tenth of a second on the way out is worse than none
    const flungUp = Number.isFinite(titleA) && a - titleA < -UP_FAST && titleO <= 0.001;
    titleA = a;
    if (flungUp) o = 0;
    else if (pinP === null) {
      if (s >= 0.999 && holdUntil === -1) holdUntil = ms + HOLD_MS;
      // (a visitor going back up past the passage's top is leaving it: the hold ends there, and nothing pale is
      // held over the dark rows above)
      if (holdUntil > 0 && ms < holdUntil && a >= stuckFrom) {
        // held: whole, and where the page has run on past the passage, at the same place in the window
        o = 1;
        busy = true;
        if (a > stuckTo) fix();
        else unfix();
      } else if (holdUntil > 0 || holdUntil === -2) {
        // released: it goes to what the scroll says at a bounded pace, then is the scroll's again
        holdUntil = -2;
        const cur = titleO < 0 ? s : titleO;
        o = cur + clamp(s - cur, -dt / FADE_MS, dt / FADE_MS);
        if (Math.abs(o - s) < 0.001) {
          o = s;
          unfix();
          if (s <= 0.001) holdUntil = -1;
        } else busy = true;
      }
    }
    if (o !== titleO) {
      titleO = o;
      title.style.opacity = o >= 0.999 ? '1' : o <= 0.001 ? '0' : o.toFixed(3);
      title.style.visibility = o <= 0.001 ? 'hidden' : 'visible';
    }
    const ink = titleInk(smooth((a - tl.lightFrom) / (tl.lightTo - tl.lightFrom)), options.light);
    const key = ink.join(',');
    if (key !== inkKey) {
      inkKey = key;
      title.style.color = cssRgb(ink);
    }
    return busy;
  };

  // --- frames ------------------------------------------------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let clock = 0;
  let frames = 0;
  let drawing = false;
  let skip = false;
  let visible = !document.hidden;
  let dprNow = 1;
  let lastA = NaN;
  const setActive = (v: boolean) => {
    if (v === drawing) return;
    drawing = v;
    options.onActive?.(v);
  };
  const frame = (ms: number) => {
    raf = 0;
    if (!visible) return;
    if (gov.tier !== tier) {
      tier = gov.tier;
      if (wantMode() !== mode) measure();
      sized = sized === '1x1' ? sized : '';
    } else if (wantMode() !== mode) measure();
    const a = aNow();
    lastA = a;

    if (mode !== 'live') {
      // a still: the bank is drawn once per layout; a frame only moves the pinned lines
      if (mode === 'still') {
        const key = `${W}x${H}x${Math.round(gapH)}x${still.canvasH}`;
        if (key !== stillKey && a > -1 && a < G + 2) {
          const dpr = size(hostW || W, still.canvasH, TIER_MP[0]);
          draw(hostW || W, still.canvasH, dpr, stillPic());
          dprNow = dpr;
          canvas.style.visibility = 'visible';
          stillKey = key;
          frames++;
        } else if (stillKey && (a <= -2 || a >= G + 3)) {
          release();
          stillKey = '';
        }
      }
      stillPinned();
      const g = window.scrollY - gapTop + H * 0.5 > (still.groundFrom + still.groundTo) / 2 ? 'light' : 'dark';
      if (host.dataset.hazeGround !== g) host.dataset.hazeGround = g;
      last = 0;
      lastMs = 0;
      return;
    }

    // (its memory from a window before the passage; let go as soon as the last of it has gone, when the ground's
    // own canvas takes over)
    const near = a > -1 && a < tl.end + 0.02;
    const onScreen = a > -0.03 && a < tl.end;
    // the ground under it turns under the cover
    const swap = smooth((a - tl.swapFrom) / (tl.swapTo - tl.swapFrom));
    const so = swap >= 0.999 ? '1' : swap <= 0.001 ? '0' : swap.toFixed(3);
    if (panel.style.opacity !== so) panel.style.opacity = so;
    const ground = swap > 0.5 ? 'light' : 'dark';
    if (host.dataset.hazeGround !== ground) host.dataset.hazeGround = ground;
    livePinned(a);
    const titleBusy = liveTitle(a, ms);
    lastMs = ms;

    if (!near) release();
    if (!onScreen) {
      if (drawing) {
        gl!.viewport(0, 0, canvas.width, canvas.height);
        gl!.clearColor(0, 0, 0, 0);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        canvas.style.visibility = 'hidden';
      }
      setActive(false);
      last = 0;
      if (titleBusy) wake();
      return;
    }
    setActive(true);
    const now = ms / 1000;
    const dtReal = last ? now - last : 0;
    if (options.feedGovernor && last && pinClock === null) gov.frame(dtReal * 1000, ms);
    last = now;
    // tier 3: every other frame
    skip = tier >= 3 && !skip;
    if (!skip) {
      if (pinClock === null) clock += Math.min(0.1, dtReal) * (tier >= 3 ? 2 : 1);
      dprNow = size(W, H, TIER_MP[clamp(tier, 0, 3)]);
      draw(W, H, dprNow, livePic(a, pinClock ?? clock));
      canvas.style.visibility = 'visible';
      frames++;
    }
    wake();
  };
  function wake() {
    if (!raf && visible) raf = requestAnimationFrame(frame);
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    lastMs = 0;
  };

  // --- wiring ------------------------------------------------------------------------------------------------------
  const relayout = () => {
    measure();
    stillKey = '';
    wake();
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(relayout));
  ro.observe(host);
  ro.observe(gap);
  cleanup.push(() => ro.disconnect());
  on(window, 'resize', relayout);
  on(window, 'load', () => requestAnimationFrame(relayout));
  on(window, 'scroll', wake, { passive: true });
  on(document, 'visibilitychange', () => {
    visible = !document.hidden;
    if (visible) wake();
    else stop();
  });
  on(reduce, 'change', relayout);
  on(narrow, 'change', relayout);
  gov.onChange(() => wake());
  on(canvas, 'webglcontextlost', (e: Event) => {
    e.preventDefault();
    lost = true;
    relayout();
  });
  on(canvas, 'webglcontextrestored', () => {
    lost = false;
    ok = initGL();
    sized = '';
    relayout();
  });

  measure();
  // one draw into the one-pixel canvas now, so the first frame of the passage does not wait for the graphics
  // card to build the shader
  if (ok && gl && (mode as Mode) === 'live') {
    try {
      draw(1, 1, 1, livePic(1.3, 0));
    } catch {
      /* the passage draws it again when it is reached */
    }
  }
  if (pinP !== null) {
    // the debug pin: put the page at that share of the passage
    history.scrollRestoration = 'manual';
    const go = () => {
      measure();
      window.scrollTo({ top: Math.round(gapTop - H + pinP * (G + 1) * H), behavior: 'instant' as ScrollBehavior });
      wake();
    };
    go();
    on(window, 'load', () => setTimeout(go, 60));
  }
  wake();

  return {
    destroy() {
      stop();
      for (const fn of cleanup) fn();
      unfix();
      for (const p of pinned) {
        p.el.style.removeProperty('opacity');
        delete p.el.dataset.hazeOn;
      }
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      panel.remove();
    },
    measure: relayout,
    active: () => drawing,
    state() {
      const a = aNow();
      return {
        mode,
        tier,
        a: Math.round(a * 1000) / 1000,
        G: Math.round(G * 1000) / 1000,
        drawing,
        running: raf !== 0,
        frames,
        canvas: `${canvas.width}x${canvas.height}`,
        mp: Math.round((canvas.width * canvas.height) / 1e4) / 100,
        density: Math.round(dprNow * 100) / 100,
        ground: host.dataset.hazeGround ?? '',
        panel: panel.style.opacity,
        title: titleO,
        held: fixed,
        hold: holdUntil,
        clock: Math.round((pinClock ?? clock) * 100) / 100,
        lastA: Math.round(lastA * 1000) / 1000,
        rh: MEAN.rh_pct,
        thickness: Math.round(DENSITY * 100) / 100,
        drift: `${(LAYERS[3].v * EAST * H).toFixed(1)} px/s (near), ${(LAYERS[0].v * EAST * H).toFixed(1)} (far)`,
        timeline: Object.entries(tl).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '),
        ink: inkKey,
      };
    },
    probe() {
      if (!gl || mode !== 'live' || !drawing) return null;
      const a = aNow();
      draw(W, H, dprNow, livePic(a, pinClock ?? clock));
      const w = canvas.width;
      const h = canvas.height;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let min = 255;
      let sum = 0;
      let clear = 0;
      for (let i = 3; i < px.length; i += 4) {
        const v = px[i];
        if (v < min) min = v;
        if (v < 250) clear++;
        sum += v;
      }
      return { min, mean: Math.round((sum / (w * h)) * 10) / 10, clear: Math.round((clear / (w * h)) * 1e5) / 1e5 };
    },
  };
}
