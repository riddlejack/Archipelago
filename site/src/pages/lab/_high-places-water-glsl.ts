// Shaders for the water ground (High places room, piece 2; _high-places-water.ts mounts them). WebGL2.
//
// Two passes a frame, both anchored to the page (every position below is in CSS px from the host's top left):
//
// RINGS  one quad per source, added into a half-float target: the surface's slope (x, y on the page).
//        A stone is a ring: its crests are those of a splash in deep water (the Cauchy-Poisson rings: at a
//        distance r, a time t after the splash, the wave has phase g t^2 / 4r), so the waves are longer towards
//        the outside and each crest runs out through the band at twice the band's own speed, as on a pond. The
//        band is kept to a few crests round r = v t (a pure splash spreads to dozens, which reads as texture,
//        not as rings), widens slowly and fades as 1/r; the centre is left calm.
//        A stretch of the pointer's path is every ring its points would have sent, taken together: their
//        common front (Huygens). For a pointer moving faster than the waves that front is two straight waves
//        leaving the path at the angle whose sine is the waves' speed over the pointer's, closed by an arc
//        round the path's first point and one round its last: the outline of a capsule with unequal ends,
//        whose distance function is exact. The wave is drawn along that outline, travelling with it.
//        Sources add, so waves cross and interfere. The water plane is seen from low over it: page y is
//        foreshortened by FORE, so a ring is an ellipse two and a half times as wide as it is high.
// WATER  the picture. The slope is the rings' plus the resting ripple (three trains of long-crested short waves
//        a regime, running with the modelled wind, in bands that drift downwind; April's and February's are
//        mixed by the season at that height). The surface is a mirror of a soft far shore: where it tips
//        towards the viewer it shows the light (the crest colour of the photographs at that height) as a thin
//        line, where it tips away the dark, and the shore's own soft columns shift with the slope. With no
//        slope at all it is the glass: the photographs' colours at their heights and the still reflection.
//        Colours come from a ramp texture (dark, ground, light across; page height down), one for the left
//        edge's colours and one for the right's, mixed across the page.
//
// Metal-safe: no reversed smoothstep edges, no isnan, loops with constant bounds.

/** page y over plane y: how far the water plane is foreshortened (a ring's height over its width) */
export const FORE = 0.4;
/** columns in one colour ramp (two ramps side by side in the field texture) */
export const RAMP = 64;

export const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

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

// The wave at a distance r from the point that sent it, an age after it: the splash's own crests (phase
// g t^2 / 4r, with g set so the wave at the front r = v t is 4.44 a long), inside a band round the front,
// the centre left calm, falling with the front's radius and with age.
float wave(float r, float age) {
  float v = vP.y;
  float rp = v * age;
  float z = (r - rp) / (vS.x + vS.y * rp);
  float g = v * v / (0.1764 * vP.x);
  return exp(-0.5 * z * z) * smoothstep(0.22, 0.55, r / max(rp, 1.0)) * vP.w / sqrt(rp * rp + vP.w * vP.w)
    * (1.0 - smoothstep(0.6 * vP.z, vP.z, age)) * smoothstep(0.0, 0.14, age) * sin(g * age * age * 0.25 / max(r, 1.0));
}

void main() {
  float flags = vT.z;
  float ageA = max(vT.x, 0.0);
  float ageB = max(vT.y, 0.0);
  vec2 s = vec2(0.0);
  if (flags > 3.5) {
    // a ring: a stone, or where the pointer met the water
    float r = max(length(vPl), 0.75);
    s = vPl / r * wave(r, ageA);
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
    float e = 8.0;
    float inA = smoothstep(-e, e, dot(vPl, vM.xy));
    float inB = 1.0 - smoothstep(-e, e, dot(vPl - ax * h, vM.zw));
    float t = clamp(dot(vec2(px, py), vec2(-b, a)) / (a * h), 0.0, 1.0);
    float age = mix(ageA, ageB, t);
    float rho = px * a + py * b - rA;
    s = (ac * (a * sg) + ax * b) * (inA * inB * wave(vP.y * age + rho, age));
    // the arc round the path's first point, and the one round its last
    if (mod(flags, 2.0) > 0.5) {
      float r = max(length(vPl), 0.75);
      s += vPl / r * ((1.0 - inA) * wave(r, ageA));
    }
    if (mod(flags, 4.0) > 1.5) {
      vec2 q = vPl - ax * h;
      float r = max(length(q), 0.75);
      s += q / r * ((1.0 - inB) * wave(r, ageB));
    }
  }
  // a wave is never the same weight all the way along
  vec2 q = vA + vPl;
  s *= vT.w * (0.84 + 0.16 * sin(q.x * 0.017 + 2.1 * sin(q.y * 0.011 + 1.3)));
  o = vec4(s.x, s.y / FORE, 0.0, 0.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uField;    // two colour ramps side by side, linear RGB; page height down
uniform sampler2D uParams;   // r: season (0 April, 1 February); g: how much of the water is there (the range's ends)
uniform sampler2D uRings;    // the rings' summed slope
uniform sampler2D uNoise;    // 256 x 256, four channels of white noise, repeating
uniform vec2 uRes;           // canvas px
uniform vec2 uScale;         // canvas px per CSS px
uniform float uWinTop;       // the window's top, host px
uniform vec2 uFieldGrid;     // the field's rows: CSS px between them, how many
uniform float uWidth;        // the host's width, CSS px
uniform float uTime;         // the ripple's own clock, s
uniform float uRest;         // the resting ripple, 1 whole .. 0 glass
uniform float uRings01;      // 1 while any ring is alive
uniform vec4 uWindA;         // April: xy the way the ripple travels on the page, z base wavenumber, w slope
uniform vec4 uWindB;         // February
uniform vec2 uGust;          // how patchy each regime's ripple is (0 even .. 1 in patches)
uniform float uFeather;      // CSS px over which the window's top and bottom edges fade
out vec4 o;

const float RAMP = ${RAMP.toFixed(1)};
const float KM[3] = float[3](1.0, 1.37, 0.71);
const float TILT[3] = float[3](0.0, 0.035, -0.028);
const float AM[3] = float[3](1.0, 0.7, 0.85);

vec4 n4(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0);
}

// The resting ripple's slope on the page: three trains of short waves running with the wind, long-crested
// (their crests lie across the wind and wander), each coming and going in bands that lie across the wind and
// drift down it, so calm slicks stand between ruffled water as they do in the dawn frames. It is drawn as the
// photographs see the lake, from low over it (REST_FORE in _high-places-water.ts), so the crests lie close to
// level whatever the wind's direction; wind.xy is the way the waves travel on the page.
vec2 rest(vec2 p, vec4 wind, float gust, float t, vec2 off) {
  vec2 n = wind.xy;
  vec2 ac = vec2(-n.y, n.x);
  float along = dot(p, n);
  float across = dot(p, ac);
  vec4 band = n4(vec2(across * 0.00075, (along - t * 7.0) * 0.0068) + off);
  vec4 fine = n4(vec2(across * 0.0052, (along - t * 4.0) * 0.021) + off * 1.7);
  vec4 wob = n4(vec2(across * 0.0023, along * 0.0036) + off.yx + 17.0);
  vec4 wob2 = n4(vec2(across * 0.011, along * 0.009) + off.yx * 2.3 + 31.0);
  float lo = mix(0.36, 0.5, gust);
  vec2 s = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    float k = wind.z * KM[i];
    float ph = (along + across * TILT[i]) * k - sqrt(45.0 * k) * t + (wob[i] - 0.5) * 15.0 + (wob2[i] - 0.5) * 3.2 + float(i) * 2.1;
    float a = AM[i] * smoothstep(lo, lo + 0.22, band[i]) * (0.5 + fine[i]);
    s += (n + ac * TILT[i]) * (a * cos(ph));
  }
  s *= wind.w;
  // the wind alone never tips the water as far as a ring does
  return s / (1.0 + 0.5 * length(s));
}

vec3 srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec2 p = vec2(px.x, px.y + uWinTop);
  float v = (p.y / uFieldGrid.x + 0.5) / uFieldGrid.y;
  vec4 prm = texture(uParams, vec2(0.5, v));
  float season = clamp(prm.r, 0.0, 1.0);

  // the slope, in page px
  vec2 s = vec2(0.0);
  if (uRest > 0.002) {
    vec2 sa = season < 0.998 ? rest(p, uWindA, uGust.x, uTime, vec2(3.1, 7.7)) : vec2(0.0);
    vec2 sb = season > 0.002 ? rest(p, uWindB, uGust.y, uTime * 0.72, vec2(41.3, 19.9)) : vec2(0.0);
    s = mix(sa, sb, season) * uRest;
  }
  if (uRings01 > 0.5) {
    // where a ring passes, its own swell carries the small ripple with it: the ripple shows less there
    vec2 ring = texture(uRings, gl_FragCoord.xy / uRes).xy;
    s = s / (1.0 + 1.3 * length(ring)) + ring;
  }
  s *= prm.g;

  // the mirror: light where the surface tips towards the viewer (down the page), dark where it tips away;
  // the light stands to one side, so a ring's two ends, and a wake that runs up the page, are lit and shaded too
  float tip = -s.y - 1.1 * s.x;
  float aa = fwidth(tip) * 0.7;
  float hi = max(tip, 0.0);
  float lo = max(-tip, 0.0);
  // the light comes on as a thin line where the slope is steep (the resting ripple reaches the first step
  // only; a ring reaches the second), the dark is wider and softer
  float light = 0.06 * min(hi, 1.0) + 0.38 * smoothstep(0.56 - aa, 0.66 + aa, hi) + 0.56 * smoothstep(1.0 - aa, 1.25 + aa, hi);
  float dark = 0.1 * min(lo, 1.0) + 0.42 * smoothstep(0.5 - aa, 0.68 + aa, lo) + 0.48 * smoothstep(1.0 - aa, 1.3 + aa, lo);

  // the far shore's still reflection: tall soft columns, shifted by the slope
  vec2 e = p + vec2(s.x * 46.0, s.y * 30.0);
  float n1 = n4(e * vec2(1.0 / 760.0, 1.0 / 2300.0) + 5.3).r;
  float n2 = n4(e * vec2(1.0 / 190.0, 1.0 / 1500.0) + 9.1).g;
  float n3 = n4(e * vec2(1.0 / 64.0, 1.0 / 820.0) + 2.7).b;
  float env = (n1 - 0.5) * 0.5 + (smoothstep(0.32, 0.68, n2) - 0.5) * 0.24 + (n3 - 0.5) * 0.1;

  float coord = clamp(env * (1.0 - 0.55 * light) + light - dark, -1.0, 1.0) * 0.5 + 0.5;
  float cu = (0.5 + coord * (RAMP - 1.0)) / (2.0 * RAMP);
  vec3 cl = texture(uField, vec2(cu, v)).rgb;
  vec3 cr = texture(uField, vec2(cu + 0.5, v)).rgb;
  float xw = p.x / uWidth;
  xw = clamp(xw + (n1 - 0.5) * 0.3, 0.0, 1.0);
  vec3 c = mix(cl, cr, xw * xw * (3.0 - 2.0 * xw));

  c = srgb(c) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  float a = smoothstep(0.0, uFeather, px.y) * smoothstep(0.0, uFeather, uRes.y / uScale.y - px.y) * prm.g;
  o = vec4(c * a, a);
}`;
