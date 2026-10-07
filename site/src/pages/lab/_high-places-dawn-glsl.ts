// The lake's shader (lab/_high-places-dawn.ts): one fragment shader for the water of the lake part, from the foot
// of the Sixty-eight frames photograph to the foot of February. The camera stands where Jack stood in the lake on
// 28 April 2025, 5 ft over the water, looking east across it and down at the water in front of him; the page is the
// lake's surface at that slant and the canvas rides the page. Nothing of the far shore is drawn: the view across the
// lake is his photograph, which stands at the water's head.
//
//  - The water (surface()): fine ripple in level bands of tone, lit only by what it gives back: the dawn sky over
//    the record's skyline, the far ridge's shade under it, by the facet's tilt and Fresnel's law.
//  - Its head: under the photograph's foot the first water carries the colours of the photograph's own last rows,
//    column for column (uHeadTex: colours, low-passed; never the picture), drawn down the water as a reflection's
//    streaks and broken by the ripple as it comes up, giving way to the lake's own light over uHead.w px.
//  - What the visitor stirs (components/room/water-sim.ts, on the lake's own plane) tilts the same facets.
//  - February: the same water, darker and bluer under the dark frames (uDark).
//  - The sun, from the minute it clears the ridge (uSunVis): its glitter on the facets that turn it to the eye, in
//    the columns that look toward it.
//  - Nothing is drawn under a photograph (uRect); the water runs up to its edge. Between two photographs it is the
//    same water at lower contrast.
//  - Type on the water is pale. Behind words (the rail's lines, the words in the column) only the water's brightest
//    things are held down, with a soft knee (after Sand to sea's sea, lab/_sand-to-sea-sea-glsl.ts), so the ink
//    holds 4.5:1 on every painted pixel; water darker than the knee is exactly the water beside it.
//  - The foot: over uFoot.y px above uFoot.x the picture becomes the afternoon's sky (uNext), height for height.
import { WATER_SIM_GLSL } from '../../components/room/water-sim';

export const MAX_RECTS = 24;
/** The lake's baked field of ripple (bakeLakeWaves() in _high-places-dawn.ts): texels down the wind and across it,
 *  and the water's px a texel each way. Down the wind a texel is half a CSS px of the page (the page shows the water
 *  foreshortened); across it the crests are long, so the texels are too. One tile is about 1030 px of the page down
 *  and 2050 across: nothing repeats within a window. */
export const WAVE_NX = 2048, WAVE_NY = 256;
export const WAVE_AX = 2.8, WAVE_AY = 8;
/** the colours along the foot of the photograph at the lake's head: columns across the photograph, and rows of the
 *  same colours blurred wider and wider (row r: HEAD_BLUR * 2^r columns, row 0 as read) */
export const HEAD_N = 1024, HEAD_ROWS = 9, HEAD_BLUR = 0.75;
/** the linear luminance above which the water is held down behind words, and the ceiling it is pressed toward */
export const WORD_KNEE = 0.115, WORD_TOP = 0.137;

const fl = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;          // canvas, device px
uniform float uDpr;         // device px per CSS px
uniform float uVW;          // the window's width, CSS px
uniform vec2 uCam;          // yaw (radians), focal length (CSS px): where each column of the page looks
uniform sampler2D uNoise;   // R value noise, GB its gradient, A a second noise; tiles
uniform sampler2D uWaves;   // the lake's ripple, baked: RG its slope down the wind and across it, in units of its rms; tiles
uniform sampler2D uHeadTex; // the colours along the foot of the photograph at the lake's head (linear), blurred wider row by row
uniform vec4 uHead;         // that photograph's left edge and width (page CSS px), the lake's top (page y), how far its colours reach (px; 0: none)
uniform vec3 uSun;          // toward the sun (x east, y up, z north)
uniform float uSunVis;      // how much of the disc stands over the ridge
uniform vec3 uZen, uHor, uGlow, uSunCol;
uniform float uT;           // seconds
uniform vec4 uRailBox;      // the rail's lines: right edge, foot (window CSS px), the knee's feather round them, how much of them is shown
uniform float uWordFeather; // the knee's feather round words in the column
uniform vec4 uType[8];      // words in the column on screen (window CSS px)
uniform int uTypeN;
uniform vec3 uNext[8];      // the afternoon's sky down the window, sRGB, at 0, 1/7 .. 1 of its height
uniform float uNextOn;
uniform vec2 uFoot;         // the ground's foot (page CSS px), the stretch over which it becomes the afternoon's sky
uniform float uCanvasTop;   // the canvas's top on the page (CSS px): it rides the page
uniform float uScroll;      // the window's top on the page
uniform float uWinH;        // the window's height
uniform vec4 uDark;         // the darker water under February: in from .x to .y, out from .z to .w (page px)
uniform vec4 uLake;         // where the ripple runs on the water's plane (unit: x right, y toward the eye), the page's height to the plane's (its slant), the wind's strength
uniform vec4 uLakeSky;      // what the water gives back: the far skyline's soft edge (the sine of its foot and of its top), the eye's line down to the water (sine, cosine)
uniform vec3 uLakeDeep;     // the lake's own colour under its surface (linear)
uniform vec3 uLakeRidge;    // the far ridge in its own shade, as the water gives it back (linear)
uniform vec4 uRipple;       // the ripple's slope (rms, radians), the level bands' (radians a unit of tone), the sky's light, what the visitor stirs
uniform float uHole;        // uRect stands this far inside each photograph (CSS px)
uniform float uFore;        // the simulated water's plane: the page's height to its own (rings are ellipses)
uniform float uSimK;
uniform vec4 uRect[${MAX_RECTS}];
uniform int uRectN;
out vec4 o;
${WATER_SIM_GLSL}
const float WORD_KNEE = ${fl(WORD_KNEE)}, WORD_TOP = ${fl(WORD_TOP)};
// the photograph's brightness at the lake's head has gone half way to the lake's own this many px under its foot
const float HEAD_SINK = 44.0;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// The lake, riding the page (pp: page CSS px): water seen at a slant from 5 ft up.
//
// Its surface is a field of fine ripple with a continuous spectrum, baked once (bakeLakeWaves() in
// _high-places-dawn.ts), read at two sizes a few degrees apart and carried rigidly down the wind, each at its own
// speed, so the two drift through each other and the pattern never stands still or bends. It lies on the water's own
// plane, which the page shows foreshortened (uLake.z of its height): on the page the crests are 5 to 9 px apart and
// each runs a hundred px or more, a couple of degrees off level, as the record's wind lays them. How high it stands
// changes slowly in level bands (catspaws) that drift down the wind faster than the waves.
//
// Under the ripple a long, low swell: level bands a few hundred px through and thousands long, drifting slowly.
// With the catspaws it is what makes the broad tone. Flat water gives back the bright sky just over the ridge: a
// silver lane. Where the ripple stands, the facets that lean away give back the ridge instead, as fine dark lines,
// so a ruffled patch is darker by its lines and never by a shade. Where the swell leans away, more of the ridge
// is given back, and the ripple shows light on it.
//
// Its light is what it gives back, by the facet's tilt, and nothing is shaded like a relief: the eye's line down to
// the water (uLakeSky.zw) is mirrored off the facet; above the far ridge's skyline (the record's, from where he
// stood) that is the dawn sky, and under it the ridge in its own shade. How much of either: Fresnel's law for
// water, over the lake's own green-black. What the visitor stirs tilts the same facets.
const vec2 WAVE_SPAN = vec2(${fl(WAVE_NX * WAVE_AX)}, ${fl(WAVE_NY * WAVE_AY)});
vec3 camRight, camFwd;
// the baked ripple k times its size, turned by (c, s), carried down the wind at speed px/s: its slope, turned back
vec2 lakeWave(vec2 q, float c, float s, float k, float speed, vec2 off) {
  vec2 r = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vec2 g = textureLod(uWaves, vec2(r.x - uT * speed, r.y) / (k * WAVE_SPAN) + off, 0.0).rg;
  return vec2(c * g.x + s * g.y, c * g.y - s * g.x);
}
// what a facet of the water gives back: slope (x right, y toward the eye), on the eye's line fw (level), rt to its right
vec3 lakeLight(vec2 slope, vec3 fw, vec3 rt, out vec3 R) {
  vec3 V = fw * uLakeSky.w - vec3(0.0, uLakeSky.z, 0.0);
  vec3 N = normalize(vec3(0.0, 1.0, 0.0) - rt * slope.x + fw * slope.y);
  R = reflect(V, N);
  float open = smoothstep(uLakeSky.x, uLakeSky.y, R.y);
  // the sky it gives back: the dawn's own, low over the ridge, a little warmer toward where the sun is coming. (Not
  // the glow round the sun: mirrored whole, that is one bright sheet down the rail's column. The sun's own light on
  // the water is its glitter.)
  vec3 up = normalize(vec3(R.x, max(R.y, 0.03), R.z));
  vec3 sky = (mix(uHor, uZen, pow(up.y, 0.55)) + uGlow * 0.12 * pow(max(dot(up, uSun), 0.0), 5.0)) * uRipple.z;
  // (brightest along the ridge's top, where the haze stands in the first light, and less so higher: so a silver
  // lane is not one flat tone, and its ripple shows in it as fine darker lines)
  sky *= 1.0 + 0.45 * exp(-max(R.y - uLakeSky.y, 0.0) / 0.1);
  // (the ridge is darkest low down, under its trees; along its top the haze stands in front of it)
  vec3 refl = mix(uLakeRidge * mix(0.5, 1.0, smoothstep(-0.05, uLakeSky.x, R.y)), sky, open);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
  return mix(uLakeDeep, refl, F);
}
// gut: 1 between two photographs (a gutter), 0 in open water. glit: the sun's glitter, to be laid over everything.
vec3 surface(vec2 pp, float gut, out vec3 glit) {
  glit = vec3(0.0);
  // the water's plane under this pixel (px across, px toward the eye), and the wind's frame on it (down it, across)
  vec2 W = vec2(pp.x, pp.y / uLake.z);
  vec2 D = uLake.xy, Dp = vec2(-D.y, D.x);
  vec2 q = vec2(dot(W, D), dot(W, Dp));
  // the head: at the photograph's foot the water is the photograph's glass; the lake's own play comes up below it
  float dh = max(pp.y - uHead.z, 0.0);
  float live = uHead.w > 0.0 ? smoothstep(0.0, 0.14 * uHead.w, dh) : 1.0;
  float quiet = live * mix(1.0, 0.45, gut);
  // the swell's level bands (0..1, about a half), a little bowed so no band's edge is a ruled line
  float bow = (textureLod(uNoise, vec2(q.y / 5200.0, q.x / 90000.0) + vec2(0.37, 0.11), 0.0).r - 0.5) * 520.0;
  float t1 = textureLod(uNoise, vec2((q.x + bow - uT * 7.0) / 30000.0, q.y / 60000.0) + vec2(0.13, 0.57), 0.0).r;
  float t2 = textureLod(uNoise, vec2((q.x + bow * 0.5 - uT * 12.0) / 14000.0, q.y / 34000.0) + vec2(0.71, 0.29), 0.0).a;
  float tone = t1 * 0.7 + t2 * 0.3;
  // catspaws: they change how high the ripple stands, never where its crests are
  float gust = textureLod(uNoise, vec2((q.x - uT * 34.0) / 7400.0, q.y / 31000.0) + vec2(0.41, 0.83), 0.0).a;
  float paw = mix(0.4, 1.0, smoothstep(0.36, 0.62, gust));
  // the ripple at two sizes (on the page its crests are about 5.5 and 7.5 px apart)
  vec2 m1 = lakeWave(q, 1.0, 0.0, 1.0, 21.0, vec2(0.0));
  vec2 m2 = lakeWave(q, 0.9945, 0.1045, 1.36, 26.0, vec2(0.37, 0.61));
  vec2 rip = m1 * 0.78 + m2 * 0.62;
  vec2 sw = rip * (uRipple.x * paw * quiet * uLake.w);
  // (x right, y toward the eye)
  vec2 slope = D * sw.x + Dp * sw.y;
  slope.y -= (tone - 0.5) * uRipple.y * quiet;
  vec4 s = waterSim(vec2(pp.x, pp.y / uFore));
  vec2 simSlope = s.xy * uSimK;
  // (pressed toward a ceiling, as the sea's: the faint far rings stay readable, and the steepest face of a splash
  // or a wake turns the light about as far as from sky to ridge and no further, so it is never a hard band)
  simSlope /= 1.0 + length(simSlope) / 0.09;
  slope += simSlope * uRipple.w;
  // the light: this column of the page looks where the dawn's view looks there
  vec3 fw = normalize(camRight * ((pp.x - uVW * 0.5) / uCam.y) + camFwd);
  vec3 rt = vec3(fw.z, 0.0, -fw.x);
  vec3 R;
  vec3 col = lakeLight(slope, fw, rt, R);
  // The head: the colours of the photograph's own last rows, column for column, drawn down the water. A reflection
  // in rippled water: each facet gives it back from a little to one side (the streaks' edges are notched by the
  // ripple), the facets that turn far enough give back the lake's own light instead, and it is read wider and
  // wider the further it has come. Its brightness goes to the lake's own first; its colour stays longer.
  if (uHead.w > 0.0 && dh < uHead.w) {
    float along = dot(rip, vec2(1.0, 0.0)) * paw * live;
    float side = (rip.y * 2.6 + rip.x * 0.7) * paw * live * 9.0 + simSlope.x * 260.0;
    float blurPx = 0.11 * dh;
    float cols = blurPx * ${fl(HEAD_N)} / uHead.y;                 // the blur in the texture's columns
    float row = cols <= ${fl(HEAD_BLUR * 2)} ? cols / ${fl(HEAD_BLUR * 2)} : 1.0 + log2(cols / ${fl(HEAD_BLUR * 2)});
    vec3 hc = textureLod(uHeadTex, vec2((pp.x + side - uHead.x) / uHead.y, (min(row, ${fl(HEAD_ROWS - 1)}) + 0.5) / ${fl(HEAD_ROWS)}), 0.0).rgb;
    float far = dh / uHead.w;
    float wL = 1.0 / (1.0 + (dh / HEAD_SINK) * (dh / HEAD_SINK));
    float wC = pow(1.0 - smoothstep(0.0, 1.0, far), 2.4);
    float Lh = max(lum(hc), 1e-4), Ll = lum(col);
    vec3 held = hc * (mix(Ll, Lh, wL) / Lh);
    float seen = 1.0 - 0.6 * smoothstep(0.5, 1.6, abs(along)) - min(0.5, length(simSlope) * 6.0);
    col = mix(col, held, wC * max(seen, 0.0));
  }
  // under February's dark frames the same water is darker and bluer (its sky is slate there), page by page
  float dark = smoothstep(uDark.x, uDark.y, pp.y) * (1.0 - smoothstep(uDark.z, uDark.w, pp.y));
  col = mix(col, col * vec3(0.4, 0.5, 0.69), dark);
  // once the sun is over the ridge: its glitter, where a facet of the smallest ripple turns it to the eye. It stands
  // under the sun (the rail's column), thick where a catspaw ruffles the water and thin in the lanes.
  if (uSunVis > 0.001) {
    vec2 f1 = lakeWave(q, 0.9903, 0.1392, 0.61, 31.0, vec2(0.29, 0.47));
    vec2 f2 = lakeWave(q, 0.9962, -0.0872, 0.47, 37.0, vec2(0.83, 0.19));
    vec2 fsw = (f1 + f2) * (0.0095 * (0.4 + 0.6 * paw) * quiet * uLake.w);
    vec2 fs = slope + D * fsw.x + Dp * fsw.y;
    vec3 Rg = reflect(fw * uLakeSky.w - vec3(0.0, uLakeSky.z, 0.0), normalize(vec3(0.0, 1.0, 0.0) - rt * fs.x + fw * fs.y));
    float cs = max(dot(Rg, uSun), 0.0);
    glit = uSunCol * uSunVis * (pow(cs, 7000.0) * 4.0 * (0.55 + 0.45 * smoothstep(0.34, 0.6, gust)) + pow(cs, 420.0) * 0.04);
  }
  return col;
}

void main() {
  vec2 cp = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 pp = vec2(cp.x, uCanvasTop + cp.y);      // page px
  // the photographs: nothing under one; how near the two nearest are (both near: a gutter between two)
  float d1 = 1e4, d2 = 1e4;
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectN) break;
    vec4 r = uRect[i];
    if (pp.x > r.x && pp.x < r.z && pp.y > r.y && pp.y < r.w) discard;
    float dd = length(max(max(r.xy - uHole - pp, pp - r.zw - uHole), 0.0));
    if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
  }
  float gut = 1.0 - smoothstep(14.0, 44.0, d2);
  vec2 wp = vec2(pp.x, pp.y - uScroll);          // window px
  float yaw = uCam.x;
  camFwd = vec3(sin(yaw), 0.0, cos(yaw));
  camRight = vec3(cos(yaw), 0.0, -sin(yaw));
  vec3 glit;
  vec3 col = surface(pp, gut, glit);
  // Behind words (the rail's lines, held in the window; the words in the column) the brightest things are held down:
  // a knee, so water darker than the knee is exactly the water beside it and only what stands above it is pressed
  // toward a ceiling (never a shade laid over the lake). Feathered wide, so no edge of it can be found.
  float wordK = 0.0;
  if (uRailBox.x > 0.0) wordK = uRailBox.w * (1.0 - smoothstep(10.0, uRailBox.z, length(max(wp - uRailBox.xy, 0.0))));
  for (int i = 0; i < 8; i++) {
    if (i >= uTypeN) break;
    vec4 b = uType[i];
    wordK = max(wordK, 1.0 - smoothstep(6.0, uWordFeather, length(max(max(b.xy - wp, wp - b.zw), 0.0))));
  }
  // (the sun's glitter is laid over the water everywhere but behind words: it thins out toward them)
  col += glit * (1.0 - wordK);
  if (wordK > 0.0) {
    float L = lum(col);
    float Lc = L <= WORD_KNEE ? L : WORD_KNEE + (WORD_TOP - WORD_KNEE) * (1.0 - exp(-(L - WORD_KNEE) / (WORD_TOP - WORD_KNEE)));
    col *= mix(1.0, Lc / max(L, 1e-4), wordK);
  }
  // a soft shoulder over the brightest light (the sun's glitter), so nothing burns out flat
  col = mix(col, 0.78 + 0.2 * (1.0 - exp(-(col - 0.78) / 0.2)), step(0.78, col));
  vec3 s8 = toSrgb(col);
  // the foot: over its last uFoot.y px the picture becomes the afternoon's own colours, height for height, so where
  // the box ends the sky under it goes on
  if (uNextOn > 0.5) {
    float yy = clamp(wp.y / uWinH, 0.0, 1.0) * 7.0;
    int i0 = int(min(floor(yy), 6.0));
    vec3 nx = mix(uNext[i0], uNext[i0 + 1], yy - float(i0));
    s8 = mix(s8, nx, smoothstep(uFoot.x - uFoot.y, uFoot.x - 2.0, pp.y));
  }
  s8 += (hash(gl_FragCoord.xy + fract(uT)) - 0.5) / 255.0;
  o = vec4(s8, 1.0);
}`;
