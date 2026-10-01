// The Abisko room's two replayed nights: which magnetometer record each plays, from where its sky is
// seen, and over which hours. Shared by the page (captions, dial) and _night.ts (the drawing).
// The records themselves are not imported here, so the night layer's chunk stays small: the page's
// server components pass them in from _records.ts, and _night.ts fetches them after first paint.
import { cetOnNight, clockCET, nightSignal, type MagRecord, type NightSignal } from '../../../atmosphere/aurora/activity';

export const RECORDS: Record<string, MagRecord> = {};

/** Hand the four nights' records to this module (before any other call). */
export function useRecords(r: Record<string, MagRecord>): void {
  Object.assign(RECORDS, r);
}

export type NightId = 'night-one' | 'night-two';

export interface NightConfig {
  /** the magnetometer night (its evening's date) */
  record: string;
  dateLabel: string;
  /** skyline viewpoint id in skyline.json */
  viewpoint: string;
  viewLabel: string;
  /** the band's view: the bearing at the column's left edge and the degrees across the column */
  viewFrom: number;
  viewFov: number;
  showLapporten: boolean;
  /** the replay runs from `from` to `to`, CET clock on that night */
  from: string;
  to: string;
  storm: boolean;
}

export function summaryOf(cfg: NightConfig): MagRecord['summary'] {
  return RECORDS[cfg.record].summary;
}

export const NIGHTS: Record<NightId, NightConfig> = {
  // 20 March: the headlamp photographs (20:34 to 20:35 by the phone's own clock). Seen from the
  // night-one site, looking north over Torneträsk, where a quiet arc sits.
  'night-one': {
    record: '2025-03-20',
    dateLabel: '20 March 2025',
    viewpoint: 'night-one',
    viewLabel: 'the night-one site',
    viewFrom: 300,
    viewFov: 140,
    showLapporten: false,
    from: '18:00',
    to: '03:00',
    storm: false,
  },
  // 21 to 22 March, the most active of the four nights. Seen from Abisko looking east to south, over
  // Lapporten: the storm brings the curtains overhead and down over the valley. The replay runs to
  // 04:00, an hour longer than night one, so that it holds the record's most active hour
  // (02:00 to 03:00 UTC, 03:00 to 04:00 CET).
  'night-two': {
    record: '2025-03-21',
    dateLabel: '21–22 March 2025',
    viewpoint: 'abisko',
    viewLabel: 'Abisko',
    viewFrom: 10,
    viewFov: 170,
    showLapporten: true,
    from: '18:00',
    to: '04:00',
    storm: true,
  },
};

const signals = new Map<string, NightSignal>();
export function signalOf(record: string): NightSignal {
  let s = signals.get(record);
  if (!s) signals.set(record, (s = nightSignal(RECORDS[record])));
  return s;
}

/** Minute index (into the record) of a CET clock time on the night. */
export function minuteOf(cfg: NightConfig, hhmm: string): number {
  return (cetOnNight(cfg.record, hhmm) - signalOf(cfg.record).start) / 60000;
}

/** The night's most active minute inside its replay window: the still frame, and the storm's moment. */
export function peakMinute(cfg: NightConfig): number {
  return signalOf(cfg.record).peak(Math.round(minuteOf(cfg, cfg.from)), Math.round(minuteOf(cfg, cfg.to)));
}

export function clockOfMinute(cfg: NightConfig, m: number): string {
  return clockCET(signalOf(cfg.record).start + m * 60000);
}
