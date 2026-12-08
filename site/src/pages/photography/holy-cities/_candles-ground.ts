// Jerusalem's ground: the church's stone behind the photographs, from Jerusalem's head (under Florence's foot since
// October 9, 2026: GroundOptions.head; the room's top until then) to the Wall, lit by the
// candles and by nothing else (Jack, October 6, 2026, option A, "light on stone"; docs/photography-run/IMMERSION-2026-10-06.md).
//
//   import { mountCandleGround } from './_candles-ground';
//   const g = mountCandleGround({ scroll, photos, floats, nave, fade });
//   g.relayout(); g.info(); g.destroy();
//
// What it is. One canvas behind the photographs and under the rail, the whole width of the window, laid in the page
// (in `.scroll`, under every section's content) and moved with it, so the stone, its light and the photographs'
// shadows go up the screen exactly as the photographs do: the scroll only moves the page. It covers the window and a
// margin above and below, and is drawn for the stretch of the page it covers each frame.
//
// The wall is ashlar (_candles-ground-glsl.ts): courses of dressed limestone blocks, worn at the arrises, the faces
// tooled, pitted and sooted, dark brown where they are not lit. It is seen only by the candles in front of it:
//   - the small candles hanging in the gallery's black (_candles-lights.ts), each at its own distance from the wall:
//     the near ones (large, far from the wall) throw wide dim pools, the far ones (small, close to it) tight bright
//     ones that rake the stone so its joints and tooling stand out;
//   - the candles a visitor lights in that black (a click, as before): their light comes up with the flame;
//   - the nave's nearest stands (_candles.ts), seen through the arch: their light catches the roll of the sill's ledge
//     from behind, and nothing else of this face (the wall stands between them and it).
// Each candle's flame and its light flicker together on one clock (flicker() below): a slow breathing, and every
// eleven seconds or so a draught crossing the window from the left that makes each flame in turn dip, flutter and
// sway, its light and its shadows with it. Some candles send up a thread of smoke that widens and breaks into curls
// as it climbs, seen only where a candle lights it, so it shows in the dark between and beside the photographs.
//
// The photographs hang PHOTO_OFF px off the wall: a candle farther out than that throws each photograph's shadow onto
// the stone away from it, and the stone right round a photograph is darker (occlusion), so the photographs, dark as
// they are, stay the brightest things and never stand as boxes on a lit ground. While photographs fill most of the
// window the whole ground drops (GAIN_UNDER_PHOTOS); in the open black it is at full.
//
// The arch onto the nave (October 7, 2026; _candles-wall.ts archPlan): on this face a ring of voussoirs and the jambs'
// quoins in the same stone, the courses running on unbroken above, beside and below it, the sill a ledge like the
// others; inside its outline this canvas is black, and the nave's own canvas (the reveal and everything through it,
// _candles.ts) lies over that. No mask, no coping, no fade.
//
// The way out to the Western Wall (October 7, 2026; the plan is _candles-wall.ts dayPlan, the shader's side
// _candles-ground-glsl.ts). The masonry does not stop at the Holy Sepulchre's last photograph: it runs on, the same
// stone, to the foot of the Old City and on into Elsewhere (below). Under the church's last ledge its courses grow into the Western Wall's great drafted ashlars, and
// daylight comes up from below as a second light on the same stone, in the colours of Jack's Wall frames (the
// dressed face's median, 152,134,118: _wall.ts), in the open shade _wall.ts computed for 9 February 2025, 10:54 (the
// sun behind the face). The lamps and trays thin out and the last are still burning in it (_candles-lights.ts). The
// Wall's own painted sheet and its veil (_wall.ts wallGround) are no longer on the page; of the Wall's air (an overlay,
// mode 1) the light breathing as thin cloud passes is now in the stone's own light, and the motes and the haze are
// not drawn (they read as specks on the stone, not as light on it).
// This ground also tells the rail's inks what is painted behind them (_elevator.ts registerShaftGround; _inks.ts).
//
// Elsewhere and the ending (October 7, 2026; rows 11 and 12 of the join table; the plan is _candles-wall.ts elsePlan).
// The same canvas draws the same wall again from Elsewhere's top to the page's foot. There the wall is the church's own courses in a dark interior: its light under
// Elsewhere's rows is the Sagrada Família's glass, the lozenges and washes Jack liked, now light on the stone the
// camera faces and not an overlay of slabs seen from above (_candles-ground-glsl.ts glassAt, glassShade), drifting
// and breathing on the clock as they did; toward the ending the glass goes, top to foot over a screen of the page,
// and the candles come up on the same stone: a second set of lamps and trays (_candles-lights.ts, `floats2`), the
// arch once more with the nave through it (`arch2`, `nave2`), and the wall on under the sill and the colophon. The
// rail's inks are told the most the glass can paint behind them (glassInkLum).
//
// The Old City into Elsewhere (October 9, 2026; the plan is _candles-wall.ts leavePlan). Until then the band was in
// one stretch of the wall or the other, so the Old City's daylit stone went at once, whole, when Elsewhere's top came
// within the band, and the Old City's last row was left on the flat page. Now the two are one masonry: under the Old
// City's last row the drafted blocks run on, their courses shrinking back to the church's, to a ledge four tenths of
// the way to Elsewhere's first photograph; the daylight leaves from above downward, warm; from the ledge down the wall
// is Elsewhere's, dark, and the glass comes in only where the daylight has gone. The shader decides the stretch by
// each pixel's document y (uElse.z = 2), and a frame is given both stretches' lights and the ledges round the band,
// so every frame through the join draws all of it: nothing is switched. The rail's inks are answered across the
// whole join (leaveInkLum): dark ink over the ledge's line, light ink under it.
//
// Pointer: none of its own. The candle anywhere in the black (a click) is _candles-lights.ts's and the nave's; the
// ground answers it with light.
//
// Budget: two passes (the light at half resolution, the stone at RENDER_PX at most), idle off screen; the governor's
// tiers lower the scale, then (tier 3) the rate to thirty frames a second; tier 4, reduced motion and a phone draw
// still frames (the clock stopped at STILL_T, drawn again only when the page moves).
//
// Debug: ?ground=off takes it away; ?t=12.5 pins the clock (shared with the candles); ?tier=0..4; ?wallmp=2.45 sets
// the canvas's megapixels (the default, 2.45, is 0.91 px to the CSS px at 2000x1200; measured October 7 with
// ?gputime, headless, two other threads' Chromes on the GPU: about 3 to 4 ms a frame at 2.45, 12 to 16 at 6.7 (1.5 px
// to the CSS px), 22 to 33 at 11.9 (2 px), so it is not raised: the stone's shader has to get cheaper first);
// The stone's surface is kept (October 9, 2026): its normal, block and soot are the same at a place on the page in
// every frame, so they are written once into three float textures the canvas's size, a ring down the page, as rows of
// the page come into the band (a whole band on a jump or a new plan), and a frame only lights them. For that the
// band's top sits on the canvas's own rows down the page (at most half a canvas px from where it was). Measured with
// __hcGround.bench() (a frame drawn and the GPU made to finish it, one at a time; headless, a shared GPU): about 3 to
// 5 ms a frame before, 1 to 2 after; 59 MB of textures. ?gskip=cache draws every frame whole, as before;
// ?gskip=lazy,smoke,normal,soot,light,stone leave one part out, to see its cost.
// ?ledge=crisp tries the ledges' shadows read crisply (half-done, see softLedge below). ?gputime times each frame's
// two passes on the GPU (a timer query): info().gpu, in ms.

import { governor } from '../../../components/room/governor';
import { bandStill } from './_band-still';
import { lite } from './_titles';
import { AMB_CAP, DETAIL_FS, GLASS_CAP, LEAVE_WARM, LIGHT_FS, MAX_LEDGES, MAX_LIGHTS, MAX_PHOTOS, QUAD_VS, STONE_FS } from './_candles-ground-glsl';
import { DAY_CAP, GROW_PX, LEDGE_H, LEDGE_OUT, dayExposure, dayPlan, elsePlan, leaveExposure, leavePlan, ledgeLine, ledgeTop, ledgesWithArch, planDay, planElse, planLeave, setDayPlan, setElsePlan, setLeavePlan, type ArchPlan, type DayPlan, type ElsePlan, type LeavePlan } from './_candles-wall';
import { LINES, registerShaftGround } from './_elevator';
import type { FloatHandle } from './_candles-lights';
import type { CandlesHandle } from './_candles';

const RENDER_PX = 2.45e6;
const MARGIN = 0.12; // of the window's height, above and below
const PHOTO_OFF = 30;
const GAIN_UNDER_PHOTOS = 0.62;
const STILL_T = 3.7;
/** The band's still under it (_band-still.ts, site-50o): its px to a CSS px by the governor's tier. */
const STILL_PX = [0.35, 0.32, 0.28, 0.25, 0.25];
/** The broad bounce off the lit stone, which reaches into the gutters between the photographs. */
const BOUNCE = 0.07;
/** The smoke's gain. */
const SMOKE = 0.55;
/** The lamps' and candles' light: the peak irradiance, scaled by each one's own strength and distance from the wall. */
const FLOAT_I = 0.4;
/** The nave's stands, on the roll of the sill's ledge. */
const NAVE_I = 0.16;
const ALBEDO: [number, number, number] = [0.3, 0.26, 0.215];
const DEEP: [number, number, number] = [0.85, 0.55, 0.36]; // a dim light's tint (multiplies its own colour)
const SMOKE_C: [number, number, number] = [0.5, 0.42, 0.36];
/** The daylight's colour on the stone, each of luminance 1 (linear): the Wall's dressed face in Jack's frames (the
 *  median of bare stone in jerusalem-20250207-004: 152,134,118, _wall.ts), and the warmer light that comes up off the
 *  sunlit paving under the last ledge. */
const TINT_WALL: [number, number, number] = [1.254, 0.952, 0.724];
const TINT_UP: [number, number, number] = [1.77, 0.838, 0.335];
/** The candles' and the lamps' light on the stone of the rail's column where the daylight is, as luminance, at
 *  most (the last trays' bounce under the last ledge; measured on the painted pixels). */
const CANDLE_MOST = 0.006;

const srgbOf = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
/** The shader's tone curve on one linear channel (before sRGB). */
const tone = (x: number) => {
  const c = 1 - Math.exp(-x);
  return (c * c) / (c + 0.005);
};
/**
 * The colour (sRGB 0..1) and the relative luminance of the stone in the rail's column at a document y under the
 * plan's daylight, with no photograph near: what the shader paints there, by the same arithmetic. `k`: the stone's
 * own shade against a flat, mean stone's (1), held to its side of the mark as the shader holds it.
 */
export function stoneAt(p: DayPlan, y: number, k = 1): { rgb: [number, number, number]; lum: number } {
  const top = ledgeTop(p.ledge);
  let x = dayExposure(p, y) * k;
  if (y < top) x = Math.min(x, DAY_CAP.over);
  else if (y >= ledgeLine(p)) x = Math.max(x, Math.min(dayExposure(p, y), DAY_CAP.under));
  const u = Math.min(1, Math.max(0, (y - p.from) / (p.to - p.from)));
  const s = u * u * (3 - 2 * u);
  const lin = [0, 1, 2].map((i) => tone((TINT_UP[i] + (TINT_WALL[i] - TINT_UP[i]) * s) * x)) as [number, number, number];
  return { rgb: lin.map(srgbOf) as [number, number, number], lum: 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] };
}
/**
 * What the rail's ink has to be read against at a document y: over the last ledge's line the lightest the stone is
 * painted (the church's stones run to twice a mean stone's shade, the Wall's to half as much again; the candles'
 * light on top), under it the darkest (a dry joint between two great stones is four tenths of the face beside it).
 * Measured on the painted pixels at 2000x1200: the 99th and 1st percentiles of the stone behind each line.
 */
export function stoneInkLum(p: DayPlan, y: number): number {
  const top = ledgeTop(p.ledge);
  if (y < ledgeLine(p)) {
    // (the roll of the ledge's top faces up: the light from below does not reach it)
    const yy = Math.min(y, top - 0.01);
    const w = Math.min(1, Math.max(0, (yy - p.from) / (top - 20 - p.from)));
    return stoneAt(p, yy, 2.1 - 0.6 * w * w * (3 - 2 * w)).lum + CANDLE_MOST;
  }
  return stoneAt(p, y, 0.42).lum;
}

// ---- Elsewhere's glass, as the rail's inks need it ------------------------------------------------------------------
/** The glass's light arrives from up and to the right: px along the wall toward it for each px out from the wall. */
const GLASS_RAKE: [number, number] = [0.79, -1.275];
/** The lozenges' drift on the clock, px across and along (frame() moves them by sines of these amplitudes). */
const GLASS_DRIFT: [number, number] = [34, 46];
const GLASS_DIR: [number, number, number] = (() => {
  const l = Math.hypot(GLASS_RAKE[0], GLASS_RAKE[1], 1);
  return [GLASS_RAKE[0] / l, GLASS_RAKE[1] / l, 1 / l];
})();
/** The candles' and lamps' light on the stone of the rail's column from Elsewhere down, at most (before the tone
 *  curve): none of them stands in that column; this is their bounce. */
const CANDLE_ELSE = 0.012;
const f32 = Math.fround;
const fractOf = (x: number) => x - Math.floor(x);
/** The shader's hash11, in its own arithmetic. */
function hash11(p: number): number {
  p = f32(fractOf(f32(p * 0.1031)));
  p = f32(p * f32(p + 33.33));
  p = f32(p * f32(p + p));
  return fractOf(p);
}
const LOZ_DIR: [number, number] = [-0.62 / Math.hypot(0.62, 1), 1 / Math.hypot(0.62, 1)];
/** How much of a lozenge lies at (window x, document y) with the pattern moved by (dx, dy): glassAt's `env`, term for term. */
export function glassEnv(x: number, y: number, dx = 0, dy = 0): number {
  const gx = x + dx;
  const gy = y + dy;
  const along = gx * LOZ_DIR[0] + gy * LOZ_DIR[1];
  const across = gx * LOZ_DIR[1] - gy * LOZ_DIR[0];
  const li = Math.floor(across / 360);
  const lf = across - (li + 0.5) * 360;
  const hl = hash11(li * 1.7 + 0.3);
  const period = 1500 + 500 * hash11(li * 5.3);
  const ln = 300 + 140 * hash11(li * 2.9 + 1.1);
  const a0 = along - hl * period;
  const u = (a0 - Math.floor(a0 / period) * period) / ln;
  const wdt = 50 + 20 * hl;
  const soft = 11 + 0.012 * ln;
  let env = (1 - smooth(wdt - soft, wdt + soft, Math.abs(lf))) * smooth(-0.03, 0.04, u) * (1 - smooth(0.86, 0.95, u));
  env *= 1 - smooth(0.66, 0.95, u) * smooth(0.35, 1.05, Math.abs(lf) / wdt);
  return env;
}
const envCache = new Map<number, number>();
/** The most of a lozenge that can lie anywhere in the ink's column (window x 0 to `right`) at a document y, wherever
 *  the clock has drifted the pattern. */
function glassEnvMost(y: number, right: number): number {
  const key = Math.round(y) * 4096 + Math.round(right);
  const have = envCache.get(key);
  if (have !== undefined) return have;
  let most = 0;
  for (let x = 0; x <= right && most < 0.999; x += 12)
    for (const dx of [-GLASS_DRIFT[0], 0, GLASS_DRIFT[0]])
      for (const dy of [-GLASS_DRIFT[1], -0.5 * GLASS_DRIFT[1], 0, 0.5 * GLASS_DRIFT[1], GLASS_DRIFT[1]]) most = Math.max(most, glassEnv(x, y, dx, dy));
  // (between the places tried a lozenge's soft edge can stand a little higher)
  most = Math.min(1, most * 1.15 + (most > 0 ? 0.04 : 0));
  if (envCache.size > 6000) envCache.clear();
  envCache.set(key, most);
  return most;
}
/**
 * What the rail's ink has to be read against at a document y from Elsewhere down: the lightest the wall is painted
 * in the ink's column (the rail's, and the small labels at the photographs' left edge: window x 0 to `right`). The
 * shader holds the interior's dim light to AMB_CAP and a lozenge to GLASS_CAP times how much of it is there and how
 * much of the glass is left at that height (glassShade), so this is their sum through the shader's tone curve, with
 * the candles' bounce. No clock in it: the lozenges' drift is allowed for.
 */
export function glassInkLum(p: ElsePlan, y: number, right: number): number {
  const lv = leavePlan();
  const k = (1 - smooth(p.glassFrom, p.glassTo, y)) * (lv ? smooth(lv.glass0, lv.glass1, y) : 1);
  const env = k > 0 ? glassEnvMost(y, right) : 0;
  return tone(AMB_CAP + GLASS_CAP * env * k + CANDLE_ELSE);
}
/**
 * What the rail's ink has to be read against at a document y in the join from the Old City into Elsewhere, from where
 * the daylight begins to go to where it has gone: over the ledge's line the darkest the stone is painted (all of it
 * over the mark: a dry joint, four tenths of the face beside it, held to DAY_CAP.under as the shader holds it), under
 * the line the lightest (all of it under the mark: the shader holds the daylight and the interior's dim light
 * together to DAY_CAP.over). The shader's arithmetic, with the daylight's colour as it warms.
 */
export function leaveInkLum(p: LeavePlan, y: number): number {
  const x = leaveExposure(p, y);
  const warm = LEAVE_WARM * smooth(p.from, p.to, y);
  const tint = [0, 1, 2].map((i) => TINT_WALL[i] + (TINT_UP[i] - TINT_WALL[i]) * warm);
  const lumOf = (xx: number, add: number) => {
    const lin = tint.map((c) => tone(c * xx + add));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  if (y < p.line) return lumOf(Math.max(0.42 * x, Math.min(x, DAY_CAP.under)), 0);
  const ain = smooth(p.line, p.to, y);
  return lumOf(Math.min(2.6 * x, DAY_CAP.over - AMB_CAP * ain), AMB_CAP * ain) + CANDLE_MOST;
}

export interface GroundOptions {
  room: HTMLElement; // the room's root (its data-ink says which inks the rail has)
  scroll: HTMLElement; // the room's column (.scroll): the canvas is its first child, under every section
  photos: () => HTMLElement[]; // the photographs' frames in the stretch
  floats: FloatHandle | null;
  nave: CandlesHandle | null;
  /** document px: the ground at full above `from`, gone below `to` (where there is no way out to the Wall: `way`) */
  fade: () => { from: number; to: number };
  /** the way out to the Western Wall (document px): the foot of the Holy Sepulchre's last photograph where it rests,
   *  and the top of the Wall's section. With it the masonry runs on to the Old City's foot (_candles-wall.ts planDay). */
  way?: () => { sepFoot: number; wallTop: number } | null;
  /** the arch onto the nave, as the page is laid out now (null: no arch, the wall whole) */
  arch?: () => ArchPlan | null;
  /** Jerusalem's head (document px): the wall begins to show at `top` and is whole at `whole`; above `top` nothing
   *  of this ground is painted (the canvas is clear, and hidden once the band is wholly above it). Without it the
   *  wall runs from the page's top, as it did while Jerusalem was the room's first city. */
  head?: () => { top: number; whole: number };
  /** the landing (unused since October 9, 2026: the room no longer opens on this ground): the opener photograph's
   *  frame and id; its colours are the ground of the first screen. Not with `head`. */
  opener?: { frame: HTMLElement; id: string } | null;
  /** the passage from those colours into the stone (document px): it begins to show at t0, the candles have it at t1 */
  passage?: () => { t0: number; t1: number };
  /** Elsewhere and the ending (document px): Elsewhere's top, the foot of its last photograph where it rests, the
   *  page's foot; the ending's arch as the page is laid out now. With it the wall stands again from just over
   *  Elsewhere to the page's foot (_candles-wall.ts planElse). `rowsTop`: the top of its first photograph where it
   *  rests; with it, and the way out to the Wall, the Old City's masonry is joined to Elsewhere's (planLeave). */
  elsewhere?: () => { secTop: number; rowsTop?: number; rowsFoot: number; foot: number; arch: ArchPlan | null } | null;
  /** that stretch's own lamps, trays and planted tapers, and the nave seen through the ending's arch */
  floats2?: () => FloatHandle | null;
  nave2?: () => CandlesHandle | null;
}
export interface GroundHandle {
  relayout(): void;
  onScreen(): boolean;
  info(): Record<string, unknown>;
  /** ?gputime: forget the frames timed so far */
  gpuReset?(): void;
  /** n frames drawn now, one at a time, the GPU made to finish each: their costs in ms, sorted */
  bench?(n?: number): number[];
  destroy(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const frac = (x: number) => x - Math.floor(x);
const hash = (x: number) => frac(Math.sin(x * 127.1 + 311.7) * 43758.5453);

/**
 * A candle's flame at time t (s): k its brightness (about 1) and sway its sideways lean (px). A slow breath, and the
 * draughts: one crosses the window from the left every DRAUGHT_S seconds at DRAUGHT_V px/s, each its own strength;
 * where it passes, the flame dips, flutters at about eight a second for a moment, and sways, then settles.
 */
const DRAUGHT_S = 11;
const DRAUGHT_V = 700;
export function flicker(t: number, seed: number, x: number): { k: number; sway: number } {
  const a = seed * 6.2832;
  let k = 1 + 0.03 * Math.sin(1.9 * t + a) + 0.022 * Math.sin(4.3 * t + 2.7 * a) + 0.01 * Math.sin(9.7 * t + 5.1 * a);
  let sway = 1.2 * Math.sin(1.1 * t + a);
  const g0 = t - x / DRAUGHT_V + 3;
  const ev = Math.floor(g0 / DRAUGHT_S);
  const g = g0 - ev * DRAUGHT_S;
  const amp = 0.35 + 0.65 * hash(ev);
  if (g < 3.2) {
    const env = (g < 0.18 ? g / 0.18 : Math.exp(-(g - 0.18) / 0.65)) * amp * (0.65 + 0.35 * hash(seed * 91 + ev));
    k *= 1 - 0.2 * env + 0.13 * env * Math.sin(6.2832 * 8.3 * g + a);
    sway += env * 6 * Math.sin(6.2832 * 1.5 * g + a);
  }
  return { k, sway };
}

/**
 * ?gputime: the GPU's own time for what a context draws between begin() and end(), from a timer query (ms; the
 * results come a few frames late). stats(): how many frames were timed, their mean and longest, and the last 240.
 * Nothing is made, and begin() and end() do nothing, without the switch or the extension.
 */
export function gpuTimer(gl: WebGL2RenderingContext) {
  const ext = new URLSearchParams(location.search).has('gputime') ? (gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null) : null;
  const waiting: WebGLQuery[] = [];
  let open: WebGLQuery | null = null;
  let n = 0;
  let sum = 0;
  let most = 0;
  let last: number[] = [];
  return {
    begin() {
      if (!ext) return;
      // the results that have come
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = waiting.shift()!;
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          const ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
          n++;
          sum += ms;
          most = Math.max(most, ms);
          last.push(ms);
          if (last.length > 240) last.shift();
        }
        gl.deleteQuery(q);
      }
      if (waiting.length > 12) return;
      open = gl.createQuery();
      if (open) gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
    },
    end() {
      if (!ext || !open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      waiting.push(open);
      open = null;
    },
    stats: () => (ext ? { n, mean: n ? sum / n : 0, most, last: last.slice() } : null),
    reset() {
      n = 0;
      sum = 0;
      most = 0;
      last = [];
    },
  };
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('candle ground shader: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('candle ground program: ' + gl.getProgramInfoLog(p));
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export function mountCandleGround(o: GroundOptions): GroundHandle {
  const query = new URLSearchParams(location.search);
  const none: GroundHandle = { relayout() {}, onScreen: () => false, info: () => ({ off: true }), destroy() {} };
  if (query.get('ground') === 'off') return none;
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const wallMp = Number(query.get('wallmp'));
  const renderPx = Number.isFinite(wallMp) && wallMp >= 0.2 && wallMp <= 16 ? wallMp * 1e6 : RENDER_PX;
  // (HALF-DONE, October 7: the ledges' shadows read from the light's rows on each pixel's own side of a ledge's
  // edges, and ended on a line, are behind ?ledge=crisp. The soft dark band on the sill's face is still there with
  // it, so its cause is not the half-resolution light alone; until it is found the wall is drawn as it was.)
  const softLedge = query.get('ledge') !== 'crisp';
  // ?gskip=smoke,normal,soot,light,stone: leave one part of a frame out, to see what it costs (bench() below)
  // (cache: every pixel works the stone's surface out in every frame, as it did until October 9, 2026; lazy: the
  // smoke's noise on every pixel, likewise)
  const skips = new Set((query.get('gskip') ?? '').split(',').filter((k) => ['smoke', 'normal', 'soot', 'light', 'stone', 'cache', 'lazy'].includes(k)));
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.hcGround = '';
  canvas.style.cssText = 'position:absolute;left:0;top:0;z-index:0;display:block;pointer-events:none;will-change:transform;';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return none;
  const floatOk = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  const timer = gpuTimer(gl);
  let detailP: ReturnType<typeof program>, lightP: ReturnType<typeof program>, stoneP: ReturnType<typeof program>;
  let bakeP: ReturnType<typeof program> | null = null;
  // The stone's surface kept from frame to frame (see STONE_FS): only where float textures can be drawn into.
  const cached = floatOk && !skips.has('cache');
  const stoneSrc = (...defs: string[]) => STONE_FS.replace('precision highp float;', ['precision highp float;', ...defs.map((d) => `#define ${d}`), ...[...skips].map((k) => `#define SKIP_${k.toUpperCase()}`)].join('\n'));
  try {
    detailP = program(gl, QUAD_VS, DETAIL_FS);
    lightP = program(gl, QUAD_VS, LIGHT_FS);
    stoneP = program(gl, QUAD_VS, cached ? stoneSrc('GREAD') : stoneSrc());
    if (cached) bakeP = program(gl, QUAD_VS, stoneSrc('GBAKE'));
  } catch (err) {
    console.error(err);
    return none;
  }
  o.scroll.prepend(canvas);

  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const tex = (w: number, h: number, float: boolean, wrap: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  // the stone's surface, baked once
  const detail = tex(512, 512, false, gl.REPEAT);
  {
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, detail, 0);
    gl.viewport(0, 0, 512, 512);
    gl.useProgram(detailP.p);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.bindTexture(gl.TEXTURE_2D, detail);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  // the landing's colours: the opener photograph's smallest rendition, blurred, as a small texture (black until it comes)
  const fieldTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, fieldTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  if (o.opener) {
    fetch(`/photos/${o.opener.id}/480.webp`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => createImageBitmap(b, { resizeWidth: 96, resizeHeight: 52, resizeQuality: 'medium' }))
      .then((bm) => {
        const c = document.createElement('canvas');
        c.width = 48;
        c.height = 26;
        const g = c.getContext('2d')!;
        g.filter = 'blur(1.2px)';
        // (drawn larger than the canvas so the blur does not darken the edges)
        g.drawImage(bm, -6, -4, 60, 34);
        bm.close();
        gl!.bindTexture(gl!.TEXTURE_2D, fieldTex);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE, c);
        request();
      })
      .catch((err) => console.error('holy cities: the landing colours did not load', err));
  }
  let light0: WebGLTexture | null = null;
  let light1: WebGLTexture | null = null;
  const lightFb = gl.createFramebuffer()!;
  let lw = 0;
  let lh = 0;
  // the kept surface: three textures the canvas's size, a ring down the page (a row of the page is at its own row
  // number, round the texture); which rows of the page it holds, and for which plan of the wall
  const gFb = gl.createFramebuffer()!;
  let gTex: WebGLTexture[] = [];
  let gW = 0;
  let gH = 0;
  let haveRow = NaN;
  let haveKey = '';
  let bakes = { whole: 0, rows: 0 };

  // ---- geometry
  let W = 0; // css px
  let BH = 0; // the band's height, css px
  let px = 1;
  let scrollDoc = { left: 0, top: 0 };
  let tierSeen = -1;
  function size() {
    const vh = window.innerHeight;
    W = document.documentElement.clientWidth;
    BH = Math.round(vh * (1 + 2 * MARGIN));
    const dpr = Math.min(window.devicePixelRatio || 1, lite() ? 1.5 : 8);
    const tierK = [1, 0.85, 0.7, 0.6, 0.6][Math.min(4, gov.tier)];
    px = Math.min(dpr, Math.sqrt(renderPx / Math.max(1, W * BH))) * tierK;
    tierSeen = gov.tier;
    const cw = Math.max(2, Math.round(W * px));
    const ch = Math.max(2, Math.round(BH * px));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${BH}px`;
    const r = o.scroll.getBoundingClientRect();
    scrollDoc = { left: r.left, top: r.top + window.scrollY };
    canvas.style.left = `${-r.left}px`;
    if (cached && (gW !== cw || gH !== ch)) {
      gW = cw;
      gH = ch;
      for (const t of gTex) gl!.deleteTexture(t);
      gTex = [0, 1, 2].map(() => {
        const t = tex(cw, ch, true, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
        return t;
      });
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, gFb);
      gTex.forEach((t, i) => gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0 + i, gl!.TEXTURE_2D, t, 0));
      gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1, gl!.COLOR_ATTACHMENT2]);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
      haveRow = NaN;
    }
    const w2 = Math.max(2, Math.round(cw / 2));
    const h2 = Math.max(2, Math.round(ch / 2));
    if (w2 !== lw || h2 !== lh) {
      lw = w2;
      lh = h2;
      if (light0) gl!.deleteTexture(light0);
      if (light1) gl!.deleteTexture(light1);
      light0 = tex(lw, lh, floatOk, gl!.CLAMP_TO_EDGE);
      light1 = tex(lw, lh, floatOk, gl!.CLAMP_TO_EDGE);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, lightFb);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, light0, 0);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT1, gl!.TEXTURE_2D, light1, 0);
      gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    }
  }

  // the photographs: their frames, and where they rest (document px; for culling only)
  let frames: { el: HTMLElement; top: number; bottom: number }[] = [];
  /** How dark a photograph's own edge is, 0..1 (1: black, as the candles photograph's is): the stone round it falls
   *  away to black over a wider margin, so it melts into the dark rather than standing as a box on the lit wall. */
  const darkEdge = new Map<HTMLElement, number>();
  const sampling = new Set<HTMLElement>();
  const sampleEdge = (el: HTMLElement) => {
    const id = el.closest<HTMLElement>('figure[data-photo]')?.dataset.photo;
    if (!id || sampling.has(el)) return;
    sampling.add(el);
    // (its smallest rendition, fetched and decoded off the main thread: reading the shown <img> decoded the whole
    // photograph on the main thread, 33 ms a photograph, as each one loaded during the first scroll)
    fetch(`/photos/${id}/480.webp`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => createImageBitmap(blob, { resizeWidth: 24, resizeHeight: 24, resizeQuality: 'low' }))
      .then((bm) => {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 24;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(bm, 0, 0);
        bm.close();
        const d = g.getImageData(0, 0, 24, 24).data;
        let sum = 0;
        let n = 0;
        for (let y = 0; y < 24; y++)
          for (let x = 0; x < 24; x++) {
            if (x > 1 && x < 22 && y > 1 && y < 22) continue;
            const i = (y * 24 + x) * 4;
            sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
            n++;
          }
        darkEdge.set(el, 1 - smooth(8, 45, sum / n));
        const fr = frames.find((f) => f.el === el);
        if (fr) bstill.dirty(fr.top - 300, fr.bottom + 300);
        request();
      })
      .catch(() => darkEdge.set(el, 0)); // (an image from elsewhere cannot be read: treat its edge as light)
  };
  let openerBox = { left: 0, top: 0, width: 1, height: 1 };
  function readFrames() {
    const y = window.scrollY;
    if (o.opener) {
      const r = o.opener.frame.getBoundingClientRect();
      openerBox = { left: r.left, top: r.top + y, width: Math.max(1, r.width), height: Math.max(1, r.height) };
    }
    frames = o.photos().map((el) => {
      const r = el.getBoundingClientRect();
      return { el, top: r.top + y - 60, bottom: r.bottom + y + 60 };
    });
  }

  // ---- the loop
  const t0 = performance.now();
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  const still = () => rmQuery.matches || gov.tier >= 4 || lite();
  let raf = 0;
  let visible = false;
  let lastDraw = 0;
  let drawn: Record<string, unknown> = { lights: 0, photos: 0, ms: 0, gain: 1 };
  const uL = new Float32Array(MAX_LIGHTS * 4);
  const uLs = new Float32Array(MAX_LIGHTS * 4);
  const uLc = new Float32Array(MAX_LIGHTS * 4);
  const uLedge = new Float32Array(MAX_LEDGES * 4);
  const uP = new Float32Array(MAX_PHOTOS * 4);
  const uPk = new Float32Array(MAX_PHOTOS);
  const request = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  if (o.floats) o.floats.drive(true);
  /** Jerusalem's head: a light met at more than this many windows a second is lit without ceremony; the longest a light waits its turn (ms). */
  const FLING = 4;
  const KINDLE_MAX = 2400;
  /** Jerusalem's head: the lights kindle one after another, about this long apart (ms). */
  const KINDLE_GAP = 300;
  let nextKindle = 0;
  /** how fast the page is going, px a second (a light passed quickly is not watched kindling: it is simply lit) */
  let speed = 0;
  let speedAt = 0;
  let speedY = window.scrollY;
  const onSpeed = () => {
    const now = performance.now();
    const y = window.scrollY;
    const dt = now - speedAt;
    if (dt > 0 && dt < 250) speed = Math.max(Math.abs(y - speedY) / dt * 1000, speed * 0.6);
    else speed = 0;
    speedAt = now;
    speedY = y;
  };
  window.addEventListener('scroll', onSpeed, { passive: true });
  let driven2: FloatHandle | null = null; // (the ending's lights are mounted after this ground: driven once they are there)

  /**
   * A frame of the band for the window as it stands; or, with `bakeTop` (site-50o), the band laid with its top near
   * that document y and drawn as it rests there (the still clock, every light that has woken lit, nothing on the page
   * touched: no flame, no kindling, the canvas left where it is), for its still to copy. Returns the band's top as
   * drawn, or null where no frame was drawn (in a bake: nothing of the wall is there).
   */
  function frame(now: number, bakeTop?: number, force = false): number | null {
    const bake = bakeTop !== undefined;
    if (!bake) raf = 0;
    const vh = window.innerHeight;
    // (the page's scroll, for the photographs' places on it; and the window this frame is drawn for)
    const sy0 = window.scrollY;
    const sy = bake ? bakeTop + MARGIN * vh : sy0;
    const way = dayPlan();
    const fade = way ? { from: way.end - way.endFade, to: way.end } : o.fade();
    // (the band's top is on a row of the canvas's own grid down the page, so a place on the page is always drawn at
    // the same point of the stone, and its surface can be kept: at most half a canvas px from where it was)
    const pitch = BH / canvas.height;
    const bandRow = Math.round((sy - MARGIN * vh) / pitch);
    // (?gskip=cache, the old path, keeps the band's top where it was, so its frames are the old ones exactly)
    const bandTop = cached ? bandRow * pitch : sy - MARGIN * vh;
    // Joined (the Old City's masonry runs into Elsewhere's: leavePlan): the wall is one from Jerusalem's head to the
    // page's foot, and the band may lie across the join; `inElse` then says only whose arch, nave and glass the band
    // is nearer. Not joined: the band is in one stretch of the wall or the other (or in neither: the opener, Rome and
    // Florence, above Jerusalem's head), never in both.
    const ep = elsePlan();
    const lv = leavePlan();
    const jerHead = o.head?.() ?? null;
    const joined = !!ep && !!lv && !!way;
    const inElse = !!ep && (joined ? bandTop + BH / 2 > ep.top : bandTop + BH > ep.top);
    const inJer = joined ? !jerHead || bandTop + BH > jerHead.top : !inElse && bandTop < fade.to && (!jerHead || bandTop + BH > jerHead.top);
    if (bake) {
      if (!(bandTop + BH > 0 && (inJer || inElse))) return null;
    } else {
      visible = !document.hidden && bandTop + BH > 0 && (inJer || inElse);
      if (!visible) {
        canvas.style.visibility = 'hidden';
        bstill.show(null);
        return null;
      }
      canvas.style.visibility = '';
    }
    const isStill = bake || still();
    if (!bake) {
      if (!isStill && pinT === null) request();
      if (gov.tier !== tierSeen) {
        size();
        bstill.relayout();
      }
      if (!force && !isStill && (gov.tier === 3) && now - lastDraw < 30) return null;
      lastDraw = now;
    }
    const started = performance.now();
    const t = isStill ? STILL_T : clock();
    if (!bake) {
      canvas.style.transform = `translate3d(0,${(bandTop - scrollDoc.top).toFixed(2)}px,0)`;
      bstill.show(bandTop, BH);
    }

    // the lights within reach of the band
    type Lt = { x: number; y: number; z: number; I: number; col: [number, number, number]; smoke: number; sway: number; seed: number; lamp: number; power: number };
    const ls: Lt[] = [];
    const reach = (z: number) => 5 * z + 900; // (the bounce reaches farther than the pool)
    let kindling = false; // a candle the visitor lit is still coming up: draw again, even when the clock is still
    // (joined, a band near the join is lit by both stretches' lights: each is taken or left by its own reach below)
    const f2 = !!ep && (inElse || (joined && bandTop + BH > ep.top - 1600)) ? (o.floats2?.() ?? null) : null;
    const f1 = !inElse || (joined && bandTop < ep!.top + 1600) ? o.floats : null;
    if (f2 && f2 !== driven2) {
      driven2 = f2;
      f2.drive(true);
    }
    for (const floats of [f1, f2]) {
      if (!floats) continue;
      for (const e of floats.entries()) {
        const f = flicker(t, e.seed, e.x);
        // (a light of Jerusalem's head waits dark until its flame is first in the window, then takes its turn: one
        // after another, on the clock, never on the scroll; where nothing moves it is simply lit)
        // A light the page has gone past (it is above the window), or that came into the window in a fling, was not
        // watched: it is simply lit, so a fling never lands on a wall of dark lamps that all come up in view. No
        // light waits more than KINDLE_MAX for its turn.
        if (!bake && e.wait && (isStill || e.yDoc < sy + 0.95 * vh)) {
          const plain = isStill || e.yDoc <= sy + 0.03 * vh || (now - speedAt < 200 && speed > FLING * vh);
          e.wait = false;
          if (!plain) nextKindle = Math.min(now + KINDLE_MAX, Math.max(now + 120, nextKindle + KINDLE_GAP * (0.7 + 0.6 * e.seed)));
          e.born = plain ? -1 : nextKindle;
          e.wake?.(plain ? -1 : nextKindle - now);
          // (its light on the stone is in the still from the next rest)
          bstill.dirty(e.yDoc - reach(e.z) - 520, e.yDoc + reach(e.z) + 520);
        }
        const kindle = e.wait ? 0 : bake || e.born < 0 ? 1 : smooth(0, e.kindleMs ?? 1000, now - e.born);
        if (kindle < 1 && !e.wait) kindling = true;
        const I = FLOAT_I * e.I * Math.min(2.2, Math.pow(42 / e.z, 1.3)) * f.k * kindle * e.shown;
        const yb = e.yDoc - bandTop;
        // the flame on the page flickers with its light
        if (!bake && yb > -160 && yb < BH + 160) {
          e.flame.style.opacity = isStill ? '' : ((0.6 + 0.4 * f.k) * kindle).toFixed(3);
          e.flame.style.transform = isStill || e.kind === 'lamp' ? '' : `translate3d(${(0.3 * f.sway).toFixed(2)}px,0,0)`;
        }
        if (I < 0.003) continue;
        if (yb < -reach(e.z) || yb > BH + reach(e.z) + 520) continue; // (smoke climbs 520 px above a flame)
        ls.push({ x: e.x, y: yb, z: e.z, I, col: e.col, smoke: e.smoke, sway: f.sway, seed: e.seed, lamp: e.lamp ?? 0, power: FLOAT_I * e.I * f.k * kindle * e.shown });
      }
    }
    const arch = (inElse ? ep!.arch : o.arch?.()) ?? null;
    const nave = inElse ? (o.nave2?.() ?? null) : o.nave;
    if (arch && nave) {
      // the nave's nearest stands, behind the sill: their light on the roll of its ledge (just over it, close to the
      // wall, so it reaches nothing else of this face)
      const yb = arch.sill - 5 - bandTop;
      if (yb > -200 && yb < BH + 200)
        for (const e of nave.emitters?.() ?? []) {
          const f = flicker(t, Math.abs(e.x * 0.0137) % 1, e.x);
          ls.push({ x: e.x, y: yb, z: 7, I: NAVE_I * e.I * f.k, col: [1, 0.5, 0.17], smoke: 0, sway: 0, seed: 0, lamp: 0, power: 0 });
        }
    }
    if (kindling && !bake) request();
    ls.sort((a, b) => Math.max(b.I, 0.4 * b.power) - Math.max(a.I, 0.4 * a.power));
    const n = Math.min(MAX_LIGHTS, ls.length);
    for (let i = 0; i < n; i++) {
      const l = ls[i];
      uL.set([l.x, l.y, l.z, l.I], i * 4);
      uLc.set([l.col[0], l.col[1], l.col[2], l.smoke], i * 4);
      uLs.set([l.sway, l.seed, l.lamp, l.power], i * 4);
    }
    // the ledges round the band, the arch's sill among them (far enough that the courses round the arch are laid from
    // the ledge over it to its sill, wherever the band is in between)
    // (no ledge in the passage out of the landing's colours: one there read as an edge across the window)
    const passFloor = o.passage ? o.passage().t0 + 0.42 * window.innerHeight : -1e9;
    // (joined: the bay under the join's ledge can be 1,340 px, to Elsewhere's first own ledge)
    const far = arch && bandTop + BH > arch.crown - 1500 && bandTop < arch.sill + 1500 ? 3900 : joined ? 1500 : 1100;
    const lg = ledgesWithArch(bandTop - far, bandTop + BH + far, arch).filter((y) => y > passFloor || (arch !== null && Math.abs(y - arch.sill - LEDGE_H / 2) < 1));
    lg.sort((a, b) => Math.abs(a - (bandTop + BH / 2)) - Math.abs(b - (bandTop + BH / 2)));
    const nl = Math.min(MAX_LEDGES, lg.length);
    for (let i = 0; i < nl; i++) uLedge.set([lg[i] - bandTop, LEDGE_OUT, LEDGE_H, lg[i]], i * 4);
    // the photographs on or near the band, where they are now (with any arrival transform)
    let np = 0;
    let share = 0;
    for (const f of frames) {
      if (f.bottom < bandTop || f.top > bandTop + BH || np >= MAX_PHOTOS) continue;
      const r = f.el.getBoundingClientRect();
      const top = r.top + sy0 - bandTop;
      uP.set([(r.left + r.right) / 2, top + r.height / 2, r.width / 2, r.height / 2], np * 4);
      if (!darkEdge.has(f.el)) sampleEdge(f.el);
      uPk[np] = darkEdge.get(f.el) ?? 0;
      np++;
      const wy = sy - sy0; // (the window drawn for, in the window's own px: 0 but in a bake)
      const vis = Math.max(0, Math.min(r.bottom, wy + vh) - Math.max(r.top, wy)) * Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0));
      share += vis / (W * vh);
    }
    const gain = 1 - (1 - GAIN_UNDER_PHOTOS) * smooth(0.15, 0.6, share);

    gl!.bindVertexArray(vao);
    if (!bake) timer.begin();
    // the glass's light over Elsewhere, drifting a little with the sun and breathing in the veil of cloud
    const glass: [number, number, number, number] = [GLASS_DRIFT[0] * Math.sin(t / 61), GLASS_DRIFT[1] * Math.sin(t / 87 + 1), 0.6 * (0.85 + 0.15 * Math.sin(t * 0.21) * Math.sin(t * 0.13)), 0.38];
    // ---- pass 1: the light, at half resolution
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, lightFb);
    gl!.viewport(0, 0, lw, lh);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(lightP.p);
    gl!.uniform2f(lightP.u.uSize, W, BH);
    gl!.uniform2f(lightP.u.uBand, bandTop, t);
    gl!.uniform4fv(lightP.u.uL, uL);
    gl!.uniform4fv(lightP.u.uLs, uLs);
    gl!.uniform4fv(lightP.u.uLc, uLc);
    gl!.uniform1i(lightP.u.uN, n);
    gl!.uniform4fv(lightP.u.uLedge, uLedge);
    gl!.uniform1i(lightP.u.uNL, nl);
    gl!.uniform4fv(lightP.u.uP, uP);
    gl!.uniform1fv(lightP.u.uPk, uPk);
    gl!.uniform1i(lightP.u.uNP, np);
    gl!.uniform1f(lightP.u.uOff, PHOTO_OFF);
    gl!.uniform1f(lightP.u.uAmbient, 0.0015);
    gl!.uniform1f(lightP.u.uBounce, BOUNCE);
    if (softLedge) gl!.uniform2f(lightP.u.uPen, 2, 3);
    else gl!.uniform2f(lightP.u.uPen, 0.7, 0.7);
    gl!.uniform3f(lightP.u.uGl, GLASS_RAKE[0], GLASS_RAKE[1], inElse || (joined && bandTop + BH > ep!.top) ? 1 : 0);
    gl!.bindVertexArray(vao);
    if (!skips.has('light')) gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    // ---- pass 2: the stone
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    // (the stone's uniforms, for the pass that keeps its surface and the pass that shades it)
    const mod = (a: number, m: number) => ((a % m) + m) % m;
    const bindStone = (P: ReturnType<typeof program>) => {
      gl!.useProgram(P.p);
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, detail);
      gl!.uniform1i(P.u.uDetail, 0);
      gl!.activeTexture(gl!.TEXTURE1);
      gl!.bindTexture(gl!.TEXTURE_2D, light0);
      gl!.uniform1i(P.u.uLight0, 1);
      gl!.activeTexture(gl!.TEXTURE2);
      gl!.bindTexture(gl!.TEXTURE_2D, light1);
      gl!.uniform1i(P.u.uLight1, 2);
      gl!.uniform2f(P.u.uSize, W, BH);
      gl!.uniform2f(P.u.uBand, bandTop, t);
      gl!.uniform1f(P.u.uPx, px);
      if (arch) {
        gl!.uniform4f(P.u.uArch, arch.cx, arch.sill, arch.half, arch.sill - arch.spring);
        gl!.uniform4f(P.u.uArch2, arch.c, arch.ring, 1, inElse ? 1 : 0);
      } else gl!.uniform4f(P.u.uArch2, 0, 0, 0, 0);
      gl!.uniform2f(P.u.uFade, fade.from, fade.to);
      gl!.uniform4f(P.u.uElse, ep ? ep.top : 0, ep ? ep.whole : 0, joined ? 2 : inElse ? 1 : 0, softLedge ? 0 : lh);
      gl!.uniform4f(P.u.uElse2, ep ? ep.glassFrom : 0, ep ? ep.glassTo : 0, joined ? lv!.glass0 : 0, joined ? lv!.glass1 : 0);
      gl!.uniform4fv(P.u.uGlass, glass);
      gl!.uniform3fv(P.u.uGdir, GLASS_DIR);
      gl!.uniform1f(P.u.uGain, gain);
      gl!.uniform3fv(P.u.uDeep, DEEP);
      gl!.uniform4fv(P.u.uL, uL);
      gl!.uniform4fv(P.u.uLs, uLs);
      gl!.uniform4fv(P.u.uLc, uLc);
      gl!.uniform1i(P.u.uN, n);
      gl!.uniform4fv(P.u.uLedge, uLedge);
      gl!.uniform1i(P.u.uNL, nl);
      gl!.uniform1f(P.u.uSmoke, SMOKE);
      gl!.uniform3fv(P.u.uAlbedo, ALBEDO);
      gl!.uniform3fv(P.u.uSmokeC, SMOKE_C);
      gl!.uniform1f(P.u.uExpo, 1.0);
      gl!.activeTexture(gl!.TEXTURE3);
      gl!.bindTexture(gl!.TEXTURE_2D, fieldTex);
      gl!.uniform1i(P.u.uField, 3);
      if (jerHead && (joined || !inElse)) gl!.uniform4f(P.u.uPass, jerHead.top, jerHead.whole, 2, 0);
      else if (o.opener && o.passage) {
        const pa = o.passage();
        gl!.uniform4f(P.u.uPhoto, openerBox.left, openerBox.top, openerBox.width, openerBox.height);
        gl!.uniform4f(P.u.uPass, pa.t0, pa.t1, 1, 0);
      } else gl!.uniform4f(P.u.uPass, 0, 0, 0, 0);
      // the way out to the Wall: the daylight, the open masonry under the last ledge, the stone's dressing (none of it
      // from Elsewhere down: the wall there is the church's own again)
      // (joined: the daylight and the open masonry are drawn for as long as the band reaches up to where it has gone)
      const dp = joined ? (bandTop < lv!.to + 60 ? dayPlan() : null) : inElse ? null : dayPlan();
      if (dp && joined) {
        gl!.uniform4f(P.u.uLeave, lv!.shrinkTop, ledgeTop(lv!.ledge), lv!.line, 1);
        gl!.uniform4f(P.u.uLeave2, lv!.from, lv!.to, 0, 0);
      } else gl!.uniform4f(P.u.uLeave, 0, 0, 0, 0);
      if (dp) {
        const top = ledgeTop(dp.ledge);
        gl!.uniform4f(P.u.uDay, dp.from, top, dp.to, 1);
        gl!.uniform4f(P.u.uOpen, top + LEDGE_H, GROW_PX, dp.bayFoot, dp.sepFoot);
        // (under the day the stone's own shades go from the church's to the Wall's as the day comes up to the last ledge)
        gl!.uniform4f(P.u.uDress, dp.from, top - 20, dp.wallTop, dp.wallTop + 0.4 * dp.vh);
        gl!.uniform3fv(P.u.uTintUp, TINT_UP);
        gl!.uniform3fv(P.u.uTintWall, TINT_WALL);
      } else gl!.uniform4f(P.u.uDay, 0, 0, 0, 0);
      gl!.uniform2f(P.u.uG, mod(bandRow, canvas.height), canvas.height);
    };
    if (cached && bakeP) {
      const rows = canvas.height;
      const key = [canvas.width, rows, W, BH, px, arch ? [arch.cx, arch.sill, arch.half, arch.spring, arch.c, arch.ring] : 0, inElse, joined, !!dayPlan() && (joined ? bandTop < lv!.to + 60 : !inElse), JSON.stringify(dayPlan()), JSON.stringify(lv)].join('|');
      // the rows of the page that have come into the band since the last frame (all of them: a new plan, a jump)
      let spans: [number, number][] = [];
      if (key !== haveKey || !(Math.abs(bandRow - haveRow) < rows)) spans = [[0, rows]];
      else if (bandRow > haveRow) spans = [[mod(haveRow, rows), bandRow - haveRow]];
      else if (bandRow < haveRow) spans = [[mod(bandRow, rows), haveRow - bandRow]];
      if (spans.length) {
        if (spans[0][1] === rows) bakes.whole++;
        else bakes.rows += spans[0][1];
        const [g0, n0] = spans[0];
        if (g0 + n0 > rows) spans = [[g0, rows - g0], [0, g0 + n0 - rows]];
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, gFb);
        gl!.viewport(0, 0, canvas.width, rows);
        bindStone(bakeP);
        gl!.enable(gl!.SCISSOR_TEST);
        // (a few hundred rows at a time, each lot with the ledges nearest to itself: the frame's own list is the
        // nearest to the band's middle, and a row at the band's edge can have its bay's other ledge outside it; a
        // frame drawn whole mends that when the row comes nearer, a kept row would stay as it was first laid)
        const all = ledgesWithArch(bandTop - 3900, bandTop + BH + 3900, arch).filter((y) => y > passFloor || (arch !== null && Math.abs(y - arch.sill - LEDGE_H / 2) < 1));
        const uLb = new Float32Array(MAX_LEDGES * 4);
        for (const [g0s, ns] of spans)
          for (let g = g0s; g < g0s + ns; g += 256) {
            const m = Math.min(256, g0s + ns - g);
            const mid = (mod(g - bandRow, rows) + m / 2) * pitch + bandTop;
            const near = all.slice().sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)).slice(0, MAX_LEDGES);
            uLb.fill(0);
            near.forEach((y, i) => uLb.set([y - bandTop, LEDGE_OUT, LEDGE_H, y], i * 4));
            gl!.uniform4fv(bakeP.u.uLedge, uLb);
            gl!.uniform1i(bakeP.u.uNL, near.length);
            gl!.scissor(0, g, canvas.width, m);
            gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
          }
        gl!.disable(gl!.SCISSOR_TEST);
      }
      haveKey = key;
      haveRow = bandRow;
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    bindStone(stoneP);
    if (cached) gTex.forEach((t, i) => {
      gl!.activeTexture(gl!.TEXTURE4 + i);
      gl!.bindTexture(gl!.TEXTURE_2D, t);
      gl!.uniform1i(stoneP.u[`uG${i}`], 4 + i);
    });
    if (!skips.has('stone')) gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    if (!bake) timer.end();
    gl!.bindVertexArray(null);
    if (bake) return bandTop;
    drawn = { lights: n, photos: np, ms: performance.now() - started, gain, stretch: inElse ? 'elsewhere' : 'jerusalem', joined, leave: lv, ledges: lg.slice(0, nl).map((y) => Math.round(y)).sort((a, b) => a - b), arch: arch ? [Math.round(arch.crown), Math.round(arch.spring), Math.round(arch.sill), arch.half] : null, day: dayPlan(), elsewhere: ep ? { ...ep, arch: ep.arch ? [ep.arch.crown, Math.round(ep.arch.spring), ep.arch.sill] : null } : null } as typeof drawn;
    return bandTop;
  }

  // ---- the band's still (site-50o): the same wall at rest, down the whole stretch, under the band ----------------
  // (a late frame shows it past the band's edge: the same stone, without the flicker, never the page's flat ground)
  const bstill = bandStill({
    name: 'jerusalem',
    parent: o.scroll,
    before: () => canvas,
    span: () => {
      const jh = o.head?.() ?? null;
      const foot = document.documentElement.scrollHeight;
      const top = jh ? jh.top : (elsePlan()?.top ?? null);
      return top === null || W < 2 ? null : [Math.max(0, top), foot];
    },
    scale: () => STILL_PX[Math.min(4, gov.tier)],
    tileH: () => Math.floor(0.5 * window.innerHeight),
    group: 2,
    box: () => ({ left: parseFloat(canvas.style.left) || 0, width: W, docTop: scrollDoc.top }),
    paint: (g, top, h) => {
      if (W < 2 || BH < 2 || h > BH) return false;
      const bt = frame(performance.now(), top - (BH - h) / 2);
      if (bt === null) return 'empty';
      const pitch = BH / canvas.height;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(canvas, 0, (top - bt) / pitch, canvas.width, h / pitch, 0, 0, g.canvas.width, g.canvas.height);
      // and the band as it stands, again, before the page is shown (a bake drew over it)
      if (visible) {
        cancelAnimationFrame(raf);
        raf = 0;
        frame(performance.now(), undefined, true);
      }
      return true;
    },
  });

  // ---- the rail's inks: the luminance of the stone behind the rail's column at a document y, from where the daylight
  // begins to the masonry's end (above that the room's own night inks are right, and are left alone). A pure function
  // of the place on the page: no flame's flicker in it, so an ink never changes at rest. It is the luminance an ink
  // has to be read against: the lightest stone there over the last ledge's line (which is all under the mark where
  // white and black read alike), the darkest under it (all over the mark).
  const unregister = registerShaftGround({
    id: 'jerusalem',
    lumAt(docY: number): number | null {
      const p = dayPlan();
      if (!p || docY < p.from || docY >= p.end) return null;
      return stoneInkLum(p, docY);
    },
  });

  // and from where Elsewhere's wall is whole to the page's foot: the lightest the wall can be painted behind the
  // rail's lines and the small labels at the photographs' left edge, wherever the glass's lozenges have drifted
  const unregisterElse = registerShaftGround({
    id: 'elsewhere',
    lumAt(docY: number): number | null {
      const p = elsePlan();
      if (!p || docY < p.whole || docY > p.foot) return null;
      return glassInkLum(p, docY, scrollDoc.left + 150);
    },
  });

  // and across the join from the Old City into Elsewhere, from where the daylight begins to go to where the glass
  // begins (from there Elsewhere's own ground answers, which is registered before this one and so lies under it)
  const unregisterLeave = registerShaftGround({
    id: 'old-city-elsewhere',
    lumAt(docY: number): number | null {
      const p = leavePlan();
      if (!p || docY < p.from || docY >= p.glass0) return null;
      return leaveInkLum(p, docY);
    },
  });

  // the way out to the Wall, planned from the page as laid out; the wall from Elsewhere to the page's foot; and,
  // where Elsewhere follows the Old City, the join between them (without it the masonry ends six tenths of a screen
  // under the Old City's last photograph, and Elsewhere's wall begins on its own)
  const readWay = () => {
    const w = o.way?.() ?? null;
    const vh = window.innerHeight;
    const e = o.elsewhere?.() ?? null;
    setLeavePlan(null);
    const dayP = w ? planDay(w.sepFoot, w.wallTop, LINES.oldCityFoot() + 0.6 * vh, vh, o.arch?.() ?? null) : null;
    const join = dayP && e && e.rowsTop !== undefined && e.foot > e.rowsFoot && e.rowsFoot > e.secTop ? planLeave(LINES.oldCityFoot(), e.rowsTop, vh) : null;
    setLeavePlan(join);
    setDayPlan(dayP);
    setElsePlan(e ? planElse(e.secTop, e.rowsFoot, e.foot, vh, e.arch, join) : null);
  };
  readWay();

  const onScroll = () => request();
  let resizeQ = 0;
  const relayout = () => {
    readWay();
    cancelAnimationFrame(resizeQ);
    resizeQ = requestAnimationFrame(() => {
      size();
      readFrames();
      // (the kept surface is laid again whole: the ledges it was laid round may have moved with the page, and its key
      // holds the canvas's size and the plans but not every ledge)
      haveKey = '';
      bstill.relayout();
      request();
    });
  };
  const onVis = () => request();
  const onClick = (ev: MouseEvent) => {
    requestAnimationFrame(() => request());
    // (a candle lit: its light is in the still from the next rest)
    const y = ev.clientY + window.scrollY;
    bstill.dirty(y - 1500, y + 1500);
  };
  window.addEventListener('click', onClick);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
  ro?.observe(o.scroll);
  size();
  readFrames();
  request();
  return {
    relayout,
    onScreen: () => visible && !still(),
    info: () => ({ bandStill: bstill.info(), canvas: [canvas.width, canvas.height], megapixels: (canvas.width * canvas.height) / 1e6, px, light: [lw, lh], float: floatOk, cached, bakes, tier: gov.tier, still: still(), visible, gpu: timer.stats(), ...drawn }),
    gpuReset: () => timer.reset(),
    // One frame drawn now and the GPU made to finish it (a pixel read back), n times: the frame's whole cost in ms,
    // sorted. A frame at a time: several draws to a canvas that is not presented between them are dropped.
    bench(n = 1) {
      const px1 = new Uint8Array(4);
      const out: number[] = [];
      for (let i = 0; i < n; i++) {
        gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px1);
        const a = performance.now();
        cancelAnimationFrame(raf);
        raf = 0;
        frame(a);
        gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px1);
        out.push(performance.now() - a);
      }
      return out.sort((x, y) => x - y);
    },
    destroy() {
      unregister();
      unregisterElse();
      unregisterLeave();
      setLeavePlan(null);
      setDayPlan(null);
      setElsePlan(null);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeQ);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onSpeed);
      window.removeEventListener('resize', relayout);
      window.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVis);
      rmQuery.removeEventListener('change', onVis);
      ro?.disconnect();
      o.floats?.drive(false);
      o.floats2?.()?.drive(false);
      bstill.destroy();
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
