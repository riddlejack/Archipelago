// The Holy Cities room (brief: docs/photography-run/rooms/holy-cities.md, October 3, 2026). Data only: the
// photographs by id, the parts and rows in the brief's order, and where the brief puts the named slots. Titles and
// places in content.json are the room thread's working words, to be flagged to Jack.
//
// The order is by city (Jack, October 9, 2026: Rome first, Florence second, Jerusalem third, Elsewhere last; the cover and
// opener is the façade before Mass, the photograph the island's Enter cuts to; docs/photography-run/rooms/
// holy-cities.kickoff-5.md): the opener, Rome and the Vatican (Palm Sunday, the dome, 21 April, then Rome's street),
// Florence (the Duomo, then its street), Jerusalem (the Holy Sepulchre, the Wall, then the Old City's street, as one
// block), Elsewhere with Vienna. (Until that day Jerusalem came first, under the dome photograph: October 5, 2026,
// docs/photography-run/rooms/REVIEW-2026-10-05.md.) Each city opens with one drawn scene and its title (PASSAGES:
// `palms`, `duomo-pass`, `lights`); the room ends on the `ending` slot after Elsewhere's rows. The photographs of one
// place stand together: no band of scene between rows, no passage inside a city.
// Left out of the page on October 5 and kept in the tree and on their lab pages: the slit out to the Wall, "Inside
// the dome" (_shafts.ts), the climb (_climb.ts), the street's surfaces (_street.ts), "Coloured light" (_colour.ts).
//
// The page (index.astro, _HolyCities.astro) is built on holyCitiesRoom() at the end of this file, which turns ROWS
// into the room's sections: one section per anchor, in this order.
import type { RoomConfig, RoomItem, RoomSection } from '../../../components/room/room';
import type { Oklch } from '../../../lib/ambient';

export const TITLE = 'Psalm'; // the room's name (Jack, November 29; Holy Cities until then)

export const PHOTO = {
  // the dome of St Peter's from below: leads "The dome" (the room's opener until October 9, 2026, and still the old
  // homepage's cover for this room: COVER below)
  domeFromBelow: 'rome-first-20250414-001', // IMG_1763, the finished JPEG
  // Jerusalem: Church of the Holy Sepulchre
  candles: 'jerusalem-20250208-006', // DSC_7346, Jack's edit, November 27
  goldWindow: 'jerusalem-20250207-009', // DSC_7209-Enhanced-NR
  tealScarf: 'jerusalem-20250207-008', // DSC_7198-Enhanced-NR
  priest: 'jerusalem-20250207-012', // redoangrymonkj, Jack's edit, November 27
  candleProcession: 'jerusalem-20250208-004', // DSC_7419
  // Jerusalem: the Western Wall
  soldier: 'jerusalem-20250207-004', // DSC_7157
  prayerShawl: 'jerusalem-20250209-004', // DSC_7556
  threeMen: 'jerusalem-20250207-003', // DSC_7140
  handOnWall: 'jerusalem-20250207-002', // DSC_7030
  manOnPhone: 'jerusalem-20250207-011', // DSC_7173, Jack's edit, November 29
  // Rome and the Vatican: Palm Sunday, 13 April
  cardinals: 'rome-first-20250413-017', // DSC_6994, Jack's edit, November 27 (a frame beside DSC_6992)
  facade: 'rome-first-20250413-001', // DSC_6834, Jack's edit of November 27 in the camera JPEG's frame (4 + 3 edge columns padded): the room's opener (OPENER below), not in Palm Sunday's rows
  foldingPalm: 'rome-first-20250413-013', // DSC_6838, Jack's edit, November 27
  cameraman: 'rome-first-20250413-014', // DSC_6917, Jack's edit, November 27
  throughPalms: 'rome-first-20250413-015', // DSC_6943, Jack's edit, November 27
  crowdWithPalms: 'rome-first-20250413-016', // DSC_6944, Jack's edit, November 29
  redStoles: 'rome-first-20250413-004', // DSC_6925, the full frame
  popeFrancis: 'rome-first-20250413-008', // DSC_7038-2, the full frame
  squareFull: 'rome-first-20250413-009', // DSC_7086, camera JPEG
  oliveBranches: 'rome-first-20250413-018', // DSC_7093, Jack's edit, November 27; the first copy (8A1E8250)
  // Rome and the Vatican: the dome, 14 April
  insideDome: 'rome-first-20250414-002', // DSC_7143, camera JPEG
  squareFromTop: 'rome-first-20250414-004', // DSC_7159, camera JPEG
  romeFromTop: 'rome-first-20250414-003', // DSC_7158, camera JPEG
  domeFromGardens: 'rome-first-20250414-006', // DSC_7194, camera JPEG
  museumStair: 'rome-first-20250414-007', // DSC_7201, camera JPEG
  // Rome and the Vatican: 21 April
  nunsRight: 'rome-second-20250421-003', // DSC_7217, camera JPEG
  bronzeDoor: 'rome-second-20250421-006', // DSC_7219, Jack's edit, November 29, black and white (4:5)
  altarRelief: 'rome-second-20250421-005', // DSC_7229, camera JPEG; place "the Vatican" only
  // Florence: the Duomo, 15 February
  coupleInCage: 'florence-20250215-009', // DSC_7682, Jack's edit, November 27
  domeFromAcross: 'florence-20250215-008', // DSC_7666, Jack's edit, November 29
  lantern: 'florence-20250215-004', // DSC_7672
  flank: 'florence-20250215-006', // DSC_7703 (place "Florence": looks taken from the ground; Jack placed three frames on the bell tower)
  duomoFacade: 'florence-20250215-010', // DSC_7715, Jack's edit, November 29, 4:5 (place "Florence", the same reason)
  // The street: Jerusalem, the Old City
  twoMenAtStall: 'jerusalem-20250207-001', // DSC_6951
  heartOfRoses: 'jerusalem-20250207-006', // DSC_7175
  greenCart: 'jerusalem-20250207-010', // DSC_7230
  marketChildren: 'jerusalem-20250208-003', // DSC_7397, Jack asked permission (choices page, October 3, 2026)
  outOfGate: 'jerusalem-20250209-001', // DSC_7524
  tealRobe: 'jerusalem-20250208-001', // DSC_7341
  handsRaised: 'jerusalem-20250209-002', // DSC_7537
  policeman: 'jerusalem-20250209-005', // DSC_7572-Enhanced-NR
  // The street: Rome, 13 April
  doorways: 'rome-first-20250413-019', // DSC_7104, Jack's edit, November 27; place "Rome" only
  // The street: Florence, 15 to 17 February
  twoMenOnGrass: 'florence-20250216-003', // DSC_7822, Jack's edit, November 27
  redCap: 'florence-20250215-001', // DSC_7593
  accordion: 'florence-20250215-002', // DSC_7619-2
  riverWall: 'florence-20250216-001', // DSC_7755
  weddingCouple: 'florence-20250217-001', // image (4)
  // The street: Vienna
  nunAtBelvedere: 'vienna-20250331-001', // IMG_3393, the finished TIF (not DSC_4672)
  busker: 'vienna-20250203-001', // DSC_6727
  // Elsewhere
  palmaCathedral: 'mallorca-20250407-001', // DSC_6721, camera JPEG
  sagradaNave: 'barcelona-20250310-003', // IMG_1223, Jack's edit, November 29 (3:2)
  sagradaLight: 'barcelona-20250310-001', // IMG_1191, upright as a browser shows the file
  brusselsSteps: 'brussels-20250124-001', // DSC_6267, the Lightroom edit (412B4247), not the camera copy
  georgiaCliffChurch: 'georgia-20250330-001', // IMG_1510
} as const satisfies Readonly<Record<string, string>>;

export type PhotoName = keyof typeof PHOTO;

/** The cover the old /photography/ homepage shows for this room (_home/_home.ts, _stage-covers.ts, with a fit chosen
 *  for it): the dome of St Peter's from below. Not the room's opener since October 9, 2026. */
export const COVER = PHOTO.domeFromBelow;
/** The room's opener: the façade of St Peter's before Mass on Palm Sunday, the photograph the island's Enter cuts to
 *  (site/src/islands/holy-cities/def.ts, descent.photo). */
export const OPENER = PHOTO.facade;

// Photographs the page leaves out until Jack rules: none. (The gallery is laid out at build time, so this is no query
// switch: a name in the list leaves its photograph out.)
export const HOLD: readonly PhotoName[] = [];

/**
 * Shown through the camera's own JPEG (the NEFs) or the phone's own rendering (the DNG) until Jack's edit lands
 * (Jack agreed on the choices page, October 3, 2026). The brief's RAW marks, less those since
 * replaced or cut.
 */
export const STAND_INS: readonly string[] = [
  PHOTO.squareFull,
  PHOTO.insideDome,
  PHOTO.squareFromTop,
  PHOTO.romeFromTop,
  PHOTO.domeFromGardens,
  PHOTO.museumStair,
  PHOTO.nunsRight,
  PHOTO.altarRelief,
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

/** The parts in order, by city, each with its sections and rows (a part's own rows come before its sections). */
export const ROWS: readonly Part[] = [
  { anchor: 'opener', heading: 'Opener', label: null, rows: [['facade']], sections: [] }, // full screen, on Rome's sky
  {
    anchor: 'vatican',
    heading: 'Rome and the Vatican',
    label: null,
    rows: [],
    sections: [
      {
        anchor: 'palm-sunday',
        heading: 'Palm Sunday',
        label: "APRIL 13, 2025 · ST. PETER'S SQUARE",
        rows: [
          ['cardinals'], // lead, full width
          // (the façade stood beside the folding palm until it became the opener: the four upright frames now make
          // one row, half a window high at Jack's; two to a row they would each be taller than the window)
          ['foldingPalm', 'cameraman', 'throughPalms', 'crowdWithPalms'],
          ['redStoles', 'popeFrancis'],
          ['squareFull', 'oliveBranches'],
        ],
      },
      {
        anchor: 'st-peters-dome',
        heading: 'The dome',
        label: "APRIL 14, 2025 · ST. PETER'S",
        rows: [
          ['domeFromBelow'], // lead, full width: the dome from below (Jack's finished file)
          // the portico ceiling left the room (Jack, November 29): the two interiors stand together under the dome, then
          // the square from the top alone at full column width, then the two from outside
          ['insideDome', 'museumStair'],
          ['squareFromTop'],
          ['domeFromGardens', 'romeFromTop'],
        ],
      },
      {
        anchor: 'april-21',
        heading: 'April 21',
        label: 'APRIL 21, 2025, THE DAY POPE FRANCIS DIED',
        rows: [
          ['nunsRight', 'bronzeDoor', 'altarRelief'], // the nuns' second frame left the room (Jack, November 29)
        ],
      },
      { anchor: 'rome-street', heading: 'Rome', label: null, rows: [['doorways']] }, // 13 April (the bridge at dusk left the room: Jack, November 27)
    ],
  },
  {
    anchor: 'florence',
    heading: 'Florence',
    label: 'FEBRUARY 15, 2025 · THE DUOMO',
    rows: [
      ['coupleInCage', 'domeFromAcross'], // coupleInCage: lead
      ['lantern', 'flank', 'duomoFacade'],
    ],
    sections: [
      {
        anchor: 'florence-street',
        heading: 'Florence', // 15 to 17 February
        label: null,
        rows: [
          ['twoMenOnGrass', 'redCap'], // twoMenOnGrass: lead
          ['accordion', 'riverWall', 'weddingCouple'],
        ],
      },
    ],
  },
  {
    anchor: 'jerusalem',
    heading: 'Jerusalem',
    label: 'FEBRUARY 7 TO 9, 2025 · JERUSALEM',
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
      {
        anchor: 'western-wall',
        heading: 'The Western Wall',
        label: null,
        rows: [
          ['soldier', 'prayerShawl', 'threeMen'], // soldier: lead
          ['handOnWall', 'manOnPhone'],
        ],
      },
      {
        anchor: 'old-city',
        heading: 'The Old City',
        label: null,
        rows: [
          ['twoMenAtStall', 'heartOfRoses'], // twoMenAtStall: lead
          // the bread seller and the blue scarf left the room (Jack, November 29)
          ['greenCart', 'marketChildren', 'outOfGate'],
          ['tealRobe', 'handsRaised', 'policeman'],
        ],
      },
    ],
  },
  {
    anchor: 'elsewhere',
    heading: 'Elsewhere', // Vienna, then churches and other holy sites along the way. Notre-Dame to come.
    label: null,
    rows: [
      ['nunAtBelvedere', 'busker'], // Vienna
      ['palmaCathedral', 'sagradaNave'],
      ['sagradaLight', 'brusselsSteps', 'georgiaCliffChurch'],
    ],
    sections: [],
  },
];

// --- the room the page shows ------------------------------------------------------------------------------------

/** The slots that close a section: none now (the room's ending is a section of its own, #ending, after Elsewhere). */
export const SLOTS: Readonly<Record<string, string>> = {};

/** The next room after Holy Cities, for the lab pages; the room itself takes it from lib/next-room.ts (Jack's order, review 9). */
export const NEXT_ROOM_TITLE = 'Sage';
export const NEXT_ROOM_HREF = '/photography/wyoming/';

/** The note beside a camera frame's time (the brief, "Time and place"): never "confirmed", never "unconfirmed". */
export const CAMERA_CLOCK = 'camera clock, corrected from phone metadata';

/** The trips the room's photographs come from, in the order the room first reaches them. */
const TRIPS = ['rome-first', 'rome-second', 'florence', 'jerusalem', 'vienna', 'mallorca', 'barcelona', 'brussels', 'georgia'];

/** A row's height cap set high enough never to bind: every row spans the photo column, as the brief asks. */
const ROW_SPAN_VH = 1000;

/**
 * The one row held under the window, keyed by its first photograph: the priest beside the candle procession. With
 * Jack's 4:5 edit of the priest (November 27) the row is about 89vh at 2000×1200 and spans the column; on a shorter
 * window (1920×975, where it would be 104vh) it is held at 96vh, stops short of the column's right edge on the Holy
 * Sepulchre's black, and stays left-aligned with the row above (_HolyCities.astro).
 */
const ROW_MAX_VH: Partial<Record<PhotoName, number>> = { priest: 96 };

const held = new Set<PhotoName>(HOLD);

/** A group's rows as room items, the held photographs left out (their row closes up): one photograph spans the column. */
function rowItems(rows: RowGroup['rows']): RoomItem[] {
  return rows
    .map((r) => r.filter((n) => !held.has(n)))
    .filter((r) => r.length > 0)
    .map((r): RoomItem => (r.length === 1 ? { kind: 'photo', id: PHOTO[r[0]] } : { kind: 'row', maxVh: ROW_MAX_VH[r[0]] ?? ROW_SPAN_VH, cells: r.map((n) => ({ id: PHOTO[n] })) }));
}

/**
 * The ground. Light, with dark inks, from the top of the page to the foot of Florence: the opener on Rome's own
 * overcast sky of that morning (_rome-shaft.ts paints it from the page's top), then each city's daylight photographs
 * on its own stone (_rome-shaft.ts, _duomo.ts). Dark for Jerusalem's head and the Church of the Holy Sepulchre (the
 * candlelit wall, _candles-ground.ts, covers the room's own dark there from a quarter of a window over #jerusalem);
 * light again from the Western Wall to the foot of the Old City (the same masonry in daylight); dark for Elsewhere,
 * tinted by the photographs in view, and black for the ending, where the candles come back (_candles.ts), and the
 * colophon. Where dark meets light, or the tinted dark meets black, the room puts its own plain gap
 * (components/room/ground.ts). A fixed colour may not follow a light section (Room.astro), so Jerusalem and the Holy
 * Sepulchre, which follow Florence now, are no longer held at black: the wall is painted over all of both.
 */
const BLACK: Oklch = { l: 0, c: 0, h: 0 };
const ON_BLACK = new Set(['ending', 'colophon']);
const LIGHT = new Set(['opener', 'vatican', 'palm-sunday', 'st-peters-dome', 'april-21', 'rome-street', 'florence', 'florence-street', 'western-wall', 'old-city']);
/** The gap before a section where the ground changes, in vh (default 70): shorter where nothing is drawn in it (the
 *  Sepulchre's dark to the Wall's stone; Elsewhere's dark to the ending's black). Florence's into Jerusalem is 78 (it
 *  was Florence's into Elsewhere until October 9, 2026): the foot of the cathedral's wall stands in it, a dado of the
 *  white with the light falling down it and the plinth of the green going into the wall below (_florence-view.ts
 *  footFor; Jack asked for a small gap and a gentler graded passage). The Old City's into Elsewhere
 *  is the room's default, plain: that join is not designed yet. */
const GAP_VH: Record<string, number> = { jerusalem: 78, 'western-wall': 45, ending: 55 };
const ground = (id: string): Pick<RoomSection, 'ground' | 'groundColor' | 'gap'> => ({
  ground: LIGHT.has(id) ? 'light' : 'dark',
  ...(ON_BLACK.has(id) ? { groundColor: BLACK } : {}),
  ...(GAP_VH[id] !== undefined ? { gap: { vh: GAP_VH[id] } } : {}),
});

/** The drawn scene that opens a city, by its part's anchor (the slot is filled in _HolyCities.astro; the scene is _light.ts's). */
export const PASSAGES: Readonly<Record<string, string>> = { vatican: 'palms', florence: 'duomo-pass', jerusalem: 'lights' };
/** Sections whose label is said by the title of the scene that opens them: no label is printed; the anchors stay. */
const TITLED_BY_PASSAGE = new Set(['jerusalem', 'holy-sepulchre', 'vatican', 'palm-sunday', 'florence']);
// (its scene is laid over its own section: the arranging page moves it only with that)
const passageBefore = (anchor: string): RoomItem[] => (PASSAGES[anchor] ? [{ kind: 'slot', name: PASSAGES[anchor], stays: 'first' }] : []);
/** A section the scene before it arrives at: it comes straight after it, in whatever order. */
const ARRIVED_AT: Readonly<Record<string, string>> = { 'palm-sunday': 'vatican', 'holy-sepulchre': 'jerusalem' };
const follows = (id: string): Pick<RoomSection, 'follows'> => (ARRIVED_AT[id] ? { follows: ARRIVED_AT[id] } : {});

const slotsAfter = (anchor: string): RoomItem[] =>
  Object.entries(SLOTS)
    .filter(([, a]) => a === anchor)
    .map(([name]): RoomItem => ({ kind: 'slot', name }));

/**
 * One section per anchor, in ROWS' order. A part takes its label (the brief's, else its name) as the section's
 * divider; a section inside a part takes its own as a sub-label; a part with no rows of its own is its divider alone,
 * directly over its first section's. The slots close their sections; the colophon ends the room.
 */
export function holyCitiesLayout(): RoomSection[] {
  const out: RoomSection[] = [];
  for (const part of ROWS) {
    if (part.anchor === 'opener') {
      out.push({ id: part.anchor, ...ground(part.anchor), items: rowItems(part.rows) });
      continue;
    }
    const said = (g: RowGroup) => TITLED_BY_PASSAGE.has(g.anchor);
    out.push({ id: part.anchor, ...follows(part.anchor), ...(said(part) ? {} : { label: part.label ?? part.heading }), ...ground(part.anchor), items: [...passageBefore(part.anchor), ...rowItems(part.rows), ...slotsAfter(part.anchor)] });
    for (const sec of part.sections) {
      out.push({ id: sec.anchor, ...follows(sec.anchor), ...ground(sec.anchor), items: [...(said(sec) ? [] : [{ kind: 'label', text: sec.label ?? sec.heading } as RoomItem]), ...rowItems(sec.rows), ...slotsAfter(sec.anchor)] });
    }
  }
  out.push({ id: 'ending', ...ground('ending'), items: [{ kind: 'slot', name: 'ending' }] });
  out.push({ id: 'colophon', ...ground('colophon'), items: [{ kind: 'slot', name: 'colophon' }] });
  return out;
}

/** The chapter card (components/room/ChapterRail.astro): the room's four cities, each from its part's first section,
 *  where its scene opens it (PASSAGES). A click lands inside the scene where its title is up (measured at 2000x1200,
 *  down and up: Palm Sunday's from 0.0 to 0.55 of a screen into #vatican, the Duomo's from 0.15 to 0.75 into #florence,
 *  the Holy Sepulchre's from 1.17 to 1.75 into #jerusalem, once the arch has come up the window and the nave is
 *  close). Elsewhere has no scene. The room's foot, for the card, is the ending (the candles once more, and the link to
 *  the next room at the rail's foot). While Florence's drawing of the place stands at the rail's foot the card stands
 *  above it, in the ink the room gives the drawing (CARD_ABOVE); over the Duomo's scene before the drawing comes, it
 *  is away (CARD_PASSAGES). */
export const CHAPTERS = [
  { id: 'rome', label: 'Rome', anchor: '#vatican', offset: 0.3 },
  { id: 'florence', label: 'Florence', anchor: '#florence', offset: 0.4 },
  { id: 'jerusalem', label: 'Jerusalem', anchor: '#jerusalem', offset: 1.45 },
  { id: 'elsewhere', label: 'Elsewhere', anchor: '#elsewhere' },
];

/** What the chapter card stands above while it is shown: the drawing of the place, held at the rail's foot
 *  (_Place.astro). The rail's inks (_inks.ts) ink the drawing by what is painted behind it, the first of its two copies
 *  by the ground its top stands on, which is the ground under the card: the card takes that copy's ink. */
export const CARD_ABOVE = '.hc-place';
export const CARD_ABOVE_INK = ':scope > [data-hc-ink-layer]';
/** Where the card is away as over a passage: the Duomo's scene, whose dusk sky comes under the card before the drawing
 *  does, while the room's inks are still the day's (the room turns them by its stone, not by what the scene paints). */
export const CARD_PASSAGES = '[data-hc-passage="duomo"]';

/** Every photograph the page shows, in page order (the held ones left out). */
export const SHOWN: readonly string[] = ROWS.flatMap((p) => [p, ...p.sections]).flatMap((g) => g.rows.flat().filter((n) => !held.has(n)).map((n) => PHOTO[n]));

export function holyCitiesRoom(): RoomConfig {
  return {
    id: 'holy-cities',
    title: TITLE,
    trips: TRIPS,
    ambient: 'palette-live',
    // The dark sections' ground (Jerusalem's head and the Holy Sepulchre, under the candlelit wall; Elsewhere), held
    // at the Abisko nights' clamps and tinted by the photographs in view. Black for the ending (`ground` above).
    night: { maxL: 0.17, maxC: 0.045 },
    // The light sections' ground (the opener to the foot of Florence; the Wall and the Old City): pale warm stone.
    dayGround: { l: 0.885, maxC: 0.028, h: 82 },
    captionClears: true,
    // The rail names a photograph only while at least a quarter of it is on screen; with none, the caption is empty.
    captionMinShare: 0.25,
    map: 'blank',
    cameraClockNote: CAMERA_CLOCK,
    layout: holyCitiesLayout(),
  };
}
