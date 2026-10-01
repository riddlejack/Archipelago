// The sled team over the Abisko room's dog rows: one ink drawing of a team in harness (three pairs of
// dogs on a gangline, tug lines and neck lines, a sled and a standing musher), running along a strip of
// its own between "The dogs" and the first dog row. Three pairs: IMG_1376 (the team running) shows a
// pair abreast on the gangline in X-back harnesses with the next pair ahead; the sledding clips from
// the same day show three pairs ahead of the sled.
//
// The team's place on the strip follows the scroll, eased, so it gathers speed and slows like a team;
// the legs follow its speed: a walk, a trot, then a lope with the back level, and a stand when the
// scrolling stops (the lead dog looks back, the wheel dog's tail wags). The feet do not slide: the
// stride is the distance travelled while a foot is down. Snow kicks up behind the paws and the runners,
// and paw prints and the runners' track fade on the white behind the team. The lines are drawn in one
// hand: a seeded wobble on every stroke, the same on every frame.
//
// Reduced motion and phones: the team standing, mid-strip. Debug: ?team=0.4 (place along the strip),
// ?team=0.4:0.25 (and the gait phase, held, at a lope), ?team=0.4:0.25:120 (at that speed, px/s),
// ?team=0.4:stand.
import type { LayerState } from '../../../components/room/layers';

type Pt = [number, number];
const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** A smooth value noise in one dimension, seeded: the hand's wobble. */
function noise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return (h(i) * (1 - u) + h(i + 1) * u) * 2 - 1;
}

interface Pen {
  ctx: CanvasRenderingContext2D;
  ink: string;
  paper: string;
  w: number;
}

/** A stroke through points (a smooth curve through their midpoints), each point nudged by the seed. */
function stroke(p: Pen, pts: Pt[], seed: number, opts: { w?: number; fill?: boolean; close?: boolean; wob?: number } = {}) {
  const { ctx } = p;
  const wob = opts.wob ?? 0.55;
  const q = pts.map(([x, y], i): Pt => [x + noise(seed * 7.13 + i * 1.71) * wob, y + noise(seed * 3.91 + i * 2.37 + 50) * wob]);
  // a Catmull-Rom curve through the points themselves, so a silhouette keeps its corners' places
  const path = () => {
    ctx.beginPath();
    const n = q.length;
    if (n === 2) {
      ctx.moveTo(q[0][0], q[0][1]);
      ctx.lineTo(q[1][0], q[1][1]);
      return;
    }
    const at = (i: number): Pt => (opts.close ? q[(i + n) % n] : q[Math.max(0, Math.min(n - 1, i))]);
    const T = 0.5 / 3;
    ctx.moveTo(q[0][0], q[0][1]);
    const last = opts.close ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const p0 = at(i - 1);
      const p1 = at(i);
      const p2 = at(i + 1);
      const p3 = at(i + 2);
      ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * T, p1[1] + (p2[1] - p0[1]) * T, p2[0] - (p3[0] - p1[0]) * T, p2[1] - (p3[1] - p1[1]) * T, p2[0], p2[1]);
    }
    if (opts.close) ctx.closePath();
  };
  path();
  if (opts.fill) {
    ctx.fillStyle = p.paper;
    ctx.fill();
  }
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = (opts.w ?? 1) * p.w;
  ctx.stroke();
}

/** Two-bone leg from the joint to the foot; `bend` +1 puts the middle joint ahead (front legs), −1 behind. */
function leg(hip: Pt, foot: Pt, a: number, b: number, bend: number): Pt {
  const dx = foot[0] - hip[0];
  const dy = foot[1] - hip[1];
  const d = Math.min(a + b - 0.01, Math.max(Math.abs(a - b) + 0.01, Math.hypot(dx, dy)));
  const ang = Math.atan2(dy, dx);
  const k = Math.acos(clamp01((a * a + d * d - b * b) / (2 * a * d)));
  const t = ang - bend * k;
  return [hip[0] + Math.cos(t) * a, hip[1] + Math.sin(t) * a];
}

// The gait: per leg, the phase offset at a walk, a trot and a lope (a transverse gallop), in the order
// near hind, near fore, far hind, far fore.
const OFF = {
  walk: [0, 0.25, 0.5, 0.75],
  trot: [0, 0.5, 0.5, 0],
  lope: [0, 0.55, 0.12, 0.45],
};

interface Gait {
  /** cycle position 0..1 */
  phase: number;
  /** speed, px/s */
  v: number;
}

interface Kick {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
}
interface Print {
  x: number;
  y: number;
  t: number;
  far: boolean;
  hind: boolean;
}

export function mountTeam(room: HTMLElement, forceStill: boolean) {
  const strip = room.querySelector<HTMLElement>('[data-team]');
  const cv = strip?.querySelector<HTMLCanvasElement>('canvas');
  if (!strip || !cv) return null;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const q = new URLSearchParams(location.search).get('team');
  const dbg = q
    ? (() => {
        const [pos, ph, sp] = q.split(':');
        return { pos: Number(pos), phase: ph === 'stand' ? null : ph !== undefined ? Number(ph) : null, stand: ph === 'stand', v: sp ? Number(sp) : 230 };
      })()
    : null;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let k = 1; // the drawing's scale: the strip's height over 150 px
  let ground = 0;
  let x = NaN; // the lead dogs' shoulder, strip px
  let v = 0;
  let lastT = 0;
  let idle = 0; // seconds standing
  const gait: Gait = { phase: 0, v: 0 };
  const kicks: Kick[] = [];
  const prints: Print[] = [];
  const runner: { x: number; t: number }[] = [];
  const down = [false, false, false, false, false, false, false, false, false, false, false, false];

  const resize = () => {
    const r = strip.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.round(r.width);
    H = Math.round(r.height);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    // the whole team (about 300 units, the musher's back to the leaders' noses) fits the strip's width
    k = Math.min(H / 104, (W - 24) / 300);
    ground = H - 9 * Math.min(k, H / 104);
  };

  /** Where along the strip the scroll puts the lead dogs: entering low on the screen to near its top. */
  const placeOf = (st: LayerState, top: number) => {
    const u = clamp01((st.vh * 0.95 - top) / (st.vh * 0.85));
    return { u, x: lerp(W * 0.3, W * 0.98, u) };
  };

  // --- drawing -----------------------------------------------------------------------------------

  /**
   * One dog, facing right, in units of k (withers 31 above the ground), its rump at hx. Proportions of
   * an Alaskan husky: body about as long as the dog is tall, chest to the elbow, a tucked flank, long
   * legs; the front legs straight under the shoulder, the hind legs with the stifle forward and the
   * hock behind. Drawn back to front: the far legs, the near legs, the body over their tops, the head.
   */
  const dog = (pen: Pen, hx: number, seed: number, legPhase: number[], g: { lift: number; L: number; bob: number; run: number; beta: number }, look: number, wag: number, tug: Pt | null, far: boolean) => {
    const s = k;
    const by = ground - g.bob * s;
    const P = (px: number, py: number): Pt => [hx + px * s, by + py * s];
    const G = (px: number, py: number): Pt => [hx + px * s, ground + py * s];
    const feet: { x: number; down: boolean; far: boolean; hind: boolean }[] = [];
    const legPen = (side: boolean): Pen => (side ? { ...pen, ink: pen.ink.replace(/[\d.]+\)$/, far ? '0.3)' : '0.55)') } : pen);
    const drawLeg = (front: boolean, sideFar: boolean, phase: number, id: number) => {
      const ph = ((phase % 1) + 1) % 1;
      let fx: number;
      let fy: number;
      let swing = 0;
      if (ph < g.beta) {
        fx = lerp(g.L / 2, -g.L / 2, ph / g.beta);
        fy = 0;
      } else {
        swing = (ph - g.beta) / (1 - g.beta);
        fx = lerp(-g.L / 2, g.L / 2, (1 - Math.cos(Math.PI * swing)) / 2);
        fy = -g.lift * Math.sin(Math.PI * swing) * (front ? 1 : 0.8);
      }
      const lp = legPen(sideFar);
      const dx = sideFar ? -2.5 : 0; // the far legs a little behind the near ones
      const w = sideFar ? 1.15 : 1.35;
      if (front) {
        // shoulder, elbow (behind), wrist; the pastern folds back in the swing
        const sh = P(30 + dx, -24);
        const paw = G(31.5 + dx + fx, fy);
        const fold = Math.sin(Math.PI * swing) * 1.25;
        const wrist: Pt = [paw[0] - Math.sin(-0.15 + fold) * 5 * s, paw[1] - Math.cos(-0.15 + fold) * 5 * s];
        const elbow = leg(sh, wrist, 10 * s, 11 * s, -1);
        stroke(lp, [sh, elbow, wrist], seed + id, { w, wob: 0.25 });
        const toe: Pt = [wrist[0] + Math.sin(-0.15 + fold) * 5 * s + 2.4 * s * Math.cos(fold), wrist[1] + Math.cos(-0.15 + fold) * 5 * s + 0.0];
        stroke(lp, [wrist, paw, [toe[0], paw[1] - Math.sin(fold) * 1.5 * s]], seed + id + 1, { w, wob: 0.15 });
        feet.push({ x: paw[0], down: fy === 0, far: sideFar, hind: false });
      } else {
        // hip, stifle (forward), hock (behind), paw
        const hip = P(5 + dx, -23);
        const paw = G(3.5 + dx + fx, fy);
        const kick = Math.sin(Math.PI * swing) * 0.5;
        const hock: Pt = [paw[0] - (2.5 + 3 * kick) * s, paw[1] - 7 * s];
        const stifle = leg(hip, hock, 11 * s, 10.5 * s, 1);
        stroke(lp, [hip, stifle, hock, paw], seed + id, { w, wob: 0.25 });
        stroke(lp, [paw, [paw[0] + 2.6 * s, paw[1]]], seed + id + 1, { w, wob: 0.1 });
        feet.push({ x: paw[0], down: fy === 0, far: sideFar, hind: true });
      }
    };
    drawLeg(false, true, legPhase[2], 21);
    drawLeg(true, true, legPhase[3], 23);
    drawLeg(false, false, legPhase[0], 25);
    drawLeg(true, false, legPhase[1], 27);
    // tail: held out and up behind when running, a sickle over the back when standing (and wagging)
    const tw = wag * 0.45;
    const rot = (px: number, py: number): Pt => {
      const c = Math.cos(tw);
      const sn = Math.sin(tw);
      return P(0.5 + px * c - py * sn, -27.5 + px * sn + py * c);
    };
    const up = 1 - g.run;
    // running: out behind, a little raised; standing: curled up over the back
    const tail: Pt[] = [
      P(0.5, -27.5),
      rot(lerp(-7, -4, up), lerp(-2.5, -6, up)),
      rot(lerp(-13, -6, up), lerp(-3.5, -13, up)),
      rot(lerp(-17, -2, up), lerp(-2, -16.5, up)),
    ];
    stroke(pen, tail, seed + 5, { w: 1.9, wob: 0.3 });
    // the body over the tops of the legs, filled with paper
    const body: Pt[] = [
      P(0, -28), // tail root
      P(4, -29.6), // croup
      P(12, -29.2), // loin
      P(20, -29.4), // back, level
      P(28, -31.2), // withers
      P(33.5, -28.6), // the neck's root, in front
      P(36.4, -23.6), // chest
      P(35.4, -18.6),
      P(31, -15.3), // brisket, down to the elbow
      P(24, -15.8),
      P(17, -18), // belly rising
      P(11.5, -20.6), // tuck
      P(8, -19.2),
      P(6.2, -16.4), // stifle: the thigh's front
      P(1, -17.2),
      P(-1.6, -21.5), // buttock
      P(-1.2, -25.6),
    ];
    stroke(pen, body, seed, { fill: true, close: true, w: 1.3 });
    // harness: the X-back's breast strap and the line along the back to the tug
    stroke(pen, [P(35.5, -25), P(30, -23.5), P(27.5, -30.5)], seed + 11, { w: 0.85, wob: 0.2 });
    stroke(pen, [P(27.5, -30.5), P(14, -30.2), P(2, -29.4)], seed + 12, { w: 0.85, wob: 0.2 });
    if (tug) stroke(pen, [P(1.5, -28.6), tug], seed + 13, { w: 0.85, wob: 0.3 });
    // neck and head: carried forward at the back's height when running, up when standing; or turned
    // to look back over the shoulder
    const lift = (1 - g.run) * 4;
    const dir = look > 0.5 ? -1 : 1;
    const nx = 31;
    const H0 = (px: number, py: number): Pt => P(nx + (px - nx) * dir, py - lift + (px > 33 ? g.run * 1.5 : 0));
    // the neck joins the body; the head on it
    const head: Pt[] = [
      H0(27, -30.6),
      H0(32, -34.6), // crest of the neck
      H0(37, -37.6), // poll
      H0(41, -38.1), // skull
      H0(44.6, -36.9), // stop
      H0(50, -35.3), // muzzle
      H0(52.2, -34.3), // nose
      H0(51.6, -32.7),
      H0(47, -32.3), // lip
      H0(42.6, -31.2), // jaw
      H0(38.6, -29.6), // throat
      H0(35.6, -26.6),
      H0(32, -25.6),
    ];
    stroke(pen, head, seed + 7, { fill: true, close: true, w: 1.25 });
    // the ears, upright and pointed
    stroke({ ...pen, ink: pen.ink.replace(/[\d.]+\)$/, '0.45)') }, [H0(35.8, -37), H0(36.2, -42.4 + g.run * 1.2), H0(38.6, -37.6)], seed + 18, { w: 1, fill: true });
    stroke(pen, [H0(37.6, -37.3), H0(38.7, -43.6 + g.run * 1.2), H0(41.5, -37.9)], seed + 8, { w: 1.15, fill: true });
    // the eye, the nose
    const e = H0(44, -35.6);
    pen.ctx.fillStyle = pen.ink;
    pen.ctx.beginPath();
    pen.ctx.arc(e[0], e[1], 0.8 * s, 0, TAU);
    pen.ctx.fill();
    const n = H0(51.8, -33.8);
    pen.ctx.beginPath();
    pen.ctx.arc(n[0], n[1], 0.9 * s, 0, TAU);
    pen.ctx.fill();
    // at a lope the mouth opens
    if (g.run > 0.5) stroke(pen, [H0(51, -32.9), H0(46.5, -32.5)], seed + 9, { w: 0.8, wob: 0.15 });
    return feet;
  };

  /**
   * The sled, a basket sled seen from the side, its bow at (sx, ground): long runners that curl up at
   * the front, three stanchions, the bed and the rail, the handlebar rising at the back; the musher
   * standing on the runner tails behind it, leaning in, hands on the bar.
   */
  const sled = (pen: Pen, sx: number, seed: number, run: number, bob: number) => {
    const s = k;
    const P = (px: number, py: number): Pt => [sx + px * s, ground + py * s];
    stroke(pen, [P(-70, 0), P(-30, 0.2), P(-4, 0), P(2, -2.5), P(4, -8), P(1.5, -12), P(-2, -12.5)], seed, { w: 1.35 });
    for (const [i, xx] of [-48, -28, -8].entries()) stroke(pen, [P(xx, 0), P(xx + 0.6, -12.5)], seed + 1 + i, { w: 1.05, wob: 0.2 });
    stroke(pen, [P(-50, -6.5), P(-6, -6.8)], seed + 5, { w: 0.9, wob: 0.3 });
    stroke(pen, [P(-50, -12.5), P(-28, -12.8), P(-2, -12.5)], seed + 6, { w: 1.1 });
    // the load: a duffel in the basket
    stroke(pen, [P(-44, -12.5), P(-42, -18), P(-30, -19), P(-22, -16.5), P(-21, -12.5)], seed + 14, { w: 1, fill: true });
    // handlebar
    stroke(pen, [P(-50, -12.5), P(-52.5, -27), P(-50, -33)], seed + 7, { w: 1.4 });
    // the musher, facing the team: knees a little bent, leaning in, both hands on the bar
    const lean = 1 + run * 2;
    const yb = -bob * 0.4;
    const ink2 = { ...pen, ink: pen.ink.replace(/[\d.]+\)$/, '0.5)') };
    // far leg and arm first, lighter
    stroke(ink2, [P(-57, -0.5), P(-56.5, -14 + yb), P(-60, -29 + yb)], seed + 9, { w: 1.4 });
    stroke(ink2, [P(-58 + lean, -50 + yb), P(-53.5 + lean * 0.5, -42 + yb), P(-50, -33)], seed + 17, { w: 1.3 });
    // near leg, boots on the runner
    stroke(pen, [P(-63, -0.5), P(-60.5, -14.5 + yb), P(-62.5, -29 + yb)], seed + 8, { w: 1.45 });
    stroke(pen, [P(-66, -0.7), P(-61, -0.7)], seed + 15, { w: 2, wob: 0.1 });
    stroke(pen, [P(-59.5, -0.7), P(-55, -0.7)], seed + 16, { w: 2, wob: 0.1 });
    // the parka, hip to shoulder, hood up behind the head
    const parka: Pt[] = [
      P(-66, -24 + yb),
      P(-67, -36 + yb),
      P(-64.5 + lean, -50 + yb),
      P(-61 + lean, -56 + yb),
      P(-56 + lean, -54 + yb),
      P(-54.5 + lean * 0.7, -44 + yb),
      P(-55, -32 + yb),
      P(-55.5, -24 + yb),
    ];
    stroke(pen, parka, seed + 10, { w: 1.3, fill: true, close: true });
    // the near arm: sleeve to the bar
    stroke(pen, [P(-60 + lean, -51 + yb), P(-55 + lean * 0.5, -41.5 + yb), P(-50.3, -33.2)], seed + 11, { w: 1.5 });
    // head: a face to the right, the hat with its bobble
    const hc = P(-58 + lean * 1.2, -60.5 + yb);
    const face: Pt[] = [
      [hc[0] - 4 * s, hc[1] + 2.5 * s],
      [hc[0] - 4.2 * s, hc[1] - 2 * s],
      [hc[0] + 0.5 * s, hc[1] - 4 * s],
      [hc[0] + 4 * s, hc[1] - 1.5 * s],
      [hc[0] + 4.8 * s, hc[1] + 0.6 * s],
      [hc[0] + 3.6 * s, hc[1] + 1.4 * s],
      [hc[0] + 3 * s, hc[1] + 3.6 * s],
      [hc[0] - 0.5 * s, hc[1] + 4.6 * s],
    ];
    stroke(pen, face, seed + 19, { w: 1.2, fill: true, close: true });
    stroke(pen, [[hc[0] - 4.8 * s, hc[1] - 0.5 * s], [hc[0] - 4 * s, hc[1] - 6 * s], [hc[0] + 2.5 * s, hc[1] - 6.6 * s], [hc[0] + 4.4 * s, hc[1] - 1.6 * s]], seed + 12, { w: 1.2, fill: true });
    const bb: Pt = [hc[0] - 1 * s, hc[1] - 8.2 * s];
    pen.ctx.beginPath();
    pen.ctx.arc(bb[0], bb[1], 1.7 * s, 0, TAU);
    pen.ctx.fillStyle = pen.ink;
    pen.ctx.fill();
    return { tail: P(-64, 0), bridle: P(1, -10) };
  };

  // --- the frame ---------------------------------------------------------------------------------

  const PAIR_GAP = 76; // withers to withers between pairs, in units
  const SLED_GAP = 22; // the wheel dogs' rumps to the sled's bow

  return (st: LayerState) => {
    const r = strip.getBoundingClientRect();
    if (r.bottom < -40 || r.top > st.vh + 40) {
      lastT = st.now;
      return;
    }
    if (Math.round(r.width) !== W || Math.round(r.height) !== H) resize();
    const still = forceStill || st.reducedMotion || st.vw < 768;
    const dt = lastT ? Math.min(0.1, Math.max(0, (st.now - lastT) / 1000)) : 0;
    lastT = st.now;
    const place = placeOf(st, r.top);
    // the team's place: eased towards where the scroll puts it, so it gathers and loses speed
    let target = place.x;
    if (still) target = W / 2 + 125 * k;
    if (dbg && Number.isFinite(dbg.pos)) target = lerp(W * 0.3, W * 0.98, clamp01(dbg.pos));
    if (!Number.isFinite(x) || still || dbg) {
      v = 0;
      x = target;
    } else {
      const nx = x + (target - x) * (1 - Math.exp(-dt / 0.55));
      v = dt > 0 ? (nx - x) / dt : 0;
      x = nx;
    }
    let speed = Math.abs(v);
    if (dbg) speed = dbg.stand ? 0 : dbg.v;
    // speed to gait: stride and cadence; the stride is what the body covers while a foot is down
    const run = smooth((speed - 90) / 160); // 0 trot or walk, 1 lope
    const trot = smooth((speed - 25) / 50);
    const beta = lerp(lerp(0.64, 0.5, trot), 0.36, run);
    const move = smooth(speed / 14);
    const f = speed < 1 ? 0 : Math.max(1.1, Math.min(4.2, (speed * beta) / (24 * k) + 0.8));
    const L = speed < 1 ? 0 : Math.min(30, (speed * beta) / f / k);
    if (dbg && dbg.phase !== null && Number.isFinite(dbg.phase)) gait.phase = dbg.phase;
    else gait.phase = (gait.phase + f * dt) % 1;
    const lift = (4 + 5 * run + 2 * trot) * move;
    const bobAmp = (0.5 + 1.6 * run) * move;
    const bob = run > 0.5 ? bobAmp * (0.5 + 0.5 * Math.sin(TAU * gait.phase)) : bobAmp * Math.abs(Math.sin(TAU * gait.phase));
    idle = speed < 6 ? idle + dt : 0;
    const off = OFF.walk.map((w, i) => lerp(lerp(w, OFF.trot[i], trot), OFF.lope[i], run));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const paper = getComputedStyle(room).getPropertyValue('--day-ground').trim() || '#f2f5f8';
    const ink = 'rgba(28,34,44,0.9)';
    const pen: Pen = { ctx, ink, paper, w: Math.max(0.9, k) };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // the trail first: the runners' track and the prints, fading
    const now = st.now / 1000;
    for (let i = prints.length - 1; i >= 0; i--) if (now - prints[i].t > 6) prints.splice(i, 1);
    for (let i = runner.length - 1; i >= 0; i--) if (now - runner[i].t > 9) runner.splice(i, 1);
    ctx.lineWidth = 0.8;
    for (let i = 1; i < runner.length; i++) {
      const a = runner[i - 1];
      const b = runner[i];
      if (Math.abs(a.x - b.x) > 30) continue;
      const al = 0.22 * (1 - (now - b.t) / 9);
      ctx.strokeStyle = `rgba(120,140,166,${al.toFixed(3)})`;
      for (const dy of [1.5, -2.5]) {
        ctx.beginPath();
        ctx.moveTo(a.x, ground + dy * k);
        ctx.lineTo(b.x, ground + dy * k);
        ctx.stroke();
      }
    }
    for (const p of prints) {
      const al = 0.4 * (1 - (now - p.t) / 6);
      ctx.fillStyle = `rgba(112,132,160,${al.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 1.6 * k, 0.75 * k, 0, 0, TAU);
      ctx.fill();
    }

    // the team, back to front: the sled, the wheel pair, the swing pair, the leaders; far dogs first
    const lead = x;
    const pairs = [2, 1, 0].map((i) => lead - i * PAIR_GAP * k);
    const sledFront = pairs[0] - (31 + SLED_GAP) * k;
    const sl = sled(pen, sledFront, 300, run, bob);
    // the gangline: from the sled's bridle forward at tug height, sagging a little between pairs
    const gy = ground - 25 * k;
    const farPen: Pen = { ...pen, ink: 'rgba(28,34,44,0.4)' };
    const allFeet: { x: number; down: boolean; far: boolean; hind: boolean; id: number }[] = [];
    const FAR_DX = 4 * k;
    const FAR_DY = -3.2 * k;
    // the far dogs (lighter, a little up the strip) behind the line
    pairs.forEach((hx0, pi) => {
      const hx = hx0 - 31 * k;
      ctx.save();
      ctx.translate(FAR_DX, FAR_DY);
      const ph = off.map((o) => gait.phase + o + 0.07 * (pi + 1));
      const feet = dog(farPen, hx, 100 + pi * 50, ph, { lift, L, bob, run, beta }, 0, Math.sin(now * 5 + pi) * (idle > 0.6 ? 0.6 : 0), null, true);
      ctx.restore();
      feet.forEach((f, li) => allFeet.push({ ...f, x: f.x + FAR_DX, far: true, id: pi * 8 + 4 + li }));
    });
    // the line itself
    const line: Pt[] = [sl.bridle];
    pairs.forEach((hx0) => {
      line.push([hx0 - 40 * k, gy + 1.2 * k]);
      line.push([hx0 + 3 * k, gy - 1 * k]);
    });
    line.push([lead + 6 * k, gy - 2 * k]);
    stroke(pen, line, 400, { w: 0.95, wob: 0.4 });
    // the near dogs, over the line
    pairs.forEach((hx0, pi) => {
      const hx = hx0 - 31 * k;
      const ph = off.map((o) => gait.phase + o + 0.03 * pi);
      const leader = pi === 2;
      const wheel = pi === 0;
      const look = leader && idle > 1.2 ? smooth((idle - 1.2) / 0.3) * (Math.sin(now * 0.9) > -0.2 ? 1 : 0) : 0;
      const wag = wheel && idle > 0.5 ? Math.sin(now * 9) * 0.9 : leader ? 0 : Math.sin(now * 2.2 + pi) * 0.08 * move;
      const tug: Pt = [hx - 9 * k, gy + 1 * k];
      const feet = dog(pen, hx, 10 + pi * 50, ph, { lift, L, bob, run, beta }, look, wag, tug, false);
      feet.forEach((f, li) => allFeet.push({ ...f, id: pi * 8 + li }));
    });

    // prints where a foot comes down, kicked snow where one leaves the ground
    if (!still && speed > 4 && dt > 0) {
      allFeet.forEach((f) => {
        const was = down[f.id] ?? false;
        if (f.down && !was) prints.push({ x: f.x, y: ground + (f.far ? -4.5 : 0.6) * k, t: now, far: f.far, hind: f.hind });
        if (!f.down && was && speed > 70) {
          const n = speed > 180 ? 3 : 1;
          for (let j = 0; j < n; j++)
            kicks.push({ x: f.x, y: ground + (f.far ? -4 : 0) * k, vx: -Math.sign(v || 1) * (20 + Math.random() * 50) * k, vy: -(30 + Math.random() * 60) * k, t: 0, life: 0.45 + Math.random() * 0.35 });
        }
        down[f.id] = f.down;
      });
      // the runners
      const last = runner[runner.length - 1];
      if (!last || Math.abs(last.x - sl.tail[0]) > 5) runner.push({ x: sl.tail[0], t: now });
      if (speed > 110 && Math.random() < dt * 14) kicks.push({ x: sl.tail[0] + 4 * k, y: ground, vx: -(30 + Math.random() * 40) * k, vy: -(20 + Math.random() * 40) * k, t: 0, life: 0.6 });
    }
    for (let i = kicks.length - 1; i >= 0; i--) {
      const s = kicks[i];
      s.t += dt;
      if (s.t > s.life) {
        kicks.splice(i, 1);
        continue;
      }
      s.vy += 240 * k * dt;
      s.x += s.vx * dt;
      s.y = Math.min(ground + 1, s.y + s.vy * dt);
      const al = 0.55 * (1 - s.t / s.life);
      ctx.fillStyle = `rgba(118,138,164,${al.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, (0.9 + s.t * 1.6) * k, 0, TAU);
      ctx.fill();
    }
  };
}
