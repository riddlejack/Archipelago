// The weather each day photograph of the Abisko room was taken in, from the records stage's hourly
// Open-Meteo series (atmosphere/records/generated/abisko/weather.json): air temperature at 2 m and the
// 10 m wind, linearly interpolated between the two model hours around the photograph's time (the wind
// as a vector). Used at build time by the page (the day layer's data) and the colophon.
//
// Which time: the photograph's corrected time. The dog portraits carry only the day Jack gave for
// them (exported from Lightroom on the phone, capture time stripped), so they take the time of the one
// phone photograph from the dog yard that day, IMG_1319 (Jack holding a dog), and say so.
import weather from '../../../atmosphere/records/generated/abisko/weather.json';
import { content } from '../../../lib/content';
import { PHOTO } from './_room';

export interface DayWeather {
  /** air temperature, °C, one decimal */
  t: number;
  /** wind speed at 10 m, m/s, two decimals */
  w: number;
  /** direction the wind blows from, degrees */
  deg: number;
  /** the same as a 16-point compass word */
  from: string;
  /** the instant it was read for, ms UTC */
  ms: number;
  /** "10:28 CET, 21 March 2025" */
  at: string;
  /** how the time was chosen */
  basis: 'photo' | 'dog-yard';
  /** the record's segment (its point and model grid cell) */
  segment: string;
  point: { lat: number; lon: number };
  /** precipitation and snowfall recorded in the hour, mm and cm (none fell in any day hour) */
  precip: number;
  snow: number;
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

const cet = (ms: number) => {
  const d = new Date(ms + 3600e3);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} CET, ${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};

type Hour = (typeof weather.segments)[number]['hours'][number];

function at(ms: number): Omit<DayWeather, 'basis'> | null {
  const seg = weather.segments.find((s) => s.kind === 'day' && Date.parse(s.start_utc) - 3600e3 <= ms && ms <= Date.parse(s.end_utc) + 3600e3);
  if (!seg) return null;
  const hs = seg.hours.filter((h): h is Hour & { t_c: number; wind_ms: number; wind_from_deg: number } => h.t_c !== null && h.wind_ms !== null && h.wind_from_deg !== null);
  if (!hs.length) return null;
  let i = hs.findIndex((h) => Date.parse(h.utc) >= ms);
  if (i < 0) i = hs.length - 1;
  const b = hs[i];
  const a = hs[Math.max(0, i - 1)];
  const ta = Date.parse(a.utc);
  const tb = Date.parse(b.utc);
  const k = tb > ta ? Math.min(1, Math.max(0, (ms - ta) / (tb - ta))) : 0;
  // wind as a vector (towards which it blows does not matter for the mean: use "from")
  const vec = (h: typeof a) => [h.wind_ms * Math.sin((h.wind_from_deg * Math.PI) / 180), h.wind_ms * Math.cos((h.wind_from_deg * Math.PI) / 180)];
  const [ax, ay] = vec(a);
  const [bx, by] = vec(b);
  const x = ax + (bx - ax) * k;
  const y = ay + (by - ay) * k;
  const deg = ((((Math.atan2(x, y) * 180) / Math.PI) % 360) + 360) % 360;
  const hour = k < 0.5 ? a : b;
  return {
    t: Math.round((a.t_c + (b.t_c - a.t_c) * k) * 10) / 10,
    w: Math.round(Math.hypot(x, y) * 100) / 100,
    deg: Math.round(deg),
    from: compass(deg),
    ms,
    at: cet(ms),
    segment: seg.label,
    point: { lat: seg.point.lat, lon: seg.point.lon },
    precip: (hour as Hour & { precip_mm?: number | null }).precip_mm ?? 0,
    snow: (hour as Hour & { snow_cm?: number | null }).snow_cm ?? 0,
  };
}

/** Weather for every day photograph the room shows, by photo id. */
export function dayWeather(ids: readonly string[]): Record<string, DayWeather> {
  const byId = new Map(content.photos.map((p) => [p.id, p]));
  const yard = byId.get(PHOTO.jackDog);
  const yardMs = yard ? Date.parse(yard.time.corrected_utc) : NaN;
  const out: Record<string, DayWeather> = {};
  for (const id of ids) {
    const p = byId.get(id);
    if (!p) continue;
    const stated = (p.time as { basis?: string }).basis === 'stated-date';
    const ms = stated ? yardMs : Date.parse(p.time.corrected_utc);
    if (!Number.isFinite(ms)) continue;
    const w = at(ms);
    if (w) out[id] = { ...w, basis: stated ? 'dog-yard' : 'photo' };
  }
  return out;
}

/** The day records in one place, for the colophon: per segment, the range of what the layer shows. */
export function daySummary() {
  return weather.segments
    .filter((s) => s.kind === 'day')
    .map((s) => {
      const hs = s.hours as (Hour & { precip_mm?: number | null; snow_cm?: number | null })[];
      const ts = hs.map((h) => h.t_c).filter((x): x is number => x !== null);
      const ws = hs.map((h) => h.wind_ms).filter((x): x is number => x !== null);
      return {
        label: s.label,
        tMin: Math.min(...ts),
        tMax: Math.max(...ts),
        wMin: Math.min(...ws),
        wMax: Math.max(...ws),
        snow: hs.reduce((a, h) => a + (h.snow_cm ?? 0), 0),
        precip: hs.reduce((a, h) => a + (h.precip_mm ?? 0), 0),
      };
    });
}

/** The time of the dog-yard phone photograph the dog portraits borrow: "13:56 CET, 23 March 2025". */
export function yardClock(): string {
  const yard = content.photos.find((p) => p.id === PHOTO.jackDog);
  return yard ? cet(Date.parse(yard.time.corrected_utc)) : 'unknown';
}
