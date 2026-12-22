// Shaders for Florence's ground (_florence-view.ts). Programs on one canvas:
//
//   SKY     the February afternoon at infinity: deep blue paling to the horizon, the far hills in haze, thin cirrus low
//           in the sky drifting on its own clock.
//   FAR     the cathedral from the bell tower (_florence-mesh.ts): every material drawn per pixel from the surface's
//           own coordinates in metres (terracotta in courses, marble in blocks with its joints and its weather, the
//           drum's panelling and inlay, glass, gilt), lit by that minute's sun with the shadow map's cast shadows, the
//           sky's light in the shade, haze by distance.
//   DEPTH   the same triangles from the sun, once, for the shadow map.
//   FOLK    the visitors on the lantern's gallery, a small upright card each, drawn as a figure.
//   CLAD    the south flank's cladding at wall scale, page-anchored, the room's own camera (_elevator.ts): its three
//           marbles, in the sun at the head and in the piazza's shade toward the foot; at the foot a dado of the
//           white, a base course and the plinth of the green, the light falling down them.
//   GAL     the gallery that crowns the aisle wall (_florence-gallery.ts), as triangles through the room's camera,
//           with its own shadow map from the same sun.
//
// October 7, 2026, second round: the canvas is drawn at the screen's own pixels (2 to a CSS px on Jack's screen), so
// a frame's work per pixel is lookups, light and haze. What was computed per pixel as noise (cloud, veining, grain,
// each tile's own numbers) is read from textures made once (_florence-bake.ts); what is a line (a joint, a course's
// shadow, a panel's border) is still computed, so it is as sharp as the pixels at any scale.
//
// Colours are worked in linear light and go out through one curve (tone()).

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

/** Noise computed in the shader: used where textures are made (_florence-bake.ts); a frame uses hash12 for its dither only. */
export const NOISE_GLSL = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s / 0.9375; }
`;

/** What a frame reads in place of noise: four fields of cloud at a place (as fbm(p) was), and a tile's or a block's own four numbers. */
const LOOKUP = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uHash;
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec4 nz(vec2 p) { return texture(uNoise, p * 0.0625); }
vec4 rnd(vec2 id) { return texelFetch(uHash, ivec2(mod(id, 256.0)), 0); }
// (the same, but averaged by the GPU where the tiles are smaller than the pixels: t is the tile coordinate, unbroken)
vec4 rndf(vec2 id, vec2 gx, vec2 gy) { return textureGrad(uHash, (mod(id, 256.0) + 0.5) / 256.0, gx / 256.0, gy / 256.0); }
`;

const TONE = /* glsl */ `
vec3 tone(vec3 c) {
  c *= 0.42;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
const vec3 SUN_C = vec3(2.75, 2.02, 1.34);
const vec3 SKY_C = vec3(0.15, 0.22, 0.38);
const vec3 BOUNCE_C = vec3(0.46, 0.31, 0.19);
const vec3 HAZE_C = vec3(0.10, 0.20, 0.34);
`;

// --- the sky ------------------------------------------------------------------------------------------------------------
// The blue is computed (a few mixes); the hills and the plain are a strip made once for the window, the cirrus's cover a
// long strip the frame slides along on its own clock (_florence-bake.ts): two lookups.
export const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes;
uniform float uPx;
uniform float uTop;     // the canvas's top in the window, CSS px
uniform float uHoriz;   // the row of the eye's level in the window, CSS px
uniform float uF;       // the far lens, CSS px
uniform float uCx;      // the dome's axis in the window, CSS px
uniform float uTime;
uniform sampler2D uCirrus;
uniform sampler2D uHills;
uniform vec4 uHillsBox;  // the hills' strip: the tangent at its left edge, 1 / its span across, the tangent at its foot, 1 / its span up
uniform float uHillsTop;
uniform float uCirrusPeriod;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 s8(float r, float g, float b) { return vec3(r, g, b) / 255.0; }
vec3 skyAt(float te) {
  // (frame -004's sky, top to horizon: a deep blue that goes toward teal, then pales and warms a little in the haze)
  if (te > 0.4) return mix(s8(1.0, 60.0, 117.0), s8(0.0, 47.0, 105.0), smoothstep(0.4, 0.62, te));
  if (te > 0.22) return mix(s8(8.0, 72.0, 123.0), s8(1.0, 60.0, 117.0), (te - 0.22) / 0.18);
  if (te > 0.11) return mix(s8(28.0, 87.0, 130.0), s8(8.0, 72.0, 123.0), (te - 0.11) / 0.11);
  if (te > 0.05) return mix(s8(56.0, 101.0, 133.0), s8(28.0, 87.0, 130.0), (te - 0.05) / 0.06);
  return mix(s8(84.0, 115.0, 136.0), s8(56.0, 101.0, 133.0), clamp(te / 0.05, 0.0, 1.0));
}
void main() {
  float X = gl_FragCoord.x / uPx;
  float Y = (uRes.y - gl_FragCoord.y) / uPx + uTop;
  float te = (uHoriz - Y) / uF;
  float ta = (X - uCx) / uF;
  vec3 c = skyAt(te);
  // thin cirrus low in the sky, lit warm by the low sun: fibres combed along the wind, in loose skeins
  if (te > 0.04 && te < 0.3) {
    float a = 0.46 * texture(uCirrus, vec2((ta * 3.4 + uTime * 0.004) / uCirrusPeriod, (te - 0.04) / 0.26)).r;
    c = mix(c, mix(s8(214.0, 200.0, 192.0), s8(230.0, 228.0, 226.0), smoothstep(0.04, 0.16, te)), a);
  }
  // the far hills, four ranges in the haze, and the plain under them
  if (te < uHillsTop) {
    vec4 h = texture(uHills, vec2((ta - uHillsBox.x) * uHillsBox.y, (te - uHillsBox.z) * uHillsBox.w));
    c = c * (1.0 - h.a) + h.rgb;
  }
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 1.6 / 255.0;
  o = vec4(c, 1.0);
}`;

// --- the cathedral -------------------------------------------------------------------------------------------------------
export const FAR_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec2 aMat;
uniform mat4 uProj;
out vec3 vPos;
out vec3 vNrm;
out vec2 vUv;
flat out float vMat;
flat out float vAux;
void main() {
  vPos = aPos; vNrm = aNrm; vUv = aUv; vMat = aMat.x; vAux = aMat.y;
  gl_Position = uProj * vec4(aPos, 1.0);
}`;

/** What of a surface is there at all (0: an opening, 1: solid): the rail's bars, the way through a buttress, a round window. */
const COVER = /* glsl */ `
float cover(float mat, vec2 uv, float aux, float fw) {
  if (mat == 7.0) {
    float bar = abs(fract(uv.x / 0.27) - 0.5) * 0.27;
    float rails = min(min(abs(uv.y - 0.06), abs(uv.y - 0.58)), abs(uv.y - 1.1));
    float post = abs(fract(uv.x / 2.965) - 0.5) * 2.965;
    float d = min(min(bar - 0.016, rails - 0.03), post - 0.045);
    return clamp(0.5 - d / max(fw, 1e-4), 0.0, 1.0);
  }
  if (mat == 9.0) {
    // the round-headed way through a buttress
    float d0 = 4.4, d1 = 5.3, cx = 0.5 * (d0 + d1), r = 0.5 * (d1 - d0);
    float d = uv.y < 2.3 ? abs(uv.x - cx) - r : length(uv - vec2(cx, 2.3)) - r;
    if (uv.y < 0.0) d = 1.0;
    return clamp(0.5 + d / max(fw, 1e-4), 0.0, 1.0);
  }
  if (mat == 2.0) {
    float d = length(uv - vec2(10.4857, 47.05)) - 2.95;
    return clamp(0.5 + d / max(fw, 1e-4), 0.0, 1.0);
  }
  if (mat == 12.0) {
    // the south clerestory's round windows (_florence-mesh.ts CLERESTORY)
    float bay = uv.x < 21.75 ? 12.1 : uv.x < 41.3 ? 31.4 : uv.x < 61.05 ? 51.2 : 70.9;
    float d = length(uv - vec2(bay, 35.1)) - 2.7;
    return clamp(0.5 + d / max(fw, 1e-4), 0.0, 1.0);
  }
  return 1.0;
}`;

export const DEPTH_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
flat in float vMat;
flat in float vAux;
out vec4 o;
${COVER}
void main() {
  if (cover(vMat, vUv, vAux, 0.001) < 0.5) discard;
  o = vec4(1.0);
}`;

export const FAR_FS = /* glsl */ `#version 300 es
#define CUTOUT 1
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos;
in vec3 vNrm;
in vec2 vUv;
flat in float vMat;
flat in float vAux;
out vec4 o;
${LOOKUP}
${TONE}
${COVER}
uniform vec3 uSun;
uniform vec3 uEye;
uniform mat4 uLight;
uniform mat4 uLightDome;
uniform sampler2DShadow uShadow;
uniform sampler2DShadow uShadowDome;
uniform vec2 uShadowPx;     // a texel of the cathedral's shadow map, and of the dome's
uniform sampler2D uTile;
uniform vec2 uNaveSun;      // the sun's ray from the south clerestory's face: metres west along the wall, and metres up, for each metre out from it
// How fine the weather lies (marble()'s patches are metres across for a view from 100 m: the south clerestory's
// head is seen from 20 to 40, and has them three times finer).
float gW = 1.0;

const vec3 WHITE = vec3(0.66, 0.60, 0.50);
const vec3 GREEN = vec3(0.022, 0.036, 0.030);
const vec3 PINK = vec3(0.46, 0.22, 0.16);
const vec3 STAIN = vec3(0.26, 0.24, 0.21);
const vec3 SOOT = vec3(0.06, 0.055, 0.05);
const vec3 OCHRE = vec3(0.50, 0.37, 0.215);
// terracotta, after frame -003 (the tribune's tiles in that afternoon's sun): the clay's orange, its paler and its
// deeper firings, the brown-black the weather leaves on it, the two lichens
const vec3 CLAY = vec3(0.235, 0.080, 0.014);
const vec3 CLAY_PALE = vec3(0.35, 0.140, 0.034);
const vec3 CLAY_DEEP = vec3(0.165, 0.056, 0.011);
const vec3 PATINA = vec3(0.040, 0.016, 0.004);
const vec3 LICHEN_G = vec3(0.105, 0.098, 0.058);
const vec3 LICHEN_O = vec3(0.27, 0.185, 0.06);

struct Surf { vec3 alb; vec2 bump; float spec; float occ; };

// White marble in blocks bw by bh (running bond): its joints, each block its own tone. Then the weather, in the order
// it comes: an ochre skin where the rain does not wash, grey crust in patches that have an edge, black where the
// crust is thickest, dirt lodged along the joints.
vec3 marble(vec2 uv, vec2 size, float seed, float weather, float fw, out float joint) {
  float row = floor(uv.y / size.y);
  float ux = uv.x + 0.5 * size.x * mod(row, 2.0);
  vec2 id = vec2(floor(ux / size.x), row) + seed * 13.0;
  vec2 f = vec2(fract(ux / size.x), fract(uv.y / size.y));
  float e = min(min(f.x, 1.0 - f.x) * size.x, min(f.y, 1.0 - f.y) * size.y);
  float near = 1.0 - smoothstep(0.06, 0.22, fw);
  joint = (1.0 - smoothstep(0.007, 0.009 + fw, e)) * near;
  vec4 r = rnd(id);
  vec3 c = WHITE * (0.90 + 0.16 * r.x);
  c = mix(c, OCHRE, 0.3 * step(0.86, r.y) * weather);
  vec2 wv = uv * gW;
  vec4 n1 = nz(wv * vec2(1.25, 0.11) + seed * 1.7 + 3.1);
  vec4 n2 = nz(wv * 0.42 + seed * 9.0);
  vec4 n3 = nz(wv * 3.3 + seed * 5.0);
  float st = ((n1.r - 0.44) * 3.4 + (n2.g - 0.46) * 2.0 + 0.12) * weather;
  c = mix(c, mix(OCHRE, STAIN, 0.65), 0.5 * smoothstep(0.0, 0.6, st));
  vec4 n4 = nz(wv * 13.0 + seed * 3.0);
  float crust = smoothstep(0.40, 0.45, st + 0.4 * (n3.b - 0.5) + 0.25 * (n4.r - 0.5) + 0.2 * (r.z - 0.5));
  c = mix(c, STAIN * (0.72 + 0.5 * n3.a), crust * 0.9);
  c = mix(c, SOOT, smoothstep(0.80, 0.86, st + 0.35 * (n3.g - 0.5) + 0.25 * (n4.g - 0.5)) * 0.8);
  c *= 1.0 - 0.2 * weather * (1.0 - smoothstep(0.0, 0.06, e)) * near;
  return c * (1.0 - 0.6 * joint);
}
float boxd(vec2 p, vec2 a, vec2 b) { vec2 c = 0.5 * (a + b), h = 0.5 * (b - a); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
// a panel of white marble framed in green, a line of red inside it
vec3 panel(vec3 under, vec2 p, vec2 a, vec2 b, float fw) {
  float d = boxd(p, a, b);
  float w = min(0.3, (b.x - a.x) * 0.16);
  float in0 = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d);
  float in1 = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d + w);
  vec3 green = GREEN * (0.9 + 0.5 * nz(p * 3.0).a);
  // (seen close, on the south clerestory: the green's own mottle and its pale threads)
  if (gW > 1.5) green = mix(green * (0.7 + 0.8 * nz(p * 23.0).g), vec3(0.085, 0.11, 0.095), 0.7 * smoothstep(0.6, 0.68, nz(p * vec2(7.0, 5.0)).b));
  vec3 c = mix(under, green, in0);
  // the white field: slabs of its own, jointed
  float j;
  vec3 field = marble(p + 7.0, vec2(0.95, 0.62), 31.0, gW > 1.5 ? 0.22 : 0.35, fw, j) * 1.04;
  // (and the field standing a finger back in its frame: the shade that lies along its edge)
  if (gW > 1.5) field *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.035, -(d + w)));
  c = mix(c, field, in1);
  float pl = 1.0 - smoothstep(0.03, 0.03 + fw, abs(d + 2.1 * w));
  c = mix(c, PINK, pl * step(1.2, b.x - a.x) * 0.9 * (1.0 - smoothstep(0.04, 0.14, fw)));
  return c;
}
// the cladding of the body, seen far off: stiles and green-framed panels in tiers, a green and a red course between them
vec3 clad(vec2 uv, float fw, float seed) {
  float j;
  vec3 c = marble(uv, vec2(1.3, 0.7), seed, gW > 1.5 ? 0.28 : 0.45, fw, j);
  float TH = 4.7;
  float ty = mod(uv.y - 1.2, TH);
  float mx = mod(uv.x, 2.35);
  c = panel(c, vec2(mx, ty), vec2(0.38, 0.75), vec2(1.97, TH - 0.35), fw);
  float band = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, abs(ty - 0.2) - 0.12);
  c = mix(c, GREEN, band);
  float band2 = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, abs(ty - 0.5) - 0.07);
  c = mix(c, PINK, band2 * 0.85);
  return c;
}

// Terracotta: flat tiles TW wide in level courses CH high, their columns straight up the face (as frames -003 and
// -006 have them), each course's foot standing over the head of the one below. A tile differs little from its
// neighbour; the colour changes with the weather, which lies in patches metres across, gathers high on the dome and
// beside the ribs, runs down from every opening, and blackens each tile's face in its own blotches (the tile
// texture). Lichen on what looks north.
void tiles(inout Surf s, vec2 uv, float aux, float fw, float north) {
  // (37 cm wide: Corazzi, cited in _duomo.ts; the course that shows is taken as square to it, as -003 has it)
  const float TW = 0.37, CH = 0.37;
  vec2 t = vec2(uv.x / TW + 0.5, uv.y / CH);
  vec2 id = floor(t), f = fract(t);
  vec2 gx = dFdx(t), gy = dFdy(t);
  vec2 key = id + aux * vec2(37.0, 11.0);
  vec4 r = rndf(key, gx, gy);
  vec4 r2 = rndf(key.yx + vec2(91.0, 33.0), gx.yx, gy.yx);
  vec4 face = textureGrad(uTile, (floor(r2.xy * 7.999) + f) / 8.0, gx / 8.0, gy / 8.0);
  // the firing: one clay; each tile a little lighter or darker than its neighbour, some a shade paler, some deeper
  vec3 c = CLAY * (0.72 + 0.56 * r.z);
  c = mix(c, CLAY_PALE * vec3(1.0, 1.02, 0.9), 0.7 * smoothstep(0.68, 1.0, r.x));
  c = mix(c, CLAY_DEEP, 0.65 * (1.0 - smoothstep(0.0, 0.3, r.x)));
  // where on its face it is
  float dome = step(aux, 7.5);
  float up = dome > 0.5 ? uv.y / 42.4 : uv.y / 16.2;
  float hlf = dome > 0.5 ? (41.1 * cos(uv.y / 41.1) - 13.7) * 0.38268 : aux < 13.5 ? 4.308 * cos(uv.y * 0.0955) : 40.0;
  float toRib = max(hlf - abs(uv.x), 0.0);
  float edge = exp(-toRib / 1.2);
  vec4 n1 = nz(uv * vec2(0.085, 0.06) + aux * 9.1);
  vec4 n2 = nz(uv * vec2(0.42, 0.30) + aux * 2.1 + 5.0);
  vec4 n3 = nz(vec2(uv.x * 1.7, uv.y * 0.085) + aux * 4.3);
  // the openings in the dome's fields, and what runs down from them
  float run = 0.0, hole = 0.0, frame = 0.0, sill = 0.0;
  if (dome > 0.5) {
    for (int q = 0; q < 3; q++) {
      float ft = q == 0 ? 0.3 : q == 1 ? 0.6 : 0.86;
      float cnt = q == 0 ? 3.0 : 2.0;
      float hf = q == 0 ? 9.74 : q == 1 ? 7.57 : 4.69;
      float v0 = ft * 42.4;
      float below = v0 - uv.y;
      if (below < -1.2 || below > 12.0) continue;
      float jn = clamp(floor((uv.x / (1.44 * hf) + 0.5) * cnt), 0.0, cnt - 1.0);
      float u0 = ((jn + 0.5) / cnt - 0.5) * 1.44 * hf;
      // (set to the tiles: an opening takes three tiles' width and three courses)
      u0 = floor(u0 / TW) * TW; v0 = (floor(v0 / CH) + 0.5) * CH;
      below = v0 - uv.y;
      if (below > 0.4) run = max(run, exp(-pow((uv.x - u0) / (0.38 + 0.06 * below), 2.0)) * (1.0 - below / 12.0) * (0.45 + 0.55 * n3.g));
      vec2 d = abs(uv - vec2(u0, v0));
      float bx = max(d.x - 1.5 * TW, d.y - 1.5 * CH);
      frame = max(frame, 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, bx));
      sill = max(sill, (1.0 - smoothstep(-0.5 * fw, 0.5 * fw, bx)) * smoothstep(-0.5 * fw, 0.5 * fw, bx + 0.09));
      hole = max(hole, 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, length((uv - vec2(u0, v0 - 0.02)) * vec2(1.0, 1.15)) - 0.30));
    }
  }
  // the weather: patches metres across, more of it high up and beside the ribs, long runs down the face in places
  float streak = smoothstep(0.50, 0.68, n3.b) * smoothstep(0.38, 0.62, n1.g);
  float wet = (n1.r - 0.5) * 2.9 + (n2.g - 0.5) * 1.3 + 0.8 * pow(clamp(up, 0.0, 1.0), 1.4) + 0.65 * edge + 0.85 * run + 0.55 * streak - 0.18;
  // each tile takes the weather its own way: some blacken readily, some hardly
  float P = smoothstep(0.0, 1.05, wet + 0.85 * (r.y - 0.5));
  // a tile lately replaced: clean, a little pale
  float fresh = step(0.985, r.w) * (1.0 - smoothstep(0.4, 0.8, wet));
  P *= 1.0 - fresh;
  c = mix(c, CLAY_PALE * 1.05, 0.7 * fresh);
  // the clay's own mottle and grit, darker toward the tile's foot where the wet stays; pale scuffs
  c *= (0.74 + 0.52 * face.r) * (0.95 + 0.10 * face.a) * (0.90 + 0.16 * f.y);
  c = mix(c, CLAY_PALE * 1.25, 0.34 * face.b * (1.0 - P));
  // the patina: in each tile's own blotches, and as a stain that lies across tiles where the weather is worst
  // (sun-bleached in broad zones, a shade paler)
  c = mix(c, CLAY_PALE, 0.22 * smoothstep(0.48, 0.7, n1.a)) * (0.94 + 0.12 * n2.b);
  c = mix(c, PATINA, clamp(P * (0.20 + 0.66 * face.g) + 0.34 * smoothstep(0.35, 1.2, wet), 0.0, 0.9));
  // lichen: grey-green crust and ochre, in small colonies, thick on what looks north and thin elsewhere, most of it high
  vec4 n4 = nz(uv * 2.9 + aux * 3.7);
  float damp = clamp(0.25 + 0.75 * north, 0.0, 1.0) * (0.45 + 0.55 * smoothstep(0.1, 0.8, up)) + 0.25 * edge;
  float lich = smoothstep(0.66 - 0.2 * damp, 0.74 - 0.2 * damp, n4.r + 0.25 * (face.g - 0.5) + 0.1 * (r.y - 0.5)) * damp;
  c = mix(c, mix(LICHEN_G, LICHEN_O, step(0.72, n4.b)) * (0.8 + 0.4 * face.r), 0.85 * lich);
  // the courses and the joints: the course above throws its shadow across this tile's head; the joint each side is a
  // dark line; the tile's own foot catches the light; mortar stands pale at each joint's foot (the points -003 shows)
  float show = 1.0 - smoothstep(0.3, 0.75, fw / CH);
  float dHead = (1.0 - f.y) * CH, dFoot = f.y * CH, dSide = min(f.x, 1.0 - f.x) * TW;
  float shadow = 1.0 - smoothstep(0.055 - 0.5 * fw, 0.055 + 0.5 * fw, dHead);
  float soft = 1.0 - smoothstep(0.03, 0.11, dHead);
  float lip = 1.0 - smoothstep(0.02 - 0.5 * fw, 0.02 + 0.5 * fw, dFoot);
  float gap = 1.0 - smoothstep(0.02 - 0.5 * fw, 0.02 + 0.5 * fw, dSide);
  float point = (1.0 - smoothstep(0.015, 0.03, dSide)) * (1.0 - smoothstep(0.02, 0.06, dFoot)) * step(0.45, r2.z);
  c = mix(c, vec3(0.36, 0.28, 0.19), 0.42 * point * show * (1.0 - 0.6 * P));
  // (the glaze's sheen under the course's shadow, where the tile's face turns up to the sky)
  c *= 1.0 + 0.2 * show * smoothstep(0.5, 0.86, f.y) * (1.0 - shadow) * (1.0 - 0.7 * P) * (0.4 + 0.6 * face.r);
  c *= 1.0 + 0.2 * show * lip * (1.0 - shadow);
  c *= mix(1.0, 0.15, show * shadow) * (1.0 - 0.18 * show * soft) * mix(1.0, 0.26, show * gap * (1.0 - point));
  s.bump = show * (vec2(r.x - 0.5, r2.w - 0.5) * 0.16 + vec2(0.0, -0.22 * (f.y - 0.5)));
  // an opening: a dark stone frame set in the tiles, its lower member lit, the hole black
  vec3 stone = vec3(0.085, 0.074, 0.062) * (0.75 + 0.5 * n4.a);
  c = mix(c, stone, frame);
  c = mix(c, stone * 2.1, sill * step(uv.y - floor(uv.y / CH) * CH, 2.0) * frame * 0.6);
  c = mix(c, vec3(0.006, 0.005, 0.004), hole);
  s.bump = mix(s.bump, vec2(0.0), frame);
  s.alb = c;
  s.occ = 1.0 - 0.45 * edge;
  // the gutter where the field meets the rib
  s.alb *= 1.0 - 0.34 * exp(-toRib / 0.3);
}

void surface(out Surf s, float fw) {
  s.alb = WHITE; s.bump = vec2(0.0); s.spec = 0.0; s.occ = 1.0;
  vec2 uv = vUv;
  float mat = vMat, aux = vAux;
  if (mat == 0.0) {
    // how far the face looks north (the model's +y is north)
    tiles(s, uv, aux, fw, clamp(normalize(vNrm.xy + 1e-5).y, -1.0, 1.0));
  } else if (mat == 11.0) {
    // the nave's roof: pan and cover tiles in runs down the slope, course over course; weathered, lichened, patched
    const float RW = 0.25, CL = 0.44;
    float col = floor(uv.x / RW);
    float fx = fract(uv.x / RW);
    float vy = uv.y + 0.22 * hash11(col * 1.3);
    float row = floor(vy / CL);
    float fy = fract(vy / CL);
    vec2 t = vec2(uv.x / RW, vy / CL);
    vec2 gx = dFdx(vec2(uv.x / RW, uv.y / CL)), gy = dFdy(vec2(uv.x / RW, uv.y / CL));
    vec4 r = rndf(vec2(col, row) + aux * 51.0, gx, gy);
    vec4 na = nz(uv * vec2(0.3, 0.5) + aux * 3.0);
    vec4 nb = nz(uv * vec2(0.16, 0.1) + aux * 4.0);
    vec4 nc = nz(uv * vec2(0.45, 0.22) + 8.0 + aux);
    vec4 nd = nz(uv * 2.6 + aux * 1.3);
    vec3 c = mix(CLAY * 1.12, CLAY_DEEP * 1.05, clamp(0.5 * r.x + 0.65 * smoothstep(0.3, 0.75, na.r), 0.0, 1.0));
    if (r.y > 0.955) c = mix(c, CLAY_PALE * 1.1, 0.55);
    // the weather: pale where the sun has bleached the ridges, dark down the channels and under the ridge's cap,
    // lichen in broad patches with a broken edge
    float slope = clamp(uv.y / 11.5, 0.0, 1.0);
    float bleach = smoothstep(0.42, 0.8, nb.g);
    c = mix(c, vec3(0.44, 0.27, 0.16), 0.4 * bleach);
    float lich = smoothstep(0.50, 0.60, nc.b + 0.3 * (nd.r - 0.5));
    c = mix(c, r.y < 0.6 ? vec3(0.15, 0.135, 0.085) : vec3(0.075, 0.05, 0.035), 0.62 * lich * step(0.3, r.y));
    c = mix(c, vec3(0.07, 0.045, 0.03), 0.45 * smoothstep(0.86, 1.0, slope) + 0.25 * (1.0 - smoothstep(0.0, 0.08, slope)));
    c *= 0.9 + 0.2 * nd.a;
    float show = 1.0 - smoothstep(0.25, 0.7, fw / RW);
    float showC = 1.0 - smoothstep(0.3, 0.9, fw / CL);
    // the cover tiles stand as half-rounds between the pans: lit on the flank turned to the sun, the pan dark between
    float chan = 0.5 - 0.5 * cos(fx * 6.2832);
    c *= mix(1.0, 0.5 + 0.5 * smoothstep(0.1, 0.75, chan), show);
    // each tile's foot stands over the next one down: its shadow, its lit lip
    c *= mix(1.0, 0.5, showC * (1.0 - smoothstep(0.0, 0.08, fy))) * (1.0 + 0.14 * showC * smoothstep(0.08, 0.14, fy) * (1.0 - smoothstep(0.2, 0.34, fy)));
    s.bump = show * vec2(0.6 * sin(fx * 6.2832), 0.0) + showC * vec2(0.0, -0.16 * (fy - 0.5));
    if (aux == 2.0) {
      // the ridge's cap: half-round tiles end to end, bedded in mortar
      float cy = fract(uv.x / 0.42);
      c = mix(CLAY * 1.1, CLAY_DEEP, r.x);
      c = mix(c, vec3(0.42, 0.36, 0.28), 1.0 - smoothstep(0.0, 0.07, min(cy, 1.0 - cy)));
      s.bump = vec2(0.0);
    }
    s.alb = c;
  } else if (mat == 1.0) {
    float j;
    if (aux >= 100.0 && aux < 200.0) {
      // A rib, to Sgrilli's section (_florence-mesh.ts). Its parts (the mesh says which): 0 the roll up its arris, 1
      // the two small steps beside the roll, 2 the sloping flank, 3 the drip along the flank's outer edge and the
      // underside behind it, 4 the upright side down to the tiles. vUv.x is the way across from the arris, over the
      // mouldings; vUv.y the way up the dome. One course of blocks every 1.4 m up the rib, the roll's and the flanks'
      // breaking joint. The rain washes what looks up; the crust holds where it is sheltered: under the roll's
      // steps, under the drip, and most of all high on the dome.
      float part = floor((aux - 100.0) / 10.0 + 0.01);
      float k = aux - 100.0 - 10.0 * part;
      float upk = clamp(uv.y / 42.4, 0.0, 1.0);
      float ax = abs(uv.x);
      float len = 1.4;
      float along = uv.y + (part < 1.5 ? 0.0 : 0.5 * len) + k * 0.37;
      float bid = floor(along / len);
      float e = min(fract(along / len), 1.0 - fract(along / len)) * len;
      float near = 1.0 - smoothstep(0.08, 0.25, fw);
      float jl = (1.0 - smoothstep(0.011 - 0.5 * fw, 0.011 + 0.5 * fw, e)) * near;
      vec4 r = rnd(vec2(bid, part * 3.0 + k * 17.0 + step(0.0, uv.x)));
      vec3 c = WHITE * (0.95 + 0.13 * r.x);
      c = mix(c, OCHRE, 0.2 * step(0.8, r.y));
      vec4 n1 = nz(vec2(uv.x * 1.6 + k * 3.0, uv.y * 0.22));          // patches, longer up the rib than across it
      vec4 n2 = nz(vec2(uv.x * 5.0 + k, uv.y * 0.11 + 4.0));          // runs down it
      vec4 n3 = nz(uv * vec2(7.0, 5.0) + k * 2.0);                     // the crust's broken edge
      float shelter = part == 0.0 ? 0.5 * smoothstep(0.05, 0.2, ax)
        : part == 1.0 ? 0.85
        : part == 2.0 ? 0.2 + 0.6 * (1.0 - smoothstep(0.0, 0.14, ax - 0.364)) + 0.25 * smoothstep(0.85, 1.03, ax)
        : part == 3.0 ? (ax > 1.117 ? 1.0 : 0.35)
        : 1.0 - 0.45 * smoothstep(1.3, 1.9, ax);
      float wx = (n1.r - 0.5) * 2.4 + (n2.g - 0.5) * 1.6 + 0.75 * shelter + 0.5 * upk + 0.3 * (r.z - 0.5) - 0.27;
      // the skin (ochre going grey), then crust with its edge, then black
      c = mix(c, mix(OCHRE, STAIN, 0.55), 0.55 * smoothstep(-0.15, 0.5, wx));
      float crust = smoothstep(0.30, 0.37, wx + 0.5 * (n3.b - 0.5));
      c = mix(c, STAIN * (0.62 + 0.5 * n3.a), 0.92 * crust);
      c = mix(c, SOOT * 1.2, 0.85 * smoothstep(0.68, 0.80, wx + 0.5 * (n3.g - 0.5)));
      // rain-washed: clean runs down the crest
      c = mix(c, WHITE * 1.03, 0.4 * (1.0 - shelter) * smoothstep(0.52, 0.7, n2.a) * (1.0 - crust));
      c *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.05, e)) * near;
      s.alb = c * (1.0 - 0.72 * jl);
      s.occ = part == 1.0 ? 0.7 : part == 3.0 ? (ax > 1.117 ? 0.45 : 0.9) : part == 4.0 ? 0.6 + 0.3 * smoothstep(1.25, 1.6, ax) : 1.0;
    } else if (aux >= 300.0 && aux < 310.0) {
      // the south clerestory's cornice (_florence-mesh.ts): 300 the string, 301 a bracket's foot and face, 302 its
      // cheek, 303 the corona's soffit, 304 its face and top, 305 the ogee. Each bracket one stone; the corona in long
      // ones. What looks down or stands under the corona holds the wet.
      gW = 3.0;
      bool br = aux == 301.0 || aux == 302.0;
      s.alb = marble(uv, br ? vec2(0.7, 1.3) : vec2(1.4, 0.45), aux, aux == 303.0 ? 0.6 : 0.38, fw, j);
      s.alb *= 0.95 + 0.1 * nz(uv * 11.0 + aux).a;
      s.occ = aux == 303.0 ? 0.42 + 0.3 * smoothstep(0.1, 0.44, uv.y) : aux == 302.0 ? 0.55 + 0.3 * smoothstep(0.0, 0.36, uv.x) : aux == 301.0 ? 0.85 : 1.0;
      gW = 1.0;
    } else if (aux == 60.0) {
      s.alb = vec3(0.50, 0.35, 0.19) * (0.8 + 0.4 * nz(uv * 6.0 + vPos.xy).r);
    } else if (aux == 40.0 || aux == 41.0) {
      s.alb = marble(uv, vec2(0.9, 0.3), aux, 0.5, fw, j) * (aux == 41.0 ? vec3(0.78, 0.66, 0.5) : vec3(1.0));
    } else if (aux >= 250.0 && aux < 260.0) {
      // the cone's slabs: weathered darkest toward its top
      float upk = uv.y / 7.0;
      s.alb = marble(uv, vec2(0.9, 0.46), aux, 1.1 + 0.9 * upk, fw, j);
      vec4 n = nz(vec2(uv.x * 5.0 + aux, uv.y * 0.3));
      vec4 n2 = nz(vec2(uv.x * 13.0 + aux, uv.y * 0.8));
      float streak = 0.6 * n.r + 0.4 * n2.g;
      s.alb = mix(s.alb, STAIN * 0.75, 0.7 * smoothstep(0.44, 0.58, streak) * (0.45 + 0.55 * upk));
      s.alb = mix(s.alb, SOOT, 0.55 * smoothstep(0.6, 0.72, streak) * upk);
    } else if (aux == 202.0 || aux == 260.0) {
      s.alb = marble(vPos.xy, vec2(0.8, 0.8), aux, 0.7, fw, j) * 0.92;
    } else {
      float wz = aux >= 200.0 ? 1.15 : 0.7;
      s.alb = marble(uv, aux >= 200.0 ? vec2(0.62, 0.42) : vec2(1.2, 0.5), aux, wz, fw, j);
      if (aux >= 200.0) {
        // the lantern: rain's grey runs down every face
        float runs = nz(vec2(vPos.x * 3.0 + vPos.y * 3.0 + aux, vPos.z * 0.45)).r;
        s.alb = mix(s.alb, STAIN * 0.8, 0.55 * smoothstep(0.47, 0.62, runs));
      }
    }
  } else if (mat == 2.0) {
    // the drum: the panelled wall and its round window, the unfinished gallery's rough masonry, the pale band and
    // the small brackets under the cornice
    const float L = 20.9714;
    float z = uv.y, u = uv.x;
    float j;
    if (z > 53.5) {
      vec3 c = marble(uv, vec2(1.1, 0.55), aux + 5.0, 0.6, fw, j) * vec3(0.92, 0.82, 0.66);
      float bu = fract(u / 0.62);
      float br = step(54.1, z) * step(z, 54.6) * smoothstep(0.5 - 0.8 * fw, 0.5 + 0.8 * fw, bu) * (1.0 - smoothstep(1.0 - 1.6 * fw, 1.0, bu));
      c *= 1.0 - 0.5 * br * (1.0 - smoothstep(0.1, 0.4, fw));
      s.alb = c;
    } else if (z > 51.6) {
      // rough courses of brown stone, as the builders left them
      float row = floor(z / 0.21);
      float ux = u + 0.31 * mod(row, 2.0) + 0.2 * hash11(row * 1.7);
      vec2 id = vec2(floor(ux / 0.62), row) + aux * 17.0;
      vec2 f = vec2(fract(ux / 0.62), fract(z / 0.21));
      float e = min(min(f.x, 1.0 - f.x) * 0.62, min(f.y, 1.0 - f.y) * 0.21);
      vec4 r = rnd(id);
      vec4 n = nz(uv * 0.7 + aux);
      vec3 c = mix(vec3(0.36, 0.20, 0.085), vec3(0.19, 0.105, 0.05), r.x * 0.8 + 0.2 * n.r);
      c = mix(c, vec3(0.46, 0.30, 0.15), 0.5 * step(0.8, r.y));
      c *= 0.88 + 0.24 * nz(uv * 9.0).a;
      c *= 1.0 - 0.55 * (1.0 - smoothstep(0.006, 0.012 + fw, e)) * (1.0 - smoothstep(0.05, 0.16, fw));
      // the holes the scaffold left
      float hx = abs(mod(u - 2.2, 3.5) - 0.17), hz = abs(z - 53.2);
      c = mix(c, vec3(0.02, 0.014, 0.01), (1.0 - smoothstep(0.17 - 0.5 * fw, 0.17 + 0.5 * fw, hx)) * (1.0 - smoothstep(0.15 - 0.5 * fw, 0.15 + 0.5 * fw, hz)));
      s.alb = c;
      s.bump = (r.xz - 0.5) * 0.25 * (1.0 - smoothstep(0.03, 0.1, fw));
    } else {
      vec3 c = marble(uv, vec2(1.3, 0.76), aux + 3.0, 0.8, fw, j);
      float zb = 42.5, zt = 51.6, zm = 47.05;
      // corner pilasters, a tall panel on each
      float pil = max(1.0 - smoothstep(2.3 - 0.5 * fw, 2.3 + 0.5 * fw, u), smoothstep(L - 2.3 - 0.5 * fw, L - 2.3 + 0.5 * fw, u));
      c *= 1.0 + 0.04 * pil;
      c = panel(c, uv, vec2(0.42, zb + 0.6), vec2(1.88, zt - 0.6), fw);
      c = panel(c, uv, vec2(L - 1.88, zb + 0.6), vec2(L - 0.42, zt - 0.6), fw);
      // two by two panels each side of the round window
      for (int sd = 0; sd < 2; sd++) {
        float u0 = sd == 0 ? 2.75 : L - 6.45, u1 = sd == 0 ? 6.45 : L - 2.75, um = 0.5 * (u0 + u1);
        if (u < u0 - 0.2 || u > u1 + 0.2) continue;
        c = panel(c, uv, vec2(u0, zb + 0.45), vec2(um - 0.12, zm - 0.12), fw);
        c = panel(c, uv, vec2(um + 0.12, zb + 0.45), vec2(u1, zm - 0.12), fw);
        c = panel(c, uv, vec2(u0, zm + 0.12), vec2(um - 0.12, zt - 0.45), fw);
        c = panel(c, uv, vec2(um + 0.12, zm + 0.12), vec2(u1, zt - 0.45), fw);
      }
      // the window's surround: a white ring, the red band with its white points and green lozenges, green lines
      vec2 d = uv - vec2(0.5 * L, zm);
      float r = length(d), an = atan(d.y, d.x);
      if (r < 4.0) {
        float ring = 1.0 - smoothstep(3.8 - 0.5 * fw, 3.8 + 0.5 * fw, r);
        c = mix(c, WHITE * 1.03, ring);
        float red = (1.0 - smoothstep(3.45 - 0.5 * fw, 3.45 + 0.5 * fw, r)) * smoothstep(2.95 - 0.5 * fw, 2.95 + 0.5 * fw, r);
        float tooth = abs(fract(an / 6.2832 * 30.0) - 0.5) * 2.0;
        float lim = 1.0 - (r - 2.95) / 0.45;
        float aw = 0.5 * fw / max(r * 6.2832 / 60.0, 1e-3);
        float pts = 1.0 - smoothstep(lim - aw, lim + aw, tooth);
        float fine = 1.0 - smoothstep(0.06, 0.16, fw);
        vec3 inl = mix(PINK, WHITE, pts * fine);
        c = mix(c, mix(mix(PINK, WHITE, 0.45), inl, fine), red);
        float gl = (1.0 - smoothstep(0.03, 0.03 + fw, abs(r - 3.45))) + (1.0 - smoothstep(0.03, 0.03 + fw, abs(r - 2.97)));
        c = mix(c, GREEN, clamp(gl, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.18, fw)));
      }
      // water off the gallery band above runs down the wall
      float drip = nz(vec2(u * 2.2 + aux * 3.0, z * 0.25)).r;
      c = mix(c, STAIN, 0.5 * smoothstep(0.52, 0.66, drip) * smoothstep(47.0, 51.6, z));
      s.alb = c;
      s.occ = 0.75 + 0.25 * smoothstep(0.0, 1.2, zt - z);
    }
  } else if (mat == 3.0) {
    float fwc = fw;
    if (aux == 1.0) {
      // the clerestory: its round windows, the cornice on small brackets under the roof's edge. (The tiers are set so
      // that the top one's panels close a hand under the cornice: they ran up into it, their heads cut off, which did
      // not show until the pan came down to it)
      vec3 c = clad(uv * vec2(1.0, 1.0) + vec2(0.0, 2.3), fwc, 2.0);
      float bay = uv.x < 21.75 ? 12.1 : uv.x < 41.3 ? 31.4 : uv.x < 61.05 ? 51.2 : 70.9;
      float r = length(uv - vec2(bay, 35.1));
      c = mix(c, WHITE * 1.02, 1.0 - smoothstep(3.5 - 0.5 * fw, 3.5 + 0.5 * fw, r));
      c = mix(c, PINK * 0.9, (1.0 - smoothstep(3.15 - 0.5 * fw, 3.15 + 0.5 * fw, r)) * smoothstep(2.8 - 0.5 * fw, 2.8 + 0.5 * fw, r));
      c = mix(c, vec3(0.02, 0.026, 0.035), 1.0 - smoothstep(2.7 - 0.5 * fw, 2.7 + 0.5 * fw, r));
      if (uv.y > 41.0) {
        float j;
        c = marble(uv, vec2(1.0, 0.45), 7.0, 0.6, fw, j);
        // a plain fascia, then the brackets: each lit on its face, the gaps between them in the cornice's shade, the
        // shade deepest close under the cornice (painted: at this range a bracket is a few pixels wide)
        float bu = fract(uv.x / 0.7);
        float gap = smoothstep(0.5 - 0.7 * fw, 0.5 + 0.7 * fw, bu) * (1.0 - smoothstep(1.0 - 1.4 * fw, 1.0, bu));
        float zone = smoothstep(41.28 - 0.5 * fw, 41.28 + 0.5 * fw, uv.y) * (1.0 - smoothstep(41.9 - 0.5 * fw, 41.9 + 0.5 * fw, uv.y));
        float near = 1.0 - smoothstep(0.1, 0.4, fw);
        c *= 1.0 - (0.42 * gap + 0.16 * (1.0 - gap) * smoothstep(41.55, 41.9, uv.y)) * zone * near;
        // the bracket's own foot, rounded under: a line of shade
        c *= 1.0 - 0.2 * (1.0 - gap) * (1.0 - smoothstep(0.0, 0.05 + fw, abs(uv.y - 41.3))) * near;
      }
      s.alb = c;
    } else if (aux == 2.0) {
      // the tribune's sides: a tall window in each
      vec3 c = clad(uv, fwc, 4.0);
      float xm = mod(uv.x, 9.0) - 4.3;
      float d = max(abs(xm) - 0.85, max(21.9 - uv.y, uv.y - 27.6 + 1.3 * abs(xm)));
      c = mix(c, vec3(0.025, 0.03, 0.04), 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d));
      s.alb = c;
    } else if (aux == 3.0) {
      // the exedra: shell-headed niches between paired columns
      float j;
      vec3 c = marble(uv, vec2(0.9, 0.5), 9.0, 0.55, fw, j);
      float xm = mod(uv.x, 3.24) - 1.62;
      float d = max(abs(xm) - 0.78, max(31.3 - uv.y, uv.y - 35.3 + 0.0));
      d = min(d, length(vec2(xm, uv.y - 35.3) ) - 0.78);
      d = max(d, 31.3 - uv.y);
      // (the niche: its hollow darker toward the side the sun comes from, and deeper at its rim; its head a shell, as
      // the lantern's attic's niches are drawn)
      vec3 hollow = vec3(0.20, 0.17, 0.13) * (0.7 + 0.3 * smoothstep(-0.78, 0.78, xm)) * (0.72 + 0.28 * smoothstep(0.0, 0.3, -d));
      hollow *= 1.0 - 0.2 * step(35.3, uv.y) * (0.5 + 0.5 * sin(atan(uv.y - 35.3, xm) * 14.0)) * (1.0 - smoothstep(0.02, 0.08, fw));
      c = mix(c, hollow, 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d));
      float colm = 1.0 - smoothstep(0.0, fw + 0.02, abs(abs(xm) - 1.1) - 0.13);
      c = mix(c, WHITE * 1.05, colm * step(31.0, uv.y));
      c = mix(c, GREEN, (1.0 - smoothstep(-0.5 * fw, 0.5 * fw, abs(uv.y - 30.95) - 0.12)));
      s.alb = c;
    } else if (aux == 5.0) {
      // a gallery's parapet: quatrefoils pierced in white slabs
      float j;
      vec3 c = marble(uv, vec2(1.1, 2.2), 11.0, 0.6, fw, j);
      vec2 q = vec2(mod(uv.x, 1.1) - 0.55, uv.y - 1.3);
      float d = min(min(length(q - vec2(0.17, 0.0)), length(q + vec2(0.17, 0.0))), min(length(q - vec2(0.0, 0.17)), length(q + vec2(0.0, 0.17)))) - 0.17;
      c = mix(c, vec3(0.03, 0.03, 0.035), (1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d)) * (1.0 - smoothstep(0.1, 0.3, fw)));
      float bu = fract(uv.x / 0.55);
      c *= 1.0 - 0.35 * step(uv.y, 0.55) * smoothstep(0.5 - 0.9 * fw, 0.5 + 0.9 * fw, bu) * (1.0 - smoothstep(1.0 - 1.8 * fw, 1.0, bu)) * (1.0 - smoothstep(0.1, 0.3, fw));
      s.alb = c;
    } else {
      s.alb = clad(uv, fwc, aux);
    }
  } else if (mat == 12.0) {
    // The south clerestory, whose head is seen close as the pan ends (_florence-mesh.ts: its cornice and its round
    // windows' mouldings are built; here the wall). The cladding's tiers as on the rest of the body, set so that the
    // top one's panels close a hand under the string; round each window a white ring, a red band with white points
    // and two green lines, as the drum's have; plain courses behind the brackets. Its weather three times finer.
    gW = 3.0;
    vec3 c = clad(uv + vec2(0.0, 2.3), fw, 2.0);
    float bay = uv.x < 21.75 ? 12.1 : uv.x < 41.3 ? 31.4 : uv.x < 61.05 ? 51.2 : 70.9;
    vec2 dd = uv - vec2(bay, 35.1);
    float r = length(dd);
    if (r < 3.8) {
      float an = atan(dd.y, dd.x);
      c = mix(c, WHITE * 1.03, 1.0 - smoothstep(3.55 - 0.5 * fw, 3.55 + 0.5 * fw, r));
      float red = (1.0 - smoothstep(3.22 - 0.5 * fw, 3.22 + 0.5 * fw, r)) * smoothstep(2.8 - 0.5 * fw, 2.8 + 0.5 * fw, r);
      float tooth = abs(fract(an / 6.2832 * 28.0) - 0.5) * 2.0;
      float lim = 1.0 - (r - 2.8) / 0.42;
      float aw = 0.5 * fw / max(r * 6.2832 / 56.0, 1e-3);
      c = mix(c, mix(PINK, WHITE, 1.0 - smoothstep(lim - aw, lim + aw, tooth)), red);
      float lines = (1.0 - smoothstep(0.03, 0.03 + fw, abs(r - 3.24))) + (1.0 - smoothstep(0.03, 0.03 + fw, abs(r - 2.77)));
      c = mix(c, GREEN, clamp(lines, 0.0, 1.0));
    }
    if (uv.y > 41.0) {
      float j;
      c = marble(uv, vec2(1.0, 0.45), 7.0, 0.4, fw, j);
    }
    // the stone's own grain; the wet that stays under the string and behind the brackets
    c *= 0.95 + 0.1 * nz(uv * 11.0).a;
    c = mix(c, STAIN * 0.9, 0.22 * smoothstep(0.5, 0.68, nz(vec2(uv.x * 4.0, uv.y * 0.6)).r) * smoothstep(39.4, 41.0, uv.y));
    s.alb = c;
    s.occ = 1.0 - 0.5 * smoothstep(41.0, 41.75, uv.y);
    gW = 1.0;
  } else if (mat == 4.0) {
    s.alb = vec3(0.016, 0.02, 0.028);
    float lead = 1.0 - smoothstep(0.0, 0.03 + fw, min(abs(fract(atan(uv.y, uv.x) / 6.2832 * 12.0) - 0.5) * length(uv) * 0.52, abs(length(uv) - 1.2)));
    s.alb += vec3(0.02, 0.025, 0.03) * lead;
    s.spec = 0.3;
  } else if (mat == 5.0) {
    s.alb = vec3(0.80, 0.50, 0.13);
    if (vAux == 0.0) {
      // the ball's copper sheets: seams, and the gilding worn along them
      float seam = min(abs(fract(uv.x) - 0.5), abs(fract(uv.y * 1.6) - 0.5));
      s.alb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.03 + fw, seam));
      s.alb = mix(s.alb, vec3(0.42, 0.26, 0.08), 0.4 * smoothstep(0.5, 0.66, nz(uv * 3.0).r));
    }
    s.spec = 1.0;
  } else if (mat == 6.0) {
    s.alb = vec3(0.07, 0.075, 0.08);
  } else if (mat == 7.0) {
    s.alb = vec3(0.03, 0.028, 0.028);
  } else if (mat == 8.0) {
    // a side of the lantern's core: marble in courses, a pilaster at each corner with its capital, the tall window
    const float W = 2.985;
    float j;
    vec3 c = marble(uv, vec2(1.0, 0.76), 50.0 + aux, 1.15, fw, j);
    c = mix(c, STAIN * 0.8, 0.5 * smoothstep(0.47, 0.62, nz(vec2(uv.x * 2.4 + aux * 7.0, uv.y * 0.3)).r));
    float pil = max(1.0 - smoothstep(0.17 * W - 0.5 * fw, 0.17 * W + 0.5 * fw, uv.x), smoothstep(0.83 * W - 0.5 * fw, 0.83 * W + 0.5 * fw, uv.x));
    c = mix(c, c * 1.07, pil * step(uv.y, 7.85));
    // flutes on the pilasters
    c *= 1.0 - 0.12 * pil * step(uv.y, 7.85) * (0.5 + 0.5 * sin(uv.x * 60.0)) * (1.0 - smoothstep(0.03, 0.09, fw));
    float cap = step(7.85, uv.y) * step(uv.y, 8.55);
    c = mix(c, c * (0.82 + 0.25 * nz(uv * vec2(14.0, 9.0)).a), cap);
    float wl = 0.27 * W, wr = 0.73 * W, wm = 0.5 * W, rr = 0.5 * (wr - wl);
    float d = uv.y < 6.75 ? max(abs(uv.x - wm) - rr, 1.7 - uv.y) : length(uv - vec2(wm, 6.75)) - rr;
    float frame = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d - 0.22);
    c = mix(c, WHITE * 1.04, frame);
    float open = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d);
    vec3 glass = vec3(0.016, 0.02, 0.028);
    float ld = min(abs(fract(uv.y / 0.42) - 0.5) * 0.42, abs(abs(uv.x - wm) - rr * 0.34));
    glass += vec3(0.035, 0.045, 0.055) * (1.0 - smoothstep(0.0, 0.02 + fw, ld)) * (1.0 - smoothstep(0.02, 0.07, fw));
    // the reveal: the side of the opening away from the sun is lit, the near side in its own shade
    float rv = smoothstep(-0.2, 0.0, d) * open;
    c = mix(c, mix(glass, c * 0.5, rv), open);
    s.alb = c;
    s.spec = 0.25 * open * (1.0 - rv);
  } else if (mat == 9.0) {
    // a buttress's flank: marble, stained down from its scrolls; the scrolls' turns
    float j;
    vec3 c = marble(vec2(uv.x * 1.0, uv.y), vec2(0.7, 0.9), 70.0 + aux, 1.2, fw, j);
    c = mix(c, STAIN * 0.8, 0.55 * smoothstep(0.45, 0.60, nz(vec2(uv.x * 3.5 + aux * 5.0, uv.y * 0.4)).r));
    for (int q = 0; q < 2; q++) {
      vec2 cc = q == 0 ? vec2(5.93, 4.62) : vec2(4.62, 6.9);
      float rad = q == 0 ? 0.52 : 0.64;
      vec2 dd = uv - cc;
      float r = length(dd), an = atan(dd.y, dd.x);
      float sp = abs(fract(r / rad * 2.1 + (q == 0 ? 1.0 : -1.0) * an / 6.2832) - 0.5);
      float inside = 1.0 - smoothstep(rad, rad + 0.04, r);
      c *= 1.0 - 0.4 * inside * (1.0 - smoothstep(0.06, 0.16 + fw * 4.0, sp)) * (1.0 - smoothstep(0.03, 0.1, fw));
    }
    // the moulding round the way through
    float d0 = 4.4, d1 = 5.3, cx = 0.5 * (d0 + d1), r0 = 0.5 * (d1 - d0);
    float dh = uv.y < 2.3 ? abs(uv.x - cx) - r0 : length(uv - vec2(cx, 2.3)) - r0;
    c = mix(c, WHITE * 1.03, (1.0 - smoothstep(0.2 - 0.5 * fw, 0.2 + 0.5 * fw, dh)));
    c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.06, dh));
    s.alb = c;
  } else if (mat == 10.0) {
    // the attic: a shell-headed niche in each side
    const float WA = 3.0233;
    float j;
    vec3 c = marble(uv, vec2(1.0, 0.5), 74.0 + aux, 1.2, fw, j);
    float rr = 0.28 * WA, sp = 0.95;
    float d = uv.y < sp ? max(abs(uv.x - 0.5 * WA) - rr, 0.2 - uv.y) : length(uv - vec2(0.5 * WA, sp)) - rr;
    float open = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d);
    c = mix(c, WHITE * 1.05, 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d - 0.14));
    float an = atan(uv.y - sp, uv.x - 0.5 * WA);
    vec3 niche = vec3(0.50, 0.44, 0.36) * (0.62 + 0.25 * smoothstep(-0.9, 0.9, (uv.x - 0.5 * WA) / rr));
    niche *= 1.0 - 0.18 * step(sp, uv.y) * (0.5 + 0.5 * sin(an * 16.0)) * (1.0 - smoothstep(0.02, 0.08, fw));
    c = mix(c, niche, open);
    s.alb = c;
  }
}

// The sun on the south clerestory's head, computed: the cathedral's shadow map has 6 cm to a texel there and a bracket
// is 30 wide. What the corona and the brackets keep off a place u m east of the façade, z up and d out from the
// wall's face: the sun's ray from the place is uNaveSun.x m farther west and uNaveSun.y m higher for each metre out.
float corniceSun(float u, float z, float d, float e) {
  float s = 1.0;
  // the corona's foot, 41.80 up, to 0.44 out
  if (z < 41.8 && d < 0.44) s = smoothstep(-e, e, (41.8 - z) - (0.44 - d) * uNaveSun.y);
  // the brackets: 0.30 wide from 0.025 in every 0.70, 41.28 to 41.80 up, 0.36 out
  if (d < 0.355) {
    for (int k = 0; k < 2; k++) {
      float b0 = (floor(u / 0.7) - float(k)) * 0.7 + 0.025;
      float ta = max(max((u - b0 - 0.3) / uNaveSun.x, (41.28 - z) / uNaveSun.y), 0.0);
      float tb = min(min((u - b0) / uNaveSun.x, (41.8 - z) / uNaveSun.y), 0.36 - d);
      s *= 1.0 - smoothstep(0.0, 2.0 * e, tb - ta);
    }
  }
  return s;
}

void main() {
  float fw = max(max(fwidth(vUv.x), fwidth(vUv.y)), 1e-4);
  float cov = 1.0;
#if CUTOUT
  cov = cover(vMat, vUv, vAux, fw);
  if (cov < 0.004) discard;
#endif
  Surf s;
  surface(s, fw);
  vec3 N = normalize(vNrm);
  // the surface's own frame, for the relief
  vec3 dpx = dFdx(vPos), dpy = dFdy(vPos);
  vec2 dux = dFdx(vUv), duy = dFdy(vUv);
  float det = dux.x * duy.y - dux.y * duy.x;
  if (abs(det) > 1e-9 && (s.bump.x != 0.0 || s.bump.y != 0.0)) {
    vec3 T = (dpx * duy.y - dpy * dux.y) / det;
    vec3 B = (-dpx * duy.x + dpy * dux.x) / det;
    T -= N * dot(N, T);
    B -= N * dot(N, B);
    float lt = length(T), lb = length(B);
    if (lt > 1e-6 && lb > 1e-6 && lt < 1e6 && lb < 1e6) N = normalize(N - s.bump.x * T / lt - s.bump.y * B / lb);
  }
  vec3 V = normalize(uEye - vPos);
  float ndl = dot(N, uSun);
  // the sun's shadow, four taps round the place: from the dome's own fine map where the place is in it, from the
  // whole cathedral's elsewhere
  vec3 Ng = normalize(vNrm);
  // (the south clerestory's head: the bell tower's shadow from the map, read 0.64 m out from the wall's face, clear of
  // the cornice's own; the cornice's and the brackets' computed)
  bool head = vMat == 12.0 || (vMat == 1.0 && vAux >= 300.0 && vAux < 310.0);
  vec4 lp = uLightDome * vec4(vPos + Ng * 0.035, 1.0);
  vec3 sc = lp.xyz * 0.5 + 0.5;
  float sh = 0.0;
  if (!head && sc.x > 0.003 && sc.x < 0.997 && sc.y > 0.003 && sc.y < 0.997) {
    for (int i = 0; i < 4; i++) {
      vec2 of = (vec2(float(i & 1), float(i >> 1)) - 0.5) * uShadowPx.y;
      sh += texture(uShadowDome, vec3(sc.xy + of, sc.z - 0.0005));
    }
    sh *= 0.25;
  } else {
    lp = uLight * vec4(head ? vec3(vPos.x, -11.14, vPos.z) : vPos + Ng * 0.07, 1.0);
    sc = lp.xyz * 0.5 + 0.5;
    for (int i = 0; i < 4; i++) {
      vec2 of = (vec2(float(i & 1), float(i >> 1)) - 0.5) * 1.5 * uShadowPx.x;
      sh += texture(uShadow, vec3(sc.xy + of, sc.z - 0.0016));
    }
    sh *= 0.25;
    if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0) sh = 1.0;
    if (head) sh *= corniceSun(vPos.x + 107.7, vPos.z, -vPos.y - 10.5, max(length(dFdx(vPos)), length(dFdy(vPos))));
  }
  float lit = pow(max(ndl, 0.0), 1.25) * sh;
  vec3 E = SUN_C * lit;
  // the sky's light, more of it on what looks up; the sun thrown back up from the roofs and the piazza onto what
  // looks down or toward them
  E += SKY_C * (0.55 + 0.45 * N.z) * s.occ;
  E += BOUNCE_C * clamp(0.75 - 0.75 * N.z, 0.0, 1.0) * (0.2 + 0.8 * clamp(dot(N.xy, uSun.xy) * 1.2 + 0.4, 0.0, 1.0)) * s.occ;
  vec3 c = s.alb * E;
  if (s.spec > 0.0) {
    vec3 H = normalize(uSun + V);
    vec3 R = reflect(-V, N);
    if (vMat == 5.0) {
      // gilt: the sun's point, and the sky and the roofs mirrored
      vec3 env = mix(vec3(0.34, 0.20, 0.07), vec3(0.10, 0.22, 0.42), smoothstep(-0.25, 0.45, R.z));
      c = s.alb * (E * 0.4 + env * 1.5) + vec3(1.0, 0.86, 0.55) * (9.0 * pow(max(dot(N, H), 0.0), 90.0) + 0.7 * pow(max(dot(N, H), 0.0), 9.0)) * sh;
    } else {
      float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      c += vec3(0.10, 0.2, 0.36) * (0.1 + 0.6 * fr) * s.spec * smoothstep(-0.2, 0.4, R.z);
    }
  }
  // haze by distance
  float dist = length(uEye - vPos);
  c = mix(c, HAZE_C, 1.0 - exp(-dist / 1700.0));
  c = tone(max(c, 0.0));
  c += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(c, cov);
}`;

// --- the visitors on the lantern's gallery ----------------------------------------------------------------------------
export const FOLK_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aCorner;          // -0.5..0.5 across, 0..1 up
layout(location = 1) in vec4 aAt;              // the feet (model m), how tall (1 = 1.85 m)
layout(location = 2) in vec4 aCoat;            // the coat's colour, the step (-1..1)
layout(location = 3) in vec4 aHair;            // the hair's colour, the trousers' tone
uniform mat4 uProj;
uniform vec3 uRight;
out vec2 vQ;
out vec4 vCoat;
out vec4 vHair;
void main() {
  float tall = aAt.w;
  vQ = vec2(aCorner.x * 0.9, aCorner.y * 1.9);
  vec3 p = aAt.xyz + uRight * (aCorner.x * 0.9 * tall) + vec3(0.0, 0.0, aCorner.y * 1.9 * tall);
  vCoat = aCoat; vHair = aHair;
  gl_Position = uProj * vec4(p, 1.0);
}`;

export const FOLK_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vQ;
in vec4 vCoat;
in vec4 vHair;
out vec4 o;
${TONE}
uniform float uSunSide;   // +1: the sun on the figure's right as seen
uniform float uLit;       // 1 in the sun
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 d = abs(p - c) - h + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
void main() {
  vec2 p = vQ;
  float fw = max(fwidth(p.x), fwidth(p.y));
  float stp = vCoat.a;
  float legs = min(seg(p, vec2(-0.08, 0.86), vec2(-0.1 - 0.07 * stp, 0.04)), seg(p, vec2(0.08, 0.86), vec2(0.1 + 0.07 * stp, 0.04))) - 0.07;
  float coat = rbox(p, vec2(0.0, 1.14), vec2(0.21, 0.36), 0.1);
  float arms = min(seg(p, vec2(-0.22, 1.38), vec2(-0.25, 0.92)), seg(p, vec2(0.22, 1.38), vec2(0.25, 0.92))) - 0.055;
  coat = min(coat, arms);
  float head = length((p - vec2(0.0, 1.64)) / vec2(0.1, 0.125)) - 1.0;
  head *= 0.1;
  float hair = length((p - vec2(-0.015 * uSunSide, 1.685)) / vec2(0.108, 0.1)) - 1.0;
  hair *= 0.1;
  float d = min(min(legs, coat), min(head, hair));
  float a = clamp(0.5 - d / max(fw, 1e-4), 0.0, 1.0);
  if (a < 0.004) discard;
  vec3 c = vec3(0.012, 0.012, 0.014) * (1.0 + vHair.a);
  if (coat < legs) c = vCoat.rgb;
  if (head < min(coat, legs)) c = vec3(0.42, 0.25, 0.17);
  if (hair < head && p.y > 1.64) c = vHair.rgb;
  // the low sun on the side turned to it, the sky's light on the other
  float side = smoothstep(-0.12, 0.16, p.x * uSunSide);
  vec3 E = SUN_C * (0.2 + 0.8 * side) * uLit + SKY_C + BOUNCE_C * 0.4;
  o = vec4(tone(c * E), a);
}`;

// --- the flank, near ------------------------------------------------------------------------------------------------------
// The wall's own frame: x metres from the window's left, y metres up from the gallery's top, z metres from the eye into
// the wall (the wall plane is at WALL). The gallery's own frame (_florence-gallery.ts) is that with x from the
// gallery's start and z from the wall plane.

/** How much of the piazza's light is left on the wall at the dado's foot; down the plinth it goes to nothing, as one
 *  less the way down raised to `deep` (the view's lumAt mirrors them). */
export const FOOT_LIGHT = { fall: 0.84, deep: 1.5 } as const;

/** The gallery's levels (m under its top), its bay and its corbels' width: _florence-gallery.ts's GAL, for the wall behind it. */
const GAL_CONST = /* glsl */ `
const float PPM = 420.0;
const float WALL = 3.0;
const float G_ARCH = 0.12;      // the arches' heads: the string's foot
const float G_ABA = 0.56;       // the abaci's tops
const float G_COR = 0.645;      // the corbels' tops
const float G_SILL = 1.175;     // the sill's top (the corbels' feet)
const float G_FOOT = 1.26;      // the sill's foot
const float G_LEAD = -0.185;   // from the gallery's start to the first bay's start: the first corbel's abacus stands flush with the start
const float CP = 0.62;          // a corbel every so far
const float CW = 0.19;          // a corbel's width
// The light on the flank, as the eye has it standing close to a white wall in that sun: the same sun and sky as the far
// view's, the eye a little more open and less given to the sun's warmth (so Carrara's white is white).
const vec3 NEAR_WB = vec3(1.20, 1.31, 1.40);
const vec3 FILL_C = vec3(0.50, 0.42, 0.34);
// The end bays' marbles (_florence-gallery.ts): the green and the red there are of paler stone, the green toward
// END_GREEN by END_MIX and the red toward END_RED by END_MIX_R (the red the less: in the sun it is then just over the
// floor the rail's ink needs, a paler block of the same marble).
const vec3 END_GREEN = vec3(0.40, 0.44, 0.37);
const vec3 END_RED = vec3(0.60, 0.46, 0.39);
const float END_MIX = 0.55;
const float END_MIX_R = 0.3;
// (and their shade is open: the sunlit white round about throws this much more light back into it than into an open bay's)
const float END_FILL = 0.7;
// The wall's foot (_florence-view.ts footFor; the numbers there mirror these): the last photograph's foot to the
// closing courses' head; the base course's height; the plinth's green, weathered; how much of the light is left at
// the dado's foot, and of that at the plinth's.
const float FOOT_HAND = 0.05;
const float BASE_H = 0.17;
const vec3 PLINTH_C = vec3(0.44, 0.47, 0.42);
const float FALL_K = ${FOOT_LIGHT.fall.toFixed(3)};
const float DEEP_P = ${FOOT_LIGHT.deep.toFixed(3)};
`;

/**
 * Under the rail's words (the whole window is the flank: nothing plain is kept for them). A colour of relative
 * luminance L goes to L + F (1 - L / 2.2F)^2 below 2.2 F and is left alone above it (the white marble is: F is 0.205,
 * the white in the piazza's shade about 0.39), its hue kept: nothing so treated is darker than F, so the rail's dark
 * ink has 4.5:1 on every pixel of it, and the order of the tones is kept, which a plain clamp would lose. Two uses.
 *   quiet()  the panels' inlay and the courses between tiers, under the gallery: over the words' column, gone a hand
 *            past the rail's edge (fine lines and courses: as it was).
 *   rest()   the gallery's end bays (fourth round, October 7, 2026): there the dark things are built light (the
 *            arches blind, the inlay and the red of paler marble: _florence-gallery.ts), and what shade is left on
 *            those stones is held over the floor by this, whole, on those stones and no others. It is not laid across
 *            the window: where the end stones stop it stops, at a joint, and the open bays keep their full dark.
 */
const QUIET = /* glsl */ `
uniform vec3 uQuiet;     // the rail's words: the lift is whole to x (CSS px from the window's left), gone from y; z: the floor (0: none)
vec3 lift(vec3 c, float w);
vec3 quiet(vec3 c, float x) { return lift(c, (1.0 - smoothstep(uQuiet.x, uQuiet.y, x)) * step(0.001, uQuiet.z)); }
vec3 rest(vec3 c) { return lift(c, step(0.001, uQuiet.z)); }
vec3 lift(vec3 c, float w) {
  if (w <= 0.0) return c;
  // (the white marble is left without the sums: a colour whose encoded tones weigh 0.72 or more has a luminance of
  // 0.477 or more, over 2.2 F)
  if (dot(c, vec3(0.2126, 0.7152, 0.0722)) >= 0.72) return c;
  vec3 l = mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  float L = dot(l, vec3(0.2126, 0.7152, 0.0722));
  float F = uQuiet.z, L1 = 2.2 * F;
  if (L >= L1) return c;
  float t = 1.0 - L / L1;
  float L2 = L + F * t * t;
  l = l * (L2 / max(L, 0.004));
  l += max(0.0, L2 - dot(l, vec3(0.2126, 0.7152, 0.0722)));
  vec3 e = mix(l * 12.92, 1.055 * pow(max(l, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l));
  return mix(c, e, w);
}
`;

const NEAR_LIGHT = /* glsl */ `
vec3 lightOn(vec3 alb, vec3 n, float sun, float shade, float occ) {
  vec3 L = uSunW;
  float ndl = max(dot(n, L), 0.0);
  vec3 E = SUN_C * ndl * sun * (1.0 - shade);
  // the sky's light, and the sun thrown back from the paving and the walls across the piazza (most on what looks
  // down). In the piazza's shade the eye has opened: the sky's light is drawn there some five times as strong as it
  // is beside the sun, and nearer white, so that the shaded marble is a cool pale grey and not a dusk.
  E += mix(SKY_C, vec3(0.735, 0.80, 0.93), shade) * (0.6 + 0.4 * n.y) * occ;
  E += BOUNCE_C * (0.5 + 0.5 * clamp(-n.y, 0.0, 1.0)) * occ;
  return alb * E * NEAR_WB;
}
// how much of the sun reaches a place in the gallery's frame (1: all of it): the gallery's shadow map, four taps
float galSun(vec3 p) {
  vec4 lp = uGalLight * vec4(p, 1.0);
  vec3 sc = lp.xyz * 0.5 + 0.5;
  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 of = (vec2(float(i & 1), float(i >> 1)) - 0.5) * uGalShadowPx;
    s += texture(uGalShadow, vec3(sc.xy + of, sc.z - 0.00035));
  }
  return 0.25 * s;
}
`;

export const CLAD_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DShadow;
out vec4 o;
${LOOKUP}
${TONE}
${GAL_CONST}
uniform vec2 uRes;
uniform float uPx;
uniform float uTop;      // the canvas's top in the window, CSS px
uniform vec2 uWin;       // the window, CSS px
uniform float uYc;       // the gallery's top on the wall plane, as a row of the window, CSS px
uniform float uPier;     // where the gallery begins and the panels are set out from, CSS px from the window's left (off the window: under 0)
uniform float uPlain;    // plain marble as far as this (under 0: none of it; past the window's right where captions lie on the wall)
uniform vec3 uShade;     // the piazza's shade: the row its edge stands at on the window's left, its slant (rows per px), its softness (px)
uniform vec4 uBase;      // the wall's foot, rows of the window: the plinth's top; where what is left of it, black, begins to go (the wall that follows is whole under it from there); where it has gone; w: where the plinth has gone black
uniform float uEnd;      // the gallery's end bays: the wall behind it is theirs left of this (m from the gallery's start; far under 0: none)
uniform vec4 uBand;      // a plain course under a label: its rows in the window (top, foot), 0, on
uniform float uFoot;     // the last photograph's foot, as a row of the window
uniform float uPanel;    // how far along the wall the panels are stepped (m)
uniform vec3 uSunW;      // the sun in the wall's frame: x east along the wall (right), y up, z into the wall
uniform sampler2D uCarrara;
uniform sampler2D uGreen;
uniform sampler2D uRed;
uniform vec2 uTexY;      // the canvas's top row in the page, in the marbles' texels: mod 2048, mod 1024
uniform float uLod;      // the marbles' texels to a canvas pixel, as a level of the texture
uniform mat4 uGalLight;
uniform sampler2DShadow uGalShadow;
uniform vec2 uGalShadowPx;
uniform float uGallery;  // 1 where the gallery stands on this wall
uniform float uHand;     // the plain hand of marble under the gallery's sill runs down to here (m under the gallery's top): the first photograph's head
${NEAR_LIGHT}
${QUIET}

// --- the three marbles, from their textures ---------------------------------------------------------------------------------
// (T: this pixel's place in the page in the white's texels, 840 to the metre: at 2 canvas pixels to the CSS px a texel
// is a pixel, and each slab takes its own place and its own turn in the block at whole texels)
vec2 T;
vec2 T2;
// (rgb: the slab's marble; a: the slab's own number, for its tone)
vec4 carraraAt(vec2 sid) {
  vec4 r = rnd(sid * vec2(1.0, 7.0) + 3.0);
  vec4 r2 = rnd(sid.yx * vec2(3.0, 1.0) + vec2(41.0, 9.0));
  vec2 t = r2.x > 0.5 ? T.yx : T;
  t = t * (step(0.5, r2.yz) * 2.0 - 1.0) + floor(r.xy * 2048.0);
  return vec4(textureLod(uCarrara, t / 2048.0, uLod).rgb, r2.w);
}
vec3 greenAt(float seed) { return textureLod(uGreen, (T2 + floor(seed * vec2(131.0, 57.0))) / 1024.0, uLod).rgb; }
vec3 redAt(float seed) { return textureLod(uRed, (T2 + floor(seed * vec2(89.0, 151.0))) / 1024.0, uLod).rgb; }
float sdBox(vec2 p, vec2 a, vec2 b) { vec2 c = 0.5 * (a + b), h = 0.5 * (b - a); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// --- the cladding: albedo and relief (metres out of the wall) at a place on the wall --------------------------------------
// p: metres from the window's left, metres down from the gallery's top. px: metres a canvas pixel covers.
struct Wall { vec3 alb; float h; float occ; vec3 white; };
// The wall's foot, under the last tier's closing courses (fourth round, October 7, 2026: the tiers ran on and the
// marble went out through a grey). A dado of the white alone, in the wall's own courses (wallAt); a base course of
// the white standing a finger proud of it, its head chamfered back; and under that course's foot the plinth the
// cathedral stands on, of the green long in the weather. That foot is the one line down here: the white over it,
// the green under it, from one edge of the window to the other. q: metres under the plinth's top (from -BASE_H).
Wall footAt(Wall W, vec2 p, float q, float px, bool tex) {
  if (q < 0.0) {
    float bx = p.x + 0.37;
    float be = min(fract(bx / 1.74), 1.0 - fract(bx / 1.74)) * 1.74;
    float bj = 1.0 - smoothstep(0.0012, 0.003 + px, be);
    vec3 wb = vec3(0.7);
    if (tex) {
      vec4 slab = carraraAt(vec2(floor(bx / 1.74), 977.0));
      wb = slab.rgb * (0.975 + 0.06 * slab.a) * (0.98 + 0.04 * nz(vec2(p.x * 11.0, p.y * 0.45)).r);
    }
    W.alb = wb * (1.0 - 0.08 * bj);
    W.white = W.alb;
    W.h = 0.022 * smoothstep(-BASE_H, -BASE_H + 0.03, q);
    return W;
  }
  float crs = floor(q / 0.46);
  float gx = p.x + hash11(crs * 5.1 + 2.0) * 3.0;
  float glen = 1.5 + 0.5 * hash11(crs * 2.3 + 0.4);
  float ge = min(min(fract(gx / glen), 1.0 - fract(gx / glen)) * glen, min(fract(q / 0.46), 1.0 - fract(q / 0.46)) * 0.46);
  float gj = 1.0 - smoothstep(0.0015, 0.0035 + px, ge);
  vec3 g = PLINTH_C;
  if (tex) {
    vec2 gid = vec2(floor(gx / glen), crs);
    g = mix(greenAt(13.0 + gid.x * 3.0 + gid.y), PLINTH_C, 0.62) * (0.93 + 0.14 * rnd(gid + 40.0).x);
    g *= 0.96 + 0.08 * nz(vec2(p.x * 9.0, p.y * 0.5)).g;
  }
  // (its joints are drawn and not cut: a joint's lip would catch the sky, and nothing of the plinth may come near the inks' mark)
  W.alb = g * (1.0 - 0.4 * gj);
  W.white = W.alb;
  W.h = 0.022;
  return W;
}
Wall wallAt(vec2 p, float px, bool tex) {
  Wall W;
  W.occ = 1.0;
  float pier = uPier / PPM;
  // slabs of white: courses 0.64 m high, joints every 1.1 to 1.9 m
  float row = floor(p.y / 0.64);
  float sx = p.x + hash11(row * 3.7) * 4.0;
  float sl = 1.15 + 0.75 * hash11(row * 1.3 + 0.7);
  vec2 sid = vec2(floor(sx / sl), row);
  float je = min(min(fract(sx / sl), 1.0 - fract(sx / sl)) * sl, min(fract(p.y / 0.64), 1.0 - fract(p.y / 0.64)) * 0.64);
  float joint = 1.0 - smoothstep(0.0012, 0.003 + px, je);
  // (the dado at the wall's foot, and what is under it: its joints are tight and hold no dirt, so that the white's
  // darkest there, as the light falls, is still light enough for the rail's dark ink)
  float low = step((uFoot - uYc) / PPM + FOOT_HAND + 0.34, p.y);
  vec3 white = vec3(0.7);
  if (tex) {
    vec4 slab = carraraAt(sid);
    white = slab.rgb;
    // each slab its own tone; a faint warm skin where the weather has lain on it; dirt gathered along the joints
    white *= 0.955 + 0.085 * slab.a;
    vec4 broad = nz(p * 0.33 + 5.0);
    vec4 down = nz(vec2(p.x * 2.6, p.y * 0.16));
    white *= mix(vec3(1.0), vec3(1.0, 0.975, 0.935), smoothstep(0.38, 0.7, broad.r));
    float runs = down.g * broad.b;
    white = mix(white, vec3(0.44, 0.43, 0.41), mix(0.34, 0.12, low) * smoothstep(0.25, 0.42, runs));
    white *= 1.0 - mix(0.07, 0.02, low) * (1.0 - smoothstep(0.0, 0.035, je));
    // the rain's wash down the face
    white *= 0.97 + 0.06 * nz(vec2(p.x * 11.0, p.y * 0.45)).r;
  }
  // (the joints are fine and not deep: the rail's words lie across them, and keep 4.5:1 on a joint in the shade)
  W.alb = white * (1.0 - mix(0.22, 0.08, low) * joint);
  W.white = W.alb;
  W.h = -0.0015 * joint * (1.0 - low);
  float x = p.x - pier;
  // Behind the gallery (_florence-gallery.ts; after the photograph cited there): through the arches a field of the
  // green with a red course at its foot; between the corbels a white slab in a green border with a roundel inlaid in
  // it, each bay its own; plain white behind the sill.
  if (uGallery > 0.5 && p.y < G_FOOT) {
    float aa = px * 0.75;
    float xb = x - G_LEAD;
    if (xb < 0.5 * CP - 0.5 * CW) return W;            // left of the gallery's start (off the window)
    if (p.y < G_ARCH) return W;
    if (p.y < G_ABA) {
      // (under the vault: darkest at its head, the light coming in from below and in front)
      W.occ = 0.34 + 0.3 * smoothstep(G_ARCH, G_ABA, p.y);
      if (tex) W.alb = p.y > G_ABA - 0.07 ? redAt(6.0) * 0.9 : greenAt(8.0);
      float e = abs(p.y - (G_ABA - 0.07));
      W.h = -0.002 * (1.0 - smoothstep(0.0, 0.003, e));
      return W;
    }
    if (p.y < G_COR || p.y > G_SILL) return W;
    float bay = floor((xb - 0.5 * CP) / CP);
    vec2 q = vec2(xb - (bay + 1.0) * CP, p.y - 0.5 * (G_COR + G_SILL));   // from the middle of the slab between two corbels
    vec2 hs = vec2(0.5 * (CP - CW) - 0.012, 0.5 * (G_SILL - G_COR) - 0.03);
    float d = max(abs(q.x) - hs.x, abs(q.y) - hs.y);
    float inS = 1.0 - smoothstep(-aa, aa, d);                 // the green border's outer edge
    float inF = 1.0 - smoothstep(-aa, aa, d + 0.036);         // the white field
    W.occ = 0.62 + 0.3 * smoothstep(0.0, 0.11, 0.5 * (CP - CW) - abs(q.x)) * smoothstep(0.0, 0.2, p.y - G_COR);
    W.h = -0.002 * inS * (1.0 - inF);
    if (!tex) return W;
    vec3 c = W.alb;
    vec3 g = greenAt(11.0 + bay);
    // (an end bay's inlay is of the paler green: END_GREEN)
    if ((bay + 1.0) * CP + G_LEAD < uEnd) g = mix(g, END_GREEN, END_MIX);
    c = mix(c, g, inS);
    c = mix(c, W.alb, inF);
    // the roundel: 0.125 m in radius, green in white; its figure by the bay
    float r = length(q), R = 0.125;
    if (r < R + aa) {
      float inR = 1.0 - smoothstep(-aa, aa, r - R);
      float kind = mod(bay, 4.0);
      float fig = 0.0;       // 1: green
      if (kind < 0.5) {
        // chequers
        vec2 k = floor((q + R) / (R / 3.5));
        vec2 f = abs(fract((q + R) / (R / 3.5)) - 0.5) * (R / 3.5);
        fig = mod(k.x + k.y, 2.0) > 0.5 ? 1.0 : 0.0;
        fig = mix(fig, 0.5, smoothstep(0.5 * (R / 3.5) - 2.0 * aa, 0.5 * (R / 3.5), max(f.x, f.y)));
      } else if (kind < 1.5) {
        // a rosette: eight petals round a boss, in a green ring
        float an = atan(q.y, q.x);
        float pet = abs(fract(an / 6.2832 * 8.0) - 0.5) * 2.0;
        float lim = (R * 0.86 - r) / (R * 0.5);
        fig = 1.0 - smoothstep(-aa / (R * 0.4), aa / (R * 0.4), lim - pet * 0.9);
        fig = max(fig, 1.0 - smoothstep(-aa, aa, R * 0.86 - r));
        fig = mix(fig, 1.0, 1.0 - smoothstep(-aa, aa, r - R * 0.2));
        fig = mix(fig, 0.0, 1.0 - smoothstep(-aa, aa, r - R * 0.09));
      } else if (kind < 2.5) {
        // a wheel: a green ring, six spokes, a hub
        float an = atan(q.y, q.x);
        float sp = abs(fract(an / 6.2832 * 6.0) - 0.5) * 6.2832 / 6.0 * r;
        fig = 1.0 - smoothstep(-aa, aa, abs(r - R * 0.72) - R * 0.1);
        fig = max(fig, (1.0 - smoothstep(-aa, aa, sp - R * 0.07)) * step(r, R * 0.72));
        fig = max(fig, 1.0 - smoothstep(-aa, aa, r - R * 0.24));
      } else {
        // four lobes about a lozenge
        vec2 a = abs(q);
        float lobe = min(length(a - vec2(R * 0.46, 0.0)), length(a - vec2(0.0, R * 0.46))) - R * 0.3;
        fig = 1.0 - smoothstep(-aa, aa, lobe);
        fig = mix(fig, 0.0, 1.0 - smoothstep(-aa, aa, a.x + a.y - R * 0.2));
        fig = max(fig, 1.0 - smoothstep(-aa, aa, abs(r - R * 0.93) - R * 0.045));
      }
      c = mix(c, mix(W.alb, g, fig), inR * inF);
    }
    W.alb = c;
    return W;
  }
  float q0 = p.y - (uBase.x - uYc) / PPM;
  if (q0 >= -BASE_H) return footAt(W, p, q0, px, tex);
  if (p.x < uPlain / PPM) return W;   // (a window with no rail: the photographs' captions lie on the wall, which is the white alone)
  // a plain course under a label
  if (uBand.w > 0.5) {
    float y0 = (uBand.x - uYc) / PPM, y1 = (uBand.y - uYc) / PPM;
    if (p.y > y0 && p.y < y1) {
      float e = min(p.y - y0, y1 - p.y);
      W.h += 0.006 * (1.0 - smoothstep(0.0, 0.03, e));
      return W;
    }
  }
  // (a plain hand of white between the sill and the first photograph's head)
  if (uGallery > 0.5 && p.y < uHand) return W;
  float y = p.y - (uGallery > 0.5 ? G_FOOT : 0.0);
  // Tiers of upright panels, set out to the page so that the green and the red lie where no photograph hangs: one
  // tier from under the gallery to the plain course under the label (its closing courses in the hand of marble over
  // that course), one from there to just under the last photograph (its closing courses under it), then tiers of 3.9 m.
  float base = uGallery > 0.5 ? G_FOOT : 0.0;
  float top = 0.0, th = 3.9, dv = 0.34;
  // (the two tiers set out to the page begin behind the sill and behind the label's course: their panels' top borders
  // would lie just under the photographs' heads and show as dashes in the gutters; the tiers in the open have theirs)
  float aTop = -0.1;
  float yf = (uFoot - uYc) / PPM - base + FOOT_HAND;
  float ty;
  if (uBand.w > 0.5 && y < (uBand.x - uYc) / PPM - base) { th = (uBand.x - uYc) / PPM - base - top; dv = 0.15; ty = y - top; }
  else if (y < yf + 0.34) { if (uBand.w > 0.5) top = (uBand.y - uYc) / PPM - base; th = yf + 0.34 - top; ty = y - top; }
  else return W;   // (the dado at the wall's foot: the white alone, in the wall's own courses; under it footAt())
  if (th < 0.8) return W;
  // between tiers: a red course, a white roll, a green course (over the label's course: the roll and the green alone)
  if (ty > th - dv) {
    float q = ty - (th - dv);
    if (dv < 0.2) {
      if (q < 0.05) { float r = (q - 0.025) / 0.025; W.h += 0.012 * sqrt(max(0.0, 1.0 - r * r)); }
      else if (q < 0.125) { if (tex) W.alb = greenAt(5.0); W.h = 0.002; }
    } else if (q < 0.11) { if (tex) W.alb = redAt(2.0); W.h = 0.002; }
    else if (q < 0.2) { float r = (q - 0.155) / 0.045; W.h += 0.02 * sqrt(max(0.0, 1.0 - r * r)); }
    else if (q < 0.31) { if (tex) W.alb = greenAt(5.0); W.h = 0.002; }
    return W;
  }
  // a panel: a slim green border, the white field set a little back, a fine green line inside it, a red flower at its
  // heart. The panels are set out from the gallery over them, two of its bays to a panel: a white stile stands under
  // every second corbel (uPanel says which), from one edge of the window to the other.
  const float PM = 1.24, ST = 0.2, BW = 0.05;
  float mx = mod(x - uPanel, PM);
  vec2 a = vec2(ST, aTop), b = vec2(PM, th - dv - 0.012);
  vec2 pp = vec2(mx, ty);
  float d = sdBox(pp, a, b);
  float aa = px * 0.75;
  float inP = 1.0 - smoothstep(-aa, aa, d);
  float inF = 1.0 - smoothstep(-aa, aa, d + BW);
  float hgt = mix(W.h, -0.003, inP);
  hgt = mix(hgt, -0.012 - 0.0015 * joint, smoothstep(BW, BW + 0.025, -d));
  W.h = hgt;
  if (!tex) return W;
  float line = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(d + 0.17));
  vec3 c = W.alb;
  if ((inP > 0.0 && inF < 1.0) || line > 0.0) {
    // (out in the weather under the gallery's shelter the green has gone paler than the gallery's own)
    vec3 g = mix(greenAt(7.0), vec3(0.30, 0.31, 0.27), 0.42);
    c = mix(c, g, inP);
    c = mix(c, W.alb, inF);
    c = mix(c, g, line * 0.8);
  }
  // dirt lodged where the field is set back, under its top edge and in its corners
  c *= 1.0 - 0.2 * inF * (1.0 - smoothstep(BW, BW + 0.07, -d)) * (0.5 + 0.5 * nz(p * 14.0).a);
  vec2 fc = pp - 0.5 * (a + b);
  float fl = min(min(length(fc - vec2(0.05, 0.0)), length(fc + vec2(0.05, 0.0))), min(length(fc - vec2(0.0, 0.05)), length(fc + vec2(0.0, 0.05)))) - 0.045;
  if (fl < aa) c = mix(c, redAt(4.0), (1.0 - smoothstep(-aa, aa, fl)));
  W.alb = c;
  return W;
}

void main() {
  vec2 XY = vec2(gl_FragCoord.x / uPx, (uRes.y - gl_FragCoord.y) / uPx + uTop);
  if (XY.y < uYc) { o = vec4(0.0); return; }       // over the gallery's top: the far view
  T = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * (2.0 / uPx);
  T2 = T + vec2(0.0, uTexY.y);
  T.y += uTexY.x;
  float px = 1.0 / (PPM * uPx);
  float shade = smoothstep(-uShade.z, uShade.z, XY.y - (uShade.x + uShade.y * XY.x));
  vec3 L = uSunW;
  vec2 wp = vec2(XY.x / PPM, (XY.y - uYc) / PPM);
  Wall w0 = wallAt(wp, px, true);
  float h0 = w0.h;
  // (the wall's frame: x right, y up, z into the wall; its face looks at the eye: -z. The relief's slope is read
  // from the neighbouring pixels: a canvas pixel is px metres of wall)
  vec3 nw = normalize(vec3(-dFdx(h0) / px, -dFdy(h0) / px, -1.0));
  float occ = w0.occ;
  float sun = 1.0;
  float below = wp.y - G_FOOT;
  if (uGallery > 0.5 && wp.x > uPier / PPM - 0.3 && below < 0.9) {
    // what the gallery throws on the wall behind and under it
    sun = galSun(vec3(wp.x - uPier / PPM, -wp.y, 0.0));
    if (below > 0.0) occ *= 0.84 + 0.16 * smoothstep(0.0, 0.06, below);
    // grime where the wet stays under the sill, and its faint runs down the first hand of the marble
    w0.alb *= 1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.05, below)) * step(0.0, below);
  }
  // what stands a little proud shades what is set back beside it, away from the sun (not looked for in the piazza's
  // full shade, where no sun is left to be kept off: the foot of the wall is one reading of it cheaper)
  if (shade < 0.999 || below < 0.0) {
    float hs = wallAt(wp + vec2(L.x, -L.y) * 0.012 / max(-L.z, 0.2), px, false).h;
    sun *= 1.0 - 0.75 * smoothstep(0.002, 0.008, hs - h0);
  }
  vec3 c = lightOn(w0.alb, nw, sun, shade, occ);
  bool behind = uGallery > 0.5 && below < 0.0;
  bool endW = behind && wp.x - uPier / PPM < uEnd;
  if (behind && wp.x > uPier / PPM) c += w0.alb * NEAR_WB * FILL_C * occ * (0.45 + 0.55 * (1.0 - sun) + (endW ? END_FILL * (1.0 - sun) : 0.0));
  // The wall's foot. The light falls down the dado (its rate nothing at the dado's head and at the plinth's top), the
  // white no darker than the inks' dark side needs; it falls on down the plinth, all of which is under their mark,
  // to nothing: the plinth's green and its joints are black (uBase.w) a little over where the wall that follows is
  // whole under it (uBase.y), and only from there does that black go, so the next wall is found in the dark by its
  // own light and no stone of one building is ever seen through the other's (October 9, 2026). The same from one
  // edge of the window to the other: nothing here is for the rail's column alone.
  float dado = uFoot + (FOOT_HAND + 0.34) * PPM;
  float fall = smoothstep(dado, uBase.x, XY.y);
  float deep = clamp((XY.y - uBase.x) / max(uBase.w - uBase.x, 1.0), 0.0, 1.0);
  float left = pow(1.0 - deep, DEEP_P);
  c *= mix(1.0, FALL_K, fall) * left;
  vec3 e = tone(c) * smoothstep(0.0, 0.02, left);
  if (behind) { if (endW) e = rest(e); }
  else if (XY.y < dado) e = quiet(e, XY.x);
  vec4 col = vec4(e, 1.0);
  col.rgb += (hash12(gl_FragCoord.xy) - 0.5) / 255.0 * smoothstep(0.0, 0.02, left);
  o = col * (1.0 - smoothstep(uBase.y, uBase.z, XY.y));
}`;

// --- the gallery ------------------------------------------------------------------------------------------------------------
export const GAL_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aPos;      // the gallery's frame: x along the wall from its start, y up from its top, z into the wall from the wall plane
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;       // metres on the stone's face
layout(location = 3) in vec3 aMat;      // the material, the stone's own number, how open the place is to the sky
layout(location = 4) in vec2 aJoint;    // how far (m) to the stone's two nearest joints
uniform mat4 uProj;
out vec3 vPos;
out vec3 vNrm;
out vec2 vUv;
flat out float vMat;
flat out float vSeed;
out float vOcc;
out vec2 vJoint;
void main() {
  vPos = aPos; vNrm = aNrm; vUv = aUv; vMat = aMat.x; vSeed = aMat.y; vOcc = aMat.z; vJoint = aJoint;
  gl_Position = uProj * vec4(aPos, 1.0);
}`;

export const GAL_DEPTH_FS = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
void main() { o = vec4(1.0); }`;

/** Materials of the gallery's stones (the shader's branches): _florence-gallery.ts's GMAT. */
export const GAL_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos;
in vec3 vNrm;
in vec2 vUv;
flat in float vMat;
flat in float vSeed;
in float vOcc;
in vec2 vJoint;
out vec4 o;
${LOOKUP}
${TONE}
${GAL_CONST}
uniform vec3 uSunW;
uniform sampler2D uCarrara;
uniform sampler2D uGreen;
uniform sampler2D uRed;
uniform mat4 uGalLight;
uniform sampler2DShadow uGalShadow;
uniform vec2 uGalShadowPx;
${NEAR_LIGHT}
${QUIET}
float tri(vec2 p, vec2 a, vec2 b, vec2 c) {
  // signed distance to a triangle (negative inside)
  vec2 e0 = b - a, e1 = c - b, e2 = a - c;
  vec2 v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
void main() {
  // (an end bay's stone: its material's number is 8 more)
  bool endS = vMat > 7.5;
  float mat = endS ? vMat - 8.0 : vMat;
  vec3 N = normalize(vNrm);
  float fw = max(max(fwidth(vUv.x), fwidth(vUv.y)), 1e-5);
  float sd = mod(vSeed, 4096.0);
  vec4 r = rnd(vec2(mod(sd, 64.0) * 3.0 + 1.0, floor(sd / 64.0) * 5.0 + 2.0));
  vec4 r2 = rnd(vec2(floor(sd / 64.0) * 7.0 + 11.0, mod(sd, 64.0) * 9.0 + 4.0));
  // the stone: its own place and turn in the block (the marble's texture, 1,100 texels to the metre here, so that the
  // stone nearest the eye is still a texel to the pixel)
  float th = r.z * 6.2832;
  vec2 mu = mat2(cos(th), -sin(th), sin(th), cos(th)) * vUv + r.xy * 9.0;
  vec3 alb;
  float up = max(N.y, 0.0), down = max(-N.y, 0.0), front = max(-N.z, 0.0);
  bool red = mat == 1.0;
  if (red) {
    // the red: a flesh-red clouded paler, as the abaci and the cornice are
    vec3 rd = texture(uRed, mu * (1100.0 / 1024.0)).rgb;
    // (the abaci's and the cornice's red is deeper than the wall's courses, clouded with cream)
    alb = rd * vec3(0.60, 0.50, 0.52);
    alb = mix(alb, vec3(0.50, 0.40, 0.33), 0.5 * smoothstep(0.50, 0.66, nz(mu * 3.1).g) * (0.4 + 0.6 * r.w));
    if (endS) alb = mix(alb, END_RED, END_MIX_R);
  } else {
    alb = texture(uCarrara, mu * (1100.0 / 2048.0)).rgb;
    // (at arm's length the veining tells more than it does across the wall)
    float v = clamp(dot(alb, vec3(0.3333)) / 0.79, 0.0, 1.1);
    alb *= mix(1.0, v * v, 0.85);
  }
  // each stone its own tone, and its own share of the weather
  alb *= 0.86 + 0.20 * r.w;
  alb *= mix(vec3(1.0), vec3(1.0, 0.965, 0.90), r2.w * (red ? 0.0 : 1.0));
  float wet = 0.3 + 0.7 * r2.x;                   // how much this stone has taken
  vec3 P = vPos;
  // the warm skin (oxalate) where the rain does not wash
  vec4 n1 = nz(vUv * 2.3 + r.xy * 31.0);
  alb *= mix(vec3(1.0), vec3(1.0, 0.955, 0.875), (0.35 + 0.65 * smoothstep(0.35, 0.65, n1.r)) * wet * (red ? 0.3 : 1.0));
  // rain's grey runs down the upright faces from the ledge over them, each stone's its own
  vec4 n2 = nz(vec2(P.x * 9.0 + r2.y * 40.0, P.y * 1.3 + P.z * 1.1));
  vec4 n3 = nz(vec2(P.x * 19.0 + r2.z * 17.0, P.y * 3.1 + 4.0 + P.z * 2.0));
  float streak = 0.6 * n2.r + 0.4 * n3.g;
  float upright = 1.0 - smoothstep(0.3, 0.7, abs(N.y));
  float flat_ = smoothstep(0.75, 0.97, max(abs(N.z), abs(N.x)));     // an upright face that is flat, not a roll
  alb = mix(alb, vec3(0.30, 0.285, 0.26), 0.42 * smoothstep(0.54 - 0.12 * wet, 0.66 - 0.12 * wet, streak) * upright * (0.3 + 0.7 * flat_) * (0.4 + 0.6 * wet));
  // what drips from the ledge over a face: dark at the face's head, in runs, fading down it
  float head = mat == 3.0 ? (G_ABA - G_ARCH) - vUv.y : mat == 2.0 ? vUv.y : vUv.y;
  float drip = exp(-max(head, 0.0) / 0.09) * upright;
  vec4 n6 = nz(vec2(P.x * 13.0 + r2.y * 9.0, P.y * 2.5 + P.z * 3.0));
  alb = mix(alb, vec3(0.19, 0.18, 0.155), 0.6 * drip * flat_ * smoothstep(0.42, 0.62, 0.7 * n6.r + 0.3 * n3.r + 0.25 * (wet - 0.5)));
  // dust and lichen on what looks up; grime on what looks down; crust in the sheltered corners
  vec4 n4 = nz(P.xz * 3.0 + r.xy * 13.0);
  vec4 n5 = nz(P.xz * 14.0 + 3.0);
  alb = mix(alb, vec3(0.36, 0.335, 0.29), smoothstep(0.5, 0.9, up) * (0.22 + 0.5 * smoothstep(0.42, 0.62, n4.r)));
  alb = mix(alb, vec3(0.19, 0.185, 0.115), 0.55 * smoothstep(0.5, 0.9, up) * smoothstep(0.60, 0.68, n5.g + 0.15 * (n4.b - 0.5)));
  alb = mix(alb, vec3(0.23, 0.215, 0.19), smoothstep(0.4, 0.9, down) * (0.35 + 0.3 * n4.g));
  float shelter = 1.0 - vOcc;
  alb = mix(alb, vec3(0.14, 0.13, 0.115), clamp(shelter * 1.25 - 0.3, 0.0, 1.0) * (0.25 + 0.75 * smoothstep(0.40, 0.56, n3.b + 0.3 * (n1.g - 0.5))) * (0.45 + 0.55 * wet));
  float occ = vOcc;
  // --- what is cut in the stone's face ---
  if (mat == 2.0) {
    // a corbel's cheek: two sunk squares to a tier (vUv: x out from the wall, y down from the tier's head; aux in the seed's hundreds)
    float proj = vJoint.x;                       // how far this tier stands out
    vec2 q = vec2(vUv.x, vUv.y);
    float wsq = min(0.105, 0.5 * proj - 0.035);
    for (int k = 0; k < 2; k++) {
      vec2 c0 = vec2(proj - 0.03 - wsq * (0.5 + float(k)) - 0.012 * float(k), 0.022 + 0.5 * wsq + 0.004);
      vec2 d2 = abs(q - c0) - vec2(0.5 * wsq - 0.008);
      float d = max(d2.x, d2.y);
      float inside = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d);
      // the sunk field, its bevel: the upper and the sunward edges in their own shade, the others lit
      float bev = (1.0 - smoothstep(0.0, 0.007, -d)) * inside;
      vec2 g = d2.x > d2.y ? vec2(sign(q.x - c0.x), 0.0) : vec2(0.0, sign(q.y - c0.y));
      // (the cheek's own frame: u out from the wall, v down)
      vec3 nb = normalize(N + 0.9 * bev * (vec3(0.0, g.y, 0.0) + vec3(0.0, 0.0, g.x)));
      N = mix(N, nb, inside);
      alb *= 1.0 - 0.16 * inside * (1.0 - bev);
      occ *= 1.0 - 0.25 * inside;
    }
  } else if (mat == 3.0) {
    // the arcade's face: sunk triangles of the green in the spandrels and in each cusp (vUv: x from the bay's middle, y up from the abaci's tops)
    vec2 q = vec2(abs(vUv.x), vUv.y);
    float hw = 0.5 * CP;
    float top = G_ABA - G_ARCH;
    float d1 = tri(q, vec2(hw - 0.036, top - 0.036), vec2(hw - 0.036, top - 0.165), vec2(0.165, top - 0.036));
    float d2 = tri(q, vec2(0.148, 0.262), vec2(0.186, 0.252), vec2(0.166, 0.300));
    float d = min(d1, d2);
    float inside = 1.0 - smoothstep(-0.5 * fw, 0.5 * fw, d);
    // (sunk a finger deep: the edges toward the sun throw their shade into it)
    vec3 g = texture(uGreen, mu * (1100.0 / 1024.0)).rgb;
    g = endS ? mix(g, END_GREEN, END_MIX) : g * 0.42;
    alb = mix(alb, g, inside);
    alb *= 1.0 - (endS ? 0.3 : 0.55) * inside * (1.0 - smoothstep(0.0, 0.012, -d));
    occ *= 1.0 - 0.4 * inside;
    // a fine quirk round the arch's head and the frame
    float fr = min(top - 0.012 - q.y, hw - 0.012 - q.x);
    alb *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.003 + fw, abs(fr)));
  } else if (mat == 4.0) {
    // the walk's floor: flags, worn and dusty, their joints running out to the edge
    float jx = abs(fract(vUv.x / 0.62) - 0.5) * 0.62;
    alb = mix(alb, vec3(0.33, 0.31, 0.27), 0.45 + 0.3 * n4.r);
    alb *= 1.0 - 0.5 * (1.0 - smoothstep(0.002, 0.004 + fw, 0.31 - jx));
  }
  // the joints between stones: fine, dark, a little open where the weather has worked
  vec2 jw = fwidth(vJoint);
  float jd = min(vJoint.x / max(jw.x, 1e-6), vJoint.y / max(jw.y, 1e-6));     // in pixels
  if (mat != 2.0) {
    float jm = min(vJoint.x, vJoint.y);
    alb *= (1.0 - 0.8 * (1.0 - smoothstep(0.7, 1.6, jd))) * (1.0 - 0.16 * exp(-jm / 0.012) * (0.4 + 0.6 * n3.a));
  }
  // --- the light ---
  float sun = galSun(P + N * 0.0025);
  vec3 c = lightOn(alb, N, sun, 0.0, occ) * 0.9;
  // what the sunlit stone round about throws back into the gallery's own shade
  float unlit = 1.0 - sun * step(0.0, dot(N, uSunW));
  if (endS) occ = mix(occ, 1.0, 0.3);
  c += alb * NEAR_WB * FILL_C * occ * (0.22 + 0.78 * unlit + (endS ? END_FILL * unlit : 0.0));
  c = tone(max(c, 0.0));
  if (endS) c = rest(c);
  c += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

/** ?fgrid: a chequer of single canvas pixels (seen at 1:1 it is black and white where a canvas pixel is a screen pixel, grey where it is not). */
export const GRID_FS = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
void main() { o = vec4(vec3(mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0)), 1.0); }`;

/**
 * The far cathedral in a canvas of its own (_florence-view.ts, October 8, 2026): after its stone is drawn with the
 * alpha left alone, one quad at the far plane, passed only where something nearer has been drawn (the depth test is
 * each sample's own), writes alpha 1 there and nothing else. An edge then goes out as its share of the pixel,
 * colour and alpha alike, and lies over the sky's canvas as it lay over the sky.
 */
export const COVER_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 1.0, 1.0); }`;
export const COVER_FS = /* glsl */ `#version 300 es
precision mediump float;
out vec4 o;
void main() { o = vec4(0.0, 0.0, 0.0, 1.0); }`;
