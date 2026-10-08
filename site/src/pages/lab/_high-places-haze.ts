// The way into Meteora and Meteora's ground (High places room, pieces 3 and 4): haze rising off the water as a
// bank of cloud, closing over the window, thinning to a Greek afternoon, and staying, thin, as the ground behind
// Meteora's photographs.
//
//   const haze = mount(host, { gap, title, pinned: '.rail__inner > *', dark, ground: meteoraSection, feedGovernor: true });
//
// `host` is the element the passage and the ground lie behind (in the room: the room itself, rail and column
// alike). It must be positioned and its content must stack above z-index 0. `gap` is the passage's own stretch of
// the page (_HighPlacesHaze.astro: GAP_VH tall, with the title in it). `ground` is the element whose top is the
// ground's top (Meteora's section: the gap's foot); the ground runs to `groundTo`'s foot (the host's own by
// default). mount() puts three things in the host, under its content:
//   1. a panel across the gap, the whole width of the host: the pale ground the passage ends on. It comes in over
//      a short stretch of scroll while the haze covers the whole window, so the ground turns from the lake's dark
//      to the afternoon's pale unseen (the host's own background is the dark);
//   2. the pale field, as CSS gradients, the whole width of the host and the whole height of the ground: one
//      continuous field, the same under the rail and the column. High on the page it is the haze's blue-white (the
//      sky of DSC_7821 and the far ridges of DSC_7805, taken pale); down the page it goes to the valley's sunlit
//      green-grey (the brightest of the valley in DSC_7783); and at every height it takes the colours of the
//      photographs beside it (the left-edge colours of each row's first photograph, taken pale), a
//      Gaussian-weighted mean in OKLab that falls to the plain ground away from any photograph. It is measured
//      when the layout changes, never on scroll, and it scrolls with the page;
//   3. one WebGL canvas (the shaders are _high-places-haze-glsl.ts), fixed to the window, drawing from the
//      passage's first haze to the ground's foot: the passage, then the same haze thinned, behind the photographs.
//
// The passage is anchored to the page: everything is a function of `a`, the viewport heights scrolled since the
// gap's top met the foot of the window (timeline() below), so the same place on the page shows the same picture
// from above and from below. Only the drift is on a clock: each layer slides along the horizon by itself, the
// way the modelled 10 m wind blew, and folds slowly. In order:
//   - a bank of cloud comes up from the foot of the window, seen from the side, in four layers at four depths
//     (Jack, October 7, 2026, asking for layered haze like Abisko's bank; until then the haze rose as long bands on one
//     sheet). The farthest comes up with the gap's top: large, pale, flattened by distance. The three nearer ones
//     come up from under the window's foot one after another, each quicker and brighter and finer than the last,
//     slowing as they arrive, so the four stand at four heights the whole way up. Each has heads that rise and
//     fall along its top, a lit crown on each and the head's own shade under it, and is lit from the side the
//     record's sun stood on. None is ever above the gap's top, so nothing of the haze is behind the rows above.
//     The bank's top stands under that line by the height of its heads: its highest heads about a tenth of a
//     screen under the gap's top, most of its top three or four tenths;
//   - as the gap's top leaves the window the heads go on up out of sight and the farthest layer closes over the
//     whole window (the cover, where it always was): from there the window is opaque, the rail included. Under
//     their heads the nearer layers are whole; further down they open into loose masses with air between, so as
//     the heads leave, the window becomes the far haze seen through three sets of nearer cloud, each a different
//     size, each drifting at its own pace, all lit from the one side. The rail's lines (`pinned`) fade out ahead
//     of the haze and are told which ground they stand on (data-haze-on);
//   - as the cover closes the haze's light goes from the afternoon over the water to Meteora's (the sun a wide
//     brightness in it), and under it the ground turns;
//   - the title is up while the window is covered, in an ink computed from the haze under it;
//   - then, with nothing over it, the bank thins: a broad uneven front comes down the window at one pace, and a
//     place thins when the front has come far enough for that place, mass by mass and wisp by wisp. Above the
//     front the bank is not gone: it is thin, the same masses eroded and paler, the far ones behind the near,
//     still lit from the one side, at a strength the record's humidity sets (AIR). The front reaches the foot of
//     the window as the photograph's top comes in, and the last of the bank goes as the photograph rises;
//   - over the last stretch of the gap (SETTLE_SPAN, anchored to the page) the thin bank settles into the
//     backdrop: long thin bands along the horizon, as the haze behind the photographs has always been drawn
//     (BACK, BACK_LOOK: unchanged by the bank's redrawing, so the ground under the photographs is as quiet as it
//     was). From the gap's foot down the picture is the backdrop alone: the same four layers at the same places
//     on the page, moving up with it, behind the photographs, across the rail and the column alike, to the
//     ground's foot. The rail's lines come back over it as the photograph rises. Nothing finishes and nothing
//     restarts.
// In the backdrop the layers also rise slowly, by the wind's northward part (north is up the page), so a band
// crosses a gutter or a line of the rail within a few seconds.
//
// The record (records/generated/high-places/meteora.json, pipeline/high_places_meteora.py; Open-Meteo's archive of
// ECMWF IFS, modelled, not measured): the mean relative humidity of 15:00 to 17:00 EEST on 4 May 2025 sets how
// thick the far layers are and how much haze the afternoon is left with (dry air: thin and broken); the mean 10 m
// wind sets which way the layers drift and rise; the sun's bearing at 16:30 (computed) sets the side the haze is
// lit from. Its colours are the far ridges of DSC_7805 (its shade) and the sky of DSC_7821, as the record has
// them; the warm white the sun leaves on a head takes its hue from the sunlit valley floor of DSC_7799.
//
// Inks: the ground is pale everywhere, under the thickest of the backdrop too, so type on it is dark. The module
// works out a dark ink and the palest muted ink that still holds 4.6:1 on the darkest the backdrop can paint, and
// sets them on the host as --haze-ink and --haze-ink-muted (and the field's top colour as --haze-light).
//
// The title: its opacity follows the scroll. Once it has been fully shown it stays HOLD_MS whatever the scroll
// (a fling would pass it in a tenth of a second): in its place while the passage is still under it, and if the
// page has run on down past the passage, held at the same place in the window on a card of the pale ground fitted
// to its lines (as Abisko's "Click the ice" is), then faded. Going back up past the passage's top ends the hold,
// and a fling back up through its stretch does not bring it up at all. The page's scroll is never held.
//
// Still (reduced motion, below 960 px, ?haze=still, and the governor's last tier when it is taken before the
// passage is reached): one bank drawn once across the gap and anchored to the page, in the same look: its heads
// over the water, the four layers at four heights, closing to a solid bank, the ground turning under it, the
// title in the page on the bank, and an uneven foot thinning onto the pale ground above the photograph; and the backdrop drawn once over the whole ground, held
// where a composed clock puts it, coming in unevenly below the ground's top (a picture in the page: no work on
// scroll). The governor's last tier met on or after the passage holds the moving picture where it had got to: a
// frame when the window has moved, none otherwise. Without WebGL: the panel, as a long turn of the ground, and
// the field. Nothing is drawn while all of it is off screen or the page is hidden; the canvas holds one pixel
// until the passage is near.
//
// In a room (photography/high-places/_meteora.ts; every one of these is off by default, and the lab page is as it
// was): the ground begins at an element inside the section and the haze may end above the ground's foot (`hazeTo`),
// going out unevenly over `fadeBottom`, so what follows stands on the pale field alone; the module lays the dark
// the passage rises from itself (`darkAbove`), so a room's own changing ground never shows under the bank; a kept
// line (`keep`: the room's title) comes back with the passage's title and stays through it; a pinned line that has
// gone on below the ground's foot is given back to the page; hold(on) stops the drawing while another canvas has
// the frames; foot() and --haze-foot say the field's colour at its foot, for whatever ground comes next; the held
// title asks the room for its one card (`titleHeld`), lets go when another title is up, and is not held on the
// way up.
//
// The foot (October 8, 2026; `clear`, a room's; Jack asked, October 7, of the foot of Meteora, that scrolling clear the haze and let the sun come through, first as a glow, then across the water). Until then the field ended on the section's foot
// and the room's sky took its colour out in a level gradient, the sun's disc showing under a sheet that was still
// whole above it. Where the picture moves, the pale ground now gives way as haze does:
//   - behind the ground's last photographs the canvas takes the ground over from the page's field, in the field's
//     own colours, stop for stop (a small texture), over a stretch where neither can be told from the other; the
//     field then goes out under it, above the last photograph's foot, unseen. From there down the pale is the
//     canvas's, whole and flat, the backdrop's bands running on over it, to as far below the ground's foot as the
//     window reaches: what follows comes up on it;
//   - the clearing is the passage's thinning front turned over: it comes up the window as the page comes down,
//     CLEAR_PACE times as fast as the page, so the haze thins where it stands as well as riding up. Above it the
//     pale is whole; under it the pale is a bank's body at two depths, opening mass by mass and wisp by wisp, each
//     place at its own moment, the near depth first (the far one shows behind it, a step bluer), the bands by the
//     same front at their four depths; below it nothing is left. The front is more than two windows wide, so the
//     whole window thins together, further along the lower down. Its far end keeps to the foot of the ground's
//     last photograph (CLEAR_QUIET) until that photograph has left the window, so the photographs keep a quiet
//     pale ground behind and beside them; from there it goes faster;
//   - the sun (`clear.sun`: the room says where it stands in the window). Nothing of it while the haze is whole.
//     With the first of the thinning a warm brightness comes into the haze around its place, wide and soft, and the
//     opening masses are lit from that side. Its own place is held back, the last of its neighbourhood to open, so
//     the disc is seen only once the haze over it has gone, out of a brightness that was already there;
//   - a pinned line is the page's again from where the first of the thinning has come up to it.
// All of it is a function of the scroll; only the drift is on the clock. The still pictures and a page without
// WebGL keep the ground as it was: the field to its foot, and the room's own way out of the pale under it. The
// host carries data-haze-clears while the haze clears itself, for that way out to stand down.
//
// Standing in the haze (October 8, 2026): Meteora's ridges and pillars as flat silhouettes at four depths, outlines
// traced from Jack's photographs of that afternoon (_high-places-pillars.ts, which says where they stand and how
// they move). They are a fourth thing in the host: in the page, straight above the field and the panel and under
// this canvas, so the canvas's thin bands drift in front of them and the bank, while it is whole, hides them: the
// thinning front is what uncovers them. This module lays them out when the layout changes (measureGround) and
// takes the darkest of them into the inks. ?pillars=0 leaves them out.
//
// A change of picture (the governor's last tier taken or left, reduced motion, the window narrowed) empties the
// canvas and puts it away before the other picture is set up, and the title is set afresh: nothing of the one is
// ever shown in the other's place.
//
// Debug: ?haze=<0..1> puts the page at that share of the passage (0: its top at the foot of the window; 1: its
// foot at the top) and pins the clock; ?haze=back puts the page a window below the ground's top (the backdrop,
// beside the first rows) and pins the clock; &hazeat=<seconds> pins the clock alone; ?haze=still; ?haze=off (no
// haze: the panel and the field alone, as without WebGL);
// ?tier=0..4 holds the governor (0: 4.6 MP; 1: 3.2; 2: 2.2; 3: 1.4 at 30 frames a second; 4: the still, or the
// moving picture held at 1.4 MP if it is met on screen).
import record from '../../atmosphere/records/generated/high-places/meteora.json';
import { governor, TIER_MAX } from '../../components/room/governor';
import { BAKE_FRAG, FRAG, VERT } from './_high-places-haze-glsl';
import { canDrift, mount as mountPillars } from './_high-places-pillars';

export type RGB = [number, number, number];
type Lch = [number, number, number];
type Lab = [number, number, number];

/** The passage's stretch of the page, in vh (and where it is a still: STILL_GAP_VH, set in _HighPlacesHaze.astro).
 * 330: the title has gone by a = 1.70 and the photograph's top meets the foot of the window at a = 3.30, so the
 * haze has the window to itself for 1.6 screens. */
export const GAP_VH = 330;
export const STILL_GAP_VH = 130;
/** The title stays this long once fully shown, and takes this long to go when the scroll has left it behind. */
export const HOLD_MS = 1800;
export const FADE_MS = 400;
/** Going back up faster than this share of a window a frame, the title is not brought up. */
export const UP_FAST = 0.035;
/** Where the title's sticky run begins, vh below the gap's top (_HighPlacesHaze.astro uses it). */
export const INTRO_TOP_VH = 20;

// (2.5, 1.8, 1.3, 0.9 until October 5, 2026: at Jack's 2000 x 1200 window at 2x that was half the screen's own
// pixels each way, and he saw it look grainy)
const TIER_MP = [4.6, 3.2, 2.2, 1.4, 4.6];
const NARROW = '(max-width: 959px)';
const STEP = 12; // css px between the field's stops
const CHUNK = 2400; // css px of ground per gradient
const SIGMA = 240; // px: how far a row's colours reach up and down the page

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

// --- the timeline ------------------------------------------------------------------------------------------
// a: viewport heights scrolled since the gap's top met the foot of the window. G: the gap, in viewport heights.
// The gap's top leaves the top of the window at a = 1; its foot (the photograph's top) meets the foot of the
// window at a = G and the top of the window at a = G + 1.
export function timeline(G: number) {
  // the far layer has closed over the whole window (the nearer layers' heads are still going up out of it, and
  // have by about a = 1.3: liftAt)
  const cover = 1.14;
  const thinFrom = cover + 0.44;
  // the thinning front comes down the window the whole of the stretch the haze has to itself: when the
  // photograph's top meets the foot of the window (a = G) only the foot's last tenth has bank left in it, and that
  // goes as the photograph rises
  const thinTo = Math.max(thinFrom + 0.5, G + 0.3);
  const railFrom = Math.max(thinFrom + 0.2, G);
  return {
    /** the air over and between the heads closes over this stretch */
    fillFrom: 1.03,
    cover,
    /** the ground turns under the cover */
    swapFrom: cover + 0.02,
    swapTo: cover + 0.1,
    /** the haze's own light turns, mist to afternoon */
    lightFrom: 1.0,
    lightTo: cover + 0.26,
    titleIn0: cover - 0.02,
    titleIn1: cover + 0.02,
    titleOut0: thinFrom + 0.06,
    titleOut1: thinFrom + 0.12,
    /** the thinning front sets out from above the window here, and is clear of its foot here */
    thinFrom,
    thinTo,
    /** the rail's lines come back over the backdrop, as the photograph rises */
    railFrom,
    railTo: railFrom + 0.24,
  };
}
/** Half the front's width, viewport heights: the bank is whole this far below it and thinned to the backdrop
 * this far above it, and FRONT_WAVE more either way (the front stands higher and lower along the window by that
 * much, and reaches the near layers sooner: the shader's own numbers). */
const FRONT_HALF = 0.3;
const FRONT_WAVE = 0.05 + 0.4 * FRONT_HALF;
const FRONT_NEAR = 0.12;
/** The thinning front's place in the window (0 top .. 1 foot) at a: it comes down from above the window to below
 * its foot at one pace, the whole stretch. It never goes back up. */
export function frontAt(a: number, tl: ReturnType<typeof timeline>) {
  const from = -(FRONT_HALF + FRONT_WAVE + FRONT_NEAR);
  const to = 1 + FRONT_HALF + FRONT_WAVE;
  return from + (to - from) * clamp((a - tl.thinFrom) / (tl.thinTo - tl.thinFrom), 0, 1);
}

// --- colour ------------------------------------------------------------------------------------------------
function labToRgb([L, a, b]: Lab): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((x) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
    return clamp(v, 0, 1) * 255;
  }) as RGB;
}
const toLab = ([l, c, h]: Lch): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const mixLab = (p: Lab, r: Lab, t: number): Lab => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t];
export function lchToRgb(c: Lch): RGB {
  return labToRgb(toLab(c));
}
const lum = (c: RGB) => {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
const contrast = (a: RGB, b: RGB) => ratio(lum(a), lum(b));
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cssRgb = (c: RGB) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;

// The haze's colours, from the record. The frames' own blues are too deep to cover a window with (the far ridge
// of DSC_7805 is at lightness 0.61, the sky of DSC_7821 at 0.74): each keeps its hue and its chroma and is lifted
// to the lightness the haze is drawn at. The shade is the far ridges' blue and is the darkest thing the haze ever
// paints (the inks are worked out against it). The lit colour is a warm white: the record has no warm sky to take
// it from (the horizon of DSC_7821 is a cool white), so it is given the hue of the sunlit valley floor of DSC_7799
// at a white's lightness and a little chroma.
//   A: the bank as it rises off the water. Until October 7, 2026 it rose off February's dark lake and was dim; it
//      rises off the afternoon's bright water now, and a bank is told from bright blue by white heads and
//      grey-blue shade, so its body is pale.
//   B: the afternoon's haze, under the cover.
//   back: the backdrop's own body and light, as they were (HAZE.back): the haze behind the photographs is as it was.
const REC = record as unknown as {
  colours: { valley: { DSC_7783: { light: Lch }; DSC_7799: { light: Lch } } };
  photos: Record<string, { name: string; left: Lch[]; right: Lch[] }>;
};
const HZ = record.colours.haze;
const ridge = HZ.DSC_7805.ridge_far.oklch as Lch;
const ridgeNear = HZ.DSC_7805.ridge_near.oklch as Lch;
const air = HZ.DSC_7805.valley_air.oklch as Lch;
const sky = HZ.DSC_7821.sky_high.oklch as Lch;
const horizon = HZ.DSC_7821.sky_horizon.oklch as Lch;
const ridge21 = HZ.DSC_7821.ridge_far.oklch as Lch;
const valley = REC.colours.valley.DSC_7783.light;
const sunlit = REC.colours.valley.DSC_7799.light;
const midHue = (a: number, b: number, t = 0.5) => a + (((b - a + 540) % 360) - 180) * t;
/** the warm white the sun leaves on a head: the sunlit valley's hue, a white's lightness */
const WARM: Lch = [0.975, 0.014, sunlit[2] - 14];
export const HAZE = {
  farA: lchToRgb([0.84, ridge[1] * 0.6, ridge[2]]),
  nearA: lchToRgb([0.93, sky[1] * 0.55, midHue(sky[2], ridge[2], 0.45)]),
  shadeA: lchToRgb([0.62, ridgeNear[1] * 0.9, ridgeNear[2]]),
  litA: lchToRgb([WARM[0], WARM[1] * 0.8, WARM[2]]),
  farB: lchToRgb([0.765, ridge21[1] * 0.9, midHue(ridge21[2], air[2])]),
  nearB: lchToRgb([0.9, sky[1] * 0.88, sky[2]]),
  shadeB: lchToRgb([0.69, air[1], air[2]]),
  litB: lchToRgb(WARM),
  back: { far: lchToRgb([0.765, ridge21[1] * 0.9, midHue(ridge21[2], air[2])]), near: lchToRgb([0.9, sky[1] * 0.88, sky[2]]), lit: lchToRgb([0.975, horizon[1], horizon[2]]) },
} as const;
/** The dark ink on the haze: near-black in the haze's own hue. The pale one is for a record that drew it dark. */
const INK_DARK = lchToRgb([0.17, 0.03, ridge[2]]);
const INK_PALE: RGB = [246, 243, 237];
/** The darkest the haze is painted at a turn t: its shade (the unlit side of a head or a band). */
const hazeFloor = (t: number): RGB => mixRgb(HAZE.shadeA, HAZE.shadeB, t);
/** The title's ink for the haze under it at a turn t, and for the pale ground it leaves. */
export function titleInk(t: number, light: RGB): RGB {
  return Math.min(contrast(INK_DARK, hazeFloor(t)), contrast(INK_DARK, light)) >= 4.5 ? INK_DARK : INK_PALE;
}

// --- the pale field's colours, from the record -----------------------------------------------------------------
/** haze blue-white: the sky's lightness taken pale, its hue half way to the ridges' */
const TOP: Lch = [0.905, Math.min(0.028, sky[1] * 0.85), midHue(sky[2], ridge[2])];
/** the valley's sunlit green-grey, taken pale (its chroma kept: it is a grey with green in it) */
const LOW: Lch = [0.915, Math.min(0.03, valley[1] * 1.5), midHue(valley[2], 140, 0.5)];
const RIDGE_HUE = ridge[2];
/** The field's plain colours, top and low (for a page that wants them without a ground of its own). */
export const FIELD = { top: lchToRgb(TOP), low: lchToRgb(LOW) } as const;
/** A photograph's edge colour as a tint of the pale ground. */
function tint([l, c, h]: Lch, ground: Lab): Lab {
  const L = clamp(ground[0] + (l - ground[0]) * 0.1, 0.885, 0.935);
  const C = Math.min(0.036, c * 0.55);
  const w = Math.min(1, c / 0.03);
  return [L, C * Math.cos((h * Math.PI) / 180) * w + ground[1] * (1 - w), C * Math.sin((h * Math.PI) / 180) * w + ground[2] * (1 - w)];
}

// --- the record --------------------------------------------------------------------------------------------
const MEAN = record.mean;
/** 0 (dry: thin, broken far layers) .. 1 (wet: full ones), from the modelled relative humidity */
const DENSITY = clamp((MEAN.rh_pct - 20) / 60, 0, 1);
/** the layers drift along the horizon with the 10 m wind's east-west part (north up the page), never quite still */
const EAST = (MEAN.wind10.to_east_ms < 0 ? -1 : 1) * Math.max(0.7, Math.abs(MEAN.wind10.to_east_ms));
/** and, in the backdrop, up or down the page with its north-south part too, in the same proportion */
const NORTH = MEAN.wind10.to_north_ms * (Math.abs(EAST) / Math.max(0.05, Math.abs(MEAN.wind10.to_east_ms)));
/** towards the light, in the picture: the sun's bearing with north up (west of south: from the left), from above */
const SUN = record.sun;
const LIGHT: [number, number] = (() => {
  const x = Math.sin((SUN.azimuth_deg * Math.PI) / 180) * Math.cos((SUN.altitude_deg * Math.PI) / 180);
  const y = -Math.sin((SUN.altitude_deg * Math.PI) / 180);
  const n = Math.hypot(x, y) || 1;
  return [x / n, y / n];
})();

// --- the layers --------------------------------------------------------------------------------------------
// In viewport heights. The farthest layer's top line is the gap's top, a margin m under it, from the start: the
// haze comes up with the page, and nothing of it is ever above that line (the shader's ceiling). Each nearer
// layer's line starts further under it (lag: under the window's foot at first) and catches it up, quicker the
// nearer it is and slowing as it arrives (lagAt), so through the whole rise the four stand at four heights and
// move at four paces; from a = until on, a layer is anchored to the page, under the cover and behind the
// photographs. v is its drift, viewport heights a second at a wind of 1 m/s (u: its pace in the backdrop, where
// it goes the wind's whole way, across and up the page; the far layers, whose bands are the ones seen there, are
// not left as slow as they are in the bank).
// A layer's look as a bank (the shader's bank()): freq, its main billows' cycles per viewport height; amp, how far
// its heads stand over the valleys between them; depth, from a head's top to where it is solid; room, how far
// under its line its highest head stands (its wisps go that far up); flat, how far distance flattens it; open,
// how far it opens into loose masses deep under its heads (the farthest not at all: it is the one the cover
// closes); crown and shade, how bright a head's crown is and how deep the shade under it. Thinned (above the
// front): eroded by `erode`, left at `left` of its strength, times what the record's humidity leaves (AIR).
interface Look {
  freq: number;
  alpha: number;
  amp: number;
  depth: number;
  contrast: number;
  soft: number;
  seed: number;
  room: number;
  tone: number;
  thin: number;
  open: number;
  fill: number;
  flat: number;
  crown: number;
  shade: number;
  erode: number;
  left: number;
  /** its light: how strongly its large masses are lit, how much of its fine relief is lit inside it, how far
   *  distance pales its shade */
  mass: number;
  fine: number;
  pale: number;
}
/** A layer as the backdrop has it (the shader's back()): the long bands behind the photographs, as they were. */
interface BackLook {
  freq: number;
  alpha: number;
  contrast: number;
  soft: number;
  stretch: number;
  solid: number;
  keep: number;
  /** the cover's fill closed it: it is at full strength under the bands */
  filled: boolean;
}
const far = (x: number) => x * (0.7 + 0.3 * DENSITY);
const LAYERS: { m: number; lag: number; until: number; v: number; u: number; look: Look; back: BackLook }[] = [
  {
    m: 0.03, lag: 0, until: 1, v: 0.004, u: 0.009,
    look: { freq: 1.6, alpha: far(1.15), amp: 0.3, depth: 0.24, contrast: 1.6, soft: 0.52, seed: 0.13, room: 0.12, tone: 0, thin: (1 - DENSITY) * 0.1, open: 0, fill: 1, flat: 1.4, crown: 0.32, shade: 0.12, erode: 0.4, left: 0.8, mass: 1.7, fine: 0.2, pale: 0.5 },
    back: { freq: 2.0, alpha: far(0.86), contrast: 2.0, soft: 0.6, stretch: 5.0, solid: 1, keep: 0.35, filled: true },
  },
  {
    m: 0.03, lag: 0.22, until: 1.25, v: 0.0065, u: 0.0105,
    look: { freq: 1.95, alpha: far(1.2), amp: 0.32, depth: 0.24, contrast: 1.5, soft: 0.48, seed: 0.41, room: 0.14, tone: 0.4, thin: (1 - DENSITY) * 0.08, open: 0.45, fill: 0, flat: 1.28, crown: 0.3, shade: 0.14, erode: 0.14, left: 0.7, mass: 1.5, fine: 0.22, pale: 0.4 },
    back: { freq: 2.8, alpha: far(0.9), contrast: 1.9, soft: 0.6, stretch: 4.6, solid: 0.5, keep: 0.85, filled: false },
  },
  {
    m: 0.03, lag: 0.46, until: 1.35, v: 0.01, u: 0.012,
    look: { freq: 2.4, alpha: far(1.25), amp: 0.34, depth: 0.2, contrast: 1.45, soft: 0.44, seed: 0.67, room: 0.17, tone: 0.72, thin: (1 - DENSITY) * 0.04, open: 0.5, fill: 0, flat: 1.16, crown: 0.26, shade: 0.18, erode: 0.16, left: 0.66, mass: 1.3, fine: 0.22, pale: 0.3 },
    back: { freq: 3.8, alpha: far(0.96), contrast: 1.9, soft: 0.55, stretch: 4.0, solid: 0.55, keep: 0.85, filled: false },
  },
  {
    m: 0.03, lag: 0.8, until: 1.45, v: 0.014, u: 0.014,
    look: { freq: 3.0, alpha: 1, amp: 0.32, depth: 0.17, contrast: 1.45, soft: 0.3, seed: 0.89, room: 0.2, tone: 1, thin: 0, open: 0.55, fill: 0, flat: 1.1, crown: 0.26, shade: 0.22, erode: 0.18, left: 0.66, mass: 1.3, fine: 0.25, pale: 0.2 },
    back: { freq: 5.0, alpha: 1, contrast: 2.0, soft: 0.5, stretch: 3.6, solid: 0.6, keep: 0.85, filled: false },
  },
];
/** How far under the gap's top (and its margin) a layer's line stands at a: none for the farthest; a nearer one
 *  sets out `lag` under it and has caught it up by `until`, slowing as it arrives. */
const lagAt = (i: number, a: number) => LAYERS[i].lag * Math.pow(clamp(1 - a / LAYERS[i].until, 0, 1), 1.6);
/** A moving layer's top line at a, viewport heights from the top of the window. */
const lineAt = (i: number, a: number) => 1 - a + LAYERS[i].m + lagAt(i, a);
/** As the gap's top leaves the window each layer's heads go on up past its line, out of sight, over LIFT_SPAN of
 *  a screen (its pattern stays where it was): from there the window is under the layers' bodies. A head has its
 *  `room` to rise through before it meets the ceiling, and the ceiling has left the window by then. */
const LIFT = 1.0;
const LIFT_SPAN = 0.45;
const liftAt = (a: number) => LIFT * smooth((a - 1) / LIFT_SPAN);
/** The steps towards the sun the shading takes, over a layer's freq (viewport heights): a short one for its fine
 *  relief, a longer one for its masses, which are read blurred to about LIGHT_MIP mip levels (a 1,024 px noise
 *  whose coarsest masses are 256 texels across: level 3.1 is some 9 texels, so four octaves of mass are left and
 *  the grain is gone). */
const LIGHT_STEP = 0.12;
const LIGHT_REACH = 0.13;
const LIGHT_MIP = 3.1;
/** the still bank's top lines, viewport heights below the gap's top */
const STILL_LINES = [0.03, 0.07, 0.12, 0.16];
const STILL_CLOCK = 7.3;

// --- the backdrop --------------------------------------------------------------------------------------------
/** How much haze the dry afternoon is left with, from the modelled humidity: 0.5 at this record's 33%, more in
 * wetter air. */
const AIR = 0.37 + 0.6 * DENSITY;
/** What each layer is left as where the bank has settled into the backdrop, farthest first. thin: how far it is
 * opened into bands (the far layer, the solid one, the furthest); alpha: its strength, times AIR (0.92, 0.82,
 * 0.72, 0.6 at this record: the far, blue bands the strongest, since they are what shows on a pale ground). */
const BACK = [
  { thin: 0.52, alpha: 1.84 },
  { thin: 0.3, alpha: 1.64 },
  { thin: 0.33, alpha: 1.44 },
  { thin: 0.4, alpha: 1.2 },
].map((b) => ({ thin: b.thin, alpha: Math.min(1, b.alpha * AIR) }));
/** Its look: how flat its light is, how far the near layers go to the far blue, how much of the sun's brightness
 * it keeps; how soft its bands' edges are against the bank's, how far the far bands go to the shade's deeper blue;
 * how far the long slow masses are damped, and how strongly the bands are drawn in their place. */
const BACK_LOOK = [0.4, 0.55, 0.6, 0.62, 0.65, 0.7, 1.9] as const;
/** The thin bank settles into the backdrop over the last SETTLE_SPAN of a screen of the gap, and has by
 *  SETTLE_END of a screen above its foot (the opening photograph's top): the haze behind the photographs is the
 *  backdrop alone. */
const SETTLE_SPAN = 0.7;
const SETTLE_END = 0.08;
/** The still backdrop: its clock, and how far below the ground's top it has come in (viewport heights). */
const BACK_STILL_CLOCK = 52;
const BACK_STILL_HEAD = 0.4;

// --- the foot: where a room's ground gives way to the ground under it ---------------------------------------------
/** The clearing's front: its width (viewport heights: two windows and more, so the whole window thins together,
 *  further along the lower down, and the haze at its top is well open before the last at its foot has gone), and how fast the line the pale is whole above comes up
 *  the window against the page (1: with the page; faster, the haze thins where it stands as well as riding up):
 *  CLEAR_PACE while the ground's last photograph is in the window, going to CLEAR_PACE_ON once it has left, over
 *  about CLEAR_EASE of a screen. */
const CLEAR_W = 2.2;
const CLEAR_PACE = 2;
const CLEAR_PACE_ON = 3.2;
const CLEAR_EASE = 0.15;
/** Where the line the pale is whole above stands at a scroll position, viewport heights from the top of the window
 *  (d: viewport heights scrolled since it met the top of the window). */
const wholeAt = (d: number) => -(CLEAR_PACE * d + ((CLEAR_PACE_ON - CLEAR_PACE) * Math.max(0, d) ** 2) / (Math.max(0, d) + CLEAR_EASE));
/** From the front's middle to where the pale is whole above it, and gone below it (the shader's own numbers: half
 *  its width, and how far it stands higher and lower along the window); the near things go CLEAR_NEAR sooner. */
const CLEAR_ZONE = CLEAR_W / 2 + 0.06 + 0.2 * CLEAR_W;
const CLEAR_NEAR = 0.1;
/** Where the line the pale is whole above stands against the foot of the ground's last photograph while that
 *  photograph is in the window (viewport heights under it; negative: above it). It is the front's far end: for a
 *  fifth of a window under it only the first few places have begun to thin, and only in the near depth, with the
 *  far one whole behind, so beside the photograph's last tenth the ground is still the flat pale. */
const CLEAR_QUIET = -0.15;
/** The page's field goes out, unseen under the canvas's ground, over the first of these, ending the second above
 *  that photograph's foot; the canvas's ground has come in, in the field's own colours, over the first of the
 *  other pair, ending the second above where the field begins to go (viewport heights). */
const FIELD_OUT = [0.14, 0.02] as const;
const GROUND_IN = [0.11, 0.03] as const;
/** The low sun's light in the haze by default: between the aureole and the core the room's sky is drawn with at
 *  that hour (photography/high-places/_night.ts). */
const GOLD: RGB = [254, 239, 205];
/** The pale as haze, two depths, far then near: drift (viewport heights a second at a wind of 1 m/s) and the
 *  freq the shader draws each at. */
const MASS = [
  { v: 0.004, freq: 1.45 },
  { v: 0.01, freq: 2.3 },
] as const;

export interface HazeOptions {
  /** the passage's stretch of the page */
  gap: HTMLElement;
  /** the title in it */
  title?: HTMLElement | null;
  /** lines pinned in the window that the haze passes behind (a sticky rail's): a selector, within the host */
  pinned?: string;
  /** the ground the passage rises from, sRGB 0..255 */
  dark: RGB;
  /** the element whose top is the pale ground's top (Meteora's section, the gap's foot) */
  ground: HTMLElement;
  /** the element whose foot is the ground's foot (the host's, by default) */
  groundTo?: HTMLElement;
  /** px over which the haze goes, unevenly, above its foot (none by default: the ground runs to the page's end);
   *  a function is given the window's height */
  fadeBottom?: number | ((vh: number) => number);
  /** report frame intervals to the room's governor (a lab page has no room loop to do it) */
  feedGovernor?: boolean;
  /** told when the canvas starts and stops drawing: one heavy canvas at a time */
  onActive?: (active: boolean) => void;
  // --- for a room (all off by default: the lab page is as it was) ------------------------------------------------
  /** the element whose top is the haze's foot: from there to the ground's foot the ground is the pale field alone
   *  (default: the haze runs to the ground's foot) */
  hazeTo?: HTMLElement;
  /** lines among `pinned` that come back as soon as the window is covered, with the passage's own title, in the
   *  ink the haze needs, and stay through the passage (a room's title): a selector, within the host */
  keep?: string;
  /** the dark the passage rises from, laid by the module itself under everything else in the host, from this many
   *  px above the gap's top to the gap's foot (a function is given the window's height): for a host whose own
   *  ground there is some other colour, or changes. It comes in over its first px, which the page keeps covered */
  darkAbove?: number | ((vh: number) => number);
  /** The title's place among a room's held titles (photography/high-places/_held.ts): given what to do when it
   *  must let go, it returns the room's one card to ask for. Held past the passage the title takes the card only
   *  when it may (take() over 0: its opacity), lets go when told, says when it is up in its own place at the top of
   *  the window (here), and is not held while the visitor is going up (up). */
  titleHeld?: (letGo: () => void) => { here(on: boolean): void; take(): number; drop(): void; up(): boolean };
  /** The ground gives way at its foot to whatever the room has under it there (see "The foot" in the head). `under`:
   *  about what it opens on, sRGB (the thinnest of the haze takes a little of it). `sun`: where the low sun stands
   *  under the haze, px in the window, at a scroll position (null: none there). `light`: its light in the haze. */
  clear?: { under: RGB; sun?: (scrollY: number) => { x: number; y: number } | null; light?: RGB };
}
export interface HazeHandle {
  destroy(): void;
  measure(): void;
  /** whether the canvas is drawing */
  active(): boolean;
  /** the field's colour at its top, sRGB */
  light(): RGB;
  /** hold the clock at a value, or let it run again (for the checks) */
  at(seconds: number | null): void;
  /** what the passage is doing now (for the checks) */
  state(): Record<string, number | string | boolean>;
  /** draw now and read the canvas back: its least and mean alpha over the window (for the checks) */
  probe(): { min: number; mean: number; max: number; clear: number } | null;
  /** draw nothing while held (another heavy canvas has the frames); let go, it draws where the page now is */
  hold(on: boolean): void;
  /** the field's colour at its foot, sRGB (also on the host as --haze-foot) */
  foot(): RGB;
}

interface Pinned {
  el: HTMLElement;
  /** its place in the window while its rail is stuck, px; NaN when it is not pinned at all */
  top: number;
  bottom: number;
  o: string;
  on: string;
  /** one of the `keep` lines */
  keep: boolean;
}

export function mount(host: HTMLElement, options: HazeOptions): HazeHandle {
  const q = new URLSearchParams(location.search);
  const dbg = q.get('haze') ?? '';
  const pinP = /^(\d+(\.\d+)?|\.\d+)$/.test(dbg) ? clamp(Number(dbg), 0, 1) : null;
  const pinBack = dbg === 'back';
  let pinClock: number | null = q.has('hazeat') ? Number(q.get('hazeat')) || 0 : pinP !== null || pinBack ? 40 : null;
  const { gap, title = null } = options;
  const gov = governor();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia(NARROW);
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };

  // --- the three things in the host --------------------------------------------------------------------------
  const panel = document.createElement('div');
  panel.setAttribute('aria-hidden', 'true');
  panel.dataset.hazePanel = '';
  panel.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;opacity:0';
  const field = document.createElement('div');
  field.setAttribute('aria-hidden', 'true');
  field.dataset.hazeField = '';
  field.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;overflow:hidden;overflow:clip';
  const fieldGround = document.createElement('div');
  fieldGround.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0';
  // the still backdrop: a picture in the page, drawn once (a 2D canvas the WebGL one is copied into)
  const backStill = document.createElement('canvas');
  backStill.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:none';
  backStill.width = backStill.height = 1;
  field.append(fieldGround, backStill);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.hazeCanvas = '';
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;z-index:0;pointer-events:none;display:block;visibility:hidden';
  canvas.width = canvas.height = 1;
  // the panel and the field under every other ground layer; the canvas over them all, under the host's content
  host.prepend(panel, field);
  // Meteora's ridges and pillars, standing in the haze (_high-places-pillars.ts): in the page, straight above the
  // field and the panel and under the canvas, so the canvas's thin bands drift in front of them and the bank,
  // while it is whole, hides them: the thinning front is what uncovers them
  const pillars = mountPillars(field);
  // (a room's own dark, under the panel: options.darkAbove)
  const under = options.darkAbove !== undefined ? document.createElement('div') : null;
  if (under) {
    under.setAttribute('aria-hidden', 'true');
    under.dataset.hazeUnder = '';
    under.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none';
    host.prepend(under);
  }
  const vhOpt = (v: number | ((vh: number) => number) | undefined) => (typeof v === 'function' ? v(window.innerHeight) : (v ?? 0));
  let firstContent: Element | null = field.nextElementSibling;
  while (firstContent && firstContent.getAttribute('aria-hidden') === 'true') firstContent = firstContent.nextElementSibling;
  host.insertBefore(canvas, firstContent);

  // --- GL ------------------------------------------------------------------------------------------------------
  let gl: WebGLRenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let noise: WebGLTexture | null = null;
  let fieldTex: WebGLTexture | null = null; // the field's colours down its last stretch, for the foot
  let lost = false;
  const U: Record<string, WebGLUniformLocation | null> = {};
  const initGL = (): boolean => {
    try {
      gl = gl ?? (canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false }) as WebGLRenderingContext | null);
      if (!gl) return false;
      const g = gl;
      const program = (fs: string) => {
        const sh = (type: number, src: string) => {
          const s = g.createShader(type)!;
          g.shaderSource(s, src);
          g.compileShader(s);
          if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(`haze shader: ${g.getShaderInfoLog(s)}`);
          return s;
        };
        const p = g.createProgram()!;
        g.attachShader(p, sh(g.VERTEX_SHADER, VERT));
        g.attachShader(p, sh(g.FRAGMENT_SHADER, fs));
        g.bindAttribLocation(p, 0, 'aPos');
        g.linkProgram(p);
        if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(`haze program: ${g.getProgramInfoLog(p)}`);
        return p;
      };
      const buf = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      // bake the noise once
      const N = 1024;
      const bake = program(BAKE_FRAG);
      noise = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, noise);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.REPEAT);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      const fb = g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER, fb);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, noise, 0);
      g.viewport(0, 0, N, N);
      g.useProgram(bake);
      g.uniform2f(g.getUniformLocation(bake, 'uSize'), N, N);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.deleteFramebuffer(fb);
      g.deleteProgram(bake);
      // read small, a band is the mean of what is under it, not a sample of it
      g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      fieldTex = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, fieldTex);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
      prog = program(FRAG);
      g.useProgram(prog);
      for (const u of ['uRes', 'uDpr', 'uVH', 'uTime', 'uNoise', 'uA', 'uB', 'uC', 'uD', 'uT', 'uL', 'uP', 'uQ', 'uBack', 'uBkTone', 'uFarA', 'uNearA', 'uShadeA', 'uLitA', 'uUnderA', 'uFarB', 'uNearB', 'uShadeB', 'uLitB', 'uUnderB', 'uBkFar', 'uBkNear', 'uBkLit', 'uCeil', 'uTurn', 'uFill', 'uFront', 'uSettle', 'uLight', 'uGlow', 'uFoot', 'uHead', 'uClear', 'uGnd', 'uSun', 'uMass', 'uGold', 'uOpen', 'uField'])
        U[u] = g.getUniformLocation(prog, u);
      g.disable(g.BLEND);
      return true;
    } catch (e) {
      console.warn(e);
      return false;
    }
  };
  // (?haze=off: as a browser without WebGL has it)
  let ok = dbg !== 'off' && initGL();

  // --- layout: read when the page's layout changes, never on scroll ---------------------------------------------
  type Mode = 'live' | 'still' | 'plain';
  let mode: Mode = 'plain';
  let W = 0;
  let H = 0;
  let hostTop = 0;
  let hostW = 0;
  let gapTop = 0; // document px
  let gapH = 0;
  let G = GAP_VH / 100;
  let tl = timeline(G);
  let groundTop = 0; // document px
  let groundH = 0;
  let hazeH = 0; // the haze's own stretch of the ground, from its top (the ground's whole height without options.hazeTo)
  let aEnd = G + 1; // a at which the haze's foot leaves the top of the window
  let light: RGB = FIELD.top as RGB;
  let lightCss = cssRgb(light);
  let footRgb: RGB = FIELD.low as RGB;
  let holding = false;
  // the foot (options.clear, where the picture moves), page px: the canvas's ground comes in from c0 to c1; the pale
  // is whole to `quiet` until the front has come; the first of the thinning is at the foot of the window at
  // `from`, the last of the haze has gone at `to`; tex0 and texRun place the field's colours
  /** viewport heights scrolled, from the whole line meeting the top of the window, until the last of the haze has gone */
  const goneAfter = () => {
    let d = 0;
    // (a place has gone when the front is 0.27 of its width past it: the shader's own number)
    while (d < 4 && wholeAt(d) > -(2 * CLEAR_ZONE - 0.23 * CLEAR_W)) d += 0.005;
    return d;
  };
  let gives = { on: false, c0: 0, c1: 0, quiet: 0, from: 0, to: 0, tex0: 0, texRun: 1 };
  let inks = { ink: '', muted: '', onField: 0, onHaze: 0, mutedOnHaze: 0, floor: '' };
  let pinned: Pinned[] = [];
  let titleTop = 0; // where the sticky title rests, window px
  let titleH = 0;
  let titleLeft = 0;
  let titleW = 0;
  let stuckFrom = 0;
  let stuckTo = 0;
  let stillKey = '';
  let backKey = '';
  let still = { canvasH: 0, fill0: 0, fill1: 0, turn0: 0, turn1: 0, title: 0, foot: 0, footFade: 0, groundFrom: 0, groundTo: 0 };
  let stillTitleH = 0;
  let tier = gov.tier;
  let tierStill = gov.tier >= TIER_MAX;
  const aNow = () => (window.scrollY + H - gapTop) / Math.max(1, H);

  const wantMode = (): Mode => {
    if (!ok || lost) return 'plain';
    // the governor's last tier becomes the still only while the passage is still below the window: the still and
    // the moving picture are composed differently, and the still's gap is shorter. Met later, it holds the moving
    // one (frame() below)
    const t = gov.tier >= TIER_MAX;
    if (t !== tierStill && aNow() <= -0.05) tierStill = t;
    return reduce.matches || narrow.matches || dbg === 'still' || tierStill ? 'still' : 'live';
  };

  /** An element's box as it is laid out: less any translation it, or a box it is in, is under (a room's photograph
   *  on its way in). Without one, as on the lab page, its box as it is. */
  const settled = (el: Element): { top: number; bottom: number; left: number; height: number } => {
    const r = el.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    for (let p: Element | null = el; p && p !== host; p = p.parentElement) {
      const t = getComputedStyle(p).transform;
      if (!t || t === 'none') continue;
      const m = new DOMMatrixReadOnly(t);
      dx += m.m41;
      dy += m.m42;
    }
    return { top: r.top - dy, bottom: r.bottom - dy, left: r.left - dx, height: r.height };
  };
  const stickyOf = (el: HTMLElement): HTMLElement | null => {
    for (let p: HTMLElement | null = el; p && p !== host; p = p.parentElement) if (getComputedStyle(p).position === 'sticky') return p;
    return null;
  };

  /** The field's colour y px below its top: the plain ground, and the colours of the rows beside it. */
  const fieldAt = (y: number, rows: { top: number; bottom: number; stops: Lch[] }[]): Lab => {
    const base = mixLab(toLab(TOP), toLab(LOW), smooth((y - H * 0.6) / Math.max(1, Math.min(groundH, H * 3.2))));
    let wsum = 0;
    const acc: Lab = [0, 0, 0];
    for (const r of rows) {
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d > SIGMA * 3) continue;
      const w = Math.exp(-0.5 * (d / SIGMA) ** 2);
      const u = clamp((y - r.top) / Math.max(1, r.bottom - r.top), 0, 1) * (r.stops.length - 1);
      const i = Math.min(r.stops.length - 2, Math.floor(u));
      const c = mixLab(tint(r.stops[i], base), tint(r.stops[i + 1], base), u - i);
      acc[0] += c[0] * w;
      acc[1] += c[1] * w;
      acc[2] += c[2] * w;
      wsum += w;
    }
    if (wsum <= 0) return base;
    // the ground's very top is the plain haze, whatever stands under it: the passage ends on one colour
    const k = Math.min(1, wsum) * 0.85 * smooth(y / (H * 0.5));
    return mixLab(base, [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum], k);
  };

  const measureGround = (hr: DOMRect) => {
    const fr = settled(options.ground);
    const top = fr.top - hr.top;
    const foot = options.groundTo ? options.groundTo.getBoundingClientRect().bottom - hr.top : hr.height;
    groundTop = fr.top + window.scrollY;
    groundH = Math.max(0, Math.round(foot - top));
    hazeH = options.hazeTo ? clamp(Math.round(options.hazeTo.getBoundingClientRect().top - hr.top - top), 0, groundH) : groundH;
    field.style.top = `${Math.round(top)}px`;
    field.style.height = `${groundH}px`;
    backStill.style.height = hazeH < groundH ? `${hazeH}px` : '100%';
    // each row's first photograph (the one beside the rail), with its left-edge colours
    const firsts = new Map<number, { left: number; top: number; bottom: number; stops: Lch[] }>();
    let lastBottom = -1; // the foot of the ground's last photograph, px below the ground's top
    for (const el of host.querySelectorAll<HTMLElement>('[data-photo]')) {
      const rec = REC.photos[el.dataset.photo ?? ''];
      if (!rec) continue;
      const r = settled(el.querySelector('img') ?? el);
      if (r.height < 2) continue;
      const row = { left: r.left, top: r.top - hr.top - top, bottom: r.bottom - hr.top - top, stops: rec.left };
      if (row.top > 0 && row.bottom <= groundH + 2) lastBottom = Math.max(lastBottom, row.bottom);
      const key = Math.round(row.top / 8);
      const was = firsts.get(key);
      if (!was || row.left < was.left) firsts.set(key, row);
    }
    const rows = [...firsts.values()];
    const stops = Math.max(2, Math.ceil(groundH / STEP) + 1);
    const sun: RGB[] = [];
    for (let i = 0; i < stops; i++) sun.push(labToRgb(fieldAt(i * STEP, rows)));
    light = sun[0];
    lightCss = cssRgb(light);
    footRgb = sun[sun.length - 1];
    // The foot. Where the picture moves and the room's ground gives way (options.clear), the field goes out above
    // the last photograph's foot, over a stretch where the canvas has the ground in the field's own colours (a
    // texel a stop), and the canvas's ground is what thins and clears. Anywhere else the field runs to its foot.
    const m = mode;
    const clears = !!options.clear && m === 'live' && !!gl && !!fieldTex;
    let out0 = Infinity; // the field goes out from here to here, px below its top
    let out1 = Infinity;
    if (clears) {
      const lb = lastBottom > 0 ? lastBottom : groundH - 0.12 * H;
      out1 = lb - FIELD_OUT[1] * H;
      out0 = out1 - FIELD_OUT[0] * H;
      const c1 = out0 - GROUND_IN[1] * H;
      const c0 = c1 - GROUND_IN[0] * H;
      const quiet = groundTop + Math.min(groundH, lb + CLEAR_QUIET * H);
      const i0 = clamp(Math.floor(c0 / STEP) - 2, 0, stops - 2);
      const n = stops - i0;
      const px = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) px.set([Math.round(sun[i0 + i][0]), Math.round(sun[i0 + i][1]), Math.round(sun[i0 + i][2]), 255], i * 4);
      gl!.activeTexture(gl!.TEXTURE1);
      gl!.bindTexture(gl!.TEXTURE_2D, fieldTex);
      gl!.pixelStorei(gl!.UNPACK_ALIGNMENT, 1);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 1, n, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, px);
      gl!.activeTexture(gl!.TEXTURE0);
      gives = { on: true, c0: groundTop + c0, c1: groundTop + c1, quiet, from: quiet - H / CLEAR_PACE, to: quiet + goneAfter() * H, tex0: groundTop + (i0 - 0.5) * STEP, texRun: n * STEP };
    } else gives = { ...gives, on: false };
    // (said on the host: a room's own way out of the pale, under the foot, stands down while the haze clears itself)
    host.toggleAttribute('data-haze-clears', gives.on);
    const stop = (i: number) => {
      const o = clears ? 1 - smooth((i * STEP - out0) / Math.max(1, out1 - out0)) : 1;
      return o >= 0.999 ? cssRgb(sun[i]) : `rgb(${sun[i].map((v) => Math.round(v)).join(' ')} / ${o.toFixed(3)})`;
    };
    // the page's own ground: gradients in chunks
    const parts: string[] = [];
    const per = Math.round(CHUNK / STEP);
    for (let i0 = 0; i0 < stops - 1; i0 += per) {
      if (i0 * STEP >= out1) break;
      const i1 = Math.min(stops - 1, i0 + per);
      const cs: string[] = [];
      for (let i = i0; i <= i1; i += 2) cs.push(`${stop(Math.min(i, i1))} ${(Math.min(i, i1) - i0) * STEP}px`);
      if ((i1 - i0) % 2) cs.push(`${stop(i1)} ${(i1 - i0) * STEP}px`);
      parts.push(`<div style="position:absolute;left:0;right:0;top:${i0 * STEP}px;height:${(i1 - i0) * STEP}px;background:linear-gradient(to bottom,${cs.join(',')})"></div>`);
    }
    fieldGround.innerHTML = parts.join('');
    // the silhouettes: from where the bank has thinned (a screen below the gap's top: nothing above that is ever
    // seen through it; under a still bank, from where it has closed) to the ground's foot. Laid here, when the
    // layout changes, and never touched on scroll
    const pTop = gapTop - hostTop + (m === 'live' ? H : m === 'still' ? 0.66 * H : Math.max(0, gapH - 0.12 * H));
    pillars.layout({
      hostW: hr.width,
      H,
      top: pTop,
      height: top + groundH - pTop,
      topDoc: hostTop + pTop,
      stageFoot: gapTop - hostTop + gapH - pTop,
      groundTop: top - pTop,
      groundH,
      colLeft: fr.left - hr.left,
      pale: light,
      lit: HAZE.back.lit as RGB,
      sunLeft: LIGHT[0] < 0,
      drift: m === 'live' && canDrift(),
      stage: m === 'live',
    });
    // the inks, from the darkest the backdrop can paint on the field: every layer over a place at its full
    // strength, in the haze's shade; and the darkest silhouette, bare and under that much haze
    const most = 1 - BACK.reduce((t, b) => t * (1 - b.alpha), 1);
    let floor = 1;
    let floorRgb: RGB = light;
    let pale = 0;
    for (const c of sun) {
      const d = mixRgb(c, HAZE.shadeB, most);
      if (lum(d) < floor) {
        floor = lum(d);
        floorRgb = d;
      }
      pale = Math.max(pale, lum(c));
    }
    const sil = pillars.floor();
    if (sil)
      for (const d of [sil, mixRgb(sil, HAZE.shadeB, most)])
        if (lum(d) < floor) {
          floor = lum(d);
          floorRgb = d;
        }
    const ink = lchToRgb([0.22, 0.03, RIDGE_HUE]);
    let muted = ink;
    for (let L = 0.5; L >= 0.22; L -= 0.005) {
      const c = lchToRgb([L, 0.025, RIDGE_HUE]);
      if (ratio(lum(c), floor) >= 4.6) {
        muted = c;
        break;
      }
    }
    inks = { ink: cssRgb(ink), muted: cssRgb(muted), onField: ratio(lum(ink), pale), onHaze: ratio(lum(ink), floor), mutedOnHaze: ratio(lum(muted), floor), floor: cssRgb(floorRgb) };
    host.style.setProperty('--haze-ink', inks.ink);
    host.style.setProperty('--haze-ink-muted', inks.muted);
    host.style.setProperty('--haze-light', lightCss);
    host.style.setProperty('--haze-foot', cssRgb(footRgb));
  };

  const measure = () => {
    W = document.documentElement.clientWidth;
    H = window.innerHeight;
    const hr = host.getBoundingClientRect();
    hostTop = hr.top + window.scrollY;
    hostW = hr.width;
    const was = mode;
    mode = wantMode();
    if (mode !== was) {
      // A change of picture. The canvas is emptied and put away, and each picture draws it again when its own
      // place is reached: the still's bank, drawn a gap high, was otherwise left on the canvas when the moving
      // picture took it back (fixed, the whole window), and stood pale over the dark water and its rows from a
      // window above the passage down to it, until the page moved on. The title is set afresh too.
      release();
      setActive(false);
      titleO = -1;
      titleA = NaN;
      inkKey = '';
      lastMs = 0;
      if (title) title.style.visibility = '';
      gate?.drop();
      gate?.here(false);
    }
    gap.dataset.hazeMode = mode;
    gap.toggleAttribute('data-still', mode !== 'live');
    // (the attribute changes the title's place: read the layout after it)
    const gr = gap.getBoundingClientRect();
    gapTop = gr.top + window.scrollY;
    gapH = gr.height;
    G = gapH / Math.max(1, H);
    tl = timeline(G);
    measureGround(hr);
    // (where the ground gives way, the haze is done when the last of it has gone, below the ground's foot)
    aEnd = gives.on ? (gives.to - gapTop) / Math.max(1, H) + 1.02 : (groundTop + hazeH - gapTop) / Math.max(1, H) + 1;
    if (under) {
      // the room's dark under the passage: from above the gap's top (under what the page keeps there) to its foot
      const up = Math.max(0, vhOpt(options.darkAbove));
      under.style.top = `${Math.round(gapTop - hostTop - up)}px`;
      under.style.height = `${Math.round(gapH + up)}px`;
      under.style.background = `linear-gradient(to bottom, transparent, ${cssRgb(options.dark)} ${Math.round(Math.min(80, up * 0.4))}px)`;
    }

    // the lines pinned in the window: where each rests while its rail is stuck
    pinned = [];
    if (options.pinned) {
      const kept = options.keep ? new Set(host.querySelectorAll<HTMLElement>(options.keep)) : null;
      for (const el of host.querySelectorAll<HTMLElement>(options.pinned)) {
        const st = stickyOf(el);
        const was = el.dataset.hazeOn ?? '';
        const keep = !!kept?.has(el);
        if (!st) {
          pinned.push({ el, top: NaN, bottom: NaN, o: '', on: was, keep });
          continue;
        }
        const r = el.getBoundingClientRect();
        const sr = st.getBoundingClientRect();
        const rest = parseFloat(getComputedStyle(st).top) || 0;
        pinned.push({ el, top: r.top - sr.top + rest, bottom: r.bottom - sr.top + rest, o: el.style.opacity, on: was, keep });
      }
    }

    if (mode === 'live') {
      panel.style.top = `${Math.round(gapTop - hostTop)}px`;
      panel.style.height = `${Math.round(gapH)}px`;
      panel.style.background = lightCss;
      if (was !== 'live') {
        // (the ground under the cover is the scroll's from this moment, not the still's until the next frame)
        const sw = smooth((aNow() - tl.swapFrom) / (tl.swapTo - tl.swapFrom));
        panel.style.opacity = sw >= 0.999 ? '1' : sw <= 0.001 ? '0' : sw.toFixed(3);
      }
      if (title) {
        title.style.removeProperty('--haze-still-top');
        const cs = getComputedStyle(title);
        titleTop = parseFloat(cs.top) || 0;
        const r = title.getBoundingClientRect();
        titleH = r.height;
        titleLeft = r.left;
        titleW = r.width;
        // the sticky run: from the intro's top reaching the title's place to the gap's foot reaching its foot
        stuckFrom = 1 + (INTRO_TOP_VH / 100) - titleTop / H;
        stuckTo = G + 1 - (titleTop + titleH) / H;
      }
      Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', width: `${W}px`, height: `${H}px` });
      stillKey = '';
      backKey = '';
      backStill.style.display = 'none';
      if (backStill.width !== 1) backStill.width = backStill.height = 1;
    } else {
      // the still bank, px below the gap's top: its heads over the water at the top, closing between fill0 and
      // fill1, the ground turning under the closed part, the title on it, and a foot above the photograph
      const tH = title ? title.getBoundingClientRect().height : 0;
      stillTitleH = tH;
      const fill0 = 0.42 * H;
      const fill1 = 0.62 * H;
      const titleAt = Math.round(Math.min(0.7 * H, Math.max(fill1 + 0.04 * H, gapH - tH - 0.34 * H)));
      const foot = Math.round(gapH - 0.08 * H);
      // (the foot's unevenness starts the fade up to 0.9 of its length sooner: the shader's own number)
      const footFade = Math.round(Math.min(0.24 * H, Math.max(0.12 * H, (foot - (titleAt + tH * 0.6)) / 1.9)));
      still = { canvasH: foot, fill0, fill1, turn0: fill1, turn1: fill1 + 0.3 * H, title: titleAt, foot, footFade, groundFrom: fill1 + 0.04 * H, groundTo: fill1 + 0.2 * H };
      if (title) title.style.setProperty('--haze-still-top', `${titleAt}px`);
      panel.style.top = `${Math.round(gapTop - hostTop)}px`;
      panel.style.height = `${Math.round(gapH)}px`;
      panel.style.opacity = '1';
      panel.style.background =
        mode === 'still'
          ? `linear-gradient(to bottom, transparent ${Math.round(still.groundFrom)}px, ${lightCss} ${Math.round(still.groundTo)}px)`
          : `linear-gradient(to bottom, transparent ${Math.round(0.12 * H)}px, ${lightCss} ${Math.round(gapH - 0.12 * H)}px)`;
      Object.assign(canvas.style, { position: 'absolute', left: '0', top: `${Math.round(gapTop - hostTop)}px`, width: `${Math.round(hr.width)}px`, height: `${still.canvasH}px` });
      if (title) {
        title.style.opacity = '1';
        title.style.color = cssRgb(titleInk(1, light));
        unfix();
      }
    }
    if (mode === 'plain') {
      canvas.style.visibility = 'hidden';
      backStill.style.display = 'none';
    }
  };

  // --- drawing ---------------------------------------------------------------------------------------------------
  let sized = '';
  const size = (w: number, h: number, mp: number) => {
    const k = Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt((mp * 1e6) / Math.max(1, w * h)));
    const bw = Math.max(1, Math.round(w * k));
    const bh = Math.max(1, Math.round(h * k));
    const key = `${bw}x${bh}`;
    if (key !== sized) {
      canvas.width = bw;
      canvas.height = bh;
      sized = key;
    }
    return bw / w;
  };
  const release = () => {
    if (sized !== '1x1') {
      canvas.width = canvas.height = 1;
      sized = '1x1';
    }
    canvas.style.visibility = 'hidden';
  };
  const rgb = (name: string, c: RGB) => gl!.uniform3f(U[name], c[0] / 255, c[1] / 255, c[2] / 255);
  interface Pic {
    lines: number[]; // each layer's top line, css px from the canvas's top
    ceil: number; // nothing is drawn above this, css px from the canvas's top
    drift: number[];
    rise: number[];
    thin: number[];
    lift: number[];
    time: number;
    turn: [number, number, number];
    fill: [number, number, number];
    front: [number, number, number];
    settle: [number, number, number];
    foot: [number, number];
    head: [number, number];
    glow: number;
    /** the foot: the front (its y, its width, on, the page its masses ride), the canvas's ground (in from, whole
     *  by, the field's colours' top and run), the low sun (x, y, its light, its hold), the two depths' drift */
    clear: [number, number, number, number];
    gnd: [number, number, number, number];
    sun: [number, number, number, number];
    mass: [number, number];
  }
  const draw = (w: number, h: number, dpr: number, pic: Pic) => {
    const g = gl!;
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(prog);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, noise);
    g.uniform1i(U.uNoise, 0);
    g.uniform2f(U.uRes, canvas.width, canvas.height);
    g.uniform1f(U.uDpr, dpr);
    g.uniform1f(U.uVH, H);
    g.uniform1f(U.uTime, pic.time);
    const A: number[] = [];
    const B: number[] = [];
    const C: number[] = [];
    const D: number[] = [];
    const T: number[] = [];
    const L: number[] = [];
    const P: number[] = [];
    const Q: number[] = [];
    LAYERS.forEach((l, i) => {
      const k = l.look;
      const b = l.back;
      A.push(pic.lines[i], k.freq, pic.drift[i], pic.thin[i]);
      B.push(k.alpha, k.amp, k.depth, k.contrast);
      C.push(k.soft, k.seed, k.room, k.tone);
      D.push(k.open, k.fill, pic.lift[i], k.flat);
      T.push(k.erode, Math.min(1, k.left * (0.5 + AIR)), k.crown, k.shade);
      // (the mip bias that reads its rounded masses at LIGHT_MIP whatever the canvas's size: that noise is laid
      // 0.275 freq of the texture to a viewport height)
      L.push(LIGHT_MIP - Math.log2((k.freq * 0.275 * 1024) / Math.max(1, H * dpr)), k.mass, k.fine, k.pale);
      // the backdrop: its bands' softness against the bank's, its long slow masses damped, and its strength
      P.push(b.freq, b.stretch, b.soft * BACK_LOOK[3], pic.rise[i]);
      Q.push(b.solid, b.contrast * 1.6 * b.keep * (1 - BACK_LOOK[5]), BACK[i].thin, (b.filled ? 1 : b.alpha) * BACK[i].alpha);
    });
    g.uniform4fv(U.uA, A);
    g.uniform4fv(U.uB, B);
    g.uniform4fv(U.uC, C);
    g.uniform4fv(U.uD, D);
    g.uniform4fv(U.uT, T);
    g.uniform4fv(U.uL, L);
    g.uniform4fv(U.uP, P);
    g.uniform4fv(U.uQ, Q);
    g.uniform4f(U.uBack, BACK_LOOK[6], BACK_LOOK[0], BACK_LOOK[2], BACK_LOOK[4]);
    g.uniform4fv(U.uBkTone, LAYERS.map((l) => l.look.tone * (1 - BACK_LOOK[1])));
    rgb('uFarA', HAZE.farA);
    rgb('uNearA', HAZE.nearA);
    rgb('uShadeA', HAZE.shadeA);
    rgb('uLitA', HAZE.litA);
    rgb('uUnderA', options.dark);
    rgb('uFarB', HAZE.farB);
    rgb('uNearB', HAZE.nearB);
    rgb('uShadeB', HAZE.shadeB);
    rgb('uLitB', HAZE.litB);
    rgb('uUnderB', light);
    rgb('uBkFar', HAZE.back.far);
    rgb('uBkNear', HAZE.back.near);
    rgb('uBkLit', HAZE.back.lit);
    g.uniform1f(U.uCeil, pic.ceil);
    g.uniform3f(U.uTurn, pic.turn[0], pic.turn[1], pic.turn[2]);
    g.uniform3f(U.uFill, pic.fill[0], pic.fill[1], pic.fill[2]);
    g.uniform3f(U.uFront, pic.front[0], pic.front[1], pic.front[2]);
    g.uniform3f(U.uSettle, pic.settle[0], pic.settle[1], pic.settle[2]);
    g.uniform4f(U.uLight, LIGHT[0], LIGHT[1], LIGHT_STEP, LIGHT_REACH);
    // the sun, a wide brightness on its own side of the window, clear of the title
    g.uniform4f(U.uGlow, LIGHT[0] < 0 ? w * 0.2 : w * 0.8, h * 0.08, Math.max(w, h) * 0.5, pic.glow);
    g.uniform2f(U.uFoot, pic.foot[0], pic.foot[1]);
    g.uniform2f(U.uHead, pic.head[0], pic.head[1]);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, fieldTex);
    g.uniform1i(U.uField, 1);
    g.activeTexture(g.TEXTURE0);
    g.uniform4f(U.uClear, pic.clear[0], pic.clear[1], pic.clear[2], pic.clear[3]);
    g.uniform4f(U.uGnd, pic.gnd[0], pic.gnd[1], pic.gnd[2], pic.gnd[3]);
    g.uniform4f(U.uSun, pic.sun[0], pic.sun[1], pic.sun[2], pic.sun[3]);
    const bias = (freq: number) => LIGHT_MIP - Math.log2((freq * 0.275 * 1024) / Math.max(1, H * dpr));
    g.uniform4f(U.uMass, pic.mass[0], pic.mass[1], bias(MASS[0].freq), bias(MASS[1].freq));
    rgb('uGold', options.clear?.light ?? GOLD);
    rgb('uOpen', options.clear?.under ?? light);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };

  /** How much of the backdrop's rise a has: none under the bank, all of it once the bank has thinned. */
  const riseAt = (a: number) => smooth((a - tl.thinFrom) / (tl.thinTo - tl.thinFrom));
  /** The moving picture at a, clock t and rise-clock r (seconds): the passage, then the backdrop. */
  /** The foot at a scroll position: nothing of it until the canvas's ground is near the window. The front's
   *  middle stands CLEAR_ZONE under where the pale is whole, and that line comes up the window CLEAR_PACE times as
   *  fast as the page (wholeAt), meeting `quiet` at the top of the window. The sun's light in the haze comes with the first
   *  of the thinning, never before, and is whole by the time the front is near its place. */
  const NO_FOOT: Pick<Pic, 'clear' | 'gnd' | 'sun'> = { clear: [0, 1, 0, 0], gnd: [0, 1, 0, 1], sun: [-1e6, -1e6, 0, 0] };
  const footPic = (y: number): Pick<Pic, 'clear' | 'gnd' | 'sun'> => {
    if (!gives.on || y + H < gives.c0 - 0.1 * H) return NO_FOOT;
    const s = options.clear?.sun?.(y) ?? null;
    return {
      clear: [(CLEAR_ZONE + wholeAt((y - gives.quiet) / H)) * H, CLEAR_W * H, 1, gives.quiet - y],
      gnd: [gives.c0 - y, gives.c1 - y, gives.tex0 - y, gives.texRun],
      sun: s ? [s.x, s.y, smooth((y - gives.from) / Math.max(1, 0.55 * (gives.quiet - gives.from))), 1] : NO_FOOT.sun,
    };
  };
  const livePic = (a: number, t: number, r: number): Pic => ({
    ...footPic(gapTop + (a - 1) * H),
    mass: [t * MASS[0].v * EAST, t * MASS[1].v * EAST],
    lines: LAYERS.map((_, i) => H * lineAt(i, a)),
    ceil: H * (1 - a + LAYERS[0].m),
    drift: LAYERS.map((l) => (t * l.v + r * (l.u - l.v)) * EAST),
    rise: LAYERS.map((l) => r * l.u * NORTH),
    thin: LAYERS.map((l) => l.look.thin),
    // as the gap's top leaves the window each layer's heads go up past its line, out of sight, so the whole
    // window is under its body; its pattern stays where it was
    lift: LAYERS.map(() => liftAt(a)),
    time: t,
    turn: [smooth((a - tl.lightFrom) / (tl.lightTo - tl.lightFrom)), 0, 0],
    fill: [smooth((a - tl.fillFrom) / (tl.cover - tl.fillFrom)), -2e6, -1e6],
    front: a > tl.thinFrom ? [frontAt(a, tl) * H, FRONT_HALF * 2 * H, 1] : [-1e6, 1, 0],
    // the thin bank has settled into the backdrop by a little above the gap's foot (anchored to the page)
    settle: [H * (1 - a) + gapH - SETTLE_END * H, SETTLE_SPAN * H, 1],
    // where its ground ends (a room that gives the next part its own ground), the haze goes above the foot
    foot: options.fadeBottom ? [groundTop + hazeH - (window.scrollY + lead), Math.max(1, vhOpt(options.fadeBottom))] : [1e7, 1],
    head: [-1e7, 1],
    glow: 0.8,
  });
  const stillPic = (): Pic => ({
    lines: STILL_LINES.map((v) => v * H),
    ceil: STILL_LINES[0] * H,
    drift: LAYERS.map(() => 0),
    rise: LAYERS.map(() => 0),
    thin: LAYERS.map((l) => l.look.thin),
    lift: LAYERS.map(() => 0),
    time: STILL_CLOCK,
    turn: [0, still.turn0, 1 / Math.max(1, still.turn1 - still.turn0)],
    fill: [1, still.fill0, still.fill1],
    front: [-1e6, 1, 0],
    settle: [1e7, 1, 0],
    foot: [still.foot, still.footFade],
    head: [-1e7, 1],
    glow: 0.5,
    ...NO_FOOT,
    mass: [0, 0],
  });
  /** The still backdrop: the thinned layers over the whole ground, in a canvas whose top is the ground's. */
  const backStillPic = (): Pic => ({
    lines: LAYERS.map((l) => gapTop + l.m * H - groundTop),
    ceil: gapTop + LAYERS[0].m * H - groundTop,
    drift: LAYERS.map((l) => BACK_STILL_CLOCK * l.u * EAST),
    rise: LAYERS.map((l) => BACK_STILL_CLOCK * l.u * NORTH),
    thin: LAYERS.map((l) => l.look.thin),
    lift: LAYERS.map(() => LIFT),
    time: BACK_STILL_CLOCK,
    turn: [1, 0, 0],
    fill: [1, -2e6, -1e6],
    front: [1e7, 1, 1],
    // (the backdrop alone, everywhere)
    settle: [-1e7, 1, 1],
    foot: options.fadeBottom ? [hazeH, Math.max(1, vhOpt(options.fadeBottom))] : [1e7, 1],
    head: [0, BACK_STILL_HEAD * H],
    glow: 0,
    ...NO_FOOT,
    mass: [0, 0],
  });
  /** Draw the still backdrop once and keep it as a picture in the page. */
  const plotBack = () => {
    const w = hostW || W;
    const k = Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt((TIER_MP[0] * 1e6) / Math.max(1, w * hazeH)), 4096 / Math.max(1, hazeH), 4096 / Math.max(1, w));
    const bw = Math.max(1, Math.round(w * k));
    const bh = Math.max(1, Math.round(hazeH * k));
    canvas.width = bw;
    canvas.height = bh;
    sized = '';
    draw(w, hazeH, bw / w, backStillPic());
    backStill.width = bw;
    backStill.height = bh;
    const c2 = backStill.getContext('2d');
    if (c2) {
      c2.clearRect(0, 0, bw, bh);
      c2.drawImage(canvas, 0, 0);
    }
    backStill.style.display = 'block';
  };

  // --- the lines pinned in the window -------------------------------------------------------------------------------
  const setPinned = (p: Pinned, f: number, ground: string) => {
    const o = f >= 0.999 ? '' : f <= 0.001 ? '0' : f.toFixed(3);
    if (o !== p.o) p.el.style.opacity = p.o = o;
    if (ground !== p.on) p.el.dataset.hazeOn = p.on = ground;
  };
  /** A line that has gone on below the ground's foot is the page's: nothing of the haze's is left on it. (On a page
   *  whose ground runs to its end, as the lab's, no pinned line gets there.) */
  const pastFoot = (p: Pinned) => {
    // (where the ground gives way, a line is the page's from where the first of the thinning has come up to it:
    // from there it stands on what the haze opens on, in that ground's own ink)
    const opened = gives.on && p.bottom > (wholeAt((window.scrollY - gives.quiet) / Math.max(1, H)) - CLEAR_NEAR - 0.02) * H;
    if (window.scrollY + (p.top + p.bottom) / 2 < groundTop + groundH && !opened) return false;
    if (p.o !== '') p.el.style.opacity = p.o = '';
    if (p.on !== '') {
      delete p.el.dataset.hazeOn;
      p.on = '';
    }
    return true;
  };
  const livePinned = (a: number) => {
    const onLight = a >= (tl.swapFrom + tl.swapTo) / 2;
    // before the turn: each line goes ahead of the highest of the layers' lines, coming up under it
    const line = H * Math.min(...LAYERS.map((_, i) => lineAt(i, a)));
    // after it: the haze has the window to itself until the bank has thinned; they come back, all together, over
    // the backdrop as the photograph rises
    const back = smooth((a - tl.railFrom) / (tl.railTo - tl.railFrom));
    for (const p of pinned) {
      if (Number.isNaN(p.top)) {
        setPinned(p, 1, gapTop + gapH * 0.5 < window.scrollY ? 'light' : 'dark');
        continue;
      }
      if (pastFoot(p)) continue;
      const ahead = 1 - smooth((p.bottom + 0.1 * H - line) / (0.1 * H));
      if (p.keep) {
        // a kept line (a room's title): away ahead of the haze like the rest, back with the passage's own title
        // once the window is covered, in the ink the haze needs
        const covered = a >= tl.titleIn0;
        setPinned(p, covered ? smooth((a - tl.titleIn0) / (tl.titleIn1 - tl.titleIn0)) : ahead, covered ? 'light' : 'dark');
        continue;
      }
      setPinned(p, onLight ? back : ahead, onLight ? 'light' : 'dark');
    }
  };
  const stillPinned = () => {
    const y = window.scrollY - gapTop; // the window's top, px below the gap's top
    for (const p of pinned) {
      if (Number.isNaN(p.top)) {
        setPinned(p, 1, y > gapH * 0.5 ? 'light' : 'dark');
        continue;
      }
      if (pastFoot(p)) continue;
      if (mode === 'plain') {
        // a long turn of the ground and no bank: the line is away while the turn's middle passes under it
        const m = (y + (p.top + p.bottom) / 2) / Math.max(1, gapH);
        setPinned(p, Math.max(1 - smooth((m - 0.2) / 0.12), smooth((m - 0.68) / 0.12)), m > 0.5 ? 'light' : 'dark');
        continue;
      }
      const top = y + p.top;
      const bottom = y + p.bottom;
      const above = 1 - smooth((bottom + 0.1 * H - STILL_LINES[0] * H) / (0.1 * H));
      if (p.keep) {
        // a kept line is back where the bank has closed under it
        setPinned(p, Math.max(above, smooth((top - still.fill1) / (0.04 * H))), top > still.fill1 ? 'light' : 'dark');
        continue;
      }
      const below = smooth((top - (still.foot - still.footFade * 0.25)) / (0.08 * H));
      setPinned(p, Math.max(above, below), top > (still.groundFrom + still.groundTo) / 2 ? 'light' : 'dark');
    }
  };

  // --- the title ---------------------------------------------------------------------------------------------------
  let holdUntil = -1; // -1 armed, -2 spent until the scroll has left the title's stretch
  let titleO = -1;
  let titleA = NaN; // a at the last frame
  let fixed = false;
  let inkKey = '';
  let lastMs = 0;
  // (a room's one card, options.titleHeld: told to let go, the hold is over and the title goes at its own pace)
  const gate =
    options.titleHeld?.(() => {
      if (holdUntil > 0) holdUntil = 1;
      wake();
    }) ?? null;
  function unfix() {
    if (!title || !fixed) return;
    fixed = false;
    Object.assign(title.style, { position: '', left: '', width: '', top: '' });
    title.removeAttribute('data-held');
  }
  const fix = () => {
    if (!title || fixed) return;
    fixed = true;
    Object.assign(title.style, { position: 'fixed', left: `${titleLeft.toFixed(1)}px`, width: `${Math.ceil(titleW)}px`, top: `${titleTop.toFixed(1)}px` });
    title.setAttribute('data-held', '');
  };
  /** Sets the title for a; true while it still needs frames (a hold or a fade running). */
  const liveTitle = (a: number, ms: number): boolean => {
    if (!title) return false;
    const dt = lastMs ? Math.min(100, ms - lastMs) : 16;
    const s = smooth((a - tl.titleIn0) / (tl.titleIn1 - tl.titleIn0)) * (1 - smooth((a - tl.titleOut0) / (tl.titleOut1 - tl.titleOut0)));
    let o = s;
    let busy = false;
    // flung back up through its stretch (more than UP_FAST of a window a frame), it is not brought up at all: a
    // title seen for a tenth of a second on the way out is worse than none
    const flungUp = Number.isFinite(titleA) && a - titleA < -UP_FAST && titleO <= 0.001;
    titleA = a;
    if (flungUp) o = 0;
    else if (pinP === null) {
      if (s >= 0.999 && holdUntil === -1) holdUntil = ms + HOLD_MS;
      // (in a room, nothing is held while the visitor is going up: the hold ends where they turn)
      if (holdUntil > 0 && gate?.up()) holdUntil = 1;
      // (a visitor going back up past the passage's top is leaving it: the hold ends there, and nothing pale is
      // held over the dark rows above)
      if (holdUntil > 0 && ms < holdUntil && a >= stuckFrom) {
        // held: whole, and where the page has run on past the passage, at the same place in the window (in a
        // room: once its one card is this title's; until then it stays in its place and goes up with the page)
        const past = a > stuckTo;
        const k = past && gate ? gate.take() : 1;
        if (!past) gate?.drop();
        o = past && k > 0 ? k : 1;
        busy = true;
        if (past && k > 0) fix();
        else unfix();
      } else if (holdUntil > 0 || holdUntil === -2) {
        // released: it goes to what the scroll says at a bounded pace, then is the scroll's again
        holdUntil = -2;
        const cur = titleO < 0 ? s : titleO;
        // (above the cover the haze is no longer under it: a page that has gone back up out of the passage does not
        // leave it standing on the open water for the length of its fade; it is the scroll's at once there)
        o = a < tl.titleIn0 ? s : cur + clamp(s - cur, -dt / FADE_MS, dt / FADE_MS);
        if (Math.abs(o - s) < 0.001) {
          o = s;
          unfix();
          gate?.drop();
          if (s <= 0.001) holdUntil = -1;
        } else busy = true;
      }
    }
    // (up in its own place, for a room's other titles)
    gate?.here(!fixed && o > 0.001);
    if (o !== titleO) {
      titleO = o;
      title.style.opacity = o >= 0.999 ? '1' : o <= 0.001 ? '0' : o.toFixed(3);
      title.style.visibility = o <= 0.001 ? 'hidden' : 'visible';
    }
    const ink = titleInk(smooth((a - tl.lightFrom) / (tl.lightTo - tl.lightFrom)), light);
    const key = ink.join(',');
    if (key !== inkKey) {
      inkKey = key;
      title.style.color = cssRgb(ink);
    }
    return busy;
  };

  // --- frames ------------------------------------------------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let clock = 0;
  let riseClock = 0; // seconds of the backdrop's rise: the clock, counted only where the bank has thinned
  let frames = 0;
  let drawing = false;
  let skip = false;
  let visible = !document.hidden;
  let dprNow = 1;
  let lastA = NaN;
  let drawnA = NaN;
  let dirty = true;
  const setActive = (v: boolean) => {
    if (v === drawing) return;
    drawing = v;
    options.onActive?.(v);
  };
  const riseNow = (a: number) => (pinClock !== null ? pinClock * riseAt(a) : riseClock);
  /** The picture's lead on the scroll position script reads (see frame): frames of travel (?hazelead=, 0: none),
   *  at the screen's own period (the shortest gap between frames lately: a late frame is shown no later than a
   *  prompt one's successor), and never more than LEAD_MAX px: a frame's travel at 2,900 px/s on a 120 Hz screen.
   *  Faster than that the picture is behind by the rest, as it always was, and a page stopped dead from any pace
   *  finds the picture no more than LEAD_MAX px ahead, for LEAD_SPAN ms. */
  const LEAD = q.has('hazelead') && Number.isFinite(Number(q.get('hazelead'))) ? clamp(Number(q.get('hazelead')), 0, 3) : 1;
  const LEAD_MAX = 24;
  let lead = 0;
  /** the page's pace is taken over this long, ms: script's frames do not always fall one to a frame of the page's
   *  (a frame's travel read off two neighbouring frames came out anywhere from none to four frames' worth where the
   *  page's frames ran unevenly, and the picture jumped about by as much); over LEAD_SPAN it is the pace itself */
  const LEAD_SPAN = 40;
  const leadLog: number[] = []; // ms, scrollY, ...: the last frames, oldest first
  let period = 16.7;
  const leadAt = (ms: number, sy: number): number => {
    const n = leadLog.length;
    const gap = n ? ms - leadLog[n - 2] : 0;
    // (a pause in the frames: the page's pace is not known across it)
    if (gap > 100 || gap < 0) leadLog.length = 0;
    else if (gap > 2) period = gap < period ? gap : period + (Math.min(gap, 34) - period) * 0.05;
    leadLog.push(ms, sy);
    while (leadLog.length > 4 && ms - leadLog[2] >= LEAD_SPAN) leadLog.splice(0, 2);
    const span = ms - leadLog[0];
    if (span < 6) return 0;
    return clamp(((sy - leadLog[1]) / span) * period * LEAD, -LEAD_MAX, LEAD_MAX);
  };
  const frame = (ms: number) => {
    raf = 0;
    if (!visible) return;
    if (gov.tier !== tier) {
      tier = gov.tier;
      if (wantMode() !== mode) measure();
      sized = sized === '1x1' ? sized : '';
      dirty = true;
    } else if (wantMode() !== mode) measure();
    const a = aNow();
    lastA = a;
    // Where the page will be when this frame is shown. The canvas is fixed to the window and its picture follows
    // the page, but a frame is drawn from the scroll position script was told, which is a frame behind the one the
    // page is shown at: measured (the review pass of October 8, 2026, frames presented during a 1,200 px/s scroll
    // against the page at rest at the same offset), the bands stood 20 px behind the page-laid silhouettes and
    // photographs at 60 Hz, a frame's travel. So the picture alone is drawn a frame's travel ahead, at the pace
    // the page has just moved: at a steady pace it is where the page is; when the page stops dead it is ahead for a
    // few frames (LEAD_SPAN), by no more than a frame's travel. Measured after: 0 to 3 px at 60 Hz and at 120 Hz.
    // (The title and the rail's lines are in the window: they take `a` itself.)
    lead = LEAD ? leadAt(ms, window.scrollY) : 0;
    const aPic = a + lead / Math.max(1, H);

    if (mode !== 'live') {
      // a still: the backdrop and the bank are each drawn once per layout; a frame only moves the pinned lines
      if (mode === 'still') {
        const bkey = `${W}x${H}x${Math.round(hostW)}x${hazeH}x${Math.round(gapTop - groundTop)}`;
        if (bkey !== backKey && a > -1 && a < aEnd + 1) {
          plotBack();
          backKey = bkey;
          stillKey = ''; // (the bank is drawn again: the one WebGL canvas was the plotter)
          frames++;
        } else if (backKey && (a <= -2.5 || a >= aEnd + 2.5)) {
          backStill.width = backStill.height = 1;
          backStill.style.display = 'none';
          backKey = '';
        }
        const key = `${W}x${H}x${Math.round(gapH)}x${still.canvasH}`;
        if (key !== stillKey && a > -1 && a < G + 2) {
          const dpr = size(hostW || W, still.canvasH, TIER_MP[0]);
          draw(hostW || W, still.canvasH, dpr, stillPic());
          dprNow = dpr;
          canvas.style.visibility = 'visible';
          stillKey = key;
          frames++;
        } else if ((stillKey && (a <= -2 || a >= G + 3)) || (!stillKey && sized !== '1x1')) {
          release();
          stillKey = '';
        }
      }
      stillPinned();
      if (gate && title) {
        // (the still's title stands in the page: up while it is in the top of the window, where a card stands)
        const top = gapTop + still.title - window.scrollY;
        gate.here(mode === 'still' && top < 0.4 * H && top + stillTitleH > 0);
      }
      const g = window.scrollY - gapTop + H * 0.5 > (still.groundFrom + still.groundTo) / 2 ? 'light' : 'dark';
      if (host.dataset.hazeGround !== g) host.dataset.hazeGround = g;
      last = 0;
      lastMs = 0;
      return;
    }

    // (its memory from a window before the passage to the ground's foot)
    const near = a > -1 && a < aEnd + 0.5;
    const onScreen = a > -0.03 && a < aEnd;
    // the ground under it turns under the cover
    const swap = smooth((a - tl.swapFrom) / (tl.swapTo - tl.swapFrom));
    const so = swap >= 0.999 ? '1' : swap <= 0.001 ? '0' : swap.toFixed(3);
    if (panel.style.opacity !== so) panel.style.opacity = so;
    const ground = swap > 0.5 ? 'light' : 'dark';
    if (host.dataset.hazeGround !== ground) host.dataset.hazeGround = ground;
    livePinned(a);
    const titleBusy = liveTitle(a, ms);
    lastMs = ms;

    if (!near) release();
    if (!onScreen) {
      if (drawing) {
        gl!.viewport(0, 0, canvas.width, canvas.height);
        gl!.clearColor(0, 0, 0, 0);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        canvas.style.visibility = 'hidden';
      }
      setActive(false);
      last = 0;
      drawnA = NaN;
      if (titleBusy) wake();
      return;
    }
    setActive(true);
    // held by the page (another heavy canvas has the frames): nothing is drawn until it lets go
    // (not where the canvas has the ground: the page would move over a ground that stood still)
    if (holding && !(gives.on && window.scrollY + H > gives.c0 - 0.1 * H)) {
      last = 0;
      if (titleBusy) wake();
      return;
    }
    // the governor's last tier, met on screen: the picture is held where it had got to (a frame when the window
    // has moved, none otherwise)
    const held = tier >= TIER_MAX;
    const now = ms / 1000;
    const dtReal = last ? now - last : 0;
    if (options.feedGovernor && last && pinClock === null && !held) gov.frame(dtReal * 1000, ms);
    last = held ? 0 : now;
    // tier 3: every other frame
    skip = tier === 3 && !skip;
    if (!skip) {
      if (pinClock === null && !held) {
        const dt = Math.min(0.1, dtReal) * (tier === 3 ? 2 : 1);
        clock += dt;
        riseClock += dt * riseAt(a);
      }
      if (!held || a !== drawnA || dirty || lead !== 0) {
        dprNow = size(W, H, TIER_MP[clamp(tier, 0, 3)]);
        draw(W, H, dprNow, livePic(aPic, pinClock ?? clock, riseNow(aPic)));
        canvas.style.visibility = 'visible';
        drawnA = a;
        dirty = false;
        frames++;
      }
    }
    if (!held || titleBusy) wake();
  };
  function wake() {
    if (!raf && visible) raf = requestAnimationFrame(frame);
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    lastMs = 0;
  };

  // --- wiring ------------------------------------------------------------------------------------------------------
  const relayout = () => {
    measure();
    stillKey = '';
    backKey = '';
    dirty = true;
    wake();
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(relayout));
  ro.observe(host);
  ro.observe(gap);
  cleanup.push(() => ro.disconnect());
  on(window, 'resize', relayout);
  on(window, 'load', () => requestAnimationFrame(relayout));
  on(window, 'scroll', wake, { passive: true });
  on(document, 'visibilitychange', () => {
    visible = !document.hidden;
    if (visible) {
      dirty = true;
      wake();
    } else stop();
  });
  on(reduce, 'change', relayout);
  on(narrow, 'change', relayout);
  gov.onChange(() => wake());
  on(canvas, 'webglcontextlost', (e: Event) => {
    e.preventDefault();
    lost = true;
    relayout();
  });
  on(canvas, 'webglcontextrestored', () => {
    lost = false;
    ok = dbg !== 'off' && initGL();
    sized = '';
    relayout();
  });

  measure();
  // one draw into the one-pixel canvas now, so the first frame of the passage does not wait for the graphics
  // card to build the shader
  if (ok && gl && (mode as Mode) === 'live') {
    try {
      draw(1, 1, 1, livePic(1.3, 0, 0));
    } catch {
      /* the passage draws it again when it is reached */
    }
  }
  if (pinP !== null || pinBack) {
    // the debug pin: put the page at that share of the passage, or a window below the ground's top
    history.scrollRestoration = 'manual';
    const go = () => {
      measure();
      const y = pinP !== null ? gapTop - H + pinP * (G + 1) * H : groundTop + H;
      window.scrollTo({ top: Math.round(y), behavior: 'instant' as ScrollBehavior });
      wake();
    };
    go();
    on(window, 'load', () => setTimeout(go, 60));
  }
  wake();

  return {
    destroy() {
      stop();
      for (const fn of cleanup) fn();
      unfix();
      for (const p of pinned) {
        p.el.style.removeProperty('opacity');
        delete p.el.dataset.hazeOn;
      }
      for (const p of ['--haze-ink', '--haze-ink-muted', '--haze-light', '--haze-foot']) host.style.removeProperty(p);
      host.removeAttribute('data-haze-clears');
      under?.remove();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      panel.remove();
      pillars.destroy();
      field.remove();
    },
    measure: relayout,
    active: () => drawing,
    light: () => light,
    foot: () => footRgb,
    hold(on) {
      if (on === holding) return;
      holding = on;
      if (!on) {
        dirty = true;
        wake();
      }
    },
    at(seconds) {
      pinClock = seconds;
      dirty = true;
      wake();
    },
    state() {
      const a = aNow();
      return {
        mode,
        tier,
        a: Math.round(a * 1000) / 1000,
        G: Math.round(G * 1000) / 1000,
        aEnd: Math.round(aEnd * 1000) / 1000,
        drawing,
        running: raf !== 0,
        frames,
        canvas: `${canvas.width}x${canvas.height}`,
        mp: Math.round((canvas.width * canvas.height) / 1e4) / 100,
        density: Math.round(dprNow * 100) / 100,
        ground: host.dataset.hazeGround ?? '',
        panel: panel.style.opacity,
        title: titleO,
        held: fixed,
        hold: holdUntil,
        clock: Math.round((pinClock ?? clock) * 100) / 100,
        rise: Math.round(riseNow(a) * 100) / 100,
        lastA: Math.round(lastA * 1000) / 1000,
        front: a > tl.thinFrom ? Math.round(frontAt(a, tl) * 1000) / 1000 : 'off',
        rh: MEAN.rh_pct,
        thickness: Math.round(DENSITY * 100) / 100,
        air: Math.round(AIR * 100) / 100,
        back: BACK.map((b) => `${b.thin}/${b.alpha.toFixed(2)}`).join(' '),
        drift: `${(LAYERS[3].v * EAST * H).toFixed(1)} px/s (near), ${(LAYERS[0].v * EAST * H).toFixed(1)} (far)`,
        backDrift: `${(LAYERS[3].u * EAST * H).toFixed(1)} px/s across, ${(LAYERS[3].u * NORTH * H).toFixed(1)} up (near); ${(LAYERS[0].u * EAST * H).toFixed(1)} across, ${(LAYERS[0].u * NORTH * H).toFixed(1)} up (far)`,
        timeline: Object.entries(tl).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '),
        ink: inkKey,
        field: lightCss,
        fieldTop: Math.round(groundTop),
        fieldHeight: groundH,
        hazeHeight: hazeH,
        holding,
        groundInk: inks.ink,
        groundMuted: inks.muted,
        hazeFloor: inks.floor,
        inkOnField: Math.round(inks.onField * 100) / 100,
        inkOnHaze: Math.round(inks.onHaze * 100) / 100,
        mutedOnHaze: Math.round(inks.mutedOnHaze * 100) / 100,
        backStill: `${backStill.width}x${backStill.height}`,
        foot: gives.on ? `ground in ${Math.round(gives.c0)}..${Math.round(gives.c1)}, whole to ${Math.round(gives.quiet)}, thinning from ${Math.round(gives.from)}, gone by ${Math.round(gives.to)}` : 'off',
        footWhole: gives.on ? Math.round(wholeAt((window.scrollY - gives.quiet) / Math.max(1, H)) * 1000) / 1000 : 'off',
        ...Object.fromEntries(Object.entries(pillars.state()).map(([k, v]) => [`pillars_${k}`, v])),
      };
    },
    probe() {
      if (!gl || mode !== 'live' || !drawing) return null;
      const a = aNow();
      draw(W, H, dprNow, livePic(a, pinClock ?? clock, riseNow(a)));
      const w = canvas.width;
      const h = canvas.height;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let min = 255;
      let max = 0;
      let sum = 0;
      let clear = 0;
      for (let i = 3; i < px.length; i += 4) {
        const v = px[i];
        if (v < min) min = v;
        if (v > max) max = v;
        if (v < 250) clear++;
        sum += v;
      }
      return { min, mean: Math.round((sum / (w * h)) * 10) / 10, max, clear: Math.round((clear / (w * h)) * 1e5) / 1e5 };
    },
  };
}
