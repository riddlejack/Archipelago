// Shaders for Jerusalem's ground (_candles-ground.ts): the church's stone behind the photographs, lit only by the
// candles in front of it. Three programs:
//
//   DETAIL  baked once: a tileable 512 px square of the stone's surface (r: its relief, g: tooling grooves along x,
//           b: stain, a: pits). Each block of the wall reads it at its own offset and its own angle, so no two blocks
//           show the same patch and the joints hide where one patch ends.
//   LIGHT   at half the canvas's resolution: for each point of the wall, the light from every candle within reach (the
//           cos-cubed fall-off of a point light over a plane: a pool with a soft edge), the shadows the photographs
//           cast (each photograph hangs PHOTO_OFF px off the wall; a candle farther out than that throws its shadow
//           onto the wall away from it), the light's mean direction, and the smoke: threads rising above some of the
//           candles, broken into curls as they go up, seen only where a candle lights them.
//   STONE   at full resolution: the masonry (courses and blocks, joints, worn arrises, tooled faces, pits, soot)
//           shaded by LIGHT's irradiance and direction, so the stone's texture is raked by a candle near it and all
//           but flat under one far from it; plus the smoke; then out to sRGB with a dither.
//
// All positions are CSS px. The canvas covers a band of the page (doc px) whose top is uBand.x; x is the window's.

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
// value noise, periodic with period per (in lattice cells) where per > 0
float vnoise(vec2 p, float per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 i1 = i + 1.0;
  if (per > 0.0) { i = mod(i, per); i1 = mod(i1, per); }
  float a = hash12(i);
  float b = hash12(vec2(i1.x, i.y));
  float c = hash12(vec2(i.x, i1.y));
  float d = hash12(i1);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

/** The stone's surface, baked once into a 512 px tile (periodic). */
export const DETAIL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${NOISE}
float fbm(vec2 p, float per, int n) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) {
    if (i >= n) break;
    s += a * vnoise(p, per);
    p *= 2.0; per *= 2.0; a *= 0.5;
  }
  return s;
}
void main() {
  vec2 p = vUv; // 0..1 across the tile
  // relief: a slow undulation of the face and a finer grain
  float r = 0.55 * fbm(p * 6.0, 6.0, 4) + 0.45 * fbm(p * 48.0, 48.0, 4);
  // tooling: close parallel grooves along x (a claw chisel), wavering, in patches
  float w = fbm(p * vec2(4.0, 16.0), 4.0, 3);
  float ph = p.y * 512.0 / 4.0 + 0.5 * w + 0.25 * vnoise(p * vec2(32.0, 8.0), 32.0);
  float groove = pow(0.5 + 0.5 * sin(ph * 6.2832), 2.0) * (0.55 + 0.45 * vnoise(p * vec2(128.0, 4.0), 128.0));
  float patchy = smoothstep(0.38, 0.62, fbm(p * 5.0 + 7.3, 5.0, 3));
  float g = groove * patchy * (0.6 + 0.4 * vnoise(p * 64.0, 64.0));
  // stain: soot and wear, large and slow
  float b = fbm(p * 3.0 + 1.7, 3.0, 5);
  // pits: small dark hollows
  float pn = vnoise(p * 96.0, 96.0) * 0.7 + vnoise(p * 192.0, 192.0) * 0.3;
  float a = smoothstep(0.72, 0.86, pn);
  o = vec4(r, g, b, a);
}`;

export const MAX_LIGHTS = 40;
export const MAX_PHOTOS = 8;

/** The light on the wall. Out: 0 = (irradiance / 4, mean direction xyz packed), 1 = (smoke's light / 4, occlusion). */
export const LIGHT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
${NOISE}
uniform vec2 uSize;          // the band, css px
uniform vec2 uBand;          // its top in doc px, the time (s)
uniform vec4 uL[${MAX_LIGHTS}];   // x (window), y (band px), distance from the wall, intensity
uniform vec4 uLs[${MAX_LIGHTS}];  // smoke (0..1), flame sway (px), seed, unused
uniform int uN;
uniform vec4 uP[${MAX_PHOTOS}];   // a photograph: its middle (x, band y), half its size
uniform int uNP;
uniform float uOff;          // how far the photographs hang off the wall, px
uniform float uAmbient;      // a little light everywhere (the church is not a void)
uniform float uSmoke;        // the smoke's gain
float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float fbm4(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p, 0.0); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize; // band px, y down
  float t = uBand.y;
  float docY = p.y + uBand.x;
  // occlusion: the wall right round a photograph is in its shadow from every side
  float occ = 1.0;
  for (int k = 0; k < ${MAX_PHOTOS}; k++) {
    if (k >= uNP) break;
    float sd = sdBox(p - uP[k].xy, uP[k].zw);
    occ *= 1.0 - 0.5 * exp(-max(sd, 0.0) / 22.0);
  }
  float E = 0.0;
  vec3 D = vec3(0.0);
  float plume = 0.0;
  float broken = 0.0; // the thread higher up, where it has broken into curls
  float scat = 0.0;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uN) break;
    vec4 L = uL[i];
    vec4 Ls = uLs[i];
    vec2 lp = vec2(L.x + Ls.y, L.y);
    vec3 d = vec3(lp - p, L.z);
    float r2 = dot(d, d);
    float e = L.w * pow(L.z * L.z / r2, 1.5);
    // the photographs' shadows: where the line from this point to the flame crosses a photograph's plane inside it
    if (e > 0.0004 && L.z > uOff + 4.0) {
      float k = uOff / L.z;
      vec2 q = p + (lp - p) * k;
      float pen = 1.2 + 0.05 * length(lp - p) * k + 0.6;
      for (int j = 0; j < ${MAX_PHOTOS}; j++) {
        if (j >= uNP) break;
        float sd = sdBox(q - uP[j].xy, uP[j].zw);
        e *= smoothstep(-pen, pen, sd);
      }
    }
    E += e;
    D += e * d * inversesqrt(r2);
    // the air round the flame, and its smoke: a thread straight up, widening and wandering as it climbs
    vec2 a = p - lp;
    scat += L.w / (1.0 + dot(a, a) / (90.0 * 90.0));
    float h = -a.y; // height above the flame
    if (Ls.x > 0.0 && h > 0.0) {
      float sway = 10.0 * sin(h * 0.011 + t * 0.6 + Ls.z * 40.0) * smoothstep(40.0, 260.0, h)
                 + 4.0 * sin(h * 0.031 - t * 1.1 + Ls.z * 17.0) * smoothstep(20.0, 120.0, h);
      float w = 1.6 + 0.085 * h;
      float x = (a.x - sway) / w;
      float env = smoothstep(0.0, 26.0, h) * exp(-h / 230.0);
      plume += Ls.x * L.w * exp(-x * x) * env / (1.0 + h / 220.0) * mix(1.0, 0.0, smoothstep(30.0, 160.0, h) * 0.85);
      broken += Ls.x * L.w * exp(-x * x * 0.25) * env * smoothstep(40.0, 200.0, h);
    }
  }
  // the smoke's body: threads near the flame, curls higher up, rising on the clock
  vec2 sp = vec2(p.x, docY + t * 26.0);
  vec2 warp = vec2(fbm4(sp * 0.006 + vec2(0.0, t * 0.03)), fbm4(sp * 0.006 + 5.2));
  float n = fbm4(sp * vec2(0.022, 0.009) + 3.0 * warp);
  float ridge = 1.0 - abs(2.0 * n - 1.0);
  float threads = pow(ridge, 5.0);
  float haze = smoothstep(0.45, 0.8, fbm4(sp * 0.004 + warp * 0.8));
  float curls = smoothstep(0.55, 0.95, ridge) * smoothstep(0.35, 0.7, fbm4(sp * 0.03 + warp * 2.0));
  float smoke = uSmoke * (plume * (0.45 + 1.2 * threads) + broken * 1.4 * curls + 0.035 * scat * haze * threads);
  E = (E + uAmbient) * occ;
  vec3 dir = length(D) > 1e-6 ? normalize(D) : vec3(0.0, 0.0, 1.0);
  o0 = vec4(E / 4.0, dir * 0.5 + 0.5);
  o1 = vec4(smoke / 4.0, occ, 0.0, 1.0);
}`;

/** The stone, shaded. Premultiplied out; alpha is the band's (fades out towards the Wall). */
export const STONE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${NOISE}
uniform sampler2D uDetail;
uniform sampler2D uLight0;
uniform sampler2D uLight1;
uniform vec2 uSize;     // the band, css px
uniform vec2 uBand;     // its top (doc px), the time
uniform float uPx;      // canvas px per css px
uniform vec4 uMask;     // the scene's picture, doc px: its top, where its own dark begins, where it ends, its foot
uniform vec2 uFade;     // doc px: the ground at full from y < x, gone by y > y
uniform float uGain;    // the whole ground's gain (lower while photographs fill the window)
uniform vec3 uWarm;     // the candle's light on the stone, bright
uniform vec3 uDeep;     // and dim
uniform vec3 uAlbedo;   // the stone
uniform vec3 uSmokeC;   // the smoke's colour, lit
uniform float uExpo;

// the masonry at a point (doc px): its height (px), and the block's id
const float COURSE = 150.0;
const float BLOCK = 300.0;
vec4 block(vec2 q) {
  // the course: boundaries jittered per course, so their heights vary from about 95 to 140 px
  float i = floor(q.y / COURSE);
  float b0 = i * COURSE + 30.0 * (hash11(i * 1.37 + 0.2) - 0.5);
  if (q.y < b0) { i -= 1.0; }
  else {
    float b1 = (i + 1.0) * COURSE + 30.0 * (hash11((i + 1.0) * 1.37 + 0.2) - 0.5);
    if (q.y >= b1) i += 1.0;
  }
  float top = i * COURSE + 30.0 * (hash11(i * 1.37 + 0.2) - 0.5);
  float bot = (i + 1.0) * COURSE + 30.0 * (hash11((i + 1.0) * 1.37 + 0.2) - 0.5);
  // the blocks along it: lengths from about 150 to 320 px
  float off = hash11(i * 7.13 + 3.1) * BLOCK;
  float x = q.x + off;
  float j = floor(x / BLOCK);
  float l0 = j * BLOCK + 120.0 * (hash12(vec2(j, i)) - 0.5);
  if (x < l0) { j -= 1.0; }
  else {
    float l1 = (j + 1.0) * BLOCK + 120.0 * (hash12(vec2(j + 1.0, i)) - 0.5);
    if (x >= l1) j += 1.0;
  }
  float left = j * BLOCK + 120.0 * (hash12(vec2(j, i)) - 0.5);
  float right = (j + 1.0) * BLOCK + 120.0 * (hash12(vec2(j + 1.0, i)) - 0.5);
  float e = min(min(x - left, right - x), min(q.y - top, bot - q.y));
  return vec4(e, i, j, 0.0);
}
// the height of the wall (px out from the joints' depth) and the stain, at q
vec2 surface(vec2 q, out vec3 info) {
  vec4 b = block(q);
  float id = hash12(b.yz + 0.5);
  float id2 = hash12(b.zy * 1.7 + 3.3);
  // worn arrises: the face falls to the joint over 6 to 16 px, unevenly
  vec2 uo = vec2(id, id2) * 512.0;
  float wear = texture(uDetail, (q * 0.5 + uo) / 512.0).r;
  // crisp but chipped: the arris breaks back unevenly along its length
  float chip = (texture(uDetail, (q * vec2(1.7, 1.3) + uo.yx) / 512.0).b - 0.5) * 7.0;
  float edge = smoothstep(1.0, 2.5 + 5.0 * wear * id2, b.x + min(chip, 0.0) - 0.5);
  // the face: relief, the chisel's grooves at the block's own angle, pits
  float ang = (id - 0.5) * 1.7 + 0.785 * step(0.5, id2);
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec4 d1 = texture(uDetail, (q + uo) / 512.0);
  float g = texture(uDetail, (R * q + uo.yx) / 512.0).g;
  float tooled = step(0.55, id2);
  float face = 2.2 * d1.r + 0.45 * g * tooled - 0.8 * d1.a;
  float h = edge * (4.5 + face);
  info = vec3(edge, d1.b, id);
  return vec2(h, d1.a);
}
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float docY = p.y + uBand.x;
  vec2 q = vec2(p.x, docY);
  // the scene's picture covers this: nothing of the wall shows through its dark
  float under = smoothstep(uMask.x, uMask.y, docY) * (1.0 - smoothstep(uMask.z, uMask.w, docY));
  float band = (1.0 - smoothstep(uFade.x, uFade.y, docY));
  float keep = (1.0 - under) * band;
  if (keep <= 0.0) { o = vec4(0.0, 0.0, 0.0, band); return; }
  vec4 l0 = texture(uLight0, vUv);
  vec4 l1 = texture(uLight1, vUv);
  float E = l0.r * 4.0;
  vec3 dir = l0.gba * 2.0 - 1.0;
  float smoke = l1.r * 4.0;
  // the relief's slope, from three samples a pixel apart
  vec3 info;
  vec3 tmp;
  float s = 1.0 / max(uPx, 0.5);
  vec2 h0 = surface(q, info);
  float hx = surface(q + vec2(s, 0.0), tmp).x;
  float hy = surface(q + vec2(0.0, s), tmp).x;
  // each block's face is set a little off true, so neighbours take the same light differently
  vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.22 * info.x;
  vec3 n = normalize(vec3(-(hx - h0.x) / s + tilt.x, -(hy - h0.x) / s + tilt.y, 1.0));
  // a candle near the wall rakes it; one far out lights it flat (the flat wall's own share is already in E)
  float lam = clamp(dot(n, dir) / max(dir.z, 0.2), 0.0, 2.2);
  // the stone: each block its own shade, soot in the stain, darker in the joints and the pits
  float joint = info.x;
  vec3 alb = uAlbedo * (0.7 + 0.6 * info.z) * mix(0.4, 1.2, smoothstep(0.3, 0.7, info.y));
  alb *= mix(0.82, 1.0, joint) * (1.0 - 0.25 * h0.y);
  vec3 lightC = mix(uDeep, uWarm, smoothstep(0.0, 0.5, E));
  vec3 c = alb * lightC * E * lam;
  // a little sheen on the worn faces, towards the viewer
  vec3 hv = normalize(dir + vec3(0.0, 0.0, 1.0));
  c += uWarm * E * 0.05 * pow(max(dot(n, hv), 0.0), 24.0) * joint;
  c += uSmokeC * smoke * mix(0.5, 1.0, smoothstep(0.0, 0.4, E + smoke));
  c *= uGain;
  c = 1.0 - exp(-c * uExpo);
  // a toe: the tails of the pools go to black rather than to a brown wash (the sRGB curve lifts them a long way)
  c = c * c / (c + 0.012);
  c = toSrgb(c);
  c += (hash12(gl_FragCoord.xy + fract(uBand.y) * 91.0) - 0.5) / 255.0;
  c = max(c, 0.0) * keep;
  o = vec4(c * band, band);
}`;
