// The plan passage's behaviour (the drawing is _library-plan.ts): the lamps coming on, on the plan's own clock.
//
// On arrival the room is dim, a handful of lamps lit as readers had them. Then it lights itself: a few lamps a
// second, in an uneven scatter spreading outward from the dais, until within about 20 to 25 seconds every lamp is
// on, as Jack photographed the room. Lamps the pointer passes (or the keyboard focus, moved with the arrow keys, or
// a finger dragged across on a tablet) come on at once, with the same warm-up flicker. Once lit a lamp stays lit
// for the visit and breathes very slightly; near the pointer lit lamps flare a little brighter and their pools
// widen. Under reduced motion and on phones: the fully lit room, still.
//
// Each visit draws it anew (Jack's third review: it had redrawn from nothing at each scroll, either way): once the drawing has wholly left the screen, from either side, its next arrival
// begins again from a blank sheet: the lines draw in, then the readers' lamps, then the filling. Never while any
// part of it is on screen (under the water's iris too: the drawing is only faded there, not gone), so it cannot
// snap; its clocks still stand still while it is away (planVisit in this file decides, and is checked as code).
// The two people and where Jack stood are part of the drawing itself, its last strokes (_library-ink.ts, inside
// DRAW_S): they come with every drawing-in, from either direction. (Until October 3 they were written 24.5 s into
// the drawing, after the room had lit, in a window of their own; leaving before then, or a frame missing that
// window, left the plan without them. Jack, October 3: at times they never appeared.)
//
// With the sound on (November 6, 2026; Jack: "when you hover over the little lamps, there's little like lamp switch
// clicks that turn on one for each individual dot that you illuminate or that gets illuminated"), every lamp clicks
// its switch as it comes on (sound/scenes/australia.ts lampSounds). A hand swept through the room reaches many lamps at
// once, so they come on one after another, each with its own click, never two at once and none dropped (Jack, of the
// candles: "If I start spam clicking, it just goes silent instead of having a bunch of them play"): the lighting is
// paced to the clicks (`pace`), a lamp every PACE_GAP s, closing to PACE_MIN when many are waiting, so a fast sweep's
// lamps follow the hand in a quick run. The hand's lamps (the pointer, a finger, the keyboard's focus) and the ghost's
// click near; the room lighting itself, and the readers' lamps, click softly, farther off, on their own pacing.
// ?plan=path and the harness's light() are silent.
//
// The room lighting itself waits for the visitor (November 6, 2026; the proxy's review: "the room lights itself (all
// 204 in ~18 s) before a reader gets to them"; Jack: "I think a lot of the work that we've put in will go unnoticed if
// people don't know about the features"). ?lampfill= (a switch, logged for Jack): b, the default, holds the room at the
// readers' lamps until the visitor's hand has lit its first lamps (the filling then begins HAND_LEAD s later, so it never
// races the hand's first sweep) or until it has been on screen for HOLD_S, then fills as before; a, the filling straight
// after the readers' lamps, as it was (all lit about 18 s after the drawing); c, the hand only (the room never fills
// itself).
//
// Once, the ghost pointer (components/room/ghost.ts; the room's second spot after the gull's, November 6, 2026, for
// the proxy's "nothing says the lamps answer the hand"): the first time the drawing fills the screen with only the
// readers' lamps lit and the page at rest, a faint pointer comes in beside one long desk on the right of the dais and
// runs out along it, and that desk's lamps come on one after another under it (its reach is the desk's own, GHOST_REACH,
// so nothing else lights). Its lamps are not the visitor's: they do not count as the hand having moved (?lampfill=b).
// Nothing is shown to a visitor whose hand has already lit a lamp.
//
// The readers (November 6, 2026; the proxy's WOW, on Jack's "There's always something magical that we can add to any
// given page" and the ledger's "about 65 readers / two left in the edit"): the people at the desks in Untitled-6, his
// frame as shot, sit at their seats on the plan as small figures in its ink (_library-readers.ts: how each was placed),
// and the readers' lamps lit at rest are the lamps by their seats. Once the visitor's hand has lit the room (every lamp
// on, HAND_LIT or more of them by the hand) they get up and leave one by one through the room's doors, as his edit
// removed them, until the reader and the man in orange are left, as in the edit. Their clock stands still with the
// others while the drawing is off screen, and a new visit seats them all again with the drawing. On a phone and under
// reduced motion, the still frame shows the edit: the two. ?readers=off leaves them out (and the old scatter of resting
// lamps), ?readers=stay keeps them seated, ?readers=leave sends them out 4 s after their lamps, hand or no hand.
//
// Debug: ?plan=lamps:all | lamps:none | lamps:rest (pin the lamps: no filling), ?plan=fill:12 (the filling as
// it stands 12 s after it began), ?plan=path (a pointer sweeps a slow line across the room on its own),
// ?plan=still (the reduced-motion frame); window.__plan for the harness.
import type { LayerState } from '../../../components/room/layers';
import { cue } from '../../../sound/cue';
import { ghost, glide, rest, openAt, type GhostStep } from '../../../components/room/ghost';
import { PlanRenderer, type Lamp } from './_library-plan';
import { makeInk, DRAW_S } from './_library-ink';
import { makeReaders } from './_library-readers';
import { followIris, irisRangeNarrow, irisRangeWide, irisScrollProgress, type IrisFollow } from '../../lab/_australia-passage';

const REACH = 0.115; // plan units: how near the pointer a lamp lights
const FLARE = 0.17; // plan units: how near the pointer a lit lamp flares
const FILL = 21; // seconds: the room is fully lit about this long after the filling begins
const PLAN_PX = 2.5e6; // at most this many pixels in each of the drawing's canvases
const PACE_GAP = 0.07; // seconds between two lamps coming on, when few are waiting
const PACE_MIN = 0.034; // ... and when many are
const HAND_LIT = 12; // lamps the visitor's hand must have lit for the readers to leave once the room is lit
const GHOST_REACH = 0.05; // plan units: the ghost pointer's reach, a long desk's two rows of shades and no more
const HOLD_S = 30; // seconds on screen (?lampfill=b): the room holds at the readers' lamps at most this long
const HAND_LEAD = 3; // seconds (?lampfill=b): after the hand's first lamp, the room begins filling itself
/** ?lampfill=: how the room lights itself (see the head of this file) */
export type LampFill = 'a' | 'b' | 'c';
export const lampFillMode = (v: string | null): LampFill => (v === 'a' || v === 'c' ? v : 'b');
/** When the filling of the room's other lamps begins (seconds), given when the readers' lamps began (`fillStart`), the
 *  hand's first lamp (`handAt`, null before it) and the clock (`t`); null while it is held. Pure, checked as code. */
export function roomFillStart(mode: LampFill, fillStart: number | null, handAt: number | null, t: number): number | null {
  if (fillStart === null || mode === 'c') return null;
  if (mode === 'a') return fillStart;
  const byHand = handAt === null ? Infinity : handAt + HAND_LEAD;
  const byTime = fillStart + HOLD_S;
  const at = Math.min(byHand, byTime);
  return t >= at ? at : null;
}

interface LampState {
  on: boolean;
  /** seconds: when it came on */
  t0: number;
  /** seconds after the filling begins that it comes on by itself */
  fillAt: number;
  rest: boolean;
  jit: number;
  /** 0..1, eased: the pointer's nearness */
  flare: number;
}

const rnd = (() => {
  let s = 0x2f6b1d;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
})();

/** The lighting paced to the clicks: given the moment a lamp would come on (`want`, s) and the clock (`now`), when it
 *  does: after the last lamp this pacer gave a moment to, by a gap that closes as more are waiting. Pure but for its
 *  own memory; checked as code. */
export function pacer(gap = PACE_GAP, min = PACE_MIN) {
  let last = -Infinity;
  return {
    at(want: number, now: number): number {
      const waiting = Math.max(0, (last - now) / gap);
      const g = Math.max(min, gap - (gap - min) * Math.min(1, waiting / 10));
      last = Math.max(want, last + g);
      return last;
    },
    reset() {
      last = -Infinity;
    },
  };
}

// The warm-up: a quick flicker to full, a little different for each lamp.
function warmUp(t: number, j: number): number {
  if (t <= 0) return 0;
  const k = [0, 0.03, 0.065, 0.11, 0.16, 0.24].map((x) => x * (0.85 + 0.3 * j));
  const v = [0, 0.75, 0.12 + 0.1 * j, 0.9, 0.5 + 0.15 * j, 1];
  if (t >= k[5]) return 1;
  for (let i = 1; i < 6; i++) if (t < k[i]) return v[i - 1] + ((v[i] - v[i - 1]) * (t - k[i - 1])) / (k[i] - k[i - 1]);
  return 1;
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * The water's iris as the room's coast computes it (_coast-water.ts passageNow, lab/_australia-passage.ts): its scroll
 * target from the water gap's top on screen. Wide screens: the plan holds from its stage's top reaching the screen's
 * top (`holdStartGap`, the gap's top minus the stage's top: a fixed page distance); narrow: from the plan's centre
 * passing the screen's centre (`gapMinusPlanCentre`). The plan follows it with the water's own follower (followIris).
 */
export function planIrisTarget(gapTop: number, vh: number, vw: number, holdStartGap: number, gapMinusPlanCentre: number): number {
  const range = vw >= 960 ? irisRangeWide(holdStartGap, vh) : irisRangeNarrow(gapMinusPlanCentre, vh);
  return irisScrollProgress(gapTop, range.start, range.span);
}
/** The drawing's opacity against the followed iris: whole until a third of the way open (inside the opening the
 *  water's mask already dims its lines to 0.12), gone by 0.8, well before full bleed, where that mask is removed. */
export const planOpacity = (ip: number) => 1 - smooth((ip - 0.35) / 0.45);
/** The lead sentence: gone as the first glint comes (no text over the water). */
export const planTextOpacity = (ip: number) => 1 - smooth(ip / 0.03);

/**
 * The plan's visits: given whether any part of the drawing is on screen now and whether it has been drawn on this
 * visit, whether to begin again from a blank sheet. `away` is carried between frames: it is set once the drawing has
 * wholly left the screen after having begun, and a return clears it with a restart.
 */
export function planVisit(state: { away: boolean }, onScreen: boolean, begun: boolean): boolean {
  if (!onScreen) {
    if (begun) state.away = true;
    return false;
  }
  if (state.away) {
    state.away = false;
    return true;
  }
  return false;
}

export interface PlanPassage {
  frame(st: LayerState): void;
  wants(st: LayerState): boolean;
}

export function mountPlan(host: HTMLElement, opts: { still: boolean; debug: string | null; wake?: () => void }): PlanPassage | null {
  const wake = opts.wake ?? (() => {});
  const wrap = host.querySelector<HTMLElement>('[data-plan-canvas]') ?? host;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  wrap.appendChild(canvas);
  let r: PlanRenderer;
  try {
    r = new PlanRenderer(canvas, true);
  } catch (e) {
    console.warn('plan: no WebGL2', e);
    canvas.remove();
    host.dataset.planFallback = '';
    return null;
  }
  const lamps: Lamp[] = r.lamps;
  // the drafted plan, over the light
  const inkCanvas = document.createElement('canvas');
  inkCanvas.setAttribute('aria-hidden', 'true');
  inkCanvas.className = 'plan__ink';
  wrap.appendChild(inkCanvas);
  const readersMode = new URLSearchParams(location.search).get('readers') ?? '';
  const readersCanvas = readersMode === 'off' ? null : document.createElement('canvas');
  const readers = readersCanvas ? makeReaders(readersCanvas) : null;
  if (readersCanvas) {
    readersCanvas.setAttribute('aria-hidden', 'true');
    readersCanvas.className = 'plan__readers';
    wrap.appendChild(readersCanvas);
  }
  const ink = makeInk(inkCanvas, lamps, new Set(readers?.seatIds() ?? []));
  const N = lamps.length;
  const S: LampState[] = lamps.map(() => ({ on: false, t0: -99, fillAt: Infinity, rest: false, jit: rnd(), flare: 0 }));
  const core = new Float32Array(N);
  const pool = new Float32Array(N);
  const warm = new Float32Array(N);
  const debug = opts.debug ?? '';
  const fillMode = debug.startsWith('fill:') ? 'a' : lampFillMode(new URLSearchParams(location.search).get('lampfill'));
  // when the room's other lamps began filling (null while held), and the visitor's hand's first lamp
  let roomStart: number | null = null;
  let handAt: number | null = null;
  /** lamps the visitor's own hand has lit this visit */
  let handLit = 0;
  const still = opts.still || debug === 'still';
  const pinned = debug.startsWith('lamps:');

  // The resting lamps: readers at the desks as the photographs show them, scattered: a pair of shades on a post
  // here and there, the two tables in the photographs (the lone reader's on the west wedge's centre line, the
  // sleeper's on the north's), two on the dais.
  const restIdx = new Set<number>();
  const find = (kind: number, k: number, j: number) => lamps.findIndex((l) => l.kind === kind && l.k === k && l.j === j);
  const post = (spoke: number, i: number) => [find(0, spoke, i * 2), find(0, spoke, i * 2 + 1)];
  const table = (k: number, t: number) => [0, 1, 2, 3].map((n) => find(1, k, t * 4 + n));
  const dais = (k: number, s: number) => find(2, k, s);
  // (with the readers: the shade by each one's seat, the reader's and the sleeper's tables, two on the dais)
  const scatter = readers ? readers.seatLamps(lamps) : [...post(0, 3), ...post(2, 1), post(3, 4)[0], ...post(5, 2), post(6, 0)[1], post(7, 5)[0]];
  for (const i of [...scatter, ...table(6, 0), ...table(4, 0), dais(1, 0), dais(6, 1)]) if (i >= 0) restIdx.add(i);
  // each long desk's own lamps (its strip comes up with them)
  const deskLamps = Array.from({ length: 8 }, (_, k) => lamps.map((l, i) => (l.kind === 0 && l.k === k ? i : -1)).filter((i) => i >= 0));
  const now0 = performance.now() / 1000;
  // the readers' lamps are the first to come on once the drawing is done
  // (over about 2.5 s however many there are, in a scatter)
  const restN = restIdx.size;
  [...restIdx].sort((a, b) => S[a].jit - S[b].jit).forEach((i, n) => {
    S[i].rest = true;
    S[i].fillAt = 0.05 + (n / Math.max(1, restN)) * 2.4 + S[i].jit * 0.2;
  });
  // The filling: outward from the dais, unevenly. Each lamp's moment: its distance from the centre sets the
  // broad order, a slow wobble round the room and its own jitter scatter it, so a few come on each second.
  lamps.forEach((l, i) => {
    if (S[i].rest) return;
    const r = Math.min(1, Math.max(0, (Math.hypot(l.x, l.y) - 0.15) / 0.8));
    const a = Math.atan2(l.y, l.x);
    const t = 2.2 + (FILL - 4) * Math.pow(r, 1.05) + 1.6 * Math.sin(a * 3 + 1.1) * r + (S[i].jit - 0.5) * 4.5;
    S[i].fillAt = Math.min(FILL + 1.5, Math.max(0.4, t));
  });
  const fullyLit = () => S.forEach((s) => ((s.on = true), (s.t0 = performance.now() / 1000 - 10)));
  if (debug === 'lamps:all') fullyLit();
  if (debug === 'lamps:none') S.forEach((s) => (s.on = false));
  if (debug === 'lamps:rest') restIdx.forEach((i) => ((S[i].on = true), (S[i].t0 = now0 - 10)));
  if (opts.still || debug === 'still') fullyLit();

  // --- layout ---
  let cssW = 0;
  let cssH = 0;
  let docTop = 0;
  let docLeft = 0;
  let cx = 0;
  let cy = 0;
  let apo = 1;
  let dpr = 1;
  const stage = host.querySelector<HTMLElement>('[data-plan-stage]');
  const pin = host.querySelector<HTMLElement>('[data-plan-pin]');
  const textEl = host.querySelector<HTMLElement>('.plan__text');
  const gapEl = document.querySelector<HTMLElement>('[data-au-slot="water"]')?.closest<HTMLElement>('.ground-gap') ?? null;
  let stageH = 0;
  let gapDocTop = 0;
  let stageDocTop = 0;
  let pinDocCentre = 0;
  let lastOp = '';
  let lastTextOp = '';
  const layout = () => {
    const rect = host.getBoundingClientRect();
    cssW = rect.width;
    cssH = pin ? pin.getBoundingClientRect().height : rect.height;
    stageH = stage ? stage.getBoundingClientRect().height : cssH;
    if (gapEl) gapDocTop = gapEl.getBoundingClientRect().top + window.scrollY;
    docTop = rect.top + window.scrollY;
    stageDocTop = stage ? stage.getBoundingClientRect().top + window.scrollY : docTop;
    // (the pin is not held on a narrow screen, so its centre is a fixed page place there)
    pinDocCentre = pin ? pin.getBoundingClientRect().top + window.scrollY + cssH / 2 : docTop + cssH / 2;
    docLeft = rect.left;
    // each of the drawing's two canvases (the light, the ink) at most PLAN_PX, whatever the window: the browser scales
    // them up (on a 2000 x 1200 window about 1.1 canvas px per CSS px, against 2 before; a 7.9 MP canvas each)
    dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(PLAN_PX / Math.max(1, cssW * cssH)));
    const narrow = cssW < cssH * 0.8;
    // the dais at the passage's centre (where the water's iris opens); on a wide screen with room either side, the
    // whole building (the annulus's outer wall runs off the top and bottom), the dimension at the right and the north
    // point at the left; otherwise the room alone, the dimension string above it
    apo = narrow ? Math.min(cssW * 0.4, cssH * 0.34) : Math.min(cssH * 0.375, cssW * 0.4);
    cx = cssW / 2;
    cy = narrow ? apo * 1.32 + 6 : cssH * 0.5;
    ink.layout({ cssW, cssH, cx, cy, apo, dpr, narrow: cssW < 600, full: !narrow && cssW / 2 >= apo * 1.76 });
    readers?.layout({ cssW, cssH, cx, cy, apo, dpr });
    readersDirty = true;
    inkDirty = true;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    if (alive) r.resize(Math.round(cssW * dpr), Math.round(cssH * dpr), cx * dpr, (cssH - cy) * dpr, apo * dpr);
    dirty = true;
  };
  const toPlan = (x: number, y: number): [number, number] => [(x - cx) / apo, -(y - cy) / apo];

  // --- input ---
  let touch: [number, number] | null = null;
  /** the ghost pointer, window px, while it runs */
  let ghostPtr: [number, number] | null = null;
  let focusIdx = -1;
  let focusVis = 0;
  let focused = false;
  host.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') touch = [e.clientX, e.clientY];
    wake();
  });
  host.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') touch = [e.clientX, e.clientY];
    wake();
  });
  const endTouch = () => (touch = null);
  host.addEventListener('pointerup', endTouch);
  host.addEventListener('pointercancel', endTouch);
  const focusTarget = host.querySelector<HTMLElement>('[data-plan-focus]') ?? host;
  focusTarget.addEventListener('focus', () => {
    focused = true;
    if (focusIdx < 0) focusIdx = [...restIdx][0] ?? 0;
    kick();
  });
  focusTarget.addEventListener('blur', () => {
    focused = false;
    kick();
  });
  focusTarget.addEventListener('keydown', (e) => {
    const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const d = dir[e.key];
    if (!d) return;
    e.preventDefault();
    focused = true;
    if (focusIdx < 0) focusIdx = [...restIdx][0] ?? 0;
    // the nearest lamp in that direction, favouring the straight-on
    const f = lamps[focusIdx];
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < N; i++) {
      if (i === focusIdx) continue;
      const vx = lamps[i].x - f.x;
      const vy = lamps[i].y - f.y;
      const along = vx * d[0] + vy * d[1];
      if (along < 0.02) continue;
      const across = Math.abs(vx * d[1] - vy * d[0]);
      const score = along + across * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) focusIdx = best;
    kick();
  });

  // --- the clock ---
  let alive = true;
  let dirty = true;
  // when the filling began (seconds), or null until the passage has come well into view
  let fillStart: number | null = debug.startsWith('fill:') ? now0 - Number(debug.slice(5)) : null;
  // when the drawing began drawing itself (seconds), or null until the passage has come into view
  let drawStart: number | null = debug.startsWith('draw:') ? now0 - Number(debug.slice(5)) : fillStart !== null || pinned ? now0 - 99 : null;
  let inkDirty = true;
  let readersDirty = true;
  /** the readers' exit clock's start (s), or null until the hand has lit the room */
  let exitStart: number | null = null;
  let lastSeen = 0;
  let opCur = 1;
  let iris: IrisFollow = { p: 0, v: 0 };
  let txCur = 1;
  let fadeT = performance.now() / 1000;
  let fading = false;
  let ownsCaption = false;
  const roomEl = host.closest<HTMLElement>('.room');
  // the drawing's own caption in the rail, beside the room's (shown only while the drawing owns it)
  const nowEl = roomEl?.querySelector<HTMLElement>('[data-room-now]');
  if (nowEl && !nowEl.querySelector('.au-plancap')) {
    const cid = [...(nowEl.querySelector('.now__title')?.attributes ?? [])].find((a) => a.name.startsWith('data-astro-cid'))?.name;
    const mk = (cls: string, text: string) => {
      const el = document.createElement('p');
      el.className = `${cls} au-plancap`;
      if (cid) el.setAttribute(cid, '');
      el.textContent = text;
      nowEl.appendChild(el);
    };
    mk('now__title', 'The reading room, drawn');
    mk('now__sig', 'State Library Victoria · Melbourne · March 16, 2026 · after the architects’ plan of 1912');
  }
  const deskLevel = new Float32Array(8);
  let visible = false;
  let lastT = now0;
  const kick = () => {
    dirty = true;
    wake();
  };
  const path = debug === 'path';
  const pathStart = performance.now() / 1000;

  // the hand's (and the ghost's) lamps on one pacing, the room's own on another: each lamp its own moment and click
  const handPace = pacer();
  const roomPace = pacer(0.06, 0.04);
  /** a lamp coming on at `t0` (s on the plan's clock, `t` now); `soft`: the room's own, heard farther off */
  const click = (i: number, t: number, t0: number, soft: boolean) =>
    cue('au-lamp', { x: docLeft + cx + lamps[i].x * apo, delay: Math.max(0, t0 - performance.now() / 1000), t0: performance.now(), soft });
  const fresh: [number, number][] = [];
  /** Light the lamps within `reach` of a plan point; `who`: the visitor's own hand (counted, and clicks), the ghost's
   *  (clicks), or a silent hook */
  const near = (px: number, py: number, t: number, reach: number, who: 'hand' | 'ghost' | 'silent' = 'silent') => {
    fresh.length = 0;
    for (let i = 0; i < N; i++) {
      const dx = lamps[i].x - px;
      const dy = lamps[i].y - py;
      const d = Math.hypot(dx, dy);
      if (d > reach || S[i].on) continue;
      // nearer lamps first: a short stagger by distance, and a little randomness
      fresh.push([i, (d / reach) * 0.16 + S[i].jit * 0.06]);
    }
    fresh.sort((a, b) => a[1] - b[1]);
    for (const [i, delay] of fresh) {
      const s = S[i];
      s.on = true;
      s.t0 = who === 'silent' ? t + delay : handPace.at(t + delay, t);
      if (who === 'hand') {
        handLit++;
        if (handAt === null) handAt = t;
      }
      // its switch, as it comes on (on the screen: the lamp's place across the window, for the side it is heard on)
      if (who !== 'silent') click(i, t, s.t0, who === 'ghost');
    }
  };
  const flareTarget = new Float32Array(N);
  const visit = { away: false };
  /** a blank sheet: no lines, no lamps, every clock unset (the drawing begins again as it does on a first arrival) */
  const restart = () => {
    drawStart = null;
    fillStart = null;
    roomStart = null;
    handAt = null;
    handLit = 0;
    handPace.reset();
    roomPace.reset();
    lastSeen = 0;
    for (const s of S) {
      s.on = false;
      s.t0 = -99;
      s.flare = 0;
    }
    core.fill(0);
    pool.fill(0);
    warm.fill(0);
    deskLevel.fill(0);
    r.desk.fill(0);
    ink.draw(0);
    inkDirty = false;
    exitStart = null;
    readers?.draw(0, null);
    readersDirty = false;
    dirty = true;
  };

  const step = (t: number, pointerPlan: [number, number] | null, dt: number, who: 'hand' | 'ghost' | 'silent' = 'silent', reach = REACH) => {
    if (pointerPlan) near(pointerPlan[0], pointerPlan[1], t, reach, who);
    if (focused && focusIdx >= 0) near(lamps[focusIdx].x, lamps[focusIdx].y, t, REACH * 0.8, 'hand');
    // the room lighting itself
    // (the readers' lamps on the drawing's own clock; the rest once the room's filling has begun, ?lampfill=)
    if (!pinned && fillStart !== null) {
      if (roomStart === null) roomStart = roomFillStart(fillMode, fillStart, handAt, t);
      const ft = t - fillStart;
      const rt = roomStart === null ? -Infinity : t - roomStart;
      for (let i = 0; i < N; i++) {
        const s = S[i];
        if (s.on) continue;
        if (s.rest ? ft >= s.fillAt : rt >= s.fillAt) {
          s.on = true;
          s.t0 = roomPace.at((s.rest ? fillStart : roomStart!) + s.fillAt, t);
          click(i, t, s.t0, true);
        }
      }
    }
    // the pointer's nearness: lit lamps flare and their pools widen
    flareTarget.fill(0);
    const fp = pointerPlan ?? (focused && focusIdx >= 0 ? ([lamps[focusIdx].x, lamps[focusIdx].y] as [number, number]) : null);
    if (fp) {
      for (let i = 0; i < N; i++) {
        const d = Math.hypot(lamps[i].x - fp[0], lamps[i].y - fp[1]);
        if (d < FLARE) flareTarget[i] = 1 - (d / FLARE) * (d / FLARE);
      }
    }
    let changing = false;
    for (let i = 0; i < N; i++) {
      const s = S[i];
      const ft = flareTarget[i];
      s.flare += (ft - s.flare) * (1 - Math.exp(-dt / (ft > s.flare ? 0.12 : 0.8)));
      if (Math.abs(ft - s.flare) > 0.003) changing = true;
      let c = 0;
      let p = 0;
      let w = 1;
      if (s.on) {
        const a = t - s.t0;
        if (a < 0) {
          changing = true;
        } else {
          c = warmUp(a, s.jit);
          p = Math.min(c, 1 - Math.exp(-a / 0.16));
          w = 1 - Math.exp(-a / 0.45);
          if (a < 1.6) changing = true;
          // breathing, very slightly, each lamp on its own slow phase
          const b = 1 + 0.03 * Math.sin(t * (0.7 + 0.5 * s.jit) + s.jit * 40);
          c *= b * (1 + 0.45 * s.flare);
          p *= b * (1 + 0.8 * s.flare);
        }
      }
      if (Math.abs(core[i] - c) > 1e-4 || Math.abs(pool[i] - p) > 1e-4 || Math.abs(warm[i] - w) > 1e-3) dirty = true;
      core[i] = c;
      pool[i] = p;
      warm[i] = w;
    }
    const filling = !pinned && (fillStart === null || roomStart === null || t - roomStart < FILL + 3);
    return changing || filling;
  };

  let busy = true;
  const draw = () => {
    if (!alive) return;
    r.setLevels(core, pool, warm);
    r.render([focusIdx >= 0 ? lamps[focusIdx].x : 0, focusIdx >= 0 ? lamps[focusIdx].y : 0, focusVis]);
    dirty = false;
  };

  // let the buffers go when the passage is far off screen; make them again on the way back
  const ensure = (on: boolean) => {
    if (on && !alive) {
      alive = true;
      layout();
    } else if (!on && alive) {
      r.release();
      alive = false;
    }
  };

  layout();
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== lastW || Math.abs(host.getBoundingClientRect().height - cssH) > 1) {
      lastW = window.innerWidth;
      layout();
    }
  });
  new ResizeObserver(() => {
    const h = host.getBoundingClientRect();
    if (Math.abs(h.width - cssW) > 0.5 || Math.abs(h.height - cssH) > 0.5) layout();
    else {
      docTop = h.top + window.scrollY;
      if (gapEl) gapDocTop = gapEl.getBoundingClientRect().top + window.scrollY;
      stageDocTop = stage ? stage.getBoundingClientRect().top + window.scrollY : docTop;
      if (window.innerWidth < 960 && pin) pinDocCentre = pin.getBoundingClientRect().top + window.scrollY + cssH / 2;
    }
  }).observe(host);

  // --- the ghost pointer: once, a desk's lamps shown to answer the hand ---
  let ghostReady = false;
  if (!still) {
    ghost({
      name: 'lamps',
      el: host,
      frame: canvas,
      where: () => {
        if (!ghostReady || handLit > 0 || !alive || pinned || path) return null;
        const r = canvas.getBoundingClientRect();
        if (r.top < -2 || r.bottom > innerHeight + 2) return null;
        // the long desks right of the dais (screen right: east up, so the desks at 22.5°, -22.5°, 67.5°, -67.5°), the one
        // with fewest lamps lit whose run is clear of the words
        let best: GhostStep[] | null = null;
        let bestLit = Infinity;
        for (const k of [0, 7, 1, 6]) {
          const a = (22.5 + k * 45) * (Math.PI / 180);
          const at = (u: number, off: number): [number, number] => {
            const x = Math.cos(a) * u - Math.sin(a) * off;
            const y = Math.sin(a) * u + Math.cos(a) * off;
            return [r.left + cx + x * apo, r.top + cy - y * apo];
          };
          const lit = deskLamps[k].filter((i) => S[i].on).length;
          if (lit >= bestLit || lit > 4) continue;
          // in from beside the desk's inner end, then out along its spine to its far end
          const side = k === 0 || k === 1 ? 1 : -1;
          const pts = [at(0.3, side * 0.2), at(0.3, 0), at(0.6, 0), at(0.9, 0)];
          if (!pts.every(([x, y]) => openAt(x, y, 'a, button, summary, input, select, textarea, label, dialog, p, h1, h2, h3, li, figcaption'))) continue;
          bestLit = lit;
          // a breath at the desk's end, out along it at about a lamp every 0.2 s, a breath at its far end
          const inn = rest([{ x: pts[0][0], y: pts[0][1], ms: 0 }, ...glide(pts.slice(0, 2), 250, 650)], 1100);
          best = rest([...inn, ...glide(pts.slice(1), 1100, 2200).slice(1)], 3900);
        }
        return best;
      },
      move: (x, y) => {
        ghostPtr = [x, y];
        kick();
      },
      end: () => {
        ghostPtr = null;
        kick();
      },
    });
  }

  const api = {
    frame(st: LayerState) {
      const slotTop = docTop - st.scrollY;
      // the drawing's place on screen: with the slot, then held at the top of the screen while the stage lasts
      const top = Math.min(Math.max(0, slotTop), slotTop + stageH - cssH);
      // The water's iris, from the same pure functions the water uses (lab/_australia-passage.ts): its scroll target,
      // followed by the same critically damped follower, so the drawing goes exactly as the opening passes it and
      // comes back as it closes, the same both ways; the fades are pure functions of the followed iris.
      const gapTop = gapDocTop - st.scrollY;
      const tgt = gapEl ? planIrisTarget(gapTop, st.vh, st.vw, gapDocTop - stageDocTop, gapDocTop - pinDocCentre) : 0;
      const fdt = Math.max(0, st.now / 1000 - fadeT);
      fadeT = st.now / 1000;
      iris = st.reducedMotion ? { p: tgt, v: 0 } : followIris(iris, tgt, fdt);
      opCur = planOpacity(iris.p);
      txCur = planTextOpacity(iris.p);
      fading = iris.p !== tgt;
      const op = opCur.toFixed(3);
      if (pin && op !== lastOp) {
        pin.style.opacity = op;
        pin.style.pointerEvents = opCur > 0.3 ? 'auto' : 'none';
        lastOp = op;
      }
      // no text over the water: the sentence goes before the iris has opened beyond the dais
      const top2 = txCur.toFixed(3);
      if (textEl && top2 !== lastTextOp) textEl.style.opacity = lastTextOp = top2;
      visible = top < st.vh && top + cssH > 0 && opCur > 0;
      // while the drawing is the main thing on screen it owns the rail's caption (the photograph above has gone)
      const share = Math.max(0, Math.min(st.vh, top + cssH) - Math.max(0, top)) / st.vh;
      const owns = share > 0.6 && opCur > 0.5;
      if (owns !== ownsCaption) {
        ownsCaption = owns;
        if (owns) roomEl?.setAttribute('data-au-plan-now', '');
        else roomEl?.removeAttribute('data-au-plan-now');
      }
      // a new visit after the drawing has wholly left the screen: a blank sheet, drawn again from the start
      // (while the iris is part open the drawing counts as on screen, wherever it is: it is only faded under the water)
      const onScreen = (top < st.vh && top + cssH > 0 && iris.p < 1) || (iris.p > 0 && iris.p < 1) || (tgt > 0 && tgt < 1);
      if (planVisit(visit, onScreen, drawStart !== null) && !still && !st.reducedMotion && !pinned && !debug.startsWith('fill:') && !debug.startsWith('draw:')) restart();
      const near = top < st.vh * 2.5 && top + cssH > -st.vh * 2.5;
      ensure(near);
      if (!alive || !visible) return;
      const t = st.now / 1000;
      // the room's clocks run only while it is on screen: back after a while away, it carries on where it was
      // (no burst of lamps all at once, no replay of the drawing)
      if (lastSeen > 0 && t - lastSeen > 0.25) {
        const away = t - lastSeen;
        if (drawStart !== null) drawStart += away;
        if (fillStart !== null) fillStart += away;
        if (roomStart !== null) roomStart += away;
        if (exitStart !== null) exitStart += away;
        if (handAt !== null) handAt += away;
      }
      lastSeen = t;
      const dt = Math.min(0.1, t - lastT);
      lastT = t;
      focusVis += ((focused ? 1 : 0) - focusVis) * Math.min(1, dt * 10);
      if (Math.abs(focusVis - (focused ? 1 : 0)) > 0.01) dirty = true;
      if (still || st.reducedMotion) {
        // the still frame: the room fully lit, as photographed
        for (let i = 0; i < N; i++) {
          const on = pinned ? S[i].on : true;
          core[i] = pool[i] = warm[i] = on ? 1 : 0;
        }
        r.desk.fill(1);
        if (inkDirty) {
          ink.draw(99);
          inkDirty = false;
        }
        if (readersDirty && readers) {
          readers.drawKept();
          readersDirty = false;
        }
        if (dirty) draw();
        busy = false;
        return;
      }
      let pp: [number, number] | null = null;
      const ptr = touch ? { x: touch[0], y: touch[1] } : ghostPtr ? { x: ghostPtr[0], y: ghostPtr[1] } : st.pointer;
      const byGhost = !touch && !!ghostPtr;
      if (ptr) {
        const x = ptr.x - docLeft;
        const y = ptr.y - top;
        if (x >= 0 && x <= cssW && y >= 0 && y <= cssH) pp = toPlan(x, y);
      }
      if (path) {
        const a = (t - pathStart) * 0.11;
        const u = (a % 1) * 2 - 1;
        pp = [u * 0.95, 0.35 * Math.sin(u * 2.4) - 0.1];
      }
      if (pp) (window as unknown as { __planPtr?: number[] }).__planPtr = pp;
      // the drawing draws itself once it is well into view, its figures with it; the lamps begin as it finishes
      if (drawStart === null && top < st.vh * 0.85) drawStart = t;
      if (drawStart !== null) {
        const dt2 = t - drawStart;
        if (dt2 <= DRAW_S + 0.5 || inkDirty) {
          ink.draw(debug.startsWith('draw:') ? Number(debug.slice(5)) : dt2);
          inkDirty = false;
        }
        if (fillStart === null && dt2 >= DRAW_S - 0.3 && !debug.startsWith('draw:')) fillStart = t;
      }
      ghostReady = fillStart !== null && t - fillStart > 2.2 && opCur > 0.98 && Math.abs(top) < 2;
      busy = step(t, pp, dt, !pp || path ? 'silent' : byGhost ? 'ghost' : 'hand', byGhost ? GHOST_REACH : REACH) || !!pp || focusVis > 0.01 || (drawStart !== null && t - drawStart < DRAW_S + 0.5);
      // the readers: drawn in with the sheet; once the hand has lit the room (every lamp on and warm), they leave
      if (readers && drawStart !== null) {
        if (exitStart === null && readersMode !== 'stay' && fillStart !== null) {
          if (readersMode === 'leave') exitStart = fillStart + 4;
          else if (handLit >= HAND_LIT && S.every((s) => s.on && t - s.t0 > 0.3)) exitStart = t + 1.2;
        }
        const dclock = debug.startsWith('draw:') ? Number(debug.slice(5)) : pinned ? 99 : t - drawStart;
        const eclock = exitStart === null || t < exitStart ? null : t - exitStart;
        if (readersDirty || dclock < 3.3 || (eclock !== null && eclock < readers.exitDone + 0.5)) {
          readers.draw(dclock, eclock);
          readersDirty = false;
        }
      }
      // each desk's strip comes up with its lamps
      for (let k = 0; k < 8; k++) {
        let n = 0;
        for (const i of deskLamps[k]) if (core[i] > 0.5) n++;
        const want = Math.min(1, n / 3);
        const v = deskLevel[k] + (want - deskLevel[k]) * (1 - Math.exp(-dt / 0.7));
        if (Math.abs(v - r.desk[k]) > 1e-3) dirty = true;
        deskLevel[k] = v;
        r.desk[k] = v;
      }
      if (dirty) draw();
    },
    wants(st: LayerState) {
      const slotTop = docTop - st.scrollY;
      const top = Math.min(Math.max(0, slotTop), slotTop + stageH - cssH);
      const vis = (top < st.vh && top + cssH > 0 && lastOp !== '0.000') || fading;
      return vis && !still && !st.reducedMotion;
    },
  };
  (window as unknown as { __plan?: unknown }).__plan = {
    S,
    lamps,
    r,
    light(fx: number, fy: number) {
      near(...toPlan(fx * cssW, fy * cssH), performance.now() / 1000, REACH);
      dirty = true;
    },
    get fillStart() {
      return fillStart;
    },
    get roomStart() {
      return roomStart;
    },
    get handLit() {
      return handLit;
    },
    readers: () => (readers ? { ...readers.tally(exitStart === null ? null : performance.now() / 1000 - exitStart), exit: exitStart === null ? null : +(performance.now() / 1000 - exitStart).toFixed(1), n: readers.count } : null),
    fillMode,
    get drawStart() {
      return drawStart;
    },
    get alive() {
      return alive;
    },
    canvas,
  };
  return api;
}
