// The Wyoming room's rail instrument: the day.
//
// What it draws. The sky from the ranch gate, looking south: a horizon across the rail from east-north-east round
// through south to west-north-west (58 to 302 degrees, so the whole of an August day's sun fits and south is the
// middle), the sun's path for the date in view as dots ten minutes apart (the hours heavier, the part already
// travelled darker), the sun on it at the hour in view with a hairline down to the horizon, and at the western end
// the Teton skyline standing on the horizon at its true bearings, with the Grand Teton and Mount Moran named. Under
// it: what the dot is showing (the photograph's hour, or a replay), the date and local hour, where the sun is in
// words, and the modelled weather of the nearest hour in imperial units. Then "About this day", which opens inline.
//
// Where it comes from. The sun is _wyoming-range-sun.ts at the record's viewpoint (the same call the range makes:
// the refracted altitude, with the modelled air temperature of the hour); the skyline, the peaks' bearings, angles,
// names and heights are _wyoming-range.json (pipeline/wyoming_range.py, USGS 3DEP); the weather is the room's
// _weather.json (ERA5 through Open-Meteo, hourly, modelled). Nothing here is a typed position.
//
// One vertical scale for the sun and the range. A whole day's sun reaches 62 degrees and the range stands 5.5, so on
// a true scale the range would be six pixels tall. The sky is drawn MAGNIFY times taller at the horizon than high
// up, the excess falling away smoothly with altitude (lift()), and the sun's altitude goes through the same scale as
// the skyline's. So the range stands about four times taller than life, the sun's path stays one smooth curve, and
// the dot meets the drawn ridge at the minute the sun meets the real one (7:58 pm on 10 August 2025, behind Mount
// Moran), as the big scene does. Bearings are true and linear. Under the horizon the same scale runs downward: the
// sun sits below the line, dimmed, with its path dotted on past it, and is gone by ALT_NIGHT. Behind the range it is
// dimmed too (the scene's own test: the disc against the skyline), and the path there is drawn faint.
//
//   const day = createDay(host, { instant: localMs('2025-08-09T09:50') });
//   day.setInstant(ms);                                        // the photograph's hour: still
//   day.setInstant(ms, { replay: 'Replaying sundown, 10 August' });   // fed many times a second by the scene
//   day.setInk('#f3efe6');                                     // or leave it to the host's own `color`
//   day.destroy();
//
// Ink: everything is drawn in currentColor (the host's `color`), with opacity for the weights: no backing shape, no
// fill heavier than a tint, so it reads in a dark ink on a pale ground and a pale ink on a dark one. Words keep at
// least 0.86 of the ink (the ground behind the rail is the range's sky, a middle blue by day: a greyer word there
// would fall under 4.5:1); only the drawing's lines and dots go lighter.
//
// Motion. A change of date, or a jump of more than JUMP_MS, eases the dot along the arc (through the hours between)
// in EASE_MS, and the arc of one date moves into the next; nothing is rebuilt. A replay's feed moves the dot
// directly; the DOM is written only when the dot would move MOVE_PX or its state changes, and the words only when
// their text changes (once a minute at most). Reduced motion: no easing. Nothing is written while the page is
// hidden or the instrument is off screen (the last instant asked for is drawn when it comes back). Under 960 px
// (the rail has no instruments there) the host is left empty. Layout is read at mount, on resize and when the About
// is toggled, never in a frame.
//
// The About never makes the rail scroll: if the rail's scroller (the nearest ancestor with overflow auto or scroll)
// would overflow with it open, the least important items are left out until it fits (a short window only).
import record from './_wyoming-range.json';
import weather from '../photography/wyoming/_weather.json';
import { PEAKS, localClock } from './_wyoming-range';
import { sunAt } from './_wyoming-range-sun';

export interface DayOptions {
  /** the instant to show at once (ms UTC); without it the host stays empty until the first setInstant */
  instant?: number;
  /** the small-caps line while the dot is still (default STILL_LABEL; '' for none) */
  stillLabel?: string;
  /** the ink, any CSS colour (default: the host's own `color`) */
  ink?: string;
  /** mark the About's words as a draft Jack has not approved (default true) */
  draft?: boolean;
  /** a publish build: a draft About (its words and badge) is left out, as every room's drafts are (default false) */
  hideDrafts?: boolean;
}
export interface DayInstant {
  /** a replay is feeding the instants: this is its label ("Replaying sundown, 10 August") */
  replay?: string;
  /** the small-caps line for a still instant, if not the default */
  label?: string;
}
export interface Day {
  setInstant(ms: number, o?: DayInstant): void;
  setInk(css: string): void;
  destroy(): void;
  /** for checks: what is drawn, and how often the DOM was written */
  stats(): DayStats;
}
export interface DayStats {
  built: boolean;
  width: number;
  height: number;
  /** the instant asked for (ms UTC) and the one the dot is at */
  target: number;
  shown: number;
  easing: boolean;
  /** the sun as drawn: bearing and refracted altitude (degrees), its place in the drawing (px), how clear it is */
  az: number;
  alt: number;
  x: number;
  y: number;
  clear: number;
  horizonY: number;
  /** DOM writes so far: the dot, the arc, the words; and how many times setInstant was called */
  dotWrites: number;
  arcWrites: number;
  textWrites: number;
  calls: number;
  /** About items shown, of how many */
  about: [number, number];
}

/** The words. Jack's words (2026-10-19, the wording page) */
export const STILL_LABEL = 'At the photograph’s hour';
export const ABOUT_LABEL = 'About this day';
export const DRAFT_BADGE = 'Draft text, not yet approved by Jack.';

// ---- the records ----------------------------------------------------------------------------------------------------

const LAT = record.viewpoint.lat;
const LON = record.viewpoint.lon;
const PANO = record.panorama;
const UTC_OFFSET_MS = record.sundown.utc_offset_hours * 3600000; // Mountain Daylight Time
const LINE = Float32Array.from(record.skyline.alt, (v) => v / 1000);
const HOURS = weather.hours.map((h) => ({ ms: Date.parse(h.t), tempC: h.tempC, kph: h.windKph, dir: h.windDir }));
const NAMED = ['Grand Teton', 'Mount Moran'].map((n) => PEAKS.find((p) => p.name === n)).filter((p): p is (typeof PEAKS)[number] => !!p);

const DAY_MS = 86400000;
const dayStart = (ms: number) => Math.floor((ms + UTC_OFFSET_MS) / DAY_MS) * DAY_MS - UTC_OFFSET_MS;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const sstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The skyline's elevation angle at a bearing (degrees), as the range reads it. */
function skylineAt(bearing: number): number {
  const c = Math.min(LINE.length - 1.001, Math.max(0, (bearing - PANO.bearing_from) / PANO.step_deg - 0.5));
  const i = Math.floor(c);
  return LINE[i] + (LINE[i + 1] - LINE[i]) * (c - i);
}
/** The modelled air temperature at an instant, between the hours (as the range takes it, for the refraction). */
function tempAt(ms: number): number {
  const f = Math.min(HOURS.length - 1.001, Math.max(0, (ms - HOURS[0].ms) / 3600000));
  const i = Math.floor(f);
  return HOURS[i].tempC + (HOURS[i + 1].tempC - HOURS[i].tempC) * (f - i);
}
/** The modelled hour nearest an instant, if the record covers it. */
function hourNear(ms: number) {
  const i = Math.round((ms - HOURS[0].ms) / 3600000);
  return i >= 0 && i < HOURS.length ? HOURS[i] : null;
}
const sun = (ms: number) => sunAt(ms, LAT, LON, 78.6, tempAt(ms));

// ---- the drawing's scales ---------------------------------------------------------------------------------------------

/** bearings across the drawing: to the end of the computed panorama in the west, and as far the other side of south */
const AZ1 = PANO.bearing_to;
const AZ0 = 360 - AZ1;
/** The vertical scale. At the horizon the sky is drawn MAGNIFY times the scale of the high sky; the excess falls away
 *  smoothly with altitude (it has halved at SOFT, one and a half times the skyline's highest point), so the range
 *  stands tall enough to read and the sun's path stays one smooth curve. */
export const MAGNIFY = 5;
const SKY_TOP = LINE.reduce((m, v) => Math.max(m, v), 0);
const SOFT = 1.5 * SKY_TOP;
/** the sun is drawn down to this altitude under the horizon, fading over the last two degrees */
const ALT_NIGHT = -10;
/** an altitude (degrees) on the drawing's vertical scale, in degrees of the high sky's scale; odd about the horizon:
 *  the integral of 1 + (MAGNIFY - 1) / (1 + (a / SOFT)^2) */
const lift = (alt: number) => alt + (MAGNIFY - 1) * SOFT * Math.atan(alt / SOFT);
/** the top of the arc: the sun's highest altitude on the first day of the record (the highest of the week) */
const ALT_TOP = (() => {
  const d = dayStart(HOURS[0].ms + DAY_MS / 2);
  let top = 0;
  for (let m = 0; m < 1440; m += 2) top = Math.max(top, sunAt(d + m * 60000, LAT, LON).app);
  return top;
})();
const LIFT_TOP = lift(ALT_TOP);

/** px: room over the arc for the sun's ring, the arc's height, the compass letters' baseline under the horizon, a
 *  row of peak names, and room under the last row */
const TOP = 10;
const ARC_H = 108;
const LETTER = 15;
const ROW = 14;
const FOOT = 4;
const HORIZON_Y = TOP + ARC_H;
const HEIGHT = HORIZON_Y + LETTER + NAMED.length * ROW + FOOT;
/** the sun's disc and its ring, px */
const DISC_R = 4.2;
const RING_R = 7.6;
/** the disc's opacity while the sun is behind the range or under the horizon */
const HIDDEN = 0.36;

const SLOT_MS = 600000; // a dot of the arc every ten minutes
const SLOTS = DAY_MS / SLOT_MS;
const PER_HOUR = 3600000 / SLOT_MS;
/** while the sun is under the horizon its path is dotted this many slots either side of it */
const UNDER_SLOTS = 9;
/** a faint dot within this many slots of the sun is under its disc */
const COVER = 0.7;
const JUMP_MS = 4 * 60000;
const EASE_MS = 600;
const MOVE_PX = 0.2;
const MIN_WIDTH = 960;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WORDS = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east', 'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
const norm360 = (d: number) => ((d % 360) + 360) % 360;
/** a bearing in words: sixteen points for the sun (computed), eight for the wind (a model's grid value) */
const word16 = (deg: number) => WORDS[Math.round(norm360(deg) / 22.5) % 16];
const word8 = (deg: number) => WORDS[(Math.round(norm360(deg) / 45) % 8) * 2];
const TIMES = ['', '', 'twice', 'three times', 'four times', 'five times', 'six times'];

/** '9 August 2025' at the ranch. */
function localDate(ms: number): string {
  const d = new Date(ms + UTC_OFFSET_MS);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

interface Place {
  az: number;
  alt: number;
  x: number;
  y: number;
  /** 1 the disc is clear of the range and the horizon, 0 it is behind or below */
  clear: number;
  /** 1 drawn, 0 gone (deep under the horizon, or off the drawing's bearings) */
  vis: number;
}

/** The three lines of words for an instant. */
export function describe(ms: number): { when: string; sun: string; weather: string } {
  const s = sun(ms);
  const deg = Math.round(Math.abs(s.app));
  const height = s.app < 0.5 ? 'on the horizon' : `${deg}° up`;
  let line: string;
  if (s.app <= -0.5) line = `Sun ${deg}° below the horizon, ${word16(s.az)}`;
  else if (s.az > PANO.bearing_from && s.az < PANO.bearing_to && s.app < skylineAt(s.az)) {
    // behind the range: behind a named peak if the sun is within a degree and a half of its bearing
    const near = PEAKS.reduce<(typeof PEAKS)[number] | null>((m, p) => (Math.abs(p.bearing_deg - s.az) < Math.abs((m?.bearing_deg ?? 1e9) - s.az) ? p : m), null);
    line = `Sun ${height}, behind ${near && Math.abs(near.bearing_deg - s.az) <= 1.5 ? near.name : 'the range'}`;
  } else line = `Sun ${height}, in the ${word16(s.az)}`;
  const h = hourNear(ms);
  let wx = '';
  if (h) {
    const mph = Math.round(h.kph * 0.621371);
    wx = `${Math.round((h.tempC * 9) / 5 + 32)} °F · ${mph < 1 ? 'calm' : `wind ${mph} mph from the ${word8(h.dir)}`}`;
  }
  return { when: `${localDate(ms)} · ${localClock(ms)}`, sun: line, weather: wx };
}

// ---- the styles (one sheet for every instance) -----------------------------------------------------------------------

const SANS = "var(--sans, ui-sans-serif, system-ui, -apple-system, 'Helvetica Neue', sans-serif)";
const CSS = `
.wyday { margin: 0; display: block; color: inherit; font: 400 max(var(--room-label-min, 0px), 11.5px)/1.45 ${SANS}; font-variant-numeric: var(--nums, tabular-nums); overflow-anchor: none; }
.wyday__plot { display: block; width: 100%; overflow: visible; }
.wyday__plot text { fill: currentColor; font: var(--room-label-weight, 500) max(var(--room-label-min, 0px), 11px)/1 ${SANS}; letter-spacing: 0.07em; }
.wyday__plot .wyday__letter { font-weight: 400; opacity: 0.86; }
.wyday__plot .wyday__ft { font-weight: 400; opacity: 0.86; }
.wyday__hor { stroke: currentColor; stroke-width: 1; opacity: 0.92; }
.wyday__range { fill: none; stroke-width: 0.9; stroke-linejoin: round; stroke-linecap: round; }
.wyday__tick { stroke: currentColor; stroke-width: 0.75; opacity: 0.62; }
.wyday__plumb { stroke: currentColor; stroke-width: 0.75; opacity: 0.3; }
.wyday__dots { fill: none; stroke: currentColor; stroke-linecap: round; stroke-width: 1.6; }
.wyday__dots--hour { stroke-width: 3; }
.wyday__dots--past { opacity: 0.92; }
.wyday__dots--ahead { opacity: 0.55; }
.wyday__dots--under { stroke-width: 1.4; opacity: 0.3; }
.wyday__drop { stroke: currentColor; stroke-width: 0.75; }
.wyday__disc { fill: currentColor; }
.wyday__ring { fill: none; stroke: currentColor; stroke-width: 0.75; }
.wyday__what { margin: 14px 0 1px; min-height: 1.4em; font: var(--room-label-weight, 600) max(var(--room-label-min, 0px), 11px)/1.4 ${SANS}; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.9; }
.wyday__read { display: block; margin: 0; }
.wyday__read span { display: block; min-height: 1.45em; }
.wyday__when { font-weight: var(--room-label-weight, 500); }
.wyday__sun, .wyday__wx { opacity: 0.9; }
.wyday__about { margin: 5px 0 0; }
.wyday__about > summary { display: inline-flex; align-items: center; gap: 5px; padding: 2px 0; cursor: pointer; list-style: none; opacity: 0.92; border-radius: 2px; }
.wyday__about > summary:hover, .wyday__about[open] > summary { opacity: 1; }
.wyday__about > summary::-webkit-details-marker { display: none; }
.wyday__about > summary:focus-visible { outline: 1.5px solid currentColor; outline-offset: 2px; }
.wyday__chev { display: block; flex: none; width: 9px; height: 9px; transition: transform 200ms ease; }
.wyday__chev path { fill: none; stroke: currentColor; stroke-width: 1.4; }
.wyday__about[open] .wyday__chev { transform: rotate(90deg); }
.wyday__body { margin: 4px 0 0; padding: 0; background: none; border: 0; box-shadow: none; }
.wyday__body ul { list-style: none; margin: 0; padding: 0; }
.wyday__body li { margin: 0 0 7px; padding: 0; opacity: 0.9; text-wrap: pretty; }
.wyday__body li:last-child { margin-bottom: 0; }
.wyday__body li[hidden] { display: none; }
.wyday__badge { display: inline-block; margin: 2px 0 7px; padding: 1px 6px; border: 1px dashed currentColor; border-radius: 3px; opacity: 0.86; }
@media (prefers-reduced-motion: reduce) { .wyday__chev { transition: none; } }
`;
function ensureStyles(): void {
  if (document.getElementById('wyday-styles')) return;
  const s = document.createElement('style');
  s.id = 'wyday-styles';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const SVGNS = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(name: K, parent: Element, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVGNS, name);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent.appendChild(e);
  return e;
}
function html<K extends keyof HTMLElementTagNameMap>(name: K, parent: Element, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(name);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);
let uid = 0;

/** The sun's path over a local day, a slot every ten minutes: its place in the drawing, its altitude, and whether
 *  the range stands in front of it there (1) or not (0). */
interface Arc {
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  b: Float32Array;
}
const ARC_KEYS = ['x', 'y', 'a', 'b'] as const;
const newArc = (): Arc => ({ x: new Float32Array(SLOTS), y: new Float32Array(SLOTS), a: new Float32Array(SLOTS), b: new Float32Array(SLOTS) });
const copyArc = (to: Arc, from: Arc) => {
  for (const k of ARC_KEYS) to[k].set(from[k]);
};

// ---- the instrument -----------------------------------------------------------------------------------------------

export function createDay(host: HTMLElement, opts: DayOptions = {}): Day {
  ensureStyles();
  const stillLabel = opts.stillLabel ?? STILL_LABEL;
  const draft = opts.draft ?? true;
  const wide = matchMedia(`(min-width: ${MIN_WIDTH}px)`);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (opts.ink) host.style.color = opts.ink;

  let W = 0; // the drawing's width, px
  let target = opts.instant ?? NaN;
  let label = stillLabel;
  let replaying = false;
  let visible = true;
  let pending = false; // an instant was asked for while nothing could be drawn
  let destroyed = false;
  let raf = 0;
  // what is drawn
  let shownMs = NaN; // the instant the dot rests at (NaN until the first draw)
  let curDay = NaN;
  let curTod = 0;
  let cur: Place = { az: 0, alt: 0, x: 0, y: 0, clear: 0, vis: 0 };
  const shownArc = newArc();
  const arcs = new Map<number, Arc>();
  let ease: { t0: number; day: number; fromTod: number; offX: number; offY: number; fromArc: Arc | null; toArc: Arc } | null = null;
  // what was last written
  let wrote = { x: NaN, y: NaN, clear: NaN, vis: NaN };
  let wroteSplit = NaN;
  let wroteUnder = false;
  let wroteCovered = NaN;
  let arcDirty = true;
  const wroteText = ['', '', '', ''];
  let wroteMinute = NaN;
  const counts = { dot: 0, arc: 0, text: 0, calls: 0 };

  // ---- the DOM, built once per mount above 960 px ----
  let fig: HTMLElement | null = null;
  let plot!: SVGSVGElement;
  let gradStop!: SVGLinearGradientElement;
  let gradFill!: SVGLinearGradientElement;
  let rangeFill!: SVGPathElement;
  let rangeLine!: SVGPathElement;
  let horizon!: SVGLineElement;
  const compass: { az: number; tick: SVGLineElement; text: SVGTextElement }[] = [];
  const named: { peak: (typeof PEAKS)[number]; plumb: SVGLineElement; lead: SVGLineElement; text: SVGTextElement }[] = [];
  const dots: Record<'past' | 'pastH' | 'ahead' | 'aheadH' | 'under' | 'hidden', SVGPathElement> = {} as never;
  const dotsD: Record<string, string> = {};
  let drop!: SVGLineElement;
  let sunG!: SVGGElement;
  let ring!: SVGCircleElement;
  let disc!: SVGCircleElement;
  let whatEl!: HTMLElement;
  let whenEl!: HTMLElement;
  let sunEl!: HTMLElement;
  let wxEl!: HTMLElement;
  let about!: HTMLDetailsElement;
  let taller!: HTMLElement;
  const items: { el: HTMLElement; keep: number }[] = [];

  const xOf = (az: number) => ((az - AZ0) / (AZ1 - AZ0)) * W;
  const yOf = (alt: number) => HORIZON_Y - (ARC_H * lift(Math.max(alt, ALT_NIGHT))) / LIFT_TOP;

  function place(ms: number): Place {
    const s = sun(ms);
    const inRange = s.az > PANO.bearing_from && s.az < PANO.bearing_to;
    const ridge = inRange ? skylineAt(s.az) : 0;
    const clear = clamp01((s.app - ridge) / (2 * s.radius) + 0.5);
    const off = s.az < AZ0 || s.az > AZ1;
    return {
      az: s.az,
      alt: s.app,
      x: xOf(Math.min(AZ1, Math.max(AZ0, s.az))),
      y: yOf(s.app),
      clear,
      vis: off ? 0 : sstep(ALT_NIGHT, ALT_NIGHT + 2, s.app),
    };
  }

  function arcOf(day: number): Arc {
    let a = arcs.get(day);
    if (a) return a;
    a = newArc();
    for (let k = 0; k < SLOTS; k++) {
      const s = sunAt(day + k * SLOT_MS, LAT, LON);
      a.x[k] = xOf(s.az);
      a.y[k] = yOf(s.app);
      a.a[k] = s.app;
      a.b[k] = s.az > PANO.bearing_from && s.az < PANO.bearing_to && s.app < skylineAt(s.az) ? 1 : 0;
    }
    if (arcs.size > 12) arcs.clear();
    arcs.set(day, a);
    return a;
  }

  function build(): void {
    if (fig || destroyed) return;
    const id = `wyday-${++uid}`;
    fig = html('figure', host, 'wyday');
    fig.setAttribute('aria-label', 'The day: the sun’s path over the valley from the ranch gate, and where the sun stood at the hour shown');
    plot = svg('svg', fig, { class: 'wyday__plot', 'aria-hidden': 'true', focusable: 'false' });
    const defs = svg('defs', plot);
    // the computed panorama begins at its first bearing: the line comes in over a few px there, not as a cliff
    gradStop = svg('linearGradient', defs, { id: `${id}-line`, gradientUnits: 'userSpaceOnUse' });
    svg('stop', gradStop, { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0 });
    svg('stop', gradStop, { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0.95 });
    gradFill = svg('linearGradient', defs, { id: `${id}-fill`, gradientUnits: 'userSpaceOnUse' });
    svg('stop', gradFill, { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0 });
    svg('stop', gradFill, { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0.1 });
    rangeFill = svg('path', plot, { fill: `url(#${id}-fill)`, stroke: 'none' });
    for (const peak of NAMED) named.push({ peak, plumb: svg('line', plot, { class: 'wyday__plumb' }), lead: null as never, text: null as never });
    rangeLine = svg('path', plot, { class: 'wyday__range', stroke: `url(#${id}-line)` });
    horizon = svg('line', plot, { class: 'wyday__hor' });
    for (const [az, letter] of [[90, 'E'], [180, 'S'], [270, 'W']] as const) {
      const tick = svg('line', plot, { class: 'wyday__tick' });
      const text = svg('text', plot, { class: 'wyday__letter', 'text-anchor': 'middle', y: HORIZON_Y + LETTER });
      text.textContent = letter;
      compass.push({ az, tick, text });
    }
    named.forEach((n, i) => {
      n.lead = svg('line', plot, { class: 'wyday__tick' });
      n.text = svg('text', plot, { 'text-anchor': 'end', y: HORIZON_Y + LETTER + (i + 1) * ROW });
      svg('tspan', n.text, { class: 'wyday__name' }).textContent = n.peak.name.toUpperCase();
      svg('tspan', n.text, { class: 'wyday__ft', dx: 5 }).textContent = `${n.peak.height_ft.toLocaleString('en-US')} FT`;
    });
    dots.under = svg('path', plot, { class: 'wyday__dots wyday__dots--under' });
    dots.hidden = svg('path', plot, { class: 'wyday__dots wyday__dots--under' });
    dots.ahead = svg('path', plot, { class: 'wyday__dots wyday__dots--ahead' });
    dots.aheadH = svg('path', plot, { class: 'wyday__dots wyday__dots--hour wyday__dots--ahead' });
    dots.past = svg('path', plot, { class: 'wyday__dots wyday__dots--past' });
    dots.pastH = svg('path', plot, { class: 'wyday__dots wyday__dots--hour wyday__dots--past' });
    drop = svg('line', plot, { class: 'wyday__drop' });
    sunG = svg('g', plot);
    ring = svg('circle', sunG, { class: 'wyday__ring', r: RING_R });
    disc = svg('circle', sunG, { class: 'wyday__disc', r: DISC_R });

    // (divs and a list, not paragraphs: the rail's own rule for its paragraphs would take their margins)
    whatEl = html('div', fig, 'wyday__what');
    const read = html('figcaption', fig, 'wyday__read');
    whenEl = html('span', read, 'wyday__when');
    sunEl = html('span', read, 'wyday__sun');
    wxEl = html('span', read, 'wyday__wx');

    about = html('details', fig, 'wyday__about');
    const summary = html('summary', about);
    html('span', summary, undefined, ABOUT_LABEL);
    const chev = svg('svg', summary, { class: 'wyday__chev', viewBox: '0 0 10 10', 'aria-hidden': 'true' });
    svg('path', chev, { d: 'M3 2 L7 5 L3 8' });
    const body = html('div', about, 'wyday__body');
    if (draft) html('div', body, 'wyday__badge', DRAFT_BADGE).setAttribute('data-draft-badge', '');
    const list = html('ul', body);
    // The About's words: Jack's (2026-10-19, the wording page). `keep`: the higher, the later it is left out when a short window cannot hold them all.
    const say = (keep: number, text: string) => {
      const li = html('li', list, undefined, text);
      items.push({ el: li, keep });
      return li;
    };
    say(5, 'The sun’s path that day, east to west: a dot every ten minutes, a larger one each hour.');
    say(2, 'I place the sun for the ranch gate, at the date and hour of the photograph in view.');
    say(1, 'The hour is my camera’s clock, corrected from my phone’s metadata.');
    const sky = say(3, 'The skyline is computed from USGS elevation data and drawn about ');
    taller = html('span', sky, undefined, TIMES[4]);
    sky.append(' taller than life, the low sun with it.');
    say(4, 'The weather is modelled (Open-Meteo, ERA5), not measured.');

    summary.addEventListener('click', holdPage);
    about.addEventListener('toggle', onToggle);
    if (draft && opts.hideDrafts) about.hidden = true;
    document.addEventListener('keydown', onKey);
    io.observe(fig);
  }

  function unbuild(): void {
    if (!fig) return;
    cancelAnimationFrame(raf);
    raf = 0;
    ease = null;
    io.disconnect();
    railWatch.disconnect();
    document.removeEventListener('keydown', onKey);
    host.replaceChildren();
    fig = null;
    compass.length = 0;
    named.length = 0;
    items.length = 0;
    shownMs = NaN;
    W = 0;
    wroteText.fill('');
    wroteMinute = NaN;
  }

  /** Everything that depends on the width: called at mount and when the host's width changes. */
  function layout(width: number): void {
    if (!fig || width < 1) return;
    W = width;
    arcs.clear();
    plot.setAttribute('viewBox', `0 0 ${f1(W)} ${HEIGHT}`);
    plot.setAttribute('width', f1(W));
    plot.setAttribute('height', String(HEIGHT));
    plot.style.height = `${HEIGHT}px`;
    // the skyline: the highest of the record's samples in each quarter of a pixel
    const x0 = xOf(PANO.bearing_from);
    const x1 = xOf(PANO.bearing_to);
    const bins = Math.max(8, Math.round((x1 - x0) * 4));
    let line = '';
    for (let b = 0; b < bins; b++) {
      const i0 = Math.floor((b / bins) * LINE.length);
      const i1 = Math.max(i0 + 1, Math.floor(((b + 1) / bins) * LINE.length));
      let top = 0;
      for (let i = i0; i < i1; i++) top = Math.max(top, LINE[i]);
      line += `${b ? 'L' : 'M'}${f2(x0 + ((b + 0.5) / bins) * (x1 - x0))} ${f2(yOf(top))}`;
    }
    rangeLine.setAttribute('d', line);
    rangeFill.setAttribute('d', `${line}L${f2(x1)} ${HORIZON_Y}L${f2(x0)} ${HORIZON_Y}Z`);
    for (const g of [gradStop, gradFill]) {
      g.setAttribute('x1', f2(x0));
      g.setAttribute('x2', f2(x0 + 9));
      g.setAttribute('y1', '0');
      g.setAttribute('y2', '0');
    }
    for (const [k, v] of Object.entries({ x1: 0, x2: f1(W), y1: HORIZON_Y, y2: HORIZON_Y })) horizon.setAttribute(k, String(v));
    for (const c of compass) {
      const x = f1(xOf(c.az));
      for (const [k, v] of Object.entries({ x1: x, x2: x, y1: HORIZON_Y, y2: HORIZON_Y + 4 })) c.tick.setAttribute(k, String(v));
      c.text.setAttribute('x', x);
    }
    named.forEach((n, i) => {
      const x = f1(xOf(n.peak.bearing_deg));
      const base = HORIZON_Y + LETTER + (i + 1) * ROW;
      for (const [k, v] of Object.entries({ x1: x, x2: x, y1: f1(yOf(n.peak.angle_deg) + 1.5), y2: HORIZON_Y })) n.plumb.setAttribute(k, String(v));
      for (const [k, v] of Object.entries({ x1: x, x2: x, y1: HORIZON_Y, y2: base + 1 })) n.lead.setAttribute(k, String(v));
      n.text.setAttribute('x', f1(xOf(n.peak.bearing_deg) - 5));
    });
    // how much taller than life the range stands: its highest point's height in px a degree, against the bearings'
    const ratio = Math.round(((HORIZON_Y - yOf(SKY_TOP)) / SKY_TOP / W) * (AZ1 - AZ0));
    taller.textContent = TIMES[ratio] ?? `${ratio} times`;
    wrote = { x: NaN, y: NaN, clear: NaN, vis: NaN };
    arcDirty = true;
    if (Number.isFinite(target)) snap();
  }

  // ---- drawing ----
  /** `exact`: the dot is coming to rest, so write where it is even if that is under MOVE_PX from the last write */
  function paintSun(p: Place, exact = false): void {
    if (exact ? p.x === wrote.x && p.y === wrote.y && p.clear === wrote.clear && p.vis === wrote.vis : Math.abs(p.x - wrote.x) < MOVE_PX && Math.abs(p.y - wrote.y) < MOVE_PX && Math.abs(p.clear - wrote.clear) < 0.02 && Math.abs(p.vis - wrote.vis) < 0.02) return;
    counts.dot++;
    if (p.x !== wrote.x || p.y !== wrote.y) {
      sunG.setAttribute('transform', `translate(${f2(p.x)} ${f2(p.y)})`);
      // the hairline between the disc and the horizon, whichever side of it the sun is
      const gap = DISC_R + 2.5;
      const up = p.y < HORIZON_Y - gap - 1;
      const down = p.y > HORIZON_Y + gap + 1;
      if (up || down) {
        drop.setAttribute('x1', f2(p.x));
        drop.setAttribute('x2', f2(p.x));
        drop.setAttribute('y1', f2(up ? p.y + gap : p.y - gap));
        drop.setAttribute('y2', String(HORIZON_Y));
      }
      drop.style.display = up || down ? '' : 'none';
    }
    if (p.clear !== wrote.clear || p.vis !== wrote.vis) {
      // behind the range or under the horizon: the disc dimmed and its ring gone
      disc.setAttribute('opacity', f2(HIDDEN + (1 - HIDDEN) * p.clear));
      ring.setAttribute('opacity', f2(0.5 * p.clear));
      sunG.setAttribute('opacity', f2(p.vis));
      drop.setAttribute('opacity', f2(p.vis * (0.3 + 0.3 * p.clear)));
    }
    wrote = { x: p.x, y: p.y, clear: p.clear, vis: p.vis };
  }

  function paintArc(arc: Arc, tod: number, sunAlt: number): void {
    const split = Math.floor(tod / SLOT_MS);
    // under the horizon the path is drawn only while the sun is down there, and only on its side of the day
    const under = sunAlt < 0;
    // a faint dot is left out where the sun's disc lies over it (the dimmed disc would show it through)
    const at = tod / SLOT_MS;
    const covered = Math.floor(at + COVER) * SLOTS + Math.ceil(at - COVER);
    if (!arcDirty && split === wroteSplit && under === wroteUnder && covered === wroteCovered) return;
    const d = { past: '', pastH: '', ahead: '', aheadH: '', under: '', hidden: '' };
    for (let k = 0; k < SLOTS; k++) {
      const a = arc.a[k];
      const x = arc.x[k];
      if (a <= ALT_NIGHT + 1 || x < 0 || x > W) continue;
      const seg = `M${f1(x)} ${f1(arc.y[k])}h.01`;
      const far = Math.abs(k - at) >= COVER;
      if (a < 0) {
        if (under && far && Math.abs(k - at) < UNDER_SLOTS) d.under += seg;
      } else if (arc.b[k] > 0.5) {
        if (far) d.hidden += seg;
      } else if (k % PER_HOUR === 0) k <= split ? (d.pastH += seg) : (d.aheadH += seg);
      else k <= split ? (d.past += seg) : (d.ahead += seg);
    }
    for (const key of Object.keys(d) as (keyof typeof d)[]) {
      if (dotsD[key] === d[key]) continue;
      dotsD[key] = d[key];
      dots[key].setAttribute('d', d[key]);
      counts.arc++;
    }
    arcDirty = false;
    wroteSplit = split;
    wroteUnder = under;
    wroteCovered = covered;
  }

  /** The words: worked out once for each minute shown (and when the small-caps line changes), not for every instant fed. */
  function writeText(): void {
    const minute = Math.floor(target / 60000);
    if (minute === wroteMinute && label === wroteText[0]) return;
    wroteMinute = minute;
    const t = describe(target);
    const next = [label, t.when, t.sun, t.weather];
    const els = [whatEl, whenEl, sunEl, wxEl];
    for (let i = 0; i < 4; i++) {
      if (next[i] === wroteText[i]) continue;
      wroteText[i] = next[i];
      els[i].textContent = next[i] || ' ';
      counts.text++;
    }
    if (fig) fig.dataset.mode = replaying ? 'replay' : 'still';
  }

  /** Draw the instant asked for at once: no easing. */
  function snap(): void {
    if (!fig || !W || !Number.isFinite(target)) return;
    cancelAnimationFrame(raf);
    raf = 0;
    ease = null;
    const day = dayStart(target);
    if (day !== curDay || arcDirty) {
      copyArc(shownArc, arcOf(day));
      arcDirty = true;
    }
    curDay = day;
    curTod = target - day;
    cur = place(target);
    shownMs = target;
    paintArc(shownArc, curTod, cur.alt);
    paintSun(cur, true);
    writeText();
    pending = false;
  }

  function startEase(): void {
    const day = dayStart(target);
    const at = place(day + curTod); // where the dot would stand on the new date's arc at the hour it shows now
    const toArc = arcOf(day);
    let fromArc: Arc | null = null;
    if (day !== curDay) {
      fromArc = newArc();
      copyArc(fromArc, shownArc);
    }
    ease = { t0: performance.now(), day, fromTod: curTod, offX: cur.x - at.x, offY: cur.y - at.y, fromArc, toArc };
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    raf = 0;
    if (!ease || !fig) return;
    const k = clamp01((now - ease.t0) / EASE_MS);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const tod = ease.fromTod + (target - ease.day - ease.fromTod) * e;
    const p = place(ease.day + tod);
    p.x += ease.offX * (1 - e);
    p.y += ease.offY * (1 - e);
    if (ease.fromArc) {
      const a = ease.fromArc;
      const b = ease.toArc;
      for (const key of ARC_KEYS) for (let i = 0; i < SLOTS; i++) shownArc[key][i] = a[key][i] + (b[key][i] - a[key][i]) * e;
      arcDirty = true;
    }
    curTod = tod;
    cur = p;
    paintArc(shownArc, tod, p.alt);
    paintSun(p, k >= 1);
    if (k < 1) {
      raf = requestAnimationFrame(frame);
      return;
    }
    curDay = ease.day;
    shownMs = target;
    ease = null;
  }

  /** An instant has been asked for: draw it, ease to it, or wait until there is something to draw on. */
  function go(prev: number): void {
    if (!fig || !W || !visible || document.hidden) {
      pending = true;
      return;
    }
    if (!Number.isFinite(shownMs) || calm.matches || pending) {
      snap();
      return;
    }
    writeText();
    const day = dayStart(target);
    if (ease) {
      // a replay's feed is chased by the ease already running; anything further starts again from where the dot is
      if (day !== ease.day || Math.abs(target - prev) > JUMP_MS) startEase();
      return;
    }
    if (day !== curDay || Math.abs(target - shownMs) > JUMP_MS) {
      startEase();
      return;
    }
    curTod = target - day;
    cur = place(target);
    shownMs = target;
    paintArc(shownArc, curTod, cur.alt);
    paintSun(cur);
  }

  // ---- the About: opens inline, never moves the page, never makes the rail scroll ----
  /** the nearest ancestor that would scroll if the rail's content outgrew it */
  function scroller(): HTMLElement | null {
    for (let e = host.parentElement; e && e !== document.body; e = e.parentElement) {
      const o = getComputedStyle(e).overflowY;
      if (o === 'auto' || o === 'scroll') return e;
    }
    return null;
  }
  function fit(): void {
    if (!fig) return;
    for (const it of items) it.el.hidden = false;
    if (!about.open) return;
    const box = scroller();
    if (!box) return;
    // too tall: the rail would scroll, or (it is a flex column) another of its blocks is squeezed under its own text,
    // measured against how that block stands with the About's text out of the way
    const others = [...box.children].filter((c) => !c.contains(host));
    const spill = (c: Element) => c.scrollHeight - c.clientHeight;
    const text = about.lastElementChild as HTMLElement;
    text.style.display = 'none';
    const rest = others.map(spill);
    text.style.display = '';
    const over = () => box.scrollHeight > box.clientHeight + 0.5 || others.some((c, i) => spill(c) > rest[i] + 0.5);
    const order = [...items].sort((a, b) => a.keep - b.keep);
    for (const it of order) {
      if (!over() || it === order[order.length - 1]) break;
      it.el.hidden = true;
    }
  }
  /** Whatever else answers a click on a summary (focus, scroll anchoring, the room's own handler), the page stays. */
  let intent = 0;
  const scrolled = () => (intent = performance.now());
  function holdPage(): void {
    const y = window.scrollY;
    const at = performance.now();
    const back = () => {
      if (intent > at || Math.abs(window.scrollY - y) < 0.5) return;
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    };
    requestAnimationFrame(() => {
      back();
      requestAnimationFrame(back);
    });
    window.setTimeout(back, 120);
  }
  /** While the About is open, what else is in the rail may change height under it (a new caption): fit again. */
  const railWatch = new ResizeObserver(() => {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => {
      fitQueued = false;
      fit();
    });
  });
  let fitQueued = false;
  function onToggle(): void {
    railWatch.disconnect();
    fit();
    const box = about.open ? scroller() : null;
    if (box) for (const c of box.children) if (!c.contains(host)) railWatch.observe(c);
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !fig || !about.open) return;
    const inside = about.contains(document.activeElement);
    about.open = false;
    if (inside) about.querySelector('summary')?.focus({ preventScroll: true });
  }

  // ---- what it watches ----
  const io = new IntersectionObserver((entries) => {
    const was = visible;
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !was && pending) snap();
  });
  const ro = new ResizeObserver((entries) => {
    const w = entries[entries.length - 1].contentRect.width;
    if (fig && Math.abs(w - W) >= 0.5) {
      layout(w);
      fit();
    }
  });
  const onWide = () => {
    if (wide.matches) {
      build();
      layout(host.clientWidth);
    } else unbuild();
  };
  const onShow = () => {
    if (!document.hidden && pending && visible) snap();
  };
  const onResize = () => fit();
  wide.addEventListener('change', onWide);
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('resize', onResize);
  for (const ev of ['wheel', 'touchmove'] as const) window.addEventListener(ev, scrolled, { passive: true });
  ro.observe(host);
  if (wide.matches && Number.isFinite(target)) {
    build();
    layout(host.clientWidth);
  }

  return {
    setInstant(ms, o) {
      if (destroyed || !Number.isFinite(ms)) return;
      counts.calls++;
      const prev = target;
      target = ms;
      replaying = !!o?.replay;
      label = o?.replay ?? o?.label ?? stillLabel;
      if (!fig && wide.matches) {
        build();
        layout(host.clientWidth);
        return;
      }
      go(prev);
    },
    setInk(css) {
      host.style.color = css;
    },
    destroy() {
      destroyed = true;
      unbuild();
      ro.disconnect();
      wide.removeEventListener('change', onWide);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('resize', onResize);
      for (const ev of ['wheel', 'touchmove'] as const) window.removeEventListener(ev, scrolled);
    },
    stats() {
      return {
        built: !!fig,
        width: W,
        height: HEIGHT,
        target,
        shown: shownMs,
        easing: !!ease,
        az: cur.az,
        alt: cur.alt,
        x: cur.x,
        y: cur.y,
        clear: cur.clear,
        horizonY: HORIZON_Y,
        dotWrites: counts.dot,
        arcWrites: counts.arc,
        textWrites: counts.text,
        calls: counts.calls,
        about: [items.filter((i) => !i.el.hidden).length, items.length],
      };
    },
  };
}
