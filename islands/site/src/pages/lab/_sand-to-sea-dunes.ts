// Sand to sea, lab: DSC_5107 as living ground, and a toy on it. One WebGL2 canvas at device resolution draws the
// photograph (cover fit), the sand that really moves in it, and a sandworm after Villeneuve's Dune films:
//
// One authored sequence (October 5 2026, after Jack's review: one thing done well; nothing follows the pointer, and a
// click during the sequence is ignored, so there is no half state):
//
//   idle      the photograph and its blowing sand; nothing of the toy
//   approach  a click plants a thumper at the ground point under it (sky clicks drop to the first sand below; a click
//             on the figure plants it at his feet). It thumps; wormsign (a swell under the sand, on an authored path
//             along the thumper's own dune) comes to it in TOY.approach seconds
//             (over its last second and a half the sand round the thumper trembles)
//   sink      (after the film's scene: Dune: Part Two, the thumper by the bodies) the sand's surface itself goes down
//             under the thumper: a shallow dish with a clean rim, then a funnel with a dark middle, sand streaming
//             down its walls. What stands on it rides it down and inward (the thumper; the figure, if he stands
//             within the worm's reach: DunesOptions.victim; the hole is then under him), behind the near lip, into
//             the dark; late, the teeth show in the dark: the hole is the mouth
//   breach    the rim comes up out of the hole and the column rises through it
//   hold      at full height, shedding sand
//   dive      it tips forward and goes under, its back following in a low, long arc
//   heal      the dust drifts downwind and thins, the sand heals to the untouched photograph; then idle again
//   (ride     only with ?ride=1, a debug view kept from the first build: the back travels along its dune with a rider)
//
// The worm is one animal: its world size is fixed, but its on-screen height is held between 20 and 34 percent of the
// viewport (24 percent at the far dune). It is drawn in a scaled copy of the world: a worm of the approved size placed
// at an effective distance that gives the wanted height on screen projects exactly like a smaller or larger worm at
// the real distance. Distances, speeds and times are play built on the estimated distances of the ground map.
//
// Debug parameters:
//   ?seq=<seconds>       the whole scene (figure included) as it is that long after a click at ?at=: any moment of
//                        the sequence, held; with ?run=1 it plays on from there. (0 .. about 14.3: see TOY)
//   ?worm=approach:<p>|breach:<p>|dive:<p>|ride:<p>|heal:<p>|wake:<p>  pin a state (p 0..1; wake: the dust after a ride); ?worm=0 hides the toy
//   ?at=<u>,<v>          the thumper, photo UV (default TOY.home)
//   ?ridge=<u>,<v>,<deg> the swell alone, pinned at full height there, heading <deg> (0 right, 90 away)
//   ?ride=1              every breach rides; ?auto=1 a thumper of its own on the far dune after TOY.autoplayAfter
//   ?t=<seconds>         pin the clock (renders one frame)
//   ?veil=0              no blowing sand (veil and streamers)
//   ?body=0, ?dust=0     the worm's body, or its dust and falling sand, off (to judge the rest)
//   ?zoom=<u>,<v>,<k>    show the photograph magnified k times about photo uv (u, v): a 2x crop on a 1x screen
//   ?matte=1             the worm's visible body white on black, nothing else; ?matte=2 the maw's opening
//   ?detail=0            no full-resolution plate and crust detail
//   ?perf=1              frame and GPU time in the corner
//   ?farhole=1           (a trial, not yet shown to Jack) a drawn hole on the far dunes and the mid ridge: a dark
//                        crescent with a pale far lip and dust off it, under the thumper and where the head goes in
//   ?dustfull=1          the soft dust (boil, plume, haze) worked out at the canvas's resolution, as it was before it
//                        moved to the worm pass: for comparing the two
//   ?run=1               with a pinned state or clock: keep drawing frames (the figures on the scene run on)
// The figures on the scene (Jack walking the sand, Paul on the worm's back) are staged by _sand-to-sea-cast.ts, whose
// mountDuneScene(host, opts) is what a page mounts; it uses this module's claim, keepOut, onFrame, onRider and setMarks.
// Hooks: window.__dunes.state(), .plant(clientX, clientY), .advance(seconds) (steps the toy without drawing),
// window.__dunesShot(), window.__dunesBench(n).

import { VS, FS } from './_sand-to-sea-glsl';
import { bakeGround, groundAt, groundPoint, lineAt, curveAt, GROUND, JACK_PATH, MAP_FT, PHOTO, SPANS } from './_sand-to-sea-ground';

/** The wind, to be wired to the record: ERA5 at the dunes, 4 pm April 3 2025. Direction on screen comes from the photograph. */
export const WIND = { mph: 18, gustMph: 31, source: 'ERA5, Erg Chebbi, 2025-04-03 16:00 local (to be wired)' } as const;

/** The toy's numbers. */
export const TOY = {
  approach: 2.6,                   // the wormsign's time to the thumper, s (the same from anywhere: an authored beat)
  approachShare: 0.3,              // how far off it rises, share of the shown width
  thumpEvery: 0.8,                 // s
  sink: 3.2,                       // the sand going down under the thumper, s: tremble, dish, funnel
  sinkFar: 1.2,                    // on the far dunes and the mid ridge (no hole is drawn there): tremble and dust, then the breach
  depart: 3.6,                     // after the dive: the mound of its going travels off under the sand, s
  rise: 2.4, hold: 2.2, dive: 4.0, heal: 3.6, ride: 6.4, rideGap: 0.5, wakeHeal: 2.8,
  autoplayAfter: 6,
  size: { at: 0.27, min: 0.22, max: 0.39 },   // the breached worm's height, share of the viewport: at the home spot, clamp
  home: [0.47, 0.43] as [number, number],     // the far dune spot the toy plays itself at
  thumper: { ofFigure: 0.27, px: [11, 40] as const },   // its height: this share of the figure's there (knee-high), held between these CSS px at a 2000 px window
  footRoom: [0.12, 0.16] as const, // a thumper lower than this share of the frame from its bottom: the worm's foot stands this far up
} as const;
/** the thumper's rings: their reach (x the worm's radius, and at least this share of the frame's width) */
const RIDGE = { girth: 1.15, minShare: 0.05 };
/**
 * The swell under the sand (wormsign): its width as a share of the window's width, 6 % at the far dune growing to 13 %
 * at the foot of the frame (30 ft); its height (x its half width); how long its furrow takes to relax, s; and, for the
 * pinned debug view in motion, its speed (half widths per second).
 */
const SWELL = { share: [0.06, 0.13] as const, nearFt: 30, lift: 0.42, relax: 2.1, pinSpeed: 5.3 };

const RENDITIONS = [
  { w: 2200, src: '/photos/_lab/sand-to-sea/dunes-5107-2200.jpg' },
  { w: 4400, src: '/photos/_lab/sand-to-sea/dunes-5107-4400.jpg' },
];

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.sqrt(dot(a, a));
const norm = (a: V3): V3 => mul(a, 1 / len(a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sm = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const rayDir = (u: number, v: number): V3 => norm([(u * PHOTO.w - PHOTO.w / 2) / PHOTO.fPx, (PHOTO.h / 2 - v * PHOTO.h) / PHOTO.fPx, 1]);
const toUv = (p: V3): [number, number] => [(p[0] / p[2] * PHOTO.fPx + PHOTO.w / 2) / PHOTO.w, (PHOTO.h / 2 - p[1] / p[2] * PHOTO.fPx) / PHOTO.h];
/** the ground point of a photo UV point, real metres in camera space (x right, y up, z into the scene) */
const groundXYZ = (u: number, v: number, ft: number): V3 => mul(rayDir(u, v), ft * 0.3048);

/**
 * Where a real ground point (only its distance across the ground counts) shows on screen: the point of the ground map
 * in its direction at that distance, if any is in sight; with how tall the band of its layer is there (photo uv).
 */
function placeOnScreen(p: V3): { u: number; v: number; vis: number; band: number; z: number; dzdv: number; id: number } {
  const hz = Math.hypot(p[0], p[2]);
  const u = (p[0] / p[2]) * PHOTO.fPx / PHOTO.w + 0.5;
  const none = { u, v: 0.5, vis: 0, band: 0.05, z: hz, dzdv: 0, id: 0 };
  if (!(p[2] > 0) || u < -0.05 || u > 1.05) return none;
  const uc = clamp(u, 0, 1);
  let best = 1e9, bv = 0.5, bid = 0, bz = hz;
  for (let v = 0.36; v <= 1.0; v += 0.0015) {
    const g = groundAt(uc, v);
    if (!g.id) continue;
    const rd = rayDir(uc, v);
    const d = g.ft * 0.3048;
    const e = Math.abs(d * Math.hypot(rd[0], rd[2]) - hz) / hz;
    if (e < best) { best = e; bv = v; bid = g.id; bz = d; }
  }
  if (!bid) return none;
  const top = lineAt(GROUND[bid].top, uc);
  let bottom = 1;
  for (const N of GROUND) { if (N.id <= bid) continue; const t = lineAt(N.top, uc); if (Number.isFinite(t) && t > top) bottom = Math.min(bottom, t); }
  const vis = (1 - sm(0.05, 0.12, best)) * (1 - sm(1.0, 1.04, u)) * sm(-0.04, 0, u);
  // how fast the ground's distance changes down the screen there (m per photo px)
  const v0 = Math.max(top + 1e-4, bv - 0.004), v1 = Math.min(bottom - 1e-4, bv + 0.004);
  const dzdv = v1 > v0 ? Math.abs(groundAt(uc, v1).ft - groundAt(uc, v0).ft) * 0.3048 / ((v1 - v0) * PHOTO.h) : 0;
  return { u, v: bv, vis, band: Math.max(0.01, bottom - top), z: bz, dzdv, id: bid };
}

/** each layer's ground, as a plane normal for the worm and the relighting (camera space): the faces as they read */
const LAYER_N: V3[] = [[0, 1, 0], norm([0.1, 0.72, -0.69]), norm([0.35, 0.7, -0.62]), norm([-0.12, 0.85, -0.5]), norm([0.05, 0.93, -0.36])];

type StateName = 'idle' | 'approach' | 'sink' | 'breach' | 'hold' | 'dive' | 'ride' | 'heal';
interface Debug { zoom: [number, number, number] | null; worm: boolean; seq: number | null; pin: { state: StateName | 'wake'; p: number } | null; at: [number, number] | null; t: number | null; veil: boolean; perf: boolean; run: boolean; body: boolean; dust: boolean; matte: number; ride: boolean; detail: boolean; auto: boolean; ridge: [number, number, number, number] | null }
function readDebug(): Debug {
  const q = new URLSearchParams(location.search);
  const w = q.get('worm');
  let worm = true;
  let pin: Debug['pin'] = null;
  if (w === '0' || w === 'off') worm = false;
  else if (w) {
    const m = /^(approach|breach|hold|dive|ride|heal|wake):([\d.]+)$/.exec(w);
    if (m) pin = { state: m[1] as StateName | 'wake', p: clamp(Number(m[2]) || 0, 0, 1) };
  }
  let at: [number, number] | null = null;
  const a = q.get('at')?.split(',').map(Number);
  if (a && a.length === 2 && a.every(Number.isFinite)) at = [a[0], a[1]];
  const t = q.get('t');
  const z = q.get('zoom')?.split(',').map(Number);
  const zoom: [number, number, number] | null = z && z.length === 3 && z.every(Number.isFinite) ? [z[0], z[1], Math.max(1, z[2])] : null;
  const rg = q.get('ridge')?.split(',').map(Number);
  const ridge: [number, number, number, number] | null = rg && rg.length >= 3 && rg.every(Number.isFinite) ? [rg[0], rg[1], rg[2], rg[3] ?? 0] : null;
  const sq = q.get('seq');
  return {
    seq: sq != null && Number.isFinite(Number(sq)) ? Math.max(0, Number(sq)) : null,
    ridge, zoom, worm, pin, at, t: t != null && Number.isFinite(Number(t)) ? Number(t) : null, veil: q.get('veil') !== '0', perf: q.get('perf') === '1', run: q.get('run') === '1',
    body: q.get('body') !== '0', dust: q.get('dust') !== '0', matte: Number(q.get('matte')) || 0, ride: q.get('ride') === '1', detail: q.get('detail') !== '0', auto: q.get('auto') === '1',
  };
}

/**
 * The worm's shape (worm-space metres). After the worms of Dune: Part Two: a thick blunt column (no neck), leaning a
 * little downwind, its front end bent toward the camera so the maw faces us as a wide ellipse; a low, long arc of its
 * back breaks the face upwind. The body is a tube round a spine of three pieces: a straight column, an arc that tips
 * the head toward the camera, a short straight head ending in the cut of the maw.
 */
export const WORM_SHAPE = {
  R: 9.5,                // body radius, m
  colLen: 11.5,          // column above the sand at full breach, m
  arcR: 13.3,            // bend radius at full breach, m
  tilt: 55,              // the head tipped toward the camera, degrees from the column
  headLen: 3.3,          // straight head after the bend, m
  lean: 24,              // the column leans downwind (left), degrees from vertical
  // the back: its ground point (x R along the face to the right, upwind, and up the face), its turn toward the camera
  // (degrees), the ring's radius and its stretch along the ground (a low, long arc, not an upright loop), the height
  // of its top above the sand and the tube radius (x R)
  hump: { show: false as boolean, right: 4.1, up: 0.5, yaw: 50, ring: 0.9, stretch: 2.5, peak: 0.62, tube: 0.4 },
  // the dive: the arch's bend radius (x R); how far under the sand the arch's middle settles (x R); when (0..1 of the
  // dive) the maw meets the sand and when the body begins to run through; the body's length that passes (x R) and its
  // tail's taper (x R)
  dive: { R: 1.9, under: -0.15, hit: 0.42, feed: 0.36, len: 11.9, taper: 5 },
} as const;

/**
 * The ride: the worm's back above the sand, travelling. The back is the top of a long tube (radius Rt) round a spine of
 * seven points that follow a path over the worm's ground: a nose under the sand ahead, a shoulder where it breaks the
 * surface, a long level back, a tail that sinks away. The path is laid on screen along the ground map's lines of its
 * dune (so it runs along the face, turning with it) and round anyone standing there, then put on the worm's plane.
 */
interface RideSpec {
  pts: V3[]; cum: number[];      // the path (worm space, on the worm's plane) and the metres along it from where it surfaces
  len: number; dur: number; speedW: number;
  Rt: number;                    // the tube's radius, m (the exposed back is about 0.42 of the breached worm's height on screen)
  uv0: [number, number]; uv1: [number, number];
}
/** the spine: metres behind the shoulder (x Rt, + ahead), the axis's height over the sand (x Rt); where the rider stands;
 * the share of the window's width it crosses; its height on screen as a share of the breached worm's, and at most of the window */
const RIDE = {
  offs: [2.0, 1.05, 0.2, -2.2, -4.6, -7.0, -9.6], base: [-2.2, -0.78, -0.1, 0.0, -0.08, -0.42, -1.5],
  riderAt: -1.25, share: 0.42, height: 0.42, maxShare: 0.155, under: -2.6, lag: 0.6, ramp: 0.8, sink: 1.45,
} as const;
function pathAt(r: RideSpec, d: number): V3 {
  const c = r.cum, n = c.length;
  if (d <= c[0]) return add(r.pts[0], mul(norm(sub(r.pts[0], r.pts[1])), c[0] - d));
  if (d >= c[n - 1]) return add(r.pts[n - 1], mul(norm(sub(r.pts[n - 1], r.pts[n - 2])), d - c[n - 1]));
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
  const f = (d - c[lo]) / Math.max(1e-6, c[hi] - c[lo]);
  return add(mul(r.pts[lo], 1 - f), mul(r.pts[hi], f));
}
interface Phase { breach: number; dive: number; rideT: number; ride: RideSpec | null; side?: number; /** the maw's travel up its spine above the foot, m (see wormPose) */ head?: number; /** the way it dives (worm space, along the ground) */ diveDir?: V3; /** the sand swells over the head before it breaks through (the far dunes, where no hole is drawn) */ swell?: boolean }

/** The worm's pose at base B on a ground plane of normal GN (worm space). */
function wormPose(B: V3, GN: V3, ph: Phase) {
  const W = WORM_SHAPE;
  const R = W.R;
  const { breach, dive } = ph;
  const U: V3 = [0, 1, 0];
  const Fc = norm([-B[0], 0, -B[2]]);           // level, toward the camera
  const S = cross(Fc, U);                       // screen right
  // (it leans downwind, to the left; near the left edge of the frame it leans and turns the other way, into the frame)
  const side = ph.side ?? 1;
  const leanMax = (W.lean * Math.PI) / 180;
  const tiltMax = (W.tilt * Math.PI) / 180;
  const arcLen = W.arcR * tiltMax;
  const Ltot = W.colLen + arcLen + W.headLen;
  // One worm, one axis. The head comes straight up the middle of its hole (its axis the hole's, its maw the hole's
  // floor), and only as it clears the sand does the column lean downwind and the head tip toward the camera. hM: how
  // far along its own spine the maw is above the foot B (negative: still under the hole's floor).
  const x = clamp((breach - 0.28) / 0.72, 0, 1);
  const riseK = x < 0.35 ? 0.62 * x / 0.35 * (0.6 + 0.4 * x / 0.35) : 0.62 + 0.38 * sm(0.35, 1, x);
  const hM = ph.head ?? mix(-1.3 * R, Ltot, riseK);
  const e = clamp(hM / Ltot, 0, 1);
  const lean = leanMax * sm(0.1, 0.85, e);
  const Dc0 = norm(sub(mul(U, Math.cos(lean)), mul(S, side * Math.sin(lean))));
  const wv = sm(0, 0.55, e);
  let Dc = norm(add(mul(GN, 1 - wv), mul(Dc0, wv)));
  let Nb = norm(sub(Fc, mul(Dc, dot(Fc, Dc))));
  let tilt = Math.max(0.03, tiltMax * sm(0.12, 0.9, e));
  let Rb = arcLen / tilt;
  let colAbove: number = hM - arcLen - W.headLen;
  let tailS = 1e6, flowS = 0;
  let E: V3 | null = null;
  const onPl = (v: V3) => norm(sub(v, mul(GN, dot(v, GN))));
  if (dive > 0) {
    // The dive, one motion: the head goes up and over in a wide arch (bend radius W.dive.R radii: daylight under it)
    // and comes down maw first into the sand at E, two bend radii from its hole; the body follows over the same arch
    // into the same place, ring after ring, and the tail comes up out of the hole last, runs over and goes in after it.
    const Rd = W.dive.R * R;
    const dir = ph.diveDir ?? onPl(add(mul(S, -side * Math.cos(0.38)), mul(Fc, Math.sin(0.38))));
    const k1 = sm(0, 0.3, dive);
    Dc = norm(add(mul(Dc, 1 - k1), mul(U, k1)));
    const Nd = norm(sub(dir, mul(U, dot(dir, U))));
    Nb = norm(add(mul(Nb, 1 - k1), mul(Nd, k1)));
    Nb = norm(sub(Nb, mul(Dc, dot(Nb, Dc))));
    tilt = mix(tiltMax, Math.PI, sm(0, 0.36, dive));
    Rb = mix(W.arcR, Rd, sm(0, 0.3, dive));
    colAbove = W.colLen + (0.9 * R - W.colLen) * sm(0, 0.34, dive) + (W.dive.under * R - 0.9 * R) * sm(0.3, 0.5, dive);
    const Pe = add(B, mul(Nd, 2 * Rd));
    E = sub(Pe, mul(U, dot(sub(Pe, B), GN) / dot(U, GN)));
    // the body passing: its rings run forward over the arch, and its end comes through
    const fd = clamp((dive - W.dive.feed) / (0.98 - W.dive.feed), 0, 1);
    flowS = W.dive.len * R * (fd < 0.15 ? fd * fd / 0.3 : fd - 0.075) / 0.925;
    tailS = W.dive.len * R - flowS;
  }
  const Bn = cross(Dc, Nb);
  const P1 = add(B, mul(Dc, colAbove));
  const Cb = add(P1, mul(Nb, Rb));
  const arcAt = (a: number): V3 => add(Cb, add(mul(Nb, -Rb * Math.cos(a)), mul(Dc, Rb * Math.sin(a))));
  const P2 = arcAt(tilt);
  const Dh = norm(add(mul(Dc, Math.cos(tilt)), mul(Nb, Math.sin(tilt))));
  const M = add(P2, mul(Dh, W.headLen));
  const nh: V3 = sub(mul(Nb, Math.cos(tilt)), mul(Dc, Math.sin(tilt)));
  // riding: the column and head are under
  const colOn = ph.ride ? 0 : 1;
  const arcPts: V3[] = [1, 2, 3, 4, 5, 6, 7].map((i) => arcAt((tilt * i) / 8));
  const P0 = sub(P1, mul(Dc, Math.max(colAbove, 0) + 4 * R));
  /** the spine from the sand (or the tail) to the maw: points with the body's radius there (for whoever stands by it) */
  const sArc = W.headLen + Rb * tilt;
  const spineAt = (sg: number): V3 => sg <= W.headLen ? add(M, mul(Dh, -sg)) : sg <= sArc ? arcAt(tilt - (sg - W.headLen) / Rb) : add(P1, mul(Dc, -(sg - sArc)));
  const taperAt = (sg: number) => tailS > 1e5 ? 1 : Math.pow(clamp((tailS - sg) / (W.dive.taper * R), 0, 1), 0.55);
  const L = norm([0.8, 0.45, 0.35]);            // the sun: right, about 25 degrees up, a little behind the dunes
  const upSlope = norm(sub(U, mul(GN, dot(U, GN))));
  const onPlane = (v: V3) => norm(sub(v, mul(GN, dot(v, GN))));
  // ---- the back: an elliptical ring (stretched along the ground), standing out of the face, its top 'peak' above it
  const Rh = W.hump.ring * R, Rt = W.hump.tube * R;
  const ka = W.hump.stretch;
  const yaw = (W.hump.yaw * Math.PI) / 180;
  const Hg: V3 = add(add(B, mul(onPlane(S), side * W.hump.right * R)), mul(upSlope, W.hump.up * R));
  const Hx = onPlane(add(mul(S, side * Math.cos(yaw)), mul(Fc, Math.sin(yaw))));
  // (the low arc of its back beside the column is not shown now: the worm is one body that comes up through its hole
  // and goes back in through another, tail last, and a second piece of it lying beside the hole said otherwise.
  // W.hump.show brings it back.)
  let peak = W.hump.show ? W.hump.peak * R * sm(0.35, 0.95, breach) : -1.6 * W.hump.tube * R;
  const flow = 0;
  if (dive > 0) {
    // (the back beside the column goes under as the head starts over: the arch reads alone)
    peak = mix(peak, -1.6 * Rt, sm(0.02, 0.2, dive));
  }
  const Hy = norm(sub(U, mul(Hx, dot(U, Hx))));
  const ell = (c: V3, a: number, r: number): V3 => add(c, add(mul(Hx, Math.sin(a) * r * ka), mul(Hy, Math.cos(a) * r)));
  const ringTop = (c: V3) => { let m = -1e9; for (let i = 0; i < 64; i++) { const a = (i / 64) * 2 * Math.PI; m = Math.max(m, dot(sub(ell(c, a, Rh), B), GN) + Rt); } return m; };
  const HC0 = sub(Hg, mul(Hy, Rh + Rt));
  const HC = sub(HC0, mul(Hy, (ringTop(HC0) - (peak - 0.3 * Rt * (1 - sm(0.35, 0.95, breach)))) / dot(Hy, GN)));
  const hAt = (p: V3) => dot(sub(p, B), GN);
  let humpTop: V3 = ell(HC, 0, Rh), topH = -1e9;
  const humpPts: V3[] = [];
  const humpEnds: [V3, V3] = [Hg, Hg];
  let prevH = hAt(ell(HC, -Math.PI, Rh));
  for (let i = 1; i <= 96; i++) {
    const a = -Math.PI + (i / 96) * 2 * Math.PI;
    const c = ell(HC, a, Rh);
    const h = hAt(c);
    if (prevH < 0 && h >= 0) humpEnds[0] = c;
    if (prevH >= 0 && h < 0) humpEnds[1] = c;
    prevH = h;
    if (h + Rt > topH) { topH = h + Rt; humpTop = add(c, mul(GN, Rt)); }
    if (h > -Rt) humpPts.push(add(c, mul(Hy, Rt)), add(c, mul(Hy, -Rt)), add(c, mul(Hx, Rt)), add(c, mul(Hx, -Rt)));
  }
  if (!humpPts.length) humpPts.push(Hg);
  const humpOn = topH > -0.05 * R ? 1 : 0;
  const sphere = (pts: V3[], pad: number): [number, number, number, number] => {
    let mid: V3 = [0, 0, 0];
    for (const p of pts) mid = add(mid, mul(p, 1 / pts.length));
    let rad = 0;
    for (const p of pts) rad = Math.max(rad, len(sub(p, mid)));
    return [...mid, rad + pad];
  };
  const bodyPts: V3[] = [B, P1, P2, M, add(M, mul(U, R * 1.2)), add(M, mul(Dh, 0.6 * R)), ...arcPts];
  // (a part that is not shown has no bounding sphere: nothing is marched for it)
  const bound: [number, number, number, number] = colOn ? sphere(bodyPts, 1.4 * R) : [0, 0, 0, 0];
  const boundH: [number, number, number, number] = topH > -0.05 * R ? sphere(humpPts, 0.6 * R) : [0, 0, 0, 0];
  // the sand over the breach: on the far dunes (no hole drawn) it swells over the head; round the hole a lip is pushed
  // up as the bulk comes through; and where the head goes in in the dive a second lip is thrown up round it
  const mC = B;
  const moundC = B;
  const moundH = ph.swell ? R * (1.1 * sm(0.0, 0.3, breach) * (1 - 0.6 * sm(0.3, 0.6, breach)) + 0.1 * sm(0.5, 1, breach)) : R * 0.1 * sm(0.5, 1, breach);
  const rimH = R * (0.3 * sm(-0.25 * R, 0.5 * R, hM) + 0.2 * sm(0.3 * R, 1.6 * R, hM) * (1 - 0.4 * sm(2 * R, Ltot, hM))) * (1 - 0.6 * sm(0.5, 1, dive));
  const rim2H = E ? R * (0.62 * sm(W.dive.hit - 0.03, W.dive.hit + 0.05, dive) - 0.2 * sm(W.dive.hit + 0.08, 0.8, dive)) : 0;
  // the head's top and the foot, for the height on screen
  let vTop = 1e9;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI;
    const q = add(M, add(mul(Bn, Math.cos(a) * 1.17 * R), mul(nh, Math.sin(a) * 1.17 * R)));
    vTop = Math.min(vTop, toUv(q)[1]);
  }
  const pts: V3[] = [...(colOn ? bodyPts : []), ...humpPts];
  const out = {
    B, R, P0, P1, Cb, P2, M, Dc, Nb, Bn, Dh, Rb, tilt, headLen: W.headLen, colLen: len(sub(P1, P0)), S, Fc,
    HC, Hx, Hy, Rh, Rt, ka, flow, flowS, tailS, L, GN, bound, boundH, mound: [...moundC, moundH] as [number, number, number, number], rimH,
    E, mound2: [...(E ?? B), rim2H] as [number, number, number, number], hM, Ltot, sArc, spineAt, taperAt,
    humpEnds, humpTop, humpOn, colOn, mC, pts, vTop, vFoot: toUv(B)[1],
    sp: null as Float32Array | null, rideUp: 0, riderUp: 0, riderT: Hx, bow: [0, 0, 0, 0] as [number, number, number, number], frontUp: 0, tailUp: 0, lipPts: null as V3[] | null, wake: null as { p: V3; age: number }[] | null,
  };
  if (!ph.ride) return out;
  // ---- riding: the back is a long tube round a spine that follows the ride's path; the column, head and arc are under
  const rd = ph.ride, t = ph.rideT, Rr = rd.Rt;
  const d = rd.speedW * t;
  const o0 = RIDE.offs[0], oN = RIDE.offs[RIDE.offs.length - 1];
  const sinkT = t - (rd.dur - RIDE.sink);
  // (it comes up shoulder first and goes under nose first: each point of the spine a little after the one ahead of it)
  const upAt = (o: number) => { const del = ((o0 - o) / (o0 - oN)) * RIDE.lag; return sm(0, RIDE.ramp, t - del) * (1 - sm(0, RIDE.ramp, sinkT - del)); };
  const hAt2 = (o: number, base: number) => mix(RIDE.under, base + 0.09 * Math.sin(1.15 * t + 0.55 * o) * sm(-9, -1, o) , upAt(o));
  const hs = RIDE.offs.map((o, i) => hAt2(o, RIDE.base[i]));
  const axis = RIDE.offs.map((o, i) => add(pathAt(rd, d + o * Rr), mul(GN, hs[i] * Rr)));
  const sp = new Float32Array(7 * 4);
  let cumS = 0;
  for (let i = 0; i < 7; i++) { if (i) cumS += len(sub(axis[i], axis[i - 1])); sp.set([...axis[i], cumS], i * 4); }
  /** the axis at an offset (x Rr behind the shoulder), its height, and the way it runs there */
  const axisAt = (o: number) => {
    let i = 0;
    while (i < 5 && RIDE.offs[i + 1] > o) i++;
    const f = clamp((RIDE.offs[i] - o) / (RIDE.offs[i] - RIDE.offs[i + 1]), 0, 1);
    return { p: add(mul(axis[i], 1 - f), mul(axis[i + 1], f)), h: mix(hs[i], hs[i + 1], f), T: norm(sub(axis[i], axis[i + 1])) };
  };
  // where it breaks the sand at the front, and where its tail goes under (points on the sand)
  const crossing = (from: number, to: number, step: number): V3 | null => {
    let prev = axisAt(from);
    for (let o = from + step; step < 0 ? o >= to : o <= to; o += step) {
      const a = axisAt(o);
      if (prev.h < -0.7 && a.h >= -0.7) { const f = (-0.7 - prev.h) / (a.h - prev.h); const q = add(mul(prev.p, 1 - f), mul(a.p, f)); return sub(q, mul(GN, dot(sub(q, B), GN))); }
      prev = a;
    }
    return null;
  };
  const front = crossing(o0, oN, -0.25), tail = crossing(oN, o0, 0.25);
  const on = !!front && !!tail;
  const ra = axisAt(RIDE.riderAt);
  const Uperp = norm(sub(U, mul(ra.T, dot(U, ra.T))));
  const rPts: V3[] = [];
  for (let i = 0; i < 7; i++) if (hs[i] > -1.25) rPts.push(add(axis[i], mul(U, Rr * 1.15)), add(axis[i], mul(U, -Rr)), add(axis[i], mul(ra.T, Rr * 1.15)), add(axis[i], mul(ra.T, -Rr * 1.15)), add(axis[i], mul(Fc, Rr * 1.15)));
  const gp = pathAt(rd, d);
  if (!rPts.length) rPts.push(gp);
  const upF = upAt(1.0);
  // the bow wave: the sand heaped ahead of the shoulder
  const bow = front ? add(front, mul(ra.T, 0.5 * Rr)) : gp;
  // the wake: where the tail has been, back to where it surfaced (each point with the seconds since the tail left it)
  const wake: { p: V3; age: number }[] = [];
  const tailD = d + RIDE.offs[5] * Rr;                       // (the path metres of the tail's last showing point)
  for (let k = 0; k < 8; k++) {
    const age = k * 0.55;
    const dk = Math.min(tailD, rd.speedW * rd.dur + RIDE.offs[5] * Rr) - rd.speedW * age;
    wake.push({ p: add(pathAt(rd, Math.max(dk, RIDE.offs[5] * Rr)), mul(GN, 0.3 * Rr)), age: dk < RIDE.offs[5] * Rr ? -1 : age + Math.max(0, t - rd.dur) });
  }
  // sand sheeting off the flank toward us, along the back
  const lipPts = [-0.4, -1.9, -3.3, -4.7, -6.0].map((o) => { const a = axisAt(o); return add(a.p, mul(norm(add(Uperp, mul(Fc, 0.9))), 0.95 * Rr)); });
  return {
    ...out,
    HC: gp, Hx: ra.T, Hy: GN, Rh: 0, Rt: Rr, ka: 1, flow: 0, colOn: 0, humpOn: on ? 2 : 0,
    bound: [0, 0, 0, 0] as [number, number, number, number], boundH: on ? sphere(rPts, 0.5 * Rr) : [0, 0, 0, 0] as [number, number, number, number],
    humpEnds: [front ?? gp, tail ?? gp] as [V3, V3], humpTop: add(ra.p, mul(Uperp, Rr * 1.07)),
    bow: [...bow, 0.55 * Rr * upF] as [number, number, number, number], frontUp: upF, tailUp: upAt(-6.5),
    pts: rPts, sp, rideUp: upAt(-2.2), riderUp: upAt(RIDE.riderAt), riderT: ra.T, lipPts, wake,
  };
}
type Pose = ReturnType<typeof wormPose>;

/** A place the worm comes up: the thumper's ground point, and the worm-space frame that gives the wanted size there. */
interface Place {
  at: [number, number]; id: number; ft: number; GN: V3;
  frac: number;          // the breached worm's height, share of the photograph's height
  distEff: number;       // the effective distance of the worm-space copy, m
  sigma: number;         // worm-space metres per real metre
  B: V3; T: V3;          // the column's base and the thumper, worm space
  full: Pose;            // at full height (the dust keeps its frame through the dive)
  ride: RideSpec;
  side: number;          // 1: it leans left (downwind); -1 near the left edge, into the frame
  diveDir?: V3;          // the way it dives, along its ground (worm space); unset: downwind, a little toward us
  E?: V3;                // where its head goes in (worm space, on its plane)
}
let homeFt = 0;
function sizeAt(ft: number) { return clamp(TOY.size.at * homeFt / ft, TOY.size.min, TOY.size.max); }
function makePlace(at: [number, number], shownY: number, shownX = 0.9375, sideWant = 0, withRide = true): Place {
  // a thumper in the bottom 12 % of the frame stays where it was planted, but the worm comes up just above it, at the
  // nearest point where its foot and the boil round it stay inside the frame (its head leans over the thumper)
  const vBot = 0.5 + shownY / 2;
  const g = groundPoint(at[0], at[1] > vBot - TOY.footRoom[0] * shownY ? vBot - TOY.footRoom[1] * shownY : at[1]);
  const id = Math.max(1, g.id);
  const ft = Number.isFinite(g.ft) ? g.ft : 2000;
  const GN = LAYER_N[id];
  const want = sizeAt(ft) * shownY;   // share of the photograph's height that is the wanted share of the viewport
  const rd = rayDir(g.u, g.v);
  const side = sideWant || (g.u < 0.3 ? -1 : 1);
  let distEff = 400;
  let B: V3 = [0, 0, 1], T: V3 = [0, 0, 1];
  let full = null as unknown as Pose;
  for (let it = 0; it < 4; it++) {
    T = mul(rd, distEff);
    // the swell's centre (where the rim breaks the sand) is offset from the column's base: put that on the thumper
    B = T;
    for (let j = 0; j < 3; j++) {
      const p0 = wormPose(B, GN, { breach: 0, dive: 0, rideT: 0, ride: null, side });
      const o = sub(p0.mC, B);
      const oP = sub(o, mul(GN, dot(o, GN)));
      B = sub(T, oP);
    }
    full = wormPose(B, GN, { breach: 1, dive: 0, rideT: 0, ride: null, side });
    const frac = full.vFoot - full.vTop;
    distEff *= frac / want;
  }
  const sigma = distEff / (ft * 0.3048);
  const pl: Place = { at: [g.u, g.v], id, ft, GN, frac: full.vFoot - full.vTop, distEff, sigma, B, T, full, ride: null as unknown as RideSpec, side };
  if (withRide) pl.ride = makeRide(pl, shownX, shownY, null);
  return pl;
}
/** The share of the shown width, from its left edge, that words stand over (DunesOptions.clearLeft): no ride crosses it. */
let LEFT_CLEAR = 0;
/** A box in photo uv the ride keeps clear of (someone standing on ground layer 4): his head's and feet's v. */
interface Avoid { u0: number; u1: number; vHead: number; vFeet: number }
/**
 * The ride from a place: a path across RIDE.share of the window along the place's own dune (at the same share of the
 * way down its band as the place, smoothed), starting as near the place as leaves that much room, heading away from
 * anyone standing on the sand; where it must pass them it bends round in front of them (or behind), clear of them on
 * screen by the back's own height.
 */
function makeRide(pl: Place, shownX: number, shownY: number, avoid: Avoid | null): RideSpec {
  const { id, GN, B, full } = pl;
  const vBot = 0.5 + shownY / 2, edgeL = 0.5 - shownX / 2, edgeR = 0.5 + shownX / 2;
  const span = SPANS[id];
  const cu = (u: number) => clamp(u, span[0], span[1]);
  const topOf = (u: number) => lineAt(GROUND[id].top, cu(u));
  const botOf = (u: number) => { const t = topOf(u); let b = vBot; for (const N of GROUND) { if (N.id <= id) continue; const q = lineAt(N.top, clamp(u, 0, 1)); if (Number.isFinite(q) && q > t) b = Math.min(b, q); } return b; };
  const unproject = (u: number, v: number): V3 => { const rd = rayDir(u, v); return mul(rd, dot(B, GN) / dot(rd, GN)); };
  // the tube's radius: its exposed half, seen from here, as tall on screen as wanted
  const want = Math.min(RIDE.height * pl.frac, RIDE.maxShare * shownY);
  const Hz = norm(cross(norm(sub(full.S, mul(GN, dot(full.S, GN)))), GN));
  const ext = (c: V3, r: number) => { let v0 = 1e9, v1 = -1e9; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + (i / 12) * Math.PI; const v = toUv(add(c, add(mul(GN, r * Math.cos(a)), mul(Hz, r * Math.sin(a)))))[1]; v0 = Math.min(v0, v); v1 = Math.max(v1, v); } return [v0, v1]; };
  const e0 = ext(B, full.R);
  const Rt = full.R * want / Math.max(1e-4, e0[1] - e0[0]);
  const vB = toUv(B)[1];
  const e1 = ext(B, Rt);
  const up = vB - e1[0] + 0.012 * shownY, down = e1[1] - vB + 0.01 * shownY;   // its reach above and below its ground line on screen
  // which way, and from where
  const a = Math.max(edgeL + Math.max(0.06, LEFT_CLEAR ? LEFT_CLEAR + 0.05 : 0) * shownX, span[0] + 0.012), b = Math.min(edgeR - 0.06 * shownX, span[1] - 0.012);
  const Lu = Math.min(RIDE.share * shownX, b - a);
  const u0 = clamp(pl.at[0], a, b);
  const mU = 0.09 * shownX;
  const runs = [1, -1].map((sg) => {
    const s0 = sg > 0 ? clamp(u0, a, b - Lu) : clamp(u0, a + Lu, b);
    const lo = Math.min(s0, s0 + sg * Lu), hi = Math.max(s0, s0 + sg * Lu);
    const crosses = avoid && id === 4 ? hi > avoid.u0 - mU && lo < avoid.u1 + mU : false;
    // (toward him is worse than away from him; then the nearer start; then toward the middle of the frame)
    const toward = avoid && id === 4 ? (sg > 0 ? s0 < avoid.u0 : s0 > avoid.u1) : false;
    return { sg, s0, cost: (crosses ? 10 : 0) + (toward ? 3 : 0) + 4 * Math.abs(s0 - u0) / Math.max(shownX, 1e-3) + (sg * (0.5 - u0) > 0 ? 0 : 0.1) };
  });
  const run = runs[0].cost <= runs[1].cost ? runs[0] : runs[1];
  const { sg, s0 } = run;
  // the line on screen
  const fr = id === 4 ? [0.1, 1] : [0.3, 0.62];
  const t0 = topOf(s0), b0 = botOf(s0);
  const f0 = clamp((pl.at[1] - t0) / Math.max(1e-4, b0 - t0), fr[0], fr[1]);
  const du = 0.004, nb = 90, nRun = Math.ceil(Lu / du), na = 45;
  const us: number[] = [], vs: number[] = [];
  for (let k = -nb; k <= nRun + na; k++) {
    const u = s0 + sg * k * du;
    const t = topOf(u), bo = botOf(u);
    us.push(u);
    // (the foreground slope is one long face: there the line runs level along it, as the walker's contour does)
    const v = id === 4 ? clamp(pl.at[1] + curveAt(JACK_PATH, u) - curveAt(JACK_PATH, s0), t + 0.03, 1) : t + f0 * (bo - t);
    vs.push(Math.min(v, vBot - down - 0.012 * shownY));
  }
  const smooth = (arr: number[], R: number) => arr.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - R); j <= Math.min(arr.length - 1, i + R); j++) { s += arr[j]; n++; } return s / n; });
  let v2 = smooth(smooth(vs, 12), 12);
  if (avoid && id === 4) {
    // someone is standing where it would pass: the whole line moves down the slope to pass in front of them (or up it,
    // behind them), clear of them on screen by the back's height and its rider's
    const pad = 0.012 * shownY, upR = up + 0.036 * shownY;
    let need = 0, needB = 0, okB = true;
    for (let i = nb - 20; i <= nb + nRun + 12; i++) {
      const u = us[i], v = v2[i];
      if (Math.max(avoid.u0 - u, u - avoid.u1, 0) > mU) continue;
      if (v + down < avoid.vHead - pad || v - upR > avoid.vFeet + pad) continue;
      need = Math.max(need, avoid.vFeet + pad + upR - v);
      needB = Math.max(needB, v - (avoid.vHead - pad - down));
    }
    if (need > 0) {
      for (let i = 0; i < v2.length; i++) if (v2[i] - needB < topOf(us[i]) + 0.035) okB = false;
      const sh = okB && needB < need ? -needB : need;
      v2 = v2.map((v) => Math.min(v + sh, vBot - down - 0.008 * shownY));
    }
  }
  const pts = us.map((u, i) => unproject(u, v2[i]));
  const cum: number[] = new Array(pts.length).fill(0);
  for (let i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + len(sub(pts[i], pts[i - 1]));
  const c0 = cum[nb];
  for (let i = 0; i < cum.length; i++) cum[i] -= c0;
  const L = cum[nb + nRun];
  return { pts, cum, len: L, dur: TOY.ride, speedW: L / TOY.ride, Rt, uv0: [us[nb], v2[nb]], uv1: [us[nb + nRun], v2[nb + nRun]] };
}

export interface ThumperInfo {
  distanceFt: number; etaSeconds: number; u: number; v: number; layer: number;
  /** the worm will come up under whoever DunesOptions.victim named: they are taken */
  takes: boolean;
  /** how far from the thumper they stood, over the ground, in the worm's radii (on the worm's own ground; else null):
   *  under REACH_M they are taken, and a little further out the worm's coming up knocks them down (the cast) */
  reach: number | null;
  /** where the worm comes up (photo uv of its foot), and its radius there, CSS px */
  wormU: number; wormV: number; wormR: number;
}
/** The rider's spot on the back: client px relative to the host; facing: the way the back travels on screen; rise: the
 * slope under his feet (rad, + nose up); dust: how much sand is in the air round him (0 clear .. 1 the back just breaking
 * or going under the sand); layer: the ground the worm is on. */
export interface RiderInfo { x: number; y: number; heightPx: number; tilt: number; visible: boolean; facing: 1 | -1; rise: number; dust: number; layer: number }
/** A box in client px the worm keeps clear of (someone standing on the sand: head to feet, hand to hand), on ground layer `layer`. */
export interface KeepOut { x0: number; y0: number; x1: number; y1: number; layer: number; /** how fast they are walking to the right, CSS px/s */ walk?: number }
export interface DunesState { /** a sequence is playing: a click now is ignored */ busy: boolean; /** seconds since the thumper was planted (0 when idle) */ seq: number; state: StateName; thumper: ThumperInfo | null; etaLeft: number; queued: boolean; breach: number; dive: number; ride: number; heal: number; ridge: { u: number; v: number; amp: number; visible: boolean; halfWidthM?: number; distM?: number }; heightFrac: number; breaches: number }
export interface DunesOptions {
  onThumper?: (t: ThumperInfo) => void;
  onState?: (s: DunesState) => void;
  onRider?: (r: RiderInfo) => void;
  /** start drawing only when told (setVisible); default: when on screen */
  manualVisibility?: boolean;
  /** a click at this client point belongs to something else (a figure on the sand): no thumper */
  claim?: (clientX: number, clientY: number) => boolean;
  /** (the debug ride only) its path does not cross this box */
  keepOut?: () => KeepOut | null;
  /** someone standing on the sand (head to feet, hand to hand). A thumper planted within the worm's reach of them
   *  brings it up under them (ThumperInfo.takes); farther off, its back lies on the side away from them */
  victim?: () => KeepOut | null;
  /** a click at this client point is aimed somewhere else (a click on the figure: his feet); null: where it was */
  aim?: (clientX: number, clientY: number) => [number, number] | null;
  /** called after every frame drawn, with the seconds since the last (0 on the first, and when the clock is pinned) */
  onFrame?: (dt: number) => void;
  // --- for a page that mounts the scene in a room (all optional; the lab page passes none) ---
  /** the photograph's renditions, narrowest first (default: the lab's own files) */
  renditions?: readonly { w: number; src: string }[];
  /** false: no thumper of its own after TOY.autoplayAfter (the page plants one when it chooses) */
  autoplay?: boolean;
  /** the most canvas pixels per CSS pixel (a quality tier's; never under 1; default 2) */
  pixelRatio?: () => number;
  /** true: the still scene, as under reduced motion (a phone) */
  still?: boolean;
  /** false: no toy at all (no swell, thumper or worm): the photograph and its sand only */
  toy?: boolean;
  /** words stand over this much of the host's left side (CSS px): the worm comes up, lies and rides to the right of it
   *  (the thumper stays where it was clicked) */
  clearLeft?: () => number;
  /** true: once the worm has dived (the heal), a click plants the next thumper: it thumps at once, the sand under the
   *  last one heals four times as fast, and the wormsign comes on time (TOY.approach after the click). Default false:
   *  a click waits until the sand has healed (November 6 2026, the room passes true: site-5y1) */
  thumperInHeal?: boolean;
}
/** A mark pressed into the sand. u, v: photo UV of a ground point; angle: radians over the ground (0 to screen right,
 * PI/2 away from us); length: feet (a foot about 1, a toe scuff about 0.4, a drag as long as it was dragged); age and
 * life: seconds (it fades over the last 20 % of its life; ages run on with the toy's clock after setMarks). */
export interface SandMark { u: number; v: number; kind: 'foot' | 'toe' | 'drag'; angle: number; length?: number; age?: number; life?: number; /** 0..1, default 1 */ depth?: number }
/** Riding the sand down into the hole: the client point now; how far into the hole's dark (0..1); gone: under; the
 *  hole's rim on screen (its middle and half extents, client px): what is below its near arc is behind the lip; k: the
 *  sinking's progress 0..1 */
export interface Ride { x: number; y: number; shade: number; gone: boolean; lip: { cx: number; cy: number; rx: number; ry: number }; k: number; depthPx: number }
export interface GroundSpot { x: number; y: number; pxPerFt: number; layer: number; ft: number; u: number; v: number }
export interface DunesHandle {
  /** a ground point in photo UV -> client px, CSS px per foot there (by the ground map's estimated distance), its layer (1 far .. 4 near) */
  project(u: number, v: number): GroundSpot;
  /** the ground point under a client point (the sky drops to the first sand below it) */
  groundAt(clientX: number, clientY: number): GroundSpot;
  /** up to 96 marks pressed into the photograph's sand (replaces the set); life: default lifetime, s */
  setMarks(marks: SandMark[], life?: number): void;
  /** whether something standing on the ground at (u, v) is hidden at client point (x, y) by a nearer crest */
  occludes(u: number, v: number, x: number, y: number): boolean;
  /** the client y at client x below which something standing at (u, v) is behind a nearer crest (Infinity: none) */
  hideBelow(u: number, v: number, clientX: number): number;
  /** where something that stood on the sand at a client point is now, riding the sinking sand down (null: no hole) */
  rideDown(clientX: number, clientY: number): Ride | null;
  /** the worm standing out of the sand, as a thick line on screen (client px): its foot, up its column to its head;
   *  half its width; null when nothing of it stands. For hiding whoever stands behind it. */
  wormShape(clientX?: number, clientY?: number): { runs: [number, number, number][][]; head: { x: number; y: number; r: number; k: number; ang: number } | null } | null;
  shadeOn(clientX: number, clientY: number): { shadow: number; dust: number } | null;
  /** where the head comes down in the dive (client px, the worm's radius there, the dive's progress); null unless diving */
  diveSpot(): { x: number; y: number; r: number; ry: number; dive: number; hit: number; layer: number; left: boolean } | null;
  setVisible(v: boolean): void;
  destroy(): void;
  plantThumper(x: number, y: number): ThumperInfo | null;
  /** a decoy thumper there (client px): it thumps a few beats, faint, and calls no worm (the ghost pointer's); false where none may stand */
  plantDecoy(x: number, y: number): boolean;
  state(): DunesState;
  onThumper(cb: (t: ThumperInfo) => void): void;
  onState(cb: (s: DunesState) => void): void;
  onRider(cb: (r: RiderInfo) => void): void;
  onFrame(cb: (dt: number) => void): void;
  /** photo UV -> client px, straight through the cover fit (no ground lookup; u and v may lie outside the frame) */
  toClient(u: number, v: number): [number, number];
  /** client px -> photo UV */
  toUv(clientX: number, clientY: number): [number, number];
  /** the toy's clock, s (runs only while the scene is drawn) */
  clock(): number;
  /** nothing moves (reduced motion, or a pinned debug state) */
  still: boolean;
}

export function mountDunes(host: HTMLElement, opts: DunesOptions = {}): DunesHandle {
  const dbg = readDebug();
  if (opts.autoplay === false) dbg.auto = false;
  if (opts.toy === false) dbg.worm = false;
  const RENDS = opts.renditions?.length ? opts.renditions : RENDITIONS;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !!opts.still;
  const pinned = dbg.t != null || !!dbg.pin || !!dbg.ridge;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  // (no touch-action change: the page scrolls through the canvas; a tap is a click)
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;cursor:crosshair;';
  host.appendChild(canvas);
  const win = window as unknown as { __dunes?: Record<string, unknown>; __dunesShot?: () => string; __dunesBench?: (n: number) => number; __dunesStep?: (sec: number, h?: number) => number };
  const listeners = { thumper: [] as ((t: ThumperInfo) => void)[], state: [] as ((s: DunesState) => void)[], rider: [] as ((r: RiderInfo) => void)[], frame: [] as ((dt: number) => void)[] };
  if (opts.onThumper) listeners.thumper.push(opts.onThumper);
  if (opts.onState) listeners.state.push(opts.onState);
  if (opts.onRider) listeners.rider.push(opts.onRider);
  if (opts.onFrame) listeners.frame.push(opts.onFrame);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  const fallback = (src: string) => { host.style.background = `center / cover no-repeat url(${src})`; };
  const noop: DunesHandle = {
    project: () => ({ x: 0, y: 0, pxPerFt: 0, layer: 0, ft: 0, u: 0, v: 0 }), groundAt: () => ({ x: 0, y: 0, pxPerFt: 0, layer: 0, ft: 0, u: 0, v: 0 }),
    setMarks() {}, occludes: () => false, hideBelow: () => Infinity, rideDown: () => null, wormShape: () => null, shadeOn: () => null, diveSpot: () => null,
    setVisible() {}, destroy() { canvas.remove(); }, plantThumper: () => null, plantDecoy: () => false,
    state: () => ({ busy: false, seq: 0, state: 'idle', thumper: null, etaLeft: 0, queued: false, breach: 0, dive: 0, ride: 0, heal: 0, ridge: { u: 0, v: 0, amp: 0, visible: false }, heightFrac: 0, breaches: 0 }),
    onThumper() {}, onState() {}, onRider() {}, onFrame() {}, toClient: () => [0, 0], toUv: () => [0, 0], clock: () => 0, still: true,
  };
  if (!gl) { fallback(RENDS[RENDS.length - 1].src); return noop; }
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  const detailOn = dbg.detail && floatTargets;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const link = (fs: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p));
    return p;
  };
  // three passes: the worm (its body, the dust clinging to it, its shadow, and where on its hide each pixel is) into its
  // own targets, at half the canvas's resolution on a dense screen; the soft dust of the breach (its boil, plume and
  // haze: broad billows) into a small target of its own; then everything, taking the worm and the dust from those
  const progMain = link(FS.replace('#version 300 es', `#version 300 es\n${detailOn ? '#define DETAIL' : ''}`));
  const progWorm = link(FS.replace('#version 300 es', `#version 300 es\n#define WORM_PASS\n${detailOn ? '#define DETAIL' : ''}`));
  const progDust = link(FS.replace('#version 300 es', '#version 300 es\n#define DUST_PASS'));
  let prog = progMain;
  const U = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>([[progMain, new Map()], [progWorm, new Map()], [progDust, new Map()]]);
  const u = (n: string) => { const m = U.get(prog)!; if (!m.has(n)) m.set(n, gl.getUniformLocation(prog, n)); return m.get(n)!; };

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = (unit: number) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  // the ground map, baked once
  const t0 = performance.now();
  const MW = 2048, MH = Math.round(2048 * PHOTO.h / PHOTO.w);
  const baked = bakeGround(MW, MH);
  const bakeMs = performance.now() - t0;
  homeFt = groundPoint(TOY.home[0], TOY.home[1]).ft;
  tex(1);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, MW, MH, 0, gl.RGBA, gl.UNSIGNED_BYTE, baked.map);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  tex(2);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, baked.cw, 1, 0, gl.RGBA, gl.FLOAT, baked.crests);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  tex(5);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, MW, MH, 0, gl.RED, gl.FLOAT, baked.dist);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // the worm pass's targets: body, aux, and (with float targets) where on the hide
  const wormTex = [tex(3), tex(4), tex(6)];
  for (const t of wormTex) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  const fbo = gl.createFramebuffer();
  let wormSize = [0, 0];
  // the dust pass's target (the soft dust of a breach, read by the main pass)
  const dustTex = tex(7);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const fboDust = gl.createFramebuffer();
  let dustSize = [0, 0];
  const photoTex = tex(0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const timer = dbg.perf ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  let perfEl: HTMLElement | null = null;
  if (dbg.perf) {
    perfEl = document.createElement('div');
    perfEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;font:11px ui-monospace,monospace;color:#000;background:#fff8;padding:2px 6px;';
    document.body.appendChild(perfEl);
  }

  let photoW = 0;
  let loading = '';
  let ready = false;
  let dead = false;
  let raf = 0;
  let onScreen = true;
  let wantVisible = !opts.manualVisibility;
  let frameNo = 0;
  const frameTimes: number[] = [];
  let gpuMs = 0;
  let query: WebGLQuery | null = null;
  let last = 0;
  const manual = new URLSearchParams(location.search).get('manual') === '1';
  const dustFull = new URLSearchParams(location.search).get('dustfull') === '1';
  /** a drawn hole on the far dunes and the mid ridge (a trial: see uFarHole in the shader); off unless ?farhole=1 */
  const farHole = new URLSearchParams(location.search).get('farhole') === '1';
  let warp = 0;                  // ?seq=: 0 not yet, 1 stepping on, 2 done

  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.max(1, opts.pixelRatio?.() ?? 2));
    const cw = Math.max(1, Math.round(host.clientWidth * dpr)), ch = Math.max(1, Math.round(host.clientHeight * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const s = Math.max(cw / PHOTO.w, ch / PHOTO.h);
    const shownPx = PHOTO.w * s;
    const zk = dbg.zoom ? dbg.zoom[2] : 1;
    const want = RENDS.find((r) => r.w >= shownPx * zk * 0.97) ?? RENDS[RENDS.length - 1];
    if (want.w > photoW && loading !== want.src) load(want);
    return { cw, ch, fx: cw / (PHOTO.w * s) / zk, fy: ch / (PHOTO.h * s) / zk, shownPx, dpr };
  }
  let S0 = size();
  function load(r: { w: number; src: string }) {
    loading = r.src;
    const img = new Image();
    img.decoding = 'async';
    img.src = r.src;
    img.decode().then(() => {
      if (dead || r.w < photoW) return;
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, photoTex);
      gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, false);
      gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB8, gl!.RGB, gl!.UNSIGNED_BYTE, img);
      photoW = r.w;
      ready = true;
      kick(true);
    }).catch(() => fallback(r.src));
  }
  /** the share of the photograph's height the viewport shows (the debug zoom aside: the worm keeps its size in a crop) */
  const viewFy = () => S0.fy * (dbg.zoom ? dbg.zoom[2] : 1);
  /** client px (relative to the host) to photo uv, through the cover fit (and the debug zoom) */
  const clientToUv = (x: number, y: number): [number, number] => {
    const r = host.getBoundingClientRect();
    const fx = (x - r.left) / Math.max(1, r.width), fy = (y - r.top) / Math.max(1, r.height);
    const cen = dbg.zoom ? [dbg.zoom[0], dbg.zoom[1]] : [0.5, 0.5];
    return [cen[0] + (fx - 0.5) * S0.fx, cen[1] + (fy - 0.5) * S0.fy];
  };
  const uvToClient = (uv: [number, number]): [number, number] => {
    const r = host.getBoundingClientRect();
    const cen = dbg.zoom ? [dbg.zoom[0], dbg.zoom[1]] : [0.5, 0.5];
    return [r.left + ((uv[0] - cen[0]) / S0.fx + 0.5) * r.width, r.top + ((uv[1] - cen[1]) / S0.fy + 0.5) * r.height];
  };

  // ======================= the toy =======================
  type Thumper = { info: ThumperInfo; G: V3; G0: V3; plantedAt: number; gone: number | null; place: Place | null; decoy?: boolean };
  const sim = {
    t: 0,                       // toy clock, s (runs only while drawn)
    state: 'idle' as StateName,
    phaseStart: 0,
    // the swell under the sand (real metres, camera space)
    rp: groundXYZ(0.62, 0.8, groundAt(0.62, 0.8).ft) as V3,
    hd: [-1, 0, 0] as V3,
    amp: 0,
    speed: 0,
    // approach path
    path: null as { p0: V3; c: V3; p1: V3; eta: number; start: number } | null,
    thumpers: [] as Thumper[],
    plantT: 0,                   // when the thumper of this sequence went in
    takes: false,                // this sequence's worm comes up under whoever stands there
    reach: null as number | null, // how far off they stood, in the worm's radii (ThumperInfo.reach)
    victimUv: null as [number, number] | null,   // where he stood when the thumper went in (photo uv of his feet)
    depart: null as { p0: V3; p1: V3; start: number } | null,   // the mound of its going, after the dive
    mark: [0.5, 0.5] as [number, number],   // where the middle of its opening shows as it breaks the sand (photo uv)
    place: null as Place | null,
    breaches: 0,
    rideThis: false,
    healStart: NaN,
    rideEnd: NaN,                // when the last ride went under (its wake hangs on a while)
    moved: 0,                    // how far the last breach was moved clear of someone, CSS px
    clicked: false,
    shownAt: -1,
    autoplayed: false,
    reducedFlash: -1,
    // a thumper planted while the sand heals (opts.thumperInHeal): its sequence starts when the sand has healed
    pending: null as { th: Thumper; pl: Place; at: number } | null,
  };
  const groundFromUv = (uv: [number, number]) => { const g = groundPoint(uv[0], uv[1]); return { g, G: groundXYZ(g.u, g.v, g.ft) }; };

  function emitState() { if (listeners.state.length) { const s = stateNow(); for (const f of listeners.state) f(s); } }
  function setState(s: StateName) { sim.state = s; sim.phaseStart = sim.t; emitState(); }

  /** a sequence is playing (from the thumper going in until the sand has healed): a click is ignored */
  const busy = () => sim.state !== 'idle';
  /** a click now plants a thumper: idle, or (opts.thumperInHeal) the worm has dived and nothing is waiting */
  const accepts = () => sim.state === 'idle' || (!!opts.thumperInHeal && sim.state === 'heal' && !sim.pending && !sim.rideThis);
  /** The decoy (Jack, October 29, 2026, of the ghost pointer's thumper: a fainter stake that thumps but brings no worm): a stake drawn at `alpha` of a real
   *  one, thumping its rings at `ring` of their strength for `thumps` beats, then gone as a stake that sank away goes.
   *  It starts no sequence: the scene stays idle, a click still plants the real thumper, and the worm is still the
   *  visitor's to call. */
  const DECOY = { alpha: 0.5, ring: 0.6, thumps: 3 };
  function plantDecoy(uv: [number, number]): boolean {
    if (!dbg.worm || busy() || reduced || sim.reducedFlash >= 0) return false;
    const { g, G } = groundFromUv(uv);
    if (!g.id) return false;
    const info: ThumperInfo = { distanceFt: g.ft, etaSeconds: 0, u: g.u, v: g.v, layer: g.id, takes: false, reach: null, wormU: 0, wormV: 0, wormR: 0 };
    sim.thumpers = [...sim.thumpers.filter((d) => d.decoy && d.gone == null), { info, G, G0: G, plantedAt: sim.t, gone: null, place: null, decoy: true }];
    kick(true);
    return true;
  }
  function plantUv(uv: [number, number]): ThumperInfo | null {
    if (!dbg.worm || !accepts() || sim.reducedFlash >= 0) return null;
    // words over the host's left side (opts.clearLeft): a click that would open the hole under them is moved right until
    // the hole's rim is clear of them. The click itself is moved: the thumper goes in there and the hole opens under it.
    {
      const inset = Math.max(0, opts.clearLeft?.() ?? 0);
      if (inset > 0) {
        const r = host.getBoundingClientRect();
        const c = uvToClient(uv);
        const p0 = makePlace(uv, viewFy(), viewFx(), 1, false);
        const rad = 1.3 * (p0.full.R / p0.distEff) * PHOTO.fPx * (r.width / (S0.fx * PHOTO.w));
        if (c[0] - rad < r.left + inset) uv = clientToUv(r.left + inset + rad, c[1]);
      }
    }
    const { g, G } = groundFromUv(uv);
    if (!g.id) return null;
    sim.clicked = true;
    const pl = placeFor([g.u, g.v]);
    const r = host.getBoundingClientRect();
    const cssPerPhotoPx = r.width / (S0.fx * PHOTO.w);
    const info: ThumperInfo = {
      distanceFt: g.ft, etaSeconds: TOY.approach, u: g.u, v: g.v, layer: g.id, takes: sim.takes, reach: sim.reach,
      wormU: sim.mark[0], wormV: sim.mark[1], wormR: (pl.full.R / pl.distEff) * PHOTO.fPx * cssPerPhotoPx,
    };
    const th: Thumper = { info, G, G0: G, plantedAt: sim.t, gone: null, place: pl };
    // (a decoy still standing goes as a sunk stake goes, behind the real one)
    for (const d of sim.thumpers) if (d.decoy && d.gone == null) d.gone = sim.t;
    sim.thumpers = [...sim.thumpers.filter((d) => d.decoy), th];
    sim.plantT = sim.t;
    if (sim.state === 'heal') { // (opts.thumperInHeal) it thumps now; the sequence starts when the sand has healed
      sim.pending = { th, pl, at: sim.t };
      for (const f of listeners.thumper) f(info);
      emitState();
      return info;
    }
    if (reduced) { // a single still breach frame that fades
      sim.place = pl; sim.reducedFlash = performance.now();
      for (const f of listeners.thumper) f(info);
      kick(true);
      return info;
    }
    startApproach(th, pl);
    for (const f of listeners.thumper) f(info);
    emitState();
    return info;
  }
  /** the breach has healed, and the wake of a ride has blown away */
  const healed = () => sim.t - sim.healStart >= TOY.heal && !(sim.t - sim.rideEnd < TOY.wakeHeal);
  const viewFx = () => S0.fx * (dbg.zoom ? dbg.zoom[2] : 1);
  /**
   * The wormsign's way to the thumper: it rises TOY.approachShare of the shown width off along the thumper's own dune
   * (upwind, to the right, unless that is off the frame or off the dune: then from the left), on the same contour of
   * its face, and comes in on a shallow curve in TOY.approach seconds, from anywhere.
   */
  function startApproach(th: Thumper, pl: Place) {
    const [u1, v1] = sim.mark;
    const id = pl.id;
    const span = SPANS[id];
    const sx = viewFx();
    const edgeL = 0.5 - sx / 2 + LEFT_CLEAR * sx, edgeR = 0.5 + sx / 2;
    const du = TOY.approachShare * sx;
    const lo = Math.max(edgeL + 0.02 * sx, span[0] + 0.01), hi = Math.min(edgeR - 0.02 * sx, span[1] - 0.01);
    const u0 = u1 + du <= hi ? u1 + du : (u1 - du >= lo ? u1 - du : (hi - u1 > u1 - lo ? hi : lo));
    const contour = (u: number) => id === 4 ? v1 + curveAt(JACK_PATH, u) - curveAt(JACK_PATH, u1) : lineAt(GROUND[id].top, clamp(u, span[0], span[1])) + (v1 - lineAt(GROUND[id].top, clamp(u1, span[0], span[1])));
    const at = (u: number, dv: number): V3 => { const g = groundPoint(u, Math.min(0.995, contour(u) + dv)); return groundXYZ(g.u, g.v, g.ft); };
    const gm = groundPoint(sim.mark[0], sim.mark[1]);
    const p0 = at(u0, 0), p1 = groundXYZ(gm.u, gm.v, gm.ft);
    // (the curve bows a little toward us on the way)
    const c = at((u0 + u1) / 2, 0.018 * viewFy());
    sim.path = { p0, c, p1, eta: TOY.approach, start: sim.t };
    sim.rp = p0;
    sim.hd = norm([p1[0] - p0[0], 0, p1[2] - p0[2]]);
    sim.amp = 0;
    trail = [];
    void th;
    setState('approach');
  }
  /**
   * The place the worm comes up for a thumper at `at`. Words over the host's left side (opts.clearLeft): at the nearest
   * ground to the right of them. Someone standing on the sand (opts.victim): if the worm's foot there would reach them
   * (REACH, in its radii on screen: to each side; up the screen, where they would stand behind its column; down it,
   * where they stand in front), it comes up under them (sim.takes), a little toward the thumper; if not, there, with
   * its back on the side away from them.
   */
  const REACH_M = 1.75;   // he is taken if he stands within this many of the worm's radii of the thumper, over the ground
  function placeFor(at: [number, number]): Place {
    const sx = viewFx(), sy = viewFy();
    sim.moved = 0;
    sim.takes = false;
    sim.reach = null;
    const r = host.getBoundingClientRect();
    const cssPerPhotoPx = r.width / (S0.fx * PHOTO.w);
    const inset = Math.max(0, opts.clearLeft?.() ?? 0);
    LEFT_CLEAR = inset / Math.max(1, r.width);
    const foot = (p: Place) => { const c = uvToClient(toUv(p.B)); return { x: c[0], y: c[1], r: (p.full.R / p.distEff) * PHOTO.fPx * cssPerPhotoPx }; };
    let side0 = 0;
    // (words over the host's left side: the hole still opens under the thumper, wherever that is: Jack's ruling of October 5. Only the worm's lean and its back are turned away from the words.)
    if (inset > 0) {
      const f0 = foot(makePlace(at, sy, sx, 1, false));
      if (f0.x - 8.5 * f0.r < r.left + inset) side0 = 1;
    }
    let pl = makePlace(at, sy, sx, side0, false);
    const ko = opts.victim?.() ?? null;
    sim.victimUv = null;
    if (ko && pl.id === ko.layer) {
      const f = foot(pl);
      const jx = (ko.x0 + ko.x1) / 2, jy = ko.y1;
      const dx = jx - f.x;
      // over the ground (the plane through the worm's foot): from the thumper to his feet, in the worm's radii
      const uvT = pl.at, uvJ = clientToUv(jx, jy);
      const hitP = (uv: [number, number]) => { const r_ = rayDir(uv[0], uv[1]); return mul(r_, dot(pl.B, pl.GN) / dot(r_, pl.GN)); };
      const m = len(sub(hitP(uvJ), hitP(uvT))) / pl.full.R;
      sim.reach = m;
      if (m < REACH_M) {
        // (the hole opens under the thumper, as in the film; its rim eats out to where he stands and takes him)
        sim.takes = true;
        sim.victimUv = uvJ;
      } else if (!side0 && Math.abs(dx) < 9 * f.r) {
        // (the back lies 1.9 to 6.4 radii to one side of the column: the side away from him)
        const sd = dx < 0 ? 1 : -1;
        if (sd !== pl.side) pl = makePlace(at, sy, sx, sd, false);
      }
    }
    // the column comes up through the hole, and the hole opens under the thumper: the place is moved until the
    // column's foot is where the thumper stands
    const want: [number, number] = [pl.at[0], pl.at[1]];
    for (let k = 0; k < 3; k++) {
      const m = toUv(pl.B);
      const nx: [number, number] = [pl.at[0] + (want[0] - m[0]), pl.at[1] + (want[1] - m[1])];
      const g = groundPoint(nx[0], nx[1]);
      if (g.id !== pl.id) break;
      pl = makePlace(nx, sy, sx, pl.side, false);
    }
    sim.mark = want;
    if (dbg.ride) pl = makePlace(pl.at, sy, sx, pl.side);
    // the way it dives: downwind and a little toward us, unless its head would then come down off its own dune, off
    // the frame or under the words: then the other way, or more toward us
    {
      const U: V3 = [0, 1, 0], Fc = norm([-pl.B[0], 0, -pl.B[2]]), S = cross(Fc, U);
      const onPl = (v: V3) => norm(sub(v, mul(pl.GN, dot(v, pl.GN))));
      const rad = foot(pl).r;
      let best: V3 | null = null, bestE: V3 | null = null;
      for (const [sgn, ang] of [[1, 0.38], [-1, 0.38], [1, 0.95], [-1, 0.95], [1, 1.5]] as const) {
        const dir = onPl(add(mul(S, -sgn * pl.side * Math.cos(ang)), mul(Fc, Math.sin(ang))));
        const E = wormPose(pl.B, pl.GN, { breach: 1, dive: 0.5, rideT: 0, ride: null, side: pl.side, diveDir: dir }).E!;
        const uv = toUv(E);
        const c = uvToClient(uv);
        const ok = groundAt(clamp(uv[0], 0, 1), clamp(uv[1], 0, 1)).id === pl.id && c[0] - 1.5 * rad > r.left + inset && c[0] + 1.5 * rad < r.right && c[1] + 0.6 * rad < r.bottom;
        if (!best) { best = dir; bestE = E; }
        if (ok) { best = dir; bestE = E; break; }
      }
      pl.diveDir = best!; pl.E = bestE!;
    }
    return pl;
  }
  /** where someone is standing on the foreground, as the ride sees them (photo uv), with the room they will walk in its time */
  function avoidNow(): Avoid | null {
    const ko = opts.keepOut?.() ?? null;
    if (!ko || ko.layer !== 4) return null;
    const a = clientToUv(ko.x0, ko.y0), b = clientToUv(ko.x1 + (ko.walk ?? 0) * (TOY.rideGap + TOY.ride), ko.y1);
    return { u0: a[0], u1: b[0], vHead: a[1], vFeet: b[1] };
  }
  const activeThumper = () => [...sim.thumpers].reverse().find((t) => t.gone == null) ?? null;

  /** step the toy by dt seconds (no drawing) */
  function step(dt: number) {
    sim.t += dt;
    const t = sim.t;
    // the stakes that sank away are dropped
    sim.thumpers = sim.thumpers.filter((th) => th.gone == null || t - th.gone < 0.6);
    for (const th of sim.thumpers) if (th.decoy && th.gone == null && t - th.plantedAt > DECOY.thumps * TOY.thumpEvery + 0.2) th.gone = t;
    const el = t - sim.phaseStart;
    const flat = (v: V3): V3 => [v[0], 0, v[2]];
    if (sim.state === 'idle') {
      // nothing of the toy: the photograph and its blowing sand
      sim.amp = 0; sim.speed = 0;
      // (?auto=1) it plays itself once: a thumper on the far dune if nobody clicks
      if (dbg.auto && !sim.clicked && !sim.autoplayed && sim.shownAt >= 0 && t - sim.shownAt > TOY.autoplayAfter && !reduced) {
        sim.autoplayed = true;
        plantUv(TOY.home);
        sim.clicked = false;
      }
    } else if (sim.state === 'approach' && sim.path) {
      const P = sim.path;
      const s = clamp((t - P.start) / P.eta, 0, 1);
      const q = 1 - s;
      const pos = add(add(mul(P.p0, q * q), mul(P.c, 2 * s * q)), mul(P.p1, s * s));
      const tan = add(mul(sub(P.c, P.p0), 2 * q), mul(sub(P.p1, P.c), 2 * s));
      if (len(flat(tan)) > 1e-4) sim.hd = norm(flat(tan));
      sim.speed = len(sub(flat(pos), flat(sim.rp))) / Math.max(dt, 1e-3);
      sim.rp = pos;
      // it rises out of the sand as it sets off; full height on the way; it sinks into the swell of the breach at the end
      sim.amp = sm(0, 0.22, s) * (1 - sm(0.9, 1, s));
      if (s >= 1) {
        const th = activeThumper();
        sim.place = th?.place ?? makePlace(toUv(P.p1), viewFy(), viewFx());
        sim.path = null;
        setState('sink');
      }
    } else if (sim.state === 'sink') {
      sim.amp = 0;
      // (the furrow the wormsign left closes as the sand gives way: its banks alone read as two bars)
      for (const q of trail) q.amp *= Math.exp(-dt * 5);
      if (el >= sinkDur(sim.place)) setState('breach');
    } else if (sim.state === 'breach') {
      sim.amp = 0;
      if (el >= TOY.rise) setState('hold');
    } else if (sim.state === 'hold') {
      if (el >= TOY.hold) setState('dive');
    } else if (sim.state === 'dive') {
      // the stake went with it
      for (const th of sim.thumpers) if (th.place === sim.place && th.gone == null) th.gone = t - 1;
      // from the moment its head is under, the mound of its going travels off under the sand from where it went in,
      // on along the way it dived: the ground heaves along its buried back
      if (!sim.depart && sim.place && !dbg.ride && el >= WORM_SHAPE.dive.hit * TOY.dive) {
        const pl = sim.place, id = pl.id, span = SPANS[id], sx = viewFx();
        const eUv = toUv(entryOf(pl)), bUv = toUv(pl.B);
        const gE = groundPoint(clamp(eUv[0], 0.001, 0.999), clamp(eUv[1], 0.001, 0.995));
        const u1 = gE.u, v1 = gE.v;
        const lo = Math.max(0.5 - sx / 2 + LEFT_CLEAR * sx + 0.02 * sx, span[0] + 0.01), hi = Math.min(0.5 + sx / 2 - 0.02 * sx, span[1] - 0.01);
        const u0 = clamp(u1 + (eUv[0] < bUv[0] ? -1 : 1) * 0.3 * sx, lo, hi);
        const contour = (uu: number) => id === 4 ? v1 + curveAt(JACK_PATH, uu) - curveAt(JACK_PATH, u1) : lineAt(GROUND[id].top, clamp(uu, span[0], span[1])) + (v1 - lineAt(GROUND[id].top, clamp(u1, span[0], span[1])));
        const g1 = groundPoint(u0, Math.min(0.995, contour(u0) + (eUv[1] - bUv[1]) * 0.6));
        sim.depart = { p0: groundXYZ(gE.u, gE.v, gE.ft), p1: groundXYZ(g1.u, g1.v, g1.ft), start: t };
        sim.rp = sim.depart.p0;
        trail = [];
      }
      departStep(t);
      if (el >= TOY.dive) {
        sim.breaches++;
        sim.healStart = t;
        sim.rideThis = dbg.ride;
        sim.rideEnd = NaN;
        // (the ride's path is laid now, round whoever is standing on the sand now)
        if (sim.rideThis && sim.place) sim.place.ride = makeRide(sim.place, viewFx(), viewFy(), avoidNow());
        if (sim.place && !sim.depart) { sim.rp = groundXYZ(sim.place.at[0], sim.place.at[1], sim.place.ft); sim.amp = 0; }
        sim.speed = 0;
        setState(sim.rideThis ? 'ride' : 'heal');
      }
    } else if (sim.state === 'ride' && sim.place) {
      if (el >= TOY.rideGap + sim.place.ride.dur) {
        // it is under where the ride ended
        const pr = sim.place.ride;
        const endW = pathAt(pr, pr.len);
        sim.rideEnd = t;
        const uv = toUv(endW);
        const g = groundPoint(uv[0], uv[1]);
        if (g.id) sim.rp = groundXYZ(g.u, g.v, g.ft);
        setState('heal');
      }
    } else if (sim.state === 'heal') {
      // (a thumper waiting: the sand heals, and the mound of the last one's going runs off, four times as fast)
      if (sim.pending) { sim.healStart -= 3 * dt; sim.rideEnd -= 3 * dt; if (sim.depart) sim.depart.start -= 3 * dt; }
      departStep(t);
      if (healed()) {
        const p = sim.pending;
        sim.place = null; sim.thumpers = p ? sim.thumpers.filter((th) => th === p.th || th.decoy) : []; trail = []; sim.depart = null; sim.amp = 0; sim.pending = null;
        if (p) {
          startApproach(p.th, p.pl);
          // the wormsign arrives when it would have, had it set off at the click
          if (sim.path) sim.path.eta = Math.max(1.2, TOY.approach - (t - p.at));
        } else setState('idle');
      }
    }
    recordTrail();
  }

  /** the mound of its going, on its way (sim.depart) */
  function departStep(t: number) {
    if (!sim.depart) return;
    const sD = clamp((t - sim.depart.start) / TOY.depart, 0, 1);
    const e = sD * sD * (3 - 2 * sD) * 0.35 + sD * 0.65;
    sim.rp = add(mul(sim.depart.p0, 1 - e), mul(sim.depart.p1, e));
    sim.hd = norm([sim.depart.p1[0] - sim.depart.p0[0], 0, sim.depart.p1[2] - sim.depart.p0[2]]);
    sim.amp = 0.9 * sm(0.02, 0.2, sD) * (1 - sm(0.6, 1, sD));
  }
  const BREACH0 = 0.24;
  /** the head shows in the hole's dark from this share of the sinking on */
  const HEAD_FROM = 0.6;
  const sinkDur = (pl: Place | null) => (pl && pl.id < HOLE_LAYER ? TOY.sinkFar : TOY.sink);
  /** the hole is drawn on the foreground only (ground layer 4: seen from above enough to look into it); on the far
   *  dunes and the mid ridge the sand trembles and then swells over the head, as in the first build */
  const HOLE_LAYER = 4;
  /**
   * The hole of the moment (worm space, on the plane through the place's base): its middle C under the mark, the plane's
   * axes as the shader has them, its radius a and depth D, how far it has gone from dish to funnel, the tremble round
   * it, the teeth in its dark, and the sinking's progress k.
   */
  function holeNow() {
    const pl = sim.state === 'approach' ? activeThumper()?.place ?? null : sim.place;
    if (!pl || sim.state === 'idle' || sim.state === 'ride') return null;
    const el = sim.t - sim.phaseStart;
    const GN = pl.GN;
    const rdm = rayDir(sim.mark[0], sim.mark[1]);
    const C = mul(rdm, dot(pl.B, GN) / dot(rdm, GN));
    const ax = norm(cross(GN, [0, 0, 1])), az = cross(ax, GN);
    // (the rim eats outward as far as whoever it is taking stands, to twice the worm's radius)
    let Rh = 1.24 * pl.full.R;
    if (sim.takes && sim.victimUv) {
      const rv = rayDir(sim.victimUv[0], sim.victimUv[1]);
      const Pv = mul(rv, dot(pl.B, GN) / dot(rv, GN));
      Rh = clamp(1.16 * len(sub(Pv, C)), Rh, REACH_M * 1.16 * pl.full.R);
    }
    let k = 0, trem = 0, close = 0, billow = 0;
    const teeth = 0;
    const Rbase = Rh;
    if (sim.state === 'approach' && sim.path) trem = sm(0.42, 1, (sim.t - sim.path.start) / sim.path.eta);
    else if (sim.state === 'sink') { k = clamp(el / sinkDur(pl), 0, 1); trem = 1 - 0.75 * sm(0.4, 0.9, k); }
    // (the rim that ate out to take someone slumps back in against the body as it comes through: the hole is the worm's)
    else if (sim.state === 'breach') { k = 1; trem = 0.25 * (1 - sm(0, 0.5, el / TOY.rise)); Rh = mix(Rh, 1.2 * pl.full.R, sm(0.05, 0.42, el / TOY.rise)); }
    else if (sim.state === 'heal') { const hk = clamp((sim.t - sim.healStart) / TOY.heal, 0, 1); k = 1; Rh = 1.2 * pl.full.R; close = 0.4 + 0.6 * sm(0, 0.5, hk); billow = clamp(hk / 0.9, 0, 1); }
    // (the tail has left it: its walls begin to run in)
    else if (sim.state === 'dive') { k = 1; billow = 0; Rh = 1.2 * pl.full.R; close = 0.4 * sm(0.74, 1, el / TOY.dive); }
    else { k = 1; Rh = 1.2 * pl.full.R; }
    void Rbase;
    if (reduced) { k = 1; trem = 0; close = 0; }
    const a = Rh * (0.5 + 0.5 * sm(0, 0.5, k));
    const D = pl.id < HOLE_LAYER ? 0 : (0.26 * a * sm(0, 0.42, k) + 0.86 * Rh * sm(0.36, 0.95, k)) * (1 - close);
    const z = sm(0.34, 0.85, k) * (1 - close);
    const eat = sm(0.08, 0.95, k);
    return { pl, C, ax, az, a, D, z, trem, teeth, k, Rh, eat, billow };
  }
  /** where the head goes in in the dive (worm space, on the place's plane) */
  function entryOf(pl: Place): V3 {
    if (!pl.E) pl.E = wormPose(pl.B, pl.GN, { breach: 1, dive: 0.5, rideT: 0, ride: null, side: pl.side, diveDir: pl.diveDir }).E!;
    return pl.E;
  }
  /**
   * The second hole: the one the diving head makes. It opens as the maw meets the sand (the body fills it as it runs
   * in), stands open a moment when the tail has gone, and fills as the sand heals. Same terms as holeNow.
   */
  function hole2Now() {
    const pl = sim.place;
    if (!pl || (sim.state !== 'dive' && sim.state !== 'heal')) return null;
    const d = sim.state === 'dive' ? clamp((sim.t - sim.phaseStart) / TOY.dive, 0, 1) : 1;
    const hit = WORM_SHAPE.dive.hit;
    if (d < hit - 0.012) return null;
    const hk = sim.state === 'heal' ? clamp((sim.t - sim.healStart) / TOY.heal, 0, 1) : 0;
    const R = pl.full.R;
    const open = sm(hit - 0.012, hit + 0.06, d);
    const a = 1.27 * R * (0.35 + 0.65 * open);
    const close = sm(0.02, 0.6, hk);
    const D = pl.id < HOLE_LAYER ? 0 : 0.8 * R * open * (1 - close);
    return { C: entryOf(pl), a, D, z: 0.75 * (1 - close), eat: sm(hit - 0.05, hit + 0.16, d), billow: sim.state === 'heal' ? clamp(hk / 0.9, 0, 1) : 0 };
  }
  /** the sunken surface's depth under its plane at r metres from the hole's middle (the shader's holeDepth, unragged) */
  const holeDepthAt = (h: NonNullable<ReturnType<typeof holeNow>>, r: number) => {
    const x = clamp(r / h.a, 0, 1);
    const dish = (1 - x * x) ** 2, cone = Math.pow(1 - x, 1.12) * (1 - 0.35 * x * x * x);
    return h.D * mix(dish, cone, h.z);
  };
  /**
   * Riding the sand down: where a thing that stood on the plane at worm-space point P0 is now. It keeps its bearing
   * from the hole's middle, is carried in toward it as the sand runs in, lies on the sunken surface, and at the end goes
   * under the sand pouring in at the bottom. (Outside the hole's final rim it stays where it stood.)
   */
  function rideAt(h: NonNullable<ReturnType<typeof holeNow>>, P0: V3, taken = false) {
    const rel = sub(P0, h.C);
    const q: [number, number] = [dot(rel, h.ax), dot(rel, h.az)];
    const r0 = Math.hypot(q[0], q[1]);
    const inK = taken || r0 < h.Rh ? 1 : 1 - sm(h.Rh, 1.25 * h.Rh, r0);
    // (from outside the rim it is carried further: all the way in)
    const r = r0 * (1 - Math.max(0.86, 1 - 0.14 * h.Rh / Math.max(r0, 1e-6)) * sm(0.12, 0.92, h.k) * inK);
    const f = r0 > 1e-6 ? r / r0 : 1;
    const dep = holeDepthAt(h, r) + 0.45 * h.pl.full.R * sm(0.8, 1, h.k) * inK;
    const P = sub(add(h.C, add(mul(h.ax, q[0] * f), mul(h.az, q[1] * f))), mul(h.pl.GN, dep));
    const shade = sm(0.3, 0.78, dep / (1.1 * h.Rh)) * h.z;
    return { P, dep, shade, gone: h.k >= 0.93 && inK > 0.5 };
  }
  function rideDown(clientX: number, clientY: number): Ride | null {
    const h = holeNow();
    if (!h) return null;
    const uv0 = clientToUv(clientX, clientY);
    const rd0 = rayDir(uv0[0], uv0[1]);
    const P0 = mul(rd0, dot(h.pl.B, h.pl.GN) / dot(rd0, h.pl.GN));
    const rr = rideAt(h, P0, true);
    const c = uvToClient(toUv(rr.P));
    const cc = uvToClient(toUv(h.C));
    const ex = uvToClient(toUv(add(h.C, mul(h.ax, h.a)))), ez0 = uvToClient(toUv(add(h.C, mul(h.az, h.a)))), ez1 = uvToClient(toUv(sub(h.C, mul(h.az, h.a))));
    const flat = uvToClient(toUv(add(rr.P, mul(h.pl.GN, rr.dep))));
    return { x: c[0], y: c[1], shade: rr.shade, gone: rr.gone, lip: { cx: cc[0], cy: (ez0[1] + ez1[1]) / 2, rx: Math.abs(ex[0] - cc[0]), ry: Math.abs(ez0[1] - ez1[1]) / 2 }, k: h.k, depthPx: c[1] - flat[1] };
  }

  /**
   * What of the worm stands between the camera and someone whose feet are at a client point: its spine there as points
   * on screen with the body's radius at each (client px), in runs (a run ends where the body goes under the sand or
   * behind him). Depth is sorted point by point: each point of the spine against the distance of where he stands.
   */
  function wormShape(cx?: number, cy?: number) {
    const sc = lastSc;
    if (!sc?.pose || !sc.place || sim.state === 'heal' || sim.state === 'idle' || sim.state === 'approach' || sim.state === 'ride') return null;
    const w = sc.pose;
    if (w.hM < 0.05 * w.R && !(sc.ph.dive > 0)) return null;
    const hgt = (q: V3) => dot(sub(q, w.B), w.GN);
    const r = host.getBoundingClientRect();
    const cssPerPhotoPx = r.width / (S0.fx * PHOTO.w);
    const px = (m: number, q: V3) => (m / len(q)) * PHOTO.fPx * cssPerPhotoPx;
    const cl = (q: V3) => uvToClient(toUv(q)) as [number, number];
    let dJ = Infinity, inMaw = false;
    if (cx != null && cy != null) {
      const uv = clientToUv(cx, cy), rd = rayDir(uv[0], uv[1]);
      const J = mul(rd, dot(w.B, w.GN) / dot(rd, w.GN));
      dJ = len(J);
      // (where the maw comes down: whoever stands inside its ring is inside it)
      inMaw = !!w.E && len(sub(J, w.E)) < 1.1 * w.R;
    }
    let head: { x: number; y: number; r: number; k: number; ang: number } | null = null;
    const runs: [number, number, number][][] = [];
    let run: [number, number, number][] = [];
    const end = () => { if (run.length >= 2) runs.push(run); run = []; };
    if (w.colOn) {
      const sEnd = Math.min(w.tailS, w.sArc + Math.max(len(sub(w.P1, w.B)), 0) + 0.5 * w.R);
      const step = 0.2 * w.R;
      // (the head's end: the round of its rim as it is turned to us: an ellipse about the middle of the maw)
      {
        const q0 = w.spineAt(0), rr = 1.12 * w.R * w.taperAt(0);
        if (hgt(q0) > -0.45 * rr && (len(q0) < dJ || inMaw)) {
          const c0 = cl(q0), c1 = cl(w.spineAt(step)), rp = px(rr, q0);
          head = { x: c0[0], y: c0[1], r: rp, k: Math.max(0.12, Math.abs(dot(w.Dh, norm(q0)))), ang: Math.atan2(c0[1] - c1[1], c0[0] - c1[0]) };
        }
      }
      for (let s = 0; s <= sEnd + 1e-6; s += step) {
        const q = w.spineAt(s), rr = 1.12 * w.R * w.taperAt(s);
        if (hgt(q) > -0.45 * rr && rr > 0.02 * w.R && (len(q) < dJ || (inMaw && s < 2.2 * w.R))) { const c = cl(q); run.push([c[0], c[1], px(rr, q)]); } else end();
      }
      end();
    }
    if (w.humpOn && len(w.humpTop) < dJ) runs.push([w.humpEnds[0], w.humpTop, w.humpEnds[1]].map((q, i) => { const p = i === 1 ? sub(q, mul(w.GN, w.Rt)) : q; const c = cl(p); return [c[0], c[1], px(1.25 * w.Rt, p)] as [number, number, number]; }));
    return runs.length || head ? { runs, head } : null;
  }
  /**
   * The worm's shadow and the sand in the air on someone whose feet are at a client point: shadow 0..1 (his chest
   * toward the sun against the body), dust 0..1 (the sand thrown up where the head goes in, and the boil at the foot).
   */
  function shadeOn(cx: number, cy: number) {
    const sc = lastSc;
    if (!sc?.pose || !sc.place || sim.state === 'idle' || sim.state === 'approach' || sim.state === 'ride') return null;
    const w = sc.pose, pl = sc.place;
    const uv = clientToUv(cx, cy), rd = rayDir(uv[0], uv[1]);
    const J = mul(rd, dot(w.B, w.GN) / dot(rd, w.GN));
    const C = add(J, [0, 1.0 * pl.sigma, 0]);
    let shadow = 0;
    if (w.colOn && sim.state !== 'heal' && (w.hM > 0 || sc.ph.dive > 0)) {
      const sEnd = Math.min(w.tailS, w.sArc + Math.max(len(sub(w.P1, w.B)), 0));
      for (let s = 0; s <= sEnd; s += 0.25 * w.R) {
        const q = w.spineAt(s), rr = 1.1 * w.R * w.taperAt(s);
        if (dot(sub(q, w.B), w.GN) < -0.5 * rr) continue;
        const v = sub(q, C), t = dot(v, w.L);
        if (t <= 0) continue;
        shadow = Math.max(shadow, 1 - sm(0.8 * rr, 1.3 * rr, len(sub(v, mul(w.L, t)))));
      }
    }
    let dust = 0;
    if (w.E) {
      const hit = WORM_SHAPE.dive.hit;
      const te = (sc.ph.dive - hit) * TOY.dive + (sim.state === 'heal' ? sim.t - sim.healStart : 0);
      if (te > 0) dust = (1 - sm(1.5, 3.0, len(sub(J, w.E)) / w.R)) * (0.3 + 0.7 * Math.exp(-te * 0.8)) * (1 - sm(3.5, 5.5, te));
    }
    if (sim.state === 'breach' || sim.state === 'hold') dust = Math.max(dust, 0.3 * (1 - sm(1.3, 2.6, len(sub(J, w.B)) / w.R)) * sm(-0.2 * w.R, 0.6 * w.R, w.hM));
    return { shadow, dust };
  }
  /** where the head comes down in the dive (client px of the middle of the maw as it meets the sand, and the worm's
   *  radius there); null unless it is diving */
  function diveSpot() {
    const sc = lastSc;
    if (sim.state !== 'dive' || !sim.place || !sc?.pose?.E) return null;
    const pl = sim.place, w = sc.pose;
    const r = host.getBoundingClientRect();
    const c = uvToClient(toUv(w.E!));
    const kPx = (1 / pl.distEff) * PHOTO.fPx * (r.width / (S0.fx * PHOTO.w));
    const cx = uvToClient(toUv(add(w.E!, mul(norm(cross(pl.GN, [0, 0, 1])), w.R))));
    const cz = uvToClient(toUv(add(w.E!, mul(cross(norm(cross(pl.GN, [0, 0, 1])), pl.GN), w.R))));
    void kPx;
    // (rx, ry: a ground circle of the worm's radius about the entry, as it lies on screen)
    return { x: c[0], y: c[1], r: Math.abs(cx[0] - c[0]), ry: Math.max(4, Math.abs(cz[1] - c[1])), dive: clamp((sim.t - sim.phaseStart) / TOY.dive, 0, 1), hit: WORM_SHAPE.dive.hit, layer: pl.id, left: (toUv(w.E!)[0] < toUv(w.B)[0]) };
  }
  /** the uniforms of the moment, from the toy's state (or a pinned debug state) */
  function scene() {
    let place: Place | null = sim.place;
    let ph: Phase = { breach: 0, dive: 0, rideT: 0, ride: null };
    let dustCol = 0, dustEnds = 0, drift = 0, groundK = 0, wakeK = 0, mawFill = 0;
    let showWorm = false;
    const t = sim.t;
    const under = sim.state === 'sink' || sim.state === 'approach';
    if (sim.state === 'sink' || sim.state === 'breach' || sim.state === 'hold' || sim.state === 'dive' || sim.state === 'ride' || sim.state === 'heal') {
      const el = t - sim.phaseStart;
      // (the worm is wholly under while the sand sinks; its rise begins where the rim is about to show)
      const farPl = !!place && place.id < HOLE_LAYER;
      ph.swell = farPl;
      if (sim.state === 'sink') ph.breach = farPl ? BREACH0 * sm(0.1, 1, el / TOY.sinkFar) : 0;
      else if (sim.state === 'breach') ph.breach = BREACH0 + (1 - BREACH0) * clamp(el / TOY.rise, 0, 1);
      else ph.breach = 1;
      // the head's travel, one curve from the hole's floor to its full height: it is under the floor while the sand
      // goes down, shows in the funnel's dark late in the sinking (its maw is what the sand is falling into), and
      // keeps coming, faster, through the rim
      {
        const R = WORM_SHAPE.R, Ltot = WORM_SHAPE.colLen + WORM_SHAPE.arcR * WORM_SHAPE.tilt * Math.PI / 180 + WORM_SHAPE.headLen;
        if (sim.state === 'sink') { const k = clamp(el / sinkDur(place), 0, 1); ph.head = k < HEAD_FROM ? -1.3 * R : (-1.2 + 0.8 * ((k - HEAD_FROM) / (1 - HEAD_FROM)) ** 2) * R; }
        else if (sim.state === 'breach') { const x = clamp(el / TOY.rise, 0, 1); ph.head = -0.4 * R + (Ltot + 0.4 * R) * (x < 0.35 ? 0.62 * x / 0.35 * (0.6 + 0.4 * x / 0.35) : 0.62 + 0.38 * sm(0.35, 1, x)); }
        else ph.head = Ltot;
        // (the sand lying in its maw: it drains as the head comes up under the funnel, so the teeth are there to be seen
        // in the hole's dark before anything of it is above the sand)
        if (farPl) mawFill = 1 - sm(0.4, 0.68, ph.breach);
        else if (sim.state === 'sink') mawFill = 1 - 0.85 * sm(HEAD_FROM, 0.97, clamp(el / sinkDur(place), 0, 1));
        else if (sim.state === 'breach') mawFill = 0.15 * (1 - sm(0, 0.2, el / TOY.rise));
      }
      if (sim.state === 'dive') ph.dive = clamp(el / TOY.dive, 0, 1);
      if (sim.state === 'ride' || sim.state === 'heal') ph.dive = 1;
      if (sim.state === 'ride' && place) { const rt = el - TOY.rideGap; if (rt > 0) { ph.ride = place.ride; ph.rideT = rt; wakeK = 1; } }
      // (after a ride its wake hangs where it went, drifting and thinning)
      if (sim.state === 'heal' && place && sim.t - sim.rideEnd < TOY.wakeHeal) { ph.ride = place.ride; ph.rideT = place.ride.dur + (t - sim.rideEnd); wakeK = 1 - sm(0, TOY.wakeHeal, t - sim.rideEnd); }
      const hk = Number.isFinite(sim.healStart) && (sim.state === 'ride' || sim.state === 'heal') ? clamp((t - sim.healStart) / TOY.heal, 0, 1) : 0;
      dustCol = 1 - sm(0, 1, hk);
      drift = (sim.state === 'ride' || sim.state === 'heal') ? (t - sim.healStart) * 9 : 0;
      if (sim.state === 'dive') drift = sm(0.5, 1, ph.dive) * 4;
      groundK = 1 - sm(0.03, 0.62, hk);
      dustEnds = ph.ride ? 1 : dustCol;
      // (while the sand sinks the worm is wholly under: none of its dust yet)
      if (under && !farPl) dustCol = dustEnds = 0;
      showWorm = true;
    }
    // (the tremble before the sand sinks: the place is the thumper's, the worm wholly under)
    if (sim.state === 'approach' && sim.path && (t - sim.path.start) / sim.path.eta > 0.42) {
      place = activeThumper()?.place ?? null;
      showWorm = !!place;
    }
    // reduced motion: one still breach frame that fades
    let fade = 1;
    if (reduced && sim.reducedFlash >= 0 && place) {
      const k = (performance.now() - sim.reducedFlash) / 1000;
      fade = 1 - sm(1.2, 2.6, k);
      if (fade <= 0) { sim.reducedFlash = -1; sim.place = null; place = null; }
      ph = { breach: 1, dive: 0, rideT: 0, ride: null };
      dustCol = dustEnds = groundK = 1;
      showWorm = !!place;
    }
    if (!showWorm) place = null;
    const pose = place ? wormPose(place.B, place.GN, { ...ph, side: place.side, diveDir: place.diveDir }) : null;
    return { place, pose, ph, dustCol, dustEnds, drift, groundK, fade, wakeK, mawFill };
  }

  /** a pinned debug state: the toy is set up as it would be at that point */
  function pinState() {
    if (dbg.ridge) {
      // the swell alone, at full height, heading the given way (degrees: 0 to screen right, 90 away from us), as it is
      // <sec> seconds after passing (u, v), having travelled at a steady speed with its furrow behind it
      const start = groundFromUv([dbg.ridge[0], dbg.ridge[1]]).G;
      const a = (dbg.ridge[2] * Math.PI) / 180;
      sim.hd = [Math.cos(a), 0, Math.sin(a)];
      const scr = placeOnScreen(start);
      const speed = SWELL.pinSpeed * swellShape(scr).w * scr.z / PHOTO.fPx;    // m/s
      const sec = dbg.ridge[3];
      const at = (ago: number): V3 => add(start, mul(sim.hd, speed * (sec - ago)));
      sim.rp = at(0);
      sim.amp = 1;
      synthTrail(at);
      return;
    }
    if (!dbg.pin) return;
    const at = dbg.at ?? TOY.home;
    const { g, G } = groundFromUv(at);
    const p = dbg.pin.p;
    sim.clicked = true;
    // the approach comes from the near right of the foreground (or the near left, for a thumper there)
    const fromUv: [number, number] = g.u > 0.55 && g.v > 0.6 ? [0.2, 0.85] : [0.82, 0.86];
    sim.rp = groundFromUv(fromUv).G;
    sim.hd = norm([G[0] - sim.rp[0], 0, G[2] - sim.rp[2]]);
    const info = plantUv([g.u, g.v])!;
    const th = activeThumper()!;
    th.plantedAt = -10;
    void info;
    const P = sim.path!;
    // (the swell's path from p0 by way of c to the thumper, s 0..1 over its time; and the furrow it has left on the way)
    const bez = (s: number): V3 => { const q = 1 - s; return add(add(mul(P.p0, q * q), mul(P.c, 2 * s * q)), mul(P.p1, s * s)); };
    const furrow = (now: number) => synthTrail((ago) => { const tt = now - ago; return tt < P.start ? null : bez((tt - P.start) / P.eta); }, (ago) => { const s = (now - ago - P.start) / P.eta; return s < 0.92 ? 1 : 1 - (s - 0.92) / 0.08; });
    if (dbg.pin.state === 'approach') { step(0); sim.t = P.start + P.eta * Math.min(p, 0.999) - 1e-3; step(1e-3); sim.amp = 1; furrow(sim.t); return; }
    sim.place = th.place; sim.path = null;
    const go = (s: StateName, el: number) => { sim.state = s; sim.phaseStart = sim.t - el; };
    if (dbg.pin.state === 'breach') { go('breach', p * TOY.rise); furrow(P.start + P.eta + p * TOY.rise); }
    else if (dbg.pin.state === 'hold') go('hold', p * TOY.hold);
    else if (dbg.pin.state === 'dive') go('dive', p * TOY.dive);
    else if (dbg.pin.state === 'ride') { th.place!.ride = makeRide(th.place!, viewFx(), viewFy(), avoidNow()); sim.healStart = sim.t - TOY.rideGap - p * th.place!.ride.dur; go('ride', TOY.rideGap + p * th.place!.ride.dur); }
    else if (dbg.pin.state === 'heal') { sim.healStart = sim.t - p * TOY.heal; go('heal', p * TOY.heal); }
    else if (dbg.pin.state === 'wake') { th.place!.ride = makeRide(th.place!, viewFx(), viewFy(), avoidNow()); sim.healStart = sim.t - 20; sim.rideEnd = sim.t - p * TOY.wakeHeal; go('heal', p * TOY.wakeHeal); }
    sim.amp = 0;
  }

  function stateNow(): DunesState {
    const sc = scene();
    const th = activeThumper();
    ridgeVisible();
    const ruv: [number, number] = [ridgeScr.u, ridgeScr.v];
    const el = sim.t - sim.phaseStart;
    return {
      busy: !accepts(), seq: busy() ? sim.t - sim.plantT : 0,
      state: sim.state,
      thumper: th ? { ...th.info } : null,
      etaLeft: sim.path ? Math.max(0, sim.path.start + sim.path.eta - sim.t) : 0,
      queued: false,
      breach: sc.ph.breach, dive: sc.ph.dive, ride: sim.state === 'ride' && sc.place?.ride ? clamp((el - TOY.rideGap) / sc.place.ride.dur, 0, 1) : 0,
      heal: Number.isFinite(sim.healStart) && sim.state === 'heal' ? clamp((sim.t - sim.healStart) / TOY.heal, 0, 1) : 0,
      ridge: { u: ruv[0], v: ruv[1], amp: sim.amp, visible: ridgeVisible() > 0.5, halfWidthM: swellShape(ridgeScr).w * ridgeScr.z / PHOTO.fPx, distM: len(sim.rp) },
      heightFrac: sc.place ? sc.place.frac / viewFy() : 0,
      breaches: sim.breaches,
    };
  }
  /** whether the swell's head is on ground that can be seen (not behind a nearer crest), 0..1 */
  let ridgeScr = placeOnScreen(sim.rp);
  let ridgeScrT = -1;
  /** the swell's size on screen where it is: half width (full-size px), its squash (a ground circle's height over its
   * width on screen: never a sliver, and inside its dune's band), and the depth its footprint spans (m) */
  function swellShape(scr: { z: number; band: number; dzdv: number }) {
    const ft = scr.z / 0.3048;
    const near = sm(Math.log(homeFt || 2000), Math.log(SWELL.nearFt), Math.log(Math.max(ft, 1)));
    // (on a narrow band, the far-left dune's, it is narrower, so that it and its furrow's banks sit inside the band)
    const w = Math.min(0.5 * mix(SWELL.share[0], SWELL.share[1], near) * S0.fx * (dbg.zoom ? dbg.zoom[2] : 1) * PHOTO.w, scr.band * PHOTO.h);
    const sq = clamp(0.4 * scr.band * PHOTO.h / w, 0.3, 0.45);
    return { w, sq, span: 0.04 * scr.z + scr.dzdv * w * sq * 3.0 };
  }
  function ridgeVisible() {
    if (ridgeScrT !== sim.t) { ridgeScr = placeOnScreen(sim.rp); ridgeScrT = sim.t; }
    return ridgeScr.vis;
  }

  // ======================= drawing =======================
  const f3 = (n: string, v: V3) => gl!.uniform3f(u(n), v[0], v[1], v[2]);
  function uniforms(s: ReturnType<typeof size>, t: number, w: number, h: number, sc: ReturnType<typeof scene>) {
    gl!.uniform1i(u('uPhoto'), 0);
    gl!.uniform1i(u('uMap'), 1);
    gl!.uniform1i(u('uCrest'), 2);
    gl!.uniform1i(u('uDist'), 5);
    gl!.uniform2f(u('uRes'), w, h);
    gl!.uniform2f(u('uShown'), s.fx, s.fy);
    gl!.uniform2f(u('uCen'), dbg.zoom ? dbg.zoom[0] : 0.5, dbg.zoom ? dbg.zoom[1] : 0.5);
    gl!.uniform1f(u('uTexPerPx'), (photoW * s.fx) / s.cw);
    gl!.uniform1f(u('uT'), t);
    gl!.uniform3f(u('uWind'), WIND.mph, WIND.gustMph, 0);
    gl!.uniform2f(u('uMapFt'), MAP_FT[0], MAP_FT[1]);
    gl!.uniform1f(u('uVeilOn'), dbg.veil ? 1 : 0);
    gl!.uniform1f(u('uBodyOn'), dbg.body ? 1 : 0);
    gl!.uniform1f(u('uDustOn'), dbg.dust ? 1 : 0);
    gl!.uniform1f(u('uMatte'), dbg.matte);
    for (let i = 0; i < 5; i++) gl!.uniform3fv(u(`uLayerN[${i}]`), LAYER_N[i]);
    const wf = sc.pose, pl = sc.place;
    gl!.uniform1f(u('uWormOn'), wf && dbg.worm ? 1 : 0);
    if (wf && pl) {
      f3('uB', wf.B); f3('uP0', wf.P0); f3('uP1', wf.P1); f3('uCb', wf.Cb); f3('uP2', wf.P2); f3('uM', wf.M);
      f3('uDc', wf.Dc); f3('uNb', wf.Nb); f3('uBn', wf.Bn); f3('uDh', wf.Dh);
      gl!.uniform4f(u('uSpine'), wf.Rb, wf.tilt, wf.headLen, wf.colLen);
      f3('uHC', wf.HC); f3('uHx', wf.Hx); f3('uHy', wf.Hy);
      gl!.uniform4f(u('uHump'), wf.Rh, wf.Rt, wf.ka, wf.flow);
      gl!.uniform1f(u('uFlowS'), wf.flowS);
      gl!.uniform2f(u('uParts'), wf.colOn, wf.humpOn);
      f3('uGN', wf.GN); f3('uL', wf.L);
      gl!.uniform1f(u('uR'), wf.R);
      gl!.uniform1f(u('uWormLayer'), pl.id);
      gl!.uniform1f(u('uHaze'), sm(60, 500, pl.ft * 0.3048));
      gl!.uniform1f(u('uBreach'), sc.ph.breach);
      gl!.uniform1f(u('uDive'), sc.ph.dive);
      gl!.uniform4fv(u('uBound'), wf.bound);
      gl!.uniform4fv(u('uBoundH'), wf.boundH);
      gl!.uniform4f(u('uMound'), wf.mound[0], wf.mound[1], wf.mound[2], wf.mound[3] * sc.groundK);
      gl!.uniform1f(u('uRimH'), wf.rimH * sc.groundK);
      f3('uHumpE0', wf.humpEnds[0]); f3('uHumpE1', wf.humpEnds[1]); f3('uHumpTop', wf.humpTop);
      f3('uDustM', pl.full.M);
      gl!.uniform4f(u('uDustK'), sc.dustCol, sc.dustEnds, sc.drift, sc.fade);
      rideUniforms(wf, sc);
      gl!.uniform4fv(u('uBox'), wormBox(sc));
      {
        // the body's own box on screen (its bounding spheres, a little over)
        let u0 = 1e9, v0 = 1e9, u1 = -1e9, v1 = -1e9;
        for (const b of [wf.bound, wf.boundH]) {
          if (b[3] <= 0) continue;
          const c = toUv([b[0], b[1], b[2]]), ru = (b[3] / b[2]) * PHOTO.fPx / PHOTO.w * 1.15, rv = (b[3] / b[2]) * PHOTO.fPx / PHOTO.h * 1.15;
          u0 = Math.min(u0, c[0] - ru); u1 = Math.max(u1, c[0] + ru); v0 = Math.min(v0, c[1] - rv); v1 = Math.max(v1, c[1] + rv);
        }
        gl!.uniform4f(u('uCore'), u0, v0, u1, v1);
      }
      gl!.uniform4fv(u('uLips[0]'), lipsOf(wf, pl, sc.ph.breach));
      gl!.uniform4fv(u('uMound2'), [wf.mound2[0], wf.mound2[1], wf.mound2[2], wf.mound2[3] * sc.groundK]);
      gl!.uniform1f(u('uTail'), wf.tailS);
      gl!.uniform1f(u('uMawFill'), sc.mawFill);
      {
        // the dive's entry: seconds since the maw met the sand; how hard sand is still thrown (it dies as the tail
        // goes in); how a ground circle there lies on screen (its height over its width)
        const d = sc.ph.dive, hit = WORM_SHAPE.dive.hit;
        const hk = sim.state === 'heal' && Number.isFinite(sim.healStart) ? clamp((sim.t - sim.healStart) / TOY.heal, 0, 1) : 0;
        let sq = 0.4;
        { const E0 = wf.E ?? wf.B; const c0 = toUv(E0), cx = toUv(add(E0, mul(norm(cross(wf.GN, [0, 0, 1])), wf.R))), cz = toUv(add(E0, mul(cross(norm(cross(wf.GN, [0, 0, 1])), wf.GN), wf.R))); sq = clamp(Math.abs(cz[1] - c0[1]) * PHOTO.h / Math.max(1e-6, Math.abs(cx[0] - c0[0]) * PHOTO.w), 0.15, 0.8); }
        gl!.uniform4f(u('uEntry'), wf.E && sim.state !== 'ride' ? (d - hit) * TOY.dive + (sim.state === 'heal' ? sim.t - sim.healStart : 0) : -9, (1 - 0.5 * sm(0.9, 1, d)) * (1 - sm(0, 0.35, hk)), sq, 0);
      }
      const h = holeNow();
      if (h && h.pl === pl) {
        f3('uHoleC[0]', h.C);
        gl!.uniform4f(u('uHole[0]'), h.a, h.D, h.z, h.trem);
        // (.x: how much of the hole the body fills: the gap left between them lies in its shade)
        gl!.uniform4f(u('uHoleK[0]'), sm(-0.1 * wf.R, 0.5 * wf.R, wf.hM) * (wf.tailS > 1e5 ? 1 : sm(0, 2 * wf.R, wf.tailS - wf.sArc)), h.billow, h.eat, pl.sigma);
      } else gl!.uniform4f(u('uHole[0]'), 0, 0, 0, 0);
      const h2 = hole2Now();
      if (h2) {
        f3('uHoleC[1]', h2.C);
        gl!.uniform4f(u('uHole[1]'), h2.a, h2.D, h2.z, 0);
        gl!.uniform4f(u('uHoleK[1]'), sim.state === 'dive' ? 1 - sm(0.9, 1, sc.ph.dive) : 0, h2.billow, h2.eat, pl.sigma);
      } else gl!.uniform4f(u('uHole[1]'), 0, 0, 0, 0);
      {
        // (?farhole=1: a trial, off unless asked for) on the far dunes and the mid ridge, a hole as it reads from here: it
        // opens under the thumper through the wait and the head comes up through it; another where the head goes in
        let k0 = 0, k1 = 0;
        if (farHole && pl.id < HOLE_LAYER && !reduced) {
          const el = sim.t - sim.phaseStart, hk = sim.state === 'heal' ? clamp((sim.t - sim.healStart) / TOY.heal, 0, 1) : 0, hit = WORM_SHAPE.dive.hit;
          if (sim.state === 'sink') k0 = sm(0.05, 0.7, el / TOY.sinkFar);
          else if (sim.state === 'breach') k0 = 1 - sm(0.0, 0.35, el / TOY.rise);
          else if (sim.state === 'dive') k1 = sm(hit - 0.012, hit + 0.06, sc.ph.dive);
          else if (sim.state === 'heal') k1 = 1 - sm(0.0, 0.25, hk);
        }
        const pxOf = (p: V3) => { const q = toUv(p); return [q[0] * PHOTO.w, q[1] * PHOTO.h]; };
        const aPx = 1.05 * (wf.R / len(wf.B)) * PHOTO.fPx;
        const c0 = [sim.mark[0] * PHOTO.w, sim.mark[1] * PHOTO.h], c1 = pxOf(wf.E ?? wf.B);
        gl!.uniform4f(u('uFarHole[0]'), c0[0], c0[1], aPx, k0);
        gl!.uniform4f(u('uFarHole[1]'), c1[0], c1[1], aPx, k1);
      }
    } else { gl!.uniform4f(u('uHole[0]'), 0, 0, 0, 0); gl!.uniform4f(u('uHole[1]'), 0, 0, 0, 0); gl!.uniform4f(u('uFarHole[0]'), 0, 0, 0, 0); gl!.uniform4f(u('uFarHole[1]'), 0, 0, 0, 0); }
    // the swell, and the furrow behind it
    const rv = ridgeVisible();
    {
      const z = ridgeScr.z;
      const sh = swellShape(ridgeScr);
      const amp = dbg.worm && rv > 0 ? sim.amp * rv : 0;
      gl!.uniform4f(u('uRidge'), ridgeScr.u * PHOTO.w, ridgeScr.v * PHOTO.h, amp, sh.w);
      const hz = Math.hypot(sim.hd[0], sim.hd[2]) || 1;
      gl!.uniform4f(u('uRidgeDir'), sim.hd[0] / hz, sim.hd[2] / hz, SWELL.lift * sh.w, rv);
      gl!.uniform4f(u('uRidgeZ'), z, sh.span, sh.sq, ridgeScr.id);
      trailUniforms(amp, sh);
    }
    markUniforms();
    // the thumpers: up to two stakes (the newest, and one sinking away), the rings of the newest
    const ths = sim.thumpers.slice(-2);
    const hole = holeNow();
    for (let i = 0; i < 2; i++) {
      const th = ths[i];
      if (!th || !dbg.worm) { gl!.uniform4f(u(`uStake[${i}]`), 0, 0, 1, 0); gl!.uniform4f(u(`uStakeP[${i}]`), 0, 0, 0, 0); continue; }
      // knee-high on the figure standing there (whose height is held between 70 and 150 px at a 2000 px window)
      const r = host.getBoundingClientRect();
      const K = r.width / 2000;
      const g0 = spot({ u: th.info.u, v: th.info.v, id: th.info.layer, ft: th.info.distanceFt });
      const hCss = clamp(TOY.thumper.ofFigure * clamp(6 * g0.pxPerFt, 70 * K, 150 * K), TOY.thumper.px[0] * K, TOY.thumper.px[1] * K);
      const hPx = hCss / (r.width / (S0.fx * PHOTO.w));
      let vis = sm(0, 0.2, t - th.plantedAt);
      // it rides the sinking sand down and in, into the dark (real metres: the worm-space point on its own ray)
      let G = th.G0, shade = 0;
      if (hole && th.place === hole.pl && sim.state !== 'approach' && hole.pl.id < HOLE_LAYER) {
        if (sim.state !== 'sink') vis = 0; else vis *= 1 - (farHole ? sm(0.12, 0.4, hole.k) : sm(0.7, 0.95, hole.k));
      } else if (hole && th.place === hole.pl && sim.state !== 'approach') {
        const rd0 = norm(th.G0);
        const rr = rideAt(hole, mul(rd0, dot(hole.pl.B, hole.pl.GN) / dot(rd0, hole.pl.GN)), true);
        G = mul(rr.P, 1 / hole.pl.sigma);
        shade = rr.shade;
        if (rr.gone || sim.state !== 'sink') vis = 0;
      }
      th.G = G;
      if (th.gone != null) vis *= 1 - sm(0, 0.5, t - th.gone);
      if (th.decoy) vis *= DECOY.alpha;
      gl!.uniform4f(u(`uStake[${i}]`), G[0], G[1], G[2], shade);
      gl!.uniform4f(u(`uStakeP[${i}]`), hPx * len(G) / PHOTO.fPx, vis, th.info.layer, t - th.plantedAt);
    }
    const th = activeThumper();
    const thumping = th && th.gone == null && (th.decoy ? sim.state === 'idle' : sim.state === 'approach' || (sim.state === 'sink' && sim.t - sim.phaseStart < 0.35 * sinkDur(sim.place)));
    if (th && thumping && dbg.worm) {
      const z = len(th.G);
      const pxPerM = PHOTO.fPx / z;
      const Rpx = ridgeW(z) * pxPerM;          // the rings reach about two swell-widths in a thump
      const sc = placeOnScreen(th.G);
      const squash = clamp(0.4 * sc.band * PHOTO.h / Rpx, 0.14, mix(0.42, 0.36, sm(30, 300, z)));
      gl!.uniform4f(u('uRing'), th.info.u * PHOTO.w, th.info.v * PHOTO.h, (t - th.plantedAt) % TOY.thumpEvery, Math.min(1, (t - th.plantedAt) / 0.3) * (th.decoy ? DECOY.ring : 1));
      gl!.uniform4f(u('uRingW'), 2.4 * Rpx / TOY.thumpEvery, 0.32 * Rpx, 0.022 * Rpx, t - th.plantedAt);
      // (the gate spans the rings' whole reach on screen, so it never cuts one along a line)
      gl!.uniform4f(u('uRingZ'), z, 0.04 * z + sc.dzdv * 4.0 * Rpx * squash * 1.4, squash, th.info.layer);
    } else gl!.uniform4f(u('uRing'), 0, 0, 0, 0);
  }
  /** the riding back: its spine, the bow wave ahead of it, and the wake behind (in the dust's frame: metres on a plane through the base facing us) */
  const wakeBuf = new Float32Array(8 * 4), spZero = new Float32Array(7 * 4);
  function rideUniforms(wf: Pose, sc: ReturnType<typeof scene>) {
    gl!.uniform4fv(u('uSp[0]'), wf.sp ?? spZero);
    const ax = norm(cross(wf.GN, [0, 0, 1])), az = cross(ax, wf.GN);
    const bow = wf.sp ? wf.bow : [0, 0, 0, 0];
    const rel = sub([bow[0], bow[1], bow[2]], [wf.mound[0], wf.mound[1], wf.mound[2]]);
    gl!.uniform4f(u('uBow'), dot(rel, ax), dot(rel, az), bow[3], 1.25 * wf.Rt);
    gl!.uniform4f(u('uRideK'), wf.frontUp, wf.tailUp, sc.wakeK, wf.sp ? 1 : 0);
    let n = 0;
    if (wf.wake && sc.wakeK > 0) {
      const proj = (p: V3): [number, number] => { const q = toUv(p); return [q[0] * PHOTO.w, q[1] * PHOTO.h]; };
      const Pb = proj(wf.B), mpp = len(wf.B) / PHOTO.fPx;
      const wind = WIND.mph / 18;
      for (const k of wf.wake) {
        if (k.age < 0 || n >= 8) break;
        const q = proj(k.p);
        const a = k.age;
        // (it hangs, rising and spreading, and drifts downwind: to the left)
        const x = (q[0] - Pb[0]) * mpp - 0.42 * wf.Rt * a * wind, y = (Pb[1] - q[1]) * mpp + 0.14 * wf.Rt * Math.sqrt(a);
        const str = Math.exp(-a / 2.6) * sc.wakeK * sm(0, 0.6, a + 0.3);
        wakeBuf.set([x, y, wf.Rt * (0.5 + 0.22 * a), str], n * 4);
        n++;
      }
    }
    gl!.uniform1i(u('uWakeN'), n);
    if (n) gl!.uniform4fv(u('uWake[0]'), wakeBuf);
  }
  /**
   * The furrow: where the swell's head has been in the last two seconds (newest first), a point each time it has moved
   * a third of its half width, at most 23. Each point keeps its place on screen, size and amplitude as it was.
   */
  type TrailPt = { x: number; y: number; w: number; sq: number; z: number; span: number; t: number; amp: number; vis: number; id: number };
  let trail: TrailPt[] = [];
  function trailPoint(p: V3, t: number, amp: number): TrailPt {
    const scr = placeOnScreen(p);
    const sh = swellShape(scr);
    return { x: scr.u * PHOTO.w, y: scr.v * PHOTO.h, w: sh.w, sq: sh.sq, z: scr.z, span: sh.span, t, amp, vis: scr.vis, id: scr.id };
  }
  function recordTrail() {
    while (trail.length && sim.t - trail[trail.length - 1].t > SWELL.relax) trail.pop();
    if (sim.amp < 0.03) return;
    ridgeVisible();
    const last = trail[0];
    const sh = swellShape(ridgeScr);
    const x = ridgeScr.u * PHOTO.w, y = ridgeScr.v * PHOTO.h;
    if (last && (Math.hypot(x - last.x, (y - last.y) / sh.sq) < 0.33 * sh.w || sim.t - last.t < 0.06)) return;
    trail.unshift({ x, y, w: sh.w, sq: sh.sq, z: ridgeScr.z, span: sh.span, t: sim.t, amp: sim.amp, vis: ridgeScr.vis, id: ridgeScr.id });
    if (trail.length > 23) trail.length = 23;
  }
  /** a furrow as it would be had the swell been travelling for two seconds: at(a) is where it was a seconds ago */
  function synthTrail(at: (a: number) => V3 | null, amp: (a: number) => number = () => 1) {
    trail = [];
    for (let a = 0.1; a <= SWELL.relax + 1e-6 && trail.length < 23; a += 0.1) {
      const p = at(a);
      if (!p) break;
      trail.push(trailPoint(p, sim.t - a, amp(a)));
    }
  }
  const trailBuf = new Float32Array(24 * 4), trailKBuf = new Float32Array(24 * 4);
  const ridgeBox = new Float32Array(4);
  function trailUniforms(amp: number, sh: { w: number; sq: number; span: number }) {
    const head: TrailPt = { x: ridgeScr.u * PHOTO.w, y: ridgeScr.v * PHOTO.h, w: sh.w, sq: sh.sq, z: ridgeScr.z, span: sh.span, t: sim.t, amp, vis: 1, id: ridgeScr.id };
    const pts = dbg.worm ? [head, ...trail] : [];
    const n = Math.min(24, pts.length);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    let live = amp > 0.002;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1];
      const age = sim.t - p.t;
      // (a point joins the next older one only on the same ground: a jump across a crest is no furrow)
      const joined = !!q && i + 1 < n && p.id === q.id && Math.abs(p.z - q.z) < 0.3 * Math.max(p.z, q.z) && Math.hypot(p.x - q.x, (p.y - q.y) / p.sq) < 8 * p.w;
      // (the oldest points kept taper the furrow's end; a point out of sight has none, so the furrow fades toward it)
      const taper = Math.min(1, (n - 1 - i) / 2) * sm(0.3, 0.8, p.vis);
      const a = i === 0 ? Math.max(amp, 1e-4) : Math.max(p.amp * taper, 1e-4);
      trailBuf.set([p.x, p.y, p.w, p.sq], i * 4);
      trailKBuf.set([age, joined ? a : -1, p.id, p.span], i * 4);
      const alive = i === 0 ? amp > 0.002 : age < SWELL.relax && p.amp > 0.01;
      if (!alive && !(i === 0 && joined)) continue;
      live = true;
      // (room for the head's dust, streaming downwind to the left)
      const left = i === 0 ? 7 * p.w : 2.6 * p.w;
      x0 = Math.min(x0, p.x - left); x1 = Math.max(x1, p.x + 2.6 * p.w);
      y0 = Math.min(y0, p.y - 2.6 * p.w * p.sq - (SWELL.lift + 0.9) * p.w); y1 = Math.max(y1, p.y + 2.6 * p.w * p.sq + 0.5 * p.w);
    }
    if (!live) { x0 = y0 = 0; x1 = y1 = -1; }
    ridgeBox.set([x0, y0, x1, y1]);
    gl!.uniform4fv(u('uTrail[0]'), trailBuf);
    gl!.uniform4fv(u('uTrailK[0]'), trailKBuf);
    gl!.uniform1i(u('uTrailN'), n);
    gl!.uniform4fv(u('uRidgeBox'), ridgeBox);
  }
  /**
   * Where sand pours from, in the dust's frame (metres on a plane through the base facing us, y up): 18 points round
   * the maw's rim, 6 off the plate edges down the column's two sides, 5 off the back's top; with how much each pours
   * and how far its fall shows (x the head's height).
   */
  const lipBuf = new Float32Array(29 * 4);
  function lipsOf(wf: Pose, pl: Place, breach: number) {
    const proj = (p: V3): [number, number] => { const q = toUv(p); return [q[0] * PHOTO.w, q[1] * PHOTO.h]; };
    const Pb = proj(wf.B);
    const mpp = len(wf.B) / PHOTO.fPx;
    const uy = cross(wf.Dh, wf.Bn);
    const R = wf.R;
    const heightOf = (p: V3) => dot(sub(p, wf.B), wf.GN);
    for (let i = 0; i < 29; i++) {
      let lp: V3, lip = 0.8, fall = 1.6;
      if (i < 18) {
        const a = (i / 18) * 2 * Math.PI;
        const dir = add(mul(wf.Bn, Math.cos(a)), mul(uy, Math.sin(a)));
        lp = add(wf.M, mul(dir, R * 1.02));
        lip = sm(0.35, -0.2, dir[1]) * wf.colOn;
      } else if (i < 24) {
        lp = add(sub(wf.P1, mul(wf.Dc, 2 + 4.5 * Math.floor((i - 18) / 2))), mul(wf.Bn, R * (i % 2 === 0 ? 1 : -1)));
        lip *= wf.colOn;
      } else {
        if (wf.lipPts) { lp = wf.lipPts[i - 24]; lip = 0.75 * wf.rideUp; fall = 0.2; }
        else {
          const a = (i - 24 - 2) * 0.32;
          lp = add(wf.HC, mul(add(mul(wf.Hx, Math.sin(a) * wf.ka), mul(wf.Hy, Math.cos(a))), wf.Rh + wf.Rt * 0.9));
          // (nothing pours off the low arc of the back beside the column: its thin falls read as a pale patch lying on it)
          lip = 0;
          fall = 0.3;
        }
      }
      lip *= sm(0, 0.5 * R, heightOf(lp));
      const q = proj(lp);
      lipBuf.set([(q[0] - Pb[0]) * mpp, (Pb[1] - q[1]) * mpp, lip, fall], i * 4);
    }
    void pl;
    let lx0 = 1e9, lx1 = -1e9, ly1 = -1e9;
    for (let i = 0; i < 29; i++) if (lipBuf[i * 4 + 2] > 0) { lx0 = Math.min(lx0, lipBuf[i * 4]); lx1 = Math.max(lx1, lipBuf[i * 4]); ly1 = Math.max(ly1, lipBuf[i * 4 + 1]); }
    gl!.uniform3f(u('uLipBox'), lx0, lx1, ly1);
    return lipBuf;
  }
  /** the swell's half width at a real distance z (m): the worm's girth, and never under a share of the frame across */
  function ridgeW(z: number) { return Math.max(RIDGE.girth * realR(z), RIDGE.minShare * PHOTO.w * z / PHOTO.fPx); }
  /** the worm's real radius at a real distance z (m): one animal, shown between 20 and 34 percent of the viewport */
  const refPlace = { k: 0 };
  function realR(z: number) {
    if (!refPlace.k) { const p = makePlace(TOY.home, viewFy()); refPlace.k = p.distEff * sizeAt(p.ft); }
    const ft = z / 0.3048;
    const distEff = refPlace.k / sizeAt(ft);
    return WORM_SHAPE.R * z / distEff;
  }
  function wormBox(sc: ReturnType<typeof scene>): [number, number, number, number] {
    const wf = sc.pose!, pl = sc.place!;
    const R = wf.R;
    // (riding: the back, its wake, and the breach's own dust while that still hangs)
    const riding = !!wf.sp;
    const pts = riding && sc.dustCol < 0.02 ? [...wf.pts] : [...wf.pts, pl.full.M, add(pl.full.M, [0, 2.2 * R, 0]), pl.full.B];
    if (riding) { pts.push(add(wf.humpEnds[0], mul(wf.riderT, 2.5 * wf.Rt)), wf.humpEnds[1]); if (wf.wake) for (const k of wf.wake) if (k.age >= 0) pts.push(add(k.p, [-(0.42 * k.age + 1.2) * wf.Rt, (0.6 + 0.5 * k.age) * wf.Rt, 0]), add(k.p, [0, -0.8 * wf.Rt, 0])); }
    const uvs = pts.map(toUv);
    const mppU = pl.distEff / PHOTO.fPx;
    const pu = (m: number) => m / mppU / PHOTO.w, pv = (m: number) => m / mppU / PHOTO.h;
    // (healing: nothing of the body is above the sand. The two holes filling, their billows going off downwind, what is
    // left of the breach's dust low over them: a box round those, not round where the worm stood)
    if (sim.state === 'heal' && !riding) {
      const hp = [pl.full.B, ...(wf.E ? [wf.E] : [])].map(toUv);
      const up = sc.dustCol > 0.25 ? 4.2 : 2.9;
      return [
        Math.min(...hp.map((q) => q[0])) - pu(5.6 * R), Math.min(...hp.map((q) => q[1])) - pv(up * R),
        Math.max(...hp.map((q) => q[0])) + pu(1.9 * R), Math.max(...hp.map((q) => q[1])) + pv(1.7 * R),
      ];
    }
    if (riding && sc.dustCol < 0.02) return [
      Math.min(...uvs.map((q) => q[0])) - pu(2.2 * R), Math.min(...uvs.map((q) => q[1])) - pv(1.0 * R),
      Math.max(...uvs.map((q) => q[0])) + pu(2.0 * R), Math.max(...uvs.map((q) => q[1])) + pv(2.4 * R),
    ];
    return [
      // (in the dive the arch reaches out downwind itself: what blows off the breach passes over it)
      Math.min(...uvs.map((q) => q[0])) - pu(mix(3.7, 2.5, sm(0.2, 0.4, sc.ph.dive)) * R + sc.drift), Math.min(...uvs.map((q) => q[1])) - pv(1.2 * R),
      // (down and to the left, the shadow falls toward us)
      Math.max(...uvs.map((q) => q[0])) + pu(1.6 * R), Math.max(...uvs.map((q) => q[1])) + pv(2.6 * R),
    ];
  }

  // ======================= hooks for figures standing on the scene =======================
  function spot(g: { u: number; v: number; id: number; ft: number }): GroundSpot {
    const c = uvToClient([g.u, g.v]);
    const r = host.getBoundingClientRect();
    const cssPerPhotoPx = r.width / (S0.fx * PHOTO.w);
    const z = g.ft * 0.3048 * rayDir(g.u, g.v)[2];
    return { x: c[0], y: c[1], pxPerFt: (PHOTO.fPx / Math.max(z, 0.1)) * cssPerPhotoPx * 0.3048, layer: g.id, ft: g.ft, u: g.u, v: g.v };
  }
  function project(pu: number, pv: number): GroundSpot { return spot(groundPoint(pu, pv)); }
  function groundAtClient(x: number, y: number): GroundSpot { const uv = clientToUv(x, y); return spot(groundPoint(uv[0], uv[1])); }
  function occludes(pu: number, pv: number, x: number, y: number) {
    const uv = clientToUv(x, y);
    return groundAt(uv[0], uv[1]).id > groundPoint(pu, pv).id;
  }
  function hideBelow(pu: number, pv: number, x: number) {
    const id = groundPoint(pu, pv).id;
    const cu = clientToUv(x, 0)[0];
    let top = Infinity;
    for (const L of GROUND) { if (L.id <= id) continue; const t = lineAt(L.top, cu); if (Number.isFinite(t)) top = Math.min(top, t); }
    return Number.isFinite(top) ? uvToClient([cu, top])[1] : Infinity;
  }
  let marks: { m: SandMark; g: ReturnType<typeof groundPoint>; life: number }[] = [];
  let marksAt = 0;
  function setMarks(list: SandMark[], life = 12) {
    marks = list.slice(-96).map((m) => ({ m, g: groundPoint(m.u, m.v), life: m.life ?? life }));
    marksAt = sim.t;
    kick();   // (not forced: a forced kick restarts the frame clock, a hitch at every footprint)
  }
  const markBuf = new Float32Array(96 * 4), markKBuf = new Float32Array(96 * 4), markBox = new Float32Array(4);
  const MARK = { foot: [1, 0.52, 0], toe: [0.4, 0.6, 1], drag: [1, 0.3, 2] } as const;   // default length ft, width over length (a drag: width ft), kind
  function markUniforms() {
    let n = 0;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const sq = 0.42;
    for (const k of marks) {
      const age = (k.m.age ?? 0) + (sim.t - marksAt);
      const fade = (1 - sm(0.8 * k.life, k.life, age)) * (k.m.depth ?? 1);
      if (!k.g.id || fade <= 0) continue;
      const z = k.g.ft * 0.3048 * rayDir(k.g.u, k.g.v)[2];
      const pxPerFt = (PHOTO.fPx / Math.max(z, 0.1)) * 0.3048;      // full-size photo px
      const K = MARK[k.m.kind] ?? MARK.foot;
      const hl = 0.5 * (k.m.length ?? K[0]) * pxPerFt;
      const hw = k.m.kind === 'drag' ? 0.5 * K[1] * pxPerFt : hl * K[1];
      if (Math.max(hl, hw) < 0.6) continue;                           // (under a pixel of the photograph: nothing to show)
      const x = k.g.u * PHOTO.w, y = k.g.v * PHOTO.h;
      markBuf.set([x, y, hl, k.m.angle], n * 4);
      markKBuf.set([hw, fade, K[2], k.g.id], n * 4);
      const rr = (hl + hw) * 1.6 + 2;
      x0 = Math.min(x0, x - rr); x1 = Math.max(x1, x + rr); y0 = Math.min(y0, y - rr); y1 = Math.max(y1, y + rr);
      if (++n >= 96) break;
    }
    if (!n) { x0 = y0 = 0; x1 = y1 = -1; }
    markBox.set([x0, y0, x1, y1]);
    gl!.uniform1i(u('uMarkN'), n);
    gl!.uniform4fv(u('uMarkBox'), markBox);
    if (n) { gl!.uniform4fv(u('uMarks[0]'), markBuf); gl!.uniform4fv(u('uMarksK[0]'), markKBuf); }
  }

  let lastSc: ReturnType<typeof scene> | null = null;
  let dustDrawn = true;          // the dust pass's target holds something (true at first: it is cleared once)
  let riderShown = false;
  function render(t: number) {
    const s = size();
    S0 = s;
    if (!ready) return;
    const sc = scene();
    lastSc = sc;
    const fpp = (PHOTO.w * s.fx) / s.cw;
    const wkQ = Number(new URLSearchParams(location.search).get('wk'));
    // (a worm that stands over three tenths of the window is traced at four tenths of the canvas's resolution on a
    // dense screen: 0.8 of a CSS pixel; its plates' edges are drawn again at full resolution from where on the hide each pixel is)
    const big = !!sc.place && sc.place.frac / viewFy() > 0.3;
    // (and a large canvas at a quality tier between (1.5 pixels to the CSS pixel) is traced at the same 0.8 or 1 CSS
    // pixel a texel: traced at its full size it cost more than the tier above it, which is no step down)
    const k = wkQ > 0 ? wkQ : fpp < 1.6 ? (big ? 0.4 : 0.5) : s.dpr > 1 && s.cw * s.ch > 4e6 ? (big ? 0.8 : 1) / s.dpr : 1;
    const aw = Math.max(1, Math.ceil(s.cw * k)), ah = Math.max(1, Math.ceil(s.ch * k));
    if (timer && !query) { query = gl!.createQuery(); gl!.beginQuery(timer.TIME_ELAPSED_EXT, query!); }
    if (aw !== wormSize[0] || ah !== wormSize[1]) {
      wormSize = [aw, ah];
      for (const [i, tx] of wormTex.entries()) {
        gl!.activeTexture(gl!.TEXTURE0 + [3, 4, 6][i]);
        gl!.bindTexture(gl!.TEXTURE_2D, tx);
        if (i === 2) {
          if (detailOn) gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA16F, aw, ah, 0, gl!.RGBA, gl!.HALF_FLOAT, null);
          else gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
        } else gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, aw, ah, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
      }
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, wormTex[0], 0);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT1, gl!.TEXTURE_2D, wormTex[1], 0);
      if (detailOn) {
        gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT2, gl!.TEXTURE_2D, wormTex[2], 0);
        gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1, gl!.COLOR_ATTACHMENT2]);
      } else gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
    }
    /** the worm's box (photo uv), as a scissor on a target w by h */
    const boxScissor = (w: number, h: number) => {
      const box = wormBox(sc);
      const cen = dbg.zoom ? [dbg.zoom[0], dbg.zoom[1]] : [0.5, 0.5];
      const toPx = (uvx: number, uvy: number) => [((uvx - cen[0]) / s.fx + 0.5) * w, (1 - ((uvy - cen[1]) / s.fy + 0.5)) * h];
      const a = toPx(box[0], box[3]), b = toPx(box[2], box[1]);
      const x0 = Math.max(0, Math.floor(a[0]) - 1), y0 = Math.max(0, Math.floor(a[1]) - 1);
      const x1 = Math.min(w, Math.ceil(b[0]) + 1), y1 = Math.min(h, Math.ceil(b[1]) + 1);
      if (!(x1 > x0 && y1 > y0)) return false;
      gl!.enable(gl!.SCISSOR_TEST);
      gl!.scissor(x0, y0, x1 - x0, y1 - y0);
      return true;
    };
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
    gl!.viewport(0, 0, aw, ah);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    // (wholly under, while the sand trembles and sinks: nothing of it to trace)
    if (sc.pose && dbg.worm && (sc.ph.breach > 0 || (sc.ph.head ?? -1e9) > -1.25 * WORM_SHAPE.R)) {
      if (boxScissor(aw, ah)) {
        prog = progWorm;
        gl!.useProgram(prog);
        uniforms(s, t, aw, ah, sc);
        gl!.drawArrays(gl!.TRIANGLES, 0, 3);
        gl!.disable(gl!.SCISSOR_TEST);
      }
    }
    // the soft dust of the breach, at about 0.8 of a CSS pixel a texel (it is all broad billows; at the canvas's
    // resolution it was most of a breach's cost on a dense screen). Drawn only while any of it hangs.
    {
      const kD = clamp(0.8 / s.dpr, 0.4, 1);
      const dw = Math.max(1, Math.ceil(s.cw * kD)), dh = Math.max(1, Math.ceil(s.ch * kD));
      const dusty = !!sc.pose && dbg.worm && !dustFull && (sc.dustCol > 0 || sc.dustEnds > 0 || sc.ph.breach > 0);
      if (dusty || dustDrawn) {
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, fboDust);
        if (dw !== dustSize[0] || dh !== dustSize[1]) {
          dustSize = [dw, dh];
          gl!.activeTexture(gl!.TEXTURE0 + 7);
          gl!.bindTexture(gl!.TEXTURE_2D, dustTex);
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, dw, dh, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
          gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, dustTex, 0);
        }
        gl!.viewport(0, 0, dw, dh);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        dustDrawn = false;
        if (dusty && boxScissor(dw, dh)) {
          prog = progDust;
          gl!.useProgram(prog);
          uniforms(s, t, dw, dh, sc);
          gl!.drawArrays(gl!.TRIANGLES, 0, 3);
          gl!.disable(gl!.SCISSOR_TEST);
          dustDrawn = true;
        }
      }
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, s.cw, s.ch);
    prog = progMain;
    gl!.useProgram(prog);
    uniforms(s, t, s.cw, s.ch, sc);
    gl!.uniform1i(u('uWormA'), 3);
    gl!.uniform1i(u('uWormAux'), 4);
    gl!.uniform1i(u('uWormDet'), 6);
    gl!.uniform1i(u('uWormDust'), 7);
    gl!.uniform1f(u('uDustFull'), dustFull ? 1 : 0);
    gl!.uniform2f(u('uResA'), aw, ah);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    if (timer && query) {
      gl!.endQuery(timer.TIME_ELAPSED_EXT);
      const q = query;
      const poll = () => {
        if (dead) return;
        if (gl!.getQueryParameter(q, gl!.QUERY_RESULT_AVAILABLE)) { gpuMs = gl!.getQueryParameter(q, gl!.QUERY_RESULT) / 1e6; gl!.deleteQuery(q); query = null; }
        else setTimeout(poll, 4);
      };
      setTimeout(poll, 4);
    }
    frameNo++;
    // the rider's spot: the top of the back
    if (listeners.rider.length && !sc.pose && riderShown) { riderShown = false; for (const f of listeners.rider) f({ x: 0, y: 0, heightPx: 0, tilt: 0, visible: false, facing: 1, rise: 0, dust: 1, layer: 0 }); }
    if (listeners.rider.length && sc.pose) {
      riderShown = true;
      const wf = sc.pose;
      const riding = sim.state === 'ride' && !!sc.ph.ride && !!wf.sp;
      const top = wf.humpTop;
      const c = uvToClient(toUv(top));
      const c2 = uvToClient(toUv(add(top, [0, 1.8, 0])));
      const ahead = uvToClient(toUv(add(top, mul(wf.riderT, 0.5 * wf.R))));
      const tilt = Math.atan2(ahead[1] - c[1], ahead[0] - c[0]);
      const r = host.getBoundingClientRect();
      const hidden = occludedAt(toUv(top), sc.place!.id);
      const facing: 1 | -1 = ahead[0] >= c[0] ? 1 : -1;
      // (the sand in the air round him: thick while the back is breaking the surface or going under, thin once it is up)
      const dust = 1 - sm(0.25, 0.9, wf.riderUp);
      const info: RiderInfo = { x: c[0] - r.left, y: c[1] - r.top, heightPx: Math.hypot(c2[0] - c[0], c2[1] - c[1]), tilt: Math.abs(tilt) > Math.PI / 2 ? tilt - Math.sign(tilt) * Math.PI : tilt, visible: riding && wf.riderUp > 0.04 && !hidden,
        facing, rise: Math.atan2(-(ahead[1] - c[1]) , Math.abs(ahead[0] - c[0]) + 1e-6), dust, layer: sc.place!.id };
      for (const f of listeners.rider) f(info);
    }
  }
  /** whether a nearer crest hides a point of layer id at uv (the ground map's lines) */
  function occludedAt(uv: [number, number], id: number) {
    const g = groundAt(uv[0], uv[1]);
    return g.id > id;
  }

  function frame(now: number) {
    raf = 0;
    if (dead || !onScreen || !wantVisible || document.hidden) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    if (last) { frameTimes.push(now - last); if (frameTimes.length > 90) frameTimes.shift(); }
    last = now;
    if (sim.shownAt < 0 && ready) sim.shownAt = sim.t;
    // ?seq=<s>: on the second frame (whoever stands on the scene has been placed by the first), a thumper at ?at= and
    // the whole scene stepped s seconds on, undrawn; then held (or, with ?run=1, played on)
    if (dbg.seq != null && ready && !reduced && frameNo >= 1 && warp === 0) {
      warp = 1;
      const c = uvToClient(dbg.at ?? TOY.home);
      const a = opts.aim?.(c[0], c[1]) ?? c;
      handle.plantThumper(a[0], a[1]);
      const h = 1 / 30;
      for (let k = 0; k < Math.round(dbg.seq / h); k++) { step(h); emitState(); for (const f of listeners.frame) f(h); }
      warp = 2;
    }
    const held = (warp === 2 && !dbg.run) || manual;
    // (under reduced motion the toy does not run: a click shows one still breach frame, faded out)
    if (!pinned && ready && !reduced && !held) step(dt);
    setCursor();
    const t = dbg.t ?? (pinned ? 3 : sim.t);
    render(t);
    for (const f of listeners.frame) f(held ? 0 : pinned || reduced ? (dbg.run ? dt : 0) : dt);
    if (listeners.state.length && frameNo % 6 === 0) emitState();
    if (perfEl && frameNo % 20 === 0) {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / Math.max(1, frameTimes.length);
      perfEl.textContent = `frame ${avg.toFixed(1)} ms · gpu ${gpuMs.toFixed(2)} ms · ${canvas.width}x${canvas.height} · photo ${photoW} · ${sim.state}`;
    }
    const animating = !reduced || sim.reducedFlash >= 0;
    // (a frame callback may already have asked for the next frame, by setMarks: never two loops)
    if (((!pinned && animating && !held) || (dbg.seq != null && warp < 2) || timer || dbg.run) && !raf) raf = requestAnimationFrame(frame);
    win.__dunes = hooks();
  }
  function kick(force = false) {
    if (force) last = 0;
    if (!raf && !dead && onScreen && wantVisible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const hooks = () => ({
    ready, frame: frameNo, size: [S0.cw, S0.ch], photoW, gpuMs, bakeMs, floatTargets,
    avgMs: frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length : 0,
    state: () => stateNow(),
    plant: (x: number, y: number) => handle.plantThumper(x, y),
    advance: (sec: number, dt = 1 / 30) => { for (let k = 0; k < sec / dt; k++) step(dt); return stateNow(); },
    worm: lastSc?.place ? { ft: lastSc.place.ft, at: lastSc.place.at, heightFrac: lastSc.place.frac / viewFy(), layer: lastSc.place.id, box: lastSc.pose ? wormBox(lastSc) : null,
      rideDur: lastSc.place.ride?.dur, rideUv: lastSc.place.ride ? [lastSc.place.ride.uv0, lastSc.place.ride.uv1] : null, rideRt: lastSc.place.ride?.Rt, R: lastSc.place.full.R, distEff: lastSc.place.distEff, moved: sim.moved, side: lastSc.place.side, baseUv: toUv(lastSc.place.B), headUv: lastSc.pose ? toUv(lastSc.pose.M) : null, humpEndsUv: lastSc.pose?.humpEnds.map(toUv), humpTopUv: lastSc.pose ? toUv(lastSc.pose.humpTop) : null } : null,
    clientToUv, uvToClient, wormShape: (x?: number, y?: number) => wormShape(x, y), diveSpot: () => diveSpot(), entry: () => (sim.place ? uvToClient(toUv(entryOf(sim.place))) : null),
    project, groundAt: groundAtClient, setMarks, occludes, hideBelow,
    residue: () => residue(),
  });
  /**
   * debug: the frame as it is now (the swell held flat) against the same moment with the toy off, read back from the
   * canvas: the largest and the mean difference per channel (0..255), and how many pixels differ by more than 3
   */
  function residue() {
    const s = size();
    const read = () => { const px = new Uint8Array(s.cw * s.ch * 4); gl!.readPixels(0, 0, s.cw, s.ch, gl!.RGBA, gl!.UNSIGNED_BYTE, px); return px; };
    const t = dbg.t ?? sim.t;
    // (the swell and the furrow it is leaving are the toy at play, not something left behind: both held flat)
    const amp = sim.amp, tr = trail;
    sim.amp = 0; trail = [];
    render(t); const a = read();
    const worm = dbg.worm;
    dbg.worm = false;
    render(t); const b = read();
    dbg.worm = worm; sim.amp = amp; trail = tr;
    let max = 0, sum = 0, over = 0;
    for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const d = Math.abs(a[i + c] - b[i + c]); sum += d; if (d > max) max = d; if (d > 3) over++; }
    return { state: sim.state, max, mean: sum / (a.length * 0.75), over };
  }
  win.__dunes = hooks();
  // debug (?manual=1): the scene's clock stands still but for these steps, each drawn: frame sequences at exact
  // moments of the sequence whatever else the GPU is doing
  win.__dunesStep = (sec: number, h = 1 / 60) => {
    const n = Math.max(1, Math.round(sec / h));
    for (let k = 0; k < n; k++) { step(h); emitState(); for (const f of listeners.frame) f(h); }
    render(dbg.t ?? sim.t);
    return sim.t - sim.plantT;
  };
  win.__dunesShot = () => {
    render(dbg.t ?? (pinned ? 3 : sim.t));
    return canvas.toDataURL('image/png');
  };
  // debug: n synchronous frames, each waited for on the GPU; ms per frame
  win.__dunesBench = (n: number) => {
    const px = new Uint8Array(4);
    render(1); gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { render(1 + i / 60); gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, px); }
    return (performance.now() - t0) / n;
  };

  // ======================= input =======================
  // (nothing follows the pointer: the scene takes clicks only)
  // a click (or a tap that was not a scroll) plants a thumper, unless a sequence is playing; nothing is prevented, so
  // the page scrolls as ever
  const onClick = (e: MouseEvent) => {
    if (opts.claim?.(e.clientX, e.clientY)) return;
    const a = opts.aim?.(e.clientX, e.clientY) ?? [e.clientX, e.clientY];
    handle.plantThumper(a[0], a[1]);
    kick();
  };
  canvas.addEventListener('click', onClick);
  // the cursor says whether a click will do anything
  let cursorBusy = false;
  const setCursor = () => { const b = !accepts(); if (b !== cursorBusy) { cursorBusy = b; canvas.style.cursor = b ? 'default' : 'crosshair'; } };

  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) kick(true); });
  io.observe(canvas);
  const onVis = () => { if (!document.hidden) kick(true); };
  const onResize = () => kick(true);
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', onResize);
  pinState();
  // ?marks=test: twelve footprints walking up the foreground slope and one dragged arc beside them
  if (new URLSearchParams(location.search).get('marks') === 'test') {
    const list: SandMark[] = [];
    const a0 = 1.15;                                     // the walk's heading over the ground, radians
    for (let i = 0; i < 12; i++) {
      // (steps 2.4 ft apart, feet 0.45 ft either side of the line; laid out in feet over the ground from the first)
      const along = i * 2.4, side = (i % 2 ? 1 : -1) * 0.45;
      const p0 = project(0.46, 0.93);
      const dx = (Math.cos(a0) * along - Math.sin(a0) * side), dy = (Math.sin(a0) * along + Math.cos(a0) * side);
      // feet over the ground to client px: across at this distance, into the scene foreshortened (0.42) and shrinking
      const k = 1 / (1 + dy * 0.035);
      const g = groundAtClient(p0.x + dx * p0.pxPerFt * k, p0.y - dy * p0.pxPerFt * 0.42 * k);
      list.push({ u: g.u, v: g.v, kind: 'foot', angle: a0 + (i % 2 ? -0.12 : 0.12), length: 1, age: 0 });
    }
    for (let i = 0; i < 14; i++) {
      const p0 = project(0.56, 0.9);
      const th = -0.5 + i * 0.16, rad = 4.5;
      const dx = rad * Math.cos(th), dy = rad * Math.sin(th) + 2;
      const k = 1 / (1 + dy * 0.035);
      const g = groundAtClient(p0.x + dx * p0.pxPerFt * k, p0.y - dy * p0.pxPerFt * 0.42 * k);
      list.push({ u: g.u, v: g.v, kind: 'drag', angle: th + Math.PI / 2, length: 0.9, age: 0 });
    }
    list.push({ u: project(0.5, 0.955).u, v: 0.955, kind: 'toe', angle: a0, age: 0 });
    setMarks(list, 1e6);
  }

  const handle: DunesHandle = {
    project, groundAt: groundAtClient, setMarks, occludes, hideBelow, rideDown, wormShape, shadeOn, diveSpot,
    setVisible(v: boolean) { wantVisible = v; if (v) kick(true); },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('click', onClick);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      perfEl?.remove();
    },
    plantThumper(x: number, y: number) { return plantUv(clientToUv(x, y)); },
    plantDecoy(x: number, y: number) { return plantDecoy(clientToUv(x, y)); },
    state: () => stateNow(),
    onThumper(cb) { listeners.thumper.push(cb); },
    onState(cb) { listeners.state.push(cb); },
    onRider(cb) { listeners.rider.push(cb); },
    onFrame(cb) { listeners.frame.push(cb); },
    toClient: (pu, pv) => uvToClient([pu, pv]),
    toUv: (x, y) => clientToUv(x, y),
    clock: () => sim.t,
    still: reduced || (pinned && !dbg.run),
  };
  kick();
  return handle;
}
