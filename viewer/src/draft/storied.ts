// THE GREAT TOWERS OF THE LOW COUNTRIES, storey by storey, as photocopy/storied.py has them for finished worlds: a square shaft of brown brick, storeys of eight sides in pale
// stone on it, and a slim spire of slate that stands in from the wall. The map gives the outlines and the heights, and seldom the stones: Delft's was one red brick up to its hat.
import type { House } from './houses-raise';

const BRICK = 16, STONE = 19, CLAY = [0.33, 0.232, 0.176], PALE = [0.56, 0.53, 0.44], SOOT = [0.075, 0.07, 0.06];
/** Latitude, longitude; the height each storey ends at, as shares of the whole; how wide, as shares of the shaft; which are black; how wide the spire's foot is; a collar of spikes. */
interface Known { at: number[]; wide: number[]; black: number; spire: number; collar: boolean }
const KNOWN: readonly (readonly [number, number, Known])[] = [[52.01217, 4.3602, { at: [0.45, 0.62, 0.752], wide: [1, 0.8, 0.64], black: 2, spire: 0.52, collar: true }]]; // Delft, Nieuwe Kerk

const wide = (h: House): number => { let r = 0; for (const e of h.edges) r = Math.max(r, Math.abs((e.x - h.x) * e.dz - (e.z - h.z) * e.dx)); return r * 2; };
function paint(h: House, c: readonly number[], skin: number): void {
  for (let i = 0; i < 3; i++) { h.facts[i] = c[i]; h.facts[8 + i] = skin === BRICK ? PALE[i] * 0.8 : Math.min(0.7, c[i] * 1.08); }
  h.facts[3] = skin;
}
/** Makes a stage as wide as `w`, round its middle. */
function widen(h: House, w: number): void {
  const k = w / Math.max(1, wide(h));
  for (const r of h.rings) for (let i = 0; i < r.length; i += 2) { r[i] = h.x + (r[i] - h.x) * k; r[i + 1] = h.z + (r[i + 1] - h.z) * k; }
  for (const e of h.edges) { e.x = h.x + (e.x - h.x) * k; e.z = h.z + (e.z - h.z) * k; e.L *= k; }
  h.area *= k * k;
}

/** Finds such towers among the stages of all of them, and tells each stage what it is of. */
export function storied(towers: House[], all: House[], cc: string, lat: number, lon: number): void {
  if (cc !== 'NL') return;
  const k = 111195 * Math.cos((lat * Math.PI) / 180), red = (h: House): boolean => h.facts[3] === BRICK && h.facts[0] > 1.7 * h.facts[1];
  const gone = new Set<House>();
  for (const foot of towers) {
    if (foot.hung || foot.area < 60) continue;
    const pile = [foot, ...towers.filter((h) => h.hung && Math.hypot(h.x - foot.x, h.z - foot.z) < 2.5 && h.area > 25).sort((a, b) => a.foot - b.foot)], last = pile[pile.length - 1], top = last.ground + last.eave + last.rise;
    if (pile.length < 2 || top - foot.base < 44) continue;
    const known = KNOWN.find(([a, b]) => Math.abs(a - (lat - foot.z / 111195)) < 0.0006 && Math.abs(b - (lon + foot.x / k)) < 0.0009)?.[2], across = Math.sqrt(foot.area);
    for (const h of all) if (h.use === 'church' && red(h) && !(h.hung && h.belfry) && Math.hypot(h.x - foot.x, h.z - foot.z) < 75) paint(h, CLAY, BRICK);
    pile.forEach((h, i) => {
      if (i && h.edges.length > 6 && red(h)) paint(h, known && i >= known.black ? SOOT : PALE, STONE);
      if (!known || i >= known.at.length) return;
      if (i) { widen(h, across * known.wide[i]); h.foot = pile[i - 1].ground + pile[i - 1].eave; }
      h.eave = foot.base + (top - foot.base) * known.at[i] - h.ground;
      if (i === pile.length - 1) h.rise = top - h.ground - h.eave;
      else h.rise = 0;
    });
    for (const h of all) if (known && h.hung && !pile.includes(h) && h.area < 8 && Math.hypot(h.x - foot.x, h.z - foot.z) < across) gone.add(h); // (the pinnacles the map draws: every stage gets its own)
    // the dial hangs on the highest storey that has room for it
    const tells = [...pile].reverse().find((h) => h.edges.length > 3 && wide(h) * (h.edges.length > 6 ? 0.41 : 1) > 2.6 && h.ground + h.eave - h.foot > 7);
    if (tells?.belfry) { tells.belfry.dial = true; tells.belfry.airy = !!known; }
    if (last.belfry && last.roof === 'pyramidal' && last.edges.length > 6 && last.rise > 1.6 * Math.sqrt(last.area)) last.belfry.inset = [known?.spire ?? 0.72, known?.collar ? 1 : 0];
  }
  if (gone.size) all.splice(0, all.length, ...all.filter((h) => !gone.has(h)));
}
