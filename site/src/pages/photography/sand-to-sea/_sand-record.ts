// The record behind the desert's drifting sand, and the words the page says about it (one place for both).
// _sand-wind.json: Open-Meteo's archive (ERA5, modelled) at the dunes, 30.24 N 5.60 W, hourly through 3 and 4 April
// 2025, with its URL and fetch date. The hour shown is 4 pm GMT on 3 April (the afternoon of the dune photographs):
// every number on the page is read from the record here, never typed.
import doc from './_sand-wind.json';

const HOUR = '2025-04-03T16:00';
const i = doc.hourly.time.indexOf(HOUR);
if (i < 0) throw new Error(`sand-to-sea: _sand-wind.json has no hour ${HOUR}`);

export const SAND_WIND = {
  source: doc.source,
  url: doc.url,
  fetched: doc.fetched,
  hour: HOUR,
  /** mph at 10 m (modelled) */
  mph: doc.hourly.wind_speed_10m[i],
  gustMph: doc.hourly.wind_gusts_10m[i],
  /** degrees the wind blows from, north 0, east 90 */
  fromDeg: doc.hourly.wind_direction_10m[i],
};

/** The way the sand travels on the page, north up: a unit vector (x right, y down). */
export function windOnPage(): [number, number] {
  const to = ((SAND_WIND.fromDeg + 180) * Math.PI) / 180;
  return [Math.sin(to), -Math.cos(to)];
}

/** Draft words (Jack has not approved them). */
export const SAND_WORDS = {
  title: 'Draw in the sand.',
  line: `The ground is drawn in JavaScript and drifts on the wind modelled for the dunes that afternoon: ${Math.round(SAND_WIND.mph)} mph, gusting ${Math.round(SAND_WIND.gustMph)}.`,
};
