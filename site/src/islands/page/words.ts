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

/** The islands in the page's order; the first is the one a plain address opens. Jack's order, review 9 (October 15,
 *  2026, docs/ideation/2026-10-15-islands-review-9.verbatim.md): Abisko, Sand to sea, High places, Australia, Holy
 *  Cities, Wyoming. The site bar in the rooms (components/SiteBar.astro) reads the same list. */
export const ORDER = ['abisko', 'sand-to-sea', 'high-places', 'australia', 'holy-cities', 'wyoming'] as const;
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
  'sand-to-sea': 'Wind and swell at Cap de Formentor, 6 April 2025, 7:09 pm',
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

/** An island's own credit, beside the page's (under it), where its room has one: the room's own words, quoted exactly.
 *  None now. Sand to sea's was the worm's ("Inspired by Dune: Part Two (Denis Villeneuve, 2024).", the room's
 *  _Colophon.astro); since review 5 the island is the Formentor cape alone and the worm lives only in the room, which
 *  keeps its own credit (islands-ship-r6, October 10, 2026). */
export const ROOM_CREDIT: Partial<Record<IslandId, string>> = {};

/** DRAFT FOR JACK (round four, the free eye: camera.ts): worded by the engine's builder for the new controls, to be
 *  approved or rewritten by him before it stands. One quiet line in the void, shown where a mouse or a trackpad is the
 *  pointer (islands.astro hides it on a touch screen). His approved line for the old orbit (October 8, 20:50;
 *  core.kickoff-3.md) was 'Drag to turn · Shift-drag or W A S D to move · Scroll to zoom'; Shift is "down" now and
 *  the wheel moves the eye, so it no longer described the controls. Not said: C copies the view (for him, not the
 *  visitor), right-drag pans. */
export const CONTROLS = 'Drag to look · W A S D to fly · Space up, Shift down · Scroll or pinch to fly in';
/** STAND-IN (islands-page-r8, October 13, 2026). With a treatment (chrome.ts) a touch screen's line, where the key caps
 *  are on a computer: one finger turns the view, two pinch toward the point between them (camera.ts, touch). */
export const CONTROLS_TOUCH = 'Drag to look · Pinch to fly in';

/** STAND-IN (islands-page-r8). Beside the key caps (chrome.ts): what the caps do not say. */
export const KEYS_MORE = 'Drag to look · Scroll to fly in · R back to the start · ← → other islands';

/** STAND-IN (islands-page-r8). With a treatment, where the key caps come: while the poster stands and the island loads
 *  behind it (fallback.ts, THE POSTER), so a visitor who drags the still knows it will come alive. */
export const WAKING = 'Loading the island';

/** STAND-IN (islands-page-r8). With a treatment, beside his name: where the visitor is (the bar's first place). */
export const WHERE = 'Photography';

/** STAND-IN (the words are Jack's; the director's call 51, director-log.md). An island's toy, named in the void while
 *  it is awake, until the first click on the slab in this visit to the page (page.ts). Abisko's is his; no other island has one.
 *  Shown where a mouse or a trackpad is the pointer; a touch wording is his to write ("Tap the dunes" is the rooms'
 *  form, e.g. Abisko's "Tap the ice"). */
export const PROMPT: Partial<Record<IslandId, string>> = {
  // Jack asked in review 9 (October 15, 2026) for a prompt atop Abisko's island telling visitors they can crack the ice (islands.astro shows it at the window's top)
  abisko: 'Click the ice',
};

/** STAND-IN (round four). What the page says for about a second and a half after C copies the view. */
export const COPIED = 'View copied';

/** STAND-IN (islands-ship-r6, October 10, 2026). On a phone the page shows each island's still or film
 *  (page/fallback.ts); this one quiet line under the standing line loads the live island instead, for the visit. */
export const LIVE = 'See this island live';

/** STAND-IN. The one quiet line when an island does not come up. */
export const FAULT = 'This island did not load.';

/** STAND-IN. Not shown: what a screen reader is told the arrows and the row of names are. */
export const LABELS = { previous: 'Previous room', next: 'Next room', rooms: 'Rooms' };

/** The islands page's address: every link to it goes through this one constant (lab/islands.astro now; it becomes
 *  '/photography/' at release). An island at `${ISLANDS_HREF}?island=<id>`. */
export const ISLANDS_HREF = '/lab/islands/';

/** STAND-IN (r8-roombar, October 13, 2026). The site bar (components/SiteBar.astro) in a room: the pill beside
 *  "Photography", to the islands page at this room's island. */
export const BACK = 'Back to the island';

/** STAND-IN (r8-roombar). The site bar on a phone (under 720 px): the one control the six names fold into. */
export const FOLD = 'Rooms';

/** The islands' colophon (round nine, October 16, 2026): every third-party source with its licence's credit, grouped by
 *  island (pages/[...islands]/sources.astro, data in colophon.ts). Under the islands page's address, so it moves with
 *  it at release and the upload's cut keeps it (tools/ship/cut.mjs keeps /lab/islands/ and what is under it). */
export const SOURCES_HREF = `${ISLANDS_HREF}sources/`;

/** DRAFT FOR JACK (round nine). The quiet line in the islands page's foot that links to the colophon. */
export const SOURCES_LINK = 'Sources and credits';

/** DRAFT FOR JACK (round nine). The colophon page: its heading and the one line under it. */
export const SOURCES_TITLE = 'Sources and credits';
export const SOURCES_LEAD = 'The data, code and published methods the six islands are built from, each with the credit its licence asks for.';
