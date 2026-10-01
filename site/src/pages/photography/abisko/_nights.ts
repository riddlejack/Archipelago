// The Abisko room's two replayed nights: which magnetometer record each plays, from where its sky is
// seen, and over which hours. Shared by the page (captions, dial) and _night.ts (the drawing).
import mag20 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-20.json';
import mag21 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-21.json';
import mag22 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-22.json';
import mag23 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-23.json';
import { cetOnNight, clockCET, nightSignal, type MagRecord, type NightSignal } from '../../../atmosphere/aurora/activity';

export const RECORDS: Record<string, MagRecord> = {
  '2025-03-20': mag20 as MagRecord,
  '2025-03-21': mag21 as MagRecord,
  '2025-03-22': mag22 as MagRecord,
  '2025-03-23': mag23 as MagRecord,
};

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
  summary: MagRecord['summary'];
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
    summary: mag20.summary,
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
    summary: mag21.summary,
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
