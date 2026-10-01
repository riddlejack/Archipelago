// The Abisko room's two replayed nights: which magnetometer record each plays, from where its sky is
// seen, and over which hours. Shared by the page (captions, dial) and _night.ts (the drawing).
// The records themselves are not imported here, so the night layer's chunk stays small: the page's
// server components pass them in from _records.ts, and _night.ts fetches them after first paint.
import { cetOnNight, clockCET, nightSignal, type MagRecord, type NightSignal } from '../../../atmosphere/aurora/activity';
import type { CurtainDef } from '../../../atmosphere/aurora/renderer';

export const RECORDS: Record<string, MagRecord> = {};

/** Hand the four nights' records to this module (before any other call). */
export function useRecords(r: Record<string, MagRecord>): void {
  Object.assign(RECORDS, r);
}

/** The field's inclination at Abisko, degrees (IGRF, about 77.5° in 2025; approximate). */
export const INCLINATION = 77.5;

export type NightId = 'night-one' | 'night-two';

export interface NightConfig {
  /** the magnetometer night (its evening's date) */
  record: string;
  dateLabel: string;
  /** skyline viewpoint id in skyline.json */
  viewpoint: string;
  viewLabel: string;
  /** where the band's sky is seen from, in plain words for its caption */
  seenFrom: string;
  /** the band's camera: the bearing it faces, the degrees across the column, how far it looks up */
  yaw: number;
  hfov: number;
  pitch: number;
  /** the curtains that may light over this night, from the far north to overhead and south */
  curtains: CurtainDef[];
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
  // night-one site, looking north-east over Torneträsk, along the arcs as they recede towards magnetic
  // east, so the curtains sweep from the horizon up and overhead.
  'night-one': {
    record: '2025-03-20',
    dateLabel: '20 March 2025',
    viewpoint: 'night-one',
    viewLabel: 'the night-one site',
    seenFrom: 'from where the headlamp photographs were taken, east of the village',
    yaw: 42,
    hfov: 112,
    pitch: 34,
    // a soft arc low in the north always (after dusk); nearer arcs light as the field is disturbed, and
    // at the substorm's height a folded curtain stands overhead
    curtains: [
      { D: 260, seed: 11, fold: 45, curls: 0, thr: 0, weight: 0.8 },
      { D: 130, seed: 12, fold: 60, curls: 1, thr: 0, weight: 0.9 },
      { D: 30, seed: 13, fold: 80, curls: 2, thr: 0.18, weight: 1 },
      { D: -60, seed: 14, fold: 85, curls: 2, thr: 0.34, weight: 1 },
      { D: -24, seed: 17, fold: 30, curls: 0, thr: 0.62, weight: 0.8 },
      { D: -150, seed: 15, fold: 70, curls: 1, thr: 0.56, weight: 0.85 },
      { D: -290, seed: 16, fold: 50, curls: 1, thr: 0.8, weight: 0.6 },
    ],
    showLapporten: false,
    from: '18:00',
    to: '03:00',
    storm: false,
  },
  // 21 to 22 March, the most active of the four nights. Seen from Abisko looking south-east, over
  // Lapporten: the storm brings the curtains overhead and down over the valley. The replay runs to
  // 04:00, an hour longer than night one, so that it holds the record's most active hour
  // (02:00 to 03:00 UTC, 03:00 to 04:00 CET).
  'night-two': {
    record: '2025-03-21',
    dateLabel: '21–22 March 2025',
    viewpoint: 'abisko',
    viewLabel: 'Abisko',
    seenFrom: 'from the village, looking south-east over the valley to Lapporten',
    yaw: 128,
    hfov: 116,
    pitch: 38,
    // the storm: curtains from the north to overhead, where one folds around the magnetic zenith (the
    // corona), and on south over the valley and Lapporten
    curtains: [
      { D: 380, seed: 11, fold: 35, curls: 0, thr: 0, weight: 0.8 },
      { D: 210, seed: 12, fold: 55, curls: 1, thr: 0.12, weight: 0.9 },
      { D: 90, seed: 13, fold: 70, curls: 2, thr: 0.24, weight: 1 },
      { D: -25, seed: 14, fold: 85, curls: 2, thr: 0.42, weight: 1 },
      { D: -24, seed: 17, fold: 30, curls: 0, thr: 0.62, weight: 0.8 },
      { D: -130, seed: 15, fold: 70, curls: 1, thr: 0.58, weight: 0.9 },
      { D: -270, seed: 16, fold: 50, curls: 1, thr: 0.72, weight: 0.75 },
    ],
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

/** Night two's dusk ends on the evening's most active minute once the sky is dark enough to show it
 * (20:30 to 21:45 CET, the sun 13 to 17 degrees down). */
export function eveningMinute(cfg: NightConfig): number {
  return signalOf(cfg.record).peak(Math.round(minuteOf(cfg, '20:30')), Math.round(minuteOf(cfg, '21:45')));
}
