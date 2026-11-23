// The records the Wyoming page states, with their sources. Nothing here is typed from memory: the weather is
// _weather.json (Open-Meteo's archive, ERA5 reanalysis: model output, so "modelled", never "measured"), written from
// the pipeline's cache (pipeline/conditions_cache/) at the position the phone recorded at the ranch gate.
import weather from './_weather.json';

export interface WeatherHour {
  /** local time, ISO 8601 with its offset ("2025-08-09T09:00-06:00") */
  t: string;
  tempC: number;
  windKph: number;
  /** the direction the wind blows from, degrees */
  windDir: number;
  /** cloud cover, percent: total, low, mid, high */
  cloud: number;
  cloudLow: number;
  cloudMid: number;
  cloudHigh: number;
}

export const WEATHER = {
  kind: weather.kind as 'modelled',
  model: weather.model,
  sourceName: weather.source.name,
  url: weather.source.url,
  docs: weather.source.docs,
  fetched: weather.source.fetched,
  licence: weather.source.licence,
  licenceUrl: weather.source.licenceUrl,
  notice: weather.source.notice,
  timezone: weather.timezone,
  position: weather.position,
  hours: weather.hours as WeatherHour[],
};

/** The model hour holding a local instant ("2025-08-09T09:50" is in the 9:00 hour), or undefined outside the record. */
export function weatherAt(localIso: string): WeatherHour | undefined {
  const key = localIso.slice(0, 13);
  return WEATHER.hours.find((h) => h.t.slice(0, 13) === key);
}

/** Imperial, for the page. */
export const degF = (c: number): number => (c * 9) / 5 + 32;
export const mph = (kph: number): number => kph / 1.609344;

/** "August 8, 2025" from the record's first hour, and the same for its last: what the record covers. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso: string): string => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;
export const WEATHER_SPAN = { from: dayWords(WEATHER.hours[0].t), to: dayWords(WEATHER.hours[WEATHER.hours.length - 1].t) };
export const WEATHER_FETCHED = dayWords(WEATHER.fetched);
