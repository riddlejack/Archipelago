// The shallows under the coast's Water group (driven by _coast.ts): the passage's sea comes back as the ground the
// photographs lie on, beside them, between them and behind the rail. From just above the WATER label the dry sand
// gives way to a beach where sheets of swash run up and draw back; below the still-water line is the sea itself, the
// passage's teal over sand, deeper in places, the swell's crests coming up the screen once a period (8.65 s, the
// record's), brightening into white water as they break and running on as bores, leaving lace that stretches and
// fades and milky water behind them; toward THE CLIFFTOP the water thins over a bar to wet sand and the ground.
//
// - The same modelled sea, drawn analytically (no simulation): the crests' heights from the passage's set structure
//   (crestAmp), the beach's sheets from its own swash (SWASH in pages/lab/_australia-water-glsl.ts), the white water,
//   lace and aeration with its colours (WATER_PALETTE), its foam potentials (FOAM_BAKE_FS, equalised by
//   equaliseFoam) and its water column (the bottom attenuated per channel, light scattered back in the body's colour).
//   A crest takes arrive(D) to reach the line from D px offshore: a plane beach, the speed going as the root of the
//   depth, so the crests slow and close up toward the line; each breaks at its own distance (bigger ones further out).
// - Laid on the page's own ground: the canvas is translucent (premultiplied), "the ground times m, plus E": the water
//   is computed over the coast's sand, and where it is thin (the beach, the sheets, the bar at the foot) the living
//   ground (_ambient.ts) shows through it; the edges are the ground itself, so the band has none.
// - The rail over the water (the choice: dark inks that deepen, never a flip to light inks). Foam is the brightest
//   thing in the water and passes behind every point of the rail once a period, so light inks would need a sea with no
//   foam under the rail; dark inks are threatened only by the darkest water, which is the slow base colour. So under
//   the rail's column (and round any text of the column inside the band) the water keeps a floor of luminance F(y):
//   the room's F_TOP at the band's edges, down to F_DEEP over the sea, its own luminance compressed into
//   [F_DEEP, F_KNEE] (lifted in linear light, half by scaling its own colour, half toward pale water: a shallower
//   turquoise, not a wash), so the deeper places stay deeper and the foam stays foam. The floor eases out past the
//   rail's edge over the gutter (no seam), and the full sea is in the margins, gutters and to the right.
//   (Measured October 3 at 2000 x 1200, over a period of the clock: the rail's small texts 5.7:1 and up over the
//   wettest frames, 5.2:1 over the driest; F_DEEP holds the deepened muted ink at 4.75:1.) The rail's inks (and those texts') are deepened from the same F (deepen(): toward black until they hold
//   INK_MIN on it), taken over the rail's height for the band's place on the screen: computed from the band's
//   geometry and the scroll, never from the moving water, so nothing flickers, and the same both ways.
// - Fades, no edges: the dry sand eases into the beach over TOP_RAMP; the water thins toward the foot and goes to
//   damp sand, and the damp to the ground at THE CLIFFTOP's label. The coast's ripple texture yields over the band.
// - Play (the coast's ice): a click on the ground (the rail's empty space included; never a photograph, a link or
//   text) sends a surge from below the screen (or the water's foot) up to the point clicked: a white bore running up,
//   stalling there with foam at its edge, drawing back and leaving lace. Moving the pointer slowly over the water
//   leaves a brief trail of rings. No sound, nothing on the photographs, the scroll untouched.
// - Cost: one canvas the band's size, at most BUDGET_PX canvas pixels whatever the window; drawn only while the band is
//   on screen, and only its rows on screen (scissored; the rest keeps its last frame), nothing under the photographs
//   once they have settled (measured as laid out, without their arrival's transform; a photograph still arriving has
//   the sea under it, so it fades in over water rather than over a hole its shape).
//   It follows the room's governor (components/room/governor.ts): the scale first, then 30 fps, and at the last tier
//   its clock stops. Prepared (programs, noise, foam) on idle time once the band is within a few screens.
// - Phones (under 960 px) and reduced motion: one still frame of the same water (the floor over the whole band there,
//   the captions sitting on it).
//
// Debug: ?shallows=off; ?shallows=still; ?shallows=t:30 (pin the clock); ?shallows=nofloor (the sea at full strength
// under the rail too, to judge it; the rail's ink is not held then); window.__shallows (state;
// __shallows.click(x, y) sends a surge to that viewport point; __shallows.pin(t) redraws at clock t and holds it).
import { COMMON, SWASH, VS, BAKE_FS, FOAM_BAKE_FS } from '../../lab/_australia-water-glsl';
import { equaliseFoam } from '../../lab/_australia-water';
import { WATER_PALETTE, SAND_GROUND } from '../../lab/_australia-water-palette';
import { RAIL_INKS, luminance } from './_library-dusk';
import { governor } from '../../../components/room/governor';
import type { LayerState } from '../../../components/room/layers';

/** canvas pixels for the whole band, whatever the window and the pixel ratio */
const BUDGET_PX = 2e6;
/** the band starts this far above the WATER label (CSS px), so the dry sand eases into it beside the last sand photo */
const PRE = 200;
/** the dry sand eases into the beach over this much of the band's top (CSS px) */
const TOP_RAMP = PRE + 260;
/** the still-water line, this far below the top ramp's end (CSS px); the swash runs up the beach above it */
const SHORE_DOWN = 250;
/** the water is gone (damp sand) this far above the band's foot, THE CLIFFTOP's label (CSS px); it thins from
 *  THIN_SHARE of the water's run above that */
const GONE_UP = 300;
const THIN_SHARE = 0.2;
/** the sea: a crest's speed offshore (CSS px/s), the run over which it shoals (CSS px offshore, at most), the depth
 *  there (m), and the distance offshore at which an average crest breaks (CSS px: the crests break as they come out
 *  of the bar's shallows at the foot, so the whole sea between is a surf zone of bores, as the passage's beach is) */
const C0 = 85;
const DREF = 700;
const HMAX = 2.6;
const BREAK_AT = 1150;
/** the passage's unit for noise and foam (uVH): the band's sea is seen about 2.5 times closer than the passage's, and
 *  its foam's cells stay a canvas pixel or more under the 2 MP cap */
const UNIT = 3000;
/** a typical sheet's reach up the beach (CSS px), its run-up and its backwash (s) */
const REACH = 170;
const TUP_S = 4.0;
const TDOWN_S = 5.4;
/** rows drawn beyond the screen's edges, as a share of its height */
const MARGIN = 0.15;
/** the rail's ink: the floor's luminance at the band's edges (the room's muted day ink, #574b3b, holds 4.75:1 on it),
 *  over the sea (the deepened inks hold INK_MIN on it), and the knee under which the water's own luminance is
 *  compressed onto [F_DEEP, F_KNEE]; the main ink keeps INK_MAIN_K times more contrast than the muted where it can */
const F_TOP = 0.54;
const F_DEEP = 0.26;
const F_KNEE = 0.45;
const INK_MIN = 4.75;
const INK_MAIN_K = 1.25;
/** the floor eases out past the rail's right edge over this much (CSS px), and round a text of the column over TEXT_R */
const RAIL_RAMP = 300;
/** the darkest living ground under the band (sRGB, measured beside the Water photographs on October 3, a little
 *  under): the floor holds over it */
const DARK_GROUND: RGB = [172 / 255, 186 / 255, 182 / 255];
const TIERS: { scale: number; fps: number; clock: boolean }[] = [
  { scale: 1, fps: 0, clock: true },
  { scale: 0.85, fps: 0, clock: true },
  { scale: 0.7, fps: 30, clock: true },
  { scale: 0.6, fps: 30, clock: true },
  { scale: 0.6, fps: 30, clock: false },
];
/** the clock of the still frame (phones, reduced motion): a bore breaking mid-band, lace behind the one before */
const STILL_T = 47.5;
const MAX_RECT = 16;
const MAX_TEXT = 8;
const MAX_CLICK = 4;
const MAX_RIP = 24;

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const lin = (c: RGB): RGB => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as RGB;
const mixC = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const PAL = WATER_PALETTE;
/** the passage's colours, linear (the shader mixes the water in linear light, as the passage does) */
const P = {
  deep: lin(hex(PAL.deep)),
  body: lin(hex(PAL.body)),
  body2: lin(hex(PAL.body2)),
  aer: lin(hex(PAL.aerated)),
  turq: lin(hex(PAL.turq)),
  foam: lin(hex(PAL.foam)),
  foamS: lin(hex(PAL.foamShade)),
  foamH: lin(hex(PAL.foamHollow)),
  lip: lin(hex(PAL.lip)),
  sky: lin(hex(PAL.sky)),
};
/** what the floor lifts the water toward (sRGB): pale turquoise water */
const LIFT = mixC(hex(PAL.turq2), hex(PAL.foam), 0.3);

/** The floor's luminance at band y (CSS px from the band's top), for the shader and the inks alike: F_TOP at the
 *  band's edges, F_DEEP from yB to yC, smooth ramps between. */
const sstep = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
type FloorY = [number, number, number, number];
const floorAt = (y: number, fy: FloorY) => F_TOP + (F_DEEP - F_TOP) * sstep(fy[0], fy[1], y) * (1 - sstep(fy[2], fy[3], y));
/** its least value over [a, b] (it falls to yB, is flat to yC and rises after) */
const floorMin = (a: number, b: number, fy: FloorY) => Math.min(floorAt(a, fy), floorAt(b, fy), a <= fy[2] && b >= fy[1] ? F_DEEP : 1);

/** An ink deepened toward black (as labelInk does) until it holds `min` on a ground of luminance y. */
function deepen(base: RGB, y: number, min: number): RGB {
  const ok = (c: RGB) => (y + 0.05) / (luminance(c) + 0.05) >= min;
  if (ok(base)) return base;
  const at = (k: number) => base.map((v) => Math.round(v * (1 - k))) as RGB;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    if (ok(at(m))) hi = m;
    else lo = m;
  }
  return at(hi);
}

/** the wind chop's six trains (as the passage's: within about 45 deg of the wind, a non-harmonic ladder of
 *  wavelengths), computed once: direction, wavelength (CSS px), phase */
const hash1 = (n: number) => {
  let x = (n + 65536) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x / 4294967295;
};
const CHOP = Array.from({ length: 6 }, (_, i) => {
  const u = ((i * 0.6180339 + 0.137) % 1) * 2 - 1;
  const ang = 0.38 + 0.78 * u * Math.abs(u) + (hash1(i * 3 + 1) - 0.5) * 0.12;
  const lam = 16 * 1.3 ** i * (0.92 + 0.16 * hash1(i * 5 + 2));
  return `vec4(${Math.sin(ang).toFixed(5)}, ${Math.cos(ang).toFixed(5)}, ${lam.toFixed(3)}, ${(hash1(i * 7 + 3) * 2 * Math.PI).toFixed(5)})`;
});

const SHALLOWS_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uFoam;
uniform vec2 uRes;         // the canvas (px)
uniform float uScale;      // canvas px per CSS px
uniform vec2 uBand;        // the band's width and height (CSS px)
uniform float uShore;      // the still-water line, CSS px from the band's top
uniform vec4 uEnv;         // the dry sand eases in over [0, x]; the water thins over [y, z]; damp sand into the ground over [z, w]
uniform vec4 uSea;         // a crest's speed offshore (CSS px/s), the shoaling run (CSS px), its depth (m), where it breaks (CSS px)
uniform vec3 uSwash;       // a typical sheet's reach (CSS px), its run-up's and its backwash's deceleration (CSS px/s^2)
uniform vec4 uRect[${MAX_RECT}];     // the photographs (CSS px, inset): nothing of the water under them is drawn
uniform int uNRect;
uniform vec4 uClick[${MAX_CLICK}];   // a surge sent by a click: x, y (CSS px), its start on the water's clock (s), the
                                     // band y it starts from (negative: none)
uniform vec4 uRip[${MAX_RIP}];      // the pointer's trail: x, y (CSS px), start (s), strength
uniform vec3 uDark;        // the darkest ground under the band (sRGB): the floor holds over it
uniform vec3 uG0;          // the sand the water lies on (sRGB)
uniform vec4 uFloorY;      // the floor's profile down the band (CSS px): F_TOP to F_DEEP over [x, y], back over [z, w]
uniform vec3 uFloorL;      // F_TOP, F_DEEP, F_KNEE
uniform vec3 uZone;        // the floor's zone: the rail's right edge (CSS px), the ramp past it, 1 = everywhere
uniform vec4 uText[${MAX_TEXT}];    // texts of the column over the band (CSS px): the floor round them too
uniform int uNText;
uniform float uFrame;
uniform float uLod;        // log2 of foam texels per canvas px at the foam's own scale
uniform vec3 P_deep, P_body, P_body2, P_aer, P_turq, P_foam, P_foamS, P_foamH, P_lip, P_sky;   // linear
uniform vec3 S_lift;       // sRGB: what the floor lifts toward
out vec4 o;
${COMMON}
${SWASH}
const vec4 CHOP[6] = vec4[6](${CHOP.join(', ')});

vec3 toLin(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float lumY(vec3 c){ return dot(toLin(c), vec3(0.2126, 0.7152, 0.0722)); }
// the foam potentials at an explicit level of detail (they are read in branches and with per-crest coordinates)
vec4 foamPotA(vec2 m, float bias){
  vec2 a = rot(0.31) * m / (0.46 * uVH);
  vec2 b = rot(-1.13) * m / (0.61 * uVH) + 0.41;
  float sel = smoothstep(0.4, 0.6, NL(rot(0.2) * m / (4.0 * uVH) + 0.2).r);
  float l = max(uLod + bias, 0.0);
  return mix(textureLod(uFoam, a, l), textureLod(uFoam, b, max(l - 0.4, 0.0)), sel);
}
// beach cusps along the still-water line
float cuspAt(float x){
  return (NL(vec2(x / (0.3 * uVH), 0.13)).r - 0.5) * 0.012 * uVH + (NL(vec2(x / (0.15 * uVH), 0.61)).r - 0.5) * 0.006 * uVH;
}
float sheetEOf(Swash w){ return w.sumE / max(w.sumW, 1e-4); }
void swashMerge(inout Swash a, Swash b, float k){
  a.film = max(a.film, b.film * k); a.sumE += b.sumE * k; a.sumW += b.sumW * k; a.wetness = max(a.wetness, b.wetness * k);
  a.edgeFoam = max(a.edgeFoam, b.edgeFoam * k); a.upFoam = max(a.upFoam, b.upFoam * k); a.backLace = max(a.backLace, b.backLace * k);
  a.wrack = max(a.wrack, b.wrack * k); a.sheen = max(a.sheen, b.sheen * k);
}
float hashD(vec2 q){
  uvec2 u = uvec2(ivec2(q) + 32768);
  uint n = (u.x * 1597334673u) ^ (u.y * 3812015801u);
  n = (n ^ (n >> 15)) * 2246822519u;
  n ^= n >> 13;
  return float(n >> 8) / 16777215.0;
}
// the time a crest takes from D px offshore to the still-water line (s): a plane beach inside uSea.y, the crest's
// speed going as the root of the depth (floored, so the crests do not pile up at the line)
float arrive(float D){
  float C0 = uSea.x, Dr = uSea.y, D1 = 0.06 * Dr;
  float d = max(D, 0.0);
  return min(d, D1) / (C0 * 0.2449) + 2.0 * (sqrt(Dr * clamp(d, D1, Dr)) - sqrt(Dr * D1)) / C0 + max(d - Dr, 0.0) / C0;
}
float speedAt(float D){ return uSea.x * sqrt(clamp(D / uSea.y, 0.06, 1.0)); }
// crest n D px offshore at x: x, how far it has broken (the bigger ones break further out, and a crest goes over along
// its length over a few hundred px); y, how near it is to breaking (a thin white line spilling along its top first)
vec3 brokenAt(float n, float D, float x){
  float a = crestAmp(n, x);
  float Db = uSea.w * (0.55 + 0.5 * a) + (N(vec2(x / (0.5 * uVH) + n * 0.37, n * 0.19 + 0.5)).r - 0.5) * 0.05 * uVH;
  return vec3(1.0 - smoothstep(Db - 220.0, Db + 120.0, D), 1.0 - smoothstep(Db, Db + 420.0, D), a);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;   // CSS px from the band's top left
  for (int i = 0; i < ${MAX_RECT}; i++){
    if (i >= uNRect) break;
    vec4 r = uRect[i];
    if (p.x > r.x && p.x < r.z && p.y > r.y && p.y < r.w){ o = vec4(0.0); return; }
  }
  float t = uTime, T = uPeriod, U = uVH;
  vec3 G = toLin(uG0);
  float envTop = smoothstep(0.0, uEnv.x, p.y);
  float seaK = 1.0 - smoothstep(uEnv.y, uEnv.z, p.y);                 // the water, thinning toward the foot
  float footK = 1.0 - smoothstep(uEnv.z, uEnv.w, p.y);                // damp sand into the ground
  float D = p.y - (uShore + cuspAt(p.x));                             // CSS px offshore of the still-water line
  float s = -D;                                                       // CSS px up the beach
  float land = smoothstep(-0.02 * U, 0.004 * U, s);
  float dryN = NL(p / (0.5 * U) + 0.21).r;

  // ---- the surface: a fine wind ripple drifting on it (two trains, about 30 and 55 CSS px), the pointer's rings
  vec2 q1 = rot(0.42) * (p + vec2(t * 6.0, -t * 11.0)) / 1440.0, q2 = rot(-0.35) * (p + vec2(-t * 4.0, -t * 8.0)) / 2640.0;
  float e1 = 2.0 / 1440.0, e2 = 2.0 / 2640.0;
  float a0 = NL(q1).b, ax = NL(q1 + vec2(e1, 0.0)).b, ay = NL(q1 + vec2(0.0, e1)).b;
  float b0n = NL(q2 + 0.3).b, bx = NL(q2 + 0.3 + vec2(e2, 0.0)).b, by = NL(q2 + 0.3 + vec2(0.0, e2)).b;
  vec2 chop = rot(-0.42) * vec2(ax - a0, ay - a0) * 0.9 + rot(0.35) * vec2(bx - b0n, by - b0n) * 1.4;
  // and the passage's wind chop, coarser: six trains within about 45 deg of the wind, 16 to 60 CSS px, on a
  // non-harmonic ladder, read through a slow warp, stronger in gusts
  vec2 pw = p + (vec2(N(p / (0.6 * U) + 0.21).r, N(p / (0.45 * U) + 0.67).a) - 0.5) * 0.03 * U;
  float gust = smoothstep(0.3, 0.85, N(rot(0.5) * pw / (0.25 * U) + vec2(0.0, t * 0.004)).r);
  for (int i = 0; i < 6; i++){
    vec4 c = CHOP[i];                                                // direction, wavelength (CSS px), phase
    chop += c.xy * 0.045 * (0.5 + 0.9 * gust) * cos(TAU / c.z * (dot(c.xy, pw) - 24.0 * sqrt(c.z / 16.0) * t) + c.w);
  }
  vec2 rings = vec2(0.0);
  for (int i = 0; i < ${MAX_RIP}; i++){
    vec4 r = uRip[i];
    float age = t - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.2) continue;
    vec2 dv = p - r.xy;
    float dist = sqrt(dot(dv, dv) + 1e-4);
    float x = dist - (60.0 * age + 2.0);                           // a ring spreads at 60 CSS px/s
    float env = exp(-x * x / 196.0) * exp(-age / 0.55) * smoothstep(0.0, 0.08, age) * r.w;
    rings += dv / max(dist, 1.0) * sin(x / 10.0 * TAU) * env * 0.5;
  }

  // ---- the swell's crests coming up the screen: each reaches the line arrive(D) after passing D, one a period, the
  // lines wandering along the beach; past its break a crest is a bore of white water
  float Ts = (N(vec2(p.x / (0.9 * U), 0.47)).r - 0.5) * 1.5 + (N(vec2(p.x / (0.28 * U), 0.83)).g - 0.5) * 0.45;
  float tt = (t + arrive(D) + Ts) / T;
  float n = floor(tt), f = tt - n;
  float jn = f > 0.85 ? n + 1.0 : n;                                 // the crest about to pass here, or just past
  float fs = (f > 0.85 ? f - 1.0 : f)
           + (N(rot(0.4) * p / (0.12 * U) + vec2(jn * 0.31, 0.7)).g - 0.5) * 0.05
           + (N(p / (0.06 * U) + vec2(0.2, jn * 0.17)).g - 0.5) * 0.04;  // a ragged front
  float age = max(fs, 0.0) * T;                                      // s since that crest passed here
  float ramp = smoothstep(-0.012, 0.004, fs);
  float cH = speedAt(D);
  vec3 bk0 = brokenAt(jn, D, p.x) * vec3(seaK, seaK, 1.0);
  float b0 = bk0.x;
  float b1 = brokenAt(jn - 1.0, D, p.x).x * seaK;
  // the swell's face, steepening toward the break: its slope lights it, a lip of green-teal before it breaks
  float ampN = bk0.z;
  float steep = 0.25 + 0.75 * bk0.y;
  float kS = 1.2 + 2.2 * steep, sS = 0.18 + 0.4 * steep;
  float detaS = (profile(fract(f + 0.03), kS, sS) - profile(fract(f - 0.03 + 1.0), kS, sS)) / 0.06;
  float swellY = clamp(18.0 * (0.5 + 0.6 * ampN) * detaS / (cH * T), -0.35, 0.35);
  float lipK = smoothstep(0.7, 0.93, f) * (1.0 - smoothstep(0.95, 1.0, f)) * steep * (1.0 - b0) * 0.3 * seaK;

  // ---- the surges sent by clicks: each runs up from where it starts to the point clicked (a tongue, lower to either
  // side), quicker the further it has to go, a white bore at its front, stalls with foam at its edge, draws back
  Swash sc = swashNone();
  float cTh = 0.0;
  vec2 cM = vec2(0.0);
  for (int i = 0; i < ${MAX_CLICK}; i++){
    vec4 c = uClick[i];
    if (c.w < 0.0) continue;
    float tau = t - c.z;
    if (tau < 0.0 || tau > 30.0) continue;
    float sc0 = c.w - p.y;                                           // CSS px up the screen from where it starts
    float Rc = max(c.w - c.y, 40.0);
    float tupc = 1.0 + 0.0007 * Rc;
    float gpc = 2.0 * Rc / (tupc * tupc);
    float dx = (p.x - c.x) / 260.0;
    float side = 1.0 - exp(-dx * dx);
    float Rx = Rc * (1.0 - 0.45 * side) + side * (NL(vec2(p.x / (0.07 * U), c.z * 0.37)).r - 0.5) * 90.0
             + (NL(vec2(p.x / (0.035 * U), c.z * 0.53)).r - 0.5) * 24.0;
    Swash one = swashNone();
    swashSheet(one, sc0, tau, Rx, gpc, 0.45 * gpc, 1.0, dryN);
    one.sumE -= (c.w - (p.y + s)) * one.sumW;                        // its travel, up the beach from the line
    float kk = smoothstep(-260.0, 0.0, sc0) * footK;
    swashMerge(sc, one, kk);
    float tup = sqrt(2.0 * max(Rx, 1.0) / gpc);
    float e = tau < tup ? gpc * tup * tau - 0.5 * gpc * tau * tau : Rx;
    float behind = e - sc0;
    float run = 1.0 - smoothstep(0.75 * tup, 1.1 * tup, tau);
    float bh = max(behind, 0.0);
    float th = kk * run * smoothstep(-12.0, 4.0, behind) * (1.6 * exp(-bh / 55.0) + 0.6 * exp(-bh / 220.0)) * (1.0 - 0.5 * side);
    if (th > cTh){ cTh = th; cM = vec2(p.x, bh * 0.85) + vec2(c.z * 0.37, c.z * 0.61) * U; }
  }

  // ---- white water: a churned mass at the bore, its texture riding with it, lit from the sun's side, its hollows
  // in blue-grey shade; a fringe of bubbles where it thins
  float capN = N(vec2(p.x / (0.08 * U) + jn * 0.41, jn * 0.29 + 0.3)).g * 0.65 + N(rot(0.3) * p / (0.04 * U) + vec2(t * 0.01, jn * 0.53)).b * 0.35;
  float cap = (bk0.y - b0) * smoothstep(0.35, 0.75, capN) * ramp * exp(-age / 0.2) * 0.9;   // spilling, before it breaks
  float ThN = b0 * ramp * (1.25 * exp(-age / 0.45) + 0.6 * exp(-age / 1.9)) + cap;
  vec2 mN = vec2(p.x, age * cH * 0.85 + t * 5.0) + vec2(jn * 0.173, jn * 0.29) * U;
  float Th = max(ThN, cTh);
  vec2 mW = cTh > ThN ? cM : mN;
  vec2 lo = vec2(-0.35, -0.62) * 14.0;
  vec4 Q = foamPotA(mW * 2.2, 1.14), QL = foamPotA((mW + lo) * 2.2, 1.14);
  float relief = (Q.g * 0.6 + Q.r * 0.4 - 0.5) * 0.9 + (Q.a - 0.5) * 0.35;
  float reliefL = (QL.g * 0.6 + QL.r * 0.4 - 0.5) * 0.9 + (QL.a - 0.5) * 0.35;
  float edgeK = 1.0 - smoothstep(0.55, 1.1, Th);
  float massV = Th + relief * (0.3 + 0.8 * edgeK) * smoothstep(0.04, 0.3, Th);
  float wM = max(fwidth(massV) * 1.2, 0.04);
  float dense = smoothstep(0.62 - wM, 0.62 + wM * 2.0, massV);
  float coreD = smoothstep(0.75, 1.4, massV);
  float slopeM = clamp((relief - reliefL) * 1.44, -1.0, 1.0);
  float hollow = (1.0 - smoothstep(-0.3, 0.1, relief)) * (0.4 + 0.6 * coreD);
  float litD = clamp(0.62 + slopeM * 0.6 + 0.18 * coreD - 0.55 * hollow, 0.0, 1.0);
  vec3 denseCol = mix(P_foamH, P_foam, litD);
  float fr0 = smoothstep(0.42, 0.6, massV) * (1.0 - dense) * smoothstep(0.3, 0.7, N(p / (0.25 * U) + 0.13).g);
  float bubF = smoothstep(1.0 - 0.4 * fr0, 1.0 - 0.4 * fr0 + 0.08, textureLod(uFoam, p / (0.2 * U) + 0.71, max(uLod + 1.2, 0.0)).a) * fr0;
  float halo = smoothstep(0.02, 0.5, max(b0 * ramp * exp(-age / 2.6), cTh * 0.4)) * 0.18;

  // ---- lace: the white water of this crest and the one before thins into a net of filaments and cells that the
  // water carries (shoreward with the bore, partly back), young cells drawing out into strands, torn, fading; and the
  // milky water the breaking leaves
  float tear = N(p / (0.33 * U) + 0.17).b * 0.5 + N(rot(0.7) * p / (0.55 * U)).g * 0.5;
  float tauL = 4.5 * (0.45 + 1.1 * tear);
  float wN = 0.5 + 0.8 * N(rot(0.9) * p / (0.6 * U) + 0.33).g;
  float laceA = 0.0, laceC = 0.0, aer = 0.0;
  for (int i = 0; i < 2; i++){
    float j = jn - float(i);
    float aj = age + float(i) * T;
    float bj = i == 0 ? b0 * ramp : b1;
    float fade = 1.0 - smoothstep(1.25 * T, 1.9 * T, aj);
    float dr = -0.05 * U * (1.0 - exp(-aj / 1.3)) + 0.03 * U * (1.0 - exp(-aj / 4.0));
    // (in streaks along the flow, with windows of clear water between, where the white water was thick or thin)
    float stk = N(vec2(p.x / (0.08 * U), (p.y - dr) / (0.25 * U)) + vec2(j * 0.37, j * 0.11)).g * 0.65
              + N(vec2(p.x / (0.04 * U), (p.y - dr) / (0.1 * U)) + vec2(0.3 + j * 0.21, 0.7)).g * 0.35;
    float Gj = bj * (1.0 - exp(-aj / 0.8)) * exp(-aj / tauL) * fade * smoothstep(0.36, 0.72, stk);
    aer = max(aer, bj * exp(-aj / 3.5) * smoothstep(0.0, 0.8, aj) * fade);
    vec2 mj = vec2(p.x, (p.y - dr) / 1.3) * 2.6 + vec2(j * 0.29, j * 0.53) * U;
    vec4 LP = foamPotA(mj, 1.1);
    float aL1 = 0.85 * pow(smoothstep(0.06, 0.4, Gj), 0.75) * wN;
    float aF = max(aL1 * 0.16, 1e-3), aC = max(aL1 * 0.5, 1e-3);
    float fil = pow(clamp((LP.b - (1.0 - aF)) / aF, 0.0, 1.0), 0.9);
    float cell = pow(clamp((LP.r - (1.0 - aC)) / aC, 0.0, 1.0), 1.4);
    float torn = smoothstep(0.35, 0.6, NL(rot(0.6) * mj / (0.35 * U) + 0.4).g * 0.6 + NL(mj / (0.12 * U) + 0.8).b * 0.4);
    float young = exp(-aj / 2.5);
    float bub = 0.65 + 0.35 * textureLod(uFoam, mj / (0.2 * U) + 0.27, max(uLod + 1.2, 0.0)).a;
    laceA = max(laceA, clamp(max(fil * 0.4, cell * (0.5 + 0.4 * young)) * torn * 1.5, 0.0, 1.0) * bub);
    laceC = max(laceC, smoothstep(0.35, 0.9, fil));
  }
  laceA *= 0.65 + 0.35 * laceC;

  // ---- the water column: depth over the sand (a plane beach to uSea.y, deeper hollows and shallower patches,
  // thinning over the bar at the foot), the bottom attenuated per channel, the body's colour scattered back; aerated
  // water is milky and hides the bottom
  float big = N(rot(0.3) * p / (1.4 * U) + vec2(0.13, 0.41)).r;
  float mid = N(rot(-0.7) * p / (0.6 * U) + vec2(0.61, 0.07)).g;
  float hole = smoothstep(0.6, 0.8, N(rot(1.1) * p / (0.7 * U) + 0.3).a);
  float h = uSea.z * clamp(D / uSea.y, 0.0, 1.0) * (0.75 + 0.5 * big) + ((mid - 0.5) * 0.8 + 1.3 * hole) * smoothstep(0.0, 250.0, D);
  h = max(h, 0.0) * seaK;
  float aerK = max(aer, sc.film * 0.6) * 0.3;
  vec3 ins = mix(P_body, P_body2, 0.4 * smoothstep(0.45, 0.85, mid));
  ins = mix(ins, P_deep, smoothstep(2.6, 4.2, h));
  ins = mix(ins, P_aer, aerK * 0.75);
  vec3 Tw = exp(-vec3(1.1, 0.36, 0.28) * (1.0 + 2.0 * aerK) * h);
  vec2 ca = rot(0.2) * (p + vec2(t * 3.0, t * 5.0)), cb = rot(-0.9) * (p - vec2(t * 4.0, -t * 2.0));
  float cst = pow(1.0 - abs(N(ca / (0.07 * U)).b + N(cb / (0.09 * U)).b - 1.0), 8.0);
  vec3 bottom = G * 0.75 * vec3(0.86, 0.95, 1.0) * (1.0 + 0.5 * cst * exp(-h * 1.1));
  vec3 sea = bottom * Tw + ins * (1.0 - Tw);
  float showSea = 0.645 * Tw.r;

  // light: the sun to the north-north-west (as on the sand), the hazy sky by Fresnel
  float waterK = (1.0 - land) * seaK;
  vec2 slope = chop * (0.7 + 0.5 * waterK) + vec2(0.0, swellY) * waterK + rings;
  vec3 nrm = normalize(vec3(-slope, 1.0));
  vec3 Ls = normalize(vec3(-0.35, -0.62, 0.7));
  float lam = dot(nrm, Ls) - Ls.z;
  float fres = 0.025 + 0.975 * pow(1.0 - clamp(nrm.z, 0.0, 1.0), 5.0);
  vec3 skyL = P_sky * (0.7 + 0.6 * (1.0 - nrm.z)) * fres;
  sea = sea * (1.0 + 1.6 * lam) + skyL * 1.5;
  sea = mix(sea, P_lip, lipK);
  // foam on it: the halo of spray, the lace, the fringe, the white water
  sea = mix(sea, mix(P_foamH, P_foam, 0.4), halo);
  float laceW = laceA * (1.0 - dense);
  sea = mix(sea, mix(P_foamS, P_foam, 0.72 + 0.28 * laceC), laceW);
  sea = mix(sea, mix(P_foamS, P_foam, 0.7), bubF * 0.6);
  sea = mix(sea, denseCol, dense);
  showSea *= (1.0 - halo) * (1.0 - laceW) * (1.0 - bubF * 0.6) * (1.0 - dense);
  // the clicked surges' edge foam, lace and wrack over the water
  float psgC;
  float cf = swashFoam(sc, vec2(p.x, s - sheetEOf(sc) * 0.85), psgC);
  sea = mix(sea, mix(P_foamS, P_foam, 0.45 + 0.55 * psgC), cf * 0.9);
  showSea *= 1.0 - cf * 0.9;

  // ---- the beach: the sheets each crest sends up it as it reaches the line, lace as they draw back, the wet edge
  // drying behind them; the lower beach stays damp
  vec3 beach = G;
  float showB = 1.0;
  if (s > -0.03 * U){
    float R0 = uSwash.x;
    Swash sw = swashNone();
    float tt0 = (t + Ts) / T;
    float nc = floor(tt0);
    for (int i = 0; i < 5; i++){
      float k = nc - float(i);
      float tau = t + Ts - k * T;
      float wk = i == 4 ? 1.0 - fract(tt0) : 1.0;
      float lat = NL(vec2(p.x / (1.6 * U) + k * 0.23, k * 0.37 + 0.71)).r - 0.5;
      float lat2 = NL(vec2(p.x / (0.5 * U) + k * 0.41, k * 0.13 + 0.29)).a - 0.5;
      float lobe = (NL(vec2(p.x / (0.08 * U) + k * 0.67, k * 0.29 + 0.13)).r - 0.5) * 0.02 * U;
      float R = R0 * clamp(crestAmp(k, p.x) * (1.0 + 0.9 * lat + 0.45 * lat2), 0.2, 2.2) + lobe;
      swashSheet(sw, s, tau, R, uSwash.y, uSwash.z, wk, dryN);
    }
    Swash w = swashNone();
    w.film = max(sw.film * envTop, sc.film);
    w.sumE = sw.sumE * envTop + sc.sumE;
    w.sumW = sw.sumW * envTop + sc.sumW;
    w.wetness = max(sw.wetness * envTop, sc.wetness);
    w.edgeFoam = max(sw.edgeFoam * envTop, sc.edgeFoam);
    w.upFoam = max(sw.upFoam * envTop, sc.upFoam);
    w.upFoam *= 0.7 * smoothstep(0.12, 0.4, w.upFoam) * exp(-max(sheetEOf(w) - s, 0.0) / (0.12 * R0));
    w.backLace = min(1.4 * max(sw.backLace * envTop, sc.backLace), 1.6);
    w.wrack = max(sw.wrack * envTop, sc.wrack) * 1.2;
    w.sheen = max(sw.sheen * envTop, sc.sheen);
    float cov = max(smoothstep(0.0, 0.05, sw.film) * envTop, smoothstep(0.0, 0.05, sc.film));
    float damp = 0.5 * (1.0 - smoothstep(0.0, 1.6 * R0, s)) * envTop;
    float wetK = smoothstep(0.0, 1.0, max(w.wetness, damp));
    vec3 wetS = G * vec3(0.66, 0.635, 0.63);
    vec3 sand = mix(G, wetS, wetK) + P_sky * (0.08 * wetK * wetK * (0.6 + 0.4 * NL(p / (0.13 * U)).b) + 0.22 * w.sheen);
    // the sheet: clear over the sand, turquoise where it is deeper (toward the line), lit as the sea is
    float hs = clamp(w.film, 0.0, 1.0) * 0.9 + 0.35 * (1.0 - smoothstep(0.0, R0, s));
    vec3 Tf = exp(-vec3(1.1, 0.36, 0.28) * hs);
    vec3 sheetCol = (wetS * 0.92 * Tf * (1.0 + 0.35 * cst) + P_turq * (1.0 - Tf) * 0.85) * (1.0 + 0.9 * lam) + skyL * 1.1;
    beach = mix(sand, sheetCol, cov);
    showB = mix(mix(1.0, 0.64, wetK), 0.6 * Tf.r, cov);
    float psg;
    float bf = swashFoam(w, vec2(p.x, s - sheetEOf(w) * 0.85), psg);
    beach = mix(beach, mix(P_foamS, P_foam, 0.45 + 0.55 * psg), bf * 0.92);
    showB *= 1.0 - bf * 0.92;
  }

  vec3 col = mix(sea, beach, land);
  float show = mix(showSea, showB, land);
  // toward the foot the water has thinned to wet sand over the bar: damp sand into the ground
  col = mix(G, col, footK);
  show = mix(1.0, show, footK);

  // ---- what the page shows: the ground times m, plus E (premultiplied, sRGB). The water was computed over the sand
  // uG0; where the ground shows through it (show), the living ground's own colour does.
  vec3 C = toSRGB(col);
  vec3 g0 = max(uG0, vec3(0.02));
  float m = min(pow(clamp(show, 0.0, 1.0), 0.4545), min(min(C.r / g0.r, C.g / g0.g), C.b / g0.b));
  m = clamp(m, 0.0, 1.0);
  vec3 E = max(C - uG0 * m, vec3(0.0));

  // ---- the rail's ink: in the rail's column (easing out past its edge) and round the column's texts in the band,
  // the composite over the darkest ground keeps the floor F(y); below the knee the water's luminance is compressed
  // onto [F, knee] (lifted toward pale water), so the deeper places stay deeper. Never above the ground's own.
  float zone = max(uZone.z, 1.0 - smoothstep(uZone.x, uZone.x + uZone.y, p.x + (N(vec2(p.y / (0.13 * U), 0.3)).r - 0.5) * 120.0));
  for (int i = 0; i < ${MAX_TEXT}; i++){
    if (i >= uNText) break;
    vec4 r = uText[i];
    vec2 dd = max(max(r.xy - p, p - r.zw), vec2(0.0));
    zone = max(zone, 1.0 - smoothstep(0.0, 110.0, sqrt(dot(dd, dd) + 1e-4)));
  }
  float F = mix(uFloorL.x, uFloorL.y, smoothstep(uFloorY.x, uFloorY.y, p.y) * (1.0 - smoothstep(uFloorY.z, uFloorY.w, p.y)));
  F = min(F, lumY(uDark));
  vec3 c0 = E + uDark * m;
  float y0 = lumY(c0);
  float Kn = max(uFloorL.z, F);
  float yt = mix(y0, y0 < Kn ? F + y0 * (Kn - F) / Kn : y0, zone);
  if (yt > y0 + 1e-4){
    // lifted in linear light: half the water's own colour scaled up (its hue and chroma kept: a shallower turquoise,
    // not a wash), half toward pale water (so it does not go vivid); what the first cannot reach without clipping
    // goes toward pale water too. The ground's share is kept where it can be.
    vec3 l0 = toLin(c0), lS = toLin(S_lift);
    float yS = dot(lS, vec3(0.2126, 0.7152, 0.0722));
    vec3 l1 = mix(min(l0 * min(yt / max(y0, 1e-3), 6.0), vec3(1.0)), mix(l0, lS, clamp((yt - y0) / max(yS - y0, 1e-4), 0.0, 1.0)), 0.45);
    float y1 = dot(l1, vec3(0.2126, 0.7152, 0.0722));
    l1 = mix(l1, lS, clamp((yt - y1) / max(yS - y1, 1e-4), 0.0, 1.0));
    vec3 c1 = toSRGB(l1);
    // (premultiplied: E may carry at most 1 - m, so the ground's share gives way where c1 needs it)
    vec3 mx = (1.0 - c1) / max(1.0 - uDark, vec3(1e-3));
    m = clamp(min(m, min(min(mx.r, mx.g), mx.b)), 0.0, 1.0);
    E = max(c1 - uDark * m, vec3(0.0));
  }

  float a = 1.0 - m;
  float dz = (hashD(gl_FragCoord.xy + vec2(mod(uFrame, 64.0) * 17.0, mod(uFrame, 61.0) * 29.0)) - 0.5) / 255.0 * step(0.002, a);
  a = clamp(a + dz, 0.0, 1.0);
  o = vec4(clamp(E + dz, 0.0, a), a);
}`;

interface Pending {
  p: WebGLProgram;
  fs: WebGLShader;
}

export interface ShallowsBand {
  /** section-local CSS px: the band's top, where the beach is full, where the water is gone, and the band's foot */
  top: number;
  full: number;
  fade: number;
  bottom: number;
}

export function mountShallows(o: {
  room: HTMLElement;
  section: HTMLElement;
  periodS: number;
  still: boolean;
  /** the band, for the sand's ripples to yield to it (section-local px), or null */
  onBand?: (b: ShallowsBand | null) => void;
}) {
  const q = new URLSearchParams(location.search).getAll('shallows').join(',');
  const pinQ = /(?:^|,)t:([\d.]+)/.exec(q);
  const still = o.still || /still/.test(q);
  const noFloor = /nofloor/.test(q);
  let pinned = pinQ ? parseFloat(pinQ[1]) : still ? STILL_T : null;
  const room = o.room;
  const sec = o.section;

  const host = document.createElement('div');
  host.className = 'au-shallows';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;opacity:0;transition:opacity 1.2s ease;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  canvas.width = canvas.height = 1;
  host.appendChild(canvas);
  // under the rail and the column (z-index 1 and 2), over the living ground's fields
  const rail = room.querySelector<HTMLElement>(':scope > .rail');
  const railInner = rail?.querySelector<HTMLElement>('.rail__inner') ?? null;
  if (rail) room.insertBefore(host, rail);
  else room.prepend(host);

  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const win = window as unknown as { __shallows?: Record<string, unknown> };
  // (the noise and the foam are baked into float targets, as in the passage)
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
    host.remove();
    return { frame() {}, wants: () => false, destroy() {} };
  }
  const gov = governor();
  let tier = gov.tier;
  const T = () => TIERS[Math.min(TIERS.length - 1, Math.max(0, tier))];

  // ---- programs and the baked noise and foam (the passage's own shaders), prepared on idle time
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  let pend: Record<'bake' | 'foam' | 'main', Pending> | null = null;
  const start = (src: string): Pending => {
    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, src);
    gl.compileShader(fs);
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    return { p, fs };
  };
  const sync = false;
  const linked = (x: Pending) => sync || !par || !!gl.getProgramParameter(x.p, par.COMPLETION_STATUS_KHR);
  const finish = (x: Pending): WebGLProgram => {
    if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw new Error('shallows shader: ' + (gl.getShaderInfoLog(x.fs) || gl.getProgramInfoLog(x.p)));
    return x.p;
  };
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const texture = (w: number, h: number, levels: number, fmt: number, wrap: number) => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return tex;
  };
  const NOISE = 512;
  const FOAM = 1024;
  let noiseTex: WebGLTexture | null = null;
  let foamTex: WebGLTexture | null = null;
  let prog: WebGLProgram | null = null;
  let U: (n: string) => WebGLUniformLocation | null = () => null;

  function* prepare(): Generator<void, void, void> {
    pend = { bake: start(BAKE_FS), foam: start(FOAM_BAKE_FS), main: start(SHALLOWS_FS) };
    while (!linked(pend.bake)) yield;
    const pBake = finish(pend.bake);
    noiseTex = texture(NOISE, NOISE, Math.log2(NOISE) + 1, gl!.RGBA16F, gl!.REPEAT);
    const fbN = gl!.createFramebuffer()!;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbN);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, noiseTex, 0);
    gl!.viewport(0, 0, NOISE, NOISE);
    gl!.useProgram(pBake);
    gl!.uniform2f(gl!.getUniformLocation(pBake, 'uSize'), NOISE, NOISE);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.bindTexture(gl!.TEXTURE_2D, noiseTex);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.deleteFramebuffer(fbN);
    gl!.deleteProgram(pBake);
    yield;
    // the foam potentials: drawn in strips, read back behind a fence, equalised (the passage's own equaliseFoam)
    while (!linked(pend.foam)) yield;
    const pF = finish(pend.foam);
    const raw = texture(FOAM, FOAM, 1, gl!.RGBA32F, gl!.CLAMP_TO_EDGE);
    const fbF = gl!.createFramebuffer()!;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbF);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, raw, 0);
    for (let y = 0; y < FOAM; y += 128) {
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbF);
      gl!.viewport(0, 0, FOAM, FOAM);
      gl!.useProgram(pF);
      gl!.uniform2f(gl!.getUniformLocation(pF, 'uSize'), FOAM, FOAM);
      gl!.enable(gl!.SCISSOR_TEST);
      gl!.scissor(0, y, FOAM, 128);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      gl!.disable(gl!.SCISSOR_TEST);
      gl!.flush();
      yield;
    }
    const px = new Float32Array(FOAM * FOAM * 4);
    const pbo = gl!.createBuffer()!;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbF);
    gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, pbo);
    gl!.bufferData(gl!.PIXEL_PACK_BUFFER, px.byteLength, gl!.STREAM_READ);
    gl!.readPixels(0, 0, FOAM, FOAM, gl!.RGBA, gl!.FLOAT, 0);
    gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, null);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    const fence = gl!.fenceSync(gl!.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl!.flush();
    while (!sync && gl!.clientWaitSync(fence, 0, 0) === gl!.TIMEOUT_EXPIRED) yield;
    gl!.deleteSync(fence);
    gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, pbo);
    gl!.getBufferSubData(gl!.PIXEL_PACK_BUFFER, 0, px);
    gl!.bindBuffer(gl!.PIXEL_PACK_BUFFER, null);
    gl!.deleteBuffer(pbo);
    gl!.deleteTexture(raw);
    gl!.deleteFramebuffer(fbF);
    gl!.deleteProgram(pF);
    yield;
    yield* equaliseFoam(px);
    foamTex = texture(FOAM, FOAM, 11, gl!.RGBA16F, gl!.REPEAT);
    for (let y = 0; y < FOAM; y += 256) {
      gl!.bindTexture(gl!.TEXTURE_2D, foamTex);
      gl!.texSubImage2D(gl!.TEXTURE_2D, 0, 0, y, FOAM, 256, gl!.RGBA, gl!.FLOAT, px, y * FOAM * 4);
      yield;
    }
    gl!.bindTexture(gl!.TEXTURE_2D, foamTex);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    yield;
    while (!linked(pend.main)) yield;
    prog = finish(pend.main);
    const cache = new Map<string, WebGLUniformLocation | null>();
    U = (n: string) => {
      if (!cache.has(n)) cache.set(n, gl!.getUniformLocation(prog!, n));
      return cache.get(n)!;
    };
  }
  let prep: Generator<void, void, void> | null = null;
  let failed = false;
  let dead = false;
  let pumping = false;
  type Idle = (f: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(() => f({ timeRemaining: () => 6 }), 1));
  const runPrep = (until: number) => {
    if (!prep) return;
    try {
      for (;;) {
        if (prep.next().done) {
          prep = null;
          onReady();
          return;
        }
        if (performance.now() >= until) return;
      }
    } catch (e) {
      prep = null;
      failed = true;
      console.error('shallows:', e);
      host.remove();
    }
  };
  const pump = () => {
    if (pumping || !prep || dead) return;
    pumping = true;
    ric((d) => {
      pumping = false;
      runPrep(performance.now() + Math.max(3, Math.min(8, d.timeRemaining())));
      pump();
    }, { timeout: 120 });
  };
  const ready = () => !!prog && !failed && !dead;

  // ---- the clock (the water's own, real time, running only while the band is drawn), the clicks and the trail
  let t = pinned ?? 40;
  const clicks = new Float32Array(MAX_CLICK * 4);
  for (let i = 0; i < MAX_CLICK; i++) clicks[i * 4 + 3] = -1;
  let clickN = 0;
  const rip = new Float32Array(MAX_RIP * 4);
  let ripN = 0;
  let last = 0;
  let lastDraw = 0;
  let drawnKey = '';
  let stillDrawn = false;
  let frameNo = 0;
  let lastSt: { scrollY: number; vh: number } | null = null;

  // ---- the band: measured on layout changes only
  interface Band {
    top: number;
    H: number;
    W: number;
    pageTop: number;
    left: number;
    rects: Float32Array;
    nRect: number;
    texts: Float32Array;
    nText: number;
    env: [number, number, number, number];
    shore: number;
    sea: [number, number, number, number];
    swash: [number, number, number];
    floorY: FloorY;
    zone: [number, number, number];
    /** the rail beside the band (desktop), and the height of its texts from the screen's top */
    railBeside: boolean;
    railH: number;
  }
  let band: Band | null = null;
  let measured = '';
  let scale = 1;
  let VH = window.innerHeight;
  const sizeCanvas = () => {
    if (!band) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    scale = Math.min(dpr, Math.sqrt(BUDGET_PX / Math.max(1, band.W * band.H))) * T().scale;
    const cw = Math.max(1, Math.round(band.W * scale));
    const ch = Math.max(1, Math.round(band.H * scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      drawnKey = '';
      if (still) stillDrawn = false;
    }
  };

  // ---- the inks over the band: the rail's (on the scroll, from the floor over its height) and the column's texts in
  // the band (on layout, from the floor at their height); custom properties on those elements, only while needed
  const inkBase = (): { ink: RGB; muted: RGB; accent: RGB } | null => {
    if (room.dataset.ink !== 'day') return null;
    if (!baseInks) {
      // the room's accent as the browser resolves it (read once, from a probe in the room)
      const probe = document.createElement('i');
      probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--accent)';
      room.appendChild(probe);
      const acc = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(getComputedStyle(probe).color);
      probe.remove();
      const toRgb = (c: number[]) => c.map((v) => Math.round(v)) as RGB;
      baseInks = { ink: toRgb(RAIL_INKS.day[0]), muted: toRgb(RAIL_INKS.day[1]), accent: acc ? toRgb([+acc[1], +acc[2], +acc[3]]) : toRgb(RAIL_INKS.day[0]) };
    }
    return baseInks;
  };
  let baseInks: { ink: RGB; muted: RGB; accent: RGB } | null = null;
  const INK_PROPS = ['--ink', '--ink-muted', '--accent'];
  const setInks = (el: HTMLElement, f: number) => {
    const b = f < F_TOP - 1e-4 ? inkBase() : null;
    if (!b) {
      for (const k of INK_PROPS) el.style.removeProperty(k);
      return;
    }
    const css = (c: RGB) => `rgb(${c[0]} ${c[1]} ${c[2]})`;
    el.style.setProperty('--ink', css(deepen(b.ink, f, INK_MIN * INK_MAIN_K)));
    el.style.setProperty('--ink-muted', css(deepen(b.muted, f, INK_MIN)));
    el.style.setProperty('--accent', css(deepen(b.accent, f, INK_MIN)));
  };
  let railF = F_TOP;
  let inked: HTMLElement[] = [];
  const railInk = (st: { scrollY: number }) => {
    if (!band || !rail) return;
    let f = F_TOP;
    if (band.railBeside) {
      const a = st.scrollY - band.pageTop;
      const b = a + band.railH;
      if (b > 0 && a < band.H) f = floorMin(Math.max(0, a), Math.min(band.H, b), band.floorY);
    }
    f = Math.round(f * 500) / 500;
    if (f === railF) return;
    railF = f;
    setInks(rail, f);
  };

  /** A photograph still arriving (data-arrive, components/room/room-client.ts: it fades in from 28 px below) has the
   *  water under it until it has settled, so it arrives over the sea, not over a hole the shape of it. */
  const ARRIVE_MS = 1600;
  const arrivedAt = new WeakMap<Element, number>();
  const settled = (e: Element) => {
    const a = e.closest<HTMLElement>('[data-arrive]');
    if (!a) return true;
    if (a.dataset.arrive === 'pending') return false;
    const at = arrivedAt.get(a);
    return at === undefined || performance.now() - at >= ARRIVE_MS;
  };
  const mo = new MutationObserver((ms) => {
    let any = false;
    for (const m of ms) {
      const el = m.target as HTMLElement;
      if (el.dataset.arrive === 'in' && !arrivedAt.has(el)) {
        arrivedAt.set(el, performance.now());
        any = true;
      }
    }
    if (any) window.setTimeout(() => requestAnimationFrame(measure), ARRIVE_MS + 50);
  });
  mo.observe(sec, { attributes: true, attributeFilter: ['data-arrive'], subtree: true });
  /** An element's box in the viewport as laid out, without the transforms on it or its ancestors (the room's
   *  photographs arrive from 28 px below, data-arrive: measured then, the water's holes would stay 28 px low). */
  const laidOut = (el: HTMLElement, rr: DOMRect): DOMRect => {
    let x = 0;
    let y = 0;
    let e: HTMLElement | null = el;
    while (e && e !== room) {
      x += e.offsetLeft;
      y += e.offsetTop;
      const p = e.offsetParent as HTMLElement | null;
      if (p && p !== room) {
        x += p.clientLeft;
        y += p.clientTop;
      }
      e = p;
    }
    return e === room ? new DOMRect(rr.left + x, rr.top + y, el.offsetWidth, el.offsetHeight) : el.getBoundingClientRect();
  };
  const measure = () => {
    const labels = [...sec.querySelectorAll<HTMLElement>(':scope > .visit__label--sub')];
    const wl = labels.find((l) => /water/i.test(l.textContent ?? '')) ?? labels[1];
    const cl = labels.find((l) => /clifftop/i.test(l.textContent ?? '')) ?? labels[2];
    if (!wl || !cl) return;
    const rr = room.getBoundingClientRect();
    const sr = sec.getBoundingClientRect();
    const wr = laidOut(wl, rr);
    const cr = laidOut(cl, rr);
    const top = Math.round(wr.top - rr.top - PRE);
    const H = Math.round(cr.top - rr.top) - top;
    const W = room.clientWidth;
    const desk = window.matchMedia('(min-width: 960px)').matches;
    const railR = rail ? rail.getBoundingClientRect().right - rr.left : 0;
    const railH = railInner ? Math.min(window.innerHeight, railInner.getBoundingClientRect().height) : window.innerHeight;
    const stageEls = [...sec.querySelectorAll<HTMLElement>('[data-photo] .photo__stage, .flip__stage')];
    for (const e of stageEls) ro.observe(e);
    const stages = stageEls.map((e) => laidOut(e, rr));
    const holes = stageEls.map(settled);
    // the column's texts over the band (labels, captions shown): their tight boxes, as laid out
    const texts: { el: HTMLElement; r: DOMRect }[] = [];
    for (const el of sec.querySelectorAll<HTMLElement>(':scope > .visit__label--sub, figcaption')) {
      ro.observe(el);
      const er = el.getBoundingClientRect();
      if (er.width < 3 || er.height < 3) continue;
      const rg = document.createRange();
      rg.selectNodeContents(el);
      const t0 = rg.getBoundingClientRect();
      const lo = laidOut(el, rr);
      const r = new DOMRect(t0.left + lo.left - er.left, t0.top + lo.top - er.top, t0.width, t0.height);
      if (r.width < 2 || r.bottom - rr.top < top || r.top - rr.top > top + H) continue;
      texts.push({ el, r });
    }
    const key = `${W}x${H}@${top}|${window.innerHeight}|${desk}|${Math.round(railR)},${Math.round(railH)}|${stages.map((r, i) => `${Math.round(r.left)},${Math.round(r.top - rr.top)},${Math.round(r.width)},${Math.round(r.height)}${holes[i] ? '' : 'p'}`).join(';')}|${texts.map((x) => `${Math.round(x.r.left)},${Math.round(x.r.top - rr.top)},${Math.round(x.r.width)}`).join(';')}`;
    if (key === measured || H < 400) return;
    measured = key;
    VH = window.innerHeight;
    // the photographs over the band, inset a little (nothing is drawn under them)
    const rects = new Float32Array(MAX_RECT * 4);
    let n = 0;
    for (const [i, r] of stages.entries()) {
      if (!holes[i]) continue;
      const y0 = r.top - rr.top - top;
      const y1 = y0 + r.height;
      if (y1 < 0 || y0 > H || r.width < 40 || r.height < 40 || n >= MAX_RECT) continue;
      rects.set([r.left - rr.left + 3, y0 + 3, r.right - rr.left - 3, y1 - 3], n * 4);
      n++;
    }
    const shore = TOP_RAMP + SHORE_DOWN;
    const gone = H - GONE_UP;
    const thin = gone - THIN_SHARE * (gone - shore);
    const floorY: FloorY = [PRE + 50, shore - 100, thin, H];
    const tb = new Float32Array(MAX_TEXT * 4);
    let nt = 0;
    for (const { el, r } of texts) {
      const y0 = r.top - rr.top - top;
      const y1 = r.bottom - rr.top - top;
      setInks(el, floorMin(Math.max(0, y0), Math.min(H, y1), floorY));
      if (nt < MAX_TEXT) tb.set([r.left - rr.left - 4, y0 - 4, r.right - rr.left + 4, y1 + 4], nt++ * 4);
    }
    for (const el of inked) if (!texts.some((x) => x.el === el)) setInks(el, F_TOP);
    inked = texts.map((x) => x.el);
    band = {
      top,
      H,
      W,
      pageTop: rr.top + window.scrollY + top,
      left: rr.left,
      rects,
      nRect: n,
      texts: tb,
      nText: nt,
      env: [TOP_RAMP, thin, gone, H],
      shore,
      sea: [C0, Math.min(DREF, 0.5 * (gone - shore)), HMAX, BREAK_AT],
      swash: [REACH, (2 * REACH) / (TUP_S * TUP_S), (2 * REACH) / (TDOWN_S * TDOWN_S)],
      floorY,
      // the rail's column on desktop; on phones the whole band (the photographs' captions sit on it)
      zone: noFloor ? [-1e4, 1, 0] : desk ? [railR, RAIL_RAMP, 0] : [-1e4, 1, 1],
      railBeside: desk && !!rail,
      railH,
    };
    host.style.top = `${top}px`;
    host.style.height = `${H}px`;
    sizeCanvas();
    drawnKey = '';
    stillDrawn = false;
    railF = -1;
    if (lastSt) railInk(lastSt);
    // a still or held frame is drawn again now (no loop runs for it; a late layout change, a font or an image
    // arriving, would otherwise leave it drawn round the photographs' old places)
    if (lastSt && ready() && (still || pinned !== null) && place(lastSt).vis) {
      if (still) {
        draw(0, H);
        stillDrawn = true;
      } else {
        const pl = place(lastSt);
        draw(pl.y0, pl.y1);
      }
    }
    const st = top - (sr.top - rr.top);
    o.onBand?.({ top: st, full: st + TOP_RAMP, fade: st + gone, bottom: st + H });
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(measure));
  // the section and everything in it, the room (anything above the coast changing size moves the band), the rail's
  // texts (an About opening changes the height the inks must hold over)
  ro.observe(sec);
  ro.observe(room);
  for (const c of sec.children) ro.observe(c);
  if (railInner) ro.observe(railInner);
  measure();
  // (and once the fonts and the images are in: a caption rewrapping moves the photographs under the band without
  // always resizing anything observed)
  const remeasure = () => requestAnimationFrame(measure);
  document.fonts?.ready.then(remeasure);
  window.addEventListener('load', remeasure, { once: true });

  function draw(y0: number, y1: number) {
    if (!band || !prog) return;
    const b = band;
    const g = gl!;
    g.useProgram(prog);
    g.bindBuffer(g.ARRAY_BUFFER, quad);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_2D, noiseTex);
    g.uniform1i(U('uNoise'), 2);
    g.activeTexture(g.TEXTURE4);
    g.bindTexture(g.TEXTURE_2D, foamTex);
    g.uniform1i(U('uFoam'), 4);
    const sc = canvas.width / b.W;
    g.uniform1f(U('uVH'), UNIT);
    g.uniform1f(U('uTime'), t);
    g.uniform1f(U('uPeriod'), o.periodS);
    g.uniform2f(U('uRes'), canvas.width, canvas.height);
    g.uniform1f(U('uScale'), sc);
    g.uniform1f(U('uLod'), Math.log2(FOAM / (0.46 * UNIT * sc)));
    g.uniform2f(U('uBand'), b.W, b.H);
    g.uniform1f(U('uShore'), b.shore);
    g.uniform4f(U('uEnv'), ...b.env);
    g.uniform4f(U('uSea'), ...b.sea);
    g.uniform3f(U('uSwash'), ...b.swash);
    g.uniform4fv(U('uRect'), b.rects);
    g.uniform1i(U('uNRect'), b.nRect);
    g.uniform4fv(U('uText'), b.texts);
    g.uniform1i(U('uNText'), noFloor ? 0 : b.nText);
    g.uniform4fv(U('uClick'), clicks);
    g.uniform4fv(U('uRip'), rip);
    g.uniform3f(U('uDark'), ...DARK_GROUND);
    g.uniform3f(U('uG0'), ...hex(SAND_GROUND));
    g.uniform4f(U('uFloorY'), ...b.floorY);
    g.uniform3f(U('uFloorL'), F_TOP, F_DEEP, F_KNEE);
    g.uniform3f(U('uZone'), ...b.zone);
    g.uniform1f(U('uFrame'), frameNo++);
    g.uniform3f(U('P_deep'), ...P.deep);
    g.uniform3f(U('P_body'), ...P.body);
    g.uniform3f(U('P_body2'), ...P.body2);
    g.uniform3f(U('P_aer'), ...P.aer);
    g.uniform3f(U('P_turq'), ...P.turq);
    g.uniform3f(U('P_foam'), ...P.foam);
    g.uniform3f(U('P_foamS'), ...P.foamS);
    g.uniform3f(U('P_foamH'), ...P.foamH);
    g.uniform3f(U('P_lip'), ...P.lip);
    g.uniform3f(U('P_sky'), ...P.sky);
    g.uniform3f(U('S_lift'), ...LIFT);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.disable(g.BLEND);
    const r0 = Math.max(0, Math.floor((b.H - y1) * scale));
    const r1 = Math.min(canvas.height, Math.ceil((b.H - y0) * scale));
    if (r1 <= r0) return;
    g.enable(g.SCISSOR_TEST);
    g.scissor(0, r0, canvas.width, r1 - r0);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.disable(g.SCISSOR_TEST);
    if (host.style.opacity !== '1') host.style.opacity = '1';
  }

  /** where the band is against the screen: on screen (with the margin) and near (prepared from three screens away) */
  const place = (st: { scrollY: number; vh: number }) => {
    if (!band) return { vis: false, near: false, y0: 0, y1: 0 };
    const vTop = st.scrollY - band.pageTop;
    const m = MARGIN * st.vh;
    return {
      vis: vTop + st.vh + m > 0 && vTop - m < band.H,
      near: vTop + 4 * st.vh > 0 && vTop - 3 * st.vh < band.H,
      y0: Math.max(0, vTop - m),
      y1: Math.min(band.H, vTop + st.vh + m),
    };
  };
  function onReady() {
    // a frame now, if the band is on screen (the room's loop starts on the next scroll; this makes one)
    if (lastSt) frame({ ...lastSt, now: performance.now() } as LayerState);
    window.dispatchEvent(new Event('scroll'));
  }

  function frame(st: LayerState) {
    lastSt = { scrollY: st.scrollY, vh: st.vh };
    if (dead || failed) return;
    railInk(st);
    const pl = place(st);
    if (pl.near && !prog && !prep && !failed) {
      prep = prepare();
      pump();
    }
    if (!pl.vis || !ready()) {
      last = 0;
      return;
    }
    if (still) {
      if (!stillDrawn && band) {
        draw(0, band.H);
        stillDrawn = true;
        win.__shallows = { ...(win.__shallows ?? {}), ready: true, still: true, size: [canvas.width, canvas.height] };
      }
      return;
    }
    const tr = T();
    const dt = last ? Math.min(0.1, (st.now - last) / 1000) : 0;
    last = st.now;
    const clock = tr.clock && pinned === null;
    const key = `${Math.round(pl.y0)}|${Math.round(pl.y1)}|${canvas.width}x${canvas.height}`;
    const due = !tr.fps || st.now - lastDraw >= 1000 / tr.fps - 3;
    if (clock) {
      if (!due) return;
      t += lastDraw ? Math.min(0.1, (st.now - lastDraw) / 1000) : dt;
    } else if (key === drawnKey) return;
    draw(pl.y0, pl.y1);
    lastDraw = st.now;
    drawnKey = key;
    win.__shallows = { ...(win.__shallows ?? {}), ready: true, t, tier, size: [canvas.width, canvas.height], scale, rows: [Math.round(pl.y0), Math.round(pl.y1)], frame: frameNo, band: band ? [band.top, band.H] : null, ink: railF };
  }

  gov.onChange((tr) => {
    if (dead) return;
    tier = tr;
    sizeCanvas();
  });

  // ---- play: a click on the ground sends a surge there; the pointer drawn slowly over the water leaves rings
  const NOT_GROUND = 'a,button,input,select,textarea,summary,label,[role="button"],[tabindex],figure,img,picture,video,canvas,svg,p,li,dd,dt,h1,h2,span,dialog,[data-photo],[data-flipbook],.flip,.photo';
  const isGround = (el: EventTarget | null) => el instanceof Element && !!el.closest('.room') && !el.closest(NOT_GROUND);
  const toBand = (cx: number, cy: number) => (band ? { x: cx - band.left, y: cy + window.scrollY - band.pageTop } : null);
  const sendSheet = (cx: number, cy: number) => {
    const b = toBand(cx, cy);
    if (!band || !b || b.y < 0.05 * VH) return false;
    // it starts where the water ends at the foot, or a little below the screen's foot if that is higher
    const from = Math.min(band.env[2], toBand(cx, window.innerHeight + 140)!.y);
    if (b.y > from - 60) return false;
    clicks.set([b.x, b.y, t, from], (clickN % MAX_CLICK) * 4);
    clickN++;
    return true;
  };
  let lastMove: { x: number; y: number; at: number } | null = null;
  let lastEmit: { x: number; y: number } | null = null;
  const onClick = (e: MouseEvent) => {
    if (still || !ready() || e.button !== 0 || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!isGround(e.target)) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    sendSheet(e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (still || !ready() || e.pointerType === 'touch' || !band) return;
    const now = e.timeStamp;
    const prev = lastMove;
    lastMove = { x: e.clientX, y: e.clientY + window.scrollY, at: now };
    if (!prev || !isGround(e.target)) {
      lastEmit = null;
      return;
    }
    const speed = Math.hypot(lastMove.x - prev.x, lastMove.y - prev.y) / Math.max(1, now - prev.at) * 1000;
    if (speed > 1400) {
      lastEmit = null;
      return;
    }
    const b = toBand(e.clientX, e.clientY);
    if (!b || b.y < 0 || b.y > band.H) return;
    if (lastEmit && Math.hypot(b.x - lastEmit.x, b.y - lastEmit.y) < 16) return;
    lastEmit = b;
    rip.set([b.x, b.y, t, Math.max(0.25, 1 - speed / 1400)], (ripN % MAX_RIP) * 4);
    ripN++;
  };
  if (!still) {
    window.addEventListener('click', onClick, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
  }
  const onResize = () => requestAnimationFrame(measure);
  window.addEventListener('resize', onResize);
  canvas.addEventListener('webglcontextlost', () => {
    failed = true;
    host.style.opacity = '0';
  });

  win.__shallows = {
    ready: false,
    click: (x: number, y: number) => sendSheet(x, y),
    /** debug: the band's top (room px) and the photographs' boxes as the shader has them (band px) */
    geometry: () => (band ? { top: band.top, H: band.H, rects: Array.from(band.rects.slice(0, band.nRect * 4)).map(Math.round) } : null),
    remeasure: () => {
      measured = '';
      measure();
    },
    /** debug: the clock held at `at` and the rows on screen redrawn (null lets it run again) */
    pin: (at: number | null) => {
      pinned = at;
      if (at !== null) t = at;
      drawnKey = '';
      if (lastSt && ready()) {
        const pl = place(lastSt);
        draw(pl.y0, pl.y1);
      }
      return t;
    },
    /** debug: the whole band drawn now (at clock time `at`, if given), as a PNG data URL */
    shot: (at?: number) => {
      if (!ready() || !band) return '';
      if (at != null) t = at;
      draw(0, band.H);
      drawnKey = '';
      return canvas.toDataURL('image/png');
    },
  };

  return {
    frame,
    /** the room's loop runs while the band is on screen and its water moves */
    wants(st: LayerState) {
      if (still || failed || !T().clock || pinned !== null) return false;
      return place(st).vis;
    },
    destroy() {
      dead = true;
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('click', onClick);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      if (rail) setInks(rail, F_TOP);
      for (const el of inked) setInks(el, F_TOP);
      host.remove();
      o.onBand?.(null);
    },
  };
}
