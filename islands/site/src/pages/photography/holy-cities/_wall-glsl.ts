// GLSL for the Western Wall scene (_wall.ts; WebGL2, GLSL ES 3.00). What is drawn from what, and every source, is in
// _wall.ts's header. Three programs:
//   STONE_FRAG  the masonry itself, lit from the sun's computed direction: the dear shader (a height field, three
//               reads of it for the slope and eight more for the shadow it throws). It is never run for a frame of
//               a scroll. With uBake it paints the lit stone, a few rows a frame, into the sheet the page then shows
//               (one sheet per sun: the stone's light changes only with the photograph in view); without, it draws
//               the whole picture of the door passage a strip at a time once the page has come to rest there.
//   COMP_FRAG   the picture a frame shows: the same main() with the stone read from that sheet instead of worked
//               out (a texel a pixel on the Wall's rows; the dark interior with its door and floor, the glare and
//               each stone's own exposure in the passage; the pointer's pool, the calm beside the photographs' rows
//               and the wash at the section's foot over it). A texture read and a little arithmetic a pixel.
//   MOTE_*      the dust: points whose places and light the script works out on its own clock.
// The stone: a drawn block structure (courses, joints, worn arrises, drafted margins, stones that have weathered
// back, a few deep cavities) carrying a fine relief and tone synthesised from the statistics of Jack's frames
// (uTexA from the soldier frame's dressed face, uTexB from the rough stone over the hand; _wall-stone.py), coloured
// by ramps measured in the same frames, with the staining his frames show: a grey wash and dark slits under a
// stone's top edge, runs down the face from the joint, a browner polished band low where the Wall is touched.
// Metal-safe: no smoothstep with edge0 >= edge1 (ss() below is a plain ramp), no pow of a negative, no uint(float);
// textures are read with textureLod (the stone is drawn inside a branch).

export const VERT = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const HEAD = `
precision highp float;
precision highp int;

uniform vec2 uVp;         // this pass's target: its left edge, and the GL y that stands for the picture's top edge
uniform float uFlip;      // 1: the target's y runs up (the page's canvas); -1: down (a sheet: row 0 is the top)
uniform vec2 uOrg;        // where that corner sits in the window, in this pass's px
uniform float uPx;        // this pass's px per CSS px
uniform vec2 uView;       // the window, CSS px
uniform float uP;         // the passage, 0 (dark) to 1 (the Wall in sun)
uniform float uTop;       // metres above the pavement at the window's top edge
uniform float uScale;     // CSS px per metre once the passage is over
uniform float uOriginX;   // CSS px: where the Wall's X = 0 stands (the title's left edge)
uniform float uDoorX;     // CSS px: the door's centre line (the middle of the photograph column)
uniform vec3 uSun;        // unit vector to the sun in the Wall's frame: x along the face to the viewer's right
                          // (south), y up, z out of the face (west). z <= 0: the sun is behind the face.
uniform vec4 uPool;       // the pointer: xy CSS px, z its strength 0..1
uniform vec4 uCalm;       // two rows of photographs: CSS y of the top and bottom of each (top > bottom: none)
uniform vec4 uCalm2;
uniform float uCourses[9];// course boundaries, metres above the pavement
uniform vec2 uLong;       // the long stone the title stands on: its X extent, metres
uniform float uWash;      // 0..1: the stone paling into the day ground as the section's foot leaves
uniform vec3 uDay;        // the day ground, sRGB
#ifdef GROUND
uniform float uHigh;      // the still ground: how weathered its stones are, 0..1 (highK)
#endif
#ifdef ATLAS
uniform sampler2D uAtlas;     // the lit stone, painted by STONE_FRAG with uBake: rgb as shown, a half the pool's ratio
uniform sampler2D uAtlasPrev; // the sheet for the sun before this one, while one gives way to the other
uniform float uFade;          // 0 the sun before, 1 this one
uniform vec4 uAt;             // the sheet's own frame: CSS px per metre, metres above the pavement at its window-top
                              // row, its left and top margins in CSS px
uniform float uApx;           // its px per CSS px
uniform vec2 uAtOff;          // exact: the sheet's texel under a window px is that px plus this
uniform float uExact;         // 1: the sheet was painted for this layout at this pass's px (a texel a pixel)
uniform sampler2D uRest;      // the passage's picture at rest (STONE_FRAG's strips), for uMode 2
uniform float uMode;          // 0 the picture; 2 hand uRest to the page
#else
uniform sampler2D uTexA;  // fine relief and tone, the dressed face (repeats)
uniform sampler2D uTexB;  // the same for stone that has weathered back
uniform vec2 uTex;        // x: metres of Wall one repeat of those covers (1.54 at 2000x1200, 2x), set so that one
                          // texel is one pixel of the sharp pass; y: the mip level at which that holds
uniform float uBake;      // 1: paint the lit stone alone into its sheet (no door, no pool, no calm, no wash)
#endif
out vec4 o;

float sm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float ss(float a, float b, float x) { return sm((x - a) / (b - a)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

uint hu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float hi(ivec2 p, uint s) { return float(hu(uint(p.x) * 1973u + hu(uint(p.y) * 9277u + s * 26699u)) & 0xffffffu) / 16777216.0; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float vn(vec2 p, uint s) {
  vec2 i = floor(p), f = p - i; vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec2 I = ivec2(i);
  return mix(mix(hi(I, s), hi(I + ivec2(1, 0), s), u.x), mix(hi(I + ivec2(0, 1), s), hi(I + ivec2(1, 1), s), u.x), u.y);
}
float fbm(vec2 p, uint s, int n) {
  float a = 0.5, v = 0.0;
  for (int i = 0; i < n; i++) { v += a * vn(p, s + uint(i)); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
  return v;
}

// ---- the masonry -------------------------------------------------------------------------------------------------
// One stone: its rectangle in metres, a number of its own.
struct Blk { vec2 lo; vec2 hi; float id; float longStone; };
const float CELL = 2.15;
float bound(float i, int r) { return (i + 0.19 + 0.62 * hi(ivec2(int(i), r), 3u)) * CELL - CELL * hi(ivec2(r, 5), 4u); }
#ifdef GROUND
// The still ground: a wall with no foot and no top, so its courses are made, not listed: boundary r stands at
// (r + 0.3 h) COURSE metres, h the course's own number, so courses run 1.05 to 1.95 m (the source: 1.1 m and more).
const float COURSE = 1.5;
float courseAt(int r) { return (float(r) + 0.30 * hi(ivec2(r, 9), 6u)) * COURSE; }
// how weathered the stones are (the room: the share of the Wall's upper courses), and no polished band low down
float highK(float y) { return uHigh; }
float lowK(float y) { return 0.0; }
// and less of the Wall's dirt: the grey wash, its runs and slits a third as strong, no cavities
const float STAIN = 0.35;
const float CAVS = 0.0;
#else
const float STAIN = 1.0;
const float CAVS = 1.0;
float highK(float y) { return ss(2.0, 4.6, y); }
float lowK(float y) { return ss(2.25, 1.25, y); }
#endif
Blk block(vec2 w) {
#ifdef GROUND
  int r = int(floor(w.y / COURSE));
  if (w.y < courseAt(r)) r -= 1;
#else
  int r = 0;
  for (int i = 1; i < 8; i++) if (w.y >= uCourses[i]) r = i;
#endif
  Blk b; b.longStone = 0.0;
  float off = CELL * hi(ivec2(r, 5), 4u);
  float i = floor((w.x + off) / CELL);
  float b0 = bound(i, r), x0, x1;
  if (w.x < b0) { x1 = b0; x0 = bound(i - 1.0, r); i -= 1.0; } else { x0 = b0; x1 = bound(i + 1.0, r); }
#ifndef GROUND
  if (r == 2) {
    // the long stone the title stands on; its neighbours are cut to it, and a remnant under 0.8 m joins the stone beyond
    if (w.x >= uLong.x && w.x < uLong.y) { x0 = uLong.x; x1 = uLong.y; i = 61.0; b.longStone = 1.0; }   // a small number of its own: noise is offset by it
    else if (w.x < uLong.x) { x1 = min(x1, uLong.x); if (x1 - x0 < 0.8) { x0 = bound(i - 1.0, r); i -= 1.0; } if (x1 - x0 < 0.8) x0 = bound(i - 1.0, r); }
    else { x0 = max(x0, uLong.y); if (x1 - x0 < 0.8) { x1 = bound(i + 2.0, r); } if (x1 - x0 < 0.8) x1 = bound(i + 3.0, r); }
  }
  b.lo = vec2(x0, uCourses[r]); b.hi = vec2(x1, uCourses[r + 1]);
#else
  b.lo = vec2(x0, courseAt(r)); b.hi = vec2(x1, courseAt(r + 1));
#endif
  b.id = i * 13.0 + float(r) * 131.0;
  return b;
}


// ---- light, the pool, the calm, the eye's curve: shared by the stone and by the picture read from its sheet ----------
const vec3 SUN_C = vec3(1.0, 0.93, 0.82) * 3.3;
const vec3 SUN_POOL = vec3(1.0, 0.84, 0.60) * 4.3;
const vec3 SKY_C = vec3(0.60, 0.73, 1.0) * 0.45;
const vec3 BOUNCE_C = vec3(1.0, 0.85, 0.66) * 0.27;
// with no sun on the face the eye opens up: open shade, the sky's light and the pavement's, softer
float expoOf(vec3 L, float sunUp) {
  float flat_ = 3.3 * max(L.z, 0.0) * sunUp + 0.36;
  return mix(1.0, 1.0 / flat_, 0.55) * 1.32;
}
// The light on a point of the stone: n its normal, occ what the large relief throws on it, tone its grain (dark is
// deep), ao how much of the sky a hollow holds; pool 0 or 1.
vec3 lightOf(float pool, vec3 n, float ndl, float occ, float tone, float ao, vec3 L, float sunUp) {
  float shadow = 1.0;
  if (sunUp > 0.0) {
    shadow = 1.0 - occ;
    // the grain's own small shadows: its deep places lie in shade when the sun rakes
    shadow *= 1.0 - (0.45 + 0.4 * pool) * ss(0.10, 0.45, -tone) * (1.0 - ss(0.25, 0.7, L.z));
  }
  vec3 sunC = mix(SUN_C, SUN_POOL, pool);
  float deep = 1.0 - 0.68 * pool;
  vec3 amb = (SKY_C * clamp(0.5 + mix(0.5, 1.5, 1.0 - sunUp) * n.y, 0.0, 1.6) + BOUNCE_C * clamp(0.5 - 0.5 * n.y - 0.35 * n.x * (1.0 - sunUp), 0.0, 1.4)) * ao * deep;
  return (sunC * ndl * shadow * sunUp + amb) * (1.0 + 0.12 * pool);
}
// The pointer's pool at a window place, 0..1.
float poolAt(vec2 css) { vec2 pd = (css - uPool.xy) / 250.0; return uPool.z * exp(-dot(pd, pd)); }
// The pool laid on the lit stone: r is how much brighter the point is with the pool full on it (stone() works it
// out; the sheet keeps it). Where that is the sun's share the light warms; where it is the sky's (a joint, a
// hollow, a shadow) it deepens. Between none and full it is taken as a straight line.
vec3 poolLight(vec3 c, float r, float k, float sunUp) {
  if (k <= 0.0) return c;
  vec3 sig = SUN_POOL / SUN_C;
  float ls = lum(sig);
  float rn = r / (1.12 * (1.0 + 0.25 * (1.0 - sunUp)));
  float t = clamp((rn - 0.32) / (ls - 0.32), 0.0, 1.0);
  return c * mix(vec3(1.0), r * mix(vec3(1.0), sig / ls, t), k);
}
// Beside the photographs the stone stays in sun, a little lower in contrast, so the photographs lead.
float calmAt(float y) {
  float feather = 0.22 * uView.y;
  float k1 = uCalm.x < uCalm.y ? ss(uCalm.x - feather, uCalm.x, y) * (1.0 - ss(uCalm.y, uCalm.y + feather, y)) : 0.0;
  float k2 = uCalm2.x < uCalm2.y ? ss(uCalm2.x - feather, uCalm2.x, y) * (1.0 - ss(uCalm2.y, uCalm2.y + feather, y)) : 0.0;
  return max(k1, k2);
}
vec3 calmDown(vec3 c, float calmK, float pool) {
  if (calmK <= 0.0) return c;
  vec3 L = uSun;
  float sunUp = ss(0.0, 0.035, L.z);
  vec3 tan_ = toLin(vec3(152.0, 134.0, 118.0) / 255.0);
  float pivot = lum(tan_ * (mix(SUN_C, SUN_POOL, pool) * max(L.z, 0.0) * sunUp + SKY_C * 0.5 + BOUNCE_C * 0.5) * expoOf(L, sunUp));
  float l = max(lum(c), 1e-4);
  float l2 = pivot * pow(l / pivot, mix(1.0, 0.66, calmK * (1.0 - 0.7 * pool)));
  return c * (l2 / l);
}
// the eye's curve, then the display's; and back from a sheet's texel to light
vec3 shown(vec3 col) {
  col = 1.0 - exp(-col * 1.45);
  return toSrgb(col / (1.0 - exp(-1.45)) * 0.92);
}
vec3 unshown(vec3 v) {
  vec3 lin = toLin(clamp(v, 0.0, 1.0)) * ((1.0 - exp(-1.45)) / 0.92);
  return -log(max(1.0 - lin, 1e-4)) / 1.45;
}
`;

const MASONRY = `
struct Face {
  float h;      // relief in metres, out of the Wall
  float hl;     // the same without its slow swell and runnels (what the shadow march compares)
  float joint;  // 0 in a joint, 1 on a stone
  float boss;   // 0 on the drafted margin, 1 on the raised face
  float er;     // how far this stone has weathered back, 0..1
  float top;    // metres below the stone's top edge
  float tall;   // the stone's height, metres
  float cav;    // 1 inside a cavity
  float id;
  float longStone;
};

// The large relief: joints, rounded and chipped arrises, the drafted margins (5 to 20 cm wide, 1.5 cm deep), the
// stones that have weathered back into pillows with runnels down them, a few deep cavities. lite: for the shadow march.
Face macro(vec2 w, bool lite) {
  Blk b = block(w);
  ivec2 bi = ivec2(int(b.id), 3);
  Face f; f.id = b.id; f.longStone = b.longStone;
  // most stones low down are nearly as laid; higher up more have weathered back (his frame of the three men)
  float high = highK(w.y);
  float er = ss(0.80 - 0.34 * high, 0.99 - 0.30 * high, hi(bi, 21u)) * (1.0 - b.longStone);
  f.er = er;
  float dxl = w.x - b.lo.x, dxr = b.hi.x - w.x, dyb = w.y - b.lo.y, dyt = b.hi.y - w.y;
  f.top = dyt; f.tall = b.hi.y - b.lo.y;
  float cx = min(dxl, dxr), cy = min(dyb, dyt);
  // the stone's outline: corners rounded (much, where it has weathered), the edge wandering and bitten
  float rr = 0.025 + 0.05 * hi(bi, 22u) + 0.13 * er;
  float d = (cx < rr && cy < rr) ? rr - length(rr - vec2(cx, cy)) : min(cx, cy);
  float wobL = vn(w * 3.1, 11u) - 0.5, wobM = vn(w * 11.0, 12u) - 0.5;
  d += wobL * (0.022 + 0.07 * er) + wobM * 0.012;
  // chips out of the arris: small, many, ragged (two sizes of noise against each other)
  float bite = ss(0.55, 0.80, vn(w * 14.0 + b.id * 0.31, 23u)) * (0.4 + 0.6 * vn(w * 37.0, 19u)) + 0.5 * ss(0.62, 0.9, vn(w * 4.3 + b.id, 20u));
  d -= bite * (0.012 + 0.04 * er + 0.02 * hi(bi, 29u)) * exp(-max(d, 0.0) / 0.035);
  d += (vn(w * 46.0, 14u) - 0.5) * 0.006;
  float g = vn(w * 2.6, 24u);
  // a joint is tight for most of its length and open here and there
  float gap = 0.0015 + 0.016 * g * g * g * g + 0.010 * er;
  float arris = 0.012 + 0.070 * er + 0.040 * vn(w * 5.0, 13u) * vn(w * 1.9 + 3.0, 16u);
  float j = ss(gap, gap + arris, d);
  f.joint = j;
  float h = -0.055 * (1.0 - j) * (1.0 - j) * (1.0 - j);
  // a weathered stone falls away toward its edges
  h -= er * 0.045 * (1.0 - ss(0.0, 0.32, d));
  // the drafted margin: each side its own width, its step worn and in places gone; none left on a weathered stone
  float t = 0.03 + 0.04 * vn(w * 4.0, 17u);
  float wob2 = wobM * 0.012 + wobL * 0.010;
  float mL = 0.05 + 0.15 * hi(bi, 25u), mR = 0.05 + 0.15 * hi(bi, 26u), mB = 0.05 + 0.15 * hi(bi, 27u), mT = 0.05 + 0.15 * hi(bi, 28u);
  float boss = ss(mL - t, mL + t, dxl + wob2) * ss(mR - t, mR + t, dxr + wob2) * ss(mB - t, mB + t, dyb + wob2) * ss(mT - t, mT + t, dyt + wob2);
  f.boss = boss;
  h += 0.010 * boss * ss(0.35, 0.75, vn(w * 1.1 + b.id * 0.7, 18u)) * (1.0 - er) * (0.3 + 0.7 * hi(bi, 33u));
  f.cav = 0.0;
  // cavities: on some stones one or two, deep, each its own ragged shape
  vec2 size = b.hi - b.lo;
  float warp = lite ? 0.0 : 0.55 * (vn(w * 13.0, 34u) - 0.5) + 0.30 * (vn(w * 41.0, 35u) - 0.5);
  for (int k = 0; k < 2; k++) {
    ivec2 ci = ivec2(int(b.id), 40 + k);
    if (hi(ci, 36u) > (0.20 + 0.45 * er - 0.14 * float(k)) * (1.0 - b.longStone) * CAVS) continue;
    vec2 c = b.lo + size * vec2(0.14 + 0.72 * hi(ci, 37u), 0.18 + 0.64 * hi(ci, 38u));
    float r = (0.035 + 0.075 * hi(ci, 39u)) * (1.0 + 0.9 * er);
    vec2 q = (w - c) / r; q.x *= 0.65 + 0.9 * hi(ci, 30u);
    float cav = 1.0 - ss(0.25, 1.0, length(q) + 0.45 * warp);
    f.cav = max(f.cav, cav);
    h -= cav * cav * (0.06 + 0.10 * hi(ci, 32u)) * j;
  }
  f.hl = h;
  if (!lite) {
    // a face is never a plane: a slow swell, lumps where the stone has weathered, runnels drawn down it by the rain
    h += (fbm(w * 1.7 + b.id, 31u, 3) - 0.5) * (0.016 + 0.12 * er) * j;
    float run = vn(vec2(w.x * 6.0 + 1.6 * vn(w * 1.2 + b.id, 32u), w.y * 0.6), 33u);
    h -= er * 0.04 * (1.0 - ss(0.15, 0.55, run)) * j;
  }
  f.h = h;
  return f;
}

// Short slits running down a face (his frames: the dark vertical slits under a stone's top edge and scattered below
// it; 3 mm wide at the median, to 7 mm, a centimetre to five long). One per cell at most; returns 0..1 inside a slit.
float slits(vec2 w, float density, uint s, float px, vec2 cell, float thin) {
  vec2 g = w / cell;
  ivec2 I = ivec2(floor(g)); vec2 f = g - floor(g); float d = 0.0;
  for (int j = -1; j <= 1; j++) {
    ivec2 c = I + ivec2(0, j);
    if (hi(c, s) > density) continue;
    float x0 = 0.2 + 0.6 * hi(c, s + 1u);
    float y0 = hi(c, s + 2u), len = 0.15 + 0.75 * hi(c, s + 3u) * hi(c, s + 6u);
    float yy = f.y - float(j) - y0;                      // cells; the slit runs down from y0
    float along = ss(0.0, 0.06, -yy) * ss(len, len * 0.6, -yy);
    float wide = (0.09 + 0.16 * hi(c, s + 4u)) * (0.45 + 0.55 * ss(len, 0.0, -yy)) * thin;
    float lean = 0.10 * (hi(c, s + 5u) - 0.5) * yy;
    float soft = max(px / cell.x, 0.012);
    d = max(d, (1.0 - ss(wide * 0.5, wide * 0.5 + soft, abs(f.x - x0 - lean))) * along);
  }
  return d;
}

// The fine relief and tone at a point: x the tone about its local mean (-0.6..0.6), yz its slope per metre.
vec3 det(sampler2D t, vec2 uv, float lod) {
  float e = exp2(lod) / 1024.0;
  float c = textureLod(t, uv, lod).r;
  float x = textureLod(t, uv + vec2(e, 0.0), lod).r - textureLod(t, uv - vec2(e, 0.0), lod).r;
  float y = textureLod(t, uv + vec2(0.0, e), lod).r - textureLod(t, uv - vec2(0.0, e), lod).r;
  return vec3(c - 0.5, x / (2.0 * e * uTex.x), -y / (2.0 * e * uTex.x)) * 1.2;
}
// a stone's own place in the texture, on the texel grid of every mip level the page uses
vec2 texOff(ivec2 bi, uint s) { return floor(vec2(hi(bi, s), hi(bi, s + 1u)) * 64.0) / 64.0; }
vec3 grain(vec2 w, Face f, float lod) {
  ivec2 bi = ivec2(int(f.id), 3);
  vec2 uv = vec2(w.x, -w.y) / uTex.x;
  // two places in the texture under a slow mask, so no stone shows the texture's own period
  float m = ss(0.38, 0.62, vn(w * 1.25 + f.id * 0.77, 53u));
  vec3 a = mix(det(uTexA, uv + texOff(bi, 51u), lod), det(uTexA, uv + texOff(bi, 54u), lod), m);
  if (f.er > 0.02) a = mix(a, det(uTexB, uv + texOff(bi, 56u), lod) * vec3(0.55, 0.85, 0.85), ss(0.02, 0.6, f.er));
  return a;
}

// The stone as lit, without the pointer's pool: linear colour. eps is one px of this pass in metres. poolR: how much
// brighter the same point is with the pool full on it (luminance, pool over none).
vec3 stone(vec2 w, float eps, out float poolR) {
  Face f = macro(w, false);
  ivec2 bi = ivec2(int(f.id), 3);
  float e = max(eps, 0.0015);
  float hx = macro(w + vec2(e, 0.0), false).h, hy = macro(w + vec2(0.0, e), false).h;
  // the mip level whose texel is this pass's pixel (a whole level when the pass sits on the texel grid)
  float lod = clamp(log2(max(eps * 1024.0 / uTex.x, 1.0)), 0.0, 6.0);
  lod = abs(lod - floor(lod + 0.5)) < 0.1 ? floor(lod + 0.5) : lod;
  vec3 gr = grain(w, f, lod);
  // low down, where the stone is touched, it is polished: browner, its grain rubbed down
  float low = lowK(w.y + 0.5 * (vn(w * 0.8, 64u) - 0.5));
  float amp = mix(0.0021, 0.0060, f.er) * (1.0 - 0.45 * low) * f.joint * (1.0 + 0.5 * max(lod - uTex.y, 0.0));
  // the large relief's slope, held under a limit: an arris is worn round, never a knife edge that flares white
  vec2 gm = vec2(hx - f.h, hy - f.h) / e;
  gm *= 1.0 / (1.0 + 0.55 * length(gm));
  vec3 n = normalize(vec3(-gm.x - gr.y * amp, -gm.y - gr.z * amp, 1.0));
  float tone = gr.x;

  // --- colour: ramps measured in Jack's frames (_wall-stone.py prints them; _wall.ts) ---
  vec3 tan_ = toLin(vec3(152.0, 134.0, 118.0) / 255.0), pale = toLin(vec3(176.0, 166.0, 152.0) / 255.0);
  vec3 grey = toLin(vec3(154.0, 152.0, 152.0) / 255.0), touched = toLin(vec3(115.0, 96.0, 80.0) / 255.0);
  float broad = fbm(w * 0.42 + 11.0, 74u, 4);
  float high = highK(w.y);
  vec3 alb = mix(tan_, pale, clamp(0.85 * f.er + 0.30 * high * hi(bi, 61u) + 0.5 * ss(0.55, 0.8, broad) * high, 0.0, 1.0));
  alb *= 0.93 + 0.14 * hi(bi, 63u);
  // the Wall's own weather runs across its stones: broad warm and grey patches that no joint stops
  alb *= 0.86 + 0.28 * broad;
  alb = mix(alb, alb * vec3(1.07, 0.98, 0.86), ss(0.42, 0.68, fbm(w * 0.7 + 31.0, 75u, 3)));
  // and its mottling, a hand to a forearm across: browner, darker places on the face (the stone by the soldier's hip)
  float mott = fbm(w * 4.6 + f.id * 0.13, 83u, 3);
  alb *= 0.84 + 0.32 * mott;
  alb = mix(alb, touched * 1.12, 0.55 * ss(0.48, 0.72, fbm(w * 2.4 + f.id * 0.29 + 4.0, 84u, 3)) * (1.0 - f.er));
  // small pale places where the surface has flaked
  alb *= 1.0 + 0.16 * ss(0.66, 0.90, fbm(mat2(0.8, -0.6, 0.6, 0.8) * w * 17.0 + f.id, 88u, 2) * 1.33) * ss(0.45, 0.7, vn(w * 2.7 + 8.0, 89u));
  alb = mix(alb, touched * (0.92 + 0.16 * hi(bi, 65u)) * (0.85 + 0.3 * broad), 0.85 * low);
  // the grey wash under a stone's top edge (his soldier frame: the top third of the stone), ragged at its foot
  float stainK = ss(0.30, 0.75, hi(bi, 70u)) * STAIN;
  float reach = f.tall * (0.14 + 0.36 * hi(bi, 71u));
  float edge = f.top + reach * 0.9 * (vn(vec2(w.x * 5.5, w.y * 1.3) + f.id, 79u) - 0.5) + reach * 0.3 * (vn(vec2(w.x * 23.0, w.y * 3.0), 80u) - 0.5);
  float wash = (1.0 - ss(reach * 0.55, reach * 1.1, edge)) * stainK * f.joint;
  alb = mix(alb, grey * lum(alb) / lum(grey) * 0.86, 0.85 * wash);
  // dark growth in the wash, in drifts (his frame: the black smudges round the slits)
  alb *= 1.0 - 0.38 * wash * ss(0.52, 0.80, fbm(vec2(w.x * 9.0, w.y * 5.0) + f.id, 85u, 3));
  // runs down the face from the joint: broad soft ones, and a few narrow dark ones, each ending where it will
  float colA = vn(vec2(w.x * 19.0, f.id), 66u), colB = vn(vec2(w.x * 61.0, f.id + 7.0), 67u);
  float fall = f.top / max(f.tall, 0.1);
  float runA = ss(0.56, 0.80, vn(vec2(w.x * 19.0 + 0.5 * vn(w * 2.3, 68u), w.y * 0.7), 69u)) * (1.0 - ss(0.15, 0.25 + 0.75 * colA, fall));
  float runB = ss(0.70, 0.84, vn(vec2(w.x * 61.0 + 0.6 * vn(w * 3.1, 81u), w.y * 1.1), 82u)) * (1.0 - ss(0.05, 0.12 + 0.6 * colB * colB, fall));
  alb *= 1.0 - (0.26 * runA + 0.40 * runB) * (0.45 + 0.55 * stainK) * f.joint * STAIN;
  // the slits: thick in the wash, thin elsewhere
  float px = eps;
  float sl = slits(w + vec2(0.012 * (vn(vec2(w.x * 9.0, w.y * 16.0), 37u) - 0.5), 0.04 * vn(w * 7.0, 35u)), (0.035 + 0.42 * wash + 0.09 * ss(0.45, 0.8, vn(w * 1.6 + f.id, 42u))) * (1.0 - 0.6 * low), 41u, px, vec2(0.030, 0.11), 1.0) * f.joint * (1.0 - f.er);
  // and hairlines: long, a couple of millimetres wide, a hand to a forearm long
  float hair = slits(w + vec2(0.02 * (vn(vec2(w.x * 5.0, w.y * 9.0), 86u) - 0.5), 0.0), (0.10 + 0.30 * stainK) * (1.0 - 0.5 * low), 87u, px, vec2(0.055, 0.42), 0.32) * f.joint * (1.0 - f.er);
  sl = max(sl, 0.6 * hair);
  // the grain itself: tone as his frames have it (dark is deep)
  alb *= max(1.0 + (0.85 + 0.1 * f.er) * (1.0 - 0.35 * low) * tone, 0.12);
  alb *= 1.0 - 0.72 * sl * mix(1.0, STAIN, 0.6);
  // weathered stone: grey growth in patches, rust-pink veins (his frame of the hand on the Wall)
  alb *= 1.0 - 0.20 * f.er * ss(0.50, 0.72, fbm(w * 2.1 + 9.0, 76u, 3));
  float vein = (1.0 - ss(0.0, 0.016, abs(vn(w * 1.15 + 0.25 * vec2(vn(w * 6.0, 57u), vn(w * 6.0, 58u)), 59u) - 0.5))) * ss(0.56, 0.68, vn(w * 0.55 + 7.0, 60u)) * ss(0.5, 0.8, vn(w * 0.3, 71u));
  alb = mix(alb, toLin(vec3(150.0, 92.0, 66.0) / 255.0), 0.45 * vein * (0.3 + 0.7 * f.er));
  // hollows and joints hold dirt and little light
  alb *= 1.0 - 0.62 * f.cav;
  alb *= mix(0.50, 1.0, ss(0.0, 0.6, f.joint));

  // --- light ---
  vec3 L = uSun;
  float sunUp = ss(0.0, 0.035, L.z);            // the sun in front of the face at all
  float ndl = max(dot(n, L), 0.0);
  // what the relief throws: a march along the face toward the sun over the large relief
  float occ = 0.0;
  if (sunUp > 0.0) {
    vec2 dir = normalize(L.xy + vec2(1e-5));
    float rise = max(L.z, 0.0) / max(length(L.xy), 1e-4);
    float tt = 0.004;
    for (int i = 0; i < 8; i++) {
      tt *= 1.7;
      Face g = macro(w + dir * tt, true);
      occ = max(occ, ss(0.0, 0.004 + 0.02 * tt, g.hl - (f.hl + rise * tt)));
    }
  }
  // hollows hold less of the sky
  float ao = (0.30 + 0.70 * ss(-0.09, 0.0, f.h)) * (1.0 - 0.5 * ss(0.08, 0.5, -tone)) * (1.0 - 0.5 * sl);
  float expo = expoOf(L, sunUp);
  vec3 c = alb * lightOf(0.0, n, ndl, occ, tone, ao, L, sunUp) * expo;
  // the pointer's pool: the light warms, the small shadows deepen; in open shade a little of the pavement's bounce
  vec3 c1 = alb * lightOf(1.0, n, ndl, occ, tone, ao, L, sunUp) * expo * (1.0 + 0.25 * (1.0 - sunUp));
  poolR = lum(c1) / max(lum(c), 1e-5);
  return c;
}
`;

const PICTURE = `
// ---- the picture ---------------------------------------------------------------------------------------------------
float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

#ifdef ATLAS
// The lit stone at a window place (zcss: that place as the passage's zoom has it), from its sheet.
vec4 sheet(vec2 zcss, vec2 dev, bool exact) {
  if (exact) {
    ivec2 q = ivec2(dev + uAtOff);
    vec4 t = texelFetch(uAtlas, q, 0);
    if (uFade < 1.0) t = mix(texelFetch(uAtlasPrev, q, 0), t, uFade);
    return t;
  }
  vec2 w = vec2((zcss.x - uOriginX) / uScale, uTop - zcss.y / uScale);
  vec2 a = vec2(w.x * uAt.x + uAt.z, (uAt.y - w.y) * uAt.x + uAt.w) * uApx / vec2(textureSize(uAtlas, 0));
  vec4 t = textureLod(uAtlas, a, 0.0);
  if (uFade < 1.0) t = mix(textureLod(uAtlasPrev, a, 0.0), t, uFade);
  return t;
}
#endif

void main() {
  vec2 dev = vec2(gl_FragCoord.x - uVp.x + uOrg.x, uFlip * (uVp.y - gl_FragCoord.y) + uOrg.y);   // this pass's px in the window, y down
  vec2 css = dev / uPx;
  float H = uView.y;
  float p = uP;
  float sunUp = ss(0.0, 0.035, uSun.z);

#ifdef ATLAS
  if (uMode > 1.5) { o = texelFetch(uRest, ivec2(dev), 0); return; }
  if (p >= 0.88) {
    // the Wall's rows: every stone is out of the glare and the view stands square on the Wall. The sheet's texel,
    // as it was painted, wherever no row of photographs and no pointer is near.
    vec4 t = sheet(css, dev, uExact > 0.5);
    float ck = calmAt(css.y), pk = poolAt(css);
    vec3 c = t.rgb;
    if (ck > 0.0 || pk > 0.0) c = shown(calmDown(poolLight(unshown(c), t.a * 2.0, pk, sunUp), ck, pk));
    if (uWash > 0.0) c = mix(c, uDay, uWash) + uWash * (ign(dev) - 0.5) / 255.0;
    o = vec4(c, 1.0);
    return;
  }
#else
  if (uBake > 0.5) {
    float r;
    vec3 c = shown(stone(vec2((css.x - uOriginX) / uScale, uTop - css.y / uScale), 1.0 / (uScale * uPx), r));
    o = vec4(c + (ign(dev) - 0.5) / 255.0, clamp(r * 0.5, 0.0, 1.0));
    return;
  }
#endif

  // The eye in the dark: looking at the wall the door is in. f in window heights; metres otherwise.
  const float F = 0.8, EYE = 1.55, HALF = 0.62, TALL = 2.75, THICK = 0.7;
  float a = clamp(p / 0.60, 0.0, 1.0);
  a = pow(a, 1.6);
  float Dfar = 6.5 * pow(0.0185, a);     // to the outer face of the doorway
  float Dnear = Dfar - THICK * (1.0 - 0.6 * a); // to the inner face; behind the eye once through
  float open = ss(0.015, 0.40, p);
  open = open * (0.35 + 0.65 * open);
  float half_ = HALF * open;
  vec2 c0 = vec2(uDoorX, 0.47 * H);
  vec2 q = vec2(css.x - c0.x, c0.y - css.y) / H;   // y up, window heights

  // how much of the window the daylight fills, and the eye's exposure for it
  float adapt = ss(0.22, 0.88, p);
  // at the threshold the eye is dazzled: the dark side goes to glare all at once (the room changes its inks under it)
  float dazzle = ss(0.393, 0.401, p);

  // -- daylight: the Wall beyond the door --
  float zoom = mix(1.75, 1.0, sm(clamp(p / 0.72, 0.0, 1.0)));
  vec2 zc = vec2(uDoorX, 0.47 * H);
  vec2 zcss = zc + (css - zc) * zoom;
  vec2 w = vec2((zcss.x - uOriginX) / uScale, uTop - zcss.y / uScale);
  bool inFar = Dfar < 0.02 || (abs(q.x) < F * half_ / Dfar && q.y < F * (TALL - EYE) / Dfar && q.y > -F * EYE / Dfar);
  bool inNear = Dnear < 0.02 || (abs(q.x) < F * half_ / Dnear && q.y < F * (TALL - EYE) / Dnear);
  vec3 col = vec3(0.0);
  // distance (window heights) outside the opening, for the glare
  vec2 bc = vec2(0.0, 0.5 * (F * (TALL - EYE) / Dfar - F * EYE / Dfar));
  vec2 bh = vec2(F * half_ / Dfar, 0.5 * (F * (TALL - EYE) / Dfar + F * EYE / Dfar));
  float dOut = Dfar < 0.02 ? -1.0 : sdBox(q - bc, bh);
  vec3 glare = vec3(1.25, 1.17, 1.05);

  if (inFar) {
    float r;
#ifdef ATLAS
    vec4 t = sheet(zcss, dev, uExact > 0.5 && zoom == 1.0);
    vec3 s = unshown(t.rgb);
    r = t.a * 2.0;
#else
    vec3 s = stone(w, zoom / (uScale * uPx), r);
#endif
    float pk = poolAt(css);
    s = calmDown(poolLight(s, r, pk, sunUp), calmAt(css.y), pk);
    // block by block: each stone comes out of the glare in its own time
    Blk b = block(w);
    float late = hi(ivec2(int(b.id), 3), 81u);
    float ad = ss(0.22 + 0.16 * late, 0.70 + 0.18 * late, p);
    float ex = mix(4.4, 1.0, ad);
    float veil = 0.40 * (1.0 - ad);
    s *= ex;
    s = mix(s, glare * (0.6 + 0.4 * lum(s)), veil);
    // at the threshold the day outside is glare too: the door's edge is lost in it, and the stone comes out after
    s = mix(s, glare, dazzle * (1.0 - ss(0.405, 0.46, p)));
    col = s;
  } else {
    // -- the dark side --
    float glow = sqrt(open) / (1.0 + pow(max(dOut, 0.0) / 0.05, 1.5));
    vec3 day = vec3(1.0, 0.93, 0.82);
    float floorV = Dnear > 0.02 ? -F * EYE / Dnear : -1e6;
    if (inNear && q.y > floorV) {
      // the reveal: the thickness of the doorway, lit along its length by the day outside
      float zs = F * half_ / max(abs(q.x), 1e-5);             // side reveal's depth along this ray
      float zt = q.y > 0.0 ? F * (TALL - EYE) / q.y : 1e6;    // the lintel's underside
      bool side = zs < zt;
      float z = clamp(min(zs, zt), max(Dnear, 0.0), Dfar);
      float k = (z - Dnear) / max(Dfar - Dnear, 1e-4);
      vec2 rw = side ? vec2(z, EYE + q.y * z / F) : vec2(q.x * z / F, z);
      // dressed stone courses on the reveal
      float cj = abs(fract(rw.y / 0.46 + 0.5) - 0.5) * 0.46;
      float cv = abs(fract((rw.x + 0.3 * floor(rw.y / 0.46)) / 0.9 + 0.5) - 0.5) * 0.9;
      float jl = 1.0 - ss(0.0, 0.012 + 0.004 * z, min(cj, cv));
      float tex = 0.55 + 0.9 * fbm(rw * vec2(7.0, 9.0), 91u, 4);
      float lit = (side ? 0.11 : 0.07) * (0.10 + 0.90 * k * k * k) * sqrt(open);
      col = day * vec3(1.0, 0.9, 0.76) * lit * tex * (1.0 - 0.7 * jl);
    } else if (q.y <= floorV) {
      // the floor: paving running to the door, the day lying on it and mirrored in it
      float z = F * EYE / max(-q.y, 1e-5);
      float X = q.x * z / F;
      float dd = max(Dnear - z, 0.0);
      float Zw = z - Dfar;                                    // fixed to the floor as the eye comes on
      float fxw = abs(fract(X / 0.92 + 0.5) - 0.5) * 0.92, fzw = abs(fract((Zw + 0.31 * floor(X / 0.92)) / 1.4 + 0.5) - 0.5) * 1.4;
      float px = z / (F * H);                                 // one CSS px in metres across, at this depth
      float pz = px * z / EYE;                                // and along the floor
      float jl = max(1.0 - ss(0.004, 0.006 + 1.2 * px, fxw), 1.0 - ss(0.004, 0.006 + 1.2 * pz, fzw));
      float wear = 0.65 + 0.7 * fbm(vec2(X * 5.0, Zw * 2.2), 92u, 3);
      // the day lying on the floor: a fan widening from the opening
      float wd = half_ + dd * 0.42 + 0.02;
      float fan = (1.0 - ss(wd * 0.55, wd * 1.5 + 0.03, abs(X))) / (1.0 + dd * dd / 5.0);
      // the opening mirrored in the worn stone, a streak coming toward the eye
      float Xr = q.x * max(Dnear, 0.05) / F;
      float Yr = EYE * dd / z;
      float blur = 0.015 + 0.20 * dd / max(Dnear, 0.2) + 0.03 * wear;
      float streak = (1.0 - ss(half_ * 0.5, half_ + blur, abs(Xr))) * (1.0 - ss(TALL * 0.75, TALL * 1.25, Yr));
      float cosT = EYE / sqrt(EYE * EYE + z * z);
      float fres = 0.05 + 0.95 * pow(1.0 - cosT, 3.0);
      vec3 floorAlb = vec3(0.30, 0.25, 0.20) * wear * (1.0 - 0.55 * jl);
      // what the day throws round the floor beyond its fan: the paving's joints found faintly, a long way out
      float spill = 0.10 * sqrt(open) / (1.0 + X * X / 9.0) / (1.0 + dd * dd / 14.0);
      col = day * (floorAlb * (fan * 1.6 + spill) * sqrt(open) + streak * fres * (0.55 + 0.45 * wear) * (1.0 - 0.5 * jl) * 3.0 * ss(0.0, 0.02, open));
      // the pointer warms the floor's light too
      vec2 pd = (css - uPool.xy) / 230.0;
      col *= 1.0 + 0.8 * uPool.z * exp(-dot(pd, pd));
    } else {
      // the wall the door is in: only what the glare finds
      float X = q.x * Dnear / F, Y = EYE + q.y * Dnear / F;
      float cj = abs(fract(Y / 0.46 + 0.5) - 0.5) * 0.46;
      float cv = abs(fract((X + 0.37 * floor(Y / 0.46)) / 0.95 + 0.5) - 0.5) * 0.95;
      float px = Dnear / (F * H);
      float jl = 1.0 - ss(0.003, 0.005 + 1.2 * px, min(cj, cv));
      float tex = 0.7 + 0.6 * fbm(vec2(X, Y) * 6.0, 93u, 3);
      col = day * vec3(0.9, 0.8, 0.68) * 0.16 * glow * tex * (1.0 - 0.5 * jl);
    }
    // the dark gives way as the eye fills with day
    col *= mix(1.0, 0.35, adapt);
    col = mix(col, glare, dazzle);
  }
  // glare round the opening, in the eye
  if (dOut > -0.5) {
    float g = sqrt(open) * (1.0 - 0.8 * adapt) * (0.30 / (1.0 + pow(max(dOut, 0.0) / 0.012, 1.25)) + 0.10 / (1.0 + pow(max(dOut, 0.0) / 0.12, 2.0)));
    if (!inFar) col += vec3(1.0, 0.94, 0.84) * g * (1.0 - dazzle);
  }

  // the eye's curve, then the display's
  col = shown(col);
  // at the section's foot the stone pales into the day ground
  col = mix(col, uDay, uWash);
  col += (ign(dev) - 0.5) / 255.0;
  o = vec4(col, 1.0);
}`;

// ---- the still ground --------------------------------------------------------------------------------------------
// The Wall's stone as the ground under the Wall's and the Old City's photographs (_wall.ts, mountStone): the same
// masonry and grain, lit once, then quietened: of the drawn stone's variation about its own mean (uMean, measured on
// a sample of it) only uK is kept, laid on one pale colour (uTint), so the joints, margins and grain are there but
// faint and the colour nearly gone. Painted once, a band at a time, into images the page moves (never per frame).
const GROUND_MAIN = `
uniform float uBandTop;   // CSS px: this band's top, measured from the stone's top
uniform vec2 uFoot;       // CSS px from the stone's top: the stone gives way to the day ground between these
uniform vec3 uTint;       // sRGB: the colour the stone's own mean is shown as
uniform vec3 uMean;       // linear: the drawn stone's mean as lit (before quietening)
uniform float uK;         // how much of its variation about that mean is kept
uniform float uMeasure;   // 1: the drawn stone as lit, for measuring uMean
void main() {
  vec2 dev = vec2(gl_FragCoord.x, uVp.y - gl_FragCoord.y);   // this band's px, y down
  vec2 css = dev / uPx + vec2(uOrg.x, uBandTop);
  vec2 w = vec2((css.x - uOriginX) / uScale, uTop - css.y / uScale);
  float r;
  vec3 lc = toLin(shown(stone(w, 1.0 / (uScale * uPx), r)));
  if (uMeasure > 0.5) { o = vec4(toSrgb(lc), 1.0); return; }
  vec3 rel = lc / max(uMean, vec3(1e-4));
  vec3 c = toSrgb(toLin(uTint) * max(vec3(1.0) + uK * (rel - vec3(1.0)), vec3(0.0)));
  c = mix(c, uDay, ss(uFoot.x, uFoot.y, css.y));
  o = vec4(c + (ign(dev) - 0.5) / 255.0, 1.0);
}`;

export const STONE_FRAG = `#version 300 es
${HEAD}${MASONRY}${PICTURE}`;
export const GROUND_FRAG = `#version 300 es
#define GROUND
${HEAD}${MASONRY}${GROUND_MAIN}`;
export const COMP_FRAG = `#version 300 es
#define ATLAS
${HEAD}${PICTURE}`;

// The dust. A mote is a point: xy in clip space, its size in px, its light 0..1 (the script works out how much
// daylight the air holds where it hangs).
export const MOTE_VERT = `#version 300 es
in vec4 m;      // x, y (clip), size px, light
out float vLight;
void main() {
  gl_Position = vec4(m.xy, 0.0, 1.0);
  vLight = m.w;
  gl_PointSize = m.z;
}`;

export const MOTE_FRAG = `#version 300 es
precision highp float;
in float vLight;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  float a = (1.0 - smoothstep(0.35, 1.0, r)) * vLight;
  o = vec4(vec3(1.0, 0.95, 0.84) * a, 0.0);
}`;
