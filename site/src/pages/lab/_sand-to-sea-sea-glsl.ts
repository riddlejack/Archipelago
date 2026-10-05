// The living sea's shader (see _sand-to-sea-sea.ts). One pass, every pixel from (where, when): no simulation, no
// history, so the picture is whole on every arrival and the same from above and from below.
//
// The page looks straight down on the water with west at the top and north to the right. p is in CSS px: x from the
// window's left, y down the sea from its top. What changes down the page (the water's colours, the sky in its faces,
// the sun's colour and height, how much night there is, where the beam turns) is read from a small table (uLut, one
// row per stretch of page, linear RGB, half floats) written by the module from its regimes; the ending's row is
// replaced by the module's own clock (uEnd).

export const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

/** rows of the state table (what each holds: see stateAt() in the module) */
export const LUT_COLS = 7;
export const MAX_RECTS = 16;
export const MAX_CALM = 8;
export const PTR_N = 8;

export const FS = `#version 300 es
precision highp float;
precision highp int;
out vec4 outColor;
uniform sampler2D uNoise;   // 512 px of smooth noise, four channels
uniform sampler2D uLut;     // the state down the page
uniform vec2 uRes;
uniform float uScale;       // canvas px per CSS px
uniform float uPan;         // the canvas's top, CSS px down the sea
uniform float uLen;         // the sea's length, CSS px
uniform float uVH;          // a screen, CSS px
uniform float uRail;        // the rail's right edge, CSS px (0: none)
uniform float uW;           // the window's width, CSS px
uniform float uT;           // the clock, s
uniform vec3 uTop;          // the flat colour at the top seam (sRGB)
uniform vec3 uFoot;         // the flat colour the sea's foot settles to (sRGB): the water's mean there, now
uniform vec4 uEnd[${LUT_COLS}];   // the ending's state now
uniform vec2 uWind;         // where the wind blows to (unit, page)
uniform float uWindK;       // its strength, 0..1 (the record's speed)
uniform float uGust;        // whitecaps, 0..1 (the record's gusts)
uniform vec2 uRoad;         // a point on the glitter road's axis: CSS px from the window's left, sea px down
uniform vec2 uLamp;         // the light, page px
uniform float uBeam;        // the beam's turn, radians
uniform vec4 uCalm[${MAX_CALM}];  // boxes of words on the water (the water is deeper and calmer under them): left, right (window px), top, foot (sea px)
uniform int uCalmN;
uniform float uFade;        // 1: the top seam is a fade to nothing over whatever lies under the canvas (the room's ground)
uniform vec3 uMoon;         // the Moon over the night water: toward it on the page (unit), and its light (0: not up)
uniform vec4 uRect[${MAX_RECTS}];  // photographs on screen: left, top, right, foot (sea px); nothing is drawn under them
uniform int uRectN;
uniform vec3 uPtr[${PTR_N}];      // the pointer's rings: x, y (sea px), age (s)
uniform int uPtrN;
uniform float uDebug;

const float TAU = 6.28318530718;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
vec3 toSRGB(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
float lumL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 nz(vec2 p, float f) { return texture(uNoise, p * (5.0 / 512.0) / f); }
vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

// one train of waves: crests sharper than troughs (h in -0.3..1), its slope added to sl
float train(vec2 p, vec2 d, float lam, float speed, float bend, float amp, float k, inout vec2 sl) {
  float th = TAU * (dot(p, d) - uT * speed) / lam + bend;
  float e = exp(k * (cos(th) - 1.0));
  sl += d * (-k * sin(th) * e) * (TAU / lam) * amp;
  return e;
}

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale + vec2(0.0, uPan);
  // under a photograph: nothing (it covers this)
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectN) break;
    vec4 r = uRect[i];
    if (p.x > r.x && p.x < r.z && p.y > r.y && p.y < r.w) { outColor = vec4(0.0); return; }
  }
  if (p.y <= 0.0 || uDebug == 1.0) { outColor = vec4(uTop, 1.0) * (1.0 - uFade); return; }

  // ---- the state here
  float v = (clamp(p.y / uLen, 0.0, 1.0) * 255.0 + 0.5) / 256.0;
  vec4 S[${LUT_COLS}];
  float endK = texture(uLut, vec2(4.5 / ${LUT_COLS}.0, v)).y;
  for (int i = 0; i < ${LUT_COLS}; i++) S[i] = mix(texture(uLut, vec2((float(i) + 0.5) / ${LUT_COLS}.0, v)), uEnd[i], endK);
  vec3 DEEP = S[0].rgb, LIGHT = S[1].rgb, SKY = S[2].rgb, SUN = S[3].rgb, TINT = S[5].rgb;
  float night = S[0].a, beamK = S[1].a, glitK = S[2].a, roadW = S[3].a, foamK = S[4].z, tintK = S[5].a, low = S[4].x;
  // toward the sun on the page (west up, north right)
  vec2 sun = vec2(cos(S[4].w), sin(S[4].w));
  // the wind here: the replayed record where S[6].y says so, else the stretch's own strength
  float windK = mix(S[6].x, uWindK, S[6].y), gustK = mix(S[6].z, uGust, S[6].y), refl = S[6].w;

  // behind the rail's words the water is deeper and calmer (one field, shelving away to the left; a drawn, wandering edge)
  float railK = uRail > 0.0 ? 1.0 - ss(uRail - 60.0, uRail + 260.0 + 90.0 * (nz(vec2(0.0, p.y), 300.0).x - 0.5) * 2.0, p.x) : 0.0;

  // the same deep water reaches out under the ending's words (a rounded bay of it, no box)
  float calm = 1.0;
  if (uCalmN > 0) {
    float dd = 1e6;
    for (int i = 0; i < ${MAX_CALM}; i++) {
      if (i >= uCalmN) break;
      vec4 cb = uCalm[i];
      vec2 cd = max(vec2(cb.x - p.x, cb.z - p.y), vec2(p.x - cb.y, p.y - cb.w));
      dd = min(dd, length(max(cd, 0.0)) + min(max(cd.x, cd.y), 0.0));
    }
    // whole under the words and a little round them, shelving away over a drawn, wandering edge
    calm = ss(14.0, 250.0 + 110.0 * (nz(p, 400.0).y - 0.5), dd);
    railK = max(railK, 1.0 - calm);
  }

  // ---- the surface
  vec2 D = uWind, Dp = vec2(-D.y, D.x);
  vec4 nLow = nz(p - D * uT * 6.0, 1100.0);                 // long bends, and the groups
  vec4 nMid = nz(p - D * uT * 14.0 + vec2(91.0, 37.0), 210.0);
  vec4 gust = nz(p - D * uT * 42.0 + vec2(13.0, 250.0), 520.0);   // cat's paws running down the wind
  float paws = ss(0.36, 0.64, gust.x * 0.65 + nMid.z * 0.35);
  float wk = 0.45 + 0.55 * windK;
  vec2 sl = vec2(0.0);
  // swell: two long trains a few degrees apart, in groups
  float grpA = ss(0.3, 0.7, nLow.z), grpB = ss(0.3, 0.7, nLow.w);
  float hA = train(p, rot(D, 0.10), 230.0, 30.0, TAU * 2.4 * (nLow.x - 0.5) + TAU * 0.5 * (nMid.x - 0.5), (0.35 + 0.65 * grpA) * 13.0 * wk, 1.5, sl);
  float hB = train(p, rot(D, -0.21), 141.0, 23.0, TAU * 2.0 * (nLow.y - 0.5) + TAU * 0.6 * (nMid.y - 0.5), (0.35 + 0.65 * grpB) * 7.0 * wk, 1.3, sl);
  vec2 slSwell = sl;
  // wind ripple: two short trains crossing, stronger in the gusts' patches
  float rk = (0.3 + 0.7 * paws) * wk * (1.0 - 0.45 * railK);
  vec4 nFine = nz(p - D * uT * 9.0 + vec2(7.0, 19.0), 64.0);
  float hC = train(p, rot(D, 0.50), 27.0, 15.0, TAU * 1.1 * (nMid.x - 0.5) + TAU * 0.9 * (nFine.x - 0.5), 1.25 * rk, 1.1, sl);
  float hD = train(p, rot(D, -0.42), 17.0, 11.0, TAU * 1.3 * (nMid.y - 0.5) + TAU * 0.8 * (nFine.y - 0.5), 0.8 * rk, 1.0, sl);
  // the finest facets (two fields sliding over each other; used as slopes)
  float hE = train(p, rot(D, 0.13), 9.5, 8.0, TAU * 0.7 * (nFine.z - 0.5) + TAU * 0.5 * (nMid.w - 0.5), 0.42 * rk, 1.0, sl);
  // (long across the wind, short along it, like the ripples they ride on)
  vec2 q = vec2(dot(p, D), dot(p, Dp));
  vec4 f1 = nz(vec2(q.x - uT * 16.0, q.y * 0.3), 5.0);
  // the finest ripples: two trains a few px long, broken into short dashes by the noise they are bent on
  vec2 slF = vec2(0.0);
  float fk = 0.45 + 0.55 * rk;
  train(p, rot(D, 0.31), 5.6, 6.0, TAU * 2.6 * (f1.x - 0.5) + TAU * 1.4 * (nFine.x - 0.5), 0.2 * fk, 1.0, slF);
  train(p, rot(D, -0.27), 3.7, 4.5, TAU * 2.4 * (f1.y - 0.5) + TAU * 1.2 * (nFine.w - 0.5), 0.13 * fk, 1.0, slF);
  vec2 slFine = slF + D * (f1.z - 0.5) * 0.5 * fk;
  // the pointer's rings
  float ringZ = 0.0;
  for (int i = 0; i < ${PTR_N}; i++) {
    if (i >= uPtrN) break;
    vec2 dv = p - uPtr[i].xy;
    float d = length(dv), age = uPtr[i].z;
    float r = 14.0 + age * 92.0;
    float x = (d - r) / 5.5;
    if (abs(x) < 7.0 && d > 0.5) {
      // a few fine rings, the outer ones leading; they thin as they spread
      float a = (1.0 - ss(0.0, 2.0, age)) * ss(0.0, 0.1, age) * 0.22 * (60.0 / (60.0 + r));
      float g = exp(-x * x * 0.07);
      sl += (dv / d) * (cos(x * 1.25) * g) * a * 2.2;
      ringZ += g * a * (0.5 + 0.5 * sin(x * 1.25));
    }
  }
  vec2 s = sl + slFine;
  float steep = length(s);

  // ---- the water's own colour: deep and clear, lighter where the swell lifts it thin, with slow fields of lighter
  // and darker water drifting over (cloud shadow, depth)
  vec4 nBig = nz(p * vec2(1.0, 0.8) - D * uT * 3.5 + vec2(400.0, 0.0), 1900.0);
  vec4 nBig2 = nz(p + Dp * uT * 2.0 + vec2(0.0, 777.0), 760.0);
  float ptch = (nBig.x - 0.5) * 2.2 + (nBig2.y - 0.5) * 1.3;
  float lift = hA * (0.35 + 0.65 * grpA) * 0.62 + hB * (0.35 + 0.65 * grpB) * 0.38;
  float bodyK = sat(0.26 + 0.42 * ptch + 0.34 * (lift - 0.3) + 0.09 * (hC - 0.3) * rk);
  vec3 col = mix(DEEP, LIGHT, bodyK);
  // the far sky's colour lying on the water in patches (rose and slate at evening)
  col = mix(col, TINT, tintK * ss(0.25, 0.75, nBig2.x * 0.6 + nBig.z * 0.4) * (1.0 - 0.5 * railK));
  col *= 1.0 - 0.28 * railK;
  // form: the faces turned to the light are lighter, the lee faces darker
  float face = dot(-s, sun);
  col *= 1.0 + clamp(face * mix(1.5, 0.9, night), -0.4, 0.6);
  // the sky in the steeper faces
  float sk = sat(steep * 1.45);
  col = mix(col, SKY, (0.035 + 0.5 * sk * sk) * refl * (0.55 + 0.45 * paws) * (1.0 - 0.5 * railK));

  // ---- the sun's glitter: the facets tilted just so, gathered into a road toward the sun
  vec2 sp = vec2(-sun.y, sun.x);
  float lat = (p.x - uRoad.x) * sp.x + (p.y - uRoad.y) * sp.y * endK;
  vec2 want = sun * (-(0.2 - 0.07 * low)) + sp * (-lat / roadW);
  vec2 ds = s - want;
  float sig = 0.05 + 0.012 * low;
  float spark = exp(-dot(ds, ds) / (2.0 * sig * sig));
  // (a soft sheen under the glints, so the road is light on water and not specks)
  float sheen = exp(-dot(ds, ds) / (2.0 * sig * sig * 12.0));
  float gk = glitK * (1.0 - 0.9 * railK) * (0.25 + 0.75 * calm);
  col += SUN * (spark * 3.2 + sheen * (0.16 + 0.2 * low)) * gk;

  // ---- whitecaps: short broken flecks of foam where a ripple's crest tips over in a gust (DSC_6232: small white
  // dashes lying across the wind, in loose drifts, never a line)
  if (foamK > 0.01) {
    float brk = ss(0.50, 0.68, grpA * 0.3 + gust.y * 0.45 + nMid.w * 0.35) * foamK * (0.25 + 0.75 * gustK);
    // small soft flecks (a few px, a little longer across the wind), kept where a ripple's crest runs
    vec4 cut = nz(vec2(q.x - uT * 9.0, q.y * 0.5), 1.5);
    vec4 cut2 = nz(vec2(q.x - uT * 12.0, q.y * 0.4) + vec2(31.0, 5.0), 3.6);
    float speck = ss(0.60, 0.80, cut.z * 0.62 + cut2.x * 0.38);
    float big = ss(0.66, 0.84, cut2.z * 0.7 + cut.x * 0.3) * ss(0.6, 0.75, nFine.w);
    float crest = ss(0.55, 0.95, hC) * (0.4 + 0.6 * ss(0.3, 0.8, hD));
    float foam = sat((speck * crest * 1.5 + big * crest * 0.9) * brk) * (1.0 - railK);
    col = mix(col, mix(mix(SKY, vec3(1.0), 0.9), SKY * 1.6, night), foam);
  }
  col += SKY * ringZ * 0.6;

  // ---- the light: four beams turning about the lamp; a beam lights the faces turned to it and leaves the troughs dark
  if (beamK > 0.003) {
    vec2 lv = p - uLamp;
    float ld = length(lv);
    vec2 ldir = lv / max(ld, 1.0);
    float ang = atan(lv.y, lv.x);
    float b = 0.0, skirt = 0.0;
    for (int i = 0; i < 4; i++) {
      float da = ang - (uBeam + float(i) * 0.7853982);
      da = da - TAU * floor(da / TAU + 0.5);
      // a beam widens a little toward the lamp's foot and its edges are never ruled
      float wdt = 0.07 + 14.0 / (ld + 160.0);
      b += exp(-da * da / (2.0 * wdt * wdt));
      skirt += exp(-da * da / (2.0 * wdt * wdt * 14.0));
    }
    float fall = 1.0 / (1.0 + (ld * ld) / (2100.0 * 2100.0));
    float near = ss(60.0, 420.0, ld);
    float lit = (b + 0.07 * skirt) * fall * near * beamK;
    float towards = dot(-s, -ldir);                       // the face is turned to the lamp
    float faceL = 0.5 + sat(towards * 2.4) + 0.2 * sat(lift - 0.25);
    vec3 BEAM = vec3(1.0, 0.93, 0.78);
    vec3 lit0 = mix(LIGHT * 3.4 + vec3(0.02, 0.07, 0.1), BEAM, 0.3);
    col += lit0 * BEAM * lit * faceL * 0.62 * (1.0 - 0.55 * railK);
    // (the beam itself, faint in the air over the water)
    col += vec3(0.55, 0.66, 0.8) * lit * 0.075 * (1.0 - 0.7 * railK);
    // its glitter, back toward the lamp
    vec2 dl = s - ldir * 0.2;
    float sparkL = exp(-dot(dl, dl) / (2.0 * 0.07 * 0.07));
    col += BEAM * sparkL * lit * 1.5 * (1.0 - 0.85 * railK);
    // the loom round the lamp, always there: the light never goes out between the flashes, it turns away
    col += BEAM * LIGHT * (1.1 * exp(-ld / 520.0) + 0.45 * exp(-ld / 1500.0)) * beamK * (0.5 + 0.5 * faceL) * (1.0 - 0.6 * railK);
    col += BEAM * sparkL * 0.1 * exp(-ld / 1100.0) * near * beamK * (1.0 - 0.85 * railK);
  }
  // ---- the Moon on the night water (it was up, high in the south): the facets turned to it glint, and the swell's
  // faces toward it are a little lighter; this carries the water between the light's groups of flashes
  if (uMoon.z > 0.0 && night > 0.01) {
    vec2 dm = s - uMoon.xy * 0.17;
    float sparkM = exp(-dot(dm, dm) / (2.0 * 0.075 * 0.075));
    float sheenM = exp(-dot(dm, dm) / (2.0 * 0.075 * 0.075 * 10.0));
    vec3 MOON = vec3(0.62, 0.74, 0.92);
    col += MOON * (sparkM * 1.25 + sheenM * 0.07) * uMoon.z * night * (0.6 + 0.4 * paws) * (1.0 - 0.9 * railK);
    col *= 1.0 + 0.6 * uMoon.z * night * clamp(dot(-slSwell, uMoon.xy) * 1.6, -0.3, 0.6);
  }

  // behind the rail's words the brightest things are calmed (the water's own tone, never a shade laid over it)
  if (railK > 0.0) {
    float L = lumL(col), Lmax = 0.105;
    float Lc = Lmax * (1.0 - exp(-L / Lmax));
    col *= mix(1.0, Lc / max(L, 1e-4), railK);
  }
  if (uDebug == 2.0) col = vec3(0.5 + s * 1.5, 0.5);

  vec3 o = toSRGB(col);
  // the top seam: the water comes alive out of the flat colour above (quickly: the act's first screen is alive)
  float topK = ss(0.0, 0.14 * uVH, p.y);
  o = mix(uTop, o, topK);
  // the foot: the water stills into its own mean colour, which whatever follows it continues
  float footK = 1.0 - ss(uLen - 0.2 * uVH, uLen - 2.0, p.y);
  o = mix(uFoot, o, footK);
  vec4 gr = texture(uNoise, fc / 512.0 * 3.7);
  o += (gr.y - gr.z) * 1.5 / 255.0 * topK * footK;
  // (in the room the top seam is a fade to the ground painted under the canvas: premultiplied)
  float al = mix(1.0, ss(0.0, 0.11 * uVH, p.y), uFade);
  outColor = vec4(o * al, al);
}`;
