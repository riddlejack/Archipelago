// The living sea's place in the room (lab/_sand-to-sea-sea.ts, mounted by _sea.ts): where it lies on the page, its
// stretches, the photographs and words it is laid out round, and the one colour per height it paints under the rail's
// words, which the room's ground holds through the two acts (_ground.ts: so the inks computed from the ground are the
// inks for the painted water, the greening hands over to the sea's own top colour, and the ground is the picture if
// WebGL is missing). Measured on layout changes only, never on scroll. DOM reads here; no drawing.
//
// The stretches, down the page from the greening's beach to the foot of the ending:
//   mallorca     from the sea's top: the greening's beach (the sea draws the beach face, the swash and the shallows)
//   lighthouse   from a little above the story's heading to a little below its ledger and the light's line (the lamp
//                is the lighthouse in the stack's photograph, so the beams turn about it, behind the photographs)
//   cinque       on to the foot of the last photograph (DSC_6824); the sun runs from mid-afternoon at #cinque-terre's
//                top to just above the horizon at that foot
//   ending       the screen after the last photograph ([data-sts-sea-end])
import { SEA_FOOT_LIGHTEST, seaGroundAt, type SeaLayout, type SeaRegime } from '../../lab/_sand-to-sea-sea';
import { PASSAGE_SCREENS, SHORE_U, insertOf } from '../../lab/_sand-to-sea-greening';

export type Lab = [number, number, number];
export interface SeaMeasure {
  /** page y of the sea's top and foot */
  top: number;
  bottom: number;
  layout: SeaLayout;
  /** every photograph over the sea (left, top, right, foot; sea px) and the element that brings it in (Room's
   *  [data-arrive-target]: it fades in as it arrives, so the water is drawn under it until it has) */
  photos: { box: [number, number, number, number]; arrive: HTMLElement | null }[];
  /** the ending's heading (page y of its top, its height), and its title's left edge in the window */
  heading: { top: number; height: number; left: number };
}

/** how far above the greening's shoreline the sea's canvas begins, in screens: it paints the beach face from under the
 *  passage's last sand (the passage is whole until SHORE_BEACH[1] + the shoreline's reach above its mean) */
const SEA_ABOVE_SHORE = 0.32;

/** where the lighthouse's lamp is in the composite (shares of its width and height) */
const LAMP = [0.489, 0.388];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function hexLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  const r = lin(((n >> 16) & 255) / 255), g = lin(((n >> 8) & 255) / 255), b = lin((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

let lastTitle: { calm: [number, number, number, number]; heading: SeaMeasure['heading'] } | null = null;

export function measureSea(room: HTMLElement): SeaMeasure | null {
  const mall = room.querySelector<HTMLElement>('section#mallorca');
  const ct = room.querySelector<HTMLElement>('section#cinque-terre');
  const end = room.querySelector<HTMLElement>('[data-sts-sea-end]');
  if (!mall || !ct || !end) return null;
  const Y = window.scrollY;
  // (a row that has not arrived yet is held a few px low by Room's arrival transform: its place is where it will stand)
  const shift = new Map<Element, number>();
  const held = (el: Element) => {
    const a = el.closest('[data-arrive-target]');
    if (!a) return 0;
    let d = shift.get(a);
    if (d === undefined) {
      const t = getComputedStyle(a).transform;
      shift.set(a, (d = t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0));
    }
    return d;
  };
  const box = (el: Element) => {
    const r = el.getBoundingClientRect(), d = held(el);
    return { l: r.left, r: r.right, t: r.top + Y - d, b: r.bottom + Y - d };
  };
  const text = (el: Element) => {
    const rg = document.createRange();
    rg.selectNodeContents(el);
    const r = rg.getBoundingClientRect();
    return { l: r.left, r: r.right, t: r.top + Y, b: r.bottom + Y };
  };
  const view = window.innerHeight;
  const desk = window.matchMedia('(min-width: 960px)').matches;
  // The sea begins on the greening's beach: the passage's ground ends on a beach face and is gone below it, and from
  // there down everything is this canvas: the same sand to the waterline, the swash, the shallows over their bed and
  // the open sea, one water (Jack, October 5: the join had looked pasted on, faded in by opacity alone). Without the passage (no slot): from #mallorca's top, open water.
  const pass = room.querySelector<HTMLElement>('[data-sts-slot="greening"]')?.parentElement ?? null;
  const pb = pass ? box(pass) : null;
  // (less the stretch the page inserts beside the Barcelona rows, _greening.ts, which is above the shore)
  const ins = insertOf(pass);
  const shoreY = pb ? pb.t + (SHORE_U / PASSAGE_SCREENS) * (pb.b - pb.t - ins.px) + ins.px : null;
  const top = shoreY != null ? shoreY - SEA_ABOVE_SHORE * view : box(mall).t;
  const eb = box(end);
  const bottom = eb.b;
  const ctTop = box(ct).t;
  const B = Math.max(60, view * 0.26);
  const head = mall.querySelector('.sts-story-head');
  const ledgers = [...mall.querySelectorAll('.sts-story-ledger, .sts-story-light')];
  const figs = [...ct.querySelectorAll(':scope > .photo, :scope > .row')];
  const lastPhoto = figs.length ? box(figs[figs.length - 1]) : null;
  const endFrom = (lastPhoto ? lastPhoto.b : eb.t) - top;
  const regimes: SeaRegime[] = [];
  if (head && ledgers.length) {
    const from = box(head).t - 0.9 * B - top;
    const to = Math.max(...ledgers.map((l) => box(l).b)) + 0.6 * B - top;
    regimes.push({ from: 0, to: from, kind: 'mallorca' }, { from, to, kind: 'lighthouse' }, { from: to, to: endFrom, kind: 'cinque' });
  } else regimes.push({ from: 0, to: ctTop - top, kind: 'mallorca' }, { from: ctTop - top, to: endFrom, kind: 'cinque' });
  regimes.push({ from: endFrom, to: bottom - top, kind: 'ending' });

  const photos = [...mall.querySelectorAll<HTMLElement>('.photo__frame, video'), ...ct.querySelectorAll<HTMLElement>('.photo__frame, video')]
    .map((el) => ({ b: box(el), arrive: el.closest<HTMLElement>('[data-arrive-target]') }))
    .filter(({ b }) => b.r - b.l > 8 && b.b - b.t > 8)
    .map(({ b, arrive }) => ({ box: [b.l, b.t - top, b.r, b.b - top] as [number, number, number, number], arrive }));
  // the words on the water: the labels, the story's lines, and (on a phone, where they are shown) the photographs' captions
  const calms = [...mall.querySelectorAll(':scope > .visit__label, .sts-story-head, .sts-story-ledger, .sts-story-light, .photo__caption'), ...ct.querySelectorAll(':scope > .visit__label, .photo__caption')]
    .map((el) => {
      const b = text(el), d = held(el);
      // (a caption is clipped to nothing where the rail reads it out instead)
      return { l: b.l, r: b.r, t: b.t - d, b: b.b - d, off: el.matches('.photo__caption') && el.getBoundingClientRect().height < 8 };
    })
    .filter((b) => b.r > b.l && b.b > b.t && !b.off)
    .map((b) => [b.l, b.r, b.t - top, b.b - top] as [number, number, number, number]);
  // the ending's title (while it is held in the window after a fling its place on the page is the last one measured)
  const title = end.querySelector<HTMLElement>('[data-sts-sea-title]');
  const h = title?.querySelector<HTMLElement>('h2');
  if (title && h && !(title.classList.contains('is-held') && lastTitle)) {
    const tb = text(title), hb = box(h);
    lastTitle = { calm: [tb.l, tb.r, tb.t - top, tb.b - top], heading: { top: hb.t, height: hb.b - hb.t, left: box(title).l } };
  }
  const stack = mall.querySelector('.sts-stack__box');
  const sb = stack ? box(stack) : null;
  const layout: SeaLayout = {
    width: document.documentElement.clientWidth,
    left: box(room).l,
    rail: desk ? box(mall).l : 0,
    view,
    length: bottom - top,
    regimes,
    photos: photos.map((p) => p.box),
    calm: lastTitle?.calm,
    calms,
    cinqueSpan: [ctTop - top, endFrom],
    lamp: sb ? [sb.l + LAMP[0] * (sb.r - sb.l), sb.t + LAMP[1] * (sb.b - sb.t) - top] : undefined,
    shore: shoreY != null ? shoreY - top : undefined,
  };
  return { top, bottom, layout, photos, heading: lastTitle?.heading ?? { top: eb.t, height: 0, left: eb.l } };
}

// (the foot's colour changes while the sun goes down, from this, its lightest, to the blue hour: the inks are the ones
// that read on it throughout; _sea.ts lays the colour itself over this)
const FOOT = hexLab(SEA_FOOT_LIGHTEST);
/** The room's ground through the sea, for _ground.ts: a function of page y, null above the sea (and if the page has
 *  no sea). Under the sea's foot (the colophon) the ground is the foot's colour at its lightest. */
export function seaField(room: HTMLElement): ((y: number) => Lab | null) | null {
  if (new URLSearchParams(location.search).get('sea') === 'off') return null;
  const m = measureSea(room);
  if (!m) return null;
  const cache = new Map<number, Lab>();
  return (y: number) => {
    if (y < m.top) return null;
    if (y >= m.bottom - 1) return FOOT;
    const k = Math.round((y - m.top) / 4);
    let c = cache.get(k);
    if (!c) cache.set(k, (c = hexLab(seaGroundAt(k * 4, m.layout))));
    return c;
  };
}
