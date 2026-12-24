// The Holy Cities rail's instrument, the browser half: a horizontal sundial seen in plan (_Sundial.astro draws it and
// has the sources). This file holds the dial's geometry (shared with the markup, so the first paint is already right)
// and the small controller that moves the shadow when the photograph in view changes.
//
// The shadow sweeps to its new place over SWEEP_MS on its own clock (ease in and out, no spring, no overshoot) and then
// nothing runs: there is no idle loop. Under prefers-reduced-motion, and for the photographs of 21 April (`still`),
// it is set in one step. Nothing here reads layout; the room's active photograph is observed as an attribute.

import { sunDay, sunPosition } from './_sun';

const RAD = Math.PI / 180;
const f = (n: number) => n.toFixed(2);

/** The dial's drawing, in the SVG's own units. The ring's radius stands for SCALE gnomon heights of shadow. */
export const GEO = {
  W: 216,
  H: 230,
  CX: 108,
  CY: 122,
  R: 96,
  /** A shadow as long as three times the gnomon's height reaches the ring: the sun 18.4° up. Lower, it runs off. */
  SCALE: 3,
  /** How far past the ring a shadow that runs off the dial is drawn, fading. */
  OVER: 1.2,
  /** The obelisk's shaft in plan: half-widths of its foot and of its top, where the pyramidion starts. */
  FOOT: 6,
  TOP: 3.4,
} as const;

export const SWEEP_MS = 800;

/** What the dial needs for one photograph (a subset of _sun-table.ts's SunRow, passed to the page as JSON). */
export interface SundialRow {
  id: string;
  place: string;
  when: string;
  words: string;
  azimuth: number;
  altitude: number;
  rome: boolean;
  still: boolean;
  lat: number;
  lon: number;
  /** The photograph's local calendar day, "2025-04-13". */
  date: string;
}

export interface DayLines {
  /** The line the tip of the shadow follows across the dial that day at that place, inside the ring. */
  track: string;
  /** The part of the ring the sun passes over between sunrise and sunset. */
  arc: string;
}

const dayCache = new Map<string, DayLines>();

/**
 * The day's two lines for a place and local date, from the same solar calculation as the shadow: the track of the
 * shadow's tip (sampled every four minutes from sunrise to sunset, kept where it lies inside the ring) and the ring
 * between the sunrise and sunset directions.
 */
export function dayLines(lat: number, lon: number, date: string): DayLines {
  const key = `${lat},${lon},${date}`;
  const hit = dayCache.get(key);
  if (hit) return hit;
  const { CX, CY, R, SCALE } = GEO;
  const day = sunDay(lat, lon, date);
  let track = '';
  let arc = '';
  if (day.sunrise !== null && day.sunset !== null) {
    let pen = false;
    for (let t = day.sunrise; t <= day.sunset; t += 240000) {
      const p = sunPosition(lat, lon, t);
      const len = p.apparent > 0.5 ? R / SCALE / Math.tan(p.apparent * RAD) : Infinity;
      if (len > R) {
        pen = false;
        continue;
      }
      const a = (p.azimuth + 180) * RAD;
      track += `${pen ? 'L' : 'M'}${f(CX + len * Math.sin(a))} ${f(CY - len * Math.cos(a))}`;
      pen = true;
    }
    const a0 = sunPosition(lat, lon, day.sunrise).azimuth;
    const a1 = sunPosition(lat, lon, day.sunset).azimuth;
    const at = (az: number) => `${f(CX + R * Math.sin(az * RAD))} ${f(CY - R * Math.cos(az * RAD))}`;
    arc = `M${at(a0)}A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${at(a1)}`;
  }
  const out = { track, arc };
  dayCache.set(key, out);
  return out;
}

export interface DialState {
  /** The sun's mark on the ring. */
  sunX: number;
  sunY: number;
  /** The sun is under the horizon: its mark is hollow and there is no shadow. */
  down: boolean;
  /** Rotation of the shadow, degrees clockwise from north: opposite the sun. */
  turn: number;
  /** The shadow's drawn length, and whether it runs off the dial. */
  length: number;
  off: boolean;
  /** 0 to 1: the shadow thins out over the sun's last degree above the horizon, so a sweep through sunset is smooth. */
  strength: number;
  /** The shadow's outline, pointing north before `turn` is applied. */
  points: string;
}

/** Where everything on the dial sits for a sun at `azimuth` (clockwise from north) and `altitude`, in degrees. */
export function dialState(azimuth: number, altitude: number): DialState {
  const { CX, CY, R, SCALE, OVER, FOOT } = GEO;
  const down = altitude <= 0;
  // The shadow of a gnomon of height 1 is 1/tan(altitude) long, and lies opposite the sun.
  const trueLen = down ? Infinity : (R / SCALE) / Math.tan(Math.max(altitude, 0.05) * RAD);
  const off = trueLen > R;
  const length = Math.min(trueLen, R * OVER);
  // The shaft tapers, so its shadow does: the foot's width at the obelisk, the top's at the tip. Run off the dial, the
  // outline is cut where the fade ends, at the width it has there.
  const tipHalf = 0.7;
  const endHalf = off ? FOOT * 0.72 + (tipHalf - FOOT * 0.72) * (length / trueLen) : tipHalf;
  const a = FOOT * 0.72;
  const points = `${f(CX - a)},${f(CY)} ${f(CX + a)},${f(CY)} ${f(CX + endHalf)},${f(CY - length)} ${f(CX - endHalf)},${f(CY - length)}`;
  return {
    sunX: CX + R * Math.sin(azimuth * RAD),
    sunY: CY - R * Math.cos(azimuth * RAD),
    down,
    turn: (azimuth + 180) % 360,
    length,
    off,
    strength: Math.max(0, Math.min(1, altitude)),
    points,
  };
}

export interface Sundial {
  /** Shows a photograph's sun (by id), or holds the last and clears the text (null, or an id the room does not show). */
  show(id: string | null, opts?: { instant?: boolean }): void;
  /** True while the photograph in view is one of 21 April's: nothing may animate. */
  still(): boolean;
}

/** True while the room's sundial is showing a photograph of 21 April: the room's other layers read this and stop. */
export const sundialStill = (root: ParentNode = document): boolean => root.querySelector<HTMLElement>('[data-sundial]')?.dataset.still === 'true';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Wires one drawn dial (a `[data-sundial]` figure from _Sundial.astro). */
export function mountSundial(fig: HTMLElement, rows: readonly SundialRow[]): Sundial {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const q = <T extends Element>(sel: string) => fig.querySelector<T>(sel);
  const sun = q<SVGCircleElement>('[data-sd-sun]');
  const shadow = q<SVGGElement>('[data-sd-shadow]');
  const shape = q<SVGPolygonElement>('[data-sd-shape]');
  const offMark = q<SVGGElement>('[data-sd-off]');
  const trackEl = q<SVGPathElement>('[data-sd-track]');
  const arcEl = q<SVGPathElement>('[data-sd-arc]');
  const placeEl = q<HTMLElement>('[data-sd-place]');
  const whenEl = q<HTMLElement>('[data-sd-when]');
  const wordsEl = q<HTMLElement>('[data-sd-words]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  // The state on screen (the markup's first paint is the first row's).
  let cur = { az: Number(fig.dataset.az ?? rows[0]?.azimuth ?? 180), alt: Number(fig.dataset.alt ?? rows[0]?.altitude ?? 45) };
  let from = cur;
  let to = cur;
  let t0 = 0;
  let raf = 0;
  let shownId: string | null = fig.dataset.photo ?? null;

  const draw = (az: number, alt: number) => {
    const s = dialState(az, alt);
    if (sun) {
      sun.setAttribute('cx', f(s.sunX));
      sun.setAttribute('cy', f(s.sunY));
    }
    if (shadow) {
      shadow.setAttribute('transform', `rotate(${f(s.turn)} ${GEO.CX} ${GEO.CY})`);
      shadow.style.opacity = f(s.strength);
    }
    shape?.setAttribute('points', s.points);
    if (offMark) offMark.style.opacity = s.off && !s.down ? '1' : '0';
    fig.dataset.sun = s.down ? 'down' : s.off ? 'low' : 'up';
  };

  const frame = (now: number) => {
    const t = Math.min(1, (now - t0) / SWEEP_MS);
    const k = ease(t);
    cur = { az: from.az + (to.az - from.az) * k, alt: from.alt + (to.alt - from.alt) * k };
    draw(cur.az, cur.alt);
    raf = t < 1 ? requestAnimationFrame(frame) : 0;
  };

  const show: Sundial['show'] = (id, opts) => {
    const row = id ? byId.get(id) : undefined;
    if (!row) {
      // A passage: the shadow holds where it is and the words clear (their lines keep their height).
      if (shownId === null) return;
      shownId = null;
      for (const el of [placeEl, whenEl, wordsEl]) if (el) el.textContent = '';
      fig.dataset.photo = '';
      return;
    }
    if (row.id === shownId) return;
    shownId = row.id;
    fig.dataset.photo = row.id;
    fig.dataset.still = String(row.still);
    fig.dataset.rome = String(row.rome);
    if (placeEl) placeEl.textContent = row.place;
    if (whenEl) whenEl.textContent = row.when;
    if (wordsEl) wordsEl.textContent = row.words;
    // The day's lines change in one step (they belong to the photograph's day and place, not to the sweep).
    const lines = dayLines(row.lat, row.lon, row.date);
    trackEl?.setAttribute('d', lines.track);
    arcEl?.setAttribute('d', lines.arc);
    // The short way round the ring from where the sun's mark is now.
    const d = ((((row.azimuth - cur.az) % 360) + 540) % 360) - 180;
    const target = { az: cur.az + d, alt: row.altitude };
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (opts?.instant || row.still || reduce.matches || document.hidden) {
      cur = { az: row.azimuth, alt: row.altitude };
      draw(cur.az, cur.alt);
      return;
    }
    from = cur;
    to = target;
    t0 = performance.now();
    raf = requestAnimationFrame(frame);
  };

  return { show, still: () => fig.dataset.still === 'true' };
}
