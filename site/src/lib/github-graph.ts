// The footer's GitHub graph as markup (site-notes-3, November 6, 2026): the months, the squares and the count line, one
// string, so the build (components/kit/Footer.astro) and the browser (its fresh copy from /api/github, the Pages
// Function in tools/ship/functions-live) draw it the same way. No imports but the calendar's, so a client bundle stays
// small. The squares as the footer has drawn them since whimsy-d: a day with nothing on it a 1 px outline, a day with
// work a flat square by GitHub's own level, today the last square.
import type { Squares } from './github-calendar';

export const SQ = 10; // a square's side, CSS px
export const GAP = 2;

/** The line under the squares: his count for the weeks shown, in GitHub's own words for its graph ("5,655
 *  contributions in the last year"), over the half year the footer shows (lib/github-calendar.ts WEEKS, 26). */
export function contributionsLine(total: number): string {
  return `${total.toLocaleString('en-US')} ${total === 1 ? 'contribution' : 'contributions'} in the last six months`;
}

/** The graph's width in CSS px, and its inner markup. */
export function graphMarkup(s: Squares): { w: number; html: string } {
  const w = s.weeks.length * (SQ + GAP) - GAP;
  const h = 7 * (SQ + GAP) - GAP;
  const months = s.months ?? [];
  const m = months.length
    ? `<span class="kit-foot__months">${months
        .map(([c, name]) => `<span class="kit-foot__month${c >= s.weeks.length - 2 ? ' kit-foot__month--end' : ''}" style="--col:${c * (SQ + GAP)}px">${name}</span>`)
        .join('')}</span>`
    : '';
  const cols = s.weeks
    .map((col, x) => {
      const rects = col
        .map((lv, y) => {
          if (lv === null) return '';
          if (x === s.today[0] && y === s.today[1]) return `<rect class="sq sq--today" x="${x * (SQ + GAP)}" y="${y * (SQ + GAP)}" width="${SQ}" height="${SQ}"/>`;
          if (lv === 0) return `<rect class="sq sq--0" x="${x * (SQ + GAP) + 0.5}" y="${y * (SQ + GAP) + 0.5}" width="${SQ - 1}" height="${SQ - 1}"/>`;
          return `<rect class="sq sq--${lv}" x="${x * (SQ + GAP)}" y="${y * (SQ + GAP)}" width="${SQ}" height="${SQ}"/>`;
        })
        .join('');
      return `<g style="--w:${x}">${rects}</g>`;
    })
    .join('');
  const svg = `<svg class="kit-foot__squares" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${cols}</svg>`;
  const count = s.total != null ? `<span class="kit-foot__count">${contributionsLine(s.total)}</span>` : '';
  return { w, html: m + svg + count };
}
