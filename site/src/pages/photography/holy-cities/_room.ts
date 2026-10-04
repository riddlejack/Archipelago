// The Holy Cities room (brief: docs/photography-run/rooms/holy-cities.md, October 3, 2026). Data only: the
// photographs by id, the parts and rows in the brief's order, and where the brief puts the named slots. No page
// is built on it yet. Titles and places in content.json are the room thread's working words, to be flagged to Jack.
//
// Slots (the brief's names; nothing is mounted in them until Jack approves stills):
//   door    between the Church of the Holy Sepulchre and the Western Wall
//   square  after the Palm Sunday rows
//   dome    after the dome rows (after the photographs, never before)
//   duomo   after the Florence rows
// No slot and no generated layer on 21 April, ever.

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
          ['priest', 'candleProcession'],
        ],
      },
      // slot `door`
      {
        anchor: 'western-wall',
        heading: 'The Western Wall',
        label: null,
        rows: [
          ['soldier', 'prayerShawl'], // soldier: lead
          ['threeMen', 'handOnWall', 'manOnPhone'],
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
          ['insideDome', 'squareFromTop'],
          ['romeFromTop', 'porticoCeiling'],
          ['domeFromGardens', 'museumStair'],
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
