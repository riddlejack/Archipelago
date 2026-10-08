// One water across the foot of the Sixty-eight frames photograph (High places room): what the photograph's own
// water (lab/_high-places-reflect.ts, a canvas in the stage) and the lake under its foot (lab/_high-places-dawn.ts,
// a canvas riding the page) have in common, so that a wake is one wake on both sides of the foot.
//
// Jack asked, October 7, 2026, for all water in the photograph to respond to the pointer, its reflections rippling and then calming, seamless with the water beneath, and for the effect to weaken with distance.
//
// The two are two canvases in two WebGL contexts, so there are two simulations (components/room/water-sim.ts, the
// lake's tuning in both). They are made to hold the same water near the foot by three things kept here:
//
// 1. One set of coordinates (OneMap, rowToV; oneV in the shader).
//      u = the page's x.
//      v = the page's y times `k` (the lake's own convention: its water lies at a slant, two units a px) at the
//          stage's foot, where the stage rests in the page, and everywhere below it;
//          vF + f ln((r - rh) / (F - rh)) above it, for the picture's row r, with F the row at the stage's foot, rh
//          the water's horizon and f = (F - rh) s k (s: CSS px a row), so the two meet at the foot with the same
//          slope. A ring is a circle in (u, v): on screen an ellipse twice as wide as tall at the foot and below it,
//          flatter and flatter toward the far shore.
//    The lake says where the foot is (setFoot, with its layout); without a lake (a lab page) the photograph's water
//    stands alone, its foot the picture's own.
// 2. One pointer (join). A single pair of listeners asks each water whether the pointer is on it, makes one path
//    of it across the foot, scales a stroke by the distance (strokeAt: the lake's own wake at the foot and below,
//    smaller and shallower toward the far shore), and hands every stroke and stone to both waters. Each takes what
//    falls within its own field: the stage's runs on ONE_BELOW units under the foot, the lake's as far above it as
//    its window reaches. So a wake near the foot is in both, made of the same numbers. And one beat (oneSteps):
//    while the photograph's water is awake both simulations take the same number of steps in every frame, counted
//    here once. (Each counting for itself, the two came to step in different frames now and then, and a field one
//    step ahead of the other showed as a shear along the foot: the join's row differed by 4.7 levels in a crossing
//    wake against 1.2 at rest.)
// 3. One way of showing a disturbed reflection (ONE_WATER_GLSL, pasted into both shaders after WATER_SIM_GLSL).
//    A pixel of water shows the picture looked up through the surface's slope there, as a mirror would give it: a
//    facet tipped toward or away from the camera gives back a place far up or down the reflection (REACH_V rows
//    for a slope of one), a facet tipped sideways a place to the side (REACH_U px at the foot, less toward the far
//    shore). A pixel near the far shore covers many cells of water: its slope is the mean over what it covers (two
//    heights, differenced), so far ripples flatten out and do not sparkle. No look-up goes above the shoreline (it
//    folds back down into the water) or past the last row of the reflection carried on under the photograph. Below
//    the foot every factor of distance has its value at the foot.
//    The settling is an envelope on what is shown (oneSettle): whole until SETTLE[0] seconds after the last touch
//    and flat by SETTLE[1], sooner toward the far shore (FAR_SETTLE: a far ring is gone before it has grown as wide
//    on screen as a near one). Two clocks: the last touch within reach of the foot (anywhere a stroke lands in the
//    stage's field), which both waters use at the foot, and the last touch anywhere, which the lake's head passes to
//    ONE_BELOW units under the foot, where the stage's water no longer reaches.
//
// MEASURED (lab/_high-places-reflect-data.ts, REFLECT, from pipeline/high_places_reflect.py): the shoreline per
// column (the canvas's top edge and the pointer's upper limit) and the row the far mountain folds about.
// DRAWN, by eye beside raw frame 1 at 1:1: the horizon a little above that fold, the reaches, the far shore's
// share, the settling.
import { REFLECT } from './_high-places-reflect-data';

/** the lake's wake and its stone (a stroke's radius, world px, and its depth) */
export const ONE_WAKE = { radius: 10, depth: 0.8 };
export const ONE_STONE = { radius: 7, depth: 10 };
/** how much of the simulated slope is shown */
export const ONE_SHOWN = 2.4;
/** The water plane's horizon: HORIZON_ABOVE rows above the highest the far mountain's fold comes (its right end). */
const HORIZON_ABOVE = 2;
export const ONE_HORIZON = Math.floor(REFLECT.farAxis[0] - Math.abs(REFLECT.farAxis[1]) * (REFLECT.w / 2)) - HORIZON_ABOVE;
/** the shoreline's highest row, and the rows below the horizon nearer than which the mapping is not followed */
export const SHORE_TOP = Math.min(...REFLECT.shore);
export const FAR_ROWS = SHORE_TOP - ONE_HORIZON;
/** the last row there is a picture for: the reflection carried on under the photograph, to the end of its image */
export const ONE_LAST = REFLECT.top + REFLECT.h - 0.5;
/** The stage's field runs on this many units under the foot (and a stroke lower than that is the lake's alone);
 *  while the lake cannot be seen (the stage still over the window) it takes strokes this far above the foot. */
export const ONE_BELOW = 800;
export const ONE_ABOVE = 800;
/** a field is whole this far past its view (the simulation keeps 160 units beyond it, the outer 104 a sponge) */
export const ONE_EDGE = 56;
/** Image rows a look-up moves up or down for a slope of one toward the camera, and image px to the side at the foot
 *  for a slope of one across (each times ONE_SHOWN). */
const REACH_V = 2400;
const REACH_U = 500;
/** Toward the far shore: the look-up up and down is this much more at the horizon (by the square of the way
 *  there), and the look-up to the side never under this share of the foot's. Without them a drag 60 to 90 px under
 *  the shoreline left hairlines: the reflection there is streaked up and down, so a look-up a few rows up or down
 *  the same streak shows nothing. With them the houses' reflection breaks into thin level slices, as the far water
 *  does in raw frame 1 (by eye, at 1:1 beside it; tried at 6 and 1, which pulled the forest's colours in as specks). */
const FAR_V = 3;
const SIDE_MIN = 0.6;
/** a look-up that would go above the shoreline comes back down into the water by this share of the overshoot */
const FOLD = 0.6;
/** the settling, seconds after the last touch: whole until, flat by */
const SETTLE = [5, 12];
/** at the horizon the settling runs in this share of that time; the foot's from FAR_G of the way down the water */
const FAR_SETTLE = 0.5;
const FAR_G = 0.5;
/** Toward the far shore a stroke is smaller and shallower: its radius by the square root of the way down the water
 *  (never under RADIUS_CELLS cells, the shortest wave the grid carries), its depth by DEPTH_POW of it (never under
 *  DEPTH_MIN of the lake's). */
const RADIUS_CELLS = 1.5;
const DEPTH_POW = 0.5;
const DEPTH_MIN = 0.5;
/** the canvas's alpha along the shoreline: nothing to FEATHER[0] rows below it, whole from FEATHER[1]; the water's
 *  answer the same way, over ANSWER */
export const FEATHER = [2, 14];
export const ANSWER = [6, 40];
/** a pointer's path: from where it last was on the water, if that was this lately and this near (CSS px where an
 *  end is on the photograph's water; world px, as the lake has always had it, where both are on the lake) */
const PATH_MS = 700;
const PATH_PX = 220;

// --- the numbers a visit may try others of (the photograph's water's debug switches, read once, by a mount) ---------
export interface OneTune {
  reachV: number;
  reachU: number;
  farV: number;
  sideMin: number;
  settle: [number, number];
  farSettle: number;
  wake: { radius: number; depth: number };
  stone: { radius: number; depth: number };
  depthPow: number;
  depthMin: number;
}
let tuned: OneTune | null = null;
/** ?rky= ?rkx= (the reaches), ?rfar= ?rside= (the far shore's), ?rfrom= ?rto= ?rfars= (the settling), ?rdepth=
 *  ?rrad= ?rdpow= ?rdmin= (the wake), ?rstone= */
export function oneTune(): OneTune {
  if (tuned) return tuned;
  const Q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const num = (key: string, d: number) => (Q.has(key) && Number.isFinite(Number(Q.get(key))) ? Number(Q.get(key)) : d);
  const from = num('rfrom', SETTLE[0]);
  tuned = {
    reachV: num('rky', REACH_V),
    reachU: num('rkx', REACH_U),
    farV: num('rfar', FAR_V),
    sideMin: num('rside', SIDE_MIN),
    settle: [from, Math.max(from + 0.5, num('rto', SETTLE[1]))],
    farSettle: Math.min(1, Math.max(0.05, num('rfars', FAR_SETTLE))),
    wake: { radius: num('rrad', ONE_WAKE.radius), depth: num('rdepth', ONE_WAKE.depth) },
    stone: { radius: ONE_STONE.radius, depth: num('rstone', ONE_STONE.depth) },
    depthPow: num('rdpow', DEPTH_POW),
    depthMin: num('rdmin', DEPTH_MIN),
  };
  return tuned;
}

// --- the coordinates ---------------------------------------------------------------------------------------------------
export interface OneMap {
  /** CSS px per image px of the picture as shown at rest */
  s: number;
  /** the horizon's row, and the picture's row at the stage's foot */
  rh: number;
  foot: number;
  /** world v of the foot, world u of the picture's column 0 */
  vF: number;
  u0: number;
  /** world v per CSS px below the foot (the lake's slant) */
  k: number;
  /** world px per e-fold of the rows below the horizon: (foot - rh) s k */
  f: number;
}
export function oneMap(s: number, foot: number = REFLECT.foot, vF = 0, u0 = 0, k = 2, rh: number = ONE_HORIZON): OneMap {
  return { s, rh, foot, vF, u0, k, f: (foot - rh) * s * k };
}
/** World v of a picture row: logarithmic above the foot, the lake's own k s a row below it. */
export function rowToV(m: OneMap, row: number): number {
  if (row >= m.foot) return m.vF + (row - m.foot) * m.s * m.k;
  return m.vF + m.f * Math.log(Math.max(row - m.rh, FAR_ROWS) / (m.foot - m.rh));
}
/** The picture row of a world v (the inverse of rowToV). */
export function vToRow(m: OneMap, v: number): number {
  if (v >= m.vF) return m.foot + (v - m.vF) / (m.s * m.k);
  return m.rh + (m.foot - m.rh) * Math.exp((v - m.vF) / m.f);
}
/** World u of a picture column, and back. */
export const colToU = (m: OneMap, col: number): number => m.u0 + col * m.s;
export const uToCol = (m: OneMap, u: number): number => (u - m.u0) / m.s;
/** The way down the water at a row: 0 at the horizon, 1 at the foot and below it. */
export const rowToG = (m: OneMap, row: number): number => Math.min(1, Math.max(0, (row - m.rh) / (m.foot - m.rh)));
/** The shoreline's row at a column (the measured knots, joined by straight lines). */
export function shoreRow(col: number): number {
  const n = REFLECT.shore.length;
  const i = Math.min(n - 1, Math.max(0, col / REFLECT.shoreStep));
  const a = Math.floor(i);
  const b = Math.min(n - 1, a + 1);
  return REFLECT.shore[a] + (REFLECT.shore[b] - REFLECT.shore[a]) * (i - a);
}
/** A stroke g of the way down the water: the lake's wake (or stone) scaled for the distance, on a grid of `cell`. */
export function strokeAt(g: number, cell: number, of: { radius: number; depth: number }, t: OneTune = oneTune()): { radius: number; depth: number } {
  const x = Math.min(1, Math.max(0, g));
  return { radius: Math.max(RADIUS_CELLS * cell, of.radius * Math.sqrt(x)), depth: of.depth * Math.max(t.depthMin, Math.pow(x, t.depthPow)) };
}
const smoother = (x: number) => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** How much of the water's answer is shown t seconds after the last touch, at the foot (the shader's oneSettle at g = 1). */
export const settleAt = (t: number, tune: OneTune = oneTune()): number => 1 - smoother((t - tune.settle[0]) / (tune.settle[1] - tune.settle[0]));

// --- the shader's part ---------------------------------------------------------------------------------------------------
/** Paste after WATER_SIM_GLSL. oneTilt(col, row, hr): the look-up's move (image px across, rows down) for the pixel
 *  of water whose centre is at that column and row of the picture and which is 2 hr rows high. oneLook(at, d): the
 *  place on the picture that move gives. oneSettle(t, g): the settling. oneShore(col): the shoreline's row. */
export const ONE_WATER_GLSL = `
uniform sampler2D uShore;   // the shoreline's row at each knot
uniform vec4 uOne;          // CSS px per image px, the horizon's row, the picture's row at the stage's foot, world v there
uniform vec4 uOneU;         // world u of column 0, world v per CSS px below the foot, the grid's cell, the last row there is a picture for
uniform vec4 uOneK;         // rows up or down for a slope of one toward the camera, px across at the foot, the far shore's share more of the first, the least share of the second
uniform vec4 uOneS;         // the settling: whole until, flat by (seconds); the share of that time it takes at the horizon; px under the foot by which the lake's own clock has it
uniform vec2 uOneT;         // seconds since the water was last touched within reach of the foot, and anywhere
float oneShore(float col) { return texture(uShore, vec2((col / ${REFLECT.shoreStep.toFixed(1)} + 0.5) / ${REFLECT.shore.length.toFixed(1)}, 0.5)).r; }
float oneG(float row) { return clamp((row - uOne.y) / (uOne.z - uOne.y), 0.0, 1.0); }
float oneV(float row) {
  float span = uOne.z - uOne.y, k = uOne.x * uOneU.y;
  return row >= uOne.z ? uOne.w + (row - uOne.z) * k : uOne.w + span * k * log(max(row - uOne.y, ${FAR_ROWS.toFixed(1)}) / span);
}
float oneSettle(float t, float g) {
  float x = clamp((t / mix(uOneS.z, 1.0, smoothstep(0.0, ${FAR_G.toFixed(2)}, g)) - uOneS.x) / (uOneS.y - uOneS.x), 0.0, 1.0);
  return 1.0 - x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}
vec2 oneTilt(float col, float row, float hr) {
  if (uSimField.w < 0.5) return vec2(0.0);
  // what this pixel covers of the water, from its top edge to its foot, in world v
  float cell = uOneU.z;
  float va = oneV(row - hr), vb = oneV(row + hr);
  float dv = vb - va, vc = 0.5 * (va + vb), hv = 0.5 * max(dv, cell);
  float u = uOneU.x + col * uOne.x;
  vec4 wa = waterSim(vec2(u, vc - hv)), wb = waterSim(vec2(u, vc + hv));
  // its mean slope toward the camera: the stored slope where the pixel is within a cell, the two heights'
  // difference where it covers several (their mean slope exactly: far ripples flatten, they do not sparkle)
  float sv = mix(0.5 * (wa.y + wb.y), (wb.z - wa.z) / (2.0 * hv), smoothstep(1.5 * cell, 3.0 * cell, dv));
  float su = 0.5 * (wa.x + wb.x) * min(1.0, 3.0 * cell / max(dv, 1e-3));
  float g = oneG(row), far = (1.0 - g) * (1.0 - g);
  return vec2(uOneK.y * max(g, uOneK.w) * su, uOneK.x * (1.0 + uOneK.z * far) * sv);
}
vec2 oneLook(vec2 at, vec2 d) {
  float qx = clamp(at.x + d.x, 0.5, ${(REFLECT.w - 0.5).toFixed(1)});
  // never above the shoreline: a look-up that would cross it comes back down into the water
  float top = oneShore(qx) + ${FEATHER[0].toFixed(1)};
  float room = max(at.y - top, 0.0);
  float dy = d.y;
  if (dy < -room) dy = -room + (-room - dy) * ${FOLD.toFixed(2)};
  return vec2(qx, clamp(at.y + dy, min(top, at.y), uOneU.w));
}`;

/** The shoreline as a row of knots, on the unit bound when it is called (uShore). */
export function oneShoreTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, REFLECT.shore.length, 1, 0, gl.RED, gl.FLOAT, new Float32Array(REFLECT.shore));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
/** The chunk's uniforms but uShore, on the program in use. `last`: the last row this water has a picture for;
 *  `now`: the frame's time (requestAnimationFrame's), the same in both waters. */
export function oneUniforms(gl: WebGL2RenderingContext, loc: (name: string) => WebGLUniformLocation | null, m: OneMap, cell: number, last: number, now: number): void {
  const t = oneTune();
  const [tS, tH] = sinceTouch(now);
  gl.uniform4f(loc('uOne'), m.s, m.rh, m.foot, m.vF);
  gl.uniform4f(loc('uOneU'), m.u0, m.k, cell, last);
  gl.uniform4f(loc('uOneK'), t.reachV * ONE_SHOWN, t.reachU * ONE_SHOWN, t.farV, t.sideMin);
  gl.uniform4f(loc('uOneS'), t.settle[0], t.settle[1], t.farSettle, ONE_BELOW / m.k);
  gl.uniform2f(loc('uOneT'), tS, tH);
}

// --- the join: where the foot is, the two waters, one pointer, two clocks -----------------------------------------------
/** Where the two waters meet, as the lake lays it out: the picture's row at the stage's foot, its size as shown,
 *  the page x of its column 0 (the stage at rest), world v of the foot and world v per CSS px below it. */
export interface OneFoot {
  row: number;
  s: number;
  u0: number;
  v: number;
  k: number;
}
export interface OnePoint {
  u: number;
  v: number;
  /** the way down the water: 1 at the foot and on the lake */
  g: number;
  /** on the lake (under the foot), not on the photograph's water */
  lake: boolean;
}
export interface OneWater {
  /** the grid's cell now, world px (0: this water is not live) */
  cell(): number;
  /** The pointer's place on this water; null where it is not on it. `same`: the pointer itself has not moved (the
   *  page moved under it). */
  at(e: PointerEvent, stone: boolean, same: boolean): OnePoint | null;
  /** A stroke of the pointer's path, and a stone, in the one water's coordinates. Each water takes what falls in
   *  its own field (and says whether it did). */
  stroke(u0: number, v0: number, u1: number, v1: number, radius: number, depth: number): boolean;
  drop(u: number, v: number, radius: number, depth: number): boolean;
}
let foot: OneFoot | null = null;
const footFns = new Set<() => void>();
const waters: OneWater[] = [];
/** when the water was last touched within reach of the foot, and anywhere (the clock's ms) */
let touchS = -1e12;
let touchH = -1e12;
/** the clock strokes are timed on (the photograph's water's manual clock stands in for it, for the checks) */
let clock: () => number = () => performance.now();
export const oneFoot = (): OneFoot | null => foot;
export function setFoot(f: OneFoot | null): void {
  if (f === foot || (f && foot && f.row === foot.row && f.s === foot.s && f.u0 === foot.u0 && f.v === foot.v && f.k === foot.k)) return;
  foot = f;
  for (const fn of footFns) fn();
}
/** Told when the foot moves (a layout). Returns the way to stop being told. */
export function onFoot(fn: () => void): () => void {
  footFns.add(fn);
  return () => footFns.delete(fn);
}
export function setClock(fn: (() => number) | null): void {
  clock = fn ?? (() => performance.now());
}
/** Seconds since the last touch within reach of the foot, and since the last anywhere, at a frame's time. */
export function sinceTouch(now: number): [number, number] {
  return [Math.max(0, (now - touchS) / 1000), Math.max(0, (now - touchH) / 1000)];
}

/** the simulation's own step, seconds (components/room/water-sim.ts) */
export const ONE_STEP = 1 / 60;
let synced = false;
let beatAt = -1;
let beatN = 0;
let beatCarry = 0;
/** The photograph's water says when it is awake: from then until it sleeps the two waters keep one beat. */
export function setSynced(on: boolean): void {
  synced = on;
}
export const oneSynced = (): boolean => synced;
/** How many steps the one water takes in the frame at `now` (requestAnimationFrame's time, the same in both
 *  waters): the simulation's own count (a step every ONE_STEP of time gone by, two at most), kept in one place. */
export function oneSteps(now: number): number {
  if (now === beatAt) return beatN;
  const dt = beatAt < 0 || now - beatAt > 250 || now < beatAt ? ONE_STEP : (now - beatAt) / 1000;
  if (dt === ONE_STEP) beatCarry = 0;
  beatAt = now;
  beatCarry = Math.min(beatCarry + dt, 2 * ONE_STEP + 1e-4);
  beatN = 0;
  while (beatCarry >= ONE_STEP - 1e-4 && beatN < 2) {
    beatCarry -= ONE_STEP;
    beatN++;
  }
  return beatN;
}

let sx = NaN;
let sy = NaN;
let last: (OnePoint & { cx: number; cy: number; at: number }) | null = null;
const pointOf = (e: PointerEvent, stone: boolean, same: boolean): OnePoint | null => {
  for (const w of waters) {
    const p = w.at(e, stone, same);
    if (p) return p;
  }
  return null;
};
/** the coarsest grid a stroke will be laid on (its radius is never under RADIUS_CELLS of it) */
const coarsest = () => waters.reduce((c, w) => Math.max(c, w.cell()), 0) || 4;
const touched = (v: number, took: boolean, now: number) => {
  if (!took) return;
  touchH = now;
  // (within reach of the foot: where the stage's field is, whether or not the stage is live)
  if (!foot || v <= foot.v + ONE_BELOW + ONE_EDGE) touchS = now;
};
const onMove = (e: PointerEvent) => {
  // (Chrome sends a move with unchanged coordinates when the page moves under a resting pointer)
  const same = e.screenX === sx && e.screenY === sy;
  sx = e.screenX;
  sy = e.screenY;
  const p = pointOf(e, false, same);
  if (!p) {
    last = null;
    return;
  }
  const now = clock();
  if (last && now - last.at < PATH_MS && (p.lake && last.lake ? Math.hypot(p.u - last.u, p.v - last.v) : Math.hypot(e.clientX - last.cx, e.clientY - last.cy)) < PATH_PX) {
    const t = oneTune();
    const k = strokeAt((p.g + last.g) / 2, coarsest(), t.wake, t);
    const radius = k.radius * (0.8 + 0.5 * Math.random());
    const depth = k.depth * (0.7 + 0.6 * Math.random());
    let took = false;
    for (const w of waters) took = w.stroke(last.u, last.v, p.u, p.v, radius, depth) || took;
    touched(Math.min(last.v, p.v), took, now);
  }
  last = { ...p, cx: e.clientX, cy: e.clientY, at: now };
};
const onDown = (e: PointerEvent) => {
  if (e.button !== 0) return;
  const p = pointOf(e, true, false);
  if (!p) return;
  const t = oneTune();
  const k = strokeAt(p.g, coarsest(), t.stone, t);
  let took = false;
  for (const w of waters) took = w.drop(p.u, p.v, k.radius, k.depth) || took;
  touched(p.v, took, clock());
};
/** A water joins (the photograph's is asked first where the pointer is). Returns the way to leave. */
export function join(w: OneWater, first = false): () => void {
  if (!waters.length) {
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
  }
  if (first) waters.unshift(w);
  else waters.push(w);
  return () => {
    const i = waters.indexOf(w);
    if (i >= 0) waters.splice(i, 1);
    if (!waters.length) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      last = null;
    }
  };
}
