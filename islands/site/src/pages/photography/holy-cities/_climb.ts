// Holy Cities: "Between the two shells". St Peter's dome cut in section, filling the window, and Jack with his
// camera climbing it on his own clock: across the roof, up through the drum's footing to the gallery inside the drum,
// up the drum, up the steps between the dome's two shells where the space leans in with the curve, and out onto the
// walkway round the lantern; then down again, facing the way he walks.
//
//   import { mountClimb } from './_climb';
//   const climb = mountClimb(stageEl, {});
//
// The host is a stage the size of the window (the page pins it). The view is a camera's and follows him on his own
// clock: slowly, eased, never from the scroll. His hips stay in the middle third of the window's height and right of
// the title's column, the building round him in view (the shells, the stair ahead, the windows); the view goes up
// the section as he climbs and down as he comes down, and at the top it draws back until the lantern, the ball and
// the cross stand whole over him. Scroll only decides whether the stage is on screen (and, in the room, brings the
// title through). His clock runs while the stage is on screen and stops when it is not; when the stage comes on from
// off screen he is put four seconds before the next place he photographs from, the camera already on him.
//
// What the host may hold (the page's words and photographs; this module only places them):
//   [data-climb-title]                       the title; fixed in the stage, shown as the page says (titleShow)
//   img[data-climb-photo="gallery|rome|square"]   the photograph taken at each stop; shown small beside him from the
//                                            shutter for a few seconds, one at a time, tied to him by a hairline
//
// The drawing: _climb-paint.ts (tone and line), _climb-section.ts and _climb-data.ts (Letarouilly's plates, 1882),
// _climb-route.ts (the way up, the stops, the count of steps, and what is from the plates and what is placed by me).
// The figure: _climb-figure.ts. The sun: _sun.ts for the dome (41.9022° N 12.4542° E, the phone's own fix under the
// dome) at the minute Jack's clock has reached: 11:40 on the roof, 11:47:50 at the gallery and 12:08:44 to 12:12:08 at
// the top are his photographs' corrected times; between them the minute is interpolated along the climb. Its shafts
// come through the drum's windows that face it and are followed to the first surface they meet (the first thread's
// model of the inside). His frames from that noon show a full overcast, so the shafts are the sun's computed place,
// modelled, not a record of sun on the floor.
//
// Layers, bottom to top: the drawing's tone in pieces at 1 px per CSS px, and over it the sun's shafts on one soft
// canvas the size of the whole drawing (redrawn only when the minute changes); its lines and the far windows'
// daylight in the same pieces at 2 px per CSS px, under a mask that thins them out toward the page's words (the
// title's box and the rail's, clear for 18 px round each and eased back over 170 px with no straight part, so no
// edge of a box shows; the tone and the shafts go on unbroken under the words, and nothing is put behind them); dust and the hairline on one canvas the size of the window at 1 px per CSS px;
// Jack on his own small canvas at 2 px per CSS px, redrawn only when his pose changes. Only the pieces near the view
// are kept, and they are kept at two scales: his own, and the drawn-back one for the lantern.
//
// The mount (October 4): the loop is about 2 min 15 s; he takes the stairs two treads at a stride; he is about
// 105 px tall at 2000 by 1200 (about 57 with the camera drawn back at the top).
//
// Debug: ?t=<s> pins his clock; ?stop=1|2|3 pins him at a shutter (the gallery, Rome from the top, the square);
// ?act=wave|photo|hurry starts an act at load (&at=<s> pins it at that moment of the act); ?tier=0..4 (governor).
// Reduced motion and the governor's last tier: a still, Jack at the lantern's parapet with the camera raised.
import { governor } from '../../../components/room/governor';
import { sunPosition } from './_sun';
import { sunWindows, type SunWindow } from './_climb-section';
import { buildPainted, paintLines, paintNewel, paintTone, GROUND } from './_climb-paint';
import { PARAPET, ROOF, WALK, buildRoute, type Hold } from './_climb-route';
import { LANTERN } from './_climb-data';
import { blendBase, drawJack, ease, solve, stand, turn, walk, type Base, type Ctl, type Pose, type V } from './_climb-figure';
import type { LightContext, LightHandle } from './_light';
import { announce } from './_titles';

export { GROUND as CLIMB_GROUND };
export interface ClimbRect { left: number; top: number; right: number; bottom: number }
export interface ClimbOptions {
  /** false while the stage is off screen (the default asks an IntersectionObserver) */
  active?: () => boolean;
  /** report frame times to the room's governor (a lab page; the room's own loop does it there) */
  reportFrames?: boolean;
  /** false while his clock should wait and no loop should run though the stage is on screen (the room: another scene
   *  is still the one moving). Default: it runs whenever the stage is active. */
  run?: () => boolean;
  /** the title, where it is not inside the host (the room keeps it in the page's flow, fixed to the window) */
  title?: HTMLElement | null;
  /** 0..1, the title's opacity (the room brings it in once the photographs have left the window) */
  titleShow?: () => number;
  /** the boxes of the page's other words over the stage, window px (the room: the rail's): the drawing's lines break
   *  round each, with 24 px to spare */
  words?: () => ClimbRect[];
  /** true while the stage is off screen but about to come on: he is put where he will be met and the pieces of the
   *  drawing round him are painted, one a frame */
  near?: () => boolean;
  /** the rail's width, CSS px (default: 15% of the window, 240 to 300 px; none under 900 px) */
  rail?: () => number;
  /** where the pointer is listened for (the room: the window, since the host is behind the page). Default: the host. */
  pointerOn?: Window | HTMLElement;
  /** true for a pointer event that is not the scene's (over a photograph, the rail's links) */
  notMine?: (e: Event) => boolean;
}
export interface ClimbHandle {
  relayout(): void;
  destroy(): void;
  /** for checks: his clock, where he is on the window, what he is doing, the camera */
  state(): Record<string, unknown> & { t: number; loop: number; clip: string; x: number; y: number; visible: boolean; act: string | null; hurry: boolean; looping: boolean; z: number; tall: number };
  /** draw one frame now */
  frame(): void;
  /** whether its animation loop is running */
  looping(): boolean;
  /** for checks: pin his clock at t (and an act at a moment of it, or hurry) and draw */
  seek(t: number, act?: 'wave' | 'photo' | 'puff' | 'hurry' | null, at?: number): void;
  /** for checks: let his clock run on from where a seek put it */
  release(): void;
  /** for checks: the figure as he is now, drawn large on a canvas of the caller's (px per metre) */
  portrait(cv: HTMLCanvasElement, scale: number): void;
  pose(): Pose;
}

const PLACE = { lat: 41.9022, lon: 12.4542 };
/** the top of the cross, metres: the sky's tone is set out from it */
const SKY_TOP = 133.7;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const wrapPi = (a: number) => {
  let x = a;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x < -Math.PI) x += 2 * Math.PI;
  return x;
};
const pulse = (t: number, a: number, da: number, b: number, db: number) => ease((t - a) / da) - ease((t - b) / db);
const flashAt = (t: number, at: number, d = 0.38) => (t >= at && t < at + d ? 1 - (t - at) / d : 0);

// ---- the timeline: a pure function of his clock ---------------------------------------------------------------------
interface WalkClip {
  kind: 'walk';
  name: string;
  H: Hold[];
  /** his clock at each hold, from the clip's start */
  T: number[];
  dur: number;
  start: number;
  /** the minute of the day (UTC ms) at the clip's start and end */
  sun: [number, number];
}
interface ActClip {
  kind: 'act';
  name: 'gallery' | 'top' | 'away';
  dur: number;
  start: number;
  sun: [number, number];
}
type Clip = WalkClip | ActClip;

const steepOf = (slope: number) => ease((Math.abs(slope) - 0.82) / 0.26);
/**
 * The pace (the mount, October 4): the whole loop was five minutes and a visitor passing saw him barely move. Now he
 * takes the stairs two treads at a stride, up and down (each foot still lands on a real tread and stays there), at
 * a cadence a little quicker than before, and walks the floors briskly. The acts are as they were.
 */
const STAIR_CADENCE = 1.36;
const FLAT_CADENCE = 1.5;
function stepTime(H: Hold[], i: number): number {
  const to = H[i + 1];
  let d = to.kind === 'up' ? lerp(1 / 2.6, 1 / 1.75, steepOf(to.slope)) / STAIR_CADENCE : to.kind === 'down' ? lerp(1 / 3.0, 1 / 2.0, steepOf(to.slope)) / STAIR_CADENCE : 0.5 / FLAT_CADENCE;
  if (i === 0 || i === H.length - 2) d *= 1.3;
  return d;
}
/** The holds he uses: on a stair every second tread (and always a stair's last tread, and a place a hurry runs to). */
function strides(H: Hold[]): Hold[] {
  const out: Hold[] = [];
  let since = 0;
  for (let i = 0; i < H.length; i++) {
    const p = H[i];
    const next = H[i + 1];
    since++;
    if (i === 0 || !next || p.kind === 'flat' || next.kind !== p.kind || p.mark || since >= 2) {
      out.push(p);
      since = 0;
    }
  }
  return out;
}
const utc = (hms: string) => Date.parse(`2025-04-14T${hms}+02:00`);
/** his photographs' corrected times (content.json), and the minutes either side that the climb is spread over */
const TIMES = { roof: utc('11:40:00'), gallery: utc('11:47:50'), rome: utc('12:08:44'), square: utc('12:12:08'), down: utc('12:30:00') };
const GALLERY_ACT = 7.4;
const TOP_ACT = 18.2;
const AWAY = 2;
/** the shutters, seconds into each act */
const SHUTTER = { gallery: 2.3, rome: 2.6, square: 7.8 };

function buildTimeline() {
  const route = buildRoute();
  const walkClip = (name: string, all: Hold[], sun: [number, number]): WalkClip => {
    const H = strides(all);
    const T = [0];
    for (let i = 0; i < H.length - 1; i++) T.push(T[i] + stepTime(H, i));
    return { kind: 'walk', name, H, T, dur: T[T.length - 1], start: 0, sun };
  };
  const clips: Clip[] = [
    walkClip('to the gallery', route.up1, [TIMES.roof, TIMES.gallery]),
    { kind: 'act', name: 'gallery', dur: GALLERY_ACT, start: 0, sun: [TIMES.gallery, TIMES.gallery + 60000] },
    walkClip('to the top', route.up2, [TIMES.gallery + 60000, TIMES.rome - 30000]),
    { kind: 'act', name: 'top', dur: TOP_ACT, start: 0, sun: [TIMES.rome - 30000, TIMES.square + 120000] },
    walkClip('down', route.down, [TIMES.square + 120000, TIMES.down]),
    { kind: 'act', name: 'away', dur: AWAY, start: 0, sun: [TIMES.down, TIMES.down] },
  ];
  let t = 0;
  for (const c of clips) {
    c.start = t;
    t += c.dur;
  }
  return { clips, loop: t, route };
}

function uOf(c: WalkClip, tau: number): number {
  const T = c.T;
  if (tau <= 0) return 0;
  if (tau >= c.dur) return T.length - 1;
  let lo = 0;
  let hi = T.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T[m] <= tau) lo = m;
    else hi = m;
  }
  return lo + (tau - T[lo]) / (T[hi] - T[lo]);
}

interface Moment {
  base: Base;
  ctl: Ctl;
  hold: Hold;
  shown: boolean;
  /** the photograph showing, and how strongly */
  photo: { name: 'gallery' | 'rome' | 'square'; k: number } | null;
  walking: boolean;
  u: number;
}
const showFor = (tau: number, at: number, hold: number) => ease((tau - at) / 0.22) * (1 - ease((tau - (at + hold)) / 0.5));

function galleryAct(tau: number, at: Hold): Moment {
  const p: V = [at.x, at.y, at.z];
  const W = Math.PI;
  const base = tau < 5.9 ? stand(p, W) : tau < 7.2 ? turn(p, W, 2 * W, (tau - 5.9) / 1.3) : stand(p, 2 * W);
  const down = pulse(tau, 0.3, 0.7, 3.3, 0.7);
  const upLook = pulse(tau, 4.1, 0.6, 5.2, 0.6);
  const ctl: Ctl = {
    camUp: pulse(tau, 0.5, 0.9, 3.2, 0.8),
    headPitch: -0.5 * down + 0.55 * upLook,
    bend: 0.16 * down - 0.05 * upLook,
    flash: flashAt(tau, SHUTTER.gallery),
  };
  const k = showFor(tau, SHUTTER.gallery, 3.8);
  return { base, ctl, hold: at, shown: true, photo: k > 0.004 ? { name: 'gallery', k } : null, walking: false, u: 0 };
}
function topAct(tau: number, at: Hold): Moment {
  const p: V = [at.x, at.y, at.z];
  const N = Math.PI / 2;
  let base: Base;
  if (tau < 1.1) base = turn(p, 0, N, tau / 1.1);
  else if (tau < 4.6) base = stand(p, N);
  else if (tau < 5.7) base = turn(p, N, 0, (tau - 4.6) / 1.1);
  else if (tau < 16.7) base = stand(p, 0);
  else if (tau < 18.0) base = turn(p, 0, -Math.PI, (tau - 16.7) / 1.3);
  else base = stand(p, -Math.PI);
  const a = pulse(tau, 1.3, 0.8, 3.5, 0.8);
  const b = pulse(tau, 6.3, 0.8, 8.9, 0.8);
  const rail = pulse(tau, 10.0, 1.0, 15.4, 1.0);
  const out = pulse(tau, 12.0, 0.9, 13.8, 0.9);
  base.pelvis[0] += 0.02 * rail;
  const ctl: Ctl = {
    camUp: Math.max(a, b),
    headPitch: -0.06 * a - 0.34 * b + 0.06 * rail,
    headYaw: -0.7 * out,
    bend: 0.1 * b + 0.3 * rail,
    crouch: 0.03 * rail,
    rail: rail > 0 ? { x: PARAPET.x0, y: PARAPET.top, w: rail } : undefined,
    flash: Math.max(flashAt(tau, SHUTTER.rome), flashAt(tau, SHUTTER.square)),
  };
  const k1 = showFor(tau, SHUTTER.rome, 2.6);
  const k2 = showFor(tau, SHUTTER.square, 4.2);
  return { base, ctl, hold: at, shown: true, photo: k1 > 0.004 ? { name: 'rome', k: k1 } : k2 > 0.004 ? { name: 'square', k: k2 } : null, walking: false, u: 0 };
}

// ---- the mount ---------------------------------------------------------------------------------------------------------
export function mountClimb(host: HTMLElement, o: ClimbOptions): ClimbHandle {
  const q = new URLSearchParams(location.search);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gov = governor();
  const { clips, loop } = buildTimeline();
  const P = buildPainted();
  const gal = clips[0] as WalkClip;
  const top = clips[2] as WalkClip;
  const galleryHold = gal.H[gal.H.length - 1];
  const topHold = top.H[top.H.length - 1];
  const STILL_T = clips[3].start + SHUTTER.square - 0.25;
  const ARRIVE_S = 0.36;

  // elements: the tone and the sun's light on it, then the lines under a mask that breaks them round the page's
  // words, then the dust and the hairline, then him
  host.style.overflow = 'hidden';
  host.style.background = GROUND;
  host.style.cursor = 'pointer';
  const mk = (z: number, extra = '') => {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:${z};${extra}`;
    d.setAttribute('aria-hidden', 'true');
    return d;
  };
  const toneWrap = mk(1);
  const lineWrap = mk(2, 'mask-repeat:no-repeat;mask-size:100% 100%;mask-composite:add;');
  const sheetOf = (wrap: HTMLElement) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;transform-origin:0 0;will-change:transform,opacity;';
    wrap.appendChild(d);
    return d;
  };
  /** the two scales the drawing is kept at: 0 his own (he is about 105 px tall), 1 the whole lantern with him on it */
  const levels = [1, 0].map((n) => ({ n, s: 1, tone: sheetOf(toneWrap), line: sheetOf(lineWrap), cells: new Map<string, { tone: HTMLCanvasElement; line: HTMLCanvasElement }>() })).reverse();
  const glow = document.createElement('canvas');
  glow.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;pointer-events:none;';
  toneWrap.appendChild(glow);
  const live = document.createElement('canvas');
  live.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:3;pointer-events:none;';
  const fig = document.createElement('canvas');
  fig.style.cssText = 'position:absolute;left:0;top:0;z-index:4;pointer-events:none;will-change:transform;';
  for (const c of [glow, live, fig]) c.setAttribute('aria-hidden', 'true');
  host.prepend(toneWrap, lineWrap, live, fig);
  const title = o.title ?? host.querySelector<HTMLElement>('[data-climb-title]');
  const photos = new Map<string, HTMLElement>();
  for (const el of host.querySelectorAll<HTMLElement>('[data-climb-photo]')) {
    photos.set(el.dataset.climbPhoto!, el);
    el.style.position = 'absolute';
    el.style.left = '0';
    el.style.top = '0';
    el.style.zIndex = '5';
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
    el.style.pointerEvents = 'none';
  }
  if (title && !o.title) {
    title.style.zIndex = '6';
    title.style.willChange = 'opacity';
  }

  // ---- layout: the drawing in metres, and the pieces it is painted in ----
  // The drawing's scale is set by him: he is 1.83 m, about 105 px tall in a window of 2000 by 1200 (79 at 1440 by
  // 900), on treads of the same scale. The view is a camera's: it keeps him in the window (the camera, below) and
  // draws back at the top until the whole lantern, the ball and the cross stand over him.
  let W = 0;
  let H = 0;
  let k = 40;
  let dpr = 2;
  let railW = 0;
  /** the camera's scale with the whole lantern in view */
  let ZTOP = 0.55;
  let CW = 1000;
  let CH = 240;
  let glowK = 0.3;
  const X0 = -40;
  const X1 = 50;
  const Y0 = ROOF - 13;
  const Y1 = SKY_TOP + 1.6;
  /** the dark of the church's air is graded from here up (as the drawing's first sheet had it) */
  const AIR_FOOT = ROOF - 4.6;

  function layout() {
    W = host.clientWidth;
    H = host.clientHeight;
    if (!W || !H) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    railW = o.rail ? o.rail() : W < 900 ? 0 : clamp(0.15 * W, 240, 300);
    // (a phone's window is too narrow for the building round him at that scale and him still a person: there the
    // window shows about 11.5 m across, and he is about 62 px tall at 390 by 844)
    k = W < 700 ? clamp(0.0477 * H, W / 40, W / 11.5) : clamp(0.0477 * H, W / 40, W / 31);
    // at the top: his hips two thirds of the way down the window, the top of the cross just inside it
    ZTOP = clamp((0.66 * H) / ((LANTERN.cross.top + 0.55 - (WALK + 0.925)) * k), 0.4, 1);
    levels[0].s = 1;
    levels[1].s = ZTOP;
    CW = Math.max(400, Math.ceil(W / 2));
    CH = clamp(Math.round(1.0e6 / (CW * dpr * dpr) / 10) * 10, 120, 320);
    for (const L of levels) {
      for (const c of L.cells.values()) {
        c.tone.remove();
        c.line.remove();
      }
      L.cells.clear();
    }
    const gw = (X1 - X0) * k;
    const gh = (Y1 - Y0) * k;
    glowK = Math.min(0.5, Math.sqrt(2.3e6 / (gw * gh)));
    glow.width = Math.ceil(gw * glowK);
    glow.height = Math.ceil(gh * glowK);
    glow.style.width = `${gw}px`;
    glow.style.height = `${gh}px`;
    live.width = W;
    live.height = H;
    const S = Math.max(170, Math.round(5.6 * k));
    fig.width = Math.round(S * dpr);
    fig.height = Math.round(S * dpr);
    fig.style.width = `${fig.width / dpr}px`;
    fig.style.height = `${fig.height / dpr}px`;
    sunKey = '';
    lastPoseKey = '';
    maskKey = '';
    wordsAt = -1;
    snap();
  }

  let paintMs = 0;
  let painted = 0;
  function paintCell(L: (typeof levels)[number], i: number, j: number) {
    const key = `${i},${j}`;
    if (L.cells.has(key)) return;
    const t0 = performance.now();
    const ks = k * L.s;
    const make = (d: number, alpha: boolean, into: HTMLElement) => {
      const cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      cv.width = Math.round(CW * d);
      cv.height = Math.round(CH * d);
      cv.style.cssText = `position:absolute;left:${i * CW}px;top:${j * CH}px;width:${CW}px;height:${CH}px;`;
      const ctx = cv.getContext('2d', { alpha })!;
      ctx.setTransform(ks * d, 0, 0, -ks * d, (-X0 * ks - i * CW) * d, (Y1 * ks - j * CH) * d);
      into.appendChild(cv);
      return { cv, ctx };
    };
    const xLo = X0 + (i * CW) / ks - 0.1;
    const xHi = X0 + ((i + 1) * CW) / ks + 0.1;
    const yHi = Y1 - (j * CH) / ks + 0.1;
    const yLo = Y1 - ((j + 1) * CH) / ks - 0.1;
    // the tone is soft or flat: half the lines' pixels each way
    const a = make(Math.max(1, dpr / 2), false, L.tone);
    paintTone(a.ctx, P, 1 / ks, xLo, xHi, yLo, yHi, AIR_FOOT, SKY_TOP);
    const b = make(dpr, true, L.line);
    paintLines(b.ctx, P, 1 / ks);
    L.cells.set(key, { tone: a.cv, line: b.cv });
    painted++;
    paintMs = performance.now() - t0;
  }
  /** The cells of a level that a view shows: the view by its focus (metres), where that stands in the window, its scale. */
  function cellsOf(L: (typeof levels)[number], v: View, pad = 0): [number, number, number, number] {
    const ks = k * L.s;
    const kz = k * v.z;
    const xa = v.fx - v.ax / kz;
    const xb = v.fx + (W - v.ax) / kz;
    const yt = v.fy + v.ay / kz;
    const yb = v.fy - (H - v.ay) / kz;
    const iMax = Math.ceil(((X1 - X0) * ks) / CW) - 1;
    const jMax = Math.ceil(((Y1 - Y0) * ks) / CH) - 1;
    return [
      clamp(Math.floor(((xa - X0) * ks) / CW) - pad, 0, iMax),
      clamp(Math.floor(((xb - X0) * ks - 1) / CW) + pad, 0, iMax),
      clamp(Math.floor(((Y1 - yt) * ks) / CH) - pad, 0, jMax),
      clamp(Math.floor(((Y1 - yb) * ks - 1) / CH) + pad, 0, jMax),
    ];
  }
  /** How much of the near scale shows (1) against the far one (0), by the camera's scale. */
  const nearShare = (z: number) => (ZTOP >= 0.999 ? 1 : ease(((z - ZTOP) / (1 - ZTOP) - 0.4) / 0.35));
  /**
   * Paints every piece the window shows that is not there yet, then at most one more: round the view, or where the
   * camera is about to draw back to. Lets go of the far ones.
   */
  function upkeep(budget = 1) {
    const share = nearShare(cam.z);
    const want: [(typeof levels)[number], number, number, number, number][] = [];
    if (share > 0) want.push([levels[0], ...cellsOf(levels[0], cam)]);
    if (share < 1) want.push([levels[1], ...cellsOf(levels[1], cam)]);
    for (const [L, i0, i1, j0, j1] of want) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) paintCell(L, i, j);
    // ahead: where he will be in a few seconds at each scale
    const ahead = aheadViews();
    const keep = new Map<(typeof levels)[number], [number, number, number, number][]>([[levels[0], []], [levels[1], []]]);
    for (const [L, i0, i1, j0, j1] of want) keep.get(L)!.push([i0 - 1, i1 + 1, j0 - 1, j1 + 1]);
    for (const [L, v] of ahead) {
      const [i0, i1, j0, j1] = cellsOf(L, v);
      keep.get(L)!.push([i0, i1, j0, j1]);
      if (budget > 0) {
        scan: for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          if (!L.cells.has(`${i},${j}`)) {
            paintCell(L, i, j);
            budget--;
            break scan;
          }
        }
      }
    }
    for (const L of levels) {
      const boxes = keep.get(L)!;
      for (const [key, c] of L.cells) {
        const [i, j] = key.split(',').map(Number);
        if (boxes.some(([i0, i1, j0, j1]) => i >= i0 - 1 && i <= i1 + 1 && j >= j0 - 1 && j <= j1 + 1)) continue;
        c.tone.width = 0;
        c.line.width = 0;
        c.tone.remove();
        c.line.remove();
        L.cells.delete(key);
      }
    }
  }

  // ---- the sun ----
  let sunKey = '';
  let wins: SunWindow[] = [];
  let sunWords = '';
  function sunFor(clock: number) {
    const c = clipAt(clock);
    const f = clamp((clock - c.start) / c.dur);
    const ms = lerp(c.sun[0], c.sun[1], f);
    const minute = Math.round(ms / 60000);
    const key = `${minute}|${W}|${H}`;
    if (key === sunKey) return;
    sunKey = key;
    const s = sunPosition(PLACE.lat, PLACE.lon, minute * 60000);
    wins = sunWindows(s.azimuth, s.apparent);
    const d = new Date(minute * 60000 + 2 * 3600000);
    sunWords = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} az ${s.azimuth.toFixed(1)} alt ${s.apparent.toFixed(1)} windows ${wins.map((w) => Math.round(w.faces)).join(',')}`;
    paintGlow();
    seedMotes();
  }
  /**
   * The sun's shafts, their landings and the gold that catches them, soft. They are laid sharp on a sheet of their
   * own and that sheet is softened once on the way to the page. (Softening each ray and each landing as it was laid,
   * as this did, is the same picture but for rounding (a blur being a sum; see ROUND below), and was some hundreds of blurs of a 2.3-megapixel canvas
   * on the graphics card in one frame: the 63 to 242 ms the card took to present the frame this was painted in,
   * which was the frame the scene came on screen in, his clock having been put on to a new minute. trace.mjs, y
   * 34400 to 37800: GPU main busy 490 to 911 ms with it, 254 to 289 without.)
   */
  function paintGlow() {
    const raw = document.createElement('canvas');
    raw.width = glow.width;
    raw.height = glow.height;
    const ctx = raw.getContext('2d')!;
    ctx.setTransform(glowK, 0, 0, glowK, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'butt';
    const X = (x: number) => (x - X0) * k;
    const Y = (y: number) => (Y1 - y) * k;
    // A ray is a few parts in 255 of light. Softened one at a time, each ray's colour was rounded to whole parts
    // before the rays were added, and the shafts' colour as it has always been seen is the sum of those (a ray of
    // 3.06, 2.47, 1.68 parts is laid as 3, 2, 2). So each gradient is given here in the whole parts it comes to,
    // with a step where a channel passes the next. ROUND: where each channel steps, set by matching frames of the
    // scene as it was (his clock pinned at 4 s and 27 s, 2000×1200 at 2x: the shafts within 1.4 parts in 255 on
    // the mean and 11 at most; the old sum's own woven rounding pattern is not in the new one).
    const ROUND = [0.3, 0.28, 0.35];
    const stops = (g: CanvasGradient, c0: number[], a0: number, c1: number[], a1: number) => {
      let was = '';
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const al = a0 + (a1 - a0) * t;
        const A = Math.round(255 * al);
        const pm = [0, 1, 2].map((j) => Math.min(A, Math.floor((c0[j] + (c1[j] - c0[j]) * t) * al + ROUND[j])));
        const css = A > 0 ? `rgba(${pm.map((v) => ((v * 255) / A).toFixed(3)).join(',')},${(A / 255).toFixed(5)})` : 'rgba(0,0,0,0)';
        if (css === was && i < N) continue;
        if (was && i > 0) g.addColorStop(t, was);
        g.addColorStop(t, css);
        was = css;
      }
    };
    for (const w of wins) {
      const n = w.rays.length;
      if (!n) continue;
      const a = Math.min(0.021, 1.05 / n);
      // the shaft: every lit ray of the opening laid along its path; where more overlap it is brighter
      for (const r of w.rays) {
        const g = ctx.createLinearGradient(X(r.x0), Y(r.y0), X(r.x1), Y(r.y1));
        stops(g, [255, 226, 170], a * 1.5, [255, 206, 140], a * 0.75);
        ctx.strokeStyle = g;
        ctx.lineWidth = 0.9 * k;
        ctx.beginPath();
        ctx.moveTo(X(r.x0), Y(r.y0));
        ctx.lineTo(X(r.x1), Y(r.y1));
        ctx.stroke();
      }
      // where it lands, and the opening it comes through
      for (const r of w.rays) {
        for (const [x, y, rad, al] of [[r.x1, r.y1, 1.5, a * 1.6], [r.x0, r.y0, 0.9, a * 1.3]] as number[][]) {
          const g = ctx.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), rad * k);
          stops(g, [255, 214, 150], al, [255, 200, 130], 0);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(X(x), Y(y), rad * k, 0, 7);
          ctx.fill();
        }
      }
      // the gold round the landing catches it
      const mx = w.rays.reduce((s, r) => s + r.x1, 0) / n;
      const my = w.rays.reduce((s, r) => s + r.y1, 0) / n;
      const g = ctx.createRadialGradient(X(mx), Y(my), 0, X(mx), Y(my), 9 * k);
      g.addColorStop(0, 'rgba(255,196,110,0.16)');
      g.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(X(mx), Y(my), 9 * k, 0, 7);
      ctx.fill();
    }
    const out = glow.getContext('2d')!;
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.clearRect(0, 0, glow.width, glow.height);
    out.filter = `blur(${Math.max(2, 0.16 * k).toFixed(1)}px)`;
    out.drawImage(raw, 0, 0);
    out.filter = 'none';
    raw.width = 0;
  }

  // ---- dust in the shafts ----
  interface Mote { w: number; r: number; t: number; v: number; ph: number; f: number; amp: number; size: number }
  let motes: Mote[] = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  function seedMotes() {
    seed = 7;
    motes = [];
    if (!wins.length) return;
    const n = gov.tier >= 2 ? 80 : 170;
    for (let i = 0; i < n; i++) {
      const w = Math.floor(rnd() * wins.length);
      motes.push({ w, r: Math.floor(rnd() * wins[w].rays.length), t: rnd(), v: 0.004 + rnd() * 0.01, ph: rnd() * 6.28, f: 0.25 + rnd() * 0.6, amp: 0.15 + rnd() * 0.5, size: 0.7 + rnd() * 1.1 });
    }
  }

  // ---- his clock and what the visitor asks of him ----
  const pinT = q.get('t');
  const pinStop = q.get('stop');
  const pinAct = q.get('act');
  const pinAt = q.get('at');
  let clock = 0;
  let pinned = false;
  if (pinStop === '1') { clock = clips[1].start + SHUTTER.gallery + 0.12; pinned = true; }
  else if (pinStop === '2') { clock = clips[3].start + SHUTTER.rome + 0.12; pinned = true; }
  else if (pinStop === '3') { clock = clips[3].start + SHUTTER.square + 0.12; pinned = true; }
  else if (pinT !== null && Number.isFinite(Number(pinT))) { clock = ((Number(pinT) % loop) + loop) % loop; pinned = true; }
  let still = reduce || gov.tier >= 4;
  if (still && !pinned) clock = STILL_T;

  type ActName = 'wave' | 'photo' | 'puff';
  const ACT_DUR: Record<ActName, number> = { wave: 2.1, photo: 3.1, puff: 2.7 };
  let inter: { type: ActName; phase: 'wait' | 'play'; tau: number; waited: number } | null = null;
  let hurry: { until: number } | null = null;
  let hurryQueued = false;
  let hurryK = 0;
  let animT = 0;
  let seekHold = false;

  function clipAt(t: number): Clip {
    for (let i = clips.length - 1; i >= 0; i--) if (t >= clips[i].start) return clips[i];
    return clips[0];
  }
  function moment(t: number): Moment {
    const c = clipAt(t);
    const tau = t - c.start;
    if (c.kind === 'walk') {
      const u = uOf(c, tau);
      const n = Math.min(c.H.length - 1, Math.round(u));
      return { base: walk(c.H, u, hurryK), ctl: {}, hold: c.H[n], shown: true, photo: null, walking: true, u };
    }
    if (c.name === 'gallery' || c.name === 'top') {
      // he comes to a stand out of his last stride over a third of a second (the stride ends with his weight
      // between his feet; the stand has it over the place he stops)
      const m = c.name === 'gallery' ? galleryAct(tau, galleryHold) : topAct(tau, topHold);
      if (tau < ARRIVE_S) {
        const w = c.name === 'gallery' ? gal : top;
        m.base = blendBase(walk(w.H, w.H.length - 1 - 1e-4, 0), m.base, ease(tau / ARRIVE_S));
      }
      return m;
    }
    const h = (clips[4] as WalkClip).H;
    const last = h[h.length - 1];
    return { base: stand([last.x, last.y, last.z], 0), ctl: {}, hold: last, shown: false, photo: null, walking: false, u: 0 };
  }
  /** What an act adds over the walk or the stand under it. */
  function actCtl(type: ActName, tau: number, heading: number): { ctl: Ctl; rest: number } {
    const dur = ACT_DUR[type];
    const rest = ease(tau / 0.25) * (1 - ease((tau - (dur - 0.3)) / 0.3));
    const toViewer = wrapPi(-Math.PI / 2 - heading);
    if (type === 'wave') {
      const a = pulse(tau, 0, 0.35, 1.65, 0.4);
      const yaw = clamp(toViewer * 0.3, -0.5, 0.5);
      return { ctl: { yaw: yaw * a, headYaw: clamp(toViewer - yaw, -1.25, 1.25) * a, wave: pulse(tau, 0.2, 0.3, 1.45, 0.35), wavePhase: tau * 11, smile: a }, rest };
    }
    if (type === 'photo') {
      const a = pulse(tau, 0, 0.5, 2.5, 0.55);
      const yaw = clamp(toViewer * 0.62, -1.2, 1.2);
      return { ctl: { yaw: yaw * a, headYaw: clamp(toViewer - yaw, -1.1, 1.1) * a, camUp: pulse(tau, 0.45, 0.6, 2.2, 0.5), flash: flashAt(tau, 1.4, 0.42), smile: a }, rest };
    }
    const a = pulse(tau, 0, 0.3, 2.1, 0.55);
    const br = Math.sin(tau * Math.PI * 2 * 1.5) * a;
    return { ctl: { bend: 0.5 * a + 0.035 * br, kneeR: a, crouch: 0.05 * a, headPitch: -0.2 * a, breath: br }, rest };
  }
  function poseNow(): { m: Moment; pose: Pose } {
    const m = moment(clock);
    let base = m.base;
    let ctl = m.ctl;
    if (inter && inter.phase === 'play') {
      const a = actCtl(inter.type, inter.tau, base.heading);
      if (m.walking && a.rest > 0) {
        // standing on two treads: both feet flat, the weight between them
        const flat: Base = { ...base, footL: { ...base.footL, pitch: 0 }, footR: { ...base.footR, pitch: 0 }, armL: 0, armR: 0, twist: 0, cam: [0, 0], roll: 0, lean: base.lean * 0.5, elbow: 0.22 };
        flat.pelvis = [base.pelvis[0], base.pelvis[1] - 0.025, base.pelvis[2]];
        base = blendBase(base, flat, a.rest);
      }
      ctl = { ...ctl, ...a.ctl, camUp: Math.max(ctl.camUp ?? 0, a.ctl.camUp ?? 0) };
    }
    return { m, pose: solve(base, ctl) };
  }
  function nextMark(): number | null {
    const c = clipAt(clock);
    if (c.kind !== 'walk') return null;
    const tau = clock - c.start;
    for (let i = 0; i < c.H.length; i++) if (c.H[i].mark && c.T[i] > tau + 0.6) return c.start + c.T[i];
    return c.start + c.dur;
  }
  function askHurry() {
    if (still || pinned) return;
    if (inter && inter.phase === 'play') return;
    const c = clipAt(clock);
    if (c.kind === 'act') {
      if (c.name === 'away') clock = 0;
      hurryQueued = true;
      return;
    }
    const until = nextMark();
    if (until !== null) hurry = { until };
  }
  function askAct(type: 'wave' | 'photo') {
    if (still) return;
    if (inter && (inter.phase === 'play' || inter.type === 'photo')) return;
    inter = { type, phase: 'wait', tau: 0, waited: 0 };
    hurry = null;
  }
  function advance(dt: number) {
    animT += dt;
    hurryK += ((hurry ? 1 : 0) - hurryK) * Math.min(1, dt * 5);
    if (hurryK < 0.001) hurryK = 0;
    if (pinned || still) {
      if (inter && inter.phase === 'play' && pinAt === null && !seekHold) {
        inter.tau += dt;
        if (inter.tau >= ACT_DUR[inter.type]) inter = null;
      }
      return;
    }
    if (inter && inter.phase === 'play') {
      inter.tau += dt;
      if (inter.tau >= ACT_DUR[inter.type]) inter = null;
      return;
    }
    const before = clock;
    let next = clock + dt * (1 + 0.6 * hurryK);
    const c = clipAt(before);
    if (inter && inter.phase === 'wait') {
      inter.waited += dt;
      if (c.kind === 'walk') {
        // finish the stride: stop on the next footfall (for a photograph, one where he can turn to the viewer)
        const u0 = uOf(c, before - c.start);
        const u1 = uOf(c, Math.min(c.dur, next - c.start));
        if (Math.floor(u1) > Math.floor(u0) || u1 >= c.H.length - 1) {
          const n = Math.floor(u1);
          const ok = inter.type !== 'photo' || Math.abs(wrapPi(-Math.PI / 2 - c.H[n].h)) < 2.0 || inter.waited > 3.5;
          if (ok) {
            next = c.start + c.T[n];
            inter.phase = 'play';
          }
        }
      } else if (c.name === 'away') inter = null;
      else if ((moment(before).ctl.camUp ?? 0) < 0.01 && !moment(before).ctl.rail) inter.phase = 'play';
      else if (inter.waited > 6) inter = null;
    }
    if (hurry && next >= hurry.until) {
      next = hurry.until;
      hurry = null;
      if (clipAt(next - 1e-6).kind === 'walk') inter = { type: 'puff', phase: 'play', tau: 0, waited: 0 };
    }
    if (hurryQueued && clipAt(next).kind === 'walk') {
      hurryQueued = false;
      clock = next;
      const until = nextMark();
      if (until !== null) hurry = { until };
    }
    clock = next >= loop ? next - loop : next;
  }

  // ---- the camera: it follows him, on his clock ----
  // A view is a focus in the drawing (metres), where in the window that focus stands (CSS px), and a scale. Where
  // the focus should stand and the scale are plain functions of his clock, eased in time: his hips a little under
  // the window's middle and right of the title's column (further right while he is out by the drum, so the church's
  // air and not its wall is behind the page's words); on the last flights between the shells the camera draws back over seven seconds
  // until the lantern, the ball and the cross stand whole above him, and closes again as he turns to go down. The focus itself
  // follows his hips through a critically damped spring (no overshoot; half a second or so behind him on the
  // stairs, so his own bob is his and not the picture's; slower still sideways), its speed capped. Scroll never moves any of it.
  interface View { fx: number; fy: number; ax: number; ay: number; z: number }
  const FOLLOW_S = 0.85;
  /** sideways it follows more slowly: on a spiral stair he goes round the newel and the picture does not sway with him */
  const FOLLOW_SX = 2.2;
  const FOLLOW_MAX = 3.4; // metres a second
  const TOP_LEAD = 8;
  const TOP_IN = 7;
  const TOP_OUT = 5;
  const cam: View = { fx: 30, fy: 50, ax: 1000, ay: 600, z: 1 };
  let camVx = 0;
  let camVy = 0;
  /** How far the camera has drawn back for the lantern, 0 to 1, at his clock t. */
  const topShare = (t: number) => {
    const c = clips[3];
    return ease((t - (c.start - TOP_LEAD)) / TOP_IN) * (1 - ease((t - (c.start + c.dur - 1.6)) / TOP_OUT));
  };
  /** Where the view would rest at his clock t. */
  function viewAt(t: number): View {
    const p = moment(t).base.pelvis;
    const tk = topShare(t);
    const wide = W >= 900;
    const sx = wide ? lerp(0.6 + 0.12 * ease((p[0] - 8) / 13), 0.62, tk) : 0.5;
    return { fx: p[0], fy: p[1], ax: Math.round(W * sx), ay: Math.round(H * lerp(0.56, 0.66, tk)), z: lerp(1, ZTOP, tk) };
  }
  function damp(cur: number, target: number, vel: number, dt: number, time: number): [number, number] {
    const omega = 2 / time;
    const x = omega * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = clamp(cur - target, -FOLLOW_MAX * time, FOLLOW_MAX * time);
    const goal = cur - change;
    const temp = (vel + omega * change) * dt;
    // (a critically damped spring: it comes up to a standing target without passing it, and its speed never steps)
    return [goal + (change + temp) * e, (vel - omega * temp) * e];
  }
  function snap() {
    if (!W || !H) return;
    Object.assign(cam, viewAt(clock));
    camVx = 0;
    camVy = 0;
  }
  function follow(dt: number) {
    const v = viewAt(clock);
    if (pinned || still || dt <= 0) {
      if (pinned || still) Object.assign(cam, v);
      else Object.assign(cam, { ax: v.ax, ay: v.ay, z: v.z });
      return;
    }
    [cam.fx, camVx] = damp(cam.fx, v.fx, camVx, dt, FOLLOW_SX);
    [cam.fy, camVy] = damp(cam.fy, v.fy, camVy, dt, FOLLOW_S);
    cam.ax = v.ax;
    cam.ay = v.ay;
    cam.z = v.z;
  }
  /** The views to have painted before they are wanted: round him at his own scale, and the lantern's when it is near. */
  function aheadViews(): [(typeof levels)[number], View][] {
    const out: [(typeof levels)[number], View][] = [];
    const c = clips[3];
    const near = { ...viewAt(clock), z: 1 };
    out.push([levels[0], { ...near, fx: cam.fx + camVx * 2.5, fy: cam.fy + camVy * 2.5 }]);
    if (ZTOP < 0.999 && clock > c.start - 22 && clock < c.start + c.dur + 2) out.push([levels[1], { ...viewAt(c.start + 6), z: ZTOP }]);
    return out;
  }
  /** Window px of a place in the drawing. */
  const wx = (x: number) => cam.ax + (x - cam.fx) * k * cam.z;
  const wy = (y: number) => cam.ay - (y - cam.fy) * k * cam.z;

  // ---- the page's words: the drawing's lines break round them ----
  let words: [number, number, number, number][] = [];
  let wordsAt = -1;
  let maskKey = '';
  const masks = new Map<string, string>();
  let titleBox: [number, number, number, number] | null = null;
  let titleK = 0;
  // The lines and the far windows' daylight thin out toward the words and are gone under them; the tone and the
  // sun's shafts go on unbroken. The thinning is long and has no straight part (each box is cleared for PAD round it
  // and then eased back over FEATHER, its corners rounding as it goes), so no edge of a box can be seen.
  const PAD = 18;
  const FEATHER = 170;
  const STEPS = 22;
  function readWords() {
    const hr = host.getBoundingClientRect();
    words = (o.words ? o.words() : []).map((r) => [r.left - hr.left, r.top - hr.top, r.right - hr.left, r.bottom - hr.top]);
    if (title) {
      const r = title.getBoundingClientRect();
      titleBox = r.width > 0 && r.height > 0 ? [r.left - hr.left, r.top - hr.top, r.right - hr.left, r.bottom - hr.top] : null;
    }
  }
  function setMask() {
    const was = titleK;
    titleK = title ? clamp(o.titleShow ? o.titleShow() : 1) : 0;
    // (coming up, its box is read at once: it is pinned in its track by then, and may not have been at the last reading)
    if (was <= 0 && titleK > 0) readWords();
    // (a title given by the room is the room's to show, _titles.ts: only the lines' thinning follows it here)
    if (title && !o.title) {
      title.style.opacity = titleK >= 0.999 ? '1' : titleK.toFixed(3);
      title.style.visibility = titleK <= 0 ? 'hidden' : 'visible';
    }
    const tb = titleBox && titleK > 0 ? titleBox : null;
    // the title's share is redrawn in tenths as it comes and goes
    const tk = tb ? Math.max(0.1, Math.round(titleK * 10) / 10) : 0;
    const key = `${words.map((b) => b.map(Math.round).join(',')).join(';')}|${tb ? tb.map(Math.round).join(',') + '@' + tk : ''}|${W}x${H}`;
    if (key === maskKey) return;
    maskKey = key;
    // each mask is made once for a layout and a share of the title, and kept: the title coming and going, and every
    // later pass through the scene, set a mask already made (the canvas is the processor's, so making one is a
    // small PNG and no wait on the graphics card: that wait was 8 to 16 ms a mask, seven or eight masks a pass)
    const made = masks.get(key);
    if (made !== undefined) {
      lineWrap.style.maskImage = made;
      return;
    }
    if (masks.size > 40) masks.clear();
    const boxes: [number[], number][] = words.map((b) => [b, 1]);
    if (tb) boxes.push([tb, tk]);
    if (!boxes.length) {
      masks.set(key, 'none');
      lineWrap.style.maskImage = 'none';
      return;
    }
    const s = 0.25;
    const cv = document.createElement('canvas');
    cv.width = Math.max(2, Math.round(W * s));
    cv.height = Math.max(2, Math.round(H * s));
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.fillStyle = '#000';
    c.fillRect(0, 0, cv.width, cv.height);
    c.globalCompositeOperation = 'destination-out';
    const sm = (x: number) => x * x * (3 - 2 * x);
    for (const [b, k] of boxes) {
      let left = 1;
      for (let i = 1; i <= STEPS; i++) {
        // what is left of the lines inside this ring, eased from all of them at the feather's rim to none at the pad
        const want = 1 - k * sm(i / STEPS);
        const a = left > 0.002 ? 1 - want / left : 1;
        left = want;
        const g = PAD + FEATHER * (1 - i / STEPS);
        c.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, a)).toFixed(4)})`;
        c.beginPath();
        c.roundRect((b[0] - g) * s, (b[1] - g) * s, (b[2] - b[0] + 2 * g) * s, (b[3] - b[1] + 2 * g) * s, (g + 10) * s);
        c.fill();
      }
    }
    const url = `url(${cv.toDataURL('image/png')})`;
    masks.set(key, url);
    lineWrap.style.maskImage = url;
    cv.width = 0;
  }
  /** Whether a window point is on the page's words (the dust keeps off them). */
  const onWords = (x: number, y: number) => {
    if (titleBox && titleK > 0 && x > titleBox[0] - 8 && x < titleBox[2] + 8 && y > titleBox[1] - 8 && y < titleBox[3] + 8) return true;
    for (const b of words) if (x > b[0] - 8 && x < b[2] + 8 && y > b[1] - 8 && y < b[3] + 8) return true;
    return false;
  };

  // ---- drawing a frame ----
  let lastPoseKey = '';
  let jx = 0;
  let jy = 0;
  let jShown = false;
  let camXY: [number, number] = [0, 0];
  let pointer: [number, number] | null = null;
  let ticks = 0;

  function place() {
    const share = nearShare(cam.z);
    for (const L of levels) {
      const sc = cam.z / L.s;
      const ks = k * L.s;
      // the piece of the drawing at the window's corner, on a whole device pixel
      const tx = Math.round((cam.ax - (cam.fx - X0) * ks * sc) * dpr) / dpr;
      const ty = Math.round((cam.ay - (Y1 - cam.fy) * ks * sc) * dpr) / dpr;
      const tf = `translate3d(${tx}px,${ty}px,0) scale(${sc.toFixed(5)})`;
      const on = L.n === 0 ? share > 0 : share < 1;
      for (const el of [L.tone, L.line]) {
        el.style.transform = tf;
        el.style.visibility = on ? 'visible' : 'hidden';
      }
      // the near scale's sheets are laid over the far one's and go as the camera draws back
      if (L.n === 0) {
        L.tone.style.opacity = share >= 1 ? '1' : share.toFixed(3);
        L.line.style.opacity = share >= 1 ? '1' : share.toFixed(3);
      } else L.line.style.opacity = share <= 0 ? '1' : (1 - share).toFixed(3);
    }
    const gx = Math.round((cam.ax - (cam.fx - X0) * k * cam.z) * dpr) / dpr;
    const gy = Math.round((cam.ay - (Y1 - cam.fy) * k * cam.z) * dpr) / dpr;
    glow.style.transform = `translate3d(${gx}px,${gy}px,0) scale(${cam.z.toFixed(5)})`;
    if (ticks++ % 30 === 0 || wordsAt < 0) {
      wordsAt = ticks;
      readWords();
    }
    setMask();
  }

  function drawFigure(m: Moment, pose: Pose) {
    jShown = m.shown;
    const kz = k * cam.z;
    const px = wx(pose.pelvis[0]);
    const py = wy(pose.pelvis[1]);
    jx = px;
    jy = wy(pose.chest[1]);
    camXY = [wx(pose.cam[0]), wy(pose.cam[1])];
    const S = fig.width / dpr;
    const left = Math.round((px - S / 2) * dpr) / dpr;
    const topPx = Math.round((py - S * 0.58) * dpr) / dpr;
    fig.style.transform = `translate3d(${left}px,${topPx}px,0)`;
    fig.style.visibility = m.shown ? 'visible' : 'hidden';
    if (!m.shown) return;
    const far = m.hold.newel !== undefined && pose.pelvis[2] > 0.04 ? m.hold.newel : null;
    const key = [pose.pelvis, pose.ankleL, pose.ankleR, pose.toeL, pose.toeR, pose.haL, pose.haR, pose.head, pose.hf, pose.cam, pose.chest, pose.shL].map((v) => `${v[0].toFixed(4)},${v[1].toFixed(4)},${v[2].toFixed(3)}`).join(';') + `|${pose.flash.toFixed(2)}|${far}|${(left - px).toFixed(2)}|${(topPx - py).toFixed(2)}|${kz.toFixed(3)}`;
    if (key === lastPoseKey) return;
    lastPoseKey = key;
    const ctx = fig.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, fig.width, fig.height);
    const view = { k: kz * dpr, ox: (wx(0) - left) * dpr, oy: (wy(0) - topPx) * dpr, dpr };
    drawJack(ctx, pose, view);
    if (far !== null) {
      ctx.setTransform(kz * dpr, 0, 0, -kz * dpr, view.ox, view.oy);
      paintNewel(ctx, far, pose.pelvis[1] - 1.3, pose.pelvis[1] + 1.25, 1 / kz);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  function drawLive(m: Moment) {
    const ctx = live.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    const kz = k * cam.z;
    // dust
    if (motes.length) {
      const T = still || pinned ? 0 : animT;
      for (const d of motes) {
        const w = wins[d.w];
        const r = w?.rays[d.r];
        if (!r) continue;
        const t = (((d.t + T * d.v) % 1) + 1) % 1;
        const dx = r.x1 - r.x0;
        const dy = r.y1 - r.y0;
        const L = Math.hypot(dx, dy) || 1;
        const wob = Math.sin(T * d.f + d.ph) * d.amp;
        let x = wx(r.x0 + dx * t + (-dy / L) * wob);
        let y = wy(r.y0 + dy * t + (dx / L) * wob);
        if (y < -4 || y > H + 4 || x < -4 || x > W + 4) continue;
        // no mote crosses the page's words
        if (onWords(x, y)) continue;
        if (pointer) {
          const ex = x - pointer[0];
          const ey = y - pointer[1];
          const dd = Math.hypot(ex, ey);
          if (dd < 110 && dd > 0.5) {
            const f = (1 - dd / 110) ** 2;
            const sw = Math.sin(T * 1.7 + d.ph);
            x += (ex / dd) * 16 * f + (-ey / dd) * 24 * f * sw;
            y += (ey / dd) * 16 * f + (ex / dd) * 24 * f * sw;
          }
        }
        const edge = Math.min(1, t * 8, (1 - t) * 8);
        const tw = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(T * (0.9 + d.f) + d.ph * 3));
        ctx.fillStyle = `rgba(255,236,200,${(tw * edge).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, d.size * Math.max(0.7, cam.z), 0, 7);
        ctx.fill();
      }
    }
    // the photograph beside him, on a hairline from the camera
    for (const [name, el] of photos) {
      const on = m.photo && m.photo.name === name && jShown ? m.photo.k : 0;
      if (on <= 0) {
        if (el.style.visibility !== 'hidden') {
          el.style.visibility = 'hidden';
          el.style.opacity = '0';
        }
        continue;
      }
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const leftSide = name === 'gallery';
      let x = leftSide ? camXY[0] - 64 - w : camXY[0] + 78;
      let y = name === 'gallery' ? camXY[1] - h - 34 : camXY[1] - h - 52;
      // never over the title's words: it goes clear of them, above his head
      if (titleBox && titleK > 0 && x < titleBox[2] + 14 && x + w > titleBox[0] && y < titleBox[3] && y + h > titleBox[1]) {
        x = titleBox[2] + 14;
        y = camXY[1] - h - 2.1 * kz;
      }
      x = clamp(x, railW + 12, W - w - 14);
      y = clamp(y, 14, H - h - 14);
      el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
      el.style.visibility = 'visible';
      el.style.opacity = on.toFixed(3);
      const cx = leftSide ? x + w : x;
      const cy = y + h;
      ctx.strokeStyle = `rgba(236,226,206,${(0.85 * on).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(camXY[0] + (leftSide ? -6 : 6) * cam.z, camXY[1] - 4 * cam.z);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
  }

  function frame() {
    if (!W || !H) return;
    place();
    upkeep();
    sunFor(clock);
    const { m, pose } = poseNow();
    drawFigure(m, pose);
    drawLive(m);
    host.dataset.clip = clipAt(clock).name;
  }

  // ---- the loop: runs only while the stage is on screen ----
  let onScreen = true;
  let io: IntersectionObserver | null = null;
  if (!o.active) {
    io = new IntersectionObserver((es) => {
      onScreen = es[es.length - 1].isIntersecting;
      if (onScreen) kick();
    });
    io.observe(host);
  }
  const isActive = () => (o.active ? o.active() : onScreen) && !document.hidden;

  // ---- arriving ----
  /**
   * The scene is coming on screen from off it: his clock goes on to a moment worth arriving at, four seconds before
   * he reaches the gallery or the walkway round the lantern (whichever comes next; if he is already at one of them,
   * he stays), and the camera is put on him. Nothing of the scene is seen while this is done.
   */
  let arrived = false;
  const ARRIVE_LEAD = 4;
  function arrive() {
    if (arrived) return;
    arrived = true;
    if (!pinned && !still) {
      const spans: [number, number][] = [[clips[1].start - ARRIVE_LEAD, clips[1].start + SHUTTER.gallery], [clips[3].start - ARRIVE_LEAD, clips[3].start + SHUTTER.square]];
      if (!spans.some(([a, b]) => clock >= a && clock <= b)) {
        clock = (spans.find(([a]) => a >= clock) ?? spans[0])[0];
        hurry = null;
        hurryQueued = false;
        hurryK = 0;
        inter = null;
      }
    }
    snap();
  }

  let raf = 0;
  let lastNow = 0;
  let skip = false;
  /** Gone and not near: every piece of the drawing is let go (they are painted again, a piece a frame, on the way back: warm). */
  function release() {
    for (const L of levels) {
      for (const c of L.cells.values()) {
        c.tone.width = 0;
        c.line.width = 0;
        c.tone.remove();
        c.line.remove();
      }
      L.cells.clear();
    }
  }
  function tick(now: number) {
    raf = 0;
    if (!isActive()) {
      lastNow = 0;
      if (!o.near?.()) {
        arrived = false;
        release();
      }
      return;
    }
    arrive();
    // his clock waits while another scene is the one moving: the drawing is placed and no loop runs
    const running = o.run ? o.run() : true;
    const dt = lastNow && running ? Math.min(0.1, (now - lastNow) / 1000) : 0;
    if (lastNow && running && o.reportFrames) gov.frame(now - lastNow, now);
    lastNow = running ? now : 0;
    const wasStill = still;
    still = reduce || gov.tier >= 4;
    if (still && !wasStill && !pinned) clock = STILL_T;
    advance(dt);
    follow(dt);
    skip = gov.tier >= 3 && running ? !skip : false;
    if (!skip) frame();
    // a still asks for nothing more: under reduced motion the page's scroll asks for each frame (onScroll); at the
    // governor's last tier the title is timed (_titles.ts), so the lines' thinning follows it while it is on screen
    if (running && !(still && (reduce || titleK <= 0))) raf = requestAnimationFrame(tick);
  }
  function kick() {
    if (!raf) raf = requestAnimationFrame(tick);
  }
  let warmRaf = 0;
  function warm() {
    warmRaf = 0;
    if (isActive() || !o.near?.() || !W || !H) return;
    arrive();
    for (const L of [levels[nearShare(cam.z) > 0 ? 0 : 1]]) {
      const [i0, i1, j0, j1] = cellsOf(L, cam);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (!L.cells.has(`${i},${j}`)) {
          paintCell(L, i, j);
          warmRaf = requestAnimationFrame(warm);
          return;
        }
      }
    }
    sunFor(clock);
  }
  const onScroll = () => {
    if (!isActive()) {
      // gone from the screen: the next arrival is a new one
      if (!o.near?.()) {
        arrived = false;
        if (levels[0].cells.size || levels[1].cells.size) release();
      } else if (!warmRaf) warmRaf = requestAnimationFrame(warm);
      return;
    }
    kick();
  };
  const onResize = () => {
    layout();
    if (!isActive()) return;
    frame();
    kick();
  };
  const onVis = () => kick();
  const local = (e: PointerEvent | MouseEvent): [number, number] => {
    const r = host.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const near = (p: [number, number]) => jShown && Math.hypot(p[0] - jx, p[1] - (jy + 0.25 * k * cam.z)) < Math.max(40, 1.25 * k * cam.z);
  let hovering = false;
  const onMove = (e: PointerEvent) => {
    if (!isActive() || (o.run && !o.run()) || o.notMine?.(e)) {
      pointer = null;
      hovering = false;
      return;
    }
    pointer = local(e);
    const n = near(pointer);
    if (n && !hovering && !inter && !hurry) askAct('wave');
    hovering = n;
  };
  const onLeave = () => {
    pointer = null;
    hovering = false;
  };
  const onClick = (e: MouseEvent) => {
    if (!isActive() || (o.run && !o.run()) || o.notMine?.(e)) return;
    const p = local(e);
    if (near(p)) askAct('photo');
    else askHurry();
    kick();
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  const ptr: Window | HTMLElement = o.pointerOn ?? host;
  ptr.addEventListener('pointermove', onMove as EventListener);
  (ptr === window ? document.documentElement : ptr).addEventListener('pointerleave', onLeave);
  ptr.addEventListener('click', onClick as EventListener);
  gov.onChange(() => {
    seedMotes();
    kick();
  });

  layout();
  if (pinAct === 'wave' || pinAct === 'photo') {
    inter = { type: pinAct, phase: pinned ? 'play' : 'wait', tau: pinAt !== null ? Number(pinAt) : 0, waited: 0 };
  } else if (pinAct === 'puff') {
    inter = { type: 'puff', phase: 'play', tau: pinAt !== null ? Number(pinAt) : 0, waited: 0 };
  } else if (pinAct === 'hurry') {
    if (pinned) hurryK = 1;
    else {
      const until = nextMark();
      if (until !== null) hurry = { until };
    }
  }
  if (isActive()) {
    arrive();
    frame();
    kick();
  }

  return {
    relayout: onResize,
    destroy() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(warmRaf);
      io?.disconnect();
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      ptr.removeEventListener('pointermove', onMove as EventListener);
      (ptr === window ? document.documentElement : ptr).removeEventListener('pointerleave', onLeave);
      ptr.removeEventListener('click', onClick as EventListener);
      toneWrap.remove();
      lineWrap.remove();
      live.remove();
      fig.remove();
    },
    state() {
      const m = moment(clock);
      return {
        t: clock, loop, clip: clipAt(clock).name, x: jx, y: jy, visible: jShown, act: inter ? `${inter.type}:${inter.phase}:${inter.tau.toFixed(2)}` : null, hurry: !!hurry, steps: m.hold.n,
        tiles: levels[0].cells.size + levels[1].cells.size, painted, paintMs: +paintMs.toFixed(1), sun: sunWords, looping: raf !== 0, k, z: cam.z, tall: 1.83 * k * cam.z,
        cam: { fx: +cam.fx.toFixed(3), fy: +cam.fy.toFixed(3), ax: cam.ax, ay: cam.ay, vx: +camVx.toFixed(3), vy: +camVy.toFixed(3) },
        // the top of the cross and the ball's foot, window px (for checks of the framing at the top)
        cross: [Math.round(wx(0)), Math.round(wy(LANTERN.cross.top)), Math.round(wy(LANTERN.ball.y - LANTERN.ball.r))],
        words: words.length, titleK,
        canvasMp: [...host.querySelectorAll('canvas')].filter((c) => c.width > 0).map((c) => +((c.width * c.height) / 1e6).toFixed(2)),
      };
    },
    frame() {
      follow(0);
      frame();
    },
    looping: () => raf !== 0,
    pose: () => poseNow().pose,
    portrait(cv, scale) {
      const { pose } = poseNow();
      const ctx = cv.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgb(40 34 30)';
      ctx.fillRect(0, 0, cv.width, cv.height);
      drawJack(ctx, pose, { k: scale, ox: cv.width / 2 - pose.pelvis[0] * scale, oy: cv.height * 0.56 + pose.pelvis[1] * scale, dpr: 2 });
    },
    seek(t, act = null, at = 0) {
      clock = ((t % loop) + loop) % loop;
      pinned = true;
      hurry = null;
      hurryK = act === 'hurry' ? 1 : 0;
      inter = act && act !== 'hurry' ? { type: act, phase: 'play', tau: at, waited: 0 } : null;
      seekHold = true;
      snap();
      frame();
    },
    /** for checks: let his clock run again after a seek, from where it is */
    release() {
      pinned = false;
      seekHold = false;
      kick();
    },
  };
}

/** The lengths of the loop and its parts, seconds (for the page's notes and for checks). */
export function climbTimes() {
  const { clips, loop } = buildTimeline();
  return { loop, clips: clips.map((c) => ({ name: c.name, start: c.start, dur: c.dur })) };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * THE CLIMB IN THE ROOM, by u = how far the top of its track (the `climb` slot, after the dome's last row and before
 * 21 April) has come up from the window's foot, in screens (the track is CLIMB_SCREENS long):
 *   -0.6          his clock is put where he will be met and the pieces of the drawing round him are painted, one a
 *                 frame, while nothing of it shows
 *   0.4 to 0.9    the section comes up through the dark it shares with the light inside the dome, under the last
 *                 row of photographs: one picture is laid over the other, and at the half the moving passes from
 *                 the dust to him (until then he stands on his treads; after it the dust waits and the shafts'
 *                 ground is put away once it is covered)
 *   1.0 to 1.56   the title, fixed in the window (whole for 0.46 of a screen); the drawing's lines break round it
 *                 while it is there
 *   1.56 to 3.06  the scene alone
 *   3.06 to 3.4   the same crossing back to the light inside the dome, which is moving again from the half and is
 *                 already slowing for 21 April (its label comes into the window as the track's foot does, at 3.4)
 * Scroll decides only that: whether the scene is on screen, and the title. The view is the camera's, on his clock.
 * Nothing here runs outside 0.4 to 3.4.
 */
export const CLIMB_SCREENS = 3.4;
const U_IN: [number, number] = [0.4, 0.9];
const U_OUT: [number, number] = [3.06, 3.4];
const U_TITLE: [number, number, number, number] = [1.0, 1.05, 1.5, 1.56];

export function climbGround(ctx: LightContext): LightHandle {
  const slot = ctx.room.querySelector<HTMLElement>('[data-hc-climb]');
  if (!slot) return { relayout() {}, destroy() {} };
  const title = slot.querySelector<HTMLElement>('[data-climb-title]');
  // its opacity is _titles.ts's; the page says its stretch (U_TITLE) in sync(). Held on a fling, it is let go where
  // the drawing begins to cross back to the light inside the dome (U_OUT), whose frieze would come under it
  const said = announce(title, { until: () => geo.top + (U_OUT[0] - 1) * geo.vh });
  // the photographs he takes are the page's; they are placed in the scene's own box
  for (const el of slot.querySelectorAll<HTMLElement>('[data-climb-photo]')) ctx.host.appendChild(el);
  const under = ctx.room.querySelector<HTMLElement>('[data-light="st-peters-dome"]');
  ctx.host.style.visibility = 'hidden';
  let geo = { top: 0, vh: 1, vw: 1 };
  const read = () => {
    geo = { top: ctx.doc(slot).top, vh: window.innerHeight, vw: window.innerWidth };
  };
  const u = () => (window.scrollY + geo.vh - geo.top) / geo.vh;
  const ss = (a: number, b: number, x: number) => ease((x - a) / (b - a));
  const cover = () => {
    const s = u();
    return ss(U_IN[0], U_IN[1], s) * (1 - ss(U_OUT[0], U_OUT[1], s));
  };
  let shown = -1;
  const sync = () => {
    const c = cover();
    const s = u();
    said.say(c > 0 ? ss(U_TITLE[0], U_TITLE[1], s) * (1 - ss(U_TITLE[2], U_TITLE[3], s)) : 0);
    if (c === shown) return;
    shown = c;
    ctx.host.style.visibility = c > 0 ? 'visible' : 'hidden';
    ctx.host.style.opacity = c >= 1 ? '1' : c.toFixed(3);
    // the light inside the dome waits while this is the scene that moves (_shafts.ts reads it), and is put away
    // while it is wholly covered
    ctx.room.toggleAttribute('data-hc-climb', c >= 0.5);
    if (under) under.style.visibility = c >= 1 ? 'hidden' : '';
  };
  read();
  const h = mountClimb(ctx.host, {
    active: () => cover() > 0,
    run: () => cover() >= 0.5,
    near: () => {
      const s = u();
      return s > -0.6 && s < CLIMB_SCREENS + 0.6;
    },
    title,
    titleShow: said.shown,
    words: () => ctx.railText(),
    rail: () => (ctx.railText().length ? (ctx.room.querySelector<HTMLElement>('.rail')?.getBoundingClientRect().width ?? 0) : 0),
    pointerOn: window,
    notMine: (e) => e.target instanceof Element && e.target.closest('a, button, summary, details, input, figure') !== null,
  });
  ctx.host.style.cursor = '';
  (window as unknown as { __climb: ClimbHandle }).__climb = h;
  const onScroll = () => sync();
  window.addEventListener('scroll', onScroll, { passive: true });
  sync();
  let size = `${geo.vw}x${geo.vh}`;
  return {
    relayout() {
      read();
      shown = -1;
      sync();
      // the drawing is laid out again only for a new window (its pieces are costly); a photograph arriving above
      // moves the track, and a scroll shows or hides the scene
      const now = `${geo.vw}x${geo.vh}`;
      if (now !== size) {
        size = now;
        h.relayout();
      } else if (cover() > 0) h.frame();
    },
    onScreen: () => h.looping(),
    destroy() {
      window.removeEventListener('scroll', onScroll);
      ctx.room.removeAttribute('data-hc-climb');
      if (under) under.style.visibility = '';
      h.destroy();
    },
  };
}
