// The section in the rail (High places room, piece 8; decision 13): the real ground cut through where Jack stood,
// one small drawing per place, a dot at the camera with its height in feet. The room's one rail instrument.
// The markup is _HighPlacesSection.astro; this file is the geometry both share and what runs in the browser.
//
// The record (pipeline/high_places_section.py writes src/atmosphere/records/generated/high-places/section.json):
//   hallstatt   out on the lake, across the flat of Lahn to the foot of the Salzbergbahn, up its line (the relief
//               record's own profile, so the stations carry the ledger's 1,680 and 2,770 ft), a little beyond the top
//               station. True to scale: a foot across is a foot up.
//   meteora     one straight cut from the plain, over a rock and the gap behind it, to the second viewpoint (the
//               phone photograph IMG_1978's own GPS), on the bearing the phone recorded less four degrees. Three
//               times as long as Hallstatt's cut in the same width, at the same height scale: its heights stand
//               three times as tall as its distances, and the drawing says so.
// Both share one height scale (record.drawing.px_per_m_height), so a foot of height is the same size in each.
//
// What the room calls (mount(el) returns these):
//   setPart('hallstatt' | 'meteora')   the old section goes and the new one draws in as one line (DRAW_MS); the same
//                                      part again does nothing.
//   setPoint(lat, lon, confidence)     the photograph in view. The dot goes to the nearest point on the cut if the
//                                      place is within the record's near_m of it (150 m); a place at the lake's edge
//                                      away from the cut (within shore.edge_m of a lake cell at the land's edge, and
//                                      shore.max_m of the cut's own shore) is shown at the cut's shore; anything
//                                      else, an 'area' place, or setPoint(null) hides the dot. It moves along the
//                                      ground (MOVE_MS, ease-out: it cannot overshoot); from hidden it simply appears.
//   setClimb(heightFt | null)          during the climb scene: the dot rides the track at that height and its label
//                                      is that number to the nearest ten feet; null gives the dot back to setPoint.
//                                      Only on Hallstatt's section; ignored (kept) while Meteora's shows.
// The dot's label is the cut's own height there, to the nearest ten feet. On a marked place (the lake, the top
// station, the plain, the viewpoint) the mark's own label is the dot's; elsewhere a label rides beside the dot,
// on the side the sky is, and any mark's label it would touch stands down while it passes.
//
// Nothing here runs unless something changes: a move is a 0.4 s animation-frame loop that ends; the draw-in is
// CSS. Reduced motion: the section simply changes and the dot simply moves. No canvas.
//
// Debug (mount(el, { debug: true }), which the lab passes): ?section=meteora, ?section-point=<lat>,<lon>,
// ?section-climb=<feet>, ?section-about (open).
import raw from '../../atmosphere/records/generated/high-places/section.json';

export type PartKey = 'hallstatt' | 'meteora';
export const PARTS: readonly PartKey[] = ['hallstatt', 'meteora'];

export interface Mark {
  id: string;
  what: string;
  s: number;
  h_m: number;
  ft: number;
}
export interface SectionRecord {
  name: string;
  exaggeration: number;
  length_m: number;
  length_mi: number;
  low_m: number;
  high_m: number;
  /** the ground as drawn: [metres along the cut, height in metres] */
  points: number[][];
  /** the cut on the map: [metres along, latitude, longitude] */
  path: number[][];
  marks: Mark[];
  near_m: number;
  flat: { lat0: number; lon0: number; m_per_deg_lon: number; m_per_deg_lat: number };
  water?: { from_s: number; to_s: number; surface_m: number };
  track?: { from_s: number; to_s: number; foot_m: number; top_m: number; foot_ft: number; top_ft: number };
  shore?: { s: number; h_m: number; lat: number; lon: number; edge_m: number; max_m: number; cells_m: number[][] };
}
export const SECTIONS = raw.sections as unknown as Record<PartKey, SectionRecord>;

export const M_PER_FOOT = 0.3048;
export const M_PER_MILE = 1609.344;
/** The drawing's own units are CSS px at its full width. */
export const VIEW = { w: 206, h: 108, x0: 3, base: 81 } as const;
const PLOT = raw.drawing.plot_px;
const KY = raw.drawing.px_per_m_height;
/** the section's line draws itself in this long */
export const DRAW_MS = 600;
/** the dot's move along the ground */
export const MOVE_MS = 400;
/** where a label stands by its point: this far to the side and this far up (its baseline), never above `top` */
export const LABEL = { side: 7, up: 5, top: 9.5 } as const;
/** a dot this close to a mark (px along the drawing) carries the mark's own label */
const AT_MARK_PX = 3;

export const ft10 = (m: number) => Math.round(m / M_PER_FOOT / 10) * 10;
export const ftText = (ft: number) => `${(Math.round(ft / 10) * 10).toLocaleString('en-US')} FT`;

export interface Geometry {
  sec: SectionRecord;
  kx: number;
  x: (s: number) => number;
  y: (h: number) => number;
  /** the ground's height (m) at s, on the line as drawn */
  heightAt: (s: number) => number;
  at: (s: number) => { x: number; y: number };
  /** px of rise per px across at s (positive: the ground rises to the right) */
  slopeAt: (s: number) => number;
}

export function geometry(part: PartKey): Geometry {
  const sec = SECTIONS[part];
  const kx = PLOT / sec.length_m;
  const x = (s: number) => VIEW.x0 + s * kx;
  const y = (h: number) => VIEW.base - (h - sec.low_m) * KY;
  const pts = sec.points;
  const heightAt = (s: number) => {
    if (s <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (s <= pts[i][0]) {
        const a = pts[i - 1];
        const b = pts[i];
        return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0] || 1e-9);
      }
    }
    return pts[pts.length - 1][1];
  };
  const at = (s: number) => ({ x: x(s), y: y(heightAt(s)) });
  const slopeAt = (s: number) => {
    const d = 4 / kx; // over 8 px of the drawing
    return ((heightAt(s + d) - heightAt(s - d)) * KY) / 8;
  };
  return { sec, kx, x, y, heightAt, at, slopeAt };
}

const GEO: Record<PartKey, Geometry> = { hallstatt: geometry('hallstatt'), meteora: geometry('meteora') };

/** Where on the track the ground stands at this height (m): metres along the cut, held to the track's two ends. */
export function trackAt(heightM: number): number {
  const sec = SECTIONS.hallstatt;
  const t = sec.track!;
  if (heightM <= t.foot_m) return t.from_s;
  if (heightM >= t.top_m) return t.to_s;
  const pts = sec.points.filter((p) => p[0] >= t.from_s && p[0] <= t.to_s);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (heightM <= b[1] && b[1] > a[1]) return a[0] + ((b[0] - a[0]) * (heightM - a[1])) / (b[1] - a[1]);
  }
  return t.to_s;
}

export interface Placed {
  /** metres along the cut */
  s: number;
  how: 'cut' | 'shore';
  /** metres off the cut's line on the map */
  off: number;
}

/** The page's rule for a photograph's place (pipeline/high_places_section.py mirrors it for the record's check). */
export function resolvePoint(part: PartKey, lat: number, lon: number, confidence?: string | null): Placed | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (confidence !== 'verified' && confidence !== 'derived') return null;
  const sec = SECTIONS[part];
  const f = sec.flat;
  const xy = (la: number, lo: number): [number, number] => [(lo - f.lon0) * f.m_per_deg_lon, (la - f.lat0) * f.m_per_deg_lat];
  const [px, py] = xy(lat, lon);
  let off = Infinity;
  let s = 0;
  for (let i = 1; i < sec.path.length; i++) {
    const [s0, la0, lo0] = sec.path[i - 1];
    const [s1, la1, lo1] = sec.path[i];
    const [ax, ay] = xy(la0, lo0);
    const [bx, by] = xy(la1, lo1);
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9;
    const t = Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2));
    const d = Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
    if (d < off) {
      off = d;
      s = s0 + t * (s1 - s0);
    }
  }
  if (off <= sec.near_m) return { s, how: 'cut', off };
  const sh = sec.shore;
  if (sh) {
    const [sx, sy] = xy(sh.lat, sh.lon);
    const dx = px - sx;
    const dy = py - sy;
    if (Math.hypot(dx, dy) <= sh.max_m && sh.cells_m.some(([cx, cy]) => Math.hypot(dx - cx, dy - cy) <= sh.edge_m)) return { s: sh.s, how: 'shore', off };
  }
  return null;
}

/** The mark whose own label is the dot's at s, if any: the lake while on the water, the highest mark from it on. */
export function markAt(part: PartKey, s: number): Mark | null {
  const g = GEO[part];
  const sec = g.sec;
  for (const m of sec.marks) {
    if (m.id === 'lake' && sec.water && s <= sec.water.to_s + 1) return m;
    if (Math.abs(g.x(s) - g.x(m.s)) <= AT_MARK_PX) return m;
    // past the high mark the ground is level with it (the top station's shelf, the viewpoint's crest)
    if ((m.id === 'top' || m.id === 'viewpoint') && s > m.s && ft10(g.heightAt(s)) === m.ft) return m;
  }
  return null;
}

export interface SectionState {
  part: PartKey;
  /** null: no dot */
  dot: null | { s: number; x: number; y: number; ft: number; label: string; mark: string | null; how: 'cut' | 'shore' | 'climb' };
  moving: boolean;
}
export interface SectionHandle {
  setPart(part: PartKey): void;
  setPoint(lat: number | null, lon?: number | null, confidence?: string | null): void;
  setClimb(heightFt: number | null): void;
  /** what is showing now, for checks */
  state(): SectionState;
  destroy(): void;
}

interface Target {
  s: number;
  how: 'cut' | 'shore' | 'climb';
  /** the climb's own number, in feet */
  ft?: number;
}

export function mount(root: HTMLElement, opts: { debug?: boolean } = {}): SectionHandle {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const els = {} as Record<PartKey, { svg: SVGSVGElement; dot: SVGGElement; label: SVGTextElement; marks: Map<string, SVGTextElement> }>;
  for (const p of PARTS) {
    const svg = root.querySelector<SVGSVGElement>(`[data-for="${p}"] svg`)!;
    els[p] = {
      svg,
      dot: svg.querySelector<SVGGElement>('[data-hps-dot]')!,
      label: svg.querySelector<SVGTextElement>('[data-hps-ft]')!,
      marks: new Map([...svg.querySelectorAll<SVGTextElement>('[data-hps-mark]')].map((el) => [el.dataset.hpsMark!, el])),
    };
  }
  let part: PartKey = root.dataset.part === 'meteora' ? 'meteora' : 'hallstatt';
  let point: { lat: number; lon: number; confidence: string | null } | null = null;
  let climb: number | null = null;
  let target: Target | null = null;
  let shown = false;
  let curS = 0;
  let tween: { from: number; to: number; t0: number } | null = null;
  let raf = 0;
  let arriving = 0; // the timer that holds the dot back while a new section draws in
  let last: SectionState['dot'] = null;

  const boxes = new WeakMap<SVGTextElement, { x0: number; x1: number; y0: number; y1: number }>();
  const boxOf = (el: SVGTextElement) => {
    let b = boxes.get(el);
    if (!b) {
      let r: DOMRect | null = null;
      try {
        r = el.getBBox();
      } catch {
        r = null;
      }
      if (!r || r.width === 0) return null; // not laid out (the instrument is not displayed): ask again later
      b = { x0: r.x, x1: r.x + r.width, y0: r.y, y1: r.y + r.height };
      boxes.set(el, b);
    }
    return b;
  };
  // the labels' boxes are measured once; again when the fonts arrive or the drawing changes size
  let fontU = 0; // the labels' font size in the drawing's units (smaller when the drawing is shown larger: `fill`)
  const remeasure = () => {
    for (const p of PARTS) for (const el of els[p].marks.values()) boxes.delete(el);
    fontU = 0;
    if (shown) paint();
  };
  document.fonts?.ready.then(remeasure);
  const ro = 'ResizeObserver' in window ? new ResizeObserver(remeasure) : null;
  ro?.observe(root);

  /** Draw the dot and its label at curS on the showing section. */
  function paint() {
    const g = GEO[part];
    const e = els[part];
    const { x, y } = g.at(curS);
    e.dot.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    const settled = !tween;
    const climbing = target?.how === 'climb';
    // the height written: the climb's own number once the dot is on it, else the cut's own height under the dot
    const ft = climbing && settled && target!.ft !== undefined ? Math.round(target!.ft / 10) * 10 : ft10(g.heightAt(curS));
    const mark = markAt(part, curS);
    const onMark = mark && mark.ft === ft ? mark : null;
    const touching = new Set<SVGTextElement>();
    if (onMark) {
      e.label.style.opacity = '0';
    } else {
      const text = ftText(ft);
      if (e.label.textContent !== text) e.label.textContent = text;
      const w = e.label.getComputedTextLength() || 50;
      // beside the dot, on the side the sky is: left where the ground rises to the right, right where it falls
      const rising = g.slopeAt(curS) >= -0.12;
      let left = rising;
      if (left && x - LABEL.side - w < 1) left = false;
      if (!left && x + LABEL.side + w > VIEW.w - 1) left = true;
      const lx = left ? x - LABEL.side : x + LABEL.side;
      const ly = Math.max(LABEL.top, y - LABEL.up);
      e.label.setAttribute('text-anchor', left ? 'end' : 'start');
      e.label.setAttribute('x', lx.toFixed(2));
      e.label.setAttribute('y', ly.toFixed(2));
      e.label.style.opacity = '1';
      fontU ||= parseFloat(getComputedStyle(e.label).fontSize) || 11.2;
      const mine = { x0: left ? lx - w : lx, x1: left ? lx : lx + w, y0: ly - fontU * 0.8, y1: ly + 1 };
      for (const el of e.marks.values()) {
        const b = boxOf(el);
        if (b && mine.x0 < b.x1 + 3 && mine.x1 > b.x0 - 3 && mine.y0 < b.y1 + 2 && mine.y1 > b.y0 - 2) touching.add(el);
      }
    }
    for (const [id, el] of e.marks) {
      const state = onMark && onMark.id === id ? 'lit' : touching.has(el) ? 'away' : '';
      if ((el.dataset.state ?? '') !== state) {
        if (state) el.dataset.state = state;
        else delete el.dataset.state;
      }
    }
    last = { s: curS, x, y, ft, label: onMark ? ftText(onMark.ft) : (e.label.textContent ?? ''), mark: onMark?.id ?? null, how: target?.how ?? 'cut' };
  }

  function clearMarks(p: PartKey) {
    for (const el of els[p].marks.values()) delete el.dataset.state;
  }
  function hide() {
    cancelAnimationFrame(raf);
    tween = null;
    shown = false;
    last = null;
    for (const p of PARTS) {
      els[p].dot.style.opacity = '0';
      els[p].label.style.opacity = '0';
      clearMarks(p);
    }
  }
  function step(now: number) {
    if (!tween) return;
    // (a frame's own time can be a little before the move was asked for: never behind the start)
    const t = Math.min(1, Math.max(0, (now - tween.t0) / MOVE_MS));
    const k = 1 - (1 - t) ** 3; // ease-out: from the old place to the new, never past it
    curS = tween.from + (tween.to - tween.from) * k;
    if (t >= 1) {
      curS = tween.to;
      tween = null;
    }
    paint();
    if (tween) raf = requestAnimationFrame(step);
  }
  /** Take the dot to the target: appear there from hidden, else move along the ground. */
  function go() {
    if (arriving) return; // the section is still drawing in: the dot comes when it has
    if (!target) return hide();
    const g = GEO[part];
    const e = els[part];
    if (!shown) {
      cancelAnimationFrame(raf);
      tween = null;
      curS = target.s;
      shown = true;
      paint();
      e.dot.style.opacity = '1';
      return;
    }
    const dpx = Math.abs(g.x(target.s) - g.x(curS)) + Math.abs(g.at(target.s).y - g.at(curS).y);
    if (reduce.matches || (dpx < 2.5 && !tween)) {
      // already there, or as good as (the climb's own steady steps): no animation to start
      cancelAnimationFrame(raf);
      tween = null;
      curS = target.s;
      paint();
      return;
    }
    cancelAnimationFrame(raf);
    tween = { from: curS, to: target.s, t0: performance.now() };
    raf = requestAnimationFrame(step);
  }
  function retarget() {
    if (climb !== null && part === 'hallstatt') {
      // held to the track's own two ends, the dot and its number alike
      const t = SECTIONS.hallstatt.track!;
      const ft = Math.min(t.top_ft, Math.max(t.foot_ft, climb));
      target = { s: ft <= t.foot_ft ? t.from_s : ft >= t.top_ft ? t.to_s : trackAt(ft * M_PER_FOOT), how: 'climb', ft };
    }
    else if (point) {
      const r = resolvePoint(part, point.lat, point.lon, point.confidence);
      target = r ? { s: r.s, how: r.how } : null;
    } else target = null;
    go();
  }

  const handle: SectionHandle = {
    setPart(next) {
      if (next !== 'hallstatt' && next !== 'meteora') return;
      if (next === part) return;
      hide();
      part = next;
      root.dataset.part = next;
      window.clearTimeout(arriving);
      arriving = 0;
      if (!reduce.matches) {
        // the line draws first; the dot arrives as it finishes
        arriving = window.setTimeout(() => {
          arriving = 0;
          retarget();
        }, DRAW_MS * 0.8);
      }
      retarget();
    },
    setPoint(lat, lon, confidence) {
      point = lat === null || lat === undefined || lon === null || lon === undefined ? null : { lat, lon, confidence: confidence ?? null };
      retarget();
    },
    setClimb(heightFt) {
      climb = heightFt === null || heightFt === undefined || !Number.isFinite(heightFt) ? null : heightFt;
      retarget();
    },
    state: () => ({ part, dot: shown ? last : null, moving: !!tween }),
    destroy() {
      cancelAnimationFrame(raf);
      window.clearTimeout(arriving);
      ro?.disconnect();
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('wheel', scrolled);
      window.removeEventListener('touchmove', scrolled);
    },
  };

  // --- About: opening it moves only what is under it in the rail, never the page -------------------------------
  // (focus or scroll anchoring may nudge the page as the rail changes height: the page's scroll is put back
  // exactly where it was unless the visitor scrolled in the meantime; as Australia's rail does)
  let intent = 0;
  const scrolled = () => (intent = performance.now());
  window.addEventListener('wheel', scrolled, { passive: true });
  window.addEventListener('touchmove', scrolled, { passive: true });
  const onClick = (ev: Event) => {
    const s = (ev.target as Element | null)?.closest?.('summary');
    if (!s || !root.contains(s)) return;
    // the room keeps an opened disclosure's summary in place by scrolling the page (room-client.ts): not in the rail
    ev.stopPropagation();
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
    window.setTimeout(back, 400);
  };
  document.addEventListener('click', onClick, true);

  hide();
  if (opts.debug) {
    const q = new URLSearchParams(location.search);
    const p = q.get('section');
    if (p === 'meteora' || p === 'hallstatt') {
      // pinned from the first frame: no draw-in to wait for
      part = p;
      root.dataset.part = p;
    }
    const pt = q.get('section-point')?.split(',').map(Number);
    if (pt && pt.length === 2 && pt.every(Number.isFinite)) handle.setPoint(pt[0], pt[1], 'verified');
    const c = Number(q.get('section-climb'));
    if (q.has('section-climb') && Number.isFinite(c)) handle.setClimb(c);
    if (q.has('section-about')) root.querySelector<HTMLDetailsElement>('details')?.setAttribute('open', '');
  }
  return handle;
}
