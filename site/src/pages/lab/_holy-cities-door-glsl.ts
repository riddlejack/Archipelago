// GLSL for the Holy Cities door lab (WebGL2, GLSL ES 3.00): the shared pieces of the church's and the Wall's ground,
// and the passage from the dark church into the daylight. What each term is and where its numbers come from is in
// _holy-cities-door.ts (top). Metal-safe: every smoothstep has edge0 < edge1; no pow of a negative value.
//
// The passage is two draws. AIR_FRAG, at a quarter of the canvas's resolution into a half-float target: the daylight
// the church's air scatters toward the eye (the slow part, and a smooth one). PASSAGE_FRAG, at full resolution: what
// each ray meets (the dark wall and floor, the opening), how the daylight lights it, the air read back from the first
// draw, then the eye: exposure, glare round the opening and the lifting of the dark, the candles, grain and dither.

export const VERT = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

/** colour, hashes and smooth noise */
export const COMMON = `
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
`;

/** A candle's light on the ground (linear), sampled from the isolated flame of DSC_7346: the halo's orange-red at 6 to
 *  8 px (41 8 0, 20 4 0), and the dim red the stone round the candles takes, 12 1 0, out to tens of px. */
export const CANDLES = `
uniform vec4 uCand[24];     // candle flames on screen: x, y (CSS px), size (1 = a flame of the frame at 1200 px), gain
uniform int uNC;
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
`;

/** The Wall's ground: the Wall photographs' stone by height, with slow swells of tone and warmth (no blocks drawn). */
export const WALL_FIELD = `
uniform vec3 uWTop, uWUpper, uWLower, uWBottom, uWCool, uWWarm;
uniform float uFieldY;      // the field's top, in window CSS px (moves with the page)
uniform float uFieldH;      // one screen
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
`;

// ---------------------------------------------------------------------------------------------------------------
// The passage's space, shared by both draws. Metres: x across, y up, z away from the viewer; the door's inner face at
// z = D. Two leaves hinged at the jambs (the slit of the shut door at the start), the wall's thickness T; both go to
// nothing as the passage opens, leaving a clean opening in a thin dark plane.
const PASSAGE_SPACE = `
uniform vec2 uRes;          // this draw's target, px
uniform vec2 uView;         // the window, CSS px
uniform vec3 uCam;
uniform float uF;
uniform vec2 uC;
uniform vec4 uDoor;         // width, height, distance, wall thickness (m)
uniform vec2 uLeaf;         // each leaf's width (along the leaf from its hinge) and thickness (m); width 0: no leaves
uniform float uTheta;       // the leaves' angle from the wall (radians)
uniform float uSky, uAmb, uSigma, uGap;
uniform vec3 uSkyCol;       // linear: the colour of the daylight that comes in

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
  if (leaves && uLeaf.x > 0.0) {
    float xL = -0.5 * W + uLeaf.x * cos(uTheta), zf = D - uLeaf.x * sin(uTheta);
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
  if (uLeaf.x <= 0.0) return false;
  float W = uDoor.x, Hd = uDoor.y, D = uDoor.z;
  vec3 h0 = vec3(sx * 0.5 * W, 0.0, D);
  vec3 e1 = vec3(-sx * cos(uTheta), 0.0, -sin(uTheta));
  vec3 e2 = vec3(-sx * sin(uTheta), 0.0, cos(uTheta));
  vec3 lo = vec3(dot(C - h0, e1), dot(C - h0, e2), C.y);
  vec3 ld = vec3(dot(d, e1), dot(d, e2), d.y);
  vec3 bmin = vec3(0.0, 0.0, 0.0), bmax = vec3(uLeaf.x, uLeaf.y, Hd);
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
vec3 rayDir(vec2 p) { return normalize(vec3((p.x - uC.x) / uF, -(p.y - uC.y) / uF, 1.0)); }

// What the ray meets: 0 the opening (daylight), 1 the floor, 2 the wall's inner face, 3 a jamb or the lintel, 4 a leaf.
int trace(vec3 C, vec3 d, out float tHit, out vec3 n, out int face) {
  float W = uDoor.x, Hd = uDoor.y, D = uDoor.z, T = uDoor.w;
  tHit = 1e9; int kind = 0; n = vec3(0.0); face = -1;
  if (C.z >= D + T) return 0;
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
  return kind;
}

// The air: daylight scattered toward the eye, sky through the opening's upper part, the outside's stone below.
// ns samples along the ray to where it meets the church (or the wall's plane), at offsets j in [0, 1).
float airScatter(vec3 C, vec3 d, float tHit, int ns, float j) {
  float D = uDoor.z;
  if (C.z >= D) return 0.0;
  float tEnd = min(tHit, (D - C.z) / d.z);
  float dt = tEnd / float(ns);
  float acc = 0.0;
  for (int s = 0; s < 48; s++) {
    if (s >= ns) break;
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
  return acc * uSigma;
}
`;

/** First draw: the air's light, at a quarter of the canvas's resolution (it is smooth: the eye cannot tell). */
export const AIR_FRAG = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
${COMMON}
${PASSAGE_SPACE}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uView / uRes);
  vec3 d = rayDir(p);
  float tHit; vec3 n; int face;
  trace(uCam, d, tHit, n, face);
  // midpoints of 24 equal steps: smooth from texel to texel (no per-pixel jitter to be smeared into blotches)
  o = vec4(airScatter(uCam, d, tHit, 24, 0.5), 0.0, 0.0, 1.0);
}`;

/** Second draw: the passage at full resolution. */
export const PASSAGE_FRAG = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
${COMMON}
${CANDLES}
${WALL_FIELD}
${PASSAGE_SPACE}
uniform sampler2D uAir;     // the first draw
uniform vec4 uBand;         // where the air is computed here at full resolution instead (CSS px): beside the slit
uniform float uExpo, uPolish, uGlare;
uniform vec4 uGlareRect;
uniform vec3 uStoneCol;     // linear albedo colour of the church's stone (the Wall's)
uniform float uFieldOnly;   // 1 when the screen is all daylight (no grain: it is the Wall's ground)
// the eye leaving the dark
uniform vec4 uApRect;       // the opening on screen (CSS px)
uniform vec4 uLiftRect;     // the part of it on screen
uniform float uSoft;        // > 0: the jambs are drawn from uApRect with this softness (CSS px); 0: from the geometry
uniform vec3 uLiftSig;      // the veil's three widths (CSS px)
uniform vec3 uLiftW;        // and weights
uniform float uLift;        // its strength
uniform float uLiftTo;      // the stone tone it lifts the dark toward, as a share of the Wall's ground
uniform float uLiftAll;     // the last of the dark, everywhere (0 to 1)
uniform float uLeafWall;    // 0 the leaves are dark wood (the slit); 1 they are the wall's plane
uniform float uDim;         // the church's own light as the eye adapts to the daylight (1 at the slit)
uniform vec3 uDay;          // the daylight's brightest height in the opening (CSS px), its spread (CSS px), how much brighter
uniform float uDayVar;      // the swells' depth
uniform vec4 uVig;          // the eye's fall-off toward the edges of the view: centre x, y (CSS px), strength, reach (CSS px)
uniform float uNearProf;    // how much the near glare follows the daylight's brightest height (0 at the slit)
uniform float uBloom;       // the opening's light spread over the eye: the share of it the spread carries (0 to 1)
uniform float uBloomL;      // and the opening's exposed luminance (the daylight's base)
uniform vec4 uBloomSig;     // its four widths (CSS px)
uniform vec4 uBloomW;       // and weights
uniform vec3 uBloomCol;     // its colour (luminance 1)

float erf_(float x) {
  float s = sign(x); x = abs(x); float t = 1.0 / (1.0 + 0.3275911 * x);
  float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return s * y;
}
float boxBlur(vec2 p, vec4 R, float s) {
  float k = 0.70710678 / s;
  return 0.25 * (erf_((R.z - p.x) * k) - erf_((R.x - p.x) * k)) * (erf_((R.w - p.y) * k) - erf_((R.y - p.y) * k));
}
// the light through the opening: the Wall's ground, brighter (and paler, cooler: the sky's) round its brightest height
vec3 daylight(vec2 p) {
  vec3 f = wallField(p);
  // while the eye is still adapting the light has slow swells in it, as daylight through haze (no shapes); gone at 1
  if (uDayVar > 0.0) {
    vec2 s = p / uFieldH;
    float sw = fbm(s * vec2(1.1, 0.55) + vec2(7.3, 2.9)) - 0.5;
    f *= 1.0 + uDayVar * 2.0 * sw;
  }
  if (uDay.z <= 0.0) return f;
  float dy = (p.y - uDay.x) / uDay.y;
  float pk = uDay.z * exp(-0.5 * dy * dy);
  vec3 cool = uWCool / lum(uWCool);
  return f + pk * lum(f) * mix(f / lum(f), cool, 0.6);
}
// The opening's light (on screen) spread by a Gaussian of width s, at p: x, its whole height at the daylight's base
// luminance; y, the brighter band round its brightest height (a Gaussian band blurred by a Gaussian, kept within the
// opening's height).
vec2 spread(vec2 p, float s) {
  float k = 0.70710678 / s;
  float bx = 0.5 * (erf_((uLiftRect.z - p.x) * k) - erf_((uLiftRect.x - p.x) * k));
  float by = 0.5 * (erf_((uLiftRect.w - p.y) * k) - erf_((uLiftRect.y - p.y) * k));
  float st = sqrt(uDay.y * uDay.y + s * s);
  float dy = p.y - uDay.x;
  float gy = uDay.y / st * exp(-0.5 * dy * dy / (st * st));
  return vec2(bx * by, bx * by * gy);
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
    if (mx > 1.0) c = c / mx;
  }
  return c;
}

vec3 doorScene(vec2 p, out float outside) {
  float W = uDoor.x, Hd = uDoor.y, D = uDoor.z, T = uDoor.w;
  vec3 C = uCam;
  vec3 d = rayDir(p);
  float tHit; vec3 n; int face;
  int kind = trace(C, d, tHit, n, face);
  outside = 0.0;
  if (C.z >= D + T) { outside = 1.0; return vec3(0.0); }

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
    // once the slit starts to widen the leaves are only the dark plane: the wall's stone and light
    if (uLeafWall > 0.0) {
      float var = (0.78 + 0.44 * fbm(P.xy * vec2(0.7, 0.55) + 2.0)) * (0.9 + 0.2 * fbm(P.xy * vec2(5.0, 4.0) + 6.0));
      col = mix(col, uStoneCol * 0.7 * var * uSkyCol * ambient(P), uLeafWall);
    }
  }
  // the air: beside the slit at full resolution, as the first draw cannot follow the leaves' edges; elsewhere read back
  float air;
  if (p.x > uBand.x && p.x < uBand.z && p.y > uBand.y && p.y < uBand.w) air = airScatter(C, d, tHit, 18, ign(gl_FragCoord.xy));
  else air = texture(uAir, gl_FragCoord.xy / uRes).r;
  col += Lsky * air;
  return col;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (uView / uRes);
  float out_;
  vec3 sc = doorScene(p, out_);
  vec3 field = wallField(p);
  // the opening: from the geometry while the slit and its leaves are there; from its rectangle, softened, after
  float m = uSoft > 0.0 ? boxBlur(p, uApRect, uSoft) : out_;
  // glare round the brightest part, spread as the eye spreads it (three widths)
  float gdy = (p.y - uDay.x) / (1.4 * uDay.y);
  float prof = mix(1.0, exp(-0.5 * gdy * gdy), uNearProf);
  vec3 glare = uSkyCol * uGlare * prof * (0.55 * boxBlur(p, uGlareRect, 3.0) + 0.3 * boxBlur(p, uGlareRect, 16.0) + 0.15 * boxBlur(p, uGlareRect, 90.0));
  // the bloom: a share of the opening's light spread over the dark-adapted eye, from a hand's width to most of the
  // screen. It is taken from the opening, not added (the spread keeps the light's total): the opening dims a little
  // toward its jambs and the dark beside them takes that light, so the light is continuous across the jambs while
  // the jambs stay hard
  vec3 spill = vec3(0.0);
  if (uBloom > 0.0) {
    vec2 B = uBloomW.x * spread(p, uBloomSig.x) + uBloomW.y * spread(p, uBloomSig.y) + uBloomW.z * spread(p, uBloomSig.z) + uBloomW.w * spread(p, uBloomSig.w);
    spill = uBloomCol * uBloom * uBloomL * (B.x + uDay.z * B.y);
  }
  // the eye's fall-off toward the edges of the view, gone once it has adapted
  float vig = 1.0;
  if (uVig.z > 0.0) {
    vec2 q = (p - uVig.xy) / vec2(uVig.w, 0.8 * uVig.w);
    vig = 1.0 - uVig.z * smoothstep(0.15, 1.25, length(q));
  }
  // the church (the dark plane, the floor, the air) and the daylight, each through the eye
  vec3 cOut = tone((sc * uDim * uExpo + glare + spill) * vig);
  vec3 cIn = tone((daylight(p) * uExpo * (1.0 - uBloom) + glare + spill) * vig);
  // the dark lifting: the eye giving up the dark, from the opening outward, toward the stone of the Wall
  float L = 0.0;
  if (uLift > 0.0) {
    vec2 B = uLiftW.x * spread(p, uLiftSig.x) + uLiftW.y * spread(p, uLiftSig.y) + uLiftW.z * spread(p, uLiftSig.z);
    float G = (B.x + uDay.z * B.y) / (1.0 + uDay.z);
    L = 1.0 - exp(-uLift * G);
  }
  L = 1.0 - (1.0 - L) * (1.0 - uLiftAll);
  cOut = mix(cOut, field * mix(uLiftTo, 1.0, uLiftAll), L);
  vec3 c = mix(cOut, cIn, m);
  c += candles(p, 1.0);
  // a photograph's grain, finer than the canvas can show at 1x and weighted to the mid-tones, so the drawn
  // planes do not read as smooth plastic; gone as the dark is
  float gr = (rnd(floor(gl_FragCoord.xy), 7u) + rnd(floor(gl_FragCoord.xy), 9u) - 1.0);
  c *= 1.0 + gr * 0.035 * smoothstep(0.0, 0.08, lum(c)) * (1.0 - smoothstep(0.5, 0.95, lum(c))) * (1.0 - uFieldOnly) * (1.0 - max(L, m * uLiftAll));
  vec3 s = toSrgb(c);
  // dither: triangular noise of one level, per canvas pixel
  vec2 fp = floor(gl_FragCoord.xy);
  s += (rnd(fp, 1u) - rnd(fp, 2u)) / 255.0;
  o = vec4(s, 1.0);
}`;
