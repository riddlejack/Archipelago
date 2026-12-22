// The water passage in the room (driven by _coast.ts): the sea (pages/lab/_australia-water.ts, built and judged
// on its own lab page) mounted in the room's fixed layer host, over the SEA_SCREENS-tall gap between the library and
// the coast, and the passage's title over it.
//
// The opening. The library's drawn plan holds at the centre of the screen for a screen of scroll (its stage, in
// _LibraryPlan.astro). A tenth of a screen into that hold a point of water-light appears at its dais, and over the
// next 1.3 screens of scroll the eight-sided iris opens from it to full bleed (_australia-passage.ts: the range,
// the follower, the easing and the look, all pure). The water draws the octagon; the same look masks the plan's
// drawing here, so its lines dim softly inside the opening instead of lying across the water, and the plan reads as
// a sheet above the sea. The library fades the plan itself as the iris widens (its own reading of the scroll).
//
// The canvas is clipped to the gap, except while the plan is on screen above it, where it reaches up to the plan's
// top so the octagon opens whole. Its opacity follows the iris's own progress, so it appears with the first point
// and goes as the iris closes, the same both ways. The page's inks switch once, at a point of the gap (data-swap)
// where the water covers the whole screen; the rail goes as the iris opens and comes back once the dry sand has
// covered it, so no text ever stands over the water.
//
// Debug: ?coast=water:off (the gap shows the room's plain ground change instead); the water's own parameters
// (?water=t:12, ?water=scroll:0.5, ?iris=0.4, ?water=still) work through it.
import { mountWater, type SwellRecord, type WaterHandle } from '../../lab/_australia-water';
import { SAND_GROUND } from '../../lab/_australia-water-palette';
import {
  SEA_SCREENS,
  SHORE_FROM_FOOT_VH,
  DRY_FROM_FOOT_VH,
  irisRangeNarrow,
  irisRangeWide,
  irisScrollProgress,
  seaPanPx,
  type IrisLook,
} from '../../lab/_australia-passage';
import { titleK, titleShift } from './_water-timing';

export { SAND_GROUND };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

const planStage = () => document.querySelector<HTMLElement>('[data-au-slot="library-plan"] [data-plan-stage]');
const planPin = () => document.querySelector<HTMLElement>('[data-au-slot="library-plan"] .plan__pin') ?? document.querySelector<HTMLElement>('[data-au-slot="library-plan"]');
const planCanvas = () => document.querySelector<HTMLElement>('[data-au-slot="library-plan"] [data-plan-canvas]');

/** Where the opening runs now, from the page's own rectangles: on a wide screen from the plan's hold (its stage's
 *  top meeting the screen's top), on a narrow one from the plan's centre passing the screen's centre. */
export function passageNow(gap: HTMLElement) {
  const vh = window.innerHeight;
  const top = gap.getBoundingClientRect().top;
  let range: { start: number; span: number };
  if (window.innerWidth >= 960) {
    const stage = planStage();
    const sTop = stage ? stage.getBoundingClientRect().top : NaN;
    range = irisRangeWide(Number.isFinite(sTop) ? top - sTop : 1.1 * vh, vh);
  } else {
    const p = planPin()?.getBoundingClientRect();
    range = irisRangeNarrow(p && p.height > 10 ? top - (p.top + p.height / 2) : 0, vh);
  }
  const target = irisScrollProgress(top, range.start, range.span);
  return { top, vh, range, target, fFull: -(range.start - range.span) / vh };
}

/** The passage's title (_WaterTitle.astro): its one writer. */
export function mountWaterTitle(o: { el: HTMLElement; gap: HTMLElement; irisP: () => number | null }) {
  const el = o.el;
  let shown = '';
  let shift = 0;
  // its lines arrive one after another the first time it is up, unless it is already up at load
  if (o.gap.getBoundingClientRect().top > -0.2 * window.innerHeight) el.dataset.wait = '';
  return {
    update() {
      const g = passageNow(o.gap);
      const p = o.irisP();
      const f = -g.top / g.vh;
      const ip = p == null ? g.target : p;
      shift = titleShift(shift, f, g.fFull, ip);
      const k = titleK(f, g.fFull, ip, shift);
      const s = k.toFixed(3);
      if (s === shown) return;
      shown = s;
      el.style.setProperty('--pt-k', s);
      el.style.visibility = k > 0.002 ? '' : 'hidden';
      if (k > 0.5) el.dataset.live = '';
      else delete el.dataset.live;
      if (k > 0.98 && !('in' in el.dataset)) el.dataset.in = '';
    },
  };
}

// The plan's mask: an octagon the same shape as the water's (half-width MASK_R in a MASK_SIZE image), opaque inside, its
// edge feathered over the inner fifth, at 0.88; composited out of a full field, so the plan shows outside the iris
// and its lines dim to 0.12 inside it. Scaled to the iris each frame, so it softens as it grows, as the rim does.
const MASK_SIZE = 512;
const MASK_R = 200;
let maskUrl: string | null = null;
function octagonMaskUrl(): string | null {
  if (maskUrl) return maskUrl;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = MASK_SIZE;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(MASK_SIZE, MASK_SIZE);
    const h = MASK_SIZE / 2;
    for (let j = 0; j < MASK_SIZE; j++) {
      for (let i = 0; i < MASK_SIZE; i++) {
        const x = Math.abs(i + 0.5 - h), y = Math.abs(j + 0.5 - h);
        const d = Math.max(x, y, (x + y) * Math.SQRT1_2) - MASK_R; // < 0 inside
        const a = 0.88 * (1 - sm((d + 0.2 * MASK_R) / (0.2 * MASK_R)));
        const o = (j * MASK_SIZE + i) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = 0;
        img.data[o + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    maskUrl = c.toDataURL('image/png');
  } catch {
    maskUrl = null;
  }
  return maskUrl;
}

export function mountCoastWater(o: { sky: HTMLElement; gap: HTMLElement; record: SwellRecord; reducedMotion: boolean; onIris?: () => void }) {
  const host = document.createElement('div');
  host.className = 'au-water';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none;visibility:hidden;opacity:0;';
  o.sky.appendChild(host);
  // The ground and inks turn once, at the middle of the stretch where the water covers the whole screen: from full
  // bleed to the beach reaching the screen's foot. data-swap is the screen's middle's place in the gap then.
  let swapSet = '';
  const setSwap = () => {
    const g = passageNow(o.gap);
    const gh = o.gap.getBoundingClientRect().height || g.vh * SEA_SCREENS;
    const full = g.range.start - g.range.span; // the gap's top on screen at full bleed
    const beach = g.vh - (SEA_SCREENS - SHORE_FROM_FOOT_VH) * g.vh; // ... with the beach at the screen's foot
    const mid = (full + beach) / 2;
    const v = Math.min(0.9, Math.max(0.05, (0.5 * g.vh - mid) / gh)).toFixed(3);
    if (v === swapSet) return;
    swapSet = v;
    o.gap.dataset.swap = v;
    window.dispatchEvent(new Event('scroll'));
  };
  setSwap();
  window.addEventListener('resize', setSwap);
  new ResizeObserver(setSwap).observe(o.gap);
  // the mask image, made once, off the critical path
  if ('requestIdleCallback' in window) (window as any).requestIdleCallback(() => octagonMaskUrl(), { timeout: 2000 });
  else setTimeout(octagonMaskUrl, 500);

  let water: WaterHandle | null = null;
  let shown = false;
  let near = false;
  let lastClip = '';
  // the host's opacity as its cssText leaves it: the iris follower starts at the scroll's own progress (a jump, a
  // reload or a restored scroll into the open passage), so the first opacity written can be '' (full), and a lastOp
  // of '' would skip it and leave the sea at 0 (November 3: the film's take had no sea)
  let lastOp = '0';
  let hostDx = 0;
  let masked = false;
  let railSide = false;
  const vhNow = () => host.clientHeight || window.innerHeight;

  const clearMask = (pc: HTMLElement | null) => {
    if (!masked || !pc) return;
    masked = false;
    for (const pre of ['', '-webkit-']) for (const k of ['mask-image', 'mask-size', 'mask-position', 'mask-repeat', 'mask-composite']) pc.style.removeProperty(pre + k);
  };
  /** every frame the water draws: the canvas's opacity, the plan's mask and the title follow the iris as drawn */
  const onIris = (look: IrisLook, size: { W: number; H: number }) => {
    const op = look.p >= 0.06 ? '' : sm(look.p / 0.06).toFixed(3);
    if (op !== lastOp) {
      lastOp = op;
      host.style.opacity = op;
    }
    const pc = planCanvas();
    const pin = planPin()?.getBoundingClientRect();
    const url = maskUrl;
    if (pc && url && look.p > 0 && look.p < 1 && pin && pin.bottom > 0 && pin.top < size.H) {
      const r = pc.getBoundingClientRect();
      const s = (MASK_SIZE * look.a) / MASK_R;
      const px = size.W / 2 - r.left - s / 2, py = size.H / 2 - r.top - s / 2;
      for (const pre of ['', '-webkit-']) {
        if (!masked) {
          pc.style.setProperty(pre + 'mask-image', `url(${url}), linear-gradient(#000, #000)`);
          pc.style.setProperty(pre + 'mask-repeat', 'no-repeat, no-repeat');
        }
        pc.style.setProperty(pre + 'mask-size', `${s.toFixed(1)}px ${s.toFixed(1)}px, 100% 100%`);
        pc.style.setProperty(pre + 'mask-position', `${px.toFixed(1)}px ${py.toFixed(1)}px, 0px 0px`);
      }
      if (!masked) {
        pc.style.setProperty('mask-composite', 'exclude');
        pc.style.setProperty('-webkit-mask-composite', 'xor');
        masked = true;
      }
    } else clearMask(pc);
    // the rail's state turns on the iris's own progress (railGone, with its margin): let the room re-read it when
    // that crosses either line, even with the page at rest
    const side = railSide ? look.p >= 0.2 : look.p >= 0.3;
    if (side !== railSide) {
      railSide = side;
      window.dispatchEvent(new Event('scroll'));
    }
    o.onIris?.();
  };

  const ensure = () => {
    if (water) return;
    water = mountWater(host, {
      record: o.record,
      sandGround: SAND_GROUND,
      getPan: () => {
        const v = vhNow();
        return seaPanPx(o.gap.getBoundingClientRect().top, v) / ((SEA_SCREENS - 1) * v);
      },
      getIris: () => passageNow(o.gap).target,
      onIris,
      reducedMotion: o.reducedMotion,
      visible: false,
      near: false,
    });
  };

  return {
    /** the iris's followed progress (null before the water has mounted) */
    irisP: (): number | null => (water ? water.irisP() : null),
    /** Every scroll and layer frame: show the canvas while the gap is on screen, clip it to the gap. */
    frame(st: { vh: number }) {
      const r = o.gap.getBoundingClientRect();
      const g = passageNow(o.gap);
      // shown, and stepping and drawing, only while the canvas's part of the screen (the gap, or the plan above it, where
      // the iris opens) is on screen and the iris is open or opening: a clipped-away WebGL canvas still costs a full
      // render every frame. Two screens away the water is mounted and prepares itself on idle time (its programs,
      // noise, foam and bathymetry); a screen away its buffers are made and the sea prewarmed, a slice a frame; past two
      // screens away its canvas and scratch buffer are let go (the sea's state is kept).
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
      const pr = planPin()?.getBoundingClientRect();
      const reach = pr && pr.bottom > 0 && pr.top < r.top ? Math.min(r.top, pr.top) : r.top;
      const away = Math.max(0, reach - st.vh, -r.bottom);
      const vis = reach < st.vh && r.bottom > 0 && (g.target > 0 || (water ? water.irisP() > 0 : false));
      if (vis || away < 2 * st.vh) ensure();
      const wantNear = vis || away < (near ? 2 : 1) * st.vh;
      if (water && wantNear !== near) {
        near = wantNear;
        water.setNear(near);
      }
      if (vis !== shown) {
        shown = vis;
        host.style.visibility = vis ? 'visible' : 'hidden';
        water?.setVisible(vis);
        if (!vis) clearMask(planCanvas());
      }
      if (!vis) return;
      // the top edge: the gap's, except while the plan is on screen above it, where the canvas reaches up to the
      // plan's top, so the iris and its halo open whole over the drawing; never over the library's rows above it
      const upTo = pr && pr.bottom > 0 && pr.top < r.top ? pr.top : r.top;
      const t = Math.max(0, Math.round(upTo));
      const b = Math.max(0, Math.round(st.vh - r.bottom));
      const clip = `inset(${t}px ${2 * hostDx}px ${b}px 0)`;
      if (clip !== lastClip) {
        lastClip = clip;
        host.style.clipPath = clip;
      }
      // the opacity, as onIris sets it (from the same progress), for the frames the water does not draw
      {
        const p = water ? water.irisP() : g.target;
        const op = p >= 0.06 ? '' : sm(p / 0.06).toFixed(3);
        if (op !== lastOp) {
          lastOp = op;
          host.style.opacity = op;
        }
      }
    },
    /** Whether the rail should be gone now: from the moment the iris is a quarter open until the dry sand has come
     *  up over the rail's head. A state with a margin each way, so scrolling back and forth at either line does not
     *  flicker; the rail fades between its two states in about 200 ms. */
    railGone(st: { vh: number }, wasGone: boolean): boolean {
      // not while the water is not shown (the passage and the plan off screen): the iris's drawn progress stops where
      // it was when the water stopped drawing, so a fast scroll up out of the open passage left the rail away for good
      if (!shown) return false;
      const r = o.gap.getBoundingClientRect();
      const p = water ? water.irisP() : passageNow(o.gap).target;
      const dry = r.top + (SEA_SCREENS - DRY_FROM_FOOT_VH) * st.vh; // the dry sand's edge on screen
      const openIris = p >= (wasGone ? 0.2 : 0.3);
      const sandUp = dry < st.vh * (wasGone ? 0.22 : 0.3);
      const below = r.bottom < st.vh * (wasGone ? 0.02 : 0.08) && dry < 0;
      return openIris && !sandUp && !below && r.bottom > 0;
    },
    destroy() {
      clearMask(planCanvas());
      water?.destroy();
      host.remove();
    },
  };
}
