// Florence's ground: one WebGL canvas laid in the page (as Jerusalem's is, _candles-ground.ts), from the head of the
// Duomo's track to 0.6 of a screen below Florence's last photograph. It draws, for the page's place in the frame it is
// drawn in and for nothing else (the eye's height is a pure function of scrollY: Jack's condition, October 7, 2026):
//
//   the descent   the cathedral from the bell tower (_florence-mesh.ts, _florence-glsl.ts FAR), in true perspective
//                 for an eye that comes down the tower's east side as the page goes down: from above the lantern's
//                 cross, past the lantern and its visitors, the dome's shoulders, the drum and its round windows, to
//                 the height of the nave's ridge. descent() below is that function: steep at the head (the dome goes
//                 up the window at about the page's own speed), easing without a kink (its rate is continuous) into
//                 the wall's rate, one metre for PX_PER_M px of page, which it has reached as the near gallery
//                 enters the window's foot and keeps from there on.
//   the gallery   the corbelled gallery that crowns the south aisle's wall, at the room's wall scale and through the
//                 room's own camera (_elevator.ts: level, WALL_M off the wall, the eye at the window's middle): seen from
//                 above as it enters, then from below, coming up to take the far view piece by piece.
//   the cladding  under it, page-anchored, the flank's three marbles: the ground of every Florence photograph, in
//                 that afternoon's sun at the head and in the piazza's shade toward the foot.
//   the sky       at infinity: it does not ride the page.
//
// THE FAR LENS (the licence is Jack's: the passage need not be wholly logical; the camera ends facing the
// flank). The far view keeps the old composition's bearing and its upright uprights: the axis looks from the tower
// toward the dome's axis, bearing 72.5°, level, the frame raised (a view camera's rising front) so that the eye's
// level stands at FAR_HORIZON of the window's height; its focal length is FAR_FOCAL_H window heights (1,680 px in a
// window 1,200 high: 48° across 2,000 px), or less in a narrow window so that the dome is DOME_SHARE of the scene's
// width; the dome's axis stands in the middle of the scene (the window right of the rail). The near gallery and the
// cladding are the room's camera exactly (FOCAL_PX, the eye at the window's middle). The two do not share a lens or a
// bearing, and the eye is EYE_END m up (about the nave's ridge) when the gallery, which in the building stands 28 to
// 30 m up, comes to it: that turn to the flank is the licence. Both go down at one rate, descent()'s.
//
// STILL (reduced motion, tier 4, a window under 960 px): nothing is moved by the scroll but the page. The far view is
// one composition (the dome whole) laid in the page as a picture a window high, directly over the gallery; the gallery
// is drawn from one height; cloud and visitors stand where they are at STILL_T.
//
// Budget: one canvas of at most RENDER_PX, idle off screen and whenever neither the page nor its own clock moves it
// (under the photographs nothing here has a clock); the governor's tiers lower its scale. Debug: ?t=<s> pins the
// clock, ?tier=0..4, ?fpx=<megapixels> the canvas's budget. window.__duomo.state() says what was drawn.
import { governor } from '../../../components/room/governor';
import { FOCAL_PX, PX_PER_M, WALL_M, registerShaftGround } from './_elevator';
import { ARC_OFF, ARC_R, EYE, LANTERN_TOP, PLATFORM, PLATFORM_R, RANGE, SPRING, domeSpan, sunVector, type V3 } from './_duomo-model';
import { buildFarMesh, galleryAt, NAVE, STRIDE, type FarMesh } from './_florence-mesh';
import { DEPTH_FS, FAR_FS, FAR_VS, FOLK_FS, FOLK_VS, NEAR_FS, QUAD_VS, SKY_FS } from './_florence-glsl';
import { lite } from './_titles';

/** The eye's level in the far view, as a share of the window's height from its top. */
export const FAR_HORIZON = 0.8;
/** The far lens: at most this many window heights (the dome whole fits the window), and the dome at most this share of the scene's width. */
export const FAR_FOCAL_H = 1.4;
export const DOME_SHARE = 0.72;
/** The eye's height (m) when the near gallery enters the window's foot: a little over the nave's ridge (46.4 m). */
export const EYE_END = 47.5;
/** The gallery: how far its slab stands out, and its string course's foot under its top (m; the shader's OUT and CFOOT). */
export const GALLERY = { out: 0.62, foot: 0.94 } as const;
/** From the gallery's top down to the first photograph's top (m): the gallery, the inlaid frieze, a hand of marble. */
export const GALLERY_OVER_FIRST = 1.31;
/** The marble below Florence's last photograph, in screens, and its going at its foot (the room's gap is under it). */
export const FOOT_SCREENS = 0.6;
export const FOOT_FADE = 0.2;
/** The piazza's shade: its edge stands this many screens above the last photograph's foot at the window's left, and rises this many px per px to the right. */
export const SHADE = { above: 0.34, slant: -0.055, soft: 0.085 } as const;

const RENDER_PX = 2.9e6;
const MARGIN = 0.1;
const STILL_T = 30;
const TIER_K = [1, 0.85, 0.7, 0.6, 0.6];
const SHADOW_SIZE = 2560;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface FlorenceLayout {
  /** the track's top, document px, and its left edge in the window */
  trackTop: number;
  trackLeft: number;
  /** the first photograph's top and the last photograph's foot, document px */
  firstPhoto: number;
  foot: number;
  /** the rail's width (0 where there is no rail) */
  rail: number;
  /** a label among Florence's rows: its document rows (a plain course of marble goes under it), or null */
  band: [number, number] | null;
  /** the title's box while pinned, at its own width: its foot and its right edge, window px (the dome is kept clear of it) */
  titleBottom: number;
  titleRight: number;
  /** the upright gaps between photographs and beside their column, window px (the panels' borders keep out of them) */
  gutters?: [number, number][];
}
export interface FlorenceOptions {
  /** the track: the canvas is hung from it, under its own words (it must be positioned and stack its own) */
  track: HTMLElement;
  layout: () => FlorenceLayout;
  /** the sun at the photograph that lights the scene (degrees) */
  sun: { azimuth: number; altitude: number };
  /** true where no room loop feeds the governor (the lab page) */
  reportFrames?: boolean;
}
export interface FlorencePlan {
  f: number;
  cx: number;
  horizon: number;
  /** the gallery's top, document px */
  galleryTop: number;
  /** offsets into the track (px of scroll past its top): the cross at the window's foot, the easing's start, the gallery at the window's foot */
  sCross: number;
  sEase: number;
  sWall: number;
  /** the steep rate, m of eye per px of page, and as px of dome per px of page */
  rate: number;
  domeSpeed: number;
  eyeStart: number;
  /** the still composition: the eye's height, and the document row of the top of its window-high picture */
  eyeStill: number;
  stillTop: number;
  /** the title: on from this scrollY (the lantern in the window) until this one (the gallery coming near its lines); in the still, its own two */
  titleFrom: number;
  titleUntil: number;
  /** how far right the title may reach, window px */
  titleRight: number;
  /** how far along the wall the panels are stepped, m */
  panelStep: number;
}
export interface FlorenceHandle {
  wake(): void;
  render(): void;
  relayout(): void;
  looping(): boolean;
  plan(): FlorencePlan;
  still(): boolean;
  /** the eye's height (m) for a scrollY */
  eyeAt(scrollY: number): number;
  /** the luminance painted behind the rail's column at a document row now (what is registered for the rail's inks) */
  lumAt(docY: number): number | null;
  state(): Record<string, unknown>;
  destroy(): void;
}

/**
 * Where the plain pier under the rail ends and the gallery, the frieze and the panels begin (px from the window's
 * left; 0 where there is no rail). The gallery's slab stands out toward the eye, so its end is seen farther from the
 * window's middle than it is on the wall: it begins far enough right that even its nearest edge keeps off the rail.
 */
export function pierEdge(rail: number, W: number): number {
  return rail > 0 ? W / 2 + ((rail + 14 - W / 2) * (WALL_M - GALLERY.out)) / WALL_M + 6 : 0;
}

/** The corner arc's distance from the axis at a height (m). */
function domeRadius(z: number): number {
  const sn = clamp((z - SPRING) / ARC_R, 0, 0.999);
  return Math.max(0, ARC_R * Math.sqrt(1 - sn * sn) - ARC_OFF);
}

/** Where things stand for a layout and a window: the lens, the descent's three offsets and its rate, the still, the title. */
export function planFor(g: FlorenceLayout, W: number, vh: number): FlorencePlan {
  const sceneW = Math.max(240, W - g.rail);
  const f = Math.min((DOME_SHARE * sceneW) / domeSpan(), FAR_FOCAL_H * vh);
  const cx = g.rail + sceneW / 2;
  const horizon = FAR_HORIZON * vh;
  const m = f / RANGE;
  const galleryTop = g.firstPhoto - Math.round(GALLERY_OVER_FIRST * PX_PER_M);
  // the gallery's nearest edge is at the window's foot when its top on the wall plane stands this far down the window
  const near = 0.5 + (0.5 * (WALL_M - GALLERY.out)) / WALL_M;
  const sWall = galleryTop - g.trackTop - near * vh - 24;
  const sCross = -0.5 * vh;
  const eyeStart = LANTERN_TOP + (vh - horizon) / m;
  const w = 0.5 * (sWall - sCross);
  const sEase = sWall - w;
  const A = Math.max(0, (eyeStart - EYE_END - (sWall - sCross) / PX_PER_M) / ((2 / 3) * w + (sEase - sCross)));
  // the still: the dome whole, the cross near the window's top if the lens lets it
  const lower = LANTERN_TOP - (horizon - 0.06 * vh) / m, upper = SPRING + (0.95 * vh - horizon) / m;
  const eyeStill = upper < lower ? lower : clamp(66, lower, upper);
  // (the gallery in the still is seen from 0.35 m under its top: its near edge then stands 38 px over its place on the wall)
  const lift = 0.35 * PX_PER_M * (WALL_M / (WALL_M - GALLERY.out) - 1);
  const stillTop = galleryTop - lift + 6 - vh;
  const plan: FlorencePlan = { f, cx, horizon, galleryTop, sCross, sEase, sWall, rate: A + 1 / PX_PER_M, domeSpeed: (A + 1 / PX_PER_M) * m, eyeStart, eyeStill, stillTop, titleFrom: 0, titleUntil: 0, titleRight: 0, panelStep: 0.08 };
  // The title: from the lantern standing in the window (its cross 55% down it) until the dome's shoulder comes within
  // 1.6 m of its lines' foot (or the gallery's edge within 48 px of them, if that is sooner). Its lines keep left of the
  // lantern's gallery: in a narrow window they are narrowed for that.
  const scrollAt = (eye: number) => {
    let lo = sCross, hi = sWall + 0.6 * vh;
    for (let i = 0; i < 44; i++) {
      const mid = (lo + hi) / 2;
      if (descent(plan, mid) > eye) lo = mid;
      else hi = mid;
    }
    return g.trackTop + hi;
  };
  plan.titleFrom = scrollAt(LANTERN_TOP - (horizon - 0.55 * vh) / m);
  plan.titleRight = Math.min(g.titleRight, cx - (PLATFORM_R + 1 + 1.6) * m - 16);
  const clearR = (cx - plan.titleRight - 16) / m - 1.6;
  let za = SPRING, zb = PLATFORM;
  for (let i = 0; i < 30; i++) {
    const zm = (za + zb) / 2;
    if (domeRadius(zm) > clearR) za = zm;
    else zb = zm;
  }
  const eyeClear = zb - (horizon - (g.titleBottom + 14)) / m + 0.8;
  const byGallery = galleryTop - 0.5 * vh - ((g.titleBottom + 48 - 0.5 * vh) * (WALL_M - GALLERY.out)) / WALL_M;
  plan.titleUntil = Math.max(plan.titleFrom + 1, Math.min(byGallery, scrollAt(eyeClear)));
  // The panels' place along the wall: the step (of the 1.24 m module) at which their upright borders and fine lines
  // lie least in the gaps between photographs (the shader's PM, ST, BW and line).
  if (g.gutters?.length && g.rail > 0) {
    const PM = 1.24 * PX_PER_M, pier = pierEdge(g.rail, W);
    const bands: [number, number][] = [[0.2, 0.25], [1.19, 1.24], [0.363, 0.377], [1.063, 1.077]].map(([a, b]) => [a * PX_PER_M - 5, b * PX_PER_M + 5]);
    let best = Infinity, at = 0.08 * PX_PER_M;
    for (let off = 0; off < PM; off += 2) {
      let hit = 0;
      for (const [gl, gr] of g.gutters) {
        for (const [ba, bb] of bands) {
          // the border's places are pier + off + n * PM + [ba, bb]: the nearest to this gap
          const n = Math.floor((gl - pier - off - bb) / PM) + 1;
          for (const k of [n - 1, n, n + 1]) {
            const x0 = pier + off + k * PM + ba, x1 = pier + off + k * PM + bb;
            hit += Math.max(0, Math.min(gr, x1) - Math.max(gl, x0));
          }
        }
      }
      if (hit < best - 1e-6) {
        best = hit;
        at = off;
      }
    }
    plan.panelStep = at / PX_PER_M;
  }
  return plan;
}

/**
 * The eye's height (m above the pavement) for an offset into the track (px of scroll past its top). Pure: nothing but
 * the offset and the layout goes into it. Its rate (m of eye per px of page) is the steep rate up to sEase, then
 * steep * (1 - t²) + the wall's rate across the easing (t from 0 at sEase to 1 at sWall), then the wall's rate: the
 * rate is continuous everywhere (no kink in the picture's speed), leaves the steep run without a jolt and runs
 * straight in to the wall's rate, so the picture is not left nearly still for long before the gallery arrives.
 */
export function descent(p: FlorencePlan, s: number): number {
  const A = p.rate - 1 / PX_PER_M;
  const w = p.sWall - p.sEase;
  let e = 0;
  if (s < p.sEase) e = A * ((2 / 3) * w + p.sEase - s);
  else if (s < p.sWall) {
    const t = (s - p.sEase) / w;
    e = A * w * (2 / 3 - t + t ** 3 / 3);
  }
  return EYE_END - (s - p.sWall) / PX_PER_M + e;
}

// --- the sky's and the marble's luminance, for the rail's inks (mirrors the shaders) ---------------------------------------
const lin8 = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum8 = (r: number, g: number, b: number) => 0.2126 * lin8(r) + 0.7152 * lin8(g) + 0.0722 * lin8(b);
const SKY_STOPS: [number, number][] = [[0.62, lum8(0, 47, 105)], [0.4, lum8(1, 60, 117)], [0.22, lum8(8, 72, 123)], [0.11, lum8(28, 87, 130)], [0.05, lum8(56, 101, 133)], [0.03, lum8(50, 79, 102)], [0, lum8(80, 104, 121)], [-0.15, lum8(44, 68, 90)]];
function skyLum(te: number): number {
  if (te >= SKY_STOPS[0][0]) return SKY_STOPS[0][1];
  for (let i = 1; i < SKY_STOPS.length; i++) {
    if (te >= SKY_STOPS[i][0]) {
      const k = (te - SKY_STOPS[i][0]) / (SKY_STOPS[i - 1][0] - SKY_STOPS[i][0]);
      return SKY_STOPS[i][1] + (SKY_STOPS[i - 1][1] - SKY_STOPS[i][1]) * k;
    }
  }
  return SKY_STOPS[SKY_STOPS.length - 1][1];
}
/** The pier's marble under the rail, in the sun and in the piazza's shade, and the nave's roof where it comes up behind
 *  the rail (relative luminance, the medians of painted pixels in headless frames at 2000 by 1200, October 7, 2026). */
export const PIER_LUM = { sun: 0.58, shade: 0.36, roof: 0.1 };

function program(gl: WebGL2RenderingContext, vs: string, fs: string, attribs: string[]) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('florence shader: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('florence program: ' + gl.getProgramInfoLog(p));
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
type Prog = ReturnType<typeof program>;

interface Walker { a: number; v: number; coat: V3; phase: number; hair: V3; tall: number; dark: number }
const hex = (h: string): V3 => [0, 2, 4].map((i) => (parseInt(h.slice(1 + i, 3 + i), 16) / 255) ** 2.2) as V3;
const COATS = ['#24232a', '#3a2326', '#27303c', '#2c3329', '#4a3a2a', '#35323a', '#5c5850', '#3a2633', '#1e2228', '#6a2f2a'].map(hex);
const HAIR = ['#1c1614', '#2a1f18', '#6a5238', '#b8a88c', '#2a2a30'].map(hex);

export function mountFlorence(o: FlorenceOptions): FlorenceHandle {
  const none: FlorenceHandle = { wake() {}, render() {}, relayout() {}, looping: () => false, plan: () => planFor(o.layout(), innerWidth, innerHeight), still: () => true, eyeAt: () => 0, lumAt: () => null, state: () => ({ off: true }), destroy() {} };
  const q = new URLSearchParams(location.search);
  const pinT = q.has('t') && Number.isFinite(Number(q.get('t'))) ? Number(q.get('t')) : null;
  const budget = q.has('fpx') && Number(q.get('fpx')) > 0 ? Number(q.get('fpx')) * 1e6 : RENDER_PX;
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  // the canvas, laid in the page: hung from the track's top, under the track's own words and under every photograph
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.dataset.florenceGround = '';
  holder.style.cssText = 'position:absolute;z-index:-1;left:0;top:0;width:0;height:0;pointer-events:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;pointer-events:none;will-change:transform;visibility:hidden;';
  holder.appendChild(canvas);
  const glx = canvas.getContext('webgl2', { antialias: true, alpha: true, depth: true, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!glx) return none;
  const gl: WebGL2RenderingContext = glx;
  o.track.appendChild(holder);

  const sunDir = sunVector(o.sun.azimuth, o.sun.altitude);
  // the sun in the flank's own frame (x east along the wall, y up, z into it): the flank looks toward -y of the model
  const sunWall: V3 = [sunDir[0], sunDir[2], sunDir[1]];
  const fwd: V3 = [-EYE[0] / RANGE, -EYE[1] / RANGE, 0];
  const right: V3 = [fwd[1], -fwd[0], 0];

  // --- what is made once, ahead of need ------------------------------------------------------------------------------------
  let ready = false, failed = false;
  let sky: Prog, far: Prog, farCut: Prog, depthP: Prog, folk: Prog, near: Prog;
  let mesh: FarMesh;
  let quadVao: WebGLVertexArrayObject, farVao: WebGLVertexArrayObject, folkVao: WebGLVertexArrayObject;
  let folkBuf: WebGLBuffer;
  let shadowTex: WebGLTexture;
  const light = new Float32Array(16);
  const walkers: Walker[] = [];
  for (let i = 0; i < 46; i++) walkers.push({ a: hash(i, 1) * 2 * Math.PI, v: (hash(i, 2) < 0.5 ? -1 : 1) * (0.01 + 0.022 * hash(i, 3)), coat: COATS[Math.floor(hash(i, 4) * COATS.length)], phase: hash(i, 5) * 40, hair: HAIR[Math.floor(hash(i, 6) * HAIR.length)], tall: 0.9 + 0.16 * hash(i, 7), dark: hash(i, 8) });
  const folkData = new Float32Array(walkers.length * 12);

  function prepare(): void {
    if (ready || failed) return;
    try {
      sky = program(gl, QUAD_VS, SKY_FS, ['aPos']);
      near = program(gl, QUAD_VS, NEAR_FS, ['aPos']);
      far = program(gl, FAR_VS, FAR_FS.replace('#define CUTOUT 1', '#define CUTOUT 0'), ['aPos', 'aNrm', 'aUv', 'aMat']);
      farCut = program(gl, FAR_VS, FAR_FS, ['aPos', 'aNrm', 'aUv', 'aMat']);
      depthP = program(gl, FAR_VS, DEPTH_FS, ['aPos', 'aNrm', 'aUv', 'aMat']);
      folk = program(gl, FOLK_VS, FOLK_FS, ['aCorner', 'aAt', 'aCoat', 'aHair']);
    } catch (err) {
      console.error(err);
      failed = true;
      return;
    }
    const qb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(quadVao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // the cathedral
    mesh = buildFarMesh();
    farVao = gl.createVertexArray()!;
    gl.bindVertexArray(farVao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    const B = STRIDE * 4;
    [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 2, 32]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, B, off);
    });
    // the visitors: one card, drawn once for each
    folkVao = gl.createVertexArray()!;
    gl.bindVertexArray(folkVao);
    const cb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    folkBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, folkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, folkData.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    // the sun's view of it, once: the shadow map
    const l = sunDir;
    const rl = Math.hypot(l[0], l[1]);
    const r: V3 = [l[1] / rl, -l[0] / rl, 0];
    const u: V3 = [l[1] * r[2] - l[2] * r[1], l[2] * r[0] - l[0] * r[2], l[0] * r[1] - l[1] * r[0]];
    const ext = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
    for (let i = 0; i < 8; i++) {
      const p: V3 = [i & 1 ? mesh.max[0] : mesh.min[0], i & 2 ? mesh.max[1] : mesh.min[1], i & 4 ? mesh.max[2] : mesh.min[2]];
      [r, u, l].forEach((ax, k) => {
        const d = p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2];
        ext[k][0] = Math.min(ext[k][0], d);
        ext[k][1] = Math.max(ext[k][1], d);
      });
    }
    const sx = 2 / (ext[0][1] - ext[0][0]), sy = 2 / (ext[1][1] - ext[1][0]), sz = -2 / (ext[2][1] - ext[2][0]);
    // (column-major)
    light.set([sx * r[0], sy * u[0], sz * l[0], 0, sx * r[1], sy * u[1], sz * l[1], 0, sx * r[2], sy * u[2], sz * l[2], 0, -1 - sx * ext[0][0], -1 - sy * ext[1][0], 1 - sz * ext[2][0], 1]);
    const size = Math.min(SHADOW_SIZE, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    shadowTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.viewport(0, 0, size, size);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.5, 6);
    gl.useProgram(depthP.p);
    gl.uniformMatrix4fv(depthP.u.uProj, false, light);
    gl.bindVertexArray(farVao);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    shadowSize = size;
    ready = true;
  }
  let shadowSize = SHADOW_SIZE;

  // --- where things stand ---------------------------------------------------------------------------------------------------
  let geo = o.layout();
  let W = 0, vh = 0, BH = 0, px = 1, tierSeen = -1;
  let plan = planFor(geo, innerWidth, innerHeight);
  function size(): void {
    W = document.documentElement.clientWidth || innerWidth;
    vh = innerHeight;
    BH = Math.round(vh * (1 + 2 * MARGIN));
    const dpr = Math.min(devicePixelRatio || 1, lite() ? 2 : 8);
    tierSeen = gov.tier;
    px = Math.min(dpr, Math.sqrt(budget / Math.max(1, W * BH))) * TIER_K[Math.min(4, gov.tier)];
    const cw = Math.max(2, Math.round(W * px)), ch = Math.max(2, Math.round(BH * px));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${BH}px`;
    canvas.style.left = `${(-geo.trackLeft).toFixed(1)}px`;
    plan = planFor(geo, W, vh);
  }
  const isStill = () => rm.matches || gov.tier >= 4 || lite();
  const end = () => geo.foot + FOOT_SCREENS * vh;

  // --- the frame ------------------------------------------------------------------------------------------------------------
  const t0 = performance.now();
  let raf = 0, lastDraw = 0, lastY = NaN, lastNow = 0, shown = false;
  let drawn: Record<string, unknown> = {};
  const proj = new Float32Array(16);
  // the GPU's own time for a frame, where the browser gives it
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  let query: WebGLQuery | null = null, gpuMs = -1, gpuMax = -1;

  function frame(now: number): void {
    raf = 0;
    if (document.hidden) return;
    const y = window.scrollY;
    if (innerHeight !== vh || (document.documentElement.clientWidth || innerWidth) !== W || gov.tier !== tierSeen) size();
    const bandTop = Math.round(y) - Math.round(MARGIN * vh);
    const mine = bandTop + BH > geo.trackTop && bandTop < end();
    // made ahead: once the track is within three screens
    if (!ready && !failed && y + 4 * vh > geo.trackTop && y < end() + vh) prepare();
    if (!mine || !ready) {
      if (shown) {
        shown = false;
        canvas.style.visibility = 'hidden';
      }
      lastNow = 0;
      return;
    }
    const still = isStill();
    const s = y - geo.trackTop;
    const topWin = bandTop - y;
    // the near gallery, through the room's camera
    const ycWin = plan.galleryTop - y;
    const eyeRow = still ? ycWin + 0.35 * PX_PER_M : vh / 2;
    const K = WALL_M / (WALL_M - GALLERY.out);
    const edgeTop = eyeRow + (ycWin - eyeRow) * K;
    const nearTop = Math.min(edgeTop, ycWin);
    const farFoot = Math.max(edgeTop, ycWin);
    const farOn = farFoot > topWin;
    const nearOn = nearTop < topWin + BH;
    // its own clock: only the far view has one
    const moving = farOn && !still && pinT === null;
    if (moving) raf = requestAnimationFrame(frame);
    if (o.reportFrames && moving && lastNow) gov.frame(now - lastNow, now);
    lastNow = moving ? now : 0;
    if (y === lastY && moving && now - lastDraw < 31) return;
    lastY = y;
    lastDraw = now;
    const started = performance.now();
    const t = pinT ?? (still ? STILL_T : STILL_T + (now - t0) / 1000);
    if (!shown) {
      shown = true;
      canvas.style.visibility = 'visible';
    }
    canvas.style.transform = `translate3d(0,${bandTop - Math.round(geo.trackTop)}px,0)`;

    if (tq && query === null && !gl.getParameter(tq.GPU_DISJOINT_EXT)) {
      query = gl.createQuery();
      gl.beginQuery(tq.TIME_ELAPSED_EXT, query!);
    }
    const cw = canvas.width, ch = canvas.height;
    const rows = (r0: number, r1: number) => {
      // a band of the window's rows as a scissor box
      const a = clamp((r0 - topWin) / BH), b = clamp((r1 - topWin) / BH);
      gl.scissor(0, Math.floor(ch * (1 - b)), cw, Math.max(0, Math.ceil(ch * (1 - a)) - Math.floor(ch * (1 - b))));
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    const lineT = geo.trackTop - y; // above this row of the window nothing is mine
    let eye = 0, horizonWin = 0;
    if (farOn) {
      eye = still ? plan.eyeStill : descent(plan, s);
      horizonWin = still ? plan.horizon + (plan.stillTop - y) : plan.horizon;
      rows(lineT, farFoot + 1);
      // the sky
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(sky.p);
      gl.uniform2f(sky.u.uRes, cw, ch);
      gl.uniform1f(sky.u.uPx, px);
      gl.uniform1f(sky.u.uTop, topWin);
      gl.uniform1f(sky.u.uHoriz, horizonWin);
      gl.uniform1f(sky.u.uF, plan.f);
      gl.uniform1f(sky.u.uCx, plan.cx);
      gl.uniform1f(sky.u.uTime, t);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // the cathedral: a level camera at the eye's height, the frame raised so that its level is the horizon's row
      const E: V3 = [EYE[0], EYE[1], eye];
      const ax = (2 * plan.cx) / W - 1, bx = (2 * plan.f) / W;
      const ay = 1 - (2 * (horizonWin - topWin)) / BH, by = (2 * plan.f) / BH;
      const nearZ = 1.5, farZ = 700;
      const Az = (farZ + nearZ) / (farZ - nearZ), Bz = (-2 * farZ * nearZ) / (farZ - nearZ);
      const fE = fwd[0] * E[0] + fwd[1] * E[1], rE = right[0] * E[0] + right[1] * E[1];
      // rows of the matrix, written column-major
      const r0 = [bx * right[0] + ax * fwd[0], bx * right[1] + ax * fwd[1], 0, -(bx * rE + ax * fE)];
      const r1 = [ay * fwd[0], ay * fwd[1], by, -(ay * fE + by * E[2])];
      const r2 = [Az * fwd[0], Az * fwd[1], 0, -Az * fE + Bz];
      const r3 = [fwd[0], fwd[1], 0, -fE];
      for (let c = 0; c < 4; c++) {
        proj[c * 4] = r0[c];
        proj[c * 4 + 1] = r1[c];
        proj[c * 4 + 2] = r2[c];
        proj[c * 4 + 3] = r3[c];
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.colorMask(true, true, true, false);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.bindVertexArray(farVao);
      // what is solid all over first (nothing of it is thrown away per pixel), then what has openings cut in it
      for (const P of [far, farCut]) {
        gl.useProgram(P.p);
        gl.uniformMatrix4fv(P.u.uProj, false, proj);
        gl.uniformMatrix4fv(P.u.uLight, false, light);
        gl.uniform3f(P.u.uSun, sunDir[0], sunDir[1], sunDir[2]);
        gl.uniform3f(P.u.uEye, E[0], E[1], E[2]);
        gl.uniform1f(P.u.uShadowPx, 1 / shadowSize);
        gl.uniform1i(P.u.uShadow, 0);
        if (P === far) gl.drawElements(gl.TRIANGLES, mesh.solid, gl.UNSIGNED_INT, 0);
        else {
          gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
          gl.drawElements(gl.TRIANGLES, mesh.drawn - mesh.solid, gl.UNSIGNED_INT, mesh.solid * 4);
        }
      }
      gl.disable(gl.CULL_FACE);
      // the visitors on the gallery: each walks a while and stands a while at the rail, on its own count
      let n = 0;
      for (const w of walkers) {
        const cycle = 22 + (w.phase % 11);
        const u = (t + w.phase) % cycle;
        const walked = Math.floor((t + w.phase) / cycle) * cycle * 0.4 + Math.min(u, cycle * 0.4);
        const walking = u < cycle * 0.4;
        const p = galleryAt(w.a + w.v * walked);
        folkData.set([p[0], p[1], p[2], w.tall, w.coat[0], w.coat[1], w.coat[2], walking ? Math.sin((t + w.phase) * 4.6) : 0, w.hair[0], w.hair[1], w.hair[2], w.dark], n * 12);
        n++;
      }
      gl.useProgram(folk.p);
      gl.uniformMatrix4fv(folk.u.uProj, false, proj);
      gl.uniform3f(folk.u.uRight, right[0], right[1], 0);
      gl.uniform1f(folk.u.uSunSide, sunDir[0] * right[0] + sunDir[1] * right[1] >= 0 ? 1 : -1);
      gl.uniform1f(folk.u.uLit, 1);
      gl.bindVertexArray(folkVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, folkBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, folkData);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.DEPTH_TEST);
    }
    if (nearOn) {
      rows(Math.max(lineT, nearTop - 2), end() - y + 1);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(near.p);
      gl.uniform2f(near.u.uRes, cw, ch);
      gl.uniform1f(near.u.uPx, px);
      gl.uniform1f(near.u.uTop, topWin);
      gl.uniform2f(near.u.uWin, W, vh);
      gl.uniform1f(near.u.uYc, ycWin);
      gl.uniform1f(near.u.uEyeRow, eyeRow);
      gl.uniform1f(near.u.uPier, pierEdge(geo.rail, W));
      // (a window with no rail has the photographs' captions lying on the wall: it is plain marble all over there)
      gl.uniform1f(near.u.uPlain, geo.rail > 0 ? pierEdge(geo.rail, W) : W + 100);
      gl.uniform3f(near.u.uShade, geo.foot - SHADE.above * vh - y, SHADE.slant, SHADE.soft * vh);
      gl.uniform2f(near.u.uFade, end() - FOOT_FADE * vh - y, end() - y);
      if (geo.band) gl.uniform4f(near.u.uBand, geo.band[0] - y, geo.band[1] - y, 0, 1);
      else gl.uniform4f(near.u.uBand, 0, 0, 0, 0);
      gl.uniform1f(near.u.uFoot, geo.foot - y);
      gl.uniform1f(near.u.uPanel, plan.panelStep);
      gl.uniform3f(near.u.uSunW, sunWall[0], sunWall[1], sunWall[2]);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
    if (tq && query) {
      gl.endQuery(tq.TIME_ELAPSED_EXT);
      const qy = query;
      query = null;
      const poll = () => {
        if (gl.getQueryParameter(qy, gl.QUERY_RESULT_AVAILABLE)) {
          if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) {
            gpuMs = (gl.getQueryParameter(qy, gl.QUERY_RESULT) as number) / 1e6;
            gpuMax = Math.max(gpuMax, gpuMs);
          }
          gl.deleteQuery(qy);
        } else setTimeout(poll, 4);
      };
      setTimeout(poll, 4);
    }
    drawn = { s: Math.round(s), eye: farOn ? +eye.toFixed(3) : null, far: farOn, near: nearOn, still, t: +t.toFixed(2), ms: +(performance.now() - started).toFixed(2) };
  }
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const render = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastY = NaN;
    frame(performance.now());
  };
  const relayout = () => {
    geo = o.layout();
    size();
    lastY = NaN;
    wake();
  };

  // --- the rail's inks: what stands behind the rail's column at a document row, now ------------------------------------------
  const ground = {
    id: 'florence',
    lumAt(docY: number): number | null {
      if (!vh || docY < geo.trackTop || docY > end()) return null;
      const y = window.scrollY, still = isStill();
      const row = docY - y;
      const ycWin = plan.galleryTop - y;
      // (the rail's column is the plain pier from the gallery's top down: the gallery itself ends against it)
      if (row >= ycWin) {
        const k = smooth(-SHADE.soft * vh, SHADE.soft * vh, docY - (geo.foot - SHADE.above * vh + SHADE.slant * geo.rail * 0.5));
        // (at its foot the marble goes: where less than half of it is left, the ground is whatever lies under it)
        const left = 1 - smooth(end() - FOOT_FADE * vh, end(), docY);
        return left < 0.5 ? null : (PIER_LUM.sun + (PIER_LUM.shade - PIER_LUM.sun) * k) * left;
      }
      // the far view: the sky by its height; the nave's roof where it has come up behind the rail
      const eye = still ? plan.eyeStill : descent(plan, y - geo.trackTop);
      const horizonWin = still ? plan.horizon + (plan.stillTop - y) : plan.horizon;
      // (the ridge's point that stands at the rail's middle: its lateral place over its depth is (x - cx) / f)
      const k = (geo.rail * 0.5 - plan.cx) / plan.f;
      // lateral = (x - Ex) * right.x + (0 - Ey) * right.y ; depth = (x - Ex) * fwd.x - Ey * fwd.y
      const dx = (k * -EYE[1] * fwd[1] + EYE[1] * right[1]) / (right[0] - k * fwd[0]);
      const depth = dx * fwd[0] - EYE[1] * fwd[1];
      if (geo.rail > 0 && depth > 4 && EYE[0] + dx < NAVE.east) {
        const ridgeRow = horizonWin + ((eye - NAVE.ridge) * plan.f) / depth;
        if (row > ridgeRow) return PIER_LUM.roof;
      }
      return skyLum((horizonWin - row) / plan.f);
    },
  };
  const unregister = registerShaftGround(ground);

  const onResize = () => {
    geo = o.layout();
    size();
    lastY = NaN;
    wake();
  };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', wake);
  rm.addEventListener('change', render);
  gov.onChange(() => {
    lastY = NaN;
    wake();
  });
  size();
  wake();
  // (the shaders, the model and the shadow map made while the page is idle, not as the track comes near)
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const early = () => {
    prepare();
    wake();
  };
  if (ric) ric(early, { timeout: 5000 });
  else setTimeout(early, 2500);

  return {
    wake,
    render,
    relayout,
    looping: () => raf !== 0,
    plan: () => plan,
    still: isStill,
    eyeAt: (y: number) => descent(plan, y - geo.trackTop),
    lumAt: (docY: number) => ground.lumAt(docY),
    state: () => ({
      ...drawn,
      ready,
      failed,
      tier: gov.tier,
      px: +px.toFixed(3),
      canvas: [canvas.width, canvas.height],
      megapixels: +((canvas.width * canvas.height) / 1e6).toFixed(2),
      triangles: ready ? mesh.drawn / 3 : 0,
      gpuMs: +gpuMs.toFixed(2),
      gpuMax: +gpuMax.toFixed(2),
      plan: { ...plan },
      layout: { ...geo },
      sun: o.sun,
      lens: { focalPx: Math.round(plan.f), acrossDeg: +((2 * Math.atan(W / 2 / plan.f) * 180) / Math.PI).toFixed(1), bearing: +(((91.3 - (Math.atan2(fwd[1], fwd[0]) * 180) / Math.PI) + 360) % 360).toFixed(1) },
      looping: raf !== 0,
    }),
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      removeEventListener('scroll', wake);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', wake);
      rm.removeEventListener('change', render);
      unregister();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      holder.remove();
    },
  };
}
