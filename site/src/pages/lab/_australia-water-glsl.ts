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

// Shared by the simulation and the composite: the bathymetry, the swell, the currents. (Also the coast's shallows,
// _coast-shallows.ts, which reads only the crests' heights from it.)
export const COMMON = `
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
// for use inside branches that differ between neighbouring pixels: implicit derivatives are undefined
// there and pick a wrong mip level per 2x2 quad (a seam two pixels wide)
vec4 NL(vec2 uv){ return textureLod(uNoise, uv, 0.0); }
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
// where crest n gives way: varies along it and from crest to crest
float crestBreak(float n, vec2 p){
  return N(rot(0.3) * p / (2.4 * uVH) + vec2(n * 0.137, n * 0.071)).g - 0.5;
}

struct Wave {
  float h;      // depth (m)
  float rock;   // signed rock field
  float f;      // fraction of the period since the last crest passed (0 at the crest)
  float n;      // that crest's number
  float H;      // local wave height (m)
  float eta;    // surface elevation (m)
  float deta;   // d eta / d f
  float detaS;  // the same for a softened profile, for shading
  float steep;  // 0..1 shoaling steepness, before it breaks
  float brk;    // 0..1 broken (white water)
  float cpx;    // local crest speed, CSS px/s
  vec2 dT;      // gradient of the crest travel time (s per CSS px)
};

float profile(float f, float k, float s){
  float fp = f - s * (1.0 - cos(TAU * f)) / TAU;     // compress the front face (f near 1)
  return exp(k * (cos(TAU * fp) - 1.0));
}

Wave waveAt(vec2 p){
  Wave w;
  vec4 B = texture(uBathy, domUV(p));
  w.h = B.r; w.rock = B.g;
  vec2 e = uDom.zw / vec2(textureSize(uBathy, 0));
  float Tx = texture(uBathy, domUV(p + vec2(e.x, 0.0))).b - texture(uBathy, domUV(p - vec2(e.x, 0.0))).b;
  float Ty = texture(uBathy, domUV(p + vec2(0.0, e.y))).b - texture(uBathy, domUV(p - vec2(0.0, e.y))).b;
  w.dT = vec2(Tx / (2.0 * e.x), Ty / (2.0 * e.y));
  // crest lines are not ruled: a slow wobble of phase along and across them
  float wob = (N(p / (2.1 * uVH) + vec2(0.31, 0.17)).r - 0.5) * 0.16
            + (N(rot(0.6) * p / (2.4 * uVH) + vec2(0.71, 0.29)).a - 0.5) * 0.06
            + (N(vec2(p.x / (0.55 * uVH), p.y / (1.5 * uVH)) + vec2(0.37, 0.11)).g - 0.5) * 0.07;
  float tt = (uTime - B.b) / uPeriod + wob;
  w.n = floor(tt); w.f = tt - w.n;
  // everything that belongs to a crest blends from the one just passed to the one coming, in the trough,
  // so nothing jumps where the crest number changes
  float bl = smoothstep(0.3, 0.7, w.f);
  float a = mix(crestAmp(w.n, p.x), crestAmp(w.n + 1.0, p.x), bl);
  float bn = mix(crestBreak(w.n, p), crestBreak(w.n + 1.0, p), bl);
  float hh = max(w.h, 0.06);
  float cr = sqrt(tanh(hh / 6.0) / 0.9866);
  w.cpx = uCDeep * max(cr, 0.12);
  float Hs = uH0 * a * inversesqrt(max(cr, 0.18));          // Green's law: H ~ h^-1/4
  float gam = Hs / hh;
  w.brk = smoothstep(0.6, 0.95, gam + bn * 0.45);
  w.steep = smoothstep(0.22, 0.7, gam + bn * 0.25);
  w.H = min(Hs, 0.78 * hh + 0.12);
  float k = 1.2 + 6.0 * w.steep;
  float s = 0.18 + 0.62 * w.steep;
  float e0 = profile(w.f, k, s);
  float ep = profile(fract(w.f + 0.015), k, s), em = profile(fract(w.f - 0.015 + 1.0), k, s);
  float mean = inversesqrt(1.0 + TAU * k);
  w.eta = w.H * (e0 - mean) * 0.7;
  w.deta = w.H * 0.7 * (ep - em) / 0.03;
  float kS = 1.2 + 2.2 * w.steep, sS = 0.18 + 0.4 * w.steep;
  w.detaS = w.H * 0.7 * (profile(fract(w.f + 0.03), kS, sS) - profile(fract(w.f - 0.03 + 1.0), kS, sS)) / 0.06;
  return w;
}

// surface current (CSS px/s): the swell's own back-and-forth, the bore carrying its foam, and the
// mean circulation (rip and eddies, from the stream function) with slow drifting eddies on top
vec2 currentAt(vec2 p, Wave w){
  float hh = max(w.h, 0.25);
  float orb = clamp(w.eta / hh, -0.35, 0.9);
  float uy = w.cpx * orb * (0.55 + 0.6 * w.brk);
  // mass transport: broken water and steep swell carry their foam shoreward
  uy += 0.02 * uVH * smoothstep(0.08, 0.6, w.H / hh) * smoothstep(0.05, 0.4, w.h);
  vec2 e = vec2(uDom.z, uDom.w) / vec2(textureSize(uBathy, 0));
  float pr = texture(uBathy, domUV(p + vec2(e.x, 0.0))).a, pl = texture(uBathy, domUV(p - vec2(e.x, 0.0))).a;
  float pd = texture(uBathy, domUV(p + vec2(0.0, e.y))).a, pu = texture(uBathy, domUV(p - vec2(0.0, e.y))).a;
  vec2 v = vec2((pd - pu) / (2.0 * e.y), -(pr - pl) / (2.0 * e.x));
  float L = 0.6 * uVH, d = 0.02;
  vec2 q = p / L + vec2(uTime * 0.004, -uTime * 0.003);
  float n0 = N(q * 0.25).r, nx = N((q + vec2(d, 0.0)) * 0.25).r, ny = N((q + vec2(0.0, d)) * 0.25).r;
  vec2 ed = vec2(ny - n0, -(nx - n0)) / d;
  v += ed * (0.011 * uVH) * smoothstep(0.1, 1.5, w.h);
  // water drains off the reef toward deeper water once the crest has passed, in streams, and is thrown
  // forward over it as the crest arrives
  float g0 = texture(uBathy, domUV(p)).g;
  vec2 gr = vec2(texture(uBathy, domUV(p + vec2(e.x, 0.0))).g - texture(uBathy, domUV(p - vec2(e.x, 0.0))).g,
                 texture(uBathy, domUV(p + vec2(0.0, e.y))).g - texture(uBathy, domUV(p - vec2(0.0, e.y))).g);
  float gl = length(gr);
  vec2 down = gl > 1e-5 ? -gr / gl : vec2(0.0);
  float nearRock = smoothstep(-0.15, 0.0, g0) * (1.0 - smoothstep(0.12, 0.35, g0));
  float after = smoothstep(0.08, 0.25, w.f) * (1.0 - smoothstep(0.6, 0.9, w.f));
  float streams = 0.55 + 0.9 * N(rot(0.4) * p / (0.9 * uVH) + 0.6).g;      // the drainage gathers into streams
  v += down * nearRock * after * streams * 0.024 * uVH;
  v.y += smoothstep(-0.05, 0.05, g0) * exp(-w.f / 0.12) * 0.02 * uVH;
  return vec2(0.0, uy) + v;
}
`;

// The simulation: two RGBA16F targets, one texel per two CSS px over the whole sea.
//  A  r: dense white water   g: residual lace   ba: displacement to the material point its pattern came
//     from (CSS px), so the lace stretches and shears with the water
//  B  r: aeration, the milky water a breaking wave leaves behind it, lasting half a minute
export const SIM_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPrev;
uniform sampler2D uPrevB;
uniform float uDt;
uniform float uInit;
uniform float uSimK;        // 2 / (CSS px per texel): 1 as built, less on a sea too large for the budget
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 o2;
${COMMON}
void main(){
  vec2 res = vec2(textureSize(uPrev, 0));
  vec2 uv = gl_FragCoord.xy / res;
  vec2 p = uDom.xy + uv * uDom.zw;
  Wave w = waveAt(p);
  vec2 u = currentAt(p, w);
  vec2 q = p - u * uDt;
  vec4 s = textureLod(uPrev, domUV(q), 0.0);
  // aeration: advected and spread a little
  vec2 tx = 2.5 * uSimK / res;
  vec2 qa = domUV(q);
  float A0 = textureLod(uPrevB, qa, 0.0).r;
  float An = (textureLod(uPrevB, qa + vec2(tx.x, 0.0), 0.0).r + textureLod(uPrevB, qa - vec2(tx.x, 0.0), 0.0).r
            + textureLod(uPrevB, qa + vec2(0.0, tx.y), 0.0).r + textureLod(uPrevB, qa - vec2(0.0, tx.y), 0.0).r) * 0.25;
  float A = mix(A0, An, clamp(uDt * 4.0, 0.0, 1.0));
  if (uInit > 0.5){ s = vec4(0.0); A = 0.0; }
  float R = s.r, G = s.g; vec2 D = s.ba - u * uDt;

  // the broken front is ragged, never a ruled line: its phase is jittered along the crest, and the front
  // ramps in over a short distance instead of switching on where the phase wraps
  float jit = (N(rot(0.4) * p / (0.32 * uVH) + vec2(w.n * 0.31, 0.7)).g - 0.5) * 0.15
            + (N(p / (0.11 * uVH) + vec2(0.2, w.n * 0.17)).b - 0.5) * 0.09;
  float fs = w.f > 0.85 ? w.f - 1.0 : w.f;
  fs += jit;
  float fr = clamp(fs, 0.0, 1.0);
  float frontRamp = smoothstep(-0.035, 0.015, fs);
  // breaking: the roller rides the crest and its front face; patchy along the crest
  float roller = exp(-fr / 0.08) * 0.8 * frontRamp + exp(-(1.0 - w.f) / 0.02) * 0.6;
  float pat = N(rot(0.2) * p / (3.2 * uVH) + vec2(w.n * 0.27, uTime * 0.02)).r;
  float pat2 = N(rot(-0.5) * p / (0.9 * uVH) + vec2(uTime * 0.05, w.n * 0.19)).b;
  float inj = w.brk * roller * smoothstep(0.3, 0.7, pat * 0.7 + pat2 * 0.3 + 0.08) * (0.5 + 0.8 * pat2) * 4.5;
  // caps on the crests further out: a thin white line that breaks here and there along the crest
  float ca = crestAmp(w.n + (fr > 0.5 ? 1.0 : 0.0), p.x);
  float capN = N(vec2(p.x / (1.1 * uVH) + w.n * 0.41, w.n * 0.29 + 0.3)).g * 0.65
             + N(rot(0.3) * p / (0.5 * uVH) + vec2(uTime * 0.01, w.n * 0.53)).b * 0.35;
  float thin = exp(-fr / 0.009) * frontRamp;
  inj += (1.0 - w.brk) * thin * smoothstep(0.85, 1.1, ca * (0.4 + 1.1 * capN)) * smoothstep(2.0, 5.0, w.h) * 5.0;
  // surge over the reef: as the crest passes, water pours off its edges
  vec2 e = uDom.zw / vec2(textureSize(uBathy, 0));
  float rr = texture(uBathy, domUV(p + vec2(e.x, 0.0))).g, rl = texture(uBathy, domUV(p - vec2(e.x, 0.0))).g;
  float rd = texture(uBathy, domUV(p + vec2(0.0, e.y))).g, ru = texture(uBathy, domUV(p - vec2(0.0, e.y))).g;
  float edge = clamp(length(vec2(rr - rl, rd - ru)) * 6.0, 0.0, 1.0) * (1.0 - smoothstep(0.8, 3.5, w.h));
  float pour = smoothstep(0.02, 0.12, fr) * (1.0 - smoothstep(0.25, 0.5, fr)) * frontRamp;
  inj += edge * pour * (0.4 + pat) * 3.5;
  // over the reef the broken crest floods the whole platform white for a moment, then it drains
  float reefB = smoothstep(-0.08, 0.06, w.rock) * (1.0 - smoothstep(2.0, 4.5, w.h));
  float flood = exp(-fr / 0.06) * frontRamp * smoothstep(0.2, 0.7, pat * 0.6 + pat2 * 0.4 + 0.15);
  inj += reefB * flood * 4.5;
  // the sets: bigger crests break hard over the reef, smaller ones barely, so the reef swings from
  // white to drained
  float setK = smoothstep(0.55, 1.0, crestAmp(w.f > 0.85 ? w.n + 1.0 : w.n, p.x));
  inj *= mix(1.0, 0.3 + 1.4 * setK, reefB);
  // white water leaves the front in streaks along the flow, with windows of dark water between them
  float stk = N(vec2(p.x / (0.07 * uVH), p.y / (0.9 * uVH)) + vec2(w.n * 0.13, 0.0)).g * 0.65 + N(vec2(p.x / (0.025 * uVH), p.y / (0.4 * uVH)) + 0.3).b * 0.35;
  float reefS = smoothstep(-0.1, 0.05, w.rock) * (1.0 - smoothstep(2.0, 4.5, w.h));
  inj *= mix(1.0, 0.25 + 1.5 * smoothstep(0.38, 0.72, stk), reefS);
  inj *= smoothstep(0.03, 0.35, w.h);

  R += inj * uDt;
  // white water lasts a couple of seconds (less over the reef, where it drains), thinning into lace
  float reef = smoothstep(-0.1, 0.05, w.rock) * (1.0 - smoothstep(1.5, 4.0, w.h));
  float conv = R * mix(0.25, 0.45, reef) * uDt;
  R *= exp(-uDt / mix(2.0, 0.45, reef));
  G += conv;
  float tear = N((p + D) / (1.0 * uVH)).b * 0.5 + N(rot(0.7) * (p + D) / (1.6 * uVH)).g * 0.5;
  G *= exp(-uDt / (10.0 * (0.45 + 1.1 * tear)));
  R = min(R, 1.3); G = min(G, 0.6);
  // aeration: fed by the breaking and by the white water, fading over about thirty seconds
  A += (inj * 0.06 + R * 0.03) * uDt * mix(1.0, 0.12, smoothstep(4.0, 8.0, w.h));
  A *= exp(-uDt / mix(28.0, 8.0, smoothstep(5.0, 9.0, w.h)));
  A *= exp(-uDt / 28.0);
  A = min(A, 1.0);
  // over the sand the foam goes into the swash, which is drawn analytically
  float shore = smoothstep(0.0, 0.18, w.h);
  R *= mix(exp(-uDt / 0.25), 1.0, shore);
  G *= mix(exp(-uDt / 0.6), 1.0, shore);
  A *= mix(exp(-uDt / 1.5), 1.0, shore);
  // new foam starts a new pattern; where there is no foam the pattern relaxes back
  D = mix(D, vec2(0.0), clamp(inj * uDt * 1.5, 0.0, 1.0));
  D *= 1.0 - uDt * (0.25 + 0.4 * (1.0 - smoothstep(0.0, 0.05, R + G)));
  float dl = length(D), dmax = 0.035 * uVH;
  if (dl > dmax) D *= dmax / dl;
  o = vec4(R, G, D);
  o2 = vec4(A, 0.0, 0.0, 1.0);
}`;

// The swash, one source for the passage's beach (RENDER_FS) and the coast's shallows under the Water group
// (_coast-shallows.ts). Needs COMMON and a `uniform sampler2D uFoam` (the equalised foam potentials) before it.
//  - foamPotL: the baked foam potentials at m, two orientations and scales chosen between by a slow field, so the
//    1024-texel tile never shows as a repeat.
//  - swashSheet: one sheet at a point s CSS px up the beach from the still-water line, tau s after it left the line.
//    It runs up as a glassy sheet decelerating at gp (CSS px/s^2) to its reach R, stalls with a wrack line, and
//    draws back at gb, leaving lace and wet sand that dries over a few seconds (dryN, 0..1, how slowly here); wk
//    fades a set's oldest sheet out as it is dropped. A sheet adds to the Swash it is given (maxima and sums).
//  - swashFoam: the foam the sheets leave on the sand at sm (x, and s less most of the sheets' travel, so the
//    pattern rides with them): white water up the sand, a fine bubbly leading edge, lace as it draws back, the
//    wrack line. Returns its coverage; shade (0..1) is how lit the foam is there.
export const SWASH = `
vec4 foamPotL(vec2 m){
  vec2 a = rot(0.31) * m / (0.46 * uVH);
  vec2 b = rot(-1.13) * m / (0.61 * uVH) + 0.41;
  float sel = smoothstep(0.4, 0.6, NL(rot(0.2) * m / (4.0 * uVH) + 0.2).r);
  return mix(textureLod(uFoam, a, 0.0), textureLod(uFoam, b, 0.0), sel);
}
struct Swash { float film; float sumE; float sumW; float wetness; float edgeFoam; float upFoam; float backLace; float wrack; float sheen; };
Swash swashNone(){ return Swash(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0); }
void swashSheet(inout Swash w, float s, float tau, float R, float gp, float gb, float wk, float dryN){
  float tup = sqrt(2.0 * R / gp);
  float v0 = gp * tup;
  float e;
  if (tau < tup) e = v0 * tau - 0.5 * gp * tau * tau;
  else { float tb = tau - tup; e = max(R - 0.5 * gb * tb * tb, -0.05 * uVH); }
  float cv = smoothstep(-1.0, 1.0, e - s);
  float age = exp(-max(tau - tup, 0.0) / 3.0);
  float thick = clamp((e - s) / (0.5 * R + 4.0), 0.0, 1.0) * age * smoothstep(0.0, 1.2, tau);
  w.film = max(w.film, cv * thick);
  w.sumE += e * cv * thick; w.sumW += cv * thick;
  w.upFoam = max(w.upFoam, cv * smoothstep(0.0, 0.6, tau) * exp(-tau / 2.0) * (1.0 - 0.7 * smoothstep(0.0, 0.6 * R, e - s)));
  // lace left on the sand as the sheet draws back
  w.backLace = max(w.backLace, cv * smoothstep(tup * 0.9, tup * 1.3, tau) * exp(-max(tau - tup, 0.0) / 1.6) * smoothstep(0.0, 0.25 * R, s + 0.1 * R));
  float fe = exp(-max(e - s, 0.0) / (0.004 * uVH)) * cv * (1.0 - smoothstep(tup * 0.85, tup * 1.15, tau)) * smoothstep(0.0, 0.5, tau);
  w.edgeFoam = max(w.edgeFoam, fe);
  // the line where it stalled: a broken wrack of foam, fading
  w.wrack = max(w.wrack, wk * exp(-abs(s - R) / (0.003 * uVH)) * smoothstep(tup * 0.8, tup * 1.0, tau) * exp(-max(tau - tup, 0.0) / 3.5));
  if (s > 0.0 && s < R){
    float treach = (v0 - sqrt(max(v0 * v0 - 2.0 * gp * s, 0.0))) / gp;
    float tdry = tup + sqrt(2.0 * max(R - s, 0.0) / gb);
    float reached = smoothstep(treach, treach + 0.3, tau);   // never before the sheet arrives (a sheet that has just
                                                             // joined the set must add nothing, or its column seams)
    float tdr = 6.0 * (0.5 + dryN);
    float wt = tau < tdry ? 1.0 : exp(-(tau - tdry) / tdr);
    w.wetness = max(w.wetness, wt * reached * wk);
    w.sheen = max(w.sheen, wk * reached * (1.0 - cv) * step(tdry, tau) * exp(-max(tau - tdry, 0.0) / 1.8));
  }
}
float swashFoam(Swash w, vec2 sm, out float shade){
  vec4 PS = foamPotL(sm + vec2(0.0, 0.37 * uVH));
  float aS = 0.7 * w.upFoam;
  float sf = smoothstep(1.04 - aS * 1.08 - 0.04, 1.04 - aS * 1.08 + 0.04, PS.g * 0.5 + PS.r * 0.5);
  float bubbles = smoothstep(0.55, 0.75, PS.a) * w.edgeFoam;
  vec4 PSf = foamPotL(rot(0.7) * sm * 2.4 + vec2(0.31, 0.17) * uVH);
  float blv = PSf.b * 0.6 + PSf.r * 0.4 + (NL(sm / (0.2 * uVH)).b - 0.5) * 0.25;
  float bl = smoothstep(1.0 - w.backLace * 0.22, 1.03 - w.backLace * 0.22, blv) * 0.55;
  float wr = smoothstep(0.45, 0.7, PS.r) * w.wrack;
  shade = PS.g;
  return clamp(max(max(sf, bubbles), max(bl, wr * 0.85)) + w.edgeFoam * 0.35, 0.0, 1.0);
}
`;

export const RENDER_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSim;
uniform sampler2D uSimB;
uniform sampler2D uFoam;   // baked foam potentials (equalised): r lace cells, g white-water grain, b long filaments, a spray
uniform sampler2D uShore;  // per column: r shoreline y (CSS px), g crest arrival time there (s)
uniform vec2 uRes;         // drawing buffer (device px)
uniform float uScale;      // canvas px per CSS px
uniform float uSimLod;     // log2 of the simulation's texel over 2 CSS px: 0 as built; its blurs keep their size in CSS px
uniform float uPan;        // world y at the top of the screen (CSS px)
uniform float uSea;        // sea height (CSS px); at and below it the ground is flat
// the iris, as _australia-passage.ts irisLook() computes it (one source for the water and the plan's mask)
uniform float uIrisA;      // the octagon's half-width (CSS px)
uniform float uIrisSoft;   // its rim's soft width (CSS px)
uniform float uIrisBevel;  // the bright bevel on the rim, 0..1
uniform float uIrisShadow; // the faint shadow on the water just inside the rim, 0..1
uniform float uIrisBloom;  // the bloom of water-light round the first point, 0..1
uniform float uIrisGlow;   // the reading room's amber round the opening
uniform float uIrisZoom;   // the water's scale inside the iris (0.975 .. 1)
uniform float uIrisFull;   // 1 exactly at full bleed
uniform float uFrame;
uniform float uDebug;
uniform vec3 uGround;      // the CSS ground, linear
uniform vec3 uGroundS;     // the same, sRGB 0..1, written out exactly where the foot is flat
uniform vec3 P_deep, P_body, P_body2, P_aer, P_turq, P_rock, P_kelp, P_foam, P_foamS, P_foamH, P_lip, P_sky, P_amber;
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

${SWASH}
vec4 foamPot(vec2 m){
  vec2 a = rot(0.31) * m / (0.46 * uVH);
  vec2 b = rot(-1.13) * m / (0.61 * uVH) + 0.41;
  float sel = smoothstep(0.4, 0.6, N(rot(0.2) * m / (4.0 * uVH) + 0.2).r);
  return mix(texture(uFoam, a), texture(uFoam, b), sel);
}

// the lace potentials stretched along the local flow: four fixed orientations, each compressed along its
// own direction, weighted by how close the flow is to it (a rotation that follows the flow pixel by
// pixel would shear the pattern), with the contrast restored after the blend
vec4 lacePot(vec2 m, vec2 flow, float stretch){
  float th = atan(flow.x, flow.y + 1e-5);
  vec4 acc = vec4(0.0); float wsum = 0.0, w2 = 0.0;
  for (int i = 0; i < 4; i++){
    float ti = float(i) * 0.785398;
    float wi = max(cos(2.0 * (th - ti)), 0.0);
    wi = pow(wi, 3.0);
    vec2 dir = vec2(sin(ti), cos(ti)), perp = vec2(dir.y, -dir.x);
    vec2 q = vec2(dot(m, perp), dot(m, dir) / stretch);
    vec4 v = texture(uFoam, q / ((0.5 + 0.07 * float(i)) * uVH) + vec2(0.13, 0.29) * float(i));
    acc += v * wi; wsum += wi; w2 += wi * wi;
  }
  return acc / max(wsum, 1e-4);
}

float SL(float l){ return max(l - uSimLod, 0.0); }

vec3 toSRGB(vec3 c){
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float octagon(vec2 q, float a){
  q = abs(q);
  return max(max(q.x, q.y), (q.x + q.y) * 0.70710678) - a;
}

// a high, hazy sky as seen reflected: brighter toward the horizon and toward the sun's side, no disc
vec3 skyRad(vec3 r){
  vec3 sunDir = normalize(vec3(0.75, -0.2, 0.62));
  float hz = 1.0 - clamp(r.z, 0.0, 1.0);
  float sun = pow(max(dot(r, sunDir), 0.0), 3.0);
  return P_sky * (0.55 + 0.75 * hz * hz + 0.9 * sun);
}

void main(){
  vec2 sc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;   // CSS px from the top left
  vec2 hv = vec2(uRes.x / uScale, uRes.y / uScale) * 0.5;              // the canvas's centre: the iris's
  // the water inside an opening iris is drawn a little small and settles to its own scale at full bleed
  vec2 scw = hv + (sc - hv) / max(uIrisZoom, 0.5);
  vec2 p = vec2(scw.x, scw.y + uPan);                                  // world (CSS px)
  float t = uTime;

  // ---------- the surface ----------
  Wave w = waveAt(p);
  vec2 suv = domUV(p);
  vec4 sim = textureLod(uSim, suv, 0.0);
  float aer = mix(textureLod(uSimB, suv, SL(2.5)).r, textureLod(uSimB, suv, SL(4.0)).r, 0.5);
  float aerWide = textureLod(uSimB, suv, SL(3.5)).r;
  vec2 m = p + sim.ba * 0.25;
  float h = w.h;
  float he = max(h + w.eta, 0.0);
  vec2 uf = currentAt(p, w);

  // heightfield slopes (dimensionless): the shoaling swell, eight trains of wind chop, fine ripple
  vec2 dfdp = -w.dT / uPeriod;
  float deepS = smoothstep(4.0, 9.0, w.h);
  vec2 slope = mix(w.detaS * 13.0, w.deta * 7.0, 0.5 * deepS) * dfdp;
  float sl = length(slope);
  if (sl > 0.4) slope *= 0.4 / sl;
  float chopK = 1.0 - 0.6 * smoothstep(0.1, 0.8, sim.r) ;
  // wind chop: ten trains, none crossing another at a near right angle (all within about 45 deg of
  // the wind), wavelengths on a non-harmonic ladder, each in its own irregular gust patches, all
  // read through a slow domain warp so no crest of one train stays aligned with another
  vec2 warp = (vec2(N(p / (1.7 * uVH) + 0.21).r, N(p / (1.3 * uVH) + 0.67).a) - 0.5) * 0.09 * uVH
            + (vec2(N(rot(0.7) * p / (0.45 * uVH)).g, N(rot(-0.4) * p / (0.38 * uVH) + 0.3).g) - 0.5) * 0.02 * uVH;
  vec2 pw = p + warp;
  vec2 chop = vec2(0.0);
  for (int i = 0; i < 10; i++){
    float fi = float(i);
    float u = fract(fi * 0.6180339 + 0.137) * 2.0 - 1.0;
    float ang = 0.38 + 0.78 * u * abs(u) + (hash1(fi * 3.0 + 1.0) - 0.5) * 0.12;
    vec2 dir = vec2(sin(ang), cos(ang));
    float lam = 0.0115 * pow(1.262, fi) * (0.92 + 0.16 * hash1(fi * 5.0 + 2.0)) * uVH;
    float kk = TAU / lam;
    float c = 0.03 * uVH * sqrt(lam / (0.1 * uVH));
    vec2 gq = rot(fi * 2.399) * pw / ((0.5 + 0.09 * fi) * uVH) + vec2(fi * 0.173, t * 0.004);
    float gust = smoothstep(0.32, 0.86, N(gq).r * 0.7 + N(gq * 2.3 + 0.5).a * 0.3) * 1.9;
    float ph = kk * (dot(dir, pw) - c * t) + hash1(fi * 7.0 + 3.0) * TAU;
    chop += dir * 0.06 * gust * cos(ph);
  }
  slope += chop * 0.55 * chopK;
  vec3 nLow = normalize(vec3(-slope, 1.0));
  // fine ripple from multi-octave baked noise (no single-lattice channel), stretched across the wind,
  // two orientations, moving with it
  vec2 wd = normalize(vec2(0.45, 1.0));
  vec2 ra = rot(0.42) * (pw - wd * t * 3.0) * vec2(0.45, 1.0), rb = rot(0.05) * (pw - wd * t * 2.0) * vec2(0.5, 1.0);
  float sA = 1.9 * uVH, sB = 1.15 * uVH, dd = 0.6;
  float a0 = N(ra / sA).r, ax = N((ra + vec2(dd, 0.0)) / sA).r, ay = N((ra + vec2(0.0, dd)) / sA).r;
  float b0 = N(rb / sB + 0.3).a, bx = N((rb + vec2(dd, 0.0)) / sB + 0.3).a, by = N((rb + vec2(0.0, dd)) / sB + 0.3).a;
  vec2 rip = rot(-0.42) * vec2(ax - a0, ay - a0) * 2.2 + rot(-0.05) * vec2(bx - b0, by - b0) * 1.4;
  slope += rip * 0.7 * chopK;
  vec3 nrm = normalize(vec3(-slope, 1.0));

  // ---------- what is under it ----------
  // the bottom, seen through the surface: refracted a little by the slope, so it shimmers
  vec2 pb = p - nrm.xy * he * 4.0;
  float rkField = texture(uBathy, domUV(pb)).g;
  float rdet = (N(rot(0.5) * pb / (1.2 * uVH)).g - 0.5) * 0.10 + (N(pb / (0.55 * uVH)).a - 0.5) * 0.06 + (N(pb / (0.35 * uVH)).b - 0.5) * 0.03;
  float rk = smoothstep(-0.16, 0.14, rkField + rdet);
  float mott = N(rot(1.3) * pb / (0.8 * uVH) + 0.4).a * 0.6 + N(pb / (0.3 * uVH) + 0.1).b * 0.4;
  vec3 reefCol = mix(P_rock, P_kelp, smoothstep(0.35, 0.75, mott));
  reefCol *= 0.6 + 0.4 * N(pb / (0.12 * uVH) + 0.8).b;
  // sand on the bottom: wet sand in the water's shade, with ripples and moving caustics
  vec2 rp = rot(0.47) * pb;
  float sripple = 0.5 + 0.5 * sin((rp.y + (N(pb / (2.0 * uVH)).g - 0.5) * 0.08 * uVH) / (0.012 * uVH) * TAU);
  vec3 sandB = uGround * 0.75 * (0.92 + 0.12 * sripple);
  vec2 ca = rot(0.2) * (pb + vec2(t * 3.0, t * 5.0)), cb = rot(-0.9) * (pb - vec2(t * 4.0, -t * 2.0));
  float cst = 1.0 - abs(N(ca / (0.22 * uVH)).b + N(cb / (0.3 * uVH)).b - 1.0);
  cst = pow(cst, 9.0);
  sandB *= vec3(0.86, 0.95, 1.0) * (1.0 + 0.5 * cst * exp(-he * 1.1));
  vec3 bottom = mix(sandB, reefCol, rk);

  // the water column: the bottom attenuated, light scattered back in its own colour; aerated water is
  // milky and hides the bottom
  float big = N(rot(0.3) * p / (6.0 * uVH) + vec2(0.13, 0.41)).r;
  float mid = N(rot(-0.7) * p / (5.0 * uVH) + vec2(0.61, 0.07)).g;
  vec3 ins = mix(P_body, P_deep, smoothstep(6.0, 14.0, h + (big - 0.5) * 5.0));
  ins = mix(ins, P_body2, 0.35 * smoothstep(0.45, 0.85, mid) * (1.0 - smoothstep(9.0, 14.0, h)));
  // milky water lies in streaks drawn out along the flow, not in flat patches
  float aStreak = foamPot(p * vec2(1.0, 0.45)).g;
  float aerK = smoothstep(0.01, 0.5, aer) * (0.7 + 0.3 * smoothstep(0.2, 0.8, aStreak)) * 0.45;
  aerK *= 1.0 - 0.5 * rk;
  ins = mix(ins, P_aer, aerK * 0.75);
  vec3 kAtt = vec3(1.1, 0.36, 0.28) * (1.0 + 2.0 * aerK);
  vec3 T = exp(-kAtt * he);
  vec3 col = bottom * T + ins * (1.0 - T);
  // the lip of a steepening front, lit through
  float front = smoothstep(0.7, 0.93, w.f) * (1.0 - smoothstep(0.95, 1.0, w.f));
  col = mix(col, P_lip, front * w.steep * (1.0 - w.brk) * 0.35);

  // light: soft sun from the right and the sky; faces toward it brighter, backs and troughs darker
  vec3 Lsun = normalize(vec3(0.72, -0.2, 0.66));
  float lam = dot(nLow, Lsun) - Lsun.z;
  col *= 1.0 + 1.8 * lam;
  vec3 rdir = reflect(vec3(0.0, 0.0, -1.0), nrm);
  float fres = 0.025 + 0.975 * pow(1.0 - clamp(nrm.z, 0.0, 1.0), 5.0);
  col += skyRad(rdir) * fres * 1.5;

  // ---------- foam ----------
  vec3 Ldir = normalize(vec3(0.8, -0.2, 0.6));
  vec2 lo = Ldir.xy * 0.004 * uVH;
  float ufl = length(uf);
  vec2 ufc = ufl > 0.02 * uVH ? uf * 0.02 * uVH / ufl : uf;

  // white water: a two-phase flow map along the current, so its texture travels and renews
  float ph = t / 1.3;
  float f1 = fract(ph), f2 = fract(ph + 0.5);
  float c1 = floor(ph), c2 = floor(ph + 0.5);
  vec2 q1 = p - ufc * f1 * 0.7 + vec2(hash1(c1 * 2.0), hash1(c1 * 2.0 + 1.0)) * 0.4 * uVH;
  vec2 q2 = p - ufc * f2 * 0.7 + vec2(hash1(c2 * 2.0 + 7.0), hash1(c2 * 2.0 + 9.0)) * 0.4 * uVH;
  float wa = 1.0 - abs(2.0 * f1 - 1.0), wb = 1.0 - wa;
  vec4 Q1 = foamPot(q1), Q2 = foamPot(q2), Q1L = foamPot(q1 + lo), Q2L = foamPot(q2 + lo);
  float nk = inversesqrt(wa * wa + wb * wb);
  float potD = clamp(0.5 + ((Q1.g * 0.6 + Q1.r * 0.4) * wa + (Q2.g * 0.6 + Q2.r * 0.4) * wb - 0.5) * nk, 0.0, 1.0);
  float potDL = clamp(0.5 + ((Q1L.g * 0.6 + Q1L.r * 0.4) * wa + (Q2L.g * 0.6 + Q2L.r * 0.4) * wb - 0.5) * nk, 0.0, 1.0);
  // white water as a churned mass: a smooth thickness from the sim, broken only toward its edges, with
  // relief from the tumbling texture, lit from the right, its hollows in blue-grey shade
  float Th = textureLod(uSim, suv, SL(1.2)).r;
  float ThL = textureLod(uSim, domUV(p + lo * 2.5), SL(1.2)).r;
  float Tw = textureLod(uSim, suv, SL(3.2)).r;                         // wide: the halo of spray and bubbles
  float tumble = Q1.a * wa + Q2.a * wb;
  float LPm = foamPot(m * 1.7 + 0.37 * uVH).r;
  float strk = foamPot(vec2(m.x * 1.4, m.y * 0.3) + 0.53 * uVH).g;          // streaks along the flow
  float reefR = smoothstep(-0.1, 0.05, w.rock) * (1.0 - smoothstep(1.5, 4.0, h));
  float relief = (potD - 0.5) * mix(0.9, 0.7, reefR) + (tumble - 0.5) * mix(0.35, 0.3, reefR) + (strk - 0.5) * 0.8 * reefR;
  float edgeK = 1.0 - smoothstep(0.55, 1.1, Th);                   // 1 at the fading edges, 0 in the body
  float massV = Th * 1.0 + (relief * mix(0.3 + 0.8 * edgeK, 0.6 + 0.7 * edgeK, reefR) + (LPm - 0.5) * mix(0.35, 0.45, reefR) * edgeK) * smoothstep(0.04, 0.3, Th);
  float wM = max(fwidth(massV) * 1.2, 0.04);
  float thD = mix(0.62, 0.72, reefR);
  float dense = smoothstep(thD - wM, thD + wM * mix(2.0, 2.5, reefR), massV);
  float coreD = smoothstep(0.75, 1.4, massV);
  float hgt = Th * 1.2 + relief * 0.6;
  float hgtL = ThL * 1.2 + ((potDL - 0.5) * 0.9 + (tumble - 0.5) * 0.35) * 0.6;
  float slopeM = clamp((hgt - hgtL) * 2.4, -1.0, 1.0);
  float hollow = (1.0 - smoothstep(-0.3, 0.1, relief)) * (0.4 + 0.6 * coreD);  // ambient occlusion in the troughs
  float litD = clamp(0.62 + slopeM * 0.6 + 0.18 * coreD - 0.55 * hollow, 0.0, 1.0);
  vec3 denseCol = mix(P_foamH, P_foam, litD);
  // the fringe: fine bubbles where the mass thins out, beyond it lace
  float fr0 = smoothstep(0.42, 0.6, massV) * (1.0 - dense) * smoothstep(0.3, 0.7, N(m / (0.25 * uVH) + 0.13).g);
  float bubF = smoothstep(1.0 - 0.4 * fr0, 1.0 - 0.4 * fr0 + 0.08, texture(uFoam, m / (0.08 * uVH) + 0.71).a) * fr0;
  float halo = smoothstep(0.02, 0.5, Tw) * 0.2;

  // lace: long filaments and elongated cells, stretched along the flow, widths from hairline to ribbon
  float stretch = 1.2 + 1.0 * smoothstep(0.003 * uVH, 0.02 * uVH, ufl);
  // stretched along the swell's travel (down the screen), the way the bores draw it out
  vec4 LP = foamPot(vec2(m.x, m.y / (1.0 + 0.6 * stretch)) * 1.25 + vec2(0.0, 0.21 * uVH));
  // lace only near water that has just broken: gated by the white water around it (a wide blur of the
  // white-water field), so it thins to nothing a short way off instead of netting the open water
  float nearW = smoothstep(0.004, 0.07, max(textureLod(uSim, suv, SL(3.5)).r, textureLod(uSim, suv, SL(4.5)).r * 1.3)) * (1.0 - smoothstep(6.0, 10.0, h) * 0.85);
  float aL = 0.8 * pow(smoothstep(0.08, 0.45, sim.g), 0.75) * nearW;
  float widthN = 0.5 + 0.8 * N(rot(0.9) * m / (1.1 * uVH) + 0.33).g;           // ribbon here, hairline there
  float aL1 = aL * widthN;
  // soft ramps above the threshold: a filament has a bright core and feathered edges, never a cut-out
  float aF = max(aL1 * 0.12, 1e-3), aC = max(aL1 * 0.42, 1e-3);
  float fil = pow(clamp((LP.b - (1.0 - aF)) / aF, 0.0, 1.0), 0.9);
  float cell = pow(clamp((LP.r - (1.0 - aC)) / aC, 0.0, 1.0), 1.4);
  float bub = 0.65 + 0.35 * texture(uFoam, m / (0.09 * uVH) + 0.27).a;
  // the network is broken: whole stretches of it torn away, so it never reads as a regular net
  float torn = smoothstep(0.35, 0.6, NL(rot(0.6) * m / (0.35 * uVH) + 0.4).g * 0.6 + NL(m / (0.12 * uVH) + 0.8).b * 0.4);
  float lace = clamp(max(fil * 0.7, cell * 0.75 * torn) * 1.5, 0.0, 1.0) * bub;
  float laceCore = smoothstep(0.35, 0.9, fil);
  // a faint veil of old lace drifts wide of where the foam was
  float aV = 0.14 * smoothstep(0.0, 0.25, aerWide) * smoothstep(0.3, 1.5, h);
  float cV = 1.02 - aV * 1.04;
  float veil = 0.0 * pow(clamp((LP.b - (1.0 - aV * 0.6)) / max(aV * 0.6, 1e-3), 0.0, 1.0), 1.2) * 0.4 * bub;

  // faint streaks of old foam drifting with the wind over the open water
  if (h > 5.0) {
  vec2 wq = rot(0.42) * (p - vec2(0.45, 1.0) * t * 0.004 * uVH);
  float wsv = foamPotL(vec2(wq.x, wq.y * 0.12)).b * 0.7 + NL(wq / (1.5 * uVH)).r * 0.3;
  float windrow = smoothstep(0.86, 0.97, wsv) * smoothstep(5.0, 10.0, h) * (0.5 + 0.5 * NL(wq / (0.8 * uVH) + 0.4).g);
  col = mix(col, mix(P_foamS, P_foam, 0.4), windrow * 0.22);
  }
  // foam floats on the water and shades it a little away from the light
  vec4 simS = textureLod(uSim, domUV(p - lo * 2.0), SL(1.0));
  col *= 1.0 - 0.22 * clamp(simS.r - sim.r * 0.5, 0.0, 1.0);
  col = mix(col, mix(P_foamH, P_foam, 0.4), halo);
  float laceA = max(lace * (0.65 + 0.35 * laceCore), veil) * (1.0 - dense);
  col = mix(col, mix(P_foamS, P_foam, 0.55 + 0.4 * laceCore), laceA);
  col = mix(col, mix(P_foamS, P_foam, 0.7), bubF * 0.6);
  col = mix(col, denseCol, dense);

  // ---------- the beach ----------
  vec4 S = texture(uShore, vec2(p.x / uDom.z, 0.5));
  float cusp = (N(vec2(p.x / (1.1 * uVH), 0.13)).g - 0.5) * 0.02 * uVH + (N(vec2(p.x / (0.9 * uVH), 0.61)).g - 0.5) * 0.014 * uVH;
  float ys = S.r + cusp;
  float s = p.y - ys;                        // CSS px up the beach (down the screen)
  float film = 0.0, wetness = 0.0, edgeFoam = 0.0;
  vec3 dbgSw = vec3(0.0);
  if (s > -0.03 * uVH) {
  float R0 = 0.13 * uVH, gp = 0.014 * uVH, gb = 0.008 * uVH;
  float tt = (t - S.g) / uPeriod;
  float nc = floor(tt);
  float sheetE = 0.0;
  float dryN = NL(p / (0.7 * uVH) + 0.21).g;
  Swash sw = swashNone();
  // five sheets, the oldest faded out by the time it is dropped: the sheet set changes where the phase
  // wraps along the beach, and a sheet dropped with any wetness left would draw a vertical seam there
  for (int i = 0; i < 5; i++){
    float k = nc - float(i);
    float tau = t - (S.g + k * uPeriod);
    float wk = i == 4 ? 1.0 - fract(tt) : 1.0;
    float lat = NL(vec2(p.x / (5.0 * uVH) + k * 0.23, k * 0.37 + 0.71)).r - 0.5;
    float lat2 = NL(vec2(p.x / (1.6 * uVH) + k * 0.41, k * 0.13 + 0.29)).a - 0.5;
    float R = R0 * clamp(crestAmp(k, p.x) * (1.0 + 0.9 * lat + 0.45 * lat2), 0.2, 2.2);
    swashSheet(sw, s, tau, R, gp, gb, wk, dryN);
  }
  film = sw.film; wetness = sw.wetness; edgeFoam = sw.edgeFoam;
  float sheen = sw.sheen;
  sheetE = sw.sumE / max(sw.sumW, 1e-4);
  dbgSw = vec3(fract(nc * 0.5) * 2.0, fract(tt), wetness);
  wetness = max(wetness, 0.85 * (1.0 - smoothstep(0.0, 0.035 * uVH, s)));

  // sand: fine grain and faint wind ripples when dry; darker, smoother and a little mirror-like when wet
  vec2 rq = rot(0.47) * p;
  float rw = NL(p / (2.0 * uVH)).g - 0.5;
  float wrip = sin((rq.y + rw * 0.1 * uVH) / (0.009 * uVH) * TAU);
  float ripA = 0.5 + 0.5 * NL(p / (1.6 * uVH) + 0.5).r;
  vec2 gq = gl_FragCoord.xy;                                          // grain at device resolution
  float grain = (hash22(floor(p * uScale * 0.7)).x - 0.5) * 0.6 + (NL(p / (0.12 * uVH)).b - 0.5) * 0.4;
  vec3 dry = uGround * (1.0 + wrip * ripA * 0.022 + grain * 0.045);
  vec3 wetS = uGround * vec3(0.66, 0.635, 0.63) * (1.0 + grain * 0.03);
  vec3 sand = mix(dry, wetS, smoothstep(0.0, 1.0, wetness));
  sand += P_sky * 0.10 * wetness * wetness * (0.6 + 0.4 * NL(p / (0.4 * uVH)).b);
  sand += P_sky * 0.25 * sheen;
  // the sheet: thin, glassy, clear over the sand; turquoise only where it is deeper
  vec3 Tf = exp(-vec3(1.1, 0.36, 0.28) * film * 0.8);
  // the same lit surface as the sea, over a few centimetres of water: wind ripple, sky by Fresnel, a
  // little caustic light on the sand under it
  float cstS = pow(1.0 - abs(NL(ca / (0.16 * uVH)).b + NL(cb / (0.21 * uVH)).b - 1.0), 8.0);
  vec3 sheetCol = (wetS * 0.92 * Tf * (1.0 + 0.35 * cstS) + P_turq * (1.0 - Tf) * 0.8) * (1.0 + 0.9 * lam) + skyRad(rdir) * fres * 1.1;
  vec3 beach = mix(sand, sheetCol, smoothstep(0.0, 0.05, film));
  // white water up the sand, a fine bubbly leading edge, lace as it draws back, the wrack line
  vec2 sm = vec2(p.x, s - sheetE * 0.85);
  float psg;
  float beachFoam = swashFoam(sw, sm, psg);
  beach = mix(beach, mix(P_foamS, P_foam, 0.45 + 0.55 * psg), beachFoam * 0.92);

  // sea into beach at the shoreline
  float land = smoothstep(-0.02 * uVH, 0.004 * uVH, s);
  col = mix(col, beach, land);
  }

  // the foot of the sea is the coast's flat ground, exactly
  float foot = smoothstep(uSea - 0.42 * uVH, uSea - 0.05 * uVH, p.y);
  col = mix(col, uGround, foot);

  // ---------- the iris ----------
  // An octagon opening from the dais (the canvas's centre), its shape and timing from irisLook(): a crisp point
  // with a bloom of water-light, a rim like the cut edge of a sheet above the sea (a soft bright bevel, a faint
  // shadow on the water just inside it), softening as it grows; the reading room's amber breathing once round it.
  vec2 cq = sc - hv;
  float a = max(uIrisA, 0.0);
  float d = octagon(cq, a);                                            // < 0 inside
  float soft = max(uIrisSoft, 0.3);
  float ap = 1.0 - smoothstep(-soft, soft, d);
  float inD = max(-d, 0.0);
  float shadowW = 6.0 + 0.05 * a;
  float shade = 1.0 - 0.3 * uIrisShadow * exp(-inD / shadowW) * ap;
  float bevW = 0.6 * soft + 0.8;
  float bz = (d + 0.9 * soft) / bevW;                                 // (pow of a negative base is undefined)
  float bev = exp(-bz * bz) * uIrisBevel;
  float outD = max(d, 0.0);
  float bloom = uIrisBloom * exp(-outD / (0.02 * uVH + 0.6 * a)) * 0.45;
  float glow = uIrisGlow * exp(-outD / (0.10 * uVH + 0.25 * a));
  vec3 lightW = mix(P_turq, P_foam, 0.45);                             // the water-light of the first point
  vec3 outC = col * shade * ap + P_sky * 0.22 * bev + (lightW * bloom + P_amber * glow) * (1.0 - ap);
  float ir1 = step(0.5, uIrisFull);
  outC = mix(outC, col, ir1);

  if (uDebug > 0.5) outC = vec3(film, wetness, edgeFoam) * step(-0.05 * uVH, s);
  if (uDebug > 7.5) outC = dbgSw;
  if (uDebug > 1.5) outC = vec3(aer, sim.r, sim.g);
  if (uDebug > 2.5) outC = vec3(dense, fil, bubF);
  if (uDebug > 3.5) outC = vec3(laceA, veil, lace);
  if (uDebug > 4.5) outC = vec3(w.f, smoothstep(-0.1, 0.1, w.rock), clamp(h / 15.0, 0.0, 1.0));
  if (uDebug > 5.5) outC = vec3(w.brk, w.steep, aer);
  if (uDebug > 6.5) outC = vec3(0.5 + slope * 2.0, lam + 0.5);
  vec3 srgb = toSRGB(outC);
  vec2 dh = hash22(gl_FragCoord.xy + vec2(mod(uFrame, 64.0) * 17.0, mod(uFrame, 61.0) * 29.0));
  float dz = (dh.x + dh.y - 1.0) / 255.0;
  srgb += dz * (1.0 - step(0.9999, foot));
  srgb = mix(srgb, uGroundS, step(0.9999, foot) * ir1);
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
  // long filaments: the zero-lines of warped noise, measured as true distance (|n| / |grad n|) so every
  // line has an even width and there are no blobs where the noise is merely small
  vec2 wf = vec2(fbm(uv, 4.0, 101.0, 4), fbm(uv, 4.0, 107.0, 4));
  vec2 qf = fract(uv + wf * 0.12);
  float ee = 0.5 / uSize.x;
  float n1 = gnoise(qf * 16.0, 16.0, 111.0);
  vec2 g1 = vec2(gnoise((qf + vec2(ee, 0.0)) * 16.0, 16.0, 111.0) - n1, gnoise((qf + vec2(0.0, ee)) * 16.0, 16.0, 111.0) - n1) / ee;
  float d1 = abs(n1) / max(length(g1), 1e-3);                       // in uv units
  vec2 qf2 = fract(qf + 0.3);
  float n2 = gnoise(qf2 * 37.0, 37.0, 113.0);
  vec2 g2 = vec2(gnoise((qf2 + vec2(ee, 0.0)) * 37.0, 37.0, 113.0) - n2, gnoise((qf2 + vec2(0.0, ee)) * 37.0, 37.0, 113.0) - n2) / ee;
  float d2 = abs(n2) / max(length(g2), 1e-3);
  float lace2 = max(1.0 - smoothstep(0.0, 0.006, d1), 0.8 * (1.0 - smoothstep(0.0, 0.004, d2))) + fbm(qf, 40.0, 117.0, 2) * 0.08
              + (1.0 - smoothstep(0.0, 0.05, d1)) * 0.15;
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
