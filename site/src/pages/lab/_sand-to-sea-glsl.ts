// Shaders for the Sand to sea dunes lab: Jack's photograph DSC_5107 as the ground, with the sand that really moves
// in it (the veil off the crests, streamers over the ripples) and a sandworm breaching on the big far dune.
// One full-screen pass. Everything is computed in the photograph's own pixel space (full size, 5568 x 3132).

export const VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#ifdef WORM_PASS
// the worm pass (at half the canvas's resolution on a dense screen; blurred up into the main pass)
layout(location = 0) out vec4 oWorm;   // the body: premultiplied linear colour, square-root encoded; coverage
layout(location = 1) out vec4 oAux;    // (how much of it is the maw, the maw's depth, dust clinging round it, the ground's shadow)
#ifdef DETAIL
layout(location = 2) out vec4 oDet;    // where on the hide (s, theta, radius fraction, part + 1), for the full-resolution detail
#endif
#elif defined(DUST_PASS)
// the dust pass (a small target of its own, about 0.8 of a CSS pixel a texel): the soft dust of a breach (dustSoft)
out vec4 oDust;              // (0.8 x the boil, its light, the plume, 0.8 x the haze)
#else
out vec4 outColor;
uniform sampler2D uWormA, uWormAux, uWormDet, uWormDust;
uniform vec2 uResA;          // the worm pass's size, px
uniform float uDustFull;     // debug (?dustfull=1): the soft dust worked out here, at the canvas's resolution, not read from the dust pass
#endif

uniform sampler2D uPhoto;
uniform sampler2D uMap;      // R layer x 60, G log distance, B soft fold
uniform sampler2D uCrest;    // 1024 x 1 RGBA32F: v of the big far dune, far-left dune, mid ridge, foreground crests
uniform sampler2D uDist;     // R16F: the ground's distance along the ray, m (60000 for the sky)
uniform vec3 uLayerN[5];     // each layer's ground normal (camera space)
uniform vec2 uRes;           // canvas px
uniform vec2 uShown;         // fraction of the photograph's width and height on the canvas (cover fit)
uniform vec2 uCen;           // photo uv at the canvas centre (0.5, 0.5 but for the ?zoom= debug view)
uniform float uTexPerPx;     // rendition texels per canvas px
uniform float uT;            // seconds
uniform vec3 uWind;          // (base mph, gust mph, unused)
uniform vec2 uMapFt;         // log-distance range of the map
uniform float uVeilOn;
uniform float uWormOn;
uniform float uBodyOn;
uniform float uDustOn;

// the worm: a tube of radius uR round a spine: a column uP0..uP1 along uDc, an arc of radius uSpine.x about uCb
// turning by uSpine.y toward uNb (the camera), a straight head uP2..uM along uDh ending in the maw. the hump: a ring of
// radius uHump.x about uHC in the plane (uHx, uHy), tube radius uHump.y. uB: where the column breaks the sand.
uniform vec3 uB, uP0, uP1, uCb, uP2, uM, uDc, uNb, uBn, uDh, uGN, uL;
uniform vec4 uSpine;         // (bend radius, tilt, head length, column length)
uniform vec3 uHC, uHx, uHy;
uniform vec4 uHump;          // the back: ring radius, tube radius, stretch along uHx, plates' flow along it (m)
uniform vec2 uParts;         // (the column and head shown, the back shown: 1 the low arc beside the column, 2 the riding back)
uniform vec4 uSp[7];         // the riding back's spine, nose to tail (camera space m, metres along it)
uniform vec4 uBow;           // the bow wave: (its place from the mound's centre across the face, up it, height m, radius m)
uniform vec4 uRideK;         // (the shoulder up 0..1, the tail up, the wake shown, riding)
uniform vec4 uWake[8];       // the wake: (x, y in the dust's frame m, half width m, strength), newest first
uniform int uWakeN;
uniform float uR, uWormLayer, uBreach, uDive, uMatte;
uniform float uFlowS;        // the column's plates run this far forward along it (m): the body passing in the dive
uniform float uHaze;         // how much air is between us and the worm (1 at the far dune, 0 in the foreground)
uniform vec3 uDustM;         // the maw's centre at full height (the dust keeps that frame through the dive)
uniform vec4 uDustK;         // (the breach's dust, the dust where the back goes under, its drift downwind m, overall fade)
uniform vec4 uBound;         // bounding sphere of the column and head (centre, radius), metres, camera space
uniform vec4 uBoundH;        // bounding sphere of the back
uniform vec4 uMound;         // the sand over the breach: (centre x, y, z in camera space, swell height m)
uniform float uRimH;
uniform vec3 uHumpE0, uHumpE1, uHumpTop; // where the back goes under the sand at each end; its top
uniform vec4 uCore;          // photo-uv box round the body itself (with the dust that clings to it): its texture is read only inside
uniform vec4 uBox;           // photo-uv box where anything of the worm can show (u0, v0, u1, v1)
uniform vec3 uLipBox;        // the pouring lips' reach in the dust frame: (least x, greatest x, greatest y), m
uniform vec4 uLips[29];      // where sand pours from: (x, y in the dust frame m, how much, fall length x the head's height)
// the toy on the ground, in real metres (camera space): the swell under the sand, the thumpers and their rings
// (drawn on the screen where the ground map puts them, sized by their distance, and only on ground at their distance)
uniform vec4 uRidge;         // (head on screen x, y full-size px, amplitude 0..1, half width px)
uniform vec4 uRidgeDir;      // (heading over the ground x, z, height px, how visible its head is)
uniform vec4 uRidgeZ;        // (its distance m, the depth it spans m, its squash on screen, the layer it is on)
// the furrow behind it: where its head was (newest first; [0] is the head now): (x, y full-size px, half width px,
// squash) and (age s, amplitude (negative: not joined to the next older point), its layer, depth spanned m)
uniform vec4 uTrail[24];
uniform vec4 uTrailK[24];
uniform int uTrailN;
uniform vec4 uRidgeBox;      // full-size px box holding the head, its dust and the furrow (x0, y0, x1, y1)
// marks pressed into the sand (footprints, toe scuffs, drag lines): (x, y full-size px, half length px, angle) and
// (half width px, depth 0..1, kind 0 foot 1 toe 2 drag, unused)
uniform vec4 uMarks[96];
uniform vec4 uMarksK[96];
uniform int uMarkN;
uniform vec4 uMarkBox;
// the hole the sand falls into (worm space, on the plane through uB): its middle; (radius m, depth m, 0 dish .. 1
// funnel, the tremble 0..1); (the teeth in its dark 0..1, how far the tremble reaches x the radius, unused, worm-space
// metres per real metre)
// (two of them: [0] the hole under the thumper that the worm comes up through; [1] the one its head makes going back in)
uniform vec3 uHoleC[2];
uniform vec4 uHole[2];
uniform vec4 uHoleK[2];
uniform vec4 uFarHole[2];    // a hole on the far dunes or the mid ridge, as it reads from here (only with ?farhole=1): (x, y full-size px, half width px, open 0..1)
uniform vec4 uMound2;        // the lip thrown up round the second hole: (centre, camera space; height m)
uniform float uTail;         // where the body ends, metres behind the maw along the spine (1e6: it does not end in sight)
uniform vec4 uEntry;         // the dive's entry: (seconds since the maw met the sand, how hard the sand is still being thrown 0..1, the squash of a ground circle on screen there, unused)
uniform float uMawFill;      // the sand lying in the maw, 1 full .. 0 drained
uniform vec4 uStake[2];      // foot x, y, z; how far into the hole's dark it is, 0..1
uniform vec4 uStakeP[2];     // (height m, shown 0..1, layer, seconds since planted)
uniform vec4 uRing;          // (on screen x, y full-size px, seconds since the last thump, strength)
uniform vec4 uRingW;         // (ring speed px/s, ring width px, height px, seconds since planted)
uniform vec4 uRingZ;         // (its distance m, the depth it spans m, squash on screen, unused)

const vec2 FULL = vec2(5568.0, 3132.0);
const float F = 7108.0;
const float PI = 3.14159265;

// colours sampled from DSC_5107 (sRGB 0..255), used linear
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 srgb(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
vec3 C(float r, float g, float b) { return lin(vec3(r, g, b) / 255.0); }
#define SKY C(232.0, 234.0, 228.0)
#define LITSAND C(209.0, 155.0, 82.0)
#define VEIL C(226.0, 184.0, 126.0)
#define FARFACE C(185.0, 128.0, 66.0)
#define DEEPEST C(56.0, 36.0, 12.0)
// the hollow's shadow over the lit sand beside it, per channel, linear
#define SHADOWTINT vec3(0.26, 0.18, 0.13)

// ---- noise (pcg3d hash; gradient noise; nothing periodic)
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 grad3(vec3 i) {
  uvec3 h = pcg(uvec3(ivec3(i) + 65536));
  return vec3(h & 0xffffu) / 32767.5 - 1.0;
}
float hash3(vec3 i) { return float(pcg(uvec3(ivec3(i) + 65536)).x) / 4294967295.0; }
float gnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad3(i), f);
  float b = dot(grad3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
  float c = dot(grad3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0));
  float d = dot(grad3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
  float e = dot(grad3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1));
  float g = dot(grad3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
  float h = dot(grad3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1));
  float k = dot(grad3(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z) * 1.6;
}
float fbm(vec3 p, int oct) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 6; k++) {
    if (k >= oct) break;
    s += a * gnoise(p);
    p = p * 2.03 + vec3(17.1, 3.7, 9.3);
    a *= 0.5;
  }
  return s;
}
// the same gradient noise on a cheaper hash (one multiply-xor hash a corner, not pcg3d): for the worm's dust, which is
// most of a breach's cost and needs no particular pattern
vec3 gradF(vec3 i) {
  ivec3 q = ivec3(i);
  uint h = uint(q.x) * 0x8da6b343u ^ uint(q.y) * 0xd8163841u ^ uint(q.z) * 0xcb1ab31fu;
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u;
  return vec3(float(h & 0x3ffu), float((h >> 10u) & 0x3ffu), float((h >> 20u) & 0x3ffu)) / 511.5 - 1.0;
}
float gnoiseF(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(gradF(i), f);
  float b = dot(gradF(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
  float c = dot(gradF(i + vec3(0, 1, 0)), f - vec3(0, 1, 0));
  float d = dot(gradF(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
  float e = dot(gradF(i + vec3(0, 0, 1)), f - vec3(0, 0, 1));
  float g = dot(gradF(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
  float h = dot(gradF(i + vec3(0, 1, 1)), f - vec3(0, 1, 1));
  float k = dot(gradF(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z) * 1.6;
}
float fbmF(vec3 p, int oct) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 6; k++) {
    if (k >= oct) break;
    s += a * gnoiseF(p);
    p = p * 2.03 + vec3(17.1, 3.7, 9.3);
    a *= 0.5;
  }
  return s;
}
float hashF(vec3 i) {
  ivec3 q = ivec3(i);
  uint h = uint(q.x) * 0x8da6b343u ^ uint(q.y) * 0xd8163841u ^ uint(q.z) * 0xcb1ab31fu;
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u;
  return float(h >> 8u) / 16777215.0;
}
float vnoiseF(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hashF(i), hashF(i + vec3(1, 0, 0)), u.x), mix(hashF(i + vec3(0, 1, 0)), hashF(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hashF(i + vec3(0, 0, 1)), hashF(i + vec3(1, 0, 1)), u.x), mix(hashF(i + vec3(0, 1, 1)), hashF(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
// value noise for grain (cheap)
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), u.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), u.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}

// ---- the photograph and its map
float gFpp; // full-size photo px per canvas px
float gLayerF; // the ground map's layer at this pixel (0 sky .. 4 the foreground)
vec2 gP;    // this pixel in full-size photo px
vec3 gHC; vec4 gH, gHK;   // the hole being drawn (one of the two)
vec3 gAx, gAz;            // the worm's ground plane's axes
float gGnd;               // the last sdWorm point's height over the sand (the holes' surfaces counted)
float gHoleT; // how far along this pixel's ray the sand is, where the hole is drawn (worm-space m; 1e9: not drawn)
// Catmull-Rom in 9 bilinear taps (keeps the photograph's fine ripples when the rendition is near 1:1)
vec3 photoCR(vec2 uv) {
  vec2 sz = vec2(textureSize(uPhoto, 0));
  vec2 sp = uv * sz;
  vec2 tc = floor(sp - 0.5) + 0.5;
  vec2 f = sp - tc;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 o12 = w2 / w12;
  vec2 t0 = (tc - 1.0) / sz, t3 = (tc + 2.0) / sz, t12 = (tc + o12) / sz;
  vec3 c = texture(uPhoto, vec2(t0.x, t0.y)).rgb * w0.x * w0.y + texture(uPhoto, vec2(t12.x, t0.y)).rgb * w12.x * w0.y + texture(uPhoto, vec2(t3.x, t0.y)).rgb * w3.x * w0.y
         + texture(uPhoto, vec2(t0.x, t12.y)).rgb * w0.x * w12.y + texture(uPhoto, vec2(t12.x, t12.y)).rgb * w12.x * w12.y + texture(uPhoto, vec2(t3.x, t12.y)).rgb * w3.x * w12.y
         + texture(uPhoto, vec2(t0.x, t3.y)).rgb * w0.x * w3.y + texture(uPhoto, vec2(t12.x, t3.y)).rgb * w12.x * w3.y + texture(uPhoto, vec2(t3.x, t3.y)).rgb * w3.x * w3.y;
  return clamp(c, 0.0, 1.0);
}
vec3 photoRaw(vec2 uv) {
  if (uTexPerPx > 1.12) {
    vec2 d = 0.25 * uShown / uRes;
    return 0.25 * (photoCR(uv + vec2(-d.x, -d.y)) + photoCR(uv + vec2(d.x, -d.y)) + photoCR(uv + vec2(-d.x, d.y)) + photoCR(uv + vec2(d.x, d.y)));
  }
  return photoCR(uv);
}
vec4 crestAt(float u) {
  float x = clamp(u, 0.0, 1.0) * 1024.0 - 0.5;
  int i = int(floor(x));
  float fr = x - float(i);
  vec4 a = texelFetch(uCrest, ivec2(clamp(i, 0, 1023), 0), 0);
  vec4 b = texelFetch(uCrest, ivec2(clamp(i + 1, 0, 1023), 0), 0);
  return mix(a, b, fr) * FULL.y;
}
float mapFt(vec4 m) { return m.g > 0.995 ? 1e6 : exp(mix(log(uMapFt.x), log(uMapFt.y), m.g)); }

// gusts: 18 mph with gusts to 31, arriving as packets that travel downwind (leftward on screen)
float gustAt(float t) {
  float g = 0.55 * sin(t * 2.0 * PI / 7.3) + 0.3 * sin(t * 2.0 * PI / 3.1 + 1.7) + 0.25 * sin(t * 2.0 * PI / 11.9 + 4.0);
  return smoothstep(0.05, 0.85, 0.5 + 0.5 * g);
}
float windMph(float t) { return mix(uWind.x, uWind.y, gustAt(t)); }

// ---- the veil off the crests
// the texture of blown sand moving along W: soft billows, fine streaks inside them, grains riding the streaks
float veilPattern(vec2 P, vec2 W, float t, float speed, float seed) {
  vec2 Wp = vec2(-W.y, W.x);
  float a = dot(P, W) - t * speed, b = dot(P, Wp);
  float warp = gnoise(vec3(a / 900.0, b / 300.0, t * 0.05 + seed * 3.0)) * 40.0;
  float billow = smoothstep(-0.45, 0.5, fbm(vec3(a / 520.0, b / 150.0, t * 0.12 + seed * 5.0), 4));
  float streak = 0.62 + 0.38 * smoothstep(-0.5, 0.6, fbm(vec3(a / 260.0, (b + warp) / 9.0, t * 0.3 + seed * 9.0), 3));
  float grain = vnoise(vec3(a / 1.5, b / 1.5, seed * 11.0));
  return billow * streak * mix(0.82, 1.18, grain);
}

// P in full-size photo px. Returns premultiplied linear colour and alpha.
vec4 veil(vec2 P, vec2 uv, float layerF) {
  vec4 c = crestAt(uv.x);
  float t = uT;
  float accA = 0.0;
  vec3 accC = vec3(0.0);
  // three sources: the big far dune (layer 1), the far-left dune (2), the mid ridge's right half (3)
  for (int k = 0; k < 3; k++) {
    float layerK = float(k + 1);
    // visible only on things at or behind this crest's layer
    float vis = 1.0 - smoothstep(layerK + 0.15, layerK + 0.85, layerF);
    if (vis <= 0.0) continue;
    float cv = k == 0 ? c.x : (k == 1 ? c.y : c.z);
    float h0 = cv - P.y;                      // px above the crest (negative: on its face)
    // sand at height h came off the crest upwind (to the right), rising at about 10 degrees as it goes
    float uUp = uv.x + max(h0, 0.0) * 5.0 / FULL.x;
    vec4 cu = crestAt(uUp);
    float cvu = k == 0 ? cu.x : (k == 1 ? cu.y : cu.z);
    float h = mix(h0, cvu - P.y, smoothstep(0.0, 40.0, h0));
    // strength along each crest
    float S;
    if (k == 0) S = smoothstep(0.22, 0.27, uUp) * (1.0 - smoothstep(0.84, 0.9, uUp)) * (0.75 + 0.6 * (1.0 - smoothstep(0.24, 0.36, uUp)));
    else if (k == 1) S = 0.45 * smoothstep(0.0, 0.05, uUp) * (1.0 - smoothstep(0.2, 0.25, uUp));
    else S = 0.85 * smoothstep(0.55, 0.85, uUp);
    if (S <= 0.0) continue;
    float t2 = t - (FULL.x * (1.0 - uUp)) / 900.0;     // the gust reaches each part of the crest in turn
    float w = windMph(t2) / uWind.x;                    // 1 at 18 mph, 1.7 in a 31 mph gust
    // above the crest the sand streams left and a little up; over the face, left and down it. the two flows are
    // drawn in their own fixed frames and blended (rotating one frame across the crest would crush the noise)
    float amp = 0.55 + 0.45 * w;
    float dens;
    if (h > 0.0) dens = exp(-h / (30.0 + 30.0 * w)) * amp;
    else dens = mix(0.4, 1.0, exp(h / 25.0)) * exp(h / 240.0) * amp;
    // (far above a crest or far down its face there is under a quarter of a level of it: not worked out)
    if (dens * S * vis * w * 1.2 < 0.0015) continue;
    float above = smoothstep(-12.0, 16.0, h);
    float speed = 210.0 * w;                             // px/s at full size
    float pa = above > 0.0 ? veilPattern(P, vec2(-0.985, -0.17), t, speed, float(k)) : 0.0;
    float pf = above < 1.0 ? veilPattern(P, vec2(-0.72, 0.69), t, speed, float(k) + 20.0) : 0.0;
    float pat = mix(pf, pa, above);
    vec2 Wd = normalize(mix(vec2(-0.72, 0.69), vec2(-0.985, -0.17), above));
    vec2 Wp = vec2(-Wd.y, Wd.x);
    float a = dot(P, Wd), b = dot(P, Wp);
    // puffs leaving the crest in gusts (large and smooth, so the turning frame is harmless here)
    float puff = smoothstep(-0.45, 0.6, gnoise(vec3((a - t * speed) / 1300.0, b / 700.0, t * 0.08 + float(k))));
    dens *= S * vis * mix(0.35, 1.0, puff) * w;
    float alpha = clamp(dens * pat * 0.62, 0.0, 0.6);
    // colour: the photograph's own veil, from the face just below the crest, lightened by the sun behind it
    vec2 src = vec2(uUp, (cvu + 30.0) / FULL.y);
    vec3 col = mix(lin(texture(uPhoto, src).rgb), VEIL, 0.55 + 0.35 * above) * (1.05 + 0.2 * above);
    accC = accC * (1.0 - alpha) + col * alpha;
    accA = accA + alpha * (1.0 - accA);
  }
  return vec4(accC, accA);
}

// ---- streamers: thin snakes of saltating sand over the foreground ripples
vec4 streamers(vec2 P, vec2 uv, float layerF, float ft) {
  // computed everywhere (no early return: the line widths use screen derivatives), shown on the foreground only
  float onFore = smoothstep(3.2, 3.8, layerF) * (1.0 - smoothstep(55.0, 95.0, ft));
  // (off the near foreground there is nothing to work out; at its edge the threads are already faded to nothing, so
  // the derivatives' edge pixels do not show)
  if (onFore <= 0.0) return vec4(0.0);
  float Z = min(ft, 400.0) * 0.3048;                     // metres
  float X = (P.x - 0.5 * FULL.x) / F * Z;
  vec2 G = vec2(X, Z);
  vec2 Wg = normalize(vec2(-1.0, -0.42));                // left and toward the camera
  vec2 Wp = vec2(-Wg.y, Wg.x);
  float t = uT;
  float a = dot(G, Wg), b = dot(G, Wp);
  float tg = t + a / 6.0;                                // gust packets travel downwind at about 6 m/s
  float w = windMph(tg) / uWind.x;
  float speed = 2.6 * w;                                 // m/s, the visible grain cloud
  float aa = a - t * speed;
  // snaking across-wind coordinate
  float bb = b + 0.45 * sin(aa * 0.5 + gnoise(vec3(b * 0.25, 0.0, 1.0)) * 3.0) + 0.8 * gnoise(vec3(aa * 0.1, b * 0.3, t * 0.12));
  // threads where the noise crosses zero, anti-aliased: never thinner than a pixel and a bit
  float n1 = gnoise(vec3(aa * 0.03, bb * 0.32, t * 0.08));
  float k1 = max(0.11, 1.3 * fwidth(n1));
  float line1 = exp(-pow(n1 / k1, 2.0)) * min(1.0, 0.16 / k1);
  float n2 = gnoise(vec3(aa * 0.045 + 40.0, bb * 0.7, t * 0.1 + 3.0));
  float k2 = max(0.08, 1.3 * fwidth(n2));
  float line2 = exp(-pow(n2 / k2, 2.0)) * min(1.0, 0.12 / k2) * 0.6;
  float lines = max(line1, line2);
  // they come and go in gusts, in patches that run downwind
  float patchy = smoothstep(-0.2, 0.45, gnoise(vec3(aa * 0.045, b * 0.09, t * 0.07)) + 0.6 * (w - 1.0));
  // granular along their length: grains a pixel or two apart, carried with the flow
  float pxM = Z / F * gFpp;                              // metres per canvas px across the screen here
  float grain = gnoise(vec3(aa / (pxM * 1.6), bb * 2.0, 5.0));
  float ga = smoothstep(-0.35, 0.6, grain);
  float alpha = lines * patchy * mix(0.6, 1.0, ga) * 0.5 * onFore;
  vec3 col = LITSAND * 1.22;
  return vec4(col * alpha, alpha);
}

// ---- the worm
vec3 rayDir(vec2 P) { return normalize(vec3((P.x - 0.5 * FULL.x) / F, (0.5 * FULL.y - P.y) / F, 1.0)); }
vec2 project(vec3 p) { return vec2(p.x / p.z * F + 0.5 * FULL.x, 0.5 * FULL.y - p.y / p.z * F); }

// cheap integer hash, 0..1
float h1(float i, float seed) {
  uint x = uint(int(i) + 65536) * 747796405u + uint(int(seed * 977.0));
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return float(x & 0xffffffu) / 16777215.0;
}
// smooth noise round the body, N cells per turn, -1..1 (periodic in th)
float ring(float th, float N, float seed) {
  float x = (th / (2.0 * PI) + 0.5) * N;
  float i = floor(x), f = x - i;
  return mix(h1(mod(i, N), seed), h1(mod(i + 1.0, N), seed), f * f * (3.0 - 2.0 * f)) * 2.0 - 1.0;
}
// blocks round the ring, each its own level, short ramps between them: a broken outline, not a wave
float chunks(float th, float N, float seed) {
  float x = (th / (2.0 * PI) + 0.5) * N + 0.3 * ring(th, 5.0, seed + 3.0);
  float i = floor(x), f = x - i;
  return mix(h1(mod(i, N), seed), h1(mod(i + 1.0, N), seed), smoothstep(0.78, 1.0, f)) * 2.0 - 1.0;
}
float ridged(vec3 p) { float n = 1.0 - abs(gnoise(p)); return n * n; }
// the crust of the rim: broken slabs at a few levels, with short steep steps between them (layered rock, not dough)
float crustH(float th, float rho) {
  vec3 c = vec3(cos(th), sin(th), 0.0);
  float n = gnoise(vec3(c.xy * 2.1, rho * 2.4 + 1.0)) + 0.45 * gnoise(vec3(c.xy * 5.3, rho * 5.0 + 7.0));
  float x = (n + 1.0) * 1.6;
  float i = floor(x), f = x - i;
  return (i + smoothstep(0.5, 1.0, f)) / 3.2;            // about 0 .. 1
}
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0); return max(a, b) + h * h * 0.25 / k; }

// the head: its outer radius over R (a lumpy crust, chunked round the ring) and the crust's width as a fraction of it
// (varying round the ring by a factor of about three)
float headOuter(float th) { return 1.07 + 0.03 * ring(th, 5.0, 1.0) + 0.05 * chunks(th, 11.0, 2.0) + 0.03 * chunks(th, 27.0, 3.0); }
float rimWidth(float th) { return max(0.1, 0.235 + 0.1 * ring(th, 4.0, 4.0) + 0.06 * chunks(th, 9.0, 5.0) + 0.025 * chunks(th, 23.0, 6.0)); }

// nearest point on the spine: r = p minus that point, s = metres behind the maw along the spine, nl = the local
// normal that theta is measured from (toward the camera on the column)
void spine(vec3 p, out vec3 r, out float s, out vec3 nl) {
  float Rb = uSpine.x, tilt = uSpine.y, Lh = uSpine.z, Lc = uSpine.w;
  vec3 w = p - uP1;
  float sA = Lh + Rb * tilt;
  // (the body ends at uTail: the column, then the bend, is cut off there)
  float y = clamp(dot(w, uDc), max(-Lc, sA - uTail), 0.0);
  r = uTail < sA ? vec3(1e4) : w - uDc * y;
  s = sA - y;
  nl = uNb;
  vec3 wa = p - uCb;
  // (the angle round the bend, from its start; a point behind the start, under the bend's centre, counts as before it)
  float a = atan(dot(wa, uDc), dot(wa, -uNb));
  if (a < -0.5 * (2.0 * PI - tilt)) a += 2.0 * PI;
  a = clamp(a, max(0.0, tilt - (uTail - Lh) / Rb), tilt);
  vec3 r1 = wa - Rb * (uDc * sin(a) - uNb * cos(a));
  if (dot(r1, r1) < dot(r, r)) { r = r1; s = Lh + Rb * (tilt - a); nl = uNb * cos(a) - uDc * sin(a); }
  vec3 wh = p - uP2;
  float yh = dot(wh, uDh);
  vec3 r2 = wh - uDh * clamp(yh, 0.0, Lh + 0.6 * uR);
  if (dot(r2, r2) < dot(r, r)) { r = r2; s = Lh - yh; nl = uNb * cos(tilt) - uDc * sin(tilt); }
}

// (the column's rings: this long, x R. Narrow rings round a long tube, after the film's worm)
#define PLATE 0.3
// the plates: heavy overlapping segments, each rising to a proud trailing edge that overhangs the next, the edge worn
// round (not a blade). returns (radius offset in R, profile 0 at the groove .. 1 at the proud edge, plate id)
vec3 plates(float s, float th, float P) {
  float u = s / P + 0.3 * gnoise(vec3(cos(th) * 0.8, sin(th) * 0.8, s / P * 0.23));
  float id = floor(u), f = u - id;
  float e = 0.8 + 0.08 * ring(th, 7.0, id * 1.37 + 0.5);
  float amp = 0.06 + 0.07 * h1(id, 7.0);
  float prof = pow(smoothstep(0.0, e, f), 0.8) * (1.0 - smoothstep(e - 0.02, e + 0.14, f));
  return vec3(amp * prof, prof, id);
}

// how far the sand's surface lies under the worm's ground plane at p: the two holes, as smooth cones (their ragged
// rims are the main pass's; the body is cut by this surface, so it is seen down inside a hole and nowhere else under)
float sandDip(vec3 p) {
  float dip = 0.0;
  for (int i = 0; i < 2; i++) {
    if (uHole[i].y <= 0.0) continue;
    vec3 rl = p - uHoleC[i];
    float x = length(vec2(dot(rl, gAx), dot(rl, gAz))) / (0.94 * uHole[i].x);
    if (x >= 1.0) continue;
    float dish = (1.0 - x * x); dish *= dish;
    float cone = pow(1.0 - x, 1.12) * (1.0 - 0.35 * x * x * x);
    dip += uHole[i].y * mix(dish, cone, uHole[i].z);
  }
  return dip;
}
// signed distance to everything of the worm above the sand. q = (s, theta, radius fraction, part):
// part 0 the hide, 1 the crust of the maw's rim, 2 the opening, 3 the back's hide
float sdWorm(vec3 p, out vec4 q, bool fine) {
  float R = uR;
  vec3 r = vec3(1e4), nl = uNb;
  float s = 0.0;
  if (uParts.x > 0.5) spine(p, r, s, nl);
  float d = length(r);
  float gnd = dot(p - uB, uGN) + sandDip(p);
  gGnd = gnd;
  // (the tail: the body thins to nothing over its last few radii)
  float tap = uTail > 1e5 ? 1.0 : pow(clamp((uTail - s) / (5.0 * R), 0.0, 1.0), 0.55);
  float hX = 0.0, hY = 0.0, hZ = 0.0, hq = 0.0, dh = 1e9, rs = 0.0;
  vec3 rr3 = vec3(0.0), rt3 = uHx;
  bool riding = uParts.y > 1.5;
  if (riding) {
    // the riding back: a tube round a spine of six pieces
    float bd = 1e18;
    for (int i = 0; i < 6; i++) {
      vec3 a = uSp[i].xyz, ab = uSp[i + 1].xyz - a, pa = p - a;
      float h = clamp(dot(pa, ab) / dot(ab, ab), 0.0, 1.0);
      vec3 rv = pa - ab * h;
      float d2 = dot(rv, rv);
      if (d2 < bd) { bd = d2; rr3 = rv; rt3 = ab; rs = mix(uSp[i].w, uSp[i + 1].w, h); }
    }
    dh = sqrt(bd);
  } else if (uParts.y > 0.5) {
    vec3 wq = p - uHC;
    vec3 hz = cross(uHx, uHy);
    hX = dot(wq, uHx); hY = dot(wq, uHy); hZ = dot(wq, hz);
    // (an ellipse, stretched along the ground: the distance is underestimated along it, which only slows the march)
    hq = length(vec2(hX / uHump.z, hY)) - uHump.x;
    dh = length(vec2(hq, hZ));
  }
  // plain tubes outside every displacement: a safe bound far from the surface
  float cBody = uParts.x > 0.5 ? max(max(d - 1.2 * R * tap, -0.25 * R - s), -gnd) : 1e9;
  float cHump = uParts.y > 0.5 ? max(dh - 1.25 * uHump.y, -gnd) : 1e9;
  q = vec4(s, 0.0, d / R, 0.0);
  float coarse = min(cBody, cHump);
  if (!fine || coarse > 0.4 * R) return coarse;
  float best = 1e9;
  float rough = 0.022 * ridged(p * 0.3);
  if (cBody < 0.4 * R) {
    float th = atan(dot(r, uBn), dot(r, nl));
    vec3 pl = plates(s + uFlowS, th, PLATE * R);
    // toward the head the plates give way to the crust of the rim
    float headK = smoothstep(1.5 * R, 0.25 * R, s + uFlowS);
    float lump = 0.035 * ring(th, 7.0, 11.0) + 0.02 * gnoise(p * 0.05);
    float rr = R * tap * (1.0 + mix(pl.x + lump + rough, headOuter(th) - 1.0 + 1.6 * rough + 0.05 * gnoise(vec3(cos(th) * 3.0, sin(th) * 3.0, s / R * 2.5)), headK));
    float side = d - rr;
    float rho = d / rr;
    // the crust's front: lumps and slabs standing proud, never a flat cut face
    float crust = crustH(th, rho);
    float sFace = R * (0.04 * ring(th, 6.0, 7.0) + 0.06 * chunks(th, 13.0, 8.0) + 0.12 * crust - 0.06);
    float cut = sFace - s;
    float body = smax(side, cut, 0.07 * R);
    // the opening: a shallow pit inside the crust, its lip crumbled round
    float rinF = 1.0 - rimWidth(th);
    // (below the sand surface the opening is full of sand: while the head breaks the surface, the sand inside the
    // ring is a floor at the surface, painted as the opening, never a window onto the sky)
    float hole = max(max(d - rr * rinF, s - 0.55 * R), -gnd);
    float bodyH = smax(body, -hole, 0.05 * R);
    float part = -hole > body ? 2.0 : (cut > side ? 1.0 : 0.0);
    if (-gnd > bodyH && d < rr * rinF) part = 2.0;
    bodyH = max(bodyH, -gnd);
    best = bodyH;
    q = vec4(s, th, rho, part);
  }
  if (cHump < 0.4 * R) {
    // the back: the same hide over a ring, its plates wrapping round it
    // (along the ring, in metres: the stretched arc keeps its plates about as long as the column's)
    float sh, thh;
    vec3 plh;
    if (riding) {
      // (the riding back: the column's own heavy plates, each a ring right round the tube)
      vec3 tn = normalize(rt3);
      sh = rs + 40.0;
      thh = atan(dot(rr3, cross(tn, uGN)), dot(rr3, uGN));
      plh = plates(sh, thh, 0.5 * R);
    } else {
      sh = atan(hX / uHump.z, hY) * uHump.x * (0.5 + 0.5 * uHump.z) + 40.0 + uHump.w;
      thh = atan(hZ, hq);
      plh = plates(sh, thh, 0.3 * R);
    }
    float rh = uHump.y * (1.0 + (riding ? 0.62 * R / uHump.y : 1.1) * plh.x + 0.03 * ring(thh, 5.0, 21.0) + 1.2 * rough);
    float hump = max(dh - rh, -gnd);
    if (hump < best) { q = vec4(sh, thh, dh / uHump.y, 3.0); best = hump; }
  }
  return best;
}
float sdW(vec3 p) { vec4 q; return sdWorm(p, q, true); }
float sdWC(vec3 p) { vec4 q; return sdWorm(p, q, false); }

vec3 wormNormalC(vec3 p, float e) {
  const vec2 k = vec2(1, -1);
  return normalize(k.xyy * sdWC(p + k.xyy * e) + k.yyx * sdWC(p + k.yyx * e) + k.yxy * sdWC(p + k.yxy * e) + k.xxx * sdWC(p + k.xxx * e));
}
vec3 wormNormal(vec3 p, float e) {
  const vec2 k = vec2(1, -1);
  return normalize(k.xyy * sdW(p + k.xyy * e) + k.yyx * sdW(p + k.yyx * e) + k.yxy * sdW(p + k.yxy * e) + k.xxx * sdW(p + k.xxx * e));
}

// a ray against a sphere: the (entry, exit) interval, or (1, 0) on a miss
vec2 sphereHit(vec3 ro, vec3 rd, vec4 sp) {
  vec3 oc = ro - sp.xyz;
  float bq = dot(oc, rd), cq = dot(oc, oc) - sp.w * sp.w;
  float disc = bq * bq - cq;
  if (disc < 0.0) return vec2(1.0, 0.0);
  float sq = sqrt(disc);
  return vec2(-bq - sq, -bq + sq);
}

// soft shadow of the worm from a point toward the sun (the plain tubes are enough for a shadow)
float wormShadow(vec3 p) {
  vec2 a = sphereHit(p, uL, uBound), b = sphereHit(p, uL, uBoundH);
  bool ha = a.y > 0.0 && a.x < a.y, hb = b.y > 0.0 && b.x < b.y;
  if (!ha && !hb) return 1.0;
  float t0 = min(ha ? a.x : 1e9, hb ? b.x : 1e9), t1 = max(ha ? a.y : -1e9, hb ? b.y : -1e9);
  float res = 1.0, t = max(0.4, t0);
  for (int i = 0; i < 16; i++) {
    float h = sdWC(p + uL * t);
    res = min(res, 5.0 * h / t);
    t += clamp(h * 0.9, 0.6, 8.0);
    if (res < 0.01 || t > t1) break;
  }
  // (the penumbra is only estimated inside the bounding spheres: fade it out toward their rims, or their outline
  // shows on the ground as a straight-edged step)
  float ka = ha ? 1.0 - smoothstep(0.7 * uBound.w, 0.95 * uBound.w, length(cross(uL, uBound.xyz - p))) : 0.0;
  float kb = hb ? 1.0 - smoothstep(0.7 * uBoundH.w, 0.95 * uBoundH.w, length(cross(uL, uBoundH.xyz - p))) : 0.0;
  return mix(1.0, clamp(res, 0.0, 1.0), max(ka, kb));
}

// march the body inside its two bounding spheres. minPx: the nearest the ray came, in canvas px, and where (tMin)
void marchWorm(vec3 rd, out float tHit, out float minPx, out float tMin, out vec4 qHit) {
  tHit = -1.0;
  minPx = 1e9;
  tMin = -1.0;
  qHit = vec4(0.0);
  vec2 a = sphereHit(vec3(0.0), rd, uBound), b = sphereHit(vec3(0.0), rd, uBoundH);
  bool ha = a.x < a.y, hb = b.x < b.y;
  if (!ha && !hb) return;
  float t = min(ha ? a.x : 1e9, hb ? b.x : 1e9), tEnd = max(ha ? a.y : -1e9, hb ? b.y : -1e9);
  // (the gap between the two spheres, if the ray crosses both, is skipped)
  float gap0 = 1e9, gap1 = -1e9;
  if (ha && hb) { gap0 = min(a.y, b.y); gap1 = max(a.x, b.x); }
  float pxAng = gFpp / F;                                  // radians per canvas px
  // the sand hides whatever is under it: a ray that comes down through the ground plane outside both holes ends there
  {
    float tp = dot(uB, uGN) / dot(rd, uGN);
    if (tp > 0.0) {
      bool inHole = false;
      for (int i = 0; i < 2; i++) {
        if (uHole[i].y <= 0.0) continue;
        vec3 rl = rd * tp - uHoleC[i];
        if (length(vec2(dot(rl, gAx), dot(rl, gAz))) < 0.94 * uHole[i].x) inHole = true;
      }
      if (!inHole) tEnd = min(tEnd, tp);
    }
  }
  if (t > tEnd) return;
  vec4 q;
  for (int i = 0; i < 120; i++) {
    if (t > gap0 && t < gap1) t = gap1;
    vec3 p = rd * t;
    float d = sdWorm(p, q, true);
    // (under the sand: whatever is beyond is hidden by it)
    if (gGnd < -0.03 * uR) return;
    float dp = d / (t * pxAng);
    if (dp < minPx) { minPx = dp; tMin = t; }
    if (dp < 0.3) { tHit = t; qHit = q; return; }
    t += max(d * (d > 0.4 * uR ? 0.9 : 0.6), t * pxAng * 0.3);
    if (t > tEnd) return;
  }
}

// the opening, painted on the plane of the maw (mapped to its ellipse and tilt): a dark disc packed with fine
// bristles in overlapping rows, converging on a soft darker centre; a little warm light near the rim on the sun side.
// returns linear colour; 'deep' how close to the centre (for the haze and the floor)
vec3 paintMaw(vec3 rd, float foot, out float deep) {
  vec3 nh = uNb * cos(uSpine.y) - uDc * sin(uSpine.y);
  float tp = dot(uM, uDh) / dot(rd, uDh);
  vec3 X = rd * tp - uM;
  vec2 xy = vec2(dot(X, uBn), dot(X, nh));
  float th0 = atan(xy.x, xy.y);
  float rimR = uR * headOuter(th0) * (1.0 - rimWidth(th0));
  // metres per px on the plane (foreshortened)
  float footP = foot / max(abs(dot(rd, uDh)), 0.25);
  // the bristles converge on a centre a little off the middle (seen at an angle, the deep end shifts)
  vec2 c = vec2(0.06, -0.1) * uR;
  vec2 xc = xy - c;
  float rc = length(xc);
  float thc = atan(xc.x, xc.y);
  float rimC = uR * headOuter(thc) * (1.0 - rimWidth(thc)) * 1.04;
  float rho = rc / rimC;                                  // 0 at the centre .. 1 at the rim
  deep = 1.0 - smoothstep(0.0, 0.75, rho);
  // the sun side, as seen on the plane
  vec2 Ls = normalize(vec2(dot(uL, uBn), dot(uL, nh)) + vec2(1e-4));
  // (a hollow: the sun reaches the inner wall on the side away from it; the wall under the sunward lip is in its shade)
  float sunSide = smoothstep(-0.2, 0.9, dot(normalize(xc + 1e-4), -Ls));
  // the ground: dark, darkest at the centre
  vec3 darkest = DEEPEST * 0.6;
  vec3 hideD = C(70.0, 50.0, 32.0);
  vec3 col = mix(darkest, hideD * mix(0.4, 1.0, sunSide), smoothstep(0.1, 1.0, rho));
  // a fine fibrous fill under the rows (very fine radial streaks)
  float fN = 300.0;
  float fx = (thc / (2.0 * PI) + 0.5) * fN;
  float fpx = (2.0 * PI * rc / fN) / footP;
  float fib = gnoise(vec3(fx, rho * 6.0, 2.0));
  col *= 1.0 + 0.6 * fib * smoothstep(0.6, 1.6, fpx) * smoothstep(0.05, 0.4, rho);
  // and coarser fibres, still converging, that hold at 2x all the way in toward the centre
  float fx2 = (thc / (2.0 * PI) + 0.5) * 150.0;
  float fib2 = gnoise(vec3(fx2, rho * 2.5 + 0.3 * gnoise(vec3(fx2 * 0.1, rho * 3.0, 5.0)), 8.0));
  col *= 1.0 + 0.55 * fib2 * smoothstep(0.7, 1.8, (2.0 * PI * rc / 150.0) / footP) * smoothstep(0.03, 0.3, rho);
  // rows of bristles from the rim inward, each its own count, lengths and slants varied, overlapping
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float r0 = 1.02 - 0.17 * fk + 0.05 * ring(thc, 9.0, 30.0 + fk);   // where the row starts (its root)
    float N = floor(230.0 - 28.0 * fk);
    float along0 = r0 - rho;                                         // distance in from the root
    if (along0 < -0.1) continue;
    float xb = (thc / (2.0 * PI) + 0.5) * N;
    float cell = floor(xb);
    float cov = 0.0, shade = 0.0;
    float pxCell = (2.0 * PI * rc / N) / footP;
    float aa = smoothstep(1.0, 3.2, pxCell);                       // (soft at 2x: fibres, not a drawn comb)
    for (int j = -1; j <= 1; j++) {
      float id = mod(cell + float(j), N);
      float hA = h1(id, 40.0 + fk), hB = h1(id, 50.0 + fk), hC = h1(id, 60.0 + fk);
      float L = 0.14 + 0.36 * hA * hA + 0.05 * fk;                      // its length, in rho
      float a0 = along0 + 0.12 * (hC - 0.5) + 0.06 * (hB - 0.5);        // each its own root (no even comb at the rim)
      float along = a0 / L;
      if (along > 1.0) continue;
      // its slant: not quite radial, and curving a little as it goes in
      float cx = cell + float(j) + 0.5 + 0.35 * (hB - 0.5) + (hC - 0.5) * 2.4 * along0 * N / 60.0;
      float dx = abs(xb - cx);
      float wdt = 0.45 * (1.0 - 0.75 * clamp(along, 0.0, 1.0)) * (0.7 + 0.6 * hB);
      float on = smoothstep(-0.03, 0.03, a0) * (1.0 - smoothstep(0.5, 1.0, along));
      float line = mix(0.75 * wdt, exp(-pow(dx / (0.6 * wdt), 2.0)), aa) * on;    // soft across: no hard-edged comb
      if (line > cov) { cov = line; shade = (0.6 + 0.4 * hA) * (1.0 - 0.55 * along); }
    }
    // deeper rows are darker; the rows near the rim catch a little warm light on the sun side
    // (pale teeth, after the film's: a ring of fine ivory needles round a dark throat; brightest in the outer rows and on
    // the side the sun reaches, but pale all the way round)
    float lightK = smoothstep(0.25, 0.9, rho) * (0.42 + 0.58 * sunSide);
    vec3 bcol = mix(hideD * 1.05, C(226.0, 200.0, 156.0), lightK * 0.9) * shade * (1.0 - 0.12 * fk) * (0.3 + 0.7 * smoothstep(0.0, 0.7, rho));
    col = mix(col, bcol, cov * 0.9);
  }
  // the lip shades the outermost rim of the opening (it is recessed, not painted on)
  col *= mix(1.0, 0.45, smoothstep(0.8, 1.04, rho) * (1.0 - 0.85 * sunSide));
  // sand pouring in while the head breaks the surface: streams running in from the rim
  float fill = uMawFill;
  if (fill > 0.0) {
    // the sand lies in the opening and drains into it: a dark hole opens at the centre and widens to the rim;
    // the sand around it runs inward in fine streaks, shaded by the rim
    float st = gnoise(vec3((thc / (2.0 * PI) + 0.5) * 170.0, rho * 7.0 + uT * 2.2, 4.0));
    float rag = 0.12 * gnoise(vec3(cos(thc) * 2.5, sin(thc) * 2.5, uT * 0.3 + 9.0));
    float drainR = mix(1.05, 0.08, fill);
    float sandK = smoothstep(drainR - 0.05, drainR + 0.2, rho + rag);
    // (sand in the pit, in the rim's shade: darker than the face outside)
    vec3 sandC = mix(FARFACE * 0.32, mix(FARFACE * 0.6, VEIL * 0.7, 0.25 * sunSide), smoothstep(drainR, drainR + 0.6, rho + rag)) * (0.9 + 0.18 * st);
#ifndef WORM_PASS
    // the sand in the opening is the photograph's own (the ground that was there), pouring in: taken along each
    // radius from a short stretch outside the rim, so its ripples are drawn out into streaks that run to the centre,
    // moving inward (two phases that cross-fade); darker down the funnel, and over the rim's inner edge it comes in
    // sheets that catch the sun
    {
      vec2 Mc = project(uM);
      vec2 dv = gP - Mc;
      float dl = max(length(dv), 1e-3);
      vec2 dn = dv / dl;
      dn.y = abs(dn.y) * 0.6 + 0.25;                       // (from the face below and beside it, never the crest above)
      dn = normalize(dn * vec2(1.0, 1.0));
      float rimPx = dl / max(rho, 0.05);                   // the rim's radius on screen along this direction
      float fl1 = fract(uT * 0.7), fl2 = fract(uT * 0.7 + 0.5);
      vec2 u1 = (Mc + dn * rimPx * (1.05 + 0.3 * rho + 0.5 * fl1)) / FULL, u2 = (Mc + dn * rimPx * (1.05 + 0.3 * rho + 0.5 * fl2)) / FULL;
      vec3 s1 = lin(photoRaw(u1)), s2 = lin(photoRaw(u2));
      float own1 = 1.0 - smoothstep(0.2, 0.45, abs(texture(uMap, u1).r * 255.0 / 60.0 - uWormLayer));
      float own2 = 1.0 - smoothstep(0.2, 0.45, abs(texture(uMap, u2).r * 255.0 / 60.0 - uWormLayer));
      s1 = mix(FARFACE * 0.8, s1, own1); s2 = mix(FARFACE * 0.8, s2, own2);
      vec3 sp = mix(s1, s2, abs(fl1 - 0.5) * 2.0);
      float funnel = smoothstep(drainR, drainR + 0.75, rho + rag);
      float shadeP = mix(0.22, 0.78, funnel) * (0.72 + 0.5 * st) * mix(0.7, 1.0, sunSide);
      sandC = sp * shadeP;
      // the sheets over the inner edge: thin, bright, falling in, more on the sun's side
      float sh = gnoise(vec3((thc / (2.0 * PI) + 0.5) * 60.0, rho * 2.0 + uT * 1.8, 6.0));
      float sheets = smoothstep(0.05, 0.6, sh) * smoothstep(0.5, 0.97, rho) * (1.0 - smoothstep(0.97, 1.08, rho));
      sandC = mix(sandC, mix(LITSAND, VEIL, 0.4) * (0.85 + 0.35 * sunSide), sheets * 0.6);
    }
#endif
    col = mix(col, sandC, sandK);
  }
  return col;
}

// the sand over the breach (height above the face, m) at across-surface coordinates from the mound's centre: a
// swelling where the head is about to break through, then a heap of displaced sand round the column
float moundH(vec2 gM) {
  float R = uR;
  float h = uRimH * exp(-pow((length(gM) - 1.2 * R) / (0.55 * R), 2.0)) + uMound.w * exp(-pow(length(gM) / (1.6 * R), 2.0));
  // (riding: the bow wave, the sand heaped ahead of the shoulder)
  if (uBow.z > 0.0) { vec2 gb = gM - uBow.xy; h += uBow.z * exp(-dot(gb, gb) / (uBow.w * uBow.w)); }
  // (the lip thrown up where the head goes in)
  if (uMound2.w > 0.0) { vec3 r2 = uMound2.xyz - uMound.xyz; float l2 = length(gM - vec2(dot(r2, gAx), dot(r2, gAz))); h += uMound2.w * exp(-pow((l2 - 1.25 * R) / (0.42 * R), 2.0)); }
  return h;
}
vec3 faceAx() { return normalize(cross(uGN, vec3(0.0, 0.0, 1.0))); }
// the hole: how far the sand's surface lies under its plane at ground point q (m from the hole's middle). A shallow
// dish first (its rim a clean edge), then a cone; its rim a little ragged round the ring.
// its rim is no ellipse: a ring of scallops, each a slump of the edge that has let go (the rim eats outward through the
// sinking, sector by sector, each at its own moment: uHoleK.z 0..1), broken finer between. slump: 0..1 as this
// sector's edge is letting go now (the sand of it is on its way down the wall).
float holeSlump(float th, out float going) {
  // (the sectors are of uneven widths: some twice others)
  float x = (th / (2.0 * PI) + 0.5) * 11.0 + 0.7 * ring(th, 3.0, 81.0) + 0.15 * ring(th, 7.0, 82.0);
  float i = floor(x), f = x - i;
  float h0 = h1(mod(i, 11.0), 83.0), h1_ = h1(mod(i + 1.0, 11.0), 83.0);
  float g0 = smoothstep(h0 * 0.8, h0 * 0.8 + 0.14, gHK.z), g1 = smoothstep(h1_ * 0.8, h1_ * 0.8 + 0.14, gHK.z);
  float k = smoothstep(0.7, 1.0, f);
  float g = mix(g0, g1, k);
  going = 4.0 * g * (1.0 - g);
  // (a scallop: each sector's edge bows out in its middle)
  return g * (0.8 + 0.2 * sin(PI * clamp(f / 0.85, 0.0, 1.0)));
}
float holeRad(vec2 q) {
  float th = atan(q.x, q.y), going;
  return gH.x * (0.8 + 0.24 * holeSlump(th, going) + 0.035 * ring(th, 23.0, 72.0) + 0.02 * ring(th, 47.0, 73.0));
}
float holeDepth(vec2 q, float rad) {
  float x = clamp(length(q) / rad, 0.0, 1.0);
  float dish = (1.0 - x * x); dish *= dish;
  float cone = pow(1.0 - x, 1.12) * (1.0 - 0.35 * x * x * x);
  return gH.y * mix(dish, cone, gH.z);
}

// the worm's surface. returns (colour, alpha); lit: how much sun the point gets (for the dust over it)
vec4 shadeWorm(vec3 p, vec3 rd, vec4 q, float t, out float litOut, out float deepOut) {
  float R = uR;
  float foot = t * gFpp / F;                               // metres per canvas px at the hit
  float s = q.x, th = q.y, part = q.w;
  deepOut = 0.0;
  litOut = 0.0;
#ifdef WORM_PASS
  // (the maw is painted in the main pass, at full resolution: here only a stand-in for the blur at its edge)
  if (part > 1.5 && part < 2.5) { deepOut = 0.5; return vec4(DEEPEST * 1.3, 1.0); }
#else
  if (part > 1.5 && part < 2.5) return vec4(paintMaw(rd, foot, deepOut), 1.0);
#endif
  // normals a few pixels wide: no edge on it sharper than the photograph's
  vec3 n = wormNormal(p, max(foot * 2.6, 0.12));
  // fine crust below the geometry's scale, faded out below about three pixels
  vec3 bp = p * 1.6;
  vec3 bump = vec3(ridged(bp) - 0.45, ridged(bp + 5.3) - 0.45, ridged(bp + 9.1) - 0.45);
  n = normalize(n + bump * 0.32 * smoothstep(0.25, 0.08, foot));
  // the body's broad form (no plates, no crust): what the light models it by, so it reads as one round thing
  vec3 nB = wormNormalC(p, 0.25 * R);
  // (the photograph's sun is to the right and a little behind the dunes: a body lit from there shows the camera its
  // shadow side with a thin lit edge, and reads flat. For the body's own light the sun is brought round to the side,
  // so a third of its width is in sun and the terminator runs down its front; the shadow it casts keeps the true sun)
  vec3 Lb = normalize(uL + vec3(0.0, 0.05, -0.5));
  float ndl = dot(n, Lb);
  float ndlB = dot(nB, Lb);
  float sh = ndl > 0.0 ? wormShadow(p + n * 0.4) : 0.0;
  // (the plates' own faces shade within the lit side; the terminator is the broad form's, a little soft)
  float keyK = max(ndl, 0.0) * smoothstep(-0.12, 0.22, ndlB) * sh;
  litOut = clamp(keyK, 0.0, 1.0);
  vec3 sandA = LITSAND / 0.88;                             // the albedo that gives the photograph's lit sand
  // the hide: the desert's own sand gone grey, a crust darker than the lit dune but in the same light, mottled
  vec3 hideA = mix(sandA, vec3(dot(sandA, vec3(0.3, 0.55, 0.15))), 0.42) * 0.5;
  // the shadow side: sky from above, and the sunlit sand all round it thrown back up into it, strongest low and on the
  // side turned away from the sun (reflected light: the core shadow is the dark band between it and the terminator)
  float away = clamp(0.5 - 0.5 * ndlB, 0.0, 1.0);
  vec3 fillL = mix(SKY, LITSAND, 0.5) * 0.3 * (0.55 + 0.45 * n.y);
  vec3 bounceL = LITSAND * (0.16 + 0.42 * clamp(0.5 - 0.5 * n.y, 0.0, 1.0) + 0.3 * away * away);
  vec3 keyL = vec3(1.62, 1.46, 1.22) * keyK;
  vec3 col;
  float mottle = fbm(p * 0.35, 2);
  float grit = gnoise(p * 1.1 + 2.0);
  // the crust round the head: heavy lumps, darker than the hide, sand lodged in its cracks
  float headK = part > 2.5 ? 0.0 : (part > 0.5 ? 1.0 : smoothstep(0.9 * R, 0.15 * R, s + uFlowS));
  vec3 A;
  float ao = 1.0;
  if (part > 2.5 || headK < 1.0) {
    vec3 pl = plates(part > 2.5 ? s : s + uFlowS, th, part > 2.5 ? (uParts.y < 1.5 ? 0.3 * R : 0.5 * R) : PLATE * R);
    float prof = pl.y;
    // the groove under each proud edge: deep occlusion, soft
    ao = mix(part > 2.5 ? 0.18 : 0.3, 1.0, smoothstep(0.0, 0.6, prof));
    // sand caught on the upper surfaces and in the grooves, and running down from the plate edges in streaks
    float runs = smoothstep(0.05, 0.6, gnoise(vec3(cos(th) * 9.0, sin(th) * 9.0, s * 0.07)));
    float dust = clamp(smoothstep(0.3, 0.95, n.y) * 0.35 + (1.0 - smoothstep(0.0, 0.3, prof)) * 0.2 * smoothstep(-0.3, 0.4, n.y) + 0.15 * runs, 0.0, 1.0);
    // cracks across the plates: dark lines a few pixels wide, faded out where they would be thinner than that
    // (fissures run along the body, splitting each plate into slabs)
    float crack = smoothstep(0.11, 0.03, abs(gnoise(vec3(cos(th) * 7.0, sin(th) * 7.0, s * 0.12 + pl.z * 3.1)))) * smoothstep(0.15, 0.7, prof) * smoothstep(0.3, 0.12, foot);
    A = mix(hideA * (0.8 + 0.4 * mottle) * (0.88 + 0.24 * grit), sandA * 0.5, dust) * (1.0 - (uParts.y > 1.5 ? 0.2 : 0.45) * crack);
  } else A = hideA;
  if (headK > 0.0) {
    float rho = q.z;
    // the crust: proud lumps (lighter, catching what light there is) and dark crevices between them
    float lumpC = clamp(crustH(th, rho + max(s, 0.0) / R * 1.5), 0.0, 1.0);
    float crack = ridged(vec3(cos(th) * 7.0, sin(th) * 7.0, rho * 3.0 + s * 0.3));
    float lumpsN = fbm(vec3(cos(th) * 3.0, sin(th) * 3.0, rho * 4.0 + s * 0.15), 2);
    // nearer the opening it darkens into it (no bright lip)
    float rinF = 1.0 - rimWidth(th);
    float inner = part > 0.5 ? smoothstep(rinF + 0.2, rinF - 0.01, rho) : 0.0;
    vec3 Ac = mix(hideA, sandA * 0.3, 0.3) * (0.45 + 0.5 * lumpC) * (0.85 + 0.3 * lumpsN) * mix(1.0, 0.5, smoothstep(0.6, 0.95, crack) * smoothstep(0.3, 0.12, foot));
    Ac = mix(Ac, sandA * 0.4, 0.12 * smoothstep(0.3, 0.9, n.y) * lumpC);
    Ac *= mix(1.0, 0.4, inner);
    A = mix(A, Ac, headK);
    ao = mix(ao, mix(0.5, 1.0, smoothstep(0.15, 0.6, lumpC)), headK);
  }
  col = A * (keyL * (1.0 - 0.2 * headK) + fillL * (1.0 - 0.2 * headK) + bounceL) * ao;
  // where it turns away from the light the silhouette dissolves into the haze; the sunlit edge holds. judged on
  // the body's broad form (the plates' own faces turning away must not open holes in it)
  // (it melts into the dust's colour; it never turns see-through, which would read as glass)
  vec3 nM = nB;
  float edge = smoothstep(0.0, mix(mix(0.4, 0.16, headK), 0.12, smoothstep(0.05, 0.5, dot(nM, uL))), abs(dot(nM, -rd)));
  // the haze it melts into is granular and streaky, like the photograph's own veil, never a smooth gradient
  // (near there is no haze for it to melt into: the streaks are not worked out)
  float vp = uHaze > 0.002 ? veilPattern(gP, vec2(-0.72, 0.69), uT, 210.0, 57.0) : 0.5;
  vec3 hazeE = mix(C(122.0, 82.0, 44.0), C(172.0, 122.0, 68.0), 0.1 + 0.45 * vp) * (0.9 + 0.2 * mottle);
  // (only through air: near, the silhouette stays the body's own, or the sand-coloured haze reads as the ground through it)
  col = mix(hazeE, col, mix(1.0, edge, 0.85 * uHaze));
  // (opaque: letting the bright sky through at grazing angles drew a pale line round the head)
  float alpha = 1.0;
  // (it meets the sand over a short height, where the heaped rim and the boil take over: a long fade made the column
  // see-through wherever its foot is in view)
  float sinkH = part > 2.5 ? 0.45 * R : (part > 0.5 ? 0.3 * R : 0.55 * R);
  // (where a hole is drawn the body goes down into it: it meets the sand of the hole's wall, closely)
  if (part < 2.5 && uHole[0].y + uHole[1].y > 0.0) sinkH = 0.16 * R;
  alpha *= smoothstep(0.0, sinkH, dot(p - uB, uGN) + sandDip(p));
  return vec4(col, alpha);
}

// ---- the soft dust of a breach: the boil at the foot, the plume the wind takes off it, the haze hanging round it
// (all broad billows, nothing in them finer than a few metres). Returns (boil, its light, plume, haze). The dust pass
// works it out at a reduced resolution and the main pass reads it from there: at the canvas's resolution it was
// most of a breach's cost on a dense screen. The sharp things in the air (the crown of thrown sand, the falling
// sheets, the stream off the head, the grain) are still the main pass's, at full resolution.
vec4 dustSoft(vec2 P, float layerF) {
  float distM = length(uB);
  vec2 Pb = project(uB);
  float mpp = distM / F;
  vec2 Q = vec2(P.x - Pb.x, Pb.y - P.y) * mpp;
  vec2 Qd = Q + vec2(uDustK.z, -0.1 * uDustK.z);
  float R = 7.2;                                           // the dust keeps the size it was approved at
  vec2 Hs = project(uDustM);
  vec2 QH = vec2(Hs.x - Pb.x, Pb.y - Hs.y) * mpp;          // the head, at full height
  float H = max(QH.y, 1.0);
  float t = uT;
  float w = windMph(t) / uWind.x;
  // the boil at the foot: billows climbing and rolling downwind (left), lit from the sun's side
  float boil;
  float boilLight = 0.5;
  {
    vec2 qb = Qd - vec2(-0.8 * R, -0.3 * R);
    float rise = t * 2.2;
    vec3 bp = vec3(qb.x * 0.06 + t * 0.25 * w, (qb.y - rise) * 0.07, t * 0.04);
    float lean = max(-qb.x, 0.0) * 0.12;
    // (near, the boil keeps to the foot: over the body it hid the plates and the body's light, and it read flat)
    float env = exp(-pow(qb.x / (3.8 * R), 2.0)) * exp(-max(qb.y - lean, 0.0) / (mix(0.17, 0.32, smoothstep(0.3, 0.95, uHaze)) * H)) * (1.0 - smoothstep(0.0, 2.0 * R, -qb.y - 2.0 * R));
    env *= uDustK.x;
    if (uHole[0].y > 0.0) {
      // (where the hole is drawn the boil lies along its near rim and out to the sides: over the body standing in the
      // hole it is thin, so the body is seen going down into its sand)
      float aH = 1.25 * uR, xh = clamp(Q.x / aH, -1.0, 1.0);
      float yF = -uEntry.z * aH * sqrt(1.0 - xh * xh);
      env *= 0.65 * (1.0 - 0.9 * smoothstep(yF - 0.1 * uR, yF + 0.22 * uR, Q.y) * (1.0 - smoothstep(0.95, 1.35, abs(Q.x) / aH)));
    }
    // and lower ones where the back goes under the sand at each end, hiding where it goes, and a skirt along it
    vec2 e0 = project(uHumpE0), e1 = project(uHumpE1), ht = project(uHumpTop);
    vec2 q0 = vec2(e0.x - Pb.x, Pb.y - e0.y) * mpp, q1 = vec2(e1.x - Pb.x, Pb.y - e1.y) * mpp, qt = vec2(ht.x - Pb.x, Pb.y - ht.y) * mpp;
    float hH = max(qt.y - 0.5 * (q0.y + q1.y), 1.0);
    vec2 sE = vec2(0.42 * uR, 0.32 * hH), oE = vec2(0.2 * uR, -0.08 * hH);
    float envE = max(exp(-dot((Q - q0 + oE) / sE, (Q - q0 + oE) / sE)), exp(-dot((Q - q1 - oE) / sE, (Q - q1 - oE) / sE)));
    float yb = mix(q0.y, q1.y, clamp((Q.x - q0.x) / (q1.x - q0.x), 0.0, 1.0));
    float skirt = smoothstep(min(q0.x, q1.x) - 0.5 * uR, min(q0.x, q1.x) + 0.3 * uR, Q.x) * (1.0 - smoothstep(max(q0.x, q1.x) - 0.3 * uR, max(q0.x, q1.x) + 0.5 * uR, Q.x)) * exp(-max(Q.y - yb, 0.0) / (0.14 * hH)) * exp(-max(yb - Q.y, 0.0) / (0.12 * hH));
    float envEnds = max(envE, skirt * 0.35) * smoothstep(0.35, 0.9, uBreach) * uDustK.y * min(uParts.y, 1.0);
    float rideD = 0.0;
    if (uRideK.w > 0.5) {
      // riding: the bow wave boiling at the leading shoulder and spilling to both sides, the sand thrown up along the
      // flanks, and a bank of it where the tail goes under, hiding where the body ends
      envEnds = 0.0;
      float rt = uHump.y;
      float fw = q0.x > q1.x ? 1.0 : -1.0;                // the way it travels across the screen
      vec2 dF = (Q - q0 - vec2(fw * 1.0 * rt, 0.02 * rt)) / (vec2(1.7, 0.72) * rt);
      float eF = exp(-dot(dF, dF)) * sqrt(uRideK.x) * 1.3;
      vec2 dT = (Q - q1 - vec2(-fw * 1.6 * rt, 0.2 * rt)) / (vec2(3.4, 0.95) * rt);
      float eT = exp(-dot(dT, dT)) * sqrt(uRideK.y) * 1.25;
      float al = (Q.x - q1.x) / (q0.x - q1.x);
      float ybn = yb - 0.42 * rt;
      float sk = smoothstep(-0.04, 0.04, al) * (1.0 - smoothstep(0.96, 1.06, al)) * exp(-max(Q.y - ybn, 0.0) / (0.3 * rt)) * exp(-max(ybn - Q.y, 0.0) / (0.5 * rt)) * mix(1.0, 0.55, clamp(al, 0.0, 1.0)) * uRideK.y;
      float eR = max(max(eF, eT), 0.85 * sk);
      if (eR > 0.03) {
        // (it rolls: the billows run back along the body and climb)
        float n1 = fbmF(vec3((Q.x + fw * t * 5.0) * 0.15, (Q.y - t * 1.6) * 0.19, t * 0.09 + 3.0), 3);
        rideD = smoothstep(0.08, 0.8, eR * (0.62 + 0.9 * n1));
      }
    }
    // (the ends' puffs are low, on their own ground: seen past a crest against the dune beyond they were a pale bar)
    envEnds *= mix(0.2, 1.0, 1.0 - smoothstep(0.15, 0.45, abs(layerF - uWormLayer)));
    // where the head breaks the sand: a collar of boiling sand round it while it comes up, and the sand sliding
    // off the swelling mound before
    vec2 Ms = project(uMound.xyz);
    vec2 qm = vec2(Ms.x - Pb.x, Pb.y - Ms.y) * mpp;
    vec2 dm = (Q - qm - vec2(-0.3 * R, 0.1 * R)) / vec2(1.7 * R, 0.75 * R);
    float envB = exp(-dot(dm, dm)) * (smoothstep(0.1, 0.35, uBreach) * (1.0 - smoothstep(0.6, 0.85, uBreach)));
    // (where the hole is drawn the collar is a ring round the rim, where the lip is breaking: the maw and the body
    // coming through the middle of it stay to be seen)
    if (uHole[0].y > 0.0) envB *= 0.03 + 0.5 * exp(-pow((length(dm) - 0.95) / 0.3, 2.0));
    env = max(env, envB * 1.25 / max(uBreach, 0.2));
    // where the head goes in in the dive: under the crown of sand it throws up (the main pass's), the ground boils
    if (uEntry.x > -0.3 && uEntry.y > 0.0) {
      vec2 Es = project(uMound2.xyz);
      vec2 qe = Q - vec2(Es.x - Pb.x, Pb.y - Es.y) * mpp;
      float te = max(uEntry.x, 0.0);
      float rc = uR * (1.2 + 1.3 * (1.0 - exp(-te * 1.7)));
      float xn = qe.x / rc;
      float ed = sqrt(max(1.0 - xn * xn, 0.0));
      float yF = -uEntry.z * rc * ed, yB = uEntry.z * rc * ed;
      // (the boil lies along the ring's near side, low: the body going in behind it stays to be seen)
      vec2 dq = vec2(qe.x / (1.25 * rc), (qe.y - yF - 0.1 * uR) / (0.42 * uR + 0.25 * uR * exp(-te * 1.5)));
      env = max(env, exp(-dq.x * dq.x * dq.x * dq.x - dq.y * dq.y) * smoothstep(-0.2, 0.15, uEntry.x) * (0.55 + 0.75 * exp(-te * 1.0)) * uEntry.y);
    }
    boil = 0.0;
    if (max(env, envEnds) > 0.04) {
      float nb = fbmF(bp, 3);
      float nb2 = fbmF(bp + vec3(0.1, 0.07, 0.0), 2);
      boilLight = clamp(0.55 + 2.4 * (nb2 - nb), 0.0, 1.0);
      boil = smoothstep(0.08, 0.5, env * (0.75 + 0.75 * nb)) * uBreach;
      // (the ends' billows are smaller: noise at their own scale, or a soft round puff reads as a glow)
      float nE = envEnds > 0.02 ? fbmF(vec3(Qd.x * 0.2 + t * 0.35 * w, (Qd.y - t * 1.6) * 0.24, t * 0.06 + 7.0), 3) : 0.0;
      boil = max(boil, 0.55 * smoothstep(0.3, 1.0, envEnds * clamp(0.1 + 1.7 * (0.75 * nE + 0.25 * nb + 0.25), 0.0, 1.6)));
    }
    boil = max(boil, rideD);
  }
  // the dust the wind takes off the breach, streaming left across the face like the veil; taller than it was
  float plume;
  {
    vec2 qp = Qd - vec2(-1.0 * R, 0.3 * H);
    float along = -qp.x;
    float yc = along * 0.11;
    float spread = 0.24 * H + along * 0.14;
    float envp = smoothstep(-1.5 * R, 1.0 * R, along) * exp(-along / (6.5 * R)) * exp(-pow((qp.y - yc) / spread, 2.0));
    plume = 0.0;
    if (envp > 0.03) {
      float pt = fbmF(vec3((Q.x + t * 7.0 * w) * 0.05, Q.y * 0.16, t * 0.08), 3);
      float ps = fbmF(vec3((Q.x + t * 7.0 * w) * 0.03, Q.y * 0.9, t * 0.15 + 3.0), 3);
      plume = envp * smoothstep(-0.4, 0.6, pt) * (0.7 + 0.3 * smoothstep(-0.4, 0.5, ps)) * uBreach * uDustK.x;
    }
  }
  // the haze hanging round the whole breach, thicker low and downwind
  vec2 qh = (Qd - vec2(-0.9 * R, 0.35 * H)) / vec2(3.2 * R, 0.8 * H);
  float halo = exp(-dot(qh, qh));
  halo *= halo > 0.09 ? 0.5 + 0.5 * fbmF(vec3(Q * 0.045 + vec2(t * 0.35 * w, -t * 0.12), t * 0.04), 2) : 0.5;
  halo *= uDustK.x;
  // near, the dust is seen close: streaky along the wind and granular, like the photograph's veil, not round billows
  float nearK = 1.0 - smoothstep(0.3, 0.95, uHaze);
  if (nearK > 0.0 && boil + halo > 0.01) {
    float wob = 1.4 * gnoiseF(vec3(Qd.x * 0.05, Qd.y * 0.12, t * 0.15 + 4.0));
    // (short broken streaks: long ones at this contrast lay across the near dust as level bands)
    float stv = fbmF(vec3((Qd.x + t * 6.0 * w) * 0.14, (Qd.y - 0.17 * Qd.x + wob) * 0.6, t * 0.2), 3);
    float dustStreak = mix(1.0, 0.8 + 0.32 * smoothstep(-0.5, 0.5, stv), nearK);
    boil *= dustStreak; halo *= dustStreak;
  }
  return vec4(boil, boilLight, plume, halo);
}

#if !defined(WORM_PASS) && !defined(DUST_PASS)
float sq(float x) { return x * x; }
const vec3 SUN = normalize(vec3(0.8, 0.45, 0.35));
// the ground map's crest lines: which u each covers (layer 1 the big dune, 2 the far-left dune, 3 the mid ridge, 4 the
// foreground crest), the line's v in full-size px, the lowest point of a layer, and how much nearer ground hides
// something standing on a layer (soft over a few pixels, like the photograph's own crests)
bool inSpan(int k, float u) { return k == 1 ? (u >= 0.235 && u <= 0.88) : (k == 2 ? u <= 0.345 : true); }
float crestK(vec4 cr, int k) { return k == 1 ? cr.x : (k == 2 ? cr.y : (k == 3 ? cr.z : cr.w)); }
float layerBottomPx(int L, float u, vec4 cr) {
  float top = L > 0 ? crestK(cr, L) : 0.0;
  float b = FULL.y;
  for (int k = 1; k <= 4; k++) if (k > L && inSpan(k, u)) { float c = crestK(cr, k); if (c > top) b = min(b, c); }
  return b;
}
float hiddenBy(int L, vec2 P, float u, vec4 cr, float soft) {
  float h = 0.0;
  for (int k = 1; k <= 4; k++) if (k > L && inSpan(k, u)) h = max(h, smoothstep(-soft, soft, P.y - crestK(cr, k) - 1.5));
  return h;
}

// the toy's ground: how far the sand stands above the photograph's (full-size px) at screen point P on ground at
// distance Z: the swell travelling under it (a rounded head and a long low wake) and the rings spreading from the
// thumper. Both lie on the ground as ellipses squashed by how steeply the ground is seen, and only on ground at their
// own distance (a nearer crest hides them, as it hides the dune behind it).
// the swell's head alone: height (full-size px, before it is projected), d/dx, d/dy on screen, and its footprint 0..1.
// In ground units (x across the screen, y into the scene, both in half widths) a rounded mound, its front short and
// its back long, heading uRidgeDir.xy
// (Z: the layer of the ground at P; the swell lies on its own layer's ground only, so a nearer crest hides it. A gate on
// distance cut it along the ground map's lines of equal distance, which showed as straight edges)
vec4 swellHead(vec2 P, float Z) {
  if (uRidge.z <= 0.002) return vec4(0.0);
  float gate = 1.0 - smoothstep(0.2, 0.5, abs(Z - uRidgeZ.w));
  float w = uRidge.w, sqz = uRidgeZ.z;
  vec2 g = vec2(P.x - uRidge.x, (uRidge.y - P.y) / sqz) / w;
  vec2 hd = uRidgeDir.xy, hp = vec2(-hd.y, hd.x);
  float al = dot(g, hd), la = dot(g, hp);
  float sx = al > 0.0 ? 0.8 : 1.45;
  float e = exp(-sq(al / sx) - sq(la / 0.95));
  float h = uRidgeDir.z * uRidge.z * gate * e;
  vec2 gg = h * (-2.0 * al / (sx * sx)) * hd + h * (-2.0 * la / (0.95 * 0.95)) * hp;
  return vec4(h, gg.x / w, -gg.y / (sqz * w), e);
}
// the head and the furrow it leaves: a trough with low banks of pushed-up sand either side, deepest about a third of
// a second behind the head and relaxed to the untouched sand two seconds after it passed
vec4 swell(vec2 P, float Z) {
  vec4 o = swellHead(P, Z);
  if (uTrailN < 2) return o;
  float best = 1e9, bAge = 0.0, bAmp = 0.0, bW = 1.0, bSq = 0.4, bZ = 0.0, bSpan = 1.0;
  vec2 bDir = vec2(0.0);
  for (int i = 0; i < 23; i++) {
    if (i + 1 >= uTrailN) break;
    vec4 KA = uTrailK[i];
    // (not joined to the next: it crossed to other ground; and only the stretch on this pixel's own ground counts, or
    // the nearest stretch across a crest would cut this one off along a straight edge)
    if (KA.y <= 0.0 || abs(Z - KA.z) > 0.5) continue;
    vec4 A = uTrail[i], B = uTrail[i + 1], KB = uTrailK[i + 1];
    // (one squash for the whole furrow: a squash per segment would break it at the joints)
    float sqz = uRidgeZ.z;
    vec2 a = vec2(A.x, -A.y / sqz), b = vec2(B.x, -B.y / sqz), p = vec2(P.x, -P.y / sqz);
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
    vec2 pr = p - a - ab * t;
    float w = mix(A.z, B.z, t);
    float dd = length(pr) / w;
    if (dd < best) { best = dd; bAge = mix(KA.x, KB.x, t); bAmp = mix(KA.y, abs(KB.y), t); bW = w; bSq = sqz; bDir = pr / max(length(pr), 1e-3); bZ = mix(KA.z, KB.z, t); bSpan = mix(KA.w, KB.w, t); }
  }
  if (best > 2.0) return o;
  float env = smoothstep(0.0, 0.3, bAge) * (1.0 - smoothstep(0.3, 2.0, bAge)) * bAmp * (1.0 - o.w);
  env *= 1.0 - smoothstep(0.2, 0.5, abs(Z - bZ));
  // (on the far dunes and the mid ridge the furrow is seen small and edge-on: at full depth its two walls read as dark
  // bars, a ring behind the head, and as blocks when it runs straight away. There it is a faint wake and the head carries it)
  env *= Z < 2.5 ? 0.16 : (Z < 3.5 ? 0.4 : 1.0);
  if (env <= 0.0) return o;
  float H = 0.3 * bW * env;
  float x = best;
  float e1 = exp(-sq(x / 0.5)), e2 = exp(-sq((x - 1.0) / 0.34));
  float f = -0.55 * e1 + 0.32 * e2;
  float fp = -0.55 * e1 * (-2.0 * x / 0.25) + 0.32 * e2 * (-2.0 * (x - 1.0) / (0.34 * 0.34));
  o.x += H * f;
  o.yz += H * fp * vec2(bDir.x / bW, -bDir.y / (bW * bSq));
  return o;
}

float toyH(vec2 P, float Z) {
  float h = 0.0;
  if (uRing.w > 0.0) {
    // (on the thumper's own layer of ground, like the swell: a gate on distance cut the rings along straight edges)
    float gate = 1.0 - smoothstep(0.2, 0.5, abs(gLayerF - uRingZ.w));
    if (gate > 0.0) {
      vec2 d = P - uRing.xy;
      float r = length(vec2(d.x, d.y / uRingZ.z));
      float hr = 0.0;
      for (int k = 0; k < 3; k++) {
        float age = uRing.z + float(k) * 0.8;
        if (age > uRingW.w) break;                  // (no ring from before it was planted)
        float x = (r - uRingW.x * age) / (uRingW.y * (1.0 + 1.2 * age));
        // a low wave in the sand, broken along its length (the ground is not a pond)
        float br = 0.7 + 0.3 * gnoise(vec3(d.x / uRingW.y * 0.25, d.y / (uRingW.y * uRingZ.z) * 0.25, float(k) * 1.7 + 3.0));
        hr += uRingW.z * exp(-age * 3.2) * br * (exp(-x * x) - 0.3 * exp(-sq(x + 1.6)));
      }
      // the hop: the sand jumps round the stake at each thump
      hr += uRingW.z * 0.8 * exp(-sq(r / (0.6 * uRingW.y))) * exp(-uRing.z * 10.0);
      h += hr * uRing.w * gate;
    }
  }
  return h;
}

void main() {
  vec2 f = gl_FragCoord.xy / uRes;
  f.y = 1.0 - f.y;
  vec2 uv = uCen + (f - 0.5) * uShown;
  gFpp = uShown.x * FULL.x / uRes.x;
  vec2 P = uv * FULL;
  gP = P;
  vec3 base = photoRaw(uv);
  vec4 m = texture(uMap, uv);
  float layerF = m.r * 255.0 / 60.0;
  gLayerF = layerF;
  gHoleT = 1e9;
  gAx = faceAx(); gAz = cross(gAx, uGN);
  int layer = int(layerF + 0.5);
  float ft = mapFt(m);
  vec4 cr = crestAt(uv.x);
  float soft = 3.0 + 1.5 * gFpp;

  bool any = false;
  vec3 col = lin(base);
  float fadeAll = uWormOn > 0.5 ? uDustK.w : 1.0;
  // the toy's lift and light on the ground (the veil blowing over the sand rides with it: it is lit after the veil)
  float toyLift = 0.0, toyLight = 1.0;
  float swR = 1.0, swHaze = 0.0, swSlip = 0.0;   // the swell's light here (1: as the photograph), haze, slipping grains

  // ?matte=3: the ground's distance (1 at 100 m); ?matte=4: the swell's height (1 at its full height, red below 0)
  if (uMatte > 2.5 && uMatte < 4.5) {
    float Zm = texture(uDist, uv).r;
    float v = uMatte < 3.5 ? Zm / 100.0 : swell(P, layerF).x / max(uRidgeDir.z, 1e-4);
    outColor = vec4(uMatte < 3.5 ? vec3(fract(v), v, clamp(v, 0.0, 1.0)) : vec3(max(-v, 0.0) * 3.0, max(v, 0.0), max(v, 0.0)), 1.0);
    return;
  }
  // ---- the swell under the sand (wormsign): a mound of real height travelling under the photograph's sand, and the
  // furrow it leaves. The sand is the photograph's own, seen raised (its ripples bend over the mound), lit on the
  // flanks that face the sun (upper right) toward the photograph's lit-sand tone and shaded on the others toward its
  // shadow tone, with the mound's shadow cast down-sun, sand slipping down its flanks in fine streaks, and a wisp of
  // dust torn off its top downwind. Nothing is outlined.
  bool inRidge = layer > 0 && uRidgeBox.z > uRidgeBox.x && P.x > uRidgeBox.x && P.x < uRidgeBox.z && P.y > uRidgeBox.y && P.y < uRidgeBox.w;
  if (inRidge) {
    float Zm = texture(uDist, uv).r;
    vec4 s = swell(P, layerF);
    if (abs(s.x) > 0.02 || abs(s.y) + abs(s.z) > 1e-3) {
      float sqz = uRidgeZ.z;
      // a point raised h shows h (foreshortened) higher on the screen: the sand seen at P is the photograph's from
      // below it, at g, where g = P + lift(g) (one Newton step from P)
      // (the sand is seen raised by two thirds of the height the light gives it: the full height folds the ripples on
      // the far flank over themselves into whorls)
      float kl = 0.66 * sqrt(1.0 - sqz * sqz);
      float L = kl * s.x, Ly = kl * s.z;
      float lift = L / max(1.0 - Ly, 0.6);
      // (never fetched from across the nearer crest below, nor from across this dune's own top line above: the furrow
      // looks up the slope)
      // (with a margin: the traced lines are a few pixels off the photograph's own edges)
      float room = (lift > 0.0 ? layerBottomPx(layer, uv.x, cr) - P.y : P.y - (layer > 0 ? crestK(cr, layer) : 0.0)) - 16.0;
      lift *= smoothstep(0.0, 2.0 * abs(lift) + 2.0, room);
      // sand slipping down the flanks: fine streaks along the fall line, running down
      vec2 gr = vec2(s.y, -s.z * sqz);                    // the slope over the ground (x across, y into the scene)
      float slope = length(gr);
      vec2 rel = vec2(P.x - uRidge.x, (uRidge.y - P.y) / sqz) / uRidge.w;
      float ang = atan(rel.y, rel.x);
      // (on the steep flanks of the head only, and mostly its lee: the downwind left and the back)
      float lee = smoothstep(0.3, -0.6, rel.x / max(length(rel), 1e-3)) * 0.6 + 0.4;
      float slipK = smoothstep(0.12, 0.35, slope) * smoothstep(0.5, 0.9, length(rel)) * s.w * lee;
      float slip = 0.0;
      vec2 Pd = P + vec2(0.0, lift);
      if (slipK > 0.01) {
        float n = gnoise(vec3(ang * 9.0, length(rel) * 0.9 - uT * 0.9, 3.0)) + 0.35 * gnoise(vec3(ang * 23.0, length(rel) * 2.0 - uT * 1.3, 7.0));
        float kk = max(0.12, 1.3 * fwidth(n));
        slip = exp(-sq(n / kk)) * min(1.0, 0.15 / kk) * slipK;
        // (the grains slide: the photograph's sand is taken a little from up the slope along each streak)
        Pd -= normalize(vec2(s.y, s.z) + 1e-5) * slip * 0.02 * uRidge.w;
      }
      vec3 disp = lin(photoRaw(Pd / FULL));
      if (uMatte == 7.0) { outColor = vec4(max(lift, 0.0) / uRidgeDir.z, max(-lift, 0.0) / uRidgeDir.z, abs(texture(uMap, Pd / FULL).r * 255.0 / 60.0 - layerF), 1.0); return; }
      float haze0 = smoothstep(60.0, 500.0, Zm);
      // the light: the mound's normal over the ground (x across, y into the scene, z up), its slope drawn a little
      // steeper than it is lifted, against the sun's
      vec3 n = normalize(vec3(-mix(1.8, 2.6, haze0) * gr, 1.0));
      const vec3 SUNG = normalize(vec3(0.72, 0.62, 0.45));   // (right, and behind the dunes: the photograph is backlit)
      float flat0 = SUNG.z + 0.16;
      float ndl = max(dot(n, SUNG), 0.0);
      // its shadow, cast down-sun (toward the camera and left): the head's height toward the sun against the sun's height
      vec2 sg = normalize(SUNG.xy);
      vec2 sdir = vec2(sg.x, -sg.y * sqz);                // a ground unit toward the sun, on the screen
      float tanE = SUNG.z / length(SUNG.xy);
      float hc = s.x, occl = 0.0;
      for (int k = 1; k <= 3; k++) {
        float dk = float(k) * 0.45 * uRidge.w;
        float hk = swellHead(P + sdir * dk, layerF).x;
        occl = max(occl, smoothstep(-0.05 * uRidgeDir.z, 0.45 * uRidgeDir.z, hk - hc - tanE * dk));
      }
      float r = (ndl * (1.0 - 0.75 * occl) + 0.16) / flat0;
      // (lit after the veil and the streamers: the sand blowing low over the swell rides over it and takes its light)
      col = disp;
      // (and nothing of it reaches the box it is computed in: its light fades out well inside the box's edges)
      vec2 ed = min(P - uRidgeBox.xy, uRidgeBox.zw - P);
      float fb = smoothstep(0.0, 0.5 * uRidge.w, min(ed.x, ed.y));
      // (nor does it run up to its dune's top line or the nearer crest below: a lit edge there would cut the line)
      float topL = layer > 0 ? crestK(cr, layer) : 0.0;
      fb *= smoothstep(2.0, 4.0 + 0.12 * uRidge.w, P.y - topL) * smoothstep(2.0, 4.0 + 0.08 * uRidge.w, layerBottomPx(layer, uv.x, cr) - P.y);
      // (the far dunes are seen through haze, small: their swell's light is drawn stronger to read at all)
      r = 1.0 + (r - 1.0) * mix(1.0, 1.4, haze0);
      // far off (the two far dunes; partly on the mid ridge) the mound is 6 percent of the window wide and hazed: the
      // light of its slope alone is a dark smudge. There it is drawn as a mound reads at that size: a thin lit crest
      // line along its top on the sun's side, and close under it, on the side away from the sun, a narrow deep shadow
      float farK = smoothstep(0.25, 0.8, haze0);
      if (farK > 0.0 && uRidge.z > 0.002) {
        vec2 hd2 = uRidgeDir.xy, hp2 = vec2(-hd2.y, hd2.x);
        // (the mound's own shape: long behind its head, short in front)
        float al2 = dot(rel, hd2), la2 = dot(rel, hp2);
        vec2 q2 = vec2(al2 / (al2 > 0.0 ? 0.8 : 1.45), la2 / 0.95);
        vec2 sg2 = normalize(SUNG.xy);
        vec2 sq2 = vec2(dot(sg2, hd2), dot(sg2, hp2));
        float ds = dot(q2, normalize(sq2 + 1e-5)), rr = length(q2);
        float dp2 = sqrt(max(rr * rr - ds * ds, 0.0));
        float cs = ds / max(rr, 1e-3);
        float crest = exp(-sq((ds - 0.12) / 0.15)) * exp(-sq(dp2 / 1.3));
        float flank = smoothstep(-0.1, 0.9, cs) * exp(-sq((rr - 0.7) / 0.55));
        float shd2 = smoothstep(0.0, 0.8, -cs) * exp(-sq((rr - 0.75) / 0.4));
        float rf = 1.0 + uRidge.z * uRidgeDir.w * (1.0 * crest + 0.7 * flank - 1.0 * shd2);
        r = mix(r, mix(rf, r, 0.2), farK);
      }
      swR = mix(1.0, max(r, 0.0), fb); swHaze = haze0; swSlip = slip * fb;
      toyLift = lift;
      any = true;
    }
  }
  // ---- marks pressed into the sand (footprints, toe scuffs, drag lines): small dimples and grooves in the
  // photograph's own sand, their sun-side wall in shade and the far lip lit, soft; each only on its own ground
  if (uMarkN > 0 && layer > 0 && P.x > uMarkBox.x && P.x < uMarkBox.z && P.y > uMarkBox.y && P.y < uMarkBox.w) {
    const float MSQ = 0.42;                                // a ground circle's height over its width on screen
    vec2 gsum = vec2(0.0);
    float dsum = 0.0;
    for (int i = 0; i < 96; i++) {
      if (i >= uMarkN) break;
      vec4 M = uMarks[i], K = uMarksK[i];
      vec2 g = vec2(P.x - M.x, (M.y - P.y) / MSQ);
      float reach = M.z + K.x;
      if (abs(g.x) > 2.2 * reach || abs(g.y) > 2.2 * reach || abs(layerF - K.w) > 0.5) continue;
      vec2 ax = vec2(cos(M.w), sin(M.w));
      float al = dot(g, ax), la = dot(g, vec2(-ax.y, ax.x));
      float hl = M.z, hw = K.x;
      float e, dal;
      if (K.z > 1.5) {
        // a drag line: a groove along its length, its ends run out
        float ex = max(abs(al) - hl, 0.0);
        e = exp(-sq(la / hw) - sq(ex / hw));
        dal = -2.0 * ex * sign(al) / (hw * hw);
        // (and the lip of sand pushed out along its outer edge)
        float e2 = exp(-sq((la - 1.5 * hw) / (0.7 * hw)) - sq(ex / hw));
        gsum += 0.3 * hw * K.y * e2 * (-2.0 * (la - 1.5 * hw) / (0.49 * hw * hw)) * vec2(-ax.y, ax.x);
      } else {
        // a footprint (the heel end a little deeper and narrower), or a toe scuff
        float wv = hw * (K.z < 0.5 ? 1.0 + 0.22 * al / hl : 1.0);
        float q = pow(abs(al / hl), 2.6) + sq(la / wv);
        e = exp(-1.6 * q) * (K.z < 0.5 ? 1.0 - 0.25 * al / hl : 1.0);
        dal = -1.6 * 2.6 * pow(abs(al / hl), 1.6) * sign(al) / hl;
        hw = wv;
      }
      float D = 0.75 * hw * K.y;                           // depth, px
      dsum += D * e / max(hw, 1e-3);
      float dla = -(K.z > 1.5 ? 2.0 : 3.2) * la / (hw * hw);
      // the slope of -D e over the ground (x across, y into the scene)
      gsum += -D * e * (dal * ax + dla * vec2(-ax.y, ax.x));
    }
    if (dsum > 0.003) {
      const vec3 SUNM = normalize(vec3(0.72, 0.62, 0.45));
      // (the near wall, turned from the sun, in shade; the far rim lit)
      vec3 n = normalize(vec3(-2.6 * gsum, 1.0));
      float r = (max(dot(n, SUNM), 0.0) + 0.16) / (SUNM.z + 0.16);
      // pressed sand is a little darker (packed, and in its own shade); the walls take the sun or lose it
      vec3 c = col * (1.0 - 0.4 * clamp(dsum, 0.0, 1.0));
      c = r > 1.0 ? mix(c * mix(1.0, r, 0.6), LITSAND * 1.15, clamp((r - 1.0) * 0.3, 0.0, 0.25)) : mix(c, c * SHADOWTINT * 1.7, clamp((1.0 - r) * 0.9, 0.0, 0.8));
      col = c;
      any = true;
    }
  }
  // ---- the thumper's rings lift and relight the photograph's own sand (its ripples bend over them)
  if (uRing.w > 0.0 && layer > 0) {
    float Zm = texture(uDist, uv).r;
    float h = toyH(P, Zm);
    if (abs(h) > 0.01) {
      // the slope, across (x) and into the scene (z), from the heights a little to the right and a little farther up
      float sq_ = uRingZ.z;
      float e = 0.3 * uRingW.y;
      float hx = toyH(P + vec2(e, 0.0), Zm), hz = toyH(P - vec2(0.0, e * sq_), Zm);
      vec3 N0 = uLayerN[layer];
      // (the slope is drawn steeper in the light than it is lifted: a broad lift bends the ripples, the light shapes it)
      vec3 n = normalize(N0 + 4.0 * vec3(-(hx - h) / e, 0.0, -(hz - h) / e));
      float relight = (max(dot(n, SUN), 0.0) + 0.22) / (max(dot(N0, SUN), 0.0) + 0.22);
      // lifted: the sand seen here is the photograph's from a little below (never from across the nearer crest)
      float lift = 0.4 * h;
      float room = layerBottomPx(layer, uv.x, cr) - P.y;
      lift *= smoothstep(0.0, 2.0 * abs(lift) + 2.0, room);
      // (where the swell has already lifted the sand, the rings only relight it)
      if (!any) col = lin(photoRaw((P + vec2(0.0, lift)) / FULL));
      toyLift += lift;
      toyLight = clamp(mix(1.0, relight, 0.85), 0.62, 1.5);
      any = true;
    }
  }
  // ---- the worm's ground: raised rim, relit; its shadow; then the body, its dust and the sand falling from it
  bool inBox = uWormOn > 0.5 && uv.x > uBox.x && uv.x < uBox.z && uv.y > uBox.y && uv.y < uBox.w;
  if (uMatte > 0.5 && uMatte < 2.5 && !inBox) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  int wl = int(uWormLayer + 0.5);
  // hidden by nearer ground: the ground map's crest lines (soft over a few pixels, as the photograph's crests are)
  float behind = 1.0 - hiddenBy(wl, P, uv.x, cr, soft);
  vec4 wormLayer = vec4(0.0);   // premultiplied
  float veilHide = 0.0;         // how much of the crests' veil the worm stands in front of
  float streamHide = 0.0;       // and of the streamers over the foreground (when it is on the foreground)
  float floorK = 0.95;          // nothing darker than this share of the photograph's deepest shadow (the maw: lower)
  if (inBox) {
    vec3 rd = rayDir(P);
    // the body, traced in the worm pass: taken with a small blur (no edge of it sharper than the photograph's)
    vec2 fT = gl_FragCoord.xy / uRes;
    vec2 tx = 0.95 / uResA;
    #define DEC(v) vec4((v).rgb * (v).rgb, (v).a)
    bool inCore = uv.x > uCore.x && uv.x < uCore.z && uv.y > uCore.y && uv.y < uCore.w;
    if (inCore) {
      vec4 w0 = texture(uWormA, fT), w1 = texture(uWormA, fT + vec2(tx.x, tx.y)), w2 = texture(uWormA, fT + vec2(-tx.x, tx.y));
      vec4 w3 = texture(uWormA, fT + vec2(tx.x, -tx.y)), w4 = texture(uWormA, fT - tx);
      wormLayer = 0.28 * DEC(w0) + 0.18 * (DEC(w1) + DEC(w2) + DEC(w3) + DEC(w4));
    }
    // (where the body stands solid in front, the ground and the holes behind it are not worked out: nothing of them
    // shows. Not while a thumper stands: it is drawn over the body and asks the hole where its near lip is)
    bool solid = wormLayer.a > 0.998 && behind * fadeAll > 0.998 && uStakeP[0].y + uStakeP[1].y <= 0.001;
    // the ground round the breach (a plane through the base, its layer's slope)
    float den = dot(rd, uGN);
    float tg = dot(uB, uGN) / den;
    vec3 pg = rd * tg;
    vec3 rel = pg - uB;
    vec3 ax = faceAx();
    vec3 az = cross(ax, uGN);
    vec2 g2 = vec2(dot(rel, ax), dot(rel, az));
    float R = uR;
    // its own layer only, and not right at a crest (its edge would show the trick)
    float topPx = wl > 0 ? crestK(cr, wl) : 0.0;
    float botPx = layerBottomPx(wl, uv.x, cr);
    float onFace = behind * (1.0 - smoothstep(0.15, 0.45, abs(layerF - uWormLayer))) * smoothstep(8.0, 40.0, botPx - P.y);
    onFace *= smoothstep(6.0, 70.0, P.y - topPx);
    onFace *= step(0.0, tg) * (1.0 - smoothstep(4.0, 8.0, tg / length(uB)));
    // (and never up to the edge of the box it is computed in)
    vec2 bxyF = min(uv - uBox.xy, uBox.zw - uv) / (uBox.zw - uBox.xy);
    onFace *= smoothstep(0.0, 0.1, min(bxyF.x, bxyF.y));
    // (only where the sand is raised or slides, or the worm's shadow falls: not across the whole of its box)
    if (onFace > 0.0 && uBow.z <= 0.0) {
      vec3 rA = pg - uMound.xyz, rB2 = pg - uMound2.xyz;
      float nearM = min(dot(rA, rA), uMound2.w > 0.0 ? dot(rB2, rB2) : 1e9);
      if (nearM > 12.0 * R * R && texture(uWormAux, gl_FragCoord.xy / uRes).a < 0.004) onFace = 0.0;
    }
    if (solid) onFace = 0.0;
    if (onFace > 0.0) {
      vec3 relM = pg - uMound.xyz;
      vec2 gM = vec2(dot(relM, ax), dot(relM, az));
      float hgt = moundH(gM);
      // displacement: the photograph's sand is seen raised along the surface normal (less on the near ground, which is
      // seen so low that a full lift folds the photograph over itself into streaks; the light still takes the full height)
      // (near the foot it is lifted in full; the reduction comes in with distance from it)
      vec3 lifted = pg + uGN * hgt * (wl >= 3 ? mix(0.75, 0.4, smoothstep(1.3 * R, 3.0 * R, length(gM))) : 1.0);
      vec2 Pl = project(lifted);
      vec2 dP = P - Pl;
      // the lift fades out toward the nearer crest and toward the layer's own top line (fetching across either would
      // pull another dune's edge into this one)
      dP *= smoothstep(20.0, 110.0, botPx - P.y - max(dP.y, 0.0));
      dP *= smoothstep(40.0, 160.0, P.y - topPx - abs(dP.y));
      vec2 uvD = (P + dP) / FULL;
      float sameLayer = 1.0 - smoothstep(0.1, 0.4, abs(texture(uMap, uvD).r * 255.0 / 60.0 - layerF));
      vec3 disp = mix(col, lin(photoRaw(uvD)), sameLayer);
      float e = 0.4;
      float hx = moundH(gM + vec2(e, 0.0));
      float hz = moundH(gM + vec2(0.0, e));
      vec3 nm = normalize(uGN - ax * (hx - hgt) / e - az * (hz - hgt) / e);
      float relight = (max(dot(nm, uL), 0.0) + 0.25) / (max(dot(uGN, uL), 0.0) + 0.25);
      // the sand round the opening slides in while the head breaks through: the photograph's ripples there are drawn
      // out toward it, moving inward
      float slideK = smoothstep(0.2, 0.4, uBreach) * (1.0 - smoothstep(0.6, 0.9, uBreach)) * (1.0 - smoothstep(1.3 * R, 2.6 * R, length(gM))) * (wl >= 3 ? 1.0 : 0.5);
      if (slideK > 0.01) {
        vec2 Mc2 = project(uMound.xyz);
        vec2 dv2 = P - Mc2;
        float f1 = fract(uT * 0.6), f2 = fract(uT * 0.6 + 0.5);
        vec2 a1 = (P + dP + dv2 * 0.35 * f1) / FULL, a2 = (P + dP + dv2 * 0.35 * f2) / FULL;
        vec3 sl = mix(lin(photoRaw(a1)), lin(photoRaw(a2)), abs(f1 - 0.5) * 2.0);
        float own = 1.0 - smoothstep(0.1, 0.4, abs(texture(uMap, a1).r * 255.0 / 60.0 - layerF));
        disp = mix(disp, sl, slideK * own * sameLayer);
      }
      vec3 ground = disp * clamp(relight, 0.55, 1.45);
      // the worm's shadow, falling away from the sun across the ground, warm (the photograph's own shadow tint, hazed)
      vec2 bxyS = min(uv - uBox.xy, uBox.zw - uv) / (uBox.zw - uBox.xy);
      float shd = texture(uWormAux, gl_FragCoord.xy / uRes).a * smoothstep(0.0, 0.1, min(bxyS.x, bxyS.y));
      // (a long low shadow thins out with distance from the worm: run to the box's edge, it ended in a straight line)
      float dShd = length(g2 * vec2(1.0, 0.6));
      if (uMound2.w > 0.0 || uDive > 0.0) { vec3 re = pg - uMound2.xyz; dShd = min(dShd, length(vec2(dot(re, ax), dot(re, az)) * vec2(1.0, 0.6))); }
      shd *= 1.0 - smoothstep(2.2 * R, 5.5 * R, dShd);
      shd *= smoothstep(0.0, 0.3, (uv.x - uBox.x) / (uBox.z - uBox.x));
      // (near, where there is no haze to fill it, deeper)
      ground *= mix(vec3(1.0), mix(SHADOWTINT, vec3(1.0), mix(0.3, 0.5, uHaze)), shd * mix(0.85, 0.7, uHaze) * uBodyOn);
      col = mix(col, ground, onFace * fadeAll);
      any = true;
    }

    // ---- the hole: the sand's surface itself goes down (a dish, then a funnel), drawn as a surface in the
    // photograph's light. The ray is carried on past the plane to where it meets the sunken surface, so the far wall
    // shows and the near wall is hidden behind the near lip; the wall turned to the sun is lit and the rest lies in
    // the rim's shadow, deepening to the dark of the middle; the sand on it is the photograph's own, streaming down
    // the walls; in the dark, late, the teeth.
    for (int hi = 0; hi < 2; hi++) {
    if (solid) break;
    gHC = uHoleC[hi]; gH = uHole[hi]; gHK = uHoleK[hi];
    // (only near its hole: the rim's ragged radius and the rest are not worked out across the whole of the worm's box)
    vec3 rlF = pg - gHC;
    if (gH.x > 0.0 && (gH.y > 0.0 || gH.w > 0.0) && dot(rlF, rlF) < 9.6 * gH.x * gH.x) {
      float own = behind * (1.0 - smoothstep(0.15, 0.45, abs(layerF - uWormLayer))) * step(0.0, tg);
      vec2 bxyH = min(uv - uBox.xy, uBox.zw - uv) / (uBox.zw - uBox.xy);
      own *= smoothstep(0.0, 0.06, min(bxyH.x, bxyH.y));
      float bn = dot(uB, uGN);
      float th_ = tg;
      vec3 rl0 = pg - gHC;
      vec2 qh = vec2(dot(rl0, ax), dot(rl0, az));
      float dep = 0.0;
      // (the rim's ragged radius is read once, where the ray comes through the plane)
      float a = holeRad(qh);
      if (gH.y > 0.0 && length(qh) < a) {
        // the ray has come through the plane inside the rim: on along it, in steps, to where it meets the sunken sand
        // (the first place it is under the surface), then closed in on by halving
        float span = 2.3 * gH.x / max(sqrt(1.0 - den * den), 0.2);
        float dt_ = span / 26.0;
        float t0 = tg, t1 = tg + span;
        bool hit = false;
        for (int k = 1; k <= 26; k++) {
          float tt = tg + dt_ * float(k);
          vec3 rl = rd * tt - gHC;
          vec2 qq = vec2(dot(rl, ax), dot(rl, az));
          float under = -(dot(rd * tt, uGN) - bn) - holeDepth(qq, a);   // how far the ray is under the plane, less the sand's depth there
          if (under >= 0.0) { t1 = tt; hit = true; break; }
          t0 = tt;
        }
        if (hit) for (int k = 0; k < 6; k++) {
          float tm = 0.5 * (t0 + t1);
          vec3 rl = rd * tm - gHC;
          vec2 qq = vec2(dot(rl, ax), dot(rl, az));
          if (-(dot(rd * tm, uGN) - bn) - holeDepth(qq, a) >= 0.0) t1 = tm; else t0 = tm;
        }
        th_ = hit ? 0.5 * (t0 + t1) : tg;
        vec3 rl = rd * th_ - gHC;
        qh = vec2(dot(rl, ax), dot(rl, az));
        dep = holeDepth(qh, a);
      }
      float xr = length(qh) / a;
      // (the tremble: the sand round the thumper goes alive before anything sinks: its ripples shiver, grains dance on
      // it, fine dust starts off it; unmistakable at the window's scale)
      float trem = gH.w * (1.0 - smoothstep(1.3, 2.7, xr)) * own;
      if (trem > 0.003 && xr >= 1.0) {
        float tq = floor(uT * 22.0);
        vec2 jit = vec2(gnoise(vec3(P * 0.045, tq * 1.7)), gnoise(vec3(P * 0.045 + 31.0, tq * 1.7 + 5.0)));
        vec3 shiv = lin(photoRaw((P + jit * (7.0 + 3.0 * gFpp) * trem) / FULL));
        float danc = vnoise(vec3(P / (gFpp * 1.7), tq));
        shiv *= 1.0 + (smoothstep(0.78, 1.0, danc) * 0.5 - smoothstep(0.22, 0.0, danc) * 0.3) * trem;
        // (a shimmer that runs outward from the thumper in rings, quick)
        shiv *= 1.0 + 0.09 * sin(xr * 26.0 - uT * 30.0) * trem * (1.0 - smoothstep(1.0, 2.4, xr));
        col = mix(col, shiv, min(1.0, 1.5 * trem));
        float sk = fbm(vec3(P * 0.02 / gFpp + vec2(uT * 1.2, 0.0), uT * 0.9), 2);
        col = mix(col, VEIL * 1.08, clamp(0.16 * trem * smoothstep(-0.1, 0.5, sk), 0.0, 0.2));
        any = true;
      }
      // the ground beyond the rim is dragged in: its ripples run toward the lip and over it
      float dragK = gH.z * own * (1.0 - smoothstep(1.02, 1.75, xr)) * step(1.0, xr) * step(0.001, gH.y);
      if (dragK > 0.01) {
        float d1 = fract(uT * 0.55), d2 = fract(uT * 0.55 + 0.5);
        vec3 pa = gHC + (ax * qh.x + az * qh.y) * (1.0 + 0.22 * d1), pb = gHC + (ax * qh.x + az * qh.y) * (1.0 + 0.22 * d2);
        vec2 ua = project(pa) / FULL, ub = project(pb) / FULL;
        vec3 da = abs(texture(uMap, ua).r * 255.0 / 60.0 - uWormLayer) < 0.3 ? lin(photoRaw(ua)) : col;
        vec3 db = abs(texture(uMap, ub).r * 255.0 / 60.0 - uWormLayer) < 0.3 ? lin(photoRaw(ub)) : col;
        col = mix(col, mix(da, db, abs(d1 - 0.5) * 2.0), 0.85 * dragK);
        any = true;
      }
      float inside = (1.0 - smoothstep(1.0 - 1.5 * gFpp * tg / F / a, 1.0 + 1.5 * gFpp * tg / F / a, xr)) * own * smoothstep(0.0, 0.07, gH.y / max(gH.x, 1e-3));
      if (inside > 0.0) {
        float e = 0.03 * a;
        float dx = (holeDepth(qh + vec2(e, 0.0), a) - dep) / e, dz = (holeDepth(qh + vec2(0.0, e), a) - dep) / e;
        vec3 nh = normalize(uGN + ax * dx + az * dz);
        // the rim's shadow: the sun (in the plane, toward it) clears the rim above this point or it does not
        vec2 s2 = vec2(dot(uL, ax), dot(uL, az));
        float tanE = dot(uL, uGN) / max(length(s2), 1e-3);
        s2 = normalize(s2);
        float qs = dot(qh, s2);
        float reach = -qs + sqrt(max(qs * qs + a * a - dot(qh, qh), 0.0));
        float thh = atan(qh.x, qh.y);
        float going;
        float slump = holeSlump(thh, going);
        // (a soft, broken edge to the rim's shadow: the rim is ragged and the air is full of dust)
        float sunK = smoothstep(-0.42 * a, 0.3 * a, reach * tanE - dep + 0.12 * a * gnoise(vec3(qh / a * 3.0, uT * 0.4)));
        float deep = clamp(dep / (1.15 * a), 0.0, 1.0);
        float lightH = (max(dot(nh, uL), 0.0) * sunK * 1.15 + (0.3 - 0.24 * deep * gH.z) * (0.45 + 0.55 * sunK + 0.3 * (1.0 - gH.z))) / (max(dot(uGN, uL), 0.0) + 0.3);
        // the sand on the walls: the photograph's, from the plane above this point, drawn out down the wall and running
        // in (two phases, cross-faded)
        float f1 = fract(uT * 0.9), f2 = fract(uT * 0.9 + 0.5);
        float run = 0.55 * (0.3 + 0.7 * gH.z) * (1.0 - 0.6 * xr);
        vec3 up1 = gHC + (ax * qh.x + az * qh.y) * (1.0 + run * f1);
        vec3 up2 = gHC + (ax * qh.x + az * qh.y) * (1.0 + run * f2);
        // (only ever this dune's own sand: on a far dune the plane above runs up past its crest into the sky)
        vec2 us1 = project(up1) / FULL, us2 = project(up2) / FULL;
        vec3 here_ = lin(base);
        vec3 sa1 = abs(texture(uMap, us1).r * 255.0 / 60.0 - uWormLayer) < 0.3 ? lin(photoRaw(us1)) : here_;
        vec3 sa2 = abs(texture(uMap, us2).r * 255.0 / 60.0 - uWormLayer) < 0.3 ? lin(photoRaw(us2)) : here_;
        vec3 sand = mix(sa1, sa2, abs(f1 - 0.5) * 2.0);
        // streams and slides down the wall, lane by lane, each at its own speed: brighter runnels, darker gaps between
        float streamK = (0.35 + 0.65 * gH.z) * smoothstep(1.0, 0.8, xr);
        float lanes = 0.0;
        for (int k = 0; k < 2; k++) {
          float fk = float(k);
          float ln = (thh / (2.0 * PI) + 0.5) * (k == 0 ? 38.0 : 97.0) + 0.6 * gnoise(vec3(xr * 3.0, fk * 5.0, 1.0));
          float li = floor(ln), lf = ln - li;
          float hl = h1(li, 77.0 + fk);
          float speed = mix(1.0, 4.6, hl) * (k == 0 ? 1.0 : 1.5);
          float runN = gnoise(vec3(li * 3.7, xr * (k == 0 ? 5.0 : 9.0) + uT * speed, 2.0 + fk));
          lanes += (k == 0 ? 0.34 : 0.2) * (runN + 0.35 * (hl - 0.5)) * smoothstep(0.0, 0.3, lf) * smoothstep(1.0, 0.7, lf);
        }
        // (a sector of the rim letting go: its sand goes down the wall under it as a brighter sheet)
        float sheet_ = going * smoothstep(-0.2, 0.5, gnoise(vec3(cos(thh) * 5.0, sin(thh) * 5.0, xr * 4.0 + uT * 3.2))) * smoothstep(0.25, 0.95, xr);
        sand *= 1.0 + lanes * streamK + 0.4 * sheet_;
        vec3 hc = sand * clamp(lightH, 0.07, 1.28) * mix(1.0, 0.5, gHK.x * smoothstep(0.5, 0.9, xr));
        // the lip: sand going over the edge catches the sun where the wall under it is turned to it
        hc *= 1.0 + 0.22 * smoothstep(0.86, 0.99, xr) * sunK * gH.z;
        // the dark of the middle
        vec3 dark = DEEPEST * 0.55;
        float core = smoothstep(0.3, 0.8, deep) * gH.z;
        hc = mix(hc, dark, core * (1.0 - 0.6 * sunK));
        col = mix(col, hc, inside * fadeAll);
        // sand lifting off the pouring walls: a thin haze hanging in the hole and over its downwind lip
        float hz = fbm(vec3(P * 0.012 / gFpp * 0.5 + vec2(uT * 0.5, -uT * 0.25), uT * 0.2), 3);
        col = mix(col, VEIL * 1.05, clamp((0.1 + 0.3 * hz) * gH.z * (0.4 + 0.6 * deep) * (1.0 - 0.5 * gHK.x), 0.0, 0.3) * inside * fadeAll);
        if (hi == 0) gHoleT = mix(tg, th_, step(0.5, inside));
        floorK = min(floorK, mix(0.95, 0.5, core * inside));
        any = true;
      } else if (own > 0.0 && hi == 0) gHoleT = tg;
      // fine dust lifting off the rim as it crumbles and hanging over the hole in the backlight (in the air: read where
      // the plane is a little lower on the screen, so it stands above the far rim), most over the sectors letting go
      if (gH.y > 0.0 && gH.z > 0.02) {
        float rise = 0.42 * gH.x * F / tg;                       // full-size px
        vec3 rdU = rayDir(P + vec2(0.0, rise));
        vec3 pU = rdU * (bn / dot(rdU, uGN)) - gHC;
        vec2 qU = vec2(dot(pU, ax), dot(pU, az));
        float xU = length(qU) / max(gH.x, 1e-3);
        float goingU;
        holeSlump(atan(qU.x, qU.y), goingU);
        float ringD = exp(-sq((xU - 0.95) / 0.42)) + 0.5 * (1.0 - smoothstep(0.0, 1.0, xU));
        if (ringD > 0.03) {
          float dn = fbm(vec3(P * 0.016 / gFpp + vec2(uT * 0.7, uT * 0.5), uT * 0.25), 3);
          float dA = clamp(ringD * (0.2 + 0.5 * goingU) * smoothstep(-0.35, 0.5, dn) * gH.z, 0.0, 0.42) * behind * fadeAll * (1.0 - 0.6 * gHK.y);
          col = mix(col, mix(FARFACE * 1.1, VEIL * 1.32, 0.7), dA);
          if (dA > 0.0) any = true;
        }
      }
    }
    // the close: as the hole fills, one big soft billow of dust goes up over it and drifts off downwind (gHK.y: 0..1
    // through it), lit from behind
    if (gH.x > 0.0 && gHK.y > 0.0 && gHK.y < 1.0) {
      float kb = gHK.y;
      vec2 Cs = project(gHC);
      float aPx = gH.x * F / length(gHC);
      vec2 qb = (P - Cs - vec2(-1.8 * kb, -(0.25 + 0.55 * sqrt(kb))) * aPx) / (aPx * vec2(1.5 + 2.2 * kb, 0.6 + 0.6 * kb));
      float eb = exp(-dot(qb, qb));
      if (eb > 0.02) {
        float bnz = fbm(vec3(P * 0.0032 * vec2(1.0, 1.5) + vec2(uT * 0.3, uT * 0.2), uT * 0.15), 3);
        vec2 bxyB = min(uv - uBox.xy, uBox.zw - uv) / (uBox.zw - uBox.xy);
        float bA = clamp(smoothstep(0.03, 0.75, eb * (0.8 + 0.7 * bnz)) * (layer == 0 ? 0.45 : 0.82), 0.0, 0.82) * smoothstep(0.0, 0.1, kb) * (1.0 - smoothstep(0.45, 1.0, kb)) * behind * fadeAll * smoothstep(0.0, 0.1, min(bxyB.x, bxyB.y));
        float litB = clamp(0.5 + 1.2 * (fbm(vec3(P * 0.0032 * vec2(1.0, 1.5) + vec2(uT * 0.3 + 0.35, uT * 0.2 - 0.25), uT * 0.15), 2) - bnz), 0.0, 1.0);
        col = mix(col, mix(FARFACE * 1.0, VEIL * 1.2, litB), bA);
        if (bA > 0.0) any = true;
      }
    }

    }

    // (?farhole=1, a trial not yet shown to Jack) a hole on a far dune, seen nearly edge-on, drawn as it reads from
    // here and not as geometry: a low dark crescent, a pale lip along its far edge, dust blowing off it
    for (int fi = 0; fi < 2; fi++) {
      vec4 fh = uFarHole[fi];
      if (fh.w <= 0.003) continue;
      const float SQV = 0.26;
      vec2 q = (P - fh.xy) / fh.z;
      if (abs(q.x) > 4.0 || abs(q.y) > 2.0) continue;
      float th = atan(q.x, q.y / SQV);
      float rag = (0.5 + 0.5 * fh.w) * (1.0 + 0.08 * ring(th, 9.0, 91.0 + float(fi)) + 0.04 * ring(th, 23.0, 92.0));
      float e = length(vec2(q.x, q.y / SQV)) / rag;
      float own = behind * (1.0 - smoothstep(0.15, 0.45, abs(layerF - uWormLayer))) * fadeAll;
      float aa = 1.5 * gFpp / (fh.z * SQV);
      float in_ = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, e)) * own * smoothstep(0.0, 0.3, fh.w);
      float g = smoothstep(-0.9, 0.7, q.y / (SQV * rag));
      float run = 0.9 + 0.25 * gnoise(vec3(th * 6.0, e * 3.0 - uT * 1.5, 3.0));   // (sand running down its far wall)
      col = mix(col, mix(col * SHADOWTINT * 2.0, DEEPEST * 0.9, 0.8 * g) * run, in_ * 0.9);
      float lip = exp(-sq((e - 1.14) / 0.12)) * smoothstep(0.15, -0.5, q.y / SQV);
      col = mix(col, VEIL * 1.3, lip * 0.55 * own * fh.w);
      vec2 qp = (P - fh.xy - vec2(-1.0, -0.55) * fh.z) / (fh.z * vec2(1.7, 0.5));
      float pl = exp(-dot(qp, qp)) * smoothstep(-0.3, 0.4, fbm(vec3(P * 0.006 + vec2(uT * 0.5, 0.0), uT * 0.3), 2));
      col = mix(col, VEIL * 1.15, clamp(pl * 0.55, 0.0, 0.45) * behind * fadeAll * fh.w);
      any = true;
    }
    vec4 aux = texture(uWormAux, fT);
    if (uMatte > 0.5 && uMatte < 2.5) {
      outColor = vec4(vec3((uMatte > 1.5 ? aux.r : texture(uWormA, fT).a) * behind), 1.0);
      return;
    }
    // where the body sinks into its own ground but that ground is not what lies behind it on screen (the traced crest
    // is a little below where the worm's ground plane meets the sky, or farther sand shows there), its sinking fade
    // would show the sky or the far dune through it: there it is solid to its edge
    if (layer < wl && wormLayer.a > 0.002) {
      float hb = dot(rd * length(uB) - uB, uGN);
      float k = 1.0 - smoothstep(0.5 * uR, 0.8 * uR, hb);
      // (but not where the back goes under at its ends: made solid there, the last of it stood against the sky or the
      // dune beyond as a grey dome past the end of the back. There it keeps its own fade into the sand,
      float rtPx = uHump.y * F / length(uB);
      float dEnd = min(length(P - project(uHumpE0)), length(P - project(uHumpE1)));
      float nearEnd = min(uParts.y, 1.0) * (1.0 - smoothstep(3.0 * rtPx, 6.0 * rtPx, dEnd));
      k *= 1.0 - nearEnd;
      float ab = mix(wormLayer.a, smoothstep(0.0, 0.1, wormLayer.a), k);
      // (and above its dune's top line only what is solid of it shows: the half-sunk tail has no sand there to sink into)
      ab = mix(ab, ab * smoothstep(0.55, 0.97, ab), nearEnd * smoothstep(0.0, 6.0 + 3.0 * gFpp, topPx - P.y));
      wormLayer = vec4(wormLayer.rgb / wormLayer.a * ab, ab);
    }
    // the photograph's grain on it: granular at the pixel, not a smooth render
    if (wormLayer.a > 0.0) wormLayer.rgb *= 0.9 + 0.2 * mix(vnoiseF(vec3(P / (gFpp * 1.3), 3.0)), vnoiseF(vec3(P / (gFpp * 3.5), 5.0)), 0.4);
#ifdef DETAIL
    // plate edges, cracks and crust at the canvas's own resolution (the worm pass is at half of it on a dense screen)
    {
      vec4 det = texture(uWormDet, fT);
      float foot = length(uB) * gFpp / F;                    // metres per canvas px at the worm
      float dk = smoothstep(0.35, 0.9, wormLayer.a) * step(0.5, det.w) * smoothstep(0.5, 0.12, foot);
      if (dk > 0.0) {
        float part = det.w - 1.0, s = det.x, th = det.y, rho = det.z;
        float mm = 1.0;
        vec3 cs = vec3(cos(th), sin(th), 0.0);
        if (part < 0.6 || part > 2.4) {
          float Pp = part > 2.4 ? (uParts.y < 1.5 ? 0.3 * uR : 0.5 * uR) : PLATE * uR;
          vec3 pl = plates(part > 2.4 ? s : s + uFlowS, th, Pp);
          // the shadow line under each proud edge (where the profile drops), a pixel or two wide
          float edge = smoothstep(0.12, 0.45, fwidth(pl.y)) * (1.0 - smoothstep(0.5, 0.95, pl.y));
          float c1 = gnoise(vec3(cs.xy * 11.0, s * 0.55 + pl.z * 2.3));
          float k1 = max(0.07, 1.8 * fwidth(c1));
          float c2 = gnoise(vec3(cs.xy * 25.0, s * 1.3 + 7.0));
          float k2 = max(0.04, 1.2 * fwidth(c2));
          float crack = (1.0 - smoothstep(0.3 * k1, k1 + 0.02, abs(c1))) * smoothstep(0.2, 0.6, pl.y);
          float hair = (1.0 - smoothstep(0.3 * k2, k2 + 0.02, abs(c2))) * 0.6;
          mm *= 1.0 - 0.3 * edge - ((uParts.y > 1.5 ? 0.1 : 0.22) * crack + 0.08 * hair) * mix(1.0, 0.2, uHaze);
          // the lip just before the edge catches a little light
          mm *= 1.0 + 0.12 * smoothstep(0.75, 0.98, pl.y);
        } else if (part < 1.6) {
          // the crust round the maw: a network of fine cracks between chipped slabs
          float cn = ridged(vec3(cs.xy * 12.0, rho * 10.0 + s * 0.7));
          float kc = max(0.04, 1.5 * fwidth(cn));
          mm *= 1.0 - 0.16 * smoothstep(0.95 - kc, 1.0, cn) - 0.06 * smoothstep(0.2, 0.7, gnoise(vec3(cs.xy * 30.0, rho * 30.0)));
          mm *= 1.0 + 0.1 * smoothstep(0.3, 0.8, gnoise(vec3(cs.xy * 7.0, rho * 9.0 + 3.0)));
        }
        mm *= 0.94 + 0.12 * vnoiseF(vec3(P / gFpp, 9.0));
        wormLayer.rgb *= mix(1.0, mm, dk);
      }
    }
#endif
    float distM = length(uB);

    // dust, in metres on a plane through the base facing the camera (y up); it drifts downwind as it settles
    vec2 Pb = project(uB);
    float mpp = distM / F;
    vec2 Q = vec2(P.x - Pb.x, Pb.y - P.y) * mpp;
    vec2 Qd = Q + vec2(uDustK.z, -0.1 * uDustK.z);
    R = 7.2;                                                 // the dust keeps the size it was approved at
    vec3 hc = uM;
    vec2 Hs = project(uDustM);
    vec2 QH = vec2(Hs.x - Pb.x, Pb.y - Hs.y) * mpp;          // the head, at full height
    float H = max(QH.y, 1.0);
    float t = uT;
    float w = windMph(t) / uWind.x;
    // the soft dust (the boil at the foot, the plume off the breach, the haze round it): from the dust pass
    float boil, boilLight, plume, halo;
    {
      vec4 ds = uDustFull > 0.5 ? dustSoft(P, layerF) : texture(uWormDust, gl_FragCoord.xy / uRes) * vec4(1.25, 1.0, 1.0, 1.25);
      boil = ds.x; boilLight = ds.y; plume = ds.z; halo = ds.w;
    }
    float nearK = 1.0 - smoothstep(0.3, 0.95, uHaze);          // near: little air between us and it
    // where the head goes in in the dive: the crown of sand it throws up, up and out from the rim as the maw meets the
    // ground (two curtains: the ring's near and far sides, thickest at its ends where they are seen edge-on); it falls
    // back, and keeps fountaining lower while the body runs in
    float crown = 0.0, crownLit = 0.5;
    if (uEntry.x > 0.0 && uEntry.y > 0.0) {
      vec2 Es = project(uMound2.xyz);
      vec2 qe = Q - vec2(Es.x - Pb.x, Pb.y - Es.y) * mpp;
      float te = max(uEntry.x, 0.0);
      // a bowl of thrown sand standing on the rim and flaring outward: dense at its foot and its two sides (where
      // the wall of it is seen edge-on), thinner across its middle, its top broken into tongues that lean out
      float topH = uR * max(4.3 * (1.0 - exp(-te * 6.0)) * exp(-te * 1.15), 0.7 * smoothstep(0.3, 1.0, te)) * uEntry.y;
      float y0 = -uEntry.z * 1.2 * uR;
      float up = qe.y - y0;
      float wd = 1.25 * uR + (0.55 + 0.5 * min(te, 1.0)) * max(up, 0.0);
      float ex = abs(qe.x) / wd;
      if (ex < 1.15 && up > -0.3 * uR && up < topH * 1.7 && topH > 0.01) {
        float xs = qe.x / wd;
        float jag = clamp(0.8 + 0.7 * fbmF(vec3(xs * 4.3 + 1.7, te * 0.8, 5.0), 2) + 0.2 * ex * ex, 0.45, 1.3);
        float hn = up / (topH * jag);
        float st = 0.5 + 0.5 * fbmF(vec3(xs * 3.1, (up - 9.0 * te * (1.0 - 0.55 * te)) * 0.07, te * 0.5), 3);
        float fine = 0.5 + 0.5 * gnoiseF(vec3(xs * 9.0, (up - 12.0 * te) * 0.16, te));
        float tong = 0.8 * st + 0.2 * fine;
        float body = clamp(0.72 + 0.28 * smoothstep(0.4, 0.95, ex) + (1.0 - smoothstep(0.0, 0.4, hn)), 0.0, 1.0);
        crown = smoothstep(-0.12, 0.05, up / uR) * (1.0 - smoothstep(0.35, 1.0, hn + 1.5 * (0.5 - tong))) * body * smoothstep(1.15, 0.95, ex) * smoothstep(0.0, 0.06, te);
        // (as the sand heals the crown sinks away; it thins out as it gets low. Left at full strength it was squeezed
        // into a dark straight line along the crater's near edge for its last half second. Through the dive it is
        // never this low, so nothing of the dive changes)
        crown *= smoothstep(0.1 * uR, 0.33 * uR, topH);
        crownLit = clamp(0.25 + 0.45 * max(hn, 0.0) + 0.5 * (tong - 0.5) + 0.2 * xs, 0.0, 1.0);
      }
    }
    // sand streaming off the crown of the head, downwind and sinking, with the veil's own streaks and grain
    {
      vec2 Hl = project(hc);
      vec2 qt = Q - vec2(Hl.x - Pb.x, Pb.y - Hl.y) * mpp - vec2(0.0, 0.75 * uR);
      float along = 0.6 * uR - qt.x;
      float yc = -max(along, 0.0) * 0.14;
      float spread = 0.34 * uR + max(along, 0.0) * 0.13;
      float envt = smoothstep(0.0, 0.9 * uR, along) * exp(-max(along, 0.0) / (2.8 * uR)) * exp(-pow((qt.y - yc) / spread, 2.0));
      // (nothing of it is worked out while it is not there: before the head is up, and once it has gone over in the dive)
      float strK = smoothstep(0.6, 1.0, uBreach) * uParts.x * (1.0 - smoothstep(0.3, 0.7, uDive));
      if (envt > 0.01 && strK > 0.0) plume = max(plume, envt * veilPattern(P, vec2(-0.985, -0.17), t, 260.0 * w, 41.0) * 2.2 * strK);
    }
    // the wake of a ride: the dust it has raised hangs where its tail went, rising, spreading and drifting downwind
    float wake = 0.0;
    if (uWakeN > 1) {
      float bestW = 0.0, bw = 1.0;
      for (int i = 0; i < 7; i++) {
        if (i + 1 >= uWakeN) break;
        vec4 A = uWake[i], B2 = uWake[i + 1];
        vec2 ab = B2.xy - A.xy;
        float h = clamp(dot(Q - A.xy, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
        float wd = mix(A.z, B2.z, h);
        vec2 dq2 = (Q - A.xy - ab * h) / vec2(wd * 1.8, wd * 1.15);
        float e = exp(-dot(dq2, dq2)) * mix(A.w, B2.w, h);
        if (e > bestW) { bestW = e; bw = wd; }
      }
      if (bestW > 0.01) {
        float wn = fbmF(vec3((Q.x + t * 2.6 * w) * 0.11, (Q.y - t * 0.5) * 0.2, t * 0.07 + 5.0), 3);
        float wst = veilPattern(P, vec2(-0.985, -0.17), t, 170.0 * w, 23.0);
        wake = bestW * smoothstep(-0.45, 0.5, wn) * mix(0.75, 1.15, wst);
      }
    }
    // sand pouring from the lips and off the back: sample the lip ring and the upper body
    float sheet = 0.0;
    {
      // (the lips' places on screen and how much each pours are worked out once a frame, in the mount)
      // (nothing pours above the highest lip or wide of them all)
      bool nearLips = Q.y < uLipBox.z + 0.3 * R && Q.x > uLipBox.x - 2.5 * R && Q.x < uLipBox.y + 2.5 * R;
      for (int i = 0; i < 29; i++) {
        if (!nearLips) break;
        vec4 L4 = uLips[i];
        float lip = L4.z, fall = L4.w * H;
        if (lip <= 0.0) continue;
        vec2 ql = L4.xy;
        float below = ql.y - Q.y;
        if (below < -0.3 * R) continue;
        float drift = below * 0.12 * w;
        float dx = Q.x - (ql.x - drift);
        float wdt = (i < 24 ? 0.55 : 0.4) * R;
        float col_ = exp(-pow(dx / wdt, 2.0));
        float fade = smoothstep(-0.3 * R, 0.3 * R, below) * exp(-max(below, 0.0) / fall);
        sheet = max(sheet, col_ * fade * lip);
      }
    }
    float sheetA = 0.0;
    if (sheet > 0.003) {                                     // (thinner than a third of a level of the frame: not worked out)
      float fallV = 11.0;
      float yy = Q.y + t * fallV;
      float xs = Q.x + (QH.y - Q.y) * 0.12 * w;
      float st = fbmF(vec3(xs * 1.3, yy * 0.07, t * 0.25), 3);
      float clump = smoothstep(-0.35, 0.45, fbmF(vec3(xs * 0.35, yy * 0.09, t * 0.1 + 4.0), 3));
      float threads = smoothstep(0.0, 0.45, st);
      sheetA = sheet * clump * (0.35 + 0.65 * threads);
    }
    float cling = aux.b;
    // the dust's colour: the far face's veil, glowing on the sun side, duller in the worm's shadow
    float sunSide = smoothstep(-2.0 * R, 2.0 * R, Q.x - QH.x * 0.5);
    vec3 dustCol = mix(FARFACE * 1.05, VEIL * 1.25, 0.35 + 0.5 * sunSide);
    vec3 boilCol = mix(FARFACE * 0.95, VEIL * 1.35, boilLight * (0.55 + 0.45 * sunSide));
    vec3 sheetCol = mix(VEIL, LITSAND, 0.35) * (1.05 + 0.25 * sunSide);
    float grainD = boil + 0.4 * halo + plume + sheetA + crown + wake + cling > 0.004 ? vnoiseF(vec3(P / (gFpp * 1.2), floor(t * 24.0))) : 0.5;
    vec2 bxy = min(uv - uBox.xy, uBox.zw - uv) / (uBox.zw - uBox.xy);
    // (downwind, to the left, the dust thins out over a third of the box: a short ramp there stood as the straight
    // edge of a slab of haze)
    float boxFade = smoothstep(0.0, 0.12, min(bxy.x, bxy.y)) * smoothstep(0.0, 0.34, (uv.x - uBox.x) / (uBox.z - uBox.x));
    // the maw, painted here at full resolution on the plane of its opening
    float inMaw = 0.0;
    float mawCov = !inCore ? 0.0 : 0.28 * aux.r + 0.18 * (texture(uWormAux, fT + vec2(tx.x, tx.y)).r + texture(uWormAux, fT + vec2(-tx.x, tx.y)).r
                 + texture(uWormAux, fT + vec2(tx.x, -tx.y)).r + texture(uWormAux, fT - tx).r);
    if (mawCov > 0.002 && uBodyOn > 0.5) {
      float tp = dot(uM, uDh) / dot(rd, uDh);
      float deep;
      vec3 mc = paintMaw(rd, tp * gFpp / F, deep);
      mc = mix(mc, FARFACE * 1.05, 0.15 * 0.15);
      float mv = aux.r > 0.01 ? aux.g / aux.r : 0.25;
      mv *= mix(0.45, 0.05, deep);
      mc = mix(mc, mix(FARFACE * 1.02, dustCol, 0.5), clamp(mv, 0.0, 1.0) * uDustOn);
      wormLayer.rgb = mix(wormLayer.rgb, mc * wormLayer.a, clamp(mawCov * 1.1, 0.0, 1.0));
      inMaw = mawCov * (0.4 + 0.6 * deep);
    }
    // (the haze round the breach hangs in the air between: over a near body it is thin, or the body reads as glass)
    float haloOver = 1.0 - 0.92 * wormLayer.a * (1.0 - smoothstep(0.3, 0.95, uHaze));
    float aD = boxFade * clamp(max(max(max(max(boil * 0.9, wake * 0.85), halo * 0.4 * (1.0 - 0.9 * inMaw) * haloOver), cling), plume * 0.68 * (1.0 - min(1.0, 1.6 * inMaw)) * haloOver) * mix(0.9 - 0.3 * nearK * (1.0 - 0.85 * wormLayer.a * uRideK.w), 1.1 + 0.3 * nearK * (1.0 - 0.85 * wormLayer.a * uRideK.w), grainD), 0.0, 0.93) * uDustOn;
    // (near, the falling sand is thinner too: it pours while the head comes up and thins once it stands)
    float aS = boxFade * clamp(sheetA * mix(0.34 + 0.4 * (1.0 - smoothstep(0.75, 1.0, uBreach)), 0.8, smoothstep(0.3, 0.95, uHaze)) * (1.0 - 0.65 * inMaw) * mix(0.75, 1.25, grainD), 0.0, 0.85) * uDustOn;
    // the far crests' veil is beyond the worm: hidden by its upper body (all of it, for a worm on nearer ground)
    veilHide = wormLayer.a * behind * (wl <= 1 ? smoothstep(0.15 * H, 0.55 * H, Q.y) * 0.85 : 0.95);
    streamHide = wl >= 4 ? wormLayer.a * behind : 0.0;
    vec3 wcol = wormLayer.rgb;
    float wa = wormLayer.a;
    float vis = behind * fadeAll;
    wa *= vis;
    aD *= vis;
    aS *= vis;
    float aC = boxFade * clamp(crown * mix(0.85, 1.05, grainD), 0.0, 0.94) * uDustOn * vis;
    veilHide *= fadeAll;
    if (wa + aD + aS > 0.0) any = true;
    floorK = mix(0.95, 0.72, inMaw * wa * (1.0 - aD));
    col = col * (1.0 - wa) + wcol * vis;
    vec3 dCol = mix(dustCol, boilCol, smoothstep(0.0, 0.4, boil));
    col = mix(col, dCol, aD);
    col = mix(col, sheetCol, aS);
    // (the sand thrown up at the dive's entry: dense, in its own shade low down, catching the sun in its tongues)
    if (aC > 0.0) { col = mix(col, mix(C(126.0, 84.0, 42.0), VEIL * 1.4, crownLit * crownLit) * (0.88 + 0.24 * grainD), aC); any = true; }
  }

  // ---- the thumper, after the film's: slender. A narrow stem spiked into the sand with a small collar at its foot,
  // and a dark barrel with a rounded cap riding on the stem: it is drawn up and dropped once every 0.8 s. Matte worn
  // metal, lit from the photograph's sun side (the right), a contact shadow at its foot and its shadow cast along the
  // sand to the lower left as the figure's is; a small puff of sand at each strike. About knee-high on the figure.
  // (drawn after the worm's ground and the hole; where the hole's near lip stands in front of it, it is hidden)
  for (int i = 0; i < 2; i++) {
    vec4 sp = uStakeP[i];
    if (sp.y <= 0.001) continue;
    vec3 A = uStake[i].xyz;
    float inShade = uStake[i].w;
    vec2 a = project(A), b = project(A + vec3(0.0, sp.x, 0.0));
    float hPx = length(b - a);
    if (length(P - a) > 3.2 * hPx + 12.0) continue;
    vec2 q = vec2(P.x - a.x, a.y - P.y) / hPx;             // in its own heights: x right, y up from the sand
    float px = gFpp / hPx;                                  // a canvas pixel
    float ph = mod(max(sp.w, 0.0), 0.8) / 0.8;              // 0 just after the barrel lands .. 1 as it lands again
    float started = step(0.0, sp.w);
    float up = started * 0.2 * (ph < 0.84 ? smoothstep(0.1, 0.84, ph) : 1.0 - sq((ph - 0.84) / 0.16));
    #define RB(p_, c, hs, r) (length(max(abs((p_) - (c)) - (hs) + (r), 0.0)) - (r))
    // the silhouette at a point (stem, collar, barrel with its rounded cap, a band round the barrel's foot)
    #define THUMP(p_) min(min(RB(p_, vec2(0.0, 0.3 + 0.5 * up), vec2(0.032, 0.3 + 0.5 * up), 0.01), RB(p_, vec2(0.0, 0.035), vec2(0.085, 0.035), 0.02)), min(RB(p_, vec2(0.0, 0.66 + up), vec2(0.1, 0.34), 0.085), RB(p_, vec2(0.0, 0.36 + up), vec2(0.115, 0.035), 0.015)))
    float d = THUMP(q);
    float hid = hiddenBy(int(sp.z + 0.5), P, uv.x, cr, soft);
    // (behind the hole's near lip once it has gone down into it)
    float lipHide = uHole[0].x > 0.0 && gHoleT < 1e8 ? 1.0 - smoothstep(-0.25 * uR, 0.1 * uR, gHoleT - length(A) * uHoleK[0].w) : 0.0;
    float show = sp.y * (1.0 - hid) * (1.0 - lipHide) * fadeAll;
    float cov = 1.0 - smoothstep(-0.5 * px, 0.5 * px, d);
    // its shadow along the sand: each height of it lands that far along the shadow's way (lower left), so the shadow is
    // its own silhouette laid down; and a small dark contact at the foot. Only on its own ground, and not in the hole's dark
    float sgate = step(1.5, sp.z) * (1.0 - smoothstep(0.2, 0.5, abs(layerF - sp.z))) * (1.0 - inShade);
    vec2 sd = vec2(-1.25, -0.2);                             // where the top of a thing one height tall lands
    float ys = q.y / sd.y;
    vec2 qsil = vec2(q.x - ys * sd.x, ys);
    float dS = THUMP(qsil);
    float castS = (1.0 - smoothstep(-0.02, 0.03 + 0.05 * ys, dS)) * step(0.0, ys) * step(ys, 1.3) * (1.0 - 0.35 * ys);
    vec2 qc = q / vec2(0.2, 0.05);
    float contact = exp(-dot(qc, qc));
    col *= mix(vec3(1.0), SHADOWTINT * 0.95, clamp(max(castS * 0.82, contact * 0.7), 0.0, 1.0) * show * sgate);
    // the puff at each strike: small, low, torn downwind (left)
    float puffA = 0.0;
    if (sp.w > 0.02 && inShade < 0.5) {
      vec2 qp = (q - vec2(-0.5 * ph, 0.05 + 0.16 * ph)) / vec2(0.34 + 0.9 * ph, 0.1 + 0.2 * ph);
      float nz = fbm(vec3(q * vec2(5.0, 9.0) + vec2(uT * 1.4, 0.0), uT * 0.8 + float(i) * 3.0), 3);
      puffA = clamp(exp(-dot(qp, qp)) * pow(1.0 - ph, 1.4) * (0.45 + 0.9 * nz) * 0.75, 0.0, 0.6) * step(-0.12, q.y);
    }
    col = mix(col, VEIL * 1.12, puffA * show);
    // matte worn metal: a round thing lit from the right, its left in shade; a thin highlight down the lit side, the
    // cap's top a little lighter, the stem and the band darker; sand's light thrown up onto its foot
    float bw = q.y > 0.3 + up ? 0.1 : 0.04;
    float sx = clamp(q.x / bw, -1.0, 1.0);
    float lam = clamp(0.25 + 0.75 * sx, 0.0, 1.0) * sqrt(max(1.0 - sx * sx * 0.55, 0.0));
    vec3 metal = mix(C(30.0, 26.0, 23.0), C(128.0, 110.0, 88.0), lam);
    metal += C(210.0, 190.0, 160.0) * 0.35 * exp(-sq((sx - 0.55) / 0.16));
    metal *= 0.9 + 0.2 * vnoise(vec3(q * vec2(60.0, 22.0), 4.0));                     // worn
    metal *= mix(1.0, 0.62, step(q.y, 0.31 + up) * step(0.075, q.y));                 // the stem, under the barrel
    metal *= 1.0 - 0.3 * exp(-sq((q.y - (0.36 + up)) / 0.03));                        // the band
    metal *= 1.0 + 0.25 * smoothstep(0.86 + up, 1.0 + up, q.y);                       // the cap's top
    metal += LITSAND * 0.1 * smoothstep(0.25, 0.0, q.y);
    metal *= mix(1.0, 0.3, inShade);
    col = mix(col, metal, cov * show);
    if (cov + puffA + castS + contact > 0.001) any = true;
  }

  // ---- wind: the veil off the crests and the streamers
  if (uVeilOn > 0.5) {
    vec4 v = veil(P + vec2(0.0, toyLift), uv, layerF);
    // (their ground coordinates from the float distance: the 8-bit one steps, and the steps showed as streaks)
    vec4 sm = streamers(P, uv, layerF, layer > 0 ? texture(uDist, uv).r / 0.3048 : ft);
    if (v.a + sm.a > 0.0) any = true;
    v *= 1.0 - veilHide;
    sm *= 1.0 - streamHide;
    col = col * (1.0 - v.a) + v.rgb;
    col = col * (1.0 - sm.a) + sm.rgb;
  }

  // (the swell is the ground's: the worm's body standing in front of it takes none of its light)
  { float wk = 1.0 - wormLayer.a * behind; toyLight = mix(1.0, toyLight, wk); swR = mix(1.0, swR, wk); swSlip *= wk; }
  col *= toyLight;
  // ?matte=5: the swell's light (grey 0.5 as the photograph), its slipping grains (green), its box (blue)
  if (uMatte > 4.5 && uMatte < 5.5) { outColor = vec4(swR * 0.5, swSlip, inRidge ? 0.3 : 0.0, 1.0); return; }
  // the swell's light: its sunlit flanks toward the photograph's lit sand, the others toward its shadow tone (the far
  // dunes are hazed, but it must still read there: the haze lifts the shade a little, no more)
  if (swR != 1.0 || swSlip > 0.0) {
    // (on the hazed far dunes the lit sand is paler than the near sand's: toward the veil's tone, or a lit flank does not show)
    vec3 litTone = mix(LITSAND * 1.2, VEIL * 1.14, swHaze);
    vec3 shadeMul = mix(SHADOWTINT * 1.5, SHADOWTINT * 1.75, swHaze);
    if (swR > 1.0) col = mix(col * mix(1.0, swR, 0.85), litTone, clamp((swR - 1.0) * 0.5, 0.0, 0.5));
    else col = mix(col, col * shadeMul, clamp((1.0 - swR) * 0.95, 0.0, 0.9));
    // the slipping grains: lighter where the flank is lit, darker in its shade
    col *= 1.0 + swSlip * (swR > 1.0 ? 0.22 : -0.18);
  }
  // the dust torn off the top of the swell: a wisp streaming downwind (left, rising a little, spreading), granular and
  // streaky like the photograph's veil; in the air, so it shows over its own ground and anything beyond, never in
  // front of nearer ground
  if (uMatte != 6.0 && uRidge.z > 0.002 && uRidgeDir.w > 0.01 && P.x > uRidgeBox.x && P.x < uRidgeBox.z && P.y > uRidgeBox.y && P.y < uRidgeBox.w) {
    float kl = sqrt(1.0 - uRidgeZ.z * uRidgeZ.z);
    vec2 top = uRidge.xy - vec2(0.1 * uRidge.w, kl * uRidgeDir.z * uRidge.z);
    vec2 q = (P - top) / uRidge.w;
    float along = -q.x;
    float al = max(along, 0.0);
    // (it leaves the crest and rises as it goes: mostly above the swell's top, thin, never a patch over its face)
    float yc = -0.06 - 0.12 * al;
    float wdt = 0.05 + 0.08 * al;
    float env = smoothstep(-0.2, 0.8, along) * exp(-al / 2.2) * exp(-sq((q.y - yc) / wdt));
    if (env > 0.01) {
      float pat = veilPattern(P, vec2(-0.985, -0.17), uT, 300.0, 61.0);
      float gr = vnoise(vec3(P / (gFpp * 1.3), floor(uT * 24.0)));
      float a = clamp(env * smoothstep(0.15, 0.9, pat) * mix(0.6, 1.4, gr) * 0.6 * uRidge.z * uRidgeDir.w, 0.0, 0.4);
      a *= layer == 0 ? 1.0 : smoothstep(0.82, 0.93, texture(uDist, uv).r / uRidgeZ.x);
      // (the worm's body stands in front of it)
      a *= 1.0 - wormLayer.a * behind;
      col = mix(col, VEIL * 1.16, a * fadeAll);
      if (a > 0.0) any = true;
    }
  }


  if (!any) { outColor = vec4(base, 1.0); return; }
  // nothing darker than the photograph's own deepest shadow
  col = max(col, DEEPEST * floorK);
  vec3 o = srgb(col);
  // grain matched to the frame (about 1/255 rms) where something was drawn
  float gr = (hash3(vec3(gl_FragCoord.xy, floor(uT * 24.0))) - 0.5) * (1.4 / 255.0);
  outColor = vec4(o + gr * step(0.002, length(o - base)), 1.0);
}
#endif

#ifdef DUST_PASS
void main() {
  vec2 f = gl_FragCoord.xy / uRes;
  f.y = 1.0 - f.y;
  vec2 uv = uCen + (f - 0.5) * uShown;
  gFpp = uShown.x * FULL.x / uRes.x;
  gAx = faceAx(); gAz = cross(gAx, uGN);
  oDust = vec4(0.0);
  if (uWormOn < 0.5 || uv.x < uBox.x || uv.x > uBox.z || uv.y < uBox.y || uv.y > uBox.w) return;
  oDust = dustSoft(uv * FULL, texture(uMap, uv).r * 255.0 / 60.0) * vec4(0.8, 1.0, 1.0, 0.8);
}
#endif

#ifdef WORM_PASS
void main() {
  vec2 f = gl_FragCoord.xy / uRes;
  f.y = 1.0 - f.y;
  vec2 uv = uCen + (f - 0.5) * uShown;
  gFpp = uShown.x * FULL.x / uRes.x;
  vec2 P = uv * FULL;
  gP = P;
  gAx = faceAx(); gAz = cross(gAx, uGN);
  oWorm = vec4(0.0);
  oAux = vec4(0.0);
#ifdef DETAIL
  oDet = vec4(0.0);
#endif
  if (uWormOn < 0.5 || uv.x < uBox.x || uv.x > uBox.z || uv.y < uBox.y || uv.y > uBox.w) return;
  vec3 rd = rayDir(P);
  // the worm's shadow on the face (with its mound) for the main pass
  {
    vec3 pg = rd * (dot(uB, uGN) / dot(rd, uGN));
    vec3 ax = faceAx(), az = cross(ax, uGN);
    vec3 relM = pg - uMound.xyz;
    float hgt = moundH(vec2(dot(relM, ax), dot(relM, az)));
    // (only its own layer's ground takes it)
    bool own = abs(texture(uMap, uv).r * 255.0 / 60.0 - uWormLayer) < 0.5;
    oAux.a = uBodyOn > 0.5 && own ? 1.0 - wormShadow(pg + uGN * (hgt + 0.2)) : 0.0;
  }
  float tHit, minPx, tMin;
  vec4 qHit;
  marchWorm(rd, tHit, minPx, tMin, qHit);
  // coverage: a hit, or a near miss at the silhouette (shaded where the ray came closest)
  float cov = tHit > 0.0 ? 1.0 : 1.0 - smoothstep(0.3, 0.9 + 2.2 / gFpp, minPx);
  float tS = tHit > 0.0 ? tHit : tMin;
  if (uMatte > 0.5 && uMatte < 2.5) {
    oWorm = vec4(0.0, 0.0, 0.0, cov * step(0.0, tS));
    oAux.r = step(1.5, qHit.w) * step(qHit.w, 2.5) * step(0.0, tHit);
    return;
  }
  if (tHit < 0.0 && cov > 0.0) { vec4 qq; sdWorm(rd * tS, qq, true); qHit = qq; }
  float distM = length(uB);
  float haze = 0.15;
  vec3 hazeCol = FARFACE * 1.05;
  float wormLit = 0.0, mawDeep = 0.0;
  vec4 wormLayer = vec4(0.0);
  if (cov > 0.0 && tS > 0.0 && uBodyOn > 0.5) {
    vec4 sw = shadeWorm(rd * tS, rd, qHit, tS, wormLit, mawDeep);
    vec3 wc = mix(sw.rgb, hazeCol, ((qHit.w > 1.5 && qHit.w < 2.5) ? haze * 0.15 : haze) * uHaze);
    float edge = sw.a * cov;
    wormLayer = vec4(wc * edge, edge);
  }
  // the dust's frame: metres on a plane through the base facing the camera (y up)
  vec2 Pb = project(uB);
  float mpp = distM / F;
  vec2 Q = vec2(P.x - Pb.x, Pb.y - P.y) * mpp;
  float R = 7.2;                                           // the dust keeps the size it was approved at
  vec2 Hs = project(uDustM);
  vec2 QH = vec2(Hs.x - Pb.x, Pb.y - Hs.y) * mpp;
  float H = max(QH.y, 1.0);
  float t = uT;
  float w = windMph(t) / uWind.x;
  float sunSide = smoothstep(-2.0 * R, 2.0 * R, Q.x - QH.x * 0.5);
  vec3 dustCol = mix(FARFACE * 1.05, VEIL * 1.25, 0.35 + 0.5 * sunSide);
    // the veil over the body: about two thirds hidden; clearer high up and on the sunlit edge
  float bodyVeil = 0.0;
  if (wormLayer.a > 0.0) {
    float nv = fbmF(vec3(Q.x * 0.07 - t * 0.3 * w, (Q.y - t * 0.6) * 0.05, t * 0.05 + 2.0), 4);
    float headness = smoothstep(0.45 * H, 1.0 * H, Q.y);
    float low = 1.0 - smoothstep(0.05 * H, 0.45 * H, Q.y);
    // the same streaky, granular texture as the photograph's own veil on the far face
    // (far off; near, the veil's diagonal streaks over the body read as the ripples behind it showing through, so
    // there the dust is billows only)
    float streaky = uHaze > 0.15 ? mix(0.6, veilPattern(P, vec2(-0.72, 0.69), t, 210.0 * w, 31.0), smoothstep(0.15, 0.6, uHaze)) : 0.6;
    bodyVeil = clamp((0.28 + 0.4 * nv - 0.3 * headness + 0.7 * low - 0.5 * wormLit) * mix(0.35, 1.55, streaky), 0.08, 0.92);
    // (near, there is little air in front of it: only the dust low down; the body itself stays solid)
    bodyVeil *= mix(0.03 + 0.22 * low, 0.5 + 0.35 * low, smoothstep(0.3, 0.95, uHaze));
    // the maw keeps its dark: dust drifts across it but does not fill it
    // (continuous across the lip, so the opening does not stand out as a cut-out)
    if (qHit.w > 0.5 && qHit.w < 2.5) bodyVeil *= qHit.w > 1.5 ? mix(0.4, 0.08, mawDeep) : 0.5;
    // the back: veiled more than the head, but its rings must still show through (thickest toward the sand)
    if (qHit.w > 2.5 && uParts.y > 1.5) bodyVeil = clamp((0.2 + 0.22 * nv - 0.3 * wormLit + 0.3 * low) * mix(0.5, 1.4, streaky), 0.08, 0.6) * mix(0.25 + 0.4 * low, 1.0, smoothstep(0.3, 0.95, uHaze));
    else if (qHit.w > 2.5) bodyVeil = clamp((0.34 + 0.25 * nv - 0.4 * wormLit) * mix(0.5, 1.4, streaky), 0.15, 0.7) * mix(0.3 + 0.4 * low, 1.0, smoothstep(0.3, 0.95, uHaze));
  }
  // dust clinging round the body, thickest low down
  float cling = 0.0;
  if (uBodyOn > 0.5 && tHit < 0.0 && minPx < 1e8) {
    float dM = minPx * distM * gFpp / F;
    float low2 = 1.0 - smoothstep(0.2 * H, 0.9 * H, Q.y);
    cling = exp(-dM / (0.35 * R + 0.5 * R * low2)) * (0.3 + 0.35 * low2) * (0.6 + 0.6 * fbmF(vec3(Q * 0.12 + vec2(t * 0.3 * w, -t * 0.4), t * 0.1), 3));
    // (only round what stands above the sand: not round the buried body's cut at the surface)
    cling *= smoothstep(0.05 * uR, 0.4 * uR, dot(rd * tMin - uB, uGN));
    vec3 wh = rd * tMin - uHC;
    float wx = dot(wh, uHx);
    cling *= uParts.y > 1.5 ? 0.55 : mix(0.4, 1.0, smoothstep(uHump.x + 1.5 * uHump.y, uHump.x + 3.0 * uHump.y, length(wh - uHx * wx * (1.0 - 1.0 / uHump.z))));
    // (fading out before the edge of the bounding spheres, which would otherwise show as a faint circle)
    cling *= smoothstep(0.0, 0.6 * uR, max(uBound.w - length(cross(rd, uBound.xyz)), uBoundH.w - length(cross(rd, uBoundH.xyz))));
  }
  vec3 wcol = mix(wormLayer.rgb, mix(FARFACE * 1.02, dustCol, 0.5) * wormLayer.a, bodyVeil * uDustOn);
  // the maw: where it is, and the veil over it (the main pass paints it)
  float isMaw = wormLayer.a > 0.0 && qHit.w > 1.5 && qHit.w < 2.5 ? 1.0 : 0.0;
  oWorm = vec4(sqrt(max(wcol, 0.0)), wormLayer.a);
  oAux.rgb = vec3(isMaw, isMaw * bodyVeil, clamp(cling * uDustK.x, 0.0, 1.0));
#ifdef DETAIL
  if (tHit > 0.0 && wormLayer.a > 0.0) oDet = vec4(qHit.x, qHit.y, qHit.z, qHit.w + 1.0);
#endif
}
#endif
`;
