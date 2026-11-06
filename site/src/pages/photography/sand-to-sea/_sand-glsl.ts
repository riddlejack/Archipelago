// The shaders of the desert's living ground (_sand.ts). The sand is drawn as light and shade OVER the room's own
// ground (_ground.ts): the canvas holds only what the low sun adds and takes away (shade toward the shadowed ripple
// tone of DSC_5106, light toward the pale glow of its lit crests, the veil of blown sand, the grass), premultiplied,
// so the colour under it at every height is the ground machinery's (one source of colour) and wherever the sand's
// strength is nought the canvas is transparent: its seams are exact by construction.
//
// The ripples, the noise lookups, the light and the grass tile's lookup are copied from the greening passage
// (lab/_sand-to-sea-greening-glsl.ts: ripple(), nz(), LIGHT, the blades block), with the ripples laid out in the
// greening's own frame (uRipY: the page height of its top), so where the two meet they are one train of crests.
//
//   sand     wind ripples (the greening's train), stronger and fainter in patches, on slow swells lit from the upper
//            right; calm and pale behind text (uCalm: the rail's blocks, the labels, the title)
//   veil     streamers of blown sand travelling downwind (uWind, from the record, north up): long feathered ribbons
//            combed into threads, all on one meandering cross-wind coordinate (they never cross), thick under gust
//            fronts and almost absent between; pale lit dust, under which the ripples go soft
//   furrow   a height read from uFur (_sand.ts keeps it: the pointer's path as a cone of depth that the clock takes
//            down): a groove with a rim of displaced sand, shaded by the same light; the ripples are gone inside
//            it and come back as it fills
//   grass    the greening's tile of blades (baked by its own BAKE_VS/FS at a smaller period), shown where the cover
//            (uGrow, rising down the Atlas stretch) passes each blade's rank; the blades lean downwind in the gusts
//            and away from the pointer

/** the grass tile here: period (CSS px), texels per CSS px, blades (the first CLUMPED in clumps of 24) */
export const SAND_GRASS = { tile: 512, tx: 2, clumped: 420 * 24, blades: 420 * 24 + 5000, chunk: 8000 };

/** the furrow: the groove's reach and the dimple's (CSS px), and how long the sand takes to fill them (s) */
export const FURROW = { r: 17, dimple: 30, life: 8 };

const hexLin = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
};
// the grass's colours, as the greening has them (its PALETTE: DSC_5832's fields, DSC_5128's blades, DSC_6641's olives)
const GRASS_PAL: Record<string, string> = {
  GR_SH: '#34371a', GR_D: '#58681f', GR_M: '#748a30', GR_L: '#98a848',
  GR_Y: '#b9ab5c', GR_TIP: '#d3c981', GR_O: '#73784f', GR_O2: '#989d6a', GR_U: '#c6c9a2',
};

export const FUR_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** the furrow's map, a step on: the old map moved by the page's scroll (whole texels) and taken down by uDec */
export const FUR_STEP_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uOld;
uniform ivec2 uShift;
uniform float uDec;
out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy) + uShift;
  ivec2 sz = textureSize(uOld, 0);
  vec4 v = (q.x < 0 || q.y < 0 || q.x >= sz.x || q.y >= sz.y) ? vec4(0.0) : texelFetch(uOld, q, 0);
  o = max(v - vec4(uDec, uDec, 0.0, 0.0), 0.0);
}
`;

/** a stroke of the pointer (a to b) or a press (a = b, uKind 1): a cone of depth round it, kept as the deepest */
export const FUR_STAMP_FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 uSeg;      // a.xy, b.xy: CSS px in the map's frame
uniform float uCell;    // CSS px per texel
uniform float uR;       // the cone's reach, CSS px
uniform float uKind;    // 0 a groove, 1 a dimple
uniform float uK;       // strength
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy * uCell;
  vec2 ab = uSeg.zw - uSeg.xy;
  float t = dot(ab, ab) > 1e-4 ? clamp(dot(p - uSeg.xy, ab) / dot(ab, ab), 0.0, 1.0) : 0.0;
  float d = length(p - uSeg.xy - ab * t);
  float r = clamp(1.0 - d / uR, 0.0, 1.0) * uK;
  o = uKind < 0.5 ? vec4(r, 0.0, 0.0, 0.0) : vec4(0.0, r, 0.0, 0.0);
}
`;

/** The desert's ripples (site-6bh) as GLSL, shared by the sand canvas and the dawn's near dune (_night-sky.ts DUNE_FS),
 *  so the dune's ripples are the ground's own where the two canvases meet at the horizon (Jack, November 6: "these
 *  lines aren't continuous ... there's a kind of a gap, and the sand texture changes"). Needs ss(), nz() and uNoise
 *  (the greening's noise, 512 x 512) in the host shader. */
export const DESERT_RIPPLES = /* glsl */ `const float LAM_A = 6.3;
const vec2 RA = vec2(0.292, -0.956);
// the lee's shade and the stoss's light, and the dune's broad shade, from the same photograph (sRGB)
const vec3 SHADE_A = vec3(0.400, 0.235, 0.080);
const vec3 LIT_A = vec3(0.930, 0.760, 0.520);
const vec3 SWELL_A = vec3(0.330, 0.190, 0.060);
// the blown sand, in the photograph's colour where the sand is deep (its haze over the far crest)
const vec3 HAZE_A = vec3(0.850, 0.660, 0.440);
const vec2 CA = vec2(0.956, 0.292);  // along the crests
float leeA(float ph, float e) {
  float f = fract(ph);
  return ss(0.70 - e, 0.70 + e, f) * (1.0 - ss(0.8, 1.0, f));
}
float litA(float ph, float e) {
  float f = fract(ph);
  return ss(0.3, 0.66, f) * (1.0 - ss(0.70 - e, 0.70 + e, f));
}
// the dune under the ripples: a slow height drawn out along the crests as the photograph's forms are, its ridges
// sharp (where the noise crosses its middle) and its flanks round, at two scales
float duneA(vec2 p) {
  vec2 r = vec2(dot(p, CA) * 0.4, dot(p, RA));
  float n1 = nz(r, 760.0).x, n2 = nz(r + 500.0, 300.0).y;
  return 0.7 * (0.5 - abs(n1 - 0.5) * 2.2) + 0.3 * n2;
}
// the shade and the light of the desert's ripples at p, on the dune's height H (its contours bend the crests); two
// trains, forking where the mask turns, each crest darker and fainter along its length; xy lee and lit, z how much of
// the ripples this pixel can carry (none where a crest is narrower than about three pixels)
vec3 rippleA(vec2 p, float H) {
  vec4 a = nz(p, 1100.0);
  vec4 b = nz(p + vec2(311.0, 157.0), 190.0);
  float c = nz(p + vec2(73.0, 29.0), 46.0).y;
  float s = dot(p, RA) + 420.0 * (a.x - 0.5) + 40.0 * (b.x - 0.5) + 9.0 * (c - 0.5) + 190.0 * (H - 0.5);
  float th = s / LAM_A;
  float thb = th + 0.5 + 1.4 * (a.y - 0.5);
  float w = fwidth(th);
  float e = max(0.5 * w, 0.02);
  float m = ss(0.44, 0.56, 0.4 * a.z + 0.3 * b.z + 0.3 * nz(p + vec2(17.0, 91.0), 80.0).w);
  // each crest's own run: darker and fainter along it (patches 60 px long and one crest across)
  float seg = ss(0.28, 0.68, nz(vec2(dot(p, CA), s * 8.0), 60.0).z);
  vec2 r = mix(vec2(leeA(th, e), litA(th, e)), vec2(leeA(thb, e), litA(thb, e)), m);
  r.x *= mix(0.45, 1.0, seg);
  return vec3(r, 1.0 - ss(0.22, 0.4, w));
}

`;

export function sandFragmentShader(): string {
  const consts = Object.entries(GRASS_PAL)
    .map(([k, v]) => `const vec3 ${k} = vec3(${hexLin(v).map((c) => c.toFixed(5)).join(', ')});`)
    .join('\n');
  return /* glsl */ `#version 300 es
precision highp float;
precision highp int;
out vec4 outColor;

uniform sampler2D uNoise;   // the greening's noise: 512 x 512, four channels, repeating
uniform sampler2D uBladeA;  // the grass tile: the highest blade at each texel
uniform sampler2D uBladeB;  // the grass tile: the earliest-growing blade at each texel
uniform sampler2D uFur;     // the furrow's map: r the groove, g the dimple (cones of depth, 0..1)
uniform float uBladeLod;
uniform vec2 uRes;          // canvas px
uniform float uScale;       // canvas px per CSS px
uniform float uPan;         // page y (CSS px) at the canvas's top
uniform float uVH;          // the window's height, CSS px
uniform float uT;           // the sand's own clock, s
uniform vec2 uWind;         // the way the sand travels on the page (north up), from the record
uniform float uGust;        // gusts over the mean wind (from the record), about 1.7
uniform float uVeil;        // 1 the veil drawn, 0 still sand
uniform float uRipY;        // page y of the greening's top: the ripples' frame
uniform vec4 uA;            // the desert: the sand comes up from x to y and is gone from z to w (page y)
uniform vec4 uB;            // the Atlas: the same
uniform vec4 uGrass;        // the tufts: none above x, the Atlas's cover from y to z, none below w (page y)
uniform float uGrow;        // the growth level that gives the Atlas's cover
uniform vec4 uCalm[12];     // text on the sand: x0, y0, x1, y1 (page px)
uniform int uCalmN;
uniform vec4 uFurBox;       // the furrow map: page y of its top, CSS px per texel, its size in texels
uniform float uFurOn;
uniform vec3 uPtr;          // the pointer on the page (x, y) and how much it counts, 0..1
uniform float uGrassOn;
uniform float uDebug;       // 2 sand only, 3 no veil, 4 no grass, 7 the cover mask, 8 the strength
uniform float uFineA;       // 1 the desert's own ripples (DSC_5106's), 0 the greening's train there too (?sand=pale)
uniform float uDeepW[33];   // how deep the desert's sand is (_desert-field.ts) at 33 rows evenly down the canvas
uniform float uHorizon;     // page y of the night sky's horizon: the blown haze at the dunes' foot
uniform float uSide;        // 1 the room's sand beside the photographs is a lit dune's yellow (_ground.ts ?sidesand gold, honey), 0 pale

${consts}

const float TAU = 6.28318530718;
const float TILE = ${SAND_GRASS.tile.toFixed(1)};
// the shadowed ripple tone of DSC_5106, the pale glow of its lit crests and of the sand blown off them (sRGB)
const vec3 SHADE = vec3(0.565, 0.345, 0.130);
const vec3 GLOW = vec3(1.0, 0.957, 0.868);
const vec3 DUST = vec3(0.992, 0.925, 0.800);
const float VEIL_A = 0.6;
// the side sand's light and its blown sand when that sand is yellow (uSide; November 6): GLOW and DUST are near
// white (oklch 0.97 0.03, 0.95 0.05), a pale glow on the old pale sand, but over the gold (0.80 0.085 78) they lifted
// it to 0.83-0.89 and took half its colour (the proxy's sheet: oklch 0.85-0.87 C 0.05-0.065 beside the caravan). A lit
// face of the same sand instead, oklch 0.90 0.085 80.
const vec3 LIT_S = vec3(0.988, 0.849, 0.617);

float sat(float x) { return clamp(x, 0.0, 1.0); }
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
vec3 toSRGB(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
uint hu(ivec2 c, int k) {
  uint x = uint(c.x) * 73856093u ^ uint(c.y) * 19349663u ^ uint(k) * 83492791u;
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return x;
}
vec3 h3(ivec2 c, int k) { uint x = hu(c, k); return vec3(uvec3(x, x >> 10, x >> 20) & 1023u) * (1.0 / 1024.0); }
vec4 nz(vec2 p, float f) { return texture(uNoise, p * (5.0 / 512.0) / f); }

// ---------------------------------------------------------------- the ripples (the greening's)
const vec2 RN = vec2(0.5500, -0.8352);
const float LAM = 21.0;
const float SKEW = 0.34;   // (the greening's lee faces are steeper; on a pale ground a steep lee face is a drawn line)
vec2 ripple(vec2 p, out vec4 a, out vec4 b) {
  a = nz(p, 1500.0);
  b = nz(p + vec2(311.0, 157.0), 170.0);
  float c = nz(p + vec2(73.0, 29.0), 60.0).y;
  float th = TAU * dot(p, RN) / LAM + TAU * 3.0 * (a.x - 0.5) + TAU * 2.2 * (b.x - 0.5) + TAU * 0.45 * (c - 0.5);
  float thb = th + TAU * (0.5 + 1.2 * (a.y - 0.5));
  float m = ss(0.44, 0.56, a.z * 0.4 + b.z * 0.6);
  float g1 = th - SKEW * sin(th), g2 = thb - SKEW * sin(thb);
  float h = mix(cos(g1), cos(g2), m);
  float d = mix(-sin(g1) * (1.0 - SKEW * cos(th)), -sin(g2) * (1.0 - SKEW * cos(thb)), m);
  return vec2(h, d);
}
const vec3 LIGHT = vec3(0.6097, -0.4878, 0.6247);
const vec2 LXY = vec2(0.7809, -0.6247);

// ---------------------------------------------------------------- the desert's ripples (November 6 2026, site-6bh)
// DSC_5106 at 1:1 on the laptop (its 3200 px rendition, shown at about one image pixel per device pixel): crests 12.3
// px apart (6.3 CSS px), running about 17 degrees off level, each lee face a thin dark line two or three px wide with a
// hard edge at the crest and a soft one in the trough, the stoss face lit up to the crest; the crests swing a few tens
// of degrees over a few hundred px with the dune under them, and fork where two trains meet. Drawn from the phase in
// cycles with its own footprint (fwidth), so a crest is as sharp as the canvas's pixels allow and never aliases.
${DESERT_RIPPLES}
// ---------------------------------------------------------------- where the sand is
float band(vec4 r, float y, float wob) {
  return ss(r.x, r.y, y) * (1.0 - ss(r.z, r.w, y + wob));
}

// ---------------------------------------------------------------- the furrow: its height (CSS px) for the map's values
float furH(vec2 v) {
  float r = v.x, g = v.y;
  float groove = -6.0 * ss(0.16, 0.8, r) + 1.9 * ss(0.02, 0.16, r) * (1.0 - ss(0.16, 0.42, r));
  float dimple = -8.0 * ss(0.3, 0.9, g) + 3.0 * ss(0.03, 0.2, g) * (1.0 - ss(0.2, 0.44, g));
  return groove + dimple;
}

// ---------------------------------------------------------------- the gusts and the veil
float gust(vec2 q) {
  // gust fronts: broad patches, longer along the wind, travelling downwind
  float env = nz(vec2(q.x * 0.6 - 130.0 * uT, q.y * 0.8) + vec2(700.0, 30.0), 420.0).z;
  return ss(0.42, 0.58, env);
}
// Streamers of blown sand, all running one way. Everything is a function of the place along the wind (q.x) and of ONE
// cross-wind coordinate (y: q.y moved by a slow meander that depends almost only on q.x), so no streamer can cross
// another: ribbons 30 to 60 px across and over a thousand long, gathered in broader sheets, combed into threads a few
// px across; each tapers out along its length, the whole snakes as the meander travels. Thick under a gust front,
// almost nothing between fronts.
float veil(vec2 q, float E) {
  float mw = nz(vec2(q.x * 0.22 - 14.0 * uT, q.y * 0.05) + vec2(40.0, 9.0), 150.0).x - 0.5;
  float m2 = nz(vec2(q.x * 0.5 - 70.0 * uT, q.y * 0.25) + vec2(3.0, 61.0), 60.0).z - 0.5;
  float y = q.y + 190.0 * mw + 46.0 * m2;
  // drifts: where sand is in the air (soft sheets, 70 to 170 px across, a thousand long)
  float sh = nz(vec2((q.x - 200.0 * uT) * 0.13, y * 0.9 + 77.0), 150.0).w;
  float s2 = nz(vec2((q.x - 240.0 * uT) * 0.07, y + 211.0), 70.0).y;
  float env = ss(0.4, 0.64, 0.5 * sh + 0.5 * s2 + 0.12 * (E - 0.5));
  // combed into streaks at two widths, each on its own pace
  float rb = nz(vec2((q.x - 260.0 * uT) * 0.08, y), 36.0).y;
  float th = nz(vec2((q.x - 180.0 * uGust * uT) * 0.05, y + 19.0), 9.0).x;
  float comb = ss(0.36, 0.7, 0.8 * rb + 0.2 * th);
  return env * (0.36 + 0.64 * comb) * mix(0.12, 1.0, E);
}

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale + vec2(0.0, uPan);
  float wob = 0.07 * uVH * (nz(vec2(p.x, 3.0), 400.0).x - 0.5);
  float KA = band(uA, p.y, wob), KB = band(uB, p.y, wob);
  float K = max(KA, KB);
  // the desert's stretch has its own ripples (the Atlas's are the greening's train, so the two meet as one there)
  bool desert = uFineA > 0.5 && KA >= KB;
  if (K <= 0.002) { outColor = vec4(0.0); return; }
  if (uDebug == 8.0) { outColor = vec4(K, 0.0, 0.0, 1.0); return; }

  // text on the sand: calm and pale behind it
  float calm = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i >= uCalmN) break;
    vec4 r = uCalm[i];
    vec2 d = max(max(r.xy - p, p - r.zw), vec2(0.0));
    calm = max(calm, 1.0 - ss(4.0, 120.0, length(d)));
  }

  vec2 pr = p - vec2(0.0, uRipY);
  vec3 grain = h3(ivec2(fc), 17);

  // ---- the furrow
  float furE = 0.0;
  vec2 gF = vec2(0.0);
  vec2 fv = vec2(0.0);
  if (uFurOn > 0.5) {
    vec2 uv = vec2(p.x, p.y - uFurBox.x) / uFurBox.y;
    vec2 e = vec2(1.0, 0.0);
    fv = texture(uFur, uv / uFurBox.zw).rg;
    {
      float hx1 = furH(texture(uFur, (uv + e.xy) / uFurBox.zw).rg), hx0 = furH(texture(uFur, (uv - e.xy) / uFurBox.zw).rg);
      float hy1 = furH(texture(uFur, (uv + e.yx) / uFurBox.zw).rg), hy0 = furH(texture(uFur, (uv - e.yx) / uFurBox.zw).rg);
      gF = vec2(hx1 - hx0, hy1 - hy0) / (2.0 * uFurBox.y);
      furE = ss(0.04, 0.3, max(fv.x, fv.y * 1.1));
    }
  }

  vec3 pre;
  float al;
  float D = 0.0;
  if (desert) {
    // ---- the desert's sand (site-6bh): DSC_5106's ripples, shade and light, as deep as the sand is (D: 0 the room's
    // pale sand beside a photograph, 1 the photograph's own where the sand stands alone)
    float fi = clamp((p.y - uPan) / (uRes.y / uScale) * 32.0, 0.0, 32.0);
    int i0 = int(min(floor(fi), 31.0));
    D = mix(uDeepW[i0], uDeepW[i0 + 1], fi - float(i0));
    // the dune under the ripples, lit from the upper right; its shaded faces hold the ripples at half their contrast,
    // as the photograph's do
    float H1 = duneA(p + LXY * 14.0), H0 = duneA(p - LXY * 14.0);
    float sw = (H1 - H0) * 11.0;
    float shadeS = ss(0.0, 0.3, -sw), litS = ss(0.0, 0.3, sw);
    vec3 ra = rippleA(p, 0.5 * (H0 + H1));
    // (the blown haze at the dunes' foot is gone, November 6: a band of it across the window under the horizon
    // wiped the ripples there, and read as a gap between the dune's lines and the ground's; Jack: "these lines
    // aren't continuous ... there's a kind of a gap")
    float hz = 0.0 * uHorizon;
    float open = 1.0 - calm;
    float rk = ra.z * (1.0 - furE) * (1.0 - 0.75 * hz) * mix(1.0, 0.4, calm) * mix(1.0, 0.55, shadeS * D);
    float kLee = mix(0.3, 0.72, D) * rk;
    float kLit = mix(0.2, 0.6, D) * rk * (1.0 - 0.6 * shadeS);
    float mott = nz(p, 34.0).z - 0.5;
    // the furrow's slope, lit the same way
    float mf = -dot(gF * mix(1.0, 0.55, calm), LIGHT.xy) / LIGHT.z;
    float aS = kLee * ra.x + (mix(0.2, 0.62, D) * shadeS * open + 0.05 * max(0.0, -mott) + 0.035 * max(0.0, 0.5 - grain.x)) * (1.0 - hz)
             + 0.3 * ss(0.0, 0.5, -mf) * furE;
    // (on the yellow side sand the swells' light is 0.2, not 0.32, and calmer behind the rail's words: there the shade
    // goes and the light stayed at half, so the sand behind the words was the palest in the room; dark ink reads on the
    // gold without it, 10:1)
    float sideL = mix(0.32, 0.2, uSide), sideC = mix(0.5, 0.25, uSide);
    float aL = kLit * ra.y + (mix(sideL, 0.22, D) * litS * mix(1.0, sideC, calm) + 0.05 * max(0.0, grain.x - 0.5)) * (1.0 - hz)
             + 0.34 * ss(0.0, 0.42, mf) * furE;
    float Kf = max(K, furE * ss(0.0, 0.12, K));
    aS = sat(aS * Kf);
    aL = sat(aL * Kf);
    vec3 sh = mix(SHADE, mix(SHADE_A, SWELL_A, shadeS * (1.0 - ra.x)), D);
    vec3 li = mix(mix(GLOW, LIT_S, uSide), LIT_A, D);
    pre = sh * aS;
    al = aS;
    pre = pre * (1.0 - aL) + li * aL;
    al = al * (1.0 - aL) + aL;
    float aH = sat(0.5 * hz * D * K * (0.9 + 0.2 * grain.z));
    pre = pre * (1.0 - aH) + HAZE_A * aH;
    al = al * (1.0 - aH) + aH;
  } else {
  // ---- the sand: ripples, stronger and fainter in patches, on slow swells
  vec4 na, nb;
  vec2 rp = ripple(pr, na, nb);
  float amp = mix(0.5, 1.0, ss(0.36, 0.62, 0.5 * na.w + 0.5 * nb.w)) * (1.0 - furE);
  vec2 grad = RN * rp.y * (TAU / LAM) * 1.5 * amp + gF * mix(1.0, 0.55, calm);
  // how far the ground here leans toward the light (first order of dot(N, LIGHT) / LIGHT.z - 1)
  float m = -dot(grad, LIGHT.xy) / LIGHT.z;
  // the swells: a slow height's slope toward the light (two scales)
  float sw = (nz(pr + LXY * 90.0, 620.0).x - nz(pr - LXY * 90.0, 620.0).x) * 2.4
           + (nz(pr + LXY * 40.0 + 500.0, 240.0).y - nz(pr - LXY * 40.0 + 500.0, 240.0).y) * 0.9;
  float mott = nz(pr, 34.0).z - 0.5;
  // soft: the lee half of every ripple in shade, the stoss half in light, the crest's rim brightest
  float aS = 0.3 * ss(0.0, 0.5, -m) + 0.2 * ss(0.5, 1.3, -m);
  float aL = 0.34 * ss(0.0, 0.42, m) + 0.3 * ss(0.42, 1.2, m);
  // behind text: the ripples nearly level and the swells gone
  aS *= mix(1.0, 0.22, calm * (1.0 - 0.7 * furE));
  aL *= mix(1.0, 0.6, calm);
  float open = 1.0 - calm;
  aS += (0.2 * ss(0.03, 0.34, -sw) + 0.05 * max(0.0, -mott) + 0.035 * max(0.0, 0.5 - grain.x)) * open;
  aL += 0.32 * ss(0.03, 0.34, sw) * mix(1.0, 0.5, calm) + 0.05 * max(0.0, grain.x - 0.5);
  // (a furrow is whole wherever any sand shows)
  float Kf = max(K, furE * ss(0.0, 0.12, K));
  aS = sat(aS * Kf);
  aL = sat(aL * Kf);
  // premultiplied: the shade, then the light over it
  pre = SHADE * aS;
  al = aS;
  pre = pre * (1.0 - aL) + GLOW * aL;
  al = al * (1.0 - aL) + aL;
  }

  vec2 nr = vec2(-uWind.y, uWind.x);
  vec2 q = vec2(dot(p, uWind), dot(p, nr));
  float E = gust(q);

  // ---- the grass: the first tufts, at the Atlas's cover
  float cov = 0.0;
  if (uGrassOn > 0.5 && p.y > uGrass.x && p.y < uGrass.w && uDebug != 4.0 && uDebug != 2.0) {
    float rise = ss(uGrass.x, uGrass.y, p.y + wob);
    float A = uGrow * (0.22 + 0.78 * rise) * ss(uGrass.x, uGrass.x + 0.12 * uVH, p.y) * (1.0 - ss(uGrass.z, uGrass.w, p.y + wob));
    // tufts: whole clumps at scattered sites (small patches, gathered in larger ones), bare sand between
    float site = nz(p + 31.0, 19.0).x + 0.45 * (nz(p + 17.0, 230.0).z - 0.5);
    float th = 0.86 - 0.5 * A;
    float cL = 1.25 * ss(th, th + 0.3, site) * ss(0.0, 0.05, A);
    cL *= (1.0 - calm) * K * (1.0 - furE);
    cL = min(cL, 1.3);
    if (cL > 0.0) {
      vec2 lean = uWind * (0.25 + 0.75 * E) * 5.0 * uVeil;
      // away from the pointer
      vec2 dp = p - uPtr.xy;
      float dl = length(dp);
      lean += dp / max(dl, 1.0) * 9.0 * uPtr.z * (1.0 - ss(20.0, 150.0, dl));
      const float ca = 0.9165, sa = 0.4;
      mat2 TR = mat2(ca, sa, -sa, ca);
      vec2 bt = TR * p / TILE;
      vec2 lb = TR * lean / TILE;
      float lod = uBladeLod;
      vec4 a0 = textureLod(uBladeA, bt, lod);
      float h0 = a0.r / max(a0.a, 0.004);
      vec4 a1 = textureLod(uBladeA, bt - lb * h0, lod);
      float h1 = a1.r / max(a1.a, 0.004);
      vec2 bq = bt - lb * h1;
      vec4 tA = textureLod(uBladeA, bq, lod);
      vec4 tB = textureLod(uBladeB, bq, lod);
      vec3 vA = tA.rgb / max(tA.a, 0.004);
      vec3 vB = tB.rgb / max(tB.a, 0.004);
      float gA = cL - vA.y, gB2 = cL - vB.y;
      float okA = ss(0.0, 0.03, gA) * ss(0.04, -0.02, vA.z - sat(0.2 + gA * 5.0));
      float okB = ss(0.0, 0.03, gB2) * ss(0.04, -0.02, vB.z - sat(0.2 + gB2 * 5.0));
      float cvA = tA.a * okA, cvB = tB.a * okB;
      vec3 bl = cvA > 0.02 ? vA : vB;
      float grown = cvA > 0.02 ? gA : gB2;
      cov = cvA > 0.02 ? cvA + (1.0 - cvA) * cvB : cvB;
      float dense = textureLod(uBladeA, bq, lod + 4.0).a * ss(0.0, 0.7, cL);
      vec4 sN = textureLod(uBladeA, bq + TR * LXY * (3.5 / TILE), lod);
      float hN = sN.r / max(sN.a, 0.004);
      float shN = sN.a * ss(0.0, 0.05, cL - sN.g / max(sN.a, 0.004)) * 0.55;
      // the ground under the grass: in the blades' shade
      float under = sat(0.1 * dense * cov + shN * ss(0.0, 0.1, hN)) * 0.75;
      pre = pre * (1.0 - under) + vec3(0.30, 0.25, 0.12) * under;
      al = al * (1.0 - under) + under;
      float tone = fract(bl.y * 37.13);
      float patchK = nz(p, 700.0).w * 0.7 + nz(p + 70.0, 160.0).z * 0.3;
      vec3 base = tone < 0.5 ? mix(GR_D, GR_M, tone * 2.0) : mix(GR_M, GR_L, tone * 2.0 - 1.0);
      base = mix(base, mix(GR_O, GR_O2, tone), ss(0.38, 0.66, patchK) * 0.8);
      base = mix(base, GR_Y, ss(0.5, 0.25, patchK) * 0.35);
      base = mix(base, GR_Y, 0.45 * (1.0 - ss(0.0, 0.3, grown)));
      float hh = bl.x;
      vec3 bc = mix(GR_SH, base, ss(0.0, 0.42, hh));
      bc = mix(bc, GR_TIP, ss(0.5, 1.0, hh) * 0.5);
      bc *= 1.0 - 0.35 * ss(0.12, 0.35, hN - hh) * sN.a;
      float G = E * uVeil;
      float flip = ss(fract(bl.y * 91.7) - 0.12, fract(bl.y * 91.7) + 0.12, G * (0.35 + 0.8 * hh));
      bc = mix(bc, GR_U, 0.38 * flip);
      bc *= vec3(1.04, 1.02, 0.94);
      vec3 bs = toSRGB(bc);
      pre = pre * (1.0 - cov) + bs * cov;
      al = al * (1.0 - cov) + cov;
    }
  }
  if (uDebug == 7.0) { outColor = vec4(cov, 0.0, 0.0, 1.0); return; }

  // ---- the veil of blown sand, over everything: lit dust, a pale glow (no stripe of shade: soft, never a band)
  if (uVeil > 0.5 && uDebug != 3.0 && uDebug != 2.0) {
    // (gone before the greening's top: the greening's own ground has no veil, and a streamer must not end on a line)
    float kv = K * (1.0 - 0.85 * calm) * (1.0 - ss(uRipY - 0.42 * uVH, uRipY - 0.06 * uVH, p.y));
    float v = veil(q, E);
    if (uDebug == 9.0) { outColor = vec4(v, E, 0.0, 1.0); return; }
    // (on the yellow side sand: the sand's own lit colour, a quarter fainter; desert only, the Atlas keeps its own)
    float sy = desert ? uSide * (1.0 - D) : 0.0;
    float aV = sat(VEIL_A * v * (0.92 + 0.16 * grain.y) * kv * (1.0 - 0.45 * D) * (1.0 - 0.25 * sy));
    vec3 dust = mix(mix(mix(DUST, LIT_S, sy), mix(GLOW, LIT_S, sy), v), HAZE_A, 0.8 * D);
    pre = pre * (1.0 - aV) + dust * aV;
    al = al * (1.0 - aV) + aV;
  }

  outColor = vec4(pre, al);
}
`;
}
