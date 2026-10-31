// The lake's shader (lab/_high-places-dawn.ts): one fragment shader for the water of the lake, from the foot of the
// Sixty-eight frames photograph through February and on under the afternoon of 27 April to Meteora's haze. The
// camera stands where Jack stood in the lake on 28 April 2025, 5 ft over the water, looking east across it and down
// at the water in front of him; the page is the lake's surface at that slant and the canvas rides the page. Nothing
// of the far shore is drawn: the view across the lake is his photograph, which stands at the water's head.
//
//  - The water (surface()): fine ripple where the wind is on it, in patches with glassy lanes between, over level
//    bands of tone; lit only by what it gives back: the dawn sky over the record's skyline, the far ridge's shade
//    under it, by the facet's tilt and Fresnel's law. Its crests are short, broken and never evenly spaced, after
//    the water in his own frames (Jack, October 7, 2026, likened the field before this one to wood grain).
//  - Its head: under the photograph's foot the water is the photograph's own reflection carried on (uHeadTex: the
//    image the pipeline computes for it, lab/_high-places-reflect-data.ts), column for column and row for row at
//    the photograph's scale and place, until the mirrored picture has run out; then it gives way to the lake's own
//    light over a screen. It is water: each facet gives the picture back from a little up, down or to one side of
//    where flat water would, by its tilt, and the steepest give back the lake's own light. At the foot there is
//    no ripple and every pixel is the image's own; the ripple comes up through the reflection and is the lake's
//    own by the time the reflection has gone (the note over the head's block in surface()).
//  - What the visitor stirs (components/room/water-sim.ts, on the lake's own plane) is the same surface: it tilts
//    the same facets, and the ripple lies on it. The ripple is read where the stirred water under each pixel was at
//    rest, so its crests bend and bunch round a ring or a wake and close back as the water settles (as he asked, ripple and wake act as a single surface). In the head it is one water with the
//    photograph's above the foot (lab/_high-places-reflect-glsl.ts): the reflection is shown there as the
//    photograph's own water shows it, by the same look-up from the same numbers, from the first row under the foot,
//    so a wake that crosses the foot is one wake; that way of showing it is handed over to the lake's own as the
//    reflection gives way.
//  - February: the same water, darker and bluer under the dark frames (uDark), and quieter.
//  - The sun's glitter, wherever the sun is on the water (the dawn's from the minute it clears the ridge, uSunVis;
//    the afternoon's from where that light arrives): sparks on the smallest facets over the whole width, thickest in
//    the column the sun stands in and thinning steadily away from it, many where a catspaw ruffles the water and
//    none in a glassy lane, none close to a photograph or behind words. Under the dawn's sun, besides, its own path
//    on the water, where the facets turn its disc to the eye.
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
//    sun's bearing. The camera faces east and the afternoon's sun is behind it; its light is kept toward the rail's
//    column, where the room's sky had it, at its real height.) A steep face that leans toward the eye, of the
//    ripple in a catspaw or of a wake, shows a little of the lake's own depth through the sky: that is what a wake
//    is seen by on water as bright as this.
//  - The evening (uEve and its two tables): from a window above #sunset to the dusk's stage the same water gives
//    back the evening of 27 April by its place on the page. What a facet gives back is read from a small table the
//    room makes from its record (uEveSky: across the window, down the stretch, and by how the facet leans: the sky
//    lower down and toward the sun, the sky flat water looks to, the sky higher up), so the gold, the pink of the
//    last light and the blue of blue hour are the room's own colours by the room's own rule, and the last rows are
//    the dusk stage's own top row. Row by row (uEveRow) the room also says the sun's own light and how thick its
//    glitter lies, the column it stands in and how narrow its road is, how much wind is left on the water (none
//    under the alpenglow photograph: glass) and how far the dark ink's knee still holds behind words.
//    Type on the afternoon's water is dark: behind words there it is the water's darkest things that are lifted,
//    with the same soft knee turned over (DARK_KNEE, DARK_FLOOR). Where the light is arriving, between the two
//    shares uAftInk of the stretch, the water is too bright for the pale ink and not yet bright enough for the dark:
//    a block of the rail is away while that passes under it, and the water behind it is left as it is.
import { WATER_SIM_GLSL } from '../../components/room/water-sim';
import { REFLECT } from './_high-places-reflect-data';
import { ONE_WATER_GLSL } from './_high-places-reflect-glsl';

export const MAX_RECTS = 24;
/** The lake's baked field of ripple (bakeLakeWaves() in _high-places-dawn.ts): texels down the wind and across it,
 *  and the water's px a texel each way. Down the wind a texel is half a CSS px of the page (the page shows the water
 *  foreshortened); across it the crests are short and of every length, so a texel is 4 px. One tile is about 1030 px
 *  of the page down and 2050 across, and it is read at two sizes, a few degrees apart, under catspaws that are not
 *  the tile's: nothing repeats within a window. It has WAVE_LEVELS levels, each half the one before, for a canvas
 *  with fewer px than the field has texels (a screen at 1x, the governor's lower tiers). */
export const WAVE_NX = 2048, WAVE_NY = 512;
export const WAVE_AX = 2.8, WAVE_AY = 4;
export const WAVE_LEVELS = 4;
/** Where the wind is on the water (drawn, by eye, against the water in DSC_7654 and DSC_7639: ruffled patches with
 *  glassy lanes between them). Two slow noises, level bands a thousand px long and patches a few hundred px across,
 *  make one number, about a half; the ripple stands at PAW_CALM of itself where that is under PAW[0] (a tenth of
 *  the water) and whole where it is over PAW[1] (a third of it). Under February's dark frames it stands at
 *  DARK_HUSH of itself: dusk water is quieter. */
export const PAW = [0.36, 0.54], PAW_CALM = 0.14;
export const DARK_HUSH = 0.72;
/** The ripple's crests are peaked (drawn, after his frames: short dark dashes on plain silver, not a sine of tone).
 *  A facet's slope, s in units of the field's rms, is shown as s * s^2 / (s^2 + RIP_PEAK^2), times RIP_GAIN (which
 *  keeps the rms at one unit): the steep part of a crest keeps its slope, and the third of the water that stands
 *  under a quarter of the rms is all but flat, so a crest shows only as far as it is steep and no two are the same
 *  length. */
export const RIP_PEAK = 1.0, RIP_GAIN = 1.58;
/** The ripple rides what the visitor stirs (drawn, by eye): the water under a ring's face is carried along it, and
 *  the ripple with it, RIDE px of the water's own plane for a slope of one, so the ripple's crests bend and bunch
 *  round a ring and close back as it passes; on a crest of the stirred water the ripple is steeper and in a trough
 *  flatter, RIDE_BUNCH of itself for a px of height (never less than RIDE_LOW of itself or more than RIDE_HIGH).
 *  On the afternoon's water (where a degree of tilt is a step of blue, and on the dawn's the whole way from ridge to
 *  sky) the stirred slope turns the light AFT_STIR times as far as on the dawn's and the ripple stands at AFT_RIPPLE
 *  of itself; and a face that leans toward the eye by more than AFT_FACE[0] (radians: the ripple's own slope and
 *  the stirred water's, together) shows the lake's own depth through the sky it gives back, at most AFT_FACE_DEEP
 *  of it from AFT_FACE[1]. */
export const RIDE = 130, RIDE_BUNCH = 0.5, RIDE_LOW = 0.45, RIDE_HIGH = 1.9;
export const AFT_STIR = 1.7, AFT_FACE = [0.012, 0.07], AFT_FACE_DEEP = 0.5, AFT_RIPPLE = 1.25;
/** The lake's head (drawn, by eye, against the photograph above it; the block in surface()). Shares "of a screen"
 *  are of the window's height, measured down from where the reflection is complete.
 *  The ripple: none at the photograph's foot, HEAD_CALM of the lake's own where the reflection is complete, all of
 *  it HEAD_ROUGH of a screen under that.
 *  The picture in a facet: a radian of tilt gives it back from HEAD_UP[0] widths of the picture up or down and
 *  HEAD_SIDE[0] to one side on the reflection, and from further (HEAD_UP[1], HEAD_SIDE[1]) by HEAD_FAR of a screen
 *  down the give-way, where the water is nearer the eye. A long slow sway moves it sideways too, up to HEAD_SWAY
 *  widths at the ripple's full strength (its bends HEAD_SWAY_AT px across and down).
 *  What the visitor stirs: from the photograph's foot down to where the reflection is complete it is shown exactly
 *  as the photograph's own water shows it above the foot (the shared look-up, lab/_high-places-reflect-glsl.ts:
 *  nothing may break along the foot, and nothing tapers there); over HEAD_HAND of a screen under that it is handed
 *  over to the lake's own way, which moves the picture HEAD_STIR widths a radian.
 *  Which facets give it back: all of them down to where it is complete. Under that a flat facet has half of it
 *  HEAD_TAIL of a screen past where the mirrored picture ran out (by the place the facet looks to, so one that
 *  leans away keeps it longer), the steepest go first (HEAD_STEEP: the steepness, in the ripple's rms, a facet may
 *  have and still give it back where the give-way begins; that allowance falls away over HEAD_GONE of a screen),
 *  and from HEAD_END of a screen the last of it goes, so that a screen down the water is the lake's own. A steep face of what the
 *  visitor stirs (a slope from HEAD_WAKE[0] to HEAD_WAKE[1], radians) gives back the lake's own light, in the
 *  lake's own way of showing it (so not at all above where the reflection is complete).
 *  Its light: whole on the photograph's glass; half way to what the lake's own water gives back of anything
 *  (Fresnel's share at this slant, over the lake's own colour) HEAD_DIM of a screen under where it is complete. */
export const HEAD_CALM = 0.3, HEAD_ROUGH = 0.8;
export const HEAD_UP = [1.2, 6], HEAD_SIDE = [1.6, 4], HEAD_FAR = 0.3;
export const HEAD_SWAY = 0.015, HEAD_SWAY_AT = [2600, 1100];
export const HEAD_STIR = 0.35, HEAD_HAND = 0.5, HEAD_WAKE = [0.035, 0.085];
export const HEAD_TAIL = 0.3, HEAD_STEEP = 1.6, HEAD_GONE = 1.4, HEAD_END = 0.5;
export const HEAD_DIM = 0.32;
/** the linear luminance above which the water is held down behind words, and the ceiling it is pressed toward */
export const WORD_KNEE = 0.115, WORD_TOP = 0.137;
/** on the afternoon's water, under dark ink: the luminance below which the water is lifted behind words, and the
 *  floor it is lifted toward (the dark inks hold 4.5:1 from 0.21) */
export const DARK_KNEE = 0.285, DARK_FLOOR = 0.228;
/** The afternoon's sky as the water gives it back (by eye, against the room's own sky pane of October 6): flat
 *  water gives back the sky AFT_FLAT degrees up; a degree of a facet's tilt is AFT_WIDE degrees of sky. */
export const AFT_FLAT = 22, AFT_WIDE = 6.5;
/** The sun's glitter (drawn, by eye; Jack, October 7, 2026: keep the glitter, but spread it over the whole water, densest in the sun's direction and sparse elsewhere, as on water ruffled by wind). A facet of the smallest ripple sparks where it stands steeper, toward the eye, than a
 *  threshold, in units of that ripple's own rms on water the wind is fully on. In the column the sun stands in:
 *  AFT_SPARK_HIGH with the afternoon's sun 44 degrees up (about one facet in fifty), AFT_SPARK_LOW with it 13 up
 *  (about one in twelve), DAWN_SPARK for the dawn's sun. Away from that column the threshold rises at an even
 *  pace, by SPARK_FAR over SPARK_REACH window widths: sparks over the whole water, thickest toward the sun and
 *  thinning steadily to a tenth or so as many at the far side. The smallest ripple stands at SPARK_WIND of itself where the wind is fully on the water and at SPARK_CALM
 *  in a glassy lane, which is no sparks there. A face of what the visitor stirs that leans toward the eye lifts its
 *  facets by SPARK_STIR of the threshold's units for a radian (by one unit at most). No spark stands within
 *  SPARK_SHY[0] px of a photograph (as far as a photograph's hole may stand from its edge), and all of them from
 *  SPARK_SHY[1]; under February's dark frames the threshold is SPARK_DUSK higher and the sparks at
 *  SPARK_DUSK_LIGHT of their light. */
export const AFT_SPARK_HIGH = 2.3, AFT_SPARK_LOW = 1.5, DAWN_SPARK = 1.9;
export const SPARK_FAR = 1.1, SPARK_REACH = 0.9, SPARK_CALM = 0.45, SPARK_WIND = 1.1, SPARK_STIR = 22;
/** the two sizes the field is read at for the smallest facets (of its own size), and how much longer than the
 *  field's own their crests are drawn across the wind (a spark is a short dash, as in his frames) */
export const SPARK_SIZE = [1, 0.7], SPARK_LONG = [1.8, 1.4];
export const SPARK_SHY = [36, 110], SPARK_DUSK = 0.3, SPARK_DUSK_LIGHT = 0.6;
/** The ripple carried along the page's level (uCarry, lakeWave in the shader): how fast, CSS px a second; its sparks:
 *  how long one takes to come and go (s), the patches that come and go together (the water plane's units across the
 *  wind and down it, about 30 by 6 px of the page: the noise's own cells are a sixteenth to a thirty-second of its
 *  tile), and how far a spark's light rises and falls about its own (a share of it). */
export const LEVEL_V = 12, GLINT_S = 1.6, GLINT_CELL = [720, 800], GLINT_TW = 0.75;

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
uniform sampler2D uWaves;   // the lake's ripple, baked: RG its slope down the wind and across it, in units of its rms; tiles; with its levels
uniform float uWaveLod;     // the level of it a canvas px is a texel of, down the wind, at the field's own size
uniform float uSparkK;      // one over the rms of the two smallest reads' slopes down the wind, summed, at the levels they are read at
uniform sampler2D uHeadTex; // the photograph's reflection carried on under its foot (the image as stored, sRGB), with its mipmaps
uniform vec4 uHead;         // the photograph's left edge and width as shown (page CSS px), its foot (page y, as the canvas counts it), how much of the reflection is in (0: none yet)
uniform vec4 uHeadAt;       // the image's row at the lake's top, its rows a CSS px, how far under the top the reflection is complete (px), the screen it gives way over (px)
uniform vec2 uHeadTex2;     // one over the image's rows, the mip level it is read at
uniform float uOneOn;       // 1 where the head is one water with the photograph's (the shared look-up's uniforms are set)
uniform vec3 uSun;          // toward the sun (x east, y up, z north)
uniform float uSunVis;      // how much of the disc stands over the ridge
uniform vec3 uZen, uHor, uGlow, uSunCol;
uniform float uT;           // seconds
uniform float uCarry;       // 1: the ripple carried along the page's level, its sparks coming and going in place; 0: each read at its own speed (?ripple=run)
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
uniform vec4 uEve;          // the evening: its tables run from page y .x to .y (CSS px); .z: 1 where there is one; .w: the degrees of sky a whole lean is
uniform vec2 uEveN;         // the tables' columns across the window and rows down the stretch
uniform highp sampler3D uEveSky; // what a facet gives back (linear): x across the window, y down the stretch, z the lean
uniform sampler2D uEveRow;  // a row's own: the sun's light (rgb) and its glitter's threshold; its column (CSS px), the wind, the dark ink's knee, its road's reach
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
${ONE_WATER_GLSL}
const float WORD_KNEE = ${fl(WORD_KNEE)}, WORD_TOP = ${fl(WORD_TOP)};
const float DARK_KNEE = ${fl(DARK_KNEE)}, DARK_FLOOR = ${fl(DARK_FLOOR)};
// the head (the HEAD_ constants above); REFL_DONE: the row of the reflection's image at which it is complete
const float REFL_DONE = ${fl(REFLECT.complete - REFLECT.top)}, REFL_TOP = ${fl(REFLECT.top)}, REFL_W = ${fl(REFLECT.w)};
const float HEAD_CALM = ${fl(HEAD_CALM)}, HEAD_ROUGH = ${fl(HEAD_ROUGH)}, HEAD_FAR = ${fl(HEAD_FAR)};
const float HEAD_UP_0 = ${fl(HEAD_UP[0])}, HEAD_UP_1 = ${fl(HEAD_UP[1])}, HEAD_SIDE_0 = ${fl(HEAD_SIDE[0])}, HEAD_SIDE_1 = ${fl(HEAD_SIDE[1])};
const float HEAD_SWAY = ${fl(HEAD_SWAY)}, HEAD_SWAY_X = ${fl(HEAD_SWAY_AT[0])}, HEAD_SWAY_Y = ${fl(HEAD_SWAY_AT[1])};
const float HEAD_STIR = ${fl(HEAD_STIR)}, HEAD_HAND = ${fl(HEAD_HAND)}, HEAD_WAKE_0 = ${fl(HEAD_WAKE[0])}, HEAD_WAKE_1 = ${fl(HEAD_WAKE[1])};
const float HEAD_TAIL = ${fl(HEAD_TAIL)}, HEAD_STEEP = ${fl(HEAD_STEEP)}, HEAD_GONE = ${fl(HEAD_GONE)}, HEAD_END = ${fl(HEAD_END)}, HEAD_DIM = ${fl(HEAD_DIM)};
const float AFT_FLAT = ${fl(AFT_FLAT)}, AFT_WIDE = ${fl(AFT_WIDE)}, AFT_SPARK_HIGH = ${fl(AFT_SPARK_HIGH)}, AFT_SPARK_LOW = ${fl(AFT_SPARK_LOW)}, DAWN_SPARK = ${fl(DAWN_SPARK)};
const float SPARK_FAR = ${fl(SPARK_FAR)}, SPARK_REACH = ${fl(SPARK_REACH)}, SPARK_CALM = ${fl(SPARK_CALM)}, SPARK_WIND = ${fl(SPARK_WIND)}, SPARK_STIR = ${fl(SPARK_STIR)};
const float RIP_PEAK2 = ${fl(RIP_PEAK * RIP_PEAK)}, RIP_GAIN = ${fl(RIP_GAIN)};
const float SPARK_SHY_0 = ${fl(SPARK_SHY[0])}, SPARK_SHY_1 = ${fl(SPARK_SHY[1])}, SPARK_DUSK = ${fl(SPARK_DUSK)}, SPARK_DUSK_LIGHT = ${fl(SPARK_DUSK_LIGHT)};
const float PAW_0 = ${fl(PAW[0])}, PAW_1 = ${fl(PAW[1])}, PAW_CALM = ${fl(PAW_CALM)}, DARK_HUSH = ${fl(DARK_HUSH)};
const float RIDE = ${fl(RIDE)}, RIDE_BUNCH = ${fl(RIDE_BUNCH)}, RIDE_LOW = ${fl(RIDE_LOW)}, RIDE_HIGH = ${fl(RIDE_HIGH)};
const float AFT_STIR = ${fl(AFT_STIR)}, AFT_FACE_0 = ${fl(AFT_FACE[0])}, AFT_FACE_1 = ${fl(AFT_FACE[1])}, AFT_FACE_DEEP = ${fl(AFT_FACE_DEEP)}, AFT_RIPPLE = ${fl(AFT_RIPPLE)};
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// The lake, riding the page (pp: page CSS px): water seen at a slant from 5 ft up.
//
// Its surface is a field of fine ripple with a wide, continuous spectrum, baked once (bakeLakeWaves() in
// _high-places-dawn.ts): waves of many lengths heading every way within half a right angle or so of downwind, as a
// breeze lays them. It is read at two sizes, fifteen degrees apart, and carried as one along the page's level, slowly
// (lakeWave says why not each down the wind at its own speed, as until October 29, 2026). It lies on the water's own plane,
// which the page shows foreshortened (uLake.z of its height): on the page the crests are 3 to 6 px apart and never
// evenly, each a dash some tens of px long, a couple of degrees off level, no two parallel. Its crests are peaked
// (RIP_PEAK): a crest shows only as far as it is steep, so it is broken, and the water between two crests is flat.
// Where the wind is on the water changes slowly, in patches and lanes (catspaws) that drift down the wind: the
// ripple stands whole in a ruffled patch and all but nothing in a glassy lane.
//
// Under the ripple a long, low swell: level bands a few hundred px through and thousands long, drifting slowly.
// With the catspaws it is what makes the broad tone. Flat water gives back the bright sky just over the ridge: a
// silver lane. Where the ripple stands, the facets that lean away give back the ridge instead, as fine dark dashes,
// so a ruffled patch is darker by its dashes and never by a shade. Where the swell leans away, more of the ridge
// is given back, and the ripple shows light on it.
//
// Its light is what it gives back, by the facet's tilt, and nothing is shaded like a relief: the eye's line down to
// the water (uLakeSky.zw) is mirrored off the facet; above the far ridge's skyline (the record's, from where he
// stood) that is the dawn sky, and under it the ridge in its own shade. How much of either: Fresnel's law for
// water, over the lake's own green-black.
//
// What the visitor stirs is the same surface. It tilts the same facets, and the ripple lies on it: the ripple under
// a pixel is read where that water was before it was stirred (the note in surface()), so a ring bends the crests it
// crosses and they close behind it.
//
// The afternoon is the same surface under another sky (the header's note): from where its light begins to arrive
// the facet gives back the sky of 27 April by the height it looks to, and the ridge sunlit and hazy.
const vec2 WAVE_SPAN = vec2(${fl(WAVE_NX * WAVE_AX)}, ${fl(WAVE_NY * WAVE_AY)});
// (uCarry 1) how fast the ripple is carried along the page's level, CSS px a second; and its sparks: how long one takes
// to come and go, s, the size of the water's patches that come and go together (plane units across the wind and down
// it: about 30 by 6 px of the page), and how far a spark's light rises and falls about its own
const float LEVEL_V = ${fl(LEVEL_V)};
const float GLINT_S = ${fl(GLINT_S)};
const vec2 GLINT_CELL = vec2(${fl(GLINT_CELL[0])}, ${fl(GLINT_CELL[1])});
const float GLINT_TW = ${fl(GLINT_TW)};
vec3 camRight, camFwd;
// the afternoon at this place on the page (main() sets them): how far down the stretch its light arrives over, how
// much of the sky's blue is in what the water gives back, how far the ridge has come out of its shade, how much of
// the sky the water gives back, the sun's height there (degrees) and the column its light stands in
float aftT, aftBlue, aftHaze, aftBody, aftAlt, aftX;
// the share of anything a facet gives back (lakeLight() sets it), and how much of this pixel is the photograph's
// reflection at its whole light (surface() sets it: 1 at the photograph's foot)
float lakeF, headGlass;
// how far this pixel is from the nearest photograph (CSS px; main() sets it), and how much of the lake's own depth a
// steep face that leans toward the eye shows through the afternoon's sky (surface() sets it)
float photoD, aftFace;
// the evening at this place on the page (main() sets them): 1 where its tables are the water's light, the row's place
// down them, and the row's own (uEveRow)
float eveOn, eveV, eveNeed, eveWind, eveInk, eveReach;
vec3 eveCore;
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
// the baked ripple k times its size, turned by (c, s), carried down the wind at speed px/s: its slope, turned back.
// (Read at the level of the field a canvas px is a texel of, less a half: a level too coarse softens the finest
// crests more than a canvas at 1x can spare, and the field holds little that is finer than two of its texels.)
// How it moves (uCarry). Before October 29, 2026 (?ripple=run) each read was carried down its own heading at its own
// speed. Two reads whose crests lie a few degrees apart then beat into fringes that run along them many times faster
// than either moves, and a spark, which stands where the two smallest reads' crests meet, ran along its dash with them;
// and a crest of the smallest ripple, a px or less through and a degree or two off level, carried up or down the page a
// fraction of a px a frame, lit px that ran along it at that over the tangent of its slant. On the afternoon's water,
// where a degree of tilt is several degrees of sky, its white and blue lines were seen to twitch from side to side
// (Jack, October 29: they jittered hard sideways and did not read as water, even with the page at rest). Now (uCarry 1) the ripple is read in place and its place is carried
// along the page's level as one (surface(), LEVEL_V), so a crest and a spark move only as the water moves; what keeps
// the water alive is its catspaws and swell, which drift through it as before, and the sparks, which come and go where
// they stand (surface()).
vec2 lakeWave(vec2 q, float c, float s, float k, float speed, vec2 off) {
  vec2 r = vec2(c * q.x - s * q.y - uT * speed * (1.0 - uCarry), s * q.x + c * q.y);
  vec2 g = textureLod(uWaves, r / (k * WAVE_SPAN) + off, uWaveLod - log2(k) - 0.5).rg;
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
    if (eveOn > 0.5) {
      // The evening: the room's own table, by where the facet's tilt looks (the same widening as the afternoon's).
      float lean = clamp(AFT_WIDE * (degrees(asin(clamp(R.y, -1.0, 1.0))) - degrees(asin(uLakeSky.z))) / uEve.w, -1.0, 1.0);
      vec3 c = texture(uEveSky, vec3((clamp(px / uVW, 0.0, 1.0) * (uEveN.x - 1.0) + 0.5) / uEveN.x, (eveV * (uEveN.y - 1.0) + 0.5) / uEveN.y, 0.5 + lean / 3.0)).rgb;
      lakeF = 1.0 - aftFace;
      return mix(uLakeDeep, c, lakeF);
    }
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
    // (but for a steep face that leans toward the eye, of the ripple or of what the visitor stirs: the eye looks into
    // it, and some of what it shows is the lake's own depth, as the near face of a wake, or of a ripple in a catspaw,
    // is darker than the sky on the water round it)
    F *= 1.0 - aftFace * aftBody;
  }
  lakeF = F;
  return mix(uLakeDeep, mix(ridge, sky, open), F);
}
// gut: 1 between two photographs (a gutter), 0 in open water. glit: the dawn sun's glitter, to be laid over
// everything; glitA: the afternoon sun's.
vec3 surface(vec2 pp, float gut, out vec3 glit, out vec3 glitA) {
  glit = vec3(0.0);
  glitA = vec3(0.0);
  // the head: at the photograph's foot the water is the photograph's glass; the lake's own play comes up through the
  // reflection and is whole by the time that has gone (gw: 0 where the reflection is complete, 1 a screen under it)
  float dy = pp.y - uHead.z, dh = max(dy, 0.0);
  float gw = (dh - uHeadAt.z) / uHeadAt.w;
  float live = mix(1.0, gw < 0.0 ? HEAD_CALM * ss(dh / uHeadAt.z) : mix(HEAD_CALM, 1.0, ss(gw / HEAD_ROUGH)), uHead.w);
  // (the evening's wind: it drops out of the water under the alpenglow photograph, ripple, swell and sparks alike)
  if (eveOn > 0.5) live *= eveWind;
  float quiet = live * mix(1.0, 0.45, gut);
  // What the visitor stirs, first: the ripple lies on it.
  vec4 s = waterSim(vec2(pp.x, pp.y / uFore));
  vec2 simSlope = s.xy * uSimK;
  // (pressed toward a ceiling, as the sea's: the faint far rings stay readable, and the steepest face of a splash
  // or a wake turns the light about as far as from sky to ridge and no further, so it is never a hard band)
  simSlope /= 1.0 + length(simSlope) / 0.09;
  // The water under this pixel was somewhere else before it was stirred: a ring carries the water on its faces along
  // with it, and the ripple that lies on that water. So the ripple, its catspaws and its swell are read where this
  // water was at rest (pr), and the ripple stands steeper on a crest of the stirred water, where it is bunched, and
  // flatter in a trough. Round a ring the crests bend, close up and part, and as the ring dies they are back where
  // they were. (ride: how much of that. In the head, down to where the reflection is complete, the picture is
  // looked up through the stirred surface the photograph's own way and the ripple under it is left where it lies;
  // the lake's own way comes in under that, over the same HEAD_HAND of a screen.)
  float ride = mix(1.0, ss(gw / HEAD_HAND), uHead.w);
  vec2 pr = pp - vec2(simSlope.x, simSlope.y * uFore) * (RIDE * ride);
  float bunch = clamp(1.0 + s.z * RIDE_BUNCH * ride, RIDE_LOW, RIDE_HIGH);
  // the water's plane under it (px across, px toward the eye), and the wind's frame on it (down it, across)
  vec2 W = vec2(pr.x, pr.y / uLake.z);
  vec2 D = uLake.xy, Dp = vec2(-D.y, D.x);
  vec2 q = vec2(dot(W, D), dot(W, Dp));
  // (the ripple's own place, carried along the page's level the way the wind leans across the page: uCarry)
  vec2 qr = q - uT * LEVEL_V * uCarry * (D.x < 0.0 ? -1.0 : 1.0) * vec2(D.x, Dp.x);
  // the swell's level bands (0..1, about a half), a little bowed so no band's edge is a ruled line
  float bow = (textureLod(uNoise, vec2(q.y / 5200.0, q.x / 90000.0) + vec2(0.37, 0.11), 0.0).r - 0.5) * 520.0;
  float t1 = textureLod(uNoise, vec2((q.x + bow - uT * 7.0) / 30000.0, q.y / 60000.0) + vec2(0.13, 0.57), 0.0).r;
  float t2 = textureLod(uNoise, vec2((q.x + bow * 0.5 - uT * 12.0) / 14000.0, q.y / 34000.0) + vec2(0.71, 0.29), 0.0).a;
  float tone = t1 * 0.7 + t2 * 0.3;
  // catspaws: where the wind is on the water and where it is not. Long level bands and, across them, patches a few
  // hundred px wide, each drifting down the wind at its own pace: a ruffled patch, a glassy lane, and every strength
  // between. They change how high the ripple stands, never where its crests are.
  // (bowed as the swell's bands are, each its own way, so the edge of a patch is never a level line)
  float gust = textureLod(uNoise, vec2((q.x - bow * 1.2 - uT * 34.0) / 7400.0, q.y / 9000.0) + vec2(0.41, 0.83), 0.0).a;
  float patchy = textureLod(uNoise, vec2((q.x + bow * 0.7 - uT * 23.0) / 6200.0, q.y / 5200.0) + vec2(0.07, 0.31), 0.0).r;
  float wind = smoothstep(PAW_0, PAW_1, gust * 0.5 + patchy * 0.5);
  float paw = mix(PAW_CALM, 1.0, wind);
  // under February's dark frames (the same water, darker and bluer: below) it is quieter too
  float dark = smoothstep(uDark.x, uDark.y, pp.y) * (1.0 - smoothstep(uDark.z, uDark.w, pp.y));
  // the ripple at two sizes, fifteen degrees apart on the water (on the page its crests are 3 to 4 px apart in the
  // one and 4 to 6 in the other, and the two cross at a few degrees)
  vec2 m1 = lakeWave(qr, 1.0, 0.0, 1.0, 18.0, vec2(0.0));
  vec2 m2 = lakeWave(qr, 0.9659, 0.2588, 1.4, 30.0, vec2(0.37, 0.61));
  vec2 rip = m1 * 0.82 + m2 * 0.57;
  // (its crests peaked: the constants' note)
  float rr = dot(rip, rip);
  rip *= RIP_GAIN * rr / (rr + RIP_PEAK2);
  vec2 sw = rip * (uRipple.x * paw * quiet * uLake.w * bunch * mix(1.0, DARK_HUSH, dark) * mix(1.0, AFT_RIPPLE, aftBody));
  // (x right, y toward the eye)
  vec2 slope = D * sw.x + Dp * sw.y;
  // (how far the ripple's own facet and the stirred water's lean toward the eye, for the afternoon's light)
  float lean = -(slope.y + simSlope.y * ride);
  slope.y -= (tone - 0.5) * uRipple.y * quiet;
  // what the visitor stirs tilts the same facets (further on the afternoon's water: the constants' note)
  vec2 stir = simSlope * (uRipple.w * mix(1.0, AFT_STIR, aftBody));
  slope += stir;
  aftFace = AFT_FACE_DEEP * smoothstep(AFT_FACE_0, AFT_FACE_1, lean);
  // the light: this column of the page looks where the dawn's view looks there
  vec3 fw = normalize(camRight * ((pp.x - uVW * 0.5) / uCam.y) + camFwd);
  vec3 rt = vec3(fw.z, 0.0, -fw.x);
  vec3 R;
  vec3 col = lakeLight(slope, fw, rt, pp.x, R);
  // The head: the photograph's reflection, carried on. Flat water gives the image back column for column and row
  // for row where the photograph would have had it (at the foot, where nothing is tilted, every pixel is the
  // image's own: no light of the lake's, no shoulder). A facet gives it back from where its tilt looks: one that
  // leans away, from higher up the picture (nearer the shore); one that leans toward the eye, from lower down; to
  // one side the same, and a long slow sway bends the streaks as a swell does. Down to where the mirrored picture
  // has run out every facet gives it back. Under that it goes by the place each facet looks to: the further past
  // the picture's end, the less of it (so it ends in a fringe the ripple and the sway draw, never on a row of the
  // page), the steepest facets first, and what they give back instead is the lake's own light, by the same tilt.
  // Its light is whole on the photograph's glass and comes down to the share water at this slant gives back of
  // anything (the facet's own: Fresnel's), over the lake's own colour, so the last of it is its colours in the
  // lake's light.
  // What the visitor stirs: down to where the reflection is complete the picture is looked up through the stirred
  // surface exactly as the photograph's own water above the foot looks it up (oneTilt, oneLook: the same mean
  // slope over the pixel, the same reaches, the same settling by the same clock at the foot), so the row under the
  // foot and the row over it are one water. hand: how much of that way is left, 1 down to where the reflection is
  // complete and 0 HEAD_HAND of a screen under it, where what is stirred moves the picture the lake's own way and
  // its steep faces give back the lake's own light.
  headGlass = 0.0;
  if (uHead.w > 0.0 && gw < 1.0) {
    float g0 = max(gw, 0.0);
    float far = ss(g0 / HEAD_FAR);
    vec2 calm = slope - stir;
    float hand = uOneOn * (1.0 - ss(g0 / HEAD_HAND));
    float sway = (textureLod(uNoise, vec2(pp.x / HEAD_SWAY_X + 0.19, pp.y / HEAD_SWAY_Y - uT * 0.004), 0.0).g - 0.5) * 2.0;
    vec2 off = (vec2(calm.x * mix(HEAD_SIDE_0, HEAD_SIDE_1, far), calm.y * mix(HEAD_UP_0, HEAD_UP_1, far))
      + simSlope * (HEAD_STIR * (1.0 - hand)) - vec2(sway * HEAD_SWAY * live, 0.0)) * -uHead.y;
    float row = uHeadAt.x + (dy + off.y) * uHeadAt.y;
    vec2 tc = vec2((pp.x + off.x - uHead.x) / uHead.y, row * uHeadTex2.x);
    if (uSimField.w > 0.5 && hand > 0.0) {
      // (the pixel's own column and row of the picture; the settling by the foot's clock at the foot, by the
      // lake's own from where the photograph's water no longer reaches)
      float settle = mix(oneSettle(uOneT.x, 1.0), oneSettle(uOneT.y, 1.0), ss(dh / uOneS.w));
      vec2 d = oneTilt((pp.x - uHead.x) * uHeadAt.y, REFL_TOP + uHeadAt.x + dy * uHeadAt.y, 0.5 * uHeadAt.y / uDpr) * (hand * settle);
      vec2 q = oneLook(vec2((pp.x + off.x - uHead.x) * uHeadAt.y, REFL_TOP + row), d);
      tc = vec2(q.x / REFL_W, (q.y - REFL_TOP) * uHeadTex2.x);
    }
    vec3 hc = toLin(textureLod(uHeadTex, tc, uHeadTex2.y).rgb);
    float t = g0 / HEAD_DIM;
    float glass = 1.0 / (1.0 + t * t);
    vec3 held = mix(uLakeDeep, hc, mix(lakeF, 1.0, glass));
    float past = max(row - REFL_DONE, 0.0) / (uHeadAt.y * HEAD_TAIL * uHeadAt.w);
    float thr = mix(HEAD_STEEP, -0.3, ss(g0 / HEAD_GONE));
    float seen = (1.0 - smoothstep(thr - 0.3, thr + 0.3, length(rip) * paw * live)) * (1.0 - (1.0 - hand) * smoothstep(HEAD_WAKE_0, HEAD_WAKE_1, length(simSlope)));
    float w = uHead.w * seen / (1.0 + past * past) * (1.0 - ss((gw - HEAD_END) / (1.0 - HEAD_END)));
    headGlass = w * glass;
    col = mix(col, held, w);
  }
  // under February's dark frames the same water is darker and bluer (its sky is slate there), page by page
  col = mix(col, col * vec3(0.4, 0.5, 0.69), dark);
  // The sun's glitter, wherever the sun is on the water: the dawn's from the minute it clears the ridge, the
  // afternoon's from where that light arrives. A facet of the smallest ripple sparks where it turns the sun to the
  // eye: where it stands steeper than a threshold, toward the eye. The threshold is lowest in the column the sun
  // stands in and rises steadily away from it, so the sparks lie over the whole water, thickest toward the sun and
  // thin at the far side. They are the ripple's own: many where a catspaw ruffles the water, none in a glassy lane,
  // none in the head while the water there is still the photograph's glass, and more along a face of what the visitor
  // stirs that leans toward the eye. They keep off a photograph's edge.
  if (uSunVis > 0.001 || aftBody > 0.001) {
    vec2 f1 = lakeWave(vec2(qr.x, qr.y / ${fl(SPARK_LONG[0])}), 0.9903, 0.1392, ${fl(SPARK_SIZE[0])}, 31.0, vec2(0.29, 0.47));
    vec2 f2 = lakeWave(vec2(qr.x, qr.y / ${fl(SPARK_LONG[1])}), 0.9962, -0.0872, ${fl(SPARK_SIZE[1])}, 37.0, vec2(0.83, 0.19));
    float steep = (f1.x + f2.x) * uSparkK * mix(SPARK_CALM, SPARK_WIND, wind) * smoothstep(0.3, 0.85, live)
      + clamp(-simSlope.y * SPARK_STIR, -1.0, 1.0) * ride;
    float shy = smoothstep(SPARK_SHY_0, SPARK_SHY_1, photoD);
    // (uCarry 1: each spark comes and goes where it stands. Its light rises and falls by a slow noise held to the
    // carried water in patches about the size of a spark, two of them at once, each fading in and out over GLINT_S and
    // moved to another place while it is out, half a period apart: never a spark sliding, never all at once)
    if (uCarry > 0.5) {
      vec2 nc = vec2(qr.y / GLINT_CELL.x, qr.x / GLINT_CELL.y);
      float ph = uT / GLINT_S, pa = fract(ph), na = floor(ph), nb = floor(ph + 0.5);
      float wa = 1.0 - abs(2.0 * pa - 1.0);
      vec2 ja = fract(sin(vec2(na * 12.9898, na * 39.3468)) * 43758.5453);
      vec2 jb = fract(sin(vec2(nb * 12.9898 + 4.1, nb * 39.3468 + 7.3)) * 43758.5453);
      float n = textureLod(uNoise, nc + ja, 0.0).r * wa + textureLod(uNoise, nc + jb, 0.0).r * (1.0 - wa);
      shy *= 1.0 + GLINT_TW * (2.0 * ss((n - 0.25) / 0.5) - 1.0);
    }
    if (uSunVis > 0.001 && aftT < 0.25) {
      // (the dawn's sun stands where the record has it: in the rail's column, a few degrees over the line flat water
      // gives back)
      float sunX = uVW * 0.5 + uCam.y * dot(uSun, camRight) / max(dot(uSun, camFwd), 0.2);
      float need = DAWN_SPARK + SPARK_DUSK * dark + SPARK_FAR * min(abs(pp.x - sunX) / (SPARK_REACH * uVW), 1.0);
      // (and under the sun itself its path on the water, as the water's own facets lay it: where one of them, the
      // smallest too, turns the sun's disc to the eye; thinner through a glassy lane, never broken off by one. With a
      // faint warm sheen round it.)
      // (the smallest facets' slope here: 0.015 radians rms down the wind where the wind is fully on the water, at
      // whatever level of the field the canvas reads)
      vec2 fsw = (f1 + f2) * (uSparkK * 0.015 * (0.66 + 0.34 * wind) * quiet * uLake.w);
      vec2 fs = slope + D * fsw.x + Dp * fsw.y;
      vec3 Rg = reflect(fw * uLakeSky.w - vec3(0.0, uLakeSky.z, 0.0), normalize(vec3(0.0, 1.0, 0.0) - rt * fs.x + fw * fs.y));
      float cs = max(dot(Rg, uSun), 0.0);
      float lit = max(smoothstep(need, need + 0.34, steep) * shy * mix(1.0, SPARK_DUSK_LIGHT, dark), pow(cs, 7000.0) * (0.55 + 0.45 * wind));
      // (the dawn's sun is gone from the water a quarter of the way into the afternoon's light)
      glit = uSunCol * uSunVis * (lit * 4.0 + pow(cs, 420.0) * 0.04) * (1.0 - ss(aftT / 0.25));
    }
    // The afternoon's sun stands high over the line the eye looks along, so only the steepest of the smallest
    // facets turn it to the eye: a spark here and there. As it comes down, row by row, less steep ones do, and the
    // sparks thicken. Never a sheet.
    if (aftBody > 0.001) {
      float need = mix(AFT_SPARK_LOW, AFT_SPARK_HIGH, clamp((aftAlt - 13.0) / 31.0, 0.0, 1.0)) + SPARK_FAR * min(abs(pp.x - aftX) / (SPARK_REACH * uVW), 1.0);
      vec3 core = mix(uAftCore[1], uAftCore[0], clamp((aftAlt - 13.0) / 17.0, 0.0, 1.0));
      glitA = core * (aftBody * 2.6 * shy * smoothstep(need, need + 0.34, steep));
      // The evening's sun is low over the line the eye looks along: less steep facets turn it to the eye, and they
      // gather toward its column as it lowers, a road down the water. Its light is the row's own (gold, then red,
      // nothing once it has set).
      if (eveOn > 0.5) {
        float needE = eveNeed + SPARK_FAR * (SPARK_REACH / eveReach) * min(abs(pp.x - aftX) / (eveReach * uVW), 1.0);
        glitA = eveCore * (2.6 * shy * smoothstep(needE, needE + 0.34, steep));
      }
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
  photoD = d1;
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
  eveOn = uEve.z > 0.5 && pp.y >= uEve.x ? 1.0 : 0.0;
  eveV = clamp((pp.y - uEve.x) / max(uEve.y - uEve.x, 1.0), 0.0, 1.0);
  eveWind = 1.0; eveInk = 1.0; eveNeed = 9.0; eveReach = 1.0; eveCore = vec3(0.0);
  if (eveOn > 0.5) {
    float v = (eveV * (uEveN.y - 1.0) + 0.5) / uEveN.y;
    vec4 ra = texture(uEveRow, vec2(0.25, v)), rb = texture(uEveRow, vec2(0.75, v));
    eveCore = ra.rgb; eveNeed = ra.a; aftX = rb.r; eveWind = rb.g; eveInk = rb.b; eveReach = max(rb.a, 0.05);
  }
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
  // (the sun's glitter, the dawn's and the afternoon's, is laid over the water everywhere but behind words: it thins
  // out toward them down the knee's own feather and is gone well before them, from where the knee is at six tenths
  // of its strength: a spark is many times the pale ink's ceiling, and a tenth of one behind a word would fail it)
  col += (glit + glitA) * (1.0 - smoothstep(0.0, 0.6, wordK));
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
      // (the evening: the dark ink's knee lets go as the sky goes down to blue hour, where the blocks are away)
      if (eveOn > 0.5) Lc = mix(L, Ld, eveInk);
    }
    col *= mix(1.0, Lc / max(L, 1e-4), wordK);
  }
  // a soft shoulder over the brightest light (the sun's glitter), so nothing burns out flat. (The afternoon's sky is
  // itself as bright as the dawn's glitter: there the shoulder stands higher, so its blue is given back whole.)
  float sh = mix(0.78, 0.95, aftBody), top = mix(0.98, 1.0, aftBody);
  // (not over the photograph's reflection at its whole light: at the foot it is the image's own pixels)
  col = mix(col, sh + (top - sh) * (1.0 - exp(-(col - sh) / (top - sh))), step(sh, col) * (1.0 - headGlass));
  vec3 s8 = toSrgb(col);
  s8 += (hash(gl_FragCoord.xy + fract(uT)) - 0.5) / 255.0;
  o = vec4(s8, 1.0);
}`;
