// The water passage in the room (driven by _coast.ts): the sea (pages/lab/_australia-water.ts, built and judged
// on its own lab page) mounted in the room's fixed layer host, over the 250vh gap between the library and the
// coast. The page simply scrolls over it: the eight-sided iris opens out of the library's black as the library's
// last row leaves (the gap's top passing mid-screen), the page then pans across the sea 1:1, and its foot is the
// coast's sand ground, drawn in exactly the colour the coast section is served on.
//
// The canvas is clipped to the gap, so above the gap the library's own ground shows and below it the coast's
// (both the same colours as the canvas draws there, so a frame's lag in the clip during a fast scroll shows
// nothing). The page's inks switch once, at a point of the gap (data-swap) where the water covers the whole
// screen; the rail fades out as the iris opens and comes back once the dry sand has covered it, so no text ever
// stands over the water.
//
// Debug: ?coast=water:off (the gap shows the room's plain ground change instead); the water's own parameters
// (?water=t:12, ?water=scroll:0.5, ?iris=0.4, ?water=still) work through it.
import { mountWater, SEA_SCREENS, type SwellRecord, type WaterHandle } from '../../lab/_australia-water';
import { SAND_GROUND } from '../../lab/_australia-water-palette';

export { SAND_GROUND };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Where the dry sand begins, as a share of the sea's height from its top (the water's beach lies at 0.80 to
 *  0.83 of it, the swash and the wet sand just below). */
const DRY = 0.88;
/** The share of the gap (its middle's progress) at which the ground and inks turn: the water then covers the
 *  whole screen with a wide margin either side (full bleed from 0.2; the beach reaches the screen's foot after
 *  about 0.58). */
const SWAP = 0.4;

export function mountCoastWater(o: { sky: HTMLElement; gap: HTMLElement; record: SwellRecord; reducedMotion: boolean }) {
  const host = document.createElement('div');
  host.className = 'au-water';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none;visibility:hidden;';
  o.sky.appendChild(host);
  o.gap.dataset.swap = String(SWAP);
  window.dispatchEvent(new Event('scroll'));

  const top = () => o.gap.getBoundingClientRect().top;
  const vh = () => host.clientHeight || window.innerHeight;
  let water: WaterHandle | null = null;
  let shown = false;
  let lastClip = '';
  const ensure = () => {
    if (water) return;
    water = mountWater(host, {
      record: o.record,
      sandGround: SAND_GROUND,
      getPan: () => -top() / ((SEA_SCREENS - 1) * vh()),
      getIris: () => clamp01((vh() / 2 - top()) / (vh() / 2)),
      reducedMotion: o.reducedMotion,
    });
  };

  return {
    /** Every scroll and layer frame: show the canvas while the gap is near, clip it to the gap. */
    frame(st: { vh: number }) {
      const r = o.gap.getBoundingClientRect();
      const near = r.top < st.vh * 1.05 && r.bottom > -st.vh * 0.05;
      if (near) ensure();
      if (near !== shown) {
        shown = near;
        host.style.visibility = near ? 'visible' : 'hidden';
        water?.setVisible(near);
      }
      if (!near) return;
      const t = Math.max(0, Math.round(r.top));
      const b = Math.max(0, Math.round(st.vh - r.bottom));
      const clip = `inset(${t}px 0 ${b}px 0)`;
      if (clip !== lastClip) {
        lastClip = clip;
        host.style.clipPath = clip;
      }
    },
    /** How much of the rail the water hides now (0 none, 1 all): out as the iris opens, back once the dry sand
     *  has covered the screen to well below the rail's head. A target: the rail eases toward it on its own clock. */
    railHide(st: { vh: number }): number {
      const r = o.gap.getBoundingClientRect();
      const S = r.height;
      const irisT = clamp01((st.vh / 2 - r.top) / (st.vh / 2));
      const hideIn = smooth((irisT - 0.08) / 0.3);
      const dry = r.top + DRY * S; // the dry sand's edge on screen
      const back = smooth((st.vh * 0.3 - dry) / (st.vh * 0.25));
      return hideIn * (1 - back);
    },
    destroy() {
      water?.destroy();
      host.remove();
    },
  };
}
