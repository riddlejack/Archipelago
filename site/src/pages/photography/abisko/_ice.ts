// The ice under the pointer (Abisko: the white ground from where the cloud clears, through the ice-fishing
// and lake-by-afternoon sub-sections, to the dogs' label). Jack, October 1, asked for cracks to grow slowly wherever the pointer rests and for a click to crack the ice black, like his photograph beside the trout; and after the first version: it must work
// above and between the photographs, never white out the ground near text, and the cracks must interact,
// look three-dimensional and look like real black ice. And October 2: it must work anywhere on the white
// ground once the cloud has gone, not only from the ice-fishing label down.
//
// Everything on the page there that is not a photograph, a clip, a link or a control is ice: the gutters
// between photographs, the space above and beside the rows, around the story text, and the rail's ground.
// The range runs up through the cloud gap to its top, so nothing is ever cut along a line; what bounds the
// ice at the top is the state the day layer passes each frame (_day.ts, iceGround): the day's one signal,
// the same number the flakes and the frost are drawn with, so the ice is live, at full strength, exactly
// while they are on screen. While the bank is on screen the ice is neither started nor shown.
// Its title, "Click the ice" (in the gap, _Abisko.astro), is text like any other: a click on it is a click
// on the ice; its sentence gets the veil, its name a halo round the letters.
// One pointer listener for the window; whether a point is ice is a hit test against the photographs' and
// controls' rectangles (read once per layout), not against the element under the pointer, so headings and
// paragraphs that run the column's full width no longer hide the ice around them.
//
// - Dwell: a pointer resting on the ice (under DWELL_SPEED px/s for DWELL_MS, not on the words themselves)
//   feeds a fracture for as long as it stays within NEAR_PX: primaries one after another, longer runs, then
//   secondaries, hairlines, feathering across the planes, a deeper sheet, and a slowly clearing window of
//   black ice. A nine-second dwell is visibly richer than a three-second one.
// - A slow drag (DWELL_SPEED to TRAIL_SPEED px/s) pulls a wandering crack that stops on the cracks it meets
//   and begins again beyond them.
// - A click or a tap (anywhere on the ice, text included, never on a photograph or a control) is an impact:
//   black ice opens under it and a fracture runs out through the network.
// - The fracture model is _ice/network.ts (one shared network: propagation, arrest and joining, stress
//   memory); the drawing is _ice/paint.ts (document-anchored tiles behind the page, windows of black ice,
//   healing by frost, the veil under text).
// - Reduced motion and the governor's still tier: a click or tap draws the finished fracture at once (it
//   still meets the cracks already there) and the whole ice fades by CSS; no growth, no frames needed.
//   Phones keep the growth (taps only; no hover).
//
// Debug (each scrolls there and runs the ice deterministically for t seconds, then holds):
//   ?ice=dwell:9      a nine-second dwell (default 3)
//   ?ice=click:1.2    t seconds after a click (default 1.2; click:18 shows healing)
//   ?ice=ring:6.5     eight clicks in a ring, 0.55 s apart, t seconds after the first (default 6.5)
//   ?ice=gutter:2     a click in the gutter between the first two photographs of the ice-fishing row
//   ?ice=text:2       a click beside the end of the lake story's paragraph
//   ?ice=trail        a dragged crack
//   each takes @x,y for the point (x on the screen, y below the top of the lake story); ?ice=off leaves the
//   feature out; ?iceperf collects the ice's time per frame in window.__icePerf.
import type { LayerState } from '../../../components/room/layers';
import { governor, TIER_MAX } from '../../../components/room/governor';
import { Network, type Group } from './_ice/network';
import { Painter } from './_ice/paint';
import { noiseTex, grainCanvas } from './_ice/noise';

/** the ice takes clicks and the pointer while its opacity is above this (the flakes and the frost are drawn
 * above the same number in _day.ts: snow on screen means live ice) */
const LIVE = 0.01;
const DWELL_MS = 380;
const DWELL_SPEED = 28;
const TRAIL_SPEED = 240;
const NEAR_PX = 46;

const INTERACTIVE =
  'a, button, summary, input, select, textarea, label, video, img, picture, [role="slider"], [tabindex], [data-viewer], [data-map], [data-instrument], [data-clip], figure.rmap, dialog';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  k?: number;
}
const inside = (x: number, y: number, r: Rect, pad = 0) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

export interface IceDebug {
  mode: 'dwell' | 'click' | 'trail' | 'ring' | 'gutter' | 'text';
  t: number;
  at: { x: number; y: number } | null;
}
const DEFAULT_T: Record<IceDebug['mode'], number> = { dwell: 3, click: 1.2, trail: 0.5, ring: 6.5, gutter: 2, text: 2 };
export function readIceDebug(): IceDebug | null | 'off' {
  const v = new URLSearchParams(location.search).get('ice');
  if (!v) return null;
  if (v === 'off') return 'off';
  const m = /^(dwell|click|trail|ring|gutter|text)(?::([\d.]+))?(?:@(-?[\d.]+),(-?[\d.]+))?$/.exec(v);
  if (!m) return null;
  const mode = m[1] as IceDebug['mode'];
  return { mode, t: m[2] ? Number(m[2]) : DEFAULT_T[mode], at: m[3] ? { x: Number(m[3]), y: Number(m[4]) } : null };
}

/** Merge a range's line boxes into one rectangle per line. */
function lineRects(el: Element, range: Range, y0: number): Rect[] {
  range.selectNodeContents(el);
  // the veil over black ice: dark ink needs less than muted ink for 4.5:1
  const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(el).color);
  const lum = m ? (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255 : 0.3;
  const k = lum < 0.16 ? 0.62 : 0.86;
  const out: Rect[] = [];
  for (const r of range.getClientRects()) {
    if (r.width < 1 || r.height < 1) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - (r.top + y0)) < 3 && Math.abs(last.h - r.height) < 6 && r.left - (last.x + last.w) < 14) {
      const x1 = Math.max(last.x + last.w, r.right);
      last.x = Math.min(last.x, r.left);
      last.w = x1 - last.x;
      last.h = Math.max(last.h, r.height);
      continue;
    }
    out.push({ x: r.left, y: r.top + y0, w: r.width, h: r.height, k });
  }
  return out;
}

/**
 * Mount the ice. Returns frame(st, k, still, top) for every frame while the day section is near, and
 * measure() for layout changes. `k` is the day's signal, 0..1 (the ice's opacity; it is live while k is
 * above LIVE); `top` a document y above which a page-anchored bank still lies (the still bank's foot;
 * -Infinity when the bank moves). `lakeIds` are the photographs of the sub-sections (they bound the ice
 * below). `onFracture` is told of every fracture the visitor starts (the title leaves after the first).
 * Also returned: inRange(st), whether any of the ice's range is on screen; clipTop(y), a document y
 * above which nothing of the ice is drawn (null: none); railText(f), how far the rail's words are there;
 * retext(), for when the pinned title comes or goes.
 */
export function mountIce(room: HTMLElement, sky: HTMLElement, lakeIds: Set<string>, debug: IceDebug | null, onFracture?: (kind: 'click' | 'dwell' | 'trail') => void) {
  const gov = governor();
  const net = new Network();
  const painter = new Painter(room, sky);
  if (debug) net.seedClock = () => 0;
  // the noise the black ice and the healing frost use, built while the browser is idle
  const warm = () => {
    noiseTex();
    grainCanvas();
  };
  if ('requestIdleCallback' in window) (window as Window & { requestIdleCallback: (f: () => void) => number }).requestIdleCallback(warm);
  else setTimeout(warm, 600);

  // --- layout, read once per layout change ---
  let zone = { top: 0, bottom: -1 };
  /** no ice starts above this document y (frame's `top`) */
  let coverTop = -Infinity;
  let blockCol: Rect[] = []; // photographs, clips, links and controls (document px)
  let blockRail: Rect[] = []; // the rail's links, controls and map (viewport px: the rail is pinned)
  let words: Rect[] = []; // lines of text in the column (document px)
  let railWords: Rect[] = []; // lines of text in the rail (viewport px)
  let storyTop = 0;
  let storyLine: Rect | null = null;
  let gutter: { x: number; y: number } | null = null;
  let W = 0;
  let H = 0;
  let geo = '';
  let S = 1;
  const measure = () => {
    const y = window.scrollY;
    const day = room.querySelector<HTMLElement>('#day');
    W = window.innerWidth;
    H = window.innerHeight;
    if (!day) return;
    const labels = [...day.children].filter((k) => (k as HTMLElement).matches('.visit__label--sub')) as HTMLElement[];
    const lakeEls = [...day.querySelectorAll<HTMLElement>('[data-photo]')].filter((f) => lakeIds.has(f.dataset.photo ?? ''));
    if (!labels.length || !lakeEls.length) return;
    const first = labels[0].getBoundingClientRect();
    const dogs = labels.find((l) => /dogs/i.test(l.textContent ?? ''));
    const lastLake = lakeEls[lakeEls.length - 1].getBoundingClientRect();
    // from the top of the cloud gap before the day (all of the white ground above the first rows lies in
    // it; where in it the ice may be is the state's to say, see frame) to the dogs' label
    const gap = day.previousElementSibling?.matches('[data-ground-gap]') ? day.previousElementSibling : null;
    const top = gap ? gap.getBoundingClientRect().top : first.top - 60;
    zone = { top: Math.round(top + y), bottom: Math.round((dogs ? dogs.getBoundingClientRect().top : lastLake.bottom + 80) + y - 10) };
    const width = document.documentElement.clientWidth || W;
    S = Math.min(1.3, Math.max(0.7, width / 1440));
    const key = `${zone.top}:${zone.bottom}:${width}`;
    if (key !== geo) {
      geo = key;
      net.setBounds(0, zone.top, width, zone.bottom, S);
      painter.layout(0, zone.top, width, zone.bottom - zone.top, S);
    }
    const near = (r: DOMRect) => r.width > 0 && r.bottom + y > zone.top - 40 && r.top + y < zone.bottom + 40;
    blockCol = [];
    for (const el of day.querySelectorAll<HTMLElement>('figure[data-photo] img, figure[data-photo] video, [data-clip], a, button, summary, [tabindex], input, select, textarea, [role="slider"]')) {
      const r = el.getBoundingClientRect();
      if (near(r)) blockCol.push({ x: r.left, y: r.top + y, w: r.width, h: r.height });
    }
    const range = document.createRange();
    words = [];
    for (const el of day.querySelectorAll<HTMLElement>('h2, h3, h4, p, li, dt, dd, summary, figcaption, .lline__line')) {
      if (el.closest('figure[data-photo]') && getComputedStyle(el).position === 'absolute') continue;
      const r = el.getBoundingClientRect();
      if (!near(r)) continue;
      words.push(...lineRects(el, range, y));
    }
    // the ice's title in the gap, while it is shown and in the page (the still layout): its sentence takes
    // the veil like any text; its name carries a halo of the ground's colour round its own letters instead
    // (_Abisko.astro). Pinned, its lines are measured with the rail's, in viewport px (measureRail).
    for (const el of gap?.querySelectorAll<HTMLElement>('[data-ice-call][data-on][data-still] p') ?? []) words.push(...lineRects(el, range, y));
    const story = day.querySelector<HTMLElement>('[id^="story-abisko-lake"], .story');
    storyTop = story ? story.getBoundingClientRect().top + y : zone.top + 400;
    const para = [...(story?.querySelectorAll<HTMLElement>('.story-text p') ?? [])].find((p) => !p.hasAttribute('data-draft-badge')) ?? story?.querySelector('p') ?? null;
    const pl = para ? lineRects(para, range, y) : [];
    storyLine = pl.length ? pl[pl.length - 1] : null;
    // the first gutter between two photographs side by side
    gutter = null;
    const imgs = lakeEls
      .map((f) => f.querySelector('img, video')?.getBoundingClientRect())
      .filter((r): r is DOMRect => !!r && r.width > 0)
      .sort((a, b) => a.top - b.top || a.left - b.left);
    for (let i = 1; i < imgs.length && !gutter; i++) {
      const a = imgs[i - 1];
      const b = imgs[i];
      if (Math.abs(a.top - b.top) < 3 && b.left > a.right) gutter = { x: (a.right + b.left) / 2, y: a.top + y + a.height * 0.45 };
    }
    measureRail();
    painter.setText(words, railWords);
    applyClip();
  };
  /** a document y above which nothing of the ice is drawn (the still bank's solid part lies there), or null */
  let clipAt: number | null = null;
  const applyClip = () => {
    const v = clipAt === null ? '' : `inset(${Math.max(0, Math.round(clipAt - zone.top))}px 0 0 0)`;
    if (painter.host.style.clipPath !== v) painter.host.style.clipPath = v;
  };
  const measureRail = () => {
    blockRail = [];
    railWords = [];
    // the pinned title (while it is shown it is stuck at its place, so its lines are where they will stay)
    const pinned = room.querySelectorAll<HTMLElement>('[data-ice-call][data-on]:not([data-still]) p');
    if (pinned.length) {
      const range = document.createRange();
      for (const el of pinned) railWords.push(...lineRects(el, range, 0));
    }
    const rail = room.querySelector<HTMLElement>('.rail');
    if (!rail || window.innerWidth < 960) return;
    for (const el of rail.querySelectorAll<HTMLElement>('a, button, summary, [tabindex], input, [role="slider"], figure.rmap, [data-instrument]')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) blockRail.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    const range = document.createRange();
    for (const el of rail.querySelectorAll<HTMLElement>('.rail__inner h1, .rail__inner p, .rail__inner li, .rail__inner dt, .rail__inner dd')) {
      if (el.closest('figure.rmap')) continue;
      let o = el;
      let hidden = false;
      for (let k = 0; k < 3 && o; k++, o = o.parentElement as HTMLElement) if (getComputedStyle(o).opacity === '0') hidden = true;
      if (hidden) continue;
      railWords.push(...lineRects(el, range, 0));
    }
  };

  const inZone = (x: number, docY: number) => zone.bottom > zone.top && docY >= Math.max(zone.top, coverTop) && docY <= zone.bottom && x >= 0 && x <= W;
  /** Is this point ice? vy is the viewport y (for the pinned rail). Dwell also keeps off the words. */
  const isIce = (x: number, vy: number, docY: number, dwell: boolean) => {
    if (!inZone(x, docY)) return false;
    for (const r of blockCol) if (inside(x, docY, r)) return false;
    for (const r of blockRail) if (inside(x, vy, r)) return false;
    if (dwell) {
      for (const r of words) if (inside(x, docY, r, 4)) return false;
      for (const r of railWords) if (inside(x, vy, r, 4)) return false;
    }
    return true;
  };

  // --- the pointer: one listener for the window ---
  const ptr = { x: 0, y: 0, t: 0, speed: 0, on: false, touch: false, control: false };
  window.addEventListener(
    'pointermove',
    (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        ptr.on = false;
        return;
      }
      const now = performance.now();
      const dt = Math.max(1, now - ptr.t);
      const v = (Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y) / dt) * 1000;
      // the first event after a pause carries no speed: treat it as fast until the next one
      ptr.speed = !ptr.on || dt > 250 ? 1e4 : ptr.speed >= 1e4 ? v : ptr.speed + (v - ptr.speed) * Math.min(1, dt / 90);
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.t = now;
      ptr.on = true;
      ptr.touch = false;
      const t = e.target as Element | null;
      ptr.control = !!t && !!t.closest(INTERACTIVE);
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () => (ptr.on = false));
  window.addEventListener('pointerdown', (e) => (ptr.touch = e.pointerType === 'touch'), { passive: true, capture: true });

  let stillNow = false;
  /** frame's `k`: the day ground with the cloud gone, 0..1 (the host's opacity; ice starts above 0.5) */
  let iceK = 1;
  let fading = false;
  let lastClick = { x: -1e9, y: -1e9, t: -1e9 };
  /** the opacity the host has been given */
  let shown = 1;
  /** how far the rail's own text is there, 0..1 (railText below): its veils go with it */
  let railF = 1;
  const setOpacity = (o: number, transition = 'none') => {
    shown = o;
    for (const el of [painter.host, painter.railVeil]) {
      el.style.transition = transition;
      el.style.opacity = String(el === painter.railVeil ? o * railF : o);
    }
  };
  const view = () => ({ top: window.scrollY, h: window.innerHeight });
  const par = () => (ptr.on ? { x: ptr.x / Math.max(1, W) - 0.5, y: ptr.y / Math.max(1, H) - 0.5 } : { x: 0, y: 0 });

  /** Run the network to the end of a fracture's growth at once (reduced motion). */
  const finish = (g: Group) => {
    for (let k = 0; k < 900; k++) {
      net.step(1 / 60);
      if (!net.active.length && net.t - g.born > 2.8) break;
    }
    net.enforce();
    painter.sync(net, 1 / 60, { x: 0, y: 0 }, view());
  };

  // --- clicks and taps: an impact ---
  room.addEventListener('click', (e: MouseEvent) => {
    if (debug) return;
    const t = e.target as Element | null;
    if (!t || t.closest(INTERACTIVE)) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const docY = e.clientY + window.scrollY;
    if (!isIce(e.clientX, e.clientY, docY, false) || iceK <= LIVE) return;
    const g = net.click(e.clientX, docY);
    onFracture?.('click');
    // the pointer resting where it clicked is not a dwell
    lastClick = { x: e.clientX, y: docY, t: performance.now() };
    if (stillNow) {
      // finished at once, then the whole ice fades by CSS: no frames needed under reduced motion
      setOpacity(iceK);
      void painter.host.offsetWidth;
      finish(g);
      fading = true;
      setOpacity(0, 'opacity 6s ease 3s');
    }
  });
  painter.host.addEventListener('transitionend', (e) => {
    // the host's own fade only: the text veils inside it end transitions too, and those bubble
    if (e.target !== painter.host || !fading || painter.host.style.opacity !== '0') return;
    fading = false;
    net.reset();
    painter.clear();
  });

  // --- the frame ---
  let lastNow = 0;
  let tierSeen = -1;
  let frozen = false;
  let pinnedDone = false;
  let dwellAt: { x: number; y: number; since: number } | null = null;
  let dwellG: Group | null = null;
  let trailG: Group | null = null;
  let railActive: string | null | undefined;
  const perf = new URLSearchParams(location.search).has('iceperf') ? { n: 0, sum: 0, max: 0, over1: 0, step: 0, idleN: 0, idleSum: 0, idleMax: 0, last: [] as number[] } : null;
  if (perf) (window as unknown as { __icePerf: typeof perf }).__icePerf = perf;
  (window as unknown as { __ice: unknown }).__ice = {
    net,
    painter,
    state: () => ({ ...painter.bytes(), segments: net.segTotal, groups: net.groups.length, active: net.active.length, tier: gov.tier, dpr: painter.dpr, k: iceK, top: Math.max(zone.top, coverTop), bottom: zone.bottom }),
  };

  const frame = (st: LayerState, k: number, still: boolean, top = -Infinity) => {
    const T0 = performance.now();
    coverTop = top;
    if (st.vw !== W || st.vh !== H) measure();
    if (gov.tier !== tierSeen) {
      tierSeen = gov.tier;
      painter.tier = gov.tier;
      painter.dpr = gov.tier >= 2 ? 1 : Math.min(2, window.devicePixelRatio || 1);
      painter.recomposite();
    }
    if (st.active?.id !== railActive) {
      railActive = st.active?.id;
      measureRail();
      painter.setText(words, railWords);
    }
    const now = st.now;
    const dt = Math.min(0.05, Math.max(0, (now - (lastNow || now)) / 1000));
    lastNow = now;
    // far from the ice: let it all go
    const far = zone.bottom < st.scrollY - st.vh * 1.5 || zone.top > st.scrollY + st.vh * 2.5;
    if (far) {
      if (net.busy || !painter.empty) {
        net.reset();
        painter.clear();
      }
      dwellG = trailG = null;
      return;
    }
    // against the opacity last set, not last frame's k: a slow scroll moves k by less than the step a frame
    if (!fading && (Math.abs(k - shown) > 0.004 || (k !== shown && (k <= 0 || k >= 1)))) setOpacity(k);
    iceK = k;
    if (still !== stillNow) {
      stillNow = still;
      if (!still && fading) {
        fading = false;
        setOpacity(iceK);
      } else if (still && (net.busy || !painter.empty)) {
        // gone still (reduced motion, or the governor's last tier) with ice on screen: let it fade
        fading = true;
        setOpacity(0, 'opacity 4s ease 1s');
      }
    }
    if (debug && !pinnedDone && zone.bottom > zone.top) {
      pinnedDone = true;
      pinDebug(st);
      return;
    }
    if (still || frozen) return;

    // the pointer: dwell feeds a fracture, slow motion drags one, fast motion does nothing
    if (!debug && ptr.on && !ptr.touch && k > LIVE) {
      const idle = now - ptr.t;
      const speed = idle > 90 ? 0 : ptr.speed;
      const docY = ptr.y + st.scrollY;
      if (speed < DWELL_SPEED) {
        trailG = null;
        const ok = !ptr.control && isIce(ptr.x, ptr.y, docY, true);
        if (ok) {
          if (!dwellAt || Math.hypot(ptr.x - dwellAt.x, docY - dwellAt.y) > 8) dwellAt = { x: ptr.x, y: docY, since: now };
          const afterClick = performance.now() - lastClick.t < 1600 && Math.hypot(ptr.x - lastClick.x, docY - lastClick.y) < NEAR_PX;
          if (afterClick) dwellAt.since = now;
          else if (now - dwellAt.since > DWELL_MS) {
            if (!dwellG || dwellG.healAt >= 0 || Math.hypot(dwellG.x - ptr.x, dwellG.y - docY) > NEAR_PX) {
              dwellG = net.dwell(ptr.x, docY);
              onFracture?.('dwell');
            }
            net.feed(dwellG, dt);
          }
        } else dwellAt = null;
      } else if (speed < TRAIL_SPEED && !ptr.control && isIce(ptr.x, ptr.y, docY, false)) {
        dwellAt = null;
        if (!trailG || trailG.healAt >= 0) {
          trailG = net.trail(ptr.x, docY);
          onFracture?.('trail');
        }
        if (!net.drag(trailG, ptr.x, docY)) {
          trailG = net.trail(ptr.x, docY);
          net.drag(trailG, ptr.x, docY);
        }
      } else {
        dwellAt = null;
        trailG = null;
      }
    }

    let tStep = 0;
    if (net.busy) {
      const a = performance.now();
      net.step(dt);
      net.enforce();
      tStep = performance.now() - a;
      painter.sync(net, dt, par(), { top: st.scrollY, h: st.vh });
    }
    if (perf && !net.busy) {
      const ms = performance.now() - T0;
      perf.idleN++;
      perf.idleSum += ms;
      perf.idleMax = Math.max(perf.idleMax, ms);
    }
    if (perf && net.busy) {
      const ms = performance.now() - T0;
      perf.n++;
      perf.sum += ms;
      perf.step += tStep;
      perf.max = Math.max(perf.max, ms);
      if (ms > 1) perf.over1++;
      perf.last.push(Math.round(ms * 1000) / 1000);
      if (perf.last.length > 900) perf.last.shift();
    }
  };

  const pinDebug = (st: LayerState) => {
    if (!debug) return;
    let x: number;
    let y: number;
    if (debug.at) {
      x = debug.at.x;
      y = storyTop + debug.at.y;
    } else if (debug.mode === 'gutter' && gutter) {
      x = gutter.x;
      y = gutter.y;
    } else if (debug.mode === 'text' && storyLine) {
      x = storyLine.x + storyLine.w + 14 * S;
      y = storyLine.y + storyLine.h * 0.5;
    } else {
      const title = room.querySelector('#story-abisko-lake h2, #story-abisko-lake h3')?.getBoundingClientRect();
      x = title ? Math.min(st.vw - 200, title.right + 0.42 * (st.vw - title.right)) : st.vw * 0.72;
      y = title ? title.top + window.scrollY + title.height / 2 + 30 : storyTop + 40;
    }
    window.scrollTo({ top: y - st.vh * 0.5, behavior: 'instant' as ScrollBehavior });
    const steps = Math.max(1, Math.round(debug.t * 60));
    const dt = 1 / 60;
    const v = () => ({ top: window.scrollY, h: window.innerHeight });
    if (debug.mode === 'dwell') {
      const g = net.dwell(x, y);
      for (let i = 0; i < steps; i++) {
        net.feed(g, dt);
        net.step(dt);
        painter.sync(net, dt, { x: 0, y: 0 }, v());
      }
    } else if (debug.mode === 'trail') {
      const g = net.trail(x - 260 * S, y + 40 * S);
      for (let i = 0; i <= 30; i++) {
        net.drag(g, x - 260 * S + i * 18 * S, y + 40 * S - Math.sin(i / 5) * 30 * S);
        net.step(dt);
        painter.sync(net, dt, { x: 0, y: 0 }, v());
      }
      for (let i = 0; i < steps; i++) {
        net.step(dt);
        painter.sync(net, dt, { x: 0, y: 0 }, v());
      }
    } else if (debug.mode === 'ring') {
      const rad = 150 * S;
      const a0 = 0.4;
      for (let i = 0; i < steps; i++) {
        const k = i / (0.55 * 60);
        if (Number.isInteger(k) && k < 8) {
          const a = a0 + (k / 8) * Math.PI * 2;
          net.click(x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.8);
        }
        net.step(dt);
        net.enforce();
        painter.sync(net, dt, { x: 0, y: 0 }, v());
      }
    } else {
      net.click(x, y);
      for (let i = 0; i < steps; i++) {
        net.step(dt);
        net.enforce();
        painter.sync(net, dt, { x: 0, y: 0 }, v());
      }
    }
    frozen = true;
    (window as unknown as { __iceDebugAt: unknown }).__iceDebugAt = { x, y: y - window.scrollY };
  };

  // a debug capture: go to the ice first (the day layer calls frame() only near the day section)
  if (debug) {
    const go = () => {
      measure();
      if (!pinnedDone && zone.bottom > zone.top) window.scrollTo({ top: storyTop - window.innerHeight * 0.4, behavior: 'instant' as ScrollBehavior });
    };
    go();
    window.addEventListener('load', () => setTimeout(go, 60));
  }

  const inRange = (st: LayerState) => zone.bottom > zone.top && zone.top < st.scrollY + st.vh && zone.bottom > st.scrollY + st.vh * 0.2;
  const clipTop = (y: number | null) => {
    clipAt = y;
    applyClip();
  };
  /** The rail's text is hidden (0) or back (1) under the bank (_day.ts): no veil where there are no words. */
  const railText = (f: number) => {
    if (Math.abs(f - railF) < 0.01 && !(f !== railF && (f <= 0 || f >= 1))) return;
    railF = f;
    if (!fading) painter.railVeil.style.opacity = String(shown * railF);
  };
  /** The pinned text has changed (the title has come or gone): read it again, without the whole layout. */
  const retext = () => {
    measureRail();
    painter.setText(words, railWords);
  };
  return { frame, measure, retext, inRange, clipTop, railText };
}
