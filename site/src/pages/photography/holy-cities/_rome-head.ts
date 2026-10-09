// Rome's head, as lines on the page: from the foot of the room's opener (the façade photograph) to the top of Palm
// Sunday's first. Numbers and layout reads only (and one write, as this module loads: the thick frame's track).
// Three modules stand on these lines and must agree to the pixel: the world (_rome-shaft.ts: the sky, the far arm,
// the near balustrade, the fronds' depth), the drawn fronds (_rome-fronds.ts) and the cloud (_rome-cloud.ts).
//
// THE OPEN HEAD (October 9, 2026: Rome is the room's first city and the opener stands on Rome's own sky; the head
// hung from the foot of the Old City's last photograph until then, and covered a join that no longer exists).
// Down the page, as it is now (`open`, the default):
//   oc       the opener photograph ends (its caption's line with it). The sky is painted from the page's top, so the
//            photograph stands on it. No cover: nothing is hidden here any more.
//   c1       the opening's top, a hundredth of a window under the photograph; the wings' first tips a quarter of a
//            window under that
//   c1..tips THE FRAME, as below, with the photograph's foot as its top edge in place of the cover's last blades:
//            sky, the wings down both sides, and at its foot the far arm standing behind the stand's tips. The arm
//            RIDES THE PAGE (October 9, 2026, later; _rome-shaft-glsl.ts farArmAt): its stylobate is six tenths of
//            the way from `tips` to `dense`, so its foot and the square under it are behind fronds from the moment
//            it comes up into the window, and it goes up the window with the stand as the title stands in the sky
//            over it. (It stood in the window, at the eye's level, and for about 1,000 px of scroll its foot was
//            over a third of a window of bare air.) At Jack's window it comes into the window's foot about 850 px
//            down the page and is whole in it from about 1,100, as the title arrives, to the title's end. The
//            opening is what the track leaves over the stand, and never less than the title needs (titleUp): where
//            the page is short of that the stand is stood lower, not the title cut short.
//   tips, dense, rail, first: as below, the stand OPEN.tipsM and OPEN.denseM over the rail (it was 5.0 and 3.7:
//            two windows of fronds between the title and the first photograph).
// At Jack's window the track is 1.6 windows: 0.25 the rail over the first photograph, 0.54 the stand, 0.8 the
// opening.
// ?cover=fronds and ?cover=cloud still build the two covers Jack was to rule between, on the lines below, hung from
// the opener's foot: neither has room in the short track and neither has been looked at since the reorder.
//
// Down the page, with a cover (as it was from the Old City; `oc` is now the opener's foot):
//   oc       the Old City's last photograph ends. Jerusalem's stone runs on under it for about 0.6 of a window and
//            simply ends (its own module's); nothing here depends on more of it than that.
//   fringe   the cover's first tips (or the cloud's first heads) stand in front of that stone
//   c0..cd   THE COVER: the window is wholly fronds (the default) or wholly cloud (?cover=cloud) for every scroll
//            position from c0 to cd less a window: at Jack's window a full window of scroll and a little over. Under
//            it Jerusalem's stone ends and Rome's sky begins.
//   cd..c1   the cover's foot: hanging blades (or the deck's underside in wisps) thinning on the sky
//   c1..tips THE FRAME (October 7, 2026, after Jack: a moving frame round the Vatican, with no dead space at its centre). Sky, with the far arm of the colonnade
//            at the eye's level, and round it fronds: the cover's last blades over it, the stand's tips under it, and
//            down both sides of the window the stand's fronds gone on up to the cover's foot (the wings:
//            _rome-fronds.ts), which keep outside the arm's columns and the title's. So the fronds are one passage:
//            the cover, the frame, the stand. The opening is as tall as its two tenants need and no taller. They
//            ride the page and the arm does not (it stands 190 px tall at the window's middle), so the arm is clear
//            of every blade for the opening's height less those 190 px: at Jack's window about 0.57 of a window of
//            scroll. The title is pinned 90 px down the window and 234 px tall, and stands on clear sky from when
//            the cover's last blade over its own columns is a hand over it to when the stand's highest tip under
//            them is a hand under it. Both ends are _rome-fronds.ts's, measured on the fronds as it built them:
//            over the title's columns the cover's blades end 0.08 of a window above c1 (they are hung so), and
//            under them the stand's highest blade, bent by the gustiest gust and with the fibres of its end,
//            comes to about the `tips` line. At Jack's window the title is up for 0.56 of a window of scroll
//            (0.465 until October 7, 2026, from c1 a hand over it to `tips` a hand under it; the scripted sweep
//            loses a stride to the title's ramp and up to two more to where its strides fall, and read that as
//            0.35 to 0.45). What the window can hold of the cover's blades and the stand's tips at once, over
//            and under the arm, is therefore a window less the opening: about an eighth of it each. The wings
//            are what makes the frame through the rest.
//            THE THICK FRAME (?frame=thick, for Jack to compare with the frame as built; October 7, 2026: fronds along the top and the bottom, framing the Vatican behind). The opening is 0.46 of a window,
//            the stand's crest three times as many fronds and the cover's last third of a window twice as many
//            hanging blades: while the cover's foot still hangs through the window's top third, the stand is a
//            mass across its bottom third, under the arm (at Jack's window, when c1 is 300 px down it). The
//            price is the opening's: the arm is clear of every blade for about 0.3 of a window of scroll, and
//            the title up for 0.32 of one, coming as the stand's tips reach the arm's foot. The page is shorter
//            by the quarter of a window the opening is.
//   tips     the highest tips of the fronds that rise from behind the near balustrade (none stands higher, however
//            the wind takes it, but for the hair fibres of a blade's end, which come to a few pixels either side
//            of it; from a tenth of a window under this line they are many)
//   dense    from here down to the rail they are dense: no sky between them
//   rail     the top of the near balustrade's rail, RAIL_ABOVE of a window over the first photograph
//   first    the top of Palm Sunday's first photograph (the cardinals)
//
// The elevation's size: true (PX_PER_M) at Jack's window. In another window the photographs are another size and the
// page another length; there the elevation is scaled so its steps still meet the "Rome" label seven sections down
// (as _rome-shaft.ts did before), and everything here that is measured in metres scales with it.

import { PX_PER_M } from './_elevator';
import { ORDER, ORDER_HEIGHT } from './_rome-data';

/** The top of the balustrade's rail above the stylobate, metres. */
export const RAIL_M = ORDER.column + ORDER.architrave + ORDER.frieze + ORDER.cornice + ORDER.balustrade;

/** Which frame round the far arm: the frame as built, or the thick one with ?frame=thick (the header, c1..tips).
 *  Chosen once as the page loads, as ?cover=cloud chooses the cover. Jack rules between them. */
const THICK = typeof location !== 'undefined' && new URLSearchParams(location.search).get('frame') === 'thick';

export const HEAD = {
  /** the rail's top above the first photograph's top, windows (300 px at Jack's) */
  railAbove: 0.25,
  /** the fronds are dense from the rail to this height above it, metres (where a saint's head would be, and a little) */
  denseM: 3.7,
  /** their highest tips, metres above the rail (5.6 until October 7, 2026: a few tips stood that high and the sky
   *  under them was open for half a window more than it looked) */
  tipsM: 5.0,
  /** the frame's opening: sky between the cover's last blade and the highest tip, windows (0.75 before the frame). At
   *  Jack's window the far arm is clear in it for 0.57 of a window of scroll and the title up for 0.56 (the thick
   *  frame: about 0.3 and 0.32). */
  skyGap: THICK ? 0.46 : 0.71,
  /** and never less than the title needs to stand on clear sky for this much of a window of scroll (its own height
   *  and a hand over and under it more: in a small window the title is nearly as tall and the window shorter). It
   *  stands about a tenth of a window longer than this asks, since its sky is measured on the fronds themselves. */
  titleUp: THICK ? 0.2 : 0.45,
  /** the stand's crest, and the hanging blades of the cover's last third of a window: this many for each one of
   *  the frame as built */
  crest: THICK ? 3 : 1,
  foot: THICK ? 2 : 1,
  /** the cover's foot: its blades (its wisps) thin over this much, windows */
  footFringe: 0.4,
  /** the cover is whole from this far below the Old City's last photograph, windows (Jerusalem's stone ends at 0.6) */
  coverTop: 0.5,
  /** and its first tips stand this far below that photograph, windows (nothing drawn touches a photograph) */
  fringeTop: 0.07,
} as const;

/** The open head's own numbers (the default since October 9, 2026). */
export const OPEN = {
  /** the opening's top under the opener photograph's foot, windows */
  top: 0.01,
  /** the wings' line under the opening's top, windows: their highest tips stand 0.13 of a window under it
   *  (_rome-fronds.ts wing()). 0.1 until the head was the room's first screen: the sky under the opener's foot was
   *  empty for a quarter of a window. */
  wings: 0.03,
  /** the stand's highest tips and its dense top, metres above the rail (5.0 and 3.7 with a cover: HEAD) */
  tipsM: 1.55,
  denseM: 0.95,
} as const;

/** The palms track's length at Jack's window (2000 x 1200), windows: from the opener's foot to Palm Sunday's first
 *  photograph (the track is all there is between them). 5.55 until October 9, 2026, when the head hung from the Old
 *  City and its cover was whole for a window of scroll. */
export const HEAD_SCREENS = 1.6;
/** The track's height for the page (_HolyCities.astro sets it): HEAD_SCREENS at Jack's window. Part of it is in px
 *  because the title is (234 px tall, and a hand over and under it): a smaller window needs more of itself for the
 *  title to stand on clear sky for half a window of scroll (1.69 windows at 1440 x 900, 1.78 at 1280 x 720). */
const trackCss = (screens: number): string => `calc(${((screens - 0.27) * 100).toFixed(1)}vh + 324px)`;
export const HEAD_TRACK_CSS = trackCss(HEAD_SCREENS);
// (The thick frame's track is shorter by what its opening is, 0.25 of a window: set once, here, before any scene has
// read the page.)
if (THICK && typeof document !== 'undefined') {
  const track = document.querySelector<HTMLElement>('[data-hc-passage="palms"]');
  if (track) track.style.height = trackCss(HEAD_SCREENS - 0.25);
}

/** The far arm's place across the window, in window widths from the window's middle (its lens is in proportion to the
 *  window's width, so it takes the same share of any window): its left end as painted, and how far right the arm is
 *  kept clear of the right wing. Measured on the painted pixels at 2000 x 1200: the arm stands from 418 to about
 *  1800; its last 160 px on the right are behind the right wing, which may come in to 1638 + 28. The frame's wings
 *  keep outside these. (It was [-252, 638] px whatever the window: the left figure was of an arm two builds gone,
 *  and in a narrower window the right wing stood clear of the arm's end.) */
export const ARM_X = [-0.291, 0.319] as const;

export type Cover = 'open' | 'fronds' | 'cloud';
/** What stands over the frame: nothing (`open`, the default since Rome became the room's first city: the opener
 *  photograph's foot is the frame's top), or one of the two covers that came down out of Jerusalem, with
 *  ?cover=fronds or ?cover=cloud. */
export const coverKind = (): Cover => {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cover') : null;
  return q === 'cloud' || q === 'fronds' ? q : 'open';
};

export interface Head {
  vh: number;
  /** the elevation's scale (1: true size) and css px to a metre on the wall plane */
  scale: number;
  m: number;
  /** document px: the opener photograph's foot (the Old City's last photograph's until October 9, 2026) */
  oc: number;
  fringe: number;
  c0: number;
  cd: number;
  c1: number;
  tips: number;
  dense: number;
  rail: number;
  first: number;
  /** the stylobate (the top of the colonnade's three steps) */
  styl: number;
  /** the palms track */
  trackTop: number;
  trackBottom: number;
}

/** An element's box in document px from the layout's own offsets: where it rests, not where a transform shows it (a
 *  row waiting to arrive is drawn 28 px low). */
export function restBox(el: Element | null | undefined): { left: number; top: number; right: number; bottom: number } {
  let x = 0;
  let y = 0;
  const h = el as HTMLElement | null | undefined;
  if (!h) return { left: 0, top: 0, right: 0, bottom: 0 };
  for (let e: HTMLElement | null = h; e; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return { left: x, top: y, right: x + h.offsetWidth, bottom: y + h.offsetHeight };
}

/**
 * The head's lines for the page as laid out now. `skyQ` (?romesky, windows) moves the whole elevation: the sky from
 * the opener's foot to a saint's height over the rail, as that switch always meant. `small`: a phone's page.
 */
export function headLayout(room: HTMLElement, skyQ: number | null = null, small = false): Head {
  const vh = window.innerHeight;
  const sec = (id: string) => room.querySelector<HTMLElement>(`section.visit[id="${id}"]`);
  const span = (id: string): [number, number] => {
    let a = Infinity;
    let b = 0;
    sec(id)?.querySelectorAll('figure[data-photo]').forEach((f) => {
      const r = restBox(f);
      a = Math.min(a, r.top);
      b = Math.max(b, r.bottom);
    });
    return [a, b];
  };
  const track = room.querySelector<HTMLElement>('[data-hc-passage="palms"]');
  const tr = restBox(track);
  // (what the head hangs from: the foot of the opener, its caption's line with it)
  const oc = span('opener')[1] || restBox(sec('opener')).bottom;
  const [firstTop] = span('palm-sunday');
  const first = Number.isFinite(firstTop) ? firstTop : tr.bottom || oc + HEAD_SCREENS * vh;
  let rail = first - HEAD.railAbove * vh;
  // the steps: where the "Rome" label seven sections down would have its middle riser
  const label = sec('rome-street')?.querySelector('.visit__label');
  const [, aprilFoot] = span('april-21');
  let scale = 1;
  for (let i = 0; i < 3; i++) {
    const want = label ? (restBox(label).top + restBox(label).bottom) / 2 - 1.5 * ORDER.stepRise * PX_PER_M * scale : aprilFoot ? aprilFoot + 8 : rail + RAIL_M * PX_PER_M;
    scale = Math.min(small ? 3.2 : 1.3, Math.max(0.35, (want - rail) / (RAIL_M * PX_PER_M)));
  }
  // true size wherever the page allows it within a twelfth: the steps then fall where they fall
  if (Math.abs(scale - 1) < 0.085) scale = 1;
  const m = PX_PER_M * scale;
  let styl = rail + RAIL_M * m;
  if (skyQ !== null) {
    styl = oc + skyQ * vh + ORDER_HEIGHT * m;
    rail = styl - RAIL_M * m;
  }
  const titleH = track?.querySelector<HTMLElement>('[data-hc-title]')?.offsetHeight ?? 0;
  if (coverKind() === 'open') {
    // The open head: the opening runs from just under the opener to the stand's tips, and is never less than the
    // title needs (it is pinned `top` px down the window: it stands clear from when the photograph's foot has gone
    // up past it to when the highest tip is a hand under it). Where the page is short, the stand is stood lower.
    const c1 = oc + OPEN.top * vh;
    const need = Math.max((THICK ? 0.3 : 0) * vh, HEAD.titleUp * vh + titleH + 70);
    const up = Math.max(0.2 * (rail - c1), Math.min(OPEN.tipsM * m, rail - c1 - need));
    const tips = rail - up;
    return {
      vh, scale, m, oc,
      // (no cover: its lines stand at the opening's top. `cd` is only what the wings read, _rome-fronds.ts wing():
      // their highest tips a quarter of a window under the opening's top, so that no blade of them, fanned or swung
      // upright, reaches the line the fronds' canvas is cut at under the opener, oc + 10)
      fringe: oc, c0: c1 + OPEN.wings * vh, cd: c1 + OPEN.wings * vh, c1, tips,
      dense: rail - up * (OPEN.denseM / OPEN.tipsM),
      rail, first, styl,
      trackTop: tr.top, trackBottom: tr.bottom,
    };
  }
  const tips = rail - HEAD.tipsM * m;
  const c1 = tips - Math.max(HEAD.skyGap * vh, HEAD.titleUp * vh + titleH + 70);
  const c0 = oc + HEAD.coverTop * vh;
  // (a page too short for all of it keeps the cover's foot under its head: the sky between gives way first)
  const cd = Math.max(c0 + 0.6 * vh, c1 - HEAD.footFringe * vh);
  return {
    vh, scale, m, oc,
    fringe: oc + HEAD.fringeTop * vh,
    c0, cd,
    c1: Math.max(c1, cd + 0.2 * vh),
    tips,
    dense: rail - HEAD.denseM * m,
    rail, first, styl,
    trackTop: tr.top, trackBottom: tr.bottom,
  };
}
