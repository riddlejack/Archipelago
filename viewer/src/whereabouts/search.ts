// FROM A FEW WIDE PLACES TO ONE SPOT. First every spot of a coarse grid in all the places, then only around what fitted best, the grid half as wide each time;
// then each of the best is walked to where it fits closest, the last few on the finest heights there are. All places are held against each other to the end:
// an outline fits somewhere in the wrong country too, so what counts is how far the best spot is ahead of the next, and whether it fits well at all.
//
// What does the sums (a graphics card, workers, a test in Node) is handed in as `Hands`.
import { latOf, lonOf, mercX, mercY, type Fit, type Outline, type Rough } from './fit';
import type { Settled } from './sums';

export interface Place { lat: number; lon: number; /** kilometres */ radius: number; /** 0 to 1, or any measure of it */ chance?: number;
  /** kilometres from the middle within which it most likely is (four times in five), where whoever named the place said so; it is looked for as far as `radius` all the same */ near?: number }
export interface Hands {
  /** metres between the spots of the first grid: 500, or half of it where sums cost little */
  first: number;
  sweep(place: number, spots: Float64Array, focals: number[], keep: number, grid: number): Promise<Rough[]>;
  /** `fine`: on the closest heights, else on the place's own */
  settle(list: Rough[], spacing: number, how: 'quick' | 'whole' | 'fine', lens?: number): Promise<Settled[]>;
}
export interface Spot { lat: number; lon: number; /** metres it may be off, four times in five */ error: number; /** degrees clockwise from north */ bearing: number; /** degrees across the photo's long side */ across: number;
  /** what is left between photo and land, pixels */ miss: number; score: number; place: number; fit: Fit }
export interface Found { spots: Spot[]; sure: 'yes' | 'maybe' | 'no'; /** how far the first is ahead of the next, in the score's own measure */ ahead: number }

const ROUND = 40075016.686;
const apart = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => { const p = Math.PI / 180; return Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * p)) * 111195; };
/** Lenses to try when nothing is known: from the widest of a phone to a long one, as focal lengths in halves of the long side. */
export const LENSES = Array.from({ length: 13 }, (_, k) => 1.16 ** k);

/** The lenses worth trying for a photo: all, or those round the one somebody guessed. */
export const lenses = (o: Outline): number[] => (o.guess ? Array.from({ length: 9 }, (_, k) => o.guess! * 1.16 ** (k - 4)).filter((f) => f >= 0.9) : LENSES);

/** What speaks against a spot before anybody looks at the hills: how unlikely its place is beside the likeliest, and how far it lies from that place's middle. Never
 *  enough to rule it out. (By chances alone it would be a third to a half of this, but the scores speak that much louder than they should: see `judge`.) */
export function against(places: Place[]): (g: number, at: { lat: number; lon: number }) => number {
  const most = Math.max(...places.map((p) => p.chance ?? 1)), rare = places.map((p) => Math.max(-8, 2 * Math.log(Math.max(1e-9, p.chance ?? 1) / most)));
  return (g, at) => { const p = places[g]; return rare[g] - (p.near ? 3 * Math.log(1 + (apart(at, p) / 1000 / Math.max(0.3, p.near)) ** 2) : 0); };
}

/** How wide the first grid may be where the places are small, metres: 125 or 250 if that costs no more than the usual one does. */
export const firstOf = (places: Place[], usual: number): number => [125, 250].find((d) => d < usual && places.reduce((n, p) => n + Math.PI * ((p.radius * 1000) / d) ** 2, 0) < 8000) ?? usual;

/** The best of each neighbourhood, best first. */
function nests<T extends { lat: number; lon: number; score: number }>(l: T[], room: number): T[] {
  const out: T[] = [];
  for (const f of [...l].sort((a, b) => b.score - a.score)) if (!out.some((q) => apart(q, f) < room)) out.push(f);
  return out;
}

/** The best `most`, but no more than `each` out of one square of `room` metres: one hillside must not crowd out all the rest. */
function few(l: Rough[], room: number, each: number, most: number): Rough[] {
  const seen = new Map<string, number>(), out: Rough[] = [];
  for (const r of l) {
    const k = room / (ROUND / Math.cosh(Math.PI * (1 - 2 * r.y))), at = `${r.g},${Math.floor(r.x / k)},${Math.floor(r.y / k)}`, n = seen.get(at) ?? 0;
    if (n < each) { seen.set(at, n + 1); out.push(r); if (out.length >= most) break; }
  }
  return out;
}

export async function search(places: Place[], o: Outline, hands: Hands, lens?: number, step: (part: number) => void = () => {}): Promise<Found> {
  const focals = lens ? [lens * 0.97, lens * 1.03] : lenses(o);
  const prior = against(places), per = places.map((p) => ROUND * Math.cos((p.lat * Math.PI) / 180));
  const all = async (lists: number[][], grid: number, keep: number): Promise<Rough[]> => (await Promise.all(lists.map((s, g) => (s.length ? hands.sweep(g, Float64Array.from(s), focals, keep, grid) : [])))).flat().map((r) => ({ ...r, score: r.score + prior(r.g, { lat: latOf(r.y), lon: lonOf(r.x) }) })).sort((a, b) => b.score - a.score);
  const wide = 1 + 0.35 * (places.length - 1);
  const start = places.map((p, g) => {
    const s: number[] = [], k = hands.first / per[g], n = Math.ceil((p.radius * 1000) / hands.first), x = mercX(p.lon), y = mercY(p.lat);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (Math.hypot(a, b) * hands.first <= p.radius * 1000 + 1) s.push(x + a * k, y + b * k);
    return s;
  });
  let rough = await all(start, hands.first, Math.round(2000 * wide)), part = 0.5;
  step(part);
  for (let grid = hands.first / 2, from = grid > 200 ? 1200 : 600; grid > 100; grid /= 2, from = 500) {
    const lists = places.map((): number[] => []);
    for (const r of few(rough, grid * 4, 6, from * wide)) for (const a of [-1, 1]) for (const b of [-1, 1]) lists[r.g].push(r.x + (a * grid) / 2 / per[r.g], r.y + (b * grid) / 2 / per[r.g]);
    rough = await all(lists, grid, Math.round(2000 * wide));
    step((part += 0.1));
  }
  const again = (l: Settled[]): Rough[] => l.map((f) => ({ g: f.g, x: mercX(f.lon), y: mercY(f.lat), bearing: f.bearing, focal: f.focal, score: f.score }));
  // (and some from afar: how good a fit is tells only beside others elsewhere)
  const best = few(rough, 500, 2, 50 + 12 * places.length), at = (r: Rough): { lat: number; lon: number } => ({ lat: latOf(r.y), lon: lonOf(r.x) }), top = rough.length ? at(rough[0]) : { lat: 0, lon: 0 };
  for (const r of few(rough.filter((r) => apart(at(r), top) > 3000), 1000, 1, 16)) if (!best.includes(r)) best.push(r);
  const quick = nests((await hands.settle(best, 160, 'quick', lens)).map((f) => ({ ...f, score: f.score + prior(f.g, f) })), 600);
  step(0.85);
  // the finest look costs most: at the first three and three from afar (there must be somebody to be ahead of), and at others only while they are not far behind
  const near = (f: Settled): boolean => f.score > quick[0].score - 12, away = quick.filter((f) => apart(f, quick[0]) > 2500);
  const last = [...new Set([...quick.slice(0, 3), ...away.slice(0, 3), ...quick.slice(3, 10).filter(near), ...away.slice(3, 5).filter(near)])];
  const fine = nests(await hands.settle(again(last), 160, 'fine', lens), 600);
  step(1);
  return judge(fine, o, places);
}

/** What may be said of it. How far the first is ahead counts beside how well it fits: where even the best leaves much over, the next one falls behind by more without
 *  meaning it. In the tries (48 mountain photos of known spots with the lens unknown, half of them again in wrong
 *  valleys only) no wrong spot was ahead by more than 8, or by more than 0.15 of its own misfit, except where the fit was poor; with the lens given one of thirty was. */
export function judge(fits: Settled[], o: Outline, places: Place[]): Found {
  const prior = against(places);
  const spots = fits.map((f): Spot => ({ lat: f.lat, lon: f.lon, error: Math.round(Math.max(120, Math.min(8000, 0.1 * f.far))), bearing: (f.bearing * 180) / Math.PI, across: (2 * Math.atan(1 / f.focal) * 180) / Math.PI, miss: f.miss / o.px, score: f.score + prior(f.g, f), place: f.g, fit: f })).sort((a, b) => b.score - a.score);
  if (!spots.length) return { spots, sure: 'no', ahead: 0 };
  const rival = spots.find((s) => apart(s, spots[0]) > Math.min(2500, Math.max(1500, 2.5 * spots[0].error))), all = o.w.reduce((n, w) => n + (w > 0 ? 1 : 0), 0) / o.w.length,
    // (a line across half the photo says half as much; and where nothing else far off was left to be ahead of, hills that fit say no more than "maybe")
    ahead = (rival ? spots[0].score - rival.score : Math.max(...places.map((p) => p.radius)) > 5 || places.some((p) => p.near) ? -0.06 * spots[0].fit.score : 0) * Math.min(1, 1.3 * all), { score } = spots[0].fit;
  // Whoever named the places and said how near the photo is to them is right more often than hills that nearly fit: a "maybe" only makes their first place more
  // exact, and far from all of them a "yes" has to be twice as clear. (Of 52 photos, seven were moved by the hills before this rule, five of them away from the truth.)
  const off = (p: Place): number => (p.near ? apart(spots[0], p) / 1000 / Math.max(1, p.near) : 0), first = places.reduce((a, p) => ((p.chance ?? 1) > (a.chance ?? 1) ? p : a)), far = Math.min(...places.map(off)) > 1.5 ? 2 : 1;
  return { spots: spots.slice(0, 6), sure: ahead > far * Math.max(8, -0.16 * score) && score > -56 ? 'yes' : ahead > -0.05 * score && score > -75 && off(first) <= 1 ? 'maybe' : 'no', ahead };
}
/** Of several readings of the same photo, the one that stands out most. Where two are sure of different spots, neither is. */
export function weigh(all: Found[]): Found {
  const clear = (f: Found): number => (f.spots.length ? f.ahead / -f.spots[0].fit.score : -1), [first, ...rest] = [...all].sort((a, b) => clear(b) - clear(a));
  const other = rest.find((f) => f.sure === 'yes' && apart(f.spots[0], first.spots[0]) > 1500);
  return other && first.sure === 'yes' ? { spots: [first.spots[0], other.spots[0], ...first.spots.slice(1)].slice(0, 6), sure: 'maybe', ahead: 0 } : first;
}
