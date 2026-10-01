// GLSL for the water passage (WebGL2, GLSL ES 3.00). Metal-safe: every smoothstep has edge0 < edge1,
// no sqrt/pow/log of a possibly negative or zero value, no isnan; the composite clamps its output.

export const VS = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// One draw at mount: four channels of tileable gradient noise, each at its own period, so the shaders
// read noise as texture taps instead of computing it.
export const BAKE_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
vec2 hash2(vec2 p, float s){
  p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7);
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float gnoise(vec2 p, float period, float s){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 i00 = mod(i, period), i10 = mod(i + vec2(1.0, 0.0), period), i01 = mod(i + vec2(0.0, 1.0), period), i11 = mod(i + vec2(1.0, 1.0), period);
  float a = dot(hash2(i00, s), f);
  float b = dot(hash2(i10, s), f - vec2(1.0, 0.0));
  float c = dot(hash2(i01, s), f - vec2(0.0, 1.0));
  float d = dot(hash2(i11, s), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float period, float s, int oct){
  float v = 0.0, a = 0.5, tot = 0.0;
  for (int k = 0; k < 6; k++){
    if (k >= oct) break;
    v += a * gnoise(uv * period, period, s + float(k) * 13.1);
    tot += a; a *= 0.5; period *= 2.0;
  }
  return v / tot;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float r = fbm(uv, 4.0, 1.0, 5) * 1.1 + 0.5;    // large, smooth
  float g = fbm(uv, 16.0, 5.0, 3) * 1.1 + 0.5;   // middle
  float b = gnoise(uv * 48.0, 48.0, 9.0) * 1.2 + 0.5;  // fine, single octave (ripple, grain)
  float a = fbm(uv, 8.0, 17.0, 4) * 1.1 + 0.5;   // between
  o = clamp(vec4(r, g, b, a), 0.0, 1.0);
}`;

// Shared by the simulation and the composite: the bathymetry, the swell, the currents.
const COMMON = `
uniform sampler2D uBathy;   // r: depth (m, negative on land)  g: rock (signed)  b: crest travel time (s)  a: stream function (px^2/s)
uniform sampler2D uNoise;   // baked tileable noise
uniform vec4 uDom;          // world rectangle of the sim and bathymetry: x0, y0, width, height (CSS px)
uniform float uVH;          // viewport height (CSS px), the unit the drawing is scaled by
uniform float uTime;        // the water's own clock (s)
uniform float uPeriod;      // swell period (s), from the record
uniform float uH0;          // swell height (m), from the record
uniform float uCDeep;       // crest speed in deep water (CSS px/s), drawn

const float TAU = 6.28318530718;

vec2 domUV(vec2 p){ return (p - uDom.xy) / uDom.zw; }
vec4 N(vec2 uv){ return texture(uNoise, uv); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash1(float n){
  uint x = uint(int(n) + 65536);
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return float(x) / 4294967295.0;
}

// the height of crest number n where it crosses x: crests differ, and vary along their length
float crestAmp(float n, float x){
  float h1 = hash1(n);
  float grp = 0.86 + 0.18 * sin(n * 1.0472 + 0.7);       // a loose grouping, six crests to a cycle
  float lat = N(vec2(x / (4.0 * uVH) + n * 0.173, n * 0.391 + 0.11)).r - 0.5;
  float lat2 = N(vec2(x / (2.2 * uVH) + n * 0.311, n * 0.217 + 0.53)).a - 0.5;
  return max(0.15, (0.66 + 0.5 * h1) * grp * (1.0 + 0.75 * lat + 0.35 * lat2));
}

struct Wave {
  float h;      // depth (m)
  float rock;   // signed rock field
  float f;      // fraction of the period since the last crest passed (0 at the crest)
  float n;      // that crest's number
  float H;      // local wave height (m)
  float eta;    // surface elevation (m)
  float deta;   // d eta / d f
  float steep;  // 0..1 shoaling steepness, before it breaks
  float brk;    // 0..1 broken (white water)
  float cpx;    // local crest speed, CSS px/s
};

float profile(float f, float k, float s){
  float fp = f - s * (1.0 - cos(TAU * f)) / TAU;     // compress the front face (f near 1)
  return exp(k * (cos(TAU * fp) - 1.0));
}

Wave waveAt(vec2 p){
  Wave w;
  vec4 B = texture(uBathy, domUV(p));
  w.h = B.r; w.rock = B.g;
  // crest lines are not ruled: a slow wobble of phase along and across them
  float wob = (N(p / (2.1 * uVH) + vec2(0.31, 0.17)).r - 0.5) * 0.16
            + (N(rot(0.6) * p / (2.4 * uVH) + vec2(0.71, 0.29)).a - 0.5) * 0.06;
  float tt = (uTime - B.b) / uPeriod + wob;
  w.n = floor(tt); w.f = tt - w.n;
  float a0 = crestAmp(w.n, p.x), a1 = crestAmp(w.n + 1.0, p.x);
  float a = mix(a0, a1, smoothstep(0.3, 0.7, w.f));
  float hh = max(w.h, 0.06);
  float cr = sqrt(tanh(hh / 6.0) / 0.9866);
  w.cpx = uCDeep * max(cr, 0.12);
  float Hs = uH0 * a * inversesqrt(max(cr, 0.18));          // Green's law: H ~ h^-1/4
  float gam = Hs / hh;
  // where a crest gives way varies along it, and from crest to crest
  float bn = N(rot(0.3) * p / (2.4 * uVH) + vec2(w.n * 0.137, w.n * 0.071)).g - 0.5;
  w.brk = smoothstep(0.6, 0.95, gam + bn * 0.45);
  w.steep = smoothstep(0.22, 0.7, gam + bn * 0.25);
  w.H = min(Hs, 0.78 * hh + 0.12);
  float k = 1.2 + 6.0 * w.steep;
  float s = 0.18 + 0.62 * w.steep;
  float e0 = profile(w.f, k, s);
  float ep = profile(fract(w.f + 0.004), k, s), em = profile(fract(w.f - 0.004 + 1.0), k, s);
  float mean = inversesqrt(1.0 + TAU * k);
  w.eta = w.H * (e0 - mean) * 0.7;
  w.deta = w.H * 0.7 * (ep - em) / 0.008;
  return w;
}

// surface current (CSS px/s): the swell's own back-and-forth, the bore carrying its foam, and the
// mean circulation (rip and eddies, from the stream function) with slow drifting eddies on top
vec2 currentAt(vec2 p, Wave w){
  float hh = max(w.h, 0.25);
  float orb = clamp(w.eta / hh, -0.35, 0.9);
  float uy = w.cpx * orb * (0.55 + 0.6 * w.brk);
  // mass transport: broken water and steep swell carry their foam shoreward
  uy += 0.022 * uVH * smoothstep(0.08, 0.6, w.H / hh) * smoothstep(0.05, 0.4, w.h);
  vec2 e = vec2(uDom.z, uDom.w) / vec2(textureSize(uBathy, 0));
  float pr = texture(uBathy, domUV(p + vec2(e.x, 0.0))).a, pl = texture(uBathy, domUV(p - vec2(e.x, 0.0))).a;
  float pd = texture(uBathy, domUV(p + vec2(0.0, e.y))).a, pu = texture(uBathy, domUV(p - vec2(0.0, e.y))).a;
  vec2 v = vec2((pd - pu) / (2.0 * e.y), -(pr - pl) / (2.0 * e.x));
  // drifting eddies: curl of slowly moving noise
  float L = 0.6 * uVH, d = 0.02;
  vec2 q = p / L + vec2(uTime * 0.004, -uTime * 0.003);
  float n0 = N(q * 0.25).r, nx = N((q + vec2(d, 0.0)) * 0.25).r, ny = N((q + vec2(0.0, d)) * 0.25).r;
  vec2 ed = vec2(ny - n0, -(nx - n0)) / d;
  v += ed * (0.004 * uVH) * smoothstep(0.1, 1.5, w.h);
  // water drains off the rock platform toward deeper water once the crest has passed, and is thrown
  // forward over it as the crest arrives
  float g0 = texture(uBathy, domUV(p)).g;
  vec2 gr = vec2(texture(uBathy, domUV(p + vec2(e.x, 0.0))).g - texture(uBathy, domUV(p - vec2(e.x, 0.0))).g,
                 texture(uBathy, domUV(p + vec2(0.0, e.y))).g - texture(uBathy, domUV(p - vec2(0.0, e.y))).g);
  float gl = length(gr);
  vec2 down = gl > 1e-5 ? -gr / gl : vec2(0.0);
  float nearRock = smoothstep(-0.12, 0.0, g0) * (1.0 - smoothstep(0.1, 0.3, g0));
  float after = smoothstep(0.05, 0.2, w.f) * (1.0 - smoothstep(0.55, 0.85, w.f));
  v += down * nearRock * after * 0.016 * uVH;
  v.y += smoothstep(-0.05, 0.05, g0) * (exp(-w.f / 0.12)) * 0.015 * uVH;
  return vec2(0.0, uy) + v;
}
`;

// The foam simulation: one RGBA16F texel per two CSS px over the whole sea.
// r: dense white water   g: residual lace   ba: displacement from this texel to the material point
// its foam pattern came from (CSS px), so the pattern stretches and shears with the water.
export const SIM_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPrev;
uniform float uDt;
uniform float uInit;
out vec4 o;
${COMMON}
void main(){
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uPrev, 0));
  vec2 p = uDom.xy + uv * uDom.zw;
  Wave w = waveAt(p);
  vec2 u = currentAt(p, w);
  vec2 q = p - u * uDt;
  vec4 s = textureLod(uPrev, domUV(q), 0.0);
  if (uInit > 0.5) s = vec4(0.0);
  float R = s.r, G = s.g; vec2 D = s.ba - u * uDt;

  // breaking: the roller rides the crest and its front face; injection is patchy along the crest
  float fr = w.f;
  float roller = exp(-fr / 0.10) * 0.8 + exp(-(1.0 - fr) / 0.02);
  float pat = N(rot(0.2) * p / (3.2 * uVH) + vec2(w.n * 0.27, uTime * 0.02)).r;
  float pat2 = N(rot(-0.5) * p / (0.9 * uVH) + vec2(uTime * 0.05, w.n * 0.19)).b;
  float inj = w.brk * roller * smoothstep(0.3, 0.7, pat * 0.7 + pat2 * 0.3 + 0.08) * (0.5 + 0.8 * pat2) * 4.0;
  // spilling caps on the bigger crests further out, short and rare
  float ca = crestAmp(w.n + (fr > 0.5 ? 1.0 : 0.0), p.x);
  float capN = N(vec2(p.x / (2.2 * uVH) + w.n * 0.41, w.n * 0.29 + 0.3)).g * 0.7 + N(rot(0.1) * p / (2.5 * uVH) * vec2(1.0, 4.0)).b * 0.3;
  float thin = exp(-fr / 0.02) + exp(-(1.0 - fr) / 0.008);
  inj += (1.0 - w.brk) * thin * smoothstep(0.95, 1.25, ca * (0.45 + 1.0 * capN)) * smoothstep(3.0, 8.0, w.h) * 2.0;
  // surge over the rock: as the crest passes, water pours off the rock's edges
  vec2 e = uDom.zw / vec2(textureSize(uBathy, 0));
  float rr = texture(uBathy, domUV(p + vec2(e.x, 0.0))).g, rl = texture(uBathy, domUV(p - vec2(e.x, 0.0))).g;
  float rd = texture(uBathy, domUV(p + vec2(0.0, e.y))).g, ru = texture(uBathy, domUV(p - vec2(0.0, e.y))).g;
  float edge = clamp(length(vec2(rr - rl, rd - ru)) * 6.0, 0.0, 1.0) * (1.0 - smoothstep(0.6, 3.0, w.h));
  float pour = smoothstep(0.02, 0.12, fr) * (1.0 - smoothstep(0.2, 0.5, fr));
  inj += edge * pour * (0.4 + pat) * 4.0;
  // rock tops awash in the trough
  float awash = smoothstep(-0.05, 0.25, -(w.h + w.eta)) * smoothstep(-0.02, 0.06, w.rock);
  inj += awash * (0.3 + pat2) * 1.2;

  float wet = smoothstep(0.03, 0.35, w.h);
  inj *= wet;
  R += inj * uDt;
  // white water thins to lace: the bubbles burst, what is left drains into a network
  float conv = R * 0.22 * uDt;
  R = R * exp(-uDt / mix(1.1, 2.2, smoothstep(1.0, 4.0, w.h)));
  G += conv;
  // the lace lasts about ten seconds, less where it tears first
  float tear = N((p + D) / (1.0 * uVH)).b * 0.5 + N(rot(0.7) * (p + D) / (1.6 * uVH)).g * 0.5;
  float tl = 10.0 * (0.45 + 1.1 * tear);
  G *= exp(-uDt / tl);
  R = min(R, 1.3); G = min(G, 0.6);
  // over the sand the foam goes into the swash, which is drawn analytically
  float shore = smoothstep(0.0, 0.18, w.h);
  R *= mix(exp(-uDt / 0.25), 1.0, shore);
  G *= mix(exp(-uDt / 0.6), 1.0, shore);
  // new foam starts a new pattern; where there is no foam the pattern relaxes back
  D = mix(D, vec2(0.0), clamp(inj * uDt * 1.5, 0.0, 1.0));
  D *= 1.0 - uDt * (0.3 + 0.4 * (1.0 - smoothstep(0.0, 0.05, R + G)));
  float dl = length(D), dmax = 0.035 * uVH;
  if (dl > dmax) D *= dmax / dl;
  o = vec4(R, G, D);
}`;

export const RENDER_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSim;
uniform sampler2D uFoam;   // baked foam potentials (equalised)
uniform sampler2D uShore;  // per column: r shoreline y (CSS px), g crest arrival time there (s)
uniform vec2 uRes;         // drawing buffer (device px)
uniform float uScale;      // device px per CSS px
uniform float uPan;        // world y at the top of the screen (CSS px)
uniform float uSea;        // sea height (CSS px); at and below it the ground is flat
uniform float uIris;       // 0 closed .. 1 full bleed
uniform float uFrame;
uniform float uDebug;
uniform vec3 uGround;      // the CSS ground, linear
uniform vec3 uGroundS;     // the same, sRGB 0..1, written out exactly where the foot is flat
uniform vec3 P_deep, P_body, P_body2, P_aer, P_turq, P_turq2, P_pale, P_wet, P_dry, P_rock, P_rock2, P_kelp, P_foam, P_foamS, P_lip, P_sky, P_amber;
out vec4 o;
${COMMON}

vec2 hash22(vec2 p){
  uvec2 q = uvec2(ivec2(p) + 32768);
  q = q * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  q = uvec2(n, n * 3812015801u) ^ (q >> 13);
  q *= uvec2(2654435761u, 2246822519u);
  return vec2(q >> 8) / 16777215.0;
}

// the baked foam potentials at material point m: two orientations and scales, chosen between by a slow
// field, so the 1024 texel tile never shows as a repeat
vec4 foamPot(vec2 m){
  vec2 a = rot(0.31) * m / (0.46 * uVH);
  vec2 b = rot(-1.13) * m / (0.61 * uVH) + 0.41;
  float sel = smoothstep(0.4, 0.6, N(rot(0.2) * m / (4.0 * uVH) + 0.2).r);
  return mix(texture(uFoam, a), texture(uFoam, b), sel);
}

// fine ripple height on the surface, carried by the wind (7 mph from 190 deg: down the screen, a little right)
float ripple(vec2 p, float t){
  vec2 wd = normalize(vec2(0.45, 1.0));
  vec2 a = rot(0.42) * (p - wd * t * 2.2) * vec2(1.0, 2.2);
  vec2 b = rot(-0.2) * (p - wd * t * 1.4) * vec2(1.0, 1.7);
  return N(a / (0.35 * uVH)).b * 0.55 + N(b / (0.6 * uVH) + 0.31).b * 0.45;
}

vec3 toSRGB(vec3 c){
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float octagon(vec2 q, float a){
  q = abs(q);
  return max(max(q.x, q.y), (q.x + q.y) * 0.70710678) - a;
}

void main(){
  vec2 sc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;   // CSS px from the top left
  vec2 p = vec2(sc.x, sc.y + uPan);                                    // world (CSS px)
  float t = uTime;

  // ---------- the sea ----------
  Wave w = waveAt(p);
  vec4 sim = textureLod(uSim, domUV(p), 0.0);
  vec4 simB = textureLod(uSim, domUV(p), 3.6);
  vec2 m = p + sim.ba;                       // material point: the foam pattern moves with the water
  float h = w.h;
  float he = h + w.eta;                       // water over the bottom at this moment

  // surface normal: the swell's slope (exaggerated a little to be seen from above) and the wind ripple
  float dfdy = -1.0 / (w.cpx * uPeriod);
  float sy = w.deta * dfdy * 9.0;
  float r0 = ripple(p, t), rx = ripple(p + vec2(1.5, 0.0), t), ry = ripple(p + vec2(0.0, 1.5), t);
  float calm = 1.0 - 0.7 * clamp(simB.r + simB.g * 0.5, 0.0, 1.0);
  vec3 nrm = normalize(vec3(-(rx - r0) * 2.6 * calm, -(ry - r0) * 2.6 * calm - sy, 1.0));

  // large soft variations, sampled so the texture's tile is many times the feature (no visible repeat)
  float big = N(rot(0.3) * p / (6.0 * uVH) + vec2(0.13, 0.41)).r;               // ~1.5 screens
  float mid = N(rot(-0.7) * p / (5.0 * uVH) + vec2(0.61, 0.07)).g;              // ~0.3 screens
  float mid2 = N(rot(1.1) * p / (3.0 * uVH) + vec2(0.21, 0.77)).a;              // ~0.4 screens

  // body colour by depth over sand
  vec3 col = mix(P_body, P_deep, smoothstep(7.0, 14.0, h + (big - 0.5) * 5.0));
  col = mix(col, P_body2, 0.45 * smoothstep(0.4, 0.85, mid * 0.6 + mid2 * 0.4) * (1.0 - smoothstep(9.0, 14.0, h)));
  float hs = max(he, 0.0);
  col = mix(mix(P_turq, P_turq2, smoothstep(0.35, 0.8, big * 0.5 + mid * 0.5)), col, smoothstep(0.6, 4.5, hs + (mid - 0.5) * 1.5));
  float rkPre = smoothstep(-0.1, 0.05, w.rock);
  col = mix(mix(mix(P_pale, P_turq2, 0.35), col, smoothstep(0.02, 0.7, hs)), col, rkPre);

  // submerged rock: dark blue, deepest blue where it drops away, kelp-brown and broken up where it is
  // shallow; the outline is soft (seen through water) with detail
  float rd = (N(rot(0.5) * p / (1.4 * uVH)).g - 0.5) * 0.06 + (N(p / (0.6 * uVH)).a - 0.5) * 0.04 + (N(p / (0.5 * uVH)).b - 0.5) * 0.025;
  float rf = w.rock + rd;
  float rk = smoothstep(-0.1, 0.12, rf);
  float rtex = N(rot(0.9) * p / (0.9 * uVH) + 0.2).a * 0.6 + N(p / (0.25 * uVH)).b * 0.4;
  vec3 rockCol = mix(P_rock2, P_rock, 0.55 + 0.45 * smoothstep(0.35, 0.8, rtex));
  rockCol = mix(rockCol, P_body, 0.35 * smoothstep(1.8, 4.5, h));
  col = mix(col, rockCol, rk * 0.85);
  float kelpN = smoothstep(0.4, 0.75, N(rot(2.0) * p / (0.7 * uVH) + 0.7).g * 0.7 + N(p / (0.6 * uVH)).b * 0.3);
  float shallowRock = rk * (1.0 - smoothstep(0.1, 1.2, max(he, 0.0)));
  col = mix(col, P_kelp * (0.9 + 0.5 * kelpN), shallowRock * (0.15 + 0.35 * kelpN));

  // the swell, seen from above: the front face lighter and greener (thin water lit through), the back
  // and the trough darker; a steepening front turns translucent before it breaks
  float front = smoothstep(0.62, 0.93, w.f) * (1.0 - smoothstep(0.955, 1.0, w.f));
  float back = smoothstep(0.0, 0.12, w.f) * (1.0 - smoothstep(0.25, 0.55, w.f));
  float trough = smoothstep(0.2, 0.45, w.f) * (1.0 - smoothstep(0.55, 0.8, w.f));
  float hgt = clamp(w.H / 1.8, 0.0, 1.4);
  float deepK = smoothstep(2.0, 6.0, h) * (1.0 - rk * 0.6);
  col = mix(col, P_lip, clamp(front * (0.16 * hgt * deepK + 0.45 * w.steep * (1.0 - w.brk)), 0.0, 0.6) * (1.0 - rk * 0.6));
  col *= 1.0 - (0.10 * trough + 0.06 * back) * hgt * deepK;

  // bubbles under and around the foam lighten the water to a milky blue
  float bub = clamp(simB.r * 0.8 + simB.g * 0.5, 0.0, 1.0);
  col = mix(col, P_aer, smoothstep(0.05, 0.8, bub) * 0.3 * (1.0 - 0.7 * rk));

  // diffuse sky in the surface, a faint sheen that carries the ripple; no sun glitter
  vec3 rdir = reflect(vec3(0.0, 0.0, -1.0), nrm);
  float sky = 0.55 + 0.9 * clamp(1.0 - rdir.z, 0.0, 1.0) + 0.35 * clamp(dot(rdir.xy, vec2(0.85, 0.3)), -1.0, 1.0);
  float fres = 0.02 + 0.98 * pow(clamp(1.0 - nrm.z, 0.0, 1.0), 5.0);
  col += P_sky * sky * fres * 1.1;

  // foam. The sim gives how much white water (r) and residual lace (g) there is; the baked potentials
  // give its shape: foam where the potential stands above 1 - coverage, so as the amount falls the
  // filaments thin and break by themselves. Lit softly from the right, with a little self-shadow.
  vec3 Ldir = normalize(vec3(0.8, 0.15, 0.6));
  vec2 lo = Ldir.xy * 0.004 * uVH;
  vec4 P = foamPot(m);
  vec4 PL = foamPot(m + lo);
  vec4 simL = textureLod(uSim, domUV(p + lo), 0.0);
  float aL = 0.34 * pow(smoothstep(0.07, 0.55, sim.g), 0.9);
  float wL = max(fwidth(P.r) * 1.2, 0.025);
  float cL = 1.0 + wL - aL * (1.0 + 2.0 * wL);
  // the lace tears in patches: its coverage varies slowly over the water
  float tearM = smoothstep(0.25, 0.75, N(rot(0.9) * m / (1.3 * uVH) + 0.33).g * 0.6 + N(m / (0.9 * uVH)).b * 0.4);
  float aL1 = aL * (0.35 + 1.0 * tearM);
  float cL1 = 1.0 + wL - aL1 * 0.85 * (1.0 + 2.0 * wL);
  float wL2 = max(fwidth(P.b) * 1.2, 0.02);
  float cL2 = 1.0 + wL2 - aL1 * 0.28 * (1.0 + 2.0 * wL2);
  float lace = max(smoothstep(cL1 - wL, cL1 + wL, P.r), smoothstep(cL2 - wL2, cL2 + wL2, P.b));
  float laceBody = smoothstep(cL1, cL1 + 0.08, P.r);          // the core of a filament is whiter
  float aD = 0.72 * (1.0 - exp(-sim.r * 1.4));
  // white water: a two-phase flow map along the local current, so its texture travels with the water
  // and renews itself instead of being stretched without end
  vec2 uf = currentAt(p, w);
  float ufl = length(uf);
  if (ufl > 0.02 * uVH) uf *= 0.02 * uVH / ufl;
  float ph = t / 1.3;
  float f1 = fract(ph), f2 = fract(ph + 0.5);
  float c1 = floor(ph), c2 = floor(ph + 0.5);
  vec2 q1 = p - uf * f1 * 1.3 + vec2(hash1(c1 * 2.0) , hash1(c1 * 2.0 + 1.0)) * 0.4 * uVH;
  vec2 q2 = p - uf * f2 * 1.3 + vec2(hash1(c2 * 2.0 + 7.0), hash1(c2 * 2.0 + 9.0)) * 0.4 * uVH;
  float wa = 1.0 - abs(2.0 * f1 - 1.0), wb = 1.0 - wa;
  vec4 Q1 = foamPot(q1), Q2 = foamPot(q2);
  vec4 Q1L = foamPot(q1 + lo), Q2L = foamPot(q2 + lo);
  float nrmK = inversesqrt(wa * wa + wb * wb);
  float potD = clamp(0.5 + ((Q1.g * 0.6 + Q1.r * 0.4) * wa + (Q2.g * 0.6 + Q2.r * 0.4) * wb - 0.5) * nrmK, 0.0, 1.0);
  float potDL = clamp(0.5 + ((Q1L.g * 0.6 + Q1L.r * 0.4) * wa + (Q2L.g * 0.6 + Q2L.r * 0.4) * wb - 0.5) * nrmK, 0.0, 1.0);
  float wD = max(fwidth(potD), 0.10);
  float cD = 1.0 + wD - aD * (1.0 + 2.0 * wD);
  float dense = smoothstep(cD - wD, cD + wD, potD);
  float coreD = smoothstep(1.0 - aD, 1.0 - aD * 0.3, potD);
  // spray speckle ahead of a breaking front
  float roll = w.brk * (exp(-w.f / 0.03) + exp(-(1.0 - w.f) / 0.012));
  float spray = smoothstep(1.0 - 0.25 * roll, 1.0 - 0.25 * roll + 0.02, P.a) * step(0.02, roll);
  // a faint veil of old lace drifts wide of where the foam was
  float wideG = textureLod(uSim, domUV(p), 5.0).g;
  float aV = 0.16 * smoothstep(0.0, 0.12, wideG) * smoothstep(0.3, 1.5, h);
  float cV = 1.0 + 0.02 - aV * 1.04;
  float veil = smoothstep(cV - 0.02, cV + 0.02, P.r) * 0.3;
  float foamA = max(max(max(dense * (0.75 + 0.25 * coreD), lace * (0.4 + 0.45 * laceBody) * (0.75 + 0.5 * N(m / (0.7 * uVH) + 0.9).a)), spray * 0.8), veil);
  float slopeL = (potD - potDL) * 1.6 * dense + (P.r - PL.r) * 0.8 * lace;
  float thick = sim.r - simL.r;
  float lit = clamp(0.6 + slopeL + thick * 1.2 + 0.3 * coreD + 0.2 * (potD - 0.5) - 0.15 * (1.0 - dense), 0.0, 1.0);
  vec3 fcol = mix(P_foamS, P_foam, lit);
  // foam casts a little shade on the water beside it, away from the light
  vec4 simS = textureLod(uSim, domUV(p - lo * 2.0), 1.0);
  col *= 1.0 - 0.25 * clamp(simS.r - sim.r * 0.5, 0.0, 1.0);
  // the body of the white water: a soft milky mass under the crisp foam
  float milk = smoothstep(0.12, 1.2, textureLod(uSim, domUV(p), 1.5).r);
  col = mix(col, mix(P_foamS, P_foam, 0.55), milk * 0.3 * (1.0 - 0.5 * rk));
  col = mix(col, fcol, foamA);

  // ---------- the beach ----------
  vec4 S = texture(uShore, vec2(p.x / uDom.z, 0.5));
  float cusp = (N(vec2(p.x / (1.1 * uVH), 0.13)).g - 0.5) * 0.02 * uVH;
  float ys = S.r + cusp;
  float s = p.y - ys;                        // CSS px up the beach (down the screen)
  float R0 = 0.13 * uVH, gp = 0.014 * uVH, gb = 0.008 * uVH;
  float tt = (t - S.g) / uPeriod;
  float nc = floor(tt);
  float film = 0.0, wetness = 0.0, edgeFoam = 0.0, mark = 0.0, sheen = 0.0, sheetE = 0.0, upFoam = 0.0;
  for (int i = 0; i < 4; i++){
    float k = nc - float(i);
    float tau = t - (S.g + k * uPeriod);
    float lat = N(vec2(p.x / (5.0 * uVH) + k * 0.23, k * 0.37 + 0.71)).r - 0.5;
    float lat2 = N(vec2(p.x / (2.2 * uVH) + k * 0.41, k * 0.13 + 0.29)).a - 0.5;
    float R = R0 * clamp(crestAmp(k, p.x) * (1.0 + 0.9 * lat + 0.4 * lat2), 0.2, 2.2);
    float tup = sqrt(2.0 * R / gp);
    float v0 = gp * tup;
    float e;
    if (tau < tup) e = v0 * tau - 0.5 * gp * tau * tau;
    else { float tb = tau - tup; e = max(R - 0.5 * gb * tb * tb, -0.05 * uVH); }
    float cv = smoothstep(-1.0, 1.0, e - s);
    float age = exp(-max(tau - tup, 0.0) / 3.0);
    float thick = clamp((e - s) / (0.5 * R + 4.0), 0.0, 1.0) * age * smoothstep(0.0, 1.2, tau);
    if (cv * thick > film){ film = cv * thick; sheetE = e; }
    upFoam = max(upFoam, cv * smoothstep(0.0, 0.6, tau) * exp(-tau / 2.2) * (1.0 - 0.6 * smoothstep(0.0, 0.7 * R, e - s)));
    // foam on the leading edge as it runs up, left stranded where it stalls
    float fe = exp(-max(e - s, 0.0) / (0.005 * uVH)) * cv * (1.0 - smoothstep(tup * 0.85, tup * 1.15, tau));
    float fs = exp(-abs(s - R) / (0.0035 * uVH)) * smoothstep(tup * 0.8, tup * 1.0, tau) * exp(-max(tau - tup, 0.0) / 2.0);
    edgeFoam = max(edgeFoam, max(fe, fs));
    // drying: wet from when the sheet drew back past this point
    if (s > 0.0 && s < R){
      float treach = (v0 - sqrt(max(v0 * v0 - 2.0 * gp * s, 0.0))) / gp;
      float tdry = tup + sqrt(2.0 * max(R - s, 0.0) / gb);
      float reached = smoothstep(treach - 0.15, treach + 0.15, tau);
      float wt = tau < tdry ? 1.0 : exp(-(tau - tdry) / 6.0);
      wetness = max(wetness, wt * reached);
      sheen = max(sheen, reached * (1.0 - cv) * step(tdry, tau) * exp(-max(tau - tdry, 0.0) / 1.5));
    }
    // the high-water line of each sheet stays darker a while
    mark = max(mark, exp(-abs(s - R) / (0.002 * uVH)) * smoothstep(tup * 0.9, tup * 1.1, tau) * exp(-max(tau - tup, 0.0) / 7.0));
  }
  // the lowest part of the beach never dries in the time between sheets
  wetness = max(wetness, 0.85 * (1.0 - smoothstep(0.0, 0.035 * uVH, s)));

  // sand: dry with faint ripples across the wind, wet darker and smooth
  vec2 rp = rot(0.47) * p;
  float rw = N(p / (2.0 * uVH)).g - 0.5;
  float rip = sin((rp.y + rw * 0.08 * uVH) / (0.0085 * uVH) * TAU) * 0.5 + 0.5;
  rip = mix(rip, N(p / (0.3 * uVH)).b, 0.35);
  float grain = N(p / (0.25 * uVH) + 0.21).b - 0.5;
  vec3 dry = uGround * (1.0 + (rip - 0.5) * 0.035 + grain * 0.02);
  vec3 wetS = P_wet * (0.94 + 0.10 * N(p / (1.2 * uVH)).a);
  vec3 sand = mix(dry, wetS, smoothstep(0.0, 1.0, wetness));
  sand *= 1.0 - 0.12 * mark;
  sand = mix(sand, sand * 0.8 + P_sky * 0.25, sheen * 0.45);
  // the thin sheet over it: clear water over wet sand, paler and bluer where it is deeper, streaked with
  // what is left of the foam
  // thin clear water over the sand: the sand shows through, a little darker and cooler, turning
  // turquoise only where the sheet is deep; a soft sheen of sky on it
  vec3 sheetCol = wetS * vec3(0.84, 0.92, 0.96);
  sheetCol = mix(sheetCol, P_turq2, smoothstep(0.45, 1.0, film) * 0.55);
  sheetCol += P_sky * (0.05 + 0.08 * film);
  vec3 beach = mix(sand, sheetCol, smoothstep(0.0, 0.06, film));
  // the uprush carries white water up the sand, thinning to lace as it slows
  vec2 sm = vec2(p.x, s - sheetE * 0.85);
  vec4 PS = foamPot(sm + vec2(0.0, 0.37 * uVH));
  float aS = 0.7 * upFoam;
  float cS = 1.04 - aS * 1.08;
  float sf = max(smoothstep(cS - 0.04, cS + 0.04, PS.g * 0.5 + PS.r * 0.5), smoothstep(1.02 - aS * 0.6, 1.06 - aS * 0.6, PS.r) * 0.8);
  beach = mix(beach, mix(P_foamS, P_foam, 0.4 + 0.6 * PS.g), sf * 0.9);
  float ef = edgeFoam * (0.5 + 0.7 * N(vec2(p.x / (0.25 * uVH), s / (0.12 * uVH))).b);
  beach = mix(beach, P_foam, clamp(ef, 0.0, 1.0) * 0.9);

  // sea into beach at the shoreline
  float land = smoothstep(-0.02 * uVH, 0.004 * uVH, s);
  col = mix(col, beach, land);

  // the foot of the sea is the coast's flat ground, exactly
  float foot = smoothstep(uSea - 0.42 * uVH, uSea - 0.05 * uVH, p.y);
  col = mix(col, uGround, foot);

  // ---------- the iris ----------
  vec2 c = sc - vec2(uRes.x / uScale, uRes.y / uScale) * 0.5;
  vec2 hv = vec2(uRes.x / uScale, uRes.y / uScale) * 0.5;
  float aFull = max(max(hv.x, hv.y), (hv.x + hv.y) * 0.70710678) + 0.06 * uVH;
  float ir = clamp(uIris, 0.0, 1.0);
  float a = aFull * ir;
  float twist = 0.22 * (1.0 - ir);
  float d = octagon(rot(twist) * c, a);
  float soft = 2.0 + 0.010 * uVH + 0.012 * a;
  float ap = 1.0 - smoothstep(-soft, soft, d);
  float rim = 1.0 - 0.45 * (1.0 - smoothstep(-soft * 6.0, -soft * 0.5, d)) * (1.0 - ir);  // darker just inside the rim, like a lens
  float glow = exp(-max(d, 0.0) / (0.10 * uVH)) * (1.0 - smoothstep(0.0, 0.5, ir)) * smoothstep(0.0, 0.04, ir) * 0.10;
  vec3 outC = col * rim * ap + P_amber * glow * (1.0 - ap);
  float full = step(0.9999, ir);
  outC = mix(outC, col, full);

  if (uDebug > 0.5) outC = vec3(film, wetness, edgeFoam) * step(-0.05 * uVH, s);
  vec3 srgb = toSRGB(outC);
  // dither, except where the canvas must equal the CSS ground exactly
  vec2 dh = hash22(gl_FragCoord.xy + vec2(mod(uFrame, 64.0) * 17.0, mod(uFrame, 61.0) * 29.0));
  float dz = (dh.x + dh.y - 1.0) / 255.0;
  srgb += dz * (1.0 - step(0.9999, foot));
  srgb = mix(srgb, uGroundS, step(0.9999, foot) * step(0.9999, ir));
  o = vec4(clamp(srgb, 0.0, 1.0), 1.0);
}`;

// Baked once at mount, 1024 x 1024, tileable: the foam's potential fields. Each channel is equalised on
// the CPU afterwards so that "foam where the potential is above 1 - a" covers a fraction a of the water.
//  r: residual lace (bubble-cell borders, warped, with ridged filaments)
//  g: white water grain (small bubbles and streaks over billows)
//  b: a second lace, different cells, for blending against repeats
//  a: fine spray speckle
export const FOAM_BAKE_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
vec2 hash2(vec2 p, float s){
  p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7);
  return fract(sin(p) * 43758.5453123);
}
float gnoise(vec2 p, float period, float s){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 g00 = hash2(mod(i, period), s) * 2.0 - 1.0, g10 = hash2(mod(i + vec2(1.0, 0.0), period), s) * 2.0 - 1.0;
  vec2 g01 = hash2(mod(i + vec2(0.0, 1.0), period), s) * 2.0 - 1.0, g11 = hash2(mod(i + vec2(1.0, 1.0), period), s) * 2.0 - 1.0;
  float a = dot(g00, f), b = dot(g10, f - vec2(1.0, 0.0)), c = dot(g01, f - vec2(0.0, 1.0)), d = dot(g11, f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float period, float s, int oct){
  float v = 0.0, a = 0.5, tot = 0.0;
  for (int k = 0; k < 6; k++){
    if (k >= oct) break;
    v += a * gnoise(uv * period, period, s + float(k) * 13.1);
    tot += a; a *= 0.5; period *= 2.0;
  }
  return v / tot;
}
// periodic cellular: F1, F2 (in cell units)
vec2 worley(vec2 uv, float N, float s){
  vec2 x = uv * N;
  vec2 n = floor(x), f = fract(x);
  float F1 = 8.0, F2 = 8.0;
  for (int j = -2; j <= 2; j++)
  for (int i = -2; i <= 2; i++){
    vec2 g = vec2(float(i), float(j));
    vec2 h = hash2(mod(n + g, N), s);
    vec2 r = g + h - f;
    float d = length(r);
    if (d < F1){ F2 = F1; F1 = d; } else if (d < F2){ F2 = d; }
  }
  return vec2(F1, F2);
}
float laceField(vec2 uv, float N, float s){
  vec2 w = vec2(fbm(uv, 3.0, s + 1.0, 4), fbm(uv, 3.0, s + 7.0, 4));
  vec2 w2 = vec2(fbm(uv, 9.0, s + 3.0, 3), fbm(uv, 9.0, s + 5.0, 3));
  vec2 w3 = vec2(fbm(uv, 20.0, s + 13.0, 2), fbm(uv, 20.0, s + 17.0, 2));
  vec2 q = uv + w * 0.16 + w2 * 0.045 + w3 * 0.012;
  q = fract(q);
  vec2 F = worley(q, N, s);
  float border = 1.0 - smoothstep(0.0, 0.42, F.y - F.x);          // filaments between rounded holes
  vec2 F2 = worley(fract(q + 0.37), N * 2.3, s + 11.0);
  float border2 = 1.0 - smoothstep(0.0, 0.35, F2.y - F2.x);
  float ridge = 1.0 - abs(gnoise(q * 14.0, 14.0, s + 21.0) + 0.5 * gnoise(q * 28.0, 28.0, s + 23.0));
  ridge = ridge * ridge * ridge;
  float fine = fbm(q, 48.0, s + 31.0, 3);
  float holes = smoothstep(0.15, 0.6, F.x);                        // hole centres are clear
  return border * 0.82 + border2 * 0.10 + ridge * 0.04 + fine * 0.06 + holes * 0.0;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float lace = laceField(uv, 24.0, 1.0);
  float lace2 = laceField(fract(uv + vec2(0.31, 0.57)), 9.0, 41.0);
  // white water: billows, streaks and small bubbles
  float bil = 1.0 - abs(fbm(uv, 6.0, 51.0, 5));
  vec2 Fb = worley(uv, 110.0, 61.0);
  float bubbles = smoothstep(0.0, 0.5, Fb.y - Fb.x) * 0.5 + (1.0 - smoothstep(0.0, 0.45, Fb.x)) * 0.5;
  float streak = fbm(uv, 64.0, 71.0, 3);
  float grain = bil * 0.5 + bubbles * 0.07 + streak * 0.35 + fbm(uv, 32.0, 81.0, 3) * 0.3;
  vec2 Fs = worley(uv, 180.0, 91.0);
  float spray = (1.0 - smoothstep(0.0, 0.35, Fs.x)) + fbm(uv, 96.0, 97.0, 2) * 0.4;
  o = vec4(lace, grain, lace2, spray);
}`;
