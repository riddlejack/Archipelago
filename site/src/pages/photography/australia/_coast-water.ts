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

/** Where the dry sand begins, as a share of the sea's height from its top (the water's beach lies at 0.80 to
 *  0.83 of it, the swash and the wet sand just below). The sea is SEA_SCREENS viewport heights tall, read from the
 *  water module (the gap above the coast may be shorter than the sea: the sea's dry foot is then simply cut). */
const DRY = 0.88;
/** The beach: where the water stops covering the screen's foot, as a share of the sea's height. */
const SHORE = 0.8;

export function mountCoastWater(o: { sky: HTMLElement; gap: HTMLElement; record: SwellRecord; reducedMotion: boolean }) {
  const host = document.createElement('div');
  host.className = 'au-water';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none;visibility:hidden;';
  o.sky.appendChild(host);
  // The ground and inks turn once, at the middle of the stretch of the gap where the water covers the whole screen:
  // from the iris at full bleed (the gap's top at the screen's top) to the beach reaching the screen's foot.
  let swapSet = '';
  const setSwap = () => {
    const vhh = window.innerHeight;
    const gh = o.gap.getBoundingClientRect().height || vhh * SEA_SCREENS;
    const from = (0.5 * vhh) / gh;
    const to = (0.5 * vhh - vhh * (1 - SHORE * SEA_SCREENS)) / gh;
    const v = (Math.min(0.9, (from + Math.max(from + 0.05, to)) / 2)).toFixed(3);
    if (v === swapSet) return;
    swapSet = v;
    o.gap.dataset.swap = v;
    window.dispatchEvent(new Event('scroll'));
  };
  setSwap();
  window.addEventListener('resize', setSwap);
  new ResizeObserver(setSwap).observe(o.gap);

  const top = () => o.gap.getBoundingClientRect().top;
  // the library's drawn plan, which the iris opens through (at its dais, the screen's centre): on a wide screen it
  // holds at the centre while the iris opens; on a phone it scrolls on, and the iris begins as its centre passes the
  // screen's centre
  const pin = () => document.querySelector<HTMLElement>('[data-au-slot="library-plan"] .plan__pin') ?? document.querySelector<HTMLElement>('[data-au-slot="library-plan"]');
  /** the gap's top on screen at which the iris starts to open */
  const irisStart = () => {
    const v = vh();
    if (window.innerWidth >= 960) return v / 2;
    const p = pin()?.getBoundingClientRect();
    if (!p || p.height < 10) return v / 2;
    const d = top() - (p.top + p.height / 2);
    return d > 0 ? v / 2 + d : v / 2;
  };
  const vh = () => host.clientHeight || window.innerHeight;
  let water: WaterHandle | null = null;
  let shown = false;
  let lastClip = '';
  let hostDx = 0;
  const ensure = () => {
    if (water) return;
    water = mountWater(host, {
      record: o.record,
      sandGround: SAND_GROUND,
      getPan: () => -top() / ((SEA_SCREENS - 1) * vh()),
      getIris: () => {
        const s0 = irisStart();
        return clamp01((s0 - top()) / s0);
      },
      reducedMotion: o.reducedMotion,
    });
  };

  return {
    /** Every scroll and layer frame: show the canvas while the gap is near, clip it to the gap. */
    frame(st: { vh: number }) {
      const r = o.gap.getBoundingClientRect();
      // shown, and rendering, only while the gap (or the plan above it, where the iris opens) is actually on screen:
      // a clipped-away WebGL canvas still costs a full-screen render every frame
      const pr = pin()?.getBoundingClientRect();
      const reach = pr && pr.bottom > 0 && pr.top < r.top ? Math.min(r.top, pr.top) : r.top;
      const s00 = irisStart();
      const near = reach < st.vh && r.bottom > 0 && r.top < s00 + 2;
      {
        // the water draws its iris at its canvas's centre: the host is widened to the right so that centre is the
        // photo column's (the plan's dais), and cut back to the screen's edge below
        const vw = document.documentElement.clientWidth;
        const dx = Math.max(0, Math.round(r.left + r.width / 2 - vw / 2));
        if (dx !== hostDx) {
          hostDx = dx;
          host.style.right = `${-2 * dx}px`;
          if (water) window.dispatchEvent(new Event('resize'));
        }
      }
      if (near) ensure();
      if (near !== shown) {
        shown = near;
        host.style.visibility = near ? 'visible' : 'hidden';
        water?.setVisible(near);
      }
      if (!near) return;
      // the top edge: the gap's, except while the plan is on screen above it, where the canvas reaches up to the plan's
      // top, so the iris and its halo open whole over the drawing (outside the octagon the water draws only the dark
      // and the lamplight's glow, under the plan); never over the library's rows above the plan
      const p = pin()?.getBoundingClientRect();
      const upTo = p && p.bottom > 0 && p.top < r.top ? p.top : r.top;
      const t = Math.max(0, Math.round(upTo));
      const b = Math.max(0, Math.round(st.vh - r.bottom));
      // the water draws its iris at its canvas's centre: the host is widened to the right so that centre is the photo
      // column's (the plan's dais), and cut back to the screen's edge
      const dx = hostDx;
      // The water's own iris follows a damped spring, which lags a fast reversal by a fraction of a second; the layer's
      // opacity follows the scroll itself over the iris's first opening, so going down or back up the water appears
      // and goes at the same place
      const s0 = irisStart();
      const tgt = clamp01((s0 - r.top) / s0);
      const op = tgt >= 0.14 ? '' : (tgt <= 0 ? 0 : (tgt / 0.14) * (tgt / 0.14) * (3 - 2 * (tgt / 0.14))).toFixed(3);
      if (host.style.opacity !== op) host.style.opacity = op;
      const clip = `inset(${t}px ${2 * dx}px ${b}px 0)`;
      if (clip !== lastClip) {
        lastClip = clip;
        host.style.clipPath = clip;
      }
    },
    /** Whether the rail should be gone now: from the moment the iris starts to open until the dry sand has come up
     *  over the rail's head. A state with a margin each way, so scrolling back and forth at either line does not
     *  flicker; the rail fades between its two states in about 200 ms. */
    railGone(st: { vh: number }, wasGone: boolean): boolean {
      const r = o.gap.getBoundingClientRect();
      const S = SEA_SCREENS * st.vh;
      const dry = r.top + DRY * S; // the dry sand's edge on screen
      const openIris = r.top < st.vh * (wasGone ? 0.52 : 0.48);
      const sandUp = dry < st.vh * (wasGone ? 0.22 : 0.3);
      const below = r.bottom < st.vh * (wasGone ? 0.02 : 0.08) && dry < 0;
      return openIris && !sandUp && !below && r.bottom > 0;
    },
    destroy() {
      water?.destroy();
      host.remove();
    },
  };
}
