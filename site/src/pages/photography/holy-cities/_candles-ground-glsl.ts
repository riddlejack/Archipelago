// Shaders for Jerusalem's ground (_candles-ground.ts): the church's stone behind the photographs, lit only by the
// lamps and candles in front of it; and the same stone again from Elsewhere to the page's foot, in the light of the
// Sagrada Família's glass and then of the candles once more. Three programs:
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
//
// The arch onto the nave (October 7, 2026; its plan is _candles-wall.ts archPlan). On this face it is a ring of
// voussoirs over long-and-short quoins down the jambs, laid in the same stone, and a hole: inside the opening's
// outline this canvas is black and _candles.ts's canvas, which draws the reveal and the nave, lies over it. The pieces
// both shaders need are exported from here: the noise, the baked surface, the arch's outline (ARCH_SDF), the dressed
// stones' joints (ARCH_STONES), one block's face (STONE_FACE) and its colour under a light (STONE_SHADE).
//
// The way out to the Western Wall (October 7, 2026; its plan is _candles-wall.ts dayPlan). The same masonry runs on
// under the church's last ledge to the foot of the Old City: there the courses are not laid between ledges but grow,
// course by course, from the church's to the Wall's great ashlars (openU, blockOpen), whose stones take a drafted
// margin and a flat face as they grow (wallFace); and daylight is a second light on the same stone (dayX, dayShade):
// up off the paving under the ledge, the open sky's by the Wall's rows, in the colours of Jack's Wall frames. Nothing
// is laid twice or cross-faded: one block function per pixel, its numbers a function of the document y.
//
// Elsewhere and the ending (October 7, 2026; its plan is _candles-wall.ts elsePlan). The same wall, the church's
// courses between its ledges, with no daylight: a dark interior. Its light under Elsewhere's rows is the Sagrada
// Família's glass (glassAt: the lozenges and washes Jack liked, which until then lay on slabs drawn as a floor seen
// from above, an opaque overlay): here it is light arriving on the stone from up and to the right, so it takes each
// block's shade, is lost in the joints, rakes the tooling, and is cut off by the photographs and under the ledges
// (LIGHT's fourth channel). Toward the ending it goes, down the page, and what is left is the candles'.
//
// The ledges' edges (the same day). LIGHT is at half this canvas's resolution, and a ledge's top and foot are lines
// the light changes at (a ledge's own shadow begins at its foot), so the shadow under every ledge was a soft band
// that bled onto the ledge's face. STONE can read the light from the rows on each pixel's own side of those lines
// (lightRow), and LIGHT end a ledge's shadow on a line (uPen). HALF-DONE: it is behind ?ledge=crisp
// (_candles-ground.ts), because the soft dark band on the sill's face is still there with it.

import { COURSE_CHURCH, COURSE_WALL, DAY_CAP, DAY_L, DAY_RISE, LEDGE_LINE } from './_candles-wall';
// (the join from the Old City into Elsewhere, October 9, 2026: _candles-wall.ts leavePlan. The open masonry gives its
// courses back and ends on a ledge (openU, blockOpen), the daylight leaves it from above downward (dayX, dayShade),
// and from that ledge down a pixel is Elsewhere's: main() decides the stretch by the pixel's document y, so one
// frame draws both and neither is ever taken away.)

export const MAX_LIGHTS = 48;
export const MAX_PHOTOS = 8;
export const MAX_LEDGES = 8;

/** Elsewhere's light on the stone (linear, before the tone curve). The interior's own dim light: the sky's through
 *  the glass over the rows, and what the far candles leave by the ending (each the light's colour times its
 *  strength). The glass: the lozenges' and the washes' strengths; how much of a block's own shade the lozenges take.
 *  The most the dim light and one lozenge may each give the stone, as luminance: the rail's inks are set against
 *  them (_candles-ground.ts glassInkLum). */
export const AMB_GLASS: readonly [number, number, number] = [0.095, 0.106, 0.112];
export const AMB_CANDLE: readonly [number, number, number] = [0.085, 0.052, 0.03];
export const GLASS_WARM = 0.45;
export const GLASS_COOL = 0.2;
export const GLASS_SHADE = 0.6;
export const AMB_CAP = 0.036;
/** The join from the Old City into Elsewhere: how far the daylight's colour goes back, as it leaves, from the Wall's
 *  open shade to the warm light that came up off the paving (0: not at all; 1: all the way by where it has gone). */
export const LEAVE_WARM = 0.8;
export const GLASS_CAP = 0.15;

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NOISE = /* glsl */ `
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


/** The opening's outline on the wall plane. p: px right of the axis, px above the sill; a: half its width; hS: the
 *  springing's height; c: the arcs' centres beyond the axis. Negative inside, in px near the line. */
export const ARCH_SDF = /* glsl */ `
float sdArch(vec2 p, float a, float hS, float c) {
  float ax = abs(p.x);
  if (p.y <= hS) return max(ax - a, -p.y);
  return max(length(vec2(ax + c, p.y - hS)) - (a + c), -p.y);
}
`;

/**
 * The dressed stones round the opening, shared by the face (STONE_FS) and the reveal (_candles-glsl.ts), so a joint on
 * the face runs on round the arris: the jamb's stones by height (jambY), long and short by turns on the face
 * (jambLen); the voussoirs by angle from the springing (voussoirs: x the stone's index, y and z the px to its lower
 * and upper joints along the arc at radius r; the top one on each side ends at the axis).
 */
export const ARCH_STONES = /* glsl */ `
float jambN(float hS) { return max(2.0, floor(hS / 190.0 + 0.5)); }
float jambY(float k, float nJ, float hS) {
  if (k <= 0.0) return 0.0;
  if (k >= nJ) return hS;
  return (k + 0.3 * (hash11(k * 5.71 + 2.3) - 0.5)) * hS / nJ;
}
float jambK(float y, float nJ, float hS) {
  float k = clamp(floor(y / hS * nJ), 0.0, nJ - 1.0);
  if (y < jambY(k, nJ, hS) && k > 0.0) k -= 1.0;
  else if (y >= jambY(k + 1.0, nJ, hS) && k + 1.0 < nJ) k += 1.0;
  return k;
}
float jambLen(float k, float ring) { return ring * (mod(k, 2.0) < 0.5 ? 1.3 : 0.78) * (0.94 + 0.12 * hash11(k * 2.37 + 0.4)); }
float voussoirB(float i, float nV, float phi) {
  if (i <= 0.0) return 0.0;
  return phi * (i + 0.24 * (hash11(i * 3.1 + 0.7) - 0.5)) / nV;
}
// th: the angle from the springing, about the far centre; r: the radius there; ax: px from the axis
vec3 voussoirs(float th, float r, float ax, float a, float c) {
  float R = a + c;
  float phi = acos(c / R);
  float nV = max(3.0, floor(R * phi / 170.0 + 0.5));
  float i = clamp(floor(th / phi * nV), 0.0, nV - 1.0);
  if (th < voussoirB(i, nV, phi) && i > 0.0) i -= 1.0;
  else if (i + 1.0 < nV && th >= voussoirB(i + 1.0, nV, phi)) i += 1.0;
  float lo = (th - voussoirB(i, nV, phi)) * r;
  float hi = i + 1.0 < nV ? (voussoirB(i + 1.0, nV, phi) - th) * r : ax;
  return vec3(i, lo, hi);
}
`;

/** One block's face at q (px on its surface): b.x the px to its nearest joint, b.yz its ids. The height out from the
 *  joints' depth (px); info: the arris (0 in the joint to 1 on the face), the stain, the block's shade, 0; grain: the
 *  surface's relief there. Needs NOISE and uDetail. */
export const STONE_FACE = /* glsl */ `
float stoneFace(vec2 q, vec3 b, out vec4 info, out float grain) {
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
  info = vec4(edge, d1.b, id, 0.0);
  grain = d1.r;
  return edge * (5.0 + face);
}
`;

/** The stone's colour (linear, before the tone curve) under the light E arriving from dir, both in the face's own
 *  frame (z out of it); n the face's normal there; q its place (for the soot). Needs NOISE, uAlbedo, uDeep. */
export const STONE_SHADE = /* glsl */ `
vec3 stoneShade(vec2 q, vec4 info, vec3 n, vec3 dir, vec3 E) {
  float lam = clamp(dot(n, dir) / max(dir.z, 0.2), 0.0, 2.2);
  // each block its own shade; soot in long streaks and in the stain; dark deep joints; pits
#if defined(SKIP_SOOT)
  float soot = 0.0;
#elif defined(GREAD)
  float soot = gSoot;
#else
  float soot = smoothstep(0.25, 0.85, fbm4(q * vec2(0.0035, 0.0009) + 4.0));
#endif
  vec3 alb = uAlbedo * (0.62 + 0.75 * info.z) * mix(0.42, 1.2, smoothstep(0.3, 0.7, info.y)) * mix(1.0, 0.45, soot);
  alb *= mix(0.32, 1.0, info.x);
  if (info.w > 0.0) alb = uAlbedo * mix(0.85, 1.1, info.y);
  float lum = dot(E, vec3(0.3, 0.55, 0.15));
  vec3 c = alb * E * mix(uDeep, vec3(1.0), smoothstep(0.0, 0.45, lum)) * lam;
  vec3 hv = normalize(dir + vec3(0.0, 0.0, 1.0));
  c += E * 0.05 * pow(max(dot(n, hv), 0.0), 24.0) * info.x;
  return c;
}
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;

const LIGHTS_DECL = /* glsl */ `
uniform vec4 uL[${MAX_LIGHTS}];   // x (window), y (band px), distance from the wall, strength
uniform vec4 uLc[${MAX_LIGHTS}];  // colour, smoke (0..1)
uniform vec4 uLs[${MAX_LIGHTS}];  // the flame's sway (px), seed, 1 for a hanging lamp, its power (for the bounce)
uniform int uN;
uniform vec4 uLedge[${MAX_LEDGES}]; // a ledge: its middle (band px), how far it stands out, its height, its middle on the page (document px)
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
uniform vec2 uPen;   // a ledge's shadow ends over this much of the ledge's depth inside its edge, and outside it (px)
uniform vec3 uGl;    // the glass's light (Elsewhere): toward it along the wall, px for each px out from the wall; on (1/0)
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
        e *= smoothstep(g.y - uPen.x, g.y + uPen.y, zc);
      }
    }
    E += uLc[i].rgb * e;
    D += e * d * inversesqrt(r2);
  }
  // (the bounce is diffuse: the photographs shade it more gently than a flame's direct light)
  // it saturates: a bay full of candles is not much brighter than one with a few, it is the stone's own glow
  E = (E + uAmbient) * occ + uBounce * (1.0 - exp(-B / 0.25)) * sqrt(occ);
  vec3 dir = length(D) > 1e-6 ? normalize(D) : vec3(0.0, 0.0, 1.0);
  // the glass's light: how much of it reaches this place past the photographs (hung uOff px off the wall) and past
  // the ledges (a point under a ledge's foot looks up at the light past the ledge's depth)
  float gv = 1.0;
  if (uGl.z > 0.5) {
    vec2 q = p + uGl.xy * uOff;
    for (int k = 0; k < ${MAX_PHOTOS}; k++) {
      if (k >= uNP) break;
      gv *= smoothstep(-7.0, 7.0, sdBox(q - uP[k].xy, uP[k].zw));
    }
    for (int j = 0; j < ${MAX_LEDGES}; j++) {
      if (j >= uNL) break;
      vec4 g = uLedge[j];
      float f0 = g.x + 0.5 * g.z;
      if (p.y >= f0) gv *= smoothstep(g.y - 1.5, g.y + 1.5, (p.y - f0) / max(-uGl.y, 1e-3));
    }
  }
  o0 = vec4(E / 4.0, occ);
  o1 = vec4(dir * 0.5 + 0.5, gv);
}`;

export const STONE_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
// The stone's own surface is the same at a place on the page in every frame: GBAKE writes it (the normal, the block's
// info, the soot, the open masonry's terms) into three textures for the rows of the page that have come into the
// band, and GREAD shades from them; with neither, each pixel works it out itself (the fallback, and ?gskip=cache).
#ifdef GBAKE
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
#else
out vec4 o;
#endif
uniform vec2 uG;        // the kept surface: the band's top row in it, its rows
#ifdef GREAD
uniform sampler2D uG0;
uniform sampler2D uG1;
uniform sampler2D uG2;
#endif
float gSoot = 0.0;
${NOISE}
uniform sampler2D uDetail;
uniform sampler2D uLight0;
uniform sampler2D uLight1;
uniform vec2 uSize;
uniform vec2 uBand;     // its top (document px), the time
uniform float uPx;
uniform vec4 uArch;     // the arch onto the nave: its axis (window x), its sill (document y), half its width, the springing's height over the sill (px)
uniform vec4 uArch2;    // its arcs' centres beyond the axis (px), its voussoirs' length (px), on (1/0), 1 where it is the ending's arch
uniform vec2 uFade;
uniform float uGain;
uniform vec3 uDeep;     // the tint of a dim light
uniform vec3 uAlbedo;
uniform vec3 uSmokeC;
uniform float uSmoke;
uniform float uExpo;
uniform sampler2D uField; // the opener photograph, blurred (sRGB)
uniform vec4 uPhoto;      // its box, document px: left, top, width, height
uniform vec4 uPass;       // z 1: the landing's passage, document px: where the stone begins to show, where the candles have it. z 2: Jerusalem's head, document px: where the wall begins to show, where it is whole (clear above). z 0: neither
uniform vec4 uDay;        // the daylight, document px: where it begins, the last ledge's top, where it is whole; on (1/0)
uniform vec4 uOpen;       // the open masonry: its top (the last ledge's foot, document px), the px its courses grow over, the foot of the bay a placed ledge cuts (document px; 0: none), the foot of the Holy Sepulchre's last photograph (document px)
uniform vec4 uDress;      // document px: the day sees the church's own shades above x, the Wall's quiet stone from y; the cloud's breathing comes in from z to w
uniform vec3 uTintUp;     // the daylight's colour on the stone (luminance 1): up off the paving
uniform vec3 uTintWall;   //   and the Wall's own dressed stone in open shade (the median of Jack's frames)
uniform vec4 uElse;       // Elsewhere's wall, document px: where it begins to show, where it is whole; z 1: the band is Elsewhere's, 2: joined to the Old City's masonry (a pixel is Elsewhere's from x down, and the wall is whole across the join), 0: Jerusalem's; the light's rows down the band (0: the light is read plainly)
uniform vec4 uElse2;      // its light, document px: the glass whole above x, gone below y; the glass comes in from z to w (w <= z: it is there from the top)
uniform vec4 uLeave;      // the join from the Old City, document px: the courses shrink from x to the join's ledge's top at y; the inks' line in that ledge z; on (1/0)
uniform vec4 uLeave2;     // its daylight, document px: whole above x, gone below y; -, -
uniform vec4 uGlass;      // the glass: the sun's drift (px across, px along), the direct light's strength, the sky's
uniform vec3 uGdir;       // toward the glass's light, in the wall's frame (z out of it)
${LIGHTS_DECL}
${ARCH_SDF}
${ARCH_STONES}
${STONE_FACE}
${STONE_SHADE}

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
// One course's stones, as block() lays them: over and under are the px to the course's own joints, L the stones'
// mean length, off the course's shift along the wall.
vec4 laid(vec2 q, float over, float under, float cid, float L, float off) {
  float x = q.x + off;
  float jit = 0.42 * L;
  float j = floor(x / L);
  if (x < j * L + jit * (hash12(vec2(j, cid)) - 0.5)) j -= 1.0;
  else if (x >= (j + 1.0) * L + jit * (hash12(vec2(j + 1.0, cid)) - 0.5)) j += 1.0;
  float left = j * L + jit * (hash12(vec2(j, cid)) - 0.5);
  float right = (j + 1.0) * L + jit * (hash12(vec2(j + 1.0, cid)) - 0.5);
  return vec4(min(min(x - left, right - x), min(over, under)), cid, j, 0.0);
}
// The bay over a last ledge that was placed in it (no ledge of the wall's own plan fell in the open stretch): laid
// as the plan has it, to the plan's own next ledge at b, so every course above is where it always was, and cut by the
// ledge's top at yc. A course the cut would leave under 70 px high goes into the one over it.
vec4 blockCut(vec2 q, float a, float b, float seed, float yc) {
  float D = max(40.0, b - a);
  float n = max(1.0, floor(D / 170.0 + 0.5));
  float ch = D / n;
  float k = clamp(floor((q.y - a) / ch), 0.0, n - 1.0);
  if (q.y < courseB(k, a, b, n, ch, seed) && k > 0.0) k -= 1.0;
  else if (q.y >= courseB(k + 1.0, a, b, n, ch, seed) && k + 1.0 < n) k += 1.0;
  if (k > 0.0 && yc - courseB(k, a, b, n, ch, seed) < 70.0) k -= 1.0;
  float top = courseB(k, a, b, n, ch, seed);
  float bot = min(courseB(k + 1.0, a, b, n, ch, seed), yc);
  if (yc - bot < 70.0) bot = yc;
  float cid = fract(seed * 0.0137) * 97.0 + k;
  return laid(q, q.y - top, bot - q.y, cid, 230.0 + 260.0 * hash11(cid * 2.71 + 0.9), hash11(cid * 7.13 + 3.1) * 600.0);
}
// The open masonry under the last ledge. Its courses are counted by u, which grows by one a course: du/dy is one
// over the course's height there, and that goes from the church's course to the Wall's by a smoothstep over uOpen.y
// px, so u has a closed form and every joint is one line, wherever the band is. yy: px under the masonry's top.
const float H_CHURCH = ${COURSE_CHURCH.toFixed(1)};
const float H_WALL = ${COURSE_WALL.toFixed(1)};
float openU(float yy, out float rate) {
  float G = uOpen.y;
  float r0 = 1.0 / H_CHURCH;
  float r1 = 1.0 / H_WALL;
  float t = clamp(yy / G, 0.0, 1.0);
  rate = r0 + (r1 - r0) * t * t * (3.0 - 2.0 * t);
  float u = r0 * min(yy, G) + (r1 - r0) * G * (t * t * t - 0.5 * t * t * t * t) + r1 * max(yy - G, 0.0);
  if (uLeave.w > 0.5) {
    // the join into Elsewhere: the courses give back what they grew, by the same curve, and are the church's at its ledge
    float a = uLeave.x - uOpen.x;
    float G2 = max(uLeave.y - uLeave.x, 1.0);
    float t2 = clamp((yy - a) / G2, 0.0, 1.0);
    rate -= (r1 - r0) * t2 * t2 * (3.0 - 2.0 * t2);
    u -= (r1 - r0) * (G2 * (t2 * t2 * t2 - 0.5 * t2 * t2 * t2 * t2) + max(yy - a - G2, 0.0));
  }
  return u;
}
// (a course's upper joint in u: a tenth of a course either way, so no two courses are one height)
float openB(float k) { return k <= 0.0 ? 0.0 : k + 0.2 * (hash11(k * 1.31 + 7.7) - 0.5); }
// what the open masonry's stone is where surface() was last asked: 0 the church's dressing to 1 the Wall's; 0 on a
// stone's drafted margin to 1 on its raised face; the px under the stone's upper joint, and its course's height
float gGrow = 0.0;
float gBoss = 0.0;
vec2 gCourse = vec2(1e4, 170.0);
vec4 blockOpen(vec2 q) {
  float rate;
  float u = openU(q.y - uOpen.x, rate);
  float k = max(floor(u), 0.0);
  if (u < openB(k) && k > 0.0) k -= 1.0;
  else if (u >= openB(k + 1.0)) k += 1.0;
  // (px to the joints: the course's height changes slowly, so this is exact at a joint and near it)
  float over = (u - openB(k)) / rate;
  float under = (openB(k + 1.0) - u) / rate;
  float back = 0.0;
  if (uLeave.w > 0.5) {
    // the last course lies on the join's ledge (a course the ledge would leave under half its height goes into the
    // one over it); and how far a course has shrunk again, by its number
    float rE;
    float uE = openU(uLeave.y - uOpen.x, rE);
    float kE = max(floor(uE), 0.0);
    if (uE < openB(kE) && kE > 0.0) kE -= 1.0;
    else if (uE >= openB(kE + 1.0)) kE += 1.0;
    if (uE - openB(kE) < 0.5 && kE > 0.0) kE -= 1.0;
    if (k >= kE) { k = kE; over = (u - openB(k)) / rate; under = uLeave.y - q.y; }
    float rS;
    float uS = openU(uLeave.x - uOpen.x, rS);
    float ts = clamp((k + 0.5 - uS) / max(kE + 1.0 - uS, 1.0), 0.0, 1.0);
    back = ts * ts * (3.0 - 2.0 * ts);
  }
  gCourse = vec2(over, over + under);
  // how far this course has grown: by its number, so a course is one thing along its whole length
  float uG = 0.5 * (1.0 / H_CHURCH + 1.0 / H_WALL) * uOpen.y;
  float g = clamp((k + 0.5) / uG, 0.0, 1.0);
  gGrow = g * g * (3.0 - 2.0 * g) * (1.0 - back);
  float cid = 431.0 + k;
  // stones 0.55 to 1.2 m long in the church's courses, 1.3 to 3.1 m in the Wall's (the survey: 0.8 m and more, no two alike)
  float L = mix(230.0 + 260.0 * hash11(cid * 2.71 + 0.9), 560.0 + 740.0 * hash11(cid * 4.3 + 1.7), gGrow);
  return laid(q, over, under, cid, L, hash11(cid * 7.13 + 3.1) * 900.0);
}
// One stone of the open masonry: the church's face (STONE_FACE, term for term) and, as the courses grow, the Wall's
// dressing: joints laid tighter, a drafted margin 6 to 17 cm wide and 1.5 cm deep (6.3 px) round a raised face, the
// margin's inner line cut by hand (it wanders, and is worn soft), the face flatter.
float wallFace(vec2 q, vec3 b, out vec4 info, out float grain) {
  float id = hash12(b.yz + 0.5);
  float id2 = hash12(b.zy * 1.7 + 3.3);
  vec2 uo = vec2(id, id2) * 512.0;
  float wear = texture(uDetail, (q * 0.5 + uo) / 512.0).r;
  float chip = (texture(uDetail, (q * vec2(1.7, 1.3) + uo.yx) / 512.0).b - 0.5) * 9.0;
  float soft = (1.6 + 5.0 * wear * id2 * id2) * mix(1.0, 0.55, gGrow);
  float edge = smoothstep(1.5 * mix(1.0, 0.45, gGrow), 1.5 + soft, b.x + min(chip, 0.0) - mix(1.0, 0.3, gGrow));
  float ang = (id - 0.5) * 1.7 + 0.785 * step(0.5, id2);
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec4 d1 = texture(uDetail, (q + uo) / 512.0);
  float g = texture(uDetail, (R * q + uo.yx) / 512.0).g;
  float tooled = step(0.55, id2);
  float spall = vnoise((q + uo) * 0.012, 0.0) * 3.4 + vnoise((q + uo) * 0.03, 0.0) * 1.4;
  float face = spall + 2.4 * d1.r + 0.45 * g * tooled - 0.5 * d1.a;
  float mw = min(25.0 + 46.0 * hash12(b.yz * 2.3 + 1.1), 0.13 * gCourse.y) + (vnoise((q + uo) * 0.021, 0.0) - 0.5) * 12.0 + (wear - 0.5) * 6.0;
  float ms = 3.0 + 5.0 * id2;
  gBoss = smoothstep(mw - ms, mw + ms, b.x);
  info = vec4(edge, d1.b, id, 0.0);
  grain = d1.r;
  return edge * (mix(5.0, 2.5, gGrow) + mix(1.0, 0.5, gGrow) * face + 6.3 * gGrow * gBoss);
}
// The dressed stones round the opening, on the face. pa: px right of the axis, px above the sill. True where pa is on
// one of them (b: the px to its nearest joint, its ids); else dOut is the px to the nearest of them, which is a joint
// for the coursed stone that meets them. Inside the opening the nearest stone's face runs on (the other canvas covers it).
bool archStones(vec2 pa, out vec3 b, out float dOut) {
  float a = uArch.z, hS = uArch.w, c = uArch2.x, ring = uArch2.y;
  float ax = abs(pa.x);
  float side = pa.x < 0.0 ? 0.0 : 1.0;
  float xo = ax - a;
  b = vec3(0.0);
  dOut = 1e5;
  if (pa.y < 0.0) return false;
  float nJ = jambN(hS);
  if (pa.y <= hS) {
    float k = jambK(pa.y, nJ, hS);
    float len = jambLen(k, ring);
    float lo = pa.y - jambY(k, nJ, hS);
    float hi = jambY(k + 1.0, nJ, hS) - pa.y;
    if (xo < len) { b = vec3(min(min(lo, hi), len - xo), 613.0 + 31.0 * side, k); return true; }
    dOut = xo - len;
    // the longer stone under or over this one, and the springer over the top one
    if (k > 0.0 && xo < jambLen(k - 1.0, ring)) dOut = min(dOut, lo);
    if (xo < (k + 1.0 < nJ ? jambLen(k + 1.0, ring) : ring)) dOut = min(dOut, hi);
    return false;
  }
  vec2 d = vec2(ax + c, pa.y - hS);
  float r = length(d);
  if (r < a + c + ring) {
    vec3 v = voussoirs(atan(d.y, d.x), r, ax, a, c);
    b = vec3(min(min(v.y, v.z), a + c + ring - r), 677.0 + 31.0 * side, v.x);
    return true;
  }
  dOut = r - (a + c + ring);
  // the top quoin, where it is longer than the springer over it
  if (xo < jambLen(nJ - 1.0, ring)) dOut = min(dOut, pa.y - hS);
  return false;
}
// the wall's height at q (px out from the joints' depth), and info (edge, stain, block id, ledge)
float surface(vec2 q, out vec4 info) {
  // the ledges round q (band px in the uniforms)
  float y = q.y - uBand.x;
  float above = -1e6;
  float below = 1e6;
  float seedA = 0.0;
  // (the bay's two lines on the page, from the ledges' own places there (uLedge.w) and not from the band's top: the
  // courses and their stones are seeded by them, and the band's top is no longer a whole number of px, so a sum with
  // it would change in its last bit as the band moved and lay the bay again)
  float aboveD = 0.0;
  float belowD = 0.0;
  float ledge = 0.0;
  float lh = 0.0;
  for (int i = 0; i < ${MAX_LEDGES}; i++) {
    if (i >= uNL) break;
    vec4 g = uLedge[i];
    float t = g.x - 0.5 * g.z;
    float f = g.x + 0.5 * g.z;
    if (f <= y && f > above) { above = f; seedA = g.w; aboveD = g.w + 0.5 * g.z; }
    if (t > y && t < below) { below = t; belowD = g.w - 0.5 * g.z; }
    if (y >= t && y < f) {
      // the moulding: a rounded top, a flat face, a cavetto under it, the face standing g.y out
      float u = (y - t) / g.z;
      float prof = smoothstep(0.0, 0.16, u) * (1.0 - 0.55 * smoothstep(0.62, 1.0, u));
      ledge = 1.0;
      lh = g.y * prof;
    }
  }
  if (above < -1e5) { above = -uBand.x; seedA = 0.0; aboveD = 0.0; } // above the first ledge: from the page's top
  if (below > 1e5) { below = above + 1800.0; belowD = aboveD + 1800.0; }
  // joints waver a little: the stones were laid by hand
  vec2 w = q + vec2(vnoise(q * vec2(0.004, 0.02), 0.0) - 0.5, vnoise(q * vec2(0.02, 0.004) + 9.0, 0.0) - 0.5) * 5.0;
  vec4 b;
  // under the last ledge: the open masonry. Over a last ledge that was placed: the plan's own bay, cut by it.
  bool open = uDay.w > 0.5 && q.y >= uOpen.x && (uLeave.w < 0.5 || q.y < uLeave.y);
  // (the great ashlars were cut true: their joints waver less)
  if (open) w = mix(w, q, 0.65 * smoothstep(0.0, uOpen.y, q.y - uOpen.x));
  if (open) b = blockOpen(w);
  else if (uDay.w > 0.5 && uOpen.z > 0.0 && abs(belowD - uDay.y) < 1.0) b = blockCut(w, aboveD, uOpen.z, seedA, uDay.y);
  else b = block(w, aboveD, belowD, seedA);
  // the arch: its voussoirs and quoins in place of the courses, and their backs a joint for the courses that meet them
  if (uArch2.z > 0.5) {
    vec2 pa = vec2(w.x - uArch.x, uArch.y - w.y);
    if (abs(pa.x) < uArch.z + 1.5 * uArch2.y && pa.y > 0.0 && pa.y < uArch.w + uArch.z + uArch2.x + uArch2.y) {
      vec3 ab;
      float dOut;
      if (archStones(pa, ab, dOut)) b = vec4(ab, 0.0);
      else b.x = min(b.x, dOut);
    }
  }
  float grain;
  float h;
  if (open) h = wallFace(q, b.xyz, info, grain);
  else { gGrow = 0.0; gBoss = 0.0; gCourse = vec2(1e4, 170.0); h = stoneFace(q, b.xyz, info, grain); }
  if (ledge > 0.0) { h = lh + 1.2 * grain; info.x = 1.0; }
  info.w = ledge;
  return h;
}
// The daylight on a flat, mean stone at a document y, as exposure (the tone curve gives 1 - exp(-x)): the lightness
// path of _candles-wall.ts (dayExposure there is this function, term for term): rising into the last ledge from
// above, then from the ledge's top on down to the whole day.
float easeIn(float t) { return t * t * (3.0 - t) * 0.5; }
float dayX(float y) {
  if (y <= uDay.x) return 0.0;
  float L;
  if (uLeave.w > 0.5 && y >= uLeave2.x) {
    // the join into Elsewhere: the same path run the other way (_candles-wall.ts leaveExposure)
    if (y >= uLeave2.y) return 0.0;
    if (y < uLeave.z) L = ${DAY_L.under.toFixed(4)} + ${(DAY_L.full - DAY_L.under).toFixed(4)} * (1.0 - easeIn(1.0 - clamp((uLeave.z - y) / (uLeave.z - uLeave2.x), 0.0, 1.0)));
    else L = ${DAY_L.over.toFixed(4)} * pow((uLeave2.y - y) / (uLeave2.y - uLeave.z), ${DAY_RISE.toFixed(2)});
  } else if (y < uDay.y) L = ${DAY_L.over.toFixed(4)} * pow((y - uDay.x) / (uDay.y - uDay.x), ${DAY_RISE.toFixed(2)});
  else L = ${DAY_L.under.toFixed(4)} + ${(DAY_L.full - DAY_L.under).toFixed(4)} * (1.0 - easeIn(1.0 - min(1.0, (y - uDay.y) / (uDay.z - uDay.y))));
  return -log(1.0 - L * L * L);
}
// A stone's slits: short dark strokes, each a little off the upright its own way, one in some cells of 38 by 64 px.
float slits(vec2 q, float seed) {
  vec2 c = vec2(38.0, 64.0);
  vec2 cell = floor(q / c);
  float h = hash12(cell + seed);
  if (h > 0.42) return 0.0;
  vec2 d = q - (cell + vec2(0.2 + 0.6 * hash12(cell + seed + 3.1), 0.25 + 0.5 * hash12(cell + seed + 7.7))) * c;
  float len = 3.0 + 9.0 * hash12(cell + seed + 1.3);
  return (1.0 - smoothstep(0.5, 1.5, abs(d.x + (0.5 * hash12(cell + seed + 5.9) - 0.12) * d.y))) * (1.0 - smoothstep(len - 2.5, len, abs(d.y)));
}
// The stone under that daylight (linear, before the tone curve). The same stone: where the day begins each block
// has the church's shade, soot and stain (the candles go on seeing them so all the way); by the last ledge the day
// shows it as the Wall's own, clean and nearly of one shade, with what Jack's frames of the Wall show on it kept
// faint: a patina in broad patches, the grain, pits, slits, runs down the face from the joint above (as quiet under
// the Wall's photographs as its painted sheet was). Under the ledge the small courses are pointed (their joints the
// mortar's pale line); the great ashlars are laid dry, a dark hairline between them. The light comes up off the paving at first, raking the stone from below, and is the open
// sky's by the Wall's rows; its colour goes from that warm bounce to the Wall's dressed stone in open shade.
// occ: the photographs' occlusion; course: the px under the stone's upper joint, its course's height; t: the clock.
vec3 dayShade(vec2 q, vec4 info, vec3 n, float docY, float occ, float grow, float boss, vec2 course, float t) {
  float x = dayX(docY);
  float w = smoothstep(uDress.x, uDress.y, docY);
  // (the join into Elsewhere: under its ledge the day sees the church's own shades again by where it has gone)
  bool lv = uLeave.w > 0.5;
  if (lv && docY > uLeave.z) w *= 1.0 - smoothstep(uLeave.z + 20.0, uLeave2.y, docY);
  float sky = smoothstep(uDay.y, uDay.z, docY);
  float stain = smoothstep(0.3, 0.7, info.y);
  // the church's stone, as the candles see it
  float church = (0.62 + 0.75 * info.z) / 0.995 * mix(0.42, 1.2, stain) / 0.81;
  if (w < 1.0) church *= mix(1.0, 0.45, smoothstep(0.25, 0.85, fbm4(q * vec2(0.0035, 0.0009) + 4.0))) / 0.8;
  church *= mix(0.32, 1.0, info.x);
  // the Wall's
  vec4 dd = texture(uDetail, (q * 1.31 + info.z * vec2(512.0, 311.0)) / 512.0);
  float patina = fbm4(q * 0.0045 + 11.0);
  float wall = (0.955 + 0.09 * info.z) * mix(0.93, 1.05, stain) * (0.95 + 0.1 * patina) * (0.97 + 0.06 * dd.r) * (1.0 - 0.2 * dd.a * info.x);
  if (course.x < 9e3) {
    // under the last ledge. Runs down the face from the joint above, and the wash under a stone's top edge
    float run = smoothstep(0.5, 0.8, vnoise(vec2(q.x * 0.085, q.y * 0.005) + info.z * 37.0, 0.0)) * exp(-course.x / (0.38 * course.y));
    wall *= 1.0 - grow * (0.07 * run + 0.035 * exp(-course.x / 46.0));
    // the drafted margin, chiselled smooth, is a little lighter than the pecked face it frames
    wall *= 1.0 + 0.035 * grow * (1.0 - boss);
    // the joint: pointed where the stones are small (the mortar's pale line), a dark dry hairline between the great ones
    wall *= mix(mix(1.06, 0.5, grow), 1.0, info.x);
    // the stone's own slits (in his frames a few mm wide, a centimetre to five long), on the great stones' faces
    wall *= 1.0 - 0.26 * grow * boss * slits(q, info.z * 91.0);
  } else {
    // over it, the church's own wall in the day: its joints pointed like those under the ledge (the day shows the
    // mortar the candles leave dark), a little of the candles' soot still on it
    wall *= mix(0.86, 1.0, info.x) * mix(1.0, 0.8, smoothstep(0.25, 0.85, fbm4(q * vec2(0.0035, 0.0009) + 4.0)));
  }
  float alb = mix(church, wall, w);
  if (info.w > 0.0) alb = mix(0.9, 1.08, info.y);
  vec3 dir = normalize(mix(vec3(0.0, 0.85, 0.5), vec3(0.0, -0.3, 0.95), sky));
  float lam = clamp(dot(n, dir) / max(dir.z, 0.2), 0.0, 2.2);
  alb *= mix(1.0, lam, mix(0.55, 0.35, sky));
  // the photographs' occlusion: whole beside the Holy Sepulchre's dark-edged rows (the stone falls to black round
  // them, in any light), a soft contact shadow in the open day
  alb *= mix(occ, pow(occ, 0.45), smoothstep(uOpen.w, uDay.y, docY));
  // every stone on its light's side of the mark at which white and black inks read alike: over the ledge none is
  // lit past it by the day, under the ledge's line none is left short of it (_candles-wall.ts DAY_CAP)
  // (the join's ledge keeps the light from above off the wall just under it: its own soft shadow, 26 px being the ledge's height)
  if (lv && docY >= uLeave.y + 26.0) alb *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 70.0, docY - uLeave.y - 26.0));
  // (at the join's ledge the sides are exchanged: over its line none is left short of the mark, under it none is lit
  // past it, less what the interior's own dim light adds as it comes up there: glassShade)
  if (docY < uDay.y) alb = min(alb, ${DAY_CAP.over.toFixed(4)} / max(x, 1e-4));
  else if (lv && docY >= uLeave.z + 2.0) alb = min(alb, (${DAY_CAP.over.toFixed(4)} - ${AMB_CAP.toFixed(4)} * smoothstep(uLeave.z, uLeave2.y, docY)) / max(x, 1e-4));
  else if (docY >= uDay.y + ${LEDGE_LINE.toFixed(1)} && !(lv && docY > uLeave.z - 3.0)) alb = max(alb, min(1.0, ${DAY_CAP.under.toFixed(4)} / max(x, 1e-4)));
  // thin cloud passing the sun: over the Wall's rows the light on the stone breathes in slow patches drifting east
  // (it was the Wall's air, AIR_FS mode 1; none of it near the last ledge, where the rail's lines change ink)
  float calm = smoothstep(uDress.z, uDress.w, docY);
  if (lv) calm *= 1.0 - smoothstep(uLeave.x, uLeave2.x, docY);
  if (calm > 0.0) x *= 1.0 - 0.06 * calm * smoothstep(0.4, 0.68, fbm4(q * 0.0012 + vec2(-t * 0.03, t * 0.006)));
  // (a patina is a colour too: warmer and cooler in the same broad patches)
  // (leaving, it warms again: the low last light is the colour that came up off the paving)
  float cool = smoothstep(uDay.x, uDay.z, docY);
  if (lv) cool *= 1.0 - ${LEAVE_WARM.toFixed(2)} * smoothstep(uLeave2.x, uLeave2.y, docY);
  vec3 tint = mix(uTintUp, uTintWall, cool) * mix(vec3(1.025, 1.0, 0.95), vec3(0.985, 1.0, 1.035), patina);
  return tint * (x * alb);
}
// The light is drawn at half this canvas's resolution. A ledge's top and its foot are lines the light changes at (a
// ledge's own shadow begins at its foot): a pixel reads the light from the rows on its own side of the nearest of
// those lines, so they are as crisp as the stone. y: band px; rows: the light's rows down the band.
float lightRow(float y, float rows) {
  float th = uSize.y / rows;
  for (int i = 0; i < ${MAX_LEDGES}; i++) {
    if (i >= uNL) break;
    vec4 g = uLedge[i];
    float t = g.x - 0.5 * g.z;
    float f = g.x + 0.5 * g.z;
    if (y < t - 2.0 * th || y > f + 2.0 * th) continue;
    // (the first rows whose middles are at or under the ledge's top, and its foot: LIGHT's own test)
    float kt = ceil(t / th - 0.5);
    float kf = ceil(f / th - 0.5);
    if (y < t) y = min(y, (kt - 0.5) * th);
    else if (y < f) y = clamp(y, (kt + 0.5) * th, (kf - 0.5) * th);
    else y = max(y, (kf + 0.5) * th);
  }
  return y;
}

// ---- Elsewhere: the Sagrada Família's glass, as light on this wall ------------------------------------------------
// Its colours are sampled from Jack's IMG_1223 and IMG_1191 (_colour-data.ts): warm from a window's foot (red) to its
// head (yellow-green), the Passion side's, which the sun reached at his minutes; cool, the Nativity side's blues and
// greens, which it did not.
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
// The glass's light at q (document px; xw: the place across the window, 0..1). warm: the Passion side's, one lozenge
// to a lancet, slanting down from the right, red at the window's foot to yellow-green at its head, a soft mosaic of
// leaded pieces with the mullion and two transoms as soft dark bars (each 0..1 of the direct light). cool: the
// Nativity side's, soft washes from the left (no sun on that side at noon: the sky's light through it). env: how
// much of a lozenge is here, without its bars and pieces (the rail's inks are set from it: _candles-ground.ts
// glassEnv is this arithmetic). The geometry is the floor's of October 7, kept term for term: it is what he liked.
void glassAt(vec2 q, float xw, out vec3 warm, out vec3 cool, out float env) {
  vec2 g = q + uGlass.xy;
  float cw = smoothstep(0.4, 0.85, fbm4(vec2(g.x * 0.0014, g.y * 0.0008) + 2.0)) * (1.0 - smoothstep(0.0, 0.8, xw));
  cool = coolAt(fbm4(g * 0.0016 + 5.0)) * cw;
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
  env = (1.0 - smoothstep(wdt - soft, wdt + soft, abs(lf))) * smoothstep(-0.03, 0.04, u) * (1.0 - smoothstep(0.86, 0.95, u));
  env *= 1.0 - smoothstep(0.66, 0.95, u) * smoothstep(0.35, 1.05, abs(lf) / wdt);   // the lancet's rounded head
  // the tracery: a mullion down the middle and two transoms across, soft dark bars in the light
  float bars = (1.0 - 0.7 * (1.0 - smoothstep(2.0, 7.0, abs(lf)))) * (1.0 - 0.6 * (1.0 - smoothstep(0.006, 0.02, abs(u - 0.36)))) * (1.0 - 0.6 * (1.0 - smoothstep(0.006, 0.02, abs(u - 0.68))));
  float loz = env * bars * (0.6 + 0.4 * hash11(li * 9.1 + 4.0));                    // some windows brighter
  // the leaded pieces, each its colour, softened by the distance the light has come (a soft mosaic)
  vec2 cell = vec2((lf + 200.0) / 20.0, u * ln / 26.0);
  vec2 ci = floor(cell);
  vec2 cf = fract(cell);
  float lead = smoothstep(0.0, 0.22, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
  float hcol = hash12(ci + li * 7.0);
  vec3 pc = warmAt(clamp(u * 0.92 + (hcol - 0.5) * 0.3, 0.0, 1.0));
  if (hcol > 0.93) pc = coolAt(hash12(ci + 3.3));
  warm = pc * loz * mix(0.72, 1.0, lead);
}
// The wall under that light, and in the dark interior's own (linear, before the tone curve). The stone is the
// church's: each block's shade, stain and soot, its dark joints. The lozenges arrive from up and to the right
// (uGdir), so they are brighter on a face turned to them, rake its tooling, and are lost in the joints; the
// photographs and the ledges cut them off (vis); the washes and the interior's dim light come from everywhere. The
// glass's colours are kept as his frames have them: the light takes the stone's shade, not its hue. Toward the ending
// the glass goes, down the page (uElse2), and the dim light left is the far candles'. No lozenge lights the stone
// past GLASS_CAP of luminance, nor the dim light past AMB_CAP: the rail's inks count on it (_candles-ground.ts).
const vec3 LUMW = vec3(0.2126, 0.7152, 0.0722);
vec3 glassShade(vec2 q, vec2 p, vec4 info, vec3 n, float docY, float occ, float vis) {
  float k = 1.0 - smoothstep(uElse2.x, uElse2.y, docY);
  // (joined to the Old City's masonry: the glass comes in only where the daylight has gone, and the interior's own
  // dim light comes up under the join's ledge as the daylight goes)
  float kg = k * (uElse2.w > uElse2.z ? smoothstep(uElse2.z, uElse2.w, docY) : 1.0);
  float ain = uLeave.w > 0.5 ? smoothstep(uLeave.z, uLeave2.y, docY) : 1.0;
  float soot = smoothstep(0.25, 0.85, fbm4(q * vec2(0.0035, 0.0009) + 4.0));
  float shade = (0.62 + 0.75 * info.z) * mix(0.42, 1.2, smoothstep(0.3, 0.7, info.y)) * mix(1.0, 0.45, soot);
  if (info.w > 0.0) shade = mix(0.85, 1.1, info.y);
  float joint = mix(0.32, 1.0, info.x);
  // the interior's own light: the sky's through the glass over the rows, the far candles' by the ending
  float lamA = clamp(dot(n, vec3(0.0, -0.45, 0.893)) / 0.893, 0.0, 2.0);
  vec3 amb = mix(vec3(${AMB_CANDLE.map((v) => v.toFixed(4)).join(', ')}), vec3(${AMB_GLASS.map((v) => v.toFixed(4)).join(', ')}), k);
  vec3 a = uAlbedo * (shade * joint) * amb * (0.6 + 0.4 * lamA) * occ * ain;
  vec3 g = vec3(0.0);
  float env = 0.0;
  if (kg > 0.0) {
    vec3 warm, cool;
    glassAt(q, p.x / uSize.x, warm, cool, env);
    float lamG = clamp(dot(n, uGdir) / max(uGdir.z, 0.2), 0.0, 2.2);
    // (the light takes most of the stone's shade: a lozenge is one light across the blocks it falls on)
    float sG = mix(1.0, shade / 0.65, ${GLASS_SHADE.toFixed(2)}) * joint * occ * mix(0.7, 1.0, uGain) * kg;
    g = warm * (${GLASS_WARM.toFixed(3)} * uGlass.z * lamG * vis * sG);
    a += cool * (${GLASS_COOL.toFixed(3)} * uGlass.w * (0.6 + 0.4 * lamA) * sG);
  }
  float al = dot(a, LUMW);
  a *= ${AMB_CAP.toFixed(4)} * (1.0 - exp(-al / ${AMB_CAP.toFixed(4)})) / max(al, 1e-6);
  float gl = dot(g, LUMW);
  float cap = ${GLASS_CAP.toFixed(4)} * max(env, 1e-4);
  g *= cap * (1.0 - exp(-gl / cap)) / max(gl, 1e-6);
  return a + g;
}
void main() {
#ifdef GBAKE
  // (a row of the kept surface holds the band's row that many rows under the band's top row, round the texture)
  vec2 p = vec2(vUv.x * uSize.x, (mod(floor(gl_FragCoord.y) - uG.x, uG.y) + 0.5) * uSize.y / uG.y);
#else
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
#endif
  float docY = p.y + uBand.x;
  vec2 q = vec2(p.x, docY);
#ifdef GBAKE
  {
    vec4 info;
    vec4 tmp;
    float s = 1.0 / max(uPx, 0.5);
    float h0 = surface(q, info);
    float grow = gGrow;
    float boss = gBoss;
    vec2 course = gCourse;
    float hx = surface(q + vec2(s, 0.0), tmp);
    float hy = surface(q + vec2(0.0, s), tmp);
    vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.1 * info.x * (1.0 - info.w);
    o = vec4(-(hx - h0) / s + tilt.x, -(hy - h0) / s + tilt.y, smoothstep(0.25, 0.85, fbm4(q * vec2(0.0035, 0.0009) + 4.0)), grow);
    o1 = info;
    o2 = vec4(boss, course, 1.0);
    return;
  }
#else
  // the opening: black from a pixel and a half inside its line (the nave's canvas lies over it, and draws that line)
  float hole = uArch2.z > 0.5 ? smoothstep(-2.6, -1.4, sdArch(vec2(q.x - uArch.x, uArch.y - docY), uArch.z, uArch.w, uArch2.x)) : 1.0;
  // (Elsewhere's wall begins at its top and runs to the page's foot; Jerusalem's ends at its foot)
  // (joined, the wall is whole from Jerusalem's head to the page's foot, and a pixel is Elsewhere's from the join's ledge down)
  bool joined = uElse.z > 1.5;
  bool els = joined ? docY >= uElse.x : uElse.z > 0.5;
  float band = joined ? 1.0 : uElse.z > 0.5 ? smoothstep(uElse.x, uElse.y, docY) : 1.0 - smoothstep(uFade.x, uFade.y, docY);
  // (Jerusalem's head, where it is not the page's top: the wall begins there as Elsewhere's does)
  if ((joined || uElse.z < 0.5) && uPass.z > 1.5) band *= smoothstep(uPass.x, uPass.y, docY);
  float keep = hole * band;
  if (keep <= 0.0) { o = vec4(0.0, 0.0, 0.0, band); return; }
  vec2 luv = uElse.w > 0.0 ? vec2(vUv.x, 1.0 - lightRow(p.y, uElse.w) / uSize.y) : vUv;
  vec4 l0 = texture(uLight0, luv);
  vec4 l1 = texture(uLight1, luv);
  vec3 E = l0.rgb * 4.0;
  // the passage from the landing's colour into the church: the stone comes up out of the colour, lit by it (the dome's
  // light raking the stone), then the colour's light gives way to the candles'
  float s1 = 1.0;
  vec3 field = vec3(0.0);
  if (uPass.z > 0.5 && uPass.z < 1.5 && docY < uPass.y) {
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
#ifdef GREAD
  ivec2 gc = ivec2(int(gl_FragCoord.x), int(mod(uG.x + uG.y - 1.0 - floor(gl_FragCoord.y), uG.y)));
  vec4 g0 = texelFetch(uG0, gc, 0);
  vec4 g2 = texelFetch(uG2, gc, 0);
  info = texelFetch(uG1, gc, 0);
  gSoot = g0.z;
  float grow = g0.w;
  float boss = g2.x;
  vec2 course = g2.yz;
  vec3 n = normalize(vec3(g0.xy, 1.0));
#else
  vec4 tmp;
  float s = 1.0 / max(uPx, 0.5);
  float h0 = surface(q, info);
  float grow = gGrow;
  float boss = gBoss;
  vec2 course = gCourse;
#ifdef SKIP_NORMAL
  float hx = h0;
  float hy = h0;
#else
  float hx = surface(q + vec2(s, 0.0), tmp);
  float hy = surface(q + vec2(0.0, s), tmp);
#endif
  vec2 tilt = (vec2(fract(info.z * 17.31), fract(info.z * 41.7)) - 0.5) * 0.1 * info.x * (1.0 - info.w);
  vec3 n = normalize(vec3(-(hx - h0) / s + tilt.x, -(hy - h0) / s + tilt.y, 1.0));
#endif
  vec3 c = stoneShade(q, info, n, dir, E);

  // the smoke: a thread from each smoking flame, leaning with the draught, broken into curls as it climbs
  float t = uBand.y;
  vec2 sp = vec2(p.x, docY + t * 30.0);
  // (the curls' noise, twelve octaves in all, is made only for a pixel that a broken thread can reach: 80 px and more
  // over a smoking flame and within 120 px of its line; everywhere else it multiplied nothing (October 9, 2026;
  // ?gskip=lazy makes it on every pixel again, as it was))
  float curls = -1.0;
#ifdef SKIP_LAZY
  {
    vec2 warp = vec2(fbm4(sp * 0.008 + vec2(0.0, t * 0.04)), fbm4(sp * 0.008 + 5.2));
    float nn = fbm4(sp * vec2(0.03, 0.012) + 2.5 * warp);
    curls = smoothstep(0.6, 0.95, 1.0 - abs(2.0 * nn - 1.0));
  }
#endif
  vec3 smoke = vec3(0.0);
#ifndef SKIP_SMOKE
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
    if (hgt > 80.0 && curls < 0.0) {
      vec2 warp = vec2(fbm4(sp * 0.008 + vec2(0.0, t * 0.04)), fbm4(sp * 0.008 + 5.2));
      float nn = fbm4(sp * vec2(0.03, 0.012) + 2.5 * warp);
      float ridge = 1.0 - abs(2.0 * nn - 1.0);
      curls = smoothstep(0.6, 0.95, ridge);
    }
    float broken = hgt > 80.0 ? exp(-x * x * 0.08) * smoothstep(80.0, 220.0, hgt) * curls : 0.0;
    float lit = L.w / (1.0 + (hgt / 150.0) * (hgt / 150.0));
    smoke += uLc[i].rgb * uLc[i].a * lit * (laminar * 0.6 + broken * 0.3) * smoothstep(0.0, 14.0, hgt);
  }
  // (no thread climbs into the opening over the sill: under it, the smoke thins out before the sill's ledge)
  // (the ending's arch has wall over it with its own trays: there the rule holds from the arch's ring down)
#endif
  if (uArch2.z > 0.5 && abs(q.x - uArch.x) < uArch.z + 80.0 && docY < uArch.y + 200.0 && (uArch2.w < 0.5 || docY > uArch.y - uArch.w - uArch.z - uArch2.y)) smoke *= smoothstep(uArch.y + 30.0, uArch.y + 200.0, docY);
  c += uSmokeC * smoke * uSmoke;
  // (the candles' light drops while photographs fill the window; the daylight does not: it is the same at a place
  // on the page wherever the window is)
  c *= uGain;
  if (uDay.w > 0.5 && docY > uDay.x && (uLeave.w < 0.5 || docY < uLeave2.y)) c += dayShade(q, info, n, docY, l0.a, grow, boss, course, uBand.y);
  if (els) c += glassShade(q, p, info, n, docY, l0.a, l1.a);
  c = 1.0 - exp(-c * uExpo);
  c = c * c / (c + 0.005);
  c = toSrgb(c);
  c += (hash12(gl_FragCoord.xy + fract(uBand.y) * 91.0) - 0.5) / 255.0;
  c = max(c, 0.0) * keep;
  c = mix(field, c, s1);
  o = vec4(c * band, band);
#endif
}`;
