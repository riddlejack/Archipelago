// His GitHub contribution squares for the footer (whimsy-d, November 6, 2026; docs/SITE-WHIMSY-2026-11-05.md 1.6:
// "hover GitHub and a strip of his real contribution squares for the last 12 weeks fades in beside it, 1 px outlined,
// the way the About grid draws weeks"; Jack cares about the graph: "whatever can have it still contribute to my GitHub
// contributions").
//
// Read at build time from his public profile's contribution calendar (github.com/users/<name>/contributions, the HTML
// GitHub's own profile page loads), never in the browser. Each day is a <td> with its date and GitHub's level, 0 to 4
// (GitHub's quartiles of his own days). The build waits at most FETCH_MS for it; offline, or if GitHub changes the
// markup, the snapshot beside this file (github-squares.json, written by `node scripts/github-squares.mjs`) stands in,
// but only while it is recent enough to still be "the last 12 weeks" (STALE_DAYS); after that the footer shows
// nothing rather than old squares. Once a build: the promise is kept.
import snapshot from './github-squares.json';

import { DAY, utc, type Squares } from './github-calendar';
export { WEEKS, type Squares } from './github-calendar';
import { parseDays, toSquares } from './github-calendar';

const FETCH_MS = 6000;
const STALE_DAYS = 21;

let kept: Promise<Squares | null> | null = null;

/** His squares for this build, or null (nothing to show). */
export function githubSquares(user: string): Promise<Squares | null> {
  kept ??= (async () => {
    try {
      const r = await fetch(`https://github.com/users/${user}/contributions`, { signal: AbortSignal.timeout(FETCH_MS) });
      if (r.ok) {
        const s = toSquares(parseDays(await r.text()));
        if (s) return s;
      }
    } catch {
      // offline or slow: the snapshot below
    }
    const s = snapshot as Squares;
    if (!s?.to || Date.now() - utc(s.to) > STALE_DAYS * DAY) return null;
    return s;
  })();
  return kept;
}

/** The line under the squares: his count for the weeks shown, in GitHub's own words for its graph ("5,655
 *  contributions in the last year"), over the half year the footer shows (lib/github-calendar.ts WEEKS, 26). */
export function contributionsLine(total: number): string {
  return `${total.toLocaleString('en-US')} ${total === 1 ? 'contribution' : 'contributions'} in the last six months`;
}
