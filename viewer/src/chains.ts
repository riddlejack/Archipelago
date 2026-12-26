// The shops one meets in every town of the world wear the same colours everywhere: a passer-by knows them by these before reading the name, and one in
// another's paint is taken for a joke. Only the paint and the colour of the letters; no emblem.
const DRESS: [name: RegExp, board: string, letters: string][] = [
  [/^mc ?donald'?s\b/i, '#24382c', '#f2b705'], [/^burger king\b/i, '#5a2412', '#f4a21c'], [/^kfc\b|^kentucky fried/i, '#a51422', '#f6f3ec'], [/^subway\b/i, '#0f5a35', '#f3c017'], [/^starbucks\b/i, '#123f31', '#f3f1ea'],
  [/^pizza hut\b/i, '#a81820', '#f6f3ec'], [/^domino'?s\b/i, '#12507c', '#f6f3ec'], [/^dunkin/i, '#f3efe6', '#e2600f'], [/^costa( coffee)?$/i, '#5a1330', '#f3f1ea'], [/^pret( a manger)?$/i, '#6b1a26', '#f3f1ea'],
  [/^h ?& ?m\b/i, '#f1efea', '#b5121f'], [/^zara\b/i, '#141414', '#efece4'], [/^c ?& ?a\b/i, '#f1efea', '#a3142a'], [/^primark\b/i, '#dfe8ec', '#0d6d9c'], [/^uniqlo\b/i, '#b3131d', '#f6f3ec'], [/^lush\b/i, '#141414', '#f3f1ea'],
  [/^the body shop\b/i, '#1f3d2d', '#f3f1ea'], [/^(yves rocher)\b/i, '#1f4a34', '#f3f1ea'], [/^sephora\b/i, '#141414', '#f3f1ea'], [/^7-?eleven\b/i, '#f1efea', '#117045'], [/^carrefour( express| city)?\b/i, '#1f6a3f', '#f6f3ec'],
  [/^lidl\b/i, '#11498b', '#f3c017'], [/^aldi\b/i, '#132f63', '#f6f3ec'], [/^albert heijn\b/i, '#0c86b8', '#f6f3ec'], [/^spar\b/i, '#13693c', '#f6f3ec'], [/^hema\b/i, '#f1efea', '#b3131d'], [/^kruidvat\b/i, '#b3131d', '#f6f3ec'],
  [/^vodafone\b/i, '#f1efea', '#c3121a'], [/^orange\b$/i, '#141414', '#ef7415'], [/^t-?mobile\b/i, '#b8096a', '#f6f3ec'], [/^claro\b/i, '#c21d1d', '#f6f3ec'], [/^movistar\b/i, '#0f5fa8', '#f6f3ec'],
];
/** What such a shop wears, or null: the colour of its board and joinery, and of its letters. */
export function dress(name: string | null | undefined): { board: string; letters: string } | null {
  const d = name ? DRESS.find(([who]) => who.test(name.trim())) : undefined;
  return d ? { board: d[1], letters: d[2] } : null;
}
