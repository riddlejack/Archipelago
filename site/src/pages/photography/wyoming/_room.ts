// The Wyoming room: the forty photographs Jack marked on the sort page (docs/photography-run/sheets/picks-wyoming.md:
// 8 prominent, 2 use, 30 use after an edit). Since October 9, 2026 (rooms/wyoming.kickoff-4.md, his rulings) the room
// opens on the river bend photograph, and its parts run the river, the ride, the fire, on the island's ground. Data
// only: the photographs by frame, the cover and opener, the parts and their rows, the named slots. The page is
// _Wyoming.astro. The first version (rejected by Jack on October 5) is in _first/ and viewable at /lab/wyoming-first/.
//
// The homepage reads COVER, TITLE and HREF from here (photography/_home/_home.ts); keep those three names.
//
// Slots ([data-slot="<name>"]; empty and zero height unless noted, for drawn pieces mounted later):
//   opener       the first screen: his river bend photograph over the window and the engine's window (_Wyoming.astro)
//   cast         in #water, directly above the fishing row
//   caterpillar  directly above the caterpillar photograph (holds the first version's caterpillar strip, the toy)
// OPEN STRETCHES (October 9, fourth builder; _Wyoming.astro gives each its height in window heights, OPEN below):
// nothing over the ground, so the ground has the window.
//   open-ride    the head of #ride, at the bluff's top: 1.1 screens of sage with only the track, and the ride's title
//                in the scene (RIDE_TITLE: a placeholder, his to approve)
//   breath-a     in #ride, 0.45 of a screen, before "Pointing the way through the sage" (after the first three rows)
//   breath-b     in #ride, 0.45 of a screen, after the horse's pair (the cut-out and its frame stay together)
//   open-fire    the head of #fire: 1.2 screens of night sage with the fire in its clearing (lab/_wyoming-room-night.ts)
//   foot         the ground's last screen: night sage, then the camera tilts back up to the range (lab/_wyoming-room-ending.ts)
//                (the link to the next room over it is the old ending, ?end=old only)
//   colophon     the room's colophon and its way on (_Colophon.astro, components/room/RoomEnd.astro), on the page's
//                plain olive under the ground's foot (October 21, 2026: every room ends the same way)
// The open river after the tilt is the opener's own screen (one window of water before the first water row).
// Out of the page since October 9: `range` and `open` (the pen Tetons strip and the old world's opening: the real range
// opens the room; his to rule whether anything of the strip returns) and `sparks` (the pen fire strip: he retired it and made the fire the ground's light).
// (The horse's cell, _Horse.astro, the cut-out on black with its frame behind a toggle, is out of the page since
// October 5, evening: the two photographs are a row in #ride. The component and its modules stay in the tree.)
import { visitDates, type RoomConfig, type RoomDusk, type RoomItem, type RoomSection } from '../../../components/room/room';
import { content, type Photo, type Trip } from '../../../lib/content';
import type { Oklch } from '../../../lib/ambient';
import { DAY_GROUND } from './_day-ground';

export const TITLE = 'Wyoming';
export const HREF = '/photography/wyoming/';
/** The rail's line under the title. The page may name the ranch (Jack approved it, October 5). */
export const SUBLINE = 'Moosehead Ranch, below the Tetons';
export const TRIP = 'wyoming';

/**
 * The forty-two, by frame (content ids). Titles are drafts (pipeline/config/selection.csv). Kinds of file:
 *   finished  Jack's file in the archive, or his Lightroom export in ~/Pictures/Lightroom Exports/wyoming/
 *   lr        STAND-IN: Lightroom's stored preview of his current edit (2,048 px), DSC_xxxx_lr-preview.jpg
 *   camera    STAND-IN: the camera's own JPEG from the NEF (unedited; the frame has no edit), DSC_xxxx_camera.jpg
 *   tif       his finished TIF from Lightroom's library, rendered to a full-size JPEG, <name>_from-tif.jpg
 * A new export of a frame is a new id: a swap is one line here.
 */
export const PHOTO = {
  DSC_8633: 'wyoming-20250811-026', // finished; a wrangler above the valley: Jack's own full-resolution export (5,471 x 3,647; his Downloads/Untitled-8.jpg, October 5). Replaces IMG_3253 (wyoming-20250811-021, the same frame at 1,935 px)
  IMG_3241: 'wyoming-20250809-003', // finished; three riders toward Mount Moran
  DSC_8408: 'wyoming-20250809-015', // lr
  newflowersfield2: 'wyoming-20250811-025', // tif
  DSC_8470: 'wyoming-20250809-019', // finished (export)
  JacksonPixelStretch: 'wyoming-20250811-023', // tif (uncropped: Lightroom holds a 4,860 x 2,734 crop on it, as in IMG_3263)
  DSC_8680: 'wyoming-20250811-024', // camera
  IMG_3236: 'wyoming-20250811-003', // finished; only 2,160 px wide, Jack owes a larger export
  DSC_8551: 'wyoming-20250811-027', // DSC_8551, Jack's edit, November 27
  DSC_8630: 'wyoming-20250811-020', // finished (export)
  DSC_8454: 'wyoming-20250809-017', // lr
  DSC_8462: 'wyoming-20250809-027', // DSC_8462, Jack's edit, November 29 (16:9)
  DSC_8475: 'wyoming-20250810-001', // DSC_8475, Jack's export, November 29: the Tetons over a log fence, August 10
  DSC_8440: 'wyoming-20250809-016', // finished (export)
  IMG_3309: 'wyoming-20250811-022', // finished; the pixel-stretch portrait
  DSC_8047: 'wyoming-20250808-004', // finished (export)
  DSC_8028: 'wyoming-20250808-003', // finished (export)
  DSC_8050: 'wyoming-20250808-005', // finished (export)
  IMG_2360: 'wyoming-20250808-002', // finished (phone); the gate
  DSC_8056: 'wyoming-20250808-006', // lr
  IMG_2375: 'wyoming-20250808-001', // finished (phone); the river bend
  DSC_8263: 'wyoming-20250809-024', // DSC_8263, Jack's edit, November 29, black and white (IMG_2382, the same frame, until then)
  IMG_2383: 'wyoming-20250809-006', // finished
  DSC_8259: 'wyoming-20250809-021', // DSC_8259, Jack's export, November 27: the wrangler in a black hat by the water
  DSC_8305: 'wyoming-20250809-022', // DSC_8305, Jack's edit, November 27
  DSC_8188: 'wyoming-20250809-020', // DSC_8188, Jack's edit, November 27
  jacksonlakefishing2: 'wyoming-20250809-023', // jacksonlakefishing2, Jack's edit, November 29 (16:9)
  DSC_8152: 'wyoming-20250809-009', // lr
  IMG_3248: 'wyoming-20250809-011', // finished; the caterpillar, the warmer grade Jack marked (the first version used IMG_3289)
  busybee: 'wyoming-20250809-025', // busybee-luminar, Jack's export, November 29 (the TIF's own render until then)
  DSC_8104: 'wyoming-20250809-007', // camera
  DSC_8480: 'wyoming-20250811-012', // finished (export)
  DSC_8483: 'wyoming-20250811-013', // finished (export)
  DSC_8487: 'wyoming-20250811-014', // finished (export; 3,712 px, Lightroom's full-size export came out small)
  DSC_8490: 'wyoming-20250811-015', // finished (export of DSC_8490-Edit.tif)
  IMG_2384: 'wyoming-20250811-016', // finished
  IMG_2405: 'wyoming-20250813-001', // finished
  IMG_2385: 'wyoming-20250811-017', // finished
  IMG_2386: 'wyoming-20250811-018', // finished
  IMG_3278: 'wyoming-20250811-002', // finished; the horse cut out against black
  DSC_8574: 'wyoming-20250811-028', // DSC_8574, Jack's edit, November 29, black and white (3:2); the frame the cut-out was made from
  DSC_8431: 'wyoming-20250809-026', // DSC_8431, Jack's export, November 29: a rider and the horses at a halt, August 9
} as const;
type Frame = keyof typeof PHOTO;

/** Stand-ins (not Jack's own export of his edit), with their kind: what to swap when his exports arrive. */
export const STAND_INS: Readonly<Partial<Record<Frame, 'lr-preview' | 'camera' | 'from-tif'>>> = {
  DSC_8408: 'lr-preview',
  DSC_8454: 'lr-preview',
  DSC_8056: 'lr-preview',
  DSC_8152: 'lr-preview',
  DSC_8680: 'camera',
  DSC_8104: 'camera',
  newflowersfield2: 'from-tif',
  JacksonPixelStretch: 'from-tif',
};

/** The room's cover (the homepage reads it) and its opener: the river bend, the photograph the island's Enter cuts to
 *  (Jack, October 9). */
export const COVER = PHOTO.IMG_2375;
export const OPENER = PHOTO.IMG_2375;

/** The named slots (see the head of this file). */
export const SLOTS = {
  opener: 'opener',
  cast: 'cast',
  caterpillar: 'caterpillar',
  openRide: 'open-ride',
  breathA: 'breath-a',
  breathB: 'breath-b',
  openFire: 'open-fire',
  foot: 'foot',
  /** the range through the ranch gate, drawn (_GatePen.astro): under the gate's photograph, October 29, 2026 */
  gatePen: 'gate-pen',
} as const;

/** The open stretches' heights, in window heights. */
export const OPEN: Readonly<Record<string, number>> = {
  [SLOTS.openRide]: 1.1,
  [SLOTS.breathA]: 0.45,
  [SLOTS.breathB]: 0.45,
  [SLOTS.openFire]: 1.2,
  [SLOTS.foot]: 1,
};
/** The ride's title, standing in the scene in its opening. Jack's words (2026-10-19, the wording page) */
export const RIDE_TITLE = 'The ride';

/**
 * THE ROWS, one line each, top to bottom. To change them:
 * - a frame at the full width of the column:  full('IMG_xxxx')
 * - frames side by side at one height:        row('DSC_xxxx', 'DSC_yyyy')   (two to five)
 * - a named slot:                             slot(SLOTS.x)
 * - move a line to reorder (within a part, or into another part's list).
 */
const full = (f: Frame): RoomItem => ({ kind: 'photo', id: PHOTO[f] });
const row = (...fs: Frame[]): RoomItem => ({ kind: 'row', cells: fs.map((f) => ({ id: PHOTO[f] })) });
const slot = (name: string): RoomItem => ({ kind: 'slot', name });

// The opener is not a row: his photograph stands over the window (a figure carrying its id, in the slot), and the
// slot's block is the first screen of the page, bare ground once the camera has come down.
const OPENING: RoomItem[] = [slot(SLOTS.opener)];

// The order Jack asked for on his first look (October 5, evening): "Pointing the way" full width, the grove larger
// (two to its row), the caterpillar toy above its photograph, the cast's slot above the fishing row.
// October 9: the wrangler leads the ride at full width (Jack's pick as the strongest photograph of the set), then its rows as they were.
const RIDE: RoomItem[] = [
  slot(SLOTS.openRide),
  full('DSC_8633'),
  full('IMG_3241'),
  row('DSC_8408', 'newflowersfield2'),
  slot(SLOTS.breathA),
  full('JacksonPixelStretch'),
  row('DSC_8470', 'DSC_8680'),
  full('IMG_3236'),
  row('IMG_3278', 'DSC_8574'), // the horse: the cut-out, and the frame it was cut from, as two photographs
  full('DSC_8431'), // added November 29: black and white, as his edit of the horse's whole frame above it
  slot(SLOTS.breathB),
  row('DSC_8551', 'DSC_8630'),
  row('DSC_8454', 'DSC_8462'),
  full('DSC_8475'), // added November 29: the range from the valley floor, before the ranch gate
  // the grove keeps two to its row (Jack, October 5) beside the gate now that the lone tree is cut (his mark of
  // November 9, applied November 27); the four riders close the ride at full width
  row('IMG_3309', 'IMG_2360'),
  full('DSC_8440'),
  slot(SLOTS.gatePen),
  row('DSC_8047', 'DSC_8028', 'DSC_8050', 'DSC_8056'),
];

// (the bend photograph, IMG_2375, is the opener)
const WATER: RoomItem[] = [
  // the wrangler beside his portrait (DSC_8259, added November 27); Jack's edit of DSC_8305 is 2.35:1, which beside
  // DSC_8188 would be 284 px tall at 1440, so the range over the river goes full width after the bluff and the meadow
  row('DSC_8263', 'DSC_8259'),
  row('IMG_2383', 'DSC_8188'),
  full('DSC_8305'),
  slot(SLOTS.cast),
  row('jacksonlakefishing2', 'DSC_8152'),
  slot(SLOTS.caterpillar),
  full('IMG_3248'),
  row('busybee', 'DSC_8104'),
];

const FIRE: RoomItem[] = [
  slot(SLOTS.openFire),
  row('DSC_8480', 'DSC_8483'),
  row('DSC_8487', 'DSC_8490'),
  row('IMG_2384', 'IMG_2405'),
  row('IMG_2385', 'IMG_2386'),
  slot(SLOTS.foot),
];

/**
 * THE GROUND, October 9: one ground under the whole page, the island's, drawn by lab/_wyoming-room.ts (_page.ts mounts
 * it). Every part is declared 'light' only so the shell gives the rail its instrument slot and the viewer its day
 * ground; the shell's flat colour is not seen (_Wyoming.astro makes the room transparent) and there is no dusk: the
 * evening and the fire are not built, and #fire stands on the daylight sage for now. DUSK and DUSK_GROUND below are
 * the old page's, unreferenced.
 *
 * (The old page's note:) The grounds. The opener, #ride and #water are pale (the room's day ground, _day-ground.ts), and beside and between
 * the photographs that ground takes, softly, the colours of the photographs in view (_ground-field.ts); #fire is the
 * evening, on one dark warm ground. The room ends at #fire's last row.
 *
 * The day ends slowly (Jack, October 5, night: the change of ground came too fast, reading almost as a cut from light to dark). The change of ground is spread over nearly two screens of
 * scroll with photographs on screen throughout (ground.ts Dusk): it begins as the bee's row comes up the window (its
 * top at the window's foot) and is complete as the second row of #fire arrives at the window's
 * foot, before the drawn fire between them stands in the middle of the window. Between them, a short bare gap. The
 * lightness falls evenly with scroll (OKLab L linear, eased in and out at the ends), from the field's own colour where it
 * begins (DUSK.start); the colour goes the way his own
 * evening photographs go, sampled from the eight fire and kitchen frames by lightness band (their mean at L 0.74 is
 * h 88 C 0.016, at 0.55 h 81 C 0.019, at 0.35 h 85 C 0.014, at 0.25 h 79 C 0.008; the guitars' and songs' darks h 73
 * to 80 C 0.024): the pale ground, a warm grey, an olive-brown dusk, a deep brown, then the dark warm ground under the
 * fire frames. The rail's inks are computed from the ground and switch once (ground.ts inksOn).
 */
export { DAY_GROUND };
/** The bare gap between the bee's row and #fire, vh. */
export const FIRE_GAP_VH = 24;
/** The evening's dark ground: the fire frames' darks, warm. */
export const DUSK_GROUND: Oklch = { l: 0.2, c: 0.016, h: 72 };
export const DUSK: RoomDusk = {
  from: { sel: `#water figure[data-photo="${PHOTO.busybee}"]`, at: 1 },
  to: { sel: `#fire figure[data-photo="${PHOTO.DSC_8487}"]`, at: 1 },
  // the living ground's colour on screen as the change begins (_ground-field.ts; measured October 5 at 2000 x 1200,
  // the margins and rail beside the caterpillar and the bee: OKLab L 0.862 to 0.882, mean 0.872, C 0.015, h 113): the
  // field covers the whole window there, so the ground moves to it unseen and the change starts from what is shown
  start: { l: 0.872, c: 0.015, h: 112 },
  path: [
    { l: 0.76, c: 0.018, h: 88 }, // a warm grey
    { l: 0.58, c: 0.024, h: 81 }, // the olive-brown dusk
    { l: 0.38, c: 0.022, h: 75 }, // a deep brown
    DUSK_GROUND,
  ],
};

/**
 * The chapter card (components/room/ChapterRail.astro), shown from the room's arrival as in the other rooms: the room's
 * three parts, the river, the ride and the fire, each from its section's top. The ride's name is its title in the
 * scene (RIDE_TITLE); the river's and the fire's follow it. A click on the first screen is the visitor's first
 * scroll: the move plays with the page held, and the glide goes on from where the move lets the page go
 * (lab/_wyoming-room.ts, the card's ask).
 *  - The river: from #water's top, the first row of the water under the bend.
 *  - The ride: from #ride's top, the open stretch of sage with its title.
 *  - The fire: from #fire's top, the open stretch with the fire in its clearing.
 */
export const CHAPTERS = [
  { id: 'river', label: 'The river', anchor: '#water' },
  { id: 'ride', label: RIDE_TITLE, anchor: '#ride' },
  { id: 'fire', label: 'The fire', anchor: '#fire' },
];

/** The parts in order: anchor id, ground, rows. */
export function wyomingLayout(): RoomSection[] {
  return [
    { id: 'opener', ground: 'light', items: OPENING },
    { id: 'water', ground: 'light', items: WATER },
    { id: 'ride', ground: 'light', items: RIDE },
    { id: 'fire', ground: 'light', items: FIRE },
    // (declared light as the others are: no gap or change of ground from the shell; its own ground is _Colophon.astro's)
    { id: 'colophon', ground: 'light', items: [slot('colophon')] },
  ];
}

const photoOf = (id: string): Photo => {
  const p = content.photos.find((x) => x.id === id);
  if (!p) throw new Error(`wyoming: no photo ${id} in the content set`);
  return p;
};

/** Every photograph the page shows (the opener and the rows'). */
export const SHOWN: readonly string[] = Object.values(PHOTO);

/**
 * The photo records the room draws from: only its own. The trip holds other rows (the first version's frames,
 * and two older rows whose titles carry the ranch's name); they never reach this page.
 */
export function roomPhotos(): Photo[] {
  return SHOWN.map(photoOf);
}

/** The trip as this page shows it: the content set's record without its name (which carries the ranch's name). */
export function roomTrips(): Trip[] {
  return content.trips.map((t) => (t.id === TRIP ? { ...t, name: TITLE } : t));
}

/** The room's dates, from the trip table (pipeline/config/trips.json): 8 to 13 August 2025. */
export const DATES: string = visitDates(roomTrips().find((t) => t.id === TRIP)!);

/** How this room says the camera's clock was set right (the camera read UTC+1; local time is seven hours earlier). */
export const CAMERA_CLOCK = 'camera clock, corrected from phone metadata';

export function wyomingRoom(): RoomConfig {
  return {
    id: 'wyoming',
    title: TITLE,
    trips: [TRIP],
    ambient: 'palette-live',
    captionMinShare: 0.25,
    map: 'blank',
    cameraClockNote: CAMERA_CLOCK,
    dayGround: DAY_GROUND,
    night: { maxL: 0.2, maxC: 0.04 },
    layout: wyomingLayout(),
  };
}
