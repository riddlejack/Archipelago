// The Sand to sea room (brief: docs/photography-run/rooms/sand-to-sea.md, October 4, 2026). Data only: the photographs
// by name, the sections and rows, the cover, and the named slots the three generated passages mount in. The opener
// on the night ground; the night sky and the star trail in the gap down to the sand; the desert, the dunes and the
// Atlas on the sand; the greening (with Barcelona's row in its rain) down to the sea; Mallorca and Cinque Terre on
// the sea. The ground itself is _ground.ts; the page is _SandToSea.astro.
//
// Slots (the passages depend on these names and heights; see SLOTS):
//   night-sky   the gap between the opener and the desert: the star-trail story NIGHT_STORY_TOP_VH under the opener,
//               then NIGHT_SKY_VH of open sky under the story (its title moment, the turning stars, the dawn and the
//               dunes down to the sand); the gap is as long as the story makes it (_NightSky.astro, _night-sky*.ts)
//   dunes       in #morocco, straight after DSC_5106: one pinned full-screen scene with its title (DUNES_VH)
//   greening    the gap between the Atlas and Mallorca (GREENING_VH): the drawn passage (_Greening.astro, _greening.ts),
//               the Barcelona row inside it with its label's top at BARCELONA_AT of its height, labelled with its own
//               dates; the anchor #barcelona is the row's label; the passage's title under the row
//   rail: the greening (_Rail.astro), one instrument for the whole room
import type { RoomConfig, RoomItem } from '../../../components/room/room';
import { content, type Photo } from '../../../lib/content';
import clips from './_media/clips.json';

/** Slot heights, in screens of the window (vh) unless named otherwise. */
/** The night sky: the open sky under the star-trail story (the title moment over its first 0.78 of a screen, then
 *  1.57 screens of the turning sky with nothing over it before the desert's first line comes into the window, the dawn
 *  and the dunes; about 4 screens in all with the story), and the story's offset under the opener. */
export const NIGHT_SKY_VH = 255;
export const NIGHT_STORY_TOP_VH = 6;
/** The dunes: the scene comes up from behind the foot of DSC_5106, is held for 0.3 of a screen, then goes up with the
 *  page like anything else on it (October 5; _dunes-field.ts WHOLE and SCREENS; _Dunes.astro checks they agree). */
export const DUNES_VH = 130;
export const GREENING_VH = 450;
/** The Barcelona row's label stands this share of the way down the greening slot: 1.26 screens of 4.5, in the rain
 *  (the passage's PHOTO_ROW_U over its PASSAGE_SCREENS; _Greening.astro checks that they agree). */
export const BARCELONA_AT = 0.28;

export const SLOTS = {
  nightSky: { name: 'night-sky', vh: NIGHT_SKY_VH },
  dunes: { name: 'dunes', vh: DUNES_VH },
  greening: { name: 'greening', vh: GREENING_VH, barcelonaAt: BARCELONA_AT },
} as const;

/**
 * The photographs by name (content ids from docs/photography-run/sheets/frames-sand-to-sea.md). `stand-in`: the
 * camera's own JPEG from the NEF until Jack exports his edit; a new export is a new id, so a swap is this one line.
 */
export const PHOTO = {
  // opener (and the lighthouse story's composite)
  lighthouse: 'mallorca-20250406-013', // LighthouseLongExposure
  // the star trail
  starTrail: 'morocco-20250404-006', // IMG_1617
  // #morocco: the desert
  caravan: 'morocco-20250403-001', // DSC_5099
  camelWoman: 'morocco-20250403-016', // DSC_5098 (prominent)
  d4956: 'morocco-20250403-014', // DSC_4956, stand-in
  d4968: 'morocco-20250403-015', // DSC_4968
  d5173: 'morocco-20250403-004', // DSC_5173
  d5220: 'morocco-20250403-020', // DSC_5220
  i5009: 'morocco-20250403-013', // IMG_5009
  scarf4854: 'morocco-20250403-007', // DSC_4854, stand-in
  scarf4855: 'morocco-20250403-008', // DSC_4855, stand-in
  scarf4860: 'morocco-20250403-009', // DSC_4860, stand-in
  scarf4862: 'morocco-20250403-010', // DSC_4862, stand-in
  scarf4864: 'morocco-20250403-011', // DSC_4864, stand-in
  blueEyes: 'morocco-20250403-019', // blue-eyes-strip_1549px (1,549 px; the full-size export is to come)
  d5104: 'morocco-20250403-017', // DSC_5104
  d5106: 'morocco-20250403-002', // DSC_5106
  // #morocco: the way back over the Atlas
  grass: 'morocco-20250403-018', // DSC_5128, stand-in
  d5832: 'morocco-20250404-004', // DSC_5832, stand-in
  d5826: 'morocco-20250404-003', // DSC_5826, stand-in
  d5801: 'morocco-20250404-001', // DSC_5801, stand-in
  d4842: 'morocco-20250403-006', // DSC_4842, stand-in
  d5861: 'morocco-20250404-005', // DSC_5861, stand-in
  d5820: 'morocco-20250404-002', // DSC_5820, stand-in
  d4811: 'morocco-20250403-005', // DSC_4811, stand-in
  i1597: 'morocco-20250403-012', // IMG_1597
  // #barcelona, inside the greening
  fog: 'barcelona-20250308-001', // DSC_0953, stand-in
  ships: 'barcelona-20250309-001', // DSC_1614, stand-in
  sunCloud: 'barcelona-20250309-002', // DSC_1636, stand-in
  // #mallorca
  village: 'mallorca-20250406-002', // DSC_5918
  d6589: 'mallorca-20250407-002', // DSC_6589, stand-in
  d6641: 'mallorca-20250407-003', // DSC_6641, stand-in
  d6656: 'mallorca-20250407-004', // DSC_6656, stand-in
  d5966: 'mallorca-20250406-004', // DSC_5966, stand-in
  d5958: 'mallorca-20250406-003', // DSC_5958
  d5994: 'mallorca-20250406-005', // DSC_5994
  d6025: 'mallorca-20250406-006', // DSC_6025, stand-in
  d6046: 'mallorca-20250406-007', // DSC_6046, stand-in
  d6232: 'mallorca-20250406-009', // DSC_6232 (archive JPEG for the NEF pick)
  d6255: 'mallorca-20250406-010', // DSC_6255, stand-in
  d5874: 'mallorca-20250405-001', // DSC_5874, stand-in
  d5889: 'mallorca-20250405-002', // DSC_5889 (archive JPEG for the NEF pick)
  d5892: 'mallorca-20250405-003', // DSC_5892, stand-in
  d6302: 'mallorca-20250406-011', // DSC_6302
  // the lighthouse story
  byDay: 'mallorca-20250406-008', // DSC_6059
  tripodDay: 'mallorca-20250405-004', // IMG_1658
  tripodNight: 'mallorca-20250406-018', // IMG_1678
  moonSea: 'mallorca-20250406-017', // DSC_6418, stand-in
  frame1: 'mallorca-20250406-012', // 195211_Untitled-4-2, the lighthouse stack frame 1 of 4
  frame2: 'mallorca-20250406-014', // 195228_Untitled-3-2, frame 2 of 4
  frame3: 'mallorca-20250406-015', // 195245_Untitled-2-2, frame 3 of 4
  frame4: 'mallorca-20250406-016', // 195302_Untitled-6, frame 4 of 4
  // #cinque-terre
  monterosso: 'cinque-terre-20250411-002', // DSC_6749
  d6742: 'cinque-terre-20250411-001', // DSC_6742
  d6768: 'cinque-terre-20250411-003', // DSC_6768, stand-in
  d6817: 'cinque-terre-20250411-008', // DSC_6817, stand-in
  d6795: 'cinque-terre-20250411-006', // DSC_6795, stand-in
  d6802: 'cinque-terre-20250411-007', // DSC_6802, stand-in
  d6785: 'cinque-terre-20250411-005', // DSC_6785
  d6779: 'cinque-terre-20250411-004', // DSC_6779, stand-in
  d6823: 'cinque-terre-20250411-009', // DSC_6823, stand-in
  lastSunset: 'cinque-terre-20250411-010', // DSC_6824, the room's last photograph
} as const;

/** The room's cover and title, for the homepage and the photography index. */
export const COVER = PHOTO.lighthouse;
// (named Arrakis, as in Dune, and moved to /photography/arrakis/ on October 29, 2026, his word; /photography/sand-to-sea/
// forwards there. The code keeps sand-to-sea as the room's id.)
export const TITLE = 'Arrakis';
export const HREF = '/photography/arrakis/';

/** The lighthouse stack's four frames, in the order they were taken (20:52:11 to 20:53:02 by the camera's clock). */
export const STACK_FRAMES = [PHOTO.frame1, PHOTO.frame2, PHOTO.frame3, PHOTO.frame4] as const;

/** The star-trail clip (pipeline/clips.py, entry "sand-to-sea" in pipeline/config/clips.json). */
export const STAR_CLIP = 'sand-to-sea-startrail';
/** Its poster: a frame from late in the clip (the clip's own poster, at 0.5 s, is nearly black). Made with
 *  ffmpeg -ss 13.5 -i _media/sand-to-sea-startrail.mp4 -frames:v 1 -q:v 3 _media/sand-to-sea-startrail.late.jpg */
export const STAR_CLIP_POSTER = 'sand-to-sea-startrail.late.jpg';

/** The worm-walk clip (Jack's phone video from the camp; entry "sand-to-sea-wormwalk" in pipeline/config/clips.json). */
export const WORM_CLIP = 'sand-to-sea-wormwalk';

export function clipAr(id: string): number {
  const c = clips.clips.find((x) => x.id === id);
  if (!c) throw new Error(`no clip ${id} in _media/clips.json`);
  return c.width / c.height;
}

/**
 * THE ROWS, one line each, top to bottom. To change them:
 * - a frame at the full width of the column:  full(PHOTO.x)
 * - frames side by side at one height:        row(PHOTO.x, PHOTO.y)   (two to five)
 * - the blue eyes strip stacked under a frame: { id: PHOTO.x, under: { id: PHOTO.blueEyes } } as a cell
 * - move a line to reorder; a label line starts a group.
 * Changes to the brief's rows, for 2000x1200 and 1440x900 (rows 300 to 1,000 px tall, nothing upscaled):
 * - DSC_5173 · DSC_5220 · IMG_5009: the blue eyes strip (1,549 px) goes under DSC_5173 in that row's first cell, at
 *   622 px wide at 2000 (its own pixels allow about 860), so it is never upscaled; the brief's full-width strip
 *   would show it at half its resolution.
 * - The Atlas: three across of 3:2 frames is 228 px tall at 1440, so two by two: 5832·5826, 5801·4842, 5861·5820.
 * - Mallorca: the brief's rows of three and four are 147 to 275 px tall; all are pairs now, in the brief's order
 *   except DSC_6025 and DSC_6255 (portraits) moved up to complete the green hills and the 5994 rows, and DSC_6302 and
 *   DSC_5892 swapped so each pair holds about 300 px at 1440.
 * - Cinque Terre: DSC_6742 (3:1) has no partner that keeps a row over 300 px, so it is full width; the six 3:2 frames
 *   are pairs, and DSC_6785 (16:9) full width between them.
 */
const full = (id: string): RoomItem => ({ kind: 'photo', id });
const row = (...ids: string[]): RoomItem => ({ kind: 'row', cells: ids.map((id) => ({ id })) });
const label = (text: string): RoomItem => ({ kind: 'label', text });
const slot = (name: string): RoomItem => ({ kind: 'slot', name });

const DESERT: RoomItem[] = [
  // the living sand's words (_Sand.astro): out of the flow, in the sand over the Morocco label
  slot('sand'),
  full(PHOTO.caravan),
  row(PHOTO.camelWoman, PHOTO.d4956, PHOTO.d4968),
  row(PHOTO.d5173, PHOTO.i5009),
  // the five headscarves, and the worm-walk clip as a sixth frame of their size (_WormWalk.astro; Jack, October 5)
  { kind: 'row', cells: [...[PHOTO.scarf4854, PHOTO.scarf4855, PHOTO.scarf4860, PHOTO.scarf4862, PHOTO.scarf4864].map((id) => ({ id })), { slot: 'worm-walk', ar: clipAr(WORM_CLIP) }] },
  // the blue eyes strip leads its row, straight after the headscarves and before the dunes (orchestrator, October 4:
  // about 1,120 px wide at 2000, 0.69 source pixels per device pixel, until Jack's full-size export arrives)
  row(PHOTO.blueEyes, PHOTO.d5220),
  full(PHOTO.d5104),
  full(PHOTO.d5106),
  slot(SLOTS.dunes.name),
];

const ATLAS: RoomItem[] = [
  label('Morocco · the road back from the desert'),
  full(PHOTO.grass),
  row(PHOTO.d5832, PHOTO.d5826),
  row(PHOTO.d5801, PHOTO.d4842),
  row(PHOTO.d5861, PHOTO.d5820),
  row(PHOTO.d4811, PHOTO.i1597),
];

const MALLORCA: RoomItem[] = [
  full(PHOTO.village),
  row(PHOTO.d6589, PHOTO.d6641),
  row(PHOTO.d6656, PHOTO.d6025),
  row(PHOTO.d5966, PHOTO.d5958),
  row(PHOTO.d5994, PHOTO.d6255),
  row(PHOTO.d6046, PHOTO.d6232),
  row(PHOTO.d5874, PHOTO.d6302),
  row(PHOTO.d5889, PHOTO.d5892),
  // the lighthouse story: its words, the day and the spot, the four frames into the composite, the night and the sea
  slot('story-lighthouse'),
  row(PHOTO.byDay, PHOTO.tripodDay),
  slot('stack'),
  row(PHOTO.tripodNight, PHOTO.moonSea),
  slot('story-lighthouse-ledger'),
];

const CINQUE_TERRE: RoomItem[] = [
  full(PHOTO.monterosso),
  full(PHOTO.d6742),
  row(PHOTO.d6768, PHOTO.d6817),
  row(PHOTO.d6795, PHOTO.d6802),
  full(PHOTO.d6785),
  row(PHOTO.d6779, PHOTO.d6823),
  full(PHOTO.lastSunset),
  // the ending (_Sea.astro): one screen of the living sea, the last sunset, with its title
  slot('sea'),
];

/**
 * The photo records the room draws from: the content set, except that the finished star trail (IMG_1617) carries the
 * night the brief takes from Jack's phone GPS instead of its file's time (4 April, 21:30, after he had left the camp:
 * the time of the edit, not of the sky). Shown as a stated date, with no time of day.
 */
export const STAR_NIGHT = 'night of April 3, 2025';
export function roomPhotos(): Photo[] {
  return content.photos.map((p) =>
    p.id === PHOTO.starTrail ? ({ ...p, time: { ...p.time, basis: 'stated-date', date_label: STAR_NIGHT } } as Photo) : p,
  );
}

/** The chapter card (components/room/ChapterRail.astro): the room's four places, and the dune scene in Morocco.
 *  - Morocco: from the section's top, the open sand over its label, after the night sky.
 *  - The dunes: from the dunes slot; a click lands 0.18 of a screen into it, inside the scene's hold (it is whole,
 *    pinned with nothing over it but its words, from the slot's top for WHOLE = 0.3 of a screen, _dunes-field.ts),
 *    so it is whole whether the glide comes down or up (up, the site bar's height is kept clear).
 *  - Barcelona: from the row's label in the greening; a click lands with the label a fifth of a screen down, the pools
 *    of the passage above the row and its wet sand and grass below.
 *  - Mallorca, Cinque Terre: from their sections' labels, landing with the label a twentieth of a screen down rather
 *    than on the window's edge. */
export const CHAPTERS = [
  { id: 'morocco', label: 'Morocco', anchor: '#morocco' },
  { id: 'dunes', label: 'The dunes', anchor: '[data-sts-slot="dunes"]', offset: 0.18 },
  { id: 'barcelona', label: 'Barcelona', anchor: '#barcelona', offset: -0.2 },
  { id: 'mallorca', label: 'Mallorca', anchor: '#mallorca', offset: -0.05 },
  { id: 'cinque-terre', label: 'Cinque Terre', anchor: '#cinque-terre', offset: -0.05 },
];

/** The greening's passage, which the chapter card may stand over (ChapterRail `over`) while Barcelona's label and row
 *  (BARCELONA_BLOCK, _Greening.astro) are in the window: the row stands 1.3 screens into a passage 4.5 screens long,
 *  so no landing on it clears the passage; the rest of the passage, the sand turning to sea, keeps the card away. */
export const GREENING_GAP = '[data-ground-gap]:has(.sts-pass--greening)';
export const BARCELONA_BLOCK = '.sts-bcn';

/** The Barcelona row inside the greening (rendered there by _SandToSea.astro, not a section of its own). */
export const BARCELONA_ROW = [PHOTO.fog, PHOTO.ships, PHOTO.sunCloud] as const;

export function sandToSeaRoom(): RoomConfig {
  return {
    id: 'sand-to-sea',
    title: TITLE,
    trips: ['morocco', 'barcelona', 'mallorca', 'cinque-terre'],
    ambient: 'palette-live',
    // The sand: its hue from the sand of DSC_5104 and DSC_5106 (their warm swatches, oklch 0.71 0.10 72), pale.
    dayGround: { l: 0.865, maxC: 0.05, h: 72 },
    night: { maxL: 0.24, maxC: 0.06 },
    captionMinShare: 0.25,
    map: 'blank',
    cameraClockNote: 'camera clock corrected, unconfirmed',
    layout: [
      { id: 'opener', ground: 'dark', items: [full(PHOTO.lighthouse)] },
      {
        id: 'morocco',
        label: 'Morocco · April 3 and 4, 2025',
        ground: 'light',
        gap: { slot: SLOTS.nightSky.name },
        items: [...DESERT, ...ATLAS],
      },
      {
        id: 'mallorca',
        label: 'Mallorca · April 5 to 7, 2025',
        ground: 'dark',
        gap: { slot: SLOTS.greening.name },
        items: MALLORCA,
      },
      { id: 'cinque-terre', label: 'Cinque Terre · April 11, 2025', ground: 'dark', items: CINQUE_TERRE },
      { id: 'colophon', ground: 'dark', items: [slot('colophon')] },
    ],
  };
}
