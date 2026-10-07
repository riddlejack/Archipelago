// The candles of the Church of the Holy Sepulchre: one scene, shown twice in the room.
//
// THE ENDING, TOO, IS THE NAVE THROUGH THE ARCH (October 7, 2026, later; row 12 of the join table: "the nave once more
// through the same arch, with the link"; the room's light goes candle, sun, sun, glass, candle, and "closes where it
// opened"). The wall of Jerusalem's ground stands again from Elsewhere to the page's foot (_candles-wall.ts elsePlan),
// and in it, in the room's last track, is the same arch (archPlan), the same nave behind it (NAVE_FS), the eye's
// height read from window.scrollY exactly as at the head. It is a bookend, not a second scene: fewer stands and
// lamps, dimmer (ARCH_LOOKS.ending), no title; the link to the next room stands on the wall under the sill. A second
// instance of this scene draws it: only one of the two is ever near the window, and the other returns from its
// frame before it draws (info().draws does not move). The ending as a flat picture in the page (BACK_FS,
// LOOKS.ending) is no longer in the room; the lab page still mounts it.
//
// SINCE OCTOBER 7, 2026 THE OPENING IS SEEN THROUGH AN ARCH IN THE WALL, IN TRUE DEPTH (Jack pictured the scroll as a camera riding down, dead centre; his ruling: true depth, the eye's height set by the scroll position alone with no easing or lag, the flames and smoke keeping their own time). What follows this block describes the picture as it was and
// as the ending and the lab page still have it; the opening in the room is this:
//
//   The wall of Jerusalem's ground (_candles-ground.ts) has one opening, an arch 5.2 m from sill to crown on the
//   window's centre line (_candles-wall.ts archPlan; in the form of the church's Crusader arches, slightly pointed;
//   drawn, not measured). The wall is a metre thick and stands 3 m from the camera (_elevator.ts). This file draws
//   everything inside the arch's outline, on a canvas the size of the opening's width by the window (and a margin),
//   put where the window is each frame: the reveal (jambs, intrados, the sill's top, in the wall's own stone, lit by
//   the candles within) and, through it, the nave: today's nave made symmetrical about the arch's axis (two rows of
//   columns 2.7 m either side, the stands down the aisle between them), with a pointed vault and its ribs over the
//   arcades and a few of the church's hanging lamps under it, so that looking up never finds black. Trays of tapers
//   stand on the sill's front edge, as on the wall's ledges (_candles-lights.ts), and light the reveal beside them.
//
//   Second round, the same day (what Jack calls cheap: coarse, blocky, cartoonish, like an old game; and of this room, that its parts were built apart and must be made one). The nave is built of the wall's
//   own stone and drawn at the screen's own pixels (NAVE_PX): columns in drums on moulded bases under bell capitals,
//   an arcade wall a wall thick with voussoired arches, a string course, the vault in courses, aisles, and an end: a
//   wall with an apse and two lamps before it. Its light is the lights' own (each stand's, lamp's and tray's, in its
//   colour, falling off with the square of the distance; a little thrown back by the lit floor). The shader and what
//   it does at an edge are in _candles-glsl.ts (NAVE_FS). The camera, the opening, the stands and the clicks are as
//   they were.
//
//   The camera is level, on the arch's axis. Its height over the nave's floor is eyeAbove(floor) (_elevator.ts)
//   computed from window.scrollY in the frame that is drawn, and nothing else: the crown comes up from the window's
//   foot with the eye about 7.5 m up and the far floor and its candles seen from above; near 1.5 m the eye is level
//   with the tapers; under 0.9 m the sill takes the floor and then the stands, nearest last, and the capitals, arches
//   and vault are seen from below. Points on the wall's face ride the page; deeper ones move less, as the geometry
//   says. Flames, their flicker, the kindling on arrival and the lamps' swing are on the clock.
//
//   Nothing of the nave is drawn outside what the opening lets through: the ray-caster knows the wall, and every
//   stem, tray, taper, flame, glow and lamp is cut per fragment to the opening's outline on the wall's face and the
//   same outline on the wall's back as the eye's height projects it (_candles-glsl.ts archCut). Inside the outline
//   the canvas is opaque, so wall and nave meet on one antialiased line.
//
//   A click on floor seen through the arch plants a taper there (the click's ray, from the eye where it is, must pass
//   the opening and meet the floor before any column). The still frame (reduced motion, tier 4, under 960 px) is the
//   same scene from one place, the eye STILL_EYE over the floor, riding the page like a picture in the arch.
//
//   The title, pinned beside the room's, is shown while the opening is behind the whole of it: from the springing
//   passing its top until the eye is level with the tapers (and before any of the nave's lamps comes up behind it).
//   On a phone it stands on the wall over the arch and goes as the arch's ring comes up to it.
//
//   Debug: ?t=12.5 pins the clock and leaves the camera to the page (the purity check: the same frame however a
//   position is reached); ?candles=still the still frame.
//
//   import { mountCandles } from './_candles';
//   const candles = mountCandles(box, {
//     kind: 'opening' | 'ending',     // the nave that opens Jerusalem, or the calmer one the room ends on
//     height: () => px,               // optional: the picture's height (default: the window's, times ENDING_SCREENS for the ending)
//     text: () => [rect, ...],        // WINDOW px: text standing on the picture (the title, the link); no flame comes near
//     shade: () => [rect, ...],       // optional, WINDOW px: boxes with no light behind them (default: text)
//     litFrom: () => y,               // optional, document px: the candles are lit only once the page is scrolled this far (the
//                                     // ending: where the room's ground has become black); leaving upward, they go out
//     title: el,                      // optional: the picture's title (shown while the picture is on screen, through _titles.ts)
//     reducedMotion: boolean,         // optional; default the media query
//     feedGovernor: boolean,          // optional; true where no room loop reports frames to the governor (the lab page)
//   });
//   candles.relayout();  // the page's boxes moved: read them again
//   candles.info();      // numbers for checks
//   candles.destroy();
//
// The picture is painted in `box`, an element in the page's column: the opening LEAD_SCREENS down its box (so the room's
// first frame is the opener alone), a window high and the window's whole width, under the rail too (full bleed: its
// canvases reach out of the column to the window's left edge; the rail's lines stand on it, and no light is behind
// them); the ending at the top of its box, ENDING_SCREENS high and as wide as the box. Each moves with the page as a
// photograph does: the scroll only moves the page. Nothing in it is driven by the scroll: no drift, no zoom, no kindling by position. Its canvases are
// transparent where it is dark, so it has no edge on any ground; at its top, foot and sides the light falls off to
// nothing before the picture ends.
//
// The scene is the nave of a dark church at eye level, seen only by its candles. The horizon is half way down the
// picture. Stands of tapers in ranks down the floor, none nearer than 3.3 m (Jack, October 5, 2026: he liked the ending's camera, pulled back from the candles), to small sharp points under the horizon; and the
// church they light: a worn stone floor, two rows of columns (the plinth, base and plain shaft at the left edge of
// DSC_7346) with the arches they carry, each lit by the stands near its foot, the light falling off up the stone into
// the dark. One world, in metres (the lists SET_OPEN, SET_END and what follows them in build()). The ending is the
// same nave from the same place with fewer stands: smaller flames, a dimmer church, the link to the next room in the
// dark above them. (SET, the October 4 opening with a stand at each side near enough to show its pixels, is kept.)
//
// On arrival (a fifth of a window of the picture in view, from above or below) the candles kindle by themselves, nearest
// first, in KINDLE_S seconds of the clock, and always finish. The ending's kindle once the page has reached `litFrom`
// and go out (OUT_S) if the page goes back up past it by an eighth of a screen.
//
// Two canvases, because flames want pixels and soft light does not: the ground (the church, the air, the stems) is
// the picture at RENDER_PX at most; the flames, tapers and trays are drawn on a second, transparent canvas that covers
// only the band they can stand in (from just above the horizon to the picture's foot), at RENDER_PX at most again.
//
// What is sampled and what is drawn: _candles-data.ts. Each stand repeats one of the three stands of DSC_7346, the
// flames at their places across it and their tapers at their heights; colours from the same frame. Where the stands
// and columns are set, the floor, the arches, and all motion are drawn, not measured.
//
// The pointer: flames within reach lean with its movement as from a draught and settle (a damped spring per flame).
// A click on open floor lights a candle on its own iron stem standing there, at that depth and sized for it: the
// pointer's ray must meet the floor (below the horizon, 3 to 19 m off) before any column, clear of the plinths and of
// the stands, and the whole candle must be in sight (blocked()); a click anywhere else does nothing. It kindles over a
// second, burns for the visit, slowly shortens, and lights the stone round it. Not stored. Nothing answers on text.
// CANDLE_CLICK = false takes the click away.
//
// Budget: idle while the picture is off screen (an IntersectionObserver); the room's governor
// (components/room/governor.ts) lowers the scale, then the rate, then at tier 4 draws the still frame that reduced
// motion gets: the candles lit, the clock stopped, the pointer unanswered. A phone draws thirty frames a second.
//
// In the black round the Holy Sepulchre's photographs below the opening, small candles hang at different depths:
// _candles-lights.ts (FLOAT_LIGHTS there turns them off or thins them).
//
// Before October 5, 2026 the opening was a 4.5-screen passage driven by the scroll (the dome's ring narrowing, a
// drift down the nave, kindling by position) and the nave went on behind the Holy Sepulchre's photographs. Jack found the zoom pointless and the candles beside the photographs a distraction from them.
// The ring's shader is still in _candles-glsl.ts, off.
//
// Debug: ?t=12.5 pins the clock (seconds; the candles lit); ?candles=still draws the reduced-motion frame;
// ?tier=0..4 (the governor's).

import { governor } from '../../../components/room/governor';
import { CANDLE, FLAMES, FLAME_H, FRAME_AR } from './_candles-data';
import { BACK_FS, BACK_VS, CANDLE_FS, CANDLE_VS, GLOW_FS, GLOW_VS, LAMP_FS, LAMP_VS, NAVE_CANDLE_FS, NAVE_FS, NAVE_LIGHTS } from './_candles-glsl';
import { DETAIL_FS, QUAD_VS } from './_candles-ground-glsl';
import type { LightContext, LightHandle } from './_light';
import { announce, lite } from './_titles';
import { lampArt, mountFloatLights, type FloatHandle } from './_candles-lights';
import { flicker, gpuTimer, mountCandleGround } from './_candles-ground';
import { ARCH_LEAD, ARCH_TRACK_CSS, ENDING_LEAD, ENDING_LINK_TOP_CSS, ENDING_TRACK_CSS, RING, SILL_M, STILL_EYE, archPlan, elsePlan, inArch, ledgesWithArch, sillLedge, type ArchPlan } from './_candles-wall';
import { eyeAbove } from './_elevator';

export const CANDLE_CLICK = true;
/** The opening's track in the room (CSS, for _HolyCities.astro): wall, the arch's 5.2 m, wall (_candles-wall.ts). */
export const PASSAGE_HEIGHT = ARCH_TRACK_CSS;
/** The ending's track in the room, and where the link stands in it (CSS, for _HolyCities.astro): wall, the same
 *  arch, wall with the link on it (_candles-wall.ts). */
export const ENDING_HEIGHT = ENDING_TRACK_CSS;
export const ENDING_LINK_TOP = ENDING_LINK_TOP_CSS;
/** The opening's track as it was, in screens (the lab page still sizes its passage with it): LEAD_SCREENS of black,
 *  the picture, a window high, then half a screen of black to the candles photograph. */
export const PASSAGE_SCREENS = 2.15;
/** Where the opening's picture starts in its track, in screens: low enough that the room's first frame (the opener
 *  photograph and its caption) shows nothing of the scene or its title (Jack found it busy, October 5, 2026). */
export const LEAD_SCREENS = 0.65;
/** The ending's picture, in screens. */
export const ENDING_SCREENS = 0.85;
const RENDER_PX = 2.5e6;
/** Through the arch the church is drawn at the screen's own pixels (coarse or blocky pixels being what Jack calls cheap): this many canvas pixels at most for the reveal and the nave, which is the opening in a window of
 *  2000 x 1200 at two to the pixel with its margins, and half as many for the flames' band. A phone keeps RENDER_PX.
 *  The glows in the air, which are soft, keep a density of their own (GLOW_PX canvas px to the CSS px). */
const NAVE_PX = 8.4e6;
const NAVE_FLAME_PX = 4.2e6;
const GLOW_PX = 0.56;
const KINDLE_S = 1.5;
/** The opening's title shows once the picture's top is this far down the window, or higher (css px). */
const TITLE_FROM = 200;
const OUT_S = 0.7;

// the nave (metres; the picture's height is the unit of the lens)
const FOCAL = 1.05;
const EYE = 1.5;
const Z_NEAR = 0.6;
const Z_FAR: [number, number] = [24, 29];
const FRAME_M = 3.9; // DSC_7346's height in metres at its stands: its fullest stand is then 0.35 m across, a flame 8 cm
const TRAY = 0.85; // the sand, above the floor
const TOP = 1.3; // no flame's tip stands higher: under the eye, so under the horizon
// the church: two rows of columns, the left's x and first z, the right's, the bay (shader: _candles-glsl.ts)
const ROWS = { xl: -3.9, xr: 2.3, zl: 5.0, zr: 5.4, bay: 3.2, n: 8 };
// and through the arch: the same church on the arch's axis, its two rows mirror images (NAVE.z0 is from a wall whose
// back is 4 m off; a phone's nearer wall brings the whole nave with it). The first pair stands just inside the wall,
// behind the jambs; the rows' place and bay are such that in a window 2000 or 1440 px wide every column is either
// wholly behind a jamb or stands clear of it (none is left as a sliver at a jamb's edge).
const NAVE = { x: 2.7, z0: 4.75, bay: 4.05, back: 4 };
// the arch's canvases: the window and this share of it above and below (the page can move before a frame is drawn);
// px round the opening's outline; the flames' band, as a share of the window
const MARGIN = 0.12;
const PAD = 3;
const FLAME_BAND = 0.62;
/** The lamps hanging in the nave: metres from the axis, the flame's height, metres from the camera, the glass. In the
 *  aisle between the rows, so no column ever stands in front of one. A unit of the lamp's drawing is LAMP_UNIT m (its
 *  bowl 22 cm across). */
const NAVE_LAMPS: readonly (readonly [number, number, number, 'red' | 'amber' | 'clear'])[] = [
  [-0.8, 4.2, 12.6, 'amber'],
  [0.85, 4.5, 14.0, 'red'],
  [-0.3, 5.4, 18.4, 'clear'],
  [0.5, 5.9, 21.6, 'amber'],
  // two before the apse, in its arch: their light is what shows the nave has an end
  [-0.72, 3.7, 26.9, 'amber'],
  [0.78, 4.15, 27.6, 'red'],
];
/** The lights' colours on the stone (linear): a stand's bare tapers; a lamp's flame through its glass (the glass's
 *  colours as _candles-lights.ts has them for the wall's lamps, a little deeper). The stone's own colour is the
 *  wall's: it is this that makes the nave orange. */
const TAPER_LIGHT: readonly [number, number, number] = [1, 0.27, 0.035];
const LAMP_LIGHT: Record<'red' | 'amber' | 'clear', readonly [number, number, number]> = { red: [1, 0.2, 0.07], amber: [1, 0.42, 0.12], clear: [1, 0.52, 0.2] };
/** The lights in the stone's exposure; the light that is everywhere in a church full of candles (so no stone is quite
 *  black); the worn floor's sheen. Sill: a tray on the sill, on the reveal beside it (a phone's thinner wall stands
 *  nearer its lights). */
const NAVE_EXPO = { lights: 0.4, dark: 0.02, sheen: 1, lamp: 0.9, sill: 0.05, sillLite: 0.02 };
const LAMP_UNIT = 0.0058;
/** The title leaves by the time the eye is this low (m over the floor): level with the tapers. */
const TITLE_UNTIL = 1.45;
const LIGHTS = 32;
// a column's lower parts (as the shader draws them): the plinth's half width and height, the base's radius
const COLUMN = { plh: 0.47, hpl: 0.72, rbs: 0.43 };
// The stands down the nave, nearest first: metres from the aisle's middle, metres from the viewer, which of the
// photograph's stands (null: one tall taper on its own stem). The opening's two nearest of all, one at each side of
// the column, are set in build() from the picture's own width.
type Placed = readonly [number, number, number[] | null];
const SET: readonly Placed[] = [
  [-1.25, 2.15, [1]],
  [0.72, 1.85, [0]],
  [1.5, 3.15, [2]],
  [-2.3, 3.4, [1, 2]],
  [-3.15, 4.15, [2]], // at the foot of the first column on the left
  [1.5, 4.9, [1, 2]], // and on the right
  [-1.05, 5.9, [2]],
  [0.95, 6.7, [0, 1]],
  [-3.0, 7.7, [1]],
  [1.55, 8.1, [2]],
  [-0.9, 9.3, null],
  [1.1, 10.0, [1]],
  [-3.0, 10.9, [2]],
  [1.55, 11.4, [1, 2]],
];
// The opening's, since Jack's third review (October 5, 2026: pulled back, no candle close by): the
// ending's camera, none nearer than 3.3 m, but more of them and wider, so the full width of the window is filled.
const SET_OPEN: readonly Placed[] = [
  [-2.3, 3.4, [1, 2]],
  [1.45, 3.55, [2]],
  [-3.55, 4.3, [2]], // at the foot of the first column on the left
  [2.75, 4.7, [1, 2]], // and beyond the first on the right
  [-0.85, 4.95, [1]],
  [0.65, 5.7, [0, 1]],
  [-5.2, 5.6, [1, 2]], // in the aisle beyond the left row
  [-2.75, 6.5, [1]],
  [1.65, 6.95, [2]],
  [3.4, 7.6, [1]],
  [-1.3, 7.75, [2]],
  [-4.9, 8.4, [2]],
  [0.35, 8.7, null],
  [-3.0, 9.4, [1, 2]],
  [1.45, 10.0, [1]],
  [-0.65, 10.8, [2]],
  [2.25, 11.4, [1, 2]],
  [-2.05, 12.1, [1]],
];
// Through the arch: the opening's stands re-seated in the aisle between the two rows (2.7 m either side of the axis),
// none nearer than a metre behind the wall. Nothing stands in the side aisles: from the axis the columns hide them.
const SET_ARCH: readonly Placed[] = [
  [-1.1, 5.0, [1, 2]],
  [0.95, 5.3, [2]],
  [-0.15, 6.05, [1]],
  [1.45, 6.6, [0, 1]],
  [-1.5, 6.9, [2]],
  [0.5, 7.5, [1, 2]],
  [-0.7, 8.1, [2]],
  [1.35, 8.7, [1]],
  [-1.45, 9.5, [1, 2]],
  [0.1, 9.9, null],
  [0.9, 10.6, [2]],
  [-0.55, 11.3, [1]],
  [1.5, 12.0, [1, 2]],
  [-1.3, 12.6, [2]],
  [0.3, 13.3, [0, 1]],
];
// The ending's, through the arch: a bookend. Fewer than half the opening's, none in the first metre and a half
// behind the wall, thinning to the dark.
const SET_ARCH_END: readonly Placed[] = [
  [0.95, 5.5, [2]],
  [-1.2, 6.3, [1]],
  [0.1, 7.6, [1, 2]],
  [1.4, 9.1, [1]],
  [-0.9, 10.4, null],
  [-1.45, 11.9, [2]],
  [0.7, 13.2, [0, 1]],
];
/** Through the arch, the opening and the ending: the stands; metres between the far stands, at least; the lights'
 *  strength on the stone (the ending's church is dimmer); which of NAVE_LAMPS hang (the ending keeps one down the
 *  nave and the two before the apse). */
const ARCH_LOOKS: Record<'opening' | 'ending', { set: readonly Placed[]; farStep: number; dim: number; lamps: readonly number[] }> = {
  opening: { set: SET_ARCH, farStep: 1.15, dim: 1, lamps: [0, 1, 2, 3, 4, 5] },
  ending: { set: SET_ARCH_END, farStep: 2.6, dim: 0.72, lamps: [1, 4, 5] },
};
// The ending's as a flat picture (the lab page): fewer, none near, most of them to the right of the link.
const SET_END: readonly Placed[] = [
  [1.35, 4.2, [2]],
  [-2.9, 5.6, [1]],
  [0.55, 6.6, [1, 2]],
  [2.0, 8.4, [1]],
  [-0.7, 9.6, null],
  [-3.0, 10.9, [2]],
  [1.2, 11.8, [0, 1]],
];

interface Look {
  bleed: boolean; // the picture spans the window's width (under the rail too), else its box's
  lead: number; // where it starts in its box, in screens
  hor: number; // the horizon, down the picture
  gain: number; // the stone's light
  near: boolean; // a stand at each side of the column
  set: readonly Placed[];
  farStep: number; // metres between the far stands, at least
  fade: [number, number, number]; // the light falls off over this share of the picture at its top, its foot, its sides
}
const LOOKS: Record<'opening' | 'ending', Look> = {
  opening: { bleed: true, lead: LEAD_SCREENS, hor: 0.5, gain: 0.62, near: false, set: SET_OPEN, farStep: 1.15, fade: [0.1, 0.17, 0] },
  ending: { bleed: false, lead: 0, hor: 0.5, gain: 0.42, near: false, set: SET_END, farStep: 2.6, fade: [0.12, 0.2, 0.06] },
};

export interface CandleRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface CandlesOptions {
  kind?: 'opening' | 'ending';
  height?: () => number;
  text?: () => CandleRect[];
  /** WINDOW px: boxes with no light behind them (default: `text`). The opening's title is not among them: its words
   *  stand straight on the scene (Jack asked for the dark backing to go, October 5, 2026). */
  shade?: () => CandleRect[];
  litFrom?: () => number;
  title?: HTMLElement | null;
  reducedMotion?: boolean;
  feedGovernor?: boolean;
  /** The opening only: the arch it is seen through, as the page is laid out now. With it the picture is the nave in
   *  true depth (the head of this file); without it, the picture in the page as before (the lab page). */
  arch?: () => ArchPlan | null;
  /** With `arch`: the trays standing on the arch's sill (window x, strength, seed): their light falls into the opening. */
  sillLights?: () => { x: number; I: number; seed: number }[];
}
export interface CandlesHandle {
  relayout(): void;
  /** ?gputime: forget the frames timed so far */
  gpuReset?(): void;
  /** the stands lit this frame: their foot on the floor (window x, document y) and their light (for the ground below the picture) */
  emitters?(): readonly { x: number; yDoc: number; I: number; z: number }[];
  /** the picture's place: its top (document px), height, and the fall-off at its top and foot (css px) */
  geometry?(): { top: number; height: number; fadeTop: number; fadeFoot: number };
  info(): Record<string, unknown>;
  destroy(): void;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Candle {
  dx: number; // across its stand, m
  foot: number; // the flame's foot above the floor, m
  H: number; // the flame's height, m
  len: number; // the taper's length, m
  w: number; // its width, m
  th: number; // when it kindles (0..1 of the kindling), or -1: lit
  lean0: number;
  stretch: number;
  seed: number;
  tilt: number;
  bend: number;
  gain: number;
  back: number; // where it stands in the sand, -1 the back of the tray to 1 the front
  lean: number;
  vel: number;
  gut: number;
  k: number; // this frame's kindling
  v: number; // and how clear it stands of text and of the picture's edges, 0..1
}
interface Stand {
  x: number; // m from the aisle's middle
  z: number; // m down the nave
  half: number; // half its width, m
  tray: number; // the sand's height, m; a single candle on its own stem has no tray
  single: boolean;
  seed: number;
  born: number; // a clicked candle's time of lighting, else -1
  hL: number; // its light's height, m
  col: [number, number]; // the column it stands by (its shadow on the floor), or far away
  candles: Candle[];
}

// the photograph's three stands: their flames' places across and their heights
const GROUPS = [0, 1, 2].map((g) => {
  const fl = FLAMES.filter((f) => f[3] === g);
  const us = fl.map((f) => f[0]);
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  return { fl, uc: (u0 + u1) / 2, half: ((u1 - u0) / 2) * FRAME_M * FRAME_AR };
});
const V_LOW = Math.max(...FLAMES.map((f) => f[1]));
// which of them a place on the floor takes, and how often (the pair of flames, group 0, mostly beside another)
const VARIANTS: { groups: number[]; weight: number }[] = [
  { groups: [1], weight: 2.6 },
  { groups: [2], weight: 3 },
  { groups: [1, 2], weight: 1.5 },
  { groups: [0, 1], weight: 0.7 },
  { groups: [0, 1, 2], weight: 0.3 },
  { groups: [0], weight: 0.4 },
];

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('candles shader: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('candles program: ' + gl.getProgramInfoLog(p));
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

/** What the arch lets through, for the shaders that cut to it (archCut): the opening on the wall's face in the
 *  picture's css px (axis x, sill y, half width, the springing's height), its arcs' centres beyond the axis, the
 *  eye's y in the picture, and the wall's back over its face as distances. */
interface Cut {
  arch: [number, number, number, number];
  arch2: [number, number, number, number];
}

/** One context's share: the quad, an instanced array of `floats` per instance, the candle program (cut to the arch if `arch`). */
function kit(gl: WebGL2RenderingContext, arch = false) {
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const instanced = (floats: number) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < floats / 4; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, floats * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf };
  };
  const candleP = program(gl, CANDLE_VS, arch ? NAVE_CANDLE_FS : CANDLE_FS);
  const candleVao = instanced(16);
  /** Draw n candle instances into a box W x H css px whose top is `top` in the picture (pic: the picture's size; edge: its fall-off, css px). */
  const drawCandles = (data: Float32Array, n: number, W: number, H: number, top: number, px: number, t: number, pic: [number, number], edge: [number, number, number], left = 0, cut: Cut | null = null) => {
    if (!n) return;
    gl.useProgram(candleP.p);
    gl.uniform2f(candleP.u.uRes, W, H);
    gl.uniform1f(candleP.u.uTop, top);
    gl.uniform1f(candleP.u.uLeft, left);
    if (cut) {
      gl.uniform4fv(candleP.u.uArch, cut.arch);
      gl.uniform4fv(candleP.u.uArch2, cut.arch2);
    }
    gl.uniform1f(candleP.u.uPx, px);
    gl.uniform1f(candleP.u.uTime, t);
    gl.uniform1f(candleP.u.uFade, 1);
    gl.uniform2f(candleP.u.uPic, pic[0], pic[1]);
    gl.uniform3f(candleP.u.uEdge, edge[0], edge[1], edge[2]);
    gl.uniform3fv(candleP.u.cCore, CANDLE.core);
    gl.uniform3fv(candleP.u.cEdge, CANDLE.edge);
    gl.uniform3fv(candleP.u.cTaperLit, CANDLE.taperLit);
    gl.uniform3fv(candleP.u.cTaperMid, CANDLE.taperMid);
    gl.uniform3fv(candleP.u.cTaperDark, CANDLE.taperDark);
    gl.uniform3fv(candleP.u.cHalo, CANDLE.halo);
    gl.bindVertexArray(candleVao.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, candleVao.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 16), gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  };
  return { quad, instanced, drawCandles };
}

class Instances {
  data = new Float32Array(16 * 1024);
  n = 0;
  put(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, k: number, l: number, m: number, n: number, p: number, q: number, r: number, s: number) {
    if ((this.n + 1) * 16 > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    const j = this.n++ * 16;
    const o = this.data;
    o[j] = a; o[j + 1] = b; o[j + 2] = c; o[j + 3] = d; o[j + 4] = e; o[j + 5] = f; o[j + 6] = g; o[j + 7] = h;
    o[j + 8] = k; o[j + 9] = l; o[j + 10] = m; o[j + 11] = n; o[j + 12] = p; o[j + 13] = q; o[j + 14] = r; o[j + 15] = s;
  }
}

/**
 * The scene in the room (_light.ts mounts it): the nave through the arch in the `lights` slot at the head of
 * #jerusalem, under its title, and once more through the same arch in the `ending` slot, the room's last track,
 * with the link to the next room on the wall under its sill; the wall they are cut in, Jerusalem's ground, from the
 * top of the room to the foot of the Old City and again from Elsewhere to the page's foot; and the lamps and trays
 * that stand in front of that wall.
 */
/** An element's box in document px from its offsets: where it rests, whatever transform it is under. */
function restingBox(el: HTMLElement): CandleRect {
  let top = 0;
  let left = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    top += e.offsetTop;
    left += e.offsetLeft;
  }
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

export function candleGround(ctx: LightContext): LightHandle {
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="lights"]');
  const ending = ctx.room.querySelector<HTMLElement>('[data-hc-ending]');
  const handles: CandlesHandle[] = [];
  // The landing (Jack, October 6, 2026: the first screen on the dome photograph's own colours, then a passage to the wall on the scroll): the colours hold to the foot of the first screen or just
  // past the photograph, whichever is lower, then half a screen of passage into the stone and the candles.
  const openerFrame = ctx.room.querySelector<HTMLElement>('section.visit#opener figure[data-photo] .photo__frame');
  const passage = () => {
    const vh = window.innerHeight;
    const foot = openerFrame ? ctx.doc(openerFrame).bottom : 0;
    const t0 = Math.max(foot + 0.05 * vh, vh);
    return { t0, t1: t0 + 0.5 * vh };
  };
  // The arch onto the nave, in the wall at the head of Jerusalem: one plan for the wall's face (the ground), the
  // trays on its sill (the lights) and everything seen through it (the nave). Read when the page's boxes move.
  const desk = window.matchMedia('(min-width: 960px)');
  let plan: ArchPlan | null = null;
  const readArch = () => {
    if (!track) return (plan = null);
    const vw = document.documentElement.clientWidth;
    // (a phone: the title stands on the wall over the arch, at the track's top, so the arch's ring starts under it)
    const title = track.querySelector<HTMLElement>('[data-hc-title]');
    const lead = !desk.matches && title ? Math.max(ARCH_LEAD, title.offsetHeight + Math.min(RING, 0.25 * 0.86 * vw) + 56) : undefined;
    return (plan = archPlan(ctx.doc(track).top, vw, !desk.matches, lead));
  };
  readArch();
  // The same arch once more, in the room's last track (the ending): its crown ENDING_LEAD under the track's top.
  let plan2: ArchPlan | null = null;
  const readArch2 = () => {
    if (!ending) return (plan2 = null);
    return (plan2 = archPlan(restingBox(ending).top, document.documentElement.clientWidth, !desk.matches, ENDING_LEAD));
  };
  readArch2();
  let nave: CandlesHandle | null = null;
  let floats: FloatHandle | null = null;
  let nave2: CandlesHandle | null = null;
  let floats2: FloatHandle | null = null;
  const elsePhotos = () => [...ctx.room.querySelectorAll<HTMLElement>('section.visit#elsewhere figure[data-photo] .photo__frame')].map(restingBox);
  if (track) {
    const title = track.querySelector<HTMLElement>('[data-hc-title]');
    const h = mountCandles(track, {
      kind: 'opening',
      title,
      arch: readArch,
      sillLights: () => (floats ? floats.entries().filter((e) => e.sill).map((e) => ({ x: e.x, I: e.I * e.shown, seed: e.seed })) : []),
    });
    handles.push(h);
    nave = h;
    (window as unknown as { __candles: CandlesHandle }).__candles = h;
    // the lamps hanging in front of the wall and the trays on its ledges, from under the opener to the section's last
    // photograph; none across the arch (the lamps seen through it hang in the nave, and are the nave's)
    const hs = ctx.section('holy-sepulchre');
    if (hs) {
      const f = mountFloatLights({
        host: track,
        // (the lamps come in during the passage out of the landing's colours, never on the first screen)
        // (to where the section's last photograph rests: read with the room's arrival transform, which holds a
        // photograph 28 px low until it is in view, the region was 28 px longer until the last row arrived, and every
        // lamp was laid again, a little moved, when it did)
        region: () => {
          const t = passage().t0 + 0.3 * window.innerHeight;
          const ph = [...ctx.room.querySelectorAll<HTMLElement>('section.visit#holy-sepulchre figure[data-photo] .photo__frame')].map(restingBox);
          return { top: t, bottom: ph.length ? Math.max(...ph.map((p) => p.bottom)) : ctx.doc(hs).bottom };
        },
        // the opening and its dressed stones; on a phone, also the wall over the arch that the title stands on
        avoid: () => {
          if (!plan) return [];
          const hole = { left: plan.cx - plan.half - 70, right: plan.cx + plan.half + 70, top: plan.crown - plan.ring - 40, bottom: plan.sill + 60 };
          return plan.lite ? [hole, { left: -1e5, right: 1e5, top: ctx.doc(track).top - 40, bottom: plan.crown - plan.ring }] : [hole];
        },
        ledges: (top, bottom) => {
          const pa = passage();
          return ledgesWithArch(top, bottom, plan).filter((y) => y > pa.t0 + 0.42 * window.innerHeight);
        },
        sill: () => (plan ? { ledge: sillLedge(plan), left: plan.cx - plan.half, right: plan.cx + plan.half } : null),
        // a click on the wall is the wall's; one inside the opening is the nave's
        clickable: (x, yDoc) => !(plan && inArch(plan, x, yDoc)),
        // (where the photographs rest: their boxes without the room's arrival transform, which holds a photograph
        // 28 px low until it is in view)
        photos: () => [...ctx.room.querySelectorAll<HTMLElement>('section.visit:is(#opener, #holy-sepulchre) figure[data-photo] .photo__frame')].map(restingBox),
        railText: ctx.railText,
        railRight: () => (desk.matches ? track.getBoundingClientRect().left : 0),
      });
      handles.push({ relayout: f.relayout, destroy: f.destroy, info: () => ({ onScreen: false }) });
      floats = f;
      (window as unknown as { __floatLights: typeof f }).__floatLights = f;
    }
  }
  // Jerusalem's ground: the stone behind the photographs, from the top of the room to the foot of the Old City, lit
  // by these candles and, from the Holy Sepulchre's last row down, by the day (October 7, 2026: one masonry, no gap
  // of plain ground and no second stone for the Wall; _candles-ground.ts "The way out to the Western Wall")
  const scroll = ctx.room.querySelector<HTMLElement>('.scroll');
  const wall = ctx.section('western-wall');
  if (scroll && track) {
    let fadeAt = { from: 1e9, to: 1e9 };
    // (only where the page has no Western Wall section, so no way out is planned: the ground then ends at the Holy
    // Sepulchre's last row, as it did)
    const readFade = () => {
      const ph = ctx.photos('holy-sepulchre');
      const gap = wall?.previousElementSibling as HTMLElement | null;
      const end = ph.length ? Math.max(...ph.map((p) => p.bottom)) : gap ? ctx.doc(gap).top : 1e9;
      fadeAt = { from: end - 0.2 * window.innerHeight, to: end + 0.03 * window.innerHeight };
    };
    readFade();
    const g = mountCandleGround({
      room: ctx.room,
      scroll,
      photos: () => [...ctx.room.querySelectorAll<HTMLElement>('section.visit:is(#opener, #holy-sepulchre, #western-wall, #old-city, #elsewhere) figure[data-photo] .photo__frame')],
      floats,
      nave,
      arch: () => plan,
      fade: () => fadeAt,
      opener: openerFrame ? { frame: openerFrame, id: openerFrame.closest<HTMLElement>('figure[data-photo]')?.dataset.photo ?? '' } : null,
      passage,
      // Elsewhere and the ending: the wall again from just over Elsewhere's top to the page's foot (the boxes where
      // they rest: a row waiting to arrive is drawn 28 px low), with the ending's arch in it
      elsewhere: () => {
        const sec = ctx.section('elsewhere');
        const ph = elsePhotos();
        return sec && ph.length ? { secTop: restingBox(sec).top, rowsFoot: Math.max(...ph.map((p) => p.bottom)), foot: restingBox(scroll).bottom, arch: plan2 } : null;
      },
      floats2: () => floats2,
      nave2: () => nave2,
      // the way out to the Wall: from the foot of the Holy Sepulchre's last photograph (where it rests, whatever
      // arrival transform it is under) to the top of the Wall's section; the ground plans the rest
      way: () => {
        const ph = [...ctx.room.querySelectorAll<HTMLElement>('section.visit#holy-sepulchre figure[data-photo] .photo__frame')].map(restingBox);
        return wall && ph.length ? { sepFoot: Math.max(...ph.map((p) => p.bottom)), wallTop: ctx.doc(wall).top } : null;
      },
    });
    // (the lights were laid before the way out was planned: the last trays and lamps stand by that plan)
    floats?.relayout();
    handles.push({ relayout: () => { readFade(); g.relayout(); floats?.relayout(); }, destroy: g.destroy, info: () => ({ ...g.info(), onScreen: g.onScreen() }) });
    (window as unknown as { __hcGround: typeof g }).__hcGround = g;
  }
  if (ending) {
    // the nave once more, through the same arch: lit on arrival, as the opening is
    const h = mountCandles(ending, {
      kind: 'ending',
      arch: readArch2,
      sillLights: () => (floats2 ? floats2.entries().filter((e) => e.sill).map((e) => ({ x: e.x, I: e.I * e.shown, seed: e.seed })) : []),
    });
    handles.push(h);
    nave2 = h;
    (window as unknown as { __candlesEnd: CandlesHandle }).__candlesEnd = h;
    // the lights of that wall, from Elsewhere to the page's foot: a click plants a taper on it as in Jerusalem; its own
    // lamps and trays stand only where the glass's light goes, over the arch and on its sill (_candles-lights.ts)
    const pad = (r: CandleRect, x: number, y: number): CandleRect => ({ left: r.left - x, top: r.top - y, right: r.right + x, bottom: r.bottom + y });
    const f = mountFloatLights({
      host: ending,
      region: () => {
        const p = elsePlan();
        const box = restingBox(ending);
        return p ? { top: p.whole, bottom: p.foot } : { top: box.top, bottom: box.bottom };
      },
      // the opening and its dressed stones; the link and the colophon, which stand on this wall
      avoid: () => {
        const out: CandleRect[] = [];
        if (plan2) out.push({ left: plan2.cx - plan2.half - 70, right: plan2.cx + plan2.half + 70, top: plan2.crown - plan2.ring - 40, bottom: plan2.sill + 60 });
        const link = ending.querySelector<HTMLElement>('.hc-next');
        const colophon = ctx.room.querySelector<HTMLElement>('.colophon');
        if (link) out.push(pad(restingBox(link), 40, 30));
        if (colophon) out.push(pad(restingBox(colophon), 40, 60));
        return out;
      },
      ledges: (top, bottom) => ledgesWithArch(top, bottom, plan),
      sill: () => (plan2 ? { ledge: sillLedge(plan2), left: plan2.cx - plan2.half, right: plan2.cx + plan2.half } : null),
      clickable: (x, yDoc) => !(plan2 && inArch(plan2, x, yDoc)),
      photos: elsePhotos,
      railText: ctx.railText,
      railRight: () => (desk.matches ? ending.getBoundingClientRect().left : 0),
      ending: () => {
        const p = elsePlan();
        return p && p.arch ? { ledge: p.ledge, from: p.rowsFoot, to: p.arch.crown - p.arch.ring - 20 } : null;
      },
    });
    handles.push({ relayout: f.relayout, destroy: f.destroy, info: () => ({ onScreen: false }) });
    floats2 = f;
    (window as unknown as { __floatLights2: typeof f }).__floatLights2 = f;
  }
  return {
    relayout: () => { readArch(); readArch2(); handles.forEach((h) => h.relayout()); },
    destroy: () => handles.forEach((h) => h.destroy()),
    onScreen: () => handles.some((h) => h.info().onScreen === true && h.info().still !== true),
  };
}

/** The camera of one frame: the vanishing point and the horizon in the picture (css px), the lens (css px), the eye's height over the floor (m). */
interface Cam {
  cx: number;
  yH: number;
  F: number;
  eye: number;
}

export function mountCandles(box: HTMLElement, o: CandlesOptions = {}): CandlesHandle {
  const kind = o.kind ?? 'opening';
  const look = LOOKS[kind];
  // through the arch, in true depth (the room's opening and its ending), or the picture in the page (the lab page)
  const useArch = typeof o.arch === 'function';
  const archLook = ARCH_LOOKS[kind];
  const query = new URLSearchParams(location.search);
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const forceStill = (query.get('candles') ?? '').split(',').includes('still');
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();
  // the title's opacity is _titles.ts's: this scene only says whether its picture is on screen
  // The opening's title (Jack, October 5, 2026: level with the room's heading, gone at the first click): pinned at the rail title's height (CSS). As a picture in the page it is shown while the
  // picture is behind it, from its top TITLE_FROM px below the window's top to the horizon coming up under it.
  // Through the arch it is shown while the opening is behind the whole of it (from the springing passing its top)
  // until the eye is level with the tapers (TITLE_UNTIL), and never while a lamp in the nave is behind it. A click in
  // the scene puts it away for as long as the scene stays on screen.
  let dismissed = false;
  let picDocTop = 0;
  let titleTo = Infinity; // the page offset past which the scene no longer suits the words
  const said = announce(o.title, { ramp: 220, until: () => (dismissed ? -Infinity : titleTo) });

  const mkCanvas = () => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = `position:absolute;left:0;top:0;display:block;pointer-events:none;${useArch ? 'will-change:transform;' : ''}`;
    return c;
  };
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  const canvas = mkCanvas(); // the ground
  const flameCanvas = mkCanvas(); // the flames' band
  box.prepend(canvas, flameCanvas);
  // (through the arch the ground's canvas is opaque inside the opening and clear outside it)
  const opts: WebGLContextAttributes = { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' };
  const gl = canvas.getContext('webgl2', opts);
  const fgl = gl ? flameCanvas.getContext('webgl2', opts) : null;
  if (!gl || !fgl) {
    box.dataset.candles = 'off';
    canvas.remove();
    flameCanvas.remove();
    said.say(1);
    return { relayout() {}, info: () => ({ off: true }), destroy() {} };
  }
  const floatOk = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const timer = gpuTimer(gl); // (?gputime: the ground canvas's passes through the arch, for info())

  const ground = kit(gl, useArch);
  const flame = kit(fgl, useArch);
  const glowP = program(gl, GLOW_VS, GLOW_FS);
  const backP = program(gl, BACK_VS, useArch ? NAVE_FS : BACK_FS);
  const glowVao = ground.instanced(8);
  const backVao = gl.createVertexArray()!;
  gl.bindVertexArray(backVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, ground.quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const glowTex = gl.createTexture()!;
  const glowFbo = gl.createFramebuffer()!;
  let gw = 0;
  let gh = 0;

  // ---- through the arch: the wall's baked surface for the reveal, and the lamps that hang in the nave
  let detailTex: WebGLTexture | null = null;
  const lampP = useArch ? program(gl, LAMP_VS, LAMP_FS) : null;
  interface NaveLamp { x: number; h: number; z: number; seed: number; glass: 'red' | 'amber' | 'clear'; body: WebGLTexture; flame: WebGLTexture; w: number; ht: number; fx: number; fy: number }
  let plainSampler: WebGLSampler | null = null;
  let mipSampler: WebGLSampler | null = null;
  const naveLamps: NaveLamp[] = [];
  if (useArch) {
    detailTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, detailTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, detailTex, 0);
    gl.viewport(0, 0, 512, 512);
    gl.useProgram(program(gl, QUAD_VS, DETAIL_FS).p);
    gl.bindVertexArray(backVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    // it is read two ways: plainly, as the wall's own shader reads it (the reveal: the wall's stone); and through its
    // mip chain with anisotropy (the nave's stone, at its distances and glancing angles)
    gl.bindTexture(gl.TEXTURE_2D, detailTex);
    gl.generateMipmap(gl.TEXTURE_2D);
    const sampler = (min: number) => {
      const s = gl.createSampler()!;
      gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, min);
      gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.REPEAT);
      return s;
    };
    plainSampler = sampler(gl.LINEAR);
    mipSampler = sampler(gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.samplerParameterf(mipSampler, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    const art = new Map<string, { body: WebGLTexture; flame: WebGLTexture; w: number; h: number; fx: number; fy: number }>();
    const upload = (c: HTMLCanvasElement) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    NAVE_LAMPS.forEach(([x, h, z, glass], i) => {
      if (!archLook.lamps.includes(i)) return;
      let a = art.get(glass);
      if (!a) {
        const d = lampArt(glass);
        a = { body: upload(d.body), flame: upload(d.flame), w: d.w, h: d.h, fx: d.fx, fy: d.fy };
        art.set(glass, a);
      }
      naveLamps.push({ x, h, z, glass, seed: (i * 0.37 + 0.11) % 1, body: a.body, flame: a.flame, w: a.w, ht: a.h, fx: a.fx, fy: a.fy });
    });
  }

  // ---- state
  let W = 0; // the picture, css px
  let PH = 0;
  let px = 1; // the ground: canvas px per css px
  let fpx = 1; // the flames' band
  let bandTop = 0;
  let bandH = 0;
  let F = 1; // the lens, css px
  let yH = 0; // the horizon, css px down the picture
  let cx = 0; // the vanishing point's x
  let edge: [number, number, number] = [1, 1, 1]; // the light's fall-off at the top, the foot and the sides, css px
  let off = 0; // how far into the window the box starts (full bleed), css px
  let colCx = 0; // the box's middle, picture px
  let lead = 0; // the picture's top in its box, css px
  let signature = '';
  let stands: Stand[] = []; // far to near
  const clicked: Stand[] = [];
  const stems = new Instances();
  const lights = new Instances();
  let ginst = new Float32Array(8 * 256);
  let gn = 0;
  const nLights = useArch ? NAVE_LIGHTS : LIGHTS;
  const lightU = new Float32Array(nLights * 4);
  const lightB = new Float32Array(nLights * 4);
  const lightC = new Float32Array(nLights * 4);
  const bounceU = new Float32Array(8 * 4);
  let found: number[] = []; // this frame's lights, far to near: x, height, z, strength, column x, column z, sx, floorY, k
  let foundC: number[] = []; // and, four to each: its colour on the stone, and what it is (1 a stand, 0 a lamp, 2 a tray on the sill)
  let xs = 1;
  let drawn: Record<string, number> = { stands: 0, flames: 0, lit: 0, lights: 0, tallest: 0, ms: 0 };
  let picDoc = 0; // the picture's top, document px
  let emit: { x: number; yDoc: number; I: number; z: number }[] = [];
  let lastTier = gov.tier;
  let visible = false; // the IntersectionObserver's word
  let onScreen = false;
  // the kindling: 0 dark to 1 lit (the clock's, never the scroll's)
  let kp = 0;
  let arrivedAt = -1; // the opening: when its flames' band first came into the window (performance.now ms)
  let want = 0; // the ending: lit or not
  // through the arch
  let plan: ArchPlan | null = null;
  let boxDoc = { left: 0, top: 0 }; // the box's left in the window and its top in the document, as laid out
  let FW = 0; // the flames' canvas's width, css px
  let zOff = 0; // the nave's distance from the camera, less NAVE.back's
  let titleBox = { top: 0, h: 0, pinFrom: Infinity };
  let titleUntil = TITLE_UNTIL;
  let lastSy = NaN;
  let lastEye = NaN;
  let draws = 0; // frames drawn through the arch (the scene at the page's other end must not add to it)

  const still = () => forceStill || o.reducedMotion === true || (o.reducedMotion === undefined && rmQuery.matches) || gov.tier >= 4;
  /** Through the arch: the one composed frame (the eye STILL_EYE over the floor, riding the page) instead of the camera. */
  const fixedEye = () => still() || (plan?.lite ?? false);

  /** Size the two canvases: the ground the picture, the flames their band; RENDER_PX at most each, less at the governor's lower tiers. */
  function size() {
    const vh = window.innerHeight;
    // (a phone: two canvas pixels to a CSS pixel at most, and thirty frames a second in frame(): the flicker, at less heat)
    const dpr = Math.min(window.devicePixelRatio || 1, lite() ? 2 : 8);
    const tierK = [1, 0.85, 0.7, 0.7, 1][Math.min(4, gov.tier)];
    const set = (c: HTMLCanvasElement, w: number, h: number, k: number, top: number, left: number) => {
      const cw = Math.max(2, Math.round(w * k));
      const ch = Math.max(2, Math.round(h * k));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      c.style.top = `${top}px`;
      c.style.left = `${left}px`;
    };
    if (useArch) {
      // the ground: the opening's width by the window and a margin; the flames: what the wall's back lets through by
      // their band. Each is put where the window is, every frame (frameArch).
      const a = plan;
      if (!a) return;
      const r = box.getBoundingClientRect();
      boxDoc = { left: r.left, top: r.top + window.scrollY };
      W = 2 * a.half + 2 * PAD;
      PH = Math.round(vh * (1 + 2 * MARGIN));
      px = Math.min(dpr, Math.sqrt((lite() ? RENDER_PX : NAVE_PX) / Math.max(1, W * PH))) * tierK;
      FW = Math.ceil((2 * a.half * a.wall) / (a.wall + a.thick)) + 2 * PAD;
      bandH = Math.min(PH, Math.round(FLAME_BAND * vh));
      fpx = Math.min(dpr, Math.sqrt((lite() ? RENDER_PX : NAVE_FLAME_PX) / Math.max(1, FW * bandH))) * tierK;
      set(canvas, W, PH, px, 0, a.cx - a.half - PAD - boxDoc.left);
      set(flameCanvas, FW, bandH, fpx, 0, a.cx - FW / 2 - boxDoc.left);
    } else {
      // full bleed: the canvases reach from the window's left edge (under the rail) to its right, however far into the
      // window the box starts; the vanishing point stays on the box's middle
      const boxW = box.clientWidth || document.documentElement.clientWidth;
      off = look.bleed ? Math.max(0, box.getBoundingClientRect().left) : 0;
      W = look.bleed ? document.documentElement.clientWidth : boxW;
      colCx = off + boxW / 2;
      lead = Math.round(look.lead * vh);
      PH = Math.max(200, Math.round(o.height ? o.height() : kind === 'ending' ? ENDING_SCREENS * vh : vh));
      px = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * PH))) * tierK;
      bandTop = Math.round((look.hor - 0.02) * PH);
      bandH = PH - bandTop;
      fpx = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * bandH))) * tierK;
      set(canvas, W, PH, px, lead, -off);
      set(flameCanvas, W, bandH, fpx, lead + bandTop, -off);
    }
    // (the glows' target: half the ground's density; through the arch, where the ground is at the screen's, GLOW_PX)
    const gk = useArch ? Math.min(GLOW_PX, px / 2) / px : 0.5;
    const w2 = Math.max(2, Math.round(canvas.width * gk));
    const h2 = Math.max(2, Math.round(canvas.height * gk));
    if (w2 !== gw || h2 !== gh) {
      gw = w2;
      gh = h2;
      gl!.bindTexture(gl!.TEXTURE_2D, glowTex);
      if (floatOk) gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA16F, gw, gh, 0, gl!.RGBA, gl!.HALF_FLOAT, null);
      else gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, gw, gh, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, glowFbo);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, glowTex, 0);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    }
  }

  /** One of the photograph's stands (or a single taper on its own stem), set on the floor. */
  function makeStand(r: () => number, x: number, z: number, group: number | null, mirror: number, th: number | null, tray = TRAY, top = TOP): Stand {
    const seed = r();
    const lean = (r() - 0.5) * 0.7; // a stand's flames lean together, in the air of the place
    const candles: Candle[] = [];
    const base = { born: -1, col: [1e5, 1e5] as [number, number] };
    const one = (dx: number, len: number, rel: number, order: number): Candle => {
      const H = FLAME_H * FRAME_M * (0.86 + 0.16 * rel) * (0.92 + 0.16 * r());
      const c: Candle = {
        dx, foot: 0, H, len, w: H * (0.3 + 0.08 * r()), th: th === null ? -1 : th + order * 0.1 + r() * 0.03,
        lean0: (lean + (r() - 0.5) * 0.3) * mirror, stretch: 0.94 + 0.14 * r(), seed: r(), tilt: (r() - 0.5) * 0.13, bend: (r() - 0.5) * 0.06,
        gain: 0.9 + 0.2 * r(), back: (r() * 2 - 1) * 0.8, lean: 0, vel: 0, gut: 0, k: 0, v: 1,
      };
      c.lean = c.lean0;
      return c;
    };
    if (group === null) {
      // a single tall taper on an iron stem
      const c = one(0, 0.26 + 0.08 * r(), 1.5, 0);
      c.foot = 1.08 + 0.12 * r();
      c.H *= 1.12;
      c.tilt *= 0.4;
      return { ...base, x, z, half: 0.02, tray: c.foot - c.len, single: true, seed, hL: c.foot + 0.04, candles: [c] };
    }
    const G = GROUPS[group];
    const dir = r() < 0.5 ? 1 : -1;
    const drop = r() * 0.3; // a stand is the photograph's, less a few
    let sum = 0;
    for (const [u, v, h] of G.fl) {
      if (G.fl.length > 2 && r() < drop) continue;
      const dx = (u - G.uc) * FRAME_M * FRAME_AR * mirror;
      const order = (dir * dx) / Math.max(1e-6, 2 * G.half) + 0.5;
      const c = one(dx, 0, Math.min(2.1, Math.max(0.5, h / 0.0117)), order);
      // the taper's height over the sand: the photograph's own spread of heights, kept under the eye
      c.len = Math.min(top - tray - c.H * 1.1, 0.09 + (V_LOW - v) * FRAME_M * 0.92 + 0.03 * r());
      c.foot = tray + c.len;
      sum += c.foot;
      candles.push(c);
    }
    candles.sort((a, b) => b.foot - a.foot);
    return { ...base, x, z, half: G.half, tray, single: false, seed, hL: sum / candles.length + 0.04, candles };
  }

  const rowsAt = (): [number, number][] => (useArch ? [[-NAVE.x, NAVE.z0 + zOff], [NAVE.x, NAVE.z0 + zOff]] : [[ROWS.xl * xs, ROWS.zl], [ROWS.xr * xs, ROWS.zr]]);
  const BAY = useArch ? NAVE.bay : ROWS.bay;
  /**
   * Does the line of sight from the eye (`eye` m over the floor) to (x, y, z) (metres) pass through a column before
   * it gets there? The plinth as its box, the base and the shaft as one cylinder of the base's radius up to the
   * block over the capital (the shader's columns, _candles-glsl.ts, are inside these).
   */
  function blocked(qx: number, qy: number, qz: number, eye = EYE) {
    const dy = qy - eye;
    const T1 = 0.999;
    for (const [X, z0] of rowsAt())
      for (let i = 0; i < ROWS.n; i++) {
        const cz = z0 + i * BAY;
        if (cz - 0.8 > qz) break;
        // the plinth (slabs)
        let t0 = 0;
        let t1 = T1;
        const slab = (o: number, d: number, lo: number, hi: number) => {
          if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
          let a = (lo - o) / d;
          let b = (hi - o) / d;
          if (a > b) [a, b] = [b, a];
          t0 = Math.max(t0, a);
          t1 = Math.min(t1, b);
          return t0 <= t1;
        };
        if (slab(0, qx, X - COLUMN.plh, X + COLUMN.plh) && slab(eye, dy, 0, COLUMN.hpl) && slab(0, qz, cz - COLUMN.plh, cz + COLUMN.plh)) return true;
        // the base and the shaft
        const ox = -X;
        const oz = -cz;
        const a = qx * qx + qz * qz;
        const b = 2 * (ox * qx + oz * qz);
        const c = ox * ox + oz * oz - COLUMN.rbs * COLUMN.rbs;
        const disc = b * b - 4 * a * c;
        if (disc <= 0) continue;
        const sq = Math.sqrt(disc);
        const ta = Math.max(0, (-b - sq) / (2 * a));
        const tb = Math.min(T1, (-b + sq) / (2 * a));
        if (ta > tb) continue;
        const ya = eye + dy * ta;
        const yb = eye + dy * tb;
        if (Math.max(ya, yb) >= COLUMN.hpl && Math.min(ya, yb) <= 4.6) return true;
      }
    return false;
  }

  /** The column a place on the floor stands by, if any. */
  const columnBy = (x: number, z: number): [number, number] => {
    let best: [number, number] = [1e5, 1e5];
    let d = 2.4;
    for (const [X, z0] of rowsAt())
      for (let i = 0; i < ROWS.n; i++) {
        const dd = Math.hypot(X - x, z0 + i * BAY - z);
        if (dd < d) { d = dd; best = [X, z0 + i * BAY]; }
      }
    return best;
  };

  /** Set the stands down the nave. Deterministic for the picture's size. */
  function build() {
    const R = rng(kind === 'ending' ? 7419 : 7346);
    const out: Stand[] = [];
    xs = useArch ? 1 : Math.min(1, Math.max(0.42, W / (1.55 * PH))); // a narrower picture, a narrower nave
    const kindle = (z: number) => 0.74 * Math.pow(clamp01((z - zOff - 0.8) / 24), 0.6);
    const cluster = (x: number, z: number, groups: number[] | null, tray = TRAY, top = TOP) => {
      const first = out.length;
      const mirror = R() < 0.5 ? 1 : -1;
      if (groups === null) out.push(makeStand(rng(Math.floor(R() * 1e9)), x, z, null, 1, kindle(z)));
      else {
        const gs = mirror < 0 ? [...groups].reverse() : groups;
        const widths = gs.map((g) => 2 * GROUPS[g].half + 0.12);
        const total = widths.reduce((a, b) => a + b, 0) + (gs.length - 1) * 0.16;
        let at = x - total / 2;
        gs.forEach((g, i) => {
          out.push(makeStand(rng(Math.floor(R() * 1e9)), at + widths[i] / 2, z + (R() - 0.5) * 0.2, g, mirror, kindle(z), tray, top));
          at += widths[i] + 0.16;
        });
      }
      for (let i = first; i < out.length; i++) out[i].col = columnBy(out[i].x, out[i].z);
    };
    if (useArch) {
      // down the aisle between the two rows, and farther: fewer, smaller, to the dark
      for (const [x, z, groups] of archLook.set) cluster(x, z + zOff, groups);
      let side = 1;
      for (let z = 14.1; z < Z_FAR[0] - 1; z += archLook.farStep + 1.5 * R()) {
        const p = R();
        cluster(side * (p < 0.5 ? 0.45 + 0.5 * R() : 1.0 + 0.55 * R()), z + zOff, p < 0.2 ? null : VARIANTS[Math.floor(R() * 3)].groups);
        side = -side;
      }
      stands = [...out, ...clicked].sort((a, b) => b.z - a.z);
      return;
    }
    if (look.near) {
      // the two nearest, one at each side of the column: a taller stand, its flames a hand high
      const wide = W >= 960;
      const zf = wide ? 1.3 : 1.9;
      cluster(((off + 0.075 * (W - off) - cx) * zf) / F, zf, [2], 0.8, 1.22);
      cluster(((0.93 * W - cx) * zf * 0.88) / F, zf * 0.88, [1], 1.02, 1.42);
    }
    for (const [x, z, groups] of look.set) cluster(x * xs, z, groups);
    // farther: fewer, smaller, to the dark
    let side = 1;
    for (let z = 12.6; z < Z_FAR[0] - 1; z += look.farStep + 1.5 * R()) {
      const p = R();
      cluster(side * (p < 0.5 ? 0.85 + 0.5 * R() : 1.6 + 0.5 * R()) * xs, z, p < 0.2 ? null : VARIANTS[Math.floor(R() * 3)].groups);
      side = -side;
    }
    stands = [...out, ...clicked].sort((a, b) => b.z - a.z);
  }

  function layout(force = false) {
    if (useArch) {
      plan = o.arch!();
      size();
      const a = plan;
      if (!a) return;
      const z = a.wall + a.thick - NAVE.back;
      // the title: where it is pinned, and from which page offset
      if (o.title) {
        const cs = getComputedStyle(o.title);
        const top = parseFloat(cs.top) || 0;
        const tl = boxDoc.left + (parseFloat(cs.marginLeft) || 0);
        const h = o.title.offsetHeight;
        // (it rests at the track's top: its own top margin passes through the track's, which has no padding or border
        // to hold it, and stands above the track instead)
        const bs = getComputedStyle(box);
        const held = (parseFloat(bs.paddingTop) || 0) + (parseFloat(bs.borderTopWidth) || 0);
        titleBox = { top, h, pinFrom: boxDoc.top + held + (held > 0 ? parseFloat(cs.marginTop) || 0 : 0) - top };
        // (it is gone before any lamp of the nave, or the lit foot of its chain, comes up behind it)
        titleUntil = TITLE_UNTIL;
        const vh = window.innerHeight;
        for (const l of naveLamps) {
          const lx = a.cx + (l.x * a.focal) / (l.z + z);
          if (lx > tl - 40 && lx < tl + o.title.offsetWidth + 40) titleUntil = Math.max(titleUntil, l.h + 0.8 - ((l.z + z) * (vh / 2 - top - h - 30)) / a.focal);
        }
      }
      const sig = [a.half, a.wall, a.thick].join(',');
      if (force || sig !== signature) {
        signature = sig;
        // (candles a visitor lit keep their place in the nave if the wall comes nearer)
        for (const st of clicked) st.z += z - zOff;
        zOff = z;
        build();
      }
      request();
      return;
    }
    size();
    F = FOCAL * PH;
    yH = look.hor * PH;
    cx = colCx;
    edge = [Math.max(1, look.fade[0] * PH), Math.max(1, look.fade[1] * PH), Math.max(1, look.fade[2] * W)];
    const sig = [W, PH].join(',');
    if (force || sig !== signature) {
      signature = sig;
      build();
    }
    request();
  }

  // ---- the pointer
  const ptr = { x: -1, y: -1, px: -1, py: -1, has: false, vx: 0, vy: 0 };
  let texts: CandleRect[] = []; // picture px
  let pic = { left: 0, top: 0 }; // the picture's place in the window this frame
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    if (!ptr.has) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.has = true; }
    if (visible) request();
  };
  const onLeave = () => { ptr.has = false; };
  /** Is this point of the picture on the dark, inside the light's fall-off and clear of text by `pad`? */
  const onGround = (x: number, y: number, pad: number) => {
    if (x < edge[2] || x > W - edge[2] || y < edge[0] || y > PH - edge[1]) return false;
    for (const rc of texts) if (x > rc.left - pad && x < rc.right + pad && y > rc.top - pad && y < rc.bottom + pad) return false;
    return true;
  };
  /** Through the arch: the eye's height and the horizon's place in the window, for the page as it is now. */
  const eyeNow = (a: ArchPlan) => {
    const vh = window.innerHeight;
    const sy = window.scrollY;
    return fixedEye() ? { eye: STILL_EYE, yH: a.floor - STILL_EYE * a.ppm - sy } : { eye: eyeAbove(a.floor, sy, vh), yH: vh / 2 };
  };
  /** Through the arch: can the point (x, y, z) of the nave (metres) be seen from the eye, past the wall's two faces? */
  const through = (a: ArchPlan, eye: number, x: number, y: number, z: number) => {
    for (const d of [a.wall, a.wall + a.thick]) {
      const k = d / z;
      if (!inArch(a, a.cx + x * k * a.ppm, a.floor - (eye + (y - eye) * k) * a.ppm)) return false;
    }
    return true;
  };
  /**
   * Through the arch: light a candle where the pointer is (window px), or say why not. The pointer's ray, from the
   * eye at the height the page has it now, must pass the opening (its outline on the wall's face and on its back) and
   * meet open floor: not a column in front, not on a plinth or beside one, not on a stand; the candle stands there on
   * its own iron stem, and its flame must be in sight too.
   */
  function placeArch(clientX: number, clientY: number, commit: boolean): string {
    const a = plan;
    if (!a || !visible || kp < 0.9) return 'not lit yet';
    const { eye, yH: hor } = eyeNow(a);
    const dx = (clientX - a.cx) / a.focal;
    const dy = (hor - clientY) / a.focal;
    const back = a.wall + a.thick;
    if (!inArch(a, clientX, clientY + window.scrollY)) return 'on the wall';
    if (!inArch(a, a.cx + dx * back * a.ppm, a.floor - (eye + dy * back) * a.ppm)) return 'on the reveal';
    if (dy > -1e-4 || eye <= 0.05) return 'above the floor';
    const zr = eye / -dy;
    if (zr < back + 0.7 || zr > back + 17) return 'too near or too far';
    const wx = dx * zr;
    if (Math.abs(wx) > NAVE.x + 2.6) return 'too far aside';
    if (blocked(wx, 0.002, zr, eye)) return 'a column in front';
    for (const [X, z0] of rowsAt()) for (let i = 0; i < ROWS.n; i++) if (Math.max(Math.abs(wx - X), Math.abs(zr - z0 - i * BAY)) < COLUMN.plh + 0.2) return 'on or against a plinth';
    for (const o2 of stands) if (Math.abs(wx - o2.x) < o2.half + 0.2 && Math.abs(zr - o2.z) < 0.35) return 'on a stand';
    const st = makeStand(rng(Math.floor(clientX * 31 + (clientY + window.scrollY) * 17 + clicked.length * 101)), wx, zr, null, 1, null);
    st.col = columnBy(st.x, st.z);
    const c = st.candles[0];
    const tip = c.foot + 1.2 * c.H;
    if (blocked(wx, st.tray, zr, eye) || blocked(wx, tip, zr, eye) || blocked(wx + 0.1, 0.002, zr, eye) || blocked(wx - 0.1, 0.002, zr, eye)) return 'partly behind a column';
    if (!through(a, eye, wx, tip, zr) || !through(a, eye, wx, c.foot, zr)) return 'its flame behind the wall';
    if (!commit) return 'ok';
    st.born = clock();
    clicked.push(st);
    if (clicked.length > 120) clicked.shift();
    stands = [...stands.filter((x) => x.born < 0 || clicked.includes(x)), st].sort((a2, b) => b.z - a2.z);
    request();
    return 'lit';
  }
  /**
   * Light a candle where the pointer is (window px), or say why not. Where the pointer's ray meets the world: only
   * open floor takes a candle (Jack, October 5, 2026: candles clicked onto the pillars and plinths seemed to hang in the air):
   * not above the horizon, not where a column stands in front of the floor, not on a plinth or beside one, not on a
   * stand; the candle then stands at that depth on its own iron stem, and nothing nearer may cover it.
   */
  function place(clientX: number, clientY: number, commit: boolean): string {
    if (useArch) return placeArch(clientX, clientY, commit);
    if (!visible || kp < 0.9) return 'not lit yet';
    const r = canvas.getBoundingClientRect();
    const lx = clientX - r.left;
    const ly = clientY - r.top;
    if (lx < 0 || lx > W || ly < 0 || ly > PH) return 'off the picture';
    texts = readTexts(r);
    // (the foot may stand in the upper half of the fall-off at the picture's foot)
    if (!onGround(lx, Math.min(ly, PH - edge[1] - 1), 10) || ly > PH - 0.5 * edge[1]) return 'on text or in the fall-off';
    if (ly < yH + 8) return 'above the floor';
    const zr = (F * EYE) / (ly - yH);
    if (zr < 3 || zr > 19) return 'too near or too far';
    const wx = ((lx - cx) * zr) / F;
    if (blocked(wx, 0.002, zr)) return 'a column in front';
    for (const [X, z0] of rowsAt()) for (let i = 0; i < ROWS.n; i++) if (Math.max(Math.abs(wx - X), Math.abs(zr - z0 - i * BAY)) < COLUMN.plh + 0.2) return 'on or against a plinth';
    for (const o2 of stands) if (Math.abs(wx - o2.x) < o2.half + 0.2 && Math.abs(zr - o2.z) < 0.35) return 'on a stand';
    const st = makeStand(rng(Math.floor(clientX * 31 + (clientY + window.scrollY) * 17 + clicked.length * 101)), wx, zr, null, 1, null);
    st.col = columnBy(st.x, st.z);
    const c = st.candles[0];
    if (blocked(wx, st.tray, zr) || blocked(wx, c.foot + 1.2 * c.H, zr) || blocked(wx + 0.1, 0.002, zr) || blocked(wx - 0.1, 0.002, zr)) return 'partly behind a column';
    // its flame must stand on the dark too, clear of text and inside the picture's light
    const k = F / zr;
    const fx = cx + wx * k;
    const fy = yH + (EYE - c.foot) * k;
    if (!onGround(fx, fy - 1.3 * c.H * k, 12 + c.H * k)) return 'its flame on text or out of the light';
    if (!commit) return 'ok';
    st.born = clock();
    clicked.push(st);
    if (clicked.length > 120) clicked.shift();
    stands = [...stands.filter((x) => x.born < 0 || clicked.includes(x)), st].sort((a, b) => b.z - a.z);
    request();
    return 'lit';
  }
  const onClick = (e: MouseEvent) => {
    if (!CANDLE_CLICK || e.button !== 0 || e.defaultPrevented) return;
    const t = e.target as Element | null;
    if (t?.closest?.('a, button, summary, input, textarea, select, label, img, picture, video, svg, dialog, [data-no-candle]')) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return;
    // a click in the scene puts its title away (and lights a candle where one may stand)
    if (o.title && visible) {
      const top = useArch ? (plan ? plan.crown - window.scrollY : Infinity) : canvas.getBoundingClientRect().top;
      const bottom = useArch ? (plan ? plan.sill - window.scrollY : -Infinity) : canvas.getBoundingClientRect().bottom;
      if (e.clientY >= Math.max(0, top) && e.clientY <= Math.min(window.innerHeight, bottom) && !dismissed) {
        dismissed = true;
        said.say(0);
      }
    }
    lastPlace = place(e.clientX, e.clientY, true);
    request();
  };
  let lastPlace = '';
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('click', onClick);

  /** The text standing on the picture, in picture px. */
  function readTexts(r: DOMRect): CandleRect[] {
    return readBoxes(r, o.text?.() ?? []);
  }
  function readBoxes(r: DOMRect, boxes: CandleRect[]): CandleRect[] {
    return boxes.map((rc) => ({ left: rc.left - r.left, right: rc.right - r.left, top: rc.top - r.top, bottom: rc.bottom - r.top }));
  }

  // ---- the clock and the loop
  const t0 = performance.now();
  const stillClock = 3.7;
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  function request() {
    if (!raf) raf = requestAnimationFrame(useArch ? frameArch : frame);
  }
  /** 0 where a box is within `inner` of a rectangle, 1 beyond `outer` (px). */
  const clearOf = (rc: CandleRect, l: number, r: number, t: number, b: number, inner: number, outer: number) => smooth(inner, outer, Math.max(l - rc.right, rc.left - r, t - rc.bottom, rc.top - b));

  const glow = (x: number, y: number, rx: number, ry: number, i: number, kind: number) => {
    if (i <= 0.002 || y - ry > PH || y + ry < 0 || x + rx < 0 || x - rx > W) return;
    if ((gn + 1) * 8 > ginst.length) {
      const bigger = new Float32Array(ginst.length * 2);
      bigger.set(ginst);
      ginst = bigger;
    }
    const j = gn++ * 8;
    ginst[j] = x; ginst[j + 1] = y; ginst[j + 2] = rx; ginst[j + 3] = ry; ginst[j + 4] = i; ginst[j + 5] = kind; ginst[j + 6] = 0; ginst[j + 7] = 0;
  };

  /**
   * The stands as this frame's camera sees them: their stems (`stems`), trays, tapers and flames (`lights`), their
   * glows (`ginst`), and their light (`found`). `clear`: the picture in the page, where flames keep clear of text and
   * of the fall-off at its edges; through the arch nothing is faded, the shaders cut everything to the opening.
   */
  function layStands(cam: Cam, c0: { t: number; animate: boolean; isStill: boolean; dt: number; litK: number; draught: boolean; lx: number; ly: number; speed: number; clear: boolean }) {
    const { cx: vx, yH: hor, F: lens, eye } = cam;
    const { t, animate, isStill, dt, litK, draught, lx, ly, speed, clear } = c0;
    stems.n = 0;
    lights.n = 0;
    found = [];
    foundC = [];
    gn = 0;
    let nStands = 0;
    let flames = 0;
    let lit = 0;
    let tallest = 0;
    let yMin = Infinity; // the highest thing on the flames' canvas, css px down the picture
    const W2 = 6.2832 * 1.25;
    for (const st of stands) {
      const zr = st.z;
      if (zr < Z_NEAR + zOff || zr > Z_FAR[1] + zOff) continue;
      const k = lens / zr;
      const sx = vx + st.x * k;
      const Hpx = FLAME_H * FRAME_M * k;
      const halfPx = (st.half + 0.06) * k;
      if (sx + halfPx + 2 * Hpx < -30 || sx - halfPx - 2 * Hpx > W + 30) continue;
      let age = 0;
      let burn = 0;
      if (st.born >= 0) {
        age = Math.max(0, t - st.born);
        const c = st.candles[0];
        burn = Math.min(c.len - 0.07, age * 0.012 * c.H); // it shortens: a flame's height in about 80 s
      }
      const trayY = hor + (eye - st.tray) * k;
      const trayRy = st.single ? 0 : Math.max(0.6, (halfPx * Math.abs(eye - st.tray)) / zr);
      const floorY = hor + eye * k;
      const base = smooth(Z_NEAR + zOff, Z_NEAR + zOff + 0.12, zr) * (1 - smooth(Z_FAR[0] + zOff, Z_FAR[1] + zOff, zr));
      // the tray and stem keep clear of text as one box
      let visS = base;
      if (clear && trayY - trayRy < PH) for (const rc of texts) visS *= clearOf(rc, sx - halfPx, sx + halfPx, trayY - trayRy, Math.min(PH, floorY), 10, 46);
      // each flame: its kindling, and whether it stands clear of text and inside the picture's light
      const n = st.candles.length;
      let sum = 0;
      for (const c of st.candles) {
        const kind = st.born >= 0 ? (isStill ? 1 : clamp01(age / 1.1)) * litK : c.th < 0 ? litK : smooth(c.th, c.th + 0.07, kp);
        const len = Math.max(0.05, c.len - burn);
        const x = sx + c.dx * k;
        const y = hor + (eye - st.tray - len) * k;
        const H = c.H * k;
        let v = base;
        if (clear) {
          const b = Math.min(PH, y + len * k);
          for (const rc of texts) v *= clearOf(rc, x - 0.5 * H, x + 0.5 * H, y - 1.3 * H, b, 10, 46);
          // a flame is whole or not there: none stands in the fall-off at the picture's edges
          v *= smooth(edge[2] * 0.6, edge[2], x - 0.5 * H) * smooth(edge[2] * 0.6, edge[2], W - x - 0.5 * H) * smooth(PH - edge[1] * 0.5, PH - edge[1] * 0.8, y);
        }
        c.k = kind;
        c.v = v;
        sum += c.k * v;
      }
      const avg = sum / n;
      visS *= Math.min(1, avg * 4); // an unlit stand is not seen
      if (avg <= 0.0005 && visS <= 0.002) continue;
      const far = clamp01((zr - zOff - 3) / 24);
      const gainD = 1 - 0.36 * far;
      const many = st.single ? 0.42 : 0.5 + 0.5 * Math.min(1, n / 8);
      const flick = animate || pinT !== null ? 1 + 0.035 * Math.sin(t * 1.7 + st.seed * 40) + 0.025 * Math.sin(t * 2.9 + st.seed * 17) : 1;
      const light = avg * many * flick;
      nStands++;
      // the stem and the tray
      if (visS > 0.002 && trayY - trayRy < PH) {
        const stemW = Math.max(0.6, (st.single ? 0.026 : 0.042) * k);
        stems.put(sx, trayY, Hpx, light, 1, Math.min(1, avg * 3), 0, 1, floorY - trayY, stemW, st.seed, 3, visS, 0, 0, 0);
        if (!st.single) {
          lights.put(sx, trayY, halfPx, light, 1, Math.min(1, avg * 3), 0, 1, trayRy, 0, st.seed, 2, visS, 0, 0, 0);
          yMin = Math.min(yMin, trayY - trayRy);
        }
      }
      for (const c of st.candles) {
        const v = c.v;
        const len = Math.max(0.05, c.len - burn);
        const x = sx + c.dx * k;
        const y = hor + (eye - st.tray - len) * k;
        // it stands in the sand a little behind or in front of the tray's middle
        const across = st.single ? 0 : Math.sqrt(Math.max(0, 1 - ((c.dx * k) / halfPx) ** 2));
        const L = Math.max(4, len * k + c.back * across * trayRy);
        const H = c.H * k;
        if (animate) {
          if (draught) {
            const dx = x - lx;
            const dy = y - 0.5 * H - ly;
            const reach = 150 + 3 * H;
            const w = Math.exp((-(dx * dx + dy * dy) / (reach * reach)) * 2.2);
            if (w > 0.004) {
              c.vel += (ptr.vx * 0.022 + Math.sign(dx || 1) * speed * 0.006) * w * dt * 3.6;
              c.gut = Math.min(1, c.gut + w * speed * 0.0009 * dt * 60);
            }
          }
          const acc = -W2 * W2 * (c.lean - c.lean0) - 2 * 0.26 * W2 * c.vel;
          c.vel += acc * dt;
          c.lean += c.vel * dt;
          if (c.lean > 1.1) { c.lean = 1.1; c.vel *= -0.2; }
          if (c.lean < -1.1) { c.lean = -1.1; c.vel *= -0.2; }
          c.gut *= Math.exp(-dt / 0.9);
        } else {
          c.lean = c.lean0;
          c.vel = 0;
          c.gut = 0;
        }
        if (v <= 0.002) continue;
        const gut = Math.min(1, c.gut);
        const stretch = c.stretch * (1 - 0.18 * gut) * (1 + Math.min(0.25, Math.abs(c.lean - c.lean0) * 0.12));
        const gain = c.gain * gainD;
        lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 1, v, c.tilt, c.bend, gut);
        yMin = Math.min(yMin, y - 2.4 * H);
        if (c.k > 0.004) {
          lights.put(x, y, H, light, gain, c.k, c.lean, stretch, L, c.w * k, c.seed, 0, v, c.tilt, c.bend, gut);
          flames++;
          if (c.k > 0.5 && x > 0 && x < W) {
            lit++;
            if (H > tallest && y < PH) tallest = H;
          }
        }
      }
      // its light: on the stone (the shader's), in the air round it, and its reflection down the floor
      const I = light;
      if (I > 0.004) {
        found.push(st.x, st.hL - burn, st.z, I, st.col[0], st.col[1], sx, floorY, k);
        foundC.push(TAPER_LIGHT[0], TAPER_LIGHT[1], TAPER_LIGHT[2], 1);
        const midY = hor + (eye - st.hL) * k;
        const airR = Math.min(11 * Hpx, 0.22 * (clear ? PH : window.innerHeight));
        glow(sx, midY, halfPx + airR, airR, I * (st.single ? 0.45 : 0.8), 0);
        if (eye > 0.02) glow(sx, hor + (eye + st.tray + 0.25) * k, Math.max(2.5, halfPx * 0.9), 0.62 * k, I * (st.single ? 0.3 : 0.46), 2);
      }
    }
    return { nStands, flames, lit, tallest, yMin };
  }

  /** The nearest LIGHTS of this frame's lights go to the shader; any farther get a plain pool on the floor. */
  function packLights(cam: Cam) {
    const nf = found.length / 9;
    const from = Math.max(0, nf - LIGHTS);
    if (cam.eye > 0.02)
      for (let i = 0; i < from; i++) {
        const j = i * 9;
        const k = found[j + 8];
        glow(found[j + 6], found[j + 7], 1.2 * k, Math.max(2, (1.2 * k * cam.eye * k) / cam.F), found[j + 3] * 0.5, 1);
      }
    const nl = nf - from;
    for (let i = 0; i < nl; i++) {
      const j = (from + i) * 9;
      lightU[i * 4] = found[j]; lightU[i * 4 + 1] = found[j + 1]; lightU[i * 4 + 2] = found[j + 2]; lightU[i * 4 + 3] = found[j + 3];
      lightB[i * 4] = found[j + 4]; lightB[i * 4 + 1] = found[j + 5]; lightB[i * 4 + 2] = 0; lightB[i * 4 + 3] = 0;
    }
    return nl;
  }

  /**
   * Through the arch: this frame's lights for the nave's shader. Stands that stand together are one light (a cluster
   * of the photograph's stands; candles a visitor has lit side by side); then the lamps; last the trays on the sill,
   * which only the reveal takes. What the lit floor throws back is a few wide lights lying on it, one to each three
   * metres of the nave. If there are more lights than the shader takes, the farthest stands get a plain pool on the
   * floor, as in the plain picture.
   */
  function packNave(cam: Cam) {
    const nf = found.length / 9;
    const st: { x: number; h: number; z: number; I: number; cx: number; cz: number; i: number }[] = [];
    const lamps: number[] = [];
    const sill: number[] = [];
    const bins = new Map<number, [number, number, number]>();
    for (let i = 0; i < nf; i++) {
      const j = i * 9;
      const kind = foundC[i * 4 + 3];
      if (kind !== 1) { (kind === 2 ? sill : lamps).push(i); continue; }
      const x = found[j];
      const h = found[j + 1];
      const z = found[j + 2];
      const I = found[j + 3];
      const b = Math.floor(z / 3);
      const acc = bins.get(b) ?? [0, 0, 0];
      acc[0] += I; acc[1] += I * x; acc[2] += I * z;
      bins.set(b, acc);
      const m = st.find((q) => Math.abs(q.z - z) < 0.35 && Math.abs(q.x - x) < 0.85);
      if (m) {
        const s = m.I + I;
        m.x = (m.x * m.I + x * I) / s; m.h = (m.h * m.I + h * I) / s; m.z = (m.z * m.I + z * I) / s; m.I = s;
      } else st.push({ x, h, z, I, cx: found[j + 4], cz: found[j + 5], i });
    }
    sill.length = Math.min(sill.length, 8);
    lamps.length = Math.min(lamps.length, nLights - sill.length);
    // (far to near, as `found` is: if they do not all fit, it is the farthest that go)
    const from = Math.max(0, st.length - (nLights - lamps.length - sill.length));
    if (cam.eye > 0.02)
      for (let i = 0; i < from; i++) {
        const j = st[i].i * 9;
        const k = found[j + 8];
        glow(found[j + 6], found[j + 7], 1.2 * k, Math.max(2, (1.2 * k * cam.eye * k) / cam.F), st[i].I * 0.5, 1);
      }
    let n = 0;
    const put = (x: number, h: number, z: number, I: number, cx: number, cz: number, r: number, g: number, b: number) => {
      const o4 = n++ * 4;
      lightU[o4] = x; lightU[o4 + 1] = h; lightU[o4 + 2] = z; lightU[o4 + 3] = I;
      lightB[o4] = cx; lightB[o4 + 1] = cz; lightB[o4 + 2] = 0; lightB[o4 + 3] = 0;
      lightC[o4] = r; lightC[o4 + 1] = g; lightC[o4 + 2] = b; lightC[o4 + 3] = 0;
    };
    for (let i = from; i < st.length; i++) put(st[i].x, st[i].h, st[i].z, st[i].I, st[i].cx, st[i].cz, TAPER_LIGHT[0], TAPER_LIGHT[1], TAPER_LIGHT[2]);
    for (const i of lamps) put(found[i * 9], found[i * 9 + 1], found[i * 9 + 2], found[i * 9 + 3], 1e5, 1e5, foundC[i * 4], foundC[i * 4 + 1], foundC[i * 4 + 2]);
    const nave = n;
    for (const i of sill) put(found[i * 9], found[i * 9 + 1], found[i * 9 + 2], found[i * 9 + 3], 1e5, 1e5, foundC[i * 4], foundC[i * 4 + 1], foundC[i * 4 + 2]);
    let nb = 0;
    for (const a of [...bins.values()].sort((p, q) => q[0] - p[0]).slice(0, 8)) {
      bounceU[nb * 4] = a[1] / a[0]; bounceU[nb * 4 + 1] = a[2] / a[0]; bounceU[nb * 4 + 2] = a[0]; bounceU[nb * 4 + 3] = 0;
      nb++;
    }
    return { nave, all: n, bounce: nb };
  }

  /** The glows into their half-size target, then the ground's program bound with what both pictures share. */
  function drawGlowsAndBindBack(cam: Cam, t: number, nl: number) {
    gl!.disable(gl!.DEPTH_TEST);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, glowFbo);
    gl!.viewport(0, 0, gw, gh);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    if (gn) {
      gl!.useProgram(glowP.p);
      gl!.uniform2f(glowP.u.uRes, W, PH);
      gl!.uniform3f(glowP.u.uWarm, CANDLE.taperLit[0] * 0.5, CANDLE.taperLit[1] * 0.42, CANDLE.taperLit[2] * 0.4);
      gl!.uniform3f(glowP.u.uDeep, CANDLE.wall[0] * 2.2, CANDLE.wall[1] * 2.2, CANDLE.wall[2] * 2.2);
      gl!.bindVertexArray(glowVao.vao);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, glowVao.buf);
      gl!.bufferData(gl!.ARRAY_BUFFER, ginst.subarray(0, gn * 8), gl!.DYNAMIC_DRAW);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.ONE, gl!.ONE);
      gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, gn);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(backP.p);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, glowTex);
    gl!.uniform1i(backP.u.uGlow, 0);
    gl!.uniform2f(backP.u.uRes, W, PH);
    gl!.uniform1f(backP.u.uPx, px);
    gl!.uniform1f(backP.u.uTime, t);
    gl!.uniform4f(backP.u.uCam, cam.yH, cam.F, cam.eye, 0);
    gl!.uniform1f(backP.u.uCx, cam.cx);
    gl!.uniform1f(backP.u.uFade, 1);
    gl!.uniform1f(backP.u.uGain, look.gain);
    gl!.uniform4fv(backP.u.uLight, lightU);
    gl!.uniform4fv(backP.u.uLightB, lightB);
    if (!useArch) gl!.uniform1i(backP.u.uLights, nl);
    const rows = rowsAt();
    gl!.uniform4f(backP.u.uRows, rows[0][0], rows[1][0], rows[0][1], rows[1][1]);
    gl!.uniform1f(backP.u.uBay, BAY);
    gl!.uniform3fv(backP.u.cFloor, CANDLE.stone);
    gl!.uniform3fv(backP.u.cShaft, CANDLE.shaft);
  }

  // ---- through the arch
  function frameArch(now: number) {
    raf = 0;
    const a = plan;
    if (!a) return;
    const vh = window.innerHeight;
    // the page's place, read in the frame that is drawn: the camera's height is this and nothing else
    const sy = window.scrollY;
    const top = a.crown - sy; // the opening, in the window
    const bottom = a.sill - sy;
    // (it kindles while it is still most of a screen away, so a dash down the page never finds it dark)
    if (arrivedAt < 0 && visible && top < 1.8 * vh && bottom > -0.8 * vh) arrivedAt = now;
    onScreen = visible && !document.hidden && bottom > 0 && top < vh;
    // (drawn from a third of a window off, for a page that moves before the next frame)
    if (!(visible && !document.hidden && bottom > -0.35 * vh && top < 1.35 * vh)) {
      last = 0;
      lastSy = NaN;
      dismissed = false;
      said.say(0);
      return;
    }
    const isStill = still();
    const fixed = isStill || a.lite;
    if (o.title) {
      const foot = titleBox.top + titleBox.h;
      // (a phone: the title rides the page on the wall over the arch, and goes when the arch's ring comes up to it)
      const from = a.lite ? -Infinity : Math.max(titleBox.pinFrom, a.spring - titleBox.top + 8);
      // (the still frame: until the picture's lamps and flames come near under it)
      titleTo = a.lite ? a.crown - a.ring - 14 - foot : fixed ? a.floor - STILL_EYE * a.ppm - 370 - foot : a.floor - titleUntil * a.ppm - vh / 2;
      said.say(!dismissed && arrivedAt >= 0 && onScreen && sy >= from && sy <= titleTo ? 1 : 0);
    }
    const dtMs = last ? now - last : 16.7;
    last = now;
    if (o.feedGovernor && !isStill && pinT === null) gov.frame(dtMs, now);
    if (gov.tier !== lastTier) { lastTier = gov.tier; size(); }
    const animate = !isStill && pinT === null;
    const dt = Math.min(0.05, dtMs / 1000);
    // the kindling, on the clock, on arrival
    kp = arrivedAt < 0 ? 0 : isStill || pinT !== null ? 1 : clamp01((now - arrivedAt) / (KINDLE_S * 1000));
    if (animate || (arrivedAt >= 0 && kp < 1)) request();
    // tier 3, and a phone: thirty frames a second for what the clock moves; a frame for every move of the page
    if (animate && (gov.tier === 3 || lite()) && now - lastDraw < 30 && sy === lastSy) return;
    lastDraw = now;
    lastSy = sy;
    const t = isStill ? stillClock : clock();
    const started = performance.now();

    // ---- the camera: level, on the arch's axis, as high over the nave's floor as the page says
    const eye = fixed ? STILL_EYE : eyeAbove(a.floor, sy, vh);
    lastEye = eye;
    const canvasDoc = sy - MARGIN * vh; // the canvases' top: the window's, less the margin
    const cam: Cam = { cx: a.half + PAD, yH: (fixed ? a.floor - STILL_EYE * a.ppm : sy + vh / 2) - canvasDoc, F: a.focal, eye };
    canvas.style.transform = `translate3d(0,${(canvasDoc - boxDoc.top).toFixed(2)}px,0)`;
    pic = { left: a.cx - a.half - PAD, top: canvasDoc - sy };
    picDoc = canvasDoc;
    const back = a.wall + a.thick;
    const sillY = a.sill - canvasDoc; // the opening, in the picture
    const cut: Cut = { arch: [cam.cx, sillY, a.half, a.sill - a.spring], arch2: [a.c, cam.yH, back / a.wall, 0] };

    // the draught: the pointer's movement since the last frame, in the picture's px
    let mvx = 0;
    let mvy = 0;
    if (ptr.has && animate) {
      mvx = (ptr.x - ptr.px) / dt;
      mvy = (ptr.y - ptr.py) / dt;
      ptr.px = ptr.x;
      ptr.py = ptr.y;
    }
    ptr.vx += (mvx - ptr.vx) * 0.5;
    ptr.vy += (mvy - ptr.vy) * 0.5;
    const speed = Math.hypot(ptr.vx, ptr.vy);
    const lx = ptr.x - pic.left;
    const ly = ptr.y - pic.top;
    const draught = animate && ptr.has && speed > 20 && lx > -100 && lx < W + 100 && ly > -100 && ly < PH + 100;
    const litK = smooth(0, 0.35, kp); // a clicked candle goes out with the rest
    const s = layStands(cam, { t, animate, isStill, dt, litK, draught, lx, ly, speed, clear: false });

    // the stands' light for the wall's face (_candles-ground.ts): only the roll of the sill's ledge can see them
    emit = [];
    for (let i = 0; i < found.length; i += 9) {
      const d = found[i + 2] - back;
      const x = found[i] * a.ppm;
      if (d < 3.5 && Math.abs(x) < a.half - 30) emit.push({ x: a.cx + x, yDoc: a.sill, I: found[i + 3] / (1 + 0.8 * d * d), z: found[i + 2] });
    }
    // the lamps hanging in the nave, and the trays on the sill: their light too (the nearest to the shader, with the stands')
    const lamps: { l: NaveLamp; k: number; x: number; y: number; f: number }[] = [];
    for (const l of naveLamps) {
      const z = l.z + zOff;
      const k = cam.F / z;
      const f = animate || pinT !== null ? flicker(t, l.seed, l.x * 300).k : 1;
      const dim = litK;
      if (dim <= 0.002) continue;
      lamps.push({ l, k, x: cam.cx + l.x * k, y: cam.yH + (eye - l.h) * k, f: f * dim });
      found.push(l.x, l.h, z, NAVE_EXPO.lamp * f * dim, 1e5, 1e5, 0, 0, k);
      foundC.push(LAMP_LIGHT[l.glass][0], LAMP_LIGHT[l.glass][1], LAMP_LIGHT[l.glass][2], 0);
    }
    for (const e of o.sillLights?.() ?? []) {
      const f = animate || pinT !== null ? flicker(t, e.seed, e.x).k : 1;
      found.push((e.x - a.cx) / a.ppm, SILL_M + 0.22, a.wall + 0.07, (a.lite ? NAVE_EXPO.sillLite : NAVE_EXPO.sill) * e.I * f * litK, 1e5, 1e5, 0, 0, cam.F / a.wall);
      foundC.push(TAPER_LIGHT[0], TAPER_LIGHT[1], TAPER_LIGHT[2], 2);
    }
    const packed = packNave(cam);
    const nl = packed.all;

    // ---- draw: the ground (the reveal, the nave), opaque inside the opening
    timer.begin();
    drawGlowsAndBindBack(cam, t, nl);
    gl!.uniform2i(backP.u.uLights, packed.nave, packed.all);
    gl!.uniform4fv(backP.u.uLightC, lightC);
    gl!.uniform4fv(backP.u.uBounce, bounceU);
    gl!.uniform1i(backP.u.uBounces, packed.bounce);
    // (the tapers' light, off the floor's stone)
    gl!.uniform3f(backP.u.uBounceC, TAPER_LIGHT[0], 0.7 * TAPER_LIGHT[1], 0.45 * TAPER_LIGHT[2]);
    gl!.uniform4f(backP.u.uArch, cut.arch[0], cut.arch[1], cut.arch[2], cut.arch[3]);
    gl!.uniform4f(backP.u.uArch2, a.c, a.ppm, a.wall, back);
    gl!.uniform4f(backP.u.uArch3, SILL_M, a.floor, 0, 0);
    // (the stone: the wall's own, as _candles-ground.ts has it. A dim light's tint: the wall's is 0.85 0.55 0.36 for its
    // lamps' paler light; the tapers' light is deep already, and with that tint the dim stone went red, not brown)
    gl!.uniform3f(backP.u.uAlbedo, 0.3, 0.26, 0.215);
    gl!.uniform3f(backP.u.uDeep, 0.9, 0.74, 0.55);
    // (the ending's church is dimmer: every light's strength on its stone is ARCH_LOOKS.ending.dim of the opening's)
    gl!.uniform4f(backP.u.uExpo, NAVE_EXPO.lights * archLook.dim, NAVE_EXPO.dark * litK, NAVE_EXPO.sheen * archLook.dim, 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, detailTex);
    gl!.bindSampler(1, plainSampler);
    gl!.uniform1i(backP.u.uDetail, 1);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, detailTex);
    gl!.bindSampler(2, mipSampler);
    gl!.uniform1i(backP.u.uDetailM, 2);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.bindVertexArray(backVao);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);
    ground.drawCandles(stems.data, stems.n, W, PH, 0, px, t, [W, PH], edge, 0, cut);
    // the lamps: their still parts, then the flame and the lit glass
    if (lampP && lamps.length) {
      gl!.useProgram(lampP.p);
      gl!.uniform2f(lampP.u.uRes, W, PH);
      gl!.uniform1f(lampP.u.uPx, px);
      gl!.uniform4fv(lampP.u.uArch, cut.arch);
      gl!.uniform4fv(lampP.u.uArch2, cut.arch2);
      gl!.uniform1i(lampP.u.uTex, 0);
      gl!.enable(gl!.BLEND);
      gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      gl!.bindVertexArray(backVao);
      for (const { l, k, x, y, f } of lamps) {
        const u = LAMP_UNIT * k;
        gl!.uniform4f(lampP.u.uBox, x - l.fx * u, y - l.fy * u, l.w * u, l.ht * u);
        gl!.uniform1f(lampP.u.uSwing, animate ? 0.0052 * l.ht * u * Math.sin(t * (0.9 + 0.5 * l.seed) + l.seed * 40) : 0);
        gl!.uniform1f(lampP.u.uK, 0.85 * Math.min(1, f * 1.2));
        gl!.bindTexture(gl!.TEXTURE_2D, l.body);
        gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
        gl!.uniform1f(lampP.u.uK, Math.min(1, 0.6 + 0.4 * f));
        gl!.bindTexture(gl!.TEXTURE_2D, l.flame);
        gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
      }
      gl!.bindVertexArray(null);
      gl!.disable(gl!.BLEND);
    }
    timer.end();
    // ---- the flames' band: over the flames, wherever in the picture the camera has them
    const fTop = Math.round(Math.max(0, Math.min(Number.isFinite(s.yMin) ? s.yMin - 12 : PH - bandH, PH - bandH)));
    const fLeft = (W - FW) / 2;
    flameCanvas.style.transform = `translate3d(0,${(canvasDoc - boxDoc.top + fTop).toFixed(2)}px,0)`;
    fgl!.viewport(0, 0, flameCanvas.width, flameCanvas.height);
    fgl!.clearColor(0, 0, 0, 0);
    fgl!.clear(fgl!.COLOR_BUFFER_BIT);
    flame.drawCandles(lights.data, lights.n, FW, bandH, fTop, fpx, t, [W, PH], edge, fLeft, cut);

    draws++;
    drawn = { stands: s.nStands, flames: s.flames, lit: s.lit, lights: nl, tallest: Math.round(s.tallest), ms: performance.now() - started, eye, lamps: lamps.length, band: fTop };
  }

  function frame(now: number) {
    raf = 0;
    const isStill = still();
    const r = canvas.getBoundingClientRect();
    const vhW = window.innerHeight;
    // (the opening kindles while it is still most of a screen away, so a dash down the page never finds its picture
    // dark under the lit wall above it: October 7, 2026)
    if (!o.litFrom && arrivedAt < 0 && visible && r.top < 1.8 * vhW && r.bottom > -0.8 * vhW) arrivedAt = now;
    onScreen = visible && !document.hidden && r.bottom > 0 && r.top < vhW;
    if (!onScreen) {
      last = 0;
      dismissed = false;
      said.say(0);
      return;
    }
    if (o.title) {
      // pinned, its foot this far down the window; shown from the picture's top TITLE_FROM px down the window until the
      // horizon comes within 20 px under it
      const foot = (parseFloat(getComputedStyle(o.title).top) || 0) + o.title.offsetHeight;
      picDocTop = r.top + window.scrollY;
      titleTo = picDocTop + look.hor * PH - foot - 20;
      const k = !dismissed && arrivedAt >= 0 && r.top <= TITLE_FROM && r.top + look.hor * PH - 20 >= foot ? 1 : 0;
      said.say(k);
    }
    pic = { left: r.left, top: r.top };
    picDoc = r.top + window.scrollY;
    const dtMs = last ? now - last : 16.7;
    last = now;
    if (o.feedGovernor && !isStill && pinT === null) gov.frame(dtMs, now);
    if (gov.tier !== lastTier) { lastTier = gov.tier; size(); }
    const animate = !isStill && pinT === null;
    const dt = Math.min(0.05, dtMs / 1000);

    // the kindling, on the clock: the opening's on arrival, the ending's once the room's ground is black
    const instant = isStill || pinT !== null;
    if (o.litFrom) {
      const y = window.scrollY;
      const from = o.litFrom();
      if (y >= from - 2) want = 1;
      else if (y < from - 0.12 * vhW) want = 0;
      kp = instant ? want : want > kp ? Math.min(1, kp + dt / KINDLE_S) : Math.max(0, kp - dt / OUT_S);
    } else {
      // (arrival: a fifth of the window's height of the picture in view, from above or below, so the flames are lit
      // or kindling by the time their band comes into the window)
      if (arrivedAt < 0 && r.top < 0.8 * vhW && r.bottom > 0.2 * vhW) arrivedAt = now;
      kp = arrivedAt < 0 ? 0 : instant ? 1 : clamp01((now - arrivedAt) / (KINDLE_S * 1000));
    }
    const settling = o.litFrom ? kp !== want : arrivedAt >= 0 && kp < 1;
    if (animate || settling) request();
    // tier 3, and a phone: thirty frames a second
    if (animate && (gov.tier === 3 || lite()) && now - lastDraw < 30) return;
    lastDraw = now;
    const t = isStill ? stillClock : clock();
    const started = performance.now();
    if (!o.title) said.say(1);

    texts = readTexts(r);
    // the draught: the pointer's movement since the last frame, in the picture's px
    let mvx = 0;
    let mvy = 0;
    if (ptr.has && animate) {
      mvx = (ptr.x - ptr.px) / dt;
      mvy = (ptr.y - ptr.py) / dt;
      ptr.px = ptr.x;
      ptr.py = ptr.y;
    }
    ptr.vx += (mvx - ptr.vx) * 0.5;
    ptr.vy += (mvy - ptr.vy) * 0.5;
    const speed = Math.hypot(ptr.vx, ptr.vy);
    const lx = ptr.x - pic.left;
    const ly = ptr.y - pic.top;
    const draught = animate && ptr.has && speed > 20 && lx > -100 && lx < W + 100 && ly > -100 && ly < PH + 100;
    const litK = smooth(0, 0.35, kp); // a clicked candle goes out with the rest
    const cam: Cam = { cx, yH, F, eye: EYE };
    const s = layStands(cam, { t, animate, isStill, dt, litK, draught, lx, ly, speed, clear: true });
    // the stands' light for the ground below the picture (_candles-ground.ts)
    emit = [];
    for (let i = 0; i < found.length; i += 9) emit.push({ x: pic.left + found[i + 6], yDoc: picDoc + found[i + 7], I: found[i + 3], z: found[i + 2] });
    // the stone's lights: the nearest LIGHTS of them; any farther get a plain pool on the floor
    const nl = packLights(cam);

    // ---- draw: the ground
    drawGlowsAndBindBack(cam, t, nl);
    // no light behind the link or the rail's lines over a full-bleed picture: a box round each
    const shades = o.shade ? readBoxes(r, o.shade()) : texts;
    const flat = new Float32Array(32);
    const nt = Math.min(8, shades.length);
    for (let i = 0; i < nt; i++) flat.set([shades[i].left, shades[i].top, shades[i].right, shades[i].bottom], i * 4);
    for (let i = 8; i < shades.length; i++) {
      const j = 28;
      flat[j] = Math.min(flat[j], shades[i].left); flat[j + 1] = Math.min(flat[j + 1], shades[i].top);
      flat[j + 2] = Math.max(flat[j + 2], shades[i].right); flat[j + 3] = Math.max(flat[j + 3], shades[i].bottom);
    }
    gl!.uniform4fv(backP.u.uRect, flat);
    gl!.uniform1i(backP.u.uRects, nt);
    gl!.uniform2f(backP.u.uClear, 6, 0.12 * PH);
    gl!.uniform3f(backP.u.uEdge, edge[0], edge[1], edge[2]);
    gl!.uniform2f(backP.u.uDarkF, 0, 1);
    gl!.uniform4f(backP.u.uRing, 0, 0, 0, 0); // the dome's ring: off since October 5, 2026
    gl!.bindVertexArray(backVao);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);
    ground.drawCandles(stems.data, stems.n, W, PH, 0, px, t, [W, PH], edge);
    // ---- the flames' band
    fgl!.viewport(0, 0, flameCanvas.width, flameCanvas.height);
    fgl!.clearColor(0, 0, 0, 0);
    fgl!.clear(fgl!.COLOR_BUFFER_BIT);
    flame.drawCandles(lights.data, lights.n, W, bandH, bandTop, fpx, t, [W, PH], edge);

    drawn = { stands: s.nStands, flames: s.flames, lit: s.lit, lights: nl, tallest: Math.round(s.tallest), ms: performance.now() - started };
  }

  const onScroll = () => { if (visible) request(); };
  const onResize = () => layout();
  const onVis = () => { last = 0; request(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
  ro?.observe(box);
  const io =
    'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          const e = entries[entries.length - 1];
          visible = e.isIntersecting;
          // the ending, left upward unseen: dark when it comes back, so nothing of it shows before the ground is black
          if (!visible && o.litFrom && window.scrollY < o.litFrom() - 2) kp = want = 0;
          request();
        }, kind === 'opening' || useArch ? { rootMargin: '100% 0px 100% 0px' } : undefined)
      : null;
  // (through the arch the canvases go where the window is: it is the track that says whether the scene is near)
  if (io) io.observe(useArch ? box : canvas);
  else visible = true;
  layout(true);
  if (useArch) {
    // (the nave's program is a large one: have the driver build it now, while the page is still loading, and not in
    // the first frame of the first scroll)
    gl.viewport(0, 0, 2, 2);
    gl.useProgram(backP.p);
    gl.bindVertexArray(backVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  return {
    relayout: () => layout(),
    gpuReset: () => timer.reset(),
    emitters: () => (onScreen || useArch ? emit : []),
    geometry: () =>
      useArch && plan
        ? { top: plan.crown, height: plan.sill - plan.crown, fadeTop: 0, fadeFoot: 0 }
        : { top: picDoc || canvas.getBoundingClientRect().top + window.scrollY, height: PH, fadeTop: edge[0], fadeFoot: edge[1] },
    info: () => ({
      kind,
      arch: useArch && plan ? { crown: plan.crown, spring: Math.round(plan.spring), sill: plan.sill, floor: plan.floor, half: plan.half, cx: plan.cx, eye: lastEye, titleUntil, titleFrom: Math.max(titleBox.pinFrom, plan.spring - titleBox.top + 8) } : null,
      ground: [canvas.width, canvas.height],
      groundMegapixels: (canvas.width * canvas.height) / 1e6,
      groundPxPerCss: px,
      flames_: [flameCanvas.width, flameCanvas.height],
      flameMegapixels: (flameCanvas.width * flameCanvas.height) / 1e6,
      flamePxPerCss: fpx,
      picture: [W, PH],
      tier: gov.tier,
      still: still(),
      kindled: kp,
      placed: stands.length,
      clicked: clicked.length,
      lastClick: lastPlace,
      titleDismissed: dismissed,
      onScreen,
      running: !!raf,
      draws,
      gpu: timer.stats(),
      ...drawn,
    }),
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      rmQuery.removeEventListener('change', onVis);
      ro?.disconnect();
      io?.disconnect();
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      fgl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      flameCanvas.remove();
    },
  };
}
