// Holy Cities, the lights going down and the door of light: pinned stills for Jack to approve or refuse (lab only).
//
//   ?state=sepulchre            the Holy Sepulchre group on its ground (scroll for the second and third rows)
//   ?state=door&open=0..1       the passage from the church to the Wall; 0 the door shut, 1 the Wall's ground
//   ?state=wall                 the Western Wall group on its ground, after the door
//
// Nothing moves: every state is a still, the same for a visitor who prefers reduced motion and on a phone. The
// ground is one WebGL2 canvas fixed behind the page, re-drawn only on load, resize and scroll; at most 2.45
// megapixels whatever the window and the pixel ratio (the ground is soft light, dithered; the hard edges are drawn
// analytically). The candle flames' cores are SVG over it, at the screen's own resolution, so they stay crisp at 2x.
//
// What is SAMPLED (all from Jack's photographs; values and the method in _holy-cities-door-palette.ts):
//   - the church's black (DSC_7346's edges: 0 0 0), so the candles photograph has no rectangle round it;
//   - the colour of each Holy Sepulchre photograph's edges, which the ground continues a little way where it meets
//     the frame, and each photograph's light by height (the brightest tenth of 16 bands), which the ground carries
//     beside the frame at the same height: the gold beside the lattice window, the teal beside the scarf;
//   - the candle flames: their heights in the frame, their size (5 x 21 px in the 1200 px frame), the core's colour,
//     the base's orange, and the halo's fall-off, ring by ring, out to the dim red of the arch they light;
//   - the Wall's stone, band by band in each of the five Wall frames, and the paler top and warmer middle of all
//     five together: the daylight through the door, the Wall's ground, and the stone colour of the church's walls
//     and floor in the passage (the light on them is daylight; the colour of the stone is the Wall's).
// What is DRAWN (designed here, not measured):
//   - where the continuation candles stand (a stand of five tapers, one tall taper, a stand of three, a single,
//     then one beside each of the next two rows), at the sampled heights and sizes, fewer with distance;
//   - the passage: a door of 2.3 x 4.6 m (1:2) in a stone wall 1 m thick, two leaves opening inward, the viewer
//     14 m away, walking through as the leaves open. Its light is computed, not painted: the floor, the jambs'
//     inner faces, the leaves and the air are lit by the daylight seen through the opening (Lambert's polygon
//     form factor of the visible opening from each point), the polished floor reflects the opening, the eye adapts
//     (exposure follows how much of the screen is daylight), and glare spreads round the brightest part;
//   - the quiet variation of the Wall's ground (two octaves of smooth noise in tone and in warmth, between the
//     soldier's warm stone and the prayer shawl's cool grey); no blocks, joints or notes are drawn.
import { CHURCH, WALL, WALL_GROUND, FLAME, FLAME_HEIGHTS, type ChurchPhoto, type WallPhoto } from './_holy-cities-door-palette';

export type DoorState = 'sepulchre' | 'door' | 'wall';
export const THUMB = (id: string) => `http://127.0.0.1:8774/img/thumbs/${id}.jpg`;
const MAX_PIXELS = 2.45e6;
/** the eye's exposure in the dark church, relative to the Wall's daylight (1) */
const E0 = 14;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hex = (h: string): [number, number, number] => {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
const lin1 = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const lin = (h: string): [number, number, number] => hex(h).map((c) => lin1(c / 255)) as [number, number, number];
const srgb1 = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const relLum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** OKLCH to sRGB (0..1, clipped), for the label inks. */
function oklch(L: number, C: number, hDeg: number): [number, number, number] {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [r, g, bb].map((c) => clamp01(srgb1(clamp01(c)))) as [number, number, number];
}

// ---------------------------------------------------------------------------------------------------------------
// The candles beyond the photograph (state 1). Drawn: positions are chosen; heights and sizes are the frame's.
// `at`: where the stand is, as a share of the ground between the frame's right edge and the window's; flames: [dx px
// at a 1200 px frame, height in the frame, size].
const STANDS: { at: number; v: number; flames: [number, number, number][] }[] = [
  // a stand of five tapers, like the stands in the frame; tips at the clusters' heights
  { at: 0.17, v: 0.5, flames: [[0, -0.004, 1], [10, -0.013, 0.95], [19, 0.003, 1], [29, -0.008, 0.9], [37, 0.006, 0.85]] },
  // one tall taper, as the one at 0.40 in the frame
  { at: 0.43, v: FLAME_HEIGHTS.tallest + 0.006, flames: [[0, 0, 0.95]] },
  // a stand of three, further off and smaller
  { at: 0.63, v: 0.517, flames: [[0, 0, 0.78], [9, -0.009, 0.74], [17, 0.003, 0.76]] },
  // one, further still
  { at: 0.87, v: 0.474, flames: [[0, 0, 0.62]] },
];

/** The passage's candles, in the church's space (m): x across, y up, z away from the viewer. Drawn. */
const DOOR_CANDLES: [number, number, number, number][] = [
  // a stand of five on the left
  [-3.3, 1.62, 6.2, 1], [-3.18, 1.55, 6.2, 1], [-3.06, 1.66, 6.25, 1], [-2.95, 1.58, 6.2, 0.95], [-2.84, 1.64, 6.25, 0.9],
  // a tall single on the right, nearer
  [2.6, 1.95, 4.6, 1],
  // a stand of three on the right, further
  [2.2, 1.6, 9.4, 1], [2.31, 1.56, 9.4, 1], [2.41, 1.63, 9.45, 1],
  // two singles far off by the door's wall
  [-2.1, 1.7, 12.2, 1], [3.6, 1.55, 12.6, 1],
];

// ---------------------------------------------------------------------------------------------------------------
const VERT = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
uniform vec2 uRes;       // canvas px
uniform vec2 uView;      // window, CSS px
uniform int uMode;       // 0 church ground, 1 door, 2 wall ground
uniform sampler2D uChurch;  // 208 x n: top 0..47, right 48..95, bottom 96..143, left 144..191, breath 192..207 (sRGB)
uniform sampler2D uStone;   // 8 x n (sRGB)
uniform vec4 uRect[6];      // photographs on screen, CSS px (x0, y0, x1, y1)
uniform int uRow[6];
uniform int uN;
uniform vec4 uCand[24];     // candle flames on screen: x, y (CSS px), size (1 = a flame of the frame at 1200 px), gain
uniform int uNC;
uniform float uBreath, uRailX;
uniform float uBreathK[6];
uniform float uEdgeK[6];
uniform float uEdgeL[6];
// the Wall's ground
uniform vec3 uWTop, uWUpper, uWLower, uWBottom, uWCool, uWWarm;
uniform float uFieldY;      // the field's top, in window CSS px (moves with the page)
uniform float uFieldH;      // one screen
// the passage
uniform vec3 uCam;
uniform float uF;
uniform vec2 uC;
uniform vec4 uDoor;         // width, height, distance, wall thickness (m)
uniform float uTheta, uExpo, uSky, uAmb, uSigma, uPolish, uGlare, uGap;
uniform vec4 uGlareRect;
uniform vec3 uSkyCol;       // linear: the colour of the daylight that comes in
uniform vec3 uStoneCol;     // linear albedo colour of the church's stone (the Wall's)
uniform float uFieldOnly;   // 1 when the screen is all daylight (no grain: it is the Wall's ground)

const float PI = 3.14159265;
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
uint hashu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float rnd(vec2 p, uint s) { return float(hashu(uint(p.x) * 1973u + uint(p.y) * 9277u + s * 26699u) & 0xffffffu) / 16777216.0; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// smooth value noise
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { return 0.62 * vnoise(p) + 0.27 * vnoise(p * 2.03 + 7.1) + 0.11 * vnoise(p * 4.11 + 3.7); }

// n samples from column base: the edges have 48, the breath 16
vec3 strip(int row, int base, float t, int n) {
  float fn = float(n);
  float x = clamp(t * fn - 0.5, 0.0, fn - 1.0);
  int i0 = int(floor(x)); int i1 = min(i0 + 1, n - 1); float f = x - float(i0);
  vec3 a = texelFetch(uChurch, ivec2(base + i0, row), 0).rgb;
  vec3 b = texelFetch(uChurch, ivec2(base + i1, row), 0).rgb;
  return toLin(mix(a, b, f));
}
vec3 stone(int row, float t) {
  float x = clamp(t * 8.0 - 0.5, 0.0, 7.0);
  int i0 = int(floor(x)); int i1 = min(i0 + 1, 7); float f = x - float(i0);
  return toLin(mix(texelFetch(uStone, ivec2(i0, row), 0).rgb, texelFetch(uStone, ivec2(i1, row), 0).rgb, f));
}

// A candle's light on the ground (linear), sampled from the isolated flame of DSC_7346: the halo's orange-red at 6 to
// 8 px (41 8 0, 20 4 0), and the dim red the stone round the candles takes, 12 1 0, out to tens of px.
vec3 candles(vec2 p, float scale) {
  vec3 L = vec3(0.0);
  for (int k = 0; k < 24; k++) {
    if (k >= uNC) break;
    vec4 c = uCand[k];
    float s = c.z * scale;
    vec2 v = (p - c.xy) / vec2(1.0, 1.35);
    float r = length(v) / max(s, 0.05);
    L += c.w * (vec3(0.70, 0.085, 0.004) * exp(-r / 2.3)
              + vec3(0.022, 0.0045, 0.0006) * exp(-r / 8.0)
              + vec3(0.0034, 0.00045, 0.00003) * exp(-r / 30.0));
  }
  return L;
}

// ---------------- the church's ground ----------------
vec3 churchGround(vec2 p) {
  float d1 = 1e6, d2 = 1e6;
  for (int i = 0; i < 6; i++) {
    if (i >= uN) break;
    vec4 r = uRect[i]; float d = length(p - clamp(p, r.xy, r.zw));
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  // 0 in a gutter between two photographs, 1 in open ground: the gutters stay the church's black
  float openG = smoothstep(20.0, 110.0, d1 + d2);
  vec3 L = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= uN) break;
    vec4 r = uRect[i]; int row = uRow[i];
    vec2 q = clamp(p, r.xy, r.zw); vec2 dv = p - q; float d = length(dv);
    if (d <= 0.0) continue;
    float u = (q.x - r.x) / (r.z - r.x), v = (q.y - r.y) / (r.w - r.y);
    vec3 side = dv.x < 0.0 ? strip(row, 144, v, 48) : strip(row, 48, v, 48);
    vec3 tb = dv.y < 0.0 ? strip(row, 0, u, 48) : strip(row, 96, u, 48);
    float wx = abs(dv.x), wy = abs(dv.y);
    vec3 ce = (side * wx + tb * wy) / max(wx + wy, 1e-4);
    // the frame's own edge light, carried a short way out (a feather, so a lit edge is not cut off)
    L += ce * uEdgeK[i] * exp(-d / uEdgeL[i]) * openG;
    // its light by height, beside it: from nothing at the frame's edge (whose dark it matches) to a breath a
    // hand's width out, then away into the dark; softened along the height; never into the rail
    float hgt = r.w - r.y;
    float vv = (p.y - r.y) / hgt;
    float ax = abs(dv.x);
    if (ax > 0.0 && uBreathK[i] > 0.0) {
      vec3 b = vec3(0.0);
      for (int k = -3; k <= 3; k++) b += strip(row, 192, clamp(vv + float(k) * 0.06, 0.0, 1.0), 16) * (4.0 - abs(float(k)));
      b /= 16.0;
      b = max(mix(vec3(lum(b)), b, 1.5), 0.0);
      float dy = max(max(-vv, vv - 1.0), 0.0);
      float vf = exp(-dy * dy / (0.2 * 0.2));
      float ramp = (1.0 - exp(-ax / 90.0)) * exp(-ax / 420.0);
      float rail = mix(0.55, 1.0, smoothstep(uRailX - 220.0, uRailX + 40.0, p.x));
      L += b * uBreath * uBreathK[i] * ramp * vf * rail * openG;
    }
  }
  L += candles(p, 1.0) * smoothstep(0.0, 150.0, d1);
  return L;
}

// ---------------- the Wall's ground ----------------
vec3 wallField(vec2 q) {
  float t = q.y / uFieldH;
  vec3 c = mix(uWTop, uWUpper, smoothstep(0.0, 0.55, t));
  c = mix(c, uWLower, smoothstep(0.4, 1.05, t));
  c = mix(c, uWBottom, smoothstep(1.0, 1.9, t));
  vec2 s = q / uFieldH;
  // tone: broad, slow swells of light (about a screen across) and a finer, fainter drift
  float tone = fbm(s * vec2(0.85, 1.25) + vec2(3.7, 1.3)) - 0.5;
  float tone2 = fbm(s * vec2(2.3, 3.1) + vec2(11.0, -4.0)) - 0.5;
  // warmth: drift between the shawl's cool grey and the soldier's warm stone, keeping the tone
  float warm = fbm(s * vec2(0.6, 0.9) + vec2(-5.1, 8.2)) - 0.5;
  vec3 cool = uWCool / lum(uWCool), wrm = uWWarm / lum(uWWarm);
  c = mix(c, lum(c) * mix(cool, wrm, clamp(0.5 + warm * 1.8, 0.0, 1.0)), 0.5);
  c *= 1.0 + 0.24 * tone + 0.08 * tone2;
  // the flat February light, from above and a little from the left
  c *= 1.0 + 0.07 * (1.0 - smoothstep(0.0, 1.0, t)) + 0.03 * (0.5 - s.x / 1.7);
  return c;
}
vec3 wallGround(vec2 p) {
  vec3 c = wallField(vec2(p.x, p.y - uFieldY));
  // beside a photograph the ground takes the colour of its stone at that height (the soldier's warm stone, the
  // prayer shawl's grey), at the ground's own tone: no darker ring round a frame
  vec3 hue = vec3(0.0); float wsum = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= uN) break;
    vec4 r = uRect[i]; vec2 q = clamp(p, r.xy, r.zw); float d = length(p - q);
    if (d <= 0.0) continue;
    float vv = (p.y - r.y) / (r.w - r.y);
    float dy = max(max(-vv, vv - 1.0), 0.0);
    vec3 st = stone(uRow[i], clamp(vv, 0.0, 1.0));
    float w = exp(-d / 240.0) * exp(-dy * dy / 0.04);
    hue += st / lum(st) * w; wsum += w;
  }
  if (wsum > 0.0) c = mix(c, lum(c) * hue / wsum, min(wsum, 1.0) * 0.5);
  return c;
}

// ---------------- the passage ----------------
// Lambert: form factor from a point with normal n to a polygon in front of it
float ffPoly(vec3 P, vec3 n, vec3 v[5], int m) {
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= m) break;
    vec3 a = normalize(v[i] - P); vec3 b = normalize(v[(i + 1) % m] - P);
    vec3 cr = cross(a, b); float l = length(cr);
    if (l < 1e-7) continue;
    s += acos(clamp(dot(a, b), -1.0, 1.0)) * dot(n, cr / l);
  }
  return abs(s) / (2.0 * PI);
}
int clipQuad(vec3 q[4], vec3 P, vec3 n, out vec3 v[5]) {
  int m = 0;
  for (int i = 0; i < 4; i++) {
    vec3 a = q[i], b = q[(i + 1) % 4];
    float da = dot(n, a - P) - 1e-4, db = dot(n, b - P) - 1e-4;
    if (da >= 0.0 && m < 5) { v[m] = a; m++; }
    if ((da >= 0.0) != (db >= 0.0) && m < 5) { v[m] = a + (b - a) * (da / (da - db)); m++; }
  }
  return m;
}
float ffRect(vec3 P, vec3 n, vec4 A, float z) {
  if (A.z <= A.x || A.w <= A.y) return 0.0;
  vec3 q[4] = vec3[4](vec3(A.x, A.y, z), vec3(A.z, A.y, z), vec3(A.z, A.w, z), vec3(A.x, A.w, z));
  vec3 v[5]; int m = clipQuad(q, P, n, v);
  if (m < 3) return 0.0;
  return ffPoly(P, n, v, m);
}
// The opening as seen from P: the part of the outer face's opening visible through the inner one and, if asked,
// between the leaves. A rectangle in the plane z (the inner face, or the outer face for points in the doorway).
vec4 aperture(vec3 P, bool leaves, out float z) {
  float W = uDoor.x, Hd = uDoor.y, D = uDoor.z, T = uDoor.w;
  if (P.z >= D) { z = D + T; return vec4(-0.5 * W, 0.0, 0.5 * W, Hd); }
  z = D;
  float k = (D - P.z) / (D + T - P.z);
  vec4 A = vec4(P.x + (-0.5 * W - P.x) * k, P.y + (0.0 - P.y) * k, P.x + (0.5 * W - P.x) * k, P.y + (Hd - P.y) * k);
  A = vec4(max(A.x, -0.5 * W), max(A.y, 0.0), min(A.z, 0.5 * W), min(A.w, Hd));
  if (leaves) {
    float xL = -0.5 * W + 0.5 * W * cos(uTheta), zf = D - 0.5 * W * sin(uTheta);
    if (P.z < zf - 1e-3) {
      float mm = (D - P.z) / (zf - P.z);
      A.x = max(A.x, P.x + (xL - P.x) * mm);
      A.z = min(A.z, P.x + (-xL - P.x) * mm);
    } else {
      A.x = max(A.x, xL); A.z = min(A.z, -xL);
    }
  }
  return A;
}
// the light thrown back by the lit floor, as a soft source on the floor inside the door
float ambient(vec3 P) {
  vec3 c = vec3(0.0, 0.0, uDoor.z - 2.2);
  vec3 d = P - c;
  return uAmb * uGap * (0.06 / (1.0 + dot(d, d) / 20.0) + 0.94 * exp(-dot(d, d) / 3.5));
}
// a leaf as a box: hinge at (sx * W/2, 0, D), along u, thickness along the exterior normal
bool leafHit(vec3 C, vec3 d, float sx, out float t, out vec3 n, out int face) {
  float W = uDoor.x, Hd = uDoor.y, D = uDoor.z;
  vec3 h0 = vec3(sx * 0.5 * W, 0.0, D);
  vec3 e1 = vec3(-sx * cos(uTheta), 0.0, -sin(uTheta));
  vec3 e2 = vec3(-sx * sin(uTheta), 0.0, cos(uTheta));
  vec3 lo = vec3(dot(C - h0, e1), dot(C - h0, e2), C.y);
  vec3 ld = vec3(dot(d, e1), dot(d, e2), d.y);
  vec3 bmin = vec3(0.0, 0.0, 0.0), bmax = vec3(0.5 * W, 0.09, Hd);
  ld = mix(ld, vec3(1e-6), step(abs(ld), vec3(1e-6)));
  vec3 inv = 1.0 / ld;
  vec3 t0 = (bmin - lo) * inv, t1 = (bmax - lo) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
  if (b < max(a, 0.0) || a <= 0.0) return false;
  t = a;
  if (a == tn.x) { face = ld.x < 0.0 ? 2 : 3; n = ld.x < 0.0 ? e1 : -e1; }
  else if (a == tn.y) { face = ld.y > 0.0 ? 0 : 1; n = ld.y > 0.0 ? -e2 : e2; }
  else { face = 4; n = vec3(0.0, sign(-ld.z), 0.0); }
  return true;
}

vec3 doorScene(vec2 p, out float outside) {
  float W = uDoor.x, Hd = uDoor.y, D = uDoor.z, T = uDoor.w;
  vec3 C = uCam;
  vec3 d = normalize(vec3((p.x - uC.x) / uF, -(p.y - uC.y) / uF, 1.0));
  float tHit = 1e9; int kind = 0; vec3 n = vec3(0.0); int face = -1;
  outside = 0.0;
  if (C.z >= D + T) { outside = 1.0; return vec3(0.0); }
  // floor
  if (d.y < 0.0) {
    float t = -C.y / d.y; vec3 P = C + t * d;
    if (P.z < D || (P.z < D + T && abs(P.x) < 0.5 * W)) { tHit = t; kind = 1; n = vec3(0, 1, 0); }
  }
  // the wall's inner face, and the doorway
  float tw = (D - C.z) / d.z;
  if (C.z < D && tw < tHit) {
    vec3 Q = C + tw * d;
    if (abs(Q.x) > 0.5 * W || Q.y > Hd) { tHit = tw; kind = 2; n = vec3(0, 0, -1); }
  }
  if (kind == 0 || (kind == 1 && C.z + tHit * d.z >= D)) {
    // inside the doorway: out through the outer face, or onto a jamb or the lintel
    float to = (D + T - C.z) / d.z; vec3 R = C + to * d;
    if (abs(R.x) > 0.5 * W || R.y > Hd) {
      float tx = d.x < 0.0 ? (-0.5 * W - C.x) / d.x : (0.5 * W - C.x) / d.x;
      float ty = d.y > 0.0 ? (Hd - C.y) / d.y : 1e9;
      float tr = min(tx, ty);
      if (tr < tHit) { tHit = tr; kind = 3; n = tx < ty ? vec3(d.x < 0.0 ? 1.0 : -1.0, 0.0, 0.0) : vec3(0, -1, 0); }
    }
  }
  // the leaves
  float tl; vec3 nl; int fl;
  if (leafHit(C, d, -1.0, tl, nl, fl) && tl < tHit) { tHit = tl; kind = 4; n = nl; face = fl; }
  if (leafHit(C, d, 1.0, tl, nl, fl) && tl < tHit) { tHit = tl; kind = 4; n = nl; face = fl; }

  vec3 Lsky = uSkyCol * uSky;
  vec3 col = vec3(0.0);
  vec3 P = C + tHit * d;
  float zA; vec4 A;
  if (kind == 0) {
    outside = 1.0;
  } else if (kind == 1) {
    A = aperture(P, true, zA);
    float F = ffRect(P, vec3(0, 1, 0), A, zA);
    // worn flagstones, as tone only: broad patches and a finer mottle
    float var = (0.74 + 0.52 * fbm(P.xz * vec2(0.75, 0.6))) * (0.88 + 0.24 * fbm(P.xz * vec2(4.0, 3.3) + 9.0));
    vec3 alb = uStoneCol * 0.62 * var;
    col = alb * (Lsky * F + uSkyCol * ambient(P));
    // the polished floor gives back the opening, smeared along the line of sight
    vec3 rd = vec3(d.x, -d.y, d.z);
    float tz = (zA - P.z) / rd.z; vec3 Q = P + tz * rd;
    float sx = 0.02 + 0.035 * tz, sy = 0.10 + 0.22 * tz;
    float inX = smoothstep(A.x - sx, A.x + sx, Q.x) * (1.0 - smoothstep(A.z - sx, A.z + sx, Q.x));
    float inY = smoothstep(A.y - sy, A.y + sy, Q.y) * (1.0 - smoothstep(A.w - sy, A.w + sy, Q.y));
    float fres = 0.04 + 0.96 * pow(1.0 - abs(d.y), 5.0);
    float polish = 0.55 + 0.45 * fbm(P.xz * vec2(1.7, 0.5) + 4.0);
    col += uSkyCol * 1.4 * inX * inY * fres * uPolish * polish;
  } else if (kind == 2) {
    float var = (0.78 + 0.44 * fbm(P.xy * vec2(0.7, 0.55) + 2.0)) * (0.9 + 0.2 * fbm(P.xy * vec2(5.0, 4.0) + 6.0));
    col = uStoneCol * 0.7 * var * uSkyCol * ambient(P);
  } else if (kind == 3) {
    A = vec4(-0.5 * W, 0.0, 0.5 * W, Hd); zA = D + T;
    float F = ffRect(P, n, A, zA);
    // dressed stone under grazing daylight: broad tone and a finer tooling, as light only
    vec2 uv = abs(n.x) > 0.5 ? P.zy : P.zx;
    float var = (0.86 + 0.28 * fbm(uv * vec2(1.1, 0.7))) * (0.9 + 0.2 * fbm(uv * vec2(9.0, 7.0) + 3.0));
    col = uStoneCol * 0.7 * var * (Lsky * F + uSkyCol * ambient(P));
  } else {
    // a leaf: dark wood; its exterior face and its free edge see the daylight
    vec3 wood = vec3(0.07, 0.048, 0.033);
    float lit = 0.0;
    if (face == 1 || face == 2) { A = aperture(P, false, zA); lit = ffRect(P, n, A, zA); }
    col = wood * (Lsky * lit + uSkyCol * ambient(P) * 0.8);
  }
  // the air: daylight scattered toward the eye, sky through the opening's upper part, the outside's stone below
  if (C.z < D) {
    float tEnd = min(tHit, (D - C.z) / d.z);
    const int NS = 18;
    float dt = tEnd / float(NS), j = ign(gl_FragCoord.xy);
    float acc = 0.0;
    for (int s = 0; s < NS; s++) {
      vec3 X = C + d * ((float(s) + j) * dt);
      float z; vec4 Ap = aperture(X, true, z);
      if (Ap.z <= Ap.x || Ap.w <= Ap.y) continue;
      vec3 cen = vec3(0.5 * (Ap.x + Ap.z), 0.5 * (Ap.y + Ap.w), z);
      vec3 nn = normalize(cen - X);
      vec4 Au = vec4(Ap.x, max(Ap.y, X.y), Ap.z, Ap.w);
      vec4 Al = vec4(Ap.x, Ap.y, Ap.z, min(Ap.w, X.y));
      // forward scattering (Henyey-Greenstein, g 0.55, relative to isotropic): the air glows most along the line
      // of sight to the opening, so the church stays dark away from it
      float cs = dot(nn, d);
      float hg = 0.6975 / pow(1.3025 - 1.1 * cs, 1.5);
      acc += (ffRect(X, nn, Au, z) + 0.1 * ffRect(X, nn, Al, z)) * dt * hg;
    }
    col += Lsky * acc * uSigma;
  }
  return col;
}

float erf_(float x) {
  float s = sign(x); x = abs(x); float t = 1.0 / (1.0 + 0.3275911 * x);
  float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return s * y;
}
float boxBlur(vec2 p, vec4 R, float s) {
  float k = 0.70710678 / s;
  return 0.25 * (erf_((R.z - p.x) * k) - erf_((R.x - p.x) * k)) * (erf_((R.w - p.y) * k) - erf_((R.y - p.y) * k));
}
vec3 tone(vec3 c) {
  // identity up to 0.5 (so the Wall's ground at exposure 1 is exactly its sampled colour), then a soft shoulder
  // that keeps the hue and the gradient of an over-bright opening
  float Y = lum(c);
  const float K = 0.5;
  if (Y > K) {
    float Yt = K + (Y - K) / (1.0 + (Y - K) / (1.0 - K));
    c *= Yt / Y;
    c = mix(c, vec3(Yt), smoothstep(0.9, 5.0, Y) * 0.6);
    float mx = max(c.r, max(c.g, c.b));
    if (mx > 1.0) c = mix(c / mx, vec3(1.0), 0.0);
  }
  return c;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uView / uRes);
  vec3 c;
  if (uMode == 0) {
    c = churchGround(p);
  } else if (uMode == 2) {
    c = wallGround(p);
  } else {
    float out_;
    vec3 sc = doorScene(p, out_);
    vec3 field = wallField(p);
    sc = mix(sc, field, out_);
    c = sc * uExpo;
    // glare round the brightest part, spread as the eye spreads it (three widths)
    c += uSkyCol * uGlare * (0.55 * boxBlur(p, uGlareRect, 3.0) + 0.3 * boxBlur(p, uGlareRect, 16.0) + 0.15 * boxBlur(p, uGlareRect, 90.0));
    c = tone(c);
    c += candles(p, 1.0);
    // a photograph's grain, finer than the canvas can show at 1x and weighted to the mid-tones, so the drawn
    // planes do not read as smooth plastic
    float gr = (rnd(floor(gl_FragCoord.xy), 7u) + rnd(floor(gl_FragCoord.xy), 9u) - 1.0);
    c *= 1.0 + gr * 0.035 * smoothstep(0.0, 0.08, lum(c)) * (1.0 - smoothstep(0.5, 0.95, lum(c))) * (1.0 - uFieldOnly);
  }
  vec3 s = toSrgb(c);
  // dither: triangular noise of one level, per canvas pixel
  vec2 fp = floor(gl_FragCoord.xy);
  s += (rnd(fp, 1u) - rnd(fp, 2u)) / 255.0;
  o = vec4(s, 1.0);
}`;

// ---------------------------------------------------------------------------------------------------------------
interface Mounted {
  render(): void;
}

function shader(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
  return s;
}

function dataTexture(gl: WebGL2RenderingContext, w: number, h: number, rgb: number[][]) {
  const data = new Uint8Array(w * h * 4);
  rgb.forEach((c, i) => data.set([c[0], c[1], c[2], 255], i * 4));
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return t;
}
const samples = (s: string) => s.split(' ').map(hex);

/** The flame's core, drawn in SVG at the screen's resolution: a slender spindle, the core's cream in the middle,
 *  the base's orange at its foot and edges, soft at the rim (no outline). Local units: 1 = the flame's height. */
function flameDefs(svg: SVGSVGElement) {
  const ns = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(ns, 'defs');
  defs.innerHTML = `
    <radialGradient id="fl-outer" cx="0.5" cy="0.66" r="0.62" fx="0.5" fy="0.74">
      <stop offset="0" stop-color="${FLAME.core}" stop-opacity="1"/>
      <stop offset="0.4" stop-color="#fff0d0" stop-opacity="1"/>
      <stop offset="0.7" stop-color="#ffc874" stop-opacity="0.95"/>
      <stop offset="0.88" stop-color="${FLAME.base}" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#e0661a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="fl-inner" cx="0.5" cy="0.6" r="0.5">
      <stop offset="0" stop-color="#fffef8" stop-opacity="1"/>
      <stop offset="0.6" stop-color="${FLAME.core}" stop-opacity="0.9"/>
      <stop offset="1" stop-color="${FLAME.core}" stop-opacity="0"/>
    </radialGradient>
    <symbol id="flame" viewBox="-0.2 -1.04 0.4 1.26" overflow="visible">
      <path fill="url(#fl-outer)" d="M0.035,-1 C0.05,-0.82 0.128,-0.58 0.126,-0.31 C0.124,-0.05 0.074,0.12 0,0.12 C-0.074,0.12 -0.124,-0.05 -0.12,-0.3 C-0.116,-0.56 -0.02,-0.8 0.035,-1 Z"/>
      <ellipse fill="url(#fl-inner)" cx="0.002" cy="-0.22" rx="0.062" ry="0.3"/>
    </symbol>`;
  svg.appendChild(defs);
}
function placeFlame(svg: SVGSVGElement, x: number, y: number, hPx: number, lean: number, opacity: number) {
  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'use');
  g.setAttribute('href', '#flame');
  // the symbol's box is 0.4 x 1.26 flame heights, its origin 0.2 in and 1.04 down
  const w = 0.4 * hPx, h = 1.26 * hPx;
  g.setAttribute('x', String(-0.2 * hPx));
  g.setAttribute('y', String(-1.04 * hPx));
  g.setAttribute('width', String(w));
  g.setAttribute('height', String(h));
  // y is the flame's centre (the bloom's centre); the symbol's origin is the flame's foot
  // no two alike: a little narrower or wider, by the lean
  const sx = 0.86 + 0.2 * (((lean * 7.31) % 1 + 1) % 1);
  g.setAttribute('transform', `translate(${x.toFixed(2)} ${(y + 0.42 * hPx).toFixed(2)}) rotate(${lean.toFixed(1)}) scale(${sx.toFixed(3)} 1)`);
  if (opacity < 1) g.setAttribute('opacity', opacity.toFixed(3));
  svg.appendChild(g);
}

// ---------------------------------------------------------------------------------------------------------------
export function mountDoorLab(opts: { canvas: HTMLCanvasElement; state: DoorState; open: number; svgPage: SVGSVGElement; svgFixed: SVGSVGElement }): Mounted {
  const { canvas, state, svgPage, svgFixed } = opts;
  const open = clamp01(opts.open);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true })!;
  if (!gl) throw new Error('WebGL2 unavailable');
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);

  // data: the church photographs' edges and light by height; the Wall photographs' stone by height
  const churchKeys = Object.keys(CHURCH) as (keyof typeof CHURCH)[];
  const churchRows: number[][] = [];
  for (const k of churchKeys) {
    const ph: ChurchPhoto = CHURCH[k];
    churchRows.push(...samples(ph.top), ...samples(ph.right), ...samples(ph.bottom), ...samples(ph.left), ...samples(ph.breath));
  }
  const wallKeys = Object.keys(WALL) as (keyof typeof WALL)[];
  const wallRows: number[][] = [];
  for (const k of wallKeys) wallRows.push(...WALL[k].stone.split(' ').map(hex));
  gl.activeTexture(gl.TEXTURE0);
  dataTexture(gl, 208, churchKeys.length, churchRows);
  gl.uniform1i(U('uChurch'), 0);
  gl.activeTexture(gl.TEXTURE1);
  dataTexture(gl, 8, wallKeys.length, wallRows);
  gl.uniform1i(U('uStone'), 1);

  const g3 = (n: string, h: string) => gl.uniform3fv(U(n), lin(h));
  g3('uWTop', WALL_GROUND.top); g3('uWUpper', WALL_GROUND.upper); g3('uWLower', WALL_GROUND.lower);
  g3('uWBottom', WALL_GROUND.bottom); g3('uWCool', WALL_GROUND.cool); g3('uWWarm', WALL_GROUND.warm);
  // the daylight that comes in: the Wall's paler stone, as light; the church's stone colour: the Wall's warm stone
  // half the Wall's pale stone, half a neutral of the same luminance: the flat sky's light with the stone's
  const top = lin(WALL_GROUND.top);
  const topL = relLum(...top);
  gl.uniform3fv(U('uSkyCol'), top.map((c) => 0.5 * c + 0.5 * topL));
  const st = lin(WALL_GROUND.warm);
  const stL = relLum(...st);
  gl.uniform3fv(U('uStoneCol'), st.map((c) => (0.5 * (c / stL) + 0.5) * 0.32));
  gl.uniform1f(U('uBreath'), 0.012);
  // the breath by photograph (the candles' light continues as candle points instead; the scarf's teal is dim in
  // its frame and needs more to be seen at all)
  const breathK: Record<string, number> = { candles: 0, window: 1, scarf: 3.5, priest: 1, procession: 1 };
  // the edge feather: the candles photograph's own black is matched in full where it meets the ground (its edges
  // are 0 0 0 but for the lit plinth at the left, 10 to 21 red); the others' lit edges are only softened
  const edgeK: Record<string, number> = { candles: 1, window: 0.1, scarf: 0.1, priest: 0.25, procession: 0.25 };
  const edgeL: Record<string, number> = { candles: 26, window: 6, scarf: 6, priest: 12, procession: 12 };

  const mode = state === 'sepulchre' ? 0 : state === 'door' ? 1 : 2;
  gl.uniform1i(U('uMode'), mode);
  if (state === 'door') flameDefs(svgFixed);
  else if (state === 'sepulchre') flameDefs(svgPage);

  const info: Record<string, unknown> = { state, open };
  (window as unknown as { __door: unknown }).__door = info;

  const rail = () => (innerWidth >= 900 ? Math.min(340, Math.max(260, 0.24 * innerWidth)) : 0);

  let renders = 0;
  function render() {
    info.renders = ++renders;
    const vw = innerWidth, vh = innerHeight;
    const dpr = devicePixelRatio || 1;
    const s = Math.min(dpr, Math.sqrt(MAX_PIXELS / (vw * vh)));
    const cw = Math.round(vw * s), ch = Math.round(vh * s);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    gl.viewport(0, 0, cw, ch);
    gl.uniform2f(U('uRes'), cw, ch);
    gl.uniform2f(U('uView'), vw, vh);
    info.canvas = { w: cw, h: ch, mp: +((cw * ch) / 1e6).toFixed(3), cssPerPx: +(1 / s).toFixed(3), dpr };

    const cand: number[] = [];
    let nc = 0;
    const flamesOut: [number, number, number, number, number][] = [];
    if (state === 'sepulchre' || state === 'wall') {
      const imgs = [...document.querySelectorAll<HTMLImageElement>(`[data-state="${state}"] img[data-key]`)];
      const rects: number[] = [];
      const rows: number[] = [];
      for (const im of imgs) {
        const r = im.getBoundingClientRect();
        if (r.bottom < -400 || r.top > vh + 400 || rects.length >= 24) continue;
        rects.push(r.left, r.top, r.right, r.bottom);
        const key = im.dataset.key!;
        rows.push(state === 'sepulchre' ? churchKeys.indexOf(key as never) : wallKeys.indexOf(key as never));
      }
      while (rects.length < 24) rects.push(-1e5, -1e5, -1e5 + 1, -1e5 + 1);
      while (rows.length < 6) rows.push(0);
      gl.uniform4fv(U('uRect'), new Float32Array(rects));
      gl.uniform1iv(U('uRow'), new Int32Array(rows.slice(0, 6)));
      const keysOn = imgs.filter((im) => { const r = im.getBoundingClientRect(); return !(r.bottom < -400 || r.top > vh + 400); }).map((im) => im.dataset.key!);
      const bk = keysOn.map((k) => breathK[k] ?? 0);
      while (bk.length < 6) bk.push(0);
      gl.uniform1fv(U('uBreathK'), new Float32Array(bk.slice(0, 6)));
      const ek = keysOn.map((k) => edgeK[k] ?? 0.2), el = keysOn.map((k) => edgeL[k] ?? 10);
      while (ek.length < 6) { ek.push(0); el.push(10); }
      gl.uniform1fv(U('uEdgeK'), new Float32Array(ek.slice(0, 6)));
      gl.uniform1fv(U('uEdgeL'), new Float32Array(el.slice(0, 6)));
      gl.uniform1f(U('uRailX'), rail());
      gl.uniform1i(U('uN'), Math.min(6, imgs.filter((im) => { const r = im.getBoundingClientRect(); return !(r.bottom < -400 || r.top > vh + 400); }).length));
    }
    if (state === 'sepulchre') {
      // candles beyond the header photograph, in page coordinates, then moved with the scroll
      const head = document.querySelector<HTMLImageElement>('[data-key="candles"]')!;
      const hr = head.getBoundingClientRect();
      const top = hr.top + scrollY, h = hr.height, right = hr.right;
      const k = h / 1200;
      const strip = vw - right;
      if (strip >= 120) {
        for (const sd of STANDS) {
          const x0 = right + Math.max(sd.at * strip, 46 * k);
          for (const [dx, dv, sz] of sd.flames) {
            const x = x0 + dx * k;
            if (x > vw - 14 * k) continue;
            flamesOut.push([x, top + (sd.v + dv) * h, sz, 1, ((x * 7.3 + sd.v * 91) % 9) - 4.5]);
          }
        }
      } else {
        // a phone: the frame spans the column, so its candles continue in the band under it, across the width
        const kk = Math.max(k, 0.55);
        for (const sd of STANDS) {
          const x0 = hr.left + (0.1 + 0.8 * sd.at) * hr.width;
          for (const [dx, dv, sz] of sd.flames) {
            flamesOut.push([x0 + dx * kk, top + h + 30 + (sd.v - 0.5 + dv) * 160 * kk, sz * (kk / k), 1, ((x0 * 7.3 + sd.v * 91) % 9) - 4.5]);
          }
        }
      }
      // down the page, fewer: one beside the second row, one beside the third
      const rowsEl = [...document.querySelectorAll<HTMLElement>('[data-state="sepulchre"] .row')];
      const beside = (el: HTMLElement | undefined, side: 'left' | 'right', v: number, sz: number) => {
        if (!el) return;
        const cells = el.querySelectorAll('img');
        const a = cells[0].getBoundingClientRect(), b = cells[cells.length - 1].getBoundingClientRect();
        const margin = side === 'right' ? vw - b.right : a.left - (rail() + 0);
        if (margin < 70) return;
        const x = side === 'right' ? b.right + margin * 0.58 : a.left - margin * 0.55;
        flamesOut.push([x, a.top + scrollY + v * a.height, sz, 1, side === 'right' ? 3 : -2.5]);
      };
      beside(rowsEl[0], 'right', 0.31, 0.6);
      beside(rowsEl[1], 'left', 0.47, 0.5);
      for (const [x, y, sz, gain] of flamesOut) {
        if (nc >= 24) break;
        cand.push(x, y - scrollY, sz * k, gain); nc++;
      }
    }

    if (state === 'door') {
      const W = 2.3, Hd = 4.6, D = 14, T = 1.0, eye = 1.6;
      const f = 1.22 * vh;
      const r = rail();
      const cx = r > 0 ? r + (vw - r) / 2 : vw / 2;
      const cy = 0.44 * vh;
      // the leaves: a slit at 0.08, square to the wall by 0.45, then folded back against the inner wall by 0.85
      const g = Math.pow(clamp01(open / 0.45), 1.4);
      const theta = Math.acos(1 - g) + (75 * Math.PI / 180) * smooth(0.45, 0.85, open);
      // the viewer, 14 m from the door, walks through it from 0.2 on (at 0.7 about 3 m from the inner face)
      const tz = clamp01((open - 0.2) / 0.8);
      const zc = (D + T + 0.6) * (1 - Math.pow(1 - tz, 1.245));
      // a little to the right of the door's axis, as a visitor would stand
      const camX = 0.22;
      gl.uniform3f(U('uCam'), camX, eye, zc);
      gl.uniform1f(U('uF'), f);
      gl.uniform2f(U('uC'), cx, cy);
      gl.uniform4f(U('uDoor'), W, Hd, D, T);
      gl.uniform1f(U('uTheta'), theta);
      // the visible opening on screen: the outer face's opening, narrowed to the gap between the leaves
      const proj = (x: number, y: number, z: number) => [cx + (f * (x - camX)) / (z - zc), cy - (f * (y - eye)) / (z - zc)];
      let rect: [number, number, number, number];
      if (zc >= D + T) rect = [0, 0, vw, vh];
      else {
        const [ox0, oy0] = proj(-0.5 * W, Hd, D + T);
        const [ox1, oy1] = proj(0.5 * W, 0, D + T);
        let x0 = ox0, x1 = ox1;
        const zf = D - 0.5 * W * Math.sin(theta), xL = -0.5 * W + 0.5 * W * Math.cos(theta);
        // the free edge and its outer corner (the leaf is 9 cm thick)
        const xc = xL + 0.09 * Math.sin(theta), zcn = zf + 0.09 * Math.cos(theta);
        if (zf > zc + 0.05 && zcn > zc + 0.05) {
          x0 = Math.max(x0, proj(xL, 0, zf)[0], proj(xc, 0, zcn)[0]);
          x1 = Math.min(x1, proj(-xL, 0, zf)[0], proj(-xc, 0, zcn)[0]);
        }
        rect = [x0, oy0, x1, oy1];
      }
      const cr = [Math.max(0, rect[0]), Math.max(0, rect[1]), Math.min(vw, rect[2]), Math.min(vh, rect[3])];
      const cover = Math.max(0, cr[2] - cr[0]) * Math.max(0, cr[3] - cr[1]) / (vw * vh);
      // the eye adapts to the daylight as it takes more of the view
      const expo = Math.pow(E0, 1 - Math.pow(cover, 0.25));
      const dark = expo / E0;
      gl.uniform1f(U('uExpo'), expo);
      gl.uniform1f(U('uFieldOnly'), zc >= D + T ? 1 : 0);
      gl.uniform4f(U('uGlareRect'), rect[0], rect[1], rect[2], rect[3]);
      // glare: a share of the opening's exposed brightness, gone once the eye has adapted to the daylight
      gl.uniform1f(U('uGlare'), rect[2] > rect[0] ? 0.22 * expo * (1 - smooth(0.6, 0.95, cover)) : 0);
      gl.uniform1f(U('uSky'), 3.0);
      gl.uniform1f(U('uAmb'), 0.9);
      gl.uniform1f(U('uGap'), g);
      gl.uniform1f(U('uSigma'), 0.004);
      gl.uniform1f(U('uPolish'), 0.05);
      info.door = { theta: +(theta * 180 / Math.PI).toFixed(1), zc: +zc.toFixed(2), cover: +cover.toFixed(4), expo: +expo.toFixed(3), dark: +dark.toFixed(3), rect: rect.map((v) => Math.round(v)) };
      // the candles: projected; they leave the frame as the viewer walks past them, and fade as the eye adapts and
      // as the daylight reaches them
      for (const [x, y, z, sz] of DOOR_CANDLES) {
        const dz = z - zc;
        if (dz < 0.6) continue;
        const [sx, sy] = proj(x, y, z);
        if (sx < -40 || sx > vw + 40 || sy < -40 || sy > vh + 40) continue;
        const near = smooth(0.6, 1.8, dz);
        const inLight = smooth(-30, 10, Math.min(sx - rect[0], rect[2] - sx, sy - rect[1], rect[3] - sy));
        const gain = dark * near * (1 - inLight);
        if (gain < 0.01) continue;
        const size = (sz * 5.0) / dz * (vh / 1200);
        flamesOut.push([sx, sy, size, gain, ((x * 13.7 + z * 3.1) % 9) - 4.5]);
        if (nc < 24) { cand.push(sx, sy, size, gain); nc++; }
      }
    }
    if (state === 'wall') {
      gl.uniform1f(U('uFieldY'), -scrollY);
    } else {
      gl.uniform1f(U('uFieldY'), 0);
    }
    gl.uniform1f(U('uFieldH'), vh);
    while (cand.length < 96) cand.push(0, 0, 0, 0);
    gl.uniform4fv(U('uCand'), new Float32Array(cand));
    gl.uniform1i(U('uNC'), nc);
    const t0 = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    info.drawMs = Math.round(performance.now() - t0);

    // flames' cores (SVG): page coordinates for the church, window coordinates for the passage
    const headH = state === 'sepulchre' ? document.querySelector<HTMLImageElement>('[data-key="candles"]')!.getBoundingClientRect().height : 1200;
    const svg = state === 'sepulchre' ? svgPage : svgFixed;
    svg.querySelectorAll('use').forEach((u) => u.remove());
    for (const [x, y, sz, gain, lean] of flamesOut) {
      // a flame of the frame is 21 px of its 1200 (sampled); the drawn spindle's visible core is about 0.85 of its box
      const hPx = 25 * sz * (state === 'sepulchre' ? headH / 1200 : 1);
      placeFlame(svg, x, y, hPx, lean, Math.min(1, gain));
    }
    info.flames = flamesOut.length;

    // label inks, computed from the painted ground under each label
    for (const el of document.querySelectorAll<HTMLElement>(`[data-state="${state}"] [data-label]`)) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) continue;
      const x0 = Math.max(0, Math.floor((r.left - 6) * s)), x1 = Math.min(cw, Math.ceil((r.right + 6) * s));
      const y0 = Math.max(0, Math.floor((r.top - 6) * s)), y1 = Math.min(ch, Math.ceil((r.bottom + 6) * s));
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) continue;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(x0, ch - y1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let lo = 1, hi = 0;
      for (let i = 0; i < w * h; i++) {
        const Y = relLum(lin1(px[i * 4] / 255), lin1(px[i * 4 + 1] / 255), lin1(px[i * 4 + 2] / 255));
        lo = Math.min(lo, Y); hi = Math.max(hi, Y);
      }
      const target = 5.2;
      let ink: [number, number, number] = [1, 1, 1];
      let ratio = 0;
      if (hi < 0.18) {
        // a dark ground: the candle halo's cream, as dark as it can be and still read
        let L = 0.4;
        for (; L <= 0.98; L += 0.005) {
          ink = oklch(L, 0.055, 72);
          ratio = (relLum(...ink.map(lin1) as [number, number, number]) + 0.05) / (hi + 0.05);
          if (ratio >= target) break;
        }
      } else {
        // a pale ground: the Wall's shadowed stone, as light as it can be and still read
        let L = 0.6;
        for (; L >= 0.05; L -= 0.005) {
          ink = oklch(L, 0.022, 62);
          ratio = (lo + 0.05) / (relLum(...ink.map(lin1) as [number, number, number]) + 0.05);
          if (ratio >= target) break;
        }
      }
      const c = ink.map((v) => Math.round(v * 255));
      el.style.color = `rgb(${c[0]} ${c[1]} ${c[2]})`;
      el.dataset.contrast = ratio.toFixed(2);
      info.ink = { color: c, ratio: +ratio.toFixed(2), groundLum: [+lo.toFixed(4), +hi.toFixed(4)] };
    }
  }

  return { render };
}
