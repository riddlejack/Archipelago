// Holy Cities: "Between the two shells". St Peter's dome cut in section, filling the window, and Jack with his
// camera climbing it on his own clock: across the roof, up through the drum's footing to the gallery inside the drum,
// up the drum, up the steps between the dome's two shells where the space leans in with the curve, and out onto the
// walkway round the lantern; then down again, facing the way he walks.
//
//   import { mountClimb } from './_climb';
//   const climb = mountClimb(stageEl, { progress: () => 0..1 });
//
// The host is a stage the size of the window (the page pins it). `progress` is the pan up the drawing: 0 shows its
// foot, 1 its top; the drawing is 3.56 windows tall, so the pan is 2.56 windows and, if the page gives it 2.56 windows
// of scroll, it moves at the scroll's own pace (the room gives it 2.1: climbGround, at the end of this file). Scroll only moves the view. Jack's clock runs while the stage is on
// screen and stops when it is not, so he is where he was on coming back.
//
// What the host may hold (the page's words and photographs; this module only places them):
//   [data-climb-title]                       the title; it rides the drawing (it stands inside the drum) and leaves with it
//   img[data-climb-photo="gallery|rome|square"]   the photograph taken at each stop; shown small beside him from the
//                                            shutter for a few seconds, one at a time, tied to him by a hairline
//   [data-climb-marker="up"|"down"]          a few words shown at the window's edge when he is above or below it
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
// Layers, bottom to top: the drawing in strips at 2 px per CSS px (each at most 2.4 MP: about 220 CSS px tall at
// 2000 px wide; only those near the window are kept); the sun's shafts on one canvas at half a pixel per CSS pixel the size of the whole
// drawing (soft, redrawn only when the minute changes); dust, the hairline and the edge marker on one canvas the size
// of the window at 1 px per CSS px; Jack on his own small canvas at 2 px per CSS px, redrawn only when his pose changes.
//
// The mount (October 4): the loop is about 2 min 15 s (it was 5 min): he takes the stairs two treads at a stride;
// he is about 105 px tall at 2000 by 1200, so only the dome's east half fits and the view climbs aslant; when the
// scene comes on screen he is put at the nearest moment of the climb that is in view; the far wall's lines are left
// out behind the title; the ball and the cross are above the drawing's top.
//
// Debug: ?t=<s> pins his clock; ?stop=1|2|3 pins him at a shutter (the gallery, Rome from the top, the square);
// ?act=wave|photo|hurry starts an act at load (&at=<s> pins it at that moment of the act); ?tier=0..4 (governor).
// Reduced motion and the governor's last tier: a still, Jack at the lantern's parapet with the camera raised.
import { governor } from '../../../components/room/governor';
import { sunPosition } from './_sun';
import { sunWindows, type SunWindow } from './_climb-section';
import { buildPainted, paintNewel, paintSection, GROUND, type Quiet } from './_climb-paint';
import { PARAPET, ROOF, buildRoute, type Hold } from './_climb-route';
import { DRUM } from './_climb-data';
import { blendBase, drawJack, ease, solve, stand, turn, walk, type Base, type Ctl, type Pose, type V } from './_climb-figure';
import type { LightContext, LightHandle } from './_light';

export { GROUND as CLIMB_GROUND };
/** The drawing's height in windows; the pan is this less one. */
export const CLIMB_SHEET = 3.56;
export const CLIMB_PAN = CLIMB_SHEET - 1;

export interface ClimbOptions {
  /** the pan up the drawing, 0..1 */
  progress: () => number;
  /** false while the stage is off screen (the default asks an IntersectionObserver) */
  active?: () => boolean;
  /** report frame times to the room's governor (a lab page; the room's own loop does it there) */
  reportFrames?: boolean;
  /** false while his clock should wait and no loop should run though the stage is on screen (the room: another scene
   *  is still the one moving). A scroll still places the drawing. Default: it runs whenever the stage is active. */
  run?: () => boolean;
  /** the title, where it is not inside the host (the room keeps it in the page's flow, fixed to the window) */
  title?: HTMLElement | null;
  /** 0..1, multiplied into the title's opacity (the room brings it in once the photographs have left the window) */
  titleShow?: () => number;
  /** the part of the window, top and bottom in CSS px, in which the drawing is open to view (the room: under the last
   *  row of photographs as the scene arrives); he is put inside it when the scene comes on. Default: the whole window. */
  open?: () => { top: number; bottom: number };
  /** true while the stage is off screen but about to come on: the strips it will open on are painted one a frame */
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
  /** for checks: his clock, where he is on the window, what he is doing */
  state(): { t: number; loop: number; clip: string; x: number; y: number; visible: boolean; act: string | null; hurry: boolean; steps: number; tiles: number; sun: string; follow: number; looping: boolean; k: number; tall: number; canvasMp: number[] };
  /** draw one frame now */
  frame(): void;
  /** whether its animation loop is running */
  looping(): boolean;
  /** for checks: pin his clock at t (and an act at a moment of it, or hurry) and draw */
  seek(t: number, act?: 'wave' | 'photo' | 'puff' | 'hurry' | null, at?: number): void;
  /** for checks: the figure as he is now, drawn large on a canvas of the caller's (px per metre) */
  portrait(cv: HTMLCanvasElement, scale: number): void;
  pose(): Pose;
}

const PLACE = { lat: 41.9022, lon: 12.4542 };
/** the top of the cross, metres: the sky's tone is set out from it */
const SKY_TOP = 133.7;
/** the window's right edge at the drawing's foot, metres east of the axis: the roof's steps are inside it and he
 *  walks in from the edge */
const X_EDGE = 33.6;
/** each strip of the drawing: at most this many device pixels */
const TILE_PX = 2.4e6;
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

  // elements
  host.style.overflow = 'hidden';
  host.style.background = GROUND;
  host.style.cursor = 'pointer';
  const sheet = document.createElement('div');
  sheet.style.cssText = 'position:absolute;left:0;top:0;width:100%;will-change:transform;pointer-events:none;';
  const glow = document.createElement('canvas');
  glow.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:2;pointer-events:none;';
  sheet.appendChild(glow);
  const live = document.createElement('canvas');
  live.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:3;pointer-events:none;';
  const fig = document.createElement('canvas');
  fig.style.cssText = 'position:absolute;left:0;top:0;z-index:4;pointer-events:none;will-change:transform;';
  for (const c of [glow, live, fig]) c.setAttribute('aria-hidden', 'true');
  host.prepend(sheet, live, fig);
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
  const markers = new Map<string, HTMLElement>();
  for (const el of host.querySelectorAll<HTMLElement>('[data-climb-marker]')) {
    markers.set(el.dataset.climbMarker!, el);
    el.style.position = 'absolute';
    el.style.zIndex = '5';
    el.style.visibility = 'hidden';
    el.style.pointerEvents = 'none';
  }
  if (title) {
    title.style.zIndex = '6';
    title.style.willChange = 'transform, opacity';
  }

  // layout
  // The drawing's scale is set by him: he is 1.83 m, about 105 px tall in a window of 2000 by 1200 (79 at 1440 by
  // 900), on treads of the same scale. At that scale the whole width of the dome does not fit, so the view
  // goes up the drawing a little aslant: at the foot the window's right edge is just east of the roof's steps, and by
  // the lantern the dome's axis has come out from under the rail. The sheet is wider than the window by that much.
  let W = 0;
  let H = 0;
  let k = 40;
  /** the axis in the window, CSS px (it moves with the pan), and in the sheet */
  let ox = 600;
  let oxS = 600;
  /** how far the sheet goes sideways over the whole pan */
  let DX = 0;
  let Ws = 0;
  let sheetH = 0;
  /** the drawing's top, metres: the walkway round the lantern stays in the window at the pan's top, so the ball and
   *  the cross are left out above it */
  let topM = SKY_TOP;
  let TILE = 300;
  let glowK = 0.5;
  let dpr = 2;
  let viewTop = 0;
  let quiet: Quiet[] = [];
  let tiles: { cv: HTMLCanvasElement; done: boolean }[] = [];
  const sheetY = (m: number) => (topM - m) * k;
  const yBot = () => topM - sheetH / k;

  function layout() {
    W = host.clientWidth;
    H = host.clientHeight;
    if (!W || !H) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const railW = o.rail ? o.rail() : W < 900 ? 0 : clamp(0.15 * W, 240, 300);
    // the sheet's 3.56 windows run from the roof, a fifth of a window above its foot (so he is in the open part of
    // the window as the scene arrives under the photographs), to the walkway round the lantern, across the middle of
    // the window at the pan's top: that sets the scale by the window's height, within what its width can show
    k = clamp(0.0477 * H, W / 40, W / 31);
    sheetH = Math.round(CLIMB_SHEET * H);
    topM = Math.min(SKY_TOP + 0.6, ROOF - (0.22 * H) / k + sheetH / k);
    // at the top the lantern's body and its bright windows stand clear of the rail's column
    const oxTop = Math.max(railW + 5.2 * k + 12, 0.19 * W);
    // at the foot the rail's column ends just short of the far window next to the drum's middle one, and the
    // middle one, which would stand in daylight under the rail's words, is left unlit with the far wall's lines
    // (the quiet box below)
    const next = DRUM.order.r * Math.cos((67.5 * Math.PI) / 180 + DRUM.window.openHalf / DRUM.order.r);
    const oxBot = Math.min(oxTop, W - X_EDGE * k, railW > 0 ? railW - 16 - (next - 0.25) * k : Infinity);
    DX = Math.round(oxTop - oxBot);
    oxS = oxBot + DX;
    ox = oxBot;
    Ws = W + DX;
    TILE = clamp(Math.floor(TILE_PX / (Ws * dpr * dpr) / 10) * 10, 100, 300);
    sheet.style.height = `${sheetH}px`;
    sheet.style.width = `${Ws}px`;
    // the title stands on the drum's far wall under its windows, and that wall's lines are left out behind it
    quiet = [];
    // and under the rail's column, as far up as the view goes straight (the drum): no line of the far wall
    if (railW > 0) quiet.push({ x0: -80, x1: Math.min(next - 0.3, (railW - 16 - oxBot) / k), y0: -20, y1: 84, feather: 30 / k });
    if (title) {
      const top = Math.max(H < 700 ? 40 : 64, Math.round((topM - (DRUM.window.frameFoot - 0.75)) * k - (sheetH - H)));
      title.style.top = `${top}px`;
      const L = title.offsetLeft;
      const tw = title.offsetWidth;
      const th = title.offsetHeight;
      if (tw > 0 && th > 0) {
        const yT = sheetH - H + top;
        quiet.push({ x0: (L - 24 + DX - oxS) / k, x1: (L + tw + 24 + DX - oxS) / k, y0: topM - (yT + th + 24) / k, y1: topM - (yT - 24) / k, feather: 44 / k });
      }
    }
    for (const t of tiles) t.cv.remove();
    tiles = [];
    const n = Math.ceil(sheetH / TILE);
    for (let i = 0; i < n; i++) {
      const cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = `position:absolute;left:0;top:${i * TILE}px;width:${Ws}px;height:${TILE}px;z-index:1;`;
      sheet.insertBefore(cv, glow);
      tiles.push({ cv, done: false });
    }
    glowK = Math.min(0.5, Math.sqrt(2.3e6 / (Ws * sheetH)));
    glow.width = Math.ceil(Ws * glowK);
    glow.height = Math.ceil(sheetH * glowK);
    live.width = W;
    live.height = H;
    const S = Math.max(170, Math.round(5.6 * k));
    fig.width = Math.round(S * dpr);
    fig.height = Math.round(S * dpr);
    fig.style.width = `${fig.width / dpr}px`;
    fig.style.height = `${fig.height / dpr}px`;
    sunKey = '';
    lastPoseKey = '';
    place();
  }

  function paintTile(i: number) {
    const t = tiles[i];
    if (!t || t.done) return;
    t.cv.width = Math.round(Ws * dpr);
    t.cv.height = Math.round(TILE * dpr);
    const ctx = t.cv.getContext('2d', { alpha: false })!;
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, t.cv.width, t.cv.height);
    ctx.setTransform(k * dpr, 0, 0, -k * dpr, oxS * dpr, (topM * k - i * TILE) * dpr);
    const yHi = topM - (i * TILE) / k;
    const yLo = yHi - TILE / k;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-oxS / k - 1, yLo - 0.05, Ws / k + 2, yHi - yLo + 0.1);
    ctx.clip();
    paintSection(ctx, P, 1 / k, -oxS / k - 1, (Ws - oxS) / k + 1, yLo - 0.05, yHi + 0.05, yBot(), SKY_TOP, quiet);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    t.done = true;
  }
  function ensureTiles() {
    const a = Math.floor(viewTop / TILE);
    const b = Math.floor((viewTop + H - 1) / TILE);
    for (let i = a; i <= b; i++) paintTile(i);
    // one more a frame just outside the window, so a scroll meets finished strips
    for (const i of [b + 1, a - 1, b + 2, a - 2]) {
      if (tiles[i] && !tiles[i].done) {
        paintTile(i);
        break;
      }
    }
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i].done && (i < a - 3 || i > b + 3)) {
        tiles[i].cv.width = 0;
        tiles[i].done = false;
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
  function paintGlow() {
    const ctx = glow.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, glow.width, glow.height);
    ctx.setTransform(glowK, 0, 0, glowK, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'butt';
    ctx.filter = `blur(${Math.max(2, 0.16 * k).toFixed(1)}px)`;
    const X = (x: number) => oxS + x * k;
    const Y = (y: number) => sheetY(y);
    for (const w of wins) {
      const n = w.rays.length;
      if (!n) continue;
      const a = Math.min(0.021, 1.05 / n);
      // the shaft: every lit ray of the opening laid along its path; where more overlap it is brighter
      for (const r of w.rays) {
        const g = ctx.createLinearGradient(X(r.x0), Y(r.y0), X(r.x1), Y(r.y1));
        g.addColorStop(0, `rgba(255,226,170,${a * 1.5})`);
        g.addColorStop(1, `rgba(255,206,140,${a * 0.75})`);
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
          g.addColorStop(0, `rgba(255,214,150,${al})`);
          g.addColorStop(1, 'rgba(255,200,130,0)');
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
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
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
    if (c.name === 'gallery') return galleryAct(tau, galleryHold);
    if (c.name === 'top') return topAct(tau, topHold);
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

  // ---- drawing a frame ----
  let lastPoseKey = '';
  let jx = 0;
  let jy = 0;
  let jShown = false;
  let camXY: [number, number] = [0, 0];
  let pointer: [number, number] | null = null;
  let lastP = -1;
  let titleBox: [number, number, number, number] | null = null;

  function place() {
    const p = clamp(o.progress());
    const raw = (1 - p) * (sheetH - H);
    viewTop = Math.round(raw * dpr) / dpr;
    // aslant: the sheet goes sideways while the window's middle climbs from 78 m to 100 m (the steps between the shells)
    const yc = topM - (viewTop + H / 2) / k;
    const sh = Math.round(DX * (1 - ease((yc - 78) / 22)) * dpr) / dpr;
    ox = oxS - sh;
    sheet.style.transform = `translate3d(${-sh}px,${-viewTop}px,0)`;
    if (title) {
      const moved = sheetH - H - viewTop;
      title.style.transform = `translate3d(${DX - sh}px,${moved}px,0)`;
      // it goes out under the window's foot; it is whole while its heading is
      const head = title.querySelector<HTMLElement>('h1,h2,h3');
      const r = title.offsetTop + (head ? head.offsetTop + head.offsetHeight : title.offsetHeight) + moved;
      const op = clamp((H - 8 - r) / 60) * clamp(o.titleShow ? o.titleShow() : 1);
      title.style.opacity = op >= 0.999 ? '1' : op.toFixed(3);
      title.style.visibility = op <= 0 ? 'hidden' : 'visible';
      const top = title.offsetTop + moved;
      titleBox = op > 0 ? [title.offsetLeft + DX - sh - 8, top - 8, title.offsetLeft + DX - sh + title.offsetWidth + 8, top + title.offsetHeight + 8] : null;
    }
    lastP = p;
  }

  function drawFigure(m: Moment, pose: Pose) {
    jShown = m.shown;
    const px = ox + pose.pelvis[0] * k;
    const py = sheetY(pose.pelvis[1]) - viewTop;
    jx = px;
    jy = sheetY(pose.chest[1]) - viewTop;
    camXY = [ox + pose.cam[0] * k, sheetY(pose.cam[1]) - viewTop];
    const S = fig.width / dpr;
    const left = Math.round((px - S / 2) * dpr) / dpr;
    const topPx = Math.round((py - S * 0.58) * dpr) / dpr;
    fig.style.transform = `translate3d(${left}px,${topPx}px,0)`;
    fig.style.visibility = m.shown ? 'visible' : 'hidden';
    if (!m.shown) return;
    const far = m.hold.newel !== undefined && pose.pelvis[2] > 0.04 ? m.hold.newel : null;
    const key = [pose.pelvis, pose.ankleL, pose.ankleR, pose.toeL, pose.toeR, pose.haL, pose.haR, pose.head, pose.hf, pose.cam, pose.chest, pose.shL].map((v) => `${v[0].toFixed(4)},${v[1].toFixed(4)},${v[2].toFixed(3)}`).join(';') + `|${pose.flash.toFixed(2)}|${far}|${left - px}|${topPx - py}|${k}`;
    if (key === lastPoseKey) return;
    lastPoseKey = key;
    const ctx = fig.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, fig.width, fig.height);
    const view = { k: k * dpr, ox: (ox - left) * dpr, oy: (sheetY(0) - viewTop - topPx) * dpr, dpr };
    drawJack(ctx, pose, view);
    if (far !== null) {
      ctx.setTransform(k * dpr, 0, 0, -k * dpr, view.ox, view.oy);
      paintNewel(ctx, far, pose.pelvis[1] - 1.3, pose.pelvis[1] + 1.25, 1 / k);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  function drawLive(m: Moment) {
    const ctx = live.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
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
        let x = ox + (r.x0 + dx * t + (-dy / L) * wob) * k;
        let y = sheetY(r.y0 + dy * t + (dx / L) * wob) - viewTop;
        if (y < -4 || y > H + 4) continue;
        // no mote crosses the title's words
        if (titleBox && x > titleBox[0] && x < titleBox[2] && y > titleBox[1] && y < titleBox[3]) continue;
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
        ctx.arc(x, y, d.size, 0, 7);
        ctx.fill();
      }
    }
    // the photograph beside him, on a hairline from the camera
    for (const [name, el] of photos) {
      // only while he is in the window himself
      const on = m.photo && m.photo.name === name && jShown && jy > 20 && jy < H - 10 ? m.photo.k : 0;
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
      if (titleBox && x < titleBox[2] + 14 && x + w > titleBox[0] && y < titleBox[3] && y + h > titleBox[1]) {
        x = titleBox[2] + 14;
        y = camXY[1] - h - 2.1 * k;
      }
      x = clamp(x, Math.min(300, W * 0.15) + 12, W - w - 14);
      y = clamp(y, 14, H - h - 14);
      el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
      el.style.visibility = 'visible';
      el.style.opacity = on.toFixed(3);
      const cx = leftSide ? x + w : x;
      const cy = y + h;
      ctx.strokeStyle = `rgba(236,226,206,${(0.85 * on).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(camXY[0] + (leftSide ? -6 : 6), camXY[1] - 4);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    // at the window's edge when he is above or below it
    const above = jShown && jy < -8;
    const below = jShown && jy > H + 46;
    for (const [name, el] of markers) {
      const on = (name === 'up' && above) || (name === 'down' && below);
      el.style.visibility = on ? 'visible' : 'hidden';
      if (!on) continue;
      const x = clamp(jx, Math.min(300, W * 0.15) + 30, W - 30);
      const w = el.offsetWidth;
      el.style.left = `${Math.round(clamp(x + 16, 0, W - w - 12))}px`;
      el.style.top = name === 'up' ? '14px' : '';
      el.style.bottom = name === 'down' ? '14px' : '';
      const yy = name === 'up' ? 22 : H - 22;
      const s = name === 'up' ? -1 : 1;
      ctx.strokeStyle = 'rgba(236,226,206,0.9)';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 6, yy - s * 3);
      ctx.lineTo(x, yy + s * 3);
      ctx.lineTo(x + 6, yy - s * 3);
      ctx.stroke();
    }
  }

  function frame() {
    if (!W || !H) return;
    place();
    ensureTiles();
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

  // ---- he is in the window when the scene is ----
  /** Whether at clock t he stands in the part of the window that is open to view. */
  function inView(t: number): boolean {
    const m = moment(t);
    if (!m.shown) return false;
    const open = o.open ? o.open() : { top: 0, bottom: H };
    const x = ox + m.base.pelvis[0] * k;
    const y = sheetY(m.base.pelvis[1]) - viewTop;
    return x > Math.min(300, W * 0.15) + 1.2 * k && x < W - 0.6 * k && y - 1.05 * k > open.top + 8 && y + 1.0 * k < open.bottom - 8;
  }
  /**
   * The scene has come on screen from off it: if he would be outside the part of the drawing in view, his clock goes
   * to the nearest moment of the climb at which he is in it, both feet on their treads (before anything of the
   * scene is seen; never while he is).
   */
  function bringIntoView() {
    if (pinned || still || !W || !H) return;
    place();
    if (inView(clock)) return;
    let best = -1;
    let bestD = Infinity;
    // (a stop where he photographs counts as nearer than its time says: it is the better thing to arrive on)
    const tryAt = (t: number, weight = 1) => {
      const d0 = Math.abs(t - clock);
      const d = Math.min(d0, loop - d0) * weight;
      if (d < bestD && inView(t)) {
        bestD = d;
        best = t;
      }
    };
    for (const c of clips) {
      if (c.kind === 'walk') for (let i = 0; i < c.T.length - 1; i++) tryAt(c.start + c.T[i]);
      else if (c.name !== 'away') tryAt(c.start, 0.15);
    }
    if (best < 0) return;
    clock = best;
    hurry = null;
    hurryQueued = false;
    hurryK = 0;
    inter = null;
  }

  let raf = 0;
  let lastNow = 0;
  let skip = false;
  let wasActive = false;
  function tick(now: number) {
    raf = 0;
    if (!isActive()) {
      lastNow = 0;
      wasActive = false;
      return;
    }
    if (!wasActive) {
      wasActive = true;
      bringIntoView();
    }
    // his clock waits while another scene is the one moving: the drawing is placed and no loop runs
    const running = o.run ? o.run() : true;
    const dt = lastNow && running ? Math.min(0.1, (now - lastNow) / 1000) : 0;
    if (lastNow && running && o.reportFrames) gov.frame(now - lastNow, now);
    lastNow = running ? now : 0;
    const wasStill = still;
    still = reduce || gov.tier >= 4;
    if (still && !wasStill && !pinned) clock = STILL_T;
    advance(dt);
    skip = gov.tier >= 3 && running ? !skip : false;
    if (!skip || lastP !== clamp(o.progress())) frame();
    else place();
    if (running) raf = requestAnimationFrame(tick);
  }
  function kick() {
    if (!raf) raf = requestAnimationFrame(tick);
  }
  let warmRaf = 0;
  let flingT = 0;
  let flingV = 0;
  let flung = false;
  let flingEnd = 0;
  function warm() {
    warmRaf = 0;
    if (isActive() || !o.near?.() || !W || !H) return;
    place();
    const a = Math.floor(viewTop / TILE);
    const b = Math.floor((viewTop + H - 1) / TILE);
    for (let i = a; i <= b; i++) {
      if (tiles[i] && !tiles[i].done) {
        paintTile(i);
        warmRaf = requestAnimationFrame(warm);
        return;
      }
    }
    sunFor(clock);
  }
  let lastSY = window.scrollY;
  let lastST = 0;
  const onScroll = () => {
    // a fling is a scroll faster than two and a half windows a second
    const tNow = performance.now();
    const sy = window.scrollY;
    if (!lastST || tNow - lastST >= 200) flung = false; // a new burst of scrolling
    else if (H && Math.abs(sy - lastSY) / Math.max(1, tNow - lastST) > 0.0025 * H) flung = true;
    lastSY = sy;
    lastST = tNow;
    if (!isActive()) {
      // gone from the screen: the next arrival is a new one
      wasActive = false;
      if (!warmRaf && o.near?.()) warmRaf = requestAnimationFrame(warm);
      return;
    }
    if (wasActive) {
      place();
      // a fling: the page is going faster than two and a half windows a second, or the view has gone more than half
      // a window in a quarter of a second, and he is out of it. He is put in it again (he is not seen, so nothing
      // jumps); at a reading pace he walks out and the edge marker says where
      const now = tNow;
      if (now - flingT > 250) {
        flingT = now;
        flingV = viewTop;
      } else if (Math.abs(viewTop - flingV) > 0.5 * H) {
        flung = true;
        if (!inView(clock)) bringIntoView();
        flingV = viewTop;
      }
      // and once more where the fling lands
      clearTimeout(flingEnd);
      flingEnd = window.setTimeout(() => {
        if (flung && isActive() && !inView(clock)) {
          bringIntoView();
          frame();
        }
        flung = false;
      }, 140);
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
  const near = (p: [number, number]) => jShown && Math.hypot(p[0] - jx, p[1] - (jy + 0.25 * k)) < Math.max(40, 1.25 * k);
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
    frame();
    kick();
  }

  return {
    relayout: onResize,
    destroy() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(warmRaf);
      clearTimeout(flingEnd);
      io?.disconnect();
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      ptr.removeEventListener('pointermove', onMove as EventListener);
      (ptr === window ? document.documentElement : ptr).removeEventListener('pointerleave', onLeave);
      ptr.removeEventListener('click', onClick as EventListener);
      sheet.remove();
      live.remove();
      fig.remove();
    },
    state() {
      const m = moment(clock);
      return { t: clock, loop, clip: clipAt(clock).name, x: jx, y: jy, visible: jShown, act: inter ? `${inter.type}:${inter.phase}:${inter.tau.toFixed(2)}` : null, hurry: !!hurry, steps: m.hold.n, tiles: tiles.filter((t) => t.done).length, sun: sunWords, follow: clamp(1 - (sheetY(m.base.pelvis[1]) - H * 0.6) / (sheetH - H)), looping: raf !== 0, k, tall: 1.83 * k, canvasMp: [...host.querySelectorAll('canvas')].filter((c) => c.width > 0).map((c) => +((c.width * c.height) / 1e6).toFixed(2)) };
    },
    frame,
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
      frame();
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
 *   -0.6          the strips the drawing opens on are painted, one a frame, while nothing of it shows
 *   0.4 to 0.9    the section comes up through the dark it shares with the light inside the dome, under the last
 *                 row of photographs: one picture is laid over the other, and at the half the moving passes from
 *                 the dust to him (until then he stands on his treads; after it the dust waits and the shafts'
 *                 ground is put away once it is covered)
 *   0.81 to 0.87  the title, on the drum's far wall under its windows; it rides the drawing down and out
 *   1.0 to 3.1    the view goes up the drawing, 2.56 windows of it in 2.1 of the page
 *   3.1 to 3.6    the same crossing back to the light inside the dome, which is moving again from the half
 *   3.7           the dust begins to slow for 21 April, as before (the label is a third of a screen under the foot)
 * He walks on his own clock whenever the section is the one moving. Nothing here runs outside 0.4 to 3.6.
 */
export const CLIMB_SCREENS = 4.05;
const U_IN: [number, number] = [0.4, 0.9];
const U_PAN: [number, number] = [1.0, 3.1];
const U_OUT: [number, number] = [3.1, 3.6];
const U_TITLE: [number, number] = [0.81, 0.87];

export function climbGround(ctx: LightContext): LightHandle {
  const slot = ctx.room.querySelector<HTMLElement>('[data-hc-climb]');
  if (!slot) return { relayout() {}, destroy() {} };
  const title = slot.querySelector<HTMLElement>('[data-climb-title]');
  // the photographs he takes and the edge markers are the page's; they are placed in the scene's own box
  for (const el of slot.querySelectorAll<HTMLElement>('[data-climb-photo], [data-climb-marker]')) ctx.host.appendChild(el);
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
    if (c === shown) return;
    shown = c;
    ctx.host.style.visibility = c > 0 ? 'visible' : 'hidden';
    ctx.host.style.opacity = c >= 1 ? '1' : c.toFixed(3);
    // the light inside the dome waits while this is the scene that moves (_shafts.ts reads it), and is put away
    // while it is wholly covered
    ctx.room.toggleAttribute('data-hc-climb', c >= 0.5);
    if (under) under.style.visibility = c >= 1 ? 'hidden' : '';
    if (title) title.style.pointerEvents = 'none';
  };
  read();
  const h = mountClimb(ctx.host, {
    progress: () => clamp((u() - U_PAN[0]) / (U_PAN[1] - U_PAN[0])),
    active: () => cover() > 0,
    run: () => cover() >= 0.5,
    near: () => {
      const s = u();
      return s > -0.6 && s < CLIMB_SCREENS + 0.6;
    },
    title,
    titleShow: () => ss(U_TITLE[0], U_TITLE[1], u()),
    open: () => ({ top: Math.max(0, geo.top - window.scrollY), bottom: geo.vh }),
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
      // the drawing is laid out again only for a new window (its strips are costly); a photograph arriving above
      // moves the track, and a scroll places everything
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
