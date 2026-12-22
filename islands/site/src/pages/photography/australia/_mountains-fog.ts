// The fog passage between the coast and the Blue Mountains (slot `fog`, the 130vh gap; driven by _mountains.ts).
//
// Under the coast's last photograph (Untitled-10, late light and sea-spray haze) the haze thickens over the sand,
// and a cloud bank of four layers (_mountains-cloud.ts) rises out of it, covers the screen and thins away onto the
// valley: everywhere at once and a little unevenly (its own noise, drifting), the valley showing through ever thinner
// cloud, the last wisps lying low, in the valley's hollows; nothing is cut out of it, it never thins along a line, and
// it is all gone at DIS_END. It is warm white at the coast end and cools to blue-grey toward the mountains. Like the
// Abisko whiteout it is anchored to the page:
// each layer's top line is a fixed function of the scroll, followed with only a short first-order lag (no spring, so
// no overshoot or rebound), and it is the same going down and coming back up; its shapes never rescale with the
// scroll, and it drifts sideways on its own clock. No layer rises above the gap's top line while that line is on
// screen, so nothing of it stands behind the photograph above, and nothing ever clamps its fluffy top flat.
//
// The page's ground and inks turn once, at a fixed place well inside the bank's full cover (the gap's data-swap);
// the rail's text fades as the bank climbs over it (the valley's scene then takes the whole rail away, and gives it
// back with the photographs). The valley's title comes up only once the bank is wholly gone (clearAt, used by
// _mountains-valley.ts): it is never seen over fog.
//
// Reduced motion and phones: a still bank drawn once into the gap and on under the section's head, anchored to the
// page; the ground turns while it covers the screen. Never at the governor's last tier (see stillFor): its straight
// foot over the moving valley was the "solid line layer" Jack saw on October 2.
//
// Debug: ?fog=0.9 scrolls to that point of the passage (viewport heights scrolled since the gap's top met the
// viewport's bottom: 0.5 the bank rising, about 1.52 covered, 1.6 the ground turns and it starts to thin, 2.3
// clear) and holds the follower on the scroll; ?fog=still forces the still bank; ?fog=off leaves it out.
import type { LayerHosts, LayerState } from '../../../components/room/layers';
import { governor, layerDpr, TIER_MAX } from '../../../components/room/governor';
import { CloudBank, type CloudColours, type CloudLayer, type RGB } from './_mountains-cloud';

const RAIL_MIN_W = 960;
const STILL_MAX_W = 768;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const mixRGB = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as RGB;

// --- the bank's light ---------------------------------------------------------------------------------
// The coast end: the white of Untitled-10's spray haze over the warm sand. The mountains end: the fog lying in
// the valley in bluemountainsfog (its lower third, 134 157 182 to 176 188 204), shaded toward the ridges' blue.
const WARM = { day: [246, 241, 232] as RGB, lit: [255, 252, 246] as RGB, shade: [203, 196, 188] as RGB };
const COOL = { day: [176, 189, 204] as RGB, lit: [212, 221, 231] as RGB, shade: [96, 114, 138] as RGB };

// --- the bank's geometry ------------------------------------------------------------------------------
// a: viewport heights scrolled since the gap's top met the viewport's bottom (the gap is 1.3 viewports). Each
// layer's top line is at H * (1 + c - r * a) on screen, and never above the gap's top line.
type Look = Omit<CloudLayer, 'edge' | 'drift' | 'dissolve'>;
// Every layer's start c is at least (r - 1): while the gap's top line is on the screen (a <= 1) no layer's top rises above
// it, so the bank never needs clamping to that line (a clamp cuts the heads flat into a straight edge).
const MOVING: { r: number; c: number; v: number; look: Look }[] = [
  { r: 1.0, c: 0.04, v: 0.004, look: { freq: 0.95, alpha: 0.55, amp: 0.3, depth: 0.5, contrast: 1.0, soft: 0.95, seed: 0.17 } },
  { r: 1.08, c: 0.1, v: 0.0065, look: { freq: 1.4, alpha: 0.72, amp: 0.3, depth: 0.42, contrast: 1.2, soft: 0.8, seed: 0.43 } },
  { r: 1.2, c: 0.22, v: 0.0095, look: { freq: 2.0, alpha: 0.86, amp: 0.28, depth: 0.36, contrast: 1.3, soft: 0.6, seed: 0.71 } },
  { r: 1.36, c: 0.38, v: 0.013, look: { freq: 2.7, alpha: 1, amp: 0.26, depth: 0.3, contrast: 1.35, soft: 0.48, seed: 0.93 } },
];
/** below a layer's top line, how far down it is opaque everywhere (heads, valleys and the soft ramp) */
const OPAQUE = 0.68;
/** a at which the near layer covers the viewport */
export const A_COVER = (1 + MOVING[3].c + OPAQUE) / MOVING[3].r;
/** a at which the ground turns (well inside the cover) */
export const A_SWAP = A_COVER + 0.08;
/** the near layer thins from here (_mountains-cloud.ts, its dissolve 0..1) and is wholly gone at DIS_END */
export const DIS_START = A_SWAP + 0.02;
export const DIS_END = 2.3;
/**
 * Whether the bank has wholly gone from the screen (0..1) at a place in the passage (a): 0 while any of it can be
 * there. The thinning has no line to wait for, so a text the bank passes over (the valley's title, _mountains-valley.ts)
 * waits for all of it. The still bank (reduced motion, phones) runs on 0.4 of a screen under the section's head; it is
 * gone once its foot has passed the top of the screen.
 */
export function clearAt(a: number, still = false): number {
  // (still: the gap is 1.3 screens, so the still bank's foot is at (1 + 1.3 + STILL_RUN - a) screens from the top)
  if (still) return smooth((a - (1 + 1.3 + STILL_RUN - 0.1)) / 0.1);
  return smooth((a - DIS_END) / 0.1);
}
/** how much the last wisps of the thinning cloud lie low on the screen, in the valley's hollows (_mountains-cloud.ts) */
const LOW = 0.6;
/** the near layer's shapes, a little long and flat (stratus), fixed: never rescaled while scrolling */
const FRONT_STRETCH = 1.5;
/** the still bank: layers' top lines in viewport heights below the gap's top; it runs on under the section's head */
const STILL_EDGES = [0.0, 0.02, 0.04, 0.06];
const STILL_LOOK: Look[] = MOVING.map((m) => ({ ...m.look, amp: m.look.amp * 0.35, depth: m.look.depth * 0.35 }));
const STILL_OPAQUE = 0.06 + 0.28;
/** how far (viewport heights) the still bank runs on under the section's head, and its foot's fade */
const STILL_RUN = 0.4;
const STILL_FOOT = 0.2;

export interface FogState {
  /** the bank's place in the passage (a), as followed */
  a: number;
  /** the ground is the mountains' (the bank turned it) */
  dark: boolean;
  /** 0..1, how much of the passage's fog still lies over the head of the mountains section */
  veil: number;
  /** the bank's body colour now */
  body: RGB;
  still: boolean;
  /** the bank covers the whole screen (what is under it need not be drawn) */
  covered: boolean;
}

function readDebug() {
  const q = new URLSearchParams(location.search).get('fog');
  return { at: q && /^-?[\d.]+$/.test(q) ? Number(q) : null, still: q === 'still', off: q === 'off' };
}

export function mountFog(hosts: LayerHosts, first: LayerState, groundRGB: () => RGB) {
  const room = hosts.room;
  const sky = hosts.sky;
  const debug = readDebug();
  const slot = room.querySelector<HTMLElement>('[data-au-slot="fog"]');
  const gapEl = slot?.closest<HTMLElement>('[data-ground-gap]') ?? null;
  if (!sky || !gapEl || debug.off) return null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'au-fog';
  const bank = CloudBank.create(canvas);
  if (!bank) {
    // no WebGL: the room's own blue-hour gap does the change
    return null;
  }
  const gov = governor();
  const state: FogState = { a: -1, dark: false, veil: 0, body: WARM.day, still: false, covered: false };

  let W = 0;
  let H = 0;
  let gapTop = 0;
  let gapH = 0;
  let still = false;
  let stillKey = '';
  let sized = false;
  let dprNow = 0;
  let drawn = false;
  let aS = -1;
  let lastTarget = -1;
  let lastNow = first.now;
  let clock = first.now / 1000;
  let lastKey = '';
  let swapSet = '';
  const docTop = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : 0);
  const geometry = () => {
    gapTop = docTop(gapEl);
    gapH = gapEl.offsetHeight || H * 1.3;
  };
  const aOf = (st: LayerState) => (st.scrollY + st.vh - gapTop) / st.vh;

  // (dis: the clearing, 0..1: the valley is under the thinning cloud then, not the night ground, so the thin parts lose
  // the night's tint early in it, while the cloud is still whole)
  const colours = (k: number, dis = 0): CloudColours => ({
    day: mixRGB(WARM.day, COOL.day, k),
    lit: mixRGB(WARM.lit, COOL.lit, k),
    shade: mixRGB(WARM.shade, COOL.shade, k),
    night: groundRGB(),
    nightK: (0.25 + 0.75 * k) * (1 - smooth(dis / 0.25)),
  });

  // The still bank goes with the still valley (reduced motion, phones: _mountains-valley.ts uses the same rule): it is
  // drawn into the gap with a soft foot that lies over the still valley's top. It is never the governor's answer to slow
  // frames: over the moving valley that foot is a straight line across the ridges, which the clearing never has, and the
  // swap itself would be a pop. At the governor's last tier the moving bank stays, at fewer pixels, with its own clock
  // stopped, drawn only when the scroll moves it (draw).
  const stillFor = (st: LayerState) => st.reducedMotion || st.vw < STILL_MAX_W || debug.still;

  const setSwap = (v: string) => {
    if (v === swapSet) return;
    swapSet = v;
    gapEl.dataset.swap = v;
    // the room reads the gap on its next scroll pass; ask for one now
    window.dispatchEvent(new Event('scroll'));
  };

  const measure = (st: LayerState) => {
    const sizeChanged = st.vw !== W || st.vh !== H;
    W = st.vw;
    H = st.vh;
    const wasStill = still;
    still = stillFor(st);
    state.still = still;
    geometry();
    if (still) {
      if (canvas.parentElement !== gapEl) gapEl.prepend(canvas);
      const tall = gapH + H * STILL_RUN;
      const left = gapEl.getBoundingClientRect().left;
      Object.assign(canvas.style, { position: 'absolute', inset: 'auto', left: `${-left}px`, top: '0', width: `${W}px`, height: `${tall}px`, pointerEvents: 'none', zIndex: '0' });
      const key = `${W}x${gapH}x${H}x${left}`;
      if (stillKey !== key) {
        bank.resize(W, tall, Math.min(2, window.devicePixelRatio || 1));
        // warm at the gap's top, cool where it lies over the mountains: two draws would show a seam, so the
        // still bank takes the middle of the passage's light
        const layers: CloudLayer[] = STILL_EDGES.map((e, i) => ({ ...STILL_LOOK[i], edge: e * H, drift: 0, dissolve: 0 }));
        bank.draw(layers, colours(0.55), H, 7.3, [tall, H * STILL_FOOT]);
        stillKey = key;
      }
      // the ground turns while the still bank covers the screen: the viewport's middle, in the gap's progress
      const aCov = 1 + STILL_OPAQUE + 0.02;
      setSwap(Math.min(0.97, ((aCov + 0.04 - 0.5) * H) / Math.max(1, gapH)).toFixed(4));
    } else {
      if (canvas.parentElement !== sky) sky.appendChild(canvas);
      Object.assign(canvas.style, { position: 'absolute', inset: '0', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '3' });
      if (wasStill || sizeChanged) sized = false;
      stillKey = '';
    }
  };

  // --- the follower: the bank is anchored to the page; aS follows the scroll's a with a short first-order lag (it
  // can never overshoot or rebound), so wheel steps arrive smoothed; far jumps are taken at once ---
  const TAU = 0.06;
  const step = (target: number, dt: number) => {
    if (debug.at !== null || aS < -0.99 || Math.abs(target - aS) > 0.8) {
      aS = target;
      return;
    }
    aS += (target - aS) * (1 - Math.exp(-dt / 1000 / TAU));
  };

  // --- the rail's texts over the passage: they fade as the bank climbs over them, and come back once it has gone (by
  // then the valley's scene has taken the whole rail away, _mountains-valley.ts; this matters for scrolling back up) ---
  let textTouched = new Set<HTMLElement>();
  // (the valley's title, lead and the section's label are the valley's own: _mountains-valley.ts sets them from
  // clearAt and the scene's place, so no text has two writers)
  const texts = () => (st0.vw >= RAIL_MIN_W ? [...room.querySelectorAll<HTMLElement>('.rail__inner > *')] : []);
  let st0 = first;
  const fadeTexts = (st: LayerState, a: number, edgeTop: number) => {
    const active = a > 0 && a < (still ? 1 + gapH / Math.max(1, H) + STILL_RUN + 1.05 : DIS_END + 0.1);
    if (!active) {
      for (const el of textTouched) el.style.removeProperty('opacity');
      textTouched = new Set();
      return;
    }
    for (const el of texts()) {
      const r = el.getBoundingClientRect();
      if (r.height === 0) continue;
      let f: number;
      if (!state.dark) f = 1 - smooth((r.bottom - edgeTop) / (Math.min(r.height, 140) + H * 0.1));
      else if (still) {
        // the still bank's foot, on screen: what is below it is clear
        const foot = gapTop + gapH + H * (STILL_RUN - STILL_FOOT * 0.5) - st.scrollY;
        f = smooth((r.top - foot) / (H * 0.08));
      } else f = clearAt(a);
      if (f >= 0.999) {
        if (textTouched.has(el)) el.style.removeProperty('opacity');
        textTouched.delete(el);
      } else {
        el.style.opacity = f.toFixed(3);
        textTouched.add(el);
      }
    }
  };

  const draw = (st: LayerState) => {
    const a = aS;
    const near = a > -1 && a < DIS_END + 0.6;
    // at most about 2.5 megapixels whatever the window (the cloud is soft; this keeps scrolling over it light), and
    // about 1.2 at the governor's last two tiers
    const cap = gov.tier >= TIER_MAX - 1 ? 1.2e6 : 2.5e6;
    const want = Math.min(layerDpr(gov.tier, Math.min(2, window.devicePixelRatio || 1), 'cloud'), Math.sqrt(cap / Math.max(1, W * H)));
    if (near && (!sized || dprNow !== want)) {
      bank.resize(W, H, want);
      sized = true;
      dprNow = want;
      lastKey = '';
    }
    // (once sized, the canvas keeps its buffer: nothing is reallocated while scrolling; off the passage it is only cleared)
    const on = a > -0.05 && a < DIS_END + 0.05;
    if (!on) {
      if (drawn) bank.clear();
      drawn = false;
      lastKey = '';
      return;
    }
    drawn = true;
    // the bank's own clock (its sideways drift): 30 steps a second at the governor's tier 3, stopped at its last tier
    const t = gov.tier >= TIER_MAX - 1 ? Math.floor(clock * 30) / 30 : clock;
    const gapTopScreen = gapTop - st.scrollY;
    const k = smooth((a - 0.5) / (DIS_START + 0.2 - 0.5));
    // linear, so each step of scroll thins it by about the same amount; 1 (all gone) at DIS_END
    const dis = clamp01((a - DIS_START) / (DIS_END - DIS_START));
    const layers = MOVING.map((m, i): CloudLayer => {
      const edge = H * (1 + m.c - m.r * a);
      const front = i === MOVING.length - 1;
      return {
        ...m.look,
        edge,
        drift: t * m.v * (front ? 1 : 1 + i * 0.1),
        // the near layer thins away; the others are under it by then and go
        dissolve: front ? dis : 0,
        alpha: front || !state.dark ? m.look.alpha : 0,
        stretch: front ? FRONT_STRETCH : 1,
      };
    });
    const haze = { k: 0.6 * smooth(a / 0.55) * (1 - smooth((a - 0.9) / 0.2)), top: gapTopScreen };
    const col = colours(k, dis);
    state.body = col.day;
    // nothing has moved (the clock stopped and the scroll still): the frame on the canvas stands
    const key = `${a.toFixed(5)}|${t.toFixed(4)}|${gapTopScreen.toFixed(1)}|${state.dark}|${col.night.join(',')}|${dprNow}`;
    if (key === lastKey) return;
    lastKey = key;
    bank.draw(layers, col, H, t, [1e6, 1], 0, haze, LOW);
  };

  measure(first);
  window.addEventListener('resize', () => (W = -1), { passive: true });
  window.addEventListener('load', () => (W = -1));
  if ('ResizeObserver' in window) new ResizeObserver(() => (W = -1)).observe(gapEl);

  if (debug.at !== null) {
    const go = () => window.scrollTo({ top: docTop(gapEl) - window.innerHeight + debug.at! * window.innerHeight, behavior: 'instant' as ScrollBehavior });
    go();
    window.addEventListener('load', () => setTimeout(go, 60));
  }

  let tierSeen = gov.tier;
  const frame = (st: LayerState) => {
    st0 = st;
    if (W === -1 || st.vw !== W || st.vh !== H || tierSeen !== gov.tier || still !== stillFor(st)) {
      tierSeen = gov.tier;
      measure(st);
    }
    geometry();
    const dt = Math.min(100, Math.max(0, st.now - lastNow));
    lastNow = st.now;
    if (gov.tier < TIER_MAX) clock += dt / 1000;
    const target = aOf(st);
    lastTarget = target;
    if (still) {
      aS = target;
      state.a = target;
      state.dark = st.ground.t < 0.5 && target > 0.5;
      state.veil = 1 - smooth((target - (1 + STILL_OPAQUE + 0.2)) / 0.5);
      fadeTexts(st, target, gapTop - st.scrollY + H * 0.06);
      return;
    }
    step(target, dt);
    state.a = aS;
    state.covered = aS > A_COVER + 0.03 && aS < DIS_START;
    // the ground turns at a fixed place in the gap, well inside the bank's full cover (as Abisko's whiteout does)
    setSwap(Math.min(0.97, ((A_SWAP - 0.5) * H) / Math.max(1, gapH)).toFixed(4));
    state.dark = st.ground.t < 0.5 && target > 0.5;
    state.veil = 1 - smooth((aS - (DIS_START + 0.12)) / (DIS_END - DIS_START - 0.12));
    draw(st);
    const edgeTop = Math.min(...MOVING.map((m) => H * (1 + m.c - m.r * aS))) + H * 0.06;
    fadeTexts(st, aS, edgeTop);
  };
  return {
    frame,
    state,
    /** the follower is still catching up with the scroll */
    busy: () => !still && Math.abs(aS - lastTarget) > 1e-3,
    /** the passage is near enough the screen to want frames */
    near: (st: LayerState) => {
      const a = aOf(st);
      return (a > -1.2 && a < DIS_END + 0.8) || (aS > -1 && aS < DIS_END + 0.6);
    },
  };
}
