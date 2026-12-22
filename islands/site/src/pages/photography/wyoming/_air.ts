// The air over the river under the rail (site-jjr, November 6, 2026). Over the bar at the river's edge the rail's
// words stood on water over pale cobbles and on the dry cobbles themselves: on the painted pixels under every line
// the darkest and lightest 3% were 0.03 and 0.6 to 0.8 in relative luminance (2000 x 1200 at 2 and 1920 x 1080 at 1,
// page y 1,500 to 2,100), so no ink, light or dark, kept even 2.6:1 there (measured: 1.0 to 2.6:1 for every line), and
// a veil that lifts those darks to the dark ink's 4.5:1 is some 45% white: a pale bar over the river. Jack's rule
// for the rail's ground is no box, scrim or halo (and of the old dark slick under it: "there's a blackout behind
// the rail on the left, and I want to remove that", 2026-10-09-wyoming-room-review:73).
//
// THE AIR, then: a level thickening of the air over the rail's column only, laid on the page over that stretch
// (it moves with the page; nothing is placed from the scroll): what is behind it is seen a little out of focus
// (a backdrop blur, BLUR px), under a breath of the day's pale (VEIL). The blur keeps the ground's own colours, the
// river's blue and the bar's grey, so the column is the same field as beside it; it only takes out the grain, the
// cobbles' dark gaps and the ripples' glints, which is what no ink could stand on. Its right edge thins into the
// gutter before the photographs' column over the last EDGE px, and it fades in above and out below over RAMP px, so
// no edge of it is drawn anywhere. Over it the rail's lines take the dark ink (_page.ts); the trail below holds that
// ink by itself, so the air ends where the trail begins. ?railair=0: none, as before; ?railairBlur= ?railairVeil=.

export interface Air {
  el: HTMLElement;
  /** document px: where it begins to come in, is whole, begins to go, and has gone */
  top: number; full: number; end: number; foot: number;
  /** its strength at document y (0 to 1) */
  cover: (y: number) => number;
  remove: () => void;
}

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function mountAir(o: { from: number; to: number; right: number; parent: HTMLElement; before?: Node | null; blur: number; veil: number; ramp?: number; edge?: number }): Air {
  const RAMP = o.ramp ?? 160, EDGE = o.edge ?? 40;
  const top = o.from - RAMP, foot = o.to + RAMP;
  const el = document.createElement('div');
  el.id = 'wy-air';
  el.setAttribute('aria-hidden', 'true');
  const h = foot - top;
  const v = `linear-gradient(to bottom, transparent, #000 ${RAMP}px, #000 ${h - RAMP}px, transparent)`;
  const x = `linear-gradient(to right, #000 ${o.right - EDGE}px, transparent ${o.right}px)`;
  el.style.cssText = [
    'position:absolute', 'left:0', `top:${top}px`, `width:${o.right}px`, `height:${h}px`, 'pointer-events:none', 'z-index:2',
    `-webkit-backdrop-filter:blur(${o.blur}px)`, `backdrop-filter:blur(${o.blur}px)`, `background:rgba(248, 245, 236, ${o.veil})`,
    `-webkit-mask-image:${x}, ${v}`, '-webkit-mask-composite:source-in', `mask-image:${x}, ${v}`, 'mask-composite:intersect',
  ].join(';');
  o.parent.insertBefore(el, o.before ?? null);
  const cover = (y: number): number => smooth(top, o.from, y) * (1 - smooth(o.to, foot, y));
  return { el, top, full: o.from, end: o.to, foot, cover, remove: () => el.remove() };
}
