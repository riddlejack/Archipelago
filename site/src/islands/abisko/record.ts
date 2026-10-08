// The island's clock and what the record says at it: the Abisko magnetometer (ABK, one-minute X) over the
// four nights of 20 to 24 March 2025, through the room's own mapping (atmosphere/aurora/activity.ts), and the
// modelled wind for the same hours. Pure: no DOM, no three.
import { at, nightSignal, type MagRecord, type NightSignal } from '../../atmosphere/aurora/activity';
import n20 from '../../atmosphere/records/generated/abisko/magnetometer-2025-03-20.json';
import n21 from '../../atmosphere/records/generated/abisko/magnetometer-2025-03-21.json';
import n22 from '../../atmosphere/records/generated/abisko/magnetometer-2025-03-22.json';
import n23 from '../../atmosphere/records/generated/abisko/magnetometer-2025-03-23.json';
import weather from '../../atmosphere/records/generated/abisko/weather.json';

export const NIGHTS = ['2025-03-20', '2025-03-21', '2025-03-22', '2025-03-23'] as const;
/** Minutes of each record that are played: 19:00 to 04:00 CET (the records start at 17:00 CET). */
export const M0 = 120;
export const M1 = 660;
export const NIGHT_MIN = M1 - M0;
export const SPAN_MIN = NIGHTS.length * NIGHT_MIN;

const signals: NightSignal[] = ([n20, n21, n22, n23] as unknown as MagRecord[]).map(nightSignal);

export interface Moment {
  /** which night, 0 to 3, and the minute inside its record */
  k: number;
  m: number;
  ms: number;
  intensity: number;
  restless: number;
  activity: number;
  /** X - baseline, nT */
  dx: number;
}

/** The record at g, minutes along the four nights laid end to end (wraps). */
export function moment(g: number): Moment {
  const w = ((g % SPAN_MIN) + SPAN_MIN) % SPAN_MIN;
  const k = Math.min(NIGHTS.length - 1, Math.floor(w / NIGHT_MIN));
  const m = M0 + (w - k * NIGHT_MIN);
  const s = signals[k];
  return { k, m, ms: s.start + m * 60000, intensity: at(s.intensity, m), restless: at(s.restless, m), activity: at(s.activity, m), dx: at(s.dx, m) };
}

/** g of a night's clock time, e.g. gOf(0, '22:40'). Times before noon belong to the morning after. */
export function gOf(k: number, hhmm: string): number {
  const [h, mi] = hhmm.split(':').map(Number);
  const fromFive = ((h < 12 ? h + 24 : h) - 17) * 60 + mi;
  return k * NIGHT_MIN + Math.min(M1, Math.max(M0, fromFive)) - M0;
}

/** The brightest and the quietest minute of the four nights (for the checks' named states). */
export function extremes(): { brightest: number; quietest: number } {
  let hi = -1;
  let lo = 2;
  let brightest = 0;
  let quietest = 0;
  for (let g = 0; g < SPAN_MIN; g++) {
    const a = moment(g).activity;
    if (a > hi) [hi, brightest] = [a, g];
    if (a < lo) [lo, quietest] = [a, g];
  }
  return { brightest, quietest };
}

/** "21 March, 01:40" for the minute at g, in CET. */
export function label(g: number): string {
  const d = new Date(moment(g).ms + 3600000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} March, ${hh}:${mm}`;
}

interface Hour { utc: string; wind_ms: number; wind_from_deg: number; t_c: number }
const hours: { ms: number; h: Hour }[] = (weather as unknown as { segments: { kind: string; hours: Hour[] }[] }).segments
  .filter((s) => s.kind === 'night')
  .flatMap((s) => s.hours.map((h) => ({ ms: Date.parse(h.utc), h })))
  .sort((a, b) => a.ms - b.ms);

/** The modelled wind (Open-Meteo, ECMWF IFS) for the hour nearest ms; the first night's where a night has none. */
export function windAt(ms: number): { ms: number; fromDeg: number; tC: number } {
  let best = hours[0];
  for (const e of hours) if (Math.abs(e.ms - ms) < Math.abs(best.ms - ms)) best = e;
  return { ms: best.h.wind_ms, fromDeg: best.h.wind_from_deg, tC: best.h.t_c };
}
