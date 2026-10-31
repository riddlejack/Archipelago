// The atlas's client: where everything sits in the window, the replay of the trips on its own clock, and what the
// pointer does. The markup, the data and the styles are _Atlas.astro; the map's arithmetic is _atlas-proj.ts.
//
// One picture of the state, a View, is worked out either from the replay's clock (viewAt) or from the place the
// pointer chose (viewOf), and apply() writes only what differs from the last one: so a pinned time, a resumed replay
// and a hover all draw through the same path and none depends on what came before it. The animation frame runs only
// while the replay is moving: not while paused, held by the pointer, off screen, or in a hidden tab. Layout is read
// on resize only. What moves is moved by transform and opacity, except the line that brightens behind the mark,
// which is one stroke-dashoffset on a short path.
//
//   ?stop=<place id>   pins that place as the pointer would select it; nothing plays
//   ?t=<seconds>       pins the replay at that time into its loop; nothing plays
//   ?play=0            starts paused (the Play control starts it)
//   ?oval=0 | still, ?ovalt=<seconds>   the auroral oval: off, its still, its clock pinned (_atlas-oval.ts)
//
// Events: a click on a photograph (on the map, in the list or on the card) fires `home:open-photo` on document with
// { photo, place }. While the page's viewer is open (`home:viewer` on document, state open or show, until close) the
// replay and the oval hold. Nothing here listens to the wheel or to touch scrolling.
import { ATLAS_H, ATLAS_W, atlasLayout, type AtlasLayout } from './_atlas-proj';
import { OVAL_RECT, mountOval, type OvalGuard, type OvalHandle, type OvalRecord } from './_atlas-oval';

/** The auroral oval over the north of the map (_atlas-oval.ts), its line of text, and Abisko selected from the band. */
export const SHOW_OVAL = true;
/** A drawn postmark beside the card's text for a place no room holds (its name round a ring, the photograph's date). */
export const SHOW_POSTMARKS = true;
/** The atlas's top row: the relief's own Arctic sea colour (the median of its sea along the top), which the land, the coast and the oval's light ease out of over the first 110 px. Also the section's `--atlas-top`. */
export const ATLAS_TOP = '#11171c';
/** The atlas's bottom row, under the night bar: where the next section starts. */
export const ATLAS_FOOT = '#0b0d0d';

/** The bands atlasLayout keeps clear: the top (the oval's light and its line of text) and the bottom (the 116-night bar). */
export const ATLAS_BANDS = { top: 96, bottom: 150 } as const;
/** Under this width nothing replays, the map fits the width and the places are listed under it. */
export const ATLAS_PHONE_QUERY = '(max-width: 959px)';

export interface AtlasPlace {
  id: string;
  name: string;
  /** base: Vienna. door: its room is ready. photo: a photograph. dot: a name and dates. */
  kind: 'base' | 'door' | 'photo' | 'dot';
  /** Map units. A place off the map (`edge`) has none of its own: its end is on the window's edge. */
  x: number;
  y: number;
  /** Off the map: the bearing on leaving Vienna, degrees clockwise from north, and what the bar reads there. */
  edge?: { bearing: number; read: string };
  /** The colour it takes when selected. */
  accent: string;
  /** Whether a card (a photograph) exists for it. */
  card: boolean;
  /** width / height of its photograph */
  aspect?: number;
  /** photo id, for home:open-photo */
  photo?: string;
  /** the room's address: a door */
  href?: string;
  /** Its stays as [day it arrived, day it left], days counted from the first day of the semester. */
  stays: [number, number][];
}

export interface AtlasChain {
  /** The places it stops at, in order (Vienna at both ends is left out). */
  stops: string[];
  /** Each stop's stay, [day arrived, day left]. */
  stays: [number, number][];
  /** Each straight line of the trip as flat x, y pairs in map units: Vienna to the first stop, ..., the last stop to Vienna. */
  legs: number[][];
  /** Each line's length over the Earth, km. */
  km: number[];
}

export interface AtlasData {
  /** Days in the semester, first to last inclusive. */
  days: number;
  /** Nights in the semester. */
  nights: number;
  vienna: [number, number];
  places: AtlasPlace[];
  chains: AtlasChain[];
  /** The chain the replay opens on (its first stop is selected at time zero). */
  opens: number;
  /** Which place each day belongs to. */
  dayPlace: string[];
  /** The westmost land (mainland and large islands), map units, in rows of `coastStep` map units from the top. */
  coast: number[];
  coastStep: number;
  /** What a phone shows of the map: x, y, width, height in map units. */
  crop: [number, number, number, number];
  /** The auroral oval's record (absent when SHOW_OVAL is off). */
  oval?: OvalRecord;
}

interface Seg {
  kind: 'rest' | 'leg' | 'wait';
  t0: number;
  t1: number;
  /** Which line is lit: a chain's index, or chains.length + i for the i-th place off the map; -1 for none. */
  line: number;
  /** rest: the place selected. */
  place: string | null;
  /** The accent while this runs, and the card showing. */
  accent: string;
  card: string;
  /** leg: its points (map units) and the running length along them; `edge` instead for a line to the window's edge. */
  pts?: number[];
  cum?: number[];
  edge?: string;
  back?: boolean;
  /** leg: the line home to Vienna. */
  home?: boolean;
  /** How much of the line is lit at the start and at the end, 0 to 1. */
  p0: number;
  p1: number;
  /** The bar's day at the start and at the end. */
  d0: number;
  d1: number;
  /** What the bar reads instead of a night (a place off the semester). */
  read?: string;
}

interface View {
  sel: string | null;
  accent: string;
  /** The place whose card shows; null keeps whichever is showing. */
  card: string | null;
  lead: boolean;
  /** How much of each line is lit (chains, then the places off the map). */
  lit: number[];
  /** The travelling mark in map units, or null when the selected place's own mark stands for it. */
  at: [number, number] | null;
  day: number;
  read: string;
  /** The playhead is off the semester (parked at the bar's end). */
  off: boolean;
}

const REST_PHOTO = 2.6;
const REST_DOT = 0.8;
const WAIT_HOME = 0.35;
const LEG_MIN = 0.6;
const LEG_MAX = 1.8;
/** The straight line that takes the longest leg time: about Vienna to Jerusalem. */
const LEG_FULL_KM = 2400;
const RESUME_MS = 3000;
const HIT_RADIUS = 16;
/** Px of sea kept between a card's photograph and the nearest land. */
const LAND_GAP = 10;

/**
 * The most luminance the oval's light may have under text of each ink, so the text keeps 4.5 to 1 on the painted
 * pixels with the relief under the light: cream and the accents, the soft ink, the muted ink.
 */
const CAP_INK = 0.034;
const CAP_SOFT = 0.026;
const CAP_MUTED = 0.018;
/** Where the oval's line of text starts, map units from the left: the open sea east of Jan Mayen, north of Norway. */
const NOTE_X = 1035;
/** Px over which the light is let back up to its own brightness away from a piece of text. */
const GUARD_FEATHER = 22;
/** The least width (px) a card's words may be squeezed to for its postmark to sit beside them; under it the postmark is left out. */
const WORDS_MIN = 230;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

export function mountAtlas(root: HTMLElement): void {
  const dataEl = root.querySelector<HTMLScriptElement>('[data-atlas-data]');
  const view = root.querySelector<HTMLElement>('[data-atlas-view]');
  const map = root.querySelector<HTMLElement>('[data-atlas-map]');
  const svg = root.querySelector<SVGSVGElement>('[data-atlas-svg]');
  if (!dataEl || !view || !map || !svg) return;
  const data: AtlasData = JSON.parse(dataEl.textContent ?? '{}');
  const q = new URLSearchParams(location.search);
  const ovalCanvas = root.querySelector<HTMLCanvasElement>('[data-oval]');
  if (root.hasAttribute('data-bare')) {
    // the lab's ?bare=1&oval=1: the relief, the coast and the oval, nothing else
    if (q.get('oval') === '1' && ovalCanvas && data.oval) {
      const alone = mountOval(ovalCanvas, data.oval, { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
      new ResizeObserver(() => alone?.layout(ovalCanvas.clientWidth, ovalCanvas.clientHeight, [])).observe(ovalCanvas);
    }
    return;
  }

  const placeById = new Map(data.places.map((p) => [p.id, p]));
  const edges = data.places.filter((p) => p.edge);
  const nLines = data.chains.length + edges.length;
  const lineOfEdge = new Map(edges.map((p, i) => [p.id, data.chains.length + i]));

  // --- the elements ------------------------------------------------------------------------------------------------
  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel);
  const placeEl = new Map<string, SVGGElement>();
  for (const el of root.querySelectorAll<SVGGElement>('[data-place]')) placeEl.set(el.dataset.place!, el);
  const nameEl = new Map<string, SVGTextElement>();
  const moreEl = new Map<string, SVGTextElement>();
  for (const [id, el] of placeEl) {
    const n = el.querySelector<SVGTextElement>('[data-name]');
    if (n) nameEl.set(id, n);
    const m = el.querySelector<SVGTextElement>('[data-more]');
    if (m) moreEl.set(id, m);
  }
  /** Each name as the page set it: where it sits beside its mark. */
  const nameAt = new Map([...nameEl].map(([id, el]) => [id, { x: Number(el.getAttribute('x')), anchor: el.getAttribute('text-anchor') ?? 'start' }]));
  const litEl: SVGElement[] = [];
  for (let i = 0; i < nLines; i++) litEl.push($<SVGElement>(`[data-lit="${i}"]`)!);
  /** The seas' names: where each is centred (map units) and its lines of text. */
  const seas = [...root.querySelectorAll<SVGGElement>('[data-sea]')].map((el) => {
    const [x, y] = (el.getAttribute('transform') ?? '').match(/-?[\d.]+/g)!.map(Number);
    return { el, x, y, lines: [...el.querySelectorAll<SVGTextElement>('text')] };
  });
  const faintEl = data.chains.map((_, i) => $<SVGElement>(`[data-trip="${i}"]`)!);
  const edgeLine = new Map<string, SVGLineElement[]>();
  for (const p of edges) edgeLine.set(p.id, [...root.querySelectorAll<SVGLineElement>(`[data-edge-line="${p.id}"]`)]);
  const mover = $<SVGGElement>('[data-mover]')!;
  const leader = $<SVGLineElement>('[data-leader]')!;
  const cardsBox = $<HTMLElement>('[data-cards]')!;
  const cardEl = new Map<string, HTMLElement>();
  for (const el of root.querySelectorAll<HTMLElement>('[data-card]')) cardEl.set(el.dataset.card!, el);
  const titleEl = $<HTMLElement>('[data-atlas-title]')!;
  const track = $<HTMLElement>('[data-track]')!;
  const playhead = $<HTMLElement>('[data-playhead]')!;
  const readEl = $<HTMLElement>('[data-read]')!;
  const readText = $<HTMLElement>('[data-read-text]')!;
  const playBtn = $<HTMLButtonElement>('[data-play]');
  const stayEls = [...root.querySelectorAll<HTMLElement>('[data-stay]')];
  const listEls = [...root.querySelectorAll<HTMLElement>('[data-list-place]')];
  const noteEl = $<HTMLElement>('[data-oval-note]');
  /** The page's own lines of text that the oval's light could reach, with the luminance the light may have under each. */
  const proseEls: [HTMLElement, number][] = [
    ...[...root.querySelectorAll<HTMLElement>('.atlas__label, .atlas__h, .atlas__do, .atlas__big')].map((el): [HTMLElement, number] => [el, CAP_INK]),
    ...[...root.querySelectorAll<HTMLElement>('.atlas__say span:not(.atlas__do), .atlas__num:not(.atlas__big)')].map((el): [HTMLElement, number] => [el, CAP_SOFT]),
  ];

  // --- the replay's timeline ---------------------------------------------------------------------------------------
  const lengths = (pts: number[]) => {
    const cum = [0];
    for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
    return cum;
  };
  /** Each trip's whole line: its points in map units and the running length along them. */
  const chainLine = data.chains.map((c) => {
    const pts: number[] = [];
    c.legs.forEach((leg, i) => {
      for (let k = i === 0 ? 0 : 2; k < leg.length; k++) pts.push(leg[k]);
    });
    return { pts, cum: lengths(pts) };
  });
  /**
   * Where a line passes under a name, as stretches of its length out of 1000, in order: the line is left out there
   * (a gap in its dashes, no shape behind the name), so no name is ever crossed by a line.
   */
  function gapsOf(pts: number[], cum: number[], boxes: number[][]): [number, number][] {
    const whole = cum[cum.length - 1] || 1;
    const found: [number, number][] = [];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const [x0, y0, dx, dy] = [pts[i], pts[i + 1], pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]];
      const from = cum[i / 2];
      const len = cum[i / 2 + 1] - from;
      if (!len) continue;
      for (const b of boxes) {
        // the part of this straight piece inside the box (Liang and Barsky)
        let t0 = 0;
        let t1 = 1;
        const clip = (p: number, q: number) => {
          if (p === 0) return q >= 0;
          const r = q / p;
          if (p < 0) {
            if (r > t1) return false;
            if (r > t0) t0 = r;
          } else {
            if (r < t0) return false;
            if (r < t1) t1 = r;
          }
          return true;
        };
        if (clip(-dx, x0 - b[0]) && clip(dx, b[2] - x0) && clip(-dy, y0 - b[1]) && clip(dy, b[3] - y0) && t1 > t0) found.push([((from + t0 * len) / whole) * 1000, ((from + t1 * len) / whole) * 1000]);
      }
    }
    found.sort((a, b) => a[0] - b[0]);
    const out: [number, number][] = [];
    for (const g of found) {
      const top = out[out.length - 1];
      if (top && g[0] <= top[1] + 0.01) top[1] = Math.max(top[1], g[1]);
      else out.push([g[0], g[1]]);
    }
    return out;
  }
  /** The dashes that draw a line from its start as far as `upTo` (out of 1000), leaving its gaps out. */
  function dashes(gaps: [number, number][], upTo: number): string {
    const parts: number[] = [];
    let at = 0;
    for (const [g0, g1] of gaps) {
      if (g0 >= upTo) break;
      parts.push(Math.max(0, g0 - at), Math.min(g1, upTo) - g0);
      at = g1;
    }
    if (at < upTo) parts.push(upTo - at, 2000);
    else parts.push(0, 2000);
    return parts.map((n) => n.toFixed(1)).join(' ');
  }
  const legTime = (km: number) => LEG_MIN + (LEG_MAX - LEG_MIN) * clamp(km / LEG_FULL_KM, 0, 1);
  const restTime = (id: string) => (placeById.get(id)!.card ? REST_PHOTO : REST_DOT);
  const last = data.days - 1;

  function timeline(): { segs: Seg[]; total: number } {
    type Trip = { segs: Seg[]; start: number; end: number; semester: boolean };
    const trips: Trip[] = data.chains.map((c, ci) => {
      const cums = c.legs.map(lengths);
      const whole = cums.reduce((n, cum) => n + cum[cum.length - 1], 0);
      const segs: Seg[] = [];
      let done = 0;
      c.legs.forEach((pts, li) => {
        const len = cums[li][cums[li].length - 1];
        const day = li === 0 ? c.stays[0][0] : c.stays[li - 1][1];
        segs.push({ kind: 'leg', t0: 0, t1: legTime(c.km[li]), line: ci, place: null, accent: '', card: '', pts, cum: cums[li], home: li === c.legs.length - 1, p0: done / whole, p1: (done + len) / whole, d0: day, d1: day });
        done += len;
        if (li < c.stops.length) segs.push({ kind: 'rest', t0: 0, t1: restTime(c.stops[li]), line: ci, place: c.stops[li], accent: '', card: '', p0: done / whole, p1: done / whole, d0: c.stays[li][0], d1: c.stays[li][1] });
      });
      return { segs, start: c.stays[0][0], end: c.stays[c.stays.length - 1][1], semester: true };
    });
    const away: Trip[] = edges.map((p) => {
      const line = lineOfEdge.get(p.id)!;
      const read = p.edge!.read;
      const leg = (back: boolean): Seg => ({ kind: 'leg', t0: 0, t1: LEG_MAX, line, place: null, accent: '', card: '', edge: p.id, back, home: back, p0: back ? 1 : 0, p1: 1, d0: last, d1: last, read });
      return { segs: [leg(false), { kind: 'rest', t0: 0, t1: REST_PHOTO, line, place: p.id, accent: '', card: '', p0: 1, p1: 1, d0: last, d1: last, read }, leg(true)], start: last, end: last, semester: false };
    });
    // Vienna itself, once a loop, as the semester begins again: its postcard while the bar runs from the first day.
    const base = data.places.find((p) => p.kind === 'base')!;
    const home: Trip = { segs: [{ kind: 'rest', t0: 0, t1: REST_PHOTO, line: -1, place: base.id, accent: '', card: '', p0: 0, p1: 0, d0: 0, d1: trips[0].start }], start: 0, end: trips[0].start, semester: false };

    const order: Trip[] = [...trips.slice(data.opens), ...away, home, ...trips.slice(0, data.opens)];
    const segs: Seg[] = [];
    order.forEach((trip, i) => {
      const next = order[(i + 1) % order.length];
      segs.push(...trip.segs);
      if (trip === home || next === home) return;
      const wait: Seg = { kind: 'wait', t0: 0, t1: WAIT_HOME, line: -1, place: null, accent: '', card: '', p0: 0, p1: 0, d0: trip.end, d1: trip.end };
      if (!trip.semester) wait.read = trip.segs[0].read;
      segs.push(wait);
      // The days in Vienna between two trips pass while the mark flies home, waits and flies out again.
      if (trip.semester) {
        const to = next.semester ? next.start : last;
        const run = [trip.segs[trip.segs.length - 1], wait, ...(next.semester ? [next.segs[0]] : [])];
        const whole = run.reduce((n, s) => n + s.t1, 0);
        let at = 0;
        for (const s of run) {
          s.d0 = trip.end + ((to - trip.end) * at) / whole;
          at += s.t1;
          s.d1 = trip.end + ((to - trip.end) * at) / whole;
        }
      }
    });
    // Time zero is the arrival at the opening trip's first stop: its flight out closes the loop.
    segs.push(segs.shift()!);
    let t = 0;
    for (const s of segs) {
      s.t0 = t;
      t += s.t1;
      s.t1 = t;
    }
    // The card and the accent each stretch carries: a rest's own; a line's, the stop it is flying to (the stop it left, on the way home).
    let card = '';
    let accent = '';
    for (let round = 0; round < 2; round++)
      for (const s of segs) {
        if (s.kind === 'rest') {
          const p = placeById.get(s.place!)!;
          if (p.card) card = p.id;
          accent = p.accent;
        }
        s.card = card;
        s.accent = accent;
      }
    for (let i = 2 * segs.length - 1, coming = ''; i >= 0; i--) {
      const s = segs[i % segs.length];
      if (s.kind === 'rest') coming = placeById.get(s.place!)!.accent;
      else if (s.kind === 'leg' && !s.home && coming) s.accent = coming;
    }
    return { segs, total: t };
  }
  const { segs, total } = timeline();
  root.dataset.loop = total.toFixed(2);

  // --- layout: read on resize, then written ------------------------------------------------------------------------
  const phoneQuery = matchMedia(ATLAS_PHONE_QUERY);
  const stillQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let phone = phoneQuery.matches;
  let L: AtlasLayout = atlasLayout(2000, 1200, ATLAS_BANDS);
  let viewW = 0;
  let viewH = 0;
  let trackW = 0;
  let readW = 0;
  /** Each place's mark in the view's px; a place off the map: the end of its line, just inside the edge. */
  const at = new Map<string, [number, number]>();
  /** The same in map units for the places off the map. */
  const edgeEnd = new Map<string, [number, number]>();
  /** Each label's box in the view's px: [left, top, right, bottom]. */
  const labelBox = new Map<string, [number, number, number, number]>();
  /** For a plain dot: the labels its own longer label would run into, hidden while it shows. */
  const yields = new Map<string, Element[]>();
  /** Each card's photograph in the view's px: [left, top, width, height]. */
  const cardBox = new Map<string, [number, number, number, number]>();
  /** Each trip's line: where it passes under a name. */
  let gaps: [number, number][][] = data.chains.map(() => []);
  /** Each shown name's box in map units, a little padded. */
  const nameBoxOf = new Map<string, number[]>();
  /** The seas' names, in map units: the leader leaves a gap under them too. */
  let seaBoxes: (number[] | null)[] = [];
  let viewRect: DOMRect | null = null;
  /** The auroral oval over the north of the map; null where it is off or WebGL2 is not to be had. */
  let oval: OvalHandle | null = null;

  const toMap = (px: number, py: number): [number, number] => [(px - L.x) / L.scale, (py - L.y) / L.scale];
  const toView = (x: number, y: number): [number, number] => [L.x + L.scale * x, L.y + L.scale * y];

  function textBox(el: SVGTextElement, origin: [number, number], width: number, size: number): [number, number, number, number] {
    const x = Number(el.getAttribute('x'));
    const y = Number(el.getAttribute('y'));
    const anchor = el.getAttribute('text-anchor');
    const left = origin[0] + (anchor === 'end' ? x - width : anchor === 'middle' ? x - width / 2 : x);
    return [left, origin[1] + y - size * 0.86, left + width, origin[1] + y + size * 0.3];
  }
  const overlap = (a: number[], b: number[], pad = 2) => a[0] < b[2] + pad && a[2] > b[0] - pad && a[1] < b[3] + pad && a[3] > b[1] - pad;

  function layout(): void {
    // reads
    phone = phoneQuery.matches;
    viewW = view!.clientWidth;
    viewH = view!.clientHeight;
    const titleBottom = titleEl.offsetTop + titleEl.offsetHeight;
    trackW = track.clientWidth;
    readW = readEl.offsetWidth;
    const nameSize = phone ? 12 : viewW >= 1600 ? 13 : 12;
    svg!.style.setProperty('--name', `${nameSize}px`);
    const widths = new Map<SVGTextElement, number>();
    for (const el of [...nameEl.values(), ...moreEl.values()]) widths.set(el, el.getComputedTextLength());
    const seaSize = seas.map((s) => (getComputedStyle(s.el).display === 'none' ? null : [Math.max(...s.lines.map((t) => t.getComputedTextLength())), s.lines.length * 15]));
    const viewBox = view!.getBoundingClientRect();
    const noteSize = noteEl ? [noteEl.offsetWidth, noteEl.offsetHeight] : null;
    const numbersLeft = (root.querySelector<HTMLElement>('.atlas__numbers')?.getBoundingClientRect().left ?? viewBox.right) - viewBox.left;
    const prose = proseEls.map(([el, cap]) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - viewBox.left, y: r.top - viewBox.top, w: r.width, h: r.height, cap };
    });
    viewRect = null;

    // the map
    if (phone) {
      const [cx, cy, cw] = data.crop;
      const scale = viewW / cw;
      L = { scale, x: -cx * scale, y: -cy * scale, width: ATLAS_W * scale, height: ATLAS_H * scale, kmPerPx: 0, spanInside: true };
    } else L = atlasLayout(viewW, viewH, ATLAS_BANDS);
    map!.style.width = `${L.width}px`;
    map!.style.left = `${L.x}px`;
    map!.style.top = `${L.y}px`;
    // the window's own corner and height inside the map's box: the atlas's edges sit there
    map!.style.setProperty('--vx', `${(-L.x).toFixed(2)}px`);
    map!.style.setProperty('--vy', `${(-L.y).toFixed(2)}px`);
    map!.style.setProperty('--vh', `${viewH}px`);
    svg!.style.setProperty('--inv', (1 / L.scale).toFixed(5));
    // where the places crowd (a small window), the marks draw a little smaller
    svg!.style.setProperty('--k', clamp(L.scale / 0.8, 0.8, 1).toFixed(3));

    // the places, and the two lines that leave the map
    const vienna = toView(data.vienna[0], data.vienna[1]);
    for (const p of data.places) {
      if (!p.edge) {
        at.set(p.id, toView(p.x, p.y));
        continue;
      }
      // Along its bearing from Vienna to the window's edge, stopping a little inside it.
      const a = (p.edge.bearing * Math.PI) / 180;
      const [dx, dy] = [Math.sin(a), -Math.cos(a)];
      const inset = phone ? 14 : 20;
      const bottom = phone ? viewH - inset : viewH - ATLAS_BANDS.bottom;
      const tx = dx > 0 ? (viewW - inset - vienna[0]) / dx : dx < 0 ? (inset - vienna[0]) / dx : Infinity;
      const ty = dy > 0 ? (bottom - vienna[1]) / dy : dy < 0 ? (inset - vienna[1]) / dy : Infinity;
      const reach = Math.min(tx, ty);
      const end: [number, number] = [vienna[0] + dx * reach, vienna[1] + dy * reach];
      at.set(p.id, end);
      const m = toMap(end[0], end[1]);
      edgeEnd.set(p.id, m);
      for (const line of edgeLine.get(p.id) ?? []) {
        line.setAttribute('x2', m[0].toFixed(2));
        line.setAttribute('y2', m[1].toFixed(2));
      }
      placeEl.get(p.id)!.setAttribute('transform', `translate(${m[0].toFixed(2)} ${m[1].toFixed(2)})`);
      // the name sits inside the window whichever edge the line leaves by: beside the end at the top or bottom, above it at a side
      const name = nameEl.get(p.id)!;
      const [nx, ny, anchor] = ty < tx ? [dx < 0 ? 13 : -13, dy < 0 ? 6 : -1, dx < 0 ? 'start' : 'end'] : [dx > 0 ? 6 : -6, -11, dx > 0 ? 'end' : 'start'];
      name.setAttribute('x', String(nx));
      name.setAttribute('y', String(ny));
      name.setAttribute('text-anchor', anchor);
    }
    for (const el of [...placeEl.values(), ...seas.map((sea) => sea.el)]) el.removeAttribute('data-yield');
    // On a phone only the selected place's name shows: one that would run off the map sits on the other side of its mark.
    for (const [id, el] of nameEl) {
      if (placeById.get(id)!.edge) continue;
      let { x, anchor } = nameAt.get(id)!;
      if (phone) {
        const w = widths.get(el)!;
        const left = at.get(id)![0] + (anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x);
        if (left + w > viewW - 6) [x, anchor] = [-(Math.abs(x) || 9), 'end'];
        else if (left < 6) [x, anchor] = [Math.abs(x) || 9, 'start'];
      }
      if (el.getAttribute('text-anchor') !== anchor || Number(el.getAttribute('x')) !== x) {
        el.setAttribute('x', String(x));
        el.setAttribute('text-anchor', anchor);
      }
    }
    labelBox.clear();
    for (const [id, el] of nameEl) labelBox.set(id, textBox(el, at.get(id)!, widths.get(el)!, id === 'vienna' ? 17 : nameSize));
    // the lines leave a gap under every name
    nameBoxOf.clear();
    for (const [id, b] of labelBox) if (!phone || placeById.get(id)!.kind === 'base' || placeById.get(id)!.edge) nameBoxOf.set(id, [...toMap(b[0] - 3, b[1] - 2), ...toMap(b[2] + 3, b[3] + 2)]);
    const nameBoxes = [...nameBoxOf.values()];
    seaBoxes = seas.map((s, i) => {
      const size = seaSize[i];
      if (!size) return null;
      const [cx, cy] = toView(s.x, s.y);
      return [...toMap(cx - size[0] / 2 - 4, cy - size[1] / 2 - 2), ...toMap(cx + size[0] / 2 + 4, cy + size[1] / 2 + 2)];
    });
    gaps = chainLine.map((c) => gapsOf(c.pts, c.cum, nameBoxes));
    faintEl.forEach((el, i) => (el.style.strokeDasharray = gaps[i].length ? dashes(gaps[i], 1000) : ''));
    yields.clear();
    for (const [id, el] of moreEl) {
      const box = textBox(el, at.get(id)!, widths.get(el)!, 11);
      const [x0, y0] = toMap(box[0], box[1]);
      const [x1, y1] = toMap(box[2], box[3]);
      const names = [...labelBox].filter(([other, b]) => other !== id && overlap(box, b, 3)).map(([other]) => placeEl.get(other)!);
      yields.set(id, [...names, ...seas.filter((_, i) => seaBoxes[i] && overlap([x0, y0, x1, y1], seaBoxes[i]!, 0)).map((sea) => sea.el)]);
    }

    // the cards: each photograph as large as its slot allows without reaching the land
    if (!phone) {
      const m = clamp(0.06 * viewW - 60, 16, 60);
      const top = Math.round(titleBottom + clamp(0.01 * viewW - 3, 10, 16));
      const bandTop = viewH - ATLAS_BANDS.bottom;
      const slotW = Math.max(460, Math.round(0.35 * viewW));
      const slotH = Math.min(Math.round(0.28 * viewW), bandTop - top - clamp(0.055 * viewW, 84, 112));
      const coastAt = (py: number) => {
        const row = Math.floor((py - L.y) / L.scale / data.coastStep);
        const x = data.coast[clamp(row, 0, data.coast.length - 1)];
        return x === null || x === undefined ? Infinity : L.x + L.scale * x;
      };
      // the westmost land between the card's top and each height below it
      const reachTo: number[] = [];
      for (let y = top, lim = Infinity; y <= top + slotH + 2; y++) reachTo.push((lim = Math.min(lim, coastAt(y))));
      cardsBox.style.top = `${top}px`;
      for (const [id, el] of cardEl) {
        const aspect = placeById.get(id)!.aspect ?? 1.5;
        let w = Math.floor(Math.min(slotW, slotH * aspect));
        while (w > 160 && m + w + LAND_GAP > reachTo[Math.min(reachTo.length - 1, Math.ceil(w / aspect))]) w--;
        const h = Math.round(w / aspect);
        cardBox.set(id, [m, top, w, h]);
        el.style.setProperty('--w', `${w}px`);
        el.style.setProperty('--h', `${h}px`);
        for (const s of el.querySelectorAll<HTMLImageElement | HTMLSourceElement>('img, source')) s.sizes = `${w}px`;
        // a postmark sits beside the card's words on the sea: the words give it room (their line may wrap), or it is left out
        const mark = el.querySelector<SVGElement>(viewW >= 1600 ? '.postmark--l' : '.postmark--s');
        if (mark) {
          let reach = viewW;
          for (let y = top + h; y <= top + h + 112; y += 4) reach = Math.min(reach, coastAt(y));
          const room = Math.floor(reach - LAND_GAP - m - Number(mark.getAttribute('width')) - clamp(0.014 * viewW, 18, 30));
          el.style.setProperty('--words', `${Math.max(0, room)}px`);
          el.toggleAttribute('data-nomark', room < WORDS_MIN);
        }
      }
    } else {
      cardsBox.style.top = '';
      cardBox.clear();
      for (const el of cardEl.values()) {
        el.style.removeProperty('--w');
        el.style.removeProperty('--h');
        el.style.removeProperty('--words');
        el.removeAttribute('data-nomark');
        for (const s of el.querySelectorAll<HTMLImageElement | HTMLSourceElement>('img, source')) s.sizes = '100vw';
      }
    }
    // the oval: its line of text on the open sea north-west of Norway, past the end of the line that leaves for
    // Wyoming and clear of the title and the numbers; and every piece of text its light could reach
    if (oval) {
      const guards: OvalGuard[] = [];
      const ox = L.x + OVAL_RECT.x * L.scale;
      const oy = L.y + OVAL_RECT.y * L.scale;
      const ow = OVAL_RECT.w * L.scale;
      const oh = OVAL_RECT.h * L.scale;
      const guard = (b: number[], cap: number) => {
        if (b[2] < ox - GUARD_FEATHER || b[0] > ox + ow + GUARD_FEATHER || b[3] < oy - GUARD_FEATHER || b[1] > oy + oh + GUARD_FEATHER) return;
        guards.push({ x: b[0] - ox - 3, y: b[1] - oy - 2, w: b[2] - b[0] + 6, h: b[3] - b[1] + 4, cap, feather: GUARD_FEATHER });
      };
      if (noteEl && noteSize && !phone) {
        const away = [...labelBox].filter(([id]) => placeById.get(id)!.edge).map(([, b]) => b);
        const top = clamp(0.012 * viewH, 9, 14);
        // left of it: the title's own text and any name on the top edge that it would run into
        const left = Math.max(L.x + L.scale * NOTE_X, titleEl.offsetLeft + titleEl.offsetWidth + 28, ...away.filter((b) => b[1] < top + noteSize[1] + 6).map((b) => b[2] + 26));
        const x = Math.round(Math.min(left, numbersLeft - noteSize[0] - 28));
        noteEl.style.transform = `translate(${x}px, ${Math.round(top)}px)`;
        guard([x, top, x + noteSize[0], top + noteSize[1]], CAP_MUTED);
      } else if (noteEl) noteEl.style.transform = '';
      for (const [id, b] of labelBox) if (!phone || id === wanted?.sel || placeById.get(id)!.edge) guard(b, CAP_INK);
      for (const t of prose) guard([t.x, t.y, t.x + t.w, t.y + t.h], t.cap);
      seas.forEach((sea, i) => {
        const size = seaSize[i];
        if (!size) return;
        const [cx, cy] = toView(sea.x, sea.y);
        guard([cx - size[0] / 2, cy - size[1] / 2, cx + size[0] / 2, cy + size[1] / 2], CAP_MUTED);
      });
      oval.layout(ow, oh, guards);
    }
    root.dataset.ready = '';
    shown = null;
    draw();
  }

  // --- the two ways a View is made ---------------------------------------------------------------------------------
  const nightOf = (day: number) => `night ${clamp(Math.floor(day) + 1, 1, data.nights)} of ${data.nights}`;

  function pointOn(s: Seg, e: number): [number, number] {
    if (s.edge) {
      const end = edgeEnd.get(s.edge) ?? data.vienna;
      const k = s.back ? 1 - e : e;
      return [data.vienna[0] + (end[0] - data.vienna[0]) * k, data.vienna[1] + (end[1] - data.vienna[1]) * k];
    }
    const pts = s.pts!;
    const cum = s.cum!;
    const want = e * cum[cum.length - 1];
    let i = 1;
    while (i < cum.length - 1 && cum[i] < want) i++;
    const k = cum[i] === cum[i - 1] ? 0 : (want - cum[i - 1]) / (cum[i] - cum[i - 1]);
    return [pts[2 * i - 2] + (pts[2 * i] - pts[2 * i - 2]) * k, pts[2 * i - 1] + (pts[2 * i + 1] - pts[2 * i - 1]) * k];
  }

  let cursor = 0;
  function viewAt(t: number): View {
    if (t < segs[cursor].t0) cursor = 0;
    while (cursor < segs.length - 1 && t >= segs[cursor].t1) cursor++;
    const s = segs[cursor];
    const u = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
    const lit = new Array<number>(nLines).fill(0);
    const day = s.d0 + (s.d1 - s.d0) * u;
    const v: View = { sel: null, accent: s.accent, card: s.card, lead: false, lit, at: data.vienna, day, read: s.read ?? nightOf(s.kind === 'rest' ? Math.min(day, s.d1 - 1e-6) : day), off: Boolean(s.read) };
    if (s.kind === 'rest') {
      v.sel = s.place;
      v.at = null;
      v.lead = placeById.get(s.place!)!.card;
      if (s.line >= 0) lit[s.line] = s.p0;
    } else if (s.kind === 'leg') {
      const e = ease(u);
      v.at = pointOn(s, e);
      lit[s.line] = s.p0 + (s.p1 - s.p0) * e;
    }
    return v;
  }

  function viewOf(id: string, day?: number): View {
    const p = placeById.get(id)!;
    const lit = new Array<number>(nLines).fill(0);
    data.chains.forEach((c, i) => {
      if (c.stops.includes(id)) lit[i] = 1;
    });
    if (p.edge) lit[lineOfEdge.get(id)!] = 1;
    const d = day ?? (p.edge ? last : (p.stays[0]?.[0] ?? 0));
    return { sel: id, accent: p.accent, card: p.card ? id : null, lead: p.card, lit, at: null, day: d, read: p.edge ? p.edge.read : nightOf(d), off: Boolean(p.edge) };
  }

  /** Where the replay takes up again from a place the pointer chose: its rest, or the moment the bar passes that day. */
  function timeOf(id: string, day?: number): number {
    const rests = segs.filter((s) => s.kind === 'rest' && s.place === id);
    const rest = day === undefined ? [...rests].sort((a, b) => a.d0 - b.d0)[0] : rests.find((s) => day >= s.d0 && day <= s.d1);
    if (rest) return rest.t0;
    if (day === undefined) return 0;
    const s = segs.find((g) => !g.read && g.d1 > g.d0 && day >= g.d0 && day <= g.d1);
    return s ? s.t0 + ((day - s.d0) / (s.d1 - s.d0)) * (s.t1 - s.t0) : 0;
  }

  // --- apply: write what differs -----------------------------------------------------------------------------------
  let shown: View | null = null;
  let wanted: View | null = null;
  let cardShown = [...cardEl].find(([, el]) => el.hasAttribute('data-on'))?.[0] ?? '';
  let cardWanted = cardShown;

  /** A card's photograph, asked for (once) and decoded: a card is only ever shown with its photograph in it. */
  async function loadCard(el: HTMLElement): Promise<void> {
    const img = el.querySelector<HTMLImageElement>('img')!;
    for (const s of el.querySelectorAll<HTMLImageElement | HTMLSourceElement>('[data-srcset]')) {
      s.srcset = s.dataset.srcset!;
      delete s.dataset.srcset;
    }
    if (img.dataset.src) {
      img.src = img.dataset.src;
      delete img.dataset.src;
    }
    img.loading = 'eager';
    try {
      await img.decode();
    } catch {
      // a photograph that cannot be decoded leaves the card that is showing in place
    }
  }
  function showCard(id: string): void {
    if (id === cardWanted) return;
    const el = cardEl.get(id);
    if (!el) return;
    cardWanted = id;
    void loadCard(el).then(() => {
      if (cardWanted !== id || cardShown === id || !el.querySelector('img')?.naturalWidth) return;
      cardEl.get(cardShown)?.removeAttribute('data-on');
      el.setAttribute('data-on', '');
      cardShown = id;
    });
  }

  function apply(v: View): void {
    const was = shown;
    if (!was || was.sel !== v.sel) {
      if (was?.sel) {
        placeEl.get(was.sel)?.removeAttribute('data-on');
        for (const el of yields.get(was.sel) ?? []) el.removeAttribute('data-yield');
      }
      if (v.sel) {
        const el = placeEl.get(v.sel);
        el?.setAttribute('data-on', '');
        for (const other of yields.get(v.sel) ?? []) other.setAttribute('data-yield', '');
        if (was && !still) el?.querySelector('[data-pulse]')?.animate([{ transform: 'scale(1)', opacity: 0.75 }, { transform: 'scale(3.2)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' });
      }
      for (const el of stayEls) el.toggleAttribute('data-on', el.dataset.stay === v.sel);
      for (const el of listEls) el.toggleAttribute('data-on', el.dataset.listPlace === v.sel);
      if (v.sel) root.dataset.selected = v.sel;
      else delete root.dataset.selected;
    }
    if (!was || was.accent !== v.accent) root.style.setProperty('--accent', v.accent);
    if (v.card) showCard(v.card);
    const leadTo = v.lead && v.sel ? v.sel : '';
    const ledTo = was?.lead && was.sel ? was.sel : '';
    if (!was || leadTo !== ledTo) {
      const box = leadTo ? cardBox.get(leadTo) : undefined;
      if (box) {
        const [px, py] = at.get(leadTo)!;
        const near: [number, number] = [clamp(px, box[0], box[0] + box[2]), clamp(py, box[1] + 10, box[1] + box[3] - 10)];
        const far = Math.hypot(px - near[0], py - near[1]) || 1;
        const [ux, uy] = [(px - near[0]) / far, (py - near[1]) / far];
        const stop = placeById.get(leadTo)!.edge ? 16 : 14;
        const a = toMap(near[0] + ux * 7, near[1] + uy * 7);
        let b = toMap(px - ux * stop, py - uy * stop);
        // It stops short of the place's own name where that lies in its way, and leaves a gap under any other name.
        const own = labelBox.get(leadTo)!;
        const ownBox = [...toMap(own[0] - 5, own[1] - 3), ...toMap(own[2] + 5, own[3] + 3)];
        const reach = gapsOf([a[0], a[1], b[0], b[1]], [0, Math.hypot(b[0] - a[0], b[1] - a[1])], [ownBox])[0];
        if (reach) b = [a[0] + ((b[0] - a[0]) * reach[0]) / 1000, a[1] + ((b[1] - a[1]) * reach[0]) / 1000];
        const line = [a[0], a[1], b[0], b[1]];
        leader.style.strokeDasharray = dashes(gapsOf(line, lengths(line), [...[...nameBoxOf].filter(([id]) => id !== leadTo).map(([, nb]) => nb), ...seaBoxes.filter((sb): sb is number[] => sb !== null)]), 1000);
        leader.setAttribute('x1', a[0].toFixed(2));
        leader.setAttribute('y1', a[1].toFixed(2));
        leader.setAttribute('x2', b[0].toFixed(2));
        leader.setAttribute('y2', b[1].toFixed(2));
      }
      leader.toggleAttribute('data-on', Boolean(box));
    }
    for (let i = 0; i < nLines; i++) {
      const p = v.lit[i];
      const before = was ? was.lit[i] : -1;
      if (p === before) continue;
      if (p > 0) litEl[i].style.strokeDasharray = dashes(gaps[i] ?? [], 1000 * p);
      if (p > 0 !== before > 0) litEl[i].toggleAttribute('data-on', p > 0);
    }
    if (v.at) {
      if (!was?.at || was.at[0] !== v.at[0] || was.at[1] !== v.at[1]) mover.style.transform = `translate(${v.at[0].toFixed(2)}px, ${v.at[1].toFixed(2)}px)`;
    }
    if (!was || Boolean(was.at) !== Boolean(v.at)) mover.toggleAttribute('data-on', Boolean(v.at));
    if (!was || was.day !== v.day || was.off !== v.off) {
      const x = ((v.day + 0.5) / data.days) * trackW;
      playhead.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
      readEl.style.transform = `translate3d(${clamp(x - readW / 2, 0, Math.max(0, trackW - readW)).toFixed(1)}px, 0, 0)`;
    }
    if (!was || was.off !== v.off) track.toggleAttribute('data-off', v.off);
    if (!was || was.read !== v.read) {
      readText.textContent = v.read;
      track.setAttribute('aria-valuetext', v.read);
    }
    shown = v;
  }
  const draw = () => {
    if (wanted) apply(wanted);
  };
  const show = (v: View) => {
    wanted = v;
    apply(v);
  };

  // --- the clock ---------------------------------------------------------------------------------------------------
  const pinStop = q.get('stop');
  const pinT = q.get('t');
  const pinned = Boolean((pinStop && placeById.has(pinStop)) || pinT !== null);
  let still = stillQuery.matches || phone;
  let paused = q.get('play') === '0';
  let visible = false;
  let hidden = document.hidden;
  /** What holds the replay: the pointer on the map, on the bar, on the card; keyboard focus. */
  const holds = new Set<string>();
  let resumeTimer = 0;
  /** The pointer's choice outlives the pointer until the replay takes over again. */
  let chosen: { id: string; day?: number } | null = null;
  let t = 0;
  let raf = 0;
  let lastFrame = 0;

  const running = () => !pinned && !still && !paused && visible && !hidden && !holds.size && !resumeTimer;
  function frame(now: number): void {
    raf = 0;
    if (!running()) return;
    t = (t + Math.min(0.05, Math.max(0, (now - lastFrame) / 1000))) % total;
    lastFrame = now;
    show(viewAt(t));
    raf = requestAnimationFrame(frame);
  }
  function sync(): void {
    root.toggleAttribute('data-playing', running());
    if (running() && !raf) {
      if (chosen) {
        t = timeOf(chosen.id, chosen.day);
        chosen = null;
      }
      lastFrame = performance.now();
      show(viewAt(t));
      raf = requestAnimationFrame(frame);
    } else if (!running() && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  function choose(id: string, day?: number): void {
    chosen = { id, day };
    show(viewOf(id, day));
  }
  function hold(why: string): void {
    if (resumeTimer) {
      clearTimeout(resumeTimer);
      resumeTimer = 0;
    }
    holds.add(why);
    sync();
  }
  function release(why: string): void {
    if (!holds.delete(why) || holds.size) return;
    if (pinned || still || paused) return;
    if (resumeTimer) clearTimeout(resumeTimer);
    // A pointer that only crossed the card changed nothing: the replay goes straight on. A chosen place is kept a while.
    if (!chosen) return sync();
    resumeTimer = window.setTimeout(() => {
      resumeTimer = 0;
      sync();
    }, RESUME_MS);
  }

  // --- the pointer on the map --------------------------------------------------------------------------------------
  function hit(clientX: number, clientY: number): string | null {
    viewRect ??= view!.getBoundingClientRect();
    const x = clientX - viewRect.left;
    const y = clientY - viewRect.top;
    if (x < 0 || y < 0 || x > viewW || y > viewH) return null;
    let best: string | null = null;
    let near = HIT_RADIUS;
    for (const [id, [px, py]] of at) {
      const d = Math.hypot(px - x, py - y);
      if (d < near) {
        near = d;
        best = id;
      }
    }
    if (best) return best;
    // a name: the one the pointer is on; failing that, the nearest of those whose 28 px band it is in
    near = Infinity;
    for (const [id, b] of labelBox) {
      if (phone && id !== shown?.sel && !placeById.get(id)!.edge) continue;
      const padY = Math.max(2, (28 - (b[3] - b[1])) / 2);
      if (x < b[0] - 6 || x > b[2] + 6 || y < b[1] - padY || y > b[3] + padY) continue;
      const inside = x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
      const d = inside ? -1 : Math.abs(y - (b[1] + b[3]) / 2);
      if (d < near) {
        near = d;
        best = id;
      }
    }
    if (best) return best;
    // the oval's band is Abisko's: resting on its light selects the place as its mark does
    if (oval && data.oval && !phone) {
      const [mx, my] = toMap(x, y);
      if (oval.hit(mx, my)) return data.oval.place;
    }
    return null;
  }
  const forget = () => {
    viewRect = null;
  };
  addEventListener('scroll', forget, { passive: true });

  function open(id: string, e?: MouseEvent | KeyboardEvent): void {
    const p = placeById.get(id)!;
    if (p.href) {
      if (e && (e.metaKey || e.ctrlKey)) window.open(p.href, '_blank');
      else location.assign(p.href);
    } else if (p.photo) document.dispatchEvent(new CustomEvent('home:open-photo', { detail: { photo: p.photo, place: p.id } }));
  }

  let over: string | null = null;
  const onMapTarget = (e: Event) => !(e.target as Element).closest('[data-cards], [data-track], [data-play], [data-list]');
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const id = onMapTarget(e) ? hit(e.clientX, e.clientY) : null;
    if (id === over) return;
    over = id;
    view!.style.cursor = id && placeById.get(id)!.kind !== 'dot' ? 'pointer' : '';
    if (id) {
      hold('map');
      choose(id);
    } else release('map');
  });
  root.addEventListener('pointerleave', () => {
    over = null;
    view!.style.cursor = '';
    release('map');
  });
  // A mouse has already selected by resting, so its click opens. A tap selects first; a tap on the selected place opens.
  let down: { touch: boolean; sel: string | null } = { touch: false, sel: null };
  root.addEventListener('pointerdown', (e) => {
    down = { touch: e.pointerType !== 'mouse', sel: shown?.sel ?? null };
  });
  root.addEventListener('click', (e) => {
    if (!onMapTarget(e)) return;
    const id = hit(e.clientX, e.clientY);
    if (!id) return;
    if (!down.touch || down.sel === id) return open(id, e);
    hold('tap');
    choose(id);
    release('tap');
  });

  // keyboard: focus does what the pointer does
  for (const [id, el] of placeEl) {
    const focusable = el.querySelector<SVGElement>('[data-focus]');
    if (!focusable) continue;
    focusable.addEventListener('focus', () => {
      hold('focus');
      choose(id);
    });
    focusable.addEventListener('blur', () => release('focus'));
    focusable.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (placeById.get(id)!.href && e.key === 'Enter') return; // a real link: the browser follows it
      e.preventDefault();
      open(id, e);
    });
  }

  // the card: resting on it keeps it; its photograph opens
  cardsBox.addEventListener('pointerenter', () => hold('card'));
  cardsBox.addEventListener('pointerleave', () => release('card'));
  cardsBox.addEventListener('focusin', () => hold('card-focus'));
  cardsBox.addEventListener('focusout', () => release('card-focus'));
  for (const btn of root.querySelectorAll<HTMLElement>('[data-open]')) btn.addEventListener('click', () => open(btn.dataset.open!));
  for (const el of listEls)
    if (el.tagName === 'BUTTON')
      el.addEventListener('click', () => {
        if (shown?.sel === el.dataset.listPlace && placeById.get(el.dataset.listPlace!)!.photo) open(el.dataset.listPlace!);
        else choose(el.dataset.listPlace!);
      });

  // --- the bar -----------------------------------------------------------------------------------------------------
  let trackRect: DOMRect | null = null;
  let dragging = false;
  const dayAt = (clientX: number) => {
    trackRect ??= track.getBoundingClientRect();
    return clamp(Math.floor(((clientX - trackRect.left) / trackRect.width) * data.days), 0, last);
  };
  const pickDay = (day: number) => {
    choose(data.dayPlace[day], day);
    track.setAttribute('aria-valuenow', String(day + 1));
  };
  track.addEventListener('pointerenter', (e) => {
    trackRect = null;
    if (e.pointerType === 'touch') return;
    hold('bar');
    pickDay(dayAt(e.clientX));
  });
  track.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && !dragging) return;
    const day = dayAt(e.clientX);
    if (chosen?.day !== day) pickDay(day);
  });
  track.addEventListener('pointerdown', (e) => {
    trackRect = null;
    dragging = true;
    track.setPointerCapture(e.pointerId);
    hold('bar');
    pickDay(dayAt(e.clientX));
  });
  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);
    if (e.pointerType === 'touch' || !track.matches(':hover')) release('bar');
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('pointerleave', () => {
    if (!dragging) release('bar');
  });
  track.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    pickDay(clamp(Math.floor(chosen?.day ?? shown?.day ?? 0) + step, 0, last));
  });
  track.addEventListener('focus', () => {
    hold('bar-focus');
    pickDay(clamp(Math.floor(shown?.day ?? 0), 0, last));
  });
  track.addEventListener('blur', () => release('bar-focus'));

  playBtn?.addEventListener('click', () => {
    paused = !paused;
    playBtn.textContent = paused ? 'Play' : 'Pause';
    if (!paused && resumeTimer) {
      clearTimeout(resumeTimer);
      resumeTimer = 0;
    }
    sync();
  });
  if (playBtn) playBtn.textContent = paused ? 'Play' : 'Pause';

  // --- when it runs ------------------------------------------------------------------------------------------------
  new IntersectionObserver(
    (entries) => {
      visible = entries[entries.length - 1].intersectionRatio >= 0.5;
      sync();
    },
    { threshold: [0.5] },
  ).observe(view);
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    sync();
  });
  // The page's viewer (_page.ts) says when it opens, shows a photograph and closes: the replay and the oval hold under it.
  document.addEventListener('home:viewer', (e) => {
    const state = (e as CustomEvent<{ state?: string }>).detail?.state;
    if (state === 'open' || state === 'show') {
      hold('viewer');
      oval?.hold(true);
    } else if (state === 'close') {
      release('viewer');
      oval?.hold(false);
    }
  });
  // The photographs the replay is about to need, one at a time, once the map is within a screen of the window.
  const preload = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      preload.disconnect();
      const order = [...new Set(segs.filter((s) => s.kind === 'rest' && placeById.get(s.place!)!.card).map((s) => s.place!))];
      void order.reduce((p, id) => p.then(() => loadCard(cardEl.get(id)!)), Promise.resolve());
    },
    { rootMargin: '100% 0px' },
  );
  preload.observe(root);

  const onMode = () => {
    still = stillQuery.matches || phoneQuery.matches;
    root.toggleAttribute('data-still', still);
    oval?.setStill(still);
    layout();
    if (still && !pinned && !shown?.sel) show(viewOf(segs[0].place!));
    sync();
  };
  stillQuery.addEventListener('change', onMode);
  phoneQuery.addEventListener('change', onMode);
  new ResizeObserver(() => {
    trackRect = null;
    layout();
  }).observe(view);

  // --- the first picture -------------------------------------------------------------------------------------------
  oval = SHOW_OVAL && ovalCanvas && data.oval ? mountOval(ovalCanvas, data.oval, { still }) : null;
  if (!oval) noteEl?.remove();
  root.toggleAttribute('data-still', still);
  if (pinStop && placeById.has(pinStop)) wanted = viewOf(pinStop);
  else if (pinT !== null) wanted = viewAt((((Number(pinT) || 0) % total) + total) % total);
  else wanted = still ? viewOf(segs[0].place!) : viewAt(0);
  layout();
  sync();
}
