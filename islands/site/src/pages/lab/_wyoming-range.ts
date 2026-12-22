// The Wyoming room's range: the Teton skyline from the ranch gate, lit by the hour.
//
// What it draws. The western horizon from the gate, Mount Moran to the Grand Teton, from the relief record that
// pipeline/wyoming_range.py computes from the USGS 3DEP elevation model (per bearing and elevation angle: the
// distance, height, surface normal and openness of the first ground the eye meets, and the snow: OpenStreetMap's
// mapped glaciers plus modelled late snow). Each face is lit by the sun's real direction at the instant shown
// (_wyoming-range-sun.ts) and hazed by its distance in the blues of Jack's photographs. The sky follows the sun's
// height; first light comes down the range by the minute the sun clears the eastern horizon as each height sees it;
// the cloud is as much as the hourly modelled record says (ERA5 through Open-Meteo, the room's _weather.json: high and
// middle cloud cover, drifting with the modelled wind; how far up the cloud travels with that wind, and where its
// fields lie, is drawing, not record). Near wooded ground carries a line of trees (the elevation model is bare earth).
// Heights are drawn EXAGGERATE times their true angle; the sun's disc is kept round and sits at its true altitude on
// that scale, so it meets the drawn ridge within half a minute of the computed second.
//
// Two modes, one scene:
//   passage  full-bleed, playing a named replay on its own clock (never on scroll): firstlight, afternoon, sundown,
//            stretch. Each loops with a cross-fade. The pointer over the range names the peak under it.
//   ground   held at one instant behind a page; draws only while something changes (a change of instant, of part, or
//            from a replay to an instant and back is a cross-fade of about a second: nothing pops).
// One canvas can do both: lapse() and setInstant() work in either mode (_wyoming-ground.ts drives one fixed canvas
// behind a whole room from what is on screen).
//
// The land below the range is the stretch (the room's hand, after Jack's own IMG_3307: one row of a photograph
// pulled along the frame in columns). pipeline/wyoming_range.py stretch writes _wyoming-stretch.json: for each part
// of the room one row of real pixels from that part's photographs (which photograph and which pixel row is in the
// file), and the tree line cut from the photographs' cottonwoods. The row is pulled down the page from the feet of
// the trees. The same hand goes up: the stretch replay pulls the row of IMG_3307 that Jack pulled himself up over the
// sky and lets it go, and a click (or a tap) pulls a bundle of columns up where it is. Nothing else pulls: a pointer
// that only rests on the ground does nothing, and a pull, once made, rises, holds and lets go on its own clock,
// wherever the pointer goes afterwards.
//
//   const range = createRange(canvas, { mode: 'passage' });
//   range.lapse('sundown');                       // or null to stop
//   range.setInstant('2025-08-11T15:45');         // local time (Mountain Daylight), a Date, or ms
//   range.setLand('stretch', 'flat');             // the land: a part's row ('soft' is the plain floor it replaces);
//                                                 // a change of part crosses in about a second
//   range.setCalm(0, { x: 0, y: 0, w: 340, h: 1200, feather: 150 });   // where text sits on the ground (CSS px)
//   range.setCalm(2, { x, y, w, h, haze: 1, ink: 'sky', hold: 0 });    // text lying on the scene itself: the range and
//                                                 // the trees under it go into haze only as far as its ink needs;
//                                                 // the open sky is never touched; on the land, calmed columns
//   range.runTo('2025-08-10T21:20', 4.5);         // the clock runs forward to an instant (no cross-fade) and holds
//   range.pull(600, 240);                         // pull a bundle of columns up at x (to y, if y is in the sky)
//   range.setStretch(1);                          // hold the sky stretched (0 lets it go)
//   range.layout();                               // where the horizon and the land's top sit, CSS px
//   range.destroy();
//
// Inks, set as custom properties on the canvas's parent (or opts.inkTarget): --range-ink (small text over the sky
// just above the range), --range-ink-sky (the upper sky), --range-ink-land (text on the land inside a calm
// rectangle), --range-ink-title (the replay's title: one ink for the whole replay, LAPSES[name].title).
// --range-ink-sky is decided from the sky as it is drawn where a rail stands (its upper left), never the other way
// round: nothing is painted into the open sky for an ink. It is the dark ink while the sky is light and the pale one
// once it is dark, and changes once, at the minute the two read equally well; either is taken toward pure black or
// white for the few minutes round that change in which the room's own navy or cream would fall under 4.5:1. Whether
// it is the dark or the light one is also written as data-range-sky ("dark" | "light") on the same element.
//
// Reduced motion, widths under 960 px, the governor's last tier and ?still get one still frame of each replay (the
// sundown at the minute the sun meets the ridge, the stretch at its fullest); a click there draws a finished pull
// that fades. Nothing is drawn while the canvas is off screen or the page hidden. The canvas is transparent until
// its first frame is drawn.
//
// The fine path (opts.fine; October 7, 2026): the range as a room's fixed host, standing full width in the window
// beside Jack's own photographs of it. The first path draws one frame at about half the screen's resolution (a
// 2,000 by 1,200 canvas shown on 4,000 by 2,400 pixels) from a record of 0.58 texel a device pixel, and reads soft
// at 1:1. The fine path draws at the screen's own pixels from a finer record (pipeline/wyoming_range.py fine) and a
// tree line in the photographs' own colour (pipeline/wyoming_range.py trees), and pays for it by drawing less often:
// the range, the floor's far edge and the trees are baked once per instant into a band (two instants half a second
// of the page's clock apart are kept and blended as the scene's clock runs, so the light moves without a step), and
// a frame is the sky, the high cloud (two lookups of forms baked once), the middle deck (marched at a quarter of
// the resolution, its edges given back the screen's pixels) and that band. No grain is added: only a dither of one
// level. What is the record and what is drawing is in _wyoming-range-glsl.ts and in DRAWN. It is for a held ground
// behind a page: the stretch and the pulls are the first path's and are not drawn in it, and of the calm rectangles
// only their haze is (words on the range: `haze`, `wear`, `feather`, `hazeFeather`, `spread`, `ragged`; a dark ink
// only): the range's faces and the trees under the words go into the air as far as that ink needs, in the frame's
// own pass, so a rectangle may move or come and go without a bake. A change of instant is baked a slice a frame
// behind the scene as it stands and then crosses in (`want`), so no frame carries a whole bake. The
// layout (layout(), PEAKS, groundTopAt) is the first path's, to the pixel. opts.floor: the plain floor from the
// valley floor's far edge (0.16 degree under the horizon) down, on which the trees stand: by default the sage
// flat's far colour (display rgb 128, 132, 104, in full daylight; lit by the hour's land light and in a little
// air), or another colour, or false for none: the canvas is then transparent there, between the trunks too, and
// something must be drawn behind it.
//
// Debug: ?fine=1 (or 0) turns the fine path on (or off) whatever the page asked; ?floor=0 leaves its floor out;
// ?finetime waits for the graphics card after the fine path's one-off bakes (stats().fine.initMs);
// ?t=2025-08-10T19:45 holds every range at that local time; ?lapse=sundown:0.6 holds that replay at that
// fraction (?stretch=0.55 is ?lapse=stretch:0.55); ?pull=600,0.5 a pull at x = 600 px, half a second in;
// ?land=flat that part's row (or soft); ?still the still frames; ?tier=0..4 the governor's tier.
import record from './_wyoming-range.json';
import reliefA from './_wyoming-range-a.png?url';
import reliefB from './_wyoming-range-b.png?url';
import stretchData from './_wyoming-stretch.json';
import treesUrl from './_wyoming-stretch-trees.png?url';
import fineRecord from './_wyoming-range-fine.json';
import fineA from './_wyoming-range-fine-a.webp?url';
import fineB from './_wyoming-range-fine-b.webp?url';
import fineTreesUrl from './_wyoming-range-trees.webp?url';
import weather from '../photography/wyoming/_weather.json';
import { governor } from '../../components/room/governor';
import { BAKE_FS, FINE_DECK_FS, FINE_FORMS_FS, FINE_FS, FINE_GROUND_FS, FS, VS } from './_wyoming-range-glsl';
import { skyVector, sunAt } from './_wyoming-range-sun';

export type LapseName = 'firstlight' | 'afternoon' | 'sundown' | 'stretch';
export type RGB = [number, number, number];
/** A row of land colours: u runs 0..1 across the canvas; returns display RGB, 0..255. */
export type LandFn = (u: number) => RGB;
/** The parts of the room that have a row of their own photographs' colours (_wyoming-stretch.json). */
export type LandPart = 'opener' | 'river' | 'ridge' | 'flat' | 'evening';
export const LAND_PARTS: readonly LandPart[] = ['opener', 'river', 'ridge', 'flat', 'evening'];

/** A rectangle of the canvas (CSS px) where text sits on the ground: the columns there are calmed for its ink. */
export interface CalmRect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** how far outside the rectangle the calm eases away, CSS px (default 140) */
  feather?: number;
  /** the ink the text uses: 'auto' follows the ground (dark ink on a light ground: the sky's ink over the sky, the
   *  land's over the land), 'sky' is the sky's ink everywhere under the rectangle (--range-ink-sky), 'land' the
   *  land's (--range-ink-land: text that scrolls over the scene takes the one or the other by where it is; a change
   *  between them eases), or hold one (default 'auto') */
  ink?: 'auto' | 'sky' | 'land' | 'light' | 'dark';
  /** haze, 0..1 (default 0): the range's faces and the trees under the rectangle go into the air in front of them,
   *  only as far as its ink needs (ground that already reads is not touched; the open sky never is), and the land's
   *  columns calm further. */
  haze?: number;
  /** the hold on the land, 0..1 (default 1): every column inside is made light enough, or dark enough, for the
   *  ink. 0: calmed columns and nothing more (the words take the land's own ink: landInkAt). */
  hold?: number;
  /** how far the haze feathers beyond the rectangle, CSS px, where that is less than `feather` (a rail: its calm
   *  eases away far out, as the stretch's curtain parts round it, but the range is lifted only under its words) */
  hazeFeather?: number;
  /** the ink the page's words really wear over this rectangle, when the page decides it itself (a black over the
   *  range, the land's ink from landInkAt): whether it is a dark ink, and its relative luminance (0..1). The haze
   *  under the words is then only what that ink needs. */
  wear?: { dark: boolean; lum: number };
  /** how many times further the feather runs sideways than up and down (default 1) */
  spread?: number;
  /** how broken the feather's edge is, 0..1 (default 0; a field fixed in the scene) */
  ragged?: number;
}
/** calm rectangles a range can hold at once */
export const CALM_SLOTS = 12;

export interface PullOptions {
  /** selectors (comma separated) of things that answer the pointer themselves, added to PULL_IGNORE */
  ignore?: string;
}
/** What a click never pulls through: photographs, links, controls, the viewer. */
export const PULL_IGNORE =
  'a, button, summary, input, select, textarea, label, img, picture, video, dialog, [role="slider"], [data-room-photo], figure[data-photo], [data-viewer], [data-no-pull]';

export interface RangeOptions {
  mode?: 'passage' | 'ground';
  /** where the horizon sits, as a fraction of the canvas height from the top (default 0.72 passage, 0.6 ground) */
  horizon?: number;
  /** centre bearing, degrees (default 271: Moran right, the Grand left) */
  yaw?: number;
  /** width of the view, degrees (default 40 at 16:10, narrower on narrow screens) */
  hfov?: number;
  /** heights are drawn this many times their true angle (default EXAGGERATE; 1 is the true shape) */
  exaggerate?: number;
  /** the peak finder (default: on in passage mode) */
  finder?: boolean;
  /** the land: 'soft' (the plain floor, the default) or a part's stretched row */
  land?: 'soft' | LandPart;
  /** a click or a tap pulls columns up (default: on); `ignore` adds selectors that answer the pointer themselves */
  pull?: boolean | PullOptions;
  /** where the inks are set as custom properties (default: the canvas's parent) */
  inkTarget?: HTMLElement;
  /** called with the scene's instant (ms, UTC) and the sun there whenever a frame is drawn */
  onInstant?: (ms: number, sun: { az: number; alt: number }) => void;
  /** report frame intervals to the room's governor (a lab page with no room loop sets this) */
  reportFrames?: boolean;
  /** ground mode: the held instant runs on at this many times real time (the cloud drifts on, the light keeps its
   *  hour), from each instant set; 0 or absent holds it still (the sage flat, October 6, sets it) */
  drift?: number;
  /** the air and the light, adjusted after the hour's look is worked out: a multiplier on the haze's density, a share
   *  of the way its colour goes to a grey-blue, a multiplier on the sky's light in the shadows (the ambient), on the
   *  sun's; the sage flat (October 6, second round) uses it to give the range its relief */
  air?: { density?: number; grey?: number; ambient?: number; sun?: number };
  /** at most this many frames a second while the scene runs by itself (the drift); default 60 */
  fps?: number;
  /** the range as a room's fixed host: drawn at the screen's own pixels from the fine record, the range and the tree
   *  line baked once per instant and only the sky and the cloud drawn each frame (see the header). Off by default:
   *  the first path, unchanged. The stretch and the pulls are not drawn in it; of a calm rectangle only its haze
   *  under a dark ink is. */
  fine?: boolean;
  /** fine only: the range's own floor below the trees' feet. true (the default): a plain soft floor in the sage
   *  flat's far colour (display rgb 128, 132, 104), lit by the hour and in a little air; a colour (display RGB,
   *  0..255): that instead; false: none, and the canvas is transparent there (only the trees stand on it). */
  floor?: boolean | RGB;
}

export interface RangeLayout {
  /** CSS px from the canvas's top */
  horizonY: number;
  landTopY: number;
  pxPerDegX: number;
  pxPerDegY: number;
  yaw: number;
  hfov: number;
}

export interface Range {
  setInstant(when: Date | number | string): void;
  lapse(name: LapseName | null): void;
  /** 'soft', or 'stretch' with a part (its row crosses in over about a second), or a row of your own */
  setLand(land: 'soft' | 'stretch' | LandFn, part?: LandPart): void;
  /** a calm rectangle in a slot (0 to CALM_SLOTS - 1: say 0 the rail, 1 a title), or null to clear it; it eases in
   *  and out. A rectangle given again while it is up only moves (no easing: text that scrolls). */
  setCalm(slot: number, rect: CalmRect | null): void;
  /** run the clock forward to an instant on the same day over at most `seconds` (no cross-fade: the sun goes down,
   *  the dusk falls), then hold it. An instant that is not ahead on the same day is a setInstant. */
  runTo(when: Date | number | string, seconds?: number): void;
  /** call `fn` at the start of every frame while it returns true (a page moving its calm rectangles with the
   *  scroll); `wake()` starts the frames again. null stops it. */
  setTracker(fn: ((now: number) => boolean) | null): void;
  wake(): void;
  /** the ink for words lying on the land between two x of the canvas (CSS px), from the row's broad colour there in
   *  this light: dark on a light stretch, light on a dark one; `css` is the colour to wear (the room's navy or cream,
   *  or nearer pure black or white where those would fall under 4.5:1 on that ground). `shaded`: the words lie at
   *  the land's top, where the trees' shade is on it (the ink allows for ground about half as light). */
  landInkAt(x0: number, x1: number, shaded?: boolean): { dark: boolean; css: string; lum: number };
  /** the highest ground (the skyline, or the tree line where that stands higher) between two x of the canvas: CSS px from its top */
  groundTopAt(x0: number, x1: number): number;
  /** the sky's ink as it stands: is it the dark one, its colour, its relative luminance */
  skyInk(): { dark: boolean; css: string; lum: number };
  /** is the scene a still one (reduced motion, a narrow window, the governor's last tier as of the last change of scene) */
  still(): boolean;
  /** pull a bundle of columns up at x (CSS px on the canvas); to y if y is above the tree line */
  pull(x: number, y?: number): void;
  /** hold the sky stretched, 0..1 (eases over about a second and a half) */
  setStretch(k: number): void;
  setFinder(on: boolean): void;
  layout(): RangeLayout;
  /** the peak drawn nearest a point of the canvas (CSS px), if the point is on the range */
  peakAt(x: number, y: number): Peak | null;
  /** would a click at this point of the window pull? (the hit test the pointer uses) */
  hit(clientX: number, clientY: number, target?: Element | null): boolean;
  /** for checks: frames drawn so far, seconds into the replay's pass, the instant shown (ms, UTC), pulls alive, pulls
   *  made, the replay, the land's row, the land's ink and the luminance it was decided from */
  stats(): { draws: number; clock: number; instant: number; pulls: number; pulled: number; lapse: LapseName | null; land: string; inkLand: string; landL: number; running: boolean; calm: number; rects: (CalmRect | null)[]; inkSky: string; skyL: [number, number]; sunAlt: number; gpuMs?: number; fine?: { bakes: number; frameMs: number; bakeFrameMs: number; band: [number, number]; keys: [number, number]; mix: number; canvas: [number, number]; initMs: number } };
  destroy(): void;
  readonly ready: Promise<void>;
}

export interface Peak {
  name: string;
  height_ft: number;
  distance_mi: number;
  bearing_deg: number;
  angle_deg: number;
}

// ---- the record ---------------------------------------------------------------------------------------------------

const PANO = record.panorama;
const VIEWPOINT = record.viewpoint;
const UTC_OFFSET_H = record.sundown.utc_offset_hours; // Mountain Daylight Time
const LINE = Float32Array.from(record.skyline.alt, (v) => v / 1000);
export const PEAKS: Peak[] = record.peaks
  .filter((p) => p.on_skyline)
  .map((p) => ({ name: p.name, height_ft: p.height_ft, distance_mi: p.distance_mi, bearing_deg: p.bearing_deg, angle_deg: p.angle_deg }));
/** Heights are drawn this many times their true angle. */
export const EXAGGERATE = 1.35;
const MAX_PIXELS = 2.5e6;
const LAND_TOP_DEG = -0.16;
const LAND_FADE_DEG = 0.46;

/**
 * What the range draws rather than measures, in one place for the colophon: heights exaggerated, snow partly
 * modelled, cloud drawn with only its amount from a record. (The wording on the page is the colophon's.)
 */
export const DRAWN = {
  heights: { exaggerate: EXAGGERATE, what: 'elevation angles are drawn this many times their true size; bearings are true' },
  snow: { mapped: record.snow.mapped, modelled: record.snow.modelled },
  cloud: {
    amount: 'modelled: hourly high and middle cloud cover, ERA5 through Open-Meteo (the room\'s _weather.json)',
    drawn: 'the cloud\'s shapes, where its fields lie, and how far it travels with the modelled wind',
  },
  trees: 'the tree line is cut from the photographs\' own cottonwoods and spruce; it is not where trees stand from the gate',
  land: 'the land below the range is rows of the photographs\' pixels pulled along the frame (_wyoming-stretch.json), not ground',
  /** the fine path (opts.fine): what is the record and what is drawing */
  fine: {
    record:
      'where every face stands and how far, its slope and aspect, where a near ridge ends against a far face, hollows and spurs down to about 70 m (USGS 3DEP, 10 m posts: 2.3 screen pixels apart at the Grand Teton); the mapped glaciers (OpenStreetMap); the sun\'s direction at the instant; the amount of high and middle cloud and the wind (ERA5)',
    drawn:
      'everything finer than a post: the ribs and gullies down each face (they follow the record\'s fall line; their forms are noise), the rock\'s banding and grain, scree in the gullies, outcrops and islands of low trees, the forest\'s crowns and its ragged upper edge, the ragged edge of the snow where the record says snow can lie; the air between the range\'s front and its far peaks counted twice; the cloud\'s forms; the valley floor (a plain colour)',
    trees: 'the tree line is cut from the photographs\' own cottonwoods and spruce, in their own colour, lit by the hour; it is not where trees stand from the gate',
  },
} as const;

/** A local time at the ranch ('2025-08-10T19:45' or with seconds) as ms UTC. */
export function localMs(s: string): number {
  const m = s.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - UTC_OFFSET_H, +m[5], +(m[6] ?? 0));
}
/** 'h:mm am' at the ranch. */
export function localClock(ms: number): string {
  const d = new Date(ms + UTC_OFFSET_H * 3600000);
  const h = d.getUTCHours();
  return `${((h + 11) % 12) + 1}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** The replays. `seconds` is one pass; `still` is the frame for reduced motion and phones; `focus` the bearing a
 *  narrow screen centres on. `title`: where a title over the replay sits and its one ink for the whole replay
 *  (--range-ink-title): on the land (inside a calm rectangle, which holds the ground dark enough or light enough for
 *  that ink at every minute) or in the upper sky. `stillClock`: seconds into the pass, for a replay whose still is
 *  not at an instant of its own (the stretch at its fullest). */
export interface Lapse {
  from: number;
  to: number;
  seconds: number;
  still: number;
  focus: number;
  title: { on: 'land' | 'sky'; ink: 'light' | 'dark' };
  stillClock?: number;
}
/** the stretch replay, seconds: the landscape stands, the columns sweep across, hold, let go, the landscape again.
 *  The hold is short (under four seconds, and the last columns are still arriving for the first two of them): while
 *  the sky is columns nothing else in the scene can be seen to move. */
const STRETCH = { stand: 1.4, sweep: 7.4, hold: 3.4, release: 5.0, seconds: 18.2 };
export const LAPSES: Record<LapseName, Lapse> = {
  // (from 6:07 am: the sky over the range is by then light enough for one dark ink through the whole replay, so a
  // title in the sky never changes ink while it is read; the quarter hour before is the same mauve, only darker.
  // The pace is as it was: 100 minutes in 44 seconds.)
  firstlight: { from: localMs('2025-08-09T06:07'), to: localMs('2025-08-09T07:30'), seconds: 36.5, still: localMs('2025-08-09T06:22'), focus: 257, title: { on: 'land', ink: 'light' } },
  // the day turning: the front-lit morning face to the back-lit haze of the afternoon
  afternoon: { from: localMs('2025-08-11T09:50'), to: localMs('2025-08-11T15:45'), seconds: 40, still: localMs('2025-08-11T15:45'), focus: 257, title: { on: 'sky', ink: 'dark' } },
  sundown: { from: localMs('2025-08-10T19:15'), to: localMs('2025-08-10T21:08'), seconds: 46, still: localMs(record.sundown.touches.local), focus: 284, title: { on: 'land', ink: 'light' } },
  // the flat's own quarter hour (its photographs run 4:32 to 4:47 pm), so the cloud keeps drifting under the columns
  stretch: {
    from: localMs('2025-08-11T16:32'),
    to: localMs('2025-08-11T16:47'),
    seconds: STRETCH.seconds,
    still: localMs('2025-08-11T16:40'),
    stillClock: STRETCH.stand + STRETCH.sweep + STRETCH.hold * 0.5,
    focus: 271,
    title: { on: 'land', ink: 'dark' },
  },
};
const LOOP_FADE_S = 1.8;
/** a change of instant, of replay, or between the two crosses over this long */
const SWITCH_MS = 1000;
const LAND_MS = 1000;
/** the inks */
export const INK_DARK = '#101a2c';
export const INK_LIGHT = '#f3efe6';
/** the sky's inks (the upper sky: a rail, a title) */
const INK_SKY_DARK = '#0f1828';
const INK_SKY_LIGHT = '#f1ece0';
/** the contrast asked of an ink on the ground it lies on: 4.5:1, and a little over for the display's coding */
const CONTRAST = 4.6;
/** the contrast an ink's own colour is chosen for (more: a rail's small words are drawn at 0.86 to 0.92 of their ink) */
const INK_CONTRAST = 5.2;
/** relative luminance (WCAG) of a #rrggbb colour */
function hexLum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(((n >> 16) & 255) / 255) + 0.7152 * f(((n >> 8) & 255) / 255) + 0.0722 * f((n & 255) / 255);
}
/** an ink and the four steps from it to pure black or white, with their luminances (a few steps, so a page's text
 *  changes colour a few times in a replay and not every frame) */
function ladder(base: string, to: 0 | 255): { css: string; lum: number }[] {
  const n = parseInt(base.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const css = '#' + ch.map((c) => Math.round(c + (to - c) * t).toString(16).padStart(2, '0')).join('');
    return { css, lum: hexLum(css) };
  });
}
const SKY_DARKS = ladder(INK_SKY_DARK, 0);
const SKY_LIGHTS = ladder(INK_SKY_LIGHT, 255);
const LAND_DARKS = ladder(INK_DARK, 0);
const LAND_LIGHTS = ladder(INK_LIGHT, 255);
/** the least luminance a dark ink reads on at CONTRAST:1, or the most a light one does */
const needOf = (inkLum: number, dark: boolean): number => (dark ? CONTRAST * (inkLum + 0.05) - 0.05 : (inkLum + 0.05) / CONTRAST - 0.05);
/**
 * The ink for words on a ground whose luminance runs from lo to hi: the dark one if the darkest of the ground carries
 * a black as well as the lightest carries a white, else the light one; and of that ink the room's own colour, or the
 * first step toward black (or white) that reads at CONTRAST:1 on the worst of the ground.
 */
function inkFor(lo: number, hi: number, darks: { css: string; lum: number }[], lights: { css: string; lum: number }[]): { dark: boolean; css: string; lum: number } {
  const dark = (lo + 0.05) * (hi + 0.05) >= 1.05 * 0.05;
  if (dark) {
    const most = (lo + 0.05) / INK_CONTRAST - 0.05;
    const k = darks.find((d) => d.lum <= most) ?? darks[darks.length - 1];
    return { dark, css: k.css, lum: k.lum };
  }
  const least = INK_CONTRAST * (hi + 0.05) - 0.05;
  const k = lights.find((d) => d.lum >= least) ?? lights[lights.length - 1];
  return { dark, css: k.css, lum: k.lum };
}

/** The stretch replay's columns, seconds into its pass: [the sweep's front, the letting go, held, seconds]. */
function stretchUp(clock: number): [number, number, number, number] {
  const s = STRETCH;
  // the front crosses the canvas in the sweep's seconds and goes on at the same pace through the hold, so the late
  // columns (shader: up to 0.45 of a canvas behind it) are still arriving while the sky is held
  const front = clock < s.stand ? -1 : Math.min(2, ((clock - s.stand) / s.sweep) * 1.2);
  const release = clamp01((clock - s.stand - s.sweep - s.hold) / s.release);
  return [front, release, 0, clock];
}
const NO_UP: [number, number, number, number] = [-1, 0, 0, 0];

// ---- the stretched land's rows -----------------------------------------------------------------------------------

const ROW_N = stretchData.width;
/** rows of the texture: the parts, then the row Jack pulled himself (the pulled columns), then a row of the page's own */
const ROW_NAMES = [...LAND_PARTS, 'sky', 'custom'] as const;
const ROW_SKY = ROW_NAMES.indexOf('sky');
const ROW_CUSTOM = ROW_NAMES.indexOf('custom');
const BROAD_N = 512;
let rowBytes: { sharp: Uint8Array; broad: Uint8Array; mean: Float32Array } | null = null;
/** The rows as texture bytes (RGBA), their broad versions (each row blurred along itself), and the broad rows in linear light. */
function landRows() {
  if (rowBytes) return rowBytes;
  const R = ROW_NAMES.length;
  const sharp = new Uint8Array(ROW_N * R * 4);
  const rows = stretchData.rows as Record<string, { rgb?: string; same_as?: string }>;
  ROW_NAMES.forEach((name, r) => {
    // (a part with no pixels of its own is another part's row: the evening is the flat's, lit by its own hour)
    const b64 = rows[name]?.rgb ?? rows[rows[name]?.same_as ?? '']?.rgb;
    if (!b64) {
      for (let i = 0; i < ROW_N; i++) sharp.set([120, 110, 80, 255], (r * ROW_N + i) * 4);
      return;
    }
    const bin = atob(b64);
    for (let i = 0; i < ROW_N; i++) {
      const o = (r * ROW_N + i) * 4;
      sharp[o] = bin.charCodeAt(i * 3);
      sharp[o + 1] = bin.charCodeAt(i * 3 + 1);
      sharp[o + 2] = bin.charCodeAt(i * 3 + 2);
      sharp[o + 3] = 255;
    }
  });
  const broad = new Uint8Array(BROAD_N * R * 4);
  const mean = new Float32Array(BROAD_N * R * 3);
  rowBytes = { sharp, broad, mean };
  for (let r = 0; r < R; r++) blurRow(r);
  return rowBytes;
}
/** One row's broad version: a wide blur along the row, in linear light (so a dark trunk does not grey its bar). */
function blurRow(r: number): void {
  const { sharp, broad, mean } = rowBytes!;
  const lin = new Float32Array(ROW_N * 3);
  for (let i = 0; i < ROW_N; i++) for (let c = 0; c < 3; c++) lin[i * 3 + c] = Math.pow(sharp[(r * ROW_N + i) * 4 + c] / 255, 2.2);
  const sigma = ROW_N / 34;
  const rad = Math.ceil(sigma * 2.5);
  const w = new Float32Array(rad * 2 + 1);
  for (let k = -rad; k <= rad; k++) w[k + rad] = Math.exp((-k * k) / (2 * sigma * sigma));
  for (let j = 0; j < BROAD_N; j++) {
    const at = Math.round(((j + 0.5) / BROAD_N) * ROW_N);
    const acc = [0, 0, 0];
    let ws = 0;
    for (let k = -rad; k <= rad; k++) {
      const i = Math.min(ROW_N - 1, Math.max(0, at + k));
      const wk = w[k + rad];
      acc[0] += lin[i * 3] * wk;
      acc[1] += lin[i * 3 + 1] * wk;
      acc[2] += lin[i * 3 + 2] * wk;
      ws += wk;
    }
    const o = (r * BROAD_N + j) * 4;
    for (let c = 0; c < 3; c++) {
      mean[(r * BROAD_N + j) * 3 + c] = acc[c] / ws;
      broad[o + c] = Math.round(Math.pow(acc[c] / ws, 1 / 2.2) * 255);
    }
    broad[o + 3] = 255;
  }
}
/** A row that is laid along the page in two parts (its record's `anchor`): its first `texels` over the first `px`
 *  CSS px of the canvas, whatever the canvas's width, a pixel of the photograph to a pixel of the page; the rest over
 *  the rest. (The ridge: its pale crest under the rail and the words of the column at every window width.) */
const ROW_ANCHOR: ({ share: number; px: number } | null)[] = ROW_NAMES.map((name) => {
  const a = (stretchData.rows as Record<string, { anchor?: { texels: number; px: number } }>)[name]?.anchor;
  return a ? { share: a.texels / ROW_N, px: a.px } : null;
});
/** how a row lies along a canvas of this width: up to this share of the width (0) it shows this share of the row (1) */
function rowMap(r: number, cssW: number): [number, number] {
  const a = ROW_ANCHOR[r];
  return a ? [Math.min(0.9, Math.max(0.2, a.px / Math.max(1, cssW))), a.share] : [0.5, 0.5];
}
const alongRow = (u: number, m: [number, number]): number => (u < m[0] ? u * (m[1] / m[0]) : m[1] + (u - m[0]) * ((1 - m[1]) / (1 - m[0])));
/** The mean linear colour of a row's broad version between two shares of the canvas's width (`m`: how the row lies along it). */
function rowMean(r: number, u0: number, u1: number, m: [number, number] = [0.5, 0.5]): RGB {
  const { mean } = landRows();
  u0 = alongRow(u0, m);
  u1 = alongRow(u1, m);
  const a = Math.max(0, Math.floor(u0 * BROAD_N));
  const b = Math.min(BROAD_N, Math.max(a + 1, Math.ceil(u1 * BROAD_N)));
  const acc: RGB = [0, 0, 0];
  for (let j = a; j < b; j++) for (let c = 0; c < 3; c++) acc[c] += mean[(r * BROAD_N + j) * 3 + c];
  return [acc[0] / (b - a), acc[1] / (b - a), acc[2] / (b - a)];
}

function skylineAt(bearing: number): number {
  const c = Math.min(LINE.length - 1.001, Math.max(0, (bearing - PANO.bearing_from) / PANO.step_deg - 0.5));
  const i = Math.floor(c);
  return LINE[i] + (LINE[i + 1] - LINE[i]) * (c - i);
}

// ---- the weather record -----------------------------------------------------------------------------------------

interface Hour {
  ms: number;
  high: number;
  mid: number;
  low: number;
  kph: number;
  dir: number;
  tempC: number;
  // how far the cloud has travelled down the wind by this hour, km (the wind summed from the record's first hour)
  hs: number;
  ms2: number;
}
const HIGH_WIND = 5.5; // cloud-level wind as a multiple of the modelled 10 m wind: a drawing choice, not a record
const MID_WIND = 3.6;
const HOURS: Hour[] = (() => {
  const out: Hour[] = [];
  let hs = 0;
  let ms2 = 0;
  for (const h of weather.hours) {
    const ms = Date.parse(h.t);
    out.push({ ms, high: h.cloudHigh / 100, mid: h.cloudMid / 100, low: h.cloudLow / 100, kph: h.windKph, dir: h.windDir, tempC: h.tempC, hs, ms2 });
    hs += h.windKph * HIGH_WIND;
    ms2 += h.windKph * MID_WIND;
  }
  return out;
})();

function weatherAt(ms: number) {
  const n = HOURS.length;
  const f = Math.min(n - 1.001, Math.max(0, (ms - HOURS[0].ms) / 3600000));
  const i = Math.floor(f);
  const k = f - i;
  const a = HOURS[i];
  const b = HOURS[i + 1];
  const mix = (x: number, y: number) => x + (y - x) * k;
  const ta = ((a.dir + 180) * Math.PI) / 180;
  const tb = ((b.dir + 180) * Math.PI) / 180;
  const dx = mix(Math.sin(ta), Math.sin(tb));
  const dy = mix(Math.cos(ta), Math.cos(tb));
  const dl = Math.hypot(dx, dy) || 1;
  return {
    high: mix(a.high, b.high),
    mid: mix(a.mid, b.mid),
    low: mix(a.low, b.low),
    tempC: mix(a.tempC, b.tempC),
    windTo: [dx / dl, dy / dl] as [number, number],
    // eased within the hour by that hour's own wind, so the cloud never stops between hours
    drift: [a.hs + (b.hs - a.hs) * k, a.ms2 + (b.ms2 - a.ms2) * k] as [number, number],
  };
}

// ---- the look: every colour and strength of the scene at an instant ----------------------------------------------

const lin = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)) as RGB;
};
const mix3 = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scale3 = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

type Key<T> = [number, T];
/** A value keyed on the sun's altitude (keys in descending altitude), eased between keys. */
function keyed<T extends number | RGB>(keys: Key<T>[], alt: number): T {
  if (alt >= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (alt >= keys[i][0]) {
      const k = (alt - keys[i][0]) / (keys[i - 1][0] - keys[i][0]);
      const a = keys[i][1];
      const b = keys[i - 1][1];
      return (typeof a === 'number' ? a + ((b as number) - a) * k : mix3(a as RGB, b as RGB, k)) as T;
    }
  }
  return keys[keys.length - 1][1];
}
const K = (rows: [number, string][]): Key<RGB>[] => rows.map(([a, h]) => [a, lin(h)]);

// Sky, toward the sun (afternoon and evening from the gate) and away from it (morning). Top is the colour well up
// the sky, horizon the colour at the horizon; the shader blends them by air mass. Sampled from the photographs where
// they have that hour (IMG_3251 and IMG_3236 afternoon, IMG_3241 morning, IMG_2375 midday), by eye otherwise.
const SOLAR_TOP = K([[60, '#5f97d6'], [40, '#5e95d4'], [20, '#5f92cf'], [10, '#6591c9'], [5, '#6a8dc0'], [2, '#6a84b2'], [0, '#6078a4'], [-2, '#4f6690'], [-4, '#3b507e'], [-6, '#293b66'], [-9, '#19284b'], [-12, '#0e1934'], [-18, '#070c1c']]);
const SOLAR_HOR = K([[60, '#d9e5f1'], [40, '#dde6ef'], [20, '#ebece8'], [10, '#eee9dc'], [5, '#f0e2c4'], [2, '#f1d3a6'], [0, '#e6c3a4'], [-2, '#c9a9a2'], [-4, '#a38c9e'], [-6, '#777099'], [-9, '#474c7a'], [-12, '#232f55'], [-18, '#0e1730']]);
const ANTI_TOP = K([[60, '#5990d0'], [40, '#558ccb'], [20, '#5589c6'], [10, '#5b8ac1'], [5, '#628cbd'], [2, '#698cb6'], [0, '#6884ac'], [-2, '#587098'], [-4, '#43577f'], [-6, '#31446a'], [-9, '#1d2c4e'], [-12, '#111c38'], [-18, '#070c1c']]);
const ANTI_HOR = K([[60, '#d3deea'], [40, '#cdd9e6'], [20, '#c8d5e3'], [10, '#c8d1de'], [5, '#ced1db'], [2, '#d5cfd6'], [0, '#cfc2cb'], [-2, '#9aa0b8'], [-4, '#6f7c9c'], [-6, '#4d5b7e'], [-9, '#2f3d60'], [-12, '#1c2848'], [-18, '#0d152c']]);
// Direct sunlight on the range, and the light of the sky.
// (low suns are brighter than their true light: the eye, and a camera, open up for them)
const SUN_LIGHT: Key<RGB>[] = [[60, [1.0, 0.97, 0.92]], [20, [1.0, 0.94, 0.86]], [10, [1.08, 0.90, 0.72]], [5, [1.25, 0.88, 0.62]], [2, [1.55, 0.86, 0.56]], [0.5, [1.85, 0.78, 0.50]], [-0.3, [1.7, 0.58, 0.40]], [-0.9, [0.9, 0.24, 0.18]], [-1.5, [0, 0, 0]]];
const AMBIENT: Key<RGB>[] = [[60, [0.23, 0.30, 0.43]], [20, [0.22, 0.29, 0.42]], [5, [0.20, 0.25, 0.38]], [0, [0.16, 0.19, 0.31]], [-3, [0.10, 0.12, 0.21]], [-6, [0.055, 0.068, 0.125]], [-9, [0.028, 0.036, 0.072]], [-12, [0.014, 0.019, 0.040]], [-18, [0.006, 0.008, 0.018]]];
// The air between: its colour toward the sun (Jack's afternoon blues) and away from it (his morning blues).
const HAZE_SOLAR = K([[60, '#6fa5e4'], [30, '#6da2e2'], [14, '#6391d0'], [8, '#5278b4'], [4, '#43659d'], [1, '#3a588d'], [-1, '#344e7f'], [-3, '#2c436f'], [-6, '#24365b'], [-9, '#1b2645'], [-12, '#111b35'], [-18, '#080e20']]);
const HAZE_ANTI = K([[60, '#558fd8'], [30, '#528cd6'], [12, '#5289cf'], [6, '#5888c8'], [2, '#6387ba'], [0, '#6380ad'], [-2, '#5a6f96'], [-4, '#46597f'], [-6, '#33456a'], [-9, '#1f2d4e'], [-12, '#121d39'], [-18, '#080e20']]);
const GLOW = K([[60, '#fff6e6'], [20, '#fff1d6'], [10, '#ffe2b0'], [5, '#ffcf8a'], [2, '#ffb568'], [0, '#ff9a5c'], [-2, '#f47e62'], [-4, '#d2677a'], [-7, '#8a5a8a'], [-12, '#30305a']]);
const GLOW_WIDE: Key<number>[] = [[60, 0.10], [20, 0.16], [10, 0.26], [5, 0.36], [2, 0.42], [0, 0.40], [-2, 0.30], [-4, 0.20], [-7, 0.08], [-12, 0]];
const GLOW_NEAR: Key<number>[] = [[60, 0.35], [10, 0.5], [4, 0.6], [0, 0.5], [-1.5, 0.25], [-3, 0]];
const ARCH = K([[10, '#f9e3b0'], [6, '#fad892'], [2, '#fbbd72'], [0, '#f79c62'], [-2, '#ee8468'], [-4, '#d26c7c'], [-6, '#9c5c88'], [-9, '#5a4a80'], [-14, '#232a52']]);
const ARCH_K: Key<number>[] = [[14, 0], [8, 0.34], [4, 0.56], [0, 0.72], [-3, 0.82], [-6, 0.66], [-10, 0.32], [-14, 0.08], [-18, 0]];
const BELT_K: Key<number>[] = [[2.5, 0], [0.5, 0.42], [-1.5, 0.78], [-4, 0.55], [-6.5, 0.16], [-8, 0]];
const BELT = K([[1, '#e3b9b4'], [-1.5, '#dba3a8'], [-4, '#b98aa0'], [-7, '#6f6288']]);
const SHADOW = K([[1, '#93a0bb'], [-1.5, '#6f7fa2'], [-4, '#4f5f86'], [-7, '#34446c']]);
// Cloud: its lit colour by the sun's height as the cloud sees it, and its shaded underside.
const CLOUD_LIT = K([[40, '#fbfcfd'], [10, '#fdf6ea'], [5, '#ffe6c4'], [2, '#ffcb96'], [0, '#ff9f73'], [-2, '#f0806f'], [-3.5, '#c46a80'], [-5, '#7a5f8c'], [-7, '#3e4672'], [-10, '#1c2748'], [-18, '#0b1124']]);
const CLOUD_DARK = K([[40, '#93a3ba'], [10, '#8997b0'], [4, '#74809c'], [0, '#5d6787'], [-3, '#454f72'], [-6, '#2c375a'], [-10, '#172142'], [-18, '#090f20']]);
// The land's light: in the sun (warm and strong through the last hour of it: the eye, and a camera, open up for a
// low sun) and out of it (the sky's own light: cool, and as bright as the sky above it is, so the land goes to dusk
// and to dark with the sky and not before it). From 15 degrees up both are as they were at the galleries' hours.
const LAND_LIGHT: Key<RGB>[] = [[40, [1.0, 1.0, 1.0]], [15, [1.0, 0.97, 0.92]], [10, [1.06, 0.93, 0.76]], [7, [1.07, 0.89, 0.67]], [4, [1.0, 0.78, 0.54]], [2, [0.86, 0.64, 0.45]], [0.5, [0.58, 0.46, 0.40]], [-1.5, [0.30, 0.31, 0.40]], [-4, [0.15, 0.185, 0.30]], [-7, [0.068, 0.09, 0.17]], [-12, [0.02, 0.03, 0.062]], [-18, [0.008, 0.011, 0.024]]];
const LAND_SHADE: Key<RGB>[] = [[40, [0.36, 0.40, 0.50]], [15, [0.36, 0.40, 0.50]], [7, [0.41, 0.44, 0.53]], [3, [0.43, 0.45, 0.54]], [0.5, [0.38, 0.40, 0.50]], [-1.5, [0.29, 0.32, 0.43]], [-4, [0.15, 0.185, 0.30]], [-7, [0.068, 0.09, 0.17]], [-12, [0.02, 0.03, 0.062]], [-18, [0.008, 0.011, 0.024]]];

const EAST_HORIZON = record.first_light.table.map((r) => r.horizon_deg);

interface Look {
  ms: number;
  sunAz: number;
  sunAlt: number;
  sunRadius: number;
  sunDir: RGB;
  discK: number;
  sunCol: RGB;
  ambCol: RGB;
  east: number;
  skyTop: RGB;
  skyHor: RGB;
  turb: number;
  glowCol: RGB;
  glow: [number, number, number, number];
  archCol: RGB;
  arch: RGB;
  beltCol: RGB;
  shadowCol: RGB;
  belt: [number, number, number, number];
  hazeCol: RGB;
  haze: [number, number, number, number];
  rays: number;
  cloud: [number, number, number, number];
  wind: [number, number];
  windDir: [number, number];
  cloudLit: RGB;
  cloudDark: RGB;
  cloudRim: RGB;
  landLight: RGB;
  /** the light on the tree line (against a low sun the trees are near silhouettes; the land is not) */
  treeLight: RGB;
  /** the stretched land: its contrast, and how far the trees' shade lies on it (px of a 1,200 px canvas) */
  landFx: [number, number];
  /** ink for small text over the sky just above the range */
  ink: string;
  /** ink for words in the upper sky (a rail, a title): its colour, whether it is the dark one, its luminance */
  inkSky: string;
  skyDark: boolean;
  inkSkyL: number;
  /** the sky's luminance where a rail's lines stand, as drawn (the upper and the lower of them): what the ink is decided from */
  skyL: [number, number];
}

const airmassAt = (e: number): number => {
  const x = Math.max(e, 0);
  return 1 / (Math.sin((x * Math.PI) / 180) + 0.15 * Math.pow(x + 3.885, -1.253));
};

/** `eye`: the view (its yaw and width), and the elevation angle (true degrees) of the canvas's top edge */
function lookAt(ms: number, eye: { yaw: number; hfov: number; top: number }, air?: RangeOptions['air']): Look {
  const yaw = eye.yaw;
  const w = weatherAt(ms);
  const sun = sunAt(ms, VIEWPOINT.lat, VIEWPOINT.lon, 78.6, w.tempC);
  const alt = sun.app;
  const front = sstep(0, 1, 0.5 + 0.5 * Math.cos(((sun.az - yaw) * Math.PI) / 180));
  const east = sun.az < 180 ? 1 : 0;
  const over = clamp01(0.2 * w.high + 0.65 * w.mid + 0.8 * w.low);
  const day = sstep(-6, 6, alt);

  // is the sun's disc clear of what stands in front of it from the gate: the range in the west, the hills in the east
  let clear: number;
  if (sun.az > PANO.bearing_from && sun.az < PANO.bearing_to) clear = clamp01((alt - skylineAt(sun.az)) / (2 * sun.radius) + 0.5);
  else if (east) clear = clamp01((alt - EAST_HORIZON[0]) / (2 * sun.radius) + 0.5);
  else clear = clamp01(alt / (2 * sun.radius) + 0.5);

  let skyTop = mix3(keyed(ANTI_TOP, alt), keyed(SOLAR_TOP, alt), front);
  let skyHor = mix3(keyed(ANTI_HOR, alt), keyed(SOLAR_HOR, alt), front);
  // an overcast sky is whiter and flatter
  const grey = (c: RGB, k: number): RGB => mix3(c, scale3([0.93, 0.96, 1.0], lum(c) * 1.12 + 0.03 * day), k);
  skyTop = grey(skyTop, 0.34 * over);
  skyHor = grey(skyHor, 0.2 * over * (0.4 + 0.6 * day));
  const turb = 0.07 + 0.03 * front + 0.02 * over;

  const direct = Math.max(0.3, 1 - 0.14 * w.high - 0.34 * w.mid - 0.5 * w.low);
  const sunCol = scale3(keyed(SUN_LIGHT, alt), direct * 1.02 * (air?.sun ?? 1));
  const ambCol = scale3(keyed(AMBIENT, alt), (1 + 0.35 * over) * (air?.ambient ?? 1));

  let hazeCol = grey(mix3(keyed(HAZE_ANTI, alt), keyed(HAZE_SOLAR, alt), front), 0.3 * over);
  let density = (0.058 + 0.010 * front * day + 0.01 * over) * (1 + 0.2 * (1 - day));
  if (air) {
    density *= air.density ?? 1;
    if (air.grey) hazeCol = mix3(hazeCol, scale3([0.86, 0.9, 0.97], lum(hazeCol) * 1.05 + 0.04), air.grey * day);
  }

  const glowCol = keyed(GLOW, alt);
  const lowSun = 1 - sstep(8, 30, alt);
  const glow: [number, number, number, number] = [keyed(GLOW_NEAR, alt), 1.1 + 1.3 * lowSun, keyed(GLOW_WIDE, alt) * (0.55 + 0.45 * front), 9 + 8 * lowSun];
  const archK = keyed(ARCH_K, alt) * front * (1 - 0.35 * over);
  const beltK = keyed(BELT_K, alt) * (1 - front) * (1 - 0.5 * over);

  // shafts: while the sun is near the ridge or behind it and still up
  const inPano = sun.az > PANO.bearing_from + 1 && sun.az < PANO.bearing_to - 1;
  const over_ridge = inPano ? alt - skylineAt(sun.az) : 99;
  const rays = inPano ? (1 - sstep(0.5, 5.5, over_ridge)) * sstep(-2.6, 0.4, alt) * 0.92 : 0;

  // cloud light: the sun as the cloud sees it, a few degrees higher than the ground does
  const cAlt = alt + 2.6;
  const cloudLit = scale3(keyed(CLOUD_LIT, cAlt), 0.96);
  const cloudDark = keyed(CLOUD_DARK, alt);
  const rimK = sstep(-6, 1, alt) * (1 - sstep(12, 40, alt) * 0.6);
  const cloudRim = scale3(glowCol, 0.55 * rimK);
  const veil = 0.07 * w.high * w.high;

  // the land: in the sun or in the range's shadow. The sun leaves it over some minutes as it goes behind the range
  // (the range's shadow crosses the flat; the land is not one point), not in the moment the disc is covered.
  const lit = keyed(LAND_LIGHT, alt);
  const shade = keyed(LAND_SHADE, alt);
  const clearLand = sun.az > PANO.bearing_from && sun.az < PANO.bearing_to ? sstep(-0.9, 0.9, alt - skylineAt(sun.az)) : clear;
  const landLight = mix3(shade, lit, clearLand * direct);
  // the trees stand against a low sun and are near silhouettes under it (the land at their feet is lit along its length)
  const against = 1 - 0.5 * front * lowSun * day;
  const treeLight = scale3(landLight, against);
  // the stretched land: more contrast and a longer shade under the trees as the sun gets low, flatter at midday
  const landFx: [number, number] = [0.9 + 0.24 * lowSun * day, 9 + 62 * lowSun * day * (0.35 + 0.65 * front)];

  // ink over the sky above the range: dark while that sky is bright
  const behind = lum(skyHor) + (front > 0.5 ? glow[2] * 0.5 : 0);
  const ink = behind > 0.16 ? '#101a2c' : '#efe9dc';
  // The sky's ink, from the sky as the shader draws it (its skyBase, here in step) at the two heights a rail's
  // small lines stand at, at the canvas's left: the gradient, the twilight arch, the earth's shadow and its belt,
  // the sun's wide glow, and the cloud as a veil of its amount. Nothing is painted into the sky for the ink; the ink
  // follows the sky.
  const archCol = keyed(ARCH, alt);
  const beltCol = keyed(BELT, alt);
  const shadowCol = keyed(SHADOW, alt);
  const beltTop = Math.max(0.2, -alt * 0.9 + 0.4);
  const sunV = skyVector(sun.az, alt);
  const skyLum = (bearing: number, e: number): number => {
    const k = 1 - Math.exp(-turb * airmassAt(e));
    let c = mix3(skyTop, skyHor, k);
    const daz = Math.abs(((((bearing - sun.az + 540) % 360) + 360) % 360) - 180);
    c = mix3(c, archCol, archK * Math.exp(-daz / 32) * Math.exp(-Math.max(e, 0) / 4.6));
    const anti = Math.exp(-(180 - daz) / 75);
    c = mix3(c, shadowCol, beltK * 0.9 * anti * (1 - sstep(beltTop - 1.6, beltTop + 1.2, e)));
    const be = (e - beltTop - 2.8 * 0.7) / 2.8;
    c = mix3(c, beltCol, beltK * anti * Math.exp(-be * be));
    const v = skyVector(bearing, e);
    const g = (Math.acos(Math.min(1, Math.max(-1, v[0] * sunV[0] + v[1] * sunV[1] + v[2] * sunV[2]))) * 180) / Math.PI;
    let L = lum(c) + lum(glowCol) * glow[2] * Math.exp(-g / glow[3]) * (0.45 + 0.55 * k);
    // cloud, as much as there is of it, toward its lit colour (thin high cloud) and its mean (the middle deck)
    L += (lum(cloudLit) - L) * 0.22 * w.high + (0.5 * (lum(cloudLit) + lum(cloudDark)) - L) * 0.3 * w.mid;
    // (the shader's soft shoulder; and as painted it measures a twentieth under this: the display's coding)
    return 0.95 * (L > 0.82 ? 0.82 + 0.18 * (1 - Math.exp(-(L - 0.82) / 0.18)) : L);
  };
  const railBearing = yaw - eye.hfov * 0.42;
  const la = skyLum(railBearing, eye.top * 0.93);
  const lb = skyLum(railBearing, eye.top * 0.45);
  const skyL: [number, number] = [Math.min(la, lb), Math.max(la, lb)];
  const sky = inkFor(skyL[0], skyL[1], SKY_DARKS, SKY_LIGHTS);

  const discK = keyed<number>([[60, 1], [8, 1], [3, 0.92], [0, 0.72], [-0.6, 0]], alt);
  return {
    ms,
    sunAz: sun.az,
    sunAlt: alt,
    sunRadius: sun.radius,
    sunDir: skyVector(sun.az, alt),
    discK,
    sunCol,
    ambCol,
    east,
    skyTop,
    skyHor,
    turb,
    glowCol,
    glow,
    archCol,
    arch: [archK, 32, 4.6],
    beltCol,
    shadowCol,
    belt: [beltK, beltTop, 2.8, beltK * 0.9],
    hazeCol,
    haze: [density, 1900, 0.2 * day, 1.0],
    rays,
    cloud: [w.high, w.mid, veil, 1 - sstep(0.5, 5, alt)],
    wind: w.drift,
    windDir: w.windTo,
    cloudLit,
    cloudDark,
    cloudRim,
    landLight,
    treeLight,
    landFx,
    ink,
    inkSky: sky.css,
    skyDark: sky.dark,
    inkSkyL: sky.lum,
    skyL,
  };
}

// ---- the relief textures and the tree line, decoded once for every range on the page ------------------------------

let reliefPromise: Promise<[ImageBitmap, ImageBitmap, ImageBitmap]> | null = null;
function loadRelief(): Promise<[ImageBitmap, ImageBitmap, ImageBitmap]> {
  if (!reliefPromise) {
    const get = async (url: string, premultiply = false) => {
      const blob = await (await fetch(url)).blob();
      return createImageBitmap(blob, { premultiplyAlpha: premultiply ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
    };
    reliefPromise = Promise.all([get(reliefA), get(reliefB), get(treesUrl, true)]);
  }
  return reliefPromise;
}

// ---- the fine record (the fine path): decoded only by a range that asks for it ---------------------------------------
const FPANO = fineRecord.panorama;
let fineLine: Float32Array | null = null;
const fineSkyline = (): Float32Array => (fineLine ??= Float32Array.from(fineRecord.skyline.alt, (v) => v / 1000));
/** the fine canvas is the screen's own pixels up to this many (a 2,000 by 1,200 window at 2x is 9.6 million) */
const FINE_MAX_PIXELS = 10.4e6;
/** the range is baked at two instants this far apart on the page's clock, and a frame blends between them */
const KEY_MS = 500;
/** the instant after those is baked ahead of its time in this many upright slices, one a frame, so no frame carries a whole bake */
const KEY_SLICES = 5;
/** a new instant set on a held ground (setInstant) is baked in this many upright slices, one a frame, while the scene
 *  before it stays on screen as it is; when the last is in, the two cross as before */
const SWITCH_SLICES = 6;
/** the fine cloud's forms: a square tile this many texels a side */
const FORMS_N = 2048;
/** the fine path's middle deck is marched at one pixel to this many of the canvas's */
const DECK_DIV = 4;
let finePromise: Promise<[ImageBitmap, ImageBitmap, ImageBitmap]> | null = null;
function loadFine(): Promise<[ImageBitmap, ImageBitmap, ImageBitmap]> {
  if (!finePromise) {
    const get = async (url: string, premultiply = false) => {
      const blob = await (await fetch(url)).blob();
      return createImageBitmap(blob, { premultiplyAlpha: premultiply ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
    };
    finePromise = Promise.all([get(fineA), get(fineB), get(fineTreesUrl, true)]);
  }
  return finePromise;
}

const UNIFORMS = [
  'uRes', 'uView', 'uPano', 'uPanoSize', 'uCode', 'uEye', 'uA', 'uB', 'uLine', 'uNoise', 'uRows', 'uBroad', 'uTrees', 'uSeed', 'uFade', 'uSunDir',
  'uSun', 'uSunCol', 'uAmbCol', 'uLight', 'uEast', 'uSkyTop', 'uSkyHor', 'uTurb', 'uGlowCol', 'uGlow', 'uArchCol', 'uArch', 'uBeltCol',
  'uShadowCol', 'uBelt', 'uHazeCol', 'uHaze', 'uRays', 'uCloud', 'uWind', 'uWindDir', 'uCloudLit', 'uCloudDark', 'uCloudRim', 'uLandA',
  'uLandLight', 'uTreeLight', 'uDetail', 'uRowsA', 'uRowMap', 'uLandFx', 'uTreesA', 'uUp', 'uPullN', 'uPull', 'uPullK', 'uCalm', 'uCalmB', 'uCalmC', 'uCalmD', 'uCalmN', 'uRowN', 'uSharp',
] as const;
type U = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`wyoming range shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}
function link(gl: WebGL2RenderingContext, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`wyoming range program: ${gl.getProgramInfoLog(p)}`);
  return p;
}

// ---- a range ----------------------------------------------------------------------------------------------------

/** What one draw shows besides the state every draw shares: the instant, and the stretch's columns. */
interface Shot {
  ms: number;
  up: [number, number, number, number];
}
/** A pull: a bundle of columns drawn up out of the tree line at x. */
interface Pull {
  x: number; // CSS px
  height: number; // CSS px above the land's top, when fully up
  width: number; // half width, CSS px
  seed: number;
  born: number; // ms
  /** ms at which it lets go (set when it is made: its rise and its hold; Infinity only for a pinned capture) */
  released: number;
  /** drawn finished and faded, no growth (reduced motion, the still tier) */
  still: boolean;
}
/** a column's width in canvas pixels, at most (it is one canvas pixel where that is two of the screen's or more) */
const COLUMN_PX = 2;
const COLUMN_SHARPEN = 0.5;
const PULL_UP_MS = 600;
const PULL_HOLD_MS = 8000;
const PULL_RELEASE_MS = 3000;
const PULL_MAX = 6; // held at once; one more and the oldest lets go early
const PULL_SLOTS = 8;
const CALM_MS = 600;
/** the sky's ink changes over this long (the page's own text takes 0.4 s) */
const INK_MS = 400;

export function createRange(canvas: HTMLCanvasElement, opts: RangeOptions = {}): Range {
  const mode = opts.mode ?? 'passage';
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const pinT = q.get('t') ? localMs(q.get('t')!) : NaN;
  const pinLapse = (q.has('stretch') ? `stretch:${q.get('stretch') || '0.55'}` : (q.get('lapse') ?? '')).match(/^(firstlight|afternoon|sundown|stretch):([\d.]+)$/);
  const pinPull = (q.get('pull') ?? '').match(/^([\d.]+),([\d.]+)$/);
  const pinLand = q.get('land');
  const forceStill = q.has('still');
  const pinColumn = Number(q.get('colpx')) || 0;
  const pinSharp = q.has('sharp') ? Number(q.get('sharp')) : -1;
  const fine = q.has('fine') ? q.get('fine') !== '0' : !!opts.fine;
  const floorOn = !(opts.floor === false || q.get('floor') === '0');
  const floorLin: RGB = (Array.isArray(opts.floor) ? opts.floor : [128, 132, 104]).map((c) => Math.pow(c / 255, 2.2)) as RGB;
  const gov = governor();
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The governor's last tier is the still frames, but never in the middle of a scene: it is taken up when the scene
  // next changes (a replay begins or ends, an instant is set), so a moving passage is not swapped for a still one.
  let tierStill = gov.tier >= 4;
  const isStill = () => forceStill || reduced || innerWidth < 960 || tierStill;
  const host = canvas.parentElement;
  const inkTarget = opts.inkTarget ?? host;

  let gl: WebGL2RenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let u = {} as U;
  let rowsTex: WebGLTexture | null = null;
  let broadTex: WebGLTexture | null = null;
  let destroyed = false;
  let visible = false;
  let shown = false; // the first frame has been drawn: the canvas may be seen
  let raf = 0;
  let wakeTimer = 0;
  let cssW = 0;
  let cssH = 0;
  let lapse: LapseName | null = null;
  let clock = 0; // seconds into the current pass of the replay
  let lastNow = 0;
  let lastDraw = 0;
  let instant = Number.isFinite(pinT) ? pinT : LAPSES.sundown.still;
  let setMs = NaN; // the instant last set (a drifting instant runs on from it)
  let last: Shot | null = null; // the last thing drawn
  let from: Shot | null = null; // a switch: what is being faded out of
  let fadeStart = 0;
  let dirty = true;
  let lastInk = '';
  let lastInkSky = '';
  let lastInkLand = '';
  let lastInkTitle = '';
  let draws = 0;
  let pulled = 0;
  const seed = Math.random() * 64;
  // a run: the clock going forward to an instant on its own (runTo)
  let run: { from: number; to: number; start: number; ms: number } | null = null;
  let tracker: ((now: number) => boolean) | null = null;
  let lastLandLight: RGB = [1, 1, 1];
  let lastSky = { dark: true, css: INK_SKY_DARK, lum: SKY_DARKS[0].lum };
  let lastSkyL: [number, number] = [1, 1];
  let lastSunAlt = 0;
  let fineInitMs = 0;

  // the land: soft or the stretch (a share, eased), and which rows
  let stretchShare = 0;
  let stretchWant = 0;
  let rowA = 0;
  let rowB = 0;
  let rowMix = 0; // 0: rowA is shown; rising to 1: rowB has come, and becomes rowA
  let rowStart = 0;
  let shareStart = 0;
  let shareFrom = 0;
  let landName = 'soft';
  // the held stretch
  let held = 0;
  let heldFrom = 0;
  let heldWant = 0;
  let heldStart = 0;
  // calm rectangles
  const calm: { rect: CalmRect | null; k: number; from: number; want: number; start: number; z: number; w: number }[] = Array.from({ length: CALM_SLOTS }, () => ({
    rect: null,
    k: 0,
    from: 0,
    want: 0,
    start: 0,
    // the ink the shader holds the scene for under this rectangle, over the sky and over the land (1 dark, 0 light);
    // -1 until it is first used, then eased toward what the rectangle asks
    z: -1,
    w: -1,
  }));
  let lastStep = 0;
  // the sky's ink as the shader holds the scene for it under haze: 1 dark, 0 light, eased when it changes
  let skyK = 1;
  let skyFrom = 1;
  let skyWant = 1;
  let skyStart = 0;
  let landInkDark = true;
  let landInkCss = INK_DARK;
  let landL = 0;
  // the land's ink as the shader holds the ground for it: 1 dark, 0 light, eased when it changes (never a flip)
  let inkK = 1;
  let inkFrom = 1;
  let inkWant = 1;
  let inkStart = 0;
  // pulls
  const pulls: Pull[] = [];
  const pullOn = opts.pull !== false;
  const ignore = PULL_IGNORE + (typeof opts.pull === 'object' && opts.pull.ignore ? `, ${opts.pull.ignore}` : '');
  let finderOn = opts.finder ?? mode === 'passage';

  const view = (): RangeLayout => {
    const aspect = cssW / Math.max(1, cssH);
    const hfov = opts.hfov ?? Math.min(42, Math.max(15, 40 * (aspect / 1.6)));
    const wide = clamp01((aspect - 0.9) / 0.5);
    const focus = lapse ? LAPSES[lapse].focus : 271;
    const yaw = opts.yaw ?? focus + (271 - focus) * wide;
    const ppx = cssW / hfov;
    const horizonY = cssH * (opts.horizon ?? (mode === 'passage' ? 0.72 : 0.6));
    const ex = opts.exaggerate ?? EXAGGERATE;
    return { horizonY, landTopY: horizonY - LAND_TOP_DEG * ppx * ex, pxPerDegX: ppx, pxPerDegY: ppx * ex, yaw, hfov };
  };

  const ready = (async () => {
    const [a, b, trees] = await (fine ? loadFine() : loadRelief());
    if (destroyed) return;
    if (fine) {
      const t0 = performance.now();
      initFine(a, b, trees);
      // (?finetime: wait for the graphics card, so stats().fine.initMs is what the one-off bakes cost)
      if (q.has('finetime')) {
        (gl as WebGL2RenderingContext | null)?.finish();
        fineInitMs = performance.now() - t0;
      }
    } else init(a, b, trees);
    dirty = true;
    // the first frame at once, whatever the frame clock is doing (a pane that throttles it would show an empty
    // canvas for seconds); the canvas is transparent until this frame is in it
    if (gl) frame(performance.now());
    kick();
  })().catch((e) => {
    console.error(e);
  });

  function tex(unit: number, filter: number, wrap: number): WebGLTexture {
    const g = gl!;
    const t = g.createTexture()!;
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter === g.NEAREST ? g.NEAREST : g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wrap);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, wrap);
    return t;
  }

  function init(a: ImageBitmap, b: ImageBitmap, trees: ImageBitmap): void {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) return;
    const g = gl;
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    const quad = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quad);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);

    // the baked noise (unit 3)
    const N = 512;
    const noise = tex(3, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    const fbo = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, noise, 0);
    const bake = link(g, BAKE_FS);
    g.useProgram(bake);
    g.uniform2f(g.getUniformLocation(bake, 'uSize'), N, N);
    g.viewport(0, 0, N, N);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.deleteFramebuffer(fbo);
    g.deleteProgram(bake);
    g.generateMipmap(g.TEXTURE_2D);
    const aniso = g.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));

    // the relief (units 0 and 1), the skyline (2), the land's rows and their broad versions (4, 5), the tree line (6)
    tex(0, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB8, g.RGB, g.UNSIGNED_BYTE, a);
    tex(1, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB8, g.RGB, g.UNSIGNED_BYTE, b);
    tex(2, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.R32F, LINE.length, 1, 0, g.RED, g.FLOAT, LINE);
    rowsTex = tex(4, g.NEAREST, g.CLAMP_TO_EDGE);
    broadTex = tex(5, g.LINEAR, g.CLAMP_TO_EDGE);
    uploadRows();
    tex(6, g.LINEAR, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, trees);

    prog = link(g, FS);
    g.useProgram(prog);
    for (const name of UNIFORMS) u[name] = g.getUniformLocation(prog, name);
    g.uniform1i(u.uA, 0);
    g.uniform1i(u.uB, 1);
    g.uniform1i(u.uLine, 2);
    g.uniform1i(u.uNoise, 3);
    g.uniform1i(u.uRows, 4);
    g.uniform1i(u.uBroad, 5);
    g.uniform1i(u.uTrees, 6);
    g.uniform4f(u.uPano, PANO.bearing_from, PANO.step_deg, PANO.angle_to, PANO.angle_step_deg);
    g.uniform2f(u.uPanoSize, PANO.width, PANO.height);
    g.uniform4f(u.uCode, PANO.d_min_m, Math.log(PANO.d_max_m / PANO.d_min_m), PANO.encoding.z_min, PANO.encoding.z_max - PANO.encoding.z_min);
    g.uniform1f(u.uEye, VIEWPOINT.eye_m);
    g.uniform1fv(u.uLight, new Float32Array(EAST_HORIZON));
    g.uniform1f(u.uSeed, seed);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    size();
  }

  function uploadRows(): void {
    if (!gl || !rowsTex || !broadTex) return;
    const rows = landRows();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, rowsTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ROW_N, ROW_NAMES.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, rows.sharp);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, broadTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, BROAD_N, ROW_NAMES.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, rows.broad);
  }

  function size(): void {
    const r = canvas.getBoundingClientRect();
    cssW = Math.max(1, r.width);
    cssH = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const tier = [1, 0.85, 0.7, 0.55, 0.7][Math.min(4, Math.max(0, gov.tier))];
    let scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (cssW * cssH))) * tier;
    // within a few per cent of one canvas pixel to two of the screen's: exactly that, so every column of the
    // stretch falls on the screen's own pixels and none is smeared across two
    // (at any ratio, not only 2: at 1.25 or 1.5 the stretch was smeared too; the devices audit, October 28)
    const k = Math.max(1, Math.round(dpr / scale));
    if (Math.abs((scale * k) / dpr - 1) < 0.06) scale = dpr / k;
    // the fine path: the screen's own pixels (to 2x), whatever the window's size, less only on the governor's tiers
    if (fine) scale = Math.min(dpr, 2, Math.sqrt(FINE_MAX_PIXELS / (cssW * cssH))) * tier;
    const w = Math.max(2, Math.round(cssW * scale));
    const h = Math.max(2, Math.round(cssH * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    dirty = true;
  }

  // ---- pulls

  /** how far up a pull is (0..1) and how opaque, at `now` */
  function pullState(p: Pull, now: number): [number, number] {
    const age = now - p.born;
    const gone = now - p.released;
    if (p.still) return [1, gone <= 0 ? 1 : 1 - clamp01(gone / PULL_RELEASE_MS)];
    let h = 1 - Math.pow(1 - clamp01(age / PULL_UP_MS), 3);
    if (gone > 0) {
      const k = clamp01(gone / PULL_RELEASE_MS);
      h *= 1 - k * k * (3 - 2 * k);
    }
    return [h, 1];
  }
  function addPull(x: number, y: number | undefined, now = performance.now()): Pull {
    const v = view();
    // to the pointer if it is in the sky; otherwise most of the way up the sky
    const room = v.landTopY;
    let height = room * 0.64;
    if (y !== undefined && y < v.landTopY - 60) height = Math.max(90, v.landTopY - y + 26);
    const p: Pull = { x, height, width: 44 + 30 * Math.random(), seed: 1 + Math.random() * 300, born: now, released: now + PULL_UP_MS + PULL_HOLD_MS, still: isStill() };
    // the cap: one more than PULL_MAX held and the oldest lets go early
    const holding = pulls.filter((o) => o.released > now);
    if (holding.length >= PULL_MAX) holding[0].released = now;
    if (pulls.length >= PULL_SLOTS) {
      // every slot taken: the one furthest gone makes room
      let worst = 0;
      for (let i = 1; i < pulls.length; i++) if (pulls[i].released < pulls[worst].released) worst = i;
      pulls.splice(worst, 1);
    }
    pulls.push(p);
    pulled++;
    dirty = true;
    kick();
    return p;
  }

  // ---- drawing

  const pullData = new Float32Array(PULL_SLOTS * 4);
  const pullK = new Float32Array(PULL_SLOTS);
  const calmData = new Float32Array(CALM_SLOTS * 4);
  const calmB = new Float32Array(CALM_SLOTS * 4);
  const calmC = new Float32Array(CALM_SLOTS * 4);
  const calmD = new Float32Array(CALM_SLOTS * 4);
  let calmN = 0;

  // (a GPU timer on the draws, for checks: stats().gpuMs)
  let gpuMs = 0;
  let gq: WebGLQuery | null = null;
  let gext: { TIME_ELAPSED_EXT: number } | null | undefined;
  function draw(shot: Shot, look: Look, fade: number): void {
    const g = gl!;
    if (gext === undefined) gext = g.getExtension('EXT_disjoint_timer_query_webgl2');
    const timing = !!gext && !gq;
    if (timing) {
      gq = g.createQuery();
      g.beginQuery(gext!.TIME_ELAPSED_EXT, gq!);
    }
    bakedThisDraw = false;
    try {
      if (fine) drawFine(shot, look, fade);
      else drawInner(shot, look, fade);
    } finally {
      if (timing && gq) {
        g.endQuery(gext!.TIME_ELAPSED_EXT);
        const qq = gq;
        // (the fine path: a draw that also baked the range is timed apart from the ordinary ones)
        const baked = bakedThisDraw;
        const poll = () => {
          if (!gl) return;
          if (gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) {
            const ms = gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6;
            if (baked) bakeFrameMs = bakeFrameMs ? bakeFrameMs * 0.6 + ms * 0.4 : ms;
            else gpuMs = gpuMs * 0.8 + ms * 0.2;
            gl.deleteQuery(qq);
            gq = null;
          } else setTimeout(poll, 4);
        };
        setTimeout(poll, 4);
      }
    }
  }

  // ---- the fine path: the range baked once per instant, the sky and the cloud every frame
  interface Key {
    tex: WebGLTexture | null;
    fbo: WebGLFramebuffer | null;
    w: number;
    h: number;
    /** the instant baked (ms, UTC) and the view and size it was baked for */
    ms: number;
    sig: string;
  }
  const newKey = (): Key => ({ tex: null, fbo: null, w: 0, h: 0, ms: NaN, sig: '' });
  // the scene's own clock runs between two baked instants (key0 before it, key1 after); a second, still picture
  // drawn in the same frame (what a switch fades out of, a replay's first frame coming up over its last) has its own
  let key0 = newKey();
  let key1 = newKey();
  // (the instant after key1, baked a slice a frame while the clock runs toward key1)
  let key2 = newKey();
  let pending: { ms: number; sig: string; next: number } | null = null;
  const keyAux = newKey();
  let fineRole: 'main' | 'aux' = 'main';
  // A change of instant on a held ground (setInstant; the gate, October 7: a whole bake of the scene crossed out of
  // and another of the scene crossed into, in one frame, was a frame of about 42 ms). Now: the new instant is baked
  // into key2 a slice a frame (`want`) while the scene goes on as it stands, its own keys held as they are; when the
  // last slice is in, and no crossing is under way, the scene as it stands becomes the one crossed out of, drawn from
  // its own two keys exactly as it last was (oldA, oldB, oldMix: nothing is baked for it), and the new instant's key
  // becomes key0. So no frame bakes more than one slice.
  let want: { ms: number; next: number; sig: string } | null = null;
  let oldA = newKey();
  let oldB = newKey();
  let oldPair = false;
  let oldMix = 0;
  let oldOn = false;
  /** how fast the scene's clock runs in the frame being drawn, scene ms per ms (0: held) */
  let fineRate = 0;
  let progGround: WebGLProgram | null = null;
  let progFine: WebGLProgram | null = null;
  let progDeck: WebGLProgram | null = null;
  type Loc = (name: string) => WebGLUniformLocation | null;
  let ug: Loc = () => null;
  let uf: Loc = () => null;
  let ud: Loc = () => null;
  const deck = { tex: null as WebGLTexture | null, fbo: null as WebGLFramebuffer | null, w: 0, h: 0 };
  let band: [number, number] = [0, 2];
  let treeAtlas = { w: 2, h: 1 };
  let fineTop = 6;
  let fineBakes = 0;
  let bakedThisDraw = false;
  let bakeFrameMs = 0;
  let fineMix = 0;

  function locs(p: WebGLProgram): Loc {
    const m = new Map<string, WebGLUniformLocation | null>();
    return (name) => {
      if (!m.has(name)) m.set(name, gl!.getUniformLocation(p, name));
      return m.get(name)!;
    };
  }

  function initFine(a: ImageBitmap, b: ImageBitmap, trees: ImageBitmap): void {
    // (a canvas with no floor is transparent below the trees' feet; otherwise it is opaque, as the first path's)
    gl = canvas.getContext('webgl2', { alpha: !floorOn, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return;
    const g = gl;
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    const quad = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quad);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    const aniso = g.getExtension('EXT_texture_filter_anisotropic');
    const anisoMax = aniso ? g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;

    // the baked noise (unit 3), as the first path's
    const N = 512;
    const noise = tex(3, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, N, N, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    const fbo = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, noise, 0);
    const bake0 = link(g, BAKE_FS);
    g.useProgram(bake0);
    g.uniform2f(g.getUniformLocation(bake0, 'uSize'), N, N);
    g.viewport(0, 0, N, N);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.deleteProgram(bake0);
    g.generateMipmap(g.TEXTURE_2D);
    if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, anisoMax));

    // the cloud's forms (unit 7), baked once from the noise
    const forms = tex(7, g.LINEAR_MIPMAP_LINEAR, g.REPEAT);
    g.texImage2D(g.TEXTURE_2D, 0, g.RG8, FORMS_N, FORMS_N, 0, g.RG, g.UNSIGNED_BYTE, null);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, forms, 0);
    const bake1 = link(g, FINE_FORMS_FS);
    g.useProgram(bake1);
    g.uniform1i(g.getUniformLocation(bake1, 'uNoise'), 3);
    g.uniform2f(g.getUniformLocation(bake1, 'uSize'), FORMS_N, FORMS_N);
    g.viewport(0, 0, FORMS_N, FORMS_N);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.deleteProgram(bake1);
    g.generateMipmap(g.TEXTURE_2D);
    if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, anisoMax));
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.deleteFramebuffer(fbo);

    // the fine relief (units 0 and 1), its skyline (2), the tree line (6)
    tex(0, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB8, g.RGB, g.UNSIGNED_BYTE, a);
    tex(1, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGB8, g.RGB, g.UNSIGNED_BYTE, b);
    const line = fineSkyline();
    fineTop = line.reduce((m, v) => Math.max(m, v), 0) + 0.15;
    tex(2, g.NEAREST, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.R32F, line.length, 1, 0, g.RED, g.FLOAT, line);
    tex(6, g.LINEAR_MIPMAP_LINEAR, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, trees);
    g.generateMipmap(g.TEXTURE_2D);
    treeAtlas = { w: trees.width, h: trees.height };

    progGround = link(g, FINE_GROUND_FS);
    progFine = link(g, FINE_FS);
    progDeck = link(g, FINE_DECK_FS);
    ug = locs(progGround);
    uf = locs(progFine);
    ud = locs(progDeck);
    const enc = FPANO.encoding;
    for (const [p, u] of [[progGround, ug], [progFine, uf], [progDeck, ud]] as [WebGLProgram, Loc][]) {
      g.useProgram(p);
      g.uniform1i(u('uA'), 0);
      g.uniform1i(u('uB'), 1);
      g.uniform1i(u('uLine'), 2);
      g.uniform1i(u('uNoise'), 3);
      g.uniform1i(u('uTrees'), 6);
      g.uniform1i(u('uForms'), 7);
      g.uniform1i(u('uG0'), 8);
      g.uniform1i(u('uG1'), 9);
      g.uniform1i(u('uDeckTex'), 10);
      g.uniform4f(u('uPano'), FPANO.bearing_from, FPANO.step_deg, FPANO.angle_to, FPANO.angle_step_deg);
      g.uniform2f(u('uPanoSize'), FPANO.width, FPANO.height);
      g.uniform3f(u('uCode'), FPANO.d_min_m, Math.log(FPANO.d_max_m / FPANO.d_min_m), (1 - enc.k_refraction) / (2 * enc.r_earth_m));
      g.uniform1f(u('uEye'), VIEWPOINT.eye_m);
      g.uniform1fv(u('uLight'), new Float32Array(EAST_HORIZON));
      g.uniform1f(u('uSeed'), seed);
    }
    g.blendFunc(g.CONSTANT_ALPHA, g.ONE_MINUS_CONSTANT_ALPHA);
    size();
  }

  /** what both fine programs are told of the view and of the hour */
  function fineUniforms(u: Loc, v: RangeLayout, look: Look): void {
    const g = gl!;
    const k = canvas.width / cssW;
    g.uniform2f(u('uRes'), canvas.width, canvas.height);
    g.uniform4f(u('uView'), v.yaw, v.hfov, v.horizonY * k, v.pxPerDegY * k);
    g.uniform4f(u('uBand'), band[0], band[1], LAND_TOP_DEG, floorOn ? 1 : 0);
    g.uniform3fv(u('uSunDir'), look.sunDir);
    g.uniform4f(u('uSun'), look.sunAz, look.sunAlt, look.sunRadius, look.discK);
    g.uniform3fv(u('uSunCol'), look.sunCol);
    g.uniform3fv(u('uAmbCol'), look.ambCol);
    g.uniform1f(u('uEast'), look.east);
    g.uniform3fv(u('uSkyTop'), look.skyTop);
    g.uniform3fv(u('uSkyHor'), look.skyHor);
    g.uniform1f(u('uTurb'), look.turb);
    g.uniform3fv(u('uGlowCol'), look.glowCol);
    g.uniform4fv(u('uGlow'), look.glow);
    g.uniform3fv(u('uArchCol'), look.archCol);
    g.uniform3fv(u('uArch'), look.arch);
    g.uniform3fv(u('uBeltCol'), look.beltCol);
    g.uniform3fv(u('uShadowCol'), look.shadowCol);
    g.uniform4fv(u('uBelt'), look.belt);
    g.uniform3fv(u('uHazeCol'), look.hazeCol);
    g.uniform4fv(u('uHaze'), look.haze);
    g.uniform1f(u('uRays'), look.rays);
  }

  /** the range, the floor's far edge and the trees at one instant, into a key's band */
  function bakeKey(key: Key, ms: number, sig: string, v: RangeLayout, eye: { yaw: number; hfov: number; top: number }, slice = -1, of = KEY_SLICES): void {
    const g = gl!;
    const w = canvas.width;
    const h = band[1];
    if (!key.tex || key.w !== w || key.h !== h) {
      if (key.tex) g.deleteTexture(key.tex);
      if (key.fbo) g.deleteFramebuffer(key.fbo);
      key.tex = tex(8, g.NEAREST, g.CLAMP_TO_EDGE);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      key.fbo = g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER, key.fbo);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, key.tex, 0);
      key.w = w;
      key.h = h;
    }
    const look = lookAt(ms, eye, opts.air);
    g.bindFramebuffer(g.FRAMEBUFFER, key.fbo);
    g.viewport(0, 0, w, h);
    g.disable(g.BLEND);
    g.useProgram(progGround);
    fineUniforms(ug, v, look);
    g.uniform3fv(ug('uLandLight'), look.landLight);
    g.uniform3fv(ug('uTreeLight'), look.treeLight);
    g.uniform3fv(ug('uFloor'), floorLin);
    // the tree line: the atlas runs the canvas's width; its feet stand a little below the land's top (as the first path's)
    g.uniform4f(ug('uTreesA'), (w * treeAtlas.h) / treeAtlas.w, 15 * (canvas.height / 1200), 1, 0.8);
    if (slice >= 0) {
      // one upright slice of the band (a key baked ahead of its time is not used until its last slice is in)
      const x0 = Math.floor((w * slice) / of);
      const x1 = Math.floor((w * (slice + 1)) / of);
      g.enable(g.SCISSOR_TEST);
      g.scissor(x0, 0, x1 - x0, h);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      g.disable(g.SCISSOR_TEST);
    } else g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    if (slice < 0 || slice === of - 1) {
      key.ms = ms;
      key.sig = sig;
      fineBakes++;
    } else key.sig = '';
    bakedThisDraw = true;
  }

  /** The band of the canvas the range, the floor's edge and the trees stand in (from above the highest summit and
   *  the tallest tree to under the trees' feet), and what a key is baked for: the view and the size. Sets `band`. */
  function fineGeom(): { v: RangeLayout; ppd: number; hy: number; sig: string; eye: { yaw: number; hfov: number; top: number } } {
    const v = view();
    const k = canvas.width / cssW;
    const ppd = v.pxPerDegY * k;
    const hy = v.horizonY * k;
    const landTop = hy - LAND_TOP_DEG * ppd;
    const treeH = (canvas.width * treeAtlas.h) / treeAtlas.w;
    const top = Math.min(canvas.height - 2, Math.max(0, Math.floor(Math.min(hy - fineTop * ppd, landTop - treeH) - 4)));
    const bot = Math.min(canvas.height, Math.max(top + 2, Math.ceil(landTop + 15 * (canvas.height / 1200) + 0.12 * ppd + 4)));
    band = [top, bot - top];
    const sig = [canvas.width, canvas.height, top, bot, v.yaw, v.hfov, v.horizonY, v.pxPerDegY].join('|');
    return { v, ppd, hy, sig, eye: { yaw: v.yaw, hfov: v.hfov, top: v.horizonY / v.pxPerDegY } };
  }

  function drawFine(shot: Shot, look: Look, fade: number): void {
    const g = gl!;
    const { v, ppd, hy, sig, eye } = fineGeom();
    let a: Key;
    let b: Key;
    let mix = 0;
    if (fineRole === 'aux') {
      if (oldOn && oldA.sig === sig) {
        // the scene a new instant crosses out of: its own keys, as it last stood
        a = oldA;
        b = oldPair && oldB.sig === sig ? oldB : oldA;
        mix = b === oldB ? oldMix : 0;
      } else {
        if (keyAux.sig !== sig || Math.abs(keyAux.ms - shot.ms) > 1) bakeKey(keyAux, shot.ms, sig, v, eye);
        a = b = keyAux;
      }
    } else {
      // how far apart the two instants are: what the clock runs in KEY_MS (0: the scene is held, one instant does)
      const step = fineRate * KEY_MS;
      const ok1 = key1.sig === sig;
      if (key0.sig !== sig || (!want && (shot.ms < key0.ms - 1 || (ok1 ? shot.ms > key1.ms + Math.max(step, 1000) * 1.5 : Math.abs(shot.ms - key0.ms) > Math.max(1000, step * 1.5))))) {
        // a new instant (or a new view, or a new size): one whole bake now; the instant after it comes in slices
        bakeKey(key0, shot.ms, sig, v, eye);
        key1.sig = '';
        pending = null;
      } else if (want) {
        // a new instant is on its way (see `want`): its next slice, and nothing else is baked this frame; the scene
        // on screen keeps the keys it has
        pending = null;
        if (want.sig === sig && want.next < SWITCH_SLICES) bakeKey(key2, want.ms, sig, v, eye, want.next++, SWITCH_SLICES);
      } else if (step > 0) {
        if (pending && pending.sig !== sig) pending = null;
        if (ok1 && shot.ms >= key1.ms) {
          // the clock has reached the later instant: it becomes the earlier one, and the one baked ahead the later
          if (pending) while (pending.next < KEY_SLICES) bakeKey(key2, pending.ms, sig, v, eye, pending.next++);
          const t = key0;
          key0 = key1;
          key1 = key2;
          key2 = t;
          key2.sig = '';
          if (!pending) key1.sig = '';
          pending = null;
        }
        // the next instant to bake ahead: the later key while there is none, then the one after it
        if (!pending) pending = { ms: (key1.sig === sig ? key1.ms : Math.max(shot.ms, key0.ms)) + step, sig, next: 0 };
        if (pending.next < KEY_SLICES) bakeKey(key2, pending.ms, sig, v, eye, pending.next++);
        if (key1.sig !== sig && pending.next >= KEY_SLICES) {
          // (after a new instant: the first one baked ahead is the later key at once)
          const t = key1;
          key1 = key2;
          key2 = t;
          key2.sig = '';
          pending = null;
        }
      }
      a = key0;
      b = key1.sig === sig ? key1 : key0;
      mix = b === key1 ? clamp01((shot.ms - key0.ms) / Math.max(1, key1.ms - key0.ms)) : 0;
      fineMix = mix;
    }
    // what is soft in the sky (the middle deck, the shafts at sundown), when there is any: at a quarter of the
    // canvas's resolution, from the top to the horizon
    const dw = Math.ceil(canvas.width / DECK_DIV);
    const dh = Math.max(1, Math.ceil(Math.min(canvas.height, hy + 0.35 * ppd) / DECK_DIV));
    const soft = look.cloud[1] > 0.004 || look.rays > 0.001;
    if (soft || !deck.tex) {
      if (!deck.tex || deck.w !== dw || deck.h !== dh) {
        if (deck.tex) g.deleteTexture(deck.tex);
        if (deck.fbo) g.deleteFramebuffer(deck.fbo);
        deck.tex = tex(10, g.LINEAR, g.CLAMP_TO_EDGE);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, dw, dh, 0, g.RGBA, g.UNSIGNED_BYTE, null);
        deck.fbo = g.createFramebuffer();
        g.bindFramebuffer(g.FRAMEBUFFER, deck.fbo);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, deck.tex, 0);
        deck.w = dw;
        deck.h = dh;
      }
      g.bindFramebuffer(g.FRAMEBUFFER, deck.fbo);
      g.viewport(0, 0, dw, dh);
      g.disable(g.BLEND);
      g.useProgram(progDeck);
      fineUniforms(ud, v, look);
      g.uniform4fv(ud('uCloud'), look.cloud);
      g.uniform2fv(ud('uWind'), look.wind);
      g.uniform2fv(ud('uWindDir'), look.windDir);
      g.uniform3f(ud('uDeck'), DECK_DIV, dh, dw);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(progFine);
    fineUniforms(uf, v, look);
    g.uniform3f(uf('uDeck'), DECK_DIV, dh, dw);
    g.activeTexture(g.TEXTURE10);
    g.bindTexture(g.TEXTURE_2D, deck.tex);
    g.uniform4fv(uf('uCloud'), look.cloud);
    g.uniform2fv(uf('uWind'), look.wind);
    g.uniform2fv(uf('uWindDir'), look.windDir);
    g.uniform3fv(uf('uCloudLit'), look.cloudLit);
    g.uniform3fv(uf('uCloudDark'), look.cloudDark);
    g.uniform3fv(uf('uCloudRim'), look.cloudRim);
    g.activeTexture(g.TEXTURE8);
    g.bindTexture(g.TEXTURE_2D, a.tex);
    g.activeTexture(g.TEXTURE9);
    g.bindTexture(g.TEXTURE_2D, b.tex);
    g.uniform1f(uf('uMix'), mix);
    // words on the scene: the calm rectangles that ask for haze (step() has them, in canvas px), and the box they
    // and their feathers lie in
    g.uniform1i(uf('uCalmN'), calmN);
    if (calmN > 0) {
      let x0 = 1e9;
      let y0 = 1e9;
      let x1 = -1e9;
      let y1 = -1e9;
      for (let i = 0; i < calmN; i++) {
        if (!(calmB[i * 4 + 1] > 0 && calmC[i * 4] > 0)) continue;
        const fy = Math.min(calmB[i * 4], calmD[i * 4 + 2]) + 2;
        const fx = fy * Math.max(1, calmC[i * 4 + 1]);
        x0 = Math.min(x0, calmData[i * 4] - fx);
        y0 = Math.min(y0, calmData[i * 4 + 1] - fy);
        x1 = Math.max(x1, calmData[i * 4 + 2] + fx);
        y1 = Math.max(y1, calmData[i * 4 + 3] + fy);
      }
      g.uniform4f(uf('uCalmBox'), x0, y0, x1, y1);
      g.uniform4fv(uf('uCalm'), calmData);
      g.uniform4fv(uf('uCalmB'), calmB);
      g.uniform4fv(uf('uCalmC'), calmC);
      g.uniform4fv(uf('uCalmD'), calmD);
    }
    if (fade < 1) {
      g.enable(g.BLEND);
      g.blendColor(0, 0, 0, fade);
    } else g.disable(g.BLEND);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    draws++;
    if (!shown) {
      shown = true;
      void getComputedStyle(canvas).opacity;
      canvas.style.opacity = '1';
    }
  }

  function drawInner(shot: Shot, look: Look, fade: number): void {
    const g = gl!;
    const v = view();
    const k = canvas.width / cssW;
    g.viewport(0, 0, canvas.width, canvas.height);
    g.uniform2f(u.uRes, canvas.width, canvas.height);
    g.uniform4f(u.uView, v.yaw, v.hfov, v.horizonY * k, v.pxPerDegY * k);
    g.uniform1f(u.uFade, fade);
    g.uniform3fv(u.uSunDir, look.sunDir);
    g.uniform4f(u.uSun, look.sunAz, look.sunAlt, look.sunRadius, look.discK);
    g.uniform3fv(u.uSunCol, look.sunCol);
    g.uniform3fv(u.uAmbCol, look.ambCol);
    g.uniform1f(u.uEast, look.east);
    g.uniform3fv(u.uSkyTop, look.skyTop);
    g.uniform3fv(u.uSkyHor, look.skyHor);
    g.uniform1f(u.uTurb, look.turb);
    g.uniform3fv(u.uGlowCol, look.glowCol);
    g.uniform4fv(u.uGlow, look.glow);
    g.uniform3fv(u.uArchCol, look.archCol);
    g.uniform3fv(u.uArch, look.arch);
    g.uniform3fv(u.uBeltCol, look.beltCol);
    g.uniform3fv(u.uShadowCol, look.shadowCol);
    g.uniform4fv(u.uBelt, look.belt);
    g.uniform3fv(u.uHazeCol, look.hazeCol);
    g.uniform4fv(u.uHaze, look.haze);
    g.uniform1f(u.uRays, look.rays);
    g.uniform4fv(u.uCloud, look.cloud);
    g.uniform2fv(u.uWind, look.wind);
    g.uniform2fv(u.uWindDir, look.windDir);
    g.uniform3fv(u.uCloudLit, look.cloudLit);
    g.uniform3fv(u.uCloudDark, look.cloudDark);
    g.uniform3fv(u.uCloudRim, look.cloudRim);
    // a column is COLUMN_PX canvas pixels wide, on the pixel grid
    const perCss = canvas.width / cssW;
    const columnPx = pinColumn || (perCss <= 1.1 ? 1 : COLUMN_PX);
    g.uniform4f(u.uLandA, stretchShare, LAND_TOP_DEG, LAND_FADE_DEG, Math.max(8, Math.round(canvas.width / columnPx)));
    g.uniform1f(u.uRowN, ROW_N);
    // where a column is one canvas pixel shown as two of the screen's, give it back the contrast the enlargement takes
    g.uniform1f(u.uSharp, pinSharp >= 0 ? pinSharp : columnPx === 1 && perCss < 1.5 ? COLUMN_SHARPEN : 0);
    g.uniform3fv(u.uLandLight, look.landLight);
    g.uniform3fv(u.uTreeLight, look.treeLight);
    g.uniform4f(u.uRowsA, rowA, rowB, rowMix, ROW_NAMES.length);
    g.uniform4f(u.uRowMap, ...rowMap(rowA, cssW), ...rowMap(rowB, cssW));
    g.uniform4f(u.uLandFx, look.landFx[0], look.landFx[1], 0.5, ROW_SKY);
    // the tree line: the atlas runs the canvas's width; its feet stand a little below the land's top
    g.uniform4f(u.uTreesA, (canvas.width * stretchData.trees.height) / stretchData.trees.width, 15 * (canvas.height / 1200), 1, 0);
    g.uniform4f(u.uUp, shot.up[0], shot.up[1], Math.max(shot.up[2], held), shot.up[3]);
    g.uniform1i(u.uPullN, pulls.length);
    g.uniform4fv(u.uPull, pullData);
    g.uniform1fv(u.uPullK, pullK);
    g.uniform1i(u.uCalmN, calmN);
    g.uniform4fv(u.uCalm, calmData);
    g.uniform4fv(u.uCalmB, calmB);
    g.uniform4fv(u.uCalmC, calmC);
    g.uniform4fv(u.uCalmD, calmD);
    g.uniform1f(u.uDetail, gov.tier >= 3 ? 0 : 1);
    if (fade < 1) g.enable(g.BLEND);
    else g.disable(g.BLEND);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    draws++;
    if (!shown) {
      shown = true;
      // (the style is read once here so the half-second fade from the page's own ground runs even when the first
      // frame is ready before the browser has painted at all)
      void getComputedStyle(canvas).opacity;
      canvas.style.opacity = '1';
    }
  }

  /** The land's luminance between two x of the canvas: the row's broad colour there, in this light. */
  function landLumAt(x0: number, x1: number, light: RGB): number {
    if (!(stretchShare > 0.5 || stretchWant > 0.5)) return lum([0.24 * light[0], 0.215 * light[1], 0.14 * light[2]]);
    const u0 = clamp01(x0 / cssW);
    const r = rowMix > 0 ? rowB : rowA;
    const c = rowMean(r, u0, Math.max(u0 + 0.002, clamp01(x1 / cssW)), rowMap(r, cssW));
    return lum([c[0] * light[0], c[1] * light[1], c[2] * light[2]]);
  }
  /** Is the land there light enough for a dark ink? (as a black reads on it as well as a white does) */
  function landDarkAt(x0: number, x1: number, light: RGB): boolean {
    const L = landLumAt(x0, x1, light);
    return inkFor(L, L, LAND_DARKS, LAND_LIGHTS).dark;
  }
  /** The ink for text on the land in a calm rectangle: dark on a light ground. Decided from the row's broad colour there and the light. */
  function landInk(look: Look): void {
    // (the rectangle the land's own ink is for: the first that follows the ground; text that keeps the sky's ink does not ask)
    const r0 = calm.find((c) => c.rect && c.want > 0 && (c.rect.ink ?? 'auto') === 'auto')?.rect ?? null;
    const u0 = r0 ? r0.x / cssW : 0;
    const u1 = r0 ? (r0.x + r0.w) / cssW : 1;
    let L: number;
    if (stretchShare > 0.5 || stretchWant > 0.5) {
      const r = rowMix > 0 ? rowB : rowA;
      const c = rowMean(r, clamp01(u0), clamp01(u1), rowMap(r, cssW));
      L = lum([c[0] * look.landLight[0], c[1] * look.landLight[1], c[2] * look.landLight[2]]);
    } else L = lum([0.24 * look.landLight[0], 0.215 * look.landLight[1], 0.14 * look.landLight[2]]);
    // a rectangle that holds one ink (a title) decides it for the others while it is up: one ink for the land, so
    // no rectangle is held dark beside one held light
    const held = calm.find((c) => c.rect && c.want > 0 && (c.rect.ink === 'dark' || c.rect.ink === 'light'));
    if (held) landInkDark = held.rect!.ink === 'dark';
    // otherwise by the ground's own light alone (no memory: the same ink whichever way the page was scrolled): the
    // ink that reads better on it, in the room's colour, or nearer black or white where that would not reach 4.5:1
    // (nothing is lifted or darkened for it)
    const which = inkFor(L, L, LAND_DARKS, LAND_LIGHTS);
    const k = which.dark ? inkFor(L * 0.75, 1, LAND_DARKS, LAND_LIGHTS) : inkFor(0, L * 1.35, LAND_DARKS, LAND_LIGHTS);
    if (!held) landInkDark = k.dark;
    landInkCss = held ? (landInkDark ? INK_DARK : INK_LIGHT) : k.css;
    landL = L;
  }

  function announce(look: Look): void {
    const set = (name: string, value: string) => inkTarget?.style.setProperty(name, value);
    if (look.ink !== lastInk) set('--range-ink', (lastInk = look.ink));
    if (look.inkSky !== lastInkSky) {
      set('--range-ink-sky', (lastInkSky = look.inkSky));
      if (inkTarget) inkTarget.dataset.rangeSky = look.skyDark ? 'dark' : 'light';
    }
    const il = landInkCss;
    if (il !== lastInkLand) set('--range-ink-land', (lastInkLand = il));
    const it = lapse ? (LAPSES[lapse].title.ink === 'dark' ? INK_DARK : INK_LIGHT) : '';
    if (it !== lastInkTitle) {
      lastInkTitle = it;
      if (it) set('--range-ink-title', it);
    }
    opts.onInstant?.(look.ms, { az: look.sunAz, alt: look.sunAlt });
  }

  /** The state every draw of this frame shares: eased values, the pulls, the calm. Returns whether any is still moving. */
  function step(now: number, look: Look): boolean {
    let moving = false;
    const ease = (t: number) => t * t * (3 - 2 * t);
    // the land
    if (stretchShare !== stretchWant) {
      const t = clamp01((now - shareStart) / LAND_MS);
      stretchShare = shareFrom + (stretchWant - shareFrom) * ease(t);
      if (t >= 1) stretchShare = stretchWant;
      else moving = true;
    }
    if (rowB !== rowA) {
      rowMix = clamp01((now - rowStart) / LAND_MS);
      if (rowMix >= 1) {
        rowA = rowB;
        rowMix = 0;
      } else moving = true;
    }
    if (held !== heldWant) {
      const t = clamp01((now - heldStart) / 1500);
      held = heldFrom + (heldWant - heldFrom) * ease(t);
      if (t >= 1) held = heldWant;
      else moving = true;
    }
    // calm
    landInk(look);
    if ((landInkDark ? 1 : 0) !== inkWant) {
      inkWant = landInkDark ? 1 : 0;
      inkFrom = inkK;
      inkStart = now;
      if (!shown || isStill() || !visible) inkK = inkWant;
    }
    if (inkK !== inkWant) {
      const t = clamp01((now - inkStart) / SWITCH_MS);
      inkK = inkFrom + (inkWant - inkFrom) * ease(t);
      if (t >= 1) inkK = inkWant;
      else moving = true;
    }
    lastLandLight = look.landLight;
    lastSky = { dark: look.skyDark, css: look.inkSky, lum: look.inkSkyL };
    lastSkyL = look.skyL;
    lastSunAlt = look.sunAlt;
    const wantSky = look.skyDark ? 1 : 0;
    if (wantSky !== skyWant) {
      skyWant = wantSky;
      skyFrom = skyK;
      skyStart = now;
      if (!shown || isStill() || !visible) skyK = skyWant;
    }
    if (skyK !== skyWant) {
      const t = clamp01((now - skyStart) / INK_MS);
      skyK = skyFrom + (skyWant - skyFrom) * ease(t);
      if (t >= 1) skyK = skyWant;
      else moving = true;
    }
    // what the range's own inks need of the ground under them (a dark one's floor, a light one's ceiling)
    const skyFloor = needOf(look.skyDark ? look.inkSkyL : SKY_DARKS[0].lum, true);
    const skyCeil = needOf(look.skyDark ? SKY_LIGHTS[0].lum : look.inkSkyL, false);
    const sx = canvas.width / cssW;
    const sy = canvas.height / cssH;
    // (a rectangle whose ink changes, text crossing from the land's ink to the sky's, eases over about a third of a second)
    const inkStep = lastStep && visible && !isStill() ? clamp01((now - lastStep) / 320) : 1;
    lastStep = now;
    calmN = 0;
    for (let i = 0; i < CALM_SLOTS; i++) {
      const c = calm[i];
      if (c.k !== c.want) {
        const t = clamp01((now - c.start) / CALM_MS);
        c.k = c.from + (c.want - c.from) * ease(t);
        if (t >= 1) c.k = c.want;
        else moving = true;
      }
      const r = c.rect;
      if (!r || c.k <= 0) {
        calmData.set([0, 0, 0, 0], i * 4);
        calmB.set([1, 0, 1, 1], i * 4);
        calmC.set([0, 1, 0, 0], i * 4);
        calmD.set([0, 0, 0, 0], i * 4);
        c.z = c.w = -1;
        continue;
      }
      calmN = i + 1;
      calmData.set([r.x * sx, r.y * sy, (r.x + r.w) * sx, (r.y + r.h) * sy], i * 4);
      // (ink 'land': the land's own ink under this rectangle, from the row's colour between its edges)
      const own = r.ink === 'land' ? (landDarkAt(r.x, r.x + r.w, look.landLight) ? 1 : 0) : 0;
      const worn = r.wear ? (r.wear.dark ? 1 : 0) : -1;
      const skyDark = worn >= 0 ? worn : r.ink === 'light' ? 0 : r.ink === 'dark' ? 1 : r.ink === 'sky' ? skyK : r.ink === 'land' ? own : look.skyDark ? 1 : 0;
      const landDark = worn >= 0 ? worn : r.ink === 'light' ? 0 : r.ink === 'dark' ? 1 : r.ink === 'sky' ? skyK : r.ink === 'land' ? own : inkK;
      if (c.z < 0) {
        c.z = skyDark;
        c.w = landDark;
      } else {
        c.z += (skyDark - c.z) * inkStep;
        c.w += (landDark - c.w) * inkStep;
        if (Math.abs(skyDark - c.z) < 0.004) c.z = skyDark;
        else moving = true;
        if (Math.abs(landDark - c.w) < 0.004) c.w = landDark;
        else moving = true;
      }
      calmB.set([(r.feather ?? 140) * sx, c.k, c.z, c.w], i * 4);
      calmC.set([clamp01(r.haze ?? 0), Math.max(1, r.spread ?? 1), clamp01(r.ragged ?? 0), clamp01(r.hold ?? 1)], i * 4);
      // what its ink needs of the range and the trees under it: the sky's ink as it stands, the range's own navy or
      // cream for a rectangle that holds one, or the ink the page says its words really wear
      let floor = r.ink === 'sky' || r.ink === 'auto' || r.ink === undefined ? skyFloor : needOf(SKY_DARKS[0].lum, true);
      let ceil = r.ink === 'sky' || r.ink === 'auto' || r.ink === undefined ? skyCeil : needOf(SKY_LIGHTS[0].lum, false);
      if (r.wear) {
        // (a light ink the page wears is the land's, at the land's top: nothing above it is dimmed for it)
        if (r.wear.dark) floor = needOf(r.wear.lum, true);
        else ceil = 1;
      }
      calmD.set([floor, ceil, (r.hazeFeather ?? r.feather ?? 140) * sx, 0], i * 4);
    }
    // pulls
    for (let i = pulls.length - 1; i >= 0; i--) if (now - pulls[i].released >= PULL_RELEASE_MS) pulls.splice(i, 1);
    let next = Infinity;
    pulls.forEach((p, i) => {
      const [h, k] = pullState(p, now);
      pullData.set([p.x * sx, p.height * h * sy, p.width * sx, p.seed], i * 4);
      pullK[i] = k;
      const rising = !p.still && now - p.born < PULL_UP_MS;
      const going = now >= p.released;
      if (rising || going) moving = true;
      else next = Math.min(next, p.released);
    });
    // nothing moving but a pull is held: wake when it is due to let go
    clearTimeout(wakeTimer);
    if (!moving && next < Infinity) wakeTimer = window.setTimeout(() => ((dirty = true), kick()), Math.max(0, next - now) + 4);
    return moving;
  }

  /** One frame. Returns whether another is wanted. */
  function frame(now: number): boolean {
    if (!gl || !(fine ? progFine : prog)) return false;
    const vw = view();
    const eye = { yaw: vw.yaw, hfov: vw.hfov, top: vw.horizonY / vw.pxPerDegY };
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
    lastNow = now;
    const still = isStill();

    // (the fine path) a new instant on its way (see `want`)
    if (fine && want) {
      const geo = fineGeom();
      if (still || lapse !== null || run || !last || key0.sig !== geo.sig) {
        // nothing on screen worth keeping (a still scene, a new size or view): the new instant at once, whole
        instant = want.ms;
        want = null;
        dirty = true;
      } else {
        if (want.sig !== geo.sig) want = { ms: want.ms, next: 0, sig: geo.sig };
        if (want.next >= SWITCH_SLICES && !from && key2.sig === geo.sig) {
          // its last slice is in: the scene as it stands is crossed out of, from its own keys; the new one's key is key0
          const s0 = oldA;
          const s1 = oldB;
          oldPair = key1.sig === geo.sig;
          oldMix = oldPair ? fineMix : 0;
          oldA = key0;
          oldB = key1;
          key0 = key2;
          key1 = s0;
          key2 = s1;
          key1.sig = '';
          key2.sig = '';
          pending = null;
          oldOn = true;
          from = last;
          fadeStart = now;
          instant = want.ms;
          want = null;
          dirty = true;
        }
      }
    }

    // the scene as it is now: a replay on its clock, or an instant held
    let a: Shot;
    let b: { shot: Shot; k: number } | null = null;
    let playing = false;
    // (the fine path: how fast the scene's clock runs, scene ms per ms)
    let rate = 0;
    if (lapse && !Number.isFinite(pinT)) {
      const L = LAPSES[lapse];
      const pin = pinLapse && pinLapse[1] === lapse ? clamp01(Number(pinLapse[2])) : null;
      const up = (c: number) => (lapse === 'stretch' ? stretchUp(c) : NO_UP);
      if (pin !== null) {
        clock = pin * L.seconds;
        instant = L.from + (L.to - L.from) * pin;
        a = { ms: instant, up: up(clock) };
      } else if (still) {
        instant = L.still;
        a = { ms: instant, up: up(L.stillClock ?? 0) };
      } else {
        clock += dt;
        if (clock >= L.seconds + LOOP_FADE_S) clock -= L.seconds + LOOP_FADE_S;
        if (clock <= L.seconds) {
          instant = L.from + (L.to - L.from) * (clock / L.seconds);
          a = { ms: instant, up: up(clock) };
        } else {
          // the loop: the last frame, and the first coming up over it
          const kf = (clock - L.seconds) / LOOP_FADE_S;
          a = { ms: L.to, up: up(L.seconds) };
          b = { shot: { ms: L.from, up: up(0) }, k: kf * kf * (3 - 2 * kf) };
          instant = kf > 0.5 ? L.from : L.to;
        }
        playing = true;
        rate = clock <= L.seconds ? (L.to - L.from) / (L.seconds * 1000) : 0;
      }
    } else if (run && !Number.isFinite(pinT)) {
      // the clock on its way to an instant: eased at both ends, so the cloud neither starts nor stops with a jerk
      const t = still ? 1 : clamp01((now - run.start) / run.ms);
      instant = run.from + (run.to - run.from) * (t * t * (3 - 2 * t));
      if (t >= 1) {
        instant = run.to;
        run = null;
        dirty = true;
      } else {
        playing = true;
        rate = (run.to - run.from) / run.ms;
      }
      a = { ms: instant, up: NO_UP };
    } else {
      // a held instant may run on slowly by itself (opts.drift): the scene's own clock. (It runs from the first
      // frame: a frame that follows a rest has no interval of its own, and still asks for the next.)
      if (opts.drift && !still && !Number.isFinite(pinT)) {
        instant += dt * opts.drift * 1000;
        playing = true;
        rate = opts.drift;
      }
      a = { ms: instant, up: NO_UP };
    }
    fineRate = rate;

    const look = lookAt(a.ms, eye, opts.air);
    const moving = step(now, look);

    // a switch (an instant to another, a part's instant to a replay and back): the last thing shown fades into this
    if (from) {
      const kf = still ? 1 : clamp01((now - fadeStart) / SWITCH_MS);
      if (kf < 1) {
        fineRole = 'aux';
        draw(from, lookAt(from.ms, eye, opts.air), 1);
        fineRole = 'main';
        draw(a, look, kf * kf * (3 - 2 * kf));
        if (kf > 0.5) announce(look);
        last = a;
        dirty = false;
        return true;
      }
      from = null;
      oldOn = false;
      dirty = true;
    }
    if (!playing && !moving && !dirty && !want) return false;
    draw(a, look, 1);
    if (b) {
      const first = lookAt(b.shot.ms, eye, opts.air);
      fineRole = 'aux';
      draw(b.shot, first, b.k);
      fineRole = 'main';
      announce(b.k > 0.5 ? first : look);
    } else announce(look);
    last = b && b.k > 0.5 ? b.shot : a;
    dirty = false;
    return playing || moving || !!want;
  }

  function tick(now: number): void {
    raf = 0;
    if (destroyed || !visible || document.hidden) return;
    // 60 frames a second at the full tiers, 30 from tier 2
    const gap = Math.max(gov.tier >= 2 ? 30 : 13, opts.fps ? 1000 / opts.fps - 3 : 0);
    if (now - lastDraw < gap) {
      raf = requestAnimationFrame(tick);
      return;
    }
    if (opts.reportFrames && lastDraw && lapse) gov.frame(now - lastDraw, now);
    lastDraw = now;
    // a page that moves its calm rectangles with the scroll does it here, so the frame drawn is this frame's
    const tracking = tracker ? tracker(now) : false;
    if (frame(now) || tracking) raf = requestAnimationFrame(tick);
    else lastNow = 0;
  }
  function kick(): void {
    if (!raf && !destroyed && visible && !document.hidden && gl) raf = requestAnimationFrame(tick);
  }
  /** begin a switch from whatever was last drawn */
  function switchFrom(): void {
    want = null;
    oldOn = false;
    if (last && shown && !isStill()) {
      // a switch during a switch: go on from the newer of the two
      from = last;
      fadeStart = performance.now();
    }
  }

  // ---- the peak finder
  let finderEl: HTMLElement | null = null;
  let finderLine: HTMLElement | null = null;
  let finderText: HTMLElement | null = null;
  const peakAt = (x: number, y: number): Peak | null => {
    const v = view();
    const bearing = v.yaw + (x / cssW - 0.5) * v.hfov;
    const e = (v.horizonY - y) / v.pxPerDegY;
    if (bearing < PANO.bearing_from || bearing > PANO.bearing_to) return null;
    // on the range: from its foot to a little above the skyline at the pointer
    if (e < LAND_TOP_DEG || e > skylineAt(bearing) + 46 / v.pxPerDegY) return null;
    let best: Peak | null = null;
    let bd = 1.4;
    for (const p of PEAKS) {
      const d = Math.abs(p.bearing_deg - bearing);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  /** is the point on a named summit (where a click belongs to the finder, not the pull) */
  const onSummit = (x: number, y: number): boolean => {
    const v = view();
    for (const p of PEAKS) {
      const px = ((p.bearing_deg - v.yaw) / v.hfov + 0.5) * cssW;
      const py = v.horizonY - p.angle_deg * v.pxPerDegY;
      if (Math.abs(x - px) < 26 && y > py - 30 && y < py + 34) return true;
    }
    return false;
  };
  const hideFinder = () => {
    if (finderEl) finderEl.style.opacity = '0';
  };
  function ensureFinder(): void {
    if (finderEl || !host) return;
    finderEl = document.createElement('div');
    finderEl.setAttribute('aria-hidden', 'true');
    finderEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;color:var(--range-ink,#101a2c);z-index:2;overflow:hidden';
    finderLine = document.createElement('i');
    finderLine.style.cssText = 'position:absolute;left:0;top:0;width:1px;background:currentColor;opacity:.85';
    finderText = document.createElement('span');
    finderText.style.cssText =
      "position:absolute;left:0;top:0;white-space:nowrap;font:400 13px/1 var(--sans,ui-sans-serif,system-ui,-apple-system,'Helvetica Neue',sans-serif);letter-spacing:.01em";
    finderEl.append(finderLine, finderText);
    host.append(finderEl);
  }
  function showFinder(x0: number, y0: number): void {
    ensureFinder();
    if (!finderEl || !finderLine || !finderText) return;
    const p = peakAt(x0, y0);
    if (!p) {
      hideFinder();
      return;
    }
    const v = view();
    const x = ((p.bearing_deg - v.yaw) / v.hfov + 0.5) * cssW;
    const y = v.horizonY - p.angle_deg * v.pxPerDegY;
    const lift = 54;
    finderLine.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - lift)}px)`;
    finderLine.style.height = `${lift - 5}px`;
    finderText.innerHTML = `<b style="font-weight:var(--room-label-weight, 600)">${p.name}</b>&ensp;${p.height_ft.toLocaleString('en-US')} ft&ensp;·&ensp;${p.distance_mi.toFixed(1)} mi`;
    const leftSide = x > cssW - 280;
    finderText.style.transform = `translate(${Math.round(x + (leftSide ? -8 : 8))}px, ${Math.round(y - lift - 7)}px)` + (leftSide ? ' translateX(-100%)' : '');
    finderEl.style.opacity = '1';
  }

  // ---- the pointer: one listener on the window (the canvas may lie behind a page and never be the target)
  /** the point on the canvas if the pointer there is the ground's: on the canvas, and on nothing that answers it itself */
  const groundPoint = (clientX: number, clientY: number, target: EventTarget | null): [number, number] | null => {
    if (destroyed || !visible || !shown) return null;
    const t = target instanceof Element ? target : null;
    if (t && t.closest(ignore)) return null;
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    if (x < 0 || y < 0 || x >= r.width || y >= r.height) return null;
    return [x, y];
  };
  // (the pointer's place only ever moves the peak finder: a pull is made by a click or a tap, never by a pointer
  // that rests, and once made it does not look at the pointer again)
  const onMove = (ev: PointerEvent) => {
    if (!finderOn) return;
    const p = ev.pointerType === 'touch' ? null : groundPoint(ev.clientX, ev.clientY, ev.target);
    if (p) showFinder(p[0], p[1]);
    else hideFinder();
  };
  const onLeave = () => {
    hideFinder();
  };
  const onClick = (ev: MouseEvent) => {
    if (!pullOn || ev.defaultPrevented || ev.button !== 0) return;
    const p = groundPoint(ev.clientX, ev.clientY, ev.target);
    if (!p) return;
    const sel = typeof getSelection === 'function' ? getSelection() : null;
    if (sel && !sel.isCollapsed) return;
    if (finderOn && onSummit(p[0], p[1])) return;
    addPull(p[0], p[1]);
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('click', onClick);
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onLeave);

  // ---- what wakes it
  const ro = new ResizeObserver(() => {
    if (!gl) return;
    size();
    kick();
  });
  ro.observe(canvas);
  const io = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      lastNow = 0;
      lastDraw = 0;
      if (visible) kick();
      else onLeave();
    },
    { rootMargin: '0px' },
  );
  io.observe(canvas);
  const onVis = () => {
    lastNow = 0;
    lastDraw = 0;
    kick();
  };
  document.addEventListener('visibilitychange', onVis);
  gov.onChange(() => {
    if (destroyed || !gl) return;
    // (the still frames wait for the scene to change: syncStill)
    if (!lapse && !run) tierStill = gov.tier >= 4;
    size();
    kick();
  });
  const syncStill = () => {
    tierStill = gov.tier >= 4;
  };
  // transparent until the first frame is in it (never an empty, black canvas)
  canvas.style.transition = 'opacity .5s ease';
  canvas.style.opacity = '0';

  let landPinned = false;
  const setLand: Range['setLand'] = (land, part) => {
    if (landPinned) return; // ?land= holds one row for a capture
    const now = performance.now();
    const live = shown && !isStill() && visible;
    let want = 1;
    let row = rowB;
    if (land === 'soft') want = 0;
    else if (land === 'stretch') row = Math.max(0, LAND_PARTS.indexOf(part ?? 'flat'));
    else {
      // a row of the page's own, in the custom row
      const rows = landRows();
      for (let i = 0; i < ROW_N; i++) {
        const c = land((i + 0.5) / ROW_N);
        rows.sharp.set([c[0], c[1], c[2], 255], (ROW_CUSTOM * ROW_N + i) * 4);
      }
      blurRow(ROW_CUSTOM);
      uploadRows();
      row = ROW_CUSTOM;
    }
    landName = land === 'soft' ? 'soft' : land === 'stretch' ? (part ?? 'flat') : 'custom';
    if (want !== stretchWant) {
      stretchWant = want;
      shareFrom = stretchShare;
      shareStart = now;
      if (!live) stretchShare = want;
    }
    if (want && row !== rowB) {
      if (!live || stretchShare === 0) {
        // nothing of the old row is on screen: no crossing
        rowA = rowB = row;
        rowMix = 0;
      } else {
        // (a change during a change: the row that was coming is taken as come)
        rowA = rowB;
        rowB = row;
        rowMix = 0;
        rowStart = now;
      }
    }
    dirty = true;
    kick();
  };

  if (pinLand === 'soft') setLand('soft');
  else if (pinLand && (LAND_PARTS as readonly string[]).includes(pinLand)) setLand('stretch', pinLand as LandPart);
  else if (opts.land && opts.land !== 'soft') setLand('stretch', opts.land);
  landPinned = pinLand === 'soft' || (!!pinLand && (LAND_PARTS as readonly string[]).includes(pinLand));
  if (pinPull) {
    // a pull held that many seconds in, for a capture
    const now = performance.now();
    const p: Pull = { x: Number(pinPull[1]), height: 0, width: 62, seed: 37, born: now, released: Infinity, still: false };
    pulls.push(p);
    const t = Number(pinPull[2]) * 1000;
    const fix = () => {
      const n = performance.now();
      p.height = view().landTopY * 0.64;
      p.born = n - Math.min(t, PULL_UP_MS + PULL_HOLD_MS);
      p.released = t > PULL_UP_MS + PULL_HOLD_MS ? n - (t - PULL_UP_MS - PULL_HOLD_MS) : Infinity;
    };
    // held at that moment: its clock is set back on every frame it is drawn
    const hold = () => {
      if (destroyed) return;
      fix();
      dirty = true;
      kick();
    };
    ready.then(() => {
      hold();
      window.setInterval(hold, 250);
    });
  }

  return {
    ready,
    setInstant(when) {
      if (Number.isFinite(pinT)) return;
      const ms = typeof when === 'string' ? localMs(when) : +when;
      if (!Number.isFinite(ms)) return;
      if (want && Math.abs(ms - want.ms) <= 1000) return;
      if (lapse === null && !run && !want && Math.abs(ms - (opts.drift ? setMs : instant)) <= 1000) return;
      setMs = ms;
      // (a run under way to this very instant goes on)
      if (lapse === null && run && Math.abs(ms - run.to) <= 1000) return;
      // (the fine path, a held instant on screen: the new one is baked a slice a frame behind the scene as it
      // stands, then crosses in; see `want`. The first instant, a still scene and a replay go the old way.)
      if (fine && lapse === null && !run && last && shown && !isStill() && key0.sig) {
        want = { ms, next: 0, sig: '' };
        dirty = true;
        kick();
        return;
      }
      switchFrom();
      syncStill();
      lapse = null;
      run = null;
      instant = ms;
      dirty = true;
      kick();
    },
    runTo(when, seconds = 4.5) {
      if (Number.isFinite(pinT)) return;
      const ms = typeof when === 'string' ? localMs(when) : +when;
      if (!Number.isFinite(ms)) return;
      const ahead = ms - instant;
      // not ahead on the same evening (or the stretch's columns are up, or nothing is drawn yet): a cross-fade
      if (!shown || !visible || isStill() || lapse === 'stretch' || ahead <= 1000 || ahead > 5 * 3600000) return this.setInstant(ms);
      const dur = Math.min(seconds, Math.max(0.9, (ahead / (113 * 60000)) * 4.5)) * 1000;
      if (run && lapse === null && Math.abs(run.to - ms) <= 1000) {
        // already on its way: only ever sooner
        const left = run.ms - (performance.now() - run.start);
        if (left <= dur) return;
      }
      lapse = null;
      want = null;
      run = { from: instant, to: ms, start: performance.now(), ms: dur };
      dirty = true;
      lastNow = 0;
      kick();
    },
    lapse(name) {
      if (name === lapse && !run) return;
      switchFrom();
      syncStill();
      run = null;
      lapse = name;
      clock = 0;
      dirty = true;
      lastNow = 0;
      kick();
    },
    setLand,
    setCalm(slot, rect) {
      const c = calm[slot];
      const now = performance.now();
      const live = shown && !isStill() && visible;
      if (!c) return;
      const want = rect ? 1 : 0;
      if (rect) c.rect = rect;
      if (want !== c.want) {
        c.from = c.k;
        c.want = want;
        c.start = now;
      }
      if (!live) c.k = c.want;
      dirty = true;
      kick();
    },
    setTracker(fn) {
      tracker = fn;
      if (fn) kick();
    },
    wake: () => kick(),
    landInkAt: (x0, x1, shaded) => {
      const L = landLumAt(x0, x1, lastLandLight);
      // (which ink, by the land's own light; which colour of it, by the worst it lies on: calmed columns still run
      // a third lighter and a quarter darker than their broad colour, and under the trees' shade about half as light)
      const which = inkFor(L, L, LAND_DARKS, LAND_LIGHTS);
      const k = which.dark ? inkFor(L * (shaded ? 0.5 : 0.75), 1, LAND_DARKS, LAND_LIGHTS) : inkFor(0, L * 1.35, LAND_DARKS, LAND_LIGHTS);
      return { dark: k.dark, css: k.css, lum: k.lum };
    },
    groundTopAt: (x0, x1) => {
      const v = view();
      let top = -Infinity;
      const a = Math.max(0, Math.min(x0, x1));
      const b = Math.min(cssW, Math.max(x0, x1));
      for (let x = a; x <= b; x += 6) top = Math.max(top, skylineAt(v.yaw + (x / cssW - 0.5) * v.hfov));
      // (the trees' crowns: the band's height above the land's top)
      const trees = v.landTopY - (cssW * stretchData.trees.height) / stretchData.trees.width;
      return Math.min(v.horizonY - top * v.pxPerDegY, trees);
    },
    skyInk: () => lastSky,
    still: isStill,
    pull(x, y) {
      addPull(x, y);
    },
    setStretch(k) {
      const want = clamp01(k);
      if (want === heldWant) return;
      heldFrom = held;
      heldWant = want;
      heldStart = performance.now();
      if (!shown || isStill() || !visible) held = want;
      dirty = true;
      kick();
    },
    setFinder(on) {
      finderOn = on;
      if (!on) hideFinder();
    },
    layout: view,
    peakAt,
    hit: (x, y, target) => {
      const p = pullOn ? groundPoint(x, y, target ?? document.elementFromPoint(x, y)) : null;
      return !!p && !(finderOn && onSummit(p[0], p[1]));
    },
    stats: () => ({ draws, clock, instant, pulls: pulls.length, pulled, lapse, land: landName, inkLand: landInkCss, landL: Math.round(landL * 1000) / 1000, running: !!run, calm: calmN, rects: calm.map((c) => (c.want > 0 || c.k > 0 ? c.rect : null)), inkSky: lastSky.css, skyL: lastSkyL, sunAlt: lastSunAlt, gpuMs, ...(fine ? { fine: { bakes: fineBakes, frameMs: gpuMs, bakeFrameMs, band, keys: [key0.ms, key1.sig ? key1.ms : NaN] as [number, number], mix: fineMix, canvas: [canvas.width, canvas.height] as [number, number], initMs: fineInitMs } } : {}) }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(wakeTimer);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      finderEl?.remove();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
    },
  };
}
