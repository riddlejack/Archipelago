// Shaders for the water ground (High places room, piece 2; _high-places-water.ts mounts them). WebGL2.
//
// Two passes a frame, both anchored to the page (every position below is in CSS px from the host's top left):
//
// RINGS  one quad per source, added into a half-float target at one texel a CSS px: the surface's slope (x, y on
//        the page) and, beside it, what that slope shows the eye (see "faces" below).
//        A stone is a ring: its crests are those of a splash in deep water (the Cauchy-Poisson rings: at a
//        distance r, a time t after the splash, the wave has phase g t^2 / 4r), so the waves are longer towards
//        the outside and each crest runs out through the band at twice the band's own speed, as on a pond. The
//        band is kept to a few crests round r = v t (a pure splash spreads to dozens, which reads as texture,
//        not as rings), widens slowly and fades as 1/r; the centre is left calm.
//        A stretch of the pointer's path is every ring its points would have sent, taken together: their
//        common front (Huygens). For a pointer moving faster than the waves that front is two straight waves
//        leaving the path at the angle whose sine is the waves' speed over the pointer's, closed by an arc
//        round the path's first point and one round its last: the outline of a capsule with unequal ends,
//        whose distance function is exact. The wave is drawn along that outline, travelling with it; it comes
//        in over most of a second of its own age, so the youngest end of a wake grows out of the water instead
//        of starting as a wedge at the pointer.
//        Sources add, so waves cross and interfere. The water plane is seen from low over it: page y is
//        foreshortened by FORE, so a ring is an ellipse two and a half times as wide as it is high.
//        Faces. The lake is seen from low over it, looking up the page: a face of a wave that tips towards the
//        eye gives back the sky, one that tips away gives back the far shore. So the outer face of a ring is
//        bright on its near side and dark on its far side, and the inner face the other way: the same on the
//        left as on the right. At a ring's two ends, where the faces tip sideways, the outer face is kept
//        bright and the inner dark (END of the weight), so the ring is whole all the way round.
// WATER  the picture, drawn only over the ground that shows (the rectangles between and beside the photographs),
//        at the screen's own pixels. The still lake is a mirror: uGround is what it gives back at every place on
//        the page (the photographs' own colours run down the water under them, the sky's silver or February's
//        black beyond: built in _high-places-water.ts). The slope is the rings' plus the resting ripple (five
//        trains of short waves a regime, running with the modelled wind, crossing at a few degrees so their
//        crests are short and braid, in patches that drift downwind with calm slicks between; April's and
//        February's are mixed by the season at that height). A tipped face shifts what it gives back, so the
//        mirror's columns break up along the waves; where it tips far enough it gives back the shore (a dark
//        line) or the sky (a bright one), and the steepest crests of a ruffled patch throw a glint. The lines are
//        cut from the slope at the canvas's own pixels, with an edge one pixel soft. With no slope at all it is
//        the glass.
//        Every pixel is held inside the range its height allows (uRows: nothing darker than `lo`, nothing
//        brighter than `hi`), which is what lets the type keep its contrast by its ink alone.
//
// Metal-safe: no reversed smoothstep edges, no isnan, loops with constant bounds.

/** page y over plane y: how far the water plane is foreshortened (a ring's height over its width) */
export const FORE = 0.4;
/** texels across the rows texture: light, dark, bounds, spare */
export const ROW_TEXELS = 4;

export const VERT = `#version 300 es
precision highp float;
in vec2 p;              // a corner of a rectangle of open ground, host px
uniform vec2 uView;     // the canvas window, CSS px
uniform float uWinTop;  // its top, host px
out vec2 vP;
void main() {
  vP = p;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - (p.y - uWinTop) / uView.y * 2.0, 0.0, 1.0);
}`;

export const RING_VERT = `#version 300 es
precision highp float;
in vec2 aCorner;   // -1..1
in vec4 aAB;       // the stretch: its older end A (xy) and its newer end B (zw), host px; a ring has B = A
in vec4 aM;        // where the stretch hands over to its neighbours: the path's direction on the plane at A (xy), at B (zw)
in vec4 aT;        // seconds since the pointer was at A, and at B; flags (4 a ring, 2 the arc round B, 1 the arc round A); slope
in vec4 aP;        // wave size a (px on the plane), the front's speed v (px/s on the plane), life s, the radius the slope is quoted at
in vec2 aS;        // the band's width: px, and per px of radius
uniform vec2 uView;     // the canvas window, CSS px
uniform float uWinTop;  // its top, host px
out vec2 vPl;           // this fragment on the plane, from A
flat out vec2 vA;       // A on the plane
flat out vec3 vSeg;     // the stretch on the plane: its unit direction, its length
flat out vec4 vM;
flat out vec4 vT;
flat out vec4 vP;
flat out vec2 vS;
const float FORE = ${FORE.toFixed(3)};
void main() {
  vec2 a = vec2(aAB.x, aAB.y / FORE);
  vec2 b = vec2(aAB.z, aAB.w / FORE);
  float len = length(b - a);
  vec2 ax = len > 0.5 ? (b - a) / len : vec2(1.0, 0.0);
  vec2 ac = vec2(ax.y, -ax.x);
  float rA = aP.y * max(aT.x, 0.0);
  float rout = rA + 3.0 * (aS.x + aS.y * rA) + 4.0;
  // a box round the capsule, in the stretch's own frame
  vec2 local = vec2(aCorner.x * rout, mix(-rout, len + rout, aCorner.y * 0.5 + 0.5));
  vec2 pl = ac * local.x + ax * local.y;
  vPl = pl;
  vA = a;
  vec2 pos = vec2(a.x + pl.x, (a.y + pl.y) * FORE);
  gl_Position = vec4(pos.x / uView.x * 2.0 - 1.0, 1.0 - (pos.y - uWinTop) / uView.y * 2.0, 0.0, 1.0);
  vSeg = vec3(ax, len);
  vM = aM;
  vT = aT;
  vP = aP;
  vS = aS;
}`;

export const RING_FRAG = `#version 300 es
precision highp float;
in vec2 vPl;
flat in vec2 vA;
flat in vec3 vSeg;
flat in vec4 vM;
flat in vec4 vT;
flat in vec4 vP;
flat in vec2 vS;
out vec4 o;
const float FORE = ${FORE.toFixed(3)};
/** how much of a face's weight a sideways tip keeps (a ring's two ends) */
const float END = 1.15;

// The wave at a distance r from the point that sent it, an age after it: the splash's own crests (phase
// g t^2 / 4r, with g set so the wave at the front r = v t is 4.44 a long), inside a band round the front,
// the centre left calm, falling with the front's radius and with age. It comes in over 'rise' seconds.
// x: the wave; y: its weight alone, without its crests.
vec2 wave(float r, float age, float rise) {
  float v = vP.y;
  float rp = v * age;
  float z = (r - rp) / (vS.x + vS.y * rp);
  float g = v * v / (0.1764 * vP.x);
  float e = exp(-0.5 * z * z) * smoothstep(0.22, 0.55, r / max(rp, 1.0)) * vP.w / sqrt(rp * rp + vP.w * vP.w)
    * (1.0 - smoothstep(0.6 * vP.z, vP.z, age)) * smoothstep(0.0, rise, age);
  return vec2(e * sin(g * age * age * 0.25 / max(r, 1.0)), e);
}

// A wave whose face looks along n (unit, on the plane): its slope on the page (xy), what it shows (z: towards the
// sky above zero, towards the shore below) and how much there is to show (w).
vec4 face(vec2 n, vec2 w) {
  float f = n.y / FORE + END * abs(n.x);
  return vec4(n.x * w.x, n.y * w.x / FORE, -w.x * f, w.y * abs(f));
}

void main() {
  float flags = vT.z;
  float ageA = max(vT.x, 0.0);
  float ageB = max(vT.y, 0.0);
  vec4 s = vec4(0.0);
  if (flags > 3.5) {
    // a ring: a stone, or where the pointer met the water
    float r = max(length(vPl), 0.75);
    s = face(vPl / r, wave(r, ageA, 0.14));
  } else {
    vec2 ax = vSeg.xy;
    vec2 ac = vec2(ax.y, -ax.x);
    float h = max(vSeg.z, 0.5);
    float px = dot(vPl, ac);
    float py = dot(vPl, ax);
    float sg = px < 0.0 ? -1.0 : 1.0;
    px = abs(px);
    float rA = vP.y * ageA;
    float rB = vP.y * ageB;
    // the front of all the rings of this stretch: two straight waves, tangent to the ring round A and the one round B
    float b = clamp((rA - rB) / h, 0.0, 0.92);
    float a = sqrt(1.0 - b * b);
    // (stretches hand over to one another across 18 px either side of the line between them, so a curved path's
    // front is a curve, not a run of straight pieces)
    float e = 18.0;
    float inA = smoothstep(-e, e, dot(vPl, vM.xy));
    float inB = 1.0 - smoothstep(-e, e, dot(vPl - ax * h, vM.zw));
    float t = clamp(dot(vec2(px, py), vec2(-b, a)) / (a * h), 0.0, 1.0);
    float age = mix(ageA, ageB, t);
    float rho = px * a + py * b - rA;
    // (a wake comes in over most of a second of its own age: its youngest end eases out of the water)
    s = face(ac * (a * sg) + ax * b, inA * inB * wave(vP.y * age + rho, age, 0.8));
    // the arc round the path's first point, and the one round its last
    if (mod(flags, 2.0) > 0.5) {
      float r = max(length(vPl), 0.75);
      s += face(vPl / r, (1.0 - inA) * wave(r, ageA, 0.8));
    }
    if (mod(flags, 4.0) > 1.5) {
      vec2 q = vPl - ax * h;
      float r = max(length(q), 0.75);
      s += face(q / r, (1.0 - inB) * wave(r, ageB, 0.8));
    }
  }
  // a wave is never the same weight all the way along
  vec2 q = vA + vPl;
  o = s * (vT.w * (0.84 + 0.16 * sin(q.x * 0.017 + 2.1 * sin(q.y * 0.011 + 1.3))));
}`;

export const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uGround;   // the still mirror: what the glass gives back at every place on the page, linear RGB
uniform sampler2D uRows;     // by page height: light.rgb + season | dark.rgb + how much water is there | lo, hi, glints
uniform sampler2D uRings;    // the rings' summed slope (xy), what it shows (z) and how much there is to show (w)
uniform sampler2D uNoise;    // 256 x 256, four channels of white noise, repeating
uniform vec2 uView;          // the canvas window, CSS px
uniform float uWinTop;       // its top, host px
uniform vec2 uField;         // the page the ground and rows textures cover, CSS px
uniform vec2 uCell;          // CSS px between their texels
uniform float uTime;         // the ripple's own clock, s
uniform float uRest;         // the resting ripple, 1 whole .. 0 glass
uniform float uRings01;      // 1 while any ring is alive
uniform vec4 uWindA;         // April: xy the way the ripple travels on the page, z base wavenumber, w slope
uniform vec4 uWindB;         // February
uniform vec4 uLookA;         // April: x how much of the water lies calm (the patches' threshold), y the crests' speed, z the patches' drift, w the braid
uniform vec4 uLookB;         // February
uniform float uFeather;      // CSS px over which the window's top and bottom edges fade
in vec2 vP;
out vec4 o;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float KM[5] = float[5](1.0, 1.07, 0.9, 0.58, 1.19);
const float TILT[5] = float[5](0.04, -0.05, -0.008, 0.018, 0.075);
const float AM[5] = float[5](1.0, 0.85, 0.8, 1.0, 0.55);

vec4 n4(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0);
}

// The resting ripple: the slope on the page (xy), a sideways shove (z) for what the mirror gives back, and how
// ruffled the water is here (w).
// Five trains of short waves running with the wind, their crests a few degrees apart and of slightly different
// lengths, so no two crests meet the same way twice: short crests that braid, lens by lens, as in the dawn frames,
// with no weave to them. One train is longer. Each crest bends, swells and thins along its length; the trains
// come and go in patches that lie across the wind and drift down it, so calm slicks stand between ruffled water.
// It is drawn as the photographs see the lake, from low over it (REST_FORE in _high-places-water.ts), so the
// crests lie close to level whatever the wind's direction.
vec4 rest(vec2 p, vec4 wind, vec4 look, float t, vec2 off, out float sunny) {
  vec2 n = wind.xy;
  vec2 ac = vec2(-n.y, n.x);
  float along = dot(p, n);
  float across = dot(p, ac);
  // patches (half a screen across, a hand high), slow bends, and the swell: each train comes up and dies away
  // every few crests' lengths, by itself, so the braid never repeats; each lies a little askew of the crests
  vec4 band = n4(vec2(across * 0.0011 + along * 0.0006, (along - t * look.z) * 0.0085) + off);
  vec4 wob = n4(vec2(across * 0.0033 + along * 0.002, along * 0.0085 - across * 0.001) + off.yx + 17.0);
  vec4 brk = n4(vec2(across * 0.022 + along * 0.012, (along - t * look.z * 0.6) * 0.1 - across * 0.006) + off * 1.7 + (wob.ba - 0.5) * 0.5);
  float braid = smoothstep(look.x, look.x + 0.3, band.r);
  float longer = smoothstep(look.x, look.x + 0.3, band.g);
  // (some patches catch the sky: their crests show bright more than their backs show dark)
  sunny = smoothstep(0.52, 0.72, band.b);
  float bend[5] = float[5](wob.r, wob.g, wob.b, wob.a, 0.5 * (wob.r + wob.b));
  float swell[5] = float[5](brk.a, brk.b, brk.g, brk.r, 0.5 * (brk.g + brk.a));
  vec4 s = vec4(0.0);
  for (int i = 0; i < 5; i++) {
    float k = wind.z * KM[i];
    float ph = (along + across * TILT[i]) * k - look.y * sqrt(k) * t + (bend[i] - 0.5) * 5.0 + (swell[4 - i] - 0.5) * 1.0 + float(i) * 2.1;
    // (never quite still while the wind blows: a faint ripple everywhere, the patches over it)
    // (look.w: how much the crossing trains count; in February's light wind one train leads, so its lines run long)
    float a = AM[i] * (i == 0 || i == 3 ? 1.0 : look.w) * (0.16 + (i == 3 ? longer : braid)) * (0.15 + 1.7 * smoothstep(0.3, 0.8, swell[i]));
    s.xy += (n + ac * TILT[i]) * (a * cos(ph));
    s.z += a * sin(ph + 1.3) * (bend[4 - i] - 0.5) * 2.0;
    s.w += a;
  }
  return s * wind.w;
}

vec3 srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 p = vP;
  float v = (p.y + 0.5 * uCell.y) / uField.y;
  vec4 rL = texture(uRows, vec2(0.125, v));
  vec4 rD = texture(uRows, vec2(0.375, v));
  vec4 rB = texture(uRows, vec2(0.625, v));
  float season = clamp(rL.a, 0.0, 1.0);
  float present = rD.a;

  // the resting ripple
  vec4 s = vec4(0.0);
  float sunny = 0.0;
  if (uRest > 0.002) {
    vec4 sa = vec4(0.0);
    vec4 sb = vec4(0.0);
    float ua = 0.0;
    float ub = 0.0;
    if (season < 0.998) sa = rest(p, uWindA, uLookA, uTime, vec2(3.1, 7.7), ua);
    if (season > 0.002) sb = rest(p, uWindB, uLookB, uTime, vec2(41.3, 19.9), ub);
    s = mix(sa, sb, season) * (uRest * present);
    sunny = mix(ua, ub, season);
  }
  // the rings; where one passes, its own swell carries the small ripple with it: the ripple shows less there
  vec4 ring = vec4(0.0);
  if (uRings01 > 0.5) {
    ring = texture(uRings, vec2(p.x / uView.x, 1.0 - (p.y - uWinTop) / uView.y)) * present;
    s /= 1.0 + 1.3 * length(ring.xy);
  }

  // What a tipped face gives back in place of the mirror: the far shore where it tips away (a dark line), the sky
  // where it tips towards the eye (a bright one). The ripple's lines are fine, as wide as their wave whatever its
  // weight, and fade where the water calms instead of stopping; a ring's are whole faces, hard at their edges,
  // thinning as the ring weakens.
  float tip = -s.y / max(s.w, 1e-3);
  float aa = fwidth(tip) * 0.75 + 1e-4;
  float ruffled = smoothstep(0.15, 2.3, s.w);
  float darkR = (0.86 - 0.4 * sunny) * ruffled * smoothstep(0.13 - aa, 0.13 + aa, -tip);
  // (on February's black water the sky's lines are all there is to see: finer there)
  float thin = 0.2 + 0.2 * season;
  float lightR = (0.22 + 0.5 * max(sunny, season)) * ruffled * smoothstep(thin - aa, thin + aa, tip);
  // (a ring's faces: each as wide as a share of its own wave, so the lines are fine where the waves are short;
  // as strong as the wave is there, so they fade with distance and at the ring's two ends)
  float face = ring.z / max(ring.w, 1e-3);
  float at = fwidth(face) * 0.7 + 1e-4;
  float strong = smoothstep(0.08, 1.6, ring.w);
  float lightT = strong * smoothstep(0.84 - at, 0.84 + at, face);
  float darkT = strong * smoothstep(0.42 - at, 0.42 + at, -face);
  float dark = min(1.0, max(darkR, 0.96 * darkT));
  float light = min(1.0, max(lightR, 0.92 * lightT));
  // glints: the steepest crests of a ruffled patch, here and there, a few px long
  float glint = 0.0;
  if (tip > 0.36 && s.w > 1.2) {
    float m = n4(vec2(p.x * 0.085, p.y * 0.31) + uTime * vec2(0.21, 0.0)).a;
    glint = rB.z * smoothstep(0.36, 0.5, tip) * smoothstep(1.2, 2.2, s.w) * smoothstep(0.74 - 0.1 * sunny, 0.8 - 0.1 * sunny, m);
  }

  // the mirror, as the tipped surface gives it back: shoved sideways along the waves, and up and down the page
  vec2 shove = vec2((s.x + ring.x) * 14.0 + s.z * 34.0 + ring.z * 16.0, s.y * 5.0 + ring.y * 9.0);
  vec3 c = texture(uGround, (p + shove + 0.5 * uCell) / uField).rgb;
  c = mix(c, rD.rgb, dark * (1.0 - light));
  c = mix(c, rL.rgb, max(light, glint));

  // nothing darker than lo, nothing brighter than hi, at this height
  float Y = dot(c, LUMA);
  c += max(rB.x - Y, 0.0) * (rL.rgb / max(dot(rL.rgb, LUMA), 0.02));
  c *= min(1.0, rB.y / max(dot(c, LUMA), 1e-4));

  c = srgb(c) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  float py = p.y - uWinTop;
  float a = smoothstep(0.0, uFeather, py) * smoothstep(0.0, uFeather, uView.y - py) * present;
  o = vec4(c * a, a);
}`;
