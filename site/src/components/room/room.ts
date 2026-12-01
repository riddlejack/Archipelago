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
import { scaleLabel, scaleStep } from '../ledger/units.ts';
import type { CaptureTime, LatLon, Photo, Swatch, Trip } from '../../lib/content.ts';
import { accent, ambient, ambientCss, oklchToHex, type Oklch } from '../../lib/ambient.ts';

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
 * One thing in a room's scroll. A photo (full width, small, or the night frame with
 * the computed sky behind it); a toggle between two photos of the same place; two
 * photos side by side at one height (a tall beside a wide); or a slot the page fills
 * (a story).
 */
export type RoomItem =
  | ({ kind: 'photo'; id: string; size?: 'full' | 'small' | 'sky' } & Placed)
  | { kind: 'toggle'; ids: [string, string]; title: string }
  | { kind: 'duo'; ids: [string, string] }
  /** maxVh: the row's height cap (default 72vh); the Abisko ending uses a taller pair. */
  | ({ kind: 'row'; cells: RowCell[]; maxVh?: number } & Placed)
  /** end: the room's ending, always the last thing before its last section; stays: its scene is its section's own, always
   *  the section's first or last item (arrange.ts) */
  | { kind: 'slot'; name: string; end?: boolean; stays?: 'first' | 'last' }
  /** A small-caps divider inside a section ("The dogs, 23 March"). */
  | { kind: 'label'; text: string };

/**
 * One cell of a gallery row: a photo (optionally small: shown at a fraction of the
 * row's height, bottom-aligned), or a slot the page fills (a video) with its aspect.
 * The cells of a row share one height: each is as wide as its aspect ratio asks.
 */
export type RowCell = { id: string; small?: boolean; scale?: number; under?: RowUnder | RowUnderPhoto } | { slot: string; ar: number; scale?: number };

/**
 * A photograph or a row at a width of its own (the arranging page, tools/arrange): a share of the column inside its
 * margins, centred unless it says a side. Desktop only; on a phone it is as wide as any other. A cell's `scale` is its
 * share of its row's height.
 */
export interface Placed {
  w?: number;
  align?: 'left' | 'right';
}

/**
 * A second photograph stacked under a photo in its row cell (the Sand to sea room: the 1,549 px blue eyes strip under
 * a wide frame, as large as its pixels allow): drawn and opened like the row's other photographs.
 */
export interface RowUnderPhoto {
  id: string;
}

/**
 * A slot stacked under a photo in its row cell (the Abisko lights clip under the signpost): the two
 * share the cell's width, and the cell is exactly as tall as the row's other photographs.
 */
export interface RowUnder {
  slot: string;
  ar: number;
}

/** How much of the row's height a small cell takes. */
export const SMALL_CELL = 0.58;

/** A full-column photograph's sizes (Room.astro's SIZES): the whole window in a room with no rail (map "none"), else
 *  the window less the rail (at least 260 px) from 960 px up. The islands page and the trip ask for a colour arrival's
 *  opener with the same (islands/page/warm-opener.ts), so the browser picks the room's own rendition. */
export const photoSizes = (room: Pick<RoomConfig, 'map' | 'basemap'>): string =>
  (room.map ?? (room.basemap ? 'basemap' : 'none')) === 'none' ? '100vw' : '(min-width: 960px) calc(100vw - 260px), 100vw';

/** A stretch of the scroll. A section with a trip is a visit: it gets the visit's dates as its heading and a rail link. */
export interface RoomSection {
  id: string;
  /** the part's name on the arranging page (tools/arrange), where its id no longer says what it holds */
  name?: string;
  trip?: string;
  /** The section's small-caps divider, when it is not a visit's dates ("20 March 2025", "The lights"). */
  label?: string;
  /**
   * The section's ground. A room whose sections declare one gets the ground system: a dark section
   * takes the live ambient, a light one the room's day ground with dark text, and the room interpolates
   * across each boundary as the visitor scrolls (ground.ts). Undeclared: the room behaves as before.
   */
  ground?: Ground;
  /**
   * A dark section's ground as one fixed colour in place of the live ambient (the Holy Cities room: black from the
   * top of the page to the end of the Holy Sepulchre, the candles photograph's own edge). Dark sections only; a light
   * section may follow one (the whiteout starts from the colour), not precede one. Where the colour changes the room puts its gap (`gap`, below), and the ground eases from one to the
   * other as that gap crosses the top of the viewport, so the section above has left the screen before the colour
   * moves (ground.ts). Default: the live ambient.
   */
  groundColor?: Oklch;
  /**
   * The gap the room puts before this section where the ground changes (ground.ts): its height
   * (default 70vh) and a slot the page fills inside it (the Abisko blue hour holds a sky band).
   */
  gap?: { vh?: number; slot?: string; dusk?: RoomDusk };
  /** The section this one's passage is drawn out of: it comes straight after it, whatever the order (arrange.ts). */
  follows?: string;
  /**
   * The slot whose passage draws this section's photographs (the Barcelona rows inside the Sand to sea room's greening):
   * Room renders no section for it and the viewer does not step through it; the page's component reads its items
   * (arrange.ts, sectionItems). It stands in the layout where it comes in the scroll, before the section whose gap
   * holds the passage, and holds photographs and rows of photographs only.
   */
  drawnIn?: string;
  items: RoomItem[];
}

export type Ground = 'dark' | 'light';

/** A link to another version of the same room, for comparing atmospheres in a local build. */
export interface RoomVariantLink {
  label: string;
  href: string;
  current: boolean;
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
  /** The scroll, in order. Default: every shown photo by visit, then the pairs. */
  layout?: RoomSection[];
  /**
   * The pinned map: the OSM basemap (default when there is one), a relief region's hillshade, none (no rail), or
   * blank: the rail without a map, for a room whose rail holds its own instruments (the Australia room).
   */
  map?: 'basemap' | 'relief' | 'none' | 'blank';
  /** Relief region for map "relief". */
  relief?: string;
  /** Other versions of this room to compare with; shown only in a local build. */
  variants?: RoomVariantLink[];
  /** A second name under the title (the Abisko room: the Northern Sámi name), with its language tag. */
  titleNote?: { place?: string; text: string; lang: string };
  /** Names written on the relief map's water, at a point in the water, in each name's language. */
  mapLabels?: { lon: number; lat: number; parts: { text: string; lang: string }[] }[];
  /** A room with grounds may hold its night ground darker than the ambient's clamps (the Abisko nights). */
  night?: { maxL: number; maxC: number };
  /**
   * The rail's caption clears once no photograph is in view (a gap, an open sky), and the next caption
   * comes only with its photograph (the Abisko room). Default: the last caption holds.
   */
  captionClears?: boolean;
  /**
   * With captionClears: while no photograph is in view the rail map's dot is hidden too, and it lands on the
   * next photograph's place rather than travelling there (the Abisko room: at the day's beat it sat on the last
   * night photograph's place). Default: the dot holds its last place.
   */
  mapDotClears?: boolean;
  /**
   * The rail's caption names only a photograph with at least this share of its own area on screen (the Holy Cities
   * room: 0.25), the largest such in view; with none, the caption is empty. After an empty caption the next photograph
   * is taken from a little over the share (CAPTION_SHARE_HYSTERESIS), so one that sits near it does not flicker
   * between its name and nothing. Default: off.
   */
  captionMinShare?: number;
  /**
   * The light sections' ground, when it is not the default cold off-white (lightness DAY_L, chroma up to DAY_C): the
   * Australia room's sand. Its hue still comes from the light sections' photographs.
   */
  dayGround?: { l: number; maxC: number; h?: number };
  /**
   * Camera frames whose capture time is the camera's clock read through its own offset tag (basis "camera-offset",
   * no correction source), in a room where that offset was fixed from phone photographs: show the pipeline's local
   * date and time with this note beside them (the Holy Cities room: "camera clock, corrected from phone metadata").
   * Default: the camera's own clock, marked "camera clock, unconfirmed".
   */
  cameraClockNote?: string;
  /**
   * Photographs the page draws itself (in a slot) that the viewer should still step through, after the layout's own,
   * in this order (the Wyoming horse cell: the cut-out and the frame it was cut from). Each must be a photo the room
   * may show; its slot gives it a link with data-open. Default: none.
   */
  viewerAlso?: string[];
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

/**
 * The room's layout, checked against what may be shown. Without a layout: one section
 * per visit holding its photos, then each pair as a toggle. With one: every photo it
 * names must be shown in this room (a trip of the room, displayable; or a guest, moved in
 * from another room on the arranging page), and a photo may appear once, except as the
 * second side of a toggle.
 */
export function roomLayout(room: RoomConfig, sets: readonly RoomSet[], guests: readonly Photo[] = []): RoomSection[] {
  const shown = new Map([...sets.flatMap((s) => s.photos), ...guests].map((p) => [p.id, p]));
  if (!room.layout) {
    const out: RoomSection[] = sets.map((s) => ({
      id: `visit-${s.trip.id}`,
      trip: s.trip.id,
      items: s.photos.map((p) => ({ kind: 'photo' as const, id: p.id })),
    }));
    const toggles = (room.pairs ?? []).flatMap((pair) => {
      const two = resolvePair(pair, sets);
      return two ? [{ kind: 'toggle' as const, ids: [two[0].id, two[1].id] as [string, string], title: 'Two visits' }] : [];
    });
    if (toggles.length) out.push({ id: `pairs-${room.id}`, items: toggles });
    return out;
  }
  const seen = new Set<string>();
  const use = (id: string, repeat = false): void => {
    if (!shown.has(id)) throw new RoomConfigError(`room ${room.id}: layout names ${id}, which is not a photo this room may show`);
    if (seen.has(id) && !repeat) throw new RoomConfigError(`room ${room.id}: layout shows ${id} twice`);
    seen.add(id);
  };
  for (const sec of room.layout) {
    if (sec.drawnIn && sec.items.some((it) => (it.kind === 'row' ? it.cells.some((c) => 'slot' in c || c.under) : it.kind !== 'photo'))) throw new RoomConfigError(`room ${room.id}: section ${sec.id} is drawn in ${sec.drawnIn} and holds photographs and rows of photographs only`);
    if (sec.trip && !sets.some((s) => s.trip.id === sec.trip)) throw new RoomConfigError(`room ${room.id}: section ${sec.id} names trip ${sec.trip}, which has nothing to show`);
    for (const it of sec.items) {
      if (it.kind === 'photo') use(it.id);
      else if (it.kind === 'duo') it.ids.forEach((id) => use(id));
      else if (it.kind === 'row') {
        // (six: the Sand to sea headscarves, one series of five portraits, and the worm-walk clip at their size)
        // (one: a clip left alone by the arranging page)
        if ((it.cells.length < 2 && !it.cells.some((c) => 'slot' in c)) || !it.cells.length || it.cells.length > 6) throw new RoomConfigError(`room ${room.id}: a row holds two to six cells`);
        for (const c of it.cells) if ('id' in c) {
          use(c.id);
          if (c.under && 'id' in c.under) use(c.under.id);
        }
      }
      else if (it.kind === 'toggle') {
        use(it.ids[0]);
        use(it.ids[1], true);
      }
    }
  }
  return room.layout;
}

/** Photo ids in scroll order, each once: the viewer's order (a section drawn inside a passage is not stepped through). */
export function scrollOrder(layout: readonly RoomSection[]): string[] {
  const out: string[] = [];
  const add = (id: string) => {
    if (!out.includes(id)) out.push(id);
  };
  for (const sec of layout.filter((s) => !s.drawnIn))
    for (const it of sec.items) {
      if (it.kind === 'photo') add(it.id);
      else if (it.kind === 'duo') it.ids.forEach(add);
      else if (it.kind === 'row') it.cells.forEach((c) => 'id' in c && (add(c.id), c.under && 'id' in c.under && add(c.under.id)));
      else if (it.kind === 'toggle') it.ids.forEach(add);
    }
  return out;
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

/** "February 24, 2025" */
export function formatDate(s: string): string {
  const [y, m, d] = ymd(s);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** A trip's dates: "February 24–25, 2025", "March 30 – April 2, 2025", or one day. */
export function visitDates(trip: Pick<Trip, 'start' | 'end'>): string {
  const [y1, m1, d1] = ymd(trip.start);
  const [y2, m2, d2] = ymd(trip.end);
  if (y1 === y2 && m1 === m2 && d1 === d2) return formatDate(trip.start);
  if (y1 === y2 && m1 === m2) return `${MONTHS[m1 - 1]} ${d1}–${d2}, ${y1}`;
  if (y1 === y2) return `${MONTHS[m1 - 1]} ${d1} – ${MONTHS[m2 - 1]} ${d2}, ${y1}`;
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

type TimeFields = Pick<CaptureTime, 'corrected_local' | 'correction_source'> & {
  basis?: string;
  camera_local?: string;
  camera_clock?: string;
  /** the camera's own offset tag ("+01:00"), which the pipeline reads its clock through */
  camera_offset?: string;
  /** basis "stated-date": the date Jack gives for a file whose own time is an export stamp ("March 2025") */
  date_label?: string;
};

/** A file whose written time is not a capture time (pipeline/time.py apply_stated_dates): no time of day at all. */
export function statedDate(t: TimeFields): string | null {
  return t.basis === 'stated-date' && typeof t.date_label === 'string' ? t.date_label : null;
}

/**
 * The camera's own clock, for a photo whose time was never corrected: the date and
 * HH:MM exactly as the camera wrote them. Shown only with "camera clock, unconfirmed"
 * beside it. Null when the time is corrected, or the camera wrote no usable time.
 */
export function cameraClock(t: TimeFields): { date: string; hhmm: string } | null {
  if (timeVerified(t) || t.camera_clock === 'missing' || t.camera_clock === 'unparseable' || t.basis === 'trip-start' || statedDate(t)) return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})/.exec(t.camera_local ?? '');
  if (!m) return null;
  return { date: formatDate(`${m[1]}-${m[2]}-${m[3]}`), hhmm: `${m[4]}:${m[5]}` };
}

export const CAMERA_CLOCK_NOTE = 'camera clock, unconfirmed';

/**
 * The pipeline's local date and HH:MM for a camera frame read through the camera's own offset tag (basis
 * "camera-offset", no correction source), for a room that says how that offset was fixed (RoomConfig.cameraClockNote).
 * Null for anything else.
 */
export function cameraOffsetTime(t: TimeFields): { date: string; hhmm: string } | null {
  if (timeVerified(t) || t.basis !== 'camera-offset' || t.camera_clock !== 'ok' || typeof t.camera_offset !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(t.corrected_local ?? '');
  if (!m) return null;
  return { date: formatDate(`${m[1]}-${m[2]}-${m[3]}`), hhmm: `${m[4]}:${m[5]}` };
}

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
  /** The capture date when the time is verified or the camera wrote one, else the visit's dates. */
  date: string;
  time: string | null;
  /** "camera clock, unconfirmed" when the date and time are the camera's own, uncorrected. */
  clock: string | null;
}

/** Place, coordinates, date, time: the line under every photograph. `cameraClockNote`: RoomConfig.cameraClockNote. */
export function signature(photo: Photo, trip: Trip, cameraClockNote?: string): Signature {
  const t = photo.time as TimeFields;
  const verified = timeVerified(t);
  const set = cameraClockNote ? cameraOffsetTime(t) : null;
  const cam = set ?? cameraClock(t);
  return {
    place: photo.place,
    coords: formatCoords(photo.location),
    note: locationNote(photo.location),
    date: verified ? formatDate(t.corrected_local) : cam ? cam.date : (statedDate(t) ?? visitDates(trip)),
    time: timeLabel(t) ?? cam?.hhmm ?? null,
    clock: set ? cameraClockNote! : cam ? CAMERA_CLOCK_NOTE : null,
  };
}

/** The signature as one plain string, for the viewer and accessible names. */
export function signatureText(s: Signature): string {
  const coords = s.coords ? (s.note ? `${s.coords} (${s.note})` : s.coords) : s.note;
  return [s.place, coords, s.date, s.time ? (s.clock ? `${s.time} (${s.clock})` : s.time) : null].filter(Boolean).join(' · ');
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
 * Shutter, aperture, ISO, focal length, time (corrected; else the camera's own
 * clock, marked so; else "time unverified"). Reads only those exposure keys;
 * never `camera` or `lens`. With `cameraClockNote` (RoomConfig.cameraClockNote) a
 * camera frame read through its offset tag shows the pipeline's local time.
 */
export function exposureParts(photo: Pick<Photo, 'exposure' | 'time'>, cameraClockNote?: string): string[] {
  const e = photo.exposure;
  const num = (k: string): number => (typeof e[k] === 'number' ? (e[k] as number) : NaN);
  const parts = [
    formatShutter(num('shutter_s')),
    formatAperture(num('aperture')),
    formatIso(num('iso')),
    formatFocal(num('focal_mm')),
  ].filter((x): x is string => x !== null);
  const t = photo.time as TimeFields;
  // An export-stamped file shows no time, and no "time unverified" either: it has none to verify.
  if (statedDate(t)) return parts;
  const set = cameraClockNote ? cameraOffsetTime(t) : null;
  const cam = cameraClock(t);
  parts.push(timeLabel(t) ?? set?.hhmm ?? (cam ? `${cam.hhmm} camera clock` : 'time unverified'));
  return parts;
}

// --- relief map ---------------------------------------------------------------------

/** The part of a relief's projection the pinned map needs (pipeline/terrain.py writes it). */
export interface ReliefProjection {
  west: number;
  north: number;
  m_per_deg_lon: number;
  m_per_deg_lat: number;
  cell_m: number;
  width_px: number;
  height_px: number;
}

/** A photo's point in hillshade pixels. */
export function reliefPoint(pr: ReliefProjection, lon: number, lat: number): [number, number] {
  return [((lon - pr.west) * pr.m_per_deg_lon) / pr.cell_m, ((pr.north - lat) * pr.m_per_deg_lat) / pr.cell_m];
}

/** Units per degree in hillshade pixels, in the shape haloRadius() reads. */
export function reliefUnits(pr: ReliefProjection): Pick<MapView, 'ux' | 'uy'> {
  return { ux: pr.m_per_deg_lon / pr.cell_m, uy: pr.m_per_deg_lat / pr.cell_m };
}

/**
 * The window of the hillshade the pinned map shows: a box of the given aspect
 * (width / height) around the points, `pad` of their extent on each side, never
 * smaller than `minHeightPx`, kept inside the image.
 */
export function reliefWindow(
  pr: ReliefProjection,
  points: ReadonlyArray<readonly [number, number]>,
  aspect = 0.8,
  minHeightPx = 640,
  pad = 0.6,
): { x: number; y: number; w: number; h: number } {
  const xs = points.map((q) => q[0]);
  const ys = points.map((q) => q[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let h = Math.max(minHeightPx, (Math.max(...ys) - Math.min(...ys)) * (1 + 2 * pad), ((Math.max(...xs) - Math.min(...xs)) * (1 + 2 * pad)) / aspect);
  h = Math.min(h, pr.height_px, pr.width_px / aspect);
  const w = h * aspect;
  const x = Math.min(Math.max(0, cx - w / 2), pr.width_px - w);
  const y = Math.min(Math.max(0, cy - h / 2), pr.height_px - h);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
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

/** A round imperial scale-bar length (feet or miles, units.ts) near a fifth of the view width: its length in km, in units, and its label. */
export function scaleBar(v: MapView): { km: number; units: number; label: string } {
  const m = scaleStep(((v.radiusKm * 2) / 5) * 1000);
  const km = m / 1000;
  const units = (km * MAP_SIZE) / (v.radiusKm * 2);
  return { km, units, label: scaleLabel(m) };
}

/**
 * A light-to-dark change of ground spread over a stretch of scroll longer than its gap (ground.ts Dusk; off unless a
 * section's gap sets it, the Wyoming room's evening). The change begins when the top of the element `from.sel`
 * (a selector inside the room) stands at `from.at` of the window's height (0 its top, 1 its bottom) and is complete
 * when the top of `to.sel` stands at `to.at`; the ground walks from the day ground through `path` (OKLCH, lightness
 * falling) to its last stop, which the dark section then holds. With a dusk the room's inks are computed from the
 * ground every frame (ground.ts inksOn) and switch polarity once.
 */
export interface RoomDusk {
  from: { sel: string; at: number };
  to: { sel: string; at: number };
  path: Oklch[];
  /** the colour the change starts from where a layer covers the window as it begins (ground.ts Dusk.from) */
  start?: Oklch;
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
  room: Pick<RoomConfig, 'ambient' | 'night'>,
  photos: ReadonlyArray<{ palette: readonly Swatch[] }>,
): { css: string; hex: string; accent: string } {
  const c0 =
    room.ambient === 'neutral' || !photos.length
      ? ambient([])
      : room.ambient === 'palette-fixed'
        ? ambient(photos.map((p) => ({ palette: p.palette, area: 1 })))
        : ambient([{ palette: photos[0].palette, area: 1 }]);
  const c = room.night ? holdNight(c0, room.night) : c0;
  return { css: ambientCss(c), hex: oklchToHex(c), accent: ambientCss(accent(c)) };
}

/** A night ground held under a room's own clamps (RoomConfig.night). */
export function holdNight(c: Oklch, night: { maxL: number; maxC: number }): Oklch {
  return { l: Math.min(c.l, night.maxL), c: Math.min(c.c, night.maxC), h: c.h };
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

/** A photo's own accent (its signature line): the accent of the ambient it would make alone. */
export function photoAccent(palette: readonly Swatch[]): string {
  return ambientCss(accent(ambient([{ palette, area: 1 }])));
}

/**
 * The night frame's own sky tones, for the computed sky around it: the Milky Way's tint (the
 * photo's lightest swatch short of white) and a two-stop field (its mid and dark sky swatches),
 * so the drawn sky continues the photograph's colour rather than a generic one. A re-edit of the
 * photo re-runs the palette, and the tones follow.
 */
export function skyTones(palette: readonly Swatch[]): { tint: string; field: [string, string] } | null {
  const sw = palette
    .filter((x) => Array.isArray(x.oklch) && /^#[0-9a-f]{6}$/i.test(x.hex))
    .sort((a, b) => a.oklch![0] - b.oklch![0]);
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = [...sw].reverse().find((x) => x.oklch![0] < 0.85);
  const dark = sw.find((x) => x.oklch![0] > 0.2);
  const mid = sw.find((x) => x.oklch![0] > (dark?.oklch![0] ?? 0.2) + 0.08);
  if (!light || !dark || !mid) return null;
  const [r, g, b] = rgb(light.hex);
  const rgba = (hex: string, a: number) => `rgb(${rgb(hex).join(' ')} / ${a})`;
  return { tint: `${r},${g},${b}`, field: [rgba(mid.hex, 0.5), rgba(dark.hex, 0.42)] };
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
  /** The ground of the section the photo sits in, in a room with grounds. */
  ground?: Ground;
}

export interface RoomPayload {
  room: string;
  map: 'basemap' | 'relief' | 'none' | 'blank';
  ambient: RoomConfig['ambient'];
  /** photo ids in scroll order: the viewer's order */
  order: string[];
  photos: ClientPhoto[];
  /** Present when the room's sections declare grounds: the day ground and its inks (ground.ts). */
  grounds?: GroundPalette;
  /** RoomConfig.captionClears */
  captionClears?: boolean;
  /** RoomConfig.mapDotClears */
  mapDotClears?: boolean;
  /** RoomConfig.captionMinShare */
  captionMinShare?: number;
}

/** How far over RoomConfig.captionMinShare a photograph must come before an empty caption takes it. */
export const CAPTION_SHARE_HYSTERESIS = 0.03;

/** The colours of a room with grounds. Night is the live ambient; day is fixed per room. */
export interface GroundPalette {
  /** The day ground, oklch() CSS, and the same as #rrggbb. */
  day: string;
  dayHex: string;
  /** The blue the room passes through from day to night (blue hour). */
  blue: string;
  /** Text on the day ground and its muted form; both at least 4.5:1 on it. */
  dayInk: string;
  dayInkMuted: string;
  /** The accent on the day ground (signature line, map dot): the day photos' hue, dark enough to read. */
  dayAccent: string;
  /** The room's own clamps on the night ground (RoomConfig.night), if any. */
  night?: { maxL: number; maxC: number };
}

// --- grounds (a room whose sections declare dark or light) -----------------------------------

/**
 * The day ground from the day photographs' swatches: their pixel-weighted hue, as a cold off-white
 * (OKLCH lightness DAY_L, chroma at most DAY_C), with the blue-hour stop and the inks for it. The
 * inks are checked to be at least 4.5:1 on the ground (contrast()); a room whose day photographs
 * blend to no hue at all gets a neutral white.
 */
export const DAY_L = 0.965;
export const DAY_C = 0.014;
export function groundPalette(
  dayPhotos: ReadonlyArray<{ palette: readonly Swatch[] }>,
  opts: { l: number; maxC: number; h?: number } = { l: DAY_L, maxC: DAY_C },
): GroundPalette {
  let a = 0;
  let b = 0;
  let w = 0;
  for (const p of dayPhotos)
    for (const s of p.palette) {
      if (!Array.isArray(s.oklch) || !(s.weight > 0)) continue;
      const h = (s.oklch[2] * Math.PI) / 180;
      a += s.weight * s.oklch[1] * Math.cos(h);
      b += s.weight * s.oklch[1] * Math.sin(h);
      w += s.weight;
    }
  // A room may name the hue itself (the Australia sand, from its sand photographs' warm swatches).
  const hue = opts.h ?? (w > 0 ? ((((Math.atan2(b, a) * 180) / Math.PI) % 360) + 360) % 360 : 0);
  const chroma = opts.h !== undefined ? opts.maxC : w > 0 ? Math.min(opts.maxC, Math.hypot(a, b) / w) : 0;
  const day = { l: opts.l, c: chroma, h: hue };
  const ink = { l: 0.24, c: Math.min(0.03, chroma * 2), h: hue };
  const muted = { l: 0.42, c: Math.min(0.03, chroma * 2), h: hue };
  const acc = { l: 0.42, c: 0.09, h: hue };
  // the dusk's middle stop: a deep slate twilight blue, not a flat mid-blue (Jack, October 1)
  const blue = { l: 0.36, c: 0.06, h: 268 };
  const out: GroundPalette = {
    day: ambientCss(day),
    dayHex: oklchToHex(day),
    blue: ambientCss(blue),
    dayInk: oklchToHex(ink),
    dayInkMuted: oklchToHex(muted),
    dayAccent: oklchToHex(acc),
  };
  for (const [k, v] of [['ink', out.dayInk], ['muted ink', out.dayInkMuted], ['accent', out.dayAccent]] as const)
    if (contrast(v, out.dayHex) < 4.5) throw new RoomConfigError(`day ground ${out.dayHex}: ${k} ${v} is under 4.5:1`);
  return out;
}
