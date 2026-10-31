// The lakefront row, house by house: which fitted buildings are modelled (OSM way ids) and what each is made of.
// Colours and habits are read from the stack photograph for the houses that can be told apart in it (the fitted
// footprints were laid over the photograph with a camera fitted to the Evangelical tower; the match is named on
// each); the rest are given the same family by their seed.

/** A timber gallery on one side of a house: the side by the compass bearing its wall faces. */
export interface GallerySpec {
  bearing: number;
  /** floors it stands at: 1 is the first upper floor; the floor above the eave is the attic's */
  floors: number[];
  /** the stretch of the wall it runs along, as fractions from the wall's left end (seen from outside) */
  from?: number;
  to?: number;
  /** a balcony of this length under the gable's peak, in place of a run along the whole wall */
  centred?: number;
  /** the wall must be at least this long (tells a house's front from a short return on the same bearing) */
  minLen?: number;
}

export interface Style {
  /** rendered wall */
  wall: number;
  /** boards above the ground floor (a chalet), in this colour */
  upper?: number;
  /** the gable end above the eave line */
  gable: 'render' | 'boards';
  /** galleries, bargeboards, boarded gables */
  timber: number;
  /** bargeboards and purlin ends, when they are not the gallery's timber */
  barge?: number;
  frame: number;
  shutter: number | null;
  /** a pale band round each window, as on the coloured houses */
  surround: boolean;
  /** target width of a bay and of a window, metres */
  bay: number;
  win: number;
  /** storeys under the eave, when the fitted height would give the wrong count */
  storeys?: number;
  galleries: GallerySpec[] | 'front' | 'none';
  /** the gallery's front: flat balusters or a boarded panel */
  front: 'balusters' | 'boards';
  /** the top of the wall hung in slate with dormers, this many metres down from the eave (a mansard's steep slope) */
  mansard?: number;
  /** the roof's colour, laid over the fitted roof's (which is a seeded pick) */
  roof?: number;
  /** dormers on the roof over walls facing within 60 degrees of this bearing */
  dormers?: number;
  /** the ground floor on the lake side: shop windows */
  shop?: boolean;
  /** the whole house is boards (a shed, a veranda) */
  timberWalls?: boolean;
  /** red banners hung on the wall facing this bearing */
  banners?: number;
  chimneys?: number;
}

const RENDER = [0xece8df, 0xe6e1d5, 0xe9dfc2, 0xe5d3a2, 0xe0c489, 0xdcb9a5, 0xd6dfc8, 0xe3e0d6, 0xd8d3c6, 0xf0ede6];
const TIMBER = [0x6b4e38, 0x5c4331, 0x7a5a40, 0x4f3b2c, 0x86664a];
const SHUTTER = [0x4c6247, 0x6a4a36, 0x8f958c, 0xb9b0a0, 0x3f5560, 0x7b2f2a];

const base: Style = {
  wall: 0xe8e4da, gable: 'boards', timber: 0x6b4e38, frame: 0xe9e7e0, shutter: null, surround: false,
  bay: 2.9, win: 1.05, galleries: 'none', front: 'balusters',
};

/** The yellow-and-white house, the chalet with the bay window and the chalet of the carved galleries are one
 *  footprint in OpenStreetMap (way 329761909): its walls are told apart by where they stand, metres north. */
const ROW_325: { north: number; style: Style }[] = [
  { north: 113.5, style: { ...base, wall: 0xf0ede6, gable: 'render', timber: 0x8a8782, barge: 0x4a3a2e, surround: false, bay: 3.0, galleries: [{ bearing: 102, floors: [1, 2], from: 0, to: 0.55 }], roof: 0x3f4a50, chimneys: 1 } },
  { north: 123.5, style: { ...base, wall: 0xe9e4d8, upper: 0x94683f, gable: 'boards', timber: 0x94683f, barge: 0x5a4030, bay: 2.6, win: 1.0, galleries: 'none', roof: 0x4d6f86 } },
  { north: 1e9, style: { ...base, wall: 0xe9e4d8, upper: 0x8e623c, gable: 'boards', timber: 0x9a6e45, barge: 0x4f3a2b, bay: 2.8, win: 1.0, galleries: [{ bearing: 102, floors: [1, 2] }, { bearing: 28, floors: [1, 2] }], front: 'balusters', roof: 0x3d454a, chimneys: 1 } },
];

const NAMED: Record<number, Style> = {
  // the Seehotel Grüner Baum (OSM names it): yellow render, pale bands round the windows, dark timber balconies
  // toward the lake, the blue-grey mansard with its dormers. The fitted roof is a half-hip, not a mansard: the
  // steep slope is hung on the top of the fitted wall, the roof above it keeps its fitted shape.
  166566054: { ...base, wall: 0xe4b352, gable: 'render', timber: 0x5a3f2c, surround: true, bay: 2.9, win: 1.1, storeys: 3, mansard: 4.5, roof: 0x66767e, shop: true, chimneys: 2,
    galleries: [{ bearing: 80, floors: [1, 2, 3] }, { bearing: 351, floors: [1, 2], from: 0, to: 0.3 }] },
  // the white inn north of the church (tagged a hotel; its gable overlays the white gable with the red sign):
  // white render, grey-beige shutters, grey weathered galleries, dark bargeboards, a wide slate roof
  // (its footprint in OpenStreetMap runs on north under the next house: see INN_END_N. In the photograph the long
  // gallery runs from an eighth to four fifths of the inn's own front, and the upper one is 5.3 m under the peak.)
  329761896: { ...base, wall: 0xf1eee7, gable: 'render', timber: 0x8c8882, barge: 0x46372b, shutter: 0xbcb6a8, bay: 4.0, win: 1.05, storeys: 3, roof: 0x3c4449, shop: true, chimneys: 2,
    galleries: [{ bearing: 68, floors: [2], from: 0.12, to: 0.8, minLen: 12 }, { bearing: 68, floors: [3], centred: 5.3, minLen: 12 }] },
  // the house behind the ferry with the boarded dormer and the red banners
  329761910: { ...base, wall: 0xeeebe4, gable: 'boards', timber: 0x6e4a3c, bay: 3.1, roof: 0x353d44, dormers: 55, banners: 55, shop: true, chimneys: 1 },
  // the big chalet behind the carved galleries: boards over a rendered ground floor (its fitted roof is flat,
  // which is wrong: the house has steep slate gables)
  329761893: { ...base, wall: 0xe8e3d8, upper: 0x85593a, gable: 'boards', timber: 0x8d6240, barge: 0x4a372a, bay: 2.8, galleries: [{ bearing: 96, floors: [2, 3], minLen: 10 }], roof: 0x3d454a },
  // the tall pale house at the right edge of his frame, a balcony under wide eaves
  329761899: { ...base, wall: 0xeae6de, gable: 'boards', timber: 0x6f5038, barge: 0x4a372a, shutter: 0x6a4a36, bay: 2.7, galleries: [{ bearing: 100, floors: [3] }], roof: 0x424446 },
  // the timber veranda and shop row on the quay in front of the inn
  1047514604: { ...base, wall: 0x7a5840, timber: 0x6b4a36, timberWalls: true, gable: 'boards', bay: 2.4, win: 1.5, shop: true, roof: 0x474645 },
};

/** The white inn's footprint (way 329761896) runs on north under the next house. Two readings, and they differ:
 *  - The laser survey's roof lines along the front (metres from the front's south corner, heights over the lake):
 *    the south eave 13.0 at 0, a ridge 17.7 at 7.4 (northing 96), a valley 15.0 at 11.9 (northing 100), then the
 *    next roof's hipped end, set back a metre or two, under its own ridge at northing 105.5.
 *  - The stack photograph: the inn's white front, its shutters and its long gallery run on past that valley as
 *    one face, to about 15.8 m (northing 103.6), where the yellow-and-white house begins; the gable's peak stands
 *    at 44 hundredths of that front, which is the survey's ridge (7.4 of 15.8 is 0.47).
 *  His photograph is the bar, so the front is cut at 103.6: south of it the inn, north of it the yellow-and-white
 *  house, whose front goes on in the next footprint (ROW_325's first). It was one white front of 18.5 m.
 *  Not built: the fitted roof over both is still the bake's one gable (ridge at 8.5 m, no valley, no second
 *  roof). A roof made from the survey's lines above is the next step, and belongs in the bake. */
export const INN_END_N = 103.6;
/** Walls cut where two houses meet under one footprint: the wall facing `bearing`, at this northing. */
export const SPLITS: Record<number, { bearing: number; north: number }[]> = {
  329761896: [{ bearing: 68, north: INN_END_N }],
};

export const MODELLED = new Set<number>([
  136216980, 166566050, 166566052, 166566054, 166566056, 270158617, 270158635, 270158637, 270158638, 270158642,
  270158643, 329761892, 329761893, 329761896, 329761899, 329761903, 329761905, 329761907, 329761909, 329761910,
  329761911, 329761912, 329761914, 329761917, 329761921, 329761926, 329761928, 329761929, 329761930, 329761934,
  356457047, 356457049, 356457054, 356457055, 976651752, 1047514604,
]);

const rnd = (seed: number, k: number) => {
  let x = (seed ^ (k * 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const pick = <T>(a: T[], r: number) => a[Math.floor(r * a.length) % a.length];

/** What a wall of this building is made of; `north` is where the wall stands (ways 329761909 and 329761896 use it). */
const memo = new Map<number, Style>();
export function styleFor(osm: number, seed: number, area: number, wallHeight: number, north: number): Style {
  if (osm === 329761909) return ROW_325.find((z) => north < z.north)!.style;
  if (osm === 329761896 && north > INN_END_N) return ROW_325[0].style;
  const named = NAMED[osm] ?? memo.get(osm);
  if (named) return named;
  const made = generic(seed, area, wallHeight);
  memo.set(osm, made);
  return made;
}
function generic(seed: number, area: number, wallHeight: number): Style {
  const r = (k: number) => rnd(seed, 40 + k);
  // sheds and stores: boards all over
  if (area < 32 || wallHeight < 4.2) {
    const t = pick(TIMBER, r(1));
    return { ...base, wall: t, timber: t, timberWalls: true, gable: 'boards', bay: 2.2, win: 0.8 };
  }
  const chalet = r(2) < 0.3;
  const timber = pick(TIMBER, r(3));
  return {
    ...base,
    wall: pick(RENDER, r(4)),
    upper: chalet ? timber : undefined,
    gable: chalet || r(5) < 0.6 ? 'boards' : 'render',
    timber,
    barge: r(6) < 0.5 ? 0x45362b : undefined,
    shutter: !chalet && r(7) < 0.55 ? pick(SHUTTER, r(8)) : null,
    surround: !chalet && r(9) < 0.35,
    bay: 2.5 + 0.9 * r(10),
    win: 0.9 + 0.25 * r(11),
    galleries: r(12) < (chalet ? 0.85 : 0.45) ? 'front' : 'none',
    front: r(13) < 0.3 ? 'boards' : 'balusters',
    chimneys: 1 + Math.floor(r(14) * 1.6),
  };
}
