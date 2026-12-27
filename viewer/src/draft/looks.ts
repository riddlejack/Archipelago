// WHAT PASSERS-BY'S PHOTOS SHOW OF THE HOUSES HERE (photocopy/looks.py reads them, evidence.ts brings them): for each house that somebody's photo looks at, how well
// it suits each kind of wall, each color, a flat roof or a pitched one. A reader is never sure, and neither is a kit; so the two are weighed. A house that was seen
// leans to the kit's houses that look like it. And every one that nobody photographed leans to what the seen ones of its street have more of than the region.
import type { Kit, KitHouse } from './plot';

/** the order of the numbers of one house: photocopy/looks.py's WALLS, almanac/'s PAINTS, and flat or pitched */
const WALLS = 6, HUES = 13, SAYS = WALLS + HUES + 2;
/** What the kits' walls (photocopy/facades.py) are of those: 14 shingles, 15 boards, 16 brick, 17 clapboard, 18 render, 19 cut stone, 22 sheet iron, 23 concrete, 24 and 25 rough stone. */
const KIND: Record<number, number> = { 14: 2, 15: 2, 16: 1, 17: 2, 18: 0, 19: 3, 22: 4, 23: 0, 24: 3, 25: 3 };
const HOMELY = /^(house|flats|shop|office)$/, GLASSY = /glass|curtain|window wall/;
/** Linear light of a plain wall of each of those colors (almanac/ SWATCH). */
const SWATCH = ['#eceae4', '#e8dcc0', '#dcc27a', '#cf9468', '#d9b0a6', '#9c4637', '#7a5540', '#c4a47c', '#bdbbb5', '#85868a', '#35353a', '#8fa084', '#8aa3b5'];
const LINEAR = SWATCH.map((h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2));
/** How much each question counts. The reader takes a green shop for a green house, so a color hardly does. */
const COUNTS = [1, 0.35, 1];
/** As many houses' worth is what the region says of a street, against the seen ones. */
const REGION = 8;

const kindOf = (k: KitHouse): number[] => {
  const c = k.facts; let hue = 0, d = Infinity;
  LINEAR.forEach((s, i) => { const q = s.reduce((n, v, j) => n + (Math.cbrt(v) - Math.cbrt(Math.max(c[j], 0))) ** 2, 0); if (q < d) { d = q; hue = i; } });
  return [GLASSY.test(k.family) ? 5 : KIND[c[3]] ?? 0, WALLS + hue, WALLS + HUES + (k.roof === 'flat' ? 0 : 1)];
};
const suits = (says: readonly number[], kind: number[]): number => kind.reduce((n, q, j) => n + (COUNTS[j] * says[q]) / 100, 0);

export interface Looks {
  /** What to add to how badly the kit's house `i` suits a house: what was seen of that one, or nothing seen. */ against(says: readonly number[] | null, i: number): number;
  /** Whether a house that was seen has a flat roof: null where the photos leave it open. */ flat(says: readonly number[]): boolean | null;
  /** The color of a wall that was seen, where they are sure of it. */ hue(says: readonly number[]): string | null;
  /** For who asks how the draft came to it: of each kind of wall, then flat and pitched, the region's share and the street's. */ mix: [number, number][];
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
  const was = add(usual), is = add(mix), more = was.map((w, q) => Math.log((is[q] + 0.01) / (w + 0.01)));
  const enough = seen.length >= 4, lean = kinds.map((k) => (enough ? -k.reduce((n, q, j) => n + COUNTS[j] * Math.max(-2, Math.min(2, more[q])), 0) : 0));
  const odds = (says: readonly number[], from: number, to: number): number[] => { const v = is.slice(from, to).map((p, i) => Math.exp(says[from + i] / 100) * (p + 0.02)), sum = v.reduce((a, b) => a + b, 0); return v.map((q) => q / sum); };
  return {
    against: (says, i) => { if (!says) return homely[i] ? lean[i] : 0; let top = -Infinity; for (let q = 0; q < K.length; q++) if (homely[q]) top = Math.max(top, suits(says, kinds[q])); return homely[i] ? 1.2 * Math.min(6, top - suits(says, kinds[i])) : 0; },
    flat: (says) => { const [f, p] = odds(says, WALLS + HUES, SAYS); return f > 0.7 ? true : p > 0.7 ? false : null; },
    hue: (says) => { const v = odds(says, WALLS, WALLS + HUES), i = v.indexOf(Math.max(...v)); return v[i] > 0.7 ? SWATCH[i] : null; },
    mix: [...Array(WALLS).keys(), WALLS + HUES, WALLS + HUES + 1].map((q) => [was[q], is[q]]),
  };
}

/** How likely a street built from this kit is to look as the photos do: the mean over the seen houses, a natural logarithm. */
function likely(K: KitHouse[], seen: (readonly number[])[]): number {
  const H = K.filter((k) => HOMELY.test(k.use) && k.facts.length > 60), all = H.reduce((n, k) => n + k.share, 0) || 1, kinds = H.map(kindOf);
  return seen.reduce((n, s) => n + Math.log(kinds.reduce((v, k, i) => v + (H[i].share / all) * Math.exp(suits(s, k)), 0) + 0.02), 0) / Math.max(seen.length, 1);
}
/** A region ends somewhere, and the table of kits draws the line in a coarse grid: the photos may show a street of brick where the kit has nothing but render. Then the
 *  houses of whichever kit near by explains the photos best are lent to it, as a fifth of its own, and `resembling` settles how many are built. `rows`: the kits that
 *  lie nearest, `open`: how to fetch one. Gives the kit as it is where none does clearly better. */
export async function lent(kit: Kit, seen: (readonly number[])[], rows: { id: string }[], open: (row: { id: string }) => Promise<Kit>): Promise<{ kit: Kit; from: string | null }> {
  seen = seen.filter((s) => s.length === SAYS);
  if (seen.length < 4) return { kit, from: null };
  const own = likely(kit.houses, seen), others = await Promise.all(rows.map((r) => open(r).catch(() => null)));
  let best: Kit | null = null, most = own + 0.25;
  others.forEach((o, i) => { if (!o || o.id === kit.id) return; const v = likely(o.houses, seen) - 0.03 * i; if (v > most) { most = v; best = o; } });
  if (!best) return { kit, from: null };
  const donor = best as Kit, homes = donor.houses.filter((k) => HOMELY.test(k.use) && k.facts.length > 60), theirs = homes.reduce((n, k) => n + k.share, 0) || 1, ours = kit.houses.reduce((n, k) => n + (HOMELY.test(k.use) ? k.share : 0), 0);
  return { kit: { ...kit, houses: [...kit.houses, ...homes.map((k) => ({ ...k, share: (0.2 * ours * k.share) / theirs }))] }, from: donor.id };
}
