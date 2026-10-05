// The fire at the ranch (Wyoming room, study): the evening's stone fire ring as a pen drawing that draws itself in
// the room's hand, and then lives: the flames move as pen strokes, sparks rise from them on the evening's modelled
// wind and go out as they climb into the dusk, and a click on the fire stokes it.
//
// The drawing's strokes are made by pipeline/wyoming_fire.py (how the scene is built is told there):
// records/generated/wyoming/fire-pen.json carries the sheet, the two inks, the pens and the fire's own geometry
// (where the flames root, the coals, the brand, the rim a click stokes); fire-pen.bin every stroke in drawing order.
// The flames, the sparks and the fire's light are made here, each frame.
//
// The wind. The room's record of the week (photography/wyoming/_weather.json: ERA5 reanalysis through Open-Meteo,
// modelled, hourly) read at 7:32 p.m. on 10 August 2025, the minute of the branding frames (DSC_8480 to 8490,
// corrected camera clock), between its 7 and 8 p.m. hours: about 6.4 km/h (4 mph) from 306 degrees, the northwest.
// The drawing faces west, as the room's drawing of the range does, so that wind crosses it from right to left and a
// little towards the eye. Its speed at 10 m is taken down under the trees (SHELTER, more of it higher up), and it
// leans the flames (its speed against the flames' own rise) and carries the sparks; gusts are a slow wander about it.
//
// What is on screen, bottom to top (markup in _WyomingFire.astro):
//   1. one 2D canvas, the sheet: the drawing in the bone ink and the lights' warm ink, laid once and never again
//      (while it draws, each stroke is laid as far as the pen has come, a piece a frame)
//   2. one 2D canvas, the fire: the column over the ring, from the ring's front up most of the way to the band's
//      top. Cleared and drawn every frame while on screen: the firelight's strokes (on the inside of the far wall,
//      the rim, the logs, the coals, the benches' fronts) as bright as the fire is, the brand on the iron's head,
//      the flames, and the sparks.
//   3. the words: "Click the fire" and the sentence about the wind (a draft for Jack)
// Both canvases are at the screen's own resolution or under it, at most MAX_MP each.
//
// The drawing: when the sheet is START or more on screen the first time, it draws on its own clock over DRAW_S
// seconds: the ring's stones (the front left to right, then the rim behind), the inner wall and the bed, the logs
// and the iron, the benches, the trunks from the foot up, the lights along their wire, the ground last, spreading
// out from the ring. The fire is lit as the logs go down and is burning by the time the benches are drawn; the
// sparks start then. If the band leaves the screen before the drawing is finished, the rest is laid at once.
// Then it lives on its own clock while it is on screen, and does nothing off screen or while the page is hidden.
// Scroll only decides whether it is on screen.
//
// The fire never repeats: every flame is born, licks and dies on its own random span, its waves are sums of
// unrelated frequencies, and the sparks are born at random. A click (or a tap) on the fire stokes it: the flames
// jump and a burst of sparks goes up; that is the only thing that answers the pointer.
//
// Still for reduced motion and below 960 px: the finished drawing with the flames as they stand at one moment, no
// sparks, no clock.
// Debug: ?fire=<0..1> pins the drawing's progress (the fire burns as it would at that moment); ?fire=done the
// finished drawing, burning; ?fire=stoke the finished drawing, stoked as soon as it is on screen and every
// STOKE_EVERY s after; ?fireperf keeps frame times (state()), ?fireseed=<n> another random start.
import record from '../../atmosphere/records/generated/wyoming/fire-pen.json';
import binUrl from '../../atmosphere/records/generated/wyoming/fire-pen.bin?url';
import weather from '../photography/wyoming/_weather.json';

export const FIRE_PEN = {
  w: record.sheet.w,
  h: record.sheet.h,
  refCol: record.sheet.ref_col,
  bone: record.ink.bone,
  fire: record.ink.fire,
} as const;

/** The drawing's time, seconds. */
export const DRAW_S = 9;
const TAIL = 0.5;
const START = 0.55; // the share of the sheet on screen at which the drawing begins
const SPEED = 240; // CSS px a second: the pen along a stroke
const MIN_S = 0.1;
const MAX_S = 0.8;
const WHOLE_PX = 5; // strokes shorter than this (CSS px) are set down whole
const MAX_MP = 2.5;
const MIN_DEV = 0.7; // no pen thinner than this many device px
const CHUNK = 2500; // strokes laid a frame when laid at once
const IGNITE: [number, number] = [0.36, 0.56]; // shares of the drawing: the fire is lit, and is burning
const SPARKS_FROM = 0.5;
const STOKE_EVERY = 4;
/** Shares of the band's height from its top: the sparks are gone by SPARK_GONE, at full strength below SPARK_FULL. */
const SPARK_GONE = 0.17;
const SPARK_FULL = 0.42;
const TRAIL = 17; // sheet px: a spark is a stroke about this long, curving with its path
/** The words' column at the band's left (CSS px), kept clear of the drawing. */
export const WORDS_W = 300;
/** The band's height, as a share of the viewport's height (the drawing in its lower part, the sparks' climb above). */
export const BAND_VH = 92;

// --- the wind, from the room's record --------------------------------------------------------------------------
interface WeatherHour {
  t: string;
  tempC: number;
  windKph: number;
  windDir: number;
}
const HOURS = (weather as { hours: WeatherHour[] }).hours;
/** The branding frames' minute, local (Mountain Daylight Time): DSC_8480 at 19:31:44, DSC_8490 at 19:32:34. */
export const WIND_AT = '2025-08-10T19:32';
function windAt(local: string) {
  const [d, hm] = local.split('T');
  const [h, m] = hm.split(':').map(Number);
  const key = (hh: number) => `${d}T${String(hh).padStart(2, '0')}`;
  const a = HOURS.find((x) => x.t.startsWith(key(h)))!;
  const b = HOURS.find((x) => x.t.startsWith(key(h + 1))) ?? a;
  const f = m / 60;
  // interpolate the wind as a vector (direction is circular)
  const vec = (x: WeatherHour) => {
    const r = (x.windDir * Math.PI) / 180;
    return [x.windKph * Math.sin(r), x.windKph * Math.cos(r)];
  };
  const [ax, ay] = vec(a);
  const [bx, by] = vec(b);
  const vx = ax + (bx - ax) * f;
  const vy = ay + (by - ay) * f;
  const kph = Math.hypot(vx, vy);
  const from = ((Math.atan2(vx, vy) * 180) / Math.PI + 360) % 360;
  return { kph, mph: kph / 1.609344, from, tempF: (a.tempC + (b.tempC - a.tempC) * f) * 1.8 + 32 };
}
export const WIND = windAt(WIND_AT);
/** "northwest" and the like, for the page. */
export function compass(deg: number): string {
  const names = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  return names[Math.round(deg / 45) % 8];
}
/** The draft sentence for the page (Jack has not approved it). */
export function windSentence(): string {
  return `The fire ring at the ranch, drawn in code from my photographs of the branding. The flames lean and the sparks drift on the wind modelled for 7:30 p.m. on August 10, 2025: about ${Math.round(WIND.mph)} mph from the ${compass(WIND.from)}.`;
}
const FACING = 270; // the drawing faces west
const toward = ((WIND.from + 180) * Math.PI) / 180; // where the air goes
const facing = (FACING * Math.PI) / 180;
/** The wind's part across the drawing, m/s: positive to the right (the right of a westward look is north). */
const rightBearing = facing + Math.PI / 2;
const ACROSS = (WIND.kph / 3.6) * (Math.sin(toward) * Math.sin(rightBearing) + Math.cos(toward) * Math.cos(rightBearing));
/** Under the trees: the share of the 10 m wind at the flames, and at the sparks' highest. */
const SHELTER: [number, number] = [0.35, 0.6];
const FLAME_RISE = 2.2; // m/s: the flames' own rise, against which the wind leans them

// --- strokes ---------------------------------------------------------------------------------------------------
const KINDS = record.kinds as string[];
const INKS = record.inks as string[];
const PENS = record.pens as number[];
const [WQ0, WQ1] = record.weight_q as [number, number];
const LIGHT = KINDS.indexOf('light');

interface Strokes {
  n: number;
  kind: Uint8Array;
  wq: Uint8Array;
  band: Uint8Array;
  t0: Float32Array;
  off: Uint32Array;
  len: Float32Array;
  xy: Float32Array;
  cum: Float32Array;
  x0: Float32Array;
  y0: Float32Array;
  x1: Float32Array;
  y1: Float32Array;
}

function parse(buf: ArrayBuffer): Strokes {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const k = 1 / record.sheet.unit;
  let n = 0;
  let pts = 0;
  for (let o = 0; o + 10 <= u8.length; ) {
    const np = u8[o + 3];
    n++;
    pts += np;
    o += 10 + (np - 1) * 2;
  }
  const s: Strokes = {
    n,
    kind: new Uint8Array(n),
    wq: new Uint8Array(n),
    band: new Uint8Array(n),
    t0: new Float32Array(n),
    off: new Uint32Array(n + 1),
    len: new Float32Array(n),
    xy: new Float32Array(pts * 2),
    cum: new Float32Array(pts),
    x0: new Float32Array(n),
    y0: new Float32Array(n),
    x1: new Float32Array(n),
    y1: new Float32Array(n),
  };
  let p = 0;
  let i = 0;
  for (let o = 0; o + 10 <= u8.length; i++) {
    s.kind[i] = u8[o];
    s.wq[i] = u8[o + 1];
    s.band[i] = u8[o + 2];
    const np = u8[o + 3];
    s.t0[i] = dv.getUint16(o + 4, true) / 65535;
    let x = dv.getUint16(o + 6, true);
    let y = dv.getUint16(o + 8, true);
    o += 10;
    s.off[i] = p;
    let px = x * k;
    let py = y * k;
    s.xy[p * 2] = px;
    s.xy[p * 2 + 1] = py;
    s.cum[p] = 0;
    let bx0 = px;
    let by0 = py;
    let bx1 = px;
    let by1 = py;
    let l = 0;
    p++;
    for (let j = 1; j < np; j++, p++, o += 2) {
      x += dv.getInt8(o);
      y += dv.getInt8(o + 1);
      const qx = x * k;
      const qy = y * k;
      l += Math.hypot(qx - px, qy - py);
      px = qx;
      py = qy;
      s.xy[p * 2] = qx;
      s.xy[p * 2 + 1] = qy;
      s.cum[p] = l;
      if (qx < bx0) bx0 = qx;
      if (qx > bx1) bx1 = qx;
      if (qy < by0) by0 = qy;
      if (qy > by1) by1 = qy;
    }
    s.len[i] = l;
    s.x0[i] = bx0;
    s.y0[i] = by0;
    s.x1[i] = bx1;
    s.y1[i] = by1;
  }
  s.off[n] = p;
  return s;
}

// --- a small seeded random and a smooth wander -----------------------------------------------------------------
function rand(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A smooth wander in -1..1 made of three unrelated sines: it never repeats in any span a visitor could watch. */
function wander(r: () => number, f = 1) {
  const fr = [0.31 + r() * 0.2, 0.83 + r() * 0.4, 1.97 + r() * 0.9].map((x) => x * f);
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28];
  return (t: number) => (Math.sin(t * fr[0] + ph[0]) * 0.5 + Math.sin(t * fr[1] + ph[1]) * 0.32 + Math.sin(t * fr[2] + ph[2]) * 0.18);
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.trim();
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export interface FireOptions {
  /** start with the clock held (a room that gives one heavy canvas the frames at a time) */
  paused?: boolean;
}
export interface FireHandle {
  destroy(): void;
  pause(on: boolean): void;
  /** Stoke the fire, as a click on it does. */
  stoke(): void;
  state(): Record<string, number | string | boolean>;
}

interface Tongue {
  base: number; // index into BASES
  dx: number; // offset from the base, sheet px
  born: number;
  life: number;
  h: number; // its full height, m
  w: number; // its half width at the widest, m
  wave: (t: number) => number;
  wave2: (t: number) => number;
  k: number; // the wave's number along the tongue
  om: number; // and its speed up it
  strands: number;
  lick: number; // when it last threw a lick off its tip
}
interface Lick {
  x: number;
  y: number;
  born: number;
  life: number;
  h: number;
  lean: number;
}
interface Spark {
  x: number; // sheet px
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  rise: number; // terminal rise, sheet px/s
  curl: number; // the radius of its little loops, px (0: none)
  om: number;
  ph: number;
  tw: (t: number) => number;
  hist: Float32Array; // the trail: x, y pairs, newest first
  hn: number;
}

const BASES = record.fire.bases as [number, number, number, number][];
const RIM = record.fire.rim as [number, number][];
const BRAND = record.fire.brand as { brand: [number, number][][] };
const FRONT = record.fire.front as [number, number][];
/** Above the near wall's top edge (sheet px): the flames and the brand stand behind the wall, so they are cut there. */
const behindWall = (() => {
  if (typeof Path2D === 'undefined') return null;
  const p = new Path2D();
  p.moveTo(-4000, -4000);
  p.lineTo(-4000, FRONT[0][1]);
  for (const [x, y] of FRONT) p.lineTo(x, y);
  p.lineTo(8000, FRONT[FRONT.length - 1][1]);
  p.lineTo(8000, -4000);
  p.closePath();
  return p;
})();
const PX_M = record.fire.px_per_m as number;
const [FX, FY] = record.fire.fire_xy as [number, number];

export function mount(el: HTMLElement, options: FireOptions = {}): FireHandle {
  const stage = el.querySelector<HTMLElement>('[data-fire-stage]')!;
  const sheetC = el.querySelector<HTMLCanvasElement>('[data-fire-sheet]')!;
  const liveC = el.querySelector<HTMLCanvasElement>('[data-fire-live]')!;
  const q = new URLSearchParams(location.search);
  const dbg = q.get('fire');
  const pinDone = dbg === 'done' || dbg === 'stoke';
  const pinStoke = dbg === 'stoke';
  const pin = dbg !== null && !pinDone && dbg !== '' && Number.isFinite(Number(dbg)) ? Math.min(1, Math.max(0, Number(dbg))) : null;
  const perf = q.has('fireperf');
  const R = rand(Number(q.get('fireseed')) || 20250810);

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  const still = () => reduce.matches || narrow.matches;
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };
  const sctx = sheetC.getContext('2d')!;
  const lctx = liveC.getContext('2d')!;
  const boneRgb = hexRgb(getComputedStyle(el).getPropertyValue('--fire-bone') || FIRE_PEN.bone);
  const fireRgb = hexRgb(getComputedStyle(el).getPropertyValue('--fire-ink') || FIRE_PEN.fire);
  const col = (c: [number, number, number], a: number) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a.toFixed(3)})`;
  const BONE = col(boneRgb, 1);
  const FIRE = col(fireRgb, 1);

  let S: Strokes | null = null;
  let loading = false;
  let dead = false;
  let phase: 'idle' | 'drawing' | 'laying' | 'done' = 'idle';
  let visible = false;
  let held = false;
  let paused = !!options.paused;
  let raf = 0;
  let last = 0;
  let clock = 0; // the drawing's clock, s (DRAW_S when drawn)
  let life = 0; // the fire's clock, s: runs whenever the band is on screen and the fire is lit
  let stoked = -99; // when it was last stoked (life s)
  let nextStoke = 0;

  // --- layout ---------------------------------------------------------------------------------------------------
  /** CSS px a sheet px, the sheet's left and top in the stage, the fire canvas's box (stage CSS px) */
  let k = 1;
  let sheetL = 0;
  let sheetT = 0;
  let stageW = 0;
  let stageH = 0;
  let sdpr = 1;
  let ldpr = 1;
  let box = { x: 0, y: 0, w: 0, h: 0 };
  const layout = () => {
    const r = stage.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    stageW = r.width;
    stageH = r.height;
    const wide = !narrow.matches;
    const wordsW = wide ? WORDS_W : 0;
    k = Math.min((stageH * 0.68) / FIRE_PEN.h, (stageW - wordsW) / FIRE_PEN.w, stageW / FIRE_PEN.refCol);
    if (!wide) k = Math.min((stageH * 0.8) / FIRE_PEN.h, stageW / FIRE_PEN.w);
    const sw = FIRE_PEN.w * k;
    const sh = FIRE_PEN.h * k;
    sheetL = wordsW + (stageW - wordsW - sw) * 0.5;
    sheetT = stageH - sh;
    // the fire's column: wider to the left (the wind carries the sparks that way), from high in the band to the
    // sheet's foot
    const fx = sheetL + FX * k;
    const lw = Math.min(stageW, 820 * k);
    const x0 = Math.max(0, fx - lw * 0.62);
    const x1 = Math.min(stageW, fx + lw * 0.38);
    const y0 = Math.round(stageH * 0.12);
    box = { x: Math.round(x0), y: y0, w: Math.round(x1 - x0), h: Math.round(stageH - y0) };
    const real = Math.min(3, window.devicePixelRatio || 1);
    sdpr = Math.min(real, Math.sqrt((MAX_MP * 1e6) / Math.max(1, sw * sh)));
    ldpr = Math.min(real, Math.sqrt((MAX_MP * 1e6) / Math.max(1, box.w * box.h)));
    const W = Math.round(sw * sdpr);
    const H = Math.round(sh * sdpr);
    Object.assign(sheetC.style, { left: `${sheetL}px`, top: `${sheetT}px`, width: `${sw}px`, height: `${sh}px` });
    Object.assign(liveC.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    el.style.setProperty('--fire-sheet-left', `${sheetL}px`);
    el.style.setProperty('--fire-sheet-h', `${sh}px`);
    const LW = Math.round(box.w * ldpr);
    const LH = Math.round(box.h * ldpr);
    let changed = false;
    if (sheetC.width !== W || sheetC.height !== H) {
      sheetC.width = W;
      sheetC.height = H;
      changed = true;
    }
    if (liveC.width !== LW || liveC.height !== LH) {
      liveC.width = LW;
      liveC.height = LH;
    }
    return changed;
  };

  // --- the sheet: strokes, laid in pieces as the pen goes -------------------------------------------------------
  let s0 = new Float32Array(0);
  let du = new Float32Array(0);
  let done = new Float32Array(0); // how far along each stroke is laid (0..1)
  let order: Int32Array = new Int32Array(0); // sheet strokes by start time
  let lightIdx: Int32Array = new Int32Array(0); // firelight strokes drawn on the fire canvas
  let nextIdx = 0;
  const active: number[] = [];
  let laidCount = 0;
  const penOf = (i: number) => {
    const s = S!;
    const css = PENS[s.kind[i]] * (WQ0 + WQ1 * s.wq[i]) * k;
    return Math.max(css * sdpr, MIN_DEV) / (k * sdpr); // in sheet px
  };
  const inkOf = (i: number) => (INKS[S!.kind[i]] === 'fire' ? FIRE : BONE);
  const schedule = () => {
    const s = S!;
    s0 = new Float32Array(s.n);
    du = new Float32Array(s.n);
    done = new Float32Array(s.n);
    const sheetList: number[] = [];
    const lights: number[] = [];
    // the fire canvas's box in sheet px: firelight strokes inside it live there; the rest are laid on the sheet
    const bx0 = (box.x - sheetL) / k;
    const by0 = (box.y - sheetT) / k;
    const bx1 = bx0 + box.w / k;
    const by1 = by0 + box.h / k;
    for (let i = 0; i < s.n; i++) {
      s0[i] = s.t0[i] * (DRAW_S - TAIL);
      const L = s.len[i] * k;
      du[i] = L < WHOLE_PX ? 0 : Math.min(MAX_S, Math.max(MIN_S, L / SPEED));
      if (s0[i] + du[i] > DRAW_S) du[i] = Math.max(0, DRAW_S - s0[i]);
      if (s.kind[i] === LIGHT && s.x0[i] >= bx0 && s.x1[i] <= bx1 && s.y0[i] >= by0 && s.y1[i] <= by1) lights.push(i);
      else sheetList.push(i);
    }
    sheetList.sort((a, b) => s0[a] - s0[b]);
    order = Int32Array.from(sheetList);
    lightIdx = Int32Array.from(lights);
    nextIdx = 0;
    active.length = 0;
    laidCount = 0;
  };
  const prepSheet = () => {
    sctx.setTransform(k * sdpr, 0, 0, k * sdpr, 0, 0);
    sctx.lineCap = 'round';
    sctx.lineJoin = 'round';
  };
  /** Lay stroke i from share a to share b of its length (into the current path). */
  const piece = (ctx: CanvasRenderingContext2D, i: number, a: number, b: number) => {
    const s = S!;
    const p0 = s.off[i];
    const p1 = s.off[i + 1];
    const L = s.len[i];
    const from = a * L;
    const to = b * L;
    let p = p0;
    while (p + 1 < p1 && s.cum[p + 1] <= from) p++;
    const at = (q: number, d: number) => {
      const c0 = s.cum[q];
      const c1 = s.cum[q + 1];
      const t = c1 > c0 ? (d - c0) / (c1 - c0) : 0;
      return [s.xy[q * 2] + (s.xy[q * 2 + 2] - s.xy[q * 2]) * t, s.xy[q * 2 + 1] + (s.xy[q * 2 + 3] - s.xy[q * 2 + 1]) * t];
    };
    if (p + 1 >= p1) {
      ctx.moveTo(s.xy[p * 2], s.xy[p * 2 + 1]);
      ctx.lineTo(s.xy[p * 2] + 0.01, s.xy[p * 2 + 1]);
      return;
    }
    const [sx, sy] = at(p, from);
    ctx.moveTo(sx, sy);
    p++;
    while (p < p1 && s.cum[p] < to) {
      ctx.lineTo(s.xy[p * 2], s.xy[p * 2 + 1]);
      p++;
    }
    if (p < p1) {
      const [ex, ey] = at(p - 1, to);
      ctx.lineTo(ex, ey);
    } else if (L === 0) ctx.lineTo(sx + 0.01, sy);
  };
  const strokeOne = (i: number, a: number, b: number) => {
    const s = S!;
    sctx.beginPath();
    piece(sctx, i, a, b);
    if (s.kind[i] === LIGHT) {
      // a firelight stroke outside the fire's column: laid on the sheet at the fire's middle strength
      sctx.strokeStyle = col(fireRgb, [0.62, 0.45, 0.32][s.band[i]] ?? 0.4);
    } else sctx.strokeStyle = inkOf(i);
    sctx.lineWidth = penOf(i);
    sctx.stroke();
  };
  const stepSheet = () => {
    prepSheet();
    while (nextIdx < order.length && s0[order[nextIdx]] <= clock) {
      active.push(order[nextIdx]);
      nextIdx++;
    }
    for (let j = active.length - 1; j >= 0; j--) {
      const i = active[j];
      const f = du[i] > 0 ? Math.min(1, (clock - s0[i]) / du[i]) : 1;
      const e = 1 - (1 - f) * (1 - f);
      if (e > done[i]) {
        strokeOne(i, done[i], e);
        done[i] = e;
      }
      if (f >= 1) {
        laidCount++;
        active[j] = active[active.length - 1];
        active.pop();
      }
    }
  };
  /** Lay everything up to share `upto` of the drawing (null: all), CHUNK strokes a frame. */
  let lay: { j: number; upto: number | null; then: () => void } | null = null;
  const layStep = () => {
    if (!lay || !S) return;
    prepSheet();
    let budget = CHUNK;
    const upto = lay.upto === null ? Infinity : lay.upto * DRAW_S;
    for (; lay.j < order.length && budget > 0; lay.j++, budget--) {
      const i = order[lay.j];
      if (done[i] >= 1) continue;
      const f = upto === Infinity ? 1 : du[i] > 0 ? Math.min(1, (upto - s0[i]) / du[i]) : upto >= s0[i] ? 1 : 0;
      if (f <= 0) continue;
      const e = 1 - (1 - f) * (1 - f);
      if (e > done[i]) {
        strokeOne(i, done[i], e);
        done[i] = e;
      }
    }
    if (lay.j >= order.length) {
      const then = lay.then;
      lay = null;
      then();
    }
  };

  // --- the fire: level, flames, sparks, light --------------------------------------------------------------------
  const levelWander = wander(R, 0.7);
  const gust = wander(R, 0.45);
  /** How lit the fire is at the drawing's clock: 0 unlit, 1 burning. */
  const lit = () => {
    const p = clock / DRAW_S;
    return Math.min(1, Math.max(0, (p - IGNITE[0]) / (IGNITE[1] - IGNITE[0])));
  };
  /** The fire's strength now: about 1 at rest, more just after a stoke. */
  const level = () => {
    const st = life - stoked;
    const boost = st >= 0 ? 1.5 * Math.exp(-st / 1.6) * Math.min(1, st / 0.12) : 0;
    return lit() * (1 + 0.1 * levelWander(life) + boost);
  };
  /** The wind across the drawing at a height above the fire (m), m/s; with its gusts. */
  const windAt_ = (hm: number) => {
    const sh = SHELTER[0] + (SHELTER[1] - SHELTER[0]) * Math.min(1, Math.max(0, hm / 6));
    return ACROSS * sh * (1 + 0.45 * gust(life));
  };

  const tongues: Tongue[] = [];
  const licks: Lick[] = [];
  const sparks: Spark[] = [];
  // the brand stands on the coals clear of the flames: no flame roots right under it
const brandXY = (() => {
  const pts = BRAND.brand.flat();
  return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
})();
const hotBases = BASES.map((b, i) => ({ i, w: b[2] })).filter((b) => b.w > 0.12 && Math.hypot(BASES[b.i][0] - brandXY[0], BASES[b.i][1] - brandXY[1]) > 55);
  const pickBase = () => {
    let sum = 0;
    for (const b of hotBases) sum += b.w;
    let x = R() * sum;
    for (const b of hotBases) {
      x -= b.w;
      if (x <= 0) return b.i;
    }
    return hotBases[hotBases.length - 1].i;
  };
  const newTongue = (t: number): Tongue => {
    const b = pickBase();
    const heat = BASES[b][2];
    return {
      base: b,
      dx: (R() - 0.5) * 10,
      born: t,
      life: 0.7 + R() * 1.6,
      h: (0.22 + 0.4 * heat) * (0.6 + 0.6 * R()),
      w: 0.045 + 0.05 * R() * (0.5 + heat),
      wave: wander(R, 3.2),
      wave2: wander(R, 5.5),
      k: 5 + R() * 5,
      om: 9 + R() * 7,
      strands: 3 + Math.floor(R() * 3),
      lick: t,
    };
  };
  const N_TONGUES = 13;
  for (let j = 0; j < N_TONGUES; j++) {
    const tg = newTongue(0);
    tg.born = -R() * tg.life; // a fire already burning: every tongue part way through its span
    tongues.push(tg);
  }

  let sparkDebt = 0;
  const newSpark = (t: number, hot: number) => {
    const b = BASES[pickBase()];
    const up = (PX_M * (0.8 + 1.0 * R())) * (0.8 + 0.35 * hot); // sheet px/s, off the fire
    const sp: Spark = {
      x: b[0] + (R() - 0.5) * 16,
      y: b[1] - 10 - R() * 30,
      vx: (R() - 0.5) * PX_M * 0.5,
      vy: -up,
      born: t,
      life: 4 + R() * 6,
      rise: PX_M * (0.22 + 0.32 * R()),
      curl: R() < 0.75 ? 4 + R() * 10 : 0,
      om: (R() < 0.5 ? -1 : 1) * (3.5 + R() * 4),
      ph: R() * 6.28,
      tw: wander(R, 1.6),
      hist: new Float32Array(48),
      hn: 0,
    };
    sparks.push(sp);
  };

  // the firelight: per band, two sets with their own flicker, so the light is never one block
  const flick = [0, 1, 2, 3, 4, 5].map(() => wander(R, 4.5));
  const BAND_A = [0.95, 0.7, 0.45];

  const drawLight = (lv: number) => {
    const s = S;
    if (!s) return;
    for (let g = 0; g < 6; g++) {
      const band = g >> 1;
      const a = Math.min(1, BAND_A[band] * lv * (0.78 + 0.22 * flick[g](life)) * (band === 0 ? 1 : 0.95));
      if (a <= 0.01) continue;
      lctx.beginPath();
      let any = false;
      for (let j = g & 1; j < lightIdx.length; j += 2) {
        const i = lightIdx[j];
        if (s.band[i] !== band) continue;
        const t0 = s0[i];
        if (clock < t0) continue;
        piece(lctx, i, 0, 1);
        any = true;
      }
      if (!any) continue;
      lctx.strokeStyle = col(fireRgb, a);
      lctx.lineWidth = Math.max(PENS[LIGHT] * 1.0 * k * ldpr, MIN_DEV) / (k * ldpr);
      lctx.stroke();
    }
  };

  const drawBrand = (lv: number) => {
    // the brand, glowing on the iron's head in the coals
    if (clock >= 0.34 * DRAW_S) {
      const glow = Math.min(1, 0.7 + 0.25 * lv + 0.1 * flick[0](life * 0.5));
      lctx.beginPath();
      for (const g of BRAND.brand) {
        lctx.moveTo(g[0][0], g[0][1]);
        for (let j = 1; j < g.length; j++) lctx.lineTo(g[j][0], g[j][1]);
      }
      lctx.strokeStyle = col(fireRgb, glow);
      lctx.lineWidth = Math.max(1.6 * k * ldpr, MIN_DEV) / (k * ldpr);
      lctx.stroke();
    }
  };

  /** One tongue of flame as pen strokes: its edges in the fire's ink, its hot core in the bone ink. */
  const drawTongue = (tg: Tongue, t: number, lv: number, lean: number, fireA: number, coreA: number, w1: number, w2: number) => {
    const age = (t - tg.born) / tg.life;
    if (age < 0 || age > 1) return;
    // a tongue swells, licks and sinks: its envelope over its span
    const env = Math.sin(Math.PI * Math.pow(age, 0.7));
    const b = BASES[tg.base];
    const H = tg.h * PX_M * env * Math.min(2.4, lv) * (0.85 + 0.15 * tg.wave(t));
    if (H < 3) return;
    const W = tg.w * PX_M * (0.7 + 0.3 * env) * (0.8 + 0.25 * Math.min(2, lv));
    const bx = b[0] + tg.dx;
    const by = b[1] + 2;
    const n = 14;
    const pts = (off: number, top: number) => {
      // off: -1..1 across the tongue; top: how far up it reaches (0..1)
      const out: number[] = [];
      for (let j = 0; j <= n; j++) {
        const s = (j / n) * top;
        // the silhouette: widest a quarter up, to a point
        const width = W * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.92 + 0.08)), 0.8) * (1 - s * 0.55);
        const wave = Math.sin(s * tg.k - t * tg.om) * W * 0.55 * s + tg.wave2(t + s * 0.6) * W * 0.35 * s * s;
        const x = bx + off * width + wave + lean * H * Math.pow(s, 1.6);
        const y = by - s * H;
        out.push(x, y);
      }
      return out;
    };
    const line = (p: number[]) => {
      lctx.moveTo(p[0], p[1]);
      for (let j = 2; j < p.length; j += 2) lctx.lineTo(p[j], p[j + 1]);
    };
    // the edges, meeting at the tip
    lctx.beginPath();
    const L = pts(-1, 1);
    const Rt = pts(1, 1);
    lctx.moveTo(L[0], L[1]);
    for (let j = 2; j < L.length; j += 2) lctx.lineTo(L[j], L[j + 1]);
    for (let j = Rt.length - 4; j >= 0; j -= 2) lctx.lineTo(Rt[j], Rt[j + 1]);
    lctx.strokeStyle = col(fireRgb, fireA);
    lctx.lineWidth = w1;
    lctx.stroke();
    // the strands inside, shorter, rising from the base
    lctx.beginPath();
    for (let j = 1; j < tg.strands; j++) {
      const off = -1 + (2 * j) / tg.strands;
      line(pts(off * 0.7, 0.55 + 0.35 * (1 - Math.abs(off))));
    }
    lctx.strokeStyle = col(fireRgb, fireA * 0.9);
    lctx.lineWidth = w2;
    lctx.stroke();
    // the core: one or two short strands low in the tongue, in the pale ink (the flame's hottest is nearly white)
    lctx.beginPath();
    line(pts(-0.15, 0.32));
    if (tg.strands > 3) line(pts(0.2, 0.24));
    lctx.strokeStyle = col(boneRgb, coreA);
    lctx.lineWidth = w2;
    lctx.stroke();
    // now and then the tip tears off: a lick, a short stroke that rises and is gone
    if (age > 0.25 && age < 0.85 && t - tg.lick > 0.35 && R() < 0.05 * lv && licks.length < 12) {
      tg.lick = t;
      const tip = pts(0, 1);
      licks.push({ x: tip[tip.length - 2], y: tip[tip.length - 1] - 2, born: t, life: 0.2 + R() * 0.2, h: H * (0.2 + R() * 0.15), lean });
    }
  };

  const drawFire = (dt: number) => {
    const t = life;
    const lv = level();
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, liveC.width, liveC.height);
    if (!S) return;
    // the fire canvas in sheet px
    const sc = k * ldpr;
    lctx.setTransform(sc, 0, 0, sc, (sheetL - box.x) * ldpr, (sheetT - box.y) * ldpr);
    lctx.lineCap = 'round';
    lctx.lineJoin = 'round';
    drawLight(lv);
    if (lv <= 0.001) return;
    lctx.save();
    if (behindWall) lctx.clip(behindWall);
    // the flames lean with the wind at their height against their own rise
    const lean = Math.max(-0.6, Math.min(0.6, windAt_(0.4) / FLAME_RISE));
    const fireA = Math.min(1, 0.55 + 0.45 * lv);
    const w1 = Math.max(1.35 * k * ldpr, MIN_DEV) / sc;
    const w2 = Math.max(0.8 * k * ldpr, MIN_DEV) / sc;
    // the tongues: each that has run its span is born again somewhere on the logs
    for (let j = 0; j < tongues.length; j++) {
      if ((t - tongues[j].born) / tongues[j].life > 1) tongues[j] = newTongue(t);
      drawTongue(tongues[j], t, lv, lean, fireA, Math.min(0.9, 0.5 + 0.3 * lv), w1, w2);
    }
    // licks
    lctx.beginPath();
    for (let j = licks.length - 1; j >= 0; j--) {
      const lk = licks[j];
      const a = (t - lk.born) / lk.life;
      if (a > 1) {
        licks.splice(j, 1);
        continue;
      }
      const y = lk.y - a * lk.h * 1.2;
      const x = lk.x + lk.lean * a * lk.h;
      const h = lk.h * (1 - a) * 0.8;
      lctx.moveTo(x, y);
      lctx.quadraticCurveTo(x + h * 0.25, y - h * 0.5, x + lk.lean * h * 0.3, y - h);
    }
    lctx.strokeStyle = col(fireRgb, fireA * 0.85);
    lctx.lineWidth = w2;
    lctx.stroke();
    drawBrand(lv);
    lctx.restore();
    // sparks
    if (!still() && clock >= SPARKS_FROM * DRAW_S) {
      sparkDebt += dt * (0.35 + 0.8 * lv * lv);
      while (sparkDebt >= 1) {
        sparkDebt -= 1;
        if (sparks.length < 70) newSpark(t, lv);
      }
    }
    drawSparks(dt, t, sc);
  };

  const fadeTop = () => {
    // in sheet px: the sparks are gone before the band's upper part (where the ground is still pale)
    const yGone = (stageH * SPARK_GONE - sheetT) / k;
    const yFull = (stageH * SPARK_FULL - sheetT) / k;
    return [yGone, yFull];
  };
  const drawSparks = (dt: number, t: number, sc: number) => {
    const [yGone, yFull] = fadeTop();
    const xl = (box.x - sheetL) / k;
    const xr = xl + box.w / k;
    const yt = (box.y - sheetT) / k;
    const groups: [Spark, number][][] = [[], [], []];
    for (let j = sparks.length - 1; j >= 0; j--) {
      const p = sparks[j];
      const age = t - p.born;
      if (age > p.life) {
        sparks.splice(j, 1);
        continue;
      }
      if (dt > 0) {
        const hm = Math.max(0, (FY - p.y) / PX_M);
        // the rise: fast off the fire, slowing to the spark's own lift; the air carries it across
        const targetVy = -p.rise;
        p.vy += (targetVy - p.vy) * Math.min(1, dt * 1.3);
        const air = windAt_(hm) * PX_M;
        p.vx += (air - p.vx) * Math.min(1, dt * 1.2);
        let cx = 0;
        let cy = 0;
        if (p.curl > 0) {
          const a = p.ph + p.om * age;
          cx = -Math.sin(a) * p.curl * p.om;
          cy = Math.cos(a) * p.curl * p.om * 0.6;
        }
        const jig = p.tw(t + p.ph) * PX_M * 0.32;
        p.x += (p.vx + cx + jig) * dt;
        p.y += (p.vy + cy) * dt;
        // the trail
        p.hist.copyWithin(2, 0, p.hist.length - 2);
        p.hist[0] = p.x;
        p.hist[1] = p.y;
        p.hn = Math.min(p.hist.length / 2, p.hn + 1);
      }
      // brightness: it dies with age, flickers, and is gone before the pale ground
      const ageA = Math.pow(1 - age / p.life, 0.6) * Math.min(1, age / 0.08);
      const hA = Math.min(1, Math.max(0, (p.y - yGone) / (yFull - yGone)));
      const edge = Math.min(1, Math.max(0, Math.min(p.x - xl, xr - p.x) / 40), Math.max(0, (p.y - yt) / 30));
      const a = ageA * hA * edge * (0.75 + 0.25 * Math.sin(t * 23 + p.ph * 7));
      if (a < 0.03 || p.hn < 2) continue;
      // hot and pale at first, then the fire's colour as it cools
      const g = age < p.life * 0.18 ? 0 : 1;
      groups[g].push([p, a]);
    }
    // draw each spark as its trail: a fine faint tail curving back along its path, and a short bright head
    const wHead = Math.max(1.3 * k * ldpr, 1.2) / sc;
    const trail = (p: Spark, upto: number) => {
      lctx.moveTo(p.hist[0], p.hist[1]);
      let L = 0;
      for (let i = 1; i < p.hn; i++) {
        const dx = p.hist[i * 2] - p.hist[i * 2 - 2];
        const dy = p.hist[i * 2 + 1] - p.hist[i * 2 - 1];
        const d = Math.hypot(dx, dy);
        if (L + d > upto) {
          const f = (upto - L) / Math.max(d, 1e-6);
          lctx.lineTo(p.hist[i * 2 - 2] + dx * f, p.hist[i * 2 - 1] + dy * f);
          return;
        }
        L += d;
        lctx.lineTo(p.hist[i * 2], p.hist[i * 2 + 1]);
      }
    };
    for (let g = 0; g < 2; g++) {
      for (const [p, a] of groups[g]) {
        const c = g === 0 ? boneRgb : fireRgb;
        lctx.beginPath();
        trail(p, TRAIL);
        lctx.strokeStyle = col(c, a * 0.45);
        lctx.lineWidth = wHead * 0.6;
        lctx.stroke();
        lctx.beginPath();
        trail(p, TRAIL * 0.4);
        lctx.strokeStyle = col(c, a);
        lctx.lineWidth = wHead;
        lctx.stroke();
      }
    }
  };

  const stoke = () => {
    if (lit() <= 0) return;
    stoked = life;
    // the burst: a few dozen, hotter and faster
    const n = 22 + Math.floor(R() * 10);
    for (let j = 0; j < n && sparks.length < 90; j++) {
      newSpark(life - R() * 0.15, 2.2);
    }
    // the tongues jump: the oldest are born again, taller
    for (let j = 0; j < 5; j++) {
      const tg = newTongue(life);
      tg.h *= 1.3;
      tongues[Math.floor(R() * tongues.length)] = tg;
    }
    wake();
  };

  // --- the clock -------------------------------------------------------------------------------------------------
  const times: number[] = [];
  const work: number[] = [];
  let frames = 0;
  const alive = () => !still() && (phase === 'drawing' || phase === 'done' || (phase === 'laying' && pin !== null));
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
      clock = Math.min(DRAW_S, clock + dt);
      stepSheet();
      if (nextIdx >= order.length && active.length === 0 && clock >= DRAW_S) {
        phase = 'done';
        el.dataset.fire = 'done';
        if (perf) report();
      }
    }
    if (phase === 'drawing' || phase === 'done' || (pin !== null && phase !== 'idle')) {
      if (lit() > 0) life += dt;
      if (pinStoke && phase === 'done' && life >= nextStoke) {
        stoke();
        nextStoke = life + STOKE_EVERY;
      }
      drawFire(dt);
    }
    if (perf) work.push(performance.now() - t0);
    wake();
  };
  const canRun = () =>
    !dead && !document.hidden && !paused && ((visible && alive() && (phase !== 'idle')) || (phase === 'laying' && lay !== null));
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }
  /** The finished drawing at once (leaving mid-draw, reduced motion, the pins). */
  const finish = (then?: () => void) => {
    if (!S) return;
    phase = 'laying';
    active.length = 0;
    lay = {
      j: 0,
      upto: null,
      then: () => {
        clock = DRAW_S;
        phase = 'done';
        el.dataset.fire = 'done';
        if (then) then();
        else if (still()) drawStill();
        wake();
      },
    };
    wake();
  };
  const drawStill = () => {
    // the flames as they stand at one moment; no sparks
    life = 3.7;
    sparks.length = 0;
    drawFire(0);
  };
  const begin = () => {
    if (!S || phase !== 'idle' || paused) return;
    if (still()) return finish();
    if (pinDone) return finish(() => (nextStoke = 1.2));
    if (pin !== null) {
      phase = 'laying';
      lay = {
        j: 0,
        upto: pin,
        then: () => {
          clock = pin * DRAW_S;
          // the fire as it would be at that moment, already burning for as long as it had been lit
          life = Math.max(0, (pin - IGNITE[0]) * DRAW_S);
          el.dataset.fire = 'pinned';
          wake();
        },
      };
      return wake();
    }
    phase = 'drawing';
    el.dataset.fire = 'drawing';
    clock = 0;
    last = 0;
    wake();
  };

  // --- data ------------------------------------------------------------------------------------------------------
  const load = async () => {
    if (loading || S) return;
    loading = true;
    el.dataset.fire = 'loading';
    try {
      const res = await fetch(binUrl);
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = await res.arrayBuffer();
      if (dead) return;
      S = parse(buf);
      layout();
      schedule();
      el.dataset.fire = 'ready';
      if (still() && !held) finish(); // laid before it is seen
      else if (held) begin();
    } catch (e) {
      console.warn('the fire, drawn: its strokes could not be fetched', e);
      el.dataset.fire = 'failed';
      loading = false;
    }
  };

  // --- arriving and leaving --------------------------------------------------------------------------------------
  const nearIO = new IntersectionObserver(
    ([e]) => {
      if (e.isIntersecting) void load();
    },
    { rootMargin: '150% 0px 150% 0px' },
  );
  nearIO.observe(stage);
  cleanup.push(() => nearIO.disconnect());
  // the sheet decides when the drawing begins (START of it on screen) and when an unfinished drawing is laid at
  // once (none of it on screen); the band decides whether anything runs (the sparks climb the whole band)
  const seeIO = new IntersectionObserver(
    ([e]) => {
      held = e.intersectionRatio >= START;
      if (held && phase === 'idle' && S) begin();
      if (!e.isIntersecting && phase === 'drawing') {
        stop();
        finish(() => undefined);
      }
      wake();
    },
    { threshold: [0, 0.01, START] },
  );
  seeIO.observe(sheetC);
  cleanup.push(() => seeIO.disconnect());
  const bandIO = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) wake();
    else {
      stop();
      if (lay) wake(); // strokes being laid at once are finished off screen (a few frames), so a return finds them whole
    }
  });
  bandIO.observe(stage);
  cleanup.push(() => bandIO.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) stop();
    else wake();
  });

  // --- the pointer: a click on the fire stokes it ----------------------------------------------------------------
  const inRim = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = RIM.length - 1; i < RIM.length; j = i++) {
      const [xi, yi] = RIM[i];
      const [xj, yj] = RIM[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  let rimX0 = Infinity;
  let rimX1 = -Infinity;
  let rimY0 = Infinity;
  for (const [x, y] of RIM) {
    rimX0 = Math.min(rimX0, x);
    rimX1 = Math.max(rimX1, x);
    rimY0 = Math.min(rimY0, y);
  }
  const onFire = (e: PointerEvent | MouseEvent) => {
    const r = stage.getBoundingClientRect();
    const x = (e.clientX - r.left - sheetL) / k;
    const y = (e.clientY - r.top - sheetT) / k;
    if (inRim(x, y)) return true;
    // or the flames above the rim
    const cx = (rimX0 + rimX1) / 2;
    const hw = (rimX1 - rimX0) * 0.32;
    return Math.abs(x - cx) < hw && y < rimY0 + 10 && y > rimY0 - 140 * Math.min(2, Math.max(1, level()));
  };
  on(stage, 'pointermove', (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const yes = lit() > 0 && onFire(e);
    if (yes !== (stage.dataset.hot === '1')) stage.dataset.hot = yes ? '1' : '';
  });
  on(stage, 'pointerleave', () => (stage.dataset.hot = ''));
  on(stage, 'click', (e: MouseEvent) => {
    if (still() || lit() <= 0) return;
    if (onFire(e)) stoke();
  });

  // --- size changes ----------------------------------------------------------------------------------------------
  const relayout = () => {
    if (dead) return;
    const changed = layout();
    if (!S) return;
    // the fire canvas's box moved with the layout: which firelight strokes it holds is fixed at load; the sheet,
    // if it changed size, is laid again (its strokes as far as they had come)
    if (changed) {
      const p = phase === 'drawing' ? clock / DRAW_S : null;
      const wasDone = phase === 'done';
      done.fill(0);
      active.length = 0;
      if (wasDone || phase === 'laying') {
        phase = 'laying';
        lay = { j: 0, upto: pin !== null && !wasDone ? pin : null, then: () => ((phase = 'done'), (clock = pin !== null && !wasDone ? pin * DRAW_S : DRAW_S), wake()) };
        if (pin !== null && !wasDone) lay.then = () => ((phase = 'laying'), (clock = pin * DRAW_S), wake());
        wake();
      } else if (p !== null) {
        // lay what was drawn, then go on
        prepSheet();
        for (let j = 0; j < order.length; j++) {
          const i = order[j];
          if (s0[i] > clock) break;
          const f = du[i] > 0 ? Math.min(1, (clock - s0[i]) / du[i]) : 1;
          const e = 1 - (1 - f) * (1 - f);
          strokeOne(i, 0, e);
          done[i] = e;
          if (f < 1) active.push(i);
        }
        nextIdx = order.findIndex((i) => s0[i] > clock);
        if (nextIdx < 0) nextIdx = order.length;
      }
    }
    if (still() && phase === 'done') drawStill();
  };
  const ro = new ResizeObserver(() => relayout());
  ro.observe(stage);
  cleanup.push(() => ro.disconnect());
  const choose = () => {
    if (S && still()) {
      stop();
      if (phase !== 'done') finish();
      else drawStill();
    }
    relayout();
    wake();
  };
  on(reduce, 'change', choose);
  on(narrow, 'change', choose);

  function report() {
    if (!times.length) return;
    const a = [...times].sort((x, y) => x - y);
    console.log(`the fire, drawn: ${times.length} frames; median ${a[a.length >> 1].toFixed(1)} ms, worst ${a[a.length - 1].toFixed(1)} ms`);
  }

  layout();

  return {
    destroy() {
      dead = true;
      stop();
      for (const fn of cleanup) fn();
      sheetC.width = sheetC.height = 0;
      liveC.width = liveC.height = 0;
    },
    pause(onOff) {
      if (onOff === paused) return;
      paused = onOff;
      if (onOff) stop();
      else {
        if (held && phase === 'idle' && S) begin();
        wake();
      }
    },
    stoke,
    state() {
      const a = [...times].sort((x, y) => x - y);
      const w = [...work].sort((x, y) => x - y);
      const pct = (arr: number[], p: number) => (arr.length ? Math.round(arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] * 10) / 10 : 0);
      return {
        phase,
        loaded: !!S,
        strokes: S ? S.n : 0,
        lights: lightIdx.length,
        clock: Math.round(clock * 1000) / 1000,
        life: Math.round(life * 100) / 100,
        level: Math.round(level() * 100) / 100,
        sparks: sparks.length,
        visible,
        held,
        running: raf !== 0,
        frames,
        sheet: `${sheetC.width}x${sheetC.height}`,
        live: `${liveC.width}x${liveC.height}`,
        sheetMP: Math.round((sheetC.width * sheetC.height) / 1e4) / 100,
        liveMP: Math.round((liveC.width * liveC.height) / 1e4) / 100,
        windMph: Math.round(WIND.mph * 10) / 10,
        windFrom: Math.round(WIND.from),
        acrossMs: Math.round(ACROSS * 100) / 100,
        perfFrames: times.length,
        perfMedian: pct(a, 0.5),
        perfP99: pct(a, 0.99),
        perfWorst: a.length ? Math.round(a[a.length - 1] * 10) / 10 : 0,
        perfOver20: a.filter((x) => x > 20).length,
        workMedian: pct(w, 0.5),
        workP99: pct(w, 0.99),
        workWorst: w.length ? Math.round(w[w.length - 1] * 100) / 100 : 0,
      };
    },
  };
}
