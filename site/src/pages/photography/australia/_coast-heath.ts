// The heath under the coast's Clifftop group (driven by _coast.ts): from where the shallows end (THE CLIFFTOP's label) to
// the gull's cameo strip above the last row, the ground is the clifftop seen from above, low heath and tussock grass,
// and the wind passes over it. Jack, October 3: the water ends at the cliffs, and that section needed its own background; generated, like the sea, not illustrated.
//
// - The grass: one tile of blades (BLADE_TILE CSS px, computed once on idle time): tussocks, each a plant of blades
//   radiating from its crown and leaning downwind, loose grass between them laid along the wind, and a few low shrubs
//   of short leaves. Rasterised in JS with a height test (the highest blade at a texel is the one seen from above):
//   red is the height (0 the ground between the blades, 1 a tussock's tips), green each blade's own threshold for
//   showing its underside, blue its tone, alpha the tussocks' crowns (where the heath starts first at its edges). The
//   tile's x axis is laid along the wind's bearing, so every blade's lay is the record's.
// - The colours: the photographs' own (content.json swatches of Untitled-10, -11 and -19: the olive and the sage of
//   the heath, the straw of the dry grass, the olive-brown under it), paled toward the room's day ground so the rail's
//   small ink (#574b3b) keeps 4.5:1: nothing here goes below luminance FLOOR_Y (the ink needs 0.507), the blades'
//   undersides and the gusts' sheen only lighten.
// - The wind: the Open-Meteo ECMWF IFS 10 m wind modelled for 2 pm (the record the sand's ripples run across: from
//   199°, 2.96 m/s, about 7 mph). The gusts travel downwind (toward 19°, up the screen and a little right) at that
//   speed brought down to the height of the grass (CANOPY: the log wind profile over short grass, from 10 m down to
//   about half a metre, and gust fronts running a little faster than the mean there) on a ground drawn at about a
//   centimetre to the CSS px (PX_PER_M): about 180 CSS px a second. A gust is a moving field (two layers of noise
//   drifting at slightly different speeds, so the pattern changes as it travels, broader across the wind than along
//   it, under a slower envelope of gust trains and lulls): where it passes the blades lie over, their tips moving
//   downwind, and blade by blade they show their paler side. Nothing is periodic in what is seen.
// - Play (the coast's ice and swash): the pointer drawn through the grass parts it, a short wake behind it that springs
//   back (a little past upright, then still) in about a second; a click or tap anywhere on the heath's ground (never on
//   a photograph, a link or text) sends one gust out from that point, which rolls away downwind and fades.
// - Layering: one canvas in the room under the rail and the column (after the shallows), so the photographs' sun
//   shadows (_coast-sand.ts, in the column) fall on it; nothing is drawn under a photograph. It eases in over
//   TOP_RAMP below the shallows' foot (tussocks first, then the grass between them) and gives way to sand the same way
//   above the gull's cameo strip, so the gull stands on sand and the section's foot hands over to the fog as before;
//   the sand's wind ripples yield over it (onBand). Its opacity follows the ground's share of day, as the living
//   ground's fields do.
// - Cost: one WebGL canvas the heath's size, at most BUDGET_PX canvas pixels whatever the window and the pixel ratio,
//   drawn only while on screen and only its rows on screen (scissored), on the room's frame loop so the governor
//   (components/room/governor.ts) measures it: the scale first, then 30 fps, and at the last tier a still frame.
//   Prepared (the tiles, the program) on idle time once it is within a few screens.
// - Phones (under 960 px) and reduced motion: one still frame, no play.
//
// Debug: ?heath=off; ?heath=still; ?heath=gust (the clock pinned with a gust train passing: the envelope held full);
// ?heath=t:30 (pin the clock); window.__heath (state; __heath.click(x, y) sends a gust from that viewport point,
// __heath.wake(x0, y0, x1, y1) draws the pointer through the grass between two viewport points).
import { governor } from '../../../components/room/governor';
import type { LayerState } from '../../../components/room/layers';

export interface AirHour {
  utc: string;
  wind_speed_10m: number;
  wind_direction_10m: number;
}

/** canvas pixels for the whole heath, whatever the window and the pixel ratio */
const BUDGET_PX = 2e6;
/** the blade tile's period (CSS px; one texel per CSS px) */
const BLADE_TILE = 1024;
/** the noise tile (texels; sampled at large scales, magnified) */
const NOISE_TILE = 256;
/** the heath comes in over this much below the shallows' foot, and gives way to sand over BOT_RAMP above the gull's
 *  cameo strip (to BOT_GAP above it) (CSS px) */
const TOP_RAMP = 260;
const BOT_RAMP = 300;
const BOT_GAP = 24;
/** the ground's scale (CSS px per metre) and the share of the 10 m wind the gusts travel at in the grass */
const PX_PER_M = 100;
const CANOPY = 0.6;
/** how far a full gust lays the tallest tips over (CSS px), a clicked gust, and the pointer's wake */
const LEAN_GUST = 5.5;
const LEAN_CLICK = 7;
const LEAN_WAKE = 10;
/** the least luminance the heath may have anywhere (the rail's #574b3b needs 0.507 for 4.5:1) */
const FLOOR_Y = 0.53;
/** rows drawn beyond the screen's edges, as a share of its height */
const MARGIN = 0.12;
/** the wake's life (s) and the trail's capacity (points at least TRAIL_DT apart: TRAIL_N * TRAIL_DT > WAKE_S) */
const WAKE_S = 1.4;
const TRAIL_N = 48;
const TRAIL_DT = 0.031;
const MAX_RECT = 16;
const MAX_BURST = 4;
const BURST_S = 5;
/** the clock's start, and the moment the still frame and ?heath=gust show */
const T0 = 20;
const T_STILL = 31;
const TIERS: { scale: number; fps: number; still: boolean }[] = [
  { scale: 1, fps: 0, still: false },
  { scale: 0.85, fps: 0, still: false },
  { scale: 0.7, fps: 30, still: false },
  { scale: 0.6, fps: 30, still: false },
  { scale: 0.6, fps: 0, still: true },
];

type RGB = [number, number, number];
/** OKLCH to sRGB (0..1) */
function oklch(L: number, C: number, h: number): RGB {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const enc = (x: number) => {
    const v = Math.min(1, Math.max(0, x));
    return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  };
  return [enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
/** The heath's colours: the photographs' hues and chromas (content.json swatches), at the ground's lightness.
 *  shade: under the blades, Untitled-10's #434335 and Untitled-19's #3d3f2f (olive-brown, h 107 to 113);
 *  shrub: Untitled-19's #5a5f44 (h 116); sage: Untitled-11's #505c49 (h 134); olive: Untitled-10's #68654f (h 101);
 *  straw: Untitled-10's #9d947d (h 89, taken a little toward the olive); under: the blades' paler side, silvered. */
const PAL = {
  shade: oklch(0.816, 0.024, 112),
  shrub: oklch(0.842, 0.036, 120),
  sage: oklch(0.86, 0.03, 134),
  olive: oklch(0.866, 0.034, 106),
  straw: oklch(0.882, 0.034, 95),
  under: oklch(0.93, 0.018, 112),
};

const VS = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uBlade;   // the blade tile (BLADE_TILE CSS px, its x axis downwind): height, threshold, tone, crowns
uniform sampler2D uNoise;   // smooth periodic noise, four channels, each equalised to an even spread over 0..1
uniform vec2 uRes;          // the canvas (px)
uniform vec2 uScale;        // canvas px per CSS px (x, y)
uniform vec4 uEnv;          // the heath eases in over [0, x] and gives way over [z, w] (CSS px from its top)
uniform vec3 uWind;         // downwind, a unit vector on the screen (y down); the gusts' speed (CSS px/s)
uniform float uTime;
uniform float uPlay;        // the play's own clock (the wake, a clicked gust): it runs while they play, the wind pinned or not
uniform float uPin;         // the gust trains' envelope held at this value (debug), or -1
uniform vec4 uRect[${MAX_RECT}];
uniform int uNRect;
uniform vec4 uTrail[${TRAIL_N}];  // the pointer's path: x, y (CSS px), time (s), stroke (points of one stroke join)
uniform int uNTrail;
uniform vec4 uTrailBox;     // its bounds, with the wake's width
uniform vec4 uBurst[${MAX_BURST}];  // a clicked gust: x, y (CSS px), start (s), strength (<= 0: none)
uniform vec3 C_shade, C_shrub, C_sage, C_olive, C_straw, C_under;
uniform float uFloorY;
out vec4 o;

const float TILE = ${BLADE_TILE.toFixed(1)};
float lumY(vec3 c){
  vec3 l = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  return dot(l, vec3(0.2126, 0.7152, 0.0722));
}
vec3 toneCol(float k){
  // sage, the shrubs' olive-green, olive, straw: neighbours in tone are near in colour
  k = clamp(k, 0.0, 1.0);
  if (k < 0.3) return mix(C_sage, C_shrub, k / 0.3);
  if (k < 0.65) return mix(C_shrub, C_olive, (k - 0.3) / 0.35);
  return mix(C_olive, C_straw, (k - 0.65) / 0.35);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;   // CSS px from the heath's top left
  for (int i = 0; i < ${MAX_RECT}; i++){
    if (i >= uNRect) break;
    vec4 r = uRect[i];
    if (p.x > r.x && p.x < r.z && p.y > r.y && p.y < r.w){ o = vec4(0.0); return; }
  }
  float e = min(clamp(p.y / uEnv.x, 0.0, 1.0), 1.0 - clamp((p.y - uEnv.z) / (uEnv.w - uEnv.z), 0.0, 1.0));
  if (e <= 0.0){ o = vec4(0.0); return; }
  float t = uTime;
  vec2 d = uWind.xy;
  vec2 nr = vec2(-d.y, d.x);
  float c = uWind.z;
  // the blade frame: along the wind, across it
  vec2 bf = vec2(dot(p, d), dot(p, nr));
  vec2 buv = bf / TILE;
  // (a little sharper than the mip chain would choose: the blades are a few canvas px wide)
  vec2 gx = dFdx(buv) * 0.7, gy = dFdy(buv) * 0.7;

  // the gusts: two layers carried downwind at slightly different speeds (so they change as they travel), much broader
  // across the wind than along it (fronts), under the gust trains' slower envelope (lulls between)
  float sm = bf.x - c * t;
  float g1 = texture(uNoise, vec2(sm / 1000.0, bf.y / 3600.0)).r;
  float g2 = texture(uNoise, vec2((bf.x - 0.8 * c * t) / 700.0 + 0.37, bf.y / 1600.0 + 0.61)).g;
  float env = texture(uNoise, vec2((bf.x - 0.9 * c * t) / 9000.0 + 0.13, bf.y / 26000.0 + 0.29)).b;
  // (and the fronts break up along their length, so no two are alike)
  float brk = texture(uNoise, vec2((bf.x - 0.9 * c * t) / 2600.0 + 0.53, bf.y / 2000.0 + 0.17)).a;
  float E = uPin >= 0.0 ? uPin : smoothstep(0.3, 0.75, env);
  float G = smoothstep(0.6, 0.88, 0.55 * g1 + 0.45 * g2 + 0.14 * (E - 0.5)) * (0.12 + 0.88 * E) * smoothstep(0.15, 0.55, brk);

  // a clicked gust: a front running out from the point, its centre carried downwind, stronger on its downwind side,
  // fading as it goes
  float Gc = 0.0;
  vec2 Lc = vec2(0.0);
  for (int i = 0; i < ${MAX_BURST}; i++){
    vec4 B = uBurst[i];
    if (B.w <= 0.0) continue;
    float age = uPlay - B.z;
    if (age < 0.0 || age > ${BURST_S.toFixed(1)}) continue;
    vec2 dv = p - (B.xy + d * c * age);
    float dist = length(dv);
    vec2 dir = dv / max(dist, 1.0);
    float r = 14.0 + 300.0 * (1.0 - exp(-age / 1.1));
    float w = 24.0 + 36.0 * age;
    float wob = (texture(uNoise, vec2(atan(dir.y, dir.x) * 0.15915 + B.z * 0.173, B.x * 0.0007 + age * 0.03)).a - 0.5) * 0.4 * r;
    float x = (dist - r - wob) / w;
    float amp = B.w * 2.2 * smoothstep(0.0, 0.15, age) * exp(-age / 1.6);
    float g = amp * (0.25 + 0.75 * smoothstep(-0.5, 0.9, dot(dir, d))) * exp(-x * x);
    Gc = max(Gc, g);
    Lc += (0.7 * dir + 0.5 * d) * g;
  }

  // the pointer's wake: the grass pushed aside from its path (the ground showing in the parting), springing back a
  // little past upright, then still
  vec2 Lw = vec2(0.0);
  float gap = 0.0, wflip = 0.0;
  if (uNTrail > 1 && p.x > uTrailBox.x && p.x < uTrailBox.z && p.y > uTrailBox.y && p.y < uTrailBox.w){
    // the parting's width wanders (a hand through grass is not a ruler)
    float wid = 8.0 + 7.0 * texture(uNoise, p / 260.0 + vec2(0.31, 0.83)).a;
    for (int i = 1; i < ${TRAIL_N}; i++){
      if (i >= uNTrail) break;
      vec4 A = uTrail[i - 1], Bq = uTrail[i];
      if (A.w != Bq.w) continue;
      vec2 ab = Bq.xy - A.xy;
      float k = clamp(dot(p - A.xy, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
      vec2 dv = p - (A.xy + ab * k);
      float dist = length(dv);
      if (dist > 50.0) continue;
      float age = uPlay - mix(A.z, Bq.z, k);
      if (age < 0.0 || age > ${WAKE_S.toFixed(2)}) continue;
      float sp = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.3, 0.8, age))
               - 0.18 * smoothstep(0.55, 0.85, age) * (1.0 - smoothstep(0.9, ${WAKE_S.toFixed(2)}, age));
      float u = dist / wid;
      float push = u * exp(0.5 - 0.5 * u * u) * (1.0 - smoothstep(38.0, 50.0, dist));
      Lw += dv / max(dist, 0.5) * sp * push;
      gap = max(gap, max(sp, 0.0) * exp(-u * u * 1.3));
      wflip = max(wflip, abs(sp) * push);
    }
    float lw = length(Lw);
    if (lw > 1.0) Lw /= lw;
  }

  // the lean: the tips move furthest (the tile's height), so the blades lie over and lengthen downwind; two steps
  // toward the blade part that now lies over this point
  vec2 L = d * (G * ${LEAN_GUST.toFixed(1)}) + Lc * ${LEAN_CLICK.toFixed(1)} + Lw * ${LEAN_WAKE.toFixed(1)};
  vec2 Lb = vec2(dot(L, d), dot(L, nr)) / TILE;
  float h0 = textureGrad(uBlade, buv, gx, gy).r;
  float h1 = textureGrad(uBlade, buv - Lb * h0, gx, gy).r;
  vec4 b = textureGrad(uBlade, buv - Lb * h1, gx, gy);
  float h = b.r;

  // the heath's patches (page-anchored): where the tone runs toward sage and where toward straw
  float pt = texture(uNoise, p / 3400.0 + vec2(0.71, 0.23)).a;
  float tone = b.b + (pt - 0.5) * 0.4;
  // a blade is its colour along its length, a touch darker low down; the ground between the blades is the shade
  // (each blade a little lighter or darker than its neighbours: its own threshold doubles as its shade)
  vec3 blade = mix(toneCol(tone), C_shade, 0.35 * (1.0 - smoothstep(0.1, 0.7, h)) + 0.3 * (0.5 - b.g));
  blade = mix(blade, C_straw, 0.1 * smoothstep(0.6, 1.0, h));               // the tips catch the light
  vec3 col = mix(C_shade, blade, smoothstep(0.02, 0.09, h));
  // laid over, blade by blade the paler side shows (the blade's own colour, silvered): the tallest first
  float Gt = clamp(G + Gc + 0.8 * wflip, 0.0, 1.3);
  float flip = max(smoothstep(b.g - 0.09, b.g + 0.09, Gt * (0.35 + 0.75 * h)), smoothstep(0.25, 0.7, wflip)) * smoothstep(0.02, 0.12, h);
  col = mix(col, mix(blade, C_under, 0.8), 0.9 * flip);
  col = mix(col, C_under, 0.12 * smoothstep(0.15, 0.9, Gt) + 0.12 * smoothstep(0.2, 1.2, Gc));  // the gust's sheen as a whole
  col = mix(col, C_shade, 0.7 * gap * (1.0 - 0.6 * smoothstep(0.4, 0.9, h)));  // the parting
  // the ink's floor
  float y = lumY(col);
  if (y < uFloorY) col = mix(col, C_under, clamp((uFloorY - y) / max(lumY(C_under) - y, 1e-4), 0.0, 1.0));

  // at its edges the heath thins out into the sand: the tussocks' crowns and the tall blades first
  float a = smoothstep(0.2, 0.8, e * 1.6 - 0.3 + 0.45 * (b.a - 0.5) + 0.25 * (h - 0.4));
  o = vec4(col * a, a);
}`;

// ---- the tiles, computed in JS on idle time ----

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
/** a slice of work: true once SLICE_MS have passed since the slice began (then the generator yields and a new one starts) */
const SLICE_MS = 3;
let sliceAt = 0;
const sliceOver = () => performance.now() - sliceAt > SLICE_MS;
const newSlice = () => {
  sliceAt = performance.now();
};

interface Blade {
  x: number;
  y: number;
  ang: number;
  len: number;
  w: number; // half-width at the base (px)
  h0: number;
  h1: number;
  bend: number; // the tip's bend downwind, as a share of the length
  g: number; // underside threshold
  tone: number;
}

/** The blade tile: RGBA bytes, BLADE_TILE square. A generator: yields between chunks. */
function* bakeBlades(out: { data: Uint8Array | null }): Generator<void, void, void> {
  const N = BLADE_TILE;
  const r = rng(7121);
  const H = new Float32Array(N * N); // the height seen from above (0: the ground)
  const G = new Uint8Array(N * N);
  const B = new Uint8Array(N * N);
  const blades: Blade[] = [];
  newSlice();
  // loose grass, laid along the wind, low
  for (let i = 0; i < 34000; i++) {
    if ((i & 255) === 255 && sliceOver()) {
      yield;
      newSlice();
    }
    const len = 9 + r() * 17;
    blades.push({ x: r() * N, y: r() * N, ang: gauss(r) * 0.38, len, w: 0.7 + r() * 0.5, h0: 0.1 + r() * 0.1, h1: 0.42 + r() * 0.18, bend: 0.05 + r() * 0.08, g: r(), tone: 0.25 + r() * 0.72 });
  }
  // low shrubs: clusters of short leaves, any way round, a little higher than the grass
  for (let k = 0; k < 34; k++) {
    const cx = r() * N;
    const cy = r() * N;
    const rad = 22 + r() * 34;
    const tone = 0.18 + r() * 0.12;
    // sprigs of small leaves, each leaf at its own height (so the shrub is a texture of light and shade, not a blot)
    for (let i = 0; i < rad * 2.2; i++) {
      const a = r() * Math.PI * 2;
      const q = Math.sqrt(r()) * rad;
      const hl = 0.22 + r() * 0.4 - (q / rad) * 0.12;
      blades.push({ x: cx + Math.cos(a) * q * 1.3, y: cy + Math.sin(a) * q, ang: r() * Math.PI * 2, len: 3.5 + r() * 4, w: 0.8 + r() * 0.6, h0: hl, h1: hl + 0.05, bend: 0, g: r(), tone: tone + (r() - 0.5) * 0.14 });
    }
  }
  // tussocks: one plant each, blades radiating from the crown and leaning downwind, the tallest tips over all
  const crowns: [number, number, number][] = [];
  for (let k = 0; k < 230; k++) {
    const cx = r() * N;
    const cy = r() * N;
    const R = 16 + r() * 22;
    crowns.push([cx, cy, R]);
    // (the tussock grass of these cliffs is a grey-green: sage to the shrubs' olive-green)
    const tone = r() * 0.45;
    const nb = Math.round(R * 0.85);
    for (let i = 0; i < nb; i++) {
      // a direction combed downwind (the tile's +x), a few across it
      const ra = r() * Math.PI * 2;
      const vx = Math.cos(ra) + 1.6;
      const vy = Math.sin(ra);
      const q = r() * R * 0.45;
      const qa = r() * Math.PI * 2;
      blades.push({ x: cx + Math.cos(qa) * q, y: cy + Math.sin(qa) * q, ang: Math.atan2(vy, vx) + gauss(r) * 0.12, len: R * (0.9 + r() * 0.8), w: 0.75 + r() * 0.5, h0: 0.3 + r() * 0.14, h1: 0.72 + r() * 0.28, bend: 0.08 + r() * 0.12, g: r(), tone: tone + (r() - 0.5) * 0.22 });
    }
  }
  yield;
  newSlice();
  // rasterise: discs stamped along each blade's curved centreline, the highest wins
  for (let bi = 0; bi < blades.length; bi++) {
    const b = blades[bi];
    const ux = Math.cos(b.ang);
    const uy = Math.sin(b.ang);
    // the tip bends downwind (+x), more toward its end
    const steps = Math.max(4, Math.ceil(b.len / 0.6));
    const gb = Math.round(b.g * 255);
    const tb = Math.round(Math.min(1, Math.max(0, b.tone)) * 255);
    for (let si = 0; si <= steps; si++) {
      const s = si / steps;
      const x = b.x + ux * b.len * s + b.bend * b.len * s * s * (1 - Math.abs(uy) * 0.3);
      const y = b.y + uy * b.len * s;
      const rad = b.w * (1 - 0.82 * s) + 0.22;
      const hc = b.h0 + (b.h1 - b.h0) * s;
      const x0 = Math.floor(x - rad);
      const x1 = Math.ceil(x + rad);
      const y0 = Math.floor(y - rad);
      const y1 = Math.ceil(y + rad);
      for (let py = y0; py <= y1; py++) {
        const dy = py + 0.5 - y;
        const wy = ((py % N) + N) % N;
        for (let px = x0; px <= x1; px++) {
          const dx = px + 0.5 - x;
          const q2 = (dx * dx + dy * dy) / (rad * rad);
          if (q2 > 1) continue;
          // a blade is a little higher along its midrib than at its edges
          const hh = hc + 0.04 * (1 - q2);
          const i = wy * N + (((px % N) + N) % N);
          if (hh > H[i]) {
            H[i] = hh;
            G[i] = gb;
            B[i] = tb;
          }
        }
      }
    }
    if ((bi & 31) === 31 && sliceOver()) {
      yield;
      newSlice();
    }
  }
  // the tussocks' crowns, a smooth field (periodic)
  const F = new Float32Array(N * N);
  for (let k = 0; k < crowns.length; k++) {
    const [cx, cy, R] = crowns[k];
    if (sliceOver()) {
      yield;
      newSlice();
    }
    const s = R * 0.75;
    const ext = Math.ceil(s * 2.5);
    for (let py = Math.floor(cy - ext); py <= cy + ext; py++) {
      const wy = ((py % N) + N) % N;
      const dy = py - cy;
      for (let px = Math.floor(cx - ext); px <= cx + ext; px++) {
        const dx = px - cx;
        F[wy * N + (((px % N) + N) % N)] += Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
      }
    }
  }
  yield;
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round(Math.min(1, H[i]) * 255);
    data[i * 4 + 1] = G[i];
    data[i * 4 + 2] = B[i];
    data[i * 4 + 3] = Math.round((1 - Math.exp(-1.6 * F[i])) * 255);
    if ((i & 4095) === 4095 && sliceOver()) {
      yield;
      newSlice();
    }
  }
  out.data = data;
}

/** The noise tile: four channels of smooth periodic value noise (three octaves), each equalised to an even spread. */
function* bakeNoise(out: { data: Uint8Array | null }): Generator<void, void, void> {
  const N = NOISE_TILE;
  const hash = (x: number, y: number, s: number) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const vnoise = (u: number, v: number, p: number, s: number) => {
    const x = u * p;
    const y = v * p;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const w = (i: number) => ((i % p) + p) % p;
    const a = hash(w(ix), w(iy), s);
    const b = hash(w(ix + 1), w(iy), s);
    const c = hash(w(ix), w(iy + 1), s);
    const d = hash(w(ix + 1), w(iy + 1), s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const data = new Uint8Array(N * N * 4);
  const vals = new Float32Array(N * N);
  const BINS = 4096;
  const hist = new Float64Array(BINS);
  newSlice();
  for (let ch = 0; ch < 4; ch++) {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const u = i / N;
        const v = j / N;
        let t = 0;
        let amp = 0.5;
        let sum = 0;
        for (let o = 0; o < 3; o++) {
          t += amp * vnoise(u, v, 8 << o, 101 + ch * 31 + o * 7);
          sum += amp;
          amp *= 0.5;
        }
        vals[j * N + i] = t / sum;
      }
      if (sliceOver()) {
        yield;
        newSlice();
      }
    }
    // equalise: each value becomes its share of the values below it (an even spread over 0..1; the field stays
    // smooth, its order kept), through a fine histogram
    hist.fill(0);
    for (let i = 0; i < N * N; i++) hist[Math.min(BINS - 1, Math.floor(vals[i] * BINS))]++;
    for (let k = 1; k < BINS; k++) hist[k] += hist[k - 1];
    for (let i = 0; i < N * N; i++) {
      const k = Math.min(BINS - 1, Math.floor(vals[i] * BINS));
      const below = k ? hist[k - 1] : 0;
      // within a bin, spread linearly by the value's place in it
      const f = vals[i] * BINS - k;
      data[i * 4 + ch] = Math.round(((below + f * (hist[k] - below)) / (N * N)) * 255);
    }
    yield;
    newSlice();
  }
  out.data = data;
}

// ---- the heath ----

export interface HeathBand {
  /** section-local CSS px: where the heath starts, where it is full, where it starts to give way, and where it ends */
  top: number;
  full: number;
  fade: number;
  bottom: number;
}

export function mountHeath(o: {
  room: HTMLElement;
  section: HTMLElement;
  /** the coast's hourly air records (Open-Meteo): the 2 pm hour sets the wind */
  air: AirHour[];
  still: boolean;
  /** the heath's band, for the sand's ripples to yield to it (section-local px), or null */
  onBand?: (b: HeathBand | null) => void;
}) {
  const q = new URLSearchParams(location.search).getAll('heath').join(',');
  const none = { frame() {}, wants: () => false, destroy() {} };
  if (/off/.test(q)) return none;
  const pinT = /(?:^|,)t:([\d.]+)/.exec(q);
  const gustPin = /gust/.test(q);
  const still = o.still || /still/.test(q);
  const room = o.room;
  const sec = o.section;

  // the record: the 2 pm hour (03:00 UTC), as the sand's ripples and the colophon use
  const hr = o.air.find((h) => h.utc === '2026-03-17T03:00:00Z');
  const fromDeg = hr?.wind_direction_10m ?? 199;
  const speed = hr?.wind_speed_10m ?? 2.96;
  const toRad = ((fromDeg + 180) * Math.PI) / 180; // the bearing it blows toward
  const wind: [number, number, number] = [Math.sin(toRad), -Math.cos(toRad), speed * CANOPY * PX_PER_M];

  const host = document.createElement('div');
  host.className = 'au-heath';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;opacity:0;transition:opacity 1.2s ease;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  canvas.width = canvas.height = 1;
  host.appendChild(canvas);
  // under the rail and the column (z-index 1 and 2), over the living ground's fields and the shallows
  const rail = room.querySelector(':scope > .rail');
  if (rail) room.insertBefore(host, rail);
  else room.prepend(host);

  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) {
    host.remove();
    return none;
  }
  const win = window as unknown as { __heath?: Record<string, unknown> };
  const gov = governor();
  let tier = gov.tier;
  const T = () => TIERS[Math.min(TIERS.length - 1, Math.max(0, tier))];

  // ---- the program and the tiles, prepared on idle time
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  let bladeTex: WebGLTexture | null = null;
  let noiseTex: WebGLTexture | null = null;
  let prog: WebGLProgram | null = null;
  let U: (n: string) => WebGLUniformLocation | null = () => null;
  const upload = (data: Uint8Array, n: number, mips: boolean) => {
    const g = gl!;
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, n, n, 0, g.RGBA, g.UNSIGNED_BYTE, data);
    if (mips) g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, mips ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.REPEAT);
    return tex;
  };
  function* prepare(): Generator<void, void, void> {
    const g = gl!;
    const vs = g.createShader(g.VERTEX_SHADER)!;
    g.shaderSource(vs, VS);
    g.compileShader(vs);
    const fs = g.createShader(g.FRAGMENT_SHADER)!;
    g.shaderSource(fs, FS);
    g.compileShader(fs);
    const p = g.createProgram()!;
    g.attachShader(p, vs);
    g.attachShader(p, fs);
    g.bindAttribLocation(p, 0, 'aPos');
    g.linkProgram(p);
    const nOut = { data: null as Uint8Array | null };
    yield* bakeNoise(nOut);
    noiseTex = upload(nOut.data!, NOISE_TILE, false);
    yield;
    const bOut = { data: null as Uint8Array | null };
    yield* bakeBlades(bOut);
    bladeTex = upload(bOut.data!, BLADE_TILE, true);
    yield;
    while (par && !g.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) yield;
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error('heath shader: ' + (g.getShaderInfoLog(fs) || g.getProgramInfoLog(p)));
    prog = p;
    const cache = new Map<string, WebGLUniformLocation | null>();
    U = (n: string) => {
      if (!cache.has(n)) cache.set(n, g.getUniformLocation(prog!, n));
      return cache.get(n)!;
    };
    // one draw of a single pixel now, on idle time, so the driver builds its pipeline here and not in a visible frame
    if (band) {
      g.useProgram(prog);
      g.enable(g.SCISSOR_TEST);
      g.scissor(0, 0, 1, 1);
      g.bindBuffer(g.ARRAY_BUFFER, quad);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      g.disable(g.SCISSOR_TEST);
      g.flush();
      yield;
    }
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
      console.error('heath:', e);
      host.remove();
    }
  };
  const pump = () => {
    if (pumping || !prep || dead) return;
    pumping = true;
    ric((d) => {
      pumping = false;
      runPrep(performance.now() + Math.max(3, Math.min(6, d.timeRemaining())));
      pump();
    }, { timeout: 400 });
  };
  const ready = () => !!prog && !failed && !dead;

  // ---- the clock (running only while the heath is drawn), the clicked gusts and the pointer's trail
  let t = pinT ? parseFloat(pinT[1]) : gustPin ? T_STILL : T0;
  let tp = 0;
  const bursts = new Float32Array(MAX_BURST * 4);
  let burstN = 0;
  const trail: { x: number; y: number; t: number; s: number }[] = [];
  const trailU = new Float32Array(TRAIL_N * 4);
  let stroke = 0;
  let last = 0;
  let lastDraw = 0;
  let drawnKey = '';
  let stillDrawn = false;
  let lastSt: { scrollY: number; vh: number } | null = null;

  // ---- the band: measured on layout changes only
  let band: { top: number; H: number; W: number; pageTop: number; left: number; rects: Float32Array; nRect: number; env: [number, number, number, number] } | null = null;
  let measured = '';
  let scale = 1;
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
      stillDrawn = false;
    }
  };
  const measure = () => {
    const labels = [...sec.querySelectorAll<HTMLElement>(':scope > .visit__label--sub')];
    const cl = labels.find((l) => /clifftop/i.test(l.textContent ?? '')) ?? labels[2];
    if (!cl) return;
    const rr = room.getBoundingClientRect();
    const sr = sec.getBoundingClientRect();
    const cr = cl.getBoundingClientRect();
    // the top: the shallows' foot (their band ends at this label; follow it if it moves), else the label
    let top = Math.round(cr.top - rr.top);
    const sh = room.querySelector<HTMLElement>(':scope > .au-shallows');
    if (sh && sh.style.height) {
      const foot = parseFloat(sh.style.top) + parseFloat(sh.style.height);
      if (Number.isFinite(foot) && Math.abs(foot - top) < 600) top = Math.round(foot);
    }
    // the foot: the gull's cameo strip (sand there), else the section's foot
    const cameo = sec.querySelector<HTMLElement>('[data-au-slot="gull-cameo"]');
    const cm = cameo?.getBoundingClientRect();
    const bottom = cm && cm.height > 0 && cm.top > cr.bottom ? Math.round(cm.top - rr.top) : Math.round(sr.bottom - rr.top);
    const H = bottom - top;
    const W = room.clientWidth;
    const stages = [...sec.querySelectorAll<HTMLElement>('[data-photo] .photo__stage, .flip__stage')].map((e) => e.getBoundingClientRect());
    const key = `${W}x${H}@${top}|${window.innerHeight}|${stages.map((r) => `${Math.round(r.left)},${Math.round(r.top - rr.top)},${Math.round(r.width)},${Math.round(r.height)}`).join(';')}`;
    if (key === measured || H < TOP_RAMP + BOT_RAMP) return;
    measured = key;
    const rects = new Float32Array(MAX_RECT * 4);
    let n = 0;
    for (const r of stages) {
      const y0 = r.top - rr.top - top;
      const y1 = y0 + r.height;
      if (y1 < 0 || y0 > H || r.width < 40 || r.height < 40 || n >= MAX_RECT) continue;
      rects.set([r.left - rr.left + 3, y0 + 3, r.right - rr.left - 3, y1 - 3], n * 4);
      n++;
    }
    band = { top, H, W, pageTop: rr.top + window.scrollY + top, left: rr.left, rects, nRect: n, env: [TOP_RAMP, 0, H - BOT_GAP - BOT_RAMP, H - BOT_GAP] };
    host.style.top = `${top}px`;
    host.style.height = `${H}px`;
    sizeCanvas();
    drawnKey = '';
    stillDrawn = false;
    const st = top - (sr.top - rr.top);
    o.onBand?.({ top: st, full: st + TOP_RAMP * 0.8, fade: st + H - BOT_GAP - BOT_RAMP * 0.85, bottom: st + H - BOT_GAP });
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(measure));
  ro.observe(sec);
  ro.observe(room);
  for (const c of sec.children) ro.observe(c);
  const shHost = room.querySelector<HTMLElement>(':scope > .au-shallows');
  if (shHost) ro.observe(shHost);
  measure();

  function draw(y0: number, y1: number) {
    if (!band || !prog) return;
    const b = band;
    const g = gl!;
    g.useProgram(prog);
    g.bindBuffer(g.ARRAY_BUFFER, quad);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, bladeTex);
    g.uniform1i(U('uBlade'), 0);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, noiseTex);
    g.uniform1i(U('uNoise'), 1);
    g.uniform2f(U('uRes'), canvas.width, canvas.height);
    g.uniform2f(U('uScale'), canvas.width / b.W, canvas.height / b.H);
    g.uniform4f(U('uEnv'), ...b.env);
    g.uniform3f(U('uWind'), ...wind);
    g.uniform1f(U('uTime'), t);
    g.uniform1f(U('uPlay'), tp);
    g.uniform1f(U('uPin'), gustPin ? 1 : -1);
    g.uniform4fv(U('uRect'), b.rects);
    g.uniform1i(U('uNRect'), b.nRect);
    // the trail: the live points, oldest first
    let x0 = 1e9;
    let yA = 1e9;
    let x1 = -1e9;
    let yB = -1e9;
    let n = 0;
    for (const pt of trail) {
      if (tp - pt.t > WAKE_S || n >= TRAIL_N) continue;
      trailU.set([pt.x, pt.y, pt.t, pt.s], n * 4);
      x0 = Math.min(x0, pt.x);
      x1 = Math.max(x1, pt.x);
      yA = Math.min(yA, pt.y);
      yB = Math.max(yB, pt.y);
      n++;
    }
    g.uniform4fv(U('uTrail'), trailU);
    g.uniform1i(U('uNTrail'), n);
    g.uniform4f(U('uTrailBox'), x0 - 52, yA - 52, x1 + 52, yB + 52);
    g.uniform4fv(U('uBurst'), bursts);
    g.uniform3f(U('C_shade'), ...PAL.shade);
    g.uniform3f(U('C_shrub'), ...PAL.shrub);
    g.uniform3f(U('C_sage'), ...PAL.sage);
    g.uniform3f(U('C_olive'), ...PAL.olive);
    g.uniform3f(U('C_straw'), ...PAL.straw);
    g.uniform3f(U('C_under'), ...PAL.under);
    g.uniform1f(U('uFloorY'), FLOOR_Y);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.disable(g.BLEND);
    const r0 = Math.max(0, Math.floor((b.H - y1) * (canvas.height / b.H)));
    const r1 = Math.min(canvas.height, Math.ceil((b.H - y0) * (canvas.height / b.H)));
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
    if (lastSt) frame({ ...lastSt, now: performance.now(), ground: { t: 1 } } as unknown as LayerState);
    window.dispatchEvent(new Event('scroll'));
  }

  /** the pointer's wake or a clicked gust still playing */
  const playing = () => {
    if (trail.length && tp - trail[trail.length - 1].t < WAKE_S) return true;
    for (let i = 0; i < MAX_BURST; i++) if (bursts[i * 4 + 3] > 0 && tp - bursts[i * 4 + 2] < BURST_S) return true;
    return false;
  };
  let dayLast = '';
  function frame(st: LayerState) {
    lastSt = { scrollY: st.scrollY, vh: st.vh };
    if (dead || failed) return;
    // the ground's share of day, as the living ground's fields follow it
    const day = Math.max(0, Math.min(1, st.ground?.t ?? 1)).toFixed(3);
    if (day !== dayLast) canvas.style.opacity = dayLast = day;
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
        t = pinT ? parseFloat(pinT[1]) : T_STILL;
        draw(0, band.H);
        stillDrawn = true;
        win.__heath = { ...(win.__heath ?? {}), ready: true, still: true, size: [canvas.width, canvas.height] };
      }
      return;
    }
    const tr = T();
    const dt = last ? Math.min(0.1, (st.now - last) / 1000) : 0;
    last = st.now;
    const clock = !tr.still && !pinT && !gustPin;
    const key = `${Math.round(pl.y0)}|${Math.round(pl.y1)}|${canvas.width}x${canvas.height}`;
    const due = !tr.fps || st.now - lastDraw >= 1000 / tr.fps - 3;
    const step = lastDraw ? Math.min(0.1, (st.now - lastDraw) / 1000) : dt;
    if (clock) {
      if (!due) return;
      t += step;
      tp += step;
    } else if (playing() && !tr.still) {
      // a pinned wind still lets the wake and a clicked gust play, on their own clock
      if (!due) return;
      tp += step;
    } else if (key === drawnKey) return;
    draw(pl.y0, pl.y1);
    lastDraw = st.now;
    drawnKey = key;
    win.__heath = { ...(win.__heath ?? {}), ready: true, t, tp, tier, bursts: burstN, trail: trail.length, size: [canvas.width, canvas.height], scale, rows: [Math.round(pl.y0), Math.round(pl.y1)], band: band ? [band.top, band.H] : null, wind };
  }

  gov.onChange((tr) => {
    if (dead) return;
    tier = tr;
    sizeCanvas();
  });

  // ---- play: the pointer parts the grass; a click sends a gust out from the point
  const NOT_GROUND = 'a,button,input,select,textarea,summary,label,[role="button"],[tabindex],figure,img,picture,video,canvas,svg,p,li,dd,dt,h1,h2,span,dialog,[data-photo],[data-flipbook],.flip,.photo';
  /** the pointer moves through the grass anywhere but over a photograph or a control (over the rail's words too) */
  const NOT_GRASS = 'a,button,input,select,textarea,summary,[role="button"],figure,img,picture,video,canvas,dialog,[data-photo],[data-flipbook],.flip,.photo';
  const isGround = (el: EventTarget | null) => el instanceof Element && !!el.closest('.room') && !el.closest(NOT_GROUND);
  const isGrass = (el: EventTarget | null) => el instanceof Element && !!el.closest('.room') && !el.closest(NOT_GRASS);
  const toBand = (cx: number, cy: number) => (band ? { x: cx - band.left, y: cy + window.scrollY - band.pageTop } : null);
  /** with the clock pinned (debug) the room's loop may be resting: a scroll event wakes it for the play */
  const kick = () => {
    if ((pinT || gustPin) && !playing()) requestAnimationFrame(() => window.dispatchEvent(new Event('scroll')));
  };
  const sendGust = (cx: number, cy: number) => {
    const b = toBand(cx, cy);
    if (!band || !b || b.y < TOP_RAMP * 0.3 || b.y > band.H - BOT_GAP - BOT_RAMP * 0.3) return false;
    kick();
    bursts.set([b.x, b.y, tp, 1], (burstN % MAX_BURST) * 4);
    burstN++;
    return true;
  };
  const addTrail = (cx: number, cy: number, ok: boolean) => {
    const b = toBand(cx, cy);
    if (!band || !b || !ok || b.y < 0 || b.y > band.H) {
      stroke++;
      return;
    }
    const prev = trail[trail.length - 1];
    if (prev && prev.s === stroke) {
      if (tp - prev.t < TRAIL_DT || Math.hypot(b.x - prev.x, b.y - prev.y) < 4) return;
      if (tp - prev.t > 0.25) stroke++;
    }
    kick();
    trail.push({ x: b.x, y: b.y, t: tp, s: stroke });
    while (trail.length > TRAIL_N || (trail.length && tp - trail[0].t > WAKE_S)) trail.shift();
  };
  const onClick = (e: MouseEvent) => {
    if (still || !ready() || e.button !== 0 || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!isGround(e.target)) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    sendGust(e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (still || !ready() || e.pointerType === 'touch' || !band) return;
    addTrail(e.clientX, e.clientY, isGrass(e.target));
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

  win.__heath = {
    ready: false,
    click: (x: number, y: number) => sendGust(x, y),
    /** debug: the pointer drawn through the grass from one viewport point to another over `dur` seconds of the clock */
    wake: (x0: number, y0: number, x1: number, y1: number, dur = 0.5) => {
      stroke++;
      kick();
      const n = Math.max(2, Math.ceil(dur / TRAIL_DT));
      const t1 = tp;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const b = toBand(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
        if (b) trail.push({ x: b.x, y: b.y, t: t1 - dur + dur * k, s: stroke });
      }
      while (trail.length > TRAIL_N) trail.shift();
      return trail.length;
    },
  };

  return {
    frame,
    /** the room's loop runs while the heath is on screen and its wind moves (or the pointer's wake or a gust plays) */
    wants(st: LayerState) {
      if (still || failed || T().still) return false;
      if ((pinT || gustPin) && !playing()) return false;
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
