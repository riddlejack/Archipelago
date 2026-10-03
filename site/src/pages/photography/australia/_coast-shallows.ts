// The shallows under the coast's Water group (driven by _coast.ts): the passage's sea comes back as the ground the
// photographs lie on. From just above the WATER label to THE CLIFFTOP's label the sand becomes the swash zone: wet
// sand over which thin sheets of water run up and draw back, at the record's period (a surge every 8.6 s, as in the
// passage), with lace at their edges tearing and fading and the dark wet edge drying behind them. Mostly wet sand with
// water passing over it, never open sea: the photographs stay the loudest thing.
//
// - The same modelled sea. The sheets are the passage's own (SWASH in pages/lab/_australia-water-glsl.ts: one sheet's
//   run-up, stall, backwash, wetness and foam; the passage's beach draws them with the same functions), with the
//   crests' heights from the same set structure (crestAmp) and the same baked foam potentials (FOAM_BAKE_FS, equalised
//   by equaliseFoam). Only the scale is the band's: the swash seen about 3.5 times closer than in the passage, the
//   still-water line under the band's foot, a typical sheet running over half the band's height and the biggest of a
//   set to its top; their white water thinner and their lace a little fuller than the passage's, for this pale ground.
// - Laid on the page's own ground. The canvas is translucent (premultiplied): what it draws is the water over whatever
//   ground is under it, as "the ground times m, plus light E", so the living ground's colours (_ambient.ts) still show
//   through the wet sand and the sheets. It sits in the room under the rail and the column (after the living ground,
//   z-index 0), so the photographs' sun shadows (_coast-sand.ts, in the column) fall on it, and it runs behind the rail.
// - The rail's ink. The rail's small muted ink (#574b3b) needs a ground of luminance 0.507 for 4.5:1; the darkest
//   living ground under the band is about 0.574 (measured). Wherever the water would take that ground below FLOOR_Y,
//   the water itself is lightened toward pale water (no scrim), so the wettest moment still holds 4.5:1 (measured on
//   the page, October 2: the darkest ground under the rail with the water over it, Y 0.523, 4.63:1).
// - Fades, no edges: the dry sand above eases into wet over TOP_RAMP; toward the foot the sheets give way to plain
//   damp sand, and the damp to the ground at THE CLIFFTOP's label. The coast's ripple texture yields over the band.
// - Play (the coast's ice): a click or tap on the wet sand (anywhere the ground shows, the rail's empty space included;
//   never on a photograph, a link or text) sends one sheet running up from the band's foot (or from just below the
//   screen, when the foot is far below it, so it is seen at once) to the point clicked, where it stalls and draws back,
//   leaving its wet mark to dry. Moving the pointer slowly over the water leaves a brief trail of rings. No sound,
//   nothing on the photographs, the scroll untouched.
// - Cost: one canvas the band's size, at most BUDGET_PX canvas pixels whatever the window; drawn only while the band is
//   on screen, and only its rows on screen (scissored; the rest keeps its last frame), nothing under the photographs.
//   It follows the room's governor (components/room/governor.ts): the scale first, then 30 fps, and at the last tier
//   its clock stops. Prepared (programs, noise, foam) on idle time once the band is within a few screens.
// - Phones (under 960 px) and reduced motion: one still frame of damp sand with one lace line.
//
// Debug: ?shallows=off; ?shallows=still; ?shallows=t:30 (pin the clock); window.__shallows (state;
// __shallows.click(x, y) sends a sheet to that viewport point).
import { COMMON, SWASH, VS, BAKE_FS, FOAM_BAKE_FS } from '../../lab/_australia-water-glsl';
import { equaliseFoam } from '../../lab/_australia-water';
import { WATER_PALETTE } from '../../lab/_australia-water-palette';
import { governor } from '../../../components/room/governor';
import type { LayerState } from '../../../components/room/layers';

/** canvas pixels for the whole band, whatever the window and the pixel ratio */
const BUDGET_PX = 2e6;
/** the band starts this far above the WATER label (CSS px), so the dry sand eases into it beside the last sand photo */
const PRE = 200;
/** the dry sand eases into wet over this much of the band's top (CSS px) */
const TOP_RAMP = PRE + 260;
/** the still-water line, this far above the band's foot (CSS px; under the foot's fade) */
const SHORE_UP = 300;
/** toward the foot the sheets fade into plain damp sand from FADE_FROM to DAMP_FROM above the foot, and the damp to
 *  the ground from there to the foot (THE CLIFFTOP's label) */
const FADE_FROM = 820;
const DAMP_FROM = 330;
/** the passage's unit for the swash (uVH: its foam's scale, its foam lines' widths, the crests' variation along the
 *  beach), as a multiple of the span from the line to the top ramp's end (about 3.5 of the passage's units on a
 *  2000 x 1200 window: its swash seen that much closer) */
const UNIT_SPANS = 2;
/** a typical sheet's reach, in units (the passage's is 0.13: the sheets here run further for their size, so that they
 *  cover the group); its run-up and its backwash (s) */
const REACH_UNITS = 0.42;
const TUP_S = 6.4;
const TDOWN_S = 8.2;
/** rows drawn beyond the screen's edges, as a share of its height */
const MARGIN = 0.15;
/** the rail's ink: the darkest living ground under the band (sRGB, measured beside the Water photographs) and the
 *  least luminance the composite may have there (#574b3b needs 0.507 for 4.5:1; a little over it) */
const FLOOR_GROUND = [198 / 255, 200 / 255, 199 / 255];
const FLOOR_Y = 0.53;
const TIERS: { scale: number; fps: number; clock: boolean }[] = [
  { scale: 1, fps: 0, clock: true },
  { scale: 0.85, fps: 0, clock: true },
  { scale: 0.7, fps: 30, clock: true },
  { scale: 0.6, fps: 30, clock: true },
  { scale: 0.6, fps: 30, clock: false },
];
const MAX_RECT = 16;
const MAX_CLICK = 4;
const MAX_RIP = 24;

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const mixC = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const PAL = WATER_PALETTE;
/** the colours the shallows lay over the ground (sRGB, as the page composites): the wet sand's cool cast, the sheet's
 *  turquoise (Untitled-12's brighter shallows), light on the water, the foam in light and in its shade, and the pale
 *  water the floor lightens toward */
const COL = {
  wet: mixC(hex(PAL.turq2), hex(PAL.sky), 0.45),
  sheet: hex(PAL.turq2),
  hi: hex(PAL.foam),
  foam: hex(PAL.foam),
  foamS: hex(PAL.foamShade),
  pale: mixC(hex(PAL.foam), hex(PAL.turq2), 0.3),
};

const SHALLOWS_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uFoam;
uniform vec2 uRes;         // the canvas (px)
uniform float uScale;      // canvas px per CSS px
uniform vec2 uBand;        // the band's width and height (CSS px)
uniform float uShore;      // the still-water line, CSS px from the band's top
uniform vec4 uEnv;         // the dry sand eases in over [0, x]; the sheets fade over [y, z]; the damp over [z, w]
uniform vec3 uSwash;       // a typical sheet's reach (CSS px), its run-up's and its backwash's deceleration (CSS px/s^2)
uniform vec4 uRect[${MAX_RECT}];     // the photographs (CSS px, inset): nothing of the water under them is drawn
uniform int uNRect;
uniform vec4 uClick[${MAX_CLICK}];   // a sheet sent by a click: x, y (CSS px), its start on the water's clock (s), and
                                     // where it starts, CSS px up the beach from the line (negative: none)
uniform vec4 uRip[${MAX_RIP}];      // the pointer's trail: x, y (CSS px), start (s), strength
uniform vec4 uFloor;       // the darkest ground under the band (sRGB) and the least luminance over it
uniform float uStill;
uniform float uFrame;
uniform vec3 P_wet, P_sheet, P_hi, P_foam, P_foamS, P_pale;
out vec4 o;
${COMMON}
${SWASH}

// The water over the ground, in the page's own (sRGB) values: the page shows ground * m + E. Premultiplied, so
// alpha = 1 - m, and E never exceeds it.
void over(inout vec3 E, inout float m, vec3 c, float a){ a = clamp(a, 0.0, 1.0); E = mix(E, c, a); m *= 1.0 - a; }
void dim(inout vec3 E, inout float m, float k){ E *= k; m *= k; }
float lumY(vec3 c){
  c = clamp(c, 0.0, 1.0);
  vec3 l = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  return dot(l, vec3(0.2126, 0.7152, 0.0722));
}
// uVH, the passage's unit (its viewport's height), is here UNIT_SPANS of the band's run: the passage's swash seen
// closer, so its lace, its foam lines and the crests' variation along the beach keep their proportions to a sheet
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

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;   // CSS px from the band's top left
  for (int i = 0; i < ${MAX_RECT}; i++){
    if (i >= uNRect) break;
    vec4 r = uRect[i];
    if (p.x > r.x && p.x < r.z && p.y > r.y && p.y < r.w){ o = vec4(0.0); return; }
  }
  float t = uTime;
  float envTop = smoothstep(0.0, uEnv.x, p.y);
  float footK = 1.0 - smoothstep(uEnv.z, uEnv.w, p.y);
  float sheetK = envTop * (1.0 - smoothstep(uEnv.y, uEnv.z, p.y));    // the sheets, their foam and their sheen
  float clickK = smoothstep(0.0, 120.0, p.y) * footK;              // a clicked sheet is seen to the band's top
  float s = uShore + cuspAt(p.x) - p.y;                                // CSS px up the beach (up the screen)
  float dryN = NL(p / (0.5 * uVH) + 0.21).r;
  float R0 = uSwash.x;
  Swash sw = swashNone();
  Swash sc = swashNone();
  if (uStill < 0.5){
    // the record's sets: a sheet every period, reaching the line a little apart along the beach; five at a time,
    // the oldest faded out by the time it is dropped (as in the passage)
    float Ts = (NL(vec2(p.x / (1.0 * uVH), 0.47)).r - 0.5) * 1.6;
    float tt = (t - Ts) / uPeriod;
    float nc = floor(tt);
    for (int i = 0; i < 5; i++){
      float k = nc - float(i);
      float tau = t - (Ts + k * uPeriod);
      float wk = i == 4 ? 1.0 - fract(tt) : 1.0;
      float lat = NL(vec2(p.x / (5.0 * uVH) + k * 0.23, k * 0.37 + 0.71)).r - 0.5;
      float lat2 = NL(vec2(p.x / (1.6 * uVH) + k * 0.41, k * 0.13 + 0.29)).a - 0.5;
      // tongues and cusps along the front, a few hundred CSS px across
      float lobe = (NL(vec2(p.x / (0.25 * uVH) + k * 0.67, k * 0.29 + 0.13)).r - 0.5) * 0.04 * uVH;
      float R = R0 * clamp(crestAmp(k, p.x) * (1.0 + 0.9 * lat + 0.45 * lat2), 0.2, 2.2) + lobe;
      swashSheet(sw, s, tau, R, uSwash.y, uSwash.z, wk, dryN);
    }
    // the sheets sent by clicks: each runs up to the point clicked (a tongue, lower to either side), quicker the
    // further it has to go, and draws back. It starts at the band's foot, or, when that is far below the screen,
    // just below the screen's foot (so it is seen at once), fading out below where it started
    for (int i = 0; i < ${MAX_CLICK}; i++){
      vec4 c = uClick[i];
      if (c.w < 0.0) continue;
      float tau = t - c.z;
      if (tau < 0.0 || tau > 40.0) continue;
      float sc0 = s - c.w;
      float Rc = max(uShore + cuspAt(c.x) - c.y - c.w, 40.0);
      float tupc = 1.1 + 0.0008 * Rc;
      float gpc = 2.0 * Rc / (tupc * tupc);
      float dx = (p.x - c.x) / 380.0;
      float side = 1.0 - exp(-dx * dx);
      float Rx = Rc * (1.0 - 0.42 * side) + side * (NL(vec2(p.x / (0.2 * uVH), c.z * 0.37)).r - 0.5) * 0.03 * uVH
               + (NL(vec2(p.x / (0.1 * uVH), c.z * 0.53)).r - 0.5) * 0.008 * uVH;
      Swash one = swashNone();
      swashSheet(one, sc0, tau, Rx, gpc, 0.45 * gpc, 1.0, dryN);
      swashMerge(sc, one, c.w > 1.0 ? smoothstep(-260.0, 0.0, sc0) : 1.0);
    }
  } else {
    // the still frame: damp sand up to the line where the last sheet stalled, and its lace
    float yl = mix(uEnv.x, uEnv.y, 0.42) + (NL(vec2(p.x / (0.5 * uVH), 0.77)).r - 0.5) * 0.04 * uVH
             + (NL(vec2(p.x / (0.2 * uVH), 0.31)).r - 0.5) * 0.012 * uVH;
    float Rl = uShore + cuspAt(p.x) - yl;
    sw.wrack = exp(-abs(s - Rl) / (0.004 * uVH));
    sw.backLace = step(s, Rl) * (1.0 - smoothstep(0.0, 0.03 * uVH, Rl - s));
    sw.wetness = step(s, Rl) * (0.55 + 0.45 * exp(-(Rl - s) / (0.05 * uVH)));
  }
  // the two together: maxima, the sheets' own fades thinning them (their foam tears away rather than going pale)
  Swash w = swashNone();
  w.film = max(sw.film * sheetK, sc.film * clickK);
  w.sumE = sw.sumE * sheetK + sc.sumE * clickK;
  w.sumW = sw.sumW * sheetK + sc.sumW * clickK;
  w.wetness = max(sw.wetness * sheetK, sc.wetness * clickK);
  w.edgeFoam = max(sw.edgeFoam * sheetK, sc.edgeFoam * clickK);
  // (the white water up the sand rides in a band behind the front, thinner than the passage's (seen this close its
  // grain would be clumps), and only while there is a body of it: its last thin traces would be loose chips)
  w.upFoam = max(sw.upFoam * sheetK, sc.upFoam * clickK);
  w.upFoam *= 0.55 * smoothstep(0.12, 0.4, w.upFoam) * exp(-max(sheetEOf(w) - s, 0.0) / (0.1 * R0));
  w.backLace = max(sw.backLace * sheetK, sc.backLace * clickK);
  w.wrack = max(sw.wrack * sheetK, sc.wrack * clickK);
  w.sheen = max(sw.sheen * sheetK, sc.sheen * clickK);
  float cov = max(smoothstep(0.0, 0.05, sw.film) * sheetK, smoothstep(0.0, 0.05, sc.film) * clickK);

  // the lower beach stays damp between the sheets, wetter toward the water; toward the foot, plain damp sand
  float damp = 0.42 * (1.0 - smoothstep(0.3, 2.0, s / R0)) * envTop * footK;
  float footDamp = 0.45 * smoothstep(uEnv.y - 300.0, uEnv.z, p.y) * footK;
  float wet = max(max(w.wetness, damp), footDamp);
  float wetK = smoothstep(0.0, 1.0, wet);

  vec3 E = vec3(0.0);
  float m = 1.0;
  // wet sand: the ground's own colour, cooler and a little darker, glistening where the water has just left
  over(E, m, P_wet, 0.30 * wetK);
  dim(E, m, 1.0 - 0.05 * wetK);
  over(E, m, P_hi, 0.22 * w.sheen + 0.06 * wetK * wetK * NL(p / 1600.0).b);

  // the water's surface: a fine wind ripple drifting on it (two trains, about 30 and 55 CSS px), and the pointer's
  // trail of rings
  vec2 q1 = rot(0.42) * (p + vec2(t * 6.0, -t * 11.0)) / 1440.0, q2 = rot(-0.35) * (p + vec2(-t * 4.0, -t * 8.0)) / 2640.0;
  float e1 = 2.0 / 1440.0, e2 = 2.0 / 2640.0;
  float a0 = NL(q1).b, ax = NL(q1 + vec2(e1, 0.0)).b, ay = NL(q1 + vec2(0.0, e1)).b;
  float b0 = NL(q2 + 0.3).b, bx = NL(q2 + 0.3 + vec2(e2, 0.0)).b, by = NL(q2 + 0.3 + vec2(0.0, e2)).b;
  vec2 slope = rot(-0.42) * vec2(ax - a0, ay - a0) * 0.9 + rot(0.35) * vec2(bx - b0, by - b0) * 1.4;
  vec2 rings = vec2(0.0);
  for (int i = 0; i < ${MAX_RIP}; i++){
    vec4 r = uRip[i];
    float age = t - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.2) continue;
    vec2 dv = p - r.xy;
    float dist = length(dv);
    float x = dist - (60.0 * age + 2.0);                           // the ring spreads at 60 CSS px/s
    float env = exp(-x * x / 196.0) * exp(-age / 0.55) * smoothstep(0.0, 0.08, age) * r.w;
    rings += dv / max(dist, 1.0) * sin(x / 10.0 * TAU) * env * 0.45;
  }
  float waterW = max(cov, 0.65 * wetK);
  slope = slope * cov + rings * waterW;
  vec3 nrm = normalize(vec3(-slope, 1.0));
  vec3 Ls = normalize(vec3(-0.35, -0.62, 0.7));                  // the sun to the north-north-west, as on the sand
  float lam = dot(nrm, Ls) - Ls.z;

  // the sheet: thin and glassy, turquoise where it is deeper, a little caustic light on the sand under it
  vec2 ca = rot(0.2) * (p + vec2(t * 3.0, t * 5.0)), cb = rot(-0.9) * (p - vec2(t * 4.0, -t * 2.0));
  float cst = pow(1.0 - abs(NL(ca / (0.16 * uVH)).b + NL(cb / (0.21 * uVH)).b - 1.0), 8.0);
  // its depth is uneven: shallower and deeper patches carried with it
  float mott = 0.7 + 0.6 * NL(vec2(p.x, s - sheetEOf(w) * 0.85) / (0.12 * uVH) + 0.4).r;
  over(E, m, P_sheet, (0.09 + 0.3 * clamp(w.film * mott, 0.0, 1.0)) * cov);
  over(E, m, P_hi, cov * 0.16 * cst);
  // white water trailing behind the front as it runs, drawn out along the flow into streaks
  float behind = max(sheetEOf(w) - s, 0.0);
  vec4 LS = foamPotL(vec2(p.x * 1.3, (s - sheetEOf(w) * 0.85) * 0.6) + vec2(0.23, 0.61) * uVH);
  float trailA = 0.2 * cov * exp(-behind / (0.15 * R0)) * smoothstep(0.0, 40.0, behind);
  float trail = smoothstep(1.0 - trailA, 1.04 - trailA, LS.r * 0.7 + LS.b * 0.3);
  over(E, m, mix(P_foamS, P_foam, 0.6), trail * 0.45);
  // light and shade of the ripples, on the sheet and on the wet sand's film of water
  over(E, m, P_hi, clamp(lam, 0.0, 1.0) * 2.0 * waterW);
  dim(E, m, max(0.0, 1.0 + clamp(lam, -1.0, 0.0) * 1.0 * waterW));

  // foam: white water up the sand, the bubbly leading edge, lace as it draws back, the wrack line
  vec2 sm = vec2(p.x, s - sheetEOf(w) * 0.85);
  // (the lace the backwash leaves, and the wrack, a little fuller than the passage's: on this pale ground they are
  // most of what shows of the water)
  w.backLace = min(1.5 * w.backLace, 1.6);
  w.wrack *= 1.3;
  float psg;
  float foam = swashFoam(w, sm, psg);
  over(E, m, mix(P_foamS, P_foam, 0.45 + 0.55 * psg), foam * 0.9);

  // the rail's ink: over the darkest ground the composite keeps luminance uFloor.w; below that the water is lightened
  // toward pale water (two secant steps along the straight line in the page's values)
  vec3 c0 = E + uFloor.rgb * m;
  float y0 = lumY(c0);
  if (y0 < uFloor.w){
    float y1 = lumY(P_pale);
    float k = clamp((uFloor.w - y0) / max(y1 - y0, 1e-4), 0.0, 1.0);
    float yk = lumY(mix(c0, P_pale, k));
    k = clamp(k + (uFloor.w - yk) / max(y1 - yk, 1e-4) * (1.0 - k), 0.0, 1.0);
    over(E, m, P_pale, k);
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
  /** section-local CSS px: the band's top, where the wet is full, where the damp starts to go, and the band's foot */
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
  const pinT = /(?:^|,)t:([\d.]+)/.exec(q);
  const still = o.still || /still/.test(q);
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
  const rail = room.querySelector(':scope > .rail');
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
  let sync = false;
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
  let t = pinT ? parseFloat(pinT[1]) : 40;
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
  let band: { unit: number; top: number; H: number; W: number; pageTop: number; left: number; rects: Float32Array; nRect: number; env: [number, number, number, number]; shore: number; swash: [number, number, number] } | null = null;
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
  const measure = () => {
    const labels = [...sec.querySelectorAll<HTMLElement>(':scope > .visit__label--sub')];
    const wl = labels.find((l) => /water/i.test(l.textContent ?? '')) ?? labels[1];
    const cl = labels.find((l) => /clifftop/i.test(l.textContent ?? '')) ?? labels[2];
    if (!wl || !cl) return;
    const rr = room.getBoundingClientRect();
    const sr = sec.getBoundingClientRect();
    const wr = wl.getBoundingClientRect();
    const cr = cl.getBoundingClientRect();
    const top = Math.round(wr.top - rr.top - PRE);
    const H = Math.round(cr.top - rr.top) - top;
    const W = room.clientWidth;
    const stages = [...sec.querySelectorAll<HTMLElement>('[data-photo] .photo__stage, .flip__stage')].map((e) => e.getBoundingClientRect());
    const key = `${W}x${H}@${top}|${window.innerHeight}|${stages.map((r) => `${Math.round(r.left)},${Math.round(r.top - rr.top)},${Math.round(r.width)},${Math.round(r.height)}`).join(';')}`;
    if (key === measured || H < 200) return;
    measured = key;
    VH = window.innerHeight;
    // the photographs over the band, inset a little (nothing is drawn under them)
    const rects = new Float32Array(MAX_RECT * 4);
    let n = 0;
    for (const r of stages) {
      const y0 = r.top - rr.top - top;
      const y1 = y0 + r.height;
      if (y1 < 0 || y0 > H || r.width < 40 || r.height < 40 || n >= MAX_RECT) continue;
      rects.set([r.left - rr.left + 3, y0 + 3, r.right - rr.left - 3, y1 - 3], n * 4);
      n++;
    }
    const shore = H - SHORE_UP;
    const unit = UNIT_SPANS * (shore - TOP_RAMP);
    const R0 = REACH_UNITS * unit;
    band = {
      unit,
      top,
      H,
      W,
      pageTop: rr.top + window.scrollY + top,
      left: rr.left,
      rects,
      nRect: n,
      env: [TOP_RAMP, H - FADE_FROM, H - DAMP_FROM, H],
      shore,
      swash: [R0, (2 * R0) / (TUP_S * TUP_S), (2 * R0) / (TDOWN_S * TDOWN_S)],
    };
    host.style.top = `${top}px`;
    host.style.height = `${H}px`;
    sizeCanvas();
    drawnKey = '';
    stillDrawn = false;
    const st = top - (sr.top - rr.top);
    o.onBand?.({ top: st, full: st + TOP_RAMP, fade: st + H - DAMP_FROM, bottom: st + H });
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(measure));
  // the section and everything in it, and the room (anything above the coast changing size moves the band)
  ro.observe(sec);
  ro.observe(room);
  for (const c of sec.children) ro.observe(c);
  measure();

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
    g.uniform1f(U('uVH'), b.unit);
    g.uniform1f(U('uTime'), t);
    g.uniform1f(U('uPeriod'), o.periodS);
    g.uniform2f(U('uRes'), canvas.width, canvas.height);
    g.uniform1f(U('uScale'), canvas.width / b.W);
    g.uniform2f(U('uBand'), b.W, b.H);
    g.uniform1f(U('uShore'), b.shore);
    g.uniform4f(U('uEnv'), ...b.env);
    g.uniform3f(U('uSwash'), ...b.swash);
    g.uniform4fv(U('uRect'), b.rects);
    g.uniform1i(U('uNRect'), b.nRect);
    g.uniform4fv(U('uClick'), clicks);
    g.uniform4fv(U('uRip'), rip);
    g.uniform4f(U('uFloor'), FLOOR_GROUND[0], FLOOR_GROUND[1], FLOOR_GROUND[2], FLOOR_Y);
    g.uniform1f(U('uStill'), still ? 1 : 0);
    g.uniform1f(U('uFrame'), frameNo++);
    g.uniform3f(U('P_wet'), ...COL.wet);
    g.uniform3f(U('P_sheet'), ...COL.sheet);
    g.uniform3f(U('P_hi'), ...COL.hi);
    g.uniform3f(U('P_foam'), ...COL.foam);
    g.uniform3f(U('P_foamS'), ...COL.foamS);
    g.uniform3f(U('P_pale'), ...COL.pale);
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
    const clock = tr.clock && !pinT;
    const key = `${Math.round(pl.y0)}|${Math.round(pl.y1)}|${canvas.width}x${canvas.height}`;
    const due = !tr.fps || st.now - lastDraw >= 1000 / tr.fps - 3;
    if (clock) {
      if (!due) return;
      t += lastDraw ? Math.min(0.1, (st.now - lastDraw) / 1000) : dt;
    } else if (key === drawnKey) return;
    draw(pl.y0, pl.y1);
    lastDraw = st.now;
    drawnKey = key;
    win.__shallows = { ...(win.__shallows ?? {}), ready: true, t, tier, size: [canvas.width, canvas.height], scale, rows: [Math.round(pl.y0), Math.round(pl.y1)], frame: frameNo, band: band ? [band.top, band.H] : null };
  }

  gov.onChange((tr) => {
    if (dead) return;
    tier = tr;
    sizeCanvas();
  });

  // ---- play: a click on the wet sand sends a sheet there; the pointer drawn slowly over the water leaves rings
  const NOT_GROUND = 'a,button,input,select,textarea,summary,label,[role="button"],[tabindex],figure,img,picture,video,canvas,svg,p,li,dd,dt,h1,h2,span,dialog,[data-photo],[data-flipbook],.flip,.photo';
  const isGround = (el: EventTarget | null) => el instanceof Element && !!el.closest('.room') && !el.closest(NOT_GROUND);
  const toBand = (cx: number, cy: number) => (band ? { x: cx - band.left, y: cy + window.scrollY - band.pageTop } : null);
  const sendSheet = (cx: number, cy: number) => {
    const b = toBand(cx, cy);
    if (!band || !b || b.y < 0.05 * VH || b.y > band.H - DAMP_FROM) return false;
    // it starts at the band's foot, or a little below the screen's foot if that is higher
    const foot = toBand(cx, window.innerHeight + 140)!.y;
    const s0 = Math.max(0, band.shore - Math.min(band.shore, foot));
    clicks.set([b.x, b.y, t, s0 > 1 ? s0 : 0], (clickN % MAX_CLICK) * 4);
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
      if (still || failed || !T().clock || pinT) return false;
      return place(st).vis;
    },
    destroy() {
      dead = true;
      ro.disconnect();
      window.removeEventListener('click', onClick);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      host.remove();
      o.onBand?.(null);
    },
  };
}
