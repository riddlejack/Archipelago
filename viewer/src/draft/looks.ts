// WHAT PASSERS-BY'S PHOTOS SHOW OF THE HOUSES HERE (photocopy/looks.py reads them, evidence.ts brings them): for each house that somebody's photo looks at, how well
// it suits each kind of wall, each color, a flat roof or a pitched one, and an old house, a block of our time or a house of it. A reader is never sure, and neither is a kit; so the two are weighed. A house that was seen
// leans to the kit's houses that look like it. And of those that nobody photographed as many give way to what the seen ones have more of as the street differs from its region by.
import type { Kit, KitHouse } from './plot';
import { roll } from './houses-raise';
import { HIGH, SORTS, STUFFS, SUPPOSED } from './guess';
import { LEAVES, sortOf, type Stuff } from './registers';

/** the order of the numbers of one house: photocopy/looks.py's WALLS, almanac/'s PAINTS, flat or pitched, and its SORTS */
const WALLS = 6, HUES = 13, ROOF = WALLS + HUES, SORT = ROOF + 2, SAYS = SORT + 3;
/** What the kits' walls (photocopy/facades.py) are of those: 14 shingles, 15 boards, 16 brick, 17 clapboard, 18 render, 19 cut stone, 22 sheet iron, 23 concrete, 24 and 25 rough stone. */
const KIND: Record<number, number> = { 14: 2, 15: 2, 16: 1, 17: 2, 18: 0, 19: 3, 22: 4, 23: 0, 24: 3, 25: 3 };
const RENDER = 18, HOMELY = /^(house|flats|shop|office)$/, GLASSY = /glass|curtain|window wall/;
/** Linear light of a plain wall of each of those colors (almanac/ SWATCH). */
const SWATCH = ['#eceae4', '#e8dcc0', '#dcc27a', '#cf9468', '#d9b0a6', '#9c4637', '#7a5540', '#c4a47c', '#bdbbb5', '#85868a', '#35353a', '#8fa084', '#8aa3b5'];
const LINEAR = SWATCH.map((h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2));
/** How much each question counts. The reader takes a green shop for a green house, so a color hardly does. */
const COUNTS = [1, 0.35, 1, 1];
/** As many houses' worth is what the region says of a street, against the seen ones. */
const REGION = 8;

const kindOf = (k: KitHouse): number[] => {
  const c = k.facts; let hue = 0, d = Infinity;
  LINEAR.forEach((s, i) => { const q = s.reduce((n, v, j) => n + (Math.cbrt(v) - Math.cbrt(Math.max(c[j], 0))) ** 2, 0); if (q < d) { d = q; hue = i; } });
  return [GLASSY.test(k.family) ? 5 : KIND[c[3]] ?? 0, WALLS + hue, ROOF + (k.roof === 'flat' ? 0 : 1), SORT + sortOf(k.family)];
};
const suits = (says: readonly number[], kind: number[]): number => kind.reduce((n, q, j) => n + (COUNTS[j] * says[q]) / 100, 0);

export interface Looks {
  /** What to add to how badly the kit's house `i` suits a house that was seen. */ against(says: readonly number[], i: number): number;
  /** The same for one that nobody photographed, which would be the kit's house `i` as the region goes: null where that will do, else what to add for each. `area`: the ground it covers. `dice`: five throws, 0 to 1. */ instead(i: number, area: number, dice: readonly number[]): ((i: number) => number) | null;
  /** Whether a house that was seen has a flat roof: null where the photos leave it open. */ flat(says: readonly number[]): boolean | null;
  /** The color of a wall that was seen, where they are sure of it and it is not what most houses there have anyway: a kit's own whites differ, one swatch's do not. */ hue(says: readonly number[]): string | null;
  /** For who asks how the draft came to it: of each kind of wall, then flat and pitched, then of each sort, the region's share and the street's. */ mix: [number, number][];
}

/** `seen`: what the photos say of each house near by that one of them shows. Null where too few do for a street to have a look. */
export function resembling(K: KitHouse[], seen: (readonly number[])[]): Looks | null {
  seen = seen.filter((s) => s.length === SAYS);
  if (!seen.length) return null;
  const kinds = K.map(kindOf), homely = K.map((k) => HOMELY.test(k.use)), all = K.reduce((n, k, i) => n + (homely[i] ? k.share : 0), 0) || 1;
  const usual = K.map((k, i) => (homely[i] ? k.share / all : 0));
  // the kit's houses as a street of them would be mixed for the photos to look as they do: each seen house is shared out among those it may be, and those are counted again
  const fits = seen.map((s) => { const v = kinds.map((k) => suits(s, k)), top = Math.max(...v); return v.map((q) => Math.exp(q - top)); });
  let mix = usual;
  for (let turn = 0; turn < 20; turn++) {
    const n = usual.map((u) => u * REGION);
    for (const f of fits) { let sum = 0; for (let i = 0; i < K.length; i++) sum += f[i] * mix[i]; if (sum > 0) for (let i = 0; i < K.length; i++) n[i] += (f[i] * mix[i]) / sum; }
    mix = n.map((v) => v / (REGION + seen.length));
  }
  const add = (p: number[]): number[] => { const o = new Array<number>(SAYS).fill(0); kinds.forEach((k, i) => { for (const q of k) o[q] += p[i]; }); return o; };
  const was = add(usual), is = add(mix), enough = seen.length >= 4;
  // (only as many are changed as the street differs by: of what it has less of than the region some give way, to what it has more of. To lean them all a little made
  // every house of Cambrai a brick one, where half are)
  const turned = (from: number, to: number, now: number, a: number, b: number, fits: (q: number) => number = () => 1): number => {
    if (a >= 1 - is[now] / was[now]) return now;
    const more = was.slice(from, to).map((w, q) => Math.max(0, is[from + q] - w) * fits(q)); let left = b * more.reduce((n, v) => n + v, 0);
    for (let q = 0; q < more.length; q++) if ((left -= more[q]) < 0) return from + q;
    return now;
  };
  const odds = (says: readonly number[], from: number, to: number): number[] => { const v = is.slice(from, to).map((p, i) => Math.exp(says[from + i] / 100) * (p + 0.02)), sum = v.reduce((a, b) => a + b, 0); return v.map((q) => q / sum); };
  return {
    against: (says, i) => { let top = -Infinity; for (let q = 0; q < K.length; q++) if (homely[q]) top = Math.max(top, suits(says, kinds[q])); return homely[i] ? 1.2 * Math.min(6, top - suits(says, kinds[i])) : 0; },
    instead: (i, area, [a, b, c, d, e]) => {
      if (!enough || !homely[i]) return null;
      // (of 130 buildings that were looked at nothing over 600 m² was a mere house, and what covers little ground is seldom a block)
      const [wall, , roof, sort] = kinds[i], w = turned(0, WALLS, wall, a, b), r = turned(ROOF, SORT, roof, c, 0), t = turned(SORT, SAYS, sort, d, e, (q) => (q === 1 ? Math.min(2, Math.max(0.4, (area / 250) ** 0.35)) : q === 2 && area > 600 ? 0 : 1));
      return w === wall && r === roof && t === sort ? null : (j) => (homely[j] ? (kinds[j][3] === t ? 0 : 8) + (kinds[j][0] === w ? 0 : 6) + (kinds[j][2] === r ? 0 : 4) : 0);
    },
    flat: (says) => { const [f, p] = odds(says, ROOF, SORT); return f > 0.7 ? true : p > 0.7 ? false : null; },
    hue: (says) => { const v = odds(says, WALLS, WALLS + HUES), i = v.indexOf(Math.max(...v)); return v[i] > 0.7 && was[WALLS + i] < 0.4 ? SWATCH[i] : null; },
    mix: [...Array(WALLS).keys(), ...[0, 1, 2, 3, 4].map((q) => ROOF + q)].map((q) => [was[q], is[q]]),
  };
}

/** What guess.ts supposes of a house, as three answers: its wall, 0 plaster to 4 metal, flat or pitched, and its sort. */
export type Supposed = [wall: number, roof: number, sort: number];
interface House { x: number; z: number; area: number; seed: number; /** the year a register has of it, or 0, and what it says it is built of */ year: number; stuff?: Stuff | ''; looks?: readonly number[]; odds?: readonly number[] }
/** As many houses' worth is what the map says of a street, against what the photos show of it. */
const MAP = 6;
/** Two houses side by side are more often of one builder than two that were drawn by lot: half of the throws are one throw for all that stand within so many metres. */
const TOGETHER = 60;
/** The odds are drawn from as if they were surer than they are. In 126 towns that were left out, squared odds gave streets whose mix was nearest to the real one, and three houses in five of the right kind instead of one in two. */
const SURER = 2;
const pickOf = (p: number[], u: number): number => { let left = u * p.reduce((a, b) => a + b, 0); for (let q = 0; q < p.length; q++) if ((left -= p[q]) < 0) return q; return p.indexOf(Math.max(...p)); };

/** What each house is to be that nobody photographed: drawn by lot from what the map leads one to suppose of it, and where photos show that this street has more of something than the map would say, more of that.
 *  A house the map says nothing of (it stands too far off, or somebody put it up where the map has none) has the odds of those of its size. */
export function supposing(all: readonly House[]): (Supposed | null)[] {
  const known = all.filter((l) => l.odds?.length === SUPPOSED);
  if (known.length < 3) return all.map(() => null);
  const size = (a: number): number => Math.max(0, Math.min(5, Math.round(Math.log2(a / 60)))), sum = Array.from({ length: 6 }, () => new Array<number>(SUPPOSED).fill(0)), every = new Array<number>(SUPPOSED).fill(0);
  for (const l of known) l.odds!.forEach((v, q) => { sum[size(l.area)][q] += v; every[q] += v; });
  const usual = sum.map((v) => v.map((n, q) => (n + (3 * every[q]) / known.length) || 1));
  // what the photos show, against what the map would have said of the same houses
  const more: number[][] = [new Array<number>(STUFFS).fill(1), [1, 1], new Array<number>(SORTS).fill(1)], seen = known.filter((l) => l.looks?.length === SAYS);
  const whole = (o: readonly number[]): number[][] => {
    const s = o.slice(0, SORTS), n = s.reduce((a, b) => a + b, 0) || 1, over = (from: number, w: number): number[] => Array.from({ length: w }, (_, q) => s.reduce((v, p, t) => v + (p / n) * (o[from + t * w + q] / 100), 0));
    return [over(SORTS, STUFFS), over(SORTS + SORTS * STUFFS, 2), s.map((v) => v / n)];
  };
  if (seen.length) {
    const was = more.map((m) => m.map(() => 0)), is = more.map((m) => m.map(() => 0));
    for (const l of seen) whole(l.odds!).forEach((p, j) => {
      const at = [0, ROOF, SORT][j], v = p.map((q, i) => (q + 0.02) * Math.exp(l.looks![at + i] / 100)), n = v.reduce((a, b) => a + b, 0);
      p.forEach((q, i) => { was[j][i] += q; is[j][i] += v[i] / n; });
    });
    more.forEach((m, j) => m.forEach((_, i) => { const share = was[j][i] / seen.length; m[i] = (is[j][i] + MAP * share + 0.1) / (was[j][i] + MAP * share + 0.1); }));
  }
  return all.map((l) => {
    if (l.looks) return null;
    const o = l.odds?.length === SUPPOSED ? l.odds : usual[size(l.area)], here = (Math.floor(l.x / TOGETHER) * 7919 + Math.floor(l.z / TOGETHER)) | 0;
    const draw = (p: readonly number[], j: number, n: number): number => pickOf(p.map((v, i) => (Math.max(v, 0) * more[j][i]) ** SURER), roll(l.seed, n) < 0.5 ? roll(here, n) : roll(l.seed, n + 1));
    // (what covers over 600 m² was never a mere house, and a register knows the year)
    const sorts = o.slice(0, SORTS).map((v, t) => ((t === 2 && l.area > 600) || (l.year > 0 && (t === 0) !== l.year < 1945) ? 0 : v)), t = sorts.some((v) => v > 0) ? draw(sorts, 2, 221) : l.year < 1945 ? 0 : 1;
    const walls = o.slice(SORTS + t * STUFFS, SORTS + (t + 1) * STUFFS), may = l.stuff ? walls.map((v, q) => (v + 1) * LEAVES[l.stuff as Stuff][q]) : walls;
    return [draw(may, 0, 223), draw(o.slice(SORTS + SORTS * STUFFS + 2 * t, SORTS + SORTS * STUFFS + 2 * t + 2), 1, 225), t];
  });
}
/** How many houses of a known height near by weigh as much as what the map says of all such houses anywhere, and over how many metres one of them counts for half. */
const HEARSAY = 3, BESIDE = 35, NEARBY = 120;
/** How far, in logarithms, a house's height strays at the most from what is said of it. */
const SPREAD = 0.45;
/** How high each house stands to the top of its roof that nobody measured or counted: as high as such houses do, and higher or lower by as much as those are here whose height is known. 0 where it is known, or nothing is to be said. */
export function standing(all: readonly (House & { told: number; floors: number })[]): number[] {
  const known = (l: { told: number; floors: number }): number => l.told || (l.floors ? 3.1 * l.floors + 1.2 : 0), said = (l: House): number => (l.odds?.length === SUPPOSED ? l.odds[HIGH] / 10 : 0);
  const off = all.filter((l) => said(l) && known(l) > 2 && known(l) < 60).map((l) => ({ x: l.x, z: l.z, by: Math.log(known(l) / said(l)) })), here = off.reduce((n, q) => n + q.by, 0) / (off.length + 2 * HEARSAY);
  const at = new Map<string, typeof off>(), key = (x: number, z: number): string => `${Math.floor(x / NEARBY)},${Math.floor(z / NEARBY)}`;
  for (const q of off) { const k = key(q.x, q.z), l = at.get(k); if (l) l.push(q); else at.set(k, [q]); }
  return all.map((l) => {
    if (known(l) || !said(l)) return 0;
    let n = HEARSAY, by = HEARSAY * here;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of at.get(key(l.x + i * NEARBY, l.z + j * NEARBY)) ?? []) { const w = 1 / (1 + ((q.x - l.x) ** 2 + (q.z - l.z) ** 2) / BESIDE ** 2); n += w; by += w * q.by; }
    // (what is said is the middle one of such houses, and no street is all of middling ones: in towns that were left out heights spread half as wide again as what was said of them)
    return said(l) * Math.exp(by / n + SPREAD * (roll(l.seed, 227) + roll(l.seed, 228) - 1));
  });
}
/** How badly each of the kit's houses suits what a house is supposed to be: nothing where it is just that, and a church, a tower or a shed not at all. */
export function suiting(K: readonly KitHouse[]): (s: Supposed, i: number) => number {
  const kinds = K.map(kindOf), homely = K.map((k) => HOMELY.test(k.use));
  return ([wall, roof, sort], i) => (homely[i] ? (kinds[i][3] - SORT === sort ? 0 : 8) + (kinds[i][0] === wall || (kinds[i][0] === 5 && sort === 1) ? 0 : 6) + (kinds[i][2] - ROOF === roof ? 0 : 4) : 20);
}
/** What was drawn for some houses, told as a photo of each would tell it: for `clad`, which asks what a street needs that its kit has none of. */
export const asSeen = (s: Supposed): number[] => { const v = new Array<number>(SAYS).fill(0), only = (from: number, to: number, is: number): void => { for (let q = from; q < to; q++) v[q] = q === from + is ? 0 : -300; }; only(0, WALLS, s[0]); only(ROOF, SORT, s[1]); only(SORT, SAYS, s[2]); return v; };

/** How likely a street built from this kit is to look as the photos do: the mean over the seen houses, a natural logarithm. */
function likely(K: KitHouse[], seen: (readonly number[])[]): number {
  const H = K.filter((k) => HOMELY.test(k.use) && k.facts.length > 60), all = H.reduce((n, k) => n + k.share, 0) || 1, kinds = H.map(kindOf);
  return seen.reduce((n, s) => n + Math.log(kinds.reduce((v, k, i) => v + (H[i].share / all) * Math.exp(suits(s, k)), 0) + 0.02), 0) / Math.max(seen.length, 1);
}
/** Families that are what they are for what they are built of: nobody puts them up in something else. */
const OF_IT = /stone|brick|timber|half-|adobe|mud|log|stilt|hut|board|shingle|concrete|iron|glass/;
/** How many of `seen` suit each answer of a question best. */
const told = (seen: (readonly number[])[], from: number, to: number): number[] => { const n = new Array<number>(to - from).fill(0); for (const s of seen) { const v = s.slice(from, to); n[v.indexOf(Math.max(...v))]++; } return n; };
type Facing = Kit['doc']['facing'];
/** Where a house's facts name a picture of the library: its wall, the grit of that, its roof, the grit of that, its trim (`dress` in photocopy/facing.py). */
const LAID = [56, 60, 62, 66, 68];
/** The facts of houses out of another kit, for this one. A picture goes by its number in its own kit's list, and the third is a brick in Chicago and a roof's shingles in Boston: those that are
 *  not here are put at the end of the list, so that no number of this kit's own changes. `at`: which of the numbers are asked for, all others being left as they are. */
function relaid(ours: Facing, theirs: Facing, facts: readonly (readonly number[])[], at: readonly number[] = LAID): { facing: Facing; facts: number[][] } {
  if (!theirs) return { facing: ours, facts: facts.map((f) => f.map((v, i) => (at.includes(i) ? 0 : v))) };
  const list = [...(ours?.list ?? [])], first = (l: typeof list, id: string): number => { let n = 1; for (const s of l) { if (s.id === id) return n; n += s.sizes.length; } return 0; };
  const here = (v: number): number => {
    let n = 1; const s = theirs.list.find((q) => { n += q.sizes.length; return v < n; });
    if (v < 1 || !s) return 0;
    if (!first(list, s.id)) list.push(s);
    return first(list, s.id) + v - (n - s.sizes.length);
  };
  const out = facts.map((f) => f.map((v, i) => (at.includes(i) ? here(v) : v)));
  return { facing: { ...theirs, ...ours, list }, facts: out };
}
/** A house's facts in another's wall: its color, what it is laid in and how, and on the sides as well where those were like the front. */
function dressed(own: readonly number[], wall: readonly number[]): number[] {
  const f = [...own], round = [0, 1, 2].every((q) => Math.abs(own[44 + q] - own[q]) < 1e-4);
  for (const q of [0, 1, 2, 3, 56, 57, 58, 59, 60, 61]) f[q] = wall[q];
  if (round) for (const q of [0, 1, 2]) f[44 + q] = wall[q];
  return f;
}
/** A region ends somewhere, and the table of kits draws the line in a coarse grid: the photos may show a street of brick where the kit has nothing but render. Then its
 *  own plastered houses are to be had in that too, as a fifth of what it builds, in the colors which the nearest kit that knows the material has for it; `resembling`
 *  settles how many are built. And the kits were drawn from what is particular to a place: of blocks and houses of the last seventy years, which stand everywhere,
 *  many have none (a third of what passers-by photographed were blocks, against one in eleven of what the kits build). Those are lent whole. (Whole houses lent by Ghent gave Cambrai its brick, and stepped gables on every corner with it.) `rows`: the kits that lie nearest,
 *  those of the same country first, `open`: how to fetch one. Gives the kit as it is where that explains the photos no better. */
export async function clad(kit: Kit, seen: (readonly number[])[], rows: { id: string }[], open: (row: { id: string }) => Promise<Kit>): Promise<{ kit: Kit; from: string[] }> {
  seen = seen.filter((s) => s.length === SAYS);
  const from: string[] = [], homely = (K: KitHouse[]): KitHouse[] => K.filter((k) => HOMELY.test(k.use) && k.facts.length > 60), sum = (K: KitHouse[]): number => K.reduce((n, k) => n + k.share, 0);
  const near = (r: { id: string }): Promise<Kit | null> => open(r).catch(() => null), homes = homely(kit.houses), ours = sum(homes);
  if (seen.length < 4 || !homes.length) return { kit, from };
  const often = Math.max(2, 0.15 * seen.length), sorts = told(seen, SORT, SAYS), walls = told(seen, 0, WALLS);
  let houses = kit.houses, facing = kit.doc.facing, best = likely(houses, seen);
  for (let t = 0; t < 3; t++) {
    if (sorts[t] < often || sum(homes.filter((k) => sortOf(k.family) === t)) > 0.1 * ours) continue;
    for (const r of rows) {
      const by = await near(r), all = homely(by?.houses ?? []), some = all.filter((k) => sortOf(k.family) === t).sort((a, b) => b.share - a.share).slice(0, 16), theirs = sum(some);
      if (some.length < 3 || theirs < 0.02 * sum(all)) continue;
      const own = relaid(facing, by!.doc.facing, some.map((k) => k.facts)), more = [...houses, ...some.map((k, i) => ({ ...k, facts: own.facts[i], share: (0.2 * ours * k.share) / theirs }))], fit = likely(more, seen);
      if (fit > best + 0.05) { houses = more; facing = own.facing; best = fit; from.push(r.id); }
      break;
    }
  }
  const has = (w: number): number => sum(homely(houses).filter((k) => kindOf(k)[0] === w)) / sum(homely(houses));
  const bare = homes.filter((k) => k.facts[3] === RENDER && !OF_IT.test(k.family)), theirs = sum(bare);
  for (let w = 1; w < 5; w++) {
    if (!bare.length || has(w) > 0.03 || walls[w] < often) continue;
    for (const r of rows) {
      const by = await near(r), wears = homely(by?.houses ?? []).filter((k) => kindOf(k)[0] === w).sort((a, b) => b.share - a.share).slice(0, 12);
      if (wears.length < 2) continue;
      const own = relaid(facing, by!.doc.facing, bare.map((_, i) => wears[i % wears.length].facts), [56, 60]);
      const more = [...houses, ...bare.map((k, i) => ({ ...k, share: (0.2 * ours * k.share) / theirs, facts: dressed(k.facts, own.facts[i]) }))], fit = likely(more, seen);
      if (fit > best + 0.1) { houses = more; facing = own.facing; best = fit; from.push(r.id); }
      break;
    }
  }
  return { kit: from.length ? { ...kit, houses, doc: { ...kit.doc, facing } } : kit, from };
}
