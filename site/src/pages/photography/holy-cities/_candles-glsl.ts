// Shaders for the candle ground (_candles.ts). WebGL2. Everything is in display (sRGB-encoded) values, as the
// photograph's samples are; additive light is dithered where it is written.
//
//   GLOW   a half-size half-float target. rgb: the light in the air round each stand. a: more light on the floor
//          (the streak of a stand's flames reflected toward the viewer; the pool of a clicked candle past the 32).
//   BACK   the picture's ground: dark (transparent: the canvas is premultiplied, its alpha the light's brightest
//          channel, so where nothing is lit the room's own ground shows), and the church seen only by the stands' light: each pixel's ray is cast
//          against a worn stone floor, two rows of columns (plinth, base, shaft, block) and the wall over their
//          arches, and what it meets is lit by up to 32 stands (falling off with distance, turned from the light on
//          the round of a shaft, shadowed on the floor by the column a stand is next to). Over it the air's light and
//          the dome's light (the sixteen windows and the lantern's eye, glowing, their light on the ribs between
//          and on the shell; off since October 5, 2026); all brought to nothing behind text and over the picture's
//          top, foot and sides (uEdge), so it has no edge on any ground.
//   CANDLE instanced, far to near, premultiplied over: a stand's stem to the floor, its tray (sand lit by its
//          flames, the lip a fine line), a taper (lit from its own flame and its stand's), a flame (teardrop body,
//          blue foot, wick, tight halo).
//
// The arch (October 7, 2026; the opening picture in the room, _candles-wall.ts archPlan). NAVE_FS is BACK built with
// ARCH defined, NAVE_CANDLE_FS the same of CANDLE; the ending and the lab page keep BACK_FS and CANDLE_FS, whose
// source is unchanged by it.
//   NAVE   the same church, but the eye's height is a uniform that changes with the page (uCam.z), and every ray
//          first passes a wall a metre thick with an arched opening in it: outside the opening's outline on the
//          wall's face nothing is drawn (alpha 0: the wall's own canvas shows); a ray that leaves the opening's
//          section between the wall's two faces meets the reveal (jamb, intrados or the sill's top), which is the
//          wall's own stone (the blocks, the baked surface and the colour of _candles-ground-glsl.ts, the joints of
//          the face's voussoirs and quoins carried round the arris) lit by the stands within; any other ray goes on
//          into the church, which now has a pointed vault with ribs over the arcades, lit from below. Opaque inside
//          the outline, so there is one antialiased line between wall and nave and no other edge.
//   CANDLE in the arch: each fragment is cut to what can be seen of the nave, the opening's outline on the wall's
//          face and the same outline on its back as the eye's height projects it.
//   LAMP   a hanging lamp in the nave (the lamp of _candles-lights.ts, as a texture) in the nave's perspective, cut
//          the same way.

import { ARCH_SDF, ARCH_STONES, NOISE, STONE_FACE, STONE_SHADE } from './_candles-ground-glsl';

const HASH = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float tri(vec2 p){ return hash12(p) + hash12(p + 17.31) - 1.0; }
`;

export const GLOW_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
layout(location=1) in vec4 g0; // x, y (css px), rx, ry
layout(location=2) in vec4 g1; // intensity, kind (0 air, 1 pool on the floor, 2 reflection), -, -
uniform vec2 uRes;
out vec2 vQ;
flat out vec2 vI;
void main(){
  vec2 q = a_c * 2.0 - 1.0;
  vQ = q;
  vI = g1.xy;
  vec2 p = g0.xy + q * g0.zw;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;

export const GLOW_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vQ;
flat in vec2 vI;
uniform vec3 uWarm;
uniform vec3 uDeep;
out vec4 o;
void main(){
  float r2 = dot(vQ, vQ);
  float w = smoothstep(1.0, 0.25, r2);
  if (vI.y < 0.5) {
    float f = (1.0 / (1.0 + r2 * 14.0)) * w;
    float n = (1.0 / (1.0 + r2 * 90.0)) * w;
    o = vec4((uDeep * f + uWarm * n * 0.55) * vI.x, 0.0);
  } else if (vI.y < 1.5) {
    o = vec4(0.0, 0.0, 0.0, vI.x * w / (1.0 + r2 * 7.0));
  } else {
    float ax = exp(-vQ.x * vQ.x * 3.2);
    float ay = smoothstep(1.0, 0.0, abs(vQ.y)) ;
    o = vec4(0.0, 0.0, 0.0, vI.x * ax * ay * ay);
  }
}`;

export const BACK_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
out vec2 vUv;
void main(){ vUv = a_c; gl_Position = vec4(a_c * 2.0 - 1.0, 0.0, 1.0); }`;

const backFs = (arch: boolean) => /* glsl */ `#version 300 es
${arch ? '#define ARCH 1' : ''}
precision highp float;
in vec2 vUv;
uniform sampler2D uGlow;
uniform vec2 uRes;       // css px
uniform float uPx;       // canvas px per css px
uniform vec4 uRect[8];   // keep clear: left, top, right, bottom (css px in the window)
uniform int uRects;
uniform vec2 uClear;     // light is nothing inside x, whole beyond y (css px from a rectangle)
uniform vec4 uDark;      // the rail's text (one box, css px in the window): no light behind it
uniform vec2 uDarkF;     // on (0 or 1), and how far from it the light is whole again (css px)
uniform vec3 uEdge;      // the light falls off to nothing over this many css px at the picture's top, its foot, its sides
uniform vec4 uRing;      // centre x, y; radius; opacity
uniform vec3 uRingK;     // windows, eye, the light on the ribs (each 0..1)
uniform vec4 uCam;       // horizon y (css px), focal length (css px), eye height (m), where the viewer stands (m)
uniform float uCx;       // the vanishing point's x (css px)
uniform float uFade;     // the whole ground's light, 0..1
uniform float uTime;
uniform vec4 uLight[32]; // a stand's light: x, height, z (m), strength
uniform vec4 uLightB[32];// the column whose shadow it throws on the floor: x, z (m; far away if none); -, -
uniform int uLights;
uniform vec4 uRows;      // the two rows of columns: the left's x, the right's x, the left's first z, the right's first z (m)
uniform float uBay;      // from one column to the next (m)
uniform float uGain;
uniform vec3 cGlass, cGoldB, cGold, cGoldD, cEye, cFloor, cShaft;
out vec4 o;
#ifdef ARCH
uniform vec4 uArch;      // the opening on the wall's face, in this canvas's css px: its axis x, its sill's y, half its width, the springing's height over the sill
uniform vec4 uArch2;     // its arcs' centres beyond the axis (px); px per metre on the wall's face; the face's distance, the back's (m)
uniform vec4 uArch3;     // the sill's top over the floor (m); the floor's document y; -; -
uniform sampler2D uDetail; // the wall's baked surface (_candles-ground-glsl.ts DETAIL_FS)
uniform vec3 uAlbedo, uDeep, uWarm; // the wall's stone, a dim light's tint, the candles' light
uniform float uBounce;   // the lit floor's light on what is over it
${NOISE}
float tri(vec2 p){ return hash12(p) + hash12(p + 17.31) - 1.0; }
float vnoise(vec2 p){ return vnoise(p, 0.0); }
${ARCH_SDF}
${ARCH_STONES}
${STONE_FACE}
${STONE_SHADE}
#else
${HASH}
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
#endif
float fbm(vec2 p){ return 0.55 * vnoise(p) + 0.28 * vnoise(p * 2.13 + 5.1) + 0.17 * vnoise(p * 4.7 + 11.3); }
float sdBox(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
// how much of a pixel e wide a line of half-width w covers, d from its middle
float cover(float d, float w, float e){ return clamp((w - d) / e + 0.5, 0.0, 1.0) * min(1.0, 4.0 * w / e); }

// The dome's light: no outline, no drawn rib. Sixteen windows of glass, each with the bloom of its own light; that
// light lying along the ribs between them, strongest at the drum and gone before the lantern; the gilded shell
// glowing inside the drum; the lantern's eye.
vec3 ring(vec2 p){
  float R = uRing.z;
  vec2 d = p - uRing.xy;
  float r = length(d);
  if (r > R * 2.6) return vec3(0.0);
  float seg = 6.28318530718 / 16.0;
  float ang = atan(d.x, -d.y);
  float a = mod(ang + seg * 0.5, seg) - seg * 0.5;      // angle from the nearest window's axis
  float id = mod(floor((ang + seg * 0.5) / seg), 16.0);
  vec2 q = vec2(r - R, a * r);                          // along the radius, across it
  vec3 c = vec3(0.0);
  float breath = 0.92 + 0.08 * sin(uTime * 0.55 + ang * 3.0);
  float wl = R * 0.105, ww = R * 0.064;
  float sd = sdBox(q, vec2(wl, ww), ww * 0.45);
  float soft = max(1.0 / uPx, R * 0.012);
  float pane = smoothstep(soft, -soft, sd);
  // the glass is brightest in its middle; one mullion, hardly darker
  float mull = 1.0 - 0.22 * smoothstep(ww * 0.14, 0.0, abs(q.y)) * smoothstep(R * 0.03, R * 0.06, R);
  c += cGlass * pane * (0.78 + 0.22 * smoothstep(ww, 0.0, abs(q.y))) * mull * breath * uRingK.x;
  float out_ = max(sd, 0.0);
  c += (cGoldB * 0.5 * exp(-out_ / (R * 0.03)) + cGold * 0.42 / (1.0 + pow(out_ / (R * 0.13), 2.0)) + cGoldD * 0.34 / (1.0 + pow(out_ / (R * 0.4), 2.0)))
    * (1.0 - pane) * breath * uRingK.x * smoothstep(R * 2.6, R * 1.2, r);
  // the windows' light on the ribs between them: a soft band along each rib, fading inward
  float between = abs(abs(a) - seg * 0.5) * r;
  float ribW = R * 0.02 + r * 0.04;
  float rib = exp(-pow(between / ribW, 2.0)) * smoothstep(R * 0.1, R * 0.5, r) * smoothstep(R * 0.9, R * 0.74, r);
  c += mix(cGoldD, cGold, smoothstep(R * 0.3, R * 0.85, r)) * rib * 0.42 * pow(r / R, 1.5) * uRingK.z;
  // the gilded shell catching it inside the drum, brightest under the windows
  c += mix(cGoldD, cGold, 0.3) * (0.1 + 0.22 * pow(clamp(r / R, 0.0, 1.0), 2.2)) * smoothstep(R * 0.96, R * 0.8, r) * (0.9 + 0.1 * sin(uTime * 0.4 + ang * 2.0)) * uRingK.z;
  // the lantern's eye
  float e = uRingK.y;
  float er = max(R * 0.075, 2.2);
  float disc = smoothstep(soft, -soft, r - er);
  c += cGlass * disc * e;
  float eo = max(r - er, 0.0);
  c += (cEye * 0.55 * exp(-eo / max(R * 0.035, 3.0)) + cGold * 0.3 / (1.0 + pow(eo / max(R * 0.16, 9.0), 2.0))) * (1.0 - disc) * e;
  return c * uRing.w;
}

// ---- the church: a floor, and two rows of columns carrying arches, seen from eye height down the nave. Each column
// is the one at the left edge of DSC_7346: a square plinth, a round base, a plain shaft; over it a block and the
// arch's springing. Nothing here has a light of its own: it is seen only where a stand's light reaches it.
const float R_SH = 0.32, R_BS = 0.43, H_PL = 0.72, H_BS = 0.94, H_CAP = 3.95, R_CAP = 0.41, H_AB = 4.38, H_TOP = 4.6, PLH = 0.47, ABH = 0.5;
#ifdef ARCH
const float H_V = 6.7, RIB = 0.16, RIBW = 0.56;   // the vault's springing; a rib's depth and width (m)
const float REVEAL_K = 0.2;                       // the stands' light on the reveal, in the wall's own exposure
#endif

void tryCyl(vec3 ro, vec3 rd, vec2 oc, float a, float b, float perp2, float r, float h0, float h1, inout float tb, inout vec3 nb, inout float eb){
  float disc = r * r - perp2;
  if (disc <= 0.0) return;
  float t = (-b - sqrt(disc * a)) / a;
  float h = ro.y + rd.y * t;
  if (t > 0.0 && t < tb && h >= h0 && h <= h1) {
    tb = t;
    nb = normalize(vec3(oc.x + rd.x * t, 0.0, oc.y + rd.z * t));
    eb = (r - sqrt(max(perp2, 0.0))) * uCam.y / t * uPx;
  }
}
void tryCap(vec3 ro, vec3 rd, vec2 oc, float h, float r, float up, inout float tb, inout vec3 nb, inout float eb){
  if (rd.y * up >= 0.0) return;
  float t = (h - ro.y) / rd.y;
  vec2 q = oc + rd.xz * t;
  if (t > 0.0 && t < tb && dot(q, q) < r * r) { tb = t; nb = vec3(0.0, up, 0.0); eb = (r - length(q)) * uCam.y / t * uPx * abs(rd.y) * 3.0 + 0.5; }
}
void tryBox(vec3 ro, vec3 rd, vec3 lo, vec3 hi, inout float tb, inout vec3 nb, inout float eb){
  vec3 inv = 1.0 / (rd + vec3(1e-6) * (1.0 - abs(sign(rd))));
  vec3 t0 = (lo - ro) * inv, t1 = (hi - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  float tn = max(max(tmin.x, tmin.y), tmin.z), tf = min(min(tmax.x, tmax.y), tmax.z);
  if (tn > tf || tn <= 0.0 || tn >= tb) return;
  tb = tn;
  nb = -sign(rd) * step(tmin.yzx, tmin.xyz) * step(tmin.zxy, tmin.xyz);
#ifdef ARCH
  // (its outline, as the columns have theirs: how far inside the block's edge the ray runs, in canvas px; seen from
  // above and below a block's edges lie across the pixels, and stepped without this)
  eb = (tf - tn) * length(rd) * uCam.y / tn * uPx * 0.6 + 0.25;
#else
  eb = 1e3;
#endif
}
void column(vec3 ro, vec3 rd, vec2 c, inout float tb, inout vec3 nb, inout float eb){
  vec2 oc = ro.xz - c;
  float a = dot(rd.xz, rd.xz), b = dot(oc, rd.xz);
  float perp2 = dot(oc, oc) - b * b / a;
  if (perp2 > 0.52 || b > 0.0) return;
  tryCyl(ro, rd, oc, a, b, perp2, R_SH, H_BS, H_CAP, tb, nb, eb);
  tryCyl(ro, rd, oc, a, b, perp2, R_BS, H_PL, H_BS, tb, nb, eb);
  tryCap(ro, rd, oc, H_BS, R_BS, 1.0, tb, nb, eb);
  tryCyl(ro, rd, oc, a, b, perp2, R_CAP, H_CAP, H_AB, tb, nb, eb);
  tryCap(ro, rd, oc, H_CAP, R_CAP, -1.0, tb, nb, eb);
  tryBox(ro, rd, vec3(c.x - PLH, 0.0, c.y - PLH), vec3(c.x + PLH, H_PL, c.y + PLH), tb, nb, eb);
  tryBox(ro, rd, vec3(c.x - ABH, H_AB, c.y - ABH), vec3(c.x + ABH, H_TOP, c.y + ABH), tb, nb, eb);
}

vec3 church(vec2 p, float floorGlow){
  vec3 ro = vec3(0.0, uCam.z, uCam.w);
  vec3 rd = vec3((p.x - uCx) / uCam.y, (uCam.x - p.y) / uCam.y, 1.0);
  float tb = 1e9, eb = 1e3, kind = -1.0, arch = 0.0;
  vec3 nb = vec3(0.0);
#ifdef ARCH
  if (rd.y < -1e-4 && ro.y > 0.0) { tb = ro.y / -rd.y; nb = vec3(0.0, 1.0, 0.0); kind = 0.0; }
#else
  if (rd.y < -1e-4) { tb = ro.y / -rd.y; nb = vec3(0.0, 1.0, 0.0); kind = 0.0; }
#endif
  for (int s = 0; s < 2; s++) {
    float X = s == 0 ? uRows.x : uRows.y;
    float z0 = s == 0 ? uRows.z : uRows.w;
    if (rd.x * X <= 0.0) continue;
    float tx = X / rd.x;                       // where it crosses the row's own plane
    float t0 = tb;
    for (int j = 0; j < 8; j++) column(ro, rd, vec2(X, z0 + float(j) * uBay), tb, nb, eb);
    if (tb < t0) kind = 1.0;
    // the wall over the arches, in the row's plane
    float h = ro.y + rd.y * tx;
#ifdef ARCH
    if (h > H_TOP && h < H_V && tx < tb) {
#else
    if (h > H_TOP && tx < tb) {
#endif
      float zl = ro.z + tx - z0;
      float bi = floor(zl / uBay);
      if (bi >= 0.0 && bi < 7.0) {
        float Ra = uBay * 0.5 - ABH + 0.06;
        float r = length(vec2(zl - (bi + 0.5) * uBay, h - H_TOP));
        float e = (r - Ra) * uCam.y / tx * uPx * abs(rd.x) * 2.0;
        if (e > 0.0) { tb = tx; nb = vec3(-sign(X), 0.0, 0.0); eb = e + 0.3; kind = 2.0; arch = r - Ra; }
      }
    }
  }
#ifdef ARCH
  // the vault over the arcades: pointed, two arcs struck from beyond the axis like the arch in the wall; a rib across
  // it over each pair of columns, standing RIB inside it
  float rib = 0.0;
  {
    float X = uRows.y, cv = 0.2 * X, ax = abs(rd.x), sx = rd.x < 0.0 ? -1.0 : 1.0;
    float A = ax * ax + rd.y * rd.y, B = ax * cv + (ro.y - H_V) * rd.y, C0 = cv * cv + (ro.y - H_V) * (ro.y - H_V);
    float Rv = X + cv, Rr = Rv - RIB;
    float dv = B * B - A * (C0 - Rv * Rv);
    if (dv > 0.0) {
      float tv = (-B + sqrt(dv)) / A;
      float yv = ro.y + rd.y * tv;
      if (tv > 0.0 && tv < tb && yv > H_V) {
        float t = tv, R1 = Rv;
        vec3 n = vec3(0.0);
        float dr = B * B - A * (C0 - Rr * Rr);
        if (dr > 0.0) {
          float tr = (-B + sqrt(dr)) / A;
          if (tr > 0.0 && ro.y + rd.y * tr > H_V) {
            float zb = (tr - uRows.z) / uBay;
            float m = floor(zb + 0.5);
            if (abs(zb - m) * uBay < 0.5 * RIBW && m >= 0.0) { t = tr; R1 = Rr; rib = 1.0; }                       // its soffit
            else {
              float zn = uRows.z + max(0.0, ceil(zb - 0.5 * RIBW / uBay)) * uBay - 0.5 * RIBW;                      // the next rib's near face
              if (zn > tr && zn < tv) { t = zn; n = vec3(0.0, 0.0, -1.0); rib = 2.0; }
            }
          }
        }
        if (rib < 1.5) n = -vec3(sx * (ax * t + cv), ro.y + rd.y * t - H_V, 0.0) / R1;
        tb = t; nb = n; kind = 3.0; eb = 1e3;
      }
    }
  }
#endif
  if (tb > 1e8) return vec3(0.0);
  vec3 P = ro + rd * tb;
  // the stands' light on it
  float E = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= uLights) break;
    vec3 L = uLight[i].xyz - P;
    float d2 = dot(L, L);
    float ndl = max((dot(nb, L) * inversesqrt(d2) + 0.18) / 1.18, 0.0);
    float e = uLight[i].w * ndl / (0.22 + d2);
    if (kind < 0.5) {
      float rho = length(L.xz);
      e *= mix(0.35, 1.0, smoothstep(0.1, 0.55, rho));       // under its own tray
      // the shadow of the column it stands by
      vec2 cc = uLightB[i].xy - P.xz;
      float along = clamp(dot(cc, L.xz) / max(rho * rho, 1e-4), 0.0, 1.0);
      float off = length(cc - L.xz * along);
      e *= mix(1.0, smoothstep(PLH * 0.75, PLH * 1.25 + 0.5 * along, off), step(0.001, along) * step(along, 0.999));
    }
    E += e;
  }
#ifdef ARCH
  // what stands over the lit floor takes its light too: more of it the more it faces down
  if (kind > 0.5) E = E * (1.0 + 1.6 * smoothstep(1.5, 6.0, P.y)) + uBounce * (0.3 + 0.7 * max(-nb.y, 0.0)) * smoothstep(0.8, 4.5, P.y) / (1.0 + 0.0035 * P.z * P.z);
#endif
  float v = 1.0 - exp(-E * uGain);
  v = kind < 0.5 ? pow(v, 1.12) * 0.92 : pow(v, 0.7);
  float zr = tb;
  float alb, gloss = 0.0;
  if (kind < 0.5) {
    // worn paving: big slabs, their joints hardly there; the wear takes the light unevenly
    vec2 w = P.xz;
    float ez = zr * zr / (uCam.y * max(uCam.z, 0.05)) / uPx, ex = zr / uCam.y / uPx;   // a canvas pixel on the floor, in metres
    vec2 cell = vec2(1.34, 0.86);
    float row = floor(w.y / cell.y);
    vec2 q = vec2(w.x + cell.x * hash12(vec2(row, 7.0)), w.y) / cell;
    vec2 id = floor(q), f = fract(q);
    float joint = max(cover(min(f.x, 1.0 - f.x) * cell.x, 0.006, ex), cover(min(f.y, 1.0 - f.y) * cell.y, 0.006, ez));
    float near = smoothstep(0.5, 0.06, ez);
    float wear = fbm(w * 0.9 + 3.0);
    alb = (0.6 + 0.75 * wear * wear) * mix(1.0, 0.96 + 0.08 * hash12(id + 3.7), near) * (1.0 - 0.13 * joint * near);
    alb *= 1.0 + 0.1 * near * (vnoise(w * vec2(9.0, 5.0)) - 0.5);
    gloss = 0.35 + 1.1 * smoothstep(0.35, 0.8, fbm(w * 1.7 + 9.0));
    // where a column stands on it
    for (int s = 0; s < 2; s++) {
      float X = s == 0 ? uRows.x : uRows.y;
      float z0 = s == 0 ? uRows.z : uRows.w;
      float i = clamp(floor((w.y - z0) / uBay + 0.5), 0.0, 7.0);
      vec2 dc = abs(w - vec2(X, z0 + i * uBay));
      alb *= 0.45 + 0.55 * smoothstep(PLH, PLH + 0.4, max(dc.x, dc.y));
    }
  } else if (kind < 1.5) {
    float ang = abs(nb.y) > 0.5 ? P.x * 2.0 : atan(nb.x, nb.z);
    // stone: blotched, a little grain; the plinth's block has a worn top edge
    alb = 0.7 + 0.5 * fbm(vec2(ang * 1.3 + P.x * 3.0 + P.z * 1.7, P.y * 1.9)) + 0.1 * (vnoise(vec2(ang * 9.0 + P.x * 23.0 + P.z * 19.0, P.y * 27.0)) - 0.5);
    if (P.y < H_PL + 0.001) alb *= 0.82 + 0.18 * smoothstep(0.0, 0.05, H_PL - P.y) + 0.25 * step(0.5, nb.y);
    alb *= 1.0 - 0.3 * smoothstep(0.035, 0.0, abs(P.y - H_BS)) - 0.25 * smoothstep(0.03, 0.0, abs(P.y - H_CAP));
#ifdef ARCH
  } else if (kind > 2.5) {
    // the vault: plain stone in long courses; a rib a little paler, its arris catching the light
    float arc = atan(P.y - H_V, abs(P.x) + 0.2 * uRows.y) * 1.2 * uRows.y;
    float course = abs(fract(arc / 0.42 + 0.5 * hash12(vec2(floor(P.z / 1.1), 3.0))) - 0.5) * 0.42;
    alb = 0.62 + 0.34 * fbm(vec2(P.z * 0.8, arc * 1.3));
    if (rib < 0.5) alb *= 1.0 - 0.16 * smoothstep(0.03, 0.0, course) * smoothstep(34.0, 10.0, zr);
    else alb *= rib > 1.5 ? 1.05 : 1.16;
#endif
  } else {
    // the wall over the arches: the arch's own edge catches the light from below
    alb = (0.6 + 0.3 * fbm(vec2(P.z * 0.9, P.y * 1.4))) * (1.0 + 1.3 * smoothstep(0.16, 0.0, arch)) * (1.0 - 0.3 * smoothstep(0.02, 0.0, abs(arch - 0.3)));
#ifdef ARCH
    // the string course the vault springs from
    alb *= 1.0 + 0.5 * smoothstep(0.22, 0.16, H_V - P.y) - 0.45 * smoothstep(0.035, 0.0, abs(H_V - P.y - 0.2));
#endif
  }
  vec3 c = mix(cFloor, cShaft, smoothstep(0.3, 1.0, v)) * v * alb;
  if (kind < 0.5) c += (cFloor + cShaft * floorGlow) * floorGlow * gloss * smoothstep(0.25, 8.0, p.y - uCam.x);
  c *= clamp(eb, 0.0, 1.0);
  return c * (1.0 - smoothstep(20.0, 30.0, zr));
}

#ifdef ARCH
// ---- the reveal: the wall's own stone, where a ray leaves the opening between the wall's two faces
// One of its three faces at (u, v) px on it (f 0 the jamb: depth, height over the sill; 1 the sill's top: across,
// depth; 2 the intrados: depth, along the arc from the springing), sx the side: the height out of the joints, as the
// face has it (STONE_FACE), and where it is in the stone (q).
float revealH(float f, vec2 uv, float sx, out vec4 info, out vec2 q) {
  float a = uArch.z, hS = uArch.w, c = uArch2.x, ppm = uArch2.y;
  float deep = (uArch2.w - uArch2.z) * ppm;        // the wall's thickness, px
  float side = sx < 0.0 ? 0.0 : 1.0;
  vec3 b;
  if (f < 0.5) {
    // the quoins turn the corner: long on the face is short in the reveal, and a second stone behind it
    float nJ = jambN(hS);
    float k = jambK(uv.y, nJ, hS);
    float lo = uv.y - jambY(k, nJ, hS), hi = jambY(k + 1.0, nJ, hS) - uv.y;
    float dj = deep * (mod(k, 2.0) < 0.5 ? 0.42 : 0.6) * (0.94 + 0.12 * hash11(k * 7.3 + 1.1));
    float e = min(lo, hi);
    if (deep > 250.0) e = min(e, abs(uv.x - dj));
    b = vec3(e, 613.0 + 31.0 * side + (uv.x > dj && deep > 250.0 ? 7.0 : 0.0), k);
    q = vec2(uv.x + 700.0 * (side + 1.0), uArch3.y - uArch3.x * ppm - uv.y);
  } else if (f < 1.5) {
    // the sill: two rows of slabs, breaking joint
    float row = uv.y < 0.5 * deep ? 0.0 : 1.0;
    float L = 400.0;
    float x = uv.x + (row > 0.5 ? 0.5 * L : 0.0) + 90.0;
    float j = floor(x / L);
    float jl = j * L + 0.3 * L * (hash12(vec2(j, row + 5.0)) - 0.5), jr = (j + 1.0) * L + 0.3 * L * (hash12(vec2(j + 1.0, row + 5.0)) - 0.5);
    if (x < jl) { j -= 1.0; jr = jl; jl = j * L + 0.3 * L * (hash12(vec2(j, row + 5.0)) - 0.5); }
    else if (x >= jr) { j += 1.0; jl = jr; jr = (j + 1.0) * L + 0.3 * L * (hash12(vec2(j + 1.0, row + 5.0)) - 0.5); }
    b = vec3(min(min(x - jl, jr - x), abs(uv.y - 0.5 * deep)), 731.0 + 13.0 * row, j);
    q = vec2(uv.x, uv.y + 9000.0);
  } else {
    // the voussoirs, through the wall: every other one in two stones
    float R = a + c;
    float th = uv.y / R;
    vec3 v = voussoirs(th, R, R * cos(th) - c, a, c);
    float dj = deep * (mod(v.x, 2.0) < 0.5 ? 0.56 : 0.4);
    float e = min(v.y, v.z);
    if (deep > 250.0) e = min(e, abs(uv.x - dj));
    b = vec3(e, 677.0 + 31.0 * side + (uv.x > dj && deep > 250.0 ? 7.0 : 0.0), v.x);
    q = vec2(uv.x + 700.0 * (side + 1.0), uv.y + 5000.0);
  }
  float grain;
  return stoneFace(q, b, info, grain);
}
vec3 reveal(vec3 ro, vec3 rd) {
  float ppm = uArch2.y, D = uArch2.z, DB = uArch2.w;
  float aM = uArch.z / ppm, cM = uArch2.x / ppm, sill = uArch3.x, hS = sill + uArch.w / ppm, R = aM + cM;
  float ax = abs(rd.x), sx = rd.x < 0.0 ? -1.0 : 1.0;
  float t = 1e9, f = -1.0;
  if (ax > 1e-6) { float tj = aM / ax; if (ro.y + rd.y * tj <= hS) { t = tj; f = 0.0; } }
  if (rd.y < -1e-6) { float ts = (sill - ro.y) / rd.y; if (ts > 0.0 && ts < t) { t = ts; f = 1.0; } }
  {
    float A = ax * ax + rd.y * rd.y, B = ax * cM + (ro.y - hS) * rd.y, C = cM * cM + (ro.y - hS) * (ro.y - hS) - R * R;
    float disc = B * B - A * C;
    if (disc > 0.0) { float ta = (-B + sqrt(disc)) / A; if (ta > 0.0 && ta < t && ro.y + rd.y * ta > hS) { t = ta; f = 2.0; } }
  }
  if (f < 0.0) return vec3(0.0);
  t = clamp(t, D, DB);
  vec3 P = ro + rd * t;
  // the face's own frame: along u, along v, out of it
  vec3 Tu, Tv, N;
  vec2 uv;
  if (f < 0.5) { Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(0.0, 1.0, 0.0); N = vec3(-sx, 0.0, 0.0); uv = vec2((t - D) * ppm, (P.y - sill) * ppm); }
  else if (f < 1.5) { Tu = vec3(1.0, 0.0, 0.0); Tv = vec3(0.0, 0.0, 1.0); N = vec3(0.0, 1.0, 0.0); uv = vec2(P.x * ppm + uArch.x, (t - D) * ppm); }
  else {
    float th = atan(P.y - hS, abs(P.x) + cM);
    Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(-sx * sin(th), cos(th), 0.0); N = -vec3(sx * cos(th), sin(th), 0.0);
    uv = vec2((t - D) * ppm, th * R * ppm);
  }
  // the light of the stands within, and of the trays on the sill; the wall itself shades what a light beyond its back
  // cannot see through the opening
  vec3 Dir = vec3(0.0);
  float E = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= uLights) break;
    vec3 L = uLight[i].xyz - P;
    float d2 = dot(L, L);
    float inv = inversesqrt(d2);
    float e = uLight[i].w * max(dot(N, L) * inv + 0.06, 0.0) / (0.3 + d2);
    if (e < 1e-4) continue;
    if (uLight[i].z > DB) {
      vec3 Q = P + L * ((DB - P.z) / L.z);
      e *= smoothstep(0.05, -0.05, sdArch(vec2(Q.x, Q.y - sill) * ppm, uArch.z, uArch.w, uArch2.x) / ppm);
    }
    E += e;
    Dir += e * L * inv;
  }
  vec3 dir = E > 1e-5 ? normalize(vec3(dot(Dir, Tu), dot(Dir, Tv), max(dot(Dir, N), 0.0) + 1e-4)) : vec3(0.0, 0.0, 1.0);
  vec4 info, tmp;
  vec2 q, q2;
  float s = 1.5 / max(uPx, 0.5);
  float h0 = revealH(f, uv, sx, info, q);
  float hu = revealH(f, uv + vec2(s, 0.0), sx, tmp, q2);
  float hv = revealH(f, uv + vec2(0.0, s), sx, tmp, q2);
  vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.1 * info.x;
  vec3 n = normalize(vec3(-(hu - h0) / s + tilt.x, -(hv - h0) / s + tilt.y, 1.0));
  vec3 c = stoneShade(q, info, n, dir, uWarm * (E * REVEAL_K + 0.0012));
  c = 1.0 - exp(-c);
  c = c * c / (c + 0.005);
  return toSrgb(c);
}
#endif

void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
#ifdef ARCH
  // the opening's outline on the wall's face, and on the wall's back as the eye sees it
  vec2 pa = vec2(p.x - uArch.x, uArch.y - p.y);
  float cf = clamp(0.5 - sdArch(pa, uArch.z, uArch.w, uArch2.x) * uPx, 0.0, 1.0);
  if (cf <= 0.0) { o = vec4(0.0); return; }
  float kb = uArch2.w / uArch2.z;
  vec2 eyeA = vec2(0.0, uArch.y - uCam.x);
  float cb = clamp(0.5 - sdArch(eyeA + (pa - eyeA) * kb, uArch.z, uArch.w, uArch2.x) / kb * uPx, 0.0, 1.0);
  vec3 c = vec3(0.0);
  if (cb > 0.0) {
    vec4 g = texture(uGlow, vUv);
    vec3 nave = g.rgb;
    if (uLights > 0 || g.a > 0.0004) nave += church(p, g.a);
    c += nave * cb;
  }
  if (cb < 1.0) c += reveal(vec3(0.0, uCam.z, 0.0), vec3((p.x - uCx) / uCam.y, (uCam.x - p.y) / uCam.y, 1.0)) * (1.0 - cb);
  c += tri(gl_FragCoord.xy) * (0.9 / 255.0) * step(0.0005, max(c.r, c.g));
  o = vec4(max(c, 0.0) * cf, cf);
#else
  vec4 g = texture(uGlow, vUv);
  vec3 c = g.rgb;
  if (uLights > 0 || g.a > 0.0004) c += church(p, g.a);
  if (uRing.w > 0.001) c += ring(p);
  float k = uFade;
  for (int i = 0; i < 8; i++) {
    if (i >= uRects) break;
    vec4 rc = uRect[i];
    vec2 dd = max(max(rc.xy - p, p - rc.zw), 0.0);
    k *= smoothstep(uClear.x, uClear.y, length(dd));
  }
  if (uDarkF.x > 0.5) {
    vec2 dd = max(max(uDark.xy - p, p - uDark.zw), 0.0);
    float t = clamp((length(dd) - 6.0) / uDarkF.y, 0.0, 1.0);
    k *= t * t * (3.0 - 2.0 * t);
  }
  k *= smoothstep(0.0, uEdge.x, p.y) * smoothstep(uRes.y, uRes.y - uEdge.y, p.y) * smoothstep(0.0, uEdge.z, p.x) * smoothstep(uRes.x, uRes.x - uEdge.z, p.x);
  c *= k;
  c += tri(gl_FragCoord.xy) * (0.9 / 255.0) * step(0.0005, max(c.r, c.g));
  c = max(c, 0.0);
  o = vec4(c, min(1.0, max(c.r, max(c.g, c.b))));
#endif
}`;
export const BACK_FS = backFs(false);
export const NAVE_FS = backFs(true);

export const CANDLE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
layout(location=1) in vec4 i0; // x, y (css px in the window; the flame's foot, the tray's centre, or the stem's top), H (flame height; tray rx), its stand's light
layout(location=2) in vec4 i1; // gain, kindle, lean, stretch
layout(location=3) in vec4 i2; // taper length (tray ry; stem length), taper width, seed, kind (0 flame, 1 taper, 2 tray, 3 stem)
layout(location=4) in vec4 i3; // visible, taper tilt, taper bend, gutter
uniform vec2 uRes;     // css px: the canvas's box
uniform float uTop;    // css px: the canvas's top in the picture
uniform float uLeft;   // and its left
uniform float uTime;
out vec2 vP;
out vec2 vS;           // css px in the picture
flat out vec4 v0, v1, v2, v3;
flat out vec3 vDyn; // sway, height factor, phase
void main(){
  float H = i0.z, kind = i2.w, pad = 2.0;
  float s = i2.z, ph = s * 43.0;
  vec2 lo, hi;
  if (kind < 0.5) {
    float E = H * 1.5 + pad;
    lo = vec2(-E, -H * 0.8 - pad); hi = vec2(E, H * 2.3 + pad);
  } else if (kind < 1.5) {
    float hw = i2.y * 0.62 + (abs(i3.y) + abs(i3.z)) * i2.x + pad;
    lo = vec2(-hw, -(i2.x + H * 0.1) - pad); hi = vec2(hw, -H * 0.1 + pad);
  } else if (kind < 2.5) {
    lo = -vec2(H, i2.x) - pad; hi = vec2(H, i2.x) + pad;
  } else {
    lo = vec2(-i2.y * 2.6 - pad, -i2.x - pad); hi = vec2(i2.y * 2.6 + pad, pad);
  }
  vec2 p = mix(lo, hi, a_c);
  vP = p;
  v0 = i0; v1 = i1; v2 = i2; v3 = i3;
  // a slow breath of air crossing the room: stands lean together as it passes, then stand again
  float wave = sin(uTime * 0.47 + s * 2.1 + 1.3 * sin(uTime * 0.11));
  float gust = smoothstep(0.25, 1.0, wave);
  float g = min(1.0, i3.w + 0.45 * gust);
  float sway = i1.z + 0.2 * gust * (0.55 + 0.9 * fract(s * 3.1))
    + (0.06 + 0.05 * g) * sin(uTime * (0.83 + 1.3 * fract(s * 7.13)) + ph)
    + (0.02 + 0.07 * g) * sin(uTime * (2.3 + 2.1 * fract(s * 3.71)) + ph * 1.7)
    + 0.05 * g * sin(uTime * (9.0 + 5.0 * fract(s * 11.3)) + ph * 0.3);
  float hf = i1.w * (1.0
    + 0.07 * sin(uTime * (2.9 + 3.7 * fract(s * 13.7)) + ph * 0.7)
    + (0.03 + 0.08 * g) * sin(uTime * (6.1 + 5.3 * fract(s * 29.3)) + ph * 2.3)
    + 0.02 * sin(uTime * (0.31 + 0.4 * fract(s * 5.9)) + ph));
  vDyn = vec3(sway, hf, ph);
  vec2 sp = i0.xy + vec2(p.x, -p.y);
  vS = sp;
  sp -= vec2(uLeft, uTop);
  if (i3.x <= 0.001) sp = vec2(-9999.0);
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const ARCH_CUT = /* glsl */ `
uniform vec4 uArch;    // the opening on the wall's face, in the picture's css px: its axis x, its sill's y, half its width, the springing's height
uniform vec4 uArch2;   // its arcs' centres beyond the axis (px); the eye's y in the picture; the wall's back over its face, as distances; -
${ARCH_SDF}
// how much of this fragment the opening lets through: its outline on the wall's face and on the wall's back
float archCut(vec2 s, float px) {
  vec2 pa = vec2(s.x - uArch.x, uArch.y - s.y);
  vec2 eyeA = vec2(0.0, uArch.y - uArch2.y);
  float sd = max(sdArch(pa, uArch.z, uArch.w, uArch2.x), sdArch(eyeA + (pa - eyeA) * uArch2.z, uArch.z, uArch.w, uArch2.x) / uArch2.z);
  return clamp(0.5 - sd * px, 0.0, 1.0);
}
`;

const candleFs = (arch: boolean) => /* glsl */ `#version 300 es
${arch ? '#define ARCH 1' : ''}
precision highp float;
in vec2 vP;
in vec2 vS;
flat in vec4 v0, v1, v2, v3;
flat in vec3 vDyn;
uniform float uPx;
uniform float uTime;
uniform float uFade;
uniform vec2 uPic;     // the picture, css px
uniform vec3 uEdge;    // its light's fall-off at the top, the foot, the sides (css px)
uniform vec3 cCore, cEdge, cTaperLit, cTaperMid, cTaperDark, cHalo;
out vec4 o;
${HASH}
#ifdef ARCH
${ARCH_CUT}
#endif
void main(){
  float H = v0.z, al = v0.w, kind = v2.w, seed = v2.z, vis = v3.x;
  float aa = 0.7 / uPx;
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  if (kind < 0.5) {
    // ---- the flame
    float k = v1.y;
    float grow = k * k * (3.0 - 2.0 * k);
    float flare = 1.0 + 0.22 * sin(3.14159 * clamp(k * 1.25 - 0.25, 0.0, 1.0)) * step(k, 0.999);
    float hf = vDyn.y * mix(0.16, 1.0, grow) * flare;
    vec2 u = vP / H;
    float yy = u.y / hf;
    float yc = clamp(yy, 0.0, 1.25);
    float cx = vDyn.x * pow(yc, 1.55) * hf + 0.014 * sin(yy * 6.5 - uTime * (8.0 + 5.0 * fract(seed * 3.3)) + vDyn.z) * yc * yc;
    float Wm = (0.145 + 0.06 * fract(seed * 5.37)) * mix(0.6, 1.0, grow);
    float f = sqrt(max(yy + 0.05, 0.0)) * pow(max(1.0 - yy, 0.0), 1.25) / 0.39;
    float hw = Wm * f;
    float dx = abs(u.x - cx) - hw;
    float d = max(dx * (1.0 - 0.35 * smoothstep(0.5, 1.0, yy)), max(yy - 1.0, -0.05 - yy) * hf) * H; // css px, + outside
    float cov = smoothstep(aa, -aa, d);
    float e = clamp(-dx / max(hw, 1e-4), 0.0, 1.0);
    float body = smoothstep(0.02, 0.3, yy);
    float core = smoothstep(0.02, 0.5, e) * body * (1.0 - 0.45 * smoothstep(0.72, 1.0, yy));
    vec3 fc = mix(cEdge, cCore, core);
    fc = mix(cEdge * vec3(0.82, 0.45, 0.2), fc, smoothstep(0.0, 0.22, e * 0.6 + body * 0.5));
    vec3 em = fc * cov * (0.16 + 0.84 * body);
    // the foot: blue, mostly at the rim, the wick showing through
    float foot = cov * (1.0 - smoothstep(0.03, 0.27, yy));
    em += vec3(0.1, 0.24, 0.95) * 0.55 * foot * (0.35 + 0.65 * (1.0 - e));
    // the halo: tight, by distance from the flame's own edge; then a little air
    float dn = max(d, 0.0) / H;
    float r = length(vec2(u.x - cx * 0.5, (u.y - 0.45 * hf) * 0.72));
    float win = smoothstep(1.45, 0.6, r);
    vec3 halo = (cHalo * 0.9 * exp(-dn / 0.075) + cHalo * vec3(0.5, 0.2, 0.08) * 0.42 / (1.0 + 16.0 * r * r)) * win * (1.0 - cov) * grow;
    // the wick: a fine dark line into the flame's foot, its tip an ember
    float wy = u.y;
    float wcx = 0.035 * (fract(seed * 17.3) - 0.5) * 2.0 * smoothstep(-0.1, 0.17, wy);
    float wd = max(abs(u.x - wcx) - 0.016, max(wy - 0.17, -0.11 - wy)) * H;
    float wick = smoothstep(aa, -aa, wd) * step(5.0, H);
    float ember = exp(-pow(length(vec2(u.x - wcx, wy - 0.16)) / 0.035, 2.0)) * step(5.0, H);
    // a farther flame is a deeper gold, not a grey one
    float far = clamp(1.0 - v1.x, 0.0, 1.0);
    em = mix(em, cEdge * dot(em, vec3(0.3, 0.6, 0.1)) * 1.25, far * 0.75) * (1.0 - 0.3 * far);
    float gain = v1.x * vis;
    col = (em * (1.0 - 0.75 * wick * (1.0 - body)) * vis + halo * gain) * min(1.0, 0.35 + k * 2.0) + cEdge * ember * 0.7 * gain * min(1.0, k * 4.0);
    alpha = max(wick * 0.92, cov * core * 0.7) * vis;
    col *= 1.0 - wick * 0.35 * (1.0 - cov);
  } else if (kind < 1.5) {
    // ---- the taper: lit by its own flame from the top, by the stand's light along its length
    float L = v2.x, w = v2.y;
    float dTop = -H * 0.1 - vP.y;
    float tl = clamp(dTop / L, 0.0, 1.0);
    float cxT = v3.y * dTop + v3.z * dTop * dTop / L;
    float hw = w * 0.5 * (0.9 + 0.2 * tl);
    float ac = (vP.x - cxT) / hw;
    float dT = max((abs(ac) - 1.0) * hw, max(-dTop, dTop - L));
    float cov = smoothstep(aa, -aa, dT) * min(1.0, w * uPx / 1.2);
    float dn = dTop / H;
    float lit = v1.x * v1.y;
    float own = lit / (1.0 + dn * dn * 0.8);
    float cyl = 0.36 + 0.64 * sqrt(max(1.0 - ac * ac, 0.0));
    float light = own * 0.85 + al * 0.2;
    vec3 body = mix(cTaperDark, cTaperMid, smoothstep(0.03, 0.42, light));
    body = mix(body, cTaperLit * vec3(1.0, 0.88, 0.8), smoothstep(0.38, 1.0, light));
    col = body * (0.22 + 0.78 * min(1.0, light * 1.15)) * cyl;
    // the wax just under the flame lets its light through; the melted rim catches it
    col += mix(cTaperLit, cEdge, 0.5) * 0.3 * lit * exp(-dn / 0.4) * cyl + cCore * 0.22 * lit * smoothstep(0.1, 0.0, dn);
    // a neighbour's light along one edge
    float side = smoothstep(0.55, 1.0, ac * (fract(seed * 9.1) < 0.5 ? 1.0 : -1.0));
    col += cTaperLit * side * al * 0.35;
    alpha = cov * vis * smoothstep(0.0, 0.35, v1.y);
    col *= alpha;
  } else if (kind < 2.5) {
    // ---- the tray: sand lit from above, its lip a fine line
    vec2 rxy = vec2(H, v2.x);
    vec2 q = vP / rxy;
    float rr = length(q);
    float de = (rr - 1.0) * rr / max(length(vP / (rxy * rxy)), 1e-5);
    float lt = al * (0.4 + 0.6 * v1.y);
    float inside = smoothstep(aa, -aa, de);
    float grain = 0.6 + 0.8 * hash12(floor((vP + 500.0 * seed) * uPx * 0.75));
    vec3 sand = cTaperMid * lt * 0.62 * grain * smoothstep(1.0, 0.2, rr);
    float lw = max(0.5, H * 0.006);
    float lip = smoothstep(lw + 0.75 / uPx, max(lw - 0.75 / uPx, 0.0), abs(de));
    float front = smoothstep(0.3, -0.25, q.y);
    vec3 lipc = mix(cTaperMid, cEdge, 0.4) * lt * (0.3 + 1.6 * front);
    float on = smoothstep(0.0, 0.4, v1.y) * vis;
    col = (sand * inside * (1.0 - lip) + lipc * lip) * on;
    alpha = max(lip * (0.25 + 0.6 * front), inside * 0.85) * on;
  } else {
    // ---- the stem: iron, a dark shape against the lit floor behind it; a little of its stand's light under the
    // tray, its foot spread on the stone
    float L = v2.x, w = v2.y;
    float down = -vP.y;
    float t = clamp(down / L, 0.0, 1.0);
    float hw = w * 0.5 * (1.0 + 0.5 * smoothstep(0.12, 0.0, t) + 3.4 * smoothstep(0.94, 1.0, t) + 0.35 * exp(-pow((t - 0.5) / 0.02, 2.0)));
    float d = max(abs(vP.x) - hw, max(-down, down - L));
    float cov = smoothstep(aa, -aa, d) * min(1.0, 2.0 * hw * uPx / 1.2);
    float lt = al * v1.y;
    col = cTaperDark * lt * 0.5 / (1.0 + 14.0 * t * t) * (0.5 + 0.5 * vP.x / hw * (fract(seed * 9.1) < 0.5 ? 1.0 : -1.0));
    alpha = cov * vis * 0.96;
    col *= cov * vis;
  }
#ifdef ARCH
  float ek = uFade * archCut(vS, uPx);
#else
  float ek = uFade * smoothstep(0.0, uEdge.x, vS.y) * smoothstep(uPic.y, uPic.y - uEdge.y, vS.y) * smoothstep(0.0, uEdge.z, vS.x) * smoothstep(uPic.x, uPic.x - uEdge.z, vS.x);
#endif
  col *= ek;
  alpha *= ek;
  col += tri(gl_FragCoord.xy + seed * 91.0) * (0.9 / 255.0) * step(0.001, max(col.r, col.g));
  o = vec4(max(col, 0.0), clamp(alpha, 0.0, 1.0));
}`;
export const CANDLE_FS = candleFs(false);
export const NAVE_CANDLE_FS = candleFs(true);

/** A hanging lamp in the nave: one of its two drawings on a box of the picture, cut to the opening. */
export const LAMP_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
uniform vec2 uRes;     // css px: the canvas's box
uniform vec4 uBox;     // the drawing's box in the picture: left, top, width, height (css px)
uniform float uSwing;  // its foot's swing, px
out vec2 vT;
out vec2 vS;
void main(){
  vT = a_c;
  vec2 sp = uBox.xy + a_c * uBox.zw + vec2(uSwing * a_c.y, 0.0);
  vS = sp;
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0, 0.0, 1.0);
}`;
export const LAMP_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vT;
in vec2 vS;
uniform sampler2D uTex;
uniform float uPx;
uniform float uK;      // its light (the flame's flicker; the distance's dimming)
out vec4 o;
${ARCH_CUT}
void main(){
  o = texture(uTex, vT) * uK * archCut(vS, uPx);
}`;
