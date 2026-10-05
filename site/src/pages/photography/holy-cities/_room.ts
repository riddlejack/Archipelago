// The Holy Cities room (brief: docs/photography-run/rooms/holy-cities.md, October 3, 2026). Data only: the
// photographs by id, the parts and rows in the brief's order, and where the brief puts the named slots. Titles and
// places in content.json are the room thread's working words, to be flagged to Jack.
//
// Slots (the brief's names; nothing is mounted in them until Jack approves stills):
//   door    between the Church of the Holy Sepulchre and the Western Wall
//   square  after the Palm Sunday rows
//   dome    after the dome rows (after the photographs, never before)
//   climb   after the dome rows too: the track of the climb between the two shells (_climb.ts)
//   duomo   after the Florence rows
//   ending  after Elsewhere's rows: the track of the room's ending, with the link to the next room (_colour.ts)
// The street (_street.ts): its way in and title are the #street section (`street-way`); a band of open ground in
// the Old City and in Florence (BANDS); a stretch of open ground at the head of Rome, Florence and Vienna, where the
// surface changes (OPEN_BEFORE).
// 21 April has no slot for anything drawn of its own; its ground is the dome's light, stopped (decision 3).
// A passage opens its section (PASSAGES): `lights`, the lights going down from the opener into the Holy Sepulchre,
// is the whole of the #jerusalem section; its title says that section's label and the Holy Sepulchre's.
//
// The page (index.astro, _HolyCities.astro) is built on holyCitiesRoom() at the end of this file, which turns ROWS
// into the room's sections: one section per anchor, in the brief's order.
import type { RoomConfig, RoomItem, RoomSection } from '../../../components/room/room';
import type { Oklch } from '../../../lib/ambient';

export const TITLE = 'Holy Cities';

export const PHOTO = {
  // opener
  domeFromBelow: 'rome-first-20250414-001', // IMG_1763, the finished JPEG
  // Jerusalem: Church of the Holy Sepulchre
  candles: 'jerusalem-20250208-002', // DSC_7346
  goldWindow: 'jerusalem-20250207-009', // DSC_7209-Enhanced-NR
  tealScarf: 'jerusalem-20250207-008', // DSC_7198-Enhanced-NR
  priest: 'jerusalem-20250207-007', // DSC_7192
  candleProcession: 'jerusalem-20250208-004', // DSC_7419
  // Jerusalem: the Western Wall
  soldier: 'jerusalem-20250207-004', // DSC_7157
  prayerShawl: 'jerusalem-20250209-004', // DSC_7556
  threeMen: 'jerusalem-20250207-003', // DSC_7140
  handOnWall: 'jerusalem-20250207-002', // DSC_7030
  manOnPhone: 'jerusalem-20250207-005', // DSC_7173
  // Rome and the Vatican: Palm Sunday, 13 April
  cardinals: 'rome-first-20250413-007', // DSC_6992, camera JPEG
  facade: 'rome-first-20250413-001', // DSC_6834, camera JPEG
  foldingPalm: 'rome-first-20250413-002', // DSC_6838, camera JPEG
  cameraman: 'rome-first-20250413-003', // DSC_6917, camera JPEG
  throughPalms: 'rome-first-20250413-005', // DSC_6943, camera JPEG
  crowdWithPalms: 'rome-first-20250413-006', // DSC_6944, camera JPEG
  redStoles: 'rome-first-20250413-004', // DSC_6925, the full frame
  popeFrancis: 'rome-first-20250413-008', // DSC_7038-2, the full frame
  squareFull: 'rome-first-20250413-009', // DSC_7086, camera JPEG
  oliveBranches: 'rome-first-20250413-010', // DSC_7093, the first copy (8A1E8250)
  // Rome and the Vatican: the dome, 14 April
  insideDome: 'rome-first-20250414-002', // DSC_7143, camera JPEG
  squareFromTop: 'rome-first-20250414-004', // DSC_7159, camera JPEG
  romeFromTop: 'rome-first-20250414-003', // DSC_7158, camera JPEG
  porticoCeiling: 'rome-first-20250414-005', // IMG_1765, the phone's DNG read in place (its own rendering)
  domeFromGardens: 'rome-first-20250414-006', // DSC_7194, camera JPEG
  museumStair: 'rome-first-20250414-007', // DSC_7201, camera JPEG
  // Rome and the Vatican: 21 April
  queue: 'rome-second-20250421-001', // DSC_7205, camera JPEG
  nunsLeft: 'rome-second-20250421-002', // DSC_7216, camera JPEG
  nunsRight: 'rome-second-20250421-003', // DSC_7217, camera JPEG
  bronzeDoor: 'rome-second-20250421-004', // DSC_7219, camera JPEG
  altarRelief: 'rome-second-20250421-005', // DSC_7229, camera JPEG; place "the Vatican" only
  // Florence: the Duomo, 15 February
  coupleInCage: 'florence-20250215-005', // DSC_7682
  domeFromAcross: 'florence-20250215-003', // DSC_7666
  lantern: 'florence-20250215-004', // DSC_7672
  flank: 'florence-20250215-006', // DSC_7703 (place "Florence": looks taken from the ground; Jack placed three frames on the bell tower)
  duomoFacade: 'florence-20250215-007', // DSC_7715 (place "Florence", the same reason)
  // The street: Jerusalem, the Old City
  twoMenAtStall: 'jerusalem-20250207-001', // DSC_6951
  heartOfRoses: 'jerusalem-20250207-006', // DSC_7175
  greenCart: 'jerusalem-20250207-010', // DSC_7230
  marketChildren: 'jerusalem-20250208-003', // DSC_7397, Jack asked permission (choices page, October 3, 2026)
  breadSeller: 'jerusalem-20250208-005', // DSC_7426
  outOfGate: 'jerusalem-20250209-001', // DSC_7524
  tealRobe: 'jerusalem-20250208-001', // DSC_7341
  handsRaised: 'jerusalem-20250209-002', // DSC_7537
  blueScarf: 'jerusalem-20250209-003', // DSC_7538
  policeman: 'jerusalem-20250209-005', // DSC_7572-Enhanced-NR
  // The street: Rome, 13 April
  bridgeAtDusk: 'rome-first-20250413-012', // DSC_7117, camera JPEG
  doorways: 'rome-first-20250413-011', // DSC_7104, camera JPEG; place "Rome" only
  // The street: Florence, 15 to 17 February
  twoMenOnGrass: 'florence-20250216-002', // DSC_7822
  redCap: 'florence-20250215-001', // DSC_7593
  accordion: 'florence-20250215-002', // DSC_7619-2
  riverWall: 'florence-20250216-001', // DSC_7755
  weddingCouple: 'florence-20250217-001', // image (4)
  // The street: Vienna
  nunAtBelvedere: 'vienna-20250331-001', // IMG_3393, the finished TIF (not DSC_4672)
  busker: 'vienna-20250203-001', // DSC_6727
  // Elsewhere
  palmaCathedral: 'mallorca-20250407-001', // DSC_6721, camera JPEG
  sagradaNave: 'barcelona-20250310-002', // IMG_1223
  sagradaLight: 'barcelona-20250310-001', // IMG_1191, upright as a browser shows the file
  brusselsSteps: 'brussels-20250124-001', // DSC_6267, the Lightroom edit (412B4247), not the camera copy
  georgiaCliffChurch: 'georgia-20250330-001', // IMG_1510
} as const satisfies Readonly<Record<string, string>>;

export type PhotoName = keyof typeof PHOTO;

/** The room's cover and opener: the dome of St Peter's from below. */
export const COVER = PHOTO.domeFromBelow;

// Photographs the page leaves out until Jack rules: the bread seller may be a minor (asked October 4, 2026).
export const HOLD: readonly PhotoName[] = ['breadSeller'];

/**
 * Shown through the camera's own JPEG (the NEFs) or the phone's own rendering (the DNG) until Jack's edit lands
 * (Jack agreed on the choices page, October 3, 2026). The brief's RAW marks, all 21.
 */
export const STAND_INS: readonly string[] = [
  PHOTO.cardinals,
  PHOTO.facade,
  PHOTO.foldingPalm,
  PHOTO.cameraman,
  PHOTO.throughPalms,
  PHOTO.crowdWithPalms,
  PHOTO.squareFull,
  PHOTO.insideDome,
  PHOTO.squareFromTop,
  PHOTO.romeFromTop,
  PHOTO.porticoCeiling,
  PHOTO.domeFromGardens,
  PHOTO.museumStair,
  PHOTO.queue,
  PHOTO.nunsLeft,
  PHOTO.nunsRight,
  PHOTO.bronzeDoor,
  PHOTO.altarRelief,
  PHOTO.bridgeAtDusk,
  PHOTO.doorways,
  PHOTO.palmaCathedral,
];

/** A run of rows under one anchor. Each row reads left to right, edge to edge at one height. */
export interface RowGroup {
  anchor: string;
  /** The brief's name for the part or section. */
  heading: string;
  /** The label the brief puts over it, word for word; null where the brief gives none. */
  label: string | null;
  rows: readonly (readonly PhotoName[])[];
}

export interface Part extends RowGroup {
  sections: readonly RowGroup[];
}

/** The brief's parts in order, each with its sections and rows (a part's own rows come before its sections). */
export const ROWS: readonly Part[] = [
  { anchor: 'opener', heading: 'Opener', label: null, rows: [['domeFromBelow']], sections: [] }, // full screen
  {
    anchor: 'jerusalem',
    heading: 'Jerusalem',
    label: '7 TO 9 FEBRUARY 2025 · JERUSALEM',
    rows: [],
    sections: [
      {
        anchor: 'holy-sepulchre',
        heading: 'Church of the Holy Sepulchre',
        label: null,
        rows: [
          ['candles'], // lead; the section's header, the full height of the screen on the dark ground
          ['goldWindow', 'tealScarf'], // goldWindow: lead, large
          ['priest', 'candleProcession'], // held at 96vh (ROW_MAX_VH), left-aligned, on the section's black
        ],
      },
      // slot `door`
      {
        anchor: 'western-wall',
        heading: 'The Western Wall',
        label: null,
        rows: [
          ['soldier', 'prayerShawl', 'threeMen'], // soldier: lead
          ['handOnWall', 'manOnPhone'],
        ],
      },
    ],
  },
  {
    anchor: 'vatican',
    heading: 'Rome and the Vatican',
    label: null,
    rows: [],
    sections: [
      {
        anchor: 'palm-sunday',
        heading: 'Palm Sunday',
        label: "13 APRIL 2025 · ST PETER'S SQUARE",
        rows: [
          ['cardinals'], // lead, full width
          ['facade', 'foldingPalm'],
          ['cameraman', 'throughPalms', 'crowdWithPalms'],
          ['redStoles', 'popeFrancis'],
          ['squareFull', 'oliveBranches'],
        ],
      },
      // slot `square`
      {
        anchor: 'st-peters-dome',
        heading: 'The dome',
        label: "14 APRIL 2025 · ST PETER'S",
        rows: [
          ['insideDome', 'porticoCeiling'],
          ['squareFromTop'], // alone, at full column width
          ['domeFromGardens', 'romeFromTop', 'museumStair'], // the two talls either side of the wide
        ],
      },
      // slot `dome` (after the photographs, never before)
      {
        anchor: 'april-21',
        heading: '21 April',
        label: '21 APRIL 2025, THE DAY POPE FRANCIS DIED',
        rows: [
          ['queue'], // full width
          ['nunsLeft', 'nunsRight', 'bronzeDoor', 'altarRelief'], // the two nuns frames next to each other
        ],
      },
    ],
  },
  {
    anchor: 'florence',
    heading: 'Florence',
    label: '15 FEBRUARY 2025 · THE DUOMO',
    rows: [
      ['coupleInCage', 'domeFromAcross'], // coupleInCage: lead
      ['lantern', 'flank', 'duomoFacade'],
    ],
    sections: [],
  },
  // slot `duomo`
  {
    anchor: 'street',
    heading: 'The street',
    label: null,
    rows: [],
    sections: [
      {
        anchor: 'old-city',
        heading: 'Jerusalem, the Old City',
        label: null,
        rows: [
          ['twoMenAtStall', 'heartOfRoses'], // twoMenAtStall: lead
          ['greenCart', 'marketChildren', 'breadSeller', 'outOfGate'],
          ['tealRobe', 'handsRaised', 'blueScarf', 'policeman'],
        ],
      },
      { anchor: 'rome-street', heading: 'Rome', label: null, rows: [['bridgeAtDusk', 'doorways']] }, // 13 April
      {
        anchor: 'florence-street',
        heading: 'Florence',
        label: null, // 15 to 17 February
        rows: [
          ['twoMenOnGrass', 'redCap'], // twoMenOnGrass: lead
          ['accordion', 'riverWall', 'weddingCouple'],
        ],
      },
      { anchor: 'vienna', heading: 'Vienna', label: null, rows: [['nunAtBelvedere', 'busker']] },
    ],
  },
  {
    anchor: 'elsewhere',
    heading: 'Elsewhere', // small; churches and other holy sites along the way. Notre-Dame to come.
    label: null,
    rows: [
      ['palmaCathedral', 'sagradaNave'],
      ['sagradaLight', 'brusselsSteps', 'georgiaCliffChurch'],
    ],
    sections: [],
  },
];

// --- the room the page shows ------------------------------------------------------------------------------------

/** The brief's slots and the section each one closes. Empty, of no height, until Jack approves stills. */
export const SLOTS = { door: 'holy-sepulchre', square: 'palm-sunday', dome: 'st-peters-dome', climb: 'st-peters-dome', duomo: 'florence', ending: 'elsewhere' } as const;

/** The note beside a camera frame's time (the brief, "Time and place"): never "confirmed", never "unconfirmed". */
export const CAMERA_CLOCK = 'camera clock, corrected from phone metadata';

/** The trips the room's photographs come from, in the order the room first reaches them. */
const TRIPS = ['rome-first', 'jerusalem', 'rome-second', 'florence', 'vienna', 'mallorca', 'barcelona', 'brussels', 'georgia'];

/** A row's height cap set high enough never to bind: every row spans the photo column, as the brief asks. */
const ROW_SPAN_VH = 1000;

/**
 * The one row held under the window, keyed by its first photograph: the priest beside the candle procession would
 * be 97vh at 2000×1200. At 96vh it stops about 20 px short of the column's right edge, on the Holy Sepulchre's black,
 * left-aligned with the row above (_HolyCities.astro). Every other row is under 96vh at its full width.
 */
const ROW_MAX_VH: Partial<Record<PhotoName, number>> = { priest: 96 };

const held = new Set<PhotoName>(HOLD);

/**
 * A band of the section's ground alone, with no photograph in it, after the row that starts with `after` (the slot
 * is filled in _HolyCities.astro; the scene is _light.ts's): the nave by candlelight between the Holy Sepulchre's rows.
 */
export const BANDS: Readonly<Record<string, readonly { after: PhotoName; name: string }[]>> = {
  'holy-sepulchre': [{ after: 'goldWindow', name: 'nave' }],
  'western-wall': [{ after: 'soldier', name: 'stone' }], // the Wall's stone seen whole between its two rows
  // the square's paving with palms standing in it: after the cardinals, and after the row of three (_palms.ts)
  'palm-sunday': [{ after: 'cardinals', name: 'palms-a' }, { after: 'cameraman', name: 'palms-b' }],
  'st-peters-dome': [{ after: 'insideDome', name: 'drum' }], // the light in the drum seen whole after the first row (_shafts.ts)
  florence: [{ after: 'coupleInCage', name: 'lantern' }], // the lantern seen nearer, between Florence's two rows (_duomo.ts)
  'old-city': [{ after: 'twoMenAtStall', name: 'lane' }], // the lane's paving under its slats of sun, after the first row (_street.ts)
  'florence-street': [{ after: 'twoMenOnGrass', name: 'grass' }], // the grass under the bare trees' shadows, between its two rows
  elsewhere: [{ after: 'palmaCathedral', name: 'floor' }], // the Sagrada Família's coloured light on the floor, between Elsewhere's two rows (_colour.ts)
};
/** A stretch of open ground at the head of a section, before its label: where the street's surface changes on the
 *  way to that place (the slot is filled in _HolyCities.astro; the heights are _street.ts's STREET_GAPS). */
const OPEN_BEFORE: Readonly<Record<string, string>> = { 'rome-street': 'to-rome', 'florence-street': 'to-florence', vienna: 'to-vienna' };
/** A band of the ground alone directly under a section's label: on 21 April, where the dust is seen to stop. */
const BAND_UNDER_LABEL: Readonly<Record<string, string>> = { 'april-21': 'stopped' };
/** A plain gap that closes a section: none now (21 April's still light hands over to Florence's passage, the gap
 *  before #florence). */
const GAP_AFTER: Readonly<Record<string, string>> = {};

/** A group's rows as room items, the held photographs left out (their row closes up): one photograph spans the column. */
function rowItems(rows: RowGroup['rows'], anchor?: string): RoomItem[] {
  const bands = (anchor ? BANDS[anchor] : undefined) ?? [];
  return rows
    .map((r) => r.filter((n) => !held.has(n)))
    .filter((r) => r.length > 0)
    .flatMap((r): RoomItem[] => [
      r.length === 1 ? { kind: 'photo', id: PHOTO[r[0]] } : { kind: 'row', maxVh: ROW_MAX_VH[r[0]] ?? ROW_SPAN_VH, cells: r.map((n) => ({ id: PHOTO[n] })) },
      ...bands.filter((b) => r[0] === b.after).map((b) => ({ kind: 'slot', name: b.name }) as RoomItem),
    ]);
}

/**
 * The ground: black (the candles photograph's own edge; its top, right and bottom rows are 0 0 0) from the top of the
 * page to the end of the Church of the Holy Sepulchre, behind the opener, the labels, the candles and the two rows, so
 * none of those dark photographs stands as a box on another ground. The Western Wall and Palm Sunday are light
 * sections with dark inks (decision 14; LIGHT), the Wall on its sunlit stone (_wall.ts). The door passage is the gap
 * before #western-wall (GAP_VH, with the passage's title in it, the `wall` slot); the room changes its inks once,
 * under the passage's glare (_wall.ts sets the gap's data-swap). A fixed dark colour may not meet a light section
 * (Room.astro), so an empty section of no height, #threshold, stands between: black above it, the live night ground
 * for the length of the passage (never seen: the passage's own picture covers the window). From the dome on, the
 * shared dark ground tinted by the photographs in view. Undo decision 14: empty LIGHT.
 */
const BLACK: Oklch = { l: 0, c: 0, h: 0 };
const ON_BLACK = new Set(['opener', 'jerusalem', 'holy-sepulchre']);
const LIGHT = new Set(['western-wall', 'vatican', 'palm-sunday', 'florence', 'street', 'old-city', 'rome-street', 'florence-street', 'vienna']);
/**
 * The gap before a section, in vh: the door passage out to the Wall is 3.4 screens (_wall.ts's timeline); none before
 * #threshold. Before the dome: the way in from the square, 3.75 screens (_shafts.ts's timeline, SHAFTS_SCREENS), with
 * its title in it (the `shafts` slot); the room changes back to its light inks once, as the dark closes at the door
 * (_shafts.ts sets the gap's data-swap). Before Florence: out of 21 April's still dark at the head of the bell tower's
 * stair to the Duomo, 5 screens (_duomo.ts's timeline, DUOMO_SCREENS), with its title in it (the `duomo-pass` slot);
 * Florence is a light section and the room changes to its dark inks once, as the daylight reaches the rail
 * (_duomo.ts sets the gap's data-swap). The street (_street.ts) is light sections throughout, on a sheet of its own
 * that sets the rail's inks while it is under the rail (light on the river after dusk); there is no gap before it
 * (its way in, the #street section, begins at the foot of Florence's wall). Before Elsewhere: the passage "Coloured
 * light", 3 screens (_colour.ts's timeline, COLOUR_SCREENS), with its title in it (the `colour` slot): a door's edge
 * closes over the street's gravel and the inks turn light once as it crosses the rail (_colour.ts; the room's own
 * ground turns under that scene, where _street.ts sets the gap's data-swap).
 */
const GAP_VH: Record<string, number> = { threshold: 0, 'western-wall': 340, 'st-peters-dome': 375, florence: 500, elsewhere: 300 };
const GAP_SLOT: Record<string, string> = { 'western-wall': 'wall', 'st-peters-dome': 'shafts', florence: 'duomo-pass', elsewhere: 'colour' };
const ground = (id: string): Pick<RoomSection, 'ground' | 'groundColor' | 'gap'> => ({
  ground: LIGHT.has(id) ? 'light' : 'dark',
  ...(ON_BLACK.has(id) ? { groundColor: BLACK } : {}),
  ...(GAP_VH[id] !== undefined ? { gap: { vh: GAP_VH[id], ...(GAP_SLOT[id] ? { slot: GAP_SLOT[id] } : {}) } } : {}),
});

/** The passages that open a section, by its anchor (the slot is filled in _HolyCities.astro; the scene is _light.ts's). */
export const PASSAGES: Readonly<Record<string, string>> = { jerusalem: 'lights', vatican: 'palms', street: 'street-way' };
/** Sections whose label is said by the title of the passage into them: no label is printed; the anchors stay.
 *  (#florence-street's small label is still laid out, so nothing below it moves, but is not shown: the dated line in
 *  the open ground before it, "Back to February: Florence, 15 to 17 February 2025", already names the place, and the
 *  label beside it said it twice. The rule is _HolyCities.astro's.) */
const TITLED_BY_PASSAGE = new Set(['jerusalem', 'holy-sepulchre', 'western-wall', 'vatican', 'palm-sunday', 'st-peters-dome', 'florence', 'street']);
const passageBefore = (anchor: string): RoomItem[] => (PASSAGES[anchor] ? [{ kind: 'slot', name: PASSAGES[anchor] }] : []);

const openBefore = (anchor: string): RoomItem[] => (OPEN_BEFORE[anchor] ? [{ kind: 'slot', name: OPEN_BEFORE[anchor] }] : []);
const under = (anchor: string): RoomItem[] => (BAND_UNDER_LABEL[anchor] ? [{ kind: 'slot', name: BAND_UNDER_LABEL[anchor] }] : []);
const closing = (anchor: string): RoomItem[] => (GAP_AFTER[anchor] ? [{ kind: 'slot', name: GAP_AFTER[anchor] }] : []);

const slotsAfter = (anchor: string): RoomItem[] =>
  Object.entries(SLOTS)
    .filter(([, a]) => a === anchor)
    .map(([name]): RoomItem => ({ kind: 'slot', name }));

/**
 * One section per anchor, in the brief's order, on the dark ground (black to the end of the Holy Sepulchre). A part
 * takes its label (the brief's, else its name) as the section's divider; a section inside a part takes its own as a
 * sub-label; a part with no rows of its own is its divider alone, directly over its first section's. The slots close
 * their sections; the colophon ends the room.
 */
export function holyCitiesLayout(): RoomSection[] {
  const out: RoomSection[] = [];
  for (const part of ROWS) {
    if (part.anchor === 'opener') {
      out.push({ id: part.anchor, ...ground(part.anchor), items: rowItems(part.rows) });
      continue;
    }
    const said = (g: RowGroup) => TITLED_BY_PASSAGE.has(g.anchor);
    out.push({ id: part.anchor, ...(said(part) ? {} : { label: part.label ?? part.heading }), ...ground(part.anchor), items: [...passageBefore(part.anchor), ...rowItems(part.rows, part.anchor), ...slotsAfter(part.anchor)] });
    for (const sec of part.sections) {
      // the empty section between the black of the Holy Sepulchre and the light of the Wall (see `ground` above)
      if (sec.anchor === 'western-wall') out.push({ id: 'threshold', ...ground('threshold'), items: [] });
      out.push({ id: sec.anchor, ...ground(sec.anchor), items: [...openBefore(sec.anchor), ...(said(sec) ? [] : [{ kind: 'label', text: sec.label ?? sec.heading } as RoomItem]), ...under(sec.anchor), ...rowItems(sec.rows, sec.anchor), ...slotsAfter(sec.anchor), ...closing(sec.anchor)] });
    }
  }
  out.push({ id: 'colophon', ...ground('colophon'), items: [{ kind: 'slot', name: 'colophon' }] });
  return out;
}

/** Every photograph the page shows, in page order (the held ones left out). */
export const SHOWN: readonly string[] = ROWS.flatMap((p) => [p, ...p.sections]).flatMap((g) => g.rows.flat().filter((n) => !held.has(n)).map((n) => PHOTO[n]));

export function holyCitiesRoom(): RoomConfig {
  return {
    id: 'holy-cities',
    title: TITLE,
    trips: TRIPS,
    ambient: 'palette-live',
    // The ground stays dark under the photographs (the brief: calm and reverent), held at the Abisko
    // nights' clamps. Black to the end of the Holy Sepulchre (`ground` above); from the Western Wall on it turns with
    // the photographs in view (warm on Palm Sunday, blue-grey in Florence and Rome at dusk).
    night: { maxL: 0.17, maxC: 0.045 },
    // The light sections' ground (the Wall, Palm Sunday): pale warm stone, the colour the Wall's stone pales into at
    // its section's foot (_wall.ts).
    dayGround: { l: 0.885, maxC: 0.028, h: 82 },
    captionClears: true,
    // The rail names a photograph only while at least a quarter of it is on screen; with none, the caption is empty.
    captionMinShare: 0.25,
    map: 'blank',
    cameraClockNote: CAMERA_CLOCK,
    layout: holyCitiesLayout(),
  };
}
