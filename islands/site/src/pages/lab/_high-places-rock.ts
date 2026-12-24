// The rock, drawn (High places room, piece 5): one Meteora rock and its monastery as a pen drawing that draws
// itself, from Jack's own photograph (DSC_7832, 4 May 2025).
//
// The strokes are made by pipeline/high_places_rock.py from the photograph (how is told there): the skyline and
// the near rock's edge (outline), cracks, streaks and the edges of shaded faces (structure), beds, hatching laid
// along the rock's grain with its spacing set by the photograph's tone, scrub as short broken marks and the far
// ridges are all placed by its pixels; the monastery's main lines (walls, eaves, windows, the tiles' edges in the
// tiles' red) are set by hand from it. Where the photograph's frame cut the rock (left, right, foot) the strokes
// are trimmed and thinned so the drawing runs out; nothing here knows of it, the strokes simply stop.
// records/generated/high-places/rock.json carries the sheet, the colours sampled from the photograph, the pens
// and the outline with its tails; rock.bin (about 100 KB) every other stroke in drawing order.
//
// The band paints no ground: every canvas is transparent and the page's own ground shows through.
//
// What is on screen (markup in _HighPlacesRock.astro), bottom to top:
//   1. the outline, as an SVG in the page's own markup: there from first paint, whatever the network does
//   2. one 2D canvas, the sheet: every finished stroke, drawn once and never again
//   3. while it draws, a second canvas of the same size: only the strokes the pen is part way along, cleared
//      and redrawn each frame (so a stroke is never painted twice over itself, which would bead a fine line)
// Both canvases are at the screen's own resolution (device pixels, up to 3x, MAX_MP at most: 3.65 MP in a
// 2000 x 1200 window at 2x, over the rooms' usual 2.5, because the brief asks for the screen's own pixels): every
// stroke is a vector path stroked there, never a picture of the drawing.
//
// The drawing: on its first arrival (the stage START or more on screen) the structure and hatching draw in
// over DRAW_S seconds on the piece's own clock, from the foot of the rock up to the roofs, the far ridges and
// the buildings last. Scroll only decides whether it is on screen. If the stage leaves the screen before the
// drawing is finished, the rest is laid at once, so every later arrival finds it complete; after that the
// canvas is a still picture and nothing here runs (no frame, no listener that draws).
//
// The pointer is the engraver's hand: while the drawing is unfinished, strokes within REACH of the pointer
// that have not begun are begun now, nearest first, HAND a frame, each a little faster than it would have
// been. Once the drawing is finished the pointer does nothing.
//
// It always finishes (Jack, October 5, 2026, asked for it to play faster, to finish before anyone can scroll past, and to hurry when someone scrolls). The
// module gives its page three things for that and does nothing with the scroll itself: hurry() runs the clock HURRY
// times as fast for HURRY_S after each call (a page that holds a wheel push calls it per push); floor(x) says the
// drawing is to be at least x of the way along (0..1; at 1 the rest is laid at once), which only ever moves it on;
// ready() and done() say whether a hold would be of any use. The room's use of them: photography/high-places/_meteora.ts.
//
// Still for reduced motion and below 960 px: the finished drawing, laid while the stage is still off screen.
// No work off screen or while the page is hidden. Without JavaScript the outline and the title stand.
// Debug: ?rock=<0..1> pins the drawing's progress (a share of DRAW_S); ?rock=done the finished drawing;
// ?rockperf keeps frame times (state().perf, and a line in the console when the drawing finishes).
//
// In a room where one heavy canvas draws at a time (photography/high-places/_meteora.ts; off by default, the lab
// page is as it was): mount(el, { paused: true }) and pause(on) hold the drawing's clock, so the pen neither sets
// out nor moves while another canvas has the frames (what is drawn stays; let go, it goes on from where it was);
// onLaying says when strokes are being laid at once, a few frames long, so the page can hold the other canvas.
import record from '../../atmosphere/records/generated/high-places/rock.json';
import binUrl from '../../atmosphere/records/generated/high-places/rock.bin?url';

/**
 * The monks' net (mountains-decisions.md, 6). The brief: draw it only where the photograph shows a winch tower
 * or hoist balcony. DSC_7832 at full size shows none: the one timber balcony (on the end of the long wing) stands
 * over a garden terrace, back from the cliff, with no rope or hook. So no net is drawn, and this stays false
 * until a frame fixes where a net hung.
 */
export const NET = false;

export const ROCK = {
  w: record.sheet.w,
  h: record.sheet.h,
  unit: record.sheet.unit,
  strokes: record.strokes,
  ink: record.colours.ink,
  roof: record.colours.roof,
} as const;

/** The band's length and the drawing's time. (Until October 5, 2026: 220 and 12, with the pen at 430 px a second and
 *  strokes of 0.16 to 1.4 s; Jack asked for it quicker, so the clock and the pen are both a third faster and the
 *  band, which no longer has to give a slow drawing its time, is 60 vh shorter.) */
export const BAND_VH = 160;
export const DRAW_S = 8;
/** The pens are given for a drawing this wide (CSS px) and scale with it. */
export const PEN_REF = 800;
/** The outline's pen in sheet px (the SVG's stroke-width). */
export const OUTLINE_PEN = (record.pens.outline * record.sheet.w) / PEN_REF;
/** The far ridges' ink: the drawing's at this alpha, so it holds on any pale ground (they are in the markup with the outline). */
export const RIDGE_ALPHA = record.ridge_ink;

const START = 0.35; // the share of the stage on screen at which the drawing begins
const SLIVER = 0.002; // less of the stage than this on screen counts as off screen
const TAIL = 0.35; // seconds: the last stroke begins this long before DRAW_S
const SPEED = 645; // CSS px a second: the pen along a stroke
const MIN_S = 0.11; // seconds: the shortest stroke
const MAX_S = 0.95;
const HURRY = 3; // the clock's pace while the page says the visitor is pushing on...
const HURRY_S = 0.15; // ...for this long after each push
const REACH = 0.105; // of the sheet's width: how near the pointer a stroke is begun early
const HAND = 3; // strokes the hand begins each frame
const HAND_FAST = 0.7; // a stroke begun by the hand takes this share of its time
const MAX_MP = 4.2; // each canvas, megapixels
const MIN_DEV = 0.7; // no pen thinner than this many device px
const CHUNK = 900; // strokes laid per frame when the finished drawing is laid at once

const KINDS = record.kinds as string[];
/** kinds the engraver's hand hurries (the hatching and the scrub; the long structure lines keep their time) */
const HAND_KINDS = new Set(['hatch', 'cross', 'scrub', 'bed'].map((k) => KINDS.indexOf(k)));

/** "about 6,700": the stroke count for the title, rounded to the hundred. */
export function strokeCountText(n: number = record.strokes): string {
  return (Math.round(n / 100) * 100).toLocaleString('en-US');
}

/** A hex colour at an alpha. */
function alpha(hex: string, a: number): string {
  return `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ')} / ${a})`;
}

interface Strokes {
  n: number;
  /** per stroke */
  style: Uint8Array;
  kind: Uint8Array;
  t0: Float32Array;
  off: Uint32Array;
  len: Float32Array;
  mx: Float32Array;
  my: Float32Array;
  /** per point: sheet px, and the length along the stroke so far */
  xy: Float32Array;
  cum: Float32Array;
  /** per style: kind, weight (the pen's multiple), its strokes in drawing order */
  styles: { kind: number; weight: number; list: Int32Array }[];
}

function parse(buf: ArrayBuffer): Strokes {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const k = ROCK.w / ROCK.unit;
  // count first
  let n = 0;
  let pts = 0;
  for (let o = 0; o + 8 <= u8.length; ) {
    const np = u8[o + 1];
    n++;
    pts += np;
    o += 8 + (np - 1) * 2;
  }
  const s: Strokes = {
    n,
    style: new Uint8Array(n),
    kind: new Uint8Array(n),
    t0: new Float32Array(n),
    off: new Uint32Array(n + 1),
    len: new Float32Array(n),
    mx: new Float32Array(n),
    my: new Float32Array(n),
    xy: new Float32Array(pts * 2),
    cum: new Float32Array(pts),
    styles: [],
  };
  const styleOf = new Map<number, number>();
  const lists: number[][] = [];
  let p = 0;
  let i = 0;
  for (let o = 0; o + 8 <= u8.length; i++) {
    const b0 = u8[o];
    const np = u8[o + 1];
    let si = styleOf.get(b0);
    if (si === undefined) {
      si = s.styles.length;
      styleOf.set(b0, si);
      s.styles.push({ kind: b0 >> 4, weight: 0.7 + 0.065 * (b0 & 15), list: new Int32Array(0) });
      lists.push([]);
    }
    lists[si].push(i);
    s.style[i] = si;
    s.kind[i] = b0 >> 4;
    s.t0[i] = dv.getUint16(o + 2, true) / 65535;
    let x = dv.getUint16(o + 4, true);
    let y = dv.getUint16(o + 6, true);
    o += 8;
    s.off[i] = p;
    s.xy[p * 2] = x * k;
    s.xy[p * 2 + 1] = y * k;
    s.cum[p] = 0;
    let l = 0;
    p++;
    for (let j = 1; j < np; j++, p++, o += 2) {
      x += dv.getInt8(o);
      y += dv.getInt8(o + 1);
      const px = x * k;
      const py = y * k;
      l += Math.hypot(px - s.xy[p * 2 - 2], py - s.xy[p * 2 - 1]);
      s.xy[p * 2] = px;
      s.xy[p * 2 + 1] = py;
      s.cum[p] = l;
    }
    s.len[i] = l;
    const mid = s.off[i] + (np >> 1);
    s.mx[i] = s.xy[mid * 2];
    s.my[i] = s.xy[mid * 2 + 1];
  }
  s.off[n] = p;
  s.styles.forEach((st, j) => (st.list = Int32Array.from(lists[j])));
  return s;
}

export interface RockOptions {
  /** start with the drawing's clock held (see pause) */
  paused?: boolean;
  /** told when strokes start being laid at once (the finished drawing, the rest after leaving), and when that is done */
  onLaying?: (on: boolean) => void;
}
export interface RockHandle {
  destroy(): void;
  /** Hold the drawing's clock, or let it go: held, the pen neither sets out nor moves. */
  pause(on: boolean): void;
  /** The visitor is pushing on: the clock runs HURRY times as fast for HURRY_S from now. */
  hurry(): void;
  /** The drawing is to be at least this far along (0..1); at 1 the rest is laid at once. Only ever moves it on. */
  floor(x: number): void;
  /** Its strokes are in hand: it draws, or will as soon as it has the window and its clock is let go. */
  ready(): boolean;
  /** Nothing is left to draw (finished, or being laid at once, or a still). */
  done(): boolean;
  /** What the drawing is doing now (for the checks). */
  state(): Record<string, number | string | boolean>;
}

export function mount(el: HTMLElement, options: RockOptions = {}): RockHandle {
  const stage = el.querySelector<HTMLElement>('[data-rock-stage]')!;
  const sheet = el.querySelector<HTMLElement>('[data-rock-sheet]')!;
  const ink = el.querySelector<HTMLCanvasElement>('[data-rock-ink]')!;
  const live = el.querySelector<HTMLCanvasElement>('[data-rock-live]')!;
  const q = new URLSearchParams(location.search);
  const dbg = q.get('rock');
  const pinDone = dbg === 'done';
  const pin = dbg !== null && !pinDone && dbg !== '' && Number.isFinite(Number(dbg)) ? Math.min(1, Math.max(0, Number(dbg))) : null;
  const perf = q.has('rockperf');

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  const still = () => reduce.matches || narrow.matches || pinDone;
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };

  const inkCtx = ink.getContext('2d')!;
  const liveCtx = live.getContext('2d')!;
  const inkOf = (kind: number) => (KINDS[kind] === 'roof' ? ROCK.roof : KINDS[kind] === 'ridge' ? alpha(ROCK.ink, RIDGE_ALPHA) : ROCK.ink);

  let S: Strokes | null = null;
  let loading = false;
  let dead = false;
  /** outline: only the SVG; drawing: on the clock; laying: strokes being laid at once; done; pinned (debug) */
  let phase: 'outline' | 'drawing' | 'laying' | 'done' | 'pinned' = 'outline';
  let near = false;
  let visible = false;
  let held = false;
  let paused = !!options.paused;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let hurryUntil = 0; // ms, the frame clock's
  let floorX = 0;

  // --- layout: the sheet on whole device pixels, the canvases at the screen's resolution --------------
  let cssW = 0;
  let cssH = 0;
  let scale = 0; // device px to a sheet px
  let pens: number[] = []; // per style, sheet px
  const layout = () => {
    const dpr0 = Math.min(3, window.devicePixelRatio || 1);
    // the box CSS gives the sheet, then its size and its place snapped to whole device pixels (a canvas resampled
    // by a fraction of a pixel is soft)
    for (const k of ['width', 'height', 'left', 'top', 'right', 'bottom', 'margin'] as const) sheet.style[k] = '';
    const r = sheet.getBoundingClientRect();
    if (r.width < 2) return false;
    const dpr = Math.min(dpr0, Math.sqrt((MAX_MP * 1e6) / Math.max(1, r.width * r.height)));
    const real = window.devicePixelRatio || 1;
    const wDev = Math.max(2, Math.round(r.width * real));
    const hDev = Math.max(2, Math.round((wDev * ROCK.h) / ROCK.w));
    sheet.style.width = `${wDev / real}px`;
    sheet.style.height = `${hDev / real}px`;
    if (getComputedStyle(sheet).position === 'absolute') {
      // on the stage: across, on the window's own pixel grid (the stage does not move sideways); down, on the stage's
      const st = stage.getBoundingClientRect();
      const r2 = sheet.getBoundingClientRect();
      const snap = (v: number) => Math.round(v * real) / real;
      sheet.style.left = `${snap(r2.left) - st.left}px`;
      sheet.style.top = `${snap(r2.top - st.top)}px`;
      sheet.style.right = 'auto';
      sheet.style.bottom = 'auto';
      sheet.style.margin = '0';
    }
    const w = Math.round((wDev / real) * dpr);
    const h = Math.round((hDev / real) * dpr);
    const changed = w !== ink.width || h !== ink.height;
    cssW = wDev / real;
    cssH = hDev / real;
    if (changed) {
      ink.width = w;
      ink.height = h;
      scale = w / ROCK.w;
      if (S) pens = S.styles.map((st) => Math.max(((record.pens as Record<string, number>)[KINDS[st.kind]] * st.weight * ROCK.w) / PEN_REF, MIN_DEV / scale));
    }
    return changed;
  };
  const sizeLive = (onOff: boolean) => {
    const w = onOff ? ink.width : 0;
    const h = onOff ? ink.height : 0;
    if (live.width !== w || live.height !== h) {
      live.width = w;
      live.height = h;
    }
    live.style.display = onOff ? 'block' : 'none';
  };
  const prep = (ctx: CanvasRenderingContext2D) => {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  // --- strokes into a path ---------------------------------------------------------------------------
  let draws = 0;
  const whole = (ctx: CanvasRenderingContext2D, i: number) => {
    const s = S!;
    const a = s.off[i];
    const b = s.off[i + 1];
    ctx.moveTo(s.xy[a * 2], s.xy[a * 2 + 1]);
    for (let p = a + 1; p < b; p++) ctx.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
  };
  const part = (ctx: CanvasRenderingContext2D, i: number, f: number) => {
    const s = S!;
    const a = s.off[i];
    const b = s.off[i + 1];
    const upto = f * s.len[i];
    ctx.moveTo(s.xy[a * 2], s.xy[a * 2 + 1]);
    let p = a + 1;
    for (; p < b && s.cum[p] <= upto; p++) ctx.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
    if (p < b) {
      const c0 = s.cum[p - 1];
      const t = (upto - c0) / Math.max(1e-6, s.cum[p] - c0);
      const x0 = s.xy[p * 2 - 2];
      const y0 = s.xy[p * 2 - 1];
      ctx.lineTo(x0 + (s.xy[p * 2] - x0) * t, y0 + (s.xy[p * 2 + 1] - y0) * t);
    }
  };
  const strokeStyle = (ctx: CanvasRenderingContext2D, si: number) => {
    ctx.strokeStyle = inkOf(S!.styles[si].kind);
    ctx.lineWidth = pens[si];
  };

  // --- the schedule ----------------------------------------------------------------------------------
  /** 0 not begun, 1 the pen is on it, 2 down */
  let st = new Uint8Array(0);
  let s0 = new Float32Array(0);
  let du = new Float32Array(0);
  let act: number[][] = [];
  let nextIdx = 0;
  let down = 0;
  let cells: Int32Array[] = [];
  const GRID = 24; // across; cells of the pointer's index
  let gridH = 0;
  const schedule = () => {
    const s = S!;
    st = new Uint8Array(s.n);
    s0 = new Float32Array(s.n);
    du = new Float32Array(s.n);
    act = s.styles.map(() => []);
    nextIdx = 0;
    down = 0;
    const cssPerSheet = cssW / ROCK.w;
    for (let i = 0; i < s.n; i++) {
      s0[i] = s.t0[i] * (DRAW_S - TAIL);
      du[i] = Math.min(MAX_S, Math.max(MIN_S, MIN_S * 0.6 + (s.len[i] * cssPerSheet) / SPEED));
    }
    // the last stroke is down by DRAW_S
    for (let i = 0; i < s.n; i++) if (s0[i] + du[i] > DRAW_S) du[i] = Math.max(0.05, DRAW_S - s0[i]);
    const cell = ROCK.w / GRID;
    gridH = Math.ceil(ROCK.h / cell);
    const tmp: number[][] = Array.from({ length: GRID * gridH }, () => []);
    for (let i = 0; i < s.n; i++) {
      if (!HAND_KINDS.has(s.kind[i])) continue;
      const cx = Math.min(GRID - 1, Math.max(0, Math.floor(s.mx[i] / cell)));
      const cy = Math.min(gridH - 1, Math.max(0, Math.floor(s.my[i] / cell)));
      tmp[cy * GRID + cx].push(i);
    }
    cells = tmp.map((a) => Int32Array.from(a));
  };

  // --- the engraver's hand ---------------------------------------------------------------------------
  let ptr: { x: number; y: number } | null = null; // sheet px
  let pulled = 0;
  const hand = () => {
    if (!ptr || !S) return;
    const s = S;
    const R = REACH * ROCK.w;
    const cell = ROCK.w / GRID;
    const x0 = Math.max(0, Math.floor((ptr.x - R) / cell));
    const x1 = Math.min(GRID - 1, Math.floor((ptr.x + R) / cell));
    const y0 = Math.max(0, Math.floor((ptr.y - R) / cell));
    const y1 = Math.min(gridH - 1, Math.floor((ptr.y + R) / cell));
    // the HAND nearest strokes not yet begun
    const best: number[] = [];
    const bestD: number[] = [];
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = cells[cy * GRID + cx];
        for (let k = 0; k < list.length; k++) {
          const i = list[k];
          if (st[i] !== 0) continue;
          const d = Math.hypot(s.mx[i] - ptr.x, s.my[i] - ptr.y);
          if (d > R) continue;
          let j = best.length;
          if (j < HAND) {
            best.push(i);
            bestD.push(d);
          } else if (d >= bestD[j - 1]) continue;
          else {
            j--;
            best[j] = i;
            bestD[j] = d;
          }
          for (; j > 0 && bestD[j] < bestD[j - 1]; j--) {
            [best[j], best[j - 1]] = [best[j - 1], best[j]];
            [bestD[j], bestD[j - 1]] = [bestD[j - 1], bestD[j]];
          }
        }
      }
    }
    for (const i of best) {
      st[i] = 1;
      s0[i] = clock;
      du[i] *= HAND_FAST;
      act[s.style[i]].push(i);
      pulled++;
    }
  };

  // --- a frame of the drawing ------------------------------------------------------------------------
  let liveDirty = false;
  const step = () => {
    const s = S!;
    while (nextIdx < s.n && s0[nextIdx] <= clock) {
      if (st[nextIdx] === 0) {
        st[nextIdx] = 1;
        act[s.style[nextIdx]].push(nextIdx);
      }
      nextIdx++;
    }
    hand();
    if (liveDirty) {
      liveCtx.setTransform(1, 0, 0, 1, 0, 0);
      liveCtx.clearRect(0, 0, live.width, live.height);
      liveDirty = false;
    }
    prep(inkCtx);
    prep(liveCtx);
    for (let si = 0; si < act.length; si++) {
      const a = act[si];
      if (!a.length) continue;
      let anyDown = false;
      let anyLive = false;
      inkCtx.beginPath();
      liveCtx.beginPath();
      for (let k = a.length - 1; k >= 0; k--) {
        const i = a[k];
        const f = (clock - s0[i]) / du[i];
        if (f >= 1) {
          whole(inkCtx, i);
          st[i] = 2;
          down++;
          a[k] = a[a.length - 1];
          a.pop();
          anyDown = true;
        } else if (f > 0) {
          part(liveCtx, i, 1 - (1 - f) * (1 - f));
          anyLive = true;
        }
      }
      if (anyDown) {
        strokeStyle(inkCtx, si);
        inkCtx.stroke();
        draws++;
      }
      if (anyLive) {
        strokeStyle(liveCtx, si);
        liveCtx.stroke();
        draws++;
        liveDirty = true;
      }
    }
  };

  // --- laying strokes at once (the finished drawing, a pinned state, the rest after leaving) -------------
  /** Strokes not yet down, by style, laid CHUNK a frame; `upto` pins the clock (strokes part way are laid part way). */
  let lay: { si: number; k: number; upto: number | null; then: () => void } | null = null;
  const layStep = () => {
    if (!lay || !S) return;
    const s = S;
    prep(inkCtx);
    let budget = CHUNK;
    while (budget > 0 && lay.si < s.styles.length) {
      const list = s.styles[lay.si].list;
      inkCtx.beginPath();
      let any = false;
      for (; lay.k < list.length && budget > 0; lay.k++) {
        const i = list[lay.k];
        if (st[i] === 2) continue;
        if (lay.upto === null) {
          whole(inkCtx, i);
          st[i] = 2;
          down++;
        } else {
          const f = (lay.upto - s0[i]) / du[i];
          if (f <= 0) continue;
          if (f >= 1) {
            whole(inkCtx, i);
            st[i] = 2;
            down++;
          } else part(inkCtx, i, 1 - (1 - f) * (1 - f));
        }
        any = true;
        budget--;
      }
      if (any) {
        strokeStyle(inkCtx, lay.si);
        inkCtx.stroke();
        draws++;
      }
      if (lay.k >= list.length) {
        lay.si++;
        lay.k = 0;
      }
    }
    if (lay.si >= s.styles.length) {
      const then = lay.then;
      lay = null;
      then();
      options.onLaying?.(false);
    }
  };
  const finished = () => {
    phase = 'done';
    sizeLive(false);
    ink.style.visibility = 'visible';
    el.dataset.rock = 'done';
    stop();
    if (perf) report();
  };
  /** Lay everything not yet down; the sheet is shown when it is whole (hidden meanwhile only if nothing was on it). */
  const finish = () => {
    if (!S || phase === 'done' || phase === 'laying') return;
    const fresh = phase === 'outline';
    phase = 'laying';
    for (const a of act) a.length = 0;
    if (liveDirty) {
      liveCtx.setTransform(1, 0, 0, 1, 0, 0);
      liveCtx.clearRect(0, 0, live.width, live.height);
      liveDirty = false;
    }
    sizeLive(false);
    if (fresh) ink.style.visibility = 'hidden';
    lay = { si: 0, k: 0, upto: null, then: finished };
    options.onLaying?.(true);
    wake();
  };
  const pinAt = (p: number) => {
    if (!S) return;
    phase = 'laying';
    sizeLive(false);
    ink.style.visibility = 'hidden';
    lay = {
      si: 0,
      k: 0,
      upto: p * DRAW_S,
      then: () => {
        phase = 'pinned';
        ink.style.visibility = 'visible';
        el.dataset.rock = 'pinned';
        stop();
      },
    };
    options.onLaying?.(true);
    wake();
  };

  // --- the clock -------------------------------------------------------------------------------------
  const times: number[] = [];
  const work: number[] = [];
  const slow: string[] = []; // frames more than 20 ms after the one before, by the drawing's clock
  let frames = 0;
  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const t0 = perf ? performance.now() : 0;
    frames++;
    if (phase === 'laying') {
      layStep();
    } else if (phase === 'drawing') {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      if (perf && last) {
        times.push(now - last);
        if (now - last > 20) slow.push(`${clock.toFixed(2)}s:${Math.round(now - last)}ms`);
      }
      last = now;
      clock = Math.max(clock + dt * (now < hurryUntil ? HURRY : 1), floorX * DRAW_S);
      step();
      if (down >= S!.n) finished();
    }
    if (perf) work.push(performance.now() - t0);
    if (phase === 'drawing' || lay) wake();
  };
  const canRun = () => !dead && !document.hidden && ((phase === 'drawing' && visible && !paused) || (phase === 'laying' && lay !== null));
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }
  const begin = () => {
    if (!S || phase !== 'outline' || still() || pin !== null || paused) return;
    phase = 'drawing';
    el.dataset.rock = 'drawing';
    clock = 0;
    last = 0;
    sizeLive(true);
    wake();
  };

  // --- data ------------------------------------------------------------------------------------------
  const ready = () => {
    layout();
    pens = S!.styles.map((s) => Math.max(((record.pens as Record<string, number>)[KINDS[s.kind]] * s.weight * ROCK.w) / PEN_REF, MIN_DEV / scale));
    schedule();
    el.dataset.rock = 'ready';
    if (pin !== null) pinAt(pin);
    else if (still() || floorX >= 1) finish();
    else if (held) begin();
  };
  const load = async () => {
    if (loading || S) return;
    loading = true;
    el.dataset.rock = 'loading';
    try {
      const res = await fetch(binUrl);
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = await res.arrayBuffer();
      if (dead) return;
      S = parse(buf);
      ready();
    } catch (e) {
      console.warn('the rock: its strokes could not be fetched', e);
      el.dataset.rock = 'failed';
      loading = false;
    }
  };

  // --- arriving and leaving --------------------------------------------------------------------------
  const nearIO = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting || near) return;
      near = true;
      void load();
    },
    { rootMargin: '100% 0px 100% 0px' },
  );
  nearIO.observe(stage);
  cleanup.push(() => nearIO.disconnect());
  const seeIO = new IntersectionObserver(
    ([e]) => {
      // a stage whose edge only touches the window's, or shows a sliver of a pixel, is not on screen
      visible = e.isIntersecting && e.intersectionRatio >= SLIVER;
      held = e.intersectionRatio >= START;
      if (held && phase === 'outline' && S) begin();
      // gone before it was finished: the rest is laid now, so the next arrival finds it whole
      if (!visible && phase === 'drawing') {
        stop();
        finish();
      }
      wake();
    },
    { threshold: [0, SLIVER, START] },
  );
  seeIO.observe(stage);
  cleanup.push(() => seeIO.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) stop();
    else wake();
  });
  on(stage, 'pointermove', (e: PointerEvent) => {
    if (phase !== 'drawing' || e.pointerType === 'touch') {
      ptr = null;
      return;
    }
    const r = sheet.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * ROCK.w;
    const y = ((e.clientY - r.top) / r.height) * ROCK.h;
    ptr = x >= 0 && y >= 0 && x <= ROCK.w && y <= ROCK.h ? { x, y } : null;
  });
  on(stage, 'pointerleave', () => (ptr = null));

  const relayout = () => {
    if (dead || !S) {
      layout();
      return;
    }
    if (!layout()) return;
    // a new size: every stroke that was down is laid again at the new resolution
    if (phase === 'drawing') {
      sizeLive(true);
      liveDirty = false;
      prep(inkCtx);
      for (let si = 0; si < S.styles.length; si++) {
        inkCtx.beginPath();
        let any = false;
        for (const i of S.styles[si].list) {
          if (st[i] === 2) {
            whole(inkCtx, i);
            any = true;
          }
        }
        if (any) {
          strokeStyle(inkCtx, si);
          inkCtx.stroke();
          draws++;
        }
      }
      return;
    }
    if (phase === 'done' || phase === 'laying' || phase === 'pinned') {
      st.fill(0);
      down = 0;
      if (pin !== null) pinAt(pin);
      else {
        phase = 'outline';
        finish();
      }
    }
  };
  const ro = new ResizeObserver(() => relayout());
  ro.observe(stage);
  cleanup.push(() => ro.disconnect());
  const choose = () => {
    // reduced motion switched on, or the window narrowed, part way: the finished drawing
    if (S && still() && (phase === 'outline' || phase === 'drawing')) {
      stop();
      finish();
    }
    relayout();
  };
  on(reduce, 'change', choose);
  on(narrow, 'change', choose);

  function report() {
    if (!times.length) return;
    const a = [...times].sort((x, y) => x - y);
    const w = [...work].sort((x, y) => x - y);
    console.log(
      `the rock: ${times.length} frames in ${clock.toFixed(1)} s; between frames median ${a[a.length >> 1].toFixed(1)} ms, p99 ${a[Math.floor(a.length * 0.99)].toFixed(1)} ms, worst ${a[a.length - 1].toFixed(1)} ms; script per frame median ${w[w.length >> 1].toFixed(2)} ms, worst ${w[w.length - 1].toFixed(2)} ms; ${pulled} strokes begun by the pointer`,
    );
  }

  layout();
  sizeLive(false);

  return {
    destroy() {
      dead = true;
      stop();
      if (lay) options.onLaying?.(false);
      for (const fn of cleanup) fn();
      ink.width = ink.height = 0;
      live.width = live.height = 0;
    },
    pause(on) {
      if (on === paused) return;
      paused = on;
      if (on) {
        // (what is laying is let finish: it is a few frames, and the page holds the other canvas for them)
        if (phase === 'drawing') stop();
        return;
      }
      if (held && phase === 'outline' && S) begin();
      wake();
    },
    hurry() {
      hurryUntil = performance.now() + HURRY_S * 1000;
    },
    floor(x) {
      const f = Math.min(1, Math.max(0, x));
      if (!(f > floorX)) return;
      floorX = f;
      if (!S || pin !== null || phase === 'done' || phase === 'laying' || phase === 'pinned') return;
      if (f >= 1) {
        stop();
        finish();
      } else wake();
    },
    ready: () => !!S && pin === null,
    done: () => phase === 'done' || phase === 'laying' || phase === 'pinned' || still(),
    state() {
      const a = [...times].sort((x, y) => x - y);
      const w = [...work].sort((x, y) => x - y);
      return {
        phase,
        loaded: !!S,
        strokes: S ? S.n : 0,
        down,
        active: act.reduce((n, l) => n + l.length, 0),
        clock: Math.round(clock * 1000) / 1000,
        visible,
        held,
        paused,
        floor: Math.round(floorX * 1000) / 1000,
        hurried: performance.now() < hurryUntil,
        running: raf !== 0,
        frames,
        draws,
        pulled,
        canvas: `${ink.width}x${ink.height}`,
        live: `${live.width}x${live.height}`,
        mp: Math.round((ink.width * ink.height) / 1e4) / 100,
        css: `${Math.round(cssW * 100) / 100}x${Math.round(cssH * 100) / 100}`,
        perfFrames: times.length,
        perfWorst: a.length ? Math.round(a[a.length - 1] * 10) / 10 : 0,
        perfP99: a.length ? Math.round(a[Math.floor(a.length * 0.99)] * 10) / 10 : 0,
        perfMedian: a.length ? Math.round(a[a.length >> 1] * 10) / 10 : 0,
        perfOver20: a.filter((x) => x > 20).length,
        workWorst: w.length ? Math.round(w[w.length - 1] * 100) / 100 : 0,
        workMedian: w.length ? Math.round(w[w.length >> 1] * 100) / 100 : 0,
        perfSlow: slow.join(' '),
      };
    },
  };
}
