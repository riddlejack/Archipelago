// Shaders for Jerusalem's ground (_candles-ground.ts): the church's stone behind the photographs, lit only by the
// lamps and candles in front of it. Three programs:
//
//   DETAIL  baked once: a tileable 512 px square of the stone's surface (r: its relief, g: tooling grooves along x,
//           b: stain, a: pits). Each block reads it at its own offset and angle, so no two show the same patch.
//   LIGHT   at half the canvas's resolution: the light of every lamp and candle within reach (cos-cubed pools, in
//           each one's own colour: a red glass lamp throws red light), the shadows of the photographs (hung PHOTO_OFF
//           px off the wall) and of the ledges (a flame standing on a ledge leaves the ledge's face below in shadow;
//           a lamp above one throws its shadow down the wall), a broad warm bounce off the stone that reaches into the
//           gutters, the occlusion round each photograph, and the light's mean direction.
//   STONE   at full resolution: the masonry, laid in courses between the ledges (irregular courses, long and short
//           blocks, wavering deep joints, worn and chipped arrises, tooled faces, pits, soot in streaks), the ledges'
//           mouldings, all shaded by LIGHT; then the smoke (thin threads rising from some flames, leaning with each
//           draught and breaking into curls, lit by their own flame); out to sRGB with a toe and a dither.
//
// All positions are CSS px. The canvas covers a band of the page whose top is uBand.x (document px); x is the window's.

export const MAX_LIGHTS = 48;
export const MAX_PHOTOS = 8;
export const MAX_LEDGES = 8;

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float vnoise(vec2 p, float per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 i1 = i + 1.0;
  if (per > 0.0) { i = mod(i, per); i1 = mod(i1, per); }
  float a = hash12(i);
  float b = hash12(vec2(i1.x, i.y));
  float c = hash12(vec2(i.x, i1.y));
  float d = hash12(i1);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm4(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p, 0.0); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
`;

export const DETAIL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${NOISE}
float fbm(vec2 p, float per, int n) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) {
    if (i >= n) break;
    s += a * vnoise(p, per);
    p *= 2.0; per *= 2.0; a *= 0.5;
  }
  return s;
}
void main() {
  vec2 p = vUv;
  float r = 0.55 * fbm(p * 6.0, 6.0, 4) + 0.45 * fbm(p * 48.0, 48.0, 4);
  float w = fbm(p * vec2(4.0, 16.0), 4.0, 3);
  float ph = p.y * 512.0 / 4.0 + 0.5 * w + 0.25 * vnoise(p * vec2(32.0, 8.0), 32.0);
  float groove = pow(0.5 + 0.5 * sin(ph * 6.2832), 2.0) * (0.55 + 0.45 * vnoise(p * vec2(128.0, 4.0), 128.0));
  float patchy = smoothstep(0.38, 0.62, fbm(p * 5.0 + 7.3, 5.0, 3));
  float g = groove * patchy * (0.6 + 0.4 * vnoise(p * 64.0, 64.0));
  float b = fbm(p * 3.0 + 1.7, 3.0, 5);
  float pn = vnoise(p * 96.0, 96.0) * 0.7 + vnoise(p * 192.0, 192.0) * 0.3;
  float a = smoothstep(0.8, 0.92, pn);
  o = vec4(r, g, b, a);
}`;

const LIGHTS_DECL = /* glsl */ `
uniform vec4 uL[${MAX_LIGHTS}];   // x (window), y (band px), distance from the wall, strength
uniform vec4 uLc[${MAX_LIGHTS}];  // colour, smoke (0..1)
uniform vec4 uLs[${MAX_LIGHTS}];  // the flame's sway (px), seed, 1 for a hanging lamp, its power (for the bounce)
uniform int uN;
uniform vec4 uLedge[${MAX_LEDGES}]; // a ledge: its middle (band px), how far it stands out, its height, unused
uniform int uNL;
`;

export const LIGHT_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
${NOISE}
uniform vec2 uSize;
uniform vec2 uBand;
${LIGHTS_DECL}
uniform vec4 uP[${MAX_PHOTOS}];
uniform float uPk[${MAX_PHOTOS}]; // how dark its own edge is (0..1)
uniform int uNP;
uniform float uOff;
uniform float uAmbient;
uniform float uBounce;
float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float occ = 1.0;
  for (int k = 0; k < ${MAX_PHOTOS}; k++) {
    if (k >= uNP) break;
    float sd = sdBox(p - uP[k].xy, uP[k].zw);
    float dk = uPk[k];
    occ *= 1.0 - (0.5 + 0.48 * dk) * exp(-max(sd, 0.0) / (22.0 + 120.0 * dk));
  }
  vec3 E = vec3(0.0);
  vec3 D = vec3(0.0);
  vec3 B = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uN) break;
    vec4 L = uL[i];
    vec2 lp = vec2(L.x + uLs[i].x, L.y);
    vec3 d = vec3(lp - p, L.z);
    float r2 = dot(d, d);
    float e = L.w * pow(L.z * L.z / r2, 1.5);
    // the broad bounce: the lit stone round a flame lights the rest of the bay a little
    B += uLc[i].rgb * uLs[i].w / (1.0 + r2 / (1000.0 * 1000.0));
    // a hanging lamp's bowl shades the wall below it: a soft cone down from the flame
    if (uLs[i].z > 0.0) {
      float below = p.y - lp.y - 4.0;
      e *= 1.0 - 0.8 * smoothstep(0.0, 16.0, below) * (1.0 - smoothstep(0.55, 1.5, abs(p.x - lp.x) / max(below, 1.0)));
    }
    if (e > 0.0003) {
      // the photographs' shadows
      if (L.z > uOff + 4.0) {
        float k = uOff / L.z;
        vec2 q = p + (lp - p) * k;
        float pen = 1.8 + 0.06 * length(lp - p) * k;
        for (int j = 0; j < ${MAX_PHOTOS}; j++) {
          if (j >= uNP) break;
          e *= smoothstep(-pen, pen, sdBox(q - uP[j].xy, uP[j].zw));
        }
      }
      // the ledges' shadows: where the line to the flame passes the ledge's plane inside its depth
      for (int j = 0; j < ${MAX_LEDGES}; j++) {
        if (j >= uNL) break;
        vec4 g = uLedge[j];
        float t0 = g.x - 0.5 * g.z;
        float f0 = g.x + 0.5 * g.z;
        if (p.y >= t0 && p.y < f0) continue; // on the ledge itself
        float Y = p.y > lp.y ? f0 : t0; // a point below the ledge looks up past its underside; one above, down past its top
        if ((p.y - Y) * (lp.y - Y) >= 0.0) continue; // the ledge is not between them
        float s = (p.y - Y) / (p.y - lp.y);
        float zc = L.z * s;
        e *= smoothstep(g.y - 2.0, g.y + 3.0, zc);
      }
    }
    E += uLc[i].rgb * e;
    D += e * d * inversesqrt(r2);
  }
  // (the bounce is diffuse: the photographs shade it more gently than a flame's direct light)
  // it saturates: a bay full of candles is not much brighter than one with a few, it is the stone's own glow
  E = (E + uAmbient) * occ + uBounce * (1.0 - exp(-B / 0.25)) * sqrt(occ);
  vec3 dir = length(D) > 1e-6 ? normalize(D) : vec3(0.0, 0.0, 1.0);
  o0 = vec4(E / 4.0, occ);
  o1 = vec4(dir * 0.5 + 0.5, 1.0);
}`;

export const STONE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${NOISE}
uniform sampler2D uDetail;
uniform sampler2D uLight0;
uniform sampler2D uLight1;
uniform vec2 uSize;
uniform vec2 uBand;     // its top (document px), the time
uniform float uPx;
uniform vec4 uMask;     // document px: the scene's picture covers the wall from x (fading in to y) down to z (its coping)
uniform vec2 uFade;
uniform float uGain;
uniform vec3 uDeep;     // the tint of a dim light
uniform vec3 uAlbedo;
uniform vec3 uSmokeC;
uniform float uSmoke;
uniform float uExpo;
uniform sampler2D uField; // the opener photograph, blurred (sRGB)
uniform vec4 uPhoto;      // its box, document px: left, top, width, height
uniform vec4 uPass;       // the passage, document px: where the stone begins to show, where the candles have it, on (1/0)
${LIGHTS_DECL}

// The landing's ground: the opener photograph's own colours where they meet its edges, carried out past them at the
// heights they occur (a little of the inside mixed in, for the dome's blues), darkened so the photograph stays the
// brightest thing, and breathing very slowly. sRGB.
vec3 fieldAt(vec2 q, float t) {
  vec2 uv = (q - uPhoto.xy) / uPhoto.zw;
  vec2 uvc = clamp(uv, 0.0, 1.0);
  float dpx = length((uv - uvc) * uPhoto.zw);
  vec2 drift = (vec2(vnoise(vec2(t * 0.025, q.y * 0.0015), 0.0), vnoise(vec2(q.x * 0.0015, t * 0.025) + 7.0, 0.0)) - 0.5) * 0.07;
  // (outside the photograph, the colour a little way in from its nearest edge: the dome's gold and its teal, not the
  // grey average of its rim)
  vec2 uvIn = clamp(mix(uvc, vec2(0.5), 0.22) + drift, 0.0, 1.0);
  // (spread along the edge the farther it is carried from it, so it does not run out in streaks)
  float sp = min(0.22, dpx / 2600.0);
  vec2 ax = abs(uv.y - uvc.y) > abs(uv.x - uvc.x) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec3 rim = vec3(0.0);
  vec3 inner = vec3(0.0);
  for (int k = -2; k <= 2; k++) {
    vec2 o2 = ax * sp * float(k) * 0.5;
    rim += texture(uField, clamp(uvc + drift * 0.5 + o2, 0.0, 1.0)).rgb;
    inner += texture(uField, clamp(uvIn + o2, 0.0, 1.0)).rgb;
  }
  vec3 col = mix(rim, inner, 0.6) / 5.0;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(l), col, 1.9), 0.0, 1.0);
  float breathe = 1.0 + 0.06 * sin(t * 0.32 + q.x * 0.0021 + q.y * 0.0013) * sin(t * 0.21 + q.y * 0.0009);
  return col * (0.39 * exp(-dpx / 1300.0) + 0.09) * breathe;
}
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

// the courses between two ledges (document px: a = the one above's foot, b = the one below's top): the block's
// edge distance and ids. Course k runs from B(k) to B(k + 1); the inner boundaries are jittered by up to 15%.
float courseB(float k, float a, float b, float n, float ch, float seed) {
  if (k <= 0.0) return a;
  if (k >= n) return b;
  return a + k * ch + 0.5 * ch * (hash11(seed * 3.7 + k * 1.31) - 0.5);
}
vec4 block(vec2 q, float a, float b, float seed) {
  float D = max(40.0, b - a);
  float n = max(1.0, floor(D / 170.0 + 0.5));
  float ch = D / n;
  float k = clamp(floor((q.y - a) / ch), 0.0, n - 1.0);
  if (q.y < courseB(k, a, b, n, ch, seed) && k > 0.0) k -= 1.0;
  else if (q.y >= courseB(k + 1.0, a, b, n, ch, seed) && k + 1.0 < n) k += 1.0;
  float top = courseB(k, a, b, n, ch, seed);
  float bot = courseB(k + 1.0, a, b, n, ch, seed);
  float cid = fract(seed * 0.0137) * 97.0 + k;
  // blocks: long and short, about 190 to 490 px
  float off = hash11(cid * 7.13 + 3.1) * 600.0;
  float x = q.x + off;
  float L = 230.0 + 260.0 * hash11(cid * 2.71 + 0.9);
  float jit = 0.42 * L;
  float j = floor(x / L);
  if (x < j * L + jit * (hash12(vec2(j, cid)) - 0.5)) j -= 1.0;
  else if (x >= (j + 1.0) * L + jit * (hash12(vec2(j + 1.0, cid)) - 0.5)) j += 1.0;
  float left = j * L + jit * (hash12(vec2(j, cid)) - 0.5);
  float right = (j + 1.0) * L + jit * (hash12(vec2(j + 1.0, cid)) - 0.5);
  float e = min(min(x - left, right - x), min(q.y - top, bot - q.y));
  return vec4(e, cid, j, 0.0);
}
// the wall's height at q (px out from the joints' depth), and info (edge, stain, block id, ledge)
float surface(vec2 q, out vec4 info) {
  // the ledges round q (band px in the uniforms)
  float y = q.y - uBand.x;
  float above = -1e6;
  float below = 1e6;
  float seedA = 0.0;
  float ledge = 0.0;
  float lh = 0.0;
  for (int i = 0; i < ${MAX_LEDGES}; i++) {
    if (i >= uNL) break;
    vec4 g = uLedge[i];
    float t = g.x - 0.5 * g.z;
    float f = g.x + 0.5 * g.z;
    if (f <= y && f > above) { above = f; seedA = g.x + uBand.x; }
    if (t > y && t < below) below = t;
    if (y >= t && y < f) {
      // the moulding: a rounded top, a flat face, a cavetto under it, the face standing g.y out
      float u = (y - t) / g.z;
      float prof = smoothstep(0.0, 0.16, u) * (1.0 - 0.55 * smoothstep(0.62, 1.0, u));
      ledge = 1.0;
      lh = g.y * prof;
    }
  }
  if (above < -1e5) { above = -uBand.x; seedA = 0.0; } // above the first ledge: from the page's top
  if (below > 1e5) below = above + 1800.0;
  // joints waver a little: the stones were laid by hand
  vec2 w = q + vec2(vnoise(q * vec2(0.004, 0.02), 0.0) - 0.5, vnoise(q * vec2(0.02, 0.004) + 9.0, 0.0) - 0.5) * 5.0;
  vec4 b = block(w, above + uBand.x, below + uBand.x, seedA);
  float id = hash12(b.yz + 0.5);
  float id2 = hash12(b.zy * 1.7 + 3.3);
  vec2 uo = vec2(id, id2) * 512.0;
  float wear = texture(uDetail, (q * 0.5 + uo) / 512.0).r;
  float chip = (texture(uDetail, (q * vec2(1.7, 1.3) + uo.yx) / 512.0).b - 0.5) * 9.0;
  // deep joints, worn back unevenly: some arrises crisp, some rounded away
  float soft = 1.6 + 5.0 * wear * id2 * id2;
  float edge = smoothstep(1.5, 1.5 + soft, b.x + min(chip, 0.0) - 1.0);
  float ang = (id - 0.5) * 1.7 + 0.785 * step(0.5, id2);
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec4 d1 = texture(uDetail, (q + uo) / 512.0);
  float g = texture(uDetail, (R * q + uo.yx) / 512.0).g;
  float tooled = step(0.55, id2);
  // the face: spalled and worn in broad hollows, then the grain, the chisel, the pits
  float spall = vnoise((q + uo) * 0.012, 0.0) * 3.4 + vnoise((q + uo) * 0.03, 0.0) * 1.4;
  float face = spall + 2.4 * d1.r + 0.45 * g * tooled - 0.5 * d1.a;
  float h = edge * (5.0 + face);
  if (ledge > 0.0) { h = lh + 1.2 * d1.r; edge = 1.0; }
  info = vec4(edge, d1.b, id, ledge);
  return h;
}
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float docY = p.y + uBand.x;
  vec2 q = vec2(p.x, docY);
  float under = smoothstep(uMask.x, uMask.y, docY) * step(docY, uMask.z);
  float band = 1.0 - smoothstep(uFade.x, uFade.y, docY);
  float keep = (1.0 - under) * band;
  if (keep <= 0.0) { o = vec4(0.0, 0.0, 0.0, band); return; }
  vec4 l0 = texture(uLight0, vUv);
  vec4 l1 = texture(uLight1, vUv);
  vec3 E = l0.rgb * 4.0;
  // the passage from the landing's colour into the church: the stone comes up out of the colour, lit by it (the dome's
  // light raking the stone), then the colour's light gives way to the candles'
  float s1 = 1.0;
  vec3 field = vec3(0.0);
  if (uPass.z > 0.0 && docY < uPass.y) {
    float D = uPass.y - uPass.x;
    s1 = smoothstep(uPass.x, uPass.x + 0.85 * D, docY);
    float s2 = smoothstep(uPass.x + 0.3 * D, uPass.y + 0.15 * D, docY);
    field = fieldAt(q, uBand.y);
    if (s1 <= 0.0) {
      vec3 f = field + (hash12(gl_FragCoord.xy + fract(uBand.y) * 91.0) - 0.5) / 255.0;
      o = vec4(f * band, band);
      return;
    }
    E += toLinear(field) * 2.6 * (1.0 - s2);
  }
  vec3 dir = l1.rgb * 2.0 - 1.0;
  vec4 info;
  vec4 tmp;
  float s = 1.0 / max(uPx, 0.5);
  float h0 = surface(q, info);
  float hx = surface(q + vec2(s, 0.0), tmp);
  float hy = surface(q + vec2(0.0, s), tmp);
  vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.1 * info.x * (1.0 - info.w);
  vec3 n = normalize(vec3(-(hx - h0) / s + tilt.x, -(hy - h0) / s + tilt.y, 1.0));
  float lam = clamp(dot(n, dir) / max(dir.z, 0.2), 0.0, 2.2);
  // the stone: each block its own shade; soot in long streaks and in the stain; dark deep joints; pits
  float soot = smoothstep(0.25, 0.85, fbm4(q * vec2(0.0035, 0.0009) + 4.0));
  vec3 alb = uAlbedo * (0.62 + 0.75 * info.z) * mix(0.42, 1.2, smoothstep(0.3, 0.7, info.y)) * mix(1.0, 0.45, soot);
  alb *= mix(0.32, 1.0, info.x);
  if (info.w > 0.0) alb = uAlbedo * mix(0.85, 1.1, info.y);
  float lum = dot(E, vec3(0.3, 0.55, 0.15));
  vec3 c = alb * E * mix(uDeep, vec3(1.0), smoothstep(0.0, 0.45, lum)) * lam;
  vec3 hv = normalize(dir + vec3(0.0, 0.0, 1.0));
  c += E * 0.05 * pow(max(dot(n, hv), 0.0), 24.0) * info.x;

  // the smoke: a thread from each smoking flame, leaning with the draught, broken into curls as it climbs
  float t = uBand.y;
  vec2 sp = vec2(p.x, docY + t * 30.0);
  vec2 warp = vec2(fbm4(sp * 0.008 + vec2(0.0, t * 0.04)), fbm4(sp * 0.008 + 5.2));
  float nn = fbm4(sp * vec2(0.03, 0.012) + 2.5 * warp);
  float ridge = 1.0 - abs(2.0 * nn - 1.0);
  float curls = smoothstep(0.6, 0.95, ridge);
  vec3 smoke = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uN) break;
    if (uLc[i].a <= 0.0) continue;
    vec4 L = uL[i];
    float hgt = L.y - p.y - 6.0; // above the flame's tip
    if (hgt <= 0.0 || hgt > 520.0) continue;
    float dx0 = p.x - L.x;
    if (abs(dx0) > 120.0) continue;
    float sway = uLs[i].x;
    float seed = uLs[i].y;
    // the line leans with the draught (the flame's sway, more as it climbs, a little late) and wanders
    float lean = sway * (0.6 * hgt / 40.0) * exp(-hgt / 260.0) * 2.2;
    float wander = 7.0 * sin(hgt * 0.017 - t * 0.9 + seed * 40.0) * smoothstep(60.0, 220.0, hgt)
                 + 2.5 * sin(hgt * 0.05 - t * 1.7 + seed * 17.0) * smoothstep(20.0, 90.0, hgt);
    float wdt = 0.6 + 0.016 * hgt;
    float x = (dx0 - lean - wander) / wdt;
    float laminar = exp(-x * x) * (1.0 - smoothstep(70.0, 200.0, hgt));
    float broken = exp(-x * x * 0.08) * smoothstep(80.0, 220.0, hgt) * curls;
    float lit = L.w / (1.0 + (hgt / 150.0) * (hgt / 150.0));
    smoke += uLc[i].rgb * uLc[i].a * lit * (laminar * 0.6 + broken * 0.3) * smoothstep(0.0, 14.0, hgt);
  }
  c += uSmokeC * smoke * uSmoke;
  c *= uGain;
  c = 1.0 - exp(-c * uExpo);
  c = c * c / (c + 0.005);
  c = toSrgb(c);
  c += (hash12(gl_FragCoord.xy + fract(uBand.y) * 91.0) - 0.5) / 255.0;
  c = max(c, 0.0) * keep;
  c = mix(field, c, s1);
  o = vec4(c * band, band);
}`;

/**
 * The daylight grounds' air and light, laid over the stone the room already draws there (premultiplied: rgb is light
 * added, alpha is how much of what is under it is taken away, so it can both lighten and shade):
 *   mode 1, the Western Wall and the Old City: the plaza's air at midday, the sun just coming round onto the Wall's face
 *     from the south: dust in the air lit by it (motes that drift on the air and glint as they turn), a faint luminous
 *     haze, and the light on the stone breathing as thin cloud passes the sun.
 *   mode 2, St Peter's Square (Palm Sunday and the dome): the colonnade's columns' shadows on the paving, from bases
 *     out of sight above, along the sun of that morning replayed; soft and faint, because the record has the morning
 *     overcast; firmer where the cloud thins; the lit paving a little warmer.
 * Quiet under the photographs (their occlusion and the room's gain), anchored to the page, on its own clock.
 */
export const AIR_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${NOISE}
vec3 toSrgbA(vec3 c) {
  c = 1.0 - exp(-c * 1.6);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
uniform vec2 uSize;
uniform vec2 uBand;     // the band's top (document px), the time (s)
uniform float uPx;
uniform int uMode;
uniform vec4 uRange;    // document px: in from x to y, out from z to w
uniform vec4 uSun;      // mode 2: the shadows' direction on the page (x, y), their length (px), their strength
uniform vec4 uCols;     // mode 2: the first column's base (x, document y), the spacing (px), a column's shadow width (px)
uniform vec4 uP[${MAX_PHOTOS}];
uniform int uNP;
uniform float uGain;
uniform vec4 uTower;    // mode 3: the bell tower's shadow: its left edge (window x), its width, its strength
uniform vec4 uFlock;    // mode 3: a pass of pigeons: its start (s), the document y it crosses at, direction (±1), on
uniform vec4 uDusk;     // mode 3: the light leaving the marble at Florence's foot: where (document y), how far gone (0..1, on the clock)
uniform vec4 uGlass;    // mode 4: the sun's drift (px across, px along), the direct light's strength, the sky's
uniform sampler2D uDetail; // the stone's surface (shared with the Jerusalem wall)
float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
// the Sagrada Família's glass, its colours sampled from Jack's IMG_1223 and IMG_1191 (_colour-data.ts): warm from a
// window's foot (red) to its head (yellow-green); cool, the Nativity side's blues and greens
vec3 warmAt(float u) {
  vec3 c0 = vec3(211.0, 55.0, 18.0), c1 = vec3(251.0, 110.0, 20.0), c2 = vec3(250.0, 142.0, 22.0), c3 = vec3(247.0, 189.0, 35.0), c4 = vec3(192.0, 212.0, 81.0);
  vec3 c = u < 0.25 ? mix(c0, c1, u / 0.25) : u < 0.5 ? mix(c1, c2, (u - 0.25) / 0.25) : u < 0.75 ? mix(c2, c3, (u - 0.5) / 0.25) : mix(c3, c4, (u - 0.75) / 0.25);
  return c / 255.0;
}
vec3 coolAt(float u) {
  vec3 c0 = vec3(64.0, 83.0, 169.0), c1 = vec3(66.0, 129.0, 193.0), c2 = vec3(51.0, 178.0, 195.0), c3 = vec3(25.0, 226.0, 181.0);
  vec3 c = u < 0.33 ? mix(c0, c1, u / 0.33) : u < 0.66 ? mix(c1, c2, (u - 0.33) / 0.33) : mix(c2, c3, (u - 0.66) / 0.34);
  return c / 255.0;
}
// one layer of motes: cells of size c drifting with v; a mote in some cells, glinting
float motes(vec2 q, float t, float c, vec2 v, float r, float seed) {
  vec2 pq = q - v * t;
  vec2 cell = floor(pq / c);
  float sum = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 cc = cell + vec2(float(i), float(j));
      float h = hash12(cc + seed);
      if (h > 0.3) continue;
      vec2 at = (cc + vec2(hash12(cc + seed + 3.1), hash12(cc + seed + 7.7))) * c;
      at += vec2(sin(t * (0.3 + h) + h * 40.0), cos(t * (0.25 + h * 0.7) + h * 17.0)) * c * 0.18;
      vec2 d = pq - at;
      float glint = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (1.2 + 3.0 * hash12(cc + 1.3)) + h * 60.0), 6.0);
      sum += exp(-dot(d, d) / (r * r)) * glint * (0.5 + h * 1.6);
    }
  return sum;
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float docY = p.y + uBand.x;
  vec2 q = vec2(p.x, docY);
  float t = uBand.y;
  float k = smoothstep(uRange.x, uRange.y, docY) * (1.0 - smoothstep(uRange.z, uRange.w, docY));
  if (k <= 0.0) { o = vec4(0.0); return; }
  float occ = 1.0;
  for (int j = 0; j < ${MAX_PHOTOS}; j++) {
    if (j >= uNP) break;
    occ *= 1.0 - 0.6 * exp(-max(sdBox(p - uP[j].xy, uP[j].zw), 0.0) / 60.0);
  }
  if (uMode != 4) k *= mix(0.55, 1.0, uGain) * occ;
  vec3 add = vec3(0.0);
  float take = 0.0;
  if (uMode == 1) {
    // thin cloud passing the sun: the light on the stone breathes in slow patches drifting east
    float cl = fbm4(q * 0.0012 + vec2(-t * 0.03, t * 0.006));
    float shade = smoothstep(0.4, 0.68, cl);
    take = 0.16 * shade;
    // and where it has passed, the sun warm on the stone
    add += vec3(0.05, 0.035, 0.012) * (1.0 - smoothstep(0.25, 0.5, cl));
    // the air: a faint haze, lit where the cloud is thin
    float hz = fbm4(q * vec2(0.0024, 0.004) + vec2(-t * 0.03, t * 0.01) + 3.0);
    add += vec3(1.0, 0.95, 0.86) * 0.035 * smoothstep(0.35, 0.8, hz) * (1.0 - 0.7 * shade);
    // dust: two layers, the nearer larger and quicker, glinting in the sun
    float px = 1.0 / max(uPx, 0.5);
    float m = motes(q, t, 46.0, vec2(-12.0, 3.0), 1.6 * px + 0.6, 0.0) + 0.6 * motes(q, t, 30.0, vec2(-7.0, 2.0), 1.1 * px + 0.45, 11.0);
    add += vec3(1.0, 0.95, 0.84) * 0.9 * m * (1.0 - 0.6 * shade);
    // a mote against the pale stone shows by its shadow side too: a faint dark fleck under the glint
    take += 0.12 * motes(q + vec2(0.0, -1.6 * px), t, 46.0, vec2(-12.0, 3.0), 1.6 * px + 0.6, 0.0);
  } else if (uMode == 3) {
    // Florence, the cathedral's flank in the February afternoon sun from the bell tower's side: the tower's shadow, an
    // upright band with soft edges sliding as that afternoon's sun is replayed; the lit marble a little warm, the
    // shade a little cool; once in a while the shadows of a few pigeons crossing the sunlit stone
    float x = p.x;
    float edgeL = uTower.x;
    float edgeR = uTower.x + uTower.y;
    float pen = 32.0; // a clear afternoon, the tower some fifteen metres off: a firm edge
    float inShade = smoothstep(edgeL - pen, edgeL + pen, x) * (1.0 - smoothstep(edgeR - pen, edgeR + pen, x));
    take = uTower.z * inShade;
    add += vec3(0.0, 0.006, 0.02) * inShade + vec3(0.045, 0.03, 0.01) * (1.0 - inShade) * uTower.z / 0.17;
    // the pigeons
    if (uFlock.w > 0.0) {
      float age = t - uFlock.x;
      if (age > 0.0 && age < 3.2) {
        float bird = 0.0;
        for (int b = 0; b < 5; b++) {
          float fb = float(b);
          float hb = hash11(fb * 3.7 + uFlock.x);
          vec2 at = vec2(uFlock.z > 0.0 ? -200.0 : uSize.x + 200.0, uFlock.y + (hb - 0.5) * 260.0);
          at.x += uFlock.z * (age - 0.12 * fb) * (uSize.x + 400.0) / 2.6;
          at.y += -age * 90.0 + 40.0 * sin(age * 2.0 + fb);
          vec2 d = q - at;
          float flap = 0.55 + 0.45 * sin(age * 22.0 + fb * 1.9);
          // a body and two wings, soft: the shadow of a bird some metres above the wall
          float body = exp(-(d.x * d.x) / 180.0 - (d.y * d.y) / 55.0);
          float wings = exp(-(d.x * d.x) / (800.0 * flap * flap + 60.0) - pow(d.y + 3.0 * abs(d.x) / 28.0, 2.0) / 40.0);
          bird = max(bird, max(body, wings * 0.8));
        }
        take += 0.22 * bird * (1.0 - inShade) * smoothstep(0.0, 0.3, age) * (1.0 - smoothstep(2.7, 3.2, age));
      }
    }
  } else if (uMode == 4) {
    // the Sagrada Família's floor under the Barcelona rows, from above: dark stone slabs, the Nativity side's glass as
    // soft washes of blue and green (the sky's light through it, no sun on that side at noon), and the Passion side's
    // as lozenges of leaded colour slanting in from the right, veiled (the record has the sky overcast), drifting a
    // little as the sun moves. Opaque: it replaces the room's dark there.
    vec2 g = q + uGlass.xy;
    // slabs in running bond (rows 190 px, slabs 260 to 460 px), each its own shade; the stone's grain, stain and pits
    // from the same surface as the Jerusalem wall; thin uneven joints
    float RH = 190.0;
    float ri = floor(q.y / RH);
    float rx = q.x + hash11(ri * 4.1) * 500.0;
    float SLL = 300.0 + 120.0 * hash11(ri * 1.3);
    float sx = floor(rx / SLL);
    vec2 si = vec2(sx, ri);
    float ex = min(fract(rx / SLL), 1.0 - fract(rx / SLL)) * SLL;
    float ey = min(fract(q.y / RH), 1.0 - fract(q.y / RH)) * RH;
    float jn = min(ex, ey) + (texture(uDetail, q / 512.0 * 1.7).b - 0.5) * 2.0;
    vec2 uo = vec2(hash12(si), hash12(si + 9.0)) * 512.0;
    vec4 dd = texture(uDetail, (q + uo) / 512.0);
    float slabK = (0.8 + 0.35 * hash12(si)) * (0.7 + 0.6 * dd.b) * (1.0 - 0.35 * dd.a) * (0.9 + 0.2 * dd.r);
    vec3 floorC = vec3(0.021, 0.0205, 0.019) * slabK * mix(0.45, 1.0, smoothstep(0.4, 1.8, jn));
    // the cool wash: broad, soft, from the left
    float cw = smoothstep(0.4, 0.85, fbm4(vec2(g.x * 0.0014, g.y * 0.0008) + 2.0)) * (1.0 - smoothstep(0.0, 0.8, p.x / uSize.x));
    vec3 cool = coolAt(fbm4(g * 0.0016 + 5.0)) * cw * uGlass.w;
    // the warm lozenges: one per lancet, slanting down from the right; projected across the nave the leaded pieces
    // blur into one another, so a lozenge is soft-edged colour, red at the window's foot to yellow-green at its head,
    // mottled where the pieces were
    vec2 dir = normalize(vec2(-0.62, 1.0));
    vec2 nrm = vec2(dir.y, -dir.x);
    float along = dot(g, dir);
    float across = dot(g, nrm);
    float bay = 360.0;
    float li = floor(across / bay);
    float lf = across - (li + 0.5) * bay;
    float hl = hash11(li * 1.7 + 0.3);
    float period = 1500.0 + 500.0 * hash11(li * 5.3);
    float ln = 300.0 + 140.0 * hash11(li * 2.9 + 1.1);
    float a0 = along - hl * period;
    float u = (a0 - floor(a0 / period) * period) / ln;
    float wdt = 50.0 + 20.0 * hl;
    float soft = 11.0 + 0.012 * ln;
    float loz = (1.0 - smoothstep(wdt - soft, wdt + soft, abs(lf))) * smoothstep(-0.03, 0.04, u) * (1.0 - smoothstep(0.86, 0.95, u));
    loz *= 1.0 - smoothstep(0.66, 0.95, u) * smoothstep(0.35, 1.05, abs(lf) / wdt);   // the lancet's rounded head
    // the tracery: a mullion down the middle and two transoms across, soft dark bars in the light
    float bars = (1.0 - 0.7 * (1.0 - smoothstep(2.0, 7.0, abs(lf)))) * (1.0 - 0.6 * (1.0 - smoothstep(0.006, 0.02, abs(u - 0.36)))) * (1.0 - 0.6 * (1.0 - smoothstep(0.006, 0.02, abs(u - 0.68))));
    loz *= bars * (0.6 + 0.4 * hash11(li * 9.1 + 4.0));                               // some windows brighter
    // the leaded pieces, each its colour, softened by the distance the light has come (a soft mosaic)
    vec2 cell = vec2((lf + 200.0) / 20.0, u * ln / 26.0);
    vec2 ci = floor(cell);
    vec2 cf = fract(cell);
    float lead = smoothstep(0.0, 0.22, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
    float hcol = hash12(ci + li * 7.0);
    vec3 pc = warmAt(clamp(u * 0.92 + (hcol - 0.5) * 0.3, 0.0, 1.0));
    if (hcol > 0.93) pc = coolAt(hash12(ci + 3.3));
    vec3 warm = pc * loz * mix(0.72, 1.0, lead) * uGlass.z;
    // the light lies on the stone: it takes the floor's own colour and grain
    vec3 lit = floorC + (cool * 0.06 + warm * 0.2) * slabK * mix(0.6, 1.0, smoothstep(0.4, 1.8, jn));
    vec3 cc = toSrgbA(lit * mix(0.5, 1.0, occ) * mix(0.7, 1.0, uGain));
    cc += (hash12(gl_FragCoord.xy + fract(t) * 91.0) - 0.5) / 255.0;
    o = vec4(cc * k, k);
    return;
  } else {
    // the colonnade's columns, four deep: rows of bases ROW px apart down the page, each column casting a soft band
    // along the sun's shadow direction, as long as its height allows; the deepest shade wins
    vec2 d = uSun.xy;
    float S = uCols.z;
    float w = uCols.w * 0.5;
    float ROW = 2600.0;
    float sh0 = 0.0;
    float r0 = floor((docY - uCols.y) / ROW);
    for (int kk = 0; kk < 3; kk++) {
      float rowY = uCols.y + (r0 - float(kk)) * ROW;
      vec2 rel = q - vec2(uCols.x + float(kk) * 0.37 * S, rowY);
      float back = rel.y / max(d.y, 0.05);   // how far back along the shadow to the row of bases
      if (back < 0.0) continue;
      float xb = rel.x - d.x * back;
      float fi = fract(xb / S + 0.5) - 0.5;
      float across = abs(fi * S) * max(d.y, 0.05);
      float pen = 150.0 + 0.035 * back;
      float inBand = 1.0 - smoothstep(w - pen, w + pen, across);
      float len = 1.0 - smoothstep(uSun.z * 0.8, uSun.z * 1.05, back);
      sh0 = max(sh0, inBand * len);
    }
    float inBand = sh0;
    float len = 1.0;
    // the cloud: thicker and thinner on its own clock and drifting with that morning's wind
    float thin = smoothstep(0.35, 0.75, fbm4(q * 0.0007 + vec2(t * 0.01, -t * 0.006)));
    float sh = inBand * len * uSun.w * (0.45 + 0.9 * thin);
    take = sh;
    add += vec3(0.035, 0.022, 0.006) * thin * (1.0 - inBand * len);
  }
  take *= k;
  add *= k;
  // Florence's foot: the sun's light leaving the marble into the gap's dark. A dusk laid on the page that deepens
  // toward the foot (kept light enough for the rail's dark ink), and, once the room's inks have turned for Elsewhere,
  // the rest of the light going on the clock, to a dark the light ink reads on. Not quietened beside the photographs:
  // the rail's words stand on it.
  if (uMode == 3) {
    // (before the inks turn, the marble may lose only about a fifth of its light, tower shadow included, or the
    // rail's dark words go under; so the passage's depth comes after, on the clock)
    float zone = smoothstep(uDusk.x - 900.0, uDusk.x + 36.0, docY);
    float pre = 0.2 * zone;
    take = mix(take, min(take, 0.04), zone);
    float full = 0.93 * smoothstep(uDusk.x - 520.0, uDusk.x + 20.0, docY) * uDusk.y;
    float dk = max(pre, full);
    add *= 1.0 - dk;
    take = 1.0 - (1.0 - take) * (1.0 - dk);
    add += vec3(0.012, 0.008, 0.005) * dk;
    if (uDusk.z > 0.0) {
      // drawn again under the marble, where it fades itself out into the gap: the dusk alone
      float kk = smoothstep(uRange.x, uRange.y, docY);
      o = vec4(vec3(0.0), clamp(dk * kk, 0.0, 1.0));
      return;
    }
  }
  add += (hash12(gl_FragCoord.xy + fract(t) * 91.0) - 0.5) / 255.0 * k;
  o = vec4(max(add, 0.0), clamp(take, 0.0, 1.0));
}`;
