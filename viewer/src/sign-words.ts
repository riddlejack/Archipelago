// What a shop has painted beside its name: what it sells, since when, and in an old American street its telephone. The map knows none of
// it, so it says nothing that could be wrong of a real shop: no prices, no hours, and only telephone numbers kept for fiction.

const ENGLISH = new Set(['US', 'CA', 'GB', 'IE', 'AU', 'NZ']);
/** by kind of shop, as facades.py counts them: food, bakery, bar, grocer, clothes, chemist, barber, everything else, bank */
const LINES: string[][] = [
  ['Take Out', 'Eat In or Take Out', 'Breakfast & Lunch', 'Hot Food'], ['Fresh Daily', 'Bread & Cakes', 'Coffee & Tea'], ['Draft Beer', 'Wines & Spirits', 'Cocktails'],
  ['Cold Drinks', 'Fresh Produce', 'Sandwiches', 'Fruit & Vegetables'], ['Alterations', 'Ladies & Gents', 'New Arrivals'], ['Prescriptions', 'Vitamins', 'Cosmetics'], ['Walk-ins Welcome'],
  ['Wholesale & Retail', 'Repairs', 'Gifts'], [],
];
const SINCE: Record<string, string> = { FR: 'Depuis', BE: 'Depuis', IT: 'dal', ES: 'Desde', PT: 'Desde', MX: 'Desde', AR: 'Desde', DE: 'Seit', AT: 'Seit', CH: 'Seit', NL: 'Sinds', DK: 'Siden', NO: 'Siden', SE: 'Sedan' };

/** What was painted on the bare brick at the side of a house a hundred years ago and never painted out: trades, not firms. The second line of each goes over or
 *  under the first, smaller. */
export const GHOSTS: [string, string][] = [['Furniture', 'Carpets & Bedding'], ['Coal & Ice', 'Delivered Daily'], ['Trunks & Bags', 'Manufacturers of'], ['Pianos', 'Sold on Easy Terms'], ['Paints & Oils', 'Wholesale'],
  ['Lofts to Let', 'Light on Three Sides'], ['Uniforms', 'Caps & Badges'], ['Hay & Feed', 'Horses Boarded'], ['Fine Hats', 'For Gentlemen'], ['Storage', 'Fireproof'], ['Buttons', 'Ribbons & Lace'], ['Rooms', 'By Day or Week']];

export interface Aside { shop: number; text: string; /** the name of somebody upstairs, for a board of its own */ up?: boolean }

/** One or two lines for some of the shops: `r(shop, k)` gives chances from 0 to 1, always the same. */
export function asides(shops: readonly { k: number; n?: string | null }[], cc: string, year: number, r: (shop: number, k: number) => number): Aside[] {
  const out: Aside[] = [], said = ENGLISH.has(cc);
  shops.forEach((s, i) => {
    if (!s.n || s.k === 8) return;
    const lines = said ? LINES[s.k] ?? [] : [];
    if (lines.length && r(i, 61) < 0.55) out.push({ shop: i, text: lines[Math.floor(r(i, 62) * lines.length) % lines.length] });
    const since = said ? 'Est.' : SINCE[cc], old = year - 6 - Math.floor(r(i, 63) ** 1.6 * 80);
    if ((cc === 'US' || cc === 'CA') && year < 2008 && r(i, 64) < 0.5) out.push({ shop: i, text: `555-01${String(Math.floor(r(i, 65) * 100)).padStart(2, '0')}` });
    else if (since && r(i, 64) < 0.22) out.push({ shop: i, text: `${since} ${old}` });
  });
  return out;
}
