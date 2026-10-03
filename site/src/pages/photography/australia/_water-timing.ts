// When the water passage's title shows, as plain functions (no DOM), checked by a Node script across viewport
// sizes (see the coast handover). The title is the first thing seen once the water fills the screen: it comes in
// as the scroll reaches full bleed and the iris itself has all but cleared the corners, holds at full opacity for
// TITLE_HOLD_VH screens of scroll, eases out, and the water goes on alone below it. Since October 3 (Jack: the
// title stayed so long that the water was only seen alone for a moment before the sand) it holds for half the
// scroll it did and leaves on a longer, calmer ease: at full bleed 0.3 screens past the gap's top, it is whole from
// 0.34 to 0.79 and gone at 1.04, with a screen and a half of open water to come before the shallows (the sea's
// length, _australia-passage.ts).
//
// f is screens scrolled since the gap's top met the screen's top (-gapTop / vh); fFull is the f at which the
// scroll reaches full bleed (the iris range's end); irisP is the iris's own followed progress (it lags the scroll
// a little, and on a fast jump by up to MIN_OPEN_S), or null where there is no follower (the scroll target is
// used). shift (screens) moves the whole window later when the iris is still opening as the scroll passes full
// bleed (a fast scroll), so the title still comes in only once the water fills the screen and still holds its
// whole hold; titleShift() carries it from frame to frame.

/** screens of scroll at full opacity */
export const TITLE_HOLD_VH = 0.45;
/** its fade in (ending just after full bleed) and out, screens of scroll */
export const TITLE_IN_VH = 0.12;
export const TITLE_IN_AFTER_VH = 0.04;
export const TITLE_OUT_VH = 0.25;
/** the iris's followed progress over which the title is let in (easeOpen(0.7) is 0.93 of full bleed, easeOpen(0.85) 0.985) */
export const TITLE_GATE: readonly [number, number] = [0.7, 0.85];

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const sm = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** the most the window may wait for a lagging iris: it still ends (by 1.38 screens past the gap's top) over open
 *  water, well before the shallows */
export const TITLE_SHIFT_MAX = 0.34;

export function titleWindow(fFull: number, shift = 0) {
  const in1 = fFull + TITLE_IN_AFTER_VH + Math.min(TITLE_SHIFT_MAX, Math.max(0, shift));
  const in0 = in1 - TITLE_IN_VH;
  const out0 = in1 + TITLE_HOLD_VH;
  const out1 = out0 + TITLE_OUT_VH;
  return { in0, in1, out0, out1 };
}

/** The window's wait for the iris, from the last frame's: none above the window; while the scroll is past the
 *  window's start and the iris has not yet let the title in, the window starts where the scroll is. */
export function titleShift(prev: number, f: number, fFull: number, irisP: number | null): number {
  const base = fFull + TITLE_IN_AFTER_VH;
  if (!Number.isFinite(f) || f < base - TITLE_IN_VH) return 0;
  if (irisP != null && irisP < TITLE_GATE[1]) return Math.min(TITLE_SHIFT_MAX, Math.max(prev, f - base));
  return Math.min(TITLE_SHIFT_MAX, Math.max(0, prev));
}

/** The title's opacity (its --pt-k), 0..1. */
export function titleK(f: number, fFull: number, irisP: number | null, shift = 0): number {
  if (!Number.isFinite(f)) return 0;
  const w = titleWindow(fFull, shift);
  const inK = sm((f - w.in0) / (w.in1 - w.in0));
  const outK = 1 - sm((f - w.out0) / (w.out1 - w.out0));
  const gate = irisP == null ? 1 : sm((irisP - TITLE_GATE[0]) / (TITLE_GATE[1] - TITLE_GATE[0]));
  return Math.min(inK, outK, gate);
}
