// The Abisko room's sky: one viewpoint, one set of curtains, and one timeline through the four nights of
// the Abisko magnetometer record (20 to 24 March 2025). Shared by the page (captions, the polar dial, the
// scrubber) and _night.ts (the drawing).
//
// The room no longer ties any minute to a place in the scroll or to a photograph. The sky plays on its
// own: in the aurora section it loops through the evening of 20 March (loopOf) until the visitor takes the
// four-night scrubber there; in the ending it loops through the storm night (stormLoop). Only the headlamp
// phone frames carry a real time; they are ticks on the trace, nothing more.
//
// The timeline: each night from 19:00 to 04:00 CET (minutes M0 to M1 of its record, which starts at
// 17:00 CET), the four nights end to end, so a global minute g runs from 0 to G_MAX.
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

export const NIGHT_KEYS = ['2025-03-20', '2025-03-21', '2025-03-22', '2025-03-23'] as const;
export type NightKey = (typeof NIGHT_KEYS)[number];
/** Each night on the timeline: 19:00 to 04:00 CET, minutes into a record that starts at 17:00 CET. */
export const SPAN_FROM = '19:00';
export const SPAN_TO = '04:00';
export const M0 = 120;
export const M1 = 660;
export const NL = M1 - M0;
export const G_MAX = NIGHT_KEYS.length * NL;

/**
 * The sky's camera and curtains, for the whole room: from the village, looking east-south-east along the
 * arcs as they recede towards magnetic east, with Lapporten on the skyline to the right. A wide lens looking
 * up, so arcs in the north sweep from the left horizon up and overhead. One view, held still: the skyline
 * never moves on screen.
 */
export const SKY = {
  viewpoint: 'abisko',
  viewLabel: 'Abisko',
  seenFrom: 'from the village, looking east along Torneträsk to Lapporten',
  yaw: 104,
  hfov: 118,
  pitch: 36,
  // a soft arc in the north always (after dusk); nearer arcs light as the field is disturbed; in a storm
  // a folded curtain stands overhead and more come south over the valley
  curtains: [
    { D: 300, seed: 11, fold: 45, curls: 0, thr: 0, weight: 0.85 },
    { D: 150, seed: 12, fold: 60, curls: 1, thr: 0, weight: 0.95 },
    { D: 55, seed: 13, fold: 80, curls: 2, thr: 0.16, weight: 1 },
    { D: -40, seed: 14, fold: 85, curls: 2, thr: 0.32, weight: 1 },
    { D: -140, seed: 15, fold: 70, curls: 1, thr: 0.55, weight: 0.85 },
    { D: -280, seed: 16, fold: 50, curls: 1, thr: 0.74, weight: 0.65 },
  ] as CurtainDef[],
  /** at most this much curtain light in all (in curtains at full): a storm stays readable, never a tangle */
  maxLit: 2.8,
};

const signals = new Map<string, NightSignal>();
export function signalOf(record: string): NightSignal {
  let s = signals.get(record);
  if (!s) signals.set(record, (s = nightSignal(RECORDS[record])));
  return s;
}

const clampG = (g: number) => Math.min(G_MAX - 1e-6, Math.max(0, g));

/** The night and the minute of its record at a global minute. */
export function fromG(g: number): { k: number; night: NightKey; m: number } {
  const x = clampG(g);
  const k = Math.min(NIGHT_KEYS.length - 1, Math.floor(x / NL));
  return { k, night: NIGHT_KEYS[k], m: M0 + (x - k * NL) };
}

/** The global minute of a minute of a night's record. */
export function toG(night: string, m: number): number {
  const k = NIGHT_KEYS.indexOf(night as NightKey);
  return k * NL + Math.min(NL, Math.max(0, m - M0));
}

/** Minute index (into the night's record) of a CET clock time on that night. */
export function minuteOf(night: string, hhmm: string): number {
  return (cetOnNight(night, hhmm) - signalOf(night).start) / 60000;
}

/** The global minute of a CET clock time on a night ("22:40" on the night of the 20th). */
export function gOf(night: NightKey, hhmm: string): number {
  return toG(night, minuteOf(night, hhmm));
}

/** The instant (ms) of a global minute. */
export function msOfG(g: number): number {
  const p = fromG(g);
  return signalOf(p.night).start + p.m * 60000;
}

export function clockOfG(g: number): string {
  return clockCET(msOfG(g));
}

/** "20 March" for the night a global minute is on, by its calendar date (after midnight, the next day). */
export function dateOfG(g: number): string {
  const d = new Date(msOfG(g) + 60 * 60000);
  return `${d.getUTCDate()} March`;
}

/** The most active minute (global) between two global minutes. */
export function peakG(g0: number, g1: number): number {
  let best = g0;
  let bestA = -1;
  for (let g = Math.ceil(g0); g <= g1; g++) {
    const p = fromG(g);
    const a = signalOf(p.night).activity[Math.round(p.m)];
    if (a > bestA) {
      bestA = a;
      best = g;
    }
  }
  return best;
}

/**
 * The loop the sky plays in the aurora section, through the night of 20 March: it enters at 22:40 on the
 * fading edge of the evening's substorm (moderately active, the ribboned arcs), drifts on through the calm
 * hours after midnight into the active spell after 02:00, then wraps to 21:50, rises through the substorm's
 * height at 22:20 and comes round to where it entered.
 */
export function loopOf() {
  return { from: gOf('2025-03-20', '21:50'), to: gOf('2025-03-20', '02:40'), enter: gOf('2025-03-20', '22:40') };
}

/**
 * The ending's loop: the storm night of 21 to 22 March, replaying on its own. Not its busiest minute (the
 * sudden 03:12 surge, a wash of light) but its most beautiful hour, chosen by eye from held minutes: from
 * 00:30 CET, as the field sinks and folded curtains stand with dark sky between them, into the first half
 * hour of the three hours GFZ rated Kp 6− (from 01:00 CET), round again at 01:30 before the light turns to
 * a wash. Its still (reduced motion, phones) is the minute `still`.
 */
export function stormLoop() {
  return { from: gOf('2025-03-21', '00:30'), to: gOf('2025-03-21', '01:30'), still: gOf('2025-03-21', '00:50') };
}

/** The storm: the most active minute of the night of 21 to 22 March (Kp 6−, GFZ). */
export function stormG(): number {
  return peakG(toG('2025-03-21', M0), toG('2025-03-21', M1));
}
