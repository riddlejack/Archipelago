// The photography homepage's one config file (brief: docs/photography-run/homepage.md; the decisions behind every
// switch: docs/photography-run/homepage-decisions.md). Data only, no DOM: the rooms and their covers, the cover
// stage, the places of the semester and the trips between them, and the numbers. The page, the globe and the atlas
// are built on these exports and read nothing else about the journey.
//
// What is typed here: which room holds which place, which photograph stands for a place, the names as shown, and
// the coordinates of the six places no photograph in the content set locates (named town centres, public knowledge,
// two decimals). Everything else is computed from the content set's timeline (content.json `journey`, written by
// pipeline/journey.py from pipeline/config/trips.json) and its trips: dates, nights, the trips out and back, the
// counts, and every distance. A timeline that disagrees with this file stops the build with the reasons listed.
//
// Public-safe facts only: place, dates, nights, straight-line distance. Distances are straight lines over the Earth
// (WGS84 geodesics, _geo.ts), in kilometres; miles are for display, through components/ledger/units.ts.
import { content, displayable, type Photo } from '../../../lib/content';
import { roomLayout, roomSets, scrollOrder, visitDates, type RoomConfig } from '../../../components/room/room';
import { contentJourney, type Segment } from '../../../journey/numbers/numbers';
import { abiskoRoom, PHOTO as ABISKO } from '../abisko/_room';
import { australiaRoom, PHOTO as AUSTRALIA } from '../australia/_room';
import { COVERS as HIGH_PLACES_COVERS, HREF as HIGH_PLACES_HREF, TITLE as HIGH_PLACES_TITLE } from '../high-places/_room';
import { COVER as WYOMING_COVER, HREF as WYOMING_HREF, TITLE as WYOMING_TITLE } from '../wyoming/_room';
import { COVER as SAND_TO_SEA_COVER, HREF as SAND_TO_SEA_HREF, TITLE as SAND_TO_SEA_TITLE, sandToSeaRoom } from '../sand-to-sea/_room';
import { COVER as HOLY_CITIES_COVER, TITLE as HOLY_CITIES_TITLE, holyCitiesRoom } from '../holy-cities/_room';
import { geodesic } from './_geo';
import dayColours from './_days.json';

// --- the switches ------------------------------------------------------------------------------------------------

/** false keeps the one sentence under "Photography" out of a published build, and behind the draft line in a local one. */
export const INTRO_APPROVED = false;
/** false stops the cover changing by itself: it then changes only when a name in the rail is chosen. */
export const STAGE_AUTOPLAY = true;
/** The covers in the order the stage plays them and the rail lists them; the first is the one the page opens on. */
export const STAGE_ORDER = ['abisko', 'sand-to-sea', 'hallstatt', 'australia', 'holy-cities', 'meteora', 'wyoming'] as const;
/** false removes the one total from the page (the sum of the trips' straight lines, worded as a floor). */
export const SHOW_STRAIGHT_LINE_TOTAL = true;
/** The ceiling on the lightness (OKLCH L) of every ground on the page, the Abisko nights' clamp: raise it and the grounds lighten toward their photographs. */
export const GROUND_LIGHTNESS = 0.17;

export type RoomId = 'abisko' | 'sand-to-sea' | 'mountains' | 'australia' | 'holy-cities' | 'wyoming';
export type StageId = (typeof STAGE_ORDER)[number];
export type PlaceId =
  | 'vienna'
  | 'brussels'
  | 'prague'
  | 'jerusalem'
  | 'florence'
  | 'budapest'
  | 'salzburg'
  | 'hallstatt'
  | 'paris'
  | 'barcelona'
  | 'mauthausen'
  | 'abisko'
  | 'georgia'
  | 'morocco'
  | 'mallorca'
  | 'cinque-terre'
  | 'rome'
  | 'malta'
  | 'meteora'
  | 'wyoming'
  | 'australia';

/**
 * The cover photograph of each stage entry, one line each: every one is its room's own declared cover (the
 * contract in DIRECTION.md). Meteora's and Wyoming's were chosen by their room threads, not by Jack: he rules on
 * them on the choices page (tools/choices/homepage.json).
 */
export const COVERS: Record<StageId, string> = {
  abisko: ABISKO.tree, // the aurora over the lone tree, the room's opener
  'sand-to-sea': SAND_TO_SEA_COVER, // the lighthouse
  hallstatt: HIGH_PLACES_COVERS.room, // the lake stack, High places' cover
  australia: AUSTRALIA.apostles, // the Twelve Apostles in full sun, the room's opener
  'holy-cities': HOLY_CITIES_COVER, // the dome of St Peter's from below
  meteora: HIGH_PLACES_COVERS.meteora, // DSC_7821, the monastery on its rock: High places' cover for Meteora
  wyoming: WYOMING_COVER, // IMG_3241, three riders toward Mount Moran: the Wyoming room's opener and cover
};

/**
 * The rooms, in the order the page lists them. `ready` is the switch between a door and a photograph: only a ready
 * room is entered from the homepage; every other room's cover is shown as a photograph in place, and its places on
 * the map are photographs too. `href: null` is a room with no page yet (its title is provisional with it).
 */
const ROOM_CONFIG: Record<RoomId, { title: string; href: string | null; ready: boolean; cover: string; config?: () => RoomConfig }> = {
  abisko: { title: abiskoRoom().title, href: '/photography/abisko/', ready: true, cover: COVERS.abisko, config: abiskoRoom },
  'sand-to-sea': { title: SAND_TO_SEA_TITLE, href: SAND_TO_SEA_HREF, ready: false, cover: COVERS['sand-to-sea'], config: sandToSeaRoom },
  mountains: { title: HIGH_PLACES_TITLE, href: HIGH_PLACES_HREF, ready: false, cover: COVERS.hallstatt },
  australia: { title: australiaRoom().title, href: '/photography/australia/', ready: true, cover: COVERS.australia, config: australiaRoom },
  'holy-cities': { title: HOLY_CITIES_TITLE, href: '/photography/holy-cities/', ready: false, cover: COVERS['holy-cities'], config: holyCitiesRoom },
  wyoming: { title: WYOMING_TITLE, href: WYOMING_HREF, ready: false, cover: COVERS.wyoming },
};

/**
 * The stage: each cover's room, its place on the map, the anchor inside the room it leads to (when it is not the
 * room's own opener), and a title for a photograph that carries none of its own in the content set.
 */
const STAGE_CONFIG: Record<StageId, { room: RoomId; place: PlaceId; anchor?: string; untitled?: string }> = {
  abisko: { room: 'abisko', place: 'abisko' },
  'sand-to-sea': { room: 'sand-to-sea', place: 'mallorca', untitled: 'The lighthouse at Cap de Formentor' },
  hallstatt: { room: 'mountains', place: 'hallstatt' },
  australia: { room: 'australia', place: 'australia' },
  'holy-cities': { room: 'holy-cities', place: 'rome' },
  meteora: { room: 'mountains', place: 'meteora', anchor: 'meteora' },
  wyoming: { room: 'wyoming', place: 'wyoming' },
};

/**
 * Postcards: the one photograph of a place that no room holds, or null for a plain dot with its name and dates.
 * Only frames Jack marked Prominent or Use on the sort page, or kept in triage; never a frame of friends.
 * Mauthausen is on the map as a dot and never gets a photograph.
 */
export const POSTCARDS: Partial<Record<PlaceId, string | null>> = {
  vienna: 'vienna-20250331-001', // IMG_3393, the nun at the Belvedere (Prominent)
  brussels: 'brussels-20250125-001', // DSC_6330, the bride and groom in the rain (Prominent)
  georgia: 'georgia-20250330-001', // IMG_1510, the church on the cliff
  prague: 'prague-20250201-001', // DSC_6486, the guard (provisional: "edits needed" in triage, never ruled on)
  budapest: null, // only frames of friends
  paris: null,
  malta: null,
  salzburg: null,
  mauthausen: null,
};

/** For a place inside a room: the one photograph of that act shown at its place on the map while the room is not a door. */
const ACT_PHOTOS: Partial<Record<PlaceId, string>> = {
  abisko: COVERS.abisko,
  hallstatt: COVERS.hallstatt,
  meteora: COVERS.meteora,
  mallorca: COVERS['sand-to-sea'], // the lighthouse (Prominent)
  morocco: 'morocco-20250403-028', // DSC_5099, the camel caravan (Prominent; the other Prominent frame is a friend, close)
  'cinque-terre': 'cinque-terre-20250411-012', // DSC_6748, Monterosso and its beach (Jack's edit of November 27, in place of DSC_6749)
  // Barcelona's act in Sand to sea holds only camera stand-ins today; this finished frame is in Holy Cities.
  barcelona: 'barcelona-20250310-003', // IMG_1223, the nave of the Sagrada Família
  jerusalem: 'jerusalem-20250207-009', // DSC_7209, reading by the gold window (Prominent)
  rome: COVERS['holy-cities'], // IMG_1763, the dome (Prominent)
  florence: 'florence-20250215-009', // DSC_7682, the couple behind the cage (Prominent)
  wyoming: COVERS.wyoming,
  australia: COVERS.australia,
};

/** Where a place's coordinates come from: a trip's area centroid in the content set, or a named town centre. */
type Coords = { trip: string; else?: Centre } | Centre;
interface Centre {
  lat: number;
  lon: number;
  /** the town whose centre this is */
  of: string;
}

interface PlaceConfig {
  id: PlaceId;
  /** the name as shown */
  name: string;
  /** the country (or the island's), for a place-and-date line; absent where the name already says it */
  country?: string;
  coords: Coords;
  /** the timeline segments this place covers (content.json journey.segments), in date order */
  segments?: string[];
  /** off the semester: its trip in the content set */
  trip?: string;
  room?: RoomId;
  anchor?: string;
  showOnMap: boolean;
}

/** Timeline segments that are not a place: the flight home at the end of the semester. */
const NOT_A_PLACE = ['return-home'];

/** Places that never carry a photograph, whatever the tables above say. */
const NEVER_A_PHOTOGRAPH: PlaceId[] = ['mauthausen'];

const PLACE_CONFIG: PlaceConfig[] = [
  { id: 'vienna', name: 'Vienna', country: 'Austria', coords: { trip: 'vienna' }, showOnMap: true },
  { id: 'brussels', name: 'Brussels', country: 'Belgium', coords: { trip: 'brussels' }, segments: ['brussels'], showOnMap: true },
  { id: 'prague', name: 'Prague', country: 'Czechia', coords: { trip: 'prague', else: { lat: 50.09, lon: 14.42, of: 'Prague' } }, segments: ['prague'], showOnMap: true },
  { id: 'jerusalem', name: 'Jerusalem', coords: { trip: 'jerusalem' }, segments: ['jerusalem'], room: 'holy-cities', anchor: 'jerusalem', showOnMap: true },
  { id: 'florence', name: 'Florence', country: 'Italy', coords: { trip: 'florence' }, segments: ['florence'], room: 'holy-cities', anchor: 'florence', showOnMap: true },
  { id: 'budapest', name: 'Budapest', country: 'Hungary', coords: { lat: 47.5, lon: 19.04, of: 'Budapest' }, segments: ['budapest'], showOnMap: true },
  { id: 'salzburg', name: 'Salzburg', country: 'Austria', coords: { lat: 47.8, lon: 13.05, of: 'Salzburg' }, segments: ['salzburg'], showOnMap: true },
  { id: 'hallstatt', name: 'Hallstatt', country: 'Austria', coords: { trip: 'hallstatt-apr' }, segments: ['hallstatt-feb', 'hallstatt-apr'], room: 'mountains', anchor: 'hallstatt', showOnMap: true },
  { id: 'paris', name: 'Paris', country: 'France', coords: { lat: 48.86, lon: 2.35, of: 'Paris' }, segments: ['paris'], showOnMap: true },
  { id: 'barcelona', name: 'Barcelona', country: 'Spain', coords: { trip: 'barcelona' }, segments: ['barcelona', 'barcelona-transfer'], room: 'sand-to-sea', anchor: 'barcelona', showOnMap: true },
  // On the timeline, so on the map: a dot with its name and date, nothing else. showOnMap false takes it off (the place count then drops by one).
  { id: 'mauthausen', name: 'Mauthausen', country: 'Austria', coords: { lat: 48.24, lon: 14.52, of: 'Mauthausen' }, segments: ['mauthausen'], showOnMap: true },
  { id: 'abisko', name: 'Abisko', country: 'Sweden', coords: { trip: 'abisko' }, segments: ['abisko'], room: 'abisko', showOnMap: true },
  { id: 'georgia', name: 'Georgia', coords: { trip: 'georgia' }, segments: ['georgia'], showOnMap: true },
  { id: 'morocco', name: 'Morocco', coords: { trip: 'morocco' }, segments: ['morocco'], room: 'sand-to-sea', anchor: 'morocco', showOnMap: true },
  { id: 'mallorca', name: 'Mallorca', country: 'Spain', coords: { trip: 'mallorca' }, segments: ['mallorca'], room: 'sand-to-sea', anchor: 'mallorca', showOnMap: true },
  { id: 'cinque-terre', name: 'Cinque Terre', country: 'Italy', coords: { trip: 'cinque-terre' }, segments: ['cinque-terre'], room: 'sand-to-sea', anchor: 'cinque-terre', showOnMap: true },
  { id: 'rome', name: 'Rome', country: 'Italy', coords: { trip: 'rome-first' }, segments: ['rome-first', 'rome-second'], room: 'holy-cities', anchor: 'vatican', showOnMap: true },
  { id: 'malta', name: 'Malta', coords: { lat: 35.9, lon: 14.51, of: 'Valletta' }, segments: ['malta'], showOnMap: true },
  { id: 'meteora', name: 'Meteora', country: 'Greece', coords: { trip: 'athens-meteora' }, segments: ['athens-meteora'], room: 'mountains', anchor: 'meteora', showOnMap: true },
  // Off the semester: they leave the atlas's frame as bearings from Vienna, with their distance.
  { id: 'wyoming', name: 'Wyoming', country: 'United States', coords: { trip: 'wyoming' }, trip: 'wyoming', room: 'wyoming', showOnMap: true },
  { id: 'australia', name: 'Australia', coords: { trip: 'australia' }, trip: 'australia', room: 'australia', showOnMap: true },
];

// --- what the page reads -----------------------------------------------------------------------------------------

export interface HomeRoom {
  id: RoomId;
  title: string;
  /** The room's address, or null while it has no page. Link to it only when `ready`. */
  href: string | null;
  ready: boolean;
  /** photo id */
  cover: string;
  /** "20–24 March 2025", or the months a room of several visits spans */
  dates: string;
  /** Photographs the room shows, or null where no room exists yet. */
  count: number | null;
}

export interface Visit {
  /** the timeline segment, or the trip for a place off the semester */
  id: string;
  start: string;
  end: string;
  nights: number;
  /** "24–25 February 2025" */
  dates: string;
}

export interface Place {
  id: PlaceId;
  name: string;
  country: string | null;
  lat: number;
  lon: number;
  /** where the coordinates came from */
  coordsFrom: 'trip-centroid' | 'town-centre';
  /** the same, in words: which trip's centroid, or which town's centre */
  coordsNote: string;
  /** Vienna: where every line starts */
  base: boolean;
  /** false for Wyoming and Australia */
  semester: boolean;
  visits: Visit[];
  nights: number;
  /** every visit's dates, joined */
  dates: string;
  /** straight line from Vienna on WGS84, km (0 for Vienna) */
  km: number;
  /** bearing on leaving Vienna, degrees clockwise from north */
  bearing: number;
  room: RoomId | null;
  anchor: string | null;
  /** the room's address with the anchor, only when `kind` is 'door' */
  href: string | null;
  photo: Photo | null;
  showOnMap: boolean;
  /** door: its room is ready. photo: it has a photograph (an act's while its room is not ready, or a postcard). dot: a name and dates. */
  kind: 'door' | 'photo' | 'dot';
}

export interface StageCover {
  id: StageId;
  room: RoomId;
  /** its place on the map */
  place: PlaceId;
  photo: Photo;
  /** the name in the rail's list: the place's ("Mallorca"), a door's too, since the rooms have names of their own (Jack, November 29) */
  title: string;
  /** the room's name, for a door's "Enter Aurora" */
  roomTitle: string;
  /** the photograph's own title, for the viewer and for alt text */
  photoTitle: string;
  /** "Abisko, Sweden · 20–24 March 2025": the photograph's place and the dates of that visit */
  line: string;
  kind: 'door' | 'photo';
  /** the room's address, with the anchor, only when `kind` is 'door' */
  href: string | null;
}

export interface Chain {
  /** place ids in the order visited, starting and ending at Vienna */
  places: PlaceId[];
  /** the timeline segments it is made of */
  segments: string[];
  start: string;
  end: string;
  nights: number;
  dates: string;
  /** each straight line of the chain, km */
  legs: { from: PlaceId; to: PlaceId; km: number }[];
  /** the sum of its straight lines, km */
  km: number;
}

export interface JourneyNumbers {
  /** nights in the semester */
  nights: number;
  nightsAway: number;
  nightsInVienna: number;
  /** trips out and back */
  trips: number;
  /** places of the semester on the map (Vienna is the base, not one of them) */
  places: number;
  /** straight line from Vienna to each place, km */
  placeKm: Record<PlaceId, number>;
  /** the sum of each trip's straight lines, km, in date order */
  chainKm: number[];
  /** the sum of the trips' straight lines, km: a floor on the distance travelled, never a flown distance */
  totalKm: number;
}

export class HomeDataError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`photography homepage data (_home.ts): ${problems.join('; ')}`);
    this.name = 'HomeDataError';
    this.problems = problems;
  }
}

// --- resolution --------------------------------------------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nightsBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const monthOf = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];

/** "March 2025", "February – April 2025": the months a set of visits spans. */
function monthSpan(start: string, end: string): string {
  const [ya, yb] = [start.slice(0, 4), end.slice(0, 4)];
  if (ya !== yb) return `${monthOf(start)} ${ya} – ${monthOf(end)} ${yb}`;
  return monthOf(start) === monthOf(end) ? `${monthOf(start)} ${ya}` : `${monthOf(start)} – ${monthOf(end)} ${ya}`;
}

const journey = contentJourney();
const problems: string[] = [];
const shown = new Map(displayable().map((p) => [p.id, p]));
const tripOf = (id: string) => content.trips.find((t) => t.id === id);
const segmentOf = new Map<string, Segment>(journey.segments.map((g) => [g.id, g]));

function photoFor(id: string, what: string): Photo | null {
  const p = shown.get(id);
  if (!p) problems.push(`${what}: photo ${id} is not in the content set, or may not be shown`);
  return p ?? null;
}

function resolveCoords(c: PlaceConfig): Pick<Place, 'lat' | 'lon' | 'coordsFrom' | 'coordsNote'> {
  const centre = (k: Centre) => ({ lat: k.lat, lon: k.lon, coordsFrom: 'town-centre' as const, coordsNote: `the centre of ${k.of}, to two decimals` });
  if (!('trip' in c.coords)) return centre(c.coords);
  const t = tripOf(c.coords.trip);
  if (t) return { lat: t.centroid.lat, lon: t.centroid.lon, coordsFrom: 'trip-centroid', coordsNote: `area centroid of the ${c.coords.trip} trip in the content set` };
  if (c.coords.else) return centre(c.coords.else);
  problems.push(`place ${c.id}: trip ${c.coords.trip} is not in the content set, so it has no centroid`);
  return { lat: 0, lon: 0, coordsFrom: 'trip-centroid', coordsNote: '' };
}

const visit = (id: string, v: { start: string; end: string; nights: number }): Visit => ({ id, start: v.start, end: v.end, nights: v.nights, dates: visitDates(v) });

function resolvePlaces(): Place[] {
  const covered = new Map<string, PlaceId>();
  const baseConfig = PLACE_CONFIG.find((c) => c.id === 'vienna')!;
  const origin = resolveCoords(baseConfig);
  const span = nightsBetween(journey.scope.start, journey.scope.end);
  const away = journey.segments.reduce((n, g) => n + g.nights, 0);
  const out = PLACE_CONFIG.map((c): Place => {
    const at = resolveCoords(c);
    const base = c.id === 'vienna';
    let visits: Visit[] = [];
    if (base) visits = [visit(journey.scope.base, { start: journey.scope.start, end: journey.scope.end, nights: span - away })];
    else if (c.trip) {
      const t = tripOf(c.trip);
      if (t) visits = [visit(t.id, t)];
      else problems.push(`place ${c.id}: trip ${c.trip} is not in the content set`);
    }
    for (const s of c.segments ?? []) {
      const g = segmentOf.get(s);
      if (!g) problems.push(`place ${c.id}: segment ${s} is not on the timeline`);
      else if (covered.has(s)) problems.push(`segment ${s} belongs to both ${covered.get(s)} and ${c.id}`);
      else {
        covered.set(s, c.id);
        visits.push(visit(g.id, g));
      }
    }
    visits.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    const room = c.room ?? null;
    const photoId = room ? (ACT_PHOTOS[c.id] ?? null) : (POSTCARDS[c.id] ?? null);
    if (photoId && NEVER_A_PHOTOGRAPH.includes(c.id)) problems.push(`place ${c.id} never carries a photograph, but one is named for it`);
    const photo = photoId && !NEVER_A_PHOTOGRAPH.includes(c.id) ? photoFor(photoId, `place ${c.id}`) : null;
    const r = room ? ROOM_CONFIG[room] : null;
    if (r?.ready && !r.href) problems.push(`room ${room} is ready but has no address`);
    const door = Boolean(r?.ready && r.href);
    const line = base ? { km: 0, bearing: 0 } : geodesic(origin, at);
    return {
      id: c.id,
      name: c.name,
      country: c.country ?? null,
      ...at,
      base,
      semester: base || Boolean(c.segments?.length),
      visits,
      nights: visits.reduce((n, v) => n + v.nights, 0),
      dates: visits.map((v) => v.dates).join(' · '),
      km: line.km,
      bearing: line.bearing,
      room,
      anchor: c.anchor ?? null,
      href: door ? `${r!.href}${c.anchor ? `#${c.anchor}` : ''}` : null,
      photo,
      showOnMap: c.showOnMap,
      kind: door ? 'door' : photo ? 'photo' : 'dot',
    };
  });
  for (const g of journey.segments) if (!covered.has(g.id) && !NOT_A_PLACE.includes(g.id)) problems.push(`timeline segment ${g.id} (${g.start}) has no place in PLACES`);
  for (const id of NOT_A_PLACE) if (!segmentOf.has(id)) problems.push(`${id} is listed as not a place but is not on the timeline`);
  return out;
}

/** Vienna (the base), the places of the semester in date order, then Wyoming and Australia. */
export const PLACES: Place[] = resolvePlaces();
const placeById = new Map(PLACES.map((p) => [p.id, p]));
const placeOfSegment = new Map<string, PlaceId>(PLACE_CONFIG.flatMap((c) => (c.segments ?? []).map((s) => [s, c.id] as [string, PlaceId])));

/** A place by id. */
export function place(id: PlaceId): Place {
  return placeById.get(id)!;
}

function resolveChains(): Chain[] {
  // pipeline/journey.py's rule: the stays (segments with a night) in date order; one that starts the day the
  // one before it ends continues the same trip.
  const stays = journey.segments.filter((g) => g.nights > 0).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const runs: Segment[][] = [];
  for (const g of stays) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1].end === g.start) run.push(g);
    else runs.push([g]);
  }
  return runs.flatMap((run): Chain[] => {
    const ids = run.map((g) => placeOfSegment.get(g.id));
    if (ids.some((id) => !id)) return []; // already reported: a segment without a place
    const places: PlaceId[] = ['vienna', ...(ids as PlaceId[]), 'vienna'];
    const legs = places.slice(1).map((to, i) => ({ from: places[i], to, km: geodesic(place(places[i]), place(to)).km }));
    const [start, end] = [run[0].start, run[run.length - 1].end];
    return [{ places, segments: run.map((g) => g.id), start, end, nights: run.reduce((n, g) => n + g.nights, 0), dates: visitDates({ start, end }), legs, km: legs.reduce((n, l) => n + l.km, 0) }];
  });
}

/** The trips out and back, in date order: each leaves Vienna, passes through its places and returns. */
export const CHAINS: Chain[] = resolveChains();

/** Places visited from Vienna and back the same day: on the map, in no trip, and in no total. */
export const DAY_TRIPS: { place: PlaceId; date: string; km: number }[] = journey.segments
  .filter((g) => g.nights === 0 && placeOfSegment.has(g.id))
  .map((g) => ({ place: placeOfSegment.get(g.id)!, date: g.start, km: place(placeOfSegment.get(g.id)!).km }));

function resolveNumbers(): JourneyNumbers {
  const nights = nightsBetween(journey.scope.start, journey.scope.end);
  const nightsAway = journey.segments.reduce((n, g) => n + g.nights, 0);
  const numbers: JourneyNumbers = {
    nights,
    nightsAway,
    nightsInVienna: nights - nightsAway,
    trips: CHAINS.length,
    places: PLACES.filter((p) => p.semester && !p.base && p.showOnMap).length,
    placeKm: Object.fromEntries(PLACES.map((p) => [p.id, p.km])) as Record<PlaceId, number>,
    chainKm: CHAINS.map((c) => c.km),
    totalKm: CHAINS.reduce((n, c) => n + c.km, 0),
  };
  // The pipeline's own numbers (content.json journey.numbers), computed there from the same timeline.
  const theirs = new Map(journey.numbers.map((n) => [n.id, n.value]));
  for (const [id, mine] of [
    ['semester-nights', numbers.nights],
    ['nights-away', numbers.nightsAway],
    ['vienna-nights', numbers.nightsInVienna],
    ['trips-away', numbers.trips],
  ] as const) {
    if (theirs.get(id) !== mine) problems.push(`${id}: the timeline gives ${mine} here, the pipeline's journey numbers give ${theirs.get(id) ?? 'nothing'}`);
  }
  if (numbers.nightsInVienna !== journey.scope.recorded_nights) problems.push(`nights in Vienna: ${numbers.nightsInVienna} by subtraction, ${journey.scope.recorded_nights} recorded on the timeline`);
  if (numbers.nightsInVienna !== place('vienna').nights) problems.push(`nights in Vienna: ${numbers.nightsInVienna} by subtraction, ${place('vienna').nights} on its place`);
  const onPlaces = PLACES.filter((p) => p.semester && !p.base).reduce((n, p) => n + p.nights, 0);
  if (onPlaces !== numbers.nightsAway) problems.push(`nights away: ${numbers.nightsAway} on the timeline, ${onPlaces} summed over the places`);
  return numbers;
}

const NUMBERS = resolveNumbers();

/**
 * The numbers the page shows, all computed from the timeline: nights in the semester, away and in Vienna, trips out
 * and back, places, and the straight-line distances. Kilometres; convert with components/ledger/units.ts to show.
 */
export function journeyNumbers(): JourneyNumbers {
  return NUMBERS;
}

function roomDates(id: RoomId): string {
  const visits = PLACES.filter((p) => p.room === id).flatMap((p) => p.visits);
  if (!visits.length) return '';
  if (visits.length === 1) return visits[0].dates;
  const start = visits.reduce((a, v) => (v.start < a ? v.start : a), visits[0].start);
  const end = visits.reduce((a, v) => (v.end > a ? v.end : a), visits[0].end);
  return monthSpan(start, end);
}

/** How many photographs a room shows: the length of its scroll, as the room itself orders it. */
function roomCount(id: RoomId): number | null {
  const r = ROOM_CONFIG[id];
  if (!r.config) return null;
  try {
    const config = r.config();
    return scrollOrder(roomLayout(config, roomSets(config, displayable(), content.trips))).length;
  } catch (e) {
    // A ready room that cannot be counted is a broken door: stop. A room still being built is only a photograph here.
    if (r.ready) problems.push(`room ${id}: its photographs cannot be counted (${e instanceof Error ? e.message : String(e)})`);
    return null;
  }
}

/** The six rooms by id, in the order the page lists them. */
export const ROOMS = Object.fromEntries(
  (Object.keys(ROOM_CONFIG) as RoomId[]).map((id) => {
    const r = ROOM_CONFIG[id];
    photoFor(r.cover, `room ${id} cover`);
    return [id, { id, title: r.title, href: r.href, ready: r.ready, cover: r.cover, dates: roomDates(id), count: roomCount(id) } satisfies HomeRoom];
  }),
) as Record<RoomId, HomeRoom>;

/** A room's RoomConfig, where it has one (p-next: the islands page and the trip read a colour arrival's opener's sizes). */
export const roomConfigOf = (id: RoomId): RoomConfig | undefined => ROOM_CONFIG[id].config?.();

function resolveStage(): StageCover[] {
  return STAGE_ORDER.flatMap((id): StageCover[] => {
    const s = STAGE_CONFIG[id];
    const room = ROOMS[s.room];
    const at = place(s.place);
    const photo = photoFor(COVERS[id], `stage cover ${id}`);
    if (!photo) return [];
    const door = room.ready && room.href !== null;
    const photoTitle = photo.title ?? s.untitled;
    if (!photoTitle) problems.push(`stage cover ${id}: photo ${photo.id} has no title and none is given here`);
    // A list of places: each is named by where it is, a door too; its Enter says the room's name.
    const title = at.name;
    // The photograph's own place; then the map place's name unless the photograph's place already says it, or the
    // country when the two are the same word ("Abisko, Sweden", "Cap de Formentor, Mallorca").
    const named = photo.place.toLowerCase().includes(at.name.toLowerCase());
    const where = [photo.place, photo.place === at.name ? at.country : named ? null : at.name].filter(Boolean).join(', ');
    const trip = tripOf(photo.trip);
    if (!trip) problems.push(`stage cover ${id}: trip ${photo.trip} is not in the content set`);
    return [
      {
        id,
        room: s.room,
        place: s.place,
        photo,
        title,
        roomTitle: room.title,
        photoTitle: photoTitle ?? '',
        line: trip ? `${where} · ${visitDates(trip)}` : where,
        kind: door ? 'door' : 'photo',
        href: door ? `${room.href}${s.anchor ? `#${s.anchor}` : ''}` : null,
      },
    ];
  });
}

/** The covers the first screen plays, in STAGE_ORDER, each resolved to its photograph, words and destination. */
export const STAGE: StageCover[] = resolveStage();

/**
 * The semester's days in colour (written by pipeline/home_days.py): one entry per day from the first day of the
 * semester to the last, each a list of up to six kept photographs' dominant colours as [hex, weight] pairs.
 */
export const DAY_COLOURS = dayColours.days as unknown as [string, number][][][];
if (DAY_COLOURS.length !== NUMBERS.nights + 1)
  problems.push(`_days.json holds ${DAY_COLOURS.length} days but the semester has ${NUMBERS.nights + 1}; run pipeline/home_days.py`);

if (problems.length) throw new HomeDataError(problems);

/**
 * The one sentence under "Photography": a draft of the homepage thread's, built from the timeline's own numbers.
 * Shown only behind the draft line until INTRO_APPROVED; rewrite it here.
 */
export const INTRO = `I studied in Vienna from ${monthOf(journey.scope.start)} to ${monthOf(journey.scope.end)} ${journey.scope.end.slice(0, 4)} and spent ${NUMBERS.nightsAway} of those ${NUMBERS.nights} nights somewhere else, with a camera.`;
