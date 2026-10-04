// GLSL for the Western Wall scene (_wall.ts; WebGL2, GLSL ES 3.00). What is drawn from what, and every source, is in
// _wall.ts's header. Three programs:
//   STONE_FRAG  the whole picture without its dust, drawn into a texture only when something it depends on changes
//               (the passage's progress, the view's place on the Wall, the sun, the pointer's pool, the calm band):
//               the dark interior with its door and floor, the daylight through the opening, the Wall's masonry lit
//               from the sun's computed direction. Alpha carries how much daylight the air holds at that pixel,
//               which the dust reads.
//   BLIT_FRAG   that texture to the screen, every frame.
//   MOTE_*      the dust (and the stand-in candle points): points whose places the script moves on its own clock.
// Metal-safe: no smoothstep with edge0 >= edge1 (ss() below is a plain ramp), no pow of a negative, no uint(float).

export const VERT = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

export const STONE_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uRes;        // canvas px
uniform float uPx;        // canvas px per CSS px
uniform vec2 uView;       // the window, CSS px
uniform float uP;         // the passage, 0 (dark) to 1 (the Wall in sun)
uniform float uTop;       // metres above the pavement at the window's top edge
uniform float uScale;     // CSS px per metre once the passage is over
uniform float uOriginX;   // CSS px: where the Wall's X = 0 stands (the title's left edge)
uniform float uDoorX;     // CSS px: the door's centre line (the middle of the photograph column)
uniform vec3 uSun;        // unit vector to the sun in the Wall's frame: x along the face to the viewer's right
                          // (south), y up, z out of the face (west). z <= 0: the sun is behind the face.
uniform vec4 uPool;       // the pointer: xy CSS px, z its strength 0..1
uniform vec2 uCalm;       // CSS y of the top and bottom of the photographs' band (top > bottom: none)
uniform float uCourses[9];// course boundaries, metres above the pavement
uniform vec2 uLong;       // the long stone under the title: its X extent, metres
out vec4 o;

float sm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
float ss(float a, float b, float x) { return sm((x - a) / (b - a)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

uint hu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float hi(ivec2 p, uint s) { return float(hu(uint(p.x) * 1973u + hu(uint(p.y) * 9277u + s * 26699u)) & 0xffffffu) / 16777216.0; }
float h1(float x, uint s) { return hi(ivec2(int(floor(x)), 7), s); }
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
// crisp pits: one per cell where the cell's number is under the density; returns depth 0..1
float pits(vec2 p, uint s, float density) {
  ivec2 I = ivec2(floor(p)); vec2 f = p - floor(p); float d = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 c = I + ivec2(i, j);
    if (hi(c, s) > density) continue;
    vec2 q = vec2(float(i), float(j)) + vec2(hi(c, s + 1u), hi(c, s + 2u)) - f;
    float r = 0.14 + 0.30 * hi(c, s + 3u);
    q.y *= 0.55 + 0.6 * hi(c, s + 4u);
    d = max(d, 1.0 - ss(0.5, 1.0, length(q) / r));
  }
  return d;
}

// ---- the masonry -------------------------------------------------------------------------------------------------
// One stone: its rectangle in metres, a number of its own.
struct Blk { vec2 lo; vec2 hi; float id; float longStone; };
const float CELL = 2.15;
float bound(float i, int r) { return (i + 0.19 + 0.62 * hi(ivec2(int(i), r), 3u)) * CELL - CELL * hi(ivec2(r, 5), 4u); }
Blk block(vec2 w) {
  int r = 0;
  for (int i = 1; i < 8; i++) if (w.y >= uCourses[i]) r = i;
  Blk b; b.longStone = 0.0;
  float off = CELL * hi(ivec2(r, 5), 4u);
  float i = floor((w.x + off) / CELL);
  float b0 = bound(i, r), x0, x1;
  if (w.x < b0) { x1 = b0; x0 = bound(i - 1.0, r); i -= 1.0; } else { x0 = b0; x1 = bound(i + 1.0, r); }
  if (r == 5) {
    // the long stone under the title; its neighbours are cut to it, and a remnant under 0.8 m joins the stone beyond
    if (w.x >= uLong.x && w.x < uLong.y) { x0 = uLong.x; x1 = uLong.y; i = 9001.0; b.longStone = 1.0; }
    else if (w.x < uLong.x) { x1 = min(x1, uLong.x); if (x1 - x0 < 0.8) { x0 = bound(i - 1.0, r); i -= 1.0; } if (x1 - x0 < 0.8) x0 = bound(i - 1.0, r); }
    else { x0 = max(x0, uLong.y); if (x1 - x0 < 0.8) { x1 = bound(i + 2.0, r); } if (x1 - x0 < 0.8) x1 = bound(i + 3.0, r); }
  }
  b.lo = vec2(x0, uCourses[r]); b.hi = vec2(x1, uCourses[r + 1]);
  b.id = i * 13.0 + float(r) * 131.0;
  return b;
}

struct Face {
  float h;      // relief in metres, out of the Wall
  float joint;  // 0 in a joint, 1 on a stone
  float boss;   // 0 on the drafted margin, 1 on the raised face
  float er;     // how eroded this stone is, 0..1
  float top;    // metres below the stone's top edge
  float id;
  float longStone;
};

// The large relief: joints, the drafted margins (5 to 20 cm wide, 1.5 cm deep), the stones that have receded.
Face macro(vec2 w) {
  Blk b = block(w);
  ivec2 bi = ivec2(int(b.id), 3);
  Face f; f.id = b.id; f.longStone = b.longStone;
  float e0 = hi(bi, 21u);
  // most stones are nearly as laid; some have weathered back (fine-grained limestone), a few deeply
  float er = ss(0.74, 0.98, e0) * (1.0 - b.longStone);
  f.er = er;
  float wob = (vn(w * 9.0, 11u) - 0.5) * 0.030 + (vn(w * 31.0, 12u) - 0.5) * 0.014 + (vn(w * 85.0, 14u) - 0.5) * 0.006;
  float dxl = w.x - b.lo.x, dxr = b.hi.x - w.x, dyb = w.y - b.lo.y, dyt = b.hi.y - w.y;
  f.top = dyt;
  float cx = min(dxl, dxr), cy = min(dyb, dyt);
  float d = min(cx, cy) + wob * (0.45 + 0.9 * er);
  // spalled corners
  d -= exp(-max(cx, cy) / 0.06) * 0.05 * hi(ivec2(int(b.id), int(step(dxl, dxr)) + 2 * int(step(dyb, dyt))), 23u) * (0.4 + er);
  // a joint is tight here and open there, where an arris has broken away
  float g = vn(w * 2.6, 24u);
  float gap = 0.0015 + 0.024 * g * g * g + 0.008 * er;
  float arris = 0.006 + 0.045 * er + 0.030 * vn(w * 5.0, 13u) * vn(w * 1.7, 16u);
  float j = ss(gap, gap + arris, d);
  f.joint = j;
  float h = -0.085 * (1.0 - j) * (1.0 - j);
  // the margin: each side its own width; its step worn, in places gone
  float wob2 = wob * 1.3 + (vn(w * 15.0, 15u) - 0.5) * 0.034 * (0.6 + er);
  float t = 0.006 + 0.022 * vn(w * 4.0, 17u) + 0.03 * er;
  float mL = 0.05 + 0.15 * hi(bi, 25u), mR = 0.05 + 0.15 * hi(bi, 26u), mB = 0.05 + 0.15 * hi(bi, 27u), mT = 0.05 + 0.15 * hi(bi, 28u);
  float boss = ss(mL - t, mL + t, dxl + wob2) * ss(mR - t, mR + t, dxr + wob2) * ss(mB - t, mB + t, dyb + wob2) * ss(mT - t, mT + t, dyt + wob2);
  f.boss = boss;
  h += 0.015 * boss * (0.30 + 0.70 * ss(0.25, 0.7, vn(w * 1.4 + b.id * 0.7, 18u))) * (1.0 - 0.85 * er);
  // a face is never a plane: a slow swell of a few millimetres
  h += (fbm(w * 2.3 + b.id, 31u, 3) - 0.5) * 0.014 * j;
  if (er > 0.01) {
    // receded stone: hollows, drawn out a little downward by the rain
    float n = fbm(vec2(w.x * 4.6, w.y * 2.3) + b.id * 0.37, 33u, 4);
    h -= er * j * (0.012 + 0.085 * ss(0.42, 0.72, n) + 0.035 * n);
  }
  f.h = h;
  return f;
}

// Short slits running down a face (his frames: the dark vertical fissures under a stone's top edge and scattered
// below it). One per cell at most; returns 0..1 inside a slit.
float slits(vec2 w, float density, uint s) {
  vec2 g = vec2(w.x / 0.034, w.y / 0.16);
  ivec2 I = ivec2(floor(g)); vec2 f = g - floor(g); float d = 0.0;
  for (int j = -1; j <= 1; j++) {
    ivec2 c = I + ivec2(0, j);
    if (hi(c, s) > density) continue;
    float x0 = 0.2 + 0.6 * hi(c, s + 1u);
    float y0 = hi(c, s + 2u), len = 0.25 + 0.9 * hi(c, s + 3u);
    float yy = f.y - float(j) - y0;                      // cells; the slit runs down from y0
    float along = ss(0.0, 0.08, -yy) * ss(len, len - 0.25, -yy);
    float wide = (0.035 + 0.06 * hi(c, s + 4u)) * (0.5 + 0.5 * ss(len, 0.0, -yy));
    float lean = 0.12 * (hi(c, s + 5u) - 0.5) * yy;
    d = max(d, (1.0 - ss(wide * 0.5, wide, abs(f.x - x0 - lean))) * along);
  }
  return d;
}

// The small relief on a stone's face: the dressing, slits, a few holes, cracks.
float micro(vec2 w, Face f, out float crack) {
  float m = 0.0;
  // the long stone under the title is one of the well-kept ones: coarse-grained, almost as it was laid
  float kept = 1.0 - f.longStone;
  float rough = (0.40 + 0.45 * f.boss + 0.8 * f.er) * (0.62 + 0.38 * kept);
  vec2 wr = mat2(0.8, -0.6, 0.6, 0.8) * w + 0.012 * vec2(vn(w * 23.0, 38u), vn(w * 23.0, 39u));
  // the pick-dressed face: a few millimetres of rough, and the point's own small dimples, which is what raking
  // light finds
  m += (fbm(wr * 19.0 + f.id * 0.3, 46u, 2) - 0.5) * 0.0085 * rough;
  m -= 0.0026 * pits(wr * 58.0, 40u, 0.55) * rough * (0.15 + 0.85 * kept);
  m -= 0.0020 * pits(mat2(0.6, 0.8, -0.8, 0.6) * wr * 96.0, 48u, 0.5) * rough * (0.15 + 0.85 * kept);
  // slits down the face, thick under the top edge of some stones, thin elsewhere
  float topK = (1.0 - ss(0.05, 0.75, f.top)) * ss(0.25, 0.75, hi(ivec2(int(f.id), 3), 70u));
  float sl = slits(w + vec2(0.016 * (vn(vec2(w.x * 9.0, w.y * 16.0), 37u) - 0.5) + 0.006 * (vn(w * 55.0, 36u) - 0.5), 0.05 * vn(w * 7.0, 35u)), 0.04 + 0.34 * topK + 0.08 * ss(0.5, 0.8, vn(w * 1.6 + f.id, 42u)), 41u);
  m -= 0.007 * sl * (0.15 + 0.85 * kept);
  // holes: few, in clusters, each its own shape (more where the stone has weathered back)
  float cluster = ss(0.55, 0.80, vn(w * 3.6 + f.id * 0.2, 43u));
  float dens = (0.015 + 0.10 * cluster + 0.30 * f.er) * (0.3 + 0.7 * kept);
  m -= 0.0045 * pits(wr * 52.0, 44u, dens) * (0.5 + f.boss + f.er);
  m -= 0.0070 * pits(mat2(0.6, 0.8, -0.8, 0.6) * wr * 23.0, 45u, dens * 0.6) * (0.5 + f.boss + f.er);
  // a few larger hollows
  float hol = fbm(wr * 13.0 + 3.0, 49u, 3);
  m -= 0.008 * ss(0.70 - 0.10 * f.er, 0.80, hol) * rough * kept;
  // cracks: a contour of a slow noise is a wandering line; a second noise keeps only stretches of it
  vec2 cw = w * 1.15 + 0.25 * vec2(vn(w * 6.0, 57u), vn(w * 6.0, 58u)) + 0.02 * vec2(vn(w * 40.0, 52u), vn(w * 40.0, 53u));
  float c = abs(vn(cw, 59u) - 0.5);
  float keep = ss(0.58, 0.70, vn(w * 0.55 + 7.0, 60u));
  crack = (1.0 - ss(0.0, 0.0022, c)) * keep * kept;
  m -= 0.010 * crack;
  return m * f.joint;
}

float heightAt(vec2 w) { Face f = macro(w); float c; return f.h + micro(w, f, c); }

// The stone as lit: linear colour. eps is one pixel in metres.
vec3 stone(vec2 w, float eps, vec2 css, out float calmK) {
  Face f = macro(w);
  float crack;
  float h0 = f.h + micro(w, f, crack);
  float e = max(eps, 0.0025);
  float hx = heightAt(w + vec2(e, 0.0)), hy = heightAt(w + vec2(0.0, e));
  vec3 n = normalize(vec3(-(hx - h0) / e, -(hy - h0) / e, 1.0));

  // --- colour, from Jack's photographs of the Wall (medians of the stone in his frames; _wall.ts) ---
  ivec2 bi = ivec2(int(f.id), 3);
  vec3 pale = toLin(vec3(184.0, 170.0, 150.0) / 255.0), tan_ = toLin(vec3(162.0, 139.0, 112.0) / 255.0);
  vec3 grey = toLin(vec3(152.0, 148.0, 143.0) / 255.0), fresh = toLin(vec3(200.0, 189.0, 168.0) / 255.0);
  vec3 touched = toLin(vec3(124.0, 100.0, 78.0) / 255.0);
  vec3 alb = mix(pale, tan_, 0.15 + 0.5 * hi(bi, 61u));
  alb = mix(alb, grey, 0.40 * ss(0.4, 1.0, hi(bi, 62u)));
  alb = mix(alb, fresh, 0.70 * f.er);
  alb *= 0.94 + 0.12 * hi(bi, 63u);
  // the Wall's own weather runs across its stones: broad warm and grey patches that no joint stops
  float broad = fbm(w * 0.42 + 11.0, 74u, 4);
  alb = mix(alb, pale * 1.04, 0.5 * f.longStone);
  alb *= 0.84 + 0.32 * mix(broad, 0.62, 0.75 * f.longStone);
  alb = mix(alb, alb * vec3(1.07, 0.98, 0.86), ss(0.42, 0.68, fbm(w * 0.7 + 31.0, 75u, 3)));
  alb = mix(alb, vec3(lum(alb)) * vec3(0.98, 1.0, 1.03), 0.45 * ss(0.50, 0.75, fbm(w * 0.9 + 57.0, 76u, 3)));
  // low down, where the stone is touched, it is darker and browner; paler above
  float low = ss(3.1, 0.7, w.y + 0.5 * (vn(w * 0.8, 64u) - 0.5));
  alb = mix(alb, touched * (0.9 + 0.2 * hi(bi, 65u)) * (0.8 + 0.4 * broad), 0.78 * low);
  // mottling at three sizes, and the run of water down the face
  alb *= 0.90 + 0.20 * fbm(w * 3.1 + f.id, 66u, 3);
  alb *= 0.93 + 0.14 * fbm(w * 12.0, 77u, 3);
  alb *= 0.93 + 0.14 * vn(vec2(w.x * 15.0, w.y * 0.8), 67u);
  // hollows hold dirt
  alb *= 1.0 - 0.16 * ss(0.001, 0.008, f.h - h0) - 0.22 * f.er * ss(0.0, 0.05, 0.015 - f.h);
  // dark growth under the top edge of a stone and down from it (his frames: the specks along the upper margins)
  float speck = ss(0.52, 0.76, vn(vec2(w.x * 46.0, w.y * 5.0), 68u)) * ss(0.30, 0.6, vn(w * 2.2 + 3.0, 69u));
  float under = (1.0 - ss(0.0, 0.75, f.top)) * ss(0.25, 0.75, hi(bi, 70u));
  alb *= 1.0 - 0.50 * speck * under * f.joint * (1.0 - f.longStone);
  // and a grey wash where the rain runs from a joint
  alb *= 1.0 - 0.22 * under * ss(0.35, 0.7, vn(vec2(w.x * 9.0, w.y * 1.2) + 5.0, 79u)) * (1.0 - f.longStone);
  // rust-pink veins along some cracks (his frame of the hand on the Wall)
  float vein = (1.0 - ss(0.0, 0.02, abs(vn(w * 1.15 + 0.25 * vec2(vn(w * 6.0, 57u), vn(w * 6.0, 58u)), 59u) - 0.5))) * ss(0.56, 0.68, vn(w * 0.55 + 7.0, 60u)) * ss(0.5, 0.8, vn(w * 0.3, 71u));
  alb = mix(alb, toLin(vec3(150.0, 92.0, 66.0) / 255.0), 0.5 * vein);
  alb *= 1.0 - 0.6 * crack;
  // dark mineral specks and the grain
  alb *= 1.0 - 0.22 * ss(0.80, 0.90, vn(mat2(0.8, -0.6, 0.6, 0.8) * w * 97.0, 78u)) * (1.0 - 0.7 * f.longStone);
  alb *= 0.95 + 0.10 * hi(ivec2(gl_FragCoord.xy), 72u);
  // the joint itself: dark, packed
  alb *= mix(0.40, 1.0, ss(0.0, 0.6, f.joint));

  // --- the pointer's pool: the light warms, the small shadows deepen ---
  vec2 pd = (css - uPool.xy) / 250.0;
  float pool = uPool.z * exp(-dot(pd, pd));

  // --- light ---
  vec3 L = uSun;
  float sunUp = ss(0.0, 0.035, L.z);            // the sun in front of the face at all
  float ndl = max(dot(n, L), 0.0);
  // what the relief throws: a march along the face toward the sun over the large relief
  float shadow = 1.0;
  if (sunUp > 0.0) {
    vec2 dir = normalize(L.xy + vec2(1e-5));
    float rise = max(L.z, 0.0) / max(length(L.xy), 1e-4);
    float occ = 0.0;
    float tt = 0.004;
    for (int i = 0; i < 9; i++) {
      tt *= 1.62;
      Face g = macro(w + dir * tt);
      occ = max(occ, ss(0.0, 0.004 + 0.02 * tt, g.h - (h0 + rise * tt)));
    }
    shadow = 1.0 - occ;
  }
  // hollows hold less of the sky
  float ao = (0.30 + 0.70 * ss(-0.075, 0.0, f.h)) * (0.70 + 0.30 * ss(-0.006, 0.002, h0 - f.h));
  vec3 sunC = vec3(1.0, 0.93, 0.82) * 3.3;
  vec3 skyC = vec3(0.60, 0.73, 1.0) * 0.45;
  vec3 bounceC = vec3(1.0, 0.85, 0.66) * 0.27;
  sunC = mix(sunC, vec3(1.0, 0.84, 0.60) * 4.3, pool);
  float deep = 1.0 - 0.68 * pool;
  vec3 amb = (skyC * clamp(0.5 + mix(0.5, 1.5, 1.0 - sunUp) * n.y, 0.0, 1.6) + bounceC * clamp(0.5 - 0.5 * n.y - 0.35 * n.x * (1.0 - sunUp), 0.0, 1.4)) * ao * deep;
  vec3 light = (sunC * ndl * shadow * sunUp + amb) * (1.0 + 0.12 * pool);
  // with no sun on the face the eye opens up: open shade, the sky's light and the pavement's, softer
  float flat_ = 3.3 * max(L.z, 0.0) * sunUp + 0.36;
  float expo = mix(1.0, 1.0 / flat_, 0.55);
  vec3 c = alb * light * expo;
  // in open shade the pool still warms: a little of the pavement's bounce
  c *= 1.0 + 0.25 * pool * (1.0 - sunUp);

  // --- behind the photographs the ground calms: the same stone, lower in contrast and darker, toward the colour
  //     of the shaded stone in his frames, so the photographs lead and the rail's light ink reads ---
  float feather = 0.30 * uView.y;
  calmK = uCalm.x < uCalm.y ? ss(uCalm.x - feather, uCalm.x - 0.02 * uView.y, css.y) * (1.0 - ss(uCalm.y + 0.02 * uView.y, uCalm.y + feather, css.y)) : 0.0;
  if (calmK > 0.0) {
    vec3 shade = toLin(vec3(90.0, 80.0, 69.0) / 255.0);
    float l = lum(c);
    vec3 calm = shade * 0.84 * (0.58 + 0.42 * clamp(l / 0.30, 0.0, 1.22)) * mix(vec3(1.0), c / max(l, 1e-4) / (shade / lum(shade)), 0.35);
    // the pool lifts the stone's own light back a little, so the pointer answers here too
    calm = mix(calm, c * 0.55, 0.5 * pool);
    c = mix(c, calm, calmK);
  }
  return c;
}

// ---- the picture ---------------------------------------------------------------------------------------------------
float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

void main() {
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uPx;   // y down, CSS px
  float H = uView.y;
  float p = uP;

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
  float through = ss(0.30, 0.60, p);
  float adapt = ss(0.22, 0.88, p);

  // -- daylight: the Wall beyond the door --
  float zoom = mix(1.75, 1.0, sm(clamp(p / 0.72, 0.0, 1.0)));
  vec2 zc = vec2(uDoorX, 0.47 * H);
  vec2 zcss = zc + (css - zc) * zoom;
  vec2 w = vec2((zcss.x - uOriginX) / uScale, uTop - zcss.y / uScale);
  bool inFar = Dfar < 0.02 || (abs(q.x) < F * half_ / Dfar && q.y < F * (TALL - EYE) / Dfar && q.y > -F * EYE / Dfar);
  bool inNear = Dnear < 0.02 || (abs(q.x) < F * half_ / Dnear && q.y < F * (TALL - EYE) / Dnear);
  vec3 col = vec3(0.0);
  float air = 0.0;       // daylight in the air at this pixel, for the dust
  float calmK = 0.0;
  // distance (window heights) outside the opening, for the glare
  vec2 bc = vec2(0.0, 0.5 * (F * (TALL - EYE) / Dfar - F * EYE / Dfar));
  vec2 bh = vec2(F * half_ / Dfar, 0.5 * (F * (TALL - EYE) / Dfar + F * EYE / Dfar));
  float dOut = Dfar < 0.02 ? -1.0 : sdBox(q - bc, bh);

  if (inFar) {
    float ck;
    vec3 s = stone(w, zoom / uScale, css, ck);
    calmK = ck;
    // block by block: each stone comes out of the glare in its own time
    Blk b = block(w);
    float late = hi(ivec2(int(b.id), 3), 81u);
    float ad = ss(0.22 + 0.16 * late, 0.70 + 0.18 * late, p);
    float ex = mix(4.4, 1.0, ad);
    float veil = 0.40 * (1.0 - ad);
    s *= ex;
    s = mix(s, vec3(1.25, 1.17, 1.05) * (0.6 + 0.4 * lum(s)), veil);
    col = s;
    air = 0.35 + 0.65 * ss(0.0, 0.035, uSun.z);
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
      float lit = (side ? 0.42 : 0.16) * (0.10 + 0.90 * k * k) * sqrt(open);
      col = day * vec3(1.0, 0.9, 0.76) * lit * tex * (1.0 - 0.7 * jl);
      air = 0.6 * k * open;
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
      col = day * (floorAlb * fan * 1.6 * sqrt(open) + streak * fres * (0.55 + 0.45 * wear) * (1.0 - 0.5 * jl) * 3.0 * ss(0.0, 0.02, open));
      // the pointer warms the floor's light too
      vec2 pd = (css - uPool.xy) / 230.0;
      col *= 1.0 + 0.8 * uPool.z * exp(-dot(pd, pd));
      air = 0.9 * fan * open;
    } else {
      // the wall the door is in: only what the glare finds
      float X = q.x * Dnear / F, Y = EYE + q.y * Dnear / F;
      float cj = abs(fract(Y / 0.46 + 0.5) - 0.5) * 0.46;
      float cv = abs(fract((X + 0.37 * floor(Y / 0.46)) / 0.95 + 0.5) - 0.5) * 0.95;
      float px = Dnear / (F * H);
      float jl = 1.0 - ss(0.003, 0.005 + 1.2 * px, min(cj, cv));
      float tex = 0.7 + 0.6 * fbm(vec2(X, Y) * 6.0, 93u, 3);
      col = day * vec3(0.9, 0.8, 0.68) * 0.16 * glow * tex * (1.0 - 0.5 * jl);
      air = 0.25 * glow;
    }
    // the dark gives way as the eye fills with day
    col *= mix(1.0, 0.35, adapt);
  }
  // glare round the opening, in the eye
  if (dOut > -0.5) {
    float g = sqrt(open) * (1.0 - 0.8 * adapt) * (0.30 / (1.0 + pow(max(dOut, 0.0) / 0.012, 1.25)) + 0.10 / (1.0 + pow(max(dOut, 0.0) / 0.12, 2.0)));
    if (!inFar) col += vec3(1.0, 0.94, 0.84) * g;
  }

  // the eye's curve, then the display's
  col = 1.0 - exp(-col * 1.45);
  col = toSrgb(col / (1.0 - exp(-1.45)) * 0.92);
  col += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(col, clamp(air * (1.0 - 0.6 * calmK), 0.0, 1.0));
}`;

export const BLIT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
out vec4 o;
void main() { o = vec4(texture(uTex, gl_FragCoord.xy / uRes).rgb, 1.0); }`;

// The dust and the stand-in candle points. A mote is a point: xy in clip space, its size in px, its light 0..1.
// kind 0: dust, which takes its light from the daylight in the air behind it (the stone texture's alpha);
// kind 1: a warm point of candlelight (the stand-in for the candle field another module draws).
export const MOTE_VERT = `#version 300 es
in vec4 m;      // x, y (clip), size px, light
in float kind;
uniform sampler2D uTex;
uniform float uCandle;   // how much of the candle stand-in shows
out float vLight;
out float vKind;
void main() {
  gl_Position = vec4(m.xy, 0.0, 1.0);
  float air = textureLod(uTex, m.xy * 0.5 + 0.5, 0.0).a;
  vLight = kind < 0.5 ? m.w * air : m.w * uCandle;
  vKind = kind;
  gl_PointSize = m.z;
}`;

export const MOTE_FRAG = `#version 300 es
precision highp float;
in float vLight;
in float vKind;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (vKind < 0.5) {
    float a = (1.0 - smoothstep(0.35, 1.0, r)) * vLight;
    o = vec4(vec3(1.0, 0.95, 0.84) * a, 0.0);
  } else {
    // a flame seen far off: a hot core and a short warm fall-off
    float a = (exp(-r * r * 26.0) + 0.22 * exp(-r * r * 3.2)) * vLight;
    o = vec4(vec3(1.0, 0.62, 0.24) * a + vec3(1.0, 0.9, 0.7) * exp(-r * r * 90.0) * vLight, 0.0);
  }
}`;
