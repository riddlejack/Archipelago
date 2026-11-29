// The Wyoming room (brief: docs/photography-run/rooms/wyoming.md, October 4, 2026). Data only: the photographs by
// name, the cover and opener, the parts and their rows, and the named slots the generated pieces mount in. The page
// is _Wyoming.astro. Nothing here is approved by Jack: every choice and how to undo it is in
// docs/photography-run/rooms/wyoming-decisions.md.
//
// Slots ([data-slot="<name>"]; _Wyoming.astro fills them, _scene.ts mounts the generated pieces in them):
//   ground             a fixed full-viewport layer behind the whole page: the range's one canvas (not a row)
//   passage-firstlight between the opener and #river: first light on the range, titled
//   caterpillar        after the river rows: the caterpillar's strip
//   passage-afternoon  after the river part, before #ridge: the day turning, untitled
//   passage-stretch    after the ridge part, before #flat: the stretch, titled
//   passage-sundown    the body of #evening: sundown, titled, then the dusk
//   rail-day           the rail's instrument, above the caption (_Rail.astro)
import { visitDates, type RoomConfig, type RoomItem, type RoomSection } from '../../../../components/room/room';
import { content, type Photo, type Trip } from '../../../../lib/content';

export const TITLE = 'Wyoming';
export const HREF = '/photography/wyoming/';
/** The rail's line under the title. The page does not name the ranch (decision 7). */
export const SUBLINE = 'A ranch below the Tetons';
export const TRIP = 'wyoming';

/**
 * The photographs by name (content ids; the frame each is in the comment). `stand-in`: the camera's own JPEG from the
 * NEF (~/Pictures/Lightroom Exports/wyoming/) until Jack exports his edit; a new export is a new id, so a swap is one
 * line here.
 */
export const PHOTO = {
  riders: 'wyoming-20250809-003', // IMG_3241, three riders toward Mount Moran
  riverBend: 'wyoming-20250808-001', // IMG_2375, phone, GPS verified
  wranglerRiver: 'wyoming-20250809-024', // DSC_8263 (IMG_2382, the same frame, until November 29)
  caterpillar: 'wyoming-20250809-005', // IMG_3289 (the cooler grade; IMG_3248 is the warmer one, not ingested)
  riderBluff: 'wyoming-20250809-006', // IMG_2383
  horse: 'wyoming-20250811-002', // IMG_3278, the cut-out on black
  horseFrame: 'wyoming-20250811-028', // DSC_8574, the frame it was cut from (process)
  rays: 'wyoming-20250811-003', // IMG_3236, 2,160 px wide
  wranglerValley: 'wyoming-20250811-004', // IMG_3276
  stretch: 'wyoming-20250811-005', // IMG_3307
  // DSC_8659, stand-in (process). NOT the frame IMG_3307 was made from: that is the camera's shutter count 21,090
  // (DSC_8657, 4:32:12 pm), which is not on this Mac; DSC_8659 is count 21,092, ten seconds later.
  stretchCamera: 'wyoming-20250811-006',
  pointing: 'wyoming-20250811-009', // IMG_3263
  brush: 'wyoming-20250811-011', // IMG_3251
  flat8691: 'wyoming-20250811-010', // DSC_8691, stand-in
  flat8669: 'wyoming-20250811-008', // DSC_8669, stand-in
  flat8667: 'wyoming-20250811-007', // DSC_8667, stand-in
} as const;

/** The room's cover (the homepage and the photography index read COVER, TITLE and HREF) and its opener. */
export const COVER = PHOTO.riders;
export const OPENER = PHOTO.riders;

/** Camera stand-ins, to be swapped for Jack's edits (decision 13). */
export const STAND_INS: readonly string[] = [PHOTO.stretchCamera, PHOTO.flat8691, PHOTO.flat8669, PHOTO.flat8667];

/** The named slots. */
export const SLOTS = {
  ground: 'ground',
  firstLight: 'passage-firstlight',
  caterpillar: 'caterpillar',
  afternoon: 'passage-afternoon',
  stretch: 'passage-stretch',
  sundown: 'passage-sundown',
  railDay: 'rail-day',
} as const;

/**
 * The two stories (_Story.astro). Each is one cell the full width of the column: the finished photograph, with its
 * process frame behind a toggle that names it; then the words under it (a title, a one-line ledger, a draft paragraph).
 * The finished photographs are drawn by the story cells, not as rows, so they are not in the viewer's sequence.
 */
export const STORY = {
  horse: 'story-horse',
  horseWords: 'story-horse-words',
  stretch: 'story-stretch',
  stretchWords: 'story-stretch-words',
} as const;

const photoOf = (id: string): Photo => {
  const p = content.photos.find((x) => x.id === id);
  if (!p) throw new Error(`wyoming: no photo ${id} in the content set`);
  return p;
};

/**
 * THE ROWS, one line each, top to bottom. To change them:
 * - a frame at the full width of the column:  full(PHOTO.x)
 * - frames side by side at one height:        row(PHOTO.x, PHOTO.y)   (two to five)
 * - a named slot (a passage, the toy):        slot(SLOTS.x)
 * - a story's cell and its words:              slot(STORY.x), slot(STORY.xWords)
 * - move a line to reorder; a part's `label` is its small-caps divider.
 */
const full = (id: string): RoomItem => ({ kind: 'photo', id });
const row = (...ids: string[]): RoomItem => ({ kind: 'row', cells: ids.map((id) => ({ id })) });
const slot = (name: string): RoomItem => ({ kind: 'slot', name });

const OPENING: RoomItem[] = [
  full(OPENER),
  slot(SLOTS.firstLight),
];

const RIVER: RoomItem[] = [
  full(PHOTO.riverBend),
  row(PHOTO.wranglerRiver, PHOTO.caterpillar, PHOTO.riderBluff),
  slot(SLOTS.caterpillar),
  slot(SLOTS.afternoon),
];

const RIDGE: RoomItem[] = [
  slot(STORY.horse), // IMG_3278, the cut-out, with DSC_8574 behind its toggle as "the frame"
  slot(STORY.horseWords),
  row(PHOTO.rays, PHOTO.wranglerValley),
  slot(SLOTS.stretch),
];

const FLAT: RoomItem[] = [
  slot(STORY.stretch), // IMG_3307 at the full width, with the camera's frame of the grove behind its toggle
  slot(STORY.stretchWords),
  row(PHOTO.pointing, PHOTO.brush),
  row(PHOTO.flat8691, PHOTO.flat8669, PHOTO.flat8667),
];

const EVENING: RoomItem[] = [
  slot(SLOTS.sundown),
];

/** The parts in order: anchor id, small-caps divider, rows. The colophon follows them. */
export const ROWS: readonly { id: string; label?: string; items: RoomItem[] }[] = [
  { id: 'opener', items: OPENING },
  { id: 'river', label: 'The river · August 8 and 9, 2025', items: RIVER },
  { id: 'ridge', label: 'The ridge · August 11, 2025', items: RIDGE },
  { id: 'flat', label: 'The flat · August 11, 2025', items: FLAT },
  { id: 'evening', label: 'Sundown · August 10, 2025', items: EVENING },
];

/** Every photograph the page shows: the rows', and the stories' four (the two finished and their process frames, which _Story.astro draws). */
export const SHOWN: readonly string[] = Object.values(PHOTO);

/**
 * The photo records the room draws from: only its own sixteen. The trip holds two older selection rows (a bee and a
 * flower field, out of this room) whose titles and place carry the ranch's name; they never reach this page.
 */
export function roomPhotos(): Photo[] {
  return SHOWN.map(photoOf);
}

/**
 * The trip as this page shows it: the content set's record without its name (which carries the ranch's name).
 * The dates are the trip table's (pipeline/config/trips.json).
 */
export function roomTrips(): Trip[] {
  return content.trips.map((t) => (t.id === TRIP ? { ...t, name: TITLE } : t));
}

/**
 * The room's dates, from the trip table: 8 to 13 August 2025. The brief says 8 to 14; the trip record ends on the
 * 13th, the last photograph taken there is from the evening of the 12th, and the phone photographs of the 14th carry
 * UTC-5, not Mountain time. To state other dates, replace this with a string.
 */
export const DATES: string = visitDates(roomTrips().find((t) => t.id === TRIP)!);

/** How this room says the camera's clock was set right (the camera read UTC+1; local time is seven hours earlier). */
export const CAMERA_CLOCK = 'camera clock, corrected from phone metadata';

export function wyomingLayout(): RoomSection[] {
  return [
    ...ROWS.map((p) => ({ id: p.id, label: p.label, ground: 'light' as const, items: p.items })),
    // night at the colophon: the room's own gap before it carries the dusk (components/room/ground.ts)
    { id: 'colophon', ground: 'dark' as const, gap: { vh: 40 }, items: [slot('colophon')] },
  ];
}

export function wyomingRoom(): RoomConfig {
  return {
    id: 'wyoming',
    title: TITLE,
    trips: [TRIP],
    ambient: 'palette-live',
    captionMinShare: 0.25,
    map: 'blank',
    cameraClockNote: CAMERA_CLOCK,
    layout: wyomingLayout(),
  };
}
