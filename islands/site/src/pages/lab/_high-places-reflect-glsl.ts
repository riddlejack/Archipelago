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
//    its window reaches. So a wake near the foot is in both, made of the same numbers. The pointer is the visitor's,
//    moving or resting while the page moves under it (October 28, 2026: a still pointer draws a line down the water
//    as the page scrolls), or the ghost pointer's (oneGhost, once, from the room's lake), each on a path of its own.
//    And one beat (oneSteps):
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
import { cue } from '../../sound/cue';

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

/** The wake as it is laid (the review pass of October 8, 2026). One furrow along the pointer's path, as the lake
 *  had it, showed on the photograph as a glass rod for its first second: a single smooth trench, steep enough to
 *  pull colours hundreds of px along itself, and no rings until its waves had had time to part. So a path is laid
 *  already parted: a narrower, shallower furrow (FINE of the wake's radius, CENTRE of its depth) with a low ridge
 *  either side of it (SIDE of its depth, APART radii out: the furrow's own first crest), which is the cross-section
 *  the furrow would have opened into; and every RING px of path a small stone's dent, which opens into rings at
 *  once (a stone reads as water in its first frame). A path is laid when there are LONG radii of it, or after
 *  WAIT ms (three strokes a time: the simulation takes four a step). (CENTRE 0.5, SIDE 0.3 and a ring's depth 2.4
 *  first, with the look-up's limit at 50 and 200: the furrow still shone as a line for its first third of a
 *  second, and by a second and a half the water was a braid. As they are, the rings are what is seen.) */
const WAKE_LAID = { fine: 0.62, centre: 0.34, side: 0.22, apart: 1.9, long: 2.6, wait: 50, ring: 90, ringRadius: 0.62, ringDepth: 3 };
/** The start of a fast drag (October 16, 2026). Laid as above, a fast drag's first third of a second was still a
 *  fine bright line: the furrow is straight and the same all along, so its walls move the look-up the same way all
 *  along it, and its stones' rings have not yet grown. Further on in a drag the rings behind the pointer are what is
 *  seen; at its start there is nothing else. So for the first UNTIL seconds of a path the furrow is not laid, and
 *  the stones come every RING px, RING_RADIUS times the size of the wake's own and RING_DEPTH of the wake's depth:
 *  rings from the first frame. Those numbers make it stir about as much as the furrow and its stones together: the
 *  first third's stretch differs from the water at rest, at 1 and 3 s, by 3.7 and 5.3 levels on the photograph's
 *  water against 3.8 and 5.8, and by 4.8 and 7.1 on the lake against 4.2 and 5.8 (2.4 deep and the wake's size,
 *  it was 2.3 and 2.9 on the photograph's: by three seconds calmer than the rest of the wake; twice the size, the
 *  lake's first stones were fat lenses). The furrow comes back from UNTIL to TO seconds (the stones going back to
 *  the wake's own; over 0.33 to 0.5 s the stretch where both were laid stirred 23% more than the wake had there at
 *  1 s, and 38% at 3 s; over 0.33 to 0.4, 11% and 20%, and the wake beyond it as before, 4.3 and 10.0 levels against
 *  4.3 and 9.8). All this only where the pointer goes faster than V0 CSS px a second (whole from V1):
 *  a slow drag, and the rest of every wake, are laid as above. (Measured headless at 1:1 on both waters, 2000 px
 *  a second at moves 8 and 16 ms apart, on a clock held frame by frame: the session's hpwake-tools.) */
const WAKE_YOUNG = { until: 0.33, to: 0.4, ring: 60, ringRadius: 1.2, ringDepth: 5.4, v0: 350, v1: 800 };
/** The look-up never moves further than this, image px across and rows up or down (a soft limit: the water's own
 *  rings, which move it by a fraction of these, are as they were; the fresh furrow's walls, which moved it by
 *  several times as much, are held to what a steep ripple gives back). */
const LIMIT_U = 40;
const LIMIT_V = 140;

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
  /** the wake as laid (false: the one furrow, as it was, and no limit on the look-up: ?wake=old) */
  laid: typeof WAKE_LAID | null;
  /** the start of a fast drag (null: laid as the rest of the wake, as on October 8: ?wake=r8) */
  young: typeof WAKE_YOUNG | null;
  limit: [number, number];
}
let tuned: OneTune | null = null;
/** ?rky= ?rkx= (the reaches), ?rfar= ?rside= (the far shore's), ?rfrom= ?rto= ?rfars= (the settling), ?rdepth=
 *  ?rrad= ?rdpow= ?rdmin= (the wake), ?rstone=; ?wake=old (the one furrow), ?wfine= ?wcentre= ?wside= ?wapart=
 *  ?wring= ?wringd= (the wake as laid), ?wake=r8 (no start of its own) ?wyuntil= ?wyto= ?wyring= ?wyringr= ?wyringd= ?wyv0=
 *  ?wyv1= (the start of a fast drag), ?rlu= ?rlv= (the look-up's limit) */
export function oneTune(): OneTune {
  if (tuned) return tuned;
  const Q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const num = (key: string, d: number) => (Q.has(key) && Number.isFinite(Number(Q.get(key))) ? Number(Q.get(key)) : d);
  const from = num('rfrom', SETTLE[0]);
  const old = Q.get('wake') === 'old';
  const yUntil = Math.max(0, num('wyuntil', WAKE_YOUNG.until));
  const yV0 = Math.max(0, num('wyv0', WAKE_YOUNG.v0));
  tuned = {
    young:
      old || Q.get('wake') === 'r8'
        ? null
        : {
            until: yUntil,
            to: Math.max(yUntil + 0.01, num('wyto', WAKE_YOUNG.to)),
            ring: Math.max(10, num('wyring', WAKE_YOUNG.ring)),
            ringRadius: Math.max(0.2, num('wyringr', WAKE_YOUNG.ringRadius)),
            ringDepth: num('wyringd', WAKE_YOUNG.ringDepth),
            v0: yV0,
            v1: Math.max(yV0 + 1, num('wyv1', WAKE_YOUNG.v1)),
          },
    laid: old
      ? null
      : {
          ...WAKE_LAID,
          fine: num('wfine', WAKE_LAID.fine),
          centre: num('wcentre', WAKE_LAID.centre),
          side: num('wside', WAKE_LAID.side),
          apart: num('wapart', WAKE_LAID.apart),
          ring: num('wring', WAKE_LAID.ring),
          ringDepth: num('wringd', WAKE_LAID.ringDepth),
        },
    limit: old ? [1e6, 1e6] : [Math.max(1, num('rlu', LIMIT_U)), Math.max(1, num('rlv', LIMIT_V))],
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
uniform vec2 uOneL;         // the furthest a look-up moves: image px across, rows up or down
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
  vec2 d = vec2(uOneK.y * max(g, uOneK.w) * su, uOneK.x * (1.0 + uOneK.z * far) * sv);
  // (a soft limit: a ring's facets, far inside it, are as they were; a fresh furrow's walls are held to it)
  return uOneL * tanh(d / uOneL);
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
  gl.uniform2f(loc('uOneL'), t.limit[0], t.limit[1]);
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
  /** The pointer's place on this water; null where it is not on it. (A pointer resting while the page moves under
   *  it, and the ghost pointer, are asked the same way: `e` then carries only the point and its target.) */
  at(e: PointerEvent, stone: boolean): OnePoint | null;
  /** A stroke of the pointer's path, and a stone, in the one water's coordinates. Each water takes what falls in
   *  its own field (and says whether it did). */
  stroke(u0: number, v0: number, u1: number, v1: number, radius: number, depth: number): boolean;
  drop(u: number, v: number, radius: number, depth: number): boolean;
  /** Still water again: every ripple on it gone at once (oneCalm). */
  calm(): void;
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

/** Whether the one water is drawn in the frame at `now` (requestAnimationFrame's time, the same in both waters) at
 *  `fps` a second (0: every frame). Decided once a frame, so where the governor's tier draws the lake at 30 a second
 *  the photograph's water is drawn in the same frames: each deciding for itself, the two could be drawn a frame apart,
 *  a shear along the foot (bead site-k8o). */
let drawAt = -1e12;
let drawNow = NaN;
let drawDue = true;
export function oneDrawDue(now: number, fps: number): boolean {
  if (!fps) return true;
  if (now === drawNow) return drawDue;
  drawNow = now;
  drawDue = now < drawAt || now - drawAt >= 1000 / fps - 3;
  if (drawDue) drawAt = now;
  return drawDue;
}

/** A pointer's path across the water: the visitor's, and the ghost pointer's (components/room/ghost.ts), each its
 *  own, so the two are never joined into one stroke. */
interface Path {
  last: (OnePoint & { cx: number; cy: number; at: number }) | null;
  /** px of path since the last ring was laid, when a path was last laid, and when this path began */
  ringRun: number;
  laidAt: number;
  pathAt: number;
}
const newPath = (): Path => ({ last: null, ringRun: 0, laidAt: -1e12, pathAt: -1e12 });
const mine = newPath();
const ghosts = newPath();
/** the visitor has touched the water since the page loaded (the ghost then has nothing to show them) */
let found = false;
let sx = NaN;
let sy = NaN;
const pointOf = (e: PointerEvent, stone: boolean): OnePoint | null => {
  for (const w of waters) {
    const p = w.at(e, stone);
    if (p) return p;
  }
  return null;
};
/** a pointer at this window point, as the waters ask one (a resting pointer, or the ghost's) */
const pointerAt = (x: number, y: number): PointerEvent => ({ clientX: x, clientY: y, pointerType: 'mouse', button: 0, target: document.elementFromPoint(x, y) }) as unknown as PointerEvent;
/** the coarsest grid a stroke will be laid on (its radius is never under RADIUS_CELLS of it) */
const coarsest = () => waters.reduce((c, w) => Math.max(c, w.cell()), 0) || 4;
const touched = (v: number, took: boolean, now: number) => {
  if (!took) return;
  touchH = now;
  // (within reach of the foot: where the stage's field is, whether or not the stage is live)
  if (!foot || v <= foot.v + ONE_BELOW + ONE_EDGE) touchS = now;
};
const ramp = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The path reaches `p` (null: off the water), the pointer at (cx, cy) in the window. Returns whether the water took
 *  a stroke. */
const step = (path: Path, p: OnePoint | null, cx: number, cy: number): boolean => {
  const last = path.last;
  if (!p) {
    path.last = null;
    return false;
  }
  const now = clock();
  let took = false;
  if (last && now - last.at < PATH_MS && (p.lake && last.lake ? Math.hypot(p.u - last.u, p.v - last.v) : Math.hypot(cx - last.cx, cy - last.cy)) < PATH_PX) {
    const t = oneTune();
    const laid = t.laid;
    const cell = coarsest();
    const k = strokeAt((p.g + last.g) / 2, cell, t.wake, t);
    if (!laid) {
      const radius = k.radius * (0.8 + 0.5 * Math.random());
      const depth = k.depth * (0.7 + 0.6 * Math.random());
      for (const w of waters) took = w.stroke(last.u, last.v, p.u, p.v, radius, depth) || took;
    } else {
      const du = p.u - last.u;
      const dv = p.v - last.v;
      const len = Math.hypot(du, dv);
      const r = Math.max(RADIUS_CELLS * cell, k.radius * laid.fine);
      // (the path gathers until there is a stroke's length of it, or it has waited long enough: a stroke is laid
      // clear of the last one's end, see below, so it wants to be longer than it is wide)
      if (len < laid.long * r && now - path.laidAt < laid.wait) return false;
      path.laidAt = now;
      if (len > 0.01) {
        // Each stroke stops a radius short of the path's two ends. Laid end to end, two strokes each press their
        // whole depth where they meet, and the furrow was a string of beads a pointer's move apart; a radius
        // short, what the two press there adds up to the furrow's own depth (0.77 against 0.75).
        const short = Math.min(r, 0.5 * len - 0.25) / len;
        const au = last.u + du * short;
        const av = last.v + dv * short;
        const bu = p.u - du * short;
        const bv = p.v - dv * short;
        // (the simulation deepens a stroke by its length over its radius: here by the path's, over the wake's own)
        const depth = (k.depth * (0.85 + 0.3 * Math.random()) * Math.min(1.6, len / k.radius)) / Math.min(1.6, (len * (1 - 2 * short)) / r);
        // how much of the start of a fast drag this stroke is (WAKE_YOUNG): its time into the path, and the
        // pointer's speed on the screen over it (over 8 ms at least: a path's first stroke may be one move a
        // millisecond after the last where a browser does not hold moves to the frame, and a twitch is not a drag)
        const yg = t.young;
        const y = yg ? (1 - ramp((now - path.pathAt) / 1000, yg.until, yg.to)) * ramp((Math.hypot(cx - last.cx, cy - last.cy) * 1000) / Math.max(8, now - last.at), yg.v0, yg.v1) : 0;
        // the furrow, and a ridge either side of it where its first crest would stand
        const off = r * laid.apart;
        const nu = (-dv / len) * off;
        const nv = (du / len) * off;
        const c = depth * laid.centre * (1 - y);
        const sd = -depth * laid.side * (1 - y);
        if (y < 0.99) {
          for (const w of waters) {
            took = w.stroke(au + nu, av + nv, bu + nu, bv + nv, r, sd) || took;
            took = w.stroke(au, av, bu, bv, r, c) || took;
            took = w.stroke(au - nu, av - nv, bu - nu, bv - nv, r, sd) || took;
          }
        }
        // a small stone's dent now and then along the way: rings, from its first frame
        path.ringRun += len;
        if (path.ringRun >= laid.ring + (yg ? (yg.ring - laid.ring) * y : 0)) {
          path.ringRun = 0;
          const ring = strokeAt((p.g + last.g) / 2, cell, t.stone, t);
          const rr = Math.max(RADIUS_CELLS * cell, ring.radius * laid.ringRadius * (yg ? 1 + (yg.ringRadius - 1) * y : 1) * (0.9 + 0.3 * Math.random()));
          const rd = k.depth * (laid.ringDepth + (yg ? (yg.ringDepth - laid.ringDepth) * y : 0)) * (0.7 + 0.6 * Math.random());
          const side = (Math.random() - 0.5) * 1.2;
          for (const w of waters) took = w.drop(p.u + nu * side, p.v + nv * side, rr, rd) || took;
        }
      }
    }
    touched(Math.min(last.v, p.v), took, now);
  } else {
    // (a path begins: its first ring is laid a third of the way to the next)
    path.ringRun = (oneTune().laid?.ring ?? 0) * 0.66;
    path.pathAt = now;
  }
  path.last = { ...p, cx, cy, at: now };
  return took;
};
/** A stone where a press lands (null: off the water). Returns whether the water took it. */
const stone = (p: OnePoint | null): boolean => {
  if (!p) return false;
  const t = oneTune();
  const k = strokeAt(p.g, coarsest(), t.stone, t);
  let took = false;
  for (const w of waters) took = w.drop(p.u, p.v, k.radius, k.depth) || took;
  touched(p.v, took, clock());
  return took;
};

// The visitor's pointer. Jack, October 28, 2026: a pointer resting while the page scrolls should still draw a wake on the water, a straight stroke running downward. So the page moving under a resting pointer moves the pointer's place on the water, and its path is
// laid as if the pointer had moved there: in the frame after each scroll, at the place the pointer rests (the last
// move's, or the last wheel's, which knows where the pointer is before it has ever moved). Chrome's own move with
// unchanged coordinates when the page moves under a resting pointer is left to that frame, so every browser draws
// the same line. ?scrolltrail=off: only the pointer's own moves draw (as until October 28).
const TRAIL = typeof location === 'undefined' || new URLSearchParams(location.search).get('scrolltrail') !== 'off';
/** where the visitor's pointer rests (window px), while it is a mouse's and over the page */
let rest: { x: number; y: number } | null = null;
let restRaf = 0;
/** The sound's cue (sound/cue.ts; nothing unless sound is on): the visitor's pointer moving in the water, at its own
 *  speed in window px a second, and a stone where they press. Only the pointer's own moves: a page scrolled under a
 *  resting pointer draws its line in the water (above) but is not heard (Jack, November 2, 2026: "It's supposed to
 *  line up with when your cursor is actually splashing around in the water"). Only the visitor's: the ghost's hand
 *  goes through oneGhost. */
let skimAt: { x: number; y: number; t: number } | null = null;
const skim = (p: OnePoint | null, x: number, y: number) => {
  if (!p) {
    skimAt = null;
    return;
  }
  const t = performance.now();
  if (skimAt && t - skimAt.t < 150 && t > skimAt.t) cue('lake-skim', { speed: (Math.hypot(x - skimAt.x, y - skimAt.y) * 1000) / (t - skimAt.t) });
  skimAt = { x, y, t };
};
const onMove = (e: PointerEvent) => {
  if (e.screenX === sx && e.screenY === sy) return;
  sx = e.screenX;
  sy = e.screenY;
  rest = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
  const p = pointOf(e, false);
  if (step(mine, p, e.clientX, e.clientY)) found = true;
  skim(p, e.clientX, e.clientY);
};
const onDown = (e: PointerEvent) => {
  if (e.button !== 0) return;
  if (stone(pointOf(e, true))) {
    found = true;
    cue('lake-stone', { x: e.clientX });
  }
};
const onWheel = (e: WheelEvent) => {
  rest = { x: e.clientX, y: e.clientY };
};
const onOut = () => {
  rest = null;
  mine.last = null;
};
const scrolled = () => {
  restRaf = 0;
  if (!rest) return;
  const p = pointOf(pointerAt(rest.x, rest.y), false);
  if (step(mine, p, rest.x, rest.y)) found = true;
};
const onScroll = () => {
  if (!restRaf && rest) restRaf = requestAnimationFrame(scrolled);
};

/** The ghost pointer's hand on the one water (components/room/ghost.ts, mounted by the room's lake). */
export const oneGhost = {
  /** Is this window point on the water, as a pointer there would find it? */
  on: (x: number, y: number): boolean => !!pointOf(pointerAt(x, y), false),
  move: (x: number, y: number): void => void step(ghosts, pointOf(pointerAt(x, y), false), x, y),
  stone: (x: number, y: number): boolean => stone(pointOf(pointerAt(x, y), true)),
  end: (): void => {
    ghosts.last = null;
  },
  /** the visitor has touched the water themselves */
  found: (): boolean => found,
};

/** The one water still again, on both sides of the foot: every ripple gone and the paths forgotten, as if it had never
 *  been touched (Jack, November 5, 2026: once the page is back up at the photograph, "if you scroll back into the
 *  water, your existing ripples should go away ... reset the water to be still again ... just in case someone wants
 *  to see it from scratch and play with it again"). The room's lake calls it when the stage is put away at the top
 *  (high-places/_lake.ts). The ghost pointer is not given back: it has shown the water once. */
export function oneCalm(): void {
  for (const w of waters) w.calm();
  mine.last = null;
  ghosts.last = null;
  skimAt = null;
  touchS = -1e12;
  touchH = -1e12;
}

/** A water joins (the photograph's is asked first where the pointer is). Returns the way to leave. */
export function join(w: OneWater, first = false): () => void {
  if (!waters.length) {
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    if (TRAIL) {
      window.addEventListener('wheel', onWheel, { passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });
      document.documentElement.addEventListener('pointerleave', onOut);
    }
  }
  if (first) waters.unshift(w);
  else waters.push(w);
  return () => {
    const i = waters.indexOf(w);
    if (i >= 0) waters.splice(i, 1);
    if (!waters.length) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onScroll);
      document.documentElement.removeEventListener('pointerleave', onOut);
      cancelAnimationFrame(restRaf);
      restRaf = 0;
      mine.last = null;
      ghosts.last = null;
    }
  };
}
