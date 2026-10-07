// Shaders for Florence's ground (_florence-view.ts). Five programs on one canvas:
//
//   SKY     the February afternoon at infinity: deep blue paling to the horizon, the far hills in haze, thin cirrus low
//           in the sky drifting on its own clock.
//   FAR     the cathedral from the bell tower (_florence-mesh.ts): every material drawn per pixel from the surface's
//           own coordinates in metres (terracotta in courses, marble in blocks with its joints and its weather, the
//           drum's panelling and inlay, glass, gilt), lit by that minute's sun with the shadow map's cast shadows, the
//           sky's light in the shade, haze by distance.
//   DEPTH   the same triangles from the sun, once, for the shadow map.
//   FOLK    the visitors on the lantern's gallery, a small upright card each, drawn as a figure.
//   NEAR    the south flank at wall scale, the room's own camera (_elevator.ts): the gallery that crowns the aisle
//           wall (a slab on stepped corbels, traced ray by ray with its own shadows), and under it the cladding in its
//           three marbles, page-anchored, in the sun at the head and in the piazza's shade toward the foot.
//
// Colours are worked in linear light and go out through one curve (tone()).

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`;

const NOISE = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s / 0.9375; }
float fbm2(vec2 p) { return (0.6 * vnoise(p) + 0.4 * vnoise(p * 2.1 + 7.3)); }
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
export const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
${NOISE}
uniform vec2 uRes;
uniform float uPx;
uniform float uTop;     // the canvas's top in the window, CSS px
uniform float uHoriz;   // the row of the eye's level in the window, CSS px
uniform float uF;       // the far lens, CSS px
uniform float uCx;      // the dome's axis in the window, CSS px
uniform float uTime;
vec3 s8(float r, float g, float b) { return vec3(r, g, b) / 255.0; }
vec3 skyAt(float te) {
  // (frame -004's sky, top to horizon: a deep blue that goes toward teal, then pales and warms a little in the haze)
  if (te > 0.4) return mix(s8(1.0, 60.0, 117.0), s8(0.0, 47.0, 105.0), smoothstep(0.4, 0.62, te));
  if (te > 0.22) return mix(s8(8.0, 72.0, 123.0), s8(1.0, 60.0, 117.0), (te - 0.22) / 0.18);
  if (te > 0.11) return mix(s8(28.0, 87.0, 130.0), s8(8.0, 72.0, 123.0), (te - 0.11) / 0.11);
  if (te > 0.05) return mix(s8(56.0, 101.0, 133.0), s8(28.0, 87.0, 130.0), (te - 0.05) / 0.06);
  return mix(s8(84.0, 115.0, 136.0), s8(56.0, 101.0, 133.0), clamp(te / 0.05, 0.0, 1.0));
}
// a range's skyline: broad shoulders, a few summits, small breaks along the crest
float ridge(float b, float i) {
  float h0 = i < 0.5 ? 0.05 : i < 1.5 ? 0.038 : i < 2.5 ? 0.027 : 0.016;
  float am = i < 0.5 ? 0.075 : i < 1.5 ? 0.06 : i < 2.5 ? 0.046 : 0.03;
  float fr = i < 0.5 ? 1.25 : i < 1.5 ? 2.1 : i < 2.5 ? 3.4 : 5.6;
  float q = b * fr + i * 7.7;
  float n = 0.52 * vnoise(vec2(q, i * 3.1)) + 0.27 * vnoise(vec2(q * 2.3, i * 3.1 + 1.7)) + 0.13 * vnoise(vec2(q * 5.1, i * 3.1 + 3.1)) + 0.08 * vnoise(vec2(q * 13.0, i * 3.1 + 5.1));
  return h0 + am * (n - 0.42);
}
void main() {
  float X = gl_FragCoord.x / uPx;
  float Y = (uRes.y - gl_FragCoord.y) / uPx + uTop;
  float te = (uHoriz - Y) / uF;
  float ta = (X - uCx) / uF;
  vec3 c = skyAt(te);
  // thin cirrus low in the sky, lit warm by the low sun: fibres combed along the wind, in loose skeins
  if (te > 0.04 && te < 0.3) {
    float drift = uTime * 0.004;
    vec2 p = vec2(ta * 3.4 + drift, te * 11.0);
    vec2 w = vec2(fbm(p * 0.55 + 3.1), fbm(p * 0.55 + 11.7)) - 0.5;
    float skein = smoothstep(0.5, 0.72, fbm(vec2(p.x * 0.6 + w.x * 1.1 + p.y * 0.5, p.y * 1.15 + w.y * 0.9) + 1.3));
    vec2 f = vec2(p.x * 1.1 + w.x * 3.0 + p.y * 2.6, p.y * 10.0 + w.y * 6.0 - p.x * 1.6);
    float fib = fbm(f);
    float fine = vnoise(f * vec2(3.5, 5.0) + 9.0);
    float low = smoothstep(0.04, 0.085, te) * (1.0 - smoothstep(0.16, 0.3, te));
    float a = skein * smoothstep(0.36, 0.72, fib) * (0.55 + 0.45 * fine) * 0.46 * low;
    c = mix(c, mix(s8(214.0, 200.0, 192.0), s8(230.0, 228.0, 226.0), smoothstep(0.04, 0.16, te)), a);
  }
  // the far hills, four ranges in the haze, each nearer one a tone deeper (dusk-blue at this bearing, as -004 has
  // them), mist lying in the valleys between; under them the plain, where the town is lost in the haze
  float px = 2.0 / (uF * uPx);
  if (te < 0.11) {
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float top = ridge(ta, fi);
    float k = 1.0 - smoothstep(-px, px, te - top);
    vec3 tn = i == 0 ? s8(84.0, 113.0, 134.0) : i == 1 ? s8(66.0, 96.0, 119.0) : i == 2 ? s8(50.0, 79.0, 102.0) : s8(37.0, 62.0, 84.0);
    // its woods and fields barely told apart; the sun on the shoulders turned to it; paling into the mist at its foot
    float rel = fbm(vec2(ta * (26.0 + 20.0 * fi), te * 150.0 + fi * 9.0));
    tn *= 0.9 + 0.2 * rel;
    tn += vec3(0.035, 0.028, 0.012) * smoothstep(0.5, 0.8, rel) * (0.4 + 0.2 * fi);
    float nextTop = i < 3 ? ridge(ta, fi + 1.0) : -0.004;
    tn = mix(tn, s8(84.0, 112.0, 131.0), 0.62 * smoothstep(top - 0.006, nextTop - 0.004, te) * (1.0 - 0.2 * fi));
    c = mix(c, tn, k);
  }
  float fall = smoothstep(0.004, -0.03, te);
  vec3 plain = mix(s8(80.0, 104.0, 121.0), s8(44.0, 68.0, 90.0), smoothstep(-0.01, -0.15, te));
  // (no roof or street is drawn: a grain, finer toward the hills, as a town's is from far)
  float town = vnoise(vec2(ta * 420.0, te * 900.0)) - 0.5;
  plain *= 1.0 + 0.07 * town * smoothstep(-0.12, -0.005, te) + 0.06 * (fbm(vec2(ta * 9.0, te * 60.0)) - 0.5);
  plain += vec3(0.02, 0.012, 0.0) * smoothstep(0.1, 0.4, town) * smoothstep(-0.1, -0.01, te);
  c = mix(c, plain, fall);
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
${NOISE}
${TONE}
${COVER}
uniform vec3 uSun;
uniform vec3 uEye;
uniform mat4 uLight;
uniform sampler2DShadow uShadow;
uniform float uShadowPx;

const vec3 WHITE = vec3(0.66, 0.60, 0.50);
const vec3 GREEN = vec3(0.022, 0.036, 0.030);
const vec3 PINK = vec3(0.46, 0.22, 0.16);
const vec3 STAIN = vec3(0.26, 0.24, 0.21);
const vec3 SOOT = vec3(0.06, 0.055, 0.05);

struct Surf { vec3 alb; vec2 bump; float spec; float occ; };

// white marble in blocks bw by bh (running bond), its joints, each block its own tone, grey weather running down it
vec3 marble(vec2 uv, vec2 size, float seed, float weather, float fw, out float joint) {
  float row = floor(uv.y / size.y);
  float ux = uv.x + 0.5 * size.x * mod(row, 2.0);
  vec2 id = vec2(floor(ux / size.x), row) + seed * 13.0;
  vec2 f = vec2(fract(ux / size.x), fract(uv.y / size.y));
  float e = min(min(f.x, 1.0 - f.x) * size.x, min(f.y, 1.0 - f.y) * size.y);
  joint = (1.0 - smoothstep(0.0, 0.014 + fw, e)) * (1.0 - smoothstep(0.02, 0.09, fw));
  vec3 c = WHITE * (0.88 + 0.2 * hash12(id));
  c = mix(c, vec3(0.66, 0.50, 0.34), 0.4 * step(0.86, hash12(id + 5.0)) * weather);
  float run = fbm(vec2(uv.x * 1.25 + seed * 1.7, uv.y * 0.11 + 3.1));
  float blot = fbm(uv * 0.42 + seed * 9.0);
  float st = clamp((run - 0.44) * 3.4 + (blot - 0.46) * 2.0 + 0.12, 0.0, 1.0) * weather;
  c = mix(c, STAIN, clamp(st, 0.0, 1.0) * 0.85);
  c = mix(c, SOOT, smoothstep(0.7, 1.05, st) * 0.75);
  // dirt lodged along the joints
  c *= 1.0 - 0.14 * weather * (1.0 - smoothstep(0.0, 0.07, e)) * (1.0 - smoothstep(0.02, 0.1, fw));
  return c * (1.0 - 0.5 * joint);
}
float boxd(vec2 p, vec2 a, vec2 b) { vec2 c = 0.5 * (a + b), h = 0.5 * (b - a); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
// a panel of white marble framed in green, a line of red inside it
vec3 panel(vec3 under, vec2 p, vec2 a, vec2 b, float fw) {
  float d = boxd(p, a, b);
  float w = min(0.3, (b.x - a.x) * 0.16);
  float in0 = 1.0 - smoothstep(-fw, fw, d);
  float in1 = 1.0 - smoothstep(-fw, fw, d + w);
  vec3 c = mix(under, GREEN * (0.9 + 0.5 * vnoise(p * 3.0)), in0);
  c = mix(c, WHITE * (0.95 + 0.07 * vnoise(p * 2.0 + 4.0)), in1);
  float pl = 1.0 - smoothstep(0.03, 0.03 + fw, abs(d + 2.1 * w));
  c = mix(c, PINK, pl * step(1.2, b.x - a.x) * 0.9 * (1.0 - smoothstep(0.03, 0.12, fw)));
  return c;
}
// the cladding of the body, seen far off: stiles and green-framed panels in tiers, a green and a red course between them
vec3 clad(vec2 uv, float fw, float seed) {
  float j;
  vec3 c = marble(uv, vec2(1.3, 0.7), seed, 0.45, fw, j);
  float TH = 4.7;
  float ty = mod(uv.y - 1.2, TH);
  float mx = mod(uv.x, 2.35);
  c = panel(c, vec2(mx, ty), vec2(0.38, 0.75), vec2(1.97, TH - 0.35), fw);
  float band = 1.0 - smoothstep(0.0, fw, abs(ty - 0.2) - 0.12);
  c = mix(c, GREEN, band);
  float band2 = 1.0 - smoothstep(0.0, fw, abs(ty - 0.5) - 0.07);
  c = mix(c, PINK, band2 * 0.85);
  return c;
}

void surface(out Surf s, float fw) {
  s.alb = WHITE; s.bump = vec2(0.0); s.spec = 0.0; s.occ = 1.0;
  vec2 uv = vUv;
  float mat = vMat, aux = vAux;
  if (mat == 0.0) {
    // terracotta in courses: each tile its own tone; the weather gathers high on the dome, beside the ribs and under
    // the openings; each course stands over the one below it
    const float CH = 0.36, TW = 0.34;
    float row = floor(uv.y / CH);
    float ux = uv.x + 0.5 * TW * mod(row, 2.0);
    vec2 f = vec2(fract(ux / TW), fract(uv.y / CH));
    vec2 id = vec2(floor(ux / TW), row) + aux * 37.0;
    float h = hash12(id), h2 = hash12(id + 7.7), h3 = hash12(id + 19.3);
    // (a kiln's batch runs through a stretch of a course; within it each tile a little its own)
    float batch = vnoise(vec2(ux * 0.7, row * 0.9) + aux * 5.0);
    vec3 c = mix(vec3(0.37, 0.100, 0.027), vec3(0.225, 0.051, 0.017), clamp(0.55 * smoothstep(0.2, 0.8, batch) + 0.38 * h + 0.25 * (hash11(row * 1.7 + aux * 3.1) - 0.5), 0.0, 1.0));
    if (h2 < 0.025) c = mix(c, vec3(0.50, 0.19, 0.075), 0.55);
    else if (h2 > 0.94) c = mix(c, vec3(0.10, 0.032, 0.018), 0.7);
    float up = aux < 8.0 ? uv.y / 42.4 : uv.y / 16.0;
    float hlf = aux < 8.0 ? (41.1 * cos(uv.y / 41.1) - 13.7) * 0.38268 : 4.3;
    float edge = exp(-(hlf - abs(uv.x)) / 1.3);
    float slow = fbm(uv * vec2(0.085, 0.06) + aux * 9.1) - 0.5;
    float fine = fbm(uv * vec2(0.42, 0.3) + aux * 2.1 + 5.0) - 0.5;
    float run = 0.0, hole = 0.0, rim = 0.0;
    if (aux < 8.0) {
      for (int q = 0; q < 3; q++) {
        float ft = q == 0 ? 0.3 : q == 1 ? 0.6 : 0.86;
        float cnt = q == 0 ? 3.0 : 2.0;
        float hf = q == 0 ? 9.74 : q == 1 ? 7.57 : 4.69;
        float v0 = ft * 42.4;
        float below = v0 - uv.y;
        if (below < -1.0 || below > 9.0) continue;
        float jn = clamp(floor((uv.x / (1.44 * hf) + 0.5) * cnt), 0.0, cnt - 1.0);
        float u0 = ((jn + 0.5) / cnt - 0.5) * 1.44 * hf;
        if (below > 0.3) run = max(run, exp(-pow((uv.x - u0) / 0.45, 2.0)) * (1.0 - below / 9.0));
        float d = length(uv - vec2(u0, v0));
        hole = max(hole, 1.0 - smoothstep(0.38 - fw, 0.38 + fw, d));
        rim = max(rim, (1.0 - smoothstep(0.7 - fw, 0.7 + fw, d)));
      }
    }
    float lich = clamp(slow * 2.6 + fine * 1.1 + 1.25 * pow(clamp(up, 0.0, 1.0), 1.3) + 0.55 * edge + 0.7 * run - 0.3, 0.0, 1.0);
    if (h3 < lich * 0.9) c = mix(c, h2 < 0.9 ? vec3(0.062, 0.032, 0.02) : vec3(0.11, 0.09, 0.055), 0.32 + 0.45 * hash12(id + 3.0));
    else c = mix(c, vec3(0.062, 0.032, 0.02), 0.45 * lich);
    float show = 1.0 - smoothstep(0.22, 0.6, fw / CH);
    float bed = 1.0 - smoothstep(0.0, 0.07, min(f.y, 1.0 - f.y));
    float gap = 1.0 - smoothstep(0.0, 0.05, min(f.x, 1.0 - f.x));
    float lip = smoothstep(0.05, 0.1, f.y) * (1.0 - smoothstep(0.14, 0.26, f.y));
    c *= mix(1.0, 0.42, show * bed) * mix(1.0, 0.62, show * gap) * (1.0 + 0.2 * show * lip);
    // a tile's own face: a little cupped, grittier toward its foot
    c *= 1.0 + show * 0.1 * (vnoise(vec2(ux, uv.y) * 22.0) - 0.5);
    s.bump = show * (vec2(h - 0.5, h3 - 0.5) * 0.16 + vec2(0.0, -0.22 * (f.y - 0.5)));
    // an opening: a collar of tile standing off the field, the hole dark
    c = mix(c, c * 1.12 + 0.02, rim * (1.0 - hole));
    c = mix(c, vec3(0.012, 0.009, 0.008), hole);
    s.alb = c;
    s.occ = 1.0 - 0.45 * edge;
    s.alb *= 1.0 - 0.3 * exp(-(hlf - abs(uv.x)) / 0.35);
  } else if (mat == 11.0) {
    // the nave's roof: pan and cover tiles in runs down the slope, course over course; weathered, lichened, patched
    const float RW = 0.25, CL = 0.44;
    float col = floor(uv.x / RW);
    float fx = fract(uv.x / RW);
    float vy = uv.y + 0.22 * hash11(col * 1.3);
    float row = floor(vy / CL);
    float fy = fract(vy / CL);
    vec2 id = vec2(col, row) + aux * 51.0;
    float h = hash12(id), h2 = hash12(id + 3.3);
    float batch = fbm(uv * vec2(0.3, 0.5) + aux * 3.0);
    vec3 c = mix(vec3(0.40, 0.125, 0.04), vec3(0.24, 0.062, 0.022), clamp(0.55 * h + 0.6 * smoothstep(0.3, 0.75, batch), 0.0, 1.0));
    if (h2 > 0.95) c = mix(c, vec3(0.52, 0.22, 0.09), 0.5);
    // the weather: pale where the sun has bleached the ridges, dark down the channels and under the ridge's cap,
    // lichen in broad patches
    float slope = clamp(uv.y / 11.5, 0.0, 1.0);
    float bleach = smoothstep(0.42, 0.8, fbm(uv * vec2(0.16, 0.1) + aux * 4.0));
    c = mix(c, vec3(0.44, 0.27, 0.16), 0.4 * bleach);
    float lich = smoothstep(0.5, 0.78, fbm(uv * vec2(0.45, 0.22) + 8.0 + aux));
    c = mix(c, h2 < 0.6 ? vec3(0.15, 0.135, 0.085) : vec3(0.075, 0.05, 0.035), 0.6 * lich * step(0.3, h2));
    c = mix(c, vec3(0.07, 0.045, 0.03), 0.45 * smoothstep(0.86, 1.0, slope) + 0.25 * (1.0 - smoothstep(0.0, 0.08, slope)));
    float show = 1.0 - smoothstep(0.25, 0.7, fw / RW);
    float showC = 1.0 - smoothstep(0.3, 0.9, fw / CL);
    // the cover tiles stand as half-rounds between the pans: lit on the flank turned to the sun, the pan dark between
    float chan = 0.5 - 0.5 * cos(fx * 6.2832);
    c *= mix(1.0, 0.5 + 0.5 * smoothstep(0.1, 0.75, chan), show);
    // each tile's foot stands over the next one down: its shadow, its lit lip
    c *= mix(1.0, 0.55, showC * (1.0 - smoothstep(0.0, 0.1, fy))) * (1.0 + 0.14 * showC * smoothstep(0.1, 0.16, fy) * (1.0 - smoothstep(0.2, 0.34, fy)));
    s.bump = show * vec2(0.6 * sin(fx * 6.2832), 0.0) + showC * vec2(0.0, -0.16 * (fy - 0.5));
    if (aux == 2.0) {
      // the ridge's cap: half-round tiles end to end, bedded in mortar
      float cy = fract(uv.x / 0.42);
      c = mix(vec3(0.38, 0.13, 0.05), vec3(0.26, 0.08, 0.035), h);
      c = mix(c, vec3(0.42, 0.36, 0.28), 1.0 - smoothstep(0.0, 0.07, min(cy, 1.0 - cy)));
      s.bump = vec2(0.0);
    }
    s.alb = c;
  } else if (mat == 1.0) {
    float j;
    if (aux >= 100.0 && aux < 200.0) {
      // a rib: long blocks up the corner, weathered grey and black, most of all high on the dome
      float upk = uv.y / 42.4;
      s.alb = marble(vec2(uv.y, uv.x * 0.9 + 3.0), vec2(1.3, 6.0), aux, 0.75 + 0.9 * upk, fw, j);
      float streak = fbm(vec2(uv.x * 4.2 + aux, uv.y * 0.16)) * 0.65 + 0.35 * fbm(vec2(uv.x * 9.0 + 4.0, uv.y * 0.6 + aux));
      s.alb = mix(s.alb, STAIN, 0.6 * smoothstep(0.38, 0.62, streak) * (0.45 + 0.55 * upk));
      s.alb = mix(s.alb, SOOT, 0.7 * smoothstep(0.56, 0.8, streak) * (0.3 + 0.7 * upk));
    } else if (aux == 60.0) {
      s.alb = vec3(0.50, 0.35, 0.19) * (0.8 + 0.4 * vnoise(uv * 6.0 + vPos.xy));
    } else if (aux == 40.0 || aux == 41.0) {
      s.alb = marble(uv, vec2(0.9, 0.3), aux, 0.5, fw, j) * (aux == 41.0 ? vec3(0.78, 0.66, 0.5) : vec3(1.0));
    } else if (aux >= 250.0 && aux < 260.0) {
      // the cone's slabs: weathered darkest toward its top
      float upk = uv.y / 7.0;
      s.alb = marble(uv, vec2(0.9, 0.46), aux, 1.1 + 0.9 * upk, fw, j);
      float streak = 0.6 * fbm(vec2(uv.x * 5.0 + aux, uv.y * 0.3)) + 0.4 * fbm(vec2(uv.x * 13.0 + aux, uv.y * 0.8));
      s.alb = mix(s.alb, STAIN * 0.75, 0.7 * smoothstep(0.42, 0.66, streak) * (0.45 + 0.55 * upk));
      s.alb = mix(s.alb, SOOT, 0.55 * smoothstep(0.6, 0.8, streak) * upk);
    } else if (aux == 202.0 || aux == 260.0) {
      s.alb = marble(vPos.xy, vec2(0.8, 0.8), aux, 0.7, fw, j) * 0.92;
    } else {
      float wz = aux >= 200.0 ? 1.15 : 0.7;
      s.alb = marble(uv, aux >= 200.0 ? vec2(0.62, 0.42) : vec2(1.2, 0.5), aux, wz, fw, j);
      if (aux >= 200.0) {
        // the lantern: rain's grey runs down every face
        float runs = fbm(vec2(vPos.x * 3.0 + vPos.y * 3.0 + aux, vPos.z * 0.45));
        s.alb = mix(s.alb, STAIN * 0.8, 0.55 * smoothstep(0.45, 0.7, runs));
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
      float br = step(54.1, z) * step(z, 54.6) * step(0.5, fract(u / 0.62));
      c *= 1.0 - 0.5 * br * (1.0 - smoothstep(0.1, 0.4, fw));
      s.alb = c;
    } else if (z > 51.6) {
      float row = floor(z / 0.21);
      float ux = u + 0.31 * mod(row, 2.0);
      vec2 id = vec2(floor(ux / 0.62), row) + aux * 17.0;
      vec2 f = vec2(fract(ux / 0.62), fract(z / 0.21));
      float e = min(min(f.x, 1.0 - f.x) * 0.62, min(f.y, 1.0 - f.y) * 0.21);
      vec3 c = mix(vec3(0.36, 0.20, 0.085), vec3(0.19, 0.105, 0.05), hash12(id) * 0.8 + 0.2 * fbm(uv * 0.7));
      c = mix(c, vec3(0.46, 0.30, 0.15), 0.5 * step(0.8, hash12(id + 2.0)));
      c *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.02 + fw, e)) * (1.0 - smoothstep(0.03, 0.1, fw));
      // the holes the scaffold left
      float hx = abs(mod(u - 2.2, 3.5) - 0.17), hz = abs(z - 53.2);
      c = mix(c, vec3(0.02, 0.014, 0.01), (1.0 - smoothstep(0.17 - fw, 0.17 + fw, hx)) * (1.0 - smoothstep(0.15 - fw, 0.15 + fw, hz)));
      s.alb = c;
      s.bump = vec2(hash12(id) - 0.5, hash12(id + 9.0) - 0.5) * 0.25 * (1.0 - smoothstep(0.03, 0.1, fw));
    } else {
      vec3 c = marble(uv, vec2(1.3, 0.76), aux + 3.0, 0.8, fw, j);
      float zb = 42.5, zt = 51.6, zm = 47.05;
      // corner pilasters, a tall panel on each
      float pil = max(1.0 - smoothstep(2.3 - fw, 2.3 + fw, u), smoothstep(L - 2.3 - fw, L - 2.3 + fw, u));
      c *= 1.0 + 0.04 * pil;
      c = panel(c, uv, vec2(0.42, zb + 0.6), vec2(1.88, zt - 0.6), fw);
      c = panel(c, uv, vec2(L - 1.88, zb + 0.6), vec2(L - 0.42, zt - 0.6), fw);
      // two by two panels each side of the round window
      for (int sd = 0; sd < 2; sd++) {
        float u0 = sd == 0 ? 2.75 : L - 6.45, u1 = sd == 0 ? 6.45 : L - 2.75, um = 0.5 * (u0 + u1);
        c = panel(c, uv, vec2(u0, zb + 0.45), vec2(um - 0.12, zm - 0.12), fw);
        c = panel(c, uv, vec2(um + 0.12, zb + 0.45), vec2(u1, zm - 0.12), fw);
        c = panel(c, uv, vec2(u0, zm + 0.12), vec2(um - 0.12, zt - 0.45), fw);
        c = panel(c, uv, vec2(um + 0.12, zm + 0.12), vec2(u1, zt - 0.45), fw);
      }
      // the window's surround: a white ring, the red band with its white points and green lozenges, green lines
      vec2 d = uv - vec2(0.5 * L, zm);
      float r = length(d), an = atan(d.y, d.x);
      float ring = 1.0 - smoothstep(3.8 - fw, 3.8 + fw, r);
      c = mix(c, WHITE * 1.03, ring);
      float red = (1.0 - smoothstep(3.45 - fw, 3.45 + fw, r)) * smoothstep(2.95 - fw, 2.95 + fw, r);
      float tooth = abs(fract(an / 6.2832 * 30.0) - 0.5) * 2.0;
      float pts = step(tooth, 1.0 - (r - 2.95) / 0.45);
      float fine = 1.0 - smoothstep(0.05, 0.14, fw);
      vec3 inl = mix(PINK, WHITE, pts * fine);
      c = mix(c, mix(mix(PINK, WHITE, 0.45), inl, fine), red);
      float gl = (1.0 - smoothstep(0.0, 0.04 + fw, abs(r - 3.45))) + (1.0 - smoothstep(0.0, 0.04 + fw, abs(r - 2.97)));
      c = mix(c, GREEN, clamp(gl, 0.0, 1.0) * (1.0 - smoothstep(0.04, 0.16, fw)));
      // water off the gallery band above runs down the wall
      float drip = fbm(vec2(u * 2.2 + aux * 3.0, z * 0.25));
      c = mix(c, STAIN, 0.5 * smoothstep(0.5, 0.75, drip) * smoothstep(47.0, 51.6, z));
      s.alb = c;
      s.occ = 0.75 + 0.25 * smoothstep(0.0, 1.2, zt - z);
    }
  } else if (mat == 3.0) {
    float fwc = fw;
    if (aux == 1.0) {
      // the clerestory: its round windows, the cornice on small brackets under the roof's edge
      vec3 c = clad(uv * vec2(1.0, 1.0) + vec2(0.0, 2.0), fwc, 2.0);
      float bay = uv.x < 21.75 ? 12.1 : uv.x < 41.3 ? 31.4 : uv.x < 61.05 ? 51.2 : 70.9;
      float r = length(uv - vec2(bay, 35.1));
      c = mix(c, WHITE * 1.02, 1.0 - smoothstep(3.5 - fw, 3.5 + fw, r));
      c = mix(c, PINK * 0.9, (1.0 - smoothstep(3.15 - fw, 3.15 + fw, r)) * smoothstep(2.8 - fw, 2.8 + fw, r));
      c = mix(c, vec3(0.02, 0.026, 0.035), 1.0 - smoothstep(2.7 - fw, 2.7 + fw, r));
      if (uv.y > 41.0) {
        float j;
        c = marble(uv, vec2(1.0, 0.45), 7.0, 0.6, fw, j);
        c *= 1.0 - 0.45 * step(uv.y, 41.9) * step(0.5, fract(uv.x / 0.7)) * (1.0 - smoothstep(0.1, 0.4, fw));
      }
      s.alb = c;
    } else if (aux == 2.0) {
      // the tribune's sides: a tall window in each
      vec3 c = clad(uv, fwc, 4.0);
      float xm = mod(uv.x, 9.0) - 4.3;
      float d = max(abs(xm) - 0.85, max(21.9 - uv.y, uv.y - 27.6 + 1.3 * abs(xm)));
      c = mix(c, vec3(0.025, 0.03, 0.04), 1.0 - smoothstep(-fw, fw, d));
      s.alb = c;
    } else if (aux == 3.0) {
      // the exedra: shell-headed niches between paired columns
      float j;
      vec3 c = marble(uv, vec2(0.9, 0.5), 9.0, 0.55, fw, j);
      float xm = mod(uv.x, 3.24) - 1.62;
      float d = max(abs(xm) - 0.78, max(31.3 - uv.y, uv.y - 35.3 + 0.0));
      d = min(d, length(vec2(xm, uv.y - 35.3) ) - 0.78);
      d = max(d, 31.3 - uv.y);
      c = mix(c, vec3(0.20, 0.17, 0.13) * (0.7 + 0.3 * smoothstep(-0.78, 0.78, xm)), 1.0 - smoothstep(-fw, fw, d));
      float colm = 1.0 - smoothstep(0.0, fw + 0.02, abs(abs(xm) - 1.1) - 0.13);
      c = mix(c, WHITE * 1.05, colm * step(31.0, uv.y));
      c = mix(c, GREEN, (1.0 - smoothstep(0.0, fw, abs(uv.y - 30.95) - 0.12)));
      s.alb = c;
    } else if (aux == 5.0) {
      // a gallery's parapet: quatrefoils pierced in white slabs
      float j;
      vec3 c = marble(uv, vec2(1.1, 2.2), 11.0, 0.6, fw, j);
      vec2 q = vec2(mod(uv.x, 1.1) - 0.55, uv.y - 1.3);
      float d = min(min(length(q - vec2(0.17, 0.0)), length(q + vec2(0.17, 0.0))), min(length(q - vec2(0.0, 0.17)), length(q + vec2(0.0, 0.17)))) - 0.17;
      c = mix(c, vec3(0.03, 0.03, 0.035), (1.0 - smoothstep(-fw, fw, d)) * (1.0 - smoothstep(0.1, 0.3, fw)));
      c *= 1.0 - 0.35 * step(uv.y, 0.55) * step(0.5, fract(uv.x / 0.55)) * (1.0 - smoothstep(0.1, 0.3, fw));
      s.alb = c;
    } else {
      s.alb = clad(uv, fwc, aux);
    }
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
      s.alb = mix(s.alb, vec3(0.42, 0.26, 0.08), 0.4 * smoothstep(0.5, 0.8, fbm(uv * 3.0)));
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
    c = mix(c, STAIN * 0.8, 0.5 * smoothstep(0.45, 0.7, fbm(vec2(uv.x * 2.4 + aux * 7.0, uv.y * 0.3))));
    float pil = max(1.0 - smoothstep(0.17 * W - fw, 0.17 * W + fw, uv.x), smoothstep(0.83 * W - fw, 0.83 * W + fw, uv.x));
    c = mix(c, c * 1.07, pil * step(uv.y, 7.85));
    // flutes on the pilasters
    c *= 1.0 - 0.12 * pil * step(uv.y, 7.85) * (0.5 + 0.5 * sin(uv.x * 60.0)) * (1.0 - smoothstep(0.03, 0.09, fw));
    float cap = step(7.85, uv.y) * step(uv.y, 8.55);
    c = mix(c, c * (0.82 + 0.25 * vnoise(uv * vec2(14.0, 9.0))), cap);
    float wl = 0.27 * W, wr = 0.73 * W, wm = 0.5 * W, rr = 0.5 * (wr - wl);
    float d = uv.y < 6.75 ? max(abs(uv.x - wm) - rr, 1.7 - uv.y) : length(uv - vec2(wm, 6.75)) - rr;
    float frame = 1.0 - smoothstep(-fw, fw, d - 0.22);
    c = mix(c, WHITE * 1.04, frame);
    float open = 1.0 - smoothstep(-fw, fw, d);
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
    c = mix(c, STAIN * 0.8, 0.55 * smoothstep(0.42, 0.68, fbm(vec2(uv.x * 3.5 + aux * 5.0, uv.y * 0.4))));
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
    c = mix(c, WHITE * 1.03, (1.0 - smoothstep(0.2 - fw, 0.2 + fw, dh)));
    c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.06, dh));
    s.alb = c;
  } else if (mat == 10.0) {
    // the attic: a shell-headed niche in each side
    const float WA = 3.0233;
    float j;
    vec3 c = marble(uv, vec2(1.0, 0.5), 74.0 + aux, 1.2, fw, j);
    float rr = 0.28 * WA, sp = 0.95;
    float d = uv.y < sp ? max(abs(uv.x - 0.5 * WA) - rr, 0.2 - uv.y) : length(uv - vec2(0.5 * WA, sp)) - rr;
    float open = 1.0 - smoothstep(-fw, fw, d);
    c = mix(c, WHITE * 1.05, 1.0 - smoothstep(-fw, fw, d - 0.14));
    float an = atan(uv.y - sp, uv.x - 0.5 * WA);
    vec3 niche = vec3(0.50, 0.44, 0.36) * (0.62 + 0.25 * smoothstep(-0.9, 0.9, (uv.x - 0.5 * WA) / rr));
    niche *= 1.0 - 0.18 * step(sp, uv.y) * (0.5 + 0.5 * sin(an * 16.0)) * (1.0 - smoothstep(0.02, 0.08, fw));
    c = mix(c, niche, open);
    s.alb = c;
  }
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
  // the sun's shadow: the map, four taps round the place
  vec4 lp = uLight * vec4(vPos + normalize(vNrm) * 0.07, 1.0);
  vec3 sc = lp.xyz * 0.5 + 0.5;
  float sh = 0.0;
  float bias = 0.0016;
  for (int i = 0; i < 4; i++) {
    vec2 of = (vec2(float(i & 1), float(i >> 1)) - 0.5) * 1.5 * uShadowPx;
    sh += texture(uShadow, vec3(sc.xy + of, sc.z - bias));
  }
  sh *= 0.25;
  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0) sh = 1.0;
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
export const NEAR_FS = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
${NOISE}
${TONE}
uniform vec2 uRes;
uniform float uPx;
uniform float uTop;      // the canvas's top in the window, CSS px
uniform vec2 uWin;       // the window, CSS px
uniform float uYc;       // the gallery's top on the wall plane, as a row of the window, CSS px
uniform float uEyeRow;   // the row of the eye's level in the window (the window's middle; in the still, a row that rides the page)
uniform float uPier;     // where the corbels and the panels begin, CSS px from the window's left (the rail's edge)
uniform float uPlain;    // plain marble as far as this (the rail's column; the whole wall where captions lie on it)
uniform vec3 uShade;     // the piazza's shade: the row its edge stands at on the window's left, its slant (rows per px), its softness (px)
uniform vec2 uFade;      // the marble's foot: rows of the window between which it goes
uniform vec4 uBand;      // a plain course under a label: its rows in the window (top, foot), 0, on
uniform float uFoot;     // the last photograph's foot, as a row of the window
uniform float uPanel;    // how far along the wall the panels are stepped (m)
uniform vec3 uSunW;      // the sun in the wall's frame: x east along the wall (right), y up, z into the wall

const float PPM = 420.0;
const float FOCAL = 1260.0;
const float WALL = 3.0;
const float OUT = 0.62;        // how far the gallery's slab stands out
const float CP = 0.62;         // a corbel every so far
const float CW = 0.3;          // a corbel's width
const float CFOOT = 0.94;      // the string course's foot under the slab's top
const float FRIEZE = 0.3;      // the inlaid frieze under it, with its two fillets
const vec3 WHITE = vec3(0.77, 0.715, 0.615);
const vec3 GREEN = vec3(0.058, 0.088, 0.070);

// --- the three marbles --------------------------------------------------------------------------------------------------
// white from Carrara: slabs, each with its own veining and tone; grey clouding; a warm skin from the weather
vec3 carrara(vec2 p, float seed, out float relief) {
  // each slab cut its own way through the block: its veins lie along its own line
  float th = seed * 2.39;
  vec2 d = vec2(cos(th), sin(th));
  vec2 q = vec2(d.x * p.x - d.y * p.y, (d.y * p.x + d.x * p.y) * 2.3);
  vec2 w = vec2(fbm(q * 0.8 + seed), fbm(q * 0.8 + seed + 31.7)) - 0.5;
  q += w * 1.25;
  float r1 = 1.0 - abs(2.0 * fbm(q * 1.15 + 3.0) - 1.0);
  float r2 = 1.0 - abs(2.0 * fbm(q * 3.1 + 19.0 + w * 1.7) - 1.0);
  float lie = smoothstep(0.32, 0.72, fbm(q * 0.42 + 11.0 + seed));      // where the veining gathers
  float band = pow(r1, 5.0);                                              // a soft grey band
  float thread = pow(r1, 34.0) * (0.4 + 0.6 * vnoise(q * 6.0));           // the dark thread at its heart, broken
  float hairs = pow(r2, 26.0) * smoothstep(0.42, 0.7, vnoise(q * 0.8 + 7.0 + seed));
  float cloud = fbm(p * 1.05 + 40.0 + seed);
  vec3 c = WHITE * (0.93 + 0.11 * cloud);
  c = mix(c, vec3(0.42, 0.42, 0.43), clamp((0.34 * band + 0.6 * thread) * (0.3 + 0.7 * lie) + 0.3 * hairs, 0.0, 0.8));
  // the grain; pits where the weather has opened the stone
  float g = vnoise(p * 160.0) - 0.5;
  float pit = smoothstep(0.83, 0.96, vnoise(p * 105.0 + 3.0)) * smoothstep(0.4, 0.7, vnoise(p * 2.1 + 7.0 + seed));
  c *= 1.0 + 0.04 * g - 0.13 * pit;
  relief = -0.6 * pit + 0.25 * g;
  return c;
}
// green from Prato: dark serpentine, broken with paler green and fine white threads, its polish gone dull
vec3 serpentine(vec2 p, float seed) {
  vec2 w = vec2(fbm(p * 2.0 + seed), fbm(p * 2.0 + seed + 13.0)) - 0.5;
  vec2 q = p + w * 0.4;
  float cell = vnoise(q * 7.0 + seed);
  float thread = (1.0 - smoothstep(0.0, 0.07, abs(vnoise(q * vec2(9.0, 5.0) + 3.0) - 0.5) * 2.0)) * smoothstep(0.4, 0.8, vnoise(q * 2.0));
  vec3 c = mix(GREEN, vec3(0.105, 0.155, 0.125), smoothstep(0.35, 0.75, cell));
  c = mix(c, vec3(0.30, 0.34, 0.31), 0.4 * thread);
  c = mix(c, vec3(0.19, 0.21, 0.195), 0.22 + 0.2 * fbm(p * 0.8 + seed));   // the dull skin
  return c * (1.0 + 0.05 * (vnoise(p * 140.0) - 0.5));
}
// the red: a pale flesh-red stone clouded darker, white threads through it
vec3 rosso(vec2 p, float seed) {
  vec2 w = vec2(fbm(p * 1.6 + seed), fbm(p * 1.6 + seed + 7.0)) - 0.5;
  vec2 q = p + w * 0.5;
  float cl = fbm(q * 2.4 + seed);
  vec3 c = mix(vec3(0.56, 0.33, 0.26), vec3(0.40, 0.19, 0.15), smoothstep(0.35, 0.75, cl));
  float thread = 1.0 - smoothstep(0.0, 0.06, abs(vnoise(q * vec2(5.0, 8.0) + 11.0) - 0.5) * 2.0);
  c = mix(c, vec3(0.72, 0.62, 0.55), 0.45 * thread * smoothstep(0.4, 0.7, vnoise(q * 1.3 + 2.0)));
  return c * (1.0 + 0.05 * (vnoise(p * 140.0) - 0.5));
}
float sdBox(vec2 p, vec2 a, vec2 b) { vec2 c = 0.5 * (a + b), h = 0.5 * (b - a); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// --- the cladding: albedo and relief (metres out of the wall) at a place on the wall --------------------------------------
// p: metres from the window's left, metres down from the gallery's top. px: metres a canvas pixel covers.
struct Wall { vec3 alb; float h; };
Wall wallAt(vec2 p, float px, bool tex) {
  Wall W;
  float pier = uPier / PPM;
  float rel = 0.0;
  // slabs of white: courses 0.64 m high, joints every 1.1 to 1.9 m
  float row = floor(p.y / 0.64);
  float sx = p.x + hash11(row * 3.7) * 4.0;
  float sl = 1.15 + 0.75 * hash11(row * 1.3 + 0.7);
  vec2 sid = vec2(floor(sx / sl), row);
  float je = min(min(fract(sx / sl), 1.0 - fract(sx / sl)) * sl, min(fract(p.y / 0.64), 1.0 - fract(p.y / 0.64)) * 0.64);
  float joint = 1.0 - smoothstep(0.0012, 0.003 + px, je);
  vec3 white = vec3(0.7);
  if (tex) {
    white = carrara(p + hash12(sid) * 23.0, hash12(sid + 4.0) * 9.0, rel);
    // each slab its own tone; a warm skin where the weather has lain on it; dirt gathered along the joints
    white *= 0.93 + 0.11 * hash12(sid + 2.0);
    white *= mix(vec3(1.0), vec3(1.0, 0.94, 0.84), smoothstep(0.3, 0.8, fbm(p * 0.33 + 5.0)));
    float runs = fbm(vec2(p.x * 2.6, p.y * 0.16)) * fbm(vec2(p.x * 0.5 + 3.0, p.y * 0.3 + 1.0));
    white = mix(white, vec3(0.40, 0.37, 0.32), 0.4 * smoothstep(0.24, 0.5, runs));
    white *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.035, je)) * (0.4 + 0.6 * vnoise(p * 9.0));
    // the rain's wash down the face
    white *= 0.965 + 0.07 * fbm(vec2(p.x * 11.0, p.y * 0.45));
  }
  // (the joints are fine and not deep: the rail's words lie across them)
  W.alb = white * (1.0 - 0.3 * joint);
  W.h = rel * 0.0006 - 0.0015 * joint;
  if (p.x < uPlain / PPM) return W;   // the rail's column: the pier, plain
  // a plain course under a label
  if (uBand.w > 0.5) {
    float y0 = (uBand.x - uYc) / PPM, y1 = (uBand.y - uYc) / PPM;
    if (p.y > y0 && p.y < y1) {
      float e = min(p.y - y0, y1 - p.y);
      W.h += 0.006 * (1.0 - smoothstep(0.0, 0.03, e));
      return W;
    }
  }
  float x = p.x - pier;
  float y = p.y - CFOOT;
  // the inlaid frieze under the corbels: white lozenges and small red rounds on green, a fillet over and under it
  if (y < FRIEZE) {
    if (y > 0.045 && y < FRIEZE - 0.045) {
      W.h = -0.004;
      if (tex) {
        vec3 g = serpentine(p, 3.0);
        float cx = mod(x, 0.26) - 0.13, cy = y - 0.5 * FRIEZE;
        float loz = abs(cx) / 0.105 + abs(cy) / 0.072 - 1.0;
        float lz = 1.0 - smoothstep(-px * 4.0, px * 4.0, loz);
        float dot0 = 1.0 - smoothstep(-px, px, length(vec2(cx, cy)) - 0.02);
        float dot1 = 1.0 - smoothstep(-px, px, length(vec2(abs(cx) - 0.13, cy)) - 0.024);
        vec3 c = mix(g, white, lz);
        if (max(dot0 * lz, dot1) > 0.0) c = mix(c, rosso(p, 1.0), max(dot0 * lz, dot1));
        W.alb = c;
      }
    } else {
      float e = y < 0.045 ? y - 0.0225 : y - (FRIEZE - 0.0225);
      W.h += 0.008 * sqrt(max(0.0, 1.0 - pow(e / 0.0225, 2.0)));
    }
    return W;
  }
  // Tiers of upright panels, set out to the page so that the green and the red lie where no photograph hangs: one
  // tier from the frieze to the plain course under the label (its closing courses in the hand of marble over that
  // course), one from there to just under the last photograph (its closing courses under it), then tiers of 3.9 m.
  float top = FRIEZE, th = 3.9, dv = 0.34;
  float yf = (uFoot - uYc) / PPM - CFOOT + 0.05;
  float ty;
  if (uBand.w > 0.5 && y < (uBand.x - uYc) / PPM - CFOOT) { th = (uBand.x - uYc) / PPM - CFOOT - top; dv = 0.15; ty = y - top; }
  else if (y < yf + 0.34) { if (uBand.w > 0.5) top = (uBand.y - uYc) / PPM - CFOOT; th = yf + 0.34 - top; ty = y - top; }
  else { top = yf + 0.34; ty = mod(y - top, th); }
  if (th < 0.8) return W;
  // between tiers: a red course, a white roll, a green course (over the label's course: the roll and the green alone)
  if (ty > th - dv) {
    float q = ty - (th - dv);
    if (dv < 0.2) {
      if (q < 0.05) { float r = (q - 0.025) / 0.025; W.h += 0.012 * sqrt(max(0.0, 1.0 - r * r)); }
      else if (q < 0.125) { if (tex) W.alb = serpentine(p, 5.0); W.h = 0.002; }
    } else if (q < 0.11) { if (tex) W.alb = rosso(p, 2.0); W.h = 0.002; }
    else if (q < 0.2) { float r = (q - 0.155) / 0.045; W.h += 0.02 * sqrt(max(0.0, 1.0 - r * r)); }
    else if (q < 0.31) { if (tex) W.alb = serpentine(p, 5.0); W.h = 0.002; }
    return W;
  }
  // a panel: a slim green border, the white field set a little back, a fine green line inside it, a red flower at its
  // heart. (The panels are stepped along the wall so that no upright border lies in a gutter between photographs: uPanel.)
  const float PM = 1.24, ST = 0.2, BW = 0.05;
  float mx = mod(x - uPanel, PM);
  vec2 a = vec2(ST, 0.012), b = vec2(PM, th - dv - 0.012);
  vec2 pp = vec2(mx, ty);
  float d = sdBox(pp, a, b);
  float aa = px * 0.75;
  float inP = 1.0 - smoothstep(-aa, aa, d);
  float inF = 1.0 - smoothstep(-aa, aa, d + BW);
  float hgt = mix(W.h, -0.003, inP);
  hgt = mix(hgt, -0.012 + rel * 0.0006 - 0.0015 * joint, smoothstep(BW, BW + 0.025, -d));
  W.h = hgt;
  if (!tex) return W;
  float line = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(d + 0.17));
  vec3 c = W.alb;
  if ((inP > 0.0 && inF < 1.0) || line > 0.0) {
    // (out in the weather under the gallery's shelter the green has gone paler than the frieze's)
    vec3 g = mix(serpentine(p, 7.0), vec3(0.30, 0.31, 0.26), 0.42);
    c = mix(c, g, inP);
    c = mix(c, W.alb, inF);
    c = mix(c, g, line * 0.8);
  }
  // dirt lodged where the field is set back, under its top edge and in its corners
  c *= 1.0 - 0.2 * inF * (1.0 - smoothstep(BW, BW + 0.07, -d)) * (0.5 + 0.5 * vnoise(p * 14.0));
  vec2 fc = pp - 0.5 * (a + b);
  float fl = min(min(length(fc - vec2(0.05, 0.0)), length(fc + vec2(0.05, 0.0))), min(length(fc - vec2(0.0, 0.05)), length(fc + vec2(0.0, 0.05)))) - 0.045;
  if (fl < aa) c = mix(c, rosso(p, 4.0), (1.0 - smoothstep(-aa, aa, fl)));
  W.alb = c;
  return W;
}

// --- the gallery: a slab on stepped corbels, as boxes; a ray's first meeting with them -----------------------------------
// (the frame: x metres from the window's left, y metres up from the slab's top, z metres from the eye into the wall)
float hitBox(vec3 ro, vec3 rd, vec3 mn, vec3 mx, out vec3 n) {
  vec3 inv = 1.0 / rd;
  vec3 t0 = (mn - ro) * inv, t1 = (mx - ro) * inv;
  vec3 tn = min(t0, t1), tf = min(max(t0, t1), vec3(1e9));
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
  n = -sign(rd) * step(tn.yzx, tn.xyz) * step(tn.zxy, tn.xyz);
  return (b > max(a, 0.0)) ? a : 1e9;
}
float gapBox(vec3 ro, vec3 rd, vec3 mn, vec3 mx) {
  vec3 inv = 1.0 / rd;
  vec3 t0 = (mn - ro) * inv, t1 = (mx - ro) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
  return b - max(a, 0.0);   // above 0: the ray passes through the box
}
const float BIG = 1.0e4;
void corbel(float cell, float pier, int stepI, out vec3 mn, out vec3 mx) {
  float x0 = pier + 0.1 + cell * CP + 0.5 * (CP - CW);
  float y1 = -0.24 - 0.2 * float(stepI), y0 = y1 - 0.2;
  float outw = stepI == 0 ? 0.5 : stepI == 1 ? 0.34 : 0.18;
  mn = vec3(x0, y0, WALL - outw); mx = vec3(x0 + CW, y1, WALL);
}
float trace(vec3 ro, vec3 rd, out vec3 n, out float part, out vec3 bmn, out vec3 bmx) {
  float pier = uPier / PPM;
  float t = 1e9; vec3 nn; float tt;
  part = 0.0;
  // (the slab, the bed under it and the string course run from the rail's pier, which stands plain to the gallery's
  // top: so nothing of the gallery, and none of its shadow, lies behind the rail's words)
  float x0 = uPier > 0.0 ? pier : -BIG;
  vec3 mn = vec3(x0, -0.16, WALL - OUT), mx = vec3(BIG, 0.0, WALL);
  tt = hitBox(ro, rd, mn, mx, nn); if (tt < t) { t = tt; n = nn; part = 1.0; bmn = mn; bmx = mx; }
  mn = vec3(x0, -0.24, WALL - 0.54); mx = vec3(BIG, -0.16, WALL);
  tt = hitBox(ro, rd, mn, mx, nn); if (tt < t) { t = tt; n = nn; part = 2.0; bmn = mn; bmx = mx; }
  mn = vec3(x0, -CFOOT, WALL - 0.07); mx = vec3(BIG, -0.84, WALL);
  tt = hitBox(ro, rd, mn, mx, nn); if (tt < t) { t = tt; n = nn; part = 6.0; bmn = mn; bmx = mx; }
  float xa = ro.x + rd.x * (WALL - OUT - ro.z) / rd.z, xb = ro.x + rd.x * (WALL - ro.z) / rd.z;
  float c0 = floor((min(xa, xb) - pier - 0.1) / CP), c1 = floor((max(xa, xb) - pier - 0.1) / CP);
  for (int i = 0; i < 3; i++) {
    float cell = c0 + float(i);
    if (cell > c1) break;
    if (cell < 0.0) continue;
    for (int s = 0; s < 3; s++) {
      corbel(cell, pier, s, mn, mx);
      tt = hitBox(ro, rd, mn, mx, nn); if (tt < t) { t = tt; n = nn; part = 3.0 + float(s); bmn = mn; bmx = mx; }
    }
  }
  return t;
}
// how much of the sun reaches p (1: all of it)
float sunAt(vec3 p, vec3 L) {
  float pier = uPier / PPM;
  float g = -1.0;
  float x0 = uPier > 0.0 ? pier : -BIG;
  g = max(g, gapBox(p, L, vec3(x0, -0.16, WALL - OUT), vec3(BIG, 0.0, WALL)));
  g = max(g, gapBox(p, L, vec3(x0, -0.24, WALL - 0.54), vec3(BIG, -0.16, WALL)));
  g = max(g, gapBox(p, L, vec3(x0, -CFOOT, WALL - 0.07), vec3(BIG, -0.84, WALL)));
  float tmax = (p.z - (WALL - OUT)) / max(-L.z, 0.05);
  float xa = p.x, xb = p.x + L.x * tmax;
  float c0 = floor((min(xa, xb) - pier - 0.1) / CP), c1 = floor((max(xa, xb) - pier - 0.1) / CP);
  for (int i = 0; i < 3; i++) {
    float cell = c0 + float(i);
    if (cell > c1) break;
    if (cell < 0.0) continue;
    for (int s = 0; s < 3; s++) {
      vec3 mn, mx; corbel(cell, pier, s, mn, mx);
      g = max(g, gapBox(p, L, mn, mx));
    }
  }
  return 1.0 - smoothstep(-0.004, 0.006, g);
}

vec3 lightOn(vec3 alb, vec3 n, float sun, float shade, float occ) {
  vec3 L = uSunW;
  float ndl = max(dot(n, L), 0.0);
  vec3 E = SUN_C * ndl * sun * (1.0 - shade);
  // the sky's light, and the sun thrown back from the paving and the walls across the piazza (most on what looks
  // down). In the piazza's shade the eye has opened: the sky's light is drawn there some five times as strong as it
  // is beside the sun, and nearer white, so that the shaded marble is a cool pale grey and not a dusk.
  E += mix(SKY_C, vec3(0.97, 1.25, 1.75), shade) * (0.6 + 0.4 * n.y) * occ;
  E += BOUNCE_C * (0.5 + 0.5 * clamp(-n.y, 0.0, 1.0)) * occ;
  return alb * E;
}

// one sample: premultiplied colour and cover at a place of the window
float gEdge;   // set by sampleAt: how near (m) the place is to an edge of one of the gallery's stones
vec4 sampleAt(vec2 XY) {
  float px = 1.0 / (PPM * uPx);
  float pierM = uPier / PPM;
  vec3 ro = vec3(0.5 * uWin.x / PPM, (uYc - uEyeRow) / PPM, 0.0);
  vec3 rd = vec3((XY.x - 0.5 * uWin.x) / FOCAL, (uEyeRow - XY.y) / FOCAL, 1.0);
  float shade = smoothstep(-uShade.z, uShade.z, XY.y - (uShade.x + uShade.y * XY.x));
  vec3 n; float part; vec3 mn, mx;
  float t = trace(ro, rd, n, part, mn, mx);
  float yw = ro.y + rd.y * WALL;         // where the ray meets the wall plane (m above the slab's top)
  vec3 L = uSunW;
  if (t < 1e8) {
    vec3 p = ro + rd * t;
    // which stone: the slab's stones run two corbels long, the string course's 1.7 m; a corbel is one stone
    float cell = floor((p.x - pierM - 0.1) / CP);
    float run = part < 2.5 ? 2.0 * CP : 1.7;
    vec2 bid = part > 2.5 && part < 5.5 ? vec2(cell, 3.0) : vec2(floor((p.x - pierM - 0.1) / run), part);
    // the face's own coordinates
    vec2 uv = abs(n.z) > 0.5 ? vec2(p.x, -p.y) : abs(n.y) > 0.5 ? vec2(p.x, p.z + 7.0) : vec2(p.z + 3.0, -p.y + 11.0);
    float rel;
    vec3 alb = carrara(uv + hash12(bid) * 31.0, hash12(bid + 1.0) * 6.0, rel);
    alb *= 0.9 + 0.13 * hash12(bid + 6.0);
    alb *= mix(vec3(1.0), vec3(1.0, 0.93, 0.82), smoothstep(0.3, 0.8, fbm(uv * 0.6 + 2.0)));
    float topk = step(0.5, n.y), under = step(0.5, -n.y), front = step(0.5, -n.z);
    // where this face ends: its own edges (the long stones have none along the wall)
    vec3 lo = p - mn, hi = mx - p;
    float ex = min(lo.x, hi.x), ey = min(lo.y, hi.y), ez = lo.z;
    float edge = abs(n.x) > 0.5 ? min(ey, ez) : abs(n.y) > 0.5 ? min(ex, ez) : min(ex, ey);
    gEdge = abs(n.x) > 0.5 ? min(min(ey, lo.z), hi.z) : abs(n.y) > 0.5 ? min(min(ex, lo.z), hi.z) : min(ex, ey);
    if (part < 2.5 || part > 5.5) {
      // joints between the long stones
      float jx = abs(fract((p.x - pierM - 0.1) / run) - 0.5) * run;
      alb *= 1.0 - 0.5 * smoothstep(run * 0.5 - 0.004 - px, run * 0.5 - 0.001, jx);
      edge = abs(n.y) > 0.5 ? ez : abs(n.x) > 0.5 ? min(ey, ez) : ey;
      edge = min(edge, uPier > 0.0 ? lo.x : 1.0);
      gEdge = min(abs(n.y) > 0.5 ? min(lo.z, hi.z) : ey, uPier > 0.0 ? lo.x : 1.0);
    }
    // the weather: rain runs down the faces from every ledge; dust lies on the ledges; the soffits are grimed
    float streak = 0.6 * fbm(vec2(p.x * 9.0, p.y * 1.4 + p.z)) + 0.4 * fbm(vec2(p.x * 27.0, p.y * 3.0 + 4.0));
    alb = mix(alb, vec3(0.26, 0.235, 0.20), 0.6 * smoothstep(0.42, 0.68, streak) * (1.0 - topk) * (1.0 - under));
    alb = mix(alb, vec3(0.20, 0.18, 0.155), under * (0.5 + 0.3 * fbm(p.xz * 6.0)));
    alb = mix(alb, vec3(0.34, 0.31, 0.26), topk * (0.2 + 0.55 * smoothstep(0.35, 0.75, fbm(p.xz * 3.0))));
    // lichen in the damp of the upper faces
    alb = mix(alb, vec3(0.20, 0.19, 0.12), 0.5 * topk * smoothstep(0.62, 0.8, fbm(p.xz * 11.0 + 3.0)));
    // worn arrises: the stone's edge chipped pale where it stands to the weather
    float chip = (1.0 - smoothstep(0.0, 0.006 + 0.01 * vnoise(uv * 40.0), edge));
    alb = mix(alb, WHITE * 1.08, 0.5 * chip * (1.0 - under));
    // the mouldings: a fillet over a hollow on the slab's face, a hollow on the bed under it, a roll on the string
    // course; each step of a corbel rounded under its foot
    vec3 nn = n;
    if (part == 1.0 && front > 0.5) { float v = -p.y / 0.16; nn = normalize(n + vec3(0.0, 0.9 * sin((v - 0.45) * 5.2) * smoothstep(0.15, 0.3, v), 0.0)); }
    if (part == 2.0 && front > 0.5) { float v = (-p.y - 0.16) / 0.08; nn = normalize(n + vec3(0.0, -0.9 + 0.6 * v, 0.0)); }
    if (part == 6.0 && front > 0.5) { float v = (-p.y - 0.84) / 0.1; nn = normalize(n + vec3(0.0, 1.1 * (0.5 - v) * 2.0, 0.0)); }
    if (part > 2.5 && part < 5.5 && front > 0.5) {
      float v = lo.y / 0.2;
      nn = normalize(n + vec3(0.0, -1.6 * (1.0 - smoothstep(0.0, 0.34, v)), 0.0));
      // a sunk panel on each step's face (the real corbels' are coffered)
      vec2 q = vec2(lo.x - 0.5 * CW, lo.y - 0.115);
      float d = max(abs(q.x) - (0.5 * CW - 0.05), abs(q.y) - 0.045);
      float bev = smoothstep(-0.012, 0.0, d) * (1.0 - smoothstep(0.0, 0.004, d));
      vec2 g = abs(q.x) - (0.5 * CW - 0.05) > abs(q.y) - 0.045 ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y));
      nn = normalize(nn + vec3(-g.x, -g.y, 0.0) * 1.3 * bev);
      alb *= 1.0 - 0.18 * (1.0 - smoothstep(-0.03, 0.0, d)) * step(d, 0.0);
    }
    if (part == 2.0 && front > 0.5) {
      // dentils along the bed under the slab
      float dx = fract((p.x - pierM) / 0.09);
      float dent = smoothstep(0.5, 0.56, dx) * (1.0 - smoothstep(0.94, 1.0, dx)) * step(0.19, -p.y);
      alb *= 1.0 - 0.5 * dent;
    }
    // the arris itself turns the light
    float rnd = 1.0 - smoothstep(0.0, 0.012, edge);
    nn = normalize(nn + rnd * 0.5 * (abs(n.y) > 0.5 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0)) + vec3(rel * 0.04));
    // the corners where a face runs in under the stone above it, or back to the wall
    float occ = 1.0;
    float toWall = WALL - p.z;
    if (front < 0.5) occ *= 0.5 + 0.5 * smoothstep(0.0, 0.22, toWall);
    if (front > 0.5 && part > 1.5) occ *= 0.62 + 0.38 * smoothstep(0.0, 0.09, hi.y);
    occ *= 1.0 - 0.3 * under;
    float sun = sunAt(p + n * 0.002, L);
    vec3 c = lightOn(alb, nn, sun, shade, occ);
    return vec4(tone(c), 1.0);
  }
  if (yw >= 0.0) return vec4(0.0);       // over the gallery: the far view
  // the cladding
  vec2 wp = vec2(XY.x / PPM, (XY.y - uYc) / PPM);
  Wall w0 = wallAt(wp, px, true);
  float e = max(px, 0.0012);
  float h0 = wallAt(wp, px, false).h;
  float hx = wallAt(wp + vec2(e, 0.0), px, false).h, hy = wallAt(wp + vec2(0.0, e), px, false).h;
  // (the wall's frame: x right, y up, z into the wall; its face looks at the eye: -z)
  vec3 nw = normalize(vec3(-(hx - h0) / e, (hy - h0) / e, -1.0));
  vec3 pw = vec3(wp.x, -wp.y, WALL - 0.001);
  float occ = 1.0;
  float sun = 1.0;
  if (wp.y < CFOOT + 0.02) {
    sun = sunAt(pw, L);
    // the wall between the corbels, close under the slab
    occ = 0.5 + 0.5 * smoothstep(0.16, 0.7, wp.y);
    w0.alb = mix(w0.alb, vec3(0.24, 0.215, 0.185), 0.35 * (1.0 - smoothstep(0.2, 0.9, wp.y)));
  } else {
    // rain off the string course and the roll mouldings: faint runs down the first hand of the marble under each
    float below = wp.y - CFOOT;
    occ = 0.86 + 0.14 * smoothstep(0.0, 0.05, below);
  }
  // what stands a little proud shades what is set back beside it, away from the sun
  float hs = wallAt(wp + vec2(L.x, -L.y) * 0.012 / max(-L.z, 0.2), px, false).h;
  sun *= 1.0 - 0.75 * smoothstep(0.002, 0.008, hs - h0);
  vec3 c = lightOn(w0.alb, nw, sun, shade, occ);
  return vec4(tone(c), 1.0);
}

void main() {
  vec2 XY = vec2(gl_FragCoord.x / uPx, (uRes.y - gl_FragCoord.y) / uPx + uTop);
  // rows where the gallery's edges may fall: four samples (its edges run oblique to the pixels); elsewhere one
  float ya = uEyeRow + (uYc - uEyeRow) * WALL / (WALL - OUT), yb = uYc + (CFOOT + 0.02) * PPM;
  float yc2 = uEyeRow + (uYc + CFOOT * PPM - uEyeRow) * WALL / (WALL - OUT);
  float lo = min(min(ya, uYc), min(yb, yc2)) - 2.0, hi = max(max(ya, uYc), max(yb, yc2)) + 2.0;
  vec4 c;
  gEdge = 1.0;
  c = sampleAt(XY);
  if (XY.y > lo && XY.y < hi && gEdge < 3.0 / (PPM * uPx)) {
    float s = 0.25 / uPx;
    c += sampleAt(XY + vec2(-1.5, -0.5) * s) + sampleAt(XY + vec2(1.5, 0.5) * s) + sampleAt(XY + vec2(0.5, -1.5) * s);
    c *= 0.25;
  }
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, XY.y);
  c.rgb += (hash12(gl_FragCoord.xy) - 0.5) / 255.0 * c.a;
  o = c * fade;
}`;
