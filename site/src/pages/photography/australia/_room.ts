// The Australia room (brief: docs/photography-run/rooms/australia.md, direction approved by Jack on October 1,
// 2026). Data only: the photos by id, the rows, the grounds, the named slots where the later stages mount their
// generated layers, and each photograph's exposure value. The opener on the sand ground; the library on black
// (a cut, no gap); the water passage onto the sand of the coast; the fog passage into the mountains' dark.
//
// Slots (the later stages depend on these names and heights; see SLOTS):
//   library-plan  a full-screen passage at the head of the library section
//   water         inside the 250vh gap between the library and the coast
//   gull          a strip in the SAND group, above its first row
//   gull-cameo    a strip of the same height in THE CLIFFTOP group, above its last row (the gull turns up there once)
//   fog           inside the 130vh gap between the coast and the mountains
//   valley        a band at the head of the mountains section
//   ending        a full screen at the foot of the mountains section, after its last photograph (the room's last beat)
//   rail: map, plan, chart, profile (one instrument per section, the map on the opener, in the rail under the caption; _Rail.astro)
import type { RoomConfig, RoomItem } from '../../../components/room/room';
import { content, type Photo } from '../../../lib/content';
import registration from '../../../atmosphere/records/generated/australia/registration.json';
// The water passage's height in screens: the gap the sea fills is exactly that tall, so the two never disagree.
import { SEA_SCREENS } from '../../lab/_australia-water';

export const PHOTO = {
  // opener
  apostles: 'australia-20260317-003', // Untitled-27
  // library
  libraryFold: 'australia-20260316-002', // biglibraryshot_plus_glow-Edit-Edit, the four-fold of Untitled-32
  libraryFull: 'australia-20260316-007', // Untitled-6.png, the room full, as shot
  lone: 'australia-20260316-001', // Untitled-32, the lone reader from above
  greenLamps: 'australia-20260316-005', // Untitled-37
  sleeperFull: 'australia-20260316-008', // Untitled-7.png, as shot
  sleeper: 'australia-20260316-003', // Untitled-30, the one sleeper
  sleeperFold: 'australia-20260316-004', // lonelylibraryexpanded copy-2-Edit-Edit
  // coast: SAND
  gull: 'australia-20260317-001', // Untitled-29
  tracks: 'australia-20260320-002', // 12apostlesbirdtracksinsand
  kneeling: 'australia-20260317-022', // IMG_0860
  beach: 'australia-20260317-002', // Untitled-28
  pinkSand: 'australia-20260317-017', // Untitled-12
  gullProcess: 'australia-20260316-006', // IMG_8252, Jack hunched over the camera at the gull (companion's phone)
  // coast: WATER
  ranksHeadland: 'australia-20260317-006', // Untitled-24
  notch15: 'australia-20260317-014',
  notch16: 'australia-20260317-013',
  notch17: 'australia-20260317-012',
  notch18: 'australia-20260317-011',
  cove: 'australia-20260317-016', // Untitled-13
  twoStacks: 'australia-20260317-009', // Untitled-20
  haze: 'australia-20260317-004', // Untitled-26
  // coast: THE CLIFFTOP
  stacks: 'australia-20260317-008', // Untitled-21
  heathStacks: 'australia-20260317-010', // Untitled-19
  headland: 'australia-20260317-015', // Untitled-14
  lookout: 'australia-20260317-023', // IMG_1268
  shouldersShot: 'australia-20260317-025', // IMG_0934, taking Untitled-20
  coveCliffs: 'australia-20260317-020', // Untitled-35
  heath: 'australia-20260317-026', // DSC_9264, Jack's edit, November 27
  lateLight: 'australia-20260317-021', // Untitled-10
  // mountains
  fog: 'australia-20260320-005',
  rainbow: 'australia-20260320-006',
  falls: 'australia-20260319-001', // Untitled-9
  softRock1: 'australia-20260320-004',
  softRock2: 'australia-20260320-007',
  mainFalls: 'australia-20260320-001', // Untitled-34
  silk: 'australia-20260319-004', // darkupshotwaterfall, Jack's edit, November 29, 16:9 (Untitled-8, the same frame, until then)
  longExposure: 'australia-20260320-003',
  zoomed: 'australia-20260320-008',
  tripod: 'australia-20260319-003', // IMG_4263
} as const;

/** The surf notch in the order that reads as one surge and drawback (17, 15, 16, 18; see the flipbook). */
export const NOTCH_ORDER = [PHOTO.notch17, PHOTO.notch15, PHOTO.notch16, PHOTO.notch18] as const;

/** Slot names and sizes as mounted; the later stages fill them without changing the layout. */
export const SLOTS = {
  libraryPlan: { name: 'library-plan', vh: 100 },
  water: { name: 'water', gapVh: Math.round(SEA_SCREENS * 100) },
  gull: { name: 'gull', px: 160 },
  fog: { name: 'fog', gapVh: 130 },
  valley: { name: 'valley', vh: 200 }, // the arrival scene's spacer (_Valley.astro, SCENE in _mountains-valley.ts)
  ending: { name: 'ending', vh: 100 }, // the room's last beat, the shoes at night (_Ending.astro; ENDING in _mountains-valley.ts)
  rail: ['map', 'plan', 'chart', 'profile'],
} as const;

/** The chapter card (components/room/ChapterRail.astro): the room's three places, each from the start of its section.
 *  The mountains' section opens on the valley scene, whose title only comes up once the fog has wholly gone (a tenth
 *  of a screen in; under reduced motion the still bank's 0.4: clearAt in _mountains-fog.ts) and goes at 0.8 (SCENE in
 *  _mountains-valley.ts): a click lands 0.45 of a screen in, with the title up (and its replay running) either way. */
export const CHAPTERS = [
  { id: 'library', label: 'The library', anchor: '#library' },
  { id: 'coast', label: 'The coast', anchor: '#coast' },
  { id: 'mountains', label: 'The mountains', anchor: '#mountains', offset: 0.45 },
];

/** "How it was taken": a hover on the photograph shows, in the rail, the photograph of it being taken. */
export const HOW = [
  { photo: PHOTO.twoStacks, process: PHOTO.shouldersShot, text: "Taken from a friend's shoulders, 3:26 pm." },
  { photo: PHOTO.gull, process: PHOTO.gullProcess, text: 'Taken hunched over the camera on the sand. A friend photographed me at it.' },
] as const;

const reg = registration as unknown as {
  pairs: Record<string, { registered: boolean; crop: { w: number; h: number }; sizes: { w: number; webp: string }[]; edit_sizes: { w: number; webp: string }[]; why_not: string | null }>;
  flipbooks: Record<string, { crop: { w: number; h: number }; frames: { file: string; sizes: { w: number; h: number; webp: string }[] }[] }>;
};
export const REG = reg;
/** The comparison's aspect: the box both the original and the edit are cut to. */
export const compareAr = (id: string) => reg.pairs[id].crop.w / reg.pairs[id].crop.h;
export const notchAr = reg.flipbooks.notch.crop.w / reg.flipbooks.notch.crop.h;

const photoOf = (id: string): Photo | undefined => content.photos.find((p) => p.id === id);

/** EV at ISO 100 from the EXIF: log2(N²/t) − log2(ISO/100). Null when the file carries no exposure. */
export function ev100(p: Pick<Photo, 'exposure'>): number | null {
  const e = p.exposure;
  const t = Number(e.shutter_s);
  const n = Number(e.aperture);
  const iso = Number(e.iso);
  if (!(t > 0 && n > 0 && iso > 0)) return null;
  return Math.log2((n * n) / t) - Math.log2(iso / 100);
}

/** The sand ground's hue: the pixel-weighted hue of the warm, light swatches of the sand photographs. */
export function sandHue(): number {
  let a = 0;
  let b = 0;
  for (const id of [PHOTO.apostles, PHOTO.tracks, PHOTO.gull, PHOTO.beach, PHOTO.kneeling]) {
    for (const s of photoOf(id)?.palette ?? []) {
      if (!Array.isArray(s.oklch)) continue;
      const [l, c, h] = s.oklch;
      // sand, not the pink of the edits' warmest shadows: warm hues from 50° to 100°
      if (l < 0.55 || h < 50 || h > 100 || c < 0.02) continue;
      a += s.weight * Math.cos((h * Math.PI) / 180);
      b += s.weight * Math.sin((h * Math.PI) / 180);
    }
  }
  return a || b ? ((((Math.atan2(b, a) * 180) / Math.PI) % 360) + 360) % 360 : 70;
}

/**
 * THE COAST GALLERY, one line per row, top to bottom (Jack's review of October 1, 2026: heroes full width, the rest
 * in pairs, so the gallery is denser). To change it:
 * - make a frame full column width: put it on a line of its own as  full(PHOTO.x),
 * - pair frames (or three): put them on one line as  pair(PHOTO.x, PHOTO.y)  (up to four; they share one height),
 * - move a line up or down to reorder; a label line starts a group (Sand, Water, The clifftop).
 * The names are in PHOTO above. The gull's strip stays directly above the gull photograph; the flipbook is a line too.
 */
const full = (id: string): RoomItem => ({ kind: 'photo', id });
const pair = (...ids: string[]): RoomItem => ({ kind: 'row', cells: ids.map((id) => ({ id })) });
const label = (text: string): RoomItem => ({ kind: 'label', text });
const slot = (name: string): RoomItem => ({ kind: 'slot', name });

const COAST_ROWS: RoomItem[] = [
  label('Sand'),
  slot('gull'),
  full(PHOTO.gull),
  pair(PHOTO.kneeling, PHOTO.tracks),
  full(PHOTO.beach),

  label('Water'),
  full(PHOTO.pinkSand),
  // the swell and the haze side by side since Jack cut the other swell frame and the arch (November 29)
  pair(PHOTO.ranksHeadland, PHOTO.haze),
  slot('flipbook'),
  pair(PHOTO.cove, PHOTO.twoStacks),

  label('The clifftop'),
  full(PHOTO.lateLight), // Jack, October 1: among his best photographs, so it leads the clifftop
  full(PHOTO.stacks), // alone since Jack's cut mark of November 9 on the surf (Untitled-25), applied November 27
  pair(PHOTO.heathStacks, PHOTO.headland),
  { kind: 'row', maxVh: 52, cells: [{ id: PHOTO.lookout }, { id: PHOTO.shouldersShot }] }, // the companions, height capped
  slot('gull-cameo'), // the gull's one cameo (_gull.ts): a strip of sand above the last row, before the fog
  pair(PHOTO.coveCliffs, PHOTO.heath),
];

export function australiaRoom(): RoomConfig {
  const pair32 = reg.pairs['library-32'];
  return {
    id: 'australia',
    title: 'Surf', // the room's name (Jack, November 29); the place is Australia
    titleNote: { text: 'Australia', lang: 'en' }, // the place, under the name as the other rooms say theirs
    trips: ['australia'],
    ambient: 'palette-live',
    night: { maxL: 0.19, maxC: 0.05 },
    // Pale warm sand, its hue from the sand photographs (light enough that the day inks hold 4.5:1).
    // Coast stage (October 1, 2026): the water passage's SAND_GROUND, #eddbc5 (oklch 0.900 0.0355 72.9), so the sea's
    // foot hands over to the coast's ground with no seam; the opener shares it. (sandHue() gave the first ground.)
    dayGround: { l: 0.9002, maxC: 0.0355, h: 72.87 },
    captionClears: true,
    map: 'blank',
    layout: [
      { id: 'opener', ground: 'light', items: [{ kind: 'photo', id: PHOTO.apostles }] },
      {
        id: 'library',
        label: 'March 16, 2026 · Melbourne',
        ground: 'dark',
        // The way in (_library-entry.ts): the light falls from the sand to the reading room's black over 70vh.
        gap: { vh: 70, slot: 'library-entry' },
        items: [
          { kind: 'photo', id: PHOTO.libraryFold },
          {
            kind: 'row',
            cells: [pair32.registered ? { slot: 'compare-32', ar: compareAr('library-32') } : { id: PHOTO.libraryFull }, { id: PHOTO.greenLamps }],
          },
          { kind: 'slot', name: 'ledger-library' },
          // Untitled-30 is a mirrored composite reaching past the frame it was made from: it cannot be registered
          // to the original, so the two stand side by side at one height, and the four-fold follows.
          // the edit with its frame as shot behind a toggle (_SleeperPair.astro), beside its four-fold
          { kind: 'row', cells: [{ slot: 'sleeper-pair', ar: photoOf(PHOTO.sleeper)!.width / photoOf(PHOTO.sleeper)!.height }, { id: PHOTO.sleeperFold }] },
          // the reading room drawn, after the photographs; it leads into the water's iris
          { kind: 'slot', name: SLOTS.libraryPlan.name, stays: 'last' },
        ],
      },
      {
        id: 'coast',
        label: 'March 17, 2026 · Great Ocean Road',
        ground: 'light',
        gap: { vh: SLOTS.water.gapVh, slot: SLOTS.water.name },
        follows: 'library', // (the sea opens out of the reading room's plan)
        items: [
          // the coast's lead sentence, on the sand under the divider (_CoastLead.astro)
          { kind: 'slot', name: 'coast-lead' },
          ...COAST_ROWS,
        ],
      },
      {
        id: 'mountains',
        label: 'March 19, 2026 · Blue Mountains',
        ground: 'dark',
        gap: { vh: SLOTS.fog.gapVh, slot: SLOTS.fog.name },
        items: [
          { kind: 'slot', name: SLOTS.valley.name, stays: 'first' }, // (the part's backdrop: _mountains-valley.ts)
          { kind: 'row', cells: [{ id: PHOTO.fog }, { id: PHOTO.rainbow }] },
          { kind: 'row', cells: [{ id: PHOTO.falls }, { id: PHOTO.softRock1 }] },
          // from here on it rained: the water on these photographs wipes off (_mountains.ts), and the rain note in the
          // rail says so and turns it off (_RainNote.astro)
          { kind: 'row', cells: [{ id: PHOTO.softRock2 }, { id: PHOTO.mainFalls }] },
          { kind: 'photo', id: PHOTO.silk },
          // (the exposure band under Untitled-8 is paused, October 2: _Exposure.astro and _mountains-falls*.ts unused)
          // No clean (non-Log) phone clip of the falls is on disk, so the tripod photograph pairs with a long exposure
          // and the closer long exposure is the section's last photograph, at full width.
          { kind: 'row', cells: [{ id: PHOTO.longExposure }, { id: PHOTO.tripod }] },
          { kind: 'photo', id: PHOTO.zoomed },
          // the ending: one screen with no photograph, the valley going to night behind the shoes and Jack's line
          { kind: 'slot', name: SLOTS.ending.name, stays: 'last' },
        ],
      },
      { id: 'colophon', ground: 'dark', items: [{ kind: 'slot', name: 'colophon' }] },
    ],
  };
}
