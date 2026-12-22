// The contribution calendar's HTML read into his last WEEKS weeks of squares (lib/github.ts; scripts/github-squares.mjs
// writes the snapshot with it). No imports, so a plain node script can load it.
// 26 since November 6, midday (site-notes; Jack, N7: "we can make it a little bit bigger so it's the contribution graph
// and it could be maybe more like that size instead of the current smaller size"); it was 12.
export const WEEKS = 26;

export interface Squares {
  /** WEEKS columns, Sunday to Saturday each (GitHub's rows); a day after the last date is null */
  weeks: (number | null)[][];
  /** the last day's column and row: today, at build time */
  today: [number, number];
  /** the last date (YYYY-MM-DD) */
  to: string;
  /** his contributions over those weeks, from GitHub's own per-day counts (absent in an older snapshot) */
  total?: number;
  /** where each month begins: the column and the month's short name, as GitHub labels its graph */
  months?: [number, string][];
}

interface Day {
  date: string;
  level: number;
  /** that day's contributions, from GitHub's tool-tip for the day ("24 contributions on October 24th.") */
  count?: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Every day in the calendar's HTML, in date order. */
export function parseDays(html: string): Day[] {
  const days: Day[] = [];
  // each day's count, by the id of the day it is for
  const counts = new Map<string, number>();
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*(No|[\d,]+) contributions?\b/g)) {
    counts.set(m[1], m[2] === 'No' ? 0 : Number(m[2].replace(/,/g, '')));
  }
  for (const m of html.matchAll(/<td\b[^>]*>/g)) {
    const tag = m[0];
    const date = /data-date="(\d{4}-\d{2}-\d{2})"/.exec(tag)?.[1];
    const level = /data-level="([0-4])"/.exec(tag)?.[1];
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    if (date && level) days.push({ date, level: Number(level), count: id ? counts.get(id) : undefined });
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
  const byDate = new Map(days.map((d) => [d.date, d]));
  const weeks: (number | null)[][] = [];
  const months: [number, string][] = [];
  let total = 0;
  let counted = true;
  for (let w = 0; w < WEEKS; w++) {
    const col: (number | null)[] = [];
    for (let r = 0; r < 7; r++) {
      const t = start + (w * 7 + r) * DAY;
      const d = new Date(t);
      // a month's label over the column holding its first day (GitHub's own rule), none in the first column unless
      // that column holds the 1st (a label there would name a month mostly off the graph)
      if (d.getUTCDate() === 1 && t <= lastT) months.push([w, MONTHS[d.getUTCMonth()]]);
      if (t > lastT) {
        col.push(null);
        continue;
      }
      const day = byDate.get(d.toISOString().slice(0, 10));
      col.push(day?.level ?? 0);
      if (day && day.count === undefined) counted = false;
      total += day?.count ?? 0;
    }
    weeks.push(col);
  }
  return { weeks, today: [WEEKS - 1, new Date(lastT).getUTCDay()], to: last, months, ...(counted ? { total } : {}) };
}

