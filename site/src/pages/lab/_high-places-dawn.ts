// The lake (High places room): the ground of the lake part, from the foot of the Sixty-eight frames photograph to
// the foot of February's rows, and on under the afternoon of 27 April to where Meteora's haze takes the window
// (`afternoon`: the room says where). One water, seen where Jack stood in it on 28 April 2025 (the tripod
// photograph's GPS), 5 ft over the surface, looking east and down at the water in front of him. The page is that
// surface at a slant: the canvas rides the page with the photographs, and the water's own clock runs it. The view
// across the lake is not drawn (Jack, October 7, 2026: it is his photograph, which stands at the water's head); the
// dawn's record stays, as the water's light.
//
//   const lake = mount(room, { range, covers, type, head, occluded, afternoon, afternoonLight, feedGovernor });
//
// REAL (records/generated/high-places/dawn.json; pipeline/high_places_dawn.py)
//  - the far skyline from where he stood (Copernicus GLO-30), which says what flat water gives back: sky above it,
//    the ridge under it; and the minute the sun clears it there: 07:41.
//  - the sun's height and bearing minute by minute (NOAA).
//  - the wind: modelled (ECMWF IFS via Open-Meteo), 2.2 m/s from the south-south-east at 07:00: where the ripple
//    runs and how its crests lie on the page.
//  - the water's head: the reflection in the photograph that stands there, carried on under its foot from the image
//    the pipeline computes for it (public/_lab/high-places-still/reflect.avif, lab/_high-places-reflect-data.ts: the
//    photograph's own water, then the rest of the reflection through the mirror measured on the photograph), at the
//    photograph's own scale and place. How the lake's ripple comes into it and how it gives way to the lake's own
//    light are DRAWN (the HEAD_ constants in the shader's file).
// DRAWN
//  - the time: the dawn runs from 06:40 on its own (a minute every AUTO_S seconds) and the page hurries it, a part
//    of the way at a time: the room's foot is 07:45. It never runs back: a visitor who goes back up finds the
//    morning on.
//  - the sky's colours through the dawn, from his frames of that morning (DSC_7487 at 06:44, DSC_7639 and DSC_7654
//    at 07:18 and 07:24).
//  - the water: a baked field of fine ripple (bakeLakeWaves) laid down the record's wind and carried slowly along the
//    page's level (the shader's lakeWave: since October 29, 2026; it ran down the wind before), standing where the
//    wind is on the water (ruffled patches, glassy lanes between), over a long low swell, lit by what it gives back
//    (surface() in the shader). Its sizes, its speeds, its patches and its level are by eye, against the water in
//    his own frames of that morning (DSC_7654, DSC_7639, the lower halves; the stack's first frame): crests a few px
//    apart and never evenly, short, broken. The level is set so that pale ink holds on it.
//  - the sun's glitter: sparks on the smallest facets across the whole water, each coming and going where it stands,
//    thickest toward the sun (the shader's file).
//
// The pointer: on the water, its path leaves a wake and a click drops a stone (components/room/water-sim.ts, shared
// with Sand to sea's sea), on the lake's own plane. The photographs are its walls. A wake is kept off only by a
// photograph or a clip itself; a stone also by a control (a link, a button, a line that opens). Captions, the rail's
// lines and its drawing, and the words of a story stand on the water: the wake runs under them. The ripple lies on
// what is stirred: it is read through the simulation's surface, so a wake bends it (the shader's file).
//
// One water with the photograph's own, above the foot (lab/_high-places-reflect-glsl.ts: read its head). This
// module is the lake's side of that:
//   - it says where the foot is (setFoot, with the layout), in its own coordinates, which are the one water's below
//     the foot;
//   - it is one of the two waters the one pointer asks (`at`) and hands its strokes to (`stroke`, `drop`); the
//     lake's own listeners are that pointer's now, and a path that crosses the foot is one path;
//   - its simulation's field follows the window, not the canvas, so with the head in the window it reaches up over
//     the photograph's water as far as the window does (the canvas holds at the lake's top there and the rows of
//     field under the window's margin were idle), and a stroke on the photograph's water is in it too;
//   - while the stage still covers the window, strokes within ONE_ABOVE units of the foot are taken all the same and
//     the simulation is kept going without a picture, so that the wake is there, in one piece, when the foot comes
//     up (it is let go when the photograph's water has settled);
//   - in the head the reflection is shown through the stirred surface as the photograph's water shows it (the
//     shader's file).
//
// The afternoon (Jack, October 7, 2026: the afternoon stands on water, its water giving back the blue of that sky pane at full brightness). The same canvas, ripple and facets under the afternoon's rows: over
// a stretch of the page (`afternoon().from` to `.to`, a screen or more) the light of 27 April arrives on the water,
// and from there to the haze it gives back that afternoon's sky. REAL: the sky's blues (measured in his frames at
// two heights of the sun) and the sun's height at each row's time, from the room's record (`afternoonLight`,
// photography/high-places/_night.ts; records/generated/high-places/evening.json). DRAWN: the sun's bearing (it is
// behind this camera: its light is kept toward the rail's column, where the room's sky had it), how wide a degree
// of tilt is drawn in the sky, how many of the smallest facets spark at each height of the sun and how they thin out
// away from its column. The afternoon is a place on the page, not a time on the clock: the same row always stands
// on the same light. The ripple there is still the dawn's (the same wind), drawn a quarter higher so that it shows
// in that light.
//
// The evening (the ruled plan's joins 6 and 7, October 8, 2026): the same canvas runs on from a window above #sunset
// to the top of the dusk's stage, drawing nothing between where Meteora's pale ground covers it (`occluded`). Its
// light there is the room's record again, by the place on the page (`eveningLight`: _night.ts makes two small tables
// from the sky's colours by the sun's height, the pink of 19:51 and the dusk scene's own evening sky, and the shader
// reads what each facet gives back from them). The sun is its glitter, in the column the room says, gathering to a
// road as it lowers; under the alpenglow photograph the wind drops out and the water is glass, giving back the sky of
// blue hour down to the dusk stage's own top row. The inks over that stretch are _night.ts's, worked out from the
// same tables; the water is held behind those blocks here (`typeHeld`, and the rail's own box).
//
// Inks: every block of `type` standing on the water is given the pale ink (data-water-ink="pale", --ink,
// --ink-muted); behind words the shader holds the water's brightest things down (WORD_KNEE, WORD_TOP), so the ink
// holds 4.5:1 on every painted pixel. Where the afternoon's light arrives a block keeps the pale ink until the water
// under its foot is INK_PALE of the way there, is away while the turn passes under it, and has the dark ink
// (data-water-ink="dark") once the water under its top is INK_DARK of the way; behind dark words the shader lifts
// the water's darkest things instead (DARK_KNEE, DARK_FLOOR). A block of the rail is this ground's down to
// `afternoon().railTo`, where the haze has already taken it.
//
// Still (reduced motion, below 960 px, the governor's last tier, no WebGL2): one frame at 07:30 (T_STILL), redrawn
// only when the window changes. Nothing is drawn while the ground is off screen, hidden or covered (`occluded`),
// but for one frame when the head's image has come in and the head is about to be uncovered (so what comes up under
// the photograph's foot is already there). The head works the same in every one of these.
//
// Debug: ?dawn=HH:MM pins the time; ?dawnt=<s> pins the water's own clock (its waves where they are that many
// seconds in; window.__dawn.pin(s) moves it); ?ripple=run the ripple as it moved until October 29, 2026; ?dawnrate=<n>
// runs the clock n times as fast; ?tier=0..4; ?dawnperf collects frame times in
// window.__dawnPerf and measures the simulation's GPU time (state().simGpuMs); window.__dawn.state().
import record from '../../atmosphere/records/generated/high-places/dawn.json';
import { governor } from '../../components/room/governor';
import { createWaterSim, type WaterSim } from '../../components/room/water-sim';
import { FRAG, MAX_RECTS, SPARK_SIZE, VERT, WAVE_AX, WAVE_AY, WAVE_LEVELS, WAVE_NX, WAVE_NY } from './_high-places-dawn-glsl';
import { REFLECT } from './_high-places-reflect-data';
import { ONE_ABOVE, ONE_EDGE, ONE_LAST, ONE_SHOWN, ONE_STEP, join, oneDrawDue, oneMap, oneShoreTexture, oneSteps, oneSynced, oneTune, oneUniforms, setFoot, sinceTouch, type OnePoint } from './_high-places-reflect-glsl';

// --- the camera -----------------------------------------------------------------------------------------------------
/** the bearing the window's middle column looks along, and the bearings across the window */
const YAW_DEG = 121;
const HFOV_DEG = 80;
const EYE_M = record.view.eye_m;

// --- the clock --------------------------------------------------------------------------------------------------------
/** minutes after 06:00: where the dawn starts, where the room's foot stands, and the latest it goes */
const T_TOP = 40;
const T_FOOT = 106;
const T_MAX = 112;
/** the still frame (reduced motion, phones, the governor's last tier): a few minutes before the sun clears the ridge */
const T_STILL = 90;
/** on its own: a minute of the morning every AUTO_S seconds; hurried by the page at most CATCH minutes a second */
const AUTO_S = 6;
const CATCH = 1.3;
/** on its own it never runs more than this far ahead of the page's minute */
const AHEAD = 3;

// --- the picture ----------------------------------------------------------------------------------------------------
/** the water's inks: pale on the dawn's and February's; dark on the afternoon's */
export const DAWN_INK_PALE = { ink: '#f6f3ed', muted: '#eeebe4' } as const;
export const DAWN_INK = { ink: '#0b1118', muted: '#0e151d' } as const;
/** without an afternoon (a lab page): February's dark has gone out of the water this far above the ground's foot */
const FOOT_FADE = 380;
/** Where the afternoon's light arrives, a block keeps the pale ink until the water under its foot is INK_PALE of
 *  the way there, is away while the turn passes, and has the dark ink once the water under its top is INK_DARK of
 *  the way (shares of the stretch; between the two the shader lets the pale ink's knee go and takes up the dark
 *  ink's, and the water behind the rail is as it is). Measured on the painted pixels at 2000 x 1200: at INK_PALE the
 *  dawn's lanes are at 0.17 to 0.2, as bright as pale ink can be held on; by INK_DARK the darkest of the water (the
 *  ridge given back, coming out of its shade) is at about 0.2, a little under what the dark inks need (0.21), and
 *  is lifted the rest. A block goes and comes over INK_FADE of the stretch. */
const INK_PALE = 0;
const INK_DARK = 0.22;
const INK_FADE = 0.02;
/** The rail through the turn (October 16, 2026; Jack's rule: the rail arrives with its section and is there while
 *  the section is). The shader's band above is unchanged, but no block of the rail is away in it: a block whose
 *  text the band is under (its text's foot past INK_PALE - INK_FADE, its top short of INK_DARK + INK_FADE) is in
 *  pure white or in the room's black (the Hold still scene's ink), whichever holds better on the water under its
 *  text now: the median linear luminance there against TURN_X, where the two hold equally (white's 1.05 / (L + 0.05)
 *  is black's (L + 0.05) / 0.05 at L = 0.179), TURN_HYST either side of it once a block has an ink (white holds 4.5:1
 *  on the median to 0.183, black from 0.175: no wider), so a block on the crossover keeps it. The colour changes in place (TURN_MS, the CSS in _HighPlaces.astro), never by
 *  going away. Outside the band, the inks above, whole. ?railink=old: the blocks away through the band, as before.
 *  Measured on the painted water at 2000 x 1200 (pol-hprail): under a line in the band the median runs from 0.125
 *  to 0.26 and the 99th percentile to 0.29, and the same place on the stretch is up to 0.07 brighter at 1440 x 900
 *  (the sun's height and column there follow the rows' layout), so the water is read, not tabled: see `sampler`. */
const TURN_WHITE = { ink: '#ffffff', muted: '#ffffff' } as const;
const TURN_BLACK = { ink: '#000000', muted: '#000000' } as const;
const TURN_X = 0.179;
const TURN_HYST = 0.004;
/** The water under the rail where the band is near it, read off the canvas as it is drawn, never with a stall: the
 *  rail's text columns of the frame just drawn are copied down (blitFramebuffer) to TURN_COLS samples across and a
 *  row each TURN_STEP px of page, read into a buffer behind a fence, and taken a frame or two later, once the fence
 *  has passed (WebGL2's asynchronous read: nothing waits on the GPU). The rows are kept by the place on the page
 *  (the afternoon is a place on the page: the same row stands on the same light), each the mean of its last
 *  TURN_MEAN reads (the waves' light there, not one wave's), and a block's luminance is the median of the samples under its text. Before a row has
 *  been read (a frame, after a jump), TURN_GUESS: the median by the place on the stretch at 2000 x 1200. */
const TURN_COLS = 48;
const TURN_STEP = 2;
const TURN_MEAN = 48;
const TURN_GUESS: [number, number][] = [[-0.06, 0.135], [0, 0.13], [0.04, 0.137], [0.08, 0.149], [0.12, 0.166], [0.14, 0.19], [0.16, 0.216], [0.2, 0.255], [0.26, 0.309]];
/** the sky toward the afternoon's sun is at half its strength this share of the rail's width either side of its
 *  column, and at its strongest is this much of what the water gives back */
const GLOW_REACH = 1.9;
const GLOW = 0.26;
/** the holes under the photographs stand this far inside them (a row on its way in is under a translation) */
const HOLE_IN = 36;
/** the canvas reaches this share of a window above and below it (a fling outruns a frame) */
const MARGIN = 0.12;
/** the darker water under February's frames comes in over this many px (most of it above the first dark row's top:
 *  more than half a screen) and goes over DARK_OUT under the last one's foot */
const DARK_IN = 820;
const DARK_OUT = 380;
/** without an afternoon, the next ground takes the rail's blocks this far past the ground's foot */
const HANDOVER = 112;
/** behind words the water's highlights are held down this far round them (CSS px, soft): round the rail's lines,
 *  and round words in the column */
const RAIL_FEATHER = 190;
const WORD_FEATHER = 90;
const MAX_BACKING_MP = 12;
const TIER_SCALE = [1, 0.75, 0.6, 0.5, 0.6];
export const TIER_FPS = [0, 0, 0, 30, 0];
/** The canvas's px to one of the page's is a whole number of SCALE_STEPS'ths, p / q in lowest terms; the canvas is a
 *  whole q px high and is moved down its box q px at a time, so wherever it stands its rows fall on the same rows of
 *  the page. (Moved a px at a time at 1.5 or 1.2 of its px to one of the page's, a lower tier's, or at the 1.99 the
 *  MAX_BACKING_MP cap gives a window a little over 1200 px high, its rows fell on other rows of the page at each step,
 *  and the fine crests and the glitter, nearly level, were drawn each time a few px to the left or the right: the
 *  water's light shook from side to side while the page moved, October 24, 2026. Measured headless at 2000 x 1200,
 *  2x, with both clocks pinned, the glitter's step from one presented frame to the next while scrolling: 1.07 px rms
 *  at the second tier and 2.73 at the third, 0.01 at the first; see resize().) */
const SCALE_STEPS = 20;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** the water: cm, the lake's own tuning of the shared simulation */
export const LAKE_WATER = { cell: 4, gravity: 1600, damping: 0.16, viscosity: 0.006, radius: 10, rest: 22 };
/** (the wake and the stone, and how much of the simulated slope is shown, are the one water's:
 *  lab/_high-places-reflect-glsl.ts, ONE_WAKE, ONE_STONE, ONE_SHOWN) */
const SIM_SHOWN = ONE_SHOWN;
/** how much of what the visitor stirs is shown in the water's light (the light turns from ridge to sky on a few
 *  degrees of tilt: at its whole strength every dent of a wake is a hard bead). The ripple itself rides what is
 *  stirred, whole (RIDE, in the shader's file). */
const SIM_LIGHT = 0.5;
/** the water under the rows is seen at a slant, as from the shore above it: its rings are ellipses this much
 *  shorter than wide (the simulation runs in the water's own px, the page's height divided by this) */
const FORE = 0.5;
/** The water as a picture (surface() in the shader). Its ripple lies on the water's plane, which the page shows at
 *  LAKE_SLANT of its height: water seen from 5 ft up, about 30 ft out. Its light is reckoned on a line LAKE_VIEW_DEG
 *  down to the water, which is where flat water gives back the sky just over the far skyline (the record's mean,
 *  13.1 degrees, with the trees and the haze along it as a soft edge LAKE_EDGE_DEG either side): a facet tipped a
 *  degree or two away gives back the ridge.
 *  Its crests lie on the page as the record's wind lays them on water LAKE_FAR_M out from that eye (about two
 *  degrees off level at 07:00). */
const LAKE_SLANT = 0.18;
const LAKE_VIEW_DEG = 14.6;
const LAKE_EDGE_DEG = 3;
const LAKE_FAR_M = 30;
/** the ripple's slope where the wind is fully on the water (rms, radians: about two thirds of a degree; its crests
 *  are peaked, so the steepest of them are two or three times that and the water between them is flat), and the
 *  long swell's (radians a unit of its tone: the level bands go from the ridge given back to a silver lane) */
const RIPPLE = 0.012;
const SWELL = 0.09;
/** the dawn sky over the ridge as the water gives it back, against the picture's white. By eye: with Fresnel's own
 *  third of it, a silver lane stands a little over the pale ink's ceiling (0.17 against 0.14) and the lake's mean
 *  under it (0.125). */
const SKY_LIGHT = 0.8;
/** the lake's own colour under its surface, and the far ridge in its own shade as the water gives it back (linear) */
const LAKE_DEEP: [number, number, number] = [0.01, 0.03, 0.026];
const LAKE_RIDGE: [number, number, number] = [0.085, 0.125, 0.14];
/** The ripple's waves on the page (by eye, against the water in DSC_7654, DSC_7639 and the stack's first frame,
 *  where the wind is on it: crests 3 to 4 px apart, never evenly, of every length, broken). RIPPLE_PX: the wave
 *  length the field's heights are gathered about, px of the page (its slopes, which are what is seen, a little
 *  finer: about 3.4; the shader reads the field once more at 1.4 times the size). RIPPLE_SPREAD: how far the wave
 *  lengths spread about that (log: from under two thirds of it to over one and a half). RIPPLE_FAN: how far the
 *  headings spread about the wind's (radians on the water's plane, as a breeze's ripple does: on the page a crest
 *  is some five to ten times as long as the crests are apart, and no two are parallel). */
const RIPPLE_PX = 4;
const RIPPLE_SPREAD = 0.42;
const RIPPLE_FAN = 0.62;
/** The reflection at the lake's head. Once it is complete it gives way to the lake's own light over this many
 *  windows; its image is asked for when the lake's top is within HEAD_NEAR windows of the window's foot (a 144 KB
 *  file, 3600 x 1460: with its mipmaps 28 MB as a texture; at half that size each way, 7 MB, where the canvas has
 *  fewer than half its px across the picture, as a phone's has), and, arriving with the head on screen, comes in
 *  over HEAD_IN_S seconds. */
const HEAD_REACH = 1;
const HEAD_NEAR = 1;
const HEAD_IN_S = 0.4;
/** the water's box begins this many px above its top, under the photograph that stands there (see measure()) */
const HEAD_UNDER = 2;

type RGB = [number, number, number];
const hexLin = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as RGB;
};
const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale3 = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** boxes of text in the window: left, top, right, bottom */
type Lines = [number, number, number, number][];
/** the boxes of an element's text in the window (the lines of its words; a drawing's own box, its lines being
 *  what has to read on the water as much as its labels); none for words the page keeps out of sight */
const textLines = (el: Element): Lines => {
  if (el instanceof SVGElement) {
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 ? [[r.left, r.top, r.right, r.bottom]] : [];
  }
  const out: Lines = [];
  const words = document.createRange();
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue?.trim() || n.parentElement?.checkVisibility?.() === false) continue;
    words.selectNodeContents(n);
    for (const b of words.getClientRects()) if (b.width > 1 && b.height > 1) out.push([b.left, b.top, b.right, b.bottom]);
  }
  return out;
};
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The sky's colours through the dawn, from his frames (sRGB hex; the shader works in linear light). Before the sun
// is near the ridge: DSC_7487's pale blue over the mist (06:44). Toward the sunrise: the bright grey-blue of DSC_7639
// and DSC_7654 (07:18, 07:24), warmer toward the sun.
const SKY = {
  zenEarly: hexLin('#84a6da'),
  zenLate: hexLin('#93b5e3'),
  horEarly: hexLin('#cfdaea'),
  horLate: hexLin('#dde5ef'),
  glowEarly: hexLin('#d9b48e'),
  glowLate: hexLin('#f4dcb4'),
  sun: hexLin('#fff0d2'),
};

// --- the record -------------------------------------------------------------------------------------------------------
const SUN = record.sun as { alt: number[]; az: number[] };
const PANO = record.panorama as { bearings: number[]; skyline: number[]; skyline_step_deg: number };
const HOURS = (record.weather as { hours: { local: string; wind_ms: number; wind_from_deg: number }[] }).hours;
const lerpArr = (arr: number[], m: number) => {
  const i = clamp(Math.floor(m), 0, arr.length - 2);
  const f = clamp(m - i, 0, 1);
  return arr[i] + (arr[i + 1] - arr[i]) * f;
};
/** the skyline where Jack stood, at a bearing (degrees) */
const skylineAt = (b: number) => {
  const x = (((b - PANO.bearings[0]) % 360) + 360) % 360 / PANO.skyline_step_deg;
  return lerpArr(PANO.skyline, x);
};
/** the far skyline across the window's own bearings, from where he stood: its mean height (degrees) */
const SKYLINE_DEG = (() => {
  let sum = 0, n = 0;
  for (let b = YAW_DEG - HFOV_DEG / 2; b <= YAW_DEG + HFOV_DEG / 2; b += 1, n++) sum += skylineAt(b);
  return sum / n;
})();
/** the modelled wind at a minute after 06:00, between its hours */
const windAt = (m: number) => {
  const h = 6 + m / 60;
  const at = HOURS.map((r) => Number(r.local.slice(0, 2)));
  const i = clamp(at.findIndex((x) => x > h) - 1, 0, HOURS.length - 2);
  const f = clamp((h - at[i]) / (at[i + 1] - at[i]), 0, 1);
  const a = HOURS[i], b = HOURS[i + 1];
  return { wind: a.wind_ms + (b.wind_ms - a.wind_ms) * f, from: a.wind_from_deg + (b.wind_from_deg - a.wind_from_deg) * f };
};
/** the clock's minute as words, for the debug readout and the page's own use */
export const clockText = (m: number) => {
  const t = Math.round(6 * 60 + m);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

// --- the noise texture: periodic value noise and its gradient, made once ---------------------------------------------
function makeNoise(N = 256): Uint8Array {
  const out = new Uint8Array(N * N * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layer = (cells: number) => {
    const g = new Float32Array(cells * cells).map(() => rnd());
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells, fy = (y / N) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        let tx = fx - x0, ty = fy - y0;
        tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
        ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
        const v = (i: number, j: number) => g[((j % cells) * cells + (i % cells))];
        const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx;
        const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
        h[y * N + x] = a + (b - a) * ty;
      }
    return h;
  };
  const a1 = layer(16), a2 = layer(32), b1 = layer(8), b2 = layer(24);
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = 0.65 * a1[i] + 0.35 * a2[i];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const gx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * 0.5 * (N / 16);
      const gy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * 0.5 * (N / 16);
      out[i * 4] = Math.round(clamp(h[i], 0, 1) * 255);
      out[i * 4 + 1] = Math.round(clamp(0.5 + gx * 0.5, 0, 1) * 255);
      out[i * 4 + 2] = Math.round(clamp(0.5 + gy * 0.5, 0, 1) * 255);
      out[i * 4 + 3] = Math.round(clamp(0.6 * b1[i] + 0.4 * b2[i], 0, 1) * 255);
    }
  return out;
}

/** The lake's ripple, baked once (after Sand to sea's sea, lab/_sand-to-sea-sea.ts, bakeWaves): a random water
 *  surface with a continuous spectrum on a tile of WAVE_NX by WAVE_NY texels (WAVE_AX by WAVE_AY of the water's px
 *  each) that repeats without a seam. Its waves are gathered about RIPPLE_PX of the page from crest to crest and
 *  spread widely about that (RIPPLE_SPREAD), heading anywhere within RIPPLE_FAN or so of downwind (+x), each with
 *  its own random phase; hundreds of thousands of them, so the field has no lattice in it, no two crests are the
 *  same distance apart, and a crest runs only as far as its neighbours in the spectrum agree. (The field before
 *  this one kept to one wave length and one heading, more or less: long even lines, which read as the grain of a
 *  planed board.) RG: the slope down the wind and across it, together one unit of rms. An inverse FFT of the
 *  spectrum (the columns that hold a wave first, then every row); as floats, so nothing is stepped where the light
 *  turns on a degree of tilt. It is a few hundred ms of work, done a few ms at a time between the page's own frames
 *  (the lake is more than a screen below the top of the page; state().bakeMs says how long it took). */
async function bakeLakeWaves(): Promise<Float32Array> {
  // (a breath between slices of work: a message to itself, which the page's own frames and the visitor's input come
  // before, and which, unlike a timer of no length, is not made to wait 4 ms each time)
  const pipe = new MessageChannel();
  let since = performance.now();
  const breathe = async () => {
    if (performance.now() - since < 5) return;
    await new Promise<void>((r) => { pipe.port1.onmessage = () => r(); pipe.port2.postMessage(0); });
    since = performance.now();
  };
  const NX = WAVE_NX, NY = WAVE_NY, M = NX * NY;
  let sd = 0x9e3779b9;
  const rnd = () => { sd ^= sd << 13; sd ^= sd >>> 17; sd ^= sd << 5; return ((sd >>> 0) + 0.5) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  // (radians a px of the water's plane)
  const kp = (2 * Math.PI) / (RIPPLE_PX / LAKE_SLANT);
  const kxOf = (i: number) => (2 * Math.PI * i) / (NX * WAVE_AX), kyOf = (j: number) => (2 * Math.PI * (j < NY / 2 ? j : j - NY)) / (NY * WAVE_AY);
  // Both slopes from one transform. The surface is the real part of the transform of a spectrum H that holds only
  // waves heading down the wind (kx > 0); its slope down the wind is the real part of the transform of i kx H, and
  // across it of i ky H. The real part of a one-sided spectrum's transform is the transform of that spectrum made
  // symmetric (its conjugate at -k), which is real; so the transform of (the one made symmetric) + i (the other
  // made symmetric) has the slope down the wind as its real part and the slope across as its imaginary part.
  const re = new Float64Array(M), im = new Float64Array(M);
  for (let j = 0; j < NY; j++) {
    const ky = kyOf(j), jm = ((NY - j) % NY) * NX;
    for (let i = 1; i < NX / 2; i++) {
      const kx = kxOf(i), k = Math.hypot(kx, ky);
      const a = Math.exp(-0.5 * (Math.log(k / kp) / RIPPLE_SPREAD) ** 2 - 0.5 * (Math.atan2(ky, kx) / RIPPLE_FAN) ** 2);
      if (a < 1e-4) continue;
      const hr = gauss() * a, hi = gauss() * a;
      const o = j * NX + i, om = jm + NX - i;
      re[o] = -kx * hi - ky * hr; im[o] = kx * hr - ky * hi;
      re[om] = -kx * hi + ky * hr; im[om] = -kx * hr - ky * hi;
    }
    if (!(j & 15)) await breathe();
  }
  // an in-place radix-2 transform of one row or column of n values
  const fft = (re: Float64Array, im: Float64Array, off: number, step: number, n: number) => {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { const a = off + i * step, b = off + j * step; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = off + (i + k) * step, b = off + (i + k + len / 2) * step;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  };
  // (every column that holds a wave: all but kx = 0 and the one at the tile's own limit; then every row)
  for (let i = 1; i < NX; i++) {
    if (i !== NX / 2) fft(re, im, i, NX, NY);
    if (!(i & 31)) await breathe();
  }
  for (let j = 0; j < NY; j++) {
    fft(re, im, j * NX, 1, NX);
    if (!(j & 7)) await breathe();
  }
  pipe.port1.close();
  pipe.port2.close();
  let v = 0;
  for (let o = 0; o < M; o++) v += re[o] * re[o] + im[o] * im[o];
  // (the two slopes keep their true proportion: together they are one unit)
  const ks = 1 / Math.sqrt(v / M);
  const out = new Float32Array(M * 2);
  for (let o = 0; o < M; o++) { out[o * 2] = re[o] * ks; out[o * 2 + 1] = im[o] * ks; }
  return out;
}

/** The photograph standing at the water's head (the Sixty-eight frames photograph, whose reflection the head carries
 *  on): its left edge and width as shown (CSS px from the window's left), and the share of its height at which its
 *  foot as shown stands (1: its own last row). */
export interface DawnHead {
  left: number;
  width: number;
  v: number;
}
/** How far under the foot of the photograph as shown its reflection is complete (CSS px): the mirrored picture has
 *  run out in every column there. The lake's head is whole down to it, and the room sets the story down from it. */
export const reflectionRun = (h: DawnHead) => Math.max(0, (REFLECT.complete - h.v * REFLECT.foot) * (h.width / REFLECT.w));
export interface DawnAfternoon {
  from: number;
  to: number;
  railTo: number;
  stirTo: number;
}
/** The afternoon's light on the water (photography/high-places/_night.ts makes it from the evening's record). */
export interface AfternoonLight {
  /** the sky's five colours (sRGB 0..255, fifteen numbers: 58, 30, 14, 6 and 0 degrees up) with the sun `geoHigh`
   *  degrees up or more, and with it `geoLow` up or less; between, mixed by its height */
  skyHigh: number[];
  skyLow: number[];
  geoHigh: number;
  geoLow: number;
  /** four places down the page, in order: [page y, the sun's height there (degrees), the column of the window its
   *  light stands in (CSS px)] */
  knots: [number, number, number][];
  /** the sky toward the sun with the sun 38, 25 and 13 degrees up; the sun's own light at 30 and 13 (sRGB 0..255) */
  aura: number[][];
  core: number[][];
  /** the rail's width, CSS px (0: no rail beside the column) */
  rail: number;
}
/** The evening's light on the water (photography/high-places/_night.ts makes it from the same record): two small
 *  tables over the stretch `from` to `to` of the page (page y, CSS px), `ny` rows down it. `sky` (linear light, four
 *  numbers a place: nx across the window, ny down, three leans: away from the eye, flat, toward it) is what a facet
 *  gives back; `span` the degrees of sky between flat water and a whole lean. `rows` (two places a row, four numbers
 *  each): the sun's own light and its glitter's threshold; the column it stands in (CSS px), the wind left on the
 *  water (0: glass), how far the dark ink's knee holds behind words, the reach of its road (a share of the window).
 *  `ground`: the flat water's colour at places down the stretch (page y, CSS colour), for the box under the canvas. */
export interface EveningLight {
  from: number;
  to: number;
  nx: number;
  ny: number;
  span: number;
  sky: Float32Array;
  rows: Float32Array;
  ground: [number, string][];
}
export interface DawnOptions {
  /** the ground's top and foot, px from the host's top (read with the layout) */
  range: (hostRect: DOMRect) => [number, number];
  /** what hides the ground wholly: nothing is drawn under it (the photographs' frames) */
  covers: string;
  /** every block of type on the ground: each is given the water's ink while it stands on it */
  type: string;
  /** the clock's marks: [px from the host's top, minutes after 06:00], in page order (read with the layout); the
   *  minute the page asks for runs between them */
  clockMarks?: (hostRect: DOMRect) => [number, number][];
  /** the photograph whose foot is the ground's top: the first water carries its reflection on (read with the layout;
   *  null where there is none) */
  head?: () => DawnHead | null;
  /** the stretch under dark photographs, px from the host's top: the water is darker and bluer there */
  dark?: (hostRect: DOMRect) => [number, number] | null;
  /** The afternoon the same water runs on under (read with the layout; px from the host's top): its light arrives
   *  from `from` to `to`; the rail's blocks are this ground's down to `railTo`; the pointer stirs the water down to
   *  `stirTo`. Null: the ground ends at February's foot, as a lab page's does. */
  afternoon?: (hostRect: DOMRect) => DawnAfternoon | null;
  /** the afternoon's sky and sun, from the room's record (asked every frame: return the same object until it changes) */
  afternoonLight?: () => AfternoonLight | null;
  /** the evening's light, where the same water runs on under the sunset's rows to the dusk (asked every frame: the
   *  same object until it changes) */
  eveningLight?: () => EveningLight | null;
  /** blocks of type on the ground whose ink another module gives (the sunset's label and captions: _night.ts): the
   *  water is held behind them as behind its own, and their ink is left alone */
  typeHeld?: string;
  /** true while something covers the whole window at this scroll (the stack's stage) */
  occluded?: (scrollY: number) => boolean;
  /** how much of the rail's lines the page shows at this scroll (0 away, 1 whole; default 1): the water is held
   *  down behind them only as far as they are there */
  railShown?: (scrollY: number) => number;
  /** pieces of the rail that are not blocks of `type` (the instrument's heading, drawing and About: their ink is
   *  another module's): where the afternoon's light arrives under them each takes an ink of its own, as a block of
   *  the rail does there (TURN_X), marked data-water-turn-ink, and is left alone everywhere else */
  railPieces?: string;
  feedGovernor?: boolean;
}
export interface DawnHandle {
  measure(): void;
  /** the dawn's minute now (minutes after 06:00) */
  minute(): number;
  /** put the ground under every other ground the host has been given since (they are prepended as this one is) */
  under(): void;
  /** the page y down to which the rail's blocks are this ground's (the next ground takes them there) */
  railFoot(): number;
  state(): Record<string, unknown>;
  destroy(): void;
}

export function mount(host: HTMLElement, opts: DawnOptions): DawnHandle | null {
  const Q = new URLSearchParams(location.search);
  const pinned = (() => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(Q.get('dawn') ?? '');
    return m ? Number(m[1]) * 60 + Number(m[2]) - 360 : null;
  })();
  const rate = Number(Q.get('dawnrate') ?? '1') || 1;
  /** ?dawnt=<s>: the water's own clock pinned (its waves and catspaws where they are that many seconds in); moved
   *  from the console or a capture by window.__dawn.pin(s), to step the water a frame at a time */
  let pinnedT: number | null = Q.has('dawnt') ? Number(Q.get('dawnt')) || 0 : null;
  // ?ripple=run: the ripple's reads each carried at its own speed, under the record's wind as it turns minute by minute,
  // as until October 29, 2026 (the shader's lakeWave says why not)
  const RUN = Q.get('ripple') === 'run';
  const perf = Q.has('dawnperf');
  /** ?railink=old: the rail's blocks away while the turn passes under them (before October 16, 2026) */
  const railOld = Q.get('railink') === 'old';

  const gov = governor();
  const wide = matchMedia('(min-width: 960px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // --- the elements: a box over the ground's stretch of the page, clipping a canvas a little more than a window high
  // that rides the page with everything else: it is moved down the page in the frame its picture is drawn for that
  // place, and between frames it scrolls with the photographs (Jack, October 6, 2026: the ground must move with them)
  const box = document.createElement('div');
  box.className = 'hp-dawn';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:absolute;left:0;right:0;top:0;height:0;overflow:clip;pointer-events:none;z-index:0;' +
    // (before the first frame, and without WebGL2: the lake's own slate, as CSS)
    'background:#596773';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;width:100%;will-change:transform';
  box.append(canvas);
  host.prepend(box);

  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
  const win = window as unknown as { __dawn?: unknown; __dawnPerf?: number[] };
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram()!;
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  let linked = false;
  let failed = false;
  const checkLinked = () => {
    if (linked || failed) return linked;
    if (par && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('dawn:', gl.getProgramInfoLog(prog), gl.getShaderInfoLog(fs));
      failed = true;
      return false;
    }
    return (linked = true);
  };
  const vao = gl.createVertexArray()!;
  const buf = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const locs = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => {
    if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n));
    return locs.get(n)!;
  };

  // --- the textures ---------------------------------------------------------------------------------------------------
  const floatTex = (unit: number, internal: number, format: number, w: number, h: number, data: Float32Array | null, repeat: boolean) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return t;
  };
  const noiseTex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeNoise());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  // the lake's ripple (floats), with WAVE_LEVELS levels, each the mean of four texels of the one before: a canvas
  // with fewer px than the field has texels reads the level its px are the texels of (uWaveLod), so the finest
  // crests are never finer than the canvas can carry. Nothing is drawn until it is baked.
  const bake0 = performance.now();
  const wavesTex = floatTex(4, gl.RG16F, gl.RG, WAVE_NX, WAVE_NY, null, true);
  let wavesReady = false;
  let bakeMs = 0;
  /** the rms of the field's slope down the wind at each of its levels (the glitter's thresholds are in units of it) */
  const waveDown = new Float32Array(WAVE_LEVELS).fill(1);
  const downRms = (d: Float32Array) => {
    let v = 0;
    for (let o = 0; o < d.length; o += 2) v += d[o] * d[o];
    return Math.sqrt(v / (d.length / 2));
  };
  bakeLakeWaves().then((data) => {
    if (dead) return;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, wavesTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WAVE_NX, WAVE_NY, gl.RG, gl.FLOAT, data);
    let lw = WAVE_NX, lh = WAVE_NY, prev = data;
    waveDown[0] = downRms(data);
    for (let l = 1; l < WAVE_LEVELS; l++) {
      const w = lw >> 1, h = lh >> 1, next = new Float32Array(w * h * 2);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const a = (2 * y * lw + 2 * x) * 2, b = a + lw * 2, o = (y * w + x) * 2;
          next[o] = (prev[a] + prev[a + 2] + prev[b] + prev[b + 2]) * 0.25;
          next[o + 1] = (prev[a + 1] + prev[a + 3] + prev[b + 1] + prev[b + 3]) * 0.25;
        }
      gl.texImage2D(gl.TEXTURE_2D, l, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, next);
      waveDown[l] = downRms(next);
      lw = w; lh = h; prev = next;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, WAVE_LEVELS - 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    wavesReady = true;
    bakeMs = performance.now() - bake0;
    dirtyDraw = true;
    wake();
  });
  // The reflection at the water's head: the image as a texture (as stored, sRGB: it is read as the photograph above
  // it is drawn, and turned to linear light in the shader), with its mipmaps for a canvas with fewer px than it. A
  // single texel stands in until it is asked for.
  const reflTex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, reflTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([89, 103, 115, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  // the shoreline in the photograph, a row of knots: no look-up of the stirred head goes above it
  gl.activeTexture(gl.TEXTURE6);
  const shoreTex = oneShoreTexture(gl);
  /** where the photograph stands (read with the layout): its left edge and width (CSS px), its row at the lake's top */
  let headAt: { left: number; width: number; row: number; run: number } | null = null;
  /** the image: the share of its size the texture holds (0: none yet), the one being fetched, how much of it is in */
  let reflHas = 0;
  let reflWant = 0;
  let headIn = 0;
  let headPrime = false; // it has come in while the head is covered: one frame is drawn under the cover
  let reflFailed = false;
  let reflMs = 0;
  const setHead = () => {
    const h = opts.head?.() ?? null;
    headAt = h && h.width > 2 ? { left: h.left, width: h.width, row: h.v * REFLECT.foot, run: reflectionRun(h) } : null;
    // where the one water's two halves meet: the picture's row at the stage's foot, and the foot in the lake's own
    // coordinates (the canvas counts the page from the px nearest the ground's top: see measure())
    setFoot(headAt && sim ? { row: headAt.row, s: headAt.width / REFLECT.w, u0: headAt.left, v: (top + footOff) / FORE, k: 1 / FORE } : null);
  };
  /** the image's px across one px of the canvas (the canvas is sized before this is asked) */
  const reflDensity = () => (headAt ? REFLECT.w / headAt.width / Math.max(0.01, scale) : 1);
  /** The image, fetched and decoded off the page's own thread, then handed to the GPU in one piece (measured: `head.ms`
   *  in state()). At half its size each way where the canvas cannot show more; asked for again whole if a larger
   *  window comes to need it. Until it is in, and if it cannot be read, the lake begins in its own light. */
  const loadReflect = () => {
    if (!headAt || !('createImageBitmap' in window)) return;
    const k = reflDensity() >= 2 ? 0.5 : 1;
    if (k <= reflHas || k <= reflWant) return;
    reflWant = k;
    const w = Math.round(REFLECT.w * k), h = Math.round(REFLECT.h * k);
    fetch(`${REFLECT.base}/${REFLECT.file}?v=${REFLECT.v}`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => createImageBitmap(blob, k < 1 ? { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : undefined))
      .then((bmp) => {
        if (dead || reflWant !== k) return bmp.close();
        const t0 = performance.now();
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_2D, reflTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        bmp.close();
        reflMs = performance.now() - t0;
        // (already there when the head is next seen; if it is on screen now, it comes in over a moment)
        if (!reflHas) {
          const seen = visible && !still() && top + (headAt?.run ?? 0) + HEAD_REACH * vh > window.scrollY;
          headIn = seen ? 0 : 1;
          headPrime = !visible;
        }
        reflHas = k;
        reflWant = 0;
        dirtyDraw = true;
        wake();
      })
      .catch((e) => {
        console.error('dawn: the reflection at the head could not be read', e);
        if (reflWant === k) reflWant = 0;
        reflFailed = true;
      });
  };

  // --- the water --------------------------------------------------------------------------------------------------------
  const sim: WaterSim | null = createWaterSim(gl, LAKE_WATER);
  if (sim && perf) sim.measure(true);

  // --- the layout -------------------------------------------------------------------------------------------------------
  let top = 0; // the ground's top and foot, page px
  let foot = 0;
  let vw = 1;
  let vh = 1;
  let f = 1; // focal length, CSS px
  let CH0 = 1; // the canvas's height before it is made a whole number of steps (the window and its margins), CSS px
  let CH = 1; // the canvas's height, CSS px
  let scale = 1; // its px to one CSS px (SCALE_STEPS)
  let step = 1; // the px it is moved down its box by at a time
  let pan = 0; // its top, px from the box's top
  let boxUp = 0; // the box begins this many whole px above the px nearest the ground's top (HEAD_UNDER and a part)
  let boxH = 0; // its height
  let footOff = 0; // the ground's top, less the px nearest it (the canvas counts the page from that px)
  let photos: [number, number, number, number][] = []; // the photographs, page px, as they are (the water's walls)
  let rects: [number, number, number, number][] = []; // page px
  let typeEls: HTMLElement[] = [];
  let typeBox: { el: HTMLElement; top: number; bottom: number; left: number; right: number; sticky: boolean; foreign: boolean; text: Lines }[] = [];
  /** the rail's pieces that are not type (opts.railPieces), with their text, in the window */
  let pieces: { el: HTMLElement; text: Lines; lead: number }[] = [];
  let marks: [number, number][] = [];
  let darkRange: [number, number] | null = null;
  let aft: DawnAfternoon | null = null; // the afternoon's places, page px
  let railBox = [0, 0]; // the rail's lines: their right edge and foot in the window (0 0: none)
  const typeData = new Float32Array(8 * 4);
  const rectData = new Float32Array(MAX_RECTS * 4);
  let tier = gov.tier;
  const still = () => reduce.matches || !wide.matches || tier >= 4 || !sim;

  const measure = () => {
    const y = window.scrollY;
    const hr = host.getBoundingClientRect();
    const [a, b] = opts.range(hr);
    top = hr.top + y + a;
    foot = hr.top + y + b;
    const af = opts.afternoon?.(hr) ?? null;
    const oy = hr.top + y;
    aft = af && af.to > af.from ? { from: oy + af.from, to: oy + af.to, railTo: oy + af.railTo, stirTo: oy + af.stirTo } : null;
    // (The box begins HEAD_UNDER px above the ground's top, under the photograph that stands there, and the canvas
    // with it: begun on the px nearest the top, it could begin a device px under the photograph's foot, and that
    // row of the page showed between the two as a line. Under the photograph the water draws what the photograph
    // has there, so where the photograph's own edge is drawn soft (a page drawn at another scale) it is the same
    // picture that lies under it, not the room's ground. The canvas counts the page as it did, from the px nearest
    // the top, and the box's foot stays where it was.)
    const bt = Math.floor(a) - HEAD_UNDER;
    boxUp = Math.round(a) - bt;
    footOff = a - Math.round(a);
    boxH = Math.max(0, Math.round(b - a) + boxUp);
    box.style.top = `${bt}px`;
    box.style.height = `${boxH}px`;
    vw = document.documentElement.clientWidth;
    vh = window.innerHeight;
    CH0 = Math.round(vh * (1 + 2 * MARGIN));
    f = vw / 2 / Math.tan((HFOV_DEG / 2) * (Math.PI / 180));
    // (nothing is drawn under a photograph, but its hole stands HOLE_IN px inside it: the canvas holds in the window
    // while the page scrolls, so between two of its frames a photograph may have moved a little over it, and a row
    // on its way in is under a translation)
    photos = [...host.querySelectorAll<HTMLElement>(opts.covers)].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top + y, r.right, r.bottom + y] as [number, number, number, number];
    }).filter((r) => r[2] - r[0] > 2 * HOLE_IN && r[3] - r[1] > 2 * HOLE_IN);
    rects = photos.map((r) => [r[0] + HOLE_IN, r[1] + HOLE_IN, r[2] - HOLE_IN, r[3] - HOLE_IN] as [number, number, number, number]);
    sim?.setObstacles(photos.map((r) => [r[0], r[1] / FORE, r[2], r[3] / FORE] as [number, number, number, number]));
    typeEls = [...host.querySelectorAll<HTMLElement>(opts.type)];
    const foreign = new Set(opts.typeHeld ? host.querySelectorAll<HTMLElement>(opts.typeHeld) : []);
    for (const el of foreign) if (!typeEls.includes(el)) typeEls.push(el);
    const words = document.createRange();
    typeBox = typeEls.map((el) => {
      const r = el.getBoundingClientRect();
      const sticky = !!el.closest('.rail') && getComputedStyle(el.closest('.rail__inner') ?? el).position === 'sticky';
      // (a block of words in the column is often as wide as the column while its words end a third of the way across:
      // the water is held down where the words are, so the water beside them stays the water. Left and right are the
      // text's own, never outside the block's; the rail's box is the blocks' own.)
      let left = r.left, right = r.right;
      if (!sticky) {
        let l = Infinity, rr = -Infinity;
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          // (words the page itself keeps out of sight, a closed "how these were measured", take no room)
          if (!n.nodeValue?.trim() || n.parentElement?.checkVisibility?.() === false) continue;
          words.selectNodeContents(n);
          for (const b of words.getClientRects()) if (b.width > 0) { l = Math.min(l, b.left); rr = Math.max(rr, b.right); }
        }
        if (rr - l > 4) { left = clamp(l, r.left, r.right); right = clamp(rr, left, r.right); }
      }
      let t = sticky ? r.top : r.top + y, bt = sticky ? r.bottom : r.bottom + y;
      // (a label under the afternoon carries its open ground above it as padding: its words are its type)
      if (!sticky && aft && t >= aft.from) {
        const cs = getComputedStyle(el);
        t += parseFloat(cs.paddingTop) || 0;
        bt -= parseFloat(cs.paddingBottom) || 0;
      }
      // (and a block of the rail keeps the boxes of its words: where the turn is under them, and what it reads)
      return { el, top: t, bottom: bt, left, right, sticky, foreign: foreign.has(el), text: sticky ? textLines(el) : [] };
    });
    // (a block hidden to the eye, a few px across, is no type on the ground)
    typeBox = typeBox.filter((b) => b.right - b.left > 4 && b.bottom - b.top > 4);
    pieces = opts.railPieces ? [...host.querySelectorAll<HTMLElement>(opts.railPieces)].map((el) => ({ el, text: textLines(el), lead: 0 })) : [];
    railInner = typeBox.find((b) => b.sticky)?.el.closest<HTMLElement>('.rail__inner') ?? null;
    {
      const sh = railShift();
      for (const b of typeBox) if (b.sticky) b.text = unshift(b.text, sh);
      for (const p of pieces) p.text = unshift(p.text, sh);
    }
    rows();
    columns();
    if (textWatch) {
      textWatch.disconnect();
      for (const b of typeBox) if (b.sticky) textWatch.observe(b.el, { childList: true, characterData: true, subtree: true });
    }
    railBox = [0, 0];
    for (const b of typeBox) if (b.sticky && b.bottom > b.top) railBox = [Math.max(railBox[0], b.right), Math.max(railBox[1], b.bottom)];
    marks = (opts.clockMarks?.(hr) ?? []).map(([py, m]) => [hr.top + y + py, m] as [number, number]);
    const dk = opts.dark?.(hr) ?? null;
    darkRange = dk ? [hr.top + y + dk[0], hr.top + y + dk[1]] : null;
    paintBox();
    setHead();
    resize();
    dirtyDraw = true;
    wake();
  };
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // (a phone draws its one still frame again as the page moves: at half its pixels)
    let s = dpr * (!wide.matches ? 0.5 : TIER_SCALE[Math.min(4, tier)]);
    if (vw * CH0 * s * s > MAX_BACKING_MP * 1e6) s = Math.sqrt((MAX_BACKING_MP * 1e6) / (vw * CH0));
    // (p / q of SCALE_STEPS'ths, never over s; the canvas q px at a time high, and as wide as a whole number of its px,
    // a part of one past the window's edge, clipped by the box: so its px are exactly 1 / scale of the page's each way)
    const n = Math.max(1, Math.floor(s * SCALE_STEPS + 1e-6)), g = gcd(n, SCALE_STEPS);
    scale = n / SCALE_STEPS;
    step = SCALE_STEPS / g;
    CH = Math.ceil(CH0 / step) * step;
    const cw = Math.max(1, Math.ceil(vw * scale)), ch = (CH / step) * (n / g);
    canvas.style.width = `${cw / scale}px`;
    canvas.style.height = `${CH}px`;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      dirtyDraw = true;
    }
  };

  /** The box's own colour: seen where a fling outruns the canvas for a frame, and through a photograph while its
   *  row is coming in (nothing of the canvas is drawn under a photograph). The lake's slate; from where the
   *  afternoon's light has arrived, the mean of its water as painted (measured at 2000 x 1200, right of the rail's
   *  column: under the high sun's sky, then under the low sun's from the last of the rows down). */
  const paintBox = () => {
    if (!aft) {
      box.style.background = '#596773';
      return;
    }
    const low = lightOf ? lightOf.knots[lightOf.knots.length - 1][0] : aft.to + 1200;
    const at = (py: number) => `${Math.round(py - top)}px`;
    // (and down the evening, the flat water's own colour as the room's record has it)
    const eve = eveOf ? eveOf.ground.filter((g) => g[0] > Math.max(low, aft.to + 1)).map((g) => `, ${g[1]} ${at(g[0])}`).join('') : '';
    box.style.background = `linear-gradient(to bottom, #596773 ${at(aft.from)}, #6f8aa6 ${at(aft.from + 0.4 * (aft.to - aft.from))}, #8fc3fd ${at(aft.to)}, #7bb5fc ${at(Math.max(low, aft.to + 1))}${eve})`;
  };

  // --- the inks: every block of type on the water has the pale ink; below the ground's foot it is the page's ----------
  const inked = new Map<HTMLElement, string>();
  /** The darker water under February's dark frames, at a place on the page: 0 the dawn's water, 1 its dark. It comes
   *  in over DARK_IN px round the first dark row's top and goes over DARK_OUT px under the last one's foot: a place
   *  on the water, not a time, so it rides the page with the rows. */
  const darkEdges = (): [number, number, number, number] => {
    if (!darkRange) return [1e9, 1e9 + 1, 1e9 + 2, 1e9 + 3];
    const [a, b] = darkRange;
    // (it is the dawn's water again before the afternoon's light starts to arrive)
    const end = Math.min(b + 0.9 * DARK_OUT, (aft ? aft.from : foot - FOOT_FADE) - 30);
    return [a - 0.75 * DARK_IN, a + 0.25 * DARK_IN, end - DARK_OUT, end];
  };
  const gainAt = (py: number) => {
    const [a0, a1, b0, b1] = darkEdges();
    return smooth(a0, a1, py) * (1 - smooth(b0, b1, py));
  };
  /** how far the afternoon's light has come at a place on the page (the shader's own measure, 0..1 down its
   *  stretch; here it runs on above and below, so a block's fade can begin above the stretch's top) */
  // (until the room has handed its light over the water there is the dawn's, and its ink the pale one)
  const aftAt = (py: number) => (aft && lightU ? (py - aft.from) / (aft.to - aft.from) : -1);
  /** the page y down to which the rail's blocks are this ground's */
  const railFoot = () => (aft ? aft.railTo : foot + HANDOVER);

  // --- the rail through the turn (TURN_*): its ink by the water read under its text ----------------------------------
  /** the rail's text columns in the window (the samples are taken across them) */
  let colL = 0, colR = 0;
  /** the water read under the rail, by the place on the page: TURN_COLS samples a row, a row each TURN_STEP px from
   *  `from` (NaN: not read yet) */
  let turnRows: { from: number; n: number; v: Float32Array; c: Uint8Array } | null = null;
  let sampler: { fbo: WebGLFramebuffer; tex: WebGLTexture; pbo: WebGLBuffer; rows: number } | null = null;
  let samplerFailed = false;
  let pending: { sync: WebGLSync; a: number; b: number; rows: number } | null = null;
  let sampleBuf = new Uint8Array(0);
  const LIN = new Float32Array(256).map((_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : Math.pow((i / 255 + 0.055) / 1.055, 2.4)));
  const turnPerf = { reads: 0, takes: 0, ms: 0 };
  /** the stretch of the page the band can be under a line of the rail on, with a margin */
  const turnSpan = (): [number, number] | null => {
    if (!aft) return null;
    const s = aft.to - aft.from;
    return [aft.from + (INK_PALE - INK_FADE - 0.06) * s, aft.from + (INK_DARK + INK_FADE + 0.06) * s];
  };
  /** after the frame is drawn: the rows of the band the canvas holds, under the rail's columns, copied down and read
   *  behind a fence (one read in flight at a time; only while the rail is near the band) */
  const sample = (y: number, ctop: number) => {
    if (railOld || !lightU || samplerFailed || pending || colR - colL < 8) return;
    const sp = turnSpan();
    if (!sp || y + railBox[1] < sp[0] - 0.25 * vh || y > sp[1] + 0.25 * vh) return;
    const a = Math.max(sp[0], ctop), b = Math.min(sp[1], ctop + CH);
    if (b - a < TURN_STEP) return;
    const t0 = performance.now();
    try {
      const from = Math.floor(sp[0]);
      if (!turnRows || turnRows.from !== from) {
        const n = Math.ceil((sp[1] - from) / TURN_STEP) + 1;
        turnRows = { from, n, v: new Float32Array(n * TURN_COLS).fill(NaN), c: new Uint8Array(n * TURN_COLS) };
      }
      const rows = Math.ceil((b - a) / TURN_STEP);
      if (!sampler || sampler.rows < rows) {
        if (sampler) {
          gl.deleteFramebuffer(sampler.fbo);
          gl.deleteTexture(sampler.tex);
          gl.deleteBuffer(sampler.pbo);
        }
        const cap = Math.ceil(CH / TURN_STEP) + 8;
        const tex = gl.createTexture()!, fbo = gl.createFramebuffer()!, pbo = gl.createBuffer()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, TURN_COLS, cap);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, TURN_COLS * cap * 4, gl.STREAM_READ);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        sampler = { fbo, tex, pbo, rows: cap };
        if (!ok) throw new Error('the sampler is not complete');
      }
      const sc = scale;
      const x0 = Math.floor(colL * sc), x1 = Math.ceil(colR * sc);
      // (GL's rows count up from the canvas's foot)
      const g0 = Math.round(canvas.height - (b - ctop) * sc), g1 = Math.round(canvas.height - (a - ctop) * sc);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sampler.fbo);
      gl.blitFramebuffer(x0, g0, x1, g1, 0, 0, TURN_COLS, rows, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sampler.fbo);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, sampler.pbo);
      gl.readPixels(0, 0, TURN_COLS, rows, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) pending = { sync, a, b, rows };
      turnPerf.reads++;
    } catch {
      // (no read: the rail takes its ink by the place on the stretch, TURN_GUESS)
      samplerFailed = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
    turnPerf.ms += performance.now() - t0;
  };
  /** a read whose fence has passed is taken into the rows (never waited for) */
  const take = () => {
    if (!pending) return;
    const t0 = performance.now();
    const st = gl.clientWaitSync(pending.sync, 0, 0);
    if (st === gl.TIMEOUT_EXPIRED) return;
    gl.deleteSync(pending.sync);
    const p = pending;
    pending = null;
    if (st === gl.WAIT_FAILED || !sampler || !turnRows) return;
    const len = p.rows * TURN_COLS * 4;
    if (sampleBuf.length < len) sampleBuf = new Uint8Array(len);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, sampler.pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, sampleBuf, 0, len);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const { from, n, v, c: cnt } = turnRows;
    const h = (p.b - p.a) / p.rows;
    for (let j = 0; j < p.rows; j++) {
      const bin = Math.floor((p.b - (j + 0.5) * h - from) / TURN_STEP);
      if (bin < 0 || bin >= n) continue;
      for (let c = 0; c < TURN_COLS; c++) {
        const o = (j * TURN_COLS + c) * 4;
        const L = 0.2126 * LIN[sampleBuf[o]] + 0.7152 * LIN[sampleBuf[o + 1]] + 0.0722 * LIN[sampleBuf[o + 2]];
        // (the mean of the reads, of the last TURN_MEAN at most: the waves' light under a word, not a wave's)
        const i = bin * TURN_COLS + c;
        if (cnt[i] < TURN_MEAN) cnt[i]++;
        v[i] = cnt[i] === 1 ? L : v[i] + (L - v[i]) / cnt[i];
      }
    }
    turnPerf.takes++;
    turnPerf.ms += performance.now() - t0;
  };
  const under = new Float32Array(4096);
  /** the median luminance of the water read under these boxes of text (page y = y + their top); by the place on the
   *  stretch where too little has been read */
  const turnL = (text: Lines, y: number, k: number): number => {
    let n = 0;
    if (turnRows && colR - colL >= 8) {
      const { from, n: nb, v } = turnRows;
      const sc = TURN_COLS / (colR - colL);
      for (const [l, t, r, bt] of text) {
        const c0 = clamp(Math.floor((l - colL) * sc), 0, TURN_COLS - 1), c1 = clamp(Math.ceil((r - colL) * sc) - 1, c0, TURN_COLS - 1);
        const b0 = Math.max(0, Math.floor((y + t - from) / TURN_STEP)), b1 = Math.min(nb - 1, Math.floor((y + bt - from) / TURN_STEP));
        for (let bi = b0; bi <= b1; bi++)
          for (let c = c0; c <= c1; c++) {
            const s = v[bi * TURN_COLS + c];
            if (s === s && n < under.length) under[n++] = s;
          }
      }
    }
    guessed = n < 8;
    if (guessed) {
      const g = TURN_GUESS;
      if (k <= g[0][0]) return g[0][1];
      for (let i = 1; i < g.length; i++) if (k <= g[i][0]) return g[i - 1][1] + ((g[i][1] - g[i - 1][1]) * (k - g[i - 1][0])) / (g[i][0] - g[i - 1][0]);
      return g[g.length - 1][1];
    }
    const s = under.subarray(0, n).sort();
    return s[n >> 1];
  };
  /** The ink a block in the band has (true: the black): by TURN_X, and once it has one, TURN_HYST past it to change.
   *  A block the page has not moved keeps its ink (the waves' light under it drifts a little at rest): it is chosen
   *  again only where the page has moved, or where its water had not been read yet. */
  const turnDark = new Map<HTMLElement, { dark: boolean; y: number; guess: boolean }>();
  let guessed = false;
  /** the ink this module has given each of the rail's pieces (none: their own module's) */
  const pieceInk = new Map<HTMLElement, string>();
  const turnSeen = new Map<HTMLElement, number>();
  const chooseDark = (el: HTMLElement, L: number, y: number) => {
    turnSeen.set(el, L);
    const was = turnDark.get(el);
    if (was && was.y === y && !was.guess) return was.dark;
    const dark = !was ? L > TURN_X : was.dark ? L > TURN_X - TURN_HYST : L > TURN_X + TURN_HYST;
    turnDark.set(el, { dark, y, guess: guessed });
    return dark;
  };
  const spanOf = (text: Lines): [number, number] => {
    let t = Infinity, b = -Infinity;
    for (const q of text) {
      t = Math.min(t, q[1]);
      b = Math.max(b, q[3]);
    }
    return [t, b];
  };
  /** The pinned rail is moved down while the site bar is back over the window (Room.astro: a transform, eased): its
   *  words stand that far under where they were measured. Read only while the band is near the rail. */
  let railInner: HTMLElement | null = null;
  const railShift = () => {
    if (!railInner) return 0;
    const m = /^matrix(3d)?\(([^)]+)\)$/.exec(getComputedStyle(railInner).transform);
    if (!m) return 0;
    const v = m[2].split(',').map(Number);
    return (m[1] ? v[13] : v[5]) || 0;
  };
  /** the boxes of a block's words with the rail's shift taken out (they are kept as with the bar away) */
  const unshift = (text: Lines, sh: number): Lines => (sh ? text.map((q) => [q[0], q[1] - sh, q[2], q[3] - sh] as [number, number, number, number]) : text);
  /** a line of the rail's text whose words have changed (the caption) is measured again on the next frame */
  let textDirty = false;
  const textWatch = 'MutationObserver' in window ? new MutationObserver(() => (textDirty = true)) : null;
  const rewords = () => {
    textDirty = false;
    const sh = railShift();
    for (const b of typeBox) if (b.sticky) b.text = unshift(textLines(b.el), sh);
    for (const p of pieces) p.text = unshift(textLines(p.el), sh);
    rows();
    columns();
  };
  /** A drawing's labels that stand on one line (the scale's two notes) change ink together: each piece's `lead` is
   *  the first of those it shares a line with (itself, for any other piece) */
  const rows = () => {
    pieces.forEach((p, i) => {
      p.lead = i;
      if (!(p.el instanceof SVGTextElement) || !p.text.length) return;
      const [t, b] = spanOf(p.text);
      for (let j = 0; j < i; j++) {
        const q = pieces[j];
        if (!(q.el instanceof SVGTextElement) || !q.text.length || q.el.parentNode?.parentNode !== p.el.parentNode?.parentNode) continue;
        const [qt, qb] = spanOf(q.text);
        if (Math.min(b, qb) - Math.max(t, qt) > 0.5 * Math.min(b - t, qb - qt)) {
          p.lead = q.lead;
          break;
        }
      }
    });
  };
  /** the rail's text columns, from its blocks' and pieces' words */
  const columns = () => {
    let l = Infinity, r = -Infinity;
    for (const b of typeBox) if (b.sticky) for (const q of b.text) (l = Math.min(l, q[0])), (r = Math.max(r, q[2]));
    for (const p of pieces) for (const q of p.text) (l = Math.min(l, q[0])), (r = Math.max(r, q[2]));
    if (r - l >= 8 && (Math.abs(l - colL) > 0.5 || Math.abs(r - colR) > 0.5)) turnRows = null;
    [colL, colR] = r - l >= 8 ? [l, r] : [0, 0];
  };

  const inks = (y: number) => {
    const footWin = foot - y; // the foot in the window
    const railTo = railFoot() - y;
    // (the rail's words in the window, where the bar has moved them: the page y of a word is ry + its top)
    let ry = y;
    if (!railOld) {
      take();
      if (textDirty) rewords();
      const sp = turnSpan();
      if (sp && lightU && y + railBox[1] + 80 >= sp[0] && y <= sp[1]) ry = y + railShift();
    }
    let railTurn = false;
    for (const b of typeBox) {
      if (b.foreign) continue;
      const t = b.sticky ? b.top : b.top - y;
      const bt = b.sticky ? b.bottom : b.bottom - y;
      const mid = y + (t + bt) / 2;
      // (the next ground takes a rail block once its foot is past `railTo`: until then it is this ground's, so no
      // block is ever left in the page's own ink between the two. Above the water's top a block is the page's, or
      // the scene's.)
      const on = (b.sticky ? bt < railTo : (t + bt) / 2 < footWin + 40) && mid > top && bt > -200 && t < vh + 200 && (b.sticky || b.top < foot);
      // the ink for what is painted under it: pale on the dawn's water and February's; where the afternoon's light
      // arrives, dark once it has come far enough under the block's top, and the block away between
      const k0 = aftAt(y + t), k1 = aftAt(y + bt);
      let pale = k0 < INK_DARK;
      let o = pale ? 1 - smooth(INK_PALE - INK_FADE, INK_PALE, k1) : smooth(INK_DARK, INK_DARK + INK_FADE, k0);
      let want: { ink: string; muted: string } = pale ? DAWN_INK_PALE : DAWN_INK;
      // (the rail, but under ?railink=old: never away; in the band, white or black by the water under its words)
      let turnInk = '';
      if (b.sticky && !railOld) {
        const words: Lines = b.text.length ? b.text : [[b.left, b.top, b.right, b.bottom]];
        const [wt, wb] = spanOf(words);
        const w0 = aftAt(ry + wt), w1 = aftAt(ry + wb);
        o = 1;
        if (on && w1 > INK_PALE - INK_FADE && w0 < INK_DARK + INK_FADE) {
          const dark = chooseDark(b.el, turnL(words, ry, aftAt(ry + (wt + wb) / 2)), Math.round(ry));
          pale = !dark;
          want = dark ? TURN_BLACK : TURN_WHITE;
          turnInk = dark ? 'dark' : 'pale';
          railTurn = true;
        } else {
          turnDark.delete(b.el);
          pale = w0 < INK_DARK;
          want = pale ? DAWN_INK_PALE : DAWN_INK;
        }
      }
      if ((b.el.dataset.waterTurnInk ?? '') !== turnInk) {
        if (turnInk) b.el.dataset.waterTurnInk = turnInk;
        else delete b.el.dataset.waterTurnInk;
      }
      const ov = o >= 0.999 ? '' : o.toFixed(3);
      const was = inked.get(b.el);
      // (a block the turn is near changes ink at once, while it is away: never eased through a grey in between)
      const turning = on && k1 > -0.1;
      if (turning !== b.el.hasAttribute('data-water-turn')) b.el.toggleAttribute('data-water-turn', turning);
      if (on) {
        if (was !== want.ink || b.el.style.getPropertyValue('--ink') !== want.ink) {
          inked.set(b.el, want.ink);
          b.el.dataset.waterInk = pale ? 'pale' : 'dark';
          b.el.style.setProperty('--ink', want.ink);
          b.el.style.setProperty('--ink-muted', want.muted);
        }
        if (b.el.style.getPropertyValue('--water-o') !== ov) ov ? b.el.style.setProperty('--water-o', ov) : b.el.style.removeProperty('--water-o');
      } else if (was) {
        inked.delete(b.el);
        delete b.el.dataset.waterInk;
        b.el.style.removeProperty('--water-o');
        // (another ground may have given it its own ink since: only ours is taken back)
        if (b.el.style.getPropertyValue('--ink') === was) {
          b.el.style.removeProperty('--ink');
          b.el.style.removeProperty('--ink-muted');
        }
      }
    }
    // the rail's pieces that are not type (the instrument's): while the band is under any of the rail, each has an
    // ink of its own by where it stands, as a line does: the room's pale above the band, white or black in it, the
    // room's dark under it (its neighbours' inks differ then: _section.ts). Everywhere else they are left as their
    // own module has them.
    let near = railTurn;
    const where: number[] = [];
    for (const p of pieces) {
      let at = 0; // 0: not this ground's; 1 above the band; 2 in it; 3 under it
      if (!railOld && aft && lightU && p.text.length) {
        const [wt, wb] = spanOf(p.text);
        const w0 = aftAt(ry + wt), w1 = aftAt(ry + wb);
        if (wb < railTo) at = w1 <= INK_PALE - INK_FADE ? 1 : w0 >= INK_DARK + INK_FADE ? 3 : 2;
      }
      if (at === 2) near = true;
      where.push(at);
    }
    const leadDark = new Map<number, boolean>();
    const leadIn = new Set<number>();
    for (let i = 0; i < pieces.length; i++) if (where[i] === 2) leadIn.add(pieces[i].lead);
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      // (labels on one line: in the band if any of them is, by the water under all of them)
      const at = !near ? 0 : leadIn.has(p.lead) ? 2 : where[i];
      let w: { ink: string; muted: string } | null = null;
      if (at === 2) {
        let dark = leadDark.get(p.lead);
        if (dark === undefined) {
          const words = pieces.filter((q) => q.lead === p.lead).flatMap((q) => q.text);
          dark = chooseDark(pieces[p.lead].el, turnL(words, ry, aftAt(ry + spanOf(words).reduce((a, b) => a + b) / 2)), Math.round(ry));
          leadDark.set(p.lead, dark);
        }
        w = dark ? TURN_BLACK : TURN_WHITE;
      } else {
        turnDark.delete(p.el);
        w = at === 1 ? DAWN_INK_PALE : at === 3 ? DAWN_INK : null;
      }
      const tone = w ? (w.ink === TURN_BLACK.ink || w.ink === DAWN_INK.ink ? 'dark' : 'pale') : '';
      if ((pieceInk.get(p.el) ?? '') === (w?.ink ?? '')) continue;
      if (w) pieceInk.set(p.el, w.ink);
      else pieceInk.delete(p.el);
      if (w) {
        p.el.dataset.waterTurnInk = tone;
        p.el.style.setProperty('color', w.ink);
        p.el.style.setProperty('--ink', w.ink);
        p.el.style.setProperty('--ink-muted', w.muted);
      } else {
        delete p.el.dataset.waterTurnInk;
        for (const n of ['color', '--ink', '--ink-muted']) p.el.style.removeProperty(n);
      }
    }
  };

  // --- the clock ---------------------------------------------------------------------------------------------------------
  let minute = pinned ?? T_TOP;
  let clockS = 0;
  const target = (y: number) => {
    const c = y + vh * 0.5;
    if (!marks.length) {
      const p = clamp((c - top) / Math.max(1, foot - vh * 0.5 - top), 0, 1);
      return T_TOP + (T_FOOT - T_TOP) * p;
    }
    if (c <= marks[0][0]) return marks[0][1];
    for (let i = 0; i + 1 < marks.length; i++) {
      const [a, ma] = marks[i], [b, mb] = marks[i + 1];
      if (c <= b) return ma + (mb - ma) * clamp((c - a) / Math.max(1, b - a), 0, 1);
    }
    return marks[marks.length - 1][1];
  };

  // --- the pointer on the water ------------------------------------------------------------------------------------------
  // What keeps the pointer off the water. A wake: only a photograph or a clip itself (the room's `covers`, and any
  // other picture that is not this canvas). Not the box a photograph sits in, its caption or its gutter, nor a
  // drawing, a line of the rail or the words of a story: they stand on the water, and the wake runs under them
  // (Jack, October 7, 2026: no ripple at the rail). A stone, as well: a control, so a click that
  // follows a link or opens a line drops nothing.
  const PICTURE = `${opts.covers}, img, video, picture, canvas`;
  const CONTROL = 'a, button, summary, input, select, textarea, label, dialog';
  /** The simulation's field, as world v of its view's top, at a scroll position. It follows the window (the canvas
   *  holds at the lake's top while the head is in the window, and the field goes on up over the photograph's water,
   *  as far as the window does); while the stage still covers the window, it lies as it will when the stage's foot
   *  first comes up. Below the head it is the canvas's own place, as it has always been. */
  const simTop = (y: number) => (top + Math.min(pan, Math.round(Math.max(y, top - vh) - top - MARGIN * vh) + boxUp) - boxUp) / FORE;
  /** strokes were taken while the lake could not be seen (the stage over the window): its water is kept going */
  let stirUnder = false;
  /** A stroke whose lowest point is at world v falls in the field: anywhere in it while the lake is seen; within
   *  ONE_ABOVE of the foot while it is not (and only once the photograph's water is live, which is when the foot
   *  is known to the other water). */
  /** A step of the water in the frame at `now`. While the photograph's water is awake the two keep one beat (the
   *  same steps in the same frames, counted in one place; a frame that takes none leaves the field where it lies,
   *  so nothing is stepped for the page's having moved). Otherwise as ever: the field under the window, the frame's
   *  own time. */
  const stepSim = (y: number, dt: number, now: number) => {
    if (!sim) return;
    if (!oneSynced()) {
      sim.setView(0, simTop(y), vw, CH / FORE);
      sim.step(dt);
      return;
    }
    const n = oneSteps(now);
    if (n) sim.setView(0, simTop(y), vw, CH / FORE);
    sim.step(n * ONE_STEP);
  };
  const takes = (v: number): boolean => {
    if (!sim || still() || !wavesReady) return false;
    if (visible) return v >= simTop(window.scrollY) - ONE_EDGE;
    const vF = (top + footOff) / FORE;
    const y = window.scrollY;
    // (the stage over the window, or its foot at the window's own: the lake is under it or just under the window)
    return headAt !== null && y <= top - vh + 2 && v >= vF - ONE_ABOVE && v <= vF + ONE_EDGE;
  };
  const leave = join({
    cell: () => (sim && !still() ? LAKE_WATER.cell : 0),
    /** The pointer's place on the lake: all the water, from its head down to where the haze rises off it; without
     *  an afternoon, to its foot. */
    at(e, stone): OnePoint | null {
      if (!sim || still() || e.pointerType === 'touch' || !visible) return null;
      const t = e.target as Element | null;
      const pic = t?.closest?.(PICTURE) ?? null;
      if ((pic && pic !== canvas) || (stone && t?.closest?.(CONTROL))) return null;
      const py = e.clientY + window.scrollY;
      // (down to where the haze rises off it; and again on the evening's water, to the dusk's stage)
      if (py < top || (py > (aft ? aft.stirTo : foot - FOOT_FADE * 0.6) && !(eveOf && py >= eveOf.from && py <= foot))) return null;
      // (the water's own px: the page's height divided by its slant, counted as the canvas counts the page)
      return { u: e.clientX, v: (py + footOff) / FORE, g: 1, lake: true };
    },
    stroke(u0, v0, u1, v1, radius, depth) {
      if (!takes(Math.max(v0, v1))) return false;
      sim!.stroke(u0, v0, u1, v1, radius, depth);
      if (!visible) stirUnder = true;
      wake();
      return true;
    },
    drop(pu, pv, radius, depth) {
      if (!takes(pv)) return false;
      sim!.drop(pu, pv, radius, depth);
      if (!visible) stirUnder = true;
      wake();
      return true;
    },
    calm() {
      stirUnder = false;
      if (sim?.active) sim.clear();
    },
  });

  // --- the frame -----------------------------------------------------------------------------------------------------------
  let raf = 0;
  let gainNow = 0;
  let last = 0;
  let dirtyDraw = true;
  let visible = false;
  let dead = false;
  const perfLog: number[] = [];
  if (perf) win.__dawnPerf = perfLog;
  const sunVec = (alt: number, az: number): RGB => {
    const a = (alt * Math.PI) / 180, z = (az * Math.PI) / 180;
    return [Math.sin(z) * Math.cos(a), Math.sin(a), Math.cos(z) * Math.cos(a)];
  };

  // the afternoon's light as the shader takes it (linear), made again only when the room hands over another
  let lightOf: AfternoonLight | null = null;
  let lightU: { ky: Float32Array; kalt: Float32Array; kx: Float32Array; hi: Float32Array; lo: Float32Array; geo: [number, number]; aura: Float32Array; core: Float32Array; reach: number } | null = null;
  const light = () => {
    const l = opts.afternoonLight?.() ?? null;
    if (l === lightOf) return lightU;
    lightOf = l;
    paintBox();
    if (!l || l.knots.length < 4) return (lightU = null);
    const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const f = (rows: number[][]) => new Float32Array(rows.flat().map(lin));
    lightU = {
      ky: new Float32Array(l.knots.map((k) => k[0])),
      kalt: new Float32Array(l.knots.map((k) => k[1])),
      kx: new Float32Array(l.knots.map((k) => k[2])),
      hi: f([l.skyHigh]),
      lo: f([l.skyLow]),
      geo: [l.geoHigh, l.geoLow],
      aura: f(l.aura),
      core: f(l.core),
      reach: Math.max(120, GLOW_REACH * (l.rail || 0.3 * vw)),
    };
    return lightU;
  };

  // The evening's light: the room's two tables, handed to the GPU when the room hands over others (a single dark
  // texel stands in each until then).
  let eveOf: EveningLight | null = null;
  const eveSkyTex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE8);
  gl.bindTexture(gl.TEXTURE_3D, eveSkyTex);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 1, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const eveRowTex = floatTex(9, gl.RGBA16F, gl.RGBA, 1, 1, new Float32Array(4), false);
  const evening = () => {
    const e = (aft && opts.eveningLight?.()) || null;
    if (e === eveOf) return eveOf;
    eveOf = e;
    if (e) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_3D, eveSkyTex);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, e.nx, e.ny, 3, 0, gl.RGBA, gl.FLOAT, e.sky);
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, eveRowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 2, e.ny, 0, gl.RGBA, gl.FLOAT, e.rows);
    }
    paintBox();
    dirtyDraw = true;
    return eveOf;
  };

  const draw = (y: number, now = performance.now()) => {
    if (!checkLinked() || !wavesReady) return false;
    const m = minute;
    const alt = lerpArr(SUN.alt, m), az = lerpArr(SUN.az, m);
    const clear = alt - skylineAt(az); // degrees the sun stands over the ridge (under it: negative)
    const vis = smooth(-0.25, 0.3, clear);
    const k = smooth(T_TOP, 100, m); // early to late
    const w = windAt(m);
    // the wind: toward where it blows, in the camera's frame (x right, y forward). The way the ripple lies is the
    // record's wind at the room's foot, held: it turned a degree over the hour, and the ripple is read tens of thousands
    // of its units from where it turns, so following it minute by minute moved the whole pattern across the page while
    // the clock ran (?ripple=run: as it was). Its strength still follows the minute.
    const yaw = (YAW_DEG * Math.PI) / 180;
    const to = (((RUN ? w.from : windAt(T_FOOT).from) + 180) * Math.PI) / 180;
    const we = Math.sin(to), wn = Math.cos(to);
    const wx = we * Math.cos(yaw) - wn * Math.sin(yaw);
    const wy = we * Math.sin(yaw) + wn * Math.cos(yaw);
    const s = sunVec(alt, az);

    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.uniform1i(u('uNoise'), 2);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, wavesTex);
    gl.uniform1i(u('uWaves'), 4);
    // (a canvas px in texels of the field, down the wind, where a texel is WAVE_AX px of the water's plane)
    const waveLod = Math.log2(1 / scale / (WAVE_AX * LAKE_SLANT));
    gl.uniform1f(u('uWaveLod'), waveLod);
    // (the smallest facets' two reads, at the levels the shader reads them at: lakeWave() there)
    const downAt = (size: number) => {
      const l = clamp(waveLod - Math.log2(size) - 0.5, 0, WAVE_LEVELS - 1), i = Math.min(Math.floor(l), WAVE_LEVELS - 2);
      return waveDown[i] + (waveDown[i + 1] - waveDown[i]) * (l - i);
    };
    gl.uniform1f(u('uSparkK'), 1 / Math.hypot(downAt(SPARK_SIZE[0]), downAt(SPARK_SIZE[1])));
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, reflTex);
    gl.uniform1i(u('uHeadTex'), 5);
    if (sim) sim.bind(prog, 3);
    else gl.uniform4f(u('uSimField'), 0, 0, 1, 0);
    gl.uniform1f(u('uSimK'), SIM_SHOWN);
    gl.uniform2f(u('uRes'), canvas.width, canvas.height);
    gl.uniform1f(u('uDpr'), scale);
    gl.uniform1f(u('uVW'), vw);
    gl.uniform2f(u('uCam'), yaw, f);
    gl.uniform3f(u('uSun'), s[0], s[1], s[2]);
    gl.uniform1f(u('uSunVis'), vis);
    const c3 = (n: string, c: RGB) => gl.uniform3f(u(n), c[0], c[1], c[2]);
    c3('uZen', mix3(SKY.zenEarly, SKY.zenLate, k));
    c3('uHor', mix3(SKY.horEarly, SKY.horLate, k));
    c3('uGlow', scale3(mix3(SKY.glowEarly, SKY.glowLate, smooth(-8, 0, clear)), 0.55 + 0.6 * smooth(-10, 0, clear)));
    c3('uSunCol', SKY.sun);
    gl.uniform1f(u('uT'), clockS);
    gl.uniform1f(u('uCarry'), RUN ? 0 : 1);
    const ctop = top + pan - boxUp;
    gl.uniform1f(u('uCanvasTop'), ctop);
    gl.uniform1f(u('uScroll'), y);
    const de = darkEdges();
    gl.uniform4f(u('uDark'), de[0], de[1], de[2], de[3]);
    // Where the ripple runs on the water's plane (x right, y toward the eye): down the record's wind, which blows
    // toward the eye and to the left, laid on the page as on water LAKE_FAR_M out (see LAKE_SLANT).
    const lay = EYE_M / LAKE_FAR_M / LAKE_SLANT;
    const dl = Math.hypot(wx * lay, wy) || 1;
    gl.uniform4f(u('uLake'), (wx * lay) / dl, -wy / dl, LAKE_SLANT, clamp(w.wind / 2.2, 0.3, 1.6));
    const rad = Math.PI / 180;
    gl.uniform4f(u('uLakeSky'), Math.sin((SKYLINE_DEG - LAKE_EDGE_DEG) * rad), Math.sin((SKYLINE_DEG + LAKE_EDGE_DEG) * rad), Math.sin(LAKE_VIEW_DEG * rad), Math.cos(LAKE_VIEW_DEG * rad));
    c3('uLakeDeep', LAKE_DEEP);
    c3('uLakeRidge', LAKE_RIDGE);
    gl.uniform4f(u('uRipple'), RIPPLE, SWELL, SKY_LIGHT, SIM_LIGHT);
    // the head: where the photograph stands over the lake's top, and its reflection's image against it
    const hd = reflHas ? headAt : null;
    // (the canvas counts the page from the px nearest the ground's top: the head counts its rows from where
    // the photograph's foot really is)
    gl.uniform4f(u('uHead'), hd ? hd.left : 0, hd ? hd.width : 1, top + footOff, hd ? headIn : 0);
    gl.uniform4f(u('uHeadAt'), hd ? hd.row - REFLECT.top : 0, hd ? REFLECT.w / hd.width : 1, hd ? Math.max(1, hd.run) : 1, Math.max(1, HEAD_REACH * vh));
    gl.uniform2f(u('uHeadTex2'), 1 / REFLECT.h, hd ? Math.max(0, Math.log2(reflDensity() * reflHas)) : 0);
    // the head as one water with the photograph's: the shared look-up's numbers, in the lake's own coordinates
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, shoreTex);
    gl.uniform1i(u('uShore'), 6);
    gl.uniform1f(u('uOneOn'), hd ? 1 : 0);
    if (hd) oneUniforms(gl, u, oneMap(hd.width / REFLECT.w, hd.row, (top + footOff) / FORE, hd.left, 1 / FORE), LAKE_WATER.cell, ONE_LAST, now);
    gl.uniform1f(u('uHole'), HOLE_IN);
    gl.uniform1f(u('uFore'), FORE);
    // where type stands: the rail's lines (held in the window) and the words in the column on screen
    gl.uniform4f(u('uRailBox'), railBox[0], railBox[1], RAIL_FEATHER, clamp(opts.railShown?.(y) ?? 1, 0, 1));
    gl.uniform1f(u('uWordFeather'), WORD_FEATHER);
    let nt = 0;
    for (const b of typeBox) {
      if (b.sticky || nt >= 8) continue;
      const t = b.top - y, bt = b.bottom - y;
      if (bt < -WORD_FEATHER - MARGIN * vh || t > vh + WORD_FEATHER + MARGIN * vh) continue;
      typeData.set([b.left, t, b.right, bt], nt * 4);
      nt++;
    }
    gl.uniform4fv(u('uType[0]'), typeData);
    gl.uniform1i(u('uTypeN'), nt);
    // the afternoon: where its light arrives, and that light (the room's record)
    const al = aft ? light() : null;
    gl.uniform4f(u('uAft'), aft ? aft.from : 0, aft ? aft.to : 1, al ? 1 : 0, 0);
    gl.uniform2f(u('uAftInk'), INK_PALE, INK_DARK);
    if (al) {
      gl.uniform4fv(u('uAftKy'), al.ky);
      gl.uniform4fv(u('uAftKalt'), al.kalt);
      gl.uniform4fv(u('uAftKx'), al.kx);
      gl.uniform3fv(u('uAftSkyHi[0]'), al.hi);
      gl.uniform3fv(u('uAftSkyLo[0]'), al.lo);
      gl.uniform2f(u('uAftGeo'), al.geo[0], al.geo[1]);
      gl.uniform3fv(u('uAftAura[0]'), al.aura);
      gl.uniform3fv(u('uAftCore[0]'), al.core);
      gl.uniform2f(u('uAftGlow'), al.reach, GLOW);
    } else gl.uniform2f(u('uAftGlow'), 1, 0);
    // the evening: its stretch of the page and its two tables
    const ev = al ? eveOf : null;
    gl.uniform4f(u('uEve'), ev ? ev.from : 0, ev ? ev.to : 1, ev ? 1 : 0, ev ? ev.span : 1);
    gl.uniform2f(u('uEveN'), ev ? ev.nx : 1, ev ? ev.ny : 1);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_3D, eveSkyTex);
    gl.uniform1i(u('uEveSky'), 8);
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, eveRowTex);
    gl.uniform1i(u('uEveRow'), 9);
    // the photographs on screen, in the window (the nearest the window's middle first)
    let n = 0;
    const list = rects.filter((r) => r[3] > ctop && r[1] < ctop + CH);
    if (list.length > MAX_RECTS) list.sort((a, b) => Math.abs((a[1] + a[3]) / 2 - y - vh / 2) - Math.abs((b[1] + b[3]) / 2 - y - vh / 2));
    for (const r of list) {
      if (n >= MAX_RECTS) break;
      rectData.set(r, n * 4);
      n++;
    }
    gl.uniform4fv(u('uRect[0]'), rectData);
    gl.uniform1i(u('uRectN'), n);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    sample(y, ctop);
    return true;
  };

  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const y = window.scrollY;
    const onScreen = top - y < vh && foot - y > 0 && !document.hidden;
    // the head's image, once the lake is near
    if (!reflFailed && headAt && top - y < (1 + HEAD_NEAR) * vh && foot - y > 0) loadReflect();
    // the canvas's place on the page: the window and a margin above and below, inside the box, a whole number of
    // steps down it (at the foot a part of a step past the box, which clips it)
    const p = clamp(step * Math.round((y - top - MARGIN * vh + boxUp) / step), 0, step * Math.ceil(Math.max(0, boxH - CH) / step));
    if (p !== pan) {
      pan = p;
      canvas.style.transform = `translate3d(0,${pan}px,0)`;
      dirtyDraw = true;
    }
    const covered = opts.occluded?.(y) ?? false;
    visible = onScreen && !covered;
    gainNow = gainAt(y + vh * 0.5);
    // (the afternoon's light is the room's to hand over: it is taken before the inks are given, which follow it,
    // and a still ground is drawn again when it changes)
    if (aft) {
      const was = lightU;
      light();
      if (lightU !== was) dirtyDraw = true;
      evening();
    }
    inks(y);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const st = still();
    // The photograph's water was stirred near its foot while the stage is over the window: the lake's water under
    // it is kept going, with no picture made, until the stage's foot comes up (then it is the lake's as ever) or
    // the photograph's water has settled.
    let under = false;
    if (stirUnder && !visible) {
      if (st || !sim || document.hidden || sinceTouch(now)[0] > oneTune().settle[1] + 1) {
        stirUnder = false;
        sim?.clear();
      } else {
        stepSim(y, dt, now);
        under = true;
      }
    }
    if (!onScreen || covered) {
      // (the head's image has come in under the photograph: the canvas takes its first rows now, so they are there
      // when the photograph's foot comes up)
      if (headPrime && !document.hidden && top - y < (1 + HEAD_NEAR) * vh && foot - y > 0 && draw(y, now)) headPrime = false;
    }
    if (!onScreen) {
      if (under) {
        raf = requestAnimationFrame(frame);
        return;
      }
      last = 0;
      if (sim?.active) sim.clear();
      return; // (woken by the scroll)
    }
    // the clock: on its own, hurried toward the page's minute, never back
    if (pinned !== null) minute = pinned;
    // (a ground that was moving and has dropped to the still tier keeps its minute: nothing runs back)
    else if (st) minute = reduce.matches || !wide.matches ? T_STILL : minute;
    else {
      const tg = target(y);
      // (on its own a minute every AUTO_S seconds, but never more than AHEAD ahead of where the page is)
      if (minute < tg + AHEAD) minute = Math.min(tg + AHEAD, minute + (dt * rate) / AUTO_S);
      if (tg > minute) minute = Math.min(tg, minute + dt * CATCH * rate);
      minute = Math.min(minute, T_MAX);
    }
    if (pinnedT !== null) clockS = pinnedT;
    else if (!st) clockS += dt;
    if (headIn < 1) headIn = st || !visible ? 1 : Math.min(1, headIn + dt / HEAD_IN_S);
    if (opts.feedGovernor && !st && visible && gov.forced === null) gov.frame(dt * 1000, now);
    if (gov.tier !== tier) {
      tier = gov.tier;
      resize();
    }
    if (visible) {
      stirUnder = false;
      if (sim && !st) stepSim(y, dt, now);
      const fps = TIER_FPS[Math.min(4, tier)];
      // (decided once a frame for the one water: the photograph's, at the same rate, is drawn in the same frames)
      const due = oneDrawDue(now, fps);
      if ((due && !st) || dirtyDraw) {
        const t0 = performance.now();
        if (draw(y, now)) {
          dirtyDraw = false;
          if (perf) perfLog.push(performance.now() - t0);
        }
      }
    }
    // (a still ground draws again only when something changes: the scroll wakes it)
    if (!st || dirtyDraw || !linked || !wavesReady) raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  };
  let lastY = NaN;
  const onScroll = () => {
    const y = window.scrollY;
    // (the photographs' holes move with the page: a still ground is drawn again for each new place)
    if (y !== lastY) {
      lastY = y;
      if (still()) dirtyDraw = true;
    }
    wake();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  wide.addEventListener('change', measure);
  reduce.addEventListener('change', measure);
  gov.onChange(() => wake());
  document.addEventListener('visibilitychange', () => {
    last = 0;
    wake();
  });
  measure();
  // (the page's layout settles as its photographs and fonts come in: every change of the host's size is read again,
  // once a frame at most, so the holes under the photographs never stand off them)
  let mRaf = 0;
  const remeasure = () => {
    if (!mRaf) mRaf = requestAnimationFrame(() => { mRaf = 0; measure(); });
  };
  if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(host);
  window.addEventListener('load', remeasure);
  document.fonts?.ready.then(remeasure);
  const handle: DawnHandle = {
    measure,
    minute: () => minute,
    under: () => {
      if (host.firstElementChild !== box) host.prepend(box);
    },
    railFoot,
    state: () => ({ turn: { seen: [...turnSeen].map(([el, L]) => [(el.getAttribute('class') ?? '').split(' ')[0] + (el.textContent ?? '').trim().slice(0, 6), Math.round(L * 1000) / 1000, turnDark.get(el)?.dark ?? null]), old: railOld, cols: [Math.round(colL), Math.round(colR)], read: turnRows ? turnRows.v.reduce((n, x) => n + (x === x ? 1 : 0), 0) : 0, failed: samplerFailed, ...turnPerf, ms: Math.round(turnPerf.ms * 100) / 100 }, minute, clock: clockText(minute), afternoon: aft, top, foot, vw, vh, f, tier, visible, still: still(), canvas: [canvas.width, canvas.height], rects: rects.length, simActive: sim?.active ?? false, simSize: sim?.size ?? [0, 0], simGpuMs: Math.round((sim?.gpuMs() ?? 0) * 100) / 100, simTop: simTop(window.scrollY), stirUnder, footV: (top + footOff) / FORE, clockS, bakeMs, skyline: SKYLINE_DEG, gain: gainNow, railBox, head: headAt ? { ...headAt, complete: top + headAt.run, gone: top + headAt.run + HEAD_REACH * vh, has: reflHas, in: headIn, ms: reflMs, lod: Math.max(0, Math.log2(reflDensity() * (reflHas || 1))), boxTop: box.offsetTop } : null, holes: rects.filter((r) => r[3] - window.scrollY > 0 && r[1] - window.scrollY < vh).map((r) => [Math.round(r[0]), Math.round(r[1] - window.scrollY), Math.round(r[2]), Math.round(r[3] - window.scrollY)]), types: typeBox.filter((b) => !b.sticky && b.bottom - window.scrollY > -110 && b.top - window.scrollY < vh + 110).map((b) => [b.el.className, Math.round(b.left), Math.round(b.top - window.scrollY), Math.round(b.right), Math.round(b.bottom - window.scrollY)]) }),
    destroy() {
      dead = true;
      textWatch?.disconnect();
      leave();
      setFoot(null);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      sim?.destroy();
      box.remove();
    },
  };
  win.__dawn = Object.assign({}, handle, {
    pin: (t: number) => {
      pinnedT = t;
      dirtyDraw = true;
      wake();
    },
  });
  return handle;
}
