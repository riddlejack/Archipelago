// Shaders for the candle ground (_candles.ts). WebGL2. Everything is in display (sRGB-encoded) values, as the
// photograph's samples are; additive light is dithered where it is written.
//
//   GLOW   a quarter-size half-float target: one wide, dim pool of light per stand (the light on what is near).
//   BACK   the full-screen ground: the glow on a faintly mottled dark, the dome's ring of windows and the lantern's
//          eye, all brought to nothing before a photograph's edge (the keep-clear rectangles), dithered.
//   CANDLE instanced, far to near, premultiplied over: a tray (sand lit by its flames, the lip a fine line), a taper
//          (lit from its own flame and from the glow), a flame (teardrop body, blue foot, wick, tight halo).

const HASH = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float tri(vec2 p){ return hash12(p) + hash12(p + 17.31) - 1.0; }
`;

export const GLOW_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
layout(location=1) in vec4 g0; // x, y (css px), rx, ry
layout(location=2) in vec4 g1; // intensity, warmth, -, -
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
  float f = (1.0 / (1.0 + r2 * 14.0)) * w;
  float n = (1.0 / (1.0 + r2 * 90.0)) * w;
  o = vec4((uDeep * f + uWarm * n * 0.55) * vI.x, 1.0);
}`;

export const BACK_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
out vec2 vUv;
void main(){ vUv = a_c; gl_Position = vec4(a_c * 2.0 - 1.0, 0.0, 1.0); }`;

export const BACK_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uGlow;
uniform vec2 uRes;       // css px
uniform float uPx;       // canvas px per css px
uniform float uScroll;   // css px: what the mottling is anchored to
uniform vec4 uRect[8];   // keep clear: left, top, right, bottom (css px in the window)
uniform int uRects;
uniform vec2 uClear;     // light is nothing inside x, whole beyond y (css px from a rectangle)
uniform vec4 uRing;      // centre x, y; radius; opacity
uniform vec3 uRingK;     // windows, eye, lines (each 0..1)
uniform float uTime;
uniform vec3 cGlass, cGoldB, cGold, cGoldD, cTeal, cEye;
out vec4 o;
${HASH}
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
float sdBox(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
float line(float d, float w){ return smoothstep(w + 0.75 / uPx, max(w - 0.75 / uPx, 0.0), abs(d)); }

vec3 ring(vec2 p){
  float R = uRing.z;
  vec2 d = p - uRing.xy;
  float r = length(d);
  if (r > R * 1.75) return vec3(0.0);
  float seg = 6.28318530718 / 16.0;
  float ang = atan(d.x, -d.y);
  float a = mod(ang + seg * 0.5, seg) - seg * 0.5;      // angle from the nearest window's axis
  float id = floor((ang + seg * 0.5) / seg);
  vec2 q = vec2(r - R, a * r);                          // along the radius, across it
  vec3 c = vec3(0.0);
  float breath = 0.94 + 0.06 * sin(uTime * 0.55 + id * 1.7);
  // the sixteen windows: glass with its bars, gold round it
  float wl = R * 0.1, ww = R * 0.062;
  float sd = sdBox(q, vec2(wl, ww), ww * 0.3);
  float pane = smoothstep(0.75 / uPx, -0.75 / uPx, sd);
  float bars = max(max(line(q.y, ww * 0.045), line(abs(q.y) - ww * 0.52, ww * 0.03)), max(line(q.x, wl * 0.03), line(abs(q.x) - wl * 0.5, wl * 0.02)));
  c += cGlass * pane * (1.0 - 0.62 * bars) * breath * uRingK.x;
  float out_ = max(sd, 0.0);
  c += (cGoldB * 0.55 * exp(-out_ / (R * 0.022)) + cGold * 0.3 / (1.0 + pow(out_ / (R * 0.11), 2.0)) + cGoldD * 0.16 / (1.0 + pow(out_ / (R * 0.4), 2.0))) * (1.0 - pane) * breath * uRingK.x * smoothstep(R * 1.75, R * 1.1, r);
  // the pilasters either side of each window: two fine blue-green lines; the cornices: fine gold rings
  float lk = uRingK.z;
  float between = abs(abs(a) - seg * 0.5) * r;
  float inDrum = smoothstep(R * 0.86, R * 0.88, r) * smoothstep(R * 1.14, R * 1.12, r);
  c += cTeal * 0.7 * line(between - R * 0.03, 0.55) * inDrum * lk;
  c += cGold * (0.75 * line(r - R * 1.165, 0.6) + 0.45 * line(r - R * 1.2, 0.45) + 0.6 * line(r - R * 0.84, 0.6) + 0.3 * line(r - R * 0.81, 0.4)) * lk;
  // the sixteen ribs, between the windows, running in to the lantern
  float rib = line(between, 0.5) * smoothstep(R * 0.2, R * 0.24, r) * smoothstep(R * 0.81, R * 0.79, r);
  c += mix(cGoldD, cGoldB, smoothstep(R * 0.8, R * 0.25, r)) * rib * 0.6 * lk;
  float rib2 = line(between - (R * 0.012 + r * 0.02), 0.4) * smoothstep(R * 0.22, R * 0.26, r) * smoothstep(R * 0.81, R * 0.79, r);
  c += cGoldD * rib2 * 0.45 * lk;
  // the lantern's eye: the light, its ring, the short rays round it
  float e = uRingK.y;
  float er = max(R * 0.075, 2.2);
  float disc = smoothstep(0.9 / uPx, -0.9 / uPx, r - er);
  c += cGlass * disc * e;
  float eo = max(r - er, 0.0);
  c += (cEye * 0.5 * exp(-eo / max(R * 0.03, 3.0)) + cGold * 0.22 / (1.0 + pow(eo / max(R * 0.14, 9.0), 2.0))) * (1.0 - disc) * e;
  c += cGoldB * 0.8 * line(r - R * 0.135, 0.6) * lk;
  c += cGoldB * 0.7 * line(a * r, 0.55) * smoothstep(R * 0.15, R * 0.16, r) * smoothstep(R * 0.205, R * 0.195, r) * lk;
  return c * uRing.w;
}

void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec3 g = texture(uGlow, vUv).rgb;
  // the light lands on something: a slow mottle and a fine grain, anchored to the page
  vec2 w = vec2(p.x, p.y + uScroll);
  float m = 0.62 + 0.5 * vnoise(w * 0.006) + 0.22 * vnoise(w * 0.031) + 0.1 * (hash12(floor(w * uPx)) - 0.5);
  vec3 c = g * m;
  if (uRing.w > 0.001) c += ring(p);
  float k = 1.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRects) break;
    vec4 rc = uRect[i];
    vec2 dd = max(max(rc.xy - p, p - rc.zw), 0.0);
    k *= smoothstep(uClear.x, uClear.y, length(dd));
  }
  c *= k;
  c += tri(gl_FragCoord.xy) * (0.9 / 255.0) * step(0.0005, max(c.r, c.g));
  o = vec4(max(c, 0.0), 1.0);
}`;

export const CANDLE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
layout(location=1) in vec4 i0; // x, y (css px; the flame's foot, or the tray's centre), H (flame height; tray rx), blur
layout(location=2) in vec4 i1; // gain, kindle, lean, stretch
layout(location=3) in vec4 i2; // taper length (tray ry), taper width, seed, kind (0 flame, 1 taper, 2 tray)
layout(location=4) in vec4 i3; // visible, taper tilt, taper bend, gutter
uniform vec2 uRes;
uniform float uTime;
out vec2 vP;
flat out vec4 v0, v1, v2, v3;
flat out vec3 vDyn; // sway, height factor, phase
void main(){
  float H = i0.z, kind = i2.w, pad = 2.0 + 2.5 * i0.w;
  float s = i2.z, ph = s * 43.0;
  vec2 lo, hi;
  if (kind < 0.5) {
    float E = H * 1.5 + pad;
    lo = vec2(-E, -H * 0.8 - pad); hi = vec2(E, H * 2.3 + pad);
  } else if (kind < 1.5) {
    float hw = i2.y * 0.62 + (abs(i3.y) + abs(i3.z)) * i2.x + pad;
    lo = vec2(-hw, -(i2.x + H * 0.1) - pad); hi = vec2(hw, -H * 0.1 + pad);
  } else {
    lo = -vec2(H, i2.x) - pad; hi = vec2(H, i2.x) + pad;
  }
  vec2 p = mix(lo, hi, a_c);
  vP = p;
  v0 = i0; v1 = i1; v2 = i2; v3 = i3;
  // a slow breath of air crossing the room: stands lean together as it passes, then stand again
  float wave = sin(uTime * 0.47 + i0.x * 0.0034 + i0.y * 0.0021 + 1.3 * sin(uTime * 0.11));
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
  if (i3.x <= 0.001) sp = vec2(-9999.0);
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0, 0.0, 1.0);
}`;

export const CANDLE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vP;
flat in vec4 v0, v1, v2, v3;
flat in vec3 vDyn;
uniform sampler2D uGlow;
uniform vec2 uCanvas;  // canvas px
uniform float uPx;
uniform float uTime;
uniform vec3 cCore, cEdge, cTaperLit, cTaperMid, cTaperDark, cHalo;
out vec4 o;
${HASH}
void main(){
  float H = v0.z, blur = v0.w, kind = v2.w, seed = v2.z, vis = v3.x;
  float aa = 0.7 / uPx + blur;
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
    float fz = clamp(blur, 0.0, 1.0);
    float body = smoothstep(0.02, mix(0.3, 0.1, fz), yy);
    float core = smoothstep(0.02, 0.5 + 0.35 * blur / max(H * 0.14, 0.5), e) * body * (1.0 - 0.45 * smoothstep(0.72, 1.0, yy));
    vec3 fc = mix(cEdge, cCore, core);
    fc = mix(cEdge * vec3(0.82, 0.45, 0.2), fc, smoothstep(0.0, 0.22, e * 0.6 + body * 0.5));
    vec3 em = fc * cov * (0.16 + 0.84 * body);
    // the foot: blue, mostly at the rim, the wick showing through
    float foot = cov * (1.0 - smoothstep(0.03, 0.27, yy));
    em += vec3(0.1, 0.24, 0.95) * 0.55 * foot * (0.35 + 0.65 * (1.0 - e)) * (1.0 - fz);
    // the halo: tight, by distance from the flame's own edge; then a little air
    float dn = max(d, 0.0) / H;
    float r = length(vec2(u.x - cx * 0.5, (u.y - 0.45 * hf) * 0.72));
    float win = smoothstep(1.45, 0.6, r);
    vec3 halo = (cHalo * 0.9 * exp(-dn / 0.075) + cHalo * vec3(0.5, 0.2, 0.08) * 0.42 / (1.0 + 16.0 * r * r)) * win * (1.0 - cov) * grow;
    // the wick: a fine dark line into the flame's foot, its tip an ember
    float wy = u.y;
    float wcx = 0.035 * (fract(seed * 17.3) - 0.5) * 2.0 * smoothstep(-0.1, 0.17, wy);
    float wd = max(abs(u.x - wcx) - 0.016, max(wy - 0.17, -0.11 - wy)) * H;
    float wick = smoothstep(aa, -aa, wd) * step(4.0, H) * (1.0 - 0.8 * fz);
    float ember = exp(-pow(length(vec2(u.x - wcx, wy - 0.16)) / 0.035, 2.0)) * step(4.0, H);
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
    float cov = smoothstep(aa, -aa, dT);
    float dn = dTop / H;
    float lit = v1.x * v1.y;
    float own = lit / (1.0 + dn * dn * 0.2);
    float cyl = 0.36 + 0.64 * sqrt(max(1.0 - ac * ac, 0.0));
    vec3 amb = texture(uGlow, gl_FragCoord.xy / uCanvas).rgb;
    float al = dot(amb, vec3(2.2, 3.0, 2.0));
    float light = own * 0.85 + al * 0.36;
    vec3 body = mix(cTaperDark, cTaperMid, smoothstep(0.03, 0.42, light));
    body = mix(body, cTaperLit * vec3(1.0, 0.88, 0.8), smoothstep(0.38, 1.0, light));
    col = body * (0.22 + 0.78 * min(1.0, light * 1.15)) * cyl;
    // the wax just under the flame lets its light through; the melted rim catches it
    col += mix(cTaperLit, cEdge, 0.5) * 0.3 * lit * exp(-dn / 0.4) * cyl + cCore * 0.22 * lit * smoothstep(0.1, 0.0, dn);
    // a neighbour's light along one edge
    float side = smoothstep(0.55, 1.0, ac * (fract(seed * 9.1) < 0.5 ? 1.0 : -1.0));
    col += cTaperLit * side * al * 0.35;
    float fade = smoothstep(1.0, 0.62, tl);
    alpha = cov * vis * fade * smoothstep(0.0, 0.35, v1.y);
    col *= alpha;
  } else {
    // ---- the tray: sand lit from above, its lip a fine line
    vec2 rxy = vec2(H, v2.x);
    vec2 q = vP / rxy;
    float rr = length(q);
    float de = (rr - 1.0) * rr / max(length(vP / (rxy * rxy)), 1e-5);
    vec3 amb = texture(uGlow, gl_FragCoord.xy / uCanvas).rgb;
    float al = dot(amb, vec3(2.2, 3.0, 2.0)) * (0.4 + 0.6 * v1.y);
    float inside = smoothstep(aa, -aa, de);
    float grain = 0.6 + 0.8 * hash12(floor((vP + 500.0 * seed) * uPx * 0.75));
    vec3 sand = cTaperMid * al * 0.5 * grain * smoothstep(1.0, 0.2, rr);
    float lw = max(0.5, H * 0.0035);
    float lip = smoothstep(lw + 0.75 / uPx + blur, max(lw - 0.75 / uPx, 0.0), abs(de));
    float front = smoothstep(0.3, -0.25, q.y);
    vec3 lipc = mix(cTaperMid, cEdge, 0.4) * al * (0.3 + 1.6 * front);
    float on = smoothstep(0.0, 0.4, v1.y) * vis;
    col = (sand * inside * (1.0 - lip) + lipc * lip) * on;
    alpha = lip * (0.25 + 0.6 * front) * on;
  }
  col += tri(gl_FragCoord.xy + seed * 91.0) * (0.9 / 255.0) * step(0.001, max(col.r, col.g));
  o = vec4(max(col, 0.0), clamp(alpha, 0.0, 1.0));
}`;
