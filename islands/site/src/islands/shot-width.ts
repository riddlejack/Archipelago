// His photograph's rendition at Enter's cut and the trip's: one rule for the three that ask for it (engine.ts loadShot,
// page/fallback.ts photo, page/trip.ts photoSrc). The least width that covers the window's device pixels (at most 2 a
// CSS px), as before; and the islands' covers' 4096 (the devices audit's call 9, October 29, 2026; lib/content.ts
// CUT_WIDTH), or any width over the usual largest, only where the one under it would draw under ENOUGH rendition px
// per device px: his 2000 x 1200 at 2 and a 4K screen take it (0.75 to 0.83 from the 3200), a window the 3200 already
// nearly covers keeps the 3200 (a 16" MacBook Pro's 3:2 cover at 0.93), and a phone (at most 3004 device px, a 16:9
// cover on 390 x 844) or a small screen, whose need the 3200 or less covers, asks for what it asked for before.

/** The renditions every photograph has (content.json renditions.sizes), where a page does not list its own. */
export const WIDTHS: readonly number[] = [480, 960, 1440, 2200, 3200];
/** The usual largest: a width over it is asked for only by need (below). */
const USUAL = 3200;
/** A width over USUAL is taken only where the one under it would draw under this many rendition px per device px. */
export const ENOUGH = 0.9;

/** The index in `widths` (ascending) of the rendition to ask for, given the device px it must cover. */
export function shotIndex(widths: readonly number[], need: number): number {
  let i = widths.findIndex((w) => w >= need);
  if (i < 0) i = widths.length - 1;
  while (i > 0 && widths[i] > USUAL && widths[i - 1] >= need * ENOUGH) i--;
  return i;
}
