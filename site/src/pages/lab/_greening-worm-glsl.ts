// Shaders for the worm's three states (lab: /lab/greening-dunes/?worm=sign|breach|maw). What each state writes
// into the profile texture is in _greening-worm.ts; these chunks are spliced into the field's two passes in
// _greening-dunes-glsl.ts, which supplies P(row, ix), pulse(), gnoise(), hash11/12(), uK, uRes, uKind, uLight and,
// in the field pass, palette() and uTone[]; in the composite pass uVeil*, uVeilC/Sky/Lit and uT.
//
//   sign    trenchTone() and swellTone() (the trench through the faces it crossed; the swell's own face)
//   breach  backCover() and shadeBack() (the plated back in slot 3, behind the swell's slumped near lip), and in
//           the composite backSand() (sheets off its near side, sand off its far side) and its dust ribbon
//   maw     sinkWarp() and sinkSag() (the ground round the hole), sinkHole() (the hole itself), and in the
//           composite sinkSand() (sand pouring in, dust rising out)

// ---------------------------------------------------------------------------------------------------
// both passes
// ---------------------------------------------------------------------------------------------------
export const WORM_COMMON = /* glsl */ `
uniform vec4 uSink;          // maw: the hole's centre x, y (from the top), semi-axes a, b (px)
uniform vec4 uSink2;         // its throat's centre (in units of the semi-axes), the throat's radius, the plates' turn

float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), b = mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x);
  float c = mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), d = mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}

// breach, the back: row 18 its top (px), the top's slope, the near lip (px), its radius (px); row 19 how high it
// stands over the swell's crest, the sheets off its near side, the sand off its far side, its billows
float backCover(float yd, int ix) {
  vec4 K = P(18, ix);
  if (K.w <= 0.5 || P(19, ix).x <= 0.0) return 0.0;
  return clamp((yd - K.x) * inversesqrt(1.0 + K.y * K.y) + 0.5, 0.0, 1.0);
}

vec2 sinkE(vec2 p) { return (p - uSink.xy) / uSink.zw; }

// The funnel, in the hole's own units: circles that shrink toward the throat and slide toward the lens as they go
// down (we look into it over its near rim). s: 0 on the rim, 1 at the throat's edge, more inside the throat,
// negative outside. Solves |e - s et| = 1 - s (1 - rt) for s.
float sinkS(vec2 e) {
  vec2 et = uSink2.xy;
  float k = 1.0 - uSink2.z;
  float A = dot(et, et) - k * k;
  float B = 2.0 * k - 2.0 * dot(e, et);
  float C = dot(e, e) - 1.0;
  return (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
}

// a point's place in the hole: r (1 on the ragged rim), s, and rv, its offset from the funnel's axis at its depth
struct Fun { float r; float s; vec2 rv; };
Fun sinkAt(vec2 p) {
  vec2 e = sinkE(p);
  float r = length(e);
  vec2 cs = e / max(r, 1e-5);
  // the rim is broken by slumps: periodic round it, so there is no seam
  float rag = 0.045 * gnoise(cs * 1.7 + 3.0) + 0.022 * gnoise(cs * 4.6 + 7.0) + 0.01 * gnoise(cs * 11.0 + 1.0);
  vec2 er = e / (1.0 + rag);
  Fun F;
  F.r = length(er);
  F.s = sinkS(er);
  F.rv = er - F.s * uSink2.xy;
  return F;
}
`;

// ---------------------------------------------------------------------------------------------------
// the field pass (once per size)
// ---------------------------------------------------------------------------------------------------
export const WORM_FIELD = /* glsl */ `
uniform float uBandX[10];    // breach: the back's band edges, px from the left, left to right

// ---- sign (and breach): the trench through the faces it crossed -------------------------------------
// returns the tone; ripMul takes the ripples out of the trench
float trenchTone(float x, float yd, int ix, float s, float shadeT, inout float ripMul) {
  vec4 E = P(14, ix);
  if (E.w <= 0.0 || E.z <= 0.5) return s;
  float inv = inversesqrt(1.0 + E.y * E.y);
  float a = (yd - E.x) * inv / E.z;
  // the collapsed edges are ragged
  float rag = 0.14 * gnoise(vec2(x / (E.z * 2.2), 3.0)) + 0.04 * gnoise(vec2(x / (E.z * 0.8), 7.0));
  float ar = a + rag;
  if (abs(ar) > 1.8) return s;
  float px = E.z;                               // px per unit across
  float w = E.w;
  float t = s;
  // the far wall faces the lens and away from the sun: in shade; the near wall faces up: lit
  float upperWall = smoothstep(-1.05, -0.92, ar) * (1.0 - smoothstep(-0.25, -0.05, ar));
  float floorZ = smoothstep(-0.25, -0.05, ar) * (1.0 - smoothstep(0.25, 0.42, ar));
  float lowerWall = smoothstep(0.25, 0.42, ar) * (1.0 - smoothstep(0.92, 1.04, ar));
  // slump tongues down the shaded wall
  float slump = smoothstep(0.1, 0.5, gnoise(vec2(x / (px * 0.45), 1.3)));
  t = mix(t, shadeT + 0.03 + 0.05 * slump * smoothstep(-0.7, -0.2, ar), upperWall * w);
  t = mix(t, shadeT + 0.12 + 0.05 * gnoise(vec2(x, yd) / (px * 0.5)), floorZ * w);
  t = mix(t, s + 0.07, lowerWall * w);
  // levees of pushed sand: lit crests, a fine dark line on their outer side
  float lu = exp(-pow((ar + 1.06) * px / (1.5 * uK), 2.0));
  float ll = exp(-pow((ar - 1.05) * px / (1.7 * uK), 2.0));
  float ou = exp(-pow((ar + 1.25) * px / (1.8 * uK), 2.0));
  float ol = exp(-pow((ar - 1.28) * px / (2.0 * uK), 2.0));
  float floorLine = exp(-pow((ar + 0.12) * px / (1.4 * uK), 2.0));
  t += w * (0.12 * lu + 0.13 * ll - 0.09 * ou - 0.10 * ol - 0.08 * floorLine);
  ripMul *= 1.0 - w * (1.0 - smoothstep(1.0, 1.5, abs(ar)));
  return t;
}

// ---- sign (and breach): the travelling crest's own face -------------------------------------------
// avalanche streaks down from its torn crest, tension cracks along it
float swellTone(float x, float yd, float d, float s, float dist) {
  float H = uRes.y;
  float fall = exp(-d / (0.05 * H));
  float sN = gnoise(vec2(x / (5.5 * uK), d / (70.0 * uK))) + 0.5 * gnoise(vec2(x / (2.4 * uK), d / (30.0 * uK)) + 4.0);
  s += dist * fall * (0.07 * smoothstep(0.3, 0.75, sN) - 0.08 * smoothstep(0.3, 0.75, -sN));
  // two broken cracks running along the face just under the crest: dark hairline over a lit edge
  for (int c = 0; c < 2; c++) {
    float dc = (c == 0 ? 0.012 : 0.026) * H + 6.0 * uK * gnoise(vec2(x / (90.0 * uK), float(c) * 5.0));
    float on = smoothstep(0.0, 0.35, gnoise(vec2(x / (60.0 * uK), float(c) * 9.0 + 2.0)));
    float l = exp(-pow((d - dc) / (1.1 * uK), 2.0));
    float l2 = exp(-pow((d - dc - 2.0 * uK) / (1.2 * uK), 2.0));
    s += dist * on * (-0.16 * l + 0.08 * l2);
  }
  return s;
}

// ---- breach: the back ------------------------------------------------------------------------------
// drawn as the dunes are, with line and light: a lit top turning away into a shaded side, and nine large bands,
// each one's left edge a raised lip catching the sun (a crisp lit line) and its right end in the shadow of the
// next band's lip (a dark gap). The rings bow toward the tail as they come round toward the lens.
vec3 shadeBack(float x, float yd, int ix) {
  vec4 K = P(18, ix);
  float top = K.x, sl = K.y, lipY = K.z, R = K.w;
  float dl = max(yd - top, 0.0);
  float c = clamp(1.0 - dl / R, 0.0, 1.0);      // round the back from its top (1) to its side facing the lens (0)
  float sn = sqrt(max(1.0 - c * c, 0.0));
  float inv = inversesqrt(1.0 + sl * sl);
  vec3 n = vec3(sl * inv * c, inv * c, sn);
  float lam = max(dot(n, uLight), 0.0);
  vec4 tn = uTone[3];
  float s = tn.y + (tn.x - tn.y) * smoothstep(0.1, 0.85, lam);
  // the rings lean as it rolls forward (right) and bow a little as they come round toward the lens
  float xb = x + 0.12 * R * sn - 0.35 * dl + 2.5 * uK * gnoise(vec2(yd / (45.0 * uK), x / (300.0 * uK)) + 5.0);
  float e0 = 0.0, e1 = 0.0, k = -1.0;
  for (int j = 0; j < 9; j++) {
    if (xb >= uBandX[j] && xb < uBandX[j + 1]) { e0 = uBandX[j]; e1 = uBandX[j + 1]; k = float(j); }
  }
  if (k >= 0.0) {
    float W = e1 - e0, px = xb - e0;
    // a shingle: its raised lip (a crisp lit line), its face turned up to the sun just behind the lip, then
    // rolling away into the shadow of the next band's lip, and the dark gap under that lip
    float litW = 4.0 * uK, gapW = 13.0 * uK;
    float rim = smoothstep(-0.6, 0.6, px) - smoothstep(litW - 0.6, litW + 0.6, px);
    float gap = smoothstep(W - gapW - 0.6, W - gapW + 0.6, px);
    float under = smoothstep(0.35 * W, W - gapW, px) * (1.0 - gap);
    float sunny = smoothstep(0.15, 0.7, lam);
    s += 0.08 * (hash11(k * 3.7 + 1.0) - 0.5);
    s += 0.1 * exp(-px / (22.0 * uK)) * (0.5 + 0.5 * sunny);
    s -= 0.2 * under * under;
    s += (0.3 + 0.2 * sunny) * rim;
    s = mix(s, tn.y - 0.09, 0.95 * gap);
  }
  // sand caked on it in patches, fine grain over all
  float streak = gnoise(vec2(x, yd) / (vec2(26.0, 14.0) * uK) + 9.0) + 0.5 * gnoise(vec2(x, yd) / (7.0 * uK) + 2.0);
  s += 0.04 * streak;
  // sand banked against it where it comes out of the torn lip
  float bank = smoothstep(lipY - top - 34.0 * uK, lipY - top, dl);
  s = mix(s, tn.y + 0.2 + 0.05 * streak, 0.7 * bank);
  return palette(s);
}

// ---- maw: the sinkhole -------------------------------------------------------------------------------
const float NPL = 7.0;        // plates in the iris
const float TAU = 6.2831853;
// the plates are uneven: their seams are spaced by a warped angle (monotone: its derivative stays over 0.25)
float plateA(float a) { return a + 0.12 * sin(3.0 * a + 0.7) + 0.05 * sin(5.0 * a + 2.1) + 0.02 * sin(7.0 * a + 4.0); }
float plateDA(float a) { return 1.0 + 0.36 * cos(3.0 * a + 0.7) + 0.25 * cos(5.0 * a + 2.1) + 0.14 * cos(7.0 * a + 4.0); }
float angDiff(vec2 a, vec2 b) { return atan(a.x * b.y - a.y * b.x, dot(a, b)); }
// the sun across the face, screen axes (y down): from the right and a little from the far side
vec2 faceSun() { return normalize(vec2(uLight.x, -0.25 * uLight.y)); }

// the ground round the hole: its ripples dragged in and round (sampled further out and turned, so near the rim
// they bend toward the hole and curl into it)
vec2 sinkWarp(vec2 p) {
  vec2 e = sinkE(p);
  float o = max(length(e) - 1.0, 0.0);
  float win = 1.0 - smoothstep(0.35, 0.85, o);
  float pull = 0.34 * exp(-o / 0.22) * win;
  float sw = -0.55 * exp(-o / 0.3) * win;
  float c = cos(sw), s = sin(sw);
  return uSink.xy + (mat2(c, s, -s, c) * e) * (1.0 + pull) * uSink.zw;
}
// and the ground tilting in toward the rim: lit where it faces the sun, shaded where it turns away
float sinkSag(vec2 p) {
  Fun F = sinkAt(p);
  if (F.r > 2.5) return 0.0;
  float o = max(F.r - 1.0, 0.0);
  vec2 rs = normalize(F.rv * uSink.zw + 1e-5);
  return exp(-o / 0.16) * (0.13 * dot(-rs, faceSun()) - 0.05) - 0.02 * exp(-o / 0.5);
}

// the hole: the near face broken open. Under the broken rim, steep walls of sand pouring in; low down, an iris of
// seven large plates of sand turning in to a dark throat. Each plate is a broad slab tilted toward the one before
// it (so each takes its own light), its leading edge raised over the next: a thick lit edge where that edge
// faces the sun, a wide dark gap and shadow where it turns away. The plates' tips cut the throat into a pinwheel;
// far down in the dark, a second ring of plates.
const float S_IRIS = 0.3;     // where the walls end and the plates begin (s)
vec3 sinkHole(vec2 p, vec3 ground) {
  Fun F = sinkAt(p);
  if (F.r > 1.1) return ground;
  Fun Fx = sinkAt(p + vec2(1.0, 0.0)), Fy = sinkAt(p + vec2(0.0, 1.0));
  float dpx = (F.r - 1.0) / max(length(vec2(Fx.r - F.r, Fy.r - F.r)), 1e-5);   // px outside the rim
  float inside = clamp(0.5 - dpx, 0.0, 1.0);
  if (inside <= 0.0) return ground;
  vec4 tn = uTone[0];
  vec2 L2 = faceSun();
  float s = F.s;
  vec2 rv = F.rv;
  vec2 cs = rv / max(length(rv), 1e-5);
  vec2 rs = normalize(rv * uSink.zw + 1e-6);         // outward from the funnel's axis, on screen (y down)
  float wl = dot(-rs, L2);                            // the wall faces inward: how it faces the sun
  float dsx = Fx.s - s, dsy = Fy.s - s;
  float pxS = 1.0 / max(length(vec2(dsx, dsy)), 1e-5);
  float depth = clamp(s, 0.0, 1.0);
  float far = smoothstep(-0.2, 0.7, -rs.y);           // the far wall, facing the lens

  // the walls: lit where they face the sun, darkening fast going down, streaked down the fall line by the sand
  // sliding in
  float wallT = mix(tn.y - 0.04, tn.x, 0.48 + 0.42 * wl) + 0.05 * far - 0.36 * smoothstep(0.0, S_IRIS, s);
  float st1 = vnoise3(vec3(cs * 36.0, s * 1.4)), st2 = vnoise3(vec3(cs * 14.0, s * 0.9) + 5.0);
  wallT += 0.06 * (st1 - 0.5) + 0.08 * (st2 - 0.5);
  // the brink: a lit lip on the far rim, a dark line under the near rim where the wall drops away from us
  float din = max(-dpx, 0.0);
  wallT += 0.2 * exp(-din / (2.4 * uK)) * far;
  wallT -= 0.22 * exp(-din / (3.0 * uK)) * smoothstep(0.0, 0.6, rs.y);

  // the plates
  float tw = uSink2.w;
  float th = atan(rv.y, rv.x);
  float a = th - tw * s;
  float pq = plateA(a) * NPL / TAU;
  vec2 gq = vec2(angDiff(rv, Fx.rv) - tw * dsx, angDiff(rv, Fy.rv) - tw * dsy) * plateDA(a) * NPL / TAU;
  float fq = max(length(gq), 1e-5);                   // plates per px here
  vec2 gdir = gq / fq;                                // toward the next plate, on screen
  float lit = dot(gdir, L2);                          // > 0: the step at each seam faces the sun
  float k = mod(floor(pq), NPL), f = fract(pq);
  float hk = hash11(k * 5.1 + 2.0);
  float fwp = 1.25 * fq;
  float edgeW = min((2.6 + 3.4 * max(lit, 0.0)) * uK * fq, 0.3);
  float gapW = min((4.0 + 14.0 * max(-lit, 0.0)) * uK * fq, 0.45);
  float edge = pulse(pq - 1.0 + edgeW, edgeW, fwp);   // each plate's raised leading edge
  float gap = pulse(pq, gapW, fwp);                    // the dark gap under it, and its shadow on the next plate
  float dI = clamp((s - S_IRIS) / (1.0 - S_IRIS), 0.0, 1.0);
  // a plate rises toward its leading edge: it faces back toward the plate before it, and pales as it rises
  float ps = mix(tn.y, tn.x, 0.48 + 0.3 * wl) - 0.18 * dI + 0.14 * dot(-gdir, L2) + 0.06 * (hk - 0.5);
  ps += 0.3 * (smoothstep(0.0, 0.85, f) - 0.5);
  // sand lying on them: drifts in the hollow where each comes out from under the one before, fine grain
  float grain = vnoise3(vec3(cs * 40.0, s * 3.0)) + 0.6 * vnoise3(vec3(cs * 110.0, s * 9.0) + 4.0) - 0.8;
  float driftP = smoothstep(0.55, 0.8, vnoise3(vec3(cs * 12.0, s * 2.0) + 9.0)) * (1.0 - smoothstep(0.1, 0.5, f));
  ps += 0.06 * grain * (1.0 - gap);
  ps = mix(ps, wallT + 0.1, 0.5 * driftP * (1.0 - gap));
  ps -= 0.1 * exp(-f / max(gapW * 2.5, 1e-3)) * (1.0 - gap);
  ps += (0.26 + 0.26 * max(lit, 0.0)) * edge;
  ps = mix(ps, tn.y - 0.13 - 0.05 * dI, 0.95 * gap);
  // the throat: cut by the plates' tips, each plate reaching further in toward its leading edge (a pinwheel)
  float sEnd = 1.0 + 0.12 * f;
  float tipD = (sEnd - s) * pxS;
  ps += 0.28 * exp(-pow(tipD / (2.0 * uK), 2.0)) * mix(0.3, 1.0, far);
  // the plates come out from under the sand pouring down the walls: a ragged line, sand drifted over their ends
  float lineS = S_IRIS + 0.035 * (vnoise3(vec3(cs * 9.0, 2.0)) - 0.5) + 0.02 * (vnoise3(vec3(cs * 31.0, 4.0)) - 0.5);
  float onPl = clamp((s - lineS) * pxS / (2.0 * uK) + 0.5, 0.0, 1.0);
  float drift = 1.0 - smoothstep(0.0, 0.07, s - lineS);
  ps = mix(ps, wallT + 0.06, 0.65 * drift * onPl);
  float t = mix(wallT, ps, onPl);
  // a dark crease where the sand meets the plates
  t -= 0.12 * exp(-pow((s - lineS) * pxS / (1.6 * uK), 2.0));
  vec3 c = palette(t);

  float tcov = clamp((s - sEnd) * pxS + 0.5, 0.0, 1.0);
  if (tcov > 0.0) {
    float dd = max(s - sEnd, 0.0) * pxS;              // px into the throat
    vec3 dark = vec3(0.065, 0.04, 0.015);
    vec3 tcol = mix(palette(0.03), dark, smoothstep(0.0, 20.0 * uK, dd));
    // a second ring of plates far down, turning the other way, barely caught by the light on its far side
    float a2 = th + 0.8 * tw * s + 1.3;
    float pq2 = plateA(a2) * 6.0 / TAU;
    float fq2 = max(fq * 6.0 / NPL, 1e-5);
    float e2 = pulse(pq2, min(2.4 * uK * fq2, 0.3), 1.25 * fq2);
    float ring2 = exp(-pow((dd - 20.0 * uK) / (13.0 * uK), 2.0)) * far;
    tcol += vec3(0.17, 0.105, 0.048) * e2 * ring2 + vec3(0.045, 0.027, 0.011) * ring2;
    c = mix(c, tcol, tcov);
  }
  return mix(ground, c, inside);
}
`;

// ---------------------------------------------------------------------------------------------------
// the composite pass (every frame): the creatures' sand. Uses P(), gnoise(), uT, uK, uVeilC, uVeilSky.
// ---------------------------------------------------------------------------------------------------
export const WORM_SAND = /* glsl */ `
float streakN(vec2 q) { return 0.55 * gnoise(q) + 0.3 * gnoise(q * vec2(2.3, 1.9) + 3.7) + 0.15 * gnoise(q * vec2(5.1, 3.7) + 9.1); }

// the creature's dust: a ribbon per column (row 15: centre, half height, strength), billowing downwind
vec3 dustRibbon(vec3 col, float x, float yd, int ix, float t, float w, float speed) {
  vec4 D = P(15, ix);
  if (D.z <= 0.0 || D.y <= 0.5) return col;
  float z = (yd - D.x) / D.y;
  float env = exp(-z * z);
  if (env < 0.002) return col;
  vec2 q = vec2((x + 0.8 * speed * t) / (170.0 * uK), (yd + 0.12 * (x + 0.8 * speed * t)) / (30.0 * uK));
  q += 0.6 * vec2(gnoise(q * vec2(0.3, 0.5) + vec2(3.0, t * 0.08)), gnoise(q * vec2(0.3, 0.5) + vec2(8.0, -t * 0.07)));
  float n = streakN(q) + 0.35 * gnoise(vec2(q.x * 0.5, q.y * 3.0) + 11.0);
  float billow = 0.35 + 0.85 * smoothstep(-0.45, 0.55, n);
  float dens = D.z * env * billow;
  vec3 dc = mix(mix(uVeilSky, uVeilC, 0.35), uVeilC, smoothstep(0.0, 0.6, n) * 0.6);
  return mix(col, dc, clamp(dens, 0.0, 1.0) * 0.8 * w);
}

// ---- breach: sand off the back ------------------------------------------------------------------
// w: how much nearer things leave visible at the depth of the swell's near lip
vec3 backSand(vec3 col, float x, float yd, int ix, float t, float w, float speed) {
  vec4 K = P(18, ix), Kx = P(19, ix);
  if (K.w <= 0.5) return col;
  float top = K.x, lipY = K.z, R = K.w;
  float dl = yd - top;
  vec3 lightSand = mix(uVeilC, vec3(0.87, 0.68, 0.44), 0.6);
  // off its far side: sand thrown over its top and falling away behind it, drawn out downwind, so its outline
  // is never a clean edge against the sky
  float hab = -dl;
  if (Kx.z > 0.0 && hab > -0.35 * R && hab < 1.4 * R) {
    float X = x + speed * t;
    vec2 q = vec2(X / (95.0 * uK), (yd + 0.16 * X) / (12.0 * uK));
    q += 0.5 * vec2(gnoise(q * 0.4 + vec2(0.0, 0.1 * t)), gnoise(q * 0.4 + vec2(4.0, -0.1 * t)));
    float n = streakN(q);
    float env = hab > 0.0 ? exp(-hab / (0.42 * R)) : exp(hab / (0.14 * R));
    float dens = Kx.z * env * (0.45 + 0.8 * smoothstep(-0.35, 0.5, n));
    vec3 sc = mix(lightSand, mix(uVeilSky, uVeilC, 0.6), 0.45 + 0.45 * smoothstep(-0.2, 0.6, n));
    col = mix(col, sc, clamp(dens, 0.0, 1.0) * 0.88 * w);
  }
  // off its near side: sheets of sand sliding down its flank, over the torn lip and on down the swell's face;
  // they part and rejoin along it and drift downwind as they fall
  float start = 0.45 * max(lipY - top, 0.0);
  float f = dl - start;
  if (Kx.y > 0.0 && f > 0.0) {
    float xs = x + 0.22 * f;
    float sheet = smoothstep(0.0, 0.35, gnoise(vec2(x / (85.0 * uK), 0.5 + 0.04 * t)) + 0.3 * gnoise(vec2(x / (28.0 * uK), 3.0)));
    float ph = sqrt(f / (4.0 * uK)) - 1.8 * t;
    float strand = 0.7 * gnoise(vec2(xs / (11.0 * uK), ph * 0.5)) + 0.3 * gnoise(vec2(xs / (4.0 * uK), ph * 1.1) + 3.0);
    float grow = 1.0 - exp(-f / (12.0 * uK));
    float fade = exp(-max(yd - lipY, 0.0) / (70.0 * uK));
    float dens = Kx.y * sheet * (0.5 + 0.5 * smoothstep(-0.5, 0.5, strand)) * grow * fade;
    vec3 sc = mix(lightSand, uVeilC, 0.35 * smoothstep(0.0, 0.7, -strand));
    col = mix(col, sc, clamp(dens, 0.0, 1.0) * 0.85 * w);
  }
  // its own dust: billows boiling up off it and carried downwind, shaded in their depths and lit on the side
  // toward the sun; they hide most of it, its top line everywhere, and leave the head end's bands in the clear
  float vis = max(lipY - top, 0.0);
  float hz = yd - (top + 0.3 * vis);
  float span = 0.45 * vis + 0.75 * R;
  float envB = exp(-pow(hz / span, 2.0));
  if (Kx.w > 0.0 && envB > 0.01) {
    float X = x + 0.9 * speed * t;
    vec2 q = vec2(X / (78.0 * uK), (yd + 0.1 * X) / (52.0 * uK));
    q += 0.4 * vec2(gnoise(q * 0.4 + vec2(1.0, 0.12 * t)), gnoise(q * 0.4 + vec2(7.0, -0.1 * t)));
    float n = 0.6 * gnoise(q) + 0.28 * gnoise(q * 2.1 + 3.3) + 0.12 * gnoise(q * 4.3 + 7.7);
    float nl = 0.6 * gnoise(q + vec2(0.14, -0.1)) + 0.28 * gnoise((q + vec2(0.14, -0.1)) * 2.1 + 3.3) + 0.12 * gnoise((q + vec2(0.14, -0.1)) * 4.3 + 7.7);
    float lit = clamp((n - nl) * 3.5, 0.0, 1.0);
    float billow = smoothstep(-0.38, 0.32, n);
    float dens = Kx.w * envB * billow;
    vec3 dc = mix(vec3(0.46, 0.3, 0.14), vec3(0.8, 0.62, 0.4), 0.25 + 0.75 * lit);
    col = mix(col, dc, clamp(dens, 0.0, 0.9) * w);
  }
  return col;
}

// ---- maw: sand pouring in, dust rising out ---------------------------------------------------------
vec3 sinkSand(vec3 col, vec2 p, float t) {
  Fun F = sinkAt(p);
  vec3 lightSand = mix(uVeilC, vec3(0.87, 0.68, 0.44), 0.6);
  vec2 L2 = normalize(vec2(uLight.x, -0.25 * uLight.y));
  // sand pouring in over the rim from every side and running down toward the throat, curling a little with the
  // plates; in tongues, each of fine strands
  if (F.s > -0.06 && F.s < 1.0) {
    vec2 cs = F.rv / max(length(F.rv), 1e-5);
    float a = atan(cs.y, cs.x) - 0.35 * uSink2.w * F.s;
    vec2 ca = vec2(cos(a), sin(a));
    float tongue = smoothstep(0.5, 0.66, vnoise3(vec3(ca * 2.6, 0.04 * t)) * 0.75 + vnoise3(vec3(ca * 7.0, 1.7)) * 0.25);
    // each tongue a soft sheet with a few streams in it, travelling down toward the throat
    float st = 0.7 * vnoise3(vec3(ca * 14.0, F.s * 2.6 - 0.8 * t)) + 0.3 * vnoise3(vec3(ca * 30.0, F.s * 4.5 - 1.2 * t) + 7.0);
    float strands = smoothstep(0.45, 0.68, st);
    float lip = smoothstep(-0.04, 0.0, F.s);
    float fall = lip * (1.0 - smoothstep(0.12, 0.5, F.s));
    float dens = tongue * strands * fall * 0.7;
    vec2 rs = normalize(F.rv * uSink.zw + 1e-6);
    // falling sand catches the sun: pale over the shaded walls, a little darker than the lit ones
    float wl = dot(-rs, L2);
    vec3 sc = mix(vec3(0.8, 0.62, 0.38), vec3(0.6, 0.4, 0.18), smoothstep(-0.2, 0.9, wl));
    col = mix(col, sc, clamp(dens, 0.0, 1.0));
  }
  // dust rising from the throat and carried off downwind (left), widening as it goes
  vec2 tc = uSink.xy + uSink2.xy * uSink.zw;
  float hg = tc.y - p.y;                          // px above the throat
  if (hg > -30.0 * uK) {
    float hh = max(hg, 0.0);
    // it rises out of the throat, then the wind takes it
    float ax = tc.x - 0.22 * hh - 0.0009 * hh * hh / uK;
    float half_ = 0.34 * uSink.z + 0.45 * hh;
    float z = (p.x - ax) / half_;
    float env = exp(-z * z) * smoothstep(20.0 * uK, 150.0 * uK, hg) * exp(-pow(hh / (380.0 * uK), 2.0));
    if (env > 0.002) {
      vec2 dir = normalize(vec2(-(0.22 + 0.0018 * hh / uK), -1.0));
      vec2 rel = p - tc;
      float al = dot(rel, dir), ac = dot(rel, vec2(-dir.y, dir.x));
      // billows, drawn out a little along it and carried along it; lit on the side toward the sun
      vec2 q = vec2((al - 45.0 * t) / (85.0 * uK), ac / (60.0 * uK));
      q += 0.4 * vec2(gnoise(q * 0.5 + vec2(2.0, 0.12 * t)), gnoise(q * 0.5 + vec2(6.0, -0.1 * t)));
      float n = 0.6 * gnoise(q) + 0.28 * gnoise(q * 2.1 + 3.3) + 0.12 * gnoise(q * 4.3 + 7.7);
      vec2 toSun = vec2(-dir.y, dir.x) * sign(dot(vec2(-dir.y, dir.x), vec2(1.0, -0.5))) * 0.15;
      vec2 ql = q + toSun;
      float nl = 0.6 * gnoise(ql) + 0.28 * gnoise(ql * 2.1 + 3.3) + 0.12 * gnoise(ql * 4.3 + 7.7);
      float lit = clamp((n - nl) * 3.0, 0.0, 1.0);
      float dens = 1.35 * env * (0.35 + 0.8 * smoothstep(-0.4, 0.45, n));
      // sunlit dust: paler than the shade it hangs over, darker than the lit sand and the sky
      vec3 dc = mix(vec3(0.6, 0.43, 0.24), vec3(0.5, 0.34, 0.17), smoothstep(0.1, 0.7, n));
      dc = mix(dc, vec3(0.82, 0.65, 0.43), 0.6 * lit);
      col = mix(col, dc, clamp(dens, 0.0, 0.8));
    }
  }
  return col;
}
`;
