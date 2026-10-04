// Shaders for the candle ground (_candles.ts). WebGL2. Everything is in display (sRGB-encoded) values, as the
// photograph's samples are; additive light is dithered where it is written.
//
//   GLOW   a half-size half-float target. rgb: the light in the air round each stand. a: the light on the floor
//          (each stand's pool where it stands, and the streak of its flames' reflection toward the viewer).
//   BACK   the full-screen ground: black; below the horizon the floor, paving in perspective that is seen only where
//          a stand's light falls on it; the air's light; the dome's light (the sixteen windows and the lantern's
//          eye, glowing, their light on the ribs between); all brought to nothing before a photograph's edge.
//   CANDLE instanced, far to near, premultiplied over: a stand's stem to the floor, its tray (sand lit by its
//          flames, the lip a fine line), a taper (lit from its own flame and its stand's), a flame (teardrop body,
//          blue foot, wick, tight halo).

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

export const BACK_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uGlow;
uniform vec2 uRes;       // css px
uniform float uPx;       // canvas px per css px
uniform vec4 uRect[8];   // keep clear: left, top, right, bottom (css px in the window)
uniform int uRects;
uniform vec2 uClear;     // light is nothing inside x, whole beyond y (css px from a rectangle)
uniform vec4 uRing;      // centre x, y; radius; opacity
uniform vec3 uRingK;     // windows, eye, the light on the ribs (each 0..1)
uniform vec4 uCam;       // horizon y (css px), focal length (css px), eye height (m), how far forward (m)
uniform float uCx;       // the vanishing point's x (css px)
uniform float uFade;     // the whole ground's light, 0..1
uniform float uTime;
uniform vec3 cGlass, cGoldB, cGold, cGoldD, cEye, cFloor, cFloorHot;
out vec4 o;
${HASH}
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
float sdBox(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
// how much of a pixel e wide a line of half-width w covers, d from its middle
float cover(float d, float w, float e){ return clamp((w - d) / e + 0.5, 0.0, 1.0) * min(1.0, 4.0 * w / e); }

// The dome's light: no outline, no drawn rib. Sixteen windows of glass, each with the bloom of its own light; that
// light lying along the ribs between them, strongest at the drum and gone before the lantern; the lantern's eye.
vec3 ring(vec2 p){
  float R = uRing.z;
  vec2 d = p - uRing.xy;
  float r = length(d);
  if (r > R * 2.2) return vec3(0.0);
  float seg = 6.28318530718 / 16.0;
  float ang = atan(d.x, -d.y);
  float a = mod(ang + seg * 0.5, seg) - seg * 0.5;      // angle from the nearest window's axis
  float id = mod(floor((ang + seg * 0.5) / seg), 16.0);
  vec2 q = vec2(r - R, a * r);                          // along the radius, across it
  vec3 c = vec3(0.0);
  float breath = 0.93 + 0.07 * sin(uTime * 0.55 + id * 1.7);
  float wl = R * 0.105, ww = R * 0.064;
  float sd = sdBox(q, vec2(wl, ww), ww * 0.45);
  float soft = max(1.0 / uPx, R * 0.012);
  float pane = smoothstep(soft, -soft, sd);
  // the glass is brightest in its middle; one mullion, hardly darker
  float mull = 1.0 - 0.22 * smoothstep(ww * 0.14, 0.0, abs(q.y)) * smoothstep(R * 0.03, R * 0.06, R);
  c += cGlass * pane * (0.78 + 0.22 * smoothstep(ww, 0.0, abs(q.y))) * mull * breath * uRingK.x;
  float out_ = max(sd, 0.0);
  c += (cGoldB * 0.5 * exp(-out_ / (R * 0.03)) + cGold * 0.34 / (1.0 + pow(out_ / (R * 0.12), 2.0)) + cGoldD * 0.2 / (1.0 + pow(out_ / (R * 0.42), 2.0)))
    * (1.0 - pane) * breath * uRingK.x * smoothstep(R * 2.2, R * 1.15, r);
  // the windows' light on the ribs between them: a soft band along each rib, fading inward
  float between = abs(abs(a) - seg * 0.5) * r;
  float ribW = R * 0.02 + r * 0.035;
  float rib = exp(-pow(between / ribW, 2.0)) * smoothstep(R * 0.12, R * 0.5, r) * smoothstep(R * 0.9, R * 0.74, r);
  c += mix(cGoldD, cGold, smoothstep(R * 0.3, R * 0.85, r)) * rib * 0.36 * pow(r / R, 1.6) * uRingK.z;
  // the gilded shell catching it, faintly, inside the drum
  c += cGoldD * 0.07 * smoothstep(R * 0.2, R * 0.8, r) * smoothstep(R * 0.92, R * 0.8, r) * uRingK.z;
  // the lantern's eye
  float e = uRingK.y;
  float er = max(R * 0.075, 2.2);
  float disc = smoothstep(soft, -soft, r - er);
  c += cGlass * disc * e;
  float eo = max(r - er, 0.0);
  c += (cEye * 0.55 * exp(-eo / max(R * 0.035, 3.0)) + cGold * 0.26 / (1.0 + pow(eo / max(R * 0.16, 9.0), 2.0))) * (1.0 - disc) * e;
  return c * uRing.w;
}

void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec4 g = texture(uGlow, vUv);
  vec3 c = g.rgb;
  // the floor: stone paving in running bond, receding to the horizon; nothing of it shows but by a stand's light
  float dy = p.y - uCam.x;
  if (dy > 0.25 && g.a > 0.0004) {
    float z = uCam.y * uCam.z / dy;
    float wx = (p.x - uCx) * z / uCam.y;
    float wz = z + uCam.w;
    vec2 cell = vec2(0.94, 0.6);
    float row = floor(wz / cell.y);
    vec2 q = vec2(wx + 0.47 * mod(row, 2.0), wz) / cell;
    vec2 id = floor(q), f = fract(q);
    float ex = z / uCam.y / uPx, ez = z * z / (uCam.y * uCam.z) / uPx;   // a canvas pixel on the floor, in metres
    float joint = max(cover(min(f.x, 1.0 - f.x) * cell.x, 0.007, ex), cover(min(f.y, 1.0 - f.y) * cell.y, 0.007, ez));
    float near = smoothstep(cell.y * 0.7, cell.y * 0.12, ez);
    float slab = mix(1.0, 0.84 + 0.32 * hash12(id + 3.7), near) * (0.86 + 0.28 * vnoise(vec2(wx, wz) * mix(1.0, 7.0, near)));
    float stone = slab * (1.0 - 0.55 * joint) + 0.05 * (hash12(floor(p * uPx) + floor(wz * 40.0)) - 0.5) * near;
    float L = g.a * smoothstep(0.25, 6.0, dy);
    c += (cFloor * L + cFloorHot * L * L * 0.6) * stone;
  }
  if (uRing.w > 0.001) c += ring(p);
  float k = uFade;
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
layout(location=1) in vec4 i0; // x, y (css px in the window; the flame's foot, the tray's centre, or the stem's top), H (flame height; tray rx), its stand's light
layout(location=2) in vec4 i1; // gain, kindle, lean, stretch
layout(location=3) in vec4 i2; // taper length (tray ry; stem length), taper width, seed, kind (0 flame, 1 taper, 2 tray, 3 stem)
layout(location=4) in vec4 i3; // visible, taper tilt, taper bend, gutter
uniform vec2 uRes;     // css px: the canvas's box
uniform float uTop;    // css px: the canvas's top in the window
uniform float uTime;
out vec2 vP;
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
  sp.y -= uTop;
  if (i3.x <= 0.001) sp = vec2(-9999.0);
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0, 0.0, 1.0);
}`;

export const CANDLE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vP;
flat in vec4 v0, v1, v2, v3;
flat in vec3 vDyn;
uniform float uPx;
uniform float uTime;
uniform float uFade;
uniform vec3 cCore, cEdge, cTaperLit, cTaperMid, cTaperDark, cHalo;
out vec4 o;
${HASH}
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
    float own = lit / (1.0 + dn * dn * 0.2);
    float cyl = 0.36 + 0.64 * sqrt(max(1.0 - ac * ac, 0.0));
    float light = own * 0.85 + al * 0.36;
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
    // ---- the stem: dark iron from the tray to the floor, a line of light down one side, its foot spread on the stone
    float L = v2.x, w = v2.y;
    float down = -vP.y;
    float t = clamp(down / L, 0.0, 1.0);
    float hw = w * 0.5 * (1.0 + 3.2 * smoothstep(0.93, 1.0, t));
    float d = max(abs(vP.x) - hw, max(-down, down - L));
    float cov = smoothstep(aa, -aa, d) * min(1.0, 2.0 * hw * uPx / 1.2);
    float ac = vP.x / hw;
    float lt = al * v1.y;
    float fall = 0.9 / (1.0 + 5.0 * t * t) + 0.5 * smoothstep(0.7, 1.0, t);
    col = cTaperMid * lt * fall * (0.1 + 0.5 * smoothstep(0.1, 1.0, ac * (fract(seed * 9.1) < 0.5 ? 1.0 : -1.0)));
    alpha = cov * vis * 0.94;
    col *= cov * vis;
  }
  col *= uFade;
  alpha *= uFade;
  col += tri(gl_FragCoord.xy + seed * 91.0) * (0.9 / 255.0) * step(0.001, max(col.r, col.g));
  o = vec4(max(col, 0.0), clamp(alpha, 0.0, 1.0));
}`;
