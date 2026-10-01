// The aurora drawn in code, in WebGL2, through the night sky's camera (camera.ts): a wide lens looking
// up, so curtains rise from the skyline and tower overhead, their rays converging in perspective
// towards the magnetic zenith.
//
// The geometry, simplified from the physical one. Each curtain is a sheet of light standing on a foot
// line about 105 km up, along magnetic east-west at a distance D towards magnetic north (negative:
// south). The foot line is folded by smooth noise (long swings and shorter S-folds) and, now and then,
// rolled into a curl; the folds evolve slowly on their own clock, and small ripples travel along them.
// The sheet's vertical lines are field lines, tilted from the vertical by the field's inclination, so
// each ray seen from the ground points at the magnetic zenith; an overhead sheet seen edge-on near
// there is the corona. The foot line sinks with the Earth's curvature, so far curtains sit low on the
// skyline. A sheet is optically thin: seen along its length (a fold edge-on) it is brighter by the
// path length, and where sheets overlap their light adds.
//
// Light along a sheet: a sharp but anti-aliased lower border; a yellow-green body (557.7 nm oxygen)
// that is teal where it is dense and low; fine ray bundles of uneven height drifting along the sheet;
// a magenta-pink fringe under the border of active rays (N2); red-violet in the tall tops at high
// activity (630 nm oxygen, N2+ blue). How bright, how sharp, how rich and how fast all of that is comes
// in as the character (pacing.ts), which the page reads from the magnetometer record; where the
// curtains stand does not.
//
// Passes: the curtains, adding light into a half-float buffer at device resolution (the quality
// setting may lower it to hold the frame rate); a glow from a quarter-resolution blur of that light
// (a long exposure's halo); the composite, which adds the veil between curtains, the twilight and the
// night sky's own light, extinction, the hover and the rail's dimming, tone-maps, dithers against
// banding and writes premultiplied light over the page.

import type { Camera } from './camera';
import type { Character } from './pacing';

export interface CurtainDef {
  /** distance of the unfolded foot line, km towards magnetic north (negative: south) */
  D: number;
  seed: number;
  /** amplitude of the folds, km */
  fold: number;
  /** how many curls may form along it */
  curls: number;
  /** activity (pacing.ts units) at which it lights; 0 = always lit after dusk */
  thr: number;
  /** relative brightness */
  weight: number;
}

export interface AuroraFrame {
  cam: Camera;
  /** bearing of magnetic north (declination) and the field's inclination, degrees */
  magNorth: number;
  incl: number;
  curtains: CurtainDef[];
  lights: number[];
  ch: Character;
  /** the geometry's own clock and the ripples' integrated phase, seconds */
  geoT: number;
  rayT: number;
  /** overall gain: 1 in an open sky band, lower behind the content */
  gain: number;
  sunAlt: number;
  sunAz: number;
  railW: number;
  hover: [number, number, number, number];
  leanX: number;
  /** coverage of the sky's own colour above the horizon (an open band), 0..1 */
  sky: number;
  /** coverage of the sky's own colour over the whole screen, down to the land (the dusk passage) */
  dusk: number;
  /** where on screen the dusk sky lies: top and bottom (CSS px) and the softness of its edges (px) */
  duskRange?: [number, number, number];
  /** how dark the land under the dusk sky is yet, 0 (as light as the sky low down) to 1 (night land) */
  landK?: number;
  /** degrees over which the light fades out at the horizon when no land is drawn */
  soft: number;
  /** the page's ground (display RGB 0..1) and how far the dusk sky leans to it (while the page's text
   * still has the day's dark inks, the sky stays as light as the ground under it) */
  ground: [number, number, number];
  toGround: number;
  green: [number, number, number];
  teal: [number, number, number];
  pink: [number, number, number];
  red: [number, number, number];
  violet: [number, number, number];
}

const N_SAMPLES = 340;
const MAX_CURTAINS = 8;
const DEG = Math.PI / 180;

function hash1(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const NOISE_GLSL = `
float hash(float n){ return fract(sin(n) * 43758.5453123); }
float noise1(float x){
  float i = floor(x); float f = fract(x);
  float u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(hash(i), hash(i + 1.0), u);
}
float noise2(vec2 x){
  vec2 i = floor(x); vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0;
  return mix(mix(hash(n), hash(n + 1.0), u.x), mix(hash(n + 57.0), hash(n + 58.0), u.x), u.y);
}
`;

const CAM_GLSL = `
uniform vec3 uR; uniform vec3 uU; uniform vec3 uF;
uniform vec2 uC;     // principal point, CSS px
uniform float uFocal; // CSS px
uniform vec2 uView;  // CSS px
`;

// The curtains' geometry is computed here, on the GPU, from a static strip of sample indices: per sample
// the folded foot line (long swings, S-folds, curls and ripples, all smooth noise on the geometry's clock),
// the lower border's height, the rays' tops, the patchiness and the distance fade; the sheet's two edges
// stand on it along the field line. Nothing is rebuilt on the CPU per frame.
const VERT_STRIP = `#version 300 es
precision highp float;
in vec2 aJ; // sample index, 0 bottom edge / 1 top edge
${CAM_GLSL}
uniform float uN;
uniform float uGeoT;
uniform float uRt;
uniform float uRichV;
uniform vec2 uMn; uniform vec2 uMe;
uniform vec3 uBv; uniform float uSi;
// this sheet: D, seed, fold, L (0 or 1); its light; up to two curls (centre, radius, wind)
uniform vec4 uSheet;
uniform float uLit;
uniform vec3 uCurl0; uniform vec3 uCurl1;
out vec3 vPos; out float vU; out float vH; out float vHl; out float vTop; out float vW; out vec3 vN;
float h1(float i){ return fract(sin(i * 127.1 + 311.7) * 43758.5453); }
float gn(float x){
  float i = floor(x); float f = x - i;
  float g0 = h1(i) * 2.0 - 1.0; float g1 = h1(i + 1.0) * 2.0 - 1.0;
  float u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return (g0 * f * (1.0 - u) + g1 * (f - 1.0) * u) * 2.2;
}
float sinh_(float x){ return 0.5 * (exp(x) - exp(-x)); }
float uOf(float j){
  float Dm = max(abs(uSheet.x), 110.0);
  float T = log(2600.0 / Dm + sqrt(2600.0 * 2600.0 / (Dm * Dm) + 1.0));
  return Dm * sinh_(-T + 2.0 * T * j / (uN - 1.0));
}
vec2 curl(vec3 c, float u, inout float along){
  if (c.z < 0.01) return vec2(0.0);
  float W = c.y * 1.35;
  float ph = 6.2831853 * smoothstep(c.x - W, c.x + W, u);
  along += -c.y * sin(ph) * c.z;
  return vec2(0.0, c.y * (1.0 - cos(ph)) * c.z);
}
vec2 foot(float j){
  float u = uOf(j);
  float t = uGeoT; float sd = uSheet.y; float fold = uSheet.z;
  float across = uSheet.x + (uSheet.w - 0.5) * 9.0
    + gn(u * 0.0021 + sd * 7.1 + t * 0.006) * fold
    + gn(u * 0.0068 + sd * 1.7 - t * 0.011) * fold * 0.42
    + gn(u * 0.028 + sd * 3.3 - uRt * 0.22) * 2.4;
  float along = u + gn(u * 0.0085 + sd * 5.3 + t * 0.009) * fold * 0.38;
  across += curl(uCurl0, u, along).y;
  across += curl(uCurl1, u, along).y;
  return uMe * along + uMn * across;
}
void main(){
  float j = aJ.x;
  float u = uOf(j);
  float t = uGeoT; float sd = uSheet.y;
  vec2 p = foot(j);
  vec2 tg = foot(min(uN - 1.0, j + 1.0)) - foot(max(0.0, j - 1.0));
  vec3 n = vec3(tg.y * uBv.z, -tg.x * uBv.z, tg.x * uBv.y - tg.y * uBv.x);
  float nl = length(n);
  n = nl > 0.0 ? n / nl : vec3(1.0, 0.0, 0.0);
  float s = max(1.0, length(p));
  float drop = s * s / (2.0 * 6371.0);
  float hl = 106.0 + gn(u * 0.011 + sd + t * 0.01) * 3.5 + gn(u * 0.05 + sd * 2.0 - uRt * 0.05) * 1.0;
  float top = hl + 70.0 + (55.0 + 190.0 * uRichV) * (0.5 + 0.5 * gn(u * 0.0042 + sd * 9.1 + t * 0.004));
  float pn = 0.5 + 0.5 * gn(u * 0.0052 + sd * 4.3 + t * 0.005);
  float ptch = 0.05 + 0.95 * smoothstep(0.3, 0.8, pn);
  float fade = (1.0 - smoothstep(1100.0, 2300.0, s)) * (1.0 - smoothstep(1950.0, 2600.0, abs(u)));
  float w = uLit * ptch * fade;
  // the sheet's top edge: 70 km over the tallest ray (the light's tail there is under a thousandth of the
  // body); up to 450 km only when the red tops are lit (rich), whose glow reaches that high
  float h = aJ.y < 0.5 ? hl - 30.0 : (uRichV < 0.004 ? top + 70.0 : max(top + 70.0, 450.0));
  float k = (h - hl) / uSi;
  vec3 pos = vec3(p, hl - drop) + uBv * k;
  vPos = pos; vU = u + uSheet.w * 173.3; vH = h; vHl = hl; vTop = top; vW = w; vN = n;
  float ww = dot(pos, uF);
  float x = dot(pos, uR);
  float y = dot(pos, uU);
  gl_Position = vec4((2.0 * uC.x / uView.x - 1.0) * ww + (2.0 * uFocal / uView.x) * x,
                     (1.0 - 2.0 * uC.y / uView.y) * ww + (2.0 * uFocal / uView.y) * y,
                     0.0, ww);
}
`;

const FRAG_STRIP = `#version 300 es
precision highp float;
in vec3 vPos; in float vU; in float vH; in float vHl; in float vTop; in float vW; in vec3 vN;
uniform float uRayT;
uniform float uSharp;
uniform float uRich;
uniform float uLean;
uniform float uOut;
uniform vec3 uGreen; uniform vec3 uTeal; uniform vec3 uPink; uniform vec3 uRed; uniform vec3 uViolet;
out vec4 o;
${NOISE_GLSL}
// an octave fades out as it comes near a pixel's footprint (cycles per pixel f * du)
float lim(float n, float freq, float du){ return mix(0.5, n, 1.0 - smoothstep(0.18, 0.45, freq * du)); }
void main(){
  if (vW < 0.0005) discard;
  float h = vH;
  float rel = h - vHl;
  float du = max(fwidth(vU), 1e-4);
  float dh = max(fwidth(vH), 1e-3);
  float uu = vU + uLean * clamp(rel / 150.0, 0.0, 1.5);
  float t = uRayT;
  // the rays: four scales along the sheet, drifting at their own speeds
  float f1 = lim(noise1(uu * 0.62 + t * 0.55), 0.62, du);
  float f2 = lim(noise1(uu * 0.23 - t * 0.31 + 40.0), 0.23, du);
  float f3 = lim(noise1(uu * 0.081 + t * 0.12 + 7.0), 0.081, du);
  float f4 = noise1(uu * 0.024 + t * 0.03 + 3.0);
  float sh = 1.2 + 3.2 * uSharp * (1.0 - 0.3 * uRich);
  float fine = 0.55 * pow(f1, sh) + 0.45 * pow(f2, sh * 0.8);
  float rays = clamp(0.26 + 1.15 * fine * (0.4 + f3) + 0.22 * f3 * f4, 0.0, 1.8);
  // each ray reaches its own height
  float topF = min(vTop, vHl + (vTop - vHl) * (0.3 + 0.6 * f3 * (0.55 + 0.45 * f4) + 0.15 * fine));
  float ab = max(rel, 0.0);
  // the lower border: sharp, but never sharper than a pixel, with a faint glow under it
  float edgeW = max(1.2, dh * 1.5);
  float edge = smoothstep(-edgeW, edgeW * 0.6, rel) * 0.85 + 0.15 * exp(min(rel, 0.0) / 9.0) * smoothstep(-29.0, -16.0, rel);
  // brightest just above the border, then the rays' long tails up to each ray's own top
  float prof = 0.6 * exp(-ab / (13.0 + 14.0 * (1.0 - uSharp))) + 0.4 * exp(-ab / (45.0 + 80.0 * uRich)) * (1.0 - smoothstep(topF - 60.0, topF, h));
  float body = prof;
  float g = edge * prof * rays;
  // optically thin: brighter where the line of sight runs along the sheet
  vec3 v = normalize(vPos);
  float c = abs(dot(v, vN));
  // in a storm, softer: a fold seen edge-on is a glow, not a hard crease
  float path = min(mix(2.4, 1.45, uRich), inversesqrt(c * c + mix(0.14, 0.42, uRich)));
  // colour by height, as the emissions layer: the yellow-green body (557.7 nm), teal and blue-green
  // up the rays, violet-blue where they thin out high up; red-violet in the tall tops when the field is
  // well disturbed (630 nm); a magenta-pink fringe under the border of active rays (N2)
  vec3 col = mix(uGreen, uTeal, smoothstep(25.0, 120.0, rel) * 0.85 + 0.15 * (1.0 - rays * 0.7));
  col = mix(col, uViolet, smoothstep(110.0, 260.0, rel) * (0.45 + 0.35 * uRich));
  float rd = exp(-pow((h - 255.0 - 30.0 * f4) / 120.0, 2.0)) * uRich * uRich * 0.12 * (0.55 + 0.45 * f4) * (0.88 + 0.12 * min(rays, 1.0)) * (1.0 - smoothstep(380.0, 480.0, h));
  float pkW = max(3.5, dh * 1.5);
  float pk = exp(-pow((rel + 2.5) / pkW, 2.0)) * uRich * uRich * 1.1 * rays * f2 * f2 * smoothstep(0.3, 0.9, uSharp);
  vec3 light = (col * g + uRed * rd + uPink * pk) * vW * path;
  // a sheet seen exactly edge-on can make a non-finite value; it must never reach the buffer
  light = min(max(light, vec3(0.0)), vec3(48.0));
  o = vec4(light * uOut, 1.0);
}
`;

const VERT_QUAD = `#version 300 es
in vec2 p;
out vec2 vUv;
void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }
`;

// quarter-resolution downsample (16 texels through 4 bilinear taps)
const FRAG_DOWN = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel; // of the source
out vec4 o;
void main(){
  vec2 d = uTexel;
  o = 0.25 * (texture(uTex, vUv + vec2(-d.x, -d.y)) + texture(uTex, vUv + vec2(d.x, -d.y)) + texture(uTex, vUv + vec2(-d.x, d.y)) + texture(uTex, vUv + vec2(d.x, d.y)));
}
`;

const FRAG_BLUR = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // texel step
out vec4 o;
void main(){
  vec4 s = texture(uTex, vUv) * 0.2270;
  s += (texture(uTex, vUv + uDir * 1.3846) + texture(uTex, vUv - uDir * 1.3846)) * 0.3162;
  s += (texture(uTex, vUv + uDir * 3.2308) + texture(uTex, vUv - uDir * 3.2308)) * 0.0703;
  o = s;
}
`;

const FRAG_COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uLight;
uniform sampler2D uGlow;
uniform vec2 uRes;     // canvas px
uniform float uScale;  // canvas px per CSS px
${CAM_GLSL}
uniform float uBright;
uniform float uAct;
uniform float uGain;
uniform float uT;
uniform float uSunAlt;
uniform float uSunAz;
uniform float uRail;
uniform vec4 uHover;
uniform vec3 uGreen;
uniform vec3 uTeal;
uniform float uSky;
uniform float uDusk;
uniform vec3 uDuskRange;
uniform float uLandK;
uniform float uSoft;
uniform float uIn;
uniform vec3 uGround;
uniform float uToGround;
out vec4 o;
${NOISE_GLSL}

// The sky's own colour (display RGB), from the sun's depression below the horizon, the elevation and
// the angle from the sun's bearing: zenith and horizon colours of a clear twilight, interpolated.
vec3 lerp3(float x, float x0, vec3 a, float x1, vec3 b){ return mix(a, b, clamp((x - x0) / (x1 - x0), 0.0, 1.0)); }
vec3 zenithCol(float d){
  vec3 c = lerp3(d, -2.0, vec3(0.66, 0.77, 0.90), 0.0, vec3(0.52, 0.65, 0.84));
  c = d > 0.0 ? lerp3(d, 0.0, vec3(0.52, 0.65, 0.84), 3.0, vec3(0.31, 0.43, 0.68)) : c;
  c = d > 3.0 ? lerp3(d, 3.0, vec3(0.31, 0.43, 0.68), 6.0, vec3(0.14, 0.20, 0.42)) : c;
  c = d > 6.0 ? lerp3(d, 6.0, vec3(0.14, 0.20, 0.42), 9.0, vec3(0.055, 0.075, 0.21)) : c;
  c = d > 9.0 ? lerp3(d, 9.0, vec3(0.055, 0.075, 0.21), 12.0, vec3(0.022, 0.032, 0.09)) : c;
  c = d > 12.0 ? lerp3(d, 12.0, vec3(0.022, 0.032, 0.09), 18.0, vec3(0.004, 0.010, 0.016)) : c;
  return c;
}
// towards the sun: warm, then deep red, then gone
vec3 sunHorizon(float d){
  vec3 c = lerp3(d, -2.0, vec3(0.99, 0.90, 0.74), 0.0, vec3(0.99, 0.80, 0.56));
  c = d > 0.0 ? lerp3(d, 0.0, vec3(0.99, 0.80, 0.56), 3.0, vec3(0.96, 0.60, 0.38)) : c;
  c = d > 3.0 ? lerp3(d, 3.0, vec3(0.96, 0.60, 0.38), 6.0, vec3(0.66, 0.34, 0.27)) : c;
  c = d > 6.0 ? lerp3(d, 6.0, vec3(0.66, 0.34, 0.27), 9.0, vec3(0.25, 0.13, 0.17)) : c;
  c = d > 9.0 ? lerp3(d, 9.0, vec3(0.25, 0.13, 0.17), 13.0, vec3(0.05, 0.045, 0.08)) : c;
  c = d > 13.0 ? lerp3(d, 13.0, vec3(0.05, 0.045, 0.08), 18.0, vec3(0.008, 0.016, 0.02)) : c;
  return c;
}
// away from the sun: the pink of the Belt of Venus, then the Earth's shadow, slate blue, then night
vec3 antiHorizon(float d){
  vec3 c = lerp3(d, -2.0, vec3(0.93, 0.84, 0.80), 0.0, vec3(0.93, 0.74, 0.68));
  c = d > 0.0 ? lerp3(d, 0.0, vec3(0.93, 0.74, 0.68), 3.0, vec3(0.80, 0.58, 0.58)) : c;
  c = d > 3.0 ? lerp3(d, 3.0, vec3(0.80, 0.58, 0.58), 6.0, vec3(0.34, 0.27, 0.40)) : c;
  c = d > 6.0 ? lerp3(d, 6.0, vec3(0.26, 0.26, 0.42), 9.0, vec3(0.09, 0.10, 0.21)) : c;
  c = d > 9.0 ? lerp3(d, 9.0, vec3(0.09, 0.10, 0.21), 13.0, vec3(0.025, 0.035, 0.08)) : c;
  c = d > 13.0 ? lerp3(d, 13.0, vec3(0.025, 0.035, 0.08), 18.0, vec3(0.008, 0.016, 0.02)) : c;
  return c;
}

void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale; // CSS px, y down
  float x = frag.x;
  vec3 dir = normalize(uF + (frag.x - uC.x) / uFocal * uR - (frag.y - uC.y) / uFocal * uU);
  float e = degrees(asin(clamp(dir.z, -1.0, 1.0)));
  float b = degrees(atan(dir.x, dir.y));
  float ee = max(e, 0.05);
  float dep = -uSunAlt;

  vec3 light = texture(uLight, vUv).rgb * uIn;
  vec3 glow = texture(uGlow, vUv).rgb * uIn;
  if (any(isnan(light)) || any(isinf(light))) light = vec3(0.0);
  if (any(isnan(glow)) || any(isinf(glow))) glow = vec3(0.0);
  // a long exposure's halo, a little bluer than the light it comes from
  light += glow * vec3(0.55, 0.75, 0.85) * 1.0;

  // the veil: the whole sky between and behind the curtains glows faintly when the aurora is up,
  // patchy, strongest in the middle of the sky
  {
    float n = noise2(vec2(b * 0.03 + uT * 0.004, ee * 0.045 - uT * 0.002)) * 0.6 + noise2(vec2(b * 0.09 - uT * 0.003, ee * 0.12)) * 0.4;
    float shape = smoothstep(0.0, 12.0, ee) * (0.55 + 0.45 * exp(-ee / 45.0));
    light += mix(uTeal, uGreen, 0.45) * (0.03 + 0.15 * smoothstep(0.1, 0.75, uAct)) * shape * (0.35 + 0.95 * n);
  }

  // atmospheric extinction (Kasten and Young air mass), stronger for blue
  float am = 1.0 / (sin(radians(ee)) + 0.50572 * pow(ee + 6.07995, -1.6364));
  light *= exp(-vec3(0.10, 0.07, 0.16) * (am - 1.0) * 0.6);
  // brightness from the record (the character), with the dusk: no aurora while the sun is less than
  // five degrees down, full once it is fourteen degrees down
  light *= uBright * uGain * smoothstep(5.0, 14.0, dep) * 0.72;

  // hover: the curtain behind the photograph brightens gently around it
  if (uHover.w > 0.001) {
    float d = length(frag - uHover.xy) / max(uHover.z, 1.0);
    light *= 1.0 + 0.55 * uHover.w * exp(-d * d * 1.4);
  }
  // behind the rail, faint
  light *= mix(0.12, 1.0, smoothstep(uRail - 140.0, uRail + 240.0, x));
  // below the horizon the land takes over; with no land drawn the light fades out softly
  light *= smoothstep(-2.0 - uSoft, uSoft * 0.6, e);

  // soft-clip on the brightest channel, so a bright curtain stays green and its core goes towards a
  // pale yellow-green, as in a photograph, instead of washing to white
  float lm = max(light.r, max(light.g, light.b));
  light *= lm > 1e-5 ? (1.0 - exp(-lm * 1.5)) / lm : 1.5;
  float sat = 1.0 - exp(-lm * 1.5);
  light += vec3(0.30, 0.10, 0.12) * smoothstep(0.75, 1.0, sat) * sat * 0.5;
  light = max(light, 0.0);

  // the sky's own colour: twilight from the sun, and the night sky's own light (the curtains' light
  // scattered, airglow) brightening towards the horizon
  float toward = pow(0.5 + 0.5 * cos(radians(b - uSunAz)), 1.6);
  vec3 hor = mix(antiHorizon(dep), sunHorizon(dep), toward);
  float sc = 7.0 + 0.5 * clamp(dep, 0.0, 12.0);
  vec3 sky = mix(hor, zenithCol(dep), 1.0 - exp(-ee / sc));
  // the Earth's shadow: low and away from the sun, a slate band under the pink, early in the dusk
  sky = mix(sky, vec3(0.30, 0.36, 0.52) * zenithCol(dep).b * 2.2, (1.0 - toward) * (1.0 - smoothstep(1.0, 8.0, dep)) * smoothstep(0.0, 0.5, dep + 0.5) * exp(-ee / (1.5 + 0.6 * max(dep, 0.0))) * 0.55);
  float night = smoothstep(10.0, 18.0, dep);
  sky += (vec3(0.010, 0.030, 0.028) * (1.0 - exp(-0.35 * am)) * (0.4 + 0.8 * uBright) + vec3(0.006, 0.014, 0.008) * exp(-pow((ee - 10.0) / 8.0, 2.0))) * night;
  // land under the dusk: the sky's horizon colour, darkened (the skyline is drawn over it)
  vec3 land = mix(hor * 0.16, vec3(0.008, 0.012, 0.018), (1.0 - smoothstep(-5.0, 0.0, e)));
  land = mix(hor * 0.8, land, uLandK);
  vec3 skyCol = e >= 0.0 ? sky : mix(sky, land, (1.0 - smoothstep(-1.5, 0.0, e)));
  skyCol = mix(skyCol, uGround, uToGround);
  if (any(isnan(skyCol))) skyCol = uGround;
  float inDusk = smoothstep(uDuskRange.x - uDuskRange.z, uDuskRange.x + uDuskRange.z * 0.3, frag.y) * (1.0 - smoothstep(uDuskRange.y - uDuskRange.z * 0.3, uDuskRange.y + uDuskRange.z, frag.y));
  float cov = max(uSky * smoothstep(-1.0, 1.5, e), uDusk * inDusk);
  // dither against banding, a little stronger where the sky is smooth and dark
  float dn = (hash(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) + hash(dot(gl_FragCoord.xy, vec2(39.3468, 11.135))) - 1.0) / 255.0;
  float m = max(light.r, max(light.g, light.b));
  vec3 outc = light + skyCol * cov * (1.0 - m) + dn;
  o = vec4(max(outc, 0.0), max(cov, m));
}
`;

type GL = WebGL2RenderingContext;

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

export class AuroraRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: GL;
  private strip: WebGLProgram;
  private down: WebGLProgram;
  private blur: WebGLProgram;
  private comp: WebGLProgram;
  private u = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private quad: WebGLBuffer;
  private vbuf: WebGLBuffer;
  private light: Target;
  private g1: Target;
  private g2: Target;
  private fmt: { internal: number; type: number; outScale: number };
  private stripVao: WebGLVertexArrayObject;
  private quadVao: WebGLVertexArrayObject;
  /** canvas px per CSS px; the page lowers it to hold the frame rate */
  scale = 1;
  /** blur passes for the glow (each one horizontal and one vertical): 2 at full quality */
  glowPasses = 2;
  /** debug: wait for the GPU after each draw and record how long the draw took (ms) */
  timing = false;
  lastMs = 0;

  static create(canvas: HTMLCanvasElement): AuroraRenderer | null {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: 'default' });
    if (!gl) return null;
    try {
      return new AuroraRenderer(canvas, gl);
    } catch (e) {
      console.warn('aurora: WebGL2 program failed', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: GL) {
    this.canvas = canvas;
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = (v: string, f: string) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
      gl.bindAttribLocation(p, 0, v.includes('in vec2 p;') ? 'p' : 'aJ');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      this.u.set(p, new Map());
      return p;
    };
    this.strip = prog(VERT_STRIP, FRAG_STRIP);
    this.down = prog(VERT_QUAD, FRAG_DOWN);
    this.blur = prog(VERT_QUAD, FRAG_BLUR);
    this.comp = prog(VERT_QUAD, FRAG_COMPOSITE);

    this.quad = gl.createBuffer()!;
    this.quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    for (const p of [this.down, this.blur, this.comp]) {
      const a = gl.getAttribLocation(p, 'p');
      if (a >= 0) {
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      }
    }
    // one static strip of sample indices, drawn once per lit sheet
    const idx = new Float32Array(N_SAMPLES * 4);
    for (let j = 0; j < N_SAMPLES; j++) idx.set([j, 0, j, 1], j * 4);
    this.vbuf = gl.createBuffer()!;
    this.stripVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.stripVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbuf);
    gl.bufferData(gl.ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    const aj = gl.getAttribLocation(this.strip, 'aJ');
    gl.enableVertexAttribArray(aj);
    gl.vertexAttribPointer(aj, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);

    // half floats where the device can render to them, else 8 bits scaled down
    const cbf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.fmt = cbf ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT, outScale: 1 } : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, outScale: 0.25 };
    const mk = (): Target => ({ tex: gl.createTexture()!, fbo: gl.createFramebuffer()!, w: 0, h: 0 });
    this.light = mk();
    this.g1 = mk();
    this.g2 = mk();
    if (!this.alloc(this.light, 4, 4)) {
      this.fmt = { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, outScale: 0.25 };
      if (!this.alloc(this.light, 4, 4)) throw new Error('no render target');
    }
  }

  private loc(p: WebGLProgram, n: string): WebGLUniformLocation | null {
    const m = this.u.get(p)!;
    if (!m.has(n)) m.set(n, this.gl.getUniformLocation(p, n));
    return m.get(n)!;
  }

  private alloc(t: Target, w: number, h: number): boolean {
    if (t.w === w && t.h === h) return true;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt.internal, w, h, 0, gl.RGBA, this.fmt.type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (ok) {
      t.w = w;
      t.h = h;
    }
    return ok;
  }

  private resize(vw: number, vh: number): void {
    const w = Math.max(1, Math.round(vw * this.scale));
    const h = Math.max(1, Math.round(vh * this.scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.alloc(this.light, w, h);
    const gw = Math.max(1, Math.round(w / 4));
    const gh = Math.max(1, Math.round(h / 4));
    this.alloc(this.g1, gw, gh);
    this.alloc(this.g2, gw, gh);
  }

  /** The sheets to draw this frame: each curtain as two sheets a few kilometres apart (a curtain has
   * depth; seen edge-on it is a soft band, not a line), with its curls wound for the geometry's clock. */
  private sheets(q: AuroraFrame): { cu: CurtainDef; L: number; lit: number; curls: [number, number, number][] }[] {
    const out: { cu: CurtainDef; L: number; lit: number; curls: [number, number, number][] }[] = [];
    const t = q.geoT;
    q.curtains.forEach((cu, k) => {
      if (k >= MAX_CURTAINS) return;
      const lit = (q.lights[k] ?? 0) * 0.56 * cu.weight;
      if (lit < 0.004) return;
      const sd = cu.seed;
      const curls: [number, number, number][] = [];
      for (let c = 0; c < Math.min(2, cu.curls); c++) {
        const wind = smoothstep(0.15, 0.85, 0.5 + 0.5 * Math.sin(t * 0.021 + c * 2.4 + sd * 1.3));
        curls.push([(hash1(sd * 13 + c) * 2 - 1) * 420 + 90 * Math.sin(t * 0.008 + c + sd), 22 + 30 * hash1(sd * 7 + c * 3), wind]);
      }
      for (let L = 0; L < 2; L++) out.push({ cu, L, lit, curls });
    });
    return out;
  }

  private camUniforms(p: WebGLProgram, c: Camera): void {
    const gl = this.gl;
    gl.uniform3f(this.loc(p, 'uR'), c.R[0], c.R[1], c.R[2]);
    gl.uniform3f(this.loc(p, 'uU'), c.U[0], c.U[1], c.U[2]);
    gl.uniform3f(this.loc(p, 'uF'), c.F[0], c.F[1], c.F[2]);
    gl.uniform2f(this.loc(p, 'uC'), c.cx, c.cy);
    gl.uniform1f(this.loc(p, 'uFocal'), c.f);
    gl.uniform2f(this.loc(p, 'uView'), c.vw, c.vh);
  }

  draw(q: AuroraFrame): void {
    const t0 = this.timing ? performance.now() : 0;
    this.drawInner(q);
    if (this.timing) {
      const px = new Uint8Array(4);
      this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, px);
      this.lastMs = performance.now() - t0;
    }
  }

  private drawInner(q: AuroraFrame): void {
    const gl = this.gl;
    const c = q.cam;
    this.resize(c.vw, c.vh);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const scale = W / c.vw;

    // pass 1: the curtains, adding light
    const sheets = this.sheets(q);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.light.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (sheets.length > 0) {
      const p = this.strip;
      gl.useProgram(p);
      this.camUniforms(p, c);
      gl.uniform1f(this.loc(p, 'uRayT'), q.rayT);
      gl.uniform1f(this.loc(p, 'uSharp'), q.ch.sharp);
      gl.uniform1f(this.loc(p, 'uRich'), q.ch.rich);
      gl.uniform1f(this.loc(p, 'uLean'), q.leanX);
      gl.uniform1f(this.loc(p, 'uOut'), this.fmt.outScale);
      gl.uniform3f(this.loc(p, 'uGreen'), ...q.green);
      gl.uniform3f(this.loc(p, 'uTeal'), ...q.teal);
      gl.uniform3f(this.loc(p, 'uPink'), ...q.pink);
      gl.uniform3f(this.loc(p, 'uRed'), ...q.red);
      gl.uniform3f(this.loc(p, 'uViolet'), ...q.violet);
      const mn = [Math.sin(q.magNorth * DEG), Math.cos(q.magNorth * DEG)];
      const me = [Math.cos(q.magNorth * DEG), -Math.sin(q.magNorth * DEG)];
      const ci = Math.cos(q.incl * DEG);
      const si = Math.sin(q.incl * DEG);
      gl.uniform1f(this.loc(p, 'uN'), N_SAMPLES);
      gl.uniform1f(this.loc(p, 'uGeoT'), q.geoT);
      gl.uniform1f(this.loc(p, 'uRt'), q.rayT);
      gl.uniform1f(this.loc(p, 'uRichV'), q.ch.rich);
      gl.uniform2f(this.loc(p, 'uMn'), mn[0], mn[1]);
      gl.uniform2f(this.loc(p, 'uMe'), me[0], me[1]);
      gl.uniform3f(this.loc(p, 'uBv'), -mn[0] * ci, -mn[1] * ci, si);
      gl.uniform1f(this.loc(p, 'uSi'), si);
      gl.bindVertexArray(this.stripVao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (const sh of sheets) {
        gl.uniform4f(this.loc(p, 'uSheet'), sh.cu.D, sh.cu.seed, sh.cu.fold, sh.L);
        gl.uniform1f(this.loc(p, 'uLit'), sh.lit);
        const c0 = sh.curls[0] ?? [0, 1, 0];
        const c1 = sh.curls[1] ?? [0, 1, 0];
        gl.uniform3f(this.loc(p, 'uCurl0'), c0[0], c0[1], c0[2]);
        gl.uniform3f(this.loc(p, 'uCurl1'), c1[0], c1[1], c1[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, N_SAMPLES * 2);
      }
      gl.disable(gl.BLEND);
    }

    // pass 2: the glow, a quarter-resolution blur of the light
    gl.bindVertexArray(this.quadVao);
    gl.useProgram(this.down);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.g1.fbo);
    gl.viewport(0, 0, this.g1.w, this.g1.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.light.tex);
    gl.uniform1i(this.loc(this.down, 'uTex'), 0);
    gl.uniform2f(this.loc(this.down, 'uTexel'), 1 / W, 1 / H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(this.blur);
    gl.uniform1i(this.loc(this.blur, 'uTex'), 0);
    for (let k = 0; k < this.glowPasses; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.g2.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.g1.tex);
      const step = this.glowPasses === 1 ? 1.6 : 1 + k;
      gl.uniform2f(this.loc(this.blur, 'uDir'), step / this.g1.w, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.g1.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.g2.tex);
      gl.uniform2f(this.loc(this.blur, 'uDir'), 0, step / this.g1.h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // pass 3: the composite onto the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const p = this.comp;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.light.tex);
    gl.uniform1i(this.loc(p, 'uLight'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.g1.tex);
    gl.uniform1i(this.loc(p, 'uGlow'), 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(this.loc(p, 'uRes'), W, H);
    gl.uniform1f(this.loc(p, 'uScale'), scale);
    this.camUniforms(p, c);
    gl.uniform1f(this.loc(p, 'uBright'), q.ch.bright);
    gl.uniform1f(this.loc(p, 'uAct'), q.ch.act);
    gl.uniform1f(this.loc(p, 'uGain'), q.gain);
    gl.uniform1f(this.loc(p, 'uT'), q.geoT);
    gl.uniform1f(this.loc(p, 'uSunAlt'), q.sunAlt);
    gl.uniform1f(this.loc(p, 'uSunAz'), q.sunAz);
    gl.uniform1f(this.loc(p, 'uRail'), q.railW);
    gl.uniform4f(this.loc(p, 'uHover'), q.hover[0], q.hover[1], q.hover[2], q.hover[3]);
    gl.uniform3f(this.loc(p, 'uGreen'), ...q.green);
    gl.uniform3f(this.loc(p, 'uTeal'), ...q.teal);
    gl.uniform1f(this.loc(p, 'uSky'), q.sky);
    gl.uniform1f(this.loc(p, 'uDusk'), q.dusk);
    const dr = q.duskRange ?? [-1e5, 1e5, 1];
    gl.uniform3f(this.loc(p, 'uDuskRange'), dr[0], dr[1], Math.max(1, dr[2]));
    gl.uniform1f(this.loc(p, 'uLandK'), q.landK ?? 1);
    gl.uniform1f(this.loc(p, 'uSoft'), q.soft);
    gl.uniform3f(this.loc(p, 'uGround'), ...q.ground);
    gl.uniform1f(this.loc(p, 'uToGround'), q.toGround);
    gl.uniform1f(this.loc(p, 'uIn'), 1 / this.fmt.outScale);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /** Let go of the canvas and the buffers (the sky is far off screen); the next draw allocates them again. */
  release(): void {
    for (const t of [this.light, this.g1, this.g2]) this.alloc(t, 4, 4);
    this.canvas.width = 1;
    this.canvas.height = 1;
  }

  /** Bytes held by the canvas and the buffers now (an estimate of GPU memory). */
  bytes(): number {
    const bpp = this.fmt.internal === this.gl.RGBA16F ? 8 : 4;
    return this.canvas.width * this.canvas.height * 4 * 2 + [this.light, this.g1, this.g2].reduce((a, t) => a + t.w * t.h * bpp, 0);
  }

  clear(): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
}
