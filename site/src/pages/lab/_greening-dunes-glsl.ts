// Shaders for the Sahara dune field (lab: /lab/greening-dunes/). A 2.5D drawing, not a 3D scene: seven
// layers stacked from the lens back (the near face, the S-crested ridge, the worm's slot, the right ridge, the
// far left hump, the broad far hump, the farthest pale ridge), each a crest line with a lit sliver, a shaded
// slip face and line-drawn ripples that follow its face. The CPU writes each layer's crest, sliver and slip
// face per pixel column into a float texture (uProf); everything here is at the canvas's full resolution.
//
//  FIELD (once per size, in bands): the layers front to back, each pixel's coverage of a crest taken from its
//  signed distance to it, so every edge is anti-aliased; ripples are box-filtered periodic lines in the face's
//  own perspective (they converge on a vanishing point like his long-lens frames), so they never alias.
//  The worm's chunks (_greening-worm-glsl.ts) draw the trench, the swell, the back and the sinkhole.
//
//  COMPOSITE (every frame): the field plus the sand in the air: a brown veil off every crest, thickest over the
//  face under it and streaming downwind, its strength and gusts from the modelled record (see
//  _greening-dunes.ts), and the worm's sand. Dithered.

import { WORM_COMMON, WORM_FIELD, WORM_SAND } from './_greening-worm-glsl';

export const NS = 7;          // layers (slots)
export const ROWS = 20;       // profile rows: 2 per slot, then 14 (trench), 15 (the creature's dust), 16 and 17 (the
                              // far crests' plumes), 18 and 19 (breach: the back)

export const COMMON = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 grad2(vec2 i) { float a = hash12(i) * 6.2831853; return vec2(cos(a), sin(a)); }
// gradient noise in about [-1, 1]
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad2(i), f), b = dot(grad2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(grad2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), d = dot(grad2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return 1.4 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// periodic pulses [n, n + w) seen through a box filter fw wide (all in cycles): exact, so lines never alias
float boxI(float x, float w) { return floor(x) * w + min(fract(x), w); }
float pulse(float x, float w, float fw) { fw = max(fw, 1e-4); return (boxI(x + 0.5 * fw, w) - boxI(x - 0.5 * fw, w)) / fw; }
`;

const PROF = /* glsl */ `
uniform highp sampler2D uProf;
uniform vec2 uRes;
uniform float uK;            // canvas height / 1200
uniform int uKind;           // 0 off, 1 sign (the travelling crest), 2 breach (the back), 3 maw (the sinkhole)
vec4 P(int row, int ix) { return texelFetch(uProf, ivec2(ix, row), 0); }
`;

export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// ---------------------------------------------------------------------------------------------------
// FIELD
// ---------------------------------------------------------------------------------------------------
export const FIELD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
out vec4 oCol;
${PROF}
uniform vec4 uTone[${NS}];   // lit tone, slip tone, haze, unused (tones are places on the ramp, 0..1)
uniform vec4 uRip[${NS}];    // ripples: the face's horizon y px, vanishing x px, K, contrast
uniform vec4 uRip2[${NS}];   // mean crest y px, follow depth px, warp, share left in shade
uniform vec3 uPal[11];
uniform vec3 uSkyTop[6];
uniform vec3 uSkyLow[6];
uniform float uSkyLowY;
uniform vec3 uHaze;
uniform vec3 uLight;         // toward the sun, screen axes (x right, y up, z toward the viewer)
uniform int uDebug;
${COMMON}
${WORM_COMMON}

vec3 palette(float s) {
  s = clamp(s, 0.0, 1.0) * 10.0;
  int i = int(min(floor(s), 9.0));
  return mix(uPal[i], uPal[i + 1], s - float(i));
}

vec3 skyCol(float x, float yd) {
  float u = clamp(x / uRes.x, 0.0, 1.0) * 5.0;
  int i = int(min(floor(u), 4.0));
  float f = u - float(i);
  vec3 top = mix(uSkyTop[i], uSkyTop[i + 1], f);
  vec3 low = mix(uSkyLow[i], uSkyLow[i + 1], f);
  return mix(top, low, smoothstep(0.0, 1.0, clamp(yd / uSkyLowY, 0.0, 1.0)));
}

float ripProfile(float p, float wd, float fw) {
  float lee = pulse(p, 0.34, fw) - 0.34;
  float line = pulse(p, wd, fw) - wd;
  float crest = pulse(p - 0.72, 0.2, fw) - 0.2;
  return -0.45 * lee - 0.8 * line + 0.55 * crest;
}

// ripples as lines: the dark lee of each ripple and the lit crest beside it. phi = K (x - xv) / (y - y0)
// is a set of lines converging on (xv, y0), spaced as a plane's ripples are in perspective; near the crest the
// lines are bent to follow it. tear > 0 breaks and twists them (the travelling crest). (x, yd) may be a warped
// point (the maw drags the ripples round it): gRipJx, gRipJy are its change per screen px, for the filter.
vec2 gRipJx = vec2(1.0, 0.0), gRipJy = vec2(0.0, 1.0);
float rippleTone(int i, float x, float yd, float d, float crestY, float tear) {
  vec4 r = uRip[i], r2 = uRip2[i];
  float bend = (crestY - r2.x) * exp(-max(d, 0.0) / max(r2.y, 1.0));
  float den = yd - bend - r.x;
  if (den < 8.0) return 0.0;
  float ax = x - r.y;
  float phi = r.z * ax / den;
  vec2 g = vec2(r.z / den, -r.z * ax / (den * den));
  g = vec2(dot(gRipJx, g), dot(gRipJy, g));
  float gl = length(g);
  float lam = 1.0 / gl;                          // spacing, px
  float vis = smoothstep(2.4, 4.6, lam);
  if (vis <= 0.0) return 0.0;
  float psi = r.z * uRes.x / den;                // along the lines, in ripple spacings
  vec2 q = vec2(phi, psi);
  float sd = float(i) * 3.17;
  float warp = r2.z * (1.15 * gnoise(q * vec2(0.2, 0.06) + sd) + 0.4 * gnoise(q * vec2(0.55, 0.17) + sd + 7.0));
  // torn: the ripples broken along tear lines, each piece shifted against the next, a gap at each tear
  float tearGap = 1.0;
  if (tear > 0.0) {
    // torn: the ripples (the same set as the ridge's in front, carried on over the swell) broken into pieces
    // along tears that cross them, nearly upright on the screen; each piece shifted and turned a little against
    // its neighbours, the ripples gone along each tear
    float tn = 2.2 * gnoise(vec2(x / (120.0 * uK), yd / (480.0 * uK)) + 11.0) + 0.55 * gnoise(vec2(x / (36.0 * uK), yd / (150.0 * uK)) + 4.0);
    float pc = floor(tn);
    float hp = hash11(pc * 7.31 + 3.0) - 0.5;
    warp += tear * (0.5 * pc + 0.6 * hp + 0.5 * hp * x / max(lam, 1.0));
    tearGap = mix(1.0, smoothstep(0.05, 0.4, 1.0 - abs(fract(tn) - 0.5) * 2.0), tear);
  }
  float p1 = phi + warp;
  float p2 = phi * 1.07 + 0.43 + warp * 0.8 + 0.5 * gnoise(q * vec2(0.3, 0.09) + sd + 2.0);
  float m = smoothstep(-0.1, 0.1, gnoise(q * vec2(0.085, 0.03) + sd + 5.0));
  float fw = gl * 1.25;
  // each ripple: its lee in shade (a third of it), a crisp dark line where the lee starts, a lit crest
  float wd = clamp(1.3 * uK / lam, 0.06, 0.3);
  float t1 = ripProfile(p1, wd, fw);
  float t2 = ripProfile(p2, wd, fw);
  float t = mix(t1, t2, m);
  // patches where the ripples stand out more and less, as they do in his frames
  float patchy = 0.6 + 0.55 * smoothstep(-0.5, 0.6, gnoise(q * vec2(0.05, 0.02) + sd + 21.0));
  float con = r.w * patchy * (0.55 + 0.45 * smoothstep(5.0, 13.0, lam));
  if (tear > 0.0) con *= tearGap * (1.0 + 0.6 * tear);
  return t * vis * con;
}

${WORM_FIELD}

vec3 shadeGround(int i, float x, float yd, int ix, vec4 A) {
  vec4 B = P(2 * i + 1, ix);
  vec4 tn = uTone[i];
  float d = yd - A.x;                            // px under the crest
  float band = max(A.z, 0.0), slip = A.w;   // a negative band marks a soft crest (see main)
  float lit = tn.x + B.z, shade = tn.y;
  // the sliver of lit stoss face above the brink, brightest at the crest
  float past = clamp(d - band + 0.5, 0.0, 1.0);
  float sliver = lit + tn.w * (0.4 + 0.6 * (1.0 - clamp(d / max(band, 1.0), 0.0, 1.0)));
  // under the brink: the slip face, darkest just under it, then its apron opening into the lit face
  float ds = max(d - band, 0.0);
  float apron = max(slip * 0.8, 14.0 * uK);
  float inShade = (1.0 - smoothstep(slip * 0.8, slip + apron, ds)) * smoothstep(0.0, 5.0 * uK, slip);
  float slipTone = shade + 0.07 * smoothstep(0.0, slip + 1.0, ds);
  float face = mix(lit, slipTone, inShade);
  face -= 0.05 * inShade * exp(-ds / (3.0 * uK));
  float s = mix(sliver, face, past);
  // a trough in shade lower down the face (the S-crested ridge's left half)
  bool swell = i == 2 && (uKind == 1 || uKind == 2);
  if (!swell && B.w > 0.0 && B.y > 1.0) {
    float z = (d - B.y) / (0.55 * B.y + 28.0 * uK);
    s -= B.w * exp(-z * z) * past;
  }
  // broad swells and hollows across the face
  s += 0.03 * gnoise(vec2(x, yd) / (vec2(300.0, 110.0) * uK) + float(i) * 7.3);
  float ripMul = mix(1.0, uRip2[i].w, inShade * past);
  float tear = 0.0;
  if (uKind >= 1 && i <= 1) s = trenchTone(x, yd, ix, s, shade, ripMul);
  if (swell) { tear = B.w; s = swellTone(x, yd, d, s, B.w); }
  // maw: the ground round the hole tilts in toward it, and its ripples are dragged in and round
  vec2 rp = vec2(x, yd);
  if (uKind == 3 && i <= 1) {
    s += sinkSag(rp);
    vec2 w0 = sinkWarp(rp);
    gRipJx = sinkWarp(rp + vec2(1.0, 0.0)) - w0;
    gRipJy = sinkWarp(rp + vec2(0.0, 1.0)) - w0;
    rp = w0;
  }
  s += ripMul * rippleTone(i, rp.x, rp.y, d, A.x, tear);
  gRipJx = vec2(1.0, 0.0); gRipJy = vec2(0.0, 1.0);
  vec3 c = palette(s);
  vec3 hz = mix(skyCol(x, yd), uHaze, 0.45);
  return mix(c, hz, tn.z);
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  int ix = int(fc.x);
  float x = fc.x;
  float yd = uRes.y - fc.y;
  vec3 col = vec3(0.0);
  float T = 1.0;
  float backVis = 0.0;         // ?debug=4: where the back shows (for measuring how much of it the sand veils)
  for (int i = 0; i < ${NS}; i++) {
    float cov;
    vec3 c;
    if (i == 3 && uKind == 2) {
      // breach: the back, behind the swell's slumped near lip
      cov = backCover(yd, ix);
      if (cov <= 0.0) continue;
      backVis = T * cov;
      c = shadeBack(x, yd, ix);
      c = mix(c, mix(skyCol(x, yd), uHaze, 0.45), uTone[3].z);
    } else {
      vec4 A = P(2 * i, ix);
      cov = clamp((yd - A.x) * inversesqrt(1.0 + A.y * A.y) + 0.5, 0.0, 1.0);
      if (cov <= 0.0) continue;
      c = shadeGround(i, x, yd, ix, A);
      // a soft crest (a rounded shoulder, no edge): at the crest it takes the face behind it, fading to its own
      if (i == 0 && A.z < -0.5) {
        float d0 = yd - A.x;
        float m = 1.0 - smoothstep(0.0, -A.z, d0);
        if (m > 0.0) {
          vec4 A1 = P(2, ix);
          if (yd > A1.x) c = mix(c, shadeGround(1, x, yd, ix, A1), m);
        }
      }
    }
    col += T * cov * c;
    T *= 1.0 - cov;
    if (T < 0.003) break;
  }
  col += T * skyCol(x, yd);
  // maw: the near face opens
  if (uKind == 3) col = sinkHole(vec2(x, yd), col);
  // sand grain, finer than a pixel, on the sand only
  float g = hash12(fc * 1.37 + 3.1) + hash12(fc * 0.71 + 9.7) - 1.0;
  col *= 1.0 + 0.022 * g * (1.0 - T);
  col += (hash12(fc + 17.17) + hash12(fc * 1.13 + 41.0) - 1.0) / 255.0;
  oCol = uDebug == 4 ? vec4(backVis, 0.0, 0.0, 1.0) : vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------------------------------
// COMPOSITE (every frame)
// ---------------------------------------------------------------------------------------------------
export const COMPOSITE = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
out vec4 oCol;
${PROF}
uniform sampler2D uCol;
uniform float uT;
uniform float uGust;         // 0..1, the record's gust process now
uniform float uFluxMean;     // sand moved at the mean wind, as a share of the gust's
uniform vec4 uVeil[${NS}];   // speed px/s (to the left), plume height px, face depth px, strength
uniform vec4 uVeil2[${NS}];  // streak length px, streak height px, lean (columns per px of rise), dust speed px/s
uniform vec3 uVeilC;         // the airborne sand over the faces (sampled from his frame)
uniform vec3 uVeilSky;       // the same sand against the sky
uniform vec3 uVeilLit;       // thin sand over a face, lit
uniform vec3 uLight;
uniform int uDebug;
${COMMON}
${WORM_COMMON}
${WORM_SAND}

float flux(float k) { return mix(uFluxMean, 1.0, k); }
float gClump = 0.0;          // how dense the sand is in the last veil sampled (its dense clumps are darker)

float coverAt(int i, float x, float yd, int ix) {
  if (i == 3 && uKind == 2) return backCover(yd, ix);
  vec4 A = P(2 * i, ix);
  return clamp((yd - A.x) * inversesqrt(1.0 + A.y * A.y) + 0.5, 0.0, 1.0);
}

// the sand off crest i at this pixel: above the crest a plume carried downwind; under it a veil hugging the
// face, thickest where there is a slip face. Continuous across the crest line (both are 1 at the crest).
float sandVeil(int i, float x, float yd, int ix, float t) {
  vec4 vp = uVeil[i], vp2 = uVeil2[i];
  if (vp.w <= 0.0) return 0.0;
  vec4 A = P(2 * i, ix);
  float s = yd - A.x;
  float depth = vp.z + 1.2 * A.w;
  if (s < -vp.y * 5.0 || s > depth * 4.0) return 0.0;
  float src, env;
  if (s < 0.0) {
    float h = -s;
    int jx = clamp(ix + int(vp2.z * h), 0, int(uRes.x) - 1);
    vec4 Aj = P(2 * i, jx);
    float h2 = Aj.x - yd;
    src = P(2 * i + 1, jx).x;
    env = exp(-max(h2, 0.0) / vp.y);
  } else {
    src = P(2 * i + 1, ix).x;
    env = exp(-s / depth);
  }
  if (src <= 0.0) return 0.0;
  float sp = vp.x;
  // streaks long along the wind, thin across it, moving with it; on the face they also slide down
  // over the face the sand hangs in clumps; over the crest it streams in thinner streaks
  bool above = s < 0.0;
  // soft clouds of sand drifting downwind, longer along the wind than across it
  float lx = vp2.x * (above ? 1.4 : 1.0), ly = vp2.y * (above ? 0.6 : 1.0);
  vec2 q = vec2((x + sp * t) / lx, (yd - 0.1 * sp * t * step(0.0, s)) / ly);
  q += 0.35 * vec2(gnoise(q * 0.5 + vec2(float(i) * 1.7, t * 0.12)), gnoise(q * 0.5 + vec2(5.2 + float(i), -t * 0.1)));
  float n = 0.5 * gnoise(q + float(i) * 4.1) + 0.24 * gnoise(q * 2.03 + 3.7) + 0.1 * gnoise(q * 4.1 + 9.1);
  // and streaks drawn out along the wind, finer than the clouds
  n += 0.32 * gnoise(vec2(q.x * 0.55, q.y * 3.2) + 17.0) + 0.12 * gnoise(vec2(q.x * 1.3, q.y * 7.0) + 5.0);
  // gusts: the record's swell over the whole field, and cells of it travelling downwind
  float cell = gnoise(vec2((x + 0.7 * sp * t) / (vp2.x * 5.0), float(i) * 2.3 + t * 0.08));
  float k = clamp(uGust * 0.85 + 0.6 * cell, 0.0, 1.0);
  // the record's mean wind gives his frames' veil; gusts thicken it (transport ~ (u - ut)(u + ut)^2)
  float sm = sqrt(uFluxMean);
  float q2 = 0.7 + 0.55 * (sqrt(flux(k)) - sm) / (1.0 - sm);
  float billow = smoothstep(-0.6, 0.6, n);
  gClump = smoothstep(-0.45, 0.45, n);
  return clamp(vp.w * src * env * q2 * (0.55 + 0.45 * billow) * (above ? 0.55 : 1.0), 0.0, 0.85);
}

// the far crests' veil (off, maw): sand lifted off the crest and carried downwind, the sign's plume at about half
// its strength (the same streaks and billows as dustRibbon(), on a ribbon per column off this crest: rows 16, 17,
// centre, half height, strength), and the sand running on across the face under it in streaks drawn out along
// the wind. Both ride the wind and gust: the record's swell over the whole field, and gust fronts running along
// the crests faster than the sand.
vec3 farVeil(vec3 col, int i, float x, float yd, int ix, float t, float w) {
  vec4 Rb = P(i == 5 ? 16 : 17, ix);
  vec4 A = P(2 * i, ix);
  float src = P(2 * i + 1, ix).x;
  float s = yd - A.x;
  float z = (yd - Rb.x) / max(Rb.y, 1.0);
  float rib = i == 1 ? 0.0 : Rb.z * exp(-z * z);      // the S-crested ridge: only the sand across its lee face
  float faceK = i == 1 ? 0.75 : 1.3;
  float face = s > 0.0 ? min(1.0, faceK * src) * exp(-s / (1.3 * uVeil[i].z + 1.2 * A.w)) : 0.0;
  if (rib + face < 0.003) return col;
  float sp = uVeil2[i].w;
  float cell = gnoise(vec2((x + 0.6 * sp * t) / (650.0 * uK), float(i) * 2.3 + 0.11 * t));
  float k = clamp(uGust * 0.85 + 0.75 * cell, 0.0, 1.0);
  float sm = sqrt(uFluxMean);
  float g = 0.5 + 0.7 * (sqrt(flux(k)) - sm) / (1.0 - sm);
  float front = smoothstep(-0.15, 0.45, gnoise(vec2((x + 1.4 * sp * t) / (360.0 * uK), float(i) * 3.1 + 0.22 * t)));
  g *= 0.6 + 0.75 * front;
  // across the face: streaks running down it as they go, dense ones darker than the face, thin ones lit
  if (face > 0.003) {
    float X = x + sp * t;
    vec2 q = vec2(X / (150.0 * uK), (yd + 0.16 * X) / (11.0 * uK));
    // the streaks boil as they go: their shape changes within a second or two, not only their place
    q += vec2(0.6 * gnoise(q * vec2(0.3, 0.22) + vec2(float(i), 0.45 * t)), 0.8 * gnoise(q * vec2(0.3, 0.2) + vec2(5.0 + float(i), -0.4 * t)));
    float n = streakN(q) + 0.3 * gnoise(vec2(q.x * 0.4, q.y * 2.6) + vec2(13.0, 0.3 * t));
    float dens = face * g * (0.22 + 0.9 * smoothstep(-0.5, 0.55, n));
    vec3 faceC = mix(uVeilLit * 1.06, uVeilC * 0.86, smoothstep(-0.25, 0.45, n));
    col = mix(col, faceC, clamp(dens, 0.0, 0.7) * w);
  }
  // the plume off the crest
  if (rib > 0.003) {
    float X = x + 0.8 * sp * t;
    vec2 q = vec2(X / (170.0 * uK), (yd + 0.12 * X) / (30.0 * uK));
    q += 0.6 * vec2(gnoise(q * vec2(0.3, 0.5) + vec2(3.0 + float(i), t * 0.3)), gnoise(q * vec2(0.3, 0.5) + vec2(8.0, -t * 0.26)));
    float n = streakN(q) + 0.35 * gnoise(vec2(q.x * 0.5, q.y * 3.0) + vec2(11.0, 0.25 * t));
    float billow = 0.35 + 0.85 * smoothstep(-0.45, 0.55, n);
    float dens = 0.68 * rib * billow * g;
    vec3 dc = mix(mix(uVeilSky, uVeilC, 0.35), uVeilC, smoothstep(0.0, 0.6, n) * 0.6);
    col = mix(col, dc, clamp(dens, 0.0, 1.0) * 0.8 * w);
  }
  return col;
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  int ix = int(fc.x);
  float x = fc.x;
  float yd = uRes.y - fc.y;
  vec3 col = texelFetch(uCol, ivec2(fc), 0).rgb;
  if (uDebug == 1 || uDebug == 4) { oCol = vec4(col, 1.0); return; }
  float cov[${NS}];
  float w[${NS}];
  float acc = 1.0;
  for (int i = 0; i < ${NS}; i++) { cov[i] = coverAt(i, x, yd, ix); w[i] = acc; acc *= 1.0 - cov[i]; }
  // far to near, each veil over what is behind it, hidden by what is in front of it
  for (int i = ${NS - 1}; i >= 0; i--) {
    if (w[i] < 0.003) continue;
    if (i == 3 && uKind == 2) continue;            // breach: the back's sand is drawn with the swell's near lip
    if (i == 2 && uKind == 2) col = backSand(col, x, yd, ix, uT, w[i], uVeil[2].x);
    if (i == 2 && (uKind == 1 || uKind == 2)) col = dustRibbon(col, x, yd, ix, uT, w[i], uVeil[2].x);
    if ((uKind == 0 || uKind == 3) && (i == 4 || i == 5)) { col = farVeil(col, i, x, yd, ix, uT, w[i]); continue; }
    if ((uKind == 0 || uKind == 3) && i == 1) col = farVeil(col, 1, x, yd, ix, uT, w[1]);
    float a = sandVeil(i, x, yd, ix, uT);
    if (a <= 0.0) continue;
    vec4 A = P(2 * i, ix);
    // over the face: thin sand lit by the sun, dense clumps darker; against the sky a paler brown
    vec3 faceC = mix(uVeilLit, uVeilC, gClump);
    vec3 vc = mix(uVeilSky, faceC, smoothstep(-8.0 * uK, 8.0 * uK, yd - A.x));
    col = mix(col, vc, a * w[i]);
  }
  // maw: sand pouring into the hole, dust rising out of it (it is in the nearest face: nothing hides it)
  if (uKind == 3) col = sinkSand(col, vec2(x, yd), uT);
  col += (hash12(fc + fract(uT * 7.13) * 91.0) + hash12(fc * 1.31 + 5.0) - 1.0) / 255.0;
  oCol = vec4(col, 1.0);
}
`;
