// The finished photograph's own water answers the pointer (High places room, the Sixty-eight frames scene).
//
// Jack asked, October 7, 2026, that the photograph rest exactly as finished until touched; that the pointer stir its reflections anywhere below the waterline and let them settle, stronger toward the foot and weaker toward the far bank; that it be the site's only photograph to respond to the pointer; and that there be no seam where its water meets the lake beneath.
//
// What it is. Once the scene's build is done (_high-places-still.ts mounts this then, never before), one WebGL2
// canvas lies over the photograph's water, above the finished <img>, inside the stage, so it is pinned with it and
// leaves with it; script never places it by the scroll. While the water is at rest the canvas is not shown and
// nothing is computed or drawn: the visitor sees the <img>. A pointer moving on the water leaves a wake, a click
// drops a stone (mouse only); the canvas comes in over SHOW_MS, and goes when the water has settled.
//
// One water with the lake under the stage's foot (lab/_high-places-reflect-glsl.ts, which has the coordinates, the
// pointer, the look-up and the settling that the two share; read its head). This module is the photograph's side:
//   - its simulation (components/room/water-sim.ts, the lake's tuning) lies in those coordinates from the far shore
//     to ONE_BELOW units under the stage's foot, so what is stirred on the lake near the foot is in it too, and a
//     ring that started under the foot comes up across it;
//   - it is one of the two waters the one pointer asks (`at`) and hands its strokes to (`stroke`, `drop`);
//   - its picture is the shared look-up into the photograph's own pixels and, past the photograph's foot, into the
//     reflection carried on there (the rows of the lake's own image, reflect.avif, from the foot down: 7 MB more),
//     so a facet at the foot gives back the same place on both sides of it.
// The canvas answers down to its last row: nothing tapers at the foot. Along the shoreline (measured: REFLECT.shore)
// the canvas fades in over a few rows and the water's answer over a few more.
//
// At rest the canvas's picture is the photograph's own pixels (where the screen holds them, one texel a pixel, no
// filtering), so its coming and going cannot be seen; the settling is an envelope on what is shown, so the water
// is truly flat before the canvas goes.
//
// Cost. The canvas is the band at the photograph's own resolution at most (3600 x 930 at 2x in a 2000 px window);
// the photograph's water is one texture of that size (13.4 MB) and the reflection under its foot another (7 MB).
// Nothing runs at rest. The canvas's buffers and the simulation's field (581 x 1196 cells there, 28 MB) are made on
// the first touch; when the stage is well off the screen both are given back, and only the textures and the programs
// stay. While the stage is just off the top of the window (its foot within the field's reach of it) and the lake
// under it is stirred, the simulation is kept going without a picture, so the wake is there when the foot comes
// back. Tier 0: the lake's 4 px cell. Tiers 1 to 3: a 6 px cell (the lake keeps its own 4: the two agree less
// closely at the foot there), and at tier 3 drawn in the frames the lake is drawn in (30 a second: oneDrawDue). Tier 4,
// the stills: no live water, and nothing is made for it. Where the governor is not held by ?tier=, frames that run long
// while the water moves (a typical frame over 22 ms, two half-seconds running) step this piece to the 6 px cell on its
// own, once the water has come to rest; the governor is not fed from here.
// The two waters never disagree (November 6, 2026, bead site-k8o): this water has no live water only where the lake
// under its foot has none either, at the governor's stills. Until then the slow step could take it to none on its own
// (tier 1 and one slow step, or tier 3): the photograph's water then stopped answering while the lake under the foot
// still rippled, and the lake's rings ended at a straight line across the window at the foot (Jack, October 6, 2026:
// "There are boundaries on the water, which we need to probably fix"). And the step went at once, mid-ripple, so the
// photograph's ripples went flat at a stroke while the lake's ran on; it now waits for the water to rest.
//
// Debug: ?reflect=0 never mounts it. The shared numbers' switches are in the shared file (oneTune); ?rlod= here.
// ?reflectperf measures the simulation's GPU time; ?reflectclock=manual stops its own clock: window.__reflectStep(ms)
// then runs one frame that much later (for taking consecutive frames). state() on the handle says the rest.
import { governor } from '../../components/room/governor';
import { createWaterSim, WATER_SIM_GLSL, type WaterSim } from '../../components/room/water-sim';
import { LAKE_WATER, TIER_FPS } from './_high-places-dawn';
import { REFLECT } from './_high-places-reflect-data';
import {
  ANSWER, FEATHER, ONE_BELOW, ONE_EDGE, ONE_LAST, ONE_WATER_GLSL, SHORE_TOP,
  ONE_STEP, colToU, join, oneDrawDue, oneFoot, oneMap, oneShoreTexture, oneSteps, oneTune, oneUniforms, onFoot, rowToG, rowToV, setClock, setSynced, shoreRow, sinceTouch,
  type OneMap, type OnePoint,
} from './_high-places-reflect-glsl';

/** the picture's width and foot, image px (the scene's STILL.w and STILL.h) */
const W = REFLECT.w;
const FOOT = REFLECT.foot;
/** the canvas's first row (and the texture's): a little above the highest the shoreline comes */
const TOP_ROW = SHORE_TOP - 2;
const ROWS = FOOT - TOP_ROW;
/** the reflection carried on under the photograph's foot: its rows in the lake's image */
const MORE_ROWS = REFLECT.top + REFLECT.h - FOOT;
/** the canvas comes in and goes over this long, ms (its undisturbed picture is the photograph's, so neither shows) */
const SHOW_MS = 90;
const MAX_MP = 3.6;
/** where a window shows the photograph reduced, the level its water is read at, against log2 of the reduction */
const LOD_BIAS = 0;
/** the simulation by level: the lake's own; a coarser one; none */
const LEVELS = [
  { cell: LAKE_WATER.cell, radius: LAKE_WATER.radius },
  { cell: 6, radius: 8 },
];
const CONTROL = 'a, button, summary, input, select, textarea, label, dialog';

const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPhoto;   // the photograph's water: its rows from uTex.x down to the picture's foot
uniform sampler2D uMore;    // the reflection carried on: the rows of its image from the picture's foot down
uniform vec4 uPix;          // image px at the canvas's top left corner; image px per canvas px, across and down
uniform float uH;           // the canvas's rows
uniform vec4 uTex;          // the photograph's texture: its first row, 1 / its width, 1 / its rows, the level it is read at
uniform vec3 uMoreAt;       // the other's first row (the picture's foot), 1 / its rows, 1 once it is in
uniform float uShare;       // the canvas's share while it comes and goes
${WATER_SIM_GLSL}
${ONE_WATER_GLSL}
out vec4 o;
vec3 photo(vec2 p) {
  // (the middle of the photograph's last row: to there its own pixels, a row on the reflection carried on)
  float edge = uMoreAt.x - 0.5;
  vec3 a = textureLod(uPhoto, vec2(p.x * uTex.y, (min(p.y, edge) - uTex.x) * uTex.z), uTex.w).rgb;
  if (p.y <= edge || uMoreAt.z < 0.5) return a;
  vec3 b = textureLod(uMore, vec2(p.x * uTex.y, (max(p.y, edge + 1.0) - uMoreAt.x) * uMoreAt.y), uTex.w).rgb;
  return mix(a, b, clamp(p.y - edge, 0.0, 1.0));
}
void main() {
  float col = uPix.x + gl_FragCoord.x * uPix.z;
  float row = uPix.y + (uH - gl_FragCoord.y) * uPix.w;
  float under = row - oneShore(col);
  float a = smoothstep(${FEATHER[0].toFixed(1)}, ${FEATHER[1].toFixed(1)}, under) * uShare;
  if (a <= 0.0) { o = vec4(0.0); return; }
  vec2 q = vec2(col, row);
  float live = smoothstep(${ANSWER[0].toFixed(1)}, ${ANSWER[1].toFixed(1)}, under) * oneSettle(uOneT.x, oneG(row));
  if (uSimField.w > 0.5 && live > 0.0) q = oneLook(q, oneTilt(col, row, 0.5 * uPix.w) * live);
  o = vec4(photo(q) * a, a);
}`;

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
  const tune = oneTune();
  const settleTo = tune.settle[1];
  const lodBias = Q.has('rlod') && Number.isFinite(Number(Q.get('rlod'))) ? Number(Q.get('rlod')) : LOD_BIAS;
  const perf = Q.has('reflectperf');
  const manual = Q.get('reflectclock') === 'manual';
  let manualNow = 0;
  if (manual) setClock(() => manualNow);
  const gov = governor();

  let dead = false;
  let enabled = true;
  let onScreen = false;
  /** on screen, or its foot so little above the window's top that the lake in the window is within its field */
  let near = false;
  /** this piece's own step down (frames that ran long while the water moved): the 6 px cell, never none (?reflectslow=1
   *  takes it from the start, for the checks) */
  let slow = Q.get('reflectslow') === '1' ? 1 : 0;
  /** the water's level: 0 the lake's cell, 1 the coarser one, 2 none (the governor's stills, where the lake is still) */
  const level = () => (gov.tier >= 4 ? 2 : gov.tier >= 1 || slow > 0 ? 1 : 0);
  /** drawn at the lake's own rate for the tier (TIER_FPS: 30 a second at tier 3), in the same frames as the lake */
  const fps = () => (manual ? 0 : TIER_FPS[Math.min(4, gov.tier)]);

  // --- the context -------------------------------------------------------------------------------------------------------
  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let tex: WebGLTexture | null = null;
  let moreTex: WebGLTexture | null = null;
  let shoreTex: WebGLTexture | null = null;
  let sim: WaterSim | null = null;
  let simLevel = -1;
  let cell = LAKE_WATER.cell;
  let ready = false; // the photograph's water is in its texture
  let more = false; // and the reflection under its foot in its own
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
  const filters = (g: WebGL2RenderingContext) => {
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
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
    shoreTex = oneShoreTexture(g);
    // (one texel stands in for the reflection under the foot until it is in)
    moreTex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, moreTex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    filters(g);
    g.disable(g.BLEND);
    g.clearColor(0, 0, 0, 0);
    sim = null;
    simLevel = -1;
    makeSim();
    void loadPhoto();
    return true;
  };
  const unpack = (g: WebGL2RenderingContext) => {
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
  };
  /** The photograph's water into its texture: the <img>'s own decoded pixels, cut to the band, as they are. Then
   *  the reflection carried on under its foot. */
  const loadPhoto = async () => {
    ready = false;
    more = false;
    mips = false;
    try {
      await photo.decode();
    } catch {
      /* (the load event has fired: the picture is drawn below, or the bitmap fails and the water stays the <img>) */
    }
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(photo, 0, TOP_ROW, W, ROWS, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch (e) {
      console.warn('reflect: the photograph could not be read', e);
      return;
    }
    const g = gl;
    if (dead || !g || lost) return bmp.close();
    tex = tex ?? g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tex);
    unpack(g);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    bmp.close();
    filters(g);
    ready = true;
    wake();
    void loadMore(g);
  };
  /** The rows of the lake's image from the photograph's foot down (the lake has asked for the file already: it is
   *  the browser's own copy). Until it is in, and if it cannot be read, no look-up goes past the photograph's foot. */
  const loadMore = async (g: WebGL2RenderingContext) => {
    let bmp: ImageBitmap;
    try {
      const r = await fetch(`${REFLECT.base}/${REFLECT.file}?v=${REFLECT.v}`);
      if (!r.ok) throw new Error(String(r.status));
      bmp = await createImageBitmap(await r.blob(), 0, FOOT - REFLECT.top, W, MORE_ROWS, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch (e) {
      console.warn('reflect: the reflection under the foot could not be read', e);
      return;
    }
    if (dead || g !== gl || lost) return bmp.close();
    g.bindTexture(g.TEXTURE_2D, moreTex);
    unpack(g);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    bmp.close();
    filters(g);
    more = true;
    mips = false;
  };

  // --- the place: the canvas lies on the picture's rows from TOP_ROW to its foot, the whole picture wide --------------
  let boxW = 0;
  let boxH = 0;
  let x0 = 0;
  let y0 = 0;
  let s = 0;
  let map: OneMap = oneMap(1);
  /** the field runs on this far under the foot (with a lake there) */
  let below = 0;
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
  /** The stage is well off the screen: the canvas's buffers and the simulation's field are given back (the field is
   *  made again on the next touch; the programs and the textures are kept). */
  const stow = () => {
    size(false);
    if (sim && viewed && gl && !lost) {
      sim.setView(0, 0, 1, 1);
      viewed = false;
    }
  };
  /** The coordinates. In the room the lake says where the stage's foot cuts the picture and where that is on the
   *  page, and the water runs on under it; alone, the foot is the picture's own and the water ends there. */
  const remap = () => {
    const f = oneFoot();
    const joined = !!f && s > 0 && Math.abs(f.s - s) < 1e-3 * s;
    map = joined ? oneMap(s, Math.min(FOOT, f!.row), f!.v, f!.u0, f!.k) : oneMap(s || 1);
    below = joined ? ONE_BELOW : 0;
  };
  /** The simulation's field: from the far shore to the picture's foot, or to `below` under the stage's. It is made
   *  on the first touch (regrid), not before: 40 bytes a cell that a visitor who never touches the water never pays. */
  const view = () => {
    if (!sim || !(s > 0)) return;
    const top = rowToV(map, map.rh);
    sim.setView(map.u0, top, W * s, Math.max(rowToV(map, FOOT), map.vF + below) - top);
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
    const cssW = W * s;
    const cssH = ROWS * s;
    // canvas px per CSS px: the screen's, but never more than the photograph holds
    let k = Math.min(dpr, 1 / s);
    if ((cssW * k * cssH * k) / 1e6 > MAX_MP) k = Math.sqrt((MAX_MP * 1e6) / (cssW * cssH));
    // (where the screen holds the photograph's own pixels the canvas is exactly them: no filtering at rest)
    const own = Math.abs(k * s - 1) < 2e-3;
    cw = own ? W : Math.max(2, Math.round(cssW * k));
    ch = own ? ROWS : Math.max(2, Math.round(cssH * k));
    size(big);
    rowsPerPx = ROWS / ch;
    canvas.style.left = `${x0.toFixed(3)}px`;
    canvas.style.top = `${(y0 + TOP_ROW * s).toFixed(3)}px`;
    canvas.style.width = `${cssW.toFixed(3)}px`;
    canvas.style.height = `${cssH.toFixed(3)}px`;
    recoord();
  };
  /** (the water's own coordinates have changed, with the picture's size or the foot's place: what was on it is let go) */
  const recoord = () => {
    remap();
    sleep();
    if (viewed) view();
  };

  // --- the frame ---------------------------------------------------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let awake = false;
  let shown = false;
  let shownAt = 0;
  let waited = 0;
  let moved = false; // the simulation has stepped since it was woken
  const times: number[] = []; // frame intervals while the water moves on screen, ms (the last 900)
  let win: number[] = [];
  let slowRun = 0;
  let wakes = 0;
  let touchAt = 0; // the touch that woke it, and when its canvas was first shown (for the checks)
  let cameAfter = 0;
  const now0 = () => (manual ? manualNow : performance.now());

  const hide = () => {
    if (!shown) return;
    shown = false;
    canvas.removeAttribute('data-on');
  };
  const sleep = () => {
    awake = false;
    setSynced(false);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    waited = 0;
    moved = false;
    win = [];
    hide();
    // (a field that has never been made has nothing on it)
    if (viewed && gl && !lost) sim?.clear();
    // (a step down that was waiting for the water to rest)
    if (gl && !lost && simLevel !== level()) makeSim();
  };
  function wake() {
    if (manual || raf || !awake || dead) return;
    raf = requestAnimationFrame(frame);
  }
  const draw = (share: number, now: number) => {
    const g = gl!;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(prog);
    g.bindVertexArray(vao);
    g.disable(g.BLEND);
    // a canvas smaller than the band reads the photograph a level down (a window that shows it reduced)
    let lod = 0;
    if (rowsPerPx > 1.02) {
      if (!mips) {
        for (const t of more ? [tex, moreTex] : [tex]) {
          g.bindTexture(g.TEXTURE_2D, t);
          g.generateMipmap(g.TEXTURE_2D);
          g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
        }
        mips = true;
      }
      lod = Math.max(0, Math.log2(rowsPerPx) + lodBias);
    }
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.uniform1i(u('uPhoto'), 0);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, shoreTex);
    g.uniform1i(u('uShore'), 1);
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_2D, moreTex);
    g.uniform1i(u('uMore'), 3);
    sim!.bind(prog!, 2);
    g.uniform4f(u('uPix'), 0, TOP_ROW, W / canvas.width, rowsPerPx);
    g.uniform1f(u('uH'), canvas.height);
    g.uniform4f(u('uTex'), TOP_ROW, 1 / W, 1 / ROWS, lod);
    g.uniform3f(u('uMoreAt'), FOOT, 1 / MORE_ROWS, more ? 1 : 0);
    g.uniform1f(u('uShare'), share);
    oneUniforms(g, u, map, cell, more ? ONE_LAST : FOOT - 0.5, now);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindVertexArray(null);
  };
  const frame = (ms: number) => {
    raf = 0;
    if (!awake || dead) return;
    const now = manual ? manualNow : ms;
    const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 1 / 60;
    const t = sinceTouch(now)[0];
    if (!gl || lost || !sim || !ready || !(s > 0)) {
      // (the photograph's water is not in hand yet: a touch waits a few seconds for it, no longer)
      if (t > 4) return sleep();
      return wake();
    }
    if (last && onScreen) {
      const d = now - last;
      times.push(d);
      if (times.length > 900) times.shift();
      // frames that run long while the water moves: the coarser grid, taken when the water next rests (a field is
      // not carried from one grid to another, and the photograph's ripples going at a stroke while the lake's ran on
      // was the two waters disagreeing); never none (not where a tier is held for a check)
      if (gov.forced === null && !manual && !slow) {
        win.push(d);
        if (win.length >= 30) {
          const med = [...win].sort((a, b) => a - b)[15];
          win = [];
          slowRun = med > 22 ? slowRun + 1 : 0;
          if (slowRun >= 2) {
            slowRun = 0;
            slow = 1;
          }
        }
      }
    }
    last = now;
    // (with a lake under the foot the two waters keep one beat: the same steps in the same frames)
    const moving = sim.step(below > 0 && !manual ? oneSteps(now) * ONE_STEP : dt);
    if (!moving) {
      // (the simulation's programs are still being compiled on the first touch: it is waited for)
      if (!moved && waited++ < 240) return wake();
      return sleep();
    }
    moved = true;
    const gone = (t - settleTo) * 1000;
    if (gone >= SHOW_MS) return sleep();
    if (!onScreen) {
      // (just off the top of the window: the water is kept going, no picture of it is made)
      hide();
      return wake();
    }
    if (!big) size(true);
    if (!shown) shownAt = now - 1000 / 60;
    const share = Math.min(1, (now - shownAt) / SHOW_MS) * (gone > 0 ? 1 - gone / SHOW_MS : 1);
    // (at a tier that draws the lake at a lower rate, in the frames the lake is drawn in; the first picture at once)
    if (shown && !oneDrawDue(now, fps())) return wake();
    draw(share, now);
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
    if (sim && !big && onScreen) size(true);
    return !!sim;
  };
  /** The water has been touched. */
  const touch = () => {
    if (awake) return;
    awake = true;
    setSynced(below > 0 && !manual);
    wakes++;
    touchAt = now0();
    waited = 0;
    moved = false;
    wake();
  };

  // --- the pointer on the photograph's water (asked by the one pointer, lab/_high-places-reflect-glsl.ts) ---------------
  const can = () => enabled && !dead && !lost && !document.hidden && s > 0 && level() < 2;
  /** Whether the photograph is being shown at all (the page puts the stage away at its top, and fades its pictures). */
  const seen = () => {
    const el = photo as HTMLElement & { checkVisibility?: (o?: Record<string, boolean>) => boolean };
    return el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true }) : true;
  };
  /** A stroke at this v is within the field, and there is a field to take it. */
  const takes = (v: number) => near && can() && v <= map.vF + below + ONE_EDGE && seen() && regrid();
  const leave = join(
    {
      cell: () => (can() ? LEVELS[level()].cell : 0),
      /** The pointer's place on the photograph's water, from its shoreline to the stage's foot. (Layout is read
       *  here, on a pointer's own event or in the frame after the page has moved under a resting pointer.) */
      at(e, stone): OnePoint | null {
        if (e.pointerType !== 'mouse' || !onScreen || !can()) return null;
        if (stone && (e.target as Element | null)?.closest?.(CONTROL)) return null;
        const r = stage.getBoundingClientRect();
        if (r.width < 2 || boxW < 2) return null;
        // (the stage may be under the page's transform, growing out of the opening photograph's place: undone here)
        const k = boxW / r.width;
        const col = ((e.clientX - r.left) * k - x0) / s;
        const row = ((e.clientY - r.top) * k - y0) / s;
        if (col < 0 || col > W || row > map.foot || row < shoreRow(col)) return null;
        if (!seen()) return null;
        return { u: colToU(map, col), v: rowToV(map, row), g: rowToG(map, row), lake: false };
      },
      stroke(u0, v0, u1, v1, radius, depth) {
        if (!takes(Math.min(v0, v1))) return false;
        sim!.stroke(u0, v0, u1, v1, radius, depth);
        touch();
        return true;
      },
      drop(pu, pv, radius, depth) {
        if (!takes(pv)) return false;
        sim!.drop(pu, pv, radius, depth);
        touch();
        return true;
      },
      calm() {
        if (awake) sleep();
        else if (viewed && gl && !lost) sim?.clear();
      },
    },
    true,
  );
  const unfoot = onFoot(() => {
    if (s > 0) recoord();
  });

  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting && e.intersectionRatio > 0;
    // (coming back on screen costs nothing: the canvas is made again by the next frame or the next touch)
    if (onScreen) return;
    hide();
    size(false);
  });
  io.observe(stage);
  // (near: the lake under the foot is in the window and within the field's reach of the foot)
  const ioNear = new IntersectionObserver(
    ([e]) => {
      near = e.isIntersecting;
      if (near) return;
      if (awake) sleep();
      stow();
    },
    { rootMargin: `${Math.round(ONE_BELOW / 2)}px 0px 0px 0px` },
  );
  ioNear.observe(stage);
  const onHide = () => {
    if (document.hidden && awake) sleep();
  };
  document.addEventListener('visibilitychange', onHide);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    ready = false;
    more = false;
    sleep();
  };
  const onBack = () => {
    lost = false;
    tex = null;
    if (!init()) lost = true;
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onBack);
  const unhook = () => {
    leave();
    unfoot();
    io.disconnect();
    ioNear.disconnect();
    document.removeEventListener('visibilitychange', onHide);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onBack);
    if (manual) setClock(null);
  };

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
    unhook();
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
      if (!on && awake) sleep();
    },
    state() {
      const sorted = [...times].sort((a, b) => a - b);
      const size = sim?.size ?? [0, 0];
      return {
        awake, shown, enabled, onScreen, near, ready, more, lost, tier: gov.tier, level: level(), slow, cell, fps: fps(), simLevel, wakes,
        sinceTouch: Math.round(sinceTouch(now0())[0] * 1000), cameAfterMs: Math.round(cameAfter * 10) / 10,
        canvas: [canvas.width, canvas.height], mp: Math.round((canvas.width * canvas.height) / 1e4) / 100, own: rowsPerPx === 1 && canvas.width === W,
        css: [canvas.style.left, canvas.style.top, canvas.style.width, canvas.style.height],
        sim: size, simCells: size[0] * size[1],
        // (two full-float states and a half-float slope a cell; the canvas's two buffers; the photograph's water and the reflection under it)
        simMB: Math.round((size[0] * size[1] * 40) / 1e5) / 10, canvasMB: Math.round((canvas.width * canvas.height * 8) / 1e5) / 10, texMB: Math.round((W * (ROWS + (more ? MORE_ROWS : 0)) * 4 * (mips ? 4 / 3 : 1)) / 1e5) / 10,
        gpuMs: Math.round((sim?.gpuMs() ?? 0) * 100) / 100,
        frames: times.length, med: sorted.length ? Math.round(sorted[sorted.length >> 1] * 10) / 10 : 0, p95: sorted.length ? Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10 : 0, worst: sorted.length ? Math.round(sorted[sorted.length - 1] * 10) / 10 : 0,
        map, below, joined: below > 0, topRow: TOP_ROW, rows: ROWS, reach: [tune.reachV, tune.reachU], settle: tune.settle,
      };
    },
    destroy() {
      dead = true;
      sleep();
      unhook();
      sim?.destroy();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
