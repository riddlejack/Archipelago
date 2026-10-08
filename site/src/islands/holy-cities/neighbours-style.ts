// One style record per neighbour (context-map.ts id): what its fronts are made of, so that no two blocks share one
// window. Read by neighbours-front.ts (the floors, bays, surrounds, heads, shutters, doors, plinth, string courses and
// pilaster strips) and by context.ts (the crowning cornice, and each mass's plaster colour into occlusion.ts PLASTER).
//
// DRAWN FROM WHAT (each record says which)
//  - DSC_7086 (13 April 2025, -009 at 2200 px), the palace at the north of the square's mouth beyond the colonnade's
//    end, seen across the square: scaled by its piano nobile's window taken as 1.5 m across (25 px; 16.7 px a metre),
//    a bay of 4.6 m between flat pilaster strips about 0.8 m wide; from the ground up: a ground floor of shops and an
//    arched door under a travertine plinth, a mezzanine of near-square windows (1.5 by 1.2 m) in plain travertine
//    surrounds, a string course, the piano nobile (4.6 m; windows 1.5 by 2.65 m, a plain moulded surround, no cap), a
//    string course, a low attic storey in the frieze (windows 1.25 by 0.8 m, no surround), the crowning cornice, a
//    balustrade, and a set-back top storey in paler plaster whose one window has a closed brown shutter. White
//    casements with a mullion and a transom; curtains; no shutters on the main floors.
//  - DSC_7159 (14 April 2025, from the dome): the two palaces at the mouth (the same front both sides, the south one's
//    front a little greyer), the Sant'Uffizio's dusty pink, the Borgo's creams, ochres and pinks, and the windows'
//    rhythm on every block it shows; its colours as a5 sampled them (occlusion.ts PLASTER) and as noted below.
//  - Letarouilly, Le Vatican et la basilique de Saint-Pierre, vol. 2, Palais pontifical pl. 28 (Internet Archive
//    00817079.31124.emory.edu, leaf n205; public domain), Sixtus V's front: measured off the plate by its 10 m scale
//    bar (20.9 px a metre at the scan's 998 px): bays of 5.3 m, storeys of 7.7 m between the sill courses, window
//    openings 1.8 by 3.1 m in surrounds 0.36 m wide, heads 1.2 m high: triangular pediments on the top floor, the two
//    below alternating triangular and segmental (the middle beginning with a triangle, the lowest with a segment),
//    the great cornice and frieze about 2.2 m.
//  - Wikimedia Commons, "Apostolischer Palast vom Petersplatz.jpg" (Rudolfo Kithera, 14 April 2018, CC0): the
//    Apostolic Palace from the square in sun. Sixtus V's block plastered a warm orange-tan, its windows dark under
//    pediments; the lower ranges the same plaster with white surrounds and open grey-green shutters; carried to the
//    palm morning by the colonnade's white in both frames (Commons 201,201,199 lit; DSC_7086 178,176,174): the block's
//    lit face 162,131,107 becomes 143,116,95.
//
// ESTIMATED (not measured; said once): every Borgo record's storeys and bays (the common Roman pattern at DSC_7159's
// scale, about 3.5 m bays and 3.5 to 3.9 m storeys); the Apostolic Palace's lower ranges' proportions; the shutters'
// share and how many stand open; the plinths; the doors' sizes and spacing; the Sacristy's, the Teutonic college's
// and the gardens' buildings (not in his frames); the colours marked "family" below (taken from the nearest sampled
// family, not sampled on that block).

export type Head = 'none' | 'cap' | 'pediment' | 'segment' | 'alt' | 'altS';

export interface Shutters {
  colour: 'green' | 'brown';
  /** the share of windows that have them, and of those the share standing open (folded back on the wall) */
  share: number;
  open: number;
}

export interface Floor {
  /** floor line to floor line */
  h: number;
  /** the opening: width, height, its sill over the floor line */
  w: number;
  wh: number;
  sill: number;
  /** what crowns the window ('alt' alternates pediment and segment by bay, beginning with a pediment; 'altS' with a
   *  segment) */
  head: Head;
  /** the travertine surround's width (0: the opening cut in the plaster, the reveal plaster) */
  frame: number;
  /** a string course at this floor's line */
  course: boolean;
  /** this floor's shutters, where they differ from the record's (null: none) */
  shut?: Shutters | null;
}

export interface Style {
  what: string;
  /** the plaster as photographed, sRGB (occlusion.ts PLASTER) */
  plaster: number;
  /** the bay along a wall, window centre to window centre */
  bay: number;
  /** the ground floor: its height, its windows (or none), and a door every `doorEvery` bays on a street wall */
  ground: { h: number; win: Floor | null; door: [number, number]; doorEvery: number };
  /** the floors over the ground floor, bottom to top; `repeat` is the one repeated or dropped to fit the wall */
  floors: Floor[];
  repeat: number;
  /** a storey standing on a lower roof: a set-back top floor, a wing raised over its neighbour */
  upper: Floor;
  /** the travertine plinth: its height over the street and how far it stands out */
  base: { h: number; out: number };
  /** flat pilaster strips at the bay lines (their width; 0 none) */
  lesene: number;
  shutters: Shutters | null;
  /** the crowning cornice: how far out and how deep */
  cornice: { out: number; deep: number };
  /** wings whose eave (context-map.ts Wing.e, metres over the obelisk's paving) is above `above` take these instead */
  wings?: { above: number; style: Partial<Style> };
}

const fl = (h: number, w: number, wh: number, sill: number, head: Head, frame: number, course: boolean, shut?: Shutters | null): Floor =>
  ({ h, w, wh, sill, head, frame, course, ...(shut === undefined ? {} : { shut }) });

// THE PALACES AT THE SQUARE'S MOUTH (DSC_7086 measured as above; DSC_7159 for the south one)
const PROPYLAEA: Omit<Style, 'what' | 'plaster'> = {
  bay: 4.6,
  ground: { h: 5.6, win: fl(5.6, 1.4, 1.5, 2.9, 'none', 0.22, false), door: [2.3, 3.6], doorEvery: 2 },
  floors: [
    fl(3.2, 1.5, 1.2, 0.85, 'none', 0.22, true),
    fl(4.6, 1.5, 2.65, 0.75, 'none', 0.25, true),
    fl(2.3, 1.25, 0.8, 0.7, 'none', 0, true),
  ],
  repeat: 1,
  upper: fl(3.4, 1.2, 1.6, 0.9, 'none', 0.15, false, { colour: 'brown', share: 0.7, open: 0.15 }),
  base: { h: 0.9, out: 0.06 },
  lesene: 0.8,
  shutters: null,
  cornice: { out: 0.85, deep: 1.1 },
};

// THE APOSTOLIC PALACE: the lower ranges (Commons CC0 frame), and Sixtus V's block (Letarouilly pl. 28) for its
// tallest wings
const PALACE: Omit<Style, 'what' | 'plaster'> = {
  bay: 3.9,
  ground: { h: 5.5, win: fl(5.5, 1.2, 1.5, 2.7, 'none', 0.2, false), door: [2.0, 3.4], doorEvery: 4 },
  floors: [
    fl(4.6, 1.25, 2.3, 0.85, 'cap', 0.22, true),
    fl(4.3, 1.25, 2.1, 0.85, 'none', 0.2, true),
    fl(3.6, 1.15, 1.6, 0.85, 'none', 0.18, false),
  ],
  repeat: 1,
  upper: fl(3.8, 1.2, 1.8, 0.85, 'none', 0.18, false),
  base: { h: 1.0, out: 0.06 },
  lesene: 0,
  shutters: { colour: 'green', share: 0.8, open: 0.7 },
  cornice: { out: 0.7, deep: 0.9 },
};
const SIXTUS: Partial<Style> = {
  bay: 5.3,
  ground: { h: 7.0, win: fl(7.0, 1.4, 1.6, 4.4, 'none', 0.3, false), door: [2.6, 4.6], doorEvery: 5 },
  floors: [
    fl(7.7, 1.8, 3.1, 1.3, 'altS', 0.36, true),
    fl(7.7, 1.8, 3.1, 1.3, 'alt', 0.36, true),
    fl(7.4, 1.75, 3.1, 1.3, 'pediment', 0.36, true),
  ],
  repeat: 0,
  upper: fl(4.2, 1.4, 2.2, 1.0, 'cap', 0.3, false),
  shutters: null,
  cornice: { out: 1.2, deep: 2.2 },
};

// THE BORGO: the common Roman pattern (estimated), each block its own bay, storeys, shutters and colour
const borgo = (o: { bay: number; storey: number; w: number; shut: Shutters | null; cap: boolean; frame: number; cornice?: [number, number] }): Omit<Style, 'what' | 'plaster'> => ({
  bay: o.bay,
  ground: { h: o.storey + 0.7, win: fl(o.storey + 0.7, o.w - 0.1, 1.2, 2.2, 'none', 0, false), door: [1.6, 2.9], doorEvery: 3 },
  floors: [
    fl(o.storey + 0.2, o.w, 1.95, 0.9, o.cap ? 'cap' : 'none', o.frame, true),
    fl(o.storey, o.w, 1.85, 0.9, 'none', o.frame, false),
    fl(o.storey - 0.4, o.w - 0.1, 1.45, 0.9, 'none', o.frame * 0.7, false),
  ],
  repeat: 1,
  upper: fl(3.2, o.w - 0.1, 1.5, 0.9, 'none', 0, false),
  base: { h: 0.6, out: 0.04 },
  lesene: 0,
  shutters: o.shut,
  cornice: { out: o.cornice?.[0] ?? 0.45, deep: o.cornice?.[1] ?? 0.55 },
});
const GREEN = (share: number, open: number): Shutters => ({ colour: 'green', share, open });
const BROWN = (share: number, open: number): Shutters => ({ colour: 'brown', share, open });

/** Every neighbour with a front, by its context-map.ts id (any mass with a record here is built with its front). */
export const STYLES: Record<string, Style> = {
  'relation/2692470': { what: 'Palazzo dei Propilei, north (DSC_7086 at 1:1; DSC_7159)', plaster: 0xa89882, ...PROPYLAEA },
  'relation/1590809': { what: 'Palazzo dei Propilei, south (DSC_7159: its front 161,143,125)', plaster: 0xa18f7d, ...PROPYLAEA },
  'relation/49690': { what: 'the Apostolic Palace (Commons CC0 frame; Letarouilly pl. 28 for its tallest wings)', plaster: 0x8f745f, ...PALACE, wings: { above: 45, style: SIXTUS } },
  'relation/173060': { what: 'the Vatican Museums\' long range (family of the palace)', plaster: 0x9b8169, ...PALACE },
  'way/44529511': { what: 'a range west of the Sistine (family of the palace)', plaster: 0x8f745f, ...PALACE },
  'way/426549364': { what: 'a low range west of the Sistine (family of the palace)', plaster: 0x8f745f, ...PALACE },
  'relation/22290': {
    what: 'the Sant\'Uffizio (DSC_7159: dusty pink, plain regular windows, no shutters seen)',
    plaster: 0xb29f97,
    ...borgo({ bay: 3.8, storey: 4.0, w: 1.2, shut: null, cap: false, frame: 0.18, cornice: [0.55, 0.75] }),
  },
  'way/44522478': {
    what: 'the Sacristy (not in his frames: cream-grey family, stone surrounds)',
    plaster: 0xb5ab9c,
    ...borgo({ bay: 4.4, storey: 5.2, w: 1.5, shut: null, cap: true, frame: 0.28, cornice: [0.8, 1.1] }),
  },
  'way/149715291': {
    what: 'the Teutonic college (pink family of DSC_7159 behind the south arm)',
    plaster: 0xb3a291,
    ...borgo({ bay: 3.6, storey: 3.8, w: 1.15, shut: GREEN(0.6, 0.5), cap: true, frame: 0.16 }),
  },
  'way/149715290': {
    what: 'the Campo Santo Teutonico\'s range (pink family)',
    plaster: 0xae9a8a,
    ...borgo({ bay: 3.4, storey: 3.6, w: 1.1, shut: BROWN(0.5, 0.4), cap: false, frame: 0.14 }),
  },
  'way/44527959': {
    what: 'the Palazzo del Tribunale (not in his frames: cream-ochre family)',
    plaster: 0xb39e7e,
    ...borgo({ bay: 3.9, storey: 4.2, w: 1.25, shut: GREEN(0.7, 0.6), cap: true, frame: 0.2 }),
  },
  'way/44527961': {
    what: 'the gardener\'s lodge (ochre family)',
    plaster: 0xa78566,
    ...borgo({ bay: 3.3, storey: 3.5, w: 1.0, shut: GREEN(0.9, 0.6), cap: false, frame: 0 }),
  },
  'way/661986023': {
    what: 'the Swiss Guards\' barracks (DSC_7159 north of the arm: cream, brown shutters)',
    plaster: 0xb4a58e,
    ...borgo({ bay: 3.5, storey: 3.6, w: 1.1, shut: BROWN(0.7, 0.5), cap: false, frame: 0.12 }),
  },
  'way/113968312': {
    what: 'the Borgo block south of the south palace (DSC_7159: terracotta pink)',
    plaster: 0xb29f97,
    ...borgo({ bay: 3.5, storey: 3.7, w: 1.1, shut: GREEN(0.75, 0.55), cap: true, frame: 0.15 }),
  },
  'way/113968314': {
    what: 'a Borgo block behind the south arm\'s end (cream-grey family)',
    plaster: 0xbaa890,
    ...borgo({ bay: 3.3, storey: 3.5, w: 1.05, shut: BROWN(0.8, 0.5), cap: false, frame: 0.12 }),
  },
  'way/1417734121': {
    what: 'a low Borgo block (DSC_7159: ochre)',
    plaster: 0xa78566,
    ...borgo({ bay: 3.2, storey: 3.4, w: 1.0, shut: GREEN(0.85, 0.6), cap: false, frame: 0 }),
  },
  'way/113800670': {
    what: 'a small Borgo block (DSC_7159: terracotta red, kept to a small block)',
    plaster: 0xa47761,
    ...borgo({ bay: 3.4, storey: 3.6, w: 1.05, shut: GREEN(0.8, 0.4), cap: false, frame: 0.14 }),
  },
  'way/113800651': {
    what: 'a narrow Borgo block behind the south palace (cream family)',
    plaster: 0xb7a58f,
    ...borgo({ bay: 3.6, storey: 3.8, w: 1.15, shut: BROWN(0.6, 0.6), cap: true, frame: 0.16 }),
  },
  'way/111699753': {
    what: 'a lean-to by the Swiss church (cream family)',
    plaster: 0xb4a58e,
    ...borgo({ bay: 3.3, storey: 3.5, w: 1.0, shut: null, cap: false, frame: 0 }),
  },
  'relation/13399078': {
    what: 'a block behind the north arm by Porta Angelica (DSC_7159: ochre)',
    plaster: 0xa78566,
    ...borgo({ bay: 3.4, storey: 3.6, w: 1.05, shut: GREEN(0.8, 0.5), cap: false, frame: 0.12 }),
  },
  'way/215289671': {
    what: 'the Sistine Chapel: a plain box over two lower floors, six tall windows a side high up (Wikipedia: 40.9 by 13.4 m, 20.7 m high inside); brick-red stucco, palace family darkened',
    plaster: 0x9c7e65,
    bay: 6.8,
    ground: { h: 6.5, win: fl(6.5, 1.0, 1.2, 3.2, 'none', 0.18, false), door: [2.0, 3.0], doorEvery: 0 },
    floors: [fl(6.0, 1.0, 1.4, 2.0, 'none', 0.18, true), fl(21, 2.6, 7.5, 9.0, 'segment', 0.32, true)],
    repeat: 0,
    upper: fl(4.0, 1.0, 1.4, 1.0, 'none', 0, false),
    base: { h: 1.0, out: 0.06 },
    lesene: 0,
    shutters: null,
    cornice: { out: 0.6, deep: 0.9 },
  },
  'way/215135820': {
    what: 'the low range along the Passetto (default plaster)',
    plaster: 0xa89882,
    ...borgo({ bay: 3.5, storey: 3.5, w: 1.0, shut: null, cap: false, frame: 0 }),
  },
};

/** The masses without a front: their plaster only (not sampled each; the family named). */
export const PLAIN_PLASTER: Record<string, number> = {
  'way/215302734': 0x8f745f, // the Cappella Paolina: the palace's
  'way/113800553': 0xb3a28c, // Santi Michele e Magno: cream family
  'way/111699749': 0xb09d84, // Santi Martino e Sebastiano: cream-ochre family
  'way/149714726': 0xb3a291, // Santa Maria della Pietà in Campo Santo: pink family
  'way/23952183': 0xb4ada3, // the Paul VI hall's exedra: travertine grey
  'way/111699354': 0xb0a593, // Porta San Pellegrino: cream-grey family
  'relation/12043626': 0x8e7a68, // the Passetto: its brick and tufa, darkened family
};

/** A mass's style, its wing's where the record has one for that wing's eave. */
export function styleOf(id: string, eave: number | null): Style | null {
  const st = STYLES[id];
  if (!st) return null;
  if (st.wings && eave != null && eave > st.wings.above) return { ...st, ...st.wings.style };
  return st;
}

/** The plaster colour of every mapped mass that has one here. */
export function plasters(): [string, number][] {
  return [...Object.entries(STYLES).map(([id, s]) => [id, s.plaster] as [string, number]), ...Object.entries(PLAIN_PLASTER)];
}
