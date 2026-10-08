// Sand to sea island, the worm toy: the sequence's clock and the worm's spine, on the CPU. Everything that moves in the
// toy is a function of the sequence's seconds and of where the thumper stands, so any moment can be held and both
// backends draw the same thing.
//
// THE TRACK. The worm moves like a train on a rail it lays as it goes: one curve in the upright plane through the hole
// it comes up through (A) and the hole it dives into (B), and the body slides along it, so its bends travel up through
// the sand and over the top. Out of A the track leans forward 22 degrees, eases back past upright as it climbs (a long
// body holding its weight), then the neck bends forward over 120 degrees; at the hold the head points 30 degrees
// down, 116 m over the sand, the curve of a rearing snake (the films' worm in front of Paul). The dive goes on along
// the same rail: over, down and into the sand at B, a hundred metres on, and while the body pours forward the arch
// settles into the sand (the room's dive; its middle ends under the sand). Under the sand the track runs straight on,
// down and back the way the wormsign came at A, down and on at B.
// THE BODY on the rail: its lip at arc length uHead, every ring `s` metres behind the lip at uHead - s. Near the head
// the rail is bent out of its plane towards the sun as the head tops out (the cant), and it sways a little while it
// stands.
// The frames along the spine are carried down it without twist (a rotation-minimising frame), so the hide's plates do
// not wring as the body bends.
import { WORM } from './worm-shape';

/** The sequence, seconds from the click: when each part ends (the room's 18 s timeline: approach 2.6, sink 3.0, rise
 *  3.0, hold 2.0, dive 4.0, heal 3.4). */
export const SEQ = { approach: 2.6, sink: 5.6, breach: 8.6, hold: 10.6, dive: 14.6, heal: 18.0 } as const;
/** The maw is under the funnel's floor, open, from this moment (half way through the sink). */
export const HEAD_AT = SEQ.approach + 0.5 * (SEQ.sink - SEQ.approach);
/** The thumper: its foot goes in, its first stroke, the seconds between strokes, where in a stroke the weight lands. */
export const THUMP = { plant: 0.08, first: 0.2, period: 0.7, fall: 0.78 };
/** The wormsign: when the mound sets out and when it is under the thumper; how far up the wind it sets out at most. */
export const SIGN_RUN = { from: 0.3, to: 2.75, length: 110 };

const D = Math.PI / 180;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The rail in its plane: the angle it leaves A at, then [metres, turn in degrees] (positive turns it up and back). */
export const RAIL = { leave: 68, bends: [[30, 14], [50, 8], [90, -120], [34, -56]] as [number, number][], step: 0.5, under: 420, past: 420 };
/** Where the lip is at the hold, metres along the rail from A. */
export const HOLD_AT = 170;
/** How deep the lip waits under the untouched sand before it opens (metres), and where it opens (just under the
 *  funnel's floor). */
export const LIP = { deep: -46, wait: -14 };

interface RailPoint { u: number; h: number; y: number }
/** The rail as points every RAIL.step metres from u = -under to the end, in its plane: h along it (towards B), y up. */
const rail: RailPoint[] = (() => {
  const out: RailPoint[] = [];
  const du = RAIL.step;
  const back = Math.round(RAIL.under / du);
  const cA = Math.cos(RAIL.leave * D), sA = Math.sin(RAIL.leave * D);
  for (let k = back; k > 0; k--) out.push({ u: -k * du, h: -k * du * cA, y: -k * du * sA });
  let h = 0, y = 0, phi = RAIL.leave * D, u = 0;
  out.push({ u, h, y });
  for (const [len, turn] of RAIL.bends) {
    const n = Math.round(len / du), k = (turn * D) / len;
    for (let i = 0; i < n; i++) {
      const p0 = phi; phi += k * du; const pm = (p0 + phi) / 2;
      h += Math.cos(pm) * du; y += Math.sin(pm) * du; u += du;
      out.push({ u, h, y });
    }
  }
  for (let i = 0; i < RAIL.past / du; i++) { h += Math.cos(phi) * du; y += Math.sin(phi) * du; u += du; out.push({ u, h, y }); }
  return out;
})();
const U0 = -RAIL.under;
/** Where the rail comes back down to the untouched sand (B), metres along it and along the ground from A. */
export const RAIL_B = (() => {
  const p = rail.find((q) => q.u > 60 && q.y <= 0)!;
  return { u: p.u, h: p.h };
})();
/** The rail's highest point over the sand, metres. */
export const RAIL_TOP = rail.reduce((a, p) => Math.max(a, p.y), 0);

/** The lip's place on the rail at a moment, metres from A along it (negative: under A). */
export function headAt(tau: number): number {
  const sA = Math.sin(RAIL.leave * D);
  const deep = LIP.deep / sA, wait = LIP.wait / sA;
  if (tau < SEQ.sink) return mix(deep, wait, ss(HEAD_AT, HEAD_AT + 0.8, tau));
  if (tau < SEQ.breach) {
    // fast out of the funnel, slowing as it tops out
    const x = (tau - SEQ.sink) / (SEQ.breach - SEQ.sink);
    const e = 1 - Math.pow(1 - x, 2.4);
    return mix(wait, HOLD_AT, e);
  }
  if (tau < SEQ.hold) {
    const x = tau - SEQ.breach;
    return HOLD_AT + 1.6 * Math.sin(x * 1.9) * ss(0, 0.6, x);
  }
  // the dive: slow over the top, then pouring forward into B and on
  const x = Math.min(1, (tau - SEQ.hold) / (SEQ.dive - SEQ.hold));
  const end = RAIL_B.u + 120;
  const base = HOLD_AT + 1.6 * Math.sin((SEQ.hold - SEQ.breach) * 1.9);
  const e = x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  return mix(base, end, 0.15 * x + 0.85 * e);
}
/** The arch's height as a share of the rail's (it settles into the sand through the second half of the dive). */
export function archAt(tau: number): number {
  return 1 - 1.28 * ss(SEQ.hold + 0.4 * (SEQ.dive - SEQ.hold), SEQ.dive - 0.15, tau);
}
/** The head's cant towards the sun as it tops out (metres the lip stands out of the rail's plane) and back before the dive. */
export function cantAt(tau: number): number {
  return 9 * ss(SEQ.sink + 1.6, SEQ.breach + 0.2, tau) * (1 - ss(SEQ.hold - 0.9, SEQ.hold + 0.4, tau)) + 1.4 * Math.sin((tau - SEQ.breach) * 1.3) * ss(SEQ.breach - 0.3, SEQ.breach + 0.5, tau) * (1 - ss(SEQ.hold - 0.5, SEQ.hold, tau));
}
/** How far the cant reaches back from the lip, metres. */
const CANT_OVER = 60;

/** The thumper's place and the plane of the worm, set at the click. */
export interface WormPlace {
  /** A: the thumper (world x, z) and the untouched sand there (world y) */
  ax: number; az: number; ay: number;
  /** H: the unit direction on the ground from A to B */
  hx: number; hz: number;
  /** the unit direction on the ground the head cants towards (out of the plane, towards the sun) */
  cx: number; cz: number;
}

/** A point of the rail at arc length u, with the arch settled by `arch` and the head's cant; world. */
function railPoint(pl: WormPlace, u: number, arch: number, cant: number, uHead: number, out: { [i: number]: number }, o: number) {
  const f = (u - U0) / RAIL.step;
  const i = Math.max(0, Math.min(rail.length - 2, Math.floor(f))), k = Math.min(1, Math.max(0, f - i));
  const a = rail[i], b = rail[i + 1];
  const h = a.h + (b.h - a.h) * k;
  let y = a.y + (b.y - a.y) * k;
  if (y > 0) y *= arch; // (only what stands over the sand settles: under it the rail stays where it runs)
  const back = uHead - u, m = Math.max(0, CANT_OVER - back), c = (cant * m * m) / (CANT_OVER * CANT_OVER);
  out[o] = pl.ax + pl.hx * h + pl.cx * c;
  out[o + 1] = pl.ay + y;
  out[o + 2] = pl.az + pl.hz * h + pl.cz * c;
}

/** The body's radius `s` metres behind the lip, as a share of its own (1 down most of it, thinning to the tail). */
export function taperAt(s: number): number {
  const t = Math.min(1, Math.max(0, (WORM.length - s) / WORM.taper));
  return Math.pow(t, 0.55);
}

/** Samples of the spine: SPINE.count points from SPINE.from metres behind the lip (negative: ahead of it) every
 *  SPINE.step metres. */
export const SPINE = { count: 160, from: -6, step: 2.25 };

export interface Spine {
  /** xyz, then the share of the radius (taper), per sample */
  pos: Float32Array;
  /** the tangent (towards the head) and the two axes across it, per sample */
  tan: Float32Array;
  nrm: Float32Array;
  bin: Float32Array;
  /** where the lip is, metres along the rail */
  uHead: number;
}

/** The spine at a moment: samples from the lip back along the body, with frames carried down it without twist. */
export function spineAt(pl: WormPlace, tau: number, out?: Spine): Spine {
  const n = SPINE.count;
  const sp = out ?? { pos: new Float32Array(n * 4), tan: new Float32Array(n * 4), nrm: new Float32Array(n * 4), bin: new Float32Array(n * 4), uHead: 0 };
  const uHead = headAt(tau), arch = archAt(tau), cant = cantAt(tau);
  sp.uHead = uHead;
  const p = [0, 0, 0], q = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    const s = SPINE.from + k * SPINE.step;
    railPoint(pl, uHead - s, arch, cant, uHead, sp.pos, k * 4);
    sp.pos[k * 4 + 3] = taperAt(s);
    // the tangent, towards the head
    railPoint(pl, uHead - s + 0.6, arch, cant, uHead, p, 0);
    railPoint(pl, uHead - s - 0.6, arch, cant, uHead, q, 0);
    let tx = p[0] - q[0], ty = p[1] - q[1], tz = p[2] - q[2];
    const l = Math.hypot(tx, ty, tz) || 1;
    tx /= l; ty /= l; tz /= l;
    sp.tan.set([tx, ty, tz, 0], k * 4);
  }
  // the frame at the lip: one axis across the plane (towards the cant side), carried down by the double reflection
  // (Wang, Juttler, Zheng and Liu 2008)
  let rx = -pl.hz, ry = 0, rz = pl.hx; // across the plane
  {
    const t0 = [sp.tan[0], sp.tan[1], sp.tan[2]];
    const d = rx * t0[0] + ry * t0[1] + rz * t0[2];
    rx -= d * t0[0]; ry -= d * t0[1]; rz -= d * t0[2];
    const l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
  }
  for (let k = 0; k < n; k++) {
    if (k > 0) {
      const o = k * 4, o0 = (k - 1) * 4;
      const v1 = [sp.pos[o] - sp.pos[o0], sp.pos[o + 1] - sp.pos[o0 + 1], sp.pos[o + 2] - sp.pos[o0 + 2]];
      const c1 = v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2] || 1e-9;
      const rL = [rx - (2 / c1) * (v1[0] * rx + v1[1] * ry + v1[2] * rz) * v1[0], ry - (2 / c1) * (v1[0] * rx + v1[1] * ry + v1[2] * rz) * v1[1], rz - (2 / c1) * (v1[0] * rx + v1[1] * ry + v1[2] * rz) * v1[2]];
      const t0 = [sp.tan[o0], sp.tan[o0 + 1], sp.tan[o0 + 2]];
      const tL = [t0[0] - (2 / c1) * (v1[0] * t0[0] + v1[1] * t0[1] + v1[2] * t0[2]) * v1[0], t0[1] - (2 / c1) * (v1[0] * t0[0] + v1[1] * t0[1] + v1[2] * t0[2]) * v1[1], t0[2] - (2 / c1) * (v1[0] * t0[0] + v1[1] * t0[1] + v1[2] * t0[2]) * v1[2]];
      const t1 = [sp.tan[o], sp.tan[o + 1], sp.tan[o + 2]];
      const v2 = [t1[0] - tL[0], t1[1] - tL[1], t1[2] - tL[2]];
      const c2 = v2[0] * v2[0] + v2[1] * v2[1] + v2[2] * v2[2];
      if (c2 > 1e-12) {
        const dd = (2 / c2) * (v2[0] * rL[0] + v2[1] * rL[1] + v2[2] * rL[2]);
        rx = rL[0] - dd * v2[0]; ry = rL[1] - dd * v2[1]; rz = rL[2] - dd * v2[2];
      } else { rx = rL[0]; ry = rL[1]; rz = rL[2]; }
      const l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
    }
    const o = k * 4;
    const tx = sp.tan[o], ty = sp.tan[o + 1], tz = sp.tan[o + 2];
    // nrm = r, bin = r x t (so that the body's own x, y, z map onto r, t, bin with no mirror)
    sp.nrm.set([rx, ry, rz, 0], o);
    sp.bin.set([ry * tz - rz * ty, rz * tx - rx * tz, rx * ty - ry * tx, 0], o);
  }
  return sp;
}

/** The spine's point `s` metres behind the lip (between samples), for the CPU (dust, the sand's footprint). */
export function spinePoint(sp: Spine, s: number, out: number[]) {
  const f = (s - SPINE.from) / SPINE.step;
  const i = Math.max(0, Math.min(SPINE.count - 2, Math.floor(f))), k = Math.min(1, Math.max(0, f - i));
  for (let c = 0; c < 4; c++) out[c] = sp.pos[i * 4 + c] + (sp.pos[(i + 1) * 4 + c] - sp.pos[i * 4 + c]) * k;
  return out;
}

/** The plane of the worm for a thumper at A: B a rail's span on along `h` (a unit direction on the ground), the cant
 *  towards the sun's side of the plane. */
export function placeWorm(ax: number, az: number, ay: number, h: [number, number], sunDir: [number, number, number]): WormPlace {
  const side: [number, number] = [-h[1], h[0]];
  const toSun = side[0] * sunDir[0] + side[1] * sunDir[2] >= 0 ? 1 : -1;
  return { ax, az, ay, hx: h[0], hz: h[1], cx: side[0] * toSun, cz: side[1] * toSun };
}
