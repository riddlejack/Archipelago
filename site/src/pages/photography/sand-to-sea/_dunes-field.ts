// The dune passage's numbers and the two things the room's ground (_ground.ts) asks of it: the ground's colour down
// the dunes slot, and the rail's ink over the scene. The scene itself is _dunes.ts (mounted by _Dunes.astro).
//
// The slot, top to bottom (screens of the window; the slot's top is the foot of DSC_5106). October 5 2026, after Jack's
// review: the scene no longer dims onto the next ground; it scrolls away upward like anything else on the page.
//   LEAD      where the scene's track begins, from the slot's top. It is negative: the scene comes up from behind the
//             foot of DSC_5106 (the photograph stands over it), so the scene's crest follows the photograph by a fifth
//             to a quarter of a screen and no screen is the pale sky tone alone. The ground has turned to the photograph's
//             sky tone by the track's top (over GROUND_LEAD screens above it, beside DSC_5106: the scene's top edge is
//             feathered into it).
//   the scene pins at the window's top while the foot of DSC_5106 is still in the window; it is whole (nothing over
//   it but its own words) from when the photograph has left, at the slot's top, for WHOLE screens of scroll: a short
//   hold, so that it is whole at more than one scroll position (the toy is armed only then, and while it leaves:
//   _dunes.ts, November 6 2026). Then it unpins and goes up with the page for one
//   screen, its foot feathered into the Atlas's ground, and the Atlas's label follows straight under it.
//   FADE_FROM, FADE_LEN and TAIL are 0 (kept because _sand.ts and _ground.ts place the sand by them: the Atlas's
//   ground now begins at the slot's foot).

type Lab = [number, number, number];

export const LEAD = -0.3;
export const GROUND_LEAD = 0.16;
export const FADE_FROM = 0;
export const FADE_LEN = 0;
export const TAIL = 0;
/** The scene is whole (pinned, nothing over it but its own words) for this many screens of scroll. */
export const WHOLE = 0.3;
/** The slot's height in screens: _room.ts DUNES_VH is this times 100 (_Dunes.astro checks that they agree). */
export const SCREENS = Math.max(LEAD, 0) + WHOLE + 1;
/** Where the ground begins to turn to the sky tone, from the slot's top (screens; negative is above it). */
export const GROUND_FROM = Math.min(0, LEAD - GROUND_LEAD);

/** The photograph's sky along its top edge (the mean of DSC_5107's top 3 %), sRGB; and where its left crest begins
 *  (photo v: the first row under the sky anywhere in the left three tenths is 0.431). */
export const SKY_RGB = [223, 229, 225] as const;
export const SKY_V = 0.42;
/** The photograph's shape (lab/_sand-to-sea-ground.ts PHOTO). */
export const PHOTO_AR = 5568 / 3132;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const mixLab = (p: Lab, r: Lab, t: number): Lab => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t];
const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
function rgbToLab([r, g, b]: readonly number[]): Lab {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const SKY_LAB = rgbToLab(SKY_RGB);
/** relative luminance of an OKLab colour */
export function lumOfLab([L, a, b]: Lab): number {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const c = (x: number) => clamp(x, 0, 1);
  return 0.2126 * c(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) + 0.7152 * c(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) + 0.0722 * c(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}

/** The Atlas's ground at the slot's foot, as the room's ground last laid it (what the scene dims to). */
let foot: Lab | null = null;
export const dunesFoot = (): Lab | null => foot;

/**
 * The ground round the dunes slot (page y; the slot from `top` to `bottom`; `vh` the window's height): the desert's
 * sand above (`from`, at GROUND_FROM) turning to the photograph's sky tone by the scene's track's top; under the scene,
 * where it never shows, on to the Atlas's sand (`to`), which it has reached by the slot's foot.
 */
export function dunesLab(y: number, top: number, bottom: number, vh: number, from: Lab, to: Lab): Lab {
  foot = to;
  const a0 = top + GROUND_FROM * vh;
  const a = top + LEAD * vh;
  if (y < a) return mixLab(from, SKY_LAB, smooth((y - a0) / Math.max(1, a - a0)));
  const b = Math.max(a + 1, bottom - (FADE_FROM + 0.1) * vh);
  return mixLab(SKY_LAB, to, smooth((y - a) / (b - a)));
}

/** The rail's ink over the scene: 'black' or 'white' for a pinned rail block whose box (window px) lies over the
 *  scene at this scroll position, from the photograph's own pixels behind it; null where the room's ground decides. */
export type DunesInk = 'black' | 'white' | null;
type InkFn = (top: number, bottom: number, left: number, scrollY: number) => DunesInk;
let inkFn: InkFn | null = null;
export const setDunesRailInk = (fn: InkFn | null): void => {
  inkFn = fn;
};
export const dunesRailInk: InkFn = (top, bottom, left, scrollY) => (inkFn ? inkFn(top, bottom, left, scrollY) : null);
/** What is painted behind a line of the chapter card's words (window px; the card is held to the window) at this
 *  scroll position: the darkest and lightest luminance there, the photograph's own with the scene's feathers over it
 *  where they reach it (_dunes.ts), or null where the scene is not behind it. Finer than dunesRailInk, which allows for
 *  the top feather's sky over the whole block (the rail's blocks stand at the scene's top): the card stands at the
 *  window's foot, under the feather once the scene has come up. */
type RangeFn = (top: number, bottom: number, left: number, right: number, scrollY: number) => [number, number] | null;
let rangeFn: RangeFn | null = null;
export const setDunesCardRange = (fn: RangeFn | null): void => {
  rangeFn = fn;
};
export const dunesCardRange: RangeFn = (top, bottom, left, right, scrollY) => (rangeFn ? rangeFn(top, bottom, left, right, scrollY) : null);
