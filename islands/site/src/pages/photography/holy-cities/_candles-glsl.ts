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
// The arch (October 7, 2026; the opening and the ending in the room, _candles-wall.ts archPlan). The lab page keeps
// BACK_FS and CANDLE_FS as they were.
//   NAVE   the church through the arch, its own shader (NAVE_FS). Since October 8, 2026 it is the nave alone, from
//          one camera (level, on the arch's axis, the horizon at the window's middle, the eye's height uCam.z),
//          whole across a picture fixed to the window: no wall, no reveal and no outline here. The opening's outline
//          is cut by the page (a clip-path on the element the canvas is fixed in, _candles.ts), so the wall and its
//          opening pass over the picture and no script places anything by the scroll. (Before that every ray first
//          passed the wall, and the canvas was put back at the window by script each frame: it shook, a frame of
//          scroll behind the page.) Since the evening of October 7, 2026 the eye's height follows the page again, a
//          little (_candles.ts), and this pass, which is the heavy one, is drawn thirty times a second at most into
//          a target of its own (the base: the stone alone, uWhole 0) with a second output: for each pixel, how far
//          what is seen there moves on the screen for a metre of the eye's height (the lens over its distance, css
//          px), and how much of the flames the floor there throws back. The church is built of the
//          wall's own stone and drawn at the screen's own pixels (the second round of October 7: too blurry and dated, and the pieces read apart and are to be made one). Columns in drums on
//          moulded bases under bell capitals and chamfered abaci (their feet and heads are distance fields the ray is
//          walked to), an arcade wall a wall thick with voussoired arches and their soffits, a string course, a
//          pointed vault in courses with voussoired ribs, aisles, an end wall with an apse; the floor in worn flags.
//          Each face is laid in stones (courses(), ring()) and shaded by the wall's own stoneShade from the wall's
//          baked surface, read through the pixel it is seen in (naveFace); the light is the lights' own, falling off
//          with the square of the distance from each stand and lamp, with what the lit floor throws back, and the
//          arcade's shadow in the aisles. No outline is drawn and none is stepped: where a face ends inside a pixel
//          (edgeCov; for a column, how near the ray passes) the pixel is shared with the face beside or behind it.
//          Opaque everywhere.
//   WARP   the base brought to the nave's canvas for the eye of the frame being drawn (WARP_FS): each pixel is
//          taken from the row of the base that the eye's rise since has moved to it, and the air's light and the
//          flames on the floor, which belong to the stands and not to the stone behind them, are added as this
//          frame's eye sees them. Cheap, so the camera is right in every frame while the stone is drawn in few.
//   REVEAL the wall's thickness round the opening (REVEAL_FS: the same text with REVEAL defined, which leaves the
//          church out), on a canvas of its own laid in the page over the opening and painted only when its light
//          changes. It is the wall's own stone (the blocks, the baked surface and the colour of
//          _candles-ground-glsl.ts, the joints of the face's voussoirs and quoins carried round the arris), lit by the
//          stands and lamps within and the trays on the sill. Each row is drawn as a level eye on the axis sees it
//          from that row's own height: the jamb or the intrados from the face's arris in to the back's, which stands
//          at wall / (wall + thickness) of the face's distance from the axis; clear inside that, where the nave shows.
//          The sill's top is never seen so.
//   CANDLE in the arch: as in the picture, without the fall-off at the picture's edges (the page cuts the outline).
//   LAMP   a hanging lamp in the nave (the lamp of _candles-lights.ts, as a texture) in the nave's perspective.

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

export const BACK_FS = /* glsl */ `#version 300 es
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
${HASH}
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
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
  eb = 1e3;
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
  if (rd.y < -1e-4) { tb = ro.y / -rd.y; nb = vec3(0.0, 1.0, 0.0); kind = 0.0; }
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
    if (h > H_TOP && tx < tb) {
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
  } else {
    // the wall over the arches: the arch's own edge catches the light from below
    alb = (0.6 + 0.3 * fbm(vec2(P.z * 0.9, P.y * 1.4))) * (1.0 + 1.3 * smoothstep(0.16, 0.0, arch)) * (1.0 - 0.3 * smoothstep(0.02, 0.0, abs(arch - 0.3)));
  }
  vec3 c = mix(cFloor, cShaft, smoothstep(0.3, 1.0, v)) * v * alb;
  if (kind < 0.5) c += (cFloor + cShaft * floorGlow) * floorGlow * gloss * smoothstep(0.25, 8.0, p.y - uCam.x);
  c *= clamp(eb, 0.0, 1.0);
  return c * (1.0 - smoothstep(20.0, 30.0, zr));
}


void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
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
}`;
/** How many lights the nave's shader takes (the stands down the nave, the hanging lamps, the trays on the sill). */
export const NAVE_LIGHTS = 40;
// The stands' flames lying on the nave's worn floor (NAVE_FS, WARP_FS): glow, the floor's light in the glows' target
// (.a: each stand's streak toward the viewer); sheen, the floor's polish where the pixel is floor; under, css px
// under the horizon.
const FLOOR_LIGHT = /* glsl */ `
uniform vec3 cFloor, cShaft; // the flames' colours where the worn floor throws them back
vec3 floorLight(float glow, float sheen, float under){ return (cFloor + cShaft * glow) * glow * sheen * smoothstep(0.25, 8.0, under); }
`;

// ---- NAVE: the church through the arch. One ray a pixel, cast against real solids; every edge is found on the
// ray itself and shared out between the two faces that meet in the pixel, so nothing is stepped at any density.
// Two programs from one text: the nave (NAVE_FS), and with REVEAL defined the wall's reveal alone (REVEAL_FS), which
// never casts a ray into the church: they share the stone's shading and the lights.
const naveFs = (reveal: boolean) => /* glsl */ `#version 300 es
${reveal ? '#define REVEAL 1' : ''}
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform vec2 uRes;       // css px
uniform float uPx;       // canvas px per css px
uniform vec4 uCam;       // horizon y (css px), focal length (css px), eye height (m), - (the reveal reads only the lens)
uniform vec4 uLight[${NAVE_LIGHTS}];  // a light: x, height, z (m), strength
uniform vec4 uLightC[${NAVE_LIGHTS}]; // its colour (linear)
uniform ivec2 uLights;   // how many of them the nave takes (the stands, the lamps), and the reveal (those and the trays on the sill, which come last)
uniform vec4 uBounce[8]; // the lit floor under the stands, as a few wide lights lying on it: x, z (m), strength, -
uniform int uBounces;
uniform vec3 uBounceC;   // their colour (the tapers' light off the floor's stone)
uniform vec4 uArch2;     // the arch's arcs' centres beyond the axis (px); px per metre on the wall's face (the stone's scale, in the nave too); the face's distance, the back's (m)
uniform vec3 uAlbedo, uDeep; // the wall's stone, a dim light's tint (both as _candles-ground.ts has them)
uniform vec4 uExpo;      // the lights in the stone's exposure; the light that is everywhere (the dark's own); the floor's sheen; -
#ifdef REVEAL
uniform sampler2D uDetail;   // the wall's baked surface (_candles-ground-glsl.ts DETAIL_FS), read plainly, as the wall's face reads it
uniform vec4 uArch;      // the opening on the wall's face, in this canvas's css px: its axis x, its sill's y, half its width, the springing's height over the sill
uniform vec4 uArch3;     // the sill's top over the floor (m); the floor's document y; -; -
#else
uniform sampler2D uGlow;
uniform sampler2D uDetailM;  // the wall's baked surface with its mip chain and anisotropy: the nave, at its distances and its glancing angles
uniform float uCx;       // the vanishing point's x (css px)
uniform vec4 uLightB[${NAVE_LIGHTS}]; // the column whose shadow a light throws on the floor: x, z (m; far away if none); -; -
uniform vec4 uRows;      // the two rows of columns: the left's x, the right's x, the left's first z, the right's first z (m)
uniform float uBay;      // from one column to the next (m)
uniform float uWhole;    // 1: the picture is finished here (drawn straight onto the canvas); 0: the stone alone, for the base (WARP_FS finishes it)
layout(location = 1) out vec4 oShift; // .r: css px this pixel's stone moves down the screen for a metre the eye rises; .g: the floor's sheen there
#endif
layout(location = 0) out vec4 o;
${NOISE}
float tri(vec2 p){ return hash12(p) + hash12(p + 17.31) - 1.0; }
float vnoise(vec2 p){ return vnoise(p, 0.0); }
float fbm(vec2 p){ return 0.55 * vnoise(p) + 0.28 * vnoise(p * 2.13 + 5.1) + 0.17 * vnoise(p * 4.7 + 11.3); }
#ifdef REVEAL
${ARCH_SDF}
${ARCH_STONES}
${STONE_FACE}
#else
${FLOOR_LIGHT}
#endif
${STONE_SHADE}

#ifndef REVEAL
// ---- the church, in metres. The floor is y = 0, the eye on the axis x = 0 at z = 0 looking along +z. Two rows of
// columns (the one at the left edge of DSC_7346: a square plinth, an Attic base, a plain shaft; over it a bell
// capital and a chamfered abacus) carry round arches in a wall as thick as the abacus; a pointed vault with a rib over
// each pair of columns springs from a string course; an aisle beyond each row; an end wall with an apse. Drawn, not
// measured. Everything is the wall's own stone, and is seen only by the lights within.
const float R_SH = 0.32, H_PL = 0.72, H_BS = 0.94, H_AB = 4.38, H_TOP = 4.6, PLH = 0.47, ABH = 0.5;
const float H_V = 6.7, RIB = 0.16, RIBW = 0.56;   // the vault's springing; a rib's depth and width
const float WH = 0.42;                            // half the arcade wall's thickness
const float AISLE = 3.4, H_A = 6.5;               // from a row to its aisle's wall; the aisle's ceiling
const float NCOL = 7.0;                           // columns in a row; the last stands half in the end wall
const float AP_R = 1.9, AP_H = 4.3;               // the apse: its radius, its arch's springing
const float COL_RB = 0.73;                        // a column is inside this far of its axis
const float PI = 3.14159265;

vec3 gRo;      // the eye
vec3 gRd;      // this pixel's ray (z = 1), folded onto the right-hand half of the church
float gSide;   // the half it came from: -1 the left, 1 the right
float gW;      // a canvas pixel's width, a metre off (m)
float gX, gZ0, gXI, gXO, gXA, gRa, gCv, gRv, gZE;  // the row; its first column; the arcade wall's two faces; the aisle's wall; an arcade arch's radius; the vault's arcs; the end wall

struct Hit { float t; float cov; float id; };
// ids: 1 the floor, 2 the arcade's face, 3 an arcade arch's soffit, 4 the vault, 5 the end wall, 6 the apse, 7 the
// aisle's wall, 8 its ceiling, 20+ a rib's soffit, 40+ a rib's face, 60+ a column
void consider(inout Hit h, float t, float cov, float id, float skip) {
  if (cov > 0.004 && t > 0.0 && t < h.t && id != skip) { h.t = t; h.cov = cov; h.id = id; }
}
// How much of this pixel a face covers, where the ray meets it t along and g metres inside its edge (g's slope on
// the face is the unit vector e; N the face's normal).
float edgeCov(float g, vec3 e, vec3 N, float t) {
  float nr = dot(N, gRd);
  nr = nr < 0.0 ? min(nr, -1e-3) : max(nr, 1e-3);
  vec2 G = e.xy - (dot(e, gRd) / nr) * N.xy;
  return clamp(0.5 + g / (max(length(G), 1e-3) * t * gW), 0.0, 1.0);
}

float sdRBox(vec3 p, vec3 b, float r){ vec3 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - r; }
float sdEll(vec2 p, vec2 ab){ float k1 = length(p / ab), k2 = length(p / (ab * ab)); return k1 * (k1 - 1.0) / max(k2, 1e-5); }
// A column's foot, as a distance (m), p from its axis on the floor: the plinth, the base's two tori and the scotia
// between them, the shaft's foot.
// (the parts are joined with a small fillet, as cut stone is: no crease is sharper than a chisel leaves it)
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float sdFoot(vec3 p){
  float r = length(p.xz);
  float d = sdRBox(p - vec3(0.0, 0.5 * H_PL, 0.0), vec3(PLH, 0.5 * H_PL, PLH), 0.012);
  d = smin(d, length(vec2(r - 0.385, p.y - 0.775)) - 0.055, 0.008);
  float up = length(vec2(r - 0.352, p.y - 0.905)) - 0.035;
  d = smin(d, smin(up, max(r - 0.372, abs(p.y - 0.83) - 0.11), 0.008), 0.008);
  return smin(d, max(r - R_SH, 0.9 - p.y), 0.014);
}
// Its head: the shaft's top, the necking's ring, a round bell flaring to the abacus (a quarter ellipse cut out of a
// drum), the abacus (a square slab, its lower edge chamfered).
float sdHead(vec3 p){
  float r = length(p.xz);
  float d = max(r - R_SH, p.y - 4.1);
  d = smin(d, length(vec2(r - 0.326, p.y - 3.975)) - 0.028, 0.008);
  d = smin(d, max(max(r - 0.445, abs(p.y - 4.19) - 0.19), -sdEll(vec2(r - 0.445, p.y - 4.0), vec2(0.125, 0.38))), 0.008);
  float m = max(abs(p.x), abs(p.z));
  return smin(d, max(sdRBox(p - vec3(0.0, 4.49, 0.0), vec3(ABH, 0.11, ABH), 0.008), ((m - 0.455) - (p.y - H_AB)) * 0.7071), 0.012);
}
float sdCol(vec3 p, int zn){ return zn == 0 ? sdFoot(p) : sdHead(p); }
vec3 gradFoot(vec3 p, float h){ vec2 e = vec2(1.0, -1.0) * h; return normalize(e.xyy * sdFoot(p + e.xyy) + e.yyx * sdFoot(p + e.yyx) + e.yxy * sdFoot(p + e.yxy) + e.xxx * sdFoot(p + e.xxx)); }
vec3 gradHead(vec3 p, float h){ vec2 e = vec2(1.0, -1.0) * h; return normalize(e.xyy * sdHead(p + e.xyy) + e.yyx * sdHead(p + e.yyx) + e.yxy * sdHead(p + e.yxy) + e.xxx * sdHead(p + e.xxx)); }

// Column j of the row: the first thing of it the ray comes to (after skipT, if it is the column being looked past):
// its surface, or an edge of it passing inside the pixel. The shaft is a cylinder; the foot and the head are walked to.
void column(float j, float skip, float skipT, inout Hit h) {
  float id = 60.0 + j;
  float tFrom = id == skip ? skipT + 1e-3 : 0.0;
  vec2 c = vec2(gX, gZ0 + j * uBay);
  float a = dot(gRd.xz, gRd.xz), b = -dot(c, gRd.xz);
  float perp2 = dot(c, c) - b * b / a;
  if (perp2 >= COL_RB * COL_RB) return;
  float sq = sqrt((COL_RB * COL_RB - perp2) / a);
  float tm = -b / a;
  float tIn = max(tm - sq, tFrom), tOut = min(tm + sq, h.t);
  if (tOut <= tIn) return;
  float len = length(gRd);
  float best = 1e9, bc = 0.0;
  {
    float perp = sqrt(max(perp2, 0.0));
    float cv = clamp(0.5 + (R_SH - perp) / (tm * gW), 0.0, 1.0);
    if (cv > 0.0) {
      float ts = perp < R_SH ? tm - sqrt((R_SH * R_SH - perp2) / a) : tm;
      float y = gRo.y + gRd.y * ts;
      if (ts > tFrom && y > 0.93 && y < 4.0) { best = ts; bc = cv; }
    }
  }
  vec3 base = vec3(c.x, 0.0, c.y);
  for (int zn = 0; zn < 2; zn++) {
    float y0 = zn == 0 ? -0.03 : 3.9, y1 = zn == 0 ? 1.0 : 4.63;
    float lo = tIn, hi = min(tOut, best);
    if (abs(gRd.y) > 1e-5) {
      float ta = (y0 - gRo.y) / gRd.y, tb = (y1 - gRo.y) / gRd.y;
      lo = max(lo, min(ta, tb));
      hi = min(hi, max(ta, tb));
    } else if (gRo.y < y0 || gRo.y > y1) continue;
    if (hi <= lo) continue;
    float t = lo, oh = tFrom > 0.0 ? 0.0 : 1e9, ot = lo, oot = lo;
    bool armed = false, open = true;
    for (int i = 0; i < 40; i++) {
      float d = sdCol(gRo + gRd * t - base, zn);
      float w = t * gW;
      if (d < 0.04 * w) { best = t; bc = 1.0; open = false; break; }
      if (d < oh) armed = true;
      else if (armed && oh < 1.3 * w) {
        // it has passed an edge about a pixel off: just how near, by closing in on the nearest place
        float a0 = oot, a1 = t, tn = ot, dm = oh;
        for (int r = 0; r < 4; r++) {
          float m1 = 0.5 * (a0 + tn), m2 = 0.5 * (tn + a1);
          float d1 = sdCol(gRo + gRd * m1 - base, zn), d2 = sdCol(gRo + gRd * m2 - base, zn);
          if (d1 < dm) { a1 = tn; tn = m1; dm = d1; }
          else if (d2 < dm) { a0 = tn; tn = m2; dm = d2; }
          else { a0 = m1; a1 = m2; }
        }
        float cv = 1.0 - dm / (tn * gW);
        if (cv > 0.0) { best = tn; bc = cv; open = false; break; }
      }
      oot = ot; oh = d; ot = t;
      t += d * (zn == 0 ? 1.0 : 0.85) / len;
      if (t > hi) { open = false; break; }
    }
    // (out of steps along a face it is grazing: it is on it, or a hair off)
    if (open && oh < ot * gW) { best = ot; bc = clamp(1.0 - oh / (ot * gW), 0.0, 1.0); }
  }
  if (best < h.t && bc > 0.004) { h.t = best; h.cov = bc; h.id = id; }
}

// The nearest thing this pixel's ray meets, and how much of the pixel it covers (less than all of it at an edge).
// skip: a face already taken, to be looked past (a column is looked past only as far as skipT).
Hit trace(float skip, float skipT) {
  Hit h = Hit(1e9, 0.0, -1.0);
  float ax = gRd.x, sy = gRd.y, eye = gRo.y;
  // the floor, out to the aisle's wall
  if (sy < -1e-5 && eye > 0.0) {
    float t = eye / -sy;
    consider(h, t, edgeCov(gXA - ax * t, vec3(-1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), t), 1.0, skip);
  }
  // the end wall, and through its arch the apse: a half drum under a half dome
  if (ax * gZE < gXA) {
    float t = gZE;
    vec2 a = vec2(ax * t, eye + sy * t - AP_H);
    float sd = a.x - AP_R;
    vec3 e = vec3(1.0, 0.0, 0.0);
    if (a.y > 0.0) { float r = length(a); sd = r - AP_R; e = vec3(a / max(r, 1e-4), 0.0); }
    float cw = edgeCov(sd, e, vec3(0.0, 0.0, -1.0), t);
    consider(h, t, cw, 5.0, skip);
    if (cw < 1.0) {
      float A = ax * ax + 1.0, C = gZE * gZE - AP_R * AP_R;
      float tp = (gZE + sqrt(max(gZE * gZE - A * C, 0.0))) / A;
      if (eye + sy * tp > AP_H) {
        float A2 = A + sy * sy, B2 = sy * (eye - AP_H) - gZE, C2 = (eye - AP_H) * (eye - AP_H) + C;
        tp = (-B2 + sqrt(max(B2 * B2 - A2 * C2, 0.0))) / A2;
      }
      consider(h, max(tp, gZE + 1e-3), 1.0, 6.0, skip);
    }
  }
  // the vault (two arcs struck from beyond the axis, like the arch in the wall), and a rib under it over each pair of columns
  if (sy > 0.0 || eye > H_V - 0.1) {
    float A = ax * ax + sy * sy, B = ax * gCv + (eye - H_V) * sy, C0 = gCv * gCv + (eye - H_V) * (eye - H_V);
    float dv = B * B - A * (C0 - gRv * gRv);
    if (dv > 0.0 && A > 1e-9) {
      float tv = (-B + sqrt(dv)) / A;
      float yv = eye + sy * tv;
      vec3 N = -vec3(ax * tv + gCv, yv - H_V, 0.0) / gRv;
      consider(h, tv, min(edgeCov(yv - H_V, vec3(N.y, -N.x, 0.0), N, tv), edgeCov(gZE - tv, vec3(0.0, 0.0, -1.0), N, tv)), 4.0, skip);
      float Rr = gRv - RIB;
      float dr = B * B - A * (C0 - Rr * Rr);
      if (dr > 0.0) {
        float tr = (-B + sqrt(dr)) / A;
        float yr = eye + sy * tr;
        float m = floor((tr - gZ0) / uBay + 0.5);
        if (m >= 0.0 && m < NCOL) {
          float zm = gZ0 + m * uBay;
          vec3 Ns = -vec3(ax * tr + gCv, yr - H_V, 0.0) / Rr;
          consider(h, tr, min(edgeCov(0.5 * RIBW - abs(tr - zm), vec3(0.0, 0.0, tr < zm ? 1.0 : -1.0), Ns, tr), edgeCov(yr - H_V, vec3(Ns.y, -Ns.x, 0.0), Ns, tr)), 20.0 + m, skip);
        }
        for (int k = 0; k < 2; k++) {
          float kk = m + float(k);
          float zn = gZ0 + kk * uBay - 0.5 * RIBW;
          if (kk < 0.0 || kk >= NCOL || zn <= 0.0) continue;
          vec2 cc = vec2(ax * zn + gCv, eye + sy * zn - H_V);
          float r = length(cc);
          float gi = r - Rr, go = gRv - r;
          vec3 e = vec3(cc / max(r, 1e-4), 0.0) * (gi < go ? 1.0 : -1.0);
          consider(h, zn, min(edgeCov(min(gi, go), e, vec3(0.0, 0.0, -1.0), zn), edgeCov(cc.y, vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, -1.0), zn)), 40.0 + kk, skip);
        }
      }
    }
  }
  if (ax > 1e-5) {
    float t1 = gXI / ax, t2 = gXO / ax, t3 = gXA / ax;
    // the arcade wall's face on the nave: between the abaci and the string course, less the arches
    float yF = eye + sy * t1;
    if (yF > H_TOP - 0.3 && yF < H_V + 0.3 && t1 < h.t) {
      float y = yF;
      float g = H_V - y;
      vec3 e = vec3(0.0, -1.0, 0.0);
      if (y - H_TOP < g) { g = y - H_TOP; e = vec3(0.0, 1.0, 0.0); }
      float bi = floor((t1 - gZ0) / uBay);
      if (bi >= 0.0 && bi < NCOL - 1.0) {
        vec2 a = vec2(t1 - gZ0 - (bi + 0.5) * uBay, y - H_TOP);
        float r = length(a);
        if (r - gRa < g) { g = r - gRa; e = vec3(0.0, a.y, a.x) / max(r, 1e-4); }
      }
      consider(h, t1, min(edgeCov(g, e, vec3(-1.0, 0.0, 0.0), t1), edgeCov(gZE - t1, vec3(0.0, 0.0, -1.0), vec3(-1.0, 0.0, 0.0), t1)), 2.0, skip);
    }
    // through an arch: its soffit, the wall's thickness deep
    if (max(yF, eye + sy * t2) > H_TOP - 0.1 && t1 < h.t) {
      float ta = t1, tb = t2 + 0.5;
      if (sy > 1e-5) ta = max(ta, (H_TOP - eye) / sy);
      else if (sy < -1e-5) tb = min(tb, (H_TOP - eye) / sy + 0.05);
      else if (eye <= H_TOP) tb = -1.0;
      float bi = floor((ta - gZ0) / uBay);
      if (tb > ta && bi >= 0.0 && bi < NCOL - 1.0) {
        float zc = gZ0 + (bi + 0.5) * uBay;
        vec2 a0 = vec2(ta - zc, eye + sy * ta - H_TOP);
        if (gRa - length(a0) > -4.0 * ta * gW / max(ax, 0.15)) {
          float A = 1.0 + sy * sy, B = -zc + sy * (eye - H_TOP), C = zc * zc + (eye - H_TOP) * (eye - H_TOP) - gRa * gRa;
          float disc = B * B - A * C;
          float tc = max(disc > 0.0 ? (-B + sqrt(disc)) / A : ta, ta);
          vec2 ac = vec2(tc - zc, eye + sy * tc - H_TOP);
          vec3 N = -vec3(0.0, ac.y, ac.x) / gRa;
          float cv = min(edgeCov(gXO - ax * tc, vec3(-1.0, 0.0, 0.0), N, tc), edgeCov(ac.y, vec3(0.0, abs(ac.x), -sign(ac.x) * ac.y) / gRa, N, tc));
          if (tc < tb) consider(h, tc, cv, 3.0, skip);
        }
      }
    }
    // the aisle beyond: its wall, its ceiling
    if (t2 < h.t) {
      float y = eye + sy * t3;
      vec3 e = vec3(0.0, 1.0, 0.0);
      float g = y;
      if (H_A - y < g) { g = H_A - y; e = vec3(0.0, -1.0, 0.0); }
      consider(h, t3, edgeCov(g, e, vec3(-1.0, 0.0, 0.0), t3), 7.0, skip);
      if (sy > 1e-5) {
        float tC = (H_A - eye) / sy;
        if (ax * tC > gXO) consider(h, tC, edgeCov(gXA - ax * tC, vec3(-1.0, 0.0, 0.0), vec3(0.0, -1.0, 0.0), tC), 8.0, skip);
      }
    }
    // the columns the ray passes, nearest first
    float s = COL_RB * sqrt(1.0 + ax * ax);
    float jLo = max(0.0, ceil(((gX - s) / ax - COL_RB - gZ0) / uBay)), jHi = min(NCOL - 1.0, floor(((gX + s) / ax + COL_RB - gZ0) / uBay));
    for (int k = 0; k < 5; k++) {
      float j = jLo + float(k);
      if (j > jHi || gZ0 + j * uBay - COL_RB > h.t) break;
      column(j, skip, skipT, h);
    }
  }
  return h;
}

// ---- the stone of each face
struct Surf {
  vec3 P, N, Tu, Tv;   // where; the face's normal; the directions its stone's u and v run in
  vec2 q;              // px on the face (the wall's 420 to the metre), for the grain
  vec2 jd;             // px to the nearest joint of each of two kinds
  vec2 ju, jv;         // which way each lies over q (the slope of jd.x, of jd.y)
  vec2 sid;            // the stone
  float kind;          // 0 the floor's flags, 1 walling, 2 a moulding
  float ao;            // how open it is to the light
  float aisle;         // 1 beyond the arcade, which stands between it and the candles
};

// Coursed ashlar, as the wall's is laid (block() in _candles-ground-glsl.ts): courses about ch px high, their beds
// a little out of true, blocks L0 to L0 + L1 px long breaking joint.
float bedAt(float k, float ch, float seed){ return (k + 0.3 * (hash11(seed * 3.7 + k * 1.31) - 0.5)) * ch; }
void courses(vec2 q, float ch, float L0, float L1, float seed, inout Surf s) {
  float k = floor(q.y / ch);
  if (q.y < bedAt(k, ch, seed)) k -= 1.0;
  else if (q.y >= bedAt(k + 1.0, ch, seed)) k += 1.0;
  float top = q.y - bedAt(k, ch, seed), bot = bedAt(k + 1.0, ch, seed) - q.y;
  float cid = seed + k;
  float L = L0 + L1 * hash11(cid * 2.71 + 0.9);
  float x = q.x + hash11(cid * 7.13 + 3.1) * 600.0;
  float jit = 0.42 * L;
  float j = floor(x / L);
  if (x < j * L + jit * (hash12(vec2(j, cid)) - 0.5)) j -= 1.0;
  else if (x >= (j + 1.0) * L + jit * (hash12(vec2(j + 1.0, cid)) - 0.5)) j += 1.0;
  float left = x - (j * L + jit * (hash12(vec2(j, cid)) - 0.5)), right = (j + 1.0) * L + jit * (hash12(vec2(j + 1.0, cid)) - 0.5) - x;
  s.jd = vec2(min(left, right), min(top, bot));
  s.ju = vec2(left < right ? 1.0 : -1.0, 0.0);
  s.jv = vec2(0.0, top < bot ? 1.0 : -1.0);
  s.sid = vec2(cid, j);
}
// The voussoirs of a round arch: where each ends, as an angle from the arch's foot.
float vBound(float i, float n, float seed){ return i <= 0.0 ? 0.0 : i >= n ? PI : PI * (i + 0.24 * (hash11(i * 3.1 + seed) - 0.5)) / n; }
float vIndex(float th, float n, float seed) {
  float i = clamp(floor(th / PI * n), 0.0, n - 1.0);
  if (th < vBound(i, n, seed) && i > 0.0) i -= 1.0;
  else if (i + 1.0 < n && th >= vBound(i + 1.0, n, seed)) i += 1.0;
  return i;
}
// A ring of voussoirs round an arch of radius R px in a coursed face: a (px, in the face's u and v) from the arch's
// centre. On the ring the stone is a voussoir; beyond it the ring's back is one more joint for the courses.
void ring(vec2 a, float R, float len, float seed, inout Surf s) {
  float rr = length(a);
  if (a.y <= 0.0 || rr < 1.0) return;
  vec2 rad = a / rr, tan_ = vec2(-rad.y, rad.x);
  if (rr < R + len) {
    float n = max(5.0, floor(PI * R / 150.0 + 0.5));
    float th = atan(a.y, a.x);
    float i = vIndex(th, n, seed);
    float lo = (th - vBound(i, n, seed)) * rr, hi = (vBound(i + 1.0, n, seed) - th) * rr;
    s.jd = vec2(min(lo, hi), R + len - rr);
    s.ju = lo < hi ? tan_ : -tan_;
    s.jv = -rad;
    s.sid = vec2(seed, i);
  } else if (rr - R - len < s.jd.y) { s.jd.y = rr - R - len; s.jv = rad; }
}

// What the ray has met: the place, the face's frame, and how its stone is laid there.
void surf(Hit h, out Surf s) {
  float t = h.t, id = h.id, ppm = uArch2.y;
  vec3 P = gRo + gRd * t;   // (in the folded half; unfolded at the end)
  vec3 N = vec3(0.0, 1.0, 0.0), Tu = vec3(1.0, 0.0, 0.0), Tv = vec3(0.0, 0.0, 1.0);
  float sd = gSide < 0.0 ? 0.0 : 1.0;
  s.q = vec2(0.0);
  s.jd = vec2(1e4); s.ju = vec2(1.0, 0.0); s.jv = vec2(0.0, 1.0); s.sid = vec2(id, sd);
  s.kind = 1.0; s.ao = 1.0; s.aisle = 0.0;
  if (id < 1.5) {
    // the floor: worn flags in rows across the church (laid from the true x, so the two halves are not twins)
    Tu = vec3(gSide, 0.0, 0.0);
    s.q = vec2(P.x * gSide, P.z) * ppm;
    courses(s.q, 361.0, 380.0, 320.0, 901.0, s);
    s.kind = 0.0;
    float zi = clamp(floor((P.z - gZ0) / uBay + 0.5), 0.0, NCOL - 1.0);
    vec2 dc = abs(vec2(P.x - gX, P.z - gZ0 - zi * uBay));
    float m = max(dc.x, dc.y) - PLH;
    s.ao = (0.3 + 0.7 * smoothstep(0.0, 0.035, m)) * (0.72 + 0.28 * smoothstep(0.0, 0.45, m));
    s.aisle = smoothstep(gX, gX + 0.12, P.x);
  } else if (id < 2.5) {
    // the arcade's face: courses; a ring of voussoirs round each arch; the string course the vault springs from
    N = vec3(-1.0, 0.0, 0.0); Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(0.0, 1.0, 0.0);
    s.q = vec2(P.z, P.y) * ppm + vec2(3100.0 * sd, 0.0);
    courses(s.q, 172.0, 230.0, 260.0, 300.0 + 53.0 * sd, s);
    float bi = floor((P.z - gZ0) / uBay);
    if (bi >= 0.0 && bi < NCOL - 1.0) ring(vec2(P.z - gZ0 - (bi + 0.5) * uBay, P.y - H_TOP) * ppm, gRa * ppm, 150.0, 400.0 + bi * 3.0 + 40.0 * sd, s);
    float su = (H_V - P.y) / 0.2;
    if (su < 1.0) {
      // (the string course: one long stone in three, a roll standing out of the face)
      float x = P.z * ppm / 640.0 + 0.37 * sd;
      float f = fract(x) * 640.0;
      s.jd = vec2(min(f, 640.0 - f), min(su, 1.0 - su) * 0.2 * ppm);
      s.ju = vec2(f < 320.0 ? 1.0 : -1.0, 0.0);
      s.jv = vec2(0.0, su < 0.5 ? -1.0 : 1.0);
      s.sid = vec2(77.0 + sd, floor(x));
      s.kind = 2.0;
      N = normalize(vec3(-1.0, mix(0.35, -0.95, smoothstep(0.0, 1.0, su)) * smoothstep(0.0, 0.1, min(su, 1.0 - su)), 0.0));
      Tv = normalize(vec3(N.y, -N.x, 0.0));
    }
  } else if (id < 3.5) {
    // an arch's soffit: the same voussoirs, through the wall
    float bi = clamp(floor((P.z - gZ0) / uBay), 0.0, NCOL - 2.0);
    vec2 a = vec2(P.z - gZ0 - (bi + 0.5) * uBay, max(P.y - H_TOP, 0.0));
    float th = atan(a.y, a.x);
    N = -vec3(0.0, sin(th), cos(th)); Tu = vec3(1.0, 0.0, 0.0); Tv = vec3(0.0, cos(th), -sin(th));
    s.q = vec2((P.x - gXI) * ppm + 1700.0 * (bi + 8.0 * sd), th * gRa * ppm);
    float seed = 400.0 + bi * 3.0 + 40.0 * sd;
    float n = max(5.0, floor(PI * gRa * ppm / 150.0 + 0.5));
    float i = vIndex(th, n, seed);
    float lo = (th - vBound(i, n, seed)) * gRa * ppm, hi = (vBound(i + 1.0, n, seed) - th) * gRa * ppm;
    s.jd.x = min(lo, hi);
    s.ju = vec2(0.0, lo < hi ? 1.0 : -1.0);
    s.sid = vec2(seed, i);
    s.aisle = 0.5 * smoothstep(gX - 0.1, gXO, P.x);
  } else if (id < 4.5) {
    // the vault: courses along the church, up each side to the ridge
    vec2 c = vec2(P.x + gCv, P.y - H_V);
    float ph = atan(c.y, c.x);
    N = -vec3(cos(ph), sin(ph), 0.0); Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(-sin(ph), cos(ph), 0.0);
    s.q = vec2(P.z * ppm + 2300.0 * sd, ph * gRv * ppm);
    courses(s.q, 184.0, 300.0, 300.0, 500.0 + 41.0 * sd, s);
    if (P.x * ppm < s.jd.y) { s.jd.y = P.x * ppm; s.jv = vec2(0.0, -1.0); }
    // (darker in the angle behind each rib, and up at the ridge where little light climbs)
    float zr = abs(fract((P.z - gZ0) / uBay + 0.5) - 0.5) * uBay - 0.5 * RIBW;
    s.ao = 0.7 + 0.3 * smoothstep(0.0, 0.3, zr);
  } else if (id < 5.5) {
    // the end wall: courses, a ring of voussoirs round the apse's arch
    N = vec3(0.0, 0.0, -1.0); Tu = vec3(gSide, 0.0, 0.0); Tv = vec3(0.0, 1.0, 0.0);
    vec2 a = vec2(P.x * gSide, P.y);
    s.q = a * ppm + vec2(7000.0, 0.0);
    courses(s.q, 172.0, 230.0, 260.0, 700.0, s);
    ring(vec2(a.x, a.y - AP_H) * ppm, AP_R * ppm, 160.0, 760.0, s);
    s.aisle = 0.6 * smoothstep(gXI, gXO, P.x);
  } else if (id < 6.5) {
    // the apse
    vec3 c = vec3(P.x * gSide, P.y - AP_H, P.z - gZE);
    float az = atan(c.x, c.z);
    float el = c.y > 0.0 ? asin(clamp(c.y / AP_R, 0.0, 1.0)) : 0.0;
    vec3 n = -vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    vec3 tu = vec3(cos(az), 0.0, -sin(az));
    vec3 tv = cross(tu, n);
    N = vec3(n.x * gSide, n.yz); Tu = vec3(tu.x * gSide, tu.yz); Tv = vec3(tv.x * gSide, tv.yz);
    s.q = vec2(az * AP_R, c.y > 0.0 ? AP_H + el * AP_R : P.y) * ppm + vec2(9000.0, 0.0);
    courses(s.q, 172.0, 230.0, 260.0, 800.0, s);
  } else if (id < 7.5) {
    N = vec3(-1.0, 0.0, 0.0); Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(0.0, 1.0, 0.0);
    s.q = vec2(P.z, P.y) * ppm + vec2(5300.0 * sd + 900.0, 0.0);
    courses(s.q, 172.0, 230.0, 260.0, 600.0 + 47.0 * sd, s);
    s.aisle = 1.0;
    s.ao = 0.7 + 0.3 * smoothstep(0.0, 0.5, min(P.y, H_A - P.y));
  } else if (id < 8.5) {
    N = vec3(0.0, -1.0, 0.0); Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(1.0, 0.0, 0.0);
    s.q = vec2(P.z, P.x) * ppm + vec2(1100.0 * sd, 0.0);
    courses(s.q, 300.0, 380.0, 320.0, 650.0 + 43.0 * sd, s);
    s.aisle = 1.0;
  } else if (id < 59.5) {
    // a rib, of voussoirs: its soffit (20+), its face toward the wall (40+)
    bool face = id > 39.5;
    float m = id - (face ? 40.0 : 20.0);
    float Rr = gRv - RIB;
    vec2 c = vec2(P.x + gCv, P.y - H_V);
    float ph = atan(c.y, c.x);
    vec3 up = vec3(-sin(ph), cos(ph), 0.0), out_ = vec3(cos(ph), sin(ph), 0.0);
    float along = ph * Rr * ppm + 61.0 * m + 230.0 * sd;
    float i = floor(along / 205.0), f = along - i * 205.0;
    s.jd.x = min(f, 205.0 - f);
    s.sid = vec2(900.0 + m + 20.0 * sd, i);
    s.kind = 2.0;
    if (face) {
      N = vec3(0.0, 0.0, -1.0); Tu = up; Tv = out_;
      s.q = vec2(along, (length(c) - Rr) * ppm + 700.0 * m);
      s.ju = vec2(f < 102.5 ? 1.0 : -1.0, 0.0);
    } else {
      N = -out_; Tu = vec3(0.0, 0.0, 1.0); Tv = up;
      s.q = vec2((P.z - gZ0 - m * uBay) * ppm + 700.0 * m, along);
      s.ju = vec2(0.0, f < 102.5 ? 1.0 : -1.0);
    }
  } else {
    // a column: its plinth in two courses, its base, its shaft in four drums, its capital
    float j = id - 60.0;
    vec3 p = P - vec3(gX, 0.0, gZ0 + j * uBay);
    float r = length(p.xz);
    float fh = max(0.0015, 0.6 * t * gW);
    float cs = 1000.0 + j * 7.0 + 60.0 * sd;
    // (the shaft runs into its base and its necking with a fillet: the normal is the mouldings' own a little way along it)
    if (p.y < 0.97) N = gradFoot(p, fh);
    else if (p.y > 3.92) N = gradHead(p, fh);
    else N = vec3(p.x, 0.0, p.z) / max(r, 1e-4);
    bool top = abs(N.y) > 0.75;
    Tu = top ? normalize(vec3(1.0, 0.0, 0.0) - N * N.x) : normalize(cross(vec3(0.0, 1.0, 0.0), N));
    Tv = cross(N, Tu);
    bool boxy = p.y < H_PL + 0.004 || p.y > H_AB + 0.05;
    s.q = (boxy || top ? vec2(dot(p, Tu), dot(p, Tv)) : vec2(atan(p.z - p.x, -(p.x + p.z)) * 0.36, p.y)) * ppm + vec2(977.0 * j + 5000.0 * sd, 311.0 * j);
    s.kind = 2.0;
    if (p.y < H_PL + 0.004 && boxy) {
      s.sid = vec2(cs + 1.0, p.y < 0.36 ? 0.0 : 1.0);
      if (!top) { s.jd.y = abs(p.y - 0.36) * ppm; s.jv = vec2(0.0, p.y < 0.36 ? -1.0 : 1.0); }
      s.ao = top ? 0.6 + 0.4 * smoothstep(0.0, 0.07, r - 0.44) : 0.55 + 0.45 * smoothstep(0.0, 0.12, p.y);
      s.kind = 1.0;
    } else if (p.y < H_BS) {
      // (the base, one stone: its beds are the creases under its tori, which the light already draws)
      s.sid = vec2(cs + 2.0, 0.0);
    } else if (p.y < 3.947) {
      // the drums: three beds, a little out of step from column to column
      float dh = (3.95 - H_BS) / 4.0;
      float k = clamp(floor((p.y - H_BS) / dh), 0.0, 3.0);
      float b0 = k < 0.5 ? H_BS - 0.0 : H_BS + dh * (k + 0.3 * (hash11(cs + k * 1.7) - 0.5));
      float b1 = k > 2.5 ? 3.947 : H_BS + dh * (k + 1.0 + 0.3 * (hash11(cs + (k + 1.0) * 1.7) - 0.5));
      if (p.y < b0) { k -= 1.0; b1 = b0; b0 = k < 0.5 ? H_BS : H_BS + dh * (k + 0.3 * (hash11(cs + k * 1.7) - 0.5)); }
      else if (p.y > b1) { k += 1.0; b0 = b1; b1 = k > 2.5 ? 3.947 : H_BS + dh * (k + 1.0 + 0.3 * (hash11(cs + (k + 1.0) * 1.7) - 0.5)); }
      s.jd.y = min(p.y - b0, b1 - p.y) * ppm;
      s.jv = vec2(0.0, p.y - b0 < b1 - p.y ? 1.0 : -1.0);
      s.sid = vec2(cs + 3.0, k);
      s.kind = 1.0;
    } else s.sid = vec2(cs + 4.0, 0.0);
  }
  s.P = vec3(P.x * gSide, P.yz);
  s.N = vec3(N.x * gSide, N.yz);
  s.Tu = vec3(Tu.x * gSide, Tu.yz);
  s.Tv = vec3(Tv.x * gSide, Tv.yz);
}

// One stone's face in the nave: the wall's (stoneFace, _candles-ground-glsl.ts: the same wear, chips, tooling,
// grain and pits from the same baked surface), read through the pixel it is seen in. gx, gy: a canvas pixel on the
// face, in q; fw: how wide a pixel is across each kind of joint (a joint finer than the pixel thins out, it does not
// break up); fm: the pixel's longer side.
// st: what of it does not change within a pixel or two (how soft its arrises are worn, its chips, its broad
// hollows, whether it is tooled; found once, in shade()); uo, R: the stone's own place in the baked surface.
float naveFace(vec2 q, vec2 jd, vec2 fw, vec4 st, vec2 uo, mat2 R, vec2 ux, vec2 uy, out vec4 d1) {
  vec2 d = jd + min(st.y, 0.0) - 1.0;
  vec2 e2 = smoothstep(vec2(1.5) - 0.5 * fw, vec2(1.5 + st.x) + 0.5 * fw, d);
  e2 = mix(vec2(1.0), e2, clamp((2.5 + 0.6 * st.x) * 2.0 / max(fw, vec2(1e-3)), 0.0, 1.0));
  float edge = min(e2.x, e2.y);
  d1 = textureGrad(uDetailM, (q + uo) / 512.0, ux, uy);
  float g = st.w > 0.5 ? textureGrad(uDetailM, (R * q + uo.yx) / 512.0, R * ux, R * uy).g : 0.0;
  d1.g = edge;
  return edge * (5.0 + st.z + 2.4 * d1.r + 0.45 * g - 0.5 * d1.a);
}
#endif

// The light arriving at P on a face whose normal is N: its colour and strength, and where most of it comes from.
// In the nave, floorK: 1 on the floor (dark under a stand's own tray; a column's shadow); aisle: 1 beyond the arcade
// (its columns and the wall over them stand in the light). On the reveal the wall itself shades what a light behind
// its back cannot see through the opening, and the trays on the sill are among the lights.
void lightAt(vec3 P, vec3 N, float floorK, float aisle, out vec3 E, out vec3 Dir) {
  E = vec3(0.0);
  Dir = vec3(0.0);
#ifdef REVEAL
  int n = uLights.y;
#else
  float sx = P.x < 0.0 ? -1.0 : 1.0;
  int n = uLights.x;
#endif
  for (int i = 0; i < ${NAVE_LIGHTS}; i++) {
    if (i >= n) break;
    vec3 L = uLight[i].xyz - P;
    float d2 = dot(L, L);
    float inv = inversesqrt(d2);
    float e = uLight[i].w * max(dot(N, L) * inv + 0.05, 0.0) / (0.22 + d2);
#ifdef REVEAL
    if (uLight[i].z > uArch2.w) {
      vec3 Q = P + L * ((uArch2.w - P.z) / L.z);
      e *= smoothstep(0.05, -0.05, sdArch(vec2(Q.x, Q.y - uArch3.x) * uArch2.y, uArch.z, uArch.w, uArch2.x) / uArch2.y);
    }
#else
    if (floorK > 0.5) {
      float rho = length(L.xz);
      e *= mix(0.35, 1.0, smoothstep(0.1, 0.55, rho));
      vec2 cc = uLightB[i].xy - P.xz;
      float along = clamp(dot(cc, L.xz) / max(rho * rho, 1e-4), 0.0, 1.0);
      float off = length(cc - L.xz * along);
      e *= mix(1.0, smoothstep(PLH * 0.75, PLH * 1.25 + 0.5 * along, off), step(0.001, along) * step(along, 0.999));
    }
    if (aisle > 0.01 && e > 1e-5) {
      // where its line from the light crosses the row: clear between the shafts and through the arches, else shut
      float k = (sx * gX - uLight[i].x) / (P.x - uLight[i].x);
      float open = 1.0;
      if (k > 0.0 && k < 1.0) {
        float yc = uLight[i].y + k * (P.y - uLight[i].y), zc = uLight[i].z + k * (P.z - uLight[i].z);
        float u = (zc - gZ0) / uBay;
        float dz = abs(u - floor(u + 0.5)) * uBay;
        float r0 = yc < H_PL ? PLH : R_SH;
        open = yc < H_TOP ? smoothstep(r0 * 0.9, r0 * 1.25 + 0.1 * abs(P.x - sx * gX), dz) : smoothstep(0.08, -0.08, length(vec2(0.5 * uBay - dz, yc - H_TOP)) - gRa);
        open *= step(gZ0 - 0.3, zc);
      }
      e *= mix(1.0, open, aisle);
    }
#endif
    E += uLightC[i].rgb * e;
    Dir += (e * inv) * L;
  }
  // and the lit floor throws a little of it back up: a wide, soft light from below
  for (int i = 0; i < 8; i++) {
    if (i >= uBounces) break;
    vec3 L = vec3(uBounce[i].x - P.x, -P.y, uBounce[i].y - P.z);
    float b2 = dot(L, L);
    float inv = inversesqrt(b2 + 1e-4);
    float e = 0.16 * uBounce[i].z * max(dot(N, L) * inv + 0.35, 0.0) / (3.0 + b2) * (1.0 - 0.6 * aisle);
#ifdef REVEAL
    vec3 Q = P + L * ((uArch2.w - P.z) / max(L.z, 1e-3));
    e *= smoothstep(0.05, -0.05, sdArch(vec2(Q.x, Q.y - uArch3.x) * uArch2.y, uArch.z, uArch.w, uArch2.x) / uArch2.y);
#endif
    E += uBounceC * e;
    Dir += (e * inv) * L;
  }
}

// The stone's colour out of the light (the wall's own: stoneShade, its tone curve, to sRGB).
vec3 expose(vec3 c) {
  c = 1.0 - exp(-c);
  c = c * c / (c + 0.005);
  return toSrgb(c);
}

#ifndef REVEAL
// The colour of what the ray has met, and (sheen) how much of the stands' flames it throws back toward the eye.
vec3 shade(Hit h, out float sheen) {
  Surf s;
  surf(h, s);
  float ppm = uArch2.y;
  // a canvas pixel on the face (how far the place moves for a pixel across and a pixel down), in the stone's u and v
  vec3 rd = vec3(gRd.x * gSide, gRd.yz);
  float nr = dot(s.N, rd);
  nr = nr < 0.0 ? min(nr, -0.04) : max(nr, 0.04);
  vec3 dPx = (h.t * gW) * (vec3(1.0, 0.0, 0.0) - rd * (s.N.x / nr));
  vec3 dPy = (h.t * gW) * (vec3(0.0, 1.0, 0.0) - rd * (s.N.y / nr));
  vec2 gx = vec2(dot(s.Tu, dPx), dot(s.Tv, dPx)) * ppm, gy = vec2(dot(s.Tu, dPy), dot(s.Tv, dPy)) * ppm;
  vec2 fw = vec2(abs(dot(s.ju, gx)) + abs(dot(s.ju, gy)), abs(dot(s.jv, gx)) + abs(dot(s.jv, gy)));
  float su = clamp(length(vec2(gx.x, gy.x)), 0.5, 40.0), sv = clamp(length(vec2(gx.y, gy.y)), 0.5, 40.0);
  float fm = max(su, sv);
  // the stone: its place in the baked surface, how it is worn and chipped, its broad hollows, its tooling (the floor's
  // flags are worn smooth)
  float id = hash12(s.sid + 0.5);
  float id2 = hash12(s.sid.yx * 1.7 + 3.3);
  vec2 uo = vec2(id, id2) * 512.0;
  vec2 ux = gx / 512.0, uy = gy / 512.0;
  float wear = textureGrad(uDetailM, (s.q * 0.5 + uo) / 512.0, ux * 0.5, uy * 0.5).r;
  float chip = (textureGrad(uDetailM, (s.q * vec2(1.7, 1.3) + uo.yx) / 512.0, ux * 1.7, uy * 1.7).b - 0.5) * 9.0;
  float spall = (vnoise((s.q + uo) * 0.012, 0.0) * 3.4 + vnoise((s.q + uo) * 0.03, 0.0) * 1.4 * clamp(1.6 - 0.05 * fm, 0.0, 1.0)) * clamp(1.6 - 0.02 * fm, 0.0, 1.0);
  vec4 st = vec4(1.6 + 5.0 * wear * id2 * id2, chip, spall, s.kind < 0.5 ? 0.0 : step(0.55, id2));
  float ang = (id - 0.5) * 1.7 + 0.785 * step(0.5, id2);
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec4 d1, tmp;
  float h0 = naveFace(s.q, s.jd, fw, st, uo, R, ux, uy, d1);
  float hu = naveFace(s.q + vec2(su, 0.0), s.jd + vec2(s.ju.x, s.jv.x) * su, fw, st, uo, R, ux, uy, tmp);
  float hv = naveFace(s.q + vec2(0.0, sv), s.jd + vec2(s.ju.y, s.jv.y) * sv, fw, st, uo, R, ux, uy, tmp);
  vec4 info = vec4(d1.g, d1.b, id, 0.0);
  // (how open this grain of the face is to the light: the hollows and pits of the same relief hold the dark)
  float cav = 0.7 + 0.6 * d1.r - 0.45 * d1.a;
  vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.1 * info.x;
  // (the floor's flags are worn nearly flat)
  float relief = s.kind < 0.5 ? 0.45 : 1.0;
  vec3 n = normalize(vec3(-(hu - h0) / su * relief + tilt.x, -(hv - h0) / sv * relief + tilt.y, 1.0));
  vec3 E, Dir;
  lightAt(s.P, s.N, s.kind < 0.5 ? 1.0 : 0.0, s.aisle, E, Dir);
  vec3 dir = dot(Dir, Dir) > 1e-12 ? normalize(vec3(dot(Dir, s.Tu), dot(Dir, s.Tv), max(dot(Dir, s.N), 0.0) + 1e-4)) : vec3(0.0, 0.0, 1.0);
  // the stone is the wall's; higher up it is blacker with the candles' soot, and the floor's flags are darker with feet
  float dark = (1.0 - 0.6 * smoothstep(2.8, 9.2, s.P.y)) * (s.kind < 0.5 ? 0.6 : 1.0) * cav;
  // (a stain that reads as soot on a block of the wall would read as a blotch on a round shaft: fainter there)
  info.y = mix(0.52, info.y, s.kind > 1.5 || h.id > 59.5 ? 0.4 : 0.75);
  vec3 c = stoneShade(s.q, info, n, dir, (E * uExpo.x + uExpo.y * vec3(1.0, 0.5, 0.2)) * s.ao * dark);
  // worn paving: the stands' flames lie on it in streaks, more where it is polished (floorLight)
  sheen = s.kind < 0.5 ? (0.35 + 1.1 * smoothstep(0.35, 0.8, fbm(s.P.xz * 1.7 + 9.0))) * uExpo.z * (0.55 + 0.45 * info.x) : 0.0;
  return expose(c);
}

// The church along this pixel's ray: the nearest face, and at an edge the face beside or behind it for the rest.
// off: how far off (m) the face is that has most of the pixel; sheen: the pixel's share of floor, by its polish.
vec3 church(out float off, out float sheen) {
  vec3 c = vec3(0.0);
  float w = 1.0, skip = -1.0, skipT = 0.0;
  off = 1e6;
  sheen = 0.0;
  for (int k = 0; k < 2; k++) {
    Hit h = trace(skip, skipT);
    if (h.id < 0.0) break;
    float cv = k == 0 ? h.cov : 1.0;
    if (k == 0 || w > 0.5) off = h.t;
    float sh;
    c += w * cv * shade(h, sh);
    sheen += w * cv * sh;
    w *= 1.0 - cv;
    if (w < 0.004) break;
    skip = h.id;
    skipT = h.t;
  }
  return c;
}

// The nave alone, whole across its picture, for one height of the eye: nothing of the wall is drawn or cut here (the
// opening's outline is the page's, a clip-path on the element the nave's canvas is fixed in: _candles.ts).
void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec3 rd = vec3((p.x - uCx) / uCam.y, (uCam.x - p.y) / uCam.y, 1.0);
  gRo = vec3(0.0, uCam.z, 0.0);
  gSide = rd.x < 0.0 ? -1.0 : 1.0;
  gRd = vec3(abs(rd.x), rd.yz);
  gW = 1.0 / (uCam.y * uPx);
  gX = uRows.y; gZ0 = uRows.w;
  gXI = gX - WH; gXO = gX + WH; gXA = gX + AISLE;
  gRa = 0.5 * uBay - 0.44;
  gCv = 0.2 * gX; gRv = gXI + gCv;
  gZE = gZ0 + (NCOL - 1.0) * uBay;
  float off, sheen;
  vec3 c = church(off, sheen);
  if (uWhole > 0.5) {
    vec4 g = texture(uGlow, vUv);
    c += g.rgb + floorLight(g.a, sheen, p.y - uCam.x);
    c += tri(gl_FragCoord.xy) * (0.9 / 255.0) * step(0.0005, max(c.r, c.g));
  }
  o = vec4(max(c, 0.0), 1.0);
  // (a point h metres over the floor at z metres stands (eye - h) * lens / z px under the horizon)
  oShift = vec4(uCam.y / off, sheen, 0.0, 1.0);
}
#else

// ---- the reveal: the wall's own stone through its thickness, on a canvas of its own laid in the page over the
// opening. Each row of it is drawn as a level eye on the arch's axis sees it from that row's own height (a camera
// going down records each row at eye level): the jambs under the springing and the intrados over it, from the arris
// on the wall's face in to the arris on its back, which stands nearer the axis as the back is farther off than the
// face. The sill's top is never seen so. Inside the back's arris the canvas is clear, and the nave shows.
// One of its two faces at (u, v) px on it (f 0 the jamb: depth, height over the sill; 2 the intrados: depth, along
// the arc from the springing), sx the side: the height out of the joints, as the face has it (STONE_FACE), and where
// it is in the stone (q).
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
// One face of it (fk as above) where the ray is tk along: its colour.
vec3 revealFace(float fk, float tk, vec3 ro, vec3 rd, float sx) {
  float ppm = uArch2.y, D = uArch2.z;
  float aM = uArch.z / ppm, cM = uArch2.x / ppm, sill = uArch3.x, hS = sill + uArch.w / ppm, R = aM + cM;
  vec3 P = ro + rd * tk;
  // the face's own frame: along u, along v, out of it
  vec3 Tu, Tv, N;
  vec2 uv;
  if (fk < 0.5) { Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(0.0, 1.0, 0.0); N = vec3(-sx, 0.0, 0.0); uv = vec2((tk - D) * ppm, max(P.y - sill, 0.0) * ppm); P.x = sx * aM; }
  else {
    float th = atan(P.y - hS, abs(P.x) + cM);
    Tu = vec3(0.0, 0.0, 1.0); Tv = vec3(-sx * sin(th), cos(th), 0.0); N = -vec3(sx * cos(th), sin(th), 0.0);
    uv = vec2((tk - D) * ppm, th * R * ppm);
  }
  // the light of the stands within, of the lamps, and of the trays on the sill
  vec3 E, Dir;
  lightAt(P, N, 0.0, 0.0, E, Dir);
  vec3 dir = dot(Dir, Dir) > 1e-12 ? normalize(vec3(dot(Dir, Tu), dot(Dir, Tv), max(dot(Dir, N), 0.0) + 1e-4)) : vec3(0.0, 0.0, 1.0);
  vec4 info, tmp;
  vec2 q, q2;
  float s = 1.0 / max(uPx, 0.5);
  float h0 = revealH(fk, uv, sx, info, q);
  float hu = revealH(fk, uv + vec2(s, 0.0), sx, tmp, q2);
  float hv = revealH(fk, uv + vec2(0.0, s), sx, tmp, q2);
  vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.1 * info.x;
  vec3 n = normalize(vec3(-(hu - h0) / s + tilt.x, -(hv - h0) / s + tilt.y, 1.0));
  // (in the corner where the jamb stands on the sill, less of the light gets in)
  float ao = fk < 0.5 ? 0.6 + 0.4 * smoothstep(0.0, 0.1, P.y - sill) : 1.0;
  return expose(stoneShade(q, info, n, dir, (E * uExpo.x + uExpo.y * vec3(1.0, 0.5, 0.2)) * ao));
}

void main(){
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  // px from the axis and up from the sill, on the wall's face
  vec2 pa = vec2(p.x - uArch.x, uArch.y - p.y);
  float a = uArch.z, hS = uArch.w, c = uArch2.x, R = a + c, ppm = uArch2.y, D = uArch2.z, DB = uArch2.w;
  // half the opening's width at this height on the wall's face: the jamb's line, or the arc's
  float dy = max(pa.y - hS, 0.0);
  float root = sqrt(max(R * R - dy * dy, 1e-4));
  float xf = max(pa.y > hS ? root - c : a, 0.0);
  // the same line on the wall's back, as a level eye on the axis sees it, and how fast it closes on the axis with height
  float kb = D / DB;
  float slope = pa.y > hS ? kb * dy / root : 0.0;
  float cov = clamp(0.5 + (abs(pa.x) - kb * xf) / sqrt(1.0 + slope * slope) * uPx, 0.0, 1.0);
  if (cov <= 0.0) { o = vec4(0.0); return; }
  // this row's ray: level, from the axis at this height, out to the jamb or the intrados (outside the face's arris,
  // which the page cuts, the stone of the arris itself)
  vec3 ro = vec3(0.0, uArch3.x + pa.y / ppm, 0.0);
  vec3 rd = vec3(pa.x / uCam.y, 0.0, 1.0);
  float t = (xf / ppm) / max(abs(rd.x), 1e-6);
  vec3 col = revealFace(pa.y > hS ? 2.0 : 0.0, clamp(t, D, DB), ro, rd, rd.x < 0.0 ? -1.0 : 1.0);
  col += tri(gl_FragCoord.xy) * (0.9 / 255.0) * step(0.0005, max(col.r, col.g));
  o = vec4(max(col, 0.0) * cov, cov);
}
#endif`;
export const NAVE_FS = naveFs(false);
export const REVEAL_FS = naveFs(true);

/**
 * The base (NAVE_FS with uWhole 0: the stone as one eye saw it, and for each pixel how far it moves for a metre of
 * the eye's height and how polished its floor is) brought to the canvas for another eye, a little higher or lower,
 * and finished there (drawn with BACK_VS). The eye moves straight up and down and looks level, so a thing stays in
 * its column of pixels and only its row changes: by the eye's rise times its own shift. Each pixel of the canvas
 * asks which row of the base has come to it:
 *   - from the row it would be itself had nothing moved, corrected twice by the shift found there (the eye moves a
 *     few centimetres between two bases, a pixel or a few on the screen, so that settles): this finds what was
 *     there, or near it;
 *   - one look at the farthest row anything that shows can have come from (uSeek.y: the shift of stone at the
 *     wall's back). If what stands there is nearer than a level floor or ceiling would account for, a near thing
 *     may have moved over this pixel since the base, and it is sought from that side: left to the first search,
 *     which looks no farther than the far thing behind, a near thing's leading edge would stand where it was until
 *     the next base. The nearer of the two finds has the pixel;
 *   - where no row answers (a near thing has moved off a far one, and the search goes to and fro between the two),
 *     the far one's side: its stone is what was uncovered.
 * Then what is not the stone's: the light in the air round each stand and its flames on the floor, from the glows'
 * target, which is drawn for this frame's eye (baked into the base they went with the stone behind them, not with
 * their stand), and the grain.
 */
export const WARP_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uBase;   // the stone as the base's eye saw it
uniform sampler2D uShift;  // .r: css px a pixel's stone moves down the screen for a metre the eye rises; .g: the floor's sheen there
uniform sampler2D uGlow;   // this frame's glows
uniform vec3 uMap;         // the canvas in the base: its foot (v), its height (v); the eye's rise since, in v to a unit of uShift
uniform vec3 uSeek;        // a row found: within this (v); the largest shift that shows; the share of (that less a pixel's own) a level face accounts for
uniform vec2 uPic;         // the picture's height, the horizon's y (css px)
out vec4 o;
${HASH}
${FLOOR_LIGHT}
vec2 at(float v){ return texture(uShift, vec2(vUv.x, v)).rg; }
void main(){
  float v0 = uMap.x + vUv.y * uMap.y, v = v0;
  vec2 hit;
  if (uMap.z == 0.0) hit = at(v);
  else {
    v = v0 + uMap.z * at(v).r;
    v = v0 + uMap.z * at(v).r;
    hit = at(v);
    bool found = abs(v0 + uMap.z * hit.r - v) < uSeek.x;
    float k = at(v0 + uMap.z * uSeek.y).r;
    if (k > hit.r + uSeek.z * (uSeek.y - hit.r) + 1.0) {
      float w = v0 + uMap.z * k;
      for (int i = 0; i < 2; i++) w = v0 + uMap.z * at(w).r;
      vec2 other = at(w);
      if (abs(v0 + uMap.z * other.r - w) < uSeek.x && (other.r > hit.r || !found)) { v = w; hit = other; found = true; }
    }
    if (!found) { v = v0 + uMap.z * hit.r; hit = at(v); }
  }
  vec4 g = texture(uGlow, vUv);
  vec3 c = texture(uBase, vec2(vUv.x, v)).rgb + g.rgb + floorLight(g.a, hit.g, (1.0 - vUv.y) * uPic.x - uPic.y);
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
  // (through the arch nothing is faded or cut here: the opening's outline is the page's, a clip-path)
  float ek = uFade;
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

/** A hanging lamp in the nave: one of its two drawings on a box of the picture. */
export const LAMP_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
uniform vec2 uRes;     // css px: the canvas's box
uniform vec4 uBox;     // the drawing's box in the picture: left, top, width, height (css px)
uniform float uSwing;  // its foot's swing, px
out vec2 vT;
void main(){
  vT = a_c;
  vec2 sp = uBox.xy + a_c * uBox.zw + vec2(uSwing * a_c.y, 0.0);
  gl_Position = vec4(sp.x / uRes.x * 2.0 - 1.0, 1.0 - sp.y / uRes.y * 2.0, 0.0, 1.0);
}`;
export const LAMP_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vT;
uniform sampler2D uTex;
uniform float uK;      // its light (the flame's flicker; the distance's dimming)
out vec4 o;
void main(){
  o = texture(uTex, vT, -0.6) * uK;
}`;
