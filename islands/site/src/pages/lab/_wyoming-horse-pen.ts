// The horse, drawn (Wyoming room, study): Jack's cut-out of the paint horse mid-yell (IMG_3278) redrawn as a pen
// drawing in pale ink on black that draws itself, in the hand of the Meteora rock (_high-places-rock.ts, whose clock
// and canvases this follows).
//
// The strokes are made by pipeline/wyoming_horse.py (`draw`) from the photograph alone (how is told there):
// hatching laid along the run of the coat with its spacing set by the photograph's lightness (the light places get
// the most ink, the black none), the thin light lines of the photograph (the bit's steel, the ropes' strands, the
// highlights along the wrinkles) followed as single strokes, the teeth filled and outlined, the tongue filled in
// the pale ink, the closed eye's lid and lashes, the ropes' braid as short ticks. Each stroke is in one of three
// inks sampled from the photograph (records/generated/wyoming/horse-pen.json: inks): bone for the white of the face
// and the blaze, chestnut for the coat, and a step between.
// horse-pen.json carries the sheet, the inks, the pens and the counts; horse-pen.bin (about 90 KB) every stroke in
// drawing order.
//
// Where it stands: on the horse's stage (photography/wyoming/_horse-geometry.ts), at the cut-out's registered place,
// turned by the same fraction of a degree, so it sits exactly where the cut-out sits in the cell above it. The
// turn is in the canvas's own transform (the strokes are vectors), not a CSS transform of the canvas.
//
// What is on screen, bottom to top: the stage's black; one 2D canvas, the sheet: every finished stroke, drawn once
// and never again; while it draws, a second canvas of the same size: only the strokes the pen is part way along,
// cleared and redrawn each frame (a stroke is never painted twice over itself, which would bead a fine line). Both
// at the screen's own resolution, at most MAX_MP each (about 3.3 MP for the lab's 2000 x 1200 window at 2x: over
// the rooms' usual 2.5, as the rock is, so the pen's lines are the screen's own pixels).
//
// The drawing: when the stage is START or more on screen for the first time, it draws on its own clock over DRAW_S
// seconds, from the eye outwards, the firm lines a little ahead of the hatching. Scroll only decides whether it is
// on screen. If it leaves the screen unfinished, the rest is laid at once; afterwards it is a still picture and
// nothing here runs. Nothing answers the pointer.
//
// Still for reduced motion and below 960 px: the finished drawing, laid while the stage is still off screen.
// No work off screen or while the page is hidden.
// Debug: ?pen=<0..1> pins the drawing's progress (a share of DRAW_S), ?pen=done the finished drawing (?horsepen=
// does the same and wins, for a page where another drawing also reads ?pen); ?penperf keeps frame times
// (state(), and a line in the console when the drawing finishes).
import record from '../../atmosphere/records/generated/wyoming/horse-pen.json';
import binUrl from '../../atmosphere/records/generated/wyoming/horse-pen.bin?url';
import reg from '../../atmosphere/records/generated/wyoming/horse-registration.json';

export const HORSE_PEN = {
  w: record.sheet.w,
  h: record.sheet.h,
  unit: record.sheet.unit,
  strokes: record.strokes,
  inks: record.inks as Record<string, string>,
} as const;

export const DRAW_S = 10;
/** The pens are given for a drawing this wide (CSS px) and scale with it. */
export const PEN_REF = 800;

const START = 0.5; // the share of the stage on screen at which the drawing begins
const SLIVER = 0.002; // less of the stage than this on screen counts as off screen
const TAIL = 0.5; // seconds: the last stroke begins this long before DRAW_S
const SPEED = 380; // CSS px a second: the pen along a stroke
const MIN_S = 0.14; // seconds: the shortest stroke
const MAX_S = 1.2;
const MAX_MP = 3.4; // each canvas, megapixels
const MIN_DEV = 0.7; // no pen thinner than this many device px
const CHUNK = 900; // strokes laid per frame when the finished drawing is laid at once

const KINDS = record.kinds as string[];
const INK_NAMES = ['bone', 'pale', 'chestnut'];
const ROT = (reg.css.cutout.rotate_deg * Math.PI) / 180;

/** "about 4,000": the stroke count for words, rounded to the hundred. */
export function strokeCountText(n: number = record.strokes): string {
  return (Math.round(n / 100) * 100).toLocaleString('en-US');
}

interface Strokes {
  n: number;
  style: Uint16Array;
  t0: Float32Array;
  off: Uint32Array;
  len: Float32Array;
  xy: Float32Array;
  cum: Float32Array;
  /** per style: kind, ink, weight (the pen's multiple), its strokes in drawing order */
  styles: { kind: number; ink: number; weight: number; list: Int32Array }[];
}

const HEAD = 9; // bytes before a stroke's steps

function parse(buf: ArrayBuffer): Strokes {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const k = HORSE_PEN.w / HORSE_PEN.unit;
  let n = 0;
  let pts = 0;
  for (let o = 0; o + HEAD <= u8.length; ) {
    const np = u8[o + 2];
    n++;
    pts += np;
    o += HEAD + (np - 1) * 2;
  }
  const s: Strokes = {
    n,
    style: new Uint16Array(n),
    t0: new Float32Array(n),
    off: new Uint32Array(n + 1),
    len: new Float32Array(n),
    xy: new Float32Array(pts * 2),
    cum: new Float32Array(pts),
    styles: [],
  };
  const styleOf = new Map<number, number>();
  const lists: number[][] = [];
  let p = 0;
  let i = 0;
  for (let o = 0; o + HEAD <= u8.length; i++) {
    const b0 = u8[o];
    const ink = u8[o + 1];
    const np = u8[o + 2];
    const key = b0 * 8 + ink;
    let si = styleOf.get(key);
    if (si === undefined) {
      si = s.styles.length;
      styleOf.set(key, si);
      s.styles.push({ kind: b0 >> 4, ink, weight: 0.7 + 0.075 * (b0 & 15), list: new Int32Array(0) });
      lists.push([]);
    }
    lists[si].push(i);
    s.style[i] = si;
    s.t0[i] = dv.getUint16(o + 3, true) / 65535;
    let x = dv.getUint16(o + 5, true);
    let y = dv.getUint16(o + 7, true);
    o += HEAD;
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
  }
  s.off[n] = p;
  s.styles.forEach((st, j) => (st.list = Int32Array.from(lists[j])));
  return s;
}

export interface HorsePenHandle {
  destroy(): void;
  /** What the drawing is doing now (for the checks). */
  state(): Record<string, number | string | boolean>;
}

export function mount(el: HTMLElement): HorsePenHandle {
  const stage = el.querySelector<HTMLElement>('[data-pen-stage]')!;
  const sheet = el.querySelector<HTMLElement>('[data-pen-sheet]')!;
  const ink = el.querySelector<HTMLCanvasElement>('[data-pen-ink]')!;
  const live = el.querySelector<HTMLCanvasElement>('[data-pen-live]')!;
  const q = new URLSearchParams(location.search);
  const dbg = q.get('horsepen') ?? q.get('pen');
  const pinDone = dbg === 'done';
  const pin = dbg !== null && !pinDone && dbg !== '' && Number.isFinite(Number(dbg)) ? Math.min(1, Math.max(0, Number(dbg))) : null;
  const perf = q.has('penperf');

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
  let phase: 'idle' | 'drawing' | 'laying' | 'done' | 'pinned' = 'idle';
  let near = false;
  let visible = false;
  let held = false;
  let raf = 0;
  let last = 0;
  let clock = 0;

  // --- layout: the canvases cover the turned sheet, on whole device pixels ------------------------------
  let cssW = 0; // the sheet's (the cut-out's) CSS width
  let res = 1; // canvas px per CSS px
  let offX = 0; // the canvases' CSS offset from the sheet's top left corner
  let offY = 0;
  let pens: number[] = []; // per style, sheet px
  const setPens = () => {
    if (!S) return;
    const devPerSheet = (res * cssW) / HORSE_PEN.w;
    pens = S.styles.map((st) => Math.max(((record.pens as Record<string, number>)[KINDS[st.kind]] * st.weight * HORSE_PEN.w) / PEN_REF, MIN_DEV / devPerSheet));
  };
  const layout = () => {
    const r = sheet.getBoundingClientRect();
    if (r.width < 2) return false;
    const real = window.devicePixelRatio || 1;
    const w = r.width;
    const h = r.height;
    const c = Math.cos(ROT);
    const s = Math.sin(ROT);
    // the turned sheet's corners, from its top left corner
    const xs = [0, w * c, -h * s, w * c - h * s];
    const ys = [0, w * s, h * c, w * s + h * c];
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const bw = Math.max(...xs) - x0;
    const bh = Math.max(...ys) - y0;
    // on the page's own pixel grid (a canvas resampled by a fraction of a pixel is soft)
    const snap = (v: number) => Math.round(v * real) / real;
    const absL = r.left + window.scrollX;
    const absT = r.top + window.scrollY;
    const left = snap(absL + x0) - absL;
    const top = snap(absT + y0) - absT;
    const cw = Math.ceil(bw * real) / real;
    const ch = Math.ceil(bh * real) / real;
    for (const cv of [ink, live]) {
      cv.style.left = `${left}px`;
      cv.style.top = `${top}px`;
      cv.style.width = `${cw}px`;
      cv.style.height = `${ch}px`;
    }
    const r2 = Math.min(Math.min(3, real), Math.sqrt((MAX_MP * 1e6) / Math.max(1, cw * ch)));
    const W = Math.round(cw * r2);
    const H = Math.round(ch * r2);
    const changed = W !== ink.width || H !== ink.height || Math.abs(cssW - w) > 0.01;
    cssW = w;
    res = W / cw;
    offX = left;
    offY = top;
    if (changed) {
      ink.width = W;
      ink.height = H;
      setPens();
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
  /** sheet px to canvas px: scale to the sheet's CSS size, turn about its top left corner, then the canvas's offset */
  const prep = (ctx: CanvasRenderingContext2D) => {
    const k = (res * cssW) / HORSE_PEN.w;
    const c = Math.cos(ROT);
    const s = Math.sin(ROT);
    ctx.setTransform(k * c, k * s, -k * s, k * c, -offX * res, -offY * res);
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
    const st = S!.styles[si];
    ctx.strokeStyle = HORSE_PEN.inks[INK_NAMES[st.ink]] ?? HORSE_PEN.inks.bone;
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
  const schedule = () => {
    const s = S!;
    st = new Uint8Array(s.n);
    s0 = new Float32Array(s.n);
    du = new Float32Array(s.n);
    act = s.styles.map(() => []);
    nextIdx = 0;
    down = 0;
    const cssPerSheet = cssW / HORSE_PEN.w;
    for (let i = 0; i < s.n; i++) {
      s0[i] = s.t0[i] * (DRAW_S - TAIL);
      du[i] = Math.min(MAX_S, Math.max(MIN_S, MIN_S * 0.6 + (s.len[i] * cssPerSheet) / SPEED));
      if (s0[i] + du[i] > DRAW_S) du[i] = Math.max(0.05, DRAW_S - s0[i]);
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
    }
  };
  const finished = () => {
    phase = 'done';
    sizeLive(false);
    ink.style.visibility = 'visible';
    el.dataset.pen = 'done';
    stop();
    if (perf) report();
  };
  const finish = () => {
    if (!S || phase === 'done' || phase === 'laying') return;
    const fresh = phase === 'idle';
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

  // --- the clock -------------------------------------------------------------------------------------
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
      if (down >= S!.n) finished();
    }
    if (perf) work.push(performance.now() - t0);
    if (phase === 'drawing' || lay) wake();
  };
  const canRun = () => !dead && !document.hidden && ((phase === 'drawing' && visible) || (phase === 'laying' && lay !== null));
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }
  const begin = () => {
    if (!S || phase !== 'idle' || still() || pin !== null) return;
    phase = 'drawing';
    el.dataset.pen = 'drawing';
    clock = 0;
    last = 0;
    ink.style.visibility = 'visible';
    sizeLive(true);
    wake();
  };

  // --- data ------------------------------------------------------------------------------------------
  const ready = () => {
    layout();
    setPens();
    schedule();
    el.dataset.pen = 'ready';
    if (pin !== null) pinAt(pin);
    else if (still()) finish();
    else if (held) begin();
  };
  const load = async () => {
    if (loading || S) return;
    loading = true;
    el.dataset.pen = 'loading';
    try {
      const r = await fetch(binUrl);
      if (!r.ok) throw new Error(`${r.status}`);
      const buf = await r.arrayBuffer();
      if (dead) return;
      S = parse(buf);
      ready();
    } catch (e) {
      console.warn('the horse, drawn: its strokes could not be fetched', e);
      el.dataset.pen = 'failed';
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
      visible = e.isIntersecting && e.intersectionRatio >= SLIVER;
      held = e.intersectionRatio >= START;
      if (held && phase === 'idle' && S) begin();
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
      lay = null;
      if (pin !== null) pinAt(pin);
      else {
        phase = 'idle';
        finish();
      }
    }
  };
  const ro = new ResizeObserver(() => relayout());
  ro.observe(stage);
  cleanup.push(() => ro.disconnect());
  const choose = () => {
    if (S && still() && (phase === 'idle' || phase === 'drawing')) {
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
      `the horse, drawn: ${times.length} frames in ${clock.toFixed(1)} s; between frames median ${a[a.length >> 1].toFixed(1)} ms, p99 ${a[Math.floor(a.length * 0.99)].toFixed(1)} ms, worst ${a[a.length - 1].toFixed(1)} ms; script per frame median ${w[w.length >> 1].toFixed(2)} ms, worst ${w[w.length - 1].toFixed(2)} ms`,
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
        live: `${live.width}x${live.height}`,
        mp: Math.round((ink.width * ink.height) / 1e4) / 100,
        perfFrames: times.length,
        perfWorst: a.length ? Math.round(a[a.length - 1] * 10) / 10 : 0,
        perfP99: a.length ? Math.round(a[Math.floor(a.length * 0.99)] * 10) / 10 : 0,
        perfMedian: a.length ? Math.round(a[a.length >> 1] * 10) / 10 : 0,
        perfOver20: a.filter((x) => x > 20).length,
        workWorst: w.length ? Math.round(w[w.length - 1] * 100) / 100 : 0,
        workMedian: w.length ? Math.round(w[w.length >> 1] * 100) / 100 : 0,
      };
    },
  };
}
