// The range, drawn (Wyoming room, study): the Teton range from the ranch gate as a pen drawing that draws itself,
// in the hand of the Meteora rock (_high-places-rock.ts, whose clock and canvases this follows).
//
// The strokes are made by pipeline/wyoming_range_pen.py from the room's range record (the ranch gate's view over
// the USGS 3DEP elevation model, the record's skyline, glaciers and named peaks; how is told there): the skyline,
// the ridges that stand in front of farther ground, the couloirs and the ribs and gullies of every face (from the
// elevation model's own relief), hatching laid down the fall line with its spacing set by the modelled sun of one
// real hour (records/generated/wyoming/range-pen.json: sun) and broken short in the light, the snowfields left as
// paper, the timber as small conifers on the lower slopes up to the treeline and close in a dark belt along the
// range's foot. Below the range, the sage flat in front of the gate, drawn (not measured) from Jack's photographs of
// it: stipple and fine level dashes closest far off and opening towards the viewer, sagebrush in tufts of short
// radiating strokes, small and many at the trees, large at the foot of the sheet. Where the strip's sides cut it the
// strokes are trimmed and thinned so the drawing runs out. In front of it all, Moosehead Ranch's gate (drawn from
// Jack's photograph of it): the log uprights, the log across their tops with the ranch's brand hanging from it in
// iron over the road, the pole gate in the right span, the fences running off to the sides. The sheet has paper
// added above the range for the gate's top log (record.sheet.top_px), clear of where the peak finder looks.
// range-pen.json carries the sheet, the pens, the skyline (in the markup, _WyomingRangePen.astro) and the peaks;
// range-pen.bin (about 380 KB, some 44,000 marks in 10,000 records) every other mark in drawing order, in the rock's
// layout with a pen lift: a record of trees, bushes or dashes is many marks, the pen lifted between them (moveTo).
//
// The strip paints no ground: every canvas is transparent and the page's own ground shows through. The ink is a
// parameter (mount's `ink`, or the element's --pen-ink); the starting point is the rock's blue-black.
//
// What is on screen, bottom to top:
//   1. the skyline, an SVG in the page's markup (there from first paint, and without JavaScript)
//   2. one 2D canvas, the sheet: every finished stroke, drawn once and never again
//   3. while it draws, a second canvas of the same size: only the strokes the pen is part way along
//   4. the peak's name, when the pointer is on the skyline
// Both canvases are at the screen's own resolution (device px, at most MAX_MP each; about 3.2 MP for the strip in the
// room at 2000 x 1200, 2x).
//
// The drawing: when the strip is START or more on screen for the first time, it draws on its own clock over DRAW_S
// seconds: the skyline left to right first (the SVG's own line, revealed along its length), then the ridges and
// the hatching from the summits down with the slopes' timber, the belt at the foot (left to right), then the flat
// from its far edge forward, the big bushes at the foot last; then, every other stroke finished, the gate (from
// GATE_S0): the fences from the sides inward, the uprights rising from the ground, the log across, their shading
// and shadows, the brand last. The gate claims its paper: a "paper" record is a part's silhouette, cleared of the
// drawing under it (destination-out) as that part begins, so the gate is drawn over the finished view and nothing
// shows through it; the skyline's stretches behind it are hidden then. Scroll only decides whether it is on screen.
// If it leaves the screen unfinished, the rest is laid at once; afterwards it is a still picture and nothing here
// runs but the pointer's one listener.
//
// The peak finder: the pointer along the skyline names the peak under it with its height in feet, in small type
// set over the summit with a hairline down to it. Nothing else answers the pointer.
//
// Still for reduced motion and below 960 px: the finished drawing, laid while the strip is still off screen.
// No work off screen or while the page is hidden.
// Debug: ?pen=<0..1> pins the drawing's progress (a share of DRAW_S); ?pen=done the finished drawing; ?penperf
// keeps frame times (state().perf, and a line in the console when the drawing finishes).
import record from '../../atmosphere/records/generated/wyoming/range-pen.json';
import binUrl from '../../atmosphere/records/generated/wyoming/range-pen.bin?url';

export const RANGE_PEN = {
  w: record.sheet.w,
  h: record.sheet.h,
  unit: record.sheet.unit,
  strokes: record.strokes,
  ink: record.ink,
} as const;

/** The drawing's time, seconds (the pipeline's PAGE_DRAW_S). */
export const DRAW_S = 8.8; // 11 until October 6; Jack asked for it 20% faster
/** The skyline's share of it (it is drawn first, left to right). */
const SKY_T: number = record.sky_t;
const START = 0.5; // the share of the strip on screen at which the drawing begins
const SLIVER = 0.002;
const TAIL = 0.4; // seconds: the last stroke begins this long before DRAW_S
const SPEED = 325; // CSS px a second: the pen along a stroke (260 until October 6, 20% faster)
const MIN_S = 0.12;
const MAX_S = 0.9;
// The strip is 1,650 by 500 CSS px in the room at Jack's window: 3.3 MP at 2x. Held to 2.5 MP its fine strokes (the
// flat's stipple, the trees) were resampled soft, so this canvas is allowed a little more; the live one is the same.
const MAX_MP = 3.4;
const MIN_DEV = 0.75; // no pen thinner than this many device px
const CHUNK = 1200; // strokes laid a frame when laid at once
/** How near the skyline (CSS px) the pointer must be to name a peak, above it and below it. */
const FIND_ABOVE = 70;
const FIND_BELOW = 40;
/** How far from a summit (degrees of bearing) the pointer may be and still name it. */
const FIND_DEG = 1.3;

const KINDS = record.kinds as string[];
const PENS = record.pens as Record<string, number>;
/** The gate's kinds: drawn last, over the paper its silhouette clears (see the header). */
const GATE = new Set(((record as { gate?: { kinds?: string[] } }).gate?.kinds ?? []).map((name) => KINDS.indexOf(name)));
/** The kind whose records are not stroked: closed shapes cleared of the drawing under them (destination-out). */
const PAPER = KINDS.indexOf('paper');
/** When the gate begins, seconds: every other stroke is finished by then. */
const GATE_S0 = ((record as { gate?: { t0?: number } }).gate?.t0 ?? 1) * (DRAW_S - TAIL);
const [WQ0, WQ1] = record.weight_q as [number, number];

/** "about 2,600": the stroke count, to the hundred. */
export function strokeCountText(n: number = record.strokes): string {
  return (Math.round(n / 100) * 100).toLocaleString('en-US');
}

/** The ink's alpha for a stroke of this kind and weight (the far ridges and skyline lighter; as the pipeline's). */
export function alphaOf(kind: string, w: number): number {
  if (kind === 'ridge' || kind === 'skyline') return Math.min(1, Math.max(0.42, 0.42 + (0.58 * (w - 0.6)) / 0.5));
  return 1;
}

function rgba(hex: string, a: number): string {
  const h = hex.trim();
  if (/^#[0-9a-f]{6}$/i.test(h)) return `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ')} / ${a})`;
  return h; // a colour the page gave in another form: its own alpha
}

interface Strokes {
  n: number;
  style: Uint8Array;
  kind: Uint8Array;
  t0: Float32Array;
  off: Uint32Array;
  len: Float32Array;
  xy: Float32Array;
  /** per point: 1 where the pen was lifted to it (a moveTo), else 0 */
  mv: Uint8Array;
  cum: Float32Array;
  styles: { kind: number; weight: number; list: Int32Array }[];
  /** the styles in the order they are laid: the range and the flat, then the gate's paper, then the gate */
  order: number[];
}

/** The kinds whose records are dashes, a pair of points each (the pen lifted between pairs). */
const PAIRS = new Set(((record as { pairs?: string[] }).pairs ?? []).map((name) => KINDS.indexOf(name)));
/** How much of a lift's distance counts towards the pen's time along a record (the hand moving between marks). */
const AIR = 0.3;

function parse(buf: ArrayBuffer): Strokes {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const k = RANGE_PEN.w / RANGE_PEN.unit;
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
    xy: new Float32Array(pts * 2),
    mv: new Uint8Array(pts),
    cum: new Float32Array(pts),
    styles: [],
    order: [],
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
      s.styles.push({ kind: b0 >> 4, weight: WQ0 + WQ1 * (b0 & 15), list: new Int32Array(0) });
      lists.push([]);
    }
    lists[si].push(i);
    s.style[i] = si;
    s.kind[i] = b0 >> 4;
    s.t0[i] = dv.getUint16(o + 2, true) / 65535;
    let x = dv.getUint16(o + 4, true);
    let y = dv.getUint16(o + 6, true);
    o += 8;
    const pairs = PAIRS.has(b0 >> 4);
    s.off[i] = p;
    s.xy[p * 2] = x * k;
    s.xy[p * 2 + 1] = y * k;
    s.mv[p] = 1;
    s.cum[p] = 0;
    let l = 0;
    let lift = false;
    const p0 = p;
    p++;
    for (let j = 1; j < np; j++, o += 2) {
      const dx = dv.getInt8(o);
      const dy = dv.getInt8(o + 1);
      if (dx === -128 && dy === -128) {
        lift = true; // the next step is made with the pen up
        continue;
      }
      x += dx;
      y += dy;
      const px = x * k;
      const py = y * k;
      const up = lift || (pairs && (p - p0) % 2 === 0);
      lift = false;
      const d = Math.hypot(px - s.xy[p * 2 - 2], py - s.xy[p * 2 - 1]);
      l += up ? AIR * d : d;
      s.xy[p * 2] = px;
      s.xy[p * 2 + 1] = py;
      s.mv[p] = up ? 1 : 0;
      s.cum[p] = l;
      p++;
    }
    s.len[i] = l;
  }
  s.off[n] = p;
  s.styles.forEach((st, j) => (st.list = Int32Array.from(lists[j])));
  const rank = (si: number) => (s.styles[si].kind === PAPER ? 1 : GATE.has(s.styles[si].kind) ? 2 : 0);
  s.order = s.styles.map((_, j) => j).sort((a, b) => rank(a) - rank(b) || a - b);
  return s;
}

export interface RangePenOptions {
  /** the ink (any CSS colour; a #rrggbb hex keeps the far lines' alpha). Default: --pen-ink on the element, else the rock's. */
  ink?: string;
  /** start with the drawing's clock held (see pause) */
  paused?: boolean;
}
export interface RangePenHandle {
  destroy(): void;
  /** Hold the drawing's clock, or let it go. */
  pause(on: boolean): void;
  state(): Record<string, number | string | boolean>;
}

interface Peak {
  name: string;
  height_ft: number;
  bearing_deg: number;
  x: number;
  y: number;
}
const PEAKS = record.peaks as Peak[];
const SKY_Y = record.sky_y as number[];
const DEG_PX = 1 / record.window.deg_per_px_across;

export function mount(el: HTMLElement, options: RangePenOptions = {}): RangePenHandle {
  const sheet = el.querySelector<HTMLElement>('[data-pen-sheet]')!;
  const ink = el.querySelector<HTMLCanvasElement>('[data-pen-ink]')!;
  const live = el.querySelector<HTMLCanvasElement>('[data-pen-live]')!;
  const svg = el.querySelector<SVGSVGElement>('[data-pen-sky]')!;
  const label = el.querySelector<HTMLElement>('[data-pen-peak]');
  const skyPaths = Array.from(svg.querySelectorAll<SVGPathElement>('path[data-len]'));
  const skyTails = Array.from(svg.querySelectorAll<SVGPathElement>('path[data-tail]'));
  // the stretches of the skyline that pass behind the gate: hidden when the gate's paper there is cleared
  const under = Array.from(svg.querySelectorAll<SVGPathElement>('path[data-under]')).map((p) => ({
    p,
    t: Number(p.dataset.under) * (DRAW_S - TAIL),
    hid: false,
  }));
  /** hide the skyline behind the gate up to this time (Infinity: all of it; -1: none) */
  const hideUnder = (upto: number) => {
    for (const u of under) {
      const h = u.t <= upto;
      if (h !== u.hid) {
        u.hid = h;
        u.p.style.display = h ? 'none' : '';
      }
    }
  };
  const q = new URLSearchParams(location.search);
  const dbg = q.get('pen');
  const pinDone = dbg === 'done';
  const pin = dbg !== null && !pinDone && dbg !== '' && Number.isFinite(Number(dbg)) ? Math.min(1, Math.max(0, Number(dbg))) : null;
  const perf = q.has('penperf');
  const inkColour = (options.ink || getComputedStyle(el).getPropertyValue('--pen-ink') || RANGE_PEN.ink).trim();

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

  let S: Strokes | null = null;
  let loading = false;
  let dead = false;
  let phase: 'outline' | 'drawing' | 'laying' | 'done' | 'pinned' = 'outline';
  let near = false;
  let visible = false;
  let held = false;
  let paused = !!options.paused;
  let raf = 0;
  let last = 0;
  let clock = 0;

  // --- the skyline: its pieces' lengths, so the pen can be shown part way along it -----------------------------
  const skyLen = skyPaths.map((p) => Number(p.dataset.len) || 0);
  const skyTotal = skyLen.reduce((a, b) => a + b, 0) || 1;
  /** how much of the skyline is drawn: 0..1 (1: whole; the markup's state) */
  let skyShown = 1;
  /** whether the pen draws the skyline (not if it was already on screen whole when the drawing began) */
  let skyAnim = false;
  const showSky = (f: number) => {
    f = Math.min(1, Math.max(0, f));
    if (f === skyShown) return;
    skyShown = f;
    let upto = f * skyTotal;
    skyPaths.forEach((p, i) => {
      const L = skyLen[i];
      const here = Math.min(L, Math.max(0, upto));
      upto -= L;
      if (here >= L) {
        p.style.strokeDasharray = '';
        p.style.strokeDashoffset = '';
        p.style.visibility = '';
      } else if (here <= 0) {
        p.style.visibility = 'hidden';
      } else {
        // pathLength is set to the piece's length, so the dash is in sheet px along it
        p.style.visibility = '';
        p.style.strokeDasharray = `${L} ${L}`;
        p.style.strokeDashoffset = `${L - here}`;
      }
    });
    for (const t of skyTails) {
      // the left tail is the pen setting down (with the first stretch), the right one the pen lifting (at the end)
      t.style.visibility = (t.dataset.tail === 'left' ? f > 0 : f >= 1) ? '' : 'hidden';
    }
  };

  // --- layout -------------------------------------------------------------------------------------------------
  let cssW = 0;
  let scale = 0; // device px to a sheet px
  let pens: number[] = [];
  /** per style, the share of the ink a pen clamped up to MIN_DEV keeps (so a narrow strip keeps its tones) */
  let penInk: number[] = [];
  const inkOf = (si: number) => {
    const st = S!.styles[si];
    const dev = PENS[KINDS[st.kind]] * st.weight * (cssW / record.ref_w) * (ink.width / cssW);
    return Math.min(1, dev / MIN_DEV);
  };
  const penOf = (si: number) => {
    const st = S!.styles[si];
    const cssPen = PENS[KINDS[st.kind]] * st.weight * (cssW / record.ref_w);
    return Math.max((cssPen * (ink.width / cssW)) / scale, MIN_DEV / scale);
  };
  const layout = () => {
    const r = sheet.getBoundingClientRect();
    if (r.width < 2) return false;
    const real = window.devicePixelRatio || 1;
    const dpr = Math.min(Math.min(3, real), Math.sqrt((MAX_MP * 1e6) / Math.max(1, r.width * r.height)));
    const w = Math.round(r.width * dpr);
    const h = Math.round((w * RANGE_PEN.h) / RANGE_PEN.w);
    cssW = r.width;
    const changed = w !== ink.width || h !== ink.height;
    if (changed) {
      ink.width = w;
      ink.height = h;
      scale = w / RANGE_PEN.w;
      if (S) {
        pens = S.styles.map((_, si) => penOf(si));
        penInk = S.styles.map((_, si) => inkOf(si));
      }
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

  // --- strokes into a path -------------------------------------------------------------------------------------
  let draws = 0;
  const whole = (ctx: CanvasRenderingContext2D, i: number) => {
    const s = S!;
    const a = s.off[i];
    const b = s.off[i + 1];
    ctx.moveTo(s.xy[a * 2], s.xy[a * 2 + 1]);
    for (let p = a + 1; p < b; p++) {
      if (s.mv[p]) ctx.moveTo(s.xy[p * 2], s.xy[p * 2 + 1]);
      else ctx.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
    }
  };
  const part = (ctx: CanvasRenderingContext2D, i: number, f: number) => {
    const s = S!;
    const a = s.off[i];
    const b = s.off[i + 1];
    const upto = f * s.len[i];
    ctx.moveTo(s.xy[a * 2], s.xy[a * 2 + 1]);
    let p = a + 1;
    for (; p < b && s.cum[p] <= upto; p++) {
      if (s.mv[p]) ctx.moveTo(s.xy[p * 2], s.xy[p * 2 + 1]);
      else ctx.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
    }
    if (p < b && !s.mv[p]) {
      const c0 = s.cum[p - 1];
      const t = (upto - c0) / Math.max(1e-6, s.cum[p] - c0);
      const x0 = s.xy[p * 2 - 2];
      const y0 = s.xy[p * 2 - 1];
      ctx.lineTo(x0 + (s.xy[p * 2] - x0) * t, y0 + (s.xy[p * 2 + 1] - y0) * t);
    }
  };
  /** the path's closed shapes cleared of what is drawn under them (the gate's paper) */
  const clearPaper = (ctx: CanvasRenderingContext2D) => {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    draws++;
  };
  const strokeStyle = (ctx: CanvasRenderingContext2D, si: number) => {
    const st = S!.styles[si];
    const a = alphaOf(KINDS[st.kind], st.weight) * (penInk[si] ?? 1);
    ctx.strokeStyle = rgba(inkColour, a);
    ctx.lineWidth = pens[si];
    // a lighter line's pieces meet end to end: round caps would overlap there and darken a dot at each join
    ctx.lineCap = a < 1 ? 'butt' : 'round';
  };

  // --- the schedule --------------------------------------------------------------------------------------------
  let st = new Uint8Array(0);
  let s0 = new Float32Array(0);
  let du = new Float32Array(0);
  let act: number[][] = [];
  let nextIdx = 0;
  let down = 0;
  const schedule = () => {
    const s = S!;
    st = new Uint8Array(s.n);
    s0 = new Float32Array(s.n);
    du = new Float32Array(s.n);
    act = s.styles.map(() => []);
    nextIdx = 0;
    down = 0;
    const cssPerSheet = cssW / RANGE_PEN.w;
    for (let i = 0; i < s.n; i++) {
      s0[i] = s.t0[i] * (DRAW_S - TAIL);
      du[i] = Math.min(MAX_S, Math.max(MIN_S, MIN_S * 0.6 + (s.len[i] * cssPerSheet) / SPEED));
      if (s0[i] + du[i] > DRAW_S) du[i] = Math.max(0.05, DRAW_S - s0[i]);
      if (s.kind[i] === PAPER) du[i] = 0.02; // cleared at once, as the gate's part there begins
      else if (!GATE.has(s.kind[i]) && s0[i] < GATE_S0) du[i] = Math.min(du[i], Math.max(0.05, GATE_S0 - s0[i])); // done before the gate
    }
  };

  // --- a frame of the drawing ----------------------------------------------------------------------------------
  let liveDirty = false;
  const step = () => {
    const s = S!;
    if (skyAnim) showSky(clock / (SKY_T * DRAW_S));
    while (nextIdx < s.n && s0[nextIdx] <= clock) {
      if (st[nextIdx] === 0) {
        st[nextIdx] = 1;
        act[s.style[nextIdx]].push(nextIdx);
      }
      nextIdx++;
    }
    if (liveDirty) {
      liveCtx.setTransform(1, 0, 0, 1, 0, 0);
      liveCtx.clearRect(0, 0, live.width, live.height);
      liveDirty = false;
    }
    if (under.length) hideUnder(clock);
    prep(inkCtx);
    prep(liveCtx);
    for (const si of s.order) {
      const a = act[si];
      if (!a.length) continue;
      const paper = s.styles[si].kind === PAPER;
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
        } else if (f > 0 && !paper) {
          part(liveCtx, i, 1 - (1 - f) * (1 - f));
          anyLive = true;
        }
      }
      if (anyDown && paper) clearPaper(inkCtx);
      else if (anyDown) {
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

  // --- laying strokes at once ----------------------------------------------------------------------------------
  let lay: { si: number; k: number; upto: number | null; then: () => void } | null = null;
  const layStep = () => {
    if (!lay || !S) return;
    const s = S;
    prep(inkCtx);
    let budget = CHUNK;
    while (budget > 0 && lay.si < s.styles.length) {
      const si = s.order[lay.si];
      const list = s.styles[si].list;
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
          } else if (s.kind[i] !== PAPER) part(inkCtx, i, 1 - (1 - f) * (1 - f));
          else continue;
        }
        any = true;
        budget--;
      }
      if (any && s.styles[si].kind === PAPER) clearPaper(inkCtx);
      else if (any) {
        strokeStyle(inkCtx, si);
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
    }
  };
  const finished = () => {
    phase = 'done';
    sizeLive(false);
    showSky(1);
    hideUnder(Infinity);
    ink.style.visibility = 'visible';
    el.dataset.pen = 'done';
    stop();
    if (perf) report();
  };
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
    wake();
  };
  const pinAt = (p: number) => {
    if (!S) return;
    phase = 'laying';
    sizeLive(false);
    ink.style.visibility = 'hidden';
    showSky((p * DRAW_S) / (SKY_T * DRAW_S));
    hideUnder(p * DRAW_S);
    lay = {
      si: 0,
      k: 0,
      upto: p * DRAW_S,
      then: () => {
        phase = 'pinned';
        ink.style.visibility = 'visible';
        el.dataset.pen = 'pinned';
        stop();
      },
    };
    wake();
  };

  // --- the clock -----------------------------------------------------------------------------------------------
  const times: number[] = [];
  const work: number[] = [];
  let frames = 0;
  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const t0 = perf ? performance.now() : 0;
    frames++;
    if (phase === 'laying') layStep();
    else if (phase === 'drawing') {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      if (perf && last) times.push(now - last);
      last = now;
      clock += dt;
      step();
      if (down >= S!.n && clock >= SKY_T * DRAW_S) finished();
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
    el.dataset.pen = 'drawing';
    clock = 0;
    last = 0;
    sizeLive(true);
    // the skyline is drawn by the pen if it was waiting for it; one already seen whole is left as it is
    skyAnim = skyShown < 1;
    if (skyAnim) showSky(0);
    wake();
  };

  // --- data ----------------------------------------------------------------------------------------------------
  const ready = () => {
    layout();
    pens = S!.styles.map((_, si) => penOf(si));
    penInk = S!.styles.map((_, si) => inkOf(si));
    schedule();
    el.dataset.pen = 'ready';
    if (pin !== null) pinAt(pin);
    else if (still()) finish();
    else if (held) begin(); // already in full view: the skyline stays as the visitor has seen it
    else showSky(0); // below the drawing's start (off screen, or a sliver of its empty sky): the skyline waits for the pen
  };
  const load = async () => {
    if (loading || S) return;
    loading = true;
    el.dataset.pen = 'loading';
    try {
      const res = await fetch(binUrl);
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = await res.arrayBuffer();
      if (dead) return;
      S = parse(buf);
      ready();
    } catch (e) {
      console.warn('the range, drawn: its strokes could not be fetched', e);
      el.dataset.pen = 'failed';
      loading = false;
      showSky(1);
    }
  };

  // --- arriving and leaving ------------------------------------------------------------------------------------
  const nearIO = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting || near) return;
      near = true;
      void load();
    },
    { rootMargin: '100% 0px 100% 0px' },
  );
  nearIO.observe(sheet);
  cleanup.push(() => nearIO.disconnect());
  const seeIO = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting && e.intersectionRatio >= SLIVER;
      held = e.intersectionRatio >= START;
      if (held && phase === 'outline' && S) begin();
      if (!visible && phase === 'drawing') {
        stop();
        finish();
      }
      // loaded while on screen but not yet held: the skyline stays as the markup has it until the pen starts
      wake();
    },
    { threshold: [0, SLIVER, START] },
  );
  seeIO.observe(sheet);
  cleanup.push(() => seeIO.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) stop();
    else wake();
  });

  // --- the peak finder -----------------------------------------------------------------------------------------
  let shownPeak: Peak | null = null;
  const peakAt = (x: number, y: number): Peak | null => {
    // x, y in sheet px; the pointer must be near the skyline
    const k = cssW / RANGE_PEN.w; // CSS px a sheet px
    const xi = Math.min(RANGE_PEN.w - 1, Math.max(0, Math.floor(x)));
    const sy = SKY_Y[xi];
    if (y < sy - FIND_ABOVE / k || y > sy + FIND_BELOW / k) return null;
    let best: Peak | null = null;
    let bd = FIND_DEG * DEG_PX;
    for (const p of PEAKS) {
      const d = Math.abs(p.x - x);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  const showPeak = (p: Peak | null) => {
    if (!label || p === shownPeak) return;
    shownPeak = p;
    if (!p) {
      label.dataset.on = '';
      delete label.dataset.on;
      return;
    }
    const nameEl = label.querySelector<HTMLElement>('[data-pen-peak-name]');
    const ftEl = label.querySelector<HTMLElement>('[data-pen-peak-ft]');
    if (nameEl) nameEl.textContent = p.name;
    if (ftEl) ftEl.textContent = `${p.height_ft.toLocaleString('en-US')} ft`;
    label.style.left = `${(p.x / RANGE_PEN.w) * 100}%`;
    label.style.top = `${(p.y / RANGE_PEN.h) * 100}%`;
    label.dataset.side = p.x > RANGE_PEN.w * 0.9 ? 'left' : p.x < RANGE_PEN.w * 0.1 ? 'right' : 'mid';
    label.dataset.on = '1';
  };
  on(sheet, 'pointermove', (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const r = sheet.getBoundingClientRect();
    showPeak(peakAt(((e.clientX - r.left) / r.width) * RANGE_PEN.w, ((e.clientY - r.top) / r.height) * RANGE_PEN.h));
  });
  on(sheet, 'pointerdown', (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const r = sheet.getBoundingClientRect();
    showPeak(peakAt(((e.clientX - r.left) / r.width) * RANGE_PEN.w, ((e.clientY - r.top) / r.height) * RANGE_PEN.h));
  });
  on(sheet, 'pointerleave', () => showPeak(null));

  // --- size changes --------------------------------------------------------------------------------------------
  const relayout = () => {
    if (dead || !S) {
      layout();
      return;
    }
    if (!layout()) return;
    if (phase === 'drawing') {
      sizeLive(true);
      liveDirty = false;
      prep(inkCtx);
      for (const si of S.order) {
        inkCtx.beginPath();
        let any = false;
        for (const i of S.styles[si].list) {
          if (st[i] === 2) {
            whole(inkCtx, i);
            any = true;
          }
        }
        if (any && S.styles[si].kind === PAPER) clearPaper(inkCtx);
        else if (any) {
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
  ro.observe(sheet);
  cleanup.push(() => ro.disconnect());
  const choose = () => {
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
      `the range, drawn: ${times.length} frames in ${clock.toFixed(1)} s; between frames median ${a[a.length >> 1].toFixed(1)} ms, p99 ${a[Math.floor(a.length * 0.99)].toFixed(1)} ms, worst ${a[a.length - 1].toFixed(1)} ms; script per frame median ${w[w.length >> 1].toFixed(2)} ms, worst ${w[w.length - 1].toFixed(2)} ms`,
    );
  }

  layout();
  sizeLive(false);

  return {
    destroy() {
      dead = true;
      stop();
      for (const fn of cleanup) fn();
      ink.width = ink.height = 0;
      live.width = live.height = 0;
    },
    pause(onOff) {
      if (onOff === paused) return;
      paused = onOff;
      if (onOff) {
        if (phase === 'drawing') stop();
        return;
      }
      if (held && phase === 'outline' && S) begin();
      wake();
    },
    state() {
      const a = [...times].sort((x, y) => x - y);
      const w = [...work].sort((x, y) => x - y);
      return {
        phase,
        loaded: !!S,
        strokes: S ? S.n : 0,
        down,
        clock: Math.round(clock * 1000) / 1000,
        visible,
        held,
        running: raf !== 0,
        frames,
        draws,
        canvas: `${ink.width}x${ink.height}`,
        mp: Math.round((ink.width * ink.height) / 1e4) / 100,
        perfFrames: times.length,
        perfWorst: a.length ? Math.round(a[a.length - 1] * 10) / 10 : 0,
        perfP99: a.length ? Math.round(a[Math.floor(a.length * 0.99)] * 10) / 10 : 0,
        perfMedian: a.length ? Math.round(a[a.length >> 1] * 10) / 10 : 0,
        perfOver20: a.filter((x) => x > 20).length,
        workWorst: w.length ? Math.round(w[w.length - 1] * 100) / 100 : 0,
        workMedian: w.length ? Math.round(w[w.length >> 1] * 100) / 100 : 0,
        peak: shownPeak ? shownPeak.name : '',
      };
    },
  };
}
