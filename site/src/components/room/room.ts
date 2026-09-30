// Room logic (T4; vision section 4, items 5 to 8; handoff section 0, Phase A).
// Pure functions, no DOM. Room.astro calls them at build time, room-client.ts
// reads their output from the page's payload, and site/scripts/room.test.mjs
// tests them. Everything a room shows comes from the content set plus a
// RoomConfig; nothing here names a place.
//
// Honesty rules encoded here:
// - A clock time is shown only when the capture time has a correction source.
//   With `correction_source: none` the signature carries the visit's dates from
//   the trip table instead, and the exposure line says "time unverified".
// - Coordinates are printed at the precision their confidence supports, with
//   "area only" or "approximate" beside anything short of verified.
// - The camera body (exposure.camera) and the lens are never read.
import type { CaptureTime, LatLon, Photo, Swatch, Trip } from '../../lib/content.ts';
import { ambient, ambientCss, oklchToHex } from '../../lib/ambient.ts';

// --- configuration ------------------------------------------------------------------

/** A room's basemap, written by fetch-basemap.mjs from OpenStreetMap. */
export interface Basemap {
  source: {
    provider: string;
    attribution: string;
    licence: string;
    licence_url?: string;
    osm_base?: string | null;
    queries?: string[];
    simplify_m?: number;
    generated_by?: string;
  };
  water: Array<{ name: string | null; osm?: string; outer: number[][][]; inner: number[][][] }>;
  places: Array<{ name: string; kind?: string; lon: number; lat: number; osm?: string }>;
}

/** The same place on two visits, shown one at a time with a toggle. */
export interface PairConfig {
  kind: 'two-visits';
  /** Two trip ids, in toggle order. */
  trips: [string, string];
  /** Optional photo ids, one per trip. Otherwise a flagship, else the trip's first shown photo. */
  photos?: [string, string];
}

/**
 * What a room page passes to Room.astro. Mirrors the schema's `room` entity where
 * the two overlap (id, ambient, pairs); `trips` is a list because a room can hold
 * more than one visit, which the schema's single `trip` cannot express yet.
 */
export interface RoomConfig {
  id: string;
  title: string;
  trips: string[];
  ambient: 'palette-live' | 'palette-fixed' | 'neutral';
  pairs?: PairConfig[];
  basemap?: Basemap;
  /** Half the map window's width in kilometres. Default: fit the photos and the basemap's water. */
  mapRadiusKm?: number;
}

export class RoomConfigError extends Error {}

// --- sets and pairs -----------------------------------------------------------------

export interface RoomSet {
  trip: Trip;
  photos: Photo[];
  /** The visit's dates from the trip table, e.g. "24–25 February 2025". */
  label: string;
  /** Short toggle label, e.g. "February 2025". */
  short: string;
}

/**
 * The room's photos grouped by visit, in the config's trip order, keeping the
 * content set's order inside each visit. Pass only photos that may be shown
 * (displayable() from lib/content). A trip the content set lacks is a config
 * error; a trip with nothing to show is left out.
 */
export function roomSets(room: RoomConfig, shown: readonly Photo[], trips: readonly Trip[]): RoomSet[] {
  if (!room.trips.length) throw new RoomConfigError(`room ${room.id}: no trips`);
  const sets: RoomSet[] = [];
  for (const id of room.trips) {
    const trip = trips.find((t) => t.id === id);
    if (!trip) throw new RoomConfigError(`room ${room.id}: trip ${id} is not in the content set`);
    const photos = shown.filter((p) => p.trip === id);
    if (photos.length) sets.push({ trip, photos, label: visitDates(trip), short: visitShort(trip, room, trips) });
  }
  return sets;
}

/** The two photos of a two-visits pair, or null when either visit has nothing to show. */
export function resolvePair(pair: PairConfig, sets: readonly RoomSet[]): [Photo, Photo] | null {
  const pick = (tripId: string, photoId?: string): Photo | null => {
    const set = sets.find((s) => s.trip.id === tripId);
    if (!set) return null;
    if (photoId) return set.photos.find((p) => p.id === photoId) ?? null;
    return set.photos.find((p) => p.curation === 'flagship') ?? set.photos[0] ?? null;
  };
  const a = pick(pair.trips[0], pair.photos?.[0]);
  const b = pick(pair.trips[1], pair.photos?.[1]);
  return a && b && a.id !== b.id ? [a, b] : null;
}

// --- dates, times, places ----------------------------------------------------------

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function ymd(s: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) throw new RoomConfigError(`not a date: ${s}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** "24 February 2025" */
export function formatDate(s: string): string {
  const [y, m, d] = ymd(s);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** A trip's dates: "24–25 February 2025", "30 March – 2 April 2025", or one day. */
export function visitDates(trip: Pick<Trip, 'start' | 'end'>): string {
  const [y1, m1, d1] = ymd(trip.start);
  const [y2, m2, d2] = ymd(trip.end);
  if (y1 === y2 && m1 === m2 && d1 === d2) return formatDate(trip.start);
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${MONTHS[m1 - 1]} ${y1}`;
  if (y1 === y2) return `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]} ${y1}`;
  return `${formatDate(trip.start)} – ${formatDate(trip.end)}`;
}

/** "February 2025", or the full dates when another trip in the room starts in the same month. */
export function visitShort(trip: Trip, room: RoomConfig, trips: readonly Trip[]): string {
  const [y, m] = ymd(trip.start);
  const clash = room.trips.some((id) => {
    if (id === trip.id) return false;
    const t = trips.find((x) => x.id === id);
    if (!t) return false;
    const [y2, m2] = ymd(t.start);
    return y2 === y && m2 === m;
  });
  return clash ? visitDates(trip) : `${MONTHS[m - 1]} ${y}`;
}

type TimeFields = Pick<CaptureTime, 'corrected_local' | 'correction_source'> & { basis?: string };

/** True when a capture time may be shown as a time of day. */
export function timeVerified(t: TimeFields): boolean {
  return t.correction_source !== 'none' && t.basis !== 'trip-start';
}

/**
 * The local clock time to print, or null. An offset derived from iPhone anchors is
 * stated, not proven (T1's no-claim), so it carries "≈".
 */
export function timeLabel(t: TimeFields): string | null {
  if (!timeVerified(t)) return null;
  const m = /T(\d{2}):(\d{2})/.exec(t.corrected_local);
  if (!m) return null;
  const hhmm = `${m[1]}:${m[2]}`;
  return t.correction_source === 'iphone-anchor' ? `≈ ${hhmm}` : hhmm;
}

/** Decimal places a location's confidence supports. */
function coordDigits(c: LatLon['confidence']): number {
  return c === 'verified' ? 4 : c === 'derived' ? 3 : 2;
}

/** "47.56° N, 13.64° E", or null for an unknown location. */
export function formatCoords(loc: LatLon): string | null {
  if (loc.confidence === 'unknown' || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lon)) return null;
  const n = coordDigits(loc.confidence);
  const ns = loc.lat >= 0 ? 'N' : 'S';
  const ew = loc.lon >= 0 ? 'E' : 'W';
  return `${Math.abs(loc.lat).toFixed(n)}° ${ns}, ${Math.abs(loc.lon).toFixed(n)}° ${ew}`;
}

/** The label a location needs beside it; null only for a verified viewpoint. */
export function locationNote(loc: LatLon): string | null {
  switch (loc.confidence) {
    case 'verified':
      return null;
    case 'derived':
      return 'approximate';
    case 'area':
      return 'area only';
    default:
      return 'location unknown';
  }
}

export interface Signature {
  place: string;
  coords: string | null;
  note: string | null;
  /** The capture date when the time is verified, else the visit's dates. */
  date: string;
  time: string | null;
}

/** Place, coordinates, date, time: the line under every photograph. */
export function signature(photo: Photo, trip: Trip): Signature {
  const t = photo.time as TimeFields;
  const verified = timeVerified(t);
  return {
    place: photo.place,
    coords: formatCoords(photo.location),
    note: locationNote(photo.location),
    date: verified ? formatDate(t.corrected_local) : visitDates(trip),
    time: timeLabel(t),
  };
}

/** The signature as one plain string, for the viewer and accessible names. */
export function signatureText(s: Signature): string {
  const coords = s.coords ? (s.note ? `${s.coords} (${s.note})` : s.coords) : s.note;
  return [s.place, coords, s.date, s.time].filter(Boolean).join(' · ');
}

// --- exposure -----------------------------------------------------------------------

/** "1/125 s", "1/4 s", "30 s", "2.5 s", "0.6 s". */
export function formatShutter(s: number): string | null {
  if (!Number.isFinite(s) || s <= 0) return null;
  if (s >= 1) return `${Number.isInteger(s) ? s : Number(s.toFixed(1))} s`;
  const inv = 1 / s;
  const n = Math.round(inv);
  if (n >= 2 && Math.abs(inv - n) / n < 0.02) return `1/${n} s`;
  return `${Number(s.toFixed(2))} s`;
}

export function formatAperture(f: number): string | null {
  return Number.isFinite(f) && f > 0 ? `f/${Number(f.toFixed(1))}` : null;
}

export function formatIso(iso: number): string | null {
  return Number.isFinite(iso) && iso > 0 ? `ISO ${Math.round(iso)}` : null;
}

export function formatFocal(mm: number): string | null {
  return Number.isFinite(mm) && mm > 0 ? `${Number(mm.toFixed(1))} mm` : null;
}

/**
 * Shutter, aperture, ISO, focal length, time. Reads only those exposure keys;
 * never `camera` or `lens`.
 */
export function exposureParts(photo: Pick<Photo, 'exposure' | 'time'>): string[] {
  const e = photo.exposure;
  const num = (k: string): number => (typeof e[k] === 'number' ? (e[k] as number) : NaN);
  const parts = [
    formatShutter(num('shutter_s')),
    formatAperture(num('aperture')),
    formatIso(num('iso')),
    formatFocal(num('focal_mm')),
  ].filter((x): x is string => x !== null);
  parts.push(timeLabel(photo.time as TimeFields) ?? 'time unverified');
  return parts;
}

// --- map ----------------------------------------------------------------------------

/** The map's view box is 0..SIZE on both axes; the SVG slices it to its container. */
export const MAP_SIZE = 1000;

export interface MapView {
  lat0: number;
  lon0: number;
  radiusKm: number;
  /** view units per degree of longitude and of latitude */
  ux: number;
  uy: number;
}

/**
 * A square window around the photos' points and any `include` points (such as a
 * basemap's shoreline), local equirectangular. Centred on their bounding box, with
 * `pad` of margin, never smaller than 1 km across; `radiusKm` overrides the size.
 */
export function mapView(
  points: ReadonlyArray<{ lat: number; lon: number }>,
  opts: { radiusKm?: number; include?: ReadonlyArray<readonly number[]>; pad?: number } = {},
): MapView {
  const pts = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (!pts.length) throw new RoomConfigError('a room map needs at least one located photo');
  if (opts.radiusKm !== undefined && !(opts.radiusKm > 0)) throw new RoomConfigError('mapRadiusKm must be positive');
  const all = pts.map((p) => [p.lon, p.lat]).concat((opts.include ?? []).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])).map((q) => [q[0], q[1]]));
  const lons = all.map((q) => q[0]);
  const lats = all.map((q) => q[1]);
  const lon0 = (Math.min(...lons) + Math.max(...lons)) / 2;
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kmX = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  const kmY = 110.574;
  const halfKm = Math.max(((Math.max(...lons) - Math.min(...lons)) / 2) * kmX, ((Math.max(...lats) - Math.min(...lats)) / 2) * kmY);
  const radiusKm = opts.radiusKm ?? Math.max(0.5, halfKm * (1 + (opts.pad ?? 0.12)));
  const perKm = MAP_SIZE / 2 / radiusKm;
  return { lat0, lon0, radiusKm, ux: kmX * perKm, uy: kmY * perKm };
}

export function project(v: MapView, lon: number, lat: number): [number, number] {
  return [MAP_SIZE / 2 + (lon - v.lon0) * v.ux, MAP_SIZE / 2 - (lat - v.lat0) * v.uy];
}

const r1 = (x: number): number => Math.round(x * 10) / 10;

/** SVG path data for a set of [lon, lat] rings (use fill-rule evenodd for holes). */
export function ringsPath(v: MapView, rings: readonly (readonly (readonly number[])[])[]): string {
  return rings
    .filter((ring) => ring.length >= 3)
    .map((ring) => ring.map(([lon, lat], i) => `${i ? 'L' : 'M'}${r1(project(v, lon, lat)[0])} ${r1(project(v, lon, lat)[1])}`).join('') + 'Z')
    .join('');
}

function pointInRings(x: number, y: number, rings: Array<Array<[number, number]>>): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function distToRings(x: number, y: number, rings: Array<Array<[number, number]>>): number {
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j];
      const [bx, by] = ring[i];
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
    }
  }
  return best;
}

/**
 * Where to write a water body's name: the point inside the water, within a
 * central band of the view that every container shape keeps, that lies farthest
 * from the shore and at least `clearance` view units from every photo point.
 * Null when no such point exists.
 */
export function waterLabelPoint(
  v: MapView,
  water: Basemap['water'][number],
  avoid: ReadonlyArray<[number, number]>,
  band = 0.3,
  clearance = 120,
): [number, number] | null {
  const rings = [...water.outer, ...water.inner].map((ring) => ring.map(([lon, lat]) => project(v, lon, lat)));
  const lo = MAP_SIZE * (0.5 - band / 2);
  const hi = MAP_SIZE * (0.5 + band / 2);
  let best: [number, number] | null = null;
  let bestD = 0;
  for (let y = lo; y <= hi; y += 10) {
    for (let x = MAP_SIZE * 0.2; x <= MAP_SIZE * 0.8; x += 10) {
      if (!pointInRings(x, y, rings)) continue;
      if (avoid.some(([ax, ay]) => Math.hypot(x - ax, y - ay) < clearance)) continue;
      const d = distToRings(x, y, rings);
      if (d > bestD) {
        bestD = d;
        best = [x, y];
      }
    }
  }
  return best;
}

export interface PlaceLabel {
  x: number;
  y: number;
  /** text anchor point and anchor side */
  tx: number;
  ty: number;
  anchor: 'start' | 'end' | 'middle';
}

/** A place marker's label on the side farthest from the photo points. */
export function placeLabel(v: MapView, lon: number, lat: number, avoid: ReadonlyArray<[number, number]>, gap = 22): PlaceLabel {
  const [x, y] = project(v, lon, lat);
  const options: Array<[number, number, PlaceLabel['anchor']]> = [
    [gap, 0, 'start'], [-gap, 0, 'end'], [0, -gap, 'middle'], [0, gap * 1.6, 'middle'],
    [gap * 0.8, -gap * 0.8, 'start'], [-gap * 0.8, -gap * 0.8, 'end'], [gap * 0.8, gap * 1.2, 'start'], [-gap * 0.8, gap * 1.2, 'end'],
  ];
  // Score each side by the clearance of the label's rough box (60 x 24 units) from the points.
  const score = ([dx, dy, a]: [number, number, PlaceLabel['anchor']]): number => {
    const cx = x + dx + (a === 'start' ? 60 : a === 'end' ? -60 : 0);
    const cy = y + dy - 8;
    return Math.min(...avoid.map(([px, py]) => Math.hypot(cx - px, cy - py)), Infinity);
  };
  const [dx, dy, anchor] = options.reduce((b, o) => (score(o) > score(b) ? o : b));
  return { x, y, tx: x + dx, ty: y + dy, anchor };
}

/**
 * The halo around a photo's dot, in view units: the uncertainty the printed
 * coordinates themselves claim (half a unit in their last decimal place, on both
 * axes). An area location printed to 0.01 degree gets roughly 0.7 km, a derived one
 * about 70 m, a verified one none. It is a floor, not an estimate of where the
 * photographer stood.
 */
export function haloRadius(v: MapView, loc: LatLon): number {
  if (loc.confidence === 'verified') return 0;
  const half = 0.5 * 10 ** -coordDigits(loc.confidence);
  return Math.round(Math.hypot(half * v.ux, half * v.uy) * 10) / 10;
}

/**
 * Where the scale bar goes: the left end of the bar in the corner of the 4:5 window
 * every container shows (x 100..900) that lies farthest from the given points.
 */
export function quietCorner(units: number, busy: ReadonlyArray<readonly [number, number]>): [number, number] {
  const corners: Array<[number, number]> = [
    [MAP_SIZE * 0.14, MAP_SIZE * 0.07],
    [MAP_SIZE * 0.86 - units, MAP_SIZE * 0.07],
    [MAP_SIZE * 0.14, MAP_SIZE * 0.95],
    [MAP_SIZE * 0.86 - units, MAP_SIZE * 0.95],
  ];
  const clearance = ([x, y]: [number, number]): number => {
    let best = Infinity;
    for (let t = 0; t <= 1; t += 0.25) {
      const bx = x + t * units;
      for (const [px, py] of busy) best = Math.min(best, Math.hypot(bx - px, y - py));
    }
    return best;
  };
  return corners.reduce((b, c) => (clearance(c) > clearance(b) ? c : b));
}

/** A round scale-bar length (km) near a fifth of the view width, and its length in units. */
export function scaleBar(v: MapView): { km: number; units: number; label: string } {
  const target = (v.radiusKm * 2) / 5;
  const steps = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];
  const km = steps.reduce((b, s) => (Math.abs(s - target) < Math.abs(b - target) ? s : b));
  const units = (km * MAP_SIZE) / (v.radiusKm * 2);
  return { km, units, label: km < 1 ? `${Math.round(km * 1000)} m` : `${km} km` };
}

// --- ambient, colour, motion ------------------------------------------------------------

/** Room text colours. Checked against the lightest ambient in site/scripts/room.test.mjs. */
export const INK = '#ebe7e0';
export const INK_MUTED = '#a8a39a';

/**
 * The ambient a room is served with, before any script runs: for palette-live the
 * first photo alone, for palette-fixed every photo equally, for neutral the neutral.
 */
export function initialAmbient(
  room: Pick<RoomConfig, 'ambient'>,
  photos: ReadonlyArray<{ palette: readonly Swatch[] }>,
): { css: string; hex: string } {
  const c =
    room.ambient === 'neutral' || !photos.length
      ? ambient([])
      : room.ambient === 'palette-fixed'
        ? ambient(photos.map((p) => ({ palette: p.palette, area: 1 })))
        : ambient([{ palette: photos[0].palette, area: 1 }]);
  return { css: ambientCss(c), hex: oklchToHex(c) };
}

/** WCAG 2 contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const n = parseInt(hex.replace('#', ''), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Staggered arrival: the delay for the i-th photo arriving in one batch. */
export const ARRIVAL_STEP_MS = 110;
export const ARRIVAL_MAX_MS = 440;
export function arrivalDelay(i: number): number {
  return Math.min(Math.max(0, Math.floor(i)) * ARRIVAL_STEP_MS, ARRIVAL_MAX_MS);
}

/** Visible area in px² of a rectangle inside a viewport of w x h. */
export function visibleArea(r: { top: number; bottom: number; left: number; right: number }, w: number, h: number): number {
  const x = Math.max(0, Math.min(r.right, w) - Math.max(r.left, 0));
  const y = Math.max(0, Math.min(r.bottom, h) - Math.max(r.top, 0));
  return x * y;
}

// --- the page's payload for room-client.ts --------------------------------------------------

export interface ClientPhoto {
  id: string;
  title: string;
  alt: string;
  set: string;
  width: number;
  height: number;
  lqip: string;
  avif: string;
  webp: string;
  src: string;
  signature: string;
  exposure: string;
  note: string | null;
  /** halo radius in view units (haloRadius) */
  halo: number;
  /** map position in view units */
  x: number;
  y: number;
  palette: Swatch[];
}

export interface RoomPayload {
  room: string;
  ambient: RoomConfig['ambient'];
  /** photo ids in scroll order: the viewer's order */
  order: string[];
  photos: ClientPhoto[];
}
