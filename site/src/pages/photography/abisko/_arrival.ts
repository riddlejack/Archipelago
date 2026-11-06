// The Abisko day's arrival, as numbers: when the cloud covers the screen, when the ground turns under it,
// when the cloud has gone, and when the day switches on. Pure functions (no DOM), used by _day.ts and
// asserted across window sizes in site/scripts/abisko-arrival.test.mjs.
//
// Everything is in `a`: viewport heights scrolled since the top of the cloud gap met the bottom of the
// viewport (so the gap's foot, the day's first label, meets the bottom of the viewport at a = gap / 100vh).
//   cover       the near cloud layer covers the whole viewport;
//   swap        the ground turns from night to day under it (room-client.ts; ground.ts takes 6% of the gap);
//   dissolve    the near layer thins away on the day ground, white into white;
//   day on      the cloud has gone: the frost, the flakes, the ice and its title come in together, in one
//               beat, on a clean white screen (Jack, October 2, asked that the ice take cracks only once the flakes have appeared);
//   then the gap's foot comes up: the day's label, and the first row with the rail's map.

/** The gap before the day, in vh (was 138 until October 2: the first row came up under the thinning cloud). */
export const GAP_VH = 185;
/**
 * The ice's title (_Abisko.astro). In the page, this far above the gap's foot, in vh (November 6: it was pinned at
 * the top of the photograph column where the bank moves, and rode the window). At the day's beat (a = 1.86) it is
 * about the middle of a clean white screen; from the lake's chapter link (a = 2.3) near its top. ?call=pinned keeps
 * the old pin, its name on the rail title's line (_day.ts measures the two baselines; CALL_TOP_PX is the fallback).
 */
export const CALL_BOTTOM_VH = 38;
export const CALL_TOP_PX = 27;
/** What dismisses it: the first click or tap on the ice, for good (a quick fade); or scrolling on once it has
 * appeared: this many px from where the scroll came to rest, or, if the scroll that brought it in never
 * rested, this share of a screen past the place it appeared. A scroll counts as at rest after CALL_REST_MS. */
export const CALL_CLICK_MS = 300;
/** Once it is fully shown no scroll dismisses it for this long (Jack, October 2, worried a fast scroll could skip it). It stays in its place meanwhile: until November 5, if the page ran on past its
 * place it was held at the top of the column on a card over the photographs, and Jack: "I don't want it to chase you
 * as you scroll". A click still dismisses it at once; leaving the day takes it as before. */
export const CALL_HOLD_MS = 1800;
export const CALL_SCROLL_MS = 400;
export const CALL_REST_PX = 24;
export const CALL_REST_MS = 180;
export const CALL_RUN = 0.3;
/** Whether a scroll of `d` px since the title's reference point dismisses it (`rested`: the reference is where
 * the scroll came to rest; otherwise where the title appeared, and only scrolling on counts). */
export const callScrolledAway = (d: number, rested: boolean, H: number) => (rested ? Math.abs(d) > CALL_REST_PX : d > CALL_RUN * H);
/** The span of a over which the pinned title is stuck at its place: from the gap's top passing it to the gap's
 * foot reaching its own foot (top and height in px). */
export const callStuck = (gap: number, H: number, top: number, height: number): [number, number] => [1 - top / H, gap + 1 - (top + height) / H];
/** A change of the governor's last tier (moving bank to still, or back) waits until the passage is off
 * screen: a outside (PASSAGE_FROM, PASSAGE_TO). The two banks cover different parts of it. */
export const PASSAGE_FROM = -0.05;
export const PASSAGE_TO = 2.45;

/** below a layer's top line, how far down it is opaque everywhere (heads, valleys and the soft ramp) */
export const OPAQUE = 0.68;
/** a at which a layer rising at r viewports per viewport from c below the gap's top covers the viewport */
export const coverA = (r: number, c: number) => (1 + c + OPAQUE) / r;
/** the ground starts to turn this long after the cover, and takes this share of the gap (ground.ts) */
export const SWAP_LEAD = 0.03;
export const SWAP_SHARE = 0.06;
/** a at which the ground is day, for a gap of `gap` viewport heights */
export const swapEndA = (cover: number, gap: number) => cover + SWAP_LEAD + SWAP_SHARE * gap;

/** The near layer's dissolve: its span of a, and where it starts (never before the ground can take it). */
export const DISSOLVE_SPAN = 0.42;
export const DISSOLVE_START = 1.53;
/**
 * Shares of the span, read from the bank's own pixels (the canvas's alpha over the whole screen, 2000×1220
 * and 1440×900; the shader works in viewport heights, so they hold at every size): every pixel is still
 * opaque at 0.29 of the span, and none is left at 0.76.
 */
export const THIN_FROM = 0.29;
export const GONE_BY = 0.78;
/** The dissolve's start: the ground is day before the first pixel thins. */
export const dissolveStartA = (swapEnd: number) => Math.max(DISSOLVE_START, swapEnd + 0.008 - THIN_FROM * DISSOLVE_SPAN);
/** The day switches on here: the cloud has gone from every pixel of the screen. */
export const dayOnA = (dissolveStart: number) => dissolveStart + GONE_BY * DISSOLVE_SPAN;
/** Scrolling back up, the day stays on this far above dayOnA (no flicker at the line)... */
export const DAY_HYST = 0.015;
/** ...and whatever is still fading is gone, by the scroll alone, this much farther up, before the cloud shows. */
export const DAY_BOUND = 0.05;
/** The day's fade in and out, ms: one beat, not a pop. */
export const DAY_IN_MS = 700;
export const DAY_OUT_MS = 420;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** The near layer's dissolve, 0..1, at a. */
export const dissolveAt = (a: number, dissolveStart: number) => smooth((a - dissolveStart) / DISSOLVE_SPAN);
/** Whether the day is on at a, given whether it was (the latch with its hysteresis). */
export const dayLatch = (a: number, was: boolean, on: number) => (was ? a >= on - DAY_HYST : a >= on);
/** 1 where the day may show, falling to 0 just above the line: nothing of the day is ever under the cloud. */
export const dayBound = (a: number, on: number) => 1 - smooth((on - DAY_HYST - a) / DAY_BOUND);

// --- the day's far end: the dusk ------------------------------------------------------------------------
// The gap after the day turns the ground from day through the blue hour to night with the scroll (ground.ts:
// `t`, the share of day in the ground, 1 until the gap's top passes the middle of the screen). The flakes and
// the frost fade with it to t = 0.5, as they always did. The ice is bounded by the ground itself, as at the
// top (Jack, October 3, asked that the ice stay breakable until the page returns to the aurora below): whole and live while the ground is day, it fades, live
// fractures and all, as the ground leaves day, and has gone before the ground reads as twilight (the room's
// inks turn to night at about t = 0.8), so no dark ice is ever seen over the dusk or the night.
/** The ice is whole down to this share of day in the ground... */
export const ICE_DUSK_FROM = 0.995;
/** ...and gone at this one (a ground of about 0.7 lightness: still pale, no longer white). */
export const ICE_DUSK_GONE = 0.86;
/** The ice's share at the day's far end, 0..1, for the ground's share of day `t` in the dusk gap. */
export const iceDusk = (t: number) => smooth((t - ICE_DUSK_GONE) / (ICE_DUSK_FROM - ICE_DUSK_GONE));

// --- the still bank (reduced motion, phones, the governor's last tier): anchored to the page -----------
/** its near layer's top line, viewport heights below the gap's top; from STILL_OPAQUE down it is solid */
export const STILL_EDGE = 0.14;
export const STILL_OPAQUE = STILL_EDGE + OPAQUE;
/** it thins to nothing over this much (viewport heights) above its foot */
export const STILL_FADE = 0.3;
/** under its solid part a panel of the day ground begins, and fades out over PANEL_FADE at its end */
export const PANEL_TOP = STILL_OPAQUE + 0.05;
export const PANEL_FADE = 0.14;
/**
 * The still bank's places, px below the gap's top, for a gap of gapH px, a viewport of H px and the title's
 * top at callTop px (null: no title). The bank ends in a soft foot a little above the title, never so high
 * that its solid part fails to reach the panel; the panel is clean white ground from under the bank's solid
 * part to past the viewport's bottom at the end of the ground's turn, so the room's ground turns unseen.
 * The ice starts where the foot has thinned to about a third.
 */
export function stillGeometry(gapH: number, H: number, callTop: number | null) {
  const top = callTop ?? gapH - H * 0.6;
  const foot = Math.round(Math.max(H * (STILL_OPAQUE + 0.08 + STILL_FADE), Math.min(top - H * 0.04, gapH - H * 0.2)));
  const cover = STILL_OPAQUE + 1;
  const swapEnd = swapEndA(cover, gapH / Math.max(1, H));
  const panelSolidEnd = Math.max(gapH + H * 0.12, (swapEnd + 0.04) * H);
  return {
    foot,
    /** the bank is solid down to here */
    solidTo: foot - H * STILL_FADE,
    /** a at which the bank covers the viewport's top, and at which the ground has turned */
    cover,
    swapEnd,
    panelTop: H * PANEL_TOP,
    panelSolidEnd,
    panelEnd: panelSolidEnd + H * PANEL_FADE,
    iceTop: foot - H * STILL_FADE * 0.4,
  };
}

/** The whole timeline for a gap of `gap` viewport heights and the near layer's (r, c). */
export function arrival(gap: number, r: number, c: number) {
  const cover = coverA(r, c);
  const swapEnd = swapEndA(cover, gap);
  const dissolveStart = dissolveStartA(swapEnd);
  return {
    cover,
    swapStart: cover + SWAP_LEAD,
    swapEnd,
    dissolveStart,
    /** the first pixel of the bank thins */
    thinFrom: dissolveStart + THIN_FROM * DISSOLVE_SPAN,
    dissolveEnd: dissolveStart + DISSOLVE_SPAN,
    dayOn: dayOnA(dissolveStart),
    /** the gap's foot meets the bottom of the viewport */
    foot: gap,
  };
}
