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
// ?team=0.4:stand; ?team=0.4::120 runs at that speed with the legs moving.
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

/** The same ink at a fraction of its opacity. */
function fade(ink: string, k: number): string {
  return ink.replace(/([\d.]+)\)$/, (_, a) => `${(Number(a) * k).toFixed(3)})`);
}
const fadePen = (p: Pen, k: number): Pen => ({ ...p, ink: fade(p.ink, k) });

/** A tapered limb through joints, widths per joint (px), filled with paper and outlined. */
function limb(p: Pen, pts: Pt[], widths: number[], seed: number) {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const w = widths[i] / 2;
    left.push([pts[i][0] - ty * w, pts[i][1] + tx * w]);
    right.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  stroke(p, [...left, ...right.reverse()], seed, { fill: true, close: true, w: 1.1, wob: 0.18 });
}

/** A paw at the end of a leg: a small rounded foot pointing forward, curled back in the swing. */
function foot(p: Pen, at: Pt, fold: number, seed: number) {
  const s = p.w / 0.8;
  const len = 3 * s * Math.cos(Math.min(1.2, fold));
  stroke(p, [[at[0] - 0.6 * s, at[1]], [at[0] + len, at[1] - Math.sin(fold) * 1.4 * s]], seed, { w: 2.2, wob: 0.05 });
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
        return { pos: Number(pos), phase: ph === 'stand' || ph === '' ? null : ph !== undefined ? Number(ph) : null, stand: ph === 'stand', v: sp ? Number(sp) : 230 };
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
    // the whole team (about 315 units, the runner tails to the far leader's nose) fits the strip's width
    k = Math.min(H / 104, (W - 20) / 318);
    ground = H - 9 * Math.min(k, H / 104);
  };

  /** Where along the strip the scroll puts the lead dogs: entering low on the screen to near its top. */
  const placeOf = (st: LayerState, top: number) => {
    const u = clamp01((st.vh * 0.95 - top) / (st.vh * 0.85));
    return { u, x: lerp(W * 0.3, W * 0.98, u) };
  };

  // --- drawing -----------------------------------------------------------------------------------

  /**
   * One dog, facing right, in units of k (withers 32 above the ground), its rump at hx. An Alaskan
   * husky: a deep chest to the elbow, a tucked flank, long legs with the thigh and the shoulder carrying
   * mass, a wedge head with a stop and pricked ears, a brush of a tail. The legs are tapered shapes,
   * not lines: thick at the top, fine at the pastern. At a lope the back flexes with the stride
   * (rounded as the hind feet gather under, flat as they reach). Drawn back to front: the far legs,
   * the tail, the body, the near legs over it, the head. `sit` folds the dog down onto its haunches.
   */
  const dog = (
    pen: Pen,
    hx: number,
    seed: number,
    legPhase: number[],
    g: { lift: number; L: number; bob: number; run: number; beta: number; flex: number },
    o: { look: number; wag: number; sit: number; tug: Pt | null },
  ) => {
    const s = k;
    const sit = o.sit;
    const bob = g.bob * (1 - sit);
    // sitting: the body pivots up about the haunch
    const ang = -0.4 * sit;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const PV: Pt = [2, -9];
    const by = ground - bob * s;
    const P = (px: number, py: number): Pt => {
      const dx = px - PV[0];
      const dy = py - PV[1] + sit * 7.5;
      return [hx + (PV[0] + dx * ca - dy * sa) * s, by + (PV[1] + dx * sa + dy * ca) * s];
    };
    const G = (px: number, py: number): Pt => [hx + px * s, ground + py * s];
    const f = g.flex * (1 - sit);
    const feet: { x: number; down: boolean; hind: boolean }[] = [];
    const legPen = (sideFar: boolean): Pen => (sideFar ? { ...pen, ink: fade(pen.ink, 0.62) } : pen);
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
      swing *= 1 - sit;
      const lp = legPen(sideFar);
      const dx = sideFar ? -3 : 0;
      if (front) {
        // shoulder, elbow (behind), wrist, paw; at a lope the foreleg reaches far ahead and folds high
        const sh = P(29 + dx, -27);
        const reach = g.run * 4 * Math.sin(Math.PI * swing);
        let paw = G(31.5 + dx + fx * (1 - sit) + reach, fy * (1 - sit));
        if (sit > 0) paw = [lerp(paw[0], sh[0] + 1.5 * s, sit), lerp(paw[1], ground, sit)];
        const fold = Math.sin(Math.PI * swing) * (1.1 + 0.5 * g.run);
        const wrist: Pt = [paw[0] - Math.sin(-0.12 + fold) * 5 * s, paw[1] - Math.cos(-0.12 + fold) * 5 * s];
        const elbow = leg(sh, wrist, 12 * s, 11 * s, -1);
        limb(lp, [sh, elbow, wrist, paw], [5.2 * s, 3.6 * s, 2.5 * s, 2.3 * s], seed + id);
        foot(lp, paw, fold, seed + id + 1);
        feet.push({ x: paw[0], down: fy === 0, hind: false });
      } else {
        // hip, stifle (forward), hock (behind), paw; the thigh is the leg's mass
        const hip = P(5 + dx, -23.5);
        let paw = G(3.5 + dx + fx * (1 - sit) - g.run * 3 * Math.sin(Math.PI * swing), fy * (1 - sit));
        let hock: Pt;
        if (sit > 0) {
          const sp: Pt = [hx + (6.5 + dx) * s, ground];
          paw = [lerp(paw[0], sp[0], sit), lerp(paw[1], sp[1], sit)];
        }
        const kick = Math.sin(Math.PI * swing) * 0.6;
        hock = [paw[0] - (3 + 3 * kick) * s, paw[1] - 7 * s];
        if (sit > 0) hock = [lerp(hock[0], hx + (-1 + dx) * s, sit), lerp(hock[1], ground - 1.6 * s, sit)];
        const stifle = leg(hip, hock, 11.5 * s, 11 * s, 1);
        limb(lp, [hip, stifle, hock, paw], [9.5 * s, 4.6 * s, 2.5 * s, 2.2 * s], seed + id);
        foot(lp, paw, 0, seed + id + 1);
        feet.push({ x: paw[0], down: fy === 0, hind: true });
      }
    };
    drawLeg(false, true, legPhase[2], 21);
    drawLeg(true, true, legPhase[3], 23);
    // the tail: a brush streaming out behind at a lope, a sickle at a trot, curled over the back
    // standing (and wagging)
    const tw = o.wag * 0.45;
    const rot = (px: number, py: number): Pt => {
      const c = Math.cos(tw);
      const sn = Math.sin(tw);
      return P(0.5 + px * c - py * sn, -27.5 + px * sn + py * c);
    };
    const up = 1 - g.run;
    const tail: Pt[] = [
      P(0.8, -27.8),
      rot(lerp(-7, -4.5, up), lerp(-3, -7.5, up)),
      rot(lerp(-13.5, -5.5, up), lerp(-4, -14, up)),
      rot(lerp(-18.5, -0.5, up), lerp(-3, -17, up)),
      rot(lerp(-21, 3.5, up), lerp(-1.5, -16, up)),
    ];
    limb(pen, tail, [4.2 * s, 4.6 * s, 3.8 * s, 2.4 * s, 0.6 * s], seed + 5);
    // the body, filled with paper over the tops of the far legs
    const arch = 1.8 * f;
    const body: Pt[] = [
      P(0, -27.6),
      P(3.2, -29.8),
      P(12, -30.4 - arch),
      P(20.5, -30.2 - arch * 0.4),
      P(28, -32),
      P(33.6, -29.2),
      P(37.4, -24),
      P(36.6, -18.8),
      P(32.2, -14.2),
      P(25, -15),
      P(16, -19.6),
      P(10.6, -20.4),
      P(7, -17.4),
      P(1.4, -16.8),
      P(-1.9, -21),
      P(-1.5, -25.4),
    ];
    stroke(pen, body, seed, { fill: true, close: true, w: 1.35 });
    drawLeg(false, false, legPhase[0], 25);
    drawLeg(true, false, legPhase[1], 27);
    // harness: the X-back's breast strap over the shoulder and its line along the back to the tug
    stroke(fadePen(pen, 0.8), [P(36.4, -25.4), P(31, -23.4), P(27.6, -31.2)], seed + 11, { w: 0.9, wob: 0.2 });
    stroke(fadePen(pen, 0.8), [P(27.6, -31.2), P(14, -30.6 - arch * 0.7), P(1.6, -28.4)], seed + 12, { w: 0.85, wob: 0.2 });
    if (o.tug) stroke(pen, [P(1.6, -28.4), o.tug], seed + 13, { w: 0.9, wob: 0.3 });
    // neck and head: carried forward and low at a lope, up and alert standing; or turned back over
    // the shoulder to look at the musher
    const lift = (1 - g.run) * 3.5 + sit * 1.5;
    const fwd = g.run * 2.5;
    const dir = o.look > 0.5 ? -1 : 1;
    const nx = 31;
    const H0 = (px: number, py: number): Pt => {
      const t = clamp01((px - 30) / 10);
      return P(nx + (px - nx + fwd * t) * dir, py - lift * t + g.run * 1.8 * t);
    };
    const mouth = g.run > 0.5 ? 1.8 : 0;
    const head: Pt[] = [
      H0(26.5, -31.2),
      H0(31.5, -35.4),
      H0(36, -38.8),
      H0(40.2, -39.8),
      H0(43.6, -38.4),
      H0(49.6, -36.8),
      H0(52.6, -35.5),
      H0(52.2, -33.8),
      H0(47.4, -33.4),
      H0(46.6, -31.8 + mouth * 0.2),
      H0(42.6, -31.6 + mouth * 0.2),
      H0(39.6, -30.4),
      H0(36.6, -27.8),
      H0(34, -24.6),
    ];
    stroke(pen, head, seed + 7, { fill: true, close: true, w: 1.3 });
    if (mouth) {
      // the jaw dropped and the tongue out, at a lope
      stroke(pen, [H0(51.4, -33.6), H0(47.6, -32), H0(43.6, -31.4)], seed + 9, { w: 0.9, wob: 0.1 });
      stroke({ ...pen, ink: fade(pen.ink, 0.7) }, [H0(46.8, -32.4), H0(46.2, -29.6), H0(44.6, -29.2), H0(44.8, -31.6)], seed + 10, { w: 0.8, wob: 0.1 });
    }
    // the ears, pricked, laid back a little at speed
    const eb = g.run * 1.6;
    stroke({ ...pen, ink: fade(pen.ink, 0.6) }, [H0(36.6, -38.6), H0(37.2 - eb, -44.8 + eb * 0.4), H0(39.4, -39.2)], seed + 18, { w: 1, fill: true, close: true, wob: 0.15 });
    stroke(pen, [H0(38.8, -39.2), H0(40.1 - eb, -46 + eb * 0.4), H0(42.6, -39.6)], seed + 8, { w: 1.15, fill: true, close: true, wob: 0.15 });
    // the eye and the nose
    const e = H0(44.4, -36.6);
    pen.ctx.fillStyle = pen.ink;
    pen.ctx.beginPath();
    pen.ctx.arc(e[0], e[1], 0.85 * s, 0, TAU);
    pen.ctx.fill();
    const n = H0(52.1, -34.8);
    pen.ctx.beginPath();
    pen.ctx.arc(n[0], n[1], 1.05 * s, 0, TAU);
    pen.ctx.fill();
    return feet;
  };

  /**
   * The sled, a basket sled seen from the side, its bow at (sx, ground): long runners curling up at the
   * front, stanchions, the bed and the rail, a duffel in the basket, the handlebar rising at the back;
   * the musher on the runner tails behind it, knees bent, leaning into the bar. Now and then at a
   * trot one foot comes off the runner and pedals back (`pedal`, 0..1 through one push).
   */
  const sled = (pen: Pen, sx: number, seed: number, run: number, bob: number, pedal: number) => {
    const s = k;
    const P = (px: number, py: number): Pt => [sx + px * s, ground + py * s];
    stroke(pen, [P(-72, 0), P(-30, 0.2), P(-4, 0), P(2, -2.5), P(4, -8), P(1.5, -12), P(-2, -12.5)], seed, { w: 1.4 });
    for (const [i, xx] of [-48, -28, -8].entries()) stroke(pen, [P(xx, 0), P(xx + 0.6, -12.5)], seed + 1 + i, { w: 1.05, wob: 0.2 });
    stroke(pen, [P(-50, -12.5), P(-28, -12.8), P(-2, -12.5)], seed + 6, { w: 1.15 });
    stroke(pen, [P(-45, -12.5), P(-43, -19), P(-31, -20.5), P(-21, -17.5), P(-20, -12.5)], seed + 14, { w: 1, fill: true });
    stroke(pen, [P(-50, -12.5), P(-52.5, -28), P(-49.5, -34)], seed + 7, { w: 1.5 });
    // the musher: feet on the runner tails, hips back, knees bent forward, the back leaning in so the
    // hands meet the bar
    const lean = 1 + run * 0.6;
    const yb = -bob * 0.35;
    const hip: Pt = P(-68, -23 + yb);
    const sh: Pt = P(-68 + 10 * lean, -43.5 + yb + run * 1.5);
    const bar: Pt = P(-50.2, -33.6);
    const farPen = { ...pen, ink: fade(pen.ink, 0.62) };
    // the far leg and boot, and the far arm (lighter)
    const footF: Pt = P(-61.5, -1);
    limb(farPen, [P(-66.5, -23 + yb), leg(P(-66.5, -23 + yb), footF, 12 * s, 12.5 * s, 1), footF], [6.4 * s, 4.4 * s, 3.2 * s], seed + 9);
    stroke(farPen, [[footF[0] - 2.5 * s, footF[1] + 0.5 * s], [footF[0] + 4 * s, footF[1] + 0.5 * s]], seed + 15, { w: 2.4, wob: 0.1 });
    limb(farPen, [[sh[0] + 1 * s, sh[1] + 1 * s], leg([sh[0] + 1 * s, sh[1] + 1 * s], bar, 8.5 * s, 9 * s, -1), bar], [4.2 * s, 3.4 * s, 2.6 * s], seed + 17);
    // the near leg: on the runner, or pedalling back
    const pk = Math.sin(Math.PI * pedal);
    const footN: Pt = pedal > 0 ? [P(-67, 0)[0] - pk * 17 * s, ground - (1 + pk * 4) * s] : P(-67, -1);
    const knee = leg(hip, footN, 12 * s, 12.5 * s, 1);
    limb(pen, [hip, knee, footN], [7 * s, 4.6 * s, 3.3 * s], seed + 8);
    stroke(pen, [[footN[0] - 2.5 * s, footN[1] + 0.6 * s], [footN[0] + 4 * s, footN[1] + 0.6 * s]], seed + 16, { w: 2.6, wob: 0.1 });
    // the parka: a body leaning from the hips to the shoulders
    const mid: Pt = [(hip[0] + sh[0]) / 2 - 0.6 * s, (hip[1] + sh[1]) / 2];
    limb(pen, [[hip[0] + 0.5 * s, hip[1] + 2.5 * s], mid, sh], [9.5 * s, 10 * s, 8 * s], seed + 10);
    // the near arm: shoulder, elbow down and back, the hand on the bar
    const nsh: Pt = [sh[0] + 0.5 * s, sh[1] + 1.5 * s];
    limb(pen, [nsh, leg(nsh, bar, 8.5 * s, 9 * s, -1), bar], [5 * s, 3.8 * s, 2.8 * s], seed + 11);
    // the head, forward of the shoulders, looking down the team: a face under a hat with its bobble
    const hc: Pt = [sh[0] + 3 * s, sh[1] - 7 * s];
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
    pen.ctx.arc(bb[0], bb[1], 1.8 * s, 0, TAU);
    pen.ctx.fillStyle = pen.ink;
    pen.ctx.fill();
    return { tail: P(-64, 0), bridle: P(1, -10) };
  };

  /** A paw print: a heel pad and four toes ahead of it, pointing the way the team went. */
  const paw = (px: number, py: number, al: number, hind: boolean) => {
    const sc = (hind ? 0.88 : 1) * Math.max(1.2, k * 1.05);
    ctx.fillStyle = `rgba(104,124,152,${al.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(px, py, 1.15 * sc, 0.62 * sc, 0, 0, TAU);
    ctx.fill();
    for (const [tx, ty] of [
      [1.7, -0.95],
      [2.25, -0.32],
      [2.25, 0.32],
      [1.7, 0.95],
    ]) {
      ctx.beginPath();
      ctx.ellipse(px + tx * sc, py + ty * sc * 0.55, 0.4 * sc, 0.26 * sc, 0, 0, TAU);
      ctx.fill();
    }
  };

  // --- the frame ---------------------------------------------------------------------------------

  const PAIR_GAP = 78; // withers to withers between pairs, in units
  const SLED_GAP = 22; // the wheel dogs' rumps to the sled's bow
  const FAR = { dx: 10, dy: -8 }; // the far dog of a pair: a little ahead and up the strip, in units
  let sitK = 0;
  let pedalT = -1;
  let nextPedal = 1.5;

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
    // still: the whole team centred (it spans from 281 units behind the lead dogs to 34 ahead)
    if (still) target = W / 2 + 123 * k;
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
    const L = speed < 1 ? 0 : Math.min(32, (speed * beta) / f / k);
    if (dbg && dbg.phase !== null && Number.isFinite(dbg.phase)) gait.phase = dbg.phase;
    else gait.phase = (gait.phase + f * dt) % 1;
    const lift = (4 + 6 * run + 2 * trot) * move;
    const bobAmp = (0.5 + 1.8 * run) * move;
    const bob = run > 0.5 ? bobAmp * (0.5 + 0.5 * Math.sin(TAU * gait.phase)) : bobAmp * Math.abs(Math.sin(TAU * gait.phase));
    idle = speed < 6 ? idle + dt : 0;
    if (still || (dbg && dbg.stand)) idle = Math.max(idle, 4);
    const off = OFF.walk.map((w, i) => lerp(lerp(w, OFF.trot[i], trot), OFF.lope[i], run));
    // standing: after a moment one dog of the swing pair sits down
    const sitWant = idle > 1.8 ? 1 : 0;
    sitK = still || dbg ? sitWant : sitK + (sitWant - sitK) * Math.min(1, dt * (sitWant ? 2.2 : 6));
    // the musher pedals now and then at a trot
    const now = st.now / 1000;
    if (!still && speed > 25 && speed < 170) {
      if (pedalT < 0 && now > nextPedal) pedalT = now;
    }
    let pedal = 0;
    if (pedalT >= 0) {
      pedal = (now - pedalT) / 0.7;
      if (pedal >= 1) {
        pedal = 0;
        pedalT = -1;
        nextPedal = now + 1.8 + ((now * 7.3) % 1.6);
      }
    }
    if (dbg && dbg.v > 25 && dbg.v < 170 && dbg.phase !== null) pedal = clamp01(dbg.phase * 2) < 1 ? clamp01(dbg.phase * 2) : 0;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const paper = getComputedStyle(room).getPropertyValue('--day-ground').trim() || '#f2f5f8';
    const ink = 'rgba(28,34,44,0.92)';
    const pen: Pen = { ctx, ink, paper, w: Math.max(0.9, k * 0.8) };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // the trail first: the runners' track and the paw prints, fading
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
    for (const p of prints) paw(p.x, p.y, 0.5 * (1 - (now - p.t) / 6) * (p.far ? 0.75 : 1), p.hind);

    // the team, back to front: the sled, then the far dogs, the gangline, the near dogs
    const lead = x;
    const pairs = [2, 1, 0].map((i) => lead - i * PAIR_GAP * k);
    const sledFront = pairs[0] - (31 + SLED_GAP) * k;
    const sl = sled(pen, sledFront, 300, run, bob, pedal);
    const gy = ground - 25 * k;
    // the far dogs: solid, in a lighter line, a little ahead and up the strip
    const farPen: Pen = { ...pen, ink: 'rgba(28,34,44,0.55)' };
    const allFeet: { x: number; down: boolean; far: boolean; hind: boolean; id: number }[] = [];
    const gaitOf = (ph: number[]) => ({ lift, L, bob, run, beta, flex: run * Math.sin(TAU * (ph[0] + 0.2)) });
    pairs.forEach((hx0, pi) => {
      const hx = hx0 - 31 * k;
      ctx.save();
      ctx.translate(FAR.dx * k, FAR.dy * k);
      const ph = off.map((o) => gait.phase + o + 0.07 * (pi + 1));
      const wag = idle > 0.6 && pi === 1 ? Math.sin(now * 6 + pi) * 0.5 : 0;
      const feet = dog(farPen, hx, 100 + pi * 50, ph, gaitOf(ph), { look: 0, wag, sit: 0, tug: [hx - 9 * k, gy + 1 * k] });
      ctx.restore();
      feet.forEach((ft, li) => allFeet.push({ ...ft, x: ft.x + FAR.dx * k, far: true, id: pi * 8 + 4 + li }));
    });
    const line: Pt[] = [sl.bridle];
    pairs.forEach((hx0) => {
      line.push([hx0 - 40 * k, gy + 1.2 * k]);
      line.push([hx0 + 3 * k, gy - 1 * k]);
    });
    line.push([lead + 6 * k, gy - 2 * k]);
    stroke(pen, line, 400, { w: 1, wob: 0.4 });
    pairs.forEach((hx0, pi) => {
      const hx = hx0 - 31 * k;
      const ph = off.map((o) => gait.phase + o + 0.03 * pi);
      const leader = pi === 2;
      const wheel = pi === 0;
      const swingDog = pi === 1;
      const look = leader && idle > 1.2 ? smooth((idle - 1.2) / 0.3) * (Math.sin(now * 0.9) > -0.2 || still ? 1 : 0) : 0;
      const wag = wheel && idle > 0.5 ? Math.sin(now * 9) * (still ? 0.5 : 0.9) : Math.sin(now * 2.2 + pi) * 0.08 * move;
      const feet = dog(pen, hx, 10 + pi * 50, ph, gaitOf(ph), { look, wag, sit: swingDog ? sitK : 0, tug: swingDog && sitK > 0.5 ? null : [hx - 9 * k, gy + 1 * k] });
      feet.forEach((ft, li) => allFeet.push({ ...ft, far: false, id: pi * 8 + li }));
    });

    // prints where a foot comes down, kicked snow where one leaves the ground
    if (!still && speed > 4 && dt > 0) {
      allFeet.forEach((ft) => {
        const was = down[ft.id] ?? false;
        if (ft.down && !was) prints.push({ x: ft.x + 1.5 * k, y: ground + (ft.far ? FAR.dy + 0.4 : 0.9) * k, t: now, far: ft.far, hind: ft.hind });
        if (!ft.down && was && speed > 70) {
          const n = speed > 180 ? 3 : 1;
          for (let j = 0; j < n; j++)
            kicks.push({ x: ft.x, y: ground + (ft.far ? FAR.dy : 0) * k, vx: -Math.sign(v || 1) * (20 + Math.random() * 50) * k, vy: -(30 + Math.random() * 60) * k, t: 0, life: 0.45 + Math.random() * 0.35 });
        }
        down[ft.id] = ft.down;
      });
      const last = runner[runner.length - 1];
      if (!last || Math.abs(last.x - sl.tail[0]) > 5) runner.push({ x: sl.tail[0], t: now });
      if (speed > 110 && Math.random() < dt * 14) kicks.push({ x: sl.tail[0] + 4 * k, y: ground, vx: -(30 + Math.random() * 40) * k, vy: -(20 + Math.random() * 40) * k, t: 0, life: 0.6 });
    }
    for (let i = kicks.length - 1; i >= 0; i--) {
      const sn = kicks[i];
      sn.t += dt;
      if (sn.t > sn.life) {
        kicks.splice(i, 1);
        continue;
      }
      sn.vy += 240 * k * dt;
      sn.x += sn.vx * dt;
      sn.y = Math.min(ground + 1, sn.y + sn.vy * dt);
      const al = 0.55 * (1 - sn.t / sn.life);
      ctx.fillStyle = `rgba(118,138,164,${al.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sn.x, sn.y, (0.9 + sn.t * 1.6) * k, 0, TAU);
      ctx.fill();
    }
  };
}
