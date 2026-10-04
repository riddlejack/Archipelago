// The Holy Cities room's sun, photograph by photograph: for every photograph the room shows (SHOWN, _room.ts), its
// place and corrected time from the site's content and the sun's direction and height then (_sun.ts). Computed at page
// build, in Astro frontmatter (it imports the whole content set: never import this file from a browser script; pass the
// rows to the page as JSON, as _Sundial.astro does).
//
// Places: a phone frame carries its own coordinates; a camera frame has its area's (content `location.confidence`
// "area": the Old City, the square, the city), which moves the sun by well under a tenth of a degree. So the words
// say "at the Western Wall", never a standing point. Times are `time.corrected_utc` only, never the camera's own clock.
import { content, type Photo } from '../../../lib/content';
import { ROWS, SHOWN, PHOTO, HOLD } from './_room';
import { sunDay, sunPosition } from './_sun';

/** The obelisk in St Peter's Square (OpenStreetMap way 799694267, "Obelisco Vaticano", read October 4, 2026). */
export const OBELISK = { lat: 41.90224, lon: 12.45726 } as const;

/** The section whose photographs hold the sundial still (decisions page, "21 April stops"). */
export const STILL_SECTION = 'april-21';

export interface SunRow {
  id: string;
  /** The section's anchor in the room. */
  section: string;
  title: string;
  /** The place as the content words it, with a capital: "The Western Wall", "St Peter's Square". */
  place: string;
  /** "area" for a camera frame placed by its area, "exact" for a phone frame's own coordinates. */
  placed: 'area' | 'exact';
  lat: number;
  lon: number;
  utc: string;
  /** The local calendar day, "2025-04-13". */
  date: string;
  /** "13 April 2025, 10:42", the corrected local time. */
  when: string;
  /** Degrees clockwise from north. */
  azimuth: number;
  /** Degrees above the horizon as seen through the air; negative when the sun is down. */
  altitude: number;
  /** The day's sunset and the end of civil dusk there, local "HH:MM" (null in polar day or night). */
  sunset: string | null;
  civilDusk: string | null;
  /** "Sun 38° up, in the south-east". */
  words: string;
  /** Within a few miles of the obelisk: the square's own noon marks are true for this photograph's latitude. */
  rome: boolean;
  /** True for the photographs of 21 April: the shadow is set to its place and nothing animates. */
  still: boolean;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** "south-east" for an azimuth: the nearest of eight directions. */
export const compassWord = (azimuth: number) => COMPASS[Math.round((((azimuth % 360) + 360) % 360) / 45) % 8];

/** The sun in plain words. Degrees are whole; under half a degree either way it is "on the horizon". */
export function sunWords(azimuth: number, altitude: number): string {
  const where = `in the ${compassWord(azimuth)}`;
  const a = Math.round(altitude);
  if (a > 0) return `Sun ${a}° up, ${where}`;
  if (a === 0) return `Sun on the horizon, ${where}`;
  return `Sun down, ${-a}° under the horizon ${where}`;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "13 April 2025, 10:42" from "2025-04-13T10:42:07+02:00". */
const whenText = (local: string) => `${Number(local.slice(8, 10))} ${MONTHS[Number(local.slice(5, 7)) - 1]} ${local.slice(0, 4)}, ${local.slice(11, 16)}`;
/** "+02:00" → minutes. */
const zoneMin = (local: string) => {
  const m = local.match(/([+-])(\d\d):(\d\d)$/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};
const hm = (ms: number | null, zone: number) => {
  if (ms === null) return null;
  const t = new Date(Math.round(ms / 60000) * 60000 + zone * 60000);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
};

const held = new Set<string>(HOLD.map((n) => PHOTO[n]));
const sectionOf = new Map<string, string>();
for (const part of ROWS) for (const g of [part, ...part.sections]) for (const n of g.rows.flat()) if (!held.has(PHOTO[n])) sectionOf.set(PHOTO[n], g.anchor);

function row(p: Photo): SunRow {
  const { lat, lon } = p.location;
  const sun = sunPosition(lat, lon, p.time.corrected_utc);
  const zone = zoneMin(p.time.corrected_local);
  const day = sunDay(lat, lon, p.time.corrected_local.slice(0, 10));
  const section = sectionOf.get(p.id) ?? '';
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    id: p.id,
    section,
    title: p.title ?? '',
    place: capital(p.place),
    placed: p.location.confidence === 'verified' || p.location.confidence === 'derived' ? 'exact' : 'area',
    lat,
    lon,
    utc: p.time.corrected_utc,
    date: p.time.corrected_local.slice(0, 10),
    when: whenText(p.time.corrected_local),
    azimuth: round(sun.azimuth),
    altitude: round(sun.apparent),
    sunset: hm(day.sunset, zone),
    civilDusk: hm(day.civilDusk, zone),
    words: sunWords(sun.azimuth, sun.apparent),
    rome: Math.abs(lat - OBELISK.lat) < 0.05 && Math.abs(lon - OBELISK.lon) < 0.07,
    still: section === STILL_SECTION,
  };
}

/** Every photograph the room shows, in page order, with its sun. */
export function sunTable(): SunRow[] {
  const byId = new Map(content.photos.map((p) => [p.id, p]));
  return SHOWN.map((id) => byId.get(id)).filter((p): p is Photo => !!p).map(row);
}

/** One photograph's sun, for a ground or a passage that needs it at build. */
export const sunOf = (id: string): SunRow | undefined => sunTable().find((r) => r.id === id);
