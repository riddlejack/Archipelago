// Rome's head, as lines on the page: from the foot of the Old City's last photograph to the top of Palm Sunday's
// first (join-table row 5 and the top of row 6; October 7, 2026). Numbers and layout reads only. Three modules stand
// on these lines and must agree to the pixel: the world (_rome-shaft.ts: the sky, the far arm, the near balustrade,
// the fronds' depth), the drawn fronds (_rome-fronds.ts) and the cloud (_rome-cloud.ts).
//
// Down the page:
//   oc       the Old City's last photograph ends. Jerusalem's stone runs on under it for about 0.6 of a window and
//            simply ends (its own module's); nothing here depends on more of it than that.
//   fringe   the cover's first tips (or the cloud's first heads) stand in front of that stone
//   c0..cd   THE COVER: the window is wholly fronds (the default) or wholly cloud (?cover=cloud) for every scroll
//            position from c0 to cd less a window: at Jack's window a full window of scroll and a little over. Under
//            it Jerusalem's stone ends and Rome's sky begins.
//   cd..c1   the cover's foot: hanging blades (or the deck's underside in wisps) thinning on the sky
//   c1..tips open sky, the far arm of the colonnade at the eye's level; the title stands here
//   tips     the highest tips of the fronds that rise from behind the near balustrade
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

export const HEAD = {
  /** the rail's top above the first photograph's top, windows (300 px at Jack's) */
  railAbove: 0.25,
  /** the fronds are dense from the rail to this height above it, metres (where a saint's head would be, and a little) */
  denseM: 3.7,
  /** their highest tips, metres above the rail */
  tipsM: 5.6,
  /** open sky between the cover's last blade and the highest tip, windows */
  skyGap: 0.75,
  /** the cover's foot: its blades (its wisps) thin over this much, windows */
  footFringe: 0.4,
  /** the cover is whole from this far below the Old City's last photograph, windows (Jerusalem's stone ends at 0.6) */
  coverTop: 0.5,
  /** and its first tips stand this far below that photograph, windows (nothing drawn touches a photograph) */
  fringeTop: 0.07,
} as const;

/** The palms track's length, windows: what the lines above come to at Jack's window (2000 x 1200) with the cover
 *  whole for a window of scroll and forty pixels over. _HolyCities.astro sets the track to this. */
export const HEAD_SCREENS = 5.8;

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
  const c1 = tips - HEAD.skyGap * vh;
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
