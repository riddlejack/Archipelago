// The contribution calendar's HTML read into his last WEEKS weeks of squares (lib/github.ts; scripts/github-squares.mjs
// writes the snapshot with it). No imports, so a plain node script can load it.
export const WEEKS = 12;

export interface Squares {
  /** WEEKS columns, Sunday to Saturday each (GitHub's rows); a day after the last date is null */
  weeks: (number | null)[][];
  /** the last day's column and row: today, at build time */
  today: [number, number];
  /** the last date (YYYY-MM-DD) */
  to: string;
}

interface Day {
  date: string;
  level: number;
}

/** Every day in the calendar's HTML, in date order. */
export function parseDays(html: string): Day[] {
  const days: Day[] = [];
  for (const m of html.matchAll(/<td\b[^>]*>/g)) {
    const tag = m[0];
    const date = /data-date="(\d{4}-\d{2}-\d{2})"/.exec(tag)?.[1];
    const level = /data-level="([0-4])"/.exec(tag)?.[1];
    if (date && level) days.push({ date, level: Number(level) });
  }
  return days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const DAY = 86400000;

/** The last WEEKS weeks, the current one last (partial up to the last date). */
export function toSquares(days: Day[]): Squares | null {
  if (days.length < WEEKS * 7) return null;
  const last = days[days.length - 1].date;
  const lastT = utc(last);
  const sunday = lastT - new Date(lastT).getUTCDay() * DAY; // the current week's Sunday
  const start = sunday - (WEEKS - 1) * 7 * DAY;
  const byDate = new Map(days.map((d) => [d.date, d.level]));
  const weeks: (number | null)[][] = [];
  for (let w = 0; w < WEEKS; w++) {
    const col: (number | null)[] = [];
    for (let r = 0; r < 7; r++) {
      const t = start + (w * 7 + r) * DAY;
      col.push(t > lastT ? null : (byDate.get(new Date(t).toISOString().slice(0, 10)) ?? 0));
    }
    weeks.push(col);
  }
  return { weeks, today: [WEEKS - 1, new Date(lastT).getUTCDay()], to: last };
}

