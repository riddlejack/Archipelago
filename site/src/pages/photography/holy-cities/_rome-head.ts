// Rome's head, as lines on the page: from the foot of the Old City's last photograph to the top of Palm Sunday's
// first (join-table row 5 and the top of row 6; October 7, 2026). Numbers and layout reads only (and one write, as
// this module loads: the thick frame's track, at HEAD_SCREENS). Three modules stand on these lines and must agree
// to the pixel: the world (_rome-shaft.ts: the sky, the far arm, the near balustrade, the fronds' depth), the drawn
// fronds (_rome-fronds.ts) and the cloud (_rome-cloud.ts).
//
// Down the page:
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

/** The palms track's length, windows: what the lines above come to at Jack's window (2000 x 1200) with the cover
 *  whole for a window of scroll and forty pixels over. _HolyCities.astro sets the track to this. (5.8 before the
 *  frame; less now by the stand's tips, 0.6 m lower, and the opening, 0.04 of a window shorter.) */
export const HEAD_SCREENS = 5.55;
// (The thick frame's track is shorter by what its opening is, 0.25 of a window, so its cover is whole for the same
// window of scroll: set once, here, before any scene has read the page.)
if (THICK && typeof document !== 'undefined') {
  const track = document.querySelector<HTMLElement>('[data-hc-passage="palms"]');
  if (track) track.style.height = `${(HEAD_SCREENS - 0.25) * 100}vh`;
}

/** The far arm's place across the window, px from the window's middle: its left end and its right, as painted (it is
 *  240 m off: neither the window's size nor the elevation's scale moves it by a pixel that matters). Measured on
 *  the painted pixels at 2000 x 1200: 748 to 1638. The frame's wings keep outside it. */
export const ARM_X = [-252, 638] as const;

export type Cover = 'fronds' | 'cloud';
/** Which cover out of Jerusalem: the fronds (the default), or the cloud with ?cover=cloud. Jack rules between them. */
export const coverKind = (): Cover =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('cover') === 'cloud' ? 'cloud' : 'fronds';

export interface Head {
  vh: number;
  /** the elevation's scale (1: true size) and css px to a metre on the wall plane */
  scale: number;
  m: number;
  /** document px */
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
 * the Old City's foot to a saint's height over the rail, as that switch always meant. `small`: a phone's page.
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
  const oc = span('old-city')[1] || restBox(sec('old-city')).bottom;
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
  const tips = rail - HEAD.tipsM * m;
  const titleH = track?.querySelector<HTMLElement>('[data-hc-title]')?.offsetHeight ?? 0;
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
