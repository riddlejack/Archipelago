// The wind over St Peter's Square on 13 April 2025, for the palms (_palms.ts) and for the words of their title.
// The record is _palms-wind.json: ERA5 reanalysis through Open-Meteo's archive (modelled, never "measured"); its
// request URL and retrieval date are in the file. Pure functions; safe at page build and in the browser.
import record from './_palms-wind.json';

export interface WindNow {
  /** Mean speed at 10 m, m/s, between the model's hours. */
  speed: number;
  /** The strongest gust of the hour the instant falls in, m/s (the model gives each hour's gusts at its end). */
  gust: number;
  /** Where the wind comes from, degrees clockwise from north. */
  from: number;
  /** Cloud cover, 0 to 1. */
  cloud: number;
}

export const WIND_RECORD = record;
export const MPH = 2.2369363;

const COMPASS16 = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east', 'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
/** "south-south-east" for a bearing: the nearest of sixteen points. */
export const compass16 = (deg: number) => COMPASS16[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** The record at a UTC instant: speed, direction and cloud between the hours; gusts from the hour that contains it. */
export function windAt(utc: string | number): WindNow {
  const ms = typeof utc === 'number' ? utc : Date.parse(utc);
  const hours = record.hours;
  const t0 = Date.parse(hours[0].utc);
  const x = Math.min(hours.length - 1, Math.max(0, (ms - t0) / 3600000));
  const i = Math.min(hours.length - 2, Math.floor(x));
  const f = x - i;
  const a = hours[i];
  const b = hours[i + 1];
  // the shorter way round between two bearings
  const turn = ((b.wind_direction_10m - a.wind_direction_10m + 540) % 360) - 180;
  return {
    speed: a.wind_speed_10m + (b.wind_speed_10m - a.wind_speed_10m) * f,
    gust: f > 0 ? b.wind_gusts_10m : a.wind_gusts_10m,
    from: (a.wind_direction_10m + turn * f + 360) % 360,
    cloud: (a.cloud_cover + (b.cloud_cover - a.cloud_cover) * f) / 100,
  };
}

/** The numbers the title says, whole miles an hour. */
export function windWords(utc: string | number): { mph: number; gustMph: number; from: string } {
  const w = windAt(utc);
  return { mph: Math.round(w.speed * MPH), gustMph: Math.round(w.gust * MPH), from: compass16(w.from) };
}
