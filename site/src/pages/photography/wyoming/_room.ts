// The Wyoming room, second start (October 5, 2026): one gallery of the forty photographs Jack marked on the sort page
// (docs/photography-run/sheets/picks-wyoming.md: 8 prominent, 2 use, 30 use after an edit) on a quiet ground. Data
// only: the photographs by frame, the cover and opener, the parts and their rows, the named slots. The page is
// _Wyoming.astro. The first version (rejected by Jack on October 5) is in _first/ and viewable at /lab/wyoming-first/.
//
// The homepage reads COVER, TITLE and HREF from here (photography/_home/_home.ts); keep those three names.
//
// Slots ([data-slot="<name>"]; empty and zero height unless noted, for drawn pieces mounted later):
//   range        directly under the opener
//   cast         in #water, directly above the fishing row
//   caterpillar  directly above the caterpillar photograph (holds the first version's caterpillar strip, the toy)
//   sparks       the first thing in #fire, on the dusk ground: the fire ring, drawn (lab/_wyoming-fire.ts)
//   horse        the last part: the cut-out on black, with the frame it was cut from behind a toggle (_Horse.astro)
import { visitDates, type RoomConfig, type RoomItem, type RoomSection } from '../../../components/room/room';
import { content, type Photo, type Trip } from '../../../lib/content';
import type { Oklch } from '../../../lib/ambient';
import { DAY_GROUND } from './_day-ground';

export const TITLE = 'Wyoming';
export const HREF = '/photography/wyoming/';
/** The rail's line under the title. The page may name the ranch (Jack approved it, October 5). */
export const SUBLINE = 'Moosehead Ranch, below the Tetons';
export const TRIP = 'wyoming';

/**
 * The forty, by frame (content ids). Titles are drafts (pipeline/config/selection.csv). Kinds of file:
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
  DSC_8551: 'wyoming-20250811-019', // finished (export)
  DSC_8630: 'wyoming-20250811-020', // finished (export)
  DSC_8454: 'wyoming-20250809-017', // lr
  DSC_8462: 'wyoming-20250809-018', // lr
  DSC_8440: 'wyoming-20250809-016', // finished (export)
  DSC_8317: 'wyoming-20250809-013', // lr
  IMG_3309: 'wyoming-20250811-022', // finished; the pixel-stretch portrait
  DSC_8047: 'wyoming-20250808-004', // finished (export)
  DSC_8028: 'wyoming-20250808-003', // finished (export)
  DSC_8050: 'wyoming-20250808-005', // finished (export)
  IMG_2360: 'wyoming-20250808-002', // finished (phone); the gate
  DSC_8056: 'wyoming-20250808-006', // lr
  IMG_2375: 'wyoming-20250808-001', // finished (phone); the river bend
  IMG_2382: 'wyoming-20250809-004', // finished
  IMG_2383: 'wyoming-20250809-006', // finished
  DSC_8305: 'wyoming-20250809-012', // lr
  DSC_8188: 'wyoming-20250809-010', // lr
  jacksonlakefishing2: 'wyoming-20250809-008', // finished (export of his TIF)
  DSC_8152: 'wyoming-20250809-009', // lr
  IMG_3248: 'wyoming-20250809-011', // finished; the caterpillar, the warmer grade Jack marked (the first version used IMG_3289)
  busybee: 'wyoming-20250809-014', // tif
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
  DSC_8574: 'wyoming-20250811-001', // finished; the frame the cut-out was made from
} as const;
type Frame = keyof typeof PHOTO;

/** Stand-ins (not Jack's own export of his edit), with their kind: what to swap when his exports arrive. */
export const STAND_INS: Readonly<Partial<Record<Frame, 'lr-preview' | 'camera' | 'from-tif'>>> = {
  DSC_8408: 'lr-preview',
  DSC_8454: 'lr-preview',
  DSC_8462: 'lr-preview',
  DSC_8317: 'lr-preview',
  DSC_8056: 'lr-preview',
  DSC_8305: 'lr-preview',
  DSC_8188: 'lr-preview',
  DSC_8152: 'lr-preview',
  DSC_8680: 'camera',
  DSC_8104: 'camera',
  newflowersfield2: 'from-tif',
  JacksonPixelStretch: 'from-tif',
  busybee: 'from-tif',
};

/** The room's cover (the homepage reads it) and its opener, Jack's pick as the strongest photograph of the set (October 5). */
export const COVER = PHOTO.DSC_8633;
export const OPENER = PHOTO.DSC_8633;

/** The named slots (see the head of this file). */
export const SLOTS = {
  range: 'range',
  cast: 'cast',
  caterpillar: 'caterpillar',
  sparks: 'sparks',
  horse: 'horse',
} as const;

/** The horse cell's two photographs: the cut-out shown first, the frame behind its toggle; the viewer steps through both last. */
export const HORSE = { cutout: PHOTO.IMG_3278, frame: PHOTO.DSC_8574 } as const;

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

const OPENING: RoomItem[] = [
  full('DSC_8633'),
  slot(SLOTS.range),
];

// The order Jack asked for on his first look (October 5, evening): "Pointing the way" full width, the grove larger
// (two to its row), the caterpillar toy above its photograph, the cast's slot above the fishing row.
const RIDE: RoomItem[] = [
  full('IMG_3241'),
  row('DSC_8408', 'newflowersfield2'),
  full('JacksonPixelStretch'),
  row('DSC_8470', 'DSC_8680'),
  full('IMG_3236'),
  row('DSC_8551', 'DSC_8630'),
  row('DSC_8454', 'DSC_8462'),
  row('DSC_8317', 'IMG_3309'),
  row('IMG_2360', 'DSC_8440'),
  row('DSC_8047', 'DSC_8028', 'DSC_8050', 'DSC_8056'),
];

const WATER: RoomItem[] = [
  full('IMG_2375'),
  row('IMG_2382', 'IMG_2383'),
  row('DSC_8305', 'DSC_8188'),
  slot(SLOTS.cast),
  row('jacksonlakefishing2', 'DSC_8152'),
  slot(SLOTS.caterpillar),
  full('IMG_3248'),
  row('busybee', 'DSC_8104'),
];

const FIRE: RoomItem[] = [
  slot(SLOTS.sparks), // the fire ring, drawn; on the dusk ground, above the evening's photographs
  row('DSC_8480', 'DSC_8483'),
  row('DSC_8487', 'DSC_8490'),
  row('IMG_2384', 'IMG_2405'),
  row('IMG_2385', 'IMG_2386'),
];

const HORSE_PART: RoomItem[] = [
  slot(SLOTS.horse),
];

/**
 * The grounds. The opener, #ride and #water are pale (the room's day ground, _day-ground.ts), and beside and between
 * the photographs that ground takes, softly, the colours of the photographs in view (_ground-field.ts); #fire is
 * dusk, the live ambient of its own photographs held dark; the horse is on the cut-out's own black. Each change of
 * ground is about half a screen.
 */
export { DAY_GROUND };
const HORSE_BLACK: Oklch = { l: 0.07, c: 0.008, h: 276 }; // rgb(1 1 3), the cut-out's corners
const CHANGE_VH = 50;
/** The change into the dusk is shorter: the drawn fire follows it and has the next screen to itself. */
const FIRE_CHANGE_VH = 36;

/** The parts in order: anchor id, ground, rows. */
export function wyomingLayout(): RoomSection[] {
  return [
    { id: 'opener', ground: 'light', items: OPENING },
    { id: 'ride', ground: 'light', items: RIDE },
    { id: 'water', ground: 'light', items: WATER },
    { id: 'fire', ground: 'dark', gap: { vh: FIRE_CHANGE_VH }, items: FIRE },
    { id: 'horse', ground: 'dark', groundColor: HORSE_BLACK, gap: { vh: CHANGE_VH }, items: HORSE_PART },
  ];
}

const photoOf = (id: string): Photo => {
  const p = content.photos.find((x) => x.id === id);
  if (!p) throw new Error(`wyoming: no photo ${id} in the content set`);
  return p;
};

/** Every photograph the page shows (the rows', the opener and the horse cell's two). */
export const SHOWN: readonly string[] = Object.values(PHOTO);

/**
 * The photo records the room draws from: only its own forty. The trip holds other rows (the first version's frames,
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
    viewerAlso: [HORSE.cutout, HORSE.frame],
    layout: wyomingLayout(),
  };
}
