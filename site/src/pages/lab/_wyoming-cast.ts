// The cast, drawn (Wyoming room): a fly fisherman at the pond, in the room's pen hand, who casts when the pointer is
// on him. Jack asked for this on October 5, 2026, with several kinds of cast. It sits above the two photographs of his
// family fishing that pond (jacksonlakefishing2, DSC_8152); the man is drawn from his father in the second.
//
// The parts:
//   _wyoming-cast-sheet.ts   the sheet, the lie of the pond, the stroke buffer
//   _wyoming-cast-place.ts   the place, generated as pen strokes (spruce, reflections, banks, snags)
//   _wyoming-cast-figure.ts  the fisherman: his skeleton and his drawing
//   _wyoming-cast-line.ts    the casts: keyed tracks for his body and rod, the line's shapes, the rings
//
// One canvas, at the screen's resolution up to MAX_MP, transparent on the page's ground. Behind it, off the page, a
// second canvas of the same size holds the place once drawn. A frame is: the place copied in (only the part that
// changes), then the fisherman part by part, each part first clearing what is behind it, then the rod, the line and
// the rings. When nothing moves no frame is drawn: the finished drawing is a still.
//
// The drawing: when the strip is START or more on screen for the first time, the place draws itself on its own clock
// in DRAW_S seconds (the hills and the far shore's spruce left to right, the shore, the water, the near bank), then
// the fisherman, then his rod and the line laid on the water. If it leaves the screen unfinished, the rest is laid at
// once. Scroll only decides whether it is on screen.
//
// The casts, in turn: an overhead cast with two false casts and a lay-down; a roll cast; a side-arm cast; a long cast
// with a double haul, shooting line. Hovering him (a pointer move onto him) starts the next; moving on him during a
// cast keeps one more waiting (never more); a tap or a click on him does the same. A click on the water sends the
// next cast's fly to that spot (within his reach). A cast once begun always completes; if the strip leaves the screen
// or the page is hidden during one, it is finished at once and he stands at rest. After the fly lands, rings spread
// from it; now and then a trout rises near the fly (a single ring). Nothing is caught.
//
// Still for reduced motion and below 960 px: the finished drawing with the line laid on the water, and no words.
// Debug: ?cast=done (finished, at rest), ?cast=draw:0.4 (the drawing at a share of its clock), ?cast=<kind>:<share>
// with kind overhead, roll, side or long (that cast pinned at a share of its length), ?castperf (frame times, in
// state() and a line in the console after the drawing and after each cast), ?hat=off (bareheaded, as in the fishing
// photograph; by default he wears the black brimmed hat of the family photographs that week).
import { FEET, M, NEAR_DROP, SHEET_H, SHEET_W, WATER_Y, isWater, pack, type Packed } from './_wyoming-cast-sheet';
import { place } from './_wyoming-cast-place';
import { paint, proj, type Part } from './_wyoming-cast-figure';
import {
  type Cast,
  type Kind,
  type Lay,
  type Shape,
  DEFAULT_TARGET,
  KINDS,
  LEADER,
  LineMachine,
  N,
  defaultLay,
  makeCast,
  poseAt,
  reach,
  restLine,
} from './_wyoming-cast-line';

export const DRAW_S = 9;
const START = 0.5;
const SLIVER = 0.002;
const TAIL = 0.3;
const SPEED = 240; // sheet px a second: the pen along a stroke
const MIN_S = 0.1;
const MAX_S = 0.8;
const MAX_MP = 2.5;
const MIN_DEV = 0.75;
const CHUNK = 2500;
/** the drawing's clock: when the fisherman is drawn, and his line */
const FIG_A = 0.74;
const FIG_B = 0.9;
const LINE_A = 0.9;
const LINE_B = 0.985;
/** the fisherman's hover box (sheet px) */
const HIT = { x0: FEET.x - 30, y0: FEET.y - 118, x1: FEET.x + 26, y1: FEET.y + 10 };

export interface CastOptions {
  ink?: string;
  blue?: string;
}
export interface CastHandle {
  destroy(): void;
  /** start the next cast (as a hover would) */
  cast(kind?: Kind): void;
  /** debug: the cast of a kind drawn at t seconds and held; returns its length */
  pin(kind: Kind, t: number): number;
  state(): Record<string, number | string | boolean>;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function mount(el: HTMLElement, options: CastOptions = {}): CastHandle {
  const sheet = el.querySelector<HTMLElement>('[data-cast-sheet]')!;
  const canvas = el.querySelector<HTMLCanvasElement>('[data-cast-ink]')!;
  const ctx = canvas.getContext('2d')!;
  const back = document.createElement('canvas');
  const bctx = back.getContext('2d')!;
  const q = new URLSearchParams(location.search);
  const dbg = q.get('cast') ?? '';
  const pinDone = dbg === 'done';
  const pinDraw = /^draw:/.test(dbg) ? clamp01(Number(dbg.slice(5)) || 0) : null;
  const pinCast = /^(overhead|roll|side|long):/.test(dbg) ? { kind: dbg.split(':')[0] as Kind, share: clamp01(Number(dbg.split(':')[1]) || 0) } : null;
  const perf = q.has('castperf');
  const hat = q.get('hat') !== 'off';
  const css = getComputedStyle(el);
  const INK = (options.ink || css.getPropertyValue('--cast-ink') || '#132228').trim();
  const BLUE = (options.blue || css.getPropertyValue('--cast-blue') || '#3d6a9e').trim();
  const inkOf = (i: number) => (i === 1 ? BLUE : INK);

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  const still = () => reduce.matches || narrow.matches;
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };

  let P: Packed | null = null;
  let dead = false;
  let phase: 'idle' | 'drawing' | 'laying' | 'done' = 'idle';
  let visible = false;
  let held = false;
  let raf = 0;
  let last = 0;
  let clock = 0;

  // --- the fisherman's state ---------------------------------------------------------------------------------------
  let rest: Lay = reach(DEFAULT_TARGET);
  let cast: Cast | null = null;
  let machine: LineMachine | null = null;
  let castT = 0;
  let queued = false;
  let nextLay: Lay | null = null;
  let turn = 0;
  let seed = 3;
  let prevBox: [number, number, number, number] | null = null;
  const lineBuf: Shape = new Float32Array(N * 3);

  // --- layout -------------------------------------------------------------------------------------------------
  let k = 1; // device px a sheet px
  let cssW = 0;
  const layout = () => {
    const r = sheet.getBoundingClientRect();
    if (r.width < 2) return false;
    const real = window.devicePixelRatio || 1;
    const dpr = Math.min(Math.min(3, real), Math.sqrt((MAX_MP * 1e6) / Math.max(1, r.width * r.height)));
    const w = Math.round(r.width * dpr);
    const h = Math.round((w * SHEET_H) / SHEET_W);
    cssW = r.width;
    if (w === canvas.width && h === canvas.height) return false;
    canvas.width = back.width = w;
    canvas.height = back.height = h;
    k = w / SHEET_W;
    return true;
  };
  const pen = (w: number) => {
    const dev = w * k;
    return dev >= MIN_DEV ? { lw: w, a: 1 } : { lw: MIN_DEV / k, a: dev / MIN_DEV };
  };
  const prep = (c: CanvasRenderingContext2D) => {
    c.setTransform(k, 0, 0, k, 0, 0);
    c.lineCap = 'round';
    c.lineJoin = 'round';
  };

  // --- the place's strokes ----------------------------------------------------------------------------------------
  const whole = (c: CanvasRenderingContext2D, i: number) => {
    const s = P!;
    const a = s.off[i];
    const b = s.off[i + 1];
    c.moveTo(s.xy[a * 2], s.xy[a * 2 + 1]);
    for (let p = a + 1; p < b; p++) c.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
  };
  const part = (c: CanvasRenderingContext2D, i: number, f: number) => {
    const s = P!;
    const a = s.off[i];
    const b = s.off[i + 1];
    const upto = f * s.len[i];
    c.moveTo(s.xy[a * 2], s.xy[a * 2 + 1]);
    let p = a + 1;
    for (; p < b && s.cum[p] <= upto; p++) c.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
    if (p < b) {
      const c0 = s.cum[p - 1];
      const t = (upto - c0) / Math.max(1e-6, s.cum[p] - c0);
      const x0 = s.xy[p * 2 - 2];
      const y0 = s.xy[p * 2 - 1];
      c.lineTo(x0 + (s.xy[p * 2] - x0) * t, y0 + (s.xy[p * 2 + 1] - y0) * t);
    }
  };
  const styleOn = (c: CanvasRenderingContext2D, si: number) => {
    const st = P!.styles[si];
    const pp = pen(st.w);
    c.strokeStyle = inkOf(st.ink);
    c.globalAlpha = st.a * pp.a;
    c.lineWidth = pp.lw;
  };

  let st = new Uint8Array(0);
  let s0 = new Float32Array(0);
  let du = new Float32Array(0);
  let act: number[][] = [];
  let nextIdx = 0;
  let down = 0;
  const schedule = () => {
    const s = P!;
    st = new Uint8Array(s.n);
    s0 = new Float32Array(s.n);
    du = new Float32Array(s.n);
    act = s.styles.map(() => []);
    nextIdx = 0;
    down = 0;
    const end = DRAW_S * FIG_A;
    for (let i = 0; i < s.n; i++) {
      s0[i] = s.t0[i] * (DRAW_S - TAIL);
      du[i] = Math.min(MAX_S, Math.max(MIN_S, MIN_S * 0.6 + s.len[i] / SPEED));
      if (s0[i] + du[i] > Math.max(end, DRAW_S - TAIL)) du[i] = Math.max(0.05, DRAW_S - TAIL - s0[i]);
    }
  };

  // --- the fisherman, drawn -----------------------------------------------------------------------------------------
  /** draw the parts; `reveal` (0..1) draws them in as the pen would, head first */
  const REVEAL: Record<string, [number, number]> = {
    hat: [0, 0.14],
    head: [0.04, 0.18],
    shirt: [0.14, 0.36],
    armL: [0.3, 0.44],
    handL: [0.38, 0.46],
    hips: [0.4, 0.5],
    legL: [0.46, 0.62],
    legR: [0.54, 0.7],
    armR: [0.6, 0.74],
    handR: [0.68, 0.78],
    rod: [0.72, 0.92],
  };
  const drawParts = (c: CanvasRenderingContext2D, parts: Part[], reveal: number) => {
    for (const pt of parts) {
      const [ra, rb] = REVEAL[pt.name] ?? [0, 1];
      const pr = reveal >= 1 ? 1 : clamp01((reveal - ra) / (rb - ra));
      if (pr <= 0) continue;
      // the clearing
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = Math.min(1, pr * 2.5);
      c.fillStyle = '#000';
      c.beginPath();
      for (const poly of pt.erase) {
        c.moveTo(poly[0], poly[1]);
        for (let i = 2; i < poly.length; i += 2) c.lineTo(poly[i], poly[i + 1]);
        c.closePath();
      }
      c.fill();
      c.globalCompositeOperation = 'source-over';
      // the strokes, batched by style when whole; in turn when the pen is drawing them
      const n = pt.strokes.length;
      if (pr >= 1) {
        const groups = new Map<string, number[]>();
        pt.strokes.forEach((s, i) => {
          const key = `${s.ink}|${s.w}|${s.a}`;
          let g = groups.get(key);
          if (!g) groups.set(key, (g = []));
          g.push(i);
        });
        for (const g of groups.values()) {
          const s0 = pt.strokes[g[0]];
          const pp = pen(s0.w);
          c.strokeStyle = inkOf(s0.ink);
          c.globalAlpha = s0.a * pp.a;
          c.lineWidth = pp.lw;
          c.beginPath();
          for (const i of g) {
            const s = pt.strokes[i].pts;
            c.moveTo(s[0], s[1]);
            for (let j = 2; j < s.length; j += 2) c.lineTo(s[j], s[j + 1]);
          }
          c.stroke();
        }
      } else {
        for (let i = 0; i < n; i++) {
          const f = clamp01((pr - (0.75 * i) / n) / 0.25);
          if (f <= 0) break;
          const s = pt.strokes[i];
          const pp = pen(s.w);
          c.strokeStyle = inkOf(s.ink);
          c.globalAlpha = s.a * pp.a;
          c.lineWidth = pp.lw;
          c.beginPath();
          partial(c, s.pts, f);
          c.stroke();
        }
      }
    }
    c.globalAlpha = 1;
  };
  const partial = (c: CanvasRenderingContext2D, pts: number[], f: number) => {
    let total = 0;
    for (let i = 2; i < pts.length; i += 2) total += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    const upto = total * f;
    c.moveTo(pts[0], pts[1]);
    let acc = 0;
    for (let i = 2; i < pts.length; i += 2) {
      const l = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
      if (acc + l >= upto) {
        const t = (upto - acc) / Math.max(1e-6, l);
        c.lineTo(pts[i - 2] + (pts[i] - pts[i - 2]) * t, pts[i - 1] + (pts[i + 1] - pts[i - 1]) * t);
        return;
      }
      acc += l;
      c.lineTo(pts[i], pts[i + 1]);
    }
  };

  /** the line: from the tip, the fly line, then the finer leader, then the fly; `upto` draws it in (0..1) */
  const drawLine = (c: CanvasRenderingContext2D, sh: Shape, L: number, upto = 1) => {
    const lead = Math.max(0, 1 - LEADER / L);
    const pts: number[] = [];
    for (let i = 0; i < N; i++) {
      const s = proj([sh[i * 3], sh[i * 3 + 1], sh[i * 3 + 2]]);
      pts.push(s[0], s[1]);
    }
    const iLead = Math.round(lead * (N - 1));
    const lineP = pts.slice(0, iLead * 2 + 2);
    const leadP = pts.slice(iLead * 2);
    const draw = (p: number[], w: number, a: number, f: number) => {
      if (f <= 0 || p.length < 4) return;
      // a channel of paper either side, as an engraver keeps a line clear of the hatching it crosses
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = 1;
      c.lineWidth = w + 3.2;
      c.beginPath();
      partial(c, p, f);
      c.stroke();
      c.globalCompositeOperation = 'source-over';
      const pp = pen(w);
      c.strokeStyle = INK;
      c.globalAlpha = a * pp.a;
      c.lineWidth = pp.lw;
      c.beginPath();
      partial(c, p, f);
      c.stroke();
    };
    draw(lineP, 1.15, 1, clamp01(upto / Math.max(0.01, lead)));
    draw(leadP, 0.62, 0.9, clamp01((upto - lead) / Math.max(0.01, 1 - lead)));
    if (upto >= 1) {
      // the fly: a small dark mark
      const fx = pts[pts.length - 2];
      const fy = pts[pts.length - 1];
      const pp = pen(1.5);
      c.strokeStyle = INK;
      c.globalAlpha = pp.a;
      c.lineWidth = pp.lw;
      c.beginPath();
      c.moveTo(fx - 0.6, fy - 0.3);
      c.lineTo(fx + 0.5, fy + 0.2);
      c.stroke();
    }
    c.globalAlpha = 1;
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]);
      x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]);
      y1 = Math.max(y1, pts[i + 1]);
    }
    return [x0 - 3, y0 - 3, x1 + 3, y1 + 3] as [number, number, number, number];
  };
  /** the running line (the figure's: guide to the hands, and the slack hanging to the reel), on a channel of paper */
  const drawRunningLine = (c: CanvasRenderingContext2D, lines: number[][]) => {
    for (const pts of lines) {
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = 1;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    const pp = pen(0.5);
    c.strokeStyle = INK;
    c.globalAlpha = 0.95 * pp.a;
    c.lineWidth = pp.lw;
    c.beginPath();
    for (const pts of lines) {
      c.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    }
    c.stroke();
    c.globalAlpha = 1;
  };

  /** rings spreading on the water: broken pen ellipses that widen, thin and break as they fade */
  const drawRings = (c: CanvasRenderingContext2D, t: number) => {
    if (!cast) return null;
    let box: [number, number, number, number] | null = null;
    for (const rg of cast.rings) {
      for (let j = 0; j < rg.n; j++) {
        const tj = t - rg.t - j * 0.26;
        const life = rg.n === 1 ? 3.0 : 2.3 - j * 0.25;
        if (tj <= 0 || tj >= life) continue;
        const R = rg.big * (0.06 + (rg.n === 1 ? 1.5 : 1.25 - j * 0.2) * (1 - Math.exp(-tj / (rg.n === 1 ? 1.1 : 0.8))));
        const fade = Math.pow(1 - tj / life, 1.2);
        const ctr = proj(rg.at);
        const rx = R * M;
        const ry = R * M * NEAR_DROP * 1.05;
        const arcs = 7;
        for (let a = 0; a < arcs; a++) {
          const hsh = Math.sin((rg.seed + j * 13 + a) * 91.7) * 4375.85;
          const rnd = hsh - Math.floor(hsh);
          const a0 = ((a + rnd * 0.35) / arcs) * Math.PI * 2;
          const span = ((Math.PI * 2) / arcs) * (0.78 - 0.4 * (tj / life) - rnd * 0.18);
          if (span <= 0.05) continue;
          // nearer (lower) half heavier
          const mid = a0 + span / 2;
          const w = (1.25 - j * 0.2) * (0.75 + 0.35 * Math.sin(mid)) * (0.5 + 0.5 * fade);
          // a channel of paper under it, so the ring reads across the reflections
          c.globalCompositeOperation = 'destination-out';
          c.globalAlpha = fade;
          c.lineWidth = w + 2.2;
          c.beginPath();
          c.ellipse(ctr[0], ctr[1], rx, ry, 0, a0, a0 + span);
          c.stroke();
          c.globalCompositeOperation = 'source-over';
          const pp = pen(w);
          c.strokeStyle = INK;
          c.globalAlpha = fade * pp.a * (1 - j * 0.1);
          c.lineWidth = pp.lw;
          c.beginPath();
          c.ellipse(ctr[0], ctr[1], rx, ry, 0, a0, a0 + span);
          c.stroke();
        }
        const bx: [number, number, number, number] = [ctr[0] - rx - 3, ctr[1] - ry - 3, ctr[0] + rx + 3, ctr[1] + ry + 3];
        box = box ? unite(box, bx) : bx;
      }
    }
    c.globalAlpha = 1;
    return box;
  };

  /** the fisherman, his rod and line at the current state; returns the box drawn into (sheet px) */
  const drawActor = (c: CanvasRenderingContext2D, figReveal = 1, lineReveal = 1) => {
    const t = castT;
    const pose = poseAt(cast, t, rest);
    const fig = paint(pose, { hat });
    let box: [number, number, number, number] = fig.box;
    // the fly line first: it runs from the rod tip on his far side, so where it passes him (the roll cast's D going
    // forward past his legs, a back cast behind his head) he stands in front of it
    if (lineReveal > 0) {
      const sh = machine ? machine.at(t, lineBuf) : restLine(rest, lineBuf);
      box = unite(box, drawLine(c, sh, pose.L, lineReveal));
    }
    if (figReveal >= 1 && fig.runningBehind.length) drawRunningLine(c, fig.runningBehind);
    drawParts(c, fig.parts, figReveal);
    if (figReveal >= 1) drawRunningLine(c, fig.running);
    const rb = drawRings(c, t);
    if (rb) box = unite(box, rb);
    return box;
  };

  // --- compositing -------------------------------------------------------------------------------------------------
  const compose = (full: boolean, figReveal = 1, lineReveal = 1, partials = false) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    let clip: [number, number, number, number] | null = null;
    if (!full && prevBox) clip = prevBox;
    // the box this frame will draw into is known only after drawing; take last frame's and this frame's union by
    // drawing the actor into a probe pass first (cheap: it computes geometry only)
    if (!full) {
      const now = probeBox();
      clip = clip ? unite(clip, now) : now;
    }
    ctx.save();
    if (clip) {
      const x = Math.max(0, Math.floor(clip[0] * k) - 2);
      const y = Math.max(0, Math.floor(clip[1] * k) - 2);
      const w = Math.min(canvas.width, Math.ceil(clip[2] * k) + 2) - x;
      const h = Math.min(canvas.height, Math.ceil(clip[3] * k) + 2) - y;
      if (w <= 0 || h <= 0) {
        ctx.restore();
        return;
      }
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.clearRect(x, y, w, h);
      ctx.drawImage(back, x, y, w, h, x, y, w, h);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(back, 0, 0);
    }
    prep(ctx);
    if (partials) drawPartials(ctx);
    if (figReveal > 0 || lineReveal > 0) prevBox = drawActor(ctx, figReveal, lineReveal);
    ctx.restore();
  };
  const probeBox = (): [number, number, number, number] => {
    const pose = poseAt(cast, castT, rest);
    const fig = paint(pose, { hat });
    let box = fig.box;
    const sh = machine ? machine.at(castT, lineBuf) : restLine(rest, lineBuf);
    for (let i = 0; i < N; i++) {
      const s = proj([sh[i * 3], sh[i * 3 + 1], sh[i * 3 + 2]]);
      box = unite(box, [s[0] - 3, s[1] - 3, s[0] + 3, s[1] + 3]);
    }
    if (cast) {
      for (const rg of cast.rings) {
        if (castT < rg.t) continue;
        const R = rg.big * 1.7 * M;
        const c = proj(rg.at);
        box = unite(box, [c[0] - R - 4, c[1] - R * NEAR_DROP - 4, c[0] + R + 4, c[1] + R * NEAR_DROP + 4]);
      }
    }
    return box;
  };

  // --- the drawing's frame ------------------------------------------------------------------------------------------
  const drawPartials = (c: CanvasRenderingContext2D) => {
    for (let si = 0; si < act.length; si++) {
      const a = act[si];
      if (!a.length) continue;
      let any = false;
      c.beginPath();
      for (const i of a) {
        const f = (clock - s0[i]) / du[i];
        if (f > 0 && f < 1) {
          part(c, i, 1 - (1 - f) * (1 - f));
          any = true;
        }
      }
      if (any) {
        styleOn(c, si);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  };
  const step = () => {
    const s = P!;
    while (nextIdx < s.n && s0[nextIdx] <= clock) {
      if (st[nextIdx] === 0) {
        st[nextIdx] = 1;
        act[s.style[nextIdx]].push(nextIdx);
      }
      nextIdx++;
    }
    prep(bctx);
    for (let si = 0; si < act.length; si++) {
      const a = act[si];
      if (!a.length) continue;
      let anyDown = false;
      bctx.beginPath();
      for (let j = a.length - 1; j >= 0; j--) {
        const i = a[j];
        if ((clock - s0[i]) / du[i] >= 1) {
          whole(bctx, i);
          st[i] = 2;
          down++;
          a[j] = a[a.length - 1];
          a.pop();
          anyDown = true;
        }
      }
      if (anyDown) {
        styleOn(bctx, si);
        bctx.stroke();
      }
    }
    bctx.globalAlpha = 1;
    const u = clock / DRAW_S;
    compose(true, clamp01((u - FIG_A) / (FIG_B - FIG_A)), clamp01((u - LINE_A) / (LINE_B - LINE_A)), true);
  };

  // --- laying the place at once ---------------------------------------------------------------------------------
  let lay: { si: number; j: number; upto: number | null; then: () => void } | null = null;
  const layStep = () => {
    if (!lay || !P) return;
    const s = P;
    prep(bctx);
    let budget = CHUNK;
    while (budget > 0 && lay.si < s.styles.length) {
      const list = s.styles[lay.si].list;
      bctx.beginPath();
      let any = false;
      for (; lay.j < list.length && budget > 0; lay.j++) {
        const i = list[lay.j];
        if (st[i] === 2) continue;
        if (lay.upto === null) {
          whole(bctx, i);
          st[i] = 2;
          down++;
        } else {
          const f = (lay.upto - s0[i]) / du[i];
          if (f <= 0) continue;
          if (f >= 1) {
            whole(bctx, i);
            st[i] = 2;
            down++;
          } else part(bctx, i, 1 - (1 - f) * (1 - f));
        }
        any = true;
        budget--;
      }
      if (any) {
        styleOn(bctx, lay.si);
        bctx.stroke();
      }
      if (lay.j >= list.length) {
        lay.si++;
        lay.j = 0;
      }
    }
    bctx.globalAlpha = 1;
    if (lay.si >= s.styles.length) {
      const then = lay.then;
      lay = null;
      then();
    }
  };
  const finishDrawing = () => {
    if (!P || phase === 'done' || phase === 'laying') return;
    phase = 'laying';
    for (const a of act) a.length = 0;
    lay = {
      si: 0,
      j: 0,
      upto: null,
      then: () => {
        phase = 'done';
        el.dataset.cast = 'done';
        compose(true);
        if (perf) report('the drawing');
        afterDone();
      },
    };
    wake();
  };

  // --- casts --------------------------------------------------------------------------------------------------
  const startCast = (kind?: Kind) => {
    if (phase !== 'done' || still() || !visible) return;
    const kd = kind ?? KINDS[turn % KINDS.length];
    const to = nextLay ?? defaultLay(kd, turn);
    turn++;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    cast = makeCast(kd, rest, to, seed % 1000);
    machine = new LineMachine(cast);
    nextLay = null;
    castT = 0;
    queued = false;
    // the clock starts fresh (not from the last frame the drawing or a cast ran)
    last = 0;
    el.dataset.cast = `casting-${kd}`;
    times.length = 0;
    work.length = 0;
    wake();
  };
  const endCast = () => {
    if (!cast) return;
    rest = cast.to;
    const kd = cast.kind;
    cast = null;
    machine = null;
    castT = 0;
    compose(true);
    el.dataset.cast = 'done';
    if (perf) report(`the ${kd} cast`);
    if (queued && visible && !document.hidden) startCast();
    else stop();
  };
  const trigger = () => {
    if (phase !== 'done') {
      wantCast = true;
      return;
    }
    if (cast) queued = true;
    else startCast();
  };
  let wantCast = false;
  const afterDone = () => {
    if (wantCast && hovering) startCast();
    wantCast = false;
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
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    if (perf && last) times.push(now - last);
    last = now;
    if (phase === 'laying') layStep();
    else if (phase === 'drawing') {
      clock += dt;
      step();
      if (clock >= DRAW_S) finishDrawing();
    } else if (cast) {
      castT += dt;
      if (castT >= cast.dur) endCast();
      else compose(false);
    }
    if (perf) work.push(performance.now() - t0);
    wake();
  };
  const canRun = () => !dead && !document.hidden && ((phase === 'drawing' && visible) || (phase === 'laying' && lay !== null) || (cast !== null && visible));
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }
  /** a cast cut short (off screen, or the page hidden): it completes at once */
  const cutShort = () => {
    if (cast) {
      castT = cast.dur;
      endCast();
    }
  };

  // --- the place ----------------------------------------------------------------------------------------------
  const load = () => {
    if (P) return;
    const t0 = performance.now();
    P = pack(place().strokes);
    if (perf) console.log(`the cast, drawn: ${P.n} strokes generated in ${(performance.now() - t0).toFixed(0)} ms`);
    layout();
    schedule();
    el.dataset.cast = 'ready';
    if (pinDraw !== null) {
      // pinned part way through the drawing
      clock = pinDraw * DRAW_S;
      phase = 'laying';
      lay = {
        si: 0,
        j: 0,
        upto: clock,
        then: () => {
          phase = 'drawing';
          // recompute what is under way at this moment, then stop the clock there
          nextIdx = 0;
          for (const a of act) a.length = 0;
          for (let i = 0; i < P!.n; i++) if (st[i] !== 2 && s0[i] <= clock) act[P!.style[i]].push(i);
          const u = clock / DRAW_S;
          compose(true, clamp01((u - FIG_A) / (FIG_B - FIG_A)), clamp01((u - LINE_A) / (LINE_B - LINE_A)), true);
          phase = 'idle';
          el.dataset.cast = 'pinned';
        },
      };
      wake();
      return;
    }
    if (pinDone || pinCast || still()) {
      finishDrawing();
      return;
    }
    if (held) begin();
  };
  const begin = () => {
    if (!P || phase !== 'idle' || pinDraw !== null) return;
    phase = 'drawing';
    el.dataset.cast = 'drawing';
    clock = 0;
    last = 0;
    times.length = 0;
    work.length = 0;
    wake();
  };

  // --- arriving and leaving ------------------------------------------------------------------------------------
  const nearIO = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting || P) return;
      // generate the place a moment later, off the scroll's back
      setTimeout(() => !dead && load(), 0);
    },
    { rootMargin: '100% 0px 100% 0px' },
  );
  nearIO.observe(sheet);
  cleanup.push(() => nearIO.disconnect());
  const seeIO = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting && e.intersectionRatio >= SLIVER;
      held = e.intersectionRatio >= START;
      if (held && phase === 'idle' && P) begin();
      if (!visible) {
        if (phase === 'drawing') {
          stop();
          finishDrawing();
        }
        cutShort();
      }
      wake();
    },
    { threshold: [0, SLIVER, START] },
  );
  seeIO.observe(sheet);
  cleanup.push(() => seeIO.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      stop();
      cutShort();
    } else wake();
  });

  // --- the pointer ------------------------------------------------------------------------------------------------
  let hovering = false;
  const toSheet = (e: PointerEvent | MouseEvent): [number, number] => {
    const r = sheet.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SHEET_W, ((e.clientY - r.top) / r.height) * SHEET_H];
  };
  const onFisher = (x: number, y: number) => x >= HIT.x0 && x <= HIT.x1 && y >= HIT.y0 && y <= HIT.y1;
  const waterTarget = (x: number, y: number): Lay | null => {
    if (!isWater(x, y)) return null;
    const xm = (FEET.x - x) / M;
    const z = Math.max(-4, Math.min(3, (y - WATER_Y) / (NEAR_DROP * M)));
    if (xm < 3) return null;
    return reach([xm, -(WATER_Y - FEET.y) / M, z]);
  };
  on(sheet, 'pointermove', (e: PointerEvent) => {
    if (e.pointerType === 'touch' || still()) return;
    const [x, y] = toSheet(e);
    const hit = onFisher(x, y);
    sheet.dataset.hot = hit ? 'fisher' : phase === 'done' && waterTarget(x, y) ? 'water' : '';
    if (hit && !hovering) trigger();
    else if (hit && cast && castT > 1.0) queued = true;
    hovering = hit;
  });
  on(sheet, 'pointerleave', () => {
    hovering = false;
    sheet.dataset.hot = '';
  });
  on(sheet, 'click', (e: MouseEvent) => {
    if (still()) return;
    const [x, y] = toSheet(e);
    if (onFisher(x, y)) {
      // a tap (or a click) on him
      if (!cast) trigger();
      else queued = true;
      return;
    }
    const lay = waterTarget(x, y);
    if (!lay || phase !== 'done') return;
    nextLay = lay;
    if (cast) queued = true;
    else startCast();
  });

  // --- size changes ------------------------------------------------------------------------------------------------
  const relayout = () => {
    if (!layout() || !P) return;
    // the place is laid again at the new size, at once
    st.fill(0);
    down = 0;
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, back.width, back.height);
    if (phase === 'drawing') {
      stop();
      phase = 'idle';
    }
    if (phase === 'done' || phase === 'idle' || phase === 'laying') {
      phase = 'idle';
      lay = null;
      finishDrawing();
    }
  };
  const ro = new ResizeObserver(() => relayout());
  ro.observe(sheet);
  cleanup.push(() => ro.disconnect());
  const choose = () => {
    el.dataset.still = still() ? '1' : '';
    if (still()) {
      cutShort();
      if (phase === 'drawing' || phase === 'idle') {
        stop();
        if (P) finishDrawing();
      }
    }
  };
  on(reduce, 'change', choose);
  on(narrow, 'change', choose);
  el.dataset.still = still() ? '1' : '';

  // --- a pinned cast ----------------------------------------------------------------------------------------------
  if (pinCast) {
    const wait = () => {
      if (dead) return;
      if (phase !== 'done') {
        setTimeout(wait, 50);
        return;
      }
      const to = defaultLay(pinCast.kind, 0);
      cast = makeCast(pinCast.kind, rest, to, 5);
      machine = new LineMachine(cast);
      castT = pinCast.share * cast.dur;
      compose(true);
      el.dataset.cast = `pinned-${pinCast.kind}`;
      // held there: nothing runs
      const c = cast;
      cast = null;
      void c;
    };
    wait();
  }

  function report(what: string) {
    if (!times.length) return;
    const a = [...times].sort((x, y) => x - y);
    const w = [...work].sort((x, y) => x - y);
    console.log(
      `the cast, drawn: ${what}: ${times.length} frames; between frames median ${a[a.length >> 1].toFixed(1)} ms, p99 ${a[Math.floor(a.length * 0.99)].toFixed(1)} ms, worst ${a[a.length - 1].toFixed(1)} ms, over 20 ms ${a.filter((x) => x > 20).length}; script per frame median ${w[w.length >> 1].toFixed(2)} ms, worst ${w[w.length - 1].toFixed(2)} ms`,
    );
  }

  layout();

  return {
    destroy() {
      dead = true;
      stop();
      for (const fn of cleanup) fn();
      canvas.width = canvas.height = 0;
      back.width = back.height = 0;
    },
    cast(kind) {
      if (cast) queued = true;
      else startCast(kind);
    },
    pin(kind, t) {
      // debug: draw a cast at a time (s) and hold it there; nothing runs
      if (phase !== 'done') return -1;
      stop();
      const c = makeCast(kind, reach(DEFAULT_TARGET), defaultLay(kind, 0), 5);
      cast = c;
      machine = new LineMachine(c);
      castT = Math.min(c.dur, Math.max(0, t));
      compose(true);
      if (q.has('castdebug')) {
        const pose = poseAt(c, castT, rest);
        const fig = paint(pose, { hat });
        const bad = fig.parts.filter((pt) => pt.erase.some((poly) => poly.some((v) => !Number.isFinite(v) || Math.abs(v) > 5000))).map((pt) => pt.name);
        console.log('pin', kind, castT.toFixed(2), JSON.stringify(pose), 'bad', bad.join(','), 'box', fig.box.map((v) => v.toFixed(0)).join(','));
      }
      cast = null;
      machine = null;
      castT = 0;
      return c.dur;
    },
    state() {
      const a = [...times].sort((x, y) => x - y);
      const w = [...work].sort((x, y) => x - y);
      return {
        phase,
        cast: cast ? cast.kind : '',
        castT: Math.round(castT * 1000) / 1000,
        castDur: cast ? Math.round(cast.dur * 100) / 100 : 0,
        queued,
        restL: Math.round(rest.L * 100) / 100,
        strokes: P ? P.n : 0,
        down,
        clock: Math.round(clock * 1000) / 1000,
        visible,
        held,
        running: raf !== 0,
        frames,
        canvas: `${canvas.width}x${canvas.height}`,
        mp: Math.round((canvas.width * canvas.height) / 1e4) / 100,
        cssW: Math.round(cssW),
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

function unite(a: [number, number, number, number], b: [number, number, number, number]): [number, number, number, number] {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}
