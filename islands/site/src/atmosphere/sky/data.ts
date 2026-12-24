// Generated sky data (T7). pipeline/sky.py writes generated/: stars.json (HYG v4.4 to
// V 7), milkyway.png + milkyway.json (Gaia DR2 brightness on a J2000 grid),
// sources.json (notices), and solves/<photo id>.json (astrometry.net plate solves).
// Every solve file is checked on import, so a malformed one fails the build.
import { checkSolve, decideSky, type SkyDecision, type SkyPhoto, type SolveRecord } from './sky';
import mwMeta from './generated/milkyway.json';
import sources from './generated/sources.json';
import milkyway from './generated/milkyway.png';
import starsUrl from './generated/stars.json?url';

const SOLVES = import.meta.glob<unknown>('./generated/solves/*.json', { eager: true, import: 'default' });
const PREFIX = './generated/solves/';

export function solvedPhotos(): string[] {
  return Object.keys(SOLVES)
    .map((k) => k.slice(PREFIX.length, -'.json'.length))
    .sort();
}

export function solveFor(photoId: string): SolveRecord | undefined {
  const data = SOLVES[`${PREFIX}${photoId}.json`];
  return data === undefined ? undefined : checkSolve(photoId, data);
}

export function skyFor(photo: SkyPhoto, mode?: 'frame' | 'dome'): SkyDecision {
  return decideSky(photo, solveFor(photo.id), mode);
}

export const skyAssets = {
  starsUrl,
  milkywayUrl: milkyway.src,
  milkyway: { width: mwMeta.width, height: mwMeta.height, stepDeg: mwMeta.grid.step_deg },
};

export const skyAttribution: string[] = sources.attribution;
