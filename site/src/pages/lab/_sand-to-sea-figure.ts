// The Sand to sea figures, for the passage to mount: Jack doing the worm walk along a crest, and a tiny Paul
// Atreides riding the worm. Each draws into a 2D context it is given, at a position and scale it is given, on
// a clock it is given (seconds). The host sizes the canvas and sets its device-pixel transform.
//
//   const jack = mountFigure(ctx, { x, y, height: 120, facing: 1 });
//   jack.onFootprint((m) => pressIntoSand(m, jack.groundToScreen(m.x, m.z)));
//   frame: ctx.clearRect(...); jack.draw(t);
//   jack.setState('thump', { dir: 2.6 }); jack.setState('rest'); jack.hitTest(px, py) && jack.setState('clicked');
//
// States: walk (the worm-walk loop, 8 s, one way), rest (he finishes the beat he is in, settles and stands
// perfectly still), thump (freeze mid-step, look toward dir, tiptoe on), clicked (startle, shush you, carry
// on). pin('walk', 0.42) holds a state at a phase for stills.

import { type Mark, type Pose, type Skeleton, type State, CLICK_DUR, D, REST_IN, REST_OUT, T, THUMP_DUR, clickedPose, fallPose, marksBetween, restWindowAt, solve, thumpPose, thumpRate, toRest, walkPose } from './_sand-to-sea-figure-rig';
import { type Lag, type View, bounds, drawJack, groundToScreen } from './_sand-to-sea-figure-jack';
import { type V3, add, at, mul, sub } from './_sand-to-sea-figure-ink';
import { drawPaul, paulPose, type PaulState } from './_sand-to-sea-figure-paul';

export type { Mark, State, PaulState };
export { T as WALK_SECONDS, D as WALK_CM };

/** Jack's height in cm (the rig's); `height` options are px for this. */
const JACK_CM = 180;

type Seg =
  | { kind: 'walk'; t0: number; w0: number }
  | { kind: 'rest'; t0: number; w0: number; base?: Pose }
  | { kind: 'unrest'; t0: number; w0: number }
  | { kind: 'thump'; t0: number; w0: number; dir: number }
  | { kind: 'clicked'; t0: number; w0: number; back: 'walk' | 'rest' }
  | { kind: 'fall'; t0: number; w0: number; base: Pose; way: 1 | -1; from: Seg['kind']; samples: [number, number, number, number, number][] };

function thumpW(u: number): number {
  // the walk clock's advance during a thump (integral of thumpRate)
  const n = Math.max(1, Math.ceil(u / 0.02));
  let w = 0;
  for (let i = 0; i < n; i++) w += thumpRate(((i + 0.5) / n) * u) * (u / n);
  return w;
}
const standOf = (p: Pose) => toRest(p, 1);

// The hair and the cloth follow through: each is a damped spring on a point of the body, run over the last half
// second of the body's motion every frame (a pure function of the clock, so a still body has still hair, and a
// pinned phase draws the same every time).
const LAG_N = 16;
const LAG_H = 1 / 30;
interface Spring {
  w: number;
  z: number;
}
const HAIR: Spring = { w: 2 * Math.PI * 2.1, z: 0.32 };
const HEM: Spring = { w: 2 * Math.PI * 2.6, z: 0.38 };
const SHIRT: Spring = { w: 2 * Math.PI * 3.2, z: 0.45 };
function follow(y: V3[], sp: Spring): V3 {
  // y[0] the oldest .. y[n-1] now; returns the spring's offset from the point now
  let x: V3 = y[0];
  let v: V3 = [0, 0, 0];
  const sub_ = 3;
  const dt = LAG_H / sub_;
  for (let i = 1; i < y.length; i++) {
    for (let k = 1; k <= sub_; k++) {
      const tgt = add(y[i - 1], mul(sub(y[i], y[i - 1]), k / sub_));
      const acc = add(mul(sub(tgt, x), sp.w * sp.w), mul(v, -2 * sp.z * sp.w));
      v = add(v, mul(acc, dt));
      x = add(x, mul(v, dt));
    }
  }
  return sub(x, y[y.length - 1]);
}
export interface FigureOpts {
  /** screen px of the sand under his starting point */
  x: number;
  y: number;
  /** his height in px (default 120) */
  height?: number;
  facing?: 1 | -1;
  /** the walk clock to start from (seconds; default 0) */
  walk?: number;
  /** cast a shadow on the sand (and contact shadows under the feet) */
  shadow?: boolean;
  shadowColor?: string;
  /** where the shadow is drawn (default: the figure's own context, with alpha). A context whose canvas has
   *  `mix-blend-mode: multiply` over the photograph gives the photograph's own shade: pass shadowMultiply. */
  shadowTarget?: CanvasRenderingContext2D;
  shadowMultiply?: boolean;
  /** atmosphere between him and the camera: 0 none .. 0.2 (a veil of the sand's light colour over him) */
  haze?: number;
  hazeColor?: string;
  /** the painted finish (default true); false draws flat cels */
  paint?: boolean;
}

export function mountFigure(target: HTMLCanvasElement | CanvasRenderingContext2D, opts: FigureOpts) {
  const ctx = target instanceof HTMLCanvasElement ? target.getContext('2d')! : target;
  const view: View = { ox: opts.x, oy: opts.y, s: (opts.height ?? 120) / JACK_CM, facing: opts.facing ?? 1 };
  let seg: Seg = { kind: 'walk', t0: 0, w0: opts.walk ?? 0 };
  let now = 0;
  let started = false;
  let wantRest = false;
  /** rest at once, from any beat (the foot in the air is set down where it is), not at the loop's next pause */
  let restNow = false;
  // (for the dune scene) the ground's slope under him, a look toward something, a flinch: laid over whatever he is doing
  let slope = 0;
  let slopeX = 0;
  const lookS = { from: 0, to: 0, t0: -1e9, dir: 0 };
  let flinchT0 = -1e9;
  const sm01 = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
  const lookK = (t: number) => lookS.from + (lookS.to - lookS.from) * sm01((t - lookS.t0) / 0.45);
  const mod = (p: Pose, t: number): Pose => {
    const k = lookK(t);
    const fu = t - flinchT0;
    if (k <= 0 && !(fu >= 0 && fu < 0.9)) return p;
    const o: Pose = { ...p, P: [...p.P] as V3, arm: [[...p.arm[0]] as V3, [...p.arm[1]] as V3], feet: [{ ...p.feet[0] }, { ...p.feet[1] }] };
    if (k > 0) {
      const hy = Math.max(-1.0, Math.min(1.25, lookS.dir));
      o.hyaw += (hy - o.hyaw) * k;
      o.twist += Math.max(-0.3, Math.min(0.4, lookS.dir - hy)) * k;
      o.look += (Math.sign(lookS.dir) * 0.5 - o.look) * k;
    }
    if (fu >= 0 && fu < 0.9) {
      // a start: the shoulders jump, the eyes go wide, a small hop of the body (the feet stay in their prints)
      const a = sm01(fu / 0.06) * (1 - sm01((fu - 0.45) / 0.4));
      const j = fu < 0.36 ? Math.sin(Math.PI * (fu / 0.36)) : 0;
      o.P[1] += 4 * j - 2.5 * a;
      o.sq += 0.07 * j - 0.05 * a * (1 - j);
      o.shrug = Math.max(o.shrug, a * 1.1);
      o.eye += (1.5 - o.eye) * a;
      o.brow += (1 - o.brow) * a;
      o.open += (0.6 - o.open) * a;
      o.splay = Math.max(o.splay, a);
      o.spitch -= 0.1 * a;
      const up: V3[] = [[2, -6, 34], [4, -6, 32]];
      for (let i = 0; i < 2; i++) for (let c = 0; c < 3; c++) o.arm[i][c] += (up[i][c] - o.arm[i][c]) * a * 0.7;
    }
    return o;
  };
  let pinned: { u: number } | null = null;
  let lastW = seg.w0;
  const listeners = new Set<(m: Mark) => void>();
  const history: Mark[] = [];
  let sk: Skeleton | null = null;
  let skPrev: Skeleton | null = null;
  let lag: Lag | null = null;
  /** the segment before this one, so the springs can look back across a change of state */
  let prevSeg: Seg | null = null;
  const setSeg = (n: Seg) => {
    prevSeg = seg;
    seg = n;
  };

  /** The pose and walk clock `u` seconds into a segment. */
  function evalSeg(s: Seg, u: number): { pose: Pose; w: number } {
    switch (s.kind) {
      case 'walk':
        return { pose: walkPose(s.w0 + u), w: s.w0 + u };
      case 'rest': {
        const base = s.base ?? walkPose(s.w0);
        return { pose: toRest(base, u / REST_IN), w: s.w0 };
      }
      case 'unrest': {
        const base = walkPose(s.w0);
        return { pose: toRest(base, 1 - u / REST_OUT), w: s.w0 };
      }
      case 'thump': {
        const w = s.w0 + thumpW(u);
        return { pose: thumpPose(walkPose(w), u, s.dir), w };
      }
      case 'clicked': {
        const base = s.back === 'rest' ? standOf(walkPose(s.w0)) : walkPose(s.w0);
        return { pose: clickedPose(base, u), w: s.w0 };
      }
      case 'fall': {
        // (how far gone he is, as it was at that moment: the last samples given, joined)
        const tt = s.t0 + u, sp = s.samples;
        let v = sp.length ? sp[sp.length - 1] : [0, 0, 0, 0, 0];
        for (let i = sp.length - 1; i > 0; i--) {
          if (sp[i - 1][0] <= tt) { const a = sp[i - 1], b = sp[i], k = Math.max(0, Math.min(1, (tt - a[0]) / Math.max(1e-4, b[0] - a[0]))); v = a.map((x, j) => x + (b[j] - x) * k); break; }
          if (i === 1) v = sp[0];
        }
        return { pose: fallPose(s.base, v[1], s.way, tt, v[2], v[3], v[4]), w: s.w0 };
      }
    }
  }
  /** The pose at time u of this segment; before it began, the segment before (or this one's start). */
  function poseAt(u: number): Pose {
    const tAbs = pinned ? now : seg.t0 + u;
    if (u >= 0 || (pinned && seg.kind === 'walk')) return mod(evalSeg(seg, u).pose, tAbs);
    if (!pinned && prevSeg) return mod(evalSeg(prevSeg, Math.max(0, seg.t0 + u - prevSeg.t0)).pose, tAbs);
    return mod(evalSeg(seg, 0).pose, tAbs);
  }
  function segU(): number {
    return pinned ? pinned.u : now - seg.t0;
  }
  /** Move on to the next segment when this one is done. */
  function advance() {
    if (pinned) return;
    for (let guard = 0; guard < 4; guard++) {
      const u = now - seg.t0;
      const { w, pose } = evalSeg(seg, u);
      if (seg.kind === 'walk' && wantRest && (restNow || restWindowAt(w))) {
        setSeg({ kind: 'rest', t0: now, w0: w });
      } else if (seg.kind === 'thump' && wantRest && restNow) {
        setSeg({ kind: 'rest', t0: now, w0: w, base: pose });
      } else if (seg.kind === 'unrest' && u >= REST_OUT) {
        setSeg({ kind: 'walk', t0: seg.t0 + REST_OUT, w0: seg.w0 });
      } else if (seg.kind === 'thump' && u >= THUMP_DUR) {
        setSeg({ kind: 'walk', t0: seg.t0 + THUMP_DUR, w0: w });
      } else if (seg.kind === 'clicked' && u >= CLICK_DUR) {
        setSeg(seg.back === 'rest' ? { kind: 'rest', t0: seg.t0 + CLICK_DUR - REST_IN - 0.4, w0: seg.w0 } : { kind: 'walk', t0: seg.t0 + CLICK_DUR, w0: seg.w0 });
      } else break;
    }
  }
  function compute() {
    const u = segU();
    const cur = evalSeg(seg, u);
    // a moment earlier, for the hair and the cloth's lag (zero when nothing moves)
    const du = 1 / 30;
    const before = evalSeg(seg, Math.max(0, u - du));
    const tAbs = pinned ? now : seg.t0 + u;
    sk = solve(mod(cur.pose, tAbs));
    skPrev = u - du >= 0 ? solve(mod(before.pose, tAbs - du)) : sk;
    // the springs: the body's last half second
    const hair: V3[] = [];
    const hemN: V3[] = [];
    const hemF: V3[] = [];
    const hips: V3[] = [];
    for (let k = LAG_N - 1; k >= 0; k--) {
      const b = k === 0 ? sk : solve(poseAt(u - k * LAG_H));
      hair.push(at(b.head, 0.6, 24, 0));
      hemN.push(b.ankle[0]);
      hemF.push(b.ankle[1]);
      hips.push(b.pelvis.o);
    }
    lag = { hair: follow(hair, HAIR), hem: [follow(hemN, HEM), follow(hemF, HEM)], shirt: follow(hips, SHIRT) };
    if (!pinned && cur.w > lastW) {
      for (const m of marksBetween(lastW, cur.w)) {
        history.push(m);
        if (history.length > 600) history.shift();
        for (const l of listeners) l(m);
      }
    }
    lastW = Math.max(lastW, cur.w);
    return cur;
  }

  // He is painted into a layer of his own (so the haze veils him alone), placed on whole device pixels.
  let layer: HTMLCanvasElement | OffscreenCanvas | null = null;
  let lctx: CanvasRenderingContext2D | null = null;
  let scratch: HTMLCanvasElement | OffscreenCanvas | null = null;
  let sctx: CanvasRenderingContext2D | null = null;
  function paint(dt: number) {
    const m = ctx.getTransform();
    const dpr = Math.hypot(m.a, m.b) || 1;
    const shadow = opts.shadow ?? true;
    const sCtx = shadow ? opts.shadowTarget ?? ctx : null;
    const common = { dev: dpr, shadowMultiply: !!(opts.shadowTarget && opts.shadowMultiply), shadowColor: opts.shadowColor, lag, paint: opts.paint ?? true };
    const b = bounds(sk!, view);
    if (slope) { const dy = Math.abs(slope) * (b.x1 - b.x0); b.y0 -= dy; b.y1 += dy; }
    const pad = 16 * view.s;
    const X0 = Math.floor((b.x0 - pad) * m.a + m.e);
    const Y0 = Math.floor((b.y0 - pad) * m.d + m.f);
    const W = Math.ceil((b.x1 - b.x0 + 2 * pad) * m.a) + 2;
    const H = Math.ceil((b.y1 - b.y0 + 2 * pad) * m.d) + 2;
    if (!layer) {
      if (typeof OffscreenCanvas !== 'undefined') layer = new OffscreenCanvas(W, H);
      else if (typeof document !== 'undefined') layer = document.createElement('canvas');
      if (layer) lctx = layer.getContext('2d') as CanvasRenderingContext2D;
      if (typeof OffscreenCanvas !== 'undefined') scratch = new OffscreenCanvas(W, H);
      else if (typeof document !== 'undefined') scratch = document.createElement('canvas');
      if (scratch) sctx = scratch.getContext('2d') as CanvasRenderingContext2D;
    }
    if (!layer || !lctx || m.b !== 0 || m.c !== 0) {
      drawJack(ctx, sk!, skPrev, dt, view, { ...common, shadowCtx: sCtx });
      return;
    }
    // (the ground's slope: everything is sheared about slopeX, so he stays upright and his feet and shadow follow the ground)
    if (slope && sCtx) { sCtx.save(); sCtx.transform(1, slope, 0, 1, 0, -slope * slopeX); }
    if (layer.width < W || layer.height < H) {
      layer.width = Math.max(layer.width, W);
      layer.height = Math.max(layer.height, H);
    }
    if (scratch && (scratch.width !== layer.width || scratch.height !== layer.height)) {
      scratch.width = layer.width;
      scratch.height = layer.height;
    }
    const lc = lctx;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.clearRect(0, 0, W, H);
    lc.setTransform(m.a, 0, 0, m.d, m.e - X0, m.f - Y0);
    if (slope) lc.transform(1, slope, 0, 1, 0, -slope * slopeX);
    // (the shadow goes straight onto the sand's context; the figure into the layer)
    drawJack(lc, sk!, skPrev, dt, view, { ...common, shadowCtx: sCtx, scratch: sctx });
    if (slope && sCtx) sCtx.restore();
    const hz = opts.haze ?? 0;
    if (hz > 0) {
      lc.setTransform(1, 0, 0, 1, 0, 0);
      lc.globalCompositeOperation = 'source-atop';
      lc.globalAlpha = hz;
      lc.fillStyle = opts.hazeColor ?? 'rgb(222,178,118)';
      lc.fillRect(0, 0, W, H);
      lc.globalAlpha = 1;
      lc.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer as CanvasImageSource, 0, 0, W, H, X0, Y0, W, H);
    ctx.restore();
  }

  const api = {
    get state(): State {
      if (seg.kind === 'unrest') return 'walk';
      return seg.kind;
    },
    /** walk | rest | thump ({ dir }: radians, 0 ahead, + toward the viewer and round behind) | clicked */
    setState(s: State, o: { dir?: number; now?: boolean } = {}) {
      pinned = null;
      const u = now - seg.t0;
      const { w } = evalSeg(seg, u);
      if (s === 'rest') {
        wantRest = true;
        restNow = !!o.now;
        advance();
        return;
      }
      if (s === 'walk') {
        wantRest = false;
        if (seg.kind === 'fall') {
          // (got up from a fall that caught him standing: out of the stand as from a rest; otherwise straight on)
          const got = seg.samples.length && seg.samples[seg.samples.length - 1][4] >= 1;
          setSeg(got && seg.from === 'rest' ? { kind: 'unrest', t0: now, w0: seg.w0 } : { kind: 'walk', t0: now, w0: seg.w0 });
          prevSeg = null;
          return;
        }
        if (seg.kind === 'rest') setSeg({ kind: 'unrest', t0: now - REST_OUT * (1 - Math.min(1, u / REST_IN)), w0: seg.w0 });
        return;
      }
      if (s === 'thump') {
        if (seg.kind === 'rest' || seg.kind === 'unrest') {
          // from a rest: get up first (the unrest), then the thump catches him on the next beat
          wantRest = false;
          setSeg({ kind: 'unrest', t0: now, w0: seg.w0 });
        }
        setSeg({ kind: 'thump', t0: now, w0: w, dir: o.dir ?? 2.6 });
        return;
      }
      if (s === 'clicked') {
        if (seg.kind === 'clicked') return;
        const back = seg.kind === 'rest' ? 'rest' : 'walk';
        if (seg.kind === 'thump' && u < 2) return; // frozen with fright already
        setSeg({ kind: 'clicked', t0: now, w0: w, back });
      }
    },
    /**
     * The sand goes from under him (see fallPose): `way` +1 ahead of him, -1 behind; `f` 0 standing .. 1 off balance ..
     * 2 down .. 3 going over, or 3 .. 4 crouched under something coming down; `o.aghast` and `o.up` as fallPose's.
     * Called every frame with how far gone he is now; the first call starts it from whatever he was doing. Once `up`
     * has reached 1, setState('walk') walks him on from how he stood.
     */
    fall(way: 1 | -1, f: number, cower = 0, o: { aghast?: number; up?: number } = {}) {
      pinned = null;
      if (seg.kind !== 'fall') {
        const cur = evalSeg(seg, now - seg.t0);
        setSeg({ kind: 'fall', t0: now, w0: cur.w, base: cur.pose, way, from: seg.kind, samples: [[now, 0, 0, 0, 0]] });
      }
      if (seg.kind === 'fall') {
        seg.way = way;
        seg.samples.push([now, f, cower, o.aghast ?? 0, o.up ?? 0]);
        if (seg.samples.length > 40) seg.samples.shift();
      }
    },
    /** Hold a state at a phase (0..1 of its length) for stills: pin('walk', 0.42), pin('rest'). */
    pin(s: State, phase = 0, o: { dir?: number; walk?: number } = {}) {
      const p = Math.max(0, Math.min(1, phase));
      if (s === 'walk') {
        seg = { kind: 'walk', t0: 0, w0: (o.walk ?? 0) + p * T };
        pinned = { u: 0 };
        // so the hair and cloth lag show in a still, look a moment back
        seg = { kind: 'walk', t0: 0, w0: (o.walk ?? 0) + p * T - 1 / 30 };
        pinned = { u: 1 / 30 };
      } else if (s === 'rest') {
        seg = { kind: 'rest', t0: 0, w0: o.walk ?? 0 };
        // settled: the springs have stopped
        pinned = { u: REST_IN + 0.6 + p * 2 };
      } else if (s === 'thump') {
        seg = { kind: 'thump', t0: 0, w0: o.walk ?? 0.42, dir: o.dir ?? 2.6 };
        pinned = { u: p * THUMP_DUR };
      } else {
        seg = { kind: 'clicked', t0: 0, w0: o.walk ?? 0.95, back: 'walk' };
        pinned = { u: p * CLICK_DUR };
      }
      lastW = Infinity;
      prevSeg = null;
    },
    setPosition(x: number, y: number) {
      view.ox = x;
      view.oy = y;
    },
    /** his height in px */
    setScale(heightPx: number) {
      view.s = heightPx / JACK_CM;
    },
    setFacing(f: 1 | -1) {
      view.facing = f;
    },
    /** The ground's slope under him (screen px down per px to the right), about screen x `pivotX`: he is sheared, not turned. */
    setSlope(k: number, pivotX: number) {
      slope = k;
      slopeX = pivotX;
    },
    /** Turn his head toward `dir` (as for thump: 0 ahead, + toward the viewer, - the far side) over whatever he is doing; null lets go. */
    look(dir: number | null) {
      const k = lookK(now);
      if (dir == null) { if (lookS.to !== 0) { lookS.from = k; lookS.to = 0; lookS.t0 = now; } return; }
      lookS.dir = dir;
      if (lookS.to !== 1) { lookS.from = k; lookS.to = 1; lookS.t0 = now; }
    },
    /** A start (0.9 s), over whatever he is doing. */
    flinch() {
      flinchT0 = now;
    },
    /** whether anything is still moving him (false: the next frame is the same as this one) */
    moving() {
      const u = now - seg.t0;
      const settled = seg.kind === 'rest' && u > REST_IN + 0.6;
      return !(settled && now - lookS.t0 > 1.1 && now - flinchT0 > 1.5);
    },
    /** Step the clock to t (seconds) without drawing. */
    update(t: number) {
      if (!started) {
        started = true;
        seg = { ...seg, t0: t } as Seg;
      }
      now = t;
      advance();
      return compute();
    },
    /** Step to t and draw. */
    draw(t: number) {
      const prevNow = now;
      api.update(t);
      const dt = pinned ? 1 / 30 : Math.max(1 / 240, Math.min(1 / 30, t - prevNow || 1 / 30));
      paint(dt);
    },
    /** Called with each print and each piece of the dragged groove, as it is made. Returns an unsubscribe. */
    onFootprint(cb: (m: Mark) => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    /** Every mark made so far (the last 600). */
    marks: () => history as readonly Mark[],
    /** Marks for any stretch of the walk clock, without walking it (for laying a trail down ahead of time). */
    marksBetween,
    /** Screen px of a point on the sand (cm along his line, cm toward the viewer). */
    groundToScreen: (x: number, z: number) => groundToScreen(view, x, z),
    /** cm along his line where his hips are now */
    travel: () => sk?.pose.P[0] ?? 0,
    /** the walk clock (seconds) */
    walkClock: () => lastW,
    hitTest(x: number, y: number) {
      if (!sk) return false;
      const b = bounds(sk, view);
      return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
    },
    bounds: () => (sk ? bounds(sk, view) : null),
    skeleton: () => sk,
    view,
  };
  return api;
}
export type Figure = ReturnType<typeof mountFigure>;

// ---------- Paul ----------
export interface PaulOpts {
  /** screen px of his feet (on the worm's back) */
  x: number;
  y: number;
  /** his height in px (14 to 30 in the passage) */
  height?: number;
  facing?: 1 | -1;
  /** the slope under his feet (rad, + nose up), as the worm arcs */
  tilt?: number;
}
export function mountPaul(target: HTMLCanvasElement | CanvasRenderingContext2D, opts: PaulOpts) {
  const ctx = target instanceof HTMLCanvasElement ? target.getContext('2d')! : target;
  const v = { x: opts.x, y: opts.y, h: opts.height ?? 22, facing: opts.facing ?? 1, tilt: opts.tilt ?? 0 };
  let state: PaulState = 'ride';
  let pinnedT: number | null = null;
  let restAt = 0;
  return {
    get state() {
      return state;
    },
    setState(s: PaulState) {
      state = s;
    },
    pin(s: PaulState, t: number) {
      state = s;
      pinnedT = t;
    },
    setPosition(x: number, y: number) {
      v.x = x;
      v.y = y;
    },
    setScale(heightPx: number) {
      v.h = heightPx;
    },
    setFacing(f: 1 | -1) {
      v.facing = f;
    },
    setTilt(a: number) {
      v.tilt = a;
    },
    draw(t: number) {
      const tt = pinnedT ?? t;
      if (state === 'ride') restAt = tt;
      drawPaul(ctx, paulPose(state === 'ride' ? tt : restAt, state), v);
    },
  };
}
export type Paul = ReturnType<typeof mountPaul>;
