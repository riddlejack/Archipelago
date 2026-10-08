// The Holy Cities room (brief: docs/photography-run/rooms/holy-cities.md, October 3, 2026). Data only: the
// photographs by id, the parts and rows in the brief's order, and where the brief puts the named slots. Titles and
// places in content.json are the room thread's working words, to be flagged to Jack.
//
// The order is by city (Jack, October 5, 2026; docs/photography-run/rooms/REVIEW-2026-10-05.md): Jerusalem (the Holy
// Sepulchre, the Wall, then the Old City's street), Rome and the Vatican (Palm Sunday, the dome, 21 April, then Rome's
// street), Florence (the Duomo, then its street), Elsewhere with Vienna. Each city opens with one drawn scene and its
// title (PASSAGES: `lights`, `palms`, `duomo-pass`); the room ends on the `ending` slot after Elsewhere's rows. The
// photographs of one place stand together: no band of scene between rows, no passage inside a city.
// Left out of the page on October 5 and kept in the tree and on their lab pages: the slit out to the Wall, "Inside
// the dome" (_shafts.ts), the climb (_climb.ts), the street's surfaces (_street.ts), "Coloured light" (_colour.ts).
//
// The page (index.astro, _HolyCities.astro) is built on holyCitiesRoom() at the end of this file, which turns ROWS
// into the room's sections: one section per anchor, in this order.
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

/** The parts in order, by city, each with its sections and rows (a part's own rows come before its sections). */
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
          ['greenCart', 'marketChildren', 'breadSeller', 'outOfGate'],
          ['tealRobe', 'handsRaised', 'blueScarf', 'policeman'],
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
      {
        anchor: 'april-21',
        heading: '21 April',
        label: '21 APRIL 2025, THE DAY POPE FRANCIS DIED',
        rows: [
          ['queue'], // full width
          ['nunsLeft', 'nunsRight', 'bronzeDoor', 'altarRelief'], // the two nuns frames next to each other
        ],
      },
      { anchor: 'rome-street', heading: 'Rome', label: null, rows: [['bridgeAtDusk', 'doorways']] }, // 13 April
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

/** The next room after Holy Cities (`STAGE_ORDER` in photography/_home/_home.ts puts 'meteora' next, a part of High places). */
export const NEXT_ROOM_TITLE = 'High places';
export const NEXT_ROOM_HREF = '/photography/high-places/';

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

/** A group's rows as room items, the held photographs left out (their row closes up): one photograph spans the column. */
function rowItems(rows: RowGroup['rows']): RoomItem[] {
  return rows
    .map((r) => r.filter((n) => !held.has(n)))
    .filter((r) => r.length > 0)
    .map((r): RoomItem => (r.length === 1 ? { kind: 'photo', id: PHOTO[r[0]] } : { kind: 'row', maxVh: ROW_MAX_VH[r[0]] ?? ROW_SPAN_VH, cells: r.map((n) => ({ id: PHOTO[n] })) }));
}

/**
 * The ground. Black (the candles photograph's own edge; its top, right and bottom rows are 0 0 0) from the top of the
 * page to the end of the Church of the Holy Sepulchre, so none of those dark photographs stands as a box on another
 * ground. Light, with dark inks, from the Western Wall to the foot of Florence: each city's daylight photographs on
 * its own pale stone (_wall.ts, _palms.ts, _duomo.ts). Dark again for Elsewhere, tinted by the photographs in view,
 * and black for the ending, where the candles come back (_candles.ts), and the colophon. Where dark meets light, or
 * the tinted dark meets black, the room puts its own plain gap (components/room/ground.ts): out of the Holy
 * Sepulchre the ground eases from black to the day ground as that gap crosses the middle of the window.
 */
const BLACK: Oklch = { l: 0, c: 0, h: 0 };
const ON_BLACK = new Set(['opener', 'jerusalem', 'holy-sepulchre', 'ending', 'colophon']);
const LIGHT = new Set(['western-wall', 'old-city', 'vatican', 'palm-sunday', 'st-peters-dome', 'april-21', 'rome-street', 'florence', 'florence-street']);
/** The gap before a section where the ground changes, in vh (default 70): shorter where nothing is drawn in it (black
 *  to the Wall's stone; Elsewhere's dark to the ending's black). Florence's into Elsewhere is longer (it was 45): the
 *  foot of the cathedral's wall stands in it, a dado of the white with the light falling down it and the plinth of
 *  the green going into Elsewhere's wall (_florence-view.ts footFor; Jack asked for a small gap and a gentler graded passage into Elsewhere). */
const GAP_VH: Record<string, number> = { 'western-wall': 45, elsewhere: 78, ending: 55 };
const ground = (id: string): Pick<RoomSection, 'ground' | 'groundColor' | 'gap'> => ({
  ground: LIGHT.has(id) ? 'light' : 'dark',
  ...(ON_BLACK.has(id) ? { groundColor: BLACK } : {}),
  ...(GAP_VH[id] !== undefined ? { gap: { vh: GAP_VH[id] } } : {}),
});

/** The drawn scene that opens a city, by its part's anchor (the slot is filled in _HolyCities.astro; the scene is _light.ts's). */
export const PASSAGES: Readonly<Record<string, string>> = { jerusalem: 'lights', vatican: 'palms', florence: 'duomo-pass' };
/** Sections whose label is said by the title of the scene that opens them: no label is printed; the anchors stay. */
const TITLED_BY_PASSAGE = new Set(['jerusalem', 'holy-sepulchre', 'vatican', 'palm-sunday', 'florence']);
const passageBefore = (anchor: string): RoomItem[] => (PASSAGES[anchor] ? [{ kind: 'slot', name: PASSAGES[anchor] }] : []);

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
    out.push({ id: part.anchor, ...(said(part) ? {} : { label: part.label ?? part.heading }), ...ground(part.anchor), items: [...passageBefore(part.anchor), ...rowItems(part.rows), ...slotsAfter(part.anchor)] });
    for (const sec of part.sections) {
      out.push({ id: sec.anchor, ...ground(sec.anchor), items: [...(said(sec) ? [] : [{ kind: 'label', text: sec.label ?? sec.heading } as RoomItem]), ...rowItems(sec.rows), ...slotsAfter(sec.anchor)] });
    }
  }
  out.push({ id: 'ending', ...ground('ending'), items: [{ kind: 'slot', name: 'ending' }] });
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
    // The dark sections' ground (Elsewhere, the ending), held at the Abisko nights' clamps and tinted by the
    // photographs in view. Black to the end of the Holy Sepulchre (`ground` above).
    night: { maxL: 0.17, maxC: 0.045 },
    // The light sections' ground (the Wall to the foot of Florence): pale warm stone.
    dayGround: { l: 0.885, maxC: 0.028, h: 82 },
    captionClears: true,
    // The rail names a photograph only while at least a quarter of it is on screen; with none, the caption is empty.
    captionMinShare: 0.25,
    map: 'blank',
    cameraClockNote: CAMERA_CLOCK,
    layout: holyCitiesLayout(),
  };
}
