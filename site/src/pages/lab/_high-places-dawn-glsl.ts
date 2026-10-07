// The lake's shader (lab/_high-places-dawn.ts): one fragment shader for the water of the lake, from the foot of the
// Sixty-eight frames photograph through February and on under the afternoon of 27 April to Meteora's haze. The
// camera stands where Jack stood in the lake on 28 April 2025, 5 ft over the water, looking east across it and down
// at the water in front of him; the page is the lake's surface at that slant and the canvas rides the page. Nothing
// of the far shore is drawn: the view across the lake is his photograph, which stands at the water's head.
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
//  - The afternoon (uAft and the uniforms after it): the same water, the same ripple and the same facets, giving
//    back the sky of 27 April. Over the stretch uAft.xy of the page the light arrives on it: first the sky's blue in
//    what the facets give back (the lanes), then how much they give back (the water at this slant, far out, is a
//    mirror: the whole sky, not Fresnel's quarter of it) and, under the far skyline, the ridge sunlit and hazy where
//    the dawn has it in its own shade. The sky is the room's record of that afternoon (the blues measured in his
//    frames at two heights of the sun, photography/high-places/_night.ts), read by the height the facet looks to,
//    drawn AFT_WIDE times as wide so a degree of tilt is a step of blue; which of the two skies, how high the sun
//    stands and how thick its glitter lies are a place on the page (the row there, uAftK*): nothing of it follows
//    the scroll. The sun itself is not drawn: the sky is paler in the columns toward it (uAftGlow) and its glitter
//    stands on the facets that turn it to the eye, few while it is high and more as it comes down. (Drawn: the
//    sun's bearing. The camera faces east and the afternoon's sun is behind it; its light is kept in the rail's
//    column, where the room's sky had it, at its real height.)
//    Type on the afternoon's water is dark: behind words there it is the water's darkest things that are lifted,
//    with the same soft knee turned over (DARK_KNEE, DARK_FLOOR). Where the light is arriving, between the two
//    shares uAftInk of the stretch, the water is too bright for the pale ink and not yet bright enough for the dark:
//    a block of the rail is away while that passes under it, and the water behind it is left as it is.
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
/** on the afternoon's water, under dark ink: the luminance below which the water is lifted behind words, and the
 *  floor it is lifted toward (the dark inks hold 4.5:1 from 0.21) */
export const DARK_KNEE = 0.285, DARK_FLOOR = 0.228;
/** The afternoon's sky as the water gives it back (by eye, against the room's own sky pane of October 6): flat
 *  water gives back the sky AFT_FLAT degrees up; a degree of a facet's tilt is AFT_WIDE degrees of sky. */
export const AFT_FLAT = 22, AFT_WIDE = 6.5;
/** The afternoon's glitter (drawn, by eye): a facet of the smallest ripple sparks where it stands steeper than a
 *  threshold, in units of that ripple's own rms: AFT_SPARK_HIGH with the sun 44 degrees up (about one facet in two
 *  hundred), AFT_SPARK_LOW with it 13 up (about one in twenty-five). */
export const AFT_SPARK_HIGH = 2.6, AFT_SPARK_LOW = 1.75;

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
uniform vec4 uAft;          // the afternoon: its light arrives from page y .x to .y (CSS px); .z: 1 where there is one
uniform vec2 uAftInk;       // the shares of that stretch between which pale ink gives way to dark behind words
uniform vec4 uAftKy;        // four places down the page (CSS px), in order ...
uniform vec4 uAftKalt;      // ... the sun's height at each, degrees ...
uniform vec4 uAftKx;        // ... and the column of the window its light stands in (CSS px)
uniform vec3 uAftSkyHi[5];  // the afternoon's sky 58, 30, 14, 6 and 0 degrees up, the sun uAftGeo.x degrees up (linear)
uniform vec3 uAftSkyLo[5];  // and the sun uAftGeo.y degrees up
uniform vec2 uAftGeo;
uniform vec3 uAftAura[3];   // the sky toward the sun, the sun 38, 25 and 13 degrees up (linear)
uniform vec3 uAftCore[2];   // the sun's own light, 30 and 13 degrees up (linear)
uniform vec2 uAftGlow;      // how far to either side the sky toward the sun is at half its strength (CSS px), how much of it
uniform float uCanvasTop;   // the canvas's top on the page (CSS px): it rides the page
uniform float uScroll;      // the window's top on the page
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
const float DARK_KNEE = ${fl(DARK_KNEE)}, DARK_FLOOR = ${fl(DARK_FLOOR)};
const float AFT_FLAT = ${fl(AFT_FLAT)}, AFT_WIDE = ${fl(AFT_WIDE)}, AFT_SPARK_HIGH = ${fl(AFT_SPARK_HIGH)}, AFT_SPARK_LOW = ${fl(AFT_SPARK_LOW)};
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
//
// The afternoon is the same surface under another sky (the header's note): from where its light begins to arrive
// the facet gives back the sky of 27 April by the height it looks to, and the ridge sunlit and hazy.
const vec2 WAVE_SPAN = vec2(${fl(WAVE_NX * WAVE_AX)}, ${fl(WAVE_NY * WAVE_AY)});
vec3 camRight, camFwd;
// the afternoon at this place on the page (main() sets them): how far down the stretch its light arrives over, how
// much of the sky's blue is in what the water gives back, how far the ridge has come out of its shade, how much of
// the sky the water gives back, the sun's height there (degrees) and the column its light stands in
float aftT, aftBlue, aftHaze, aftBody, aftAlt, aftX;
float ss(float t) { t = clamp(t, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// a value along four places down the page
float knot(vec4 ky, vec4 kv, float y) {
  float v = mix(kv.x, kv.y, clamp((y - ky.x) / max(ky.y - ky.x, 1.0), 0.0, 1.0));
  v = mix(v, kv.z, clamp((y - ky.y) / max(ky.z - ky.y, 1.0), 0.0, 1.0));
  return mix(v, kv.w, clamp((y - ky.z) / max(ky.w - ky.z, 1.0), 0.0, 1.0));
}
// the afternoon's sky e degrees up: its five heights, mixed as the room's own sky mixes them, between its two
// measured hours by m
vec3 aftSky(float e, float m) {
  vec3 c = mix(uAftSkyHi[0], uAftSkyLo[0], m);
  c = mix(c, mix(uAftSkyHi[1], uAftSkyLo[1], m), ss((58.0 - e) / 28.0));
  c = mix(c, mix(uAftSkyHi[2], uAftSkyLo[2], m), ss((30.0 - e) / 16.0));
  c = mix(c, mix(uAftSkyHi[3], uAftSkyLo[3], m), ss((14.0 - e) / 8.0));
  return mix(c, mix(uAftSkyHi[4], uAftSkyLo[4], m), ss((6.0 - e) / 6.0));
}
// the baked ripple k times its size, turned by (c, s), carried down the wind at speed px/s: its slope, turned back
vec2 lakeWave(vec2 q, float c, float s, float k, float speed, vec2 off) {
  vec2 r = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vec2 g = textureLod(uWaves, vec2(r.x - uT * speed, r.y) / (k * WAVE_SPAN) + off, 0.0).rg;
  return vec2(c * g.x + s * g.y, c * g.y - s * g.x);
}
// what a facet of the water gives back: slope (x right, y toward the eye), on the eye's line fw (level), rt to its
// right, in the column px of the page
vec3 lakeLight(vec2 slope, vec3 fw, vec3 rt, float px, out vec3 R) {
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
  vec3 ridge = uLakeRidge * mix(0.5, 1.0, smoothstep(-0.05, uLakeSky.x, R.y));
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
  if (aftBlue > 0.0) {
    // The afternoon. The sky of 27 April at the height the facet looks to, drawn wider about the eye's own line:
    // flat water gives back the sky AFT_FLAT degrees up, a facet that leans toward the eye the deeper blue higher
    // up, one that leans away the paler sky low down.
    float m = clamp((uAftGeo.x - aftAlt) / max(uAftGeo.x - uAftGeo.y, 0.01), 0.0, 1.0);
    float e = AFT_FLAT + AFT_WIDE * (degrees(asin(clamp(R.y, -1.0, 1.0))) - degrees(asin(uLakeSky.z)));
    vec3 skyA = aftSky(e, m);
    // (paler in the columns toward the sun, and more so as the sun comes down to where the water looks; it falls
    // away to either side on a long tail, so the paler column has no edge to find)
    float dx = (px - aftX) / uAftGlow.x;
    float glow = uAftGlow.y / (1.0 + dx * dx) * mix(0.62, 1.0, 1.0 - ss((aftAlt - 13.0) / 31.0));
    vec3 aura = aftAlt > 25.0 ? mix(uAftAura[1], uAftAura[0], clamp((aftAlt - 25.0) / 13.0, 0.0, 1.0)) : mix(uAftAura[2], uAftAura[1], clamp((aftAlt - 13.0) / 12.0, 0.0, 1.0));
    skyA = mix(skyA, aura, glow);
    // (under the far skyline the ridge stands in the afternoon's sun, behind its haze: the low sky's own pale blue
    // along its top, a little deeper lower down, where there is less haze before it: so the ripple shows in a lane too)
    vec3 hazeA = mix(aftSky(5.0 + clamp(-0.5 * (e - AFT_FLAT), 0.0, 11.0), m), aura, glow);
    sky = mix(sky, skyA, aftBlue);
    ridge = mix(ridge, hazeA, aftHaze);
    // (and the water at this slant, far out, is a mirror: all of the sky, not Fresnel's quarter of it)
    F = mix(F, 1.0, aftBody);
  }
  return mix(uLakeDeep, mix(ridge, sky, open), F);
}
// gut: 1 between two photographs (a gutter), 0 in open water. glit: the dawn sun's glitter, to be laid over
// everything; glitA: the afternoon sun's.
vec3 surface(vec2 pp, float gut, out vec3 glit, out vec3 glitA) {
  glit = vec3(0.0);
  glitA = vec3(0.0);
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
  vec3 col = lakeLight(slope, fw, rt, pp.x, R);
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
  if (uSunVis > 0.001 || aftBody > 0.001) {
    vec2 f1 = lakeWave(q, 0.9903, 0.1392, 0.61, 31.0, vec2(0.29, 0.47));
    vec2 f2 = lakeWave(q, 0.9962, -0.0872, 0.47, 37.0, vec2(0.83, 0.19));
    if (uSunVis > 0.001 && aftT < 0.25) {
      vec2 fsw = (f1 + f2) * (0.0095 * (0.4 + 0.6 * paw) * quiet * uLake.w);
      vec2 fs = slope + D * fsw.x + Dp * fsw.y;
      vec3 Rg = reflect(fw * uLakeSky.w - vec3(0.0, uLakeSky.z, 0.0), normalize(vec3(0.0, 1.0, 0.0) - rt * fs.x + fw * fs.y));
      float cs = max(dot(Rg, uSun), 0.0);
      // (the dawn's sun is gone from the water a quarter of the way into the afternoon's light)
      glit = uSunCol * uSunVis * (pow(cs, 7000.0) * 4.0 * (0.55 + 0.45 * smoothstep(0.34, 0.6, gust)) + pow(cs, 420.0) * 0.04) * (1.0 - ss(aftT / 0.25));
    }
    // The afternoon's sun, in the columns that look toward it. It stands high over the line the eye looks along,
    // so only the steepest of the smallest facets turn it to the eye: a spark here and there, more where a catspaw
    // ruffles the water. As it comes down, row by row, less steep ones do, and the sparks thicken. They thin out
    // to either side of its column, and are never a sheet.
    if (aftBody > 0.001) {
      float steep = (f1.x + f2.x) * 0.72 * (0.62 + 0.38 * paw) * mix(1.0, 0.8, gut);
      float side = (pp.x - aftX + (f1.y - f2.y) * 26.0) / (0.72 * uAftGlow.x);
      float need = mix(AFT_SPARK_LOW, AFT_SPARK_HIGH, clamp((aftAlt - 13.0) / 31.0, 0.0, 1.0)) + 1.15 * side * side;
      vec3 core = mix(uAftCore[1], uAftCore[0], clamp((aftAlt - 13.0) / 17.0, 0.0, 1.0));
      glitA = core * (aftBody * 2.6 * smoothstep(need, need + 0.34, steep));
    }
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
  // the afternoon here: its light arrives down the stretch uAft.xy, the sky's blue first, then the sky whole
  aftT = uAft.z > 0.5 ? clamp((pp.y - uAft.x) / max(uAft.y - uAft.x, 1.0), 0.0, 1.0) : 0.0;
  // (The blue is in over the first third: brighter water still in the dawn's colours would be grey. The ridge comes
  // out of its shade over the first half, so the dark lines of the dawn's ripple lighten before the whole does. How
  // much of the sky is given back rises from the start and eases in at the end, so the water's brightness climbs
  // at an even pace down the whole stretch; it sets out gently, over the first px, so no line stands where it
  // begins.)
  aftBlue = ss(aftT / 0.35);
  aftHaze = ss(aftT / 0.45);
  float lead = aftT * aftT / (aftT + 0.02);
  aftBody = min(1.0, (1.0 - pow(1.0 - min(lead, 1.0), 1.7)) * 1.0015);
  aftAlt = knot(uAftKy, uAftKalt, pp.y);
  aftX = knot(uAftKy, uAftKx, pp.y);
  vec3 glit, glitA;
  vec3 col = surface(pp, gut, glit, glitA);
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
  // (The afternoon's stands in the rail's own column, and is many sparks once the sun is low: thinned round the
  // rail's lines as a box, the strip of it left beside them would be a bright bar. It begins under the rail's
  // lines instead, the whole width of its column, and comes in down the same feather.)
  float railK = uRailBox.x > 0.0 ? uRailBox.w * (1.0 - smoothstep(10.0, uRailBox.z, max(wp.y - uRailBox.y, 0.0))) : 0.0;
  col += glitA * (1.0 - max(wordK, railK));
  if (wordK > 0.0) {
    float L = lum(col);
    float Lc = L <= WORD_KNEE ? L : WORD_KNEE + (WORD_TOP - WORD_KNEE) * (1.0 - exp(-(L - WORD_KNEE) / (WORD_TOP - WORD_KNEE)));
    // On the afternoon's water the ink is dark, and it is the darkest things that are lifted: the same knee, turned
    // over. Where the light is arriving (between the two shares uAftInk of its stretch) the water is too bright for
    // the one ink and not yet bright enough for the other: the blocks of the rail are away while that passes under
    // them, so there the water is left as it is, the one knee let go over the first third of the way between and
    // the other taken up over the last third.
    if (aftT > uAftInk.x) {
      float way = (aftT - uAftInk.x) / (uAftInk.y - uAftInk.x);
      float Ld = L >= DARK_KNEE ? L : DARK_KNEE - (DARK_KNEE - DARK_FLOOR) * (1.0 - exp(-(DARK_KNEE - L) / (DARK_KNEE - DARK_FLOOR)));
      Lc = mix(mix(Lc, L, ss(way / 0.34)), Ld, ss((way - 0.66) / 0.34));
    }
    col *= mix(1.0, Lc / max(L, 1e-4), wordK);
  }
  // a soft shoulder over the brightest light (the sun's glitter), so nothing burns out flat. (The afternoon's sky is
  // itself as bright as the dawn's glitter: there the shoulder stands higher, so its blue is given back whole.)
  float sh = mix(0.78, 0.95, aftBody), top = mix(0.98, 1.0, aftBody);
  col = mix(col, sh + (top - sh) * (1.0 - exp(-(col - sh) / (top - sh))), step(sh, col));
  vec3 s8 = toSrgb(col);
  s8 += (hash(gl_FragCoord.xy + fract(uT)) - 0.5) / 255.0;
  o = vec4(s8, 1.0);
}`;
