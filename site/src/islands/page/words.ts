// The islands page (site/src/pages/lab/islands.astro): the six islands in order, and every word the page shows.
// Nothing here loads an island (load.ts does, one at a time).
//
// Where each string comes from:
//   his name, the document's title          the current photography home page (_home/_Stage.astro, index.astro)
//   a room's name, dates and address        the rooms themselves, through _home.ts ROOMS (islands.astro reads them)
//   a glance line                           docs/photography-run/islands/ISLANDS.md, section 4, the table, verbatim
//   "Enter <room>"                          the current home page's own control (_Stage.astro enterWords)
//   everything marked STAND-IN below        worded by the page's builder, for Jack to rewrite or approve
// The plan also asks for one line about him. None is written: the place is empty (islands.astro, [data-about]).

/** The islands in the page's order; the first is the one a plain address opens. */
export const ORDER = ['abisko', 'australia', 'sand-to-sea', 'high-places', 'holy-cities', 'wyoming'] as const;
export type IslandId = (typeof ORDER)[number];

/** An island's room in _home.ts (the mountain room is filed there under its first name). */
export const ROOM_OF: Record<IslandId, 'abisko' | 'australia' | 'sand-to-sea' | 'mountains' | 'holy-cities' | 'wyoming'> = {
  abisko: 'abisko',
  australia: 'australia',
  'sand-to-sea': 'sand-to-sea',
  'high-places': 'mountains',
  'holy-cities': 'holy-cities',
  wyoming: 'wyoming',
};

/** What is moving and the record it runs on: ISLANDS.md, section 4, "The glance line (record)", word for word. */
export const GLANCE: Record<IslandId, string> = {
  abisko: 'The aurora as recorded at Abisko, 20 to 24 March 2025',
  australia: 'The swell off the Great Ocean Road, 17 March 2026, 2 pm',
  'sand-to-sea': 'Wind over the erg, 3 April 2025, 4 pm',
  'high-places': 'The lake at dawn, 28 April 2025, 07:03',
  'holy-cities': 'The wind over the square on Palm Sunday, 13 April 2025',
  wyoming: 'Wind and sun over Moosehead Ranch, 11 August 2025, 3:44 pm',
};

export const OWNER = 'Jack Riddle';

/** The standing line, as Jack ruled it on October 5, 2026 (docs/photography-run/rooms/REVIEW-2026-10-05.md: the line every rail and the home page carry). His sentence; not to be reworded. */
export const STANDING = 'Photographs by Jack Riddle. Everything else is drawn live in code.';

/** STAND-IN (draft, kept as worded by the director's ruling of October 8). The one credit to Perego, in the form the Sand to sea room credits Villeneuve under the worm
 *  ("Inspired by Dune: Part Two (Denis Villeneuve, 2024).", sand-to-sea/_Colophon.astro). His piece has no title;
 *  "a three.js island with water" is the builder's description of it. */
export const CREDIT = 'Inspired by a three.js island with water (Marco Ludovico Perego, 2026).';

/** STAND-IN. The one quiet line when an island does not come up. */
export const FAULT = 'This island did not load.';

/** STAND-IN. Not shown: what a screen reader is told the arrows and the row of names are. */
export const LABELS = { previous: 'Previous room', next: 'Next room', rooms: 'Rooms' };
