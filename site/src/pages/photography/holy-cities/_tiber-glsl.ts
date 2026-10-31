// Shaders for the Tiber at dusk (_tiber.ts): the join from Rome's stone to Florence's sky. Four programs on one canvas:
//
//   WATER   the river under the wall's foot: the wet line on the stone, the still edge, then the surface. The surface
//           is Sand to sea's sea (lab/_sand-to-sea-sea-glsl.ts, copied and retuned: its sharpened swell trains and its
//           baked field of short waves read at three sizes and carried rigidly, nothing bending a phase), but seen low
//           across the water where the sea is seen from straight above: here the slope does not light a face, it moves
//           what the water mirrors. Each pixel looks up the wall, the lamps and the sky at its mirror point, moved by
//           the surface's slope there, farther the farther it is from the wall's foot; so the wall stands whole at its
//           foot and breaks toward the eye, and a lamp is a ladder of the facets that happen to face it.
//   WALL    (the haze's version) the same travertine laid on below the line, course by course from a bed joint on it.
//   HAZE    (the haze's version) the evening's haze over that wall, as a cover with alpha: none at the line, whole a
//           screen below it, its contours moved by slow billows that drift on the clock.
//   COVER   the plain evening sky, then its turn to Florence's afternoon blue (that sky's own stops, by the window's
//           row, as Florence's far view has them), then its last thinning over the head of Florence's own picture.
//
// Everything is a function of the place on the page (and, for the sky's blue, of the row of the window: a sky is at
// infinity) and of the clock. Colours are worked in linear light and go out as sRGB with a still dither.
import { WATER_SIM_GLSL } from '../../../components/room/water-sim';

/** the baked field's tile, texels (see bakeWaves in _tiber.ts) */
export const WAVE_N = 256;

const fl = (v: number): string => {
  const t = v.toPrecision(7);
  return /[.e]/.test(t) ? t : `${t}.0`;
};

/** px/s^2 in the water's plane: a wave L px long travels at sqrt(G L / 2 pi) px/s (a slow river: 640 px, 17 px/s) */
const G = 3;
interface Wave { len: number; ang: number; slope: number; sharp: number }
/** The long, low waves, in the frame of the way the surface travels (ang: radians off it). `slope` in units of the
 *  short field's rms. */
const SWELL: Wave[] = [
  { len: 640, ang: 0.1, slope: 0.34, sharp: 0.7 },
  { len: 410, ang: -0.21, slope: 0.3, sharp: 0.6 },
  { len: 270, ang: 0.3, slope: 0.26, sharp: 0.5 },
];
/** the steepest slope of exp(k (cos t - 1)) over t, for a crest sharpened by k */
const peak = (k: number) => {
  let m = 0;
  for (let i = 0; i < 400; i++) {
    const t = (i / 400) * Math.PI;
    m = Math.max(m, k * Math.sin(t) * Math.exp(k * (Math.cos(t) - 1)));
  }
  return m;
};
const swell = (): string =>
  SWELL.map((w, i) => {
    const k = (2 * Math.PI) / w.len;
    const om = Math.sqrt(G * k);
    const ph = ((Math.sin((i + 1) * 12.9898 * 3.7) * 43758.5453) % 1) * 6.2831853;
    return `SW(${fl(k * Math.cos(w.ang))}, ${fl(k * Math.sin(w.ang))}, ${fl(om)}, ${fl(ph)}, ${fl(w.sharp)}, ${fl(w.slope / (peak(w.sharp) * k))})`;
  }).join('\n  ');

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

/** The tide line's height on the stone, metres. */
export const TIDE_M = 0.042;
/** How far over the line (CSS px) the wet line's ragged top may reach: the only pixels of Rome's wall this module lays anything on. */
export const TIDE_OVER = 5;

const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform sampler2D uNoise;   // 512 px of smooth noise, four channels
uniform vec2 uRes;          // the canvas, its own px
uniform float uScale;       // canvas px per CSS px
uniform float uBand;        // the canvas's top, document px
uniform float uLine;        // the waterline, document px
uniform float uVH;          // a window's height, CSS px
uniform float uW;           // the window's width, CSS px
uniform float uM;           // CSS px to a metre on the wall plane
uniform vec2 uCourse;       // the wall's courses: their height (px), and how far over the line Rome's first bed joint lies (px)
uniform float uT;           // the clock, s
uniform float uRail;        // the right edge of the rail's text, CSS px (0: no rail)
uniform vec3 uEve;          // the plain evening sky, sRGB
float sat(float x) { return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
// (its first and second rates are nought at both ends: a ramp that leaves and arrives without a line)
float s5(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
vec3 toSrgb(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
float lumL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// the smooth noise with features about f px across
vec4 nz(vec2 p, float f) { return texture(uNoise, p * (5.0 / 512.0) / f); }
vec2 rot(vec2 v, float c, float s) { return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
// The rail's lines are read on these pixels, in the ink _inks.ts gives each block from the registered luminance
// (_tiber.ts lumAt): dark ink on the stone, the haze, the sky and the pale water, light ink on the wall's dark
// reflection. So behind the rail's column the pale things' darks are held above the luminance dark ink needs
// (railKnee, as Rome's stone is held there) and the dark things' lights below the one light ink needs (railCap).
float gRailWide = 0.0;   // (set in main: how far the rail's quiet reaches at this row; it wanders down the page)
float railK(float x) { return uRail > 0.0 ? 1.0 - smoothstep(uRail + 16.0, uRail + 130.0 + gRailWide, x) : 0.0; }
vec3 railKnee(vec3 col, float x) {
  float least = 0.27 * railK(x);
  if (least <= 0.0) return col;
  float lc = lumL(col);
  float lf = pow(pow(lc, 4.0) + pow(least, 4.0), 0.25);
  // (a dark lifted this far would glow in its own hue: it is let go grey as it is lifted)
  col = mix(col, vec3(lc), 0.6 * sat((lf - lc) / max(lf, 1e-4)));
  return col * (lf / max(lumL(col), 1e-4));
}
vec3 railCap(vec3 col, float x) {
  float k = railK(x);
  if (k <= 0.0) return col;
  const float KNEE = 0.095, TOP = 0.138;
  float L = lumL(col);
  float Lc = L <= KNEE ? L : KNEE + (TOP - KNEE) * (1.0 - exp(-(L - KNEE) / (TOP - KNEE)));
  return col * mix(1.0, Lc / max(L, 1e-4), k);
}
`;

// The river wall's travertine in the evening's overcast light, as Rome's world has it at its foot (measured on its
// painted pixels at the line, October 7, 2026: grey 160 154 149 going to 149 146 131 in the damp of the last half
// metre; buff in broad patches; small pits lying in rows along the bed; tight joints, a little dark, their darkness
// wandering). w.x: CSS px across the window; w.y: CSS px below the line (negative: above it, where the stone is
// Rome's own and this is only what the water mirrors). Above the line the bed joints are Rome's (uCourse.y); from
// the line down a joint lies on the line and the courses go on from it. soft: how much of the fine figure is left.
const STONE = /* glsl */ `
vec3 stoneAt(vec2 w, float soft) {
  float C = uCourse.x;
  float cy = w.y < 0.0 ? (w.y + uCourse.y) / C - 1.0 : w.y / C;
  float course = floor(cy);
  float fy = fract(cy) * C;
  // the bed joints: the one under this course, the one over it; the course the line cuts ends on the line
  float eb = w.y < 0.0 && course == -1.0 ? min(fy, -w.y) : min(fy, C - fy);
  // long and short stones, their upright joints not quite evenly spaced
  float bl = (1.05 + 0.9 * hash11(course * 4.3 + 0.7)) * uM;
  float bo = hash11(course * 7.7 + 2.0) * 4.0 * uM;
  float bx = (w.x + bo) / bl;
  float bj = floor(bx);
  float j0 = (bj + 0.2 * (hash12(vec2(bj, course)) - 0.5)) * bl, j1 = (bj + 1.0 + 0.2 * (hash12(vec2(bj + 1.0, course)) - 0.5)) * bl;
  float xx = w.x + bo;
  if (xx < j0) { bj -= 1.0; j1 = j0; j0 = (bj + 0.2 * (hash12(vec2(bj, course)) - 0.5)) * bl; }
  else if (xx >= j1) { bj += 1.0; j0 = j1; j1 = (bj + 1.0 + 0.2 * (hash12(vec2(bj + 1.0, course)) - 0.5)) * bl; }
  float ex = min(xx - j0, j1 - xx);
  float id = hash12(vec2(bj * 2.3 + 500.0, course * 17.0));
  // the stone: grey, buff where the bed is richer (in patches with an edge to them), each block its own tone
  vec4 big = nz(w * vec2(0.6, 1.0) + id * 900.0, 130.0);
  vec4 mid = nz(w * vec2(0.4, 1.0) + id * 300.0, 38.0);
  float buff = ss(0.45, 0.55, big.x * 0.7 + mid.y * 0.3);
  vec3 c = mix(vec3(0.325, 0.320, 0.298), vec3(0.337, 0.303, 0.228), buff);
  c *= 0.975 + 0.05 * id + 0.04 * (big.z - 0.5) * 2.0;
  // the travertine's bedding: faint level bands, and its pits: dots lying in rows along the bed, a longer one here and there
  float bed = nz(vec2(w.x * 0.06, w.y * 1.6) + id * 77.0, 14.0).x;
  c *= 1.0 + 0.04 * (bed - 0.5) * 2.0 * soft;
  float rowP = abs(fract(w.y / 9.0 + 0.7 * nz(vec2(w.x * 0.012, w.y * 0.03) + id * 5.0, 3.0).y) - 0.5);
  float row = (1.0 - smoothstep(0.07, 0.2, rowP)) * ss(0.42, 0.6, nz(vec2(w.x * 0.2, w.y) + id * 31.0, 30.0).w);
  float dotp = ss(0.57, 0.68, nz(w + id * 50.0, 0.8).x);
  float pit = row * dotp + 0.45 * ss(0.8, 0.86, nz(vec2(w.x * 0.3, w.y * 1.3) + id * 9.0, 2.0).z);
  c *= 1.0 - 0.24 * pit * soft;
  // the river's damp: a little darker and greener in the last half metre over the line, and on down under it
  float damp = ss(-0.62 * uM, -0.04 * uM, w.y);
  c = mix(c, c * vec3(0.975, 0.99, 0.955), damp * (0.75 + 0.25 * mid.z));
  // the joints: tight, their darkness wandering; an arris broken away here and there
  float jw = 0.45 + 0.55 * ss(0.3, 0.8, nz(w + 13.0, 26.0).w);
  float chip = max(0.0, nz(w * 1.3 + id * 9.0, 7.0).z - 0.62) * 9.0;
  float e = min(ex, eb);
  float j = 1.0 - smoothstep(0.35, 1.25 + chip * step(0.6, id), e);
  c *= 1.0 - 0.36 * j * jw;
  return c;
}
`;

// ---- the river ----------------------------------------------------------------------------------------------------------
export const WATER_FS = /* glsl */ `#version 300 es
${COMMON}
uniform sampler2D uWave;    // the baked field of short waves: RG slope (along its travel, across), B height, in units of their rms
uniform float uSurf;        // the water's length under the line, CSS px: from there down it is the plain sky
uniform vec3 uWind;         // xy: the way the surface travels in the water's plane (unit: x along the wall, y toward the eye); z: the wind's strength, 0..1
uniform vec4 uLamps;        // three lamps' places across, CSS px; w: their light, 0..1
uniform float uSimK;        // how much of the visitor's wake is shown
uniform float uDebug;
${WATER_SIM_GLSL}
${STONE}
const float TIDE_M = ${fl(TIDE_M)};
const float OVER = ${fl(TIDE_OVER)};
// the Tiber's own grey-green, where the surface gives back less than it might
const vec3 BODY = vec3(0.034, 0.050, 0.041);
const vec3 LAMP = vec3(1.0, 0.60, 0.27);
#define SW(kx, ky, om, ph, kk, amp) { float th = q.x * kx + q.y * ky - uT * om + ph; float e = exp(kk * (cos(th) - 1.0)); sS -= vec2(kx, ky) * (amp * kk * sin(th) * e); }
// the baked field read at px water-px a texel, carried along its travel at speed px/s; xy slope, z height (rms units)
vec3 wave(vec2 q, float px, float speed, vec2 off) {
  return (texture(uWave, vec2(q.x - uT * speed, q.y) / (px * ${WAVE_N}.0) + off).rgb - 0.5) * 9.0;
}
// the wet line on the stone: dark weed and slime, paler where it has dried
vec3 tideAt(float x, float h, float tide) {
  vec4 a = nz(vec2(x, h * 3.0), 34.0), b = nz(vec2(x * 1.0, h * 2.0) + 40.0, 5.0);
  vec3 c = mix(vec3(0.030, 0.036, 0.024), vec3(0.070, 0.082, 0.050), ss(0.35, 0.7, a.x) * 0.7 + 0.3 * b.y);
  // wetter and darker toward the water; a paler dried edge at its top
  c *= 0.62 + 0.38 * ss(0.0, tide, h);
  c = mix(c, vec3(0.16, 0.155, 0.13), 0.35 * ss(tide * 0.72, tide, h) * ss(0.4, 0.62, b.z));
  return c;
}
void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale;
  float d = p.y + uBand - uLine;                 // CSS px below the line
  if (d < -OVER - 1.0) { o = vec4(0.0); return; }
  gRailWide = 190.0 * nz(vec2(7.0, d), 210.0).x;
  float tide = TIDE_M * uM;
  vec3 dz = vec3((hash12(gl_FragCoord.xy) - 0.5) / 255.0);
  // ---- over the line: only the wet line's ragged top, laid on the last few px of the stone
  if (d < 0.0) {
    float rag = 1.4 + (OVER - 1.6) * ss(0.25, 0.75, nz(vec2(p.x, 3.0), 11.0).x * 0.7 + nz(vec2(p.x, 9.0), 70.0).y * 0.3);
    // (behind the rail's words its top is the line itself, level: the ink changes there)
    rag = mix(rag, 1.3, railK(p.x));
    float a = 1.0 - smoothstep(0.3, rag, -d);
    vec3 c = railCap(tideAt(p.x, tide + 2.0, tide), p.x);
    o = vec4((toSrgb(c) + dz) * a, a);
    return;
  }
  // ---- the water's edge: level, with the least movement
  float wob = 0.9 * (nz(vec2(p.x - uT * 5.0, uT * 3.0), 46.0).x - 0.5) * 2.0;
  float u = d - tide - wob;                      // CSS px below the water's edge
  if (u < 0.0) {
    vec3 c = railCap(tideAt(p.x, -u, tide), p.x);
    o = vec4(toSrgb(c) + dz, 1.0);
    return;
  }
  // from uSurf down the water is the plain sky, exactly
  if (u >= uSurf) { o = vec4(uEve + dz, 1.0); return; }

  // ---- the surface. The water's plane as it is seen low across it: fine and close-ranked at the wall's foot, broad
  // toward the eye (H0: how far over the edge its vanishing line would lie; F: how deep it runs).
  float H0 = 0.34 * uVH, F = 2.9 * uVH;
  float inv = H0 / (H0 + u);
  vec2 qp = vec2((p.x - 0.5 * uW) * inv, F * u / (H0 + u));
  vec2 D = uWind.xy, Dp = vec2(-D.y, D.x);
  vec2 q = vec2(dot(qp, D), dot(qp, Dp));
  // the breeze's patches: ruffled water and glassy water, drifting; they change how high the ripple stands, never
  // where its crests are
  vec4 gust = nz(vec2(q.x - uT * 13.0, q.y * 0.5) + vec2(13.0, 250.0), 640.0);
  float paws = ss(0.36, 0.66, gust.x * 0.65 + nz(vec2(q.x - uT * 6.0, q.y * 0.6) + vec2(91.0, 37.0), 250.0).z * 0.35);
  vec2 sS = vec2(0.0);
  ${swell()}
  // the short waves: the field at five sizes and headings (the two smallest a third of a turn apart, so the slope
  // changes along the wall as well as toward the eye and a mirrored edge is notched finely, not thrown in lobes)
  vec3 m1 = wave(q, 3.4, 8.0, vec2(0.0));
  vec3 m2 = wave(rot(q, 0.955, 0.296), 5.6, 11.0, vec2(0.37, 0.61));
  vec3 m3 = wave(rot(q, 0.980, -0.199), 1.9, 5.5, vec2(0.11, 0.73));
  vec3 m4 = wave(rot(q, 0.799, 0.602), 1.05, 3.6, vec2(0.53, 0.29));
  vec3 m5 = wave(rot(q, 0.839, -0.545), 1.35, 4.4, vec2(0.83, 0.47));
  float wk = 0.6 + 0.9 * uWind.z;
  vec2 fine = rot(m4.xy, 0.799, -0.602) * 0.5 + rot(m5.xy, 0.839, 0.545) * 0.5;
  vec2 sq = sS + rot(m2.xy, 0.955, -0.296) * 0.55 + (m1.xy * 0.48 + rot(m3.xy, 0.980, 0.199) * 0.42 + fine * 0.7) * (0.4 + 0.6 * paws);
  vec2 s = (D * sq.x + Dp * sq.y) * wk;          // the slope, in the water's plane (x along the wall, y toward the eye), about one unit
  float rungs = dot(vec2(D.y, Dp.y), fine) * wk; // the smallest waves' lean to the eye alone: a lamp's rungs
  // what the visitor has done to it: the simulated water's slope (the field lies in the water's plane)
  vec4 sim = waterSim(qp);
  vec2 sw = sim.xy * uSimK;
  sw /= 1.0 + length(sw) / 2.4;
  s += sw;
  // the surface stills toward the eye, until it is plain
  float calm = 1.0 - s5(0.4 * uSurf, 0.95 * uSurf, u);

  // ---- what the water mirrors, moved by the slope. Seen this low, a facet tilted toward the eye moves what it
  // mirrors up or down the water many times farther than one tilted along the wall moves it sideways; and the
  // farther from the wall's foot, the farther it is moved. So the wall stands nearly whole at its foot and breaks
  // toward the eye, and the half second of the frame is four looks along that movement.
  float top = tide + 0.275 * uVH;                // the wall's top in the water, CSS px over the edge (the coping, mirrored)
  float qRef = F * top / (H0 + top);
  // (behind the rail's words the water is glassy: the wall's top lies level in it, and the ink changes on that line)
  float rk = railK(p.x);
  float A = (4.0 + 19.0 * min(qp.y / qRef, 2.2)) * calm * (1.0 - rk);
  float xm = p.x + 0.08 * A * s.x;
  float cop = top - 0.07 * uM;
  vec3 eve = toLin(uEve);
  vec3 R = vec3(0.0);
  float skyK = 0.0, hm0 = 0.0;
  for (int i = 0; i < 4; i++) {
    float f = i == 0 ? 1.0 : i == 1 ? 0.58 : i == 2 ? 0.16 : -0.26;
    float wgt = i == 0 ? 0.3 : i == 1 ? 0.28 : i == 2 ? 0.24 : 0.18;
    float hm = max(u + A * s.y * f, 0.0);        // the height mirrored here, CSS px over the water's edge
    if (i == 0) hm0 = hm;
    // the stone as the water keeps it: its broad tones, its damp foot, rain's runs (upright, so they stay), a hint
    // of its bed joints
    float wy = tide - hm;
    vec4 big = nz(vec2(xm * 0.55, wy), 330.0);
    vec3 wall = mix(vec3(0.342, 0.326, 0.305), vec3(0.365, 0.318, 0.235), ss(0.4, 0.66, big.x) * 0.8);
    wall *= (0.9 + 0.2 * big.z) * (0.86 + 0.28 * nz(vec2(xm, hm * 0.1), 17.0).y);
    wall = mix(wall, wall * vec3(0.86, 0.94, 0.8), ss(-0.62 * uM, -0.04 * uM, wy));
    float fy = fract((wy + uCourse.y) / uCourse.x) * uCourse.x;
    wall *= 1.0 - 0.22 * (1.0 - smoothstep(0.5, 2.5, min(fy, uCourse.x - fy)));
    // (the coping: a paler course at the wall's head, no more; a line drawn here is thrown about by the ripple into
    // the contours of a map)
    wall = mix(wall, vec3(0.37, 0.355, 0.33), 0.7 * smoothstep(cop - 5.0, cop + 5.0, hm));
    vec3 c = mix(tideAt(xm, hm, tide), wall, smoothstep(tide - 1.5, tide + 1.5, hm));
    float sk = smoothstep(top - 1.5, top + 1.5, hm);
    // the lamp standards on the coping: a block, a short iron stem, the lantern's frame
    float iron = 0.0, stem = 0.022 * uVH;
    for (int j = 0; j < 3; j++) {
      float lx = j == 0 ? uLamps.x : j == 1 ? uLamps.y : uLamps.z;
      float ax = abs(xm - lx), hh = hm - top;
      float b = (1.0 - smoothstep(1.8, 3.2, ax)) * (1.0 - smoothstep(stem - 3.0, stem, hh));
      b = max(b, (1.0 - smoothstep(8.0, 10.0, ax)) * (1.0 - smoothstep(8.0, 11.0, hh)));
      b = max(b, 0.7 * (1.0 - smoothstep(5.0, 7.0, ax)) * smoothstep(stem - 5.0, stem - 2.0, hh) * (1.0 - smoothstep(stem + 19.0, stem + 23.0, hh)));
      iron = max(iron, b * step(0.0, hh));
    }
    // the water gives back less than it is shown: little of the stone, more of the sky
    c = mix(BODY, c, 0.25);
    vec3 sc = mix(BODY, mix(eve, vec3(0.02, 0.022, 0.022), iron), 0.47);
    R += wgt * mix(c, sc, sk);
    skyK += wgt * sk;
  }
  // toward the eye the water gives back all of the sky
  float give = s5(0.3 * uSurf, 0.95 * uSurf, u);
  vec3 col = mix(R, mix(R, eve, skyK), give);
  // the faces of the ripple, barely: lighter where they lean to the sky, darker where they lean to the eye, so the
  // mirrored sky is water and not paper
  col *= 1.0 + 0.05 * clamp(s.y, -1.5, 1.5) * calm * (0.35 + 0.65 * paws);
  // and here and there a facet leans far enough to give back the sky from inside the wall's reflection: a thin pale line
  float line = ss(1.05, 1.9, s.y + 0.5 * rungs) * (1.0 - skyK) * calm * (1.0 - rk);
  col = mix(col, mix(BODY, eve, 0.47), 0.4 * line);
  // ---- the lamps: each one's light lies down the water in a ladder. Where the facets have faced it in the frame's
  // half second (a soft streak, longer toward the eye), and the ones that face it now (its rungs)
  float lad = 0.0, bloom = 0.0;
  float stem = 0.022 * uVH, ly = top + stem + 9.0;
  float band = ss(-0.1, 0.5, rungs);
  for (int j = 0; j < 3; j++) {
    float lx = j == 0 ? uLamps.x : j == 1 ? uLamps.y : uLamps.z;
    float ax = xm - lx, dy = u - ly, dn = hm0 - ly;
    float wd = 5.5 + 3.5 * band;
    float gx = exp(-ax * ax / (2.0 * wd * wd));
    float len = dy > 0.0 ? 6.0 + 2.3 * A : 4.0 + 0.6 * A;
    float streak = exp(-dy * dy / (2.0 * len * len));
    float rung = exp(-dn * dn / (2.0 * 5.0 * 5.0));
    lad += gx * (streak * (0.1 + 0.95 * band) + rung * 1.1);
    bloom += exp(-(ax * ax + dy * dy) / (2.0 * 30.0 * 30.0));
  }
  // (orange at its edges, near white where it is brightest)
  col += (LAMP * lad + vec3(0.5, 0.42, 0.28) * lad * lad + LAMP * bloom * 0.05) * uLamps.w * (0.45 + 0.55 * calm);
  // the still edge: a hair of light where the water meets the wet stone
  col = mix(col, eve * 0.7, 0.45 * exp(-u * u / 1.8) * (1.0 - rk));
  // behind the rail's words: light ink on the wall's reflection, dark ink on the sky's
  if (u < top) col = railCap(col, p.x);
  else col = railKnee(col, p.x);
  if (uDebug == 2.0) col = vec3(0.5 + s * 0.25, 0.5);
  vec3 outc = toSrgb(col);
  outc = mix(outc, uEve, s5(0.52 * uSurf, uSurf, u));
  o = vec4(outc + dz, 1.0);
}`;

// ---- the haze's version: the wall carried on under the line ------------------------------------------------------------
export const WALL_FS = /* glsl */ `#version 300 es
${COMMON}
${STONE}
void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale;
  float d = p.y + uBand - uLine;
  if (d < 0.0) { o = vec4(0.0); return; }
  vec3 col = railKnee(stoneAt(vec2(p.x, d), 1.0), p.x);
  o = vec4(toSrgb(col) + (hash12(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

export const HAZE_FS = /* glsl */ `#version 300 es
${COMMON}
uniform float uSurf;        // the haze's depth under the line, CSS px: whole from there down
void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale;
  float d = p.y + uBand - uLine;
  if (d < 0.0) { o = vec4(0.0); return; }
  vec3 dz = vec3((hash12(gl_FragCoord.xy) - 0.5) / 255.0);
  if (d >= uSurf) { o = vec4(uEve + dz, 1.0); return; }
  float v = d / uSurf;
  // slow billows: three sizes of the smooth noise, drifting along the wall and rising a little, each at its own pace
  vec2 hp = vec2(p.x, d);
  float n1 = nz(hp * vec2(0.5, 1.0) + vec2(uT * 9.0, uT * 2.6), 560.0).x;
  float n2 = nz(hp * vec2(0.55, 1.0) + vec2(uT * 15.0, uT * 4.4) + 300.0, 210.0).y;
  float n3 = nz(hp * vec2(0.6, 1.0) + vec2(uT * 23.0, uT * 7.0) + 77.0, 74.0).z;
  float lift = ((0.56 * n1 + 0.30 * n2 + 0.14 * n3) - 0.5) * 2.6;
  // its depth: nothing at the line, whole at its foot; the billows carry its contours up and down between
  float g = 4.0 * v * (1.0 - v);
  float a = s5(0.0, 1.0, v * 1.12 + lift * 0.55 * g);
  // thin skeins standing higher up the wall than the body of it
  float skein = ss(0.58, 0.8, n2 * 0.6 + n3 * 0.4) * ss(0.02, 0.2, v) * (1.0 - ss(0.3, 0.7, v));
  a = max(a, 0.2 * skein);
  // lighter and darker veils in it, gone by its foot
  vec3 c = uEve * (1.0 + (0.05 * (n2 - 0.5) + 0.035 * (n3 - 0.5)) * (1.0 - s5(0.5, 1.0, v)));
  o = vec4((c + dz) * a, a);
}`;

// ---- the plain sky and its turn -------------------------------------------------------------------------------------
export const COVER_FS = /* glsl */ `#version 300 es
${COMMON}
uniform float uY;           // the page's place: the window's top, document px
uniform vec4 uTurn;         // document px: the evening holds to x, the afternoon is whole by y; the sky thins from z and is gone by w
uniform vec3 uFar;          // Florence's far lens: the row of its level in the window, its focal length (CSS px); z unused
vec3 s8(float r, float g, float b) { return vec3(r, g, b) / 255.0; }
// Florence's sky by its height over the far view's level (_florence-glsl.ts SKY_FS skyAt: frame -004's blues)
vec3 skyAt(float te) {
  if (te > 0.4) return mix(s8(1.0, 60.0, 117.0), s8(0.0, 47.0, 105.0), smoothstep(0.4, 0.62, te));
  if (te > 0.22) return mix(s8(8.0, 72.0, 123.0), s8(1.0, 60.0, 117.0), (te - 0.22) / 0.18);
  if (te > 0.11) return mix(s8(28.0, 87.0, 130.0), s8(8.0, 72.0, 123.0), (te - 0.11) / 0.11);
  if (te > 0.05) return mix(s8(56.0, 101.0, 133.0), s8(28.0, 87.0, 130.0), (te - 0.05) / 0.06);
  return mix(s8(84.0, 115.0, 136.0), s8(56.0, 101.0, 133.0), clamp(te / 0.05, 0.0, 1.0));
}
void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale;
  float docY = p.y + uBand;
  if (docY < uLine) { o = vec4(0.0); return; }
  float row = docY - uY;                         // the row of the window
  float k = s5(uTurn.x, uTurn.y, docY);
  vec3 c = mix(uEve, skyAt((uFar.x - row) / uFar.y), k);
  float a = 1.0 - s5(uTurn.z, uTurn.w, docY);
  c += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(c * a, a);
}`;
