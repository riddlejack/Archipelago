// The High places room: Hallstatt and Meteora (brief: docs/photography-run/rooms/mountains.md, October 4, 2026; the
// choices made without Jack: mountains-decisions.md). Data only: the photographs by name, the covers, the parts in
// order with their rows, and the named slots the generated pieces mount in. This is the scaffold the pieces are set
// into, not the room: the page is _HighPlaces.astro, the rail _Rail.astro.
//
// Slots (each renders an empty, zero-height element with data-slot="<name>" until its piece is built):
//   hold-still        #hallstatt, straight under the opener: the 68 frames, full screen (built: _HoldStill.astro; the
//                     water ground under #hallstatt and #hallstatt-february is mounted with it, _lake.ts)
//   mist              #meteora, first: the mist off the lake lifting into the Greek haze, with the title
//   rock              #meteora, after the rows: the pillar drawn in line
//   evening-passage   #hallstatt-evening, first: the Greek afternoon lowering into the Austrian evening
//   climb             #climb, first: the drawn night, before the Milky Way photograph
//   section           in the rail (_Rail.astro): the section through the terrain, the rail's one instrument
import type { RoomConfig, RoomItem } from '../../../components/room/room';
import { content, type Photo } from '../../../lib/content';

// (named Elevation and moved to /photography/elevation/ on October 29, 2026, his choice of the better name; /photography/high-places/ forwards there. The code keeps high-places as the room's id.)
export const TITLE = 'Elevation';
export const SUBLINE = 'Hallstatt · Meteora';
export const HREF = '/photography/elevation/';

export const SLOTS = {
  holdStill: 'hold-still',
  /** the dawn's view across the lake, once, as the lake's passage (_DawnBand.astro) */
  dawn: 'dawn',
  mist: 'mist',
  rock: 'rock',
  eveningPassage: 'evening-passage',
  climb: 'climb',
  /** in the rail, not in the scroll */
  section: 'section',
} as const;

/**
 * The photographs by name (content ids, from the pipeline run of October 4, 2026). `stand-in`: the camera's own JPEG
 * from the RAW (~/Pictures/Lightroom Exports/<trip>/<frame>_camera.jpg) until Jack exports his edit as <frame>.jpg
 * beside it; a new export is a new id, so a swap is this one line.
 */
export const PHOTO = {
  // #hallstatt: the lake, 28 April 2025
  stack: 'hallstatt-apr-20250428-001', // hallstattphotostack, the opener and the room's cover
  setup: 'hallstatt-apr-20250428-002', // IMG_1917, inside Story A only
  mistVillage: 'hallstatt-apr-20250428-007', // DSC_7491, Jack's edit, November 27 (a frame beside DSC_7487)
  firstLight: 'hallstatt-apr-20250428-010', // DSC_7637, Jack's export, November 29: the sun on the lake past the dark cliff, 07:16
  ferry: 'hallstatt-apr-20250428-004', // DSC_7639, stand-in
  rays: 'hallstatt-apr-20250428-008', // DSC_7654, Jack's edit, November 27
  // #hallstatt-february (the old room's ids)
  cliff: 'hallstatt-feb-20250225-009', // DSC_9137, Jack's edit, November 27
  restaurant: 'hallstatt-feb-20250225-004', // DSC_9301
  slope: 'hallstatt-feb-20250225-003', // DSC_9267
  houses: 'hallstatt-feb-20250224-002', // DSC_8603
  jack: 'hallstatt-feb-20250225-001', // DSCF6687 (1,674 px wide)
  shoreline: 'hallstatt-feb-20250224-003', // DSC_8712
  basin: 'hallstatt-feb-20250225-005', // DSC_9392
  dusk: 'hallstatt-feb-20250224-007', // DSC_8891, Jack's edit, November 29
  platform: 'hallstatt-feb-20250224-006', // IMG_1006
  group: 'hallstatt-feb-20250225-007', // IMG_1019
  pinkDawn: 'hallstatt-feb-20250225-008', // Untitled-10, Jack's export, November 27: pink clouds over the mountains at dawn, 25 February, 06:47
  // #meteora, 4 May 2025
  meteoraOpener: 'athens-meteora-20250504-002', // DSC_7821, full screen, and Meteora's cover
  hazeRidge: 'athens-meteora-20250504-006', // DSC_7805
  rockTall: 'athens-meteora-20250504-007', // DSC_7832 (the frame the rock is drawn from)
  landscape: 'athens-meteora-20250504-001', // DSC_7817
  d7799: 'athens-meteora-20250504-005', // DSC_7799, stand-in
  d7796: 'athens-meteora-20250504-004', // DSC_7796, stand-in
  d7783: 'athens-meteora-20250504-003', // DSC_7783, stand-in
  jackMeteora: 'athens-meteora-20250504-008', // IMG_1978
  athens: 'athens-meteora-20250503-001', // DSC_7718, Jack's export, November 29: the old observatory on its hill, Athens, 3 May
  // #hallstatt-evening, 27 April 2025
  d7251: 'hallstatt-apr-20250427-010', // DSC_7251, Jack's edit, November 27
  d7276: 'hallstatt-apr-20250427-012', // DSC_7276, Jack's edit, November 27
  d7268: 'hallstatt-apr-20250427-011', // DSC_7268, Jack's edit, November 27
  d7279: 'hallstatt-apr-20250427-006', // DSC_7279, stand-in
  d7287: 'hallstatt-apr-20250427-013', // DSC_7287, Jack's export, November 27: cliffs above the lake, a rowboat below
  d7299: 'hallstatt-apr-20250427-014', // DSC_7299, Jack's edit, November 27
  lakeEvening: 'hallstatt-apr-20250427-015', // 2lakedragdownhallstatt, Jack's export, November 27: the lake between the mountains, 18:50
  obertraun: 'hallstatt-apr-20250428-009', // DSC_7667, Jack's edit, November 27 (taken 28 April, 12:33)
  alpenglow: 'hallstatt-apr-20250427-016', // DSC_7365, Jack's edit, November 27
  // #climb, the night of 27 to 28 April 2025
  night: 'hallstatt-apr-20250427-001', // DSC_7406, the Milky Way from the top station
  route: 'hallstatt-apr-20250427-002', // IMG_1919, inside Story B only
} as const;

/** The covers, for the homepage and the photography index: the room's, and Meteora's own (decision 2). */
export const COVERS = { room: PHOTO.stack, meteora: PHOTO.meteoraOpener } as const;
/** The room's own cover under the name the other rooms use (sand-to-sea/_room.ts, holy-cities/_room.ts). */
export const COVER = COVERS.room;

/** The staircase clips are portrait iPhone video, 720 x 1280. */
export const CLIP_AR = 720 / 1280;

/**
 * THE ROWS, one line each, top to bottom. To change them:
 * - a frame the whole width of the column, full bleed:  screen(PHOTO.x)   (decision 7: three in this room)
 * - a frame at the width of the rows:                    full(PHOTO.x)
 * - frames side by side at one height:                   row(PHOTO.x, PHOTO.y)   (two to five)
 * - a named slot (a generated piece, a story):           slot('name')
 * - move a line to reorder it.
 * One change to the brief's rows, for 2000x1200 and 1440x900 (nothing upscaled: a frame's own pixels at least 0.9 of
 * its shown width times 2):
 * - February: the brief pairs DSC_8603 with DSCF6687, which is 1,674 px wide and would be shown about 1,076 px wide
 *   at 2000x1200 (0.78 of what a 2x screen draws). The eleven frames keep Jack's order, warm to blue, with the row
 *   breaks moved: 9137 · 9301 · 9267 · 8603, then 6687 · 8712 (672 px wide: 1.25), 9392 · 8891, 8740 · 1006 · 1019.
 */
type Item = RoomItem | { kind: 'photo'; id: string; size: 'screen' };
const screen = (id: string): Item => ({ kind: 'photo', id, size: 'screen' });
const full = (id: string): Item => ({ kind: 'photo', id });
const row = (...ids: string[]): Item => ({ kind: 'row', cells: ids.map((id) => ({ id })) });
const slot = (name: string): Item => ({ kind: 'slot', name });

const LAKE: Item[] = [
  screen(PHOTO.stack),
  slot(SLOTS.holdStill),
  // the dawn across the lake, once (Jack, October 6, 2026: a held view is a passage; under the rows the water rides
  // the page)
  slot(SLOTS.dawn),
  // Story A as one block on the water: the setup photograph beside Jack's words and the ledger line (the 68 frames
  // building are the scene above now)
  slot('story-lake'),
  // ("The lake, drawn in code" and its open water stood here until October 5, 2026: cut by Jack. _WaterCall.astro is
  // kept, unmounted; to bring it back, slot('water-call') here and <WaterCall slot="water-call" /> in _HighPlaces.astro)
  full(PHOTO.mistVillage),
  full(PHOTO.firstLight), // added November 29, two minutes before the ferry
  row(PHOTO.ferry, PHOTO.rays),
];

// February's frames with water in them, on the same water as the dawn (Jack's split, October 5, 2026; the three warm
// frames are with the alpenglow, in SUNSET)
const FEBRUARY: Item[] = [
  // the pink dawn of 25 February over the lake (Untitled-10, added November 27), at the width of the rows
  full(PHOTO.pinkDawn),
  row(PHOTO.shoreline, PHOTO.basin),
  row(PHOTO.dusk, PHOTO.houses),
  row(PHOTO.platform, PHOTO.group), // the boat on black water left the room (Jack, November 27)
];

// Jack, October 5, 2026: the monastery opens the part, on the rows' own edges; under it "A monastery on its rock"
// large at the left with its drawing beside it, part of the gallery (the `rock` slot holds both: _MeteoraRock.astro);
// then the figure on the rock, and the rest. No words on the drawing, and none about the haze.
const METEORA: Item[] = [
  slot(SLOTS.mist),
  // the part's label, at the head of its gallery, over the opening photograph (Jack, October 5, 2026: above it, not below); the one Room sets at the section's head would stand above the passage, and is not shown
  // (_MeteoraMist.astro). The pale ground begins at it (_meteora.ts)
  { kind: 'label', text: 'Meteora · May 4, 2025' },
  full(PHOTO.meteoraOpener),
  row(PHOTO.landscape, PHOTO.d7799, PHOTO.d7796),
  slot(SLOTS.rock),
  full(PHOTO.hazeRidge),
  row(PHOTO.d7783, PHOTO.jackMeteora),
  // the evening before, in Athens: the one frame of the trip from outside Meteora (added November 29; a guess at its
  // place, for Jack to rule on), under its own label
  { kind: 'label', text: 'Athens · May 3, 2025' },
  full(PHOTO.athens),
];

// the blue afternoon of 27 April, before Meteora; the sun goes down after it, in SUNSET
const AFTERNOON: Item[] = [
  slot(SLOTS.eveningPassage),
  row(PHOTO.d7251, PHOTO.d7276),
  // Jack's November 27 edits of DSC_7268 and DSC_7299 are 16:9, so the three across would be 219 px tall at 1440: pairs,
  // with DSC_7287 (added November 27, 17:35) beside DSC_7299 (17:47); the evening lake (18:50, added) closes the part
  row(PHOTO.d7268, PHOTO.d7279),
  row(PHOTO.d7287, PHOTO.d7299),
  row(PHOTO.obertraun, PHOTO.lakeEvening), // the far wall in the evening sun (DSC_7330-HDR) went with Jack's cut mark of November 9
];

// the sun going down: February's warm frames, then the alpenglow on the wall (27 April, 19:51), last
// (the Fuji frame of Jack with his camera is taken from the alpenglow's own spot, and shows the white house of the lit
// cliff under the same wall: it stands beside that frame, not up on the water. October 5, 2026, after his fourth
// message; to undo, put PHOTO.jack back in FEBRUARY's first row and PHOTO.cliff in the row below here)
const SUNSET: Item[] = [row(PHOTO.jack, PHOTO.cliff), row(PHOTO.restaurant, PHOTO.slope), full(PHOTO.alpenglow)];

const CLIMB: Item[] = [
  slot(SLOTS.climb),
  screen(PHOTO.night),
  // the night frame's figures, then Story B as one block: the route photograph, Jack's words, the two staircase clips
  slot('night-ledger'),
  slot('story-climb'),
];

/**
 * The parts, in the brief's order (decision 9). `name` and `dates` are the rail's line for the part; `label` the
 * small-caps divider over its rows (none over the opener). The order of this list is the order of the page.
 */
export interface Part {
  id: string;
  name?: string;
  dates?: string;
  label?: string;
  items: Item[];
}
export const LAYOUT: Part[] = [
  // By light, Meteora in the middle (Jack's ruling, October 5, 2026): the lake at dawn, the afternoon's blue, Meteora
  // in its afternoon haze, the sun going down, the night. Dates are in the captions; they no longer divide the parts.
  // (the ids are the code's: #hallstatt-february is the rest of the lake part, on darker water, with no line in the
  // rail; #hallstatt-evening is the afternoon)
  // The lake part's line was "The lake at dawn" (builder's words) until November 6, 2026, and stayed marked through
  // February's frames, a ferry crossing at dusk (bead site-qfe; Jack, October 5: "That is a sunrise, not a sunset").
  // February is on the lake by his split of October 5, so the line names the lake, as the chapter card does.
  { id: 'hallstatt', name: 'The lake', items: LAKE },
  { id: 'hallstatt-february', items: FEBRUARY },
  { id: 'hallstatt-evening', name: 'The afternoon', label: 'Hallstatt · April 27, 2025', items: AFTERNOON },
  { id: 'meteora', name: 'Meteora', label: 'Meteora · May 4, 2025', items: METEORA },
  { id: 'sunset', name: 'Sunset', label: 'Hallstatt · February and April 2025', items: SUNSET },
  { id: 'climb', name: 'The night', label: 'Hallstatt · April 27–28, 2025', items: CLIMB },
  { id: 'colophon', items: [slot('colophon')] },
];

/** The chapter card (components/room/ChapterRail.astro): the room's five parts, the rail's own (LAYOUT's names), each
 *  from the start of its section. The card shows once the Sixty-eight frames band has left the window (OPENER_BAND):
 *  the lake's chapter starts at the top of the page, where the opening photograph is. Meteora's lands where the rail's
 *  own link lands (_MeteoraMist.astro, scroll-margin-top): three tenths of a screen in, the passage in the window and
 *  its title up. */
export const CHAPTERS = [
  { id: 'lake', label: 'The lake', anchor: '#hallstatt' },
  { id: 'afternoon', label: 'The afternoon', anchor: '#hallstatt-evening' },
  { id: 'meteora', label: 'Meteora', anchor: '#meteora', offset: 0.3 },
  { id: 'sunset', label: 'Sunset', anchor: '#sunset' },
  { id: 'night', label: 'The night', anchor: '#climb' },
];
/** The opener the card waits for: the Sixty-eight frames band, which lies over the opening photograph (_HoldStill.astro). */
export const OPENER_BAND = '[data-hold]';
/** The rail's own list of the five parts (_Rail.astro) is the room's chapter list: its links take the mark and the
 *  glide, and the card, which would repeat it at the rail's foot, stays out of sight (?chapters=card brings it back).
 *  The rail's line the card goes with: the room's passages (the stack's band, the haze, the dusk and the climb) fade
 *  the rail's lines out, by their opacity, while they have the window, and the card is away with them; and the water
 *  and the haze ink each line by what lies under it, and the card takes the parts' ink. */
export const RAIL_LINE = '.hp-rail__parts a';

/** The photographs shown full bleed, the whole width of the column (the page gives them no side padding). */
export const FULL_SCREEN: string[] = LAYOUT.flatMap((p) => p.items.flatMap((it) => (it.kind === 'photo' && it.size === 'screen' ? [it.id] : [])));

/**
 * The photo records the room draws from: the content set, except that Meteora's camera frames show their date and no
 * time of day. The camera's clock was on Vienna winter time, two hours behind Greece (THREAD-UPDATES.md, section 3);
 * Jack has not confirmed an offset for this trip (pipeline/config/clock-offsets.json is his), so the page would print
 * the camera's own uncorrected time. Shown as a stated date until he does. The phone frame carries its own GPS time.
 */
const METEORA_TRIP = 'athens-meteora';
/** The Athens frame's record carries the trip's centroid, which is at Meteora, 265 km off. Until Jack pins it
 * (pipeline/config/locations.json takes only his word), its caption prints the city's centre, as an area. */
const ATHENS = { lat: 37.98, lon: 23.73 };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function cameraDate(p: Photo): string | null {
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})/.exec(p.time.camera_local ?? '');
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : null;
}
export function roomPhotos(): Photo[] {
  return content.photos.map((p) => {
    if (p.trip !== METEORA_TRIP || p.time.correction_source !== 'none') return p;
    const date = cameraDate(p);
    if (p.id === PHOTO.athens) p = { ...p, location: { ...p.location, ...ATHENS } };
    return date ? ({ ...p, time: { ...p.time, basis: 'stated-date', date_label: date } } as Photo) : p;
  });
}

export function highPlacesRoom(): RoomConfig {
  return {
    id: 'high-places',
    title: TITLE,
    trips: ['hallstatt-apr', 'hallstatt-feb', 'athens-meteora'],
    ambient: 'palette-live',
    // the caption names a photograph only while a real part of it is on screen, and clears in the gaps (as Abisko's)
    captionClears: true,
    captionMinShare: 0.25,
    // no map: the rail holds the room's own lines and, later, the section (_Rail.astro)
    map: 'blank',
    layout: LAYOUT.map((p) => ({
      id: p.id,
      label: p.label,
      ground: 'dark' as const,
      items: p.items.map((it): RoomItem => (it.kind === 'photo' && it.size === 'screen' ? { kind: 'photo', id: it.id } : (it as RoomItem))),
    })),
  };
}
