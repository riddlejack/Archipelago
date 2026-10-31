// The exposure band under Untitled-8 (slot `exposure`; driven by _mountains.ts): a drawn waterfall in the blues and
// blacks of BlueMountainsLongExposure, water pouring over a stepped, fractured sandstone cliff, seen from in front and
// a little below.
//
// The scene is 3D (_mountains-falls-scene.ts): four tiers of blocky sandstone stepping toward the camera under a back
// wall, a gully on the right, a leaning slab, two boulders in front, the pool. The water's paths are solved from that
// rock: it runs along each tier's lip line to the notches, leaves each with its critical-flow speed and the sideways
// speed it brought, arcs out toward the camera, strikes the tier below (or the slab, or the pool) where the path meets
// it, boils there, and leaves by that tier's notches in new directions.
//
// Rendering (WebGL2): the rock is ray-marched once into a half-float buffer (colour, and the distance to it), a strip at
// a time before the band comes on screen; it carries the water's soft shadow and the pool's reflection of it. Each frame
// only the water is drawn: per pixel, the camera ray is intersected analytically with every stream's ballistic sheet
// (a quadratic in time of flight), with the boils and mist (ellipsoids) and the films on the tier tops, the hits are
// sorted by depth and composited front to back against the rock's distance, so water passes in front of what is behind
// it and behind what is in front. The water's texture lives in the stream's own coordinates: across (where on the
// launch width) and launch time, so it moves along the true path and stretches as the water accelerates. Spray off the
// impacts and beads off the edges are particles in 3D.
//
// The shutter: while the page moves, each frame is a 1/500 s instant (ropes, lumps, glitter, flying beads). When the
// visitor stops scrolling it opens: six frames a second, each a 1/15 s exposure (seven instants of the same field),
// averaged as a running mean in a half-float buffer, mean += (frame - mean) / n; silk at about nine seconds. Because rock
// is static and the composite is linear, the water buffer holds (light, transmittance) and the mean of those is the mean
// of the pictures. Scrolling again closes the shutter: a cross-dissolve back to the short shutter.
//
// Droplets on the glass: while the shutter is open, drops bead on the band, each a small lens; the pointer wipes them,
// exactly under it. Reduced motion and phones: the silk end state, still (ninety frames averaged once). Off screen:
// nothing runs; far away, the buffers are let go.
//
// Debug: ?exposure=short | open:3.0 | still; ?drops=12; ?falls=q0.5 (pin the water's resolution, a fraction of the canvas).

import {
  BOULDERS,
  CAM,
  G,
  GLSL_SCENE,
  GLSL_STREAM,
  camBasis,
  project,
  solve,
  streamPoint,
  streamVel,
  type Stream,
  type V3,
} from './_mountains-falls-scene';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** One stack frame's exposure (s), the stack's frame rate, the short shutter. */
const FRAME_S = 1 / 15;
const CAMERA_FPS = 6;
/** how long the page must be still before the shutter opens (ms), and how far it may drift while open (px) */
const STILL_MS = 600;
const JITTER_PX = 6;
const SHORT_S = 1 / 500;
/** instants per stack frame */
const FRAME_SAMPLES = 7;
/** the field's clock is wrapped (s) so texture coordinates keep their precision */
const T_WRAP = 600;
/** water pixels the first frame aims for; the governor steps down from there */
const WATER_PX = 1.1e6;
const MAXP = 6000;
/** rock strips: the rock is drawn this many rows at a time */
const ROCK_STRIPS = 24;

// --- the solved water, baked into the shaders as constants --------------------------------------------------------
const SOL = solve();
const STREAMS = SOL.streams;
/** films are drawn only where a tier top can be seen (below the eye) */
const FILMS = SOL.films.filter((f) => Math.max(f.a[1], f.b[1]) < CAM.o[1] - 0.3);
const BOILS = SOL.boils;
const NS = STREAMS.length;
const NF = Math.max(1, FILMS.length);
const NB = BOILS.length;
const num = (x: number) => {
  const s = (Math.round(x * 1e5) / 1e5).toString();
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
};
const vec4s = (rows: number[][]) => rows.map((r) => `vec4(${r.map(num).join(', ')})`).join(',\n  ');
const streamRows = STREAMS.flatMap((s) => [
  [...s.L, s.w0],
  [...s.e, s.k],
  [...s.Vp, s.ve],
  [...s.Ap, s.ae],
  [s.tEnd, s.h0, s.seed, s.kind === 'chute' ? 1 : 0],
]);
const filmRows = FILMS.length
  ? FILMS.flatMap((m, j) => [
      [...m.a, m.wa],
      [...m.b, m.wb],
      [m.Q, j * 1.37 + 0.4, 0, 0],
    ])
  : [[0, -99, 0, 0.1], [0, -99, 1, 0.1], [0, 0, 0, 0]];
const boilRows = BOILS.flatMap((b, j) => [
  [...b.p, b.w],
  [...b.r, b.mist + (b.on === 'pool' ? 2 : 0) + j * 0], // fractional mist strength; +2 on the pool
  [b.Q, b.v, j * 2.13 + 0.7, 0],
]);
const GLSL_WATER = `
const int NS = ${NS};
const int NF = ${FILMS.length};
const int NB = ${NB};
const vec4 ST[${NS * 5}] = vec4[${NS * 5}](
  ${vec4s(streamRows)}
);
const vec4 FI[${NF * 3}] = vec4[${NF * 3}](
  ${vec4s(filmRows)}
);
const vec4 BO[${NB * 3}] = vec4[${NB * 3}](
  ${vec4s(boilRows)}
);
// the overcast's light: from above and a little behind us
const vec3 LS = vec3(${num(-0.2 / Math.hypot(0.2, 0.8, 0.56))}, ${num(0.8 / Math.hypot(0.2, 0.8, 0.56))}, ${num(0.56 / Math.hypot(0.2, 0.8, 0.56))});
uniform vec3 uCamO, uCamF, uCamR, uCamU;
uniform float uTh, uAsp;
vec3 rayDir(vec2 ndc){ return normalize(uCamF + uCamR * (ndc.x * uTh * uAsp) + uCamU * (ndc.y * uTh)); }
int streamHit(int i, vec3 O, vec3 D, out vec3 h0, out vec3 h1){
  return hitStream(ST[i * 5], ST[i * 5 + 1], ST[i * 5 + 2], ST[i * 5 + 3], ST[i * 5 + 4].x, O, D, h0, h1);
}
vec2 hitEll(vec3 O, vec3 D, vec3 C, vec3 R){
  vec3 o = (O - C) / R; vec3 d = D / R;
  float a = dot(d, d), b = dot(o, d), c = dot(o, o) - 1.0;
  float h = b * b - a * c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2((-b - h) / a, (-b + h) / a);
}
`;

const VS_Q = `#version 300 es
in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// The rock, ray-marched once: long steps through the air on a cheap outer bound, short ones near the stone, then a
// bisection to the surface. Lit like the photographs: soft overcast from above and behind us, blue-black wet sandstone
// with the blocks a little different in tone, their joints dark, bright wet sheens where an edge or a top turns to the
// sky, deep occlusion under each lip, faint moss-dark staining down the faces. The water's soft shadow on the rock and
// the pool's reflection of the falls are drawn here too (they are static). Out: colour, and the distance (negative on
// a top or the pool, where films and foam are drawn).
const ROCK_FS = `#version 300 es
precision highp float;
uniform vec2 uRes;
out vec4 o;
${GLSL_SCENE}
${GLSL_STREAM}
${GLSL_WATER}
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
vec3 nrm(vec3 p){
  float e = 0.006;
  return normalize(vec3(sceneD(p + vec3(e, 0, 0)) - sceneD(p - vec3(e, 0, 0)), sceneD(p + vec3(0, e, 0)) - sceneD(p - vec3(0, e, 0)), sceneD(p + vec3(0, 0, e)) - sceneD(p - vec3(0, 0, e))));
}
// how much of the overcast the point sees along the light (overhangs cut it)
float skyVis(vec3 p, vec3 n){
  float res = 1.0, t = 0.08;
  for (int k = 0; k < 18; k++){
    float d = sceneD(p + n * 0.03 + LS * t);
    res = min(res, 7.0 * d / t);
    if (res < 0.02) break;
    t += clamp(d, 0.08, 0.6);
    if (t > 7.0) break;
  }
  return clamp(res, 0.0, 1.0);
}
float occl(vec3 p, vec3 n){
  float s = 0.0, w = 1.0;
  for (int k = 1; k <= 5; k++){
    float h = 0.06 + 0.22 * float(k * k) / 5.0;
    s += w * max(0.0, h - sceneD(p + n * h));
    w *= 0.6;
  }
  return clamp(1.0 - 1.3 * s, 0.0, 1.0);
}
// the falls' shadow on a point of rock (static: the sheets' average thickness)
float waterShadow(vec3 p, vec3 n){
  float sh = 0.0;
  for (int i = 0; i < NS; i++){
    vec3 h0, h1;
    int c = streamHit(i, p + n * 0.04, LS, h0, h1);
    if (c > 0){
      float th = clamp(ST[i * 5 + 4].y / 0.25, 0.25, 1.0);
      sh = max(sh, (1.0 - sst(0.75, 1.25, abs(h0.z))) * th * (1.0 - sst(2.0, 6.0, h0.x)));
    }
  }
  return sh;
}
void main(){
  vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  vec3 O = uCamO, D = rayDir(ndc);
  float tPool = D.y < 0.0 ? (0.0 - O.y) / D.y : 1e4;
  float t0 = max(0.0, (O.z - 9.0) / -D.z);
  float t1 = min(tPool, (O.z + 10.5) / -D.z);
  float t = t0, tp = t0;
  bool hit = false;
  for (int k = 0; k < 240; k++){
    if (t > t1) break;
    vec3 p = O + D * t;
    float bd = bound(p);
    if (bd > 0.06){ tp = t; t += max(bd * 0.7, 0.02); continue; }
    float d = sceneD(p);
    if (d < 0.0){ hit = true; break; }
    tp = t; t += clamp(d * 0.6, 0.02, 0.15);
  }
  vec3 col;
  float dist;
  bool top = false;
  if (hit){
    float a = tp, b = t;
    for (int k = 0; k < 10; k++){ float m = 0.5 * (a + b); if (sceneD(O + D * m) < 0.0) b = m; else a = m; }
    dist = b;
    vec3 p = O + D * dist;
    int which;
    sceneW(p, which);
    vec3 n = nrm(p);
    top = n.y > 0.72;
    // the stone: blocks differ a little in tone (blue-black to a cold grey-brown); joints dark
    float bh = 0.5, edgeD = 1.0;
    if (which >= 0 && which < 10){ vec3 fb = faceB(which, p.x, p.y); bh = fb.z; edgeD = fb.y; }
    else bh = h21(floor(p.xz * 1.3) + float(which));
    float grain = fbm(p.xy * vec2(9.0, 14.0) + p.z * 3.0);
    float bed = fbm(vec2(p.x * 1.2 + p.z, p.y * 11.0 + fbm(p.xz * 0.8) * 3.0));
    vec3 alb = mix(vec3(0.055, 0.115, 0.165), vec3(0.14, 0.15, 0.155), bh * bh) * (0.75 + 0.45 * grain) * (0.85 + 0.3 * bed);
    // water-stained streaks down the faces and moss-dark patches in the damp
    float stain = fbm(vec2(p.x * 3.5 + p.z, p.y * 0.35 + 7.0));
    alb *= 0.7 + 0.45 * sst(0.3, 0.7, stain);
    float moss = sst(0.55, 0.72, fbm(p.xy * 0.9 + p.z + 13.0)) * (1.0 - sst(0.3, 0.9, n.y));
    alb = mix(alb, vec3(0.035, 0.05, 0.035), moss * 0.5);
    float ao = occl(p, n);
    float sv = skyVis(p, n);
    float joint = 1.0 - 0.7 * (1.0 - sst(0.0, 0.035, edgeD));
    float dif = max(0.0, dot(n, LS));
    vec3 light = vec3(0.45, 0.85, 1.3) * (0.25 + 1.25 * dif * sv) + vec3(0.14, 0.3, 0.48) * (0.5 + 0.5 * n.y);
    col = alb * light * ao * joint;
    // wet: the overcast's sheen where the surface turns up to it, strongest at grazing angles (lips, edges, tops)
    vec3 r = reflect(D, n);
    float fres = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(-D, n)), 5.0);
    float skyR = sst(-0.15, 0.85, r.y) * mix(0.35, 1.0, sv) * ao;
    float wet = 0.65 + 0.35 * sst(0.4, 0.7, fbm(p.xy * 2.5 + 3.0));
    col += vec3(0.42, 0.56, 0.68) * skyR * fres * wet * 0.55;
    // under the falls the rock is in their shadow
    col *= 1.0 - 0.55 * waterShadow(p, n);
  } else if (tPool < 1e3){
    dist = tPool;
    top = true;
    vec3 p = O + D * dist;
    // the pool: deep teal, the overcast on it at a grazing angle, broken by ripples; the falls in it, softly
    float rip = fbm(p.xz * vec2(0.9, 2.2)) - 0.5;
    vec3 r = normalize(reflect(D, vec3(0.0, 1.0, 0.0)) + vec3(rip * 0.08, 0.0, rip * 0.05));
    float fres = 0.02 + 0.98 * pow(1.0 - max(0.0, -D.y), 5.0);
    col = vec3(0.03, 0.075, 0.085) * (0.85 + 0.3 * fbm(p.xz * 0.4)) + vec3(0.25, 0.36, 0.44) * fres * 0.6;
    float refl = 0.0;
    for (int i = 0; i < NS; i++){
      vec3 h0, h1;
      int c = streamHit(i, p, r, h0, h1);
      if (c > 0) refl = max(refl, (1.0 - sst(0.7, 1.2, abs(h0.z))) * clamp(ST[i * 5 + 4].y / 0.3, 0.3, 1.0));
    }
    col += vec3(0.42, 0.55, 0.66) * refl * (0.12 + 0.4 * fres);
    // the shadow of the rock above the pool's back
    col *= 0.7 + 0.3 * sst(-4.0, 3.0, p.z);
  } else {
    dist = 60.0;
    col = vec3(0.02, 0.04, 0.05);
  }
  // spray in the air between us and the far tiers
  col = mix(col, vec3(0.13, 0.2, 0.26), 1.0 - exp(-max(0.0, dist - 11.0) * 0.035));
  o = vec4(col, top ? -dist : dist);
}`;

// The water, every frame: the camera ray against every stream sheet, boil, mist and film, sorted and composited front
// to back against the rock's distance, over uSamples instants spread across the shutter. Out: the water's light
// (premultiplied) and the transmittance to the rock.
const WATER_FS = `#version 300 es
precision highp float;
uniform sampler2D uRock;
uniform sampler2D uN;
uniform vec2 uRes;
uniform vec2 uRockRes;
uniform float uT;
uniform float uShutter;
uniform int uSamples;
uniform vec4 uBox[${NS}];
out vec4 o;
float sst(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
${GLSL_STREAM}
${GLSL_WATER}
float hT[8]; int hK[8]; vec3 hA[8]; int hN = 0;
void addHit(float t, int k, vec3 a){
  int j;
  if (hN < 8){ j = hN; hN++; } else { if (t >= hT[7]) return; j = 7; }
  hT[j] = t; hK[j] = k; hA[j] = a;
  for (int m = 7; m > 0; m--){
    if (m > j) continue;
    if (hT[m - 1] <= hT[m]) break;
    float tt = hT[m]; hT[m] = hT[m - 1]; hT[m - 1] = tt;
    int kk = hK[m]; hK[m] = hK[m - 1]; hK[m - 1] = kk;
    vec3 aa = hA[m]; hA[m] = hA[m - 1]; hA[m - 1] = aa;
    j = m - 1;
  }
}
float N(vec2 p, int c){ vec4 v = texture(uN, p); return c == 0 ? v.r : c == 1 ? v.g : c == 2 ? v.b : v.a; }

vec4 shadeStream(int i, vec3 O, vec3 D, float t, float tau, float sig, float T){
  vec4 S1 = ST[i * 5 + 1], S2 = ST[i * 5 + 2], S3 = ST[i * 5 + 3], S4 = ST[i * 5 + 4];
  float w0 = ST[i * 5].w, k = S1.w, tEnd = S4.x, h0 = S4.y, seed = S4.z;
  vec3 V = S2.xyz + S3.xyz * tau;
  float spd = length(V), spd0 = length(S2.xyz);
  float wk = 1.0 + k * tau;
  // continuity: the sheet thins as it speeds up and spreads
  float h = h0 * spd0 / max(0.3, spd * wk);
  float fall = spd0 * tau + 0.5 * length(S3.xyz) * tau * tau;
  float b = sst(0.15, 3.0, fall);
  float phi = T - tau;
  float xs = sig * w0;
  float side = sig >= 0.0 ? 1.0 : -1.0;
  float pxs = t * uTh * 2.0 / uRes.y;
  float aa = pxs / (w0 * wk) + 0.004;
  // ragged edges that wander with the water and fray as it falls
  float en = N(vec2(seed * 0.37 + side * 0.25, phi * 0.6), 1) - 0.5;
  float en2 = N(vec2(seed * 0.11 + side * 0.5, phi * 3.0 + tau * 0.4), 3) - 0.5;
  float edge = 1.0 + en * (0.14 + 0.45 * b) + en2 * 0.35 * b;
  float as_ = abs(sig);
  float body = 1.0 - sst(edge - 0.08 - aa, edge + aa, as_);
  // ropes: set by the lip (fixed in place) and carried with the water (moving along the path)
  float rs = N(vec2(xs * 0.55 + seed, tau * 0.08 + seed * 0.3), 0);
  float rd = N(vec2(xs * 0.6 + phi * 0.071 + seed * 2.0, phi * 0.35), 0);
  float ropes = rs * 0.55 + rd * 0.45;
  // lumps: short in launch time, so they stretch as the water accelerates
  float lump = N(vec2(xs * 0.6 + phi * 0.13 + seed * 3.1, phi * 2.6), 3);
  float structure = mix(1.0, 0.1 + 1.6 * sst(0.36, 0.64, ropes), 0.3 + 0.5 * b);
  structure *= mix(1.0, 0.12 + 1.7 * sst(0.44, 0.62, lump), 0.65 * b);
  vec3 n = normalize(cross(S1.xyz, V));
  float cv = abs(dot(n, D));
  float od = h / 0.07 * structure;
  float a = (1.0 - exp(-od / max(cv, 0.2))) * body;
  // beads flung off the edges, more as the water breaks up
  // (they end before sigma 1.9, where the hit test and the stream's screen box stop)
  float fr = (as_ - edge) / (0.12 + 0.2 * b);
  if (fr > -0.2 && fr < 1.0){
    float bn = N(vec2(xs * 1.7 + seed * 5.0 + side, phi * 6.0 + tau), 3);
    float bead = sst(0.64, 0.72, bn) * (1.0 - sst(0.0, 1.0, max(fr, 0.0))) * (0.25 + 0.75 * b);
    a = max(a, bead * 0.8);
  }
  // the water comes over the lip along a line as uneven as the lip: later at the sheet's sides, broken by the rock
  float st0 = 0.012 + 0.05 * sig * sig + 0.05 * N(vec2(xs * 0.9 + seed * 7.0, 0.37), 2);
  a *= sst(st0, st0 + 0.06, tau) * (1.0 - sst(tEnd - 0.06, tEnd + 0.001, tau));
  // aerated water scatters light much the same through either face
  float lit = 0.55 + 0.45 * abs(dot(n, LS));
  // the ropes set by the lip show in the silk; the travelling ropes and lumps only in an instant (they average away)
  float tone = 0.06 + 0.45 * lit + 0.5 * rs + 0.5 * (rd - 0.5) + 0.55 * (lump - 0.5) * (0.3 + 0.7 * b) + 0.3 * sst(0.5, 4.0, od) - 0.25 * (1.0 - body);
  // the colours of BlueMountainsLongExposure's water: blue-white, bluer where thin or in shade
  vec3 c = mix(vec3(0.22, 0.38, 0.55), vec3(0.74, 0.87, 0.97), clamp(tone, 0.0, 1.0)) * (0.8 + 0.2 * clamp(tone, 0.0, 1.2));
  vec3 P = O + D * t;
  // deep in the gorge's back the water is in shade
  c = mix(c, c * vec3(0.55, 0.68, 0.8), 1.0 - sst(-9.5, -3.0, P.z));
  c = mix(c, vec3(0.3, 0.42, 0.52), 1.0 - exp(-max(0.0, t - 11.0) * 0.03));
  c += vec3(0.9, 0.95, 1.0) * pow(lump, 14.0) * 3.0 * b * body;
  return vec4(c * a, a);
}
vec4 shadeBoil(int j, vec3 q, float chord, float T, bool mist){
  vec4 B2 = BO[j * 3 + 2];
  float seed = B2.z;
  if (mist){
    float m = fract(BO[j * 3 + 1].w);
    float n = N(q.xy * 0.22 + vec2(seed + T * 0.02, -T * 0.035), 1);
    float a = m * 0.2 * chord * chord * (0.4 + 0.9 * n);
    return vec4(vec3(0.52, 0.63, 0.73) * a, a);
  }
  float e = clamp(B2.x * B2.y / 40.0, 0.15, 1.0);
  float c1 = N(q.xy * 0.45 + vec2(seed + T * 0.55, -T * 1.3), 3);
  float c2 = N(q.xy * 0.9 + vec2(seed * 1.7 - T * 0.4, -T * 2.1), 0);
  float churn = c1 * 0.6 + c2 * 0.4;
  float a = (1.0 - exp(-chord * chord * (1.5 + 6.0 * churn) * (0.6 + e))) * sst(0.0, 0.25, chord);
  vec3 c = mix(vec3(0.5, 0.66, 0.8), vec3(0.86, 0.94, 1.0), sst(0.3, 0.7, churn));
  return vec4(c * a, a);
}
vec4 shadeFilm(int j, vec3 P, float T){
  vec4 A = FI[j * 3], B = FI[j * 3 + 1], C = FI[j * 3 + 2];
  vec2 ab = B.xz - A.xz; float L = max(0.05, length(ab)); vec2 dr = ab / L; vec2 nr = vec2(-dr.y, dr.x);
  vec2 q = P.xz - A.xz;
  float u = dot(q, dr) / L, v = dot(q, nr);
  if (u < -0.2 || u > 1.08) return vec4(0.0);
  float w = mix(A.w, B.w, clamp(u, 0.0, 1.0));
  float vn = v / w;
  float edge = 1.0 + 0.2 * (N(vec2(u * 0.7 + C.y, T * 0.05), 1) - 0.5);
  float body = (1.0 - sst(edge - 0.3, edge + 0.02, abs(vn))) * sst(-0.2, 0.08, u) * (1.0 - sst(1.0, 1.08, u));
  float flow = N(vec2(vn * w * 0.9 + C.y, (u * L - T * 1.6) * 0.18), 0);
  float rip = N(vec2(vn * w * 2.2 + C.y * 2.0, (u * L - T * 2.2) * 0.5), 3);
  float a = body * (0.3 + 0.45 * sst(0.4, 0.7, flow) + 0.2 * u) * min(1.0, C.x / 1.5 + 0.35);
  vec3 c = mix(vec3(0.4, 0.56, 0.7), vec3(0.85, 0.93, 1.0), clamp(0.3 + 0.4 * flow + 0.35 * pow(rip, 4.0) + 0.2 * u, 0.0, 1.0));
  return vec4(c * a, a);
}
vec4 shadeFoam(vec3 P, float T){
  float f = 0.0;
  for (int j = 0; j < NB; j++){
    vec4 B1 = BO[j * 3 + 1];
    if (B1.w < 2.0) continue;
    vec4 B0 = BO[j * 3];
    vec2 d = (P.xz - B0.xz - vec2(0.0, 0.5)) / vec2(B0.w + 0.7, 1.4);
    f += exp(-dot(d, d) * 1.6) * clamp(BO[j * 3 + 2].x / 3.0, 0.3, 1.0);
  }
  if (f < 0.01) return vec4(0.0);
  float n = N(P.xz * vec2(0.35, 0.5) + vec2(0.0, -T * 0.12), 0);
  float n2 = N(P.xz * vec2(0.9, 1.3) + vec2(T * 0.03, -T * 0.3), 3);
  float a = clamp(f, 0.0, 1.0) * sst(0.3, 0.75, n * 0.6 + n2 * 0.4 + f * 0.25) * 0.85;
  return vec4(vec3(0.72, 0.84, 0.93) * a, a);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 O = uCamO, D = rayDir(ndc);
  vec4 R = texelFetch(uRock, ivec2(min(uv * uRockRes, uRockRes - 1.0)), 0);
  float tr = abs(R.a);
  bool top = R.a < 0.0;
  vec3 P = O + D * tr;
  for (int i = 0; i < NS; i++){
    vec4 bx = uBox[i];
    if (ndc.x < bx.x || ndc.y < bx.y || ndc.x > bx.z || ndc.y > bx.w) continue;
    vec3 h0, h1;
    int c = streamHit(i, O, D, h0, h1);
    if (c > 0 && h0.x < tr && abs(h0.z) < 1.9) addHit(h0.x, i, h0);
    if (c > 1 && h1.x < tr && abs(h1.z) < 1.9) addHit(h1.x, i, h1);
  }
  for (int j = 0; j < NB; j++){
    vec4 B0 = BO[j * 3], B1 = BO[j * 3 + 1];
    vec3 C = B0.xyz + vec3(0.0, B1.y * 0.35, 0.0);
    vec2 e = hitEll(O, D, C, B1.xyz);
    if (e.y > 0.0 && e.x < tr){
      float ta = max(e.x, 0.0), tb = min(e.y, tr);
      vec3 q = (O + D * (0.5 * (ta + tb)) - C) / B1.xyz;
      float chord = clamp((tb - ta) * length(D / B1.xyz) * 0.5, 0.0, 1.0);
      addHit(ta, 32 + j, vec3(q.xy, chord));
    }
    if (fract(B1.w) > 0.01){
      vec3 Rm = B1.xyz * vec3(2.3, 2.6, 2.2) + vec3(0.7, 0.5, 0.7);
      vec3 Cm = B0.xyz + vec3(0.0, Rm.y * 0.45, 0.0);
      vec2 m = hitEll(O, D, Cm, Rm);
      if (m.y > 0.0 && m.x < tr){
        float ta = max(m.x, 0.0), tb = min(m.y, tr);
        vec3 q = (O + D * (0.5 * (ta + tb)) - Cm) / Rm;
        addHit(ta, 64 + j, vec3((O + D * ta).xy, clamp((tb - ta) * length(D / Rm) * 0.5, 0.0, 1.0)));
      }
    }
  }
  if (top){
    if (P.y < 0.02) addHit(tr - 0.01, 128, vec3(0.0));
    else for (int j = 0; j < NF; j++){
      // only the films whose strip this point lies on
      vec4 A = FI[j * 3], B = FI[j * 3 + 1];
      vec2 ab = B.xz - A.xz; float L2 = max(0.0025, dot(ab, ab));
      float u = dot(P.xz - A.xz, ab) / L2;
      float v = abs(dot(P.xz - A.xz, vec2(-ab.y, ab.x))) / sqrt(L2);
      if (u > -0.25 && u < 1.1 && v < max(A.w, B.w) * 1.3) addHit(tr - 0.01 - float(j) * 0.001, 96 + j, vec3(0.0));
    }
  }
  vec3 W = vec3(0.0);
  float Tr = 0.0;
  for (int s = 0; s < 8; s++){
    if (s >= uSamples) break;
    float T = uT - uShutter * (float(s) + 0.5) / float(uSamples);
    vec3 w = vec3(0.0);
    float tt = 1.0;
    for (int h = 0; h < 8; h++){
      if (h >= hN || tt < 0.003) break;
      int k = hK[h];
      vec3 A = hA[h];
      vec4 c;
      if (k < 32) c = shadeStream(k, O, D, hT[h], A.y, A.z, T);
      else if (k < 64) c = shadeBoil(k - 32, vec3(A.xy, 0.0), A.z, T, false);
      else if (k < 96) c = shadeBoil(k - 64, vec3(A.xy, 0.0), A.z, T, true);
      else if (k < 128) c = shadeFilm(k - 96, P, T);
      else c = shadeFoam(P, T);
      w += tt * c.rgb;
      tt *= 1.0 - clamp(c.a, 0.0, 1.0);
    }
    // the pool's surface moves under everything
    if (top && P.y < 0.02){
      float rp = N(P.xz * vec2(0.5, 1.2) + vec2(T * 0.01, -T * 0.07), 0);
      w += tt * vec3(0.03, 0.05, 0.06) * sst(0.5, 0.75, rp);
    }
    W += w;
    Tr += tt;
  }
  float ns = float(uSamples);
  o = vec4(W / ns, Tr / ns);
}`;

// Spray and beads: capsules from where each particle was when the shutter opened to where it is, projected in 3D,
// hidden behind the rock.
const PART_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQ;
layout(location = 1) in vec4 aP;   // x, y, z (m), radius (m)
layout(location = 2) in vec4 aV;   // vx, vy, vz (m/s), brightness
uniform vec3 uCamO, uCamF, uCamR, uCamU;
uniform float uTh, uAsp;
uniform vec2 uRes;
uniform float uShutter;
out vec2 vL;
out float vHalf;
out float vR;
out float vB;
out float vDist;
vec3 proj(vec3 p){ vec3 q = p - uCamO; float z = dot(q, uCamF); return vec3(dot(q, uCamR) / (z * uTh * uAsp), dot(q, uCamU) / (z * uTh), z); }
void main(){
  vec3 a = proj(aP.xyz), b = proj(aP.xyz - aV.xyz * uShutter);
  vec2 pa = (a.xy * 0.5 + 0.5) * uRes, pb = (b.xy * 0.5 + 0.5) * uRes;
  vec2 d = pa - pb;
  float L = length(d);
  vec2 dir = L > 1e-3 ? d / L : vec2(0.0, 1.0);
  vec2 nr = vec2(-dir.y, dir.x);
  float rpx = aP.w / (a.z * uTh) * uRes.y * 0.5;
  float r = max(rpx, 0.7);
  float half_ = 0.5 * L;
  vec2 c = 0.5 * (pa + pb);
  vec2 local = vec2(aQ.x * (half_ + r * 2.0), aQ.y * r * 2.0);
  vec2 pos = c + dir * local.x + nr * local.y;
  vL = local; vHalf = half_; vR = r;
  // the same water spread over a longer streak or a bigger blur is fainter per pixel
  vB = aV.w * min(1.0, rpx / r) * r / (r + half_ * 0.5);
  vDist = length(aP.xyz - uCamO);
  gl_Position = a.z > 0.1 ? vec4(pos / uRes * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const PART_FS = `#version 300 es
precision highp float;
in vec2 vL;
in float vHalf;
in float vR;
in float vB;
in float vDist;
uniform sampler2D uRock;
uniform vec2 uRes;
uniform vec2 uRockRes;
out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float tr = abs(texelFetch(uRock, ivec2(min(uv * uRockRes, uRockRes - 1.0)), 0).a);
  if (vDist > tr + 0.05) discard;
  float dx = max(abs(vL.x) - vHalf, 0.0);
  float d = length(vec2(dx, vL.y)) / vR;
  float a = clamp(exp(-d * d * 2.2) * vB, 0.0, 1.0);
  o = vec4(vec3(0.78, 0.87, 0.95) * a, a);
}`;

const NOISE_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
vec2 h2(vec2 p, float s){ p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
float gn(vec2 p, float per, float s){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(h2(mod(i, per), s), f), b = dot(h2(mod(i + vec2(1, 0), per), s), f - vec2(1, 0));
  float c = dot(h2(mod(i + vec2(0, 1), per), s), f - vec2(0, 1)), d = dot(h2(mod(i + vec2(1, 1), per), s), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float per, float s, int oct){ float v = 0.0, a = 0.5, t = 0.0; for (int k = 0; k < 7; k++){ if (k >= oct) break; v += a * gn(uv * per, per, s + float(k) * 13.1); t += a; a *= 0.5; per *= 2.0; } return v / t; }
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  o = clamp(vec4(fbm(uv, 4.0, 1.0, 6) * 0.9 + 0.5, fbm(uv, 8.0, 5.0, 5) * 0.9 + 0.5, fbm(uv, 2.0, 9.0, 4) * 0.9 + 0.5, fbm(uv, 16.0, 17.0, 3) * 0.9 + 0.5), 0.0, 1.0);
}`;

// The running mean: mean += (frame - mean) / n
const ACC_FS = `#version 300 es
precision highp float;
uniform sampler2D uMean;
uniform sampler2D uFrame;
uniform vec2 uRes;
uniform float uK;
out vec4 o;
void main(){ vec2 uv = gl_FragCoord.xy / uRes; vec4 m = texture(uMean, uv); o = m + (texture(uFrame, uv) - m) * uK; }`;

// What is shown: the rock under the short shutter's water or the mean's, the drops on the glass, the smear, grain.
const SHOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uRock;
uniform sampler2D uLive;
uniform sampler2D uMean;
uniform sampler2D uWipe;
uniform vec2 uRes;      // device px
uniform float uDpr;
uniform float uMix;     // 0 the short shutter, 1 the mean
uniform float uMist;    // 0..1: the fine condensation on the glass while the shutter stays open
uniform float uTime;
uniform vec4 uDrop[48]; // x, y (css px), radius (css px), opacity
uniform int uN;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 scene(vec2 uv){
  vec3 rock = texture(uRock, uv).rgb;
  vec4 a = texture(uLive, uv);
  vec4 b = texture(uMean, uv);
  vec4 w = mix(a, b, uMix);
  // guard (the composite only): a non-finite water value shows the bare rock (comparisons with NaN are false)
  if (!(w.a >= 0.0 && w.a <= 1.5) || !(w.r + w.g + w.b < 1e3)) w = vec4(0.0, 0.0, 0.0, 1.0);
  vec3 c = rock * clamp(w.a, 0.0, 1.0) + w.rgb;
  c = clamp(c, 0.0, 8.0);
  // a soft shoulder for the brightest water, as on film
  vec3 hi = max(c - 0.7, 0.0);
  return min(c, 0.7) + 0.3 * (1.0 - exp(-hi / 0.3));
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 cssRes = uRes / uDpr;
  // the mask was drawn top row first, as the screen is read: flip to GL's bottom-up rows, so the smear sits under the cursor
  float w = texture(uWipe, vec2(uv.x, 1.0 - uv.y)).r;
  vec3 col = scene(uv);
  if (uMist > 0.002){
    vec3 blur = vec3(0.0);
    for (int i = 0; i < 8; i++){
      float an = float(i) * 0.785 + 0.4;
      blur += scene(uv + vec2(cos(an), sin(an)) * 2.5 / cssRes);
    }
    blur /= 8.0;
    float grainG = h(floor(css * 0.5));
    vec3 misted = blur * 0.97 + vec3(0.06, 0.07, 0.08) * (0.85 + 0.3 * grainG);
    float clearK = smoothstep(0.05, 0.6, w);
    col = mix(col, misted, uMist * (1.0 - clearK));
    float smear = w * (1.0 - w) * 4.0;
    float streak = h(vec2(floor(css.y * 0.6), 7.0)) * 0.6 + 0.4;
    col += vec3(0.05, 0.06, 0.07) * smear * streak * uMist;
  }
  // the drops: each a tiny lens, the scene behind it upside down and smaller, a dark rim, a highlight
  for (int i = 0; i < 48; i++){
    if (i >= uN) break;
    vec4 D = uDrop[i];
    vec2 v = (css - D.xy) / D.z;
    v.y *= v.y > 0.0 ? 0.92 : 1.12;
    float r = length(v);
    if (r < 1.0){
      float edge = 1.0 - smoothstep(1.0 - 1.6 / D.z, 1.0, r);
      vec2 look = D.xy - v * D.z * 3.2;
      vec3 inside = scene(vec2(look.x / cssRes.x, 1.0 - look.y / cssRes.y)) * 1.25 + vec3(0.03, 0.04, 0.05);
      inside *= 1.0 - 0.8 * smoothstep(0.62, 0.97, r);
      float rimA = smoothstep(0.7, 0.93, r) * (1.0 - smoothstep(0.93, 1.0, r)) * clamp(-(v.x + v.y) * 0.8, 0.0, 1.0);
      inside += vec3(0.55, 0.62, 0.7) * rimA * 0.7;
      float hl = exp(-dot(v - vec2(-0.36, -0.42), v - vec2(-0.36, -0.42)) / 0.012);
      inside += vec3(0.9, 0.94, 1.0) * hl * 0.85;
      inside += vec3(0.08, 0.1, 0.12) * exp(-dot(v - vec2(0.35, 0.45), v - vec2(0.35, 0.45)) / 0.05);
      col = mix(col, inside, edge * D.w);
    }
  }
  // fine grain, a little more at the short shutter, so the band sits with the photographs; dither against banding
  float g = h(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);
  col += (g - 0.5) * (0.016 + 0.02 * (1.0 - uMix)) * (0.25 + col);
  col += (h(gl_FragCoord.yx + 3.7) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

interface Drop {
  x: number;
  y: number;
  r: number;
  grow: number;
  born: number;
  vy: number;
  run: boolean;
  a: number;
  trail: number;
}

/** A seeded generator, so the band is the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

/** The screen box (ndc) each stream can touch, beads and fray included. */
export function streamBoxes(aspect: number) {
  const B = camBasis(aspect);
  const out = new Float32Array(NS * 4);
  STREAMS.forEach((s, i) => {
    let x0 = 9;
    let y0 = 9;
    let x1 = -9;
    let y1 = -9;
    for (let a = 0; a <= 16; a++) {
      const tau = (a / 16) * s.tEnd;
      for (const sg of [-1.9, 0, 1.9]) {
        const p = project(B, streamPoint(s, sg, tau));
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
    }
    const m = 0.03;
    out.set([x0 - m, y0 - m, x1 + m, y1 + m], i * 4);
  });
  return out;
}

/** Spray off the impacts and beads off the sheets' edges, in metres and seconds. */
class Spray {
  // x, y, z, r, vx, vy, vz, b, life
  static S = 9;
  p = new Float32Array(MAXP * Spray.S);
  n = 0;
  private r = rng(4071);
  private add(x: number, y: number, z: number, rad: number, vx: number, vy: number, vz: number, b: number, life: number) {
    if (this.n >= MAXP) return;
    const o = this.n++ * Spray.S;
    const p = this.p;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    p[o + 3] = rad;
    p[o + 4] = vx;
    p[o + 5] = vy;
    p[o + 6] = vz;
    p[o + 7] = b;
    p[o + 8] = life;
  }
  step(dt: number) {
    const r = this.r;
    for (const b of BOILS) {
      const e = b.Q * b.v;
      let k = dt * Math.min(900, 18 * e);
      while (k > 0) {
        if (r() < k) {
          const up = (1.2 + r() * 3.2) * Math.min(1.4, Math.sqrt(e / 30));
          const ang = r() * Math.PI * 2;
          const hs = 0.4 + r() * 1.8;
          this.add(b.p[0] + (r() * 2 - 1) * b.w, b.p[1] + b.r[1] * (0.2 + r() * 0.5), b.p[2] + (r() - 0.3) * 0.4, 0.002 + r() * 0.003, Math.cos(ang) * hs, up, Math.abs(Math.sin(ang)) * hs + 0.4, 0.45 + r() * 0.4, 0.35 + r() * 0.7);
        }
        k -= 1;
      }
    }
    for (const s of STREAMS) {
      if (s.kind !== 'fall') continue;
      let k = dt * 160 * Math.sqrt(s.Q) * (0.4 + s.w0);
      while (k > 0) {
        if (r() < k) {
          const tau = 0.12 + r() * (s.tEnd - 0.15);
          const side = r() < 0.5 ? -1 : 1;
          const p = streamPoint(s, side * (1.0 + r() * 0.15), tau);
          const v = streamVel(s, side, tau);
          const kick = 0.3 + r() * 1.0;
          this.add(p[0], p[1], p[2], 0.002 + r() * 0.004, v[0] + s.e[0] * side * kick, v[1], v[2] + s.e[2] * side * kick + (r() - 0.3) * 0.5, 0.35 + r() * 0.35, 0.12 + r() * 0.25);
        }
        k -= 1;
      }
    }
    const p = this.p;
    const S = Spray.S;
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * S;
      const vy = p[o + 5] - G * dt;
      const vx = p[o + 4] * (1 - dt * 0.6);
      const vz = p[o + 6] * (1 - dt * 0.6);
      const x = p[o] + vx * dt;
      const y = p[o + 1] + vy * dt;
      const z = p[o + 2] + vz * dt;
      const life = p[o + 8] - dt;
      if (life <= 0 || y < -0.05) continue;
      const q = j * S;
      p[q] = x;
      p[q + 1] = y;
      p[q + 2] = z;
      p[q + 3] = p[o + 3];
      p[q + 4] = vx;
      p[q + 5] = vy;
      p[q + 6] = vz;
      p[q + 7] = p[o + 7];
      p[q + 8] = life;
      j++;
    }
    this.n = j;
  }
}

type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

export class FallsRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private progs: Record<string, WebGLProgram> = {};
  private U: Record<string, Record<string, WebGLUniformLocation | null>> = {};
  private quad: WebGLVertexArrayObject;
  private pvao: WebGLVertexArrayObject;
  private inst: WebGLBuffer;
  private instData = new Float32Array(MAXP * 8);
  private rock: Target | null = null;
  private live: Target | null = null;
  private frame: Target | null = null;
  private mean: Target[] = [];
  private cur = 0;
  private wipe: WebGLTexture;
  private noise: WebGLTexture;
  private fmt: { internal: number; type: number };
  private boxes = new Float32Array(NS * 4);
  /** rows of the rock drawn so far */
  private rockRow = 0;
  /** the water's resolution, as a fraction of the canvas */
  q = 1;
  W = 1;
  H = 1;
  dpr = 1;
  n = 0;

  static create(canvas: HTMLCanvasElement): FallsRenderer | null {
    try {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
      if (!gl) return null;
      return new FallsRenderer(canvas, gl);
    } catch (e) {
      console.warn('falls:', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    const half = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
    this.fmt = half ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT } : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
    for (const [k, fs, vs] of [['rock', ROCK_FS, VS_Q], ['water', WATER_FS, VS_Q], ['part', PART_FS, PART_VS], ['acc', ACC_FS, VS_Q], ['show', SHOW_FS, VS_Q]] as const) this.progs[k] = this.program(vs, fs, k);
    const cam = ['uCamO', 'uCamF', 'uCamR', 'uCamU', 'uTh', 'uAsp'];
    const names: Record<string, string[]> = {
      rock: ['uRes', ...cam],
      water: ['uRock', 'uN', 'uRes', 'uRockRes', 'uT', 'uShutter', 'uSamples', 'uBox', ...cam],
      part: ['uRock', 'uRes', 'uRockRes', 'uShutter', ...cam],
      acc: ['uMean', 'uFrame', 'uRes', 'uK'],
      show: ['uRock', 'uLive', 'uMean', 'uWipe', 'uRes', 'uDpr', 'uMix', 'uTime', 'uDrop', 'uN', 'uMist'],
    };
    for (const k of Object.keys(names)) {
      this.U[k] = {};
      for (const u of names[k]) this.U[k][u] = gl.getUniformLocation(this.progs[k], u);
    }
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.pvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.pvao);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    // tileable noise for the water, baked once
    {
      const NSZ = 1024;
      const bake = this.program(VS_Q, NOISE_FS, 'noise');
      this.noise = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.noise);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NSZ, NSZ, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.noise, 0);
      gl.viewport(0, 0, NSZ, NSZ);
      gl.useProgram(bake);
      gl.uniform2f(gl.getUniformLocation(bake, 'uSize'), NSZ, NSZ);
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
    }
    this.wipe = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.wipe);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    this.params(gl.LINEAR);
    // the driver finishes building each program at its first draw (hundreds of ms for the rock and the water): draw
    // each once now, at mount, into a pixel, rather than during the first scroll past the band
    const px = this.target(1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, px.fb);
    gl.viewport(0, 0, 1, 1);
    gl.bindVertexArray(this.quad);
    for (const k of ['rock', 'water', 'acc', 'show']) {
      gl.useProgram(this.progs[k]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.useProgram(this.progs.part);
    gl.bindVertexArray(this.pvao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 0);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.drop(px);
  }

  private program(vs: string, fs: string, name: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`falls ${name}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, vs === VS_Q ? 'aPos' : 'aQ');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`falls ${name}: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  private params(filter: number) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt.internal, w, h, 0, gl.RGBA, this.fmt.type, null);
    this.params(gl.LINEAR);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, w, h };
  }
  private drop(t: Target | null) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fb);
  }

  private freeWater() {
    for (const t of [this.live, this.frame, ...this.mean]) this.drop(t);
    this.live = this.frame = null;
    this.mean = [];
  }
  private free() {
    this.freeWater();
    this.drop(this.rock);
    this.rock = null;
  }

  private camera(prog: string) {
    const gl = this.gl;
    const U = this.U[prog];
    const B = camBasis(this.W / this.H);
    gl.uniform3f(U.uCamO, ...B.o);
    gl.uniform3f(U.uCamF, ...B.f);
    gl.uniform3f(U.uCamR, ...B.r);
    gl.uniform3f(U.uCamU, ...B.u);
    gl.uniform1f(U.uTh, B.th);
    gl.uniform1f(U.uAsp, B.aspect);
  }

  /** Size the band (css px) and its buffers. The rock is drawn by stepRock(), a strip at a time. */
  resize(w: number, h: number, dpr: number, qPin: number | null) {
    const W = Math.max(1, Math.round(w * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width === W && this.canvas.height === H && this.rock) return;
    this.canvas.width = W;
    this.canvas.height = H;
    this.W = w;
    this.H = h;
    this.dpr = W / w;
    this.free();
    // the rock at twice the css size (four samples to a css pixel), never less than the canvas
    const rw = Math.max(W, Math.round(w * 2));
    const rh = Math.max(H, Math.round(h * 2));
    this.rock = this.target(rw, rh);
    this.rockRow = 0;
    this.q = qPin ?? Math.min(1, Math.sqrt(WATER_PX / (W * H)));
    this.allocWater();
    this.boxes = streamBoxes(w / h);
    this.n = 0;
  }
  private allocWater() {
    this.freeWater();
    const ww = Math.max(1, Math.round(this.canvas.width * this.q));
    const wh = Math.max(1, Math.round(this.canvas.height * this.q));
    this.live = this.target(ww, wh);
    this.frame = this.target(ww, wh);
    this.mean = [this.target(ww, wh), this.target(ww, wh)];
    const gl = this.gl;
    for (const t of [this.live, ...this.mean]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** Step the water's resolution down (the governor); the exposure starts again. */
  stepDown() {
    if (this.q <= 0.42) return false;
    this.q = Math.max(0.4, this.q * 0.8);
    this.allocWater();
    this.n = 0;
    return true;
  }

  get rockReady() {
    return !!this.rock && this.rockRow >= this.rock.h;
  }
  /** Draw the next `strips` strips of the rock (a strip is 1/ROCK_STRIPS of its rows). */
  stepRock(strips: number) {
    const rk = this.rock;
    if (!rk || this.rockReady) return;
    const gl = this.gl;
    const rows = Math.ceil(rk.h / ROCK_STRIPS) * strips;
    gl.bindFramebuffer(gl.FRAMEBUFFER, rk.fb);
    gl.viewport(0, 0, rk.w, rk.h);
    gl.enable(gl.SCISSOR_TEST);
    // from the top of the band down
    const y1 = rk.h - this.rockRow;
    const y0 = Math.max(0, y1 - rows);
    gl.scissor(0, y0, rk.w, y1 - y0);
    gl.useProgram(this.progs.rock);
    gl.uniform2f(this.U.rock.uRes, rk.w, rk.h);
    this.camera('rock');
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.rockRow += y1 - y0;
  }

  release() {
    this.free();
    this.canvas.width = this.canvas.height = 1;
  }

  /** Draw the water into a target with a shutter (s) and that many instants. */
  private exposeInto(t: Target, time: number, shutter: number, samples: number, spray: Spray) {
    const gl = this.gl;
    const rk = this.rock!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, t.w, t.h);
    gl.useProgram(this.progs.water);
    const U = this.U.water;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rk.tex);
    gl.uniform1i(U.uRock, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(U.uN, 1);
    gl.uniform2f(U.uRes, t.w, t.h);
    gl.uniform2f(U.uRockRes, rk.w, rk.h);
    gl.uniform1f(U.uT, time % T_WRAP);
    gl.uniform1f(U.uShutter, shutter);
    gl.uniform1i(U.uSamples, samples);
    gl.uniform4fv(U.uBox, this.boxes);
    this.camera('water');
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // spray and beads: light added, the rock behind them a little covered
    const n = spray.n;
    const d = this.instData;
    const p = spray.p;
    for (let i = 0; i < n; i++) {
      const o = i * Spray.S;
      const q = i * 8;
      d[q] = p[o];
      d[q + 1] = p[o + 1];
      d[q + 2] = p[o + 2];
      d[q + 3] = p[o + 3];
      d[q + 4] = p[o + 4];
      d[q + 5] = p[o + 5];
      d[q + 6] = p[o + 6];
      d[q + 7] = p[o + 7] * Math.min(1, p[o + 8] * 5);
    }
    if (n > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 8);
      gl.useProgram(this.progs.part);
      const P = this.U.part;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, rk.tex);
      gl.uniform1i(P.uRock, 0);
      gl.uniform2f(P.uRes, t.w, t.h);
      gl.uniform2f(P.uRockRes, rk.w, rk.h);
      gl.uniform1f(P.uShutter, Math.max(shutter, 1 / 250));
      this.camera('part');
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.pvao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }

  /** The short shutter: one instant. */
  exposeLive(time: number, spray: Spray) {
    if (this.live && this.rockReady) this.exposeInto(this.live, time, SHORT_S, 1, spray);
  }

  /** Start a new exposure: the mean is emptied. */
  open() {
    this.n = 0;
  }

  /** One stack frame (a 1/15 s exposure, seven instants) into the mean. */
  addFrame(time: number, spray: Spray) {
    if (!this.frame || this.mean.length < 2 || !this.rockReady) return;
    this.exposeInto(this.frame, time, FRAME_S, FRAME_SAMPLES, spray);
    const gl = this.gl;
    this.n++;
    const src = this.mean[this.cur];
    const dst = this.mean[1 - this.cur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(this.progs.acc);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(this.U.acc.uMean, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.frame.tex);
    gl.uniform1i(this.U.acc.uFrame, 1);
    gl.uniform2f(this.U.acc.uRes, dst.w, dst.h);
    gl.uniform1f(this.U.acc.uK, 1 / this.n);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = 1 - this.cur;
  }

  setWipe(data: Uint8Array, w: number, h: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.wipe);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  }

  show(mix: number, drops: Drop[], time: number, mist = 0) {
    const gl = this.gl;
    if (!this.live || this.mean.length < 2 || !this.rockReady) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.progs.show);
    const U = this.U.show;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rock!.tex);
    gl.uniform1i(U.uRock, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.live.tex);
    gl.uniform1i(U.uLive, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.mean[this.cur].tex);
    gl.uniform1i(U.uMean, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.wipe);
    gl.uniform1i(U.uWipe, 3);
    gl.uniform2f(U.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(U.uDpr, this.dpr);
    gl.uniform1f(U.uMix, this.n > 0 ? mix : 0);
    gl.uniform1f(U.uMist, mist);
    gl.uniform1f(U.uTime, time);
    const arr = new Float32Array(48 * 4);
    const n = Math.min(48, drops.length);
    for (let i = 0; i < n; i++) arr.set([drops[i].x, drops[i].y, Math.max(0.6, drops[i].r), drops[i].a], i * 4);
    gl.uniform4fv(U.uDrop, arr);
    gl.uniform1i(U.uN, n);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// --- the governor: pure, so it can be tested --------------------------------------------------------------------
/** Feed it each animation frame's interval (ms); it says when to step the water's resolution down. */
export function governor() {
  let ema = 16.7;
  let slow = 0;
  let cool = 0;
  return (dtMs: number) => {
    // a stall (a tab switch, a long task) is not the band's cost
    if (dtMs > 100) return false;
    ema += (dtMs - ema) * 0.1;
    if (cool > 0) {
      cool--;
      return false;
    }
    slow = ema > 22 ? slow + 1 : 0;
    if (slow > 45) {
      slow = 0;
      cool = 90;
      ema = 16.7;
      return true;
    }
    return false;
  };
}

// ---------------------------------------------------------------------------------------------------------
export function mountFalls(host: HTMLElement) {
  const frameEl = host.querySelector<HTMLElement>('[data-exp-frame]');
  const canvas = host.querySelector<HTMLCanvasElement>('[data-exp-canvas]');
  const readout = host.querySelector<HTMLElement>('[data-exp-readout]');
  if (!frameEl || !canvas) return null;
  const R = FallsRenderer.create(canvas);
  if (!R) {
    host.dataset.expFailed = '';
    return null;
  }
  host.dataset.expOn = '';
  const q = new URLSearchParams(location.search);
  const qe = q.get('exposure');
  const pinShort = qe === 'short';
  const pinOpen = qe && /^open:[\d.]+$/.test(qe) ? Number(qe.slice(5)) : null;
  const forceStill = qe === 'still';
  const pinDrops = q.get('drops') !== null && Number.isFinite(Number(q.get('drops'))) ? Number(q.get('drops')) : null;
  const qf = q.get('falls');
  const qPin = qf && /^q[\d.]+$/.test(qf) ? Math.min(1, Math.max(0.2, Number(qf.slice(1)))) : null;
  const spray = new Spray();
  const dr = rng(733);
  const gov = governor();
  let drops: Drop[] = [];
  let visible = false;
  let near = false;
  const io = new IntersectionObserver((es) => {
    for (const e of es) visible = e.isIntersecting;
  }, { rootMargin: '20% 0px' });
  io.observe(frameEl);
  // the rock is drawn a strip at a time from about two screens away, so it is ready before the band is seen
  const ioNear = new IntersectionObserver((es) => {
    for (const e of es) near = e.isIntersecting;
  }, { rootMargin: '220% 0px' });
  ioNear.observe(frameEl);

  // the wipe mask: a small canvas the pointer draws into, fading
  const MW = 160;
  const MH = Math.round(160 / 2.35);
  const mask = document.createElement('canvas');
  mask.width = MW;
  mask.height = MH;
  const mctx = mask.getContext('2d', { willReadFrequently: true })!;
  let wipeLive = false;
  let lastPt: { x: number; y: number } | null = null;
  const onMove = (e: PointerEvent) => {
    const r = frameEl.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) {
      lastPt = null;
      return;
    }
    const from = lastPt ?? { x, y };
    lastPt = { x, y };
    if (Math.hypot(x - from.x, y - from.y) < 0.5 && wipeLive) return;
    const rad = 26;
    drops = drops.filter((d) => {
      const t = Math.max(0, Math.min(1, ((d.x - from.x) * (x - from.x) + (d.y - from.y) * (y - from.y)) / Math.max(1, (x - from.x) ** 2 + (y - from.y) ** 2)));
      const px = from.x + (x - from.x) * t;
      const py = from.y + (y - from.y) * t;
      return Math.hypot(d.x - px, d.y - py) > rad + d.r * 0.5;
    });
    const sx = MW / r.width;
    const sy = MH / r.height;
    mctx.strokeStyle = 'rgba(255,255,255,0.55)';
    mctx.lineCap = 'round';
    mctx.lineWidth = rad * 1.6 * sx;
    mctx.filter = 'blur(2px)';
    mctx.beginPath();
    mctx.moveTo(from.x * sx, from.y * sy);
    mctx.lineTo(x * sx + 0.01, y * sy);
    mctx.stroke();
    mctx.filter = 'none';
    wipeLive = true;
  };
  frameEl.addEventListener('pointermove', onMove);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) movedAt = performance.now() + 1e9;
    else movedAt = performance.now();
  });
  frameEl.addEventListener('pointerleave', () => (lastPt = null));
  const fadeWipe = (dt: number) => {
    if (!wipeLive) return;
    mctx.globalCompositeOperation = 'destination-out';
    mctx.fillStyle = `rgba(0,0,0,${Math.min(1, dt / 2.6 + 0.004).toFixed(3)})`;
    mctx.fillRect(0, 0, MW, MH);
    mctx.globalCompositeOperation = 'source-over';
    const img = mctx.getImageData(0, 0, MW, MH).data;
    const one = new Uint8Array(MW * MH);
    let any = 0;
    for (let i = 0; i < one.length; i++) {
      one[i] = img[i * 4 + 3];
      any |= one[i] > 2 ? 1 : 0;
    }
    R.setWipe(one, MW, MH);
    if (!any) {
      wipeLive = false;
      R.setWipe(new Uint8Array(4), 2, 2);
    }
  };

  let W = 0;
  let H = 0;
  let still = false;
  let stillDone = '';
  let sized = false;
  let last = -1;
  let lastScroll = -1;
  let movedAt = -1e9;
  let open = false;
  let openedAt = 0;
  let openScroll = 0;
  let nextFrameAt = 0;
  let mixK = 0;
  let mistK = 0;
  let simT = 0;
  let lastRead = '';
  /** stack frames still to take at once (the still frame, a pinned exposure), a few per animation frame */
  let settleLeft = 0;
  const state = { open: false, frames: 0, seconds: 0, drops: 0, mix: 0, mist: 0, q: 1, rock: 0 };

  const setRead = (txt: string) => {
    if (!readout || txt === lastRead) return;
    lastRead = txt;
    readout.textContent = txt;
  };
  const advance = (dt: number) => {
    simT += dt;
    spray.step(dt);
  };
  /** take up to `max` of the pending settle frames, each 1/CAMERA_FPS s of the field apart */
  const settleSome = (max: number) => {
    for (let f = 0; f < max && settleLeft > 0; f++, settleLeft--) {
      for (let s = 0; s < 4; s++) advance(1 / CAMERA_FPS / 4);
      R.addFrame(simT, spray);
    }
  };
  const startSettle = (frames: number) => {
    // the water runs for a second and a half before the first frame, so the spray is in the air
    for (let i = 0; i < 90; i++) advance(1 / 60);
    R.open();
    settleLeft = frames;
  };

  const spawnDrop = (now: number) => {
    drops.push({ x: dr() * W, y: Math.pow(dr(), 1.3) * H * 0.95, r: 0, grow: 2.6 + Math.pow(dr(), 2.2) * 11, born: now, vy: 0, run: false, a: 0, trail: 0 });
  };
  const STILL_FRAMES = 90;

  return {
    state,
    wants: () => !still ? visible || (near && !R.rockReady) : near && stillDone === '' && W > 0,
    frame(st: { vw: number; vh: number; scrollY: number; reducedMotion: boolean; now: number }) {
      const rect = frameEl.getBoundingClientRect();
      const nowStill = st.reducedMotion || st.vw < 768 || forceStill;
      if (rect.width !== W || rect.height !== H || nowStill !== still) {
        W = rect.width;
        H = rect.height;
        still = nowStill;
        sized = false;
        stillDone = '';
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (still) {
        // the still: the rock and ninety stack frames, drawn a little at a time while the band is near
        const key = `${W}x${H}`;
        if (stillDone === key || W <= 0 || !near) return;
        if (!sized) {
          R.resize(W, H, dpr, qPin);
          sized = true;
          settleLeft = 0;
        }
        if (!R.rockReady) {
          R.stepRock(2);
          if (R.rockReady) startSettle(STILL_FRAMES);
          return;
        }
        settleSome(3);
        if (settleLeft === 0) {
          R.exposeLive(simT, spray);
          R.show(1, [], 0);
          stillDone = key;
          setRead(`${STILL_FRAMES} frames · ${(STILL_FRAMES / CAMERA_FPS).toFixed(1)} s`);
        }
        return;
      }
      if (!visible && pinOpen === null) {
        // off screen the exposure ends: coming back always starts at the short shutter, with nothing carried over, and
        // the shutter waits its 0.6 s of stillness from the moment the band is back
        movedAt = st.now;
        open = false;
        mixK = 0;
        mistK = 0;
        if (pinDrops === null) drops = [];
        lastScroll = -1;
      }
      if (!visible && !near) {
        // off screen: no work; the buffers are let go only when it is far away (never while scrolling past)
        const far = rect.bottom < -st.vh * 3 || rect.top > st.vh * 4;
        if (sized && far) {
          R.release();
          sized = false;
        }
        last = -1;
        return;
      }
      if (!sized) {
        R.resize(W, H, dpr, qPin);
        sized = true;
        settleLeft = 0;
      }
      if (!R.rockReady) {
        // a strip a frame while it is coming; four when it is already on screen
        R.stepRock(visible ? 4 : 1);
        if (R.rockReady) {
          startSettle(pinOpen !== null ? Math.round(pinOpen * CAMERA_FPS) : 0);
          if (pinOpen !== null) {
            open = true;
            mixK = 1;
            openedAt = st.now;
          }
          if (pinDrops !== null) {
            drops = [];
            for (let i = 0; i < pinDrops; i++) {
              spawnDrop(st.now);
              const d = drops[drops.length - 1];
              d.r = d.grow * (0.6 + dr() * 0.6) + 2;
              d.a = 1;
            }
          }
        }
        last = -1;
        return;
      }
      if (!visible) {
        last = -1;
        return;
      }
      if (settleLeft > 0) settleSome(4);
      const dtMs = last < 0 ? 1000 / 60 : st.now - last;
      const dt = Math.min(0.05, dtMs / 1000);
      last = st.now;
      // the governor: if frames run long while the band is drawing, its water is drawn at fewer pixels
      if (qPin === null && gov(dtMs) && R.stepDown()) {
        if (open) {
          openedAt = st.now;
          nextFrameAt = st.now;
        }
      }
      // the shutter: it opens once the page has been still for STILL_MS with the band well on screen, and stays open
      // through small jitters (a trackpad at rest); a real scroll closes it and the count starts again from zero
      if (lastScroll !== st.scrollY) {
        if (lastScroll >= 0 && (!open || Math.abs(st.scrollY - openScroll) > JITTER_PX)) movedAt = st.now;
        lastScroll = st.scrollY;
      }
      const onScreen = Math.min(rect.bottom, st.vh) - Math.max(rect.top, 0) > rect.height * 0.5;
      if (!onScreen) movedAt = st.now;
      const settled = st.now - movedAt > STILL_MS && !document.hidden;
      const wantOpen = pinOpen !== null ? true : pinShort ? false : settled;
      if (pinOpen === null) advance(dt);
      if (wantOpen && !open) {
        open = true;
        openedAt = st.now;
        openScroll = st.scrollY;
        R.open();
        nextFrameAt = st.now;
      } else if (!wantOpen && open) {
        open = false;
      }
      // the stack: on the camera's own clock, a frame when one is due, never more than one per animation frame, and no
      // debt carried over a stall (a frame that comes late moves the next one on)
      if (open && pinOpen === null && st.now >= nextFrameAt) {
        if (R.n < 9999) R.addFrame(simT, spray);
        nextFrameAt = Math.max(nextFrameAt + 1000 / CAMERA_FPS, st.now + (1000 / CAMERA_FPS) * 0.5);
      }
      // the cross-dissolve between the short shutter and the mean
      const target = open ? 1 : 0;
      mixK += (target - mixK) * Math.min(1, dt / (open ? 0.35 : 0.5));
      if (!open && mixK < 0.01) mixK = 0;
      if (mixK < 0.999 || !open) R.exposeLive(simT, spray);
      // drops on the glass while the shutter is open
      if (pinDrops === null) {
        if (open && R.n > 8 && dr() < dt * 7 && drops.length < 46) spawnDrop(st.now);
        for (const d of drops) {
          const age = (st.now - d.born) / 1000;
          if (!d.run) {
            d.r = d.grow * smooth(age / 2.2);
            d.a = smooth(age / 0.8);
            if (d.grow > 8 && age > 2.5 && dr() < dt * 0.5) d.run = true;
          } else {
            d.vy = Math.min(70, d.vy + dt * 60);
            d.y += d.vy * dt;
            d.x += Math.sin(d.y * 0.07 + d.grow) * 0.15;
            d.trail += d.vy * dt;
            if (d.trail > 9 && drops.length < 47) {
              d.trail = 0;
              drops.push({ x: d.x + (dr() - 0.5), y: d.y - d.r * 1.2, r: 0, grow: 0.7 + dr() * 0.9, born: st.now - 1500, vy: 0, run: false, a: 1, trail: 0 });
            }
          }
        }
        if (!open) for (const d of drops) d.a -= dt * 1.2;
        drops = drops.filter((d) => (open ? true : d.a > 0) && d.y < H + 20);
      }
      fadeWipe(dt);
      state.open = open;
      state.frames = R.n;
      state.seconds = R.n / CAMERA_FPS;
      state.drops = drops.length;
      state.mix = mixK;
      state.q = R.q;
      state.rock = R.rockReady ? 1 : 0;
      // the condensation: it gathers from about a second after the shutter opens, and clears when it closes
      const mistTarget = open ? 0.72 * smooth((R.n / CAMERA_FPS - 1) / 3.5) : 0;
      mistK += (mistTarget - mistK) * Math.min(1, dt / (open ? 1.2 : 0.4));
      state.mist = mistK;
      R.show(mixK, drops, st.now / 1000, mistK);
      setRead(open && R.n > 0 ? `${R.n} frames · ${((st.now - openedAt) / 1000).toFixed(1)} s open` : 'shutter 1/500 s');
    },
  };
}

/** For the Node checks: the solved scene and how many of each kind the shaders carry. */
export const FALLS_SCENE = { streams: STREAMS as Stream[], films: FILMS, boils: BOILS, NS, NB, NF: FILMS.length, boulders: BOULDERS.length };
export type { V3 };
/** The shaders' sources, for the offline compile check (scratchpad falls/glcheck). */
export const FALLS_SHADERS = { VS_Q, ROCK_FS, WATER_FS, PART_VS, PART_FS, NOISE_FS, ACC_FS, SHOW_FS };
