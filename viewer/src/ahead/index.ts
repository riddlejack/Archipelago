// SHADERS MADE AHEAD. The first visit to a place waits a second and more for the browser to turn some ninety shaders into programs of this
// very graphics card; every later one finds them in the browser's store. So they are made while somebody still looks at the globe, on a card
// of a worker's own, and thrown away: what is left of them is that store. Which ones is written down after each build by a page that opened the
// places on a card of paper (site/tools/ahead.mjs). A list from another build costs nothing but the time: the place asks for what it needs.
import Hand from './hand?worker';

/** What the file says: every line of code once, codes by their lines, layouts, pipelines as they were asked for (with numbers for their codes and layouts), and which of them a place wants, the first picture's first. */
export interface Ahead { lines: string[]; codes: number[][]; groups: string[]; pipes: string[]; /** what the first picture of a rough copy wants, then the ones most places want */ order: number[]; places: Record<string, number[]> }
export type Put = { url: string; place?: string } | { rest: number };

let hand: Worker | null | undefined;
/** Begins with those that most places want, or with those of the place that is opened now. */
export function ahead(url: string, place?: string): void {
  if (hand === null || matchMedia('(pointer: coarse)').matches || !('gpu' in navigator) || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  if (!hand) {
    try { hand = new Hand(); } catch { hand = null; return; }
    const end = (): void => { hand?.terminate(); hand = null; };
    hand.onmessage = ({ data }) => { console.info(`${data as number} shaders made ahead`); end(); };
    hand.onerror = end;
  }
  hand.postMessage({ url, place } satisfies Put);
}
/** Somebody turns the globe: nothing for so many milliseconds. */
export const rest = (ms: number): void => hand?.postMessage({ rest: ms } satisfies Put);
