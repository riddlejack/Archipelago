// The fog passage between the coast and the Blue Mountains (slot `fog`, the 130vh gap; driven by _mountains.ts).
//
// Under the coast's last photograph (Untitled-10, late light and sea-spray haze) the haze thickens over the sand,
// and a cloud bank of four layers (_mountains-cloud.ts) rises out of it, covers the screen and thins away onto the
// mountains' dark wet ground, its last layer lying long and flat and lingering low, as valley fog. It is warm white
// at the coast end and cools to blue-grey toward the mountains. Its position follows the scroll through a damped
// spring with a top speed (`aS` below), never the scroll itself, so a fast scroll never jerks it; it drifts sideways
// on its own clock. Nothing of it rises above the gap's top line, so it never stands behind the photograph above.
//
// The page's ground and inks turn once, while the bank covers the whole screen: the gap's data-swap is set from the
// spring's state (not the scroll's), so the ground turns only under full cover; the rail's text, the section's
// label and the valley's caption fade as the bank climbs over them and come back as it thins behind them.
//
// Reduced motion and phones: a still bank drawn once into the gap and on under the section's head, anchored to the
// page; the ground turns while it covers the screen.
//
// Debug: ?fog=0.9 scrolls to that point of the passage (viewport heights scrolled since the gap's top met the
// viewport's bottom: 0.5 the bank rising, about 1.05 covered, 1.11 the ground turns, 1.6 clear) and holds the spring
// on the scroll; ?fog=still forces the still bank; ?fog=off leaves it out.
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
const MOVING: { r: number; c: number; v: number; look: Look }[] = [
  { r: 1.15, c: 0.1, v: 0.004, look: { freq: 0.95, alpha: 0.55, amp: 0.3, depth: 0.5, contrast: 1.0, soft: 0.95, seed: 0.17 } },
  { r: 1.35, c: 0.18, v: 0.0065, look: { freq: 1.4, alpha: 0.72, amp: 0.3, depth: 0.42, contrast: 1.2, soft: 0.8, seed: 0.43 } },
  { r: 1.62, c: 0.28, v: 0.0095, look: { freq: 2.0, alpha: 0.86, amp: 0.28, depth: 0.36, contrast: 1.3, soft: 0.6, seed: 0.71 } },
  { r: 2.0, c: 0.4, v: 0.013, look: { freq: 2.7, alpha: 1, amp: 0.26, depth: 0.3, contrast: 1.35, soft: 0.48, seed: 0.93 } },
];
/** below a layer's top line, how far down it is opaque everywhere (heads, valleys and the soft ramp) */
const OPAQUE = 0.68;
/** Above the gap's top line the bank may rise only once that line has left the screen (nothing then stands behind
 * it), and then quickly: LIFT viewport heights for each viewport height the line is above the screen. */
const LIFT = 6;
const topLimit = (gapTopScreen: number, H: number) => gapTopScreen + H * 0.04 - Math.max(0, -gapTopScreen) * LIFT;
/** a at which the near layer covers the viewport (free of the gap's line, and the line far enough off screen) */
export const A_COVER = Math.max((1 + MOVING[3].c + OPAQUE) / MOVING[3].r, 1 + (OPAQUE + 0.04) / (1 + LIFT));
/** a at which the ground turns (inside the cover) */
export const A_SWAP = A_COVER + 0.07;
/** the near layer thins from here, the top of the screen first, to clear at DIS_END */
const DIS_START = A_SWAP + 0.03;
const DIS_END = 1.92;
/** the still bank: layers' top lines in viewport heights below the gap's top; it runs on under the section's head */
const STILL_EDGES = [0.0, 0.02, 0.04, 0.06];
const STILL_LOOK: Look[] = MOVING.map((m) => ({ ...m.look, amp: m.look.amp * 0.35, depth: m.look.depth * 0.35 }));
const STILL_OPAQUE = 0.06 + 0.28;
/** how far (viewport heights) the still bank runs on under the section's head, and its foot's fade */
const STILL_RUN = 0.4;
const STILL_FOOT = 0.2;

export interface FogState {
  /** the spring's place in the passage (a) */
  a: number;
  /** the ground is the mountains' (the bank turned it) */
  dark: boolean;
  /** 0..1, how much of the passage's fog still lies over the head of the mountains section */
  veil: number;
  /** the bank's body colour now */
  body: RGB;
  still: boolean;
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
  const state: FogState = { a: -1, dark: false, veil: 0, body: WARM.day, still: false };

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
  /** the spring was set rather than moved (a load, a jump, a pinned debug state): the ground takes its side at once */
  let jumped = false;
  let vS = 0;
  let lastNow = first.now;
  let swapSet = '';
  const docTop = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : 0);
  const geometry = () => {
    gapTop = docTop(gapEl);
    gapH = gapEl.offsetHeight || H * 1.3;
  };
  const aOf = (st: LayerState) => (st.scrollY + st.vh - gapTop) / st.vh;

  const colours = (k: number): CloudColours => ({
    day: mixRGB(WARM.day, COOL.day, k),
    lit: mixRGB(WARM.lit, COOL.lit, k),
    shade: mixRGB(WARM.shade, COOL.shade, k),
    night: groundRGB(),
    nightK: 0.25 + 0.75 * k,
  });

  const setSwap = (v: string) => {
    if (v === swapSet) return;
    swapSet = v;
    gapEl.dataset.swap = v;
    // the room reads the gap on its next scroll pass; ask for one now (the spring may move with no scroll)
    window.dispatchEvent(new Event('scroll'));
  };

  const measure = (st: LayerState) => {
    const sizeChanged = st.vw !== W || st.vh !== H;
    W = st.vw;
    H = st.vh;
    const wasStill = still;
    still = st.reducedMotion || st.vw < STILL_MAX_W || debug.still || gov.tier >= TIER_MAX;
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

  // --- the spring: aS follows the scroll's a, critically damped, with a top speed ---
  const OMEGA = 7.5;
  const VMAX = 2.4;
  const step = (target: number, dt: number) => {
    if (debug.at !== null) {
      aS = target;
      vS = 0;
      jumped = true;
      return;
    }
    // far from the passage (a jump by a link, a reload) there is nothing to animate through
    const inside = (x: number) => x > -0.6 && x < DIS_END + 0.6;
    if (aS < -0.99 || (!inside(target) && !inside(aS)) || Math.abs(target - aS) > 2.5) {
      aS = target;
      vS = 0;
      jumped = true;
      return;
    }
    let t = dt / 1000;
    while (t > 0) {
      const h = Math.min(t, 1 / 120);
      const acc = -OMEGA * OMEGA * (aS - target) - 2 * OMEGA * vS;
      // the top speed rises when the spring falls far behind, so it never lags by more than about half a screen
      const vm = VMAX + 4 * Math.max(0, Math.abs(aS - target) - 0.35);
      vS = Math.max(-vm, Math.min(vm, vS + acc * h));
      aS += vS * h;
      t -= h;
    }
  };

  // --- the texts over the passage: they fade as the bank climbs over them and come back as it thins ---
  let textTouched = new Set<HTMLElement>();
  const texts = () => [
    ...(st0.vw >= RAIL_MIN_W ? [...room.querySelectorAll<HTMLElement>('.rail__inner > *')] : []),
    ...room.querySelectorAll<HTMLElement>('#mountains > .visit__label, [data-valley-cap]'),
  ];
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
      else {
        // the fog thins from the top of the screen first and lingers low
        const y = clamp01((r.top + r.height / 2) / H);
        if (still) {
          // the still bank's foot, on screen: what is below it is clear
          const foot = gapTop + gapH + H * (STILL_RUN - STILL_FOOT * 0.5) - st.scrollY;
          f = smooth((r.top - foot) / (H * 0.08));
        } else f = smooth((a - (DIS_START + 0.18 + 0.32 * y)) / 0.16);
      }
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
    const want = layerDpr(gov.tier, Math.min(2, window.devicePixelRatio || 1), 'cloud');
    if (near && (!sized || dprNow !== want)) {
      bank.resize(W, H, want);
      sized = true;
      dprNow = want;
    } else if (!near && sized) {
      bank.resize(1, 1, 1);
      sized = false;
    }
    const on = a > -0.05 && a < DIS_END + 0.05;
    if (!on) {
      if (drawn) bank.clear();
      drawn = false;
      return;
    }
    drawn = true;
    const t = st.now / 1000;
    // the gap's line where the page has it, or where the spring has it if that is higher (scrolling back up fast):
    // so the bank's cover is always the spring's own
    const gapTopScreen = Math.min(gapTop - st.scrollY, st.vh * (1 - a));
    const k = smooth((a - 0.5) / (DIS_START + 0.2 - 0.5));
    const dis = smooth((a - DIS_START) / (DIS_END - DIS_START));
    const layers = MOVING.map((m, i): CloudLayer => {
      const edge = Math.max(H * (1 + m.c - m.r * a), topLimit(gapTopScreen, H));
      const front = i === MOVING.length - 1;
      return {
        ...m.look,
        edge,
        drift: t * m.v * (front ? 1 : 1 + i * 0.1),
        // the near layer thins into long, low strata; the others are under it by then and go
        dissolve: front ? dis * 1.45 : 0,
        alpha: front || !state.dark ? m.look.alpha : 0,
        stretch: front ? 1 + 2.6 * dis : 1,
      };
    });
    const haze = { k: 0.6 * smooth(a / 0.55) * (1 - smooth((a - 0.9) / 0.2)), top: gapTopScreen };
    bank.draw(layers, colours(k), H, t, [1e6, 1], 0, haze, 1.05);
    state.body = colours(k).day;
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
    if (W === -1 || st.vw !== W || st.vh !== H || tierSeen !== gov.tier || still !== (st.reducedMotion || st.vw < STILL_MAX_W || debug.still || gov.tier >= TIER_MAX)) {
      tierSeen = gov.tier;
      measure(st);
    }
    geometry();
    const dt = Math.min(100, Math.max(0, st.now - lastNow));
    lastNow = st.now;
    const target = aOf(st);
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
    // the ground's side follows the spring, and turns only while the bank covers the whole screen (the spring's
    // layers, and the gap's line far enough off screen for the scroll as it is now)
    const want = aS > A_SWAP;
    const covered = aS >= A_COVER && aS < DIS_START;
    const far = Math.abs(aS - A_SWAP) > 0.6;
    if (want !== state.dark && (covered || far || jumped)) state.dark = want;
    jumped = false;
    setSwap(state.dark ? '-1' : '2');
    state.veil = 1 - smooth((aS - (DIS_START + 0.12)) / (DIS_END - DIS_START - 0.12));
    draw(st);
    const edgeTop = Math.min(...MOVING.map((m) => Math.max(H * (1 + m.c - m.r * aS), topLimit(Math.min(gapTop - st.scrollY, H * (1 - aS)), H)))) + H * 0.06;
    fadeTexts(st, aS, edgeTop);
  };
  return {
    frame,
    state,
    /** the spring is still moving toward the scroll */
    busy: () => !still && (Math.abs(vS) > 1e-3 || Math.abs(aS - state.a) > 1e-3),
    /** the passage is near enough the screen to want frames */
    near: (st: LayerState) => {
      const a = aOf(st);
      return (a > -1.2 && a < DIS_END + 0.8) || (aS > -1 && aS < DIS_END + 0.6);
    },
  };
}
