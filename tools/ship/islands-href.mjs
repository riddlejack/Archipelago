// The islands page's address, for the ship tools: $ISLANDS_HREF when set (tools/ship/deploy.sh sets it from the tree
// it builds), else ISLANDS_HREF of site/src/islands/page/words.ts in this checkout (/lab/islands/ on main,
// /photography/ on the release branch).
import { readFileSync } from 'node:fs';

const fromWords = () => {
  try {
    const t = readFileSync(new URL('../../site/src/islands/page/words.ts', import.meta.url), 'utf8');
    return /export const ISLANDS_HREF = '([^']+)'/.exec(t)?.[1];
  } catch { return undefined; }
};
export const ISLANDS_HREF = process.env.ISLANDS_HREF || fromWords() || '/lab/islands/';
/** The islands page under /lab/ (main): the cut keeps it and what is under it, and drops the other lab pages. */
export const ISLANDS_IN_LAB = ISLANDS_HREF.startsWith('/lab/');
