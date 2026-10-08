// The finished photograph's own water answers the pointer (High places room, the Sixty-eight frames scene).
//
// Jack asked, October 7, 2026, that the photograph rest exactly as finished until touched; that the pointer stir its reflections anywhere below the waterline and let them settle, stronger toward the foot and weaker toward the far bank; and that it be the site's only photograph to respond to the pointer.
//
// What it is. Once the scene's build is done (_high-places-still.ts mounts this then, never before), one WebGL2
// canvas lies over the photograph's water, above the finished <img>, inside the stage, so it is pinned with it and
// leaves with it; script never places it by the scroll. While the water is at rest the canvas is not shown and
// nothing is computed or drawn: the visitor sees the <img>. A pointer moving on the water leaves a wake, a click
// drops a stone (mouse only); the canvas comes in over SHOW_MS, and goes when the water has settled.
//
// The physics is the room's own (components/room/water-sim.ts) with the lake's tuning (LAKE_WATER, and the lake's
// wake and stone). The water in the photograph is seen in perspective, so the simulation runs in mapped
// coordinates (reflectMap, rowToV, vToRow, colToU, uToCol below; a later piece joins this water to the lake's
// across the picture's foot with them):
//   u = the picture's column, in CSS px of the picture as it is shown at rest (cover-fitted; the stage's growing
//       transform is undone before a pointer is mapped)
//   v = vF + f ln((r - rh) / (F - rh)) above the picture's foot F, with rh a horizon row a little above the
//       shoreline and f = 2 (F - rh) s (s: CSS px per image px); below the foot it would run on at 2 s a row,
//       which is the lake's own convention (its simulation's y is the page's y times two), so the two meet at
//       the foot with the same slope.
// A ring is a circle in (u, v): on screen an ellipse twice as wide as tall at the foot, flatter and flatter toward
// the far shore. A stroke's radius and depth are scaled down toward the far shore as well (strokeAt).
//
// The picture. Each pixel of water shows the photograph's water looked up through the surface's slope there, as a
// mirror would give it: a facet tipped toward or away from the camera gives back a place far up or down the
// reflection (REACH_V rows for a slope of one), a facet tipped sideways a place a little to the side, less and less
// toward the far shore (REACH_U at the foot). So a ripple cuts the reflection into slices instead of wobbling it as
// one soft image. A pixel near the far shore covers many cells of water: its slope is the mean over what it covers
// (two heights, differenced), so far ripples flatten out and do not sparkle. No look-up goes above the shoreline
// (it folds back into the water) or below the picture's foot. The canvas fades in along the shoreline over a few
// rows, the water's answer over a few more, and the answer fades out over the last rows above the picture's foot
// (the lake's own water under the foot does not carry it yet).
//
// At rest the canvas's picture is the photograph's own pixels (where the screen holds them, one texel a pixel, no
// filtering), so its coming and going cannot be seen; the settling is an envelope on what is shown, so the water
// is truly flat before the canvas goes.
//
// Cost. The canvas is the band at the photograph's own resolution at most (3600 x 926 at 2x in a 2000 px window);
// the photograph's water is one texture of that size (13.3 MB). Nothing runs at rest. The canvas's buffers and the
// simulation's field (581 x 1170 cells there, 27 MB) are made on the first touch; when the stage leaves the screen
// both are given back, and only the texture and the programs stay. Tier 0: the lake's 4 px cell.
// Tiers 1 and 2: a 6 px cell (388 x 780, 12 MB). Tiers 3 and 4: no live water, and nothing is made for it. Where
// the governor is not held by ?tier=, frames that run long while the water moves (a typical frame over 22 ms, two
// half-seconds running) step this piece down the same way, on its own; the governor is not fed from here.
//
// Debug: ?reflect=0 never mounts it. ?rky= ?rkx= (the reach), ?rfrom= ?rto= (the settling, seconds), ?rdepth=
// ?rrad= ?rdpow= ?rdmin= (the wake), ?rstone= and ?rlod= try other numbers; ?reflectperf measures the simulation's GPU time;
// ?reflectclock=manual stops its own clock: window.__reflectStep(ms) then runs one frame that much later (for
// taking consecutive frames). state() on the handle says the rest.
import { governor } from '../../components/room/governor';
import { createWaterSim, WATER_SIM_GLSL, type WaterSim } from '../../components/room/water-sim';
import { LAKE_WATER } from './_high-places-dawn';

// --- the photograph (measured values go here; pipeline's reflect.json will replace the provisional ones) ----------
/** the picture, image px (the scene's STILL.w and STILL.h) */
export const REFLECT_W = 3600;
/** the picture's foot, image row */
export const REFLECT_FOOT = 2264;
/** The row the village's reflection folds about. Provisional: the orchestrator's rough measure. */
export const MIRROR_ROW = 1345;
/** The water plane's horizon is taken this many rows above the mirror axis. */
export const HORIZON_ABOVE = 14;
export const HORIZON_ROW = MIRROR_ROW - HORIZON_ABOVE;
/** The shoreline: the first row of water at every SHORE_STEP-th column from column 0 (the docks, the ferry's hull,
 *  the far shore at the left). Provisional: where the 68 frames begin to differ from one another, column by column
 *  (their blurred standard deviation over 23 frames), eased, and set a few rows into the water so that no land is
 *  ever inside it. */
export const SHORE_STEP = 30;
// prettier-ignore
export const SHORE = [1356, 1357, 1362, 1362, 1351, 1344, 1345, 1346, 1346, 1344, 1342, 1344, 1344, 1345, 1345, 1344, 1344, 1342, 1342, 1343, 1343, 1344, 1344, 1344, 1344, 1344, 1346, 1346, 1347, 1360, 1361, 1359, 1362, 1362, 1362, 1362, 1362, 1351, 1355, 1355, 1356, 1356, 1351, 1354, 1354, 1354, 1350, 1351, 1358, 1358, 1346, 1346, 1346, 1344, 1344, 1353, 1353, 1353, 1346, 1346, 1345, 1345, 1345, 1345, 1346, 1346, 1346, 1344, 1343, 1343, 1344, 1344, 1349, 1350, 1350, 1350, 1349, 1346, 1344, 1345, 1350, 1353, 1353, 1348, 1341, 1341, 1340, 1341, 1342, 1342, 1343, 1349, 1349, 1350, 1349, 1354, 1354, 1346, 1345, 1347, 1351, 1351, 1351, 1351, 1353, 1353, 1354, 1355, 1356, 1359, 1361, 1362, 1362, 1362, 1362, 1362, 1362, 1362, 1362, 1362, 1362];

// --- the water (the lake's own numbers: LAKE_WATER is imported, the rest are said again from _high-places-dawn.ts) --
const WAKE = { radius: 10, depth: 0.8 };
const STONE = { radius: 7, depth: 10 };
const SIM_SHOWN = 2.4;
/** Image rows a look-up moves up or down for a slope of one toward the camera (times SIM_SHOWN), and image px to
 *  the side at the picture's foot for a slope of one across. Tuned beside raw frame 1 at 1:1. */
const REACH_V = 2400;
const REACH_U = 500;
/** a look-up that would go above the shoreline comes back down into the water by this share of the overshoot */
const FOLD = 0.6;
/** The settling: what is shown is whole until SETTLE_FROM seconds after the last touch and flat by SETTLE_TO; the
 *  canvas then goes. (The simulation's own damping is the lake's; this is what makes "at rest" exact.) */
const SETTLE_FROM = 5;
const SETTLE_TO = 12;
/** the canvas comes in and goes over this long, ms (its undisturbed picture is the photograph's, so neither shows) */
const SHOW_MS = 90;
/** Toward the far shore a stroke is smaller and shallower: its radius by the square root of the way down the
 *  water (never under RADIUS_CELLS cells, the shortest wave the grid carries), its depth by DEPTH_POW of it
 *  (never under DEPTH_MIN of the lake's). */
const RADIUS_CELLS = 1.5;
const DEPTH_POW = 0.5;
const DEPTH_MIN = 0.3;
/** the canvas's alpha along the shoreline: nothing to FEATHER[0] rows below it, whole from FEATHER[1] */
const FEATHER = [2, 14];
/** the water's answer along the shoreline, the same way, and over the last rows above the picture's foot */
const ANSWER = [6, 40];
const FOOT_FADE = 36;
/** rows below the horizon nearer than which the mapping is not followed (the simulation's far edge) */
const MIN_ROWS = HORIZON_ABOVE;
const MAX_MP = 3.6;
/** where a window shows the photograph reduced, the level its water is read at, against log2 of the reduction */
const LOD_BIAS = 0;
/** the simulation by level: the lake's own; a coarser one; none */
const LEVELS = [
  { cell: LAKE_WATER.cell, radius: LAKE_WATER.radius },
  { cell: 6, radius: 8 },
];
/** a pointer's path: from where it last was on the water, if that was this lately and this near (CSS px) */
const PATH_MS = 700;
const PATH_PX = 220;
const CONTROL = 'a, button, summary, input, select, textarea, label, dialog';

// --- the mapping -----------------------------------------------------------------------------------------------------
export interface ReflectMap {
  /** CSS px per image px of the picture as shown at rest */
  s: number;
  /** the horizon row and the picture's foot, image rows */
  rh: number;
  foot: number;
  /** world px per e-fold of the rows below the horizon: 2 (foot - rh) s */
  f: number;
  /** world v of the picture's foot */
  vF: number;
}
/** The mapping for a picture shown at s CSS px per image px, its foot at world v = vF. */
export function reflectMap(s: number, vF = 0, rh = HORIZON_ROW, foot = REFLECT_FOOT): ReflectMap {
  return { s, rh, foot, f: 2 * (foot - rh) * s, vF };
}
/** World v of an image row: logarithmic above the picture's foot, the lake's own 2 s a row below it. */
export function rowToV(m: ReflectMap, row: number): number {
  if (row >= m.foot) return m.vF + 2 * (row - m.foot) * m.s;
  return m.vF + m.f * Math.log(Math.max(row - m.rh, 1e-3) / (m.foot - m.rh));
}
/** The image row of a world v (the inverse of rowToV). */
export function vToRow(m: ReflectMap, v: number): number {
  if (v >= m.vF) return m.foot + (v - m.vF) / (2 * m.s);
  return m.rh + (m.foot - m.rh) * Math.exp((v - m.vF) / m.f);
}
/** World u of an image column, and back. */
export const colToU = (m: ReflectMap, col: number): number => col * m.s;
export const uToCol = (m: ReflectMap, u: number): number => u / m.s;
/** The shoreline's row at a column (the knots, joined by straight lines). */
export function shoreRow(col: number): number {
  const i = Math.min(SHORE.length - 1, Math.max(0, col / SHORE_STEP));
  const a = Math.floor(i);
  const b = Math.min(SHORE.length - 1, a + 1);
  return SHORE[a] + (SHORE[b] - SHORE[a]) * (i - a);
}
/** A stroke at an image row: the lake's wake (or stone) scaled for the distance, for a grid of `cell` world px. */
export function strokeAt(m: ReflectMap, row: number, cell: number, of: { radius: number; depth: number }, pow = DEPTH_POW, least = DEPTH_MIN): { radius: number; depth: number } {
  const g = Math.min(1, Math.max(0, (row - m.rh) / (m.foot - m.rh)));
  return { radius: Math.max(RADIUS_CELLS * cell, of.radius * Math.sqrt(g)), depth: of.depth * Math.max(least, Math.pow(g, pow)) };
}

// --- the picture -----------------------------------------------------------------------------------------------------
const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPhoto;   // the photograph's water: its rows from uTex.x down to the picture's foot
uniform sampler2D uShore;   // the shoreline's row at each knot
uniform vec4 uPix;          // image px at the canvas's top left corner; image px per canvas px, across and down
uniform float uH;           // the canvas's rows
uniform vec4 uMap;          // CSS px per image px, the horizon row, the foot row, f
uniform vec4 uTex;          // the texture's first row, 1 / its width, 1 / its rows, the level it is read at
uniform vec4 uK;            // rows for a slope toward the camera, px for a slope across (at the foot), the settling, the canvas's share
uniform vec4 uGeo;          // world v of the foot, the grid's cell, the shoreline's step, its knots
${WATER_SIM_GLSL}
out vec4 o;
float shoreAt(float col) { return texture(uShore, vec2((col / uGeo.z + 0.5) / uGeo.w, 0.5)).r; }
vec3 photo(vec2 p) { return textureLod(uPhoto, vec2(p.x * uTex.y, (p.y - uTex.x) * uTex.z), uTex.w).rgb; }
void main() {
  float col = uPix.x + gl_FragCoord.x * uPix.z;
  float row = uPix.y + (uH - gl_FragCoord.y) * uPix.w;
  float under = row - shoreAt(col);
  float a = smoothstep(${FEATHER[0].toFixed(1)}, ${FEATHER[1].toFixed(1)}, under) * uK.w;
  if (a <= 0.0) { o = vec4(0.0); return; }
  vec2 d = vec2(0.0);
  float live = uK.z * smoothstep(${ANSWER[0].toFixed(1)}, ${ANSWER[1].toFixed(1)}, under) * (1.0 - smoothstep(uMap.z - ${FOOT_FADE.toFixed(1)}, uMap.z - 3.0, row));
  if (uSimField.w > 0.5 && live > 0.0) {
    // what this pixel covers of the water, from its top edge to its foot, in world v
    float span = uMap.z - uMap.y, hw = 0.5 * uPix.w;
    float ra = max(row - hw - uMap.y, ${MIN_ROWS.toFixed(1)}), rb = max(row + hw - uMap.y, ${MIN_ROWS.toFixed(1)});
    float va = uGeo.x + uMap.w * log(ra / span), vb = uGeo.x + uMap.w * log(rb / span);
    float dv = vb - va, vc = 0.5 * (va + vb), hv = 0.5 * max(dv, uGeo.y);
    float u = col * uMap.x;
    vec4 wa = waterSim(vec2(u, vc - hv)), wb = waterSim(vec2(u, vc + hv));
    // its mean slope toward the camera: the stored slope where the pixel is within a cell, the two heights'
    // difference where it covers several (their mean slope exactly: far ripples flatten, they do not sparkle)
    float sv = mix(0.5 * (wa.y + wb.y), (wb.z - wa.z) / (2.0 * hv), smoothstep(1.5 * uGeo.y, 3.0 * uGeo.y, dv));
    float su = 0.5 * (wa.x + wb.x) * min(1.0, 3.0 * uGeo.y / max(dv, 1e-3));
    float g = clamp((row - uMap.y) / span, 0.0, 1.0);
    d = vec2(uK.y * g * su, uK.x * sv) * live;
  }
  float qx = clamp(col + d.x, 0.5, ${REFLECT_W.toFixed(1)} - 0.5);
  // never above the shoreline: a look-up that would cross it comes back down into the water
  float room = max(row - (shoreAt(qx) + ${FEATHER[0].toFixed(1)}), 0.0);
  float dy = d.y;
  if (dy < -room) dy = -room + (-room - dy) * ${FOLD.toFixed(2)};
  float qy = row + dy;
  float lim = uMap.z - 0.5;
  if (qy > lim) qy = lim - (qy - lim) * ${FOLD.toFixed(2)};
  o = vec4(photo(vec2(qx, qy)) * a, a);
}`;

const smoother = (x: number) => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export interface ReflectOptions {
  /** the box the picture is cover-fitted in: the page pins it and moves it; the canvas is inside it */
  stage: HTMLElement;
  /** the canvas, in the stage, above the finished photograph's <img> */
  canvas: HTMLCanvasElement;
  /** the finished photograph's <img>, loaded */
  photo: HTMLImageElement;
}
export interface ReflectHandle {
  /** The stage's box (CSS px), the picture's corner in it and its size (CSS px per image px): on every layout. */
  place(boxW: number, boxH: number, x0: number, y0: number, s: number): void;
  /** false: the photograph only (reduced motion, a narrow window); nothing answers the pointer. */
  enable(on: boolean): void;
  state(): Record<string, unknown>;
  destroy(): void;
}

export function mountReflect(o: ReflectOptions): ReflectHandle | null {
  const { stage, canvas, photo } = o;
  const Q = new URLSearchParams(location.search);
  const num = (key: string, d: number) => (Q.has(key) && Number.isFinite(Number(Q.get(key))) ? Number(Q.get(key)) : d);
  const reachV = num('rky', REACH_V);
  const reachU = num('rkx', REACH_U);
  const settleFrom = num('rfrom', SETTLE_FROM);
  const settleTo = Math.max(settleFrom + 0.5, num('rto', SETTLE_TO));
  const wakeOf = { radius: num('rrad', WAKE.radius), depth: num('rdepth', WAKE.depth) };
  const stoneOf = { radius: STONE.radius, depth: num('rstone', STONE.depth) };
  const lodBias = num('rlod', LOD_BIAS);
  const depthPow = num('rdpow', DEPTH_POW);
  const depthMin = num('rdmin', DEPTH_MIN);
  const perf = Q.has('reflectperf');
  const manual = Q.get('reflectclock') === 'manual';
  let manualNow = 0;
  const clock = () => (manual ? manualNow : performance.now());
  const gov = governor();

  const TOP_ROW = Math.min(...SHORE) - 2; // the canvas's first row (and the texture's)
  const ROWS = REFLECT_FOOT - TOP_ROW;

  let dead = false;
  let enabled = true;
  let onScreen = false;
  /** this piece's own steps down (frames that ran long while the water moved) */
  let slow = 0;
  const level = () => Math.min(2, (gov.tier >= 3 ? 2 : gov.tier >= 1 ? 1 : 0) + slow);

  // --- the context -------------------------------------------------------------------------------------------------------
  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let tex: WebGLTexture | null = null;
  let shoreTex: WebGLTexture | null = null;
  let sim: WaterSim | null = null;
  let simLevel = -1;
  let cell = LAKE_WATER.cell;
  let ready = false; // the photograph's water is in its texture
  let mips = false;
  let lost = false;
  const U = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!U.has(name)) U.set(name, gl!.getUniformLocation(prog!, name));
    return U.get(name)!;
  };

  const makeSim = () => {
    if (!gl) return;
    const lv = level();
    if (lv > 1) return;
    if (sim && simLevel === lv) return;
    sim?.destroy();
    cell = LEVELS[lv].cell;
    // (at rest by this module's own clock: the simulation is kept going a little past it)
    sim = createWaterSim(gl, { ...LAKE_WATER, cell, radius: LEVELS[lv].radius, rest: settleTo + 1 });
    simLevel = sim ? lv : -1;
    if (sim && perf) sim.measure(true);
    viewed = false;
  };
  const init = (): boolean => {
    const g = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    if (!g) return false;
    gl = g;
    U.clear();
    const p = g.createProgram()!;
    for (const [type, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]] as const) {
      const sh = g.createShader(type)!;
      g.shaderSource(sh, src);
      g.compileShader(sh);
      g.attachShader(p, sh);
    }
    g.bindAttribLocation(p, 0, 'aPos');
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) {
      console.error('reflect:', g.getProgramInfoLog(p));
      return false;
    }
    prog = p;
    vao = g.createVertexArray();
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindVertexArray(null);
    // the shoreline, a row of knots
    shoreTex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, shoreTex);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.texImage2D(g.TEXTURE_2D, 0, g.R16F, SHORE.length, 1, 0, g.RED, g.FLOAT, new Float32Array(SHORE));
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    g.disable(g.BLEND);
    g.clearColor(0, 0, 0, 0);
    sim = null;
    simLevel = -1;
    makeSim();
    void loadPhoto();
    return true;
  };
  /** The photograph's water into its texture: the <img>'s own decoded pixels, cut to the band, as they are. */
  const loadPhoto = async () => {
    ready = false;
    mips = false;
    try {
      await photo.decode();
    } catch {
      /* (the load event has fired: the picture is drawn below, or the bitmap fails and the water stays the <img>) */
    }
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(photo, 0, TOP_ROW, REFLECT_W, ROWS, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch (e) {
      console.warn('reflect: the photograph could not be read', e);
      return;
    }
    const g = gl;
    if (dead || !g || lost) return bmp.close();
    tex = tex ?? g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    bmp.close();
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    ready = true;
    wake();
  };

  // --- the place: the canvas lies on the picture's rows from TOP_ROW to its foot, the whole picture wide --------------
  let boxW = 0;
  let boxH = 0;
  let x0 = 0;
  let y0 = 0;
  let s = 0;
  let map = reflectMap(1);
  let rowsPerPx = 1;
  let viewed = false;
  let cw = 0; // the canvas's size while its water is in use
  let ch = 0;
  let big = false;
  /** The canvas at its size (from the first touch), or at next to nothing (before it, and whenever the stage has
   *  left the screen): its buffers are not kept for a picture nobody can see. */
  const size = (on: boolean) => {
    big = on;
    const w = on ? cw : 2;
    const h = on ? ch : 2;
    if (w && h && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  /** The stage has left the screen: the canvas's buffers and the simulation's field are given back (the field is
   *  made again on the next touch; the programs and the photograph's water are kept). */
  const stow = () => {
    size(false);
    if (sim && viewed && gl && !lost) {
      sim.setView(0, 0, 1, 1);
      viewed = false;
    }
  };
  /** The simulation's field over the photograph's water, from the mirror axis to the picture's foot. It is made
   *  on the first touch (regrid), not before: 40 bytes a cell that a visitor who never touches the water never pays. */
  const view = () => {
    if (!sim || !(s > 0)) return;
    const top = rowToV(map, MIRROR_ROW);
    sim.setView(0, top, REFLECT_W * s, map.vF - top);
    viewed = true;
  };
  const place = (bw: number, bh: number, px0: number, py0: number, ps: number) => {
    if (!(ps > 0) || !(bw > 0) || !(bh > 0)) return;
    if (bw === boxW && bh === boxH && px0 === x0 && py0 === y0 && ps === s) return;
    boxW = bw;
    boxH = bh;
    x0 = px0;
    y0 = py0;
    s = ps;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = REFLECT_W * s;
    const cssH = ROWS * s;
    // canvas px per CSS px: the screen's, but never more than the photograph holds
    let k = Math.min(dpr, 1 / s);
    if ((cssW * k * cssH * k) / 1e6 > MAX_MP) k = Math.sqrt((MAX_MP * 1e6) / (cssW * cssH));
    // (where the screen holds the photograph's own pixels the canvas is exactly them: no filtering at rest)
    const own = Math.abs(k * s - 1) < 2e-3;
    cw = own ? REFLECT_W : Math.max(2, Math.round(cssW * k));
    ch = own ? ROWS : Math.max(2, Math.round(cssH * k));
    size(big);
    rowsPerPx = ROWS / ch;
    canvas.style.left = `${x0.toFixed(3)}px`;
    canvas.style.top = `${(y0 + TOP_ROW * s).toFixed(3)}px`;
    canvas.style.width = `${cssW.toFixed(3)}px`;
    canvas.style.height = `${cssH.toFixed(3)}px`;
    map = reflectMap(s);
    // (the water's own coordinates have changed with the picture's size: what was on it is let go)
    sleep();
    if (viewed) view();
  };

  // --- the frame ---------------------------------------------------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let awake = false;
  let shown = false;
  let shownAt = 0;
  let lastTouch = -1e12;
  let waited = 0;
  const times: number[] = []; // frame intervals while the water moves, ms (the last 900)
  let win: number[] = [];
  let slowRun = 0;
  let wakes = 0;
  let touchAt = 0; // the touch that woke it, and when its canvas was first shown (for the checks)
  let cameAfter = 0;

  const sleep = () => {
    awake = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    waited = 0;
    win = [];
    if (shown) {
      shown = false;
      canvas.removeAttribute('data-on');
    }
    // (a field that has never been made has nothing on it)
    if (viewed && gl && !lost) sim?.clear();
    // (a step down that was waiting for the water to rest)
    if (gl && !lost && simLevel !== level()) makeSim();
  };
  function wake() {
    if (manual || raf || !awake || dead) return;
    raf = requestAnimationFrame(frame);
  }
  const draw = (gain: number, share: number) => {
    const g = gl!;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(prog);
    g.bindVertexArray(vao);
    g.disable(g.BLEND);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.uniform1i(u('uPhoto'), 0);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, shoreTex);
    g.uniform1i(u('uShore'), 1);
    sim!.bind(prog!, 2);
    // a canvas smaller than the band reads the photograph a level down (a window that shows it reduced)
    let lod = 0;
    if (rowsPerPx > 1.02) {
      if (!mips) {
        g.activeTexture(g.TEXTURE0);
        g.generateMipmap(g.TEXTURE_2D);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
        mips = true;
      }
      lod = Math.max(0, Math.log2(rowsPerPx) + lodBias);
    }
    g.uniform4f(u('uPix'), 0, TOP_ROW, REFLECT_W / canvas.width, rowsPerPx);
    g.uniform1f(u('uH'), canvas.height);
    g.uniform4f(u('uMap'), map.s, map.rh, map.foot, map.f);
    g.uniform4f(u('uTex'), TOP_ROW, 1 / REFLECT_W, 1 / ROWS, lod);
    g.uniform4f(u('uK'), reachV * SIM_SHOWN, reachU * SIM_SHOWN, gain, share);
    g.uniform4f(u('uGeo'), map.vF, cell, SHORE_STEP, SHORE.length);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindVertexArray(null);
  };
  const frame = (ms: number) => {
    raf = 0;
    if (!awake || dead) return;
    const now = manual ? manualNow : ms;
    const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 1 / 60;
    const t = Math.max(0, (now - lastTouch) / 1000);
    if (!gl || lost || !sim || !ready || !(s > 0)) {
      // (the photograph's water is not in hand yet: a touch waits a few seconds for it, no longer)
      if (t > 4) return sleep();
      return wake();
    }
    if (last) {
      const d = now - last;
      times.push(d);
      if (times.length > 900) times.shift();
      // frames that run long while the water moves: a coarser grid, then none (not where a tier is held for a check)
      if (gov.forced === null && !manual) {
        win.push(d);
        if (win.length >= 30) {
          const med = [...win].sort((a, b) => a - b)[15];
          win = [];
          slowRun = med > 22 ? slowRun + 1 : 0;
          if (slowRun >= 2) {
            slowRun = 0;
            slow = Math.min(2, slow + 1);
            return sleep();
          }
        }
      }
    }
    last = now;
    const moving = sim.step(dt);
    if (!moving) {
      // (the simulation's programs are still being compiled on the first touch: it is waited for)
      if (!shown && waited++ < 240) return wake();
      return sleep();
    }
    const gone = (t - settleTo) * 1000;
    if (gone >= SHOW_MS) return sleep();
    const gain = 1 - smoother((t - settleFrom) / (settleTo - settleFrom));
    if (!shown) shownAt = now - 1000 / 60;
    const share = Math.min(1, (now - shownAt) / SHOW_MS) * (gone > 0 ? 1 - gone / SHOW_MS : 1);
    draw(gain, share);
    if (!shown) {
      shown = true;
      cameAfter = Math.max(0, now - touchAt);
      canvas.setAttribute('data-on', '');
    }
    wake();
  };
  /** Before a stroke goes in: the context, if the tier has only now allowed live water, and the grid for a tier
   *  that changed while the water rested. False where there can be no water. */
  const regrid = (): boolean => {
    if (!gl && !start()) return false;
    if (!awake && gl && !lost && simLevel !== level()) makeSim();
    if (sim && !viewed) view();
    if (sim && !big) size(true);
    return !!sim;
  };
  /** The water has been touched. */
  const touch = (now: number) => {
    lastTouch = now;
    if (awake) return;
    awake = true;
    wakes++;
    touchAt = now;
    waited = 0;
    wake();
  };

  // --- the pointer on the photograph's water ---------------------------------------------------------------------------
  const live = () => enabled && onScreen && !dead && !lost && !document.hidden && s > 0 && level() < 2;
  /** Whether the photograph is being shown at all (the page puts the stage away at its top, and fades its pictures). */
  const seen = () => {
    const el = photo as HTMLElement & { checkVisibility?: (o?: Record<string, boolean>) => boolean };
    return el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true }) : true;
  };
  /** The pointer's place on the photograph's water: image px and world px. Null off the water. (Layout is read
   *  here, on a pointer's own event, never on a scroll.) */
  const pointAt = (e: PointerEvent): { col: number; row: number; u: number; v: number } | null => {
    const r = stage.getBoundingClientRect();
    if (r.width < 2 || boxW < 2) return null;
    // (the stage may be under the page's transform, growing out of the opening photograph's place: undone here)
    const k = boxW / r.width;
    const lx = (e.clientX - r.left) * k;
    const ly = (e.clientY - r.top) * k;
    const col = (lx - x0) / s;
    const row = (ly - y0) / s;
    if (col < 0 || col > REFLECT_W || row > REFLECT_FOOT || row < shoreRow(col)) return null;
    if (!seen()) return null;
    return { col, row, u: colToU(map, col), v: rowToV(map, Math.max(row, MIRROR_ROW)) };
  };
  let sx = NaN;
  let sy = NaN;
  let had = false;
  let pu = 0;
  let pv = 0;
  let prow = 0;
  let pcx = 0;
  let pcy = 0;
  let pAt = 0;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    // (Chrome sends a move with unchanged coordinates when the page moves under a resting pointer: that is no movement)
    const same = e.screenX === sx && e.screenY === sy;
    sx = e.screenX;
    sy = e.screenY;
    if (same || !live()) {
      had = false;
      return;
    }
    const at = pointAt(e);
    if (!at) {
      had = false;
      return;
    }
    const now = clock();
    if (had && now - pAt < PATH_MS && Math.hypot(e.clientX - pcx, e.clientY - pcy) < PATH_PX && regrid()) {
      const k = strokeAt(map, (at.row + prow) / 2, cell, wakeOf, depthPow, depthMin);
      sim!.stroke(pu, pv, at.u, at.v, k.radius * (0.8 + 0.5 * Math.random()), k.depth * (0.7 + 0.6 * Math.random()));
      touch(now);
    }
    had = true;
    pu = at.u;
    pv = at.v;
    prow = at.row;
    pcx = e.clientX;
    pcy = e.clientY;
    pAt = now;
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !live()) return;
    if ((e.target as Element | null)?.closest?.(CONTROL)) return;
    const at = pointAt(e);
    if (!at || !regrid()) return;
    const k = strokeAt(map, at.row, cell, stoneOf, depthPow, depthMin);
    sim!.drop(at.u, at.v, k.radius, k.depth);
    touch(clock());
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });

  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting && e.intersectionRatio > 0;
    // (coming back on screen costs nothing: the canvas and the field are made again by the next touch)
    if (onScreen) return;
    if (awake) sleep();
    stow();
  });
  io.observe(stage);
  const onHide = () => {
    if (document.hidden && awake) sleep();
  };
  document.addEventListener('visibilitychange', onHide);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    ready = false;
    sleep();
  };
  const onBack = () => {
    lost = false;
    tex = null;
    if (!init()) lost = true;
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onBack);

  /** The context, the programs and the photograph's water. False (and for good) where they cannot be had. */
  function start(): boolean {
    if (dead) return false;
    if (init() && sim) return true;
    dead = true;
    (gl as WebGL2RenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
    return false;
  }
  // (under the last tiers there is no live water and nothing is made for it; if the tier comes back, the first
  // movement on the water makes it)
  if (level() < 2 && !start()) {
    // (no WebGL2, or no float targets: the photograph stays itself)
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
    io.disconnect();
    document.removeEventListener('visibilitychange', onHide);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onBack);
    return null;
  }
  if (manual) {
    (window as unknown as { __reflectStep: (ms: number) => void }).__reflectStep = (ms: number) => {
      manualNow += ms;
      if (awake) frame(manualNow);
    };
  }

  return {
    place,
    enable(on) {
      enabled = on;
      if (!on) {
        had = false;
        if (awake) sleep();
      }
    },
    state() {
      const sorted = [...times].sort((a, b) => a - b);
      const size = sim?.size ?? [0, 0];
      return {
        awake, shown, enabled, onScreen, ready, lost, tier: gov.tier, level: level(), slow, cell, wakes,
        sinceTouch: Math.round(clock() - lastTouch), cameAfterMs: Math.round(cameAfter * 10) / 10,
        canvas: [canvas.width, canvas.height], mp: Math.round((canvas.width * canvas.height) / 1e4) / 100, own: rowsPerPx === 1 && canvas.width === REFLECT_W,
        css: [canvas.style.left, canvas.style.top, canvas.style.width, canvas.style.height],
        sim: size, simCells: size[0] * size[1],
        // (two full-float states and a half-float slope a cell; the canvas's two buffers; the photograph's water)
        simMB: Math.round((size[0] * size[1] * 40) / 1e5) / 10, canvasMB: Math.round((canvas.width * canvas.height * 8) / 1e5) / 10, texMB: Math.round((REFLECT_W * ROWS * 4 * (mips ? 4 / 3 : 1)) / 1e5) / 10,
        gpuMs: Math.round((sim?.gpuMs() ?? 0) * 100) / 100,
        frames: times.length, med: sorted.length ? Math.round(sorted[sorted.length >> 1] * 10) / 10 : 0, p95: sorted.length ? Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10 : 0, worst: sorted.length ? Math.round(sorted[sorted.length - 1] * 10) / 10 : 0,
        map, topRow: TOP_ROW, rows: ROWS, reach: [reachV, reachU], settle: [settleFrom, settleTo],
      };
    },
    destroy() {
      dead = true;
      sleep();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      io.disconnect();
      document.removeEventListener('visibilitychange', onHide);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onBack);
      sim?.destroy();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
