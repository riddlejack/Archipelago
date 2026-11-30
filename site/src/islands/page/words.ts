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

/** The islands in the page's order; the first is the one a plain address opens. Jack's order of October 21, 2026
 *  (docs/ideation/2026-10-21-main-site-dictation.verbatim.md): Sand to sea first, since its Enter descends to the
 *  lighthouse photograph that is the main site's banner, then the rest as review 9 settled them (October 15, 2026,
 *  docs/ideation/2026-10-15-islands-review-9.verbatim.md): Abisko, High places, Australia, Holy Cities, Wyoming.
 *  Everything that lists the islands reads this one list: the islands page (lab/islands.astro: the row, the island a
 *  plain address opens and its poster; page.ts: the arrows, keys and swipe), the rooms' top band
 *  (components/SiteBar.astro) and their "Next room" links (lib/next-room.ts). */
export const ORDER = ['sand-to-sea', 'abisko', 'high-places', 'australia', 'holy-cities', 'wyoming'] as const;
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
  abisko: 'The aurora as recorded at Abisko, March 20 to 24, 2025',
  australia: 'The swell off the Great Ocean Road, March 17, 2026, 2 pm',
  'sand-to-sea': 'Wind and swell at Cap de Formentor, April 6, 2025, 7:09 pm',
  'high-places': 'The lake at dawn, April 28, 2025, 07:03',
  'holy-cities': 'The wind over the square on Palm Sunday, April 13, 2025',
  wyoming: 'Wind and sun over Moosehead Ranch, August 11, 2025, 3:44 pm',
};

/** The islands' names on the islands page (the strip, the ring, their tips and what a screen reader is told): the
 *  place each island is modelled on. Jack's names (October 24, 2026, docs/ideation/2026-10-24-site-review-5.verbatim.md
 *  and Portfolio/builds/photo-nav-direction-2026-10-24.md, Model 1): name each island for the place it is modelled on, and leave the rooms' names as they are. The rooms keep their
 *  themed names (_home.ts ROOMS) everywhere else, the door on this page included. In a room's band and rail with
 *  ?back=island (components/RoomNav.astro, room/Room.astro) the way back to the island says "← <place>". */
export const PLACE: Record<IslandId, string> = {
  'sand-to-sea': 'Mallorca',
  abisko: 'Abisko',
  'high-places': 'Hallstatt',
  australia: 'Australia',
  'holy-cities': 'Vatican',
  wyoming: 'Wyoming',
};

/** The label at the island's top left (Model 1, October 24, 2026; lab/islands.astro .room__label): the exact spot,
 *  then the island's moment, then one line on what is modelled. DRAFT FOR JACK, all six (Sand to sea's as the sketch
 *  he approved had it); he reviews each once built. Each says only what the island's def and its record hold:
 *    sand-to-sea  the cape's 2024 50 cm LiDAR survey; the sun at 17:09:08 UTC, 7:09 pm local (his maquis frame,
 *                 mallorca-20250406-009, the evening of the cover, which is 8:52 pm); the wind ERA5's for that
 *                 evening and the swell grown from it (sand-to-sea/def.ts CAPE_UTC, water)
 *    abisko       Copernicus GLO-30; the aurora on the Abisko observatory's one-minute magnetometer record over the
 *                 nights of 20 to 24 March 2025, his four nights there (abisko/record.ts; journey segment abisko)
 *    high-places  Austria's 1 m airborne laser survey; the sun of 28 April 2025 from 06:00 to 08:30 CEST, opening at
 *                 07:03, the stack's last frame (high-places/light.ts COVER_MIN, def.ts)
 *    australia    the Victorian Coastal DEM 2021 (land and seabed LiDAR); the swell and wind on the 2 pm record and
 *                 the sun at 03:21:33 UTC, 2:21 pm, the cover's minute (australia/water.ts, def.ts)
 *    holy-cities  the 2008 Lazio LiDAR and Letarouilly's plates of 1882; Palm Sunday with its crowd, the record's cloud
 *                 deck and ERA5's wind. The label is the cover's own minute, 9:12 am (DSC_6834; Jack, November 30); the
 *                 island's sun, wind and procession are still 10:15 CEST (holy-cities/def.ts HOURS.palm)
 *    wyoming      the default cut, the river bend (wyoming/bend.ts): USGS 3DEP 1 m lidar; his minute, 8 August 2025,
 *                 4:08 pm MDT; the Snake's measured discharge at that minute, the modelled wind, and cumulus at the
 *                 bases Jackson Hole's airport reported. (GLANCE above is the hill cut's, 11 August, the rays photograph.) */
export const LABEL: Record<IslandId, { place: string; when: string; modelled: string }> = {
  'sand-to-sea': {
    place: 'Cap de Formentor, Mallorca',
    when: 'April 6, 2025, 7:09 pm',
    modelled: 'Modeled from survey data, with the wind, swell and light of the evening I took the photograph.',
  },
  abisko: {
    place: 'The shore of Torneträsk, Abisko',
    when: 'The nights of March 20 to 24, 2025',
    modelled: 'Modeled from elevation data, with the aurora replaying the magnetic field measured at Abisko over the four nights I was there.',
  },
  'high-places': {
    place: 'The lakeshore at Hallstatt, Austria',
    when: 'April 28, 2025, 7:03 am',
    modelled: 'Modeled from Austria’s laser survey, with the light of that morning on the lake and the town from 6 to 8:30.',
  },
  australia: {
    place: 'The Twelve Apostles, Great Ocean Road',
    when: 'March 17, 2026, 2:21 pm',
    modelled: 'Modeled from Victoria’s survey of the cliffs and the seabed, with the swell, wind and sun of the afternoon I took the photograph.',
  },
  'holy-cities': {
    place: 'St. Peter’s Square, Vatican City',
    when: 'Palm Sunday, April 13, 2025, 9:12 am',
    modelled: 'Modeled from survey data and the basilica’s plans, with a Palm Sunday crowd under that morning’s cloud and wind.',
  },
  wyoming: {
    place: 'The Snake River below the Tetons, Wyoming',
    when: 'August 8, 2025, 4:08 pm',
    modelled: 'Modeled from survey data, with the river at its measured flow and the wind and clouds of the afternoon I took the photograph.',
  },
};

/** The door beside Enter (Model 1): the room's cover, its name, and what its photographs are of. DRAFT FOR JACK. The
 *  places are each room's own line where its rail has one (Sand to sea's "Morocco · Mallorca · Cinque Terre",
 *  _Rail.astro; High places' "Hallstatt · Meteora"; Wyoming's "Moosehead Ranch, below the Tetons"); else the rail's
 *  trip map (Australia: Melbourne, Twelve Apostles, Blue Mountains) or its chapters (Holy Cities: Rome, Florence,
 *  Jerusalem, Elsewhere; Abisko, whose rail names only Abisko: The lights, The lake, The dogs, The storm). */
export const DOOR_LEAD = 'The photographs';
export const DOOR: Record<IslandId, string> = {
  'sand-to-sea': 'Morocco, Mallorca, Cinque Terre',
  abisko: 'the lights, the lake, the dogs, the storm',
  'high-places': 'Hallstatt, Meteora',
  australia: 'Melbourne, Twelve Apostles, Blue Mountains',
  'holy-cities': 'Rome, Florence, Jerusalem and elsewhere',
  wyoming: 'Moosehead Ranch, below the Tetons',
};
/** Enter's own word in the door (the room's name stands beside it; the link still says which room to a screen reader). */
export const ENTER = 'Enter';

export const OWNER = 'Jack Riddle';

/** The standing line, as Jack ruled it on October 5, 2026 (docs/photography-run/rooms/REVIEW-2026-10-05.md: the line every rail and the home page carry). His sentence; not to be reworded. */
export const STANDING = 'Photographs by Jack Riddle. Everything else is drawn live in code.';

/** An island's own credit, in the page's foot, where its room has one (the page's own credit to Perego went on Jack's
 *  ruling, October 19, 2026): the room's own words, quoted exactly.
 *  None now. Sand to sea's was the worm's ("Inspired by Dune: Part Two (Denis Villeneuve, 2024).", the room's
 *  _Colophon.astro); since review 5 the island is the Formentor cape alone and the worm lives only in the room, which
 *  keeps its own credit (islands-ship-r6, October 10, 2026). */
export const ROOM_CREDIT: Partial<Record<IslandId, string>> = {};

/** Jack's words (2026-10-19, the wording page); first a stand-in. With a treatment (chrome.ts) a touch screen's line, where the key caps
 *  are on a computer: one finger turns the view, two pinch toward the point between them (camera.ts, touch). */
export const CONTROLS_TOUCH = 'Drag to look · Pinch to fly in';

/** Jack's words (2026-10-19, the wording page); first a stand-in. Beside the key caps (chrome.ts): what the caps do not say. */
export const KEYS_MORE = 'Drag to look · Scroll to fly in · R back to the start · ← → other islands';

/** Jack's words (2026-10-19, the wording page); first a stand-in. With a treatment, where the key caps come: while the poster stands and the island loads
 *  behind it (fallback.ts, THE POSTER), so a visitor who drags the still knows it will come alive. */
export const WAKING = 'Loading the island';

/** Jack's words (2026-10-19, the wording page); first a stand-in. With a treatment, beside his name: where the visitor is (the bar's first place). */
export const WHERE = 'Photography';

/** In a room, the way back to its island (the band's crumb and the room's nav): Jack, October 29, 2026: the label should say Islands, not Photography, since it returns the visitor to their island. (WHERE stays where the visitor is on the islands page itself.) */
export const WAY_BACK = 'Islands';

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

/** Jack's words (2026-10-19, the wording page); first a stand-in. On a phone the page shows each island's still or film
 *  (page/fallback.ts); this one quiet line under the standing line loads the live island instead, for the visit. */
export const LIVE = 'See this island live';

/** Jack's words (2026-10-19, the wording page); first a stand-in. The one quiet line when an island does not come up. */
export const FAULT = 'This island did not load.';

/** Jack's words (2026-10-19, the wording page); first a stand-in. Not shown: what a screen reader is told the arrows and the row of names are. */
export const LABELS = { previous: 'Previous room', next: 'Next room', rooms: 'Rooms' };

/** The islands page's address: every link to it goes through this one constant (lab/islands.astro now; it becomes
 *  '/photography/' at release). An island at `${ISLANDS_HREF}?island=<id>`. */
export const ISLANDS_HREF = '/lab/islands/';

/** Jack's words (2026-10-19, the wording page); first a stand-in. The site bar (components/SiteBar.astro) in a room: the pill beside
 *  "Photography", to the islands page at this room's island. */
export const BACK = 'Back to the island';

/** The photography section's bottom bar (R10, October 23, 2026; components/IslandStrip.astro, IslandRing.astro,
 *  RoomBar.astro). DRAFT FOR JACK, except `other`, which is his (review 4) and `back`,
 *  his words for the way back (BACK, above). `label` is not shown: what a screen reader is told the strip is; `ring` is
 *  what it is told the ring is. */
export const ISLES = { label: 'Islands', back: BACK, other: 'Other islands', ring: 'All six islands' };

/** Jack's words (2026-10-19, the wording page); first a stand-in. A room's band (components/RoomNav.astro), where the six
 *  room names do not fit beside Photography, Projects and About: they fold into one control, which shows the current
 *  room's name; on the narrowest phones (under 375 px) it says this instead. */
export const FOLD = 'Rooms';

/** The islands' colophon (round nine, October 16, 2026): every third-party source with its licence's credit, grouped by
 *  island (pages/[...islands]/sources.astro, data in colophon.ts). Under the islands page's address, so it moves with
 *  it at release and the upload's cut keeps it (tools/ship/cut.mjs keeps /lab/islands/ and what is under it). */
export const SOURCES_HREF = `${ISLANDS_HREF}sources/`;

/** Jack's words (2026-10-19, the wording page); first a draft, round nine. The quiet line in the islands page's foot that links to the colophon. */
export const SOURCES_LINK = 'Sources and credits';

/** Jack's words (2026-10-19, the wording page); first a draft, round nine. The colophon page: its heading and the one line under it. */
export const SOURCES_TITLE = 'Sources and credits';
export const SOURCES_LEAD = 'The data, code and published methods the six islands are built from, each with the credit its license asks for.';
